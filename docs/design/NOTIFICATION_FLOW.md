# NOTIFICATION FLOW & NATIVE PUSH DESIGN – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-FE-03` (Task `FAM-DES-FE`)  
**Giai đoạn:** Phase 1 – Detailed Design (Phiên bản Trial/MVP)  
**Phụ trách:** UADF Frontend Engineer (`UADF-FE-001`)  
**Ngày cập nhật:** 2026-12-11  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1)  

> **Nguyên tắc Bắt buộc (`CONFIRMED`):**  
> 1. Push TTL & Stale Replay Window cố định ở mức mặc định **`300 s` (5 phút)**.  
> 2. Tuyệt đối **không đưa PII nhạy cảm** (tên cư dân, số căn hộ cụ thể, số điện thoại) vào APNs/FCM payload để bảo vệ quyền riêng tư trên Lock Screen và log trung gian.  
> 3. Tách bạch tuyệt đối 4 giai đoạn `delivery_status`: `SUBMITTED_BY_BACKEND` → `ACCEPTED_BY_PUSH_PROVIDER` → `DELIVERED_TO_DEVICE_APP` → `ACKNOWLEDGED_BY_USER` (cùng 3 trạng thái lỗi/hết hạn: `FAILED_RETRYABLE`, `FAILED_PERMANENT`, `EXPIRED_TTL`).  
> 4. Giai đoạn Trial sử dụng **APNs (`time-sensitive`) + FCM High-Priority**; không cam kết âm thanh/rung 100% khi OS chặn. Apple Critical Alerts và SMS/Voice Fallback được thiết kế sẵn **Extension Hook (`DEFERRED_FOR_TRIAL`)**.

---

## 1. Sơ đồ Luồng Giao nhận Thông báo End-to-End (Mermaid Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    participant ORCH as Backend Orchestrator & Workers
    participant DB as PostgreSQL (delivery_records)
    participant PROV as APNs (iOS) / FCM (Android)
    participant NAT as Native Push Layer (Swift NSE / Kotlin FMS)
    participant UI as Flutter UI (MOB-05)
    participant HOOK as Fallback Hook (SMS/Voice - Deferred)

    Note over ORCH,DB: Tier 1 (OPERATOR / BUILDING_ADMIN) dispatched before Tier 2 (END_USER)
    ORCH->>DB: Insert delivery_record (SUBMITTED_BY_BACKEND)
    ORCH->>PROV: Send Push (TTL = 300s, APNs time-sensitive / FCM HIGH)

    alt Provider Accepts (HTTP 200 / 202)
        PROV-->>ORCH: Return provider_message_id
        ORCH->>DB: Update status = ACCEPTED_BY_PUSH_PROVIDER
    else Token Invalid (APNs 410 Gone / FCM UNREGISTERED)
        PROV-->>ORCH: Permanent Error
        ORCH->>DB: Update status = FAILED_PERMANENT & Mark device token INVALID
    else Transient Error (429 / 5xx / Network)
        PROV-->>ORCH: Retryable Error
        ORCH->>DB: Update status = FAILED_RETRYABLE (SQS Backoff 1s->2s->4s->8s)
        Note over ORCH,DB: If now - gateway_observed_at > 300s -> Mark EXPIRED_TTL (Drop)
    end

    PROV->>NAT: Deliver Push Payload to Device
    Note over NAT: Check Stale TTL (now - gateway_observed_at <= 300s)

    alt Payload Fresh (<= 300s)
        NAT->>UI: Display OS Notification (Sound/Vibrate per OS policy)
        NAT-->>ORCH: Best-Effort HTTPS Beacon (DELIVERED_TO_DEVICE_APP)
        ORCH->>DB: Update status = DELIVERED_TO_DEVICE_APP
    else Payload Stale (> 300s)
        NAT->>UI: Suppress Alarm Sound / Show Info Banner if opened
        NAT-->>ORCH: Report EXPIRED_TTL (Client-side Stale)
    end

    UI->>UI: User Taps Notification -> Open MOB-05 & Fetch Live Incident
    UI->>ORCH: POST /api/v1/deliveries/{delivery_id}/ack
    ORCH->>DB: Update status = ACKNOWLEDGED_BY_USER

    opt Deferred Post-Trial Extension Hook (DEFERRED_FOR_TRIAL)
        ORCH-->>HOOK: If 0 OPERATOR ACK after 30s -> Trigger SMS/Voice Adapter
    end
```

---

## 2. Đặc tả Push Payload Chuẩn hóa (APNs & FCM)

### 2.1. APNs Payload Schema (iOS – Trial/MVP)

- **HTTP/2 Headers bắt buộc:**
  - `apns-push-type`: `alert`
  - `apns-priority`: `10` (giao ngay lập tức)
  - `apns-expiration`: `<unix_epoch_seconds(gateway_observed_at + 300)>` (TTL = 300 giây)
  - `apns-collapse-id`: `<alarm_event_id>` (chống hiển thị trùng cùng một sự kiện)
- **JSON Payload (Trial `time-sensitive`, không chứa PII):**

```json
{
  "aps": {
    "alert": {
      "title-loc-key": "FIRE_ALARM_TITLE",
      "loc-key": "FIRE_ALARM_BODY",
      "loc-args": ["Building A", "All Floors"]
    },
    "sound": "fam_alarm_28s.caf",
    "interruption-level": "time-sensitive",
    "mutable-content": 1,
    "relevance-score": 1.0
  },
  "fam": {
    "schema_version": "1.0",
    "correlation_id": "corr_9f8e7d6c",
    "alarm_event_id": "evt_01J...",
    "delivery_id": "dlv_01J...",
    "event_type": "FIRE_ALARM",
    "building_id": "bld_01",
    "building_name": "Building A",
    "floor_name": null,
    "zone_name": null,
    "gateway_observed_at": "2026-12-11T10:15:00Z",
    "expires_at": "2026-12-11T10:20:00Z",
    "is_drill": false
  }
}
```
- **Lưu ý `mutable-content: 1`:** Bắt buộc để iOS khởi chạy **Swift `NotificationServiceExtension`** nhằm kiểm tra Stale TTL (`expires_at`), bổ sung nhãn `[TEST / DIỄN TẬP]` nếu `event_type == TEST_DRILL`, và gửi best-effort delivery receipt beacon (`DELIVERED_TO_DEVICE_APP`).
- **Lưu ý `sound`:** Tệp `fam_alarm_28s.caf` đóng gói sẵn trong iOS App Bundle (độ dài ≤ 30 giây theo giới hạn của Apple).

### 2.2. FCM HTTP v1 Payload Schema (Android – Trial/MVP)

- **Nguyên tắc quan trọng (`VERIFIED`):** Sử dụng `data`-only payload kèm `android.priority = "HIGH"` để **Kotlin `FirebaseMessagingService.onMessageReceived()`** luôn kiểm soát được việc tạo Notification Channel `fire_emergency_alerts`, kiểm tra Stale TTL `300s` và gửi delivery receipt beacon. **Bắt buộc** luôn hiển thị Notification ngay trong `onMessageReceived()` đối với mọi tin `HIGH` priority để **không bị Google FCM deprioritize**.

```json
{
  "message": {
    "token": "<fcm_device_token>",
    "android": {
      "priority": "HIGH",
      "ttl": "300s",
      "collapse_key": "evt_01J..."
    },
    "data": {
      "schema_version": "1.0",
      "correlation_id": "corr_9f8e7d6c",
      "alarm_event_id": "evt_01J...",
      "delivery_id": "dlv_01J...",
      "event_type": "FIRE_ALARM",
      "building_id": "bld_01",
      "building_name": "Building A",
      "floor_name": "",
      "zone_name": "",
      "gateway_observed_at": "2026-12-11T10:15:00Z",
      "expires_at": "2026-12-11T10:20:00Z",
      "is_drill": "false",
      "channel_id": "fire_emergency_alerts"
    }
  }
}
```

### 2.3. Quy tắc Ánh xạ `event_type` sang Notification Channel / Âm thanh

| `event_type` | Android Channel ID | Mức độ ưu tiên & Âm thanh (Android) | iOS Interruption Level & Sound (Trial) |
|---|---|---|---|
| `FIRE_ALARM` | `fire_emergency_alerts` | `IMPORTANCE_HIGH`, custom `fam_alarm.mp3` (`USAGE_ALARM`), rung mạnh | `time-sensitive`, `fam_alarm_28s.caf` |
| `TEST_DRILL` | `fire_drill_alerts` | `IMPORTANCE_HIGH`, âm thanh diễn tập khác biệt, tiền tố `[TEST / DIỄN TẬP]` | `time-sensitive`, âm thanh diễn tập, tiền tố `[TEST / DIỄN TẬP]` |
| `PRE_ALARM` / `SUPERVISORY` / `FAULT_TROUBLE` | `operator_technical_alerts` | `IMPORTANCE_HIGH` (chỉ gửi `OPERATOR`/`BUILDING_ADMIN`) | `time-sensitive` (chỉ gửi `OPERATOR`/`BUILDING_ADMIN`) |
| `ALL_CLEAR` / `RESET_SILENCE` | `general_status_updates` | `IMPORTANCE_DEFAULT`, âm thanh chuẩn, không gây giật mình | `active`, âm thanh mặc định |
| `SYSTEM_HEARTBEAT` / `UNKNOWN_EVENT` | Không gửi `END_USER` | `UNKNOWN_EVENT` chỉ gửi `operator_technical_alerts` tới `OPERATOR`/`SUPER_ADMIN` | Tương ứng Android |

---

## 3. Hành vi Xử lý tại Native Layer (Swift & Kotlin) Theo Trạng thái Thiết bị

### 3.1. Ma trận Xử lý Native (Swift `NotificationServiceExtension` & Kotlin `FirebaseMessagingService`)

| Trạng thái thiết bị / App | iOS Native Layer (Swift) | Android Native Layer (Kotlin) |
|---|---|---|
| **Foreground** | `UNUserNotificationCenterDelegate.userNotificationCenter(_:willPresent:)` nhận payload → chuyển ngay vào Flutter qua MethodChannel/EventChannel → mở thẳng `MOB-05`, kích hoạt âm thanh lặp trong app (`AVAudioSession` category `.playback`) và Haptics + gửi receipt beacon. | `FirebaseMessagingService.onMessageReceived()` kiểm tra app foreground → phát sự kiện sang Flutter → mở `MOB-05`, phát âm thanh lặp trên `AudioAttributes.USAGE_ALARM` và rung + vẫn hiển thị notification hệ thống để đảm bảo không bỏ lỡ. |
| **Background** | `NotificationServiceExtension.didReceive(_:withContentHandler:)` chạy độc lập (giới hạn ~24MB RAM, timeout ~30s): kiểm tra `expires_at`, định dạng nội dung, gọi nhanh `POST /receipt` (timeout ngắn 3s, best-effort), sau đó gọi `contentHandler(bestAttemptContent)` để iOS hiện banner + phát `fam_alarm_28s.caf`. | `FirebaseMessagingService.onMessageReceived()` chạy trong wake-lock ngắn của FCM High-Priority: kiểm tra `expires_at`, tạo Notification trên channel `fire_emergency_alerts` (Heads-up + `USAGE_ALARM` + rung), gửi bất đồng bộ `POST /receipt` (WorkManager Expedited nếu lỗi mạng tạm thời). |
| **Terminated (Force-Quit / Killed)** | **Alert Push vẫn hiển thị được** nhờ OS + `NotificationServiceExtension` (không khởi chạy Flutter/Dart engine để tránh vượt RAM). Khi người dùng chạm notification → Cold-start Flutter với `initial_alert_payload` → mở `MOB-05`. | **Stock Android:** FCM High-Priority đánh thức `FirebaseMessagingService` thuần Kotlin (không khởi động Dart VM) → hiển thị Notification ngay lập tức. **Force Stop từ Settings / OEM Kill chưa cấp Auto-start:** FCM bị chặn cho tới khi mở lại app (được cảnh báo trước tại `MOB-03`). |
| **Locked Screen** | Hiển thị Alert trên Lock Screen (nếu user không tắt). Không sử dụng Full-Screen Intent; chạm vào thông báo → mở khóa → vào `MOB-05`. | Đặt `VISIBILITY_PUBLIC` (không có PII). Nếu `Build.VERSION.SDK_INT >= 34` kiểm tra `canUseFullScreenIntent()`: nếu `true` đính kèm `setFullScreenIntent(...)` mở Activity cảnh báo; nếu `false` (chưa cấp quyền hoặc bị Google Play hạn chế) → **graceful fallback** về Heads-up Notification `IMPORTANCE_HIGH` + `USAGE_ALARM`. |
| **DND / Focus Mode / Silent Mode** | `time-sensitive` vượt Focus/DND (nếu user cho phép), **KHÔNG vượt Mute Switch**. Không cố bypass bằng kỹ thuật không chính thống. | Nếu user bật "Override Do Not Disturb" cho channel `fire_emergency_alerts` thì vượt DND; nếu không, OS áp dụng quy tắc DND/Silent hiện tại của máy. |

---

## 4. Cơ chế Delivery Receipt Beacon (`DELIVERED_TO_DEVICE_APP`) & User ACK (`ACKNOWLEDGED_BY_USER`)

### 4.1. Delivery Receipt Beacon (`DELIVERED_TO_DEVICE_APP` – Best-Effort Telemetry)
- **Endpoint đề xuất (`PROPOSED`):** `POST /api/v1/deliveries/{delivery_id}/receipt`
- **Payload tối giản:** `{ "delivery_id": "...", "alarm_event_id": "...", "device_id": "...", "received_at_client": "2026-12-11T10:15:02Z", "app_state": "BACKGROUND" }`
- **Ràng buộc kỹ thuật bắt buộc:**
  - Trên **iOS `NotificationServiceExtension`**: Đặt HTTP timeout cứng **≤ 3 giây**, sử dụng `URLSession` gọn nhẹ (không nạp thư viện nặng), đọc token thiết bị từ **App Group Shared Keychain**. Nếu request timeout hoặc lỗi mạng, **vẫn phải gọi `contentHandler()` ngay lập tức** để không bao giờ làm trễ việc hiển thị cảnh báo cháy.
  - Trên **Android `FirebaseMessagingService`**: **Hiển thị Notification trước tiên**, sau đó mới gửi beacon bất đồng bộ để không làm chậm 1 mili-giây nào việc báo động cho người dùng.
  - Phản ánh trung thực trên Admin Portal (`ADM-06`): Ghi chú rõ `DELIVERED_TO_DEVICE_APP` là **best-effort telemetry** (một số thiết bị iOS có thể không kịp gửi beacon do giới hạn năng lượng nhưng vẫn đã hiện thông báo).

### 4.2. User Acknowledgement (`ACKNOWLEDGED_BY_USER`)
- **Kích hoạt:** Khi người dùng mở `MOB-05` và bấm nút lớn **`TÔI ĐÃ BIẾT (XÁC NHẬN)`**.
- **Endpoint đề xuất (`PROPOSED`):** `POST /api/v1/deliveries/{delivery_id}/ack` (hoặc theo `alarm_event_id` nếu người dùng vào từ `MOB-04` khi push bị rơi).
- **Idempotency & Offline Queue:**
  - Nếu người dùng bấm ACK lúc mạng chập chờn, app lưu trạng thái `PENDING_ACK` vào local storage và tự retry ngay khi mạng ổn định; Backend xử lý idempotent theo `(alarm_event_id, user_id, device_id)` để không ghi trùng.

---

## 5. Vòng đời Push Token (Refresh & Invalidation)

1. **Đăng ký & Cập nhật (Token Refresh):**
   - Mỗi khi khởi động app (sau đăng nhập), nhận callback `didRegisterForRemoteNotificationsWithDeviceToken` (iOS) hoặc `FirebaseMessagingService.onNewToken` (Android), client so sánh với token đã lưu cục bộ; nếu thay đổi hoặc quá 24 giờ chưa heartbeat, gọi `PUT /api/v1/devices/{device_id}/push-token` kèm `readiness_telemetry`.
2. **Thu hồi chủ động (Logout / Đổi tài khoản):**
   - Khi người dùng bấm Đăng xuất ở `MOB-07`, app gọi `DELETE /api/v1/devices/{device_id}/push-token` để ngừng gắn thiết bị với tòa nhà, tránh gửi nhầm cảnh báo cháy cho chủ máy mới.
3. **Vô hiệu hóa tự động từ Backend (Provider Feedback):**
   - Khi APNs trả `410 Gone` / `BadDeviceToken` hoặc FCM trả `UNREGISTERED` / `INVALID_ARGUMENT`: Worker cập nhật `delivery_records.status = FAILED_PERMANENT` và đánh dấu `mobile_devices.token_status = INVALID`.
   - Khi thiết bị mở lại `MOB-04` hoặc `ADM-05` hiển thị danh sách Readiness, hệ thống phát hiện `token_status = INVALID` để tự động xin cấp lại token mới hoặc nhắc người dùng.

---

## 6. Xử lý Stale TTL (`300s`) Ở Cả Tầng Provider và Tầng Client UI

Để tránh tình trạng thiết bị vừa bật máy lại sau 2 tiếng mất mạng bị kêu còi báo cháy giả từ một sự cố đã kết thúc:
1. **Tầng Push Provider (Chặn từ gốc):** Mọi push gửi ra đều đặt `apns-expiration = gateway_observed_at + 300s` (iOS) và `android.ttl = "300s"` (Android). Nếu thiết bị offline quá 5 phút, APNs/FCM tự hủy gói tin.
2. **Tầng Native Client (Phòng thủ lớp 2):** Khi Swift NSE hoặc Kotlin FMS nhận được payload, tính `age = now_utc - gateway_observed_at`.
   - Nếu `age > 300s` (do lệch đồng hồ mạng hoặc trễ hàng đợi): **Không phát âm thanh báo động lớn**, chuyển thành thông báo mức thường (*"Sự kiện đã phát sinh hơn 5 phút trước – Chạm để xem trạng thái mới nhất"*) và gửi telemetry `EXPIRED_TTL` nếu có thể.
3. **Tầng Flutter UI (`MOB-05`):** Khi người dùng mở `MOB-05` cho sự kiện có `age > 300s`, màn hình tự động hiển thị **Stale Banner** và gọi API `GET /api/v1/alerts/{alarm_event_id}` để đối chiếu trạng thái thực tế (`ACTIVE` hay đã `CLEARED`).

---

## 7. Extension Hooks Cho Giai đoạn Post-Trial (`DEFERRED_FOR_TRIAL`)

Hệ thống giữ sẵn các điểm mở rộng sạch ở cả Client và Contract để kích hoạt sau khi hoàn tất phê duyệt pháp nhân/ngân sách, **chưa kích hoạt ở bản Trial/MVP**:

| Hook / Khả năng | Trạng thái | Thiết kế sẵn trong Phase 1 (`PROPOSED`) | Điều kiện kích hoạt Post-Trial |
|---|---|---|---|
| **Apple Critical Alerts** (`com.apple.developer.usernotifications.critical-alerts`) | `DEFERRED_FOR_TRIAL` | - Backend APNs adapter có feature flag `enable_ios_critical_alerts` (mặc định `false`) để chuyển `aps.sound` sang dictionary `{ "critical": 1, "name": "fam_alarm_28s.caf", "volume": 1.0 }` và `interruption-level: "critical"`.<br>- Mobile `MOB-03` có slot kiểm tra quyền `.criticalAlert` ẩn theo flag. | Có pháp nhân nộp hồ sơ & được Apple chính thức phê duyệt entitlement + người dùng đồng ý cấp quyền. |
| **SMS / Automated Voice Call Fallback** | `DEFERRED_FOR_TRIAL` | - Backend Orchestrator định nghĩa sẵn interface `NotificationChannelAdapter` (tách khỏi Push Worker).<br>- Khi sự cố `FIRE_ALARM` không nhận được bất kỳ `ACKNOWLEDGED_BY_USER` nào từ nhóm `OPERATOR` sau **`30 s`** (tham số cấu hình theo tòa nhà), Orchestrator phát sự kiện sang `Fallback Hook Worker`.<br>- `ADM-06` (Delivery Report) đã dự phòng cột `Fallback Channel Status` (ẩn ở Trial). | Chốt ngân sách viễn thông, nhà cung cấp SMS Brandname/SIP Voice tại Việt Nam và hạn mức TPS/CPS. |
