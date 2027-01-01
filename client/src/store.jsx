import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { menuVisible } from '@shared/menuAccess.js';
import { resolveStatsScope } from '@shared/command8.js';
import { readBootCache, writeBootCache, clearBootCache, mergeBoot, CACHE_TYPES } from './bootCache.js';

// ───────── 라우터 (History API) ─────────
// 5.5-N 저장 안 한 변경이 있는 화면은 guard 로 이동을 확인하고, 뒤로 가기에서는 보던 위치를 되돌린다
let navGuard = null;
export function setNavGuard(fn) { navGuard = fn; return () => { if (navGuard === fn) navGuard = null; }; }
const scrolls = new Map();
let current = typeof location !== 'undefined' ? location.pathname + location.search : '';
const restoreScroll = (y) => { let n = 0; const step = () => { if (document.documentElement.scrollHeight - window.innerHeight >= y || n++ > 40) window.scrollTo(0, y); else setTimeout(step, 50); }; setTimeout(step, 30); };
if (typeof window !== 'undefined') {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  // 화면 구독보다 먼저 등록되어, 취소하면 다른 처리기에 전달되지 않는다
  window.addEventListener('popstate', (e) => {
    const next = location.pathname + location.search;
    if (navGuard && next.split('?')[0] !== current.split('?')[0] && !navGuard()) { e.stopImmediatePropagation(); history.pushState(null, '', current); return; }
    scrolls.set(current, window.scrollY); current = next;
    if (scrolls.has(next)) restoreScroll(scrolls.get(next));
  });
}
export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  if (navGuard && to.split('?')[0] !== location.pathname && !navGuard()) return;
  const samePath = to.split('?')[0] === location.pathname;
  scrolls.set(location.pathname + location.search, window.scrollY);
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  current = location.pathname + location.search;
  window.dispatchEvent(new Event('si:navigate'));
  if (!(replace && samePath)) window.scrollTo(0, 0);
}
export function useRoute() {
  const [loc, setLoc] = useState({ path: location.pathname, search: location.search });
  useEffect(() => {
    const h = () => setLoc({ path: location.pathname, search: location.search });
    window.addEventListener('popstate', h); window.addEventListener('si:navigate', h);
    return () => { window.removeEventListener('popstate', h); window.removeEventListener('si:navigate', h); };
  }, []);
  const query = useMemo(() => Object.fromEntries(new URLSearchParams(loc.search)), [loc.search]);
  return { path: decodeURIComponent(loc.path), search: loc.search, query };
}
export function setQuery(patch, { replace = true } = {}) {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null || v === false) p.delete(k); else p.set(k, v); }
  const s = p.toString();
  navigate(location.pathname + (s ? `?${s}` : ''), { replace });
}

// ───────── 전역 데이터 저장소 ─────────
const sameJson = (a, b) => a === b || (Array.isArray(a) === Array.isArray(b) && JSON.stringify(a) === JSON.stringify(b));
const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);


export function StoreProvider({ children, onUnauthorized, uid }) {
  const [boot, setBoot] = useState(null);
  const [recMap, setRecMap] = useState(new Map());
  const [links, setLinks] = useState([]);
  const [files, setFiles] = useState([]);
  const [collect, setCollect] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [form, setForm] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [unread, setUnread] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [scopeOverride, setScopeOverride] = useState(() => localStorage.getItem('si:scope') || '');

  const toast = useCallback((msg, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3200);
  }, []);

  const stampRef = useRef(null);
  const lastSyncAt = useRef(0); // 마지막으로 서버와 맞춘 시각(전체 로딩·증분 동기화)
  // 9단계 2차: 공개 수집자료(수집함)는 이미 가진 것(메모리 → 없으면 이 기기 보관본)을 알려 바뀐 것만 받는다. bootCache.js 참고
  const mapRef = useRef({ map: null, stamp: null });
  const saveTimer = useRef(null); const lastSave = useRef(0); const cacheOn = useRef(false);
  const scheduleSave = useCallback((delay = 8000) => {
    if (!cacheOn.current || saveTimer.current) return;
    const wait = Math.max(delay, 60000 - (Date.now() - lastSave.current));
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      const { map, stamp } = mapRef.current;
      if (!cacheOn.current || !map || !stamp) return;
      lastSave.current = Date.now();
      writeBootCache(uid, stamp, map);
    }, wait);
  }, [uid]);
  const load = useCallback(async () => {
    try {
      let have = null;
      const cur = mapRef.current;
      if (cur.map && cur.stamp) have = { epoch: cur.stamp.epoch, rev: cur.stamp.rev, records: [...cur.map.values()].filter((r) => CACHE_TYPES.includes(r.type)) };
      else if (uid) have = await readBootCache(uid);
      const q = have ? `?cacheType=inbox&cacheSince=${have.rev}&cacheEpoch=${encodeURIComponent(have.epoch)}` : '';
      const b = await api.get(`/api/bootstrap${q}`);
      const m = b.cached && have ? mergeBoot(have, b.records) : new Map(b.records.filter((r) => !r.deletedAt).map((r) => [r.id, r]));
      setBoot(b);
      setRecMap(m);
      setLinks(b.links); setFiles(b.files); setCollect(b.collect);
      stampRef.current = b.stamp; lastSyncAt.current = Date.now();
      mapRef.current = { map: m, stamp: b.stamp };
      cacheOn.current = !!uid && b.settings?.bootCache !== false && b.user?.role !== 'site';
      if (!cacheOn.current) clearBootCache();
      else if (!b.cached || b.records.some((r) => CACHE_TYPES.includes(r.type))) scheduleSave(3000);
      setLoadError('');
    } catch (e) { setLoadError(e.message); }
  }, [uid, scheduleSave]);

  const loadNotifications = useCallback(async () => {
    try { const n = await api.get('/api/notifications'); setUnread(n.unread); return n; } catch { return null; }
  }, []);

  // 증분 동기화: 마지막으로 받은 변경 번호(rev) 이후의 변경만 받는다. (다른 사용자·기기의 변경 포함)
  const syncing = useRef(null);
  const sync = useCallback(async () => {
    if (syncing.current) return syncing.current;
    syncing.current = (async () => {
      const st = stampRef.current;
      const r = await api.get(`/api/records/sync${st ? `?since=${st.rev}&epoch=${encodeURIComponent(st.epoch)}` : ''}`);
      // 9단계: 바뀐 것이 없으면 이전 값을 그대로 둔다. 새 객체를 만들면 30초마다 모든 화면 계산이 다시 돌아 화면이 잠깐 멈춘다.
      if (r.full || r.records.length) setRecMap((prev) => {
        const m = r.full ? new Map() : new Map(prev);
        for (const rec of r.records) { if (rec.deletedAt) m.delete(rec.id); else m.set(rec.id, rec); }
        mapRef.current = { map: m, stamp: r.stamp };
        return m;
      });
      if (r.full || r.records.some((x) => CACHE_TYPES.includes(x.type))) scheduleSave();
      setLinks((p) => sameJson(p, r.links) ? p : r.links); setFiles((p) => sameJson(p, r.files) ? p : r.files); setCollect((p) => sameJson(p, r.collect) ? p : r.collect);
      if (r.unread !== null && r.unread !== undefined) setUnread(r.unread);
      const prev = stampRef.current; stampRef.current = r.stamp; lastSyncAt.current = Date.now();
      if (prev && (prev.settingsRev !== r.stamp.settingsRev || prev.usersRev !== r.stamp.usersRev)) load();
      else if (prev && prev.reportsRev !== r.stamp.reportsRev) { try { const x = await api.get('/api/reports'); setBoot((b) => b && { ...b, reports: x.reports }); } catch { /* ignore */ } }
    })().finally(() => { syncing.current = null; });
    return syncing.current;
  }, [scheduleSave]); // eslint-disable-line react-hooks/exhaustive-deps
  // 5.5-B 상세 화면을 열 때: 다른 사용자가 방금 만들거나 바꾼 자료를 30초 주기 동기화까지 기다리지 않고 맞춘다.
  // 직전 동기화가 maxAgeMs 이내면 생략(조회 비용 절감). 첫 로딩 전에는 하지 않는다.
  const freshen = useCallback((maxAgeMs = 5000) => {
    if (!stampRef.current || Date.now() - lastSyncAt.current < maxAgeMs) return syncing.current || Promise.resolve();
    return sync();
  }, [sync]);

  useEffect(() => { load(); loadNotifications(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  // 주기적 동기화 (화면이 보일 때 30초 간격, 탭으로 돌아오면 즉시 — 단 직전 동기화 5초 이내면 생략)
  // 비활성 탭은 동기화하지 않는다(Firestore 읽기 비용 절감). 자기 변경은 저장 직후 바로 동기화된다.
  const lastTick = useRef(0);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== 'visible' || !stampRef.current || Date.now() - lastTick.current < 5000) return;
      lastTick.current = Date.now();
      sync().catch(() => {});
    };
    const t = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); window.removeEventListener('focus', tick); };
  }, [sync]);

  useEffect(() => {
    const h = () => onUnauthorized?.();
    window.addEventListener('si:unauthorized', h);
    return () => window.removeEventListener('si:unauthorized', h);
  }, [onUnauthorized]);

  const value = useMemo(() => {
    if (!boot) return { boot: null, loadError, reload: load };
    const records = [...recMap.values()];
    const byType = {};
    for (const r of records) (byType[r.type] ||= []).push(r);
    const linkMap = new Map();
    for (const [a, b] of links) {
      if (!linkMap.has(a)) linkMap.set(a, new Set()); if (!linkMap.has(b)) linkMap.set(b, new Set());
      linkMap.get(a).add(b); linkMap.get(b).add(a);
    }
    const filesBy = new Map();
    for (const f of files) { if (!filesBy.has(f.record_id)) filesBy.set(f.record_id, []); filesBy.get(f.record_id).push(f); }
    const userMap = new Map(boot.users.map((u) => [u.id, u]));
    const settings = boot.settings;
    // 집계 범위: 실제 데이터 등록이 시작되면 예시(DEMO) 데이터는 자동으로 제외
    // 8-R 서버 종합상황실(shared/command8.js)과 같은 판정을 쓴다
    const scopeSetting = scopeOverride || settings.statsScope || 'auto';
    const { scope, hasReal, inScope } = resolveStatsScope(records, scopeSetting);
    const user = boot.user;
    return {
      boot, user, settings, records, byType, files, collect, unread, scope, scopeSetting, hasReal, toasts,
      canEdit: user.role === 'admin' || user.role === 'user', isAdmin: user.role === 'admin', isSiteUser: user.role === 'site',
      // 5.5-B 이 계정이 쓸 수 있는 화면인지(메뉴 규칙과 같은 기준) — 화면 안 바로가기 링크·버튼을 권한에 맞게 숨길 때 사용
      canGo: (path) => menuVisible(path, user.role),
      users: boot.users, userName: (id) => userMap.get(id)?.name || '',
      get: (id) => recMap.get(Number(id)),
      list: (type) => byType[type] || [],
      scoped: (type) => (byType[type] || []).filter(inScope),
      inScope,
      linkedIds: (id) => [...(linkMap.get(Number(id)) || [])],
      linked: (id, type) => [...(linkMap.get(Number(id)) || [])].map((x) => recMap.get(x)).filter((r) => r && (!type || r.type === type)),
      filesOf: (id) => filesBy.get(Number(id)) || [],
      taxonomy: settings.taxonomy,
      sites: byType.site || [],
      reload: load, sync, freshen, toast, loadNotifications,
      setScopeOverride: (v) => { localStorage.setItem('si:scope', v); setScopeOverride(v); },
      openForm: (opts) => setForm(opts),
      closeForm: () => setForm(null),
      form,
      confirm: (message, opts = {}) => new Promise((resolve) => setConfirmState({ message, ...opts, resolve })),
      confirmState, setConfirmState,
      patchRecord: (rec) => setRecMap((m) => new Map(m).set(rec.id, rec)),
      setBoot,
    };
  }, [boot, recMap, links, files, collect, unread, toasts, form, confirmState, scopeOverride, load, sync, freshen, toast, loadNotifications, loadError]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
