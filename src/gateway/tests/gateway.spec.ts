import { describe, expect, it, vi } from 'vitest';
import { DryContactDebouncer } from '../src/debouncer.js';
import { StoreAndForwardBuffer, computeEventPriority } from '../src/buffer.js';
import { buildCanonicalString, signGatewayRequest } from '../src/signer.js';

describe('FAM Dry Contact Gateway Simulator Unit Tests', () => {
  it('filters physical contact chatter shorter than 250ms and emits stable signal >= 250ms', () => {
    vi.useFakeTimers();
    try {
      const emitted: Array<{ channelId: string; signalCode: string; state: string }> = [];
      const debouncer = new DryContactDebouncer(250, (signal) => {
        emitted.push({
          channelId: signal.channelId,
          signalCode: signal.signalCode,
          state: signal.state,
        });
      });

      // Establish baseline INACTIVE state
      debouncer.feedRawTransition('CH1', 'CH1_FIRE_ALARM', 'INACTIVE');
      vi.advanceTimersByTime(250);
      emitted.length = 0;

      // Chatter pulse < 250ms must be ignored
      debouncer.feedRawTransition('CH1', 'CH1_FIRE_ALARM', 'ACTIVE');
      vi.advanceTimersByTime(100);
      debouncer.feedRawTransition('CH1', 'CH1_FIRE_ALARM', 'INACTIVE');
      vi.advanceTimersByTime(300);
      expect(emitted).toHaveLength(0);
      expect(debouncer.bounceFilteredCount).toBeGreaterThanOrEqual(1);

      // Stable signal >= 250ms must emit once
      debouncer.feedRawTransition('CH1', 'CH1_FIRE_ALARM', 'ACTIVE');
      vi.advanceTimersByTime(250);
      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toEqual({
        channelId: 'CH1',
        signalCode: 'CH1_FIRE_ALARM',
        state: 'ACTIVE',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('orders StoreAndForwardBuffer by fire safety priority (FIRE_ALARM > FAULT > RESET)', () => {
    const buffer = new StoreAndForwardBuffer();
    expect(computeEventPriority('CH1_FIRE_ALARM')).toBeGreaterThan(
      computeEventPriority('CH2_FAULT_TROUBLE'),
    );

    buffer.enqueue({
      source_event_id: 'evt-reset',
      gateway_id: 'gw-trial-01',
      building_id: 'bldg-trial-01',
      channel_code: 'CH4',
      raw_signal_code: 'CH4_RESET_SILENCE',
      occurred_at: '2026-12-12T00:00:01.000Z',
      sequence_no: 1,
    });
    buffer.enqueue({
      source_event_id: 'evt-fault',
      gateway_id: 'gw-trial-01',
      building_id: 'bldg-trial-01',
      channel_code: 'CH2',
      raw_signal_code: 'CH2_FAULT_TROUBLE',
      occurred_at: '2026-12-12T00:00:02.000Z',
      sequence_no: 2,
    });
    buffer.enqueue({
      source_event_id: 'evt-fire',
      gateway_id: 'gw-trial-01',
      building_id: 'bldg-trial-01',
      channel_code: 'CH1',
      raw_signal_code: 'CH1_FIRE_ALARM',
      occurred_at: '2026-12-12T00:00:03.000Z',
      sequence_no: 3,
    });

    expect(buffer.size()).toBe(3);
    expect(buffer.shift()?.payload.source_event_id).toBe('evt-fire');
    expect(buffer.shift()?.payload.source_event_id).toBe('evt-fault');
    expect(buffer.shift()?.payload.source_event_id).toBe('evt-reset');
  });

  it('produces deterministic 64-hex HMAC-SHA256 gateway signatures', () => {
    const params = {
      secret: 'test-gateway-secret',
      method: 'post',
      path: '/api/v1/gateway/events',
      gatewayId: 'gw-trial-01',
      buildingId: 'bldg-trial-01',
      timestamp: '2026-12-12T00:00:00.000Z',
      sequenceNo: 42,
      rawBody: '{"source_event_id":"evt-1"}',
    };

    const canonical = buildCanonicalString(params);
    expect(canonical.startsWith('POST\n/api/v1/gateway/events\ngw-trial-01\nbldg-trial-01\n')).toBe(true);

    const sig1 = signGatewayRequest(params);
    const sig2 = signGatewayRequest(params);
    expect(sig1).toBe(sig2);
    expect(sig1).toMatch(/^[a-f0-9]{64}$/);
  });
});
