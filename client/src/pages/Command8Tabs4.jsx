// 8단계 4차: 오늘의 업무 탭 안 '연간 업무계획'(8-K)·'업무지시 관제'(8-L) 보기, 경영진 보고 탭의 8-M 보고 바로 만들기.
// 수치는 서버 규칙 계산값(AI 호출 없음). 계획이 없으면 실적 0이 아니라 '계획 없음', 분모 0이면 비율을 내지 않는다.
// 안내문·공문은 규칙 기반 초안이며 이 화면에서 발송하지 않는다.
import React, { useEffect, useState } from 'react';
import { navigate, useRoute } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { Badge, Empty } from '../components/ui.jsx';
import { go, qs, useLoad, State, TodayTab } from './Command8Tabs.jsx';
import { InsightView, AskView } from './Command8Tabs5.jsx';

const OCC_CLS = { 완료: 'green', '진행 중': 'blue', 예정: 'gray', 보류: 'orange', '해당 없음': 'gray' };
const ORD_CLS = { 미확인: 'gray', 확인: 'blue', '진행 중': 'blue', 제출: 'indigo', 재제출: 'indigo', '검토 중': 'orange', 보완요청: 'orange', 승인: 'green', 완료: 'green', '해당 없음': 'gray' };
const rate = (v, note) => (v === null || v === undefined ? <span className="muted">{note || '산출 안 함'}</span> : `${v}%`);

export function WorkHub({ store, sites, work }) {
  const { query } = useRoute();
  const hq = !store.isSiteUser;
  const views = [['today', '오늘의 업무'], ['plan', '연간 업무계획'], ...(hq ? [['orders', '업무지시 관제']] : []), ['insight', '인사이트'], ['ask', '데이터 질문']]; // 8단계 5차 8-N·8-O
  const w = views.some(([k]) => k === query.w) ? query.w : 'today';
  return <div>
    <div className="row cc8-viewbar" role="tablist" data-testid="cc8-work">{views.map(([k, l]) => <button key={k} role="tab" aria-selected={w === k} className={`btn sm${w === k ? ' primary' : ''}`} data-testid={`cc8-work-${k}`} onClick={() => navigate(`/command?tab=today${k === 'today' ? '' : `&w=${k}`}`)}>{l}</button>)}</div>
    {w === 'today' && <TodayTab store={store} sites={sites} work={work} />}
    {w === 'plan' && <PlanView store={store} />}
    {w === 'orders' && hq && <OrdersView store={store} />}
    {w === 'insight' && <InsightView store={store} sites={sites} />}
    {w === 'ask' && <AskView store={store} sites={sites} />}
  </div>;
}

// ═════════ 8-K 연간 업무계획 ═════════
const EMPTY_FORM = { title: '', category: '', basis: '', cycle: '', startDate: '', dueDate: '', endDate: '', importance: '중', owner: '', coDept: '', procedure: '', needDocs: '', outputs: '', evidence: '', site: '', legalCycle: false, special: false, status: '계획', reason: '' };
function PlanView({ store }) {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [view, setView] = useState('month'); const [date, setDate] = useState(today);
  const [category, setCategory] = useState(''); const [kind, setKind] = useState(''); const [site, setSite] = useState('');
  const [form, setForm] = useState(null); const [occ, setOcc] = useState(null); const [cmp, setCmp] = useState(null); const [draft, setDraft] = useState(null);
  const { d, error, busy, load } = useLoad(`/api/cc8/plan?${qs({ year, view, date, category, kind, site })}`);
  if (!d) return <State error={error} busy={busy} d={d} load={load} />;
  const m = d.meta;
  const call = async (fn, ok) => { try { const r = await fn(); if (ok) store.toast(typeof ok === 'function' ? ok(r) : ok); load(); return r; } catch (e) { store.toast(e.message, 'error'); return null; } };
  const save = async () => {
    const body = { ...form, year, site: form.site === '' ? null : Number(form.site) };
    const r = await call(() => (form.id ? api.put(`/api/cc8/plan/${form.id}`, body) : api.post('/api/cc8/plan', body)), (x) => (x?.synced?.length ? `저장했습니다. 연결 업무 ${x.synced.length}건의 일정도 옮겼습니다.` : x?.reconfirm ? '저장했습니다. 법정 주기는 관리자 확정을 다시 받아야 합니다.' : '저장했습니다.'));
    if (r) setForm(null);
  };
  const edit = (it) => setForm({ ...EMPTY_FORM, ...it, site: it.site ?? '', reason: '' });
  const itemOf = (id) => d.items.find((x) => x.id === id);
  const s = d.summary;
  return <section className="card" data-testid="cc8-plan">
    <div className="card-h"><b>연간 안전보건 업무계획</b> <span className="small muted">{d.notice}</span></div>
    <div className="card-b">
      <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
        <select className="input sm" style={{ width: 'auto' }} value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="cc8-plan-year">{[year - 1, year, year + 1].map((y) => <option key={y} value={y}>{y}년</option>)}</select>
        {m.views.map(([k, l]) => <button key={k} className={`btn xs${view === k ? ' primary' : ''}`} data-testid={`cc8-plan-view-${k}`} onClick={() => setView(k)}>{l}</button>)}
        {view !== 'year' && <input type="date" className="input sm" style={{ width: 'auto' }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="기준일" />}
        <select className="input sm" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="업무구분"><option value="">업무구분 전체</option>{m.categories.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="input sm" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="계획 종류"><option value="">전체 업무</option><option value="repeat">반복업무</option><option value="special">일시적 특별업무</option></select>
        <select className="input sm" style={{ width: 'auto' }} value={site} onChange={(e) => setSite(e.target.value)} aria-label="사업장"><option value="">전사·사업장 전체</option>{!store.isSiteUser && <option value="hq">본사·전사 계획만</option>}{m.sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        {d.canEdit && <button className="btn xs primary" data-testid="cc8-plan-add" onClick={() => setForm({ ...EMPTY_FORM })}>계획 업무 추가</button>}
      </div>
      <div className="row mb-8 small" style={{ gap: 12, flexWrap: 'wrap' }} data-testid="cc8-plan-summary">
        <span>계획 업무 <b>{s.items}</b>건</span><span>기한 도래 회차 {s.due} · 완료 {s.done}</span><span>진행률 <b>{rate(s.rate, s.rateNote)}</b></span>
        <span style={{ color: s.late ? '#b91c1c' : undefined }}>기한 초과 {s.late}</span><span>남은 회차 {s.upcoming}</span>
        {s.unconfirmed > 0 && <Badge cls="orange">법정 주기 확정 전 {s.unconfirmed}</Badge>}{s.draft > 0 && <Badge cls="indigo">초안 {s.draft}</Badge>}
      </div>
      {form && <PlanForm form={form} setForm={setForm} meta={m} onSave={save} onCancel={() => setForm(null)} />}
      {occ && <OccForm occ={occ} onCancel={() => setOcc(null)} onSave={async (b) => { const r = await call(() => api.put(`/api/cc8/plan/${occ.id}/occ`, b), '회차 실적을 기록했습니다.'); if (r) setOcc(null); }} />}
      {view === 'year' ? <YearGrid grid={d.grid} /> : <PlanRows d={d} canEdit={d.canEdit} onOcc={setOcc} onEdit={(id) => edit(itemOf(id))}
        onTask={async (r) => { const x = await call(() => api.post(`/api/cc8/plan/${r.id}/task`, { key: r.key }), (y) => (y.existed ? '이미 연결된 업무가 있습니다.' : '업무를 만들어 연결했습니다.')); if (x?.task) store.sync(); }} />}
      {d.adhoc.length > 0 && <div className="small mt-8"><b>수시 업무</b>(회차 없음): {d.adhoc.map((a) => a.title).join(', ')}</div>}
      <details className="mt-8" data-testid="cc8-plan-items"><summary className="small">계획 업무 목록 {d.items.length}건(수정·법정 주기 확정)</summary>
        {d.items.length ? <div className="table-wrap"><table className="tbl compact cc8-wide"><thead><tr><th>업무명</th><th>업무구분</th><th>주기</th><th>시작~마감</th><th>사업장</th><th>담당</th><th>상태</th><th /></tr></thead>
          <tbody>{d.items.map((it) => <tr key={it.id} data-testid="cc8-plan-item"><td>{it.title}{it.special && <Badge cls="indigo">특별</Badge>}{it.draft && <Badge cls="indigo">초안</Badge>}{(it.advice || []).length > 0 && <div className="small muted">권장: {it.advice.join(' / ')}</div>}</td>
            <td>{it.category}</td><td>{it.cycle} <span className="small muted">({it.occCount}회)</span></td><td>{it.startDate || '-'} ~ {it.dueDate || '-'}</td><td>{it.siteName}</td><td>{it.owner || '-'}</td>
            <td>{it.status}{it.legalCycle && (it.cycleOk ? <Badge cls="green" title={it.cycleConfirmed?.basis}>법정 주기 확정</Badge> : <Badge cls="orange">법정 주기 확정 전</Badge>)}</td>
            <td className="nowrap">{d.canEdit && <button className="btn xs" onClick={() => edit(it)}>수정</button>}
              {d.canEdit && it.draft && <button className="btn xs" data-testid="cc8-plan-confirm-draft" onClick={() => call(() => api.put(`/api/cc8/plan/${it.id}`, { draft: false, reason: '초안 확정' }), '계획을 확정했습니다.')}>초안 확정</button>}
              {d.isAdmin && it.legalCycle && !it.cycleOk && <button className="btn xs" data-testid="cc8-plan-confirm-cycle" onClick={async () => { const basis = window.prompt('법정 주기 확정 근거(법령·조문·사내 기준)', it.basis || ''); if (basis !== null) call(() => api.put(`/api/cc8/plan/${it.id}/confirm-cycle`, { basis }), '법정 주기를 확정했습니다.'); }}>주기 확정</button>}
              {d.canEdit && <button className="btn xs" onClick={async () => { if (await store.confirm(`'${it.title}' 계획을 삭제할까요? 연결된 업무는 그대로 남습니다.`)) call(() => api.del(`/api/cc8/plan/${it.id}`), '삭제했습니다.'); }}>삭제</button>}</td></tr>)}</tbody></table></div>
          : <Empty icon="🗓">{year}년 계획 업무가 없습니다. 계획이 없으면 실적은 0이 아니라 '계획 없음'으로 봅니다.</Empty>}
      </details>
      <details className="mt-8" data-testid="cc8-plan-compare" onToggle={(e) => { if (e.target.open && !cmp) api.get(`/api/cc8/plan/compare?year=${year}`).then(setCmp).catch((x) => store.toast(x.message, 'error')); }}>
        <summary className="small">계획 대비 실적·다음 연도 계획 초안</summary>
        {!cmp ? <div className="small muted">불러오는 중…</div> : <div>
          <div className="small mb-8">{cmp.until}까지 · 계획 {cmp.total.planned}회 · 완료 {cmp.total.done}회(기한 후 {cmp.total.lateDone}) · 미완료 {cmp.total.missed}회 · 계획 대비 {rate(cmp.total.rate, '대상 없음(분모 0)')} <span className="muted">— {cmp.note}</span></div>
          {cmp.rows.length > 0 && <div className="table-wrap"><table className="tbl compact cc8-wide"><thead><tr><th>업무</th><th>주기</th><th>계획</th><th>완료</th><th>기한 후</th><th>미완료</th><th>권장사항(규칙 기반)</th></tr></thead>
            <tbody>{cmp.rows.map((r) => <tr key={r.id}><td>{r.title}</td><td>{r.cycle}</td><td>{r.planned}</td><td>{r.done}</td><td>{r.lateDone}</td><td>{r.missed}</td><td className="small">{r.advice.join(' / ')}</td></tr>)}</tbody></table></div>}
          {d.canEdit && <div className="row mt-8" style={{ gap: 6 }}>
            <button className="btn xs" data-testid="cc8-plan-next-preview" onClick={async () => { const r = await call(() => api.post('/api/cc8/plan/next-year', { year, preview: true })); if (r) setDraft(r); }}>{year + 1}년 계획 초안 미리보기</button>
            {draft && <button className="btn xs primary" data-testid="cc8-plan-next-run" disabled={!draft.create} onClick={async () => { const r = await call(() => api.post('/api/cc8/plan/next-year', { year, preview: false }), (x) => `${x.year}년 초안 ${x.created}건을 만들었습니다(건너뜀 ${x.skipped}).`); if (r) setDraft(null); }}>초안 {draft.create}건 만들기</button>}
          </div>}
          {draft && <div className="small mt-8" data-testid="cc8-plan-next-list">{draft.note} — {draft.drafts.map((x) => `${x.title}${x.exists ? '(이미 있음)' : ''}`).join(', ')}</div>}
        </div>}
      </details>
    </div>
  </section>;
}
function YearGrid({ grid }) {
  if (!grid?.length) return <Empty icon="🗓">이 연도에 회차가 있는 계획이 없습니다.</Empty>;
  return <div className="table-wrap"><table className="tbl compact cc8-wide" data-testid="cc8-plan-grid"><thead><tr><th>업무구분</th>{Array.from({ length: 12 }, (_, i) => <th key={i}>{i + 1}월</th>)}</tr></thead>
    <tbody>{grid.map((g) => <tr key={g.category}><td>{g.category}</td>{g.months.map((x, i) => <td key={i} className="small" title="완료/회차(기한 초과)">{x.total ? <>{x.done}/{x.total}{x.late > 0 && <span style={{ color: '#b91c1c' }}> ·{x.late}</span>}</> : ''}</td>)}</tr>)}</tbody></table>
    <div className="small muted">칸 = 완료 회차/전체 회차(마감 월 기준), 빨간 숫자 = 기한 초과</div></div>;
}
function PlanRows({ d, canEdit, onOcc, onEdit, onTask }) {
  if (!d.rows.length) return <Empty icon="🗓">{d.range.from} ~ {d.range.to}에 해당하는 계획 회차가 없습니다.</Empty>;
  return <div className="table-wrap"><table className="tbl compact cc8-wide" data-testid="cc8-plan-rows"><thead><tr><th>마감</th><th>업무</th><th>구분</th><th>사업장</th><th>담당</th><th>상태</th><th>연결 업무</th><th /></tr></thead>
    <tbody>{d.rows.map((r) => <tr key={`${r.id}|${r.key}`} data-testid="cc8-plan-row"><td className="nowrap">{r.due}{r.start !== r.due && <div className="small muted">시작 {r.start}</div>}</td>
      <td>{r.title} <span className="small muted">{r.cycle}{r.n > 1 || r.cycle !== '1회' ? ` ${r.n}회차` : ''}</span>{r.carry && <Badge cls="red">지난 회차</Badge>}{r.draft && <Badge cls="indigo">초안</Badge>}{!r.cycleOk && <Badge cls="orange">법정 주기 확정 전</Badge>}</td>
      <td className="small">{r.category}</td><td className="small">{r.siteName}</td><td className="small">{r.owner || '-'}</td>
      <td><Badge cls={OCC_CLS[r.state] || 'gray'}>{r.state}</Badge>{r.late && <Badge cls="red">기한 초과</Badge>}{r.lateDone && <Badge cls="orange">기한 후 완료</Badge>}{r.source && <div className="small muted">{r.source}</div>}</td>
      <td className="small">{r.task ? <a href={`/tasks/${r.task.id}`} onClick={go(`/tasks/${r.task.id}`)}>{r.task.code}</a> : '-'}</td>
      <td className="nowrap">{canEdit && <button className="btn xs" data-testid="cc8-plan-occ" onClick={() => onOcc({ id: r.id, key: r.key, title: r.title, due: r.due })}>실적 기록</button>}
        {canEdit && !r.task && r.cycleOk && !r.draft && <button className="btn xs" data-testid="cc8-plan-task" onClick={() => onTask(r)}>업무 만들기</button>}
        {canEdit && <button className="btn xs" onClick={() => onEdit(r.id)}>계획 수정</button>}</td></tr>)}</tbody></table></div>;
}
const L = ({ label, children, wide }) => <label className={`small${wide ? ' cc8-span2' : ''}`}><div className="label">{label}</div>{children}</label>;
function PlanForm({ form, setForm, meta, onSave, onCancel }) {
  const f = (k) => ({ value: form[k] ?? '', onChange: (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }) });
  return <div className="card card-b mb-8" data-testid="cc8-plan-form"><b>{form.id ? '계획 업무 수정' : '계획 업무 추가'}</b>
    <div className="cc8-grid2 mt-8">
      <L label="업무명 *" wide><input className="input" maxLength={120} {...f('title')} data-testid="cc8-plan-f-title" /></L>
      <L label="업무구분 *"><select className="input" {...f('category')} data-testid="cc8-plan-f-category"><option value="">선택</option>{meta.categories.map((c) => <option key={c}>{c}</option>)}</select></L>
      <L label="수행주기 *"><select className="input" {...f('cycle')} data-testid="cc8-plan-f-cycle"><option value="">선택</option>{meta.cycles.map((c) => <option key={c}>{c}</option>)}</select></L>
      <L label="시작일(첫 회차)"><input type="date" className="input" {...f('startDate')} data-testid="cc8-plan-f-start" /></L>
      <L label="마감일(첫 회차)"><input type="date" className="input" {...f('dueDate')} data-testid="cc8-plan-f-due" /></L>
      <L label="반복 종료일(비우면 연말)"><input type="date" className="input" {...f('endDate')} /></L>
      <L label="중요도"><select className="input" {...f('importance')}>{meta.importance.map((c) => <option key={c}>{c}</option>)}</select></L>
      <L label="사업장(비우면 본사·전사)"><select className="input" {...f('site')}><option value="">본사·전사</option>{meta.sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></L>
      <L label="담당자(부서·직책)"><input className="input" maxLength={60} {...f('owner')} /></L>
      <L label="협조부서"><input className="input" maxLength={100} {...f('coDept')} /></L>
      <L label="관련 근거(법령·사내 기준)" wide><input className="input" maxLength={300} {...f('basis')} /></L>
      <L label="처리절차" wide><textarea className="input" rows={2} maxLength={2000} {...f('procedure')} /></L>
      <L label="필요자료"><input className="input" maxLength={1000} {...f('needDocs')} /></L>
      <L label="결과물"><input className="input" maxLength={500} {...f('outputs')} /></L>
      <L label="증빙자료"><input className="input" maxLength={500} {...f('evidence')} /></L>
      <L label="계획 상태"><select className="input" {...f('status')}>{meta.itemStates.map((c) => <option key={c}>{c}</option>)}</select></L>
      <label className="small"><input type="checkbox" checked={!!form.legalCycle} onChange={f('legalCycle').onChange} data-testid="cc8-plan-f-legal" /> 법정 업무주기(관리자 확정 후 업무 생성)</label>
      <label className="small"><input type="checkbox" checked={!!form.special} onChange={f('special').onChange} disabled={form.cycle !== '1회'} /> 일시적 특별업무(1회)</label>
      {form.id && <L label="변경 사유" wide><input className="input" maxLength={200} {...f('reason')} /></L>}
    </div>
    <div className="small muted mt-8">일정을 바꾸면 연결된 미완료 업무 중 일정을 따로 바꾸지 않은 업무의 기한도 함께 옮깁니다(캘린더에 반영). 법정 주기 업무의 일정·주기를 바꾸면 관리자 확정을 다시 받습니다.</div>
    <div className="row mt-8" style={{ gap: 6 }}><button className="btn sm primary" data-testid="cc8-plan-save" onClick={onSave}>저장</button><button className="btn sm" onClick={onCancel}>취소</button></div>
  </div>;
}
function OccForm({ occ, onSave, onCancel }) {
  const [b, setB] = useState({ key: occ.key, status: '완료', doneAt: '', note: '' });
  return <div className="card card-b mb-8" data-testid="cc8-plan-occform"><b>회차 실적 기록</b> <span className="small">{occ.title} · 마감 {occ.due}</span>
    <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
      <select className="input sm" style={{ width: 'auto' }} value={b.status} onChange={(e) => setB({ ...b, status: e.target.value })} data-testid="cc8-plan-occ-status">{['완료', '진행 중', '보류', '해당 없음'].map((x) => <option key={x}>{x}</option>)}<option value="">기록 지우기</option></select>
      {b.status === '완료' && <input type="date" className="input sm" style={{ width: 'auto' }} value={b.doneAt} onChange={(e) => setB({ ...b, doneAt: e.target.value })} aria-label="실제 완료일" data-testid="cc8-plan-occ-done" />}
      <input className="input sm" style={{ minWidth: 220 }} placeholder="메모·사유(보류·해당 없음은 필수)" maxLength={500} value={b.note} onChange={(e) => setB({ ...b, note: e.target.value })} />
      <button className="btn sm primary" data-testid="cc8-plan-occ-save" onClick={() => onSave(b)}>저장</button><button className="btn sm" onClick={onCancel}>취소</button>
    </div><div className="small muted">완료는 실제 수행한 날짜가 있어야 기록됩니다(계획만으로 완료 처리하지 않음).</div></div>;
}

// ═════════ 8-L 업무지시 관제 ═════════
function OrdersView({ store }) {
  const { query } = useRoute();
  const [filter, setFilter] = useState('');
  const id = Number(query.order) || null;
  const { d, error, busy, load } = useLoad(`/api/cc8/orders?${qs({ filter })}`);
  if (id) return <OrderDetail store={store} id={id} />;
  if (!d) return <State error={error} busy={busy} d={d} load={load} />;
  return <section className="card" data-testid="cc8-orders">
    <div className="card-h"><b>업무지시 관제</b> <span className="small muted">{d.notice}</span></div>
    <div className="card-b">
      <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
        {[['', '전체'], ['open', '진행 중'], ['review', '검토 대기 있음'], ['late', '기한 초과 있음']].map(([k, l]) => <button key={k} className={`btn xs${filter === k ? ' primary' : ''}`} onClick={() => setFilter(k)} data-testid={`cc8-orders-f-${k || 'all'}`}>{l}</button>)}
        {store.canGo('/tasks/new') && <a className="btn xs" href="/tasks/new" onClick={go('/tasks/new')}>업무지시 등록(업무 → 사업장 배정)</a>}
      </div>
      {d.orders.length ? <div className="table-wrap"><table className="tbl compact cc8-wide"><thead><tr><th>업무지시</th><th>유형</th><th>제출기한</th><th>대상</th><th>미확인</th><th>미제출</th><th>검토 대기</th><th>완료</th><th>기한 초과</th><th>완료율</th></tr></thead>
        <tbody>{d.orders.map((o) => <tr key={o.id} data-testid="cc8-order-row"><td><a href={`/command?tab=today&w=orders&order=${o.id}`} onClick={go(`/command?tab=today&w=orders&order=${o.id}`)}>{o.code}</a> {o.title}</td><td className="small">{o.orderKind || '-'}</td><td>{o.dueAt || '-'}</td>
          <td>{o.summary.total}</td><td>{o.summary.unconfirmed}</td><td>{o.summary.unsubmitted}</td><td>{o.summary.reviewWait}</td><td>{o.summary.by['완료']}</td><td style={{ color: o.summary.late ? '#b91c1c' : undefined }}>{o.summary.late}</td><td>{rate(o.summary.rate, o.summary.rateNote)}</td></tr>)}</tbody></table></div>
        : <Empty icon="📋">업무지시가 없습니다. 업무를 만든 뒤 업무 화면의 '사업장 배정'으로 여러 사업장에 지시하면 여기에서 사업장별 처리상태를 봅니다.</Empty>}
      {d.byAssignee?.length > 0 && <AssigneeStats list={d.byAssignee} note={d.byAssigneeNotice} testid="cc8-orders-assignee" />}
    </div></section>;
}
// 8.5 L1 담당자별 통계(사업장 업무의 업무 담당자 기준)
function AssigneeStats({ list, note, testid }) {
  return <div className="mt-12" data-testid={testid}><b className="small">담당자별 처리현황</b> <span className="small muted">{note}</span>
    <div className="table-wrap mt-4"><table className="tbl compact"><thead><tr><th>업무 담당자</th><th>사업장 업무</th>{list[0].orders !== undefined && <th>업무지시</th>}<th>완료</th><th>검토 대기</th><th>미제출</th><th>기한 초과</th><th>완료율</th></tr></thead>
      <tbody>{list.map((g) => <tr key={g.key || '-'} data-testid="cc8-assignee-row"><td>{g.name}</td><td>{g.total}</td>{list[0].orders !== undefined && <td>{g.orders}</td>}<td>{g.done}</td><td>{g.reviewWait}</td><td>{g.unsubmitted}</td><td style={{ color: g.late ? '#b91c1c' : undefined }}>{g.late}</td><td>{rate(g.rate, g.rateNote)}</td></tr>)}</tbody></table></div></div>;
}
// 8.5 L1 사업장 제출 첨부 묶음 다운로드(한 번에 묶는 크기 상한을 넘으면 사업장별로 나눠 받음)
function OrderFiles({ id, code, store }) {
  const [f, setF] = useState(null); const [site, setSite] = useState(''); const [busy, setBusy] = useState(false);
  const open = async () => { try { setF(await api.get(`/api/cc8/orders/${id}/files`)); } catch (e) { store.toast(e.message, 'error'); } };
  if (!f) return <button className="btn xs" data-testid="cc8-order-files" onClick={open}>제출 첨부 묶음</button>;
  const shown = site ? f.files.filter((x) => x.site === site) : f.files; const size = shown.reduce((n, x) => n + x.size, 0); const over = size > f.zipMax;
  const zip = async () => { setBusy(true); try { const b = await api.blob('POST', `/api/cc8/orders/${id}/files/zip`, { fileIds: shown.map((x) => x.id) }); download(b, `${code}_업무지시_제출자료${site ? `_${site}` : ''}.zip`); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  return <div className="card card-b mt-8" data-testid="cc8-order-filebox"><div className="small"><b>사업장 제출 첨부</b> {f.total}개 · {(f.size / 1e6).toFixed(1)}MB <span className="muted">{f.notice}</span></div>
    {f.total ? <><div className="row mt-4" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <select className="input sm" style={{ width: 'auto' }} value={site} onChange={(e) => setSite(e.target.value)} aria-label="사업장 선택" data-testid="cc8-order-files-site"><option value="">전체 사업장</option>{f.sites.map((x) => <option key={x}>{x}</option>)}</select>
      <button className="btn xs primary" disabled={busy || over || !shown.length} onClick={zip} data-testid="cc8-order-files-zip">{busy ? '묶는 중…' : `${shown.length}개 묶어 받기(${(size / 1e6).toFixed(1)}MB)`}</button>
      {over && <span className="small" style={{ color: '#b91c1c' }} data-testid="cc8-order-files-over">한 번에 받을 수 있는 크기를 넘습니다. 사업장을 골라 나눠 받으세요.</span>}</div>
      <ul className="small mt-4">{shown.slice(0, 50).map((x) => <li key={x.id}>{x.site} · {x.name}{x.version ? ` (제출 ${x.version}판)` : ''} · {(x.size / 1024).toFixed(0)}KB</li>)}{shown.length > 50 && <li className="muted">외 {shown.length - 50}개</li>}</ul></>
      : <div className="small muted mt-4">사업장 업무에 첨부된 파일이 없습니다.</div>}</div>;
}
function OrderDetail({ store, id }) {
  const [filter, setFilter] = useState('all');
  const { d, error, busy, load } = useLoad(`/api/cc8/orders/${id}?${qs({ filter })}`);
  const [due, setDue] = useState({ dueAt: '', reason: '', pick: [] }); const [draft, setDraft] = useState(null);
  useEffect(() => { setDraft(null); }, [id]);
  if (!d) return <State error={error} busy={busy} d={d} load={load} />;
  const o = d.order; const s = d.summary;
  const call = async (fn, ok) => { try { const r = await fn(); if (ok) store.toast(typeof ok === 'function' ? ok(r) : ok); load(); store.sync(); return r; } catch (e) { store.toast(e.message, 'error'); return null; } };
  const blob = async (path, name, open) => { try { const b = await api.blob('GET', path); if (open) { const u = URL.createObjectURL(b); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); } else download(b, name); } catch (e) { store.toast(e.message, 'error'); } };
  return <section className="card" data-testid="cc8-order">
    <div className="card-h"><a href="/command?tab=today&w=orders" onClick={go('/command?tab=today&w=orders')}>← 업무지시 목록</a> <b>{o.code} {o.title}</b> {o.orderKind && <Badge cls="indigo">{o.orderKind}</Badge>}</div>
    <div className="card-b">
      <div className="small mb-8">제출기한 {o.dueAt || '-'} · 업무배경 {o.background || '-'}{o.submitForm && ` · 제출양식 ${o.submitForm}`}{o.mustCheck && ` · 필수 확인 ${o.mustCheck}`} · <a href={`/tasks/${o.id}`} onClick={go(`/tasks/${o.id}`)}>공통 업무 열기(첨부·관련자료 일괄 다운로드)</a></div>
      <div className="row mb-8 small" style={{ gap: 10, flexWrap: 'wrap' }} data-testid="cc8-order-summary">
        <span>대상 <b>{s.total}</b></span>{d.states.map((k) => s.by[k] ? <span key={k}><Badge cls={ORD_CLS[k]}>{k}</Badge> {s.by[k]}</span> : null)}
        <span style={{ color: s.late ? '#b91c1c' : undefined }}>기한 초과 {s.late}</span><span>완료율 {rate(s.rate, s.rateNote)}</span>
      </div>
      <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }}>
        {d.filters.map(([k, l]) => <button key={k} className={`btn xs${filter === k ? ' primary' : ''}`} onClick={() => setFilter(k)} data-testid={`cc8-order-f-${k}`}>{l}</button>)}
        <button className="btn xs" data-testid="cc8-order-xlsx" onClick={() => blob(`/api/cc8/orders/${id}/xlsx`, `${o.code}_업무지시_처리현황.xlsx`)}>처리현황 Excel</button>
        <button className="btn xs" data-testid="cc8-order-report" onClick={() => blob(`/api/cc8/orders/${id}/report`, '', true)}>처리결과 종합보고서</button>
        <OrderFiles id={id} code={o.code} store={store} />
        {d.canEdit && s.by['제출'] + s.by['재제출'] > 0 && <button className="btn xs" data-testid="cc8-order-reviewall" onClick={() => call(() => api.post(`/api/cc8/orders/${id}/review-all`, {}), (r) => `제출 ${r.moved}건을 본사 검토 중으로 바꿨습니다.`)}>제출자료 일괄 확인</button>}
      </div>
      {d.rows.length ? <div className="table-wrap"><table className="tbl compact cc8-wide"><thead><tr><th>사업장</th><th>담당자</th><th>진행상태</th><th>기한</th><th>제출 판</th><th>최근 제출 내용</th><th>검토의견</th>{d.canEdit && <th>기한 변경</th>}</tr></thead>
        <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="cc8-order-site"><td><a href={`/tasks/${r.id}`} onClick={go(`/tasks/${r.id}`)}>{r.siteName}</a><div className="small muted">{r.code}</div></td><td className="small">{r.assignee || <span className="muted">미지정</span>}</td>
          <td><Badge cls={ORD_CLS[r.state] || 'gray'}>{r.state}</Badge>{r.late && <Badge cls="red">기한 초과 {r.lateDays}일</Badge>}</td><td>{r.dueAt || '-'}</td>
          <td>{r.versions ? <details><summary className="small">{r.versions}판</summary>{r.submissions.map((x) => <div key={x.version} className="small">v{x.version} {x.at.slice(0, 10)} {x.by}: {x.result}</div>)}</details> : '-'}</td>
          <td className="small">{r.submissions.slice(-1)[0]?.result || '-'}</td><td className="small">{r.reviews.map((x) => `${x.to}${x.note ? `: ${x.note}` : ''}`).join(' / ') || '-'}</td>
          {d.canEdit && <td><input type="checkbox" aria-label={`${r.siteName} 기한 변경 대상`} checked={due.pick.includes(r.site)} onChange={(e) => setDue({ ...due, pick: e.target.checked ? [...due.pick, r.site] : due.pick.filter((x) => x !== r.site) })} /></td>}</tr>)}</tbody></table></div>
        : <Empty icon="📋">조건에 맞는 사업장이 없습니다.</Empty>}
      {d.byAssignee?.length > 1 && <AssigneeStats list={d.byAssignee.map(({ orders, ...g }) => g)} note="이 업무지시의 사업장 업무 기준" testid="cc8-order-assignee" />}
      <div className="small muted mt-8">보완요청·승인(최종 완료)·검토의견은 각 사업장 업무 화면의 이행 절차에서 기록합니다(기록이 이력으로 남음).</div>
      {d.canEdit && <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="cc8-order-due">
        <b className="small">제출기한 변경</b><input type="date" className="input sm" style={{ width: 'auto' }} value={due.dueAt} onChange={(e) => setDue({ ...due, dueAt: e.target.value })} aria-label="새 제출기한" />
        <input className="input sm" style={{ minWidth: 200 }} placeholder="변경 사유(필수)" maxLength={200} value={due.reason} onChange={(e) => setDue({ ...due, reason: e.target.value })} />
        <button className="btn xs" onClick={() => call(() => api.put(`/api/cc8/orders/${id}/due`, { dueAt: due.dueAt, reason: due.reason, siteIds: due.pick }), (r) => `${r.changed}개 사업장 기한을 ${r.dueAt}로 바꿨습니다.`)}>{due.pick.length ? `선택 ${due.pick.length}곳 변경` : '진행 중 전체 변경'}</button>
      </div>}
      {d.canEdit && <div className="mt-8" data-testid="cc8-order-drafts"><b className="small">문서 초안</b> {d.drafts.map(([k, l]) => <button key={k} className="btn xs" data-testid={`cc8-order-draft-${k}`} onClick={async () => { try { setDraft(await api.post(`/api/cc8/orders/${id}/draft`, { kind: k })); } catch (e) { store.toast(e.message, 'error'); } }}>{l}</button>)}
        {draft && <div className="card card-b mt-8"><div className="small"><b>{draft.label}</b> · {draft.origin}{draft.needInput && <Badge cls="orange">[입력 필요] 항목 있음</Badge>}</div>
          <textarea className="input mt-8" rows={10} defaultValue={draft.text} key={draft.text} data-testid="cc8-order-draft-text" />
          <div className="small muted">{draft.notice}</div>
          <button className="btn xs mt-8" onClick={async () => { try { await navigator.clipboard.writeText(draft.text); store.toast('초안을 복사했습니다(발송은 담당자가 별도로).'); } catch { store.toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'error'); } }}>복사</button></div>}
      </div>}
    </div></section>;
}
