import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import { TRIAL_SEED } from '../src/repositories/memory.repository.js';
import { signGatewayRequest } from '../../gateway/src/signer.js';

function createTestApp(): BuiltApp {
  return buildApp({
    storageMode: 'memory',
    enableBackgroundWorkers: false,
  });
}

function buildSignedEventRequest(params: {
  sourceEventId: string;
  sequenceNo: number;
  rawChannelId: string;
  rawSignalCode: string;
  signalState?: string;
  occurredAt?: string;
}) {
  const body = {
    gateway_id: TRIAL_SEED.gatewayId,
    building_id: TRIAL_SEED.buildingId,
    source_event_id: params.sourceEventId,
    sequence_no: params.sequenceNo,
    occurred_at: params.occurredAt ?? new Date().toISOString(),
    raw_channel_id: params.rawChannelId,
    raw_signal_code: params.rawSignalCode,
    signal_state: params.signalState ?? 'ACTIVE',
  };
  const rawBody = JSON.stringify(body);
  const timestamp = new Date().toISOString();
  const signature = signGatewayRequest({
    secret: TRIAL_SEED.gatewayHmacSecret,
    method: 'POST',
    path: '/api/v1/gateway/events',
    gatewayId: TRIAL_SEED.gatewayId,
    buildingId: TRIAL_SEED.buildingId,
    timestamp,
    sequenceNo: params.sequenceNo,
    rawBody,
  });

  return {
    rawBody,
    headers: {
      'content-type': 'application/json',
      'x-gateway-cert-fp': TRIAL_SEED.gatewayCertFp,
      'x-gateway-signature': signature,
      'x-gateway-timestamp': timestamp,
    },
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

describe('FAM Phase 2 Sprint 3 – Load & Reliability Benchmarks', () => {
  const appsToClose: BuiltApp[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const built = appsToClose.pop()!;
      await built.app.close();
      await built.repo.close();
    }
  });

  function registerApp(): BuiltApp {
    const built = createTestApp();
    appsToClose.push(built);
    return built;
  }

  it('Benchmark 1: Ingestion & Processing Latency (50 distinct signed events, p95 <= 500ms)', async () => {
    const built = registerApp();
    const channels = [
      { ch: 'CH1', code: 'FIRE_ALARM_ACTIVE' },
      { ch: 'CH2', code: 'FAULT_TROUBLE_ACTIVE' },
      { ch: 'CH3', code: 'SUPERVISORY_ACTIVE' },
      { ch: 'CH5', code: 'PRE_ALARM_ACTIVE' },
    ];

    const latenciesMs: number[] = [];

    for (let i = 1; i <= 50; i++) {
      const target = channels[(i - 1) % channels.length];
      const req = buildSignedEventRequest({
        sourceEventId: `bench1-evt-${i}`,
        sequenceNo: i,
        rawChannelId: target.ch,
        rawSignalCode: target.code,
      });

      const t0 = performance.now();
      const res = await built.app.inject({
        method: 'POST',
        url: '/api/v1/gateway/events',
        headers: req.headers,
        payload: req.rawBody,
      });
      const elapsed = performance.now() - t0;

      expect(res.statusCode).toBe(202);
      latenciesMs.push(elapsed);
    }

    const sorted = [...latenciesMs].sort((a, b) => a - b);
    const p50 = percentile(sorted, 50);
    const p95 = percentile(sorted, 95);
    const p99 = percentile(sorted, 99);

    console.info(
      `[BENCHMARK 1] 50 distinct signed events | p50=${p50.toFixed(2)}ms | p95=${p95.toFixed(2)}ms | p99=${p99.toFixed(2)}ms`,
    );

    expect(p95).toBeLessThanOrEqual(500);
    expect(p99).toBeLessThanOrEqual(1500);
  });

  it('Benchmark 2: 1,000-Device Fan-out & Tier-1 Priority (100% accepted, totalSubmitMs <= 10,000ms, 0 duplicates)', async () => {
    const built = registerApp();
    const nowIso = new Date().toISOString();

    // Seed 19 additional Tier-1 OPERATOR devices (total 20 Tier-1 including seeded dev-ios-ops-01)
    const tier1DeviceIds = new Set<string>(['dev-ios-ops-01']);
    for (let i = 2; i <= 20; i++) {
      const isIos = i % 2 === 0;
      const deviceId = `dev-tier1-ops-${String(i).padStart(2, '0')}`;
      tier1DeviceIds.add(deviceId);
      await built.repo.upsertDevice({
        id: deviceId,
        userId: 'usr-ops-01',
        buildingIds: [TRIAL_SEED.buildingId],
        platform: isIos ? 'IOS' : 'ANDROID',
        pushProvider: isIos ? 'APNS' : 'FCM',
        pushToken: `${isIos ? 'apns' : 'fcm'}-bench2-ops-${i}`,
        tokenStatus: 'ACTIVE',
        osVersion: isIos ? '18.1' : '15',
        appVersion: '0.1.0-trial',
        readiness: null,
        updatedAt: nowIso,
      });
    }

    // Seed 978 additional Tier-2 END_USER devices (total = 3 seeded + 19 Tier-1 + 978 Tier-2 = 1,000 devices)
    for (let i = 1; i <= 978; i++) {
      const isIos = i % 2 === 1;
      const deviceId = `dev-tier2-res-${String(i).padStart(4, '0')}`;
      await built.repo.upsertDevice({
        id: deviceId,
        userId: isIos ? 'usr-res-01' : 'usr-res-02',
        buildingIds: [TRIAL_SEED.buildingId],
        platform: isIos ? 'IOS' : 'ANDROID',
        pushProvider: isIos ? 'APNS' : 'FCM',
        pushToken: `${isIos ? 'apns' : 'fcm'}-bench2-res-${i}`,
        tokenStatus: 'ACTIVE',
        osVersion: isIos ? '18.1' : '15',
        appVersion: '0.1.0-trial',
        readiness: null,
        updatedAt: nowIso,
      });
    }

    const activeDevices = await built.repo.listActiveDevicesByBuilding(TRIAL_SEED.buildingId);
    expect(activeDevices).toHaveLength(1000);

    const req = buildSignedEventRequest({
      sourceEventId: 'bench2-fire-1000-devices',
      sequenceNo: 1,
      rawChannelId: 'CH1',
      rawSignalCode: 'FIRE_ALARM_ACTIVE',
    });

    const tStart = performance.now();
    const res = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: req.headers,
      payload: req.rawBody,
    });
    const tier1BatchMs = performance.now() - tStart;

    expect(res.statusCode).toBe(202);
    const json = res.json() as {
      alarm_event_id: string;
      deliveries_created: number;
    };
    expect(json.deliveries_created).toBe(1000);

    // Immediately after initial batch (first 100 outbox items), all 20 Tier-1 OPERATOR devices must already be accepted
    const deliveriesAfterFirstBatch = await built.repo.listDeliveriesByAlarmEvent(
      json.alarm_event_id,
    );
    const tier1AcceptedInFirstBatch = deliveriesAfterFirstBatch.filter(
      (d) => tier1DeviceIds.has(d.deviceId) && d.deliveryStatus === 'ACCEPTED_BY_PUSH_PROVIDER',
    );
    expect(tier1AcceptedInFirstBatch).toHaveLength(20);
    expect(tier1BatchMs).toBeLessThanOrEqual(1000);

    // Drain remaining outbox batches (100 items per cycle) until 100% of 1,000 devices are submitted
    for (let cycle = 0; cycle < 15; cycle++) {
      const pending = await built.repo.claimPendingOutboxEvents(1);
      if (pending.length === 0) break;
      await built.services.notifications.processOutboxAndQueues();
    }
    const totalSubmitMs = performance.now() - tStart;

    const allDeliveries = await built.repo.listDeliveriesByAlarmEvent(json.alarm_event_id);
    const uniqueDeviceIds = new Set(allDeliveries.map((d) => d.deviceId));
    const acceptedCount = allDeliveries.filter(
      (d) => d.deliveryStatus === 'ACCEPTED_BY_PUSH_PROVIDER' && d.providerMessageId !== null,
    ).length;
    const apnsCount = allDeliveries.filter((d) => d.pushProvider === 'APNS').length;
    const fcmCount = allDeliveries.filter((d) => d.pushProvider === 'FCM').length;

    console.info(
      `[BENCHMARK 2] 1,000-device fan-out | tier1BatchMs=${tier1BatchMs.toFixed(2)}ms | totalSubmitMs=${totalSubmitMs.toFixed(2)}ms | accepted=${acceptedCount}/1000 | APNS=${apnsCount} | FCM=${fcmCount}`,
    );

    expect(allDeliveries).toHaveLength(1000);
    expect(uniqueDeviceIds.size).toBe(1000); // ZERO duplicate deliveries
    expect(acceptedCount).toBe(1000);
    expect(totalSubmitMs).toBeLessThanOrEqual(10_000);
  });

  it('Benchmark 3: Alarm Storm Stress (100 rapid duplicate FIRE_ALARM signals within 1s -> 99 suppressed, 1 incident/batch, 0 crashes)', async () => {
    const built = registerApp();
    const stormStart = performance.now();

    // Send 100 rapid duplicate FIRE_ALARM signals (1 initial + 99 rapid duplicates within < 1s)
    // First event establishes the active incident/dedup key; 99 concurrent/rapid duplicates hit in parallel
    const firstReq = buildSignedEventRequest({
      sourceEventId: 'bench3-storm-001',
      sequenceNo: 1,
      rawChannelId: 'CH1',
      rawSignalCode: 'FIRE_ALARM_ACTIVE',
    });

    const firstRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: firstReq.headers,
      payload: firstReq.rawBody,
    });
    expect(firstRes.statusCode).toBe(202);
    const firstJson = firstRes.json() as {
      processing_disposition: string;
      incident_id: string;
      deliveries_created: number;
    };
    expect(firstJson.processing_disposition).toBe('DISPATCHED');
    expect(firstJson.deliveries_created).toBe(3);

    // Fire 99 rapid duplicate FIRE_ALARM signals in parallel (mix of Tier-1 exact & Tier-2 semantic duplicates)
    const parallelPromises = Array.from({ length: 99 }, (_, idx) => {
      const isExactDup = idx % 2 === 0;
      const req = isExactDup
        ? firstReq
        : buildSignedEventRequest({
            sourceEventId: `bench3-storm-dup-${idx + 2}`,
            sequenceNo: idx + 2,
            rawChannelId: 'CH1',
            rawSignalCode: 'FIRE_ALARM_ACTIVE',
          });
      return built.app.inject({
        method: 'POST',
        url: '/api/v1/gateway/events',
        headers: req.headers,
        payload: req.rawBody,
      });
    });

    const stormResponses = await Promise.all(parallelPromises);
    const stormElapsedMs = performance.now() - stormStart;

    let suppressedCount = 0;
    for (const r of stormResponses) {
      expect(r.statusCode).toBe(202);
      const body = r.json() as { processing_disposition: string; deliveries_created?: number };
      expect(['DEDUP_SUPPRESSED_TIER1', 'DEDUP_SUPPRESSED_TIER2']).toContain(
        body.processing_disposition,
      );
      if (body.deliveries_created !== undefined) {
        expect(body.deliveries_created).toBe(0);
      }
      suppressedCount += 1;
    }

    const activeIncidents = await built.repo.listActiveIncidents([TRIAL_SEED.buildingId]);
    const res1Deliveries = await built.repo.listDeliveriesByUser('usr-res-01');
    const res2Deliveries = await built.repo.listDeliveriesByUser('usr-res-02');
    const opsDeliveries = await built.repo.listDeliveriesByUser('usr-ops-01');

    console.info(
      `[BENCHMARK 3] Alarm Storm 100 signals | elapsed=${stormElapsedMs.toFixed(2)}ms | suppressed=${suppressedCount}/99 | incidents=${activeIncidents.length} | deliveriesPerUser=${res1Deliveries.length}`,
    );

    expect(stormElapsedMs).toBeLessThanOrEqual(1000);
    expect(suppressedCount).toBe(99);
    expect(activeIncidents).toHaveLength(1);
    expect(res1Deliveries).toHaveLength(1);
    expect(res2Deliveries).toHaveLength(1);
    expect(opsDeliveries).toHaveLength(1);
  });
});
