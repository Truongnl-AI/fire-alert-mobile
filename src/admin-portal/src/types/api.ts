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

export type Role = 'SUPER_ADMIN' | 'BUILDING_ADMIN' | 'OPERATOR' | 'END_USER';
export type GatewayStatus = 'ACTIVE' | 'REVOKED' | 'QUARANTINED';
export type ConnectivityStatus = 'ONLINE' | 'OFFLINE';
export type IncidentStatus = 'ACTIVE_FIRE' | 'SILENCED' | 'DRILL_ACTIVE' | 'RESOLVED_ALL_CLEAR';
export type Platform = 'IOS' | 'ANDROID';
export type PushProvider = 'APNS' | 'FCM';

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  building_ids: string[];
  mfa_enabled: boolean;
}

export interface AuthSession {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
}

export interface LoginResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  user: AuthUser;
}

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

export interface NormalizedAlarmEvent {
  id: string;
  rawEventId: string;
  incidentId: string | null;
  gatewayId: string;
  buildingId: string;
  floorId: string | null;
  zoneId: string | null;
  eventType: EventType;
  disposition: string;
  dedupKey: string;
  sequenceNo: number;
  gatewayOccurredAt: string;
  serverReceivedAt: string;
  processedAt: string;
  correlationId: string;
  isStaleReplay: boolean;
  summaryMessage: string;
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

export interface DeliveryReportSummary {
  total_target_devices: number;
  SUBMITTED_BY_BACKEND: number;
  ACCEPTED_BY_PUSH_PROVIDER: number;
  DELIVERED_TO_DEVICE_APP: number;
  ACKNOWLEDGED_BY_USER: number;
  FAILED_RETRYABLE: number;
  FAILED_PERMANENT: number;
  EXPIRED_TTL: number;
  fallback_hook_triggered_count: number;
}

export interface DeliveryReportResponse {
  alarm_event_id: string;
  event_type: EventType;
  summary: DeliveryReportSummary;
  items: NotificationDelivery[];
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

export interface DeviceReadinessRecord {
  deviceId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: Role;
  buildingId: string;
  platform: Platform;
  pushProvider: PushProvider;
  tokenStatus: 'ACTIVE' | 'INVALID';
  osVersion: string;
  appVersion: string;
  notificationPermissionGranted: boolean;
  timeSensitiveEnabled: boolean;
  criticalAlertsEnabled: boolean;
  batteryOptimizationExempt: boolean;
  soundEnabled: boolean;
  lastDeliveryStatus?: DeliveryStatus;
  lastUpdatedAt: string;
  source: 'TRIAL_SEED_BASELINE' | 'LIVE_DELIVERY_TELEMETRY';
}

export type AdminScreenId =
  | 'ADM-02'
  | 'ADM-03'
  | 'ADM-04'
  | 'ADM-05'
  | 'ADM-06'
  | 'ADM-07';
