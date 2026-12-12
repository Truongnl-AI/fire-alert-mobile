import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../security/auth-middleware.js';
import type { IngestionService } from '../services/ingestion.service.js';

const gatewayEventSchema = z.object({
  gateway_id: z.string().min(1),
  building_id: z.string().min(1),
  source_event_id: z.string().min(1),
  sequence_no: z.number().int().nonnegative(),
  occurred_at: z.string().datetime(),
  raw_channel_id: z.string().min(1),
  raw_signal_code: z.string().min(1),
  signal_state: z.string().min(1),
  is_replayed: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const gatewayHeartbeatSchema = z.object({
  gateway_id: z.string().min(1),
  building_id: z.string().min(1),
  sent_at: z.string().datetime(),
  sequence_no: z.number().int().nonnegative().optional(),
  channel_states: z.record(z.string(), z.string()).optional(),
  telemetry: z.record(z.string(), z.unknown()).optional(),
});

function readHeader(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export function registerGatewayRoutes(app: FastifyInstance, ingestion: IngestionService): void {
  app.post('/api/v1/gateway/events', async (request, reply) => {
    const parsed = gatewayEventSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid gateway event payload.', {
        issues: parsed.error.issues,
      });
    }

    const rawBody = (request as { rawBody?: string }).rawBody ?? JSON.stringify(request.body);
    const out = await ingestion.ingestEvent({
      input: parsed.data,
      rawBody,
      certFingerprint: readHeader(request.headers['x-gateway-cert-fp']),
      signature: readHeader(request.headers['x-gateway-signature']),
      timestampHeader: readHeader(request.headers['x-gateway-timestamp']),
      correlationId: request.correlationId,
    });

    if (out.duplicateTier1) {
      return reply.status(202).send({
        status: 'ACCEPTED',
        raw_event_id: out.rawEvent.id,
        processing_disposition: 'DEDUP_SUPPRESSED_TIER1',
        server_received_at: out.rawEvent.serverReceivedAt,
        correlation_id: request.correlationId,
      });
    }

    return reply.status(202).send({
      status: 'ACCEPTED',
      raw_event_id: out.rawEvent.id,
      alarm_event_id: out.result?.normalizedEvent.id ?? null,
      normalized_event_type: out.result?.normalizedEvent.eventType ?? 'UNKNOWN_EVENT',
      processing_disposition: out.result?.normalizedEvent.disposition ?? 'ROUTED_TO_OPS_REVIEW',
      incident_id: out.result?.incident?.id ?? null,
      deliveries_created: out.result?.deliveriesCreated ?? 0,
      server_received_at: out.rawEvent.serverReceivedAt,
      correlation_id: request.correlationId,
    });
  });

  app.post('/api/v1/gateway/heartbeat', async (request, reply) => {
    const parsed = gatewayHeartbeatSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid heartbeat payload.', {
        issues: parsed.error.issues,
      });
    }

    const rawBody = (request as { rawBody?: string }).rawBody ?? JSON.stringify(request.body);
    const out = await ingestion.ingestHeartbeat({
      input: parsed.data,
      rawBody,
      certFingerprint: readHeader(request.headers['x-gateway-cert-fp']),
      signature: readHeader(request.headers['x-gateway-signature']),
      timestampHeader: readHeader(request.headers['x-gateway-timestamp']),
      correlationId: request.correlationId,
    });

    return reply.status(200).send({
      status: 'OK',
      server_time: out.serverTime,
      heartbeat_interval_seconds: out.heartbeatIntervalSeconds,
      gateway_status: out.gatewayStatus,
    });
  });
}
