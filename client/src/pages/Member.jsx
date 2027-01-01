// 4단계 일반회원 화면(회원 셸). 서버가 공개용 필드만 내려주는 /api/pub·본인 자료 /api/me 만 사용한다.
// 회사 내부 업무 화면·자료와 완전히 분리되어 있으며, 관리자는 preview 모드로 같은 화면을 미리 볼 수 있다.
import { ScreenBoundary, ScrollTop } from '../components/Resilience.jsx';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { changePassword, logout as fbLogout, login } from '../firebase.js';
import { FEED_TABS, tabOf, toIcs, expandEvent } from '@shared/personal.js';
import { passwordProblem } from '@shared/member.js';
import { MemoryPanel, UsedMemory } from '../components/MemoryPanel.jsx';
import './Member.css';

const MENU = [
  { key: 'home', label: '홈', icon: '🏠' },
  { key: 'feed', label: '안전보건 정보', icon: '📰' },
  { key: 'laws', label: '법령·고시', icon: '⚖️' },
  { key: 'incidents', label: '재해사례', icon: '⚠️' },
  { key: 'library', label: '교육자료 및 서식', icon: '📚' },
  { key: 'assistant', label: 'AI 업무비서', icon: '💬' },
  { key: 'mylib', label: '나의 자료실', icon: '🗂️' },
  { key: 'mypage', label: '마이페이지', icon: '👤' },
];
const BOTTOM = [['home', '홈', '🏠'], ['feed', '안전정보', '📰'], ['search', '검색', '🔍'], ['mylib', '나의 자료', '🗂️'], ['menu', '전체 메뉴', '☰']];
const KST_DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const FMT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
const kstToday = () => KST_DAY.format(new Date());
const fmt = (iso) => (iso ? FMT.format(new Date(iso)) : '');

// 해시 라우팅: #/feed?tab=법령 개정 — 뒤로 가기 지원, 서버 경로와 충돌 없음
function parseHash() {
  const h = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
  const [path, qs] = h.split('?');
  const [view = 'home', arg = ''] = path.split('/');
  return { view: view || 'home', arg, q: Object.fromEntries(new URLSearchParams(qs || '')) };
}
export const go = (view, arg = '', q = {}) => { const s = new URLSearchParams(q).toString(); location.hash = `#/${view}${arg ? `/${encodeURIComponent(arg)}` : ''}${s ? `?${s}` : ''}`; };
function useHashRoute() {
  const [r, setR] = useState(parseHash);
  useEffect(() => { const h = () => { setR(parseHash()); window.scrollTo(0, 0); }; window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);
  return r;
}
function useLoad(fn, deps) {
  const [s, setS] = useState({ loading: true, data: null, error: '' });
  const reload = useCallback(() => { setS((x) => ({ ...x, loading: true })); fn().then((data) => setS({ loading: false, data, error: '' })).catch((e) => setS({ loading: false, data: null, error: e.message })); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload]);
  return { ...s, reload };
}
function Msg({ s, empty }) {
  if (s.loading) return <p className="small muted" role="status">불러오는 중…</p>;
  if (s.error) return <div className="notice danger" role="alert">{s.error}</div>;
  return empty ? <p className="small muted m-empty">{empty}</p> : null;
}
function useToast() {
  const [t, setT] = useState('');
  useEffect(() => { if (!t) return undefined; const x = setTimeout(() => setT(''), 3500); return () => clearTimeout(x); }, [t]);
  return [t ? <div className="m-toast" role="status">{t}</div> : null, setT];
}

// ───────── 화면 설정 적용(테마·글자 크기·밀도) ─────────
function applyUi(ui) {
  if (!ui) return;
  localStorage.setItem('si:theme', ui.theme || 'system');
  window.dispatchEvent(new Event('si:theme'));
  const dark = ui.theme === 'dark' || (ui.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.fontSize = `${Number(ui.font || 100)}%`;
  document.documentElement.dataset.density = ui.density || 'default';
}

export default function MemberPage({ member, onLogout, preview = false }) {
  const route = useHashRoute();
  const [me, setMe] = useState(null);
  const [unread, setUnread] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, say] = useToast();
  const loadMe = useCallback(() => api.get('/api/me').then((m) => { setMe(m); if (!preview) applyUi(m.ui); }).catch(() => {}), [preview]);
  useEffect(() => { loadMe(); }, [loadMe]);
  useEffect(() => { api.get('/api/me/notifications').then((n) => setUnread(n.unread)).catch(() => {}); }, [route.view]);
  const [q, setQ] = useState('');
  const search = (e) => { e.preventDefault(); if (q.trim()) { api.post('/api/me/searches', { q }).catch(() => {}); go('feed', '', { tab: '전체', q: q.trim() }); } };
  const v = route.view;
  const ctx = { me, reloadMe: loadMe, say, preview, member };
  let body;
  if (v === 'feed') body = <Feed key={JSON.stringify(route.q)} ctx={ctx} q={route.q} />;
  else if (v === 'laws') body = <Feed key="laws" ctx={ctx} q={{ tab: '법령 개정', ...route.q }} title="법령·고시" />;
  else if (v === 'incidents') body = <Feed key="inc" ctx={ctx} q={{ tab: '산업재해', ...route.q }} title="재해사례" />;
  else if (v === 'item') body = <Item key={route.arg} pid={route.arg} ctx={ctx} />;
  else if (v === 'library') body = <Library ctx={ctx} q={route.q} />;
  else if (v === 'lib') body = <LibItem key={route.arg} id={route.arg} ctx={ctx} />;
  else if (v === 'assistant') body = <Assistant ctx={ctx} />;
  else if (v === 'mylib') body = <MyLib ctx={ctx} tab={route.q.tab || 'scrap'} />;
  else if (v === 'notifications') body = <Notifs ctx={ctx} onCount={setUnread} />;
  else if (v === 'briefing') body = <Briefing ctx={ctx} period={route.q.period || 'day'} />;
  else if (v === 'mypage') body = <MyPage ctx={ctx} tab={route.q.tab || 'account'} onLogout={onLogout} />;
  else if (v === 'search') body = <SearchView ctx={ctx} />;
  else body = <Home ctx={ctx} />;
  const active = ['laws', 'incidents'].includes(v) ? v : v === 'item' ? 'feed' : v === 'lib' ? 'library' : v;
  return (
    <div className="m-app">
      {preview && <div className="m-preview" role="note">관리자 미리보기 — 일반회원에게 보이는 화면입니다. 표시되는 개인자료는 관리자 본인 것이며, 회원 전용 계정 기능(복구코드·탈퇴)은 실행되지 않습니다.</div>}
      <header className="m-top">
        <button className="m-burger" aria-label="전체 메뉴" onClick={() => setMenuOpen(!menuOpen)}>☰</button>
        <a className="m-brand" href="#/home" aria-label="홈으로">
          <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#102A43" /><path d="M16 6l8 3v6c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V9z" fill="#2563EB" /><path d="M12 16l3 3 5-6" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span>Safety Intelligence</span>
        </a>
        <form className="m-search" role="search" onSubmit={search}><input type="search" aria-label="공개 안전보건 정보 검색" placeholder="법령·재해사례·교육자료 검색" value={q} onChange={(e) => setQ(e.target.value)} /></form>
        <nav className="m-actions" aria-label="빠른 메뉴">
          <a href="#/assistant" title="AI 업무비서">💬<span className="sr">AI 업무비서</span></a>
          <a href="#/notifications" title="알림" className="m-bell">🔔{unread > 0 && <b aria-label={`읽지 않은 알림 ${unread}건`}>{unread > 99 ? '99+' : unread}</b>}</a>
          <a href="#/mypage" title="마이페이지" className="m-user">{member?.id || me?.account?.id || '내 계정'}</a>
          {!preview && <button className="btn m-logout" onClick={onLogout}>로그아웃</button>}
        </nav>
      </header>
      <div className="m-body">
        <nav className={`m-side ${menuOpen ? 'open' : ''}`} aria-label="회원 메뉴" onClick={() => setMenuOpen(false)}>
          {MENU.map((m) => <a key={m.key} href={`#/${m.key}`} className={active === m.key ? 'on' : ''} aria-current={active === m.key ? 'page' : undefined}><span aria-hidden="true">{m.icon}</span>{m.label}</a>)}
          <hr />
          <a href="#/briefing" className={active === 'briefing' ? 'on' : ''}><span aria-hidden="true">🗞️</span>나의 브리핑</a>
          <a href="#/notifications" className={active === 'notifications' ? 'on' : ''}><span aria-hidden="true">🔔</span>알림센터</a>
          {!preview && <button className="m-side-logout" onClick={onLogout}><span aria-hidden="true">↩</span>로그아웃</button>}
          <p className="small muted m-side-note">공공기관에서 수집한 공개 자료와 관리자가 공개 승인한 자료만 표시합니다. 회사 내부 업무자료는 표시하지 않습니다.</p>
        </nav>
        <main className="m-main" id="main"><ScreenBoundary resetKey={typeof window !== 'undefined' ? window.location.pathname : ''}>{body}</ScreenBoundary></main>
        <ScrollTop />
      </div>
      <nav className="m-bottom" aria-label="하단 메뉴">
        {BOTTOM.map(([k, l, i]) => k === 'menu'
          ? <button key={k} onClick={() => setMenuOpen(!menuOpen)}><span aria-hidden="true">{i}</span>{l}</button>
          : <a key={k} href={`#/${k}`} className={active === k ? 'on' : ''}><span aria-hidden="true">{i}</span>{l}</a>)}
      </nav>
      {toast}
    </div>
  );
}

// ───────── 공통 카드 ─────────
const PRI = { 긴급: 'm-pri-urgent', 중요: 'm-pri-high' };
function ArticleCard({ a, view = 'news', onScrap, onHide }) {
  const meta = <span className="small muted">{a.agency} · {a.date}{a.effectiveAt ? ` · 시행 ${a.effectiveAt}` : ''}</span>;
  if (view === 'list') return (
    <li className="m-li"><a href={`#/item/${a.pid}`}><span className={`m-tab ${PRI[a.priority] || ''}`}>{tabOf(a)}</span> <strong>{a.title}</strong></a> {meta}{a.read && <span className="m-tag">읽음</span>}</li>
  );
  return (
    <article className={`m-card ${view === 'card' ? 'm-card-grid' : ''}`}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className={`m-tab ${PRI[a.priority] || ''}`}>{tabOf(a)}</span>
        {a.isNew && !a.read && <span className="m-tag m-upd">새 자료</span>}{a.read && <span className="m-tag" data-testid="m-read">읽음</span>}
        {a.priority !== '일반' && <span className="m-tag">{a.priority}</span>}
        {a.updated && <span className="m-tag m-upd">변경됨</span>}
        {a.industries.slice(0, 3).map((x) => <span key={x} className="m-tag">{x}</span>)}
      </div>
      <h3><a href={`#/item/${a.pid}`}>{a.title}</a></h3>
      {meta}
      {a.summary && <p className="m-sum"><span className="m-kind">{a.summaryKind}</span> {a.summary}</p>}
      {a.reasons?.length > 0 && <p className="small m-why">추천 이유: {a.reasons.join(' · ')}</p>}
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <a className="btn" href={a.url} target="_blank" rel="noopener noreferrer">원문 보기 ↗</a>
        {onScrap && <button className="btn" aria-pressed={!!a.scrapped} onClick={() => onScrap(a)}>{a.scrapped ? '★ 스크랩됨' : '☆ 스크랩'}</button>}
        {onHide && <button className="btn" title="이 자료를 맞춤 정보에서 숨깁니다" onClick={() => onHide(a)}>관심 없음</button>}
      </div>
    </article>
  );
}
async function scrap(a, ctx, after) {
  try { const r = await api.post('/api/me/items', { kind: 'scrap', pid: a.pid }); ctx.say(r.existed ? '이미 스크랩한 자료입니다.' : '스크랩했습니다. 나의 자료실에서 볼 수 있습니다.'); after?.(); } catch (e) { ctx.say(e.message); }
}

// 5.5-O 가입 직후 업종만 눌러 바로 맞춤 정보 받기(선택 사항)
function QuickIndustry({ ctx, onSaved }) {
  const [sel, setSel] = useState([]); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api.put('/api/me/prefs', { prefs: { ...ctx.me.prefs, industries: sel } }); await ctx.reloadMe(); onSaved?.(); ctx.say('관심 업종을 저장했습니다.'); } catch (e) { ctx.say(e.message); } finally { setBusy(false); } };
  return (
    <section className="card card-b mb-16" data-testid="m-quick-industry">
      <h2 className="m-h2">관심 업종을 고르면 맞춤 정보를 보여 드립니다(선택)</h2>
      <Chips label="관심 업종" options={ctx.me.options.industries} value={sel} onChange={setSel} />
      <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }}><button className="btn primary" disabled={!sel.length || busy || ctx.preview} onClick={save}>{busy ? '저장 중…' : '저장'}</button><a href="#/mypage?tab=interest">키워드·분야도 설정하기 →</a></div>
    </section>
  );
}

// ───────── 홈 ─────────
function Home({ ctx }) {
  const feed = useLoad(() => api.get('/api/me/feed?size=6'), []);
  const br = useLoad(() => api.get('/api/me/briefing'), []);
  const prefs = ctx.me?.prefs;
  const noPrefs = prefs && !(prefs.industries.length || prefs.keywords.length || prefs.fields.length);
  const counts = br.data ? Object.fromEntries(br.data.sections.map((s) => [s.key, s.items.length])) : {};
  return (
    <>
      <h1 className="m-h1">안녕하세요{ctx.me?.account?.id ? `, ${ctx.me.account.id} 님` : ''}</h1>
      {noPrefs && <QuickIndustry ctx={ctx} onSaved={feed.reload} />}
      <section className="m-kpis" aria-label="오늘의 요약">
        {[['신규 자료(최근 1일)', br.data?.newCount, '#/feed'], ['주요 정보', counts.top, '#/feed?tab=중요정보'], ['신규 법령·고시', counts.law, '#/laws'], ['시행 예정 법령', counts.upcoming, '#/briefing'], ['내 일정(7일)', counts.events, '#/mylib?tab=calendar']].map(([l, n, h]) => (
          <a key={l} href={h} className="m-kpi"><span className="small muted">{l}</span><b>{br.loading ? '…' : br.error ? '확인 불가' : n ?? 0}</b></a>
        ))}
      </section>
      <section className="card card-b mb-16">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="m-h2">{feed.data?.personalized ? '나를 위한 맞춤 정보' : '최신 공개 안전보건 정보'}</h2><a href="#/feed?tab=맞춤정보">더 보기 →</a></div>
        {feed.data?.note && <p className="small muted">{feed.data.note}</p>}
        <Msg s={feed} empty={feed.data && !feed.data.items.length ? '표시할 공개 자료가 아직 없습니다. 정기 수집 후 표시됩니다.' : ''} />
        {feed.data?.items.map((a) => <ArticleCard key={a.pid} a={a} onScrap={(x) => scrap(x, ctx, feed.reload)} />)}
      </section>
      <section className="card card-b">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="m-h2">오늘의 브리핑</h2><a href="#/briefing">전체 보기 →</a></div>
        <Msg s={br} />
        {br.data?.sections.filter((s) => ['upcoming', 'events', 'keywords'].includes(s.key)).map((s) => (
          <div key={s.key} className="mb-12"><b className="small">{s.title}</b>
            {s.items.length ? <ul className="m-ul">{s.items.slice(0, 3).map((x, i) => <li key={x.pid || x.id || i}>{x.pid ? <a href={`#/item/${x.pid}`}>{x.title}</a> : <span>{x.on ? `${x.on} ` : ''}{x.title}</span>}{x.effectiveAt ? <span className="small muted"> (시행 {x.effectiveAt})</span> : null}</li>)}</ul> : <p className="small muted">{s.note || '해당 자료 없음'}</p>}
          </div>
        ))}
      </section>
    </>
  );
}

// ───────── 정보 피드(뉴스·카드·목록·표) ─────────
function Feed({ ctx, q, title }) {
  const [tab, setTab] = useState(q.tab || '전체');
  const [text, setText] = useState(q.q || '');
  const [f, setF] = useState({ industry: '', priority: '', from: '', to: '', unread: false, newOnly: false });
  const [view, setView] = useState(() => ctx.me?.ui?.feedView || localStorage.getItem('si:m-feedview') || 'news');
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState(q.q || '');
  const s = useLoad(() => {
    const p = new URLSearchParams({ tab, page, size: 30, ...(applied ? { q: applied } : {}), ...(f.industry ? { industry: f.industry } : {}), ...(f.priority ? { priority: f.priority } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}), ...(f.unread ? { unread: '1' } : {}), ...(f.newOnly ? { newOnly: '1' } : {}) });
    return api.get(`/api/me/feed?${p}`); // 읽음·새 자료 표시를 위해 모든 분류를 내 피드로 조회
  }, [tab, page, applied, f.industry, f.priority, f.from, f.to, f.unread, f.newOnly]);
  // 검색어 입력 지연(0.35초) 후 조회 — 키 입력마다 서버를 호출하지 않는다
  useEffect(() => { const t = setTimeout(() => { setApplied(text.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [text]);
  const setV = (x) => { setView(x); localStorage.setItem('si:m-feedview', x); };
  const items = s.data?.items || [];
  const tabs = title ? [] : FEED_TABS;
  return (
    <>
      <h1 className="m-h1">{title || '안전보건 정보'}</h1>
      {tabs.length > 0 && <div className="m-tabs" role="tablist" aria-label="정보 분류">{tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setPage(1); }}>{t}{s.data?.counts?.[t] ? <small> {s.data.counts[t]}</small> : null}</button>)}</div>}
      <div className="m-filters">
        <input type="search" className="input" aria-label="검색어" placeholder="제목·기관·키워드 검색" value={text} onChange={(e) => setText(e.target.value)} />
        <select className="input" aria-label="업종" value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })}><option value="">전체 업종</option>{(ctx.me?.options?.industries || []).map((x) => <option key={x}>{x}</option>)}</select>
        <select className="input" aria-label="중요도" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="">전체 중요도</option>{['긴급', '중요', '일반', '참고'].map((x) => <option key={x}>{x}</option>)}</select>
        <label className="small">기간 <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /> ~ <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <label className="check small"><input type="checkbox" checked={f.unread} onChange={(e) => setF({ ...f, unread: e.target.checked })} /> 읽은 자료 숨기기</label>
        <label className="check small"><input type="checkbox" data-testid="m-new-only" checked={f.newOnly} onChange={(e) => { setF({ ...f, newOnly: e.target.checked }); setPage(1); }} /> 새 자료만(최근 1일)</label>
        <div className="btn-group" role="group" aria-label="보기 방식">{[['news', '뉴스'], ['card', '카드'], ['list', '목록'], ['table', '표']].map(([k, l]) => <button key={k} className={`btn ${view === k ? 'primary' : ''}`} aria-pressed={view === k} onClick={() => setV(k)}>{l}</button>)}</div>
      </div>
      {s.data?.note && <p className="small muted">{s.data.note}</p>}
      {s.data?.topTabs?.length > 0 && <p className="small muted" data-testid="m-top-tabs">자주 보는 분야: {s.data.topTabs.map((x) => `${x.tab} ${x.n}회`).join(' · ')}{s.data.hiddenCount ? ` · 숨긴 자료 ${s.data.hiddenCount}건` : ''}{s.data.excludedCount ? ` · 제외 설정으로 뺀 자료 ${s.data.excludedCount}건` : ''}</p>}
      <p className="small muted" role="status">{s.data ? `${s.data.total.toLocaleString()}건` : ''}</p>
      <Msg s={s} empty={s.data && !items.length ? (applied ? '검색 결과가 없습니다. 다른 단어로 검색해 보세요.' : tab === '스크랩' ? '스크랩한 자료가 없습니다.' : '해당 분류의 공개 자료가 아직 없습니다.') : ''} />
      {view === 'table' ? (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>분류</th><th>제목</th><th>기관</th><th>날짜</th><th>시행일</th><th>중요도</th></tr></thead>
          <tbody>{items.map((a) => <tr key={a.pid}><td>{tabOf(a)}</td><td><a href={`#/item/${a.pid}`}>{a.title}</a></td><td>{a.agency}</td><td className="nowrap">{a.date}</td><td className="nowrap">{a.effectiveAt}</td><td>{a.priority}</td></tr>)}</tbody></table></div>
      ) : view === 'list' ? <ul className="m-list">{items.map((a) => <ArticleCard key={a.pid} a={a} view="list" />)}</ul>
        : <div className={view === 'card' ? 'm-grid' : ''}>{items.map((a) => <ArticleCard key={a.pid} a={a} view={view} onScrap={(x) => scrap(x, ctx, s.reload)} onHide={ctx.preview || !ctx.me ? null : async (x) => { try { await api.post('/api/me/hide', { pid: x.pid }); ctx.say('맞춤 정보에서 숨겼습니다. 관심 분야 설정의 [추천 설정 초기화]로 되돌릴 수 있습니다.'); s.reload(); } catch (e) { ctx.say(e.message); } }} />)}</div>}
      {s.data && s.data.total > page * 30 && <button className="btn mt-16" onClick={() => setPage(page + 1)}>다음 30건</button>}
      {page > 1 && <button className="btn mt-16" onClick={() => setPage(page - 1)}>이전</button>}
    </>
  );
}

// ───────── 정보 상세(사실·출처 → 요약 → 관련) ─────────
function Item({ pid, ctx }) {
  const s = useLoad(() => api.get(`/api/pub/item/${pid}`), [pid]);
  const [memo, setMemo] = useState('');
  if (!s.data) return <Msg s={s} />;
  const a = s.data.item;
  const addEvent = async () => {
    try { await api.post('/api/me/items', { kind: 'event', title: `[시행] ${a.title.slice(0, 80)}`, date: a.effectiveAt, type: '법령 시행일', deadlineKind: '법정 시행일', ref: { pid: a.pid } }); ctx.say('개인 일정에 시행일을 추가했습니다(원문에서 시행일을 다시 확인하세요).'); } catch (e) { ctx.say(e.message); }
  };
  const saveMemo = async () => { if (!memo.trim()) return; try { await api.post('/api/me/items', { kind: 'memo', title: a.title.slice(0, 100), body: memo, ref: { pid: a.pid } }); setMemo(''); ctx.say('메모를 저장했습니다.'); } catch (e) { ctx.say(e.message); } };
  return (
    <article>
      <a href="#/feed" className="small">← 목록</a>
      <h1 className="m-h1">{a.title}</h1>
      <div className="row mb-12" style={{ gap: 6, flexWrap: 'wrap' }}><span className="m-tab">{a.tab}</span>{a.priority !== '일반' && <span className="m-tag">{a.priority}</span>}{a.industries.map((x) => <span key={x} className="m-tag">{x}</span>)}{a.tags.map((x) => <span key={x} className="m-tag">#{x}</span>)}</div>
      <section className="card card-b mb-16" aria-label="자료 정보">
        <dl className="m-dl">
          <dt>발행 기관</dt><dd>{a.agency}</dd><dt>게시·수집일</dt><dd>{a.date}</dd>
          {a.promulgatedAt && <><dt>공포일</dt><dd>{a.promulgatedAt}</dd></>}
          {a.effectiveAt && <><dt>시행일</dt><dd>{a.effectiveAt} <span className="small muted">(수집 정보 기준 — 원문 확인 필요)</span></dd></>}
          {a.occurredAt && <><dt>발생일</dt><dd>{a.occurredAt}</dd></>}
          <dt>원문</dt><dd><a href={a.url} target="_blank" rel="noopener noreferrer">{a.agency} 원문 보기 ↗</a></dd>
        </dl>
        {a.updated && <p className="notice warn small">원문이 수집 후 변경된 것으로 확인되었습니다. 최신 내용은 원문에서 확인하세요.</p>}
      </section>
      <section className="card card-b mb-16">
        <h2 className="m-h2">요약</h2>
        {a.summary ? <><p className="small m-kind">{a.summaryKind}</p><p>{a.summary}</p>{a.summaryKind.startsWith('AI') && <p className="small muted">AI가 만든 초안으로 사실과 다를 수 있습니다. 법적 의무·시행일은 반드시 원문으로 확인하세요.</p>}</> : <p className="small muted">아직 확인된 요약이 없습니다. 원문을 확인하세요. (제3자 저작물은 전문을 옮기지 않고 출처 링크로 안내합니다.)</p>}
      </section>
      <section className="card card-b mb-16">
        <h2 className="m-h2">나의 활용</h2>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => scrap(a, ctx)}>☆ 스크랩</button>
          {a.effectiveAt && <button className="btn" onClick={addEvent}>시행일을 내 일정에 추가</button>}
          <a className="btn" href={`#/assistant?q=${encodeURIComponent(a.title.slice(0, 40))}`}>관련 자료 찾기</a>
        </div>
        <label className="label mt-16" htmlFor="m-memo">개인 메모(나만 볼 수 있음)</label>
        <textarea id="m-memo" className="input" rows={3} value={memo} onChange={(e) => setMemo(e.target.value)} />
        <button className="btn mt-8" onClick={saveMemo} disabled={!memo.trim()}>메모 저장</button>
      </section>
      {(s.data.related.length > 0 || s.data.relatedEdu.length > 0) && <section className="card card-b">
        <h2 className="m-h2">관련 자료</h2>
        <ul className="m-ul">{s.data.related.map((x) => <li key={x.pid}><a href={`#/item/${x.pid}`}>{x.title}</a> <span className="small muted">{x.date}</span></li>)}
          {s.data.relatedEdu.map((x) => <li key={`l${x.id}`}><a href={`#/lib/${x.id}`}>[{x.kindLabel}] {x.title}</a></li>)}</ul>
      </section>}
      {s.data.similar?.length > 0 && <section className="card card-b" data-testid="m-similar">
        <h2 className="m-h2">비슷한 자료</h2>
        <ul className="m-ul">{s.data.similar.map((x) => <li key={x.pid}><a href={`#/item/${x.pid}`}>{x.title}</a> <span className="small muted">{x.date} · 겹치는 단어 {x.common}개</span></li>)}</ul>
      </section>}
    </article>
  );
}

// ───────── 교육자료·서식 자료실 ─────────
function Library({ ctx, q }) {
  const [kind, setKind] = useState(q.kind || 'edu');
  const [text, setText] = useState('');
  const [cat, setCat] = useState('');
  const [applied, setApplied] = useState('');
  useEffect(() => { const t = setTimeout(() => setApplied(text.trim()), 350); return () => clearTimeout(t); }, [text]);
  const meta = useLoad(() => api.get('/api/pub/meta'), []);
  const s = useLoad(() => api.get(`/api/pub/library?${new URLSearchParams({ kind, ...(applied ? { q: applied } : {}), ...(cat ? { category: cat } : {}) })}`), [kind, applied, cat]);
  const cats = kind === 'form' ? meta.data?.formCategories : kind === 'edu' ? meta.data?.eduCategories : [];
  return (
    <>
      <h1 className="m-h1">교육자료 및 서식</h1>
      <div className="m-tabs" role="tablist">{[['edu', '무료 교육자료'], ['form', '안전보건 서식'], ['post', '공지·안내']].map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setCat(''); }}>{l}</button>)}</div>
      <div className="m-filters">
        <input type="search" className="input" placeholder="자료명·설명 검색" aria-label="자료 검색" value={text} onChange={(e) => setText(e.target.value)} />
        {cats?.length > 0 && <select className="input" aria-label="카테고리" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">전체 카테고리</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>}
      </div>
      {kind === 'form' && <p className="small muted">서식은 <b>법정 지정서식</b>·<b>기관 제공서식</b>·<b>참고용 자체 제작서식</b>으로 구분해 표시합니다. 참고용 서식은 법정 서식을 대신하지 않습니다.</p>}
      <Msg s={s} empty={s.data?.empty} />
      <div className="m-grid">{s.data?.items.map((x) => (
        <article key={x.id} className="m-card m-card-grid">
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}><span className="m-tab">{x.kindLabel}</span>{x.category && <span className="m-tag">{x.category}</span>}{x.formKind && <span className="m-tag">{x.formKind}</span>}</div>
          <h3><a href={`#/lib/${x.id}`}>{x.title}</a></h3>
          <p className="small">{x.description}</p>
          <span className="small muted">{x.version} · {x.publishedAt?.slice(0, 10)} · 파일 {x.files.length}개{x.files.length ? ` (${[...new Set(x.files.map((f) => f.ext))].join(', ')})` : ''} · 다운로드 {x.downloads}</span>
        </article>
      ))}</div>
      {ctx.preview && <p className="small muted mt-16">관리자: 자료 등록·공개 승인은 사내 화면 '공개자료 관리'에서 합니다.</p>}
    </>
  );
}
function LibItem({ id, ctx }) {
  const s = useLoad(() => api.get(`/api/pub/library/${id}`), [id]);
  if (!s.data) return <Msg s={s} />;
  const x = s.data.item;
  const dl = async (f) => {
    try {
      const r = await api.post(`/api/me/library/${x.id}/files/${f.id}`);
      if (r.url) window.open(r.url, '_blank', 'noopener'); else ctx.say('시험 환경(에뮬레이터)에서는 다운로드 주소를 만들지 않습니다. 다운로드 기록만 저장했습니다.');
    } catch (e) { ctx.say(e.message); }
  };
  const block = (t, v) => (v ? <section className="mb-12"><h3 className="m-h3">{t}</h3><p className="pre">{v}</p></section> : null);
  return (
    <article>
      <a href="#/library" className="small">← 자료실</a>
      <h1 className="m-h1">{x.title}</h1>
      <div className="row mb-12" style={{ gap: 6, flexWrap: 'wrap' }}><span className="m-tab">{x.kindLabel}</span>{x.category && <span className="m-tag">{x.category}</span>}{x.formKind && <span className="m-tag">{x.formKind}</span>}<span className="m-tag">{x.version}</span></div>
      <section className="card card-b mb-16">
        <dl className="m-dl">
          {x.targets && <><dt>교육 대상</dt><dd>{x.targets}</dd></>}{x.duration && <><dt>교육 시간</dt><dd>{x.duration}</dd></>}
          {x.industries.length > 0 && <><dt>업종</dt><dd>{x.industries.join(', ')}</dd></>}{x.editable && <><dt>편집 가능</dt><dd>{x.editable}</dd></>}
          {x.source && <><dt>출처</dt><dd>{x.source}</dd></>}{x.license && <><dt>이용 조건</dt><dd>{x.license}</dd></>}
          <dt>게시일</dt><dd>{x.publishedAt?.slice(0, 10)}</dd><dt>조회·다운로드</dt><dd>{x.views} · {x.downloads}</dd>
        </dl>
      </section>
      <section className="card card-b mb-16">
        {block('자료 설명', x.description)}{block('작성 목적', x.purpose)}{block('작성 방법', x.howto)}{block('작성 예시', x.example)}{block('관련 법령', x.laws)}{block('작성 시 주의사항', x.cautions)}{block('주요 내용', x.contents)}{block('본문', x.body)}
        {x.url && <p><a href={x.url} target="_blank" rel="noopener noreferrer">원문·출처 바로가기 ↗</a></p>}
      </section>
      {x.files.length > 0 && <section className="card card-b mb-16"><h2 className="m-h2">첨부 파일</h2>
        <ul className="m-ul">{x.files.map((f) => <li key={f.id}>{f.name} <span className="small muted">({Math.ceil(f.size / 1024)}KB)</span> <button className="btn" onClick={() => dl(f)}>내려받기</button></li>)}</ul>
        <p className="small muted">다운로드는 15분간 유효한 주소로 제공되며 기록이 남습니다.</p></section>}
      <div className="row" style={{ gap: 8 }}><button className="btn" onClick={async () => { try { await api.post('/api/me/items', { kind: 'scrap', libId: x.id }); ctx.say('스크랩했습니다.'); } catch (e) { ctx.say(e.message); } }}>☆ 스크랩</button></div>
      {x.versions.length > 0 && <section className="mt-16"><h2 className="m-h2">변경 이력</h2><ul className="m-ul">{x.versions.map((v, i) => <li key={i} className="small">{v.version} · {fmt(v.at)} · {v.note}</li>)}</ul></section>}
    </article>
  );
}

// ───────── AI 업무비서(공개자료 검색 + 관리자 허용 시 AI 답변) ─────────
function Assistant({ ctx }) {
  const init = parseHash().q.q || '';
  const [q, setQ] = useState(init);
  const [res, setRes] = useState(null); const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const run = async (e) => { e?.preventDefault(); if (!q.trim()) return; setBusy('search'); setErr(''); setAi(null); try { setRes(await api.post('/api/me/assistant/search', { question: q })); } catch (x) { setErr(x.message); } finally { setBusy(''); } };
  useEffect(() => { if (init) run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const askAi = async () => { setBusy('ai'); setErr(''); try { setAi(await api.post('/api/me/assistant/ai', { question: q })); ctx.reloadMe(); } catch (x) { setErr(x.message); } finally { setBusy(''); } };
  const aiState = ctx.me?.ai;
  return (
    <>
      <h1 className="m-h1">AI 업무비서</h1>
      <p className="small muted">공개 안전보건 자료와 본인 메모에서 찾아 드립니다. 회사 내부 자료는 검색하지 않습니다. 기본 검색은 AI를 쓰지 않으며 사용량 제한이 없습니다.</p>
      <form className="row" onSubmit={run} style={{ gap: 8 }}><input className="input grow" aria-label="질문" placeholder="예: 믹서트럭 끼임 사고 예방 자료" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn primary" disabled={!!busy}>{busy === 'search' ? '찾는 중…' : '찾기'}</button></form>
      {err && <div className="notice danger mt-16" role="alert">{err}</div>}
      {res && <section className="card card-b mt-16">
        <p>{res.answer}</p><p className="small muted">{res.scope}</p>
        <UsedMemory memory={res.memory} />
        {res.articles.map((a) => <ArticleCard key={a.pid} a={a} view="list" />)}
        {res.library.length > 0 && <ul className="m-ul">{res.library.map((x) => <li key={x.id}><a href={`#/lib/${x.id}`}>[{x.kindLabel}] {x.title}</a></li>)}</ul>}
        {res.memos.length > 0 && <p className="small">관련 내 메모: {res.memos.map((m) => m.title).join(', ')}</p>}
        <div className="m-ai-box">
          <b>AI 답변 만들기</b>
          {aiState?.ok ? <p className="small muted">찾은 공개 자료 제목·요약만 AI에 보내 답변 초안을 만듭니다. 오늘 {aiState.leftDay}회, 이번 달 {aiState.leftMonth}회 남았습니다.</p> : <p className="small muted">{aiState?.reason || 'AI 답변 기능 상태를 확인하는 중입니다.'}</p>}
          <button className="btn" disabled={!aiState?.ok || !!busy || ctx.preview} onClick={askAi}>{busy === 'ai' ? 'AI 답변 작성 중…' : 'AI 답변 만들기'}</button>
        </div>
      </section>}
      {ai && <section className="card card-b mt-16" aria-live="polite"><p className="small m-kind">{ai.label || '결과'}</p><p className="pre">{ai.answer}</p><UsedMemory memory={ai.memory} />{ai.sources?.length > 0 && <ul className="m-ul">{ai.sources.map((a) => <li key={a.pid}><a href={`#/item/${a.pid}`}>{a.title}</a></li>)}</ul>}</section>}
    </>
  );
}

function SearchView({ ctx }) {
  const recent = useLoad(() => api.get('/api/me/items?kind=search'), []);
  const [q, setQ] = useState('');
  return (
    <>
      <h1 className="m-h1">통합 검색</h1>
      <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) { api.post('/api/me/searches', { q }).catch(() => {}); go('feed', '', { tab: '전체', q: q.trim() }); } }}><input autoFocus type="search" className="input" placeholder="법령·재해사례·교육자료 검색" aria-label="검색어" value={q} onChange={(e) => setQ(e.target.value)} /></form>
      <h2 className="m-h2 mt-16">최근 검색어</h2>
      <Msg s={recent} empty={recent.data && !recent.data.items.length ? '최근 검색 기록이 없습니다.' : ''} />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{recent.data?.items.map((x) => <span key={x.id} className="m-chip"><a href={`#/feed?tab=전체&q=${encodeURIComponent(x.q)}`}>{x.q}</a><button aria-label={`${x.q} 삭제`} onClick={async () => { await api.del(`/api/me/items/${x.id}`); recent.reload(); }}>×</button></span>)}</div>
      <p className="small muted mt-16">검색 기록은 본인 계정에만 저장되며 마이페이지에서 지울 수 있습니다.{ctx.preview ? ' (미리보기: 관리자 본인 기록)' : ''}</p>
    </>
  );
}

// ───────── 나의 자료실: 스크랩·메모·일정·최근 열람·다운로드 ─────────
function MyLib({ ctx, tab }) {
  const T = [['scrap', '스크랩'], ['memo', '메모'], ['calendar', '일정'], ['view', '최근 열람'], ['download', '다운로드 기록']];
  return (
    <>
      <h1 className="m-h1">나의 자료실</h1>
      <div className="m-tabs" role="tablist">{T.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go('mylib', '', { tab: k })}>{l}</button>)}</div>
      {tab === 'scrap' ? <Scraps ctx={ctx} /> : tab === 'memo' ? <Memos ctx={ctx} /> : tab === 'calendar' ? <Calendar ctx={ctx} /> : <History kind={tab === 'view' ? 'view' : 'download'} />}
    </>
  );
}
function targetLink(x) {
  const t = x.target; if (!t) return <span className="muted">(대상 없음)</span>;
  if (t.unavailable) return <span className="muted">공개가 중지되었거나 삭제된 자료입니다.</span>;
  return t.type === 'library' ? <a href={`#/lib/${t.libId}`}>{t.title}</a> : <a href={`#/item/${t.pid}`}>{t.title}</a>;
}
function Scraps({ ctx }) {
  const s = useLoad(() => api.get('/api/me/items?kind=scrap'), []);
  const folders = useLoad(() => api.get('/api/me/items?kind=folder'), []);
  const [folder, setFolder] = useState(''); const [sel, setSel] = useState(new Set()); const [text, setText] = useState(''); const [only, setOnly] = useState('');
  const items = (s.data?.items || []).filter((x) => (!folder || x.folder === folder) && (!only || (only === 'important' ? x.important : only === 'unread' ? !x.read : x.target?.updated)) && (!text || `${x.target?.title || ''} ${x.note} ${(x.tags || []).join(' ')}`.toLowerCase().includes(text.toLowerCase())));
  const patch = async (x, b) => { try { await api.patch(`/api/me/items/${x.id}`, b); s.reload(); } catch (e) { ctx.say(e.message); } };
  const bulk = async (action, extra = {}) => { if (!sel.size) return; if (action === 'delete' && !window.confirm(`선택한 ${sel.size}건을 삭제할까요?`)) return; await api.post('/api/me/items/bulk', { ids: [...sel], action, ...extra }); setSel(new Set()); s.reload(); };
  const exportCsv = () => {
    const rows = [['제목', '폴더', '태그', '메모', '중요', '원문'], ...items.map((x) => [x.target?.title || '(공개 중지)', x.folder, (x.tags || []).join(' '), x.note, x.important ? 'Y' : '', x.target?.url || ''])];
    const csv = '\ufeff' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `스크랩_${kstToday()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const addFolder = async () => { const name = window.prompt('새 폴더 이름'); if (name?.trim()) { await api.post('/api/me/items', { kind: 'folder', name }); folders.reload(); } };
  return (
    <>
      <div className="m-filters">
        <select className="input" aria-label="폴더" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">전체 폴더</option>{folders.data?.items.map((f) => <option key={f.id}>{f.name}</option>)}</select>
        <button className="btn" onClick={addFolder}>+ 폴더</button>
        <select className="input" aria-label="보기" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">전체</option><option value="important">중요</option><option value="unread">안 읽음</option><option value="updated">원본 변경됨</option></select>
        <input type="search" className="input" placeholder="스크랩 검색" aria-label="스크랩 검색" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" onClick={exportCsv} disabled={!items.length}>CSV 내보내기</button>
      </div>
      {sel.size > 0 && <div className="bulkbar"><span>{sel.size}건 선택</span>
        <select className="input" aria-label="폴더로 이동" defaultValue="" onChange={(e) => { if (e.target.value !== '') bulk('move', { folder: e.target.value === '-' ? '' : e.target.value }); }}><option value="">폴더로 이동…</option><option value="-">(폴더 없음)</option>{folders.data?.items.map((f) => <option key={f.id}>{f.name}</option>)}</select>
        <button className="btn" onClick={() => bulk('read')}>읽음 표시</button><button className="btn danger" onClick={() => bulk('delete')}>삭제</button></div>}
      <Msg s={s} empty={s.data && !items.length ? '스크랩한 자료가 없습니다. 정보 화면에서 ☆ 스크랩을 누르세요.' : ''} />
      <ul className="m-list">{items.map((x) => (
        <li key={x.id} className="m-li m-scrap">
          <input type="checkbox" aria-label="선택" checked={sel.has(x.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(x.id) : n.delete(x.id); setSel(n); }} />
          <div className="grow">
            <div>{x.important && <b className="m-star" aria-label="중요">★</b>} {targetLink(x)} {x.target?.updated && <button className="m-tag m-upd" onClick={() => patch(x, { seen: true })} title="확인 처리">원본 변경됨</button>} {!x.read && <span className="m-tag">안 읽음</span>}</div>
            <div className="small muted">{x.folder || '폴더 없음'} · {fmt(x.createdAt)}{(x.tags || []).length ? ` · #${x.tags.join(' #')}` : ''}</div>
            {x.note && <p className="small">{x.note}</p>}
          </div>
          <div className="row" style={{ gap: 4 }}>
            <button className="btn" onClick={() => patch(x, { important: !x.important })}>{x.important ? '중요 해제' : '중요'}</button>
            <button className="btn" onClick={() => { const note = window.prompt('메모', x.note || ''); if (note !== null) { const tags = window.prompt('태그(쉼표 구분)', (x.tags || []).join(',')); patch(x, { note, read: true, ...(tags !== null ? { tags: tags.split(',').map((t) => t.trim()).filter(Boolean) } : {}) }); } }}>메모·태그</button>
          </div>
        </li>
      ))}</ul>
    </>
  );
}
function Memos({ ctx }) {
  const s = useLoad(() => api.get('/api/me/items?kind=memo'), []);
  const [ed, setEd] = useState(null); const [text, setText] = useState('');
  const save = async () => {
    try { if (ed.id) await api.patch(`/api/me/items/${ed.id}`, ed); else await api.post('/api/me/items', { kind: 'memo', ...ed }); setEd(null); s.reload(); ctx.say('저장했습니다.'); } catch (e) { ctx.say(e.message); }
  };
  const items = (s.data?.items || []).filter((m) => !text || `${m.title} ${m.body}`.toLowerCase().includes(text.toLowerCase()));
  return (
    <>
      <div className="m-filters"><input type="search" className="input" placeholder="메모 검색" aria-label="메모 검색" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn primary" onClick={() => setEd({ title: '', body: '', important: false })}>+ 새 메모</button></div>
      {ed && <section className="card card-b mb-16">
        <label className="label" htmlFor="mm-t">제목</label><input id="mm-t" className="input" value={ed.title} onChange={(e) => setEd({ ...ed, title: e.target.value })} />
        <label className="label mt-8" htmlFor="mm-b">내용</label><textarea id="mm-b" className="input" rows={6} value={ed.body} onChange={(e) => setEd({ ...ed, body: e.target.value })} />
        <label className="check mt-8"><input type="checkbox" checked={!!ed.important} onChange={(e) => setEd({ ...ed, important: e.target.checked })} /> 중요</label>
        <div className="row mt-8" style={{ gap: 8 }}><button className="btn primary" onClick={save}>저장</button><button className="btn" onClick={() => setEd(null)}>취소</button></div>
      </section>}
      <Msg s={s} empty={s.data && !items.length ? '메모가 없습니다.' : ''} />
      <ul className="m-list">{items.map((m) => <li key={m.id} className="m-li">
        <div className="grow"><b>{m.important ? '★ ' : ''}{m.title || '(제목 없음)'}</b> <span className="small muted">{fmt(m.updatedAt || m.createdAt)}</span>{m.target && <div className="small">관련 자료: {targetLink(m)}</div>}<p className="small pre">{m.body}</p></div>
        <div className="row" style={{ gap: 4 }}><button className="btn" onClick={() => setEd(m)}>수정</button><button className="btn danger" onClick={async () => { if (window.confirm('메모를 삭제할까요?')) { await api.del(`/api/me/items/${m.id}`); s.reload(); } }}>삭제</button></div>
      </li>)}</ul>
    </>
  );
}
const EV_TYPES = ['개인 일정', '법령 시행일', '교육 일정', '점검 일정', '제출 기한', '위험성평가', '안전보건 행사', '기타'];
function Calendar({ ctx }) {
  const s = useLoad(() => api.get('/api/me/items?kind=event'), []);
  const [month, setMonth] = useState(kstToday().slice(0, 7));
  const [mode, setMode] = useState('month');
  const [ed, setEd] = useState(null); const [ftype, setFtype] = useState('');
  const events = (s.data?.items || []).filter((e) => !ftype || e.type === ftype);
  const [y, m] = month.split('-').map(Number);
  const from = `${month}-01`; const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const occ = useMemo(() => events.flatMap((e) => expandEvent(e, mode === 'list' ? kstToday() : from, mode === 'list' ? '9999-12-31' : to).slice(0, 60).map((d) => ({ ...e, on: d }))).sort((a, b) => a.on.localeCompare(b.on)), [events, from, to, mode]);
  const byDay = {}; for (const e of occ) (byDay[e.on] ||= []).push(e);
  const shift = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)); };
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); const days = Number(to.slice(8));
  const save = async () => { try { if (ed.id) await api.patch(`/api/me/items/${ed.id}`, ed); else await api.post('/api/me/items', { kind: 'event', ...ed }); setEd(null); s.reload(); } catch (e) { ctx.say(e.message); } };
  const ics = () => { const blob = new Blob([toIcs(events, { stamp: new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z' })], { type: 'text/calendar' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '안전보건_개인일정.ics'; a.click(); URL.revokeObjectURL(a.href); };
  return (
    <>
      <div className="m-filters">
        <div className="btn-group" role="group" aria-label="보기">{[['month', '월'], ['list', '목록']].map(([k, l]) => <button key={k} className={`btn ${mode === k ? 'primary' : ''}`} onClick={() => setMode(k)}>{l}</button>)}</div>
        {mode === 'month' && <><button className="btn" onClick={() => shift(-1)} aria-label="이전 달">◀</button><b>{y}년 {m}월</b><button className="btn" onClick={() => shift(1)} aria-label="다음 달">▶</button></>}
        <select className="input" aria-label="일정 유형" value={ftype} onChange={(e) => setFtype(e.target.value)}><option value="">전체 유형</option>{EV_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        <button className="btn primary" onClick={() => setEd({ title: '', date: kstToday(), type: '개인 일정', importance: '보통', repeat: 'none', remind: 1, deadlineKind: '개인 목표기한', memo: '' })}>+ 일정</button>
        <button className="btn" onClick={ics} disabled={!events.length}>ICS 내보내기</button>
      </div>
      <p className="small muted">'법정 시행일'은 수집 자료에서 옮긴 날짜로 원문 확인이 필요하며, 개인 목표기한과 구분해 표시합니다. 일정 알림은 알림센터에 표시됩니다(문자·메일 발송 없음).</p>
      {ed && <section className="card card-b mb-16" aria-label="일정 편집">
        <div className="g2">
          <div><label className="label" htmlFor="ev-t">제목</label><input id="ev-t" className="input" value={ed.title} onChange={(e) => setEd({ ...ed, title: e.target.value })} /></div>
          <div><label className="label" htmlFor="ev-d">날짜</label><input id="ev-d" type="date" className="input" value={ed.date} onChange={(e) => setEd({ ...ed, date: e.target.value })} /></div>
          <div><label className="label" htmlFor="ev-y">유형</label><select id="ev-y" className="input" value={ed.type} onChange={(e) => setEd({ ...ed, type: e.target.value })}>{EV_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label" htmlFor="ev-k">기한 구분</label><select id="ev-k" className="input" value={ed.deadlineKind} onChange={(e) => setEd({ ...ed, deadlineKind: e.target.value })}>{['개인 목표기한', '법정 시행일', '기타'].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label" htmlFor="ev-r">반복</label><select id="ev-r" className="input" value={ed.repeat} onChange={(e) => setEd({ ...ed, repeat: e.target.value })}><option value="none">반복 안 함</option><option value="weekly">매주</option><option value="monthly">매월</option><option value="yearly">매년</option></select></div>
          {ed.repeat !== 'none' && <div><label className="label" htmlFor="ev-u">반복 종료일</label><input id="ev-u" type="date" className="input" value={ed.until || ''} onChange={(e) => setEd({ ...ed, until: e.target.value })} /></div>}
          <div><label className="label" htmlFor="ev-i">중요도</label><select id="ev-i" className="input" value={ed.importance} onChange={(e) => setEd({ ...ed, importance: e.target.value })}>{['높음', '보통', '낮음'].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label" htmlFor="ev-a">알림</label><select id="ev-a" className="input" value={ed.remind} onChange={(e) => setEd({ ...ed, remind: Number(e.target.value) })}>{[[0, '당일'], [1, '1일 전'], [3, '3일 전'], [7, '7일 전']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label className="label" htmlFor="ev-c">색상</label><input id="ev-c" type="color" className="input" value={ed.color || '#2563eb'} onChange={(e) => setEd({ ...ed, color: e.target.value })} /></div>
        </div>
        <label className="label mt-8" htmlFor="ev-m">메모</label><textarea id="ev-m" className="input" rows={2} value={ed.memo} onChange={(e) => setEd({ ...ed, memo: e.target.value })} />
        <label className="check mt-8"><input type="checkbox" checked={!!ed.done} onChange={(e) => setEd({ ...ed, done: e.target.checked })} /> 완료</label>
        <div className="row mt-8" style={{ gap: 8 }}><button className="btn primary" onClick={save}>저장</button><button className="btn" onClick={() => setEd(null)}>취소</button>{ed.id && <button className="btn danger" onClick={async () => { if (window.confirm('일정을 삭제할까요? 반복 일정은 모두 삭제됩니다.')) { await api.del(`/api/me/items/${ed.id}`); setEd(null); s.reload(); } }}>삭제</button>}</div>
      </section>}
      <Msg s={s} />
      {mode === 'month' ? (
        <div className="m-cal" role="grid" aria-label={`${y}년 ${m}월`}>
          {['일', '월', '화', '수', '목', '금', '토'].map((d) => <div key={d} className="m-cal-dow" role="columnheader">{d}</div>)}
          {Array.from({ length: firstDow }, (_, i) => <div key={`b${i}`} className="m-cal-cell m-cal-blank" />)}
          {Array.from({ length: days }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`; return (
            <div key={d} className={`m-cal-cell ${d === kstToday() ? 'today' : ''}`} role="gridcell"><span className="small">{i + 1}</span>
              {(byDay[d] || []).slice(0, 3).map((e) => <button key={e.id + d} className={`m-ev ${e.done ? 'done' : ''}`} style={{ borderLeftColor: e.color || (e.deadlineKind === '법정 시행일' ? '#B45309' : '#2563EB') }} onClick={() => setEd(e)} title={`${e.type} · ${e.deadlineKind}`}>{e.title}</button>)}
              {(byDay[d] || []).length > 3 && <span className="small muted">+{byDay[d].length - 3}</span>}
            </div>); })}
        </div>
      ) : (
        <ul className="m-list">{occ.slice(0, 100).map((e) => <li key={e.id + e.on} className="m-li"><b className="nowrap">{e.on}</b> <button className="linklike" onClick={() => setEd(e)}>{e.title}</button> <span className="m-tag">{e.type}</span> <span className={`m-tag ${e.deadlineKind === '법정 시행일' ? 'm-pri-high' : ''}`}>{e.deadlineKind}</span>{e.done && <span className="m-tag">완료</span>}</li>)}
          {!occ.length && <li className="small muted">예정된 일정이 없습니다.</li>}</ul>
      )}
    </>
  );
}
function History({ kind }) {
  const s = useLoad(() => api.get(`/api/me/items?kind=${kind}`), [kind]);
  return (<><Msg s={s} empty={s.data && !s.data.items.length ? (kind === 'view' ? '최근 열람한 자료가 없습니다.' : '다운로드 기록이 없습니다.') : ''} />
    <ul className="m-list">{s.data?.items.map((x) => <li key={x.id} className="m-li"><div className="grow">{targetLink(x)}{x.file && <span className="small"> · {x.file} ({x.version})</span>}</div><span className="small muted">{fmt(x.createdAt)}</span></li>)}</ul></>);
}

// ───────── 알림센터 ─────────
function Notifs({ ctx, onCount }) {
  const s = useLoad(() => api.get('/api/me/notifications'), []);
  const [f, setF] = useState('unread');
  useEffect(() => { if (s.data) onCount(s.data.unread); }, [s.data, onCount]);
  const items = (s.data?.items || []).filter((n) => (f === 'archived' ? n.archived : !n.archived) && (f !== 'unread' || !n.read) && (f !== 'important' || n.important));
  const patch = async (n, b) => { await api.patch(`/api/me/items/${n.id}`, { read: n.read, archived: n.archived, ...b }); s.reload(); };
  return (
    <>
      <h1 className="m-h1">알림센터</h1>
      <div className="m-filters">
        <div className="btn-group" role="group">{[['unread', '안 읽음'], ['all', '전체'], ['important', '중요'], ['archived', '보관함']].map(([k, l]) => <button key={k} className={`btn ${f === k ? 'primary' : ''}`} onClick={() => setF(k)}>{l}</button>)}</div>
        <button className="btn" onClick={async () => { await api.post('/api/me/notifications/read-all'); s.reload(); }}>모두 읽음</button>
        <a className="btn" href="#/mypage?tab=notify">알림 설정</a>
      </div>
      {s.data?.note && <p className="small muted">{s.data.note}</p>}
      <Msg s={s} empty={s.data && !items.length ? (s.data.freq === 'off' ? '알림을 끈 상태입니다.' : '표시할 알림이 없습니다. 관심 업종·키워드를 설정하면 관련 자료가 수집될 때 알림이 생깁니다.') : ''} />
      <ul className="m-list">{items.map((n) => (
        <li key={n.id} className={`m-li ${n.read ? '' : 'm-unread'}`}>
          <div className="grow"><span className="m-tag">{n.ntype}</span>{n.important && <span className="m-tag m-pri-high">중요</span>} {n.pid ? <a href={`#/item/${n.pid}`} onClick={() => patch(n, { read: true })}>{n.title}</a> : <span>{n.title}</span>}
            <div className="small muted">{n.body} · {fmt(n.createdAt)}</div></div>
          <div className="row" style={{ gap: 4 }}>{!n.read && <button className="btn" onClick={() => patch(n, { read: true })}>읽음</button>}<button className="btn" onClick={() => patch(n, { archived: !n.archived, read: true })}>{n.archived ? '보관 해제' : '보관'}</button><button className="btn danger" aria-label="삭제" onClick={async () => { await api.del(`/api/me/items/${n.id}`); s.reload(); }}>삭제</button></div>
        </li>
      ))}</ul>
    </>
  );
}

// ───────── 개인 브리핑(규칙 기반·인쇄) ─────────
function Briefing({ ctx, period }) {
  const s = useLoad(() => api.get(`/api/me/briefing?period=${period}`), [period]);
  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <h1 className="m-h1">나의 {period === 'week' ? '주간' : '일일'} 안전보건 브리핑</h1>
        <div className="row" style={{ gap: 8 }}><a className={`btn ${period === 'day' ? 'primary' : ''}`} href="#/briefing?period=day">일일</a><a className={`btn ${period === 'week' ? 'primary' : ''}`} href="#/briefing?period=week">주간</a><button className="btn" onClick={() => window.print()}>인쇄</button></div>
      </div>
      <Msg s={s} />
      {s.data && <>
        <p className="small muted">{s.data.from} ~ {s.data.to} · 신규 수집 {s.data.newCount}건 · 관심사·규칙으로 자동 정리(AI 미사용) · 만든 시각 {fmt(s.data.generatedAt)}</p>
        {s.data.newCount === 0 && <div className="notice info mb-16">기간 내 새로 수집된 공개 자료가 없습니다.</div>}
        {s.data.sections.map((sec) => (
          <section key={sec.key} className="card card-b mb-12"><h2 className="m-h2">{sec.title}</h2>
            {sec.note && <p className="small muted">{sec.note}</p>}
            {sec.items.length ? <ul className="m-ul">{sec.items.map((x, i) => <li key={x.pid || x.id || i}>{x.pid ? <a href={`#/item/${x.pid}`}>{x.title}</a> : x.kindLabel ? <a href={`#/lib/${x.id}`}>[{x.kindLabel}] {x.title}</a> : <span>{x.on ? <b>{x.on} </b> : null}{x.title}</span>}{x.effectiveAt ? <span className="small muted"> · 시행 {x.effectiveAt}</span> : x.agency ? <span className="small muted"> · {x.agency}</span> : null}</li>)}</ul> : !sec.note && <p className="small muted">해당 자료 없음</p>}
          </section>
        ))}
      </>}
    </>
  );
}

// ───────── 마이페이지 ─────────
function MyPage({ ctx, tab, onLogout }) {
  const T = [['account', '계정 정보'], ['interest', '관심 분야'], ['memory', 'AI 업무 기억'], ['notify', '알림 설정'], ['display', '화면 설정'], ['password', '비밀번호 변경'], ['recovery', '계정 복구'], ['withdraw', '회원 탈퇴']];
  if (!ctx.me) return <p className="small muted">불러오는 중…</p>;
  return (
    <>
      <h1 className="m-h1">마이페이지</h1>
      <div className="m-tabs" role="tablist">{T.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go('mypage', '', { tab: k })}>{l}</button>)}</div>
      <section className="card card-b">
        {tab === 'account' ? <Account ctx={ctx} /> : tab === 'interest' ? <Interests ctx={ctx} /> : tab === 'memory' ? <MemoryPanel notify={ctx.say} readOnly={ctx.preview} /> : tab === 'notify' ? <NotifySet ctx={ctx} /> : tab === 'display' ? <Display ctx={ctx} />
          : tab === 'password' ? <Password ctx={ctx} /> : tab === 'recovery' ? <Recovery ctx={ctx} /> : <Withdraw ctx={ctx} onLogout={onLogout} />}
      </section>
    </>
  );
}
function Account({ ctx }) {
  const { account = {}, counts = {} } = ctx.me;
  const meta = useLoad(() => api.get('/api/pub/meta'), []);
  return (<><dl className="m-dl">
    <dt>아이디</dt><dd>{account.id}</dd><dt>회원 등급</dt><dd>{account.levelLabel || account.role || '-'}</dd>
    <dt>가입일</dt><dd>{fmt(account.createdAt) || '-'}</dd><dt>최근 로그인</dt><dd>{fmt(account.lastLogin) || '-'}</dd>
    <dt>저장한 자료</dt><dd>스크랩 {counts.scrap} · 메모 {counts.memo} · 일정 {counts.event} · 알림 {counts.notif}</dd>
    <dt>AI 사용</dt><dd>{ctx.me.ai ? (ctx.me.ai.ok ? `사용 가능 (오늘 ${ctx.me.ai.leftDay}회, 이번 달 ${ctx.me.ai.leftMonth}회 남음)` : ctx.me.ai.reason) : '-'}</dd>
  </dl>
  <h2 className="m-h2 mt-16">개인정보 안내</h2>
  <ul className="m-ul small" data-testid="m-privacy">
    <li>가입에 필요한 것은 아이디와 비밀번호뿐입니다. 복구 이메일은 선택입니다.</li>
    <li>관심사·스크랩·메모·일정·열람 기록은 본인 화면에서만 씁니다. 탈퇴하면 바로 삭제됩니다(<a href="#/mypage?tab=withdraw">회원 탈퇴</a>).</li>
    <li>비밀번호를 잊을 때를 대비해 <a href="#/mypage?tab=recovery">복구코드</a>를 발급해 두세요.</li>
  </ul>
  {meta.data?.policies && Object.entries(meta.data.policies).filter(([, v]) => v.text).map(([k, v]) => <details key={k} className="mt-8"><summary>{v.label} <span className="small muted">{v.ver}{v.draft ? ' · 확정 전 초안' : ''}</span></summary><p className="pre small">{v.text}</p></details>)}
  </>);
}
function Chips({ options, value, onChange, label }) {
  return <div role="group" aria-label={label} className="m-chips">{options.map((o) => { const on = value.includes(o); return <button key={o} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}>{o}</button>; })}</div>;
}
function ListInput({ value, onChange, placeholder }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return (<><div className="row" style={{ gap: 6 }}><input className="input grow" placeholder={placeholder} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><button type="button" className="btn" onClick={add}>추가</button></div>
    <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>{value.map((v) => <span key={v} className="m-chip">{v}<button type="button" aria-label={`${v} 삭제`} onClick={() => onChange(value.filter((x) => x !== v))}>×</button></span>)}</div></>);
}
function KeywordSuggest({ industries, keywords, onAdd }) {
  const s = useLoad(() => api.get(`/api/me/keyword-suggest?industries=${encodeURIComponent(industries.join(','))}`), [industries.join(',')]);
  const items = (s.data?.items || []).filter((x) => !keywords.includes(x.word));
  if (!items.length) return null;
  return (<div className="mt-8" data-testid="m-kw-suggest"><span className="small muted">추천 키워드(수집된 공개 자료에 자주 붙은 말)</span>
    <div className="m-chips">{items.map((x) => <button key={x.word} type="button" onClick={() => onAdd(x.word)}>+ {x.word} <span className="small muted">{x.count}</span></button>)}</div></div>);
}
function Interests({ ctx }) {
  const [p, setP] = useState(ctx.me.prefs); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api.put('/api/me/prefs', { prefs: p }); await ctx.reloadMe(); ctx.say('관심 분야를 저장했습니다.'); } catch (e) { ctx.say(e.message); } finally { setBusy(false); } };
  return (<>
    <h2 className="m-h2">관심 업종 (복수 선택)</h2><Chips label="관심 업종" options={ctx.me.options.industries} value={p.industries} onChange={(v) => setP({ ...p, industries: v })} />
    <h2 className="m-h2 mt-16">관심 분야</h2><Chips label="관심 분야" options={ctx.me.options.fields} value={p.fields} onChange={(v) => setP({ ...p, fields: v })} />
    <h2 className="m-h2 mt-16">관심 키워드</h2><ListInput value={p.keywords} onChange={(v) => setP({ ...p, keywords: v })} placeholder="예: 믹서트럭, 컨베이어, 끼임" />
    <KeywordSuggest industries={p.industries} keywords={p.keywords} onAdd={(w) => setP({ ...p, keywords: [...p.keywords, w] })} />
    <h2 className="m-h2 mt-16">관심 법령</h2><ListInput value={p.laws} onChange={(v) => setP({ ...p, laws: v })} placeholder="예: 산업안전보건기준에 관한 규칙" />
    <h2 className="m-h2 mt-16">보지 않을 키워드</h2><div data-testid="m-exclude-kw"><ListInput value={p.excludeKeywords || []} onChange={(v) => setP({ ...p, excludeKeywords: v })} placeholder="예: 건설현장, 조선 (최대 30개)" /></div>
    <h2 className="m-h2 mt-16">보지 않을 기관</h2><div data-testid="m-exclude-ag"><ListInput value={p.excludeAgencies || []} onChange={(v) => setP({ ...p, excludeAgencies: v })} placeholder="자료에 표시된 기관명 그대로 (최대 20개)" /></div>
    <p className="small muted">제외 설정은 내 맞춤 피드·브리핑·알림에서만 빼며, 자료 자체를 지우거나 다른 회원 화면을 바꾸지 않습니다.</p>
    <label className="check mt-16"><input type="checkbox" checked={p.personalize !== false} onChange={(e) => setP({ ...p, personalize: e.target.checked })} /> 관심사 기반 맞춤 추천 사용 (끄면 최신순으로 표시)</label>
    <p className="small muted">추천은 관심 업종·키워드·분야와 자료 제목·분류를 비교하는 규칙으로 만들며 AI를 쓰지 않습니다.</p>
    <div className="row mt-8" style={{ gap: 8 }}><button className="btn primary" disabled={busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
      <button className="btn" disabled={busy} data-testid="m-prefs-reset" onClick={async () => { if (!window.confirm('관심 업종·분야·키워드·법령과 숨긴 자료를 모두 지웁니다. 알림·화면 설정은 유지됩니다. 계속할까요?')) return; try { const r = await api.post('/api/me/prefs/reset', {}); setP(r.prefs); await ctx.reloadMe(); ctx.say('추천 설정을 초기화했습니다.'); } catch (e) { ctx.say(e.message); } }}>추천 설정 초기화</button></div>
  </>);
}
const NT = { lawChange: '법령 개정', lawSoon: '시행 예정 법령', industryAccident: '관심 업종 재해사례', majorAccident: '중대재해', policy: '정부정책·감독계획', newEdu: '신규 교육자료', newForm: '신규 서식', support: '정부지원사업', events: '개인 일정', keywords: '관심 키워드 자료', system: '시스템 공지' };
function NotifySet({ ctx }) {
  const [n, setN] = useState({ freq: 'daily', types: {}, quiet: null, ...ctx.me.notify });
  const push = useLoad(() => api.get('/api/me/push'), []);
  const save = async () => { try { await api.put('/api/me/prefs', { notify: n }); await ctx.reloadMe(); ctx.say('알림 설정을 저장했습니다.'); } catch (e) { ctx.say(e.message); } };
  return (<>
    <label className="label" htmlFor="nf-f">알림 주기</label>
    <select id="nf-f" className="input" value={n.freq} onChange={(e) => setN({ ...n, freq: e.target.value })}><option value="immediate">확인할 때마다</option><option value="daily">하루 1회</option><option value="weekly">주 1회</option><option value="off">끄기</option></select>
    <h2 className="m-h2 mt-16">받을 알림</h2>
    <div className="m-chips">{Object.entries(NT).map(([k, l]) => { const on = n.types?.[k] !== false; return <button key={k} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => setN({ ...n, types: { ...n.types, [k]: !on } })}>{l}</button>; })}</div>
    <label className="check mt-16"><input type="checkbox" checked={!!n.quiet} onChange={(e) => setN({ ...n, quiet: e.target.checked ? { from: 22, to: 7 } : null })} /> 방해 금지 시간</label>
    {n.quiet && <div className="row" style={{ gap: 6 }}><input type="number" min="0" max="23" className="input" aria-label="시작 시" value={n.quiet.from} onChange={(e) => setN({ ...n, quiet: { ...n.quiet, from: Number(e.target.value) } })} />시 ~ <input type="number" min="0" max="23" className="input" aria-label="종료 시" value={n.quiet.to} onChange={(e) => setN({ ...n, quiet: { ...n.quiet, to: Number(e.target.value) } })} />시 (한국 시간)</div>}
    <h2 className="m-h2 mt-16">브라우저 푸시 알림</h2>
    {push.data && (push.data.configured ? <p className="small">브라우저 알림을 사용할 수 있습니다. 잠금화면에는 제목만 짧게 표시됩니다.</p> : <p className="notice warn small">{push.data.reason}</p>)}
    <p className="small muted">알림은 이 서비스 안 알림센터에만 표시됩니다. 이메일·문자·메신저로 보내지 않습니다.</p>
    <button className="btn primary mt-8" onClick={save}>저장</button>
  </>);
}
function Display({ ctx }) {
  const [u, setU] = useState({ theme: 'system', font: 100, density: 'default', feedView: 'news', ...ctx.me.ui });
  const save = async () => { try { await api.put('/api/me/prefs', { ui: u }); if (!ctx.preview) applyUi(u); await ctx.reloadMe(); ctx.say('화면 설정을 저장했습니다. 다른 기기에서도 같은 설정이 적용됩니다.'); } catch (e) { ctx.say(e.message); } };
  return (<>
    <label className="label" htmlFor="ds-t">테마</label><select id="ds-t" className="input" value={u.theme} onChange={(e) => setU({ ...u, theme: e.target.value })}><option value="system">시스템 설정 따름</option><option value="light">밝게</option><option value="dark">어둡게</option></select>
    <label className="label mt-8" htmlFor="ds-f">글자 크기</label><select id="ds-f" className="input" value={u.font} onChange={(e) => setU({ ...u, font: Number(e.target.value) })}>{[90, 100, 110, 120, 130].map((v) => <option key={v} value={v}>{v}%</option>)}</select>
    <label className="label mt-8" htmlFor="ds-d">화면 밀도</label><select id="ds-d" className="input" value={u.density} onChange={(e) => setU({ ...u, density: e.target.value })}><option value="default">기본</option><option value="wide">넓게</option></select>
    <label className="label mt-8" htmlFor="ds-v">정보 기본 보기</label><select id="ds-v" className="input" value={u.feedView} onChange={(e) => setU({ ...u, feedView: e.target.value })}><option value="news">뉴스</option><option value="card">카드</option><option value="list">목록</option><option value="table">표</option></select>
    <button className="btn primary mt-16" onClick={save}>저장</button>
  </>);
}
function Password({ ctx }) {
  const [f, setF] = useState({ cur: '', next: '', confirm: '' }); const [show, setShow] = useState(false); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const id = ctx.me.account?.id || '';
  const prob = f.next ? passwordProblem(f.next, id) : '';
  const submit = async (e) => {
    e.preventDefault(); setMsg('');
    if (prob) return setMsg(prob); if (f.next !== f.confirm) return setMsg('새 비밀번호 확인이 일치하지 않습니다.');
    setBusy(true);
    try { await changePassword(f.cur, f.next); setF({ cur: '', next: '', confirm: '' }); setMsg('비밀번호를 바꿨습니다. 다른 기기의 로그인은 다시 로그인해야 할 수 있습니다.'); } catch (x) { setMsg(x.message); } finally { setBusy(false); }
  };
  if (ctx.preview) return <p className="small muted">미리보기에서는 비밀번호 변경을 실행하지 않습니다.</p>;
  return (<form onSubmit={submit}>
    <label className="label" htmlFor="pw-c">현재 비밀번호</label><input id="pw-c" type={show ? 'text' : 'password'} className="input" autoComplete="current-password" value={f.cur} onChange={(e) => setF({ ...f, cur: e.target.value })} required />
    <label className="label mt-8" htmlFor="pw-n">새 비밀번호</label><input id="pw-n" type={show ? 'text' : 'password'} className="input" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} aria-describedby="pw-rule" required />
    <div id="pw-rule" className={`help ${prob ? 'm-bad' : ''}`}>{prob || '영문과 숫자를 포함해 8~64자, 아이디를 포함하지 않아야 합니다.'}</div>
    <label className="label mt-8" htmlFor="pw-k">새 비밀번호 확인</label><input id="pw-k" type={show ? 'text' : 'password'} className="input" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required />
    <label className="check mt-8"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> 비밀번호 보기</label>
    {msg && <p className="notice info small mt-8" role="status">{msg}</p>}
    <button className="btn primary mt-8" disabled={busy}>{busy ? '처리 중…' : '비밀번호 변경'}</button>
  </form>);
}
function Recovery({ ctx }) {
  const r = ctx.me.recovery;
  const [codes, setCodes] = useState(null); const [email, setEmail] = useState(''); const [msg, setMsg] = useState('');
  if (!ctx.me.member) return <p className="small muted">회사 계정의 비밀번호 재설정은 관리자에게 요청하세요. 계정 복구 기능은 일반회원 아이디 계정에서만 사용합니다.</p>;
  const issue = async () => { if (r.codesLeft && !window.confirm('새로 발급하면 기존 복구코드는 모두 쓸 수 없습니다. 계속할까요?')) return; try { const x = await api.post('/api/me/recovery/codes'); setCodes(x.codes); ctx.reloadMe(); } catch (e) { setMsg(e.message); } };
  const saveEmail = async () => { try { const x = await api.put('/api/me/recovery/email', { email }); setMsg(x.note); setEmail(''); ctx.reloadMe(); } catch (e) { setMsg(e.message); } };
  return (<>
    <h2 className="m-h2">복구코드</h2>
    <p className="small">비밀번호를 잊었을 때 아이디와 복구코드 1개로 비밀번호를 다시 정할 수 있습니다. 코드마다 한 번만 쓸 수 있습니다.</p>
    <p className="small">현재 남은 코드: <b>{r.codesLeft}개</b>{r.codesIssuedAt ? ` (발급 ${fmt(r.codesIssuedAt)})` : ''}</p>
    {!r.codesLeft && <div className="notice warn small">등록된 복구 수단이 없습니다. 비밀번호를 잊으면 계정을 되찾을 수 없으니 복구코드를 발급해 보관하세요.</div>}
    {codes ? <div className="m-codes" aria-live="polite"><p className="small"><b>지금 한 번만 표시됩니다.</b> 안전한 곳에 적어 두세요. 서버에는 알아볼 수 없는 형태로만 저장됩니다.</p><ol>{codes.map((c) => <li key={c} className="mono">{c}</li>)}</ol>
      <button className="btn" onClick={() => navigator.clipboard?.writeText(codes.join('\n')).then(() => ctx.say('복사했습니다.'))}>복사</button> <button className="btn" onClick={() => setCodes(null)}>보관했습니다</button></div>
      : <button className="btn primary" disabled={ctx.preview} onClick={issue}>{r.codesLeft ? '복구코드 다시 발급' : '복구코드 발급'}</button>}
    <h2 className="m-h2 mt-16">복구 이메일 (선택)</h2>
    {r.email ? <p className="small">등록됨: {r.email} · {r.emailVerified ? '확인 완료' : '소유 확인 전'} <button className="btn" onClick={async () => { await api.del('/api/me/recovery/email'); ctx.reloadMe(); }}>삭제</button></p> : <p className="small muted">등록된 복구 이메일이 없습니다.</p>}
    <div className="row" style={{ gap: 6 }}><input className="input grow" type="email" placeholder="실제 사용하는 이메일" aria-label="복구 이메일" value={email} onChange={(e) => setEmail(e.target.value)} /><button className="btn" disabled={!email || ctx.preview} onClick={saveEmail}>{r.email ? '변경' : '등록'}</button></div>
    <p className="notice warn small mt-8">인증 메일 발송은 관리자 설정 전입니다(메일 발송 서비스 미연결). 이메일 소유 확인과 이메일로 비밀번호 재설정은 아직 동작하지 않으며, 그동안은 복구코드를 사용하세요.</p>
    {msg && <p className="small mt-8" role="status">{msg}</p>}
  </>);
}
function Withdraw({ ctx, onLogout }) {
  const [pw, setPw] = useState(''); const [ok, setOk] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  if (!ctx.me.member) return <p className="small muted">회사 계정은 관리자가 관리합니다.</p>;
  const submit = async (e) => {
    e.preventDefault(); setMsg(''); setBusy(true);
    try {
      await login(`${ctx.me.account.id}@id.safety-intelligence.invalid`, pw); // 탈퇴 직전 재인증
      const r = await api.post('/api/me/withdraw', { confirm: ok });
      window.alert(r.message); await fbLogout().catch(() => {}); onLogout?.();
    } catch (x) { setMsg(x.message); } finally { setBusy(false); }
  };
  return (<form onSubmit={submit}>
    <p className="small">탈퇴하면 스크랩·메모·일정·관심사·알림·열람/다운로드 기록과 로그인 계정이 <b>즉시 삭제되며 복구할 수 없습니다.</b> 통계용으로 가입일·탈퇴일만 남고 아이디는 보관하지 않아, 같은 아이디로 다시 가입할 수 있습니다.</p>
    <label className="label" htmlFor="wd-p">현재 비밀번호</label><input id="wd-p" type="password" className="input" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
    <label className="label mt-8" htmlFor="wd-c">확인을 위해 <b>탈퇴</b>를 입력하세요</label><input id="wd-c" className="input" value={ok} onChange={(e) => setOk(e.target.value)} required />
    {msg && <p className="notice danger small mt-8" role="alert">{msg}</p>}
    <button className="btn danger mt-8" disabled={busy || ok !== '탈퇴' || ctx.preview}>{busy ? '처리 중…' : '회원 탈퇴'}</button>
  </form>);
}
