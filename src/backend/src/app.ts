import Fastify, { type FastifyInstance } from 'fastify';
import { loadConfig, type AppConfig } from './config/env.js';
import { MemoryRepository } from './repositories/memory.repository.js';
import { PostgresRepository } from './repositories/postgres.repository.js';
import type { AppRepository } from './repositories/repository.interface.js';
import { registerAdminRoutes } from './routes/admin.routes.js';
import { registerGatewayRoutes } from './routes/gateway.routes.js';
import { registerHealthRoutes } from './routes/health.routes.js';
import { registerMobileRoutes } from './routes/mobile.routes.js';
import { AppError } from './security/auth-middleware.js';
import { generateId } from './security/crypto.js';
import { EventProcessorService } from './services/event-processor.service.js';
import { IngestionService } from './services/ingestion.service.js';
import { NotificationService } from './services/notification.service.js';
import { WatchdogService } from './services/watchdog.service.js';

export interface BuiltApp {
  app: FastifyInstance;
  repo: AppRepository;
  config: AppConfig;
  services: {
    ingestion: IngestionService;
    processor: EventProcessorService;
    notifications: NotificationService;
    watchdog: WatchdogService;
  };
}

export function buildApp(
  configOverrides: Partial<AppConfig> = {},
  customRepo?: AppRepository,
): BuiltApp {
  const config = loadConfig(configOverrides);
  const repo: AppRepository =
    customRepo ??
    (config.storageMode === 'postgres'
      ? new PostgresRepository(config.databaseUrl)
      : new MemoryRepository(true));

  const notifications = new NotificationService(repo, config);
  const processor = new EventProcessorService(repo, notifications, config);
  const ingestion = new IngestionService(repo, processor, config);
  const watchdog = new WatchdogService(repo, config);

  const app = Fastify({
    logger: false,
  });

  // Preserve raw JSON body string for exact HMAC-SHA256 verification
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const raw = typeof body === 'string' ? body : body.toString('utf8');
    (req as { rawBody?: string }).rawBody = raw;
    if (!raw.trim()) {
      done(null, {});
      return;
    }
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      done(new AppError(400, 'VALIDATION_ERROR', 'Malformed JSON body.'), undefined);
    }
  });

  // Correlation ID + CORS Allowlist (no wildcard '*')
  app.addHook('onRequest', async (request, reply) => {
    const incoming = request.headers['x-correlation-id'];
    const corrId = (Array.isArray(incoming) ? incoming[0] : incoming) ?? generateId('cor');
    request.correlationId = corrId;
    reply.header('X-Correlation-Id', corrId);

    const originHeader = request.headers.origin;
    const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
    if (origin && config.corsAllowedOrigins.includes(origin)) {
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Vary', 'Origin');
    }
    reply.header(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Correlation-Id, Idempotency-Key, X-MFA-Token, X-Gateway-Cert-Fp, X-Gateway-Signature, X-Gateway-Timestamp',
    );
    reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');

    if (request.method === 'OPTIONS') {
      return reply.status(204).send();
    }
  });

  // Standard Error Envelope
  app.setErrorHandler((err, request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          correlation_id: request.correlationId ?? 'unknown',
          timestamp: new Date().toISOString(),
          details: err.details,
        },
      });
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message,
        correlation_id: request.correlationId ?? 'unknown',
        timestamp: new Date().toISOString(),
        details: {},
      },
    });
  });

  registerHealthRoutes(app, repo);
  registerGatewayRoutes(app, ingestion);
  registerMobileRoutes(app, repo, notifications, config);
  registerAdminRoutes(app, repo, ingestion, notifications, config);

  return {
    app,
    repo,
    config,
    services: { ingestion, processor, notifications, watchdog },
  };
}
