/**
 * 【模块职责】场地基本信息、开放规则配置（冲突拦截）及停用预览/确认/恢复管理页
 * 【对应需求编号】FR07, UC04, BR10, NFR08, 第8.1节
 * 【负责成员】江南
 */
import React, { useEffect, useState } from 'react';
import { addDaysDateStr, apiRequest, formatEndHm, formatIsoLocal, todayBeijingDate } from '../api.js';
import { ConfirmModal } from '../components/ConfirmModal.jsx';

const WEEK_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const HALF_HOUR_OPTS = Array.from({ length: 49 }, (_, i) => {
  const m = i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});

function formatMinuteHint(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return '--:--';
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

export default function VenueManagePage({ user, onRefreshUser }) {
  const [venues, setVenues] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // 新增/编辑场地表单
  const [showCreate, setShowCreate] = useState(false);
  const [newVenue, setNewVenue] = useState({ code: '', name: '', location: '', capacity: '50', equipment: '投影仪,白板', description: '' });
  const [editForm, setEditForm] = useState({ name: '', location: '', capacity: '50', equipment: '', description: '', isEnabled: true });

  // 停用表单
  const [clsDate, setClsDate] = useState(addDaysDateStr(todayBeijingDate(), 2));
  const [clsStart, setClsStart] = useState('10:00');
  const [clsEnd, setClsEnd] = useState('12:00');
  const [clsReason, setClsReason] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [busy, setBusy] = useState(false);

  // 开放规则编辑（快捷调整每日默认段或增删周规则）
  const [ruleRows, setRuleRows] = useState([]);

  const loadVenues = async (activeUser = user) => {
    try {
      const data = await apiRequest('/api/venues?includeDisabled=1&pageSize=100');
      const all = data.items || [];
      const isSys = activeUser.roles.includes('SYS_ADMIN');
      const visible = isSys ? all : all.filter((v) => activeUser.managedVenueIds.includes(v.id));
      setVenues(visible);
      if (visible.length > 0 && !selectedId) {
        setSelectedId(visible[0].id);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const loadDetail = async (vid) => {
    if (!vid) return;
    try {
      const data = await apiRequest(`/api/venues/${vid}`);
      setDetail(data.venue);
      setEditForm({
        name: data.venue.name,
        location: data.venue.location,
        capacity: String(data.venue.capacity),
        equipment: data.venue.equipment.join(','),
        description: data.venue.description,
        isEnabled: data.venue.isEnabled
      });
      setRuleRows(data.venue.openRules || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadVenues();
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  const handleCreateVenue = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const res = await apiRequest('/api/venues', {
        method: 'POST',
        body: {
          code: newVenue.code.trim(),
          name: newVenue.name.trim(),
          location: newVenue.location.trim(),
          capacity: Number(newVenue.capacity),
          equipment: newVenue.equipment.split(',').map((s) => s.trim()).filter(Boolean),
          description: newVenue.description.trim()
        }
      });
      setMsg(`场地 ${res.venue.name} 已创建`);
      setShowCreate(false);
      setNewVenue({ code: '', name: '', location: '', capacity: '50', equipment: '投影仪,白板', description: '' });
      const freshUser = onRefreshUser ? await onRefreshUser() : user;
      await loadVenues(freshUser || user);
      setSelectedId(res.venue.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveVenue = async (e) => {
    e.preventDefault();
    if (!detail) return;
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/venues/${detail.id}`, {
        method: 'PATCH',
        body: {
          name: editForm.name.trim(),
          location: editForm.location.trim(),
          capacity: Number(editForm.capacity),
          equipment: editForm.equipment.split(',').map((s) => s.trim()).filter(Boolean),
          description: editForm.description.trim(),
          isEnabled: editForm.isEnabled
        }
      });
      setMsg('场地基本信息已保存');
      loadVenues();
      loadDetail(detail.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveRules = async () => {
    if (!detail) return;
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/venues/${detail.id}/open-rules`, {
        method: 'PUT',
        body: {
          rules: ruleRows.map((r) => ({
            ruleType: r.ruleType,
            dayOfWeek: r.dayOfWeek,
            specificDate: r.specificDate,
            startMinute: Number(r.startMinute),
            endMinute: Number(r.endMinute),
            isClosed: Boolean(r.isClosed)
          }))
        }
      });
      setMsg('开放规则已更新并校验通过');
      loadDetail(detail.id);
    } catch (err) {
      const conflicts = err.details?.conflicts;
      if (conflicts && conflicts.length > 0) {
        setError(`${err.message}（冲突预约：${conflicts.map((c) => c.reservationNo).join('、')}）`);
      } else {
        setError(err.message);
      }
    }
  };

  const handlePreviewClosure = async () => {
    if (!detail) return;
    setError('');
    setMsg('');
    if (!clsReason.trim()) {
      setError('请先填写停用原因');
      return;
    }
    try {
      const endIso = clsEnd === '24:00'
        ? `${addDaysDateStr(clsDate, 1)}T00:00:00+08:00`
        : `${clsDate}T${clsEnd}:00+08:00`;
      const data = await apiRequest(`/api/venues/${detail.id}/closures/preview`, {
        method: 'POST',
        body: {
          startTime: `${clsDate}T${clsStart}:00+08:00`,
          endTime: endIso
        }
      });
      setPreviewData(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmClosure = async () => {
    if (!detail || !previewData) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest(`/api/venues/${detail.id}/closures`, {
        method: 'POST',
        body: {
          startTime: previewData.startTime,
          endTime: previewData.endTime,
          reason: clsReason.trim()
        }
      });
      const cnt = res.closure.cancelledReservationNos.length;
      setMsg(`场地停用已生效${cnt > 0 ? `，已统一取消 ${cnt} 条未开始预约并发送通知` : ''}`);
      setPreviewData(null);
      setClsReason('');
      loadDetail(detail.id);
    } catch (err) {
      setError(err.message);
      setPreviewData(null);
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseClosure = async (closureId) => {
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/closures/${closureId}/release`, { method: 'POST', body: {} });
      setMsg('停用区间已恢复（此前已取消的原预约不会自动恢复）');
      loadDetail(detail.id);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">场地维护与停用管理</h2>
          <p className="page-sub">维护场地基础资料、按日/周多段开放规则，以及执行停用影响预览与统一取消</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowCreate(!showCreate)}>
          {showCreate ? '收起新增表单' : '+ 新增场地'}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      {showCreate && (
        <div className="card">
          <h3 className="card-title">新增活动场地（默认附带每日 08:00–22:00 开放规则）</h3>
          <form onSubmit={handleCreateVenue} className="form-row">
            <div className="field"><label>编号 *</label><input value={newVenue.code} onChange={(e) => setNewVenue({ ...newVenue, code: e.target.value })} placeholder="如 V501" /></div>
            <div className="field"><label>名称 *</label><input value={newVenue.name} onChange={(e) => setNewVenue({ ...newVenue, name: e.target.value })} /></div>
            <div className="field"><label>位置 *</label><input value={newVenue.location} onChange={(e) => setNewVenue({ ...newVenue, location: e.target.value })} /></div>
            <div className="field"><label>容量 *</label><input type="number" value={newVenue.capacity} onChange={(e) => setNewVenue({ ...newVenue, capacity: e.target.value })} /></div>
            <div className="field"><label>设备(逗号分隔)</label><input value={newVenue.equipment} onChange={(e) => setNewVenue({ ...newVenue, equipment: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary">创建场地</button>
          </form>
        </div>
      )}

      <div className="card">
        <div className="field" style={{ maxWidth: 360 }}>
          <label>选择要维护的场地</label>
          <select value={selectedId || ''} onChange={(e) => setSelectedId(Number(e.target.value))}>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>[{v.code}] {v.name}{v.isEnabled ? '' : '（已禁用）'}</option>
            ))}
          </select>
        </div>
      </div>

      {detail && (
        <>
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <div className="card">
              <h3 className="card-title">基本信息维护</h3>
              <form onSubmit={handleSaveVenue} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="field"><label>名称</label><input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></div>
                <div className="field"><label>位置</label><input value={editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} /></div>
                <div className="grid-2">
                  <div className="field"><label>容量</label><input type="number" value={editForm.capacity} onChange={(e) => setEditForm({ ...editForm, capacity: e.target.value })} /></div>
                  <div className="field">
                    <label>启用状态</label>
                    <select value={editForm.isEnabled ? '1' : '0'} onChange={(e) => setEditForm({ ...editForm, isEnabled: e.target.value === '1' })}>
                      <option value="1">启用可预约</option>
                      <option value="0">整体禁用</option>
                    </select>
                  </div>
                </div>
                <div className="field"><label>设备（逗号分隔）</label><input value={editForm.equipment} onChange={(e) => setEditForm({ ...editForm, equipment: e.target.value })} /></div>
                <div className="field"><label>简介</label><textarea rows={2} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} /></div>
                <div><button type="submit" className="btn btn-primary">保存基本信息</button></div>
              </form>
            </div>

            <div className="card">
              <h3 className="card-title">设置临时停用区间（仅该场地管理员可操作）</h3>
              {!detail.canManage ? (
                <div className="alert alert-info">您不是该场地的被分配管理员，仅可查看，不可执行停用操作。</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="grid-3">
                    <div className="field"><label>停用日期</label><input type="date" value={clsDate} onChange={(e) => setClsDate(e.target.value)} /></div>
                    <div className="field">
                      <label>开始时间</label>
                      <select value={clsStart} onChange={(e) => setClsStart(e.target.value)}>
                        {HALF_HOUR_OPTS.slice(0, -1).map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>结束时间</label>
                      <select value={clsEnd} onChange={(e) => setClsEnd(e.target.value)}>
                        {HALF_HOUR_OPTS.slice(1).map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label>停用原因 *</label>
                    <input type="text" value={clsReason} maxLength={200} onChange={(e) => setClsReason(e.target.value)} placeholder="例如 消防检修 / 学院临时征用" />
                  </div>
                  <div>
                    <button type="button" className="btn btn-danger" onClick={handlePreviewClosure}>
                      检查受影响预约并预览停用
                    </button>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 14 }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>当前生效停用记录</div>
                {detail.activeClosures.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#64748b' }}>暂无生效中的未来停用区间</div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>时段</th><th>原因</th><th>操作</th></tr></thead>
                      <tbody>
                        {detail.activeClosures.map((c) => (
                          <tr key={c.id}>
                            <td>{formatIsoLocal(c.startTime)} ~ {formatEndHm(c.startTime, c.endTime)}</td>
                            <td>{c.reason}</td>
                            <td>
                              {detail.canManage && (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReleaseClosure(c.id)}>
                                  提前恢复
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 className="card-title" style={{ margin: 0 }}>开放时段规则配置（分钟 0–1440，须按 30 分钟对齐）</h3>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveRules}>
                保存开放规则（含预约冲突校验）
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>规则类型</th><th>星期/日期</th><th>开始分钟</th><th>结束分钟</th><th>全天关闭</th></tr>
                </thead>
                <tbody>
                  {ruleRows.map((r, idx) => (
                    <tr key={idx}>
                      <td>{r.ruleType === 'DATE' ? '指定日期' : '每周周期'}</td>
                      <td>{r.ruleType === 'DATE' ? r.specificDate : WEEK_NAMES[r.dayOfWeek]}</td>
                      <td>
                        <input
                          type="number"
                          step="30"
                          min="0"
                          max="1440"
                          value={r.startMinute}
                          disabled={r.isClosed}
                          style={{ width: 90, padding: 4 }}
                          onChange={(e) => {
                            const next = [...ruleRows];
                            next[idx] = { ...r, startMinute: Number(e.target.value) };
                            setRuleRows(next);
                          }}
                        /> ({formatMinuteHint(r.startMinute)})
                      </td>
                      <td>
                        <input
                          type="number"
                          step="30"
                          min="0"
                          max="1440"
                          value={r.endMinute}
                          disabled={r.isClosed}
                          style={{ width: 90, padding: 4 }}
                          onChange={(e) => {
                            const next = [...ruleRows];
                            next[idx] = { ...r, endMinute: Number(e.target.value) };
                            setRuleRows(next);
                          }}
                        /> ({formatMinuteHint(r.endMinute)})
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(r.isClosed)}
                          onChange={(e) => {
                            const next = [...ruleRows];
                            next[idx] = { ...r, isClosed: e.target.checked };
                            setRuleRows(next);
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(previewData)}
        title="停用影响预览与二次确认"
        confirmText="确认停用并取消受影响预约"
        danger
        busy={busy}
        confirmDisabled={!previewData?.canProceed}
        onConfirm={handleConfirmClosure}
        onCancel={() => setPreviewData(null)}
      >
        {previewData && (
          <div>
            <p style={{ marginTop: 0 }}>
              停用时段：<strong>{formatIsoLocal(previewData.startTime)} ~ {formatEndHm(previewData.startTime, previewData.endTime)}</strong>
            </p>
            {!previewData.canProceed && (
              <div className="alert alert-error">
                存在已开始/已签到预约或重叠停用，无法执行普通停用操作！
              </div>
            )}
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              受影响待取消的预约（共 {previewData.affectedReservations.length} 条）：
            </div>
            {previewData.affectedReservations.length === 0 ? (
              <div style={{ fontSize: 13, color: '#059669' }}>该时段无有效预约冲突，可直接停用。</div>
            ) : (
              <ul>
                {previewData.affectedReservations.map((ar) => (
                  <li key={ar.id}>
                    <code>{ar.reservationNo}</code> {ar.clubName} - {ar.title}（{ar.status}）
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </ConfirmModal>
    </div>
  );
}
