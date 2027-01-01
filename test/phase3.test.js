// 3단계 단위 테스트 — 에뮬레이터 없이 실행(문서 텍스트 추출, 인정·재인정 공통 계산)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractText, pickRelevant, cmapDirOf } from '../server/extract.js';
import { compareCriteria, applicableCriteria, mockSummary, mockItemsFrom, certAlertHits, suggestValidUntil } from '../shared/cert.js';
import { itemsFromSheetUnits, dateChecks } from '../server/certs.js';

const fx = (n) => fs.readFileSync(new URL(`./fixtures/docs/${n}`, import.meta.url));

test('PDF 한글 CMap 경로: Windows 드라이브·한글·공백 경로와 외부 CMap 필요 PDF', async () => {
  // Windows 경로는 Linux에서도 windows:true 로 같은 변환을 검사한다(실제 Windows 실행 검증은 별도).
  assert.equal(cmapDirOf('file:///C:/projects/%EC%95%88%EC%A0%84%20%ED%8F%B4%EB%8D%94/server/extract.js', { windows: true }), 'C:/projects/안전 폴더/server/cmaps/');
  assert.equal(cmapDirOf('file:///D:/a%20b/server/extract.js', { windows: true }), 'D:/a b/server/cmaps/');
  assert.equal(cmapDirOf('file:///home/u/%EC%95%88%EC%A0%84%20a/server/extract.js', { windows: false }), '/home/u/안전 a/server/cmaps/');
  // 글꼴을 넣지 않고 UniKS-UCS2-H CMap 으로만 읽을 수 있는 PDF(test/fixtures/mkcid.mjs 로 생성)
  const r = await extractText(fx('cid-korean.pdf'), 'cid-korean.pdf');
  assert.equal(r.status, '추출 완료');
  assert.ok(r.units[0].text.includes('사업장 위험성평가에 관한 지침 제5조'), JSON.stringify(r.units));
});

test('문서 텍스트 추출: 형식별 위치 단위(페이지·슬라이드·조항·셀) 보존', async () => {
  const pdf = await extractText(fx('guide.pdf'), 'guide.pdf');
  assert.equal(pdf.status, '추출 완료');
  assert.ok(pdf.units.some((u) => u.loc === '1페이지' && u.text.includes('위험성 결정')), JSON.stringify(pdf.units));
  const ppt = await extractText(fx('edu.pptx'), 'edu.pptx');
  assert.ok(ppt.units.some((u) => u.loc === '슬라이드 1' && u.text.includes('컨베이어')));
  assert.ok(ppt.units.some((u) => /발표자 노트/.test(u.loc)));
  const docx = await extractText(fx('rule.docx'), 'rule.docx');
  assert.ok(docx.units.some((u) => u.loc.includes('제1장')));
  const xlsx = await extractText(fx('ra.xlsx'), 'ra.xlsx');
  assert.ok(xlsx.units.some((u) => u.loc === '정기평가!A2:C2' && u.text === '파쇄 | 크러셔 끼임 | 방호덮개'));
  const hwpx = await extractText(fx('rule.hwpx'), 'rule.hwpx');
  assert.ok(hwpx.units.some((u) => u.loc === '제7조(보호구)'));
  const hwp = await extractText(fx('sample.hwp'), 'sample.hwp');
  assert.equal(hwp.status, '추출 완료');
  assert.ok(hwp.units.some((u) => u.text.includes('안녕하세요')));
  const txt = await extractText(fx('note.txt'), 'note.txt');
  assert.ok(txt.units[0].text.includes('제4조'));
  // 이미지·구형 형식·깨진 파일은 내용을 만들지 않고 상태만 표시
  assert.equal((await extractText(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), 'a.png')).status, 'OCR 필요');
  assert.equal((await extractText(Buffer.from('xx'), 'a.doc')).status, '변환 필요');
  const broken = await extractText(Buffer.from('not a zip'), 'b.docx');
  assert.ok(['수동 확인 필요', '변환 필요'].includes(broken.status), broken.status);
  assert.equal(broken.units.length, 0);
  // 관련 부분만 발췌
  const picked = pickRelevant(xlsx.units, '크러셔 방호덮개', { maxChars: 100 });
  assert.ok(picked.length >= 1 && picked[0].text.includes('크러셔'));
});

const crit = (id, data) => ({ id, type: 'criteria', data: { status: '공식 확인 완료', items: [], ...data } });

test('심사기준 비교: 신설·삭제·배점 변경·주제 분류, 총점은 배점 미확인이면 계산 안 함', () => {
  const A = crit(1, { items: [{ no: '1', item: '사전준비', criteria: '실시규정 작성', points: 10, required: true }, { no: '2', item: '근로자 참여', criteria: '근로자 의견 청취', points: 10 }, { no: '3', item: '폐지항목', points: 5 }] });
  const B = crit(2, { items: [{ no: '1', item: '사전준비', criteria: '실시규정 작성', points: 15, required: true }, { no: '2', item: '근로자 참여', criteria: '근로자대표 참여 및 의견 청취', points: 10 }, { no: '4', item: '결과 공유', criteria: 'TBM 공유', points: null }], transition: '종전 신청분은 종전 기준' });
  const d = compareCriteria(A, B);
  assert.equal(d.added.length, 1); assert.equal(d.removed.length, 1); assert.equal(d.pointsChanged.length, 1);
  assert.equal(d.totalBefore, 25); assert.equal(d.totalAfter, null);
  assert.ok(d.topics['근로자 참여기준 변경'].some((x) => x.includes('근로자 참여')));
  assert.ok(d.topics['결과 공유 관련 변경'].some((x) => x.includes('[신설]')));
  assert.ok(d.certImpact.some((x) => x.includes('필수 항목 변경')));
  assert.ok(d.textChanges.some((t) => t.field === '예외 및 경과조치'));
});

test('심사일 적용 기준: 근거가 부족하면 공식 확인 필요', () => {
  const v1 = crit(1, { name: '기준', version: 'v1', effectiveAt: '2025-01-01' });
  const v2 = crit(2, { name: '기준', version: 'v2', effectiveAt: '2026-07-01' });
  assert.equal(applicableCriteria([v1, v2], {}).state, '공식 확인 필요');
  let r = applicableCriteria([v1, v2], { auditAt: '2026-03-01' });
  assert.equal(r.criteria.id, 1); assert.equal(r.state, '판단 근거 있음');
  r = applicableCriteria([v1, v2], { appliedAt: '2026-05-01', auditAt: '2026-08-01' });
  assert.equal(r.criteria.id, 1); assert.equal(r.state, '공식 확인 필요'); // 신청~심사 사이에 새 기준 시행
  r = applicableCriteria([v1, { ...v2, data: { ...v2.data, status: '공식 확인 필요' } }], { auditAt: '2026-09-01' });
  assert.equal(r.state, '공식 확인 필요');
  assert.equal(applicableCriteria([], { auditAt: '2026-09-01' }).criteria, null);
});

test('모의심사 집계: 공식 배점만 사용, 배점 미확인은 점수 제외, 내부 참고용 표시', () => {
  const c = crit(1, { items: [{ id: 'a', no: '1', area: '사전준비', item: '규정', points: 10, required: true }, { id: 'b', no: '2', area: '실시', item: '참여', points: 20 }, { id: 'c', no: '3', area: '실시', item: '공유', points: null }] });
  const items = mockItemsFrom(c);
  assert.equal(items.length, 3); assert.equal(items[2].points, null);
  items[0].selfScore = 8; items[0].met = '일부 충족';
  items[1].selfScore = 20; items[1].met = '충족';
  const s = mockSummary(items, { auditAt: '2027-01-10', today: '2027-01-01' });
  assert.equal(s.total, 30); assert.equal(s.got, 28); assert.equal(s.rate, 93.3);
  assert.equal(s.unknownPoints.length, 1); assert.equal(s.daysToAudit, 9);
  assert.equal(s.deductions[0].lost, 2);
  assert.match(s.label, /내부 참고용/);
  assert.equal(mockSummary([]).total, null);
});

test('인정 알림 D-day·유효기간 후보(설정 없으면 계산 안 함)', () => {
  const c = { data: { validUntil: '2027-01-31', auditAt: '2027-01-08', alertDays: [] } };
  assert.deepEqual(certAlertHits(c, '2027-01-01').map((h) => h.left), [30, 7]);
  assert.deepEqual(certAlertHits({ data: { ...c.data, alertDays: ['7'] } }, '2027-01-01').map((h) => h.key), ['auditAt']);
  assert.equal(suggestValidUntil('2024-03-15', {}), '');
  assert.equal(suggestValidUntil('2024-03-15', { validYears: '3' }), '2027-03-15');
  assert.equal(suggestValidUntil('2024-03-15', { validYears: '3', minusOneDay: true }), '2027-03-14');
});

test('심사표 Excel 해석·준비서류 날짜 규칙', () => {
  const units = [{ loc: 'S!A1:E1', text: '항목번호 | 평가항목 | 평가기준 | 배점 | 확인 증빙' }, { loc: 'S!A2:E2', text: '1 | 사전준비 | 규정 작성 | 10점 | 실시규정' }, { loc: 'S!A3:E3', text: '2 | 공유 | TBM 공유 |  | 회의록' }];
  const it = itemsFromSheetUnits(units);
  assert.equal(it.length, 2); assert.equal(it[0].points, 10); assert.equal(it[1].points, null);
  assert.match(it[0].note, /S!A2:E2/);
  assert.ok(dateChecks({ data: { writtenAt: '2026-01-10', conductedAt: '2026-01-20' } }).some((x) => x.includes('앞섭니다')));
  assert.match(dateChecks({ data: {} })[0], /입력되지 않았습니다/);
});

test('3-C 문서 대조: 조문 추출·후보 검색·AI 위치 검증(없는 위치·인용 제외)·강화기준 완화 차단·상태', async () => {
  const { articleNums, docCandidates, validateAiRows, statusFromRows } = await import('../server/docimpact.js');
  assert.deepEqual(articleNums('제36조, 제 36 조의 2 및 제40조'), ['36', '36-2', '40']);
  const lc = { id: 9, type: 'law_change', data: { title: '산업안전보건법 일부개정 — 위험성평가 결과 공유', articles: '제36조', keyChanges: '위험성평가 결과를 근로자에게 알려야 함', lawId: null } };
  const rd = (id, data) => ({ id, type: 'regdoc', code: `RDC-${id}`, data: { title: `문서${id}`, status: '사용 중', ...data } });
  const docs = [rd(1, { docKind: '위험성평가 실시규정' }), rd(2, { docKind: '보호구 지급기준', keywords: ['근로자에게 알려'] }), rd(3, { docKind: '보호구 지급기준' }), rd(4, { docKind: '위험성평가 실시규정', status: '폐지' })];
  const c = docCandidates(lc, docs);
  assert.deepEqual(c.map((x) => x.id).sort(), [1, 2]);
  const picked = [{ loc: '제5조(실시)', text: '위험성평가는 연 1회 정기적으로 실시한다.' }, { loc: '3페이지', text: '평가 결과는 안전관리자가 보관한다. 보존기간은 5년으로 한다.' }];
  const v = validateAiRows([
    { unit: 'U1', quote: '위험성평가는 연 1회 정기적으로 실시한다.', judgement: '수정 필요 후보', suggestion: '결과 공유 조항 추가' },
    { unit: 'U9', quote: '없는 위치', judgement: '누락 후보' },
    { unit: 'U2', quote: '지어낸 인용문입니다', judgement: '수정 필요 후보' },
    { unit: 'U2', quote: '보존기간은 5년으로 한다.', judgement: '수정 필요 후보', stricter: true, suggestion: '법정 3년으로 완화' },
    { unit: 'U1', quote: '정기적으로 실시', judgement: '이상한값' },
  ], picked);
  assert.equal(v.dropped, 2);
  assert.equal(v.rows.length, 3);
  assert.equal(v.rows[0].loc, '제5조(실시)');
  assert.equal(v.rows[1].judgement, '사내 강화기준(유지)'); assert.doesNotMatch(v.rows[1].suggestion, /3년으로 완화/);
  assert.equal(v.rows[2].judgement, '판단 불가');
  assert.equal(statusFromRows(v.rows), '개정 필요 후보');
  assert.equal(statusFromRows([]), '관련 내용 없음(후보)');
  assert.equal(statusFromRows([v.rows[1]]), '사내 강화기준 유지');
});

test('3-J 상태 배지 9종: 기록된 값으로만 판단(근거 없으면 배지 없음)', async () => {
  const { statusBadges, STATUS_BADGES } = await import('../shared/status.js');
  assert.equal(STATUS_BADGES.length, 9);
  assert.deepEqual(statusBadges({ type: 'law_change', data: {} }), []);
  assert.deepEqual(statusBadges({ type: 'law_change', createdBy: null, data: { autoFrom: 3, draftState: '자동 반영(검토 전 초안)', aiStatus: '대기' } }), ['자동수집', 'AI 분석 대기', '담당자 검토 전']);
  assert.deepEqual(statusBadges({ type: 'incident', data: { autoFrom: 3, draftState: '정식 등록(담당자 확인)', aiStatus: '완료', causeStatus: '확정' } }), ['자동수집', 'AI 분석 완료', '담당자 검토 완료', '공식 확정자료']);
  assert.deepEqual(statusBadges({ type: 'info', data: { sourceStale: true, reviewStatus: '검토 완료' } }), ['담당자 검토 완료', '원문 변경', '재검토 필요']);
  assert.deepEqual(statusBadges({ type: 'inbox', data: { status: '검토 대기', aiStatus: '실패' } }), ['자동수집', '담당자 검토 전', '오류 발생']);
  assert.deepEqual(statusBadges({ type: 'criteria', data: { status: '공식 확인 필요' } }), []);
  assert.ok(statusBadges({ type: 'execreport', data: { status: '확정' } }).includes('공식 확정자료'));
  assert.ok(statusBadges({ type: 'info', data: { reviewStatus: '추가 확인 필요' } }).includes('재검토 필요'));
});
