-- =============================================================================
-- Migration: 001_initial_schema.sql
-- Project:   Fire Alert Mobile System (FAM)
-- Engine:    PostgreSQL 16 (AWS RDS ap-southeast-1 / Local Dev)
-- SSOT:      docs/design/DATABASE_DESIGN_AND_ERD.md + Contract Freeze #2
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- -----------------------------------------------------------------------------
-- 1. Required Extensions
-- -----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- -----------------------------------------------------------------------------
-- 2. Canonical ENUM Types (Idempotent Guards)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'event_type_enum') THEN
        CREATE TYPE event_type_enum AS ENUM (
            'FIRE_ALARM',
            'PRE_ALARM',
            'SUPERVISORY',
            'FAULT_TROUBLE',
            'TEST_DRILL',
            'RESET_SILENCE',
            'ALL_CLEAR',
            'SYSTEM_HEARTBEAT',
            'UNKNOWN_EVENT'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'delivery_status_enum') THEN
        CREATE TYPE delivery_status_enum AS ENUM (
            'SUBMITTED_BY_BACKEND',
            'ACCEPTED_BY_PUSH_PROVIDER',
            'DELIVERED_TO_DEVICE_APP',
            'ACKNOWLEDGED_BY_USER',
            'FAILED_RETRYABLE',
            'FAILED_PERMANENT',
            'EXPIRED_TTL'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_enum') THEN
        CREATE TYPE user_role_enum AS ENUM (
            'SUPER_ADMIN',
            'BUILDING_ADMIN',
            'OPERATOR',
            'END_USER'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_tier_enum') THEN
        CREATE TYPE notification_tier_enum AS ENUM (
            'TIER_1_OPERATIONS',
            'TIER_2_RESIDENT'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'device_platform_enum') THEN
        CREATE TYPE device_platform_enum AS ENUM (
            'IOS',
            'ANDROID'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'push_channel_enum') THEN
        CREATE TYPE push_channel_enum AS ENUM (
            'APNS',
            'FCM',
            'SMS_FALLBACK',
            'VOICE_FALLBACK'
        );
    END IF;

    -- Contract Freeze #2: Separate gateway lifecycle/Kill-Switch status vs connectivity_status
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gateway_status_enum') THEN
        CREATE TYPE gateway_status_enum AS ENUM (
            'ACTIVE',
            'REVOKED',
            'DISABLED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gateway_connectivity_status_enum') THEN
        CREATE TYPE gateway_connectivity_status_enum AS ENUM (
            'ONLINE',
            'OFFLINE',
            'UNKNOWN'
        );
    END IF;

    -- Contract Freeze #2: Includes SILENCED
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'incident_status_enum') THEN
        CREATE TYPE incident_status_enum AS ENUM (
            'ACTIVE',
            'ACKNOWLEDGED',
            'SILENCED',
            'CLEARED',
            'SUPPRESSED_MAINTENANCE',
            'DRILL_COMPLETED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'outbox_status_enum') THEN
        CREATE TYPE outbox_status_enum AS ENUM (
            'PENDING',
            'PROCESSING',
            'PUBLISHED',
            'FAILED_DLQ'
        );
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Core Master & Identity Tables (1..8)
-- -----------------------------------------------------------------------------

-- 3.1 users
CREATE TABLE IF NOT EXISTS users (
    user_id         UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    email           CITEXT          NOT NULL,
    phone_e164      VARCHAR(20)     NULL,
    full_name       VARCHAR(160)    NOT NULL,
    password_hash   TEXT            NOT NULL,
    role            user_role_enum  NOT NULL,
    mfa_enabled     BOOLEAN         NOT NULL DEFAULT FALSE,
    mfa_secret_enc  BYTEA           NULL,
    account_status  VARCHAR(20)     NOT NULL DEFAULT 'ACTIVE',
    last_login_at   TIMESTAMPTZ     NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    deleted_at      TIMESTAMPTZ     NULL,
    CONSTRAINT chk_users_phone_e164 CHECK (
        phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'
    ),
    CONSTRAINT chk_users_account_status CHECK (
        account_status IN ('ACTIVE', 'LOCKED', 'DISABLED')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_active
    ON users (email)
    WHERE deleted_at IS NULL;

-- 3.2 buildings
CREATE TABLE IF NOT EXISTS buildings (
    building_id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    building_code            VARCHAR(32)  NOT NULL,
    name                     VARCHAR(200) NOT NULL,
    address                  TEXT         NOT NULL,
    timezone                 VARCHAR(64)  NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    status                   VARCHAR(24)  NOT NULL DEFAULT 'ACTIVE',
    heartbeat_timeout_sec    INTEGER      NOT NULL DEFAULT 90,
    stale_event_window_sec   INTEGER      NOT NULL DEFAULT 300,
    dedup_window_sec         INTEGER      NOT NULL DEFAULT 30,
    maintenance_mode_enabled BOOLEAN      NOT NULL DEFAULT FALSE,
    maintenance_mode_until   TIMESTAMPTZ  NULL,
    maintenance_mode_reason  TEXT         NULL,
    maintenance_enabled_by   UUID         NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at               TIMESTAMPTZ  NULL,
    CONSTRAINT chk_buildings_status CHECK (
        status IN ('ACTIVE', 'INACTIVE', 'DECOMMISSIONED')
    ),
    CONSTRAINT chk_buildings_heartbeat_timeout CHECK (
        heartbeat_timeout_sec BETWEEN 30 AND 600
    ),
    CONSTRAINT chk_buildings_stale_window CHECK (
        stale_event_window_sec BETWEEN 60 AND 1800
    ),
    CONSTRAINT chk_buildings_dedup_window CHECK (
        dedup_window_sec BETWEEN 5 AND 300
    ),
    CONSTRAINT chk_buildings_maintenance_until CHECK (
        NOT maintenance_mode_enabled OR maintenance_mode_until IS NOT NULL
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_buildings_code_active
    ON buildings (building_code)
    WHERE deleted_at IS NULL;

-- 3.3 floors (Phase 2 ready, nullable references in MVP)
CREATE TABLE IF NOT EXISTS floors (
    floor_id     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id  UUID         NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    floor_code   VARCHAR(32)  NOT NULL,
    floor_number SMALLINT     NOT NULL,
    name         VARCHAR(120) NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at   TIMESTAMPTZ  NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_floors_bldg_code_active
    ON floors (building_id, floor_code)
    WHERE deleted_at IS NULL;

-- 3.4 zones (Phase 2 ready, nullable references in MVP)
CREATE TABLE IF NOT EXISTS zones (
    zone_id        UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id    UUID         NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    floor_id       UUID         NULL REFERENCES floors (floor_id) ON DELETE RESTRICT,
    zone_code      VARCHAR(64)  NOT NULL,
    facp_loop_code VARCHAR(32)  NULL,
    facp_zone_code VARCHAR(32)  NULL,
    name           VARCHAR(160) NOT NULL,
    zone_type      VARCHAR(32)  NOT NULL DEFAULT 'GENERAL',
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at     TIMESTAMPTZ  NULL,
    CONSTRAINT chk_zones_type CHECK (
        zone_type IN ('GENERAL', 'LOBBY', 'PARKING', 'TECHNICAL', 'RESIDENTIAL', 'STAIRWELL')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_zones_bldg_code_active
    ON zones (building_id, zone_code)
    WHERE deleted_at IS NULL;

-- 3.5 gateways (Contract Freeze #2: separate status & connectivity_status)
CREATE TABLE IF NOT EXISTS gateways (
    gateway_id              UUID                             PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id             UUID                             NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    gateway_code            VARCHAR(64)                      NOT NULL,
    hardware_serial         VARCHAR(128)                     NOT NULL,
    cert_fingerprint_sha256 CHAR(64)                         NOT NULL,
    payload_signing_pub_key TEXT                             NULL,
    status                  gateway_status_enum              NOT NULL DEFAULT 'ACTIVE',
    connectivity_status     gateway_connectivity_status_enum NOT NULL DEFAULT 'UNKNOWN',
    firmware_version        VARCHAR(32)                      NULL,
    last_heartbeat_at       TIMESTAMPTZ                      NULL,
    last_sequence_no        BIGINT                           NOT NULL DEFAULT 0,
    last_heartbeat_metrics  JSONB                            NOT NULL DEFAULT '{}'::jsonb,
    revoked_at              TIMESTAMPTZ                      NULL,
    revoked_reason          TEXT                             NULL,
    created_at              TIMESTAMPTZ                      NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ                      NOT NULL DEFAULT NOW(),
    deleted_at              TIMESTAMPTZ                      NULL,
    CONSTRAINT chk_gateways_last_seq CHECK (last_sequence_no >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_gateways_code_active
    ON gateways (gateway_code)
    WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_gateways_serial_active
    ON gateways (hardware_serial)
    WHERE deleted_at IS NULL;

-- mTLS Auth & Kill-Switch fast lookup
CREATE UNIQUE INDEX IF NOT EXISTS uq_gateways_cert_active
    ON gateways (cert_fingerprint_sha256)
    INCLUDE (gateway_id, building_id, status, connectivity_status)
    WHERE deleted_at IS NULL;

-- Gateway Heartbeat Watchdog index (90s disconnect check)
CREATE INDEX IF NOT EXISTS idx_gateways_watchdog
    ON gateways (last_heartbeat_at)
    WHERE status = 'ACTIVE' AND connectivity_status = 'ONLINE' AND deleted_at IS NULL;

-- 3.6 gateway_channel_mappings
CREATE TABLE IF NOT EXISTS gateway_channel_mappings (
    mapping_id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    gateway_id          UUID            NOT NULL REFERENCES gateways (gateway_id) ON DELETE RESTRICT,
    building_id         UUID            NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    floor_id            UUID            NULL REFERENCES floors (floor_id) ON DELETE RESTRICT,
    zone_id             UUID            NULL REFERENCES zones (zone_id) ON DELETE RESTRICT,
    source_channel_code VARCHAR(64)     NOT NULL,
    signal_polarity     VARCHAR(8)      NOT NULL DEFAULT 'NO',
    mapped_event_type   event_type_enum NOT NULL,
    display_label       VARCHAR(160)    NOT NULL,
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ     NULL,
    CONSTRAINT chk_gcm_polarity CHECK (signal_polarity IN ('NO', 'NC', 'NA'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_gcm_gateway_channel_active
    ON gateway_channel_mappings (gateway_id, source_channel_code)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_gcm_lookup
    ON gateway_channel_mappings (gateway_id, source_channel_code)
    WHERE is_active = TRUE AND deleted_at IS NULL;

-- 3.7 user_building_assignments
CREATE TABLE IF NOT EXISTS user_building_assignments (
    assignment_id        UUID                   PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID                   NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    building_id          UUID                   NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    floor_id             UUID                   NULL REFERENCES floors (floor_id) ON DELETE RESTRICT,
    zone_id              UUID                   NULL REFERENCES zones (zone_id) ON DELETE RESTRICT,
    notification_tier    notification_tier_enum NOT NULL,
    receive_fault_alerts BOOLEAN                NOT NULL DEFAULT FALSE,
    receive_drill_alerts BOOLEAN                NOT NULL DEFAULT TRUE,
    is_active            BOOLEAN                NOT NULL DEFAULT TRUE,
    assigned_by          UUID                   NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    created_at           TIMESTAMPTZ            NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ            NOT NULL DEFAULT NOW(),
    deleted_at           TIMESTAMPTZ            NULL
);

-- PostgreSQL 15+/16 NULLS NOT DISTINCT prevents duplicate building-level assignments
CREATE UNIQUE INDEX IF NOT EXISTS uq_uba_user_scope_active
    ON user_building_assignments (user_id, building_id, floor_id, zone_id) NULLS NOT DISTINCT
    WHERE deleted_at IS NULL;

-- Hot-path covering index for Tier 1 / Tier 2 notification targeting
CREATE INDEX IF NOT EXISTS idx_uba_targeting
    ON user_building_assignments (building_id, notification_tier, user_id)
    INCLUDE (floor_id, zone_id, receive_fault_alerts, receive_drill_alerts)
    WHERE is_active = TRUE AND deleted_at IS NULL;

-- 3.8 mobile_devices
CREATE TABLE IF NOT EXISTS mobile_devices (
    device_id               UUID                 PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID                 NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    platform                device_platform_enum NOT NULL,
    device_installation_id  VARCHAR(128)         NOT NULL,
    push_token              TEXT                 NOT NULL,
    token_status            VARCHAR(16)          NOT NULL DEFAULT 'ACTIVE',
    app_version             VARCHAR(32)          NULL,
    os_version              VARCHAR(32)          NULL,
    push_permission_granted BOOLEAN              NOT NULL DEFAULT FALSE,
    critical_alert_capable  BOOLEAN              NOT NULL DEFAULT FALSE,
    battery_opt_exempt      BOOLEAN              NOT NULL DEFAULT FALSE,
    last_readiness_check_at TIMESTAMPTZ          NULL,
    last_seen_at            TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    created_at              TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    deleted_at              TIMESTAMPTZ          NULL,
    CONSTRAINT chk_mobile_devices_token_status CHECK (
        token_status IN ('ACTIVE', 'INVALID', 'REVOKED', 'EXPIRED')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mobile_devices_token_active
    ON mobile_devices (platform, push_token)
    WHERE token_status = 'ACTIVE' AND deleted_at IS NULL;

-- Hot-path covering index for batch device token resolution
CREATE INDEX IF NOT EXISTS idx_devices_active_by_user
    ON mobile_devices (user_id, platform)
    INCLUDE (device_id, push_token)
    WHERE token_status = 'ACTIVE' AND deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 4. Event Pipeline, Incidents, Outbox & Delivery Tables (9..14)
-- -----------------------------------------------------------------------------

-- 4.1 raw_integration_events (Append-Only, Monthly Range Partitioned)
CREATE TABLE IF NOT EXISTS raw_integration_events (
    raw_event_id        UUID        NOT NULL DEFAULT gen_random_uuid(),
    server_received_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    gateway_id          UUID        NOT NULL REFERENCES gateways (gateway_id) ON DELETE RESTRICT,
    building_id         UUID        NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    source_event_id     VARCHAR(128) NULL,
    gateway_sequence_no BIGINT      NULL,
    nonce               VARCHAR(64) NULL,
    correlation_id      UUID        NOT NULL,
    facp_occurred_at    TIMESTAMPTZ NULL,
    gateway_observed_at TIMESTAMPTZ NOT NULL,
    raw_payload         JSONB       NOT NULL,
    signature_verified  BOOLEAN     NOT NULL,
    ingestion_outcome   VARCHAR(32) NOT NULL,
    PRIMARY KEY (raw_event_id, server_received_at),
    CONSTRAINT chk_raw_events_seq CHECK (
        gateway_sequence_no IS NULL OR gateway_sequence_no >= 0
    ),
    CONSTRAINT chk_raw_events_outcome CHECK (
        ingestion_outcome IN (
            'ACCEPTED',
            'DUPLICATE_IGNORED',
            'STALE_REPLAY',
            'SUPPRESSED_MAINTENANCE',
            'REJECTED_KILL_SWITCH',
            'UNKNOWN_MAPPED'
        )
    )
) PARTITION BY RANGE (server_received_at);

CREATE INDEX IF NOT EXISTS idx_raw_events_bldg_time
    ON raw_integration_events (building_id, server_received_at DESC);

CREATE INDEX IF NOT EXISTS idx_raw_events_correlation
    ON raw_integration_events (correlation_id);

-- 4.2 alarm_incidents (Optimistic Locking via version)
CREATE TABLE IF NOT EXISTS alarm_incidents (
    incident_id              UUID                 PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id              UUID                 NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    floor_id                 UUID                 NULL REFERENCES floors (floor_id) ON DELETE RESTRICT,
    zone_id                  UUID                 NULL REFERENCES zones (zone_id) ON DELETE RESTRICT,
    primary_event_type       event_type_enum      NOT NULL,
    status                   incident_status_enum NOT NULL DEFAULT 'ACTIVE',
    severity                 VARCHAR(16)          NOT NULL,
    opened_at                TIMESTAMPTZ          NOT NULL,
    acknowledged_at          TIMESTAMPTZ          NULL,
    acknowledged_by          UUID                 NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    silenced_at              TIMESTAMPTZ          NULL,
    silenced_by              UUID                 NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    cleared_at               TIMESTAMPTZ          NULL,
    cleared_by               UUID                 NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    last_event_observed_at   TIMESTAMPTZ          NOT NULL,
    last_gateway_sequence_no BIGINT               NULL,
    version                  INTEGER              NOT NULL DEFAULT 1,
    created_at               TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_incidents_severity CHECK (
        severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')
    ),
    CONSTRAINT chk_incidents_version CHECK (version >= 1)
);

CREATE INDEX IF NOT EXISTS idx_incidents_active_bldg
    ON alarm_incidents (building_id, status, opened_at DESC)
    WHERE status IN ('ACTIVE', 'ACKNOWLEDGED', 'SILENCED');

-- 4.3 normalized_alarm_events (2-Tier Atomic Idempotency & 3 UTC Timestamps)
CREATE TABLE IF NOT EXISTS normalized_alarm_events (
    alarm_event_id            UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id               UUID            NULL REFERENCES alarm_incidents (incident_id) ON DELETE RESTRICT,
    raw_event_id              UUID            NOT NULL,
    raw_event_received_at     TIMESTAMPTZ     NOT NULL,
    gateway_id                UUID            NOT NULL REFERENCES gateways (gateway_id) ON DELETE RESTRICT,
    building_id               UUID            NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    floor_id                  UUID            NULL REFERENCES floors (floor_id) ON DELETE RESTRICT,
    zone_id                   UUID            NULL REFERENCES zones (zone_id) ON DELETE RESTRICT,
    source_event_id           VARCHAR(128)    NULL,
    dedup_key                 CHAR(64)        NULL,
    event_type                event_type_enum NOT NULL,
    severity                  VARCHAR(16)     NOT NULL,
    correlation_id            UUID            NOT NULL,
    is_stale_replay           BOOLEAN         NOT NULL DEFAULT FALSE,
    is_maintenance_suppressed BOOLEAN         NOT NULL DEFAULT FALSE,
    facp_occurred_at          TIMESTAMPTZ     NULL,
    gateway_observed_at       TIMESTAMPTZ     NOT NULL,
    server_received_at        TIMESTAMPTZ     NOT NULL,
    normalized_payload        JSONB           NOT NULL DEFAULT '{}'::jsonb,
    created_at                TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_norm_events_raw FOREIGN KEY (raw_event_id, raw_event_received_at)
        REFERENCES raw_integration_events (raw_event_id, server_received_at) ON DELETE RESTRICT,
    CONSTRAINT chk_norm_events_severity CHECK (
        severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')
    )
);

-- Tier 1 Idempotency: (gateway_id, source_event_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_norm_events_gateway_source
    ON normalized_alarm_events (gateway_id, source_event_id)
    WHERE source_event_id IS NOT NULL;

-- Tier 2 Fallback Idempotency: time-window dedup_key for Dry Contact chatter
CREATE UNIQUE INDEX IF NOT EXISTS uq_norm_events_dedup_key
    ON normalized_alarm_events (dedup_key)
    WHERE dedup_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_norm_events_bldg_time
    ON normalized_alarm_events (building_id, server_received_at DESC);

CREATE INDEX IF NOT EXISTS idx_norm_events_incident
    ON normalized_alarm_events (incident_id, server_received_at DESC)
    WHERE incident_id IS NOT NULL;

-- 4.4 outbox_events (Transactional Outbox)
CREATE TABLE IF NOT EXISTS outbox_events (
    outbox_id       UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type  VARCHAR(48)        NOT NULL,
    aggregate_id    UUID               NOT NULL,
    event_type      event_type_enum    NOT NULL,
    correlation_id  UUID               NOT NULL,
    payload         JSONB              NOT NULL,
    status          outbox_status_enum NOT NULL DEFAULT 'PENDING',
    retry_count     SMALLINT           NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    published_at    TIMESTAMPTZ        NULL,
    CONSTRAINT chk_outbox_retry_count CHECK (retry_count >= 0)
);

-- Partial index for fast Outbox Relay polling (FOR UPDATE SKIP LOCKED)
CREATE INDEX IF NOT EXISTS idx_outbox_pending_poll
    ON outbox_events (next_attempt_at, created_at)
    WHERE status = 'PENDING';

-- 4.5 notification_dispatch_batches
CREATE TABLE IF NOT EXISTS notification_dispatch_batches (
    batch_id            UUID                   PRIMARY KEY DEFAULT gen_random_uuid(),
    alarm_event_id      UUID                   NOT NULL REFERENCES normalized_alarm_events (alarm_event_id) ON DELETE RESTRICT,
    incident_id         UUID                   NULL REFERENCES alarm_incidents (incident_id) ON DELETE RESTRICT,
    building_id         UUID                   NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    correlation_id      UUID                   NOT NULL,
    notification_tier   notification_tier_enum NOT NULL,
    target_device_count INTEGER                NOT NULL DEFAULT 0,
    dispatch_status     VARCHAR(24)            NOT NULL DEFAULT 'CREATED',
    ttl_expires_at      TIMESTAMPTZ            NOT NULL,
    created_at          TIMESTAMPTZ            NOT NULL DEFAULT NOW(),
    completed_at        TIMESTAMPTZ            NULL,
    CONSTRAINT chk_dispatch_target_count CHECK (target_device_count >= 0),
    CONSTRAINT chk_dispatch_status CHECK (
        dispatch_status IN ('CREATED', 'DISPATCHING', 'COMPLETED', 'PARTIAL_FAILURE', 'CANCELLED_STALE')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_dispatch_batch_event_tier
    ON notification_dispatch_batches (alarm_event_id, notification_tier);

-- 4.6 delivery_records (4-Stage Delivery Status, Monthly Range Partitioned)
CREATE TABLE IF NOT EXISTS delivery_records (
    delivery_id          UUID                 NOT NULL DEFAULT gen_random_uuid(),
    batch_created_at     TIMESTAMPTZ          NOT NULL,
    batch_id             UUID                 NOT NULL REFERENCES notification_dispatch_batches (batch_id) ON DELETE RESTRICT,
    alarm_event_id       UUID                 NOT NULL REFERENCES normalized_alarm_events (alarm_event_id) ON DELETE RESTRICT,
    building_id          UUID                 NOT NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    device_id            UUID                 NOT NULL REFERENCES mobile_devices (device_id) ON DELETE RESTRICT,
    user_id              UUID                 NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    channel              push_channel_enum    NOT NULL,
    delivery_status      delivery_status_enum NOT NULL DEFAULT 'SUBMITTED_BY_BACKEND',
    provider_message_id  VARCHAR(160)         NULL,
    attempt_count        SMALLINT             NOT NULL DEFAULT 0,
    last_error_code      VARCHAR(64)          NULL,
    last_error_message   TEXT                 NULL,
    submitted_at         TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    provider_accepted_at TIMESTAMPTZ          NULL,
    device_delivered_at  TIMESTAMPTZ          NULL,
    user_acked_at        TIMESTAMPTZ          NULL,
    updated_at           TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    PRIMARY KEY (delivery_id, batch_created_at),
    CONSTRAINT chk_delivery_attempt_count CHECK (attempt_count >= 0)
) PARTITION BY RANGE (batch_created_at);

-- Atomic fan-out idempotency across partitions (aligned on batch_created_at)
CREATE UNIQUE INDEX IF NOT EXISTS uq_delivery_batch_device_channel
    ON delivery_records (batch_id, device_id, channel, batch_created_at);

CREATE INDEX IF NOT EXISTS idx_delivery_batch_status
    ON delivery_records (batch_id, delivery_status);

CREATE INDEX IF NOT EXISTS idx_delivery_bldg_time
    ON delivery_records (building_id, batch_created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Immutable Audit Table (15)
-- -----------------------------------------------------------------------------

-- 5.1 audit_logs (Append-Only, Monthly Range Partitioned, Hash-Chaining)
CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id       UUID        NOT NULL DEFAULT gen_random_uuid(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_user_id  UUID        NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    actor_role     VARCHAR(32) NOT NULL,
    building_id    UUID        NULL REFERENCES buildings (building_id) ON DELETE RESTRICT,
    action         VARCHAR(64) NOT NULL,
    resource_type  VARCHAR(48) NOT NULL,
    resource_id    UUID        NULL,
    correlation_id UUID        NULL,
    before_state   JSONB       NULL,
    after_state    JSONB       NULL,
    ip_address     INET        NULL,
    user_agent     TEXT        NULL,
    mfa_verified   BOOLEAN     NOT NULL DEFAULT FALSE,
    prev_hash      CHAR(64)    NULL,
    row_hash       CHAR(64)    NOT NULL,
    PRIMARY KEY (audit_id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX IF NOT EXISTS idx_audit_bldg_time
    ON audit_logs (building_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_action_time
    ON audit_logs (action, created_at DESC);

COMMIT;
