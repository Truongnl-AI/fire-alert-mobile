import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import { AppError } from '../security/auth-middleware.js';
import { generateId, sha256Hex } from '../security/crypto.js';
import type {
  EventType,
  Gateway,
  Incident,
  NormalizedAlarmEvent,
  ProcessingDisposition,
  RawIntegrationEvent,
} from '../types/domain.js';
import type { NotificationService } from './notification.service.js';

export interface ProcessEventResult {
  normalizedEvent: NormalizedAlarmEvent;
  incident: Incident | null;
  deliveriesCreated: number;
}

export class EventProcessorService {
  constructor(
    private readonly repo: AppRepository,
    private readonly notifications: NotificationService,
    private readonly config: AppConfig,
  ) {}

  async processRawEvent(
    gateway: Gateway,
    raw: RawIntegrationEvent,
  ): Promise<ProcessEventResult> {
    const nowIso = new Date().toISOString();
    const serverMs = Date.parse(raw.serverReceivedAt);
    const occurredMs = Date.parse(raw.gatewayOccurredAt);
    const maxFutureSkewMs = this.config.gatewayTimestampSkewSeconds * 1000;

    if (Number.isNaN(occurredMs) || occurredMs > serverMs + maxFutureSkewMs) {
      throw new AppError(
        400,
        'INVALID_TIMESTAMP',
        `Event occurred_at is invalid or in the future beyond +${this.config.gatewayTimestampSkewSeconds}s.`,
      );
    }

    const ageSeconds = (serverMs - occurredMs) / 1000;

    // 1. Canonical Event Mapping — UNKNOWN_EVENT is NEVER auto-classified as FIRE_ALARM
    const mapping = gateway.channelMappings.find(
      (m) => m.rawChannelId === raw.rawChannelId && m.rawSignalCode === raw.rawSignalCode,
    );

    let eventType: EventType = mapping ? mapping.eventType : 'UNKNOWN_EVENT';
    const floorId = mapping?.floorId ?? null;
    const zoneId = mapping?.zoneId ?? null;

    const dedupKey = sha256Hex(
      `${raw.buildingId}:${floorId ?? 'ALL'}:${zoneId ?? 'ALL'}:${eventType}`,
    );

    // 2. UNKNOWN_EVENT Safety Guard
    if (eventType === 'UNKNOWN_EVENT') {
      const normalized = await this.saveNormalized({
        raw,
        incidentId: null,
        floorId,
        zoneId,
        eventType: 'UNKNOWN_EVENT',
        disposition: 'ROUTED_TO_OPS_REVIEW',
        dedupKey,
        processedAt: nowIso,
        isStaleReplay: false,
        summaryMessage: `Unmapped signal (${raw.rawChannelId}/${raw.rawSignalCode}) routed to Ops review. NEVER classified as FIRE_ALARM.`,
      });

      await this.repo.insertOpsAlert({
        id: generateId('ops'),
        buildingId: raw.buildingId,
        gatewayId: raw.gatewayId,
        alertType: 'UNKNOWN_EVENT',
        message: normalized.summaryMessage,
        correlationId: raw.correlationId,
        createdAt: nowIso,
      });

      return { normalizedEvent: normalized, incident: null, deliveriesCreated: 0 };
    }

    // 3. Hard Stale Replay Cutoff (Contract Freeze #6: age > 300s MUST NOT trigger resident push)
    if (ageSeconds > this.config.staleReplayCutoffSeconds) {
      const normalized = await this.saveNormalized({
        raw,
        incidentId: null,
        floorId,
        zoneId,
        eventType,
        disposition: 'STALE_REPLAY',
        dedupKey,
        processedAt: nowIso,
        isStaleReplay: true,
        summaryMessage: `Stale replay (${Math.round(ageSeconds)}s > ${this.config.staleReplayCutoffSeconds}s) for ${eventType} archived without resident push.`,
      });

      await this.repo.insertOpsAlert({
        id: generateId('ops'),
        buildingId: raw.buildingId,
        gatewayId: raw.gatewayId,
        alertType: 'STALE_REPLAY',
        message: normalized.summaryMessage,
        correlationId: raw.correlationId,
        createdAt: nowIso,
      });

      await this.repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: raw.correlationId,
        actorId: raw.gatewayId,
        actorRole: 'GATEWAY',
        action: 'STALE_REPLAY_SUPPRESSED',
        buildingId: raw.buildingId,
        targetId: normalized.id,
        details: { eventType, ageSeconds: Math.round(ageSeconds), cutoff: this.config.staleReplayCutoffSeconds },
        createdAt: nowIso,
      });

      return { normalizedEvent: normalized, incident: null, deliveriesCreated: 0 };
    }

    // 4. Ops-only technical events (FAULT_TROUBLE / SUPERVISORY)
    if (eventType === 'FAULT_TROUBLE' || eventType === 'SUPERVISORY') {
      const normalized = await this.saveNormalized({
        raw,
        incidentId: null,
        floorId,
        zoneId,
        eventType,
        disposition: 'ROUTED_TO_OPS_REVIEW',
        dedupKey,
        processedAt: nowIso,
        isStaleReplay: false,
        summaryMessage: `Technical ${eventType} detected on ${gateway.name}.`,
      });

      await this.repo.insertOpsAlert({
        id: generateId('ops'),
        buildingId: raw.buildingId,
        gatewayId: raw.gatewayId,
        alertType: eventType,
        message: normalized.summaryMessage,
        correlationId: raw.correlationId,
        createdAt: nowIso,
      });

      // Notify only OPERATOR / BUILDING_ADMIN / SUPER_ADMIN devices (never END_USER)
      const opsDevices = await this.repo.listActiveDevicesByBuilding(raw.buildingId, [
        'OPERATOR',
        'BUILDING_ADMIN',
        'SUPER_ADMIN',
      ]);
      const deliveries = await this.notifications.createDeliveriesAndOutbox({
        alarmEventId: normalized.id,
        incidentId: null,
        buildingId: raw.buildingId,
        eventType,
        summaryMessage: normalized.summaryMessage,
        occurredAt: raw.gatewayOccurredAt,
        correlationId: raw.correlationId,
        targetDevices: opsDevices,
      });
      await this.notifications.processOutboxAndQueues();

      return { normalizedEvent: normalized, incident: null, deliveriesCreated: deliveries.length };
    }

    // 5. Maintenance / Drill Mode Check
    const maintenanceWindow = await this.repo.getActiveMaintenanceWindow(raw.buildingId, nowIso);
    let disposition: ProcessingDisposition = 'DISPATCHED';
    let targetRoles: string[] | undefined = undefined;

    if (maintenanceWindow && (eventType === 'FIRE_ALARM' || eventType === 'PRE_ALARM')) {
      eventType = 'TEST_DRILL';
      disposition = 'MAINTENANCE_CONVERTED_TO_DRILL';
      if (maintenanceWindow.notifyDrillGroupOnly) {
        targetRoles = ['OPERATOR', 'BUILDING_ADMIN', 'SUPER_ADMIN'];
      }
    }

    // 6. Tier-2 Semantic Deduplication (30s sliding window)
    if (eventType === 'FIRE_ALARM' || eventType === 'PRE_ALARM' || eventType === 'TEST_DRILL') {
      const effectiveDedupKey = sha256Hex(
        `${raw.buildingId}:${floorId ?? 'ALL'}:${zoneId ?? 'ALL'}:${eventType}`,
      );
      const sinceIso = new Date(
        Date.now() - this.config.dedupWindowSeconds * 1000,
      ).toISOString();
      const recent = await this.repo.findRecentDispatchedByDedupKey(effectiveDedupKey, sinceIso);
      if (recent) {
        const suppressed = await this.saveNormalized({
          raw,
          incidentId: recent.incidentId,
          floorId,
          zoneId,
          eventType,
          disposition: 'DEDUP_SUPPRESSED_TIER2',
          dedupKey: effectiveDedupKey,
          processedAt: nowIso,
          isStaleReplay: false,
          summaryMessage: `Duplicate ${eventType} suppressed within ${this.config.dedupWindowSeconds}s dedup window.`,
        });
        return {
          normalizedEvent: suppressed,
          incident: recent.incidentId ? await this.repo.getIncidentById(recent.incidentId) : null,
          deliveriesCreated: 0,
        };
      }
    }

    // 7. Incident State Machine & Out-of-Order Guard
    const existingIncident = await this.repo.getOpenIncidentByScope(
      raw.buildingId,
      floorId,
      zoneId,
    );

    if (eventType === 'RESET_SILENCE') {
      if (!existingIncident) {
        const normalized = await this.saveNormalized({
          raw,
          incidentId: null,
          floorId,
          zoneId,
          eventType,
          disposition: 'OUT_OF_ORDER_IGNORED',
          dedupKey,
          processedAt: nowIso,
          isStaleReplay: false,
          summaryMessage: 'RESET_SILENCE received with no active incident.',
        });
        return { normalizedEvent: normalized, incident: null, deliveriesCreated: 0 };
      }

      const fireMs = Date.parse(existingIncident.activatedAt);
      const isOlderTimestamp = occurredMs < fireMs;
      const isOlderSequence = raw.sequenceNo <= existingIncident.lastFireSequenceNo;

      if (isOlderTimestamp || isOlderSequence) {
        const ignored = await this.saveNormalized({
          raw,
          incidentId: existingIncident.id,
          floorId,
          zoneId,
          eventType,
          disposition: 'OUT_OF_ORDER_IGNORED',
          dedupKey,
          processedAt: nowIso,
          isStaleReplay: false,
          summaryMessage: `Out-of-order RESET_SILENCE (seq=${raw.sequenceNo}, ts=${raw.gatewayOccurredAt}) ignored to protect ACTIVE_FIRE.`,
        });
        return {
          normalizedEvent: ignored,
          incident: existingIncident,
          deliveriesCreated: 0,
        };
      }

      // Valid RESET_SILENCE -> transition to SILENCED only (NEVER auto-emit ALL_CLEAR)
      existingIncident.status = 'SILENCED';
      existingIncident.silencedAt = raw.gatewayOccurredAt;
      existingIncident.updatedAt = nowIso;
      await this.repo.saveIncident(existingIncident);

      const normalized = await this.saveNormalized({
        raw,
        incidentId: existingIncident.id,
        floorId,
        zoneId,
        eventType,
        disposition: 'STATE_UPDATED_SILENCED',
        dedupKey,
        processedAt: nowIso,
        isStaleReplay: false,
        summaryMessage:
          'FACP silenced/reset. Incident moved to SILENCED; manual human confirmation required for ALL_CLEAR.',
      });
      return {
        normalizedEvent: normalized,
        incident: existingIncident,
        deliveriesCreated: 0,
      };
    }

    // 8. FIRE_ALARM / PRE_ALARM / TEST_DRILL -> Create or Update Incident + Dispatch Push
    const building = await this.repo.getBuildingById(raw.buildingId);
    const buildingLabel = building ? building.name : raw.buildingId;
    const summaryMessage =
      eventType === 'TEST_DRILL'
        ? `[DIỄN TẬP / THỬ NGHIỆM] Báo cháy thử nghiệm tại ${buildingLabel}.`
        : `[KHẨN CẤP] PHÁT HIỆN TÍN HIỆU BÁO CHÁY tại ${buildingLabel}. Vui lòng tuân theo còi/đèn và lối thoát hiểm!`;

    const effectiveDedupKey = sha256Hex(
      `${raw.buildingId}:${floorId ?? 'ALL'}:${zoneId ?? 'ALL'}:${eventType}`,
    );

    const alarmEventId = generateId('alm');
    let incident: Incident;
    if (existingIncident) {
      existingIncident.status = eventType === 'TEST_DRILL' ? 'DRILL_ACTIVE' : 'ACTIVE_FIRE';
      existingIncident.eventType = eventType;
      existingIncident.lastFireSequenceNo = Math.max(
        existingIncident.lastFireSequenceNo,
        raw.sequenceNo,
      );
      existingIncident.latestAlarmEventId = alarmEventId;
      existingIncident.updatedAt = nowIso;
      incident = await this.repo.saveIncident(existingIncident);
    } else {
      incident = await this.repo.saveIncident({
        id: generateId('inc'),
        buildingId: raw.buildingId,
        floorId,
        zoneId,
        eventType,
        status: eventType === 'TEST_DRILL' ? 'DRILL_ACTIVE' : 'ACTIVE_FIRE',
        activatedAt: raw.gatewayOccurredAt,
        lastFireSequenceNo: raw.sequenceNo,
        silencedAt: null,
        resolvedAt: null,
        resolvedByUserId: null,
        latestAlarmEventId: alarmEventId,
        updatedAt: nowIso,
      });
    }

    const normalized = await this.saveNormalized({
      idOverride: alarmEventId,
      raw,
      incidentId: incident.id,
      floorId,
      zoneId,
      eventType,
      disposition,
      dedupKey: effectiveDedupKey,
      processedAt: nowIso,
      isStaleReplay: false,
      summaryMessage,
    });

    const targetDevices = await this.repo.listActiveDevicesByBuilding(raw.buildingId, targetRoles);
    const deliveries = await this.notifications.createDeliveriesAndOutbox({
      alarmEventId: normalized.id,
      incidentId: incident.id,
      buildingId: raw.buildingId,
      eventType,
      summaryMessage,
      occurredAt: raw.gatewayOccurredAt,
      correlationId: raw.correlationId,
      targetDevices,
    });

    // Drain outbox immediately for low latency in Trial/MVP
    await this.notifications.processOutboxAndQueues();

    return {
      normalizedEvent: normalized,
      incident,
      deliveriesCreated: deliveries.length,
    };
  }

  private async saveNormalized(params: {
    idOverride?: string;
    raw: RawIntegrationEvent;
    incidentId: string | null;
    floorId: string | null;
    zoneId: string | null;
    eventType: EventType;
    disposition: ProcessingDisposition;
    dedupKey: string;
    processedAt: string;
    isStaleReplay: boolean;
    summaryMessage: string;
  }): Promise<NormalizedAlarmEvent> {
    return this.repo.insertNormalizedEvent({
      id: params.idOverride ?? generateId('alm'),
      rawEventId: params.raw.id,
      incidentId: params.incidentId,
      gatewayId: params.raw.gatewayId,
      buildingId: params.raw.buildingId,
      floorId: params.floorId,
      zoneId: params.zoneId,
      eventType: params.eventType,
      disposition: params.disposition,
      dedupKey: params.dedupKey,
      sequenceNo: params.raw.sequenceNo,
      gatewayOccurredAt: params.raw.gatewayOccurredAt,
      serverReceivedAt: params.raw.serverReceivedAt,
      processedAt: params.processedAt,
      correlationId: params.raw.correlationId,
      isStaleReplay: params.isStaleReplay,
      summaryMessage: params.summaryMessage,
    });
  }
}
