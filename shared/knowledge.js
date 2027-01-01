// 5-D 통합 지식 연결: 한 자료와 관련 있을 가능성이 있는 다른 자료를 규칙으로 찾아 '이유'와 함께 묶는다.
// AI 호출 없음. 이미 연결된 자료와 관리자가 '연결 제안 숨김'한 자료는 빼고, 자동으로 연결(link)하지 않는다.
const STOP = new Set(['관련', '안전', '안전보건', '사항', '내용', '자료', '대한', '관한', '및', '등', '대해', '위한', '따른', '경우', '업무', '개정', '안내', '공지', '[가상]', '[DEMO]']);
const tokens = (s) => [...new Set(String(s || '').replace(/[^\w가-힣\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w)))];
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const lawsOf = (d) => [d.lawName, d.relatedLaw, d.laws, ...(arr(d.relatedLaws))].filter(Boolean).flatMap((x) => String(x).split(/[,·\n]/)).map((x) => x.trim()).filter((x) => x.length >= 3);
const titleOf = (r) => r.data?.title || r.data?.name || r.code || '';

export const BUNDLE_GROUPS = [
  ['law', '법령·법령 변경', ['law', 'law_change']], ['incident', '재해사례', ['incident']], ['info', '안전보건 정보', ['info', 'inbox']],
  ['task', '업무·후속조치', ['task']], ['ra', '위험성평가·심사', ['ra', 'cert', 'certdoc', 'checklist']], ['edu', '교육·홍보', ['content', 'ppt', 'creative']],
  ['doc', '사내 문서', ['regdoc', 'docimpact', 'docdraft']], ['base', '기준정보', ['site', 'process', 'equipment', 'hazard', 'chemical', 'contractor']],
];
const GROUP_OF = Object.fromEntries(BUNDLE_GROUPS.flatMap(([k, , ts]) => ts.map((t) => [t, k])));

// rec: 기준 자료, all: 후보 자료 배열(권한 범위 안), linkedIds: 이미 연결된 id 집합
export function relatedBundle(rec, all, linkedIds = new Set(), { perGroup = 5 } = {}) {
  if (!rec?.data) return { groups: [], total: 0 };
  const d = rec.data; const hidden = new Set(arr(d.relatedHidden).map(Number));
  const myTok = new Set(tokens(titleOf(rec))); const myLaws = lawsOf(d);
  const myInd = new Set(arr(d.industries)); const mySite = d.site || null;
  const myTax = new Set([...arr(d.taxonomy), ...arr(d.hazards), ...arr(d.equipment)].map(String));
  const scored = [];
  for (const r of all) {
    if (!r?.data || r.id === rec.id || r.deletedAt || r.demo || hidden.has(r.id) || linkedIds.has(r.id) || !GROUP_OF[r.type]) continue;
    const x = r.data; const reasons = []; let score = 0;
    const tl = `${titleOf(r)} ${x.summary || ''}`;
    const law = myLaws.find((l) => tl.includes(l) || lawsOf(x).some((m) => m === l));
    if (law) { score += 3; reasons.push(`같은 법령: ${law}`); }
    const common = tokens(titleOf(r)).filter((w) => myTok.has(w));
    if (common.length >= 2) { score += common.length; reasons.push(`제목 공통어: ${common.slice(0, 3).join(', ')}`); }
    const tax = [...arr(x.taxonomy), ...arr(x.hazards), ...arr(x.equipment)].map(String).filter((t) => myTax.has(t));
    if (tax.length) { score += 2; reasons.push(`같은 공정·설비·위험요인: ${tax.slice(0, 2).join(', ')}`); }
    if (mySite && x.site && Number(x.site) === Number(mySite)) { score += 1; reasons.push('같은 사업장'); }
    // 업종만 같은 것은 너무 넓어 단독 근거로 쓰지 않음(다른 이유가 있을 때만 덧붙임)
    if (score > 0 && arr(x.industries).some((i) => myInd.has(i))) reasons.push('같은 업종');
    if (score >= 2) scored.push({ rec: r, score, reasons });
  }
  scored.sort((a, b) => b.score - a.score || String(b.rec.updatedAt || '').localeCompare(String(a.rec.updatedAt || '')));
  const groups = BUNDLE_GROUPS.map(([k, label]) => ({ key: k, label, items: scored.filter((s) => GROUP_OF[s.rec.type] === k).slice(0, perGroup) })).filter((g) => g.items.length);
  return { groups, total: groups.reduce((n, g) => n + g.items.length, 0), hiddenCount: hidden.size };
}
