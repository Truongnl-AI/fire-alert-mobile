import type { FastifyInstance } from 'fastify';
import type { AppRepository } from '../repositories/repository.interface.js';

export function registerHealthRoutes(app: FastifyInstance, repo: AppRepository): void {
  app.get('/health/live', async () => ({
    status: 'OK',
    service: 'fam-backend',
    timestamp: new Date().toISOString(),
  }));

  app.get('/health/ready', async (_request, reply) => {
    const dbOk = await repo.ping();
    if (!dbOk) {
      return reply.status(503).send({
        status: 'DEGRADED',
        database: 'UNREACHABLE',
        timestamp: new Date().toISOString(),
      });
    }
    return {
      status: 'READY',
      database: 'OK',
      timestamp: new Date().toISOString(),
    };
  });
}
