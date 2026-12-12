import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import { AppError, requireAuth } from '../security/auth-middleware.js';
import { generateId, signJwt, verifyPassword } from '../security/crypto.js';
import type { NotificationService } from '../services/notification.service.js';
import { ANDROID_EMERGENCY_CHANNEL_ID } from '../types/domain.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerDeviceSchema = z.object({
  device_id: z.string().min(1),
  platform: z.enum(['IOS', 'ANDROID']),
  push_provider: z.enum(['APNS', 'FCM']).optional(),
  push_token: z.string().min(1),
  os_version: z.string().default(''),
  app_version: z.string().default(''),
});

const readinessSchema = z.object({
  device_id: z.string().min(1),
  notification_permission_granted: z.boolean(),
  time_sensitive_enabled: z.boolean().default(false),
  critical_alerts_enabled: z.boolean().default(false),
  battery_optimization_exempt: z.boolean().default(false),
  sound_enabled: z.boolean().default(true),
  reported_at: z.string().datetime().optional(),
});

const receiptSchema = z.object({
  device_id: z.string().min(1),
  received_at_device: z.string().datetime().optional(),
});

const ackSchema = z.object({
  device_id: z.string().min(1),
  acknowledged_at_device: z.string().datetime().optional(),
  user_status: z.string().optional(),
});

const selfTestSchema = z.object({
  device_id: z.string().min(1),
});

export function registerMobileRoutes(
  app: FastifyInstance,
  repo: AppRepository,
  notifications: NotificationService,
  config: AppConfig,
): void {
  const authGuard = requireAuth(config);

  app.post('/api/v1/mobile/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid login payload.');
    }
    const user = await repo.getUserByEmail(parsed.data.email);
    if (!user || !user.active || !verifyPassword(parsed.data.password, user.passwordHash)) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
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
      android_channel_id: ANDROID_EMERGENCY_CHANNEL_ID,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.fullName,
        role: user.role,
        building_ids: user.buildingIds,
      },
    });
  });

  app.post('/api/v1/mobile/devices/register', { preHandler: authGuard }, async (request, reply) => {
    const parsed = registerDeviceSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid device registration payload.');
    }
    const authUser = request.authUser!;
    const pushProvider =
      parsed.data.push_provider ?? (parsed.data.platform === 'IOS' ? 'APNS' : 'FCM');

    const device = await repo.upsertDevice({
      id: parsed.data.device_id,
      userId: authUser.sub,
      buildingIds: authUser.buildingIds,
      platform: parsed.data.platform,
      pushProvider,
      pushToken: parsed.data.push_token,
      tokenStatus: 'ACTIVE',
      osVersion: parsed.data.os_version,
      appVersion: parsed.data.app_version,
      readiness: null,
      updatedAt: new Date().toISOString(),
    });

    return reply.status(200).send({
      device_id: device.id,
      token_status: device.tokenStatus,
      platform: device.platform,
      push_provider: device.pushProvider,
      updated_at: device.updatedAt,
    });
  });

  app.post('/api/v1/mobile/devices/readiness', { preHandler: authGuard }, async (request, reply) => {
    const parsed = readinessSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid readiness telemetry payload.');
    }
    const dev = await repo.getDeviceById(parsed.data.device_id);
    if (!dev || dev.userId !== request.authUser!.sub) {
      throw new AppError(404, 'NOT_FOUND', 'Device not found for current user.');
    }

    const updated = await repo.updateDeviceReadiness(dev.id, {
      notificationPermissionGranted: parsed.data.notification_permission_granted,
      timeSensitiveEnabled: parsed.data.time_sensitive_enabled,
      criticalAlertsEnabled: parsed.data.critical_alerts_enabled,
      batteryOptimizationExempt: parsed.data.battery_optimization_exempt,
      soundEnabled: parsed.data.sound_enabled,
      reportedAt: parsed.data.reported_at ?? new Date().toISOString(),
    });

    return reply.status(200).send({
      device_id: updated!.id,
      readiness: updated!.readiness,
      updated_at: updated!.updatedAt,
    });
  });

  app.get('/api/v1/mobile/alerts/active', { preHandler: authGuard }, async (request) => {
    const authUser = request.authUser!;
    const activeIncidents = await repo.listActiveIncidents(authUser.buildingIds);
    const userDeliveries = await repo.listDeliveriesByUser(authUser.sub, 50);

    const items = activeIncidents.map((inc) => {
      const latestDelivery = userDeliveries.find((d) => d.incidentId === inc.id) ?? null;
      return {
        incident_id: inc.id,
        alarm_event_id: inc.latestAlarmEventId,
        building_id: inc.buildingId,
        floor_id: inc.floorId,
        zone_id: inc.zoneId,
        event_type: inc.eventType,
        status: inc.status,
        activated_at: inc.activatedAt,
        delivery_id: latestDelivery?.id ?? null,
        delivery_status: latestDelivery?.deliveryStatus ?? null,
        disclaimer:
          'Kênh thông báo bổ trợ — Luôn tuân theo còi/đèn báo cháy và hướng dẫn sơ tán tại tòa nhà.',
      };
    });

    return { items };
  });

  app.get('/api/v1/mobile/alerts/history', { preHandler: authGuard }, async (request) => {
    const authUser = request.authUser!;
    const deliveries = await repo.listDeliveriesByUser(authUser.sub, 50);
    // Filter out technical/unknown events for END_USER
    const visible =
      authUser.role === 'END_USER'
        ? deliveries.filter(
            (d) =>
              d.eventType === 'FIRE_ALARM' ||
              d.eventType === 'PRE_ALARM' ||
              d.eventType === 'TEST_DRILL' ||
              d.eventType === 'ALL_CLEAR',
          )
        : deliveries;

    return { items: visible };
  });

  app.get<{ Params: { alarmEventId: string } }>(
    '/api/v1/mobile/alerts/:alarmEventId',
    { preHandler: authGuard },
    async (request) => {
      const ev = await repo.getNormalizedEventById(request.params.alarmEventId);
      if (!ev) {
        throw new AppError(404, 'NOT_FOUND', 'Alarm event not found.');
      }
      if (
        request.authUser!.role !== 'SUPER_ADMIN' &&
        !request.authUser!.buildingIds.includes(ev.buildingId)
      ) {
        throw new AppError(403, 'FORBIDDEN', 'No access to this building alarm event.');
      }
      if (
        request.authUser!.role === 'END_USER' &&
        (ev.eventType === 'FAULT_TROUBLE' ||
          ev.eventType === 'SUPERVISORY' ||
          ev.eventType === 'UNKNOWN_EVENT')
      ) {
        throw new AppError(403, 'FORBIDDEN', 'Technical event is restricted to operations staff.');
      }
      return { event: ev };
    },
  );

  app.post<{ Params: { deliveryId: string } }>(
    '/api/v1/mobile/alerts/:deliveryId/receipt',
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = receiptSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid receipt payload.');
      }
      const delivery = await repo.getDeliveryById(request.params.deliveryId);
      if (!delivery || delivery.userId !== request.authUser!.sub) {
        throw new AppError(404, 'NOT_FOUND', 'Delivery record not found.');
      }
      const nowIso = parsed.data.received_at_device ?? new Date().toISOString();
      const nextStatus =
        delivery.deliveryStatus === 'ACKNOWLEDGED_BY_USER'
          ? 'ACKNOWLEDGED_BY_USER'
          : 'DELIVERED_TO_DEVICE_APP';

      const updated = await repo.updateDeliveryStatus(delivery.id, {
        deliveryStatus: nextStatus,
        deliveredToDeviceAt: delivery.deliveredToDeviceAt ?? nowIso,
      });
      return reply.status(200).send({
        delivery_id: updated!.id,
        delivery_status: updated!.deliveryStatus,
        delivered_to_device_at: updated!.deliveredToDeviceAt,
      });
    },
  );

  app.post<{ Params: { deliveryId: string } }>(
    '/api/v1/mobile/alerts/:deliveryId/ack',
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = ackSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid ack payload.');
      }
      const delivery = await repo.getDeliveryById(request.params.deliveryId);
      if (!delivery || delivery.userId !== request.authUser!.sub) {
        throw new AppError(404, 'NOT_FOUND', 'Delivery record not found.');
      }
      const nowIso = parsed.data.acknowledged_at_device ?? new Date().toISOString();
      const updated = await repo.updateDeliveryStatus(delivery.id, {
        deliveryStatus: 'ACKNOWLEDGED_BY_USER',
        deliveredToDeviceAt: delivery.deliveredToDeviceAt ?? nowIso,
        acknowledgedByUserAt: nowIso,
      });
      return reply.status(200).send({
        delivery_id: updated!.id,
        delivery_status: updated!.deliveryStatus,
        acknowledged_by_user_at: updated!.acknowledgedByUserAt,
      });
    },
  );

  app.post('/api/v1/mobile/devices/self-test', { preHandler: authGuard }, async (request, reply) => {
    const parsed = selfTestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid self-test payload.');
    }
    const device = await repo.getDeviceById(parsed.data.device_id);
    if (!device || device.userId !== request.authUser!.sub) {
      throw new AppError(404, 'NOT_FOUND', 'Device not found for current user.');
    }
    const nowIso = new Date().toISOString();
    const alarmEventId = generateId('alm-test');
    const deliveries = await notifications.createDeliveriesAndOutbox({
      alarmEventId,
      incidentId: null,
      buildingId: device.buildingIds[0] ?? 'bldg-trial-01',
      eventType: 'TEST_DRILL',
      summaryMessage: '[TỰ KIỂM TRA] Thiết bị của bạn đã sẵn sàng nhận thông báo khẩn cấp.',
      occurredAt: nowIso,
      correlationId: request.correlationId,
      targetDevices: [device],
    });
    await notifications.processOutboxAndQueues();

    return reply.status(202).send({
      status: 'ACCEPTED',
      delivery_id: deliveries[0]?.id ?? null,
      event_type: 'TEST_DRILL',
      correlation_id: request.correlationId,
    });
  });
}
