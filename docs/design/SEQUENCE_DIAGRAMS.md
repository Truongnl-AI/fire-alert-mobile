# SƠ ĐỒ TUẦN TỰ HỆ THỐNG (SEQUENCE DIAGRAMS)

- **Mã tài liệu:** `FAM-DES-BE-004` (Phase 1 – Detailed Design)
- **Dự án:** Fire Alert Mobile System (`FAM`)
- **Người thực hiện:** Backend Engineer (`UADF-BE-001`)

Tài liệu mô tả 5 luồng tương tác tuần tự cốt lõi (End-to-End Sequence Diagrams) của hệ thống Fire Alert Mobile System theo chuẩn Canonical Baseline của giai đoạn Trial/MVP trên AWS `ap-southeast-1`.

---

## 1. Real Fire Alarm End-to-End (FACP → Gateway → Backend → Outbox → SQS → APNs/FCM → Mobile Receipt & ACK)

Luồng xử lý cảnh báo cháy thật mức toàn tòa nhà (Building-level Dry Contact), minh họa rõ cơ chế **Debounce `250ms`**, **Transactional Outbox**, **Bulkhead SQS (APNs & FCM tách riêng)**, **4 trạng thái giao nhận** và **hook dự phòng SMS/Voice `30s` (deferred)**.

```mermaid
sequenceDiagram
    autonumber
    participant FACP as FACP (Certified Dry Contact)
    participant GW as Edge Gateway (Read-Only)
    participant BE as Backend Ingestion & Core
    participant DB as PostgreSQL 16 (Outbox)
    participant RELAY as Outbox Relay
    participant SQS_A as SQS APNs Queue
    participant SQS_F as SQS FCM Queue
    participant PUSH as APNs / FCM Providers
    participant MOB as Mobile App (iOS / Android)

    Note over FACP,GW: One-way opto-isolated Dry Contact (CH1 FIRE_ALARM)
    FACP->>GW: Close/Open Dry Contact (FIRE_ALARM)
    GW->>GW: Debounce filter (250ms stable)
    GW->>GW: Persist to SQLite WAL (source_event_id, seq, occurred_at UTC)
    GW->>BE: POST /api/v1/gateway/events (TLS 1.3 + mTLS :443)

    BE->>BE: Verify mTLS cert <-> gateway_id <-> building_id & Kill-Switch (<5s)
    BE->>DB: BEGIN TX: Insert raw_integration_events (Tier-1 Idempotency)
    BE->>BE: Map canonical FIRE_ALARM, Check Maintenance=OFF, Fresh<=300s, Tier-2 Dedup 30s
    BE->>DB: Upsert incidents (ACTIVE_FIRE) + notification_deliveries (SUBMITTED_BY_BACKEND)
    BE->>DB: Insert outbox_events (TTL 300s, target_queue APNs/FCM) + COMMIT TX
    BE-->>GW: 202 Accepted (DISPATCHED, correlation_id)
    GW->>GW: Mark local SQLite event SENT

    par Bulkhead Dispatch (200ms poll)
        RELAY->>DB: SELECT outbox_events FOR UPDATE SKIP LOCKED
        RELAY->>SQS_A: Enqueue iOS push jobs (TTL 300s)
        RELAY->>SQS_F: Enqueue Android push jobs (TTL 300s)
        RELAY->>DB: Update outbox_events = PUBLISHED
    end

    par Push Workers (Isolated Bulkheads)
        SQS_A->>PUSH: APNs Worker -> HTTP/2 (time-sensitive, priority 10, TTL 300s)
        PUSH-->>DB: 200 OK -> Update delivery_status = ACCEPTED_BY_PUSH_PROVIDER
        SQS_F->>PUSH: FCM Worker -> HTTP v1 (HIGH priority, TTL 300s)
        PUSH-->>DB: 200 OK -> Update delivery_status = ACCEPTED_BY_PUSH_PROVIDER
    end

    PUSH->>MOB: Deliver Push Notification (Supplementary Alert)
    MOB->>BE: POST /api/v1/mobile/alerts/{deliveryId}/receipt
    BE->>DB: Update delivery_status = DELIVERED_TO_DEVICE_APP
    BE-->>MOB: 200 OK

    MOB->>BE: POST /api/v1/mobile/alerts/{deliveryId}/ack (User taps Confirm)
    BE->>DB: Update delivery_status = ACKNOWLEDGED_BY_USER
    BE-->>MOB: 200 OK

    Note over BE,DB: After 30s if priority user has no DELIVERED/ACK -> Trigger FallbackChannelInterface (Deferred Noop Audit in Trial)
```

---

## 2. Gateway Heartbeat & Offline Alerting (`30s` Heartbeat / `90s` `GATEWAY_OFFLINE`)

Minh họa cơ chế giám sát kết nối chủ động và quy tắc an toàn: mất kết nối Gateway **chỉ cảnh báo đội vận hành (`OPERATOR` / `BUILDING_ADMIN`)**, **tuyệt đối không phát `FIRE_ALARM` cho `END_USER`**.

```mermaid
sequenceDiagram
    autonumber
    participant GW as Edge Gateway
    participant BE as Backend Ingestion
    participant DB as PostgreSQL 16
    participant WD as Gateway Watchdog (15s job)
    participant OPS as SQS Ops Alerts -> Admin/Operator

    loop Every 30 seconds (Normal Operation)
        GW->>BE: POST /api/v1/gateway/heartbeat (mTLS, channel_states, UPS, 4G RSSI)
        BE->>DB: Update gateways.last_heartbeat_at = now(), connectivity_status = ONLINE
        BE-->>GW: 200 OK (heartbeat_interval_seconds = 30)
    end

    Note over GW,BE: Network outage (Ethernet + 4G lost) or Power failure at site
    GW--xBE: Heartbeat failed (stored/retried locally)

    loop Watchdog Check (t + 90s elapsed since last_heartbeat_at)
        WD->>DB: Query gateways WHERE status='ACTIVE' AND now() - last_heartbeat_at > 90s
        DB-->>WD: Return gw-bldg01-main-01
        WD->>DB: Update connectivity_status = OFFLINE + Insert Audit Log
        WD->>OPS: Publish GATEWAY_OFFLINE alert (BUILDING_ADMIN & OPERATOR only)
        Note over WD,OPS: SAFETY RULE: NEVER emit FIRE_ALARM or notify END_USER
    end

    Note over GW,BE: Connectivity restored
    GW->>BE: POST /api/v1/gateway/heartbeat (mTLS)
    BE->>DB: Update connectivity_status = ONLINE + Insert Audit Log
    BE->>OPS: Publish GATEWAY_RECOVERED notice to Ops
    BE-->>GW: 200 OK
```

---

## 3. Duplicate Storm & Stale Replay (`> 300s`) Handling

Minh họa khả năng chống báo động nhiễu/bão sự kiện 3 lớp (Edge Debounce `250ms` + Tier-1 Exact Idempotency + Tier-2 `30s` Dedup Window) và cơ chế ngăn hoảng loạn khi xả hàng đợi sự kiện cũ (`> 300s`) sau mất mạng.

```mermaid
sequenceDiagram
    autonumber
    participant FACP as FACP Dry Contact
    participant GW as Edge Gateway
    participant BE as Backend Event Processor
    participant DB as PostgreSQL 16
    participant OPS as Ops Queue & Audit Log

    Note over FACP,GW: Scenario A - Contact Chatter & Duplicate Storm
    FACP->>GW: 10 noisy pulses (50ms - 150ms < 250ms)
    GW->>GW: Filtered at Edge by 250ms Debounce (bounce_filtered_count += 10)

    FACP->>GW: Valid FIRE_ALARM #1 (> 250ms, source_event_id = E1)
    GW->>BE: POST /api/v1/gateway/events (E1)
    BE->>DB: Persist E1 + Create ACTIVE_FIRE + Enqueue Push Wave #1
    BE-->>GW: 202 Accepted (DISPATCHED)

    GW->>BE: Network retry with same source_event_id = E1
    BE->>DB: ON CONFLICT (gateway_id, source_event_id) DO NOTHING
    BE-->>GW: 202 Accepted (DEDUP_SUPPRESSED - Tier 1)

    FACP->>GW: Repeated FIRE_ALARM #2 within 15s (< 30s, source_event_id = E2)
    GW->>BE: POST /api/v1/gateway/events (E2)
    BE->>DB: Persist raw E2, detect active dedup_key within 30s window
    BE-->>GW: 202 Accepted (DEDUP_SUPPRESSED - Tier 2, No Push Wave #2)

    Note over GW,OPS: Scenario B - Stale Replay (> 300s) after Long Network Outage
    GW->>GW: Offline 7 minutes; queued FIRE_ALARM (E3, occurred_at = now - 420s) & later RESET
    GW->>BE: Network restored -> Replay POST /api/v1/gateway/events (E3, is_replayed = true)
    GW->>BE: Heartbeat reports CH1_FIRE_ALARM = INACTIVE (already reset)
    BE->>DB: Persist raw E3; evaluate age = 420s > 300s AND current channel = INACTIVE
    BE->>DB: Mark normalized event = STALE_ARCHIVED (Do NOT dispatch resident push)
    BE->>OPS: Write Audit Log + Send Historical Alert to BUILDING_ADMIN / OPERATOR
    BE-->>GW: 202 Accepted (STALE_ARCHIVED)
```

---

## 4. Mobile Login, Device Registration & Readiness Telemetry

Minh họa vòng đời thiết bị di động từ lúc đăng nhập, đăng ký push token APNs/FCM, gửi trạng thái sẵn sàng thiết bị (`Readiness Telemetry`) cho đến tự kiểm tra (`Self-Test`).

```mermaid
sequenceDiagram
    autonumber
    participant USER as End User / Mobile App
    participant BE as Backend Auth & Device API
    participant DB as PostgreSQL 16
    participant SQS as SQS APNs / FCM Queue
    participant PUSH as APNs / FCM Provider

    USER->>BE: POST /api/v1/mobile/auth/login (credentials)
    BE->>DB: Verify user, role (END_USER), assigned building_ids
    BE-->>USER: 200 OK (access_token, refresh_token, user profile)

    USER->>USER: Request OS Notification & Time-Sensitive permissions, obtain Push Token
    USER->>BE: PUT /api/v1/mobile/devices/register (device_id, platform, push_token)
    BE->>DB: Upsert user_devices (token_status = ACTIVE)
    BE-->>USER: 200 OK (device registered)

    USER->>BE: POST /api/v1/mobile/devices/{deviceId}/readiness (permissions, battery_exempt, sound)
    BE->>DB: Update device readiness snapshot (visible on Admin Portal)
    BE-->>USER: 200 OK

    opt User initiates Self-Test (rate-limited)
        USER->>BE: POST /api/v1/mobile/devices/{deviceId}/self-test
        BE->>DB: Check rate limit + Create personal TEST_DRILL delivery
        BE->>SQS: Enqueue single test push job
        SQS->>PUSH: Dispatch TEST_DRILL push to device
        PUSH->>USER: Display "[THỬ NGHIỆM] Thiết bị sẵn sàng nhận cảnh báo"
        BE-->>USER: 202 Accepted
    end
```

---

## 5. Admin Drill Mode & Gateway Instant Kill-Switch (`MFA Required`)

Minh họa 2 thao tác quản trị an toàn trọng yếu yêu cầu **MFA bắt buộc**: (A) Bật chế độ Bảo trì/Diễn tập (TTL mặc định `2h`, tối đa `4h`) để chặn báo cháy giả khi bảo trì PCCC, và (B) Kích hoạt **Instant Kill-Switch (`< 5s`)** cô lập ngay một Gateway bị xâm nhập hoặc lỗi phát tín hiệu sai.

```mermaid
sequenceDiagram
    autonumber
    participant ADM as Building Admin (Admin Portal)
    participant BE as Backend Admin & Ingestion
    participant DB as PostgreSQL 16 & Cache
    participant GW as Edge Gateway
    participant AUD as Append-Only Audit Log

    Note over ADM,AUD: Flow A - Enable Maintenance / Drill Mode (TTL 2h, max 4h)
    ADM->>BE: POST /api/v1/admin/buildings/bldg-01/maintenance-mode (X-MFA-Token, ttl=120m)
    BE->>BE: Verify RBAC (BUILDING_ADMIN) + ABAC (bldg-01) + Valid MFA + ttl <= 240m
    BE->>DB: Insert building_maintenance_windows (expires_at = now + 2h)
    BE->>AUD: Log MAINTENANCE_MODE_ENABLED (actor, reason, expires_at)
    BE-->>ADM: 200 OK (active until expires_at)

    GW->>BE: POST /api/v1/gateway/events (FIRE_ALARM during walk-test)
    BE->>DB: Detect active maintenance window -> Convert to TEST_DRILL
    BE-->>GW: 202 Accepted (MAINTENANCE_CONVERTED_TO_DRILL, resident push suppressed)

    Note over ADM,AUD: Flow B - Gateway Instant Kill-Switch (< 5s effective)
    ADM->>BE: POST /api/v1/admin/gateways/gw-bldg01-main-01/kill-switch (X-MFA-Token, reason)
    BE->>BE: Verify RBAC + Valid MFA
    BE->>DB: Update gateways.status = REVOKED + Invalidate Gateway Auth Cache immediately
    BE->>AUD: Log GATEWAY_KILL_SWITCH_ACTIVATED (actor, gateway_id, reason)
    BE-->>ADM: 200 OK (status = REVOKED, effective_within_seconds = 5)

    Note over GW,BE: 3 seconds later - Compromised/Faulty Gateway attempts to send event
    GW->>BE: POST /api/v1/gateway/events (mTLS)
    BE->>DB: Check gateway status -> REVOKED
    BE->>AUD: Log REJECTED_REVOKED_GATEWAY_ATTEMPT
    BE-->>GW: 403 Forbidden (GATEWAY_REVOKED)
```
