// 5.5-F 계정별 AI 업무 기억(서버·화면 공통 규칙).
// - 사용자가 직접 등록한 내용만 기억한다(자동 수집하지 않음). 계정마다 따로 저장되고 다른 사용자와 공유되지 않는다.
// - 비밀번호·API 키·인증정보·주민등록번호·전화번호·이메일·카드/계좌번호는 저장하지 않는다(서버가 거절).
// - 답변에 쓰인 기억은 '활용된 기억'으로 함께 보여 준다. 기억은 근거 자료가 아니며 답변 형식·범위를 정하는 데만 쓴다.
export const MEMORY_KINDS = [
  { key: 'duty', label: '담당 업무', ex: '레미콘 3개 공장 안전보건 총괄' },
  { key: 'industry', label: '관심 업종', ex: '레미콘, 석산' },
  { key: 'law', label: '관심 법령', ex: '산업안전보건기준에 관한 규칙(컨베이어)' },
  { key: 'keyword', label: '관심 키워드', ex: '컨베이어 끼임, 동절기 결빙' },
  { key: 'reportFormat', label: '선호하는 보고서 형식', ex: '경영진용 1쪽 요약 + 표 중심' },
  { key: 'eduRatio', label: '교육자료 기본 비율', ex: '4:3' },
  { key: 'font', label: '기본 글꼴', ex: 'Noto Sans KR' },
  { key: 'audience', label: '교육 대상', ex: '신규 채용자, 협력업체 운전원' },
  { key: 'form', label: '자주 사용하는 문서양식', ex: '작업허가서, TBM 일지' },
  { key: 'ongoing', label: '진행 중인 업무', ex: '석산 발파 위험성평가 재검토(1월 말까지)' },
  { key: 'review', label: '이전 검토사항', ex: '컨베이어 비상정지 스위치 위치 재검토 필요' },
  { key: 'criteria', label: '사용자가 확정한 판단기준', ex: '중대 위험은 가능성 3 이상·중대성 4 이상' },
  { key: 'frequent', label: '자주 요청하는 업무', ex: '주간 사고사례 요약' },
];
export const MEMORY_LABEL = Object.fromEntries(MEMORY_KINDS.map((k) => [k.key, k.label]));
export const MEMORY_MAX = 100;
export const MEMORY_TEXT_MAX = 300;

// 저장하지 않는 내용(사유 이름만 돌려준다 — 입력값을 기록하거나 되돌려 보내지 않음)
const REJECT = [
  [/(비밀\s*번호|패스워드|password|passwd|\bpw\s*[:=])/i, '비밀번호'],
  [/AIza[0-9A-Za-z_-]{20,}|\bsk-[A-Za-z0-9_-]{16,}|\bghp_[A-Za-z0-9]{20,}|xox[abp]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY/, 'API 키·비밀키'],
  [/(api\s*-?\s*key|api\s*키|인증\s*키|서비스\s*키|secret|시크릿|액세스\s*토큰|access\s*token|bearer\s|\botp\b|인증\s*번호|복구\s*코드)/i, '인증정보'],
  [/(?<![\w/.-])[A-Za-z0-9_-]{32,}(?![\w/.-])/, '인증값으로 보이는 긴 문자열'],
  [/\b\d{6}\s*[-–]\s*[1-4]\d{6}\b/, '주민등록번호'],
  [/\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b|\b0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}\b/, '전화번호'],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, '이메일 주소'],
  [/\b\d{4}[-\s]\d{4}[-\s]\d{4}[-\s]\d{4}\b/, '카드번호'],
  [/(계좌|account)\s*(번호)?\s*[:=]?\s*\d[\d-]{8,}/i, '계좌번호'],
];
export function memoryReject(text) {
  const t = String(text || '');
  return [...new Set(REJECT.filter(([re]) => re.test(t)).map(([, why]) => why))];
}
export function cleanMemoryInput(body = {}) {
  const kind = MEMORY_LABEL[body.kind] ? body.kind : null;
  const text = String(body.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MEMORY_TEXT_MAX);
  return { kind, text };
}

// ───────── 질문에 맞는 기억 고르기(활용된 기억) ─────────
const bigrams = (s) => {
  const out = new Set();
  for (const w of String(s || '').replace(/[^가-힣A-Za-z0-9]/g, ' ').split(/\s+/)) { if (w.length < 2) continue; for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2).toLowerCase()); }
  return out;
};
const TOPIC = [
  [/교육|PPT|피피티|슬라이드|교안|강의/i, ['eduRatio', 'font', 'audience']],
  [/보고서?|업무\s*보고|경영진/, ['reportFormat']],
  [/양식|서식|문서\s*작성|작업\s*허가/, ['form']],
  [/위험성\s*평가|검토|판단|기준|중대\s*위험/, ['criteria', 'review']],
  [/진행|미완료|남은\s*업무|할\s*일|이어서|지난\s*번|저번|이전/, ['ongoing', 'review', 'frequent']],
];
// items: [{ id, kind, text, active }] → 질문과 관련된 기억만 이유와 함께(최대 6개)
export function memoryForQuestion(items = [], question = '') {
  const q = String(question || '');
  const qb = bigrams(q);
  const kinds = new Set(TOPIC.filter(([re]) => re.test(q)).flatMap(([, ks]) => ks));
  const out = [];
  for (const m of items) {
    if (m.active === false || !m.text) continue;
    const mb = bigrams(m.text); let n = 0; for (const x of mb) if (qb.has(x)) n++;
    const why = kinds.has(m.kind) ? '질문 주제에 맞는 기억' : n >= 2 ? '질문과 같은 단어 포함' : '';
    if (why) out.push({ id: m.id, kind: m.kind, label: MEMORY_LABEL[m.kind] || m.kind, text: m.text, why });
  }
  return out.slice(0, 6);
}

// ───────── 업무 이어가기 의도(지난번 결과물·검토사항·업무보고·사고사례) ─────────
export const CONTINUITY = [
  { key: 'edu', label: '지난번 교육자료', re: /(지난\s*번|저번|이전에|전에|최근에?)\s*.{0,12}(교육\s*자료|PPT|피피티|교안|슬라이드|교육용)/i },
  { key: 'ra', label: '지난번 위험성평가 검토사항', re: /(지난\s*번|저번|이전|최근).{0,12}위험성\s*평가.{0,20}(미완료|남은|안\s*끝난|진행|검토\s*사항|후속)/ },
  { key: 'report', label: '지난달 업무보고의 다음 달 추진계획', re: /(지난\s*달|전\s*월|지난\s*번|저번).{0,10}(업무\s*보고|보고서).{0,24}(추진\s*계획|다음\s*(달|기간)|계획|일정)/ },
  { key: 'incident', label: '지난번 검토한 사고사례의 추가 정보', re: /(지난\s*번|저번|이전|최근).{0,12}(검토|확인|본).{0,6}사고\s*사례.{0,16}(추가|후속|새|더|최신)/ },
];
export const continuityIntent = (q) => CONTINUITY.find((c) => c.re.test(String(q || ''))) || null;

// 이어서 질문: 짧거나 앞 질문을 가리키는 말로 시작하면 앞 질문과 합쳐서 해석한다
export const FOLLOW_RE = /^\s*(그럼|그러면|그리고|추가로|그\s*중|이\s*중|거기서|관련해서|그것|그거|이것|이거|또|더)/;
export function followQuestion(prevQuestion, q) {
  const cur = String(q || '').trim(); const prev = String(prevQuestion || '').trim();
  if (!prev) return cur;
  return `${prev} ${cur.replace(FOLLOW_RE, '').trim()}`.trim();
}
