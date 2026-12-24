import {flow} from '../../shared/flow36.js';
// 자동 정보 모니터링 API: 수집 실행·상태, AI 분석 대기열, 자동 정보 수집함 일괄 처리·후속 업무 생성
import { fdb } from '../firebase.js';
import { monthLeft } from '../aiQuota.js';
import { now, getSettings, setSettings, allRecords, getRecord, createRecord, updateRecord, link, commit , saveSnapshot, stateField } from '../store.js';
import { plan, limitOf, reuseKey, holdReason, queueBoard, slotPlanOf, slotAllowance, SLOT_ORDER } from './plan.js';
import { aiRates } from '../../shared/aiRates.js';
import { sourceQuality } from '../../shared/sourceQuality.js';
import { aiStateOf, aiStateCounts } from '../../shared/aiState.js';
import { processImpactQueue } from '../impact.js';
import { kstToday, kstDateOf } from '../../shared/schema.js';
import { env } from '../env.js';
import { aiStatus, recordAiUsage } from '../ai.js';
import { safeFetch, extractMeta } from '../netguard.js';
import { nextAnalysisAt } from './schedule.js';
import { runCollection, collectStatusAll, collectMeta, requestRecollect, getBody, saveItems, isAutoMethod, adapterFor, CRON_DESC, storedCheck, invalidateCollectStatus } from './runner.js';
import { diagnoseSource, focusCoverage, diagSummary, REL_LABEL } from '../../shared/collectDiag.js';
import { linkProblem } from '../../shared/evidence.js';
import { checkRobots, politeFetch } from './net.js';
import { aiLease, aiRelease, processAiQueue, requestAiStop, analyzeInbox, aiUsage, DEFAULT_AI_LIMIT, analyzeLawChange, lawAiPatch, lawSuggestions, PROMPT_VER } from './analyze.js';
import { backfillLawHistory } from './laws.js';
import { defaultKeywords, DEFAULT_KEYWORD_GROUPS } from './keywords.js';
import { htmlToText } from './net.js';
import { toKstDate } from './adapters.js';
import { notifyBatch, runNotifier } from '../jobs.js';
import { ensureCollectSetup } from './setup.js';
import { refreshLawStages } from './laws.js';
import { reflectInbox, reflectAll, reflectRuns, confirmDraft, ensureReflected, AUTO_DRAFT } from './reflect.js';

export const MANUAL_URL_METHOD = '수동 URL 등록';
const PROBE_DOMAINS = ['moel.go.kr', 'law.go.kr', 'kosha.or.kr', 'data.go.kr', 'odcloud.kr', 'korea.kr', 'standard.go.kr', 'kats.go.kr'];

async function testSource(src) {
  const adapter = adapterFor(src.data.method);
  if (!adapter) return { ok: false, error: '자동 수집 방식이 아닙니다.' };
  const started = Date.now();
  try {
    const r = await adapter(src, { since: '', cursor: null, timeLeft: () => 120000 - (Date.now() - started), isNew: () => false });
    // 5.5-E 읽기 진단: 읽은 항목 중 이미 저장된 것·새 자료·누락 의심(저장하지 않고 판정만, 결과는 수집 상태에 요약 기록)
    const ref = fdb().doc(`collect_status/${src.id}`);
    const st = (await ref.get()).data() || {};
    const readCheck = { at: now(), ...storedCheck(src, r.items || [], st) };
    await ref.set({ readCheck: { at: readCheck.at, fetched: readCheck.fetched, stored: readCheck.stored, fresh: readCheck.fresh, missed: readCheck.missed, invalid: readCheck.invalid } }, { merge: true }).catch(() => {});
    diagCache = null; await invalidateCollectStatus();
    return { ok: true, readCheck, count: (r.items || []).length, note: r.note, done: r.done !== false, ms: Date.now() - started, samples: (r.items || []).slice(0, 5).map((i) => ({ title: i.title, postedAt: i.postedAt, url: i.url, attachments: (i.attachments || []).length })), rawSample: r.rawSample || null, emptyBody: r.emptyBody || null };
  } catch (e) {
    return { ok: false, error: e.name === 'TimeoutError' || e.name === 'AbortError' ? '응답 시간 초과' : `${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`, needsSetup: !!e.needsSetup, ms: Date.now() - started };
  }
}

// 5.5-E 원문 링크 점검: 수집처의 최근 자료 원문 주소를 robots.txt 확인 후 한 번씩 조회(같은 호스트 간격 유지, 로그인·접근 제한 우회 없음)
const privateAllowed = (u) => { try { return (process.env.ALLOW_PRIVATE_FETCH_HOSTS || '').split(',').includes(new URL(u).host); } catch { return false; } };
export async function checkLink(url) {
  const prob = linkProblem(url);
  if (prob && !privateAllowed(url)) return { verdict: '링크 오류', detail: prob };
  try {
    const rb = await checkRobots(url);
    if (!rb.allowed) return { verdict: 'robots 금지', detail: '로봇 배제 규칙(robots.txt)으로 확인하지 않음' };
    const r = await politeFetch(url, { timeoutMs: 15000, maxBytes: 2 * 1024 * 1024 });
    const s = r.status;
    const verdict = s >= 200 && s < 400 ? '정상' : s === 404 || s === 410 ? '없음' : [401, 403, 429].includes(s) ? '접근 제한' : '오류';
    return { status: s, verdict, detail: verdict === '정상' ? '' : `HTTP ${s}` };
  } catch (e) {
    if (/응답 크기가 너무 큽니다/.test(e.message)) return { verdict: '정상', detail: '응답이 커서 앞부분만 확인' };
    return { verdict: '오류', detail: e.name === 'AbortError' || e.name === 'TimeoutError' ? '응답 시간 초과' : String(e.message).slice(0, 120) };
  }
}
let diagCache = null; // { rev, at, body } — 수집 실행·링크 점검·읽기 진단 때 무효화

// 연결 상태(값은 절대 노출하지 않고 설정 여부만)
export function collectEnv() {
  return {
    LAW_API_OC: !!env('lawOc'),
    DATA_GO_KR_SERVICE_KEY: !!env('dataGoKrKey'),
    NAVER_CLIENT_ID: !!env('naverClientId'),
    NAVER_CLIENT_SECRET: !!env('naverClientSecret'),
    GEMINI_API_KEY: aiStatus().enabled,
    CRON_SECRET: !!env('cronSecret'),
  };
}

// 수집은 AI 지연과 무관하게 반영·알림·스냅샷까지 끝낸다.
export async function dailyJob({ totalMs = 270000 } = {}) {
  await ensureCollectSetup().catch((e) => console.error('collect setup', e));
  const nb = await notifyBatch();
  const collect = await runCollection({ trigger: 'cron', budgetMs: Math.min(200000, totalMs - 70000), notify: nb.notify });
  const lawStages = refreshLawStages();
  await commit();
  const reflected = await ensureReflected({ budgetMs: 25000 }).catch((e) => ({ error: e.message }));
  await nb.flush();
  const notified = await runNotifier({ force: true });
  const snapshot = await saveSnapshot().catch((e) => ({ error: e.message }));
  return { collect, lawStages, reflected, notified, snapshot };
}

export async function analysisJob(slot, totalMs = 260000) {
  const deadline = Date.now() + totalMs;
  const left = () => Math.max(0, deadline - Date.now());
  const settings = getSettings();
  const usage = await aiUsage();
  const sites = allRecords({type:'site'}).some(r=>!r.demo && r.data.opStatus !== '비활성(폐쇄·매각 등)');
  const remaining = Math.min(monthLeft(settings, usage), limitOf(settings) - (usage.today.auto || 0));
  const used = usage.today.slots?.impact ?? usage.today.impact ?? 0;
  // 이미 배정한 영향 분석은 다음 시간대에 다시 예약하지 않는다.
  const impactCap = Math.min(3, Number(settings.impactDailyLimit ?? 5), Math.floor(limitOf(settings)/4));
  const reserve = sites ? Math.max(0, Math.min(impactCap - used, remaining - 3)) : 0;
  const ai = await processAiQueue({trigger:slot, slot, reserve, budgetMs:left() - (reserve ? 85000 : 0)});
  if (!sites || remaining <= 0 || ai.busy || ai.failed || ai.stoppedBy?.includes('중지') || left() < 55000)
    return { ai };
  const impact = await processImpactQueue({budgetMs:left(), max:Math.max(0,impactCap-used)});
  if (reserve && !impact.failed && !impact.busy && /배정분|시간 부족/.test(ai.stoppedBy) && left() >= 90000)
    ai.extra = await processAiQueue({trigger:'spill', slot, budgetMs:left()});
  return { ai, impact };
}

function acceptInbox(inb, userId, override = {}) {
  const src = inb.data.sourceId ? getRecord(inb.data.sourceId) : null;
  const ai = inb.data.ai || null;
  const summary = ai?.summary ? `${ai.summary}\n\n(AI 요약 — 담당자 검토 전 초안)` : '';
  const data = {
    title: inb.data.title, url: inb.data.url, postedAt: inb.data.publishedAt, collectedAt: inb.data.collectedAt, effectiveAt: inb.data.effectiveAt,
    content: inb.data.summary, summary, sourceOrg: inb.data.sourceOrg || src?.data.name || '',
    industries: inb.data.industries || [], workAreas: inb.data.workAreas || [], tags: inb.data.tags || [],
    reviewStatus: '검토 예정', priority: inb.data.priority || (inb.data.important ? '중요' : '일반'),
    infoTypes: [{ '법령 변경': '법령 제·개정', '입법·행정예고': '법령 제·개정', '고시·지침': '고시·지침·행정해석', 재해사례: '중대재해 및 산업재해 사례', '정책·감독 동향': '정책 및 감독 동향', '기관 공지': '기관 공지사항', 기술자료: '안전보건 기술지침', 위험성평가: '위험성평가' }[inb.data.category]].filter(Boolean),
    ...override,
  };
  return data;
}

async function formalRegister(inb, userId, override) {
  // 자동 반영된 초안(정보 또는 재해사례)이 있으면 새로 만들지 않고 "정식 등록(담당자 확인)"으로 확정
  const linked = [inb.data.infoId, inb.data.incidentId].map((id) => (id ? getRecord(id) : null)).find((r) => r && !r.deletedAt);
  if (linked) {
    const rec = linked.data.draftState === AUTO_DRAFT ? confirmDraft(linked, userId) : linked;
    if (override && Object.keys(override).length) updateRecord(rec.id, override, { userId });
    if (inb.data.status !== '정식 등록') updateRecord(inb.id, { status: '정식 등록' }, { userId });
    return getRecord(rec.id);
  }
  const rec = await createRecord('info', acceptInbox(inb, userId, override), { userId });
  const src = inb.data.sourceId ? getRecord(inb.data.sourceId) : null;
  if (src) link(rec.id, src.id);
  if (inb.data.lawChangeId && getRecord(inb.data.lawChangeId)) link(rec.id, inb.data.lawChangeId);
  updateRecord(inb.id, { status: '정식 등록' }, { userId, extra: { infoId: rec.id } });
  return rec;
}

const PRI_OK = ['긴급', '중요', '일반', '참고'];
async function createFromInbox(inb, kind, userId, body = {}) {
  const ai = inb.data.ai || {};
  const ref = `\n\n[출처] ${inb.data.sourceOrg || ''} ${inb.data.url || ''}`.trimEnd();
  const pri = PRI_OK.includes(body.priority) ? body.priority : inb.data.priority || '일반';
  let rec;
  if (kind === 'task') {
    rec = await createRecord('task', {
      title: body.title || `[검토] ${inb.data.title}`.slice(0, 200), taskType: body.taskType || (inb.data.category === '법령 변경' ? '법령 적용 검토' : '추가 정보 조사'),
      priority: pri, industries: inb.data.industries || [], status: '미착수', startAt: kstToday(),
      memo: `자동 수집 자료에서 생성${ref}${ai.companyActions?.length ? `\n\nAI 제안(검토 전): ${ai.companyActions.join(' / ')}` : ''}`,
    }, { userId });
  } else if (kind === 'ra') {
    const rt = ai.riskAssessment?.type;
    rec = await createRecord('ra', {
      title: body.title || `[위험성평가 검토] ${inb.data.title}`.slice(0, 200), section: rt === '정기' ? '정기위험성평가' : rt === '수시' ? '수시위험성평가' : '위험성평가 제도 및 지침',
      priority: pri, year: Number(kstToday().slice(0, 4)), industries: inb.data.industries || [], reviewFlag: true, url: inb.data.url,
      content: `${inb.data.summary || ''}${ai.riskAssessment?.reason ? `\n\nAI 판단(검토 전): ${ai.riskAssessment.need || ''} · ${ai.riskAssessment.reason}` : ''}${ref}`,
    }, { userId });
  } else if (kind === 'content') {
    const topic = body.topic || ai.contentTopics?.[0]?.topic || inb.data.title;
    const ctype = { 웹툰: '안전보건 웹툰', 포스터: '안전보건 포스터', TBM: 'TBM 자료', 카드뉴스: '카드뉴스' }[body.type || ai.contentTopics?.[0]?.type] || 'TBM 자료';
    rec = await createRecord('content', {
      title: String(topic).slice(0, 200), contentType: ctype, status: '주제 발굴', priority: pri, industries: inb.data.industries || [],
      purpose: `자동 수집 자료 기반 콘텐츠 제작${ref}`, message: ai.summary ? `${ai.summary}\n(AI 요약 — 검토 전)` : inb.data.summary,
    }, { userId });
  } else if (kind === 'incident' && inb.data.incidentId && getRecord(inb.data.incidentId) && !getRecord(inb.data.incidentId).deletedAt) {
    rec = confirmDraft(getRecord(inb.data.incidentId), userId); // 자동 구조화된 재해사례 초안을 확정(중복 생성 방지)
  } else if (kind === 'incident') {
    const x = ai.incident || {};
    rec = await createRecord('incident', {
      title: inb.data.title.slice(0, 200), occurredAt: x.occurredAt && /^\d{4}-\d{2}-\d{2}$/.test(x.occurredAt) ? x.occurredAt : inb.data.occurredAt || '',
      disclosedAt: inb.data.publishedAt, priority: pri, industries: inb.data.industries || [], work: x.work || '',
      overview: x.overview || inb.data.summary, causeStatus: ['확정', '추정', '조사 중'].includes(x.causeStatus) ? x.causeStatus : '조사 중',
      directCause: x.causes || '', prevention: x.prevention || '', similarRisk: x.similarWork || '',
      raNeeded: !!x.raNeeded, eduNeeded: !!x.eduNeeded, contentNeeded: !!x.contentNeeded,
      sourceOrg: inb.data.sourceOrg || '', url: inb.data.url, tags: inb.data.tags || [],
      memo: x.overview ? 'AI 추출 항목은 검토 전 초안입니다. 원문과 대조 후 확정하세요.' : '',
    }, { userId });
  } else {
    const e = new Error('지원하지 않는 생성 유형입니다.'); e.status = 400; throw e;
  }
  link(rec.id, inb.id);
  if (inb.data.infoId && getRecord(inb.data.infoId)) link(rec.id, inb.data.infoId);
  const created = { ...(inb.data.created || {}), [kind]: [...((inb.data.created || {})[kind] || []), rec.id] };
  updateRecord(inb.id, inb.data.status === '검토 대기' ? { status: '검토 완료' } : {}, { userId, action: 'inbox-create', extra: { created } });
  return rec;
}

// AI 추천 과제 → 실제 업무·콘텐츠·위험성평가 자료(담당자 확정 시에만)
async function createSuggested(rec, sg, userId, body = {}) {
  const title = String(body.title || sg.title || '').slice(0, 200);
  const srcTitle = rec.data.title || rec.data.name || '';
  const ref = `\n\n[근거 자료] ${rec.code} ${srcTitle}${rec.data.url ? `\n${rec.data.url}` : ''}\n(AI 추천 과제를 담당자가 확정)`;
  const industries = rec.data.industries || [];
  const pri = PRI_OK.includes(body.priority) ? body.priority : PRI_OK.includes(sg.priority) ? sg.priority : rec.data.priority || '일반';
  if (sg.kind === 'task') {
    return createRecord('task', { title: title || `[검토] ${srcTitle}`.slice(0, 200), taskType: sg.taskType || '추가 정보 조사', priority: pri, industries, status: '미착수', startAt: kstToday(), relatedLaw: rec.type === 'law_change' ? srcTitle.slice(0, 200) : '', dueAt: body.dueAt || '', memo: `${sg.reason || ''}${ref}`.trim() }, { userId });
  }
  if (sg.kind === 'content') {
    const ctype = { 웹툰: '안전보건 웹툰', 포스터: '안전보건 포스터', TBM: 'TBM 자료', 카드뉴스: '카드뉴스', 교육: '정기 안전보건교육' }[sg.type] || (OPT_CONTENT.includes(sg.type) ? sg.type : 'TBM 자료');
    return createRecord('content', { title: title || srcTitle.slice(0, 200), contentType: ctype, status: '주제 발굴', priority: pri, industries, purpose: `법령·정보 변경사항 기반 콘텐츠${ref}`, laws: rec.type === 'law_change' ? srcTitle.slice(0, 200) : '' }, { userId });
  }
  if (sg.kind === 'ra') {
    return createRecord('ra', { title: `[위험성평가 반영 검토] ${srcTitle}`.slice(0, 200), section: sg.raType === '정기' ? '정기위험성평가' : sg.raType === '수시' ? '수시위험성평가' : '위험성평가 제도 및 지침', topic: sg.raType ? '' : '지침 개정사항', priority: pri, year: Number(kstToday().slice(0, 4)), industries, reviewFlag: true, url: rec.data.url || '', content: `${sg.reason || ''}${ref}`.trim() }, { userId });
  }
  if (sg.kind === 'event' && /^\d{4}-\d{2}-\d{2}$/.test(sg.date || '')) {
    return createRecord('event', { title: title || srcTitle.slice(0, 200), kind: sg.eventKind || '기타 안전보건 일정', date: sg.date, memo: ref.trim() }, { userId });
  }
  const e = new Error('지원하지 않는 추천 유형입니다.'); e.status = 400; throw e;
}
const OPT_CONTENT = ['정기 안전보건교육', '채용 시 안전보건교육', '작업내용 변경 시 교육', '특별안전보건교육', '안전보건 웹툰', '안전보건 포스터', 'TBM 자료', '카드뉴스', '전자책', '홈페이지 게시용 콘텐츠'];

export function inboxAiCounts(inbox) {
  const counts = { waiting: 0, completed: 0, failed: 0, ineligible: 0 };
  for (const { data } of inbox) {
    if (data.status === '제외') continue;
    if (data.aiStatus === '대기') counts.waiting++;
    if (data.aiStatus === '완료') counts.completed++;
    if (data.aiStatus === '실패') counts.failed++;
    if (data.aiStatus === '미대상') counts.ineligible++;
  }
  return counts;
}

export function registerCollectRoutes(app, { wrap, requireEditor, requireAdmin }) {
  app.get('/api/collect/status', wrap(async (req, res) => {
    await ensureCollectSetup().catch(() => {});
    const s = getSettings();
    const [statuses, meta, usage, queueSnap] = await Promise.all([collectStatusAll(), collectMeta(), aiUsage().catch(() => null), fdb().doc('meta/ai_queue').get()]);
    const inbox = allRecords({ type: 'inbox' });
    res.json({
      statuses, meta, schedule: CRON_DESC, env: collectEnv(), collectorEnabled: s.collectorEnabled !== false,
      ai: { enabled: aiStatus().enabled, model: aiStatus().model, autoEnabled: s.aiAutoEnabled !== false && s.limits3?.autoAnalyze !== false, dailyLimit: limitOf(s), allowed: s.aiAllowedModels || ['flash', 'flash-lite'], usage, queue: queueSnap.exists ? {...queueSnap.data(),runs:undefined} : null, ...inboxAiCounts(inbox) },
      keywords: { defaults: DEFAULT_KEYWORD_GROUPS, current: s.keywords || defaultKeywords(), exclude: s.excludeKeywords || [] },
    });
  }));

  // 4.5-E 수집처별 정보 품질(유용성·수집 성공률·장기 미수집 경고). 저장값 집계만, 사업장 계정 차단(SITE_ALLOW 밖)
  app.get('/api/sources/quality', wrap(async (req, res) => {
    const statuses = await collectStatusAll().catch(() => []);
    res.json({ rows: sourceQuality(allRecords({ type: 'source' }), allRecords({ type: 'inbox' }), { today: kstToday(), statuses }) });
  }));
  // 5.5-E 정보 수집 진단: 수집 요청 성공과 실제 읽은 자료를 구분하고 누락 가능성·중복률·관련성·원문 링크·접근 제한·중점 기관 대응을 보여 준다.
  // 저장된 수집 상태·기록·수집함 자료만 집계(외부 호출·AI 호출 없음). 사업장 계정 차단(SITE_ALLOW 밖)
  app.get('/api/collect/diagnosis', wrap(async (req, res) => {
    const rev = stateField('collectRev') || 0;
    if (diagCache && diagCache.rev === rev && Date.now() - diagCache.at < 600000 && !req.query.fresh) return res.json({ ...diagCache.body, cached: true });
    const today = kstToday();
    const [statuses, logSnap] = await Promise.all([collectStatusAll().catch(() => []), fdb().collection('collect_logs').orderBy('at', 'desc').limit(800).get()]);
    const stMap = new Map(statuses.map((s) => [Number(s.id), s]));
    const logsBy = new Map();
    for (const d of logSnap.docs) { const l = d.data(); const k = Number(l.source_id); const a = logsBy.get(k) || []; if (a.length < 30) a.push(l); logsBy.set(k, a); }
    const sources = allRecords({ type: 'source' });
    const inbox = allRecords({ type: 'inbox' });
    const itemsBy = new Map();
    const rel = { correction: 0, followup: 0, duplicate: 0 };
    for (const r of inbox) {
      if (r.deletedAt || r.demo) continue;
      if (r.data.relKind && rel[r.data.relKind] !== undefined) rel[r.data.relKind]++;
      const k = Number(r.data.sourceId); if (!k) continue;
      const a = itemsBy.get(k) || []; a.push(r); itemsBy.set(k, a);
    }
    for (const a of itemsBy.values()) a.sort((x, y) => String(y.data.collectedAt || y.createdAt || '').localeCompare(String(x.data.collectedAt || x.createdAt || '')) || y.id - x.id);
    const quality = new Map(sourceQuality(sources, inbox, { today, statuses }).map((q) => [q.id, q]));
    const ORDER = { 높음: 0, 중간: 1, 낮음: 2, '확인 불가': 3 };
    const rows = sources.filter((s) => !s.demo && !s.deletedAt)
      .map((s) => diagnoseSource(s, stMap.get(s.id) || {}, { logs: logsBy.get(s.id) || [], items: itemsBy.get(s.id) || [], quality: quality.get(s.id), today }))
      .sort((a, b) => ORDER[a.missing.level] - ORDER[b.missing.level] || Number(b.official) - Number(a.official) || a.id - b.id);
    const coverage = focusCoverage(sources, stMap);
    const body = { asOf: today, rows, coverage, summary: diagSummary(rows, coverage), relations: Object.entries(rel).map(([k, n]) => ({ key: k, label: REL_LABEL[k], count: n })), logWindow: logSnap.size };
    diagCache = { rev, at: Date.now(), body };
    res.json(body);
  }));
  app.post('/api/sources/:id/linkcheck', requireEditor, wrap(async (req, res) => {
    const src = getRecord(req.params.id);
    if (!src || src.type !== 'source') return res.status(404).json({ ok: false, error: '수집처가 없습니다.' });
    const items = allRecords({ type: 'inbox' }).filter((r) => r.data.sourceId === src.id && !r.deletedAt && r.data.url)
      .sort((a, b) => String(b.data.collectedAt || b.createdAt || '').localeCompare(String(a.data.collectedAt || a.createdAt || '')) || b.id - a.id).slice(0, 5);
    if (!items.length) return res.json({ ok: false, error: '원문 주소가 있는 수집 자료가 없어 점검할 링크가 없습니다.' });
    const results = [];
    for (const it of items) results.push({ id: it.id, title: String(it.data.title || '').slice(0, 80), ...(await checkLink(it.data.url)) });
    const linkCheck = { at: now(), results };
    await fdb().doc(`collect_status/${src.id}`).set({ linkCheck }, { merge: true });
    diagCache = null; await invalidateCollectStatus();
    res.json({ ok: true, linkCheck });
  }));
  app.post('/api/collect/run', requireEditor, wrap(async (req, res) => {
    await ensureCollectSetup().catch(() => {});
    const ids = Array.isArray(req.body?.sourceIds) ? req.body.sourceIds.map(Number).filter(Boolean) : null;
    const nb = await notifyBatch();
    const r = await runCollection({ sourceIds: ids, budgetMs: 200000, trigger: 'manual', notify: nb.notify, manualAll: !ids });
    await nb.flush();
    res.json({ ok: !r.busy, ...r });
  }));
  app.post('/api/sources/:id/collect', requireEditor, wrap(async (req, res) => {
    const id = Number(req.params.id);
    const src = getRecord(id);
    if (!src || src.type !== 'source') return res.status(404).json({ ok: false, error: '수집처가 없습니다.' });
    if (!isAutoMethod(src.data.method)) return res.json({ ok: false, error: `'${src.data.method || '수동'}' 방식은 자동 수집 대상이 아닙니다. 수집 방식과 수집 주소를 설정하세요.` });
    const nb = await notifyBatch();
    const r = await runCollection({ sourceIds: [id], budgetMs: 200000, trigger: 'manual', recollect: !!req.body?.recollect, notify: nb.notify });
    await nb.flush();
    if (r.busy) return res.json({ ok: false, error: r.message });
    const one = r.results?.[0] || {};
    res.json({ ok: !one.error, ...one, error: one.error, added: one.added || 0, changed: one.changed || 0 });
  }));
  app.post('/api/sources/:id/recollect', requireEditor, wrap(async (req, res) => {
    await requestRecollect(Number(req.params.id));
    res.json({ ok: true, message: '다음 수집 때 최초 수집 기간 전체를 다시 확인합니다(이미 등록된 자료는 제외).' });
  }));

  const aiEnv=(s,usage,limit)=>({aiEnabled:aiStatus().enabled, autoEnabled:s.aiAutoEnabled!==false && s.limits3?.autoAnalyze!==false,
    quotaBlocked:!!usage.blockedUntil && usage.blockedUntil>now(), limitLeft:Math.min(monthLeft(s,usage), Math.max(0,limit-(usage.today.auto||0)))});
  const tokenAvg=(done)=>{const xs=done.map(r=>r.data.ai?.tokens).filter(t=>t&&(t.in||t.out)).slice(-50);
    return {n:xs.length, in:xs.length?Math.round(xs.reduce((a,t)=>a+(t.in||0),0)/xs.length):null, out:xs.length?Math.round(xs.reduce((a,t)=>a+(t.out||0),0)/xs.length):null};};
  const num=(v)=>(v===''||v==null||!Number.isFinite(Number(v))?null:Number(v));
  // 단가(관리자 입력)가 있을 때만 금액을 계산한다. 없으면 null — 임의 단가를 쓰지 않는다.
  function costOf(s,usage,tin,tout){
    const c=s.costConfig||{}; const pin=num(c.aiInPer1M), pout=num(c.aiOutPer1M);
    if(pin==null||pout==null) return {rated:false, note:'AI 토큰 단가가 입력되지 않아 금액을 계산하지 않습니다(사용량·비용 화면에서 공식 요금표 단가 입력).'};
    const ti=tin??(usage.today.tokensIn||0), to=tout??(usage.today.tokensOut||0);
    return {rated:true, amount:Math.round(((ti/1e6)*pin+(to/1e6)*pout)*10000)/10000, basis:`입력 ${ti.toLocaleString()} 토큰 × ${pin}/100만 + 출력 ${to.toLocaleString()} 토큰 × ${pout}/100만`};
  }
  function estimateFor(idsIn,usage){
    const s=getSettings(); const limit=limitOf(s); const ids=[...new Set(idsIn.map(Number).filter(Boolean))];
    const inbox=allRecords({type:'inbox'}).filter(r=>!r.demo);
    const done=new Set(inbox.filter(r=>r.data.aiStatus==='완료' && r.data.ai?.contentHash && r.data.ai.contentHash===r.data.contentHash).map(r=>reuseKey(r.data)).filter(Boolean));
    const rows=ids.map(id=>getRecord(id)).filter(r=>r && r.type==='inbox' && !r.demo && !r.deletedAt);
    const skip=[], requeue=[]; let reuse=0, calls=0;
    for(const r of rows){
      const d=r.data;
      if(d.status==='제외'){skip.push({id:r.id,why:'수집함에서 제외된 자료'});continue;}
      const h=holdReason(d); if(h){skip.push({id:r.id,why:`보류: ${h}`});continue;}
      const st=aiStateOf(d,{});
      if(st==='done'){skip.push({id:r.id,why:'이미 분석 완료(원문 변경 없음) — 중복 과금 방지'});continue;}
      if(st==='fail'||st==='changed'||d.aiStatus==='미대상') requeue.push(r.id);
      const k=reuseKey(d); if(k && done.has(k)) reuse++; else calls++;
    }
    const tok=tokenAvg(inbox.filter(r=>r.data.aiStatus==='완료'));
    const left=Math.min(monthLeft(s,usage), Math.max(0,limit-(usage.today.auto||0)));
    const tin=tok.in!=null?tok.in*calls:null, tout=tok.out!=null?tok.out*calls:null;
    return {selected:ids.length, calls, reuse, skip, requeue, left, overLimit:calls>left,
      tokens:{in:tin, out:tout, basis:tok.n?`최근 분석 ${tok.n}건 평균(입력 ${tok.in}·출력 ${tok.out} 토큰)`:'최근 토큰 기록 없음 — 추정 불가'},
      cost: tin!=null ? costOf(s,usage,tin,tout) : {rated:false,note:'토큰 기록이 없어 금액을 추정하지 않습니다.'},
      note:'무료 등급 모델만 사용하며 유료 모델로 자동 전환하지 않습니다. 같은 본문은 재사용해 새로 호출하지 않습니다.'};
  }
  app.get('/api/ai/center', requireAdmin, wrap(async (req,res) => {
    const inbox=allRecords({type:'inbox'}).filter(r=>!r.demo && r.data.status!=='제외');
    const {lanes, hold, duplicates, failed} = plan(inbox,allRecords({type:'law_change'}));
    const [usage, snap] = await Promise.all([aiUsage(),fdb().doc('meta/ai_queue').get()]);
    const s=getSettings();
    const counts=Object.fromEntries(Object.entries(lanes).map(([k,v])=>[k,v.length]));
    counts.impact=allRecords({type:'impact'}).filter(r=>!r.demo && ['분석 대기','재분석 필요'].includes(r.data.status)).length;
    const day=kstToday();
    const completed=inbox.filter(r=>r.data.aiStatus==='완료');
    const stats={total:inbox.length,completed:completed.length,newToday:inbox.filter(r=>r.data.collectedAt===day).length,
      analyzedToday:completed.filter(r=>r.data.ai?.at && !r.data.ai.reusedFrom && kstDateOf(r.data.ai.at)===day).length};
    const limit=limitOf(s), qd=snap.data()||{};
    const env3=aiEnv(s,usage,limit);
    const all=allRecords({type:'inbox'}).filter(r=>!r.demo && !r.deletedAt);
    const states=aiStateCounts(all,env3);
    const lastDoneAt=completed.map(r=>r.data.ai?.at).filter(Boolean).sort().pop()||null;
    const failReasons={}; for(const r of all) if(r.data.aiStatus==='실패'){const k=String(r.data.aiError||'사유 기록 없음').replace(/\d{2,}/g,'#').slice(0,80); failReasons[k]=(failReasons[k]||0)+1;}
    const changed=all.filter(r=>aiStateOf(r.data,env3)==='changed').map(r=>r.id);
    const tok=tokenAvg(completed);
    // 4.5-B·C·D 대기열 8분류·시간대 배분·지표 분리·분석 기준 버전
    const ctx={interest:s.aiInterest||undefined};
    const board=queueBoard(all,day,ctx);
    const fl=flow(all,qd.runs||[],day);
    const statuses=await collectStatusAll().catch(()=>[]);
    const rates=aiRates({runs:qd.runs||[],days:usage.recentDays||[],collect:statuses,waitSeries:fl.series});
    const stalePrompt=completed.filter(r=>r.data.ai && !r.data.ai.reusedFrom && r.data.ai.promptVer!==PROMPT_VER).length;
    const sp=slotPlanOf(s), urgentWaiting=board.urgent.count;
    const slotPlan={...sp, allowance:Object.fromEntries(SLOT_ORDER.map(k=>[k,slotAllowance(k,{settings:s,used:usage.today.auto||0,urgentWaiting})])), custom:!!s.aiSlotPlan};
    res.json({board,rates,stalePrompt,promptVer:PROMPT_VER,slotPlan,flow:fl,counts,stats,hold,duplicates,failed,usage,limit,monthlyLeft:monthLeft(s,usage),runs:qd.runs||[],
      enabled:aiStatus().enabled && s.aiAutoEnabled!==false && s.limits3?.autoAnalyze!==false,
      states, changed, failReasons, lastDoneAt, nextCronAt:nextAnalysisAt().toISOString(), stopRequestedAt:qd.stopRequestedAt||null,
      api:{ configured:aiStatus().enabled, model:aiStatus().model, lastModel:usage.lastModel, lastAt:usage.lastAt, todayFail:usage.today.fail||0, todayCalls:usage.today.calls||0,
        // 설정 여부와 실제 호출 성공을 구분한다: 최근 호출 기록이 있어야 '최근 호출 성공'으로 본다
        verified: !!usage.lastAt, paused: s.aiAutoEnabled===false || s.limits3?.autoAnalyze===false },
      tokens:{ avgIn:tok.in, avgOut:tok.out, samples:tok.n, todayIn:usage.today.tokensIn||0, todayOut:usage.today.tokensOut||0 },
      cost: costOf(s, usage) });
  }));
  // 선택 분석 전 예상: 호출 건수·재사용·토큰·비용(단가가 입력된 경우만). AI를 호출하지 않는다.
  app.post('/api/ai/center/estimate', requireAdmin, wrap(async (req,res) => {
    res.json(estimateFor(req.body?.ids || [], await aiUsage()));
  }));
  // 선택 분석 실행: 관리자 확인(confirm) 후 최대 5건, 일일 자동 한도 안에서만. 실패·재분석 필요 자료는 대기로 다시 등록한 뒤 처리.
  app.post('/api/ai/center/run', requireAdmin, wrap(async (req,res) => {
    const ids=[...new Set((req.body?.ids||[]).map(Number).filter(Boolean))];
    if(!ids.length) return res.status(400).json({error:'분석할 자료를 선택하세요.'});
    if(ids.length>5) return res.status(400).json({error:'한 번에 최대 5건까지 선택할 수 있습니다(무료 한도·실행 시간 보호).'});
    const est=estimateFor(ids, await aiUsage());
    if(req.body?.confirm!==true) return res.status(409).json({error:'예상 호출 건수를 확인한 뒤 실행하세요.', estimate:est});
    for(const id of est.requeue) updateRecord(id,{aiStatus:'대기'},{userId:req.user.uid,action:'ai-requeue',extra:{aiTries:0}});
    await commit();
    const r=await processAiQueue({trigger:'select',onlyIds:ids,max:Math.min(5,ids.length),budgetMs:200000});
    res.json({...r, estimate:est});
  }));
  // 재분석 필요(원문 변경) 자료를 대기열에 다시 등록만 한다(즉시 분석하지 않음)
  app.post('/api/ai/center/requeue-changed', requireAdmin, wrap(async (req,res) => {
    const s=getSettings(); const env3=aiEnv(s,await aiUsage(),limitOf(s));
    const ids=allRecords({type:'inbox'}).filter(r=>!r.demo && aiStateOf(r.data,env3)==='changed').map(r=>r.id).slice(0,200);
    if(req.body?.confirm!==true) return res.json({preview:true,count:ids.length});
    for(const id of ids) updateRecord(id,{aiStatus:'대기'},{userId:req.user.uid,action:'ai-requeue',extra:{aiTries:0}});
    await commit(); res.json({count:ids.length});
  }));
  // 자동 분석 일시 중지·재개(환경설정의 '수집 후 자동 AI 분석'과 같은 값)와 실행 중 작업 중지 요청
  app.post('/api/ai/center/pause', requireAdmin, wrap(async (req,res) => {
    await setSettings({aiAutoEnabled: req.body?.paused!==true}); res.json({paused:req.body?.paused===true});
  }));
  app.post('/api/ai/center/stop', requireAdmin, wrap(async (req,res) => { await requestAiStop(); res.json({ok:true,message:'다음 묶음 전에 멈춥니다. 이미 보낸 요청은 결과를 받은 뒤 저장합니다.'}); }));
  // AI 분석 대기열
  app.post('/api/ai/queue/run', requireEditor, wrap(async (req, res) => {
    const max = req.body?.max != null ? Math.max(1, Math.min(Number(req.body.max) || 5, 20)) : null;
    const mode = req.body?.mode || 'all';
    if (!['all','fresh','backlog','law'].includes(mode)) return res.status(400).json({error:'잘못된 분류'});
    if (mode !== 'all' && req.user.role !== 'admin') return res.status(403).json({error:'관리자 전용'});
    res.json(await processAiQueue({ budgetMs:200000, max:max===null?null:Math.floor(max), mode }));
  }));
  app.post('/api/inbox/:id/analyze', requireEditor, wrap(async (req, res) => {
    const inb = getRecord(req.params.id);
    if (!inb || inb.type !== 'inbox') return res.status(404).json({ error: '수집 자료가 없습니다.' });
    if (!aiStatus().enabled) return res.status(503).json({ error: 'AI가 연동되지 않았습니다(GEMINI_API_KEY 미설정).' });
    const usage = await aiUsage();
    if (usage.blockedUntil && usage.blockedUntil > now()) return res.status(429).json({ error: `무료 사용량 초과로 ${usage.blockedUntil.slice(0, 16).replace('T', ' ')}(UTC)까지 분석을 쉬고 있습니다.` });
    const owner=globalThis.crypto.randomUUID();
    // 4.5: 짧은 단건 분석이 잠금을 잡고 있으면 최대 8초 기다린다(동시 클릭 시 결과가 시점에 따라 409/429로 갈리던 문제). 긴 대기열 실행 중이면 409.
    let leased=false;
    for(const until=Date.now()+8000;!(leased=await aiLease(330000,owner))&&Date.now()<until;) await new Promise(r=>setTimeout(r,300));
    if(!leased)return res.status(409).json({error:'다른 분석이 실행 중입니다. 완료 후 확인하세요.'});
    let payload,status=200;
    try {
      const result = await analyzeInbox(inb);
      await recordAiUsage({ ok: true, kind: 'manual', model: result.model, tokens: result.tokens });
      const rec = updateRecord(inb.id, { aiStatus: '완료' }, { userId: req.user.uid, action: 'ai-manual', extra: { ai: result, aiError: null } });
      await reflectInbox(rec).catch((e) => console.error('reflect', e.message));
      await commit();
      payload={record:rec};
    } catch (e) {
      if (!e.notSent) await recordAiUsage({ ok: false, kind: 'manual', quota: !!e.quota });
      status=e.quota ? 429 : e.status && e.status < 600 ? e.status : 502;
      payload={ error: e.quota ? 'Gemini 무료 사용량을 초과했습니다. 잠시 후(또는 내일) 다시 시도하세요. 유료 모델로 자동 전환하지 않습니다.' : e.message };
    } finally { await aiRelease(owner); }
    res.status(status).json(payload);
  }));
  app.post('/api/inbox/:id/ai-review', requireEditor, wrap(async (req, res) => {
    const inb = getRecord(req.params.id);
    if (!inb?.data.ai) return res.status(404).json({ error: 'AI 분석 결과가 없습니다.' });
    const rec = updateRecord(inb.id, {}, { userId: req.user.uid, action: 'ai-reviewed', extra: { ai: { ...inb.data.ai, reviewed: !!req.body?.reviewed, reviewedBy: req.user.name || req.user.email || '', reviewedAt: now() } } });
    await commit();
    res.json({ record: rec });
  }));

  app.get('/api/inbox/:id/body', wrap(async (req, res) => { res.json({ body: await getBody(Number(req.params.id)) }); }));

  // 일괄 처리
  app.post('/api/inbox/bulk', requireEditor, wrap(async (req, res) => {
    const ids = (req.body?.ids || []).map(Number).filter(Boolean).slice(0, 500);
    const { action, value } = req.body || {};
    const out = { updated: 0, created: [] };
    for (const id of ids) {
      const inb = getRecord(id);
      if (!inb || inb.type !== 'inbox' || inb.deletedAt) continue;
      const u = req.user.uid;
      if (action === 'review') updateRecord(id, { status: '검토 완료', changed: false }, { userId: u, extra: { reviewedAt: now(), reviewedSig: inb.data.contentHash || null } });
      else if (action === 'pending') updateRecord(id, { status: '검토 대기' }, { userId: u });
      else if (action === 'exclude') updateRecord(id, { status: '제외', changed: false }, { userId: u });
      else if (action === 'favorite') updateRecord(id, { favorite: value !== false }, { userId: u });
      else if (action === 'important') updateRecord(id, { important: value !== false }, { userId: u });
      else if (action === 'relevance') updateRecord(id, { relevance: value }, { userId: u });
      else if (action === 'category') updateRecord(id, { category: value }, { userId: u });
      else if (action === 'priority') updateRecord(id, { priority: value }, { userId: u });
      else if (action === 'queue') updateRecord(id, { aiStatus: '대기' }, { userId: u, extra: { aiTries: 0 } });
      else if (action === 'accept') { const r = await formalRegister(inb, u); out.created.push(r.id); }
      else return res.status(400).json({ error: '지원하지 않는 작업입니다.' });
      if (['pending', 'relevance', 'category', 'priority'].includes(action)) await reflectInbox(getRecord(id), { userId: u }).catch((e) => console.error('reflect', e.message));
      out.updated++;
    }
    await commit();
    res.json(out);
  }));
  app.post('/api/inbox/:id/accept', requireEditor, wrap(async (req, res) => {
    const inb = getRecord(req.params.id);
    if (!inb || inb.type !== 'inbox') return res.status(404).json({ error: '수집 자료가 없습니다.' });
    const rec = await formalRegister(inb, req.user.uid, req.body?.data || {});
    await commit();
    res.json({ record: rec });
  }));
  app.post('/api/inbox/:id/create', requireEditor, wrap(async (req, res) => {
    const inb = getRecord(req.params.id);
    if (!inb || inb.type !== 'inbox') return res.status(404).json({ error: '수집 자료가 없습니다.' });
    const rec = await createFromInbox(inb, String(req.body?.kind || ''), req.user.uid, req.body || {});
    await commit();
    res.json({ record: rec });
  }));

  // 수동 URL 등록: 공개 URL 1건을 가져와 수집함에 추가(중복이면 기존 자료 안내)
  app.post('/api/inbox/url', requireEditor, wrap(async (req, res) => {
    await ensureCollectSetup().catch(() => {});
    const url = String(req.body?.url || '').trim();
    if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'http(s)로 시작하는 URL을 입력하세요.' });
    const src = allRecords({ type: 'source' }).find((s) => s.data.method === MANUAL_URL_METHOD);
    if (!src) return res.status(500).json({ error: '수동 URL 등록 수집처가 없습니다.' });
    let meta = { title: '', description: '' }; let finalUrl = url; let fetchError = null;
    try {
      const r = await safeFetch(url, { timeoutMs: 12000, maxBytes: 3 * 1024 * 1024 });
      if (!r.ok) fetchError = `원문 서버 응답 오류 (HTTP ${r.status})`; else {
        const pub = /<meta[^>]+(?:property|name)=["'](?:article:published_time|date|dcterms\.date)["'][^>]+content=["']([^"']+)/i.exec(r.text);
        meta = { ...extractMeta(r.text), text: htmlToText(r.text).replace(/\s+/g, ' ').slice(0, 8000), date: pub ? toKstDate(pub[1]) : '' };
        finalUrl = r.url || url;
      }
    } catch (e) { fetchError = e.name === 'TimeoutError' || e.name === 'AbortError' ? '응답 시간 초과' : e.message; }
    const title = String(req.body?.title || meta.title || '').trim();
    if (!title) return res.status(400).json({ error: `제목을 확인하지 못했습니다${fetchError ? ` (${fetchError})` : ''}. 제목을 직접 입력하세요.` });
    const saved = await saveItems(src, [{ externalId: finalUrl, url: finalUrl, title, postedAt: meta.date || '', body: [meta.description, meta.text].filter(Boolean).join('\n').slice(0, 8000), attachments: [], category: req.body?.category || undefined }]);
    await commit();
    const rec = allRecords({ type: 'inbox' }).find((r) => r.data.url === finalUrl && r.data.sourceId === src.id);
    res.json({ ok: true, added: saved.added, duplicate: !saved.added && !saved.changed, record: rec || null, fetchError });
  }));

  // 수집처 연결 테스트(저장하지 않음): 수집기를 실행해 응답 건수·제목 예시만 돌려준다
  app.post('/api/sources/:id/test', requireEditor, wrap(async (req, res) => {
    const src = getRecord(req.params.id);
    if (!src || src.type !== 'source') return res.status(404).json({ ok: false, error: '수집처가 없습니다.' });
    const r = await testSource(src);
    res.json(r);
  }));
  // 관리자 진단: 공식 기관 도메인만 GET 조회해 상태·형식을 확인(수집 주소 검증용)
  app.post('/api/collect/probe', requireAdmin, wrap(async (req, res) => {
    const url = String(req.body?.url || '');
    let host = '';
    try { host = new URL(url).hostname; } catch { return res.status(400).json({ error: 'URL 오류' }); }
    if (!PROBE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return res.status(400).json({ error: `허용된 공식 기관 도메인만 확인할 수 있습니다: ${PROBE_DOMAINS.join(', ')}` });
    const started = Date.now();
    try {
      const r = await safeFetch(url, { timeoutMs: 25000, maxBytes: 4 * 1024 * 1024 });
      res.json({ ok: r.ok, status: r.status, finalUrl: r.url, contentType: r.contentType, size: r.text.length, ms: Date.now() - started, text: r.text.slice(Math.max(0, Number(req.body?.offset) || 0), Math.max(0, Number(req.body?.offset) || 0) + Math.min(Number(req.body?.max) || 6000, 60000)) });
    } catch (e) {
      res.json({ ok: false, error: `${e.name}: ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`, ms: Date.now() - started });
    }
  }));

  // 키워드·AI 설정 기본값 복원용
  app.get('/api/collect/keywords/defaults', (req, res) => res.json({ groups: DEFAULT_KEYWORD_GROUPS, keywords: defaultKeywords() }));
  // 법령 최근 1년 제·개정 이력 소급 수집(추적 대상 법령, 시간 예산 안에서 나눠 처리)
  app.post('/api/laws/backfill', requireEditor, wrap(async (req, res) => {
    const started = Date.now();
    const timeLeft = () => 230000 - (Date.now() - started);
    const ids = Array.isArray(req.body?.lawIds) ? req.body.lawIds.map(Number) : null;
    const laws = allRecords({ type: 'law' }).filter((r) => r.data.track && (!ids || ids.includes(r.id)) && (req.body?.force || !r.data.historyBackfilledAt)).sort((a, b) => a.id - b.id);
    const results = []; const pending = [];
    for (const law of laws) {
      if (timeLeft() < 60000) { pending.push(law.id); continue; }
      try {
        const r = await backfillLawHistory(law, { days: Math.min(Number(req.body?.days) || 365, 730), timeLeft });
        results.push({ id: law.id, name: law.data.name, ...r });
        if (r.done === false) pending.push(law.id);
      } catch (e) {
        results.push({ id: law.id, name: law.data.name, error: e.message, needsSetup: !!e.needsSetup });
        if (e.needsSetup) break;
      }
      await commit();
    }
    await commit();
    await fdb().collection('law_backfill_runs').add({ at: now(), by: req.user.uid, results, pending }).catch(() => {});
    res.json({ results, pending });
  }));
  app.post('/api/law-changes/:id/analyze', requireEditor, wrap(async (req, res) => {
    const chg = getRecord(req.params.id);
    if (!chg || chg.type !== 'law_change') return res.status(404).json({ error: '변경사항이 없습니다.' });
    if (!aiStatus().enabled) return res.status(503).json({ error: 'AI가 연동되지 않았습니다(GEMINI_API_KEY 미설정).' });
    const owner=globalThis.crypto.randomUUID();
    if(!await aiLease(330000,owner))return res.status(409).json({error:'다른 분석이 실행 중입니다. 완료 후 확인하세요.'});
    let payload,status=200;
    try {
      const r = await analyzeLawChange(chg);
      await recordAiUsage({ ok: true, kind: 'manual', model: r.model, tokens: r.tokens });
      const rec = updateRecord(chg.id, lawAiPatch(chg, r), { userId: req.user.uid, action: 'ai-manual', extra: { lawAi: r, aiSuggestions: lawSuggestions(r, chg), aiError: null } });
      await commit();
      payload={record:rec};
    } catch (e) {
      if (!e.notSent) await recordAiUsage({ ok: false, kind: 'manual', quota: !!e.quota });
      status=e.quota ? 429 : e.status && e.status < 600 ? e.status : 502;
      payload={ error: e.quota ? 'Gemini 무료 사용량을 초과했습니다. 유료 모델로 자동 전환하지 않습니다.' : e.message };
    } finally { await aiRelease(owner); }
    res.status(status).json(payload);
  }));

  // 기존 수집 자료 소급 반영(재분류·메뉴 반영·AI 결과 연동·미분석 자료 대기열 등록·중복 확인·이력) — 시간 예산 안에서 나눠 처리
  app.post('/api/collect/reflect-all', requireEditor, wrap(async (req, res) => {
    const r = await reflectAll({ budgetMs: 200000, userId: req.user.uid, cursor: Number(req.body?.cursor) || 0, queueAi: req.body?.queueAi !== false });
    res.json(r);
  }));
  app.get('/api/collect/reflect-runs', wrap(async (req, res) => {
    const m = await fdb().doc('meta/reflect').get();
    res.json({ meta: m.exists ? m.data() : {}, runs: await reflectRuns(30) });
  }));
  app.post('/api/inbox/:id/reflect', requireEditor, wrap(async (req, res) => {
    const inb = getRecord(req.params.id);
    if (!inb || inb.type !== 'inbox') return res.status(404).json({ error: '수집 자료가 없습니다.' });
    const r = await reflectInbox(inb, { userId: req.user.uid });
    await commit();
    res.json(r);
  }));
  // 자동 반영 초안 → 정식 등록(담당자 확인)
  app.post('/api/records/:id/confirm-draft', requireEditor, wrap(async (req, res) => {
    const rec = getRecord(req.params.id);
    if (!rec || rec.deletedAt) return res.status(404).json({ error: '자료가 없습니다.' });
    const out = confirmDraft(rec, req.user.uid);
    const inb = rec.data.autoFrom ? getRecord(rec.data.autoFrom) : null;
    if (inb && !inb.deletedAt && inb.data.status !== '정식 등록') updateRecord(inb.id, { status: '정식 등록' }, { userId: req.user.uid });
    await commit();
    res.json({ record: out });
  }));
  // AI 추천 과제 확정: 담당자가 선택한 추천만 업무·콘텐츠·위험성평가 검토 과제로 등록
  app.post('/api/records/:id/suggestions/:idx/accept', requireEditor, wrap(async (req, res) => {
    const rec = getRecord(req.params.id);
    const idx = Number(req.params.idx);
    const sg = rec?.data.aiSuggestions?.[idx];
    if (!rec || rec.deletedAt || !sg) return res.status(404).json({ error: '추천 과제가 없습니다.' });
    if (sg.acceptedId && getRecord(sg.acceptedId) && !getRecord(sg.acceptedId).deletedAt) return res.json({ record: getRecord(sg.acceptedId), already: true });
    const created = await createSuggested(rec, sg, req.user.uid, req.body || {});
    link(created.id, rec.id);
    const list = rec.data.aiSuggestions.map((x, i) => (i === idx ? { ...x, acceptedId: created.id, acceptedAt: now() } : x));
    updateRecord(rec.id, {}, { userId: req.user.uid, action: 'suggestion-accepted', extra: { aiSuggestions: list } });
    await commit();
    res.json({ record: created });
  }));
  app.post('/api/records/:id/suggestions/:idx/dismiss', requireEditor, wrap(async (req, res) => {
    const rec = getRecord(req.params.id);
    const idx = Number(req.params.idx);
    if (!rec?.data.aiSuggestions?.[idx]) return res.status(404).json({ error: '추천 과제가 없습니다.' });
    const list = rec.data.aiSuggestions.map((x, i) => (i === idx ? { ...x, dismissedAt: now() } : x));
    updateRecord(rec.id, {}, { userId: req.user.uid, action: 'suggestion-dismissed', extra: { aiSuggestions: list } });
    await commit();
    res.json({ ok: true });
  }));

  // 관리자 진단: 국가법령정보센터 OPEN API 응답 원문(OC는 *** 처리)과 OC 형식 특징만 확인 — OC 값·길이는 반환하지 않는다
  app.post('/api/collect/law-diag', requireAdmin, wrap(async (req, res) => {
    const oc = env('lawOc');
    if (!oc) return res.json({ ok: false, error: 'LAW_API_OC 없음' });
    const shape = { hasAt: oc.includes('@'), hasSpace: /\s/.test(oc), nonAscii: /[^\x20-\x7e]/.test(oc), hasQuote: /["']/.test(oc), hasEquals: oc.includes('='), hasUrlChars: /[/?&:]/.test(oc) };
    const out = [];
    for (const q of ['target=law&type=JSON&query=산업안전보건법&display=3', 'target=law&type=XML&query=산업안전보건법&display=3', 'target=admrul&type=JSON&query=사업장 위험성평가에 관한 지침&display=3']) {
      const u = new URL('https://www.law.go.kr/DRF/lawSearch.do');
      u.searchParams.set('OC', oc);
      for (const [k, v] of new URLSearchParams(q)) u.searchParams.set(k, v);
      try {
        // 리다이렉트 여부 확인(주소의 경로만 기록, 쿼리·OC는 기록하지 않음)
        const first = await fetch(u.toString(), { redirect: 'manual', headers: { 'User-Agent': 'SafetyIntelligence/1.0 (+information monitoring)' } });
        const hop = { status: first.status, location: first.headers.get('location') ? new URL(first.headers.get('location'), u).pathname : null, setCookie: !!first.headers.get('set-cookie') };
        const r = await safeFetch(u.toString(), { timeoutMs: 20000, maxBytes: 200000, headers: { Referer: 'https://safteyintelligence.vercel.app/' } });
        out.push({ q, hop, status: r.status, finalPath: new URL(r.url).pathname, text: r.text.split(oc).join('***').split(encodeURIComponent(oc)).join('***').slice(0, 600) });
      } catch (e) { out.push({ q, error: String(e.message).split(oc).join('***') }); }
    }
    // 요청 형식 비교(어느 조건에서 '필수입력요소' 오류가 나는지 확인) — OC는 서버에서만 붙인다
    const variants = [];
    if (req.body?.variants) {
      const V = [
        ['https+UA없음', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML&query=산업안전보건법', {}],
        ['http', 'http://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML&query=산업안전보건법', null],
        ['브라우저UA', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML&query=산업안전보건법', { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' }],
        ['검색어없음', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML', null],
        ['본문ID', 'https://www.law.go.kr/DRF/lawService.do', 'target=law&type=XML&ID=001766', null],
        ['HTML', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=HTML&query=산업안전보건법', null],
        ['eflaw', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=eflaw&type=XML&query=산업안전보건법', null],
        ['Referer-saftey', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML&query=산업안전보건법', { 'User-Agent': 'SafetyIntelligence/1.0', Referer: 'https://safteyintelligence.vercel.app/' }],
        ['Referer-safety', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML&query=산업안전보건법', { 'User-Agent': 'SafetyIntelligence/1.0', Referer: 'https://safetyintelligence.vercel.app/' }],
        ['본문+Referer', 'https://www.law.go.kr/DRF/lawService.do', 'target=law&type=XML&ID=001766', { 'User-Agent': 'SafetyIntelligence/1.0', Referer: 'https://safteyintelligence.vercel.app/' }],
        ['OC뒤', 'https://www.law.go.kr/DRF/lawSearch.do', 'target=law&type=XML&query=산업안전보건법&OC=__OC__', null],
      ];
      for (const [name, base, q, hdr] of V) {
        const url = q.includes('__OC__') ? `${base}?${q.replace('__OC__', encodeURIComponent(oc))}` : `${base}?OC=${encodeURIComponent(oc)}&${q}`;
        try {
          const r = await fetch(url, { redirect: 'manual', headers: hdr || { 'User-Agent': 'SafetyIntelligence/1.0 (+information monitoring)' }, signal: AbortSignal.timeout(20000) });
          const t = (await r.text()).split(oc).join('***');
          variants.push({ name, status: r.status, location: r.headers.get('location') ? 'yes' : null, text: t.replace(/\s+/g, ' ').slice(0, 220) });
        } catch (e) { variants.push({ name, error: String(e.message).split(oc).join('***').slice(0, 200) }); }
      }
    }
    // 운영 서버의 외부 접속 IP(법령정보센터 등록 확인용 — 공개 IP 확인 서비스에는 아무 정보도 보내지 않음)
    let egressIp = null;
    if (req.body?.variants) { try { egressIp = (await (await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(8000) })).json()).ip; } catch { egressIp = '확인 실패'; } }
    // 관리자가 입력한 OC와 서버 환경변수가 같은지(참/거짓)만 반환 — 값은 반환하지 않음
    const expect = typeof req.body?.expectOc === 'string' ? req.body.expectOc.trim() : '';
    res.json({ ok: true, shape, ocMatchesExpected: expect ? expect === oc : undefined, out, variants, egressIp });
  }));
  app.post('/api/collect/setup', requireAdmin, wrap(async (req, res) => { res.json(await ensureCollectSetup({ force: true })); }));
}
