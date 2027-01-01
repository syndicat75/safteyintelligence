// 4.5-J 통합 검색 보조(규칙 기반, AI·외부 호출 없음): 유사어 확장, 오타 추천, 자동완성.
// 유사어는 안전보건 업무에서 같은 뜻으로 쓰이는 표현만 묶는다(법령 이름 약칭 포함).
export const SYNONYMS = [
  ['산업안전보건법', '산안법'], ['중대재해처벌법', '중처법', '중대재해 처벌'], ['물질안전보건자료', 'msds'], ['위험성평가', '위험성 평가'],
  ['끼임', '협착'], ['추락', '떨어짐'], ['낙하', '맞음', '비래'], ['부딪힘', '충돌'], ['넘어짐', '전도'], ['깔림', '뒤집힘'],
  ['지게차', '포크리프트'], ['크러셔', '파쇄기'], ['믹서트럭', '레미콘 트럭', '콘크리트 믹서'], ['배처플랜트', '배칭플랜트', 'b/p'],
  ['tbm', '작업 전 안전점검', '툴박스 미팅'], ['ppe', '보호구'], ['loto', '잠금장치', '잠금·표지'], ['고용노동부', '노동부'], ['안전보건공단', 'kosha'],
];
const IDX = new Map(); for (const g of SYNONYMS) for (const w of g) IDX.set(w.toLowerCase(), g.map((x) => x.toLowerCase()));
export const expandTerm = (t) => IDX.get(String(t).toLowerCase()) || [String(t).toLowerCase()];
// 모든 검색어가(유사어 중 하나라도) 들어 있으면 일치
export function matchExpanded(text, q) {
  const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const tx = String(text || '').toLowerCase();
  return terms.every((t) => expandTerm(t).some((w) => tx.includes(w)));
}
// 편집 거리(음절 단위)
export function dist(a, b) {
  const m = a.length; const n = b.length; if (Math.abs(m - n) > 2) return 9;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
// 검색 대상 제목·태그에서 단어 사전을 만든다(2글자 이상, 빈도순)
export function vocabOf(texts, max = 5000) {
  const c = new Map();
  for (const t of texts) for (const w of String(t || '').toLowerCase().split(/[\s,·()[\]「」『』"'.:/\-]+/)) if (w.length >= 2 && w.length <= 20) c.set(w, (c.get(w) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}
// 결과가 없거나 적을 때: 사전에 없는 검색어마다 거리 1(3글자 이상은 2까지) 후보 중 가장 흔한 단어
export function didYouMean(q, vocab) {
  const set = new Set(vocab); let changed = false;
  const out = String(q || '').toLowerCase().split(/\s+/).filter(Boolean).map((t) => {
    if (set.has(t) || IDX.has(t) || t.length < 2) return t;
    const lim = t.length >= 4 ? 2 : 1;
    const hit = vocab.find((w) => w !== t && dist(t, w) <= lim && w[0] === t[0]);
    if (hit) { changed = true; return hit; }
    return t;
  });
  return changed ? out.join(' ') : '';
}
// 자동완성: 마지막 단어로 시작하는 사전 단어 + 유사어
export function suggest(q, vocab, n = 8) {
  const parts = String(q || '').toLowerCase().split(/\s+/); const last = parts.pop() || '';
  if (last.length < 1) return [];
  const head = parts.length ? parts.join(' ') + ' ' : '';
  const syn = [...IDX.keys()].filter((w) => w.startsWith(last));
  return [...new Set([...vocab.filter((w) => w.startsWith(last) && w !== last), ...syn])].slice(0, n).map((w) => head + w);
}
