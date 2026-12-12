import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import { AppError } from '../security/auth-middleware.js';
import {
  buildCanonicalGatewayString,
  generateId,
  verifyGatewayHmac,
} from '../security/crypto.js';
import type { Gateway, RawIntegrationEvent } from '../types/domain.js';
import type { EventProcessorService, ProcessEventResult } from './event-processor.service.js';

interface CachedGateway {
  gateway: Gateway;
  cachedAt: number;
}

export interface GatewayEventInput {
  gateway_id: string;
  building_id: string;
  source_event_id: string;
  sequence_no: number;
  occurred_at: string;
  raw_channel_id: string;
  raw_signal_code: string;
  signal_state: string;
  is_replayed?: boolean;
  metadata?: Record<string, unknown>;
}

export interface GatewayHeartbeatInput {
  gateway_id: string;
  building_id: string;
  sent_at: string;
  sequence_no?: number;
  channel_states?: Record<string, string>;
  telemetry?: Record<string, unknown>;
}

export class IngestionService {
  // In-memory Kill-Switch / Gateway status cache (TTL <= 2s, no Redis needed in trial)
  private gatewayCache = new Map<string, CachedGateway>();

  constructor(
    private readonly repo: AppRepository,
    private readonly processor: EventProcessorService,
    private readonly config: AppConfig,
  ) {}

  public invalidateGatewayCache(gatewayId: string): void {
    this.gatewayCache.delete(gatewayId);
  }

  private async getGatewayWithShortCache(gatewayId: string): Promise<Gateway | null> {
    const cached = this.gatewayCache.get(gatewayId);
    const now = Date.now();
    if (cached && now - cached.cachedAt <= this.config.killSwitchCacheTtlMs) {
      return cached.gateway;
    }
    const gw = await this.repo.getGatewayById(gatewayId);
    if (gw) {
      this.gatewayCache.set(gatewayId, { gateway: gw, cachedAt: now });
    }
    return gw;
  }

  private async authenticateGateway(params: {
    gatewayId: string;
    buildingId: string;
    certFingerprint: string | undefined;
    signature: string | undefined;
    timestampHeader: string | undefined;
    sequenceNo: number;
    method: string;
    path: string;
    rawBody: string;
    correlationId: string;
  }): Promise<Gateway> {
    if (!params.certFingerprint) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing X-Gateway-Cert-Fp header.');
    }

    const gateway = await this.getGatewayWithShortCache(params.gatewayId);
    if (!gateway) {
      throw new AppError(403, 'GATEWAY_CERT_MISMATCH', 'Unknown gateway_id.');
    }

    if (
      gateway.certFingerprint !== params.certFingerprint ||
      gateway.buildingId !== params.buildingId
    ) {
      await this.repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: params.correlationId,
        actorId: params.gatewayId,
        actorRole: 'GATEWAY',
        action: 'GATEWAY_AUTH_BINDING_FAILED',
        buildingId: gateway.buildingId,
        targetId: gateway.id,
        details: { providedBuildingId: params.buildingId },
        createdAt: new Date().toISOString(),
      });
      throw new AppError(
        403,
        'GATEWAY_CERT_MISMATCH',
        'X-Gateway-Cert-Fp does not match (gateway_id, building_id) binding.',
      );
    }

    if (gateway.status !== 'ACTIVE') {
      await this.repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: params.correlationId,
        actorId: gateway.id,
        actorRole: 'GATEWAY',
        action: 'REJECTED_REVOKED_GATEWAY_ATTEMPT',
        buildingId: gateway.buildingId,
        targetId: gateway.id,
        details: { status: gateway.status, reason: gateway.revokedReason },
        createdAt: new Date().toISOString(),
      });
      throw new AppError(
        403,
        'GATEWAY_REVOKED',
        `Gateway ${gateway.id} is ${gateway.status} (Kill-Switch active).`,
      );
    }

    if (!params.signature || !params.timestampHeader) {
      throw new AppError(
        401,
        'TIMESTAMP_SKEW_REJECTED',
        'Missing X-Gateway-Signature or X-Gateway-Timestamp header.',
      );
    }

    const tsMs = Date.parse(params.timestampHeader);
    const maxSkewMs = this.config.gatewayTimestampSkewSeconds * 1000;
    if (Number.isNaN(tsMs) || Math.abs(Date.now() - tsMs) > maxSkewMs) {
      await this.repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: params.correlationId,
        actorId: gateway.id,
        actorRole: 'GATEWAY',
        action: 'GATEWAY_TIMESTAMP_SKEW_REJECTED',
        buildingId: gateway.buildingId,
        targetId: gateway.id,
        details: {
          path: params.path,
          providedTimestamp: params.timestampHeader,
          maxSkewSeconds: this.config.gatewayTimestampSkewSeconds,
        },
        createdAt: new Date().toISOString(),
      });
      throw new AppError(
        401,
        'TIMESTAMP_SKEW_REJECTED',
        `X-Gateway-Timestamp is invalid or exceeds allowed skew of ±${this.config.gatewayTimestampSkewSeconds}s.`,
      );
    }

    const canonical = buildCanonicalGatewayString({
      method: params.method,
      path: params.path,
      gatewayId: params.gatewayId,
      buildingId: params.buildingId,
      timestamp: params.timestampHeader,
      sequenceNo: params.sequenceNo,
      rawBody: params.rawBody,
    });

    const sigOk = verifyGatewayHmac(gateway.hmacSecret, canonical, params.signature);
    if (!sigOk) {
      await this.repo.insertAuditLog({
        id: generateId('aud'),
        correlationId: params.correlationId,
        actorId: gateway.id,
        actorRole: 'GATEWAY',
        action: 'GATEWAY_HMAC_INVALID',
        buildingId: gateway.buildingId,
        targetId: gateway.id,
        details: { path: params.path },
        createdAt: new Date().toISOString(),
      });
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid HMAC-SHA256 gateway signature.');
    }

    return gateway;
  }

  async ingestEvent(params: {
    input: GatewayEventInput;
    rawBody: string;
    certFingerprint: string | undefined;
    signature: string | undefined;
    timestampHeader: string | undefined;
    correlationId: string;
  }): Promise<{
    duplicateTier1: boolean;
    rawEvent: RawIntegrationEvent;
    result?: ProcessEventResult;
  }> {
    const { input } = params;
    const gateway = await this.authenticateGateway({
      gatewayId: input.gateway_id,
      buildingId: input.building_id,
      certFingerprint: params.certFingerprint,
      signature: params.signature,
      timestampHeader: params.timestampHeader,
      sequenceNo: input.sequence_no,
      method: 'POST',
      path: '/api/v1/gateway/events',
      rawBody: params.rawBody,
      correlationId: params.correlationId,
    });

    // Tier-1 Exact Idempotency Check: (gateway_id, source_event_id)
    const existingRaw = await this.repo.findRawEventBySourceId(
      input.gateway_id,
      input.source_event_id,
    );
    if (existingRaw) {
      return { duplicateTier1: true, rawEvent: existingRaw };
    }

    // Monotonic sequence check (non-replayed events must not regress unless explicitly marked replayed/out-of-order)
    if (!input.is_replayed && input.sequence_no <= gateway.lastSequenceNo && gateway.lastSequenceNo > 0) {
      // Allow out-of-order RESET_SILENCE to reach the state guard for auditability,
      // but reject non-replayed sequence regression for other event types as replay protection
      if (input.raw_signal_code !== 'RESET_SILENCE_ACTIVE') {
        throw new AppError(
          409,
          'SEQUENCE_REPLAY_REJECTED',
          `Non-replayed sequence_no ${input.sequence_no} must be greater than lastSequenceNo ${gateway.lastSequenceNo}.`,
        );
      }
    }

    const serverReceivedAt = new Date().toISOString();
    const rawEvent = await this.repo.insertRawEvent({
      id: generateId('raw'),
      gatewayId: input.gateway_id,
      buildingId: input.building_id,
      sourceEventId: input.source_event_id,
      sequenceNo: input.sequence_no,
      rawChannelId: input.raw_channel_id,
      rawSignalCode: input.raw_signal_code,
      signalState: input.signal_state,
      gatewayOccurredAt: input.occurred_at,
      serverReceivedAt,
      correlationId: params.correlationId,
      isReplayed: Boolean(input.is_replayed),
      rawPayload: input as unknown as Record<string, unknown>,
    });

    await this.repo.updateGatewaySequence(gateway.id, input.sequence_no);
    this.invalidateGatewayCache(gateway.id);

    const result = await this.processor.processRawEvent(gateway, rawEvent);
    return { duplicateTier1: false, rawEvent, result };
  }

  async ingestHeartbeat(params: {
    input: GatewayHeartbeatInput;
    rawBody: string;
    certFingerprint: string | undefined;
    signature: string | undefined;
    timestampHeader: string | undefined;
    correlationId: string;
  }): Promise<{ serverTime: string; heartbeatIntervalSeconds: number; gatewayStatus: string }> {
    const { input } = params;
    const gateway = await this.authenticateGateway({
      gatewayId: input.gateway_id,
      buildingId: input.building_id,
      certFingerprint: params.certFingerprint,
      signature: params.signature,
      timestampHeader: params.timestampHeader,
      sequenceNo: input.sequence_no ?? 0,
      method: 'POST',
      path: '/api/v1/gateway/heartbeat',
      rawBody: params.rawBody,
      correlationId: params.correlationId,
    });

    const wasOffline = gateway.connectivityStatus === 'OFFLINE';
    const nowIso = new Date().toISOString();

    await this.repo.updateGatewayHeartbeat(
      gateway.id,
      nowIso,
      input.channel_states ?? {},
      input.telemetry ?? {},
    );
    this.invalidateGatewayCache(gateway.id);

    if (wasOffline) {
      await this.repo.insertOpsAlert({
        id: generateId('ops'),
        buildingId: gateway.buildingId,
        gatewayId: gateway.id,
        alertType: 'GATEWAY_RECOVERED',
        message: `Gateway ${gateway.id} connectivity restored (ONLINE).`,
        correlationId: params.correlationId,
        createdAt: nowIso,
      });
    }

    return {
      serverTime: nowIso,
      heartbeatIntervalSeconds: this.config.heartbeatIntervalSeconds,
      gatewayStatus: gateway.status,
    };
  }
}
