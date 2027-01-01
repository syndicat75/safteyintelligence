// 8단계 3차 규칙 단위 시험(에뮬레이터 불필요): 현장점검 기반 경보·병합·해제 후 재알림·법령 단계·재해 사례 묶음·교육 상태/진행률.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAlerts, applyAlertStates, validateAlertRules, mergeAlertRules, ALERT_TYPES, lawStage, lawWatch, lawDates, incidentAnalysis, eduState, eduSummary, validateEduPlan, validateHeld, validateManualAlert, raOverview,
} from '../shared/watch8.js';

const today = '2026-07-15';
const occ = (o) => ({ key: `k${o.n}`, site: 1, siteName: '가상 A', category: '끼임', name: `위험 ${o.n}`, priority: 'high', date: '2026-05-01', age: 75, dueAt: '', recurClass: '최초 발견', insId: 'i1', thumb: '', ...o });

test('8-F 현장점검 기반 경보: 장기 미개선·재발·반복·기한 초과·설비·자료 부족, 병합', () => {
  const prio = {
    open: [occ({ n: 1, priority: 'urgent' }), occ({ n: 2 }), occ({ n: 3, recurClass: '개선완료 후 재발 의심', age: 5 }), occ({ n: 4, category: '추락', recurClass: '반복 발견', age: 3, dueAt: '2026-07-01' }), occ({ n: 5, category: '추락', age: 2, dueAt: '2026-07-10' })],
    views: {
      equip: [{ target: 'E1 믹서', site: 1, siteName: '가상 A', link: '/inspect/equip/eq1', reasons: [{ rule: 'sameEquip', label: '같은 설비 3건' }, { rule: 'stale', label: '점검 기록 없음' }], evidence: [{ label: 'x', link: '/inspect/i1' }], checks: ['c'] }],
      today: [{ site: 1, target: '가상 A', inspections: 3, lastInspection: '2026-07-10' }, { site: 2, target: '가상 B', inspections: 0, lastInspection: '' }, { site: 3, target: '가상 C', inspections: 1, lastInspection: '2026-03-01' }],
    },
  };
  const a = buildAlerts({ today, lists: { site: [] }, prio, rules: { disabled: ['season'] } });
  const k = Object.fromEntries(a.map((x) => [x.key, x]));
  assert.equal(k['longOpen_1_끼임'].level, '긴급 확인', '긴급 항목이 섞이면 긴급'); assert.equal(k['longOpen_1_끼임'].evidence.length, 2, '같은 사업장·분류는 한 경보로 병합');
  assert.ok(k['recur_1_끼임']); assert.ok(k['repeat_1_추락']); assert.ok(!k['repeat_1_끼임'], '재발 의심은 반복 경보와 중복하지 않음');
  assert.equal(k.overdue_1.evidence.length, 2); assert.ok(k.equip_eq1 && k.staleEq_eq1);
  assert.equal(k.stale_2.level, '자료 부족'); assert.equal(k.stale_3.level, '자료 부족'); assert.ok(!k.stale_1, '최근 점검 사업장은 경보 없음');
  assert.ok(!a.some((x) => x.type === 'season'));
  assert.deepEqual(a.map((x) => x.level).slice(0, 1), ['긴급 확인'], '긴급 우선 정렬');
  // 기준값으로 끔
  const b = buildAlerts({ today, lists: { site: [] }, prio, rules: { longOpenDays: 90, overdueMin: 3, disabled: ['season', 'staleData'] } });
  assert.ok(!b.some((x) => x.type === 'longOpen' || x.type === 'overdueRepeat' || x.type === 'staleData'));
  // 현장점검 자료가 없으면(prio null) 점검 기반 경보는 만들지 않는다
  assert.ok(!buildAlerts({ today, lists: {}, prio: null, rules: { disabled: ['season'] } }).length);
});

test('8-F 해제 후 같은 근거면 숨김, 새 근거면 재검토 필요', () => {
  const a = [{ key: 'x', evIds: ['e1', 'e2'], level: '일반 확인' }];
  assert.equal(applyAlertStates(a, { x: { status: '해제', resolvedEv: ['e1', 'e2'] } })[0].resolved, true);
  const re = applyAlertStates([{ ...a[0], evIds: ['e1', 'e2', 'e3'] }], { x: { status: '해제', resolvedEv: ['e1', 'e2'] } })[0];
  assert.equal(re.status, '재검토 필요(새 근거)'); assert.deepEqual(re.newEvidence, ['e3']);
  assert.equal(applyAlertStates(a, {})[0].status, '신규');
});

test('8-F 기준값·직접 등록 검증', () => {
  assert.equal(ALERT_TYPES.length, 14);
  assert.ok(validateAlertRules({}).rules); assert.ok(validateAlertRules({ longOpenDays: 0 }).error); assert.ok(validateAlertRules({ disabled: ['nope'] }).error);
  assert.deepEqual(mergeAlertRules({ longOpenDays: 'x', disabled: ['season', 'nope'] }).disabled, ['season']);
  assert.ok(validateManualAlert({ title: '' }).error); assert.equal(validateManualAlert({ title: ' 덮개 탈락 ', site: '3' }).alert.site, 3);
});

test('8-G 법령 진행 단계', () => {
  const L = (data, type = 'law_change') => ({ type, data });
  assert.equal(lawStage(L({ lawStatus: '입법예고' }), today), '입법예고');
  assert.equal(lawStage(L({ lawStatus: '공포(시행 예정)', effectiveAt: '2026-08-01' }), today), '시행 예정');
  assert.equal(lawStage(L({ lawStatus: '공포(시행 예정)', effectiveAt: '2026-07-01' }), today), '시행');
  assert.equal(lawStage(L({ lawStatus: '폐지' }), today), '폐지');
  assert.equal(lawStage(L({ title: '고시 정정 안내' }), today), '정정');
  assert.equal(lawStage(L({}), today), '확인 필요', '근거 없으면 단계를 만들지 않음');
  assert.equal(lawStage(L({}, 'info'), today), '신규 발표');
});

test('8-G 법령 관제: 조문별 시행일(effectiveDates)도 30일 시행 예정에 포함(메인 대시보드와 같은 기준)', () => {
  const law = (id, data) => ({ id, type: 'law_change', code: `CHG-${id}`, createdAt: '2026-01-01T00:00:00Z', data: { title: `법령 ${id}`, draftState: '정식 등록(담당자 확인)', ...data } });
  const lists = { law_change: [
    law(1, { effectiveAt: '2026-06-01', effectiveDates: ['2026-06-01', '2026-08-01'] }), // 대표 시행일은 지났지만 조문 시행일이 17일 뒤
    law(2, { effectiveAt: '2026-07-20' }),
    law(3, { effectiveAt: '2026-06-01', effectiveDates: ['2026-06-01', '2026-10-01'] }), // 31~90일
    law(4, { effectiveAt: '2026-07-25', draftState: '자동 반영(검토 전 초안)' }), // 초안은 관제에서 제외
  ], task: [], info: [] };
  const lw = lawWatch(lists, { today, nowMs: Date.parse('2026-07-15T03:00:00Z') });
  assert.deepEqual(lw.lists.upcoming30.map((r) => r.id).sort(), [1, 2]);
  assert.equal(lw.lists.upcoming30.find((r) => r.id === 1).effectiveAt, '2026-08-01', '다음 시행일을 보임');
  assert.deepEqual(lw.lists.upcoming90.map((r) => r.id), [3]);
  assert.deepEqual(lawDates({ data: { effectiveAt: '2026-01-01', effectiveDates: ['2026-03-01', 'x', '2026-01-01'] } }), ['2026-01-01', '2026-03-01']);
});

test('8-H 기사 수 ≠ 사고 수, 내부·외부 구분, 증가 비교', () => {
  const R = (id, data) => ({ id, type: 'incident', code: `INC-${id}`, createdAt: '2026-07-01T00:00:00Z', data: { title: `사례 ${id}`, ...data } });
  const recs = [R(1, { occurredAt: '2026-07-10', accidentType: '끼임', industries: ['레미콘'], damage: '사망' }), R(2, { parentIncident: 1, occurredAt: '2026-07-10' }), R(3, { parentIncident: 2 }),
    R(4, { occurredAt: '2026-07-12', accidentType: '떨어짐', origin: '당사 내부 사고', industries: ['석산'] }), R(5, { occurredAt: '2026-06-01', accidentType: '끼임', industries: ['아스콘'], draftState: 'AI 초안(검토 전)' })];
  const x = incidentAnalysis(recs, { today });
  assert.equal(x.totals.externalCases, 1); assert.equal(x.totals.externalArticles, 3); assert.equal(x.totals.internalCases, 1); assert.equal(x.draft, 1, '초안 제외');
  assert.equal(x.monthly.length, 12); assert.equal(x.monthly.at(-1).month, '2026-07'); assert.equal(x.increase[0].type, '끼임');
});

test('8-I 위험성평가: 기록 없는 사업장은 확인 필요, 참여 기록은 입력값 그대로', () => {
  const sites = [{ id: 1, data: { name: 'A', industry: '레미콘' } }, { id: 2, data: { name: 'B', industry: '석산' } }];
  const ra = { id: 9, type: 'ra', code: 'RA-9', data: { site: 1, evalDate: '2026-07-01', participants: '근로자 3명(담당자 기록)', raMethod: '3단계 판단법', sheetRows: [{ process: 'p', grade3: '상', measures: 'm', doneAt: '2026-07-05', grade3After: '상' }] } };
  const o = raOverview({ ra: [ra] }, { today, sites });
  assert.equal(o.sites[0].important, 1); assert.equal(o.sites[0].residual, 1); assert.deepEqual(o.sites[0].participants, { recorded: 1, of: 1 });
  assert.equal(o.sites[1].status, '위험성평가 기록 없음(확인 필요)'); assert.equal(o.totals.share.text, '0% (0/1)');
  assert.equal(raOverview({}, { today, sites: [] }).totals.participants.text, '대상 없음(분모 0)');
});

test('8-J 교육: 제작 완료 ≠ 실시, 진행률·준비율 분리, 분모 0', () => {
  const recs = { 1: { type: 'content', data: { status: '제작 완료' } }, 2: { type: 'ppt', data: { status: '초안(검토 전)' } } };
  const g = (id) => recs[id] || null;
  assert.equal(eduState({ status: '계획', materials: [1] }, g), '자료 준비 완료');
  assert.equal(eduState({ status: '계획', materials: [2] }, g), '자료 준비 중');
  assert.equal(eduState({ status: '계획', materials: [1], held: { at: '2026-07-01' } }, g), '실시 완료');
  assert.equal(eduState({ status: '취소', held: { at: '2026-07-01' } }, g), '취소');
  const s = eduSummary([{ year: 2026, status: '계획', date: '2026-08-01', targets: [], materials: [1] }], g, { today, year: 2026 });
  assert.equal(s.progress.value, null, '예정일 지난 계획이 없으면 진행률 없음'); assert.equal(s.prepared.value, 100);
  assert.ok(validateEduPlan({ year: 2026, eduType: '특별교육', targets: ['관리감독자'], topic: 't', status: '실시 완료' }).error);
  assert.ok(validateEduPlan({ year: 2026, eduType: '없는 교육', targets: ['관리감독자'], topic: 't' }).error);
  assert.ok(validateEduPlan({ year: 2026, eduType: '특별교육', targets: ['관리감독자'], topic: 't', date: '2026-03-01', month: 4 }).error);
  assert.equal(validateEduPlan({ year: 2026, eduType: '특별교육', targets: ['관리감독자'], topic: 't', date: '2026-03-01' }).plan.month, 3);
  assert.ok(validateHeld({ at: '2026-07-16', count: 1, hours: 1 }, today).error); assert.ok(validateHeld({ at: '2026-07-15', count: 1, hours: 1 }, today).held);
});
