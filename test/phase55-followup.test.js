// 5.5-G 업무 후속관리 규칙(에뮬레이터 불필요). 기록된 값·날짜만으로 계산하고 어떤 업무도 완료로 바꾸지 않는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLLOW_STATES, followState, baseState, isOpenTask, classify, priorityScore, recommendOrder, carryCandidates, carryPatch, carryUndoPatch,
  effectChecks, afterDoneInfo, taskDuplicates, codesIn, relatedCandidates, REPEAT_TEMPLATES, firstDue, monthEnd, suggestFollowupAt, titleSim,
} from '../shared/followup.js';
import { cleanRule } from '../shared/automation.js';
import { ENTITIES, OPT, isOverdue } from '../shared/schema.js';

const T = '2026-12-24';
let seq = 1;
const task = (data = {}, extra = {}) => ({ id: seq++, type: 'task', code: `TSK-2026-${String(seq).padStart(4, '0')}`, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z', data: { title: `업무 ${seq}`, ...data }, ...extra });

test('5.5-G 업무 상태 11종: 저장 값·이행 절차를 묶고 기한 초과는 날짜로 계산(완료·해당 없음·보류는 기한 초과 아님)', () => {
  assert.equal(FOLLOW_STATES.length, 11);
  assert.deepEqual(FOLLOW_STATES, ['신규', '검토 예정', '진행 중', '검토 요청', '보완 필요', '승인 대기', '완료', '보류', '해당 없음', '재검토', '기한 초과']);
  assert.equal(followState(task({ status: '미착수' }), T), '신규');
  assert.equal(followState(task({ status: '검토 중' }), T), '승인 대기');
  assert.equal(followState(task({ status: '보완 필요' }), T), '보완 필요');
  assert.equal(followState(task({ flow: '접수', status: '진행 중' }), T), '검토 예정');
  assert.equal(followState(task({ flow: '조치결과 제출' }), T), '검토 요청');
  assert.equal(followState(task({ flow: '보완 요청' }), T), '보완 필요');
  assert.equal(followState(task({ flow: '최종 완료', status: '완료' }), T), '완료');
  assert.equal(followState(task({ flow: '취소', status: '보류' }), T), '해당 없음');
  assert.equal(followState(task({ status: '진행 중', dueAt: '2026-12-01' }), T), '기한 초과');
  assert.equal(followState(task({ status: '진행 중', legalDue: '2026-12-01' }), T), '기한 초과', '완료 예정일이 없으면 법정기한으로 판단');
  for (const s of ['완료', '보류', '해당 없음']) assert.equal(followState(task({ status: s, dueAt: '2026-12-01' }), T), s);
  // 기존 기한 초과 판단(알림·대시보드)도 '해당 없음'을 종료로 본다
  assert.equal(isOverdue(task({ status: '해당 없음', dueAt: '2026-12-01' }), T), false);
  assert.equal(isOverdue(task({ status: '보완 필요', dueAt: '2026-12-01' }), T), true);
  // 저장 값은 기존 값을 유지한 채 새 값만 추가
  for (const v of ['미착수', '진행 중', '검토 요청', '검토 중', '재검토', '완료', '보류', '검토 예정', '보완 필요', '승인 대기', '해당 없음']) assert.ok(OPT.taskStatus.includes(v), v);
  const keys = ENTITIES.task.fields.map((f) => f.key);
  for (const k of ['title', 'foundAt', 'cause', 'relatedLaw', 'incidentRefs', 'assignee', 'priority', 'dueAt', 'progress', 'deliverable', 'result', 'finalBy', 'finalAt', 'followupAt', 'followupResult']) assert.ok(keys.includes(k), k);
});

test('5.5-G 미처리 자동 분류·장기 미처리·기한 임박·담당/기한 미지정', () => {
  const over = task({ status: '진행 중', dueAt: '2026-12-10', assignee: 'u1' });
  const soon = task({ status: '진행 중', dueAt: '2026-12-29', assignee: 'u1' });
  const stale = task({ status: '진행 중', dueAt: '2027-03-01', assignee: 'u1' }, { updatedAt: '2026-11-01T00:00:00Z' });
  const fix = task({ status: '보완 필요', dueAt: '2027-03-01', assignee: 'u1' });
  const wait = task({ flow: '조치결과 제출', dueAt: '2027-03-01', site: 3 });
  const bare = task({ status: '미착수' });
  const done = task({ status: '완료', dueAt: '2026-12-01' });
  assert.ok(classify(over, T).includes('overdue'));
  assert.ok(!classify(over, T).includes('dueSoon'));
  assert.ok(classify(soon, T).includes('dueSoon'));
  assert.ok(classify(stale, T).includes('stale'));
  assert.ok(!classify(soon, T).includes('stale'));
  assert.ok(classify(fix, T).includes('fix'));
  assert.ok(classify(wait, T).includes('waiting'));
  assert.ok(!classify(wait, T).includes('noOwner'), '사업장 배정 업무는 담당 미지정 아님');
  assert.deepEqual(classify(bare, T).sort(), ['new', 'noDue', 'noOwner'].sort());
  assert.equal(isOpenTask(done), false);
  assert.equal(isOpenTask(task({ status: '해당 없음' })), false);
  assert.equal(isOpenTask({ ...soon, deletedAt: 'x' }), false);
});

test('5.5-G 우선순위 추천: 규칙 점수와 근거, 종료 업무 제외', () => {
  const a = task({ status: '진행 중', dueAt: '2026-12-19', legalDue: '2026-12-19', priority: '긴급' }); // 5일 초과
  const b = task({ status: '진행 중', dueAt: '2026-12-26', priority: '중요' });
  const c = task({ status: '진행 중', dueAt: '2027-06-01' });
  const d = task({ status: '완료', dueAt: '2026-12-01', priority: '긴급' });
  const pa = priorityScore(a, T);
  assert.equal(pa.score, 40 + 5 + 15 + 25);
  assert.ok(pa.why.includes('기한 5일 초과') && pa.why.includes('법정기한 있음') && pa.why.includes('중요도 긴급'));
  assert.equal(priorityScore(b, T).score, 30 + 15);
  assert.equal(priorityScore(c, T).score, 0);
  assert.ok(priorityScore(b, T, { linkedIncidents: 2 }).why.includes('관련 사고사례'));
  const order = recommendOrder([c, d, b, a], T);
  assert.deepEqual(order.map((x) => x.t.id), [a.id, b.id], '점수 0·종료 업무는 제외, 점수 순');
});

test('5.5-G 월간 미완료 이월: 후보·기한 유지/말일 변경·되돌리기(상태는 그대로)', () => {
  const old = task({ status: '진행 중', dueAt: '2026-11-20' });
  const thisMonth = task({ status: '진행 중', dueAt: '2026-12-05' });
  const done = task({ status: '완료', dueAt: '2026-11-01' });
  const held = task({ status: '보류', dueAt: '2026-11-01' });
  const already = task({ status: '진행 중', dueAt: '2026-11-02', carriedTo: '2026-12' });
  const demo = task({ status: '진행 중', dueAt: '2026-11-02' }, { demo: true });
  const c = carryCandidates([thisMonth, done, held, already, demo, old], T);
  assert.deepEqual(c.map((x) => x.id), [old.id]);
  assert.equal(c[0].state, '기한 초과');
  const keep = carryPatch(old, T, { by: 'u1', at: 'now' });
  assert.deepEqual(keep.patch, {}, '기한 유지는 저장 항목을 바꾸지 않음');
  assert.equal(keep.extra.carriedTo, '2026-12'); assert.equal(keep.extra.carryCount, 1);
  assert.equal(keep.extra.carryLog.at(-1).prevDue, '2026-11-20');
  const me = carryPatch(old, T, { dueMode: 'monthEnd' });
  assert.deepEqual(me.patch, { dueAt: '2026-12-31' });
  assert.ok(!('status' in me.patch) && !('flow' in me.patch), '이월은 상태를 바꾸지 않음');
  const after = { ...old, data: { ...old.data, ...me.patch, ...me.extra } };
  const u = carryUndoPatch(after, '2026-12');
  assert.deepEqual(u.patch, { dueAt: '2026-11-20' });
  assert.equal(u.extra.carriedTo, null); assert.equal(u.extra.carryCount, 0); assert.deepEqual(u.extra.carryLog, []);
  assert.equal(carryUndoPatch(after, '2026-11'), null, '다른 달 이월은 되돌리지 않음');
  assert.equal(monthEnd('2027-02'), '2027-02-28');
});

test('5.5-G 효과 확인·완료 후 후속정보', () => {
  const doneNoDate = task({ status: '완료', doneAt: '2026-12-10' });
  const dueCheck = task({ status: '완료', doneAt: '2026-11-01', followupAt: '2026-12-20' });
  const checked = task({ status: '완료', doneAt: '2026-11-01', followupAt: '2026-12-20', followupResult: '재발 없음 확인' });
  const later = task({ status: '완료', doneAt: '2026-11-01', followupAt: '2027-03-01' });
  const open = task({ status: '진행 중', followupAt: '2026-12-01' });
  const e = effectChecks([doneNoDate, dueCheck, checked, later, open], T);
  assert.deepEqual(e.due.map((x) => x.id), [dueCheck.id]);
  assert.deepEqual(e.unset.map((x) => x.id), [doneNoDate.id]);
  assert.equal(suggestFollowupAt(doneNoDate, T), '2027-01-09');
  const t = task({ title: '석산 크러셔 협착 방지 방호덮개 설치', status: '완료', doneAt: '2026-12-01' });
  const pool = [
    { id: 901, type: 'inbox', createdAt: '2026-12-15T00:00:00Z', data: { title: '석산 크러셔 협착 사망사고 발생' } },
    { id: 902, type: 'inbox', createdAt: '2026-11-15T00:00:00Z', data: { title: '석산 크러셔 협착 사고(완료 전)' } },
    { id: 903, type: 'info', createdAt: '2026-12-16T00:00:00Z', data: { title: '사무실 전기 안전점검 안내' } },
    { id: 904, type: 'info', createdAt: '2026-12-17T00:00:00Z', data: { title: '전혀 다른 제목' } },
  ];
  const a = afterDoneInfo(t, pool, { linkedIds: new Set([904]) });
  assert.deepEqual(a.map((x) => x.id).sort(), [901, 904]);
  assert.equal(a.find((x) => x.id === 904).why, '연결된 자료');
  assert.ok(titleSim('석산 크러셔 협착', '사무실 전기 점검') < 0.35);
});

test('5.5-G 동일 업무 중복 등록 방지: 제목(공백·기호 무시)·사업장·기한·공통 업무·예시 구분', () => {
  const t1 = task({ title: '[시험G] 컨베이어 방호덮개 점검', status: '진행 중', site: 5, dueAt: '2026-12-30' });
  const t2 = task({ title: '[시험G] 정기 점검', status: '완료', site: 5 });
  const list = [t1, t2];
  assert.equal(taskDuplicates({ title: '[시험G]  컨베이어 방호덮개-점검', site: 5 }, list).length, 1, '기한 미입력이면 같은 업무');
  assert.equal(taskDuplicates({ title: '[시험G] 컨베이어 방호덮개 점검', site: 5, dueAt: '2026-12-30' }, list).length, 1);
  assert.equal(taskDuplicates({ title: '[시험G] 컨베이어 방호덮개 점검', site: 5, dueAt: '2027-01-30' }, list).length, 0, '반복 업무 다음 회차(기한 다름)는 허용');
  assert.equal(taskDuplicates({ title: '[시험G] 컨베이어 방호덮개 점검', site: 6 }, list).length, 0, '다른 사업장');
  assert.equal(taskDuplicates({ title: '[시험G] 컨베이어 방호덮개 점검', site: 5, parentTask: 99 }, list).length, 0, '공통 업무의 사업장별 업무');
  assert.equal(taskDuplicates({ title: '[시험G] 정기 점검', site: 5 }, list).length, 0, '완료된 업무와는 중복 아님');
  assert.equal(taskDuplicates({ title: '[시험G] 컨베이어 방호덮개 점검', site: 5 }, list, { demo: true }).length, 0, '예시 자료와 운영 자료 분리');
  assert.equal(taskDuplicates({ title: '[시험G] 컨베이어 방호덮개 점검', site: 5 }, list, { excludeId: t1.id }).length, 0);
});

test('5.5-G 관련 문서: 관리번호 추출·제목 유사·같은 법령 후보(연결된 것 제외)', () => {
  assert.deepEqual(codesIn({ title: 'INC-2026-0012 후속', cause: '법령 LCH-2026-00031 개정 · INC-2026-0012', details: '없음' }).sort(), ['INC-2026-0012', 'LCH-2026-00031']);
  const t = task({ title: '컨베이어 끼임 방지 덮개 설치', relatedLaw: '산업안전보건기준에 관한 규칙 제193조' });
  const pool = [
    { id: 1, type: 'regdoc', data: { title: '컨베이어 끼임 방지 작업표준' } },
    { id: 2, type: 'law', data: { lawName: '산업안전보건기준에 관한 규칙' } },
    { id: 3, type: 'doc', data: { title: '휴게시설 운영 지침' } },
    { id: 4, type: 'regdoc', data: { title: '컨베이어 끼임 방지 덮개 점검표' } },
    { id: 5, type: 'task', data: { title: '컨베이어 끼임 방지 덮개 설치' } },
  ];
  const r = relatedCandidates(t, pool, { linkedIds: new Set([4]) });
  assert.deepEqual(r.map((x) => x.id).sort(), [1, 2], '연결된 자료(4)·업무(5)·관계없는 자료(3) 제외');
  assert.equal(r.find((x) => x.id === 2).why, '같은 관련 법령');
});

test('5.5-G 반복업무 템플릿 8종: 기존 자동화 규칙 검증 통과·업무 기본값', () => {
  assert.deepEqual(REPEAT_TEMPLATES.map((t) => t.label), ['일일 안전보건 정보 검토', '주간 사고사례 검토', '월간 법령 변경 검토', '월간 업무보고', '계절별 교육자료 준비', '위험성평가 일정관리', '인정심사 준비관리', '기한 임박 업무 알림']);
  const fieldsOf = (type) => (ENTITIES[type]?.fields || []).map((f) => ({ key: f.key, label: f.label, type: f.type }));
  for (const t of REPEAT_TEMPLATES) {
    const c = cleanRule(t.rule, fieldsOf);
    assert.ok(!c.error, `${t.key}: ${c.error}`);
    assert.equal(c.rule.action.kind, 'notify', '앱 안 알림만(외부 발송 없음)');
    for (const w of t.rule.target.where) {
      const f = ENTITIES[t.rule.target.type].fields.find((x) => x.key === w.field);
      if (f.options && w.value) for (const v of [].concat(w.value)) assert.ok(OPT[f.options].includes(v), `${t.key} ${w.field}=${v}`);
    }
    if (t.task) assert.ok(t.task.title && t.task.procedure && t.task.deliverable);
  }
  assert.equal(firstDue(T, '매주'), '2026-12-25');
  assert.equal(firstDue('2026-12-25', '매주'), '2026-12-25');
  assert.equal(firstDue(T, '매월'), '2026-12-31');
  assert.equal(firstDue('2026-11-03', '분기'), '2026-12-31');
  assert.equal(firstDue(T, null), null);
  // AI·규칙 어느 쪽도 완료로 바꾸는 경로가 없다: 모든 계산 결과에 status·flow 변경이 없음
  assert.equal(baseState(task({ status: '진행 중', progress: 100 })), '진행 중', '진행률 100%여도 완료로 보지 않음(담당자 확인)');
});
