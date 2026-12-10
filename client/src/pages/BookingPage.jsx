/**
 * 【模块职责】预约申请填写子页面（L3层级：带返回场地详情栏、当前场地横条、字段级报错及FR12冲突推荐重填）
 * 【对应需求编号】FR03, FR12, UC01, BR01-BR05, 第8.1/8.3节
 * 【负责成员】赖志鹏
 */
import React, { useEffect, useMemo, useState } from 'react';
import { addDaysDateStr, apiRequest, formatEndHm, formatIsoLocal, todayBeijingDate } from '../api.js';
import { getVenueCover } from '../venueMeta.js';

const STANDARD_EQUIPS = ['投影仪', '音响', '话筒', '白板', 'LED屏', '录播', '视频会议', '镜墙', '计时器'];

function buildHalfHourOptions() {
  const opts = [];
  for (let m = 0; m <= 1440; m += 30) {
    const h = String(Math.floor(m / 60)).padStart(2, '0');
    const min = String(m % 60).padStart(2, '0');
    opts.push(`${h}:${min}`);
  }
  return opts;
}
const TIME_OPTS = buildHalfHourOptions();

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function BookingPage({ draft, onBackToDetail, onSubmitted, onDataChanged }) {
  const [venues, setVenues] = useState([]);
  const [venueId, setVenueId] = useState(draft?.venueId ? String(draft.venueId) : '');
  const [date, setDate] = useState(draft?.date || addDaysDateStr(todayBeijingDate(), 2));
  const [startHm, setStartHm] = useState(draft?.startHm || '10:00');
  const [endHm, setEndHm] = useState(draft?.endHm || '12:00');
  const [title, setTitle] = useState('');
  const [clubName, setClubName] = useState('');
  const [attendeeCount, setAttendeeCount] = useState('20');
  const [requiredEquipment, setRequiredEquipment] = useState([]);
  const [description, setDescription] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [successRes, setSuccessRes] = useState(null);

  useEffect(() => {
    apiRequest('/api/venues?pageSize=100').then((data) => {
      const items = data.items || [];
      setVenues(items);
      if (!venueId && items.length > 0) {
        setVenueId(String(items[0].id));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (draft?.venueId) setVenueId(String(draft.venueId));
    if (draft?.date) setDate(draft.date);
    if (draft?.startHm) setStartHm(draft.startHm);
    if (draft?.endHm) setEndHm(draft.endHm);
  }, [draft]);

  const selectedVenue = useMemo(
    () => venues.find((v) => String(v.id) === String(venueId)) || null,
    [venues, venueId]
  );

  const toggleEquip = (eq) => {
    setRequiredEquipment((prev) =>
      prev.includes(eq) ? prev.filter((item) => item !== eq) : [...prev, eq]
    );
    setIdempotencyKey(makeIdempotencyKey());
  };

  const resetKey = () => setIdempotencyKey(makeIdempotencyKey());

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setFieldError('');
    setRecommendations([]);
    setSuccessRes(null);

    if (!venueId) {
      setFieldError('venueId');
      setErrorMsg('请选择申请场地');
      return;
    }
    if (!title.trim()) {
      setFieldError('title');
      setErrorMsg('请填写活动主题');
      return;
    }
    if (!clubName.trim()) {
      setFieldError('clubName');
      setErrorMsg('请填写社团名称');
      return;
    }

    const startTime = `${date}T${startHm}:00+08:00`;
    const endTime = endHm === '24:00'
      ? `${addDaysDateStr(date, 1)}T00:00:00+08:00`
      : `${date}T${endHm}:00+08:00`;

    setSubmitting(true);
    try {
      const res = await apiRequest('/api/reservations', {
        method: 'POST',
        body: {
          venueId: Number(venueId),
          title: title.trim(),
          clubName: clubName.trim(),
          description: description.trim(),
          attendeeCount: Number(attendeeCount),
          requiredEquipment,
          startTime,
          endTime,
          idempotencyKey
        }
      });
      setSuccessRes(res.reservation);
      setIdempotencyKey(makeIdempotencyKey());
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err.message || '提交失败');
      if (err.details?.field) {
        setFieldError(err.details.field);
      }
      if (err.details?.recommendations) {
        setRecommendations(err.details.recommendations);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const applyRecommendation = (rec) => {
    setVenueId(String(rec.venueId));
    setDate(rec.startTime.slice(0, 10));
    setStartHm(rec.startTime.slice(11, 16));
    const endPart = rec.endTime.slice(11, 16);
    setEndHm(endPart === '00:00' ? '24:00' : endPart);
    setRecommendations([]);
    setErrorMsg('');
    setFieldError('');
    setIdempotencyKey(makeIdempotencyKey());
  };

  return (
    <div>
      {/* L3 子页面返回栏 */}
      <div className="subpage-bar">
        <button type="button" className="back-btn" onClick={() => onBackToDetail(Number(venueId), date)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          返回场地详情
        </button>
        <div className="breadcrumb">
          场地首页 / {selectedVenue ? `[${selectedVenue.code}] ${selectedVenue.name}` : '场地详情'} / 填写预约申请
        </div>
      </div>

      {selectedVenue && (
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '12px 16px' }}>
          <img
            src={getVenueCover(selectedVenue)}
            alt={selectedVenue.name}
            style={{ width: 96, height: 54, objectFit: 'cover', borderRadius: 6, border: '1px solid #dce3ec', flexShrink: 0 }}
          />
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#163a70' }}>
              [{selectedVenue.code}] {selectedVenue.name}
            </div>
            <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
              位置：{selectedVenue.location} · 核定容量：{selectedVenue.capacity} 人 · 当前选择：{date} {startHm}~{endHm}
            </div>
          </div>
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3 className="card-title">预约信息填写</h3>
          {errorMsg && <div className="alert alert-error">{errorMsg}</div>}
          {successRes && (
            <div className="alert alert-success">
              <strong>提交成功！</strong> 预约编号：<code>{successRes.reservationNo}</code>，审批截止时间：{formatIsoLocal(successRes.approvalDeadline)}。
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onSubmitted}>
                  前往「我的预约」查看
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className={`field ${fieldError === 'venueId' ? 'has-error' : ''}`}>
              <label>申请场地 *</label>
              <select
                value={venueId}
                onChange={(e) => {
                  setVenueId(e.target.value);
                  setRequiredEquipment([]);
                  resetKey();
                }}
              >
                <option value="">请选择场地</option>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    [{v.code}] {v.name}（容量 {v.capacity} 人）
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-2">
              <div className={`field ${fieldError === 'clubName' ? 'has-error' : ''}`}>
                <label>社团名称 *</label>
                <input
                  type="text"
                  value={clubName}
                  maxLength={50}
                  placeholder="例如 计算机协会"
                  onChange={(e) => { setClubName(e.target.value); resetKey(); }}
                />
              </div>
              <div className={`field ${fieldError === 'attendeeCount' ? 'has-error' : ''}`}>
                <label>预计参与人数 *</label>
                <input
                  type="number"
                  min="1"
                  value={attendeeCount}
                  onChange={(e) => { setAttendeeCount(e.target.value); resetKey(); }}
                />
              </div>
            </div>

            <div className={`field ${fieldError === 'title' ? 'has-error' : ''}`}>
              <label>活动主题 *</label>
              <input
                type="text"
                value={title}
                maxLength={80}
                placeholder="例如 春季新生见面会暨技术分享"
                onChange={(e) => { setTitle(e.target.value); resetKey(); }}
              />
            </div>

            <div className={`field ${fieldError === 'startTime' ? 'has-error' : ''}`}>
              <label>活动日期 *</label>
              <input type="date" value={date} onChange={(e) => { setDate(e.target.value); resetKey(); }} />
            </div>

            <div className="grid-2">
              <div className={`field ${fieldError === 'startTime' ? 'has-error' : ''}`}>
                <label>开始时间 *</label>
                <select value={startHm} onChange={(e) => { setStartHm(e.target.value); resetKey(); }}>
                  {TIME_OPTS.slice(0, -1).map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className={`field ${fieldError === 'endTime' ? 'has-error' : ''}`}>
                <label>结束时间 *</label>
                <select value={endHm} onChange={(e) => { setEndHm(e.target.value); resetKey(); }}>
                  {TIME_OPTS.slice(1).map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            {selectedVenue && (
              <div className={`field ${fieldError === 'requiredEquipment' ? 'has-error' : ''}`}>
                <label>设备需求（该场地配备：{selectedVenue.equipment.join('、') || '无'}）</label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 4 }}>
                  {[...new Set([...STANDARD_EQUIPS, ...(selectedVenue.equipment || [])])].map((eq) => (
                    <label key={eq} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 400, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={requiredEquipment.includes(eq)}
                        onChange={() => toggleEquip(eq)}
                      />
                      {eq}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="field">
              <label>活动说明（选填）</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => { setDescription(e.target.value); resetKey(); }}
                placeholder="简要描述活动流程或物资需求"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>提交后将进入场地管理员审批队列</span>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? '正在校验并提交...' : '提交预约申请'}
              </button>
            </div>
          </form>
        </div>

        <div>
          <div className="card">
            <h3 className="card-title">预约规则须知</h3>
            <ul style={{ margin: 0, paddingLeft: 18, color: '#334155', fontSize: 13, lineHeight: 1.7 }}>
              <li>时间对齐：起止时间须按 30 分钟对齐，允许首尾相接（如 10:00–12:00 与 12:00–13:00）。</li>
              <li>预约窗口：距当前至少提前 24 小时、最多 14 天；单次 1 至 4 小时且不跨日。</li>
              <li>额度限制：每名申请人同时最多持有 3 条未结束预约（待审批/已批准/已签到合计）。</li>
              <li>审批期限：最长保留 24 小时且不晚于开场前 2 小时，到期未批自动失效释放时段。</li>
            </ul>
          </div>

          {recommendations.length > 0 && (
            <div className="card" style={{ borderColor: '#d97706', background: '#fffbeb' }}>
              <h3 className="card-title" style={{ color: '#92400e' }}>冲突时段推荐（未来 7 天可用方案，仅推荐不预占）</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {recommendations.map((rec, idx) => (
                  <div key={idx} style={{ background: '#fff', border: '1px solid #f3d082', borderRadius: 6, padding: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>[{rec.venueCode}] {rec.venueName}</strong>
                      {rec.sameVenue && <span className="badge badge-blue">同场地优先</span>}
                    </div>
                    <div style={{ fontSize: 13, color: '#334155', marginTop: 4 }}>
                      建议时段：{rec.startTime.slice(0, 16).replace('T', ' ')} ~ {formatEndHm(rec.startTime, rec.endTime)}（偏差 {rec.timeOffsetMinutes} 分钟）
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => applyRecommendation(rec)}>
                        采用此方案并重填表单
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
