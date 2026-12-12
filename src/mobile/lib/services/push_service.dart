import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../config/app_config.dart';
import '../models/fam_models.dart';
import 'api_client.dart';

/// Cầu nối Flutter ↔ Native Push Layer (Swift NSE / Kotlin FMS).
///
/// Trách nhiệm:
/// 1. Đồng bộ cấu hình xác thực (API base URL, access token, device_id) xuống
///    Native Shared Storage / App Group Keychain để NSE (iOS) và FMS (Android)
///    có thể gửi best-effort receipt `DELIVERED_TO_DEVICE_APP` ngay cả khi app bị kill.
/// 2. Lắng nghe push payload từ Native khi ở Foreground / Background / Terminated tap
///    và phát sự kiện điều hướng thẳng tới `MOB-05`.
/// 3. Gửi best-effort `DELIVERED_TO_DEVICE_APP` receipt từ Flutter khi app đang chạy.
/// 4. Giữ Extension Hook sạch cho Apple Critical Alerts (`DEFERRED_FOR_TRIAL`).
class PushService {
  PushService({
    required FamApiClient apiClient,
  }) : _apiClient = apiClient;

  final FamApiClient _apiClient;

  static const MethodChannel _methodChannel =
      MethodChannel(AppConfig.nativePushMethodChannel);
  static const EventChannel _eventChannel =
      EventChannel(AppConfig.nativePushEventChannel);

  final StreamController<EmergencyAlertPayload> _alertTapController =
      StreamController<EmergencyAlertPayload>.broadcast();

  StreamSubscription<dynamic>? _nativeEventSub;
  String? _currentDeviceId;
  bool _initialized = false;

  /// Stream sự kiện cần mở ngay màn hình `MOB-05` (từ foreground push hoặc notification tap).
  Stream<EmergencyAlertPayload> get onAlertOpen => _alertTapController.stream;

  Future<void> initialize({required String deviceId}) async {
    _currentDeviceId = deviceId;
    if (_initialized) return;
    _initialized = true;

    // 1. Lắng nghe stream sự kiện từ Native (Foreground push hoặc Background tap).
    try {
      _nativeEventSub = _eventChannel.receiveBroadcastStream().listen(
        (dynamic raw) {
          if (raw is Map) {
            final map = Map<String, dynamic>.from(raw);
            _handleIncomingNativePayload(map);
          }
        },
        onError: (Object error) {
          debugPrint('[PushService] Native event stream unavailable: $error');
        },
      );
    } catch (e) {
      debugPrint('[PushService] EventChannel not bound on this platform: $e');
    }

    // 2. Kiểm tra initial launch payload khi app được mở từ trạng thái Terminated.
    await _checkTerminatedLaunchPayload();
  }

  Future<void> _checkTerminatedLaunchPayload() async {
    try {
      final raw = await _methodChannel
          .invokeMethod<Map<dynamic, dynamic>>('getInitialAlertPayload');
      if (raw != null && raw.isNotEmpty) {
        _handleIncomingNativePayload(Map<String, dynamic>.from(raw));
      }
    } on MissingPluginException {
      // Dự kiến xảy ra trong môi trường dev chưa gắn native runner đầy đủ.
    } catch (e) {
      debugPrint('[PushService] getInitialAlertPayload failed: $e');
    }
  }

  void _handleIncomingNativePayload(Map<String, dynamic> rawMap) {
    final payload = EmergencyAlertPayload.fromPushMap(rawMap);
    // Gửi best-effort receipt (không chặn UI).
    if (payload.deliveryId != null &&
        payload.deliveryId!.isNotEmpty &&
        _currentDeviceId != null) {
      unawaited(
        sendBestEffortReceipt(
          deliveryId: payload.deliveryId!,
          deviceId: _currentDeviceId!,
        ),
      );
    }
    _alertTapController.add(payload);
  }

  /// Cho phép mô phỏng/bơm trực tiếp payload (hữu ích khi test UI hoặc Self-Test).
  void dispatchLocalAlert(EmergencyAlertPayload payload) {
    _alertTapController.add(payload);
  }

  /// Đồng bộ credentials tối thiểu xuống Native Layer (App Group Keychain trên iOS /
  /// EncryptedSharedPreferences trên Android) để Native gửi receipt beacon.
  Future<void> syncNativeCredentials({
    required String apiBaseUrl,
    required String accessToken,
    required String deviceId,
  }) async {
    _currentDeviceId = deviceId;
    try {
      await _methodChannel.invokeMethod<void>('syncNativeCredentials', {
        'api_base_url': apiBaseUrl,
        'access_token': accessToken,
        'device_id': deviceId,
        'android_channel_id': AppConfig.androidEmergencyChannelId,
        'stale_ttl_seconds': AppConfig.staleTtlSeconds,
      });
    } on MissingPluginException {
      debugPrint('[PushService] Native syncNativeCredentials not implemented yet.');
    } catch (e) {
      debugPrint('[PushService] syncNativeCredentials error: $e');
    }
  }

  /// Xóa credentials ở Native Layer khi người dùng đăng xuất (`MOB-07`).
  Future<void> clearNativeCredentials() async {
    try {
      await _methodChannel.invokeMethod<void>('clearNativeCredentials');
    } on MissingPluginException {
      // No-op in skeleton mode.
    } catch (e) {
      debugPrint('[PushService] clearNativeCredentials error: $e');
    }
  }

  /// Lấy Push Token thực từ APNs (iOS) hoặc FCM (Android) thông qua Native bridge.
  /// Nếu chạy trên emulator/skeleton chưa cấu hình APNs/FCM, trả về placeholder rõ ràng.
  Future<String> fetchNativePushToken({required String deviceId}) async {
    try {
      final token =
          await _methodChannel.invokeMethod<String>('getPushToken');
      if (token != null && token.trim().isNotEmpty) {
        return token.trim();
      }
    } on MissingPluginException {
      debugPrint('[PushService] Native getPushToken not bound; using trial token.');
    } catch (e) {
      debugPrint('[PushService] getPushToken error: $e');
    }

    final prefix = Platform.isIOS ? 'apns-trial' : 'fcm-trial';
    return '$prefix-$deviceId';
  }

  /// Kiểm tra trạng thái Readiness thực tế từ OS qua Native bridge.
  Future<DeviceReadiness> inspectNativeReadiness({
    required bool notificationPermissionGranted,
    required String oemManufacturer,
  }) async {
    bool timeSensitiveEnabled = false;
    bool criticalAlertsEnabled = false;
    bool batteryOptimizationExempt = false;
    bool soundEnabled = true;
    bool fullScreenIntentAllowed = false;

    try {
      final res = await _methodChannel
          .invokeMethod<Map<dynamic, dynamic>>('inspectReadiness');
      if (res != null) {
        timeSensitiveEnabled = res['time_sensitive_enabled'] == true;
        criticalAlertsEnabled = AppConfig.enableIosCriticalAlerts &&
            res['critical_alerts_enabled'] == true;
        batteryOptimizationExempt = res['battery_optimization_exempt'] == true;
        soundEnabled = res['sound_enabled'] != false;
        fullScreenIntentAllowed = res['full_screen_intent_allowed'] == true;
      }
    } on MissingPluginException {
      // Giá trị mặc định an toàn & trung thực (không giả mạo trạng thái đã cấp quyền).
      timeSensitiveEnabled = false;
      criticalAlertsEnabled = false;
      batteryOptimizationExempt = false;
      soundEnabled = true;
      fullScreenIntentAllowed = false;
    } catch (e) {
      debugPrint('[PushService] inspectReadiness error: $e');
    }

    return DeviceReadiness(
      notificationPermissionGranted: notificationPermissionGranted,
      timeSensitiveEnabled: timeSensitiveEnabled,
      criticalAlertsEnabled: criticalAlertsEnabled,
      batteryOptimizationExempt: batteryOptimizationExempt,
      soundEnabled: soundEnabled,
      reportedAt: DateTime.now().toUtc(),
      oemManufacturer: oemManufacturer,
      fullScreenIntentAllowed: fullScreenIntentAllowed,
    );
  }

  /// Mở màn hình cài đặt quyền thông báo / tối ưu pin / Full-Screen Intent trên OS.
  Future<void> openNativeSettings(String target) async {
    try {
      await _methodChannel.invokeMethod<void>('openNativeSettings', {
        'target': target, // 'notifications' | 'battery' | 'full_screen_intent'
        'channel_id': AppConfig.androidEmergencyChannelId,
      });
    } on MissingPluginException {
      debugPrint('[PushService] openNativeSettings($target) not bound.');
    } catch (e) {
      debugPrint('[PushService] openNativeSettings error: $e');
    }
  }

  /// Extension Hook cho Apple Critical Alerts (`DEFERRED_FOR_TRIAL`).
  ///
  /// Ở giai đoạn Trial/MVP, luôn trả về `false` vì chưa được Apple cấp entitlement
  /// `com.apple.developer.usernotifications.critical-alerts`.
  Future<bool> requestAppleCriticalAlertsHook() async {
    if (!AppConfig.enableIosCriticalAlerts || !Platform.isIOS) {
      return false;
    }
    try {
      final granted = await _methodChannel
          .invokeMethod<bool>('requestAppleCriticalAlerts');
      return granted == true;
    } catch (_) {
      return false;
    }
  }

  /// Gửi best-effort telemetry `DELIVERED_TO_DEVICE_APP` về Backend.
  Future<void> sendBestEffortReceipt({
    required String deliveryId,
    required String deviceId,
  }) async {
    try {
      await _apiClient.sendDeliveryReceipt(
        deliveryId: deliveryId,
        deviceId: deviceId,
        receivedAtDevice: DateTime.now().toUtc(),
      );
    } catch (e) {
      // Best-effort: không bao giờ làm crash hoặc chặn hiển thị cảnh báo cháy.
      debugPrint('[PushService] Best-effort receipt failed: $e');
    }
  }

  void dispose() {
    _nativeEventSub?.cancel();
    _alertTapController.close();
  }
}
