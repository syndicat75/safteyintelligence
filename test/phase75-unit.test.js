// 7.5단계 순수 규칙 시험(에뮬레이터 불필요): 상태 전환표 전수, 비교 전 확인(해상도·비율·밝기·흐림), 적정성 답 집계, 위험성 점수 개선효과.
import test from 'node:test';
import assert from 'node:assert/strict';
import { IMP_STATES, IMP_NEXT, IMP_SITE_STATES, transitionError, nextStates, precheck, adequacySummary, ADEQ_QUESTIONS, riskEffect } from '../shared/improve.js';
import { calcRow } from '../shared/raSheet.js';
import { periodRange, frac, median, groupMetrics, compositeScore, validateWeights, validateRules, mergeRules, prioBand, prioDue, seasonWords, parseAsk, matchAsk, checkAiNumbers, daysDistribution, PRIO_RULES_DEFAULT } from '../shared/improve4.js';
import { classifyGroup, suggestGroups, similarCases, pinStatus, zoneSummary, clScore, clDiff, clProgress, nextCheck, CL_RESULTS } from '../shared/improve3.js';

test('7.5-D 상태 전환표: 15개 상태 전부 정의, 승인 상태는 승인 기능으로만, 사업장 계정 제한', () => {
  assert.equal(IMP_STATES.length, 15);
  assert.deepEqual(Object.keys(IMP_NEXT).sort(), [...IMP_STATES].sort(), '모든 상태에 전환 정의');
  for (const [from, tos] of Object.entries(IMP_NEXT)) {
    for (const to of tos) assert.ok(IMP_STATES.includes(to), `${from}→${to}`);
    assert.ok(!tos.includes('승인 완료') && !tos.includes('승인 대기'), `${from}: 승인 상태로 직접 전환 없음`);
    assert.ok(!tos.includes(from), `${from}: 자기 자신 전환 없음`);
  }
  // 전수: 표에 있는 전환만 허용
  for (const from of IMP_STATES) for (const to of IMP_STATES) {
    const ok = !transitionError(from, to, { staff: true });
    assert.equal(ok, IMP_NEXT[from].includes(to), `${from}→${to}`);
    const site = !transitionError(from, to, { staff: false });
    assert.equal(site, IMP_NEXT[from].includes(to) && IMP_SITE_STATES.includes(to), `사업장 ${from}→${to}`);
  }
  assert.deepEqual(IMP_NEXT['승인 대기'], [], '승인 대기에서는 승인·반려만');
  assert.deepEqual(IMP_NEXT['승인 완료'], ['재점검 예정'], '승인 완료 후에는 재점검 예정만(취소는 승인 취소 기능)');
  assert.match(transitionError('신규', '승인 완료', { staff: true }), /승인 기능/);
  assert.match(transitionError('신규', '보류', { staff: false }), /사업장 담당자는/);
  assert.deepEqual(nextStates('개선결과 등록', { staff: false }), ['검토 요청', '개선 진행 중']);
  // 모든 상태에서 승인 완료까지 갈 수 있는 경로(해당 없음·보류 포함) — 전환표가 막다른 길을 만들지 않음
  const reach = (s0) => { const seen = new Set([s0]); const q = [s0]; while (q.length) { const s = q.shift(); const nx = [...IMP_NEXT[s], ...(['검토 요청', '추가자료 요청', '보완 필요'].includes(s) ? ['승인 대기', '승인 완료'] : []), ...(s === '승인 대기' ? ['승인 완료', '보완 필요'] : [])]; for (const t of nx) if (!seen.has(t)) { seen.add(t); q.push(t); } } return seen; };
  for (const s of IMP_STATES) assert.ok(reach(s).has('승인 완료'), `${s}에서 승인 완료 도달 가능`);
});

test('7.5-B 비교 전 확인: 해상도·비율·밝기·흐림 경고, 같은 사진 차단, 가림 안내', () => {
  const p = (o) => ({ id: o.id || 'x', hash: o.hash || o.id || 'h', width: 1200, height: 900, quality: { brightness: 120, sharpness: 200 }, ...o });
  const codes = (r) => r.map((c) => `${c.level}:${c.code}`);
  assert.deepEqual(codes(precheck([], [p({ id: 'a' })])), ['block:noBefore']);
  assert.deepEqual(codes(precheck([p({ id: 'b' })], [])), ['block:noAfter']);
  assert.ok(codes(precheck([p({ id: 'b', hash: 'same' })], [p({ id: 'a', hash: 'same' })])).includes('block:samePhoto'));
  assert.deepEqual(codes(precheck([p({ id: 'b' })], [p({ id: 'a' })])), [], '조건이 같으면 경고 없음');
  assert.ok(codes(precheck([p({ id: 'b' })], [p({ id: 'a', width: 400, height: 300 })])).includes('warn:resolution'));
  assert.ok(codes(precheck([p({ id: 'b' })], [p({ id: 'a', width: 900, height: 1600 })])).includes('warn:aspect'));
  assert.ok(codes(precheck([p({ id: 'b' })], [p({ id: 'a', quality: { brightness: 20, sharpness: 200 } })])).includes('warn:light'));
  const blur = precheck([p({ id: 'b', quality: { brightness: 120, sharpness: 10 } })], [p({ id: 'a', quality: { brightness: 120, sharpness: 20 } })]);
  assert.match(blur.find((c) => c.code === 'blur').text, /2장/);
  assert.ok(codes(precheck([p({ id: 'b' })], [p({ id: 'a', masked: true })])).includes('info:masked'));
});

test('7.5-C 적정성 답 집계: 분포만 세고 점수·합격 판정 없음', () => {
  const s = adequacySummary({ cause: '예', tempPlan: '해당 없음', noNewRisk: '아니오', bogus: '예', shared: '모름' });
  assert.deepEqual(s, { 예: 1, 아니오: 1, '해당 없음': 1, 미확인: ADEQ_QUESTIONS.length - 3, total: ADEQ_QUESTIONS.length });
  assert.equal(adequacySummary(undefined)['미확인'], ADEQ_QUESTIONS.length);
  assert.ok(!('score' in s) && !('pass' in s));
});

test('7.5-K 위험성 점수 개선효과: 입력값만 계산, 분모 0·미입력은 감소율 없음, 3단계 판단법은 단계 변화', () => {
  assert.equal(riskEffect(null, calcRow), null);
  const fs = { method: '빈도·강도법', freqMax: 5, sevMax: 4 };
  let e = riskEffect({ ...fs, freq: 5, sev: 4, freqAfter: 1, sevAfter: 2 }, calcRow);
  assert.equal(e.before, 20); assert.equal(e.after, 2); assert.equal(e.change, -18); assert.equal(e.rate, 90); assert.equal(e.label, '위험성 점수 감소');
  e = riskEffect({ ...fs, freq: 2, sev: 2, freqAfter: 3, sevAfter: 2 }, calcRow); assert.equal(e.label, '위험성 점수 증가'); assert.equal(e.rate, -50);
  e = riskEffect({ ...fs, freq: 2, sev: 2 }, calcRow); assert.equal(e.rate, null); assert.equal(e.label, '개선 후 점수 미입력');
  e = riskEffect({ ...fs }, calcRow); assert.equal(e.rate, null); assert.equal(e.label, '개선 전 점수 미입력');
  e = riskEffect({ ...fs, freq: 9, sev: 2, freqAfter: 1, sevAfter: 1 }, calcRow); assert.ok(e.errors.length); assert.equal(e.rate, null, '척도 오류면 계산 안 함');
  e = riskEffect({ method: '빈도·강도법', freq: 2, sev: 2, freqAfter: 1, sevAfter: 1 }, calcRow); assert.equal(e.rate, null, '척도 미정이면 계산 안 함');
  e = riskEffect({ method: '3단계 판단법', grade3: '상', grade3After: '하' }, calcRow); assert.equal(e.label, '판단 단계 낮아짐'); assert.equal(e.rate, null);
  e = riskEffect({ method: '3단계 판단법', grade3: '중', grade3After: '중' }, calcRow); assert.equal(e.label, '변화 없음');
});

// ───────── 7.5단계 3차 ─────────
const occ = (key, insId, date, extra = {}) => ({ key, insId, date, site: 1, area: '플랜트', equipment: '건조기', category: '안전난간', name: '난간 틈', state: '', doneAt: '', ...extra });
test('7.5-E 반복 분류: 미완료 중 재확인은 재발 아님, 개선 확인 후 다시 발견만 재발, 같은 점검 중복·날짜 없음 구분', () => {
  let g = classifyGroup([occ('a', 'i1', '2026-01-05'), occ('b', 'i2', '2026-02-05')]);
  assert.deepEqual(g.items.map((x) => x.cls), ['최초 발견', '기존 미완료 사항']); assert.equal(g.recur, 0); assert.equal(g.repeat, 1);
  g = classifyGroup([occ('a', 'i1', '2026-01-05', { state: '개선 진행 중' }), occ('b', 'i2', '2026-02-05')]);
  assert.equal(g.items[1].cls, '개선 진행 중 재확인'); assert.equal(g.recur, 0);
  g = classifyGroup([occ('b', 'i2', '2026-03-10'), occ('a', 'i1', '2026-01-05', { state: '승인 완료', doneAt: '2026-02-01' })]);
  assert.equal(g.items[0].key, 'a', '날짜순'); assert.equal(g.items[1].cls, '개선완료 후 재발 의심'); assert.equal(g.items[1].gapDays, 37); assert.equal(g.recur, 1);
  g = classifyGroup([occ('a', 'i1', '2026-01-05', { doneAt: '2026-03-01' }), occ('b', 'i2', '2026-02-05')]);
  assert.equal(g.items[1].cls, '기존 미완료 사항', '두 번째 발견 당시 개선 확인 전'); assert.equal(g.recur, 0);
  g = classifyGroup([occ('a', 'i1', '2026-01-05', { doneAt: '2026-02-01' }), occ('b', 'i2', '2026-01-20'), occ('c', 'i3', '2026-03-10')]);
  assert.deepEqual(g.items.map((x) => x.cls), ['최초 발견', '기존 미완료 사항', '개선완료 후 재발 의심'], '개선 확인 전에 다시 본 기록은 그 확인으로 해소'); assert.equal(g.items[2].gapDays, 37);
  g = classifyGroup([occ('a', 'i1', '2026-01-05'), occ('b', 'i1', '2026-01-05'), occ('c', 'i3', '')]);
  assert.deepEqual(g.items.map((x) => x.cls), ['비교정보 부족', '최초 발견', '동일 항목 중복등록']); assert.equal(g.repeat, 0); assert.equal(g.firstAt, '2026-01-05');
  g = classifyGroup([occ('a', 'i1', '2026-01-05', { state: '해당 없음' }), occ('b', 'i2', '2026-02-05')]);
  assert.equal(g.items[1].cls, '비교정보 부족', '해당 없음 처리된 앞선 발견은 미완료로 세지 않음');
});
test('7.5-E 후보·유사사례: 같은 사업장·위치·유형이 서로 다른 점검 2건 이상, 확정분 제외, 다른 사업장은 유사사례로만', () => {
  const all = [occ('a', 'i1', '2026-01-05'), occ('b', 'i2', '2026-02-05'), occ('c', 'i2', '2026-02-05', { category: '정리정돈' }), occ('d', 'i3', '2026-02-07', { area: '야적장' }), occ('e', 'i4', '2026-02-08', { site: 2 }), occ('f', 'i5', '2026-02-09', { equipment: '컨베이어' })];
  const c = suggestGroups(all); assert.equal(c.length, 1); assert.deepEqual(c[0].items.map((x) => x.key).sort(), ['a', 'b']);
  assert.equal(suggestGroups(all, new Set(['a'])).length, 0, '확정 묶음에 들어간 기록이 있으면 후보 아님(남는 1건)');
  assert.equal(suggestGroups([occ('a', 'i1', '2026-01-05'), occ('b', 'i1', '2026-01-05')]).length, 0, '같은 점검 2건은 후보 아님');
  const s = similarCases([all[0], all[1]], all); const by = Object.fromEntries(s.map((x) => [x.key, x.cls]));
  assert.equal(by.d, '유사설비에서 동일 유형 발생'); assert.equal(by.e, '다른 사업장의 유사사례'); assert.equal(by.f, '유사설비에서 동일 유형 발생'); assert.ok(!('c' in by), '다른 유형 제외');
});
test('7.5-F 지도 핀·구역: 정보 없으면 미점검(안전 아님), 승인만 완료, 밀집은 미완료 3건 이상', () => {
  assert.equal(pinStatus({}), 'none'); assert.equal(pinStatus({ priority: 'good' }), 'none');
  assert.equal(pinStatus({ priority: 'urgent' }), 'urgent'); assert.equal(pinStatus({ priority: 'unknown' }), 'check');
  assert.equal(pinStatus({ priority: 'urgent', state: '개선 진행 중' }), 'progress'); assert.equal(pinStatus({ priority: 'high', state: '검토 요청' }), 'progress');
  assert.equal(pinStatus({ priority: 'high', approved: true }), 'done'); assert.equal(pinStatus({ priority: 'high', state: '해당 없음' }), 'none');
  const z = { id: 'z1' };
  assert.match(zoneSummary(z, []).label, /미점검/); assert.equal(zoneSummary(z, []).dense, false);
  const pins = [{ zoneId: 'z1', status: 'urgent' }, { zoneId: 'z1', status: 'high' }, { zoneId: 'z1', status: 'done' }, { zoneId: 'z2', status: 'urgent' }];
  assert.deepEqual([zoneSummary(z, pins).total, zoneSummary(z, pins).open, zoneSummary(z, pins).dense], [3, 2, false]);
  // 7-T: 위치 메모만 있는 구역은 위험요인 0건·미점검(메모는 점검 자료가 아님)
  { const m = zoneSummary(z, [{ zoneId: 'z1', status: 'none', linked: false }]); assert.equal(m.total, 0); assert.equal(m.memos, 1); assert.match(m.label, /미점검.*위치 메모 1건/); }
  assert.match(zoneSummary(z, [...pins, { zoneId: 'z1', status: 'none', linked: false }]).label, /위험요인 3건\(미완료 2\) · 위치 메모 1건/);
  assert.equal(zoneSummary(z, [...pins, { zoneId: 'z1', status: 'check' }]).dense, true);
});
test('7.5-G·H·I 다음 점검일·점검표 점수(분모 0 없음)·진행률·충돌 비교', () => {
  assert.equal(nextCheck('2026-01-30', 30), '2026-03-01'); assert.equal(nextCheck('', 30), ''); assert.equal(nextCheck('2026-01-01', 0), ''); assert.equal(nextCheck('2026-01-01', 1.5), '');
  const it = (result, score) => ({ id: result + score, content: result, result, score });
  let s = clScore([it('미점검'), it('해당 없음'), it('추가 확인 필요')], 'ratio'); assert.equal(s.value, null); assert.equal(s.denom, 0); assert.match(s.note, /계산하지 않/);
  s = clScore([it('적정'), it('미흡'), it('부적정'), it('적정'), it('미점검')], 'ratio'); assert.equal(s.value, 50); assert.equal(s.denom, 4); assert.equal(s.checked, 4);
  s = clScore([it('적정', 10), it('미흡', 30), it('적정', null)], 'points'); assert.equal(s.value, 25); assert.equal(s.denom, 40); assert.match(s.note, /배점이 없는/);
  s = clScore([it('적정', 10)], 'none'); assert.equal(s.value, null); assert.equal(s.note, '');
  assert.deepEqual(Object.keys(clScore([], 'none').counts), CL_RESULTS);
  assert.deepEqual(clProgress([it('미점검'), it('적정'), { content: 'x' }]), { done: 1, total: 3 });
  const d = clDiff([{ id: '1', content: 'A', result: '적정' }, { id: '2', content: 'B', result: '미점검' }, { id: '3', content: 'C' }], [{ id: '1', content: 'A', result: '미흡' }, { id: '2', content: 'B', result: '미점검' }, { id: '4', content: 'D' }]);
  assert.deepEqual(d.map((x) => [x.id, x.kind]), [['1', '내용 다름'], ['3', '내 기기에만 있음'], ['4', '다른 기기에만 있음']]);
  assert.deepEqual(d[0].mine, { result: '적정' }); assert.deepEqual(d[0].theirs, { result: '미흡' });
});

test('7.5-J 기간·비율: 분모 0은 값 없음, 점검 없으면 평가 제외, 자료 부족 구분, 이전 기간', () => {
  let r = periodRange('thisMonth', '2026-12-26'); assert.deepEqual([r.from, r.to, r.prevFrom, r.prevTo], ['2026-12-01', '2026-12-26', '2026-11-01', '2026-11-26']);
  r = periodRange('thisMonth', '2026-03-31'); assert.deepEqual([r.prevFrom, r.prevTo], ['2026-02-01', '2026-02-28'], '앞 달 말일을 넘지 않음');
  r = periodRange('lastMonth', '2026-12-26'); assert.deepEqual([r.from, r.to, r.prevFrom, r.prevTo], ['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31']);
  r = periodRange('3m', '2026-12-26'); assert.equal(r.from, '2026-09-27'); assert.equal(r.prevTo, '2026-09-26');
  assert.ok(periodRange('custom', '2026-12-26', '2026-05-01', '2026-04-01').error); assert.ok(periodRange('custom', '2026-12-26', '2020-01-01', '2026-01-01').error);
  assert.deepEqual(frac(0, 0), { num: 0, den: 0, value: null, text: '자료 없음(분모 0)' }); assert.equal(frac(1, 3).value, 33.3); assert.equal(frac(3, 2, { pct: false }).text, '1.5 (3/2)');
  assert.equal(median([]), null); assert.equal(median([5, 1, 3]), 3); assert.equal(median([1, 2, 3, 10]), 2.5);
  const none = groupMetrics({ occs: [], ins: [], today: '2026-12-26' });
  assert.equal(none.status, '점검 없음'); assert.equal(none.doneRate.value, null); assert.equal(none.density.value, null);
  const occ = (k, extra) => ({ key: k, date: '2026-12-01', priority: 'high', ...extra });
  const g = groupMetrics({ occs: [occ('a', { improveId: 'i', doneAt: '2026-12-05', dueAt: '2026-12-10' }), occ('b', { improveId: 'j', dueAt: '2026-12-20' }), occ('c', { taskId: 1, dueAt: '2026-12-02' }), occ('d', { priority: 'low' }), occ('e', { improveId: 'k', state: '해당 없음' })],
    ins: [{}, {}, {}], analyzedPhotos: 4, clItems: 2, today: '2026-12-26', recurOf: new Map([['a', '최초 발견'], ['b', '개선완료 후 재발 의심']]) });
  assert.deepEqual([g.inspections, g.items, g.hazards, g.major, g.requested, g.done, g.open, g.overdue, g.repeat, g.recurSuspect], [3, 6, 5, 4, 3, 1, 2, 2, 1, 1]);
  assert.equal(g.doneRate.text, '33.3% (1/3)'); assert.equal(g.onTimeRate.text, '100% (1/1)'); assert.equal(g.avgDays, 4); assert.equal(g.status, '정상');
  assert.equal(groupMetrics({ occs: [], ins: [{}], today: '2026-12-26' }).status, '자료 부족', '점검 1건');
  assert.equal(groupMetrics({ occs: [], ins: [], today: '2026-12-26', noInspection: true }).inspections, null, '위험유형별은 점검 건수 없음');
  assert.deepEqual(daysDistribution([0, 7, 8, 30, 61]).map((x) => x.n), [2, 1, 1, 0, 1]);
});

test('7.5-J 종합점수: 가중치 없으면 계산 안 함, 점검 없음 제외, 분모 0이면 재분배 없이 계산 안 함', () => {
  const m = { inspections: 5, doneRate: frac(8, 10), onTimeRate: frac(3, 4), notOverdueRate: frac(0, 0), notRecurRate: frac(8, 8) };
  assert.equal(compositeScore(m, {}).value, null); assert.match(compositeScore(m, {}).reason, /설정하지 않아/);
  assert.equal(compositeScore(m, { doneRate: 3, onTimeRate: 1 }).value, 78.8);
  assert.match(compositeScore(m, { doneRate: 1, notOverdueRate: 1 }).reason, /자료 부족/);
  assert.match(compositeScore({ ...m, inspections: 0 }, { doneRate: 1 }).reason, /점검 없음/);
  assert.ok(validateWeights({ doneRate: -1 }).error); assert.ok(validateWeights({ doneRate: 1.5 }).error); assert.deepEqual(validateWeights({ doneRate: 2 }).weights.onTimeRate, 0);
});

test('7.5-L 우선순위 규칙: 검증·병합·구간·권장기한·계절 낱말', () => {
  const v = validateRules(PRIO_RULES_DEFAULT); assert.ok(v.rules, v.error);
  assert.ok(validateRules({ ...PRIO_RULES_DEFAULT, overdue: { points: 101 } }).error);
  assert.ok(validateRules({ ...PRIO_RULES_DEFAULT, longOpen: { points: 5, days: 0 } }).error);
  assert.ok(validateRules({ ...PRIO_RULES_DEFAULT, bands: { urgent: 30, high: 30 } }).error, '높음 < 긴급');
  assert.ok(validateRules({ ...PRIO_RULES_DEFAULT, season: { points: 5, sets: [{ months: [13], words: ['x'] }] } }).error);
  const rules = mergeRules({ overdue: { points: 50, enabled: true, label: '바꾼 이름' } });
  assert.equal(rules.overdue.points, 50); assert.equal(rules.overdue.label, PRIO_RULES_DEFAULT.overdue.label, '이름은 바꾸지 않음'); assert.equal(rules.urgentOpen.points, 40);
  assert.equal(prioBand(60, rules), '긴급'); assert.equal(prioBand(30, rules), '높음'); assert.equal(prioBand(0, rules), '보통');
  assert.equal(prioDue('긴급', '2026-12-30', rules), '2027-01-02');
  assert.ok(seasonWords(rules, 7).includes('폭염')); assert.equal(seasonWords(rules, 4).length, 0);
  assert.equal(seasonWords(mergeRules({ season: { enabled: false } }), 7).length, 0);
});

test('7.5-P 질문 해석: 기간·사업장·주제·의도, 이어서 묻기, AI 숫자 검증', () => {
  const sites = [{ id: 1, name: '가상 레미콘' }, { id: 2, name: '가상 석산' }];
  let p = parseAsk('지난달 개선하지 못한 위험요인을 알려줘.', '2026-12-26', { sites });
  assert.equal(p.intent, 'open'); assert.equal(p.period.from, '2026-11-01'); assert.equal(p.period.to, '2026-11-30');
  p = parseAsk('최근 6개월간 추락위험 관련 지적사항을 보여줘.', '2026-12-26', { sites }); assert.equal(p.topic.label, '추락'); assert.equal(p.period.from, '2026-06-27');
  p = parseAsk('개선기한이 지난 항목을 사업장별로 정리해줘.', '2026-12-26', { sites }); assert.equal(p.intent, 'overdue'); assert.ok(p.bySite); assert.ok(p.period.defaulted);
  p = parseAsk('가상 석산의 끼임사고 관련 점검자료를 찾아줘.', '2026-12-26', { sites }); assert.equal(p.site, 2); assert.equal(p.topic.label, '끼임');
  p = parseAsk('컨베이어 관련 반복 지적사항을 정리해줘.', '2026-12-26', { sites }); assert.equal(p.intent, 'repeat'); assert.equal(p.equipWord, '컨베이어');
  assert.equal(parseAsk('안전난간 개선 전후 사진을 비교해줘.', '2026-12-26').intent, 'compare');
  assert.equal(parseAsk('다음 달 중점 점검항목을 추천해줘.', '2026-12-26').intent, 'recommend');
  assert.equal(parseAsk('레미콘 업종 특별점검표를 만들어줘.', '2026-12-26').intent, 'checklist');
  assert.equal(parseAsk('우수 개선사례 10건을 정리해줘.', '2026-12-26').limit, 10);
  assert.equal(parseAsk('이번 달 경영진 업무보고를 작성해줘.', '2026-12-26').intent, 'report');
  assert.equal(parseAsk('없는 사업장 이름 질문', '2026-12-26', { sites }).site, null, '볼 수 있는 사업장 이름만');
  const prev = parseAsk('가상 석산 최근 3개월 추락 지적사항', '2026-12-26', { sites });
  p = parseAsk('그 중 미완료만', '2026-12-26', { sites, prev });
  assert.equal(p.intent, 'open'); assert.equal(p.site, 2); assert.equal(p.topic.label, '추락'); assert.equal(p.period.label, '최근 3개월'); assert.equal(p.inherited.length, 3);
  const o = { site: 2, industry: '석산', category: '안전난간 상태', name: '난간', fact: '', equipment: '', equipName: '', area: '', date: '2026-12-01' };
  assert.ok(matchAsk(o, prev)); assert.ok(!matchAsk({ ...o, site: 1 }, prev)); assert.ok(!matchAsk({ ...o, date: '2026-01-01' }, prev)); assert.ok(!matchAsk({ ...o, category: '분진 관련 확인사항', name: '분진' }, prev));
  const c = checkAiNumbers(['미완료는 3건입니다.', '완료율은 75%입니다.', '조치가 필요합니다.', '33.3%가 완료되었습니다.'], new Set(['3', '33.3']));
  assert.deepEqual(c.kept, ['미완료는 3건입니다.', '조치가 필요합니다.', '33.3%가 완료되었습니다.']); assert.equal(c.dropped.length, 1);
});

// ───────── 7.5단계 5차(M·N·O) 순수 규칙 ─────────
import { validateBest, bestTransition, BEST_STATES, BEST_NEXT, candidateReasons, cleanAiPicks, BEST_CRITERIA_KEYS, OUTPUTS, LAYOUTS, PER_PAGE, caseGrid, cellParts, fitBox, maskLabel, eduFlow, makeQuiz, webtoonScript, EDU_MODE_KEYS, EDU_KINDS } from '../shared/improve5.js';

test('7.5-M 우수사례: 수치 효과는 근거 필수·발굴기준은 정해진 키만·승인은 전환표에 없음', () => {
  assert.equal(BEST_CRITERIA_KEYS.length, 9);
  assert.match(validateBest({ metrics: { saving: { value: 1000000 } } }).error, /근거/);
  assert.match(validateBest({ metrics: { productivity: { value: 1500, basis: '측정표' } } }).error, /올바르지/);
  assert.match(validateBest({ metrics: { saving: { value: -1, basis: 'x' } } }).error, /올바르지/);
  assert.deepEqual(validateBest({ metrics: { saving: { value: '1200000', basis: ' 견적서 ' }, prevention: { value: '', basis: '' } } }).best.metrics, { saving: { value: 1200000, basis: '견적서' } }, '빈 항목은 저장 안 함');
  assert.match(validateBest({ criteria: ['hazard', 'bogus'] }).error, /정해진/);
  assert.deepEqual(validateBest({ criteria: ['hazard', 'hazard', 'tidy'] }).best.criteria, ['hazard', 'tidy']);
  assert.match(validateBest({ title: '  ' }).error, /사례명/);
  assert.match(validateBest({ title: 'x'.repeat(81) }).error, /80자/);
  for (const s of BEST_STATES) assert.ok(BEST_NEXT[s], s);
  for (const tos of Object.values(BEST_NEXT)) assert.ok(!tos.includes('우수사례 승인') && !tos.includes('반려'), '승인·반려는 별도 기능으로만');
  assert.equal(bestTransition('작성 중', '검토 요청'), ''); assert.ok(bestTransition('작성 중', '우수사례 승인')); assert.ok(bestTransition('검토 요청', '보관'));
});

test('7.5-M 후보 사유: 등록 기록의 낱말·입력값에서만(추정 없음)', () => {
  const r = candidateReasons({ approved: true, improveKind: '근본 개선', actualWork: '방호덮개 설치 — 근로자 제안 반영', riskRate: 66.7 });
  const keys = r.map((x) => x.k); for (const k of ['hazard', 'remove', 'newgear', 'worker']) assert.ok(keys.includes(k), k);
  assert.ok(r.some((x) => /66.7%/.test(x.why)));
  assert.deepEqual(candidateReasons({}), [], '기록 없으면 사유 없음');
  assert.ok(!candidateReasons({ approved: true, riskRate: 0 }).some((x) => /점수/.test(x.why)), '감소 없음은 사유 아님');
  assert.ok(candidateReasons({ actualWork: '통로 적재 정리' }).some((x) => x.k === 'tidy'));
});

test('7.5-M AI 추천 정리: 없는 번호·중복·정해지지 않은 기준·숫자 효과 이유 제거', () => {
  const out = cleanAiPicks([{ no: 1, criteria: ['newgear', 'x'], reason: '덮개 설치' }, { no: 1, criteria: ['tidy'], reason: '중복' }, { no: 2, criteria: ['remove'], reason: '비용 300만원 절감' },
    { no: 3, criteria: ['bogus'], reason: '기준 없음' }, { no: 0, criteria: ['env'] }, { no: 9, criteria: ['env'] }, { no: '2.5', criteria: ['env'] }, null], 3);
  assert.deepEqual(out.map((p) => p.no), [1, 2]); assert.deepEqual(out[0].criteria, ['newgear']); assert.match(out[1].reason, /표시하지 않음/);
  assert.match(cleanAiPicks([{ no: 1, criteria: ['env'], reason: '사고 30% 감소' }], 1)[0].reason, /표시하지 않음/);
  assert.deepEqual(cleanAiPicks('not array', 3), []);
});

test('7.5-N 결과물 목록·배치: 12종+우수사례 6종, 용지 5종×1/2/4건 칸이 여백 안·서로 겹치지 않음, 사진 비율 유지', () => {
  assert.deepEqual(OUTPUTS.filter((o) => o.no).map((o) => o.no), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(OUTPUTS.length, 18); assert.ok(OUTPUTS.every((o) => o.formats.length >= 2));
  assert.deepEqual(OUTPUTS.find((o) => o.k === 'sheet').formats.sort(), ['html', 'jpg', 'pdf', 'pptx', 'xlsx', 'zip']);
  assert.deepEqual(Object.keys(LAYOUTS).sort(), ['A3L', 'A4L', 'A4P', 'PPT169', 'PPT43']);
  for (const [k, L] of Object.entries(LAYOUTS)) for (const per of PER_PAGE) {
    const m = 28; const cells = caseGrid(L.w, L.h, { per, margin: m }); assert.equal(cells.length, per, `${k} ${per}`);
    for (const c of cells) {
      assert.ok(c.x >= m - 0.01 && c.y >= m && c.x + c.w <= L.w - m + 0.01 && c.y + c.h <= L.h - m + 0.01, `${k} ${per} 여백 안`);
      const p = cellParts(c); assert.ok(p.before.x + p.before.w <= p.after.x, '개선 전 왼쪽·개선 후 오른쪽'); assert.ok(p.text.y >= p.before.y + p.before.h, '글은 사진 아래');
      assert.ok(p.text.y + p.text.h <= c.y + c.h + 0.01 && p.after.x + p.after.w <= c.x + c.w + 0.01, '칸 안');
    }
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) { const a = cells[i], b = cells[j]; assert.ok(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01, `${k} ${per} 겹침 없음`); }
  }
  for (const [iw, ih] of [[4000, 3000], [1080, 1920], [500, 500]]) { const f = fitBox(iw, ih, 300, 200); assert.ok(Math.abs(f.w / f.h - iw / ih) < 1e-9, '비율 유지'); assert.ok(f.w <= 300.0001 && f.h <= 200.0001 && f.dx >= 0 && f.dy >= 0); }
  assert.equal(maskLabel(0), 'A 사업장'); assert.equal(maskLabel(27), 'B1 사업장');
});

test('7.5-O 교육 흐름: 위험요인 찾기→개선 후 공개 순서·표준 정답 아님·없는 기록은 질문으로·TBM 짧게', () => {
  assert.equal(EDU_MODE_KEYS.length, 8); assert.equal(EDU_KINDS.length, 10);
  const c = { finding: '난간 틈', work: '난간 연결', category: '안전난간 상태', incidents: [{ type: '떨어짐', title: '추락 사례' }] };
  const s = eduFlow(c, EDU_MODE_KEYS);
  const iBefore = s.findIndex((x) => x.which === 'before'); const iAfter = s.findIndex((x) => x.which === 'after');
  assert.ok(iBefore === 0 && iAfter > s.findIndex((x) => x.title === '개선방법 의견 모으기'), '토론 후 개선 후 사진 공개');
  assert.equal(s[0].title, '이 사진에서 위험요인을 찾아보세요'); assert.match(s[0].note, /바로 알려주지 않습니다/);
  assert.ok(s.at(-1).lines.some((l) => /표준 정답이 아닙니다/.test(l)));
  assert.ok(s.some((x) => x.title === '관련 사고사례(등록 자료)'));
  assert.ok(!eduFlow({ ...c, incidents: [] }, EDU_MODE_KEYS).some((x) => /사고사례/.test(x.title)), '사례 없으면 만들지 않음');
  assert.match(s.find((x) => /남은 위험/.test(x.title)).note, /기록이 없어 질문/);
  assert.equal(eduFlow(c, ['find']).filter((x) => x.title === '개선방법 의견 모으기').length, 0, '고르지 않은 모드 제외');
  assert.ok(eduFlow(c, EDU_MODE_KEYS, { kind: 'tbm' }).length <= 4);
  const q = makeQuiz([c, { ...c, category: '끼임 위험요인' }]); assert.equal(q.length, 4);
  for (const x of q) { assert.ok(x.answer >= 1 && x.answer <= x.options.length); assert.equal(new Set(x.options).size, x.options.length, '보기 중복 없음'); }
  assert.equal(q[0].options[q[0].answer - 1], '안전난간 상태'); assert.deepEqual(makeQuiz([c]), makeQuiz([c]), '같은 입력 같은 문제');
  assert.equal(makeQuiz([{ finding: 'x' }]).length, 2, '분류 없으면 분류 문항 없음');
  const w = webtoonScript(c); assert.equal(w.length, 6); assert.match(w[0].text, /가상 인물/); assert.match(w[4].text, /난간 연결/);
});

// ───────── 7.5 6차: Q 비교 정확성 · R 모의 계산 · 비교상황 15종 ─────────
import { normalizeCompare } from '../shared/improve.js';
import { qaStats, cleanQa, cleanReport, polarity, QA_CASES, simulate, simulateAll, SIM_SCALES, compareEstimate, photoKey, budgetUse, EVAL_MIN_DEFAULT } from '../shared/improve6.js';

test('7.5-Q 정확성 집계: 평가자료가 기준 미만이면 정밀도·재현율·정확도를 만들지 않는다', () => {
  const r = (ai, reviewer, verified = true, v = 'c75-1') => ({ ai, reviewer, verified, promptVer: v, model: 'm' });
  const few = qaStats([r('remain', 'remain'), r('improved', 'remain'), r('newHazard', 'improved')], { evalMin: 5 });
  assert.equal(few.total.evalSamples, 3); assert.equal(few.total.enough, false);
  assert.equal(few.total.precision, null); assert.equal(few.total.recall, null); assert.equal(few.total.agreement, null);
  assert.match(few.total.why, /3건 — 기준 5건/);
  // 기준 이상: TP 2(remain·partial), FP 1(newHazard→improved), FN 1(improved→remain), TN 1, AI 보류 1(field → 정밀·재현 제외)
  const rows = [r('remain', 'remain'), r('partial', 'newHazard'), r('newHazard', 'improved'), r('improved', 'remain'), r('improved', 'improved'), r('field', 'remain'),
    r('remain', ''), r('remain', 'field'), r('remain', 'remain', false)];
  const s = qaStats(rows, { evalMin: 6 });
  assert.equal(s.total.compared, 9); assert.equal(s.total.reviewed, 8); assert.equal(s.total.evalSamples, 6, '미검토·보류 판단·평가자료 아님 제외');
  assert.deepEqual(s.total.confusion, { tp: 2, fp: 1, fn: 1, tn: 1, aiHold: 1 });
  assert.equal(s.total.precision, 0.667); assert.equal(s.total.recall, 0.667); assert.equal(s.total.agreement, 0.333, '상태 정확 일치 2/6');
  // 분모 0: 문제 판단이 하나도 없으면 정밀도 null(0%·100%로 만들지 않음)
  const z = qaStats(Array.from({ length: 5 }, () => r('improved', 'improved')), { evalMin: 5 });
  assert.equal(z.total.precision, null); assert.equal(z.total.recall, null); assert.equal(z.total.agreement, 1);
  // 버전별 분리
  const v = qaStats([r('remain', 'remain', true, 'c75-1'), r('remain', 'remain', true, 'c75-2')], { evalMin: 1 });
  assert.equal(v.byVersion.length, 2); assert.ok(v.byVersion.every((x) => x.compared === 1));
  assert.equal(EVAL_MIN_DEFAULT, 20); assert.equal(polarity('field'), 'hold'); assert.equal(polarity('x'), null);
});

test('7.5-Q 담당자 수정·오류신고 검증: 평가자료는 확정 판단과 근거가 있어야 한다', () => {
  assert.deepEqual(cleanQa({ status: 'remain', verified: true }).errors, ['평가자료로 지정하려면 현장 확인 근거(확인 방법·일시 등)를 적으세요.']);
  assert.match(cleanQa({ status: 'field', verified: true, verifyBasis: '현장 확인' }).errors[0], /판단 보류 상태/);
  assert.match(cleanQa({ verified: true, verifyBasis: 'x' }).errors[0], /판단 상태를 고르세요/);
  const ok = cleanQa({ status: 'bogus', falsePositives: [' a ', '', 'b'], misses: 'x', markFixes: [{ label: '덮개', box: [1, 2, 3, 4000] }, { box: [0, 0, 10, 10] }, {}], lawFixes: 'L'.repeat(1500) });
  assert.equal(ok.errors.length, 0); assert.equal(ok.qa.status, '', '없는 상태값은 버림'); assert.deepEqual(ok.qa.falsePositives, ['a', 'b']); assert.deepEqual(ok.qa.misses, []);
  assert.deepEqual(ok.qa.markFixes.map((m) => m.box), [null, [0, 0, 10, 10]], '범위 밖 좌표는 버림'); assert.equal(ok.qa.lawFixes.length, 1000);
  assert.equal(cleanReport({ kind: '없는 종류', text: 'a' }).errors.length, 1); assert.equal(cleanReport({ kind: '누락(있는 위험을 못 찾음)', text: '' }).errors.length, 1);
  assert.equal(cleanReport({ kind: '누락(있는 위험을 못 찾음)', text: '덮개 미설치' }).errors.length, 0);
});

test('7.5-Q 비교상황 15종: 모의 AI 응답에 대해 비교 전 확인·응답 보정이 정해진 동작을 지킨다', () => {
  assert.equal(QA_CASES.length, 15); assert.deepEqual(QA_CASES.map((c) => c.no), Array.from({ length: 15 }, (_, i) => i + 1));
  const P = (o = {}) => ({ hash: 'h' + Math.random(), width: 1600, height: 1200, quality: { brightness: 120, sharpness: 150 }, privacyCheckedAt: 'x', ...o });
  const codes = (b, a, opt) => precheck(b, a, opt).map((c) => `${c.level}:${c.code}`);
  const out = {};
  // 상황별 자료(사진 정보) + 모의 AI 원응답
  const fixtures = {
    same: [[P()], [P()], { status: 'improved', sameTarget: 'same' }],
    angle: [[P()], [P({ width: 900, height: 1600 })], { status: 'field', sameTarget: 'unclear' }],
    different: [[P()], [P()], { status: 'improved', sameTarget: 'different' }],
    duplicate: [[P({ hash: 'same' })], [P({ hash: 'same' })], null],
    light: [[P({ quality: { brightness: 200, sharpness: 150 } })], [P({ quality: { brightness: 60, sharpness: 150 } })], { status: 'field', sameTarget: 'same' }],
    hidden: [[P()], [P()], { status: 'moreData', sameTarget: 'unclear', cannotJudge: ['위험부위가 자재에 가려 보이지 않음'] }],
    temporary: [[P()], [P()], { status: 'partial', sameTarget: 'same', remaining: ['임시 테이프 고정'] }],
    partial: [[P()], [P()], { status: 'partial', sameTarget: 'same' }],
    newHazard: [[P()], [P()], { status: 'improved', sameTarget: 'same', newHazards: [{ name: '전선 노출', fact: '바닥 전선', priority: 'high' }] }],
    blur: [[P({ quality: { brightness: 120, sharpness: 20 } })], [P()], { status: 'moreData', sameTarget: 'unclear' }],
    multi: [[P()], [P()], { status: 'partial', sameTarget: 'same', improved: ['덮개'], remaining: ['방호울'] }],
    order: [[P({ takenAt: '2026-12-10' })], [P({ takenAt: '2026-12-01' })], { status: 'field', sameTarget: 'same' }],
    masked: [[P({ masked: true })], [P({ masked: true })], { status: 'partial', sameTarget: 'same' }],
    internal: [[P()], [P()], { status: 'field', sameTarget: 'same', fieldChecks: ['방호장치 작동 여부'] }],
    onsite: [[P()], [P()], { status: 'bogus-status', sameTarget: 'same' }],
  };
  for (const c of QA_CASES) {
    const [b, a, raw] = fixtures[c.key]; const pc = codes(b, a);
    if (c.guard === 'block') { assert.ok(pc.includes('block:samePhoto'), `${c.no} ${c.label}: 비교 전 차단`); out[c.key] = 'blocked'; continue; }
    const n = normalizeCompare(raw); out[c.key] = n.status;
    assert.ok(c.allowed.includes(n.status), `${c.no} ${c.label}: ${n.status} 은(는) 허용 판단(${c.allowed.join(',')})이 아님`);
    assert.notEqual(n.status, 'done'); assert.ok(!('approved' in n) && !('complete' in n), '완료·승인 필드 없음');
    if (c.key === 'angle') assert.ok(pc.includes('warn:aspect'), '각도(비율) 경고');
    if (c.key === 'light') assert.ok(pc.includes('warn:light'), '밝기 경고');
    if (c.key === 'blur') assert.ok(pc.includes('warn:blur'), '흐림 경고');
    if (c.key === 'order') assert.ok(pc.includes('warn:order'), '촬영일 순서 경고');
    if (c.key === 'masked') assert.ok(pc.includes('info:masked'), '가림 영역 안내');
    if (c.key === 'internal') assert.deepEqual(n.fieldChecks, ['방호장치 작동 여부'], '현장확인 항목 유지');
    if (c.key === 'hidden') assert.equal(n.cannotJudge.length, 1, '판단 불가 사유 유지');
  }
  assert.equal(out.different, 'cannot', '다른 대상 → 비교 불가로 보정'); assert.equal(out.newHazard, 'newHazard', '새 위험 → 새 위험요인 발견으로 보정'); assert.equal(out.onsite, 'field', '알 수 없는 상태 → 현장확인 필요');
});

test('7.5-R 규모별 모의 계산·실행 전 예상: 재사용은 호출에서 빼고, 단가 없으면 금액 없음, 한도 넘는 건은 대기', () => {
  const s = simulate({ photos: 1000, compares: 100, workBytes: 300000, thumbBytes: 20000, reuseRate: 0.1, dailyLimit: 50 });
  assert.equal(s.calls, 900 + 90); assert.equal(s.reused, 110); assert.equal(s.daysAtLimit, 20); assert.equal(s.cost, null, '단가 없음 → 금액 없음');
  assert.equal(s.sendBytes, Math.round((900 * 300000 + 90 * 2 * 300000) * 4 / 3), '비교는 전·후 2장, 축소본만');
  const p = simulate({ photos: 100, reuseRate: 0, prices: { aiPerCall: 2 } }); assert.deepEqual(p.cost, { parts: { ai: 200 }, total: 200 });
  assert.equal(simulate({ photos: 10 }).daysAtLimit, null, '한도 없음');
  const all = simulateAll({}); assert.deepEqual(all.photos.map((x) => x.scale), SIM_SCALES.photos); assert.deepEqual(SIM_SCALES.photos, [100, 1000, 10000]);
  assert.deepEqual(all.compares.map((x) => x.scale), [100, 500, 1000]); assert.deepEqual(all.sites.map((x) => x.scale), [10, 50, 100]);
  assert.equal(all.sites[0].photos, 400); assert.equal(all.sites[0].compares, 100, '사업장 1곳 월 사진 40·비교 10 가정');
  const k = photoKey(['a', 'b'], ['c']);
  const e = compareEstimate([{ id: '1', key: k, lastKey: k, lastVer: 'c75-1' }, { id: '2', key: k, lastKey: k, lastVer: 'c75-0' }, { id: '3', key: 'x' }, { id: '4', key: 'y' }, { id: '5', block: '개인정보 확인 전' }], { promptVer: 'c75-1', userLeft: 2, monthLeft: null });
  assert.deepEqual({ reuse: e.reuse, call: e.call, willRun: e.willRun, wait: e.wait, blocked: e.blocked.length }, { reuse: 1, call: 3, willRun: 2, wait: 1, blocked: 1 }, '지침 버전이 바뀌면 재사용 아님');
  assert.equal(compareEstimate([{ id: 1, key: 'a' }], {}).willRun, 1, '한도 없으면 모두 실행');
  assert.equal(budgetUse(50, 200), 25); assert.equal(budgetUse(null, 200), null); assert.equal(budgetUse(50, null), null);
});
