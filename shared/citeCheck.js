// 5-R AI 답변 인용 검증(규칙 기반, AI 호출 없음)
// 답변 문장에 나온 법령명이 근거 자료(보낸 자료) 안에 실제로 있는지 확인한다.
// 조문 번호·날짜 검증은 server/assistant.js validateAiAnswer 가 이미 한다.

// 흔한 약칭 → 정식 명칭(자료에 정식 명칭만 있어도 통과)
export const LAW_ALIAS = {
  산안법: '산업안전보건법',
  중처법: '중대재해 처벌 등에 관한 법률',
  중대재해처벌법: '중대재해 처벌 등에 관한 법률',
  산재보험법: '산업재해보상보험법',
  화관법: '화학물질관리법',
  화평법: '화학물질의 등록 및 평가 등에 관한 법률',
};

// '법'으로 끝나지만 법령명이 아닌 일반 낱말
const NOT_LAW = new Set(['방법', '기법', '공법', '작업방법', '용법', '해법', '불법', '위법', '적법', '편법', '문법', '합법', '사법', '입법', '헌법', '관련법', '현행법', '해당법', '개정법', '특별법', '처리방법', '시험방법', '평가방법', '측정방법', '관리방법', '조치방법', '점검방법', '사용방법', '교육방법', '산정방법', '계산방법', '분석방법', '보관방법', '설치방법', '운영방법', '예방법', '대처법', '해결법', '공사방법', '접근법', '안전수칙법']);

const squash = (s) => String(s || '').replace(/[\s·ㆍ「」『』"'()]/g, '');

// 법령명 후보 추출: 「…」 안의 이름 + '…법/법률/시행령/시행규칙' 형태
export function lawNames(text) {
  const t = String(text || '');
  const out = new Set();
  for (const m of t.matchAll(/[「『]([^」』]{2,60})[」』]/g)) out.add(m[1].trim());
  for (const m of t.matchAll(/([가-힣][가-힣·ㆍ]{1,24}(?:\s?등에 관한 법률|에 관한 법률|법률|법))(\s?시행령|\s?시행규칙)?(?=$|[\s,.)·의에은는상과와을를로이가및]|에서|에 따라)/g)) {
    const name = (m[1] + (m[2] || '')).trim();
    const head = m[1].replace(/\s/g, '');
    if (NOT_LAW.has(head) || head.length < 3) continue;
    if (/방법$|기법$|공법$/.test(head)) continue;
    out.add(name);
  }
  return [...out];
}

// 근거 자료에 없는 법령명 목록
export function unknownLaws(text, sourceText) {
  const src = squash(sourceText);
  if (!src) return lawNames(text);
  return lawNames(text).filter((n) => {
    const s = squash(n);
    if (src.includes(s)) return false;
    const base = s.replace(/시행령$|시행규칙$/, '');
    const full = LAW_ALIAS[base];
    if (full && src.includes(squash(full))) return false;
    // 시행령·시행규칙은 본법만 자료에 있어도 '본법' 기준으로는 통과시키지 않는다(하위법령 혼동 방지)
    return true;
  });
}

// 답변 구분(5-R): 공식 원문 확인 / 수집자료 사실 / AI 해석 / AI 추천 / 추가 확인 필요
export const ANSWER_CLASS = {
  core: 'AI 정리(근거 자료 표시)',
  detail: '수집자료에서 확인된 내용(AI 정리)',
  laws: 'AI 해석(법령 원문 아님)',
  company: 'AI 정리(사내 자료 근거)',
  followups: 'AI 추천사항(검토 권장)',
  needsCheck: '추가 확인 필요',
};

export const ASSISTANT_PROMPT_VER = 'asst-5.5'; // 5.5-D 수치·상태 구분·신뢰도 금지 규칙 추가

// 품질 통계(저장된 답변 기록·평가에서 계산, 신뢰도 백분율은 만들지 않음)
export function qualityStats(answers = [], feedback = []) {
  const n = answers.length;
  const kept = answers.reduce((s, a) => s + (a.kept || 0), 0);
  const dropped = answers.reduce((s, a) => s + (a.dropped || 0), 0);
  const failed = answers.filter((a) => a.failed).length;
  const cached = answers.filter((a) => a.cached).length;
  const reasons = {};
  for (const a of answers) for (const r of a.reasons || []) reasons[r] = (reasons[r] || 0) + 1;
  const fb = { good: 0, bad: 0, report: 0, fix: 0, open: 0 };
  for (const f of feedback) {
    if (f.kind === '도움됨') fb.good++; else if (f.kind === '도움 안 됨') fb.bad++; else if (f.kind === '오류 신고') fb.report++; else if (f.kind === '수정 요청') fb.fix++;
    if (f.status === '검토 대기') fb.open++;
  }
  const rate = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return {
    answers: n, failed, cached, kept, dropped,
    failRate: rate(failed, n), reuseRate: rate(cached, n),
    dropRate: rate(dropped, kept + dropped), // 검증에서 빠진 문장 비율(근거·법령명·조문·날짜 불일치)
    reasons, feedback: fb,
  };
}
