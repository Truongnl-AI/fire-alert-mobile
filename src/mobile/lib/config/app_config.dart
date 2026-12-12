/// Cấu hình tập trung cho Fire Alert Mobile (FAM - Trial/MVP).
///
/// Đảm bảo khớp 100% với hằng số Backend Sprint 1 (`src/backend/src/types/domain.ts`)
/// và tài liệu thiết kế (`docs/design/NOTIFICATION_FLOW.md`).
class AppConfig {
  AppConfig._();

  /// Base URL của FAM Backend API.
  /// Có thể ghi đè khi build bằng:
  /// `flutter run --dart-define=FAM_API_BASE_URL=https://api.example.com`
  static const String apiBaseUrl = String.fromEnvironment(
    'FAM_API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );

  /// Android NotificationChannel ID chuẩn hóa khớp Backend `ANDROID_EMERGENCY_CHANNEL_ID`.
  static const String androidEmergencyChannelId = 'fire_emergency_alerts';

  /// Các Android NotificationChannel ID phụ trợ theo `NOTIFICATION_FLOW.md`.
  static const String androidDrillChannelId = 'fire_drill_alerts';
  static const String androidTechnicalChannelId = 'operator_technical_alerts';
  static const String androidGeneralChannelId = 'general_status_updates';

  /// Ngưỡng Stale TTL mặc định (300 giây = 5 phút).
  static const int staleTtlSeconds = 300;

  /// Tên MethodChannel & EventChannel giao tiếp giữa Flutter và Native Push Layer.
  static const String nativePushMethodChannel = 'com.fam.firealert/push';
  static const String nativePushEventChannel = 'com.fam.firealert/push_events';

  /// Feature flag Extension Hook cho Apple Critical Alerts.
  /// Trạng thái Trial/MVP: `DEFERRED_FOR_TRIAL` (mặc định `false`).
  static const bool enableIosCriticalAlerts = bool.fromEnvironment(
    'FAM_ENABLE_IOS_CRITICAL_ALERTS',
    defaultValue: false,
  );

  /// Tuyên bố an toàn bổ trợ bắt buộc (Supplementary Safety Disclaimer).
  static const String supplementaryDisclaimer =
      'Ứng dụng Fire Alert chỉ là kênh thông báo bổ trợ. '
      'Luôn tuân theo còi/đèn báo cháy kiểm định và hướng dẫn sơ tán tại tòa nhà.';

  /// Phiên bản ứng dụng mặc định dùng khi không đọc được từ OS.
  static const String fallbackAppVersion = '0.1.0+1';
}
