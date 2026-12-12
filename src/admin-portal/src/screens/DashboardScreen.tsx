import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MfaModal } from '../components/MfaModal';
import {
  ConnectivityBadge,
  EventTypeBadge,
  GatewayStatusBadge,
} from '../components/StatusBadge';
import { adminApi } from '../services/apiClient';
import type {
  AdminScreenId,
  AuthSession,
  Building,
  Gateway,
  NormalizedAlarmEvent,
  OpsAlert,
} from '../types/api';
import { formatDateTime, secondsSince } from '../utils/format';

interface DashboardScreenProps {
  session: AuthSession;
  onNavigate: (screen: AdminScreenId, selectedEventId?: string) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({ session, onNavigate }) => {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [events, setEvents] = useState<NormalizedAlarmEvent[]>([]);
  const [opsAlerts, setOpsAlerts] = useState<OpsAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [allClearTarget, setAllClearTarget] = useState<{
    incidentId: string;
    buildingId: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [bRes, gRes, eRes] = await Promise.all([
        adminApi.listBuildings(session.accessToken),
        adminApi.listGateways(session.accessToken),
        adminApi.listEvents(session.accessToken, { limit: 50 }),
      ]);
      setBuildings(bRes.items);
      setGateways(gRes.items);
      setEvents(eRes.items);
      setOpsAlerts(eRes.ops_alerts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu Dashboard.');
    } finally {
      setLoading(false);
    }
  }, [session.accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void loadData();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadData]);

  const activeIncidents = useMemo(() => {
    const resolvedIds = new Set(
      events
        .filter((e) => e.eventType === 'ALL_CLEAR' && e.incidentId)
        .map((e) => e.incidentId as string),
    );
    const map = new Map<string, NormalizedAlarmEvent>();
    for (const ev of events) {
      if (
        ev.incidentId &&
        !resolvedIds.has(ev.incidentId) &&
        (ev.eventType === 'FIRE_ALARM' || ev.eventType === 'RESET_SILENCE') &&
        !map.has(ev.incidentId)
      ) {
        map.set(ev.incidentId, ev);
      }
    }
    return [...map.values()];
  }, [events]);

  const onlineGateways = gateways.filter((g) => g.connectivityStatus === 'ONLINE').length;
  const offlineGateways = gateways.length - onlineGateways;
  const revokedGateways = gateways.filter((g) => g.status === 'REVOKED').length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>ADM-02 • Live Event & Gateway Health Dashboard</h2>
          <p className="page-subtitle">
            Giám sát thời gian thực sự cố báo cháy, trạng thái Heartbeat Edge Gateway (ngưỡng
            OFFLINE 90s) và cảnh báo vận hành.
          </p>
        </div>
        <div className="btn-group">
          <label className="checkbox-row" style={{ marginRight: 8 }}>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <span>Tự làm mới (10s)</span>
          </label>
          <button className="btn btn-secondary" onClick={() => void loadData()} disabled={loading}>
            Làm mới ngay
          </button>
        </div>
      </div>

      {error && <div className="alert-box alert-red">{error}</div>}
      {feedback && <div className="alert-box alert-green">{feedback}</div>}

      {activeIncidents.length > 0 && (
        <div className="alert-box alert-red" style={{ borderWidth: 2 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <strong>CẢNH BÁO: CÓ {activeIncidents.length} SỰ CỐ ĐANG HOẠT ĐỘNG (ACTIVE)</strong>
              {activeIncidents.map((inc) => (
                <div key={inc.incidentId} style={{ marginTop: 6 }}>
                  <EventTypeBadge eventType={inc.eventType} />{' '}
                  <span className="mono">{inc.incidentId}</span> • {inc.summaryMessage} (
                  {formatDateTime(inc.gatewayOccurredAt)})
                </div>
              ))}
            </div>
            <div className="btn-group">
              {activeIncidents.map((inc) => (
                <button
                  key={inc.incidentId}
                  className="btn btn-success"
                  onClick={() =>
                    setAllClearTarget({
                      incidentId: inc.incidentId as string,
                      buildingId: inc.buildingId,
                    })
                  }
                >
                  Phát ALL_CLEAR ({inc.incidentId})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="kpi-grid">
        <div className={`kpi-card ${activeIncidents.length > 0 ? 'kpi-danger' : 'kpi-success'}`}>
          <div className="kpi-label">Sự cố đang hoạt động</div>
          <div className="kpi-value">{activeIncidents.length}</div>
          <div className="kpi-note">
            {activeIncidents.length > 0
              ? 'Cần xác minh & phát ALL_CLEAR sau khi an toàn'
              : 'Không có sự cố cháy đang mở'}
          </div>
        </div>

        <div className={`kpi-card ${offlineGateways > 0 ? 'kpi-danger' : 'kpi-success'}`}>
          <div className="kpi-label">Gateway Connectivity</div>
          <div className="kpi-value">
            {onlineGateways} / {gateways.length}
          </div>
          <div className="kpi-note">
            ONLINE: {onlineGateways} • OFFLINE: {offlineGateways} • REVOKED: {revokedGateways}
          </div>
        </div>

        <div className="kpi-card kpi-info">
          <div className="kpi-label">Tòa nhà trong phạm vi</div>
          <div className="kpi-value">{buildings.length}</div>
          <div className="kpi-note">Phạm vi ABAC theo vai trò {session.user.role}</div>
        </div>

        <div className={`kpi-card ${opsAlerts.length > 0 ? 'kpi-warning' : 'kpi-info'}`}>
          <div className="kpi-label">Ops Alerts (Kỹ thuật / An ninh)</div>
          <div className="kpi-value">{opsAlerts.length}</div>
          <div className="kpi-note">GATEWAY_OFFLINE, UNKNOWN_EVENT, STALE_REPLAY</div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>Trạng thái Heartbeat Edge Gateway</span>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('ADM-04')}>
            Quản lý Gateway →
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Gateway ID</th>
                <th>Tên thiết bị</th>
                <th>Trạng thái</th>
                <th>Kết nối</th>
                <th>Last Heartbeat</th>
                <th>Nguồn & WAN</th>
              </tr>
            </thead>
            <tbody>
              {gateways.map((gw) => {
                const age = secondsSince(gw.lastHeartbeatAt);
                const power = String(gw.telemetry.power_source ?? '—');
                const ups = gw.telemetry.ups_battery_pct ?? '—';
                const wan = String(gw.telemetry.active_wan ?? '—');
                return (
                  <tr key={gw.id}>
                    <td className="mono">{gw.id}</td>
                    <td>{gw.name}</td>
                    <td>
                      <GatewayStatusBadge status={gw.status} />
                    </td>
                    <td>
                      <ConnectivityBadge status={gw.connectivityStatus} />
                    </td>
                    <td>
                      {formatDateTime(gw.lastHeartbeatAt)}
                      {age !== null && (
                        <div style={{ fontSize: 11, color: age >= 90 ? '#dc2626' : '#64748b' }}>
                          {age}s trước {age >= 90 ? '(Quá ngưỡng 90s)' : ''}
                        </div>
                      )}
                    </td>
                    <td className="mono">
                      {power} / UPS {String(ups)}% / {wan}
                    </td>
                  </tr>
                );
              })}
              {gateways.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ color: '#64748b' }}>
                    Chưa có Gateway nào trong phạm vi quản lý.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>Sự kiện chuẩn hóa gần nhất (Normalized Events)</span>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('ADM-06')}>
            Xem Báo cáo 4-Stage Delivery →
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Thời gian gốc</th>
                <th>Loại sự kiện</th>
                <th>Disposition</th>
                <th>Nội dung tóm tắt</th>
                <th>Incident ID</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {events.slice(0, 10).map((ev) => (
                <tr key={ev.id}>
                  <td className="mono">{formatDateTime(ev.gatewayOccurredAt)}</td>
                  <td>
                    <EventTypeBadge eventType={ev.eventType} />
                  </td>
                  <td className="mono">{ev.disposition}</td>
                  <td>{ev.summaryMessage}</td>
                  <td className="mono">{ev.incidentId ?? '—'}</td>
                  <td>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onNavigate('ADM-06', ev.id)}
                    >
                      4-Stage Report
                    </button>
                  </td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ color: '#64748b' }}>
                    Chưa có sự kiện nào được ghi nhận. Bạn có thể kích hoạt TEST_DRILL tại ADM-04
                    hoặc chạy Gateway Simulator.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {opsAlerts.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>Cảnh báo vận hành (Ops Alerts)</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Loại cảnh báo</th>
                  <th>Gateway</th>
                  <th>Thông điệp</th>
                </tr>
              </thead>
              <tbody>
                {opsAlerts.slice(0, 10).map((a) => (
                  <tr key={a.id}>
                    <td className="mono">{formatDateTime(a.createdAt)}</td>
                    <td>
                      <span className="badge badge-amber">{a.alertType}</span>
                    </td>
                    <td className="mono">{a.gatewayId ?? '—'}</td>
                    <td>{a.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {allClearTarget && (
        <MfaModal
          title={`Phát thông báo ALL_CLEAR cho sự cố ${allClearTarget.incidentId}`}
          description="Xác nhận sự cố đã được kiểm tra và xử lý an toàn. Hành động yêu cầu MFA và ghi Audit Log bất biến."
          confirmLabel="Xác nhận ALL_CLEAR"
          confirmVariant="success"
          reasonLabel="Lý do giải trừ / kết quả kiểm tra hiện trường"
          reasonPlaceholder="Ví dụ: Đội PCCC cơ sở đã kiểm tra xác nhận an toàn, tủ FACP đã reset..."
          checkboxLabel="Gửi thông báo ALL_CLEAR tới toàn bộ cư dân trong tòa nhà"
          defaultCheckboxValue={true}
          onConfirm={async ({ mfaToken, reason, checkboxValue }) => {
            const res = await adminApi.issueAllClear(
              session.accessToken,
              mfaToken,
              allClearTarget.incidentId,
              { reason, notify_residents: checkboxValue },
            );
            setFeedback(
              `Đã phát ALL_CLEAR (${res.all_clear_event_id}) – Tạo ${res.deliveries_created} bản ghi gửi thông báo.`,
            );
            await loadData();
          }}
          onClose={() => setAllClearTarget(null)}
        />
      )}
    </div>
  );
};
