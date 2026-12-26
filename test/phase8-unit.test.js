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
