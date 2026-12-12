# BÁO CÁO BẰNG CHỨNG KIỂM THỬ GATE 2 (GATE 2 QA EVIDENCE REPORT)

**Mã tài liệu:** `FAM-QA-S3`  
**Dự án:** Fire Alert Mobile System (`FAM`) – Trial/MVP (AWS `ap-southeast-1`)  
**Giai đoạn:** Phase 2 – Sprint 3 (Load/Reliability Verification & Gate 2 Readiness)  
**Ngày lập:** `2026-12-12`  
**Người thực hiện:** `UADF QA Engineer (UADF-QA-001)`  
**Tài liệu tham chiếu:** [`docs/design/TEST_STRATEGY.md`](./design/TEST_STRATEGY.md) (`FAM-DES-QA`), [`tests/README.md`](../tests/README.md)

> **Tuyên bố trung thực bằng chứng (UADF No-Fabrication Policy):** Báo cáo này tách bạch tuyệt đối giữa các hạng mục **`VERIFIED`** (đã thực thi thực tế và có kết quả đo lường trực tiếp), **`OBSERVED`** (đã kiểm tra sự tồn tại của artifact/mã nguồn), và **`PENDING_EXTERNAL`** (chưa thể thực thi trong môi trường cục bộ hiện tại do phụ thuộc Docker/PostgreSQL daemon, Flutter SDK, 5 thiết bị di động vật lý, AWS Staging và khảo sát hiện trường tòa nhà).

---

## 1. Tóm tắt Trạng thái Gate 2 (Executive Summary)

| Nhóm hạng mục kiểm thử | Trạng thái | Kết quả / Bằng chứng | Ghi chú chặn phát hành |
|---|---|---|---|
| **Backend Automated Functional & Security Suite (`sprint1.spec.ts`)** | `VERIFIED` | **12 / 12 tests PASS** (`1,244 ms`) | Đạt 100% kịch bản `SIM-01`..`SIM-08`, `FM-01`, `FM-02`, `FM-03`, `FM-04`, `FM-06` |
| **Backend Load & Reliability Benchmarks (`load-reliability.spec.ts`)** | `VERIFIED` | **3 / 3 benchmarks PASS** (`416 ms`) | Đạt toàn bộ ngưỡng `p95 ≤ 500 ms`, 1.000 thiết bị `≤ 10 s`, Alarm Storm 99/99 suppressed (`STORAGE_MODE=memory`) |
| **Backend TypeScript Typecheck (`tsc --noEmit`)** | `VERIFIED` | **PASS** (`exit code 0`) | 0 lỗi biên dịch kiểu trên `src/backend` |
| **Admin Portal & Gateway Artifacts** | `OBSERVED` | `src/admin-portal/dist` tồn tại; `src/gateway/node_modules` đã cài | Cần chạy E2E UI smoke test trên môi trường staging |
| **PostgreSQL 16 Migrations & `STORAGE_MODE=postgres` Integration** | `PENDING_EXTERNAL` | Chưa chạy trên DB daemon thật | Bắt buộc xác minh trước khi Pilot (`001`/`002` migrations + `ON CONFLICT` concurrency) |
| **Flutter Mobile App (`flutter analyze`, Native Swift NSE / Kotlin FMS)** | `PENDING_EXTERNAL` | `src/mobile/pubspec.yaml` tồn tại (`OBSERVED`), chưa có Flutter SDK trên máy chạy | Bắt buộc build & ký chứng chỉ APNs/FCM thật trước Pilot |
| **Ma trận 5 Thiết bị Di động Vật lý (`FM-05`)** | `PENDING_EXTERNAL` | Chưa thực thi trên phần cứng thật | **CHẶN PILOT/PRODUCTION** cho đến khi hoàn tất 5 máy thật (iOS + Pixel/Samsung/Xiaomi/Oppo) |
| **Khảo sát Hiện trường Tòa nhà & Xác nhận Nhà thầu PCCC (Phase 0.5)** | `PENDING_EXTERNAL` | Chưa có biên bản khảo sát thực địa | **CHẶN LẮP ĐẶT THẬT** (cách ly quang Dry Contact NO/NC, UPS, Dual-WAN 4G) |

**Khuyến nghị Gate 2:** **`CONDITIONAL PASS` cho hoàn tất Phase 2 Software Core (Trial/MVP)** — đủ bằng chứng tự động để chuyển sang giai đoạn **External Staging & Physical Device Verification**; **`BLOCKED` đối với Pilot/Production thực địa** cho đến khi đóng 100% các mục `PENDING_EXTERNAL`.

---

## 2. Bằng chứng Kiểm thử Đã Xác minh (`VERIFIED`)

### 2.1. Kết quả Thực thi Bộ Kiểm thử Tự động (Vitest `v3.2.7`)

- **Lệnh thực thi:** `Set-Location "D:\AI-DEVELOPMENT\Projects-AI\Fire Alram\src\backend"; npm test`
- **Tổng kết thực thi:** `Test Files 2 passed (2)` | `Tests 15 passed (15)` | `Duration 2.36s`
- **Kiểm tra kiểu TypeScript:** `npm run typecheck` (`tsc --noEmit`) → `exit code 0`.

### 2.2. Chi tiết Kết quả Load & Reliability Benchmarks (`src/backend/tests/load-reliability.spec.ts`)

| Benchmark | Kịch bản kiểm thử | Ngưỡng mục tiêu (`PROPOSED`) | Kết quả đo thực tế (`VERIFIED`) | Đánh giá |
|---|---|---|---|---|
| **Benchmark 1: Ingestion & Processing Latency** | Gửi 50 sự kiện có chữ ký HMAC hợp lệ qua `app.inject(...)` luân phiên 4 kênh (`CH1`, `CH2`, `CH3`, `CH5`) | `p95 ≤ 500 ms` (`p99 ≤ 1,500 ms`) | **`p50 = 0.30 ms`**, **`p95 = 1.42 ms`**, **`p99 = 29.77 ms`** | **PASS** |
| **Benchmark 2: 1,000-Device Fan-out & Tier-1 Priority** | Seed 1.000 thiết bị mô phỏng (20 Tier-1 `OPERATOR` + 980 Tier-2 `END_USER`; `501 APNS` + `499 FCM`), kích hoạt 1 `FIRE_ALARM` | Tier-1 batch đầu `≤ 1,000 ms`; 100% đạt `ACCEPTED_BY_PUSH_PROVIDER`; `totalSubmitMs ≤ 10,000 ms`; `0` duplicate | **`tier1BatchMs = 5.33 ms`** (20/20 Tier-1 accepted ngay batch 1), **`totalSubmitMs = 10.66 ms`**, **`1,000/1,000` accepted**, **`0` duplicates** | **PASS** |
| **Benchmark 3: Alarm Storm Stress** | Kích hoạt 100 tín hiệu `FIRE_ALARM` trùng lặp dồn dập trong `< 1 s` (1 gốc + 99 song song gồm Tier-1 exact & Tier-2 semantic) | Chặn `99/99` bản tin trùng, `1` incident/batch, `0` crash, tổng thời gian `≤ 1,000 ms` | **`elapsed = 14.14 ms`**, **`suppressed = 99/99`**, **`incidents = 1`**, **`deliveriesPerUser = 1`**, **`0` crash** | **PASS** |

> **Lưu ý Giới hạn Môi trường Đo lường (Measurement Caveat):** Các chỉ số trên được đo bằng Fastify `app.inject(...)` trên `STORAGE_MODE=memory` và `TrialMockPushAdapter` (không bao gồm độ trễ mạng Internet/TLS thực tế, PostgreSQL disk/network I/O, SQS HTTP call và APNs/FCM external RTT). Do đó, đây là bằng chứng xác nhận **hiệu năng lõi ứng dụng không có nút thắt cổ chai (zero application bottleneck)**; vẫn **bắt buộc** chạy lại Load Test trên AWS Staging (`ap-southeast-1`) trước khi Go-Live.

### 2.3. Tóm tắt Bao phủ Chức năng & Chế độ Lỗi (`src/backend/tests/sprint1.spec.ts` – 12/12 PASS)

- **`SIM-01` (4-Stage Delivery Observability & Disclaimer):** Xác minh đầy đủ 4 trạng thái `SUBMITTED_BY_BACKEND` → `ACCEPTED_BY_PUSH_PROVIDER` → `DELIVERED_TO_DEVICE_APP` (`/receipt`) → `ACKNOWLEDGED_BY_USER` (`/ack`), báo cáo Admin chính xác, và tuyên bố kênh thông báo bổ trợ hiện diện trên `/api/v1/mobile/alerts/active`.
- **`SIM-02` (Physical Debounce `250 ms`):** `DryContactDebouncer` lọc 100% nhiễu xung `< 250 ms` và chỉ phát 1 sự kiện khi ổn định `≥ 250 ms`.
- **`SIM-03` / `FM-02` (2-Tier Deduplication):** Chặn chính xác cả Tier-1 (`(gateway_id, source_event_id)`) và Tier-2 semantic trong cửa sổ `30 s` mà không gây spam push.
- **`SIM-04` / `FM-01A` (Heartbeat `30 s` & Watchdog `90 s`):** Phát hiện `GATEWAY_OFFLINE` sau `> 90 s`, chỉ tạo Ops alert và **tuyệt đối không** tạo `FIRE_ALARM`; tự phục hồi `ONLINE` (`GATEWAY_RECOVERED`) khi có heartbeat trở lại.
- **`SIM-05` / `FM-01B` (Hard Stale Replay Cutoff `> 300 s`):** Sự kiện cũ hơn `300 s` bị lưu `STALE_REPLAY` + Ops alert, **0** push gửi tới cư dân.
- **`SIM-06` / `FM-03` (`UNKNOWN_EVENT` Safety Guard):** Mã chưa ánh xạ luôn thành `UNKNOWN_EVENT`, **không bao giờ** thành `FIRE_ALARM`, **0** push cư dân.
- **`SIM-07` (Security, Anti-Replay, RBAC Freeze #4 & Instant Kill-Switch):** Chặn sai HMAC (`401`), sai cert fingerprint (`403`), replay `sequence_no` (`409`), `OPERATOR` gọi Kill-Switch/Maintenance (`403`), thiếu MFA (`403 MFA_REQUIRED`), và Kill-Switch thu hồi chặn ngay sự kiện kế tiếp (`403 GATEWAY_REVOKED`).
- **`SIM-08` (Maintenance Mode, `TEST_DRILL`, Out-of-Order `RESET_SILENCE` & `ALL_CLEAR`):** Từ chối Maintenance `> 4h` (`409`), Maintenance `2h` chuyển sang `TEST_DRILL` chặn push cư dân, `RESET_SILENCE` cũ bị bỏ qua (`OUT_OF_ORDER_IGNORED`), `RESET_SILENCE` hợp lệ chỉ chuyển `SILENCED` (không tự `ALL_CLEAR`), `OPERATOR` + MFA xác nhận `ALL_CLEAR` thành công.
- **`FM-04` / `FM-06` (Bulkhead Isolation, DLQ & Token Revocation):** Lỗi FCM không chặn APNs; hết 3 retry chuyển vào `fcmDlq` trong khi `apnsDlq` rỗng; token `410 Gone` / `UNREGISTERED` chuyển `FAILED_PERMANENT` ở lần thử 1 (0 retry) và vô hiệu hóa token (`INVALID`).

---

## 3. Hạng mục Chờ Môi trường Ngoài (`PENDING_EXTERNAL` – Bắt buộc trước Pilot/Production)

| Mã | Hạng mục `PENDING_EXTERNAL` | Lý do chưa chạy trong môi trường hiện tại | Tiêu chí đóng (Exit Criteria) | Chủ trì (Owner) |
|---|---|---|---|---|
| **`EXT-01`** | **PostgreSQL 16 Migrations & Runtime Integration** | Chưa khởi chạy Docker / RDS PostgreSQL 16 trong workspace cục bộ | Chạy thành công `001_initial_schema.sql`, `002_partitions_and_immutability.sql`, `001_trial_seed.sql` và toàn bộ Vitest suite ở chế độ `STORAGE_MODE=postgres` (xác minh `ON CONFLICT` idempotency, Outbox ACID, `audit_logs` immutability trigger). | `database_engineer` + `backend_engineer` + `qa_engineer` |
| **`EXT-02`** | **Flutter SDK Analysis, Unit Test & Native Build** | Chưa cài đặt Flutter SDK / Xcode / Android SDK trong môi trường agent | `flutter pub get`, `flutter analyze` (0 errors), `flutter test` pass; build thành công iOS (Swift `NotificationServiceExtension`) và Android (Kotlin `FirebaseMessagingService` với channel `fire_emergency_alerts`). | `frontend_engineer` + `qa_engineer` |
| **`EXT-03`** | **Ma trận 5 Thiết bị Di động Vật lý (`FM-05`)** | Yêu cầu phần cứng điện thoại thật + tài khoản Apple Developer / Firebase thật | Thực thi đủ 8 trạng thái (Foreground, Background, Terminated, Locked, DND/Focus, Mute, Battery/Doze, Offline 2p vs 6p) trên 5 máy thật: **iPhone (iOS 17+/18+), Google Pixel, Samsung OneUI, Xiaomi MIUI/HyperOS, Oppo ColorOS**, kèm video và đối chiếu 4-stage Admin Report. | `qa_engineer` + `frontend_engineer` |
| **`EXT-04`** | **AWS Staging (`ap-southeast-1`) E2E, Soak 24h & GameDay** | Cần phê duyệt chi phí & triển khai Terraform/CDK lên AWS account thật | Chạy Load Test (1.000–5.000 thiết bị) qua ALB + RDS + SQS thật, Soak Test 24h với heartbeat `30 s`, xác minh CloudWatch Alarms (`GATEWAY_OFFLINE`, `DLQ > 0`, Cert Expiry) và diễn tập GameDay. | `aws_engineer` + `qa_engineer` + `security_engineer` |
| **`EXT-05`** | **Khảo sát Hiện trường Tòa nhà (Phase 0.5 Site Survey)** | Phụ thuộc hiện trường tòa nhà thí điểm & nhà thầu PCCC | Hoàn tất [`SITE_SURVEY_CHECKLIST.md`](./SITE_SURVEY_CHECKLIST.md) và ký [`PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md`](./PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md) xác nhận Dry Contact cách ly quang 1 chiều, UPS và Dual-WAN 4G. | Product Owner / Ban Quản Lý / Nhà thầu PCCC |

---

## 4. Ghi nhận QA & Khuyến nghị Cải tiến Kỹ thuật (`OBSERVED`)

1. **`OBS-QA-01` – Ưu tiên Tier-1 tường minh ở tầng `OutboxEvent` (Mức độ: S2 – Khuyến nghị cho Sprint 4 / Production):**
   - *Quan sát:* Trong `NotificationService.createDeliveriesAndOutbox`, mọi `OutboxEvent` của sự kiện `FIRE_ALARM` hiện được gán chung `priority = 100`. Trên `MemoryRepository`, các thiết bị Tier-1 (`OPERATOR`) được gửi trong batch đầu tiên nhờ thứ tự chèn (insertion order), nhưng trên PostgreSQL thật với hàng nghìn thiết bị đăng ký ngẫu nhiên, cần đảm bảo thứ tự ưu tiên tuyệt đối theo vai trò.
   - *Khuyến nghị:* Gán `priority = 200` cho thiết bị thuộc `isPriorityResponder = true` (`OPERATOR` / `BUILDING_ADMIN` / `SUPER_ADMIN`) và `priority = 100` cho `END_USER` khi tạo `OutboxEvent`, để `claimPendingOutboxEvents` (`ORDER BY priority DESC, created_at ASC`) luôn đẩy nhóm phản ứng nhanh trước trong mọi tình huống.
2. **`OBS-QA-02` – Kiểm thử Đồng thời ở Tầng DB cho `Alarm Storm` (Mức độ: Thông tin / Kế hoạch `EXT-01`):**
   - *Quan sát:* Trên `MemoryRepository`, các kiểm thử chống trùng hoạt động ổn định cho 99 request song song sau bản tin khởi tạo; trên PostgreSQL thật, cần xác minh thêm kịch bản 100 request đến chính xác cùng 1 millisecond dựa vào ràng buộc `UNIQUE (gateway_id, source_event_id)` + `ON CONFLICT DO NOTHING` để bảo chứng không phát sinh lỗi `23505` chưa xử lý.

---

## 5. Kết luận Cổng Chất lượng Gate 2

- **Phần mềm lõi Phase 2 (Backend, Gateway Debouncer/Signer, Automated Verification & Load Benchmarks):** **`VERIFIED`** — 15/15 test tự động pass, 0 lỗi S0/S1 phát hiện trong phạm vi kiểm thử tự động, typecheck sạch.
- **Quyết định khuyến nghị:** Phê duyệt **`CONDITIONAL PASS`** để khép lại Phase 2 Development Sprint 3 và mở luồng triển khai kiểm thử môi trường ngoài (`EXT-01` → `EXT-05`). Giữ nguyên chính sách **chặn go-live Pilot/Production** cho tới khi toàn bộ 5 hạng mục `PENDING_EXTERNAL` được thực thi và ký xác nhận đầy đủ bằng chứng.
