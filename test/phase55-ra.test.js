// 5.5-H 위험성평가 작성 품질: 작업 유형 10종·상세 16항목·품질검토 12종·대책 후보·AI 행 정리·사내 기본 기준(순수 함수, 에뮬레이터 불필요)
import test from 'node:test';
import assert from 'node:assert/strict';
import { RA_KINDS, RA_COL_LABELS, RA_DETAIL_KEYS, isGenericMeasure, measureItems, cleanAiRows, cleanRaDefaults, raContext, isRaRefRecord, AI_ROW_KEYS } from '../shared/raSheet.js';
import { reviewRa, measureCandidates, RA_CHECKS } from '../shared/raReview.js';
import { OPT, sanitize } from '../shared/schema.js';
import { siteReadiness } from '../shared/certReadiness.js';
import { screenAiRows } from '../server/raSheet.js';

const BANDS = '1-4:허용 가능, 5-9:개선 필요, 10-20:즉시 개선';

test('5.5-H 작업 유형 10종·검토 12종·상세 16항목(지시서 이름 그대로)', () => {
  assert.deepEqual(RA_KINDS, ['정기 위험성평가', '수시 위험성평가', '비정형작업', '유지보수작업', '설비 변경작업', '외주공사', '도급 및 협력업체 작업', '사고 발생 후 재검토', '폭염 및 한랭작업', '화학물질 취급작업']);
  assert.deepEqual(OPT.raKinds, RA_KINDS, '입력 화면 선택지와 같음');
  assert.deepEqual(RA_CHECKS.map(([, n]) => n), ['누락된 작업단계', '누락 가능성이 있는 위험요인', '작업과 관련 없는 위험요인', '중복 평가항목', '현재 조치와 추가 대책의 중복', '평가점수 계산 오류', '감소대책의 구체성', '조치 전후 위험성 판단근거', '근로자 참여기록', '평가결과 공유방법', '관련 법령 및 기술지침', '증빙자료 확인사항']);
  const labels = Object.values(RA_COL_LABELS);
  for (const item of ['공정', '작업명', '세부작업 단계', '작업장소', '사용설비', '기인물', '유해위험요인', '사고 발생 과정', '예상 재해형태', '현재 안전조치', '위험성 판단근거', '추가 감소대책', '조치 담당자', '조치 예정일', '조치 후 확인사항', '근로자 의견 확인사항']) {
    assert.ok(labels.some((l) => l.startsWith(item)), `16항목 ${item}`);
  }
  assert.equal(RA_DETAIL_KEYS.length, 9);
});

test('5.5-H 상세 항목은 빈 값이면 저장 안 함(기존 평가표 크기 유지), AI 초안 표시는 참일 때만', () => {
  const d = sanitize('ra', { raKind: '유지보수작업', shareMethod: 'TBM', sheetRows: [
    { process: 'a', hazard: 'b', work: '  ', step: '점검구 개방', aiDraft: 'yes' },
    { process: 'a', hazard: 'c', aiDraft: true, verify: '사진' },
  ] });
  const [r1, r2] = d.sheetRows;
  assert.equal(r1.step, '점검구 개방'); assert.ok(!('work' in r1)); assert.ok(!('aiDraft' in r1), '참이 아닌 표시는 저장 안 함');
  assert.equal(r2.aiDraft, true); assert.equal(r2.verify, '사진');
  for (const k of ['place', 'equip', 'agent', 'accType', 'basis', 'workerAsk']) assert.ok(!(k in r2), `빈 ${k} 없음`);
  assert.equal(d.raKind, '유지보수작업'); assert.equal(d.shareMethod, 'TBM');
});

test('5.5-H 일반 문구 대책 판별: 안전교육·보호구 착용·안전수칙·작업 전 점검·관리감독만 있으면 일반 문구', () => {
  for (const g of ['안전교육 실시', '보호구 착용', '안전교육 실시, 보호구 착용', '작업 전 점검', '관리감독 철저', '안전수칙 준수 및 주의']) assert.equal(isGenericMeasure(g), true, g);
  for (const c of ['방진마스크(특급) 착용', '컨베이어 풀리 방호덮개 설치', '보호구 착용, 점검구 인터록 설치', '주전원 차단 후 개인 잠금장치 부착']) assert.equal(isGenericMeasure(c), false, c);
  assert.deepEqual(measureItems('A 설치, B 부착·C 확인 및 D 교체'), ['A 설치', 'B 부착', 'C 확인', 'D 교체']);
});

test('5.5-H 품질검토 12종: 예시 평가표에서 항목별 의견이 나온다(자동 수정 없음)', () => {
  const sheet = { raMethod: '빈도·강도법', raKind: '유지보수작업', freqMax: 5, sevMax: 4, bands: BANDS, participants: '' };
  const rows = [
    { process: '배합', work: '믹서 청소', step: '내부 진입', equip: '믹서', hazard: '회전체 끼임', freq: 3, sev: 4, current: '안전교육', measures: '안전교육', owner: 'A', dueAt: '2027-01-10' },
    { process: '배합', work: '믹서 청소', step: '내부 진입', equip: '믹서', hazard: '회전체 끼임', freq: 2, sev: 4, measures: '보호구 착용', owner: 'A', dueAt: '2027-01-10' },
    { process: '배합', work: '믹서 청소', step: '외부 정리', hazard: '크레인 인양물 낙하', freq: 1, sev: 3, measures: '보호구 착용', owner: 'A', dueAt: '2027-01-10', doneAt: '2026-12-20' },
    { process: '출하', work: '상차', hazard: '추락', freq: 1, sev: 2, measures: '보호구 착용', basis: '주 1회', verify: '사진' },
  ];
  const before = JSON.stringify(rows);
  const r = reviewRa(sheet, rows, { refs: 0, files: 0 });
  assert.equal(JSON.stringify(rows), before, '평가표를 고치지 않음');
  const cnt = Object.fromEntries(r.checks.map((c) => [c.no, c.count]));
  for (const no of [1, 3, 4, 5, 7, 8, 9, 10, 11, 12]) assert.ok(cnt[no] > 0, `검토 ${no}`);
  assert.ok(r.issues.some((x) => x.check === 1 && /위험에너지 차단/.test(x.msg)), '유지보수작업의 정지·차단 단계');
  assert.ok(r.issues.some((x) => x.check === 3 && x.row === 3 && /크레인/.test(x.msg)), '작업 정보에 없는 설비 위험요인');
  assert.ok(r.issues.some((x) => x.check === 4 && x.row === 2), '같은 작업·위험요인 중복');
  assert.ok(r.issues.some((x) => x.check === 5 && x.row === 1), '현재 조치와 같은 추가 대책');
  assert.ok(r.issues.some((x) => x.check === 7 && /3개 행에 반복/.test(x.msg)));
  assert.ok(r.issues.some((x) => x.check === 12 && /조치 완료일/.test(x.msg)), '완료 행의 증빙 확인');
  // 2·6번: 설비 규칙과 평가 유형으로 빠진 위험요인, 척도 밖 점수
  const r2 = reviewRa({ raMethod: '빈도·강도법', raKind: '폭염 및 한랭작업', freqMax: 5, sevMax: 4, bands: BANDS, participants: 'x', shareMethod: 'x', refs: 'x' },
    [{ process: '파쇄', work: '컨베이어 벨트 청소', step: '벨트 하부 청소', hazard: '분진 흡입', freq: 9, sev: 2, basis: 'x', measures: '살수 설비 설치', owner: 'A', dueAt: '2027-01-10', verify: '사진', workerAsk: 'x' }]);
  assert.ok(r2.issues.some((x) => x.check === 2 && /끼임/.test(x.msg)), '컨베이어 작업인데 끼임 없음');
  assert.ok(r2.issues.some((x) => x.check === 2 && /온열/.test(x.msg)), '폭염 작업인데 온열질환 없음');
  assert.ok(r2.issues.some((x) => x.check === 6), '척도 밖 빈도');
  const r3 = reviewRa({ raKind: '사고 발생 후 재검토' }, [{ process: 'a', hazard: 'b' }], { incidents: 0 });
  assert.ok(r3.issues.some((x) => x.check === 2 && /사고사례/.test(x.msg)), '연결된 사고사례 없음');
  assert.ok(!reviewRa({ raKind: '사고 발생 후 재검토' }, [{ process: 'a', hazard: 'b' }], { incidents: 1 }).issues.some((x) => x.check === 2 && /사고사례/.test(x.msg)));
  // 행이 없으면 행 단위 검토는 '확인할 행 없음'
  const empty = reviewRa({}, [], {});
  assert.equal(empty.checks.find((c) => c.no === 4).state, '확인할 행 없음');
  assert.equal(empty.checks.find((c) => c.no === 10).state, '의견 있음');
});

test('5.5-H 품질검토 12종: 잘 작성된 평가표에는 의견 없음(헛경보 없음), 연결 자료가 있으면 11·12번 통과', () => {
  const sheet = { raMethod: '빈도·강도법', raKind: '유지보수작업', freqMax: 5, sevMax: 4, bands: BANDS, participants: '[가상] 배합반 작업자 2명 참여(TBM)', shareMethod: '[가상] TBM 공유', refs: '[가상] 위험성평가 지침 확인', evidence: '' };
  const rows = [
    { process: '배합', work: '믹서 내부 청소', step: '운전 정지 후 잠금장치 부착', equip: '믹서', hazard: '다른 작업자의 오조작으로 믹서 재가동 시 끼임', cause: '잠금 없이 정지만 하고 내부에 들어감', freq: 2, sev: 4, basis: '월 1회 작업, 잠금장치 없음', current: '작업 전 구두 연락', measures: '주전원 차단 후 개인 잠금장치·꼬리표 부착', owner: '[가상] 반장', dueAt: '2027-01-31', freqAfter: 1, sevAfter: 4, verify: '잠금장치 부착 사진', workerAsk: '잠금 열쇠 보관 방법' },
    { process: '배합', work: '믹서 내부 청소', step: '고착물 제거 후 복구·시운전', equip: '믹서', hazard: '시운전 중 블레이드에 손 끼임·말림', cause: '점검구를 연 채 시운전', freq: 2, sev: 4, basis: '시운전 때마다 노출', current: '시운전 전 육안 확인', measures: '점검구 인터록 설치와 작동 확인', owner: '[가상] 반장', dueAt: '2027-01-31', freqAfter: 1, sevAfter: 4, verify: '인터록 작동 시험 기록', workerAsk: '시운전 신호 방법' },
  ];
  const r = reviewRa(sheet, rows, {});
  assert.equal(r.total, 0, JSON.stringify(r.issues));
  assert.ok(r.checks.every((c) => c.state === '이상 없음'));
  // 기록이 비어도 연결된 법령·지침, 첨부파일이 있으면 11·12번 의견 없음
  const r2 = reviewRa({ ...sheet, refs: '' }, rows.map((x) => ({ ...x, doneAt: '2026-12-20' })), { refs: 1, files: 2 });
  assert.equal(r2.checks.find((c) => c.no === 11).count, 0); assert.equal(r2.checks.find((c) => c.no === 12).count, 0);
  assert.equal(reviewRa({ ...sheet, refs: '' }, rows, { refs: 0 }).checks.find((c) => c.no === 11).count, 1);
  // AI 초안 행 수
  assert.equal(reviewRa(sheet, [{ ...rows[0], aiDraft: true }, rows[1]]).aiPending, 1);
});

test('5.5-H 규칙 기반 감소대책 후보: 설비 규칙·평가 유형별, 이미 있는 대책 제외', () => {
  const mix = measureCandidates({ process: '배합', work: '믹서 청소', step: '내부 진입', equip: '믹서', hazard: '회전체 끼임', current: '', measures: '' }, '유지보수작업');
  assert.ok(mix.length > 0 && mix.length <= 8); assert.ok(mix.some((x) => /인터록|전원 차단|LOTO/.test(x)), JSON.stringify(mix));
  const without = measureCandidates({ work: '믹서 청소', hazard: '끼임', measures: mix[0] }, '유지보수작업');
  assert.ok(!without.includes(mix[0]), '이미 적은 대책은 후보에서 제외');
  const heat = measureCandidates({ work: '야외 골재 하역', hazard: '열사병' }, '폭염 및 한랭작업');
  assert.ok(heat.some((x) => /물|그늘|휴식/.test(x)));
  assert.ok(!mix.some((x) => /제\s*\d+\s*조/.test(x)), '조문을 만들지 않음');
});

test('5.5-H AI 행 정리: 정해진 글 항목만, 점수·담당·날짜·참여·완료 값 버림, 위험요인·작업 없는 행 제외, 모두 AI 초안 표시', () => {
  const rows = cleanAiRows([
    { process: '배합', step: '점검구 개방', hazard: '블레이드 끼임', measures: '인터록 설치', freq: 3, sev: 4, risk: 12, owner: '홍길동', dueAt: '2027-01-31', doneAt: '2027-01-15', participants: '근로자 참여', aiDraft: false, id: 'fixed', evil: '<script>' },
    { process: '배합', hazard: '' }, { hazard: '작업 없음' }, null, 'text',
    { work: '긴 행', hazard: 'x'.repeat(500) },
  ]);
  assert.equal(rows.length, 2);
  const [a, b] = rows;
  assert.equal(a.aiDraft, true); assert.notEqual(a.id, 'fixed');
  for (const k of ['freq', 'sev', 'risk', 'owner', 'dueAt', 'doneAt', 'participants', 'evil']) assert.ok(!(k in a), k);
  assert.ok(Object.keys(a).every((k) => k === 'id' || k === 'aiDraft' || AI_ROW_KEYS.includes(k)));
  assert.equal(b.hazard.length, 300, '글자 수 제한');
  assert.equal(cleanAiRows(Array.from({ length: 20 }, (_, i) => ({ work: `w${i}`, hazard: 'h' })), 15).length, 15, '최대 행 수');
  assert.deepEqual(cleanAiRows('not array'), []);
});

test('5.5-H AI 행 문장 점검: 입력에 없는 조문·법령명·단위 수치·신뢰도 표현 구절만 빼고, 평가 방법 이름은 허용', () => {
  const src = '<자료>\n공정: 배합\n작업명: 믹서 내부 청소\n작업 조건·현재 조치(담당자 입력): 월 1회, 2인 작업\n</자료>';
  const { rows, removed } = screenAiRows([
    { process: '배합', step: '점검구 개방', hazard: '끼임', measures: '점검구 인터록 작동 확인, 산업안전보건기준에 관한 규칙 제92조에 따른 정지, 잠금장치 부착', basis: '빈도·강도법으로 월 1회 작업 빈도 확인. 신뢰도 높음' },
    { process: '배합', step: '고착물 제거', hazard: '추락', measures: '안전난간 높이 90cm 이상 설치, 2인 1조 작업' },
  ], src);
  assert.equal(rows[0].measures, '점검구 인터록 작동 확인, 잠금장치 부착');
  assert.ok(rows[0].basis.includes('빈도·강도법') && !rows[0].basis.includes('신뢰도'));
  assert.equal(rows[1].measures, '2인 1조 작업', '출처 없는 수치 기준 구절 제외(담당자가 원문 확인 후 입력)');
  assert.equal(removed, 3);
  const ok = screenAiRows([{ process: 'a', hazard: 'b', measures: '제92조 확인' }], '사내 지침 제92조 참고');
  assert.equal(ok.rows[0].measures, '제92조 확인', '입력에 있는 조문은 유지'); assert.equal(ok.removed, 0);
});

test('5.5-H 사내 기본 기준 정리: 방법·척도(2~10)·등급 기준·메모만, 의미 없으면 비움', () => {
  assert.deepEqual(cleanRaDefaults({ method: '빈도·강도법', freqMax: '5', sevMax: 4.7, bands: `${BANDS}, 잘못`, note: ' 메모 ', x: 1 }), { method: '빈도·강도법', freqMax: 5, sevMax: 4, bands: BANDS, note: '메모' });
  assert.equal(cleanRaDefaults({ method: '없는 방법', freqMax: 99, sevMax: 1 }), null);
  assert.deepEqual(cleanRaDefaults({ method: '3단계 판단법' }), { method: '3단계 판단법', freqMax: null, sevMax: null, bands: '', note: '' });
  assert.equal(cleanRaDefaults(null), null); assert.equal(cleanRaDefaults('문자'), null);
});

test('5.5-H 검토 맥락: 연결된 법령·지침·사고사례·첨부 수, 인정심사 비교도 12종 검토 수를 쓴다', () => {
  const linked = [
    { type: 'law', data: {} }, { type: 'doc', data: { category: '안전보건 기술지침' } }, { type: 'doc', data: { category: '회의록' } },
    { type: 'info', data: { infoTypes: ['고시·지침·행정해석'] } }, { type: 'incident', data: {} }, { type: 'law', deletedAt: 'x', data: {} },
  ];
  assert.deepEqual(raContext(linked, 3), { refs: 3, incidents: 1, files: 3 });
  assert.equal(isRaRefRecord(null), false);
  const ra = { id: 1, data: { site: 1, raMethod: '3단계 판단법', participants: 'x', sheetRows: [{ process: 'a', hazard: 'b', grade3: '상', measures: '' }] } };
  const lists = { cert: [], mock: [], certdoc: [], criteria: [], obligation: [], ra: [ra] };
  const [plain] = siteReadiness([{ id: 1, data: { name: 'A' } }], lists, '2026-12-24');
  const [withCtx] = siteReadiness([{ id: 1, data: { name: 'A' } }], { ...lists, raCtx: () => ({ refs: 1, files: 0, incidents: 0 }) }, '2026-12-24');
  assert.equal(plain.raIssues - withCtx.raIssues, 1, '연결된 법령·지침이 있으면 11번 의견 없음');
});
