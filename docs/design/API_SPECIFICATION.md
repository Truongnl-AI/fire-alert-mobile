# ĐẶC TẢ GIAO DIỆN LẬP TRÌNH ỨNG DỤNG (API SPECIFICATION)

- **Mã tài liệu:** `FAM-DES-BE-002` (Phase 1 – Detailed Design)
- **Dự án:** Fire Alert Mobile System (`FAM`)
- **Base URL (Trial/MVP – AWS `ap-southeast-1`):**
  - Gateway Ingestion Endpoint (mTLS bắt buộc): `https://ingest.fam.example.com/api/v1/gateway`
  - Mobile & Admin API Endpoint (TLS 1.3 + JWT): `https://api.fam.example.com/api/v1`
- **Người thực hiện:** Backend Engineer (`UADF-BE-001`)

---

## 1. Quy ước Chung, Headers & Mã Lỗi

### 1.1. Standard Headers

| Header | Áp dụng cho | Bắt buộc | Mô tả |
|---|---|---|---|
| `Content-Type` | Tất cả POST/PUT/PATCH | Có | `application/json; charset=utf-8` |
| `X-Correlation-Id` | Tất cả API | Khuyến nghị (Backend tự sinh UUIDv7 nếu thiếu) | Mã truy vết xuyên suốt từ Gateway/Mobile qua Backend, SQS, Push Worker và Audit Log |
| `Idempotency-Key` | Gateway Events, Receipt, ACK, Admin Mutating APIs | Có (với API tạo mới/chuyển trạng thái) | Khóa chống thực thi trùng lặp (UUIDv7 hoặc `source_event_id`) |
| `Authorization` | Mobile APIs & Admin APIs | Có (trừ Login/Refresh) | `Bearer <JWT_ACCESS_TOKEN>` |
| `X-MFA-Token` | Admin APIs nhạy cảm (Kill-Switch, Maintenance Mode, Manual `ALL_CLEAR`) | Có (khi thao tác nhạy cảm) | Mã xác thực TOTP/MFA còn hiệu lực |
| `X-Client-Cert-Fingerprint` | Gateway APIs (do ALB mTLS gắn sau khi xác thực TLS 1.3 mTLS) | Có (nội bộ ALB → Backend) | SHA-256 fingerprint của chứng chỉ X.509 client, khóa cứng `cert ↔ gateway_id ↔ building_id` |

### 1.2. Canonical Enums & Format Chuẩn
- **Timestamp:** Luôn là chuỗi ISO-8601 UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`).
- **`event_type`:** `FIRE_ALARM` | `PRE_ALARM` | `SUPERVISORY` | `FAULT_TROUBLE` | `TEST_DRILL` | `RESET_SILENCE` | `ALL_CLEAR` | `SYSTEM_HEARTBEAT` | `UNKNOWN_EVENT`
- **`delivery_status`:** `SUBMITTED_BY_BACKEND` | `ACCEPTED_BY_PUSH_PROVIDER` | `DELIVERED_TO_DEVICE_APP` | `ACKNOWLEDGED_BY_USER` | `FAILED_RETRYABLE` | `FAILED_PERMANENT` | `EXPIRED_TTL`
- **`role` (RBAC):** `SUPER_ADMIN` | `BUILDING_ADMIN` | `OPERATOR` | `END_USER`

### 1.3. Cấu trúc Phản hồi Lỗi Chuẩn (Standard Error Envelope)

```json
{
  "error": {
    "code": "GATEWAY_REVOKED",
    "message": "Gateway certificate or device has been revoked via Kill-Switch.",
    "correlation_id": "0193b5c0-7a8e-7000-8000-000000000001",
    "timestamp": "2026-12-11T10:15:00.123Z",
    "details": {}
  }
}
```

### 1.4. Bảng Mã Lỗi Chuẩn (Error Codes)

| HTTP Status | Error Code | Ý nghĩa & Hành động phía Client |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Payload sai schema hoặc thiếu trường bắt buộc (không retry vô hạn). |
| `401` | `UNAUTHORIZED` | JWT hết hạn/không hợp lệ hoặc thiếu chứng chỉ mTLS hợp lệ. |
| `403` | `FORBIDDEN` | Role RBAC hoặc phạm vi `building_id` (ABAC) không được phép. |
| `403` | `MFA_REQUIRED` | Thao tác nhạy cảm yêu cầu xác thực MFA hợp lệ (`X-MFA-Token`). |
| `403` | `GATEWAY_REVOKED` | Gateway đã bị vô hiệu hóa qua Instant Kill-Switch (`< 5s`). |
| `403` | `GATEWAY_CERT_MISMATCH` | `cert_fingerprint` không khớp cặp `(gateway_id, building_id)`. |
| `404` | `NOT_FOUND` | Không tìm thấy tài nguyên (`buildingId`, `incidentId`, `deliveryId`...). |
| `409` | `CONFLICT_STATE` | Xung đột trạng thái nghiệp vụ (VD: chuyển `ALL_CLEAR` khi sự cố đã đóng, hoặc TTL Maintenance > 4h). |
| `429` | `RATE_LIMITED` | Vượt ngưỡng gọi API (kèm header `Retry-After`). |
| `500` / `503` | `INTERNAL_ERROR` / `SERVICE_UNAVAILABLE` | Lỗi tạm thời máy chủ — Gateway giữ lại trong SQLite queue và retry với backoff. |

---

## 2. Gateway APIs (Outbound-Only mTLS)

### 2.1. `POST /api/v1/gateway/events`
Tiếp nhận sự kiện đã qua lọc Debounce `250ms` từ Edge Gateway hoặc Dry Contact Gateway Simulator.

- **Auth:** TLS 1.3 mTLS (`cert ↔ gateway_id ↔ building_id`)
- **Headers:** `X-Correlation-Id`, `Idempotency-Key` (= `source_event_id`)

**Request Body:**
```json
{
  "gateway_id": "gw-bldg01-main-01",
  "building_id": "bldg-01",
  "source_event_id": "0193b5c0-7a8e-7100-9abc-000000000101",
  "sequence_number": 1042,
  "occurred_at": "2026-12-11T10:14:58.250Z",
  "input_source": "DRY_CONTACT",
  "raw_channel_id": "CH1",
  "raw_signal_code": "FIRE_ALARM_ACTIVE",
  "signal_state": "ACTIVE",
  "floor_id": null,
  "zone_id": null,
  "is_replayed": false,
  "metadata": {
    "debounce_ms": 250,
    "wiring_mode": "NC_FAILSAFE",
    "power_source": "MAINS"
  }
}
```

**Response `202 Accepted` (Tiếp nhận mới hoặc đã xử lý an toàn):**
```json
{
  "status": "ACCEPTED",
  "raw_event_id": "raw-0193b5c0-7a90-7000-8000-000000000001",
  "normalized_event_type": "FIRE_ALARM",
  "processing_disposition": "DISPATCHED",
  "incident_id": "inc-0193b5c0-7a90-7000-8000-000000000009",
  "server_received_at": "2026-12-11T10:14:58.510Z",
  "correlation_id": "0193b5c0-7a8e-7000-8000-000000000001"
}
```
> Giá trị có thể có của `processing_disposition`: `DISPATCHED`, `DEDUP_SUPPRESSED`, `MAINTENANCE_CONVERTED_TO_DRILL`, `STALE_ARCHIVED`, `OUT_OF_ORDER_IGNORED`, `ROUTED_TO_OPS_REVIEW` (với `UNKNOWN_EVENT` / `FAULT_TROUBLE` / `SUPERVISORY`).

### 2.2. `POST /api/v1/gateway/heartbeat`
Nhịp tim định kỳ mỗi `30s` phục vụ giám sát kết nối (`GATEWAY_OFFLINE` sau `90s`) và đối chiếu trạng thái hiện tại của các kênh Dry Contact.

**Request Body:**
```json
{
  "gateway_id": "gw-bldg01-main-01",
  "building_id": "bldg-01",
  "sent_at": "2026-12-11T10:15:00.000Z",
  "uptime_seconds": 86420,
  "firmware_version": "1.0.0-mvp",
  "channel_states": {
    "CH1_FIRE_ALARM": "INACTIVE",
    "CH2_FAULT_TROUBLE": "INACTIVE",
    "CH3_SUPERVISORY": "INACTIVE",
    "CH4_RESET_SILENCE": "INACTIVE",
    "CH5_ENCLOSURE_TAMPER": "CLOSED"
  },
  "telemetry": {
    "power_source": "MAINS",
    "ups_battery_pct": 100,
    "active_wan": "ETHERNET",
    "lte_rssi_dbm": -78,
    "local_queue_depth": 0,
    "bounce_filtered_count": 3
  }
}
```

**Response `200 OK`:**
```json
{
  "status": "OK",
  "server_time": "2026-12-11T10:15:00.112Z",
  "heartbeat_interval_seconds": 30,
  "gateway_status": "ACTIVE"
}
```

---

## 3. Mobile APIs (`END_USER`, `OPERATOR`, `BUILDING_ADMIN`)

### 3.1. Xác thực (Authentication)
- **`POST /api/v1/mobile/auth/login`**: Đăng nhập bằng email/số điện thoại + mật khẩu (hoặc OTP). Trả về `access_token`, `refresh_token`, thông tin `user` (`role`, danh sách `building_ids`).
- **`POST /api/v1/mobile/auth/refresh`**: Cấp lại `access_token` mới từ `refresh_token` (có rotation).
- **`POST /api/v1/mobile/auth/logout`**: Thu hồi `refresh_token` và hủy kích hoạt push token trên thiết bị hiện tại.

### 3.2. Đăng ký Thiết bị & Push Token (`Devices/Token`)
- **`PUT /api/v1/mobile/devices/register`**
  - **Request:**
    ```json
    {
      "device_id": "dev-ios-998877",
      "platform": "IOS",
      "os_version": "18.1",
      "app_version": "1.0.0",
      "push_provider": "APNS",
      "push_token": "<apns_device_token_hex>",
      "locale": "vi-VN"
    }
    ```
  - **Response `200 OK`:** Trả về `device_id`, `token_status: "ACTIVE"`, `updated_at`.
- **`DELETE /api/v1/mobile/devices/{deviceId}`**: Gỡ liên kết thiết bị và vô hiệu hóa push token.

### 3.3. Cảnh báo Đang hoạt động & Lịch sử (`Active Alerts` & `History`)
- **`GET /api/v1/mobile/alerts/active?building_id=bldg-01`**
  - Trả về danh sách sự cố đang ở trạng thái `ACTIVE_FIRE`, `SILENCED`, hoặc `DRILL_ACTIVE` thuộc các tòa nhà người dùng có quyền xem (bao gồm `delivery_id`, `event_type`, `occurred_at`, `building_name`, `floor_id: null`, `zone_id: null`, `delivery_status`, `disclaimer`).
- **`GET /api/v1/mobile/alerts/history?building_id=bldg-01&limit=20&cursor=...`**
  - Trả về lịch sử cảnh báo theo phân trang cursor (chỉ hiển thị các sự kiện thuộc phạm vi người dùng được phép xem; không lộ `FAULT_TROUBLE` hay `UNKNOWN_EVENT` cho `END_USER`).

### 3.4. Xác nhận Nhận Push & Xác nhận Người dùng (`Receipt` & `ACK`)
- **`POST /api/v1/mobile/alerts/{deliveryId}/receipt`**
  - **Mục đích:** Cập nhật trạng thái giao nhận sang giai đoạn 3 (`DELIVERED_TO_DEVICE_APP`) khi app nhận được payload push (best-effort từ iOS NSE / Android FCM Service).
  - **Request:**
    ```json
    {
      "device_id": "dev-ios-998877",
      "received_at_device": "2026-12-11T10:15:01.450Z",
      "app_state": "BACKGROUND"
    }
    ```
  - **Response `200 OK`:** `{ "delivery_id": "...", "delivery_status": "DELIVERED_TO_DEVICE_APP", "recorded_at": "..." }`

- **`POST /api/v1/mobile/alerts/{deliveryId}/ack`**
  - **Mục đích:** Cập nhật trạng thái giao nhận sang giai đoạn 4 (`ACKNOWLEDGED_BY_USER`) khi người dùng bấm nút xác nhận đã đọc/đang sơ tán.
  - **Request:**
    ```json
    {
      "device_id": "dev-ios-998877",
      "acknowledged_at_device": "2026-12-11T10:15:12.800Z",
      "user_status": "EVACUATING"
    }
    ```
  - **Response `200 OK`:** `{ "delivery_id": "...", "delivery_status": "ACKNOWLEDGED_BY_USER", "recorded_at": "..." }`

### 3.5. Telemetry Sẵn sàng Thiết bị & Tự kiểm tra (`Readiness` & `Self-Test`)
- **`POST /api/v1/mobile/devices/{deviceId}/readiness`**
  - **Mục đích:** Gửi trạng thái sẵn sàng nhận cảnh báo của điện thoại (quyền thông báo, chế độ không làm phiền/Focus, tối ưu pin Android, quyền Critical/Time-Sensitive) để hiển thị trên Mobile & Admin Portal.
  - **Request:**
    ```json
    {
      "notification_permission_granted": true,
      "time_sensitive_enabled": true,
      "critical_alerts_enabled": false,
      "battery_optimization_exempt": true,
      "sound_enabled": true,
      "reported_at": "2026-12-11T10:00:00.000Z"
    }
    ```
- **`POST /api/v1/mobile/devices/{deviceId}/self-test`**
  - **Mục đích:** Người dùng tự gửi 1 thông báo thử nghiệm (`TEST_DRILL` cá nhân, rate-limit tối đa 3 lần/10 phút) tới đúng thiết bị của mình để kiểm tra chuông/push hoạt động bình thường.

---

## 4. Admin Portal APIs (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`)

> Mọi Admin API bắt buộc phân quyền RBAC + ABAC theo `building_id`. Các API đánh dấu **[MFA Required]** bắt buộc có header `X-MFA-Token` hợp lệ và ghi nhận bắt buộc vào Audit Log.

### 4.1. Quản lý Tòa nhà, Tầng, Khu vực (`Buildings / Floors / Zones`)
- `GET /api/v1/admin/buildings` (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`)
- `POST /api/v1/admin/buildings` (`SUPER_ADMIN`)
- `PATCH /api/v1/admin/buildings/{buildingId}` (`SUPER_ADMIN`, `BUILDING_ADMIN`)
- `GET /api/v1/admin/buildings/{buildingId}/floors` & `POST /api/v1/admin/buildings/{buildingId}/floors` (Sẵn sàng cấu trúc cho Phase 2)
- `GET /api/v1/admin/buildings/{buildingId}/zones` & `POST /api/v1/admin/buildings/{buildingId}/zones` (Sẵn sàng cấu trúc cho Phase 2)

### 4.2. Quản lý Edge Gateway & Instant Kill-Switch (`Gateways`)
- `GET /api/v1/admin/gateways?building_id=...`: Xem danh sách Gateway, `connectivity_status` (`ONLINE`/`OFFLINE`), `last_heartbeat_at`, trạng thái các kênh DI và telemetry UPS/4G.
- `POST /api/v1/admin/gateways` (`SUPER_ADMIN`, `BUILDING_ADMIN`): Đăng ký Gateway mới, gắn `cert_fingerprint ↔ gateway_id ↔ building_id` và bảng ánh xạ kênh (`channel_mappings`).
- `POST /api/v1/admin/gateways/{gatewayId}/kill-switch` **[MFA Required]** (`SUPER_ADMIN`, `BUILDING_ADMIN`):
  - **Mục đích:** Vô hiệu hóa tức thì (`< 5s`) một Gateway bị nghi ngờ xâm nhập hoặc gửi báo giả liên tục.
  - **Request:** `{ "reason": "Suspected physical tamper at Fire Control Room" }`
  - **Response `200 OK`:** `{ "gateway_id": "...", "status": "REVOKED", "revoked_at": "...", "effective_within_seconds": 5 }`
- `POST /api/v1/admin/gateways/{gatewayId}/restore` **[MFA Required]** (`SUPER_ADMIN`, `BUILDING_ADMIN`): Khôi phục trạng thái `ACTIVE` sau khi đã xoay chứng chỉ và kiểm tra hiện trường.

### 4.3. Chế độ Bảo trì / Diễn tập (`Maintenance / Drill Mode`) & `ALL_CLEAR`
- `POST /api/v1/admin/buildings/{buildingId}/maintenance-mode` **[MFA Required]** (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`):
  - **Request:**
    ```json
    {
      "mode": "TEST_DRILL",
      "ttl_minutes": 120,
      "reason": "Monthly FACP walk-test with Fire Contractor",
      "notify_drill_group_only": true
    }
    ```
  - **Quy tắc ràng buộc:** `ttl_minutes` mặc định **`120` (2h)**, tối đa cứng **`240` (4h)**. Hết hạn sẽ tự động quay về chế độ giám sát thật (`NORMAL`).
- `DELETE /api/v1/admin/buildings/{buildingId}/maintenance-mode` (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`): Tắt sớm chế độ bảo trì/diễn tập.
- `POST /api/v1/admin/incidents/{incidentId}/all-clear` **[MFA Required]** (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`):
  - **Mục đích:** Con người xác nhận thủ công kết thúc sự cố và tùy chọn phát thông báo `ALL_CLEAR` tới người dùng.

### 4.4. Quản lý Người dùng & Thiết bị (`Users / Devices`)
- `GET /api/v1/admin/users?building_id=...&role=...`
- `POST /api/v1/admin/users` & `PATCH /api/v1/admin/users/{userId}` (`SUPER_ADMIN`, `BUILDING_ADMIN`)
- `GET /api/v1/admin/devices/readiness?building_id=...`: Báo cáo tỷ lệ thiết bị sẵn sàng nhận cảnh báo (đã cấp quyền thông báo, token còn sống, bật Time-Sensitive).

### 4.5. Sự kiện & Báo cáo Giao nhận 4 Giai đoạn (`Events` & `4-Stage Delivery Reports`)
- `GET /api/v1/admin/events?building_id=...&event_type=...&from=...&to=...`: Tra cứu cả sự kiện đã chuẩn hóa và danh sách `UNKNOWN_EVENT` chờ xử lý.
- `GET /api/v1/admin/incidents/{incidentId}/delivery-report`:
  - **Response `200 OK`:**
    ```json
    {
      "incident_id": "inc-0193b5c0-7a90-7000-8000-000000000009",
      "building_id": "bldg-01",
      "event_type": "FIRE_ALARM",
      "activated_at": "2026-12-11T10:14:58.250Z",
      "summary": {
        "total_target_devices": 150,
        "SUBMITTED_BY_BACKEND": 150,
        "ACCEPTED_BY_PUSH_PROVIDER": 146,
        "DELIVERED_TO_DEVICE_APP": 132,
        "ACKNOWLEDGED_BY_USER": 98,
        "FAILED_RETRYABLE": 1,
        "FAILED_PERMANENT": 3,
        "EXPIRED_TTL": 0,
        "fallback_hook_triggered_count": 18
      },
      "by_platform": {
        "IOS": { "accepted": 82, "delivered": 75, "acknowledged": 58 },
        "ANDROID": { "accepted": 64, "delivered": 57, "acknowledged": 40 }
      }
    }
    ```

### 4.6. Nhật ký Kiểm toán (`Audit Logs`)
- `GET /api/v1/admin/audit-logs?building_id=...&actor_id=...&action=...&from=...&to=...` (`SUPER_ADMIN`, `BUILDING_ADMIN` trong phạm vi tòa nhà được phân công).
- Dữ liệu chỉ đọc (read-only), bất biến (append-only), bao gồm `correlation_id`, `actor_id`, `actor_role`, `action`, `target_id`, `before_state`, `after_state`, `source_ip`, `created_at`.
