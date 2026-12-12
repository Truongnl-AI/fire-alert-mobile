import { hashPassword } from '../security/crypto.js';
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

export const TRIAL_SEED = {
  buildingId: 'bldg-trial-01',
  gatewayId: 'gw-trial-01',
  gatewayCertFp: 'fp-trial-gw-01-sha256-0000000000000000000000000000000000000001',
  gatewayHmacSecret: 'fam-trial-gw-01-hmac-secret-key-2026',
  building2Id: 'bldg-trial-02',
  gateway2Id: 'gw-trial-02',
  gateway2CertFp: 'fp-trial-gw-02-sha256-0000000000000000000000000000000000000002',
  gateway2HmacSecret: 'fam-trial-gw-02-hmac-secret-key-2026',
  superAdminMfaSecret: 'JBSWY3DPEHPK3PXR',
  adminMfaSecret: 'JBSWY3DPEHPK3PXP',
  operatorMfaSecret: 'JBSWY3DPEHPK3PXQ',
  admin2MfaSecret: 'JBSWY3DPEHPK3PXS',
  defaultPassword: 'FamTrial@2026',
} as const;

export class MemoryRepository implements AppRepository {
  private buildings = new Map<string, Building>();
  private gateways = new Map<string, Gateway>();
  private users = new Map<string, User>();
  private devices = new Map<string, UserDevice>();
  private rawEvents: RawIntegrationEvent[] = [];
  private rawBySourceKey = new Map<string, RawIntegrationEvent>();
  private normalizedEvents: NormalizedAlarmEvent[] = [];
  private normalizedById = new Map<string, NormalizedAlarmEvent>();
  private incidents = new Map<string, Incident>();
  private deliveries = new Map<string, NotificationDelivery>();
  private outbox = new Map<string, OutboxEvent>();
  private maintenanceWindows: MaintenanceWindow[] = [];
  private auditLogs: AuditLog[] = [];
  private opsAlerts: OpsAlert[] = [];

  constructor(seed = true) {
    if (seed) {
      this.seedTrialData();
    }
  }

  private seedTrialData(): void {
    const now = new Date().toISOString();

    this.buildings.set(TRIAL_SEED.buildingId, {
      id: TRIAL_SEED.buildingId,
      code: 'FAM-TRIAL-01',
      name: 'Tòa nhà Thử nghiệm FAM Tower A',
      address: '123 Đường PCCC, Quận 1, TP. Hồ Chí Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      createdAt: now,
    });

    this.buildings.set(TRIAL_SEED.building2Id, {
      id: TRIAL_SEED.building2Id,
      code: 'FAM-TRIAL-02',
      name: 'Tòa nhà Thử nghiệm FAM Tower B',
      address: '456 Đường PCCC, Quận 3, TP. Hồ Chí Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      createdAt: now,
    });

    this.gateways.set(TRIAL_SEED.gatewayId, {
      id: TRIAL_SEED.gatewayId,
      buildingId: TRIAL_SEED.buildingId,
      name: 'Edge Dry-Contact Gateway #1 (Fire Control Room)',
      certFingerprint: TRIAL_SEED.gatewayCertFp,
      hmacSecret: TRIAL_SEED.gatewayHmacSecret,
      status: 'ACTIVE',
      connectivityStatus: 'ONLINE',
      lastHeartbeatAt: now,
      lastSequenceNo: 0,
      channelMappings: [
        {
          rawChannelId: 'CH1',
          rawSignalCode: 'FIRE_ALARM_ACTIVE',
          eventType: 'FIRE_ALARM',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH2',
          rawSignalCode: 'FAULT_TROUBLE_ACTIVE',
          eventType: 'FAULT_TROUBLE',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH3',
          rawSignalCode: 'SUPERVISORY_ACTIVE',
          eventType: 'SUPERVISORY',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH4',
          rawSignalCode: 'RESET_SILENCE_ACTIVE',
          eventType: 'RESET_SILENCE',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH5',
          rawSignalCode: 'PRE_ALARM_ACTIVE',
          eventType: 'PRE_ALARM',
          floorId: null,
          zoneId: null,
        },
      ],
      channelStates: {
        CH1_FIRE_ALARM: 'INACTIVE',
        CH2_FAULT_TROUBLE: 'INACTIVE',
        CH3_SUPERVISORY: 'INACTIVE',
        CH4_RESET_SILENCE: 'INACTIVE',
        CH5_ENCLOSURE_TAMPER: 'CLOSED',
      },
      telemetry: { power_source: 'MAINS', ups_battery_pct: 100, active_wan: 'ETHERNET' },
      updatedAt: now,
    });

    this.gateways.set(TRIAL_SEED.gateway2Id, {
      id: TRIAL_SEED.gateway2Id,
      buildingId: TRIAL_SEED.building2Id,
      name: 'Edge Dry-Contact Gateway #2 (Tower B Fire Control Room)',
      certFingerprint: TRIAL_SEED.gateway2CertFp,
      hmacSecret: TRIAL_SEED.gateway2HmacSecret,
      status: 'ACTIVE',
      connectivityStatus: 'OFFLINE',
      lastHeartbeatAt: null,
      lastSequenceNo: 0,
      channelMappings: [
        {
          rawChannelId: 'CH1',
          rawSignalCode: 'FIRE_ALARM_ACTIVE',
          eventType: 'FIRE_ALARM',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH2',
          rawSignalCode: 'FAULT_TROUBLE_ACTIVE',
          eventType: 'FAULT_TROUBLE',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH3',
          rawSignalCode: 'SUPERVISORY_ACTIVE',
          eventType: 'SUPERVISORY',
          floorId: null,
          zoneId: null,
        },
        {
          rawChannelId: 'CH4',
          rawSignalCode: 'RESET_SILENCE_ACTIVE',
          eventType: 'RESET_SILENCE',
          floorId: null,
          zoneId: null,
        },
      ],
      channelStates: {
        CH1_FIRE_ALARM: 'INACTIVE',
        CH2_FAULT_TROUBLE: 'INACTIVE',
        CH3_SUPERVISORY: 'INACTIVE',
        CH4_RESET_SILENCE: 'INACTIVE',
        CH5_ENCLOSURE_TAMPER: 'CLOSED',
      },
      telemetry: { power_source: 'MAINS', ups_battery_pct: 100, active_wan: 'ETHERNET' },
      updatedAt: now,
    });

    const pwHash = hashPassword(TRIAL_SEED.defaultPassword, 'fam-trial-static-salt-01');
    const seedUsers: User[] = [
      {
        id: 'usr-super-01',
        email: 'superadmin@fam.local',
        fullName: 'FAM Super Admin',
        passwordHash: pwHash,
        role: 'SUPER_ADMIN',
        buildingIds: [TRIAL_SEED.buildingId, TRIAL_SEED.building2Id],
        mfaEnabled: true,
        mfaSecret: TRIAL_SEED.superAdminMfaSecret,
        isPriorityResponder: true,
        active: true,
      },
      {
        id: 'usr-badmin-01',
        email: 'admin@fam.local',
        fullName: 'Trưởng Ban Quản Lý',
        passwordHash: pwHash,
        role: 'BUILDING_ADMIN',
        buildingIds: [TRIAL_SEED.buildingId],
        mfaEnabled: true,
        mfaSecret: TRIAL_SEED.adminMfaSecret,
        isPriorityResponder: true,
        active: true,
      },
      {
        id: 'usr-badmin-02',
        email: 'admin2@fam.local',
        fullName: 'Trưởng Ban Quản Lý Tower B',
        passwordHash: pwHash,
        role: 'BUILDING_ADMIN',
        buildingIds: [TRIAL_SEED.building2Id],
        mfaEnabled: true,
        mfaSecret: TRIAL_SEED.admin2MfaSecret,
        isPriorityResponder: true,
        active: true,
      },
      {
        id: 'usr-ops-01',
        email: 'operator@fam.local',
        fullName: 'Trực phòng PCCC',
        passwordHash: pwHash,
        role: 'OPERATOR',
        buildingIds: [TRIAL_SEED.buildingId],
        mfaEnabled: true,
        mfaSecret: TRIAL_SEED.operatorMfaSecret,
        isPriorityResponder: true,
        active: true,
      },
      {
        id: 'usr-res-01',
        email: 'resident1@fam.local',
        fullName: 'Cư dân Căn hộ 12A',
        passwordHash: pwHash,
        role: 'END_USER',
        buildingIds: [TRIAL_SEED.buildingId],
        mfaEnabled: false,
        mfaSecret: null,
        isPriorityResponder: false,
        active: true,
      },
      {
        id: 'usr-res-02',
        email: 'resident2@fam.local',
        fullName: 'Cư dân Căn hộ 15B',
        passwordHash: pwHash,
        role: 'END_USER',
        buildingIds: [TRIAL_SEED.buildingId],
        mfaEnabled: false,
        mfaSecret: null,
        isPriorityResponder: false,
        active: true,
      },
      {
        id: 'usr-res-03',
        email: 'resident3@fam.local',
        fullName: 'Cư dân Tower B Căn hộ 08C',
        passwordHash: pwHash,
        role: 'END_USER',
        buildingIds: [TRIAL_SEED.building2Id],
        mfaEnabled: false,
        mfaSecret: null,
        isPriorityResponder: false,
        active: true,
      },
    ];
    for (const u of seedUsers) {
      this.users.set(u.id, u);
    }

    const seedDevices: UserDevice[] = [
      {
        id: 'dev-ios-res-01',
        userId: 'usr-res-01',
        buildingIds: [TRIAL_SEED.buildingId],
        platform: 'IOS',
        pushProvider: 'APNS',
        pushToken: 'apns-trial-token-resident-01',
        tokenStatus: 'ACTIVE',
        osVersion: '18.1',
        appVersion: '0.1.0-trial',
        readiness: {
          notificationPermissionGranted: true,
          timeSensitiveEnabled: true,
          criticalAlertsEnabled: false,
          batteryOptimizationExempt: true,
          soundEnabled: true,
          reportedAt: now,
        },
        updatedAt: now,
      },
      {
        id: 'dev-android-res-02',
        userId: 'usr-res-02',
        buildingIds: [TRIAL_SEED.buildingId],
        platform: 'ANDROID',
        pushProvider: 'FCM',
        pushToken: 'fcm-trial-token-resident-02',
        tokenStatus: 'ACTIVE',
        osVersion: '15',
        appVersion: '0.1.0-trial',
        readiness: {
          notificationPermissionGranted: true,
          timeSensitiveEnabled: true,
          criticalAlertsEnabled: false,
          batteryOptimizationExempt: true,
          soundEnabled: true,
          reportedAt: now,
        },
        updatedAt: now,
      },
      {
        id: 'dev-ios-ops-01',
        userId: 'usr-ops-01',
        buildingIds: [TRIAL_SEED.buildingId],
        platform: 'IOS',
        pushProvider: 'APNS',
        pushToken: 'apns-trial-token-operator-01',
        tokenStatus: 'ACTIVE',
        osVersion: '18.1',
        appVersion: '0.1.0-trial',
        readiness: {
          notificationPermissionGranted: true,
          timeSensitiveEnabled: true,
          criticalAlertsEnabled: false,
          batteryOptimizationExempt: true,
          soundEnabled: true,
          reportedAt: now,
        },
        updatedAt: now,
      },
      {
        id: 'dev-ios-res-03',
        userId: 'usr-res-03',
        buildingIds: [TRIAL_SEED.building2Id],
        platform: 'IOS',
        pushProvider: 'APNS',
        pushToken: 'apns-trial-token-resident-03-bldg2',
        tokenStatus: 'ACTIVE',
        osVersion: '18.1',
        appVersion: '0.1.0-trial',
        readiness: {
          notificationPermissionGranted: true,
          timeSensitiveEnabled: true,
          criticalAlertsEnabled: false,
          batteryOptimizationExempt: true,
          soundEnabled: true,
          reportedAt: now,
        },
        updatedAt: now,
      },
    ];
    for (const d of seedDevices) {
      this.devices.set(d.id, d);
    }
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    // no-op
  }

  async listBuildings(buildingIds?: string[]): Promise<Building[]> {
    const all = [...this.buildings.values()];
    if (!buildingIds) return all;
    return all.filter((b) => buildingIds.includes(b.id));
  }

  async getBuildingById(id: string): Promise<Building | null> {
    return this.buildings.get(id) ?? null;
  }

  async listGateways(buildingIds?: string[]): Promise<Gateway[]> {
    const all = [...this.gateways.values()];
    if (!buildingIds) return all;
    return all.filter((g) => buildingIds.includes(g.buildingId));
  }

  async getGatewayById(id: string): Promise<Gateway | null> {
    return this.gateways.get(id) ?? null;
  }

  async updateGatewayStatus(
    id: string,
    status: GatewayStatus,
    reason?: string | null,
  ): Promise<Gateway | null> {
    const gw = this.gateways.get(id);
    if (!gw) return null;
    const now = new Date().toISOString();
    gw.status = status;
    gw.revokedReason = status === 'REVOKED' ? (reason ?? 'Kill-Switch activated') : null;
    gw.revokedAt = status === 'REVOKED' ? now : null;
    gw.updatedAt = now;
    return gw;
  }

  async updateGatewayHeartbeat(
    id: string,
    heartbeatAt: string,
    channelStates: Record<string, string>,
    telemetry: Record<string, unknown>,
  ): Promise<Gateway | null> {
    const gw = this.gateways.get(id);
    if (!gw) return null;
    gw.lastHeartbeatAt = heartbeatAt;
    gw.connectivityStatus = 'ONLINE';
    gw.channelStates = { ...gw.channelStates, ...channelStates };
    gw.telemetry = { ...gw.telemetry, ...telemetry };
    gw.updatedAt = heartbeatAt;
    return gw;
  }

  async updateGatewaySequence(id: string, sequenceNo: number): Promise<void> {
    const gw = this.gateways.get(id);
    if (gw && sequenceNo > gw.lastSequenceNo) {
      gw.lastSequenceNo = sequenceNo;
      gw.updatedAt = new Date().toISOString();
    }
  }

  async updateGatewayConnectivity(id: string, status: ConnectivityStatus): Promise<void> {
    const gw = this.gateways.get(id);
    if (gw) {
      gw.connectivityStatus = status;
      gw.updatedAt = new Date().toISOString();
    }
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const lower = email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === lower) return u;
    }
    return null;
  }

  async getUserById(id: string): Promise<User | null> {
    return this.users.get(id) ?? null;
  }

  async listUsersByBuilding(buildingId: string): Promise<User[]> {
    return [...this.users.values()].filter((u) => u.active && u.buildingIds.includes(buildingId));
  }

  async upsertDevice(device: UserDevice): Promise<UserDevice> {
    this.devices.set(device.id, device);
    return device;
  }

  async getDeviceById(id: string): Promise<UserDevice | null> {
    return this.devices.get(id) ?? null;
  }

  async updateDeviceReadiness(
    deviceId: string,
    readiness: DeviceReadiness,
  ): Promise<UserDevice | null> {
    const dev = this.devices.get(deviceId);
    if (!dev) return null;
    dev.readiness = readiness;
    dev.updatedAt = new Date().toISOString();
    return dev;
  }

  async markDeviceTokenInvalid(deviceId: string): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (dev) {
      dev.tokenStatus = 'INVALID';
      dev.updatedAt = new Date().toISOString();
    }
  }

  async listActiveDevicesByBuilding(buildingId: string, onlyRoles?: string[]): Promise<UserDevice[]> {
    const result: UserDevice[] = [];
    for (const dev of this.devices.values()) {
      if (dev.tokenStatus !== 'ACTIVE' || !dev.buildingIds.includes(buildingId)) continue;
      if (onlyRoles) {
        const user = this.users.get(dev.userId);
        if (!user || !onlyRoles.includes(user.role)) continue;
      }
      result.push(dev);
    }
    return result;
  }

  async listDevicesByUser(userId: string): Promise<UserDevice[]> {
    return [...this.devices.values()].filter((d) => d.userId === userId);
  }

  async findRawEventBySourceId(
    gatewayId: string,
    sourceEventId: string,
  ): Promise<RawIntegrationEvent | null> {
    return this.rawBySourceKey.get(`${gatewayId}::${sourceEventId}`) ?? null;
  }

  async insertRawEvent(event: RawIntegrationEvent): Promise<RawIntegrationEvent> {
    this.rawEvents.push(event);
    this.rawBySourceKey.set(`${event.gatewayId}::${event.sourceEventId}`, event);
    return event;
  }

  async findRecentDispatchedByDedupKey(
    dedupKey: string,
    sinceIso: string,
  ): Promise<NormalizedAlarmEvent | null> {
    const sinceMs = Date.parse(sinceIso);
    for (let i = this.normalizedEvents.length - 1; i >= 0; i--) {
      const ev = this.normalizedEvents[i];
      if (
        ev.dedupKey === dedupKey &&
        ev.disposition === 'DISPATCHED' &&
        Date.parse(ev.processedAt) >= sinceMs
      ) {
        return ev;
      }
    }
    return null;
  }

  async insertNormalizedEvent(event: NormalizedAlarmEvent): Promise<NormalizedAlarmEvent> {
    this.normalizedEvents.push(event);
    this.normalizedById.set(event.id, event);
    return event;
  }

  async getNormalizedEventById(id: string): Promise<NormalizedAlarmEvent | null> {
    return this.normalizedById.get(id) ?? null;
  }

  async listNormalizedEvents(filters: {
    buildingIds?: string[];
    eventType?: EventType;
    limit?: number;
  }): Promise<NormalizedAlarmEvent[]> {
    let list = [...this.normalizedEvents].reverse();
    if (filters.buildingIds) {
      list = list.filter((e) => filters.buildingIds!.includes(e.buildingId));
    }
    if (filters.eventType) {
      list = list.filter((e) => e.eventType === filters.eventType);
    }
    return list.slice(0, filters.limit ?? 100);
  }

  async getOpenIncidentByScope(
    buildingId: string,
    floorId: string | null,
    zoneId: string | null,
  ): Promise<Incident | null> {
    for (const inc of this.incidents.values()) {
      if (
        inc.buildingId === buildingId &&
        inc.floorId === floorId &&
        inc.zoneId === zoneId &&
        inc.status !== 'RESOLVED_ALL_CLEAR'
      ) {
        return inc;
      }
    }
    return null;
  }

  async getIncidentById(id: string): Promise<Incident | null> {
    return this.incidents.get(id) ?? null;
  }

  async listActiveIncidents(buildingIds: string[]): Promise<Incident[]> {
    return [...this.incidents.values()].filter(
      (inc) => buildingIds.includes(inc.buildingId) && inc.status !== 'RESOLVED_ALL_CLEAR',
    );
  }

  async saveIncident(incident: Incident): Promise<Incident> {
    this.incidents.set(incident.id, incident);
    return incident;
  }

  async insertDelivery(delivery: NotificationDelivery): Promise<NotificationDelivery> {
    this.deliveries.set(delivery.id, delivery);
    return delivery;
  }

  async getDeliveryById(id: string): Promise<NotificationDelivery | null> {
    return this.deliveries.get(id) ?? null;
  }

  async listDeliveriesByAlarmEvent(alarmEventId: string): Promise<NotificationDelivery[]> {
    return [...this.deliveries.values()].filter((d) => d.alarmEventId === alarmEventId);
  }

  async listDeliveriesByUser(userId: string, limit = 50): Promise<NotificationDelivery[]> {
    return [...this.deliveries.values()]
      .filter((d) => d.userId === userId)
      .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
      .slice(0, limit);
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
    const d = this.deliveries.get(id);
    if (!d) return null;
    d.deliveryStatus = patch.deliveryStatus;
    if (patch.providerMessageId !== undefined) d.providerMessageId = patch.providerMessageId;
    if (patch.failureReason !== undefined) d.failureReason = patch.failureReason;
    if (patch.attempts !== undefined) d.attempts = patch.attempts;
    if (patch.providerAcceptedAt !== undefined) d.providerAcceptedAt = patch.providerAcceptedAt;
    if (patch.deliveredToDeviceAt !== undefined) d.deliveredToDeviceAt = patch.deliveredToDeviceAt;
    if (patch.acknowledgedByUserAt !== undefined) d.acknowledgedByUserAt = patch.acknowledgedByUserAt;
    if (patch.fallbackTriggeredAt !== undefined) d.fallbackTriggeredAt = patch.fallbackTriggeredAt;
    return d;
  }

  async listPendingFallbackDeliveries(cutoffIso: string): Promise<NotificationDelivery[]> {
    const cutoffMs = Date.parse(cutoffIso);
    return [...this.deliveries.values()].filter(
      (d) =>
        d.eventType === 'FIRE_ALARM' &&
        d.fallbackTriggeredAt === null &&
        Date.parse(d.submittedAt) <= cutoffMs &&
        d.deliveryStatus !== 'DELIVERED_TO_DEVICE_APP' &&
        d.deliveryStatus !== 'ACKNOWLEDGED_BY_USER',
    );
  }

  async insertOutboxEvent(event: OutboxEvent): Promise<OutboxEvent> {
    this.outbox.set(event.id, event);
    return event;
  }

  async claimPendingOutboxEvents(limit: number): Promise<OutboxEvent[]> {
    const pending = [...this.outbox.values()]
      .filter((o) => o.status === 'PENDING')
      .sort((a, b) => b.priority - a.priority || Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .slice(0, limit);
    return pending;
  }

  async updateOutboxStatus(
    id: string,
    status: OutboxEvent['status'],
    attempts?: number,
  ): Promise<void> {
    const item = this.outbox.get(id);
    if (item) {
      item.status = status;
      if (attempts !== undefined) item.attempts = attempts;
    }
  }

  async getActiveMaintenanceWindow(
    buildingId: string,
    nowIso: string,
  ): Promise<MaintenanceWindow | null> {
    const nowMs = Date.parse(nowIso);
    for (let i = this.maintenanceWindows.length - 1; i >= 0; i--) {
      const w = this.maintenanceWindows[i];
      if (w.buildingId === buildingId && w.active && Date.parse(w.expiresAt) > nowMs) {
        return w;
      }
    }
    return null;
  }

  async saveMaintenanceWindow(window: MaintenanceWindow): Promise<MaintenanceWindow> {
    // Deactivate previous windows for same building
    for (const w of this.maintenanceWindows) {
      if (w.buildingId === window.buildingId && w.active) {
        w.active = false;
      }
    }
    this.maintenanceWindows.push(window);
    return window;
  }

  async insertAuditLog(log: AuditLog): Promise<AuditLog> {
    this.auditLogs.push(log);
    return log;
  }

  async listAuditLogs(filters: { buildingIds?: string[]; limit?: number }): Promise<AuditLog[]> {
    let list = [...this.auditLogs].reverse();
    if (filters.buildingIds) {
      list = list.filter(
        (l) => l.buildingId === null || filters.buildingIds!.includes(l.buildingId),
      );
    }
    return list.slice(0, filters.limit ?? 100);
  }

  async insertOpsAlert(alert: OpsAlert): Promise<OpsAlert> {
    this.opsAlerts.push(alert);
    return alert;
  }

  async listOpsAlerts(buildingIds?: string[]): Promise<OpsAlert[]> {
    const list = [...this.opsAlerts].reverse();
    if (!buildingIds) return list;
    return list.filter((a) => buildingIds.includes(a.buildingId));
  }
}
