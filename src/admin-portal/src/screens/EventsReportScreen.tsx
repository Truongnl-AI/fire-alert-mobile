import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MfaModal } from '../components/MfaModal';
import { DeliveryStatusBadge, EventTypeBadge } from '../components/StatusBadge';
import { adminApi } from '../services/apiClient';
import {
  EVENT_TYPES,
  type AuthSession,
  type DeliveryReportResponse,
  type EventType,
  type NormalizedAlarmEvent,
} from '../types/api';
import { formatDateTime } from '../utils/format';

interface EventsReportScreenProps {
  session: AuthSession;
  initialEventId?: string;
}

export const EventsReportScreen: React.FC<EventsReportScreenProps> = ({
  session,
  initialEventId,
}) => {
  const [events, setEvents] = useState<NormalizedAlarmEvent[]>([]);
  const [filterType, setFilterType] = useState<EventType | ''>('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(initialEventId ?? null);
  const [report, setReport] = useState<DeliveryReportResponse | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [allClearIncidentId, setAllClearIncidentId] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const res = await adminApi.listEvents(session.accessToken, {
        eventType: filterType,
        limit: 100,
      });
      setEvents(res.items);
      if (!selectedEventId && res.items.length > 0) {
        setSelectedEventId(res.items[0].id);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải lịch sử sự kiện.');
    } finally {
      setLoadingEvents(false);
    }
  }, [session.accessToken, filterType, selectedEventId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (initialEventId) {
      setSelectedEventId(initialEventId);
    }
  }, [initialEventId]);

  const loadDeliveryReport = useCallback(
    async (eventId: string) => {
      setLoadingReport(true);
      try {
        const res = await adminApi.getEventDeliveries(session.accessToken, eventId);
        setReport(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải báo cáo giao nhận.');
        setReport(null);
      } finally {
        setLoadingReport(false);
      }
    },
    [session.accessToken],
  );

  useEffect(() => {
    if (selectedEventId) {
      void loadDeliveryReport(selectedEventId);
    }
  }, [selectedEventId, loadDeliveryReport]);

  const resolvedIncidentIds = useMemo(
    () =>
      new Set(
        events
          .filter((e) => e.eventType === 'ALL_CLEAR' && e.incidentId)
          .map((e) => e.incidentId as string),
      ),
    [events],
  );

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;
  const canIssueAllClear = Boolean(
    selectedEvent?.incidentId &&
      !resolvedIncidentIds.has(selectedEvent.incidentId) &&
      (selectedEvent.eventType === 'FIRE_ALARM' || selectedEvent.eventType === 'RESET_SILENCE'),
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>ADM-06 • Event History & 4-Stage Delivery Funnel Report</h2>
          <p className="page-subtitle">
            Tách bạch 4 cấp độ quan sát giao nhận (Observability): không bao giờ gộp chung
            ACCEPTED_BY_PUSH_PROVIDER với DELIVERED_TO_DEVICE_APP hay ACKNOWLEDGED_BY_USER.
          </p>
        </div>
        <div className="btn-group">
          <select
            className="form-control"
            style={{ width: 220 }}
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as EventType | '')}
          >
            <option value="">Tất cả Event Types</option>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary" onClick={() => void loadEvents()}>
            Làm mới
          </button>
        </div>
      </div>

      {error && <div className="alert-box alert-red">{error}</div>}
      {feedback && <div className="alert-box alert-green">{feedback}</div>}

      {report && (
        <div className="card">
          <div className="card-title">
            <span>
              Phễu 4 Giai đoạn Giao nhận (4-Stage Delivery Funnel) —{' '}
              <span className="mono">{report.alarm_event_id}</span>{' '}
              <EventTypeBadge eventType={report.event_type} />
            </span>
            {canIssueAllClear && selectedEvent?.incidentId && (
              <button
                className="btn btn-success btn-sm"
                onClick={() => setAllClearIncidentId(selectedEvent.incidentId)}
              >
                Phát ALL_CLEAR cho {selectedEvent.incidentId} (MFA)
              </button>
            )}
          </div>

          <div className="funnel-grid">
            <div className="funnel-step">
              <div className="step-num">TỔNG THIẾT BỊ MỤC TIÊU</div>
              <div className="step-title">total_target_devices</div>
              <div className="step-count">{report.summary.total_target_devices}</div>
            </div>
            <div className="funnel-step" style={{ borderLeft: '4px solid #2563eb' }}>
              <div className="step-num">STAGE 1</div>
              <div className="step-title">SUBMITTED_BY_BACKEND</div>
              <div className="step-count">{report.summary.SUBMITTED_BY_BACKEND}</div>
            </div>
            <div className="funnel-step" style={{ borderLeft: '4px solid #0284c7' }}>
              <div className="step-num">STAGE 2 (APNs/FCM 200)</div>
              <div className="step-title">ACCEPTED_BY_PUSH_PROVIDER</div>
              <div className="step-count">{report.summary.ACCEPTED_BY_PUSH_PROVIDER}</div>
            </div>
            <div className="funnel-step" style={{ borderLeft: '4px solid #16a34a' }}>
              <div className="step-num">STAGE 3 (Best-effort Beacon)</div>
              <div className="step-title">DELIVERED_TO_DEVICE_APP</div>
              <div className="step-count">{report.summary.DELIVERED_TO_DEVICE_APP}</div>
            </div>
            <div className="funnel-step" style={{ borderLeft: '4px solid #15803d' }}>
              <div className="step-num">STAGE 4 (Human ACK)</div>
              <div className="step-title">ACKNOWLEDGED_BY_USER</div>
              <div className="step-count">{report.summary.ACKNOWLEDGED_BY_USER}</div>
            </div>
          </div>

          <div className="btn-group" style={{ marginBottom: 14 }}>
            <span className="badge badge-amber">
              FAILED_RETRYABLE: {report.summary.FAILED_RETRYABLE}
            </span>
            <span className="badge badge-red">
              FAILED_PERMANENT: {report.summary.FAILED_PERMANENT}
            </span>
            <span className="badge badge-amber">
              EXPIRED_TTL (&gt;300s): {report.summary.EXPIRED_TTL}
            </span>
            <span className="badge badge-slate">
              Fallback Hook Triggered (Deferred): {report.summary.fallback_hook_triggered_count}
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Delivery ID</th>
                  <th>User / Device</th>
                  <th>Platform / Provider</th>
                  <th>Status</th>
                  <th>Submitted → Accepted → Delivered → ACK</th>
                  <th>Ghi chú lỗi</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((d) => (
                  <tr key={d.id}>
                    <td className="mono">{d.id}</td>
                    <td className="mono">
                      {d.userId}
                      <div style={{ color: '#64748b' }}>{d.deviceId}</div>
                    </td>
                    <td>
                      <span className="badge badge-blue">
                        {d.platform} / {d.pushProvider}
                      </span>
                    </td>
                    <td>
                      <DeliveryStatusBadge status={d.deliveryStatus} />
                    </td>
                    <td className="mono" style={{ fontSize: 11 }}>
                      Sub: {formatDateTime(d.submittedAt)}
                      <br />
                      Acc: {formatDateTime(d.providerAcceptedAt)}
                      <br />
                      Del: {formatDateTime(d.deliveredToDeviceAt)}
                      <br />
                      ACK: {formatDateTime(d.acknowledgedByUserAt)}
                    </td>
                    <td style={{ color: '#dc2626', fontSize: 12 }}>{d.failureReason ?? '—'}</td>
                  </tr>
                ))}
                {report.items.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ color: '#64748b' }}>
                      Sự kiện này không tạo bản ghi gửi push (ví dụ: bị dedup, stale hoặc chế độ bảo
                      trì).
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          <span>Lịch sử Sự kiện Chuẩn hóa (Nhấn vào một dòng để xem 4-Stage Delivery Report)</span>
          {(loadingEvents || loadingReport) && (
            <span className="badge badge-slate">Đang tải...</span>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Thời gian gốc</th>
                <th>Event ID</th>
                <th>Event Type</th>
                <th>Disposition</th>
                <th>Incident ID</th>
                <th>Nội dung</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => {
                const isActiveInc = Boolean(
                  ev.incidentId &&
                    !resolvedIncidentIds.has(ev.incidentId) &&
                    (ev.eventType === 'FIRE_ALARM' || ev.eventType === 'RESET_SILENCE'),
                );
                return (
                  <tr
                    key={ev.id}
                    className={ev.id === selectedEventId ? 'row-selected' : undefined}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedEventId(ev.id)}
                  >
                    <td className="mono">{formatDateTime(ev.gatewayOccurredAt)}</td>
                    <td className="mono">{ev.id}</td>
                    <td>
                      <EventTypeBadge eventType={ev.eventType} />
                    </td>
                    <td className="mono">{ev.disposition}</td>
                    <td className="mono">
                      {ev.incidentId ?? '—'}
                      {isActiveInc && (
                        <div>
                          <span className="badge badge-red">ACTIVE</span>
                        </div>
                      )}
                    </td>
                    <td>{ev.summaryMessage}</td>
                    <td>
                      {isActiveInc && ev.incidentId && (
                        <button
                          className="btn btn-success btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAllClearIncidentId(ev.incidentId);
                          }}
                        >
                          ALL_CLEAR
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {events.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ color: '#64748b' }}>
                    Chưa có sự kiện nào phù hợp bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {allClearIncidentId && (
        <MfaModal
          title={`Phát thông báo ALL_CLEAR cho sự cố ${allClearIncidentId}`}
          description="Xác nhận kết thúc sự cố và gửi thông báo an toàn (ALL_CLEAR). Yêu cầu MFA và ghi Audit Log bất biến."
          confirmLabel="Xác nhận ALL_CLEAR"
          confirmVariant="success"
          reasonLabel="Lý do giải trừ / kết quả kiểm tra hiện trường"
          checkboxLabel="Gửi thông báo ALL_CLEAR tới toàn bộ cư dân trong tòa nhà"
          defaultCheckboxValue={true}
          onConfirm={async ({ mfaToken, reason, checkboxValue }) => {
            const res = await adminApi.issueAllClear(
              session.accessToken,
              mfaToken,
              allClearIncidentId,
              { reason, notify_residents: checkboxValue },
            );
            setFeedback(
              `Đã phát ALL_CLEAR (${res.all_clear_event_id}) — Tạo ${res.deliveries_created} bản ghi push.`,
            );
            await loadEvents();
          }}
          onClose={() => setAllClearIncidentId(null)}
        />
      )}
    </div>
  );
};
