// 5-L 사용자 지정 자동화(관리자 전용): 규칙 만들기 → 사전 점검(변경 없음) → 확인 후 켜기/수동 실행 → 실행 기록.
// 동작은 앱 안 알림·업무 초안뿐이며 외부 발송·외부 시스템 변경·AI 호출은 없습니다.
import React, { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { fmtDateTime } from '../util.js';
import { PageHead, Badge, Modal, Empty } from '../components/ui.jsx';

const blankRule = () => ({ name: '', trigger: 'manual', target: { type: 'task', where: [{ field: 'dueAt', op: 'dueWithin', value: 7 }] }, action: { kind: 'notify', title: '', body: '', to: 'owner' }, maxPerRun: 10, cooldownDays: 7 });

export function AutomationsPage() {
  const store = useStore();
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null); const [dry, setDry] = useState(null); const [hist, setHist] = useState(null);
  const load = async () => { try { setD(await api.get('/api/admin/automations')); } catch (e) { store.toast(e.message, 'error'); } };
  useEffect(() => { if (store.isAdmin) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!store.isAdmin) return <Empty>관리자만 사용할 수 있습니다.</Empty>;
  if (!d) return <div className="muted">불러오는 중…</div>;
  const o = d.options; const tLabel = (t) => o.targets.find((x) => x.type === t)?.label || t;
  const fieldLabel = (t, k) => o.targets.find((x) => x.type === t)?.fields.find((f) => f.key === k)?.label || k;
  const act = async (fn, msg) => { try { await fn(); if (msg) store.toast(msg); await load(); } catch (e) { store.toast(e.message, 'error'); } };
  const doDry = async (r) => { try { setDry({ rule: r, ...(await api.post(`/api/admin/automations/${r.id}/dry-run`, {})) }); } catch (e) { store.toast(e.message, 'error'); } };
  return <div>
    <PageHead crumb="시스템 관리" title="사용자 지정 자동화" desc="조건에 맞는 자료에 앱 안 알림을 보내거나 업무 초안을 만듭니다. 새 규칙은 꺼진 상태로 저장되며, 사전 점검으로 대상을 확인한 뒤 켜거나 수동 실행합니다. 이메일·문자·외부 시스템·AI 호출은 하지 않습니다(추가 비용 없음).">
      <button className="btn primary" data-testid="auto-new" onClick={() => setEdit(blankRule())}>새 규칙</button>
    </PageHead>
    <div className="notice info small mb-12">'매일' 규칙은 켜 둔 경우에만 기존 일일 작업(수집) 끝에 함께 실행됩니다. 기존 자동 작업 일정은 바뀌지 않습니다. 같은 자료에는 중복 방지 기간 동안 다시 실행하지 않고, 1회 처리 한도를 넘는 자료는 다음 실행으로 넘깁니다.</div>
    <div className="card"><div className="card-b table-wrap" data-testid="auto-list">
      {!d.rules.length ? <Empty>등록된 자동화 규칙이 없습니다.</Empty> : <table className="tbl"><thead><tr><th>규칙</th><th>대상·조건</th><th>동작</th><th>실행</th><th>상태</th><th>최근 실행</th><th /></tr></thead>
        <tbody>{d.rules.map((r) => <tr key={r.id}><td><b>{r.name}</b></td>
          <td className="small">{tLabel(r.target.type)}: {r.target.where.map((c) => `${fieldLabel(r.target.type, c.field)} ${o.ops[c.op]}${c.value != null && c.value !== '' ? ` ${Array.isArray(c.value) ? c.value.join('·') : c.value}` : ''}`).join(' 그리고 ')}</td>
          <td className="small">{o.actions[r.action.kind]} → {o.to[r.action.to]}<div className="muted">1회 최대 {r.maxPerRun}건 · 중복 방지 {r.cooldownDays}일</div></td>
          <td className="small">{o.triggers[r.trigger]}</td>
          <td>{r.enabled ? <Badge cls="green">켜짐</Badge> : <Badge>꺼짐</Badge>}</td>
          <td className="small">{r.lastRunAt ? <>{fmtDateTime(r.lastRunAt)}<div className="muted">처리 {r.lastResult?.done ?? 0}/{r.lastResult?.matched ?? 0}{r.lastResult?.errors ? ` · 오류 ${r.lastResult.errors}` : ''}</div></> : '-'}</td>
          <td className="nowrap"><button className="btn xs" onClick={() => doDry(r)}>사전 점검</button>{' '}
            {r.enabled ? <button className="btn xs" onClick={() => act(() => api.patch(`/api/admin/automations/${r.id}`, { enabled: false }), '규칙을 껐습니다.')}>끄기</button> : null}{' '}
            <button className="btn xs" onClick={() => setEdit(r)}>수정</button>{' '}
            <button className="btn xs" onClick={async () => { try { setHist({ rule: r, ...(await api.get(`/api/admin/automations/${r.id}/history`)) }); } catch (e) { store.toast(e.message, 'error'); } }}>기록</button>{' '}
            <button className="btn xs ghost" onClick={async () => { if (await store.confirm(`'${r.name}' 규칙과 실행 기록을 삭제할까요? 이미 보낸 알림·만든 업무는 남습니다.`)) act(() => api.del(`/api/admin/automations/${r.id}`), '삭제했습니다.'); }}>삭제</button></td></tr>)}</tbody></table>}
    </div></div>
    {edit && <RuleEditor rule={edit} options={o} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); }} />}
    {dry && <Modal title={`사전 점검 — ${dry.rule.name}`} onClose={() => setDry(null)} footer={<>
      <button className="btn" onClick={() => setDry(null)}>닫기</button>
      <button className="btn" disabled={!dry.plan.length} onClick={async () => { if (await store.confirm(`${dry.plan.length}건에 '${o.actions[dry.rule.action.kind]}'을 지금 실행할까요?`)) { await act(async () => { const r = await api.post(`/api/admin/automations/${dry.rule.id}/run`, { confirm: true }); store.toast(`실행: ${r.done}건 처리${r.errors.length ? `, 오류 ${r.errors.length}건` : ''}`); }); setDry(null); } }}>지금 1회 실행</button>
      {!dry.rule.enabled && dry.rule.trigger === 'daily' && <button className="btn primary" onClick={async () => { await act(() => api.patch(`/api/admin/automations/${dry.rule.id}`, { enabled: true, confirm: true }), '켰습니다. 다음 일일 작업부터 실행됩니다.'); setDry(null); }}>확인 후 켜기</button>}
    </>}>
      <p className="small" data-testid="auto-dry">조건에 맞는 자료 {dry.matched}건 · 이번에 처리할 자료 {dry.plan.length}건 · 중복 방지로 제외 {dry.dedup}건 · 한도 초과로 다음에 처리 {dry.overLimit}건 <span className="muted">(아무것도 바꾸지 않았습니다)</span></p>
      <ul className="small">{dry.plan.slice(0, 30).map((p) => <li key={p.recordId}>{p.code} {p.title}</li>)}</ul>
    </Modal>}
    {hist && <Modal title={`실행 기록 — ${hist.rule.name}`} onClose={() => setHist(null)}>
      {!hist.history.length ? <p className="muted">실행 기록이 없습니다.</p> : <table className="tbl compact"><thead><tr><th>시각</th><th>실행</th><th className="num">대상</th><th className="num">처리</th><th className="num">중복 제외</th><th className="num">한도 초과</th><th>오류</th></tr></thead>
        <tbody>{hist.history.map((h, i) => <tr key={i}><td>{fmtDateTime(h.at)}</td><td>{h.by === 'system' ? '자동' : store.userName?.(h.by) || '관리자'}</td><td className="num">{h.matched}</td><td className="num">{h.done}</td><td className="num">{h.dedup}</td><td className="num">{h.overLimit}</td><td className="small">{(h.errors || []).join(' / ')}</td></tr>)}</tbody></table>}
    </Modal>}
  </div>;
}

function RuleEditor({ rule, options: o, onClose, onSaved }) {
  const store = useStore(); const [r, setR] = useState(() => JSON.parse(JSON.stringify(rule)));
  const fields = o.targets.find((t) => t.type === r.target.type)?.fields || [];
  const setW = (i, k, v) => setR({ ...r, target: { ...r.target, where: r.target.where.map((c, j) => (j === i ? { ...c, [k]: v } : c)) } });
  const save = async () => {
    try { if (rule.id) await api.patch(`/api/admin/automations/${rule.id}`, { name: r.name, trigger: r.trigger, target: r.target, action: r.action, maxPerRun: r.maxPerRun, cooldownDays: r.cooldownDays, maxRunsPerDay: r.maxRunsPerDay }); else await api.post('/api/admin/automations', r); store.toast(rule.id ? '저장했습니다(내용 변경으로 꺼짐).' : '꺼진 상태로 저장했습니다. 사전 점검 후 켜세요.'); onSaved(); }
    catch (e) { store.toast(e.message, 'error'); }
  };
  return <Modal title={rule.id ? '규칙 수정' : '새 자동화 규칙'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" data-testid="auto-save" onClick={save}>저장(꺼진 상태)</button></>}>
    <div className="grid2">
      <label><div className="label">규칙 이름 *</div><input className="input" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></label>
      <label><div className="label">실행</div><select className="input" value={r.trigger} onChange={(e) => setR({ ...r, trigger: e.target.value })}>{Object.entries(o.triggers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label><div className="label">대상 자료</div><select className="input" value={r.target.type} onChange={(e) => setR({ ...r, target: { type: e.target.value, where: [{ field: '', op: 'notEmpty', value: null }] } })}>{o.targets.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</select></label>
      <label><div className="label">동작</div><select className="input" value={r.action.kind} onChange={(e) => setR({ ...r, action: { ...r.action, kind: e.target.value } })}>{Object.entries(o.actions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    </div>
    <div className="label mt-8">조건(모두 만족)</div>
    {r.target.where.map((c, i) => <div key={i} className="row mb-4" style={{ gap: 4, flexWrap: 'wrap' }}>
      <select className="input sm" value={c.field} onChange={(e) => setW(i, 'field', e.target.value)}><option value="">항목 선택</option>{fields.map((f) => <option key={f.key} value={f.key}>{f.label}{f.type === 'date' ? '(날짜)' : ''}</option>)}</select>
      <select className="input sm" value={c.op} onChange={(e) => setW(i, 'op', e.target.value)}>{Object.entries(o.ops).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      {['eq', 'in', 'dueWithin'].includes(c.op) && <input className="input sm" style={{ width: 160 }} placeholder={c.op === 'in' ? '쉼표로 구분' : c.op === 'dueWithin' ? '일수' : '값'} value={Array.isArray(c.value) ? c.value.join(',') : c.value ?? ''} onChange={(e) => setW(i, 'value', e.target.value)} />}
      <button className="btn xs ghost" onClick={() => setR({ ...r, target: { ...r.target, where: r.target.where.filter((_, j) => j !== i) } })}>✕</button></div>)}
    {r.target.where.length < o.limit.conds && <button className="btn xs" onClick={() => setR({ ...r, target: { ...r.target, where: [...r.target.where, { field: '', op: 'notEmpty', value: null }] } })}>+ 조건</button>}
    <div className="grid2 mt-8">
      <label><div className="label">알림·업무 제목</div><input className="input" value={r.action.title} onChange={(e) => setR({ ...r, action: { ...r.action, title: e.target.value } })} /></label>
      {r.action.kind === 'notify' && <label><div className="label">받는 사람</div><select className="input" value={r.action.to} onChange={(e) => setR({ ...r, action: { ...r.action, to: e.target.value } })}>{Object.entries(o.to).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
      <label><div className="label">1회 처리 한도(최대 {o.limit.maxPerRun})</div><input className="input" type="number" min={1} max={o.limit.maxPerRun} value={r.maxPerRun} onChange={(e) => setR({ ...r, maxPerRun: Number(e.target.value) })} /></label>
      <label><div className="label">중복 방지 기간(일)</div><input className="input" type="number" min={1} max={365} value={r.cooldownDays} onChange={(e) => setR({ ...r, cooldownDays: Number(e.target.value) })} /></label>
      <label><div className="label">하루 실행횟수 상한(최대 {o.limit.maxRunsPerDay})</div><input className="input" type="number" min={1} max={o.limit.maxRunsPerDay} value={r.maxRunsPerDay || o.limit.defaultRunsPerDay} onChange={(e) => setR({ ...r, maxRunsPerDay: e.target.value })} /></label>
    </div>
    <label className="mt-8" style={{ display: 'block' }}><div className="label">설명(선택)</div><textarea className="input" rows={2} value={r.action.body} onChange={(e) => setR({ ...r, action: { ...r.action, body: e.target.value } })} /></label>
  </Modal>;
}
