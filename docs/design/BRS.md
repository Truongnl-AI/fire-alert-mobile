# BUSINESS REQUIREMENTS SPECIFICATION (BRS) – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-001`  
**Giai đoạn:** Phase 1 – Detailed Design (Phiên bản Trial/MVP trên AWS `ap-southeast-1`)  
**Ngày tạo:** 2026-12-11  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1 trước khi bắt đầu Phase 2 Coding)  
**Cơ sở phê duyệt Gate 0:** Workspace `D:\AI-DEVELOPMENT\Projects-AI\Fire Alram`; `TDR-001` (MVP Building-level Dry Contact cách ly quang + mở rộng Floor/Zone sau); `TDR-002` (AWS `ap-southeast-1`); Apple Critical Alerts, SMS/Voice, Quy mô Pilot, Ngân sách & Local LAN Fallback ở trạng thái `DEFERRED_FOR_TRIAL`.

---

## 1. Phạm vi & Ranh giới An toàn Bắt buộc (`CONFIRMED`)

1. **Kênh bổ trợ duy nhất:** Mobile App chỉ là kênh thông báo khẩn cấp bổ trợ, tuyệt đối không thay thế tủ báo cháy trung tâm (FACP), đầu báo, còi/đèn hoặc hệ thống sơ tán kiểm định.
2. **Đọc một chiều & Độc lập lỗi:** Lớp tích hợp chỉ đọc một chiều (Read-Only) qua tiếp điểm khô cách ly quang/điện học; cấm mọi lệnh điều khiển ngược về FACP; lỗi Internet/Cloud/Gateway không ảnh hưởng FACP gốc.
3. **Không suy đoán cháy thật:** Sự kiện `UNKNOWN_EVENT` tuyệt đối không được tự phân loại thành `FIRE_ALARM`.
4. **Minh bạch giới hạn OS:** Không cam kết 100% âm thanh/rung/giao nhận khi iOS/Android, nhà mạng hoặc thiết bị người dùng chặn; bắt buộc tách bạch 4 trạng thái delivery observability.

---

## 2. Bảng Chuẩn Hóa Đồng Bộ Toàn Hệ Thống (System Configuration & Canonical Baseline)

*(Đồng bộ toàn bộ 6 điểm review từ `FAM-REV-001` để 15 tài liệu Phase 1 sử dụng thống nhất 1 chuẩn duy nhất.)*

### 2.1. Canonical Event Taxonomy (`event_type` enum)
| Giá trị Enum | Ý nghĩa nghiệp vụ | Đối tượng nhận mặc định (MVP) |
|---|---|---|
| `FIRE_ALARM` | Báo cháy thật từ nguồn xác thực (Dry Contact Alarm / FACP) | `END_USER` thuộc tòa nhà + `OPERATOR` + `BUILDING_ADMIN` |
| `PRE_ALARM` | Cảnh báo sớm (chủ yếu Phase 2 Addressable/BMS) | `OPERATOR` + `BUILDING_ADMIN` |
| `SUPERVISORY` | Sự kiện giám sát (van chữa cháy, áp lực bơm...) | `OPERATOR` + `BUILDING_ADMIN` |
| `FAULT_TROUBLE` | Lỗi thiết bị / đường truyền / mất nguồn tủ FACP | `OPERATOR` + `BUILDING_ADMIN` |
| `TEST_DRILL` | Diễn tập / kiểm tra hệ thống (có nhãn `[TEST / DIỄN TẬP]`) | Nhóm cấu hình thử nghiệm / diễn tập |
| `RESET_SILENCE` | Tín hiệu Reset / tắt còi từ nguồn phát | Cập nhật trạng thái sự cố; thông báo `OPERATOR` |
| `ALL_CLEAR` | Xác nhận an toàn / đính chính thủ công (yêu cầu MFA) | Nhóm đã nhận `FIRE_ALARM` trước đó |
| `SYSTEM_HEARTBEAT` | Tín hiệu sống định kỳ của Gateway | Chỉ cập nhật giám sát (không gửi push) |
| `UNKNOWN_EVENT` | Mã sự kiện lạ / payload không khớp đặc tả | Ghi log + cảnh báo kỹ thuật `OPERATOR`/`SUPER_ADMIN` (**không** gửi báo cháy tới cư dân) |

### 2.2. Canonical 4-Stage Delivery Observability (`delivery_status` enum)
1. `SUBMITTED_BY_BACKEND`: Backend worker đã gọi API APNs/FCM.
2. `ACCEPTED_BY_PUSH_PROVIDER`: APNs/FCM phản hồi chấp nhận (`HTTP 200/202` + provider message ID).
3. `DELIVERED_TO_DEVICE_APP`: App trên thiết bị nhận payload và gửi delivery receipt beacon về Backend *(best-effort telemetry)*.
4. `ACKNOWLEDGED_BY_USER`: Người dùng bấm xác nhận đã đọc / mở màn hình khẩn cấp trên App.
*(Trạng thái lỗi/kết thúc bổ sung: `FAILED_RETRYABLE`, `FAILED_PERMANENT`, `EXPIRED_TTL`.)*

### 2.3. Canonical RBAC Roles (`role` enum)
- `SUPER_ADMIN`: Quản trị toàn hệ thống, nhiều tòa nhà, cấu hình toàn cục, audit log tổng.
- `BUILDING_ADMIN`: Quản trị trong phạm vi tòa nhà được gán (cấu trúc tầng/zone, gateway, user, device readiness, drill/maintenance mode).
- `OPERATOR`: Đội PCCC cơ sở / Trực ban / Bảo vệ (theo dõi sự kiện real-time, nhận `FIRE_ALARM`/`FAULT_TROUBLE`/`SUPERVISORY`/`GATEWAY_OFFLINE`, xác nhận xử lý).
- `END_USER`: Cư dân / Nhân viên tòa nhà (đăng nhập, quản lý thiết bị, kiểm tra quyền thông báo, nhận `FIRE_ALARM`/`TEST_DRILL`/`ALL_CLEAR`, xem lịch sử).

### 2.4. System Configuration Baseline (Giá trị mặc định, cấu hình được theo tòa nhà)
| Tham số | Giá trị mặc định | Ghi chú |
|---|---|---|
| Physical Debounce (Gateway Dry Contact) | `250 ms` (dải `200–300 ms`) | Chống nhiễu tiếp điểm |
| Deduplication Window (Fallback Dry Contact) | `30 s` | Gom xung lặp cùng tòa nhà/zone/loại sự kiện |
| Gateway Heartbeat Interval | `30 s` | Gửi qua kết nối Outbound TLS/mTLS |
| `GATEWAY_OFFLINE` Alert Threshold | `90 s` (3 nhịp mất liên tiếp) | Phát cảnh báo tới `OPERATOR`/`BUILDING_ADMIN` |
| Push TTL (`apns-expiration` / FCM `ttl`) & Stale Replay Window | `300 s` (5 phút) | Sự kiện quá 5 phút chỉ lưu lịch sử, không bắn push báo cháy cũ |
| Maintenance Mode Auto-Expiry TTL | `2 giờ` (tối đa `4 giờ`, bắt buộc MFA) | Tự động tắt để không quên chặn báo cháy thật |
| Gateway UPS tối thiểu | `4 giờ` | Nguồn độc lập, cấm lấy từ ắc-quy FACP |
| SMS/Voice Fallback Hook Trigger *(Deferred)* | `30 s` chưa có `OPERATOR` `ACKNOWLEDGED_BY_USER` | Cài sẵn interface; chưa kích hoạt ở bản Trial |

---

## 3. Yêu cầu Chức năng Chi tiết (MVP Trial Scope)

| FR ID | Phân hệ | Mô tả chi tiết & Tiêu chí Chấp nhận (Acceptance Criteria) | Ưu tiên |
|---|---|---|---|
| `FR-01` | Integration / Gateway | Gateway đọc tín hiệu Dry Contact (`FIRE_ALARM`, `FAULT_TROUBLE`, `SUPERVISORY`, `RESET_SILENCE`), gán `gateway_id`, `sequence_no`, `gateway_observed_at` (UTC), ký payload và gửi qua Outbound TLS/mTLS. Hỗ trợ **Dry Contact Gateway Simulator** cho phát triển/kiểm thử. | `P0` |
| `FR-02` | Backend Ingestion | Xác thực mTLS + kiểm tra chữ ký + kiểm tra replay (`sequence_no`/nonce) → lưu nguyên bản vào `raw_integration_events` → phân loại theo Canonical Enum → lưu `normalized_alarm_events` + `outbox_events` trong cùng 1 ACID transaction. | `P0` |
| `FR-03` | Deduplication & Ordering | Chống trùng theo `(gateway_id, source_event_id)` hoặc fallback `dedup_key` (cửa sổ 30s); bảo vệ chuyển trạng thái không để `RESET_SILENCE` cũ ghi đè `FIRE_ALARM` mới. | `P0` |
| `FR-04` | Target Resolution | Tra cứu danh sách người dùng và thiết bị `ACTIVE` theo `building_id` (và `floor_id`/`zone_id` nếu có ở Phase 2) tách làm 2 nhóm ưu tiên: Tier 1 (`OPERATOR`, `BUILDING_ADMIN`) trước, Tier 2 (`END_USER`) sau. | `P0` |
| `FR-05` | Notification Orchestrator | Đẩy song song tới APNs (`time-sensitive`) và FCM (High-Priority) qua 2 hàng đợi tách biệt (Bulkhead); cập nhật `delivery_records` theo đủ 4 trạng thái; tự động vô hiệu hóa token lỗi (`410 Gone`, `UNREGISTERED`). Giữ sẵn adapter interface cho Critical Alerts & SMS/Voice. | `P0` |
| `FR-06` | Mobile App – Auth & Device | Đăng nhập/đăng xuất an toàn, đăng ký/cập nhật push token, hiển thị tòa nhà đang liên kết và tuyên bố vai trò kênh bổ trợ. | `P0` |
| `FR-07` | Mobile App – Emergency UI | Hiển thị rõ tòa nhà, (tầng/zone nếu có), loại sự kiện, thời gian phát sinh gốc, trạng thái hiện tại (`ACTIVE`/`CLEARED`/`TEST_DRILL`), nút **Xác nhận đã biết (ACK)**; kích hoạt âm thanh/rung theo quyền OS cho phép. | `P0` |
| `FR-08` | Mobile App – Readiness & History | Màn hình **Alert Readiness Check** (kiểm tra quyền Notification, DND, hướng dẫn tối ưu pin OEM), nút **Self-Test Alert**, xem lịch sử sự kiện và tự đồng bộ khi có mạng lại. | `P1` |
| `FR-09` | Gateway Monitoring | Nhận `SYSTEM_HEARTBEAT` mỗi 30s, phát hiện `GATEWAY_OFFLINE` sau 90s và cảnh báo ngay đội vận hành trên Admin Portal & push tới `OPERATOR`. | `P0` |
| `FR-10` | Admin Portal (Trial MVP) | Đăng nhập (MFA cho Admin/Operator), quản lý Tòa nhà/Tầng/Zone, quản lý Gateway & xem trạng thái Online/Offline, quản lý User/Device Readiness, kích hoạt `TEST_DRILL` / Maintenance Mode (có TTL), xem Event Monitor, 4-stage Delivery Report & Audit Logs. | `P1` |

---

## 4. Yêu cầu Phi chức năng & Mục tiêu Đo lường (`PROPOSED` cho Trial/MVP)

- **Độ trễ mục tiêu nội bộ:** Ingestion `p95 ≤ 500 ms`; Backend Processing `p95 ≤ 300 ms`; Notification Submission Tier 1 `p95 ≤ 1.0 s`; Toàn bộ cư dân (1.000–5.000 thiết bị giả định) `p95 ≤ 10 s`.
- **Khả năng sẵn sàng:** Core Alert Pipeline `99.9%` (Production Multi-AZ); môi trường Trial/Dev chấp nhận Single-AZ tối ưu chi phí nhưng thiết kế kiến trúc hoàn toàn tương thích Multi-AZ.
- **Bảo mật:** TLS 1.3, mTLS per-gateway, RBAC+ABAC, MFA cho Admin/Operator, Audit Log bất biến (append-only, tiến hóa lên S3 Object Lock WORM ở Production), không đưa PII nhạy cảm vào Push payload.
- **Truy vết:** Mọi sự kiện từ Gateway tới Delivery Receipt đều mang chung `correlation_id` và `alarm_event_id`.
