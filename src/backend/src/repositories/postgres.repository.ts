import pg from 'pg';
import type {
  AuditLog,
  Building,
  ConnectivityStatus,
  DeliveryStatus,
  DeviceReadiness,
  EventType,
  Gateway,
  GatewayStatus,
  Incident,
  MaintenanceWindow,
  NormalizedAlarmEvent,
  NotificationDelivery,
  OpsAlert,
  OutboxEvent,
  RawIntegrationEvent,
  User,
  UserDevice,
} from '../types/domain.js';
import type { AppRepository } from './repository.interface.js';

const { Pool } = pg;

export class PostgresRepository implements AppRepository {
  private pool: pg.Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async listBuildings(buildingIds?: string[]): Promise<Building[]> {
    const res = buildingIds
      ? await this.pool.query(
          `SELECT id, code, name, address, timezone, created_at FROM buildings WHERE id = ANY($1::text[]) ORDER BY created_at ASC`,
          [buildingIds],
        )
      : await this.pool.query(
          `SELECT id, code, name, address, timezone, created_at FROM buildings ORDER BY created_at ASC`,
        );
    return res.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      address: r.address ?? '',
      timezone: r.timezone ?? 'Asia/Ho_Chi_Minh',
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async getBuildingById(id: string): Promise<Building | null> {
    const list = await this.listBuildings([id]);
    return list[0] ?? null;
  }

  async listGateways(buildingIds?: string[]): Promise<Gateway[]> {
    const res = buildingIds
      ? await this.pool.query(`SELECT * FROM gateways WHERE building_id = ANY($1::text[])`, [
          buildingIds,
        ])
      : await this.pool.query(`SELECT * FROM gateways`);
    return res.rows.map(this.mapGatewayRow);
  }

  async getGatewayById(id: string): Promise<Gateway | null> {
    const res = await this.pool.query(`SELECT * FROM gateways WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapGatewayRow(res.rows[0]) : null;
  }

  private mapGatewayRow(r: Record<string, any>): Gateway {
    return {
      id: r.id,
      buildingId: r.building_id,
      name: r.name ?? r.id,
      certFingerprint: r.cert_fingerprint,
      hmacSecret: r.hmac_secret,
      status: r.status,
      connectivityStatus: r.connectivity_status ?? 'OFFLINE',
      lastHeartbeatAt: r.last_heartbeat_at ? new Date(r.last_heartbeat_at).toISOString() : null,
      lastSequenceNo: Number(r.last_sequence_no ?? 0),
      channelMappings: r.channel_mappings ?? [],
      channelStates: r.channel_states ?? {},
      telemetry: r.telemetry ?? {},
      revokedReason: r.revoked_reason ?? null,
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
      updatedAt: new Date(r.updated_at ?? Date.now()).toISOString(),
    };
  }

  async updateGatewayStatus(
    id: string,
    status: GatewayStatus,
    reason?: string | null,
  ): Promise<Gateway | null> {
    const res = await this.pool.query(
      `UPDATE gateways
       SET status = $2,
           revoked_reason = CASE WHEN $2 = 'REVOKED' THEN $3 ELSE NULL END,
           revoked_at = CASE WHEN $2 = 'REVOKED' THEN NOW() ELSE NULL END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, status, reason ?? null],
    );
    return res.rows[0] ? this.mapGatewayRow(res.rows[0]) : null;
  }

  async updateGatewayHeartbeat(
    id: string,
    heartbeatAt: string,
    channelStates: Record<string, string>,
    telemetry: Record<string, unknown>,
  ): Promise<Gateway | null> {
    const res = await this.pool.query(
      `UPDATE gateways
       SET last_heartbeat_at = $2,
           connectivity_status = 'ONLINE',
           channel_states = $3::jsonb,
           telemetry = $4::jsonb,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, heartbeatAt, JSON.stringify(channelStates), JSON.stringify(telemetry)],
    );
    return res.rows[0] ? this.mapGatewayRow(res.rows[0]) : null;
  }

  async updateGatewaySequence(id: string, sequenceNo: number): Promise<void> {
    await this.pool.query(
      `UPDATE gateways SET last_sequence_no = GREATEST(last_sequence_no, $2), updated_at = NOW() WHERE id = $1`,
      [id, sequenceNo],
    );
  }

  async updateGatewayConnectivity(id: string, status: ConnectivityStatus): Promise<void> {
    await this.pool.query(
      `UPDATE gateways SET connectivity_status = $2, updated_at = NOW() WHERE id = $1`,
      [id, status],
    );
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE LOWER(email) = LOWER($1)`, [email]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  async getUserById(id: string): Promise<User | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  async listUsersByBuilding(buildingId: string): Promise<User[]> {
    const res = await this.pool.query(
      `SELECT * FROM users WHERE active = true AND $1 = ANY(building_ids)`,
      [buildingId],
    );
    return res.rows.map(this.mapUserRow);
  }

  private mapUserRow(r: Record<string, any>): User {
    return {
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      passwordHash: r.password_hash,
      role: r.role,
      buildingIds: r.building_ids ?? [],
      mfaEnabled: Boolean(r.mfa_enabled),
      mfaSecret: r.mfa_secret ?? null,
      isPriorityResponder: Boolean(r.is_priority_responder),
      active: Boolean(r.active),
    };
  }

  async upsertDevice(device: UserDevice): Promise<UserDevice> {
    await this.pool.query(
      `INSERT INTO user_devices (id, user_id, building_ids, platform, push_provider, push_token, token_status, os_version, app_version, readiness, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)
       ON CONFLICT (id) DO UPDATE SET
         push_token = EXCLUDED.push_token,
         token_status = EXCLUDED.token_status,
         os_version = EXCLUDED.os_version,
         app_version = EXCLUDED.app_version,
         building_ids = EXCLUDED.building_ids,
         updated_at = EXCLUDED.updated_at`,
      [
        device.id,
        device.userId,
        device.buildingIds,
        device.platform,
        device.pushProvider,
        device.pushToken,
        device.tokenStatus,
        device.osVersion,
        device.appVersion,
        device.readiness ? JSON.stringify(device.readiness) : null,
        device.updatedAt,
      ],
    );
    return device;
  }

  async getDeviceById(id: string): Promise<UserDevice | null> {
    const res = await this.pool.query(`SELECT * FROM user_devices WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapDeviceRow(res.rows[0]) : null;
  }

  async updateDeviceReadiness(
    deviceId: string,
    readiness: DeviceReadiness,
  ): Promise<UserDevice | null> {
    const res = await this.pool.query(
      `UPDATE user_devices SET readiness = $2::jsonb, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [deviceId, JSON.stringify(readiness)],
    );
    return res.rows[0] ? this.mapDeviceRow(res.rows[0]) : null;
  }

  async markDeviceTokenInvalid(deviceId: string): Promise<void> {
    await this.pool.query(
      `UPDATE user_devices SET token_status = 'INVALID', updated_at = NOW() WHERE id = $1`,
      [deviceId],
    );
  }

  async listActiveDevicesByBuilding(buildingId: string, onlyRoles?: string[]): Promise<UserDevice[]> {
    const res = onlyRoles
      ? await this.pool.query(
          `SELECT d.* FROM user_devices d
           JOIN users u ON u.id = d.user_id
           WHERE d.token_status = 'ACTIVE' AND $1 = ANY(d.building_ids) AND u.role = ANY($2::text[])`,
          [buildingId, onlyRoles],
        )
      : await this.pool.query(
          `SELECT * FROM user_devices WHERE token_status = 'ACTIVE' AND $1 = ANY(building_ids)`,
          [buildingId],
        );
    return res.rows.map(this.mapDeviceRow);
  }

  async listDevicesByUser(userId: string): Promise<UserDevice[]> {
    const res = await this.pool.query(`SELECT * FROM user_devices WHERE user_id = $1`, [userId]);
    return res.rows.map(this.mapDeviceRow);
  }

  private mapDeviceRow(r: Record<string, any>): UserDevice {
    return {
      id: r.id,
      userId: r.user_id,
      buildingIds: r.building_ids ?? [],
      platform: r.platform,
      pushProvider: r.push_provider,
      pushToken: r.push_token,
      tokenStatus: r.token_status,
      osVersion: r.os_version ?? '',
      appVersion: r.app_version ?? '',
      readiness: r.readiness ?? null,
      updatedAt: new Date(r.updated_at ?? Date.now()).toISOString(),
    };
  }

  async findRawEventBySourceId(
    gatewayId: string,
    sourceEventId: string,
  ): Promise<RawIntegrationEvent | null> {
    const res = await this.pool.query(
      `SELECT * FROM raw_integration_events WHERE gateway_id = $1 AND source_event_id = $2 LIMIT 1`,
      [gatewayId, sourceEventId],
    );
    return res.rows[0] ? this.mapRawEventRow(res.rows[0]) : null;
  }

  async insertRawEvent(event: RawIntegrationEvent): Promise<RawIntegrationEvent> {
    await this.pool.query(
      `INSERT INTO raw_integration_events
       (id, gateway_id, building_id, source_event_id, sequence_no, raw_channel_id, raw_signal_code, signal_state, gateway_occurred_at, server_received_at, correlation_id, is_replayed, raw_payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
       ON CONFLICT (gateway_id, source_event_id) DO NOTHING`,
      [
        event.id,
        event.gatewayId,
        event.buildingId,
        event.sourceEventId,
        event.sequenceNo,
        event.rawChannelId,
        event.rawSignalCode,
        event.signalState,
        event.gatewayOccurredAt,
        event.serverReceivedAt,
        event.correlationId,
        event.isReplayed,
        JSON.stringify(event.rawPayload),
      ],
    );
    return event;
  }

  private mapRawEventRow(r: Record<string, any>): RawIntegrationEvent {
    return {
      id: r.id,
      gatewayId: r.gateway_id,
      buildingId: r.building_id,
      sourceEventId: r.source_event_id,
      sequenceNo: Number(r.sequence_no),
      rawChannelId: r.raw_channel_id,
      rawSignalCode: r.raw_signal_code,
      signalState: r.signal_state,
      gatewayOccurredAt: new Date(r.gateway_occurred_at).toISOString(),
      serverReceivedAt: new Date(r.server_received_at).toISOString(),
      correlationId: r.correlation_id,
      isReplayed: Boolean(r.is_replayed),
      rawPayload: r.raw_payload ?? {},
    };
  }

  async findRecentDispatchedByDedupKey(
    dedupKey: string,
    sinceIso: string,
  ): Promise<NormalizedAlarmEvent | null> {
    const res = await this.pool.query(
      `SELECT * FROM normalized_alarm_events
       WHERE dedup_key = $1 AND disposition = 'DISPATCHED' AND processed_at >= $2
       ORDER BY processed_at DESC LIMIT 1`,
      [dedupKey, sinceIso],
    );
    return res.rows[0] ? this.mapNormalizedRow(res.rows[0]) : null;
  }

  async insertNormalizedEvent(event: NormalizedAlarmEvent): Promise<NormalizedAlarmEvent> {
    await this.pool.query(
      `INSERT INTO normalized_alarm_events
       (id, raw_event_id, incident_id, gateway_id, building_id, floor_id, zone_id, event_type, disposition, dedup_key, sequence_no, gateway_occurred_at, server_received_at, processed_at, correlation_id, is_stale_replay, summary_message)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        event.id,
        event.rawEventId,
        event.incidentId,
        event.gatewayId,
        event.buildingId,
        event.floorId,
        event.zoneId,
        event.eventType,
        event.disposition,
        event.dedupKey,
        event.sequenceNo,
        event.gatewayOccurredAt,
        event.serverReceivedAt,
        event.processedAt,
        event.correlationId,
        event.isStaleReplay,
        event.summaryMessage,
      ],
    );
    return event;
  }

  async getNormalizedEventById(id: string): Promise<NormalizedAlarmEvent | null> {
    const res = await this.pool.query(`SELECT * FROM normalized_alarm_events WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapNormalizedRow(res.rows[0]) : null;
  }

  async listNormalizedEvents(filters: {
    buildingIds?: string[];
    eventType?: EventType;
    limit?: number;
  }): Promise<NormalizedAlarmEvent[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters.buildingIds) {
      params.push(filters.buildingIds);
      clauses.push(`building_id = ANY($${params.length}::text[])`);
    }
    if (filters.eventType) {
      params.push(filters.eventType);
      clauses.push(`event_type = $${params.length}`);
    }
    params.push(filters.limit ?? 100);
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.pool.query(
      `SELECT * FROM normalized_alarm_events ${where} ORDER BY processed_at DESC LIMIT $${params.length}`,
      params,
    );
    return res.rows.map(this.mapNormalizedRow);
  }

  private mapNormalizedRow(r: Record<string, any>): NormalizedAlarmEvent {
    return {
      id: r.id,
      rawEventId: r.raw_event_id,
      incidentId: r.incident_id ?? null,
      gatewayId: r.gateway_id,
      buildingId: r.building_id,
      floorId: r.floor_id ?? null,
      zoneId: r.zone_id ?? null,
      eventType: r.event_type,
      disposition: r.disposition,
      dedupKey: r.dedup_key,
      sequenceNo: Number(r.sequence_no),
      gatewayOccurredAt: new Date(r.gateway_occurred_at).toISOString(),
      serverReceivedAt: new Date(r.server_received_at).toISOString(),
      processedAt: new Date(r.processed_at).toISOString(),
      correlationId: r.correlation_id,
      isStaleReplay: Boolean(r.is_stale_replay),
      summaryMessage: r.summary_message ?? '',
    };
  }

  async getOpenIncidentByScope(
    buildingId: string,
    floorId: string | null,
    zoneId: string | null,
  ): Promise<Incident | null> {
    const res = await this.pool.query(
      `SELECT * FROM incidents
       WHERE building_id = $1
         AND floor_id IS NOT DISTINCT FROM $2
         AND zone_id IS NOT DISTINCT FROM $3
         AND status <> 'RESOLVED_ALL_CLEAR'
       ORDER BY activated_at DESC LIMIT 1`,
      [buildingId, floorId, zoneId],
    );
    return res.rows[0] ? this.mapIncidentRow(res.rows[0]) : null;
  }

  async getIncidentById(id: string): Promise<Incident | null> {
    const res = await this.pool.query(`SELECT * FROM incidents WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapIncidentRow(res.rows[0]) : null;
  }

  async listActiveIncidents(buildingIds: string[]): Promise<Incident[]> {
    const res = await this.pool.query(
      `SELECT * FROM incidents WHERE building_id = ANY($1::text[]) AND status <> 'RESOLVED_ALL_CLEAR' ORDER BY activated_at DESC`,
      [buildingIds],
    );
    return res.rows.map(this.mapIncidentRow);
  }

  async saveIncident(incident: Incident): Promise<Incident> {
    await this.pool.query(
      `INSERT INTO incidents
       (id, building_id, floor_id, zone_id, event_type, status, activated_at, last_fire_sequence_no, silenced_at, resolved_at, resolved_by_user_id, latest_alarm_event_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         last_fire_sequence_no = EXCLUDED.last_fire_sequence_no,
         silenced_at = EXCLUDED.silenced_at,
         resolved_at = EXCLUDED.resolved_at,
         resolved_by_user_id = EXCLUDED.resolved_by_user_id,
         latest_alarm_event_id = EXCLUDED.latest_alarm_event_id,
         updated_at = EXCLUDED.updated_at`,
      [
        incident.id,
        incident.buildingId,
        incident.floorId,
        incident.zoneId,
        incident.eventType,
        incident.status,
        incident.activatedAt,
        incident.lastFireSequenceNo,
        incident.silencedAt,
        incident.resolvedAt,
        incident.resolvedByUserId,
        incident.latestAlarmEventId,
        incident.updatedAt,
      ],
    );
    return incident;
  }

  private mapIncidentRow(r: Record<string, any>): Incident {
    return {
      id: r.id,
      buildingId: r.building_id,
      floorId: r.floor_id ?? null,
      zoneId: r.zone_id ?? null,
      eventType: r.event_type,
      status: r.status,
      activatedAt: new Date(r.activated_at).toISOString(),
      lastFireSequenceNo: Number(r.last_fire_sequence_no ?? 0),
      silencedAt: r.silenced_at ? new Date(r.silenced_at).toISOString() : null,
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
      resolvedByUserId: r.resolved_by_user_id ?? null,
      latestAlarmEventId: r.latest_alarm_event_id,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async insertDelivery(delivery: NotificationDelivery): Promise<NotificationDelivery> {
    await this.pool.query(
      `INSERT INTO notification_deliveries
       (id, alarm_event_id, incident_id, building_id, user_id, device_id, platform, push_provider, event_type, delivery_status, provider_message_id, failure_reason, attempts, submitted_at, provider_accepted_at, delivered_to_device_at, acknowledged_by_user_at, expires_at, fallback_triggered_at, correlation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
      [
        delivery.id,
        delivery.alarmEventId,
        delivery.incidentId,
        delivery.buildingId,
        delivery.userId,
        delivery.deviceId,
        delivery.platform,
        delivery.pushProvider,
        delivery.eventType,
        delivery.deliveryStatus,
        delivery.providerMessageId,
        delivery.failureReason,
        delivery.attempts,
        delivery.submittedAt,
        delivery.providerAcceptedAt,
        delivery.deliveredToDeviceAt,
        delivery.acknowledgedByUserAt,
        delivery.expiresAt,
        delivery.fallbackTriggeredAt,
        delivery.correlationId,
      ],
    );
    return delivery;
  }

  async getDeliveryById(id: string): Promise<NotificationDelivery | null> {
    const res = await this.pool.query(`SELECT * FROM notification_deliveries WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapDeliveryRow(res.rows[0]) : null;
  }

  async listDeliveriesByAlarmEvent(alarmEventId: string): Promise<NotificationDelivery[]> {
    const res = await this.pool.query(
      `SELECT * FROM notification_deliveries WHERE alarm_event_id = $1 ORDER BY submitted_at DESC`,
      [alarmEventId],
    );
    return res.rows.map(this.mapDeliveryRow);
  }

  async listDeliveriesByUser(userId: string, limit = 50): Promise<NotificationDelivery[]> {
    const res = await this.pool.query(
      `SELECT * FROM notification_deliveries WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT $2`,
      [userId, limit],
    );
    return res.rows.map(this.mapDeliveryRow);
  }

  async updateDeliveryStatus(
    id: string,
    patch: {
      deliveryStatus: DeliveryStatus;
      providerMessageId?: string | null;
      failureReason?: string | null;
      attempts?: number;
      providerAcceptedAt?: string | null;
      deliveredToDeviceAt?: string | null;
      acknowledgedByUserAt?: string | null;
      fallbackTriggeredAt?: string | null;
    },
  ): Promise<NotificationDelivery | null> {
    const res = await this.pool.query(
      `UPDATE notification_deliveries
       SET delivery_status = $2,
           provider_message_id = COALESCE($3, provider_message_id),
           failure_reason = COALESCE($4, failure_reason),
           attempts = COALESCE($5, attempts),
           provider_accepted_at = COALESCE($6, provider_accepted_at),
           delivered_to_device_at = COALESCE($7, delivered_to_device_at),
           acknowledged_by_user_at = COALESCE($8, acknowledged_by_user_at),
           fallback_triggered_at = COALESCE($9, fallback_triggered_at)
       WHERE id = $1
       RETURNING *`,
      [
        id,
        patch.deliveryStatus,
        patch.providerMessageId ?? null,
        patch.failureReason ?? null,
        patch.attempts ?? null,
        patch.providerAcceptedAt ?? null,
        patch.deliveredToDeviceAt ?? null,
        patch.acknowledgedByUserAt ?? null,
        patch.fallbackTriggeredAt ?? null,
      ],
    );
    return res.rows[0] ? this.mapDeliveryRow(res.rows[0]) : null;
  }

  async listPendingFallbackDeliveries(cutoffIso: string): Promise<NotificationDelivery[]> {
    const res = await this.pool.query(
      `SELECT * FROM notification_deliveries
       WHERE event_type = 'FIRE_ALARM'
         AND fallback_triggered_at IS NULL
         AND submitted_at <= $1
         AND delivery_status NOT IN ('DELIVERED_TO_DEVICE_APP', 'ACKNOWLEDGED_BY_USER')`,
      [cutoffIso],
    );
    return res.rows.map(this.mapDeliveryRow);
  }

  private mapDeliveryRow(r: Record<string, any>): NotificationDelivery {
    return {
      id: r.id,
      alarmEventId: r.alarm_event_id,
      incidentId: r.incident_id ?? null,
      buildingId: r.building_id,
      userId: r.user_id,
      deviceId: r.device_id,
      platform: r.platform,
      pushProvider: r.push_provider,
      eventType: r.event_type,
      deliveryStatus: r.delivery_status,
      providerMessageId: r.provider_message_id ?? null,
      failureReason: r.failure_reason ?? null,
      attempts: Number(r.attempts ?? 0),
      submittedAt: new Date(r.submitted_at).toISOString(),
      providerAcceptedAt: r.provider_accepted_at ? new Date(r.provider_accepted_at).toISOString() : null,
      deliveredToDeviceAt: r.delivered_to_device_at
        ? new Date(r.delivered_to_device_at).toISOString()
        : null,
      acknowledgedByUserAt: r.acknowledged_by_user_at
        ? new Date(r.acknowledged_by_user_at).toISOString()
        : null,
      expiresAt: new Date(r.expires_at).toISOString(),
      fallbackTriggeredAt: r.fallback_triggered_at
        ? new Date(r.fallback_triggered_at).toISOString()
        : null,
      correlationId: r.correlation_id,
    };
  }

  async insertOutboxEvent(event: OutboxEvent): Promise<OutboxEvent> {
    await this.pool.query(
      `INSERT INTO outbox_events (id, target_queue, delivery_id, alarm_event_id, payload, status, priority, attempts, expires_at, created_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10)`,
      [
        event.id,
        event.targetQueue,
        event.deliveryId,
        event.alarmEventId,
        JSON.stringify(event.payload),
        event.status,
        event.priority,
        event.attempts,
        event.expiresAt,
        event.createdAt,
      ],
    );
    return event;
  }

  async claimPendingOutboxEvents(limit: number): Promise<OutboxEvent[]> {
    const res = await this.pool.query(
      `SELECT * FROM outbox_events
       WHERE status = 'PENDING'
       ORDER BY priority DESC, created_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit],
    );
    return res.rows.map((r) => ({
      id: r.id,
      targetQueue: r.target_queue,
      deliveryId: r.delivery_id ?? null,
      alarmEventId: r.alarm_event_id,
      payload: r.payload ?? {},
      status: r.status,
      priority: Number(r.priority),
      attempts: Number(r.attempts),
      expiresAt: new Date(r.expires_at).toISOString(),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async updateOutboxStatus(
    id: string,
    status: OutboxEvent['status'],
    attempts?: number,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE outbox_events SET status = $2, attempts = COALESCE($3, attempts) WHERE id = $1`,
      [id, status, attempts ?? null],
    );
  }

  async getActiveMaintenanceWindow(
    buildingId: string,
    nowIso: string,
  ): Promise<MaintenanceWindow | null> {
    const res = await this.pool.query(
      `SELECT * FROM building_maintenance_windows
       WHERE building_id = $1 AND active = true AND expires_at > $2
       ORDER BY started_at DESC LIMIT 1`,
      [buildingId, nowIso],
    );
    if (!res.rows[0]) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      buildingId: r.building_id,
      mode: r.mode,
      reason: r.reason,
      notifyDrillGroupOnly: Boolean(r.notify_drill_group_only),
      createdByUserId: r.created_by_user_id,
      startedAt: new Date(r.started_at).toISOString(),
      expiresAt: new Date(r.expires_at).toISOString(),
      active: Boolean(r.active),
    };
  }

  async saveMaintenanceWindow(window: MaintenanceWindow): Promise<MaintenanceWindow> {
    await this.pool.query(
      `UPDATE building_maintenance_windows SET active = false WHERE building_id = $1 AND active = true`,
      [window.buildingId],
    );
    await this.pool.query(
      `INSERT INTO building_maintenance_windows (id, building_id, mode, reason, notify_drill_group_only, created_by_user_id, started_at, expires_at, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        window.id,
        window.buildingId,
        window.mode,
        window.reason,
        window.notifyDrillGroupOnly,
        window.createdByUserId,
        window.startedAt,
        window.expiresAt,
        window.active,
      ],
    );
    return window;
  }

  async insertAuditLog(log: AuditLog): Promise<AuditLog> {
    await this.pool.query(
      `INSERT INTO audit_logs (id, correlation_id, actor_id, actor_role, action, building_id, target_id, details, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,
      [
        log.id,
        log.correlationId,
        log.actorId,
        log.actorRole,
        log.action,
        log.buildingId,
        log.targetId,
        JSON.stringify(log.details),
        log.createdAt,
      ],
    );
    return log;
  }

  async listAuditLogs(filters: { buildingIds?: string[]; limit?: number }): Promise<AuditLog[]> {
    const res = filters.buildingIds
      ? await this.pool.query(
          `SELECT * FROM audit_logs WHERE building_id IS NULL OR building_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT $2`,
          [filters.buildingIds, filters.limit ?? 100],
        )
      : await this.pool.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1`, [
          filters.limit ?? 100,
        ]);
    return res.rows.map((r) => ({
      id: r.id,
      correlationId: r.correlation_id,
      actorId: r.actor_id,
      actorRole: r.actor_role,
      action: r.action,
      buildingId: r.building_id ?? null,
      targetId: r.target_id ?? null,
      details: r.details ?? {},
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async insertOpsAlert(alert: OpsAlert): Promise<OpsAlert> {
    await this.pool.query(
      `INSERT INTO ops_alerts (id, building_id, gateway_id, alert_type, message, correlation_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        alert.id,
        alert.buildingId,
        alert.gatewayId,
        alert.alertType,
        alert.message,
        alert.correlationId,
        alert.createdAt,
      ],
    );
    return alert;
  }

  async listOpsAlerts(buildingIds?: string[]): Promise<OpsAlert[]> {
    const res = buildingIds
      ? await this.pool.query(
          `SELECT * FROM ops_alerts WHERE building_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 100`,
          [buildingIds],
        )
      : await this.pool.query(`SELECT * FROM ops_alerts ORDER BY created_at DESC LIMIT 100`);
    return res.rows.map((r) => ({
      id: r.id,
      buildingId: r.building_id,
      gatewayId: r.gateway_id ?? null,
      alertType: r.alert_type,
      message: r.message,
      correlationId: r.correlation_id,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
}
