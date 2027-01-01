// 8단계 공통 집계기준(shared/command8.js) 단위 시험 — 에뮬레이터 불필요
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStatsScope, basisList, siteBoard, parseSites, weekdayOf, ccOverview } from '../shared/command8.js';

const rec = (id, type, data = {}, extra = {}) => ({ id, type, code: `${type}-${id}`, data, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z', deletedAt: null, demo: false, ...extra });

test('8-R 예시 자료 범위: 기존 화면 규칙과 같다', () => {
  const demoOnly = [rec(1, 'info', {}, { demo: true })];
  assert.equal(resolveStatsScope(demoOnly).scope, 'all', '실제 자료 전에는 예시 포함');
  const mixed = [...demoOnly, rec(2, 'task', { title: 't' })];
  const s = resolveStatsScope(mixed); assert.equal(s.scope, 'real'); assert.equal(s.inScope(demoOnly[0]), false);
  assert.equal(resolveStatsScope([rec(3, 'checklist', { isTemplate: true }), ...demoOnly]).scope, 'all', '점검표 서식은 실제 자료로 보지 않음');
  assert.equal(resolveStatsScope([rec(4, 'task', {}, { deletedAt: '2026-12-21' }), ...demoOnly]).scope, 'all', '삭제 자료는 실제 자료로 보지 않음');
  assert.equal(resolveStatsScope(mixed, 'demo').inScope(demoOnly[0]), true);
  assert.equal(resolveStatsScope(mixed, 'weird').scope, 'real');
});

test('8-R 사업장 필터·삭제 제외·제외 건수', () => {
  const rows = [rec(10, 'site', { name: '가' }), rec(11, 'site', { name: '나' }), rec(20, 'task', { title: 'a', site: 10 }), rec(21, 'task', { title: 'b', site: 11 }), rec(22, 'task', { title: 'c', site: 10 }, { deletedAt: '2026-12-22' }), rec(30, 'law_change', { title: 'l' })];
  const b = basisList(rows, { siteIds: [10] });
  assert.deepEqual(b.list('task').map((r) => r.id), [20]); assert.deepEqual(b.list('site').map((r) => r.id), [10]); assert.equal(b.list('law_change').length, 1, '공개 정보는 사업장과 무관');
  assert.deepEqual(b.excluded, { deleted: 1, scope: 0, otherSite: 2 });
  assert.deepEqual(parseSites('3,a,3,-1,0,7'), [3, 7]); assert.deepEqual(parseSites(undefined), []);
  assert.equal(weekdayOf('2026-12-26'), '토');
});

test('8-D 사업장별 미처리: 업무 없는 사업장은 안전으로 표시하지 않음·분모 0은 대상 없음', () => {
  const rows = [rec(10, 'site', { name: '나 사업장' }), rec(11, 'site', { name: '가 사업장' }), rec(20, 'task', { title: 'a', site: 10, flow: '조치 요청', dueAt: '2026-12-01', parentTask: 5 }), rec(21, 'task', { title: 'b', site: 10, flow: '해당 없음 승인', parentTask: 5 })];
  const b = basisList(rows);
  const s = siteBoard(b.list, { today: '2026-12-26' });
  assert.deepEqual(s.map((x) => x.name), ['가 사업장', '나 사업장'], '사업장명 순(순위 아님)');
  assert.equal(s[0].status, '등록된 업무 없음(안전 여부와 무관)'); assert.equal(s[0].rate, null); assert.equal(s[0].rateText, '대상 없음');
  assert.equal(s[1].open, 1); assert.equal(s[1].overdue, 1); assert.equal(s[1].rateText, '0% (0/1)', '해당 없음 승인은 분모에서 뺌');
  const ov = ccOverview(b, { today: '2026-12-26', period: '7d' });
  const rate = ov.top.find((c) => c.key === 'siteRate'); assert.equal(rate.text, '0% (0/1)'); assert.equal(rate.denominator, 1);
  assert.equal(ccOverview(basisList([]), { today: '2026-12-26' }).top.find((c) => c.key === 'siteRate').value, null);
});

// ───────── 2차 ─────────
import { goalRange, evaluateGoal, overallScore, metricValue, validateGoal, goalDiff, METRICS } from '../shared/kpi8.js';
import { orderBrief, shapeBrief, groupSites, sumInspect, regionOf } from '../shared/command8.js';

test('8-E 기간·평가: 분모 0·자료 없음·관찰 지표는 달성/미달로 판단하지 않음', () => {
  assert.deepEqual([goalRange(2026, 'q2').from, goalRange(2026, 'q2').to], ['2026-04-01', '2026-06-30']);
  assert.equal(goalRange(2028, 'm02').to, '2028-02-29', '윤년');
  assert.equal(goalRange(2026, 'ytd', '2026-12-26').to, '2026-12-26');
  assert.equal(goalRange(2027, 'q1', '2026-12-26').notStarted, true);
  assert.ok(goalRange(1999, 'ytd').error && goalRange(2026, 'q5').error);
  const r = goalRange(2026, 'ytd', '2026-12-26');
  assert.equal(evaluateGoal({ direction: 'up', target: 80 }, { value: null, text: '대상 없음(분모 0)' }, r).status, '평가 불가');
  assert.equal(evaluateGoal({ direction: 'observe' }, { value: 5 }, r).status, '관찰 지표');
  assert.equal(evaluateGoal({ direction: 'down', target: 0 }, { value: 0 }, r).status, '달성');
  assert.equal(evaluateGoal({ direction: 'range', target: 10, targetMax: 20 }, { value: 21 }, r).status, '미달');
  assert.equal(evaluateGoal({ direction: 'exact', target: 4 }, { value: 4 }, r).status, '달성');
  assert.equal(evaluateGoal({ direction: 'up', target: 1 }, { value: 9 }, goalRange(2027, 'q1', '2026-12-26')).status, '기간 시작 전');
  const ov = overallScore([{ goal: { weight: 30 }, eval: { achieved: true } }, { goal: { weight: 70 }, eval: { achieved: false } }, { goal: { weight: 50 }, eval: { achieved: null } }]);
  assert.equal(ov.text, '30% (달성 가중치 30/100)'); assert.equal(ov.skipped, 1);
  assert.equal(overallScore([{ goal: { weight: 0 }, eval: { achieved: true } }]).value, null, '가중치 없으면 종합값 없음');
  // 원천 자료가 없으면 0건 실적이 아니라 '자료 없음'
  const empty = basisList([]);
  for (const k of ['raDone', 'nearmissCount', 'overdueTasks']) assert.equal(metricValue(k, empty.list, r).value, null, k);
  assert.equal(metricValue('inspections', empty.list, r, { ins: { any: false } }).value, null);
  assert.equal(metricValue('taskDoneRate', empty.list, r).text, '대상 없음(분모 0)');
  assert.ok(METRICS.every((m) => m.formula && m.num && m.den && m.source && m.cycle));
  assert.equal(METRICS.find((m) => m.k === 'nearmissCount').dir, 'observe', '아차사고 건수는 관찰 지표 기본');
  assert.equal(validateGoal({ year: 2026, metric: 'taskDoneRate', target: 101 }).error, '비율 목표는 0~100 사이로 입력해 주세요.');
  const v = validateGoal({ year: 2026, metric: 'raDone', target: '3', weight: '10' }).goal;
  assert.equal(v.target, 3); assert.equal(v.direction, 'up'); assert.deepEqual(goalDiff(v, { ...v, target: 4 }), { target: [3, 4] });
});

test('8-C 브리핑 순서 고정·분량·상태 숨김, 8-D 묶음 분자·분모 합', () => {
  const it = (id) => ({ id, code: `C${id}`, title: `t${id}`, summary: 'x'.repeat(300) });
  const first = orderBrief([it(1), it(2), it(3)], { day: '2026-12-25', ids: [1, 2] }, '2026-12-26');
  assert.equal(first.save, true); assert.deepEqual(first.items.map((x) => x.isNew), [false, false, true]);
  const again = orderBrief([it(4), it(3), it(1), it(2)], first.snap, '2026-12-26');
  assert.equal(again.save, false); assert.deepEqual(again.items.map((x) => x.id), [1, 2, 3, 4]); assert.equal(again.items[3].addedToday, true);
  const sh = shapeBrief(again.items, { 2: { s: '관심없음' }, 3: { s: '보류' } }, { len: '1' });
  assert.deepEqual(sh.items.map((x) => x.id), [1, 3, 4]); assert.equal(sh.hiddenDone, 1); assert.equal(sh.items[1].state, '보류'); assert.equal(sh.items[0].summary, undefined);
  assert.equal(shapeBrief(again.items, {}, { len: '3' }).items[0].summary.length, 120);
  const g = groupSites([{ industry: '레미콘', region: '경기도', tasks: 2, open: 1, overdue: 1, supplement: 0, submitted: 0, done: 1, denom: 2 }, { industry: '레미콘', region: '강원도', tasks: 0, open: 0, overdue: 0, supplement: 0, submitted: 0, done: 0, denom: 0 }, { industry: '레미콘', region: '경기도', tasks: 2, open: 0, overdue: 0, supplement: 0, submitted: 0, done: 2, denom: 2 }], 'industry');
  assert.equal(g[0].rateText, '75% (3/4)', '평균의 평균이 아니라 합'); assert.equal(g[0].noTask, 1);
  assert.equal(sumInspect([{ inspections: 2, doneRate: { num: 1, den: 2 } }, { inspections: 1, doneRate: { num: 0, den: 0 } }]).doneRate.text, '50% (1/2)');
  assert.equal(sumInspect([]).doneRate.value, null);
  assert.equal(regionOf({ data: { address: '  ' } }), '소재지 미등록');
});
