// 8단계 안전보건 종합상황실 API(8-B·8-D·8-R·8-S 기반).
// - 권한: 사용자가 볼 수 있는 자료만(canSee) 집계한다. 사업장 계정은 자기 사업장만 고를 수 있고, 다른 사업장을 요청하면 404.
// - 집계: shared/command8.js의 공통 기준(삭제 제외·예시 자료 범위·사업장 필터·공통 업무 중복 제외·분모 0 처리).
// - 비용: 자료 변경(rev)·설정·권한 변경이 없으면 같은 요청은 메모리 캐시 결과를 다시 쓴다. Firestore 추가 읽기·AI 호출 없음.
import { allRecords, getRecord, getSettings, stateStamp, now } from './store.js';
import { fdb } from './firebase.js';
import { inspectSummary, priorityData } from './improve4.js';
import { userName } from './improve3.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { kstToday } from '../shared/schema.js';
import { basisList, ccOverview, siteBoard, parseSites, groupSites, siteDetail, sumInspect, trends, briefItems, orderBrief, shapeBrief, BRIEF_STATES, BRIEF_LENGTHS, SITE_DETAIL_TYPES } from '../shared/command8.js';
import { periodRange, KPIS, kpiItems, kpiValue, briefing, todayWork, industryTrend, lawSchedule, sitePerformance, dashView } from '../shared/dashboard.js';
import { METRICS, DIRECTIONS, GOAL_PERIODS, goalRange, metricValue, evaluateGoal, overallScore, validateGoal, goalDiff } from '../shared/kpi8.js';

const err = (status, message) => Object.assign(new Error(message), { status });
const CACHE = new Map(); const CACHE_MAX = 200;
let hits = 0; let misses = 0;
export const cc8CacheStats = () => ({ size: CACHE.size, hits, misses, calc: { size: CALC.size, hits: calcHits, misses: calcMisses } });

// 8단계 6차(8-R) 계산 캐시: 같은 사용자·권한·범위·자료 판이면 무거운 계산(인사이트·질문·내 화면)을 다시 하지 않는다.
// records 밖 컬렉션(현장점검·교육계획·연간 계획 등) 쓰기는 자료 판(rev)을 올리지 않으므로
// (1) 이 서버 인스턴스의 성공한 쓰기 요청마다 올라가는 쓰기 순번(writeSeq)을 키에 넣고
// (2) 다른 인스턴스에서 바뀐 자료는 최대 CALC_TTL(60초) 안에 반영되도록 유효시간을 둔다.
const CALC = new Map(); const CALC_MAX = 300; export const CALC_TTL = 60000;
let calcHits = 0; let calcMisses = 0; let writeSeq = 0;
export const bumpWriteSeq = () => { writeSeq++; };
export const calcStamp = (u) => { const st = stateStamp(); return [u.uid, u.role, isSiteUser(u) ? [...scopeOf(u)].sort().join('.') : '', kstToday(), st.epoch, st.rev, st.settingsRev, st.usersRev, writeSeq].join('|'); };
export async function calcCached(name, u, extra, fn) {
  if (process.env.CC8_NOCACHE === '1') { calcMisses++; return fn(); } // 성능 비교(캐시 전) 측정용
  const key = `${name}|${calcStamp(u)}|${extra}`;
  const hit = CALC.get(key);
  if (hit && Date.now() - hit.at < CALC_TTL) { calcHits++; return hit.p; }
  calcMisses++;
  const p = Promise.resolve().then(fn);
  const ent = { at: Date.now(), p };
  CALC.set(key, ent); if (CALC.size > CALC_MAX) CALC.delete(CALC.keys().next().value);
  // 유효시간은 계산이 끝난 때부터 센다(대량 자료에서 60초 넘게 걸린 계산이 끝나자마자 만료되지 않게). 실패한 계산은 버린다
  p.then(() => { ent.at = Date.now(); }, () => { if (CALC.get(key) === ent) CALC.delete(key); });
  return p;
}
// 종합상황실(8단계) 화면들이 함께 쓰는 현장점검 집계·우선순위 자료: 같은 사용자·범위·자료 판이면 재사용(점검·사진 컬렉션 전체 읽기 반복 방지).
// 7.5단계 현장점검 화면은 원래 함수를 그대로 쓴다(캐시 없음).
export const inspectSummaryC = (u, o = {}) => calcCached('inspect', u, `${o.from}|${o.to}|${o.site || ''}`, () => inspectSummary(u, o));
export const priorityDataC = (u, o = {}) => calcCached('prio', u, String(o.site || ''), () => priorityData(u, o));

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

export function visibleBase(user, siteIds) { // 8단계 4차 경영진 보고에서도 사용
  const recs = allRecords().filter((r) => canSee(user, r));
  return basisList(recs, { siteIds, statsScope: getSettings().statsScope || 'auto' });
}

// 8.5단계 2차: 메인 대시보드 서버 집계. 브라우저와 같은 규칙(shared/dashboard.js)을 서버가 볼 수 있는 자료(canSee·집계 범위)로 계산한다.
// 응답의 자료는 번호만({$r: id}) 보내고 화면이 이미 받은 자료로 그린다(응답 크기 최소화·표시 방식 유지).
const isRec = (v) => v && typeof v === 'object' && Number.isInteger(v.id) && typeof v.type === 'string' && v.data && typeof v.data === 'object' && 'createdAt' in v;
export function recRefs(v) {
  if (isRec(v)) return { $r: v.id };
  if (Array.isArray(v)) return v.map(recRefs);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = recRefs(x); return o; }
  return v;
}
export const DASH_INDUSTRIES = ['레미콘', '석산', '아스콘', '공통'];
export function dashTop(list, { today, range, ind }) {
  return recRefs(dashView({
    kpis: Object.keys(KPIS).map((k) => { const items = kpiItems(k, list, { today, range }); return { k, n: items.length, ...kpiValue(k, items) }; }),
    brief: briefing(list, { today }), work: todayWork(list, { today }), sched: lawSchedule(list, { today }), sites: sitePerformance(list, { today }),
    trend: industryTrend(list, ind, { range, today }),
  }));
}

function cached(key, fn) {
  if (CACHE.has(key)) { hits++; const v = CACHE.get(key); CACHE.delete(key); CACHE.set(key, v); return { ...v, cache: true }; }
  misses++; const v = fn(); CACHE.set(key, v); if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  return { ...v, cache: false };
}

const PERIODS = new Set(['today', '7d', '30d', 'month', 'lastMonth', 'custom']);
export function registerCommand8Routes(app, { wrap }) {
  // 8.5단계 2차: 메인 대시보드 상단(핵심 지표·브리핑·오늘 업무·업종 동향·법령 일정·사업장 이행현황) 서버 집계. 읽기 전용, 계산 캐시 사용
  app.get('/api/cc8/dash', wrap(async (req, res) => {
    const today = kstToday(); const period = PERIODS.has(req.query.period) ? req.query.period : '7d';
    const range = periodRange(period, { today, from: req.query.from, to: req.query.to });
    const ind = DASH_INDUSTRIES.includes(req.query.ind) ? req.query.ind : '레미콘';
    const out = await calcCached('dash', req.user, `${period}|${range.from}|${range.to}|${ind}|${today}`, () => {
      const base = visibleBase(req.user, []);
      return { ...dashTop(base.list, { today, range, ind }), scope: base.scope, asOf: new Date().toISOString() };
    });
    res.json({ ...out, today, period, range, ind });
  }));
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
  // 8-D 사업장 카드·비교표: 업무 미처리 + (선택) 기간 안 현장점검·개선 집계 + 업종·지역 묶음. 순위 없음(사업장명 순)
  app.get('/api/cc8/sites', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const today = kstToday(); const period = PERIODS.has(req.query.period) ? req.query.period : '30d';
    const range = periodRange(period, { today, from: req.query.from, to: req.query.to });
    const base = visibleBase(req.user, sel.ids);
    let rows = siteBoard(base.list, { today, sites: sel.ids });
    let inspect = null;
    if (req.query.inspect === '1') {
      const sum = await inspectSummaryC(req.user, { from: range.from, to: range.to }); // 8-R: 점검 컬렉션 전체 읽기를 같은 조건에서 재사용
      const by = new Map(sum.sites.map((x) => [x.key, x]));
      rows = rows.map((r) => ({ ...r, inspect: by.get(`s${r.id}`) || null }));
      inspect = { any: sum.any, notice: sum.notice };
    }
    res.json({ today, range, period, sites: rows, groups: { industry: groupSites(rows, 'industry'), region: groupSites(rows, 'region') }, inspect, scope: base.scope, scopeText: base.scopeText, selection: { all: sel.all, forced: sel.forced } });
  }));
  // 8-D 사업장 상세(한 곳). 사업장 계정은 자기 사업장만(다른 사업장 404)
  app.get('/api/cc8/site/:id', wrap(async (req, res) => {
    const id = Number(req.params.id); const site = getRecord(id);
    if (!site || site.type !== 'site' || site.deletedAt || !canSee(req.user, site)) throw err(404, '사업장을 찾을 수 없습니다.');
    resolveSites(req.user, String(id));
    const today = kstToday(); const period = PERIODS.has(req.query.period) ? req.query.period : '30d';
    const range = periodRange(period, { today, from: req.query.from, to: req.query.to });
    const base = visibleBase(req.user, [id]);
    const det = siteDetail(base.list, id, { today });
    const ins = await inspectSummaryC(req.user, { from: range.from, to: range.to, site: id });
    const d = site.data;
    res.json({ today, range, period, site: { id, code: site.code, name: d.name || site.code, industry: d.industry || '', address: d.address || '', opStatus: d.opStatus || '', siteKind: d.siteKind || '', workers: d.workers ?? null },
      ...det, inspect: { any: ins.any, total: ins.any ? ins.sites.find((x) => x.key === `s${id}`) || ins.total : null, notice: ins.notice }, scopeText: base.scopeText });
  }));

  // 8-B 외부 동향(법령·정책·수집 사례) — 공개 수집정보라 사업장 선택과 무관
  app.get('/api/cc8/trends', wrap(async (req, res) => {
    const period = PERIODS.has(req.query.period) ? req.query.period : '30d';
    const today = kstToday(); const st = stateStamp();
    const key = ['trends', req.user.uid, req.user.role, period, req.query.from || '', req.query.to || '', today, st.epoch, st.rev, st.settingsRev, st.usersRev].join('|');
    res.json(cached(key, () => ({ ...trends(visibleBase(req.user, []), { today, period, from: req.query.from, to: req.query.to }), asOf: new Date().toISOString() })));
  }));

  // 8-B 현장점검 및 개선(7.5 성과분석과 같은 계산). 여러 사업장을 고르면 분자·분모 합으로 다시 계산
  app.get('/api/cc8/inspect', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const today = kstToday(); const period = PERIODS.has(req.query.period) ? req.query.period : '30d';
    const range = periodRange(period, { today, from: req.query.from, to: req.query.to });
    const sum = await inspectSummaryC(req.user, { from: range.from, to: range.to });
    const rows = sel.all ? sum.sites : sum.sites.filter((x) => sel.ids.some((id) => x.key === `s${id}`));
    res.json({ today, range, period, any: sum.any, total: sel.all ? sum.total : sumInspect(rows), sites: rows.sort((a, b) => String(a.label).localeCompare(String(b.label), 'ko')), notice: sum.notice, selection: { all: sel.all, forced: sel.forced } });
  }));

  // 8-C 일일 브리핑: 분량(1분·3분·상세)·항목 상태. 같은 날 같은 범위는 처음 고른 순서를 유지(다시 고르지 않음). AI 호출 없음
  const briefRef = (uid) => fdb().doc(`users/${uid}/cc8/brief`);
  app.get('/api/cc8/brief', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const today = kstToday();
    const items = briefItems(visibleBase(req.user, sel.ids), { today });
    const ref = briefRef(req.user.uid); const doc = (await ref.get()).data() || {};
    const sk = sel.ids.join(',') || 'all';
    const snaps = doc.snaps || {};
    const o = orderBrief(items, snaps[sk], today);
    if (o.save) {
      const keep = Object.fromEntries(Object.entries({ ...snaps, [sk]: o.snap }).sort((a, b) => String(b[1].day).localeCompare(String(a[1].day))).slice(0, 10));
      await ref.set({ snaps: keep }, { merge: true });
    }
    const out = shapeBrief(o.items, doc.states || {}, { len: String(req.query.len || '3'), showDone: req.query.done === '1' });
    res.json({ today, ...out, lengths: BRIEF_LENGTHS, states: BRIEF_STATES, fixedAt: (snaps[sk]?.day === today ? snaps[sk].day : today), note: '중요도·시행일·영향도 규칙으로 고른 자료입니다(AI 생성 문장 아님). 같은 날에는 새로 고쳐도 순서를 다시 정하지 않으며, 오늘 새로 들어온 자료는 끝에 붙습니다.' });
  }));
  app.put('/api/cc8/brief/:id', wrap(async (req, res) => {
    const id = Number(req.params.id); const r = getRecord(id);
    if (!r || r.deletedAt || !canSee(req.user, r) || !['info', 'law_change', 'incident'].includes(r.type)) throw err(404, '자료를 찾을 수 없습니다.');
    const state = String(req.body?.state ?? '');
    if (state && !BRIEF_STATES.includes(state)) throw err(400, '알 수 없는 상태입니다.');
    let task = null;
    if (state === '업무등록') {
      const t = getRecord(Number(req.body?.taskId));
      if (!t || t.type !== 'task' || t.deletedAt || !canSee(req.user, t)) throw err(400, '등록한 업무를 찾을 수 없습니다.');
      task = t.id;
    }
    const ref = briefRef(req.user.uid); const doc = (await ref.get()).data() || {};
    const states = { ...(doc.states || {}) };
    if (state) states[id] = { s: state, at: now(), ...(task ? { task } : {}) }; else delete states[id];
    // 오래된 상태는 500건까지만 보관(최근 것 우선)
    const kept = Object.fromEntries(Object.entries(states).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 500));
    await ref.set({ snaps: doc.snaps || {}, states: kept });
    res.json({ ok: true, id, state, task });
  }));

  // 8-E KPI·목표관리. 실적은 프로그램 계산(공통 집계기준), 목표 변경은 이력으로 남긴다. 삭제는 표시만(복구 가능)
  const GOALS = () => fdb().collection('cc8_goals');
  const goalEditor = (req) => { if (!['admin', 'user'].includes(req.user?.role)) throw err(403, '목표는 관리자·본사 담당자만 등록·수정할 수 있습니다.'); };
  const siteSet = (u) => new Set(allRecords({ type: 'site' }).filter((s) => !s.deletedAt && canSee(u, s)).map((s) => s.id));
  const canSeeGoal = (u, g) => !g.deletedAt && (isSiteUser(u) ? g.site !== null && scopeOf(u).has(Number(g.site)) : true);
  const goalOut = (g) => ({ id: g.id, year: g.year, metric: g.metric, direction: g.direction, target: g.target, targetMax: g.targetMax, unit: g.unit, weight: g.weight, site: g.site, cycle: g.cycle, title: g.title, owner: g.owner, note: g.note,
    createdAt: g.createdAt, createdBy: userName(g.createdBy), updatedAt: g.updatedAt, updatedBy: userName(g.updatedBy), revisions: (g.revisions || []).map((r) => ({ at: r.at, by: userName(r.by), changes: r.changes, reason: r.reason })) });
  app.get('/api/cc8/goal-meta', wrap(async (req, res) => {
    res.json({ metrics: METRICS, directions: DIRECTIONS, periods: GOAL_PERIODS, canEdit: ['admin', 'user'].includes(req.user.role),
      sites: [...siteSet(req.user)].map((id) => ({ id, name: getRecord(id)?.data?.name || '' })).filter((x) => !isSiteUser(req.user) || scopeOf(req.user).has(x.id)) });
  }));
  app.get('/api/cc8/goals', wrap(async (req, res) => {
    const today = kstToday(); const year = Number(req.query.year) || Number(today.slice(0, 4));
    const period = GOAL_PERIODS.some((p) => p.k === req.query.period) ? req.query.period : '';
    const all = (await GOALS().where('year', '==', year).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => canSeeGoal(req.user, g));
    const bases = new Map(); const ins = new Map();
    const baseFor = (site) => { const k = site || 'all'; if (!bases.has(k)) bases.set(k, visibleBase(req.user, site ? [Number(site)] : [])); return bases.get(k); };
    const rows = [];
    for (const g of all.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
      const range = goalRange(g.year, period || g.cycle, today);
      const m = METRICS.find((x) => x.k === g.metric);
      let iv = null;
      if (m?.sourceType === 'inspect') { const k = `${g.site || 'all'}|${range.from}|${range.to}`; if (!ins.has(k)) ins.set(k, await inspectSummaryC(req.user, { from: range.from, to: range.to, site: g.site })); iv = ins.get(k); if (g.site && iv.any) iv = { ...iv, total: iv.sites.find((x) => x.key === `s${g.site}`) || iv.total }; }
      const actual = metricValue(g.metric, baseFor(g.site).list, range, { today, ins: iv });
      rows.push({ goal: goalOut(g), siteName: g.site ? getRecord(Number(g.site))?.data?.name || '' : '전사', range, actual, eval: evaluateGoal(g, actual, range) });
    }
    res.json({ today, year, period, goals: rows, overall: overallScore(rows), canEdit: ['admin', 'user'].includes(req.user.role) });
  }));
  app.post('/api/cc8/goals', wrap(async (req, res) => {
    goalEditor(req);
    const v = validateGoal(req.body, { siteIds: siteSet(req.user) }); if (v.error) throw err(400, v.error);
    const at = now(); const ref = GOALS().doc();
    const g = { ...v.goal, createdAt: at, createdBy: req.user.uid, updatedAt: at, updatedBy: req.user.uid, revisions: [], deletedAt: null };
    await ref.set(g);
    res.json({ goal: goalOut({ id: ref.id, ...g }) });
  }));
  app.put('/api/cc8/goals/:id', wrap(async (req, res) => {
    goalEditor(req);
    const ref = GOALS().doc(String(req.params.id).slice(0, 60)); const snap = await ref.get();
    if (!snap.exists || snap.data().deletedAt) throw err(404, '목표를 찾을 수 없습니다.');
    const before = snap.data();
    const v = validateGoal({ ...before, ...req.body }, { siteIds: siteSet(req.user) }); if (v.error) throw err(400, v.error);
    const changes = goalDiff(before, v.goal);
    if (!Object.keys(changes).length) return res.json({ goal: goalOut({ id: ref.id, ...before }), changed: false });
    const at = now();
    const revisions = [...(before.revisions || []), { at, by: req.user.uid, changes, reason: String(req.body?.reason || '').trim().slice(0, 200) }].slice(-100);
    await ref.update({ ...v.goal, updatedAt: at, updatedBy: req.user.uid, revisions });
    res.json({ goal: goalOut({ id: ref.id, ...before, ...v.goal, updatedAt: at, updatedBy: req.user.uid, revisions }), changed: true });
  }));
  app.delete('/api/cc8/goals/:id', wrap(async (req, res) => {
    goalEditor(req);
    const ref = GOALS().doc(String(req.params.id).slice(0, 60)); const snap = await ref.get();
    if (!snap.exists || snap.data().deletedAt) throw err(404, '목표를 찾을 수 없습니다.');
    const at = now();
    await ref.update({ deletedAt: at, deletedBy: req.user.uid, revisions: [...(snap.data().revisions || []), { at, by: req.user.uid, changes: { deletedAt: [null, at] }, reason: String(req.body?.reason || '').trim().slice(0, 200) }].slice(-100) });
    res.json({ ok: true });
  }));
}
