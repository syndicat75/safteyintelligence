// 8단계 6차(8-R) 집계 점검 규칙 단위 시험(에뮬레이터 불필요): 화면별 값 비교(일치·불일치·자료 없음), 자료 누락·이상 감지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compareRows, diagSummary, dataGaps, DIAG_NOTICE } from '../shared/diag8.js';

const T = '2026-12-26';
const rec = (id, type, data, extra = {}) => ({ id, type, code: `${type.toUpperCase()}-${id}`, data, ...extra });
const lister = (recs) => (type) => recs.filter((r) => r.type === type);

test('8-R 화면별 값 비교: 같으면 일치, 다르면 불일치, 값이 하나뿐이면 비교 불가', () => {
  const rows = compareRows([
    { key: 'a', label: 'A', values: [{ screen: 'x', value: 3 }, { screen: 'y', value: 3 }, { screen: 'z', value: null }] },
    { key: 'b', label: 'B', values: [{ screen: 'x', value: 3 }, { screen: 'y', value: 4 }] },
    { key: 'c', label: 'C', values: [{ screen: 'x', value: null }, { screen: 'y', value: 5 }] },
    { key: 'd', label: 'D', values: [{ screen: 'x', value: '1/2' }, { screen: 'y', value: '1/2' }] },
    { key: 'e', label: 'E', values: [{ screen: 'x', value: 0 }, { screen: 'y', value: 0 }] },
  ]);
  assert.deepEqual(rows.map((r) => r.ok), [true, false, null, true, true]);
  assert.deepEqual(rows.map((r) => r.status), ['일치', '불일치', '비교 불가(자료 없음)', '일치', '일치']);
  assert.equal(rows[0].compared, 2, '자료 없음(null)은 비교에서 뺀다');
  assert.equal(rows[4].ok, true, '0은 값으로 비교한다(자료 없음과 구분)');
  assert.deepEqual(diagSummary(rows), { total: 5, ok: 3, bad: 1, na: 1 });
  assert.match(DIAG_NOTICE, /자동으로 고치지 않습니다/);
});

test('8-R 자료 누락·이상 감지: 기한·사업장·미래 날짜·시행일·발생일·중복(종료 업무·템플릿 제외)', () => {
  const recs = [
    rec(1, 'site', { name: '가' }),
    rec(10, 'task', { title: '기한 없는 업무', status: '진행 중' }),
    rec(11, 'task', { title: '기한 없지만 완료', status: '완료' }),
    rec(12, 'task', { title: '형식 틀린 기한', dueAt: '2026/12/01', status: '진행 중' }),
    rec(13, 'task', { title: '없는 사업장 업무', site: 99, dueAt: T, status: '진행 중' }),
    rec(14, 'task', { title: '[가] 같은 보수 작업', site: 1, dueAt: '2026-12-30', status: '미착수' }),
    rec(15, 'task', { title: '같은 보수 작업!', site: 1, dueAt: '2026-12-30', status: '진행 중' }),
    rec(16, 'task', { title: '같은 보수 작업', site: 1, dueAt: '2026-12-30', status: '완료' }),
    rec(17, 'task', { title: '이행 절차 종료', flow: '최종 완료', status: '진행 중' }),
    rec(20, 'ra', { title: '사업장 없는 평가', evalDate: '2026-12-01' }),
    rec(21, 'ra', { title: '미래 평가', site: 1, evalDate: '2027-01-05' }),
    rec(22, 'checklist', { title: '템플릿 (템플릿)', isTemplate: true }),
    rec(23, 'nearmiss', { title: '미래 아차', site: 1, occurredAt: '2026-12-27' }),
    rec(24, 'nearmiss', { title: '오늘 아차', site: 1, occurredAt: T }),
    rec(30, 'law_change', { title: '시행일 없음' }),
    rec(31, 'law_change', { title: '여러 시행일', effectiveDates: ['2027-01-01'] }),
    rec(40, 'incident', { title: '발생일 없음' }),
    rec(41, 'incident', { title: '발생월만', occurredMonth: '2026-11' }),
  ];
  const g = Object.fromEntries(dataGaps(lister(recs), { today: T }).map((x) => [x.key, x]));
  assert.deepEqual(g.taskNoDue.items.map((x) => x.id), [10], '종료(완료·이행 절차 종료) 업무는 빼고 미종료만');
  assert.deepEqual(g.taskBadDue.items.map((x) => x.id), [12]);
  assert.deepEqual(g.siteMissing.items.map((x) => x.id), [20], '체크리스트 템플릿은 사업장 자료가 아님');
  assert.deepEqual(g.siteUnknown.items.map((x) => x.id), [13]);
  assert.deepEqual(g.futureDate.items.map((x) => x.id).sort(), [21, 23], '오늘은 미래가 아님');
  assert.deepEqual(g.lawNoDate.items.map((x) => x.id), [30], '여러 시행일 중 하나라도 있으면 제외');
  assert.deepEqual(g.incidentNoDate.items.map((x) => x.id), [40], '발생월만 있어도 동향 집계 가능');
  assert.deepEqual(g.dupTask.items.map((x) => x.id).sort(), [14, 15], '제목 기호·[괄호] 무시, 완료 업무 제외');
  for (const x of Object.values(g)) assert.ok(x.why && x.label && Number.isInteger(x.count));
  // 목록은 최대 max건, 건수는 전체
  const many = [rec(1, 'site', {}), ...Array.from({ length: 30 }, (_, i) => rec(100 + i, 'task', { title: `기한 없음 ${i}`, status: '미착수' }))];
  const m = dataGaps(lister(many), { today: T, max: 20 }).find((x) => x.key === 'taskNoDue');
  assert.equal(m.count, 30); assert.equal(m.items.length, 20);
});
