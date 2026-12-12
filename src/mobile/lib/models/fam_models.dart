import '../config/app_config.dart';

/// 9 loại sự kiện chuẩn hóa (Canonical EventType) khớp 100% với Backend `domain.ts`.
enum EventType {
  fireAlarm('FIRE_ALARM'),
  preAlarm('PRE_ALARM'),
  supervisory('SUPERVISORY'),
  faultTrouble('FAULT_TROUBLE'),
  testDrill('TEST_DRILL'),
  resetSilence('RESET_SILENCE'),
  allClear('ALL_CLEAR'),
  systemHeartbeat('SYSTEM_HEARTBEAT'),
  unknownEvent('UNKNOWN_EVENT');

  const EventType(this.wireValue);
  final String wireValue;

  static EventType fromWire(String? value) {
    for (final item in EventType.values) {
      if (item.wireValue == value) return item;
    }
    return EventType.unknownEvent;
  }

  String get displayLabelVi {
    switch (this) {
      case EventType.fireAlarm:
        return 'CẢNH BÁO CHÁY';
      case EventType.preAlarm:
        return 'CẢNH BÁO SỚM (PRE-ALARM)';
      case EventType.supervisory:
        return 'GIÁM SÁT HỆ THỐNG';
      case EventType.faultTrouble:
        return 'LỖI KỸ THUẬT TỦ BÁO CHÁY';
      case EventType.testDrill:
        return '[TEST / DIỄN TẬP]';
      case EventType.resetSilence:
        return 'TẠM TẮT CÒI / RESET';
      case EventType.allClear:
        return 'AN TOÀN / GIẢI TRỪ';
      case EventType.systemHeartbeat:
        return 'TÍN HIỆU HEARTBEAT';
      case EventType.unknownEvent:
        return 'SỰ KIỆN CHƯA XÁC ĐỊNH';
    }
  }

  bool get isTechnicalEvent =>
      this == EventType.preAlarm ||
      this == EventType.supervisory ||
      this == EventType.faultTrouble ||
      this == EventType.unknownEvent;
}

/// 4+3 trạng thái giao nhận chuẩn hóa (Canonical DeliveryStatus) khớp 100% với Backend `domain.ts`.
enum DeliveryStatus {
  // 4 giai đoạn chính
  submittedByBackend('SUBMITTED_BY_BACKEND'),
  acceptedByPushProvider('ACCEPTED_BY_PUSH_PROVIDER'),
  deliveredToDeviceApp('DELIVERED_TO_DEVICE_APP'),
  acknowledgedByUser('ACKNOWLEDGED_BY_USER'),
  // 3 trạng thái lỗi / hết hạn
  failedRetryable('FAILED_RETRYABLE'),
  failedPermanent('FAILED_PERMANENT'),
  expiredTtl('EXPIRED_TTL');

  const DeliveryStatus(this.wireValue);
  final String wireValue;

  static DeliveryStatus fromWire(String? value) {
    for (final item in DeliveryStatus.values) {
      if (item.wireValue == value) return item;
    }
    return DeliveryStatus.submittedByBackend;
  }

  String get displayLabelVi {
    switch (this) {
      case DeliveryStatus.submittedByBackend:
        return 'Hệ thống đã khởi tạo gửi';
      case DeliveryStatus.acceptedByPushProvider:
        return 'APNs/FCM đã tiếp nhận';
      case DeliveryStatus.deliveredToDeviceApp:
        return 'Đã tới thiết bị (best-effort)';
      case DeliveryStatus.acknowledgedByUser:
        return 'Đã xác nhận (ACK)';
      case DeliveryStatus.failedRetryable:
        return 'Lỗi tạm thời (đang thử lại)';
      case DeliveryStatus.failedPermanent:
        return 'Lỗi vĩnh viễn (Token không hợp lệ)';
      case DeliveryStatus.expiredTtl:
        return 'Quá hạn TTL (> 300s)';
    }
  }
}

/// Vai trò người dùng chuẩn hóa (Canonical Role).
enum UserRole {
  superAdmin('SUPER_ADMIN'),
  buildingAdmin('BUILDING_ADMIN'),
  operatorRole('OPERATOR'),
  endUser('END_USER');

  const UserRole(this.wireValue);
  final String wireValue;

  static UserRole fromWire(String? value) {
    for (final item in UserRole.values) {
      if (item.wireValue == value) return item;
    }
    return UserRole.endUser;
  }

  bool get isOpsOrAdmin => this != UserRole.endUser;
}

/// Trạng thái sự cố chuẩn hóa (Canonical IncidentStatus).
enum IncidentStatus {
  activeFire('ACTIVE_FIRE'),
  silenced('SILENCED'),
  drillActive('DRILL_ACTIVE'),
  resolvedAllClear('RESOLVED_ALL_CLEAR');

  const IncidentStatus(this.wireValue);
  final String wireValue;

  static IncidentStatus fromWire(String? value) {
    for (final item in IncidentStatus.values) {
      if (item.wireValue == value) return item;
    }
    return IncidentStatus.activeFire;
  }

  String get displayLabelVi {
    switch (this) {
      case IncidentStatus.activeFire:
        return 'ĐANG BÁO CHÁY';
      case IncidentStatus.silenced:
        return 'ĐÃ TẠM TẮT CÒI (SILENCED)';
      case IncidentStatus.drillActive:
        return 'ĐANG DIỄN TẬP (TEST / DRILL)';
      case IncidentStatus.resolvedAllClear:
        return 'ĐÃ GIẢI TRỪ (ALL CLEAR)';
    }
  }
}

/// Nền tảng thiết bị.
enum MobilePlatform {
  ios('IOS'),
  android('ANDROID');

  const MobilePlatform(this.wireValue);
  final String wireValue;

  String get defaultPushProvider => this == MobilePlatform.ios ? 'APNS' : 'FCM';
}

/// Đánh giá tổng quan mức độ sẵn sàng nhận cảnh báo trên thiết bị (`MOB-03`).
enum ReadinessLevel {
  ready,
  attentionRequired,
  notReady,
}

/// Thông tin người dùng trả về từ `POST /api/v1/mobile/auth/login`.
class FamUser {
  const FamUser({
    required this.id,
    required this.email,
    required this.fullName,
    required this.role,
    required this.buildingIds,
  });

  final String id;
  final String email;
  final String fullName;
  final UserRole role;
  final List<String> buildingIds;

  factory FamUser.fromJson(Map<String, dynamic> json) {
    return FamUser(
      id: (json['id'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      fullName: (json['full_name'] ?? json['fullName'] ?? '').toString(),
      role: UserRole.fromWire(json['role']?.toString()),
      buildingIds: (json['building_ids'] as List<dynamic>? ??
              json['buildingIds'] as List<dynamic>? ??
              const <dynamic>[])
          .map((e) => e.toString())
          .toList(),
    );
  }
}

/// Kết quả đăng nhập Mobile.
class LoginResponse {
  const LoginResponse({
    required this.accessToken,
    required this.tokenType,
    required this.expiresIn,
    required this.androidChannelId,
    required this.user,
  });

  final String accessToken;
  final String tokenType;
  final int expiresIn;
  final String androidChannelId;
  final FamUser user;

  factory LoginResponse.fromJson(Map<String, dynamic> json) {
    return LoginResponse(
      accessToken: (json['access_token'] ?? '').toString(),
      tokenType: (json['token_type'] ?? 'Bearer').toString(),
      expiresIn: (json['expires_in'] as num?)?.toInt() ?? 3600,
      androidChannelId: (json['android_channel_id'] ??
              AppConfig.androidEmergencyChannelId)
          .toString(),
      user: FamUser.fromJson(
        Map<String, dynamic>.from(json['user'] as Map? ?? const {}),
      ),
    );
  }
}

/// Trạng thái đăng ký thiết bị trả về từ `POST /api/v1/mobile/devices/register`.
class DeviceRegistrationResult {
  const DeviceRegistrationResult({
    required this.deviceId,
    required this.tokenStatus,
    required this.platform,
    required this.pushProvider,
    required this.updatedAt,
  });

  final String deviceId;
  final String tokenStatus;
  final String platform;
  final String pushProvider;
  final String updatedAt;

  factory DeviceRegistrationResult.fromJson(Map<String, dynamic> json) {
    return DeviceRegistrationResult(
      deviceId: (json['device_id'] ?? '').toString(),
      tokenStatus: (json['token_status'] ?? 'ACTIVE').toString(),
      platform: (json['platform'] ?? 'ANDROID').toString(),
      pushProvider: (json['push_provider'] ?? 'FCM').toString(),
      updatedAt: (json['updated_at'] ?? '').toString(),
    );
  }
}

/// Telemetry độ sẵn sàng của thiết bị gửi lên `POST /api/v1/mobile/devices/readiness`.
class DeviceReadiness {
  const DeviceReadiness({
    required this.notificationPermissionGranted,
    required this.timeSensitiveEnabled,
    required this.criticalAlertsEnabled,
    required this.batteryOptimizationExempt,
    required this.soundEnabled,
    required this.reportedAt,
    this.oemManufacturer = 'Unknown',
    this.fullScreenIntentAllowed = false,
  });

  final bool notificationPermissionGranted;
  final bool timeSensitiveEnabled;
  final bool criticalAlertsEnabled;
  final bool batteryOptimizationExempt;
  final bool soundEnabled;
  final DateTime reportedAt;

  /// Thông tin bổ sung phục vụ UI hướng dẫn OEM trên client (không làm sai lệch schema Backend).
  final String oemManufacturer;
  final bool fullScreenIntentAllowed;

  ReadinessLevel computeLevel({required bool isAndroid}) {
    if (!notificationPermissionGranted) {
      return ReadinessLevel.notReady;
    }
    if (isAndroid) {
      if (!batteryOptimizationExempt || !soundEnabled) {
        return ReadinessLevel.attentionRequired;
      }
      return ReadinessLevel.ready;
    } else {
      if (!timeSensitiveEnabled || !soundEnabled) {
        return ReadinessLevel.attentionRequired;
      }
      return ReadinessLevel.ready;
    }
  }

  Map<String, dynamic> toBackendPayload(String deviceId) {
    return {
      'device_id': deviceId,
      'notification_permission_granted': notificationPermissionGranted,
      'time_sensitive_enabled': timeSensitiveEnabled,
      'critical_alerts_enabled':
          AppConfig.enableIosCriticalAlerts ? criticalAlertsEnabled : false,
      'battery_optimization_exempt': batteryOptimizationExempt,
      'sound_enabled': soundEnabled,
      'reported_at': reportedAt.toUtc().toIso8601String(),
    };
  }

  factory DeviceReadiness.fromJson(Map<String, dynamic> json) {
    return DeviceReadiness(
      notificationPermissionGranted:
          (json['notificationPermissionGranted'] ??
                  json['notification_permission_granted'] ??
                  false) ==
              true,
      timeSensitiveEnabled: (json['timeSensitiveEnabled'] ??
              json['time_sensitive_enabled'] ??
              false) ==
          true,
      criticalAlertsEnabled: (json['criticalAlertsEnabled'] ??
              json['critical_alerts_enabled'] ??
              false) ==
          true,
      batteryOptimizationExempt: (json['batteryOptimizationExempt'] ??
              json['battery_optimization_exempt'] ??
              false) ==
          true,
      soundEnabled:
          (json['soundEnabled'] ?? json['sound_enabled'] ?? true) == true,
      reportedAt: DateTime.tryParse(
            (json['reportedAt'] ?? json['reported_at'] ?? '').toString(),
          ) ??
          DateTime.now().toUtc(),
    );
  }
}

/// Sự cố đang hoạt động trả về từ `GET /api/v1/mobile/alerts/active`.
class ActiveIncidentAlert {
  const ActiveIncidentAlert({
    required this.incidentId,
    required this.alarmEventId,
    required this.buildingId,
    this.floorId,
    this.zoneId,
    required this.eventType,
    required this.status,
    required this.activatedAt,
    this.deliveryId,
    this.deliveryStatus,
    required this.disclaimer,
  });

  final String incidentId;
  final String alarmEventId;
  final String buildingId;
  final String? floorId;
  final String? zoneId;
  final EventType eventType;
  final IncidentStatus status;
  final DateTime activatedAt;
  final String? deliveryId;
  final DeliveryStatus? deliveryStatus;
  final String disclaimer;

  bool get isStale =>
      DateTime.now().toUtc().difference(activatedAt.toUtc()).inSeconds >
      AppConfig.staleTtlSeconds;

  factory ActiveIncidentAlert.fromJson(Map<String, dynamic> json) {
    return ActiveIncidentAlert(
      incidentId: (json['incident_id'] ?? '').toString(),
      alarmEventId: (json['alarm_event_id'] ?? '').toString(),
      buildingId: (json['building_id'] ?? '').toString(),
      floorId: json['floor_id']?.toString(),
      zoneId: json['zone_id']?.toString(),
      eventType: EventType.fromWire(json['event_type']?.toString()),
      status: IncidentStatus.fromWire(json['status']?.toString()),
      activatedAt: DateTime.tryParse((json['activated_at'] ?? '').toString()) ??
          DateTime.now().toUtc(),
      deliveryId: json['delivery_id']?.toString(),
      deliveryStatus: json['delivery_status'] != null
          ? DeliveryStatus.fromWire(json['delivery_status']?.toString())
          : null,
      disclaimer: (json['disclaimer'] ?? AppConfig.supplementaryDisclaimer)
          .toString(),
    );
  }
}

/// Chi tiết sự kiện chuẩn hóa trả về từ `GET /api/v1/mobile/alerts/:alarmEventId`.
class NormalizedAlarmEvent {
  const NormalizedAlarmEvent({
    required this.id,
    required this.rawEventId,
    this.incidentId,
    required this.gatewayId,
    required this.buildingId,
    this.floorId,
    this.zoneId,
    required this.eventType,
    required this.disposition,
    required this.sequenceNo,
    required this.gatewayOccurredAt,
    required this.serverReceivedAt,
    required this.processedAt,
    required this.correlationId,
    required this.isStaleReplay,
    required this.summaryMessage,
  });

  final String id;
  final String rawEventId;
  final String? incidentId;
  final String gatewayId;
  final String buildingId;
  final String? floorId;
  final String? zoneId;
  final EventType eventType;
  final String disposition;
  final int sequenceNo;
  final DateTime gatewayOccurredAt;
  final DateTime serverReceivedAt;
  final DateTime processedAt;
  final String correlationId;
  final bool isStaleReplay;
  final String summaryMessage;

  bool get isStale =>
      isStaleReplay ||
      DateTime.now().toUtc().difference(gatewayOccurredAt.toUtc()).inSeconds >
          AppConfig.staleTtlSeconds;

  factory NormalizedAlarmEvent.fromJson(Map<String, dynamic> json) {
    return NormalizedAlarmEvent(
      id: (json['id'] ?? '').toString(),
      rawEventId: (json['rawEventId'] ?? '').toString(),
      incidentId: json['incidentId']?.toString(),
      gatewayId: (json['gatewayId'] ?? '').toString(),
      buildingId: (json['buildingId'] ?? '').toString(),
      floorId: json['floorId']?.toString(),
      zoneId: json['zoneId']?.toString(),
      eventType: EventType.fromWire(json['eventType']?.toString()),
      disposition: (json['disposition'] ?? '').toString(),
      sequenceNo: (json['sequenceNo'] as num?)?.toInt() ?? 0,
      gatewayOccurredAt:
          DateTime.tryParse((json['gatewayOccurredAt'] ?? '').toString()) ??
              DateTime.now().toUtc(),
      serverReceivedAt:
          DateTime.tryParse((json['serverReceivedAt'] ?? '').toString()) ??
              DateTime.now().toUtc(),
      processedAt: DateTime.tryParse((json['processedAt'] ?? '').toString()) ??
          DateTime.now().toUtc(),
      correlationId: (json['correlationId'] ?? '').toString(),
      isStaleReplay: json['isStaleReplay'] == true,
      summaryMessage: (json['summaryMessage'] ?? '').toString(),
    );
  }
}

/// Bản ghi lịch sử giao nhận trả về từ `GET /api/v1/mobile/alerts/history`.
class NotificationDeliveryRecord {
  const NotificationDeliveryRecord({
    required this.id,
    required this.alarmEventId,
    this.incidentId,
    required this.buildingId,
    required this.userId,
    required this.deviceId,
    required this.platform,
    required this.pushProvider,
    required this.eventType,
    required this.deliveryStatus,
    required this.attempts,
    required this.submittedAt,
    this.providerAcceptedAt,
    this.deliveredToDeviceAt,
    this.acknowledgedByUserAt,
    required this.expiresAt,
    required this.correlationId,
    this.failureReason,
  });

  final String id;
  final String alarmEventId;
  final String? incidentId;
  final String buildingId;
  final String userId;
  final String deviceId;
  final String platform;
  final String pushProvider;
  final EventType eventType;
  final DeliveryStatus deliveryStatus;
  final int attempts;
  final DateTime submittedAt;
  final DateTime? providerAcceptedAt;
  final DateTime? deliveredToDeviceAt;
  final DateTime? acknowledgedByUserAt;
  final DateTime expiresAt;
  final String correlationId;
  final String? failureReason;

  bool get isAcknowledged =>
      deliveryStatus == DeliveryStatus.acknowledgedByUser ||
      acknowledgedByUserAt != null;

  factory NotificationDeliveryRecord.fromJson(Map<String, dynamic> json) {
    return NotificationDeliveryRecord(
      id: (json['id'] ?? '').toString(),
      alarmEventId: (json['alarmEventId'] ?? '').toString(),
      incidentId: json['incidentId']?.toString(),
      buildingId: (json['buildingId'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      deviceId: (json['deviceId'] ?? '').toString(),
      platform: (json['platform'] ?? '').toString(),
      pushProvider: (json['pushProvider'] ?? '').toString(),
      eventType: EventType.fromWire(json['eventType']?.toString()),
      deliveryStatus:
          DeliveryStatus.fromWire(json['deliveryStatus']?.toString()),
      attempts: (json['attempts'] as num?)?.toInt() ?? 0,
      submittedAt: DateTime.tryParse((json['submittedAt'] ?? '').toString()) ??
          DateTime.now().toUtc(),
      providerAcceptedAt: json['providerAcceptedAt'] != null
          ? DateTime.tryParse(json['providerAcceptedAt'].toString())
          : null,
      deliveredToDeviceAt: json['deliveredToDeviceAt'] != null
          ? DateTime.tryParse(json['deliveredToDeviceAt'].toString())
          : null,
      acknowledgedByUserAt: json['acknowledgedByUserAt'] != null
          ? DateTime.tryParse(json['acknowledgedByUserAt'].toString())
          : null,
      expiresAt: DateTime.tryParse((json['expiresAt'] ?? '').toString()) ??
          DateTime.now().toUtc(),
      correlationId: (json['correlationId'] ?? '').toString(),
      failureReason: json['failureReason']?.toString(),
    );
  }
}

/// Dữ liệu hợp nhất để mở màn hình khẩn cấp `MOB-05` (từ Push, Active Alert, hoặc History).
class EmergencyAlertPayload {
  const EmergencyAlertPayload({
    required this.alarmEventId,
    this.deliveryId,
    this.incidentId,
    required this.buildingId,
    this.buildingName,
    this.floorId,
    this.zoneId,
    required this.eventType,
    this.incidentStatus,
    this.deliveryStatus,
    required this.occurredAt,
    this.summaryMessage,
    this.acknowledgedAt,
  });

  final String alarmEventId;
  final String? deliveryId;
  final String? incidentId;
  final String buildingId;
  final String? buildingName;
  final String? floorId;
  final String? zoneId;
  final EventType eventType;
  final IncidentStatus? incidentStatus;
  final DeliveryStatus? deliveryStatus;
  final DateTime occurredAt;
  final String? summaryMessage;
  final DateTime? acknowledgedAt;

  bool get isStale =>
      DateTime.now().toUtc().difference(occurredAt.toUtc()).inSeconds >
      AppConfig.staleTtlSeconds;

  /// Hỗ trợ cả camelCase (Backend Sprint 1 Outbox) và snake_case (`NOTIFICATION_FLOW.md`).
  factory EmergencyAlertPayload.fromPushMap(Map<String, dynamic> map) {
    final occurredRaw = (map['occurredAt'] ??
            map['gateway_observed_at'] ??
            map['gatewayOccurredAt'] ??
            '')
        .toString();

    return EmergencyAlertPayload(
      alarmEventId:
          (map['alarmEventId'] ?? map['alarm_event_id'] ?? '').toString(),
      deliveryId: (map['deliveryId'] ?? map['delivery_id'])?.toString(),
      incidentId: (map['incidentId'] ?? map['incident_id'])?.toString(),
      buildingId: (map['buildingId'] ?? map['building_id'] ?? 'unknown').toString(),
      buildingName: (map['buildingName'] ?? map['building_name'])?.toString(),
      floorId: (map['floorId'] ?? map['floor_id'] ?? map['floor_name'])?.toString(),
      zoneId: (map['zoneId'] ?? map['zone_id'] ?? map['zone_name'])?.toString(),
      eventType: EventType.fromWire(
        (map['eventType'] ?? map['event_type'])?.toString(),
      ),
      occurredAt: DateTime.tryParse(occurredRaw) ?? DateTime.now().toUtc(),
      summaryMessage:
          (map['summaryMessage'] ?? map['summary_message'])?.toString(),
    );
  }

  factory EmergencyAlertPayload.fromActiveIncident(ActiveIncidentAlert alert) {
    return EmergencyAlertPayload(
      alarmEventId: alert.alarmEventId,
      deliveryId: alert.deliveryId,
      incidentId: alert.incidentId,
      buildingId: alert.buildingId,
      floorId: alert.floorId,
      zoneId: alert.zoneId,
      eventType: alert.eventType,
      incidentStatus: alert.status,
      deliveryStatus: alert.deliveryStatus,
      occurredAt: alert.activatedAt,
    );
  }

  factory EmergencyAlertPayload.fromDeliveryRecord(
    NotificationDeliveryRecord record,
  ) {
    return EmergencyAlertPayload(
      alarmEventId: record.alarmEventId,
      deliveryId: record.id,
      incidentId: record.incidentId,
      buildingId: record.buildingId,
      eventType: record.eventType,
      deliveryStatus: record.deliveryStatus,
      occurredAt: record.submittedAt,
      acknowledgedAt: record.acknowledgedByUserAt,
    );
  }
}

/// Kết quả gọi `POST /api/v1/mobile/devices/self-test`.
class SelfTestResponse {
  const SelfTestResponse({
    required this.status,
    this.deliveryId,
    required this.eventType,
    required this.correlationId,
  });

  final String status;
  final String? deliveryId;
  final EventType eventType;
  final String correlationId;

  factory SelfTestResponse.fromJson(Map<String, dynamic> json) {
    return SelfTestResponse(
      status: (json['status'] ?? 'ACCEPTED').toString(),
      deliveryId: json['delivery_id']?.toString(),
      eventType: EventType.fromWire(json['event_type']?.toString()),
      correlationId: (json['correlation_id'] ?? '').toString(),
    );
  }
}
