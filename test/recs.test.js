// AI 업무 추천(통합) 단위 테스트 — 에뮬레이터·Gemini 없이 실행
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecs, filterRecs, recCounts, emptyReasons, recKey, letterDraft, isOpenRec } from '../shared/recs.js';

const today = '2026-12-20';
const iso = (d, h = '01:00') => `${d}T${h}:00.000Z`;
function mk(records) {
  const by = {}; const map = new Map();
  for (const r of records) { (by[r.type] = by[r.type] || []).push(r); map.set(r.id, r); }
  return { list: (t) => by[t] || [], get: (id) => map.get(Number(id)), today };
}
const fu = (title, type = '법령 적용 검토', priority = '중요') => ({ title, type, priority });

test('통합 추천: 수집일이 아니라 분석일 기준, 미처리는 날짜와 관계없이 유지, 제외·관련성 낮음은 선별 제외', () => {
  const recs = mk([
    // 어제 수집, 오늘(KST) 분석 완료 → 오늘 생성된 추천
    { id: 1, type: 'inbox', code: 'INB-1', createdAt: iso('2026-12-19'), data: { title: '어제 수집된 고시 개정', collectedAt: '2026-12-19', status: '검토 대기', aiStatus: '완료', ai: { at: iso('2026-12-19', '16:30'), importance: '중요', followups: [fu('고시 개정 적용 검토'), fu('사업장 안내문 배포', '사업장 안내', '일반')], legalObligations: ['안전검사 주기 변경'], companyActions: ['사내 점검 기준 갱신'] } } },
    // 40일 전 분석, 처리 안 됨 → 전체 미처리에 남음
    { id: 2, type: 'inbox', code: 'INB-2', createdAt: iso('2026-11-10'), data: { title: '오래된 재해 정보', collectedAt: '2026-11-10', status: '정식 등록', aiStatus: '완료', ai: { at: iso('2026-11-10'), importance: '긴급', followups: [fu('컨베이어 방호장치 점검', '현장 적용 검토', '긴급')] } } },
    // 제외 처리된 자료 → 추천 없음
    { id: 3, type: 'inbox', code: 'INB-3', createdAt: iso('2026-12-20'), data: { title: '제외 자료', status: '제외', aiStatus: '완료', ai: { at: iso('2026-12-20'), importance: '중요', followups: [fu('x')] } } },
    // 참고·관련성 낮음 → 선별 제외
    { id: 4, type: 'inbox', code: 'INB-4', createdAt: iso('2026-12-20'), data: { title: '홍보 기사', status: '검토 대기', aiStatus: '완료', ai: { at: iso('2026-12-20'), importance: '참고', safetyRelevance: '낮음', followups: [fu('모니터링', '지속 모니터링', '참고')] } } },
  ]);
  const { recs: all, stats } = buildRecs(recs);
  assert.equal(all.length, 3);
  assert.equal(stats.analyzed, 4); assert.equal(stats.filtered, 2);
  const todayList = filterRecs(all, { period: 'today' }, today);
  assert.deepEqual(todayList.map((r) => r.title).sort(), ['고시 개정 적용 검토', '사업장 안내문 배포']);
  const open = filterRecs(all, { period: 'open' }, today);
  assert.equal(open.length, 3);
  assert.deepEqual(recCounts(open), { recs: 3, sources: 2 }); // 자료 건수와 추천 건수 구분
  assert.equal(filterRecs(all, { period: '7d' }, today).length, 2);
  assert.equal(filterRecs(all, { period: '30d' }, today).length, 2);
  assert.equal(filterRecs(all, { period: 'month' }, today).length, 2);
  assert.equal(filterRecs(all, { period: 'custom', from: '2026-11-01', to: '2026-11-30' }, today).length, 1);
  const urgent = all.find((r) => r.title === '컨베이어 방호장치 점검');
  assert.ok(urgent.cats.includes('회사 차원 대응사항') && urgent.cats.includes('경영진 보고 필요사항'));
  assert.equal(urgent.dueAt, '2026-11-13'); assert.match(urgent.dueBasis, /규칙 기반/);
  const law = all.find((r) => r.title === '고시 개정 적용 검토');
  assert.equal(law.cats[0], '법령 개정 대응'); assert.deepEqual(law.companyTodo, ['사내 점검 기준 갱신']); assert.ok(law.basis.includes('안전검사 주기 변경'));
  assert.ok(!law.stepsAi && law.steps.every((s) => s.endsWith('(일반 절차)'))); // AI 실행방법 없으면 일반 절차로 표시
  assert.equal(law.key, recKey(1, 'ai', '고시 개정 적용 검토')); // 고정 키
  assert.equal(buildRecs(recs).recs.find((r) => r.title === law.title).key, law.key);
});

test('통합 추천: 기존 처리 기록 소급(추천 과제 확정·제외·파생 업무·저장 상태) · 연결 오류', () => {
  const base = [
    { id: 10, type: 'inbox', code: 'INB-10', createdAt: iso('2026-12-01'), data: { title: '법령 개정 기사', status: '정식 등록', ai: { at: iso('2026-12-01'), importance: '중요', followups: [fu('적용 검토 A'), fu('교육 B', '교육자료 제작', '일반'), fu('규정 C', '사내 기준 개정'), fu('조사 D', '추가 정보 조사', '일반')] } } },
    { id: 11, type: 'info', code: 'INF-11', createdAt: iso('2026-12-01'), data: { title: '법령 개정 기사', autoFrom: 10, aiSuggestions: [{ kind: 'task', title: '적용 검토 A', acceptedId: 20 }, { kind: 'task', title: '교육 B', dismissedAt: iso('2026-12-02') }, { kind: 'task', title: '규정 C', acceptedId: 99 }] } },
    { id: 20, type: 'task', code: 'TSK-20', createdAt: iso('2026-12-02'), data: { title: '적용 검토 A', status: '진행 중' } },
  ];
  const keyD = recKey(10, 'ai', '조사 D');
  base[0].data.recState = { [keyD]: { status: '보류', log: [{ action: 'hold' }] } };
  const { recs, stats } = buildRecs(mk(base));
  const by = Object.fromEntries(recs.map((r) => [r.title, r]));
  assert.equal(by['적용 검토 A'].status, '업무 등록'); assert.equal(by['적용 검토 A'].createdIds.task, 20); assert.equal(by['적용 검토 A'].from, 'aiSuggestions');
  assert.equal(by['교육 B'].status, '해당 없음');
  assert.equal(by['규정 C'].status, '미처리'); // 확정했던 업무가 삭제됨 → 미처리 + 연결 오류
  assert.ok(stats.linkErrors.some((e) => /삭제/.test(e.why)));
  assert.equal(by['조사 D'].status, '보류'); assert.equal(by['조사 D'].from, 'saved');
  assert.equal(by['적용 검토 A'].infoId, 11); // 자동 반영 초안으로 이동
  assert.equal(recs.filter(isOpenRec).length, 1);
});

test('통합 추천: 영향 분석·사업장·법령 시행 전 준비·문서 대조·심사 일정·재해사례 통합, 공문 초안', () => {
  const R = [
    { id: 30, type: 'site', code: 'SIT-30', data: { name: 'A 레미콘', industry: '레미콘' } },
    { id: 31, type: 'incident', code: 'ACC-31', createdAt: iso('2026-12-10'), data: { title: '레미콘 컨베이어 끼임', industries: ['레미콘'], autoFrom: 32, prevention: '정비 시 운전 정지', accidentType: '끼임' } },
    { id: 32, type: 'inbox', code: 'INB-32', createdAt: iso('2026-12-10'), data: { title: '레미콘 컨베이어 끼임', status: '정식 등록', category: '재해사례', ai: { at: iso('2026-12-10'), importance: '중요', incident: { prevention: '정비 시 운전 정지', raNeeded: true, similarWork: '골재 컨베이어' }, followups: [] } } },
    { id: 33, type: 'impact', code: 'IMP-33', createdAt: iso('2026-12-11'), data: { targetId: 31, status: '완료', analyzedAt: iso('2026-12-11'), siteIds: [30], ruleAt: { groups: [{ key: 'G1', siteIds: [30] }] },
      ai: { at: iso('2026-12-11'), relevance: '높음', impactLevel: '큼', urgency: '7일 이내 검토', reason: '컨베이어 보유', checks: ['비상정지장치 확인'], inspection: ['풀코드 스위치'], raPoints: ['끼임 위험 재평가'], docs: ['작업절차서'], eduTopics: ['끼임 예방'], groups: [{ group: 'G1', applicability: '적용 가능성 높음', reason: '보유', checks: ['방호덮개'] }], industries: { 레미콘: { actions: ['LOTO 절차 확인'] } } } } },
    { id: 34, type: 'impact', code: 'IMP-34', createdAt: iso('2026-12-11'), data: { targetId: 999, status: '완료', ai: { relevance: '높음' } } }, // 대상 없음 → 연결 오류
    { id: 35, type: 'law', code: 'LAW-35', data: { name: '산업안전보건기준에 관한 규칙' } },
    { id: 36, type: 'law_change', code: 'CHG-36', createdAt: iso('2026-12-05'), updatedAt: iso('2026-12-05'), data: { title: '안전보건규칙 개정', lawId: 35, articles: '제87조', effectiveAt: '2027-01-15', lawAi: { at: iso('2026-12-05'), followups: [fu('방호장치 기준 반영')], raNeed: '필요', raImpact: '절차 보완', ruleChange: '정비 규정 개정', obligations: [{ text: '방호장치 설치', basis: '제87조' }] } } },
    { id: 37, type: 'docimpact', code: 'DIM-37', createdAt: iso('2026-12-12'), data: { title: '[문서 대조]', lawChangeId: 36, regdocId: 38, method: '규칙', effectiveAt: '2027-01-15', analyzedAt: iso('2026-12-12'), rows: [{ loc: '제3조', judgement: '수정 필요 후보', lawArticle: '제87조', decision: '' }, { loc: '제4조', judgement: '누락 후보', decision: '반영' }] } },
    { id: 38, type: 'regdoc', code: 'DOC-38', data: { title: '컨베이어 작업표준' } },
    { id: 39, type: 'cert', code: 'CRT-39', updatedAt: iso('2026-12-01'), data: { title: 'A 레미콘 재인정', site: 30, status: '재인정 준비', auditAt: '2027-01-10' } },
  ];
  const { recs, stats } = buildRecs(mk(R));
  const src = (s) => recs.filter((r) => r.source === s);
  assert.equal(src('당사 영향 분석 권장사항').length, 1);
  assert.equal(src('특별점검 권장사항').length, 1);
  assert.equal(src('사업장별 영향 분석')[0].sites[0], 'A 레미콘');
  assert.equal(src('산업재해 유사사고 예방대책').length, 1);
  assert.ok(src('위험성평가 반영 검토').length >= 2);
  const prep = recs.find((r) => r.title.startsWith('시행 전 준비'));
  assert.equal(prep.ai, false); assert.equal(prep.dueAt, '2027-01-08'); assert.match(prep.dueBasis, /공식 API/);
  assert.ok(recs.find((r) => r.title === '방호장치 기준 반영').basis.some((b) => b.includes('제87조')));
  const doc = src('사내 규정 및 문서 개정 필요사항').find((r) => r.ownerType === 'docimpact');
  assert.match(doc.reason, /1개 위치/); assert.equal(doc.ai, false);
  const cert = src('인정·재인정 심사 준비사항')[0]; assert.equal(cert.priority, '긴급'); assert.equal(cert.dueAt, '2026-12-27');
  assert.equal(src('교육자료 제작 권장사항').length, 1);
  assert.ok(stats.linkErrors.some((e) => e.code === 'IMP-34'));
  const letter = letterDraft(prep, { today });
  assert.match(letter, /발송하지 않습니다/); assert.match(letter, /2027-01-08/);
  // 사업장별 영향 분석 → 사업장 업무 구분
  assert.ok(src('사업장별 영향 분석')[0].cats.includes('사업장 담당자 업무'));
});

test('0건 사유: AI 미연동·한도 초과·대기·실패·연결 오류·전체 처리 완료·기간 내 없음·추천 없음 구분', () => {
  const env0 = { aiEnabled: true, blockedUntil: null, waiting: 0, failed: 0, nowIso: '2026-12-20T00:00:00.000Z' };
  const codes = (o) => emptyReasons({ recs: [], stats: { analyzed: 0, filtered: 0, linkErrors: [] }, filtered: [], period: 'open', env: env0, ...o }).map((x) => x.code);
  assert.deepEqual(codes({ env: { ...env0, aiEnabled: false } }).slice(0, 1), ['noai']);
  assert.ok(codes({ env: { ...env0, blockedUntil: '2026-12-20T03:00:00.000Z' } }).includes('quota'));
  assert.ok(codes({ env: { ...env0, waiting: 3 } }).includes('wait'));
  assert.ok(codes({ env: { ...env0, failed: 2 } }).includes('fail'));
  assert.ok(codes({ stats: { analyzed: 1, filtered: 0, linkErrors: [{ why: 'x' }] } }).includes('link'));
  assert.ok(codes({ stats: { analyzed: 5, filtered: 1, linkErrors: [] } }).includes('none'));
  const done = [{ status: '검토 완료' }];
  assert.ok(codes({ recs: done }).includes('alldone'));
  assert.ok(codes({ recs: [{ status: '미처리' }], period: 'today' }).includes('period'));
  assert.equal(emptyReasons({ recs: done, stats: { analyzed: 1, filtered: 0, linkErrors: [] }, filtered: done, period: 'open', env: env0 }).length, 0);
  for (const r of emptyReasons({ recs: [], stats: { analyzed: 0, filtered: 0, linkErrors: [] }, filtered: [], period: 'open', env: { ...env0, aiEnabled: false } })) assert.ok(r.fix && r.links.length);
});
