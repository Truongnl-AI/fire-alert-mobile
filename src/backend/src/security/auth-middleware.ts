import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import type { Role } from '../types/domain.js';
import { verifyJwt, verifyTotp, type JwtPayload } from './crypto.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: JwtPayload;
    correlationId: string;
  }
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function requireAuth(config: AppConfig, allowedRoles?: Role[]) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization Bearer token.');
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifyJwt(token, config.jwtSecret);
    if (!payload) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired access token.');
    }
    if (allowedRoles && !allowedRoles.includes(payload.role)) {
      throw new AppError(403, 'FORBIDDEN', `Role ${payload.role} is not permitted for this action.`);
    }
    request.authUser = payload;
  };
}

export function requireMfa(config: AppConfig, repo: AppRepository) {
  // Per-instance in-memory replay cache: key = `${userId}:${code}` -> usedAtMs (60s TTL)
  const usedTotpCodes = new Map<string, number>();
  const REPLAY_TTL_MS = 60_000;

  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const mfaHeader = request.headers['x-mfa-token'];
    const token = (Array.isArray(mfaHeader) ? mfaHeader[0] : mfaHeader)?.trim();
    if (!token) {
      throw new AppError(
        403,
        'MFA_REQUIRED',
        'Valid X-MFA-Token header is required for this privileged operation.',
      );
    }

    const authUser = request.authUser;
    if (!authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required before MFA verification.');
    }

    const nowMs = Date.now();
    // Prune expired replay cache entries
    for (const [k, usedAt] of usedTotpCodes.entries()) {
      if (nowMs - usedAt > REPLAY_TTL_MS) {
        usedTotpCodes.delete(k);
      }
    }

    const user = await repo.getUserById(authUser.sub);
    if (user?.mfaSecret && verifyTotp(user.mfaSecret, token, nowMs)) {
      const replayKey = `${user.id}:${token}`;
      const previousUse = usedTotpCodes.get(replayKey);
      if (previousUse !== undefined && nowMs - previousUse <= REPLAY_TTL_MS) {
        throw new AppError(
          403,
          'MFA_CODE_REPLAYED',
          'TOTP code has already been used within the replay protection window.',
        );
      }
      usedTotpCodes.set(replayKey, nowMs);
      return;
    }

    // Fallback to static trial MFA code ONLY when explicitly enabled (local dev/trial)
    if (config.allowTrialStaticMfa && token === config.trialMfaCode) {
      return;
    }

    throw new AppError(
      403,
      'MFA_REQUIRED',
      'Invalid or expired X-MFA-Token for this privileged operation.',
    );
  };
}

export function assertBuildingScope(user: JwtPayload, buildingId: string): void {
  if (user.role === 'SUPER_ADMIN') return;
  if (!user.buildingIds.includes(buildingId)) {
    throw new AppError(403, 'FORBIDDEN', `User does not have access to building ${buildingId}.`);
  }
}
