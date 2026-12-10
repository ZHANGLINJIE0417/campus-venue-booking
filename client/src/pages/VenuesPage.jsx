/**
 * 【模块职责】校园场馆预约门户首页（严格对标学校门户图2：无hero大标题三件套、双列场馆卡片、无emoji）
 * 【对应需求编号】FR02, 第8.1节
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { addDaysDateStr, apiRequest, todayBeijingDate } from '../api.js';
import { getVenueBuilding, getVenueCategoryTag, getVenueCover, getVenueServiceAudience } from '../venueMeta.js';

const QUICK_EQUIPS = ['投影仪', '音响', '话筒', '白板', 'LED屏', '录播'];

function NavSvg({ kind }) {
  if (kind === 'search') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    );
  }
  if (kind === 'my') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <line x1="8" y1="8" x2="16" y2="8" />
        <line x1="8" y1="12" x2="16" y2="12" />
        <line x1="8" y1="16" x2="12" y2="16" />
      </svg>
    );
  }
  if (kind === 'msg') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    );
  }
  if (kind === 'check') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 11 12 14 22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="7" y1="12" x2="17" y2="12" />
      <line x1="10" y1="18" x2="14" y2="18" />
    </svg>
  );
}

export default function VenuesPage({ user, unreadCount, onOpenVenueDetail, onNavigateTab }) {
  const [date, setDate] = useState(addDaysDateStr(todayBeijingDate(), 2));
  const [keyword, setKeyword] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [location, setLocation] = useState('');
  const [equipment, setEquipment] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadVenues = async (overrideFilters = null) => {
    setLoading(true);
    setError('');
    try {
      const f = overrideFilters || { date, keyword, minCapacity, location, equipment };
      const qs = new URLSearchParams({ date: f.date, pageSize: '50' });
      if (f.minCapacity) qs.set('minCapacity', f.minCapacity);
      if (f.location && f.location.trim()) qs.set('location', f.location.trim());
      if (f.equipment && f.equipment.trim()) qs.set('equipment', f.equipment.trim());
      if (f.keyword && f.keyword.trim()) qs.set('keyword', f.keyword.trim());

      const data = await apiRequest(`/api/venues?${qs.toString()}`);
      setVenues(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVenues();
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadVenues();
  };

  const toggleQuickEquip = (eq) => {
    const nextEq = equipment === eq ? '' : eq;
    setEquipment(nextEq);
    loadVenues({ date, keyword, minCapacity, location, equipment: nextEq });
  };

  const isVenueAdmin = user?.roles?.includes('VENUE_ADMIN');

  return (
    <div>
      {/* 对标华师官方图2：校徽 + 搜索框 + 快捷功能一行（无渐变、无大标题副标题三件套） */}
      <section className="portal-banner">
        <div className="portal-banner-mask">
          <div className="portal-search-row">
            <div className="portal-crest-box">
              <img src="/assets/scnu-crest.png" alt="华南师范大学校徽" />
            </div>
            <form onSubmit={handleSearchSubmit} className="portal-search-form">
              <NavSvg kind="search" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索要预约的活动场地、编号或楼栋（如 报告厅 / V101）"
              />
              <button type="submit" className="portal-search-submit" disabled={loading}>
                {loading ? '检索中' : '搜索'}
              </button>
            </form>
          </div>

          <div className="portal-entry-row">
            <button type="button" className="portal-entry-btn" onClick={() => onNavigateTab('my')}>
              <NavSvg kind="my" />
              <span>我的预约</span>
            </button>
            <button type="button" className="portal-entry-btn" onClick={() => onNavigateTab('notifications')}>
              <NavSvg kind="msg" />
              <span>我的消息{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
            </button>
            {isVenueAdmin ? (
              <button type="button" className="portal-entry-btn" onClick={() => onNavigateTab('approvals')}>
                <NavSvg kind="check" />
                <span>审批工作台</span>
              </button>
            ) : (
              <button
                type="button"
                className="portal-entry-btn"
                onClick={() => document.getElementById('booking-guide-section')?.scrollIntoView({ behavior: 'smooth' })}
              >
                <NavSvg kind="check" />
                <span>预约须知</span>
              </button>
            )}
            <button type="button" className="portal-entry-btn" onClick={() => setShowFilters(!showFilters)}>
              <NavSvg kind="filter" />
              <span>{showFilters ? '收起筛选' : '条件筛选'}</span>
            </button>
          </div>
        </div>
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      {/* 高级条件筛选栏 */}
      {showFilters && (
        <div className="card">
          <div className="form-row">
            <div className="field">
              <label>查询日期</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field">
              <label>最小容纳人数</label>
              <input
                type="number"
                min="1"
                placeholder="如 30"
                value={minCapacity}
                onChange={(e) => setMinCapacity(e.target.value)}
              />
            </div>
            <div className="field">
              <label>所在楼栋/位置</label>
              <input
                type="text"
                placeholder="如 学生活动中心 / 文体馆"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div className="field">
              <label>所需设备（逗号分隔）</label>
              <input
                type="text"
                placeholder="如 投影仪,音响"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value)}
              />
            </div>
            <button type="button" className="btn btn-primary" onClick={() => loadVenues()} disabled={loading}>
              应用筛选
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const reset = {
                  date: addDaysDateStr(todayBeijingDate(), 2),
                  keyword: '',
                  minCapacity: '',
                  location: '',
                  equipment: ''
                };
                setDate(reset.date);
                setKeyword('');
                setMinCapacity('');
                setLocation('');
                setEquipment('');
                loadVenues(reset);
              }}
            >
              重置
            </button>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#64748b' }}>常用设备速选：</span>
            {QUICK_EQUIPS.map((eq) => (
              <button
                key={eq}
                type="button"
                className={`date-pill ${equipment === eq ? 'active' : ''}`}
                onClick={() => toggleQuickEquip(eq)}
              >
                {eq}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 双列场馆图文专题列表 */}
      <div className="section-bar">
        <h2 className="section-heading">活动场地预约专题（共 {venues.length} 处）</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#475569' }}>
          <span>日程日期：</span>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              const nd = e.target.value;
              setDate(nd);
              loadVenues({ date: nd, keyword, minCapacity, location, equipment });
            }}
            style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: '4px 8px', fontSize: 12.5 }}
          />
        </div>
      </div>

      {venues.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: '#64748b', padding: 32 }}>
          当前筛选条件下暂无可用场地，请放宽容量或设备条件后重试。
        </div>
      ) : (
        <div className="venue-cards-grid">
          {venues.map((v) => (
            <article
              key={v.id}
              className="venue-card"
              onClick={() => onOpenVenueDetail(v.id, date)}
            >
              <div className="venue-cover">
                <img src={getVenueCover(v)} alt={v.name} loading="lazy" />
                <div className="venue-cover-bar">
                  <span style={{ fontWeight: 700, fontSize: 14.5 }}>{v.name}</span>
                  <span className="venue-code-tag">{v.code} · {getVenueCategoryTag(v)}</span>
                </div>
              </div>

              <div className="venue-card-body">
                <div className="kv-list">
                  <div className="kv-row">
                    <span className="kv-label">服务对象</span>
                    <span className="kv-value">{getVenueServiceAudience(v)}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">所属楼栋</span>
                    <span className="kv-value">{getVenueBuilding(v.location)}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">详细地址</span>
                    <span className="kv-value">{v.location}（核定容量 {v.capacity} 人）</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">开放时段</span>
                    <span className="kv-value" style={{ color: v.openSegmentsToday.length ? '#0f7b53' : '#64748b' }}>
                      {v.openSegmentsToday.length > 0
                        ? v.openSegmentsToday.map((s) => `${s.startTime}-${s.endTime}`).join(' / ')
                        : '当日不开放'}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', marginTop: 2 }}>
                  {v.equipment.map((eq) => (
                    <span key={eq} className="tag">{eq}</span>
                  ))}
                </div>

                <div style={{ marginTop: 'auto', paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #eef2f6' }}>
                  <span style={{ fontSize: 12, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '64%' }}>
                    {v.description || '点击查看当日空闲时段'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenVenueDetail(v.id, date);
                    }}
                  >
                    查看日程与预约
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* 借用流程与使用须知（双列布局） */}
      <section id="booking-guide-section" className="notice-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h3 className="card-title" style={{ margin: 0 }}>校园社团场地借用规则与操作指南</h3>
          <span style={{ fontSize: 12, color: '#64748b' }}>统一北京时间 · 公益免费借用 · 全程留痕</span>
        </div>
        <div className="notice-grid">
          <div className="notice-step">
            <span className="notice-step-num">1. 选择场地与空闲时段</span>
            <div style={{ fontSize: 12.5, color: '#334155' }}>
              点击场馆卡片进入详情子页，选择日期后即可直观查看各整点时段状态；他人预约做脱敏隐藏。
            </div>
          </div>
          <div className="notice-step">
            <span className="notice-step-num">2. 遵守预约时间与额度</span>
            <div style={{ fontSize: 12.5, color: '#334155' }}>
              须提前 24 小时至 14 天提交，单次 1–4 小时且不跨日；每名申请人最多同时持有 3 条未结束预约。
            </div>
          </div>
          <div className="notice-step">
            <span className="notice-step-num">3. 审批期限与自助退改</span>
            <div style={{ fontSize: 12.5, color: '#334155' }}>
              待审批最长保留 24 小时且不晚于开场前 2 小时；已批准记录开场前 2 小时可自助取消释放时段。
            </div>
          </div>
          <div className="notice-step">
            <span className="notice-step-num">4. 到场核验签到</span>
            <div style={{ fontSize: 12.5, color: '#334155' }}>
              活动开始前 15 分钟至开始后 15 分钟内须配合场地管理员完成核验签到，逾期记为未到场。
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
