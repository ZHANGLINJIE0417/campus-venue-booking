/**
 * 【模块职责】系统登录页与演示角色账号快捷填充
 * 【对应需求编号】FR01, 第8.1节
 * 【负责成员】赖志鹏
 */
import React, { useState } from 'react';
import { apiRequest } from '../api.js';

const DEMO_ACCOUNTS = [
  { username: 'student1', role: '申请人（赖同学）', pw: 'Demo@123456' },
  { username: 'admin_a', role: '场地管理员（管 V101-V202, V401）', pw: 'Demo@123456' },
  { username: 'admin_b', role: '场地管理员（管 V301-V402）', pw: 'Demo@123456' },
  { username: 'dual_admin', role: '双角色（申请人 + V101/V102 管理员）', pw: 'Demo@123456' },
  { username: 'sysadmin', role: '系统管理员（账号/参数/审计）', pw: 'Demo@123456' }
];

export default function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('请输入登录名和密码');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { username: username.trim(), password },
        skipAuthRedirect: true
      });
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message || '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrapper">
      <div className="login-card">
        <div style={{ padding: '28px 26px', borderRight: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <span className="brand-mark">场</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>校园社团活动场地预约系统</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>统一冲突控制 · 可追溯审批 · 时段推荐</div>
            </div>
          </div>
          {error && <div className="alert alert-error">{error}</div>}
          <form onSubmit={handleSubmit}>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>登录名</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="请输入登录名，例如 student1"
                autoComplete="username"
              />
            </div>
            <div className="field" style={{ marginBottom: 18 }}>
              <label>密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                autoComplete="current-password"
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? '正在登录...' : '登录系统'}
            </button>
          </form>
        </div>
        <div style={{ padding: '24px 22px', background: '#f8fafc' }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>演示账号速查（点击自动填入）</div>
          <p style={{ fontSize: 12, color: '#64748b', marginTop: 0 }}>
            默认密码均为 <code>Demo@123456</code>；连续失败 5 次触发限流保护。
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ justifyContent: 'space-between', textAlign: 'left', padding: '8px 10px' }}
                onClick={() => {
                  setUsername(acc.username);
                  setPassword(acc.pw);
                  setError('');
                }}
              >
                <span><strong>{acc.username}</strong></span>
                <span style={{ color: '#64748b', fontWeight: 400 }}>{acc.role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
