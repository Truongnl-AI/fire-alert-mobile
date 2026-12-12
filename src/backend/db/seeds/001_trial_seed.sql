-- =============================================================================
-- Seed:    001_trial_seed.sql
-- Project: Fire Alert Mobile System (FAM)
-- Scope:   LOCAL / TRIAL / STAGING ONLY — NEVER RUN IN PRODUCTION
-- Notes:   Idempotent (ON CONFLICT DO NOTHING). Contains ZERO real credentials.
--          Replace placeholder password_hash via local auth bootstrap script.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Trial Users (4 Canonical RBAC Roles — Placeholder Hashes Only)
-- -----------------------------------------------------------------------------
INSERT INTO users (
    user_id, email, phone_e164, full_name, password_hash, role, mfa_enabled, account_status
)
VALUES
    (
        '10000000-0000-4000-8000-000000000001',
        'superadmin.trial@fam.local',
        '+84900000001',
        'FAM Trial Super Admin',
        '!TRIAL_PLACEHOLDER_HASH_REPLACE_VIA_BOOTSTRAP_SCRIPT!',
        'SUPER_ADMIN',
        FALSE,
        'ACTIVE'
    ),
    (
        '10000000-0000-4000-8000-000000000002',
        'buildingadmin.trial@fam.local',
        '+84900000002',
        'FAM Trial Building Admin',
        '!TRIAL_PLACEHOLDER_HASH_REPLACE_VIA_BOOTSTRAP_SCRIPT!',
        'BUILDING_ADMIN',
        FALSE,
        'ACTIVE'
    ),
    (
        '10000000-0000-4000-8000-000000000003',
        'operator.trial@fam.local',
        '+84900000003',
        'FAM Trial Safety Operator',
        '!TRIAL_PLACEHOLDER_HASH_REPLACE_VIA_BOOTSTRAP_SCRIPT!',
        'OPERATOR',
        FALSE,
        'ACTIVE'
    ),
    (
        '10000000-0000-4000-8000-000000000004',
        'resident.trial@fam.local',
        '+84900000004',
        'FAM Trial Resident End User',
        '!TRIAL_PLACEHOLDER_HASH_REPLACE_VIA_BOOTSTRAP_SCRIPT!',
        'END_USER',
        FALSE,
        'ACTIVE'
    )
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Trial Building (BLD-TRIAL-001)
-- -----------------------------------------------------------------------------
INSERT INTO buildings (
    building_id,
    building_code,
    name,
    address,
    timezone,
    status,
    heartbeat_timeout_sec,
    stale_event_window_sec,
    dedup_window_sec,
    maintenance_mode_enabled
)
VALUES (
    '20000000-0000-4000-8000-000000000001',
    'BLD-TRIAL-001',
    'Toa nha Thu nghiem FAM Trial 01',
    '123 Nguyen Hue, Quan 1, TP. Ho Chi Minh (Trial Mock Address)',
    'Asia/Ho_Chi_Minh',
    'ACTIVE',
    90,
    300,
    30,
    FALSE
)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Trial Gateway (GW-TRIAL-001 — Mock mTLS Cert Fingerprint Only)
-- -----------------------------------------------------------------------------
INSERT INTO gateways (
    gateway_id,
    building_id,
    gateway_code,
    hardware_serial,
    cert_fingerprint_sha256,
    status,
    connectivity_status,
    firmware_version,
    last_sequence_no
)
VALUES (
    '30000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'GW-TRIAL-001',
    'SIM-HW-TRIAL-001',
    '0000000000000000000000000000000000000000000000000000000000000001',
    'ACTIVE',
    'UNKNOWN',
    '0.1.0-trial',
    0
)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Dry Contact Channel Mappings (Building-Level MVP: floor_id/zone_id = NULL)
-- -----------------------------------------------------------------------------
INSERT INTO gateway_channel_mappings (
    mapping_id,
    gateway_id,
    building_id,
    floor_id,
    zone_id,
    source_channel_code,
    signal_polarity,
    mapped_event_type,
    display_label,
    is_active
)
VALUES
    (
        '40000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'DI_01_FIRE',
        'NO',
        'FIRE_ALARM',
        'Bao chay toan toa nha (Dry Contact DI-01)',
        TRUE
    ),
    (
        '40000000-0000-4000-8000-000000000002',
        '30000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'DI_02_FAULT',
        'NO',
        'FAULT_TROUBLE',
        'Loi he thong bao chay (Dry Contact DI-02)',
        TRUE
    ),
    (
        '40000000-0000-4000-8000-000000000003',
        '30000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'DI_03_SUPV',
        'NO',
        'SUPERVISORY',
        'Canh bao giam sat PCCC (Dry Contact DI-03)',
        TRUE
    ),
    (
        '40000000-0000-4000-8000-000000000004',
        '30000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'DI_04_RESET',
        'NO',
        'RESET_SILENCE',
        'Tat coi / Reset tu bao chay (Dry Contact DI-04)',
        TRUE
    )
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. User-Building Assignments (Tier 1 Operations & Tier 2 Resident)
-- -----------------------------------------------------------------------------
INSERT INTO user_building_assignments (
    assignment_id,
    user_id,
    building_id,
    floor_id,
    zone_id,
    notification_tier,
    receive_fault_alerts,
    receive_drill_alerts,
    is_active,
    assigned_by
)
VALUES
    (
        '50000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002', -- BUILDING_ADMIN
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'TIER_1_OPERATIONS',
        TRUE,
        TRUE,
        TRUE,
        '10000000-0000-4000-8000-000000000001'
    ),
    (
        '50000000-0000-4000-8000-000000000002',
        '10000000-0000-4000-8000-000000000003', -- OPERATOR
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'TIER_1_OPERATIONS',
        TRUE,
        TRUE,
        TRUE,
        '10000000-0000-4000-8000-000000000001'
    ),
    (
        '50000000-0000-4000-8000-000000000003',
        '10000000-0000-4000-8000-000000000004', -- END_USER
        '20000000-0000-4000-8000-000000000001',
        NULL,
        NULL,
        'TIER_2_RESIDENT',
        FALSE,
        TRUE,
        TRUE,
        '10000000-0000-4000-8000-000000000002'
    )
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. Mock Mobile Devices (1 iOS for Tier 1 Operator + 1 Android for Tier 2 User)
-- -----------------------------------------------------------------------------
INSERT INTO mobile_devices (
    device_id,
    user_id,
    platform,
    device_installation_id,
    push_token,
    token_status,
    app_version,
    os_version,
    push_permission_granted,
    critical_alert_capable,
    battery_opt_exempt,
    last_readiness_check_at
)
VALUES
    (
        '60000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000003', -- OPERATOR (Tier 1)
        'IOS',
        'mock-install-ios-trial-001',
        'mock-apns-token-trial-ios-000000000000000000000000000000000001',
        'ACTIVE',
        '0.1.0-trial',
        'iOS 18.0',
        TRUE,
        FALSE,
        TRUE,
        NOW()
    ),
    (
        '60000000-0000-4000-8000-000000000002',
        '10000000-0000-4000-8000-000000000004', -- END_USER (Tier 2)
        'ANDROID',
        'mock-install-android-trial-001',
        'mock-fcm-token-trial-android-000000000000000000000000000000001',
        'ACTIVE',
        '0.1.0-trial',
        'Android 15',
        TRUE,
        FALSE,
        TRUE,
        NOW()
    )
ON CONFLICT DO NOTHING;

COMMIT;
