// 8단계 안전보건 종합상황실(1차: 핵심 흐름) — 로그인 → 오늘의 브리핑 → 중요정보 → 사업장별 미처리 → 업무 등록 → 진행현황 → 경영진 보고서.
// 수치는 서버(/api/cc8/overview)가 공통 집계기준(shared/command8.js)으로 계산한 프로그램 계산값이다. AI 호출 없음.
import React, { useCallback, useEffect, useState } from 'react';
import { useStore, navigate, useRoute } from '../store.jsx';
import { SitesTab, InspectTab, PerfTab, ReportTab } from './Command8Tabs.jsx';
import { AlertsTab, TrendsHub, RaEduTab } from './Command8Tabs3.jsx';
import { DiagPanel } from './Command8Tabs6.jsx';
import { MyPanel } from './Command8Tabs5.jsx';
import { WorkHub } from './Command8Tabs4.jsx';
import { api } from '../api.js';
import { fmtDate, kstToday, entityPath } from '../util.js';
import { PageHead, Badge, Empty, Spinner } from '../components/ui.jsx';
import './Command8.css';

const ROLE = { admin: '최고관리자', user: '본사 안전보건 담당자', site: '사업장 담당자', viewer: '조회 전용(경영진 등)' };
const PERIODS = [['today', '오늘'], ['7d', '최근 7일'], ['30d', '최근 30일'], ['month', '이번 달'], ['lastMonth', '지난달']];
const go = (to) => (e) => { e.preventDefault(); navigate(to); };
// 8-B 상단 탭(주소에 ?tab= 으로 남아 즐겨찾기·뒤로 가기에서 같은 탭·스크롤 위치로 돌아온다)
export const CC8_TABS = [['overview', '종합현황'], ['alerts', '조기경보'], ['today', '오늘의 업무'], ['trends', '외부 동향'], ['sites', '사업장 현황'], ['inspect', '현장점검 및 개선'], ['raedu', '위험성평가·교육'], ['perf', '성과 및 통계'], ['report', '경영진 보고']];
const fmtTime = (iso) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '');

function ItemList({ items, more, href }) {
  if (!items?.length) return <div className="small muted">해당 자료가 없습니다.</div>;
  return (
    <>
      <ul className="cc8-items">
        {items.map((r) => <li key={r.id}><a href={entityPath(r)} onClick={go(entityPath(r))}>{r.code}</a> {r.title} <span className="small muted">{[r.flow, r.priority, r.due && `기한 ${fmtDate(r.due)}`].filter(Boolean).join(' · ')}</span></li>)}
      </ul>
      {more > 0 && <div className="small muted">외 {more}건 — {href ? <a href={href} onClick={go(href)}>전체 목록에서 보기</a> : '전체 목록에서 확인'}</div>}
    </>
  );
}

export function Command8Page() {
  const store = useStore();
  const { query } = useRoute();
  const tab = CC8_TABS.some(([k]) => k === query.tab) ? query.tab : 'overview';
  const key = `cc8:${store.user.uid || store.user.id || 'me'}`;
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(key) || '{}'); } catch { return {}; } })();
  const [period, setPeriod] = useState(saved.period || '7d');
  const [sites, setSites] = useState(saved.sites || []);
  const [d, setD] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [openCard, setOpenCard] = useState(saved.openCard || ''); const [openSite, setOpenSite] = useState(null);
  const [made, setMade] = useState({});
  // 8-P 내 화면 기본 조회기간·기본 사업장: 이번 접속에서 고른 값이 없을 때만 적용
  const myDefaults = useCallback(({ period: p, sites: ss }) => { if (saved.period) return; if (p) setPeriod(p); if (ss?.length && !store.isSiteUser) setSites(ss); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try { setD(await api.get(`/api/cc8/overview?period=${period}${sites.length ? `&sites=${sites.join(',')}` : ''}`)); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }, [period, sites]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { sessionStorage.setItem(key, JSON.stringify({ period, sites, openCard })); }, [key, period, sites, openCard]);

  const addTask = async (b) => {
    try {
      const r = await api.post('/api/records', { type: 'task', links: [b.id], data: { title: `확인: ${b.title}`.slice(0, 200), status: '미착수', startAt: kstToday(), priority: ['긴급', '중요'].includes(b.priority) ? b.priority : '일반', memo: `종합상황실 브리핑에서 등록\n근거: ${b.code} ${b.title}${b.action ? `\n권장 확인사항(자료에 적힌 내용): ${b.action}` : ''}` } });
      setMade((m) => ({ ...m, [b.id]: { ok: true, rec: r.record } })); store.toast('업무를 등록했습니다. 진행현황에서 확인할 수 있습니다.'); store.sync(); load();
    } catch (e) {
      if (e.status === 409) setMade((m) => ({ ...m, [b.id]: { ok: false, dup: e.body?.duplicates?.[0] } }));
      else store.toast(e.message, 'error');
    }
  };
  const toggleSite = (id) => setSites((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].sort((a, b) => a - b)));
  const card = d?.top.find((c) => c.key === openCard);
  const reportHref = `/execreport/new?period=${period === 'lastMonth' ? 'lastMonth' : 'month'}`;

  return (
    <div className="cc8" data-testid="cc8">
      <PageHead title="안전보건 종합상황실" crumb="01. 홈" desc="오늘 확인할 사항·중요 정보·사업장별 미처리 업무를 한 화면에서 봅니다. 모든 수치는 등록 자료를 서버가 같은 기준으로 집계한 프로그램 계산값입니다(AI 추정 아님)." />

      <section className="cc8-bar card" aria-label="조회 조건">
        <div className="cc8-bar-row">
          <div><b data-testid="cc8-date">{d ? `${d.today} (${d.weekday})` : kstToday()}</b> <span className="muted">· {store.user.name} · <span data-testid="cc8-role">{ROLE[store.user.role] || store.user.role}</span></span></div>
          <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="small muted" htmlFor="cc8-period">조회기간</label>
            <select id="cc8-period" className="input sm" style={{ width: 'auto' }} value={period} onChange={(e) => setPeriod(e.target.value)} data-testid="cc8-period">{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button className="btn sm" onClick={load} disabled={busy} data-testid="cc8-refresh">{busy ? <Spinner /> : '새로 고침'}</button>
          </div>
        </div>
        {d && <div className="cc8-bar-row small">
          <div>범위: <b data-testid="cc8-scope">{d.selection.text}</b> · {d.scopeText} · 자료 기준 {fmtTime(d.asOf)}{d.cache ? ' (같은 자료 기준 재사용)' : ''}{d.range && ` · 기간 ${d.range.from}~${d.range.to}`}</div>
          {store.user.role !== 'site' && d.siteOptions.length > 0 && <details className="cc8-sites"><summary>사업장 선택({sites.length ? `${sites.length}곳` : '전체'})</summary>
            <div className="cc8-site-opts">{d.siteOptions.map((s) => <label key={s.id}><input type="checkbox" checked={sites.includes(s.id)} onChange={() => toggleSite(s.id)} data-testid={`cc8-site-${s.id}`} /> {s.name}</label>)}
              {sites.length > 0 && <button className="btn xs" onClick={() => setSites([])}>전체 사업장</button>}</div></details>}
        </div>}
      </section>

      <nav className="cc8-tabs" role="tablist" aria-label="종합상황실 보기">
        {CC8_TABS.map(([k, l]) => <a key={k} role="tab" aria-selected={tab === k} className={`cc8-tab${tab === k ? ' on' : ''}`} href={k === 'overview' ? '/command' : `/command?tab=${k}`} onClick={go(k === 'overview' ? '/command' : `/command?tab=${k}`)} data-testid={`cc8-tab-${k}`}>{l}</a>)}
      </nav>

      {tab === 'today' && <WorkHub store={store} sites={sites} work={d?.work} />}
      {tab === 'alerts' && <AlertsTab store={store} sites={sites} />}
      {tab === 'trends' && <TrendsHub period={period} store={store} />}
      {tab === 'raedu' && <RaEduTab store={store} sites={sites} />}
      {tab === 'sites' && <SitesTab period={period} sites={sites} store={store} detail={query.site ? Number(query.site) : null} />}
      {tab === 'inspect' && <InspectTab period={period} sites={sites} />}
      {tab === 'perf' && <PerfTab store={store} />}
      {tab === 'report' && <ReportTab store={store} period={period} />}

      {tab === 'overview' && <MyPanel store={store} onDefaults={myDefaults} />}
      {tab === 'overview' && error && <div className="card cc8-error" role="alert">자료를 불러오지 못했습니다: {error} <button className="btn xs" onClick={load}>다시 시도</button></div>}
      {tab === 'overview' && !d && !error && <div className="card"><Spinner /> 불러오는 중…</div>}

      {tab === 'overview' && d && <>
        <section className="cc8-cards" aria-label="주요 현황">
          {d.top.map((c) => (
            <button key={c.key} className={`cc8-card${openCard === c.key ? ' on' : ''}${['urgent', 'overdue'].includes(c.key) && c.value ? ' alert' : ''}`} onClick={() => setOpenCard(openCard === c.key ? '' : c.key)} aria-expanded={openCard === c.key} data-testid={`cc8-card-${c.key}`} title={c.desc}>
              <span className="cc8-card-l">{['urgent', 'overdue'].includes(c.key) && c.value ? '⚠ ' : ''}{c.label}</span>
              <span className="cc8-card-v">{c.value === null ? <span className="muted">대상 없음</span> : <>{c.value}<small>{c.unit}</small></>}</span>
              {c.text && c.value !== null && <span className="small muted">{c.text}</span>}
            </button>
          ))}
        </section>
        {card && <section className="card cc8-drill" data-testid="cc8-drill">
          <div className="card-h"><b>{card.label}</b> <span className="small muted">— {card.desc}</span></div>
          <div className="card-b">
            {card.formula && <div className="small mb-8">계산식: {card.formula} · 분자 {card.numerator} · 분모 {card.denominator}</div>}
            <ItemList items={card.items} more={card.more} href={card.href} />
            {card.href && store.canGo(card.href) && <a className="btn xs mt-8" href={card.href} onClick={go(card.href)}>관련 목록 화면으로</a>}
          </div>
        </section>}

        <div className="cc8-grid">
          <section className="card" aria-label="오늘의 핵심 브리핑" data-testid="cc8-brief">
            <div className="card-h"><b>오늘의 핵심 브리핑</b> <span className="small muted">중요도·시행일·영향도 규칙으로 고른 미검토 자료(최대 10건, 규칙 계산 — AI 생성 문장 아님)</span></div>
            <div className="card-b">
              {d.briefing.length ? <ol className="cc8-brief">{d.briefing.map((b) => (
                <li key={b.id} data-testid={`cc8-brief-${b.id}`}>
                  <div><Badge>{b.kind}</Badge> {b.priority && <Badge v={b.priority} />} <a href={entityPath(b)} onClick={go(entityPath(b))}><b>{b.title}</b></a></div>
                  {b.summary && <div className="small">{b.summary}</div>}
                  <div className="small muted">{[b.due && `관련 일자 ${fmtDate(b.due)}`, b.impact && `영향도 ${b.impact.v}(${b.impact.by})`, b.action && `자료에 적힌 확인사항: ${b.action}`].filter(Boolean).join(' · ')}</div>
                  {store.canEdit && <div className="mt-4">{made[b.id]?.ok ? <span className="small">업무 등록됨 — <a href={entityPath(made[b.id].rec)} onClick={go(entityPath(made[b.id].rec))}>{made[b.id].rec.code}</a></span>
                    : made[b.id] ? <span className="small">같은 업무가 이미 처리 중입니다{made[b.id].dup ? <> — <a href={`/tasks/${made[b.id].dup.id}`} onClick={go(`/tasks/${made[b.id].dup.id}`)}>{made[b.id].dup.code || '기존 업무'}</a></> : ''}</span>
                    : <button className="btn xs" onClick={() => addTask(b)} data-testid={`cc8-task-${b.id}`}>확인 업무로 등록</button>}</div>}
                </li>))}</ol> : <Empty icon="✅">새로 확인할 중요 자료가 없습니다. 이미 검토한 자료는 바뀌지 않는 한 다시 보여 주지 않습니다.</Empty>}
            </div>
          </section>

          <section className="card" aria-label="오늘 처리할 업무" data-testid="cc8-work">
            <div className="card-h"><b>오늘 처리할 업무</b></div>
            <div className="card-b">
              {d.work.map((g) => <details key={g.label} className="cc8-work" open={g.value > 0 && g.value <= 5}><summary>{g.label} <b>{g.value}</b>건</summary><ItemList items={g.items} /></details>)}
            </div>
          </section>
        </div>

        <section className="card cc8-sitetable" aria-label="사업장별 미처리 사항" data-testid="cc8-sitetable">
          <div className="card-h"><b>사업장별 미처리 사항</b> <span className="small muted">사업장명 순 — 순위·우열 판단 아님. 업무가 없는 사업장은 안전하다는 뜻이 아닙니다.</span></div>
          <div className="card-b">
            {d.sites.length ? <div className="table-wrap"><table className="tbl compact">
              <thead><tr><th>사업장</th><th className="hide-sm">업종</th><th>미처리</th><th>기한 초과</th><th className="hide-sm">보완 요청</th><th className="hide-sm">제출·검토 대기</th><th title="공통 업무에서 배정된 사업장 업무 기준(최종 완료 ÷ 대상 − 해당 없음 승인 − 취소)">배정 업무 완료율</th><th className="hide-sm">상태</th></tr></thead>
              <tbody>{d.sites.map((s) => <React.Fragment key={s.id}>
                <tr className={openSite === s.id ? 'on' : ''}><td><button className="linklike" onClick={() => setOpenSite(openSite === s.id ? null : s.id)} aria-expanded={openSite === s.id} data-testid={`cc8-siterow-${s.id}`}>{s.name}</button></td><td className="hide-sm small">{s.industry || '-'}</td>
                  <td>{s.open}</td><td>{s.overdue ? <b className="cc8-red">⚠ {s.overdue}</b> : 0}</td><td className="hide-sm">{s.supplement}</td><td className="hide-sm">{s.submitted}</td><td className="small nowrap">{s.rateText}</td><td className="hide-sm small">{s.status}</td></tr>
                {openSite === s.id && <tr><td colSpan={8}><ItemList items={s.items} />{store.canGo('/tasks/followup') && <a className="btn xs mt-4" href={`/tasks/followup?site=${s.id}`} onClick={go(`/tasks/followup?site=${s.id}`)}>이 사업장 진행현황</a>}</td></tr>}
              </React.Fragment>)}</tbody></table></div>
              : <Empty icon="🏭">등록된 사업장이 없습니다. 사업장 정보는 '05 사업장 관리 → 사업장'에서 등록합니다. 사업장 등록 전에도 공개 안전보건 정보·브리핑은 그대로 볼 수 있습니다.</Empty>}
          </div>
        </section>

        <section className="card cc8-next" aria-label="다음 단계">
          <div className="card-b row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <b>다음 단계</b>
            {store.canGo('/tasks/followup') && <a className="btn sm" href="/tasks/followup" onClick={go('/tasks/followup')} data-testid="cc8-progress">업무 진행현황 보기</a>}
            {store.canGo('/execreport/new') && <a className="btn sm" href={reportHref} onClick={go(reportHref)} data-testid="cc8-report">경영진 보고서 만들기</a>}
            <a className="btn sm" href="/" onClick={go('/')}>기존 메인 대시보드</a>
          </div>
        </section>

        <details className="card cc8-basis"><summary className="card-b">집계 기준 보기</summary><ul className="card-b small">{d.basis.map((t) => <li key={t}>{t}</li>)}
          <li>이번 조회에서 뺀 자료: 삭제 {d.excluded.deleted}건 · 집계 범위 밖(예시 자료 등) {d.excluded.scope}건 · 선택하지 않은 사업장 {d.excluded.otherSite}건</li></ul></details>
        {['admin', 'user'].includes(store.user.role) && <DiagPanel period={period} sites={sites} />}
      </>}
    </div>
  );
}
