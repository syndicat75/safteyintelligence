import { ScreenBoundary, ScrollTop } from './components/Resilience.jsx';
import { HelpButton, FirstGuide } from './components/ScreenHelp.jsx';
import { onKey } from './ux.js';
import { loadDesk, saveDesk } from './deskSync.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StoreProvider, useStore, useRoute, navigate } from './store.jsx';
import { api } from './api.js';
import { initFirebase, onAuth, logout as fbLogout } from './firebase.js';
import { clearBootCache } from './bootCache.js';
import { MENU } from '@shared/schema.js';
import { menuVisible } from '@shared/menuAccess.js';
import { ENTITIES, fmtDateTime, ROLE_LABEL } from './util.js';
import { Icon, ConfirmHost, Toasts, Spinner, Badge } from './components/ui.jsx';
import { FormHost } from './components/RecordForm.jsx';
import RecordDetail from './components/RecordDetail.jsx';
import Dashboard from './pages/Dashboard.jsx';
import { KpiListPage } from './pages/DashTop.jsx';
import * as L from './pages/Lists.jsx';
import ComparePage from './pages/Compare.jsx';
import IndustryPage from './pages/Industry.jsx';
import CalendarPage from './pages/Calendar.jsx';
import ReportsPage from './pages/Reports.jsx';
import * as GX from './pages/Guardians.jsx';
import * as PP from './pages/Ppt.jsx';
import SrtPage from './pages/Srt.jsx';
import { InspectDashboard, InspectNew, InspectWorkRoute, InspectLibrary } from './pages/Inspect.jsx';
import { InspectActions } from './pages/Inspect4.jsx';
import { ImproveList, ImproveDetailRoute } from './pages/Improve.jsx';
import * as I3 from './pages/Improve3.jsx';
import * as I4 from './pages/Improve4.jsx';
import * as I5 from './pages/Improve5.jsx';
import * as I6 from './pages/Improve6.jsx';
import { InspectCases, InspectFindRoute } from './pages/Inspect5.jsx';
import * as CR from './pages/Creative.jsx';
import * as EX from './pages/ExecReport.jsx';
import * as AS from './pages/Assistant.jsx';
import SearchPage from './pages/Search.jsx';
import SettingsPage from './pages/Settings.jsx';
import NotificationsPage, { kindOf, openNotification } from './pages/Notifications.jsx';
import MemberPage from './pages/Member.jsx';
import { DocReviewsPage } from './pages/DocReview.jsx';
import { MembersAdminPage, PubAdminPage, MemberPreviewPage } from './pages/MemberAdmin.jsx';
import AuthPage from './pages/Auth.jsx';
import { InstallButton } from './components/InstallApp.jsx';
import { InboxPage, InboxDetail, BriefingPage } from './pages/Monitor.jsx';
import { RecsPage } from './pages/Recs.jsx';
import { TodayPage } from './pages/Today.jsx';
import { Command8Page } from './pages/Command8.jsx';
import { MonitorPage } from './pages/Command8Tabs5.jsx';
import { TaskFollowupPage } from './pages/TaskFollowup.jsx';
import { SystemPage } from './pages/System.jsx';
import AiCenter from './pages/AiCenter.jsx';
import * as B from './pages/Base.jsx';
import * as CE from './pages/Cert.jsx';
import * as DI from './pages/DocImpact.jsx';
import { ObligationsPage } from './pages/Obligations.jsx';
import { IncidentTrendsPage } from './pages/IncidentTrends.jsx';
import { AutomationsPage } from './pages/Automations.jsx';
import { OutboxButton } from './Outbox.jsx';
import { outboxList } from './outbox.js';

// ───────── 테마 (라이트/다크/시스템) ─────────
function applyTheme() {
  const pref = localStorage.getItem('si:theme') || 'system';
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  return dark;
}
function useTheme() {
  const [dark, setDark] = useState(applyTheme);
  useEffect(() => {
    const h = () => setDark(applyTheme());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    window.addEventListener('si:theme', h); mq.addEventListener('change', h);
    return () => { window.removeEventListener('si:theme', h); mq.removeEventListener('change', h); };
  }, []);
  const toggle = () => { localStorage.setItem('si:theme', dark ? 'light' : 'dark'); window.dispatchEvent(new Event('si:theme')); };
  return [dark, toggle];
}

// 4.1-K 화면설정(글자 크기·화면 밀도) — 이 브라우저에 사용자별로 저장(서버 사용 없음)
const FS = [['sm', '작게'], ['md', '보통'], ['lg', '크게'], ['xl', '아주 크게']];
const DENS = [['normal', '기본'], ['wide', '넓게']];
function applyView() {
  const v = (() => { try { return JSON.parse(localStorage.getItem('si:view') || '{}'); } catch { return {}; } })();
  document.documentElement.dataset.fs = v.fs || 'md';
  document.documentElement.dataset.density = v.density || 'normal';
  return { fs: v.fs || 'md', density: v.density || 'normal' };
}
applyView();
function ViewSettings({ collapsed, setCollapsed }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(applyView);
  const [theme, setTheme] = useState(() => localStorage.getItem('si:theme') || 'system');
  const ref = useRef(null);
  useOutside(ref, useCallback(() => setOpen(false), []));
  const save = (n) => { const x = { ...v, ...n }; setV(x); localStorage.setItem('si:view', JSON.stringify(x)); applyView(); };
  const th = (t) => { setTheme(t); if (t === 'system') localStorage.removeItem('si:theme'); else localStorage.setItem('si:theme', t); window.dispatchEvent(new Event('si:theme')); };
  const Seg = ({ items, value, on, label }) => <div className="seg" role="radiogroup" aria-label={label}>{items.map(([k, l]) => <button key={k} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} onClick={() => on(k)}>{l}</button>)}</div>;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-label="화면 설정" title="화면 설정" aria-expanded={open}><Icon name="sliders" size={18} /></button>
      {open && (
        <div className="menu-pop view-pop" role="dialog" aria-label="화면 설정">
          <div className="small muted mb-4">테마</div><Seg label="테마" items={[['light', '라이트'], ['dark', '다크'], ['system', '시스템 설정']]} value={theme} on={th} />
          <div className="small muted mb-4 mt-8">글자 크기</div><Seg label="글자 크기" items={FS} value={v.fs} on={(fs) => save({ fs })} />
          <div className="small muted mb-4 mt-8">화면 밀도</div><Seg label="화면 밀도" items={DENS} value={v.density} on={(density) => save({ density })} />
          <div className="small muted mb-4 mt-8 desktop-only">메뉴</div><div className="desktop-only"><Seg label="메뉴" items={[['open', '펼침'], ['closed', '아이콘만']]} value={collapsed ? 'closed' : 'open'} on={(k) => setCollapsed(k === 'closed')} /></div>
          <p className="small muted mt-8" style={{ maxWidth: 260 }}>이 브라우저에 저장됩니다. 대시보드 위젯 구성은 대시보드의 '위젯 설정'에서 바꿉니다.</p>
        </div>
      )}
    </div>
  );
}
// 4.1-J 모바일 하단 메뉴(사내)
function BottomNav({ onMenu }) {
  const { path } = useRoute();
  const store = useStore();
  const items = [['/', '홈', 'home'], ['/info', '안전정보', 'info'], ['/search', '검색', 'search'], ['/tasks?open=1', '나의 업무', 'task']].filter(([to]) => menuVisible(to, store.user.role));
  return (
    <nav className="bottom-nav mobile-only" aria-label="하단 메뉴">
      {items.map(([to, l, ic]) => { const on = to === '/' ? path === '/' : path === to.split('?')[0]; return <a key={to} href={to} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(to); }}><Icon name={ic} size={20} /><span>{l}</span></a>; })}
      <button onClick={onMenu}><Icon name="menu" size={20} /><span>전체 메뉴</span></button>
    </nav>
  );
}

// ───────── 라우팅 ─────────
const LIST_ROUTES = {
  '/inspect': InspectDashboard, '/inspect/new': InspectNew, '/inspect/library': InspectLibrary, '/inspect/actions': InspectActions, '/inspect/improve': ImproveList, '/inspect/cases': InspectCases,
  '/inspect/recur': I3.RecurPage, '/inspect/maps': I3.MapsPage, '/inspect/equip': I3.EquipPage, '/inspect/checklists': I3.ChecklistsPage, '/inspect/perf': I4.PerfPage, '/inspect/best': I5.BestPage, '/inspect/ai-quality': I6.QualityPage, '/inspect/improve-cost': I6.CostPage, '/inspect/improve-security': I6.SecurityPage, '/inspect/outputs': I5.OutputsPage, '/inspect/edu': I5.EduPage, '/inspect/priority': I4.PriorityPage, '/inspect/assistant': I4.InspectAssistantPage,
  '/ai-center': AiCenter, '/members-admin': MembersAdminPage, '/pubadmin': PubAdminPage, '/member-preview': MemberPreviewPage,
  '/': Dashboard, '/command': Command8Page, '/command/monitor': MonitorPage, '/info': L.InfoPage, '/incidents': L.IncidentsPage, '/incidents/trends': IncidentTrendsPage, '/inbox': InboxPage, '/briefing': BriefingPage, '/recs': RecsPage, '/today': TodayPage, '/system': SystemPage, '/changes': L.ChangesPage, '/changes/compare': ComparePage,
  '/laws': L.LawsPage, '/contents': L.ContentsPage, '/contents/plan': L.EduPlanPage, '/tasks': L.TasksPage, '/tasks/followup': TaskFollowupPage, '/calendar': CalendarPage, '/events': L.EventsPage,
  '/checklists': L.ChecklistsPage, '/reports': ReportsPage, '/library': L.LibraryPage, '/sources': L.SourcesPage, '/settings': SettingsPage,
  '/search': SearchPage, '/notifications': NotificationsPage, '/ra': L.RaPage, '/certs': CE.CertsPage, '/certs/hub': CE.CertHubPage, '/certs/improve': CE.CertImprovePage, '/certs/schedule': CE.CertSchedulePage, '/certs/history': CE.CertHistoryPage,
  '/criteria': CE.CriteriaPage, '/criteria/changes': CE.CriteriaChangesPage, '/mocks': CE.MocksPage, '/certdocs': CE.CertDocsPage,
  '/obligations': ObligationsPage, '/automations': AutomationsPage, '/docs/hub': DI.DocHubPage, '/docs/run': DI.DocRunPage, '/docimpacts': DI.DocImpactsPage, '/docdrafts': DI.DocDraftsPage, '/docreviews': DocReviewsPage, '/docs/stricter': DI.StricterPage, '/docs/extract': DI.ExtractPage, '/ai': L.AiListPage,
  '/creative/new': CR.CreativeNewPage, '/creatives': CR.CreativeListPage, '/creative/images': CR.CreativeImagesPage,
  '/execreport/new': EX.ExecNewPage, '/execreports': EX.ExecListPage, '/execreport/items': EX.ExecItemsPage, '/execreport/print': EX.ExecPrintPage,
  '/assistant': AS.AssistantPage, '/assistant/favorites': AS.AssistantFavoritesPage,
  '/ppt/new': PP.PptWizardPage, '/ppts': PP.PptListPage, '/ppt/topics': PP.PptTopicsPage, '/ppt/srt': SrtPage,
  '/guardians': GX.GxHubPage, '/guardians/settings': GX.GxSettingsPage, '/guardians/sites': GX.GxSitesPage, '/guardians/map': GX.GxMapPage, '/guardians/outbox': GX.GxOutboxPage, '/guardians/inbox': GX.GxInboxPage, '/guardians/files': GX.GxFilesPage, '/guardians/log': GX.GxLogPage,
  '/base': B.BaseHome, '/base/company': B.CompanyPage, '/base/legal': B.LegalPage, '/base/cert': B.CertStatusPage, '/sites': B.SitesPage,
  '/processes': () => <B.MasterPage type="process" />, '/equipment': () => <B.MasterPage type="equipment" />, '/hazards': () => <B.MasterPage type="hazard" />,
  '/chemicals': () => <B.MasterPage type="chemical" />, '/contractors': () => <B.MasterPage type="contractor" />, '/depts': () => <B.MasterPage type="dept" />, '/regdocs': () => <B.MasterPage type="regdoc" />,
};
const PATHS = new Set(Object.values(ENTITIES).map((e) => e.path));

function Router() {
  const { path } = useRoute();
  const store = useStore();
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if (LIST_ROUTES[p]) { const C = LIST_ROUTES[p]; return <C key={p} />; }
  if (/^\/inspect\/improve\/[\w]+$/.test(p)) return <ImproveDetailRoute key={p} />; // 7.5 개선 전후 비교
  if (/^\/inspect\/recur\/[\w]+$/.test(p)) return <I3.RecurDetailRoute key={p} />; // 7.5 3차
  if (/^\/inspect\/best\/[\w]+$/.test(p)) return <I5.BestDetailPage key={p} id={p.split('/').pop()} />; // 7.5 5차
  if (/^\/inspect\/equip\/[\w]+$/.test(p)) return <I3.EquipDetailRoute key={p} />;
  if (/^\/inspect\/maps\/[\w]+$/.test(p)) return <I3.MapDetailRoute key={p} />;
  if (/^\/inspect\/checklists\/[\w]+$/.test(p)) return <I3.ChecklistDetailRoute key={p} />;
  if (/^\/inspect\/run\/[\w]+$/.test(p)) return <I3.RunRoute key={p} />;
  if (/^\/q\/[0-9a-f]{32}$/.test(p)) return <I3.QrRoute key={p} />;
  if (/^\/inspect\/[\w]+\/find$/.test(p)) return <InspectFindRoute key={p} />; // 7-N 위험요인 찾기 모드
  if (/^\/inspect\/[\w]+$/.test(p)) return <InspectWorkRoute key={p} />;
  let m = p.match(/^\/reports\/(\d+)$/);
  if (m) return <ReportsPage key={p} id={Number(m[1])} />;
  m = p.match(/^\/dash\/([a-zA-Z0-9]+)$/);
  if (m) return <KpiListPage key={p} kpi={m[1]} />;
  m = p.match(/^\/industry\/([^/]+)$/);
  if (m && !/^\d+$/.test(m[1])) return <IndustryPage key={p} industry={m[1]} />;
  m = p.match(/^\/inbox\/(\d+)$/);
  if (m) return <InboxDetail key={p} id={Number(m[1])} />;
  m = p.match(/^\/([a-z_]+)\/(\d+)$/);
  if (m && PATHS.has(m[1])) {
    const rec = store.get(m[2]);
    if (rec && ENTITIES[rec.type].path === m[1]) return <RecordDetail key={rec.id} id={rec.id} />;
    if (!rec) return <MissingRecord key={p} id={Number(m[2])} />;
    return <NotFound msg="자료를 찾을 수 없습니다. 삭제되었거나(휴지통 확인) 주소가 올바르지 않습니다." />;
  }
  return <NotFound />;
}
// 5.5-B 화면에 아직 없는 자료 번호: 다른 사용자가 방금 만든 자료(알림·공유 링크)일 수 있어 서버와 한 번 맞춘 뒤 판단한다.
// 확인 전에 '찾을 수 없음'을 보여 주지 않는다. 자료가 들어오면 라우터가 상세 화면으로 바꾼다.
export function MissingRecord({ id }) {
  const store = useStore();
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let alive = true;
    Promise.resolve(store.freshen?.(0)).catch(() => {}).finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (checking) return <div className="empty" style={{ padding: 60 }}><div className="big">⏳</div>자료를 확인하는 중입니다…</div>;
  return <NotFound msg="자료를 찾을 수 없습니다. 삭제되었거나(휴지통 확인) 주소가 올바르지 않습니다." />;
}
function NotFound({ msg = '페이지를 찾을 수 없습니다.' }) {
  return <div className="empty" style={{ padding: 60 }}><div className="big">🔎</div>{msg}<div className="mt-16"><button className="btn" onClick={() => navigate('/')}>대시보드로 이동</button></div></div>;
}

// ───────── 사이드바 ─────────
function isActive(itemPath, path, search) {
  const [ip, iq = ''] = itemPath.split('?');
  if (iq) return ip === path && decodeURIComponent(search.replace(/^\?/, '')) === decodeURIComponent(iq);
  if (ip === '/') return path === '/';
  return path === ip && !search;
}
function sectionActive(sec, path) {
  const base = (x) => x.split('?')[0];
  if (path === '/' ) return sec.path === '/';
  const paths = [sec.path, ...(sec.children || []).map((c) => c.path)].map(base);
  return paths.some((x) => x !== '/' && (path === x || path.startsWith(`${x}/`)));
}
// 3.5-G 즐겨찾기·최근 메뉴(이 브라우저에만 저장 — 서버·Firestore 사용 없음)
const NAV_ITEMS = MENU.flatMap((sec) => (sec.children ? sec.children.map((c) => ({ ...c, sec: sec.label })) : [{ label: sec.label, path: sec.path, sec: sec.label }]));
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
function Sidebar({ onNavigate }) {
  const { path, search } = useRoute();
  const store = useStore();
  const [open, setOpen] = useState(() => { try { return JSON.parse(localStorage.getItem('si:navOpen') || '{}'); } catch { return {}; } });
  useEffect(() => { localStorage.setItem('si:navOpen', JSON.stringify(open)); }, [open]);
  // 4.3-A 같은 PC를 여러 사람이 쓸 때 즐겨찾기·최근 메뉴가 섞이지 않도록 사용자별 저장(기존 공용 값은 처음 한 번 가져옴)
  const favKey = `si:navFav:${store.user.id}`; const recentKey = `si:navRecent:${store.user.id}`;
  const [fav, setFav] = useState(() => (localStorage.getItem(favKey) ? lsGet(favKey) : lsGet('si:navFav')));
  const [recent, setRecent] = useState(() => (localStorage.getItem(recentKey) ? lsGet(recentKey) : []));
  // 5.5-B 권한별 메뉴: 관리자 전용(adminOnly)과 역할별 규칙(shared/menuAccess.js)을 함께 적용 — 사이드·검색·즐겨찾기·최근 메뉴 공통
  const usable = (it) => it && (!it.adminOnly || store.isAdmin) && menuVisible(it.path, store.user.role);
  useEffect(() => {
    const it = NAV_ITEMS.find((x) => isActive(x.path, path, search));
    if (!it || it.path === '/') return;
    setRecent((r) => { const n = [it.path, ...r.filter((x) => x !== it.path)].slice(0, 5); localStorage.setItem(recentKey, JSON.stringify(n)); return n; });
  }, [path, search]);
  const toggleFav = (p) => setFav((f) => { const n = f.includes(p) ? f.filter((x) => x !== p) : [...f, p].slice(-10); localStorage.setItem(favKey, JSON.stringify(n)); saveDesk(store.user.id); return n; });
  // 4.5-N 계정에 저장된 화면설정을 로그인 때 한 번 내려받는다(다른 PC·모바일과 같은 즐겨찾기·위젯 구성)
  useEffect(() => { loadDesk(store.user.id); const on = () => setFav(lsGet(favKey)); window.addEventListener('si:desk', on); return () => window.removeEventListener('si:desk', on); }, [favKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const Star = ({ p }) => <span className={`nav-star ${fav.includes(p) ? 'on' : ''}`} role="button" tabIndex={0} onKeyDown={onKey(() => toggleFav(p))} aria-pressed={fav.includes(p)} aria-label={fav.includes(p) ? '즐겨찾기 해제' : '즐겨찾기 추가'} title={fav.includes(p) ? '즐겨찾기 해제' : '즐겨찾기 추가'} onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleFav(p); }}>{fav.includes(p) ? '★' : '☆'}</span>;
  const quick = (title, paths, testid) => { const items = paths.map((p) => NAV_ITEMS.find((x) => x.path === p)).filter(usable); return items.length ? <div className="nav-quick" data-testid={testid}><div className="nav-quick-h">{title}</div>{items.map((it) => <a key={it.path} href={it.path} className={`nav-item ${isActive(it.path, path, search) ? 'active' : ''}`} title={`${it.sec} › ${it.label}`} onClick={go(it.path)}><span className="nav-label grow">{it.label}</span></a>)}</div> : null; };
  const go = (to) => (e) => { e.preventDefault(); navigate(to); onNavigate(); };
  const [mq, setMq] = useState('');
  const found = mq.trim() ? NAV_ITEMS.filter(usable).filter((it) => `${it.sec} ${it.label}`.toLowerCase().includes(mq.trim().toLowerCase())).slice(0, 30) : null;
  const inboxNew = store.list('inbox').filter((r) => ['검토 대기', '신규'].includes(r.data.status) && r.data.important).length;
  return (
    <aside className="sidebar" aria-label="주 메뉴">
      <div className="brand">
        <div className="brand-logo"><svg width="18" height="18" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 4l10 4v8c0 6-4.3 11-10 13C10.3 27 6 22 6 16V8z" fill="#fff" opacity=".95" /><path d="M11.5 16.5l3 3 6-7" stroke="#1f5fd1" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <div className="brand-text"><div className="brand-name">Safety Intelligence</div><div className="brand-sub">산업안전보건 정보·분석 통합관리</div></div>
      </div>
      <div className="nav-search"><input className="input sm" placeholder="메뉴 검색" aria-label="메뉴 검색" value={mq} onChange={(e) => setMq(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setMq(''); if (e.key === 'Enter' && found?.[0]) { navigate(found[0].path); setMq(''); onNavigate(); } }} /></div>
      <nav className="nav">
        {found ? <div className="nav-quick" data-testid="nav-found">{found.length ? found.map((it) => <a key={it.path + it.label} href={it.path} className="nav-item" title={`${it.sec} › ${it.label}`} onClick={(e) => { go(it.path)(e); setMq(''); }}><span className="nav-label grow">{it.label}<span className="small muted"> · {it.sec}</span></span></a>) : <div className="nav-quick-h">일치하는 메뉴가 없습니다</div>}</div> : <>
        {quick('★ 즐겨찾기', fav, 'nav-fav')}
        {quick('최근 메뉴', recent.filter((p) => !fav.includes(p)).slice(0, 4), 'nav-recent')}
        {MENU.map((sec) => {
          // 하위 메뉴가 모두 숨겨진 구역은 통째로 숨기고, 구역 첫 화면이 숨겨졌으면 처음 보이는 하위 화면으로 연결
          const kids = sec.children ? sec.children.filter(usable) : null;
          if (kids && !kids.length) return null;
          if (!kids && !usable({ path: sec.path })) return null;
          const secPath = !kids || usable({ path: sec.path }) ? sec.path : kids[0].path;
          const act = sectionActive(sec, path);
          const isOpen = open[sec.no] ?? act;
          const exact = isActive(sec.path, path, search);
          return (
            <div key={sec.no}>
              <a href={secPath} className={`nav-item ${act && (!sec.children || exact) ? 'active' : act ? 'active' : ''}`} title={sec.label}
                onClick={(e) => { e.preventDefault(); if (sec.children) setOpen({ ...open, [sec.no]: true }); navigate(secPath); onNavigate(); }}>
                <span className="nav-ico"><Icon name={sec.icon} size={18} /></span><span className="nav-label grow"><span className="nav-no">{sec.no}</span>{sec.label}</span>
                {sec.no === '02' && inboxNew > 0 && <span className="badge red nav-count" title="자동 정보 수집함 — 검토 대기 중요 후보">{inboxNew}</span>}
                {!sec.children && sec.path !== '/' && <Star p={sec.path} />}
                {sec.children && <span className={`nav-caret ${isOpen ? 'open' : ''}`} role="button" tabIndex={0} aria-expanded={isOpen} onKeyDown={onKey(() => setOpen({ ...open, [sec.no]: !isOpen }))} aria-label={isOpen ? '하위 메뉴 접기' : '하위 메뉴 펼치기'} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen({ ...open, [sec.no]: !isOpen }); }}>▶</span>}
              </a>
              {sec.children && isOpen && (
                <div className="nav-sub">
                  {kids.map((c) => <a key={c.path + c.label} href={c.path} className={`nav-item ${isActive(c.path, path, search) ? 'active' : ''}`} onClick={go(c.path)}><span className="grow">{c.label}</span><Star p={c.path} /></a>)}
                </div>
              )}
            </div>
          );
        })}
        </>}
      </nav>
      <div className="sidebar-foot">{store.settings.orgName || '산업안전보건 담당'} · 데이터는 서버에 영구 저장됩니다</div>
    </aside>
  );
}

// ───────── 상단바 ─────────
function useOutside(ref, onClose) {
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [ref, onClose]);
}
const NEW_TYPES = ['info', 'law_change', 'incident', 'task', 'content', 'ra', 'cert', 'checklist', 'doc', 'event', 'law', 'source'];

function NewMenu() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useOutside(ref, useCallback(() => setOpen(false), []));
  if (!store.canEdit) return null;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn primary" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}><Icon name="plus" /><span className="hide-sm">신규 등록</span></button>
      {open && (
        <div className="menu-pop" role="menu">
          {NEW_TYPES.map((t) => <button key={t} role="menuitem" onClick={() => { setOpen(false); store.openForm({ type: t }); }}>{ENTITIES[t].label}</button>)}
          <button role="menuitem" onClick={() => { setOpen(false); navigate('/info?import=1'); }}>엑셀로 일괄 등록…</button>
        </div>
      )}
    </div>
  );
}

function NotifBell() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const ref = useRef(null);
  useOutside(ref, useCallback(() => setOpen(false), []));
  useEffect(() => { if (open) api.get('/api/notifications').then((r) => setRows(r.notifications.slice(0, 12))).catch(() => {}); }, [open, store.unread]);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-label={`알림 ${store.unread}건 읽지 않음`}><Icon name="bell" size={18} />{store.unread > 0 && <span className="dot-count">{store.unread > 99 ? '99+' : store.unread}</span>}</button>
      {open && (
        <div className="dropdown">
          <div className="card-h"><b>알림</b><div className="row"><button className="btn xs" onClick={async () => { await api.post('/api/notifications/read-all'); store.loadNotifications(); }}>모두 읽음</button><button className="btn xs" onClick={() => { setOpen(false); navigate('/notifications'); }}>전체 보기</button></div></div>
          {!rows.length ? <div className="empty">새 알림이 없습니다.</div> : rows.map((n) => {
            const [kl, kc] = kindOf(n.kind);
            return (
              <div key={n.id} className={`notif-item ${n.read_at ? '' : 'unread'}`} onClick={() => { setOpen(false); openNotification(n, store); }}>
                <Badge cls={kc}>{kl}</Badge>
                <div className="grow"><div className="ttl">{n.title}</div>{n.body && <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.body}</div>}<div className="small muted">{fmtDateTime(n.created_at)}</div></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function UserMenu({ onLogout }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useOutside(ref, useCallback(() => setOpen(false), []));
  const ROLE = ROLE_LABEL;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" style={{ width: 'auto', padding: '0 10px', gap: 6, display: 'inline-flex', alignItems: 'center' }} onClick={() => setOpen(!open)} aria-label="사용자 메뉴"><Icon name="user" /><span className="hide-sm small">{store.user.name}</span></button>
      {open && (
        <div className="menu-pop">
          <div style={{ padding: '6px 10px 8px' }}><b>{store.user.name}</b><div className="small muted">{store.user.username} · {ROLE[store.user.role]}</div></div>
          <button onClick={() => { setOpen(false); navigate('/settings?tab=account'); }}>내 계정·비밀번호</button>
          <button onClick={() => { setOpen(false); navigate('/notifications'); }}>알림센터</button>
          {store.canGo('/settings?tab=trash') && <button onClick={() => { setOpen(false); navigate('/settings?tab=trash'); }}>휴지통</button>}
          <button onClick={onLogout}>로그아웃</button>
        </div>
      )}
    </div>
  );
}

function Topbar({ onMenu, onCollapse, onLogout, collapsed, setCollapsed }) {
  const { path, query } = useRoute();
  const [q, setQ] = useState(path === '/search' ? query.q || '' : '');
  useEffect(() => { if (path === '/search') setQ(query.q || ''); }, [path, query.q]);
  const [dark, toggleTheme] = useTheme();
  const store = useStore();
  return (
    <header className="topbar">
      <button className="icon-btn mobile-only" onClick={onMenu} aria-label="메뉴 열기"><Icon name="menu" size={18} /></button>
      <button className="icon-btn desktop-only" onClick={onCollapse} aria-label="사이드바 접기/펼치기"><Icon name="side" size={18} /></button>
      <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(q.trim())}`); }}>
        <Icon name="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="통합 검색 — 제목, 내용, 법령, 관리번호, 태그, 첨부파일명…" aria-label="통합 검색" />
      </form>
      <div className="grow hide-sm" />
      <OutboxButton uid={store.user.id} />
      <NewMenu />
      <InstallButton />
      <NotifBell />
      <button className="icon-btn hide-sm" onClick={toggleTheme} aria-label={dark ? '라이트 모드' : '다크 모드'} title={dark ? '라이트 모드' : '다크 모드'}><Icon name={dark ? 'sun' : 'moon'} size={18} /></button>
      <HelpButton />
      <ViewSettings collapsed={collapsed} setCollapsed={setCollapsed} />
      <UserMenu onLogout={onLogout} />
    </header>
  );
}

function Shell({ onLogout }) {
  const store = useStore();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('si:collapsed') === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { localStorage.setItem('si:collapsed', collapsed ? '1' : '0'); }, [collapsed]);
  const route = useRoute(); const routeKey = route.path; // 경로가 바뀌면 오류 화면 자동 해제
  if (!store.boot) {
    return <div className="auth-wrap" style={{ background: 'var(--bg)' }}>{store.loadError ? <div className="card card-b" style={{ maxWidth: 420 }}><b>데이터를 불러오지 못했습니다.</b><p className="small">{store.loadError}</p><button className="btn primary" onClick={store.reload}>다시 시도</button></div> : <div className="skeleton-page" aria-busy="true" aria-label="자료를 불러오는 중"><div className="sk sk-h" /><div className="sk-row"><div className="sk sk-card" /><div className="sk sk-card" /><div className="sk sk-card" /></div><div className="sk sk-line" /><div className="sk sk-line" /><div className="sk sk-line short" /><p className="small muted">자료를 불러오는 중입니다…</p></div>}</div>;
  }
  return (
    <div className={`app ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <Sidebar onNavigate={() => setMobileOpen(false)} />
      {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)} />}
      <div className="main">
        <Topbar onMenu={() => setMobileOpen(true)} onCollapse={() => setCollapsed(!collapsed)} onLogout={onLogout} collapsed={collapsed} setCollapsed={setCollapsed} />
        <main className="content"><FirstGuide /><ScreenBoundary resetKey={routeKey}><Router /></ScreenBoundary></main>
        <ScrollTop />
      </div>
      <BottomNav onMenu={() => setMobileOpen(true)} />
      {store.canEdit && <button className="fab" aria-label="정보 신규 등록" onClick={() => store.openForm({ type: 'info' })}>+</button>}
      <FormHost />
      <ConfirmHost />
      <Toasts />
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(null); // { needsSetup, user, blocked }
  const blockedMsg = useRef(null);
  const check = useCallback(async () => {
    try {
      const st = await api.get('/api/auth/state');
      if (st.blocked) { blockedMsg.current = st.blocked; await fbLogout().catch(() => {}); }
      else if (st.user || st.member) blockedMsg.current = null;
      setAuth({ ...st, blocked: st.blocked || blockedMsg.current });
    } catch (e) { setAuth({ error: e.message }); }
  }, []);
  useEffect(() => {
    applyTheme();
    let unsub = () => {};
    initFirebase().then(() => {
      // 로그인 상태가 바뀔 때마다 서버에 사용자 상태 확인 (권한 변경 반영을 위해 첫 확인 시 토큰 갱신)
      let first = true;
      unsub = onAuth(async (u) => { if (u && first) { first = false; await u.getIdToken(true).catch(() => {}); } check(); });
    }).catch((e) => setAuth({ error: e.message }));
    return () => unsub();
  }, [check]);
  const logout = async () => {
    // 11단계: 보내지 않은 사진이 이 기기에 있으면 알린다(지우지 않음 — 같은 계정으로 다시 로그인하면 보냄, 지우려면 '보낼 사진' 창에서)
    const left = auth?.user?.id ? (await outboxList(auth.user.id).catch(() => [])).length : 0;
    if (left && !confirm(`아직 서버로 보내지 않은 사진 ${left}장이 이 기기에 남아 있습니다.\n로그아웃해도 사진은 이 기기에 남고, 같은 계정으로 다시 로그인하면 보냅니다.\n(지우려면 취소 후 상단 '보낼 사진'에서 지우세요)\n\n로그아웃할까요?`)) return;
    await clearBootCache(); await fbLogout().catch(() => {}); setAuth((a) => ({ ...a, user: null, member: null })); };
  if (!auth) return <div className="auth-wrap"><Spinner /></div>;
  if (auth.error) return <div className="auth-wrap"><div className="auth-card"><b>서버에 연결할 수 없습니다.</b><p className="small">{auth.error}</p><button className="btn primary" onClick={() => location.reload()}>다시 시도</button></div></div>;
  if (auth.member) return <MemberPage member={auth.member} onLogout={logout} />;
  if (auth.needsSetup || !auth.user) return <AuthPage needsSetup={auth.needsSetup} blocked={auth.blocked} signInError={auth.signInError} googleSignIn={auth.googleSignIn} onDone={check} />;
  return <StoreProvider key={auth.user.id} uid={auth.user.id} onUnauthorized={() => setAuth((a) => ({ ...a, needsSetup: false, user: null }))}><Shell onLogout={logout} /></StoreProvider>;
}
