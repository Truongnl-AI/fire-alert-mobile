import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../config/app_config.dart';
import '../main.dart';
import '../models/fam_models.dart';
import '../state/app_state.dart';

/// MOB-04: Home / Building Status.
///
/// - Hiển thị trạng thái tòa nhà (`NORMAL` / `ACTIVE_FIRE` / `TEST_DRILL`).
/// - Readiness Warning Banner cố định khi thiết bị chưa `READY`.
/// - Active Alert Banner mở thẳng `MOB-05`.
/// - Offline banner + Pull-to-refresh đồng bộ từ `/api/v1/mobile/alerts/active`.
class HomeStatusScreen extends StatefulWidget {
  const HomeStatusScreen({
    super.key,
    required this.appState,
  });

  final FamAppState appState;

  @override
  State<HomeStatusScreen> createState() => _HomeStatusScreenState();
}

class _HomeStatusScreenState extends State<HomeStatusScreen> {
  @override
  void initState() {
    super.initState();
    widget.appState.addListener(_onStateChanged);
    widget.appState.refreshActiveAlerts();
  }

  @override
  void dispose() {
    widget.appState.removeListener(_onStateChanged);
    super.dispose();
  }

  void _onStateChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _onRefresh() async {
    await widget.appState.refreshActiveAlerts();
    await widget.appState.checkAndReportReadiness();
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.appState.currentUser;
    final activeAlerts = widget.appState.activeAlerts;
    final readinessLevel = widget.appState.readinessLevel;
    final primaryAlert = activeAlerts.isNotEmpty ? activeAlerts.first : null;
    final isFire = primaryAlert?.eventType == EventType.fireAlarm;
    final isDrill = primaryAlert?.eventType == EventType.testDrill;
    final syncedStr = widget.appState.lastSyncedAt != null
        ? DateFormat('HH:mm:ss dd/MM/yyyy')
            .format(widget.appState.lastSyncedAt!.toLocal())
        : 'Chưa đồng bộ';

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              user?.buildingIds.isNotEmpty == true
                  ? 'Tòa nhà: ${user!.buildingIds.join(', ')}'
                  : 'Fire Alert Mobile',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            if (user != null)
              Text(
                '${user.fullName} • ${user.role.wireValue}',
                style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
              ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.person_outline),
            tooltip: 'Tài khoản & Cài đặt',
            onPressed: () =>
                Navigator.of(context).pushNamed(FamRoutes.profile),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _onRefresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            // 1. Offline / Reconnect Banner
            if (widget.appState.isOffline) ...[
              Container(
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: const Color(0xFF334155),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Row(
                  children: [
                    Icon(Icons.wifi_off, color: Colors.white),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Không có kết nối mạng – Dữ liệu có thể chưa cập nhật. Kéo xuống để đồng bộ lại.',
                        style: TextStyle(color: Colors.white, fontSize: 13),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            // 2. Readiness Warning Banner
            if (readinessLevel != ReadinessLevel.ready) ...[
              InkWell(
                onTap: () =>
                    Navigator.of(context).pushNamed(FamRoutes.readiness),
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: readinessLevel == ReadinessLevel.notReady
                        ? const Color(0xFFFEF2F2)
                        : const Color(0xFFFFFBEB),
                    border: Border.all(
                      color: readinessLevel == ReadinessLevel.notReady
                          ? const Color(0xFFB91C1C)
                          : const Color(0xFFD97706),
                    ),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.notification_important_outlined,
                        color: readinessLevel == ReadinessLevel.notReady
                            ? const Color(0xFFB91C1C)
                            : const Color(0xFFB45309),
                      ),
                      const SizedBox(width: 10),
                      const Expanded(
                        child: Text(
                          'Thiết bị chưa sẵn sàng nhận cảnh báo khẩn cấp – Chạm để kiểm tra ngay',
                          style: TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 13.5,
                          ),
                        ),
                      ),
                      const Icon(Icons.chevron_right),
                    ],
                  ),
                ),
              ),
            ],

            // 3. Building Status Hero Card / Active Alert Banner
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: primaryAlert == null
                    ? const Color(0xFF15803D)
                    : isFire
                        ? const Color(0xFFB91C1C)
                        : isDrill
                            ? const Color(0xFFD97706)
                            : const Color(0xFFB45309),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        primaryAlert == null
                            ? Icons.verified_user_outlined
                            : isFire
                                ? Icons.local_fire_department
                                : Icons.campaign_outlined,
                        color: Colors.white,
                        size: 32,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          primaryAlert == null
                              ? 'TRẠNG THÁI BÌNH THƯỜNG'
                              : isDrill
                                  ? '[TEST / DIỄN TẬP] ĐANG DIỄN RA'
                                  : primaryAlert.eventType.displayLabelVi,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 18,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    primaryAlert == null
                        ? 'Hệ thống đang giám sát bình thường. Không có sự cố báo cháy đang hoạt động.'
                        : 'Tòa nhà: ${primaryAlert.buildingId} • '
                            'Khu vực: ${primaryAlert.zoneId ?? primaryAlert.floorId ?? 'Toàn tòa nhà (Tín hiệu trung tâm)'}\n'
                            'Trạng thái: ${primaryAlert.status.displayLabelVi}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 14,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Cập nhật gần nhất: $syncedStr',
                    style: const TextStyle(
                      color: Colors.white70,
                      fontSize: 12,
                    ),
                  ),
                  if (primaryAlert != null) ...[
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      height: 52,
                      child: FilledButton(
                        onPressed: () {
                          Navigator.of(context).pushNamed(
                            FamRoutes.emergencyAlert,
                            arguments: EmergencyAlertPayload.fromActiveIncident(
                              primaryAlert,
                            ),
                          );
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: isFire
                              ? const Color(0xFFB91C1C)
                              : const Color(0xFF92400E),
                        ),
                        child: const Text(
                          'XEM CHI TIẾT & XÁC NHẬN (ACK)',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),

            // 4. Danh sách sự cố khác (nếu > 1)
            if (activeAlerts.length > 1) ...[
              const SizedBox(height: 16),
              const Text(
                'Các cảnh báo đang hoạt động khác',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
              ),
              const SizedBox(height: 8),
              ...activeAlerts.skip(1).map(
                    (alert) => Card(
                      child: ListTile(
                        leading: Icon(
                          alert.eventType == EventType.fireAlarm
                              ? Icons.local_fire_department
                              : Icons.warning_amber,
                          color: alert.eventType == EventType.fireAlarm
                              ? const Color(0xFFB91C1C)
                              : const Color(0xFFD97706),
                        ),
                        title: Text(alert.eventType.displayLabelVi),
                        subtitle: Text(
                          'Tòa nhà ${alert.buildingId} • ${alert.status.displayLabelVi}',
                        ),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => Navigator.of(context).pushNamed(
                          FamRoutes.emergencyAlert,
                          arguments:
                              EmergencyAlertPayload.fromActiveIncident(alert),
                        ),
                      ),
                    ),
                  ),
            ],

            // 5. Quick Actions
            const SizedBox(height: 20),
            const Text(
              'Thao tác nhanh',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: _QuickActionCard(
                    icon: Icons.history,
                    label: 'Lịch sử\nthông báo',
                    onTap: () =>
                        Navigator.of(context).pushNamed(FamRoutes.history),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _QuickActionCard(
                    icon: Icons.health_and_safety_outlined,
                    label: 'Kiểm tra\nsẵn sàng',
                    onTap: () =>
                        Navigator.of(context).pushNamed(FamRoutes.readiness),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _QuickActionCard(
                    icon: Icons.settings_outlined,
                    label: 'Hồ sơ &\nThiết bị',
                    onTap: () =>
                        Navigator.of(context).pushNamed(FamRoutes.profile),
                  ),
                ),
              ],
            ),

            // 6. Footer Supplementary Disclaimer
            const SizedBox(height: 24),
            const Text(
              AppConfig.supplementaryDisclaimer,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 12,
                color: Color(0xFF64748B),
                height: 1.4,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  const _QuickActionCard({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
        decoration: BoxDecoration(
          color: const Color(0xFFF8FAFC),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(
          children: [
            Icon(icon, color: const Color(0xFF1E293B)),
            const SizedBox(height: 8),
            Text(
              label,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
