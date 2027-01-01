// 8.5단계 1차 규칙 단위 시험(에뮬레이터 불필요): G1 법령 단계 직접 지정 · L1 담당자별 통계 · P1 구성 간 위젯 섞기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lawStage, lawStageManual, validateLawStage, lawWatch, LAW_STAGES } from '../shared/watch8.js';
import { orderAssigneeStats } from '../shared/plan8.js';
import { mixableFor, validateMyPrefs, arrangeWidgets, MY8_PRESETS, MY8_EXTRA_MAX } from '../shared/my8.js';

const today = '2026-07-15';
const law = (data) => ({ id: 1, type: 'law_change', code: 'CHG-1', createdAt: '2026-01-01T00:00:00Z', data: { title: '법령', ...data } });

test('8.5 G1 법령 단계 직접 지정: 지정값 우선·해제 시 자동 분류·검증', () => {
  assert.ok(LAW_STAGES.includes('심의 및 검토'));
  assert.equal(lawStage(law({ lawStatus: '입법예고' }), today), '입법예고');
  assert.equal(lawStage(law({ lawStatus: '입법예고', lawStageManual: '심의 및 검토' }), today), '심의 및 검토', '지정값 우선');
  assert.equal(lawStage(law({ lawStatus: '입법예고', lawStageManual: '' }), today), '입법예고', '지정 해제 → 자동');
  assert.equal(lawStage(law({ lawStatus: '입법예고', lawStageManual: '아무값' }), today), '입법예고', '목록 밖 값은 무시');
  assert.equal(lawStageManual({ type: 'info', data: { lawStageManual: '공포' } }), '', '법령 변경만');
  assert.ok(validateLawStage({ stage: '심의 및 검토' }).error, '근거 필수');
  assert.ok(validateLawStage({ stage: '없는 단계', note: 'x' }).error);
  assert.deepEqual(validateLawStage({ stage: '심의 및 검토', note: '규제개혁위원회 심사 중(공고)' }), { stage: '심의 및 검토', note: '규제개혁위원회 심사 중(공고)' });
  assert.deepEqual(validateLawStage({ stage: '' }), { stage: '', note: '' }, '빈 값 = 해제');
  const lw = lawWatch({ law_change: [law({ lawStatus: '입법예고', lawStageManual: '심의 및 검토', lawStageNote: '근거' })], task: [], info: [] }, { today });
  assert.equal(lw.stages['심의 및 검토'], 1); assert.equal(lw.stages['입법예고'], 0);
  const row = lw.lists.reviewWait[0]; assert.equal(row.stageManual, true); assert.equal(row.stageNote, '근거');
});

test('8.5 L1 담당자별 통계: 미지정 구분·해당 없음 제외 완료율·분모 0', () => {
  const rows = [
    { assignee: 'u1', state: '완료', orderId: 1 }, { assignee: 'u1', state: '제출', orderId: 2 }, { assignee: 'u1', state: '진행 중', late: true, orderId: 2 },
    { assignee: 'u2', state: '해당 없음', orderId: 1 },
    { assignee: '', state: '미확인', orderId: 1 },
  ];
  const s = orderAssigneeStats(rows, (k) => ({ u1: '가 담당', u2: '나 담당' }[k]));
  const by = Object.fromEntries(s.map((g) => [g.name, g]));
  assert.deepEqual([by['가 담당'].total, by['가 담당'].done, by['가 담당'].reviewWait, by['가 담당'].unsubmitted, by['가 담당'].late, by['가 담당'].orders], [3, 1, 1, 1, 1, 2]);
  assert.equal(by['가 담당'].rate, 33.3);
  assert.equal(by['나 담당'].rate, null, '해당 없음뿐이면 분모 0 → 표시 안 함'); assert.match(by['나 담당'].rateNote, /분모 0/);
  assert.equal(by['담당자 미지정'].total, 1);
  assert.equal(s[s.length - 1].name, '담당자 미지정', '미지정은 마지막');
  assert.deepEqual(orderAssigneeStats([]), []);
});

test('8.5 P1 구성 간 위젯 섞기: 역할 범위·관리자 전용·상한·배치', () => {
  const hqMix = mixableFor('user', 'hq');
  assert.ok(hqMix.includes('kpi') && hqMix.includes('unresolved'), '본사 담당자는 경영진 위젯을 가져올 수 있음');
  assert.ok(!hqMix.includes('system') && !hqMix.includes('mySite'), '관리자 전용·사업장 구성 위젯은 안 됨');
  assert.ok(!hqMix.includes('report'), '이미 있는 위젯은 제외');
  assert.ok(mixableFor('admin', 'exec').includes('system'), '관리자는 관리자 위젯 가능');
  assert.deepEqual(mixableFor('site', 'site'), [], '사업장 계정은 구성이 하나');
  assert.deepEqual(mixableFor('viewer', 'exec'), []);
  const v = validateMyPrefs({ preset: 'hq', widgets: { hq: { extra: ['kpi', 'system', 'mySite', 'nope'], order: ['kpi', 'law'], hidden: ['kpi'] } } }, { role: 'user' });
  assert.deepEqual(v.prefs.widgets.hq.extra, ['kpi'], '허용 안 되는 위젯은 버림');
  assert.deepEqual(v.prefs.widgets.hq.order, ['kpi', 'law']); assert.deepEqual(v.prefs.widgets.hq.hidden, ['kpi']);
  const many = validateMyPrefs({ widgets: { admin: { extra: mixableFor('admin', 'admin').slice(0, MY8_EXTRA_MAX + 1) } } }, { role: 'admin' });
  assert.ok(mixableFor('admin', 'admin').length > MY8_EXTRA_MAX && many.error, '상한 초과는 거부');
  const w = arrangeWidgets('hq', { extra: ['kpi'], order: ['kpi'] }, 'user');
  assert.equal(w[0].key, 'kpi'); assert.equal(w[0].extra, true); assert.equal(w.length, MY8_PRESETS.hq.widgets.length + 1);
  assert.equal(arrangeWidgets('hq', { extra: ['system'] }, 'user').some((x) => x.key === 'system'), false, '저장값이라도 역할 밖 위젯은 보이지 않음');
  assert.equal(arrangeWidgets('hq', { extra: ['kpi'] }).some((x) => x.key === 'kpi'), false, '역할 없이 부르면 추가 위젯 없음(이전 동작)');
});
