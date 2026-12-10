/**
 * 【模块职责】申请人本人预约记录查询、状态筛选、详情与状态流转时间线及二次确认取消
 * 【对应需求编号】FR06, UC03, 第8.1节
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { apiRequest, formatIsoLocal, formatTimeRange } from '../api.js';
import { ConfirmModal, StatusBadge } from '../components/ConfirmModal.jsx';

export default function MyReservationsPage({ onDataChanged }) {
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [detail, setDetail] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadList = async (p = page, st = statusFilter) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ page: String(p), pageSize: '15' });
      if (st) qs.set('status', st);
      const data = await apiRequest(`/api/reservations/my?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList(1, statusFilter);
    setPage(1);
  }, [statusFilter]);

  const openDetail = async (id) => {
    try {
      const data = await apiRequest(`/api/reservations/${id}`);
      setDetail(data.reservation);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmCancel = async (reason) => {
    if (!cancelTarget) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/reservations/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: { version: cancelTarget.version, reason }
      });
      setMsg(`预约 ${cancelTarget.reservationNo} 已取消并释放时段`);
      setCancelTarget(null);
      loadList(page, statusFilter);
      onDataChanged?.();
      if (detail && detail.id === cancelTarget.id) {
        openDetail(cancelTarget.id);
      }
    } catch (err) {
      setError(err.message);
      setCancelTarget(null);
      loadList(page, statusFilter);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">我的预约记录</h2>
          <p className="page-sub">查看个人预约进度、审批结果、状态变化历史及自助取消（已批准须在开场前 2 小时取消）</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="card">
        <div className="form-row" style={{ justifyContent: 'space-between' }}>
          <div className="field">
            <label>状态筛选</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">全部状态</option>
              <option value="PENDING">待审批</option>
              <option value="APPROVED">已批准</option>
              <option value="CHECKED_IN">已签到</option>
              <option value="COMPLETED">已完成</option>
              <option value="NO_SHOW">未到场</option>
              <option value="REJECTED">已驳回</option>
              <option value="CANCELLED">已取消</option>
              <option value="EXPIRED">已失效</option>
            </select>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => loadList(page, statusFilter)} disabled={loading}>
            刷新列表
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>预约编号</th>
                <th>场地</th>
                <th>活动主题 / 社团</th>
                <th>使用时段</th>
                <th>审批截止</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', color: '#64748b' }}>暂无预约记录</td></tr>
              ) : items.map((r) => (
                <tr key={r.id}>
                  <td><code>{r.reservationNo}</code></td>
                  <td>[{r.venueCode}] {r.venueName}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.title}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>{r.clubName} · {r.attendeeCount}人</div>
                  </td>
                  <td>{formatTimeRange(r.startTime, r.endTime)}</td>
                  <td>{formatIsoLocal(r.approvalDeadline)}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openDetail(r.id)}>
                        详情
                      </button>
                      {(r.status === 'PENDING' || r.status === 'APPROVED') && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelTarget(r)}>
                          取消
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
          <span style={{ fontSize: 12, color: '#64748b' }}>共 {total} 条记录</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => { setPage(page - 1); loadList(page - 1, statusFilter); }}>
              上一页
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page * 15 >= total} onClick={() => { setPage(page + 1); loadList(page + 1, statusFilter); }}>
              下一页
            </button>
          </div>
        </div>
      </div>

      {detail && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 className="card-title" style={{ margin: 0 }}>预约详情：{detail.reservationNo}</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetail(null)}>关闭详情</button>
          </div>
          <div className="grid-2" style={{ marginBottom: 12 }}>
            <div>
              <div><strong>场地：</strong>[{detail.venueCode}] {detail.venueName}（{detail.venueLocation}）</div>
              <div><strong>活动主题：</strong>{detail.title}（{detail.clubName}）</div>
              <div><strong>人数与设备：</strong>{detail.attendeeCount} 人 · {detail.requiredEquipment.join('、') || '无特殊设备'}</div>
            </div>
            <div>
              <div><strong>预约时段：</strong>{formatTimeRange(detail.startTime, detail.endTime)}</div>
              <div><strong>当前状态：</strong><StatusBadge status={detail.status} /></div>
              <div><strong>处理说明：</strong>{detail.decisionReason || '暂无'}</div>
            </div>
          </div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>状态流转追踪</div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>状态变化</th>
                  <th>操作人</th>
                  <th>原因说明</th>
                </tr>
              </thead>
              <tbody>
                {(detail.history || []).map((h) => (
                  <tr key={h.id}>
                    <td>{formatIsoLocal(h.createdAt)}</td>
                    <td>{h.fromStatus || '新建'} → {h.toStatus}</td>
                    <td>{h.actorName}（{h.actorType === 'SYSTEM' ? '系统' : '用户'}）</td>
                    <td>{h.reason || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="确认取消预约"
        message={cancelTarget ? `确定要取消预约 ${cancelTarget.reservationNo}（${cancelTarget.venueName} ${formatTimeRange(cancelTarget.startTime, cancelTarget.endTime)}）吗？取消后时段将立即释放。` : ''}
        confirmText="确认取消预约"
        danger
        busy={busy}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
