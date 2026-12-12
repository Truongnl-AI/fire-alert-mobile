import 'package:flutter/material.dart';

import '../main.dart';
import '../models/fam_models.dart';
import '../state/app_state.dart';
import 'onboarding_disclaimer_screen.dart';

/// MOB-07: Profile & Device Settings.
///
/// - Thông tin tài khoản, vai trò, tòa nhà liên kết.
/// - Thông tin thiết bị, trạng thái Push Token, mở nhanh `MOB-03`.
/// - Xem lại Tuyên bố An toàn Bổ trợ (`MOB-01`).
/// - Đăng xuất an toàn kèm hộp thoại cảnh báo ngừng nhận cảnh báo cháy.
class ProfileSettingsScreen extends StatelessWidget {
  const ProfileSettingsScreen({
    super.key,
    required this.appState,
  });

  final FamAppState appState;

  Future<void> _confirmLogout(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Xác nhận Đăng xuất'),
        content: const Text(
          'Khi đăng xuất, thiết bị này sẽ ngừng nhận cảnh báo cháy của tòa nhà '
          'cho tới khi bạn đăng nhập lại.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFB91C1C),
            ),
            child: const Text('Đăng xuất'),
          ),
        ],
      ),
    );

    if (confirmed == true && context.mounted) {
      await appState.logout();
      if (!context.mounted) return;
      Navigator.of(context).pushNamedAndRemoveUntil(
        FamRoutes.login,
        (route) => false,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = appState.currentUser;
    final readinessLabel = switch (appState.readinessLevel) {
      ReadinessLevel.ready => 'READY (Sẵn sàng)',
      ReadinessLevel.attentionRequired => 'ATTENTION_REQUIRED (Cần kiểm tra)',
      ReadinessLevel.notReady => 'NOT_READY (Chưa sẵn sàng)',
    };

    return Scaffold(
      appBar: AppBar(
        title: const Text('Hồ sơ & Cài đặt Thiết bị'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Thông tin Tài khoản',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                  const SizedBox(height: 12),
                  _SettingRow('Họ tên', user?.fullName ?? '-'),
                  _SettingRow('Email', user?.email ?? '-'),
                  _SettingRow('Vai trò (RBAC)', user?.role.wireValue ?? '-'),
                  _SettingRow(
                    'Tòa nhà liên kết',
                    user?.buildingIds.join(', ') ?? '-',
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Thiết bị hiện tại',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                  const SizedBox(height: 12),
                  _SettingRow('Device ID', appState.deviceId),
                  _SettingRow('Thiết bị / Hãng', appState.deviceModel),
                  _SettingRow('Hệ điều hành', appState.osVersion),
                  _SettingRow('Trạng thái Push Token', appState.tokenStatus),
                  _SettingRow('Độ sẵn sàng (Readiness)', readinessLabel),
                  _SettingRow('Phiên bản ứng dụng', appState.appVersion),
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: () =>
                          Navigator.of(context).pushNamed(FamRoutes.readiness),
                      icon: const Icon(Icons.health_and_safety_outlined),
                      label: const Text('Mở Kiểm tra Sẵn sàng (MOB-03)'),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: ListTile(
              leading: const Icon(Icons.gavel_outlined),
              title: const Text('Xem lại Tuyên bố An toàn Bổ trợ'),
              subtitle: const Text(
                'Vai trò kênh bổ trợ & giới hạn âm thanh hệ điều hành',
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => OnboardingDisclaimerScreen(
                      appState: appState,
                      isReviewMode: true,
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 24),
          SizedBox(
            height: 52,
            child: OutlinedButton.icon(
              onPressed: () => _confirmLogout(context),
              icon: const Icon(Icons.logout, color: Color(0xFFB91C1C)),
              label: const Text(
                'Đăng xuất',
                style: TextStyle(
                  color: Color(0xFFB91C1C),
                  fontWeight: FontWeight.bold,
                  fontSize: 15,
                ),
              ),
              style: OutlinedButton.styleFrom(
                side: const BorderSide(color: Color(0xFFB91C1C)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SettingRow extends StatelessWidget {
  const _SettingRow(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 145,
            child: Text(
              label,
              style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
