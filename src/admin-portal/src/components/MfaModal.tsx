import React, { useState } from 'react';

export interface MfaModalConfirmData {
  mfaToken: string;
  reason: string;
  ttlMinutes: number;
  checkboxValue: boolean;
}

interface MfaModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: 'danger' | 'warning' | 'primary' | 'success';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  showTtlMinutes?: boolean;
  defaultTtlMinutes?: number;
  maxTtlMinutes?: number;
  checkboxLabel?: string;
  defaultCheckboxValue?: boolean;
  requireExactMatchValue?: string;
  requireExactMatchLabel?: string;
  onConfirm: (data: MfaModalConfirmData) => Promise<void>;
  onClose: () => void;
}

export const MfaModal: React.FC<MfaModalProps> = ({
  title,
  description,
  confirmLabel,
  confirmVariant = 'primary',
  requireReason = true,
  reasonLabel = 'Lý do thực hiện (bắt buộc ghi Audit Log)',
  reasonPlaceholder = 'Nhập lý do cụ thể (tối thiểu 3 ký tự)...',
  showTtlMinutes = false,
  defaultTtlMinutes = 120,
  maxTtlMinutes = 240,
  checkboxLabel,
  defaultCheckboxValue = true,
  requireExactMatchValue,
  requireExactMatchLabel,
  onConfirm,
  onClose,
}) => {
  const [mfaToken, setMfaToken] = useState('');
  const [reason, setReason] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState(defaultTtlMinutes);
  const [checkboxValue, setCheckboxValue] = useState(defaultCheckboxValue);
  const [exactMatchInput, setExactMatchInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!mfaToken.trim()) {
      setError('Vui lòng nhập mã xác thực MFA (X-MFA-Token).');
      return;
    }
    if (requireReason && reason.trim().length < 3) {
      setError('Lý do phải có tối thiểu 3 ký tự.');
      return;
    }
    if (showTtlMinutes && (ttlMinutes < 5 || ttlMinutes > maxTtlMinutes)) {
      setError(`Thời hạn TTL phải nằm trong khoảng 5 đến ${maxTtlMinutes} phút (tối đa 4 giờ).`);
      return;
    }
    if (requireExactMatchValue && exactMatchInput.trim() !== requireExactMatchValue) {
      setError(`Vui lòng nhập chính xác "${requireExactMatchValue}" để xác nhận.`);
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({
        mfaToken: mfaToken.trim(),
        reason: reason.trim(),
        ttlMinutes,
        checkboxValue,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <h3>{title}</h3>
        <p className="page-subtitle" style={{ marginBottom: 14 }}>
          {description}
        </p>

        {error && <div className="alert-box alert-red">{error}</div>}

        <form onSubmit={handleSubmit}>
          {requireExactMatchValue && (
            <div className="form-group">
              <label>
                {requireExactMatchLabel ?? `Nhập lại "${requireExactMatchValue}" để xác nhận`}
              </label>
              <input
                className="form-control mono"
                value={exactMatchInput}
                onChange={(e) => setExactMatchInput(e.target.value)}
                placeholder={requireExactMatchValue}
                disabled={submitting}
              />
            </div>
          )}

          {showTtlMinutes && (
            <div className="form-group">
              <label>Thời hạn tự động tắt TTL (phút — mặc định 120, tối đa {maxTtlMinutes})</label>
              <input
                type="number"
                className="form-control"
                min={5}
                max={maxTtlMinutes}
                value={ttlMinutes}
                onChange={(e) => setTtlMinutes(Number(e.target.value))}
                disabled={submitting}
              />
            </div>
          )}

          {requireReason && (
            <div className="form-group">
              <label>{reasonLabel}</label>
              <textarea
                className="form-control"
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                disabled={submitting}
              />
            </div>
          )}

          {checkboxLabel && (
            <div className="form-group">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={checkboxValue}
                  onChange={(e) => setCheckboxValue(e.target.checked)}
                  disabled={submitting}
                />
                <span>{checkboxLabel}</span>
              </label>
            </div>
          )}

          <div className="form-group">
            <label>Mã TOTP MFA bắt buộc (Header: X-MFA-Token)</label>
            <input
              className="form-control mono"
              value={mfaToken}
              onChange={(e) => setMfaToken(e.target.value)}
              placeholder="Nhập mã 6 số (Mặc định Trial: 123456)"
              disabled={submitting}
              autoFocus
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Hủy
            </button>
            <button
              type="submit"
              className={`btn btn-${confirmVariant}`}
              disabled={submitting}
            >
              {submitting ? 'Đang xử lý...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
