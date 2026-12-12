import React, { useCallback, useEffect, useState } from 'react';
import { MfaModal } from '../components/MfaModal';
import { ConnectivityBadge, GatewayStatusBadge } from '../components/StatusBadge';
import { adminApi } from '../services/apiClient';
import type { AuthSession, Building, Gateway, MaintenanceWindow } from '../types/api';
import { formatDateTime } from '../utils/format';

interface GatewaysScreenProps {
  session: AuthSession;
}

type ModalState =
  | { kind: 'KILL_SWITCH'; gateway: Gateway; action: 'REVOKE' | 'RESTORE' }
  | { kind: 'MAINTENANCE'; building: Building }
  | { kind: 'DRILL'; building: Building }
  | null;

export const GatewaysScreen: React.FC<GatewaysScreenProps> = ({ session }) => {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [activeMaintenance, setActiveMaintenance] = useState<Record<string, MaintenanceWindow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);

  const isManager =
    session.user.role === 'SUPER_ADMIN' || session.user.role === 'BUILDING_ADMIN';

  const loadData = useCallback(async () => {
    try {
      const [bRes, gRes] = await Promise.all([
        adminApi.listBuildings(session.accessToken),
        adminApi.listGateways(session.accessToken),
      ]);
      setBuildings(bRes.items);
      setGateways(gRes.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Gateway.');
    } finally {
      setLoading(false);
    }
  }, [session.accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>ADM-04 • Gateway Management, Maintenance/Drill & Instant Kill-Switch</h2>
          <p className="page-subtitle">
            Quản lý Edge Gateway, kích hoạt Chế độ Bảo trì (TTL mặc định 2h, tối đa 4h), Diễn tập
            (TEST_DRILL) và Instant Kill-Switch (&lt; 5 giây).
          </p>
        </div>
        <button className="btn btn-secondary" onClick={() => void loadData()} disabled={loading}>
          Làm mới
        </button>
      </div>

      {!isManager && (
        <div className="alert-box alert-amber">
          <strong>Phân quyền RBAC (Contract Freeze #4):</strong> Tài khoản{' '}
          <strong>OPERATOR</strong> chỉ được xem trạng thái Gateway và kích hoạt diễn tập{' '}
          <strong>TEST_DRILL</strong>. Quyền bật <strong>Maintenance Mode</strong> và{' '}
          <strong>Instant Kill-Switch</strong> được giới hạn cho <strong>SUPER_ADMIN</strong> và{' '}
          <strong>BUILDING_ADMIN</strong>.
        </div>
      )}

      {error && <div className="alert-box alert-red">{error}</div>}
      {feedback && <div className="alert-box alert-green">{feedback}</div>}

      <div className="card">
        <div className="card-title">
          <span>Điều hành Tòa nhà: Maintenance Mode & Manual TEST_DRILL</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Building</th>
                <th>Trạng thái Maintenance (Phiên này)</th>
                <th>Thao tác (Bắt buộc MFA)</th>
              </tr>
            </thead>
            <tbody>
              {buildings.map((b) => {
                const mw = activeMaintenance[b.id];
                return (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.name}</strong>
                      <div className="mono" style={{ color: '#64748b' }}>
                        {b.id} • {b.code}
                      </div>
                    </td>
                    <td>
                      {mw ? (
                        <div>
                          <span className="badge badge-amber">MAINTENANCE ACTIVE</span>
                          <div style={{ fontSize: 12, marginTop: 4 }}>
                            Hết hạn tự động: <strong>{formatDateTime(mw.expiresAt)}</strong>
                            <br />
                            Lý do: {mw.reason}
                          </div>
                        </div>
                      ) : (
                        <span className="badge badge-green">NORMAL OPERATION</span>
                      )}
                    </td>
                    <td>
                      <div className="btn-group">
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => setModal({ kind: 'DRILL', building: b })}
                        >
                          Kích hoạt TEST_DRILL (MFA)
                        </button>
                        {isManager && (
                          <button
                            className="btn btn-warning btn-sm"
                            onClick={() => setModal({ kind: 'MAINTENANCE', building: b })}
                          >
                            Bật Maintenance Mode (MFA)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>Danh sách Edge Gateways & Instant Kill-Switch (&lt; 5s)</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Gateway</th>
                <th>Trạng thái</th>
                <th>Connectivity</th>
                <th>Last Heartbeat / Seq</th>
                <th>Cert Fingerprint (mTLS)</th>
                {isManager && <th>Instant Kill-Switch</th>}
              </tr>
            </thead>
            <tbody>
              {gateways.map((gw) => (
                <tr key={gw.id}>
                  <td>
                    <strong>{gw.name}</strong>
                    <div className="mono" style={{ color: '#64748b' }}>
                      {gw.id} • Building: {gw.buildingId}
                    </div>
                    {gw.status === 'REVOKED' && gw.revokedReason && (
                      <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4 }}>
                        Đã thu hồi lúc {formatDateTime(gw.revokedAt)} — Lý do: {gw.revokedReason}
                      </div>
                    )}
                  </td>
                  <td>
                    <GatewayStatusBadge status={gw.status} />
                  </td>
                  <td>
                    <ConnectivityBadge status={gw.connectivityStatus} />
                  </td>
                  <td className="mono">
                    {formatDateTime(gw.lastHeartbeatAt)}
                    <div>Seq #{gw.lastSequenceNo}</div>
                  </td>
                  <td className="mono" style={{ maxWidth: 200, wordBreak: 'break-all' }}>
                    {gw.certFingerprint}
                  </td>
                  {isManager && (
                    <td>
                      {gw.status === 'REVOKED' ? (
                        <button
                          className="btn btn-success btn-sm"
                          onClick={() =>
                            setModal({ kind: 'KILL_SWITCH', gateway: gw, action: 'RESTORE' })
                          }
                        >
                          Khôi phục Gateway (MFA)
                        </button>
                      ) : (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() =>
                            setModal({ kind: 'KILL_SWITCH', gateway: gw, action: 'REVOKE' })
                          }
                        >
                          KÍCH HOẠT KILL-SWITCH
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal?.kind === 'KILL_SWITCH' && (
        <MfaModal
          title={
            modal.action === 'REVOKE'
              ? `KÍCH HOẠT INSTANT KILL-SWITCH: ${modal.gateway.id}`
              : `Khôi phục Gateway: ${modal.gateway.id}`
          }
          description={
            modal.action === 'REVOKE'
              ? 'Vô hiệu hóa ngay lập tức Gateway trên Backend (< 5 giây) để chặn mọi sự kiện giả mạo/xâm nhập. Yêu cầu nhập chính xác Gateway ID + MFA.'
              : 'Khôi phục trạng thái ACTIVE cho Gateway sau khi đã xác minh an toàn vật lý và chứng chỉ mTLS.'
          }
          confirmLabel={modal.action === 'REVOKE' ? 'Thu hồi ngay (REVOKE)' : 'Khôi phục (RESTORE)'}
          confirmVariant={modal.action === 'REVOKE' ? 'danger' : 'success'}
          requireExactMatchValue={modal.gateway.id}
          requireExactMatchLabel={`Nhập chính xác Gateway ID "${modal.gateway.id}"`}
          reasonPlaceholder="Ví dụ: Nghi ngờ xâm nhập tủ thiết bị / lỗi tiếp điểm phát báo giả liên tục..."
          onConfirm={async ({ mfaToken, reason }) => {
            const res = await adminApi.triggerKillSwitch(
              session.accessToken,
              mfaToken,
              modal.gateway.id,
              { reason, action: modal.action },
            );
            setFeedback(
              `Gateway ${res.gateway_id} đã chuyển sang ${res.status} (hiệu lực trong <= ${res.effective_within_seconds}s).`,
            );
            await loadData();
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.kind === 'MAINTENANCE' && (
        <MfaModal
          title={`Bật Maintenance Mode — ${modal.building.name}`}
          description="Khi bật Maintenance Mode, sự kiện từ Gateway vẫn được ghi đầy đủ vào lịch sử và chuyển sang chế độ bảo trì/diễn tập (không gửi báo cháy thật tới cư dân). Hệ thống tự động tắt khi hết TTL."
          confirmLabel="Kích hoạt Maintenance Mode"
          confirmVariant="warning"
          showTtlMinutes={true}
          defaultTtlMinutes={120}
          maxTtlMinutes={240}
          reasonPlaceholder="Ví dụ: Bảo trì định kỳ tủ báo cháy FACP với nhà thầu PCCC..."
          checkboxLabel="Chỉ gửi thông báo kỹ thuật/diễn tập cho nhóm trực ban (OPERATOR / ADMIN)"
          defaultCheckboxValue={true}
          onConfirm={async ({ mfaToken, reason, ttlMinutes, checkboxValue }) => {
            const res = await adminApi.enableMaintenanceMode(
              session.accessToken,
              mfaToken,
              modal.building.id,
              {
                ttl_minutes: ttlMinutes,
                reason,
                notify_drill_group_only: checkboxValue,
              },
            );
            setActiveMaintenance((prev) => ({
              ...prev,
              [modal.building.id]: res.maintenance_window,
            }));
            setFeedback(
              `Đã bật Maintenance Mode cho ${modal.building.name} đến ${formatDateTime(res.maintenance_window.expiresAt)}.`,
            );
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.kind === 'DRILL' && (
        <MfaModal
          title={`Phát cảnh báo Diễn tập (TEST_DRILL) — ${modal.building.name}`}
          description="Phát thông báo diễn tập có nhãn rõ ràng [DIỄN TẬP PCCC]. Yêu cầu xác thực MFA và ghi Audit Log."
          confirmLabel="Phát TEST_DRILL"
          confirmVariant="primary"
          requireReason={false}
          reasonLabel="Nội dung thông báo diễn tập (tùy chọn)"
          reasonPlaceholder={`[DIỄN TẬP PCCC] Diễn tập kiểm tra hệ thống tại ${modal.building.name}.`}
          checkboxLabel="Chỉ gửi tới nhóm trực ban (OPERATOR / ADMIN) — bỏ chọn để gửi toàn bộ cư dân"
          defaultCheckboxValue={true}
          onConfirm={async ({ mfaToken, reason, checkboxValue }) => {
            const res = await adminApi.triggerDrill(
              session.accessToken,
              mfaToken,
              modal.building.id,
              {
                message: reason || undefined,
                notify_drill_group_only: checkboxValue,
              },
            );
            setFeedback(
              `Đã phát TEST_DRILL (${res.alarm_event_id}) — Đã tạo ${res.deliveries_created} bản ghi gửi push.`,
            );
          }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
};
