// 5.5-O 회원 피드 순수 함수 시험: 거르기, 새 자료, 추천 키워드, AI 남은 횟수
import test from 'node:test';
import assert from 'node:assert/strict';
import { filterFeed, isNewItem, suggestKeywords } from '../shared/personal.js';
import { memberAiCheck } from '../shared/member.js';

const a = (pid, o) => ({ pid, title: pid, agency: '기관', category: '', tags: [], industries: [], summary: '', date: '2026-01-01', priority: '일반', ...o });

test('5.5-O 피드 거르기: 검색어·업종·기간·중요도·분류', () => {
  const items = [a('1', { title: '발파 안전', industries: ['석산'], priority: '긴급' }), a('2', { title: '믹서트럭', industries: ['레미콘'], date: '2026-03-01' })];
  const ids = (q) => filterFeed(items, q).map((x) => x.pid);
  assert.deepEqual(ids({ q: '발파' }), ['1']); assert.deepEqual(ids({ industry: '레미콘' }), ['2']);
  assert.deepEqual(ids({ from: '2026-02-01' }), ['2']); assert.deepEqual(ids({ to: '2026-02-01' }), ['1']);
  assert.deepEqual(ids({ tab: '중요정보' }), ['1']); assert.deepEqual(ids({ tab: '맞춤정보' }), ['1', '2']);
});

test('5.5-O 새 자료는 최근 1일, 추천 키워드는 수집 태그에서만', () => {
  assert.equal(isNewItem(a('1', { collectedAt: '2026-05-09' }), '2026-05-10'), true);
  assert.equal(isNewItem(a('1', { collectedAt: '2026-05-08' }), '2026-05-10'), false);
  const feed = [a('1', { industries: ['석산'], tags: ['발파', '비산먼지', '발파'] }), a('2', { industries: ['석산'], tags: ['발파', '낙석'] }), a('3', { industries: ['레미콘'], tags: ['낙석'] }), a('4', { industries: ['석산'], tags: ['비산먼지'] })];
  assert.deepEqual(suggestKeywords(feed, { industries: ['석산'] }), [{ word: '발파', count: 2 }, { word: '비산먼지', count: 2 }]);
  assert.deepEqual(suggestKeywords(feed, { industries: ['석산'], keywords: ['발파'] }).map((x) => x.word), ['비산먼지']);
  assert.deepEqual(suggestKeywords([], {}), []);
});

test('5.5-O AI 남은 횟수', () => {
  const r = memberAiCheck({ enabled: true, plusOnly: false, perDay: 3, perMonth: 30 }, { ai: { day: 'd', dayCount: 1, month: 'm', monthCount: 5 } }, { day: 'd', month: 'm' });
  assert.equal(r.leftDay, 2); assert.equal(r.leftMonth, 25);
});
