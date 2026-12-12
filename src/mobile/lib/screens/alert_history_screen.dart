import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../main.dart';
import '../models/fam_models.dart';
import '../state/app_state.dart';

/// MOB-06: Lịch sử Thông báo theo thứ tự thời gian (`GET /api/v1/mobile/alerts/history`).
class AlertHistoryScreen extends StatefulWidget {
  const AlertHistoryScreen({
    super.key,
    required this.appState,
  });

  final FamAppState appState;

  @override
  State<AlertHistoryScreen> createState() => _AlertHistoryScreenState();
}

enum _HistoryFilter { all, fireAlarm, testDrill, technical }

class _AlertHistoryScreenState extends State<AlertHistoryScreen> {
  _HistoryFilter _filter = _HistoryFilter.all;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _loadHistory();
  }

  Future<void> _loadHistory() async {
    setState(() => _loading = true);
    await widget.appState.refreshAlertHistory();
    if (mounted) setState(() => _loading = false);
  }

  List<NotificationDeliveryRecord> _filteredItems() {
    final all = List<NotificationDeliveryRecord>.from(
      widget.appState.alertHistory,
    )..sort((a, b) => b.submittedAt.compareTo(a.submittedAt));

    switch (_filter) {
      case _HistoryFilter.all:
        return all;
      case _HistoryFilter.fireAlarm:
        return all.where((e) => e.eventType == EventType.fireAlarm).toList();
      case _HistoryFilter.testDrill:
        return all.where((e) => e.eventType == EventType.testDrill).toList();
      case _HistoryFilter.technical:
        return all.where((e) => e.eventType.isTechnicalEvent).toList();
    }
  }

  Color _badgeColor(EventType type) {
    switch (type) {
      case EventType.fireAlarm:
        return const Color(0xFFB91C1C);
      case EventType.testDrill:
        return const Color(0xFFD97706);
      case EventType.allClear:
        return const Color(0xFF15803D);
      default:
        return const Color(0xFF475569);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isOps = widget.appState.currentUser?.role.isOpsOrAdmin ?? false;
    final items = _filteredItems();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Lịch sử Thông báo'),
      ),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Row(
              children: [
                _buildChip('Tất cả', _HistoryFilter.all),
                const SizedBox(width: 8),
                _buildChip('Báo cháy (FIRE_ALARM)', _HistoryFilter.fireAlarm),
                const SizedBox(width: 8),
                _buildChip('Diễn tập (TEST_DRILL)', _HistoryFilter.testDrill),
                if (isOps) ...[
                  const SizedBox(width: 8),
                  _buildChip('Kỹ thuật (Ops)', _HistoryFilter.technical),
                ],
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _loadHistory,
              child: _loading && items.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : items.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: const [
                            SizedBox(height: 120),
                            Icon(
                              Icons.notifications_none,
                              size: 48,
                              color: Color(0xFF94A3B8),
                            ),
                            SizedBox(height: 12),
                            Text(
                              'Chưa có thông báo nào phù hợp bộ lọc.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Color(0xFF64748B)),
                            ),
                          ],
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: items.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 8),
                          itemBuilder: (context, index) {
                            final record = items[index];
                            final badgeColor = _badgeColor(record.eventType);
                            final timeStr = DateFormat('HH:mm:ss dd/MM/yyyy')
                                .format(record.submittedAt.toLocal());

                            return Card(
                              child: ListTile(
                                onTap: () {
                                  Navigator.of(context).pushNamed(
                                    FamRoutes.emergencyAlert,
                                    arguments:
                                        EmergencyAlertPayload.fromDeliveryRecord(
                                      record,
                                    ),
                                  );
                                },
                                leading: CircleAvatar(
                                  backgroundColor: badgeColor.withOpacity(0.15),
                                  child: Icon(
                                    record.eventType == EventType.fireAlarm
                                        ? Icons.local_fire_department
                                        : record.eventType ==
                                                EventType.testDrill
                                            ? Icons.science_outlined
                                            : Icons.notifications_active,
                                    color: badgeColor,
                                  ),
                                ),
                                title: Text(
                                  record.eventType.displayLabelVi,
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    color: badgeColor,
                                    fontSize: 14,
                                  ),
                                ),
                                subtitle: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const SizedBox(height: 2),
                                    Text(
                                      'Tòa nhà: ${record.buildingId} • $timeStr',
                                      style: const TextStyle(fontSize: 12.5),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      record.isAcknowledged
                                          ? 'Trạng thái: Đã xác nhận (ACK)'
                                          : 'Trạng thái: ${record.deliveryStatus.displayLabelVi}',
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        color: record.isAcknowledged
                                            ? const Color(0xFF15803D)
                                            : const Color(0xFF475569),
                                      ),
                                    ),
                                  ],
                                ),
                                trailing: const Icon(Icons.chevron_right),
                              ),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildChip(String label, _HistoryFilter value) {
    return ChoiceChip(
      label: Text(label),
      selected: _filter == value,
      onSelected: (_) => setState(() => _filter = value),
    );
  }
}
