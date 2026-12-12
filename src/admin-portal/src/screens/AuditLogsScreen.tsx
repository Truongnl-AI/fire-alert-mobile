import React, { useCallback, useEffect, useState } from 'react';
import { RoleBadge } from '../components/StatusBadge';
import { adminApi } from '../services/apiClient';
import type { AuditLog, AuthSession } from '../types/api';
import { formatDateTime } from '../utils/format';

interface AuditLogsScreenProps {
  session: AuthSession;
}

export const AuditLogsScreen: React.FC<AuditLogsScreenProps> = ({ session }) => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAllowed =
    session.user.role === 'SUPER_ADMIN' || session.user.role === 'BUILDING_ADMIN';

  const loadLogs = useCallback(async () => {
    if (!isAllowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await adminApi.listAuditLogs(session.accessToken, 100);
      setLogs(res.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải Audit Logs.');
    } finally {
      setLoading(false);
    }
  }, [isAllowed, session.accessToken]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  if (!isAllowed) {
    return (
      <div className="alert-box alert-red">
        <strong>HTTP 403 Forbidden:</strong> Màn hình Immutable Audit Logs (ADM-07) chỉ dành cho{' '}
        <strong>SUPER_ADMIN</strong> và <strong>BUILDING_ADMIN</strong>.
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>ADM-07 • Immutable Audit Logs (Append-Only)</h2>
          <p className="page-subtitle">
            Nhật ký kiểm toán bất biến (chỉ đọc) ghi nhận mọi thao tác nhạy cảm: Kill-Switch,
            Maintenance Mode, TEST_DRILL và ALL_CLEAR kèm Correlation ID.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={() => void loadLogs()} disabled={loading}>
          Làm mới
        </button>
      </div>

      {error && <div className="alert-box alert-red">{error}</div>}

      <div className="card">
        <div className="card-title">
          <span>Bản ghi Audit Log ({logs.length})</span>
          <span className="badge badge-slate">Read-Only • No Edit / No Delete</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Hành động (Action)</th>
                <th>Actor / Role</th>
                <th>Building / Target</th>
                <th>Chi tiết (JSON)</th>
                <th>Correlation ID</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="mono">{formatDateTime(log.createdAt)}</td>
                  <td>
                    <span
                      className={`badge ${
                        log.action.includes('KILL_SWITCH')
                          ? 'badge-red'
                          : log.action.includes('MAINTENANCE')
                            ? 'badge-amber'
                            : log.action.includes('ALL_CLEAR')
                              ? 'badge-green'
                              : 'badge-blue'
                      }`}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td>
                    <div className="mono">{log.actorId}</div>
                    <RoleBadge role={log.actorRole} />
                  </td>
                  <td className="mono">
                    {log.buildingId ?? 'GLOBAL'}
                    <div style={{ color: '#64748b' }}>{log.targetId ?? '—'}</div>
                  </td>
                  <td className="mono" style={{ maxWidth: 280, wordBreak: 'break-word' }}>
                    {JSON.stringify(log.details)}
                  </td>
                  <td className="mono">{log.correlationId}</td>
                </tr>
              ))}
              {logs.length === 0 && !loading && (
                <tr>
                  <td colSpan={6} style={{ color: '#64748b' }}>
                    Chưa có bản ghi Audit Log nào. Các thao tác MFA (Kill-Switch, Maintenance,
                    Drill, ALL_CLEAR) sẽ xuất hiện ngay tại đây.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
