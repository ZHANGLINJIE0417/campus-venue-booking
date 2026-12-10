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
              华南师范大学校园活动场地预约平台
            </h1>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#475569' }}>
              统一办理大学城校区社团活动室、会议室、报告厅及排练厅的在线预约与日程查询。
            </p>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ borderLeft: '3px solid #1b4f9c', paddingLeft: 8, fontSize: 14, fontWeight: 700, color: '#163a70' }}>
                通知公告
              </span>
              <span style={{ fontSize: 11.5, color: '#64748b' }}>大学城校区</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 12.5, color: '#334155' }}>
              <div style={{ background: '#ffffff', border: '1px solid #dce3ec', borderRadius: 6, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span className="badge badge-blue" style={{ fontSize: 11, padding: '1px 6px' }}>置顶</span>
                    <strong style={{ color: '#163a70', fontSize: 12.5 }}>关于本学期社团活动场地开放预约安排的通知</strong>
                  </div>
                  <span style={{ fontSize: 11.5, color: '#94a3b8', whiteSpace: 'nowrap' }}>12-08</span>
                </div>
                <div style={{ color: '#475569', lineHeight: 1.55 }}>
                  大学城校区学生活动中心、文体馆等公共活动场地每日 08:00–22:00 面向校内注册社团免费开放，请至少提前 24 小时提交预约申请，单次 1–4 小时。
                </div>
              </div>

              <div style={{ background: '#ffffff', border: '1px solid #dce3ec', borderRadius: 6, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span className="badge badge-teal" style={{ fontSize: 11, padding: '1px 6px' }}>通知</span>
                    <strong style={{ color: '#1e293b', fontSize: 12.5 }}>关于规范活动到场核验签到与自助取消的通知</strong>
                  </div>
                  <span style={{ fontSize: 11.5, color: '#94a3b8', whiteSpace: 'nowrap' }}>12-06</span>
                </div>
                <div style={{ color: '#475569', lineHeight: 1.55 }}>
                  已批准预约须于活动开始前 15 分钟至开始后 15 分钟内配合值班管理员完成核验签到；行程变动请至少提前 2 小时在线取消，及时释放时段。
                </div>
              </div>

              <div style={{ background: '#ffffff', border: '1px solid #dce3ec', borderRadius: 6, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span className="badge badge-amber" style={{ fontSize: 11, padding: '1px 6px' }}>维护</span>
                    <strong style={{ color: '#1e293b', fontSize: 12.5 }}>部分场馆多媒体设备例行巡检提示</strong>
                  </div>
                  <span style={{ fontSize: 11.5, color: '#94a3b8', whiteSpace: 'nowrap' }}>12-03</span>
                </div>
                <div style={{ color: '#475569', lineHeight: 1.55 }}>
                  近期将分批对各楼栋投影仪、音响及灯光设备进行巡检维护，涉及临时停用时段将在对应场馆日程页标示，请各社团提前查阅。
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 16, fontSize: 12, color: '#64748b' }}>
            华南师范大学大学城校区 · 社团活动场地服务中心
          </div>
        </div>

        <div style={{ padding: '26px', background: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#0f172a' }}>统一账号登录</h2>
          <p style={{ margin: '0 0 16px', fontSize: 12.5, color: '#64748b' }}>请输入校园场地预约账号与密码</p>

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
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>快捷体验账号（默认密码 Demo@123456）</span>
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
