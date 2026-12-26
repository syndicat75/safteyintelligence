// 8단계 안전보건 종합상황실 API(8-B·8-D·8-R·8-S 기반).
// - 권한: 사용자가 볼 수 있는 자료만(canSee) 집계한다. 사업장 계정은 자기 사업장만 고를 수 있고, 다른 사업장을 요청하면 404.
// - 집계: shared/command8.js의 공통 기준(삭제 제외·예시 자료 범위·사업장 필터·공통 업무 중복 제외·분모 0 처리).
// - 비용: 자료 변경(rev)·설정·권한 변경이 없으면 같은 요청은 메모리 캐시 결과를 다시 쓴다. Firestore 추가 읽기·AI 호출 없음.
import { allRecords, getSettings, stateStamp } from './store.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { kstToday } from '../shared/schema.js';
import { basisList, ccOverview, siteBoard, parseSites } from '../shared/command8.js';

const err = (status, message) => Object.assign(new Error(message), { status });
const CACHE = new Map(); const CACHE_MAX = 200;
let hits = 0; let misses = 0;
export const cc8CacheStats = () => ({ size: CACHE.size, hits, misses });

// 조회 범위: 사업장 계정은 허용된 사업장 안에서만, 그 밖의 사내 계정은 등록된 사업장 중에서 고른다.
export function resolveSites(user, raw) {
  const asked = parseSites(raw);
  const all = new Set(allRecords({ type: 'site' }).map((s) => s.id));
  if (isSiteUser(user)) {
    const mine = scopeOf(user);
    if (asked.some((id) => !mine.has(id))) throw err(404, '사업장을 찾을 수 없습니다.');
    return { ids: asked.length ? asked : [...mine], forced: !asked.length, all: false };
  }
  if (asked.some((id) => !all.has(id))) throw err(404, '사업장을 찾을 수 없습니다.');
  return { ids: asked, forced: false, all: !asked.length };
}

function visibleBase(user, siteIds) {
  const recs = allRecords().filter((r) => canSee(user, r));
  return basisList(recs, { siteIds, statsScope: getSettings().statsScope || 'auto' });
}

function cached(key, fn) {
  if (CACHE.has(key)) { hits++; const v = CACHE.get(key); CACHE.delete(key); CACHE.set(key, v); return { ...v, cache: true }; }
  misses++; const v = fn(); CACHE.set(key, v); if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  return { ...v, cache: false };
}

const PERIODS = new Set(['today', '7d', '30d', 'month', 'lastMonth', 'custom']);
export function registerCommand8Routes(app, { wrap }) {
  app.get('/api/cc8/overview', wrap(async (req, res) => {
    const period = PERIODS.has(req.query.period) ? req.query.period : '7d';
    const sel = resolveSites(req.user, req.query.sites);
    const today = kstToday(); const st = stateStamp();
    const key = [req.user.uid, req.user.role, sel.ids.join(','), period, req.query.from || '', req.query.to || '', today, st.epoch, st.rev, st.settingsRev, st.usersRev].join('|');
    const out = cached(key, () => {
      const base = visibleBase(req.user, sel.ids);
      const siteNames = new Map(allRecords({ type: 'site' }).filter((s) => canSee(req.user, s)).map((s) => [s.id, s.data.name || s.code]));
      const ov = ccOverview(base, { today, period, from: req.query.from, to: req.query.to, sites: sel.ids });
      return { ...ov, asOf: new Date().toISOString(), selection: { all: sel.all, forced: sel.forced, sites: sel.ids.map((id) => ({ id, name: siteNames.get(id) || '' })), text: sel.all ? '전체 사업장(볼 수 있는 자료 전체)' : `${sel.ids.length}개 사업장${sel.forced ? '(내 사업장)' : ''}` },
        role: req.user.role, siteOptions: [...siteNames].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'ko')) };
    });
    res.json(out);
  }));
  // 사업장별 미처리(종합현황의 sites와 같은 함수) — 사업장 카드·비교표용
  app.get('/api/cc8/sites', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const base = visibleBase(req.user, sel.ids);
    res.json({ today: kstToday(), sites: siteBoard(base.list, { today: kstToday(), sites: sel.ids }), scope: base.scope, scopeText: base.scopeText });
  }));
}
