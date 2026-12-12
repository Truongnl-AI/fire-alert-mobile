import crypto from 'node:crypto';
import fs from 'node:fs';
import type { PushProviderAdapter, PushSendResult } from '../services/notification.service.js';
import {
  ANDROID_EMERGENCY_CHANNEL_ID,
  type NotificationDelivery,
  type UserDevice,
} from '../types/domain.js';

export interface OAuth2AccessTokenProvider {
  getAccessToken(): Promise<string>;
}

export class StaticOAuth2TokenProvider implements OAuth2AccessTokenProvider {
  constructor(private readonly token: string) {}
  async getAccessToken(): Promise<string> {
    return this.token;
  }
}

export interface GoogleServiceAccountConfig {
  clientEmail: string;
  privateKey: string;
  tokenUri?: string;
}

function base64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Exchanges a Google Service Account RS256 JWT assertion for an OAuth2 access token
 * using Node 20+ built-in `crypto` and `fetch` (zero external Google SDK deps).
 */
export class GoogleServiceAccountTokenProvider implements OAuth2AccessTokenProvider {
  private cached: { accessToken: string; expiresAtMs: number } | null = null;

  constructor(private readonly sa: GoogleServiceAccountConfig) {}

  static fromJsonFile(filePath: string): GoogleServiceAccountTokenProvider {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      client_email: string;
      private_key: string;
      token_uri?: string;
    };
    return new GoogleServiceAccountTokenProvider({
      clientEmail: raw.client_email,
      privateKey: raw.private_key,
      tokenUri: raw.token_uri,
    });
  }

  async getAccessToken(): Promise<string> {
    const nowMs = Date.now();
    if (this.cached && nowMs < this.cached.expiresAtMs - 60_000) {
      return this.cached.accessToken;
    }

    const tokenUri = this.sa.tokenUri ?? 'https://oauth2.googleapis.com/token';
    const nowSec = Math.floor(nowMs / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64Url(
      JSON.stringify({
        iss: this.sa.clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: tokenUri,
        iat: nowSec,
        exp: nowSec + 3600,
      }),
    );
    const signingInput = `${header}.${claims}`;
    const privateKeyPem = this.sa.privateKey.replace(/\\n/g, '\n');
    const signature = crypto
      .createSign('RSA-SHA256')
      .update(signingInput, 'utf8')
      .sign(privateKeyPem);
    const assertion = `${signingInput}.${base64Url(signature)}`;

    const res = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });

    if (!res.ok) {
      throw new Error(`FCM_OAUTH2_TOKEN_HTTP_${res.status}`);
    }
    const json = (await res.json()) as { access_token: string; expires_in?: number };
    const ttlMs = (json.expires_in ?? 3600) * 1000;
    this.cached = { accessToken: json.access_token, expiresAtMs: nowMs + ttlMs };
    return json.access_token;
  }
}

export interface FcmAdapterConfig {
  projectId: string;
  tokenProvider: OAuth2AccessTokenProvider;
  endpointBaseUrl?: string;
  timeoutMs?: number;
}

/**
 * Production FCM HTTP v1 Push Provider using Node 20+ built-in `fetch`.
 * Enforces `android.priority: HIGH`, `android.ttl: 300s`, and `channel_id: fire_emergency_alerts`.
 */
export class LiveFcmPushAdapter implements PushProviderAdapter {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly config: FcmAdapterConfig) {
    this.baseUrl = (config.endpointBaseUrl ?? 'https://fcm.googleapis.com').replace(/\/$/, '');
    this.timeoutMs = config.timeoutMs ?? 5000;
  }

  async send(
    delivery: NotificationDelivery,
    device: UserDevice,
    payload: Record<string, unknown>,
  ): Promise<PushSendResult> {
    let accessToken: string;
    try {
      accessToken = await this.config.tokenProvider.getAccessToken();
    } catch (err) {
      return {
        ok: false,
        permanentFailure: false,
        reason: err instanceof Error ? err.message : 'FCM_OAUTH2_ERROR',
      };
    }

    const ttlSeconds = Number(payload.ttlSeconds ?? 300);
    const title =
      delivery.eventType === 'FIRE_ALARM'
        ? 'KHẨN CẤP: CẢNH BÁO CHÁY'
        : delivery.eventType === 'TEST_DRILL'
          ? '[DIỄN TẬP / THỬ NGHIỆM] Báo cháy'
          : `Thông báo hệ thống PCCC (${delivery.eventType})`;
    const body = String(payload.summaryMessage ?? 'Phát hiện sự kiện từ hệ thống báo cháy.');

    const fcmPayload = {
      message: {
        token: device.pushToken,
        notification: { title, body },
        data: {
          deliveryId: delivery.id,
          alarmEventId: delivery.alarmEventId,
          incidentId: delivery.incidentId ?? '',
          buildingId: delivery.buildingId,
          eventType: delivery.eventType,
          occurredAt: String(payload.occurredAt ?? ''),
          correlationId: delivery.correlationId,
          disclaimer: String(payload.disclaimer ?? ''),
        },
        android: {
          priority: 'HIGH',
          ttl: `${ttlSeconds}s`,
          notification: {
            channel_id: ANDROID_EMERGENCY_CHANNEL_ID,
            sound: 'default',
          },
        },
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = `${this.baseUrl}/v1/projects/${encodeURIComponent(this.config.projectId)}/messages:send`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(fcmPayload),
        signal: controller.signal,
      });

      const json = (await res.json().catch(() => ({}))) as {
        name?: string;
        error?: {
          code?: number;
          status?: string;
          message?: string;
          details?: Array<{ errorCode?: string }>;
        };
      };

      if (res.ok && json.name) {
        return { ok: true, providerMessageId: json.name };
      }

      const fcmErrorCode =
        json.error?.details?.find((d) => d.errorCode)?.errorCode ??
        json.error?.status ??
        `FCM_HTTP_${res.status}`;

      if (
        fcmErrorCode === 'UNREGISTERED' ||
        fcmErrorCode === 'INVALID_ARGUMENT' ||
        res.status === 404 ||
        res.status === 400
      ) {
        return { ok: false, permanentFailure: true, reason: fcmErrorCode };
      }

      if (res.status === 429 || res.status >= 500 || fcmErrorCode === 'UNAVAILABLE') {
        return { ok: false, permanentFailure: false, reason: fcmErrorCode };
      }

      return { ok: false, permanentFailure: false, reason: fcmErrorCode };
    } catch (err) {
      return {
        ok: false,
        permanentFailure: false,
        reason: err instanceof Error ? `FCM_NET_ERR:${err.message}` : 'FCM_NET_ERR',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
