import React, { useEffect, useState } from 'react';
import { DeliveryStatusBadge, RoleBadge } from '../components/StatusBadge';
import { adminApi } from '../services/apiClient';
import type { AuthSession, DeviceReadinessRecord } from '../types/api';
import { formatDateTime } from '../utils/format';

interface DevicesScreenProps {
  session: AuthSession;
}

const TRIAL_SEEDED_DEVICES: DeviceReadinessRecord[] = [
  {
    deviceId: 'dev-ios-ops-01',
    userId: 'usr-ops-01',
    userName: 'Trực phòng PCCC',
    userEmail: 'operator@fam.local',
    role: 'OPERATOR',
    buildingId: 'bldg-trial-01',
    platform: 'IOS',
    pushProvider: 'APNS',
    tokenStatus: 'ACTIVE',
    osVersion: '18.1',
    appVersion: '0.1.0-trial',
    notificationPermissionGranted: true,
    timeSensitiveEnabled: true,
    criticalAlertsEnabled: false,
    batteryOptimizationExempt: true,
    soundEnabled: true,
    lastUpdatedAt: new Date().toISOString(),
    source: 'TRIAL_SEED_BASELINE',
  },
  {
    deviceId: 'dev-ios-res-01',
    userId: 'usr-res-01',
    userName: 'Cư dân Căn hộ 12A',
    userEmail: 'resident1@fam.local',
    role: 'END_USER',
    buildingId: 'bldg-trial-01',
    platform: 'IOS',
    pushProvider: 'APNS',
    tokenStatus: 'ACTIVE',
    osVersion: '18.1',
    appVersion: '0.1.0-trial',
    notificationPermissionGranted: true,
    timeSensitiveEnabled: true,
    criticalAlertsEnabled: false,
    batteryOptimizationExempt: true,
    soundEnabled: true,
    lastUpdatedAt: new Date().toISOString(),
    source: 'TRIAL_SEED_BASELINE',
  },
  {
    deviceId: 'dev-android-res-02',
    userId: 'usr-res-02',
    userName: 'Cư dân Căn hộ 15B',
    userEmail: 'resident2@fam.local',
    role: 'END_USER',
    buildingId: 'bldg-trial-01',
    platform: 'ANDROID',
    pushProvider: 'FCM',
    tokenStatus: 'ACTIVE',
    osVersion: '15',
    appVersion: '0.1.0-trial',
    notificationPermissionGranted: true,
    timeSensitiveEnabled: true,
    criticalAlertsEnabled: false,
    batteryOptimizationExempt: true,
    soundEnabled: true,
    lastUpdatedAt: new Date().toISOString(),
    source: 'TRIAL_SEED_BASELINE',
  },
];

export const DevicesScreen: React.FC<DevicesScreenProps> = ({ session }) => {
  const [devices, setDevices] = useState<DeviceReadinessRecord[]>(TRIAL_SEEDED_DEVICES);
  const [platformFilter, setPlatformFilter] = useState<'ALL' | 'IOS' | 'ANDROID'>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const syncFromLiveDeliveries = async () => {
      try {
        const eventsRes = await adminApi.listEvents(session.accessToken, { limit: 5 });
        const latestEventWithDispatch = eventsRes.items.find(
          (e) => e.disposition === 'DISPATCHED',
        );
        if (!latestEventWithDispatch) return;

        const delRes = await adminApi.getEventDeliveries(
          session.accessToken,
          latestEventWithDispatch.id,
        );
        const byDeviceId = new Map<string, DeviceReadinessRecord>(
          TRIAL_SEEDED_DEVICES.map((d) => [d.deviceId, { ...d }]),
        );

        for (const item of delRes.items) {
          const existing = byDeviceId.get(item.deviceId);
          const tokenStatus = item.deliveryStatus === 'FAILED_PERMANENT' ? 'INVALID' : 'ACTIVE';
          if (existing) {
            existing.tokenStatus = tokenStatus;
            existing.lastDeliveryStatus = item.deliveryStatus;
            existing.lastUpdatedAt = item.acknowledgedByUserAt ?? item.submittedAt;
            existing.source = 'LIVE_DELIVERY_TELEMETRY';
          } else {
            byDeviceId.set(item.deviceId, {
              deviceId: item.deviceId,
              userId: item.userId,
              userName: item.userId,
              userEmail: '—',
              role: 'END_USER',
              buildingId: item.buildingId,
              platform: item.platform,
              pushProvider: item.pushProvider,
              tokenStatus,
              osVersion: '—',
              appVersion: '—',
              notificationPermissionGranted: tokenStatus === 'ACTIVE',
              timeSensitiveEnabled: item.platform === 'IOS',
              criticalAlertsEnabled: false,
              batteryOptimizationExempt: true,
              soundEnabled: true,
              lastDeliveryStatus: item.deliveryStatus,
              lastUpdatedAt: item.acknowledgedByUserAt ?? item.submittedAt,
              source: 'LIVE_DELIVERY_TELEMETRY',
            });
          }
        }
        setDevices([...byDeviceId.values()]);
      } catch {
        // Giữ nguyên baseline nếu chưa có sự kiện nào
      } finally {
        setLoading(false);
      }
    };
    void syncFromLiveDeliveries();
  }, [session.accessToken]);

  const filtered = devices.filter(
    (d) => platformFilter === 'ALL' || d.platform === platformFilter,
  );
  const activeCount = devices.filter((d) => d.tokenStatus === 'ACTIVE').length;
  const readyCount = devices.filter(
    (d) => d.tokenStatus === 'ACTIVE' && d.notificationPermissionGranted,
  ).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>ADM-05 • User & Device Readiness Overview</h2>
          <p className="page-subtitle">
            Theo dõi trạng thái đăng ký thiết bị di động (iOS APNs / Android FCM), hiệu lực Push
            Token và mức độ sẵn sàng quyền thông báo khẩn cấp.
          </p>
        </div>
        <div className="btn-group">
          {(['ALL', 'IOS', 'ANDROID'] as const).map((p) => (
            <button
              key={p}
              className={`btn btn-sm ${platformFilter === p ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setPlatformFilter(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="alert-box alert-blue">
        <strong>Lưu ý minh bạch OS (Trial / MVP):</strong> iOS sử dụng{' '}
        <strong>APNs Time-Sensitive</strong> (không vượt nút gạt Im lặng;{' '}
        <code>Apple Critical Alerts</code> ở trạng thái <strong>DEFERRED_FOR_TRIAL</strong>).
        Android sử dụng <strong>FCM High-Priority</strong> + kênh{' '}
        <code>fire_emergency_alerts</code>. Bảng dưới kết hợp dữ liệu Seed Trial và cập nhật trực
        tiếp từ Delivery Telemetry mới nhất.
      </div>

      <div className="kpi-grid">
        <div className="kpi-card kpi-info">
          <div className="kpi-label">Tổng thiết bị đăng ký</div>
          <div className="kpi-value">{devices.length}</div>
          <div className="kpi-note">iOS + Android trong phạm vi tòa nhà</div>
        </div>
        <div className="kpi-card kpi-success">
          <div className="kpi-label">Push Token ACTIVE</div>
          <div className="kpi-value">
            {activeCount} / {devices.length}
          </div>
          <div className="kpi-note">INVALID tự động gắn cờ khi APNs 410 / FCM UNREGISTERED</div>
        </div>
        <div className="kpi-card kpi-success">
          <div className="kpi-label">Device Readiness (READY)</div>
          <div className="kpi-value">
            {readyCount} / {devices.length}
          </div>
          <div className="kpi-note">Đủ quyền Notification cơ bản theo nền tảng</div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>Danh sách Thiết bị & Trạng thái Sẵn sàng</span>
          {loading && <span className="badge badge-slate">Đang đồng bộ telemetry...</span>}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Người dùng & Vai trò</th>
                <th>Device ID / Platform</th>
                <th>Token Status</th>
                <th>Permission Readiness</th>
                <th>Delivery gần nhất</th>
                <th>Cập nhật</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.deviceId}>
                  <td>
                    <strong>{d.userName}</strong>
                    <div style={{ fontSize: 12, color: '#64748b' }}>{d.userEmail}</div>
                    <div style={{ marginTop: 4 }}>
                      <RoleBadge role={d.role} />
                    </div>
                  </td>
                  <td>
                    <div className="mono">{d.deviceId}</div>
                    <div style={{ marginTop: 4 }}>
                      <span className="badge badge-blue">
                        {d.platform} • {d.pushProvider}
                      </span>{' '}
                      <span className="mono">OS {d.osVersion}</span>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`badge ${d.tokenStatus === 'ACTIVE' ? 'badge-green' : 'badge-red'}`}
                    >
                      {d.tokenStatus}
                    </span>
                  </td>
                  <td>
                    <div className="btn-group">
                      <span
                        className={`badge ${d.notificationPermissionGranted ? 'badge-green' : 'badge-red'}`}
                      >
                        Notif: {d.notificationPermissionGranted ? 'OK' : 'DENIED'}
                      </span>
                      {d.platform === 'IOS' && (
                        <span
                          className={`badge ${d.timeSensitiveEnabled ? 'badge-blue' : 'badge-amber'}`}
                        >
                          Time-Sensitive: {d.timeSensitiveEnabled ? 'ON' : 'OFF'}
                        </span>
                      )}
                      {d.platform === 'IOS' && (
                        <span className="badge badge-slate">Critical: DEFERRED</span>
                      )}
                      {d.platform === 'ANDROID' && (
                        <span
                          className={`badge ${d.batteryOptimizationExempt ? 'badge-green' : 'badge-amber'}`}
                        >
                          Battery Exempt: {d.batteryOptimizationExempt ? 'YES' : 'NO'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    {d.lastDeliveryStatus ? (
                      <DeliveryStatusBadge status={d.lastDeliveryStatus} />
                    ) : (
                      <span style={{ color: '#64748b' }}>Chưa phát sinh sự kiện</span>
                    )}
                  </td>
                  <td className="mono">{formatDateTime(d.lastUpdatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
