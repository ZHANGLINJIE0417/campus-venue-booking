/**
 * 【模块职责】站内通知中心（状态通知展示与已读标记，已读不影响业务状态）
 * 【对应需求编号】FR09, 第8.1节
 * 【负责成员】樊军政
 */
import React, { useEffect, useState } from 'react';
import { apiRequest, formatIsoLocal } from '../api.js';

export default function NotificationsPage({ onUnreadChange }) {
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const data = await apiRequest('/api/notifications?pageSize=50');
      setItems(data.items || []);
      setUnreadCount(data.unreadCount || 0);
      if (onUnreadChange) onUnreadChange(data.unreadCount || 0);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST', body: {} });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST', body: {} });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">站内通知（未读 {unreadCount} 条）</h2>
          <p className="page-sub">所有预约提交、审批、取消、停用与签到提醒均集中留存</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={markAllRead} disabled={unreadCount === 0}>
          全部标记为已读
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {items.length === 0 ? (
          <div style={{ color: '#64748b' }}>暂无站内消息</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {items.map((n) => (
              <div
                key={n.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderLeft: n.isRead ? '4px solid #cbd5e1' : '4px solid #1d4ed8',
                  borderRadius: 8,
                  padding: '10px 14px',
                  background: n.isRead ? '#fff' : '#f8fafc',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12
                }}
              >
                <div>
                  <div style={{ fontWeight: n.isRead ? 500 : 700 }}>{n.title}</div>
                  <div style={{ fontSize: 13, color: '#334155', marginTop: 2 }}>{n.content}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                    {formatIsoLocal(n.createdAt)} · 投递状态：{n.deliveryStatus}
                  </div>
                </div>
                {!n.isRead ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => markRead(n.id)}>
                    标记已读
                  </button>
                ) : (
                  <span className="badge badge-gray">已读</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
