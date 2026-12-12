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

export interface AppRepository {
  ping(): Promise<boolean>;
  close(): Promise<void>;

  // Buildings
  listBuildings(buildingIds?: string[]): Promise<Building[]>;
  getBuildingById(id: string): Promise<Building | null>;

  // Gateways
  listGateways(buildingIds?: string[]): Promise<Gateway[]>;
  getGatewayById(id: string): Promise<Gateway | null>;
  updateGatewayStatus(
    id: string,
    status: GatewayStatus,
    reason?: string | null,
  ): Promise<Gateway | null>;
  updateGatewayHeartbeat(
    id: string,
    heartbeatAt: string,
    channelStates: Record<string, string>,
    telemetry: Record<string, unknown>,
  ): Promise<Gateway | null>;
  updateGatewaySequence(id: string, sequenceNo: number): Promise<void>;
  updateGatewayConnectivity(id: string, status: ConnectivityStatus): Promise<void>;

  // Users & Devices
  getUserByEmail(email: string): Promise<User | null>;
  getUserById(id: string): Promise<User | null>;
  listUsersByBuilding(buildingId: string): Promise<User[]>;
  upsertDevice(device: UserDevice): Promise<UserDevice>;
  getDeviceById(id: string): Promise<UserDevice | null>;
  updateDeviceReadiness(deviceId: string, readiness: DeviceReadiness): Promise<UserDevice | null>;
  markDeviceTokenInvalid(deviceId: string): Promise<void>;
  listActiveDevicesByBuilding(buildingId: string, onlyRoles?: string[]): Promise<UserDevice[]>;
  listDevicesByUser(userId: string): Promise<UserDevice[]>;

  // Raw & Normalized Events
  findRawEventBySourceId(gatewayId: string, sourceEventId: string): Promise<RawIntegrationEvent | null>;
  insertRawEvent(event: RawIntegrationEvent): Promise<RawIntegrationEvent>;
  findRecentDispatchedByDedupKey(dedupKey: string, sinceIso: string): Promise<NormalizedAlarmEvent | null>;
  insertNormalizedEvent(event: NormalizedAlarmEvent): Promise<NormalizedAlarmEvent>;
  getNormalizedEventById(id: string): Promise<NormalizedAlarmEvent | null>;
  listNormalizedEvents(filters: {
    buildingIds?: string[];
    eventType?: EventType;
    limit?: number;
  }): Promise<NormalizedAlarmEvent[]>;

  // Incidents
  getOpenIncidentByScope(
    buildingId: string,
    floorId: string | null,
    zoneId: string | null,
  ): Promise<Incident | null>;
  getIncidentById(id: string): Promise<Incident | null>;
  listActiveIncidents(buildingIds: string[]): Promise<Incident[]>;
  saveIncident(incident: Incident): Promise<Incident>;

  // Deliveries & Outbox
  insertDelivery(delivery: NotificationDelivery): Promise<NotificationDelivery>;
  getDeliveryById(id: string): Promise<NotificationDelivery | null>;
  listDeliveriesByAlarmEvent(alarmEventId: string): Promise<NotificationDelivery[]>;
  listDeliveriesByUser(userId: string, limit?: number): Promise<NotificationDelivery[]>;
  updateDeliveryStatus(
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
  ): Promise<NotificationDelivery | null>;
  listPendingFallbackDeliveries(cutoffIso: string): Promise<NotificationDelivery[]>;

  insertOutboxEvent(event: OutboxEvent): Promise<OutboxEvent>;
  claimPendingOutboxEvents(limit: number): Promise<OutboxEvent[]>;
  updateOutboxStatus(id: string, status: OutboxEvent['status'], attempts?: number): Promise<void>;

  // Maintenance / Drill Windows
  getActiveMaintenanceWindow(buildingId: string, nowIso: string): Promise<MaintenanceWindow | null>;
  saveMaintenanceWindow(window: MaintenanceWindow): Promise<MaintenanceWindow>;

  // Audit Logs & Ops Alerts
  insertAuditLog(log: AuditLog): Promise<AuditLog>;
  listAuditLogs(filters: { buildingIds?: string[]; limit?: number }): Promise<AuditLog[]>;
  insertOpsAlert(alert: OpsAlert): Promise<OpsAlert>;
  listOpsAlerts(buildingIds?: string[]): Promise<OpsAlert[]>;
}
