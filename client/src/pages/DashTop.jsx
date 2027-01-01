// 2-E — 통합 대시보드 상단: 핵심 지표(기간 선택)·오늘의 핵심 브리핑·오늘 처리할 업무·업종별 동향·법령 시행 일정·사업장 이행현황·운영 현황
// 8.5단계 2차: 서버가 같은 규칙(shared/dashboard.js)으로 집계한 값을 쓰고(/api/cc8/dash, 자료는 번호만 받아 브라우저에 있는 자료로 그림),
// 서버 응답이 없거나(오류·1.5초 초과) 브라우저에 아직 없는 자료를 가리키면 이전처럼 브라우저 캐시 자료로 계산한다. AI 호출 없음. 카드 클릭 → 같은 조건의 상세 목록(/dash/:kpi).
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useStore, navigate, useRoute, setQuery } from '../store.jsx';
import { titleOf, fmtDate, fmtDateTime, kstToday, entityPath, ENTITIES, daysBetween } from '../util.js';
import { Badge, DemoBadge, Empty, PageHead, Link } from '../components/ui.jsx';
import { PERIODS, periodRange, KPIS, kpiItems, kpiValue, briefing, todayWork, industryTrend, lawSchedule, sitePerformance, dashView, SCHED_BUCKETS } from '@shared/dashboard.js';
import { useCollectStatus } from './Monitor.jsx';
import { todayBrief } from '@shared/todayBrief.js';
import { aiStateCounts, sideQueues } from '@shared/aiState.js';

const usePeriod = () => {
  const [p, setP] = useState(() => { try { return JSON.parse(localStorage.getItem('si:dashPeriod')) || { period: '7d' }; } catch { return { period: '7d' }; } });
  const save = (v) => { setP(v); localStorage.setItem('si:dashPeriod', JSON.stringify(v)); };
  return [p, save];
};
const qs = (p) => `period=${p.period}${p.period === 'custom' ? `&from=${p.from || ''}&to=${p.to || ''}` : ''}`;

function PeriodPicker({ p, onChange }) {
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      <select className="input sm" style={{ width: 'auto' }} value={p.period} onChange={(e) => onChange({ ...p, period: e.target.value })} aria-label="기간 선택">{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {p.period === 'custom' && <><input type="date" className="input sm" style={{ width: 'auto' }} value={p.from || ''} onChange={(e) => onChange({ ...p, from: e.target.value })} /><span>~</span><input type="date" className="input sm" style={{ width: 'auto' }} value={p.to || ''} onChange={(e) => onChange({ ...p, to: e.target.value })} /></>}
    </div>
  );
}

// 서버 응답의 {$r: 번호}를 브라우저 자료로 바꾼다. 하나라도 없으면(동기화 전) null → 브라우저 계산으로
function hydrate(v, get) {
  let miss = false;
  const walk = (x) => {
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') {
      if (Object.keys(x).length === 1 && '$r' in x) { const r = get(x.$r); if (!r) miss = true; return r; }
      const o = {}; for (const [k, y] of Object.entries(x)) o[k] = walk(y); return o;
    }
    return x;
  };
  const out = walk(v); return miss ? null : out;
}
function useServerDash(key, url, records) {
  const [st, setSt] = useState({ key: '', data: null, failed: false });
  const [late, setLate] = useState('');
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => { api.get(url).then((data) => on && setSt({ key, data, failed: false })).catch(() => on && setSt({ key, data: null, failed: true })); }, 200);
    const l = setTimeout(() => on && setLate(key), 1500);
    return () => { on = false; clearTimeout(t); clearTimeout(l); };
  }, [key, records]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = st.key === key;
  // 조건을 바꾼 직후(이전 응답이 있을 때)는 빈 화면 대신 브라우저 계산을 잠시 보여 준다
  return { data: mine ? st.data : null, failed: mine && st.failed, late: late === key || (!mine && !!st.key) };
}

export function DashTop() {
  const store = useStore();
  const today = kstToday();
  const [p, setP] = usePeriod();
  const [ind, setInd] = useState('레미콘');
  const range = periodRange(p.period, { today, from: p.from, to: p.to });
  const list = (t) => store.scoped(t);
  const srvKey = `${qs(p)}&ind=${encodeURIComponent(ind)}`;
  const srv = useServerDash(srvKey, `/api/cc8/dash?${srvKey}`, store.records);
  const fromSrv = useMemo(() => (srv.data && srv.data.range?.from === range.from && srv.data.range?.to === range.to ? hydrate({ kpis: srv.data.kpis, brief: srv.data.brief, work: srv.data.work, sched: srv.data.sched, schedN: srv.data.schedN, sites: srv.data.sites, trend: srv.data.trend }, store.get) : null),
    [srv.data, store.records]); // eslint-disable-line react-hooks/exhaustive-deps
  const useLocal = !fromSrv && (srv.failed || srv.late || !!srv.data);
  const local = useMemo(() => (useLocal ? dashView({
    kpis: Object.keys(KPIS).map((k) => { const items = kpiItems(k, list, { today, range }); return { k, n: items.length, ...kpiValue(k, items) }; }),
    brief: briefing(list, { today }),
    work: todayWork(list, { today }),
    sched: lawSchedule(list, { today }),
    sites: sitePerformance(list, { today }),
    trend: industryTrend(list, ind, { range, today }),
  }) : null), [useLocal, store, today, range.from, range.to, ind]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = fromSrv || local;
  const source = fromSrv ? `서버 집계 · ${fmtDateTime(srv.data.asOf)} 기준` : local ? (srv.failed ? '브라우저 계산(서버 집계 연결 실패)' : '브라우저 계산(서버 집계 대기 중)') : '';
  if (!d) return <div className="mb-16"><div className="card"><div className="card-b small muted" data-testid="dash-loading">핵심 지표를 집계하고 있습니다…</div></div></div>;
  const trend = d.trend;
  const periodLabel = `${fmtDate(range.from)} ~ ${fmtDate(range.to)}`;
  return (
    <div className="mb-16">
      <div className="row mb-8" style={{ gap: 8 }}><h2 style={{ fontSize: 16, margin: 0 }}>오늘 우선 확인</h2><span className="small muted">기간 지표: {periodLabel}</span><span className="small muted" data-testid="dash-source">{source}</span><Link className="btn sm primary" to="/today" data-testid="dash-today">오늘의 업무비서 열기</Link><div className="grow" /><PeriodPicker p={p} onChange={setP} /></div>
      <div className="kpis">
        {d.kpis.map((x) => <button key={x.k} className={`kpi ${['urgent', 'overdue'].includes(x.k) && x.v ? 'alert' : ['newImportant', 'fatal', 'highImpact'].includes(x.k) && x.v ? 'warn' : ''}`} title={KPIS[x.k].desc} onClick={() => navigate(`/dash/${x.k}?${qs(p)}`)}>
          <div className="k">{KPIS[x.k].label}</div><div className="v">{x.v}<small>{x.unit}</small></div><div className="s">{x.sub || (KPIS[x.k].period ? periodLabel : '현재 기준')}</div></button>)}
      </div>

      {!store.isSiteUser && <TodayWorkBrief />}
      <div className="card mb-16">
        <div className="card-h"><h2>오늘의 핵심 안전보건 브리핑</h2><span className="small muted">검토 완료 자료는 변경이 없으면 제외 · 최근 30일 등록 또는 30일 내 시행 · 최대 10건 · AI 호출 없음</span></div>
        <div className="card-b tight">{d.brief.length ? <div className="table-wrap"><table className="tbl compact"><thead><tr><th>중요도</th><th>구분</th><th>제목·핵심 내용</th><th className="hide-sm">당사 영향</th><th className="hide-sm">업종</th><th className="hide-sm">관련 사업장</th><th className="hide-sm">권장 대응</th><th>확인 기한</th><th>검토</th><th /></tr></thead>
          <tbody>{d.brief.map((b) => (
            <tr key={b.rec.id}><td>{b.rec.data.priority ? <Badge v={b.rec.data.priority} /> : '-'}</td><td className="small nowrap">{b.kind}</td>
              <td><Link to={entityPath(b.rec)}><DemoBadge rec={b.rec} /> <b>{titleOf(b.rec)}</b></Link>{b.summary ? <div className="small muted clamp2">{b.summary}</div> : null}</td>
              <td className="hide-sm small">{b.impact ? <>{b.impact.v} <span className="muted">({b.impact.by})</span></> : <span className="muted">미분석</span>}</td>
              <td className="hide-sm small">{(b.rec.data.industries || []).join(', ') || '-'}</td>
              <td className="hide-sm small">{b.siteCount == null ? <span className="muted">-</span> : `${b.siteCount}곳`}</td>
              <td className="hide-sm small">{b.action || <span className="muted">-</span>}</td>
              <td className="small nowrap">{b.due ? <>{fmtDate(b.due)} <span className="muted">D-{daysBetween(today, b.due)}</span></> : '-'}</td>
              <td className="small nowrap">{b.rec.data.reviewStatus || '미검토'}</td>
              <td className="nowrap small">{b.rec.data.url && <a href={b.rec.data.url} target="_blank" rel="noopener noreferrer">원문</a>} <Link to={b.rec.type === 'info' ? `${entityPath(b.rec)}?tab=analysis` : store.isSiteUser ? entityPath(b.rec) : `${entityPath(b.rec)}?tab=impact`}>분석</Link></td></tr>
          ))}</tbody></table></div> : <Empty icon="✅">새로 확인할 핵심 자료가 없습니다. (긴급·중요 미검토, 30일 내 시행, 영향도 높음, 동종업종 중대재해 기준)</Empty>}</div>
      </div>

      <div className="grid g2 mb-16">
        <div className="card"><div className="card-h"><h2>오늘 처리해야 할 업무</h2></div><div className="card-b tight">
          <table className="tbl compact"><tbody>{d.work.map(([label, items, n]) => (
            <tr key={label}><td className="nowrap"><b>{label}</b></td><td className="small">{n ? items.map((r) => <div key={r.id}><Link to={r.type === 'inbox' ? `/inbox/${r.id}` : entityPath(r)}>{r.code}</Link> {titleOf(r)}</div>) : <span className="muted">없음</span>}{n > 4 && <div className="muted">외 {n - 4}건</div>}</td><td className="nowrap">{n ? <Badge cls={/초과|재제출/.test(label) ? 'red' : 'blue'}>{n}</Badge> : null}</td></tr>
          ))}</tbody></table></div></div>
        <div className="card"><div className="card-h"><h2>업종별 안전보건 동향</h2><div className="row" style={{ gap: 4 }}>{['레미콘', '석산', '아스콘', '공통'].map((x) => <button key={x} className={`btn xs ${ind === x ? 'primary' : ''}`} onClick={() => setInd(x)}>{x}</button>)}</div></div><div className="card-b tight">
          <table className="tbl compact"><tbody>
            {[['신규 정보', trend.info], ['중대재해', trend.fatal], ['주요 사고사례', trend.incidents], ['관련 법령 변경', trend.laws], ['관련 기술지침', trend.guides], ['미완료 조치', trend.openTasks]].map(([k, { top: items, n }]) => (
              <tr key={k}><td className="nowrap"><b>{k}</b></td><td className="small">{items.slice(0, 2).map((r) => <div key={r.id}><Link to={entityPath(r)}>{titleOf(r)}</Link></div>)}{!n && <span className="muted">없음</span>}</td><td className="nowrap">{n}</td></tr>))}
            <tr><td><b>주요 위험요인</b></td><td className="small" colSpan={2}>{trend.hazards.length ? trend.hazards.map(([h, n]) => `${h}(${n})`).join(', ') : <span className="muted">기간 내 사고사례 재해 유형 없음</span>}</td></tr>
          </tbody></table>
          <div className="small muted mt-8">{periodLabel} · <Link to={`/industry/${ind}`}>{ind} 업종 정보 전체 보기 →</Link></div></div></div>
      </div>

      <div className="grid g2 mb-16">
        <div className="card"><div className="card-h"><h2>법령 시행 일정</h2><span className="small muted">조문별 시행일과 당사 준비기한 구분</span></div><div className="card-b tight">
          {d.sched.length ? SCHED_BUCKETS.map((bk) => { const rows = d.sched.filter((r) => r.bucket === bk); return rows.length ? <div key={bk} className="mb-8"><b className="small">{bk} ({d.schedN[bk]})</b>
            <table className="tbl compact"><tbody>{rows.slice(0, 5).map((r, i) => <tr key={i}><td className="nowrap small">{fmtDate(r.date)}{r.multi ? <span className="badge outline">조문별</span> : null}</td><td className="small"><Link to={entityPath(r.rec)}>{titleOf(r.rec)}</Link></td><td className="small nowrap">{r.prep ? <>준비기한 {fmtDate(r.prep)}</> : <span className="muted">준비기한 미정</span>}</td></tr>)}</tbody></table></div> : null; }) : <Empty>시행 예정 법령 변경사항이 없습니다.</Empty>}
        </div></div>
        <div className="card"><div className="card-h"><h2>사업장별 이행현황</h2><span className="small muted">사업장명 순 · 건수로 안전수준을 평가하지 않음</span></div><div className="card-b tight">
          {d.sites.length ? <><div className="mb-8">{d.sites.map((s) => <div key={s.site.id} className="row small" style={{ gap: 8 }}><span style={{ width: 120 }} className="nowrap">{s.site.data.name}</span><div className="grow" style={{ display: 'flex', height: 10, borderRadius: 3, overflow: 'hidden', gap: 2, background: 'var(--surface-2)' }}>{s.done ? <div title={`완료 ${s.done}`} style={{ flex: s.done, background: 'var(--green)' }} /> : null}{s.inProgress ? <div title={`진행 ${s.inProgress}`} style={{ flex: s.inProgress, background: 'var(--series-1)' }} /> : null}{s.supplement ? <div title={`보완 ${s.supplement}`} style={{ flex: s.supplement, background: 'var(--orange)' }} /> : null}</div><span style={{ width: 70, textAlign: 'right' }}>{s.rate === null ? '대상 없음' : `${s.rate}%`}</span></div>)}</div>
            <div className="legend small mb-8"><span><i style={{ background: 'var(--green)' }} />완료</span><span><i style={{ background: 'var(--series-1)' }} />진행</span><span><i style={{ background: 'var(--orange)' }} />보완 필요</span></div>
            <table className="tbl compact"><thead><tr><th>사업장</th><th>배정</th><th>완료</th><th>진행 중</th><th>기한 초과</th><th>보완 필요</th><th>이행률</th></tr></thead><tbody>{d.sites.map((s) => <tr key={s.site.id}><td><Link to={entityPath(s.site)}>{s.site.data.name}</Link></td><td>{s.assigned}</td><td>{s.done}</td><td>{s.inProgress}</td><td>{s.overdue}</td><td>{s.supplement}</td><td>{s.rate === null ? '대상 없음' : `${s.rate}%`}</td></tr>)}</tbody></table></>
            : <Empty>사업장에 배정된 업무가 없습니다. 업무 상세 화면의 '사업장 배정'으로 배정하면 표시됩니다.</Empty>}
        </div></div>
      </div>
      {!store.isSiteUser && <SystemStatus />}
    </div>
  );
}

// 3.5-G 오늘의 안전보건 업무 브리핑: 저장된 자료 집계로 만든 문장(AI 호출 없음). 각 줄을 누르면 해당 목록으로 이동.
const TONE = { alert: 'red', warn: 'orange', info: 'blue' };
function TodayWorkBrief() {
  const store = useStore();
  const today = kstToday();
  const [st] = useCollectStatus();
  const b = useMemo(() => todayBrief({ list: (t) => store.scoped(t), get: store.get, today, collectStatuses: st?.statuses || null,
    aiEnv: st ? { aiEnabled: !!st.ai?.enabled, autoEnabled: st.ai?.autoEnabled !== false } : {} }), [store.records, st, today]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card mb-16" data-testid="today-brief">
      <div className="card-h"><h2>오늘의 안전보건 업무 브리핑</h2><span className="small muted">{fmtDate(today)} · 저장된 자료 집계(AI 생성 문장 아님)</span></div>
      <div className="card-b">{b.empty ? <div className="small muted">오늘 바로 확인할 항목이 없습니다. (신규 수집·P1 추천·기한 경과·7일 내 시행 법령·AI/수집 실패 기준)</div> :
        <ul className="plain">{b.lines.map((l, i) => <li key={i} className="mb-4"><Badge cls={TONE[l.tone]}>{l.tone === 'alert' ? '긴급' : l.tone === 'warn' ? '주의' : '확인'}</Badge> <Link to={l.to}>{l.text}</Link></li>)}</ul>}</div>
    </div>
  );
}

function SystemStatus() {
  const store = useStore();
  const today = kstToday();
  const [st] = useCollectStatus();
  const statuses = (st?.statuses || []).filter((s) => s.auto && store.get(s.id)?.data.active);
  const last = statuses.map((s) => s.lastSuccessAt).filter(Boolean).sort().pop();
  const all = store.records;
  // 4.5-D 공통 집계: 수집함 '분석 대기'(대기+한도 대기+설정 미완료+재분석 필요)와 법령·영향 대기는 따로 표시
  const aiSt = aiStateCounts(store.list('inbox')), side = sideQueues(store.list);
  const aiWait = `${aiSt.pending}건` + (side.law || side.impact ? ` (별도: 법령 ${side.law} · 영향 ${side.impact})` : '');
  const aiFail = aiSt.fail + store.list('impact').filter((i) => i.data.status === '실패').length;
  const lastAi = [...store.list('impact').map((i) => i.data.analyzedAt), ...store.list('law_change').map((c) => c.data.lawAi?.at), ...store.list('inbox').map((r) => r.data.ai?.at)].filter(Boolean).sort().pop();
  const stale = store.list('inbox').filter((r) => r.data.status === '검토 대기' && daysBetween(String(r.data.collectedAt || r.createdAt).slice(0, 10), today) > 14).length;
  const items = [
    ['마지막 자동수집 성공', last ? fmtDateTime(last) : st ? '없음' : '확인 중'],
    ['자동수집 실패 수집처', st ? statuses.filter((s) => s.lastOk === false && !s.needsSetup).length : '-'],
    ['연결 설정 필요 수집처', st ? statuses.filter((s) => s.needsSetup).length : '-'],
    ['AI 분석 대기', aiWait], ['AI 분석 실패', aiFail],
    ['14일 넘게 미처리된 수집 자료', stale],
    ['최근 AI 분석 성공', lastAi ? fmtDateTime(lastAi) : '없음'],
  ];
  return (
    <div className="card mb-16"><div className="card-h"><h2>시스템 운영 현황</h2>{store.isAdmin && <span className="row" style={{ gap: 10 }}><Link to="/system">시스템 상태 진단 →</Link><Link to="/settings?tab=usage">사용량·비용(관리자) →</Link></span>}</div>
      <div className="card-b"><div className="stat-strip">{items.map(([k, v]) => <span key={k}>{k}<b>{v}</b></span>)}</div>
        <div className="small muted mt-8">Firebase 사용량·API 한도 경고는 관리자 사용량 화면에서 확인합니다. 그곳의 수치는 앱 내부 계측 추정치이며, 실제 청구액이나 잔여 한도는 Firebase·Google 콘솔에서 확인해야 합니다.</div></div></div>
  );
}

// 핵심 지표 상세 목록(카드와 같은 함수·같은 조건)
export function KpiListPage({ kpi }) {
  const store = useStore();
  const { query } = useRoute();
  const today = kstToday();
  const def = KPIS[kpi];
  const range = periodRange(query.period || '7d', { today, from: query.from, to: query.to });
  const items = useMemo(() => (def ? kpiItems(kpi, (t) => store.scoped(t), { today, range }) : []), [store, kpi, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!def) return <Empty>알 수 없는 지표입니다.</Empty>;
  const v = kpiValue(kpi, items);
  return (
    <div>
      <PageHead title={def.label} crumb={<Link to="/">통합 대시보드</Link>} desc={`${def.desc}${def.period ? ` · 기간 ${fmtDate(range.from)} ~ ${fmtDate(range.to)}` : ''} · ${v.v}${v.unit}`}>
        {def.period && <PeriodPicker p={{ period: query.period || '7d', from: query.from, to: query.to }} onChange={(x) => setQuery({ period: x.period, from: x.from || '', to: x.to || '' })} />}
      </PageHead>
      <div className="card"><div className="card-b tight">{items.length ? <div className="table-wrap"><table className="tbl"><thead><tr><th>관리번호</th><th>구분</th><th>제목</th><th>중요도</th><th>상태</th><th>기준일</th></tr></thead><tbody>{items.map((r) => (
        <tr key={r.id} onClick={() => navigate(entityPath(r))} style={{ cursor: 'pointer' }}><td className="nowrap">{r.code}</td><td className="small">{ENTITIES[r.type].label}</td><td><DemoBadge rec={r} /> {titleOf(r)}{r.data.site && store.get(r.data.site) ? <span className="small muted"> · {store.get(r.data.site).data.name}</span> : null}</td>
          <td>{r.data.priority ? <Badge v={r.data.priority} /> : '-'}</td><td className="small">{r.data.flow || r.data.reviewStatus || r.data.status || r.data.causeStatus || '-'}</td><td className="small nowrap">{fmtDate(r.data.dueAt || r.data.effectiveAt || r.data.occurredAt || r.createdAt)}</td></tr>
      ))}</tbody></table></div> : <Empty>조건에 해당하는 자료가 없습니다.</Empty>}</div></div>
    </div>
  );
}
