import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../config/app_config.dart';
import '../models/fam_models.dart';
import '../state/app_state.dart';

/// MOB-05: Emergency Fire Alert Detail (Màn hình khẩn cấp trọng yếu nhất).
///
/// Đảm bảo:
/// 1. Độ tương phản cao, phân biệt trực quan tuyệt đối `FIRE_ALARM` (Đỏ `#B91C1C`)
///    vs `[TEST / DIỄN TẬP]` (Cam `#D97706`) vs `ALL_CLEAR` (Xanh `#15803D`).
/// 2. Hiển thị Stale Alert Warning Banner nếu sự kiện cũ hơn `STALE_TTL_SECONDS` (300s)
///    và tự động gọi `GET /api/v1/mobile/alerts/:alarmEventId` để đối chiếu trạng thái.
/// 3. Hiển thị thời điểm gốc `occurredAt` cả giờ địa phương và UTC.
/// 4. Nút **XÁC NHẬN ĐÃ BIẾT (ACK)** kích thước lớn (chiều cao ≥ 56dp) gọi `/ack`.
class EmergencyAlertScreen extends StatefulWidget {
  const EmergencyAlertScreen({
    super.key,
    required this.appState,
    required this.initialPayload,
  });

  final FamAppState appState;
  final EmergencyAlertPayload initialPayload;

  @override
  State<EmergencyAlertScreen> createState() => _EmergencyAlertScreenState();
}

class _EmergencyAlertScreenState extends State<EmergencyAlertScreen> {
  NormalizedAlarmEvent? _liveEvent;
  bool _loadingLive = false;
  bool _acking = false;
  bool _acknowledged = false;
  DateTime? _acknowledgedAt;
  String? _statusMessage;

  @override
  void initState() {
    super.initState();
    _acknowledged = widget.initialPayload.deliveryStatus ==
            DeliveryStatus.acknowledgedByUser ||
        widget.initialPayload.acknowledgedAt != null;
    _acknowledgedAt = widget.initialPayload.acknowledgedAt;

    _fetchLiveEventDetail();
  }

  Future<void> _fetchLiveEventDetail() async {
    if (widget.initialPayload.alarmEventId.isEmpty) return;
    setState(() => _loadingLive = true);
    try {
      final ev = await widget.appState.apiClient
          .getAlertDetail(widget.initialPayload.alarmEventId);
      if (!mounted) return;
      setState(() {
        _liveEvent = ev;
      });
    } catch (_) {
      // Nếu mất mạng vẫn giữ nguyên payload ban đầu để không làm mất thông tin khẩn cấp.
    } finally {
      if (mounted) setState(() => _loadingLive = false);
    }
  }

  Future<void> _handleAck() async {
    if (_acking || _acknowledged) return;
    final deliveryId = widget.initialPayload.deliveryId;
    if (deliveryId == null || deliveryId.isEmpty) {
      setState(() {
        _statusMessage =
            'Không có delivery_id gắn với sự kiện này (mở trực tiếp khi chưa nhận push).';
      });
      return;
    }

    setState(() {
      _acking = true;
      _statusMessage = null;
    });
    try {
      final res = await widget.appState.apiClient.acknowledgeAlert(
        deliveryId: deliveryId,
        deviceId: widget.appState.deviceId,
        acknowledgedAtDevice: DateTime.now().toUtc(),
        userStatus: 'ACKNOWLEDGED_IN_APP',
      );
      if (!mounted) return;
      setState(() {
        _acknowledged = res.status == DeliveryStatus.acknowledgedByUser;
        _acknowledgedAt = res.acknowledgedAt;
        _statusMessage = 'Đã gửi xác nhận (ACKNOWLEDGED_BY_USER) thành công.';
      });
      await widget.appState.refreshActiveAlerts();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _statusMessage =
            'Gửi xác nhận thất bại do lỗi mạng ($e). Vui lòng thử bấm lại.';
      });
    } finally {
      if (mounted) setState(() => _acking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final eventType = _liveEvent?.eventType ?? widget.initialPayload.eventType;
    final occurredAt =
        _liveEvent?.gatewayOccurredAt ?? widget.initialPayload.occurredAt;
    final buildingId =
        _liveEvent?.buildingId ?? widget.initialPayload.buildingId;
    final floorId = _liveEvent?.floorId ?? widget.initialPayload.floorId;
    final zoneId = _liveEvent?.zoneId ?? widget.initialPayload.zoneId;
    final summaryMessage = _liveEvent?.summaryMessage ??
        widget.initialPayload.summaryMessage ??
        'Vui lòng kiểm tra thông báo từ Ban quản lý tòa nhà và tuân theo còi/đèn báo cháy.';

    final ageSeconds =
        DateTime.now().toUtc().difference(occurredAt.toUtc()).inSeconds;
    final isStale = (_liveEvent?.isStale ?? false) ||
        ageSeconds > AppConfig.staleTtlSeconds;

    final bool isFire = eventType == EventType.fireAlarm;
    final bool isDrill = eventType == EventType.testDrill;
    final bool isAllClear = eventType == EventType.allClear;

    final Color headerBg = isFire
        ? const Color(0xFFB91C1C)
        : isDrill
            ? const Color(0xFFD97706)
            : isAllClear
                ? const Color(0xFF15803D)
                : const Color(0xFFB45309);

    final localTimeStr =
        DateFormat('HH:mm:ss dd/MM/yyyy').format(occurredAt.toLocal());
    final utcTimeStr =
        '${DateFormat('yyyy-MM-dd HH:mm:ss').format(occurredAt.toUtc())} UTC';

    return Scaffold(
      appBar: AppBar(
        backgroundColor: headerBg,
        foregroundColor: Colors.white,
        title: Text(
          isDrill ? '[TEST / DIỄN TẬP]' : eventType.displayLabelVi,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        actions: [
          IconButton(
            onPressed: _loadingLive ? null : _fetchLiveEventDetail,
            icon: const Icon(Icons.refresh),
            tooltip: 'Cập nhật trạng thái mới nhất',
          ),
        ],
      ),
      body: Column(
        children: [
          // Top high-contrast header banner
          Container(
            width: double.infinity,
            color: headerBg,
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (isDrill)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(
                      color: Colors.black.withOpacity(0.25),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: const Text(
                      '[TEST / DIỄN TẬP – KHÔNG PHẢI CHÁY THẬT]',
                      style: TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 0.5,
                      ),
                    ),
                  ),
                Row(
                  children: [
                    Icon(
                      isFire
                          ? Icons.local_fire_department
                          : isDrill
                              ? Icons.science_outlined
                              : isAllClear
                                  ? Icons.check_circle_outline
                                  : Icons.warning_amber_rounded,
                      color: Colors.white,
                      size: 40,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        isFire
                            ? 'CẢNH BÁO CHÁY KHẨN CẤP'
                            : isDrill
                                ? 'THÔNG BÁO DIỄN TẬP / TỰ KIỂM TRA'
                                : eventType.displayLabelVi,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 22,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Stale Alert (> 300s) Warning Banner
                  if (isStale) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFFBEB),
                        border: Border.all(
                          color: const Color(0xFFD97706),
                          width: 1.5,
                        ),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.schedule,
                            color: Color(0xFFB45309),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Cảnh báo Stale (> ${AppConfig.staleTtlSeconds}s): '
                              'Thông báo này đã quá 5 phút kể từ thời điểm phát sinh gốc '
                              '(${(ageSeconds / 60).floor()} phút trước). '
                              'Vui lòng kiểm tra trạng thái mới nhất của tòa nhà.',
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF92400E),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  // Chi tiết sự kiện
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _InfoRow(
                            label: 'Tòa nhà',
                            value: widget.initialPayload.buildingName ?? buildingId,
                          ),
                          _InfoRow(
                            label: 'Tầng / Khu vực',
                            value: (floorId != null || zoneId != null)
                                ? '${floorId ?? '-'} / ${zoneId ?? '-'}'
                                : 'Toàn tòa nhà (Tín hiệu trung tâm)',
                          ),
                          _InfoRow(
                            label: 'Loại sự kiện',
                            value: eventType.wireValue,
                          ),
                          _InfoRow(
                            label: 'Thời điểm phát sinh (Giờ địa phương)',
                            value: localTimeStr,
                          ),
                          _InfoRow(
                            label: 'Thời điểm phát sinh gốc (UTC)',
                            value: utcTimeStr,
                          ),
                          if (widget.initialPayload.incidentStatus != null)
                            _InfoRow(
                              label: 'Trạng thái sự cố',
                              value: widget
                                  .initialPayload.incidentStatus!.displayLabelVi,
                            ),
                          const Divider(height: 20),
                          Text(
                            summaryMessage,
                            style: const TextStyle(
                              fontSize: 15,
                              height: 1.45,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Thẻ hướng dẫn sơ tán nhanh (offline-ready)
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      border: Border.all(color: const Color(0xFFCBD5E1)),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Hướng dẫn an toàn nhanh (Có sẵn Offline)',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                          ),
                        ),
                        SizedBox(height: 6),
                        Text(
                          '• Giữ bình tĩnh, KHÔNG sử dụng thang máy.\n'
                          '• Di chuyển theo lối thoát hiểm gần nhất và tuân theo hướng dẫn lực lượng PCCC tại chỗ.\n'
                          '• Gọi 114 khi cần hỗ trợ khẩn cấp.\n'
                          '• Ứng dụng chỉ là kênh bổ trợ, không thay thế còi/đèn tòa nhà.',
                          style: TextStyle(fontSize: 13.5, height: 1.45),
                        ),
                      ],
                    ),
                  ),

                  if (_statusMessage != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      _statusMessage!,
                      style: TextStyle(
                        color: _acknowledged
                            ? const Color(0xFF15803D)
                            : const Color(0xFFB91C1C),
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],

                  if (isDrill) ...[
                    const SizedBox(height: 14),
                    const Text(
                      '[TEST / DIỄN TẬP – KHÔNG PHẢI CHÁY THẬT]',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Color(0xFFB45309),
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),

          // Sticky Bottom Bar với nút ACK lớn >= 56dp
          SafeArea(
            top: false,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              decoration: BoxDecoration(
                color: Colors.white,
                border: Border(
                  top: BorderSide(color: Colors.grey.shade300),
                ),
              ),
              child: SizedBox(
                height: 60, // >= 56dp theo đặc tả MOB-05
                child: FilledButton.icon(
                  onPressed: (_acknowledged || _acking) ? null : _handleAck,
                  style: FilledButton.styleFrom(
                    backgroundColor: _acknowledged
                        ? const Color(0xFF15803D)
                        : headerBg,
                    disabledBackgroundColor: _acknowledged
                        ? const Color(0xFF15803D)
                        : Colors.grey.shade400,
                    disabledForegroundColor: Colors.white,
                  ),
                  icon: _acking
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(
                            strokeWidth: 2.5,
                            color: Colors.white,
                          ),
                        )
                      : Icon(
                          _acknowledged
                              ? Icons.check_circle
                              : Icons.touch_app_rounded,
                          size: 26,
                        ),
                  label: Text(
                    _acknowledged
                        ? 'ĐÃ XÁC NHẬN LÚC ${_acknowledgedAt != null ? DateFormat('HH:mm:ss').format(_acknowledgedAt!.toLocal()) : ''}'
                        : 'XÁC NHẬN ĐÃ BIẾT (ACK)',
                    style: const TextStyle(
                      fontSize: 16.5,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.label,
    required this.value,
  });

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
            width: 140,
            child: Text(
              label,
              style: const TextStyle(
                color: Color(0xFF64748B),
                fontSize: 13,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                fontSize: 13.5,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
