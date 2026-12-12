import 'package:flutter/material.dart';

import '../config/app_config.dart';
import '../main.dart';
import '../state/app_state.dart';

/// MOB-01: Onboarding & Mandatory Supplementary Safety Disclaimer.
///
/// Bắt buộc tuyên bố rõ:
/// 1. Mobile App CHỈ là kênh thông báo bổ trợ, KHÔNG thay thế tủ trung tâm báo cháy
///    kiểm định (FACP), còi/đèn và quy trình sơ tán tại tòa nhà.
/// 2. KHÔNG cam kết 100% phát âm thanh/rung/giao nhận khi iOS (nút gạt Im lặng khi
///    chưa có Critical Alerts), Android (DND, tối ưu pin OEM) hoặc mạng di động chặn.
class OnboardingDisclaimerScreen extends StatefulWidget {
  const OnboardingDisclaimerScreen({
    super.key,
    required this.appState,
    this.isReviewMode = false,
  });

  final FamAppState appState;
  final bool isReviewMode;

  @override
  State<OnboardingDisclaimerScreen> createState() =>
      _OnboardingDisclaimerScreenState();
}

class _OnboardingDisclaimerScreenState
    extends State<OnboardingDisclaimerScreen> {
  bool _accepted = false;
  bool _saving = false;

  Future<void> _onContinue() async {
    if (!_accepted || _saving) return;
    setState(() => _saving = true);
    await widget.appState.acceptDisclaimer();
    if (!mounted) return;
    setState(() => _saving = false);

    if (widget.isReviewMode) {
      Navigator.of(context).pop();
      return;
    }

    final nextRoute =
        widget.appState.isLoggedIn ? FamRoutes.home : FamRoutes.login;
    Navigator.of(context).pushReplacementNamed(nextRoute);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Tuyên bố An toàn Bổ trợ'),
        automaticallyImplyLeading: widget.isReviewMode,
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF2F2),
                        border: Border.all(
                          color: const Color(0xFFB91C1C),
                          width: 1.5,
                        ),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.warning_amber_rounded,
                            color: Color(0xFFB91C1C),
                            size: 36,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'KÊNH THÔNG BÁO BỔ TRỢ',
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    color: const Color(0xFFB91C1C),
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                const Text(
                                  AppConfig.supplementaryDisclaimer,
                                  style: TextStyle(
                                    fontSize: 15,
                                    height: 1.4,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                    Text(
                      'Giới hạn kỹ thuật & Hệ điều hành (Minh bạch 100%)',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 12),
                    const _LimitationCard(
                      icon: Icons.security_outlined,
                      title: '1. Không thay thế hệ thống báo cháy tòa nhà (FACP)',
                      body:
                          'Ứng dụng nhận tín hiệu từ Edge Gateway kết nối tủ báo cháy. '
                          'Trong mọi tình huống, còi/đèn tại tòa nhà và hướng dẫn của lực lượng PCCC luôn là nguồn ưu tiên cao nhất.',
                    ),
                    const SizedBox(height: 10),
                    const _LimitationCard(
                      icon: Icons.volume_off_outlined,
                      title: '2. Không cam kết 100% âm thanh/rung khi OS hạn chế',
                      body:
                          '• iOS (bản Trial): Sử dụng thông báo Time Sensitive (vượt Focus/DND nếu được cho phép), '
                          'nhưng KHÔNG vượt qua nút gạt Im lặng (Mute Switch). Tính năng Critical Alerts đang ở trạng thái DEFERRED_FOR_TRIAL.\n'
                          '• Android: Âm thanh và độ trễ phụ thuộc quyền Thông báo, chế độ Không làm phiền (DND) và cấu hình tối ưu pin của từng hãng (Xiaomi, Samsung, Oppo, Vivo).',
                    ),
                    const SizedBox(height: 10),
                    const _LimitationCard(
                      icon: Icons.wifi_off_outlined,
                      title: '3. Phụ thuộc kết nối mạng & trạng thái thiết bị',
                      body:
                          'Thiết bị mất kết nối Internet (Wi-Fi/4G/5G), hết pin, tắt nguồn hoặc bị buộc dừng (Force Stop) sẽ không thể nhận thông báo đẩy tức thời.',
                    ),
                  ],
                ),
              ),
            ),
            if (!widget.isReviewMode)
              Container(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surface,
                  border: Border(
                    top: BorderSide(color: theme.dividerColor),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    CheckboxListTile(
                      value: _accepted,
                      onChanged: (val) =>
                          setState(() => _accepted = val ?? false),
                      controlAffinity: ListTileControlAffinity.leading,
                      contentPadding: EdgeInsets.zero,
                      title: const Text(
                        'Tôi đã hiểu ứng dụng chỉ là kênh thông báo bổ trợ, '
                        'không thay thế hệ thống báo cháy kiểm định và âm thanh/rung '
                        'phụ thuộc cài đặt hệ điều hành.',
                        style: TextStyle(fontSize: 13.5),
                      ),
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      height: 52,
                      child: FilledButton(
                        onPressed: (_accepted && !_saving) ? _onContinue : null,
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFFB91C1C),
                        ),
                        child: _saving
                            ? const SizedBox(
                                height: 22,
                                width: 22,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2.5,
                                  color: Colors.white,
                                ),
                              )
                            : const Text(
                                'Tiếp tục',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _LimitationCard extends StatelessWidget {
  const _LimitationCard({
    required this.icon,
    required this.title,
    required this.body,
  });

  final IconData icon;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      color: const Color(0xFFF8FAFC),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: Color(0xFFE2E8F0)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: const Color(0xFF334155), size: 22),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    body,
                    style: const TextStyle(
                      fontSize: 13.5,
                      height: 1.4,
                      color: Color(0xFF475569),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
