// 키워드 기반 1차 분류 (AI 호출 없음)
// 제목과 확인 가능한 본문에 키워드를 적용해 중요도·업종·관련 업무·정보 유형·관련성을 추정한다.
// 결과는 '추정'이며 담당자 검토 전에는 확정 정보로 취급하지 않는다.

export const DEFAULT_KEYWORD_GROUPS = [
  { group: '법령', priority: 3, words: ['산업안전보건법', '중대재해처벌법', '중대재해 처벌 등에 관한 법률', '산업안전보건기준에 관한 규칙'] },
  { group: '위험성평가', priority: 3, words: ['위험성평가', '정기평가', '수시평가', '근로자 참여'] },
  { group: '인정·재인정심사', priority: 3, words: ['우수사업장', '인정심사', '재인정', '심사기준'] },
  { group: '재해', priority: 3, words: ['중대재해', '산업재해', '사망사고'] },
  { group: '레미콘', priority: 3, words: ['레미콘', '믹서트럭', '콘크리트', '믹서', '사일로'] },
  { group: '석산', priority: 3, words: ['석산', '채석', '골재', '천공', '발파', '파쇄기', '크러셔'] },
  { group: '아스콘', priority: 3, words: ['아스콘', '아스팔트', '가열설비', '건조설비'] },
  { group: '설비', priority: 2, words: ['컨베이어', '로더', '굴착기', '중장비'] },
  { group: '재해유형', priority: 2, words: ['추락', '끼임', '부딪힘', '깔림', '붕괴', '화재', '폭발', '질식'] },
  { group: '교육', priority: 2, words: ['안전보건교육', '특별교육', 'TBM'] },
  { group: '건강', priority: 2, words: ['온열질환', '한랭질환'] },
  { group: '기술', priority: 1, words: ['스마트 안전장비', 'AI 안전관리'] },
];

export function defaultKeywords() {
  return DEFAULT_KEYWORD_GROUPS.flatMap((g) => g.words.map((w) => ({ word: w, group: g.group, priority: g.priority })));
}

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ');
const has = (hay, w) => hay.includes(norm(w));

// 업종 판정: 업종을 특정하는 '강한 단어'와, 건설공사 등에도 흔히 쓰이는 '일반 단어'를 나눈다.
// 일반 단어(콘크리트·골재·발파·아스팔트 등)는 건설공사 맥락(공사장·아파트·시공·타설 등)이 보이면 업종 근거로 쓰지 않는다.
const INDUSTRY_STRONG = {
  레미콘: ['레미콘', '믹서트럭', '배처플랜트', '레디믹스트'],
  석산: ['석산', '채석', '쇄석', '골재 채취', '골재채취', '토석 채취', '토석채취', '골재 생산', '골재 선별'],
  아스콘: ['아스콘', '아스팔트 플랜트', '아스팔트 혼합', '아스팔트혼합'],
};
// 사고 장소 자체가 업종 사업장임을 나타내는 표현: 건설공사 맥락이어도 본문 어디서든 인정
const INDUSTRY_SITE = {
  레미콘: ['레미콘공장', '레미콘 공장', '레미콘 제조', '레미콘제조'],
  석산: ['채석장', '석산'],
  아스콘: ['아스콘공장', '아스콘 공장', '아스콘 제조', '아스콘제조'],
};
const INDUSTRY_WEAK = {
  레미콘: ['콘크리트', 'B/P', '사일로', '시멘트'],
  석산: ['골재', '천공', '발파', '파쇄', '크러셔', '토석'],
  아스콘: ['아스팔트', '가열설비', '건조설비', '건조기', '버너'],
};
export const CONSTRUCTION_CONTEXT = /건설(?!\s*기계)|공사\s*(장|현장|중)|포장\s*공사|건축|아파트|시공|신축|재건축|재개발|빌딩|교량|터널|도로\s*공사|타설|거푸집|비계|철거|리모델링/;
// title을 주면: 건설공사 맥락에서는 강한 단어도 제목에 있을 때만 인정한다
// (예: 아파트 공사장 사고 기사 본문의 '레미콘 차량' 언급만으로 레미콘 업종으로 보지 않음)
export function industriesFromText(text, { weak = true, title } = {}) {
  const all = norm(text);
  const construction = CONSTRUCTION_CONTEXT.test(String(text || ''));
  const t = title === undefined ? null : norm(title);
  const strongOk = (k) => INDUSTRY_STRONG[k].some((w) => (t !== null && construction ? has(t, w) : has(all, w)));
  return Object.keys(INDUSTRY_STRONG).filter((k) => strongOk(k) || INDUSTRY_SITE[k].some((w) => has(all, w))
    || (weak && !construction && INDUSTRY_WEAK[k].some((w) => has(all, w))));
}
const WORKAREA_WORDS = {
  '법령 준수': ['법', '시행령', '시행규칙', '고시', '개정', '공포', '입법예고', '행정예고'],
  위험성평가: ['위험성평가', '정기평가', '수시평가'],
  '인정·재인정심사': ['우수사업장', '인정심사', '재인정'],
  안전보건교육: ['교육', 'TBM'],
  '설비 안전': ['컨베이어', '로더', '굴착기', '중장비', '크레인', '지게차', '방호장치', '설비'],
  작업환경: ['온열', '한랭', '분진', '소음', '밀폐공간', '질식'],
  화학물질: ['화학물질', 'MSDS', '물질안전보건자료'],
  '중대재해 대응': ['중대재해', '사망사고', '사망'],
  '협력업체 관리': ['도급', '협력업체', '하청', '수급인'],
};
// 키워드가 없어도 산업안전보건 관련성이 있는 자료를 놓치지 않기 위한 일반 단어
const SAFETY_WORDS = ['안전', '보건', '재해', '사고', '위험', '예방', '산재', '근로자', '사업장', '감독', '점검', '중대', '질병', '작업'];


// item: { title, body } / settings: { keywords:[{word,priority}], excludeKeywords:[] } / sourceKeywords: []
export function classify(item, settings = {}, sourceKeywords = []) {
  const title = norm(item.title);
  const body = norm(item.body || item.summary || '');
  const all = `${title} ${body}`;
  const kws = [...(settings.keywords?.length ? settings.keywords : defaultKeywords()), ...sourceKeywords.map((w) => ({ word: w, group: '수집처', priority: 2 }))];
  const exclude = (settings.excludeKeywords || []).filter(Boolean);
  const excludedBy = exclude.find((w) => has(title, w));
  const matched = []; let score = 0;
  for (const k of kws) {
    if (!k?.word) continue;
    const inTitle = has(title, k.word); const inBody = !inTitle && has(body, k.word);
    if (inTitle || inBody) {
      matched.push(k.word);
      score += (Number(k.priority) || 1) * (inTitle ? 2 : 1);
    }
  }
  const industries = industriesFromText(`${item.title || ''} ${item.body || item.summary || ''}`, { title: item.title || '' });
  const workAreas = Object.entries(WORKAREA_WORDS).filter(([, ws]) => ws.some((w) => has(title, w))).map(([k]) => k);
  const safetyHits = SAFETY_WORDS.filter((w) => has(all, w)).length;
  let relevance = '미분류';
  if (excludedBy) relevance = '낮음';
  else if (score >= 6 || industries.length) relevance = '높음';
  else if (score > 0 || safetyHits >= 2) relevance = '보통';
  else relevance = '낮음';
  let priority = '참고';
  if (!excludedBy) {
    if (score >= 10 || (industries.length && /(사망|중대재해|개정|시행|공포)/.test(title))) priority = '중요';
    else if (score >= 3) priority = '일반';
  }
  if (!excludedBy && /(사망|중대재해)/.test(title) && industries.length) priority = '긴급';
  return {
    matchedKeywords: [...new Set(matched)].slice(0, 20),
    score, industries: industries.length ? industries : (relevance === '높음' || relevance === '보통' ? ['공통'] : []),
    workAreas, relevance, priority, important: !excludedBy && (priority === '긴급' || priority === '중요'),
    excludedBy: excludedBy || null,
  };
}

// 정보 유형 추정 (수집처 기본 유형이 있으면 우선)
export function guessCategory(item, fallback) {
  const t = `${item.title || ''}`;
  if (/입법예고|행정예고/.test(t)) return '입법·행정예고';
  if (/(법률|시행령|시행규칙).*(개정|제정|공포|폐지)|(개정|제정|공포)\s*(법률|시행령|시행규칙)/.test(t)) return '법령 변경';
  if (/고시|훈령|예규|지침|KOSHA\s*GUIDE/i.test(t)) return '고시·지침';
  if (/(사망|중대재해|재해사례|사고)/.test(t)) return '재해사례';
  if (/위험성평가/.test(t)) return '위험성평가';
  if (/감독|정책|계획|추진|대책/.test(t)) return '정책·감독 동향';
  return fallback || '기관 공지';
}
