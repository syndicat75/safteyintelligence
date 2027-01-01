// 8단계 3차: 조기경보(8-F) · 외부 동향 안 법령·정책 관제(8-G)·산업재해 분석(8-H) · 위험성평가·교육(8-I·8-J).
// 모든 수치는 서버 규칙 계산값(AI 호출 없음). 경보는 확률·위험점수가 아니라 확인 권고이며, 자료가 없으면 '자료 없음'으로 표시한다.
import React, { useEffect, useMemo, useState } from 'react';
import { navigate, useRoute } from '../store.jsx';
import { api } from '../api.js';
import { fmtDate, kstToday } from '../util.js';
import { Badge, Empty } from '../components/ui.jsx';
import { go, qs, useLoad, State, TrendsTab } from './Command8Tabs.jsx';

const LEVEL_CLS = { '긴급 확인': 'red', '우선 검토': 'orange', '일반 확인': 'blue', 참고사항: 'gray', '자료 부족': 'gray' };
const A = ({ to, children, testid }) => (to ? <a href={to} onClick={go(to)} data-testid={testid}>{children}</a> : <span>{children}</span>);
const SubNav = ({ items, cur, base, testid }) => (
  <div className="row cc8-viewbar" role="tablist" data-testid={testid}>{items.map(([k, l]) => <button key={k} role="tab" aria-selected={cur === k} className={`btn sm${cur === k ? ' primary' : ''}`} data-testid={`${testid}-${k}`} onClick={() => navigate(`${base}${k === items[0][0] ? '' : `&view=${k}`}`)}>{l}</button>)}</div>
);
export async function createTask(store, data, links = []) {
  try { const r = await api.post('/api/records', { type: 'task', links, data: { status: '미착수', startAt: kstToday(), priority: '일반', ...data } }); store.sync(); return r.record.id; }
  catch (e) { if (e.status === 409 && e.body?.duplicates?.[0]) { store.toast('같은 업무가 이미 있어 그 업무로 연결합니다.'); return e.body.duplicates[0].id; } store.toast(e.message, 'error'); return null; }
}

// ═════════ 8-F 조기경보 ═════════
export function AlertsTab({ store, sites }) {
  const [level, setLevel] = useState(''); const [resolved, setResolved] = useState(false);
  const [manual, setManual] = useState(null); const [rulesOpen, setRulesOpen] = useState(false);
  const { d, error, busy, load } = useLoad(`/api/cc8/alerts?${qs({ sites, level, resolved: resolved ? 1 : '' })}`);
  const siteList = store.list('site').filter((s) => !s.deletedAt);
  const put = async (a, body) => { try { await api.put(`/api/cc8/alerts/${encodeURIComponent(a.key)}`, { status: a.status === '재검토 필요(새 근거)' ? '확인 중' : a.status, ...body }); load(); } catch (e) { store.toast(e.message, 'error'); } };
  const toTask = async (a) => {
    const id = await createTask(store, { title: a.action.taskTitle.slice(0, 200), cause: [a.action.cause, `조기경보: ${a.typeLabel}`].filter(Boolean).join(' / '), site: a.site || '', incidentRefs: a.action.incidentRefs || [], urgency: a.level === '긴급 확인' ? '긴급' : '' });
    if (id) { await put(a, { status: '업무등록', taskId: id }); store.toast('업무를 등록하고 경보에 연결했습니다.'); }
  };
  const saveManual = async () => {
    try { await api.post('/api/cc8/alerts/manual', manual); setManual(null); store.toast('긴급사항을 등록했습니다.'); load(); } catch (e) { store.toast(e.message, 'error'); }
  };
  return (
    <section data-testid="cc8-alerts">
      <div className="card card-b mb-12">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <b>위험징후 조기경보</b>
          <button className={`btn xs${!level ? ' primary' : ''}`} onClick={() => setLevel('')} data-testid="cc8-alert-level-all">전체</button>
          {(d?.levels || []).map((l) => <button key={l} className={`btn xs${level === l ? ' primary' : ''}`} onClick={() => setLevel(l)} data-testid={`cc8-alert-level-${l}`}>{l} {d?.counts?.[l] ?? 0}</button>)}
          <label className="small row" style={{ gap: 4 }}><input type="checkbox" checked={resolved} onChange={(e) => setResolved(e.target.checked)} data-testid="cc8-alert-resolved" /> 해제한 경보도 보기({d?.resolvedCount ?? 0})</label>
          <span style={{ flex: 1 }} />
          {d?.canReport && <button className="btn sm danger" onClick={() => setManual({ title: '', site: siteList.length === 1 ? siteList[0].id : '', equipment: '', place: '', detail: '' })} data-testid="cc8-alert-manual">긴급사항 직접 등록</button>}
          <button className="btn sm" onClick={() => setRulesOpen((v) => !v)} data-testid="cc8-alert-rules">경보 기준값</button>
        </div>
        <p className="small muted mt-8">{d?.notice}</p>
        {d?.inspectNote && <p className="small" role="status">{d.inspectNote}</p>}
      </div>
      {manual && <div className="card card-b mb-12" data-testid="cc8-manual-form">
        <h4>긴급사항 직접 등록 <span className="small muted">AI 분석을 기다리지 않고 바로 '긴급 확인' 경보로 올립니다.</span></h4>
        <div className="cc8-form">
          <label className="wide">제목<input className="input" value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} data-testid="cc8-manual-title" maxLength={100} /></label>
          <label>사업장<select className="input" value={manual.site} onChange={(e) => setManual({ ...manual, site: e.target.value })} data-testid="cc8-manual-site"><option value="">(전사·사업장 미지정)</option>{siteList.map((s) => <option key={s.id} value={s.id}>{s.data.name}</option>)}</select></label>
          <label>설비<input className="input" value={manual.equipment} onChange={(e) => setManual({ ...manual, equipment: e.target.value })} maxLength={60} /></label>
          <label>장소<input className="input" value={manual.place} onChange={(e) => setManual({ ...manual, place: e.target.value })} maxLength={60} /></label>
          <label className="wide">내용<textarea className="input" rows={3} value={manual.detail} onChange={(e) => setManual({ ...manual, detail: e.target.value })} maxLength={1000} /></label>
        </div>
        <div className="row mt-8" style={{ gap: 6 }}><button className="btn primary sm" onClick={saveManual} data-testid="cc8-manual-save">등록</button><button className="btn sm" onClick={() => setManual(null)}>취소</button></div>
      </div>}
      {rulesOpen && <AlertRules store={store} onSaved={load} />}
      <State d={d} error={error} busy={busy} load={load} />
      {d && !d.alerts.length && <Empty>표시할 경보가 없습니다. 경보가 없다는 것이 위험요인이 없다는 뜻은 아닙니다.</Empty>}
      {d?.alerts.map((a) => (
        <article key={a.key} className="card card-b mb-8 cc8-alert" data-testid={`cc8-alert-${a.key}`}>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge cls={LEVEL_CLS[a.level]}>{a.level}</Badge><span className="small muted">{a.typeLabel}</span>
            <b>{a.title}</b>
            {a.reopened && <Badge cls="orange">재검토 필요(새 근거 {a.newEvidence.length}건)</Badge>}
            <span style={{ flex: 1 }} />
            <span className="small muted">발생 {a.firstDate ? fmtDate(a.firstDate) : '-'}{a.lastDate && a.lastDate !== a.firstDate ? ` ~ ${fmtDate(a.lastDate)}` : ''} · 근거 {a.history}건</span>
          </div>
          <div className="small mt-4">{[a.siteName && `사업장 ${a.siteName}`, a.equipment && `설비 ${a.equipment}`, a.place && `장소 ${a.place}`].filter(Boolean).join(' · ') || '전사 공통'}</div>
          {a.detail && <p className="small">{a.detail}</p>}
          <details className="mt-4"><summary className="small">경보 근거·권장사항 보기</summary>
            <div className="small muted">판단 기준: {a.typeBasis} — {a.basis}</div>
            <ul className="cc8-items">{a.evidence.map((e) => <li key={e.id} className={a.newEvidence.includes(e.id) ? 'cc8-new' : ''}>{a.newEvidence.includes(e.id) && <Badge cls="orange">새 근거</Badge>} <A to={e.link}>{e.label}</A></li>)}</ul>
            {!!a.photos.length && <div className="row" style={{ gap: 4 }}>{a.photos.map((p) => <img key={p} src={p} alt="관련 현장사진" className="cc8-thumb" loading="lazy" />)}</div>}
            {!!a.laws.length && <div className="small">관련 법령: {a.laws.map((l) => <A key={l.label} to={l.link}>{l.label}</A>)}</div>}
            <div className="small">권장 확인사항: {a.checks.join(' / ')}</div>
            <div className="small">권장 대응업무: {a.action.label}</div>
            {!!a.stateHistory.length && <div className="small muted">처리 이력: {a.stateHistory.map((h) => `${String(h.at).slice(0, 10)} ${h.by} ${h.status}`).join(' → ')}</div>}
          </details>
          <div className="cc8-acts mt-4">
            <span className="small">처리상태</span>
            <select className="input sm" style={{ width: 'auto' }} value={ALERT_ST.includes(a.status) ? a.status : '확인 중'} disabled={!d.canReport} onChange={(e) => put(a, { status: e.target.value })} data-testid={`cc8-alert-status-${a.key}`} aria-label="처리상태">
              {ALERT_ST.map((s) => <option key={s}>{s}</option>)}
            </select>
            <input className="input sm" style={{ width: 140 }} placeholder="담당(부서·직책)" defaultValue={a.owner} disabled={!d.canReport} onBlur={(e) => e.target.value !== a.owner && put(a, { owner: e.target.value })} data-testid={`cc8-alert-owner-${a.key}`} aria-label="담당자" />
            {a.task ? <A to={a.task.link}>연결 업무 {a.task.code}({a.task.status})</A> : d.canEdit && <button className="btn xs" onClick={() => toTask(a)} data-testid={`cc8-alert-task-${a.key}`}>{a.action.label} 등록</button>}
          </div>
        </article>
      ))}
    </section>
  );
}
const ALERT_ST = ['신규', '확인 중', '업무등록', '보류', '해제'];
function AlertRules({ store, onSaved }) {
  const { d, error, busy, load } = useLoad('/api/cc8/alert-rules');
  const [f, setF] = useState(null);
  useEffect(() => { if (d) setF(JSON.parse(JSON.stringify(d.rules))); }, [d]);
  const save = async () => { try { await api.put('/api/cc8/alert-rules', { rules: f }); store.toast('경보 기준값을 저장했습니다.'); load(); onSaved(); } catch (e) { store.toast(e.message, 'error'); } };
  if (!d || !f) return <State d={d} error={error} busy={busy} load={load} />;
  return (
    <div className="card card-b mb-12" data-testid="cc8-rules">
      <h4>경보 기준값 {!d.admin && <span className="small muted">(관리자만 바꿀 수 있습니다)</span>}</h4>
      <div className="cc8-form">{d.fields.map((x) => <label key={x.k}>{x.label}<input className="input" type="number" min={x.min} max={x.max} value={f[x.k]} disabled={!d.admin} onChange={(e) => setF({ ...f, [x.k]: e.target.value === '' ? '' : Number(e.target.value) })} data-testid={`cc8-rule-${x.k}`} /></label>)}</div>
      <div className="small mt-8">사용하는 경보 유형</div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{d.types.map((t) => <label key={t.k} className="small row" style={{ gap: 3 }} title={t.basis}><input type="checkbox" disabled={!d.admin} checked={!f.disabled.includes(t.k)} onChange={(e) => setF({ ...f, disabled: e.target.checked ? f.disabled.filter((k) => k !== t.k) : [...f.disabled, t.k] })} data-testid={`cc8-ruletype-${t.k}`} />{t.label}</label>)}</div>
      {d.admin && <div className="row mt-8" style={{ gap: 6 }}><button className="btn primary sm" onClick={save} data-testid="cc8-rules-save">저장</button><button className="btn sm" onClick={() => setF(JSON.parse(JSON.stringify(d.defaults)))}>기본값으로</button></div>}
      {d.at && <div className="small muted mt-4">마지막 변경 {String(d.at).slice(0, 16).replace('T', ' ')} · {d.by}</div>}
    </div>
  );
}

// ═════════ 외부 동향: 요약 · 법령·정책 관제(8-G) · 산업재해 분석(8-H) ═════════
const TREND_VIEWS = [['summary', '동향 요약'], ['law', '법령·정책 관제'], ['incident', '산업재해 분석']];
export function TrendsHub({ period, store }) {
  const { query } = useRoute(); const view = TREND_VIEWS.some(([k]) => k === query.view) ? query.view : 'summary';
  return (<>
    <SubNav items={TREND_VIEWS} cur={view} base="/command?tab=trends" testid="cc8-tv" />
    {view === 'summary' && <TrendsTab period={period} />}
    {view === 'law' && <LawView />}
    {view === 'incident' && <IncidentView store={store} />}
  </>);
}
function Deadlines({ dl }) {
  if (!dl) return <span className="small muted">-</span>;
  return <span className="small">{dl.legal ? <>법정 {fmtDate(dl.legal.date)}<span className="muted">({dl.legal.basis})</span></> : '법정 기한 없음'} · {dl.manager ? <>관리자 {fmtDate(dl.manager.date)}<span className="muted">({dl.manager.basis})</span></> : '관리자 기한 없음'} · <span className="muted">AI 권장: 별도</span></span>;
}
function LawView() {
  const { d, error, busy, load } = useLoad('/api/cc8/law');
  const [v, setV] = useState('upcoming30'); const [open, setOpen] = useState(null); const [det, setDet] = useState(null);
  useEffect(() => { if (!open) { setDet(null); return; } api.get(`/api/cc8/law/${open}`).then(setDet).catch((e) => setDet({ error: e.message })); }, [open]);
  if (!d) return <State d={d} error={error} busy={busy} load={load} />;
  const rows = d.lists[v] || [];
  return (
    <section data-testid="cc8-law">
      <div className="card card-b mb-12">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{d.views.map(([k, l]) => <button key={k} className={`btn xs${v === k ? ' primary' : ''}`} onClick={() => setV(k)} data-testid={`cc8-lawview-${k}`}>{l} {d.counts[k]}</button>)}</div>
        <div className="small mt-8">진행 단계(법령 변경 {d.total.laws}건): {Object.entries(d.stages).filter(([, n]) => n).map(([s, n]) => `${s} ${n}`).join(' · ') || '등록 없음'}</div>
        <p className="small muted mt-4">{d.notice} 법정기한·관리자 지정기한·AI 권장기한은 서로 섞지 않습니다.</p>
      </div>
      <div className="card"><div className="tbl-wrap"><table className="tbl" data-testid="cc8-lawtable"><thead><tr><th>관리번호</th><th>제목</th><th>단계</th><th>모니터링 대상</th><th>기한(3종 구분)</th><th>검토</th></tr></thead>
        <tbody>{rows.map((r) => <React.Fragment key={`${r.type}${r.id}`}>
          <tr data-testid={`cc8-lawrow-${r.id}`}><td><A to={r.link}>{r.code}</A></td><td>{r.title} {['긴급', '중요'].includes(r.priority) && <Badge v={r.priority} />}{r.type === 'law_change' && <button className="btn xs" onClick={() => setOpen(open === r.id ? null : r.id)} data-testid={`cc8-lawopen-${r.id}`}>연결 자료</button>}</td>
            <td style={{ minWidth: 72 }}><span className="nowrap">{r.stage}</span>{r.stageManual && <span className="badge outline" title={`담당자 지정 — 근거: ${r.stageNote || ""}`} aria-label="담당자 지정" data-testid={`cc8-lawstage-manual-${r.id}`}>지정</span>}{r.effectiveAt && <div className="small muted">시행 {fmtDate(r.effectiveAt)}</div>}</td><td className="small">{r.target}</td><td><Deadlines dl={r.dl} /></td><td className="small">{r.reviewStatus || '-'}{r.applicability && <div className="muted">{r.applicability}</div>}</td></tr>
          {open === r.id && <tr><td colSpan={6}><LawDetail det={det} onStage={async (body) => { await api.put(`/api/cc8/law/${r.id}/stage`, body); setDet(await api.get(`/api/cc8/law/${r.id}`)); load(); }} /></td></tr>}
        </React.Fragment>)}</tbody></table></div>
        {!rows.length && <Empty>해당 자료가 없습니다.</Empty>}</div>
    </section>
  );
}
function LawStageEdit({ st, onStage }) {
  const [stage, setStage] = useState(st.manual || ''); const [note, setNote] = useState(st.note || ''); const [msg, setMsg] = useState('');
  const save = async (clear) => { setMsg(''); try { await onStage(clear ? { stage: '' } : { stage, note }); setMsg(clear ? '지정을 지웠습니다(자동 분류).' : '저장했습니다.'); if (clear) { setStage(''); setNote(''); } } catch (e) { setMsg(e.message); } };
  return (
    <div className="small" data-testid="cc8-lawstage"><b>진행 단계</b> {st.now}{st.manual ? <span className="muted"> (담당자 지정{st.by ? ` · ${st.by}` : ''}{st.at ? ` · ${fmtDate(st.at)}` : ''}{st.note ? ` · 근거: ${st.note}` : ''})</span> : <span className="muted"> (자동 분류)</span>}
      {st.canEdit && <div className="row mt-4" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input sm" style={{ width: 'auto' }} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="진행 단계 직접 지정" data-testid="cc8-lawstage-select"><option value="">자동 분류</option>{st.options.map((o) => <option key={o}>{o}</option>)}</select>
        <input className="input sm" style={{ minWidth: 220, flex: 1 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="근거(공식 발표·공문 등)" aria-label="지정 근거" data-testid="cc8-lawstage-note" maxLength={300} />
        <button className="btn xs primary" onClick={() => save(false)} disabled={!stage} data-testid="cc8-lawstage-save">단계 지정</button>
        {st.manual && <button className="btn xs" onClick={() => save(true)} data-testid="cc8-lawstage-clear">지정 지우기</button>}
        {msg && <span className="muted" data-testid="cc8-lawstage-msg">{msg}</span>}</div>}
      <div className="muted">{st.help}</div>
    </div>
  );
}
function LawDetail({ det, onStage }) {
  if (!det) return <span className="small muted">불러오는 중…</span>;
  if (det.error) return <span className="small">{det.error}</span>;
  const L = det.links; const list = (t, items) => <div className="small"><b>{t}</b> {items.length ? items.map((x) => <A key={x.id} to={x.link}>{x.code} {x.title} </A>) : <span className="muted">연결 없음</span>}</div>;
  return (
    <div className="cc8-lawdetail" data-testid="cc8-lawdetail">
      {det.stage && <LawStageEdit key={`${det.id}-${det.stage.manual}-${det.stage.at}`} st={det.stage} onStage={onStage} />}
      <div className="small"><b>변경 전후</b> {L.compare.before || L.compare.after ? <>개정 전: {L.compare.before.slice(0, 200) || '-'} / 개정 후: {L.compare.after.slice(0, 200) || '-'}</> : <span className="muted">{L.compare.compareNote || '비교 원문 없음'}</span>}</div>
      <div className="small"><b>공식 원문</b> {L.url ? <a href={L.url} target="_blank" rel="noreferrer noopener">원문 열기</a> : <span className="muted">등록 없음</span>}</div>
      <div className="small"><b>적용조건</b> {L.target || <span className="muted">등록 없음</span>} · <b>적용 예상 업종</b> {L.industries.join('·') || '미지정'} · <b>당사 적용</b> {L.applicability || '-'}{L.finalDecision ? `(최종 ${L.finalDecision})` : '(담당자 결정 전)'}</div>
      <div className="small"><b>담당자 확인사항</b> {L.prepNeeds || <span className="muted">없음</span>} · <b>기존 업무 영향</b> {L.impact || <span className="muted">없음</span>}</div>
      {list('교육자료', L.edu)}{list('점검표', L.checklists)}{list('위험성평가', L.ra)}{list('법규 이행', L.obligations)}{list('업무·일정', L.tasks)}
      <div className="small"><b>기한</b> <Deadlines dl={det.deadlines} /> <span className="muted">{det.deadlines.aiNote}</span></div>
      <div className="small muted">{det.notice}</div>
    </div>
  );
}
function IncidentView({ store }) {
  const [ind, setInd] = useState('');
  const { d, error, busy, load } = useLoad(`/api/cc8/incidents?${qs({ industry: ind })}`);
  const follow = async (c, kind) => {
    const titles = { check: `${c.type} 사고사례 관련 사업장 확인`, ra: `${c.type} 사고사례 위험성평가 재검토`, special: `${c.equipment || c.type} 유사설비 특별점검` };
    const id = await createTask(store, { title: `${titles[kind]} — ${c.code}`.slice(0, 200), cause: c.code, incidentRefs: [c.id], industries: c.industries }, [c.id]);
    if (id) { store.toast('업무를 등록했습니다(업무 자료함에 사례가 연결됩니다).'); navigate(`/tasks/${id}`); }
  };
  const types = d?.types || [];
  return (
    <section data-testid="cc8-incidents">
      <div className="card card-b mb-12">
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b>산업재해 분석</b>
          <select className="input sm" style={{ width: 'auto' }} value={ind} onChange={(e) => setInd(e.target.value)} data-testid="cc8-inc-industry" aria-label="업종 필터"><option value="">전체 업종</option><option>레미콘</option><option>석산</option><option>아스콘</option></select></div>
        <p className="small muted mt-4">{d?.notice}</p>
      </div>
      <State d={d} error={error} busy={busy} load={load} />
      {d && <>
        <div className="cc8-cards" data-testid="cc8-inc-total">
          {[['외부 수집 사례', d.totals.externalCases, `기사·자료 ${d.totals.externalArticles}건을 사례로 묶음`], ['사망 표기 사례', d.totals.deaths, '피해 항목에 사망이 적힌 사례'], ['부상 표기 사례', d.totals.injuries, `미기재 ${d.totals.unknownInjury}건`], ['당사 내부 사고', d.totals.internalCases, '사례 구분 = 당사 내부 사고']].map(([l, n, s]) => <div key={l} className="card cc8-card static"><div className="cc8-card-l">{l}</div><div className="cc8-card-v sm">{n}<small>건</small></div><div className="small muted">{s}</div></div>)}
        </div>
        {d.draft > 0 && <p className="small muted">검토 전(초안) 사례 {d.draft}건은 집계에서 뺐습니다.</p>}
        <div className="card mb-12"><div className="card-h"><h3>최근 30일 주요 사례</h3></div>
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>발생일</th><th>사례</th><th>유형</th><th>업종</th><th>기사</th><th>다음 업무</th></tr></thead><tbody>
            {d.recent.map((c) => <tr key={c.id} data-testid={`cc8-inc-row-${c.id}`}><td>{fmtDate(c.date)}</td><td><A to={c.link}>{c.code}</A> {c.title}<div className="small muted">{c.injury} · 원인 {c.causeStatus || '미기재'}</div></td><td>{c.type}</td><td className="small">{c.industries.join('·') || '-'}</td><td>{c.articles}</td>
              <td><div className="cc8-acts">{store.canEdit && <><button className="btn xs" onClick={() => follow(c, 'check')} data-testid={`cc8-inc-task-${c.id}-check`}>사업장 확인업무</button><button className="btn xs" onClick={() => follow(c, 'ra')}>위험성평가 재검토</button><button className="btn xs" onClick={() => follow(c, 'special')}>유사설비 특별점검</button></>}
                <A to={`/ppt/new?sources=${c.id}`}>교육자료</A> <A to={`/creative/new?sources=${c.id}`}>TBM·포스터·웹툰</A> <A to="/execreport/new">경영진 보고</A></div></td></tr>)}
          </tbody></table></div>{!d.recent.length && <Empty>최근 30일 수집 사례가 없습니다.</Empty>}</div>
        <div className="cc8-grid2">
          <div className="card"><div className="card-h"><h3>월별 사고유형 추이(수집 사례)</h3></div><div className="tbl-wrap"><table className="tbl small" data-testid="cc8-inc-monthly"><thead><tr><th>월</th><th>계</th>{types.map((t) => <th key={t}>{t}</th>)}</tr></thead>
            <tbody>{d.monthly.map((m) => <tr key={m.month}><td>{m.month}</td><td>{m.total}</td>{types.map((t) => <td key={t}>{m.byType[t] || ''}</td>)}</tr>)}</tbody></table></div></div>
          <div className="card"><div className="card-h"><h3>업종별 주요 사고유형</h3></div><ul className="cc8-items">{d.byIndustry.map((x) => <li key={x.industry}><b>{x.industry}</b> {x.cases}건 — {x.top.map((t) => `${t.k} ${t.n}`).join(', ') || '사례 없음'}</li>)}</ul>
            <h4 className="mt-8">설비별</h4><ul className="cc8-items">{d.byEquipment.map((x) => <li key={x.k}>{x.k} {x.n}</li>)}{!d.byEquipment.length && <li className="muted">설비 기재 사례 없음</li>}</ul>
            <h4 className="mt-8">반복 등장 기인물</h4><ul className="cc8-items">{d.agents.map((x) => <li key={x.k}>{x.k} {x.n}</li>)}{!d.agents.length && <li className="muted">2건 이상 반복된 기인물 없음</li>}</ul></div>
          <div className="card"><div className="card-h"><h3>최근 늘어난 보도(30일 비교)</h3></div><ul className="cc8-items">{d.increase.map((x) => <li key={x.type}>{x.type} {x.prev} → {x.cur}</li>)}{!d.increase.length && <li className="muted">늘어난 유형 없음</li>}</ul><div className="small muted">{d.increaseNote}</div>
            <h4 className="mt-8">계절별 주요 사례</h4><ul className="cc8-items">{d.seasonal.map((x) => <li key={x.k}>{x.k} {x.n}</li>)}{!d.seasonal.length && <li className="muted">해당 계절 사례 없음</li>}</ul><div className="small muted">{d.seasonNote}</div></div>
          <div className="card"><div className="card-h"><h3>관련 예방활동(공식 발표 예방대책)</h3></div><ul className="cc8-items">{d.prevention.map((p) => <li key={p.id}><A to={p.link}>{p.code}</A> {p.text}</li>)}{!d.prevention.length && <li className="muted">공식 예방대책이 등록된 사례 없음</li>}</ul></div>
          <div className="card" data-testid="cc8-inc-dup"><div className="card-h"><h3>동일 사고 의심(연결 필요)</h3></div><ul className="cc8-items">{d.dupSuspects.map((g, i) => <li key={i}>{g.map((c) => <A key={c.id} to={c.link}>{c.code} </A>)} <span className="small muted">{g[0].date}</span></li>)}{!d.dupSuspects.length && <li className="muted">없음</li>}</ul><div className="small muted">{d.dupNote}</div></div>
          <div className="card"><div className="card-h"><h3>당사 내부 사고</h3></div><ul className="cc8-items">{d.internal.map((c) => <li key={c.id}><A to={c.link}>{c.code}</A> {c.title} <span className="small muted">{c.date}</span></li>)}{!d.internal.length && <li className="muted">'당사 내부 사고'로 구분된 사례가 없습니다.</li>}</ul></div>
        </div>
      </>}
    </section>
  );
}

// ═════════ 위험성평가·교육(8-I·8-J) ═════════
const RE_VIEWS = [['ra', '위험성평가 통합'], ['edu', '연간 교육계획']];
export function RaEduTab({ store, sites }) {
  const { query } = useRoute(); const view = RE_VIEWS.some(([k]) => k === query.view) ? query.view : 'ra';
  return (<><SubNav items={RE_VIEWS} cur={view} base="/command?tab=raedu" testid="cc8-rv" />{view === 'ra' ? <RaView sites={sites} /> : <EduView store={store} />}</>);
}
const fr = (x) => (x.of ? `${x.recorded}/${x.of}` : '평가표 없음');
function RaView({ sites }) {
  const { d, error, busy, load } = useLoad(`/api/cc8/ra?${qs({ sites })}`);
  if (!d) return <State d={d} error={error} busy={busy} load={load} />;
  return (
    <section data-testid="cc8-ra">
      <div className="card card-b mb-12"><p className="small">{d.notice}</p>
        <div className="small">전체: 평가 자료 {d.totals.records}건 · 중요 위험요인(사내 최고 등급) {d.totals.important}건 · 감소대책 미완료 {d.totals.openMeasures}건 · 개선 후 잔여 위험 {d.totals.residual}건 · 근로자 참여 기록 {d.totals.participants.text} · 결과 공유 기록 {d.totals.share.text}</div>
        {!d.inspectOk && <div className="small muted">현장점검 자료를 읽지 못해 반복 지적 추천을 뺐습니다.</div>}</div>
      <div className="card mb-12"><div className="card-h"><h3>사업장별 평가 현황</h3><A to="/ra">위험성평가 화면</A></div>
        <div className="tbl-wrap"><table className="tbl" data-testid="cc8-ra-table"><thead><tr><th>사업장</th><th>평가 자료</th><th>올해</th><th>마지막 평가일</th><th>평가 구분</th><th>중요 위험요인</th><th>대책 미완료</th><th>근로자 참여 기록</th><th>결과 공유 기록</th><th>증빙 확인</th></tr></thead>
          <tbody>{d.sites.map((s) => <tr key={s.site} data-testid={`cc8-ra-site-${s.site}`}><td>{s.name}</td><td>{s.records || <span className="muted">기록 없음</span>}</td><td>{s.thisYear}</td><td>{s.lastEval ? fmtDate(s.lastEval) : '-'}</td>
            <td className="small">{Object.entries(s.kinds).map(([k, n]) => `${k} ${n}`).join(', ') || '-'}</td><td>{s.sheets ? s.important : '-'}{s.noBand ? <div className="small muted">등급 기준 없는 평가표 {s.noBand}</div> : null}</td><td>{s.sheets ? s.openMeasures : '-'}</td>
            <td>{fr(s.participants)}</td><td>{fr(s.share)}</td><td>{fr(s.evidence)}</td></tr>)}</tbody></table></div>
        {!!d.unevaluated.length && <p className="small">위험성평가 기록이 없는 사업장: {d.unevaluated.map((s) => s.name).join(', ')} — 평가가 필요 없다는 뜻이 아닙니다(확인 필요).</p>}</div>
      <div className="cc8-grid2">
        <div className="card" data-testid="cc8-ra-rec"><div className="card-h"><h3>재평가 검토 추천(규칙)</h3></div><ul className="cc8-items">{d.recs.map((r, i) => <li key={i} className={r.unavailable ? 'muted' : ''}><b>{r.kind}</b>{r.siteName && ` — ${r.siteName}`}{r.n ? ` ${r.n}건` : ''}<div className="small muted">{r.why}</div>{r.evidence.map((e) => <A key={e.id} to={e.link}>{e.label} </A>)}</li>)}</ul></div>
        <div className="card"><div className="card-h"><h3>공정별 평가 대상(평가표 행)</h3></div><ul className="cc8-items">{d.processes.map((p) => <li key={p.k}>{p.k} {p.n}</li>)}{!d.processes.length && <li className="muted">평가표 행 없음</li>}</ul></div>
        <div className="card" data-testid="cc8-ra-cert"><div className="card-h"><h3>인정·재인정</h3><A to="/certs/hub">인정심사 화면</A></div><ul className="cc8-items">{d.certs.map((c) => <li key={c.id}><A to={c.link}>{c.code}</A> {c.title} <span className="small muted">{c.status} · 만료 {c.validUntil ? `${fmtDate(c.validUntil)}(D${c.left >= 0 ? '-' : '+'}${Math.abs(c.left)})` : '미입력'}</span></li>)}{!d.certs.length && <li className="muted">인정심사 기록 없음</li>}</ul></div>
      </div>
    </section>
  );
}
const blankPlan = (year) => ({ year, month: '', date: '', eduType: '정기안전보건교육', targets: [], topic: '', hours: '', status: '계획', site: '', materials: [], owner: '', legalBasis: '', note: '', reason: '' });
function EduView({ store }) {
  const [year, setYear] = useState(Number(kstToday().slice(0, 4)));
  const { d, error, busy, load } = useLoad(`/api/cc8/edu?year=${year}`);
  const [f, setF] = useState(null); const [held, setHeld] = useState(null); const [cand, setCand] = useState(null);
  const mats = useMemo(() => [...store.list('ppt'), ...store.list('content'), ...store.list('creative')].filter((r) => !r.deletedAt), [store]);
  const save = async () => {
    const body = { ...f, month: f.month === '' ? null : Number(f.month), hours: f.hours === '' ? null : Number(f.hours), site: f.site || null };
    try { if (f.id) await api.put(`/api/cc8/edu/${f.id}`, body); else await api.post('/api/cc8/edu', body); setF(null); store.toast('교육계획을 저장했습니다.'); load(); } catch (e) { store.toast(e.message, 'error'); }
  };
  const saveHeld = async () => { try { await api.put(`/api/cc8/edu/${held.id}/held`, held); setHeld(null); store.toast('실시 기록을 저장했습니다.'); load(); } catch (e) { store.toast(e.message, 'error'); } };
  const del = async (p) => { const reason = window.prompt('삭제 이유(기록이 남습니다)', ''); if (reason === null) return; try { await api.del(`/api/cc8/edu/${p.id}`, { reason }); load(); } catch (e) { store.toast(e.message, 'error'); } };
  const loadCand = async () => { try { setCand(await api.get(`/api/cc8/edu/candidates?year=${year}`)); } catch (e) { store.toast(e.message, 'error'); } };
  if (!d) return <State d={d} error={error} busy={busy} load={load} />;
  const S = d.summary;
  return (
    <section data-testid="cc8-edu">
      <div className="card card-b mb-12">
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b>연간 안전보건교육</b>
          <select className="input sm" style={{ width: 'auto' }} value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="cc8-edu-year" aria-label="연도">{[-1, 0, 1].map((k) => { const y = Number(kstToday().slice(0, 4)) + k; return <option key={y} value={y}>{y}년</option>; })}</select>
          <span style={{ flex: 1 }} />
          <button className="btn sm" onClick={loadCand} data-testid="cc8-edu-cand">교육주제 추천(규칙)</button>
          {d.canEdit && <button className="btn primary sm" onClick={() => setF(blankPlan(year))} data-testid="cc8-edu-new">교육계획 등록</button>}</div>
        <p className="small muted mt-4">{d.notice}</p>
      </div>
      <div className="cc8-cards">
        <div className="card cc8-card static" data-testid="cc8-edu-progress"><div className="cc8-card-l">교육진행률</div><div className="cc8-card-v sm">{S.progress.text}</div><div className="small muted">{S.progressNote}</div></div>
        <div className="card cc8-card static" data-testid="cc8-edu-prepared"><div className="cc8-card-l">교육자료 준비율</div><div className="cc8-card-v sm">{S.prepared.text}</div><div className="small muted">{S.preparedNote}</div></div>
        <div className="card cc8-card static"><div className="cc8-card-l">실시 기록</div><div className="cc8-card-v sm">{S.hoursHeld}<small>시간</small></div><div className="small muted">참석 {S.attendees}명(담당자 기록 합)</div></div>
        <div className="card cc8-card static"><div className="cc8-card-l">계획</div><div className="cc8-card-v sm">{S.plans}<small>건</small></div><div className="small muted">취소 {S.canceled}건 제외</div></div>
      </div>
      {cand && <div className="card card-b mb-12" data-testid="cc8-cands"><h4>교육주제 후보 <span className="small muted">{cand.note}</span></h4>
        <ul className="cc8-items">{cand.candidates.map((c, i) => <li key={c.topic} data-testid={`cc8-cand-${i}`}><b>{c.topic}</b> <span className="small muted">{c.eduType} · {c.basis}</span>{c.duplicate && <Badge cls="gray">계획에 비슷한 주제: {c.duplicate}</Badge>}
          {d.canEdit && <button className="btn xs" onClick={() => setF({ ...blankPlan(year), topic: c.topic, eduType: c.eduType, targets: ['사무직 외 근로자'] })} data-testid={`cc8-cand-add-${i}`}>계획에 추가</button>}</li>)}{!cand.candidates.length && <li className="muted">근거 자료가 있는 후보가 없습니다.</li>}</ul></div>}
      {f && <div className="card card-b mb-12" data-testid="cc8-edu-form"><h4>{f.id ? '교육계획 수정' : '교육계획 등록'}</h4>
        <div className="cc8-form">
          <label className="wide">교육 주제<input className="input" value={f.topic} maxLength={100} onChange={(e) => setF({ ...f, topic: e.target.value })} data-testid="cc8-edu-topic" /></label>
          <label>교육 유형<select className="input" value={f.eduType} onChange={(e) => setF({ ...f, eduType: e.target.value })} data-testid="cc8-edu-type">{d.types.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>교육 월<select className="input" value={f.month ?? ''} onChange={(e) => setF({ ...f, month: e.target.value })} data-testid="cc8-edu-month"><option value="">미정</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}월</option>)}</select></label>
          <label>교육 예정일<input className="input" type="date" value={f.date || ''} onChange={(e) => setF({ ...f, date: e.target.value, month: e.target.value ? Number(e.target.value.slice(5, 7)) : f.month })} data-testid="cc8-edu-date" /></label>
          <label>교육시간(시간)<input className="input" type="number" step="0.5" min="0" value={f.hours ?? ''} onChange={(e) => setF({ ...f, hours: e.target.value })} data-testid="cc8-edu-hours" /></label>
          <label>담당(부서·직책)<input className="input" value={f.owner} maxLength={50} onChange={(e) => setF({ ...f, owner: e.target.value })} /></label>
          <label>사업장<select className="input" value={f.site || ''} onChange={(e) => setF({ ...f, site: e.target.value ? Number(e.target.value) : '' })}><option value="">전사</option>{d.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>상태<select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="cc8-edu-status">{d.states.map((s) => <option key={s}>{s}</option>)}</select></label>
          <div className="wide small">교육 대상 {d.targets.map((t) => <label key={t} className="row" style={{ display: 'inline-flex', gap: 3, marginRight: 8 }}><input type="checkbox" checked={f.targets.includes(t)} onChange={(e) => setF({ ...f, targets: e.target.checked ? [...f.targets, t] : f.targets.filter((x) => x !== t) })} data-testid={`cc8-edu-target-${t}`} />{t}</label>)}</div>
          <label className="wide">법정교육 근거(관리자 확인)<input className="input" value={f.legalBasis} maxLength={200} placeholder="예: 공식 원문 확인 후 조문·시간 기재(확인 전이면 비워 둠)" onChange={(e) => setF({ ...f, legalBasis: e.target.value })} /></label>
          <label className="wide">교육자료 연결<select className="input" value="" onChange={(e) => e.target.value && setF({ ...f, materials: [...new Set([...f.materials, Number(e.target.value)])] })} data-testid="cc8-edu-material"><option value="">자료 선택(교육 PPT·콘텐츠·홍보물)</option>{mats.map((m) => <option key={m.id} value={m.id}>{m.code} {m.data.title} ({m.data.status || '-'})</option>)}</select>
            <span className="small">{f.materials.map((id) => { const m = store.get(id); return <span key={id} className="badge gray" style={{ marginRight: 4 }}>{m?.code || id} <button className="btn xs" onClick={() => setF({ ...f, materials: f.materials.filter((x) => x !== id) })} aria-label="연결 해제">×</button></span>; })}</span></label>
          <label className="wide">메모<input className="input" value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          {f.id && <label className="wide">변경 이유<input className="input" value={f.reason} maxLength={200} onChange={(e) => setF({ ...f, reason: e.target.value })} data-testid="cc8-edu-reason" /></label>}
        </div>
        <div className="small muted mt-4">자료 만들기: {d.outputs.map(([l, to]) => <A key={to} to={to}>{l} </A>)}</div>
        <div className="row mt-8" style={{ gap: 6 }}><button className="btn primary sm" onClick={save} data-testid="cc8-edu-save">저장</button><button className="btn sm" onClick={() => setF(null)}>취소</button></div></div>}
      {held && <div className="card card-b mb-12" data-testid="cc8-held-form"><h4>교육 실시 기록 — {held.topic}</h4><p className="small muted">실제로 실시한 교육만 기록합니다. 교육자료 제작·다운로드는 실시가 아닙니다.</p>
        <div className="cc8-form">
          <label>실시일<input className="input" type="date" max={kstToday()} value={held.at} onChange={(e) => setHeld({ ...held, at: e.target.value })} data-testid="cc8-held-at" /></label>
          <label>참석 인원<input className="input" type="number" min="1" value={held.count} onChange={(e) => setHeld({ ...held, count: e.target.value })} data-testid="cc8-held-count" /></label>
          <label>실시 시간(시간)<input className="input" type="number" step="0.5" min="0" value={held.hours} onChange={(e) => setHeld({ ...held, hours: e.target.value })} data-testid="cc8-held-hours" /></label>
          <label>강사<input className="input" value={held.instructor} maxLength={50} onChange={(e) => setHeld({ ...held, instructor: e.target.value })} /></label>
          <label className="wide">증빙자료(보관 위치·서명부 등)<input className="input" value={held.evidence} maxLength={500} onChange={(e) => setHeld({ ...held, evidence: e.target.value })} data-testid="cc8-held-evidence" /></label>
        </div>
        <div className="row mt-8" style={{ gap: 6 }}><button className="btn primary sm" onClick={saveHeld} data-testid="cc8-held-save">저장</button><button className="btn sm" onClick={() => setHeld(null)}>취소</button></div></div>}
      <div className="card"><div className="tbl-wrap"><table className="tbl" data-testid="cc8-edu-table"><thead><tr><th>월</th><th>주제</th><th>유형·대상</th><th>사업장</th><th>교육자료</th><th>상태</th><th>실시 기록</th><th /></tr></thead>
        <tbody>{d.plans.map((p) => <tr key={p.id} data-testid={`cc8-edu-row-${p.id}`}><td>{p.month ? `${p.month}월` : '미정'}{p.date && <div className="small muted">{fmtDate(p.date)}</div>}</td><td>{p.topic}{p.hours ? <div className="small muted">계획 {p.hours}시간</div> : null}{p.legalBasis && <div className="small muted">근거: {p.legalBasis}</div>}</td>
          <td className="small">{p.eduType}<div className="muted">{p.targets.join('·')}</div></td><td className="small">{p.siteName}</td>
          <td className="small">{p.materialsInfo.map((m) => (m.missing ? <span key={m.id} className="muted">삭제·권한 없음 </span> : <span key={m.id}>{m.code}({m.status || '-'}{m.ready ? '·준비됨' : ''}) </span>))}{!p.materialsInfo.length && <span className="muted">연결 없음</span>}</td>
          <td><Badge cls={p.state === '실시 완료' ? 'green' : p.state === '자료 준비 완료' ? 'blue' : 'gray'}><span data-testid={`cc8-edu-state-${p.id}`}>{p.state}</span></Badge></td>
          <td className="small">{p.held ? `${fmtDate(p.held.at)} · ${p.held.count}명 · ${p.held.hours}시간(${p.held.byName} 기록)` : <span className="muted">없음</span>}</td>
          <td><div className="cc8-acts">{d.canEdit && <><button className="btn xs" onClick={() => setF({ ...blankPlan(year), ...p, site: p.site || '', month: p.month ?? '', hours: p.hours ?? '', reason: '' })} data-testid={`cc8-edu-edit-${p.id}`}>수정</button>
            {p.state !== '취소' && !p.held && <button className="btn xs" onClick={() => setHeld({ id: p.id, topic: p.topic, at: '', count: '', hours: p.hours || '', instructor: '', evidence: '' })} data-testid={`cc8-edu-held-${p.id}`}>실시 기록</button>}
            <button className="btn xs" onClick={() => del(p)}>삭제</button></>}
            {!!p.revisions.length && <details><summary className="small">이력 {p.revisions.length}</summary><ul className="small">{p.revisions.map((r, i) => <li key={i}>{String(r.at).slice(0, 10)} {r.byName} — {Object.keys(r.changes).join(', ')}{r.reason ? `(${r.reason})` : ''}</li>)}</ul></details>}</div></td></tr>)}</tbody></table></div>
        {!d.plans.length && <Empty>{year}년 교육계획이 없습니다.</Empty>}</div>
      <div className="card mt-12"><div className="card-h"><h3>월별 계획·실시·자료 준비</h3></div><div className="tbl-wrap"><table className="tbl small"><thead><tr><th>월</th>{S.byMonth.map((m) => <th key={m.month}>{m.month}</th>)}</tr></thead>
        <tbody>{[['계획', 'plans'], ['실시', 'held'], ['자료 준비', 'ready']].map(([l, k]) => <tr key={k}><td>{l}</td>{S.byMonth.map((m) => <td key={m.month}>{m.plans ? m[k] : ''}</td>)}</tr>)}</tbody></table></div></div>
    </section>
  );
}
