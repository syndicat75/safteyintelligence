// 7.5단계 순수 규칙 시험(에뮬레이터 불필요): 상태 전환표 전수, 비교 전 확인(해상도·비율·밝기·흐림), 적정성 답 집계, 위험성 점수 개선효과.
import test from 'node:test';
import assert from 'node:assert/strict';
import { IMP_STATES, IMP_NEXT, IMP_SITE_STATES, transitionError, nextStates, precheck, adequacySummary, ADEQ_QUESTIONS, riskEffect } from '../shared/improve.js';
import { calcRow } from '../shared/raSheet.js';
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
