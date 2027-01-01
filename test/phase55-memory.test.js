// 5.5-F 계정별 AI 업무 기억: 저장 거절 규칙·질문에 맞는 기억 고르기·업무 이어가기 의도·이어서 질문(순수 함수, 에뮬레이터 불필요)
import test from 'node:test';
import assert from 'node:assert/strict';
import { MEMORY_KINDS, MEMORY_LABEL, memoryReject, cleanMemoryInput, memoryForQuestion, continuityIntent, followQuestion, FOLLOW_RE } from '../shared/workMemory.js';

test('5.5-F 기억 종류 13가지(지시서 항목과 같은 이름)', () => {
  const want = ['담당 업무', '관심 업종', '관심 법령', '관심 키워드', '선호하는 보고서 형식', '교육자료 기본 비율', '기본 글꼴', '교육 대상', '자주 사용하는 문서양식', '진행 중인 업무', '이전 검토사항', '사용자가 확정한 판단기준', '자주 요청하는 업무'];
  assert.deepEqual(MEMORY_KINDS.map((k) => k.label), want);
  assert.equal(new Set(MEMORY_KINDS.map((k) => k.key)).size, 13);
  assert.equal(MEMORY_LABEL.eduRatio, '교육자료 기본 비율');
});

test('5.5-F 비밀번호·API 키·인증정보·개인정보는 저장 거절(사유 이름만 돌려줌)', () => {
  const bad = {
    '내 비밀번호는 qz7xk2fake': '비밀번호',
    'password: hunter2': '비밀번호',
    'Gemini 키 AIzaSyA1234567890abcdefghijklmnop': 'API 키·비밀키',
    'sk-abcdefghijklmnop1234567890': 'API 키·비밀키',
    '공공데이터 서비스키 보관': '인증정보',
    'Bearer eyJhbGciOi': '인증정보',
    '복구 코드 적어둠': '인증정보',
    '토큰 0123456789abcdef0123456789abcdef0123': '인증값으로 보이는 긴 문자열',
    '주민번호 900101-1234567': '주민등록번호',
    '현장소장 010-1234-5678': '전화번호',
    '담당자 someone@example.com': '이메일 주소',
    '법인카드 1234-5678-9012-3456': '카드번호',
    '계좌번호 110-123-456789': '계좌번호',
  };
  for (const [text, why] of Object.entries(bad)) assert.ok(memoryReject(text).includes(why), `${text} → ${memoryReject(text)}`);
  // 업무 내용은 통과(법령 조문·날짜·수치·URL 경로가 있어도 됨)
  for (const ok of ['레미콘 3개 공장 안전보건 총괄', '산업안전보건기준에 관한 규칙 제87조 컨베이어', '교육자료는 4:3 비율, Noto Sans KR', '석산 발파 위험성평가 재검토(2027-01-31까지)', '중대 위험은 가능성 3 이상·중대성 4 이상', 'KOSHA GUIDE M-185-2015 참고'])
    assert.deepEqual(memoryReject(ok), [], ok);
});

test('5.5-F 입력 정리: 없는 종류 거절, 공백 정리, 300자 제한', () => {
  assert.equal(cleanMemoryInput({ kind: 'hack', text: 'x' }).kind, null);
  assert.equal(cleanMemoryInput({ kind: 'duty', text: '  레미콘\n\n공장  ' }).text, '레미콘 공장');
  assert.equal(cleanMemoryInput({ kind: 'duty', text: 'ㄱ'.repeat(500) }).text.length, 300);
});

test('5.5-F 질문에 맞는 기억만 이유와 함께 고름(사용 중지한 기억 제외)', () => {
  const items = [
    { id: 'a', kind: 'eduRatio', text: '4:3', active: true },
    { id: 'b', kind: 'font', text: 'Noto Sans KR', active: true },
    { id: 'c', kind: 'reportFormat', text: '경영진용 1쪽 요약 + 표 중심', active: true },
    { id: 'd', kind: 'keyword', text: '컨베이어 끼임', active: true },
    { id: 'e', kind: 'audience', text: '신규 채용자', active: false },
    { id: 'f', kind: 'ongoing', text: '석산 발파 위험성평가 재검토', active: true },
  ];
  const edu = memoryForQuestion(items, '겨울철 교육자료 만들어줘');
  assert.deepEqual(edu.map((m) => m.id), ['a', 'b'], '교육 질문 → 비율·글꼴(사용 중지한 교육 대상은 제외)');
  assert.ok(edu.every((m) => m.why === '질문 주제에 맞는 기억'));
  assert.deepEqual(memoryForQuestion(items, '이번 달 업무보고 정리해줘').map((m) => m.id), ['c']);
  const kw = memoryForQuestion(items, '컨베이어 끼임 사고사례 찾아줘');
  assert.deepEqual(kw.map((m) => m.id), ['d']); assert.equal(kw[0].why, '질문과 같은 단어 포함');
  assert.deepEqual(memoryForQuestion(items, '지난번 하던 일 이어서 알려줘').map((m) => m.id), ['f']);
  assert.deepEqual(memoryForQuestion(items, '화학물질 MSDS 게시 기준'), [], '관련 없는 질문에는 기억을 쓰지 않음');
  assert.deepEqual(memoryForQuestion([], '교육자료'), []);
});

test('5.5-F 업무 이어가기 의도 4종(지시서 예시 문장)', () => {
  assert.equal(continuityIntent('지난번에 만든 교육자료 형식으로 다시 작성해줘.')?.key, 'edu');
  assert.equal(continuityIntent('지난번 위험성평가 검토사항 중 미완료 업무를 알려줘.')?.key, 'ra');
  assert.equal(continuityIntent('지난달 업무보고의 다음 달 추진계획이 어떻게 진행됐는지 확인해줘.')?.key, 'report');
  assert.equal(continuityIntent('지난번에 검토한 사고사례의 추가 정보를 찾아줘.')?.key, 'incident');
  for (const q of ['교육자료 만들어줘', '위험성평가 미완료 업무', '업무보고 다음 달 계획', '사고사례 추가 정보', '컨베이어 사고사례']) assert.equal(continuityIntent(q), null, q);
});

test('5.5-F 이어서 질문: 앞 질문과 합쳐 해석', () => {
  assert.ok(FOLLOW_RE.test('그럼 석산은?'));
  assert.equal(followQuestion('레미콘 컨베이어 끼임 사고사례', '그럼 석산은?'), '레미콘 컨베이어 끼임 사고사례 석산은?');
  assert.equal(followQuestion('', '석산 발파'), '석산 발파');
});
