/**
 * 【模块职责】系统管理员后台（账号角色与所管场地配置、业务参数、不可篡改审计与任务日志）
 * 【对应需求编号】FR11, NFR08, NFR09, 第8.1节
 * 【负责成员】江南
 */
import React, { useEffect, useState } from 'react';
import { apiRequest, formatIsoLocal, ROLE_LABELS } from '../api.js';
import { ConfirmModal } from '../components/ConfirmModal.jsx';

export default function AdminPage({ onRefreshUser }) {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [venues, setVenues] = useState([]);
  const [settings, setSettings] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [taskData, setTaskData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // 新增账号
  const [newUser, setNewUser] = useState({ username: '', name: '', password: '', roles: ['APPLICANT'], managedVenueIds: [] });
  // 编辑账号弹窗
  const [editingUser, setEditingUser] = useState(null);
  // 停用确认
  const [toggleTarget, setToggleTarget] = useState(null);

  const loadAll = async () => {
    try {
      const [uRes, vRes, sRes] = await Promise.all([
        apiRequest('/api/admin/users?pageSize=100'),
        apiRequest('/api/venues?includeDisabled=1&pageSize=100'),
        apiRequest('/api/admin/settings')
      ]);
      setUsers(uRes.items || []);
      setVenues(vRes.items || []);
      setSettings(sRes.settings);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadAudit = async () => {
    try {
      const data = await apiRequest('/api/admin/audit-logs?pageSize=50');
      setAuditLogs(data.items || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadTasks = async () => {
    try {
      const data = await apiRequest('/api/admin/task-logs?pageSize=50');
      setTaskData(data);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'audit') loadAudit();
    if (tab === 'tasks') loadTasks();
  }, [tab]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiRequest('/api/admin/users', { method: 'POST', body: newUser });
      setMsg(`账号 ${newUser.username} 已创建`);
      setNewUser({ username: '', name: '', password: '', roles: ['APPLICANT'], managedVenueIds: [] });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveUserEdit = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setError('');
    setMsg('');
    try {
      const body = {
        name: editingUser.name,
        roles: editingUser.roles,
        isEnabled: editingUser.isEnabled,
        managedVenueIds: editingUser.managedVenueIds
      };
      if (editingUser.password && editingUser.password.trim()) {
        body.password = editingUser.password;
      }
      await apiRequest(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body
      });
      setMsg(`账号 ${editingUser.username} 权限配置已更新，下一次请求立即生效`);
      setEditingUser(null);
      await loadAll();
      await onRefreshUser?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/admin/users/${toggleTarget.id}`, {
        method: 'PATCH',
        body: { isEnabled: !toggleTarget.isEnabled }
      });
      setMsg(`账号 ${toggleTarget.username} 已${toggleTarget.isEnabled ? '停用' : '启用'}`);
      setToggleTarget(null);
      loadAll();
    } catch (err) {
      setError(err.message);
      setToggleTarget(null);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const data = await apiRequest('/api/admin/settings', { method: 'PUT', body: settings });
      setSettings(data.settings);
      setMsg('系统业务参数已保存（不影响已批准的预约）');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRetryNotifications = async () => {
    try {
      const res = await apiRequest('/api/admin/notifications/retry', { method: 'POST', body: {} });
      setMsg(`已触发通知重试：尝试 ${res.attempted} 条，成功 ${res.sent} 条，失败 ${res.failed} 条`);
      loadTasks();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">系统管理与审计日志</h2>
          <p className="page-sub">系统管理员维护账号、角色、场地范围与规则参数（不自动拥有场地审批权）</p>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>账号与权限管理</button>
        <button type="button" className={`tab-btn ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>业务规则参数</button>
        <button type="button" className={`tab-btn ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>审计日志</button>
        <button type="button" className={`tab-btn ${tab === 'tasks' ? 'active' : ''}`} onClick={() => setTab('tasks')}>自动任务与通知监控</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      {tab === 'users' && (
        <>
          <div className="card">
            <h3 className="card-title">新增用户账号</h3>
            <form onSubmit={handleCreateUser} className="form-row">
              <div className="field"><label>登录名 *</label><input value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} placeholder="3-32位字母数字" /></div>
              <div className="field"><label>姓名 *</label><input value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} /></div>
              <div className="field"><label>初始密码 *</label><input type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} placeholder="至少6位" /></div>
              <div className="field">
                <label>角色</label>
                <div style={{ display: 'flex', gap: 8, paddingTop: 6 }}>
                  {['APPLICANT', 'VENUE_ADMIN', 'SYS_ADMIN'].map((role) => (
                    <label key={role} style={{ fontWeight: 400, display: 'inline-flex', gap: 4 }}>
                      <input
                        type="checkbox"
                        checked={newUser.roles.includes(role)}
                        onChange={() => {
                          const has = newUser.roles.includes(role);
                          setNewUser({ ...newUser, roles: has ? newUser.roles.filter((r) => r !== role) : [...newUser.roles, role] });
                        }}
                      />
                      {ROLE_LABELS[role]}
                    </label>
                  ))}
                </div>
              </div>
              <button type="submit" className="btn btn-primary">创建账号</button>
            </form>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table>
                <thead><tr><th>登录名</th><th>姓名</th><th>角色</th><th>所管场地</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td><code>{u.username}</code></td>
                      <td>{u.name}</td>
                      <td>{u.roles.map((r) => <span key={r} className="tag">{ROLE_LABELS[r] || r}</span>)}</td>
                      <td>{u.managedVenueIds.length > 0 ? u.managedVenueIds.map((id) => venues.find((v) => v.id === id)?.code || id).join(', ') : '-'}</td>
                      <td>{u.isEnabled ? <span className="badge badge-green">启用</span> : <span className="badge badge-red">已停用</span>}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingUser({ ...u, password: '' })}>
                            配置角色与场地
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setToggleTarget(u)}>
                            {u.isEnabled ? '停用' : '启用'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {editingUser && (
            <div className="modal-backdrop">
              <div className="modal-box">
                <h3 style={{ marginTop: 0 }}>配置账号：{editingUser.username}</h3>
                <form onSubmit={handleSaveUserEdit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="field"><label>姓名</label><input value={editingUser.name} onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })} /></div>
                  <div className="field">
                    <label>重置密码（选填，留空不修改）</label>
                    <input
                      type="password"
                      value={editingUser.password || ''}
                      onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                      placeholder="如需重置请输入至少 6 位新密码"
                    />
                  </div>
                  <div className="field">
                    <label>角色</label>
                    <div style={{ display: 'flex', gap: 12 }}>
                      {['APPLICANT', 'VENUE_ADMIN', 'SYS_ADMIN'].map((role) => (
                        <label key={role} style={{ fontWeight: 400, display: 'inline-flex', gap: 4 }}>
                          <input
                            type="checkbox"
                            checked={editingUser.roles.includes(role)}
                            onChange={() => {
                              const has = editingUser.roles.includes(role);
                              setEditingUser({ ...editingUser, roles: has ? editingUser.roles.filter((r) => r !== role) : [...editingUser.roles, role] });
                            }}
                          />
                          {ROLE_LABELS[role]}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label>负责管理的场地（仅场地管理员有效）</label>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxHeight: 160, overflowY: 'auto', border: '1px solid #e2e8f0', padding: 8, borderRadius: 6 }}>
                      {venues.map((v) => (
                        <label key={v.id} style={{ fontWeight: 400, display: 'inline-flex', gap: 4 }}>
                          <input
                            type="checkbox"
                            checked={editingUser.managedVenueIds.includes(v.id)}
                            onChange={() => {
                              const has = editingUser.managedVenueIds.includes(v.id);
                              setEditingUser({
                                ...editingUser,
                                managedVenueIds: has ? editingUser.managedVenueIds.filter((id) => id !== v.id) : [...editingUser.managedVenueIds, v.id]
                              });
                            }}
                          />
                          [{v.code}] {v.name}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>取消</button>
                    <button type="submit" className="btn btn-primary">保存配置</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          <ConfirmModal
            open={Boolean(toggleTarget)}
            title={toggleTarget?.isEnabled ? '确认停用账号' : '确认启用账号'}
            message={toggleTarget ? `确定要${toggleTarget.isEnabled ? '停用' : '启用'}账号 ${toggleTarget.username}（${toggleTarget.name}）吗？停用后该账号现存会话立即失效。` : ''}
            danger={Boolean(toggleTarget?.isEnabled)}
            onConfirm={handleConfirmToggle}
            onCancel={() => setToggleTarget(null)}
          />
        </>
      )}

      {tab === 'settings' && settings && (
        <div className="card">
          <h3 className="card-title">业务参数集中配置</h3>
          <form onSubmit={handleSaveSettings} className="grid-3">
            <div className="field"><label>最小提前小时数</label><input type="number" min="1" max="3650" value={settings.min_advance_hours} onChange={(e) => setSettings({ ...settings, min_advance_hours: Number(e.target.value) })} /></div>
            <div className="field"><label>最大提前天数</label><input type="number" min="1" max="3650" value={settings.max_advance_days} onChange={(e) => setSettings({ ...settings, max_advance_days: Number(e.target.value) })} /></div>
            <div className="field"><label>单人未结束预约上限</label><input type="number" min="1" max="3650" value={settings.max_active_reservations_per_user} onChange={(e) => setSettings({ ...settings, max_active_reservations_per_user: Number(e.target.value) })} /></div>
            <div className="field"><label>待审批最长保留小时</label><input type="number" min="1" max="3650" value={settings.pending_ttl_hours} onChange={(e) => setSettings({ ...settings, pending_ttl_hours: Number(e.target.value) })} /></div>
            <div className="field"><label>自助取消截止(开始前小时)</label><input type="number" min="1" max="3650" value={settings.cancel_cutoff_hours} onChange={(e) => setSettings({ ...settings, cancel_cutoff_hours: Number(e.target.value) })} /></div>
            <div className="field"><label>签到提前分钟</label><input type="number" min="0" max="3650" value={settings.checkin_before_minutes} onChange={(e) => setSettings({ ...settings, checkin_before_minutes: Number(e.target.value) })} /></div>
            <div className="field"><label>签到延后分钟</label><input type="number" min="0" max="3650" value={settings.checkin_after_minutes} onChange={(e) => setSettings({ ...settings, checkin_after_minutes: Number(e.target.value) })} /></div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type="submit" className="btn btn-primary">保存参数</button>
            </div>
          </form>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>时间</th><th>请求ID</th><th>操作人</th><th>动作</th><th>目标</th><th>结果</th><th>详情</th></tr></thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td>{formatIsoLocal(l.createdAt)}</td>
                    <td><code>{l.requestId.slice(0, 8)}</code></td>
                    <td>{l.actorName || '-'}</td>
                    <td><code>{l.action}</code></td>
                    <td>{l.targetType}:{l.targetId}</td>
                    <td>{l.result}</td>
                    <td style={{ maxWidth: 320, wordBreak: 'break-all', fontSize: 12 }}>{l.detail ? JSON.stringify(l.detail) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'tasks' && taskData && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 className="card-title" style={{ margin: 0 }}>后台状态流转与通知失败监控</h3>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleRetryNotifications}>
              手动重试待发送通知
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>时间</th><th>任务类型</th><th>状态</th><th>摘要</th><th>错误信息</th></tr></thead>
              <tbody>
                {taskData.items.length === 0 ? (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>暂无后台任务执行记录</td></tr>
                ) : taskData.items.map((t) => (
                  <tr key={t.id}>
                    <td>{formatIsoLocal(t.createdAt)}</td>
                    <td>{t.taskType}</td>
                    <td>{t.status}</td>
                    <td>{t.summary}</td>
                    <td>{t.errorMessage || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              待发送 / 失败通知队列（{taskData.pendingOrFailedNotifications?.length || 0} 条）
            </div>
            {(!taskData.pendingOrFailedNotifications || taskData.pendingOrFailedNotifications.length === 0) ? (
              <div style={{ fontSize: 12.5, color: '#0f7b53' }}>当前无待重试或投递失败的站内通知。</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>时间</th><th>事件键</th><th>接收人ID</th><th>状态</th><th>重试次数</th><th>最后错误</th></tr></thead>
                  <tbody>
                    {taskData.pendingOrFailedNotifications.map((n) => (
                      <tr key={n.id}>
                        <td>{formatIsoLocal(n.createdAt)}</td>
                        <td><code>{n.eventKey}</code></td>
                        <td>{n.recipientId}</td>
                        <td>{n.deliveryStatus}</td>
                        <td>{n.retryCount}</td>
                        <td>{n.lastError || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
