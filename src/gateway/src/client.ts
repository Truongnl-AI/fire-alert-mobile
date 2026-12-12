import crypto from 'node:crypto';
import { StoreAndForwardBuffer } from './buffer.js';
import { signGatewayRequest } from './signer.js';
import type {
  GatewayConfig,
  GatewayEventPayload,
  GatewayHeartbeatPayload,
} from './types.js';

export interface SendResponse {
  status: number;
  body: unknown;
}

export class OutboundGatewayClient {
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private sequenceNo = 0;

  constructor(
    private readonly config: GatewayConfig,
    public readonly buffer = new StoreAndForwardBuffer(config.bufferFilePath),
  ) {}

  public nextSequence(): number {
    this.sequenceNo += 1;
    return this.sequenceNo;
  }

  public getCurrentSequence(): number {
    return this.sequenceNo;
  }

  public async sendEvent(
    payload: GatewayEventPayload,
    overrides?: { certFingerprint?: string; hmacSecret?: string },
  ): Promise<SendResponse> {
    const endpointPath = '/api/v1/gateway/events';
    const rawBody = JSON.stringify(payload);
    const timestamp = new Date().toISOString();
    const signature = signGatewayRequest({
      secret: overrides?.hmacSecret ?? this.config.hmacSecret,
      method: 'POST',
      path: endpointPath,
      gatewayId: payload.gateway_id,
      buildingId: payload.building_id,
      timestamp,
      sequenceNo: payload.sequence_no,
      rawBody,
    });

    const res = await fetch(`${this.config.baseUrl}${endpointPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-Id': `gw-${crypto.randomUUID()}`,
        'Idempotency-Key': payload.source_event_id,
        'X-Gateway-Cert-Fp': overrides?.certFingerprint ?? this.config.certFingerprint,
        'X-Gateway-Timestamp': timestamp,
        'X-Gateway-Signature': signature,
      },
      body: rawBody,
    });

    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  public async flushBuffer(): Promise<SendResponse[]> {
    const results: SendResponse[] = [];
    const total = this.buffer.size();
    for (let i = 0; i < total; i++) {
      const item = this.buffer.shift();
      if (!item) break;
      try {
        const res = await this.sendEvent(item.payload);
        results.push(res);
        if (res.status >= 500) {
          this.buffer.requeue(item);
        }
      } catch {
        this.buffer.requeue(item);
      }
    }
    return results;
  }

  public async sendHeartbeat(
    channelStates: Record<string, string> = {},
    telemetry: Record<string, unknown> = {},
  ): Promise<SendResponse> {
    const endpointPath = '/api/v1/gateway/heartbeat';
    const payload: GatewayHeartbeatPayload = {
      gateway_id: this.config.gatewayId,
      building_id: this.config.buildingId,
      sent_at: new Date().toISOString(),
      sequence_no: this.sequenceNo,
      channel_states: {
        CH1_FIRE_ALARM: 'INACTIVE',
        CH2_FAULT_TROUBLE: 'INACTIVE',
        CH3_SUPERVISORY: 'INACTIVE',
        CH4_RESET_SILENCE: 'INACTIVE',
        CH5_ENCLOSURE_TAMPER: 'CLOSED',
        ...channelStates,
      },
      telemetry: {
        power_source: 'MAINS',
        ups_battery_pct: 100,
        active_wan: 'ETHERNET',
        local_queue_depth: this.buffer.size(),
        ...telemetry,
      },
    };

    const rawBody = JSON.stringify(payload);
    const timestamp = new Date().toISOString();
    const signature = signGatewayRequest({
      secret: this.config.hmacSecret,
      method: 'POST',
      path: endpointPath,
      gatewayId: payload.gateway_id,
      buildingId: payload.building_id,
      timestamp,
      sequenceNo: payload.sequence_no,
      rawBody,
    });

    const res = await fetch(`${this.config.baseUrl}${endpointPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-Id': `hb-${crypto.randomUUID()}`,
        'X-Gateway-Cert-Fp': this.config.certFingerprint,
        'X-Gateway-Timestamp': timestamp,
        'X-Gateway-Signature': signature,
      },
      body: rawBody,
    });

    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  public startHeartbeatLoop(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      this.sendHeartbeat().catch((err) => {
        console.error('[GatewayClient] Heartbeat failed:', err);
      });
    }, this.config.heartbeatIntervalMs);
  }

  public stopHeartbeatLoop(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
