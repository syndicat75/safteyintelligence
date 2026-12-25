// 7.5단계 순수 규칙 시험(에뮬레이터 불필요): 상태 전환표 전수, 비교 전 확인(해상도·비율·밝기·흐림), 적정성 답 집계, 위험성 점수 개선효과.
import test from 'node:test';
import assert from 'node:assert/strict';
import { IMP_STATES, IMP_NEXT, IMP_SITE_STATES, transitionError, nextStates, precheck, adequacySummary, ADEQ_QUESTIONS, riskEffect } from '../shared/improve.js';
import { calcRow } from '../shared/raSheet.js';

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
