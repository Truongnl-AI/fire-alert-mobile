import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import { MemoryRepository, TRIAL_SEED } from '../src/repositories/memory.repository.js';
import { generateTotp, verifyJwt } from '../src/security/crypto.js';
import {
  NotificationService,
  TrialMockPushAdapter,
  type PushProviderAdapter,
} from '../src/services/notification.service.js';
import { DryContactDebouncer, type DebouncedSignal } from '../../gateway/src/debouncer.js';
import { signGatewayRequest } from '../../gateway/src/signer.js';

function createTestApp(): BuiltApp {
  return buildApp({
    storageMode: 'memory',
    enableBackgroundWorkers: false,
  });
}

function buildSignedGatewayRequest(params: {
  path: '/api/v1/gateway/events' | '/api/v1/gateway/heartbeat';
  body: Record<string, unknown>;
  sequenceNo: number;
  gatewayId?: string;
  buildingId?: string;
  timestamp?: string;
  secret?: string;
  certFingerprint?: string;
  signatureOverride?: string;
}) {
  const rawBody = JSON.stringify(params.body);
  const timestamp = params.timestamp ?? new Date().toISOString();
  const signature =
    params.signatureOverride ??
    signGatewayRequest({
      secret: params.secret ?? TRIAL_SEED.gatewayHmacSecret,
      method: 'POST',
      path: params.path,
      gatewayId: params.gatewayId ?? TRIAL_SEED.gatewayId,
      buildingId: params.buildingId ?? TRIAL_SEED.buildingId,
      timestamp,
      sequenceNo: params.sequenceNo,
      rawBody,
    });

  return {
    rawBody,
    headers: {
      'content-type': 'application/json',
      'x-gateway-cert-fp': params.certFingerprint ?? TRIAL_SEED.gatewayCertFp,
      'x-gateway-signature': signature,
      'x-gateway-timestamp': timestamp,
    },
  };
}

async function loginMobile(built: BuiltApp, email: string): Promise<string> {
  const res = await built.app.inject({
    method: 'POST',
    url: '/api/v1/mobile/auth/login',
    payload: { email, password: TRIAL_SEED.defaultPassword },
  });
  expect(res.statusCode).toBe(200);
  return (res.json() as { access_token: string }).access_token;
}

async function loginAdmin(built: BuiltApp, email: string): Promise<string> {
  const res = await built.app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    payload: { email, password: TRIAL_SEED.defaultPassword },
  });
  expect(res.statusCode).toBe(200);
  return (res.json() as { access_token: string }).access_token;
}

describe('FAM Phase 2 Sprint 1 – Automated Verification Suite (SIM-01..SIM-08, FM-01..FM-06)', () => {
  const appsToClose: BuiltApp[] = [];

  afterEach(async () => {
    vi.useRealTimers();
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

  it('SIM-01: Normal FIRE_ALARM E2E flow with 4-stage delivery observability', async () => {
    const built = registerApp();
    const occurredAt = new Date().toISOString();

    const body = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim01-fire-001',
      sequence_no: 1,
      occurred_at: occurredAt,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const signed = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body,
      sequenceNo: 1,
    });

    const ingestRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: signed.headers,
      payload: signed.rawBody,
    });

    expect(ingestRes.statusCode).toBe(202);
    const ingestJson = ingestRes.json() as {
      status: string;
      alarm_event_id: string;
      normalized_event_type: string;
      processing_disposition: string;
      incident_id: string;
      deliveries_created: number;
    };
    expect(ingestJson.status).toBe('ACCEPTED');
    expect(ingestJson.normalized_event_type).toBe('FIRE_ALARM');
    expect(ingestJson.processing_disposition).toBe('DISPATCHED');
    expect(ingestJson.incident_id).toBeTruthy();
    expect(ingestJson.deliveries_created).toBe(3);

    const adminToken = await loginAdmin(built, 'admin@fam.local');
    const res1Token = await loginMobile(built, 'resident1@fam.local');
    const res2Token = await loginMobile(built, 'resident2@fam.local');

    // Stage 2 check: Outbox processed -> APNs & FCM Bulkhead deliveries accepted by push providers
    const reportBefore = await built.app.inject({
      method: 'GET',
      url: `/api/v1/admin/events/${ingestJson.alarm_event_id}/deliveries`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(reportBefore.statusCode).toBe(200);
    const reportBeforeJson = reportBefore.json() as {
      summary: Record<string, number>;
      items: Array<{
        id: string;
        userId: string;
        deviceId: string;
        pushProvider: string;
        deliveryStatus: string;
        providerMessageId: string | null;
        submittedAt: string;
        providerAcceptedAt: string | null;
      }>;
    };
    expect(reportBeforeJson.summary.total_target_devices).toBe(3);
    expect(reportBeforeJson.summary.ACCEPTED_BY_PUSH_PROVIDER).toBe(3);
    expect(reportBeforeJson.items.filter((d) => d.pushProvider === 'APNS')).toHaveLength(2);
    expect(reportBeforeJson.items.filter((d) => d.pushProvider === 'FCM')).toHaveLength(1);
    for (const d of reportBeforeJson.items) {
      expect(d.submittedAt).toBeTruthy();
      expect(d.providerAcceptedAt).toBeTruthy();
      expect(d.providerMessageId).toBeTruthy();
    }

    const res1Delivery = reportBeforeJson.items.find((d) => d.userId === 'usr-res-01')!;
    const res2Delivery = reportBeforeJson.items.find((d) => d.userId === 'usr-res-02')!;

    // Stage 3: Mobile /receipt transitions to DELIVERED_TO_DEVICE_APP
    const receiptRes1 = await built.app.inject({
      method: 'POST',
      url: `/api/v1/mobile/alerts/${res1Delivery.id}/receipt`,
      headers: { authorization: `Bearer ${res1Token}` },
      payload: { device_id: 'dev-ios-res-01' },
    });
    expect(receiptRes1.statusCode).toBe(200);
    expect((receiptRes1.json() as { delivery_status: string }).delivery_status).toBe(
      'DELIVERED_TO_DEVICE_APP',
    );

    // Stage 3 -> Stage 4: Mobile /receipt then /ack transitions to ACKNOWLEDGED_BY_USER
    const receiptRes2 = await built.app.inject({
      method: 'POST',
      url: `/api/v1/mobile/alerts/${res2Delivery.id}/receipt`,
      headers: { authorization: `Bearer ${res2Token}` },
      payload: { device_id: 'dev-android-res-02' },
    });
    expect(receiptRes2.statusCode).toBe(200);

    const ackRes2 = await built.app.inject({
      method: 'POST',
      url: `/api/v1/mobile/alerts/${res2Delivery.id}/ack`,
      headers: { authorization: `Bearer ${res2Token}` },
      payload: { device_id: 'dev-android-res-02', user_status: 'EVACUATING' },
    });
    expect(ackRes2.statusCode).toBe(200);
    expect((ackRes2.json() as { delivery_status: string }).delivery_status).toBe(
      'ACKNOWLEDGED_BY_USER',
    );

    // Admin 4-stage delivery report accurately reflects each stage
    const reportAfter = await built.app.inject({
      method: 'GET',
      url: `/api/v1/admin/events/${ingestJson.alarm_event_id}/deliveries`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(reportAfter.statusCode).toBe(200);
    const reportAfterJson = reportAfter.json() as { summary: Record<string, number> };
    expect(reportAfterJson.summary.total_target_devices).toBe(3);
    expect(reportAfterJson.summary.SUBMITTED_BY_BACKEND).toBe(0);
    expect(reportAfterJson.summary.ACCEPTED_BY_PUSH_PROVIDER).toBe(1); // usr-ops-01
    expect(reportAfterJson.summary.DELIVERED_TO_DEVICE_APP).toBe(1); // usr-res-01
    expect(reportAfterJson.summary.ACKNOWLEDGED_BY_USER).toBe(1); // usr-res-02

    // Mobile active alerts endpoint includes supplementary safety disclaimer
    const activeRes = await built.app.inject({
      method: 'GET',
      url: '/api/v1/mobile/alerts/active',
      headers: { authorization: `Bearer ${res1Token}` },
    });
    expect(activeRes.statusCode).toBe(200);
    const activeJson = activeRes.json() as {
      items: Array<{ event_type: string; status: string; disclaimer: string }>;
    };
    expect(activeJson.items).toHaveLength(1);
    expect(activeJson.items[0].event_type).toBe('FIRE_ALARM');
    expect(activeJson.items[0].status).toBe('ACTIVE_FIRE');
    expect(activeJson.items[0].disclaimer).toContain('Kênh thông báo bổ trợ');
  });

  it('SIM-02: Physical DryContactDebouncer filters < 250ms chatter and emits >= 250ms stable signal', () => {
    vi.useFakeTimers();
    const emitted: DebouncedSignal[] = [];
    const debouncer = new DryContactDebouncer(250, (sig) => emitted.push(sig));

    try {
      // Establish initial stable INACTIVE baseline
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'INACTIVE');
      vi.advanceTimersByTime(250);
      expect(emitted).toHaveLength(1);
      emitted.length = 0;

      // Rapid relay chatter (< 250ms pulses) must be completely suppressed
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'ACTIVE');
      vi.advanceTimersByTime(100);
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'INACTIVE');
      vi.advanceTimersByTime(80);
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'ACTIVE');
      vi.advanceTimersByTime(200);
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'INACTIVE');
      vi.advanceTimersByTime(300);

      expect(emitted).toHaveLength(0);
      expect(debouncer.bounceFilteredCount).toBeGreaterThanOrEqual(2);

      // Stable ACTIVE signal held for >= 250ms must emit exactly once
      debouncer.feedRawTransition('CH1', 'FIRE_ALARM_ACTIVE', 'ACTIVE');
      vi.advanceTimersByTime(249);
      expect(emitted).toHaveLength(0);

      vi.advanceTimersByTime(1);
      expect(emitted).toHaveLength(1);
      expect(emitted[0].channelId).toBe('CH1');
      expect(emitted[0].signalCode).toBe('FIRE_ALARM_ACTIVE');
      expect(emitted[0].state).toBe('ACTIVE');
    } finally {
      debouncer.reset();
    }
  });

  it('SIM-03 / FM-02: 2-Tier deduplication suppresses exact and 30s semantic duplicates without spamming push', async () => {
    const built = registerApp();
    const nowIso = new Date().toISOString();

    const firstBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim03-exact-001',
      sequence_no: 1,
      occurred_at: nowIso,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const firstSigned = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: firstBody,
      sequenceNo: 1,
    });
    const res1 = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: firstSigned.headers,
      payload: firstSigned.rawBody,
    });
    expect(res1.statusCode).toBe(202);
    const firstJson = res1.json() as {
      alarm_event_id: string;
      processing_disposition: string;
      deliveries_created: number;
    };
    expect(firstJson.processing_disposition).toBe('DISPATCHED');
    expect(firstJson.deliveries_created).toBe(3);

    // Tier-1 exact idempotency duplicate: same (gateway_id, source_event_id)
    const resTier1 = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: firstSigned.headers,
      payload: firstSigned.rawBody,
    });
    expect(resTier1.statusCode).toBe(202);
    expect((resTier1.json() as { processing_disposition: string }).processing_disposition).toBe(
      'DEDUP_SUPPRESSED_TIER1',
    );

    // Tier-2 semantic duplicate within 30s window: different source_event_id & next sequence_no
    const secondBody = {
      ...firstBody,
      source_event_id: 'sim03-semantic-002',
      sequence_no: 2,
      occurred_at: new Date().toISOString(),
    };
    const secondSigned = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: secondBody,
      sequenceNo: 2,
    });
    const resTier2 = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: secondSigned.headers,
      payload: secondSigned.rawBody,
    });
    expect(resTier2.statusCode).toBe(202);
    const tier2Json = resTier2.json() as {
      processing_disposition: string;
      deliveries_created: number;
    };
    expect(tier2Json.processing_disposition).toBe('DEDUP_SUPPRESSED_TIER2');
    expect(tier2Json.deliveries_created).toBe(0);

    // Confirm resident1 only received 1 delivery total (zero duplicate spam)
    const res1Deliveries = await built.repo.listDeliveriesByUser('usr-res-01');
    expect(res1Deliveries).toHaveLength(1);
  });

  it('SIM-04 / FM-01A: Heartbeat keeps gateway ONLINE; > 90s stale triggers GATEWAY_OFFLINE Ops alert and NEVER FIRE_ALARM', async () => {
    const built = registerApp();
    const hbBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      sent_at: new Date().toISOString(),
      sequence_no: 1,
      channel_states: { CH1_FIRE_ALARM: 'INACTIVE' },
      telemetry: { ups_battery_pct: 98 },
    };
    const hbSigned = buildSignedGatewayRequest({
      path: '/api/v1/gateway/heartbeat',
      body: hbBody,
      sequenceNo: 1,
    });

    const hbRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/heartbeat',
      headers: hbSigned.headers,
      payload: hbSigned.rawBody,
    });
    expect(hbRes.statusCode).toBe(200);
    expect((hbRes.json() as { status: string }).status).toBe('OK');

    const gwAfterHb = await built.repo.getGatewayById(TRIAL_SEED.gatewayId);
    expect(gwAfterHb?.connectivityStatus).toBe('ONLINE');

    // Within 90s threshold (50s elapsed) -> still ONLINE
    const baseMs = Date.parse(gwAfterHb!.lastHeartbeatAt!);
    const check50s = await built.services.watchdog.checkGateways(baseMs + 50_000);
    expect(check50s).toHaveLength(0);

    // Beyond 90s threshold (95s elapsed) -> GATEWAY_OFFLINE Ops alert, ZERO FIRE_ALARM
    const check95s = await built.services.watchdog.checkGateways(baseMs + 95_000);
    expect(check95s).toEqual([TRIAL_SEED.gatewayId]);

    const gwOffline = await built.repo.getGatewayById(TRIAL_SEED.gatewayId);
    expect(gwOffline?.connectivityStatus).toBe('OFFLINE');

    const opsAlerts = await built.repo.listOpsAlerts([TRIAL_SEED.buildingId]);
    expect(opsAlerts.some((a) => a.alertType === 'GATEWAY_OFFLINE')).toBe(true);

    const activeIncidents = await built.repo.listActiveIncidents([TRIAL_SEED.buildingId]);
    expect(activeIncidents).toHaveLength(0);

    const fireEvents = await built.repo.listNormalizedEvents({
      buildingIds: [TRIAL_SEED.buildingId],
      eventType: 'FIRE_ALARM',
    });
    expect(fireEvents).toHaveLength(0);

    // Subsequent heartbeat recovers gateway to ONLINE and records GATEWAY_RECOVERED
    const hbRecoverBody = { ...hbBody, sent_at: new Date().toISOString(), sequence_no: 2 };
    const hbRecoverSigned = buildSignedGatewayRequest({
      path: '/api/v1/gateway/heartbeat',
      body: hbRecoverBody,
      sequenceNo: 2,
    });
    const recoverRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/heartbeat',
      headers: hbRecoverSigned.headers,
      payload: hbRecoverSigned.rawBody,
    });
    expect(recoverRes.statusCode).toBe(200);
    expect((await built.repo.getGatewayById(TRIAL_SEED.gatewayId))?.connectivityStatus).toBe(
      'ONLINE',
    );
    const opsAfterRecover = await built.repo.listOpsAlerts([TRIAL_SEED.buildingId]);
    expect(opsAfterRecover.some((a) => a.alertType === 'GATEWAY_RECOVERED')).toBe(true);
  });

  it('SIM-05 / FM-01B: Hard Stale Replay cutoff (> 300s) archives as STALE_REPLAY + Ops alert with ZERO resident push', async () => {
    const built = registerApp();
    const staleOccurredAt = new Date(Date.now() - 360_000).toISOString(); // 360s old > 300s

    const body = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim05-stale-360s',
      sequence_no: 1,
      occurred_at: staleOccurredAt,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
      is_replayed: true,
    };
    const signed = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body,
      sequenceNo: 1,
    });

    const res = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: signed.headers,
      payload: signed.rawBody,
    });

    expect(res.statusCode).toBe(202);
    const json = res.json() as {
      alarm_event_id: string;
      processing_disposition: string;
      incident_id: string | null;
      deliveries_created: number;
    };
    expect(json.processing_disposition).toBe('STALE_REPLAY');
    expect(json.incident_id).toBeNull();
    expect(json.deliveries_created).toBe(0);

    const opsAlerts = await built.repo.listOpsAlerts([TRIAL_SEED.buildingId]);
    expect(opsAlerts.some((a) => a.alertType === 'STALE_REPLAY')).toBe(true);

    const deliveries = await built.repo.listDeliveriesByAlarmEvent(json.alarm_event_id);
    expect(deliveries).toHaveLength(0);
  });

  it('SIM-06 / FM-03: UNKNOWN_EVENT safety guard NEVER classifies unknown code as FIRE_ALARM and creates ZERO resident push', async () => {
    const built = registerApp();

    const body = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim06-unknown-ch99',
      sequence_no: 1,
      occurred_at: new Date().toISOString(),
      raw_channel_id: 'CH99',
      raw_signal_code: 'UNMAPPED_VENDOR_SIGNAL',
      signal_state: 'ACTIVE',
    };
    const signed = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body,
      sequenceNo: 1,
    });

    const res = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: signed.headers,
      payload: signed.rawBody,
    });

    expect(res.statusCode).toBe(202);
    const json = res.json() as {
      alarm_event_id: string;
      normalized_event_type: string;
      processing_disposition: string;
      incident_id: string | null;
      deliveries_created: number;
    };
    expect(json.normalized_event_type).toBe('UNKNOWN_EVENT');
    expect(json.normalized_event_type).not.toBe('FIRE_ALARM');
    expect(json.processing_disposition).toBe('ROUTED_TO_OPS_REVIEW');
    expect(json.incident_id).toBeNull();
    expect(json.deliveries_created).toBe(0);

    const opsAlerts = await built.repo.listOpsAlerts([TRIAL_SEED.buildingId]);
    expect(opsAlerts.some((a) => a.alertType === 'UNKNOWN_EVENT')).toBe(true);

    const deliveries = await built.repo.listDeliveriesByAlarmEvent(json.alarm_event_id);
    expect(deliveries).toHaveLength(0);
  });

  it('SIM-07: Security (invalid HMAC 401, cert mismatch 403, sequence replay 409), RBAC Freeze #4 & Instant Kill-Switch', async () => {
    const built = registerApp();

    // 1. Invalid HMAC signature -> 401
    const badHmacBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim07-bad-hmac',
      sequence_no: 1,
      occurred_at: new Date().toISOString(),
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const badHmacReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: badHmacBody,
      sequenceNo: 1,
      signatureOverride: '0'.repeat(64),
    });
    const badHmacRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: badHmacReq.headers,
      payload: badHmacReq.rawBody,
    });
    expect(badHmacRes.statusCode).toBe(401);

    // 2. Cert fingerprint mismatch -> 403
    const badCertReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: { ...badHmacBody, source_event_id: 'sim07-bad-cert' },
      sequenceNo: 1,
      certFingerprint: 'fp-spoofed-attacker-fingerprint',
    });
    const badCertRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: badCertReq.headers,
      payload: badCertReq.rawBody,
    });
    expect(badCertRes.statusCode).toBe(403);
    expect((badCertRes.json() as { error: { code: string } }).error.code).toBe(
      'GATEWAY_CERT_MISMATCH',
    );

    // 3. Replayed sequence_no -> rejected (409)
    const seq10Body = {
      ...badHmacBody,
      source_event_id: 'sim07-seq-10',
      sequence_no: 10,
    };
    const seq10Req = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: seq10Body,
      sequenceNo: 10,
    });
    const seq10Res = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: seq10Req.headers,
      payload: seq10Req.rawBody,
    });
    expect(seq10Res.statusCode).toBe(202);

    const replaySeqBody = {
      ...badHmacBody,
      source_event_id: 'sim07-seq-replay-9',
      sequence_no: 9,
    };
    const replaySeqReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: replaySeqBody,
      sequenceNo: 9,
    });
    const replaySeqRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: replaySeqReq.headers,
      payload: replaySeqReq.rawBody,
    });
    expect(replaySeqRes.statusCode).toBe(409);
    expect((replaySeqRes.json() as { error: { code: string } }).error.code).toBe(
      'SEQUENCE_REPLAY_REJECTED',
    );

    // 4. RBAC Contract Freeze #4: OPERATOR calling Kill-Switch or Maintenance Mode -> 403
    const opsToken = await loginAdmin(built, 'operator@fam.local');
    const opsKillRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/gateways/${TRIAL_SEED.gatewayId}/kill-switch`,
      headers: {
        authorization: `Bearer ${opsToken}`,
        'x-mfa-token': built.config.trialMfaCode,
      },
      payload: { reason: 'Unauthorized attempt', action: 'REVOKE' },
    });
    expect(opsKillRes.statusCode).toBe(403);

    const opsMaintRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/maintenance`,
      headers: {
        authorization: `Bearer ${opsToken}`,
        'x-mfa-token': built.config.trialMfaCode,
      },
      payload: { ttl_minutes: 120, reason: 'Unauthorized maintenance' },
    });
    expect(opsMaintRes.statusCode).toBe(403);

    // 5. BUILDING_ADMIN without MFA -> 403 MFA_REQUIRED
    const adminToken = await loginAdmin(built, 'admin@fam.local');
    const noMfaRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/gateways/${TRIAL_SEED.gatewayId}/kill-switch`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { reason: 'Missing MFA', action: 'REVOKE' },
    });
    expect(noMfaRes.statusCode).toBe(403);
    expect((noMfaRes.json() as { error: { code: string } }).error.code).toBe('MFA_REQUIRED');

    // 6. BUILDING_ADMIN + MFA activates Kill-Switch -> blocks subsequent gateway events immediately (403)
    const killRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/gateways/${TRIAL_SEED.gatewayId}/kill-switch`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-mfa-token': built.config.trialMfaCode,
      },
      payload: { reason: 'Physical tamper detected on enclosure', action: 'REVOKE' },
    });
    expect(killRes.statusCode).toBe(200);
    expect((killRes.json() as { status: string }).status).toBe('REVOKED');

    const postKillBody = {
      ...badHmacBody,
      source_event_id: 'sim07-after-kill-11',
      sequence_no: 11,
    };
    const postKillReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: postKillBody,
      sequenceNo: 11,
    });
    const postKillRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: postKillReq.headers,
      payload: postKillReq.rawBody,
    });
    expect(postKillRes.statusCode).toBe(403);
    expect((postKillRes.json() as { error: { code: string } }).error.code).toBe('GATEWAY_REVOKED');
  });

  it('SIM-08: Maintenance Mode (>4h rejected, 2h suppresses residents), TEST_DRILL, Out-of-Order RESET_SILENCE & OPERATOR ALL_CLEAR', async () => {
    // Part A: Maintenance Mode & TEST_DRILL
    const maintApp = registerApp();
    const adminToken = await loginAdmin(maintApp, 'admin@fam.local');
    const opsToken = await loginAdmin(maintApp, 'operator@fam.local');

    // > 4h (241 minutes) must be rejected with 409
    const invalidMaintRes = await maintApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/maintenance`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-mfa-token': maintApp.config.trialMfaCode,
      },
      payload: { ttl_minutes: 241, reason: 'Exceeds max 4h TTL' },
    });
    expect(invalidMaintRes.statusCode).toBe(409);

    // Valid 2h (120 minutes) Maintenance Mode suppresses resident push
    const validMaintRes = await maintApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/maintenance`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-mfa-token': maintApp.config.trialMfaCode,
      },
      payload: {
        ttl_minutes: 120,
        reason: 'Scheduled FACP contractor inspection',
        notify_drill_group_only: true,
      },
    });
    expect(validMaintRes.statusCode).toBe(200);

    const maintFireBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim08-maint-fire-1',
      sequence_no: 1,
      occurred_at: new Date().toISOString(),
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const maintFireReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: maintFireBody,
      sequenceNo: 1,
    });
    const maintFireRes = await maintApp.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: maintFireReq.headers,
      payload: maintFireReq.rawBody,
    });
    expect(maintFireRes.statusCode).toBe(202);
    const maintFireJson = maintFireRes.json() as {
      normalized_event_type: string;
      processing_disposition: string;
      deliveries_created: number;
    };
    expect(maintFireJson.normalized_event_type).toBe('TEST_DRILL');
    expect(maintFireJson.processing_disposition).toBe('MAINTENANCE_CONVERTED_TO_DRILL');
    expect(maintFireJson.deliveries_created).toBe(1); // Only OPERATOR device; ZERO residents
    expect(await maintApp.repo.listDeliveriesByUser('usr-res-01')).toHaveLength(0);
    expect(await maintApp.repo.listDeliveriesByUser('usr-res-02')).toHaveLength(0);

    // Manual TEST_DRILL triggered by OPERATOR + MFA
    const drillRes = await maintApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/drill`,
      headers: {
        authorization: `Bearer ${opsToken}`,
        'x-mfa-token': maintApp.config.trialMfaCode,
      },
      payload: { message: 'Quarterly drill test', notify_drill_group_only: true },
    });
    expect(drillRes.statusCode).toBe(202);
    const drillJson = drillRes.json() as { event_type: string; deliveries_created: number };
    expect(drillJson.event_type).toBe('TEST_DRILL');
    expect(drillJson.deliveries_created).toBe(1);

    // Part B: Out-of-Order RESET_SILENCE & Manual ALL_CLEAR on a clean ACTIVE_FIRE incident
    const fireApp = registerApp();
    const opsTokenFire = await loginAdmin(fireApp, 'operator@fam.local');
    const fireTimeMs = Date.now();

    const fireBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim08-live-fire-10',
      sequence_no: 10,
      occurred_at: new Date(fireTimeMs).toISOString(),
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const fireReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: fireBody,
      sequenceNo: 10,
    });
    const fireRes = await fireApp.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: fireReq.headers,
      payload: fireReq.rawBody,
    });
    expect(fireRes.statusCode).toBe(202);
    const incidentId = (fireRes.json() as { incident_id: string }).incident_id;

    // Older RESET_SILENCE (older seq & older timestamp) MUST NOT silence newer ACTIVE_FIRE
    const oldResetBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim08-old-reset-9',
      sequence_no: 9,
      occurred_at: new Date(fireTimeMs - 5_000).toISOString(),
      raw_channel_id: 'CH4',
      raw_signal_code: 'RESET_SILENCE_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const oldResetReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: oldResetBody,
      sequenceNo: 9,
    });
    const oldResetRes = await fireApp.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: oldResetReq.headers,
      payload: oldResetReq.rawBody,
    });
    expect(oldResetRes.statusCode).toBe(202);
    expect((oldResetRes.json() as { processing_disposition: string }).processing_disposition).toBe(
      'OUT_OF_ORDER_IGNORED',
    );
    expect((await fireApp.repo.getIncidentById(incidentId))?.status).toBe('ACTIVE_FIRE');

    // Valid newer RESET_SILENCE transitions to SILENCED (never auto-emits ALL_CLEAR)
    const validResetBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sim08-valid-reset-11',
      sequence_no: 11,
      occurred_at: new Date(fireTimeMs + 5_000).toISOString(),
      raw_channel_id: 'CH4',
      raw_signal_code: 'RESET_SILENCE_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const validResetReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: validResetBody,
      sequenceNo: 11,
    });
    const validResetRes = await fireApp.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: validResetReq.headers,
      payload: validResetReq.rawBody,
    });
    expect(validResetRes.statusCode).toBe(202);
    expect((validResetRes.json() as { processing_disposition: string }).processing_disposition).toBe(
      'STATE_UPDATED_SILENCED',
    );
    expect((await fireApp.repo.getIncidentById(incidentId))?.status).toBe('SILENCED');

    // OPERATOR + MFA issues manual ALL_CLEAR
    const allClearRes = await fireApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/incidents/${incidentId}/all-clear`,
      headers: {
        authorization: `Bearer ${opsTokenFire}`,
        'x-mfa-token': fireApp.config.trialMfaCode,
      },
      payload: { reason: 'On-site fire team confirmed safe', notify_residents: true },
    });
    expect(allClearRes.statusCode).toBe(200);
    const allClearJson = allClearRes.json() as {
      incident: { status: string };
      deliveries_created: number;
    };
    expect(allClearJson.incident.status).toBe('RESOLVED_ALL_CLEAR');
    expect(allClearJson.deliveries_created).toBe(3);
  });

  it('FM-04 / FM-06: Bulkhead isolates FCM failures from APNs and permanent invalid tokens revoke without retry', async () => {
    const built = registerApp();
    const nowIso = new Date().toISOString();

    // Inject transient FCM 503 failure on dev-android-res-02
    await built.repo.upsertDevice({
      id: 'dev-android-res-02',
      userId: 'usr-res-02',
      buildingIds: [TRIAL_SEED.buildingId],
      platform: 'ANDROID',
      pushProvider: 'FCM',
      pushToken: 'fcm-TRANSIENT_ERR-503-test',
      tokenStatus: 'ACTIVE',
      osVersion: '15',
      appVersion: '0.1.0-trial',
      readiness: null,
      updatedAt: nowIso,
    });

    // Add permanent invalid tokens for both FCM (UNREGISTERED) and APNs (410 Gone)
    await built.repo.upsertDevice({
      id: 'dev-android-unreg-03',
      userId: 'usr-res-02',
      buildingIds: [TRIAL_SEED.buildingId],
      platform: 'ANDROID',
      pushProvider: 'FCM',
      pushToken: 'fcm-UNREGISTERED-expired-token',
      tokenStatus: 'ACTIVE',
      osVersion: '14',
      appVersion: '0.1.0-trial',
      readiness: null,
      updatedAt: nowIso,
    });

    await built.repo.upsertDevice({
      id: 'dev-ios-gone-04',
      userId: 'usr-res-01',
      buildingIds: [TRIAL_SEED.buildingId],
      platform: 'IOS',
      pushProvider: 'APNS',
      pushToken: 'apns-INVALID_410-expired-token',
      tokenStatus: 'ACTIVE',
      osVersion: '17.6',
      appVersion: '0.1.0-trial',
      readiness: null,
      updatedAt: nowIso,
    });

    const fireBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'fm04-fm06-fire-1',
      sequence_no: 1,
      occurred_at: nowIso,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const signed = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: fireBody,
      sequenceNo: 1,
    });

    const res = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: signed.headers,
      payload: signed.rawBody,
    });
    expect(res.statusCode).toBe(202);
    const alarmEventId = (res.json() as { alarm_event_id: string }).alarm_event_id;

    const deliveries = await built.repo.listDeliveriesByAlarmEvent(alarmEventId);
    expect(deliveries).toHaveLength(5);

    const byDevice = new Map(deliveries.map((d) => [d.deviceId, d]));

    // FM-04 Bulkhead: Valid APNs devices succeed immediately despite FCM transient 503 failure
    expect(byDevice.get('dev-ios-res-01')?.deliveryStatus).toBe('ACCEPTED_BY_PUSH_PROVIDER');
    expect(byDevice.get('dev-ios-ops-01')?.deliveryStatus).toBe('ACCEPTED_BY_PUSH_PROVIDER');
    expect(byDevice.get('dev-android-res-02')?.deliveryStatus).toBe('FAILED_RETRYABLE');
    expect(byDevice.get('dev-android-res-02')?.failureReason).toBe('FCM_503_TEMPORARY');

    // FM-06 Permanent invalid tokens: FAILED_PERMANENT on attempt 1 and token revoked to INVALID
    expect(byDevice.get('dev-android-unreg-03')?.deliveryStatus).toBe('FAILED_PERMANENT');
    expect(byDevice.get('dev-android-unreg-03')?.attempts).toBe(1);
    expect((await built.repo.getDeviceById('dev-android-unreg-03'))?.tokenStatus).toBe('INVALID');

    expect(byDevice.get('dev-ios-gone-04')?.deliveryStatus).toBe('FAILED_PERMANENT');
    expect(byDevice.get('dev-ios-gone-04')?.attempts).toBe(1);
    expect((await built.repo.getDeviceById('dev-ios-gone-04'))?.tokenStatus).toBe('INVALID');

    // Explicit DLQ exhaustion check with isolated failing FCM adapter vs healthy APNs adapter
    vi.useFakeTimers();
    const isolatedRepo = new MemoryRepository(true);
    const alwaysFailFcm: PushProviderAdapter = {
      async send() {
        return { ok: false, permanentFailure: false, reason: 'FCM_503_OUTAGE' };
      },
    };
    const notifService = new NotificationService(isolatedRepo, built.config, {
      apns: new TrialMockPushAdapter('APNS'),
      fcm: alwaysFailFcm,
    });
    const targetDevices = await isolatedRepo.listActiveDevicesByBuilding(TRIAL_SEED.buildingId);
    await notifService.createDeliveriesAndOutbox({
      alarmEventId: 'alm-dlq-test',
      incidentId: 'inc-dlq-test',
      buildingId: TRIAL_SEED.buildingId,
      eventType: 'FIRE_ALARM',
      summaryMessage: 'Bulkhead DLQ test',
      occurredAt: new Date().toISOString(),
      correlationId: 'cor-dlq-test',
      targetDevices,
    });

    // Attempt 1 (t=0) -> APNs accepted, FCM retryable (nextRunAt +2s)
    await notifService.processOutboxAndQueues();
    expect(notifService.apnsDlq).toHaveLength(0);
    expect(notifService.fcmDlq).toHaveLength(0);

    // Attempt 2 (+3s) -> FCM retryable (nextRunAt +4s)
    vi.advanceTimersByTime(3_000);
    await notifService.processOutboxAndQueues();

    // Attempt 3 (+5s) -> FCM exhausted (3 attempts) -> routed to fcmDlq; apnsDlq remains 0
    vi.advanceTimersByTime(5_000);
    await notifService.processOutboxAndQueues();
    expect(notifService.fcmDlq).toHaveLength(1);
    expect(notifService.apnsDlq).toHaveLength(0);
  });

  it('SEC-HARDEN-01: Real RFC 6238 TOTP verification, replay rejection, JWT alg check & CORS allowlist', async () => {
    const strictApp = buildApp({
      storageMode: 'memory',
      enableBackgroundWorkers: false,
      allowTrialStaticMfa: false,
      corsAllowedOrigins: ['http://localhost:5173'],
    });
    appsToClose.push(strictApp);

    const adminToken = await loginAdmin(strictApp, 'admin@fam.local');

    // 1. Static trial code '123456' MUST be rejected when allowTrialStaticMfa=false
    const staticRes = await strictApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/maintenance`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-mfa-token': strictApp.config.trialMfaCode,
      },
      payload: { ttl_minutes: 60, reason: 'Static code should fail in strict mode' },
    });
    expect(staticRes.statusCode).toBe(403);
    expect((staticRes.json() as { error: { code: string } }).error.code).toBe('MFA_REQUIRED');

    // 2. Real RFC 6238 TOTP code succeeds on first use
    const validTotp = generateTotp(TRIAL_SEED.adminMfaSecret);
    const firstTotpRes = await strictApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/maintenance`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-mfa-token': validTotp,
      },
      payload: { ttl_minutes: 60, reason: 'Real RFC 6238 TOTP check' },
    });
    expect(firstTotpRes.statusCode).toBe(200);

    // 3. Replaying the exact same TOTP code within 60s MUST be rejected (403 MFA_CODE_REPLAYED)
    const replayTotpRes = await strictApp.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.buildingId}/maintenance`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-mfa-token': validTotp,
      },
      payload: { ttl_minutes: 60, reason: 'Replay same TOTP' },
    });
    expect(replayTotpRes.statusCode).toBe(403);
    expect((replayTotpRes.json() as { error: { code: string } }).error.code).toBe(
      'MFA_CODE_REPLAYED',
    );

    // 4. JWT header alg != HS256 (e.g., alg=none) MUST be rejected
    const fakeHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    const fakePayload = Buffer.from(
      JSON.stringify({
        sub: 'usr-super-01',
        email: 'superadmin@fam.local',
        role: 'SUPER_ADMIN',
        buildingIds: [TRIAL_SEED.buildingId],
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    expect(verifyJwt(`${fakeHeader}.${fakePayload}.`, strictApp.config.jwtSecret)).toBeNull();

    // 5. CORS Allowlist reflects only permitted Origin and omits header for untrusted Origin
    const allowedCors = await strictApp.app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: 'http://localhost:5173' },
    });
    expect(allowedCors.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blockedCors = await strictApp.app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(blockedCors.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('SEC-HARDEN-02: Future occurred_at (+120s) rejected (400 INVALID_TIMESTAMP) & Heartbeat skew rejected (401 TIMESTAMP_SKEW_REJECTED)', async () => {
    const built = registerApp();

    // 1. Future occurred_at (+120s > +60s) -> 400 INVALID_TIMESTAMP
    const futureOccurredAt = new Date(Date.now() + 120_000).toISOString();
    const futureBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'sec-future-occurred-1',
      sequence_no: 1,
      occurred_at: futureOccurredAt,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const futureReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: futureBody,
      sequenceNo: 1,
    });
    const futureRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/events',
      headers: futureReq.headers,
      payload: futureReq.rawBody,
    });
    expect(futureRes.statusCode).toBe(400);
    expect((futureRes.json() as { error: { code: string } }).error.code).toBe('INVALID_TIMESTAMP');

    // 2. Heartbeat with X-Gateway-Timestamp skewed by -120s (> 60s) -> 401 TIMESTAMP_SKEW_REJECTED
    const skewedTs = new Date(Date.now() - 120_000).toISOString();
    const hbBody = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      sent_at: skewedTs,
      sequence_no: 2,
    };
    const skewedHbReq = buildSignedGatewayRequest({
      path: '/api/v1/gateway/heartbeat',
      body: hbBody,
      sequenceNo: 2,
      timestamp: skewedTs,
    });
    const skewedHbRes = await built.app.inject({
      method: 'POST',
      url: '/api/v1/gateway/heartbeat',
      headers: skewedHbReq.headers,
      payload: skewedHbReq.rawBody,
    });
    expect(skewedHbRes.statusCode).toBe(401);
    expect((skewedHbRes.json() as { error: { code: string } }).error.code).toBe(
      'TIMESTAMP_SKEW_REJECTED',
    );
  });

  it('FM-07: Multi-building simultaneous fire alarms & strict ABAC tenant isolation (bldg-trial-01 vs bldg-trial-02)', async () => {
    const built = registerApp();
    const nowIso = new Date().toISOString();

    // Simultaneous FIRE_ALARM in Building 1 (gw-trial-01) and Building 2 (gw-trial-02)
    const fire1Body = {
      gateway_id: TRIAL_SEED.gatewayId,
      building_id: TRIAL_SEED.buildingId,
      source_event_id: 'fm07-bldg1-fire-1',
      sequence_no: 1,
      occurred_at: nowIso,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };
    const fire2Body = {
      gateway_id: TRIAL_SEED.gateway2Id,
      building_id: TRIAL_SEED.building2Id,
      source_event_id: 'fm07-bldg2-fire-1',
      sequence_no: 1,
      occurred_at: nowIso,
      raw_channel_id: 'CH1',
      raw_signal_code: 'FIRE_ALARM_ACTIVE',
      signal_state: 'ACTIVE',
    };

    const req1 = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: fire1Body,
      sequenceNo: 1,
    });
    const req2 = buildSignedGatewayRequest({
      path: '/api/v1/gateway/events',
      body: fire2Body,
      sequenceNo: 1,
      gatewayId: TRIAL_SEED.gateway2Id,
      buildingId: TRIAL_SEED.building2Id,
      secret: TRIAL_SEED.gateway2HmacSecret,
      certFingerprint: TRIAL_SEED.gateway2CertFp,
    });

    const [res1, res2] = await Promise.all([
      built.app.inject({
        method: 'POST',
        url: '/api/v1/gateway/events',
        headers: req1.headers,
        payload: req1.rawBody,
      }),
      built.app.inject({
        method: 'POST',
        url: '/api/v1/gateway/events',
        headers: req2.headers,
        payload: req2.rawBody,
      }),
    ]);

    expect(res1.statusCode).toBe(202);
    expect(res2.statusCode).toBe(202);
    const inc2Id = (res2.json() as { incident_id: string }).incident_id;
    expect(inc2Id).toBeTruthy();

    // Resident 3 (bldg-trial-02) ONLY received Building 2 delivery (zero cross-building leak)
    const res3Deliveries = await built.repo.listDeliveriesByUser('usr-res-03');
    expect(res3Deliveries).toHaveLength(1);
    expect(res3Deliveries[0].buildingId).toBe(TRIAL_SEED.building2Id);

    // ABAC: BUILDING_ADMIN of bldg-trial-01 (admin@fam.local) MUST NOT access or act on bldg-trial-02
    const admin1Token = await loginAdmin(built, 'admin@fam.local');

    const buildingsRes = await built.app.inject({
      method: 'GET',
      url: '/api/v1/admin/buildings',
      headers: { authorization: `Bearer ${admin1Token}` },
    });
    expect(buildingsRes.statusCode).toBe(200);
    const visibleBuildings = (buildingsRes.json() as { items: Array<{ id: string }> }).items;
    expect(visibleBuildings.map((b) => b.id)).toEqual([TRIAL_SEED.buildingId]);

    const crossKillRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/gateways/${TRIAL_SEED.gateway2Id}/kill-switch`,
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'x-mfa-token': built.config.trialMfaCode,
      },
      payload: { reason: 'Cross-building unauthorized kill-switch', action: 'REVOKE' },
    });
    expect(crossKillRes.statusCode).toBe(403);

    const crossMaintRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/buildings/${TRIAL_SEED.building2Id}/maintenance`,
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'x-mfa-token': built.config.trialMfaCode,
      },
      payload: { ttl_minutes: 60, reason: 'Cross-building unauthorized maintenance' },
    });
    expect(crossMaintRes.statusCode).toBe(403);

    const crossAllClearRes = await built.app.inject({
      method: 'POST',
      url: `/api/v1/admin/incidents/${inc2Id}/all-clear`,
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'x-mfa-token': built.config.trialMfaCode,
      },
      payload: { reason: 'Cross-building unauthorized all-clear', notify_residents: true },
    });
    expect(crossAllClearRes.statusCode).toBe(403);
  });
});
