import 'dart:io';

import 'package:flutter/material.dart';

import '../config/app_config.dart';
import '../main.dart';
import '../models/fam_models.dart';
import '../state/app_state.dart';

/// MOB-03: Alert Readiness Check, OEM Battery Guide & Self-Test Alert.
///
/// - Kiểm tra quyền Notification thực tế.
/// - Cảnh báo trung thực về DND / Nút gạt Im lặng (Mute Switch).
/// - Hướng dẫn tắt tối ưu pin theo từng hãng Android OEM (Xiaomi, Samsung, Oppo, Vivo).
/// - Nút Self-Test Alert gọi `POST /api/v1/mobile/devices/self-test`.
class AlertReadinessScreen extends StatefulWidget {
  const AlertReadinessScreen({
    super.key,
    required this.appState,
  });

  final FamAppState appState;

  @override
  State<AlertReadinessScreen> createState() => _AlertReadinessScreenState();
}

class _AlertReadinessScreenState extends State<AlertReadinessScreen> {
  bool _checking = false;
  bool _sendingSelfTest = false;
  String? _selfTestMessage;

  @override
  void initState() {
    super.initState();
    _refreshReadiness();
  }

  Future<void> _refreshReadiness() async {
    setState(() => _checking = true);
    await widget.appState.checkAndReportReadiness();
    if (mounted) setState(() => _checking = false);
  }

  Future<void> _sendSelfTest() async {
    if (_sendingSelfTest) return;
    setState(() {
      _sendingSelfTest = true;
      _selfTestMessage = null;
    });
    try {
      final res = await widget.appState.triggerSelfTest();
      if (!mounted) return;
      setState(() {
        _selfTestMessage =
            'Đã gửi yêu cầu tự kiểm tra (${res.eventType.wireValue}, delivery_id: ${res.deliveryId ?? 'N/A'}). '
            'Hãy thử khóa màn hình để kiểm chứng âm thanh/rung thực tế trên máy.';
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _selfTestMessage = 'Không thể gửi cảnh báo thử nghiệm: $e';
      });
    } finally {
      if (mounted) setState(() => _sendingSelfTest = false);
    }
  }

  String _oemGuideForManufacturer(String oem) {
    final lower = oem.toLowerCase();
    if (lower.contains('xiaomi') || lower.contains('redmi') || lower.contains('poco')) {
      return 'Xiaomi / MIUI / HyperOS:\n'
          '1. Cài đặt → Ứng dụng → Quản lý ứng dụng → Fire Alert.\n'
          '2. Bật "Tự khởi chạy" (Autostart).\n'
          '3. Trình tiết kiệm pin → Chọn "Không hạn chế" (No restrictions).\n'
          '4. Thông báo → Đảm bảo kênh "${AppConfig.androidEmergencyChannelId}" bật Âm thanh & Nổi.';
    }
    if (lower.contains('samsung')) {
      return 'Samsung / OneUI:\n'
          '1. Cài đặt → Ứng dụng → Fire Alert → Pin → Chọn "Không bị hạn chế" (Unrestricted).\n'
          '2. Chăm sóc thiết bị → Pin → Giới hạn sử dụng nền → Thêm Fire Alert vào "Ứng dụng không bao giờ ngủ".';
    }
    if (lower.contains('oppo') || lower.contains('realme') || lower.contains('oneplus')) {
      return 'Oppo / ColorOS / Realme:\n'
          '1. Cài đặt → Ứng dụng → Fire Alert → Sử dụng pin.\n'
          '2. Bật "Cho phép hoạt động nền" và "Cho phép tự khởi chạy".\n'
          '3. Tắt tối ưu pin thông minh cho Fire Alert.';
    }
    if (lower.contains('vivo') || lower.contains('iqoo')) {
      return 'Vivo / FuntouchOS:\n'
          '1. Cài đặt → Pin → Mức tiêu thụ năng lượng nền → Bật "Cho phép tiêu thụ năng lượng nền cao" cho Fire Alert.\n'
          '2. Bật quyền "Tự khởi chạy" trong iManager.';
    }
    return 'Android (Xiaomi / Samsung / Oppo / Vivo / Hãng khác):\n'
        '• Vào Cài đặt → Pin → Tối ưu hóa pin → Đặt Fire Alert sang "Không hạn chế" (Unrestricted).\n'
        '• Bật "Tự khởi chạy" (Auto-start) nếu máy có mục này để tránh bị hệ thống chặn thông báo khi ở nền.';
  }

  @override
  Widget build(BuildContext context) {
    final readiness = widget.appState.readiness;
    final level = widget.appState.readinessLevel;
    final isIos = Platform.isIOS;

    final Color bannerColor;
    final String bannerTitle;
    final String bannerSubtitle;
    switch (level) {
      case ReadinessLevel.ready:
        bannerColor = const Color(0xFF15803D);
        bannerTitle = 'SẴN SÀNG (READY)';
        bannerSubtitle =
            'Thiết bị đã bật các quyền khuyến nghị. Vẫn có thể bị ảnh hưởng nếu bật Im lặng/mất mạng.';
      case ReadinessLevel.attentionRequired:
        bannerColor = const Color(0xFFD97706);
        bannerTitle = 'CẦN BỔ SUNG CÀI ĐẶT (ATTENTION REQUIRED)';
        bannerSubtitle =
            'Một số cài đặt OS (Tối ưu pin OEM / Time Sensitive / Âm thanh) chưa tối ưu.';
      case ReadinessLevel.notReady:
        bannerColor = const Color(0xFFB91C1C);
        bannerTitle = 'CHƯA SẴN SÀNG (NOT READY)';
        bannerSubtitle =
            'Quyền Thông báo đang bị tắt. Thiết bị sẽ KHÔNG nhận được cảnh báo cháy từ ứng dụng.';
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Kiểm tra Sẵn sàng Cảnh báo'),
        actions: [
          IconButton(
            onPressed: _checking ? null : _refreshReadiness,
            icon: const Icon(Icons.refresh),
            tooltip: 'Kiểm tra lại',
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // 1. Readiness Score Card
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: bannerColor,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  bannerTitle,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                    fontSize: 16,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  bannerSubtitle,
                  style: const TextStyle(color: Colors.white, height: 1.35),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // 2. Cảnh báo trung thực về DND / Mute Switch
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFFFFBEB),
              border: Border.all(color: const Color(0xFFF59E0B)),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.info_outline, color: Color(0xFFB45309)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    isIos
                        ? 'Cảnh báo trung thực iOS (Bản Trial): Khi gạt nút Im lặng (Mute Switch) '
                            'trên iPhone, máy sẽ KHÔNG phát âm thanh thông báo. Apple Critical Alerts '
                            'hiện ở trạng thái DEFERRED_FOR_TRIAL.'
                        : 'Cảnh báo trung thực Android: Nếu thiết bị đang bật chế độ Im lặng hoặc '
                            'Không làm phiền (DND) mà chưa cấp phép "Override DND" cho kênh '
                            '"${AppConfig.androidEmergencyChannelId}", âm thanh báo cháy có thể bị hệ điều hành tắt tiếng.',
                    style: const TextStyle(fontSize: 13, height: 1.4),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // 3. Checklist Items
          _ReadinessTile(
            title: 'Quyền hiển thị Thông báo (Notifications)',
            subtitle: readiness?.notificationPermissionGranted == true
                ? 'Đã cấp quyền'
                : 'Chưa cấp quyền — Bắt buộc bật để nhận cảnh báo',
            ok: readiness?.notificationPermissionGranted == true,
            actionLabel: readiness?.notificationPermissionGranted == true
                ? 'Mở cài đặt'
                : 'Cấp quyền',
            onAction: () async {
              if (readiness?.notificationPermissionGranted == true) {
                await widget.appState.pushService
                    .openNativeSettings('notifications');
              } else {
                await widget.appState.requestNotificationPermission();
              }
            },
          ),
          if (isIos) ...[
            _ReadinessTile(
              title: 'iOS Time Sensitive Notifications',
              subtitle: readiness?.timeSensitiveEnabled == true
                  ? 'Đã bật (hỗ trợ vượt Focus/DND khi người dùng cho phép)'
                  : 'Kiểm tra trong Cài đặt → Thông báo → Fire Alert → Time Sensitive',
              ok: readiness?.timeSensitiveEnabled == true,
              actionLabel: 'Mở Cài đặt',
              onAction: () => widget.appState.pushService
                  .openNativeSettings('notifications'),
            ),
            if (AppConfig.enableIosCriticalAlerts)
              _ReadinessTile(
                title: 'Apple Critical Alerts (Post-Trial Hook)',
                subtitle: readiness?.criticalAlertsEnabled == true
                    ? 'Đã kích hoạt'
                    : 'Chưa bật',
                ok: readiness?.criticalAlertsEnabled == true,
                actionLabel: 'Yêu cầu',
                onAction: () async {
                  await widget.appState.pushService
                      .requestAppleCriticalAlertsHook();
                  await _refreshReadiness();
                },
              ),
          ] else ...[
            _ReadinessTile(
              title: 'Kênh khẩn cấp "${AppConfig.androidEmergencyChannelId}"',
              subtitle:
                  'Ưu tiên cao (IMPORTANCE_HIGH), âm thanh USAGE_ALARM, rung mạnh.',
              ok: readiness?.soundEnabled == true,
              actionLabel: 'Kiểm tra kênh',
              onAction: () => widget.appState.pushService
                  .openNativeSettings('notifications'),
            ),
            _ReadinessTile(
              title: 'Bỏ qua Tối ưu hóa Pin (Battery Optimization)',
              subtitle: readiness?.batteryOptimizationExempt == true
                  ? 'Đã đặt Không hạn chế (Unrestricted)'
                  : 'Chưa bỏ qua tối ưu pin — Có nguy cơ bị trễ thông báo trên OEM Android',
              ok: readiness?.batteryOptimizationExempt == true,
              actionLabel: 'Cài đặt Pin',
              onAction: () =>
                  widget.appState.pushService.openNativeSettings('battery'),
            ),
            _ReadinessTile(
              title: 'Full-Screen Intent (Android 14+)',
              subtitle: readiness?.fullScreenIntentAllowed == true
                  ? 'Đã cho phép hiển thị toàn màn hình khi khóa máy'
                  : 'Chưa bật — Ứng dụng sẽ tự động fallback sang Heads-up Notification',
              ok: readiness?.fullScreenIntentAllowed == true,
              actionLabel: 'Mở Cài đặt',
              onAction: () => widget.appState.pushService
                  .openNativeSettings('full_screen_intent'),
            ),
            const SizedBox(height: 12),
            Card(
              elevation: 0,
              color: const Color(0xFFF8FAFC),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: const BorderSide(color: Color(0xFFE2E8F0)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Hướng dẫn Tối ưu Pin OEM (${widget.appState.oemManufacturer})',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14.5,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _oemGuideForManufacturer(widget.appState.oemManufacturer),
                      style: const TextStyle(fontSize: 13.5, height: 1.45),
                    ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 20),

          // 4. Self-Test Alert
          SizedBox(
            height: 52,
            child: FilledButton.icon(
              onPressed: _sendingSelfTest ? null : _sendSelfTest,
              icon: _sendingSelfTest
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.notifications_active_outlined),
              label: const Text(
                'Gửi cảnh báo thử nghiệm (Self-Test Alert)',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFD97706),
              ),
            ),
          ),
          if (_selfTestMessage != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDF4),
                border: Border.all(color: const Color(0xFF86EFAC)),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                _selfTestMessage!,
                style: const TextStyle(fontSize: 13.5),
              ),
            ),
          ],
          const SizedBox(height: 16),
          OutlinedButton(
            onPressed: () {
              Navigator.of(context).pushReplacementNamed(FamRoutes.home);
            },
            child: const Text('Đi tới Màn hình chính'),
          ),
        ],
      ),
    );
  }
}

class _ReadinessTile extends StatelessWidget {
  const _ReadinessTile({
    required this.title,
    required this.subtitle,
    required this.ok,
    required this.actionLabel,
    required this.onAction,
  });

  final String title;
  final String subtitle;
  final bool ok;
  final String actionLabel;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        leading: Icon(
          ok ? Icons.check_circle : Icons.warning_amber_rounded,
          color: ok ? const Color(0xFF15803D) : const Color(0xFFD97706),
        ),
        title: Text(
          title,
          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
        ),
        subtitle: Text(subtitle, style: const TextStyle(fontSize: 12.5)),
        trailing: TextButton(
          onPressed: onAction,
          child: Text(actionLabel),
        ),
      ),
    );
  }
}
