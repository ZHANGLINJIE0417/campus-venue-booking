/**
 * 【模块职责】华南师范大学校园场地预约门户登录页（无渐变、无emoji、无大阴影、圆角<=8px）
 * 【对应需求编号】FR01, 第8.1节
 * 【负责成员】赖志鹏
 */
import React, { useState } from 'react';
import { apiRequest } from '../api.js';

const DEMO_ACCOUNTS = [
  { username: 'student1', role: '社团申请人（赖同学）', pw: 'Demo@123456' },
  { username: 'admin_a', role: '场地管理员（管 V101–V202, V401）', pw: 'Demo@123456' },
  { username: 'admin_b', role: '场地管理员（管 V301–V402）', pw: 'Demo@123456' },
  { username: 'dual_admin', role: '双角色（申请人 + 场地管理员）', pw: 'Demo@123456' },
  { username: 'sysadmin', role: '系统管理员（账号/参数/审计）', pw: 'Demo@123456' }
];

export default function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showDemos, setShowDemos] = useState(true);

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
        <div style={{ padding: '26px 26px 22px', background: '#f8fafc', borderRight: '1px solid #dce3ec', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <img
              src="/assets/scnu-banner.png"
              alt="华南师范大学"
              style={{ maxWidth: '260px', width: '100%', height: 'auto', display: 'block', marginBottom: 16 }}
            />
            <h1 style={{ margin: '0 0 6px', fontSize: 19, color: '#163a70', fontWeight: 700 }}>
              面向校园社团的活动场地预约与冲突管理系统
            </h1>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#475569' }}>
              数据科学与工程学院《软件工程》课程项目 · 集中管理大学城校园社团活动室、会议室与报告厅预约。
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5, color: '#334155' }}>
              <div style={{ background: '#ffffff', border: '1px solid #dce3ec', borderLeft: '3px solid #1b4f9c', borderRadius: 6, padding: '9px 12px' }}>
                <strong style={{ color: '#163a70' }}>按日透明日程与隐私保护</strong>
                <div style={{ marginTop: 2, color: '#475569' }}>查看各楼栋房间实时空闲时段；他人预约仅展示占用状态，隐藏具体活动详情。</div>
              </div>
              <div style={{ background: '#ffffff', border: '1px solid #dce3ec', borderLeft: '3px solid #0f7b53', borderRadius: 6, padding: '9px 12px' }}>
                <strong style={{ color: '#0f7b53' }}>强一致防重与冲突时段推荐</strong>
                <div style={{ marginTop: 2, color: '#475569' }}>数据库层左闭右开区间锁控并发不撞车，冲突时推荐未来 7 天满足条件方案。</div>
              </div>
              <div style={{ background: '#ffffff', border: '1px solid #dce3ec', borderLeft: '3px solid #64748b', borderRadius: 6, padding: '9px 12px' }}>
                <strong style={{ color: '#334155' }}>借用开放规范</strong>
                <div style={{ marginTop: 2, color: '#475569' }}>北京时间 08:00–22:00 开放 · 提前 24 小时至 14 天预约 · 单次 1–4 小时不跨日。</div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 18, fontSize: 12, color: '#64748b' }}>
            大数据 2 班「伍贰伍」小组 · 指导教师：陈纪龙
          </div>
        </div>

        <div style={{ padding: '26px', background: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#0f172a' }}>统一账号登录</h2>
          <p style={{ margin: '0 0 16px', fontSize: 12.5, color: '#64748b' }}>请输入预约系统账号与密码</p>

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
            <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '9px 16px' }} disabled={loading}>
              {loading ? '正在登录...' : '登录系统'}
            </button>
          </form>

          <div style={{ marginTop: 18, borderTop: '1px solid #dce3ec', paddingTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>课程演示体验账号（密码 Demo@123456）</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ padding: '2px 8px', fontSize: 11.5 }}
                onClick={() => setShowDemos(!showDemos)}
              >
                {showDemos ? '收起' : '展开'}
              </button>
            </div>
            {showDemos && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'space-between', textAlign: 'left', padding: '6px 10px' }}
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.pw);
                      setError('');
                    }}
                  >
                    <span><strong>{acc.username}</strong></span>
                    <span style={{ color: '#64748b', fontWeight: 400, fontSize: 11.5 }}>{acc.role}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
