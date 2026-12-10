/**
 * 【模块职责】主应用外壳、RBAC动态导航栏、未读消息数轮询与页面切换
 * 【对应需求编号】第8.1节, NFR06, NFR07
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { apiRequest, ROLE_LABELS, setUnauthenticatedHandler } from './api.js';
import AdminPage from './pages/AdminPage.jsx';
import ApprovalsPage from './pages/ApprovalsPage.jsx';
import BookingPage from './pages/BookingPage.jsx';
import CheckinStatsPage from './pages/CheckinStatsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MyReservationsPage from './pages/MyReservationsPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import VenueManagePage from './pages/VenueManagePage.jsx';
import VenuesPage from './pages/VenuesPage.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('venues');
  const [bookingDraft, setBookingDraft] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshMe = async () => {
    try {
      const data = await apiRequest('/api/auth/me', { skipAuthRedirect: true });
      setUser(data.user);
      const nData = await apiRequest('/api/notifications?unreadOnly=1&pageSize=1', { skipAuthRedirect: true });
      setUnreadCount(nData.unreadCount || 0);
    } catch {
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  };

  useEffect(() => {
    setUnauthenticatedHandler(() => {
      setUser(null);
    });
    refreshMe();
  }, []);

  const handleLoginSuccess = async (loggedUser) => {
    setUser(loggedUser);
    setActiveTab(
      loggedUser.roles.includes('SYS_ADMIN') && !loggedUser.roles.includes('APPLICANT') && !loggedUser.roles.includes('VENUE_ADMIN')
        ? 'admin'
        : 'venues'
    );
    try {
      const nData = await apiRequest('/api/notifications?unreadOnly=1&pageSize=1', { skipAuthRedirect: true });
      setUnreadCount(nData.unreadCount || 0);
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', body: {}, skipAuthRedirect: true });
    } catch {
      // ignore
    }
    setUser(null);
    setUnreadCount(0);
  };

  if (checkingAuth) {
    return <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>正在加载系统...</div>;
  }

  if (!user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const isApplicantOrAdmin = user.roles.includes('APPLICANT') || user.roles.includes('VENUE_ADMIN') || user.roles.includes('SYS_ADMIN');
  const isVenueAdmin = user.roles.includes('VENUE_ADMIN');
  const isSysAdmin = user.roles.includes('SYS_ADMIN');

  const navItems = [
    { id: 'venues', label: '场地查询', show: isApplicantOrAdmin },
    { id: 'booking', label: '预约申请', show: isApplicantOrAdmin },
    { id: 'my', label: '我的预约', show: isApplicantOrAdmin },
    { id: 'approvals', label: '审批工作台', show: isVenueAdmin },
    { id: 'venue-manage', label: '场地维护', show: isVenueAdmin || isSysAdmin },
    { id: 'checkin-stats', label: '签到与统计', show: isVenueAdmin },
    { id: 'notifications', label: '站内通知', badge: unreadCount, show: true },
    { id: 'admin', label: '系统管理', show: isSysAdmin }
  ].filter((item) => item.show);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">场</span>
          <span>校园社团场地预约系统</span>
        </div>

        <nav className="nav-links" aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <span>{item.label}</span>
              {item.badge > 0 && <span className="nav-pill">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="user-bar">
          <span>
            {user.name}（{user.roles.map((r) => ROLE_LABELS[r] || r).join(' / ')}）
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
            退出
          </button>
        </div>
      </header>

      <main className="main-container">
        {activeTab === 'venues' && (
          <VenuesPage
            onStartBooking={(draft) => {
              setBookingDraft(draft);
              setActiveTab('booking');
            }}
          />
        )}
        {activeTab === 'booking' && (
          <BookingPage
            draft={bookingDraft}
            onSubmitted={() => setActiveTab('my')}
          />
        )}
        {activeTab === 'my' && <MyReservationsPage />}
        {activeTab === 'approvals' && isVenueAdmin && <ApprovalsPage user={user} />}
        {activeTab === 'venue-manage' && (isVenueAdmin || isSysAdmin) && <VenueManagePage user={user} />}
        {activeTab === 'checkin-stats' && isVenueAdmin && <CheckinStatsPage />}
        {activeTab === 'notifications' && <NotificationsPage onUnreadChange={setUnreadCount} />}
        {activeTab === 'admin' && isSysAdmin && <AdminPage />}
      </main>
    </div>
  );
}
