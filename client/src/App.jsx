/**
 * 【模块职责】主应用外壳、华师校园海蓝顶栏/手机底栏及三级子页面视图栈（首页 -> 场地详情 -> 预约申请）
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
import ProfilePage from './pages/ProfilePage.jsx';
import VenueDetailPage from './pages/VenueDetailPage.jsx';
import VenueManagePage from './pages/VenueManagePage.jsx';
import VenuesPage from './pages/VenuesPage.jsx';

function MobileIcon({ id }) {
  if (id === 'venues') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    );
  }
  if (id === 'my') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <line x1="8" y1="8" x2="16" y2="8" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    );
  }
  if (id === 'notifications') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M20 21a8 8 0 0 0-16 0" />
    </svg>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('venues');
  // 三级视图栈：homeSubView = 'list' | 'detail' | 'book'
  const [homeSubView, setHomeSubView] = useState('list');
  const [selectedVenue, setSelectedVenue] = useState({ venueId: null, date: '' });
  const [bookingDraft, setBookingDraft] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = async () => {
    try {
      const nData = await apiRequest('/api/notifications?unreadOnly=1&pageSize=1', { skipAuthRedirect: true });
      setUnreadCount(nData.unreadCount || 0);
    } catch {
      // ignore
    }
  };

  const refreshMe = async () => {
    try {
      const data = await apiRequest('/api/auth/me', { skipAuthRedirect: true });
      setUser(data.user);
      await refreshUnread();
      return data.user;
    } catch {
      setUser(null);
      return null;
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
    setHomeSubView('list');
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
    setHomeSubView('list');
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
    { id: 'venues', label: '场地预约', show: isApplicantOrAdmin },
    { id: 'my', label: '我的预约', show: isApplicantOrAdmin },
    { id: 'approvals', label: '审批工作台', show: isVenueAdmin },
    { id: 'venue-manage', label: '场地维护', show: isVenueAdmin || isSysAdmin },
    { id: 'checkin-stats', label: '签到与统计', show: isVenueAdmin },
    { id: 'notifications', label: '站内通知', badge: unreadCount, show: true },
    { id: 'admin', label: '系统管理', show: isSysAdmin }
  ].filter((item) => item.show);

  const mobileTabFour = { id: 'profile', label: '我的' };

  const switchTopTab = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'venues') {
      setHomeSubView('list');
    }
    refreshUnread();
  };

  const openGuide = () => {
    switchTopTab('venues');
    setTimeout(() => {
      document.getElementById('booking-guide-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const adminMobileTabs = navItems.filter((item) =>
    ['approvals', 'venue-manage', 'checkin-stats', 'admin'].includes(item.id)
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand" onClick={() => switchTopTab('venues')}>
          <span className="brand-crest-wrap">
            <img src="/assets/scnu-crest.png" alt="SCNU" className="brand-crest" />
          </span>
          <span>华南师范大学场地预约平台</span>
        </div>

        <nav className="nav-links" aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => switchTopTab(item.id)}
            >
              <span>{item.label}</span>
              {item.badge > 0 && <span className="nav-pill">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="user-bar">
          <span
            className="user-name-text"
            style={{ cursor: 'pointer' }}
            title="点击查看个人中心"
            onClick={() => switchTopTab('profile')}
          >
            {user.name}（{user.roles.map((r) => ROLE_LABELS[r] || r).join(' / ')}）
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
            退出
          </button>
        </div>
      </header>

      <main className="main-container">
        {adminMobileTabs.length > 0 && (
          <div className="mobile-admin-bar" aria-label="管理快捷栏">
            {adminMobileTabs.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`date-pill ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => switchTopTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'venues' && homeSubView === 'list' && (
          <VenuesPage
            user={user}
            unreadCount={unreadCount}
            onNavigateTab={switchTopTab}
            onOpenVenueDetail={(venueId, date) => {
              setSelectedVenue({ venueId, date });
              setHomeSubView('detail');
              window.scrollTo?.({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeTab === 'venues' && homeSubView === 'detail' && (
          <VenueDetailPage
            venueId={selectedVenue.venueId}
            initialDate={selectedVenue.date}
            onBack={() => setHomeSubView('list')}
            onSelectSlot={(draft) => {
              setBookingDraft(draft);
              setHomeSubView('book');
              window.scrollTo?.({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeTab === 'venues' && homeSubView === 'book' && (
          <BookingPage
            draft={bookingDraft}
            onBackToDetail={(vid, d) => {
              setSelectedVenue({ venueId: vid || selectedVenue.venueId, date: d || selectedVenue.date });
              setHomeSubView('detail');
              window.scrollTo?.({ top: 0, behavior: 'smooth' });
            }}
            onSubmitted={() => {
              refreshUnread();
              setHomeSubView('list');
              setActiveTab('my');
            }}
            onDataChanged={refreshUnread}
          />
        )}

        {activeTab === 'my' && <MyReservationsPage onDataChanged={refreshUnread} />}
        {activeTab === 'approvals' && isVenueAdmin && <ApprovalsPage user={user} onDataChanged={refreshUnread} />}
        {activeTab === 'venue-manage' && (isVenueAdmin || isSysAdmin) && <VenueManagePage user={user} onRefreshUser={refreshMe} />}
        {activeTab === 'checkin-stats' && isVenueAdmin && <CheckinStatsPage />}
        {activeTab === 'notifications' && <NotificationsPage onUnreadChange={setUnreadCount} />}
        {activeTab === 'profile' && (
          <ProfilePage
            user={user}
            unreadCount={unreadCount}
            onNavigateTab={switchTopTab}
            onOpenGuide={openGuide}
            onLogout={handleLogout}
          />
        )}
        {activeTab === 'admin' && isSysAdmin && <AdminPage onRefreshUser={refreshMe} />}
      </main>

      {/* 手机端底部固定导航栏 */}
      <nav className="mobile-bottom-nav" aria-label="移动端导航">
        <button
          type="button"
          className={`mobile-tab-btn ${activeTab === 'venues' && homeSubView === 'list' ? 'active' : ''}`}
          onClick={() => switchTopTab('venues')}
        >
          <MobileIcon id="venues" />
          <span>首页</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${activeTab === 'my' ? 'active' : ''}`}
          onClick={() => switchTopTab('my')}
        >
          <MobileIcon id="my" />
          <span>预约</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${activeTab === 'notifications' ? 'active' : ''}`}
          onClick={() => switchTopTab('notifications')}
        >
          <MobileIcon id="notifications" />
          <span>消息</span>
          {unreadCount > 0 && <span className="mobile-badge">{unreadCount}</span>}
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${activeTab === mobileTabFour.id ? 'active' : ''}`}
          onClick={() => switchTopTab(mobileTabFour.id)}
        >
          <MobileIcon id="admin" />
          <span>{mobileTabFour.label}</span>
        </button>
      </nav>
    </div>
  );
}
