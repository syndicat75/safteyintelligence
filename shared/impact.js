// 당사 맞춤형 영향 분석 — 규칙 기반 1차 판단(서버·화면 공용, 외부 AI·추가 DB 읽기 없음)
// AI는 이 결과로 관련성이 확인된 자료만, 개인정보를 뺀 요약 기준정보와 함께 분석한다.
import { findMasters, textOf, holdState, processState, groupSites, baseSignature, hash, norm } from './match.js';

export const IMPACT_TARGETS = ['info', 'law_change', 'incident'];
export const MAIN_INDUSTRIES = ['레미콘', '석산', '아스콘'];
const ACTIVE = (s) => s.data.opStatus !== '비활성(폐쇄·매각 등)';

// 자료 본문·주요 날짜의 해시 — 원문이 바뀌었을 때만 재분석
export function sourceHashOf(rec) {
  const d = rec.data || {};
  return hash([textOf(rec), d.effectiveAt, d.promulgatedAt, d.lawStatus, d.occurredAt, d.causeStatus].join('|'));
}

// 법정관리 항목·사내 문서 종류와 연결되는 표현(규칙 기반 후보)
const LEGAL_HINTS = {
  위험성평가: ['위험성평가'], '정기 안전보건교육': ['안전보건교육', '정기교육', '관리감독자 교육'], '특별안전보건교육': ['특별교육', '특별안전보건교육'],
  안전검사: ['안전검사'], 작업환경측정: ['작업환경측정'], 특수건강진단: ['특수건강진단'], '근골격계 유해요인조사': ['근골격계'],
  '밀폐공간 작업 프로그램': ['밀폐공간'], '공정안전관리(PSM)': ['공정안전관리', 'psm'], '유해·위험방지계획서': ['유해위험방지계획서', '유해·위험방지계획서'],
  '도급사업 안전보건관리': ['도급', '수급인', '하청', '협력업체'], '물질안전보건자료(MSDS)': ['물질안전보건자료', 'msds'],
  안전관리자: ['안전관리자'], 보건관리자: ['보건관리자'], 산업안전보건위원회: ['산업안전보건위원회'], 안전보건관리규정: ['안전보건관리규정'], 안전보건관리책임자: ['안전보건관리책임자'],
};
export const DOC_HINTS = {
  안전보건관리규정: ['안전보건관리규정'], '위험성평가 실시규정': ['위험성평가'], '정기위험성평가 양식': ['정기위험성평가', '위험성평가 결과'], '수시위험성평가 양식': ['수시위험성평가', '수시 위험성평가', '비정형'],
  '근로자 참여기록': ['근로자 참여', '근로자에게 알', '공유'], 작업계획서: ['작업계획서'], 작업절차서: ['작업절차', '정비', '청소', 'loto', '잠금', '전원 차단'],
  안전보건교육자료: ['교육'], '도급사업 안전보건관리 절차': ['도급', '수급인', '하청'], '협력업체 관리기준': ['협력업체', '수급인'], 안전점검표: ['점검', '방호장치', '비상정지'],
  '법정 선임 및 조직': ['안전관리자', '보건관리자', '관리감독자', '선임'], '법정검사 및 측정': ['안전검사', '작업환경측정', '건강진단'], '안전보건 예산': ['예산'],
  '보호구 지급기준': ['보호구'], 비상조치계획: ['비상조치', '대피', '화재', '폭발'], '위험성평가 인정·재인정 준비사항': ['인정', '재인정', '우수사업장'],
};

// 규칙 기반 영향 판단. ctx: { sites, masters(process·equipment·hazard 레코드), regdocs }
export function computeImpact(target, ctx) {
  const d = target.data || {};
  const text = textOf(target);
  const t = norm(text);
  const masters = ctx.masters || [];
  const hits = findMasters(text, masters);
  const by = (type) => hits.filter((h) => h.type === type);
  const mEq = by('equipment'); const mPr = by('process'); const mHz = by('hazard');
  const masterOf = (h) => masters.find((m) => m.id === h.id);
  const tInds = (d.industries || []).filter((x) => x !== '공통');
  const sites = (ctx.sites || []).filter(ACTIVE);
  const siteInds = [...new Set(sites.map((s) => s.data.industry).filter(Boolean))];
  // 업종별 표: 업종별로 해당 업종 목록에 있는 설비·공정만 보여 같은 문장이 반복되지 않게 한다
  const industryRows = [...MAIN_INDUSTRIES, '공통'].map((ind) => {
    const inInd = (h) => { const m = masterOf(h); const li = m?.data?.industries || []; return ind === '공통' ? !li.length : li.includes(ind); };
    const eq = mEq.filter(inInd).map((h) => h.name);
    const pr = mPr.filter(inInd).map((h) => h.name);
    const hz = ind === '공통' ? mHz.map((h) => h.name) : [];
    const sCount = ind === '공통' ? sites.length : sites.filter((s) => s.data.industry === ind).length;
    const mentioned = ind === '공통' ? (d.industries || []).includes('공통') : tInds.includes(ind);
    let relevance = '낮음';
    if (eq.length || pr.length) relevance = mentioned ? '매우 높음' : '높음';
    else if (mentioned) relevance = '보통';
    else if (ind === '공통' && hz.length) relevance = '보통';
    if (!sCount && ind !== '공통') relevance = relevance === '낮음' ? '관련 없음' : relevance;
    return { industry: ind, mentioned, equipment: eq, process: pr, hazard: hz, siteCount: sCount, relevance };
  });
  // 사업장 그룹(업종 + 관련 설비 보유 상태 + 관련 공정 수행 상태가 같은 사업장끼리)
  const eqNames = mEq.map((h) => h.name); const prNames = mPr.map((h) => h.name);
  const groups = groupSites(sites, eqNames, prNames).map((g, i) => {
    const s0 = g.sites[0];
    const equipment = eqNames.map((n) => ({ name: n, state: holdState(s0, n) }));
    const process = prNames.map((n) => ({ name: n, state: processState(s0, n) }));
    const indMatch = !tInds.length || tInds.includes(g.industry);
    let applicability;
    if (equipment.some((x) => x.state === '보유') || process.some((x) => x.state === '수행')) applicability = '적용 가능성 높음';
    else if (equipment.some((x) => x.state === '보유 여부 확인 필요') || process.length) applicability = '확인 필요';
    else if (equipment.length && equipment.every((x) => x.state === '미보유(확인됨)')) applicability = '적용 가능성 낮음';
    else applicability = indMatch && tInds.length ? '일부 적용 가능' : '확인 필요';
    return { key: `G${i + 1}`, industry: g.industry, siteIds: g.sites.map((s) => s.id), siteNames: g.sites.map((s) => s.data.name), equipment, process, applicability };
  });
  // 관련 법정관리 항목·사내 문서 후보
  const legalItems = Object.entries(LEGAL_HINTS).filter(([, ks]) => ks.some((k) => t.includes(norm(k)))).map(([k]) => k);
  const articles = String(d.articles || '').match(/제\s*\d+\s*조(\s*의\s*\d+)?/g) || [];
  const lawName = norm(ctx.lawName || '');
  const regdocs = (ctx.regdocs || []).filter((r) => r.data.status !== '폐지').map((r) => {
    const refs = (r.data.articleRefs || []).map(norm);
    // 조문 일치: 법령명이 있으면 '법령명+조문'이 모두 들어 있어야 함(다른 법령의 같은 조문 번호 오인 방지)
    const artHit = refs.filter((x) => articles.some((a) => x.includes(norm(a)) && (!lawName || x.includes(lawName))));
    const kindHit = (DOC_HINTS[r.data.docKind] || []).some((k) => t.includes(norm(k)));
    if (!artHit.length && !kindHit) return null;
    return { id: r.id, title: r.data.title, docNo: r.data.docNo, docKind: r.data.docKind, reason: artHit.length ? `관련 조문 일치(${artHit.length})` : '문서 종류와 관련된 표현 포함', status: artHit.length ? '일부 변경 검토' : '추가 확인 필요' };
  }).filter(Boolean);
  const docKinds = Object.entries(DOC_HINTS).filter(([, ks]) => ks.some((k) => t.includes(norm(k)))).map(([k]) => k);
  const docRows = docKinds.map((k) => {
    const docs = regdocs.filter((r) => r.docKind === k);
    return { kind: k, status: docs.length ? docs[0].status : '관련 문서 미등록', docs };
  });
  // 전체 관련성(규칙 추정)
  let relevance;
  if (!sites.length) relevance = '판단 불가';
  else if (groups.some((g) => g.applicability === '적용 가능성 높음')) relevance = '높음';
  else if (mEq.length || mPr.length || (tInds.length && tInds.some((i) => siteInds.includes(i)))) relevance = '보통';
  else if (mHz.length || legalItems.length) relevance = '낮음';
  else relevance = tInds.length && !tInds.some((i) => siteInds.includes(i)) ? '관련 없음' : '낮음';
  const gaps = [];
  if (!sites.length) gaps.push('사업장 미등록');
  else {
    if (sites.some((s) => !s.data.industry)) gaps.push('업종 미등록 사업장 있음');
    if ((mEq.length) && groups.some((g) => g.equipment.some((x) => x.state === '보유 여부 확인 필요'))) gaps.push('관련 설비 보유 여부 미등록 사업장 있음');
  }
  if (!masters.length) gaps.push('공정·설비·위험요인 기준정보 미등록');
  return {
    relevance, matched: { equipment: mEq, process: mPr, hazard: mHz }, industryRows, groups, legalItems, regdocs, docRows, gaps,
    sourceHash: sourceHashOf(target), baseVersion: baseSignature(sites, masters),
    // AI 분석 필요 여부: 사업장이 있고 관련성 '보통' 이상
    needsAi: sites.length > 0 && ['높음', '보통'].includes(relevance),
  };
}
