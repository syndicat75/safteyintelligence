// 8단계 2차: 종합상황실 탭(오늘의 업무·외부 동향·사업장 현황·현장점검 및 개선·성과 및 통계·경영진 보고).
// 모든 수치는 서버(/api/cc8/*)의 프로그램 계산값. AI 호출 없음. 자료가 없으면 0이 아니라 '자료 없음'으로 표시한다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { navigate } from '../store.jsx';
import { api } from '../api.js';
import { fmtDate, kstToday, entityPath } from '../util.js';
import { Badge, Empty, Spinner } from '../components/ui.jsx';

export const go = (to) => (e) => { e.preventDefault(); navigate(to); };
export const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k}=${encodeURIComponent(Array.isArray(v) ? v.join(',') : v)}`).join('&');

export function useLoad(url) {
  const [d, setD] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  // 응답 순서가 뒤바뀌어도(조건을 바꾼 직후 이전 조건의 응답이 늦게 도착) 마지막 요청의 결과만 반영한다
  const seq = useRef(0);
  const load = useCallback(async () => { const my = ++seq.current; setBusy(true); setError(''); try { const r = await api.get(url); if (my === seq.current) setD(r); } catch (e) { if (my === seq.current) setError(e.message); } finally { if (my === seq.current) setBusy(false); } }, [url]);
  useEffect(() => { load(); }, [load]);
  return { d, error, busy, load, setD };
}
export function State({ error, busy, d, load }) {
  if (error) return <div className="card cc8-error" role="alert">자료를 불러오지 못했습니다: {error} <button className="btn xs" onClick={load}>다시 시도</button></div>;
  if (!d || (busy && !d)) return <div className="card"><Spinner /> 불러오는 중…</div>;
  return null;
}
export const Links = ({ items, empty = '해당 자료가 없습니다.' }) => (items?.length ? <ul className="cc8-items">{items.map((r) => <li key={r.id}><a href={entityPath(r)} onClick={go(entityPath(r))}>{r.code}</a> {r.title} <span className="small muted">{[r.flow, r.priority, r.date && `시행 ${fmtDate(r.date)}${r.left != null ? `(D-${r.left})` : ''}`, r.due && `기한 ${fmtDate(r.due)}`].filter(Boolean).join(' · ')}</span></li>)}</ul> : <div className="small muted">{empty}</div>);

// ───────── 오늘의 업무: 8-C 일일 브리핑(분량·상태) ─────────
export function TodayTab({ store, sites, work }) {
  const [len, setLen] = useState(() => sessionStorage.getItem('cc8:len') || '3');
  const [done, setDone] = useState(false);
  const url = `/api/cc8/brief?${qs({ len, sites, done: done ? 1 : '' })}`;
  const { d, error, busy, load } = useLoad(url);
  useEffect(() => { sessionStorage.setItem('cc8:len', len); }, [len]);
  const setState = async (b, state, taskId) => {
    try { await api.put(`/api/cc8/brief/${b.id}`, { state, taskId }); load(); } catch (e) { store.toast(e.message, 'error'); }
  };
  const addTask = async (b) => {
    try {
      const r = await api.post('/api/records', { type: 'task', links: [b.id], data: { title: `확인: ${b.title}`.slice(0, 200), status: '미착수', startAt: kstToday(), priority: ['긴급', '중요'].includes(b.priority) ? b.priority : '일반', memo: `종합상황실 브리핑에서 등록\n근거: ${b.code} ${b.title}${b.action ? `\n자료에 적힌 확인사항: ${b.action}` : ''}` } });
      await setState(b, '업무등록', r.record.id); store.toast('업무를 등록했습니다.'); store.sync();
    } catch (e) {
      if (e.status === 409 && e.body?.duplicates?.[0]) { await setState(b, '업무등록', e.body.duplicates[0].id); store.toast('같은 업무가 이미 있어 그 업무로 연결했습니다.'); } else store.toast(e.message, 'error');
    }
  };
  return (
    <div className="cc8-grid">
      <section className="card" data-testid="cc8-daily" aria-label="일일 브리핑">
        <div className="card-h"><b>일일 브리핑</b>
          <select className="input sm" style={{ width: 'auto' }} value={len} onChange={(e) => setLen(e.target.value)} data-testid="cc8-len" aria-label="브리핑 분량">{(d?.lengths || [{ k: '1', label: '1분 요약' }, { k: '3', label: '3분 브리핑' }, { k: 'full', label: '상세 브리핑' }]).map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select>
          <label className="small"><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} data-testid="cc8-showdone" /> 처리한 항목도 보기</label>
        </div>
        <div className="card-b">
          <State error={error} busy={busy} d={d} load={load} />
          {d && <>
            <div className="small muted mb-8" data-testid="cc8-brief-meta">{d.note} · 전체 {d.total}건 · 확인완료·관심없음 {d.hiddenDone}건{d.newCount ? ` · 어제 이후 새 항목 ${d.newCount}건` : ''}</div>
            {d.items.length ? <ol className="cc8-brief">{d.items.map((b) => (
              <li key={b.id} data-testid={`cc8-daily-${b.id}`}>
                <div>{b.isNew && <Badge v="신규">신규</Badge>} <Badge>{b.kind}</Badge> {b.priority && <Badge v={b.priority} />} <a href={entityPath(b)} onClick={go(entityPath(b))}><b>{b.title}</b></a> {b.state && <span className="cc8-state" data-testid={`cc8-state-${b.id}`}>{b.state}</span>}</div>
                {len !== '1' && b.reasons?.length > 0 && <div className="small">선정 이유: {b.reasons.join(' · ')}</div>}
                {len !== '1' && b.summary && <div className="small">{b.summary}</div>}
                <div className="small muted">{[b.due && `관련 일자 ${fmtDate(b.due)}(법정·관리 기한은 원문 확인)`, b.action ? `자료에 적힌 확인사항: ${b.action}` : b.ruleAction && `권장 확인(규칙 안내): ${b.ruleAction}`, len === 'full' && b.impact && `영향도 ${b.impact.v}(${b.impact.by})`, len === 'full' && `근거 ${b.code}`].filter(Boolean).join(' · ')}</div>
                <div className="cc8-acts">
                  {['읽음', '확인완료', '보류', '추가검토', '관심없음'].map((s) => <button key={s} className={`btn xs${b.state === s ? ' primary' : ''}`} onClick={() => setState(b, b.state === s ? '' : s)} data-testid={`cc8-st-${b.id}-${s}`}>{s}</button>)}
                  {store.canEdit && (b.taskId ? <a className="small" href={`/tasks/${b.taskId}`} onClick={go(`/tasks/${b.taskId}`)}>등록한 업무 보기</a> : <button className="btn xs" onClick={() => addTask(b)} data-testid={`cc8-dtask-${b.id}`}>업무 등록</button>)}
                </div>
              </li>))}</ol> : <Empty icon="✅">{d.total ? '남은 항목이 없습니다(처리한 항목은 위 선택으로 다시 볼 수 있습니다).' : '새로 확인할 중요 자료가 없습니다.'}</Empty>}
            <div className="small muted mt-8">AI 요약 초안은 <a href="/briefing" onClick={go('/briefing')}>오늘의 브리핑</a> 화면에서 따로 봅니다(이 목록은 AI 호출 없이 만듭니다).</div>
          </>}
        </div>
      </section>
      <section className="card" aria-label="오늘 처리할 업무">
        <div className="card-h"><b>오늘 처리할 업무</b></div>
        <div className="card-b">{(work || []).map((g) => <details key={g.label} className="cc8-work" open={g.value > 0 && g.value <= 5}><summary>{g.label} <b>{g.value}</b>건</summary><Links items={g.items} /></details>)}</div>
      </section>
    </div>
  );
}

// ───────── 외부 동향 ─────────
export function TrendsTab({ period }) {
  const { d, error, busy, load } = useLoad(`/api/cc8/trends?${qs({ period })}`);
  return <><State error={error} busy={busy} d={d} load={load} />{d && <div data-testid="cc8-trends">
    <section className="cc8-cards">
      {[['새 법령 변경', d.law.newCount, '기간 안 등록'], ['미검토 법령 변경', d.law.unreviewed, '검토 완료 전(전체 기간)'], ['30일 이내 시행', d.law.in30, '조문별 시행일 포함'], ['90일 이내 시행', d.law.in90, '조문별 시행일 포함'], ['새 안전보건 정보', d.info.count, '기간 안 등록']].map(([l, v, s]) => <div key={l} className="cc8-card static"><span className="cc8-card-l">{l}</span><span className="cc8-card-v">{v}<small>건</small></span><span className="small muted">{s}</span></div>)}
    </section>
    <div className="cc8-grid">
      <section className="card"><div className="card-h"><b>시행 예정 법령(90일)</b> <span className="small muted">시행일은 법정 일자, 당사 준비기한은 별도</span></div><div className="card-b"><Links items={d.law.upcoming} empty="90일 안에 시행되는 등록 법령이 없습니다." /></div></section>
      <section className="card"><div className="card-h"><b>신규 중요정보</b></div><div className="card-b"><Links items={d.info.newImportant} /></div></section>
    </div>
    <section className="card" data-testid="cc8-industry"><div className="card-h"><b>업종별 수집 사례</b> <span className="small muted">{d.notice}</span></div>
      <div className="card-b table-wrap"><table className="tbl compact"><thead><tr><th>업종</th><th>수집 사례</th><th>그중 사망·중대재해 표현</th><th>관련 법령 변경</th><th>관련 정보</th><th>자주 나온 사고 형태</th></tr></thead>
        <tbody>{d.industries.map((x) => <tr key={x.industry}><td>{x.industry}</td><td>{x.incidents}</td><td>{x.fatal}</td><td>{x.laws}</td><td>{x.info}</td><td className="small">{x.hazards.length ? x.hazards.map((h) => `${h.k} ${h.n}`).join(', ') : '-'}</td></tr>)}</tbody></table></div></section>
  </div>}</>;
}

// ───────── 사업장 현황(8-D): 카드·비교표·업종/지역 묶음·상세 ─────────
export function SitesTab({ period, sites, store, detail }) {
  const [view, setView] = useState('cards'); const [group, setGroup] = useState('industry');
  const { d, error, busy, load } = useLoad(`/api/cc8/sites?${qs({ period, sites, inspect: 1 })}`);
  if (detail) return <SiteDetail id={detail} period={period} store={store} />;
  const open = (id) => navigate(`/command?tab=sites&site=${id}`);
  const insText = (r) => (!d?.inspect?.any ? '점검 자료 없음' : r.inspect ? `${r.inspect.inspections ?? 0}회 · 위험요인 ${r.inspect.hazards} · 개선 ${r.inspect.doneRate?.text || '-'}` : '기간 안 점검 없음');
  return <><State error={error} busy={busy} d={d} load={load} />{d && <div data-testid="cc8-sitesview">
    <div className="row cc8-viewbar" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {[['cards', '사업장 카드'], ['table', '비교표'], ['group', '업종·지역별']].map(([k, l]) => <button key={k} className={`btn sm${view === k ? ' primary' : ''}`} onClick={() => setView(k)} data-testid={`cc8-view-${k}`}>{l}</button>)}
      <span className="small muted">사업장명 순 — 순위·우열 판단 아님. 기간 {d.range.from}~{d.range.to}. 자료가 없는 사업장을 안전한 사업장으로 보지 않습니다.</span>
    </div>
    {!d.sites.length && <Empty icon="🏭">등록된 사업장이 없습니다. '05 사업장 관리 → 사업장'에서 등록합니다.</Empty>}
    {view === 'cards' && <div className="cc8-sitecards">{d.sites.map((s) => (
      <button key={s.id} className="card cc8-sitecard" onClick={() => open(s.id)} data-testid={`cc8-sitecard-${s.id}`}>
        <b>{s.name}</b><span className="small muted">{[s.industry, s.region, s.opStatus].filter(Boolean).join(' · ')}</span>
        <span className="small">미처리 {s.open} · {s.overdue ? <b className="cc8-red">기한 초과 {s.overdue}</b> : '기한 초과 0'} · 보완 {s.supplement} · 제출 대기 {s.submitted}</span>
        <span className="small">배정 업무 완료율 {s.rateText}</span>
        <span className="small muted">현장점검: {insText(s)}</span>
        <span className="small muted">{s.status}</span>
      </button>))}</div>}
    {view === 'table' && <div className="table-wrap" data-testid="cc8-compare"><table className="tbl compact"><thead><tr><th>사업장</th><th>업종</th><th>지역</th><th>업무</th><th>미처리</th><th>기한 초과</th><th>보완 요청</th><th>제출 대기</th><th>배정 업무 완료율</th><th>점검</th><th>위험요인</th><th>개선완료율</th><th>개선 기한 초과</th></tr></thead>
      <tbody>{d.sites.map((s) => <tr key={s.id}><td><a href={`/command?tab=sites&site=${s.id}`} onClick={go(`/command?tab=sites&site=${s.id}`)}>{s.name}</a></td><td>{s.industry || '-'}</td><td>{s.region}</td><td>{s.tasks || '등록 없음'}</td><td>{s.open}</td><td>{s.overdue}</td><td>{s.supplement}</td><td>{s.submitted}</td><td className="nowrap">{s.rateText}</td>
        {s.inspect ? <><td>{s.inspect.inspections ?? '-'}</td><td>{s.inspect.hazards}</td><td className="nowrap">{s.inspect.doneRate?.text}</td><td>{s.inspect.overdue}</td></> : <td colSpan={4} className="small muted">{d.inspect?.any ? '기간 안 점검 없음' : '점검 자료 없음'}</td>}</tr>)}</tbody></table></div>}
    {view === 'group' && <div data-testid="cc8-groups">
      <div className="row" style={{ gap: 6 }}>{[['industry', '업종별'], ['region', '지역별(소재지 첫 낱말)']].map(([k, l]) => <button key={k} className={`btn xs${group === k ? ' primary' : ''}`} onClick={() => setGroup(k)}>{l}</button>)}</div>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>{group === 'region' ? '지역' : '업종'}</th><th>사업장</th><th>업무 없는 사업장</th><th>미처리</th><th>기한 초과</th><th>보완 요청</th><th>제출 대기</th><th>배정 업무 완료율(분자·분모 합)</th></tr></thead>
        <tbody>{d.groups[group].map((g) => <tr key={g.key}><td>{g.key}</td><td>{g.sites}</td><td>{g.noTask}</td><td>{g.open}</td><td>{g.overdue}</td><td>{g.supplement}</td><td>{g.submitted}</td><td>{g.rateText}</td></tr>)}</tbody></table></div>
    </div>}
    {d.inspect && <div className="small muted mt-8">{d.inspect.notice}</div>}
  </div>}</>;
}
function SiteDetail({ id, period, store }) {
  const { d, error, busy, load } = useLoad(`/api/cc8/site/${id}?${qs({ period })}`);
  return <><a className="btn xs" href="/command?tab=sites" onClick={go('/command?tab=sites')} data-testid="cc8-site-back">← 사업장 현황</a>
    <State error={error} busy={busy} d={d} load={load} />
    {d && <div data-testid="cc8-sitedetail">
      <section className="card"><div className="card-h"><b>{d.site.name}</b> <span className="small muted">{d.site.code} · {[d.site.industry, d.site.siteKind, d.site.opStatus].filter(Boolean).join(' · ')}</span></div>
        <div className="card-b small">소재지 {d.site.address || '미등록'} · 상시근로자 {d.site.workers ?? '미등록'} · 기간 {d.range.from}~{d.range.to}
          {d.row && <div className="mt-4">업무 {d.row.tasks}건 · 미처리 {d.row.open} · 기한 초과 {d.row.overdue} · 보완 요청 {d.row.supplement} · 제출 대기 {d.row.submitted} · 배정 업무 완료율 {d.row.rateText}</div>}</div></section>
      <section className="card"><div className="card-h"><b>현장점검 및 개선</b></div><div className="card-b small" data-testid="cc8-site-inspect">
        {!d.inspect.any ? '등록된 현장점검이 없습니다(위험요인이 없다는 뜻이 아님).' : d.inspect.total ? <>점검 {d.inspect.total.inspections ?? 0}회 · 위험요인 {d.inspect.total.hazards} · 개선요청 {d.inspect.total.requested} · 개선완료율 {d.inspect.total.doneRate.text} · 기한 초과 {d.inspect.total.overdue} · 상태 {d.inspect.total.status}{d.inspect.total.note && <div className="muted">{d.inspect.total.note}</div>}</> : '기간 안 점검 없음'}
        {store.canGo('/inspect') && <div className="mt-4"><a href="/inspect" onClick={go('/inspect')}>AI 현장점검으로</a></div>}</div></section>
      <section className="card"><div className="card-h"><b>관련 자료</b> <span className="small muted">이 사업장 자료만</span></div>
        <div className="card-b table-wrap"><table className="tbl compact"><thead><tr><th>구분</th><th>건수</th><th>최근 일자</th><th>최근 자료</th></tr></thead>
          <tbody>{d.counts.map((c) => <tr key={c.type}><td>{store.canGo(c.path) ? <a href={c.path} onClick={go(c.path)}>{c.label}</a> : c.label}</td><td>{c.n || '등록 없음'}</td><td>{c.last ? fmtDate(c.last) : '-'}</td><td className="small">{c.recent.map((r) => <a key={r.id} href={entityPath(r)} onClick={go(entityPath(r))} style={{ marginRight: 8 }}>{r.code}</a>)}</td></tr>)}</tbody></table></div></section>
      {store.canGo('/tasks/followup') && <a className="btn sm" href={`/tasks/followup?site=${id}`} onClick={go(`/tasks/followup?site=${id}`)}>이 사업장 진행현황</a>}
    </div>}</>;
}

// ───────── 현장점검 및 개선 ─────────
export function InspectTab({ period, sites }) {
  const { d, error, busy, load } = useLoad(`/api/cc8/inspect?${qs({ period, sites })}`);
  return <><State error={error} busy={busy} d={d} load={load} />{d && <div data-testid="cc8-inspectview">
    {!d.any ? <Empty icon="📷">등록된 현장점검이 없습니다. 점검 기록이 없는 것은 위험요인이 없다는 뜻이 아닙니다. 'AI 현장점검'에서 점검을 등록하면 여기에 집계됩니다.</Empty> : <>
      <section className="cc8-cards">
        {[['점검', d.total.inspections, '회'], ['발견 위험요인', d.total.hazards, '건'], ['중요 위험요인', d.total.major, '건'], ['개선요청', d.total.requested, '건'], ['미완료', d.total.open, '건'], ['기한 초과', d.total.overdue, '건'], ['재발 의심', d.total.recurSuspect, '건']].map(([l, v, u]) => <div key={l} className="cc8-card static"><span className="cc8-card-l">{l}</span><span className="cc8-card-v">{v ?? '-'}<small>{u}</small></span></div>)}
        <div className="cc8-card static"><span className="cc8-card-l">개선완료율</span><span className="cc8-card-v sm">{d.total.doneRate.text}</span></div>
        <div className="cc8-card static"><span className="cc8-card-l">기한 내 완료율</span><span className="cc8-card-v sm">{d.total.onTimeRate.text}</span></div>
      </section>
      <section className="card"><div className="card-h"><b>사업장별</b> <span className="small muted">사업장명 순 · 기간 {d.range.from}~{d.range.to}</span></div>
        <div className="card-b table-wrap"><table className="tbl compact"><thead><tr><th>사업장</th><th>점검</th><th>위험요인</th><th>개선요청</th><th>개선완료율</th><th>기한 초과</th><th>반복</th><th>상태</th></tr></thead>
          <tbody>{d.sites.map((s) => <tr key={s.key}><td>{s.label}</td><td>{s.inspections ?? '-'}</td><td>{s.hazards}</td><td>{s.requested}</td><td className="nowrap">{s.doneRate.text}</td><td>{s.overdue}</td><td>{s.repeat}</td><td className="small">{s.status}</td></tr>)}</tbody></table></div></section>
    </>}
    <div className="small muted">{d.notice} 자세한 분석은 <a href="/inspect/perf" onClick={go('/inspect/perf')}>사업장별 성과분석</a>에서 봅니다.</div>
  </div>}</>;
}

// ───────── 성과 및 통계: 8-E KPI·목표관리 ─────────
const blank = (year) => ({ year, metric: 'taskDoneRate', direction: '', target: '', targetMax: '', weight: 0, site: '', cycle: 'ytd', title: '', owner: '', note: '', reason: '' });
export function PerfTab({ store }) {
  const today = kstToday();
  const [year, setYear] = useState(Number(today.slice(0, 4))); const [period, setPeriod] = useState('');
  const meta = useLoad('/api/cc8/goal-meta');
  const { d, error, busy, load } = useLoad(`/api/cc8/goals?${qs({ year, period })}`);
  const [form, setForm] = useState(null); const [hist, setHist] = useState(null); const [msg, setMsg] = useState('');
  const M = meta.d; const metric = M?.metrics.find((m) => m.k === form?.metric);
  const save = async () => {
    setMsg('');
    try {
      const body = { ...form, direction: form.direction || metric?.dir, site: form.site === '' ? null : Number(form.site) };
      if (form.id) await api.put(`/api/cc8/goals/${form.id}`, body); else await api.post('/api/cc8/goals', body);
      setForm(null); load(); store.toast('목표를 저장했습니다.');
    } catch (e) { setMsg(e.message); }
  };
  const del = async (g) => { if (!confirm(`'${g.title}' 목표를 삭제할까요? (기록은 남고 목록에서만 빠집니다)`)) return; try { await api.del(`/api/cc8/goals/${g.id}`); load(); } catch (e) { store.toast(e.message, 'error'); } };
  return <div data-testid="cc8-perfview">
    <section className="card cc8-bar"><div className="card-b row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <b>목표 대비 실적</b>
      <select className="input sm" style={{ width: 'auto' }} value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="cc8-goal-year">{[0, 1, 2].map((i) => Number(today.slice(0, 4)) + 1 - i).map((y) => <option key={y} value={y}>{y}년</option>)}</select>
      <select className="input sm" style={{ width: 'auto' }} value={period} onChange={(e) => setPeriod(e.target.value)} data-testid="cc8-goal-period"><option value="">목표별 평가 기간</option>{(M?.periods || []).map((p) => <option key={p.k} value={p.k}>{p.label}</option>)}</select>
      {d?.canEdit && <button className="btn sm primary" onClick={() => setForm(blank(year))} data-testid="cc8-goal-new">목표 등록</button>}
      {d && <span className="small" data-testid="cc8-goal-overall">가중 달성 비율: <b>{d.overall.text}</b>{d.overall.skipped ? ` · 평가에서 뺀 목표 ${d.overall.skipped}개(관찰 지표·평가 불가·가중치 0)` : ''}</span>}
    </div></section>
    {form && M && <section className="card" data-testid="cc8-goal-form"><div className="card-h"><b>{form.id ? '목표 수정' : '목표 등록'}</b></div><div className="card-b cc8-form">
      <label>지표<select className="input sm" value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value, direction: '' })} data-testid="cc8-goal-metric">{M.metrics.map((m) => <option key={m.k} value={m.k}>{m.label}({m.unit})</option>)}</select></label>
      <label>방향<select className="input sm" value={form.direction || metric?.dir} onChange={(e) => setForm({ ...form, direction: e.target.value })} data-testid="cc8-goal-dir">{M.directions.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select></label>
      {(form.direction || metric?.dir) !== 'observe' && <label>{(form.direction || metric?.dir) === 'range' ? '최솟값' : '목표값'}({metric?.unit})<input className="input sm" type="number" min="0" value={form.target ?? ''} onChange={(e) => setForm({ ...form, target: e.target.value })} data-testid="cc8-goal-target" /></label>}
      {(form.direction || metric?.dir) === 'range' && <label>최댓값<input className="input sm" type="number" min="0" value={form.targetMax ?? ''} onChange={(e) => setForm({ ...form, targetMax: e.target.value })} /></label>}
      <label>가중치(0~100)<input className="input sm" type="number" min="0" max="100" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} data-testid="cc8-goal-weight" /></label>
      <label>대상<select className="input sm" value={form.site ?? ''} onChange={(e) => setForm({ ...form, site: e.target.value })}><option value="">전사(볼 수 있는 자료 전체)</option>{M.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>평가 기간<select className="input sm" value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value })}>{M.periods.map((p) => <option key={p.k} value={p.k}>{p.label}</option>)}</select></label>
      <label>목표명<input className="input sm" value={form.title} placeholder={metric?.label} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label>담당(부서·직책)<input className="input sm" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} /></label>
      <label className="wide">메모<input className="input sm" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
      {form.id && <label className="wide">변경 이유(이력에 남음)<input className="input sm" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="cc8-goal-reason" /></label>}
      {metric && <div className="small muted wide">계산식: {metric.formula} · 분자: {metric.num} · 분모: {metric.den} · 출처: {metric.source}{metric.caution && ` · 유의: ${metric.caution}`}</div>}
      {msg && <div className="cc8-red small wide" role="alert">{msg}</div>}
      <div className="wide row" style={{ gap: 6 }}><button className="btn sm primary" onClick={save} data-testid="cc8-goal-save">저장</button><button className="btn sm" onClick={() => setForm(null)}>취소</button></div>
    </div></section>}
    <State error={error} busy={busy} d={d} load={load} />
    {d && (d.goals.length ? <div className="table-wrap card"><table className="tbl compact" data-testid="cc8-goals"><thead><tr><th>목표</th><th>대상</th><th>기간</th><th>목표</th><th>실적(계산)</th><th>평가</th><th>가중치</th><th>담당</th><th></th></tr></thead>
      <tbody>{d.goals.map((r) => { const g = r.goal; const dir = M?.directions.find((x) => x.k === g.direction)?.label; const mm = M?.metrics.find((x) => x.k === g.metric);
        return <React.Fragment key={g.id}><tr data-testid={`cc8-goal-${g.id}`}>
          <td><b>{g.title}</b><div className="small muted" title={mm?.formula}>{mm?.label} · {dir}</div></td><td>{r.siteName}</td><td className="small nowrap">{r.range.label}<div className="muted">{r.range.from}~{r.range.to}</div></td>
          <td className="nowrap">{g.direction === 'observe' ? '-' : g.direction === 'range' ? `${g.target}~${g.targetMax}${g.unit}` : `${g.target}${g.unit}`}</td>
          <td className="nowrap" data-testid={`cc8-goal-actual-${g.id}`}>{r.actual?.text}</td>
          <td data-testid={`cc8-goal-eval-${g.id}`}><span className={`cc8-ev ${r.eval.status}`}>{r.eval.status}</span>{r.eval.note && <div className="small muted">{r.eval.note}</div>}</td>
          <td>{g.weight}</td><td className="small">{g.owner || '-'}</td>
          <td className="nowrap">{g.revisions.length > 0 && <button className="btn xs" onClick={() => setHist(hist === g.id ? null : g.id)}>이력 {g.revisions.length}</button>}
            {d.canEdit && <><button className="btn xs" onClick={() => setForm({ ...blank(year), ...g, site: g.site ?? '', targetMax: g.targetMax ?? '', target: g.target ?? '', reason: '' })} data-testid={`cc8-goal-edit-${g.id}`}>수정</button><button className="btn xs" onClick={() => del(g)}>삭제</button></>}</td></tr>
          {hist === g.id && <tr><td colSpan={9}><ul className="small">{g.revisions.map((h, i) => <li key={i}>{h.at?.slice(0, 16).replace('T', ' ')} {h.by} — {Object.entries(h.changes).map(([k, [a, b]]) => `${k}: ${a ?? '-'} → ${b ?? '-'}`).join(', ')}{h.reason && ` (이유: ${h.reason})`}</li>)}</ul></td></tr>}
        </React.Fragment>; })}</tbody></table></div>
      : <Empty icon="🎯">{year}년 등록된 목표가 없습니다.{d.canEdit ? " '목표 등록'으로 지표·목표값을 정하면 실적은 등록 자료로 자동 계산됩니다." : ' 목표는 관리자·본사 담당자가 등록합니다.'}</Empty>)}
    {M && <details className="card cc8-basis"><summary className="card-b">지표 정의 보기({M.metrics.length}개)</summary><div className="card-b table-wrap"><table className="tbl compact"><thead><tr><th>지표</th><th>의미</th><th>계산식</th><th>분자</th><th>분모</th><th>출처·주기</th><th>유의사항</th></tr></thead>
      <tbody>{M.metrics.map((m) => <tr key={m.k}><td>{m.label}</td><td className="small">{m.mean}</td><td className="small">{m.formula}</td><td className="small">{m.num}</td><td className="small">{m.den}</td><td className="small">{m.source} · {m.cycle}</td><td className="small">{m.caution}</td></tr>)}</tbody></table></div></details>}
  </div>;
}

// ───────── 경영진 보고 ─────────
export function ReportTab({ store, period }) {
  const reps = store.list('execreport').filter((r) => !r.deletedAt).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 20);
  const href = `/execreport/new?period=${period === 'lastMonth' ? 'lastMonth' : 'month'}`;
  return <section className="card" data-testid="cc8-reportview"><div className="card-h"><b>경영진 보고</b> <span className="small muted">보고서 수치는 보고서를 만들 때 서버가 계산하며, 확정한 보고서는 그 시점 자료 기준을 보존합니다.</span></div>
    <div className="card-b">
      {store.canGo('/execreport/new') && <a className="btn sm primary mb-8" href={href} onClick={go(href)} data-testid="cc8-report2">경영진 보고서 만들기</a>}
      <ReportQuick store={store} />
      {reps.length ? <table className="tbl compact"><thead><tr><th>관리번호</th><th>보고서</th><th>종류</th><th>상태</th><th>기간</th></tr></thead>
        <tbody>{reps.map((r) => <tr key={r.id}><td><a href={entityPath(r)} onClick={go(entityPath(r))}>{r.code}</a></td><td>{r.data.title}</td><td>{r.data.kind || '-'}</td><td>{r.data.status || '-'}</td><td className="small">{r.data.periodFrom || ''}~{r.data.periodTo || ''}</td></tr>)}</tbody></table>
        : <Empty icon="📄">볼 수 있는 경영진 보고서가 없습니다.</Empty>}
    </div></section>;
}

// ═════════ 8단계 4차 8-M 경영진 보고 바로 만들기 ═════════
export const CC8_REPORT_KINDS = ['경영진 1페이지 요약', '월간 업무보고', '안전보건목표 달성현황', '사업장별 성과분석', '주요 미해결 위험요인 보고', '개선조치 추진실적', '다음 연도 업무계획', '중대재해 특별보고', '법령 개정 대응 보고'];
export function ReportQuick({ store }) {
  if (!store.canGo('/execreport/new')) return null;
  return <div className="row mb-8" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="cc8-report-kinds"><span className="small muted">종류별 바로 만들기:</span>
    {CC8_REPORT_KINDS.map((k) => { const to = `/execreport/new?kind=${encodeURIComponent(k)}`; return <a key={k} className="btn xs" href={to} onClick={go(to)}>{k}</a>; })}</div>;
}
