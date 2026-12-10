/**
 * 【模块职责】场地详情与按日时段选择子页面（L2层级：带返回栏、实景展示、结构化属性表及自适应时段网格）
 * 【对应需求编号】FR02, 第8.1节, NFR06
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { addDaysDateStr, apiRequest, formatEndHm, todayBeijingDate } from '../api.js';
import { getVenueBuilding, getVenueCategoryTag, getVenueCover, getVenueServiceAudience } from '../venueMeta.js';

function minuteLabel(m) {
  const h = String(Math.floor(m / 60)).padStart(2, '0');
  const min = String(m % 60).padStart(2, '0');
  return `${h}:${min}`;
}

export default function VenueDetailPage({ venueId, initialDate, onBack, onSelectSlot }) {
  const [date, setDate] = useState(initialDate || addDaysDateStr(todayBeijingDate(), 2));
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!venueId || !date) return;
    let active = true;
    setLoading(true);
    setError('');
    apiRequest(`/api/venues/${venueId}/schedule?date=${date}`)
      .then((data) => {
        if (active) setSchedule(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [venueId, date]);

  const baseToday = todayBeijingDate();
  const quickDates = [1, 2, 3, 4, 5, 6, 7].map((offset) => {
    const d = addDaysDateStr(baseToday, offset);
    return { date: d, label: `${d.slice(5)}` };
  });

  const getSlotStatus = (hourStart) => {
    if (!schedule) return { kind: 'closed', label: '未开放' };
    const hourEnd = hourStart + 60;
    const inOpen = schedule.openSegments.some((s) => s.startMinute <= hourStart && s.endMinute >= hourEnd);
    if (!inOpen) return { kind: 'closed', label: '未开放' };
    const occ = schedule.occupancies.find((o) => o.startMinute < hourEnd && hourStart < o.endMinute);
    if (occ) {
      if (occ.occupancyType === 'CLOSURE') return { kind: 'closure', label: '已停用' };
      return { kind: 'occupied', label: occ.clubName ? `已占(${occ.clubName})` : '已占用' };
    }
    return { kind: 'open', label: '可预约' };
  };

  const v = schedule?.venue;

  const minSegHour = schedule?.openSegments?.length
    ? Math.min(...schedule.openSegments.map((s) => Math.floor(s.startMinute / 60) * 60))
    : 480;
  const maxSegHour = schedule?.openSegments?.length
    ? Math.max(...schedule.openSegments.map((s) => Math.ceil(s.endMinute / 60) * 60))
    : 1320;
  const rangeStart = Math.min(480, minSegHour);
  const rangeEnd = Math.max(1320, maxSegHour);
  const hourSlots = [];
  for (let m = rangeStart; m < rangeEnd; m += 60) {
    hourSlots.push(m);
  }

  const canUseRange = (sMin, eMin) => {
    if (!schedule) return false;
    const inOpen = schedule.openSegments.some((s) => s.startMinute <= sMin && s.endMinute >= eMin);
    if (!inOpen) return false;
    return !schedule.occupancies.some((o) => o.startMinute < eMin && sMin < o.endMinute);
  };

  const pickEndMinute = (startMin) => (
    canUseRange(startMin, startMin + 120) ? startMin + 120 : startMin + 60
  );

  const firstOpenSlot = v ? hourSlots.find((m) => getSlotStatus(m).kind === 'open') : undefined;
  const defaultDraft = v && firstOpenSlot !== undefined
    ? {
        venueId: v.id,
        date,
        startHm: minuteLabel(firstOpenSlot),
        endHm: minuteLabel(pickEndMinute(firstOpenSlot))
      }
    : { venueId: v?.id, date, startHm: '10:00', endHm: '12:00' };

  return (
    <div>
      {/* 子页面导航返回栏 */}
      <div className="subpage-bar">
        <button type="button" className="back-btn" onClick={onBack}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          返回场地首页
        </button>
        <div className="breadcrumb">
          场地预约首页 / {v ? `[${v.code}] ${v.name}` : '场地详情'}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && !schedule && <div className="card">正在加载场地详情与日程...</div>}

      {v && (
        <>
          {/* 对标图3：左图右信息表 */}
          <div className="detail-hero-card">
            <div className="detail-cover-wrap">
              <img src={getVenueCover(v)} alt={v.name} />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <h2 style={{ margin: 0, fontSize: 19, color: '#163a70' }}>
                  [{v.code}] {v.name}
                </h2>
                <span className="badge badge-blue">{getVenueCategoryTag(v)}</span>
              </div>

              <div className="kv-list" style={{ fontSize: 13, gap: 6, marginBottom: 14 }}>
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
                  <span className="kv-value">{v.location}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">容纳人数</span>
                  <span className="kv-value">最多 {v.capacity} 人</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">配备设施</span>
                  <span className="kv-value">{v.equipment.length ? v.equipment.join('、') : '标准基础桌椅'}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">当日开放</span>
                  <span className="kv-value" style={{ color: schedule.openSegments.length ? '#0f7b53' : '#64748b' }}>
                    {schedule.openSegments.length > 0
                      ? schedule.openSegments.map((s) => `${s.startTime}~${s.endTime}`).join(' / ')
                      : '当日未开放'}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">场地说明</span>
                  <span className="kv-value">{v.description || '校内社团公共活动空间'}</span>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '9px 16px' }}
                onClick={() => onSelectSlot(defaultDraft)}
              >
                进入填写预约申请
              </button>
            </div>
          </div>

          {/* 日期切换与自适应时段选择网格 */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <div>
                <h3 className="card-title" style={{ margin: 0 }}>按日空闲时段查询（{date}）</h3>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                  点击任意绿色「可预约」时段将进入预约申请子页（起止时间可在子页内按 30 分钟自由微调）
                </div>
              </div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: '5px 9px', fontSize: 13 }}
              />
            </div>

            <div className="date-pills" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>未来 7 天：</span>
              {quickDates.map((qd) => (
                <button
                  key={qd.date}
                  type="button"
                  className={`date-pill ${date === qd.date ? 'active' : ''}`}
                  onClick={() => setDate(qd.date)}
                >
                  {qd.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div style={{ padding: '16px 0', color: '#64748b' }}>正在刷新当日时段状态...</div>
            ) : (
              <div className="slot-grid">
                {hourSlots.map((m) => {
                  const st = getSlotStatus(m);
                  const cls = st.kind === 'open'
                    ? 'slot-open'
                    : st.kind === 'occupied'
                      ? 'slot-occupied'
                      : st.kind === 'closure'
                        ? 'slot-closure'
                        : 'slot-closed';
                  const rangeLabel = `${minuteLabel(m)}-${minuteLabel(m + 60)}`;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={st.kind !== 'open'}
                      className={`slot-tile ${cls}`}
                      onClick={() => {
                        if (st.kind === 'open') {
                          onSelectSlot({
                            venueId: v.id,
                            date,
                            startHm: minuteLabel(m),
                            endHm: minuteLabel(pickEndMinute(m))
                          });
                        }
                      }}
                    >
                      <span className="slot-tile-time">{rangeLabel}</span>
                      <span className="slot-tile-status">{st.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 当日占用与使用须知双栏 */}
          <div className="grid-2">
            <div className="card">
              <h3 className="card-title">当日占用 / 停用精确区间</h3>
              {schedule.occupancies.length === 0 ? (
                <div style={{ fontSize: 13, color: '#0f7b53' }}>当日全天暂未有其他预约或停用记录，全部开放时段均可申请。</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>时间区间（北京时间）</th>
                        <th>占用状态</th>
                      </tr>
                    </thead>
                    <tbody>
                      {schedule.occupancies.map((o, idx) => (
                        <tr key={idx}>
                          <td>{o.startTime.slice(11, 16)} ~ {formatEndHm(o.startTime, o.endTime)}</td>
                          <td>
                            {o.occupancyType === 'CLOSURE'
                              ? <span className="badge badge-red">停用维护{o.reason ? `：${o.reason}` : ''}</span>
                              : <span className="badge badge-amber">已占用{o.clubName ? `（${o.clubName} - ${o.title}）` : ''}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <h3 className="card-title">本场地借用须知</h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: '#475569', fontSize: 13, lineHeight: 1.7 }}>
                <li>本场地对校内社团免费开放借用，严禁用于商业盈利活动。</li>
                <li>提交预约须提前 24 小时至 14 天，单次时长 1 至 4 小时，且不可跨日预约。</li>
                <li>开始与结束时间按 30 分钟粒度对齐，允许首尾无缝相接。</li>
                <li>为保护其他社团隐私，时间表仅展示是否已被占用，不公开无关申请细节。</li>
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
