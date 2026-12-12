import 'dart:async';
import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../config/app_config.dart';
import '../models/fam_models.dart';
import '../services/api_client.dart';
import '../services/push_service.dart';

/// Quản lý trạng thái toàn ứng dụng (Session, Disclaimer, Device, Readiness, Active Alerts).
class FamAppState extends ChangeNotifier {
  FamAppState({
    required this.apiClient,
    required this.pushService,
  });

  final FamApiClient apiClient;
  final PushService pushService;

  static const _kDisclaimerAcceptedAt = 'fam_disclaimer_accepted_at';
  static const _kDeviceId = 'fam_device_id';
  static const _kAccessToken = 'fam_access_token';

  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage();
  final DeviceInfoPlugin _deviceInfo = DeviceInfoPlugin();

  bool initialized = false;
  bool disclaimerAccepted = false;
  String? disclaimerAcceptedAt;

  FamUser? currentUser;
  String? accessToken;
  String deviceId = '';
  String pushToken = '';
  String tokenStatus = 'UNKNOWN';
  String osVersion = '';
  String appVersion = AppConfig.fallbackAppVersion;
  String oemManufacturer = 'Unknown';
  String deviceModel = 'Unknown';

  DeviceReadiness? readiness;
  List<ActiveIncidentAlert> activeAlerts = const [];
  List<NotificationDeliveryRecord> alertHistory = const [];
  DateTime? lastSyncedAt;
  bool isOffline = false;
  String? lastError;

  bool get isLoggedIn => currentUser != null && accessToken != null;

  MobilePlatform get platform =>
      Platform.isIOS ? MobilePlatform.ios : MobilePlatform.android;

  ReadinessLevel get readinessLevel {
    if (readiness == null) return ReadinessLevel.attentionRequired;
    return readiness!.computeLevel(isAndroid: !Platform.isIOS);
  }

  Future<void> bootstrap() async {
    final prefs = await SharedPreferences.getInstance();
    disclaimerAcceptedAt = prefs.getString(_kDisclaimerAcceptedAt);
    disclaimerAccepted =
        disclaimerAcceptedAt != null && disclaimerAcceptedAt!.isNotEmpty;

    var storedDeviceId = prefs.getString(_kDeviceId);
    if (storedDeviceId == null || storedDeviceId.isEmpty) {
      storedDeviceId =
          'dev-${platform.wireValue.toLowerCase()}-${DateTime.now().millisecondsSinceEpoch}';
      await prefs.setString(_kDeviceId, storedDeviceId);
    }
    deviceId = storedDeviceId;

    await _collectDeviceMetadata();
    await pushService.initialize(deviceId: deviceId);

    // Đọc token nếu có (phục vụ tương lai khi mở rộng /me endpoint).
    try {
      accessToken = await _secureStorage.read(key: _kAccessToken);
      if (accessToken != null && accessToken!.isNotEmpty) {
        apiClient.setAccessToken(accessToken);
      }
    } catch (_) {
      accessToken = null;
    }

    initialized = true;
    notifyListeners();
  }

  Future<void> _collectDeviceMetadata() async {
    try {
      final pkg = await PackageInfo.fromPlatform();
      appVersion = '${pkg.version}+${pkg.buildNumber}';
    } catch (_) {
      appVersion = AppConfig.fallbackAppVersion;
    }

    try {
      if (Platform.isAndroid) {
        final info = await _deviceInfo.androidInfo;
        osVersion = 'Android ${info.version.release} (SDK ${info.version.sdkInt})';
        oemManufacturer = info.manufacturer;
        deviceModel = '${info.manufacturer} ${info.model}';
      } else if (Platform.isIOS) {
        final info = await _deviceInfo.iosInfo;
        osVersion = '${info.systemName} ${info.systemVersion}';
        oemManufacturer = 'Apple';
        deviceModel = info.utsname.machine;
      } else {
        osVersion = Platform.operatingSystemVersion;
        oemManufacturer = Platform.operatingSystem;
        deviceModel = Platform.operatingSystem;
      }
    } catch (_) {
      osVersion = Platform.operatingSystemVersion;
    }
  }

  /// Lưu chấp thuận Tuyên bố Kênh Bổ trợ (`MOB-01`).
  Future<void> acceptDisclaimer() async {
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kDisclaimerAcceptedAt, nowIso);
    disclaimerAcceptedAt = nowIso;
    disclaimerAccepted = true;
    notifyListeners();
  }

  /// Đăng nhập (`MOB-02`) + tự động đăng ký thiết bị (`/devices/register`).
  Future<void> loginAndRegisterDevice({
    required String email,
    required String password,
  }) async {
    lastError = null;
    final loginRes = await apiClient.login(email: email, password: password);
    currentUser = loginRes.user;
    accessToken = loginRes.accessToken;
    apiClient.setAccessToken(accessToken);

    try {
      await _secureStorage.write(key: _kAccessToken, value: accessToken);
    } catch (_) {
      // Fallback gracefully if secure storage is unavailable in test runner.
    }

    pushToken = await pushService.fetchNativePushToken(deviceId: deviceId);

    final reg = await apiClient.registerDevice(
      deviceId: deviceId,
      platform: platform,
      pushToken: pushToken,
      pushProvider: platform.defaultPushProvider,
      osVersion: osVersion,
      appVersion: appVersion,
    );
    tokenStatus = reg.tokenStatus;

    await pushService.syncNativeCredentials(
      apiBaseUrl: apiClient.baseUrl,
      accessToken: accessToken!,
      deviceId: deviceId,
    );

    await checkAndReportReadiness();
    await refreshActiveAlerts();
    notifyListeners();
  }

  /// Kiểm tra quyền OS thực tế và đồng bộ lên `POST /api/v1/mobile/devices/readiness`.
  Future<DeviceReadiness> checkAndReportReadiness() async {
    bool notifGranted = false;
    try {
      final status = await Permission.notification.status;
      notifGranted = status.isGranted || status.isProvisional;
    } catch (_) {
      notifGranted = false;
    }

    final inspected = await pushService.inspectNativeReadiness(
      notificationPermissionGranted: notifGranted,
      oemManufacturer: oemManufacturer,
    );
    readiness = inspected;

    if (isLoggedIn) {
      try {
        await apiClient.reportReadiness(
          deviceId: deviceId,
          readiness: inspected,
        );
      } catch (e) {
        debugPrint('[AppState] reportReadiness failed: $e');
      }
    }

    notifyListeners();
    return inspected;
  }

  /// Xin quyền Notification chuẩn OS (iOS/Android 13+).
  Future<bool> requestNotificationPermission() async {
    try {
      final result = await Permission.notification.request();
      await checkAndReportReadiness();
      return result.isGranted || result.isProvisional;
    } catch (_) {
      return false;
    }
  }

  /// Gửi cảnh báo tự kiểm tra `TEST_DRILL` cá nhân (`POST /api/v1/mobile/devices/self-test`).
  Future<SelfTestResponse> triggerSelfTest() async {
    return apiClient.triggerSelfTest(deviceId: deviceId);
  }

  /// Đồng bộ sự cố đang hoạt động (`GET /api/v1/mobile/alerts/active`).
  Future<void> refreshActiveAlerts() async {
    if (!isLoggedIn) return;
    try {
      activeAlerts = await apiClient.getActiveAlerts();
      isOffline = false;
      lastSyncedAt = DateTime.now();
      lastError = null;
    } on SocketException {
      isOffline = true;
      lastError = 'Không có kết nối mạng – Dữ liệu có thể chưa cập nhật.';
    } on TimeoutException {
      isOffline = true;
      lastError = 'Kết nối tới máy chủ bị quá thời gian.';
    } catch (e) {
      lastError = e.toString();
    }
    notifyListeners();
  }

  /// Tải lịch sử thông báo (`GET /api/v1/mobile/alerts/history`).
  Future<void> refreshAlertHistory() async {
    if (!isLoggedIn) return;
    try {
      alertHistory = await apiClient.getAlertHistory();
      isOffline = false;
      lastSyncedAt = DateTime.now();
      lastError = null;
    } on SocketException {
      isOffline = true;
      lastError = 'Không có kết nối mạng – Không thể tải lịch sử mới nhất.';
    } catch (e) {
      lastError = e.toString();
    }
    notifyListeners();
  }

  /// Đăng xuất (`MOB-07`): xóa token cục bộ và thông tin trên Native Layer.
  Future<void> logout() async {
    await pushService.clearNativeCredentials();
    try {
      await _secureStorage.delete(key: _kAccessToken);
    } catch (_) {}

    currentUser = null;
    accessToken = null;
    tokenStatus = 'REVOKED_LOCAL';
    activeAlerts = const [];
    alertHistory = const [];
    apiClient.setAccessToken(null);
    notifyListeners();
  }
}
