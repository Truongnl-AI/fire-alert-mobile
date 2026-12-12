import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import {
  AppError,
  assertBuildingScope,
  requireAuth,
  requireMfa,
} from '../security/auth-middleware.js';
import { generateId, signJwt, verifyPassword } from '../security/crypto.js';
import type { IngestionService } from '../services/ingestion.service.js';
import type { NotificationService } from '../services/notification.service.js';
import { EVENT_TYPES, type EventType } from '../types/domain.js';

const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const killSwitchSchema = z.object({
  reason: z.string().min(3),
  action: z.enum(['REVOKE', 'RESTORE']).default('REVOKE'),
});

const maintenanceSchema = z.object({
  ttl_minutes: z.number().int().positive().optional(),
  reason: z.string().min(3),
  notify_drill_group_only: z.boolean().default(true),
});

const drillSchema = z.object({
  message: z.string().min(3).optional(),
  notify_drill_group_only: z.boolean().default(true),
});

const allClearSchema = z.object({
  reason: z.string().min(3),
  notify_residents: z.boolean().default(true),
});

export function registerAdminRoutes(
  app: FastifyInstance,
  repo: AppRepository,
  ingestion: IngestionService,
  notifications: NotificationService,
  config: AppConfig,
): void {
  const anyAdminGuard = requireAuth(config, ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR']);
  const managerGuard = requireAuth(config, ['SUPER_ADMIN', 'BUILDING_ADMIN']);
  const mfaGuard = requireMfa(config, repo);

  app.post('/api/v1/admin/auth/login', async (request, reply) => {
    const parsed = adminLoginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid admin login payload.');
    }
    const user = await repo.getUserByEmail(parsed.data.email);
    if (
      !user ||
      !user.active ||
      user.role === 'END_USER' ||
      !verifyPassword(parsed.data.password, user.passwordHash)
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid admin credentials.');
    }

    const accessToken = signJwt(
      { sub: user.id, email: user.email, role: user.role, buildingIds: user.buildingIds },
      config.jwtSecret,
      config.jwtExpiresInSeconds,
    );

    return reply.status(200).send({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: config.jwtExpiresInSeconds,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.fullName,
        role: user.role,
        building_ids: user.buildingIds,
        mfa_enabled: user.mfaEnabled,
      },
    });
  });

  app.get('/api/v1/admin/buildings', { preHandler: anyAdminGuard }, async (request) => {
    const scope = request.authUser!.role === 'SUPER_ADMIN' ? undefined : request.authUser!.buildingIds;
    const buildings = await repo.listBuildings(scope);
    return { items: buildings };
  });

  app.get('/api/v1/admin/gateways', { preHandler: anyAdminGuard }, async (request) => {
    const scope = request.authUser!.role === 'SUPER_ADMIN' ? undefined : request.authUser!.buildingIds;
    const gateways = await repo.listGateways(scope);
    // Redact hmacSecret from API responses
    return {
      items: gateways.map(({ hmacSecret: _secret, ...safe }) => safe),
    };
  });

  app.post<{ Params: { gatewayId: string } }>(
    '/api/v1/admin/gateways/:gatewayId/kill-switch',
    { preHandler: [managerGuard, mfaGuard] },
    async (request, reply) => {
      const parsed = killSwitchSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid kill-switch payload.');
      }
      const gw = await repo.getGatewayById(request.params.gatewayId);
      if (!gw) {
        throw new AppError(404, 'NOT_FOUND', 'Gateway not found.');
      }
      assertBuildingScope(request.authUser!, gw.buildingId);

      const targetStatus = parsed.data.action === 'RESTORE' ? 'ACTIVE' : 'REVOKED';
      const updated = await repo.updateGatewayStatus(gw.id, targetStatus, parsed.data.reason);
      // Immediate cache invalidation so kill-switch is effective in < 2s (well within < 5s SLA)
      ingestion.invalidateGatewayCache(gw.id);

      await repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: request.correlationId,
        actorId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action:
          targetStatus === 'REVOKED' ? 'GATEWAY_KILL_SWITCH_ACTIVATED' : 'GATEWAY_RESTORED',
        buildingId: gw.buildingId,
        targetId: gw.id,
        details: { reason: parsed.data.reason, status: targetStatus },
        createdAt: new Date().toISOString(),
      });

      return reply.status(200).send({
        gateway_id: updated!.id,
        status: updated!.status,
        revoked_at: updated!.revokedAt,
        effective_within_seconds: 2,
      });
    },
  );

  app.post<{ Params: { buildingId: string } }>(
    '/api/v1/admin/buildings/:buildingId/maintenance',
    { preHandler: [managerGuard, mfaGuard] },
    async (request, reply) => {
      const parsed = maintenanceSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid maintenance payload.');
      }
      const { buildingId } = request.params;
      assertBuildingScope(request.authUser!, buildingId);

      const ttlMinutes = parsed.data.ttl_minutes ?? config.maintenanceDefaultTtlMinutes;
      if (ttlMinutes > config.maintenanceMaxTtlMinutes) {
        throw new AppError(
          409,
          'CONFLICT_STATE',
          `Maintenance Mode TTL cannot exceed ${config.maintenanceMaxTtlMinutes} minutes (4h).`,
        );
      }

      const now = Date.now();
      const window = await repo.saveMaintenanceWindow({
        id: generateId('mnt'),
        buildingId,
        mode: 'MAINTENANCE',
        reason: parsed.data.reason,
        notifyDrillGroupOnly: parsed.data.notify_drill_group_only,
        createdByUserId: request.authUser!.sub,
        startedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlMinutes * 60_000).toISOString(),
        active: true,
      });

      await repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: request.correlationId,
        actorId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: 'MAINTENANCE_MODE_ENABLED',
        buildingId,
        targetId: window.id,
        details: { ttlMinutes, reason: window.reason, expiresAt: window.expiresAt },
        createdAt: window.startedAt,
      });

      return reply.status(200).send({ maintenance_window: window });
    },
  );

  app.post<{ Params: { buildingId: string } }>(
    '/api/v1/admin/buildings/:buildingId/drill',
    { preHandler: [anyAdminGuard, mfaGuard] },
    async (request, reply) => {
      const parsed = drillSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid drill payload.');
      }
      const { buildingId } = request.params;
      assertBuildingScope(request.authUser!, buildingId);
      const building = await repo.getBuildingById(buildingId);
      if (!building) {
        throw new AppError(404, 'NOT_FOUND', 'Building not found.');
      }

      const nowIso = new Date().toISOString();
      const alarmEvent = await repo.insertNormalizedEvent({
        id: generateId('alm-drill'),
        rawEventId: 'manual-admin-drill',
        incidentId: null,
        gatewayId: 'admin-portal',
        buildingId,
        floorId: null,
        zoneId: null,
        eventType: 'TEST_DRILL',
        disposition: 'DISPATCHED',
        dedupKey: generateId('drill'),
        sequenceNo: 0,
        gatewayOccurredAt: nowIso,
        serverReceivedAt: nowIso,
        processedAt: nowIso,
        correlationId: request.correlationId,
        isStaleReplay: false,
        summaryMessage:
          parsed.data.message ?? `[DIỄN TẬP PCCC] Thông báo diễn tập tại ${building.name}.`,
      });

      const targetDevices = await repo.listActiveDevicesByBuilding(
        buildingId,
        parsed.data.notify_drill_group_only
          ? ['OPERATOR', 'BUILDING_ADMIN', 'SUPER_ADMIN']
          : undefined,
      );

      const deliveries = await notifications.createDeliveriesAndOutbox({
        alarmEventId: alarmEvent.id,
        incidentId: null,
        buildingId,
        eventType: 'TEST_DRILL',
        summaryMessage: alarmEvent.summaryMessage,
        occurredAt: nowIso,
        correlationId: request.correlationId,
        targetDevices,
      });
      await notifications.processOutboxAndQueues();

      await repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: request.correlationId,
        actorId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: 'MANUAL_DRILL_TRIGGERED',
        buildingId,
        targetId: alarmEvent.id,
        details: { deliveriesCreated: deliveries.length },
        createdAt: nowIso,
      });

      return reply.status(202).send({
        alarm_event_id: alarmEvent.id,
        event_type: 'TEST_DRILL',
        deliveries_created: deliveries.length,
      });
    },
  );

  app.post<{ Params: { incidentId: string } }>(
    '/api/v1/admin/incidents/:incidentId/all-clear',
    { preHandler: [anyAdminGuard, mfaGuard] },
    async (request, reply) => {
      const parsed = allClearSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid all-clear payload.');
      }
      const incident = await repo.getIncidentById(request.params.incidentId);
      if (!incident) {
        throw new AppError(404, 'NOT_FOUND', 'Incident not found.');
      }
      assertBuildingScope(request.authUser!, incident.buildingId);
      if (incident.status === 'RESOLVED_ALL_CLEAR') {
        throw new AppError(409, 'CONFLICT_STATE', 'Incident is already resolved (ALL_CLEAR).');
      }

      const nowIso = new Date().toISOString();
      incident.status = 'RESOLVED_ALL_CLEAR';
      incident.resolvedAt = nowIso;
      incident.resolvedByUserId = request.authUser!.sub;
      incident.updatedAt = nowIso;
      await repo.saveIncident(incident);

      const allClearEvent = await repo.insertNormalizedEvent({
        id: generateId('alm-clr'),
        rawEventId: 'manual-admin-all-clear',
        incidentId: incident.id,
        gatewayId: 'admin-portal',
        buildingId: incident.buildingId,
        floorId: incident.floorId,
        zoneId: incident.zoneId,
        eventType: 'ALL_CLEAR',
        disposition: 'DISPATCHED',
        dedupKey: generateId('clr'),
        sequenceNo: 0,
        gatewayOccurredAt: nowIso,
        serverReceivedAt: nowIso,
        processedAt: nowIso,
        correlationId: request.correlationId,
        isStaleReplay: false,
        summaryMessage: `[AN TOÀN / HẾT BÁO ĐỘNG] Ban Quản Lý xác nhận sự cố đã được xử lý: ${parsed.data.reason}`,
      });

      let deliveriesCreated = 0;
      if (parsed.data.notify_residents) {
        const devices = await repo.listActiveDevicesByBuilding(incident.buildingId);
        const deliveries = await notifications.createDeliveriesAndOutbox({
          alarmEventId: allClearEvent.id,
          incidentId: incident.id,
          buildingId: incident.buildingId,
          eventType: 'ALL_CLEAR',
          summaryMessage: allClearEvent.summaryMessage,
          occurredAt: nowIso,
          correlationId: request.correlationId,
          targetDevices: devices,
        });
        await notifications.processOutboxAndQueues();
        deliveriesCreated = deliveries.length;
      }

      await repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: request.correlationId,
        actorId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: 'INCIDENT_MANUAL_ALL_CLEAR',
        buildingId: incident.buildingId,
        targetId: incident.id,
        details: { reason: parsed.data.reason, deliveriesCreated },
        createdAt: nowIso,
      });

      return reply.status(200).send({
        incident,
        all_clear_event_id: allClearEvent.id,
        deliveries_created: deliveriesCreated,
      });
    },
  );

  app.get<{ Querystring: { event_type?: string; limit?: string } }>(
    '/api/v1/admin/events',
    { preHandler: anyAdminGuard },
    async (request) => {
      const scope =
        request.authUser!.role === 'SUPER_ADMIN' ? undefined : request.authUser!.buildingIds;
      const eventType =
        request.query.event_type && (EVENT_TYPES as readonly string[]).includes(request.query.event_type)
          ? (request.query.event_type as EventType)
          : undefined;
      const limit = request.query.limit ? Math.min(Number(request.query.limit) || 50, 200) : 50;

      const items = await repo.listNormalizedEvents({ buildingIds: scope, eventType, limit });
      const opsAlerts = await repo.listOpsAlerts(scope);
      return { items, ops_alerts: opsAlerts };
    },
  );

  app.get<{ Params: { alarmEventId: string } }>(
    '/api/v1/admin/events/:alarmEventId/deliveries',
    { preHandler: anyAdminGuard },
    async (request) => {
      const ev = await repo.getNormalizedEventById(request.params.alarmEventId);
      if (!ev) {
        throw new AppError(404, 'NOT_FOUND', 'Alarm event not found.');
      }
      assertBuildingScope(request.authUser!, ev.buildingId);
      const deliveries = await repo.listDeliveriesByAlarmEvent(ev.id);

      const summary = {
        total_target_devices: deliveries.length,
        SUBMITTED_BY_BACKEND: deliveries.filter((d) => d.deliveryStatus === 'SUBMITTED_BY_BACKEND')
          .length,
        ACCEPTED_BY_PUSH_PROVIDER: deliveries.filter(
          (d) => d.deliveryStatus === 'ACCEPTED_BY_PUSH_PROVIDER',
        ).length,
        DELIVERED_TO_DEVICE_APP: deliveries.filter(
          (d) => d.deliveryStatus === 'DELIVERED_TO_DEVICE_APP',
        ).length,
        ACKNOWLEDGED_BY_USER: deliveries.filter((d) => d.deliveryStatus === 'ACKNOWLEDGED_BY_USER')
          .length,
        FAILED_RETRYABLE: deliveries.filter((d) => d.deliveryStatus === 'FAILED_RETRYABLE').length,
        FAILED_PERMANENT: deliveries.filter((d) => d.deliveryStatus === 'FAILED_PERMANENT').length,
        EXPIRED_TTL: deliveries.filter((d) => d.deliveryStatus === 'EXPIRED_TTL').length,
        fallback_hook_triggered_count: deliveries.filter((d) => d.fallbackTriggeredAt !== null)
          .length,
      };

      return { alarm_event_id: ev.id, event_type: ev.eventType, summary, items: deliveries };
    },
  );

  app.get<{ Querystring: { limit?: string } }>(
    '/api/v1/admin/audit-logs',
    { preHandler: managerGuard },
    async (request) => {
      const scope =
        request.authUser!.role === 'SUPER_ADMIN' ? undefined : request.authUser!.buildingIds;
      const limit = request.query.limit ? Math.min(Number(request.query.limit) || 100, 500) : 100;
      const items = await repo.listAuditLogs({ buildingIds: scope, limit });
      return { items };
    },
  );
}
