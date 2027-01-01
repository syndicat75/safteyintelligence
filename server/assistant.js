// 3-7 안전보건 AI 업무비서 (서버)
// - 검색: 메모리에 있는 자료를 권한(canSee) 필터 후 키워드·메타데이터로 검색 → Firestore 추가 읽기 없음(기존 월간 보고서만 짧게 캐시)
// - 답변: 규칙 기반 7단 답변(등록 자료만). AI 초안은 사용자가 요청할 때만, 상위 일부 발췌만 전송
//   · 기본은 공개 자료(법령·고시·해석·판례·재해사례·기술지침)만 전송, 사내 자료는 관리자가 허용한 경우에만(민감 문서는 항상 제외)
//   · 자료는 <자료> 태그 안 데이터로만 취급(지시문 무시), 근거 표시 없는 문장·자료에 없는 조문 번호·날짜 문장은 버림
// - 실행: 즐겨찾기(개인), 자료실 저장·후속조치 초안·보고서 메모 추가·교육 주제 등록은 사용자 확인(confirm) 후에만.
//   AI·업무비서는 업무를 승인하거나 사업장·담당자에게 배정하지 않는다.
import { findLocations } from '../shared/docFormats.js';
import { fileText } from './doctext.js';
import { fdb } from './firebase.js';
import { allRecords, getRecord, createRecord, link, commit, getSettings, setSettings, now, stateStamp, allFilesMeta } from './store.js';
import { canSee, isSiteUser } from './access.js';
import { aiJson, aiGate, AI_RULES } from './ai3.js';
import { artNums, topicRecommendations } from './ppt.js';
import { appendReportNote, loadContent } from './execreport.js';
import { kstToday, kstDateOf, titleOf } from '../shared/schema.js';
import { computeStats } from '../shared/execreport.js';
import { unknownLaws, ASSISTANT_PROMPT_VER, qualityStats } from '../shared/citeCheck.js';
import { EVIDENCE, factProblems, overlap, GENERIC_RE, dupKey, evidenceCounts } from '../shared/evidence.js';
import { resolveDomain } from '../shared/assistantDomains.js';
import { FOLLOW_RE, followQuestion } from '../shared/workMemory.js';
import { memoryContext, memoryForAi, touchMemory, continuity } from './memory.js';
import { findTaskDuplicates } from './followup.js';
import {
  SOURCES, SOURCE, PUBLIC_SOURCES, ANSWER_PARTS, EXAMPLES, parseQuestion, parsedForClient, searchRecords, searchWithFallback, hitView, ruleAnswer, recordText, answerText, RE_INJECT, addDaysS, effDates,
} from '../shared/assistant.js';

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const err = (status, msg) => Object.assign(new Error(msg), { status, expose: true });
const clip = (v, n = 200) => String(v ?? '').replace(/\r/g, '').slice(0, n);
export const assistantSettings = () => ({ sendInternal: false, ...(getSettings().assistant || {}) });
const AI_TYPES_PUBLIC = new Set(['law', 'law_change', 'info', 'incident', 'criteria']);

// 검색 텍스트 캐시(자료 id + 수정시각)
const TX = new Map();
const txOf = (r) => {
  const k = `${r.type}:${r.id}`; const c = TX.get(k);
  if (c && c.u === r.updatedAt) return c.tx;
  const tx = recordText(r); TX.set(k, { u: r.updatedAt, tx }); if (TX.size > 20000) TX.clear();
  return tx;
};

// 기존 월간 보고서(Firestore reports) — 제목·섹션 글만, 보고서 변경 번호 기준 캐시
let LEGACY = { rev: -1, at: 0, list: [] };
async function legacyReports() {
  const rev = stateStamp().reportsRev;
  if (LEGACY.rev === rev && Date.now() - LEGACY.at < 10 * 60 * 1000) return LEGACY.list;
  const snap = await fdb().collection('reports').get();
  const list = snap.docs.map((d) => {
    const r = d.data(); const body = (r.sections || []).map((s) => `${s.title || ''}\n${typeof s.body === 'string' ? s.body : s.text || ''}`).join('\n').slice(0, 20000);
    return { id: Number(d.id), type: 'report', code: `월간 보고서 ${r.ym}`, createdAt: r.created_at, updatedAt: r.updated_at, data: { title: r.title || `${r.ym} 월간 보고서`, ym: r.ym, status: r.status === 'final' ? '확정' : '작성 중', body } };
  });
  LEGACY = { rev, at: Date.now(), list };
  return list;
}

async function visibleRecords(user, wantReports) {
  const recs = allRecords().filter((r) => canSee(user, r));
  if (wantReports && !isSiteUser(user)) recs.push(...(await legacyReports()));
  return recs;
}

function freshness(recs) {
  const pub = recs.filter((r) => !r.demo && ['info', 'law_change', 'incident'].includes(r.type));
  const last = pub.map((r) => kstDateOf(r.createdAt)).filter(Boolean).sort().pop();
  const chk = recs.filter((r) => r.type === 'law' && r.data.lastCheckedAt).map((r) => String(r.data.lastCheckedAt).slice(0, 10)).sort().pop();
  if (!last && !chk) return '수집·등록된 공개 자료가 없어 최신성을 확인할 수 없습니다 — 공식 원문을 직접 확인하세요.';
  return `자료 최신성: 공개 자료 최근 등록일 ${last || '없음'}${chk ? `, 법령 원문 최근 자동 확인 ${chk}` : ', 법령 원문 자동 확인 기록 없음'}(한국 표준시). 이후 공포·개정·발생한 내용은 반영되지 않았을 수 있습니다.`;
}

// 의도별 추가 계산(규칙)
async function extras(parsed, recs, views, hitRecs, user) {
  const ex = { core: [], stats: [], topics: [] };
  const today = kstToday();
  const nonDemo = recs.filter((r) => !r.demo && !r.deletedAt);
  const by = new Map(); for (const r of nonDemo) (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r);
  const ctx = { list: (t) => by.get(t) || [], get: (id) => { const r = getRecord(id); return r && !r.deletedAt && canSee(user, r) ? r : null; }, demoCount: () => 0, today };
  if (parsed.intents.has('rate_compare')) {
    const ms = `${today.slice(0, 7)}-01`; const prevS = `${addDaysS(ms, -1).slice(0, 7)}-01`; const prevE = addDaysS(ms, -1);
    const cur = computeStats(ctx, { from: ms, to: today }, ['tasks_assigned', 'tasks_done', 'tasks_overdue', 'site_rate']);
    const prv = computeStats(ctx, { from: prevS, to: prevE }, ['tasks_assigned', 'tasks_done']);
    const v = (s) => (s.value === null || s.value === undefined ? '데이터 없음' : `${s.value}${s.unit}`);
    ex.core.push({ text: `업무·개선조치(사업장 배정 업무 포함) — 이번 달(${ms}~${today}, 진행 중 기간): 배정 ${v(cur.tasks_assigned)}, 완료 ${v(cur.tasks_done)}, 기한 초과 ${v(cur.tasks_overdue)}` });
    ex.core.push({ text: `지난달(${prevS}~${prevE}): 배정 ${v(prv.tasks_assigned)}, 완료 ${v(prv.tasks_done)}` });
    ex.core.push({ text: `현재 사업장 이행률(작성 시점 현황): ${v(cur.site_rate)} — 산식: 최종 완료 ÷ (대상 − 해당 없음 승인 − 취소)` });
    // 지난달 시점 이행률은 확정된 월간 경영진 보고서가 있을 때만 비교
    const fin = allRecords({ type: 'execreport' }).filter((r) => !r.deletedAt && r.data.status === '확정' && r.data.kind === '월간 업무보고' && r.data.periodFrom === prevS).sort((a, b) => (b.data.version || 1) - (a.data.version || 1))[0];
    let prevRate = null;
    if (fin) { const c = await loadContent(fin); prevRate = c?.stats?.site_rate?.value ?? null; }
    if (prevRate !== null && cur.site_rate.value !== null) ex.core.push({ text: `지난달 확정 보고서(${fin.code}) 기준 이행률 ${prevRate}% → 현재 ${cur.site_rate.value}% (차이 ${Math.round((cur.site_rate.value - prevRate) * 10) / 10}%p)`, refs: [] });
    else ex.core.push({ text: '지난달 시점의 이행률은 확정된 지난달 월간 경영진 보고서가 없어 비교할 수 없습니다(과거 시점 이행률을 추정하지 않음).' });
  }
  if (parsed.intents.has('open_tasks')) {
    const open = hitRecs.filter((r) => r.type === 'task');
    const g = {};
    for (const t of open) { const s = t.data.site ? (getRecord(t.data.site) ? titleOf(getRecord(t.data.site)) : `사업장 ${t.data.site}`) : '본사·공통(사업장 미지정)'; (g[s] ||= { n: 0, over: 0 }); g[s].n++; if (t.data.dueAt && t.data.dueAt < today) g[s].over++; }
    const keys = Object.keys(g).sort();
    if (keys.length) ex.core.push({ text: `완료되지 않은 업무 ${open.length}건(상위 표시 기준) — ${keys.map((k) => `${k} ${g[k].n}건${g[k].over ? `(기한 초과 ${g[k].over})` : ''}`).join(', ')}` });
  }
  if (parsed.intents.has('edu_topic') && !isSiteUser(user)) {
    ex.topics = topicRecommendations();
    ex.core.push({ text: ex.topics.length ? `교육 주제 후보 ${ex.topics.length}건(규칙 기반: 법령 시행·최근 재해·반복 유형·계절·위험성평가·심사 미흡·연간계획·업종·갱신 필요). 상위 5건은 '권장 후속조치'에 표시.` : '등록 자료로 만든 교육 주제 후보가 없습니다.' });
  }
  return ex;
}

async function runSearch(user, body) {
  const asked = clip(body.question, 500).trim();
  if (asked.length < 2) throw err(400, '질문을 입력하세요.');
  // 5.5-F 이어서 질문: 내 질문 기록의 앞 질문과, 짧거나 '그럼·그 중' 등으로 시작하는 후속 질문을 합쳐 해석
  let follow = null;
  if (body.followOf) {
    const prev = await histCol(user.uid).doc(String(body.followOf).replace(/[^\w-]/g, '').slice(0, 60) || '-').get().catch(() => null);
    if (prev?.exists) { const merged = FOLLOW_RE.test(asked) || asked.split(/\s+/).length <= 3; follow = { id: prev.id, from: String(prev.data().question || ''), asked, merged }; }
  }
  const q = follow?.merged ? clip(followQuestion(follow.from, asked), 500) : asked;
  const today = kstToday();
  const parsed = parseQuestion(q, today);
  const domain = resolveDomain(q, body.domain); // 5-C 분야(직접 고른 경우만 검색 범위 적용)
  let srcs = Array.isArray(body.sources) ? body.sources.filter((s) => SOURCE[s]) : [];
  if (!srcs.length && !domain.auto) srcs = domain.sources.filter((s) => SOURCE[s]);
  const wantReports = (srcs.length ? srcs : [...parsed.sources]).includes('reports') || (!srcs.length && !parsed.sources.size);
  const recs = await visibleRecords(user, wantReports);
  const opts = { sources: srcs, today, limit: Math.min(50, Math.max(5, Number(body.limit) || 20)), includeDemo: !!body.includeDemo, industries: Array.isArray(body.industries) ? body.industries.slice(0, 4) : null, from: /^\d{4}-\d{2}-\d{2}$/.test(body.from || '') ? body.from : null, to: /^\d{4}-\d{2}-\d{2}$/.test(body.to || '') ? body.to : null, txOf };
  if(srcs.length)parsed.sources=new Set(srcs);
  if(opts.industries?.length)parsed.industries=opts.industries;
  if(opts.from||opts.to){parsed.range={from:opts.from||'0000-01-01',to:opts.to||'9999-12-31'};parsed.rangeLabel='직접 선택'}
  opts.offset=Math.max(0,Math.floor(Number(body.offset)||0));
  const res = searchWithFallback(recs, parsed, opts); // 5.5-D 추정 유형 0건이면 전체 유형
  const hitRecs = res.hits.map((h) => h.r);
  const getRec = (id) => { const x = getRecord(id); return x && !x.deletedAt && canSee(user, x) ? x : null; };
  const views = res.hits.map((h, i) => hitView(h, i+opts.offset, { txOf, getRec }));
  // 5-P 사내 문서는 이미 추출한 본문에서 질문 낱말 위치를 찾아 붙인다(상위 5건, 새 추출 없음)
  for (const v of views.filter((x) => x.type === 'regdoc').slice(0, 5)) {
    const f = allFilesMeta().filter((x) => Number(x.record_id) === v.id && !x.deleted && x.extract?.chars).sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))[0];
    if (!f) { v.locations = []; v.locationNote = '본문 추출 전 — 문서 화면에서 텍스트 추출 후 위치 확인 가능'; continue; }
    try { v.locations = findLocations((await fileText(f.id)).units, parsed.terms); v.locationNote = v.locations.length ? `${f.original_name}` : '본문에서 질문 낱말을 찾지 못함'; } catch { v.locations = []; v.locationNote = '본문을 읽지 못함'; }
  }
  const ex = await extras(parsed, recs, views, hitRecs, user);
  const answer = ruleAnswer(q, parsed, views, hitRecs, { ...ex, getRec, freshness: freshness(recs), demoSkipped: res.demoSkipped, total: res.total, widened: res.widened, scopeNote: isSiteUser(user) ? '사업장 담당자 권한: 공개 자료와 내 사업장 자료만 검색했습니다.' : '' }, today);
  return { q, today, parsed, res, hitRecs, views, answer, topics: ex.topics.slice(0, 10), domain, follow };
}

// AI로 보낼 수 있는 자료인가(기본: 공개 자료만)
// '민감(AI 전송 안 함)' 등급은 어떤 설정에서도 AI로 보내지 않는다(저장값이 '민감'으로 시작하는지 확인).
const isSensitive = (d) => String(d?.security || '').startsWith('민감');
export function sendable(rec, view, cfg) {
  if (rec.type === 'report') return cfg.sendInternal;
  if (rec.type === 'regdoc' && isSensitive(rec.data)) return false;
  if (rec.type === 'docimpact' || rec.type === 'docdraft') { const doc = getRecord(rec.data.regdocId); if (isSensitive(doc?.data)) return false; }
  if (AI_TYPES_PUBLIC.has(rec.type) && view.sources.some((s) => PUBLIC_SOURCES.has(s))) return true;
  return !!cfg.sendInternal;
}
const neutral = (s) => String(s || '').replace(/<\s*\/?\s*(자료|system|instruction)[^>]*>/gi, '〈자료 태그 제거〉');
const DATE_RE = /(\d{4})\s*[-.년]\s*(\d{1,2})\s*[-.월]\s*(\d{1,2})/g;
const datesIn = (t) => [...String(t || '').matchAll(DATE_RE)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`);

// AI 초안 문장 검증(규칙). 근거 표시·조문·날짜·법령명·지시문(기존) + 5.5-D 수치·통계·폐지/연혁·입법예고·시행 예정·
// 추정 원인·신뢰도 표현·중복·근거와 무관한 문장·일반적 문장. 통과한 문장에는 근거 상태(AI 분석 및 해석 등)를 붙인다.
// opts.metaMap: 근거 번호 → { type, lawStatus, effDates, causeStatus, hasEstimated }, opts.question: 질문(관련성 표시용)
const AI_EV = { core: ['ai'], detail: ['ai'], company: ['ai'], followups: ['ai', 'practice'], needsCheck: ['check'] };
const YM_RE = /(\d{4})\s*년\s*(\d{1,2})\s*월(?!\s*\d)/g;
export function validateAiAnswer(data, sentMap, { metaMap = new Map(), question = '', today = kstToday() } = {}) {
  const out = {}; let dropped = 0; const reasons = []; const seen = new Set();
  const allSrc = [...sentMap.values()].join('\n');
  const drop = (why) => { dropped++; reasons.push(why); return null; };
  const okLine = (x, { needRefs = true, part = '' } = {}) => {
    const text = clip(typeof x === 'string' ? x : x?.text, 600).replace(/https?:\/\/\S+/g, '').trim();
    if (!text) return null;
    const refs = (Array.isArray(x?.refs) ? x.refs : []).map((r) => String(r).trim().toUpperCase()).filter((r) => sentMap.has(r)).slice(0, 6);
    if (needRefs && !refs.length) return drop('근거 표시 없음');
    const src = refs.map((r) => sentMap.get(r)).join('\n') || allSrc;
    const arts = new Set(artNums(src));
    if (artNums(text).some((a) => !arts.has(a))) return drop('자료에 없는 조문 번호');
    const ds = new Set(datesIn(src));
    if (datesIn(text).some((d) => !ds.has(d))) return drop('자료에 없는 날짜');
    const yms = new Set([...ds].map((d) => d.slice(0, 7)));
    if ([...text.matchAll(YM_RE)].some((m) => !yms.has(`${m[1]}-${m[2].padStart(2, '0')}`) && !new RegExp(`${m[1]}\\s*년\\s*0?${Number(m[2])}\\s*월`).test(src))) return drop('자료에 없는 날짜');
    if (unknownLaws(text, src).length) return drop('자료에 없는 법령명');
    if (RE_INJECT.test(text)) return drop('지시문 형태');
    const metas = (refs.length ? refs : [...sentMap.keys()]).map((r) => metaMap.get(r)).filter(Boolean);
    const fp = factProblems(text, src, refs.length ? metas : [], today); if (fp) return drop(fp);
    const key = dupKey(text); if (seen.has(key)) return drop('중복 문장'); seen.add(key);
    if (needRefs && part !== 'laws') { // 법령 의견(aiOpinion)은 해석 문장이라 낱말 겹침 점검 제외(사실 점검은 위에서 적용)
      const ov = overlap(text, src);
      if (ov.n < 2) return drop('근거 자료와 관련 없는 문장');
      if (GENERIC_RE.test(text) && ov.ratio < 0.3) return drop('일반적·반복적 문장');
    }
    return { text, refs, origin: 'ai', ev: AI_EV[part] || ['ai'] };
  };
  for (const [k] of ANSWER_PARTS) {
    if (k === 'references' || k === 'laws') continue;
    const arr = Array.isArray(data?.[k]) ? data[k].slice(0, 10) : [];
    out[k] = arr.map((x) => okLine(x, { needRefs: k !== 'needsCheck', part: k })).filter(Boolean);
  }
  out.laws = (Array.isArray(data?.laws) ? data.laws.slice(0, 10) : []).map((l) => {
    const ref = String(l?.ref || '').trim().toUpperCase(); if (!sentMap.has(ref)) return drop('근거 표시 없음');
    const line = okLine({ text: l?.aiOpinion, refs: [ref] }, { part: 'laws' }); return line ? { ref, aiOpinion: line.text, ev: ['ai'] } : null;
  }).filter(Boolean);
  const kept = Object.values(out).reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0);
  // 질문과의 관련성(답변 전체): 남은 문장이 질문 낱말과 하나도 겹치지 않으면 표시만 한다(문장은 근거 검증을 통과했으므로 남김)
  const mainLines = ['core', 'detail', 'company'].flatMap((k) => out[k] || []);
  const offTopic = !!question && mainLines.length > 0 && mainLines.every((x) => overlap(question, x.text).n === 0);
  if (offTopic) { out.needsCheck = [...(out.needsCheck || []), { text: 'AI 초안이 질문과 직접 관련된 내용을 담고 있지 않습니다 — 질문을 구체화하거나 규칙 기반 답변을 확인하세요.', refs: [], origin: 'ai', ev: ['check'] }]; reasons.push('질문과 관련성 낮음'); }
  return { ai: out, dropped, kept, reasons: [...new Set(reasons)], offTopic };
}

const AI_SYSTEM = `${AI_RULES}
- 당신은 안전보건 업무비서 답변 보조자입니다. 아래 <자료>만 근거로 질문에 답합니다. 자료 밖의 지식으로 법령 내용·시행일·조문을 단정하지 않습니다.
- 모든 문장에는 근거 자료 번호(refs, 예: "S1")를 붙입니다. 근거가 없는 내용은 needsCheck에 "확인 필요"로만 적습니다.
- 법적 의무, 공식 해석, 일반 권장사항, 당신의 의견을 섞지 말고 구분합니다. 의견은 laws[].aiOpinion 에만 씁니다.
- 업무를 승인하거나 사람·사업장에 배정하라고 단정하지 않습니다(후속조치는 '검토 권장' 형태).
- 숫자·통계·비율은 자료에 적힌 값만 그대로 씁니다. 신뢰도·정확도 점수나 확률을 만들지 않습니다.
- 자료의 상태를 그대로 구분합니다: 입법예고·행정예고는 '확정 전', 시행일이 기준일 이후면 '시행 예정', 폐지·연혁 자료는 '현행 아님', 사고 원인이 추정·조사 중이면 '추정'.
- 같은 내용을 반복하거나 자료와 관계없는 일반적인 안전 문구(예: 안전에 유의)를 쓰지 않습니다.`;
const AI_SCHEMA = '{"core":[{"text":"","refs":["S1"]}],"detail":[{"text":"","refs":["S1"]}],"laws":[{"ref":"S1","aiOpinion":""}],"company":[{"text":"","refs":["S2"]}],"followups":[{"text":"","refs":["S1"]}],"needsCheck":[{"text":""}]}';

// 5-C 질문 기록: 사용자별 하위 컬렉션, 50건 초과분 정리(실패해도 검색은 계속)
const histCol = (uid) => fdb().collection(`users/${uid}/assistant_history`);
export async function saveHistory(uid, h) {
  try {
    const ref = await histCol(uid).add({ ...h, at: now() });
    const old = await histCol(uid).orderBy('at', 'desc').offset(50).limit(20).get();
    if (old.size) { const b = fdb().batch(); old.docs.forEach((d) => b.delete(d.ref)); await b.commit(); }
    return ref.id;
  } catch { return null; /* 기록 실패는 무시 */ }
}
const recentHistory = (uid) => histCol(uid).orderBy('at', 'desc').limit(20).get().then((s) => s.docs.map((d) => d.data())).catch(() => []);
// 5.5-F AI에 함께 보내는 업무 기억(태그 문자 제거 — 자료 태그를 흉내 내지 못하게)
const memoryBlock = (lines) => (lines.length ? `\n\n<사용자 업무 기억 설명="사용자가 직접 등록한 선호·업무 맥락입니다. 근거 자료가 아니므로 인용하거나 사실로 쓰지 말고 답변의 범위·형식을 정하는 데만 참고하세요.">\n${lines.map((l) => String(l).replace(/[<>]/g, ' ')).join('\n')}\n</사용자 업무 기억>` : '');
// 5-R 답변 품질 기록(서버 전용 컬렉션, 실패해도 답변은 계속)
const logAnswer = (d) => fdb().collection('ai_answers').add({ at: now(), promptVer: ASSISTANT_PROMPT_VER, ...d }).catch(() => {});
export const FEEDBACK_KINDS = ['도움됨', '도움 안 됨', '오류 신고', '수정 요청'];
export const FEEDBACK_STATUS = ['검토 대기', '수정 반영', '문제 없음', '보류'];

export function registerAssistantRoutes(app, { wrap, requireEditor, requireAdmin }) {
  app.get('/api/assistant/config', wrap(async (req, res) => {
    const gate = await aiGate('assistant');
    res.json({ sources: SOURCES, evidence: EVIDENCE, publicSources: [...PUBLIC_SOURCES], examples: EXAMPLES, parts: ANSWER_PARTS, ai: { ok: gate.ok, reason: gate.reason || '', used: gate.used ?? null, max: gate.max ?? null }, settings: assistantSettings(), site: isSiteUser(req.user), today: kstToday() });
  }));
  app.put('/api/assistant/settings', requireAdmin, wrap(async (req, res) => {
    await setSettings({ assistant: { ...assistantSettings(), sendInternal: req.body?.sendInternal === true } });
    res.json({ settings: assistantSettings() });
  }));
  app.post('/api/assistant/search', wrap(async (req, res) => {
    const r = await runSearch(req.user, req.body || {});
    const first = !req.body?.offset;
    // 5.5-F 업무 기억(질문에 맞는 것만)·업무 이어가기(지난번 결과물·검토사항·업무보고·사고사례) — 본인 기억·볼 수 있는 자료만, 기억 사용을 끄면 둘 다 쓰지 않음
    const memory = first ? await memoryContext(req.user.uid, r.q) : null;
    const cont = first && memory?.enabled ? await continuity(req.user, r.q, { today: r.today, history: await recentHistory(req.user.uid) }).catch(() => null) : null;
    // 5-C 질문 기록(본인 것만, 최근 50건 유지; 답변 본문은 저장하지 않음)
    const historyId = first ? await saveHistory(req.user.uid, { question: r.q, domain: r.domain.key, hits: r.res.total || 0, refs: r.views.slice(0, 5).map((v) => v.ref), ids: r.views.slice(0, 5).map((v) => v.id).filter((x) => Number.isFinite(x)), ...(r.follow ? { followOf: r.follow.id } : {}) }) : null;
    if (memory?.used?.length) await touchMemory(req.user.uid, memory.used.map((m) => m.id));
    res.json({ domain: { key: r.domain.key, label: r.domain.label, auto: r.domain.auto, checks: r.domain.checks, alternatives: r.domain.alternatives || [] }, question: r.q, asOf: r.today, parsed: parsedForClient(r.parsed), counts:r.res.counts,total: r.res.total, scanned: r.res.scanned, demoSkipped: r.res.demoSkipped, hits: r.views, answer: r.answer, evidence: evidenceCounts(r.answer), topics: r.topics, text: answerText(r.q, r.answer, { asOf: r.today }), mode: 'rule', memory, continuity: cont, historyId, follow: r.follow });
  }));
  // AI 답변 초안(요청 시만) — 상위 일부 발췌만 전송
  app.post('/api/assistant/ai', wrap(async (req, res) => {
    const r = await runSearch(req.user, req.body || {});
    if (!r.views.length) return bad(res, '근거 자료가 검색되지 않아 AI 답변을 만들지 않습니다.', 409);
    const cfg = assistantSettings();
    const pick = []; let skippedInternal = 0;
    r.views.forEach((v, i) => { if (pick.length >= 8) return; if (sendable(r.hitRecs[i], v, cfg)) pick.push([v, r.hitRecs[i]]); else skippedInternal++; });
    if (!pick.length) return bad(res, `검색된 자료가 모두 사내 자료라 AI로 보내지 않았습니다(관리자 설정 '사내 자료 AI 전송' 꺼짐). 규칙 기반 답변을 확인하세요.`, 409);
    const sentMap = new Map(); const metaMap = new Map();
    const blocks = pick.map(([v, rec]) => {
      const tx = txOf(rec);
      const body = neutral(`${tx.body}`.replace(/\s+/g, ' ').slice(0, 700));
      sentMap.set(v.ref, `${v.title}\n${body}`);
      metaMap.set(v.ref, { type: rec.type, lawStatus: rec.data.lawStatus || '', effDates: effDates(rec), causeStatus: rec.data.causeStatus || '', hasEstimated: !!rec.data.estimatedCause });
      return `<자료 id="${v.ref}" 구분="${v.sourceLabels.join('/')}" 날짜="${v.date}" 상태="${v.draft ? '검토 전 초안' : '등록 자료'}">\n제목: ${neutral(v.title)}\n${body}\n</자료>`;
    });
    // 5.5-F 업무 기억: 선호·관심은 보내고, 업무 내용 기억은 '사내 자료 AI 전송'이 켜진 경우만(가림 처리는 aiJson)
    const mem = await memoryContext(req.user.uid, r.q); const mf = memoryForAi(mem, { sendInternal: cfg.sendInternal });
    const input = `기준일(한국 표준시): ${r.today}\n질문 분야: ${r.domain.label}\n질문: ${neutral(r.q)}${memoryBlock(mf.lines)}\n\n${blocks.join('\n\n')}`;
    let out;
    try { out = await aiJson({ kind: 'assistant', system: AI_SYSTEM, input, schema: AI_SCHEMA }); } catch (e) {
      logAnswer({ failed: true, reason: e.expose ? e.message.slice(0, 80) : '호출 실패' });
      if (e.availableAt) return res.status(e.status || 429).json({ error: e.message, availableAt: e.availableAt }); // 5.5-C 다음 사용 가능 시점
      return bad(res, e.expose ? e.message : 'AI 호출에 실패했습니다.', e.status || 502);
    }
    const v = validateAiAnswer(out.data, sentMap, { metaMap, question: r.q, today: r.today });
    // 5-R 답변 기록(개인정보 없음: 질문 원문·사용자 저장 안 함, 근거 번호·검증 결과만)
    logAnswer({ kept: v.kept, dropped: v.dropped, reasons: v.reasons, cached: !!out.cached, model: out.model || '', sources: pick.map(([x]) => x.code).slice(0, 8) });
    if (mf.used.length) await touchMemory(req.user.uid, mf.used.filter((m) => m.sentToAi).map((m) => m.id));
    res.json({ memory: { enabled: mem.enabled, used: mf.used, count: mem.count }, follow: r.follow, ai: v.ai, dropped: v.dropped, kept: v.kept, dropReasons: v.reasons, offTopic: v.offTopic, evidence: evidenceCounts(r.answer, v.ai), promptVer: ASSISTANT_PROMPT_VER, sent: pick.map(([x]) => ({ ref: x.ref, code: x.code, title: x.title })), notSent: skippedInternal, sentChars: input.length, model: out.model, cached: !!out.cached, at: out.at, inputCut: !!out.inputCut, text: answerText(r.q, r.answer, { asOf: r.today, ai: v.ai }) });
  }));

  // ───────── 즐겨찾기(개인) ─────────
  const favCol = (uid) => fdb().collection(`users/${uid}/assistant_favs`);
  app.get('/api/assistant/favorites', wrap(async (req, res) => {
    const snap = await favCol(req.user.uid).orderBy('savedAt', 'desc').limit(100).get();
    res.json({ favorites: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  }));
  app.post('/api/assistant/favorites', wrap(async (req, res) => {
    const b = req.body || {}; const q = clip(b.question, 500).trim(); if (!q) return bad(res, '질문이 없습니다.');
    const cnt = await favCol(req.user.uid).count().get().then((s) => s.data().count).catch(() => 0);
    if (cnt >= 200) return bad(res, '즐겨찾기는 200개까지 저장됩니다. 오래된 항목을 지우세요.', 409);
    const refs = (Array.isArray(b.refIds) ? b.refIds : []).map(Number).map((id) => getRecord(id)).filter((r) => r && canSee(req.user, r)).slice(0, 30).map((r) => ({ id: r.id, code: r.code, title: titleOf(r), type: r.type }));
    const ref = await favCol(req.user.uid).add({ question: q, text: clip(b.text, 20000), refs, includesAi: !!b.includesAi, savedAt: now() });
    res.json({ id: ref.id });
  }));
  app.delete('/api/assistant/favorites/:id', wrap(async (req, res) => {
    await favCol(req.user.uid).doc(String(req.params.id).replace(/[^\w-]/g, '')).delete(); res.json({ ok: true });
  }));

  // ───────── 5-C 질문 기록(본인) ─────────
  app.get('/api/assistant/history', wrap(async (req, res) => {
    const snap = await histCol(req.user.uid).orderBy('at', 'desc').limit(50).get().catch(() => ({ docs: [] }));
    res.json({ history: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  }));
  app.delete('/api/assistant/history', wrap(async (req, res) => {
    const snap = await histCol(req.user.uid).limit(500).get(); const b = fdb().batch(); snap.docs.forEach((d) => b.delete(d.ref)); await b.commit(); res.json({ ok: true, deleted: snap.size });
  }));

  // ───────── 5-R 답변 평가·오류 신고(본인 기록, 관리자 검토) ─────────
  app.post('/api/assistant/feedback', wrap(async (req, res) => {
    const b = req.body || {};
    const kind = FEEDBACK_KINDS.includes(b.kind) ? b.kind : null; if (!kind) return bad(res, '평가 종류가 올바르지 않습니다.');
    const question = clip(b.question, 300).trim(); if (!question) return bad(res, '질문이 없습니다.');
    const refs = (Array.isArray(b.refIds) ? b.refIds : []).map(Number).map((id) => getRecord(id)).filter((r) => r && canSee(req.user, r)).slice(0, 10).map((r) => r.code);
    const ref = await fdb().collection('ai_feedback').add({
      kind, question, note: clip(b.note, 1000), part: clip(b.part, 40), refs, withAi: !!b.withAi, model: clip(b.model, 60), promptVer: ASSISTANT_PROMPT_VER,
      uid: req.user.uid, status: kind === '도움됨' ? '문제 없음' : '검토 대기', at: now(),
    });
    res.json({ id: ref.id });
  }));
  app.get('/api/admin/ai-quality', requireAdmin, wrap(async (req, res) => {
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const [a, f] = await Promise.all([
      fdb().collection('ai_answers').where('at', '>=', since).limit(2000).get(),
      fdb().collection('ai_feedback').orderBy('at', 'desc').limit(300).get(),
    ]);
    const answers = a.docs.map((d) => d.data()); const feedback = f.docs.map((d) => ({ id: d.id, ...d.data() }));
    // 관리자 화면에는 작성자 계정 대신 '작성자 있음'만 표시(개인 식별 최소화)
    res.json({ days: 30, stats: qualityStats(answers, feedback), kinds: FEEDBACK_KINDS, statuses: FEEDBACK_STATUS,
      review: feedback.filter((x) => x.kind !== '도움됨').slice(0, 100).map(({ uid, ...x }) => ({ ...x, mine: uid === req.user.uid })) });
  }));
  app.patch('/api/admin/ai-quality/:id', requireAdmin, wrap(async (req, res) => {
    const st = req.body?.status; if (!FEEDBACK_STATUS.includes(st)) return bad(res, '상태가 올바르지 않습니다.');
    const ref = fdb().collection('ai_feedback').doc(String(req.params.id).replace(/[^\w-]/g, ''));
    const doc = await ref.get(); if (!doc.exists) return bad(res, '평가 기록을 찾을 수 없습니다.', 404);
    const hist = Array.isArray(doc.data().history) ? doc.data().history.slice(-19) : [];
    await ref.update({ status: st, resolution: clip(req.body?.resolution, 1000), reviewedAt: now(), history: [...hist, { at: now(), status: st, by: req.user.name || '관리자' }] });
    res.json({ ok: true });
  }));

  // ───────── 사용자 확인 후 실행(편집 권한) ─────────
  const checkConfirm = (req, res) => {
    const b = req.body || {};
    if (b.confirm !== true) { bad(res, '사용자 확인(confirm)이 필요합니다.'); return null; }
    if (b.includesAi && b.confirmAi !== true) { bad(res, 'AI 초안(검토 전) 내용이 포함되어 있습니다. 내용을 확인했다는 표시가 필요합니다.', 409); return null; }
    const refs = (Array.isArray(b.refIds) ? b.refIds : []).map(Number).map((id) => getRecord(id)).filter((r) => r && !r.deletedAt && canSee(req.user, r)).slice(0, 30);
    return { b, refs, note: b.includesAi ? 'AI 업무비서 답변(AI 초안 포함, 검토 전)' : 'AI 업무비서 답변(등록 자료 규칙 정리)' };
  };
  const linkAll = (id, refs) => { for (const r of refs) if (r.id !== id) link(id, r.id); };

  app.post('/api/assistant/save-doc', requireEditor, wrap(async (req, res) => {
    const c = checkConfirm(req, res); if (!c) return;
    const q = clip(c.b.question, 200).trim(); const text = clip(c.b.text, 20000).trim();
    if (!q || !text) return bad(res, '저장할 질문·답변이 없습니다.');
    const rec = await createRecord('doc', { title: clip(c.b.title, 120).trim() || `AI 업무비서 답변 — ${clip(q, 80)}`, category: '사내 업무 참고자료', version: 'v1.0', isLatest: true, inUse: true, tags: ['AI 업무비서', c.b.includesAi ? 'AI 초안(검토 전)' : '규칙 기반 정리'], description: `${c.note} · 저장일 ${kstToday()}\n공식 해석이 아닙니다. 근거 자료를 확인하세요.\n\n${text}` }, { userId: req.user.uid });
    linkAll(rec.id, c.refs); await commit();
    res.json({ record: getRecord(rec.id) });
  }));
  app.post('/api/assistant/task-draft', requireEditor, wrap(async (req, res) => {
    const c = checkConfirm(req, res); if (!c) return;
    const title = clip(c.b.title, 120).trim(); if (!title) return bad(res, '업무명을 입력하세요.');
    if (!c.b.force) { const td = findTaskDuplicates({ title }); if (td.length) return res.status(409).json({ error: '같은 업무가 이미 처리 중입니다.', duplicates: td }); } // 5.5-G 중복 등록 방지
    // 초안만 만든다: 담당자·사업장 배정 없음, 상태 '초안'
    const rec = await createRecord('task', { title, taskType: '현장 적용 검토', status: '미착수', flow: '초안', priority: '일반', cause: c.note, details: clip(c.b.details, 4000), memo: '업무비서에서 사용자가 확인 후 등록한 초안입니다. 담당자·사업장 배정과 기한은 담당자가 직접 정하세요(자동 배정 없음).', requestedAt: kstToday() }, { userId: req.user.uid });
    linkAll(rec.id, c.refs); await commit();
    res.json({ record: getRecord(rec.id) });
  }));
  app.post('/api/assistant/edu-topic', requireEditor, wrap(async (req, res) => {
    const c = checkConfirm(req, res); if (!c) return;
    const title = clip(c.b.title, 120).trim(); if (!title) return bad(res, '주제명을 입력하세요.');
    const rec = await createRecord('content', { title, contentType: ['정기 안전보건교육', '특별안전보건교육', 'TBM 자료', '안전보건 포스터', '안전보건 웹툰', '카드뉴스'].includes(c.b.contentType) ? c.b.contentType : '정기 안전보건교육', status: '주제 발굴', priority: '일반', purpose: clip(c.b.purpose, 2000), memo: `${c.note}에서 등록한 교육 주제 후보 — 제작 여부는 담당자가 결정` }, { userId: req.user.uid });
    linkAll(rec.id, c.refs); await commit();
    res.json({ record: getRecord(rec.id) });
  }));
  app.get('/api/assistant/reports', requireEditor, wrap(async (req, res) => {
    res.json({ reports: allRecords({ type: 'execreport' }).filter((r) => !r.deletedAt && r.data.status !== '확정').sort((a, b) => b.id - a.id).slice(0, 30).map((r) => ({ id: r.id, code: r.code, title: r.data.title, status: r.data.status })) });
  }));
  app.post('/api/assistant/to-report', requireEditor, wrap(async (req, res) => {
    const c = checkConfirm(req, res); if (!c) return;
    const rec = getRecord(c.b.reportId); if (!rec || rec.type !== 'execreport' || rec.deletedAt) return bad(res, '보고서를 찾을 수 없습니다.', 404);
    const text = clip(c.b.text, 3000).trim(); if (!text) return bad(res, '추가할 내용이 없습니다.');
    try {
      const r = await appendReportNote(rec, String(c.b.itemKey || 'issues'), `[${c.note} · ${kstToday()} — 담당자 검토 필요]\n${text}`, req.user.uid);
      linkAll(rec.id, c.refs); await commit();
      res.json({ ok: true, ...r });
    } catch (e) { return e.availableAt ? res.status(e.status || 429).json({ error: e.message, availableAt: e.availableAt }) : bad(res, e.message, e.status || 500); }
  }));
}
