// 5-C 분야별 전문 AI 비서: 질문 분야 분류(규칙 기반, AI 호출 없음)·분야별 검색 범위·확인 항목.
// 확인 항목은 '무엇을 확인해야 하는지' 안내이며 법적 의무·기준값을 새로 만들지 않는다.
export const DOMAINS = [
  { key: 'law', label: '법령·규제 대응', words: ['법령', '법률', '시행령', '시행규칙', '고시', '개정', '시행일', '조문', '의무', '과태료', '중대재해'], sources: ['law_current', 'law_upcoming', 'notice', 'interp', 'cases'],
    checks: ['적용 법령명·조문(원문 링크) 확인', '시행일·경과규정 확인', '당사 사업장 적용 여부는 담당자 확정', '사내 규정 개정 필요 여부'] },
  { key: 'incident', label: '재해사례·사고 분석', words: ['사고', '재해', '사망', '부상', '끼임', '추락', '깔림', '부딪힘', '사례'], sources: ['incident', 'guide', 'cases'],
    checks: ['사고 원인은 공식 조사 결과 기준(조사 중이면 단정 금지)', '당사 유사 공정·설비 여부', '재발 방지 대책의 당사 적용 가능성'] },
  { key: 'ra', label: '위험성평가', words: ['위험성평가', '위험요인', '유해위험', '빈도', '강도', '감소대책', '허용'], sources: ['ra', 'incident', 'guide', 'base'],
    checks: ['평가 대상 공정·작업 범위', '근로자 참여 기록(실제 참여만)', '개선 대책의 구체성·담당·기한', '평가 점수는 담당자 확정'] },
  { key: 'cert', label: '위험성평가 인정심사', words: ['인정심사', '인정 심사', '재인정', '심사', '인정서', '사후심사'], sources: ['ra', 'notice', 'regdoc'],
    checks: ['공식 심사 기준 원문 확인(임의 배점 없음)', '제출 서류 목록·보완 사항', '사업장별 준비 현황'] },
  { key: 'edu', label: '안전보건교육', words: ['교육', '훈련', 'TBM', '교안', 'PPT', '강의', '이수'], sources: ['edu', 'incident', 'guide', 'law_current'],
    checks: ['교육 대상·시간 기준은 법령 원문 확인', '실제 이수 기록·서명은 사람이 작성', '최근 사고사례 반영'] },
  { key: 'chem', label: '화학물질·MSDS', words: ['화학물질', 'MSDS', '물질안전보건자료', '유해물질', '독성', '누출', '취급'], sources: ['law_current', 'guide', 'incident', 'base'],
    checks: ['물질별 MSDS 최신본', '보호구·환기 설비', '관련 법령(화학물질관리법 등) 적용 여부 확인'] },
  { key: 'health', label: '보건·작업환경', words: ['보건', '작업환경', '소음', '분진', '측정', '건강진단', '근골격', '온열', '한랭', '직업병'], sources: ['law_current', 'guide', 'notice'],
    checks: ['측정·검진 주기는 법령 원문 확인', '측정 결과·노출 기준 비교는 실제 측정값으로', '보호구 지급·착용 확인'] },
  { key: 'equip', label: '설비·기계·장비', words: ['설비', '기계', '장비', '컨베이어', '믹서', '크레인', '지게차', '로더', '방호장치', '정비', 'LOTO', '잠금'], sources: ['guide', 'incident', 'base', 'law_current'],
    checks: ['방호장치·안전검사 대상 여부', '정비 시 전원 차단·잠금 절차', '설비별 유사 사고사례'] },
  { key: 'contractor', label: '협력업체·도급', words: ['협력업체', '도급', '수급인', '하청', '외주', '협력사'], sources: ['law_current', 'interp', 'incident', 'base'],
    checks: ['도급인 의무 범위는 법령 원문 확인', '협의체·합동점검 기록', '협력업체 작업 위험성평가 공유'] },
  { key: 'emergency', label: '비상대응·화재·폭발', words: ['비상', '화재', '폭발', '대피', '소화', '응급', '구조', '재난', '태풍', '호우'], sources: ['guide', 'incident', 'notice'],
    checks: ['비상연락망·대피 경로 최신화', '훈련 실제 실시 기록', '설비별 화재·폭발 위험요인'] },
  { key: 'doc', label: '사내 규정·문서', words: ['규정', '지침', '절차서', '매뉴얼', '문서', '서식', '사내'], sources: ['regdoc', 'law_current', 'law_upcoming'],
    checks: ['개정 법령과 사내 문서 대조', '원본 문서는 수정하지 않고 개정 초안으로', '승인 절차'] },
  { key: 'report', label: '보고·경영 지표', words: ['보고', '보고서', '경영', '실적', '통계', '현황', '월간', '분기'], sources: ['reports', 'siteresult', 'incident'],
    checks: ['수치는 등록 자료 집계로만', '기간·대상 범위 명시', '추정치·예측치 표시 금지'] },
];
export const DOMAIN = Object.fromEntries(DOMAINS.map((d) => [d.key, d]));

// 분류: 검색어 일치 수 기준. 1위가 없거나 동점이면 '일반'(분야 범위 적용 안 함)
export function classifyDomain(q) {
  const t = String(q || '');
  const scored = DOMAINS.map((d) => ({ key: d.key, n: d.words.filter((w) => t.includes(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (!scored.length) return { key: 'general', label: '일반', alternatives: [] };
  if (scored[1] && scored[1].n === scored[0].n) return { key: 'general', label: '일반(여러 분야)', alternatives: scored.slice(0, 3).map((x) => x.key) };
  return { key: scored[0].key, label: DOMAIN[scored[0].key].label, alternatives: scored.slice(1, 3).map((x) => x.key) };
}

// 사용자가 고른 분야(없거나 auto면 자동 분류). 검색 범위는 사용자가 직접 고른 경우에만 적용한다.
export function resolveDomain(q, chosen) {
  if (chosen && chosen !== 'auto' && DOMAIN[chosen]) return { key: chosen, label: DOMAIN[chosen].label, auto: false, checks: DOMAIN[chosen].checks, sources: DOMAIN[chosen].sources };
  const c = classifyDomain(q);
  return { ...c, auto: true, checks: DOMAIN[c.key]?.checks || [], sources: [] };
}
