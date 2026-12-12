# LUỒNG XỬ LÝ SỰ KIỆN ĐẦU-CUỐI (EVENT PROCESSING FLOW)

- **Mã tài liệu:** `FAM-DES-BE-003` (Phase 1 – Detailed Design)
- **Dự án:** Fire Alert Mobile System (`FAM`)
- **Người thực hiện:** Backend Engineer (`UADF-BE-001`)

> **Nguyên tắc Thiết kế Cốt lõi:**
> - **Zero Event Loss (Raw Layer):** Mọi sự kiện hợp lệ về mặt xác thực đều được ghi bất biến vào `raw_integration_events` trước khi qua các bộ lọc nghiệp vụ.
> - **Fail-Safe Classification:** Mọi tín hiệu không khớp bảng ánh xạ hoặc lỗi cấu trúc **bắt buộc** đi vào `UNKNOWN_EVENT` và định tuyến tới Operator — **tuyệt đối không tự động nâng cấp thành `FIRE_ALARM`**.
> - **Atomic State & Dispatch:** Cập nhật trạng thái sự cố và tạo bản ghi gửi thông báo phải nằm trong **cùng một DB Transaction** (Transactional Outbox Pattern).

---

## 1. Sơ đồ Luồng Xử lý Sự kiện Tổng thể (End-to-End Flowchart)

```mermaid
flowchart TD
    A["Edge Gateway / Simulator\n(Dry Contact DI -> Debounce 250ms -> SQLite WAL)"] --> B["POST /api/v1/gateway/events\n(TLS 1.3 + mTLS Port 443)"]
    B --> C{"1. Auth & Kill-Switch\ncert <-> gateway_id <-> building_id\nstatus == ACTIVE?"}
    C -- "No / REVOKED (<5s)" --> C_ERR["403 GATEWAY_REVOKED / CERT_MISMATCH\n+ Security Audit Log"]
    C -- "Yes" --> D{"2. Schema & Tier-1 Dedup\nValid JSON + Unique\n(gateway_id, source_event_id)?"}
    D -- "Invalid Schema" --> D_ERR["400 VALIDATION_ERROR\n+ Ops Alert"]
    D -- "Duplicate source_event_id" --> D_DUP["202 Accepted\n(DEDUP_SUPPRESSED - Tier 1)"]
    D -- "New Valid Event" --> E["3. Persist Append-Only\nraw_integration_events\n(occurred_at, received_at, correlation_id)"]

    E --> F["4. Canonical Event Mapper\nLookup gateway_channel_mappings"]
    F --> G{"Mapped to Known\nCanonical event_type?"}
    G -- "No / Unmapped / Corrupt" --> G_UNK["Assign event_type = UNKNOWN_EVENT\nNEVER auto-classify as FIRE_ALARM\n-> Route to Operator Review Queue"]
    G -- "Yes (FAULT / SUPERVISORY)" --> G_OPS["Route to Ops Queue (sqs-ops-alerts)\nNotify BUILDING_ADMIN & OPERATOR Only"]
    G -- "Yes (FIRE_ALARM / RESET_SILENCE / PRE_ALARM)" --> H{"5. Maintenance / Drill Mode\nActive for building_id?\n(TTL 2h, max 4h)"}

    H -- "Yes (FIRE_ALARM)" --> H_DRILL["Convert to TEST_DRILL\nNotify Drill Group Only\n(Suppress Resident Fire Push)"]
    H -- "No" --> I{"6. Stale Replay Check\n(received_at - occurred_at) > 300s?"}

    I -- "Yes (> 300s) & Channel Now INACTIVE" --> I_STALE["Mark STALE_ARCHIVED\nNo Resident Push\nWrite Audit Log + Ops Notice"]
    I -- "No (<= 300s) OR Still ACTIVE" --> J{"7. Tier-2 Semantic Dedup\nSame (building, floor, zone, type)\nwithin 30s window?"}

    J -- "Yes (Storm / Duplicate)" --> J_SUP["Mark DEDUP_SUPPRESSED (Tier 2)\nNo New Push Wave"]
    J -- "No" --> K{"8. Incident State Machine\n& Out-of-Order Guard\n(occurred_at / seq valid?)"}

    K -- "Out-of-Order RESET_SILENCE\n(ts < incident.activated_at)" --> K_IGN["Mark OUT_OF_ORDER_IGNORED\nKeep ACTIVE_FIRE Intact"]
    K -- "Valid Transition" --> L["9. Atomic PostgreSQL Transaction\n- Insert normalized_alarm_events\n- Update incidents state\n- Insert outbox_events (TTL 300s)"]

    L --> M["10. Outbox Relay Worker (200ms poll)\nFOR UPDATE SKIP LOCKED"]
    M --> N1["SQS APNs Queue (Bulkhead)\n-> APNs Worker (time-sensitive)"]
    M --> N2["SQS FCM Queue (Bulkhead)\n-> FCM Worker (HIGH priority)"]
    N1 --> O["4-Stage Delivery Tracker\nSUBMITTED -> ACCEPTED -> DELIVERED -> ACK\n+ 30s Deferred SMS/Voice Fallback Hook"]
    N2 --> O
```

---

## 2. Quy tắc Chi tiết Từng Bước Xử lý

### Bước 1: Xác thực mTLS, Binding & Instant Kill-Switch
- Kiểm tra `X-Client-Cert-Fingerprint` do ALB mTLS xác thực phải khớp chính xác với bản ghi `gateways` cho cặp `(gateway_id, building_id)`.
- Kiểm tra `gateways.status == 'ACTIVE'`. Nếu Admin đã kích hoạt Kill-Switch (`REVOKED` / `QUARANTINED`), từ chối trong vòng **`< 5 giây`** (`403 GATEWAY_REVOKED`), không xử lý tiếp và ghi Audit Log bảo mật.

### Bước 2: Kiểm tra Schema, 3 Mốc Thời gian UTC & Chống Trùng Tầng 1
- Bắt buộc validate đủ: `gateway_id`, `building_id`, `source_event_id` (UUID), `sequence_number` (int64), `occurred_at` (UTC), `raw_channel_id`, `raw_signal_code`, `signal_state`.
- Hệ thống ghi nhận đủ **3 mốc thời gian UTC** phục vụ điều tra và đo SLA:
  1. `gateway_occurred_at`: Thời điểm tiếp điểm ổn định sau `250ms` debounce tại hiện trường.
  2. `server_received_at`: Thời điểm Backend Ingestion nhận gói tin.
  3. `processed_at`: Thời điểm hoàn tất chuẩn hóa & ghi Outbox.
- **Tầng 1 Deduplication (Exact Idempotency):** Kiểm tra ràng buộc duy nhất `(gateway_id, source_event_id)` trên bảng `raw_integration_events` (`ON CONFLICT (gateway_id, source_event_id) DO NOTHING`). Nếu trùng, trả ngay `202 Accepted` (`DEDUP_SUPPRESSED`) để Gateway xóa khỏi hàng đợi cục bộ mà không gây tác dụng phụ.

### Bước 3: Lưu trữ Nguyên bản Bất biến (Raw Append-Only)
- Ghi đầy đủ payload gốc, `cert_fingerprint`, `correlation_id`, `is_replayed`, `clock_skew_ms` vào `raw_integration_events`. Dữ liệu bảng này không bao giờ bị cập nhật hoặc xóa (phục vụ truy vết pháp lý/kỹ thuật).

### Bước 4: Ánh xạ Sự kiện Chuẩn & Quy tắc An toàn `UNKNOWN_EVENT`
- Tra cứu bảng `gateway_channel_mappings` theo `(gateway_id, raw_channel_id, raw_signal_code, signal_state)` để xác định 1 trong 9 giá trị chuẩn:
  `FIRE_ALARM`, `PRE_ALARM`, `SUPERVISORY`, `FAULT_TROUBLE`, `TEST_DRILL`, `RESET_SILENCE`, `ALL_CLEAR`, `SYSTEM_HEARTBEAT`, `UNKNOWN_EVENT`.
- **Quy tắc an toàn cứng:**
  - Nếu không tìm thấy dòng ánh xạ, hoặc `signal_state` bất thường → gán `UNKNOWN_EVENT`, đẩy vào hàng đợi `Operator Review Queue` (`sqs-ops-alerts`). **Cấm tuyệt đối nâng cấp `UNKNOWN_EVENT` thành `FIRE_ALARM`.**
  - `FAULT_TROUBLE` và `SUPERVISORY` chỉ định tuyến tới `BUILDING_ADMIN` và `OPERATOR`, không bao giờ gửi tới `END_USER`.

### Bước 5: Kiểm tra Chế độ Bảo trì / Diễn tập (`Maintenance / Drill Mode`)
- Kiểm tra bảng `building_maintenance_windows` xem `building_id` có đang trong cửa sổ bảo trì/diễn tập còn hiệu lực (`now() < expires_at`, mặc định TTL `2h`, tối đa cứng `4h`, kích hoạt bằng MFA) hay không.
- Nếu đang bật:
  - Mọi `FIRE_ALARM` đến từ Dry Contact của tòa nhà đó được chuyển nhãn sang `TEST_DRILL` (`processing_disposition = MAINTENANCE_CONVERTED_TO_DRILL`).
  - Chỉ gửi thông báo gắn nhãn rõ `[DIỄN TẬP / THỬ NGHIỆM]` tới nhóm diễn tập/vận hành đã cấu hình, không gửi báo cháy thật tới toàn bộ cư dân.
  - Khi hết TTL (`expires_at`), hệ thống **tự động** trở về chế độ giám sát thật mà không cần thao tác thủ công (chống rủi ro quên tắt chế độ bảo trì).

### Bước 6: Xử lý Sự kiện Gửi lại Quá hạn (`Stale Replay > 300s`)
- Tính `event_age_seconds = server_received_at - gateway_occurred_at`.
- Nếu `event_age_seconds > 300` (5 phút) đối với `FIRE_ALARM` (thường xảy ra khi Gateway mất mạng dài rồi xả hàng đợi SQLite):
  - Đối chiếu trạng thái kênh `CH1_FIRE_ALARM` mới nhất từ Heartbeat/sự kiện hiện hành của Gateway:
    - **Trường hợp A (Kênh cháy hiện đã `INACTIVE` / đã Reset):** Đánh dấu `STALE_ARCHIVED`. **Không phát push báo cháy khẩn cấp** cho cư dân (tránh gây hoảng loạn vì đám cháy đã kết thúc từ trước); chỉ ghi Audit Log và gửi thông báo lịch sử cho `BUILDING_ADMIN` / `OPERATOR`.
    - **Trường hợp B (Kênh cháy hiện vẫn đang `ACTIVE`):** Vẫn cho phép kích hoạt `ACTIVE_FIRE` và phát cảnh báo khẩn cấp, kèm cờ `delayed_replay = true` và hiển thị rõ mốc `occurred_at` thực tế.

### Bước 7: Chống Bão Trùng lặp Tầng 2 (`30s` Semantic Dedup Window)
- Kết hợp với lớp lọc **Debounce `250ms`** tại Edge Gateway, Backend áp dụng tầng chống bão thứ 2:
  - Tạo khóa `dedup_key = sha256(building_id + ":" + coalesce(floor_id, "ALL") + ":" + coalesce(zone_id, "ALL") + ":" + event_type)`.
  - Nếu trong **`30 giây`** gần nhất đã có bản ghi `normalized_alarm_events` mang cùng `dedup_key` đã được phát (`DISPATCHED`), sự kiện mới vẫn được lưu vết nhưng gắn `dedup_suppressed = true` và **không sinh thêm bản ghi Outbox/Push mới**.

### Bước 8: Incident State Machine & Bảo vệ Thứ tự Sự kiện (`Out-of-Order Guard`)
- Khóa hàng (row-level lock `SELECT ... FOR UPDATE`) trên bản ghi `incidents` đang mở của `(building_id, floor_id, zone_id)`:
  - **`FIRE_ALARM`:** Nếu chưa có incident mở → tạo mới với `status = ACTIVE_FIRE`, `activated_at = gateway_occurred_at`, `last_sequence_number = sequence_number`. Nếu đang `SILENCED` → chuyển lại `ACTIVE_FIRE`.
  - **`RESET_SILENCE`:**
    - **Out-of-Order Guard:** Chỉ chấp nhận nếu `gateway_occurred_at >= incident.activated_at` **và** `sequence_number > incident.last_fire_sequence_number`. Nếu cũ hơn → đánh dấu `OUT_OF_ORDER_IGNORED`, giữ nguyên `ACTIVE_FIRE`.
    - **No Auto All-Clear:** Khi hợp lệ, chỉ chuyển trạng thái vận hành sang `SILENCED` (hiển thị trên Admin Portal), **tuyệt đối không tự động gửi thông báo `ALL_CLEAR`** tới cư dân. Việc gửi `ALL_CLEAR` bắt buộc do `BUILDING_ADMIN` hoặc `OPERATOR` xác nhận thủ công (có MFA nếu đang `ACTIVE_FIRE`).

### Bước 9 & 10: Transactional Outbox, Bulkhead SQS & 4-Stage Delivery
- Trong **cùng một PostgreSQL Transaction**:
  1. Ghi `normalized_alarm_events`.
  2. Tạo/cập nhật `incidents`.
  3. Tạo danh sách bản ghi `notification_deliveries` ở trạng thái khởi tạo `SUBMITTED_BY_BACKEND` (theo danh sách thiết bị active thuộc `building_id`).
  4. Ghi `outbox_events` với `expires_at = gateway_occurred_at + 300s` (Push TTL `300s`), chia rõ `target_queue` (`sqs-apns-push` cho iOS, `sqs-fcm-push` cho Android, `sqs-ops-alerts` cho vận hành).
- `OutboxRelay` đẩy message sang từng hàng đợi SQS tách biệt (**Bulkhead Pattern**) để lỗi hoặc nghẽn ở APNs không bao giờ làm chậm FCM và ngược lại.
- Push Worker cập nhật trạng thái sang `ACCEPTED_BY_PUSH_PROVIDER` (hoặc `FAILED_RETRYABLE` / `FAILED_PERMANENT` / `EXPIRED_TTL`). Khi Mobile phản hồi Receipt/ACK, hệ thống cập nhật lần lượt `DELIVERED_TO_DEVICE_APP` và `ACKNOWLEDGED_BY_USER`.
- Bộ hẹn giờ kiểm tra sau **`30 giây`** sẽ kích hoạt interface dự phòng `FallbackChannelInterface` (deferred SMS/Voice hook) cho các người dùng ưu tiên chưa có Receipt/ACK.
