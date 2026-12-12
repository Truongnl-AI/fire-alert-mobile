import React, { useEffect, useState } from 'react';
import { EventTypeBadge } from '../components/StatusBadge';
import { adminApi } from '../services/apiClient';
import type { AuthSession, Building, Gateway } from '../types/api';
import { formatDateTime } from '../utils/format';

interface BuildingsScreenProps {
  session: AuthSession;
}

export const BuildingsScreen: React.FC<BuildingsScreenProps> = ({ session }) => {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [bRes, gRes] = await Promise.all([
          adminApi.listBuildings(session.accessToken),
          adminApi.listGateways(session.accessToken),
        ]);
        setBuildings(bRes.items);
        setGateways(gRes.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách tòa nhà.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [session.accessToken]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>ADM-03 • Building / Floor / Zone & Dry Contact Channel Mapping</h2>
          <p className="page-subtitle">
            Cấu trúc tòa nhà và bảng ánh xạ kênh tiếp điểm khô cách ly quang (Read-Only Dry Contact)
            sang Canonical Event Taxonomy.
          </p>
        </div>
      </div>

      {error && <div className="alert-box alert-red">{error}</div>}
      {loading && <div className="alert-box alert-blue">Đang tải dữ liệu tòa nhà...</div>}

      <div className="card">
        <div className="card-title">
          <span>Danh sách Tòa nhà (Building Scope)</span>
          <span className="badge badge-slate">MVP: Building-Level (Floor/Zone Phase 2 Ready)</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Building ID</th>
                <th>Mã tòa nhà</th>
                <th>Tên tòa nhà</th>
                <th>Địa chỉ</th>
                <th>Múi giờ</th>
                <th>Ngày khởi tạo</th>
              </tr>
            </thead>
            <tbody>
              {buildings.map((b) => (
                <tr key={b.id}>
                  <td className="mono">{b.id}</td>
                  <td className="mono">{b.code}</td>
                  <td>
                    <strong>{b.name}</strong>
                  </td>
                  <td>{b.address}</td>
                  <td className="mono">{b.timezone}</td>
                  <td className="mono">{formatDateTime(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {gateways.map((gw) => (
        <div className="card" key={gw.id}>
          <div className="card-title">
            <span>
              Dry Contact Channel Mapping — <span className="mono">{gw.id}</span> ({gw.name})
            </span>
            <span className="badge badge-green">Read-Only Opto-Isolated</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Kênh vật lý (Raw Channel)</th>
                  <th>Mã tín hiệu gốc (Raw Signal Code)</th>
                  <th>Canonical Event Type</th>
                  <th>Floor / Zone Scope</th>
                </tr>
              </thead>
              <tbody>
                {gw.channelMappings.map((m) => (
                  <tr key={`${gw.id}-${m.rawChannelId}`}>
                    <td className="mono">
                      <strong>{m.rawChannelId}</strong>
                    </td>
                    <td className="mono">{m.rawSignalCode}</td>
                    <td>
                      <EventTypeBadge eventType={m.eventType} />
                    </td>
                    <td>
                      {m.floorId || m.zoneId
                        ? `${m.floorId ?? '*'} / ${m.zoneId ?? '*'}`
                        : 'Toàn tòa nhà (Building-Level MVP)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 14 }}>
            <strong style={{ fontSize: 13 }}>Trạng thái tiếp điểm gần nhất (Channel States):</strong>
            <div className="btn-group" style={{ marginTop: 8 }}>
              {Object.entries(gw.channelStates).map(([k, v]) => (
                <span
                  key={k}
                  className={`badge ${v === 'ACTIVE' || v === 'OPEN' ? 'badge-red' : 'badge-slate'}`}
                >
                  {k}: {v}
                </span>
              ))}
            </div>
          </div>
        </div>
      ))}

      <div className="card">
        <div className="card-title">
          <span>Ngưỡng cấu hình chuẩn hệ thống (Canonical Baseline)</span>
        </div>
        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-label">Physical Debounce</div>
            <div className="kpi-value">250 ms</div>
            <div className="kpi-note">Chống nhiễu tiếp điểm khô</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Dedup Window (Tier 2)</div>
            <div className="kpi-value">30 s</div>
            <div className="kpi-note">Gom xung lặp cùng sự kiện</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Heartbeat Offline</div>
            <div className="kpi-value">90 s</div>
            <div className="kpi-note">3 nhịp mất liên tiếp (30s/nhịp)</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Push TTL / Stale Cutoff</div>
            <div className="kpi-value">300 s</div>
            <div className="kpi-note">5 phút — chặn báo cháy cũ</div>
          </div>
        </div>
      </div>
    </div>
  );
};
