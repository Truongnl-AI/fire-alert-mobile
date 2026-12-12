# DATABASE DESIGN & ERD – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-004` (`FAM-DES-DB`)  
**Giai đoạn:** Phase 1 – Detailed Design  
**Ngày tạo:** 2026-12-11  
**Phụ trách:** Database Engineer (`UADF-DB-001`)  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1)  
**Tham chiếu chuẩn hóa:** `TDR-001`..`TDR-009`, `FAM-DES-002` (`SYSTEM_ARCHITECTURE_DESIGN.md`), `FAM-DES-003` (`BASIC_DESIGN.md`)

---

## 0. Đường cơ sở Bắt buộc (Canonical Baseline)

- **Database Engine (`CONFIRMED` cho Phase 1):** **PostgreSQL 16** trên AWS RDS (`ap-southeast-1`). Thiết kế tương thích 100% giữa môi trường **Trial (Single-AZ)** và **Production (Multi-AZ + RDS Proxy + Read Replica)**.
- **Độ chi tiết MVP (`CONFIRMED` – `TDR-001`):** Tích hợp Dry Contact mức **toàn tòa nhà (Building-level)**; các cột `floor_id` và `zone_id` được thiết kế sẵn ở trạng thái `NULLABLE` để mở rộng không phá vỡ schema (non-breaking) cho Phase 2 (Serial RX-only / BMS Read-Only).
- **Quy ước định danh & thời gian:**
  - Khóa chính ưu tiên `UUID` (`gen_random_uuid()` hoặc UUIDv7 sinh từ tầng ứng dụng để tối ưu B-Tree locality).
  - Mọi cột thời gian dùng `TIMESTAMPTZ` lưu chuẩn **UTC**.
  - Mọi bảng dữ liệu chủ dùng **Soft Delete (`deleted_at TIMESTAMPTZ NULL`)**; toàn bộ khóa ngoại từ bảng lịch sử/sự kiện/kiểm toán dùng **`ON DELETE RESTRICT`** để bảo vệ toàn vẹn bằng chứng pháp lý.

### 0.1 Canonical PostgreSQL ENUM Types

```sql
-- 1. Canonical Event Taxonomy (9 giá trị chuẩn)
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

-- 2. Canonical 4-Stage Delivery Status + Trạng thái lỗi/hết hạn
CREATE TYPE delivery_status_enum AS ENUM (
    'SUBMITTED_BY_BACKEND',
    'ACCEPTED_BY_PUSH_PROVIDER',
    'DELIVERED_TO_DEVICE_APP',
    'ACKNOWLEDGED_BY_USER',
    'FAILED_RETRYABLE',
    'FAILED_PERMANENT',
    'EXPIRED_TTL'
);

-- 3. Canonical RBAC Roles (4 vai trò chuẩn)
CREATE TYPE user_role_enum AS ENUM (
    'SUPER_ADMIN',
    'BUILDING_ADMIN',
    'OPERATOR',
    'END_USER'
);

-- 4. Các ENUM hỗ trợ vận hành
CREATE TYPE notification_tier_enum AS ENUM ('TIER_1_OPERATIONS', 'TIER_2_RESIDENT');
CREATE TYPE device_platform_enum AS ENUM ('IOS', 'ANDROID');
CREATE TYPE push_channel_enum AS ENUM ('APNS', 'FCM', 'SMS_FALLBACK', 'VOICE_FALLBACK');
CREATE TYPE gateway_status_enum AS ENUM ('PROVISIONING', 'ONLINE', 'OFFLINE', 'REVOKED_KILL_SWITCH', 'MAINTENANCE');
CREATE TYPE incident_status_enum AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'CLEARED', 'SUPPRESSED_MAINTENANCE', 'DRILL_COMPLETED');
CREATE TYPE outbox_status_enum AS ENUM ('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED_DLQ');
```

---

## 1. Sơ đồ Thực thể Quan hệ (Mermaid `erDiagram`)

```mermaid
erDiagram
    buildings ||--o{ floors : "has"
    buildings ||--o{ zones : "contains"
    floors ||--o{ zones : "contains"
    buildings ||--o{ gateways : "hosts"
    gateways ||--o{ gateway_channel_mappings : "maps_channels"
    buildings ||--o{ gateway_channel_mappings : "scopes"
    floors ||--o{ gateway_channel_mappings : "optional_floor"
    zones ||--o{ gateway_channel_mappings : "optional_zone"

    buildings ||--o{ user_building_assignments : "assigns"
    floors ||--o{ user_building_assignments : "optional_floor"
    zones ||--o{ user_building_assignments : "optional_zone"
    users ||--o{ user_building_assignments : "subscribed_to"
    users ||--o{ mobile_devices : "owns"

    gateways ||--o{ raw_integration_events : "emits"
    buildings ||--o{ raw_integration_events : "belongs_to"
    buildings ||--o{ alarm_incidents : "experiences"
    floors ||--o{ alarm_incidents : "optional_floor"
    zones ||--o{ alarm_incidents : "optional_zone"

    alarm_incidents ||--o{ normalized_alarm_events : "aggregates"
    raw_integration_events ||--o| normalized_alarm_events : "normalized_to"
    gateways ||--o{ normalized_alarm_events : "sourced_from"

    normalized_alarm_events ||--o{ outbox_events : "enqueues"
    normalized_alarm_events ||--o{ notification_dispatch_batches : "triggers"
    alarm_incidents ||--o{ notification_dispatch_batches : "tracks"
    notification_dispatch_batches ||--o{ delivery_records : "fans_out"
    mobile_devices ||--o{ delivery_records : "receives"
    users ||--o{ delivery_records : "targeted_user"

    users ||--o{ audit_logs : "performs"
    buildings ||--o{ audit_logs : "scoped_building"
```

---

## 2. Định nghĩa Chi tiết Các Bảng (Detailed Table Definitions)

### 2.1 Nhóm Dữ liệu Chủ & Cấu trúc Tòa nhà (Master & Topology)

#### 1. `buildings`
Quản lý danh mục tòa nhà, cấu hình ngưỡng vận hành và trạng thái chế độ bảo trì (Maintenance Mode).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `building_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh tòa nhà |
| `building_code` | `VARCHAR(32)` | `NOT NULL`, `UNIQUE` (partial `WHERE deleted_at IS NULL`) | Mã tòa nhà duy nhất (vd: `BLD-HCM-01`) |
| `name` | `VARCHAR(200)` | `NOT NULL` | Tên tòa nhà |
| `address` | `TEXT` | `NOT NULL` | Địa chỉ vật lý |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Asia/Ho_Chi_Minh'` | Múi giờ hiển thị |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'ACTIVE'`, `CHECK (status IN ('ACTIVE','INACTIVE','DECOMMISSIONED'))` | Trạng thái hoạt động |
| `heartbeat_timeout_sec` | `INTEGER` | `NOT NULL DEFAULT 90`, `CHECK (heartbeat_timeout_sec BETWEEN 30 AND 600)` | Ngưỡng phát hiện Gateway Offline (`TDR-007`) |
| `stale_event_window_sec` | `INTEGER` | `NOT NULL DEFAULT 300`, `CHECK (stale_event_window_sec BETWEEN 60 AND 1800)` | Cửa sổ chống cảnh báo trễ khi replay (`TDR-007`) |
| `dedup_window_sec` | `INTEGER` | `NOT NULL DEFAULT 30`, `CHECK (dedup_window_sec BETWEEN 5 AND 300)` | Cửa sổ gom nhiễu tiếp điểm Dry Contact |
| `maintenance_mode_enabled` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Bật/tắt chế độ bảo trì (chặn push cư dân) |
| `maintenance_mode_until` | `TIMESTAMPTZ` | `NULL`, `CHECK (NOT maintenance_mode_enabled OR maintenance_mode_until IS NOT NULL)` | Thời điểm tự động tắt Maintenance Mode (mặc định +2h) |
| `maintenance_mode_reason` | `TEXT` | `NULL` | Lý do bật bảo trì |
| `maintenance_enabled_by` | `UUID` | `NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Người bật chế độ bảo trì |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |

#### 2. `floors` *(Sẵn sàng cho Phase 2)*
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `floor_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh tầng |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà sở hữu |
| `floor_code` | `VARCHAR(32)` | `NOT NULL` | Mã tầng (vd: `B1`, `F01`, `RF`) |
| `floor_number` | `SMALLINT` | `NOT NULL` | Số thứ tự tầng để sắp xếp |
| `name` | `VARCHAR(120)` | `NOT NULL` | Tên hiển thị |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |
- **Constraint:** `UNIQUE (building_id, floor_code) WHERE deleted_at IS NULL`.

#### 3. `zones` *(Sẵn sàng cho Phase 2)*
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `zone_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh vùng báo cháy |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà sở hữu |
| `floor_id` | `UUID` | `NULL`, `FK -> floors(floor_id) ON DELETE RESTRICT` | Tầng tương ứng (nullable) |
| `zone_code` | `VARCHAR(64)` | `NOT NULL` | Mã vùng nội bộ |
| `facp_loop_code` | `VARCHAR(32)` | `NULL` | Mã loop trên tủ FACP (Phase 2) |
| `facp_zone_code` | `VARCHAR(32)` | `NULL` | Mã zone trên tủ FACP (Phase 2) |
| `name` | `VARCHAR(160)` | `NOT NULL` | Tên vùng hiển thị cho người dùng |
| `zone_type` | `VARCHAR(32)` | `NOT NULL DEFAULT 'GENERAL'`, `CHECK (zone_type IN ('GENERAL','LOBBY','PARKING','TECHNICAL','RESIDENTIAL','STAIRWELL'))` | Phân loại khu vực |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |
- **Constraint:** `UNIQUE (building_id, zone_code) WHERE deleted_at IS NULL`.

#### 4. `gateways`
Quản lý thiết bị Edge Gateway gắn 1-1 với chứng chỉ `mTLS` và `building_id` (`TDR-008`), đồng thời lưu trạng thái heartbeat mới nhất để tránh phình bảng lịch sử.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `gateway_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh gateway |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Khóa cứng `gateway_id ↔ building_id` |
| `gateway_code` | `VARCHAR(64)` | `NOT NULL`, `UNIQUE (WHERE deleted_at IS NULL)` | Mã quản lý gateway |
| `hardware_serial` | `VARCHAR(128)` | `NOT NULL`, `UNIQUE (WHERE deleted_at IS NULL)` | Số serial phần cứng / Simulator ID |
| `cert_fingerprint_sha256` | `CHAR(64)` | `NOT NULL`, `UNIQUE (WHERE deleted_at IS NULL)` | SHA-256 fingerprint của X.509 client cert (`mTLS`) |
| `payload_signing_pub_key` | `TEXT` | `NULL` | Public key ECDSA xác thực chữ ký payload (không lưu secret plaintext) |
| `status` | `gateway_status_enum` | `NOT NULL DEFAULT 'PROVISIONING'` | `PROVISIONING`, `ONLINE`, `OFFLINE`, `REVOKED_KILL_SWITCH`, `MAINTENANCE` |
| `firmware_version` | `VARCHAR(32)` | `NULL` | Phiên bản agent/firmware |
| `last_heartbeat_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm nhận `SYSTEM_HEARTBEAT` gần nhất (UTC) |
| `last_sequence_no` | `BIGINT` | `NOT NULL DEFAULT 0`, `CHECK (last_sequence_no >= 0)` | Bộ đếm sequence đơn điệu gần nhất |
| `last_heartbeat_metrics` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Thông số sức khỏe gần nhất (UPS, 4G RSSI, buffer depth, tamper) |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm kích hoạt Instant Kill-Switch (`< 5s`) |
| `revoked_reason` | `TEXT` | `NULL` | Lý do thu hồi |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |

#### 5. `gateway_channel_mappings`
Ánh xạ kênh đầu vào vật lý (Dry Contact DI01/DI02/DI03 ở MVP hoặc Loop/Zone ở Phase 2) sang Canonical `event_type_enum` và tên hiển thị dễ hiểu.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `mapping_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh bản ghi ánh xạ |
| `gateway_id` | `UUID` | `NOT NULL`, `FK -> gateways(gateway_id) ON DELETE RESTRICT` | Gateway nguồn |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà đích |
| `floor_id` | `UUID` | `NULL`, `FK -> floors(floor_id) ON DELETE RESTRICT` | Tầng (NULL ở MVP Dry Contact) |
| `zone_id` | `UUID` | `NULL`, `FK -> zones(zone_id) ON DELETE RESTRICT` | Zone (NULL ở MVP Dry Contact) |
| `source_channel_code` | `VARCHAR(64)` | `NOT NULL` | Mã kênh/địa chỉ đầu vào (vd: `DI_01_FIRE`, `DI_02_FAULT`, `DI_03_SUPV`) |
| `signal_polarity` | `VARCHAR(8)` | `NOT NULL DEFAULT 'NO'`, `CHECK (signal_polarity IN ('NO','NC','NA'))` | Tiếp điểm Thường Mở (`NO`) / Thường Đóng (`NC`) / Không áp dụng (`NA`) |
| `mapped_event_type` | `event_type_enum` | `NOT NULL` | Loại sự kiện chuẩn hóa đích |
| `display_label` | `VARCHAR(160)` | `NOT NULL` | Nhãn tiếng Việt hiển thị trên App/Portal |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Bật/tắt ánh xạ |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |
- **Constraint:** `UNIQUE (gateway_id, source_channel_code) WHERE deleted_at IS NULL`.

---

### 2.2 Nhóm Người dùng, Phân quyền & Thiết bị Di động (Identity & Targeting)

#### 6. `users`
Áp dụng nguyên tắc **PII Minimization**; chỉ lưu định danh cần thiết, tách khỏi bảng lịch sử bằng `user_id` vô danh.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `user_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh người dùng |
| `email` | `CITEXT` | `NOT NULL`, `UNIQUE (WHERE deleted_at IS NULL)` | Email đăng nhập (case-insensitive) |
| `phone_e164` | `VARCHAR(20)` | `NULL`, `CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$')` | Số điện thoại chuẩn E.164 (sẵn sàng cho SMS/Voice fallback) |
| `full_name` | `VARCHAR(160)` | `NOT NULL` | Họ tên hiển thị |
| `password_hash` | `TEXT` | `NOT NULL` | Băm mật khẩu (`Argon2id` hoặc `bcrypt`) |
| `role` | `user_role_enum` | `NOT NULL` | `SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`, `END_USER` |
| `mfa_enabled` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Bắt buộc `TRUE` trước khi cấp quyền thao tác cho Admin/Operator |
| `mfa_secret_enc` | `BYTEA` | `NULL` | TOTP secret đã mã hóa bằng AWS KMS envelope encryption |
| `account_status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ACTIVE'`, `CHECK (account_status IN ('ACTIVE','LOCKED','DISABLED'))` | Trạng thái tài khoản |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` | Lần đăng nhập gần nhất |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete (khi xóa PII, ẩn danh `email`/`phone_e164`/`full_name`) |

#### 7. `user_building_assignments`
Liên kết ABAC/RBAC cô lập theo `building_id` và phân tầng ưu tiên nhận cảnh báo (Tier 1 vs Tier 2).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `assignment_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh phân công/đăng ký |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Người dùng |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà được gán |
| `floor_id` | `UUID` | `NULL`, `FK -> floors(floor_id) ON DELETE RESTRICT` | Phạm vi tầng (NULL = toàn tòa nhà ở MVP) |
| `zone_id` | `UUID` | `NULL`, `FK -> zones(zone_id) ON DELETE RESTRICT` | Phạm vi zone (NULL = toàn tòa nhà ở MVP) |
| `notification_tier` | `notification_tier_enum` | `NOT NULL` | `TIER_1_OPERATIONS` (Admin/Operator) hoặc `TIER_2_RESIDENT` (`END_USER`) |
| `receive_fault_alerts` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Có nhận `FAULT_TROUBLE`/`SUPERVISORY` (mặc định `TRUE` cho Tier 1) |
| `receive_drill_alerts` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Có nhận `TEST_DRILL` |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Trạng thái hiệu lực |
| `assigned_by` | `UUID` | `NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Quản trị viên thực hiện gán |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |
- **Constraint:** `UNIQUE NULLS NOT DISTINCT (user_id, building_id, floor_id, zone_id) WHERE deleted_at IS NULL` *(tính năng native của PostgreSQL 15+ giúp ngăn trùng lặp bản ghi có `floor_id/zone_id IS NULL`)*.

#### 8. `mobile_devices`
Lưu Push Token và Device Readiness Telemetry (`BASIC_DESIGN.md`).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `device_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh thiết bị |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Chủ sở hữu thiết bị |
| `platform` | `device_platform_enum` | `NOT NULL` | `IOS` hoặc `ANDROID` |
| `device_installation_id` | `VARCHAR(128)` | `NOT NULL` | ID cài đặt app (device binding với JWT) |
| `push_token` | `TEXT` | `NOT NULL` | APNs device token hoặc FCM registration token |
| `token_status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'ACTIVE'`, `CHECK (token_status IN ('ACTIVE','INVALID','REVOKED','EXPIRED'))` | Vòng đời token (tự động cập nhật `INVALID` khi APNs/FCM trả lỗi permanent) |
| `app_version` | `VARCHAR(32)` | `NULL` | Phiên bản ứng dụng |
| `os_version` | `VARCHAR(32)` | `NULL` | Phiên bản iOS/Android |
| `push_permission_granted` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Telemetry: quyền thông báo |
| `critical_alert_capable` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Telemetry: hỗ trợ Apple Critical Alerts / DND bypass |
| `battery_opt_exempt` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Telemetry: đã tắt tối ưu pin Android |
| `last_readiness_check_at` | `TIMESTAMPTZ` | `NULL` | Lần kiểm tra readiness gần nhất |
| `last_seen_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Lần hoạt động gần nhất |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |
- **Constraint:** `UNIQUE (platform, push_token) WHERE token_status = 'ACTIVE' AND deleted_at IS NULL`.

---

### 2.3 Nhóm Sự kiện Báo cháy, Outbox & Giao nhận Thông báo

#### 9. `raw_integration_events` *(Append-Only, Partitioned theo tháng trên `server_received_at`)*
Lưu nguyên bản mọi sự kiện từ Gateway làm bằng chứng kiểm toán và phục vụ replay.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `raw_event_id` | `UUID` | `NOT NULL DEFAULT gen_random_uuid()` | Định danh bản ghi thô |
| `server_received_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | **Partition Key** – mốc giờ chuẩn UTC tại DB server |
| `gateway_id` | `UUID` | `NOT NULL`, `FK -> gateways(gateway_id) ON DELETE RESTRICT` | Gateway gửi |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà gắn với Gateway |
| `source_event_id` | `VARCHAR(128)` | `NULL` | ID sự kiện từ Gateway/FACP (nếu có) |
| `gateway_sequence_no` | `BIGINT` | `NULL`, `CHECK (gateway_sequence_no IS NULL OR gateway_sequence_no >= 0)` | Số thứ tự tăng đơn điệu của Gateway |
| `nonce` | `VARCHAR(64)` | `NULL` | Nonce chống replay attack |
| `correlation_id` | `UUID` | `NOT NULL` | Mã truy vết xuyên suốt E2E (`TDR-006`) |
| `facp_occurred_at` | `TIMESTAMPTZ` | `NULL` | Mốc giờ từ tủ FACP (UTC, nullable ở MVP Dry Contact) |
| `gateway_observed_at` | `TIMESTAMPTZ` | `NOT NULL` | Mốc giờ Gateway ghi nhận tín hiệu (UTC) |
| `raw_payload` | `JSONB` | `NOT NULL` | Toàn bộ payload gốc từ Gateway |
| `signature_verified` | `BOOLEAN` | `NOT NULL` | Kết quả xác thực chữ ký payload + mTLS |
| `ingestion_outcome` | `VARCHAR(32)` | `NOT NULL`, `CHECK (ingestion_outcome IN ('ACCEPTED','DUPLICATE_IGNORED','STALE_REPLAY','SUPPRESSED_MAINTENANCE','REJECTED_KILL_SWITCH','UNKNOWN_MAPPED'))` | Kết quả phân loại tại tầng Ingestion |
- **Primary Key:** `PRIMARY KEY (raw_event_id, server_received_at)`.

#### 10. `alarm_incidents`
Quản lý trạng thái vòng đời sự cố tại tòa nhà (`ACTIVE` → `ACKNOWLEDGED` → `CLEARED`), dùng **Optimistic Locking (`version`)** để chống xung đột cập nhật đồng thời và đảo thứ tự sự kiện.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `incident_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh sự cố |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà xảy ra sự cố |
| `floor_id` | `UUID` | `NULL`, `FK -> floors(floor_id) ON DELETE RESTRICT` | Tầng (NULL ở MVP) |
| `zone_id` | `UUID` | `NULL`, `FK -> zones(zone_id) ON DELETE RESTRICT` | Zone (NULL ở MVP) |
| `primary_event_type` | `event_type_enum` | `NOT NULL` | Loại sự kiện mở sự cố (`FIRE_ALARM`, `FAULT_TROUBLE`, `TEST_DRILL`, ...) |
| `status` | `incident_status_enum` | `NOT NULL DEFAULT 'ACTIVE'` | Trạng thái vòng đời sự cố |
| `severity` | `VARCHAR(16)` | `NOT NULL`, `CHECK (severity IN ('CRITICAL','HIGH','MEDIUM','LOW','INFO'))` | Mức độ nghiêm trọng |
| `opened_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm mở sự cố |
| `acknowledged_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm Operator/Admin xác nhận đầu tiên |
| `acknowledged_by` | `UUID` | `NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Người xác nhận sự cố |
| `cleared_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm khôi phục / `ALL_CLEAR` |
| `cleared_by` | `UUID` | `NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Người đóng thủ công (NULL nếu do tín hiệu FACP) |
| `last_event_observed_at` | `TIMESTAMPTZ` | `NOT NULL` | Mốc `gateway_observed_at` mới nhất đã áp dụng |
| `last_gateway_sequence_no` | `BIGINT` | `NULL` | Sequence mới nhất đã áp dụng cho sự cố |
| `version` | `INTEGER` | `NOT NULL DEFAULT 1`, `CHECK (version >= 1)` | **Optimistic Locking** chống race condition |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Dấu thời gian |

#### 11. `normalized_alarm_events` *(Append-Only)*
Sự kiện đã chuẩn hóa theo Canonical Taxonomy, đóng vai trò điểm thực thi **Idempotency toàn cục** (không bị giới hạn khóa phân vùng như `raw_integration_events`).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `alarm_event_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh sự kiện chuẩn hóa |
| `incident_id` | `UUID` | `NULL`, `FK -> alarm_incidents(incident_id) ON DELETE RESTRICT` | Sự cố liên kết (NULL với `SYSTEM_HEARTBEAT`) |
| `raw_event_id` | `UUID` | `NOT NULL` | Tham chiếu bản ghi thô |
| `raw_event_received_at` | `TIMESTAMPTZ` | `NOT NULL` | Tham chiếu partition key của `raw_integration_events` (`FK (raw_event_id, raw_event_received_at) -> raw_integration_events(raw_event_id, server_received_at) ON DELETE RESTRICT`) |
| `gateway_id` | `UUID` | `NOT NULL`, `FK -> gateways(gateway_id) ON DELETE RESTRICT` | Gateway nguồn |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà |
| `floor_id` | `UUID` | `NULL`, `FK -> floors(floor_id) ON DELETE RESTRICT` | Tầng (nullable) |
| `zone_id` | `UUID` | `NULL`, `FK -> zones(zone_id) ON DELETE RESTRICT` | Zone (nullable) |
| `source_event_id` | `VARCHAR(128)` | `NULL` | Sao chép từ bản ghi thô để thực thi `UNIQUE (gateway_id, source_event_id)` |
| `dedup_key` | `CHAR(64)` | `NULL` | SHA-256 fallback key theo time-window khi thiếu `source_event_id` |
| `event_type` | `event_type_enum` | `NOT NULL` | 1 trong 9 giá trị Canonical Event Taxonomy |
| `severity` | `VARCHAR(16)` | `NOT NULL`, `CHECK (severity IN ('CRITICAL','HIGH','MEDIUM','LOW','INFO'))` | Mức độ nghiêm trọng |
| `correlation_id` | `UUID` | `NOT NULL` | Mã truy vết E2E |
| `is_stale_replay` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` nếu `server_received_at - gateway_observed_at > stale_event_window_sec` |
| `is_maintenance_suppressed` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` nếu tòa nhà đang bật Maintenance Mode |
| `facp_occurred_at` | `TIMESTAMPTZ` | `NULL` | Mốc giờ tủ FACP (UTC) |
| `gateway_observed_at` | `TIMESTAMPTZ` | `NOT NULL` | Mốc giờ Gateway (UTC) |
| `server_received_at` | `TIMESTAMPTZ` | `NOT NULL` | Mốc giờ DB server (UTC) |
| `normalized_payload` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Thông tin chuẩn hóa (nhãn kênh, tên tòa nhà/zone) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm ghi |

#### 12. `outbox_events` *(Transactional Outbox)*
Ghi trong **cùng 1 ACID transaction** với `raw_integration_events` và `normalized_alarm_events`.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `outbox_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh outbox event |
| `aggregate_type` | `VARCHAR(48)` | `NOT NULL` | Ví dụ: `ALARM_EVENT`, `GATEWAY_OFFLINE`, `DRILL_TRIGGER` |
| `aggregate_id` | `UUID` | `NOT NULL` | Tham chiếu `alarm_event_id` hoặc `gateway_id` |
| `event_type` | `event_type_enum` | `NOT NULL` | Loại sự kiện định tuyến |
| `correlation_id` | `UUID` | `NOT NULL` | Mã truy vết E2E |
| `payload` | `JSONB` | `NOT NULL` | Dữ liệu đủ để Outbox Relay tạo batch & đẩy SQS |
| `status` | `outbox_status_enum` | `NOT NULL DEFAULT 'PENDING'` | `PENDING`, `PROCESSING`, `PUBLISHED`, `FAILED_DLQ` |
| `retry_count` | `SMALLINT` | `NOT NULL DEFAULT 0`, `CHECK (retry_count >= 0)` | Số lần thử đẩy SQS |
| `next_attempt_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm thử lại kế tiếp (exponential backoff) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo |
| `published_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm đẩy SQS thành công |

#### 13. `notification_dispatch_batches`
Đại diện cho 1 đợt fan-out thông báo theo từng tầng ưu tiên (`TIER_1_OPERATIONS` phát trước, `TIER_2_RESIDENT` phát nối tiếp).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `batch_id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Định danh đợt gửi |
| `alarm_event_id` | `UUID` | `NOT NULL`, `FK -> normalized_alarm_events(alarm_event_id) ON DELETE RESTRICT` | Sự kiện kích hoạt |
| `incident_id` | `UUID` | `NULL`, `FK -> alarm_incidents(incident_id) ON DELETE RESTRICT` | Sự cố liên kết |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Tòa nhà đích |
| `correlation_id` | `UUID` | `NOT NULL` | Mã truy vết E2E |
| `notification_tier` | `notification_tier_enum` | `NOT NULL` | `TIER_1_OPERATIONS` hoặc `TIER_2_RESIDENT` |
| `target_device_count` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (target_device_count >= 0)` | Tổng số thiết bị mục tiêu |
| `dispatch_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'CREATED'`, `CHECK (dispatch_status IN ('CREATED','DISPATCHING','COMPLETED','PARTIAL_FAILURE','CANCELLED_STALE'))` | Trạng thái tổng thể đợt gửi |
| `ttl_expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm hết hạn đẩy push (`created_at + 300s` theo `TDR-007`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm tạo đợt gửi (dùng đồng bộ partition cho `delivery_records`) |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm hoàn tất gửi tới provider |
- **Constraint:** `UNIQUE (alarm_event_id, notification_tier)` để ngăn tạo trùng batch khi Outbox Relay retry.

#### 14. `delivery_records` *(Partitioned theo tháng trên `batch_created_at`)*
Theo dõi **chính xác 4 trạng thái độc lập** (`TDR-006`) cho từng thiết bị nhận cảnh báo.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `delivery_id` | `UUID` | `NOT NULL DEFAULT gen_random_uuid()` | Định danh bản ghi giao nhận |
| `batch_created_at` | `TIMESTAMPTZ` | `NOT NULL` | **Partition Key** – lấy bằng `notification_dispatch_batches.created_at` để mọi record của 1 batch nằm cùng 1 partition |
| `batch_id` | `UUID` | `NOT NULL`, `FK -> notification_dispatch_batches(batch_id) ON DELETE RESTRICT` | Đợt gửi |
| `alarm_event_id` | `UUID` | `NOT NULL` | Truy vấn nhanh theo sự kiện |
| `building_id` | `UUID` | `NOT NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Cô lập truy vấn báo cáo theo tòa nhà |
| `device_id` | `UUID` | `NOT NULL`, `FK -> mobile_devices(device_id) ON DELETE RESTRICT` | Thiết bị đích |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Người dùng đích |
| `channel` | `push_channel_enum` | `NOT NULL` | `APNS`, `FCM`, `SMS_FALLBACK`, `VOICE_FALLBACK` |
| `delivery_status` | `delivery_status_enum` | `NOT NULL DEFAULT 'SUBMITTED_BY_BACKEND'` | 4 trạng thái chuẩn + 3 trạng thái lỗi/TTL |
| `provider_message_id` | `VARCHAR(160)` | `NULL` | `apns-id` hoặc FCM `projects/.../messages/...` |
| `attempt_count` | `SMALLINT` | `NOT NULL DEFAULT 0`, `CHECK (attempt_count >= 0)` | Số lần worker gửi tới provider |
| `last_error_code` | `VARCHAR(64)` | `NULL` | Mã lỗi chuẩn (vd: `Unregistered`, `BadDeviceToken`, `429`) |
| `last_error_message` | `TEXT` | `NULL` | Chi tiết lỗi gần nhất |
| `submitted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Mốc Giai đoạn 1 (`SUBMITTED_BY_BACKEND`) |
| `provider_accepted_at` | `TIMESTAMPTZ` | `NULL` | Mốc Giai đoạn 2 (`ACCEPTED_BY_PUSH_PROVIDER`) |
| `device_delivered_at` | `TIMESTAMPTZ` | `NULL` | Mốc Giai đoạn 3 (`DELIVERED_TO_DEVICE_APP`) |
| `user_acked_at` | `TIMESTAMPTZ` | `NULL` | Mốc Giai đoạn 4 (`ACKNOWLEDGED_BY_USER`) |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Thời điểm cập nhật trạng thái gần nhất |
- **Primary Key:** `PRIMARY KEY (delivery_id, batch_created_at)`.
- **Lưu ý toàn vẹn trạng thái:** Không cho phép lùi trạng thái (ví dụ: không ghi đè `ACKNOWLEDGED_BY_USER` ngược về `DELIVERED_TO_DEVICE_APP` hoặc `ACCEPTED_BY_PUSH_PROVIDER`) — thực thi qua `UPDATE ... WHERE` có điều kiện thứ tự trạng thái hoặc trigger chuyển trạng thái đơn điệu.

---

### 2.4 Nhóm Kiểm toán Bất biến (Immutable Audit)

#### 15. `audit_logs` *(Immutable Append-Only, Partitioned theo tháng trên `created_at`)*
Ghi nhận toàn bộ thay đổi cấu hình, bật/tắt Maintenance Mode, kích hoạt Drill, thu hồi Gateway Kill-Switch, thay đổi phân quyền RBAC/ABAC.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
|---|---|---|---|
| `audit_id` | `UUID` | `NOT NULL DEFAULT gen_random_uuid()` | Định danh bản ghi kiểm toán |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | **Partition Key** (UTC) |
| `actor_user_id` | `UUID` | `NULL`, `FK -> users(user_id) ON DELETE RESTRICT` | Người thao tác (NULL nếu là system job tự tắt Maintenance TTL) |
| `actor_role` | `VARCHAR(32)` | `NOT NULL` | Snapshot vai trò tại thời điểm thao tác (`SUPER_ADMIN`, `SYSTEM`, ...) |
| `building_id` | `UUID` | `NULL`, `FK -> buildings(building_id) ON DELETE RESTRICT` | Phạm vi tòa nhà bị tác động |
| `action` | `VARCHAR(64)` | `NOT NULL` | Mã hành động (vd: `GATEWAY_KILL_SWITCH`, `MAINTENANCE_ENABLE`, `DRILL_TRIGGER`, `ROLE_UPDATE`) |
| `resource_type` | `VARCHAR(48)` | `NOT NULL` | Loại tài nguyên (`GATEWAY`, `BUILDING`, `USER`, `CHANNEL_MAPPING`, ...) |
| `resource_id` | `UUID` | `NULL` | ID tài nguyên bị tác động |
| `correlation_id` | `UUID` | `NULL` | Liên kết request/sự kiện |
| `before_state` | `JSONB` | `NULL` | Ảnh chụp trạng thái trước thay đổi (đã lọc bỏ secret/password) |
| `after_state` | `JSONB` | `NULL` | Ảnh chụp trạng thái sau thay đổi |
| `ip_address` | `INET` | `NULL` | Địa chỉ IP nguồn |
| `user_agent` | `TEXT` | `NULL` | Trình duyệt / Client Agent |
| `mfa_verified` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Xác nhận phiên thao tác đã qua TOTP MFA |
| `record_hash` | `CHAR(64)` | `NOT NULL` | SHA-256 tamper-evident hash của nội dung bản ghi |
- **Primary Key:** `PRIMARY KEY (audit_id, created_at)`.

---

## 3. Ràng buộc Idempotency, Chống Trùng lặp, 3 Mốc Thời gian & Optimistic Locking

### 3.1 Idempotency & Deduplication 2 Tầng (`TDR-004`)

> **Lưu ý kỹ thuật PostgreSQL 16 về Partitioning:** Trong PostgreSQL, mọi `UNIQUE` index trên bảng phân vùng bắt buộc phải chứa Partition Key. Do đó:
> - `raw_integration_events` luôn cho phép ghi append-only mọi bản tin đến (kể cả bản tin trùng, được đánh dấu `ingestion_outcome = 'DUPLICATE_IGNORED'`) để bảo toàn dấu vết điều tra.
> - **Ràng buộc chống trùng lặp nguyên tử (atomic)** được đặt trên `normalized_alarm_events` (bảng không phân vùng ở MVP hoặc chỉ giữ dữ liệu chuẩn hóa gọn nhẹ) và trên `delivery_records` (đồng bộ partition key `batch_created_at`):

```sql
-- Tầng 1 (Ưu tiên): Chống trùng theo (gateway_id, source_event_id) khi Gateway/FACP cung cấp ID
CREATE UNIQUE INDEX uq_norm_events_gateway_source
    ON normalized_alarm_events (gateway_id, source_event_id)
    WHERE source_event_id IS NOT NULL;

-- Tầng 2 (Fallback cho Dry Contact chatter): Chống trùng theo dedup_key = SHA256(building_id|zone_id|event_type|time_bucket)
-- time_bucket = floor(extract(epoch FROM gateway_observed_at) / building.dedup_window_sec)
CREATE UNIQUE INDEX uq_norm_events_dedup_key
    ON normalized_alarm_events (dedup_key)
    WHERE dedup_key IS NOT NULL;

-- Tầng 3 (Fan-out Delivery): Chống gửi trùng thông báo tới cùng thiết bị & kênh trong 1 batch
-- Vì mọi delivery_records của cùng batch_id đều dùng chung batch_created_at, ràng buộc này đảm bảo duy nhất 100% xuyên suốt partition
CREATE UNIQUE INDEX uq_delivery_batch_device_channel
    ON delivery_records (batch_id, device_id, channel, batch_created_at);
```

### 3.2 Chiến lược 3 Mốc Thời gian UTC & Chống Đảo Thứ tự
Mọi sự kiện trong `raw_integration_events` và `normalized_alarm_events` đều lưu đủ **3 mốc thời gian UTC**:
1. `facp_occurred_at` *(nullable)*: Thời điểm phát sinh trên tủ FACP (dùng ở Phase 2 Serial/BMS).
2. `gateway_observed_at` *(NOT NULL)*: Thời điểm Edge Gateway phát hiện biến đổi trạng thái tiếp điểm.
3. `server_received_at` *(NOT NULL)*: Thời điểm DB server tiếp nhận (mốc chuẩn tuyệt đối để tính độ trễ và phân vùng).

- **Kiểm tra Stale Replay (`TDR-007`):** Nếu `server_received_at - gateway_observed_at > buildings.stale_event_window_sec` (mặc định `300s`), ghi sự kiện với `is_stale_replay = TRUE`, **không** phát sinh `outbox_events` đẩy push báo cháy.
- **Optimistic Locking trên `alarm_incidents`:**
  ```sql
  UPDATE alarm_incidents
  SET status = $1,
      last_event_observed_at = $2,
      last_gateway_sequence_no = $3,
      version = version + 1,
      updated_at = NOW()
  WHERE incident_id = $4
    AND version = $5
    AND ($2 >= last_event_observed_at)
    AND ($3 IS NULL OR last_gateway_sequence_no IS NULL OR $3 > last_gateway_sequence_no);
  ```
  Nếu `ROW_COUNT = 0`: retry đọc lại trạng thái mới nhất (nếu do xung đột `version`) hoặc bỏ qua chuyển trạng thái cũ hơn (ngăn sự kiện `ALL_CLEAR` trễ tắt nhầm `FIRE_ALARM` mới hơn).

---

## 4. Chiến lược Đánh Chỉ mục (Indexing Strategy)

Mọi truy vấn trên đường nóng (Hot Path) phải đạt độ trễ `p95 ≤ 50ms` ở tầng DB để đáp ứng ngân sách `Processing p95 ≤ 300ms` và `Tier 1 Submit p95 ≤ 1s` (`TDR-007`).

| Luồng truy vấn | Bảng | Định nghĩa Index (PostgreSQL 16) | Mục đích & Lý do tối ưu |
|---|---|---|---|
| **1. Targeting Fan-out (Tier 1 & Tier 2)** | `user_building_assignments` | `CREATE INDEX idx_uba_targeting ON user_building_assignments (building_id, notification_tier, user_id) INCLUDE (floor_id, zone_id, receive_fault_alerts, receive_drill_alerts) WHERE is_active = TRUE AND deleted_at IS NULL;` | Covering Index (Index-Only Scan) lấy nhanh danh sách `user_id` theo tòa nhà và tầng ưu tiên (Tier 1 trước, Tier 2 sau) |
| **2. Active Device Resolution** | `mobile_devices` | `CREATE INDEX idx_devices_active_by_user ON mobile_devices (user_id, platform) INCLUDE (device_id, push_token) WHERE token_status = 'ACTIVE' AND deleted_at IS NULL;` | Join theo lô `user_id = ANY($1)` lấy đúng token đang hoạt động, loại bỏ token `INVALID`/`REVOKED` ngay trong index |
| **3. Outbox Relay Polling** | `outbox_events` | `CREATE INDEX idx_outbox_pending_poll ON outbox_events (next_attempt_at, created_at) WHERE status = 'PENDING';` | Partial Index siêu nhỏ; kết hợp `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 50` cho đa worker không tranh chấp khóa |
| **4. Gateway Heartbeat Watchdog (90s)** | `gateways` | `CREATE INDEX idx_gateways_watchdog ON gateways (last_heartbeat_at) WHERE status = 'ONLINE' AND deleted_at IS NULL;` | Job chạy mỗi 15–30s quét nhanh các Gateway đang `ONLINE` có `last_heartbeat_at < NOW() - heartbeat_timeout_sec` |
| **5. Gateway Auth & Kill-Switch** | `gateways` | `CREATE UNIQUE INDEX uq_gateways_cert_active ON gateways (cert_fingerprint_sha256) INCLUDE (gateway_id, building_id, status) WHERE deleted_at IS NULL;` | Xác thực `mTLS cert ↔ gateway_id ↔ building_id` và kiểm tra Kill-Switch trong 1 lần tra cứu O(log n) |
| **6. Channel Mapping Lookup** | `gateway_channel_mappings` | `CREATE INDEX idx_gcm_lookup ON gateway_channel_mappings (gateway_id, source_channel_code) WHERE is_active = TRUE AND deleted_at IS NULL;` | Ánh xạ nhanh kênh Dry Contact → Canonical Event |
| **7. Active Incident Lookup** | `alarm_incidents` | `CREATE INDEX idx_incidents_active_bldg ON alarm_incidents (building_id, status, opened_at DESC) WHERE status IN ('ACTIVE', 'ACKNOWLEDGED');` | Dashboard Admin Portal & kiểm tra sự cố đang mở khi có sự kiện mới |
| **8. 4-Stage Delivery Report** | `delivery_records` | `CREATE INDEX idx_delivery_batch_status ON delivery_records (batch_id, delivery_status);` và `CREATE INDEX idx_delivery_bldg_time ON delivery_records (building_id, batch_created_at DESC);` | Tổng hợp tỷ lệ 4 trạng thái theo đợt gửi và lịch sử giao nhận theo tòa nhà |
| **9. Admin Portal Audit & Event History** | `audit_logs`, `normalized_alarm_events` | `CREATE INDEX idx_audit_bldg_time ON audit_logs (building_id, created_at DESC);` và `CREATE INDEX idx_norm_events_bldg_time ON normalized_alarm_events (building_id, server_received_at DESC);` | Phân trang lịch sử sự kiện và tra cứu kiểm toán theo tòa nhà (phục vụ ABAC) |

---

## 5. Thiết kế Phân vùng, Tính Bất biến & Lưu trữ Dài hạn (Partitioning, Immutability & Retention)

### 5.1 Phân vùng theo Tháng (Monthly Range Partitioning)
Áp dụng **Declarative Range Partitioning** theo tháng UTC cho 3 bảng tăng trưởng nhanh nhất:
1. `raw_integration_events` — `PARTITION BY RANGE (server_received_at)`
2. `delivery_records` — `PARTITION BY RANGE (batch_created_at)`
3. `audit_logs` — `PARTITION BY RANGE (created_at)`

- **Quản trị tự động:** Dùng `pg_partman` (hoặc AWS Lambda/ECS Cron job chạy ngày 1 hàng tháng) để **tạo trước 3 partition tương lai** (`premake = 3`) và có bảng `DEFAULT` partition làm lưới an toàn kèm CloudWatch Alarm nếu có bản ghi rơi vào `DEFAULT`.
- **Quy tắc dọn dẹp không gây nghẽn (Zero-Vacuum Purge):** Tuyệt đối không dùng `DELETE FROM ... WHERE created_at < ...`. Khi hết hạn lưu nóng (Hot Retention), thực hiện:
  `ALTER TABLE ... DETACH PARTITION ... CONCURRENTLY;` → Xuất dữ liệu ra Parquet/JSONL nén đẩy lên S3 → Kiểm tra checksum → `DROP TABLE <detached_partition>;`.

### 5.2 Bảo vệ Tính Bất biến (Immutability & Tamper-Evident)
1. **Phân tách DB Role (Least Privilege):**
   - `fam_app_rw`: Role chạy Backend/Worker. Bị **`REVOKE UPDATE, DELETE, TRUNCATE`** trên `raw_integration_events`, `normalized_alarm_events`, và `audit_logs`.
   - `fam_migrator`: Chỉ dùng trong pipeline CI/CD chạy schema migration.
   - `fam_readonly`: Dùng cho báo cáo/BI (chạy trên Read Replica ở Production).
2. **Database Trigger bảo vệ lớp 2:**
   Gắn `BEFORE UPDATE OR DELETE` trigger ném ngoại lệ (`RAISE EXCEPTION 'Append-only table cannot be modified'`) lên `raw_integration_events` và `audit_logs` để chặn sửa xóa ngay cả khi có lỗi phân quyền.
   *(Lưu ý: `delivery_records` được phép `UPDATE` chỉ các cột trạng thái tiến lên theo chiều đơn điệu `SUBMITTED → ACCEPTED → DELIVERED → ACKNOWLEDGED` và `REVOKE DELETE` hoàn toàn).*
3. **Kế hoạch Cold Archive S3 Object Lock (WORM):**
   - Các partition đã tách sau kỳ lưu nóng (đề xuất `PROPOSED`: **6–12 tháng trên RDS**) được xuất tự động sang bucket S3 mã hóa SSE-KMS với **S3 Object Lock (Compliance/Governance Mode)** để chống sửa/xóa ở tầng cloud storage.
   - **Thời hạn lưu trữ pháp lý cuối cùng (`UNKNOWN` – `OQ-017`):** Cần xác nhận với Pháp chế/Ban quản lý tòa nhà (đề xuất khung tham chiếu: 12 tháng Hot RDS + 5 năm Cold S3 Glacier/Object Lock).

---

## 6. Chiến lược Migration, Sao lưu & Phục hồi (Migration & Backup/Recovery)

### 6.1 Chiến lược Schema Migration (Zero-Downtime Forward Migrations)
- **Công cụ đề xuất (`PROPOSED`):** Dùng migration framework chuẩn gắn với Backend stack (ví dụ: `Prisma Migrate` / `TypeORM` / `node-pg-migrate` / `Flyway`) quản lý bằng SQL thuần hoặc versioned files trong Git, chạy qua **Init/Migration Task trước khi roll-out ECS Fargate**.
- **Quy tắc Zero-Downtime (Expand & Contract Pattern):**
  1. **Chỉ Forward Migrations** trong production (không chạy `down` migration phá hủy dữ liệu; rollback bằng bản deploy tương thích ngược hoặc PITR).
  2. Mọi lệnh tạo index mới trên bảng có dữ liệu phải dùng **`CREATE INDEX CONCURRENTLY`** (chạy ngoài transaction block).
  3. Thêm cột mới phải là `NULLABLE` hoặc có `DEFAULT` hằng số (PostgreSQL 16 tối ưu metadata-only không khóa bảng); đặt `lock_timeout = '3s'` và `statement_timeout = '30s'` cho mọi DDL để tránh treo luồng báo cháy.
  4. Không xóa/đổi tên cột đang được phiên bản Backend cũ sử dụng trong cùng 1 đợt phát hành (tách thành 2 bước: ngưng đọc/ghi ở bản N → xóa cột ở bản N+1).

### 6.2 Cấu hình Sao lưu, HA & Phục hồi (Trial vs Production)

| Hạng mục | Giai đoạn Trial / MVP (`env=trial`) | Giai đoạn Production (`env=prod`) | Ghi chú kỹ thuật |
|---|---|---|---|
| **Triển khai AZ** | Single-AZ (`ap-southeast-1`) | **Multi-AZ Synchronous Replication** (≥ 2 AZ) | Cùng Terraform/CDK module, đổi qua biến `multi_az = true` |
| **Connection Pooling** | Pool nội bộ ứng dụng (`pg` pool) | **AWS RDS Proxy** (bắt buộc) | Giảm thời gian gián đoạn failover & chịu tải Alert Storm |
| **Read Isolation** | Chung 1 instance | **1 Read Replica** cho Admin Portal & Reporting | Cô lập truy vấn báo cáo khỏi Hot Path báo cháy |
| **Automated Backups & PITR** | Continuous WAL + Snapshot **7 ngày** | Continuous WAL + Snapshot **35 ngày** + Cross-Region Copy | Hỗ trợ khôi phục từng giây (PITR) |
| **Mã hóa (Encryption)** | AWS KMS AES-256 at-rest + `rds.force_ssl = 1` | AWS KMS CMK + `rds.force_ssl = 1` + Secrets Manager rotation | Không lưu plaintext credential trong DB/Env |
| **S3 Cold Archive** | S3 Standard (kiểm thử pipeline) | **S3 Object Lock (WORM)** + Lifecycle sang Glacier | Bảo toàn bằng chứng sự cố dài hạn |
| **Mục tiêu RPO / RTO (`PROPOSED`)** | Best-effort (RPO ≤ 5 phút, RTO ≤ 60 phút) | **Single-AZ Failover:** `RPO = 0`, `RTO ≤ 60s`<br>**PITR lỗi logic:** `RPO ≤ 5 phút`, `RTO ≤ 30–60 phút`<br>**Region DR:** `RPO ≤ 15 phút`, `RTO ≤ 1–2 giờ` | Cần chốt SLA chính thức trước khi Go-Live Production |

- **Diễn tập Phục hồi (Restore Drill):** Ở Production, thực hiện diễn tập tự động khôi phục PITR sang instance tạm mỗi quý (quarterly), kiểm tra tính toàn vẹn bảng sự kiện/audit và ghi nhận kết quả vào hồ sơ vận hành.
