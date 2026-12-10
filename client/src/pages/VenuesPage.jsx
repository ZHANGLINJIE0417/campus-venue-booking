/**
 * 【模块职责】场地多条件筛选列表、详情与按日时间表展示（对他人隐藏敏感活动详情）
 * 【对应需求编号】FR02, 第8.1节
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useState } from 'react';
import { addDaysDateStr, apiRequest, todayBeijingDate } from '../api.js';

const HOURS_SLOTS = [];
for (let m = 480; m < 1320; m += 60) {
  HOURS_SLOTS.push(m);
}

function minuteLabel(m) {
  const h = String(Math.floor(m / 60)).padStart(2, '0');
  const min = String(m % 60).padStart(2, '0');
  return `${h}:${min}`;
}

export default function VenuesPage({ onStartBooking }) {
  const [date, setDate] = useState(addDaysDateStr(todayBeijingDate(), 2));
  const [minCapacity, setMinCapacity] = useState('');
  const [location, setLocation] = useState('');
  const [equipment, setEquipment] = useState('');
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedVenueId, setSelectedVenueId] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);

  const loadVenues = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ date, pageSize: '50' });
      if (minCapacity) qs.set('minCapacity', minCapacity);
      if (location.trim()) qs.set('location', location.trim());
      if (equipment.trim()) qs.set('equipment', equipment.trim());
      const data = await apiRequest(`/api/venues?${qs.toString()}`);
      setVenues(data.items || []);
      if (data.items && data.items.length > 0) {
        const keep = data.items.some((v) => v.id === selectedVenueId) ? selectedVenueId : data.items[0].id;
        setSelectedVenueId(keep);
      } else {
        setSelectedVenueId(null);
        setSchedule(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVenues();
  }, []);

  useEffect(() => {
    if (!selectedVenueId || !date) return;
    let active = true;
    setScheduleLoading(true);
    apiRequest(`/api/venues/${selectedVenueId}/schedule?date=${date}`)
      .then((data) => {
        if (active) setSchedule(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setScheduleLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedVenueId, date]);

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
    return { kind: 'open', label: '空闲' };
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">场地列表与按日时间表</h2>
          <p className="page-sub">按日期、容量、位置与设备筛选场地；为保护社团隐私，他人预约仅展示占用状态</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="form-row">
          <div className="field">
            <label>查看日期</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field">
            <label>最小容量（人）</label>
            <input
              type="number"
              min="1"
              placeholder="如 30"
              value={minCapacity}
              onChange={(e) => setMinCapacity(e.target.value)}
            />
          </div>
          <div className="field">
            <label>位置关键词</label>
            <input
              type="text"
              placeholder="如 学生活动中心"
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
          <button type="button" className="btn btn-primary" onClick={loadVenues} disabled={loading}>
            {loading ? '查询中...' : '筛选查询'}
          </button>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3 className="card-title">可用场地（共 {venues.length} 个）</h3>
          {venues.length === 0 ? (
            <div style={{ color: '#64748b', padding: '12px 0' }}>暂无符合筛选条件的场地</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {venues.map((v) => (
                <div
                  key={v.id}
                  onClick={() => setSelectedVenueId(v.id)}
                  style={{
                    border: v.id === selectedVenueId ? '2px solid #1d4ed8' : '1px solid #e2e8f0',
                    background: v.id === selectedVenueId ? '#eff6ff' : '#fff',
                    borderRadius: 8,
                    padding: '10px 12px',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong>[{v.code}] {v.name}</strong>
                    <span className="badge badge-blue">容量 {v.capacity} 人</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#475569', marginTop: 4 }}>
                    位置：{v.location}
                  </div>
                  <div style={{ marginTop: 6 }}>
                    {v.equipment.map((eq) => (
                      <span key={eq} className="tag">{eq}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                    当日开放：{v.openSegmentsToday.length > 0 ? v.openSegmentsToday.map((s) => `${s.startTime}-${s.endTime}`).join('，') : '当日不开放'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 className="card-title" style={{ margin: 0 }}>
              {schedule ? `${schedule.venue.name}（${date}）时间表` : '场地详情与时间表'}
            </h3>
            {schedule && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onStartBooking({ venueId: schedule.venue.id, date })}
              >
                预约此场地
              </button>
            )}
          </div>
          {scheduleLoading && <div style={{ color: '#64748b' }}>正在加载时间表...</div>}
          {schedule && !scheduleLoading && (
            <>
              <div style={{ fontSize: 13, color: '#475569', marginBottom: 10 }}>
                <div><strong>编号：</strong>{schedule.venue.code} · <strong>位置：</strong>{schedule.venue.location} · <strong>容量：</strong>{schedule.venue.capacity} 人</div>
                <div><strong>简介：</strong>{schedule.venue.description || '无'}</div>
                <div>
                  <strong>开放时段：</strong>
                  {schedule.openSegments.length > 0
                    ? schedule.openSegments.map((s) => `${s.startTime}~${s.endTime}`).join(' / ')
                    : '当日未开放'}
                </div>
              </div>

              <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>08:00 ~ 22:00 小时视图（点击空闲时段直接填写预约）</div>
              <div className="timeline-grid">
                {HOURS_SLOTS.map((m) => {
                  const st = getSlotStatus(m);
                  const cls = st.kind === 'open'
                    ? 'slot-open'
                    : st.kind === 'occupied'
                      ? 'slot-occupied'
                      : st.kind === 'closure'
                        ? 'slot-closure'
                        : 'slot-closed';
                  return (
                    <div
                      key={m}
                      className={`slot-cell ${cls}`}
                      title={`${minuteLabel(m)}-${minuteLabel(m + 60)} ${st.label}`}
                      onClick={() => {
                        if (st.kind === 'open') {
                          onStartBooking({
                            venueId: schedule.venue.id,
                            date,
                            startHm: minuteLabel(m),
                            endHm: minuteLabel(Math.min(m + 120, 1320))
                          });
                        }
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>{minuteLabel(m)}</div>
                      <div>{st.label}</div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: 14 }}>
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>当日占用 / 停用精确区间</div>
                {schedule.occupancies.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#059669' }}>当日全天尚无占用或停用记录</div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>时段</th>
                          <th>状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {schedule.occupancies.map((o, idx) => (
                          <tr key={idx}>
                            <td>{o.startTime.slice(11, 16)} ~ {o.endTime.slice(11, 16)}</td>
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
