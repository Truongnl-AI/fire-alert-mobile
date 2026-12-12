import crypto from 'node:crypto';
import fs from 'node:fs';
import http2 from 'node:http2';
import type { PushProviderAdapter, PushSendResult } from '../services/notification.service.js';
import type { NotificationDelivery, UserDevice } from '../types/domain.js';

export interface ApnsAdapterConfig {
  teamId: string;
  keyId: string;
  bundleId: string;
  privateKeyPem?: string;
  privateKeyPath?: string;
  useSandbox?: boolean;
  enableCriticalAlerts?: boolean;
  timeoutMs?: number;
}

const PERMANENT_APNS_REASONS = new Set([
  'BadDeviceToken',
  'Unregistered',
  'DeviceTokenNotForTopic',
  'TopicDisallowed',
]);

function base64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Production APNs HTTP/2 Push Provider using Node 20+ built-in `http2` & `crypto` (ES256 .p8 JWT).
 * Supports `interruption-level: time-sensitive` (default) and Apple Critical Alerts hook.
 */
export class LiveApnsPushAdapter implements PushProviderAdapter {
  private readonly host: string;
  private readonly privateKeyPem: string;
  private readonly timeoutMs: number;
  private session: http2.ClientHttp2Session | null = null;
  private cachedJwt: { token: string; issuedAtSec: number } | null = null;

  constructor(private readonly config: ApnsAdapterConfig) {
    this.host = config.useSandbox
      ? 'https://api.sandbox.push.apple.com'
      : 'https://api.push.apple.com';
    this.timeoutMs = config.timeoutMs ?? 5000;

    if (config.privateKeyPem) {
      this.privateKeyPem = config.privateKeyPem.replace(/\\n/g, '\n');
    } else if (config.privateKeyPath && fs.existsSync(config.privateKeyPath)) {
      this.privateKeyPem = fs.readFileSync(config.privateKeyPath, 'utf8');
    } else {
      this.privateKeyPem = '';
    }
  }

  private getProviderJwt(): string {
    const nowSec = Math.floor(Date.now() / 1000);
    // Apple APNs tokens are valid for up to 60 minutes; rotate every 50 minutes
    if (this.cachedJwt && nowSec - this.cachedJwt.issuedAtSec < 3000) {
      return this.cachedJwt.token;
    }
    if (!this.privateKeyPem) {
      throw new Error('APNS_PRIVATE_KEY_NOT_CONFIGURED');
    }

    const header = base64Url(JSON.stringify({ alg: 'ES256', kid: this.config.keyId }));
    const claims = base64Url(JSON.stringify({ iss: this.config.teamId, iat: nowSec }));
    const signingInput = `${header}.${claims}`;

    const signature = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
      key: this.privateKeyPem,
      dsaEncoding: 'ieee-p1363',
    });

    const token = `${signingInput}.${base64Url(signature)}`;
    this.cachedJwt = { token, issuedAtSec: nowSec };
    return token;
  }

  private getSession(): http2.ClientHttp2Session {
    if (this.session && !this.session.closed && !this.session.destroyed) {
      return this.session;
    }
    this.session = http2.connect(this.host);
    this.session.on('error', () => {
      this.session = null;
    });
    this.session.on('close', () => {
      this.session = null;
    });
    return this.session;
  }

  public close(): void {
    if (this.session && !this.session.closed) {
      this.session.close();
      this.session = null;
    }
  }

  async send(
    delivery: NotificationDelivery,
    device: UserDevice,
    payload: Record<string, unknown>,
  ): Promise<PushSendResult> {
    let jwt: string;
    try {
      jwt = this.getProviderJwt();
    } catch (err) {
      return {
        ok: false,
        permanentFailure: false,
        reason: err instanceof Error ? err.message : 'APNS_JWT_SIGN_ERROR',
      };
    }

    const isCritical =
      Boolean(this.config.enableCriticalAlerts) && delivery.eventType === 'FIRE_ALARM';
    const expirationEpoch = Math.floor(Date.parse(delivery.expiresAt) / 1000);
    const title =
      delivery.eventType === 'FIRE_ALARM'
        ? 'KHẨN CẤP: CẢNH BÁO CHÁY'
        : delivery.eventType === 'TEST_DRILL'
          ? '[DIỄN TẬP / THỬ NGHIỆM] Báo cháy'
          : `Thông báo hệ thống PCCC (${delivery.eventType})`;
    const body = String(payload.summaryMessage ?? 'Phát hiện sự kiện từ hệ thống báo cháy.');

    const apnsBody = JSON.stringify({
      aps: {
        alert: { title, body },
        sound: isCritical ? { critical: 1, name: 'default', volume: 1.0 } : 'default',
        'mutable-content': 1,
        'interruption-level': isCritical ? 'critical' : 'time-sensitive',
        'relevance-score': 1.0,
      },
      fam: {
        deliveryId: delivery.id,
        alarmEventId: delivery.alarmEventId,
        incidentId: delivery.incidentId,
        buildingId: delivery.buildingId,
        eventType: delivery.eventType,
        occurredAt: payload.occurredAt,
        correlationId: delivery.correlationId,
        disclaimer: payload.disclaimer,
      },
    });

    return new Promise<PushSendResult>((resolve) => {
      let settled = false;
      const finish = (result: PushSendResult) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };

      try {
        const session = this.getSession();
        const req = session.request({
          ':method': 'POST',
          ':path': `/3/device/${encodeURIComponent(device.pushToken)}`,
          authorization: `bearer ${jwt}`,
          'apns-topic': this.config.bundleId,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'apns-expiration': String(expirationEpoch),
          'content-type': 'application/json',
        });

        req.setTimeout(this.timeoutMs, () => {
          req.close(http2.constants.NGHTTP2_CANCEL);
          finish({ ok: false, permanentFailure: false, reason: 'APNS_REQUEST_TIMEOUT' });
        });

        let statusCode = 0;
        let apnsId: string | undefined;
        const chunks: Buffer[] = [];

        req.on('response', (headers) => {
          statusCode = Number(headers[':status'] ?? 0);
          const rawId = headers['apns-id'];
          apnsId = Array.isArray(rawId) ? rawId[0] : rawId;
        });

        req.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });

        req.on('end', () => {
          if (statusCode === 200) {
            finish({ ok: true, providerMessageId: apnsId ?? `apns-${delivery.id}` });
            return;
          }
          const rawText = Buffer.concat(chunks).toString('utf8');
          let reason = `APNS_HTTP_${statusCode}`;
          try {
            const parsed = JSON.parse(rawText) as { reason?: string };
            if (parsed.reason) reason = parsed.reason;
          } catch {
            // ignore non-JSON body
          }

          if (statusCode === 410 || PERMANENT_APNS_REASONS.has(reason)) {
            finish({ ok: false, permanentFailure: true, reason });
            return;
          }
          if (statusCode === 429 || statusCode >= 500 || statusCode === 0) {
            finish({ ok: false, permanentFailure: false, reason });
            return;
          }
          finish({ ok: false, permanentFailure: true, reason });
        });

        req.on('error', (err) => {
          finish({ ok: false, permanentFailure: false, reason: `APNS_NET_ERR:${err.message}` });
        });

        req.end(apnsBody);
      } catch (err) {
        finish({
          ok: false,
          permanentFailure: false,
          reason: err instanceof Error ? err.message : 'APNS_SESSION_ERROR',
        });
      }
    });
  }
}
