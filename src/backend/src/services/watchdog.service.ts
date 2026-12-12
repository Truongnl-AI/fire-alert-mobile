import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import { generateId } from '../security/crypto.js';

export class WatchdogService {
  constructor(
    private readonly repo: AppRepository,
    private readonly config: AppConfig,
  ) {}

  /**
   * Detects active gateways silent for > 90s (gatewayOfflineThresholdSeconds).
   * SAFETY RULE: ONLY emits Ops alert (GATEWAY_OFFLINE) — NEVER emits FIRE_ALARM.
   */
  async checkGateways(nowMs = Date.now()): Promise<string[]> {
    const gateways = await this.repo.listGateways();
    const offlineIds: string[] = [];
    const thresholdMs = this.config.gatewayOfflineThresholdSeconds * 1000;

    for (const gw of gateways) {
      if (gw.status !== 'ACTIVE') continue;
      const lastMs = gw.lastHeartbeatAt ? Date.parse(gw.lastHeartbeatAt) : 0;
      const isStale = nowMs - lastMs > thresholdMs;

      if (isStale && gw.connectivityStatus !== 'OFFLINE') {
        await this.repo.updateGatewayConnectivity(gw.id, 'OFFLINE');
        const correlationId = generateId('cor');
        const nowIso = new Date(nowMs).toISOString();

        await this.repo.insertOpsAlert({
          id: generateId('ops'),
          buildingId: gw.buildingId,
          gatewayId: gw.id,
          alertType: 'GATEWAY_OFFLINE',
          message: `Gateway ${gw.id} lost heartbeat for > ${this.config.gatewayOfflineThresholdSeconds}s. Ops inspection required (NOT a fire alarm).`,
          correlationId,
          createdAt: nowIso,
        });

        await this.repo.insertAuditLog({
          id: generateId('aud'),
          correlationId,
          actorId: 'system-watchdog',
          actorRole: 'SYSTEM',
          action: 'GATEWAY_OFFLINE_DETECTED',
          buildingId: gw.buildingId,
          targetId: gw.id,
          details: {
            lastHeartbeatAt: gw.lastHeartbeatAt,
            thresholdSeconds: this.config.gatewayOfflineThresholdSeconds,
          },
          createdAt: nowIso,
        });

        offlineIds.push(gw.id);
      }
    }

    return offlineIds;
  }
}
