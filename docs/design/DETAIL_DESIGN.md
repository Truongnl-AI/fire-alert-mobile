# THIẾT KẾ CHI TIẾT BACKEND, EDGE GATEWAY & SIMULATOR (DETAIL DESIGN)

- **Mã tài liệu:** `FAM-DES-BE-001` (Phase 1 – Detailed Design)
- **Dự án:** Fire Alert Mobile System (`FAM`)
- **Phạm vi:** Trial / MVP trên AWS Singapore (`ap-southeast-1`) – Kiến trúc Modular Monolith (`Node.js 20` + `TypeScript`, `PostgreSQL 16`, `AWS SQS` tách hàng đợi APNs & FCM). Mức độ cảnh báo MVP: **Toàn tòa nhà (Building-level)** qua **Dry Contact cách ly quang** (`floor_id` / `zone_id` để `NULL` cho mở rộng Phase 2) kèm **Dry Contact Gateway Simulator**.
- **Người thực hiện:** Backend Engineer (`UADF-BE-001`)

> **Nguyên tắc An toàn Bất biến (`CONFIRMED`):**
> 1. Hệ thống chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối không can thiệp, không gửi lệnh ngược về tủ trung tâm báo cháy (FACP).
> 2. **Tuyệt đối không bao giờ tự động phân loại `UNKNOWN_EVENT` hoặc `GATEWAY_OFFLINE` thành `FIRE_ALARM`.**
> 3. Phân tách nghiêm ngặt 4 giai đoạn trạng thái giao nhận (`SUBMITTED_BY_BACKEND` → `ACCEPTED_BY_PUSH_PROVIDER` → `DELIVERED_TO_DEVICE_APP` → `ACKNOWLEDGED_BY_USER`).

---

## 1. Chuẩn Canonical Baseline (Áp dụng Thống nhất Toàn hệ thống)

| Hạng mục | Giá trị chuẩn (Canonical) |
|---|---|
| **Runtime & Stack** | `Node.js 20 LTS` + `TypeScript 5.x` (Modular Monolith), `PostgreSQL 16`, `AWS SQS` (`sqs-apns-push`, `sqs-fcm-push` + DLQ riêng), AWS `ap-southeast-1` |
| **Canonical `event_type`** | `FIRE_ALARM`, `PRE_ALARM`, `SUPERVISORY`, `FAULT_TROUBLE`, `TEST_DRILL`, `RESET_SILENCE`, `ALL_CLEAR`, `SYSTEM_HEARTBEAT`, `UNKNOWN_EVENT` |
| **Canonical `delivery_status`** | `SUBMITTED_BY_BACKEND`, `ACCEPTED_BY_PUSH_PROVIDER`, `DELIVERED_TO_DEVICE_APP`, `ACKNOWLEDGED_BY_USER`, `FAILED_RETRYABLE`, `FAILED_PERMANENT`, `EXPIRED_TTL` |
| **Canonical RBAC Roles** | `SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`, `END_USER` |
| **Ngưỡng thời gian chuẩn** | Debounce: `250ms` · Dedup window: `30s` · Heartbeat: `30s` · `GATEWAY_OFFLINE`: `90s` · Push TTL & Stale Replay window: `300s` (5 phút) · Maintenance Mode TTL: `2h` (max `4h`, bắt buộc MFA) · SMS/Voice fallback hook trigger: `30s` (deferred interface) |

---

## 2. Kiến trúc Module Backend (Modular Monolith)

Backend được tổ chức thành các module độc lập theo nghiệp vụ (bounded modules) trong cùng một tiến trình triển khai (`ECS Fargate`), giao tiếp nội bộ qua interface TypeScript rõ ràng và giao tiếp bất đồng bộ qua **Transactional Outbox + AWS SQS**.

```text
src/backend/
├── modules/
│   ├── ingestion/              # Xác thực mTLS, Kill-Switch, Anti-Replay, Raw Append-Only
│   ├── event-processing/       # Canonical Mapper, 2-Tier Dedup, Stale & Maintenance Guard
│   ├── incident-state/         # Incident State Machine & Out-of-Order Guard
│   ├── outbox-relay/           # Polling Transactional Outbox -> SQS Bulkhead
│   ├── notification/           # APNs Worker, FCM Worker, 4-Stage Tracker, Fallback Hook
│   ├── gateway-watchdog/       # Heartbeat 30s Monitor & GATEWAY_OFFLINE 90s Alerting
│   ├── auth-rbac/              # JWT/MFA, RBAC/ABAC Guard, Device Token Registry
│   ├── admin-ops/              # Building/Floor/Zone, Gateway Kill-Switch, Maintenance Mode
│   └── audit/                  # Append-Only Tamper-Evident Audit Logging
└── shared/                     # Correlation ID, Clock/UTC Utils, Error Codes, DB Pool
```

### 2.1. Ingestion Module (`modules/ingestion`)

- **Trách nhiệm:** Tiếp nhận sự kiện và nhịp tim từ Edge Gateway qua kết nối **Outbound-Only TLS 1.3 + mTLS**, đảm bảo xác thực mạnh và ghi nhận nguyên bản (`raw_integration_events`) trước mọi xử lý nghiệp vụ.
- **Quy trình xử lý chi tiết:**
  1. **mTLS Identity Binding:** Trích xuất `cert_fingerprint` và `CN`/`SAN` từ chứng chỉ client X.509 (qua ALB mTLS pass-through headers). Kiểm tra khớp cứng bộ ba `cert_fingerprint ↔ gateway_id ↔ building_id` trong bảng `gateways`.
  2. **Instant Kill-Switch Check (`< 5s`):** Kiểm tra cờ `gateways.status` (`ACTIVE` vs `REVOKED` / `QUARANTINED`) có cache TTL ngắn (≤ 3 giây, có invalidation tức thì khi Admin bấm Kill-Switch). Nếu bị thu hồi, trả ngay `403 GATEWAY_REVOKED` và ghi Audit Log.
  3. **Schema & Timestamp Validation:** Kiểm tra cấu trúc JSON, bắt buộc có `source_event_id`, `sequence_number`, `raw_signal_code`, `occurred_at` (ISO-8601 UTC). Kiểm tra `clock_skew = |server_received_at - occurred_at|`; nếu lệch đồng hồ bất thường nhưng không phải replay hợp lệ thì gắn cảnh báo vận hành.
  4. **Anti-Replay & Sequence Check:** Kiểm tra `sequence_number` đơn điệu theo `gateway_id` (cho phép nhận lại gói cũ đang nằm trong hàng đợi Store-and-Forward nhưng phải được đánh dấu `is_replayed = true` và đi qua bộ lọc Idempotency + Stale Replay `300s`).
  5. **Append-Only Raw Persistence:** Ghi bản ghi bất biến vào `raw_integration_events` kèm `correlation_id`, `gateway_occurred_at`, `server_received_at`, `raw_payload_json`.

### 2.2. Event Processing Module (`modules/event-processing`)

- **Trách nhiệm:** Chuẩn hóa tín hiệu thô thành sự kiện chuẩn (`normalized_alarm_events`), chống trùng lặp 2 tầng và áp dụng các quy tắc an toàn.
- **Thành phần chính:**
  1. **Canonical Event Mapper:** Ánh xạ `(gateway_id, raw_channel_id, raw_signal_code)` qua bảng cấu hình `gateway_channel_mappings` sang `event_type` chuẩn (`FIRE_ALARM`, `PRE_ALARM`, `SUPERVISORY`, `FAULT_TROUBLE`, `TEST_DRILL`, `RESET_SILENCE`, `ALL_CLEAR`, `SYSTEM_HEARTBEAT`, `UNKNOWN_EVENT`).
     - **Quy tắc an toàn cứng:** Mọi tín hiệu không tìm thấy mapping, sai định dạng, hoặc trạng thái xung đột đều **bắt buộc** ánh xạ sang `UNKNOWN_EVENT` và định tuyến sang hàng đợi xem xét của Operator (`OPERATOR` / `BUILDING_ADMIN`). Tuyệt đối không bao giờ suy diễn thành `FIRE_ALARM`.
  2. **2-Tier Deduplication Engine:**
     - **Tầng 1 (Exact Idempotency):** Ràng buộc duy nhất `(gateway_id, source_event_id)` trong PostgreSQL (`ON CONFLICT DO NOTHING`) để loại bỏ retry mạng trùng hệt gói tin.
     - **Tầng 2 (Semantic Storm Dedup – `30s`):** Tính `dedup_key = hash(building_id, floor_id, zone_id, event_type)` trong cửa sổ trượt **`30 giây`**. Nếu đã có sự kiện cùng `dedup_key` đang active trong vòng `30s`, sự kiện mới được ghi nhận vào raw log với cờ `dedup_suppressed = true` và **không** tạo thêm đợt push mới.
  3. **Maintenance / Drill Mode Guard:** Nếu tòa nhà đang trong trạng thái `MAINTENANCE_DRILL` hợp lệ (còn trong thời hạn TTL mặc định `2h`, tối đa `4h`), sự kiện `FIRE_ALARM` từ Dry Contact được chuyển nhãn thành `TEST_DRILL` (vẫn ghi nhận đầy đủ log, chỉ gửi tới nhóm tham gia diễn tập/vận hành theo cấu hình, không gửi cảnh báo cháy thật tới toàn bộ cư dân).
  4. **Stale Replay Guard (`> 300s`):** Nếu `(server_received_at - gateway_occurred_at) > 300 giây` đối với sự kiện `FIRE_ALARM` gửi lại sau khi mất mạng:
     - Nếu trạng thái hiện tại của kênh `FIRE_ALARM` trên FACP đã trở về bình thường (đã có `RESET_SILENCE` hoặc heartbeat báo kênh `INACTIVE`): đánh dấu `STALE_ARCHIVED`, **KHÔNG phát push khẩn cấp**, chỉ ghi Audit Log + thông báo vận hành.
     - Nếu kênh `FIRE_ALARM` vẫn đang `ACTIVE` tại thời điểm kết nối lại: vẫn cho phép phát cảnh báo khẩn cấp nhưng gắn rõ `occurred_at` thực tế và cờ `delayed_replay = true`.

### 2.3. Incident State Machine Module (`modules/incident-state`)

- **Trách nhiệm:** Quản lý vòng đời sự cố báo cháy theo phạm vi `(building_id, floor_id, zone_id)` (MVP: `floor_id = NULL, zone_id = NULL` – Building-level) và ngăn chặn lỗi thứ tự sự kiện (Out-of-Order).

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> ACTIVE_FIRE : "FIRE_ALARM (fresh <= 300s)"
    NORMAL --> DRILL_ACTIVE : "TEST_DRILL / Maintenance Active"
    ACTIVE_FIRE --> SILENCED : "RESET_SILENCE (ts >= active_since)"
    SILENCED --> ACTIVE_FIRE : "FIRE_ALARM (re-trigger)"
    SILENCED --> RESOLVED_ALL_CLEAR : "Manual ALL_CLEAR by BUILDING_ADMIN / OPERATOR"
    ACTIVE_FIRE --> RESOLVED_ALL_CLEAR : "Manual ALL_CLEAR (requires MFA confirmation)"
    DRILL_ACTIVE --> NORMAL : "Drill Ended or TTL Expired (max 4h)"
    RESOLVED_ALL_CLEAR --> NORMAL : "Archive Complete"
```

- **Out-of-Order State Guard:**
  - Nếu sự kiện `RESET_SILENCE` đến sau nhưng có `gateway_occurred_at < incident.activated_at` (hoặc `sequence_number` nhỏ hơn sự kiện `FIRE_ALARM` hiện tại), hệ thống **từ chối chuyển trạng thái**, ghi log `OUT_OF_ORDER_IGNORED` để không bao giờ tắt nhầm cảnh báo cháy đang mở.
  - Sự kiện `RESET_SILENCE` từ FACP **chỉ chuyển trạng thái vận hành sang `SILENCED`**, tuyệt đối **không tự động gửi `ALL_CLEAR`** tới người dùng cuối. Thông báo `ALL_CLEAR` chỉ được phát khi `BUILDING_ADMIN` hoặc `OPERATOR` xác nhận thủ công trên Admin Portal.

### 2.4. Outbox Relay Module (`modules/outbox-relay`)

- **Trách nhiệm:** Đảm bảo tính nhất quán nguyên tử giữa việc ghi sự cố/sự kiện vào PostgreSQL và việc đẩy job thông báo sang AWS SQS (loại bỏ lỗi dual-write).
- **Cơ chế hoạt động:**
  - Trong **cùng một DB Transaction** với việc ghi `normalized_alarm_events` và cập nhật `incidents`, Backend ghi các bản ghi vào bảng `outbox_events` (`status = PENDING`, `target_queue`, `payload_json`, `expires_at = occurred_at + 300s`).
  - Worker `OutboxRelay` quét chu kỳ nhanh (`200ms`) bằng truy vấn `SELECT ... FROM outbox_events WHERE status = 'PENDING' ORDER BY priority DESC, created_at ASC LIMIT 50 FOR UPDATE SKIP LOCKED`.
  - Định tuyến theo nguyên tắc **Bulkhead**:
    - Thiết bị iOS → đẩy vào `sqs-apns-push`.
    - Thiết bị Android → đẩy vào `sqs-fcm-push`.
    - Thông báo vận hành (`FAULT_TROUBLE`, `SUPERVISORY`, `GATEWAY_OFFLINE`, `UNKNOWN_EVENT`) → đẩy vào hàng đợi/kênh Ops riêng (`sqs-ops-alerts`), tách biệt hoàn toàn khỏi luồng `FIRE_ALARM` của cư dân.
  - Sau khi SQS xác nhận `MessageId`, cập nhật `outbox_events.status = PUBLISHED`. Nếu lỗi tạm thời, tăng `retry_count` với exponential backoff; quá hạn `expires_at` (`300s`) thì chuyển `EXPIRED_TTL`.

### 2.5. Notification Orchestrator & Push Workers (`modules/notification`)

- **Trách nhiệm:** Quản lý danh sách thiết bị đích, gửi push tới APNs và FCM theo kiến trúc Bulkhead độc lập, theo dõi 4 trạng thái giao nhận và kích hoạt hook dự phòng (deferred).
- **Cấu hình Push (Trial/MVP):**
  - **APNs Worker** (đọc `sqs-apns-push`): Sử dụng HTTP/2 persistent pool, `apns-push-type: alert`, `apns-priority: 10`, `interruption-level: time-sensitive`, `apns-expiration = occurred_at + 300s`. Thiết kế sẵn cấu hình chuyển sang `critical` (Apple Critical Alerts) khi được cấp entitlement sau giai đoạn thử nghiệm.
  - **FCM Worker** (đọc `sqs-fcm-push`): Sử dụng FCM HTTP v1 API, `android.priority: HIGH`, `android.ttl: "300s"`, notification channel ID ưu tiên cao (`fam_fire_alarm_critical`).
- **4-Stage Delivery State Machine:**
  1. `SUBMITTED_BY_BACKEND`: Ghi nhận ngay khi Worker chuẩn bị gọi API APNs/FCM.
  2. `ACCEPTED_BY_PUSH_PROVIDER`: Chỉ cập nhật khi APNs/FCM trả về HTTP `200` + `provider_message_id`. Nếu trả lỗi mạng/5xx/429 → `FAILED_RETRYABLE` (SQS retry); nếu token hỏng (`Unregistered` / `BadDeviceToken`) → `FAILED_PERMANENT` và tự động vô hiệu hóa token. Nếu vượt quá `TTL 300s` → `EXPIRED_TTL`.
  3. `DELIVERED_TO_DEVICE_APP`: Cập nhật khi ứng dụng di động gọi `POST /api/v1/mobile/alerts/{deliveryId}/receipt` (best-effort từ Notification Service Extension trên iOS / FirebaseMessagingService trên Android).
  4. `ACKNOWLEDGED_BY_USER`: Cập nhật khi người dùng chủ động bấm xác nhận trên ứng dụng (`POST /api/v1/mobile/alerts/{deliveryId}/ack`).
- **Deferred SMS/Voice Fallback Hook (`30s`):**
  - Định nghĩa interface chuẩn `FallbackChannelInterface` (`triggerFallback(incidentId, userId, reason)`).
  - Sau **`30 giây`** kể từ `SUBMITTED_BY_BACKEND` đối với `FIRE_ALARM`, nếu người dùng ưu tiên chưa đạt `DELIVERED_TO_DEVICE_APP` hoặc `ACKNOWLEDGED_BY_USER`, hệ thống phát sự kiện nội bộ gọi `FallbackChannelInterface`. Trong bản Trial/MVP, implementation mặc định là `NoopAuditFallbackAdapter` (ghi Audit Log `FALLBACK_HOOK_TRIGGERED_DEFERRED` để kiểm chứng timing mà chưa phát sinh chi phí SMS/Voice).

### 2.6. Gateway Watchdog Module (`modules/gateway-watchdog`)

- **Trách nhiệm:** Giám sát sức khỏe liên tục của mọi Edge Gateway đang ở trạng thái `ACTIVE`.
- **Quy tắc hoạt động:**
  - Edge Gateway gửi `SYSTEM_HEARTBEAT` mỗi **`30 giây`**.
  - Job `GatewayWatchdog` chạy mỗi `15 giây`, kiểm tra các Gateway có `now() - last_heartbeat_at > 90 giây`.
  - Khi phát hiện vượt ngưỡng `90s`:
    - Cập nhật `gateways.connectivity_status = OFFLINE`.
    - Phát sự kiện vận hành `GATEWAY_OFFLINE` gửi tới `BUILDING_ADMIN` và `OPERATOR` (và `SUPER_ADMIN` nếu mất diện rộng).
    - **Cấm tuyệt đối:** Không bao giờ tạo `FIRE_ALARM` hay gửi push tới `END_USER`.
  - Khi nhận lại heartbeat, tự động khôi phục `connectivity_status = ONLINE` và gửi thông báo phục hồi cho đội vận hành.

---

## 3. Thiết kế Edge Gateway Agent (Independent Read-Only Gateway)

Edge Gateway chạy trên thiết bị công nghiệp (DIN-rail IPC / Industrial ARM Linux) đặt trong tủ khóa có công tắc tamper tại phòng trực PCCC, được cấp nguồn qua UPS độc lập và hỗ trợ kết nối mạng kép (Ethernet OT/IoT VLAN + 4G/LTE failover).

```text
src/gateway/
├── inputs/
│   ├── dry-contact-reader.ts   # Đọc Digital Input cách ly quang (MVP)
│   └── input-adapter.ts        # Interface mở rộng Phase 2 (Serial RX-only / BMS)
├── debounce/
│   └── debounce-filter.ts      # Bộ lọc chống nhiễu tiếp điểm 250ms
├── queue/
│   └── sqlite-store.ts         # Store-and-Forward WAL Queue (ưu tiên FIRE_ALARM)
├── transport/
│   └── mtls-client.ts          # Outbound-Only TLS 1.3 + mTLS (port 443)
├── health/
│   └── heartbeat-agent.ts      # Heartbeat 30s + UPS/Tamper/RSSI telemetry
└── simulator/
    └── dry-contact-sim.ts      # Dry Contact Gateway Simulator (FM-01..FM-07)
```

### 3.1. Bộ lọc Debounce (`250ms`) & Đọc Tiếp điểm Một chiều
- Đọc trạng thái các kênh Digital Input cách ly quang (`CH1: FIRE_ALARM`, `CH2: FAULT_TROUBLE`, `CH3: SUPERVISORY`, `CH4: RESET_SILENCE`, `CH5: ENCLOSURE_TAMPER`, `CH6: UPS_POWER_LOSS`).
- Ưu tiên cấu hình mạch **Fail-Safe (Normally Closed – NC)** nếu tủ FACP hỗ trợ; hỗ trợ cấu hình cực tính (`NO` / `NC`) trên từng kênh.
- **Thuật toán Debounce `250ms`:** Khi chân DI đổi trạng thái, bộ đếm thời gian `250ms` bắt đầu chạy. Chỉ khi trạng thái mới giữ ổn định liên tục suốt `250ms` thì sự kiện mới được xác nhận và tạo `source_event_id` (UUIDv7) + `sequence_number` (tăng đơn điệu lưu bền vững trong SQLite) + `occurred_at` (UTC từ đồng hồ đồng bộ NTP). Mọi xung nhiễu `< 250ms` bị loại bỏ tại biên và chỉ tăng bộ đếm telemetry `bounce_filtered_count`.

### 3.2. Local Store-and-Forward Queue (SQLite WAL)
- Lưu toàn bộ sự kiện đã qua debounce vào bảng cục bộ `outbound_queue` (chế độ SQLite WAL + `synchronous=FULL`) trước khi gửi lên Cloud.
- **Thứ tự ưu tiên gửi:** `FIRE_ALARM` (priority 100) → `TAMPER / FAULT / SUPERVISORY` (priority 50) → `RESET_SILENCE` (priority 40) → `SYSTEM_HEARTBEAT` (priority 10).
- **Chính sách Retry & Failover:** Retry với exponential backoff (`1s, 2s, 4s, 8s, max 30s` + jitter). Nếu giao diện mạng chính (Ethernet) lỗi quá 2 lần gửi liên tiếp hoặc mất link, tự động định tuyến sang modem 4G/LTE dự phòng.

### 3.3. Outbound-Only mTLS Client
- Chỉ khởi tạo kết nối HTTPS đi ra tới `https://ingest.fam.<domain>/api/v1/gateway/*` trên cổng **`443`**. **Không mở bất kỳ cổng lắng nghe (inbound port) nào** trên Gateway.
- Sử dụng TLS 1.3 + chứng chỉ X.509 client riêng cho từng thiết bị (khóa bí mật bảo vệ bởi TPM 2.0 / Secure Element trên phần cứng thật).
- Tự động gửi `POST /api/v1/gateway/heartbeat` mỗi **`30 giây`** kèm trạng thái hiện tại của tất cả các kênh DI (`channel_states`), trạng thái nguồn UPS, cường độ sóng 4G/LTE (`rssi_dbm`), độ sâu hàng đợi cục bộ (`queue_depth`) và số xung nhiễu đã lọc (`bounce_filtered_count`).

---

## 4. Thiết kế Dry Contact Gateway Simulator (Phục vụ Trial & QA `FM-01`..`FM-07`)

Để kiểm thử toàn bộ luồng End-to-End trong giai đoạn phát triển/thử nghiệm trước khi đấu nối vào tủ FACP thật, dự án xây dựng **Dry Contact Gateway Simulator** sử dụng **chung module Debounce, Store-and-Forward và mTLS Client** với Edge Gateway thật, chỉ thay thế lớp `DryContactReader` bằng bộ phát tín hiệu kịch bản.

| Mã kịch bản | Tên kịch bản kiểm thử | Hành vi mô phỏng của Simulator | Kết quả kỳ vọng trên Backend / Mobile / Admin |
|---|---|---|---|
| **`FM-01`** | **Real Fire Alarm E2E** | Kích hoạt kênh `CH1 (FIRE_ALARM)` giữ ổn định `> 250ms`, gửi lên Backend qua mTLS, sau `60s` gửi `CH4 (RESET_SILENCE)`. | Backend tạo Incident `ACTIVE_FIRE`, đẩy Outbox -> SQS APNs & FCM, Mobile nhận push & gửi Receipt + User ACK; khi nhận `RESET_SILENCE` chỉ chuyển `SILENCED` (không tự gửi `ALL_CLEAR`). |
| **`FM-02`** | **Contact Bounce & Duplicate Storm** | (a) Tạo 10 xung nhiễu ngắn `50–150ms` (`< 250ms`); (b) Gửi 5 sự kiện `FIRE_ALARM` hợp lệ liên tiếp trong vòng `15s` (`< 30s`) kèm 2 gói trùng `source_event_id`. | (a) Gateway lọc sạch 100% xung `< 250ms`; (b) Backend chặn gói trùng `source_event_id` ở Tầng 1 và chặn 4 sự kiện bão lặp trong `30s` ở Tầng 2 — chỉ phát **đúng 1 đợt push**. |
| **`FM-03`** | **Gateway Offline / Heartbeat Loss (`90s`)** | Gửi Heartbeat bình thường `30s`, sau đó ngắt hoàn toàn kết nối mạng trong `120s`, rồi kết nối lại. | Sau `90s`, Watchdog chuyển Gateway sang `OFFLINE` và chỉ cảnh báo `OPERATOR` / `BUILDING_ADMIN`. **Không phát `FIRE_ALARM`** cho `END_USER`. Tự khôi phục `ONLINE` khi có heartbeat lại. |
| **`FM-04`** | **Stale Replay (`> 300s`) after Restore** | Mô phỏng mất mạng, tạo `FIRE_ALARM` với `occurred_at = now - 420s` (7 phút trước) kèm trạng thái hiện tại đã `RESET`; khôi phục mạng để xả hàng đợi. | Backend nhận diện sự kiện vượt ngưỡng `300s` và kênh cháy đã tắt → đánh dấu `STALE_ARCHIVED`, ghi Audit Log + báo vận hành, **KHÔNG phát push báo cháy khẩn cấp** cho cư dân. |
| **`FM-05`** | **Unknown / Malformed Event Safety** | Gửi gói tin chứa `raw_signal_code = "CH99_UNMAPPED_ERR"` hoặc trạng thái không hợp lệ. | Backend ánh xạ bắt buộc sang `UNKNOWN_EVENT`, ghi nguyên bản vào `raw_integration_events`, chuyển sang `Operator Review Queue`. **Tuyệt đối không nâng cấp thành `FIRE_ALARM`.** |
| **`FM-06`** | **Out-of-Order `RESET_SILENCE` vs `FIRE_ALARM`** | Gửi `FIRE_ALARM` (`seq=101, t=T+10s`), sau đó cố tình gửi trễ `RESET_SILENCE` cũ hơn (`seq=100, t=T+5s`). | Incident State Machine phát hiện `t_reset < t_fire` (`seq 100 < 101`) → bỏ qua chuyển trạng thái (`OUT_OF_ORDER_IGNORED`), giữ nguyên trạng thái `ACTIVE_FIRE`. |
| **`FM-07`** | **Maintenance Mode & Instant Kill-Switch** | (a) Gửi `FIRE_ALARM` khi Admin đang bật Maintenance/Drill Mode (`TTL 2h`); (b) Admin bấm Kill-Switch thu hồi Gateway, Simulator tiếp tục gửi sự kiện sau `5s`. | (a) Backend chuyển nhãn thành `TEST_DRILL`, chặn gửi cảnh báo cháy thật tới cư dân; (b) Backend từ chối tức thì bằng `403 GATEWAY_REVOKED` và ghi Audit Log bảo mật. |
