/**
 * 【模块职责】活动核验签到、现场异常终止、按场地与日期统计占用率及CSV导出
 * 【对应需求编号】FR08, FR10, UC05, 第8.1/10.2节
 * 【负责成员】樊军政
 */
import React, { useEffect, useState } from 'react';
import { addDaysDateStr, apiRequest, formatIsoLocal, formatTimeRange, todayBeijingDate } from '../api.js';
import { ConfirmModal, StatusBadge } from '../components/ConfirmModal.jsx';

export default function CheckinStatsPage() {
  const [tab, setTab] = useState('checkin');
  const [reservationNo, setReservationNo] = useState('');
  const [lookup, setLookup] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [terminateOpen, setTerminateOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // 统计
  const [startDate, setStartDate] = useState(addDaysDateStr(todayBeijingDate(), -7));
  const [endDate, setEndDate] = useState(addDaysDateStr(todayBeijingDate(), 7));
  const [stats, setStats] = useState(null);

  const handleLookup = async (e, { keepMsg = false } = {}) => {
    if (e) e.preventDefault();
    if (!reservationNo.trim()) {
      setError('请输入预约编号');
      return;
    }
    setError('');
    if (!keepMsg) setMsg('');
    try {
      const data = await apiRequest(`/api/checkins/lookup?reservationNo=${encodeURIComponent(reservationNo.trim())}`);
      setLookup(data);
    } catch (err) {
      setLookup(null);
      setError(err.message);
    }
  };

  const handleCheckin = async () => {
    if (!lookup) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const data = await apiRequest('/api/checkins', {
        method: 'POST',
        body: { reservationNo: lookup.reservation.reservationNo }
      });
      setMsg(data.alreadyCheckedIn ? '该预约已完成签到，无需重复登记' : '核验签到成功！');
      await handleLookup(null, { keepMsg: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleTerminate = async (reason) => {
    if (!lookup) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/reservations/${lookup.reservation.id}/cancel`, {
        method: 'POST',
        body: { version: lookup.reservation.version, reason }
      });
      setMsg('已记录现场异常终止并释放后续时段');
      setTerminateOpen(false);
      await handleLookup(null, { keepMsg: true });
    } catch (err) {
      setError(err.message);
      setTerminateOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const loadStats = async () => {
    setError('');
    if (!startDate || !endDate) {
      setError('请选择完整的统计起止日期');
      return;
    }
    if (endDate < startDate) {
      setError('结束日期不能早于开始日期');
      return;
    }
    try {
      const data = await apiRequest(`/api/stats?startDate=${startDate}&endDate=${endDate}`);
      setStats(data);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    if (tab === 'stats' && !stats) {
      loadStats();
    }
  }, [tab]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">签到核验与使用统计</h2>
          <p className="page-sub">支持开始前 15 分钟至开始后 15 分钟人工核验签到、异常终止及标准口径占用率统计</p>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'checkin' ? 'active' : ''}`} onClick={() => setTab('checkin')}>
          人工核验签到
        </button>
        <button type="button" className={`tab-btn ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>
          场地使用统计与导出
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      {tab === 'checkin' && (
        <>
          <div className="card">
            <form onSubmit={handleLookup} className="form-row">
              <div className="field" style={{ minWidth: 280 }}>
                <label>按预约编号查询</label>
                <input
                  type="text"
                  value={reservationNo}
                  onChange={(e) => setReservationNo(e.target.value)}
                  placeholder="例如 RSV-20261210-XXXXXX"
                />
              </div>
              <button type="submit" className="btn btn-primary">查询预约与签到窗口</button>
            </form>
          </div>

          {lookup && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 className="card-title" style={{ margin: 0 }}>
                  <code>{lookup.reservation.reservationNo}</code> · {lookup.reservation.title}
                </h3>
                <StatusBadge status={lookup.reservation.status} />
              </div>
              <div className="grid-2">
                <div>
                  <div><strong>场地：</strong>[{lookup.reservation.venueCode}] {lookup.reservation.venueName}</div>
                  <div><strong>申请人 / 社团：</strong>{lookup.reservation.applicantName} / {lookup.reservation.clubName}</div>
                  <div><strong>活动时段：</strong>{formatTimeRange(lookup.reservation.startTime, lookup.reservation.endTime)}</div>
                </div>
                <div>
                  <div><strong>允许签到窗口：</strong>{formatIsoLocal(lookup.windowStart)} ~ {lookup.windowEnd.slice(11, 16)}</div>
                  <div>
                    <strong>窗口提示：</strong>
                    {lookup.windowStatus === 'IN_WINDOW' && <span style={{ color: '#059669' }}>当前处于签到窗口内</span>}
                    {lookup.windowStatus === 'TOO_EARLY' && <span style={{ color: '#d97706' }}>尚未到签到时间</span>}
                    {lookup.windowStatus === 'EXPIRED' && <span style={{ color: '#dc2626' }}>已超过签到截止窗口</span>}
                  </div>
                  {lookup.reservation.checkin && (
                    <div><strong>签到记录：</strong>{formatIsoLocal(lookup.reservation.checkin.checkedInAt)}（核验人：{lookup.reservation.checkin.verifierName}）</div>
                  )}
                </div>
              </div>
              <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={busy || !lookup.canCheckin}
                  onClick={handleCheckin}
                >
                  {lookup.reservation.status === 'CHECKED_IN' ? '已签到' : '确认核验签到'}
                </button>
                {lookup.reservation.status === 'CHECKED_IN' && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={() => setTerminateOpen(true)}
                  >
                    现场异常终止
                  </button>
                )}
              </div>
            </div>
          )}

          <ConfirmModal
            open={terminateOpen}
            title="现场异常终止已签到活动"
            message="终止后状态记为「已取消」（不记为已完成），并保留异常原因记录。"
            confirmText="确认异常终止"
            danger
            requireReason
            reasonLabel="异常终止原因（1–200字）*"
            busy={busy}
            onConfirm={handleTerminate}
            onCancel={() => setTerminateOpen(false)}
          />
        </>
      )}

      {tab === 'stats' && (
        <>
          <div className="card">
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <div className="form-row">
                <div className="field"><label>开始日期</label><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
                <div className="field"><label>结束日期</label><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
                <button type="button" className="btn btn-primary" onClick={loadStats}>统计查询</button>
              </div>
              <a
                className="btn btn-secondary"
                href={`/api/stats/export?startDate=${startDate}&endDate=${endDate}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (!startDate || !endDate || endDate < startDate) {
                    e.preventDefault();
                    setError('请先选择有效的统计起止日期（结束日期不得早于开始日期）');
                  }
                }}
              >
                导出汇总 CSV
              </a>
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 10 }}>
              统计口径：分子为区间内已批准、已签到、已完成预约裁剪时长之和；分母为开放规则时长扣除停用时长；分母为 0 显示“不适用”。
            </div>
          </div>

          {stats && (
            <>
              <div className="grid-4" style={{ marginBottom: 16 }}>
                <div className="stat-kpi"><div className="label">区间预约总数</div><div className="val">{stats.summary.totalCount}</div></div>
                <div className="stat-kpi"><div className="label">已完成 / 未到场</div><div className="val">{stats.summary.completedCount} / {stats.summary.noShowCount}</div></div>
                <div className="stat-kpi"><div className="label">有效占用 / 可开放(分)</div><div className="val">{stats.summary.occupiedMinutes} / {stats.summary.openEffectiveMinutes}</div></div>
                <div className="stat-kpi"><div className="label">综合预约占用率</div><div className="val">{stats.summary.occupancyRateDisplay}</div></div>
              </div>

              <div className="card">
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>场地</th>
                        <th>总数</th>
                        <th>待批</th>
                        <th>已批</th>
                        <th>已签</th>
                        <th>完成</th>
                        <th>未到场</th>
                        <th>驳回/取消/失效</th>
                        <th>占用(分)</th>
                        <th>可开放(分)</th>
                        <th>预约占用率</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.venues.map((v) => (
                        <tr key={v.venueId}>
                          <td><strong>[{v.venueCode}]</strong> {v.venueName}</td>
                          <td>{v.totalCount}</td>
                          <td>{v.statusCounts.PENDING}</td>
                          <td>{v.statusCounts.APPROVED}</td>
                          <td>{v.statusCounts.CHECKED_IN}</td>
                          <td>{v.statusCounts.COMPLETED}</td>
                          <td>{v.statusCounts.NO_SHOW}</td>
                          <td>{v.statusCounts.REJECTED}/{v.statusCounts.CANCELLED}/{v.statusCounts.EXPIRED}</td>
                          <td>{v.occupiedMinutes}</td>
                          <td>{v.openEffectiveMinutes}</td>
                          <td><strong>{v.occupancyRateDisplay}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
