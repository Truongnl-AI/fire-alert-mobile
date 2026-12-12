# Fire Alert Mobile (FAM) – Flutter Mobile App + Native Push Layer (Trial/MVP)

Ứng dụng di động **Fire Alert Mobile (FAM)** thuộc giai đoạn Phase 2 Sprint 2 (`FAM-DEV-005B`), kết nối trực tiếp với Backend Sprint 1 (`src/backend/src/routes/mobile.routes.ts`).

> **Tuyên bố An toàn Bổ trợ (Bắt buộc):**
> - Ứng dụng di động **chỉ là kênh thông báo bổ trợ (supplementary notification channel)**, **không thay thế** hệ thống báo cháy kiểm định (FACP), còi/đèn và quy trình sơ tán tại tòa nhà.
> - Ứng dụng **không cam kết 100%** phát âm thanh/rung/giao nhận khi iOS (nút gạt Im lặng khi chưa có Apple Critical Alerts), Android (DND, tối ưu pin OEM) hoặc mạng di động chặn thông báo.

---

## 1. Cấu trúc Thư mục

```text
src/mobile/
├── pubspec.yaml
├── README.md
├── lib/
│   ├── main.dart                                   # Entrypoint, routing & deep-link MOB-05
│   ├── config/app_config.dart                      # API URL, ANDROID_EMERGENCY_CHANNEL_ID, STALE_TTL_SECONDS=300
│   ├── models/fam_models.dart                      # 9 canonical EventType, 4+3 DeliveryStatus, models
│   ├── services/
│   │   ├── api_client.dart                         # Typed HTTP client cho 9 endpoints /api/v1/mobile/*
│   │   └── push_service.dart                       # Flutter <-> Native MethodChannel/EventChannel bridge
│   ├── state/app_state.dart                        # Session, Disclaimer, Device, Readiness, Alerts state
│   └── screens/
│       ├── onboarding_disclaimer_screen.dart       # MOB-01: Supplementary Safety Disclaimer
│       ├── login_screen.dart                       # MOB-02: Login + Device Registration
│       ├── alert_readiness_screen.dart             # MOB-03: Readiness, DND/Mute Warning, OEM Battery, Self-Test
│       ├── home_status_screen.dart                 # MOB-04: Building Status & Pull-to-refresh Sync
│       ├── emergency_alert_screen.dart             # MOB-05: FIRE_ALARM vs [TEST / DIỄN TẬP], Stale >300s, ACK >=56dp
│       ├── alert_history_screen.dart               # MOB-06: Chronological Notification History
│       └── profile_settings_screen.dart            # MOB-07: Profile, Device Token Status, Logout
├── ios/
│   ├── Runner/AppDelegate.swift                    # MethodChannel com.fam.firealert/push + Keychain sync
│   ├── Shared/FamKeychainStore.swift               # Shared App Group Keychain (group.com.fam.firealert)
│   └── NotificationServiceExtension/
│       └── NotificationService.swift               # APNs mutable-content: 1, 24MB/3s budget, receipt beacon
└── android/app/src/main/kotlin/com/fam/firealert/
    ├── MainActivity.kt                             # MethodChannel com.fam.firealert/push + canUseFullScreenIntent()
    ├── FamSecurePushStore.kt                       # AndroidX EncryptedSharedPreferences (AES256_GCM / AES256_SIV)
    └── FamFirebaseMessagingService.kt              # FCM High-Priority data-only, fire_emergency_alerts, Android 14+ fallback
```

---

## 2. Yêu cầu Môi trường (Prerequisites)

- **Flutter SDK:** `>= 3.19.0` (Dart `>= 3.3.0`)
- **Android:** Android Studio + Android SDK API 34+ (khuyến nghị kiểm thử trên máy thật Xiaomi/Samsung/Oppo/Vivo để kiểm chứng OEM Battery Optimization và Android 14+ `canUseFullScreenIntent()`)
- **iOS:** macOS + Xcode 15+ + Apple Developer Account (bắt buộc chạy trên **iPhone thật** vì Simulator không hỗ trợ APNs đầy đủ cho Notification Service Extension)
- **Backend Sprint 1:** Chạy local hoặc staging (`src/backend`), mặc định `http://10.0.2.2:3000` (Android Emulator).

---

## 3. Khởi tạo Project Platform & Cài đặt Thư viện

Vì thư mục `src/mobile` hiện chứa mã nguồn Flutter core + Native Push Layer chuẩn hóa (chưa đóng gói các tệp boilerplate nặng của Xcode/Gradle), thực hiện các bước sau trước khi build lên máy thật:

```bash
cd "src/mobile"
flutter create --org com.fam --project-name fire_alert_mobile --platforms=android,ios .
flutter pub get
```

> **Lưu ý:** Khi chạy `flutter create .`, giữ nguyên toàn bộ các tệp đã tạo sẵn trong `lib/`, `pubspec.yaml`, `ios/NotificationServiceExtension/NotificationService.swift`, và `android/app/src/main/kotlin/com/fam/firealert/FamFirebaseMessagingService.kt`.

---

## 4. Hướng dẫn Cấu hình & Build trên Thiết bị Thật

### 4.1. Android (FCM High-Priority, EncryptedSharedPreferences & OEM Battery Testing)
1. Tải tệp `google-services.json` từ Firebase Console đặt vào `android/app/google-services.json`.
2. Thêm dependencies vào `android/app/build.gradle`:
   - `com.google.firebase:firebase-messaging`
   - `androidx.core:core-ktx`
   - `androidx.security:security-crypto:1.1.0-alpha06` (cho `FamSecurePushStore.kt` – `EncryptedSharedPreferences`)
3. Đăng ký `FamFirebaseMessagingService` trong `android/app/src/main/AndroidManifest.xml`:
   ```xml
   <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
   <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />

   <service
       android:name="com.fam.firealert.FamFirebaseMessagingService"
       android:exported="false">
       <intent-filter>
           <action android:name="com.google.firebase.MESSAGING_EVENT" />
       </intent-filter>
   </service>
   ```
4. Chạy trên máy Android thật (trỏ về IP LAN/Staging của Backend):
   ```bash
   flutter run --dart-define=FAM_API_BASE_URL=http://<BACKEND_LAN_IP>:3000
   ```
5. Kiểm thử trên máy thật:
   - Mở `MOB-03` → cấp quyền Notification → kiểm tra kênh `fire_emergency_alerts` → tắt tối ưu pin OEM → bấm **Gửi cảnh báo thử nghiệm (Self-Test Alert)**.
   - Thử trên Android 14+ cả 2 trường hợp: đã cấp và từ chối `USE_FULL_SCREEN_INTENT` để xác nhận graceful fallback sang Heads-up Notification.

### 4.2. iOS (APNs `time-sensitive`, Shared Keychain & `NotificationServiceExtension`)
1. Mở `ios/Runner.xcworkspace` trong Xcode.
2. Bật Capabilities cho target **Runner**:
   - **Push Notifications**
   - **Time Sensitive Notifications**
   - **App Groups** (`group.com.fam.firealert`)
   - **Keychain Sharing** (`group.com.fam.firealert`)
3. Tạo thêm target **Notification Service Extension** trong Xcode, bật cùng **App Groups** và **Keychain Sharing** (`group.com.fam.firealert`), gắn `ios/NotificationServiceExtension/NotificationService.swift`, và bật **Target Membership** cho `ios/Shared/FamKeychainStore.swift` trên cả 2 target (**Runner** và **NotificationServiceExtension**).
4. Thêm tệp âm thanh `fam_alarm_28s.caf` (độ dài ≤ 30 giây) vào App Bundle của `Runner`.
5. Chạy trên iPhone thật:
   ```bash
   flutter run --dart-define=FAM_API_BASE_URL=https://<BACKEND_HTTPS_URL>
   ```
6. **Ghi chú Apple Critical Alerts (`DEFERRED_FOR_TRIAL`):**
   - Ở giai đoạn Trial/MVP, `AppConfig.enableIosCriticalAlerts = false`.
   - Khi iPhone gạt nút Im lặng (Mute Switch), thông báo `time-sensitive` sẽ **không phát âm thanh**. Extension hook đã được giữ sẵn trong `PushService.requestAppleCriticalAlertsHook()` và `NotificationService.swift` cho giai đoạn Post-Trial sau khi được Apple cấp entitlement chính thức.

---

## 5. Khớp nối Hợp đồng API với Backend Sprint 1 (`VERIFIED`)

| Chức năng | Endpoint Backend Sprint 1 |
|---|---|
| Đăng nhập | `POST /api/v1/mobile/auth/login` |
| Đăng ký thiết bị | `POST /api/v1/mobile/devices/register` |
| Báo cáo Readiness | `POST /api/v1/mobile/devices/readiness` |
| Lấy cảnh báo đang hoạt động | `GET /api/v1/mobile/alerts/active` |
| Xem chi tiết sự kiện | `GET /api/v1/mobile/alerts/:alarmEventId` |
| Xem lịch sử thông báo | `GET /api/v1/mobile/alerts/history` |
| Gửi receipt thiết bị (best-effort) | `POST /api/v1/mobile/alerts/:deliveryId/receipt` |
| Xác nhận đã biết (ACK) | `POST /api/v1/mobile/alerts/:deliveryId/ack` |
| Tự kiểm tra (Self-Test Alert) | `POST /api/v1/mobile/devices/self-test` |
