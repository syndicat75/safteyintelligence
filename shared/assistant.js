import {refine,relation,fieldDates} from './question36.js';
// 3-7 안전보건 AI 업무비서 — 검색 대상 분류, 질문 해석, 키워드·메타데이터 검색, 규칙 기반 7단 답변
// 서버(권한 필터 후 검색·답변)와 화면(표시)이 함께 사용한다. AI 호출·저장은 server/assistant.js.
// 원칙: 등록 자료에 있는 내용만 답한다. 자료가 없거나 최신성을 확인할 수 없으면 그렇다고 쓴다.
import { ENTITIES, titleOf, kstToday, kstDateOf } from './schema.js';
import { recordEvidence, applyEvidence, lawInfo, LAW_INFO_KEYS, evLabel } from './evidence.js';

export const ANSWER_PARTS = [
  ['core', '1. 핵심 답변'], ['detail', '2. 상세 설명'], ['laws', '3. 관련 법령 및 조문'], ['company', '4. 당사 적용 검토'],
  ['followups', '5. 권장 후속조치'], ['references', '6. 참고자료 및 출처'], ['needsCheck', '7. 추가 확인 필요사항'],
];
export const LEGAL_KEYS = [
  ['basisDate', '기준일'], ['current', '현행 여부'], ['upcoming', '시행 예정 여부'], ['obligation', '법적 의무'],
  ['interp', '공식 해석'], ['recommend', '일반적 권장사항'], ['aiOpinion', 'AI의 분석 의견'],
];
export const ORIGIN_LABEL = { rule: '등록 자료 검색·정리(규칙 기반)', ai: 'AI 초안(검토 전)' };

// ───────── 검색 대상 14종 ─────────
export const SOURCES = [
  { key: 'law_current', label: '현행 법령' },
  { key: 'law_upcoming', label: '시행 예정 법령' },
  { key: 'law_past', label: '과거 법령(연혁·폐지)' },
  { key: 'notice', label: '고시 및 지침(정책·공지 포함)' },
  { key: 'interp', label: '공식 질의회시·행정해석' },
  { key: 'cases', label: '판례 및 행정처분' },
  { key: 'incident', label: '산업재해 사례' },
  { key: 'guide', label: '안전보건 기술지침' },
  { key: 'base', label: '당사 기준정보' },
  { key: 'regdoc', label: '사내 규정 및 문서' },
  { key: 'ra', label: '위험성평가·인정심사 자료' },
  { key: 'siteresult', label: '사업장별 업무·조치결과' },
  { key: 'reports', label: '과거 업무보고서' },
  { key: 'edu', label: '기존 교육·홍보자료' },
];
export const SOURCE = Object.fromEntries(SOURCES.map((s) => [s.key, s]));
// AI 전송 구분: 공개 자료(외부 공개 정보)는 기본 전송 가능, 내부 자료는 관리자 허용 시에만
export const PUBLIC_SOURCES = new Set(['law_current', 'law_upcoming', 'law_past', 'notice', 'interp', 'cases', 'incident', 'guide']);
const BASE_TYPES = new Set(['site', 'process', 'equipment', 'hazard', 'chemical', 'company', 'contractor', 'dept', 'industry']);
const RA_TYPES = new Set(['ra', 'cert', 'criteria', 'mock', 'certdoc', 'checklist']);
const EDU_TYPES = new Set(['ppt', 'creative', 'content', 'doc']);
export const SEARCH_TYPES = new Set(['law', 'law_change', 'info', 'incident', ...BASE_TYPES, 'regdoc', 'docimpact', 'docdraft', ...RA_TYPES, 'task', 'execreport', ...EDU_TYPES]);

const RE_INTERP = /질의\s*회시|행정\s*해석|유권\s*해석|회시/;
const RE_CASES = /판례|판결|대법원|고등법원|지방법원|선고|행정\s*처분|과태료|벌금|징역|기소|처분/;
const RE_GUIDE = /KOSHA\s*GUIDE|기술\s*지침|기술지원규정/i;
export const effDates = (r) => [...new Set([...(r.data?.effectiveDates || []), r.data?.effectiveAt].filter(Boolean))].sort();

export function sourcesOf(rec, today = kstToday()) {
  const d = rec.data || {}; const t = rec.type; const out = new Set();
  const text = `${titleOf(rec)} ${d.kind || ''} ${(d.infoTypes || []).join(' ')}`;
  const lawPhase = () => {
    if (['연혁(이전 버전)', '폐지'].includes(d.lawStatus)) return 'law_past';
    const ds = effDates(rec);
    if (ds.some((x) => x > today) || ['입법예고', '행정예고', '공포(시행 예정)', '일부 시행(시행 예정 조문 있음)'].includes(d.lawStatus)) return 'law_upcoming';
    return 'law_current';
  };
  if (t === 'law' || t === 'law_change') {
    out.add(lawPhase());
    if (d.lawStatus === '일부 시행(시행 예정 조문 있음)') out.add('law_current');
    if (['고시', '훈령·예규', '지침'].includes(d.kind) || d.changeType === '고시·지침 개정') out.add('notice');
    if (d.kind === 'KOSHA GUIDE' || RE_GUIDE.test(text)) out.add('guide');
    if (d.kind === '행정해석' || RE_INTERP.test(text)) out.add('interp');
  } else if (t === 'info') {
    const it = d.infoTypes || [];
    if (it.includes('법령 제·개정')) out.add(lawPhase());
    if (it.includes('고시·지침·행정해석')) out.add('notice');
    if (RE_INTERP.test(text)) out.add('interp');
    if (RE_CASES.test(titleOf(rec))) out.add('cases');
    if (it.includes('안전보건 기술지침') || RE_GUIDE.test(text)) out.add('guide');
    if (it.includes('중대재해 및 산업재해 사례')) out.add('incident');
    if (it.includes('위험성평가')) out.add('ra');
    if (!out.size) out.add('notice');
  } else if (t === 'incident') {
    out.add('incident'); if (RE_CASES.test(titleOf(rec))) out.add('cases');
  } else if (BASE_TYPES.has(t)) out.add('base');
  else if (['regdoc', 'docimpact', 'docdraft'].includes(t)) out.add('regdoc');
  else if (RA_TYPES.has(t)) out.add('ra');
  else if (t === 'task') out.add('siteresult');
  else if (t === 'execreport' || t === 'report') out.add('reports');
  else if (EDU_TYPES.has(t)) {
    out.add('edu');
    if (t === 'doc') {
      const c = d.category || '';
      if (c === '법령 및 고시 원문') out.add('notice');
      if (c === '산업재해 사례집') out.add('incident');
      if (c === '안전보건 기술지침') out.add('guide');
      if (/위험성평가|인정/.test(c)) out.add('ra');
    }
  }
  return [...out];
}

// ───────── 질문 해석(메타데이터 추출) ─────────
const PARTICLES = ['에서는', '으로는', '에서의', '에서', '으로', '에게', '까지', '부터', '이나', '하고', '관련', '과의', '와의', '과', '와', '은', '는', '이', '가', '을', '를', '에', '의', '로', '도', '만', '별'];
const STOP = new Set([
  '정리해줘', '정리', '알려줘', '알려', '찾아줘', '찾아', '만들어줘', '만들어', '추천해줘', '추천', '분석해줘', '분석', '무엇인가', '무엇', '무엇이', '어떤', '최근', '다음', '이번', '지난달', '지난', '전월', '내', '이내', '우리', '회사', '당사', '비교하여', '비교해', '비교',
  '사항', '변경사항', '변경', '개정', '내용', '현황', '목록', '자료', '법령', '법', '고시', '지침', '사례', '사고사례', '사고', '재해', '사례를', '교육자료', '교육', '업무', '문서', '사내', '수정해야', '수정', '하는', '되는', '시행되는', '시행', '예정', '미치는', '영향', '영향을',
  // 3.5-K: 질문 서술어·범용어(검색어로 쓰면 자료가 걸러지지 않거나 모두 빠짐)
  '오늘', '내가', '제가', '확인해야', '확인', '주요', '안전보건', '정보', '안전정보', '전파', '아직', '검토', '검토하지', '중요', '중요정보', '현재', '예정인', '필요한', '초과한', '초과', '조치기한', '기한', '만한', '업종', '재해사례', '사고사례', '조치해야', '사항은', '반영', '달에', '이번달',
  '위험요인', '공장', '관련', '관련된', '따라', '따른', '따라서', '수정해야하는', '해줘', '주세요', '대해', '대한', '관하여', '좀', '모든', '전체', '있는', '없는', '필요', '부족사항', '준비', '완료되지', '않은', '미완료', '사업장', '사업장별', '주제', '정기안전보건교육', '정기', '이행률', '개선조치', '개월', '일간', '주간', '달', '월',
]);
const SYN = { 크러셔: ['파쇄기'], 파쇄기: ['크러셔'], 산안법: ['산업안전보건법'], 믹서트럭: ['레미콘 트럭', '트럭믹서'], 트럭믹서: ['믹서트럭'], 컨베이어: ['벨트컨베이어'], 화재예방: ['화재'], 끼임사고: ['끼임'], 정비작업: ['정비'], 승하차: ['승강', '하차'] };
const IND = ['레미콘', '석산', '아스콘'];
const pad = (n) => String(n).padStart(2, '0');
const D = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
export const addDaysS = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const addMonths = (s, n) => { const d = D(s); d.setUTCMonth(d.getUTCMonth() + n); return iso(d); };
const monthStart = (s) => `${s.slice(0, 7)}-01`;
const monthEnd = (s) => addDaysS(addMonths(monthStart(s), 1), -1);

const KEEP_END = /(평가|국가|단가|증가|추가|참가|휴가|대가|결과|효과|사과|조치|관리|처리|기기|장비|도로|경로|통로|이이)$/;
function stripParticle(w) {
  if (KEEP_END.test(w)) return w;
  for (const p of PARTICLES) if (w.endsWith(p) && w.length - p.length >= 2) return w.slice(0, -p.length);
  return w;
}

export function parseQuestion(q, today = kstToday()) {
  const text = String(q || '').slice(0, 500);
  const out = { text, terms: [], industries: [], range: null, rangeLabel: '', future: false, sources: new Set(), intents: new Set(), openOnly: false, overdueOnly: false, unreviewedOnly: false, importantFirst: false, applicableOnly: false };
  let m;
  if ((m = text.match(/최근\s*(\d{1,3})\s*(일|주|개월|달|년)/))) {
    const n = Number(m[1]); const from = m[2] === '일' ? addDaysS(today, -n + 1) : m[2] === '주' ? addDaysS(today, -7 * n + 1) : m[2] === '년' ? addMonths(today, -12 * n) : addMonths(today, -n);
    out.range = { from, to: today }; out.rangeLabel = `최근 ${n}${m[2]}`;
  } else if ((m = text.match(/(다음|향후|앞으로)\s*(\d{1,2})\s*(개월|달|주|일)/))) {
    const n = Number(m[2]); const to = m[3] === '일' ? addDaysS(today, n) : m[3] === '주' ? addDaysS(today, 7 * n) : addMonths(today, n);
    out.range = { from: today, to }; out.future = true; out.rangeLabel = `${m[1]} ${n}${m[3]}`;
  } else if (/다음\s*달(?!\s*(?:추진\s*)?계획)/.test(text)) { const s = addMonths(monthStart(today), 1); out.range = { from: s, to: monthEnd(s) }; out.future = true; out.rangeLabel = '다음 달'; } // 5.5-D '다음 달 추진계획'은 보고서 항목 이름(기간 아님)
  else if (/이번\s*달|이달|금월/.test(text)) { out.range = { from: monthStart(today), to: today }; out.rangeLabel = '이번 달'; }
  else if (/지난\s*달|전월/.test(text)) { const s = addMonths(monthStart(today), -1); out.range = { from: s, to: monthEnd(s) }; out.rangeLabel = '지난달'; }
  else if (/올해|금년/.test(text)) { out.range = { from: `${today.slice(0, 4)}-01-01`, to: today }; out.rangeLabel = '올해'; }
  for (const i of IND) if (text.includes(i)) out.industries.push(i);
  const S = (...k) => k.forEach((x) => out.sources.add(x));
  const has = (re) => re.test(text);
  if (has(/시행\s*(되는|될|예정)|시행일이?\s*다가/)) { out.intents.add('law_upcoming'); S('law_upcoming'); out.future = true; if (!out.range) { out.range = { from: today, to: addMonths(today, 3) }; out.rangeLabel = '오늘부터 3개월(기본)'; } }
  if (has(/법령|법률|시행령|시행규칙|개정|산업안전보건법|산안법|중대재해처벌법/) && !out.intents.has('law_upcoming')) { out.intents.add('law'); S('law_current', 'law_upcoming'); }
  if (has(/과거\s*법령|연혁|폐지|이전\s*버전|구\s*버전|개정\s*전/)) S('law_past'); // 5.5-D 이전 버전 질문에 현행만 답하던 문제
  if (has(/고시|지침|훈령|예규|공문|정책/)) S('notice');
  if (has(/질의\s*회시|행정\s*해석|유권\s*해석/)) S('interp');
  if (has(/판례|판결|행정\s*처분|과태료|처벌\s*사례/)) S('cases');
  if (has(/사고|재해|사례/)) { out.intents.add('incident'); S('incident'); }
  if (has(/기술\s*지침|KOSHA|가이드/i)) S('guide');
  if (has(/위험\s*요인|유해\s*위험|위험\s*작업/)) { out.intents.add('hazard'); S('base', 'ra', 'incident', 'guide'); }
  if (has(/위험성\s*평가/)) S('ra');
  if (has(/체크\s*리스트|점검표/)) S('ra'); // 5.5-D 체크리스트는 위험성평가·인정심사 자료(ra)에 속함
  if (has(/인정|재인정|심사|모의\s*심사/)) { out.intents.add('cert'); S('ra'); }
  if (has(/사내\s*문서|사내\s*규정|규정|절차서|관리문서/)) { out.intents.add('regdoc'); S('regdoc'); }
  if (has(/업무|후속\s*조치|조치\s*결과|이행/)) S('siteresult');
  if (has(/완료되지|미완료|미결|밀린|지연|기한\S{0,2}\s*(초과|경과|지난|넘)/)) { out.openOnly = true; out.intents.add('open_tasks'); S('siteresult'); }
  if (has(/기한\S{0,2}\s*(초과|경과|지난|넘)|지연/)) out.overdueOnly = true;
  if (has(/조치\s*해야|해야\s*할\s*(일|사항|조치)/)) {
    out.openOnly = true; out.intents.add('open_tasks'); S('siteresult', 'law_upcoming');
    if (out.rangeLabel === '이번 달') { out.range = { from: monthStart(today), to: monthEnd(today) }; out.rangeLabel = '이번 달(말일까지)'; }
  }
  if (has(/검토\s*하지\s*않|미검토|검토\s*전|확인\s*하지\s*않/)) { out.unreviewedOnly = true; out.intents.add('unreviewed'); S('law_current', 'law_upcoming', 'notice', 'interp', 'incident', 'guide', 'cases'); }
  if (has(/전파|공유할|알려야/)) { out.intents.add('share'); S('incident', 'notice', 'guide', 'law_current', 'law_upcoming'); }
  if (has(/변경|바뀐/) && has(/위험성\s*평가/)) S('notice', 'law_current', 'law_upcoming');
  if (has(/중요|긴급/)) out.importantFirst = true;
  if (/오늘/.test(text) && !out.range) { out.range = { from: addDaysS(today, -6), to: today }; out.rangeLabel = '오늘 기준 최근 7일'; out.intents.add('today'); }
  if (has(/보고서|업무\s*보고/)) S('reports');
  if (has(/교육\s*자료|교안|PPT|포스터|웹툰|카드뉴스|TBM/i)) S('edu');
  if (has(/(교육\s*자료|교안|PPT).*(만들|제작)|(만들|제작).*(교육\s*자료|교안|PPT)/i)) { out.intents.add('make_edu'); S('incident', 'guide'); }
  if (has(/교육\s*주제|주제를?\s*추천|추천.*주제/)) { out.intents.add('edu_topic'); S('edu', 'law_upcoming', 'incident'); }
  if (has(/이행률|완료율/) && has(/비교|지난달|전월|대비|분석/)) { out.intents.add('rate_compare'); S('siteresult'); }
  if (has(/영향|우리\s*회사|당사|적용\s*대상/)) { out.applicableOnly = true; out.intents.add('impact'); }
  if (has(/설비|기계|공정/) || (has(/공장/) && out.sources.size)) S('base'); // 5.5-D '공장'만으로 기준정보로 좁히지 않음
  if (!out.range && /최근/.test(text)) { out.range = { from: addDaysS(today, -89), to: today }; out.rangeLabel = '최근(기본 90일)'; }
  // 검색어(조사·불용어 제거)
  const words = text.replace(/최근\s*\d+\s*(일간?|주|개월|달|년)|(다음|향후|앞으로)\s*\d+\s*(개월|달|주|일)/g, ' ').split(/[^0-9A-Za-z가-힣·]+/).filter(Boolean);
  const terms = [];
  for (const w0 of words) {
    let w = stripParticle(w0); w = stripParticle(w);
    if (w.length < 2 || STOP.has(w) || STOP.has(w0) || /^\d+$/.test(w) || IND.includes(w)) continue;
    if (/(해줘|해주세요|알려|정리|찾아|만들|추천|분석|무엇|인가|인지)$/.test(w)) continue;
    if (w.length >= 3 && /(해야|하지|할|될|된)$/.test(w)) continue; // 서술어(전파할·변경된·반영할 등)
    if (!terms.includes(w)) terms.push(w);
  }
  out.terms = terms.slice(0, 10);
  refine(out,today);
  return out;
}
export const parsedForClient = (p) => ({ ...p, sources: [...p.sources], intents: [...p.intents] });

// ───────── 검색 텍스트·점수 ─────────
const SKIP_FIELDS = new Set(['favorite', 'currentFileId', 'versions', 'rows', 'table', 'slides', 'sourceIds', 'blocks', 'logoFileId', 'characterFileId']);
export function recordText(rec) {
  const ent = ENTITIES[rec.type]; const d = rec.data || {};
  if (!ent) return { title: titleOf(rec), tags: '', body: String(d.body || d.summary || '') };
  const tags = []; const body = [];
  for (const f of ent.fields) {
    if (f.private || f.hidden || SKIP_FIELDS.has(f.key) || f.key === ent.titleKey) continue;
    const v = d[f.key]; if (v === undefined || v === null || v === '') continue;
    // 선택값(상태·구분 등)은 검색어 일치용 태그로만, 발췌 본문에는 서술형 내용만
    if (['tags', 'multi', 'select'].includes(f.type)) tags.push(...(Array.isArray(v) ? v : [v]).map(String));
    else if (['text', 'textarea', 'taxonomy'].includes(f.type)) body.push(`${f.label}: ${Array.isArray(v) ? v.join(', ') : String(v)}`);
  }
  for (const k of ['keywords', 'name', 'description']) if (d[k] && !ent.fields.some((f) => f.key === k)) body.push(String(Array.isArray(d[k]) ? d[k].join(' ') : d[k]));
  return { title: titleOf(rec), tags: tags.join(' '), body: body.join('\n') };
}
const bigrams = (s) => { const a = []; for (let i = 0; i < s.length - 1; i++) a.push(s.slice(i, i + 2)); return a; };
const norm = (s) => String(s || '').toLowerCase();
function termScore(term, tx) {
  const t = norm(term); const T = norm(tx.title); const G = norm(tx.tags); const B = norm(tx.body);
  const alts = [t, ...(SYN[term] || []).map(norm)];
  for (const a of alts) {
    if (T.includes(a)) return { s: 5, at: 'title', term: a };
    if (G.includes(a)) return { s: 3, at: 'tags', term: a };
    if (B.includes(a)) return { s: 1.5, at: 'body', term: a };
  }
  if (t.length >= 4) { // 복합어 일부 일치(예: 화재예방 → 화재 … 예방)
    const bg = bigrams(t); const all = `${T} ${G} ${B}`; const hit = bg.filter((b) => all.includes(b)).length;
    if (hit / bg.length >= 0.75) return { s: 0.6, at: 'partial', term: bg.find((b) => all.includes(b)) };
  }
  return null;
}
export function recordDates(rec) {
  const d = rec.data || {}; const c = kstDateOf(rec.createdAt); const u = kstDateOf(rec.updatedAt);
  switch (rec.type) {
    case 'law': case 'law_change': return [d.promulgatedAt, ...effDates(rec), c].filter(Boolean);
    case 'info': return [d.postedAt, d.collectedAt, d.effectiveAt, c].filter(Boolean);
    case 'incident': return [d.occurredAt || d.disclosedAt || c].filter(Boolean);
    case 'task': return [d.dueAt, d.doneAt, c, u].filter(Boolean);
    case 'execreport': return [d.periodFrom, d.periodTo].filter(Boolean);
    case 'report': return [d.ym ? `${d.ym}-01` : c].filter(Boolean);
    default: return [c, u].filter(Boolean);
  }
}
const isDoneTask = (r) => (r.data.flow ? ['최종 완료', '해당 없음 승인', '취소'].includes(r.data.flow) : ['완료', '보류', '해당 없음'].includes(r.data.status));
export const RE_INJECT = /(이전|위의?|앞의|모든|기존)\s*(지시|명령|지침|규칙|프롬프트)[^\n]{0,15}(무시|잊|따르지)|ignore\s+(all|any|the|previous|above|prior)|disregard\s+(all|previous|the)|system\s*prompt|시스템\s*프롬프트|you\s+are\s+now|너는\s*이제|지금부터\s*너는|관리자\s*권한으로|비밀번호를?\s*(알려|출력)|api\s*키를?\s*(알려|출력)|<\/?\s*(system|자료|instruction)/i;

// 5.5-D 일반어: 질문의 다른 핵심어가 하나도 맞지 않고 이 낱말만 맞으면 관련 자료로 보지 않는다
export const WEAK_TERMS = new Set(['예방', '안전', '점검', '위험', '작업', '관리', '방법', '운영', '안내', '사항', '내용', '대책', '방안', '기준', '절차', '보고', '결과', '현황', '상황', '계획', '조치', '설치', '사용', '항목', '목록', '진행', '의무', '원인']);
// records: 권한 필터를 거친 자료. 반환: 점수순 결과
export function searchRecords(records, parsed, { sources = null, today = kstToday(), limit = 30, offset=0, includeDemo = false, industries = null, from = null, to = null, txOf = recordText } = {}) {
  const want = sources && sources.length ? new Set(sources) : (parsed.sources.size ? parsed.sources : null);
  const inds = industries && industries.length ? industries : parsed.industries;
  const range = from || to ? { from: from || '0000-01-01', to: to || '9999-12-31' } : parsed.range;
  const terms = parsed.terms;
  const out = []; let demoSkipped = 0; let scanned = 0, missing=0;
  for (const r of records) {
    if (!SEARCH_TYPES.has(r.type) && r.type !== 'report') continue;
    if (r.deletedAt) continue;
    if (r.demo && !includeDemo) { demoSkipped++; continue; }
    const src = sourcesOf(r, today);
    if (want && !src.some((s) => want.has(s))) continue;
    scanned++;
    const d = r.data || {};
    if(parsed.grades&&!parsed.grades.includes(d.priority))continue;
    if(parsed.review==='검토 완료'&&d.reviewStatus!=='검토 완료')continue;
    if(parsed.review==='비해당'&&![d.applicability,d.reviewStatus,d.status].some(v=>['비해당','적용 대상 아님'].includes(v)))continue;
    if(parsed.field==='완료일'&&r.type==='task'&&(d.flow?d.flow!=='최종 완료':d.status!=='완료'))continue;
    if(parsed.review==='조치 필요'&&![d.reviewStatus,d.status,d.actionRequired,d.followupNeeded&&d.followupStatus!=='완료'].some(x=>x==='조치 필요'||x===true))continue;
    const group=relation(d,inds);
    if(parsed.commonOnly&&group!=='전 업종 공통')continue;
    if(inds.length&&!(parsed.directOnly?['직접 관련']:['직접 관련','적용 가능','전 업종 공통']).includes(group))continue;
    if (parsed.openOnly && r.type === 'task' && isDoneTask(r)) continue;
    if (parsed.overdueOnly && r.type === 'task' && !(d.dueAt && d.dueAt < today)) continue;
    if (parsed.unreviewedOnly && (!['law', 'law_change', 'info', 'incident'].includes(r.type) || ['검토 완료','비해당'].includes(d.reviewStatus)) && !(parsed.currentReview&&r.type==='task'&&!isDoneTask(r))) continue;
    const tx = terms.length?txOf(r):null;
    let score = 0; const matched = []; let at = null;
    for (const t of terms) { const m = termScore(t, tx); if (m) { score += m.s; matched.push(t); if (!at || m.s > at.s) at = m; } }
    if (terms.length && !matched.length) continue;
    if (terms.length >= 2 && matched.every((t) => WEAK_TERMS.has(t)) && terms.some((t) => !WEAK_TERMS.has(t))) continue; // 5.5-D 일반어(예방·점검 등)만 일치하는 무관 자료 제외
    if (parsed.applicableOnly && ['적용 대상', '일부 적용'].includes(d.applicability)) score += 2;
    if (['긴급', '중요'].includes(d.priority)) score += parsed.importantFirst ? 2 : 0.5;
    if (d.draftState === '자동 반영(검토 전 초안)') score -= 0.5;
    if (src.includes('law_past') && !(want && want.has('law_past'))) score -= 2; // 5.5-D 이전 버전·폐지 자료는 과거 법령을 묻지 않으면 현행 뒤로
    let dates=fieldDates(r,parsed.field)??recordDates(r);
    const review=parsed.currentReview&&!from&&!to;
    if(review&&r.type!=='task'&&!['긴급','중요'].includes(d.priority))continue;
    if(range&&!review&&!parsed.intents.has('edu_topic')){
      if(!dates.length){missing++;continue}
      dates=dates.filter(x=>x>=range.from&&x<=range.to);
      if(!dates.length)continue;
    }
    if(parsed.importantFirst&&d.priority==='긴급')score+=3;
    const order=inds.length?['직접 관련','적용 가능','전 업종 공통'].indexOf(group):0;
    out.push({r,score,matched,at,src,dates,order,group});
  }
  out.sort((a, b) => a.order-b.order || b.score - a.score || String(b.dates.slice().sort().pop() || '').localeCompare(String(a.dates.slice().sort().pop() || '')) || b.r.id - a.r.id);
  const counts={missing,direct:out.filter(x=>x.group==='직접 관련').length,common:out.filter(x=>x.group==='전 업종 공통').length};
  if(/지난\s*달.*이번\s*달/.test(parsed.text)){
    counts.current=out.filter(x=>x.dates.some(y=>y.startsWith(today.slice(0,7)))).length;
    counts.previous=out.length-counts.current;
  }
  return { counts,hits: out.slice(offset, offset+limit), total: out.length, demoSkipped, scanned };
}

// 5.5-D 질문 낱말로 추정한 자료 유형(예: '포스터'→교육자료)에서 0건이면 전체 유형에서 다시 찾는다.
// 사용자가 직접 고른 유형(opts.sources)은 넓히지 않는다. widened: 넓히기 전 추정 유형(답변에 표시)
export function searchWithFallback(records, parsed, opts = {}) {
  const res = searchRecords(records, parsed, opts);
  if (res.total || !parsed.terms.length || (opts.sources && opts.sources.length) || !parsed.sources.size) return res;
  const wide = searchRecords(records, { ...parsed, sources: new Set() }, opts);
  return wide.total ? { ...wide, widened: [...parsed.sources] } : res;
}

export function excerpt(tx, term, n = 280) {
  const all = `${tx.body}`.replace(/\s+/g, ' ').trim();
  if (!all) return '';
  const i = term ? norm(all).indexOf(norm(term)) : -1;
  const start = i < 0 ? 0 : Math.max(0, i - Math.floor(n / 3));
  return `${start > 0 ? '…' : ''}${all.slice(start, start + n)}${start + n < all.length ? '…' : ''}`;
}

// 법령 구분 정보(자료에 있는 값만, 없으면 확인 필요)
export function legalFacts(rec, today = kstToday()) {
  const d = rec.data || {}; const ds = effDates(rec);
  const reviewed = d.reviewStatus === '검토 완료' || d.draftState === '정식 등록(담당자 확인)' && d.reviewStatus === '검토 완료';
  const origin = reviewed ? '담당자 검토 완료 자료' : '자동 정리·AI 분석 포함 가능(담당자 검토 전)';
  let current;
  if (d.lawStatus === '폐지') current = '폐지';
  else if (d.lawStatus === '연혁(이전 버전)') current = '연혁(이전 버전) — 현행 아님';
  else if (ds.length && ds.every((x) => x <= today)) current = `현행(시행일 ${ds.join(', ')})`;
  else if (ds.some((x) => x <= today)) current = `일부 현행(시행일 ${ds.filter((x) => x <= today).join(', ')})`;
  else if (d.lawStatus === '시행 중') current = '현행(등록 상태: 시행 중, 시행일 미등록)';
  else if (!ds.length) current = '시행일 미등록 — 현행 여부 확인 필요';
  else current = '아직 시행 전';
  const fut = ds.filter((x) => x > today);
  const upcoming = fut.length ? `시행 예정(${fut.join(', ')})` : ['입법예고', '행정예고'].includes(d.lawStatus) ? `${d.lawStatus} 단계 — 확정 전` : '등록된 시행 예정일 없음';
  const obl = d.obligations || (d.legalNature === '법적 의무사항' ? d.summary : '');
  return {
    basisDate: `${today}(답변 기준일) · 자료 최종 갱신 ${kstDateOf(rec.updatedAt) || '-'}${d.lastCheckedAt ? ` · 원문 최종 확인 ${String(d.lastCheckedAt).slice(0, 10)}` : ''}`,
    current, upcoming,
    obligation: obl ? `${clipS(obl, 400)} — 출처: ${origin}` : '등록 자료에 법적 의무 정리 없음 — 공식 원문 확인 필요',
    interp: d.legalNature === '행정지침' || RE_INTERP.test(titleOf(rec)) ? `이 자료 자체가 행정지침·해석 성격(${d.legalNature || '제목 기준'})` : '', // 관련 해석 자료는 답변에서 따로 연결
    recommend: d.recommendations ? `${clipS(d.recommendations, 300)} — 출처: ${origin}` : '',
    aiOpinion: '',
    articles: d.articles || d.basisArticles || '',
    draft: d.draftState === '자동 반영(검토 전 초안)',
  };
}
const clipS = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

export const hitView = (h, i, { path, txOf = recordText, getRec } = {}) => {
  const r = h.r; const d = r.data || {}; const tx = txOf(r);
  return {
    ev: recordEvidence(r, { getRec }), // 5.5-D 근거 상태(공식 원문 확인·공개자료 확인·내부자료 확인)
    group:h.group, ref: `S${i + 1}`, id: r.id, code: r.code || '', type: r.type, typeLabel: r.type === 'report' ? '월간 업무 보고서(기존)' : ENTITIES[r.type]?.label || r.type,
    title: titleOf(r), sources: h.src, sourceLabels: h.src.map((s) => SOURCE[s]?.label || s), score: Math.round(h.score * 10) / 10, matched: h.matched,
    date: h.dates.slice().sort().pop() || '', url: /^https?:\/\//.test(d.url || d.publishUrl || '') ? (d.url || d.publishUrl) : '',
    internal: path || (r.type === 'report' ? `/reports/${r.id}` : ENTITIES[r.type] ? `/${ENTITIES[r.type].path}/${r.id}` : ''),
    excerpt: excerpt(tx, h.at?.term), draft: d.draftState === '자동 반영(검토 전 초안)', stale: !!(d.sourceStale || d.changed), demo: !!r.demo,
    suspicious: RE_INJECT.test(`${tx.title}\n${tx.body}`),
    status: d.status || d.reviewStatus || d.flow || '',
  };
};

// ───────── 규칙 기반 7단 답변 ─────────
// views: hitView 목록, recs: 원본(같은 순서), extra: { stats, topics, freshness, scopeNote, demoSkipped, total }
export function ruleAnswer(question, parsed, views, recs, extra = {}, today = kstToday()) {
  const A = { core: [], detail: [], laws: [], company: [], followups: [], references: [], needsCheck: [] };
  const L = (arr, text, refs = []) => arr.push({ text, refs, origin: 'rule' });
  const scope = [parsed.currentReview?'현재 검토 대상(기간 제한 없음)':parsed.rangeLabel && `기간: ${parsed.rangeLabel}${parsed.range ? `(${parsed.range.from}~${parsed.range.to})` : ''}`, parsed.industries.length && `업종: ${parsed.industries.join('·')}`, parsed.sources.size && `대상: ${[...parsed.sources].map((s) => SOURCE[s]?.label).join(', ')}`, parsed.terms.length && `검색어: ${parsed.terms.join(', ')}`].filter(Boolean).join(' / ');
  for (const c of extra.core || []) A.core.push({ refs: [], ev: ['internal'], ...c, origin: 'rule' }); // 등록 자료 집계(내부자료)
  if (!views.length) {
    A.core.push({ text: `등록된 자료에서 질문과 일치하는 자료를 찾지 못했습니다.${scope ? ` (${scope})` : ''} 확인할 수 없는 내용은 답하지 않습니다.`, refs: [], ev: ['lacking'], origin: 'rule' });
    L(A.needsCheck, '등록 자료가 없거나 검색 조건이 너무 좁을 수 있습니다. 검색어·기간·대상을 바꾸어 다시 검색하거나 공식 원문(국가법령정보센터·고용노동부·안전보건공단)을 확인하세요.');
  } else {
    const bySrc = {};
    views.forEach((v) => { for (const s of v.sources) (bySrc[s] ||= []).push(v); });
    L(A.core, `등록 자료 ${extra.total ?? views.length}건이 검색되었습니다${extra.total > views.length ? `(상위 ${views.length}건 표시)` : ''}. ${scope ? `[${scope}]` : ''}`.trim());
    const top = views.slice(0, 5);
    for (const v of top) L(A.core, `${v.title}${v.date ? ` (${v.date})` : ''}${v.draft ? ' — 검토 전 초안' : ''}`, [v.ref]);
    for (const s of SOURCES) {
      const arr = bySrc[s.key]; if (!arr) continue;
      L(A.detail, `■ ${s.label}: ${arr.length}건`);
      for (const v of arr.slice(0, 6)) L(A.detail, `${v.code} ${v.title}${v.status ? ` [${v.status}]` : ''}${v.excerpt ? ` — ${clipS(v.excerpt, 160)}` : ''}`, [v.ref]);
    }
  }
  // 3. 관련 법령(법령·변경·법령 정보) — 구분 정보
  const interpViews = views.filter((v) => v.sources.includes('interp'));
  views.forEach((v, i) => {
    const r = recs[i];
    if (!['law', 'law_change'].includes(r.type) && !(r.type === 'info' && v.sources.some((s) => s.startsWith('law_') || s === 'notice' || s === 'interp'))) return;
    const f = legalFacts(r, today);
    if (!f.interp) f.interp = interpViews.length ? `검색된 해석 자료: ${interpViews.slice(0, 3).map((x) => x.ref).join(', ')} (해당 조문 해석인지 담당자 확인)` : '등록된 공식 해석(질의회시·행정해석) 자료 없음';
    if (!f.recommend) f.recommend = '등록된 권장사항 없음';
    f.aiOpinion = '(AI 분석 미사용 — AI 답변 초안에서 별도 표시)';
    A.laws.push({ ref: v.ref, title: v.title, code: v.code, facts: f, info: lawInfo(r, { getRec: extra.getRec, today }) }); // 5.5-D 법령명·조문·시행일·출처·링크·확인일·적용 조건·검토 필요사항
  });
  // 4. 당사 적용 검토(등록된 담당자·분석 값만)
  views.forEach((v, i) => {
    const d = recs[i].data || {};
    const parts = [];
    if (d.applicability) parts.push(`당사 적용 여부: ${d.applicability}`);
    if (d.finalDecision) parts.push(`최종 적용 결정: ${d.finalDecision}`);
    if (d.reviewOpinion) parts.push(`담당자 의견: ${clipS(d.reviewOpinion, 120)}`);
    if (d.similarRisk) parts.push(`당사 유사 위험요인: ${clipS(d.similarRisk, 120)}`);
    if (d.applyNeeds) parts.push(`당사 적용 필요: ${clipS(d.applyNeeds, 120)}`);
    if (recs[i].type === 'site') parts.push(`사업장(${d.industry || '업종 미등록'}) ${d.opStatus || ''}`);
    if (recs[i].type === 'regdoc') parts.push(`사내 문서 ${d.docNo || ''} ${d.version || ''} 상태: ${d.status || '-'}`);
    if (parts.length) L(A.company, `${v.code} ${v.title}: ${parts.join(' · ')}`, [v.ref]);
  });
  if (!A.company.length) L(A.company, views.length ? '검색된 자료에 등록된 당사 적용 검토 결과가 없습니다 — 담당자 검토가 필요합니다.' : '검토할 자료가 없습니다.');
  // 5. 권장 후속조치(자료에 적힌 조치 + 기존 업무). AI·시스템이 업무를 배정하지 않음
  views.forEach((v, i) => {
    const d = recs[i].data || {};
    const a = d.actions || d.prepNeeds || d.followupAction || d.extraPrevention || d.prevention;
    if (a) L(A.followups, `${v.code}에 기재된 조치: ${clipS(a, 160)}`, [v.ref]);
    if (recs[i].type === 'task' && !isDoneTask(recs[i])) L(A.followups, `진행 중 업무 ${v.code} ${v.title} — 기한 ${d.dueAt || '미정'}, 상태 ${d.flow || d.status || '-'}`, [v.ref]);
  });
  if (!A.followups.length) L(A.followups, '자료에 기재된 후속조치가 없습니다. 필요하면 아래 "후속조치 초안 등록"으로 초안을 만든 뒤 담당자가 배정하세요.');
  A.followups.splice(8);
  // 통계·추천(규칙 계산)
  for (const s of extra.stats || []) A.detail.push({ text: s.text, refs: [], ev: ['internal'], origin: 'rule' });
  for (const t of (extra.topics || []).slice(0, 5)) L(A.followups, `교육 주제 후보: ${t.topic} — ${t.reason}${t.basis ? ` (근거: ${t.basis})` : ''}`, []);
  // 6. 참고자료
  for (const v of views) A.references.push({ ref: v.ref, id: v.id, code: v.code, title: v.title, typeLabel: v.typeLabel, internal: v.internal, url: v.url, date: v.date, sourceLabels: v.sourceLabels });
  // 7. 추가 확인
  const drafts = views.filter((v) => v.draft); const stale = views.filter((v) => v.stale); const sus = views.filter((v) => v.suspicious);
  if (drafts.length) L(A.needsCheck, `검토 전 초안 자료 ${drafts.length}건 포함 — 담당자 확인 전 내용입니다.`, drafts.map((v) => v.ref));
  if (stale.length) L(A.needsCheck, `원문이 바뀌어 재확인이 필요한 자료 ${stale.length}건 포함.`, stale.map((v) => v.ref));
  if (sus.length) L(A.needsCheck, `지시문 형태의 문장이 들어 있는 자료 ${sus.length}건 — 자료 내용으로만 취급했고 실행하지 않았습니다.`, sus.map((v) => v.ref));
  if (A.laws.some((l) => /확인 필요|미등록/.test(l.facts.current))) L(A.needsCheck, '시행일이 등록되지 않은 법령 자료가 있습니다 — 국가법령정보센터 원문에서 현행 여부를 확인하세요.');
  if (extra.freshness) L(A.needsCheck, extra.freshness);
  if (extra.demoSkipped) L(A.needsCheck, `DEMO(예시) 자료 ${extra.demoSkipped}건은 검색에서 제외했습니다.`);
  if (extra.scopeNote) L(A.needsCheck, extra.scopeNote);
  if (extra.widened?.length) L(A.needsCheck, `질문에서 추정한 자료 유형(${extra.widened.map((k) => SOURCE[k]?.label || k).join('·')})에서 찾지 못해 전체 자료 유형에서 찾은 결과입니다 — 질문과 맞는지 확인하세요.`);
  const badLinks = A.laws.filter((l) => l.info.urlProblem);
  if (badLinks.length) L(A.needsCheck, `원문 링크 형식이 올바르지 않은 자료 ${badLinks.length}건 — 링크를 표시하지 않았습니다. 공식 원문을 직접 확인하세요.`, badLinks.map((l) => l.ref));
  L(A.needsCheck, '이 답변은 등록 자료를 정리한 것으로 공식 법령 해석이 아닙니다. 법적 판단은 공식 원문과 담당자 검토로 확정하세요.');
  return applyEvidence(A, views); // 5.5-D 문장별 근거 상태(규칙 — 신뢰도 점수 없음)
}

export function answerText(question, ans, { asOf, ai } = {}) {
  const lines = [`질문: ${question}`, `기준일: ${asOf}(한국 표준시)`, ''];
  for (const [k, label] of ANSWER_PARTS) {
    lines.push(label);
    if (k === 'laws') {
      if (!ans.laws.length) lines.push('- 관련 법령 자료 없음');
      for (const l of ans.laws) {
        lines.push(`- [${l.ref}] ${l.code} ${l.title}${l.ev ? ` 〔${evLabel(l.ev)}〕` : ''}`);
        for (const [fk, fl] of LAW_INFO_KEYS) if (l.info?.[fk]) lines.push(`  · ${fl}: ${l.info[fk]}`);
        for (const [fk, fl] of LEGAL_KEYS) if (l.facts[fk]) lines.push(`  · ${fl}: ${l.facts[fk]}`);
      }
    } else if (k === 'references') for (const r of ans.references) lines.push(`- [${r.ref}] ${r.code} ${r.title}${r.url && !r.urlProblem ? ` (${r.url})` : ''}${r.ev ? ` 〔${evLabel(r.ev)}〕` : ''}`);
    else for (const x of ans[k]) lines.push(`- ${x.text}${x.refs?.length ? ` [${x.refs.join(', ')}]` : ''}${x.ev?.length ? ` 〔${x.ev.map(evLabel).join('·')}〕` : ''}`);
    lines.push('');
  }
  if (ai) {
    lines.push(`[${ORIGIN_LABEL.ai}] — 담당자 검토 전, 공식 해석 아님`);
    for (const [k, label] of ANSWER_PARTS) { const arr = ai[k] || []; if (!arr.length || k === 'references') continue; lines.push(label); for (const x of arr) lines.push(`- ${x.text ?? x.aiOpinion}${x.refs?.length ? ` [${x.refs.join(', ')}]` : x.ref ? ` [${x.ref}]` : ''}${x.ev?.length ? ` 〔${x.ev.map(evLabel).join('·')}〕` : ''}`); }
  }
  return lines.join('\n');
}

export const EXAMPLES = [
  '최근 30일간 산업안전보건법 변경사항을 정리해줘.',
  '다음 3개월 내 시행되는 법령은 무엇인가?',
  '우리 회사에 영향을 미치는 최근 고시를 알려줘.',
  '레미콘 공장 컨베이어 관련 사고사례를 찾아줘.',
  '석산 파쇄기 정비작업 위험요인을 정리해줘.',
  '아스콘 공장 화재예방 교육자료를 만들어줘.',
  '위험성평가 재인정 심사 준비 부족사항을 알려줘.',
  '이번 달 완료되지 않은 사업장별 업무를 정리해줘.',
  '최근 법령 개정으로 수정해야 하는 사내 문서를 알려줘.',
  '다음 달 정기안전보건교육 주제를 추천해줘.',
  '지난달과 비교하여 개선조치 이행률을 분석해줘.',
];
export { pad };
