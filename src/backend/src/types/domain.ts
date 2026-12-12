export const ANDROID_EMERGENCY_CHANNEL_ID = 'fire_emergency_alerts' as const;

export const EVENT_TYPES = [
  'FIRE_ALARM',
  'PRE_ALARM',
  'SUPERVISORY',
  'FAULT_TROUBLE',
  'TEST_DRILL',
  'RESET_SILENCE',
  'ALL_CLEAR',
  'SYSTEM_HEARTBEAT',
  'UNKNOWN_EVENT',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const DELIVERY_STATUSES = [
  'SUBMITTED_BY_BACKEND',
  'ACCEPTED_BY_PUSH_PROVIDER',
  'DELIVERED_TO_DEVICE_APP',
  'ACKNOWLEDGED_BY_USER',
  'FAILED_RETRYABLE',
  'FAILED_PERMANENT',
  'EXPIRED_TTL',
] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const ROLES = ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR', 'END_USER'] as const;
export type Role = (typeof ROLES)[number];

export type GatewayStatus = 'ACTIVE' | 'REVOKED' | 'QUARANTINED';
export type ConnectivityStatus = 'ONLINE' | 'OFFLINE';
export type IncidentStatus = 'ACTIVE_FIRE' | 'SILENCED' | 'DRILL_ACTIVE' | 'RESOLVED_ALL_CLEAR';
export type Platform = 'IOS' | 'ANDROID';
export type PushProvider = 'APNS' | 'FCM';

export type ProcessingDisposition =
  | 'DISPATCHED'
  | 'DEDUP_SUPPRESSED_TIER1'
  | 'DEDUP_SUPPRESSED_TIER2'
  | 'MAINTENANCE_CONVERTED_TO_DRILL'
  | 'STALE_REPLAY'
  | 'OUT_OF_ORDER_IGNORED'
  | 'ROUTED_TO_OPS_REVIEW'
  | 'STATE_UPDATED_SILENCED';

export interface Building {
  id: string;
  code: string;
  name: string;
  address: string;
  timezone: string;
  createdAt: string;
}

export interface GatewayChannelMapping {
  rawChannelId: string;
  rawSignalCode: string;
  eventType: EventType;
  floorId: string | null;
  zoneId: string | null;
}

export interface Gateway {
  id: string;
  buildingId: string;
  name: string;
  certFingerprint: string;
  hmacSecret: string;
  status: GatewayStatus;
  connectivityStatus: ConnectivityStatus;
  lastHeartbeatAt: string | null;
  lastSequenceNo: number;
  channelMappings: GatewayChannelMapping[];
  channelStates: Record<string, string>;
  telemetry: Record<string, unknown>;
  revokedReason?: string | null;
  revokedAt?: string | null;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  role: Role;
  buildingIds: string[];
  mfaEnabled: boolean;
  mfaSecret?: string | null;
  isPriorityResponder: boolean;
  active: boolean;
}

export interface DeviceReadiness {
  notificationPermissionGranted: boolean;
  timeSensitiveEnabled: boolean;
  criticalAlertsEnabled: boolean;
  batteryOptimizationExempt: boolean;
  soundEnabled: boolean;
  reportedAt: string;
}

export interface UserDevice {
  id: string;
  userId: string;
  buildingIds: string[];
  platform: Platform;
  pushProvider: PushProvider;
  pushToken: string;
  tokenStatus: 'ACTIVE' | 'INVALID';
  osVersion: string;
  appVersion: string;
  readiness: DeviceReadiness | null;
  updatedAt: string;
}

export interface RawIntegrationEvent {
  id: string;
  gatewayId: string;
  buildingId: string;
  sourceEventId: string;
  sequenceNo: number;
  rawChannelId: string;
  rawSignalCode: string;
  signalState: string;
  gatewayOccurredAt: string;
  serverReceivedAt: string;
  correlationId: string;
  isReplayed: boolean;
  rawPayload: Record<string, unknown>;
}

export interface NormalizedAlarmEvent {
  id: string;
  rawEventId: string;
  incidentId: string | null;
  gatewayId: string;
  buildingId: string;
  floorId: string | null;
  zoneId: string | null;
  eventType: EventType;
  disposition: ProcessingDisposition;
  dedupKey: string;
  sequenceNo: number;
  gatewayOccurredAt: string;
  serverReceivedAt: string;
  processedAt: string;
  correlationId: string;
  isStaleReplay: boolean;
  summaryMessage: string;
}

export interface Incident {
  id: string;
  buildingId: string;
  floorId: string | null;
  zoneId: string | null;
  eventType: EventType;
  status: IncidentStatus;
  activatedAt: string;
  lastFireSequenceNo: number;
  silencedAt: string | null;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  latestAlarmEventId: string;
  updatedAt: string;
}

export interface NotificationDelivery {
  id: string;
  alarmEventId: string;
  incidentId: string | null;
  buildingId: string;
  userId: string;
  deviceId: string;
  platform: Platform;
  pushProvider: PushProvider;
  eventType: EventType;
  deliveryStatus: DeliveryStatus;
  providerMessageId: string | null;
  failureReason: string | null;
  attempts: number;
  submittedAt: string;
  providerAcceptedAt: string | null;
  deliveredToDeviceAt: string | null;
  acknowledgedByUserAt: string | null;
  expiresAt: string;
  fallbackTriggeredAt: string | null;
  correlationId: string;
}

export interface OutboxEvent {
  id: string;
  targetQueue: 'APNS' | 'FCM' | 'OPS';
  deliveryId: string | null;
  alarmEventId: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PUBLISHED' | 'EXPIRED_TTL';
  priority: number;
  attempts: number;
  expiresAt: string;
  createdAt: string;
}

export interface MaintenanceWindow {
  id: string;
  buildingId: string;
  mode: 'MAINTENANCE' | 'TEST_DRILL';
  reason: string;
  notifyDrillGroupOnly: boolean;
  createdByUserId: string;
  startedAt: string;
  expiresAt: string;
  active: boolean;
}

export interface AuditLog {
  id: string;
  correlationId: string;
  actorId: string;
  actorRole: string;
  action: string;
  buildingId: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface OpsAlert {
  id: string;
  buildingId: string;
  gatewayId: string | null;
  alertType:
    | 'GATEWAY_OFFLINE'
    | 'GATEWAY_RECOVERED'
    | 'STALE_REPLAY'
    | 'UNKNOWN_EVENT'
    | 'FAULT_TROUBLE'
    | 'SUPERVISORY'
    | 'SECURITY_ALERT';
  message: string;
  correlationId: string;
  createdAt: string;
}
