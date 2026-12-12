# BASIC DESIGN – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-003`  
**Giai đoạn:** Phase 1 – Detailed Design  
**Ngày tạo:** 2026-12-11  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1)

---

## 1. Phân rã Module Chức năng (Functional Decomposition)

Hệ thống được tổ chức thành **7 module nghiệp vụ lõi** bên trong Backend Modular Monolith, phối hợp với **Edge Gateway**, **Mobile App** và **Admin Portal**:

| Module | Trách nhiệm chính | Dữ liệu sở hữu chính |
|---|---|---|
| `1. Ingestion & Gateway Module` | Tiếp nhận sự kiện từ Gateway (`mTLS`), xác thực chữ ký/nonce/sequence, ghi `raw_integration_events`, nhận `SYSTEM_HEARTBEAT`, chạy Heartbeat Watchdog phát hiện `GATEWAY_OFFLINE` (90s) | `gateways`, `raw_integration_events` |
| `2. Event Processing & Incident Module` | Ánh xạ mã sự kiện sang Canonical Event Taxonomy, chống trùng lặp 2 tầng (30s fallback), quản lý vòng đời sự cố (`ACTIVE` → `ACKNOWLEDGED` → `CLEARED`), kiểm tra Maintenance Mode & Stale Window (300s), ghi `outbox_events` | `normalized_alarm_events`, `alarm_incidents`, `outbox_events` |
| `3. Building & Topology Module` | Quản lý tòa nhà, tầng, zone, ánh xạ kênh Dry Contact / địa chỉ báo cháy sang tên dễ hiểu, quản lý cấu hình ngưỡng theo tòa nhà | `buildings`, `floors`, `zones`, `gateway_channel_mappings` |
| `4. Identity, RBAC & Device Module` | Xác thực người dùng (`JWT`), MFA (TOTP) cho `SUPER_ADMIN`/`BUILDING_ADMIN`/`OPERATOR`, phân quyền RBAC+ABAC cô lập theo `building_id`, quản lý đăng ký thiết bị, Push Token & Device Readiness Telemetry | `users`, `user_building_assignments`, `mobile_devices` |
| `5. Notification Orchestrator Module` | Outbox Relay đọc `outbox_events` → phân giải danh sách đích theo 2 tầng ưu tiên (Tier 1: `OPERATOR`/`BUILDING_ADMIN`, Tier 2: `END_USER`) → tạo `notification_dispatch_batches` & `delivery_records` → đẩy vào `SQS APNs` và `SQS FCM` → nhận Delivery Receipt & User ACK | `notification_dispatch_batches`, `delivery_records` |
| `6. Monitoring & Audit Module` | Ghi `audit_logs` bất biến cho mọi thao tác cấu hình & sự kiện nhạy cảm; cung cấp Health/Metrics APIs, Synthetic Canary test endpoint và Gateway Instant Kill-Switch | `audit_logs` |
| `7. Admin & Mobile BFF APIs` | Cung cấp REST APIs chuẩn hóa cho Mobile App (Auth, Profile, Active Alerts, History, Receipt/ACK, Self-Test) và Web Admin Portal (Dashboard, CRUD, Drill/Maintenance Mode, Delivery Reports) | Truy cập read/write qua service layer các module trên |

---

## 2. Giao diện Tương tác Giữa Các Thành Phần (Component Interfaces)

| Giao diện | Giao thức | Cơ chế xác thực | Hướng kết nối |
|---|---|---|---|
| `FACP` → `Edge Gateway` | Dry Contact (NO/NC) cách ly quang | Vật lý (tủ khóa + Tamper Switch) | **1 chiều (Read-Only)** |
| `Edge Gateway` → `Backend` | HTTPS REST (`TLS 1.3`) | `mTLS` X.509 per-device + HMAC/ECDSA payload signature | **Outbound-Only từ Gateway** |
| `Backend` → `APNs` / `FCM` | HTTP/2 (APNs) / HTTPS REST v1 (FCM) | APNs `.p8` Auth Key / FCM Service Account OAuth2 | Outbound từ Worker |
| `Mobile App` ↔ `Backend` | HTTPS REST (`TLS 1.3`) + SSE/WebSocket (khi foreground) | OAuth2/JWT + Device ID binding | Client → Server |
| `Admin Portal` ↔ `Backend` | HTTPS REST (`TLS 1.3`) | JWT + bắt buộc **TOTP MFA** cho Admin/Operator | Client → Server |

---

## 3. Quy tắc Xử lý Ngoại lệ & Chế độ Suy giảm (Degraded Mode Design)

1. **Mất Internet tại tòa nhà:** FACP gốc hoạt động 100% bình thường. Gateway lưu sự kiện vào bộ đệm cục bộ (SQLite/ring buffer); Backend sau 90s không thấy heartbeat sẽ chuyển trạng thái Gateway sang `OFFLINE` và bắn cảnh báo vận hành. Khi mạng phục hồi, sự kiện quá `300 s` chỉ ghi lịch sử (`STALE_REPLAY`), không bắn push báo cháy gây hoảng loạn.
2. **Lỗi 1 Push Provider (ví dụ FCM lỗi 5xx/429):** Chỉ `SQS FCM` kích hoạt retry exponential backoff (`1s → 2s → 4s → 8s`) và đẩy DLQ nếu quá ngưỡng; `SQS APNs` vẫn gửi iOS bình thường không bị ảnh hưởng.
3. **Sự kiện không xác định (`UNKNOWN_EVENT`):** Ghi toàn bộ payload vào `raw_integration_events`, đánh dấu `UNKNOWN_EVENT`, cảnh báo `OPERATOR`/`SUPER_ADMIN` để kiểm tra kỹ thuật; **tuyệt đối không** phát cảnh báo cháy tới `END_USER`.
4. **Chế độ Bảo trì (Maintenance Mode):** Khi BQL bật Maintenance Mode (bắt buộc MFA, TTL mặc định 2 giờ), sự kiện từ Gateway vẫn được ghi đầy đủ vào `raw_integration_events` và đánh dấu `SUPPRESSED_MAINTENANCE`, không bắn push tới cư dân; hết TTL tự động tắt và ghi Audit Log.
5. **Nghi ngờ Gateway bị xâm nhập:** `SUPER_ADMIN`/`BUILDING_ADMIN` kích hoạt **Instant Kill-Switch** thu hồi chứng chỉ/vô hiệu hóa `gateway_id` trên Backend có hiệu lực `< 5 giây`, chặn mọi sự kiện giả mạo từ Gateway đó.
