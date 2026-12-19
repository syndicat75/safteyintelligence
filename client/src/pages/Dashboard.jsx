import React, { useMemo } from 'react';
import { useStore, navigate } from '../store.jsx';
import { nextEffective, effectiveDatesOf, titleOf, fmtDate, kstToday, kstDate, weekStart, isOverdue, checklistRate, dday, daysBetween, entityPath, prevYm, OPT } from '../util.js';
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
  return <ul className="wlist">{items.map((r) => <li key={r.id} onClick={() => navigate(entityPath(r))}>{render(r)}</li>)}</ul>;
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
    const openTasks = tasks.filter((t) => !['완료', '보류'].includes(t.data.status));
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

      <DashTop />
      {!store.isSiteUser && <MonitorDashboard />}
      <h2 style={{ margin: '8px 0', fontSize: 16 }}>등록 정보·업무 현황</h2>
      <div className="kpis">
        {K.map((x) => <button key={x.k} className={`kpi ${x.cls || ''}`} onClick={() => navigate(x.to)}><div className="k">{x.k}</div><div className="v">{x.v}<small>{x.unit ?? '건'}</small></div>{x.s && <div className="s">{x.s}</div>}</button>)}
      </div>

      <div className="grid g3">
        <Widget title="반드시 확인해야 할 중요 정보" more="/info?important=1">
          <WList items={d.mustSee} empty="미검토 중요 정보가 없습니다." render={(r) => <><Badge v={r.data.priority} /><T r={r} sub={`${r.data.reviewStatus} · ${r.data.sourceOrg || ''}`} /><div className="wm">{fmtDate(r.data.postedAt || r.createdAt)}</div></>} />
        </Widget>
        <Widget title="최근 등록된 산업안전보건 정보" more="/info">
          <WList items={d.recent} render={(r) => <><T r={r} sub={(r.data.infoTypes || []).join(', ')} /><div className="wm">{fmtDate(r.createdAt)}</div></>} />
        </Widget>
        <Widget title="최근 법령 및 지침 변경사항" more="/changes">
          <WList items={d.recentChanges} render={(r) => <><T r={r} sub={`${r.data.changeType || ''} · 공포 ${fmtDate(r.data.promulgatedAt) || '-'}`} /><div className="wm"><Badge v={r.data.applicability} /></div></>} />
        </Widget>
        <Widget title="시행일이 임박한 법령 및 제도" more="/changes?view=upcoming">
          <WList items={d.imminent} render={(r) => { const n = daysBetween(today, r.data.effectiveAt); return <><Badge cls={n <= 7 ? 'red' : n <= 30 ? 'orange' : 'gray'}>{dday(r.data.effectiveAt)}</Badge><T r={r} sub={`시행 ${fmtDate(r.data.effectiveAt)}`} /></>; }} />
        </Widget>
        <Widget title="최근 중대재해 및 주요 산업재해 사례" more="/incidents">
          <WList items={d.recentInc} render={(r) => <><Badge v={r.data.accidentType} cls="red" /><T r={r} sub={`${(r.data.industries || []).join(', ')} · 원인 ${r.data.causeStatus || '-'}`} /><div className="wm">{fmtDate(r.data.occurredAt)}</div></>} />
        </Widget>
        <Widget title="위험성평가 관련 주요 이슈" more="/ra">
          <WList items={d.raIssues} render={(r) => <><T r={r} sub={r.type === 'ra' ? `${r.data.section} · ${r.data.topic || ''}` : '정보'} />{r.data.reviewFlag && <Badge cls="orange">검토 필요</Badge>}</>} />
        </Widget>
      </div>

      <div className="grid g2 mt-16">
        <Widget title="미완료 후속조치" more="/tasks?open=1">
          <WList items={[...d.openTasks].sort((a, b) => (a.data.dueAt || '9999').localeCompare(b.data.dueAt || '9999')).slice(0, 8)} render={(r) => <><T r={r} sub={`${r.data.taskType || ''} · ${store.userName(r.data.assignee) || '담당 미지정'}`} /><div className="wm">{isOverdue(r) ? <Badge cls="red">기한 초과</Badge> : <Badge v={r.data.status} />}<div>{r.data.dueAt ? `~${fmtDate(r.data.dueAt)}` : ''}</div></div></>} />
        </Widget>
        <Widget title="이번 달 주요 일정" more="/calendar">
          {d.events.length ? <ul className="wlist">{d.events.slice(0, 9).map((e, i) => <li key={i} onClick={() => navigate(entityPath(e.r))}><div className="wm" style={{ textAlign: 'left', width: 52 }}><b>{e.date.slice(8)}일</b><div>{dday(e.date)}</div></div><T r={e.r} sub={e.label} /></li>)}</ul> : <div className="empty" style={{ padding: 20 }}>이번 달 일정이 없습니다.</div>}
        </Widget>
      </div>

      <div className="grid g3 mt-16">
        <Widget title="업종별 신규 정보 (최근 30일)">
          <div className="card-b">
            {industries.map((ind) => {
              const n = d.info.filter((r) => (r.data.industries || []).includes(ind) && daysBetween(kstDate(r.createdAt), today) <= 30).length;
              const max = Math.max(1, ...industries.map((x) => d.info.filter((r) => (r.data.industries || []).includes(x) && daysBetween(kstDate(r.createdAt), today) <= 30).length));
              return <div key={ind} className="row nowrap mb-8" style={{ cursor: 'pointer' }} onClick={() => navigate(`/industry/${ind}`)}><span style={{ width: 56 }}>{ind}</span><div className="progress grow"><i style={{ width: `${(n / max) * 100}%`, background: 'var(--series-1)' }} /></div><b style={{ width: 30, textAlign: 'right' }}>{n}</b></div>;
            })}
          </div>
        </Widget>
        <Widget title="콘텐츠 제작 진행 현황" more="/contents">
          <div className="card-b">
            <StackBar parts={cStatus.map(([label, sts, color]) => ({ label, color, value: d.contents.filter((c) => sts.includes(c.data.status)).length }))} />
            <ul className="wlist mt-8" style={{ margin: '8px -16px -14px' }}>
              {d.contentActive.slice(0, 4).map((r) => <li key={r.id} onClick={() => navigate(entityPath(r))}><T r={r} sub={`${r.data.contentType || ''} · ${r.data.status}`} /><div className="wm">{r.data.dueAt ? fmtDate(r.data.dueAt) : ''}</div></li>)}
            </ul>
          </div>
        </Widget>
        <Widget title="재인정심사 대비 현황" more="/certs">
          <div className="card-b">
            {store.scoped('cert').length === 0 ? <Empty>등록된 인정·재인정심사 관리 건이 없습니다.</Empty> : store.scoped('cert').map((c) => {
              const chk = store.get(c.data.checklistId); const rate = chk ? checklistRate(chk.data.items) : null;
              return <div key={c.id} className="mb-16" style={{ cursor: 'pointer' }} onClick={() => navigate(entityPath(c))}><div className="row between"><b className="small"><DemoBadge rec={c} /> {store.get(c.data.site)?.data.name || c.data.title}</b><span className="small muted">심사 {fmtDate(c.data.auditAt) || '-'} {c.data.auditAt && dday(c.data.auditAt)}</span></div><Progress value={rate ?? 0} /><div className="small muted">공식 심사점수: {c.data.officialScore || '미통보'} (내부 준비율과 별개)</div></div>;
            })}
          </div>
        </Widget>
      </div>

      <div className="card mt-16">
        <div className="card-h"><h2>월별 정보 수집 및 업무 처리 추이 (최근 12개월)</h2></div>
        <div className="card-b"><GroupedBars data={d.trend} series={[{ key: 'collected', label: '수집·등록 정보(정보·법령변경·재해사례)', color: 'var(--series-1)' }, { key: 'done', label: '완료된 업무·후속조치', color: 'var(--series-2)' }]} /></div>
      </div>
    </div>
  );
}
