import crypto from 'node:crypto';
import { OutboundGatewayClient } from './client.js';
import { DryContactDebouncer } from './debouncer.js';
import type { GatewayConfig, GatewayEventPayload } from './types.js';

export type SimulationMode =
  | 'SIM-01'
  | 'SIM-02'
  | 'SIM-03'
  | 'SIM-04'
  | 'SIM-05'
  | 'SIM-06'
  | 'SIM-07'
  | 'SIM-08';

const DEFAULT_CONFIG: GatewayConfig = {
  baseUrl: process.env.BACKEND_URL ?? 'http://localhost:3000',
  gatewayId: process.env.GATEWAY_ID ?? 'gw-trial-01',
  buildingId: process.env.BUILDING_ID ?? 'bldg-trial-01',
  certFingerprint:
    process.env.GATEWAY_CERT_FP ??
    'fp-trial-gw-01-sha256-0000000000000000000000000000000000000001',
  hmacSecret: process.env.GATEWAY_HMAC_SECRET ?? 'fam-trial-gw-01-hmac-secret-key-2026',
  debounceMs: Number(process.env.DEBOUNCE_MS ?? 250),
  heartbeatIntervalMs: Number(process.env.HEARTBEAT_INTERVAL_MS ?? 30_000),
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makePayload(
  client: OutboundGatewayClient,
  cfg: GatewayConfig,
  overrides: Partial<GatewayEventPayload> & {
    raw_channel_id: string;
    raw_signal_code: string;
  },
): GatewayEventPayload {
  return {
    gateway_id: cfg.gatewayId,
    building_id: cfg.buildingId,
    source_event_id: overrides.source_event_id ?? `sim-${crypto.randomUUID()}`,
    sequence_no: overrides.sequence_no ?? client.nextSequence(),
    occurred_at: overrides.occurred_at ?? new Date().toISOString(),
    raw_channel_id: overrides.raw_channel_id,
    raw_signal_code: overrides.raw_signal_code,
    signal_state: overrides.signal_state ?? 'ACTIVE',
    is_replayed: overrides.is_replayed ?? false,
    metadata: overrides.metadata ?? { simulator: true, debounce_ms: cfg.debounceMs },
  };
}

export async function runSimulation(
  mode: SimulationMode,
  cfg: GatewayConfig = DEFAULT_CONFIG,
): Promise<void> {
  const client = new OutboundGatewayClient(cfg);
  console.log(`\n=== Running Dry Contact Gateway Simulator: ${mode} ===`);

  switch (mode) {
    case 'SIM-01': {
      console.log('[SIM-01] Real Fire Alarm E2E (250ms debounce -> FIRE_ALARM -> RESET_SILENCE)');
      const stableSignals: string[] = [];
      const debouncer = new DryContactDebouncer(cfg.debounceMs, (sig) => {
        stableSignals.push(sig.signalCode);
      });
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'ACTIVE');
      await sleep(cfg.debounceMs + 50);
      debouncer.reset();

      if (stableSignals.includes('FIRE_ALARM_ACTIVE')) {
        const fireRes = await client.sendEvent(
          makePayload(client, cfg, { raw_channel_id: 'CH1', raw_signal_code: 'FIRE_ALARM_ACTIVE' }),
        );
        console.log('FIRE_ALARM response:', fireRes.status, JSON.stringify(fireRes.body));

        await sleep(300);
        const resetRes = await client.sendEvent(
          makePayload(client, cfg, {
            raw_channel_id: 'CH4',
            raw_signal_code: 'RESET_SILENCE_ACTIVE',
          }),
        );
        console.log('RESET_SILENCE response:', resetRes.status, JSON.stringify(resetRes.body));
      }
      break;
    }

    case 'SIM-02': {
      console.log('[SIM-02] Contact Bounce / Chatter (< 250ms pulses must be filtered at edge)');
      let emitted = 0;
      const debouncer = new DryContactDebouncer(cfg.debounceMs, () => {
        emitted += 1;
      });
      for (let i = 0; i < 6; i++) {
        debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', i % 2 === 0 ? 'ACTIVE' : 'INACTIVE');
        await sleep(60);
      }
      await sleep(cfg.debounceMs + 50);
      debouncer.reset();
      console.log(
        `Chatter result -> bounceFilteredCount=${debouncer.bounceFilteredCount}, emittedToBackend=${emitted}`,
      );
      break;
    }

    case 'SIM-03': {
      console.log('[SIM-03] Duplicate Storm (Tier-1 same source_event_id + Tier-2 within 30s)');
      const first = makePayload(client, cfg, {
        raw_channel_id: 'CH1',
        raw_signal_code: 'FIRE_ALARM_ACTIVE',
      });
      const r1 = await client.sendEvent(first);
      const r2 = await client.sendEvent({ ...first, is_replayed: true }); // Tier-1 exact duplicate
      const r3 = await client.sendEvent(
        makePayload(client, cfg, { raw_channel_id: 'CH1', raw_signal_code: 'FIRE_ALARM_ACTIVE' }),
      ); // Tier-2 semantic duplicate within 30s
      console.log('Event #1:', r1.status, JSON.stringify(r1.body));
      console.log('Event #2 (Tier-1 exact dup):', r2.status, JSON.stringify(r2.body));
      console.log('Event #3 (Tier-2 30s dedup):', r3.status, JSON.stringify(r3.body));
      break;
    }

    case 'SIM-04': {
      console.log('[SIM-04] Heartbeat & Offline / Recovery Telemetry (30s heartbeat / 90s offline threshold)');
      const hb = await client.sendHeartbeat(
        { CH1_FIRE_ALARM: 'INACTIVE' },
        { power_source: 'UPS_BATTERY', ups_battery_pct: 92, active_wan: '4G_LTE', lte_rssi_dbm: -81 },
      );
      console.log('Heartbeat response:', hb.status, JSON.stringify(hb.body));
      break;
    }

    case 'SIM-05': {
      console.log('[SIM-05] Hard Stale Replay (age > 300s -> MUST NOT trigger resident push)');
      const staleTime = new Date(Date.now() - 420_000).toISOString(); // 7 minutes old
      const stalePayload = makePayload(client, cfg, {
        raw_channel_id: 'CH1',
        raw_signal_code: 'FIRE_ALARM_ACTIVE',
        occurred_at: staleTime,
        is_replayed: true,
      });
      client.buffer.enqueue(stalePayload);
      const results = await client.flushBuffer();
      console.log('Stale replay response:', JSON.stringify(results));
      break;
    }

    case 'SIM-06': {
      console.log('[SIM-06] Unknown / Unmapped Event (NEVER auto-classified as FIRE_ALARM)');
      const res = await client.sendEvent(
        makePayload(client, cfg, {
          raw_channel_id: 'CH99',
          raw_signal_code: 'UNMAPPED_VENDOR_CODE_XYZ',
        }),
      );
      console.log('UNKNOWN_EVENT response:', res.status, JSON.stringify(res.body));
      break;
    }

    case 'SIM-07': {
      console.log('[SIM-07] Fault/Supervisory (Ops-only) + Invalid HMAC Security Rejection');
      const faultRes = await client.sendEvent(
        makePayload(client, cfg, {
          raw_channel_id: 'CH2',
          raw_signal_code: 'FAULT_TROUBLE_ACTIVE',
        }),
      );
      const supvRes = await client.sendEvent(
        makePayload(client, cfg, {
          raw_channel_id: 'CH3',
          raw_signal_code: 'SUPERVISORY_ACTIVE',
        }),
      );
      const badSigRes = await client.sendEvent(
        makePayload(client, cfg, {
          raw_channel_id: 'CH1',
          raw_signal_code: 'FIRE_ALARM_ACTIVE',
        }),
        { hmacSecret: 'WRONG_TAMPERED_SECRET' },
      );
      console.log('FAULT_TROUBLE (Ops-only):', faultRes.status, JSON.stringify(faultRes.body));
      console.log('SUPERVISORY (Ops-only):', supvRes.status, JSON.stringify(supvRes.body));
      console.log('Tampered HMAC rejection:', badSigRes.status, JSON.stringify(badSigRes.body));
      break;
    }

    case 'SIM-08': {
      console.log('[SIM-08] Out-of-Order RESET_SILENCE (older ts/seq than active FIRE_ALARM)');
      const now = Date.now();
      const seqOlder = client.nextSequence();
      const seqNewer = client.nextSequence();
      const fireRes = await client.sendEvent(
        makePayload(client, cfg, {
          raw_channel_id: 'CH1',
          raw_signal_code: 'FIRE_ALARM_ACTIVE',
          sequence_no: seqNewer,
          occurred_at: new Date(now).toISOString(),
        }),
      );
      const oldResetRes = await client.sendEvent(
        makePayload(client, cfg, {
          raw_channel_id: 'CH4',
          raw_signal_code: 'RESET_SILENCE_ACTIVE',
          sequence_no: seqOlder,
          occurred_at: new Date(now - 5_000).toISOString(),
          is_replayed: true,
        }),
      );
      console.log('Newer FIRE_ALARM:', fireRes.status, JSON.stringify(fireRes.body));
      console.log('Older RESET_SILENCE:', oldResetRes.status, JSON.stringify(oldResetRes.body));
      break;
    }
  }
}

// CLI execution entrypoint
const isDirectRun =
  process.argv[1] && process.argv[1].toLowerCase().endsWith('simulator.ts');
if (isDirectRun) {
  const arg = (process.argv[2] ?? 'SIM-01').toUpperCase() as SimulationMode;
  const validModes: SimulationMode[] = [
    'SIM-01',
    'SIM-02',
    'SIM-03',
    'SIM-04',
    'SIM-05',
    'SIM-06',
    'SIM-07',
    'SIM-08',
  ];
  if (!validModes.includes(arg)) {
    console.error(`Usage: tsx src/simulator.ts <${validModes.join('|')}>`);
    process.exit(1);
  }
  runSimulation(arg).catch((err) => {
    console.error('[Simulator] Error:', err);
    process.exit(1);
  });
}
