import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import '../models/fam_models.dart';

class FamApiException implements Exception {
  FamApiException({
    required this.statusCode,
    required this.code,
    required this.message,
  });

  final int statusCode;
  final String code;
  final String message;

  @override
  String toString() => 'FamApiException($statusCode, $code): $message';
}

/// Typed HTTP Client kết nối 100% tới 9 endpoints của Backend Sprint 1
/// (`src/backend/src/routes/mobile.routes.ts`).
class FamApiClient {
  FamApiClient({
    String? baseUrl,
    http.Client? httpClient,
  })  : _baseUrl = (baseUrl ?? AppConfig.apiBaseUrl).replaceAll(RegExp(r'/$'), ''),
        _http = httpClient ?? http.Client();

  final String _baseUrl;
  final http.Client _http;
  String? _accessToken;

  String get baseUrl => _baseUrl;

  void setAccessToken(String? token) {
    _accessToken = token;
  }

  Map<String, String> _headers({bool authenticated = true}) {
    final headers = <String, String>{
      HttpHeaders.contentTypeHeader: 'application/json; charset=utf-8',
      HttpHeaders.acceptHeader: 'application/json',
    };
    if (authenticated && _accessToken != null && _accessToken!.isNotEmpty) {
      headers[HttpHeaders.authorizationHeader] = 'Bearer $_accessToken';
    }
    return headers;
  }

  Future<Map<String, dynamic>> _decodeResponse(http.Response response) async {
    final raw = response.body.isEmpty ? '{}' : response.body;
    Map<String, dynamic> decoded;
    try {
      final parsed = jsonDecode(raw);
      decoded = parsed is Map<String, dynamic> ? parsed : <String, dynamic>{};
    } catch (_) {
      decoded = <String, dynamic>{'message': raw};
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return decoded;
    }

    final errorObj = decoded['error'] is Map<String, dynamic>
        ? decoded['error'] as Map<String, dynamic>
        : null;

    throw FamApiException(
      statusCode: response.statusCode,
      code: (errorObj?['code'] ?? decoded['code'] ?? 'HTTP_ERROR').toString(),
      message: (errorObj?['message'] ??
              decoded['message'] ??
              'Không thể kết nối máy chủ FAM.')
          .toString(),
    );
  }

  /// 1. `POST /api/v1/mobile/auth/login`
  Future<LoginResponse> login({
    required String email,
    required String password,
  }) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/auth/login');
    final res = await _http
        .post(
          uri,
          headers: _headers(authenticated: false),
          body: jsonEncode({
            'email': email.trim(),
            'password': password,
          }),
        )
        .timeout(const Duration(seconds: 12));

    final data = await _decodeResponse(res);
    final loginRes = LoginResponse.fromJson(data);
    _accessToken = loginRes.accessToken;
    return loginRes;
  }

  /// 2. `POST /api/v1/mobile/devices/register`
  Future<DeviceRegistrationResult> registerDevice({
    required String deviceId,
    required MobilePlatform platform,
    required String pushToken,
    String? pushProvider,
    required String osVersion,
    required String appVersion,
  }) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/devices/register');
    final res = await _http
        .post(
          uri,
          headers: _headers(),
          body: jsonEncode({
            'device_id': deviceId,
            'platform': platform.wireValue,
            'push_provider': pushProvider ?? platform.defaultPushProvider,
            'push_token': pushToken,
            'os_version': osVersion,
            'app_version': appVersion,
          }),
        )
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    return DeviceRegistrationResult.fromJson(data);
  }

  /// 3. `POST /api/v1/mobile/devices/readiness`
  Future<DeviceReadiness> reportReadiness({
    required String deviceId,
    required DeviceReadiness readiness,
  }) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/devices/readiness');
    final res = await _http
        .post(
          uri,
          headers: _headers(),
          body: jsonEncode(readiness.toBackendPayload(deviceId)),
        )
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    if (data['readiness'] is Map) {
      return DeviceReadiness.fromJson(
        Map<String, dynamic>.from(data['readiness'] as Map),
      );
    }
    return readiness;
  }

  /// 4. `GET /api/v1/mobile/alerts/active`
  Future<List<ActiveIncidentAlert>> getActiveAlerts() async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/alerts/active');
    final res = await _http
        .get(uri, headers: _headers())
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    final items = data['items'] as List<dynamic>? ?? const <dynamic>[];
    return items
        .whereType<Map>()
        .map((e) => ActiveIncidentAlert.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 5. `GET /api/v1/mobile/alerts/:alarmEventId`
  Future<NormalizedAlarmEvent> getAlertDetail(String alarmEventId) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/alerts/$alarmEventId');
    final res = await _http
        .get(uri, headers: _headers())
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    final eventMap = Map<String, dynamic>.from(
      data['event'] as Map? ?? const <String, dynamic>{},
    );
    return NormalizedAlarmEvent.fromJson(eventMap);
  }

  /// 6. `GET /api/v1/mobile/alerts/history`
  Future<List<NotificationDeliveryRecord>> getAlertHistory() async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/alerts/history');
    final res = await _http
        .get(uri, headers: _headers())
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    final items = data['items'] as List<dynamic>? ?? const <dynamic>[];
    return items
        .whereType<Map>()
        .map(
          (e) =>
              NotificationDeliveryRecord.fromJson(Map<String, dynamic>.from(e)),
        )
        .toList();
  }

  /// 7. `POST /api/v1/mobile/alerts/:deliveryId/receipt`
  Future<DeliveryStatus> sendDeliveryReceipt({
    required String deliveryId,
    required String deviceId,
    DateTime? receivedAtDevice,
  }) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/alerts/$deliveryId/receipt');
    final res = await _http
        .post(
          uri,
          headers: _headers(),
          body: jsonEncode({
            'device_id': deviceId,
            'received_at_device':
                (receivedAtDevice ?? DateTime.now().toUtc()).toIso8601String(),
          }),
        )
        .timeout(const Duration(seconds: 5));

    final data = await _decodeResponse(res);
    return DeliveryStatus.fromWire(data['delivery_status']?.toString());
  }

  /// 8. `POST /api/v1/mobile/alerts/:deliveryId/ack`
  Future<({DeliveryStatus status, DateTime acknowledgedAt})> acknowledgeAlert({
    required String deliveryId,
    required String deviceId,
    DateTime? acknowledgedAtDevice,
    String? userStatus,
  }) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/alerts/$deliveryId/ack');
    final body = <String, dynamic>{
      'device_id': deviceId,
      'acknowledged_at_device':
          (acknowledgedAtDevice ?? DateTime.now().toUtc()).toIso8601String(),
    };
    if (userStatus != null && userStatus.isNotEmpty) {
      body['user_status'] = userStatus;
    }

    final res = await _http
        .post(
          uri,
          headers: _headers(),
          body: jsonEncode(body),
        )
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    return (
      status: DeliveryStatus.fromWire(data['delivery_status']?.toString()),
      acknowledgedAt:
          DateTime.tryParse((data['acknowledged_by_user_at'] ?? '').toString()) ??
              DateTime.now().toUtc(),
    );
  }

  /// 9. `POST /api/v1/mobile/devices/self-test`
  Future<SelfTestResponse> triggerSelfTest({required String deviceId}) async {
    final uri = Uri.parse('$_baseUrl/api/v1/mobile/devices/self-test');
    final res = await _http
        .post(
          uri,
          headers: _headers(),
          body: jsonEncode({'device_id': deviceId}),
        )
        .timeout(const Duration(seconds: 10));

    final data = await _decodeResponse(res);
    return SelfTestResponse.fromJson(data);
  }

  void dispose() {
    _http.close();
  }
}
