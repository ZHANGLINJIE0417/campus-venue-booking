/**
 * 【模块职责】移动端「我的」个人中心与功能导航页（账号资料、角色、常用入口与安全退出）
 * 【对应需求编号】FR01, NFR06
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { apiRequest, ROLE_LABELS } from '../api.js';

export default function ProfilePage({ user, unreadCount, onNavigateTab, onOpenGuide, onLogout }) {
  const isVenueAdmin = user.roles.includes('VENUE_ADMIN');
  const isSysAdmin = user.roles.includes('SYS_ADMIN');
  const [managedVenues, setManagedVenues] = useState([]);

  useEffect(() => {
    if (!isVenueAdmin || !user.managedVenueIds?.length) return;
    let active = true;
    apiRequest('/api/venues?includeDisabled=1&pageSize=100')
      .then((data) => {
        if (!active) return;
        const mapById = new Map((data.items || []).map((v) => [v.id, v]));
        const list = user.managedVenueIds
          .map((id) => mapById.get(id))
          .filter(Boolean);
        setManagedVenues(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isVenueAdmin, user]);

  const roleText = user.roles.map((r) => ROLE_LABELS[r] || r).join(' / ');

  const quickEntries = [
    { label: '我的预约记录', desc: '查看申请进度与取消', onClick: () => onNavigateTab('my') },
    {
      label: `站内通知${unreadCount > 0 ? `（${unreadCount} 条未读）` : ''}`,
      desc: '查看审批与场地通知',
      onClick: () => onNavigateTab('notifications')
    },
    { label: '场地借用须知', desc: '开放时段与预约规则', onClick: onOpenGuide }
  ];

  if (isVenueAdmin) {
    quickEntries.push(
      { label: '审批工作台', desc: '处理所管场地申请', onClick: () => onNavigateTab('approvals') },
      { label: '场地维护', desc: '开放规则与临时停用', onClick: () => onNavigateTab('venue-manage') },
      { label: '签到与统计', desc: '核验签到与使用报表', onClick: () => onNavigateTab('checkin-stats') }
    );
  } else if (isSysAdmin) {
    quickEntries.push(
      { label: '场地维护', desc: '场地资料与规则配置', onClick: () => onNavigateTab('venue-manage') }
    );
  }

  if (isSysAdmin) {
    quickEntries.push(
      { label: '系统管理', desc: '账号权限、参数与审计', onClick: () => onNavigateTab('admin') }
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">我的账号</h2>
          <p className="page-sub">查看个人身份信息、消息提醒及常用服务入口</p>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#163a70' }}>{user.name}</div>
            <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>登录名：{user.username}</div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {user.roles.map((r) => (
              <span key={r} className="badge badge-blue">{ROLE_LABELS[r] || r}</span>
            ))}
          </div>
        </div>

        <div className="kv-list" style={{ borderTop: '1px solid #eef2f6', paddingTop: 10 }}>
          <div className="kv-row">
            <span className="kv-label">身份角色</span>
            <span className="kv-value">{roleText}</span>
          </div>
          <div className="kv-row">
            <span className="kv-label">未读消息</span>
            <span className="kv-value" style={{ color: unreadCount > 0 ? '#1b4f9c' : '#0f7b53' }}>
              {unreadCount > 0 ? `${unreadCount} 条未读` : '已全部阅读'}
            </span>
          </div>
          {isVenueAdmin && (
            <div className="kv-row">
              <span className="kv-label">负责场地</span>
              <span className="kv-value">
                {managedVenues.length > 0
                  ? managedVenues.map((v) => `[${v.code}] ${v.name}`).join('、')
                  : (user.managedVenueIds?.length ? `共 ${user.managedVenueIds.length} 处场地` : '暂无分配场地')}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h3 className="card-title">常用功能</h3>
        <div className="notice-grid">
          {quickEntries.map((item) => (
            <button
              key={item.label}
              type="button"
              className="btn btn-secondary"
              style={{ justifyContent: 'space-between', textAlign: 'left', padding: '10px 12px', width: '100%' }}
              onClick={item.onClick}
            >
              <div>
                <div style={{ fontWeight: 700, color: '#163a70', fontSize: 13.5 }}>{item.label}</div>
                <div style={{ fontWeight: 400, color: '#64748b', fontSize: 12, marginTop: 2 }}>{item.desc}</div>
              </div>
              <span style={{ color: '#94a3b8', fontSize: 14 }}>›</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12.5, color: '#64748b' }}>华南师范大学大学城校区 · 社团活动场地服务中心</span>
        <button type="button" className="btn btn-danger" onClick={onLogout}>
          退出当前账号
        </button>
      </div>
    </div>
  );
}
