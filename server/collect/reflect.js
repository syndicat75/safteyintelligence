// 자동 수집 자료 → 산업안전보건 정보 모니터링 메뉴 자동 반영
// - 자동 정보 수집함(inbox) 1건당 정식 데이터는 1건만 만든다: 재해사례는 incident, 그 밖의 자료는 info.
//   여러 메뉴(정보 유형)에 해당하면 info.infoTypes에 모두 넣어, 같은 레코드가 관련 메뉴마다 조회되도록 한다(관리번호 중복 없음).
// - 자동 반영 자료는 "자동 반영(검토 전 초안)"으로 표시하고, 담당자 확인 후 "정식 등록(담당자 확인)"으로 바뀐다.
// - 같은 원문 URL·제목의 기존 자료가 있으면 새로 만들지 않고 연결만 한다.
// - 원문에 없는 사실은 만들지 않는다: 재해사례 항목은 원문·공식 데이터 항목·AI 추출값(원문 근거)만 쓰고, 없으면 "미확인".
// - 담당자가 손대지 않은 초안만 갱신한다(원문·AI 분석 변경 시). 수정·확정된 자료는 덮어쓰지 않고 "원문 변경 — 재확인 필요"로 표시.
import crypto from 'node:crypto';
import { fdb } from '../firebase.js';
import { allRecords, getRecord, createRecord, updateRecord, link, commit, now, getSettings } from '../store.js';
import { OPT, DEFAULT_TAXONOMY, sanitize } from '../../shared/schema.js';
import { aiStatus } from '../ai.js';
import { industriesFromText } from './keywords.js';
import { accidentTypeFromText, accidentTypeFromTitle, accidentTypeHint, occurredFromText, occurredFromTitleCode } from '../../shared/incidentFill.js';

export const AUTO_DRAFT = '자동 반영(검토 전 초안)';
export const CONFIRMED = '정식 등록(담당자 확인)';
const U = '미확인';

const CAT_TYPES = {
  '법령 변경': ['법령 제·개정'], '입법·행정예고': ['법령 제·개정'], '고시·지침': ['고시·지침·행정해석'],
  재해사례: ['중대재해 및 산업재해 사례'], '정책·감독 동향': ['정책 및 감독 동향'], '기관 공지': ['기관 공지사항'],
  기술자료: ['안전보건 기술지침'], 교육자료: ['안전보건 기술지침'], '연구·통계': ['안전보건 기술지침'], 위험성평가: ['위험성평가'],
  뉴스: [], 기타: [],
};
const TYPE_RULES = [
  [/위험성\s*평가|인정\s*심사|재인정|KRAS/i, '위험성평가'],
  [/(^|[^A-Za-z])AI([^A-Za-z]|$)|인공지능|스마트\s*안전|IoT|웨어러블|디지털|로봇|드론|신기술|스마트\s*센서|안전\s*기술\s*개발/, '신규 기술 및 AI 동향'],
  [/행정해석|질의\s*회시|고시|훈령|예규|지침|KOSHA\s*GUIDE/i, '고시·지침·행정해석'],
  [/입법\s*예고|행정\s*예고|(법|법률|시행령|시행규칙|규칙).{0,12}(개정|제정|공포)|(개정|제정|공포).{0,12}(법률|시행령|시행규칙)/, '법령 제·개정'],
  [/감독|기획\s*점검|일제\s*점검|정책|대책|추진\s*계획|캠페인/, '정책 및 감독 동향'],
];

// AI 결과는 같은 본문(contentHash)을 분석한 것만 사용
export function currentAi(inb) {
  const ai = inb.data.ai;
  if (!ai || typeof ai !== 'object') return null;
  if (ai.contentHash && inb.data.contentHash && ai.contentHash !== inb.data.contentHash) return null;
  return ai;
}

export function infoTypesOf(inb, ai = currentAi(inb)) {
  const d = inb.data;
  const text = `${d.title || ''}\n${d.summary || ''}`;
  const types = new Set(CAT_TYPES[d.category] || []);
  for (const [re, t] of TYPE_RULES) if (re.test(text)) types.add(t);
  if (ai && ['필요', '검토 필요'].includes(ai.riskAssessment?.need)) types.add('위험성평가');
  if (ai && ['있음', '검토 필요'].includes(ai.certImpact?.impact)) types.add('위험성평가');
  if (d.category === '재해사례') types.add('중대재해 및 산업재해 사례');
  if (!types.size) types.add(d.category === '뉴스' ? '정책 및 감독 동향' : '기관 공지사항');
  return OPT.infoTypes.filter((t) => types.has(t));
}

export const isIncidentItem = (inb) => inb.data.category === '재해사례';

// 반영 대상 여부: 제외 처리·관련성 낮음(AI도 낮음)·예시 자료는 반영하지 않는다
export function reflectSkipReason(inb, ai = currentAi(inb)) {
  if (inb.deletedAt) return '삭제된 수집 자료';
  if (inb.demo) return '예시 자료';
  if (inb.data.status === '제외') return '담당자가 제외한 자료';
  if (inb.data.lawChangeId) return ''; // 추적 대상 법령·지침의 개정은 항상 반영
  if (inb.data.relevance === '낮음' && !(ai && ['높음', '보통'].includes(ai.safetyRelevance))) return '산업안전보건 관련성 낮음(키워드 1차 분류) — 수집함에만 보관';
  return '';
}

const clean = (v) => {
  const s = v == null ? '' : String(v).trim();
  if (!s || /^(확인 필요|미상|없음|해당 없음|미기재|null|undefined|-)$/.test(s) || /^원문에\s.*(미기재|없음)/.test(s)) return '';
  return s;
};
// 원문 필드가 HTML(게시판 본문)인 경우 글자만 남긴다
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
export const stripHtml = (v) => (/<[a-z/!][^>]*>/i.test(String(v || ''))
  ? String(v).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]+>/g, '').replace(/<[a-z/!][^>]*$/i, '') // 잘린 원문 끝의 닫히지 않은 태그
    .replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/g, (m, k) => ENT[k]).replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim()
  : v);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const list = (arr) => (Array.isArray(arr) ? arr.map((x) => String(x).trim()).filter(Boolean) : []);

function aiAnalysisText(ai, url) {
  if (!ai) return '';
  const ir = ai.industryRelevance || {};
  const parts = [
    '[AI 분석 — 담당자 검토 전 초안 · 법률 자문 아님]',
    `중요도(AI 판단): ${ai.importance || U}${ai.importanceReason ? ` — ${ai.importanceReason}` : ''}`,
    `업종 관련성: 레미콘 ${ir.레미콘 || U} · 석산 ${ir.석산 || U} · 아스콘 ${ir.아스콘 || U}${ir.reason ? ` — ${ir.reason}` : ''}`,
  ];
  if (list(ai.legalObligations).length) parts.push(`원문에 언급된 법적 의무사항(법적 효력·시행일은 공식 원문에서 확인 필요):\n- ${list(ai.legalObligations).join('\n- ')}`);
  if (list(ai.recommendations).length) parts.push(`권고·참고사항:\n- ${list(ai.recommendations).join('\n- ')}`);
  if (ai.riskAssessment?.need) parts.push(`위험성평가: ${ai.riskAssessment.need}${ai.riskAssessment.type ? `(${ai.riskAssessment.type})` : ''}${ai.riskAssessment.reason ? ` — ${ai.riskAssessment.reason}` : ''}`);
  if (ai.certImpact?.impact) parts.push(`인정·재인정심사 영향: ${ai.certImpact.impact}${ai.certImpact.reason ? ` — ${ai.certImpact.reason}` : ''}`);
  if (list(ai.companyActions).length) parts.push(`회사 업무 적용 검토 사항:\n- ${list(ai.companyActions).join('\n- ')}`);
  const ev = (ai.evidence || []).filter((e) => e?.quote);
  if (ev.length) parts.push(`근거 문장:\n${ev.map((e) => `- "${e.quote}"${e.about ? ` (${e.about})` : ''}${e.verified === false ? ' ※ 원문 일치 미확인' : ''}`).join('\n')}`);
  parts.push(`원문: ${url || U} · 분석일 ${String(ai.at || '').slice(0, 10)}`);
  return parts.join('\n\n');
}

// AI 추천 과제(담당자 확인 후 확정)
export function suggestionsOf(ai) {
  if (!ai) return [];
  const out = [];
  for (const f of (ai.followups || []).slice(0, 5)) if (f?.title) out.push({ kind: 'task', title: String(f.title).slice(0, 200), taskType: OPT.taskTypes.includes(f.type) ? f.type : '추가 정보 조사', priority: OPT.priority.includes(f.priority) ? f.priority : '일반' });
  for (const c of (ai.contentTopics || []).slice(0, 3)) if (c?.topic) out.push({ kind: 'content', title: String(c.topic).slice(0, 200), type: c.type || 'TBM' });
  if (['필요', '검토 필요'].includes(ai.riskAssessment?.need)) out.push({ kind: 'ra', title: `위험성평가 반영 검토`, reason: String(ai.riskAssessment.reason || '').slice(0, 300), raType: ai.riskAssessment.type || '' });
  return out;
}

function industriesOf(inb, ai) {
  const ir = ai?.industryRelevance || {};
  const fromAi = ['레미콘', '석산', '아스콘'].filter((k) => ['높음', '보통'].includes(ir[k]));
  if (fromAi.length) return fromAi;
  return inb.data.industries || [];
}

export function infoDataOf(inb, ai = currentAi(inb)) {
  const d = inb.data;
  const src = d.sourceId ? getRecord(d.sourceId) : null;
  return {
    title: d.title, url: d.url || '', postedAt: d.publishedAt || '', collectedAt: d.collectedAt || '', effectiveAt: d.effectiveAt || '',
    infoTypes: infoTypesOf(inb, ai), priority: ai?.importance && OPT.priority.includes(ai.importance) ? ai.importance : d.priority || '일반',
    sourceOrg: d.sourceOrg || src?.data.name || '', industries: industriesOf(inb, ai), workAreas: d.workAreas || [], tags: d.tags || [],
    content: [stripHtml(d.summary || ''), d.attachments ? `[첨부자료]\n${d.attachments}` : ''].filter(Boolean).join('\n\n'),
    summary: ai?.summary ? `[AI 요약 — 검토 전 초안]\n${ai.summary}` : '',
    analysis: aiAnalysisText(ai, d.url),
    legalNature: '확인 필요', applicability: '추가 검토 필요', reviewStatus: '신규 등록', draftState: AUTO_DRAFT,
  };
}

// ───────── 재해사례 구조화 ─────────
// 재해 유형·발생 시점 규칙은 shared/incidentFill.js(화면·소급 보완과 같은 규칙)
export { accidentTypeFromText };

export function incidentDataOf(inb, ai = currentAi(inb)) {
  const d = inb.data;
  const raw = Object.fromEntries(Object.entries(d.raw && typeof d.raw === 'object' ? d.raw : {}).map(([k, v]) => [k, typeof v === 'string' ? stripHtml(v) : v]));
  const x = (ai?.incident && typeof ai.incident === 'object') ? ai.incident : {};
  const text = `${d.title || ''}\n${d.summary || ''}\n${Object.values(raw).join('\n')}`;
  const tax = getSettings().taxonomy || DEFAULT_TAXONOMY;
  const equipment = [...new Set(Object.values(tax).flat().filter((w) => w.length >= 2 && text.includes(w)))].slice(0, 8);
  const industries = industriesFromText(text, { weak: false, title: d.title || '' });
  const accAi = OPT.accidentTypes.includes(x.accidentType) && x.accidentType !== '기타' ? x.accidentType : '';
  const causes = clean(x.causes);
  const review = (v) => (v === true ? '검토 필요' : v === false ? '불필요' : U);
  const notAfter = String(d.publishedAt || d.collectedAt || '').slice(0, 10);
  const fromText = occurredFromText(text, { notAfter });
  if (!fromText.date && !fromText.month) fromText.month = occurredFromTitleCode(d.title, { notAfter });
  const occurred = isDate(x.occurredAt) ? x.occurredAt : isDate(d.occurredAt) ? d.occurredAt : fromText.date;
  const accType = accAi || accidentTypeFromText(text) || accidentTypeFromTitle(d.title, text) || U;
  const hint = accType === U ? accidentTypeHint(text) : '';
  const proc = [raw.sifLclsfNm, raw.sifMclsfNm, raw.sifSclsfNm].map(clean).filter(Boolean).join(' > ');
  return {
    title: d.title, occurredAt: occurred, disclosedAt: d.publishedAt || '',
    ...(!occurred && fromText.month ? { occurredMonth: fromText.month } : {}), // 값이 있을 때만 넣어 기존 초안의 변경 판정(해시)을 유지
    accidentType: accType, ...(hint ? { accidentTypeHint: hint } : {}),
    priority: ai?.importance && OPT.priority.includes(ai.importance) ? ai.importance : d.priority || '일반',
    industries, industryText: clean(x.industry) || clean(raw.business) || clean(raw.cateSeNm) || U,
    process: clean(x.process) || proc || U, work: clean(x.work) || clean(raw.situation) || U,
    equipment, equipmentText: clean(x.equipment) || clean(raw.orgtNm) || U,
    overview: clean(x.overview) || clean(raw.disasterOverview) || clean(raw.contents) || clean(raw.keyword) || clean(stripHtml(d.summary)) || U,
    causeStatus: causes && ['확정', '추정', '조사 중'].includes(x.causeStatus) ? x.causeStatus : U,
    directCause: causes || (clean(raw.disasterFactor) ? `[원문 재해유발요인] ${clean(raw.disasterFactor)}` : U),
    mgmtCause: U,
    prevention: clean(x.prevention) || (clean(raw.dcrsCntrplnCn) ? `[원문 감소대책] ${clean(raw.dcrsCntrplnCn)}` : U),
    similarRisk: clean(x.similarWork) ? `${clean(x.similarWork)}\n(AI 검토 전 초안 — 당사 설비·작업과 대조 필요)` : U,
    raReview: review(x.raNeeded), eduReview: review(x.eduNeeded), contentReview: review(x.contentNeeded),
    sourceOrg: d.sourceOrg || '', url: d.url || '', tags: d.tags || [], draftState: AUTO_DRAFT,
    memo: '자동 수집 자료에서 구조화한 초안입니다. "미확인"은 원문·공식 데이터에 해당 내용이 없다는 뜻이며 추정하여 채우지 않았습니다. AI 추출 항목은 원문과 대조 후 확정하세요.',
  };
}

// ───────── 반영 ─────────
const normUrl = (u) => String(u || '').trim().replace(/#.*$/, '').replace(/\/$/, '').toLowerCase();
const normTitle = (t) => String(t || '').replace(/\s+/g, '').replace(/^\[[^\]]*\]/, '').toLowerCase();
export const stable = (type, data) => crypto.createHash('md5').update(JSON.stringify(Object.entries(sanitize(type, data)).sort(([a], [b]) => a.localeCompare(b)))).digest('hex');
export const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

// 같은 자료 판단: 제목이 같거나, 원문 URL이 같고 그 URL이 여러 수집 자료가 함께 쓰는 공통 주소(법령 본문 페이지·게시판 목록 등)가 아닐 때
function findExisting(type, data, inbId) {
  const u = normUrl(data.url); const t = normTitle(data.title);
  const urlShared = u && allRecords({ type: 'inbox' }).filter((r) => normUrl(r.data.url) === u).length > 1;
  return allRecords({ type }).find((r) => r.data.autoFrom !== inbId && ((u && !urlShared && normUrl(r.data.url) === u) || (t.length >= 8 && normTitle(r.data.title || r.data.name) === t)));
}

// 반환: { action: 'created'|'updated'|'linked'|'unchanged'|'stale'|'skipped', type, id, reason }
export async function reflectInbox(inbIn, { userId = null, sourceChanged = false } = {}) {
  const inb = getRecord(inbIn.id) || inbIn;
  const ai = currentAi(inb);
  const skip = reflectSkipReason(inb, ai);
  if (skip) {
    if (inb.data.reflect?.reason !== skip) updateRecord(inb.id, {}, { action: 'auto-reflect', extra: { reflect: { state: '미반영', reason: skip, at: now() } } });
    return { action: 'skipped', reason: skip };
  }
  const type = isIncidentItem(inb) ? 'incident' : 'info';
  const linkKey = type === 'incident' ? 'incidentId' : 'infoId';
  const data = type === 'incident' ? incidentDataOf(inb, ai) : infoDataOf(inb, ai);
  const keys = Object.keys(data);
  const hash = stable(type, data);
  let target = inb.data[linkKey] ? getRecord(inb.data[linkKey]) : null;
  if (target?.deletedAt) return { action: 'skipped', reason: '연결된 자료가 삭제됨(담당자 삭제 — 다시 만들지 않음)' };

  if (!target) {
    const existing = findExisting(type, data, inb.id);
    if (existing) {
      link(existing.id, inb.id);
      updateRecord(inb.id, {}, { userId, action: 'auto-reflect', extra: { [linkKey]: existing.id, reflect: { state: '기존 자료 연결', type, id: existing.id, at: now(), reason: '같은 원문 URL 또는 제목의 기존 등록 자료' } } });
      return { action: 'linked', type, id: existing.id };
    }
    const rec = await createRecord(type, data, { userId, extra: { autoFrom: inb.id, autoHash: hash, autoContentHash: inb.data.contentHash || null, autoAt: now(), aiSuggestions: suggestionsOf(ai), aiBasedOn: ai ? ai.at : null } });
    link(rec.id, inb.id);
    if (inb.data.sourceId && getRecord(inb.data.sourceId)) link(rec.id, inb.data.sourceId);
    if (inb.data.lawChangeId && getRecord(inb.data.lawChangeId)) link(rec.id, inb.data.lawChangeId);
    updateRecord(inb.id, {}, { userId, action: 'auto-reflect', extra: { [linkKey]: rec.id, reflect: { state: '반영', type, id: rec.id, at: now(), infoTypes: type === 'info' ? data.infoTypes : ['중대재해 및 산업재해 사례'] } } });
    return { action: 'created', type, id: rec.id };
  }

  // 이미 반영된 자료: 담당자가 손대지 않은 초안이면 갱신, 아니면 재확인 표시만
  if (target.data.autoFrom !== inb.id) return { action: 'unchanged', type, id: target.id }; // 기존 자료에 연결만 된 경우
  if (target.data.autoHash === hash) return { action: 'unchanged', type, id: target.id };
  const untouched = target.data.draftState === AUTO_DRAFT && stable(type, pick(target.data, keys)) === target.data.autoHash;
  if (untouched) {
    updateRecord(target.id, data, { action: 'auto-reflect', extra: { autoHash: hash, autoContentHash: inb.data.contentHash || null, autoAt: now(), aiSuggestions: suggestionsOf(ai), aiBasedOn: ai ? ai.at : null } });
    return { action: 'updated', type, id: target.id };
  }
  const contentChanged = sourceChanged || (inb.data.contentHash && target.data.autoContentHash && inb.data.contentHash !== target.data.autoContentHash);
  if (contentChanged && !target.data.sourceStale) {
    updateRecord(target.id, { sourceStale: true }, { action: 'source-changed', extra: { autoContentHash: inb.data.contentHash || null } });
    return { action: 'stale', type, id: target.id };
  }
  return { action: 'unchanged', type, id: target.id };
}

// 담당자 확인: 초안 → 정식 등록
export function confirmDraft(rec, userId) {
  if (!rec || rec.data.draftState !== AUTO_DRAFT) return rec;
  return updateRecord(rec.id, { draftState: CONFIRMED, sourceStale: false }, { userId, action: 'confirm-draft' });
}

// ───────── 기존 수집 자료 소급 반영 ─────────
// 재분류 → 메뉴 반영 → 기존 AI 결과 연동 → 미분석 자료 대기열 등록 → 중복 확인 → 이력 기록. 시간 예산 안에서 나눠 처리(cursor).
export async function reflectAll({ budgetMs = 200000, userId = null, cursor = 0, queueAi = true } = {}) {
  const started = Date.now();
  const aiOn = aiStatus().enabled && getSettings().aiAutoEnabled !== false && getSettings().limits3?.autoAnalyze !== false;
  const items = allRecords({ type: 'inbox' }).filter((r) => r.id > (Number(cursor) || 0)).sort((a, b) => a.id - b.id);
  const counts = { total: items.length, created: 0, updated: 0, linked: 0, unchanged: 0, stale: 0, skipped: 0, queued: 0, failed: 0, info: 0, incident: 0 };
  const errors = []; let last = Number(cursor) || 0; let done = true; let n = 0;
  for (const inb of items) {
    if (Date.now() - started > budgetMs) { done = false; break; }
    try {
      // 분석되지 않은 관련 자료를 AI 대기열에 등록(이미지·제목만 있는 자료는 제외)
      const d = inb.data;
      if (queueAi && aiOn && d.aiStatus === '미대상' && d.relevance !== '낮음' && d.status !== '제외' && !d.imageOnly && !d.titleOnly && !inb.demo) {
        updateRecord(inb.id, { aiStatus: '대기' }, { userId, action: 'auto-reflect' });
        counts.queued++;
      }
      const r = await reflectInbox(inb, { userId });
      counts[r.action] = (counts[r.action] || 0) + 1;
      if (r.type && ['created', 'updated', 'linked'].includes(r.action)) counts[r.type]++;
    } catch (e) {
      counts.failed++; errors.push({ id: inb.id, error: String(e.message).slice(0, 200) });
    }
    last = inb.id; n++;
    if (n % 40 === 0) await commit();
  }
  await commit();
  const run = { at: now(), by: userId, cursorFrom: Number(cursor) || 0, cursorTo: last, done, elapsedMs: Date.now() - started, ...counts, errors: errors.slice(0, 20) };
  await fdb().collection('reflect_runs').add(run).catch(() => {});
  await fdb().doc('meta/reflect').set({ lastRunAt: run.at, lastRun: run, version: REFLECT_VERSION, ...(done ? { doneAt: run.at } : {}) }, { merge: true }).catch(() => {});
  return { ...run, cursor: done ? null : last };
}
export const REFLECT_VERSION = 1;

export async function reflectRuns(limit = 20) {
  const snap = await fdb().collection('reflect_runs').orderBy('at', 'desc').limit(limit).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// 최초 1회 자동 소급 반영(정기 작업에서 호출) — 완료 후에는 새 자료만 수집 시점에 반영된다
export async function ensureReflected({ budgetMs = 60000 } = {}) {
  const s = await fdb().doc('meta/reflect').get();
  const m = s.exists ? s.data() : {};
  if (m.version >= REFLECT_VERSION && m.doneAt) return { skipped: true };
  const r = await reflectAll({ budgetMs, cursor: m.pendingCursor || 0 });
  await fdb().doc('meta/reflect').set({ pendingCursor: r.cursor || 0 }, { merge: true });
  return r;
}
