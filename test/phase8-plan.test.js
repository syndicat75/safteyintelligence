// 8단계 4차 규칙 시험(에뮬레이터 불필요): 8-K 회차·검증·보기·계획 대비 실적·다음 연도 초안, 8-L 진행상태 10종·필터·초안, 8-M 전년 동기·보고 종류·출력 형식.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_CATEGORIES, validatePlan, occurrences, occState, planRows, yearGrid, planSummary, planCompare, nextYearDrafts, shiftYear, cycleOk, addMonths, viewRange,
  ORDER_STATES, orderState, orderRow, orderSummary, filterOrderRows, submissions, DRAFT_KINDS, orderDraft,
} from '../shared/plan8.js';
import { REPORT_KINDS, MONTHLY_ITEMS, OUTPUT_FORMATS, FORMAT_OUTPUTS, PPT_RATIOS, yoyRange, defaultPeriod } from '../shared/execreport.js';

const base = { year: 2026, title: '[시험] 월간 교육', category: '안전보건교육', cycle: '매월', startDate: '2026-01-31', dueDate: '2026-02-05' };

test('8-K 계획 검증·회차 생성(말일 보정·평일·반복 종료)', () => {
  assert.equal(PLAN_CATEGORIES.length, 14);
  assert.match(validatePlan({ ...base, title: '' }).error, /업무명/);
  assert.match(validatePlan({ ...base, category: '없음' }).error, /업무구분/);
  assert.match(validatePlan({ ...base, startDate: '2025-12-31' }).error, /연도/);
  assert.match(validatePlan({ ...base, dueDate: '2026-01-01' }).error, /빠릅니다/);
  assert.match(validatePlan({ ...base, dueDate: '2026-03-15' }).error, /31일/, '매월 업무 한 회차는 31일 이내');
  assert.match(validatePlan({ ...base, startDate: '2026-02-30' }).error, /YYYY-MM-DD/, '없는 날짜');
  assert.ok(validatePlan({ ...base, cycle: '수시', startDate: '', dueDate: '' }).item, '수시 업무는 날짜 없이');
  assert.match(validatePlan({ ...base, site: 9 }, { siteIds: new Set([1]) }).error, /사업장/);
  const v = validatePlan({ ...base, special: true }); assert.equal(v.item.special, false, '특별업무는 1회만');
  const o = occurrences(v.item);
  assert.equal(o.length, 12); assert.equal(o[1].key, '2026-02-28'); assert.equal(o[2].key, '2026-03-31', '말일 보정이 누적되지 않음'); assert.equal(o[1].due, '2026-03-05');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  const d = occurrences({ ...base, cycle: '매일(평일)', startDate: '2026-12-24', dueDate: '2026-12-24' });
  assert.deepEqual(d.map((x) => x.key), ['2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'], '주말 제외');
  assert.equal(occurrences({ ...base, cycle: '매주', startDate: '2026-12-01', dueDate: '2026-12-03', endDate: '2026-12-15' }).length, 3, '반복 종료일');
  assert.equal(occurrences({ ...base, cycle: '수시' }).length, 0);
  assert.equal(occurrences({ ...base, cycle: '연 1회' }).length, 1);
  assert.deepEqual(viewRange('week', { date: '2026-12-26' }), { from: '2026-12-21', to: '2026-12-27' });
  assert.equal(shiftYear('2028-02-29'), '2029-02-28');
});

test('8-K 회차 상태: 기록·연결 업무·기한 초과 분리, 법정 주기 확정 전', () => {
  const it = { ...base, id: 'p1', cycle: '1회', startDate: '2026-03-01', dueDate: '2026-03-10', occ: {}, tasks: { '2026-03-01': 7 } };
  const o = occurrences(it)[0];
  const t = (data) => () => ({ id: 7, code: 'TSK-1', data });
  assert.equal(occState(it, o, { taskOf: t({ status: '미착수' }), today: '2026-03-05' }).state, '예정');
  assert.equal(occState(it, o, { taskOf: t({ status: '진행 중' }), today: '2026-03-05' }).state, '진행 중');
  let s = occState(it, o, { taskOf: t({ status: '진행 중' }), today: '2026-03-11' }); assert.equal(s.state, '진행 중'); assert.equal(s.late, true, '기한 초과는 상태와 따로');
  s = occState(it, o, { taskOf: t({ flow: '조치결과 제출' }), today: '2026-03-11' }); assert.notEqual(s.state, '완료', '제출만으로 완료 아님');
  s = occState(it, o, { taskOf: t({ flow: '최종 완료', finalAt: '2026-03-12' }), today: '2026-03-20' }); assert.equal(s.state, '완료'); assert.equal(s.lateDone, true); assert.equal(s.late, false);
  s = occState({ ...it, occ: { '2026-03-01': { status: '해당 없음', note: 'x' } } }, o, { taskOf: t({ status: '미착수' }), today: '2026-04-01' }); assert.equal(s.state, '해당 없음'); assert.equal(s.late, false);
  assert.equal(cycleOk({ legalCycle: true }), false); assert.equal(cycleOk({ legalCycle: true, cycleConfirmed: { at: 'x' } }), true); assert.equal(cycleOk({}), true);
});

test('8-K 보기·연간표·진행률(분모 0)·계획 대비 실적·다음 연도 초안', () => {
  const items = [
    { ...base, id: 'a', startDate: '2026-01-10', dueDate: '2026-01-15', occ: { '2026-01-10': { status: '완료', doneAt: '2026-01-20' }, '2026-02-10': { status: '완료', doneAt: '2026-02-12' }, '2026-03-10': { status: '해당 없음', note: 'x' } } },
    { ...base, id: 'b', title: '[시험] 특별점검', category: '사업장 안전점검', cycle: '1회', special: true, startDate: '2026-05-01', dueDate: '2026-05-03', occ: {} },
    { ...base, id: 'c', title: '[시험] 법정 측정', category: '작업환경측정', cycle: '반기', legalCycle: true, startDate: '2026-01-05', dueDate: '2026-01-31', occ: {} },
  ];
  const taskOf = () => null;
  const today = '2026-05-20';
  const day = planRows(items, { view: 'day', year: 2026, date: today, today, taskOf });
  assert.ok(day.rows.some((r) => r.id === 'a' && r.key === '2026-04-10' && r.carry && r.late), '일일 목록에 지난 미완료 회차');
  assert.ok(!day.rows.some((r) => r.id === 'a' && r.key === '2026-01-10'), '완료 회차는 일일 목록에서 빠짐');
  assert.equal(planRows(items, { view: 'month', year: 2026, date: '2026-05-01', today, taskOf, filter: { kind: 'special' } }).rows.length, 1);
  const grid = yearGrid(items, { year: 2026, today, taskOf });
  const ed = grid.find((g) => g.category === '안전보건교육'); assert.equal(ed.months[0].total, 1); assert.equal(ed.months[0].done, 1); assert.equal(ed.months[2].total, 0, '해당 없음 제외');
  const sm = planSummary(items, { today, taskOf }); assert.equal(sm.unconfirmed, 1);
  assert.equal(planSummary([], { today, taskOf }).rate, null, '분모 0이면 진행률 없음');
  const c = planCompare(items, { year: 2026, today, taskOf });
  const a = c.rows.find((r) => r.id === 'a'); assert.equal(a.planned, 4, '1~5월 회차 중 해당 없음 제외'); assert.equal(a.done, 2); assert.equal(a.lateDone, 1); assert.equal(a.na, 1); assert.equal(a.missed, 2);
  assert.ok(c.rows.find((r) => r.id === 'c').advice.some((x) => /법정 주기 확정 필요/.test(x)));
  assert.ok(c.rows.find((r) => r.id === 'c').advice.some((x) => /실적 없음/.test(x)));
  const nx = nextYearDrafts(items.map((x) => (x.id === 'c' ? { ...x, cycleConfirmed: { at: 'x' } } : x)), { year: 2026, compare: c });
  assert.equal(nx.length, 2, '일시적 특별업무는 옮기지 않음');
  assert.ok(nx.every((x) => x.year === 2027 && x.draft && x.startDate.startsWith('2027')));
  assert.equal(nx.find((x) => x.sourceId === 'c').cycleConfirmed, undefined, '법정 주기 확정은 다시');
});

test('8-L 진행상태 10종·기한 초과 분리·필터·제출 판', () => {
  assert.equal(ORDER_STATES.length, 10);
  const T = (flow, extra = {}) => ({ id: 1, code: 'T', data: { flow, dueAt: '2026-12-01', flowLog: [], ...extra } });
  const map = { '조치 요청': '미확인', 접수: '확인', '조치 진행 중': '진행 중', '조치결과 제출': '제출', '본사 검토 중': '검토 중', '보완 요청': '보완요청', '최종 완료': '완료', '해당 없음 승인': '해당 없음' };
  for (const [f, s] of Object.entries(map)) assert.equal(orderState(T(f)), s, f);
  const re = T('조치결과 제출', { flowLog: [{ to: '조치결과 제출', at: '1', result: 'a' }, { to: '보완 요청', note: '사진 보완' }, { to: '조치결과 제출', at: '2', result: 'b' }] });
  assert.equal(orderState(re), '재제출'); assert.equal(submissions(re).length, 2); assert.equal(submissions(re)[1].version, 2);
  const rows = [orderRow(T('조치 요청'), { today: '2026-12-26', siteName: 'A' }), orderRow(re, { today: '2026-12-26', siteName: 'B' }), orderRow(T('최종 완료'), { today: '2026-12-26', siteName: 'C' })];
  assert.equal(rows[0].late, true); assert.equal(rows[0].state, '미확인', '기한 초과여도 상태는 그대로'); assert.equal(rows[2].late, false, '완료는 기한 초과 아님');
  const s = orderSummary(rows); assert.equal(s.late, 2); assert.equal(s.reviewWait, 1); assert.equal(s.rate, 33.3);
  assert.equal(orderSummary([]).rate, null);
  assert.equal(filterOrderRows(rows, 'unconfirmed').length, 1); assert.equal(filterOrderRows(rows, 'review').length, 1); assert.equal(filterOrderRows(rows, 'unsubmitted').length, 1);
  assert.equal(DRAFT_KINDS.length, 6);
  const task = { data: { title: '[시험] 자료 제출', dueAt: '2026-12-31', needDocs: '점검표' } };
  for (const [k] of DRAFT_KINDS) { const d = orderDraft(k, { task, sum: s, rows: filterOrderRows(rows, 'unsubmitted'), today: '2026-12-26' }); assert.ok(d.text.includes('[시험] 자료 제출') || k === 'remind', k); assert.match(d.notice, /발송하지 않습니다/); }
  assert.ok(orderDraft('guide', { task, today: '2026-12-26' }).needInput, '배경이 없으면 [입력 필요]');
  assert.match(orderDraft('remind', { task, rows: filterOrderRows(rows, 'unsubmitted'), today: '2026-12-26' }).text, /A/);
  assert.equal(orderDraft('nope', { task, today: 'x' }), null);
});

test('8-M 보고 종류·항목·출력 형식·전년 동기', () => {
  for (const k of ['사업장별 성과분석', '안전보건목표 달성현황', '주요 미해결 위험요인 보고', '개선조치 추진실적', '다음 연도 업무계획']) {
    assert.ok(REPORT_KINDS[k], k);
    for (const i of REPORT_KINDS[k].items) assert.ok(MONTHLY_ITEMS.some((m) => m.key === i), `${k}:${i}`);
    const p = defaultPeriod(k, '2026-12-25'); assert.ok(p.from <= p.to && p.to < '2026-12-25', k);
  }
  for (const k of ['yoy', 'carry', 'cc_goals', 'cc_risks', 'cc_improve', 'cc_edu', 'cc_siteperf', 'cc_plan', 'cc_nextplan']) assert.equal(MONTHLY_ITEMS.find((m) => m.key === k)?.defaultOff, true, `${k}는 기존 월간 보고 구성에 기본 꺼짐`);
  assert.equal(OUTPUT_FORMATS.html, '인쇄용 HTML'); for (const m of Object.values(FORMAT_OUTPUTS)) assert.ok(m.includes('html'));
  assert.deepEqual(Object.keys(PPT_RATIOS), ['16:9', '4:3']);
  assert.deepEqual(yoyRange({ from: '2028-02-01', to: '2028-02-29' }), { from: '2027-02-01', to: '2027-02-28' });
});
