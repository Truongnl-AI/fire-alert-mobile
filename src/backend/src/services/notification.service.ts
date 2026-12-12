import { LiveApnsPushAdapter } from '../adapters/apns.adapter.js';
import {
  GoogleServiceAccountTokenProvider,
  LiveFcmPushAdapter,
  StaticOAuth2TokenProvider,
} from '../adapters/fcm.adapter.js';
import {
  AwsSqsBulkheadQueueAdapter,
  InMemoryBulkheadQueueAdapter,
  type BulkheadQueueAdapter,
  type QueueJob,
} from '../adapters/sqs.adapter.js';
import type { AppConfig } from '../config/env.js';
import type { AppRepository } from '../repositories/repository.interface.js';
import { generateId } from '../security/crypto.js';
import {
  ANDROID_EMERGENCY_CHANNEL_ID,
  type EventType,
  type NotificationDelivery,
  type OutboxEvent,
  type PushProvider,
  type UserDevice,
} from '../types/domain.js';

export interface PushSendResult {
  ok: boolean;
  providerMessageId?: string;
  permanentFailure?: boolean; // e.g., APNs 410 Gone / FCM UNREGISTERED
  reason?: string;
}

export interface PushProviderAdapter {
  send(delivery: NotificationDelivery, device: UserDevice, payload: Record<string, unknown>): Promise<PushSendResult>;
}

export interface FallbackChannelInterface {
  triggerFallback(params: {
    delivery: NotificationDelivery;
    reason: string;
    correlationId: string;
  }): Promise<void>;
}

export class TrialMockPushAdapter implements PushProviderAdapter {
  constructor(private readonly provider: PushProvider) {}

  async send(
    delivery: NotificationDelivery,
    device: UserDevice,
    _payload: Record<string, unknown>,
  ): Promise<PushSendResult> {
    if (device.pushToken.includes('INVALID_410') || device.pushToken.includes('UNREGISTERED')) {
      return {
        ok: false,
        permanentFailure: true,
        reason: this.provider === 'APNS' ? '410 Gone (Unregistered)' : 'UNREGISTERED',
      };
    }
    if (device.pushToken.includes('TRANSIENT_ERR') && delivery.attempts < 2) {
      return {
        ok: false,
        permanentFailure: false,
        reason: `${this.provider}_503_TEMPORARY`,
      };
    }
    return {
      ok: true,
      providerMessageId: `${this.provider.toLowerCase()}-msg-${delivery.id.slice(-12)}`,
    };
  }
}

export class NoopAuditFallbackAdapter implements FallbackChannelInterface {
  constructor(private readonly repo: AppRepository) {}

  async triggerFallback(params: {
    delivery: NotificationDelivery;
    reason: string;
    correlationId: string;
  }): Promise<void> {
    await this.repo.insertAuditLog({
      id: generateId('aud'),
      correlationId: params.correlationId,
      actorId: 'system-fallback-hook',
      actorRole: 'SYSTEM',
      action: 'FALLBACK_HOOK_TRIGGERED_DEFERRED',
      buildingId: params.delivery.buildingId,
      targetId: params.delivery.id,
      details: {
        userId: params.delivery.userId,
        deviceId: params.delivery.deviceId,
        reason: params.reason,
        note: 'SMS/Voice fallback interface deferred for trial phase.',
      },
      createdAt: new Date().toISOString(),
    });
  }
}

export class NotificationService {
  // Bulkhead isolated queues (memory or AWS SQS)
  private readonly apnsQueue: BulkheadQueueAdapter;
  private readonly fcmQueue: BulkheadQueueAdapter;

  private readonly apnsAdapter: PushProviderAdapter;
  private readonly fcmAdapter: PushProviderAdapter;
  private readonly fallbackAdapter: FallbackChannelInterface;

  constructor(
    private readonly repo: AppRepository,
    private readonly config: AppConfig,
    adapters?: {
      apns?: PushProviderAdapter;
      fcm?: PushProviderAdapter;
      fallback?: FallbackChannelInterface;
      apnsQueue?: BulkheadQueueAdapter;
      fcmQueue?: BulkheadQueueAdapter;
    },
  ) {
    this.apnsQueue =
      adapters?.apnsQueue ??
      (config.queueMode === 'sqs' && config.sqsApnsQueueUrl
        ? new AwsSqsBulkheadQueueAdapter({
            region: config.awsRegion,
            queueUrl: config.sqsApnsQueueUrl,
            dlqUrl: config.sqsApnsDlqUrl,
            accessKeyId: config.awsAccessKeyId,
            secretAccessKey: config.awsSecretAccessKey,
            sessionToken: config.awsSessionToken,
          })
        : new InMemoryBulkheadQueueAdapter());

    this.fcmQueue =
      adapters?.fcmQueue ??
      (config.queueMode === 'sqs' && config.sqsFcmQueueUrl
        ? new AwsSqsBulkheadQueueAdapter({
            region: config.awsRegion,
            queueUrl: config.sqsFcmQueueUrl,
            dlqUrl: config.sqsFcmDlqUrl,
            accessKeyId: config.awsAccessKeyId,
            secretAccessKey: config.awsSecretAccessKey,
            sessionToken: config.awsSessionToken,
          })
        : new InMemoryBulkheadQueueAdapter());

    this.apnsAdapter =
      adapters?.apns ??
      (config.apnsMode === 'live'
        ? new LiveApnsPushAdapter({
            teamId: config.apnsTeamId,
            keyId: config.apnsKeyId,
            bundleId: config.apnsBundleId,
            privateKeyPem: config.apnsPrivateKeyPem,
            privateKeyPath: config.apnsPrivateKeyPath,
            useSandbox: config.apnsUseSandbox,
            enableCriticalAlerts: config.apnsEnableCriticalAlerts,
          })
        : new TrialMockPushAdapter('APNS'));

    this.fcmAdapter =
      adapters?.fcm ??
      (config.fcmMode === 'live'
        ? new LiveFcmPushAdapter({
            projectId: config.fcmProjectId,
            endpointBaseUrl: config.fcmEndpointUrl,
            tokenProvider: config.fcmServiceAccountPath
              ? GoogleServiceAccountTokenProvider.fromJsonFile(config.fcmServiceAccountPath)
              : new StaticOAuth2TokenProvider(config.fcmAccessToken ?? ''),
          })
        : new TrialMockPushAdapter('FCM'));

    this.fallbackAdapter = adapters?.fallback ?? new NoopAuditFallbackAdapter(repo);
  }

  public get apnsDlq(): QueueJob[] {
    return this.apnsQueue.getDlqJobs();
  }

  public get fcmDlq(): QueueJob[] {
    return this.fcmQueue.getDlqJobs();
  }

  async createDeliveriesAndOutbox(params: {
    alarmEventId: string;
    incidentId: string | null;
    buildingId: string;
    eventType: EventType;
    summaryMessage: string;
    occurredAt: string;
    correlationId: string;
    targetDevices: UserDevice[];
  }): Promise<NotificationDelivery[]> {
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(
      Date.parse(params.occurredAt) + this.config.pushTtlSeconds * 1000,
    ).toISOString();

    const created: NotificationDelivery[] = [];
    for (const device of params.targetDevices) {
      const delivery: NotificationDelivery = {
        id: generateId('dlv'),
        alarmEventId: params.alarmEventId,
        incidentId: params.incidentId,
        buildingId: params.buildingId,
        userId: device.userId,
        deviceId: device.id,
        platform: device.platform,
        pushProvider: device.pushProvider,
        eventType: params.eventType,
        deliveryStatus: 'SUBMITTED_BY_BACKEND',
        providerMessageId: null,
        failureReason: null,
        attempts: 0,
        submittedAt: nowIso,
        providerAcceptedAt: null,
        deliveredToDeviceAt: null,
        acknowledgedByUserAt: null,
        expiresAt,
        fallbackTriggeredAt: null,
        correlationId: params.correlationId,
      };
      await this.repo.insertDelivery(delivery);
      created.push(delivery);

      const outbox: OutboxEvent = {
        id: generateId('obx'),
        targetQueue: device.pushProvider === 'APNS' ? 'APNS' : 'FCM',
        deliveryId: delivery.id,
        alarmEventId: params.alarmEventId,
        payload: {
          deliveryId: delivery.id,
          alarmEventId: params.alarmEventId,
          incidentId: params.incidentId,
          buildingId: params.buildingId,
          eventType: params.eventType,
          summaryMessage: params.summaryMessage,
          occurredAt: params.occurredAt,
          androidChannelId: ANDROID_EMERGENCY_CHANNEL_ID,
          apnsInterruptionLevel: 'time-sensitive',
          ttlSeconds: this.config.pushTtlSeconds,
          disclaimer:
            'Kênh thông báo bổ trợ — Luôn tuân theo còi/đèn báo cháy và hướng dẫn sơ tán tại tòa nhà.',
        },
        status: 'PENDING',
        priority: params.eventType === 'FIRE_ALARM' ? 100 : 50,
        attempts: 0,
        expiresAt,
        createdAt: nowIso,
      };
      await this.repo.insertOutboxEvent(outbox);
    }
    return created;
  }

  /**
   * Relays pending outbox rows into isolated APNs & FCM Bulkhead queues and drains them.
   */
  async processOutboxAndQueues(): Promise<void> {
    const nowMs = Date.now();
    const pending = await this.repo.claimPendingOutboxEvents(100);

    for (const item of pending) {
      if (Date.parse(item.expiresAt) <= nowMs) {
        await this.repo.updateOutboxStatus(item.id, 'EXPIRED_TTL', item.attempts);
        if (item.deliveryId) {
          await this.repo.updateDeliveryStatus(item.deliveryId, {
            deliveryStatus: 'EXPIRED_TTL',
            failureReason: 'PUSH_TTL_300S_EXCEEDED',
          });
        }
        continue;
      }

      if (item.deliveryId && (item.targetQueue === 'APNS' || item.targetQueue === 'FCM')) {
        const job: QueueJob = {
          outboxId: item.id,
          deliveryId: item.deliveryId,
          payload: item.payload,
          attempts: 0,
          nextRunAt: nowMs,
        };
        if (item.targetQueue === 'APNS') {
          await this.apnsQueue.enqueue(job);
        } else {
          await this.fcmQueue.enqueue(job);
        }
        await this.repo.updateOutboxStatus(item.id, 'PUBLISHED', item.attempts + 1);
      }
    }

    await Promise.all([
      this.drainQueue(this.apnsQueue, this.apnsAdapter),
      this.drainQueue(this.fcmQueue, this.fcmAdapter),
    ]);
  }

  private async drainQueue(
    queue: BulkheadQueueAdapter,
    adapter: PushProviderAdapter,
  ): Promise<void> {
    const nowMs = Date.now();
    const maxBatches = 50;

    for (let batch = 0; batch < maxBatches; batch++) {
      const dueJobs = await queue.receiveDueJobs(nowMs, 100);
      if (dueJobs.length === 0) break;

      for (const job of dueJobs) {
        const delivery = await this.repo.getDeliveryById(job.deliveryId);
        if (!delivery) {
          await queue.ack(job);
          continue;
        }

        if (Date.parse(delivery.expiresAt) <= nowMs) {
          await this.repo.updateDeliveryStatus(delivery.id, {
            deliveryStatus: 'EXPIRED_TTL',
            failureReason: 'PUSH_TTL_300S_EXCEEDED',
            attempts: job.attempts,
          });
          await queue.ack(job);
          continue;
        }

        const device = await this.repo.getDeviceById(delivery.deviceId);
        if (!device || device.tokenStatus !== 'ACTIVE') {
          await this.repo.updateDeliveryStatus(delivery.id, {
            deliveryStatus: 'FAILED_PERMANENT',
            failureReason: 'DEVICE_TOKEN_INACTIVE',
            attempts: job.attempts + 1,
          });
          await queue.ack(job);
          continue;
        }

        job.attempts += 1;
        delivery.attempts = job.attempts;
        const result = await adapter.send(delivery, device, job.payload);

        if (result.ok) {
          await this.repo.updateDeliveryStatus(delivery.id, {
            deliveryStatus: 'ACCEPTED_BY_PUSH_PROVIDER',
            providerMessageId: result.providerMessageId ?? null,
            providerAcceptedAt: new Date().toISOString(),
            attempts: job.attempts,
          });
          await queue.ack(job);
        } else if (result.permanentFailure) {
          await this.repo.markDeviceTokenInvalid(device.id);
          await this.repo.updateDeliveryStatus(delivery.id, {
            deliveryStatus: 'FAILED_PERMANENT',
            failureReason: result.reason ?? 'PERMANENT_TOKEN_ERROR',
            attempts: job.attempts,
          });
          await queue.ack(job);
        } else {
          await this.repo.updateDeliveryStatus(delivery.id, {
            deliveryStatus: 'FAILED_RETRYABLE',
            failureReason: result.reason ?? 'TRANSIENT_PROVIDER_ERROR',
            attempts: job.attempts,
          });
          if (job.attempts >= 3) {
            await queue.sendToDlq(job);
          } else {
            await queue.requeueWithDelay(job, Math.pow(2, job.attempts));
          }
        }
      }
    }
  }

  /**
   * Checks FIRE_ALARM deliveries older than 30s without DELIVERED/ACK and triggers deferred SMS/Voice hook.
   */
  async checkFallbackHooks(): Promise<number> {
    const cutoffIso = new Date(Date.now() - this.config.fallbackHookDelaySeconds * 1000).toISOString();
    const candidates = await this.repo.listPendingFallbackDeliveries(cutoffIso);
    let triggered = 0;

    for (const delivery of candidates) {
      const user = await this.repo.getUserById(delivery.userId);
      if (!user || !user.isPriorityResponder) continue;

      await this.fallbackAdapter.triggerFallback({
        delivery,
        reason: `NO_DEVICE_RECEIPT_OR_ACK_AFTER_${this.config.fallbackHookDelaySeconds}S`,
        correlationId: delivery.correlationId,
      });
      await this.repo.updateDeliveryStatus(delivery.id, {
        deliveryStatus: delivery.deliveryStatus,
        fallbackTriggeredAt: new Date().toISOString(),
      });
      triggered += 1;
    }
    return triggered;
  }
}
