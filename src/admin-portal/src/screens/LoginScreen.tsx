import React, { useState } from 'react';
import { SafetyBanner } from '../components/SafetyBanner';
import { adminApi, ApiError } from '../services/apiClient';
import type { AuthSession } from '../types/api';

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession) => void;
}

const KNOWN_END_USER_EMAILS = ['resident1@fam.local', 'resident2@fam.local'];

const TRIAL_ACCOUNTS = [
  { label: 'SUPER_ADMIN', email: 'superadmin@fam.local' },
  { label: 'BUILDING_ADMIN', email: 'admin@fam.local' },
  { label: 'OPERATOR', email: 'operator@fam.local' },
  { label: 'END_USER (Test 403)', email: 'resident1@fam.local' },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState('admin@fam.local');
  const [password, setPassword] = useState('FamTrial@2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ type: 'red' | 'amber'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (KNOWN_END_USER_EMAILS.includes(normalizedEmail)) {
      setError({
        type: 'amber',
        text: 'HTTP 403 Forbidden: Tài khoản cư dân (END_USER) không được phép truy cập Web Admin Portal. Vui lòng sử dụng Mobile App FAM.',
      });
      return;
    }

    setLoading(true);
    try {
      const res = await adminApi.login(normalizedEmail, password);
      if (res.user.role === 'END_USER') {
        setError({
          type: 'amber',
          text: 'HTTP 403 Forbidden: Tài khoản cư dân (END_USER) không được phép truy cập Web Admin Portal.',
        });
        return;
      }
      onLoginSuccess({
        accessToken: res.access_token,
        expiresIn: res.expires_in,
        user: res.user,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setError({
            type: 'amber',
            text: `HTTP 403 Forbidden: ${err.message}`,
          });
        } else {
          setError({
            type: 'red',
            text: `${err.message}${err.correlationId ? ` (Correlation: ${err.correlationId})` : ''}`,
          });
        }
      } else {
        setError({ type: 'red', text: 'Đăng nhập thất bại. Vui lòng thử lại.' });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <SafetyBanner />
      <div className="login-center">
        <div className="login-card">
          <div style={{ marginBottom: 16 }}>
            <span className="badge badge-blue">ADM-01 • ADMIN / OPERATOR AUTH</span>
            <h1 style={{ marginTop: 8 }}>FAM Web Admin Portal</h1>
            <p className="page-subtitle">
              Cổng giám sát & điều hành Hệ thống Thông báo Báo cháy Di động (Fire Alert Mobile).
              Chỉ dành cho <strong>SUPER_ADMIN</strong>, <strong>BUILDING_ADMIN</strong> và{' '}
              <strong>OPERATOR</strong>.
            </p>
          </div>

          {error && <div className={`alert-box alert-${error.type}`}>{error.text}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="email">Email quản trị / trực ban</label>
              <input
                id="email"
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Mật khẩu</label>
              <input
                id="password"
                type="password"
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 14px' }}
              disabled={loading}
            >
              {loading ? 'Đang xác thực...' : 'Đăng nhập Admin Portal'}
            </button>
          </form>

          <div className="trial-helper">
            <strong>Hỗ trợ môi trường Trial / MVP:</strong>
            <div style={{ marginTop: 4, color: '#475569' }}>
              Backend API: <span className="mono">{adminApi.baseUrl}</span>
              <br />
              Mật khẩu mẫu: <span className="mono">FamTrial@2026</span> • Mã MFA thao tác nhạy cảm:{' '}
              <span className="mono">123456</span>
            </div>
            <div className="trial-helper-grid">
              {TRIAL_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('FamTrial@2026');
                    setError(null);
                  }}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
