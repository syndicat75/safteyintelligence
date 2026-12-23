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

import { todayBoard, TODAY_SECTIONS } from '../shared/today.js';
import { nextRepeatDue, seasonTopics } from '../shared/seasonRisk.js';
test('5-B 업무총괄센터: 이번 달·다음 달·계절 참고·완료 후 확인·반복 다음 회차·새로 발견', () => {
  const today = '2026-12-23';
  const T = (id, data, extra = {}) => ({ id, code: 'TSK-' + id, type: 'task', data, updatedAt: '2026-12-20T00:00:00Z', ...extra });
  const recs = {
    task: [
      T(1, { title: '월말 점검', status: '진행 중', dueAt: '2026-12-30' }),
      T(2, { title: '1월 교육', status: '미착수', dueAt: '2027-01-15' }),
      T(3, { title: '정기 점검', status: '완료', dueAt: '2026-12-01', doneAt: '2026-12-02', repeat: '매월' }),
      T(4, { title: '검토 요청 업무', status: '검토 요청', dueAt: '2026-12-26' }),
      T(5, { title: '분기 점검', status: '완료', dueAt: '2026-10-01', doneAt: '2026-10-01', repeat: '분기', finalAt: '2026-10-02' }),
      T(6, { title: '분기 점검', status: '미착수', dueAt: '2027-01-01' }), // 다음 회차 이미 있음
    ],
    incident: [{ id: 9, code: 'INC-9', type: 'incident', data: { title: '한파 속 결빙 미끄러짐 사례', summary: '' } }],
    law: [{ id: 10, code: 'LAW-10', type: 'law', data: { title: '[가상] 개정 고시', effectiveAt: '2027-01-10' } }],
  };
  const list = (t) => recs[t] || [];
  const r = [{ key: 'k1', status: '미처리', p: 'P3', cats: [], aiDate: '2026-12-22' }, { key: 'k2', status: '미처리', p: 'P3', cats: [], aiDate: '2026-12-01' }];
  const b = todayBoard({ list, recs: r, today });
  for (const k of ['newFound', 'month', 'nextMonth', 'season', 'afterDone']) assert.ok(TODAY_SECTIONS.some(([x]) => x === k), k);
  assert.deepEqual(b.sections.newFound.map((x) => x.rec.key), ['k1']);
  assert.ok(b.sections.month.some((x) => x.rec.id === 1) && b.sections.month.some((x) => x.rec.id === 4));
  assert.ok(b.sections.nextMonth.some((x) => x.rec.id === 2) && b.sections.nextMonth.some((x) => x.rec.id === 10 && x.extra === '시행'));
  const cold = b.sections.season.find((x) => x.topic.key === 'cold');
  assert.ok(cold && cold.hits.some((h) => h.id === 9), '12월 한파 주제에 등록 사례 연결');
  assert.ok(!b.sections.season.some((x) => x.topic.key === 'heat'), '12월에 폭염 없음');
  const ad = b.sections.afterDone;
  assert.ok(ad.some((x) => x.kind === 'record' && x.rec.id === 4), '검토 요청');
  assert.ok(ad.some((x) => x.kind === 'record' && x.rec.id === 3 && x.extra === '최종 확인 전'));
  assert.ok(ad.some((x) => x.kind === 'repeat' && x.rec.id === 3 && x.nextDue === '2027-01-01'), '매월 반복 다음 회차');
  assert.ok(!ad.some((x) => x.kind === 'repeat' && x.rec.id === 5), '다음 회차가 이미 있으면 표시 안 함');
  assert.equal(nextRepeatDue('2026-12-01', '매월', '2026-12-15'), null, '반복 종료일 이후 없음');
  assert.equal(nextRepeatDue('2026-12-01', '반복 안 함'), null);
  assert.equal(seasonTopics('2026-07-01').some((t) => t.key === 'heat'), true);
});

import { classifyDomain, resolveDomain, DOMAINS } from '../shared/assistantDomains.js';
test('5-C 분야 분류: 12개 분야, 동점·무관 질문은 일반, 직접 고른 분야만 검색 범위 적용', () => {
  assert.equal(DOMAINS.length, 12);
  assert.equal(classifyDomain('컨베이어 끼임 사고 사례').key, 'incident');
  assert.equal(classifyDomain('MSDS 물질안전보건자료 비치').key, 'chem');
  assert.equal(classifyDomain('위험성평가 감소대책 작성').key, 'ra');
  assert.equal(classifyDomain('오늘 날씨').key, 'general');
  const auto = resolveDomain('지게차 방호장치', 'auto');
  assert.equal(auto.key, 'equip'); assert.equal(auto.auto, true); assert.deepEqual(auto.sources, [], '자동 분류는 범위를 좁히지 않음');
  const pick = resolveDomain('아무 질문', 'law');
  assert.equal(pick.auto, false); assert.ok(pick.sources.includes('law_current'));
  for (const d of DOMAINS) assert.ok(d.checks.length >= 2 && d.words.length >= 3, d.key);
});

import { relatedBundle } from '../shared/knowledge.js';
test('5-D 관련 자료 묶음: 이유 표시, 업종만 같으면 제외, 이미 연결·숨김·예시 제외', () => {
  const R = (id, type, data, extra = {}) => ({ id, code: `${type}-${id}`, type, data, ...extra });
  const base = R(1, 'law_change', { title: '컨베이어 방호장치 기준 개정', lawName: '산업안전보건기준에 관한 규칙', industries: ['레미콘'], relatedHidden: [6] });
  const all = [
    base,
    R(2, 'incident', { title: '레미콘 공장 컨베이어 방호장치 미설치 끼임', industries: ['레미콘'] }),
    R(3, 'task', { title: '방호장치 점검', relatedLaw: '산업안전보건기준에 관한 규칙' }),
    R(4, 'incident', { title: '석산 발파 사고', industries: ['레미콘'] }), // 업종만 같음
    R(5, 'content', { title: '컨베이어 방호장치 교육' }), // 이미 연결
    R(6, 'incident', { title: '컨베이어 방호장치 사고 사례' }), // 숨김
    R(7, 'incident', { title: '컨베이어 방호장치 [DEMO]' }, { demo: true }),
  ];
  const b = relatedBundle(base, all, new Set([5]));
  const ids = b.groups.flatMap((g) => g.items.map((x) => x.rec.id));
  assert.deepEqual(ids.sort(), [2, 3]);
  const inc = b.groups.find((g) => g.key === 'incident').items[0];
  assert.ok(inc.reasons.some((r) => r.startsWith('제목 공통어')) && inc.reasons.includes('같은 업종'));
  assert.ok(b.groups.find((g) => g.key === 'task').items[0].reasons.some((r) => r.startsWith('같은 법령')));
  assert.equal(b.hiddenCount, 1);
});

import { trackOf, lineDiff, followThread } from '../shared/infoTrack.js';
test('5-E 모니터링 추적: 상태 표시(저장값 우선), 변경 부분만, 같은 주제 흐름', () => {
  assert.deepEqual(trackOf({ data: { track: '대응 필요' } }), { status: '대응 필요', derived: false });
  assert.equal(trackOf({ data: { status: '제외' } }).status, '관련 없음');
  assert.equal(trackOf({ data: { reviewStatus: '지속 모니터링' } }).status, '후속 확인');
  assert.equal(trackOf({ data: {} }).derived, true);
  const d = lineDiff('잠금장치를 설치한다. 정비 전 전원을 차단한다.', '잠금장치를 설치한다. 정비 전 전원을 차단하고 표지를 부착한다.');
  assert.deepEqual(d.removed, ['정비 전 전원을 차단한다.']); assert.deepEqual(d.added, ['정비 전 전원을 차단하고 표지를 부착한다.']);
  assert.ok(lineDiff('', 'x'.repeat(500)).added[0].length === 200);
  const R = (id, title, date, src = 'A') => ({ id, code: 'INB-' + id, type: 'inbox', data: { title, publishedAt: date, source: src } });
  const base = R(1, '레미콘 믹서트럭 끼임 사고 예방 대책 발표', '2026-12-01');
  const all = [base, R(2, '레미콘 믹서트럭 끼임 사고 예방 대책 후속 점검 결과', '2026-12-15'), R(3, '레미콘 믹서트럭 정비', '2026-12-10', 'B'), R(4, '레미콘 믹서트럭 점검', '2026-12-11')];
  const th = followThread(base, all);
  assert.deepEqual(th.map((x) => x.rec.id), [4, 2]);
  assert.equal(th.find((x) => x.rec.id === 2).after, true);
});

import { DOC_FORMATS, formatOf } from '../shared/docFormats.js';
import { SUPPORTED, extractText } from '../server/extract.js';
test('5-P 지원 형식 표가 서버 추출 처리와 일치(가짜 지원 표시 없음)', async () => {
  for (const f of DOC_FORMATS.filter((x) => x.status === '자동 추출')) for (const e of f.ext) assert.ok(SUPPORTED[e], `서버 지원 ${e}`);
  const r = await extractText(Buffer.from('x'), 'a.jpg'); assert.equal(r.status, 'OCR 필요');
  const o = await extractText(Buffer.from('x'), 'a.doc'); assert.equal(o.status, '변환 필요');
  assert.equal(formatOf('규정.HWPX').label, '한글 HWPX'); assert.equal(formatOf('a.zip'), null);
  const t = await extractText(Buffer.from('제1조(목적) 이 규정은 안전을 위한다.'), 'a.txt'); assert.ok(t.chars > 0 && t.units.some((u) => String(u.loc).includes('제1조')), JSON.stringify(t.units).slice(0, 200));
});

import { oblGuard, draftsFromLawChange, oblSummary } from '../shared/obligation.js';
test('5-F 법규 이행 규칙: 근거 법령 필수, 사업장 없으면 확정 불가, 확인 완료는 관리자만, 완료 후 변경 제한', () => {
  assert.match(oblGuard(null, { title: 'x', status: '적용 여부 검토 필요' }), /근거 법령/);
  assert.match(oblGuard(null, { lawName: '산업안전보건법', status: '적용 대상' }), /사업장/);
  assert.equal(oblGuard(null, { lawName: '산업안전보건법', status: '자료 확인 필요' }), '');
  assert.match(oblGuard({ lawName: 'a', status: '이행 확인 요청', site: 1 }, { lawName: 'a', status: '이행 확인 완료', site: 1 }), /관리자/);
  const done = { lawName: 'a', status: '이행 확인 완료', site: 1, action: 'x' };
  assert.match(oblGuard(done, { ...done, action: 'y' }), /재검토/);
  assert.match(oblGuard(done, { ...done, status: '진행 중' }), /재검토 필요/);
  assert.equal(oblGuard(done, { ...done, status: '재검토 필요' }), '');
  assert.deepEqual(draftsFromLawChange({ id: 5, data: { title: 't' } }), [], '법령명 없으면 초안 없음');
  const one = draftsFromLawChange({ id: 5, data: { title: '[가상] 개정' } }, '산업안전보건법');
  assert.equal(one.length, 1); assert.equal(one[0].status, '자료 확인 필요'); assert.equal(one[0].article, '');
  const two = draftsFromLawChange({ id: 5, data: { title: '[가상] 개정', targetSites: [1, 2], article: '제36조' } }, '산업안전보건법');
  assert.deepEqual(two.map((x) => [x.site, x.status, x.article]), [[1, '적용 여부 검토 필요', '제36조'], [2, '적용 여부 검토 필요', '제36조']]);
  const s = oblSummary([{ data: { status: '진행 중', site: 1, dueAt: '2026-12-01' } }, { data: { status: '이행 확인 완료', site: 1, dueAt: '2026-12-01', article: '제1조' } }], '2026-12-23');
  assert.equal(s.overdue, 1); assert.equal(s.noArticle, 1); assert.deepEqual(s.bySite[1], { total: 2, done: 1, late: 1 });
});

import { incidentTrend, comparePeriods } from '../shared/incidentTrend.js';
test('5-G 사고 동향: 기간·유형 집계, 표본 30건 미만 추세 판단 안 함, 비교는 두 기간 10건 이상만, 비율 없음', () => {
  const mk = (i, date, extra = {}) => ({ id: i, data: { occurredAt: date, accidentType: i % 2 ? '끼임' : '떨어짐', industries: ['레미콘'], ...extra } });
  const list = [...Array(12)].map((_, i) => mk(i, `2026-0${(i % 9) + 1}-10`)).concat([mk(100, '', {}), mk(101, '2026-05-01', { industries: ['석산'] }), { id: 102, demo: true, data: { occurredAt: '2026-05-01' } }]);
  const t = incidentTrend(list, { from: '2026-01-01', to: '2026-12-31', industry: '레미콘' });
  assert.equal(t.n, 12); assert.equal(t.trendAllowed, false); assert.equal(t.noDate, 1);
  assert.ok(t.limits.some((l) => /재해율/.test(l)) && t.limits.some((l) => /30건 미만/.test(l)));
  assert.deepEqual(t.byType.map((x) => x.key).sort(), ['끼임', '떨어짐']);
  assert.equal(t.periods[0].key, '2026-01');
  assert.equal(JSON.stringify(t).includes('%'), false, '비율 표시 없음');
  const c = comparePeriods(list, { from: '2025-01-01', to: '2025-12-31' }, { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(c.allowed, false); assert.equal(c.diff, null);
  const big = [...Array(40)].map((_, i) => mk(i, i < 15 ? '2025-03-01' : '2026-03-01'));
  const c2 = comparePeriods(big, { from: '2025-01-01', to: '2025-12-31' }, { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(c2.allowed, true); assert.equal(c2.diff, 10);
  assert.equal(incidentTrend(big, {}).trendAllowed, true);
});
