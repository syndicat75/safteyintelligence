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

import { calcRow, reviewSheet, parseBands, normalizeRows } from '../shared/raSheet.js';
test('5-H 위험성평가 작업표: 입력값으로만 계산, 사내 기준 없으면 등급 없음, 검토 6종, 참여 기록 미작성', () => {
  assert.deepEqual(parseBands('1-4:낮음, 5-9:보통, 10-25:높음').map((b) => b.label), ['낮음', '보통', '높음']);
  assert.deepEqual(parseBands('엉터리'), []);
  const sheet = { method: '빈도·강도법', freqMax: 5, sevMax: 5, bands: '1-4:낮음, 5-9:보통, 10-25:높음' };
  assert.deepEqual(calcRow({ freq: 3, sev: 4, freqAfter: 1, sevAfter: 4 }, sheet), { risk: 12, riskAfter: 4, level: '높음', levelAfter: '낮음', errors: [] });
  const noBand = calcRow({ freq: 3, sev: 4 }, { ...sheet, bands: '' });
  assert.equal(noBand.risk, 12); assert.equal(noBand.level, '', '사내 기준 없으면 등급 없음');
  assert.match(calcRow({ freq: 7, sev: 2 }, sheet).errors[0], /빈도는 1~5/);
  assert.equal(calcRow({ freq: 7, sev: 2 }, sheet).risk, null, '오류 시 점수 만들지 않음');
  assert.match(calcRow({ freq: 1, sev: 1 }, { method: '빈도·강도법' }).errors[0], /척도/);
  assert.equal(calcRow({}, sheet).risk, null, '빈칸이면 점수 없음');
  const rows = [
    { process: '믹서 청소', hazard: '회전체 끼임', freq: 4, sev: 4, measures: '', owner: '', dueAt: '' },
    { process: '상차', hazard: '추락', freq: 3, sev: 3, measures: '안전교육 실시', owner: 'A', dueAt: '2027-01-10' },
    { process: '', hazard: '', freq: 2, sev: 2, measures: '짧음', freqAfter: 3, sevAfter: 3, owner: 'B', dueAt: '2027-01-10' },
    { process: '정비', hazard: '감전', freq: 2, sev: 5, risk: 99, measures: '분전반 잠금장치(LOTO) 설치 및 작업 전 검전기 확인', owner: 'C', dueAt: '2027-01-10', doneAt: '' },
  ];
  const r = reviewSheet(sheet, rows);
  const kinds = new Set(r.issues.map((x) => x.kind));
  for (const k of ['누락', '형식적 문구', '대책 구체성', '계산 오류', '전후 논리', '참여 기록']) assert.ok(kinds.has(k), k);
  assert.ok(r.issues.some((x) => x.row === 1 && /감소대책이 없습니다/.test(x.msg)));
  assert.ok(r.issues.some((x) => x.row === 3 && /개선 전보다 높/.test(x.msg)));
  assert.ok(r.issues.some((x) => x.row === 4 && /99/.test(x.msg)));
  assert.equal(reviewSheet({ ...sheet, participants: '[가상] 기록' }, []).issues.some((x) => x.kind === '참여 기록'), false);
  const n = normalizeRows([{ freq: 2, sev: 3, risk: 99 }], sheet);
  assert.equal(n[0].risk, 6, '저장 시 계산값으로 덮어씀');
  const g3 = reviewSheet({ method: '3단계 판단법', participants: 'x' }, [{ process: 'a', hazard: 'b', grade3: '상', grade3After: '상', measures: '' }]);
  assert.ok(g3.issues.some((x) => /감소대책이 없습니다/.test(x.msg)));
});

import { siteReadiness } from '../shared/certReadiness.js';
test('5-I 사업장별 준비 비교: 건수·누락만, 점수·순위·합격 가능성 없음, 자료 없으면 미등록 표시', () => {
  const sites = [{ id: 1, data: { name: '[가상] A' } }, { id: 2, data: { name: '[가상] B' } }];
  const lists = {
    cert: [{ id: 10, data: { site: 1, title: '재인정', status: '준비 중', auditAt: '2027-02-01' } }],
    mock: [{ id: 20, createdAt: '2026-12-01', data: { site: 1, mockAt: '2026-12-01', items: [{ no: 1, item: 'x', required: true, met: '미충족', points: null }, { no: 2, item: 'y', met: '충족', aiStatus: '증빙 부족', points: null }] } }],
    certdoc: [{ id: 30, data: { site: 1, status: '미등록' } }, { id: 31, data: { site: 1, status: '등록 완료' } }],
    ra: [{ id: 40, data: { site: 1, raMethod: '3단계 판단법', sheetRows: [{ process: 'a', hazard: 'b', grade3: '상', measures: '' }] } }],
    obligation: [{ id: 50, data: { site: 1, lawName: 'x', status: '진행 중', dueAt: '2026-12-01' } }],
    criteria: [],
  };
  const [a, b] = siteReadiness(sites, lists, '2026-12-23');
  assert.equal(a.dday, 40); assert.equal(a.requiredUnmet, 1); assert.equal(a.evidenceShort, 1); assert.equal(a.docsDone, 1); assert.equal(a.docsTotal, 2);
  assert.equal(a.raSheets, 1); assert.ok(a.raIssues >= 2); assert.equal(a.raNoPart, 1); assert.equal(a.oblLate, 1);
  assert.ok(a.gaps.some((g) => /참여 기록/.test(g)) && a.gaps.some((g) => /기한 경과/.test(g)));
  assert.ok(b.gaps.includes('인정·재인정 심사 미등록')); assert.equal(b.requiredUnmet, null);
  for (const k of Object.keys(a)) assert.ok(!/score|rank|rate|prob/i.test(k), `점수류 필드 없음: ${k}`);
});

import { quizFromSlides, handoutHtml } from '../shared/eduHandout.js';
import { fitCuts, sanitizeSpec } from '../shared/creative.js';
test('5-J 퀴즈·정답지·유인물: 근거 문장으로만, 정답 별도 쪽, 이수 기록 아님', () => {
  const slides = [
    { block: 'title', title: '[가상] 교육', bullets: [] },
    { block: 'rules', title: '안전수칙', bullets: ['믹서 내부 청소 전 전원을 차단하고 잠금장치를 설치한다', '회전체 정지를 확인한 후 작업한다', '(담당자 작성 필요)'] },
    { block: 'checkpoint', title: '점검 포인트', bullets: ['방호덮개 설치 상태 확인'] },
    { block: 'rules', title: '빈 슬라이드', needsInput: true, bullets: ['근거 없음 문장입니다 이것은'] },
  ];
  const q = quizFromSlides(slides);
  assert.equal(q.items.length, 3);
  assert.equal(q.items[0].type, 'O/X'); assert.equal(q.items[0].answer, 'O');
  const blank = q.items[1]; assert.equal(blank.type, '빈칸'); assert.ok(blank.q.includes('(        )'));
  assert.ok('회전체 정지를 확인한 후 작업한다'.includes(blank.answer) && blank.answer.length >= 2, '정답은 지운 낱말');
  assert.ok(!q.items.some((x) => /근거 없음/.test(x.q)), '작성 필요 슬라이드 제외');
  const h = handoutHtml({ title: '[가상] 교육' }, slides, q);
  assert.ok(h.startsWith('<!DOCTYPE html>') && /퀴즈 정답\(강사용\)/.test(h) && /class="brk"/.test(h));
  assert.ok(/이수 기록이 아닙니다/.test(h)); assert.ok(!/서명:/.test(h));
  assert.equal(quizFromSlides([]).items.length, 0);
  assert.ok(!/<script/i.test(handoutHtml({ title: '<script>x</script>' }, [], { items: [], note: '' })), '제목 이스케이프');
});
test('5-K 웹툰 컷 수 4·6·8·10·12: 흐름 유지(첫·마지막 컷 보존), 늘어난 컷은 작성 필요, 12컷까지 저장', () => {
  const base = ['상황', '위험', '사고', '방법', '마무리'].map((x) => ({ scene: x, narration: '', lines: [] }));
  for (const n of [4, 6, 8, 10, 12]) { const c = fitCuts(base, n); assert.equal(c.length, n); assert.equal(c[0].scene, '상황'); assert.equal(c[n - 1].scene, '마무리'); }
  assert.ok(fitCuts(base, 8).filter((c) => /담당자 작성 필요/.test(c.scene)).length === 3);
  assert.equal(fitCuts(base, 7).length, 5, '허용되지 않은 컷 수는 그대로');
  assert.equal(sanitizeSpec('웹툰', { cuts: fitCuts(base, 12) }).cuts.length, 12);
});

import { cleanRule, matchRecords, planRun, pruneKeys } from '../shared/automation.js';
test('5-L 자동화 규칙: 검증(조건 필수·날짜 연산·외부 동작 없음)·대상 일치·중복 방지·한도', () => {
  const fieldsOf = () => [{ key: 'status', label: '상태', type: 'select' }, { key: 'dueAt', label: '기한', type: 'date' }, { key: 'title', label: '제목', type: 'text' }];
  assert.match(cleanRule({}, fieldsOf).error, /이름/);
  assert.match(cleanRule({ name: 'a', target: { type: 'task', where: [] }, action: { kind: 'notify' } }, fieldsOf).error, /조건을 1개 이상/);
  assert.match(cleanRule({ name: 'a', target: { type: 'task', where: [{ field: 'title', op: 'overdue' }] }, action: { kind: 'notify' } }, fieldsOf).error, /날짜 항목/);
  assert.match(cleanRule({ name: 'a', target: { type: 'task', where: [{ field: 'status', op: 'eq', value: 'x' }] }, action: { kind: 'email' } }, fieldsOf).error, /동작/);
  assert.match(cleanRule({ name: 'a', target: { type: 'user', where: [] } }, fieldsOf).error, /대상/);
  const c = cleanRule({ name: '기한 임박', target: { type: 'task', where: [{ field: 'dueAt', op: 'dueWithin', value: '7' }, { field: 'status', op: 'in', value: '미착수,진행 중' }] }, action: { kind: 'notify', to: 'nobody' }, maxPerRun: 999 }, fieldsOf);
  assert.equal(c.rule.maxPerRun, 50); assert.equal(c.rule.action.to, 'owner'); assert.equal(c.rule.target.where[0].value, 7); assert.equal('enabled' in c.rule, false);
  const recs = [
    { id: 1, type: 'task', data: { dueAt: '2026-12-25', status: '미착수' } },
    { id: 2, type: 'task', data: { dueAt: '2026-12-25', status: '완료' } },
    { id: 3, type: 'task', data: { dueAt: '2027-02-01', status: '미착수' } },
    { id: 4, type: 'task', demo: true, data: { dueAt: '2026-12-24', status: '미착수' } },
    { id: 5, type: 'task', data: { dueAt: '2026-12-24', status: '진행 중' } },
    { id: 6, type: 'task', data: { dueAt: '2026-12-26', status: '진행 중' } },
  ];
  const m = matchRecords(c.rule, recs, '2026-12-23');
  assert.deepEqual(m.map((r) => r.id), [1, 5, 6]);
  const p = planRun({ ...c.rule, maxPerRun: 1 }, m, { 5: '2026-12-20' }, '2026-12-23');
  assert.deepEqual(p.plan.map((x) => x.recordId), [1]); assert.equal(p.dedup, 1); assert.equal(p.overLimit, 1);
  assert.equal(planRun(c.rule, m, { 5: '2026-12-01' }, '2026-12-23').dedup, 0, '중복 방지 기간 지나면 다시 대상');
  assert.deepEqual(Object.keys(pruneKeys({ a: '2025-01-01', b: '2026-12-01' }, '2026-12-23')), ['b']);
});

import { yearSummary, scheduleConflicts } from '../shared/calendarPlus.js';
test('5-M 캘린더: 연간 월별 건수·기한 초과, 같은 날·같은 사업장 주요 일정 겹침만 표시(완료·기간 밖 제외)', () => {
  const ev = [
    { key: 'a', date: '2027-03-02', kind: '인정·재인정심사', state: '', rec: { id: 1, data: { site: 7 } } },
    { key: 'b', date: '2027-03-02', kind: '법정 기한', state: '', rec: { id: 2, data: { site: 7 } } },
    { key: 'c', date: '2027-03-02', kind: '교육 준비', state: '', rec: { id: 3, data: { site: 8 } } },
    { key: 'd', date: '2027-03-05', kind: '특별점검', state: '완료', rec: { id: 4, data: { site: 7 } } },
    { key: 'e', date: '2027-03-05', kind: '특별점검', state: '', rec: { id: 5, data: { site: 7 } } },
    { key: 'f', date: '2027-03-02', kind: '월간 보고서 작성', state: '' },
    { key: 'g', date: '2027-01-10', kind: '법정 기한', state: '기한 초과', rec: { id: 6, data: {} } },
    { key: 'h', date: '2027-03-02', kind: '법정 기한', state: '', rec: { id: 1, data: { site: 7 } } },
  ];
  const y = yearSummary(ev, '2027');
  assert.equal(y.length, 12); assert.equal(y[2].total, 7); assert.equal(y[0].over, 1); assert.equal(y[2].kinds['법정 기한'], 2);
  const c = scheduleConflicts(ev, { from: '2027-03-01', to: '2027-03-31' });
  assert.equal(c.length, 1); assert.equal(c[0].date, '2027-03-02'); assert.equal(String(c[0].site), '7');
  assert.equal(c[0].items.length, 3, '같은 자료 두 일정도 목록에는 표시, 자료 2건 이상일 때만 겹침');
  assert.equal(scheduleConflicts(ev, { from: '2027-04-01' }).length, 0);
});

import { excludeFilter } from '../shared/personal.js';
test('5-O 개인 제외 설정: 키워드(대소문자 무관·2자 이상)·기관 일치 자료만 빼고 원본은 그대로', () => {
  const items = [{ pid: 'a', title: '건설현장 추락 사고', agency: '고용노동부' }, { pid: 'b', title: '레미콘 믹서트럭 끼임', agency: '안전보건공단' }, { pid: 'c', title: 'Crane 점검', tags: ['CRANE'], agency: '기타' }];
  assert.equal(excludeFilter({})(items[0]), true);
  const f = excludeFilter({ excludeKeywords: ['건설현장', 'crane', '끼'], excludeAgencies: ['안전보건공단'] });
  assert.deepEqual(items.filter(f).map((x) => x.pid), [], '키워드·기관으로 모두 제외');
  assert.deepEqual(items.filter(excludeFilter({ excludeKeywords: ['끼'] })).map((x) => x.pid), ['a', 'b', 'c'], '1글자 키워드는 무시');
  assert.equal(items.length, 3);
});

import { findLocations } from '../shared/docFormats.js';
test('5-P 문서 내 위치: 이미 추출한 본문에서 질문 낱말 위치·발췌, 많이 일치한 순, 낱말 없으면 빈 목록', () => {
  const units = [{ loc: '3쪽', text: '컨베이어 청소 작업 전에는 반드시 전원을 차단한다.' }, { loc: '제5조', text: '컨베이어 정비 시 잠금장치를 설치하고 전원 차단을 확인한다.' }, { loc: '7쪽', text: '보호구 지급 기준' }];
  const r = findLocations(units, ['컨베이어', '잠금장치', '전원']);
  assert.deepEqual(r.map((x) => x.loc), ['제5조', '3쪽']);
  assert.ok(r[0].snippet.includes('컨베이어'));
  assert.deepEqual(findLocations(units, ['x']), [], '1글자 낱말 무시');
  assert.deepEqual(findLocations(units, ['없는말']), []);
  assert.equal(findLocations([{ text: '긴 '.repeat(200) + '컨베이어' }], ['컨베이어'])[0].loc, '위치 정보 없음');
});

import { linesOf } from '../shared/ppt.js';
test('5-T 교육 PPT 문장 정리: 목록 번호·기호만 지우고 문장 앞 숫자(2인 1조, 1.5m)는 유지', () => {
  assert.deepEqual(linesOf('청소 전 운전 정지\n2인 1조 작업\n1.5m 이상 거리 유지'), ['청소 전 운전 정지', '2인 1조 작업', '1.5m 이상 거리 유지']);
  assert.deepEqual(linesOf('1. 운전 정지\n2) 잠금장치 부착\n- 표지 부착\n• 2인 1조'), ['운전 정지', '잠금장치 부착', '표지 부착', '2인 1조']);
});

import { occurredFromText, occurredFromTitleCode, accidentTypeFromTitle, accidentTypeFromText, accidentTypeHint, fillPatch } from '../shared/incidentFill.js';
test('사고사례 보완 규칙: 원문 날짜·연월만, 가린 일자·미래·여러 날짜는 단정 안 함', () => {
  assert.equal(occurredFromText('2025.01.25.(토) 07:35경 원주시').date, '2025-01-25');
  assert.equal(occurredFromText("'26.11.3. 사고 속보").date, '2026-11-03');
  assert.deepEqual([occurredFromText('2021년 3월 공장에서').date, occurredFromText('2021년 3월 공장에서').month], ['', '2021-03']);
  assert.equal(occurredFromText('2024. 10. 00.( ) 06:51 채석장').month, '2024-10', '가린 일자는 연·월만');
  assert.equal(occurredFromText('2006년 11월 ○일 경남').month, '2006-11');
  assert.equal(occurredFromText('2030년 1월 5일 예정', { notAfter: '2026-12-23' }).date, '', '게시일 이후 날짜는 버림');
  const two = occurredFromText('2020년 1월 2일 발생, 2020년 3월 4일 송치');
  assert.equal(two.date, ''); assert.match(two.basis, /단정하지 않음/);
  assert.equal(occurredFromText('사고 개요만 있음').basis, '원문에 발생 시점 없음');
});
test('사고사례 보완 규칙: 재해 유형은 표현 1종일 때만, 원인·대책 문구와 화상 단독은 근거로 쓰지 않음', () => {
  assert.equal(accidentTypeFromText('벨트컨베이어에 왼팔이 말림'), '끼임');
  assert.equal(accidentTypeFromText('후진하는 덤프트럭에 깔려 사망'), '깔림·뒤집힘');
  assert.equal(accidentTypeFromText('바닥에 깔린 파쇄 광석이 침하되어 매몰'), '', "'깔린'(놓인)은 근거 아님");
  assert.equal(accidentTypeFromText('호퍼에 추락하여 스크류에 협착'), '');
  assert.match(accidentTypeHint('호퍼에 추락하여 스크류에 협착'), /떨어짐·끼임/);
  assert.equal(accidentTypeFromText('고열 소각재가 비래되어 화상'), '', '화상과 다른 유형이 섞이면 단정 안 함');
  assert.match(accidentTypeHint('고열 소각재가 비래되어 화상'), /맞음·화상/);
  assert.equal(accidentTypeFromText('수증기폭발에 의한 화상'), '폭발');
  assert.equal(accidentTypeFromText('사다리에서 추락 재해발생 원인: 끼임 방지 덮개 미설치'), '떨어짐', '원인 부분은 보지 않음');
  const { patch } = fillPatch({ title: 'x', overview: '2019년 4월 지게차에 부딪혀 사망', accidentType: '끼임', occurredAt: '2019-04-02' });
  assert.deepEqual(patch, {}, '담당자 입력값은 바꾸지 않음');
});
test('사고 동향: 발생 연·월 사례는 그 달로 집계하고 제한사항에 표시', () => {
  const t = incidentTrend([{ id: 1, data: { occurredMonth: '2021-03', disclosedAt: '2026-12-01' } }, { id: 2, data: { occurredAt: '2021-03-09' } }], { unit: 'year' });
  assert.deepEqual(t.periods.map((p) => [p.key, p.n]), [['2021', 2]]);
  assert.ok(t.limits.some((l) => /연·월만 있는 사례 1건/.test(l)));
});

test('사고사례 보완 규칙 2: 두 자리 연도·가린 일자·제목 사례번호, 연도만·게시 표현은 쓰지 않음', () => {
  const o = (t) => { const r = occurredFromText(t); return r.date || r.month || ''; };
  assert.equal(o('‘24. 7. 00. (수) 11:40분경 울진군'), '2024-07');
  assert.equal(o('‘09년 7월 15일(수) 오후3시'), '2009-07-15');
  assert.equal(o('‘08년 7월 충북소재'), '2008-07');
  assert.equal(o('97년 2월 ○일 15 : 40분경 서울'), '1997-02');
  assert.equal(o('근속 12년 3월 차 근로자'), '', '따옴표 없는 2000년대 두 자리 연도는 기간 표현과 구분 못해 쓰지 않음');
  assert.equal(o('2009.2.○○(화), 14:45경'), '2009-02');
  assert.equal(o('1999. 5.○○ 10:57경 부산'), '1999-05');
  assert.equal(o('2001. 10. ○일 11:00경'), '2001-10');
  assert.equal(o('2011. 8월 OOO작업장'), '2011-08');
  assert.equal(o('1999년 ○월 ○일 16:25분경'), '', '연도만 있으면 쓰지 않음');
  assert.equal(o("'26년 11월 중대재해사이렌 자료 공개"), '', '게시 시점 표현은 발생 시점이 아님');
  assert.equal(occurredFromTitleCode('컨베이어 롤러에 협착(200909)'), '2009-09');
  assert.equal(occurredFromTitleCode('테일풀리에 협착(0901)'), '2009-01');
  assert.equal(occurredFromTitleCode('사례(201313)'), '', '없는 월');
  const p1 = fillPatch({ title: '연신롤에 협착(200909)', overview: '작업장에서 협착' });
  assert.equal(p1.patch.occurredMonth, '2009-09'); assert.equal(p1.basis.occurredMonth, '제목 사례번호(연·월)');
  const p2 = fillPatch({ title: '충돌(200907)', overview: '‘09년 7월 15일 하차중' });
  assert.equal(p2.patch.occurredAt, '2009-07-15', '본문 날짜가 있으면 본문 우선');
});

test('사고사례 보완 규칙 3: 제목의 재해형태 1종이 본문 후보 안에 있을 때만 유형 확정', () => {
  const body = (x) => `재해자가 ${x}`;
  assert.equal(accidentTypeFromTitle('벨트컨베이어에 협착', body('추락 위험이 있는 곳에서 벨트에 끼여')), '끼임');
  assert.equal(accidentTypeFromTitle('파쇄기 체결용 볼트 절단작업중 추락사고', body('절단 중 떨어져')), '떨어짐', '작업명 절단은 결과가 아님');
  assert.equal(accidentTypeFromTitle('몰드 청소중 전도기에 협착', body('전도되며 끼여')), '끼임', '설비명 전도기 제외');
  assert.equal(accidentTypeFromTitle('[사고사망 속보] [12/8, 충북] 판넬 절단 작업 중 화재가 발생', body('절단 중 화재')), '화재');
  assert.equal(accidentTypeFromTitle('연신롤에 협착(200909)', body('롤에 끼여 부딪힘')), '끼임');
  assert.equal(accidentTypeFromTitle('호퍼에 추락하여 스크류에 협착', body('추락하여 협착')), '', '제목에 유형 2종');
  assert.equal(accidentTypeFromTitle('이동식 사다리에서 전도', body('전도되어 부딪힘')), '', '사람의 전도는 넘어짐·떨어짐과 구분 불가');
  assert.equal(accidentTypeFromTitle('[SIF 고위험요인] 컨베이어 / 2023년 재해자가 추락', body('추락 후 끼여')), '', 'SIF 형식 제목');
  assert.equal(accidentTypeFromTitle('지게차에 협착', body('지게차에 부딪혀 떨어짐')), '', '본문 후보에 없는 유형은 쓰지 않음');
  assert.equal(accidentTypeFromTitle('지게차에 협착', body('지게차에 끼여')), '', '본문이 1종이면 본문 규칙이 정함(제목 규칙은 쓰지 않음)');
  const p = fillPatch({ title: '분쇄기 추입구로 추락', overview: '추락하여 스크류에 끼여 사망', accidentType: '미확인' });
  assert.equal(p.patch.accidentType, '떨어짐'); assert.equal(p.basis.accidentType, '제목의 재해형태(본문 후보 중 1종)');
});
