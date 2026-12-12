# CHIẾN LƯỢC KIỂM THỬ CHI TIẾT (TEST STRATEGY) – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-QA`  
**Giai đoạn:** Phase 1 – Detailed Design (Trial/MVP trên AWS `ap-southeast-1`)  
**Phiên bản:** `1.0`  
**Ngày tạo:** `2026-12-11`  
**Chủ sở hữu:** `UADF QA Engineer (UADF-QA-001)`  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1 trước khi chuyển sang Phase 2 – Development)  
**Tài liệu tham chiếu:** `SYSTEM_ARCHITECTURE_DESIGN.md` (`FAM-DES-002`), `BASIC_DESIGN.md` (`FAM-DES-003`), `BRS.md`

---

## 1. Mục tiêu Kiểm thử, Phạm vi & Nguyên tắc An toàn (Test Objectives, Scope & Safety Principles)

### 1.1. Mục tiêu Kiểm thử
1. **Xác minh tính chính xác & toàn vẹn sự kiện (Event Integrity):** Đảm bảo mọi tín hiệu từ `Dry Contact Gateway` (hoặc `Dry Contact Gateway Simulator`) được tiếp nhận, chống nhiễu (`debounce 250 ms`), phân loại chuẩn xác theo **Canonical Event Taxonomy**, lưu bền vững qua **Transactional Outbox**, và không bao giờ mất sự kiện im lặng (zero silent drop).
2. **Xác minh khả năng quan sát 4 trạng thái tách bạch (4-Stage Observability):** Đảm bảo hệ thống ghi nhận, báo cáo và phân tách nghiêm ngặt giữa việc Backend đã gửi (`SUBMITTED_BY_BACKEND`), APNs/FCM đã tiếp nhận (`ACCEPTED_BY_PUSH_PROVIDER`), thiết bị đã nhận được payload (`DELIVERED_TO_DEVICE_APP`), và người dùng đã xác nhận (`ACKNOWLEDGED_BY_USER`). Tuyệt đối không tạo ảo giác về cam kết giao nhận 100% (no fabricated delivery guarantee).
3. **Xác minh khả năng chịu lỗi & chế độ suy giảm an toàn (Failure-Mode & Degraded Resilience):** Chứng minh hệ thống xử lý đúng 7 kịch bản lỗi trọng yếu (`FM-01` → `FM-07`), cô lập lỗi giữa `SQS APNs` và `SQS FCM` (bulkhead), chống bão cảnh báo (alarm storm), và không gây hoảng loạn giả từ dữ liệu cũ quá ngưỡng `300 s`.
4. **Xác minh hành vi thực tế trên thiết bị di động vật lý:** Đánh giá trung thực khả năng nhận thông báo, phát âm thanh/rung và gửi delivery receipt trên iOS và đa hãng Android OEM trong các trạng thái hệ điều hành khắc nghiệt (Locked, DND/Focus, Terminated, Doze/Battery Optimization).
5. **Xác minh kiểm soát bảo mật & vận hành:** Xác thực `mTLS` + chữ ký payload từ Gateway, RBAC + ABAC cô lập theo `building_id`, bắt buộc TOTP MFA cho quản trị, Maintenance Mode (`TTL 2h`), và Instant Kill-Switch (`< 5 s`).

### 1.2. Phạm vi Kiểm thử (Trial/MVP – AWS `ap-southeast-1`)

| Hạng mục | Trong phạm vi (In-Scope – Trial/MVP) | Ngoài phạm vi / Trì hoãn (Deferred – Chỉ test Extension Hook bằng Mock) |
|---|---|---|
| **Tích hợp Tủ báo cháy** | Tín hiệu mức tòa nhà (Building-level Dry Contact NO/NC) & `Dry Contact Gateway Simulator` | Giao thức nối tiếp/mạng tủ báo cháy (BACnet, Modbus, RS-485) và định vị chi tiết theo từng đầu báo/tầng (schema hỗ trợ `floor_id`/`zone_id` nullable, kiểm thử ở mức cấu trúc dữ liệu) |
| **Kênh Thông báo Mobile** | `APNs` (`interruption-level: time-sensitive`) + `FCM` (`priority: high`) trên Flutter + Native Push Layer (Swift `NotificationServiceExtension` / Kotlin `FirebaseMessagingService`) | **Apple Critical Alerts** (chưa có entitlement ở Trial) — kiểm thử flag/config và payload fallback thông qua unit/mock test |
| **Kênh Dự phòng (Fallback)** | Kiểm thử `NotificationChannelAdapter` extension hook (SMS/Voice) bằng **Mock Adapter** (xác minh trigger condition, timeout và không block luồng Push chính) | Tích hợp nhà cung cấp SMS/Voice thương mại thực tế (Twilio/AWS SNS SMS/Voice Call) |
| **Hạ tầng Cloud** | AWS `ap-southeast-1` (ECS Fargate, RDS PostgreSQL 16, SQS APNs/FCM + DLQ, ALB + WAF, S3 + CloudFront, CloudWatch) | Multi-Region Active-Active (chỉ thiết kế IaC sẵn sàng nâng cấp Multi-AZ khi lên Production) |

### 1.3. Nguyên tắc An toàn Bắt buộc (Non-Negotiable Safety Principles)
1. **Xác minh Tuyên bố Kênh Bổ trợ (Supplementary Disclaimer Verification):** Mọi màn hình onboarding, màn hình cài đặt Mobile App, màn hình đăng nhập Admin Portal và báo cáo delivery **bắt buộc** hiển thị rõ ràng thông điệp: ứng dụng chỉ là **kênh thông báo bổ trợ**, không thay thế còi/đèn và hệ thống PCCC đã kiểm định. Thiếu disclaimer trên bất kỳ bề mặt nào là lỗi chặn phát hành.
2. **Cấm Phân loại Sai `UNKNOWN_EVENT` (Zero False Classification):** Mọi mã sự kiện chưa định nghĩa hoặc payload sai định dạng phải được phân loại là `UNKNOWN_EVENT`, lưu nguyên bản vào `raw_integration_events`, cảnh báo kỹ thuật tới `OPERATOR`/`SUPER_ADMIN`, và **tuyệt đối không** phát cảnh báo `FIRE_ALARM` tới `END_USER`.
3. **Chuẩn Canonical Baseline Bắt buộc:**
   - **Canonical `event_type` enum (9 giá trị):** `FIRE_ALARM`, `PRE_ALARM`, `SUPERVISORY`, `FAULT_TROUBLE`, `TEST_DRILL`, `RESET_SILENCE`, `ALL_CLEAR`, `SYSTEM_HEARTBEAT`, `UNKNOWN_EVENT`.
   - **Canonical `delivery_status` enum (4 trạng thái lõi + 3 trạng thái lỗi/hết hạn):** `SUBMITTED_BY_BACKEND`, `ACCEPTED_BY_PUSH_PROVIDER`, `DELIVERED_TO_DEVICE_APP`, `ACKNOWLEDGED_BY_USER`, `FAILED_RETRYABLE`, `FAILED_PERMANENT`, `EXPIRED_TTL`.
   - **Ngưỡng vận hành chuẩn (`PROPOSED` Baseline):** Debounce `250 ms`, Dedup `30 s`, Heartbeat `30 s`, `GATEWAY_OFFLINE` `90 s`, Push TTL & Stale Replay `300 s`, Maintenance Mode TTL `2 h`, Ingestion `p95 ≤ 500 ms`, Processing `p95 ≤ 300 ms`, Tier-1 Submit `p95 ≤ 1 s`.

---

## 2. Kim tự tháp Kiểm thử & Các Cấp độ Kiểm thử (Test Pyramid & Test Levels)

```mermaid
flowchart TB
    E2E["7. E2E & Physical Device Tests\n(Dry Contact Simulator + Staging AWS + Real iOS/Android)"]
    SEC_LOAD["6. Security (mTLS/RBAC/MFA) & Load/Stress Tests\n(Alarm Storm, 1,000–5,000 Devices Fan-Out)"]
    MOB["5. Mobile UI & Native Push Layer Tests\n(Flutter Widget/Integration + Swift NSE / Kotlin FMS)"]
    DB_OUTBOX["4. DB Idempotency, Outbox & State Machine Tests\n(PostgreSQL 16 Testcontainers / Staging DB)"]
    CONTRACT["3. API & Event Schema Contract Tests\n(OpenAPI, Gateway Payload, SQS Message, Mock APNs/FCM)"]
    INT["2. Module Integration Tests\n(Ingestion → Processing → Outbox → SQS Workers)"]
    UNIT["1. Unit Tests\n(Debounce, Dedup, Taxonomy Mapping, TTL, Backoff, RBAC Guards)"]

    E2E --> SEC_LOAD --> MOB --> DB_OUTBOX --> CONTRACT --> INT --> UNIT
```

| Cấp độ kiểm thử | Phạm vi & Đối tượng kiểm thử | Công cụ / Môi trường đề xuất (`PROPOSED`) | Tần suất chạy | Mục tiêu chất lượng |
|---|---|---|---|---|
| **1. Unit Tests** | Logic ánh xạ 9 `event_type`, debounce `250 ms`, dedup key, kiểm tra `stale > 300 s`, tính toán exponential backoff (`1s→2s→4s→8s` + jitter), state transition `ACTIVE → ACKNOWLEDGED → CLEARED`, RBAC/ABAC policy guards, `NotificationChannelAdapter` mock hooks. | `Vitest` / `Jest` (Backend, Gateway Simulator, Admin Portal), `flutter_test` (Mobile) | Mọi PR (CI) | Coverage `≥ 85%` cho Core Domain (Ingestion, Processing, Orchestrator). |
| **2. Integration Tests** | Luồng liên module bên trong Backend Modular Monolith: Ingestion → Processing → Outbox Relay → LocalStack/AWS SQS (`sqs-apns`, `sqs-fcm`) → Workers gọi Mock APNs/FCM HTTP/2 server. | `PostgreSQL 16` + `LocalStack SQS` (hoặc AWS Dev SQS) + Mock APNs/FCM Server | Mọi PR / Merge vào `main` | 100% pass cho luồng chuẩn, luồng retry, DLQ và Bulkhead isolation. |
| **3. Contract / API Tests** | Xác thực schema JSON/OpenAPI cho: Gateway Ingestion API (`202 Accepted`), Heartbeat API, Mobile BFF APIs (Active Alerts, Receipt, ACK, Token Register), Admin Portal APIs (Maintenance Mode, Kill-Switch, Delivery Report). | OpenAPI Validator / Pact hoặc Supertest schema assertions | Mọi PR | 0 breaking changes không tương thích giữa Gateway, Backend, Mobile và Admin. |
| **4. DB Idempotency & Outbox Tests** | Kiểm thử đồng thời (concurrency race conditions): `ON CONFLICT` idempotency cho `idempotency_key` trùng lặp, Transactional Outbox atomicity (rollback toàn bộ nếu lỗi ghi `outbox_events`), không mất dữ liệu khi worker crash giữa chừng, kiểm thử Range Partitioning theo tháng. | PostgreSQL 16 thật (Docker Testcontainers) với concurrent workers | Merge vào `main` / Nightly | 0 bản ghi trùng lặp, 0 mất sự kiện dual-write, 0 deadlock không xử lý. |
| **5. Mobile UI & Native Push Tests** | Flutter UI (Disclaimer banner, màn hình cảnh báo đỏ `FIRE_ALARM` vs vàng `FAULT_TROUBLE`/`TEST_DRILL`, nút ACK, màn hình kiểm tra quyền/pin) + Native Push Layer (Swift `NotificationServiceExtension` gửi receipt, Kotlin `FirebaseMessagingService` xử lý data message & Notification Channel ưu tiên cao). | `flutter_test`, `integration_test`, XCTest / Instrumentation + **thiết bị vật lý thật** | Mỗi bản build Mobile (Alpha/Beta/RC) | 100% hiển thị đúng màu sắc/nhãn theo `event_type`, xác nhận receipt & ACK hoạt động đúng. |
| **6. Load & Stress Tests** | Kiểm thử chịu tải Ingestion (Alarm Storm), Processing latency, và Notification Fan-Out 1.000–5.000 thiết bị mô phỏng trỏ vào Mock APNs/FCM có inject độ trễ thực tế. | `k6` hoặc `Artillery` + Mock APNs/FCM Server hiệu năng cao trên AWS Staging | Trước mỗi Release Candidate / Gate 2 | Đạt toàn bộ ngưỡng latency `p95`/`p99` và không OOM/crash. |
| **7. Security, RBAC & mTLS Tests** | Kiểm thử chứng chỉ `mTLS` (valid, expired, revoked, wrong CN), chữ ký HMAC/ECDSA sai/replay nonce, Instant Kill-Switch `< 5 s`, truy cập chéo `building_id` (IDOR/ABAC), bypass TOTP MFA cho `OPERATOR`/`BUILDING_ADMIN`/`SUPER_ADMIN`, kiểm tra `audit_logs` bất biến. | Automated Security Suite (Supertest/k6) + OWASP ZAP / Manual Pen-test checklist | Nightly / Trước Gate 2 | 0 lỗ hổng Critical/High; 100% chặn truy cập trái phép. |
| **8. E2E Tests (Simulator + Real Devices)** | Toàn tuyến từ `Dry Contact Gateway Simulator` → AWS Staging (`ap-southeast-1`) → APNs Sandbox/Prod & FCM thật → Điện thoại vật lý iOS/Android → Receipt & User ACK → Web Admin Dashboard 4-stage report. | AWS Staging + Simulator + Physical Device Lab | Trước Pilot / Release | 100% pass bộ `FM-01` → `FM-07` và toàn bộ Ma trận Thiết bị Vật lý. |

---

## 3. Đặc tả Bộ Công cụ Giả lập Gateway (Dry Contact Gateway Simulator Test Harness)

Vì giai đoạn Trial/MVP sử dụng giao tiếp **Dry Contact 1 chiều** ở cấp tòa nhà và không thể kích hoạt cháy thật trên tủ FACP để kiểm thử tự động, QA và Dev sẽ sử dụng **`Dry Contact Gateway Simulator`** (chạy trên cùng codebase TypeScript/Node.js như Edge Gateway Agent) làm Test Harness tiêu chuẩn.

### 3.1. Kiến trúc & Chế độ Hoạt động của Simulator
- **Giao diện điều khiển:** CLI / Scriptable JSON Scenario Runner (cho phép chạy tự động trong CI/Staging và tái lập chính xác các kịch bản lỗi theo mốc thời gian millisecond).
- **Tính năng mô phỏng phần cứng & mạng:**
  - Bộ giả lập chân GPIO/Dry Contact ảo (hỗ trợ cấu hình trạng thái NO/NC và bộ lọc `debounce 250 ms`).
  - Bộ đệm cục bộ SQLite/ring-buffer giống hệt Edge Gateway thật để kiểm thử Store-and-Forward.
  - Bộ tiêm lỗi mạng (Network Fault Injector: drop packet, latency injection, ngắt hoàn toàn outbound HTTPS).
  - Bộ quản lý chứng chỉ `mTLS` (cho phép nạp valid cert, expired cert, revoked cert, hoặc làm sai lệch chữ ký HMAC/ECDSA và `nonce`/`sequence_number`).

### 3.2. Danh mục Kịch bản Mô phỏng Bắt buộc trong Test Harness

| Mã kịch bản Simulator | Tình huống mô phỏng | Tham số đầu vào của Harness | Kết quả kỳ vọng ở Gateway & Backend |
|---|---|---|---|
| `SIM-01` | **Normal Fire Alarm & Clear** | Kích hoạt kênh `CH1 (FIRE_ALARM)` giữ ổn định `≥ 500 ms` → chờ 30s → kích hoạt `ALL_CLEAR`. | Gateway vượt qua debounce `250 ms`, gửi 1 bản tin `FIRE_ALARM` hợp lệ; Backend tạo incident `ACTIVE`, đẩy push Tier 1 → Tier 2; sau đó chuyển `CLEARED` khi nhận `ALL_CLEAR`. |
| `SIM-02` | **Relay Chatter / Debounce Filter** | Bật/tắt liên tục tiếp điểm `CH1` với xung `50 ms`, `100 ms`, `200 ms` (tất cả `< 250 ms`). | Gateway lọc bỏ hoàn toàn nhiễu tiếp điểm, **không** gửi `FIRE_ALARM` lên Backend; ghi log nội bộ `chatter_filtered`. Chỉ khi xung ổn định `≥ 250 ms` mới phát sự kiện. |
| `SIM-03` | **Duplicate Burst / Alarm Storm** | Bắn liên tiếp 200 bản tin `FIRE_ALARM` trong 10 giây (cả trường hợp trùng `idempotency_key` lẫn khác `event_id` nhưng cùng tòa nhà/loại sự kiện trong cửa sổ `30 s`). | Backend trả `202`/`200` an toàn, lưu đủ `raw_integration_events` (hoặc tăng bộ đếm), dedup chặn **100%** push trùng lặp trong `30 s`, không crash worker. |
| `SIM-04` | **Network Drop & Reconnect (In-Window)** | Ngắt kết nối mạng của Simulator `120 s` (`> 90 s` ngưỡng offline) → phát 1 sự kiện `FIRE_ALARM` ở giây thứ 100 → khôi phục mạng ở giây thứ 120 (độ tuổi sự kiện = `20 s ≤ 300 s`). | Tại giây `90 s`, Backend chuyển Gateway sang `GATEWAY_OFFLINE` và cảnh báo Ops. Tại giây `120 s`, Simulator reconnect, đẩy sự kiện từ buffer; vì `age ≤ 300 s`, Backend vẫn phát cảnh báo `FIRE_ALARM` hợp lệ và khôi phục trạng thái Gateway `ONLINE`. |
| `SIM-05` | **Stale Replay (`> 300 s`)** | Ngắt mạng `400 s` → phát `FIRE_ALARM` ở giây thứ 10 → khôi phục mạng ở giây thứ 400 (độ tuổi sự kiện = `390 s > 300 s`). | Backend tiếp nhận và lưu đầy đủ vào `raw_integration_events` + `normalized_alarm_events` với cờ `STALE_REPLAY`, hiển thị lịch sử trên Admin Portal, **tuyệt đối không** đẩy push báo cháy tới điện thoại cư dân. |
| `SIM-06` | **Unknown Event & Malformed Payload** | Gửi `channel_code = "CH99_UNMAPPED"`, `event_type = "CUSTOM_VENDOR_X"`, hoặc JSON thiếu trường/sai kiểu dữ liệu. | Payload lỗi schema bị từ chối/ghi nhận an toàn không crash service; mã chưa map được phân loại thành `UNKNOWN_EVENT`, cảnh báo `OPERATOR`/`SUPER_ADMIN`, **0 push** tới `END_USER`. |
| `SIM-07` | **Invalid Signature / Cert / Replay Attack** | Gửi request với: (a) cert hết hạn, (b) cert bị thu hồi (Kill-Switch), (c) sai HMAC/ECDSA signature, (d) lặp lại `nonce` cũ. | ALB/Backend từ chối ngay lập tức (`401`/`403`), ghi `audit_logs` sự kiện an ninh, không tạo bất kỳ bản ghi sự cố hay push nào. |
| `SIM-08` | **Maintenance Mode & Test Drill** | Bật Maintenance Mode (`TTL 2h`) trên Admin Portal rồi bắn `FIRE_ALARM`; sau đó tắt và bắn `TEST_DRILL`. | Trong Maintenance Mode: sự kiện ghi DB với trạng thái `SUPPRESSED_MAINTENANCE`, **0 push** tới `END_USER`. Với `TEST_DRILL`: chỉ gửi nhóm đối tượng diễn tập (hoặc gắn nhãn rõ `[DIỄN TẬP / TEST DRILL]`), không trộn lẫn với cháy thật. |

---

## 4. Bộ Kịch bản Kiểm thử Chế độ Lỗi Trọng yếu (`FM-01` → `FM-07`)

Mỗi kịch bản dưới đây là **bắt buộc** thực thi trên môi trường Staging có Gateway Simulator và thiết bị vật lý thật trước khi duyệt Gate 2.

### `FM-01`: Network Drop & Reconnect (Mất mạng WAN Gateway & Mất mạng Thiết bị Di động)
- **Điều kiện tiên quyết (Preconditions):** Gateway Simulator đang `ONLINE` (heartbeat đều mỗi `30 s`). Hai thiết bị vật lý (1 iOS, 1 Android) đã đăng ký token hợp lệ cho tòa nhà thử nghiệm.
- **Các bước thực hiện:**
  1. **Phần A (Gateway Offline & Fresh Replay):** Chặn outbound HTTPS của Simulator. Chờ `100 s`. Quan sát Admin Portal & CloudWatch Alarm. Kích hoạt `FIRE_ALARM` trên Simulator ở giây `100`, sau đó mở lại mạng ở giây `120` (độ tuổi sự kiện `20 s ≤ 300 s`).
  2. **Phần B (Gateway Stale Replay):** Chặn mạng Simulator `360 s`. Kích hoạt `FIRE_ALARM` ở giây `10`, mở lại mạng ở giây `360` (độ tuổi sự kiện `350 s > 300 s`).
  3. **Phần C (Mobile Offline trong TTL vs quá TTL):** Bật Chế độ Máy bay trên điện thoại A (2 phút) và điện thoại B (6 phút). Bắn `FIRE_ALARM` (Push TTL = `300 s`). Tắt Chế độ Máy bay trên điện thoại A sau 2 phút và trên điện thoại B sau 6 phút.
- **Kết quả kỳ vọng (Expected Results):**
  - Phần A: Sau `90 s`, Backend chuyển trạng thái Gateway sang `GATEWAY_OFFLINE` và gửi cảnh báo Ops. Khi mở lại mạng ở giây `120`, sự kiện được xử lý bình thường và push được gửi đi.
  - Phần B: Sự kiện quá `300 s` được ghi nhận `STALE_REPLAY` trong DB/Admin History; **0 push** báo cháy được gửi tới `END_USER`.
  - Phần C: Điện thoại A nhận được thông báo trong ngưỡng TTL và gửi `DELIVERED_TO_DEVICE_APP`. Điện thoại B **không** nhận push báo cháy đã hết hạn (`EXPIRED_TTL` / bị APNs-FCM loại bỏ); khi người dùng tự mở app trên máy B, app tải danh sách lịch sử sự cố kèm timestamp rõ ràng.
- **Bằng chứng bắt buộc (Evidence):** Log timestamp Heartbeat Watchdog (`90 s`), ảnh chụp CloudWatch Alarm, truy vấn DB bảng `raw_integration_events` & `delivery_records`, video màn hình điện thoại A & B.

### `FM-02`: Duplicate Burst / Alarm Storm (Bão sự kiện trùng lặp)
- **Điều kiện tiên quyết:** Hệ thống đang ở trạng thái bình thường, cửa sổ dedup cấu hình `30 s`, debounce Gateway `250 ms`.
- **Các bước thực hiện:**
  1. Chạy `SIM-02` bắn 50 xung chatter `< 250 ms` trong 5 giây.
  2. Chạy `SIM-03` bắn 300 sự kiện `FIRE_ALARM` liên tiếp trong 10 giây (pha trộn 50% trùng `idempotency_key` và 50% khác `event_id` nhưng cùng tòa nhà/`FIRE_ALARM` trong cửa sổ `30 s`).
  3. Theo dõi CPU/RAM ECS Fargate, DB connections, SQS depth và số lượng push nhận được trên thiết bị vật lý.
- **Kết quả kỳ vọng:**
  - Bước 1: 0 sự kiện được gửi lên Backend.
  - Bước 2: Toàn bộ 300 request được Ingestion xử lý ổn định (không `5xx`, không OOM); DB ghi nhận đầy đủ vết gốc/counter nhưng chỉ tạo **duy nhất 1** `alarm_incident` và **duy nhất 1** batch push trong cửa sổ `30 s`; mỗi điện thoại vật lý chỉ nhận **đúng 1 thông báo** (0% spam trùng).
- **Bằng chứng bắt buộc:** Metrics ECS/RDS/SQS trong suốt 10 giây storm, kết quả truy vấn `COUNT(*)` trên `notification_dispatch_batches` và `delivery_records`, log dedup suppression.

### `FM-03`: Unknown Event Code / Malformed Payload
- **Điều kiện tiên quyết:** Tài khoản `OPERATOR` và `END_USER` cùng đăng nhập trên các thiết bị vật lý khác nhau.
- **Các bước thực hiện:**
  1. Gửi bản tin có mã kênh/sự kiện chưa ánh xạ (`channel_code = "CH99_UNKNOWN"`).
  2. Gửi bản tin JSON bị cắt cụt/sai kiểu dữ liệu (`timestamp = "invalid-date"`).
  3. Ngay sau đó 2 giây, gửi 1 bản tin `FIRE_ALARM` hợp lệ trên `CH1`.
- **Kết quả kỳ vọng:**
  - Bản tin bước 1 được lưu vào `raw_integration_events`, ánh xạ chuẩn thành `event_type = UNKNOWN_EVENT`, gửi cảnh báo kỹ thuật tới `OPERATOR`/`SUPER_ADMIN`, **tuyệt đối không** gửi cảnh báo cháy tới `END_USER`.
  - Bản tin bước 2 trả `400 Bad Request` (hoặc đưa vào DLQ/Invalid Audit Log nếu đi qua queue), không làm crash worker.
  - Bản tin `FIRE_ALARM` ở bước 3 vẫn được xử lý bình thường trong ngưỡng `p95 ≤ 500 ms` ingestion / `≤ 300 ms` processing.
- **Bằng chứng bắt buộc:** Bản ghi DB `raw_integration_events` & `normalized_alarm_events` (`UNKNOWN_EVENT`), log cảnh báo Ops, xác nhận màn hình thiết bị `END_USER` không có push ở bước 1–2 nhưng nhận đúng ở bước 3.

### `FM-04`: Push Provider 5xx / Rate-Limit (429) / Outage (Kiểm thử Retry, DLQ & Bulkhead)
- **Điều kiện tiên quyết:** Cấu hình Staging Workers trỏ sang Fault-Injecting Proxy (hoặc Mock APNs/FCM) cho phép giả lập lỗi độc lập trên từng provider.
- **Các bước thực hiện:**
  1. Tiêm lỗi HTTP `429 Too Many Requests` (2 lần đầu) rồi trả `200 OK` ở lần thứ 3 cho FCM; giữ APNs hoạt động bình thường. Bắn `FIRE_ALARM`.
  2. Tiêm lỗi HTTP `503 Service Unavailable` kéo dài 60 giây cho toàn bộ FCM; giữ APNs bình thường. Bắn `FIRE_ALARM`.
- **Kết quả kỳ vọng:**
  - Bước 1: FCM Worker retry theo đúng lịch exponential backoff + jitter (`1s → 2s → 4s → 8s`), trạng thái chuyển `FAILED_RETRYABLE` → `ACCEPTED_BY_PUSH_PROVIDER` ở lần thứ 3.
  - Bước 2: Sau khi hết số lần retry cấu hình, bản tin FCM chuyển sang `SQS FCM DLQ`, trạng thái ghi nhận phù hợp và CloudWatch Alarm `DLQ > 0` kích hoạt trong `≤ 2 phút`.
  - **Bulkhead Isolation:** Trong cả 2 bước, luồng `SQS APNs → APNs Worker → thiết bị iOS` hoàn toàn không bị tăng độ trễ (`Tier-1 Submit p95 ≤ 1 s`).
- **Bằng chứng bắt buộc:** Log timestamp các lần retry chứng minh backoff + jitter, ảnh chụp SQS DLQ message count & CloudWatch Alarm, biểu đồ so sánh latency APNs vs FCM.

### `FM-05`: Locked / DND / Focus / Terminated / Battery-Restricted Devices (iOS & Android)
- **Điều kiện tiên quyết:** Thiết bị vật lý đầy đủ theo Mục 5 (iOS + Pixel + Samsung + Xiaomi + Oppo), đã cài app bản staging và đăng nhập tài khoản test.
- **Các bước thực hiện:**
  1. Đưa từng thiết bị vào lần lượt các trạng thái: Foreground, Background, Force-Killed (Terminated), Màn hình khóa (Locked), Bật DND / Focus Mode, Gạt công tắc Mute (iOS), Bật Battery Saver / Doze Mode (dùng `adb shell dumpsys deviceidle force-idle` cho Android).
  2. Bắn `FIRE_ALARM` (APNs `time-sensitive` / FCM `priority: high`) cho từng trạng thái.
  3. Đo thời gian từ `ACCEPTED_BY_PUSH_PROVIDER` đến khi thông báo xuất hiện trên màn hình, kiểm tra âm thanh/rung, kiểm tra Backend có nhận `DELIVERED_TO_DEVICE_APP`, sau đó nhấn nút xác nhận để kiểm tra `ACKNOWLEDGED_BY_USER`.
- **Kết quả kỳ vọng:**
  - Hiển thị thông báo và ghi nhận hành vi chính xác theo từng tổ hợp OS/OEM (ghi rõ giới hạn OS thực tế, ví dụ: iOS gạt Silent hoặc Focus không cho phép `time-sensitive` sẽ không phát âm thanh vì chưa có Critical Alerts; Android bị Force-Stop thủ công có thể không nhận được push cho đến khi mở lại app).
  - Ứng dụng hiển thị đúng hướng dẫn khắc phục trên màn hình **Device Readiness Check** (cảnh báo người dùng nếu chưa cấp quyền Notification hoặc đang bị OEM hạn chế pin).
  - Không có crash khi mở app từ trạng thái Terminated qua thao tác chạm vào thông báo.
- **Bằng chứng bắt buộc:** Bảng kết quả điền đầy đủ theo Ma trận Mục 5, video quay màn hình thiết bị vật lý, và bảng đối chiếu 4 trạng thái trên Admin Delivery Report.

### `FM-06`: Expired / Invalid / Rotated Push Tokens
- **Điều kiện tiên quyết:** Chuẩn bị tập 100 token gồm: 50 token hợp lệ, 25 token đã gỡ app/hết hạn (APNs trả `410 Gone` / `BadDeviceToken`, FCM trả `UNREGISTERED`), 25 token sai định dạng.
- **Các bước thực hiện:**
  1. Bắn `FIRE_ALARM` tới tòa nhà chứa cả 100 token.
  2. Quan sát hành vi retry, tốc độ gửi tới 50 token hợp lệ và trạng thái bảng `mobile_devices` sau khi gửi.
  3. Cài lại/mở lại app trên 1 thiết bị vật lý đã bị đánh dấu invalid token để kiểm tra cơ chế tự động re-register token mới.
- **Kết quả kỳ vọng:**
  - 50 token lỗi (`410 Gone` / `UNREGISTERED` / `InvalidArgument`) chuyển ngay sang `FAILED_PERMANENT`, **0 lần retry**, và cột trạng thái trong `mobile_devices` tự động đánh dấu `INACTIVE/INVALID`.
  - 50 token hợp lệ vẫn nhận push đúng ngưỡng thời gian mà không bị chậm bởi token lỗi.
  - Khi người dùng mở lại app, app gọi API cập nhật token mới thành công và nhận được sự kiện thử nghiệm kế tiếp.
- **Bằng chứng bắt buộc:** Truy vấn DB bảng `mobile_devices` (trước và sau), bảng `delivery_records` (`FAILED_PERMANENT` với `retry_count = 0`), log re-registration thành công.

### `FM-07`: Simultaneous Multi-Zone / Multi-Building Alarm (Cảnh báo Đồng thời & Quyền Đa Tòa nhà)
- **Điều kiện tiên quyết:** Cấu hình 3 Gateway Simulator (đại diện cho 3 tòa nhà A, B, C hoặc 3 kênh/zone khác nhau đã ánh xạ trong DB). Tài khoản `OPERATOR_1` được gán quản lý cả 3 tòa nhà; `END_USER_A` chỉ thuộc tòa nhà A; `END_USER_B` thuộc tòa nhà B.
- **Các bước thực hiện:**
  1. Kích hoạt đồng thời `FIRE_ALARM` trên cả 3 Simulator trong vòng `1 s`.
  2. Kiểm tra thông báo nhận được trên thiết bị của `OPERATOR_1`, `END_USER_A`, `END_USER_B` và dữ liệu trên Admin Dashboard.
- **Kết quả kỳ vọng:**
  - **Cô lập dữ liệu (ABAC):** `END_USER_A` chỉ nhận cảnh báo tòa nhà A; `END_USER_B` chỉ nhận cảnh báo tòa nhà B (0 rò rỉ chéo tòa nhà).
  - **Không mất sự kiện (Zero Race Condition):** Cả 3 `alarm_incident` đều được tạo đầy đủ, không ghi đè nhau. `OPERATOR_1` xem được đầy đủ danh sách cả 3 sự cố đang `ACTIVE` trên màn hình Active Alerts và xác nhận (`ACKNOWLEDGED_BY_USER`) độc lập từng sự cố mà không làm ảnh hưởng các sự cố còn lại.
  - **Thứ tự ưu tiên Tier 1:** `OPERATOR_1` nhận push trước/song song nhóm ưu tiên cao nhất (`Tier-1 Submit p95 ≤ 1 s`).
- **Bằng chứng bắt buộc:** Log target resolution theo từng `building_id`, truy vấn DB 3 bản ghi `alarm_incidents`, ảnh chụp màn hình thiết bị của `OPERATOR_1`, `END_USER_A`, `END_USER_B`.

---

## 5. Ma trận Kiểm thử Thiết bị Di động Vật lý (Physical Mobile Device Test Matrix)

**Quy định bắt buộc:** Tuyệt đối **không** dùng iOS Simulator hoặc Android Emulator làm bằng chứng nghiệm thu Push Notification. Tối thiểu **5 thiết bị vật lý** đại diện cho các hệ sinh thái phổ biến tại Việt Nam phải được chạy trọn bộ ma trận sau trước Gate 2:

### 5.1. Danh mục Thiết bị Vật lý Tối thiểu (`PROPOSED`)
1. **iOS (Standard):** iPhone chạy iOS 17+ / 18+ (kiểm thử APNs `time-sensitive`, Swift `NotificationServiceExtension`, Focus Mode, Silent Switch).
2. **Android Stock (Reference):** Google Pixel (Android 14/15 — hành vi chuẩn Doze/App Standby).
3. **Android OEM 1:** Samsung Galaxy (OneUI 6+ — kiểm thử Sleeping/Deep Sleeping Apps).
4. **Android OEM 2:** Xiaomi / Redmi (MIUI / HyperOS — kiểm thử Autostart & Battery Saver khắc nghiệt).
5. **Android OEM 3:** Oppo / Realme (ColorOS — kiểm thử Background Freeze & App Lock).

### 5.2. Ma trận Trạng thái Kiểm thử Bắt buộc (Test Matrix)

| Trạng thái thiết bị (Device State) | iOS (APNs `time-sensitive`) | Pixel (Stock Android) | Samsung (OneUI) | Xiaomi (MIUI/HyperOS) | Oppo (ColorOS) | Tiêu chí Ghi nhận & Đánh giá |
|---|---|---|---|---|---|---|
| **1. Foreground** *(Đang mở app)* | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Hiển thị ngay màn hình cảnh báo khẩn cấp + âm thanh trong app + gửi `DELIVERED_TO_DEVICE_APP` + bấm `ACKNOWLEDGED_BY_USER`. |
| **2. Background** *(Ẩn app, màn hình sáng)* | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Banner ưu tiên cao + âm thanh/rung + gửi receipt nền; chạm vào mở thẳng màn hình sự cố. |
| **3. Terminated** *(Vuốt đóng app hoàn toàn)* | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | iOS: NSE chạy & hiển thị push; Android: `FirebaseMessagingService` đánh thức & hiển thị. **Ghi nhận trung thực** nếu OEM (Xiaomi/Oppo) chặn khi chưa bật Autostart/Unrestricted Battery. |
| **4. Locked** *(Khóa màn hình ≥ 15 phút)* | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Đánh thức màn hình khóa, hiển thị nội dung cảnh báo & timestamp (kiểm tra cả cài đặt ẩn nội dung màn hình khóa). |
| **5. DND / Focus Mode** | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | iOS: Xác minh hành vi `time-sensitive` khi Focus cho phép vs khi Focus chặn (không có Critical Alerts). Android: Xác minh Notification Channel ưu tiên cao / hướng dẫn người dùng bật Override DND. |
| **6. Mute / Silent Switch** | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Xác nhận trung thực: khi gạt Mute (iOS) hoặc Im lặng (Android), thiết bị rung/hiển thị (không phát tiếng nếu không có Critical Alerts/Override) — đảm bảo tài liệu & UI không hứa hẹn sai. |
| **7. Battery Optimization / Doze** | Low Power Mode | `force-idle` (Doze) | Deep Sleep | MIUI Battery Saver | Freeze Background | Đo độ trễ `ACCEPTED → DELIVERED` trước và sau khi người dùng làm theo hướng dẫn **Device Readiness Check** (tắt tối ưu pin cho app). |
| **8. Offline Reconnect** *(2 phút vs 6 phút)* | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Bắt buộc | Mất mạng `2 phút` (`≤ 300 s`): nhận push ngay khi có mạng. Mất mạng `6 phút` (`> 300 s`): không nhận push quá hạn, chỉ xem lịch sử trong app. |

---

## 6. Kế hoạch Kiểm thử Hiệu năng & Độ tin cậy (Performance & Reliability Verification Plan)

### 6.1. Mục tiêu Đo lường Bắt buộc (`PROPOSED` Baseline)
Toàn bộ bài test hiệu năng chạy trên môi trường **AWS Staging (`ap-southeast-1`)** với hạ tầng tương đương Trial/MVP, sử dụng **Mock APNs/FCM Server** triển khai cùng vùng AWS (có cấu hình độ trễ mô phỏng `30–120 ms` và tỷ lệ lỗi có kiểm soát để tránh ảnh hưởng hạn mức thực tế của Apple/Google).

| Chỉ số đo lường (Metric) | Ngưỡng đạt mục tiêu (`PROPOSED`) | Cách đo & Nguồn dữ liệu |
|---|---|---|
| **Event Ingestion Latency** (`Gateway → Backend 202 Accepted`) | `p95 ≤ 500 ms` (`p99 ≤ 1.5 s`) | Timestamp đồng bộ NTP tại Simulator và CloudWatch/ALB Access Logs. |
| **Backend Processing Latency** (`Accepted → Outbox Enqueued`) | `p95 ≤ 300 ms` (`p99 ≤ 800 ms`) | OpenTelemetry / Structured JSON log span bên trong Core Backend Service. |
| **Tier-1 Notification Submit Latency** (`OPERATOR` / `BUILDING_ADMIN`) | `p95 ≤ 1.0 s` (`p99 ≤ 2.5 s`) | `t_provider_http_200 - t_enqueued_for_push` lọc theo `priority_tier = 1`. |
| **Full Fan-Out Submission (1.000 – 5.000 thiết bị mô phỏng)** | Hoàn tất submit `100%` batch `p95 ≤ 10 s` (cho 5.000 thiết bị: 50% APNs / 50% FCM) | Thời gian từ lúc tạo `notification_dispatch_batch` đến khi bản tin cuối cùng đạt `ACCEPTED_BY_PUSH_PROVIDER`. |
| **Instant Kill-Switch Latency** | `< 5 s` kể từ lúc Admin xác nhận thu hồi Gateway | Thời gian từ API Kill-Switch `200 OK` đến khi request kế tiếp từ Gateway đó bị từ chối `403`. |
| **Gateway Offline Detection** | `90 s ± 5 s` kể từ heartbeat cuối cùng | So sánh timestamp heartbeat cuối và timestamp cảnh báo `GATEWAY_OFFLINE`. |

### 6.2. Các Bài kiểm thử Tải & Độ bền (Load, Stress & Soak Profiles)
1. **Profile 1 – Baseline Single-Building Fire (1.000 thiết bị):** 1 tòa nhà, 10 Tier-1 + 990 Tier-2 devices. Xác minh toàn bộ chỉ số `p95`/`p99` đạt chuẩn.
2. **Profile 2 – Peak Fan-Out (5.000 thiết bị):** 1 hoặc 5 tòa nhà cháy đồng thời, tổng 5.000 thiết bị (2.500 iOS + 2.500 Android). Xác minh không cạn kiệt DB connection pool, không tràn bộ nhớ ECS Fargate, SQS consumer scale đúng.
3. **Profile 3 – Alarm Storm Stress Test:** 500 request/10 giây từ nhiều Gateway kèm lỗi inject 5% HTTP `429`/`503` từ Mock FCM. Xác minh dedup, retry backoff, DLQ và Bulkhead isolation (APNs không bị ảnh hưởng).
4. **Profile 4 – Soak / Endurance Test (24 giờ):** Giả lập 20 Gateway gửi `SYSTEM_HEARTBEAT` mỗi `30 s` liên tục trong 24 giờ kèm 1 `TEST_DRILL` mỗi giờ và Synthetic Canary test. Xác minh không rò rỉ bộ nhớ (memory leak), không phình kết nối DB, không cảnh báo giả `GATEWAY_OFFLINE`.

---

## 7. Cổng Chất lượng & Tiêu chí Kết thúc (Quality Gates & Exit Criteria)

### 7.1. Gate 1 → Phase 2 Development (Nghiệm thu Thiết kế Chi tiết)
- [ ] Tài liệu `TEST_STRATEGY.md` (`FAM-DES-QA`) được Technical Lead và Stakeholder phê duyệt đồng bộ với `SYSTEM_ARCHITECTURE_DESIGN.md`, `BASIC_DESIGN.md`, `API_DESIGN.md`, `DATABASE_DESIGN.md` và `SECURITY_DESIGN.md`.
- [ ] Danh sách 9 `event_type`, 4+3 `delivery_status` và toàn bộ ngưỡng vận hành (`250ms`, `30s`, `90s`, `300s`, `2h`, latency targets) thống nhất 100% trên mọi tài liệu thiết kế.
- [ ] Đã chốt danh sách tối thiểu **5 thiết bị di động vật lý** (iOS + Pixel/Samsung/Xiaomi/Oppo) và kế hoạch cấp phát thiết bị trước khi bước vào Sprint kiểm thử Mobile.
- [ ] Đặc tả `Dry Contact Gateway Simulator` (`SIM-01` → `SIM-08`) đã được đưa vào backlog Sprint đầu tiên của Phase 2.

### 7.2. Gate 2 → Pilot / Shadow Mode (Nghiệm thu Phát triển trước khi Lắp đặt Thử nghiệm)
- [ ] **100%** Unit, Integration, Contract và DB Idempotency/Outbox tests pass trên CI (Core Domain unit test coverage `≥ 85%`).
- [ ] **100%** bộ kịch bản lỗi trọng yếu `FM-01` → `FM-07` đạt Pass trên AWS Staging (`ap-southeast-1`) kèm đầy đủ bằng chứng log, DB query, CloudWatch metrics và video.
- [ ] **100%** Ma trận Thiết bị Vật lý (Mục 5) đã được thực thi trên đủ 5 thiết bị thật; mọi giới hạn OS/OEM đã được ghi nhận minh bạch vào Báo cáo Nghiệm thu & Tài liệu hướng dẫn người dùng.
- [ ] Các bài Load/Stress test (1.000–5.000 thiết bị mô phỏng) và Soak test 24 giờ đạt toàn bộ ngưỡng `p95`/`p99` và ổn định tài nguyên.
- [ ] Kiểm thử Bảo mật (`mTLS`, chữ ký payload, Kill-Switch `< 5 s`, RBAC/ABAC `building_id`, TOTP MFA, `audit_logs` bất biến) đạt **0 lỗi Critical/High**.
- [ ] Tuyên bố **kênh thông báo bổ trợ (Supplementary Disclaimer)** đã được xác minh hiện diện trên 100% bề mặt Mobile App và Admin Portal.
- [ ] Dashboard CloudWatch (4-stage delivery metrics, DLQ depth, Gateway Online/Offline, Cert expiry alerts) và Runbook xử lý sự cố đã được kiểm chứng thực tế qua 1 buổi diễn tập (GameDay / Dry-Run Drill).

### 7.3. Phân loại Mức độ Nghiêm trọng Lỗi & Chính sách Chặn Phát hành (Defect Severity & Release Blocking Policy)

| Mức độ (Severity) | Định nghĩa trong bối cảnh Fire Alert Mobile System | Chính sách Chặn Phát hành (Release Policy) |
|---|---|---|
| **S0 – Safety / Blocker** | Phân loại sai `UNKNOWN_EVENT` thành `FIRE_ALARM`; mất sự kiện cháy im lặng (silent drop); phát push báo cháy giả từ `STALE_REPLAY > 300 s` hoặc trong `Maintenance Mode`; thiếu Supplementary Disclaimer; rò rỉ cảnh báo chéo `building_id`; lỗi xác thực `mTLS`/Kill-Switch không hoạt động. | **CHẶN PHÁT HÀNH TUYỆT ĐỐI (0 lỗi mở).** Phải sửa ngay và chạy lại toàn bộ regression liên quan. |
| **S1 – Critical** | Vi phạm ngưỡng latency mục tiêu (`Ingestion p95 > 500 ms`, `Processing p95 > 300 ms`, `Tier-1 Submit p95 > 1 s`); lỗi 1 provider làm nghẽn provider kia (vỡ Bulkhead); không phát hiện `GATEWAY_OFFLINE` sau `90 s`; crash ứng dụng Mobile khi mở từ trạng thái Terminated; sai lệch trạng thái trong 4-stage observability; lỗ hổng bảo mật High/Critical. | **CHẶN PHÁT HÀNH (0 lỗi mở).** Không được chuyển sang Pilot/Production. |
| **S2 – Major** | Lỗi chức năng trên Admin Portal không ảnh hưởng Hot Path (ví dụ lỗi xuất báo cáo CSV, bộ lọc lịch sử); hiển thị UI lệch nhỏ trên một số độ phân giải nhưng không che khuất nội dung cảnh báo hay nút ACK. | Được phép có tối đa `≤ 3` lỗi S2 đã có workaround rõ ràng, kế hoạch sửa trong sprint kế tiếp và **phải có phê duyệt bằng văn bản của Technical Lead & Product Owner**. |
| **S3 – Minor / Cosmetic** | Lỗi chính tả nhỏ không gây hiểu nhầm an toàn, khoảng cách/căn lề UI nhẹ. | Không chặn phát hành; đưa vào backlog bảo trì định kỳ. |

---

*Tài liệu này là đầu vào kiểm thử chính thức cho Phase 1 – Gate 1 Review. Không có mã nguồn kiểm thử nào được tạo trong giai đoạn này; toàn bộ test harness và test automation sẽ được triển khai tại thư mục `tests/` sau khi Gate 1 được phê duyệt.*
