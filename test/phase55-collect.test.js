// 5.5-E 정보 수집 진단 순수 함수 시험(에뮬레이터 불필요)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOCUS, focusOf, isOfficialSource, restrictionOf, readVerdict, dupRateOf, diagnoseSource, focusCoverage, diagSummary, relateTitle, relationIndex, attachmentAdds, importantChange } from '../shared/collectDiag.js';

const src = (id, data) => ({ id, type: 'source', code: `S-${id}`, data: { active: true, intervalHours: 24, ...data } });
const TODAY = '2026-12-24';

test('5.5-E 읽은 자료 판정: 요청 실패·기록 전·정상 읽음·0건·연속 0건·제목 없는 항목 과다·구조 변경', () => {
  assert.equal(readVerdict({}).code, 'none');
  assert.equal(readVerdict({ lastOk: false }).code, 'none');
  assert.equal(readVerdict({ lastOk: true }).code, 'unknown', '5.5 이전 실행은 읽은 건수 없음 — 판정 보류');
  assert.equal(readVerdict({ lastOk: true, lastFetched: 12, lastNew: 2, lastChanged: 0, lastDup: 10 }).code, 'ok');
  assert.match(readVerdict({ lastOk: true, lastFetched: 12, lastNew: 2, lastDup: 10 }).label, /정상 읽음 12건.*중복 10/);
  assert.equal(readVerdict({ lastOk: true, lastFetched: 0, zeroStreak: 1 }).code, 'empty', '한 번 0건은 새 게시물 없음일 수 있음');
  assert.equal(readVerdict({ lastOk: true, lastFetched: 0, zeroStreak: 3 }).code, 'suspect');
  assert.equal(readVerdict({ lastOk: true, lastFetched: 0, zeroStreak: 1, structureAlert: '이전에는 20건' }).code, 'suspect');
  assert.equal(readVerdict({ lastOk: true, lastFetched: 10, lastInvalid: 6 }).code, 'suspect', '제목 없는 항목 절반 이상');
});

test('5.5-E 중복률: 읽은 건수 기록 실행 우선, 이전 기록은 추정 표시, 실패 실행 제외', () => {
  assert.deepEqual(dupRateOf([]), { pct: null, runs: 0, estimated: false });
  assert.equal(dupRateOf([{ ok: true, fetched_count: 10, dup_count: 9 }, { ok: true, fetched_count: 10, dup_count: 1 }, { ok: false, message: 'x' }]).pct, 50);
  const est = dupRateOf([{ ok: true, new_count: 1, changed_count: 0, skip_count: 3 }]);
  assert.equal(est.pct, 75); assert.equal(est.estimated, true);
  assert.equal(dupRateOf([{ ok: true, fetched_count: 0, dup_count: 0 }]).pct, null, '읽은 자료가 없으면 비율 없음');
});

test('5.5-E 접근 제한 판정: robots·로그인·한도·401/403 구분, 그 밖은 빈 값', () => {
  assert.match(restrictionOf('robots.txt에서 수집을 허용하지 않습니다'), /robots/);
  assert.match(restrictionOf('HTTP 403 Forbidden'), /401\/403/);
  assert.match(restrictionOf('HTTP 429 Too Many Requests'), /한도/);
  assert.match(restrictionOf('로그인이 필요한 페이지'), /로그인/);
  assert.equal(restrictionOf('응답 시간 초과'), '');
  assert.equal(restrictionOf(''), '');
});

test('5.5-E 수집처 진단: 누락 가능성 단계와 근거, 요청·읽기 구분, 링크·관련성·최근 자료', () => {
  const s = src(1, { name: '고용노동부 보도자료', method: 'RSS/Atom 자동', feedUrl: 'https://www.moel.go.kr/rss/news.xml', category: '정책·보도자료' });
  // 한 번도 실행 안 함 → 높음
  let d = diagnoseSource(s, { auto: true }, { today: TODAY });
  assert.equal(d.missing.level, '높음'); assert.match(d.missing.reasons[0].text, /실행 기록 없음/);
  assert.equal(d.official, true); assert.deepEqual(d.focus.sort(), ['moel', 'policy']);
  // 정상: 최근 성공·읽음·이상 없음 → 낮음
  const okSt = { auto: true, lastOk: true, lastSuccessAt: '2026-12-23T21:10:00.000Z', lastAttemptAt: '2026-12-23T21:10:00.000Z', lastFetched: 10, lastNew: 1, lastDup: 9, zeroStreak: 0 };
  const items = [{ id: 11, data: { title: '자료 1', url: 'https://www.moel.go.kr/a', collectedAt: '2026-12-24' } }, { id: 10, data: { title: '자료 0', url: 'https://www.moel.go.kr/b', collectedAt: '2026-12-20' } }];
  d = diagnoseSource(s, okSt, { today: TODAY, items, logs: [{ ok: true, fetched_count: 10, dup_count: 9, at: '2026-12-23T21:10:00Z' }], quality: { relevantPct: 80, usefulness: 70, idleDays: 0 } });
  assert.equal(d.missing.level, '낮음'); assert.equal(d.missing.reasons[0].text, '이상 징후 없음');
  assert.equal(d.request.ok, true); assert.equal(d.read.code, 'ok'); assert.equal(d.dupRate.pct, 90); assert.equal(d.relevance.pct, 80);
  assert.equal(d.recent.length, 2); assert.equal(d.recent[0].id, 11); assert.equal(d.links.recent, 2); assert.equal(d.links.bad, 0);
  // 요청 성공이지만 연속 0건 → 읽기 이상(높음), 요청 성공 표시는 유지
  d = diagnoseSource(s, { ...okSt, lastFetched: 0, zeroStreak: 4 }, { today: TODAY });
  assert.equal(d.request.ok, true); assert.equal(d.read.code, 'suspect'); assert.equal(d.missing.level, '높음');
  // 수집 공백(마지막 성공 5일 전) → 중간, 연속 실패 3회 → 높음, 접근 제한 표시
  d = diagnoseSource(s, { ...okSt, lastSuccessAt: '2026-12-19T00:00:00.000Z' }, { today: TODAY });
  assert.equal(d.missing.level, '중간'); assert.ok(d.missing.reasons.some((x) => /수집 공백/.test(x.text)));
  d = diagnoseSource(s, { ...okSt, lastOk: false, failCount: 3, lastMessage: 'HTTP 403' }, { today: TODAY, logs: [{ ok: false, message: 'HTTP 403', at: '2026-12-23T21:10:00Z' }] });
  assert.equal(d.missing.level, '높음'); assert.match(d.restricted, /401\/403/); assert.equal(d.errors.count30, 1); assert.equal(d.request.label, '실패');
  // 원문 링크 점검 결과의 접근 제한도 반영, 내부 주소 링크는 형식 오류로 집계하고 최근 자료 링크에서 숨김
  d = diagnoseSource(s, { ...okSt, linkCheck: { at: '2026-12-24T01:00:00Z', results: [{ verdict: '정상' }, { verdict: '접근 제한' }] } }, { today: TODAY, items: [{ id: 3, data: { title: 'x', url: 'http://10.0.0.5/a', collectedAt: TODAY } }] });
  assert.match(d.restricted, /원문 링크 1건 접근 제한/); assert.equal(d.links.bad, 1); assert.equal(d.recent[0].url, '');
  // 사용 안 함·수동 정보원 → 확인 불가
  assert.equal(diagnoseSource(src(2, { name: '수동', active: false }), {}, { today: TODAY }).missing.level, '확인 불가');
  assert.equal(diagnoseSource(src(3, { name: '안전보건공단 자료실', method: '수동' }), { auto: false }, { today: TODAY }).missing.level, '확인 불가');
});

test('5.5-E 중점 기관 7곳 대응: 자동 수집 중·오류·수동 확인만·수집처 없음', () => {
  assert.equal(FOCUS.length, 7);
  const sources = [
    src(1, { name: '고용노동부 보도자료', method: 'RSS/Atom 자동' }),
    src(2, { name: '국가법령정보센터 법령', method: '공식 Open API(국가법령정보센터)' }),
    src(3, { name: '안전보건공단 자료실', method: '수동' }),
    src(4, { name: '정책브리핑 보도자료', method: 'RSS/Atom 자동' }),
  ];
  const st = new Map([[1, { auto: true, lastOk: true, lastSuccessAt: '2026-12-24T00:00:00Z' }], [2, { auto: true, lastOk: false }], [3, { auto: false }], [4, { auto: true, lastOk: true, lastSuccessAt: '2026-12-24T00:00:00Z' }]]);
  const cov = Object.fromEntries(focusCoverage(sources, st).map((c) => [c.key, c.state]));
  assert.equal(cov.moel, '자동 수집 중'); assert.equal(cov.law, '자동 수집 오류·미실행'); assert.equal(cov.kosha, '수동 확인만'); assert.equal(cov.library, '수동 확인만');
  assert.equal(cov.policy, '자동 수집 중'); assert.equal(cov.regional, '수집처 없음'); assert.equal(cov.admrule, '수집처 없음');
  const sum = diagSummary([], focusCoverage(sources, st));
  assert.deepEqual(sum.gaps, ['고용노동부 지방관서', '행정규칙·고시']); assert.deepEqual(sum.manualOnly, ['한국산업안전보건공단', '안전보건 자료실']);
  assert.deepEqual(focusOf(src(5, { name: '서울지방고용노동청 공지' })), ['regional']);
  assert.deepEqual(focusOf(src(8, { name: '행정규칙 고시 변경', feedUrl: 'https://www.law.go.kr/admRulSc.do' })), ['law', 'admrule']);
  // 기본 수집처(server/collect/setup.js)와 같은 모양: 고용노동부 법령정보 RSS는 국가법령정보센터로 세지 않고, 정책자료 RSS는 정부 정책으로 셈
  assert.deepEqual(focusOf(src(9, { name: '고용노동부 법령정보 (RSS)', category: '고용노동부', feedUrl: 'https://www.moel.go.kr/rss/lawinfo.do', targets: '입법·행정예고, 고시·훈령·예규, 법령 정보' })), ['moel', 'admrule']);
  assert.deepEqual(focusOf(src(10, { name: '고용노동부 정책자료 (RSS)', category: '고용노동부', feedUrl: 'https://www.moel.go.kr/rss/policy.do' })), ['moel', 'policy']);
  assert.deepEqual(focusOf(src(11, { name: '국가법령정보센터', method: '공식 Open API(국가법령정보센터)' })), ['law']);
  assert.ok(isOfficialSource(src(6, { name: '아무 이름', feedUrl: 'https://www.kosha.or.kr/x' })));
  assert.ok(!isOfficialSource(src(7, { name: '지역 신문', feedUrl: 'https://news.example.org/rss' })));
});

test('5.5-E 정정·후속·중복 후보 판정과 공식 원문 우선(제목 규칙, 원래 자료는 바꾸지 않음)', () => {
  const pool = [{ id: 1, title: '레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표', sourceId: 10, official: true }, { id: 2, title: '아스콘 플랜트 화재 예방 점검 결과', sourceId: 11 }];
  assert.deepEqual(relateTitle('[정정] 레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표', pool, { sourceId: 12 }), { kind: 'correction', id: 1, ratio: 1 });
  assert.equal(relateTitle('레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표 후속 조사', pool, { sourceId: 12 }).kind, 'followup');
  assert.equal(relateTitle('(2보) 레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표', pool, { sourceId: 12 }).kind, 'followup');
  const dup = relateTitle('레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표', pool, { sourceId: 12 });
  assert.equal(dup.kind, 'duplicate'); assert.equal(dup.id, 1); assert.equal(dup.preferThis, false, '먼저 수집된 공식 자료가 기준');
  assert.equal(relateTitle('아스콘 플랜트 화재 예방 점검 결과', pool, { sourceId: 12, official: true }).preferThis, true, '나중에 온 공식 자료가 기준');
  assert.equal(relateTitle('레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표', pool, { sourceId: 10 }), null, '같은 수집처는 주소·해시 중복 처리에 맡김');
  assert.equal(relateTitle('석산 발파 작업 안전 지침', pool, { sourceId: 12 }), null);
  // 같은 업종·소재를 다룬 다른 기사(제목 60% 일치)는 '결과 발표'가 붙어도 후속 보도로 묶지 않음(연결은 70% 이상)
  assert.equal(relateTitle('[시험] 아스콘 플랜트 버너 화재 위험 점검 결과 발표', [{ id: 7, title: '[시험K] 아스콘 플랜트 버너 화재 예방 안전보건 자료', sourceId: 1 }], { sourceId: 2 }), null);
  const c0 = relateTitle('[정정] 아스콘 플랜트 버너 점검 일정 변경 안내', [{ id: 7, title: '[시험K] 아스콘 플랜트 버너 화재 예방 안전보건 자료', sourceId: 1 }], { sourceId: 2 });
  assert.equal(c0.kind, 'correction'); assert.equal(c0.id, null, '정정 표시는 남기되 다른 기사에 연결하지 않음');
  // 같은 비율이면 공식 자료를 기준으로
  const tie = relateTitle('레미콘 믹서트럭 후진 사고 예방 안내', [{ id: 1, title: '레미콘 믹서트럭 후진 사고 예방 안내', sourceId: 5, official: false }, { id: 2, title: '레미콘 믹서트럭 후진 사고 예방 안내', sourceId: 6, official: true }], { sourceId: 9 });
  assert.equal(tie.id, 2); assert.equal(tie.preferThis, false);
  // 원래 제목에 '결과 발표'가 들어 있는 같은 기사는 후속이 아니라 중복(표시어가 새로 붙을 때만 후속·정정)
  const same = relateTitle('아스콘 플랜트 화재 예방 점검 결과 발표', [{ id: 9, title: '아스콘 플랜트 화재 예방 점검 결과 발표', sourceId: 1 }], { sourceId: 2 });
  assert.equal(same.kind, 'duplicate');
  assert.equal(relateTitle('[정정] 아스콘 플랜트 화재', [{ id: 9, title: '[정정] 아스콘 플랜트 화재', sourceId: 1 }], { sourceId: 2 }).kind, 'duplicate', '같은 정정 보도의 재수집은 중복');
  assert.deepEqual(relateTitle('정정 보도문', [], {}), { kind: 'correction', id: null, ratio: 0 }, '대상을 못 찾아도 정정 표시');
  // 색인: 기간 밖 자료 제외, 같은 실행 안에서 추가한 자료도 연결
  const idx = relationIndex([{ id: 5, data: { title: '레미콘 공장 컨베이어 끼임 사망사고 발생 경위 발표', sourceId: 1, collectedAt: '2026-10-01' } }], { today: TODAY, days: 45 });
  assert.equal(idx.size(), 0);
  idx.add({ id: 6, data: { title: '석산 크러셔 정비 중 협착 사고 조사 결과 발표', sourceId: 1, collectedAt: TODAY } });
  assert.equal(idx.match('석산 크러셔 정비 중 협착 사고 조사 결과 발표 속보', { sourceId: 2 }).id, 6);
});

test('5.5-E 원문 변경 비교: 신규 첨부 이름, 날짜·기한·조문·수치 변경은 중요 변경', () => {
  assert.deepEqual(attachmentAdds('공고문.hwp | https://x/a.hwp', '공고문.hwp | https://x/a.hwp\n개정 지침.pdf | https://x/b.pdf'), ['개정 지침.pdf']);
  assert.deepEqual(attachmentAdds('', ''), []);
  assert.equal(importantChange({ added: ['시행일은 2027-01-01입니다.'], removed: [] }).important, true);
  assert.equal(importantChange({ added: ['과태료 300만 원'], removed: [] }).important, true);
  assert.equal(importantChange({ added: ['문장 표현을 다듬었습니다.'], removed: ['표현 수정'] }).important, false);
  const n = importantChange({ added: [], removed: [] }, ['개정 지침.pdf']);
  assert.equal(n.important, true); assert.match(n.note, /신규 첨부 1건: 개정 지침\.pdf/);
});
