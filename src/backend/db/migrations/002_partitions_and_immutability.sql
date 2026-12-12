-- =============================================================================
-- Migration: 002_partitions_and_immutability.sql
-- Project:   Fire Alert Mobile System (FAM)
-- Engine:    PostgreSQL 16
-- Purpose:   Monthly partitions (2026-12..2027-03 + DEFAULT) & Append-Only Guards
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- -----------------------------------------------------------------------------
-- 1. Helper Function: Pre-create Monthly Partitions for All 3 Partitioned Tables
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_monthly_partitions(p_month DATE)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_month_start TIMESTAMP   := date_trunc('month', p_month::TIMESTAMP);
    v_month_end   TIMESTAMP   := v_month_start + INTERVAL '1 month';
    v_start       TIMESTAMPTZ := make_timestamptz(EXTRACT(YEAR FROM v_month_start)::INT, EXTRACT(MONTH FROM v_month_start)::INT, 1, 0, 0, 0, 'UTC');
    v_end         TIMESTAMPTZ := make_timestamptz(EXTRACT(YEAR FROM v_month_end)::INT, EXTRACT(MONTH FROM v_month_end)::INT, 1, 0, 0, 0, 'UTC');
    v_suffix      TEXT        := to_char(v_month_start, 'YYYY_MM');
BEGIN
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS raw_integration_events_%s PARTITION OF raw_integration_events FOR VALUES FROM (%L) TO (%L)',
        v_suffix, v_start, v_end
    );

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS delivery_records_%s PARTITION OF delivery_records FOR VALUES FROM (%L) TO (%L)',
        v_suffix, v_start, v_end
    );

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS audit_logs_%s PARTITION OF audit_logs FOR VALUES FROM (%L) TO (%L)',
        v_suffix, v_start, v_end
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Initial Monthly Partitions (2026-12 through 2027-03) + DEFAULT Safety Net
-- -----------------------------------------------------------------------------
-- 2.1 raw_integration_events
CREATE TABLE IF NOT EXISTS raw_integration_events_2026_12
    PARTITION OF raw_integration_events
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS raw_integration_events_2027_01
    PARTITION OF raw_integration_events
    FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS raw_integration_events_2027_02
    PARTITION OF raw_integration_events
    FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS raw_integration_events_2027_03
    PARTITION OF raw_integration_events
    FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS raw_integration_events_default
    PARTITION OF raw_integration_events DEFAULT;

-- 2.2 delivery_records
CREATE TABLE IF NOT EXISTS delivery_records_2026_12
    PARTITION OF delivery_records
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS delivery_records_2027_01
    PARTITION OF delivery_records
    FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS delivery_records_2027_02
    PARTITION OF delivery_records
    FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS delivery_records_2027_03
    PARTITION OF delivery_records
    FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS delivery_records_default
    PARTITION OF delivery_records DEFAULT;

-- 2.3 audit_logs
CREATE TABLE IF NOT EXISTS audit_logs_2026_12
    PARTITION OF audit_logs
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS audit_logs_2027_01
    PARTITION OF audit_logs
    FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS audit_logs_2027_02
    PARTITION OF audit_logs
    FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS audit_logs_2027_03
    PARTITION OF audit_logs
    FOR VALUES FROM ('2027-03-01 00:00:00+00') TO ('2027-04-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS audit_logs_default
    PARTITION OF audit_logs DEFAULT;

-- -----------------------------------------------------------------------------
-- 3. Append-Only Immutability Protection Triggers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Append-only table "%" cannot be modified via %', TG_TABLE_NAME, TG_OP
        USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION prevent_history_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'History table "%" cannot delete records (use partition detach/archive)', TG_TABLE_NAME
        USING ERRCODE = '42501';
END;
$$;

-- PostgreSQL 16 propagates row-level triggers from partitioned parent to all partitions
DROP TRIGGER IF EXISTS trg_raw_integration_events_immutable ON raw_integration_events;
CREATE TRIGGER trg_raw_integration_events_immutable
    BEFORE UPDATE OR DELETE ON raw_integration_events
    FOR EACH ROW
    EXECUTE FUNCTION prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_delivery_records_no_delete ON delivery_records;
CREATE TRIGGER trg_delivery_records_no_delete
    BEFORE DELETE ON delivery_records
    FOR EACH ROW
    EXECUTE FUNCTION prevent_history_delete();

-- -----------------------------------------------------------------------------
-- 4. Least-Privilege Role Hardening (Applied when fam_app_rw role exists)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fam_app_rw') THEN
        REVOKE UPDATE, DELETE, TRUNCATE ON TABLE raw_integration_events FROM fam_app_rw;
        REVOKE UPDATE, DELETE, TRUNCATE ON TABLE normalized_alarm_events FROM fam_app_rw;
        REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM fam_app_rw;
        REVOKE DELETE, TRUNCATE ON TABLE delivery_records FROM fam_app_rw;
    END IF;
END $$;

COMMIT;
