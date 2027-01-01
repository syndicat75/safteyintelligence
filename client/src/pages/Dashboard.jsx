import { saveDesk } from '../deskSync.js';
import { recentDocs, onKey } from '../ux.js';
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useStore, navigate } from '../store.jsx';
import { fmtDateTime, nextEffective, effectiveDatesOf, titleOf, fmtDate, kstToday, kstDate, weekStart, isOverdue, checklistRate, dday, daysBetween, entityPath, prevYm, OPT, ENTITIES } from '../util.js';
import { Badge, DemoBadge, Empty, PageHead, Progress } from '../components/ui.jsx';
import { GroupedBars, StackBar } from '../components/Charts.jsx';
import { MonitorDashboard } from './Monitor.jsx';
import { DashTop } from './DashTop.jsx';

function Widget({ title, more, children, className = '' }) {
  return (
    <div className={`card ${className}`}>
      <div className="card-h"><h2>{title}</h2>{more && <a href={more} className="small" onClick={(e) => { e.preventDefault(); navigate(more); }}>전체 보기 →</a>}</div>
      <div className="card-b tight">{children}</div>
    </div>
  );
}
function WList({ items, render, empty = '해당 자료가 없습니다.' }) {
  if (!items.length) return <div className="empty" style={{ padding: 20 }}>{empty}</div>;
  return <ul className="wlist">{items.map((r) => <li key={r.id} tabIndex={0} onKeyDown={onKey(() => navigate(entityPath(r)))} onClick={() => navigate(entityPath(r))}>{render(r)}</li>)}</ul>;
}
// 4.1-E 상단 인사·바로가기 (AI 호출 없음, 저장된 자료로만 표시)
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function RecentDocs({ store }) {
  const rows = recentDocs(store.user.id).map((id) => store.get(id)).filter((r) => r && ENTITIES[r.type] && !ENTITIES[r.type].hiddenType).slice(0, 6);
  if (!rows.length) return null;
  return (
    <div className="card mb-16" data-testid="recent-docs"><div className="card-h"><h2>최근 본 자료</h2><span className="small muted">이 브라우저 기준</span></div>
      <div className="card-b row" style={{ gap: 6, flexWrap: 'wrap' }}>{rows.map((r) => <button key={r.id} className="btn sm" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }} onClick={() => navigate(entityPath(r))}>{ENTITIES[r.type].label} · {titleOf(r)}</button>)}</div></div>
  );
}
function DashGreeting({ store, d, today }) {
  const [ask, setAsk] = useState('');
  const last = [...d.info, ...d.changes, ...d.incidents].reduce((m, r) => (r.createdAt > m ? r.createdAt : m), '');
  const wd = WEEK[new Date(`${today}T12:00:00+09:00`).getUTCDay()];
  const quick = [['오늘의 브리핑', '/briefing'], ['자동 정보 수집함', '/inbox'], ['AI 업무 대응센터', '/recs'], ['나의 업무', '/tasks?open=1'], ['안전보건 캘린더', '/calendar']]
    .filter(([, to]) => store.canGo(to)); // 5.5-B 이 계정이 쓸 수 없는 화면 바로가기는 표시하지 않음
  return (
    <div className="dash-hello card card-b mb-16">
      <div className="grow"><div className="small muted">{fmtDate(today)} ({wd}) · 한국 표준시</div><h2 style={{ margin: '2px 0 4px', fontSize: 18 }}>{store.user.name}님, 안녕하세요.</h2>
        <div className="small muted">마지막 정보 등록: {last ? fmtDateTime(last) : '아직 등록된 정보가 없습니다'}</div></div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{quick.map(([l, to]) => <button key={to} className="btn sm" onClick={() => navigate(to)}>{l}</button>)}</div>
      {/* 5.5-N 빠른 업무 생성·AI 질문 */}
      <div className="row dash-quick" style={{ gap: 6, flexWrap: 'wrap', width: '100%' }} data-testid="dash-quick">
        {store.canEdit && <button className="btn sm primary" onClick={() => store.openForm({ type: 'task' })}>+ 업무 만들기</button>}
        {store.canGo('/assistant') && <form className="row nowrap grow" onSubmit={(e) => { e.preventDefault(); if (ask.trim()) navigate(`/assistant?q=${encodeURIComponent(ask.trim())}`); }}>
          <input className="input sm grow" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="AI 업무비서에게 묻기" aria-label="AI 질문" /><button className="btn sm">질문</button></form>}
      </div>
    </div>
  );
}
function AdminSummary() {
  const [s, setS] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/api/admin/members/summary').then((r) => setS(r.stats)).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="card mb-16"><div className="card-h"><h2>관리자 요약 — 일반회원</h2><a href="/members-admin" className="small" onClick={(e) => { e.preventDefault(); navigate('/members-admin'); }}>회원 관리센터 →</a></div>
      <div className="card-b">{err ? <span className="small" style={{ color: 'var(--red)' }}>조회 오류: {err}</span> : !s ? <span className="small muted">불러오는 중…</span> : <div className="stat-strip"><span>전체 회원<b>{s.total}</b></span><span>오늘 가입<b>{s.today}</b></span><span>최근 7일 가입<b>{s.week}</b></span><span>이용정지<b>{s.suspended}</b></span><span>회원 AI 사용(누적)<b>{s.aiCalls}</b></span></div>}
        <div className="small muted mt-8">자동 수집·AI 분석·사용량·백업 상태는 '시스템 상태 진단'에서 확인합니다.</div></div>
    </div>
  );
}
// 4.1-F 위젯 구성(표시·순서·크기) — 사용자·화면 크기(PC/모바일)별로 이 브라우저에 저장
function DashboardWidgets({ store, widgets }) {
  const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
  const key = `si:dash:${store.user.id}:${mobile ? 'm' : 'pc'}`;
  // 5.5-B '전체 보기' 화면을 이 계정이 쓸 수 없는 위젯(예: 사업장 계정의 콘텐츠 현황)은 늘 비어 보이므로 숨김
  const avail = widgets.filter((w) => !w.hide && (!w.more || store.canGo(w.more)));
  const [cfg, setCfg] = useState(() => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } });
  const [edit, setEdit] = useState(false);
  const save = (c) => { setCfg(c); if (c) localStorage.setItem(key, JSON.stringify(c)); else localStorage.removeItem(key); saveDesk(store.user.id); };
  useEffect(() => { const on = () => { try { setCfg(JSON.parse(localStorage.getItem(key) || 'null')); } catch { /* 무시 */ } }; window.addEventListener('si:desk', on); return () => window.removeEventListener('si:desk', on); }, [key]);
  const order = [...(cfg?.order || []).filter((k) => avail.some((w) => w.key === k)), ...avail.map((w) => w.key).filter((k) => !(cfg?.order || []).includes(k))];
  const hidden = new Set(cfg?.hidden || []);
  const sizeOf = (w) => cfg?.size?.[w.key] || w.size || 1;
  const move = (k, dir) => { const o = [...order]; const i = o.indexOf(k); const j = i + dir; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save({ ...cfg, order: o }); };
  const byKey = Object.fromEntries(avail.map((w) => [w.key, w]));
  return (<>
    <div className="row between mb-8"><span className="small muted">{cfg ? '사용자 구성 적용 중' : '기본 구성'}{mobile ? ' (모바일 배치)' : ''}</span><button className="btn sm" onClick={() => setEdit(!edit)} aria-expanded={edit}>{edit ? '위젯 설정 닫기' : '위젯 설정'}</button></div>
    {edit && <div className="card card-b mb-16" data-testid="widget-settings">
      <p className="small muted">표시할 위젯을 고르고 순서와 너비를 정합니다. 권한이 없는 위젯은 목록에 나오지 않습니다.</p>
      <ul className="widget-cfg">{order.map((k, i) => { const w = byKey[k]; return <li key={k}><label className="check grow"><input type="checkbox" checked={!hidden.has(k)} onChange={(e) => { const h = new Set(hidden); if (e.target.checked) h.delete(k); else h.add(k); save({ ...cfg, order, hidden: [...h] }); }} /> {w.title}</label>
        <select className="input sm" style={{ width: 'auto' }} aria-label={`${w.title} 너비`} value={sizeOf(w)} onChange={(e) => save({ ...cfg, order, size: { ...(cfg?.size || {}), [k]: Number(e.target.value) } })}><option value={1}>좁게</option><option value={2}>보통</option><option value={3}>전체 너비</option></select>
        <button className="btn xs" disabled={i === 0} onClick={() => move(k, -1)} aria-label={`${w.title} 위로`}>↑</button><button className="btn xs" disabled={i === order.length - 1} onClick={() => move(k, 1)} aria-label={`${w.title} 아래로`}>↓</button></li>; })}</ul>
      <button className="btn sm" onClick={() => save(null)}>기본 구성 복원</button>
    </div>}
    <div className="dash-grid">{order.filter((k) => !hidden.has(k)).map((k) => { const w = byKey[k]; return <div key={k} className={`dash-cell s${sizeOf(w)}`} data-widget={k}>{w.bare ? w.el : <Widget title={w.title} more={w.more}>{w.el}</Widget>}</div>; })}</div>
  </>);
}
const T = ({ r, sub }) => <div className="wt"><div className="t"><DemoBadge rec={r} /> {titleOf(r)}</div>{sub && <div className="small muted">{sub}</div>}</div>;

export default function Dashboard() {
  const store = useStore();
  const today = kstToday();
  const ws = weekStart(today);
  const ym = today.slice(0, 7);
  const d = useMemo(() => {
    const info = store.scoped('info');
    const changes = store.scoped('law_change');
    const incidents = store.scoped('incident');
    const tasks = store.scoped('task');
    const contents = store.scoped('content');
    const certs = store.scoped('cert');
    const ra = store.scoped('ra');
    const byNew = (a, b) => b.createdAt.localeCompare(a.createdAt);
    const openTasks = tasks.filter((t) => !['완료', '보류', '해당 없음'].includes(t.data.status));
    const activeCerts = certs.filter((c) => !['인정', '미인정', '보류'].includes(c.data.status));
    let rates = activeCerts.map((c) => store.get(c.data.checklistId)).filter(Boolean).map((c) => checklistRate(c.data.items)).filter((x) => x !== null);
    if (!rates.length) rates = store.scoped('checklist').filter((c) => !c.data.isTemplate && /인정/.test(c.data.ctype || '')).map((c) => checklistRate(c.data.items)).filter((x) => x !== null);
    const certRate = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
    const contentActive = contents.filter((c) => !['제작 완료', '배포 완료', '보류', '주제 발굴'].includes(c.data.status));
    // 월별 추이 (최근 12개월)
    const months = []; let m = ym;
    for (let i = 0; i < 12; i++) { months.unshift(m); m = prevYm(m); }
    const trend = months.map((mm) => ({
      label: `${Number(mm.slice(5))}월`, full: mm,
      collected: info.filter((r) => kstDate(r.createdAt).startsWith(mm)).length + incidents.filter((r) => kstDate(r.createdAt).startsWith(mm)).length + changes.filter((r) => kstDate(r.createdAt).startsWith(mm)).length,
      done: tasks.filter((t) => t.data.status === '완료' && (t.data.doneAt || kstDate(t.updatedAt)).startsWith(mm)).length,
    }));
    // 이번 달 일정
    const events = [];
    const addEv = (r, date, label) => { if (date && date.startsWith(ym)) events.push({ r, date, label }); };
    for (const c of changes) { for (const d of effectiveDatesOf(c)) addEv(c, d, '시행일'); addEv(c, c.data.promulgatedAt, '공포일'); }
    for (const t of openTasks) addEv(t, t.data.dueAt, '완료 예정');
    for (const c of contents) if (!['배포 완료', '보류'].includes(c.data.status)) addEv(c, c.data.dueAt, '콘텐츠 완료 예정');
    for (const c of certs) { addEv(c, c.data.auditAt, '심사 예정'); addEv(c, c.data.validUntil, '유효기간 만료'); }
    for (const e of store.scoped('event')) addEv(e, e.data.date, e.data.kind || '일정');
    for (const r of ra) addEv(r, r.data.dueAt, '위험성평가');
    events.sort((a, b) => a.date.localeCompare(b.date));
    return {
      info, changes, incidents, tasks, contents, openTasks, certRate, contentActive, trend, events, ra,
      kpi: {
        total: info.length,
        week: info.filter((r) => kstDate(r.createdAt) >= ws).length,
        month: info.filter((r) => kstDate(r.createdAt).startsWith(ym)).length,
        unreviewed: info.filter((r) => ['신규 등록', '검토 예정'].includes(r.data.reviewStatus)).length,
        important: info.filter((r) => ['긴급', '중요'].includes(r.data.priority)).length,
        upcoming: changes.filter((r) => nextEffective(r, today)).length,
        open: openTasks.length,
        overdue: tasks.filter((t) => isOverdue(t, today)).length,
        content: contentActive.length,
      },
      mustSee: info.filter((r) => ['긴급', '중요'].includes(r.data.priority) && r.data.reviewStatus !== '검토 완료').sort((a, b) => OPT.priority.indexOf(a.data.priority) - OPT.priority.indexOf(b.data.priority) || byNew(a, b)).slice(0, 6),
      recent: [...info].sort(byNew).slice(0, 7),
      recentChanges: [...changes].sort(byNew).slice(0, 6),
      imminent: [...changes.map((c) => ({ ...c, data: { ...c.data, effectiveAt: nextEffective(c, today) } })).filter((c) => c.data.effectiveAt), ...info.filter((i) => i.data.effectiveAt >= today)].sort((a, b) => a.data.effectiveAt.localeCompare(b.data.effectiveAt)).slice(0, 6),
      recentInc: [...incidents].sort((a, b) => (b.data.occurredAt || b.createdAt).localeCompare(a.data.occurredAt || a.createdAt)).slice(0, 6),
      raIssues: [...ra.filter((r) => r.data.reviewFlag || ['긴급', '중요'].includes(r.data.priority)), ...info.filter((i) => (i.data.infoTypes || []).includes('위험성평가') || (i.data.workAreas || []).includes('위험성평가'))].sort(byNew).slice(0, 6),
    };
  }, [store, today, ws, ym]);

  const K = [
    { k: '전체 등록 정보', v: d.kpi.total, to: '/info' },
    { k: '금주 신규 정보', v: d.kpi.week, to: '/info?since=week' },
    { k: '금월 신규 정보', v: d.kpi.month, to: '/info?since=month' },
    { k: '미검토 정보', v: d.kpi.unreviewed, to: '/info?unreviewed=1', cls: d.kpi.unreviewed ? 'warn' : '' },
    { k: '중요 정보', v: d.kpi.important, to: '/info?important=1', cls: d.kpi.important ? 'warn' : '' },
    { k: '시행 예정 법령', v: d.kpi.upcoming, to: '/changes?view=upcoming' },
    { k: '후속조치 진행', v: d.kpi.open, to: '/tasks?open=1' },
    { k: '기한 초과 업무', v: d.kpi.overdue, to: '/tasks?overdue=1', cls: d.kpi.overdue ? 'alert' : 'good' },
    { k: '재인정심사 대비 진행률', v: d.certRate === null ? '-' : d.certRate, unit: d.certRate === null ? '' : '%', to: '/certs', s: '체크리스트 완료 기준 내부 준비율' },
    { k: '콘텐츠 제작 진행', v: d.kpi.content, to: '/contents?active=1' },
  ];
  const industries = ['레미콘', '석산', '아스콘', '공통'];
  const cStatus = [
    ['기획 단계', ['주제 발굴', '제작 예정', '자료 수집 중', '기획 중'], 'var(--gray)'],
    ['제작·검토', ['제작 중', '검토 중', '수정 중'], 'var(--series-1)'],
    ['완료·배포', ['제작 완료', '배포 완료'], 'var(--green)'],
    ['보류', ['보류'], 'var(--border-strong)'],
  ];
  const scopeLabel = { real: '실제 데이터만 집계 (예시 데이터 제외)', all: '예시(DEMO) 포함 전체 집계', demo: '예시(DEMO) 데이터만 집계' }[store.scope];

  return (
    <div>
      <PageHead title="통합 대시보드" desc={`${fmtDate(today)} 기준 · 한국 표준시`}>
        <span className="small muted">{scopeLabel}</span>
        <select className="input sm" style={{ width: 'auto' }} value={store.scopeSetting} onChange={(e) => store.setScopeOverride(e.target.value)} aria-label="집계 범위">
          <option value="auto">자동 (실제 데이터 등록 시 예시 제외)</option><option value="real">실제 데이터만</option><option value="all">예시 포함 전체</option><option value="demo">예시 데이터만</option>
        </select>
      </PageHead>
      {!store.hasReal && store.records.some((r) => r.demo) && <div className="notice demo mb-16"><div>현재 화면은 <b>예시(DEMO) 데이터</b>로 구성되어 있습니다. 실제 정보를 등록하면 예시 데이터는 집계에서 자동으로 제외되며, 환경설정에서 일괄 삭제할 수 있습니다.</div></div>}

      <DashGreeting store={store} d={d} today={today} />
      <RecentDocs store={store} />
      <DashboardWidgets store={store} widgets={[
        { key: 'top', title: '오늘의 확인사항·AI 추천업무', size: 3, el: <DashTop /> , bare: true },
        { key: 'monitor', title: '자동 수집·분석 현황', size: 3, el: <MonitorDashboard />, bare: true, hide: store.isSiteUser },
        { key: 'admin', title: '관리자 요약(신규 가입회원)', size: 3, el: <AdminSummary />, bare: true, hide: !store.isAdmin },
        { key: 'kpi', title: '등록 정보·업무 현황 지표', size: 3, bare: true, el: <><h2 style={{ margin: '8px 0', fontSize: 16 }}>등록 정보·업무 현황</h2><div className="kpis">{K.map((x) => <button key={x.k} className={`kpi ${x.cls || ''}`} onClick={() => navigate(x.to)}><div className="k">{x.k}</div><div className="v">{x.v}<small>{x.unit ?? '건'}</small></div>{x.s && <div className="s">{x.s}</div>}</button>)}</div></> },
        { key: 'mustSee', title: '반드시 확인해야 할 중요 정보', more: '/info?important=1', el: <WList items={d.mustSee} empty="미검토 중요 정보가 없습니다." render={(r) => <><Badge v={r.data.priority} /><T r={r} sub={`${r.data.reviewStatus} · ${r.data.sourceOrg || ''}`} /><div className="wm">{fmtDate(r.data.postedAt || r.createdAt)}</div></>} /> },
        { key: 'recent', title: '최근 등록된 산업안전보건 정보', more: '/info', el: <WList items={d.recent} render={(r) => <><T r={r} sub={(r.data.infoTypes || []).join(', ')} /><div className="wm">{fmtDate(r.createdAt)}</div></>} /> },
        { key: 'changes', title: '최근 법령 및 지침 변경사항', more: '/changes', el: <WList items={d.recentChanges} render={(r) => <><T r={r} sub={`${r.data.changeType || ''} · 공포 ${fmtDate(r.data.promulgatedAt) || '-'}`} /><div className="wm"><Badge v={r.data.applicability} /></div></>} /> },
        { key: 'imminent', title: '시행일이 임박한 법령 및 제도', more: '/changes?view=upcoming', el: <WList items={d.imminent} render={(r) => { const n = daysBetween(today, r.data.effectiveAt); return <><Badge cls={n <= 7 ? 'red' : n <= 30 ? 'orange' : 'gray'}>{dday(r.data.effectiveAt)}</Badge><T r={r} sub={`시행 ${fmtDate(r.data.effectiveAt)}`} /></>; }} /> },
        { key: 'incidents', title: '최근 중대재해 및 주요 산업재해 사례', more: '/incidents', el: <WList items={d.recentInc} render={(r) => <><Badge v={r.data.accidentType} cls="red" /><T r={r} sub={`${(r.data.industries || []).join(', ')} · 원인 ${r.data.causeStatus || '-'}`} /><div className="wm">{fmtDate(r.data.occurredAt)}</div></>} /> },
        { key: 'ra', title: '위험성평가 관련 주요 이슈', more: '/ra', el: <WList items={d.raIssues} render={(r) => <><T r={r} sub={r.type === 'ra' ? `${r.data.section} · ${r.data.topic || ''}` : '정보'} />{r.data.reviewFlag && <Badge cls="orange">검토 필요</Badge>}</>} /> },
        { key: 'tasks', title: '미완료 후속조치', more: '/tasks?open=1', size: 2, el: <WList items={[...d.openTasks].sort((a, b) => (a.data.dueAt || '9999').localeCompare(b.data.dueAt || '9999')).slice(0, 8)} render={(r) => <><T r={r} sub={`${r.data.taskType || ''} · ${store.userName(r.data.assignee) || '담당 미지정'}`} /><div className="wm">{isOverdue(r) ? <Badge cls="red">기한 초과</Badge> : <Badge v={r.data.status} />}<div>{r.data.dueAt ? `~${fmtDate(r.data.dueAt)}` : ''}</div></div></>} /> },
        { key: 'events', title: '이번 달 주요 일정', more: '/calendar', el: d.events.length ? <ul className="wlist">{d.events.slice(0, 9).map((e, i) => <li key={i} onClick={() => navigate(entityPath(e.r))}><div className="wm" style={{ textAlign: 'left', width: 52 }}><b>{e.date.slice(8)}일</b><div>{dday(e.date)}</div></div><T r={e.r} sub={e.label} /></li>)}</ul> : <div className="empty" style={{ padding: 20 }}>이번 달 일정이 없습니다.</div> },
        { key: 'industry', title: '업종별 신규 정보 (최근 30일)', el: <div className="card-b">
            {industries.map((ind) => {
              const n = d.info.filter((r) => (r.data.industries || []).includes(ind) && daysBetween(kstDate(r.createdAt), today) <= 30).length;
              const max = Math.max(1, ...industries.map((x) => d.info.filter((r) => (r.data.industries || []).includes(x) && daysBetween(kstDate(r.createdAt), today) <= 30).length));
              return <div key={ind} className="row nowrap mb-8" style={{ cursor: 'pointer' }} onClick={() => navigate(`/industry/${ind}`)}><span style={{ width: 56 }}>{ind}</span><div className="progress grow"><i style={{ width: `${(n / max) * 100}%`, background: 'var(--series-1)' }} /></div><b style={{ width: 30, textAlign: 'right' }}>{n}</b></div>;
            })}
          </div> },
        { key: 'contents', title: '콘텐츠 제작 진행 현황', more: '/contents', el: <div className="card-b">
            <StackBar parts={cStatus.map(([label, sts, color]) => ({ label, color, value: d.contents.filter((c) => sts.includes(c.data.status)).length }))} />
            <ul className="wlist mt-8" style={{ margin: '8px -16px -14px' }}>
              {d.contentActive.slice(0, 4).map((r) => <li key={r.id} onClick={() => navigate(entityPath(r))}><T r={r} sub={`${r.data.contentType || ''} · ${r.data.status}`} /><div className="wm">{r.data.dueAt ? fmtDate(r.data.dueAt) : ''}</div></li>)}
            </ul>
          </div> },
        { key: 'certs', title: '재인정심사 대비 현황', more: '/certs', el: <div className="card-b">
            {store.scoped('cert').length === 0 ? <Empty>등록된 인정·재인정심사 관리 건이 없습니다.</Empty> : store.scoped('cert').map((c) => {
              const chk = store.get(c.data.checklistId); const rate = chk ? checklistRate(chk.data.items) : null;
              return <div key={c.id} className="mb-16" style={{ cursor: 'pointer' }} onClick={() => navigate(entityPath(c))}><div className="row between"><b className="small"><DemoBadge rec={c} /> {store.get(c.data.site)?.data.name || c.data.title}</b><span className="small muted">심사 {fmtDate(c.data.auditAt) || '-'} {c.data.auditAt && dday(c.data.auditAt)}</span></div><Progress value={rate ?? 0} /><div className="small muted">공식 심사점수: {c.data.officialScore || '미통보'} (내부 준비율과 별개)</div></div>;
            })}
          </div> },
        { key: 'trend', title: '월별 정보 수집 및 업무 처리 추이 (최근 12개월)', size: 3, el: <div className="card-b"><GroupedBars data={d.trend} series={[{ key: 'collected', label: '수집·등록 정보(정보·법령변경·재해사례)', color: 'var(--series-1)' }, { key: 'done', label: '완료된 업무·후속조치', color: 'var(--series-2)' }]} /></div> },
      ]} />
    </div>
  );
}
