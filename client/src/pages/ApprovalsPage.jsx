/**
 * 【模块职责】场地管理员审批工作台（所管场地待审批列表、批准/填写原因驳回、禁止自批提示）
 * 【对应需求编号】FR05, UC02, 第8.1节
 * 【负责成员】江南
 */
import React, { useEffect, useState } from 'react';
import { apiRequest, formatIsoLocal, formatTimeRange } from '../api.js';
import { ConfirmModal, StatusBadge } from '../components/ConfirmModal.jsx';

export default function ApprovalsPage({ user, onDataChanged }) {
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [actionModal, setActionModal] = useState(null); // { type: 'approve'|'reject'|'cancel', item }
  const [busy, setBusy] = useState(false);

  const loadQueue = async (st = statusFilter) => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/reservations/approvals?status=${encodeURIComponent(st)}&pageSize=50`);
      setItems(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue(statusFilter);
  }, [statusFilter]);

  const executeAction = async (reason) => {
    if (!actionModal) return;
    const { type, item } = actionModal;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      if (type === 'approve') {
        await apiRequest(`/api/reservations/${item.id}/approve`, {
          method: 'POST',
          body: { version: item.version }
        });
        setMsg(`已批准预约 ${item.reservationNo}`);
      } else if (type === 'reject') {
        await apiRequest(`/api/reservations/${item.id}/reject`, {
          method: 'POST',
          body: { version: item.version, reason }
        });
        setMsg(`已驳回预约 ${item.reservationNo} 并释放时段`);
      } else if (type === 'cancel') {
        await apiRequest(`/api/reservations/${item.id}/cancel`, {
          method: 'POST',
          body: { version: item.version, reason }
        });
        setMsg(`已取消预约 ${item.reservationNo}`);
      }
      setActionModal(null);
      loadQueue(statusFilter);
      onDataChanged?.();
    } catch (err) {
      setError(err.message);
      setActionModal(null);
      loadQueue(statusFilter);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">审批工作台</h2>
          <p className="page-sub">仅展示您所管场地的申请记录；本人提交的申请需由其他管理员审批</p>
        </div>
        <div className="form-row">
          <div className="field">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="PENDING">待审批</option>
              <option value="APPROVED">已批准</option>
              <option value="REJECTED">已驳回</option>
              <option value="EXPIRED">已失效</option>
              <option value="CANCELLED">已取消</option>
            </select>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => loadQueue(statusFilter)} disabled={loading}>
            刷新队列
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>编号</th>
                <th>场地</th>
                <th>申请人 / 社团</th>
                <th>活动与人数设备</th>
                <th>使用时段</th>
                <th>审批截止</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: '#64748b' }}>暂无对应状态的记录</td></tr>
              ) : items.map((r) => {
                const isSelf = r.applicantId === user.id;
                return (
                  <tr key={r.id}>
                    <td><code>{r.reservationNo}</code></td>
                    <td>[{r.venueCode}] {r.venueName}</td>
                    <td>
                      <div>{r.applicantName}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{r.clubName}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.title}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{r.attendeeCount}人 · {r.requiredEquipment.join('、') || '无设备要求'}</div>
                    </td>
                    <td>{formatTimeRange(r.startTime, r.endTime)}</td>
                    <td>{formatIsoLocal(r.approvalDeadline)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>
                      {r.status === 'PENDING' && (
                        isSelf ? (
                          <span className="badge badge-gray" title="不得审批本人申请">本人申请不可自批</span>
                        ) : (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn btn-success btn-sm" onClick={() => setActionModal({ type: 'approve', item: r })}>
                              批准
                            </button>
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => setActionModal({ type: 'reject', item: r })}>
                              驳回
                            </button>
                          </div>
                        )
                      )}
                      {r.status === 'APPROVED' && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setActionModal({ type: 'cancel', item: r })}>
                          管理员取消
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(actionModal)}
        title={
          actionModal?.type === 'approve' ? '确认批准预约'
            : actionModal?.type === 'reject' ? '驳回预约申请'
              : '管理员取消已批准预约'
        }
        message={
          actionModal
            ? `预约编号：${actionModal.item.reservationNo} | ${actionModal.item.venueName} | ${formatTimeRange(actionModal.item.startTime, actionModal.item.endTime)}`
            : ''
        }
        confirmText={actionModal?.type === 'approve' ? '确认批准' : '确认提交'}
        danger={actionModal?.type !== 'approve'}
        requireReason={actionModal?.type === 'reject' || actionModal?.type === 'cancel'}
        reasonLabel={actionModal?.type === 'reject' ? '驳回原因（1–200字）*' : '取消原因（1–200字）*'}
        busy={busy}
        onConfirm={executeAction}
        onCancel={() => setActionModal(null)}
      />
    </div>
  );
}
