// 5.5-D 답변 근거 상태 · 법령 답변 표시 항목 · AI 문장 사실 점검 (규칙 기반, AI 호출 없음)
// 원칙
// - 근거 상태는 '근거가 어디서 왔는지'만 구분한다. 신뢰도·정확도 점수는 만들지 않는다.
// - 상태는 자료의 출처(원문 링크 기관)·자료 유형·답변 부분으로 정해지며 AI가 정하지 않는다.
// - AI 문장 점검은 근거 자료(보낸 발췌)와 맞지 않는 문장을 버리는 용도다. 통과했다고 사실이 보장되지는 않는다.
import { kstToday } from './schema.js';
import { lawNames } from './citeCheck.js';

export const EVIDENCE = [
  { key: 'official', label: '공식 원문 확인', cls: 'blue', help: '국가법령정보센터·고용노동부·안전보건공단 등 공식 기관 원문(링크)이 연결된 등록 자료에 근거한 내용' },
  { key: 'public', label: '공개자료 확인', cls: 'indigo', help: '공식 기관 원문이 아닌 공개 자료(언론·단체 등)에 근거한 내용 — 공식 원문 재확인 권장' },
  { key: 'internal', label: '내부자료 확인', cls: 'green', help: '당사 기준정보·사내 문서·업무·보고서 등 내부 등록 자료 또는 담당자 검토 기록에 근거한 내용' },
  { key: 'ai', label: 'AI 분석 및 해석', cls: 'orange', help: 'AI가 근거 자료를 읽고 정리·해석한 초안 — 담당자 검토 전이며 공식 해석이 아님' },
  { key: 'practice', label: '실무 권장사항', cls: '', help: '자료에 적힌 조치·권고 또는 규칙 기반 추천 — 법적 의무와 구분해서 검토' },
  { key: 'check', label: '추가 확인 필요', cls: 'outline', help: '등록 자료만으로 확정할 수 없음 — 공식 원문·담당자 확인 필요(검토 전 초안·원문 변경 자료 포함)' },
  { key: 'lacking', label: '근거자료 부족', cls: 'red', help: '질문에 답할 등록 자료가 없거나 부족 — 답을 만들어 채우지 않음' },
];
export const EV = Object.fromEntries(EVIDENCE.map((e) => [e.key, e]));
export const evLabel = (k) => EV[k]?.label || k;

// ───────── 원문 링크 ─────────
const AGENCY = [
  [/(^|\.)law\.go\.kr$/, '국가법령정보센터'],
  [/(^|\.)moel\.go\.kr$/, '고용노동부'],
  [/(^|\.)kosha\.or\.kr$/, '한국산업안전보건공단'],
  [/(^|\.)korea\.kr$/, '대한민국 정책브리핑'],
  [/(^|\.)data\.go\.kr$/, '공공데이터포털'],
  [/(^|\.)standard\.go\.kr$/, 'e나라표준인증'],
  [/(^|\.)go\.kr$/, '정부 기관'],
];
export function hostOf(url) {
  try { const u = new URL(String(url || '').trim()); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : ''; } catch { return ''; }
}
// 공식 기관 원문 링크면 기관 이름, 아니면 ''
export function officialAgency(url) {
  if (linkProblem(url)) return '';
  const h = hostOf(url); if (!h) return '';
  for (const [re, name] of AGENCY) if (re.test(h)) return name;
  return '';
}
// 링크 형식 점검(접속하지 않음). 문제 없으면 ''
export function linkProblem(url) {
  const s = String(url || '').trim(); if (!s) return '';
  if (/\s/.test(s)) return '링크 형식 오류(공백 포함)';
  let u; try { u = new URL(s); } catch { return '링크 형식 오류'; }
  if (!/^https?:$/.test(u.protocol)) return '허용되지 않는 링크 형식';
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || /^\d+(\.\d+){3}$/.test(h) || h.startsWith('[')) return '내부·IP 주소 링크';
  return '';
}

// ───────── 자료별 근거 상태 ─────────
const PUBLIC_T = new Set(['law', 'law_change', 'info', 'incident', 'criteria']);
const urlOf = (d) => d.url || d.publishUrl || '';
// 반환: official | public | internal
export function recordEvidence(rec, { getRec } = {}) {
  if (!rec) return 'internal';
  const d = rec.data || {};
  if (!PUBLIC_T.has(rec.type)) return 'internal';
  if (officialAgency(urlOf(d))) return 'official';
  if (rec.type === 'law' && (d.lawApiId || d.lawMst)) return 'official'; // 국가법령정보센터 자동 추적 자료
  if (rec.type === 'law_change' && d.lawId && getRec) {
    const law = getRec(Number(d.lawId));
    if (law && (law.data?.lawApiId || law.data?.lawMst || officialAgency(urlOf(law.data || {})))) return 'official';
  }
  return 'public';
}

const DRAFT = '자동 반영(검토 전 초안)';
// 규칙 기반 7단 답변의 각 문장에 근거 상태(ev: 키 배열)를 붙인다. 이미 ev가 있는 문장은 그대로 둔다.
// 근거 표시가 없는 안내 문장(검색 건수·구분 제목)은 ev = [] (상태 없음)
export function applyEvidence(A, views = []) {
  const byRef = new Map(views.map((v) => [v.ref, v]));
  const fromRefs = (refs = []) => {
    const s = new Set(); let unsure = false;
    for (const r of refs) { const v = byRef.get(r); if (!v) continue; s.add(v.ev || 'public'); if (v.draft || v.stale) unsure = true; }
    if (unsure && s.size) s.add('check');
    return [...s];
  };
  for (const k of ['core', 'detail', 'company', 'followups', 'needsCheck']) {
    for (const x of A[k] || []) {
      if (Array.isArray(x.ev)) continue;
      if (k === 'needsCheck') x.ev = ['check'];
      else if (k === 'followups') x.ev = ['practice'];
      else if (k === 'company') x.ev = x.refs?.length ? ['internal'] : ['lacking'];
      else x.ev = x.refs?.length ? fromRefs(x.refs) : /^■/.test(x.text || '') ? [] : ['internal']; // 근거 번호 없는 집계 문장 = 등록 자료 집계, '■' 제목줄은 표시 안 함
    }
  }
  for (const l of A.laws || []) { const v = byRef.get(l.ref); l.ev = v?.ev || 'public'; }
  for (const r of A.references || []) { const v = byRef.get(r.ref); r.ev = v?.ev || 'public'; r.urlProblem = linkProblem(r.url); r.agency = officialAgency(r.url); }
  return A;
}

// 답변 전체 근거 상태별 문장 수(규칙 + AI 초안). 점수가 아니라 개수다.
export function evidenceCounts(A, ai) {
  const out = Object.fromEntries(EVIDENCE.map((e) => [e.key, 0]));
  const add = (arr) => { for (const x of arr || []) for (const k of x.ev || []) if (k in out) out[k]++; };
  for (const k of ['core', 'detail', 'company', 'followups', 'needsCheck']) { add(A?.[k]); add(ai?.[k]); }
  for (const l of A?.laws || []) if (l.ev in out) out[l.ev]++;
  for (const l of ai?.laws || []) out.ai++;
  return out;
}

// ───────── 법령 답변 표시 항목(자료에 있는 값만) ─────────
export const LAW_INFO_KEYS = [
  ['lawName', '관련 법령명'], ['articles', '조문'], ['effective', '시행일'], ['sourceOrg', '원문 출처'],
  ['url', '원문 링크'], ['checkedAt', '확인일'], ['conditions', '적용 조건'], ['reviewNeeds', '검토 필요사항'],
];
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
const effOf = (d) => [...new Set([...(d.effectiveDates || []), d.effectiveAt].filter(Boolean).map((x) => String(x).slice(0, 10)))].sort();
const PRE = ['입법예고', '행정예고'];
const PAST = ['폐지', '연혁(이전 버전)'];
export function lawInfo(rec, { getRec, today = kstToday() } = {}) {
  const d = rec.data || {};
  const law = rec.type === 'law_change' && d.lawId && getRec ? getRec(Number(d.lawId)) : null;
  const ld = law?.data || {};
  const title = d.title || d.name || '';
  const names = rec.type === 'law' ? [d.name] : law ? [ld.name] : lawNames(title).slice(0, 3);
  const eff = effOf(d).length ? effOf(d) : effOf(ld);
  const url0 = urlOf(d) || urlOf(ld);
  const urlProblem = linkProblem(url0);
  const url = url0 && !urlProblem ? url0 : '';
  const agency = officialAgency(url) || (d.lawApiId || d.lawMst || ld.lawApiId ? '국가법령정보센터' : '');
  const checked = String(d.lastCheckedAt || ld.lastCheckedAt || '').slice(0, 10);
  const cond = [d.target && `적용 대상: ${clip(d.target, 160)}`, d.transition && `경과조치·특례: ${clip(d.transition, 160)}`, d.applicability && `당사 적용 여부(담당자 기록): ${d.applicability}`].filter(Boolean);
  const needs = [];
  const status = d.lawStatus || ld.lawStatus || '';
  if (d.draftState === DRAFT) needs.push('검토 전 초안(자동 반영)');
  if (PRE.includes(status)) needs.push(`${status} 단계 — 확정 전`);
  if (PAST.includes(status)) needs.push(`${status} — 현행 아님`);
  if (!eff.length) needs.push('시행일 미등록 — 원문에서 확인');
  else if (eff.every((x) => x > today)) needs.push('아직 시행 전');
  else if (eff.some((x) => x > today)) needs.push('일부 조문 시행 예정');
  if (d.sourceStale || d.changed) needs.push('원문 변경 — 재확인');
  if (!url0) needs.push('원문 링크 없음');
  if (urlProblem) needs.push(`원문 링크 오류(${urlProblem})`);
  if (['law_change', 'info'].includes(rec.type) && d.reviewStatus !== '검토 완료') needs.push('담당자 검토 전');
  return {
    lawName: names.filter(Boolean).join(', ') || '미등록 — 원문에서 법령명 확인',
    articles: clip(d.articles || d.basisArticles || '', 200) || '미등록',
    effective: eff.length ? eff.map((x) => `${x}${x > today ? '(시행 예정)' : ''}`).join(', ') : '미등록',
    sourceOrg: agency || d.ministry || ld.ministry || d.sourceOrg || '미등록',
    url, urlProblem,
    checkedAt: checked || '확인 기록 없음',
    conditions: cond.join(' · ') || '자료에 적용 조건 없음 — 원문 확인 필요',
    reviewNeeds: needs.join(' · ') || '없음(검토 완료 자료)',
  };
}

// ───────── AI 문장 사실 점검 ─────────
// 숫자 점검: 단위가 붙은 수치(명·건·%·원·m 등)와 단위 없는 100 이상 수는 근거 자료에 같은 수가 있어야 한다.
// 날짜·조문 번호·근거 번호(S1)는 다른 점검이 맡으므로 먼저 지운다. '3가지'처럼 구성용 수는 보지 않는다.
const UNIT = '%|퍼센트|명|건|곳|개소|개사|개월|회|배|억\\s*원|만\\s*원|억|원|톤|kg|㎏|미터|m|cm|㎝|mm|dB|ppm|℃|도|시간|분|일|주|년';
const NUM_RE = new RegExp(`(\\d+(?:[.,]\\d+)*)\\s*(${UNIT})?`, 'g');
const STRIP = (t) => String(t || '')
  .replace(/\d{4}\s*[-.년]\s*\d{1,2}\s*[-.월]\s*\d{1,2}\s*일?/g, ' ')
  .replace(/제\s*\d+\s*(?:조(?:\s*의\s*\d+)?|항|호|목)/g, ' ')
  .replace(/\b[Ss]\d+\b/g, ' ');
const normNum = (s) => { const n = Number(String(s).replace(/,/g, '')); return Number.isFinite(n) ? String(n) : String(s); };
export const numbersIn = (t) => new Set([...String(t || '').matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => normNum(m[0])));
export function numberProblem(text, srcNums) {
  for (const m of STRIP(text).matchAll(NUM_RE)) {
    const n = normNum(m[1]); const unit = m[2] || '';
    if (!unit && Number(n) < 100) continue;
    if (srcNums.has(n)) continue;
    return /%|퍼센트/.test(unit) || /통계|비율|증가|감소|평균|전년|대비/.test(text) ? '근거 없는 통계' : '출처 없는 수치';
  }
  return '';
}
const LAWT = new Set(['law', 'law_change', 'info']);
// metas: 문장이 근거로 든 자료의 상태 [{ type, lawStatus, effDates, causeStatus, hasEstimated }]
export function factProblems(text, srcText, metas = [], today = kstToday()) {
  const t = String(text || '');
  if (/신뢰도|정확도|확신도|신뢰\s*수준|confidence|accuracy/i.test(t)) return '근거 없는 신뢰도·정확도 표현';
  const p = numberProblem(t, numbersIn(srcText)); if (p) return p;
  const laws = metas.filter((m) => LAWT.has(m.type) && (m.lawStatus || (m.effDates || []).length));
  if (laws.length) {
    if (laws.every((m) => PAST.includes(m.lawStatus)) && !/폐지|연혁|이전\s*버전|현행\s*아님|과거|개정\s*전|구\s*버전/.test(t)) return '폐지·이전 버전 법령을 현행처럼 인용';
    if (laws.every((m) => PRE.includes(m.lawStatus)) && /확정|공포되|개정되었|개정됐|시행된다|시행됩니다|시행되고|시행\s*중|의무화되었|적용된다/.test(t) && !/예고|개정\s*안|법률\s*안|입법\s*예정|확정\s*전|예정|검토\s*중/.test(t)) return '입법예고를 확정된 법령처럼 표현';
    const futureOnly = (m) => !PRE.includes(m.lawStatus) && ((m.effDates || []).length ? m.effDates.every((x) => x > today) : m.lawStatus === '공포(시행 예정)');
    if (laws.every(futureOnly) && /현행|시행\s*중|시행되고\s*있|적용되고\s*있|현재\s*적용/.test(t) && !/예정|시행\s*전|앞으로|부터\s*시행|시행될/.test(t)) return '시행 예정 법령을 현행처럼 표현';
    const pastOnly = (m) => !PRE.includes(m.lawStatus) && !PAST.includes(m.lawStatus) && m.lawStatus !== '일부 시행(시행 예정 조문 있음)' && (m.effDates || []).length && m.effDates.every((x) => x <= today);
    if (laws.every(pastOnly) && /시행\s*예정|시행될\s*예정|아직\s*시행/.test(t)) return '현행 법령을 시행 예정처럼 표현';
  }
  const inc = metas.filter((m) => m.type === 'incident');
  if (inc.length && inc.every((m) => ['추정', '조사 중', '미확인'].includes(m.causeStatus) || (!m.causeStatus && m.hasEstimated))
    && /원인(은|이|으로|이다|입니다)|때문(에|이)|(로|으로)\s*인(해|하여|한)/.test(t)
    && !/추정|조사\s*중|확인되지|가능성|미확인|으로\s*보인|것으로\s*보|확정되지/.test(t)) return '추정 원인을 공식 원인처럼 표현';
  return '';
}

// 문장 겹침(한글·영숫자 두 글자 묶음). 관련성·일반 문장 판단용 단순 지표 — 점수로 표시하지 않는다.
const bigrams = (s) => {
  const out = new Set();
  for (const w of String(s || '').replace(/[^가-힣A-Za-z0-9]/g, ' ').split(/\s+/)) { if (w.length < 2) continue; for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2).toLowerCase()); }
  return out;
};
export function overlap(a, b) { const A = bigrams(a); const B = bigrams(b); let n = 0; for (const x of A) if (B.has(x)) n++; return { n, ratio: A.size ? n / A.size : 0 }; }
export const GENERIC_RE = /안전에\s*(유의|주의)|각별히\s*주의|철저히\s*(해야|하여야|준수|관리)|안전\s*수칙을?\s*(잘\s*)?(준수|지켜)|안전\s*의식(을)?\s*(높|고취|제고)|경각심|만전을\s*기|최선을\s*다/;
export const dupKey = (t) => String(t || '').replace(/[\s.,!?·~"'“”‘’()[\]-]/g, '');

// 자유 서술형 AI 답변(일반회원 안내 등): 문장 단위로 근거 자료와 맞지 않는 문장을 뺀다.
// 조문 번호·날짜·법령명·수치·상태 표현을 점검한다. 반환: { text, dropped, reasons }
const ART_RE = /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g;
export const articlesIn = (t) => [...String(t || '').matchAll(ART_RE)].map((m) => (m[2] ? `${m[1]}-${m[2]}` : m[1]));
const DATE_RE = /(\d{4})\s*[-.년]\s*(\d{1,2})\s*[-.월]\s*(\d{1,2})/g;
export const datesOf = (t) => [...String(t || '').matchAll(DATE_RE)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`);
export function filterAnswerText(text, srcText, { unknownLaws: unknown = () => [], today = kstToday() } = {}) {
  const arts = new Set(articlesIn(srcText)); const ds = new Set(datesOf(srcText));
  const kept = []; const reasons = []; let dropped = 0;
  for (const raw of String(text || '').split(/(?<=[.!?。])\s+|\n+/)) {
    const s = raw.trim(); if (!s) continue;
    let why = '';
    if (articlesIn(s).some((a) => !arts.has(a))) why = '자료에 없는 조문 번호';
    else if (datesOf(s).some((d) => !ds.has(d))) why = '자료에 없는 날짜';
    else if (unknown(s, srcText).length) why = '자료에 없는 법령명';
    else why = factProblems(s, srcText, [], today);
    if (why) { dropped++; reasons.push(why); } else kept.push(s);
  }
  return { text: kept.join(' '), dropped, reasons: [...new Set(reasons)] };
}
