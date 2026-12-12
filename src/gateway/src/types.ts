export interface GatewayConfig {
  baseUrl: string;
  gatewayId: string;
  buildingId: string;
  certFingerprint: string;
  hmacSecret: string;
  debounceMs: number;
  heartbeatIntervalMs: number;
  bufferFilePath?: string;
}

export interface GatewayEventPayload {
  gateway_id: string;
  building_id: string;
  source_event_id: string;
  sequence_no: number;
  occurred_at: string;
  raw_channel_id: string;
  raw_signal_code: string;
  signal_state: 'ACTIVE' | 'INACTIVE';
  is_replayed?: boolean;
  metadata?: Record<string, unknown>;
}

export interface GatewayHeartbeatPayload {
  gateway_id: string;
  building_id: string;
  sent_at: string;
  sequence_no: number;
  channel_states: Record<string, string>;
  telemetry: Record<string, unknown>;
}

export interface BufferedEvent {
  priority: number;
  payload: GatewayEventPayload;
  enqueuedAt: string;
  attempts: number;
}
