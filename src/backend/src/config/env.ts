export type StorageMode = 'memory' | 'postgres';
export type PushMode = 'mock' | 'live';
export type QueueMode = 'memory' | 'sqs';

export interface AppConfig {
  port: number;
  host: string;
  storageMode: StorageMode;
  apnsMode: PushMode;
  fcmMode: PushMode;
  queueMode: QueueMode;
  awsRegion: string;
  awsAccessKeyId: string;
  awsSecretAccessKey: string;
  awsSessionToken?: string;
  sqsApnsQueueUrl: string;
  sqsApnsDlqUrl?: string;
  sqsFcmQueueUrl: string;
  sqsFcmDlqUrl?: string;
  apnsTeamId: string;
  apnsKeyId: string;
  apnsBundleId: string;
  apnsPrivateKeyPem?: string;
  apnsPrivateKeyPath?: string;
  apnsUseSandbox: boolean;
  apnsEnableCriticalAlerts: boolean;
  fcmProjectId: string;
  fcmServiceAccountPath?: string;
  fcmAccessToken?: string;
  fcmEndpointUrl?: string;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  trialMfaCode: string;
  allowTrialStaticMfa: boolean;
  corsAllowedOrigins: string[];
  gatewayTimestampSkewSeconds: number;
  // Canonical thresholds
  debounceMs: number;
  dedupWindowSeconds: number;
  heartbeatIntervalSeconds: number;
  gatewayOfflineThresholdSeconds: number;
  staleReplayCutoffSeconds: number;
  pushTtlSeconds: number;
  maintenanceDefaultTtlMinutes: number;
  maintenanceMaxTtlMinutes: number;
  fallbackHookDelaySeconds: number;
  killSwitchCacheTtlMs: number;
  enableBackgroundWorkers: boolean;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const storageMode = (process.env.STORAGE_MODE === 'postgres' ? 'postgres' : 'memory') as StorageMode;
  const apnsMode = (process.env.APNS_MODE === 'live' ? 'live' : 'mock') as PushMode;
  const fcmMode = (process.env.FCM_MODE === 'live' ? 'live' : 'mock') as PushMode;
  const queueMode = (process.env.QUEUE_MODE === 'sqs' ? 'sqs' : 'memory') as QueueMode;

  return {
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? '0.0.0.0',
    storageMode,
    apnsMode,
    fcmMode,
    queueMode,
    awsRegion: process.env.AWS_REGION ?? 'ap-southeast-1',
    awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
    awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
    awsSessionToken: process.env.AWS_SESSION_TOKEN,
    sqsApnsQueueUrl: process.env.SQS_APNS_QUEUE_URL ?? '',
    sqsApnsDlqUrl: process.env.SQS_APNS_DLQ_URL,
    sqsFcmQueueUrl: process.env.SQS_FCM_QUEUE_URL ?? '',
    sqsFcmDlqUrl: process.env.SQS_FCM_DLQ_URL,
    apnsTeamId: process.env.APNS_TEAM_ID ?? '',
    apnsKeyId: process.env.APNS_KEY_ID ?? '',
    apnsBundleId: process.env.APNS_BUNDLE_ID ?? 'com.fam.firealert',
    apnsPrivateKeyPem: process.env.APNS_PRIVATE_KEY_PEM,
    apnsPrivateKeyPath: process.env.APNS_PRIVATE_KEY_PATH,
    apnsUseSandbox: process.env.APNS_USE_SANDBOX !== 'false',
    apnsEnableCriticalAlerts: process.env.APNS_ENABLE_CRITICAL_ALERTS === 'true',
    fcmProjectId: process.env.FCM_PROJECT_ID ?? '',
    fcmServiceAccountPath: process.env.FCM_SERVICE_ACCOUNT_PATH,
    fcmAccessToken: process.env.FCM_ACCESS_TOKEN,
    fcmEndpointUrl: process.env.FCM_ENDPOINT_URL,
    databaseUrl:
      process.env.DATABASE_URL ??
      'postgres://fam_app:fam_trial_password@localhost:5432/fam_trial',
    jwtSecret:
      process.env.JWT_SECRET ?? 'fam-trial-dev-jwt-secret-change-in-production-min-32-chars',
    jwtExpiresInSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS ?? 3600),
    trialMfaCode: process.env.TRIAL_MFA_CODE ?? '123456',
    allowTrialStaticMfa:
      process.env.ALLOW_TRIAL_STATIC_MFA !== undefined
        ? process.env.ALLOW_TRIAL_STATIC_MFA === 'true'
        : process.env.NODE_ENV !== 'production',
    corsAllowedOrigins: (
      process.env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    gatewayTimestampSkewSeconds: Number(process.env.GATEWAY_TIMESTAMP_SKEW_SECONDS ?? 60),
    debounceMs: Number(process.env.DEBOUNCE_MS ?? 250),
    dedupWindowSeconds: Number(process.env.DEDUP_WINDOW_SECONDS ?? 30),
    heartbeatIntervalSeconds: Number(process.env.HEARTBEAT_INTERVAL_SECONDS ?? 30),
    gatewayOfflineThresholdSeconds: Number(process.env.GATEWAY_OFFLINE_THRESHOLD_SECONDS ?? 90),
    staleReplayCutoffSeconds: Number(process.env.STALE_REPLAY_CUTOFF_SECONDS ?? 300),
    pushTtlSeconds: Number(process.env.PUSH_TTL_SECONDS ?? 300),
    maintenanceDefaultTtlMinutes: Number(process.env.MAINTENANCE_DEFAULT_TTL_MINUTES ?? 120),
    maintenanceMaxTtlMinutes: Number(process.env.MAINTENANCE_MAX_TTL_MINUTES ?? 240),
    fallbackHookDelaySeconds: Number(process.env.FALLBACK_HOOK_DELAY_SECONDS ?? 30),
    killSwitchCacheTtlMs: Number(process.env.KILL_SWITCH_CACHE_TTL_MS ?? 2000),
    enableBackgroundWorkers: process.env.ENABLE_BACKGROUND_WORKERS !== 'false',
    ...overrides,
  };
}
