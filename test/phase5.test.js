// 5단계 규칙 단위 시험(에뮬레이터 불필요, AI 호출 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lawNames, unknownLaws, qualityStats } from '../shared/citeCheck.js';
import { validateAiAnswer } from '../server/assistant.js';

test('5-R 법령명 추출: 일반 낱말(방법·공법)은 법령으로 보지 않고 약칭은 정식 명칭으로 확인', () => {
  assert.deepEqual(lawNames('작업방법과 공법을 개선'), []);
  assert.deepEqual(lawNames('산업안전보건법 제36조에 따라'), ['산업안전보건법']);
  assert.deepEqual(unknownLaws('산안법 제36조', '산업안전보건법 제36조'), []);
  assert.deepEqual(unknownLaws('근로기준법에 따른 휴게', '산업안전보건법'), ['근로기준법']);
});

test('5-R 가상 정답 검증 세트: 근거에 없는 법령명·조문·날짜·근거 미표시·지시문은 빠지고 나머지는 남는다', () => {
  const g = JSON.parse(fs.readFileSync(new URL('./fixtures/ai-golden.json', import.meta.url)));
  const sentMap = new Map(Object.entries(g.sources));
  for (const c of g.cases) {
    const data = { [c.part]: [{ text: c.text, refs: c.refs }] };
    const v = validateAiAnswer(data, sentMap);
    const kept = (v.ai[c.part] || []).length === 1;
    assert.equal(kept, c.keep, `${c.id} ${c.text} → ${kept ? '남음' : '빠짐'} (사유 ${v.reasons.join(',')})`);
    if (!c.keep && c.why) assert.ok(v.reasons.includes(c.why), `${c.id} 사유 ${c.why} 기대, 실제 ${v.reasons.join(',')}`);
  }
});

test('5-R 품질 통계: 기록에서 계산, 기록 없으면 비율 없음(0% 아님)', () => {
  assert.equal(qualityStats([], []).failRate, null);
  const s = qualityStats([{ kept: 3, dropped: 1, reasons: ['자료에 없는 법령명'] }, { failed: true }, { kept: 4, cached: true }], [{ kind: '오류 신고', status: '검토 대기' }, { kind: '도움됨' }]);
  assert.equal(s.answers, 3); assert.equal(s.failRate, 33.3); assert.equal(s.reuseRate, 33.3); assert.equal(s.dropRate, 12.5);
  assert.equal(s.feedback.report, 1); assert.equal(s.feedback.open, 1); assert.equal(s.reasons['자료에 없는 법령명'], 1);
});

import { featureUsage, spikeAlerts } from '../shared/aiFeatureUsage.js';
test('5-S 기능별 사용량·급증 경고: 집계 필드 제외, 직전 기록 3일 미만이면 판단 안 함', () => {
  const days = [
    { date: '2026-12-16', calls: 5, auto: 5, tokensIn: 900 }, { date: '2026-12-17', calls: 6, auto: 4, assistant: 2 },
    { date: '2026-12-18', calls: 4, auto: 4 }, { date: '2026-12-19', calls: 40, auto: 5, assistant: 35, models: { x: { calls: 40 } } },
  ];
  const w = featureUsage(days, 7);
  assert.deepEqual(w.map((x) => x.kind), ['assistant', 'auto']);
  assert.equal(w[0].calls, 37); assert.equal(w[0].label, '업무비서 AI 답변');
  const sp = spikeAlerts(days, '2026-12-19');
  assert.deepEqual(sp.map((x) => x.kind).sort(), ['assistant', 'calls']);
  assert.deepEqual(spikeAlerts(days.slice(2), '2026-12-19'), [], '직전 1일뿐이면 경고하지 않음');
  assert.deepEqual(spikeAlerts(days, '2026-12-20'), [], '오늘 기록 없으면 없음');
});
