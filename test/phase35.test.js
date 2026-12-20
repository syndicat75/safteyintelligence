// 3.5단계 단위 시험(에뮬레이터 없이 실행)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceHealth, healthSummary } from '../shared/sourceHealth.js';

const src = (d = {}) => ({ id: 1, data: { name: '시험 수집처', active: true, method: '공식 RSS', ...d } });
const code = (d, s, o) => sourceHealth(src(d), s, o).code;

test('3.5-C 수집처 상태 11종 판정: 운영 로그의 실제 실패 문구로 원인 구분', () => {
  assert.equal(code({ active: false }, { auto: true, lastOk: true }), 'off');
  assert.equal(code({}, { auto: false }), 'manual');
  assert.equal(code({}, { auto: true, lastOk: true }, { collectorEnabled: false }), 'off');
  assert.equal(code({}, { auto: true }), 'waiting');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 3 }), 'ok');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 0, lastChanged: 0 }), 'empty');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 0, cursor: true }), 'running');
  assert.equal(code({}, { auto: true, lastOk: true }, { running: true }), 'running');
  assert.equal(code({}, { auto: true, needsSetup: true, lastOk: false, lastMessage: '수집 주소가 설정되지 않았습니다.' }), 'setup');
  // 12월 19일 운영 로그 문구
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '네이버 검색 API 오류 (HTTP 401) NID AUTH Result Invalid (1000) : Authentication failed.' }), 'auth');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '공공데이터포털 오류: SERVICE_KEY_IS_NOT_REGISTERED_ERROR 등록되지 않은 서비스키 (코드 30)' }), 'auth');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '공공데이터포털 오류: LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR (코드 22)' }), 'quota');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '응답 시간 초과' }), 'network');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: 'HTTP 503' }), 'network');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: 'x', structureAlert: '항목 구성 변경' }), 'structure');
  assert.equal(code({}, { auto: true, lastOk: true, lastNew: 0, structureAlert: '0건으로 감소' }), 'structure');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '알 수 없는 오류' }), 'fail');
  assert.equal(code({}, { auto: true, lastOk: false, lastMessage: '' }), 'fail');
  const h = sourceHealth(src(), { auto: true, lastOk: false, lastMessage: 'HTTP 401' });
  assert.ok(h.fix.includes('환경변수') && h.cause === 'HTTP 401' && h.label === 'API 인증 오류');
  assert.deepEqual(healthSummary([{ code: 'ok' }, { code: 'ok' }, { code: 'auth' }]), { ok: 2, auth: 1 });
});

test('3.5-D AI 분석 상태 판정: 제외·보류·실패·완료·재분석 필요·진행 중·설정 미완료·한도 대기·대기 구분', async () => {
  const { aiStateOf, aiStateCounts, holdReason } = await import('../shared/aiState.js');
  const body = { title: '레미콘 공장 안전 점검', summary: '믹서트럭 정비 작업 중 끼임 위험 점검 결과 공지' };
  const cases = [
    [{ ...body, status: '제외', aiStatus: '대기' }, {}, 'excluded'],
    [{ ...body, aiStatus: '미대상' }, {}, 'excluded'],
    [{ ...body }, {}, 'excluded'], // aiStatus 없음 = 자동 분석 대상 아님
    [{ title: '제목', summary: '제목', aiStatus: '대기' }, {}, 'excluded'], // 원문 확인 보류
    [{ ...body, relevance: '낮음', aiStatus: '대기' }, {}, 'excluded'], // 관련성 검토 보류
    [{ ...body, relevance: '낮음', priority: '중요', aiStatus: '대기' }, {}, 'wait'], // 중요 자료는 보류하지 않음
    [{ ...body, aiStatus: '실패' }, {}, 'fail'],
    [{ ...body, aiStatus: '완료', contentHash: 'a', ai: { contentHash: 'a' } }, {}, 'done'],
    [{ ...body, aiStatus: '완료', contentHash: 'b', ai: { contentHash: 'a' } }, {}, 'changed'],
    [{ ...body, aiStatus: '완료', ai: {} }, {}, 'done'], // 해시 기록이 없으면 변경 여부를 단정하지 않음
    [{ ...body, aiStatus: '진행 중' }, {}, 'running'],
    [{ ...body, aiStatus: '대기' }, { aiEnabled: false }, 'setup'],
    [{ ...body, aiStatus: '대기' }, { aiEnabled: true, autoEnabled: false }, 'setup'],
    [{ ...body, aiStatus: '대기' }, { aiEnabled: true, limitLeft: 0 }, 'quota'],
    [{ ...body, aiStatus: '대기' }, { aiEnabled: true, quotaBlocked: true, limitLeft: 5 }, 'quota'],
    [{ ...body, aiStatus: '대기' }, { aiEnabled: true, autoEnabled: true, limitLeft: 5 }, 'wait'],
  ];
  for (const [d, env, want] of cases) assert.equal(aiStateOf(d, env), want, JSON.stringify(d) + JSON.stringify(env));
  assert.equal(holdReason({ imageOnly: true, summary: 'x' }), '원문 확인');
  const recs = cases.slice(0, 12).map(([data]) => ({ data }));
  const c = aiStateCounts(recs, {});
  assert.equal(c.excluded, 5); assert.equal(c.target, recs.length - 5);
  assert.equal(c.unanalyzed, c.wait + c.quota + c.setup + c.changed);
  assert.equal(c.done + c.fail + c.running + c.unanalyzed, c.target);
});

test('3.5-E 대응 우선순위·법적 구분·기한 3종·원문 변경 표시·담당자 확정 우선', async () => {
  const { buildRecs, recSummary, filterRecs, pOf } = await import('../shared/recs.js');
  const today = '2026-12-20';
  const ai = (extra = {}) => ({ importance: '중요', importanceReason: '레미콘 공장 끼임 위험', at: '2026-12-19T00:00:00Z', model: 'm-test', contentHash: 'a', followups: [{ title: '믹서트럭 점검 안내', type: '사업장 안내' }], ...extra });
  const recs = [
    { id: 1, type: 'inbox', data: { title: '지침 공지', category: '고시·지침', contentHash: 'a', url: 'https://example.org/1', collectedAt: '2026-12-19', publishedAt: '2026-12-18', ai: ai() } },
    { id: 2, type: 'inbox', data: { title: '법령 소식', category: '법령 변경', contentHash: 'b', ai: ai({ legalObligations: ['위험성평가 결과 공유'], followups: [{ title: '법령 검토', type: '법령 적용 검토' }] }) } },
    { id: 3, type: 'inbox', data: { title: '근거 없음', category: '뉴스', contentHash: 'a', ai: ai({ importanceReason: '', summary: '', followups: [{ title: '확인', type: '추가 정보 조사' }] }) } },
    { id: 4, type: 'law', data: { name: '산업안전보건법' } },
    { id: 5, type: 'law_change', updatedAt: '2026-12-19T00:00:00Z', data: { title: '개정', lawId: 4, effectiveAt: '2027-01-10', priority: '중요', lawAi: { at: '2026-12-19T00:00:00Z', keyChanges: '결과 공유', followups: [{ title: '절차서 개정', type: '사내 기준 개정' }] },
      recState: {} } },
  ];
  const m = new Map(recs.map((r) => [r.id, r]));
  const run = () => buildRecs({ list: (t) => [...m.values()].filter((r) => r.type === t), get: (id) => m.get(id), today }).recs;
  let out = run();
  const by = (id) => out.filter((r) => r.ownerId === id);
  assert.equal(by(1)[0].legal, '행정기관 권고'); assert.equal(by(1)[0].p, 'P2'); assert.equal(by(1)[0].facts.url, 'https://example.org/1'); assert.equal(by(1)[0].facts.publishedAt, '2026-12-18');
  assert.equal(by(1)[0].model, 'm-test'); assert.equal(by(1)[0].sourceChanged, false);
  assert.equal(by(2)[0].legal, '적용 여부 확인 필요'); assert.equal(by(2)[0].sourceChanged, true); // 원문 해시가 분석 때와 다름
  assert.equal(by(3)[0].legal, '판단자료 부족');
  const lr = by(5).find((r) => r.kind === 'law');
  assert.equal(lr.legal, '적용 여부 확인 필요'); // 담당자 결정 전에는 법적 의무로 표시하지 않음
  assert.equal(lr.dues.legal, '2027-01-10'); assert.equal(lr.dues.ai, '2027-01-03'); assert.equal(lr.dues.company, '');
  assert.ok(!out.some((r) => r.legal === '법적 의무' || r.legal === '당사 비해당'));
  // 담당자 결정·확정
  m.get(5).data.finalDecision = '적용'; m.get(5).data.companyApplyAt = '2026-12-31';
  m.get(1).data.recState = { [by(1)[0].key]: { status: '미처리', confirm: { legal: '사내 개선 권고', p: 'P1', companyDue: '2026-12-24', at: '2026-12-20T01:00:00Z', by: 'u1' }, feedback: { useful: false, note: 'x' }, exec: { at: 'x' } } };
  out = run();
  const lr2 = by(5).find((r) => r.kind === 'law');
  assert.equal(lr2.legal, '법적 의무'); assert.equal(lr2.dues.company, '2026-12-31');
  const c1 = by(1)[0];
  assert.equal(c1.legal, '사내 개선 권고'); assert.equal(c1.legalAuto, '행정기관 권고'); assert.equal(c1.p, 'P1'); assert.equal(c1.priority, '긴급');
  assert.equal(c1.dues.company, '2026-12-24'); assert.ok(c1.confirmed); assert.equal(c1.feedback.useful, false); assert.ok(c1.exec);
  const sum = recSummary(out, today);
  assert.equal(sum.byP.P1 + sum.byP.P2 + sum.byP.P3 + sum.byP.P4, sum.open);
  assert.equal(Object.values(sum.byLegal).reduce((a, b) => a + b, 0), sum.open);
  assert.equal(sum.exec, 1); assert.equal(sum.changed, 1);
  assert.equal(filterRecs(out, { p: 'P1' }, today).every((r) => r.p === 'P1'), true);
  assert.equal(filterRecs(out, { legal: '판단자료 부족' }, today).length, sum.byLegal['판단자료 부족']);
  assert.equal(filterRecs(out, { due: 'changed' }, today).length, 1);
  assert.equal(filterRecs(out, { due: 'legal30' }, today).every((r) => r.dues.legal), true);
  assert.deepEqual(['긴급', '중요', '일반', '참고', '없음'].map(pOf), ['P1', 'P2', 'P3', 'P4', 'P3']);
});

test('3.5-L/M 시스템 상태 진단 7종 상태·설정됨≠연결 확인·필수만 진행률 / 3.5-G 오늘의 업무 브리핑(집계 문장)', async () => {
  const { diagnose, setupGuide, DIAG_STATES } = await import('../shared/sysDiag.js');
  const { todayBrief } = await import('../shared/todayBrief.js');
  const now = '2026-12-20T03:00:00Z';
  const st = (f, k) => diagnose(f, now).items.find((x) => x.key === k).state;
  // 아무 설정 없음
  const empty = diagnose({}, now);
  assert.ok(empty.items.every((x) => DIAG_STATES[x.state]));
  assert.equal(st({}, 'cron'), 'norun'); assert.equal(st({}, 'ai'), 'setup'); assert.equal(st({}, 'rules'), 'unknown'); assert.equal(st({}, 'guardians'), 'off');
  assert.equal(st({}, 'analysis-cron'), 'norun');
  assert.equal(st({analysisCron:{at:'2026-12-19T22:00:00Z'}}, 'analysis-cron'), 'ok');
  assert.equal(st({analysisCron:{at:'2026-12-19T22:00:00Z',running:true,deadline:'2026-12-19T22:06:00Z'}}, 'analysis-cron'), 'warn');
  // 키는 있지만 호출 기록 없음 → 확인 불가(정상으로 단정하지 않음), 호출 성공 → 정상, 실패 → 오류
  assert.equal(st({ env: { LAW_API_OC: true } }, 'law'), 'unknown');
  assert.equal(st({ env: { LAW_API_OC: true }, apis: { law: { okAt: '2026-12-19T22:00:00Z' } } }, 'law'), 'ok');
  assert.equal(st({ env: { LAW_API_OC: true }, apis: { law: { okAt: 'x', fail: 'HTTP 401' } } }, 'law'), 'error');
  assert.equal(st({ ai: { configured: true } }, 'ai'), 'unknown');
  assert.equal(st({ ai: { configured: true, lastAt: '2026-12-20T00:00:00Z' } }, 'ai'), 'ok');
  assert.equal(st({ ai: { configured: true, lastAt: 'x', blockedUntil: '2026-12-21T00:00:00Z' } }, 'ai'), 'warn');
  assert.equal(st({ ai: { configured: true, paused: true } }, 'ai'), 'off');
  assert.equal(st({ collect: { lastCronAt: '2026-12-19T22:00:00Z' } }, 'cron'), 'ok');
  assert.equal(st({ collect: { lastCronAt: '2026-12-17T22:00:00Z' } }, 'cron'), 'warn');
  assert.equal(st({ collectorEnabled: false }, 'collect'), 'off');
  assert.equal(st({ sources: { total: 4, ok: 3, auth: 1 } }, 'collect'), 'warn');
  assert.equal(st({ sources: { total: 4, ok: 1, auth: 1, fail: 2 } }, 'collect'), 'error');
  assert.equal(st({ cost: { rated: true } }, 'cost'), 'warn');
  assert.ok(!JSON.stringify(diagnose({ env: { GEMINI_API_KEY: true } }, now)).includes('test-')); // 값 없음
  // 초기 설정 도우미: 필수만 진행률
  let g = setupGuide({});
  assert.equal(g.percent, 0); assert.ok(g.items.some((x) => x.level === 'external')); assert.ok(g.required >= 5);
  for (const x of g.items) for (const k of ['why', 'where', 'how', 'verify', 'ifNot', 'cost']) assert.ok(x[k], `${x.key}.${k}`);
  g = setupGuide({ firebase: { configured: true }, env: { CRON_SECRET: true, GEMINI_API_KEY: false }, orgName: true, sites: 2, sources: { total: 3 } });
  assert.equal(g.percent, 100); // 권장 항목(Gemini 등) 미완료여도 필수 기준 100%
  assert.ok(g.items.find((x) => x.key === 'gemini').done === false);
  // 오늘의 업무 브리핑: 0건이면 줄 없음, 집계 문장은 저장값으로만
  const today = '2026-12-20';
  const data = [
    { id: 1, type: 'inbox', data: { title: '신규', collectedAt: today, important: true, aiStatus: '실패', summary: '본문 내용 확인' } },
    { id: 2, type: 'task', data: { title: '기한 지난 업무', status: '진행 중', dueAt: '2026-12-10' } },
  ];
  const list = (t) => data.filter((r) => r.type === t);
  const b = todayBrief({ list, get: (id) => data.find((r) => r.id === id), today, collectStatuses: [{ auto: true, lastOk: false }], aiEnv: { aiEnabled: true } });
  const txt = b.lines.map((l) => l.text).join('\n');
  assert.match(txt, /오늘 새로 수집된 자료 1건\(중요 후보 1건\)/);
  assert.match(txt, /기한을 넘긴 업무 1건/);
  assert.match(txt, /AI 분석 실패 1건/);
  assert.match(txt, /자동 수집 실패 수집처 1곳/);
  assert.ok(b.lines.every((l) => l.to.startsWith('/')));
  assert.equal(todayBrief({ list: () => [], get: () => null, today }).empty, true);
});

test('3.5-H 비용 경고 단계 50/80/100·알림과 차단 구분·월간 한도 미설정=제한 없음', async () => {
  const { budgetStep, monthlyUse, costAlerts } = await import('../shared/costAlert.js');
  assert.equal(budgetStep(null).step, null);
  assert.equal(budgetStep(49.9).step, 0); assert.equal(budgetStep(50).step, 50); assert.equal(budgetStep(79).step, 50);
  assert.equal(budgetStep(80).step, 80); assert.equal(budgetStep(100).step, 100); assert.equal(budgetStep(250).step, 100);
  assert.deepEqual(monthlyUse(10, 0), { set: false, used: 10, max: null, pct: null, blocked: false });
  assert.equal(monthlyUse(10, '').set, false);
  assert.equal(monthlyUse(100, 100).blocked, true); assert.equal(monthlyUse(99, 100).blocked, false);
  // 예산 단계는 알림만(차단 아님)
  let al = costAlerts({ budgetRatio: 120 });
  assert.equal(al.length, 1); assert.equal(al[0].kind, 'alert'); assert.equal(al[0].key, 'budget100');
  al = costAlerts({ budgetRatio: 85, month: { used: 60, max: 100 } });
  assert.deepEqual(al.map((a) => [a.key, a.kind]), [['budget80', 'alert'], ['month50', 'alert']]);
  al = costAlerts({ month: { used: 100, max: 100 }, limitUse: [{ key: 'aiDaily', label: '일일 AI 분석', used: 30, max: 30, pct: 100, warn: true }, { key: 'docDaily', label: '일일 문서 분석', used: 17, max: 20, pct: 85, warn: true }, { key: 'imageDaily', label: '이미지', used: 0, max: 0 }], blockedUntil: '2999-01-01T00:00:00Z', paused: true, nowIso: '2026-12-20T00:00:00Z' });
  assert.deepEqual(al.map((a) => [a.key, a.kind]), [['month100', 'block'], ['day-aiDaily', 'block'], ['daywarn-docDaily', 'alert'], ['quota', 'block'], ['paused', 'block']]);
  // 지난 대기 시각은 차단 아님
  assert.equal(costAlerts({ blockedUntil: '2026-01-01T00:00:00Z', nowIso: '2026-12-20T00:00:00Z' }).length, 0);
});

test('3.5-K 업무비서 예시 질문 10종 해석: 서술어가 검색어로 남지 않음·기한 초과·미검토·전파·오늘 범위', async () => {
  const { parseQuestion, searchRecords } = await import('../shared/assistant.js');
  const T = '2026-12-20';
  const P = (q) => parseQuestion(q, T);
  let p = P('오늘 내가 확인해야 할 주요 안전보건 정보는?');
  assert.deepEqual(p.terms, []); assert.deepEqual(p.range, { from: '2026-12-14', to: T }); assert.ok(p.intents.has('today'));
  p = P('우리 회사가 이번 달에 조치해야 할 사항은?');
  assert.deepEqual(p.terms, []); assert.ok(p.openOnly); assert.deepEqual(p.range, { from: '2026-12-01', to: '2026-12-31' }); assert.ok(p.sources.has('law_upcoming') && p.sources.has('siteresult'));
  p = P('최근 레미콘 업종의 주요 재해사례는?');
  assert.deepEqual(p.terms, []); assert.deepEqual(p.industries, ['레미콘']); assert.ok(p.sources.has('incident'));
  p = P('석산 사업장에 전파할 안전정보는?');
  assert.deepEqual(p.terms, []); assert.deepEqual(p.industries, ['석산']); assert.ok(p.intents.has('share') && p.sources.has('incident') && !p.sources.has('regdoc'));
  p = P('최근 변경된 위험성평가 관련 사항은?');
  assert.deepEqual(p.terms, ['위험성평가']); assert.ok(p.sources.has('ra') && p.sources.has('notice') && p.sources.has('law_current'));
  p = P('다음 달 시행 예정인 법령은?');
  assert.deepEqual(p.terms, []); assert.ok(p.intents.has('law_upcoming')); assert.deepEqual(p.range, { from: '2027-01-01', to: '2027-01-31' });
  p = P('아직 검토하지 않은 중요정보는?');
  assert.deepEqual(p.terms, []); assert.ok(p.unreviewedOnly && p.importantFirst);
  p = P('조치기한을 초과한 사업장은?');
  assert.deepEqual(p.terms, []); assert.ok(p.openOnly && p.overdueOnly && p.intents.has('open_tasks'));
  p = P('교육자료에 반영할 만한 재해사례는?');
  assert.deepEqual(p.terms, []); assert.ok(p.sources.has('incident'));
  p = P('현재 사내 규정 중 개정 검토가 필요한 사항은?');
  assert.deepEqual(p.terms, ['규정']); assert.ok(p.intents.has('regdoc'));
  // 기존 해석 유지
  assert.deepEqual(P('레미콘 공장 컨베이어 관련 사고사례를 찾아줘.').terms, ['컨베이어']);
  assert.ok(P('다음 3개월 내 시행되는 법령은 무엇인가?').sources.has('law_upcoming'));

  // 검색 필터: 기한 초과만·검토 완료 제외·중요 우선
  const rec = (id, type, data, extra = {}) => ({ id, type, data, createdAt: `${T}T01:00:00Z`, updatedAt: `${T}T01:00:00Z`, ...extra });
  const recs = [
    rec(1, 'task', { title: '기한 지난 업무', site: 9, status: '진행 중', dueAt: '2026-12-10' }),
    rec(2, 'task', { title: '기한 남은 업무', site: 9, status: '진행 중', dueAt: '2026-12-30' }),
    rec(3, 'task', { title: '완료 업무', site: 9, flow: '최종 완료', dueAt: '2026-12-01' }),
    rec(4, 'info', { title: '검토 완료 정보', infoTypes: ['중대재해 및 산업재해 사례'], reviewStatus: '검토 완료', priority: '중요' }),
    rec(5, 'info', { title: '미검토 일반 정보', infoTypes: ['중대재해 및 산업재해 사례'], reviewStatus: '신규 등록', priority: '일반' }),
    rec(6, 'info', { title: '미검토 중요 정보', infoTypes: ['중대재해 및 산업재해 사례'], reviewStatus: '검토 중', priority: '중요' }),
  ];
  let ids = searchRecords(recs, P('조치기한을 초과한 사업장은?'), { today: T }).hits.map((h) => h.r.id);
  assert.deepEqual(ids, [1]);
  ids = searchRecords(recs, P('아직 검토하지 않은 중요정보는?'), { today: T }).hits.map((h) => h.r.id);
  assert.deepEqual(ids, [6]); // 3.6 중요정보는 일반자료 제외
  assert.deepEqual(searchRecords(recs,P('미검토 자료'),{today:T}).hits.map(h=>h.r.id),[6,5]);
});
