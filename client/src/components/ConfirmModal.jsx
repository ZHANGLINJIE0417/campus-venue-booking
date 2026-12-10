/**
 * 【模块职责】高危操作二次确认弹窗与状态徽章公共组件
 * 【对应需求编号】NFR06
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { STATUS_META } from '../api.js';

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { label: status, cls: 'badge-gray' };
  return <span className={`badge ${meta.cls}`}>{meta.label}</span>;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmText = '确认执行',
  danger = false,
  requireReason = false,
  reasonLabel = '操作原因（1–200字）',
  reasonPlaceholder = '请输入原因...',
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  children
}) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setReason('');
    setErr('');
  }, [open]);

  if (!open) return null;

  const handleConfirm = () => {
    if (requireReason) {
      const trimmed = reason.trim();
      if (!trimmed || trimmed.length > 200) {
        setErr('请填写 1 到 200 字的原因');
        return;
      }
    }
    setErr('');
    onConfirm(reason.trim());
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box">
        <h3 style={{ marginTop: 0, marginBottom: 10 }}>{title}</h3>
        {message && <p style={{ marginTop: 0, color: '#334155' }}>{message}</p>}
        {children}
        {requireReason && (
          <div className={`field ${err ? 'has-error' : ''}`} style={{ marginTop: 12 }}>
            <label>{reasonLabel}</label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErr('');
              }}
              placeholder={reasonPlaceholder}
              maxLength={200}
            />
            {err && <span className="field-err">{err}</span>}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
            返回
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy || confirmDisabled}
            onClick={handleConfirm}
          >
            {busy ? '处理中...' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
