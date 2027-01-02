import zlib from 'node:zlib';
import {inspect as inspectBackup,safeExport,digest,diffPreview,BACKUP_SCOPE} from './backup36.js';
import {scheduled} from './schedule.js';
// Safety Intelligence API (Express) — Vercel 서버리스 함수와 로컬 개발 서버에서 공통으로 사용
// 저장소: Firebase Cloud Firestore / 인증: Firebase Authentication / 첨부파일: Firebase Storage
import { memberId } from '../shared/member.js';
import { publicArticles } from './member.js';
import { attachMember, registerMemberPublic, registerMemberRoutes, registerMemberAdmin, pubWriteGuard, flushStats } from './members.js';
import { aiJson, aiGate } from './ai3.js';
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import {
  now, getSettings, setSettings, allRecords, getRecord, createRecord, updateRecord, softDelete, restore, purgeMany,
  link, unlink, allLinks, allFilesMeta, putFile, getFile, markFileDeleted, addHistory, historyOf, DEFAULT_SETTINGS,
  sync, withUow, commit, allocId, stateStamp, changesSince, cachedUsers, publicUser, bumpState, newEpoch,
} from './store.js';
import { fdb, fbucket, firebaseStatus } from './firebase.js';
import { authenticate, requireAuth, requireEditor, requireAdmin, setupFirstAdmin, isSetupDone, createUser, updateUser, touchLogin, ensureAuthConfig, recordSignupRequest, logUserAdmin, userAdminLog, listSignupRequests, approveSignupRequest, rejectSignupRequest } from './users.js';
import { ENTITIES, RECORD_TYPES, titleOf, DEFAULT_TAXONOMY, kstToday } from '../shared/schema.js';
import { exportRecords, parseImport, templateFor } from './xlsx.js';
import { collectStatusAll, collectLogs, runNotifier } from './jobs.js';
import { registerCollectRoutes, dailyJob, analysisJob } from './collect/routes.js';
import { aiUsage } from './collect/analyze.js';
import { featureUsage, spikeAlerts } from '../shared/aiFeatureUsage.js';
import { oblGuard, draftsFromLawChange, OBL_DONE } from '../shared/obligation.js';
import { normalizeRows, RA_KINDS, cleanRaDefaults } from '../shared/raSheet.js';
import { analysisHours } from './collect/schedule.js';
import { aiStatus, runAi, AI_TASKS } from './ai.js';
import { safeFetch, extractMeta } from './netguard.js';
import { seedDemo, deleteDemo, seedBase } from './seed.js';
import { webConfig, envReport, env, adminCredentials } from './env.js';
import { deployRules } from './rules.js';
import { reclassifyPreview, reclassifyApply } from './reclassify.js';
import { DEFAULT_LIMITS3 } from './ai3.js';
import { costSummary, storageActual } from './costsummary.js';
import { registerCertRoutes, normalizeMock } from './certs.js';
import { registerDocImpactRoutes } from './docimpact.js';
import { registerGuardiansRoutes, registerGuardiansPublic } from './guardians.js';
import { registerPptRoutes, registerPptPublic } from './ppt.js';
import { registerEduRoutes } from './eduTools.js';
import { registerCreativeRoutes, registerCreativePublic } from './creative.js';
import { registerInspectRoutes } from './inspect.js';
import { registerInspect4Routes } from './inspect4.js';
import { registerInspect5Routes } from './inspect5.js';
import { registerInspect6Routes } from './inspect6.js';
import { registerImproveRoutes } from './improve.js';
import { registerImprove3Routes } from './improve3.js';
import { registerImprove4Routes } from './improve4.js';
import { registerImprove5Routes } from './improve5.js';
import { registerImprove6Routes } from './improve6.js';
import { registerCommand8Routes, bumpWriteSeq } from './command8.js';
import { registerWatch8Routes } from './watch8.js';
import { registerPlan8Routes } from './plan8.js';
import { registerInsight8Routes } from './insight8.js';
import { registerDiag8Routes } from './diag8.js';
import { registerExecReportRoutes } from './execreport.js';
import { registerDocReviewRoutes } from './docReview.js';
import { registerBundleRoutes } from './bundle.js';
import { registerIncidentFillRoutes } from './incidentFill.js';
import { registerAssistantRoutes } from './assistant.js';
import { registerMemoryRoutes } from './memory.js';
import { registerFollowupRoutes, findTaskDuplicates, autoLinkTask } from './followup.js';
import { registerRaRoutes } from './raSheet.js'; // 5.5-H 위험성평가 AI 행 초안·Excel/PPTX
import { registerAutomationRoutes, runDailyAutomations } from './automation.js';
import { fileText } from './doctext.js';
import { usageCtx, flushUsage, usageReport, pendingUsage } from './usage.js';
import { stateField } from './store.js';
import { registerImpactRoutes } from './impact.js';
import { registerReviewRoutes } from './review.js';
import { registerTaskRoutes, propagateParent } from './tasks.js';
import { registerRecRoutes } from './recs.js';
import { registerDiagRoutes, recordAdminOp } from './diag.js';
import { siteGuard, filterForUser, canSee, canActOnTask, isSiteUser, redactHistory } from './access.js';
import { registerBaseRoutes, propagateRename, prepareImportRow, importDuplicates, MASTER_TYPES } from './base.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// Vercel rewrite(/api/:path* → /api?__p=:path*)로 들어온 경우 원래 경로를 복원
app.use((req, _res, next) => {
  const u = new URL(req.url, 'http://x');
  if (u.searchParams.has('__p')) {
    const p = u.searchParams.get('__p');
    u.searchParams.delete('__p');
    const qs = u.searchParams.toString();
    req.url = `/api/${p}${qs ? `?${qs}` : ''}`;
  }
  next();
});
app.use(express.json({ limit: '4mb', verify: (req, _res, buf) => { if (req.url.startsWith('/api/guardians/')) req.rawBody = buf; } }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });
const ALLOWED_EXT = /\.(pdf|pptx?|docx?|xlsx?|csv|hwpx?|png|jpe?g|gif|webp|bmp|txt|zip)$/i;
const MAX_FILE = 50 * 1024 * 1024;
// 위험한 파일 이름: 실행 파일 확장자가 이름 중간에 있거나(이중 확장자), 방향 제어·제어 문자로 확장자를 속이는 경우
const DANGER_EXT = /\.(exe|com|bat|cmd|scr|pif|msi|msp|dll|cpl|jar|js|jse|vbs|vbe|wsf|wsh|hta|ps1|psm1|lnk|reg|sh|apk|app|dmg|iso|img|vhdx?)(\.|$)/i;
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
export function fileNameProblem(name) {
  if (!name) return '파일 이름 없음';
  if (BAD_CHARS.test(name)) return '파일 이름에 허용되지 않는 제어 문자 포함';
  // 5.5-B 안내 문구 구분: 마지막 확장자가 실행 파일이면 '실행 파일 형식', 이름 중간에 숨어 있으면 '이중 확장자'
  if (DANGER_EXT.test(name)) { const last = (/\.[^.]+$/.exec(name) || [''])[0]; return DANGER_EXT.test(last) ? '실행 파일 형식(업로드 불가)' : '실행 파일 형식이 포함된 이름(이중 확장자)'; }
  if (!ALLOWED_EXT.test(name)) return '허용되지 않는 파일 형식';
  return '';
}
// 업로드된 내용의 앞부분(매직 바이트)으로 실행 파일 여부와 확장자 일치 여부 확인
export function contentProblem(name, head) {
  const b = head || Buffer.alloc(0);
  const hex = b.subarray(0, 8).toString('hex');
  if (hex.startsWith('4d5a') || hex.startsWith('7f454c46') || /^(cafebabe|feedface|feedfacf|cffaedfe|cefaedfe)/.test(hex) || b.subarray(0, 2).toString() === '#!') return '실행 파일 내용으로 확인되어 등록하지 않았습니다';
  const ext = (String(name).match(/\.(\w+)$/) || [])[1]?.toLowerCase() || '';
  const zipLike = ['docx', 'pptx', 'xlsx', 'hwpx', 'zip'];
  if (zipLike.includes(ext) && b.length >= 4 && !hex.startsWith('504b')) return `확장자(.${ext})와 실제 내용이 일치하지 않습니다`;
  if (ext === 'pdf' && b.length >= 4 && !b.subarray(0, 1024).toString('latin1').includes('%PDF')) return '확장자(.pdf)와 실제 내용이 일치하지 않습니다';
  return '';
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ───────── 공개 엔드포인트 (Firestore 동기화 불필요) ─────────
app.get('/api/health', wrap(async (req, res) => {
  const fb = firebaseStatus();
  const checks = {};
  if (fb.configured) {
    try { await fdb().doc('meta/state').get(); checks.firestore = 'ok'; } catch (e) { checks.firestore = `오류: ${e.message}`; }
    try { const [exists] = await fbucket().exists(); checks.storage = exists ? 'ok' : `버킷 없음: ${fb.bucket}`; } catch (e) { checks.storage = `오류: ${e.message}`; }
  }
  const wc = webConfig();
  res.json({
    ok: fb.configured && checks.firestore === 'ok',
    time: now(),
    firebase: { ...fb, webConfigComplete: !!(wc.apiKey && wc.projectId && wc.appId) },
    checks,
    ai: aiStatus(),
    cron: { analysisHoursKst: Object.values(analysisHours), analysisMinute: 30, secretConfigured: !!env('cronSecret') },
    envNames: envReport(), // 설정된 환경변수 "이름"만 표시 (값은 표시하지 않음)
  });
}));
app.get('/api/config', (req, res) => {
  const wc = webConfig();
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json({ firebase: wc, emulator: process.env.FIREBASE_AUTH_EMULATOR_HOST ? { auth: process.env.FIREBASE_AUTH_EMULATOR_HOST, storage: process.env.FIREBASE_STORAGE_EMULATOR_HOST } : null });
});

// ───────── 요청 단위: 쓰기 묶음 + 캐시 동기화 + 인증 ─────────
app.use('/api', (req, res, next) => usageCtx.run({ feature: `${req.method} ${req.path.split('?')[0]}` }, () => withUow(() => next())));
app.use('/api', wrap(async (req, res, next) => {
  // 조회 요청은 같은 인스턴스에서 2초 이내 재확인 생략(meta/state 반복 읽기 절감). 변경 요청은 항상 최신 상태 확인.
  // 수집 상태는 다른 인스턴스에서 방금 변경한 자동 분석 설정과 대기 건수를 즉시 반영한다.
  const cacheable = req.method === 'GET' && !req.path.startsWith('/cron/') && !['/collect/status','/ai/center'].includes(req.path);
  await sync({ maxAgeMs: cacheable ? 2000 : 0 });
  await flushUsage(fdb); // 1분에 한 번만 저장
  const u = await authenticate(req);
  if (u?.blocked) { req.blocked = u; await attachMember(req); } else if (u) req.user = u;
  next();
}));
// 8단계 6차: 쓰기 요청(시작·성공 응답)마다 종합상황실 계산 캐시의 쓰기 순번을 올린다(records 밖 컬렉션 변경도 같은 인스턴스에서 즉시 반영)
const READ_POST = /^\/cc8\/(ask|orders\/\d+\/files\/zip)$/; // 자료를 바꾸지 않는 POST(데이터 질문·업무지시 첨부 묶음)는 캐시를 비우지 않는다
app.use('/api', (req, res, next) => { if (req.method !== 'GET' && req.method !== 'HEAD' && !READ_POST.test(req.path)) { bumpWriteSeq(); res.on('finish', bumpWriteSeq); } next(); });
app.use('/api', siteGuard); // 사업장 담당자: 허용 목록 외 API 차단

// ───────── 정기 작업 (Vercel Cron) ─────────
app.get('/api/cron/daily', wrap(async (req, res) => {
  const secret = env('cronSecret');
  if (secret) {
    if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'unauthorized' });
  } else {
    // CRON_SECRET 미설정 시: Vercel Cron 요청(user-agent)만 받고, 위조 호출에 대비해 20시간에 1회로 제한한다.
    if (!/^vercel-cron\//.test(req.headers['user-agent'] || '')) return res.status(401).json({ error: 'unauthorized' });
    const ref = fdb().doc('meta/cron');
    const allowed = await fdb().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const last = s.exists ? Date.parse(s.data().lastRunAt) : 0;
      if (Date.now() - last < 20 * 3600 * 1000) return false;
      tx.set(ref, { lastRunAt: now() }, { merge: true });
      return true;
    });
    if (!allowed) return res.status(429).json({ error: 'already ran recently' });
  }
  const r = await scheduled('daily', kstToday(), () => dailyJob({ totalMs: 280000 }));
  // 5-L 관리자가 켠 '매일' 자동화 규칙만(기본 없음). 실패해도 일일 작업 결과에 영향 없음
  const automations = await runDailyAutomations().catch((e) => [{ error: String(e.message || e).slice(0, 120) }]);
  await flushUsage(fdb, { force: true });
  await flushStats().catch(() => {});
  res.json({ ok: true, at: now(), ...r, automations });
}));

// 새 분석 예약은 인증된 요청만 허용한다. 중복 전달은 한국 날짜·시간대별 한 번으로 제한한다.
for (const slot of Object.keys(analysisHours)) {
  app.get('/api/cron/analysis-' + slot, wrap(async (req, res) => {
    const secret = env('cronSecret');
    if (!secret || req.headers.authorization !== 'Bearer ' + secret)
      return res.status(401).json({ error: 'unauthorized' });
    const result = await scheduled(slot, kstToday(), () => analysisJob(slot));
    await flushUsage(fdb, { force:true });
    res.json({ ok:true, slot, ...result });
  }));
}

// ───────── 인증 ─────────
app.get('/api/auth/state', wrap(async (req, res) => {
  const done = await isSetupDone();
  const signIn = await ensureAuthConfig();
  const id = done && req.member && memberId(req.blocked);
  if (id) {
    // member.articles: 기존(32beee6) 필드 유지하되 최근 30건만 — 전체 목록은 /api/pub/feed(로그인마다 수십 KB 전송 방지)
    return res.json({ needsSetup: false, member: { id, level: req.member.level, articles: publicArticles(allRecords({ type: 'inbox' })).slice(0, 30) } });
  }
  let blocked = null;
  if (req.memberBlocked) blocked = req.memberBlocked;
  else if (req.blocked) {
    const b = req.blocked;
    if (b.unregistered) {
      const requested = await recordSignupRequest(b).catch(() => false);
      blocked = requested
        ? `등록되지 않은 계정입니다 (${b.email}). 관리자에게 사용 승인을 요청했습니다. 승인 후 다시 로그인하세요.`
        : `등록되지 않은 계정입니다${b.email ? ` (${b.email})` : ''}. 관리자에게 사용자 등록을 요청하세요.`;
    } else blocked = '사용이 중지된 계정입니다. 관리자에게 문의하세요.';
  }
  if (req.user) {
    const me = cachedUsers().find((x) => x.uid === req.user.uid);
    if (!me?.lastLogin || Date.now() - new Date(me.lastLogin).getTime() > 10 * 60 * 1000) touchLogin(req.user.uid);
  }
  res.json({ needsSetup: !done, signInError: signIn.ok ? null : signIn.error, googleSignIn: !!signIn.google, user: req.user || null, blocked });
}));
app.post('/api/auth/setup', wrap(async (req, res) => {
  const { email, name, password, withDemo } = req.body || {};
  const uid = await setupFirstAdmin({ email: String(email || '').trim(), name: String(name || '').trim(), password });
  await sync();
  await seedBase(uid);
  if (withDemo) await seedDemo(uid);
  await commit();
  const rules = await deployRules().catch((e) => ({ error: e.message }));
  const signIn = await ensureAuthConfig();
  res.json({ ok: true, rules, signIn });
}));

// 세이프티 가디언스 서버 간 연동(로그인 대신 HMAC 서명으로 인증)
registerGuardiansPublic(app, { wrap });
registerPptPublic(app, { wrap });
registerCreativePublic(app, { wrap });
// 4단계 회원 서비스: 공개 자료·아이디 확인·복구(로그인 불필요), 개인 기능(회원·사내 사용자 본인 자료)
registerMemberPublic(app, { wrap });
registerMemberRoutes(app, { wrap, aiJson, aiGate });
registerMemoryRoutes(app, { wrap }); // 5.5-F 계정별 AI 업무 기억(본인 것만, /api/me 로그인 확인 아래)

app.use('/api', (req, res, next) => (req.path.startsWith('/auth/') ? next() : requireAuth(req, res, next)));
app.use('/api/records', pubWriteGuard); // 공개 콘텐츠·공개범위는 전용 화면(승인 절차)에서만 변경
registerMemberAdmin(app, { wrap });

// ───────── 초기 데이터 로딩 / 동기화 ─────────
const usersForClient = () => cachedUsers().map(publicUser).map((u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active }));
// 5.5-P 큰 응답은 gzip 으로 보낸다(서버 함수 응답 크기 한도 여유와 전송량 절감). 브라우저가 자동으로 푼다
function sendLarge(req, res, obj) {
  const json = JSON.stringify(obj);
  if (json.length < 100_000 || !/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return res.type('application/json').send(json);
  res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
  return res.end(zlib.gzipSync(json));
}
// 9단계 2차: 재접속 때 브라우저가 가진 공개 수집자료(수집함)는 바뀐 것만 보낸다.
// 브라우저는 수집함 자료를 검토 메모(memo·trackNote)를 빼고 보관하므로, 메모가 있는 자료는 늘 보낸다.
// 삭제는 변경 번호가 올라가 deletedAt과 함께 보낸다. epoch(영구 삭제·복원)가 바뀌었거나 번호가 맞지 않으면 전체를 보낸다.
export const BOOT_CACHE_TYPES = ['inbox'];
const hasNote = (r) => !!(r.data?.memo || r.data?.trackNote);
export function bootRecords(user, query, stamp, settings) {
  const since = Number(query.cacheSince);
  const ok = settings.bootCache !== false && !isSiteUser(user) && query.cacheType === 'inbox' && query.cacheEpoch === stamp.epoch && Number.isInteger(since) && since >= 0 && since <= stamp.rev;
  if (!ok) return { records: allRecords(), cached: null };
  const records = [];
  for (const r of allRecords({ includeDeleted: true })) {
    if (!BOOT_CACHE_TYPES.includes(r.type)) { if (!r.deletedAt) records.push(r); continue; }
    if (r.rev === undefined || r.rev > since || (!r.deletedAt && hasNote(r))) records.push(r);
  }
  return { records, cached: { types: BOOT_CACHE_TYPES, since } };
}
app.get('/api/bootstrap', wrap(async (req, res) => {
  runNotifier().catch((e) => console.error('notifier', e)); // 10분 간격 제한 내에서 알림 점검
  const s = getSettings();
  const [collect, saved, reports] = await Promise.all([collectStatusAll(), savedSearches(req.user.uid), reportList()]);
  const stamp = stateStamp();
  const br = bootRecords(req.user, req.query, stamp, s);
  sendLarge(req, res, {
    user: req.user,
    users: usersForClient(),
    settings: { ...s, taxonomy: s.taxonomy || DEFAULT_TAXONOMY },
    ...filterForUser(req.user, { records: br.records, links: allLinks(), files: allFilesMeta() }),
    cached: br.cached,
    collect: isSiteUser(req.user) ? {} : collect,
    savedSearches: saved,
    reports: isSiteUser(req.user) ? [] : reports,
    ai: aiStatus(),
    aiTasks: Object.fromEntries(Object.entries(AI_TASKS).map(([k, v]) => [k, v.label])),
    stamp,
    serverTime: now(),
  });
}));

// 증분 동기화: since(rev) 이후 바뀐 레코드만 전달. epoch가 바뀌었으면(영구 삭제·복원) 전체 전달.
app.get('/api/records/sync', wrap(async (req, res) => {
  const stamp = stateStamp();
  const since = Number(req.query.since);
  const full = req.query.epoch !== stamp.epoch || !Number.isFinite(since);
  const ch = full ? { records: allRecords({ includeDeleted: true }) } : changesSince(since);
  const unread = await unreadCount(req.user.uid);
  const site = isSiteUser(req.user);
  res.json({ full, stamp, ...filterForUser(req.user, { records: ch.records, links: allLinks(), files: allFilesMeta() }), collect: site ? {} : await collectStatusAll(), unread });
}));

// 미읽음 알림 수: 사용자별 60초 캐시(알림 생성 시 notifyRev 변경으로 즉시 갱신)
const unreadCache = new Map();
async function unreadCount(uid, { fresh = false } = {}) {
  const rev = stateField('notifyRev') || 0;
  const c = unreadCache.get(uid);
  if (!fresh && c && c.rev === rev && Date.now() - c.at < 60000) return c.n;
  const n = await fdb().collection(`users/${uid}/notifications`).where('read_at', '==', null).count().get().then((s) => s.data().count).catch(() => null);
  unreadCache.set(uid, { rev, at: Date.now(), n });
  return n;
}

// ───────── 중복 감지 ─────────
const norm = (s) => String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
function bigrams(s) { const out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; }
function similarity(a, b) {
  const A = bigrams(a); const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
export function findDuplicates(type, data, excludeId) {
  const tk = ENTITIES[type].titleKey;
  const t = norm(data[tk]);
  const url = String(data.url || '').trim().replace(/\/$/, '');
  const out = [];
  for (const r of allRecords({ type })) {
    if (r.id === excludeId) continue;
    const rt = norm(r.data[tk]);
    const ru = String(r.data.url || '').trim().replace(/\/$/, '');
    if ((url && ru && url === ru) || (t && rt === t) || (t.length > 8 && similarity(t, rt) >= 0.8)) out.push({ id: r.id, code: r.code, title: titleOf(r), reason: url && ru === url ? '동일 원문 URL' : rt === t ? '동일 제목' : '유사 제목' });
  }
  return out.slice(0, 10);
}
app.post('/api/records/check-duplicates', (req, res) => {
  const { type, data, excludeId } = req.body || {};
  if (!ENTITIES[type]) return res.status(400).json({ error: '유형 오류' });
  res.json({ duplicates: type === 'task' ? findTaskDuplicates(data || {}, { excludeId: Number(excludeId) || null }) : findDuplicates(type, data || {}, excludeId) });
});

// ───────── 레코드 CRUD ─────────
const DUP_TYPES = new Set(['info', 'incident', 'law_change', 'doc']);
// 유형별 저장 전 규칙(3단계): 모의심사 배점은 적용 심사기준 값으로만
function preSave(type, data, before, uid) {
  if (type === 'mock') return normalizeMock(data, before);
  // 7-O 아차사고·양호사례: 새로 등록하면 검토 전 상태로 시작, 상태를 바꾸면 확인자·확인일을 함께 기록(일반 편집 화면에서도)
  if (type === 'nearmiss' || type === 'goodcase') {
    const first = type === 'nearmiss' ? '접수(검토 전)' : '후보(검토 전)';
    delete data.confirmedBy; delete data.confirmedAt;
    if (!before) data.status = first;
    else if ('status' in data && data.status !== before.data.status) { const done = data.status && data.status !== first; data.confirmedBy = done ? uid || '' : ''; data.confirmedAt = done ? kstToday() : ''; }
  }
  return data;
}

app.post('/api/records', requireEditor, wrap(async (req, res) => {
  const { type, data, links = [], force } = req.body || {};
  if (!RECORD_TYPES.includes(type)) return res.status(400).json({ error: '알 수 없는 데이터 유형입니다.' });
  if (type === 'execreport') return res.status(400).json({ error: '경영진 업무보고는 보고서 만들기 화면에서 작성하세요.' });
  if (DUP_TYPES.has(type) && !force) {
    const dups = findDuplicates(type, data || {});
    if (dups.length) return res.status(409).json({ error: '중복 가능성이 있는 자료가 있습니다.', duplicates: dups });
  }
  if (type === 'task' && !force) { const td = findTaskDuplicates(data || {}); if (td.length) return res.status(409).json({ error: '같은 업무가 이미 처리 중입니다.', duplicates: td }); } // 5.5-G
  if (type === 'ra' && Array.isArray(data?.sheetRows)) data.sheetRows = normalizeRows(data.sheetRows, data); // 5-H
  if (type === 'ra' && data?.raKind && !RA_KINDS.includes(data.raKind)) return res.status(400).json({ error: '정해진 평가 작업 유형(10종) 중에서 고르세요.' }); // 5.5-H
  if (type === 'obligation') { const g = oblGuard(null, { status: '적용 여부 검토 필요', ...(data || {}) }); if (g) return res.status(400).json({ error: g }); } // 5-F
  const rec = await createRecord(type, preSave(type, data || {}, null, req.user.uid), { userId: req.user.uid });
  for (const id of links) if (getRecord(id)) link(rec.id, id);
  if (type === 'task') autoLinkTask(getRecord(rec.id), req.user); // 5.5-G 적힌 관리번호·관련 사고사례 자동 연결
  await commit();
  res.json({ record: getRecord(rec.id) || rec });
}));

app.post('/api/records/bulk-create', requireEditor, wrap(async (req, res) => {
  const { type, rows = [], skipDuplicates = true } = req.body || {};
  if (!RECORD_TYPES.includes(type) || type === 'execreport') return res.status(400).json({ error: '알 수 없는 데이터 유형입니다.' });
  const created = []; const skipped = []; const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (skipDuplicates && DUP_TYPES.has(type) && findDuplicates(type, row).length) { skipped.push(i + 1); continue; }
    if (skipDuplicates && type === 'task' && findTaskDuplicates(row || {}).length) { skipped.push(i + 1); continue; } // 5.5-G
    try { created.push((await createRecord(type, preSave(type, row, null, req.user.uid), { userId: req.user.uid })).id); } catch (e) { errors.push(`${i + 1}행: ${e.message}`); }
  }
  await commit();
  res.json({ created: created.length, skipped, errors });
}));

// 확정된 경영진 업무보고는 일반 편집·복제·일괄 수정으로 바꿀 수 없다(메모만 허용)
const finalLocked = (rec) => rec?.type === 'execreport' && rec.data?.status === '확정';
// 5-D 관련 자료 제안 숨김/다시 표시(관리자, 자료에 기록·이력 남김, 실제 연결(link)은 바꾸지 않음)
app.post('/api/records/:id/related-hide', requireAdmin, wrap(async (req, res) => {
  const rec = getRecord(req.params.id); if (!rec || rec.deletedAt) return res.status(404).json({ error: '자료를 찾을 수 없습니다.' });
  const target = Number(req.body?.targetId); if (!getRecord(target)) return res.status(400).json({ error: '대상 자료가 없습니다.' });
  const cur = new Set((Array.isArray(rec.data.relatedHidden) ? rec.data.relatedHidden : []).map(Number));
  if (req.body?.show) cur.delete(target); else cur.add(target);
  if (cur.size > 200) return res.status(400).json({ error: '숨김은 자료당 200건까지입니다.' });
  updateRecord(rec.id, {}, { userId: req.user.uid, extra: { relatedHidden: [...cur] } });
  addHistory(rec.id, req.user.uid, 'related-hide', [{ field: 'relatedHidden', from: '', to: `${req.body?.show ? '다시 표시' : '숨김'} ${getRecord(target).code}` }]);
  await commit();
  res.json({ ok: true, hidden: [...cur] });
}));
// 5-F 법규 이행: 법령 변경 → 이행 항목 초안(사용자 확인, AI 호출 없음) / 관리자 이행 확인(증빙 필요)
app.post('/api/obligations/from-law-change/:id', requireEditor, wrap(async (req, res) => {
  const lc = getRecord(req.params.id); if (!lc || lc.type !== 'law_change' || lc.deletedAt) return res.status(404).json({ error: '법령 변경 자료를 찾을 수 없습니다.' });
  const law = lc.data.lawId ? getRecord(lc.data.lawId) : null;
  const drafts = draftsFromLawChange(lc, law?.data?.name || '');
  if (!drafts.length) return res.status(400).json({ error: '근거 법령명이 연결되지 않아 이행 항목을 만들 수 없습니다. 법령 변경 자료에 법령을 먼저 연결하세요.' });
  if (req.body?.confirm !== true) return res.json({ preview: drafts });
  const exist = allRecords({ type: 'obligation' }).filter((r) => Number(r.data.lawChange) === lc.id);
  const made = [];
  for (const d of drafts) {
    if (exist.some((r) => String(r.data.site || '') === String(d.site || ''))) continue; // 같은 사업장 중복 생성 방지
    const r = await createRecord('obligation', d, { userId: req.user.uid }); link(r.id, lc.id); made.push(r.id);
  }
  await commit();
  res.json({ created: made.length, skipped: drafts.length - made.length, ids: made });
}));
app.post('/api/obligations/:id/confirm', requireAdmin, wrap(async (req, res) => {
  const r = getRecord(req.params.id); if (!r || r.type !== 'obligation' || r.deletedAt) return res.status(404).json({ error: '이행 항목을 찾을 수 없습니다.' });
  if (r.data.status !== '이행 확인 요청') return res.status(409).json({ error: "'이행 확인 요청' 상태인 항목만 확인할 수 있습니다." });
  const hasFile = allFilesMeta().some((f) => Number(f.record_id) === r.id && !f.deleted);
  if (!String(r.data.evidence || '').trim() && !hasFile) return res.status(400).json({ error: '증빙 설명 또는 첨부 증빙이 없어 확인할 수 없습니다.' });
  if (req.body?.confirm !== true) return res.status(400).json({ error: '확인 표시(confirm)가 필요합니다.' });
  updateRecord(r.id, {}, { userId: req.user.uid, action: 'obligation-confirm', extra: { status: OBL_DONE, confirmedBy: req.user.uid, confirmedAt: now(), reviewNote: String(req.body?.note || r.data.reviewNote || '').slice(0, 1000) } });
  addHistory(r.id, req.user.uid, 'obligation-confirm', [{ field: 'status', from: r.data.status, to: OBL_DONE }]);
  await commit();
  res.json({ ok: true });
}));
app.patch('/api/records/:id', requireEditor, wrap(async (req, res) => {
  const before = getRecord(req.params.id);
  if (finalLocked(before)) { const keys = Object.keys(req.body?.data || {}); if (keys.some((k) => k !== 'memo')) return res.status(409).json({ error: '확정된 보고서는 바꿀 수 없습니다(메모만 수정 가능). 고칠 때는 새 판을 만드세요.' }); }
  if (before?.type === 'execreport' && req.body?.data && 'status' in req.body.data && req.body.data.status === '확정') return res.status(400).json({ error: '확정은 보고서 화면의 확정 기능으로만 할 수 있습니다.' });
  const oldName = before?.data?.name;
  const body = before ? preSave(before.type, { ...(req.body?.data || {}) }, before, req.user.uid) : { ...(req.body?.data || {}) };
  // 사업장 이행 절차 중인 업무의 상태·최종 확인은 절차 API(/api/tasks/:id/flow)로만 바꾼다
  if (before?.type === 'task' && before.data.flow) { delete body.flow; delete body.finalBy; delete body.finalAt; }
  if (before?.type === 'ra' && Array.isArray(body.sheetRows)) body.sheetRows = normalizeRows(body.sheetRows, { ...before.data, ...body }); // 5-H 계산값은 입력한 빈도·강도로만
  if (before?.type === 'ra' && body.raKind && !RA_KINDS.includes(body.raKind)) return res.status(400).json({ error: '정해진 평가 작업 유형(10종) 중에서 고르세요.' }); // 5.5-H
  if (before?.type === 'obligation') { const g = oblGuard(before.data, { ...before.data, ...body }); if (g) return res.status(400).json({ error: g }); } // 5-F
  const rec = updateRecord(req.params.id, body, { userId: req.user.uid });
  if (rec.type === 'task') { propagateParent(before, rec, req.user.uid); autoLinkTask(getRecord(rec.id), req.user); }
  // 기준정보(공정·설비·위험요인 등) 이름 변경 시 사업장 등에서 선택한 값도 함께 바꾼다
  if (MASTER_TYPES.includes(rec.type) && oldName && rec.data.name !== oldName) propagateRename(rec.type, oldName, rec.data.name, req.user.uid);
  await commit();
  res.json({ record: getRecord(rec.id) });
}));

app.post('/api/records/bulk-update', requireEditor, wrap(async (req, res) => {
  const { ids = [], patch = {}, mode = 'set' } = req.body || {};
  let n = 0;
  for (const id of ids) {
    const rec = getRecord(id);
    if (!rec || rec.deletedAt || finalLocked(rec) || (rec.type === 'execreport' && patch.status === '확정')) continue;
    let p = patch;
    if (mode === 'add') { // 다중값 필드에 값 추가
      p = {};
      for (const [k, v] of Object.entries(patch)) p[k] = [...new Set([...(rec.data[k] || []), ...(Array.isArray(v) ? v : [v])])];
    }
    if (rec.type === 'task' && rec.data.flow) { p = { ...p }; delete p.flow; delete p.finalBy; delete p.finalAt; }
    const upd = updateRecord(id, p, { userId: req.user.uid, action: 'bulk-update' }); n++;
    if (rec.type === 'task') propagateParent(rec, upd, req.user.uid);
  }
  await commit();
  res.json({ updated: n });
}));

app.post('/api/records/:id/duplicate', requireEditor, wrap(async (req, res) => {
  const src = getRecord(req.params.id);
  if (!src || src.deletedAt) return res.status(404).json({ error: '원본을 찾을 수 없습니다.' });
  if (src.type === 'execreport') return res.status(400).json({ error: '경영진 업무보고는 보고서 화면의 \'새 판 만들기\'로 복사하세요.' });
  const data = structuredClone(src.data);
  const tk = ENTITIES[src.type].titleKey;
  if (src.type === 'checklist' && req.body?.fromTemplate) {
    data.isTemplate = false;
    data.title = req.body.title || data.title.replace(/\s*\(템플릿\)$/, '');
    data.items = (data.items || []).map((i) => ({ ...i, id: undefined, result: '미확인', done: false, checkedAt: '', evidence: '', fix: '', memo: '' }));
  } else {
    data[tk] = `${data[tk]} (복제)`;
    if (data.favorite) data.favorite = false;
  }
  const rec = await createRecord(src.type, data, { userId: req.user.uid });
  link(rec.id, src.id);
  await commit();
  res.json({ record: rec });
}));

app.delete('/api/records/:id', requireEditor, wrap(async (req, res) => {
  if (finalLocked(getRecord(req.params.id)) && req.user.role !== 'admin') return res.status(403).json({ error: '확정된 보고서는 관리자만 삭제할 수 있습니다.' });
  const rec = softDelete(req.params.id, req.user.uid);
  if (!rec) return res.status(404).json({ error: '대상을 찾을 수 없습니다.' });
  await commit();
  res.json({ ok: true });
}));
app.post('/api/records/bulk-delete', requireEditor, wrap(async (req, res) => {
  const ids = (req.body?.ids || []).map(Number).filter((id) => !(finalLocked(getRecord(id)) && req.user.role !== 'admin'));
  for (const id of ids) softDelete(id, req.user.uid);
  await commit();
  res.json({ deleted: ids.length });
}));

app.get('/api/records/:id/history', wrap(async (req, res) => {
  if (!canSee(req.user, getRecord(req.params.id))) return res.status(404).json({ error: '자료를 찾을 수 없습니다.' });
  const names = new Map(cachedUsers().map((u) => [u.uid, u.name]));
  const rows = redactHistory(req.user, await historyOf(req.params.id));
  res.json({ history: rows.map((r) => ({ ...r, user_name: names.get(r.user_id) || '' })) });
}));

// ───────── 관계 연결 ─────────
app.post('/api/links', requireEditor, wrap(async (req, res) => {
  const { a, b } = req.body || {};
  if (!getRecord(a) || !getRecord(b)) return res.status(404).json({ error: '연결 대상을 찾을 수 없습니다.' });
  link(a, b);
  addHistory(Number(a), req.user.uid, 'link', [{ field: '_link', from: '', to: `${getRecord(b).code} ${titleOf(getRecord(b))}` }]);
  addHistory(Number(b), req.user.uid, 'link', [{ field: '_link', from: '', to: `${getRecord(a).code} ${titleOf(getRecord(a))}` }]);
  await commit();
  res.json({ ok: true });
}));
app.delete('/api/links', requireEditor, wrap(async (req, res) => {
  const { a, b } = req.body || {};
  unlink(a, b);
  await commit();
  res.json({ ok: true });
}));

// ───────── 휴지통 ─────────
const deleteObject = (p) => fbucket().file(p).delete({ ignoreNotFound: true });
app.get('/api/trash', (req, res) => {
  res.json({ records: allRecords({ includeDeleted: true }).filter((r) => r.deletedAt).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)) });
});
app.post('/api/trash/:id/restore', requireEditor, wrap(async (req, res) => {
  const rec = restore(req.params.id, req.user.uid);
  if (!rec) return res.status(404).json({ error: '복구할 자료가 없습니다.' });
  await commit();
  res.json({ record: rec });
}));
app.delete('/api/trash/:id', requireAdmin, wrap(async (req, res) => {
  const rec = getRecord(req.params.id);
  if (!rec?.deletedAt) return res.status(400).json({ error: '휴지통에 있는 자료만 영구 삭제할 수 있습니다.' });
  await purgeMany([rec.id], { deleteObject });
  res.json({ ok: true });
}));
app.delete('/api/trash', requireAdmin, wrap(async (req, res) => {
  const ids = allRecords({ includeDeleted: true }).filter((r) => r.deletedAt).map((r) => r.id);
  await purgeMany(ids, { deleteObject });
  res.json({ purged: ids.length });
}));

// ───────── 첨부파일 (Firebase Storage) ─────────
// 1) prepare: 서버가 파일 ID와 저장 경로를 발급 → 2) 브라우저가 Storage에 직접 업로드(보안 규칙 적용)
// → 3) commit: 서버가 Storage에 실제로 올라간 것을 확인한 뒤 메타데이터 등록
// 첨부: 본사(관리자·담당자) 또는 사업장 담당자(자기 사업장 업무의 증빙·사진만)
const fileWriter = (req, res, next) => {
  if (isSiteUser(req.user)) return canActOnTask(req.user, getRecord(req.body?.recordId)) ? next() : res.status(403).json({ error: '배정된 사업장 업무에만 증빙자료를 첨부할 수 있습니다.' });
  return requireEditor(req, res, next);
};
app.post('/api/files/prepare', fileWriter, wrap(async (req, res) => {
  const { recordId, files = [] } = req.body || {};
  if (recordId && !getRecord(recordId)) return res.status(404).json({ error: '대상 자료가 없습니다.' });
  const out = [];
  for (const f of files.slice(0, 20)) {
    const name = String(f.name || '').slice(0, 200);
    const why = fileNameProblem(name);
    if (why) { out.push({ name, rejected: why }); continue; }
    if (Number(f.size) > MAX_FILE) { out.push({ name, rejected: '50MB 초과' }); continue; }
    if (!(Number(f.size) > 0)) { out.push({ name, rejected: '빈 파일' }); continue; }
    // 중복파일 해시 확인(브라우저가 계산한 SHA-256): 같은 내용이 이미 있으면 알려 주고, 등록 여부는 사용자가 정한다
    const hash = /^[a-f0-9]{64}$/.test(String(f.hash || '')) ? String(f.hash) : null;
    const same = hash ? allFilesMeta().find((x) => (x.fileHash === hash || x.uploadHash === hash) && (!isSiteUser(req.user) || canSee(req.user, getRecord(x.record_id)))) : null;
    const duplicate = same ? { id: same.id, name: same.original_name, recordId: same.record_id, code: getRecord(same.record_id)?.code || '', sameRecord: Number(same.record_id) === Number(recordId) } : null;
    const id = await allocId();
    out.push({ name, id, path: `files/${Number(recordId) || 0}/${id}-${crypto.randomBytes(6).toString('hex')}`, duplicate });
  }
  res.json({ files: out });
}));
app.post('/api/files/commit', fileWriter, wrap(async (req, res) => {
  const { recordId, files = [] } = req.body || {};
  const rid = Number(recordId) || null;
  const saved = []; const rejected = [];
  for (const f of files.slice(0, 20)) {
    const p = String(f.path || '');
    if (!p.startsWith(`files/${rid || 0}/${Number(f.id)}-`)) continue;
    const [meta] = await fbucket().file(p).getMetadata().catch(() => [null]);
    if (!meta) continue;
    const name = String(f.name || '').slice(0, 200);
    // 이름·내용 재확인: 문제가 있으면 Storage에서 지우고 등록하지 않음
    let why = fileNameProblem(name) || (Number(meta.size) > MAX_FILE ? '50MB 초과' : '');
    if (!why) { const [head] = await fbucket().file(p).download({ start: 0, end: 1023 }).catch(() => [null]); why = contentProblem(name, head); }
    if (why) { await fbucket().file(p).delete().catch(() => {}); rejected.push({ name, reason: why }); continue; }
    const uploadHash = /^[a-f0-9]{64}$/.test(String(f.hash || '')) ? String(f.hash) : null;
    putFile({ id: Number(f.id), record_id: rid, original_name: name, storage_path: p, mime: meta.contentType || f.mime || 'application/octet-stream', size: Number(meta.size) || 0, uploaded_by: req.user.uid, uploaded_at: now(), ...(uploadHash ? { uploadHash } : {}) });
    if (rid) addHistory(rid, req.user.uid, 'file', [{ field: '_file', from: '', to: name }]);
    saved.push(Number(f.id));
  }
  await commit();
  res.json({ ids: saved, rejected, files: isSiteUser(req.user) ? allFilesMeta().filter((x) => x.record_id && canSee(req.user, getRecord(x.record_id))) : allFilesMeta() });
}));
// 다운로드·미리보기 주소: 15분간 유효한 서명 URL (에뮬레이터에서는 브라우저 SDK 주소 사용)
async function signedUrl(path, { filename, inline } = {}) {
  if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) return null;
  const [url] = await fbucket().file(path).getSignedUrl({
    version: 'v4', action: 'read', expires: Date.now() + 15 * 60 * 1000,
    responseDisposition: filename ? `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(filename)}` : undefined,
  });
  return url;
}
app.get('/api/files/:id/url', wrap(async (req, res) => {
  const f = getFile(req.params.id);
  if (!f || (isSiteUser(req.user) && !canSee(req.user, getRecord(f.record_id)))) return res.status(404).json({ error: '파일이 없습니다.' });
  res.json({ url: await signedUrl(f.storage_path, { filename: f.original_name, inline: !!req.query.inline }), path: f.storage_path });
}));
// 첨부파일 텍스트 추출(3단계): 결과 본문은 Storage texts/ 에 저장, 메타에는 요약만
app.post('/api/files/:id/extract', requireEditor, wrap(async (req, res) => {
  const f = getFile(req.params.id);
  if (!f) return res.status(404).json({ error: '파일이 없습니다.' });
  const r = await fileText(f.id, { force: !!req.body?.force });
  await commit();
  res.json({ file: r.meta, status: r.status, method: r.method, chars: r.chars, note: r.note, units: (r.units || []).slice(0, Number(req.body?.limit) || 400) });
}));
app.get('/api/files/:id/text', wrap(async (req, res) => {
  const f = getFile(req.params.id);
  if (!f || (isSiteUser(req.user) && !canSee(req.user, getRecord(f.record_id)))) return res.status(404).json({ error: '파일이 없습니다.' });
  if (!f.extract) return res.json({ status: '미추출', units: [] });
  const r = await fileText(f.id);
  res.json({ status: r.status, method: r.method, chars: r.chars, note: r.note, units: r.units });
}));
app.delete('/api/files/:id', requireEditor, wrap(async (req, res) => {
  const f = getFile(req.params.id);
  if (!f) return res.status(404).json({ error: '파일이 없습니다.' });
  if (f.storage_path) await deleteObject(f.storage_path).catch(() => {});
  markFileDeleted(f.id);
  if (f.record_id) addHistory(f.record_id, req.user.uid, 'file-delete', [{ field: '_file', from: f.original_name, to: '' }]);
  await commit();
  res.json({ ok: true });
}));

// ───────── 내보내기 / 가져오기 ─────────
app.post('/api/export', wrap(async (req, res) => {
  const { type, ids, format = 'xlsx' } = req.body || {};
  if (!ENTITIES[type]) return res.status(400).json({ error: '유형 오류' });
  const recs = (ids?.length ? ids.map(getRecord) : allRecords({ type })).filter((r) => r && r.type === type && !r.deletedAt);
  const buf = await exportRecords(type, recs, format === 'csv' ? 'csv' : 'xlsx');
  const fname = `${ENTITIES[type].label}_${new Date().toISOString().slice(0, 10)}.${format === 'csv' ? 'csv' : 'xlsx'}`;
  res.setHeader('Content-Type', format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`);
  res.send(buf);
}));
app.get('/api/import/template', wrap(async (req, res) => {
  const type = String(req.query.type || 'info');
  if (!ENTITIES[type]) return res.status(400).json({ error: '유형 오류' });
  const buf = await templateFor(type);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(ENTITIES[type].label + '_등록양식.xlsx')}`);
  res.send(buf);
}));
app.post('/api/import/parse', requireEditor, memUpload.single('file'), wrap(async (req, res) => {
  const type = String(req.body.type || 'info');
  if (!ENTITIES[type] || !req.file) return res.status(400).json({ error: '파일과 유형을 확인하세요.' });
  const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  if (!/\.(xlsx|csv)$/i.test(name)) return res.status(400).json({ error: 'xlsx 또는 csv 파일만 가져올 수 있습니다.' });
  const { rows, unknown, codes } = await parseImport(type, req.file.buffer, name);
  const seen = new Map();
  res.json({
    rows: rows.map((r, i) => {
      const p = prepareImportRow(type, r, codes[i], seen);
      if (DUP_TYPES.has(type) && !p.id) p.duplicates = findDuplicates(type, p.data);
      return p;
    }),
    unknown,
  });
}));
// 엑셀 일괄 등록·수정: id가 있으면 해당 자료 수정(관리번호 기준), 없으면 신규 등록. 오류 행은 서버에서 다시 검증해 제외.
app.post('/api/records/bulk-upsert', requireEditor, wrap(async (req, res) => {
  const { type, rows = [], skipDuplicates = true } = req.body || {};
  if (!RECORD_TYPES.includes(type) || ENTITIES[type].hiddenType) return res.status(400).json({ error: '알 수 없는 데이터 유형입니다.' });
  if (rows.length > 2000) return res.status(400).json({ error: '한 번에 2,000행까지 가져올 수 있습니다.' });
  if (type === 'obligation') for (let i = 0; i < rows.length; i++) { const cur = rows[i]?.id ? getRecord(rows[i].id) : null; const g = oblGuard(cur?.data || null, { status: '적용 여부 검토 필요', ...(cur?.data || {}), ...(rows[i]?.data || {}) }); if (g) return res.status(400).json({ error: `${i + 1}행: ${g}` }); } // 5-F
  const created = []; const updated = []; const skipped = []; const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const { data = {}, id } = rows[i] || {};
    try {
      if (id) {
        const cur = getRecord(id);
        if (!cur || cur.type !== type || cur.deletedAt) { errors.push(`${i + 1}행: 수정 대상(관리번호)을 찾을 수 없습니다.`); continue; }
        const oldName = cur.data.name;
        const r = updateRecord(id, data, { userId: req.user.uid, action: 'import-update' });
        if (MASTER_TYPES.includes(type) && oldName && r.data.name !== oldName) propagateRename(type, oldName, r.data.name, req.user.uid);
        updated.push(id);
      } else {
        const dup = DUP_TYPES.has(type) ? findDuplicates(type, data) : importDuplicates(type, data);
        if (dup.length && (skipDuplicates || type === 'site')) { skipped.push(i + 1); continue; }
        created.push((await createRecord(type, data, { userId: req.user.uid })).id);
      }
    } catch (e) { errors.push(`${i + 1}행: ${e.message}`); }
  }
  await commit();
  res.json({ created: created.length, updated: updated.length, skipped, errors });
}));

// ───────── URL 정보 가져오기 ─────────
app.post('/api/fetch-url', requireEditor, wrap(async (req, res) => {
  try {
    const r = await safeFetch(String(req.body?.url || ''), { timeoutMs: 10000, maxBytes: 3 * 1024 * 1024 });
    if (!r.ok) return res.json({ ok: false, error: `원문 서버 응답 오류 (HTTP ${r.status})` });
    res.json({ ok: true, ...extractMeta(r.text), finalUrl: r.url });
  } catch (e) {
    res.json({ ok: false, error: e.name === 'AbortError' || e.name === 'TimeoutError' ? '응답 시간이 초과되었습니다.' : e.message });
  }
}));

// ───────── 자동 정보 모니터링(수집·AI 분석·수집함) ─────────
registerCollectRoutes(app, { wrap, requireEditor, requireAdmin });
registerBaseRoutes(app, { wrap, requireEditor, requireAdmin });
registerImpactRoutes(app, { wrap, requireEditor, requireAdmin });
registerReviewRoutes(app, { wrap, requireEditor, requireAdmin });
registerIncidentFillRoutes(app, { wrap, requireAdmin });
registerTaskRoutes(app, { wrap, requireEditor, requireAdmin });
registerBundleRoutes(app, { wrap }); // 5.5-M 업무별 자료함
registerFollowupRoutes(app, { wrap, requireEditor }); // 5.5-G 업무 후속관리(이월·후속정보·관련 문서·템플릿) — 로그인 확인 뒤
registerRaRoutes(app, { wrap, requireEditor }); // 5.5-H 위험성평가 AI 행 초안(저장 안 함)·편집 가능한 Excel/PPTX — 로그인 확인 뒤
registerRecRoutes(app, { wrap, requireEditor });
registerDiagRoutes(app, { wrap, requireAdmin });
registerCertRoutes(app, { wrap, requireEditor, requireAdmin });
registerDocImpactRoutes(app, { wrap, requireEditor, requireAdmin });
registerGuardiansRoutes(app, { wrap, requireEditor, requireAdmin });
registerPptRoutes(app, { wrap, requireEditor, requireAdmin });
registerEduRoutes(app, { wrap, requireEditor }); // 5.5-I 강사용 대본·내레이션·자막 초안·SRT 교정·문장 다듬기
registerCreativeRoutes(app, { wrap, requireEditor, requireAdmin });
registerImprove5Routes(app, { wrap }); // 7.5단계 5차 우수 개선사례·결과물 12종·개선사례 교육자료
registerImprove6Routes(app, { wrap }); // 7.5 6차 AI 비교 정확성·비교 사용량·보안 점검
registerCommand8Routes(app, { wrap }); // 8단계 안전보건 종합상황실(공통 집계기준·사업장별 미처리)
registerWatch8Routes(app, { wrap }); // 8단계 3차 조기경보·법령 관제·재해 분석·위험성평가·교육
registerPlan8Routes(app, { wrap }); // 8단계 4차 연간 업무계획·업무지시 후속관리
registerInsight8Routes(app, { wrap }); // 8단계 5차 인사이트·대화형 분석·개인 상황실·대형 모니터
registerDiag8Routes(app, { wrap }); // 8단계 6차 집계 점검(화면별 수치 비교·자료 누락 감지, 읽기 전용)
registerImprove4Routes(app, { wrap }); // 7.5단계 4차 성과분석·우선순위·현장점검 비서(볼 수 있는 자료만 집계)
registerImprove3Routes(app, { wrap }); // 7.5단계 3차 반복 위험요인·위험지도·설비·점검표(권한은 모듈 안에서 확인)
registerImproveRoutes(app, { wrap }); // 7.5단계 개선 전후 비교·개선조치 검토(권한은 원래 점검의 공개 범위)
registerInspect6Routes(app, { wrap, requireAdmin }); // 7단계 6차(실행 전 예상·비용·보존기간 정리) — 고정 경로가 '/:id'보다 먼저
registerInspect5Routes(app, { wrap }); // 7단계 5차(교육·위험요인 찾기·아차사고·양호사례) — '/api/inspect/cases' 고정 경로가 '/:id'보다 먼저
registerInspect4Routes(app, { wrap }); // 7단계 4차(근거·위험성평가 초안·결과물·개선조치) — '/api/inspect/actions' 등 고정 경로가 '/:id'보다 먼저
registerInspectRoutes(app, { wrap, requireAdmin }); // 7단계 AI 현장점검(작성자·공유 범위 권한은 모듈 안에서 확인)
registerExecReportRoutes(app, { wrap, requireEditor, requireAdmin });
registerDocReviewRoutes(app, { wrap, requireEditor });
registerAssistantRoutes(app, { wrap, requireEditor, requireAdmin });
registerAutomationRoutes(app, { wrap, requireAdmin });
app.get('/api/collect/logs', wrap(async (req, res) => {
  res.json({ logs: await collectLogs(req.query.sourceId ? Number(req.query.sourceId) : null) });
}));

// ───────── 알림 ─────────
const notifCol = (uid) => fdb().collection(`users/${uid}/notifications`);
app.get('/api/notifications', wrap(async (req, res) => {
  const snap = await notifCol(req.user.uid).orderBy('created_at', 'desc').limit(300).get();
  const rows = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  unreadCache.delete(req.user.uid);
  res.json({ notifications: rows, unread: rows.filter((r) => !r.read_at).length });
}));
app.post('/api/notifications/read-all', wrap(async (req, res) => {
  const snap = await notifCol(req.user.uid).where('read_at', '==', null).get();
  const w = fdb().bulkWriter(); const t = now();
  for (const d of snap.docs) w.update(d.ref, { read_at: t });
  await w.close();
  unreadCache.delete(req.user.uid);
  res.json({ ok: true });
}));
app.post('/api/notifications/refresh', wrap(async (req, res) => { res.json({ created: await runNotifier({ force: true }) }); }));
app.post('/api/notifications/:id/read', wrap(async (req, res) => {
  await notifCol(req.user.uid).doc(String(req.params.id)).update({ read_at: now() }).catch(() => {});
  unreadCache.delete(req.user.uid);
  res.json({ ok: true });
}));
app.post('/api/notifications/:id/unread', wrap(async (req, res) => {
  await notifCol(req.user.uid).doc(String(req.params.id)).update({ read_at: null }).catch(() => {});
  unreadCache.delete(req.user.uid);
  res.json({ ok: true });
}));

// ───────── 저장된 검색 ─────────
async function savedSearches(uid) {
  const snap = await fdb().collection(`users/${uid}/saved_searches`).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.created_at.localeCompare(b.created_at));
}
app.post('/api/saved-searches', wrap(async (req, res) => {
  const { name, query } = req.body || {};
  if (!name) return res.status(400).json({ error: '이름을 입력하세요.' });
  const ref = await fdb().collection(`users/${req.user.uid}/saved_searches`).add({ name: String(name).slice(0, 60), query: query || {}, created_at: now() });
  res.json({ id: ref.id });
}));
app.delete('/api/saved-searches/:id', wrap(async (req, res) => {
  await fdb().doc(`users/${req.user.uid}/saved_searches/${String(req.params.id)}`).delete();
  res.json({ ok: true });
}));

// ───────── 환경설정 ─────────
app.put('/api/settings', requireAdmin, wrap(async (req, res) => {
  const patch = {};
  for (const [k, v] of Object.entries(req.body || {})) if (k in DEFAULT_SETTINGS && !['guardians', 'pptBlocks', 'imageGen', 'execItems', 'assistant', 'memberService', 'inspect', 'improve', 'cc8Alert'].includes(k)) patch[k] = v; // 연동 설정은 전용 API에서만
  if ('costConfig' in patch) { // 단가·경고 기준: 알려진 키만, 숫자 또는 빈 값만 저장
    const c = {}; const src = patch.costConfig || {};
    for (const k of Object.keys(DEFAULT_SETTINGS.costConfig)) { const v = String(src[k] ?? '').trim(); c[k] = k === 'currency' ? (['USD', 'KRW'].includes(v) ? v : 'USD') : v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? '' : String(Number(v)); }
    patch.costConfig = c;
  }
  if ('certRules' in patch) { // 인정 유효기간 규칙: 숫자·불리언·짧은 메모만
    const src = patch.certRules || {}; const num = (v) => { const t = String(v ?? '').trim(); return t === '' || !Number.isFinite(Number(t)) || Number(t) <= 0 ? '' : String(Number(t)); };
    patch.certRules = { validYears: num(src.validYears), minusOneDay: !!src.minusOneDay, applyWindowDays: num(src.applyWindowDays), note: String(src.note || '').slice(0, 500) };
  }
  if ('aiSlotPlan' in patch) { // 4.5-C 시간대 배분: 알려진 키만 0~15 정수, 모두 0이면 기본값
    const src = patch.aiSlotPlan || {}; const o = {};
    for (const k of ['morning', 'midday', 'afternoon', 'urgent']) o[k] = Math.max(0, Math.min(15, Math.floor(Number(src[k]) || 0)));
    patch.aiSlotPlan = Object.values(o).some(Boolean) ? o : null;
  }
  if ('bootCache' in patch) patch.bootCache = patch.bootCache !== false; // 9단계 기기 임시 보관(불리언만)
  if ('raDefaults' in patch) patch.raDefaults = cleanRaDefaults(patch.raDefaults); // 5.5-H 사내 위험성평가 기본 기준(방법·척도·등급 기준)
  if ('aiInterest' in patch) patch.aiInterest = Array.isArray(patch.aiInterest) ? [...new Set(patch.aiInterest.map((x) => String(x).trim().slice(0, 20)).filter(Boolean))].slice(0, 10) : null;
  if ('limits3' in patch) { // 기능별 AI 한도: 알려진 키만
    const src = patch.limits3 || {}; const o = {};
    for (const [k, d] of Object.entries(DEFAULT_LIMITS3)) if (k in src) o[k] = typeof d === 'boolean' ? !!src[k] : Math.max(0, Math.min(100000, Number(src[k]) || 0));
    patch.limits3 = o;
  }
  await setSettings(patch);
  res.json({ settings: getSettings() });
}));

// ───────── 사용자 관리 (Firebase Authentication) ─────────
app.get('/api/users', requireAdmin, (req, res) => res.json({ users: cachedUsers().map(publicUser) }));
app.post('/api/users', requireAdmin, wrap(async (req, res) => {
  const { email, username, name, password, role = 'user', siteIds } = req.body || {};
  const addr = String(email || username || '').trim();
  await createUser({ email: addr, name, password, role, siteIds });
  await sync();
  const made = cachedUsers().find((u) => u.email?.toLowerCase() === addr.toLowerCase() || u.email?.toLowerCase().startsWith(`${addr.toLowerCase()}@`));
  if (made) await logUserAdmin(req.user, made.uid, '계정 추가', `권한 ${role}`);
  res.json({ users: cachedUsers().map(publicUser) });
}));
app.get('/api/users/log', requireAdmin, wrap(async (req, res) => res.json({ log: await userAdminLog() })));
app.get('/api/users/requests', requireAdmin, wrap(async (req, res) => res.json({ requests: await listSignupRequests() })));
app.post('/api/users/requests/:id/approve', requireAdmin, wrap(async (req, res) => {
  await approveSignupRequest(String(req.params.id), String(req.body?.role || 'user'));
  await sync();
  await logUserAdmin(req.user, String(req.params.id), '가입 승인', `권한 ${String(req.body?.role || 'user')}`);
  res.json({ users: cachedUsers().map(publicUser), requests: await listSignupRequests() });
}));
app.delete('/api/users/requests/:id', requireAdmin, wrap(async (req, res) => {
  await rejectSignupRequest(String(req.params.id));
  res.json({ requests: await listSignupRequests() });
}));
app.patch('/api/users/:id', requireAdmin, wrap(async (req, res) => {
  await updateUser(String(req.params.id), req.body || {}, req.user);
  await sync();
  res.json({ users: cachedUsers().map(publicUser) });
}));

// ───────── 예시 데이터 / 백업 / 복원 / 보안 규칙 ─────────
app.delete('/api/admin/demo', requireAdmin, wrap(async (req, res) => {
  const n = await deleteDemo({ deleteObject });
  res.json({ deleted: n });
}));
app.post('/api/admin/demo', requireAdmin, wrap(async (req, res) => {
  const n = await seedDemo(req.user.uid);
  res.json({ created: n });
}));

const BACKUP_COLLECTIONS = ['records', 'links', 'files', 'history', 'reports', 'collect_logs', 'collect_status'];
// 백업: 전체 데이터를 JSON으로 만들어 Storage backups/ 에 저장 → 브라우저가 관리자 권한으로 내려받는다.
// 7-S·7.5-T 현장점검·개선 기록(선택 항목). 복원 시 지금 없는 문서만 되살린다(현재 문서는 덮어쓰지 않음)
// 8-E 목표(cc8_goals)도 같은 방식(복원 시 지금 없는 문서만 되살림)
const INSPECT_BACKUP = ['inspections', 'inspect_photos', 'inspect_finds', 'inspect_improves', 'imp_best', 'imp_equip', 'imp_maps', 'imp_cl', 'imp_recur', 'cc8_goals', 'cc8_alerts', 'cc8_edu', 'cc8_plan', 'cc8_insights', 'cc8_prefs']; // cc8_*: 8단계 목표·조기경보 처리상태·교육계획
async function makeBackup(withFiles, tag = '') {
  const out = { app: 'safety-intelligence', version: 3, exportedAt: now(), collections: {} };
  for (const c of BACKUP_COLLECTIONS) out.collections[c] = (await fdb().collection(c).get()).docs.map((d) => ({ _id: d.id, ...d.data() }));
  out.settings = (await fdb().doc('settings/app').get()).data() || {};
  out.users = cachedUsers().map(({uid,name})=>({uid,name}));
  out.extra = { policies: (await fdb().collection('policies').get()).docs.map((d) => ({ _id: d.id, ...d.data() })) }; // 4.5-Q 선택 컬렉션(이전 백업에는 없음)
  // 5.5-R 자동화 규칙(선택 항목). 복원하면 꺼진 상태로 들어온다
  out.extra.automations = (await fdb().collection('automations').get()).docs.map((d) => ({ _id: d.id, ...d.data() }));
  // 7-S 현장점검 기록(선택 항목, 복원 시 교체하지 않음). 사진 파일은 넣지 않는다(Storage에 그대로 보관)
  out.extra.inspect = {};
  // 7.5-S 개선 전후 비교·우수사례·설비·위험지도·점검표·반복 위험요인 기록도 같은 방식(사진·도면 파일 제외)
  for (const c of INSPECT_BACKUP) out.extra.inspect[c] = (await fdb().collection(c).get()).docs.map((d) => ({ _id: d.id, ...d.data() }));
  if (withFiles) {
    out.fileContents = {};
    for (const f of out.collections.files.filter(x=>!x.deleted)) {
      try { const [buf] = await fbucket().file(f.storage_path).download(); out.fileContents[f.storage_path] = buf.toString('base64'); } catch { throw Object.assign(new Error('첨부 읽기 실패로 백업이 중단됐습니다. 파일 상태를 확인하세요.'), { status: 409, expose: true }); }
    }
  }
  const path = `backups/safety-intelligence-backup-${tag}${now().replace(/[:.]/g, '-')}${withFiles ? '-with-files' : ''}.json`;
  const clean=safeExport(out);
  clean.checksum=digest(clean);
  inspectBackup(clean,BACKUP_COLLECTIONS);
  await fbucket().file(path).save(JSON.stringify(clean), { contentType: 'application/json' });
  return path;
}
app.post('/api/admin/backup', requireAdmin, wrap(async (req, res) => {
  const path = await makeBackup(!!req.body?.withFiles);
  await recordAdminOp({ backupAt: now() });
  res.json({ path, url: await signedUrl(path, { filename: path.split('/')[1] }) });
}));
// 4.5-Q 백업 대상·제외 안내와 보관 중인 백업 목록(생성일·크기·첨부 포함 여부). 내용은 읽지 않는다.
app.get('/api/admin/backups', requireAdmin, wrap(async (req, res) => {
  const [files] = await fbucket().getFiles({ prefix: 'backups/safety-intelligence-backup-' }).catch(() => [[]]);
  const list = files.map((f) => ({ path: f.name, size: Number(f.metadata?.size || 0), createdAt: f.metadata?.timeCreated || '', withFiles: /-with-files\.json$/.test(f.name) })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 50);
  const ops = (await fdb().doc('meta/admin_ops').get().catch(() => null))?.data?.() || {};
  res.json({ scope: BACKUP_SCOPE, list, lastBackupAt: ops.backupAt || '', lastRestore: ops.restoreReport || null });
}));
// 복원: 브라우저가 backups/ 에 올린 백업 파일을 읽어 업무 데이터를 교체한다(로그인 계정은 유지).
// 7.5-T 백업의 현장점검·개선 기록 중 현재 없는 문서(복원 대상)와 이미 있는 문서(유지) 수. 사진 파일은 백업에 없으므로 Storage에 남아 있을 때만 다시 보인다
async function inspectRestorePlan(data){
  const out={};
  const ins=data?.extra?.inspect;
  if(!ins||typeof ins!=='object')return out;
  for(const c of INSPECT_BACKUP){
    const rows=Array.isArray(ins[c])?ins[c].filter(r=>typeof r?._id==='string'&&/^[\w-]{1,80}$/.test(r._id)):[];
    if(!rows.length)continue;
    const have=new Set((await fdb().collection(c).select().get()).docs.map(d=>d.id));
    out[c]={rows:rows.filter(r=>!have.has(r._id)),kept:rows.filter(r=>have.has(r._id)).length};
  }
  return out;
}
app.post('/api/admin/restore', requireAdmin, wrap(async (req, res) => {
  const path = String(req.body?.path || '');
  if (!/^backups\/[\w.-]+\.json$/.test(path)) return res.status(400).json({ error: '백업 파일 경로 오류' });
  let data;
  try { const [buf] = await fbucket().file(path).download(); data = JSON.parse(buf.toString('utf8')); } catch { return res.status(400).json({ error: '백업 파일을 읽을 수 없습니다.' }); }
  let preview;
  try { preview=inspectBackup(data,BACKUP_COLLECTIONS); }
  catch(e){return res.status(400).json({error:e.message})}
  if(req.body.preview){
    const ids=new Set(data.collections.records.map(r=>r._id));
    const current=allRecords({});
    // 4.5-Q 컬렉션별 추가·삭제·변경·충돌(백업 이후 수정) 미리보기. 문서 번호·수정시각만 읽는다.
    const cur={};
    for(const c of BACKUP_COLLECTIONS)cur[c]=(await fdb().collection(c).select('updatedAt','updated_at').get()).docs.map(d=>({_id:d.id,...d.data()}));
    const diff=diffPreview(data,cur,(await fdb().doc('settings/app').get()).data()||{});
    return res.json({...preview,overlap:current.filter(r=>ids.has(String(r.id))).length,removed:current.filter(r=>!ids.has(String(r.id))).length,diff,policies:Array.isArray(data.extra?.policies)?data.extra.policies.length:null,inspect:Object.fromEntries(Object.entries(await inspectRestorePlan(data)).map(([c,x])=>[c,{restore:x.rows.length,kept:x.kept}]))});
  }
  if(req.body.checksum&&req.body.checksum!==preview.checksum)return res.status(409).json({error:'미리보기 후 파일이 변경됐습니다.'});
  // 5.5-R 복원 직전 현재 자료를 자동 백업한다. 실패하면 복원하지 않는다
  let preBackup;
  try { preBackup = await makeBackup(false, 'before-restore-'); }
  catch (e) { console.error('pre-restore backup', e); return res.status(500).json({ error: '복원 직전 백업을 만들지 못해 복원하지 않았습니다. 잠시 후 다시 시도하세요.' }); }
  const db = fdb();
  // 신규 자료 저장이 성공한 경우에만 기존 전용 문서를 정리한다.
  const obsolete=[];
  const write=async operations=>{
    const w=db.bulkWriter();
    let failures=0;
    for(const op of operations)op(w).catch(()=>{failures++});
    await w.close();
    if(failures)throw Error('복원 일부 실패 '+failures+'건. 사용을 중단하고 직전 전체 백업으로 복구하세요.');
  };
  const writes=[];
  for(const c of BACKUP_COLLECTIONS){
    const ids=new Set(data.collections[c].map(r=>r._id));
    for(const d of (await db.collection(c).get()).docs)if(!ids.has(d.id))obsolete.push(w=>w.delete(d.ref));
    for(const {_id,...rest} of data.collections[c])writes.push(w=>w.set(db.collection(c).doc(_id),rest));
  }
  writes.push(w=>w.set(db.doc('settings/app'),data.settings));
  const report={at:now(),by:req.user.uid,checksum:preview.checksum,exportedAt:data.exportedAt||'',preBackup,written:{},deleted:{}};
  for(const c of BACKUP_COLLECTIONS){report.written[c]=data.collections[c].length}
  // 4.5-Q 약관 버전: 백업에 있을 때만 덮어쓴다(이전 형식 백업은 현재 약관 유지)
  if(Array.isArray(data.extra?.policies))for(const {_id,...rest} of data.extra.policies)if(/^(terms|privacy)$/.test(_id))writes.push(w=>w.set(db.doc('policies/'+_id),rest));
  // 5.5-R 자동화 규칙: 백업에 있을 때만, 의도치 않은 실행을 막기 위해 꺼진 상태로 넣는다(기존 규칙은 지우지 않음)
  for(const {_id,...rest} of Array.isArray(data.extra?.automations)?data.extra.automations:[])if(/^[\w-]+$/.test(_id))writes.push(w=>w.set(db.doc('automations/'+_id),{...rest,enabled:false}));
  // 7.5-T 현장점검·개선 기록: 지금 없는 문서만 되살린다. 현재 문서(승인 기록 포함)는 백업 시점 내용으로 덮어쓰지 않는다
  const insPlan=await inspectRestorePlan(data);
  for(const [c,x] of Object.entries(insPlan))for(const {_id,...rest} of x.rows)writes.push(w=>w.set(db.collection(c).doc(_id),rest));
  report.inspect=Object.fromEntries(Object.entries(insPlan).map(([c,x])=>[c,{restored:x.rows.length,kept:x.kept}]));
  const uids=new Set(cachedUsers().map(u=>u.uid));
  for(const u of data.users)if(uids.has(u.uid)&&typeof u.name==='string')writes.push(w=>w.set(db.doc('users/'+u.uid),{name:u.name},{merge:true}));
  await write(writes);
  for (const [p, b64] of Object.entries(data.fileContents || {})) {
    if (/^files\/\d+\/[\w-]+$/.test(p)) await fbucket().file(p).save(Buffer.from(b64, 'base64'));
  }
  report.deleted.total=obsolete.length;
  await write(obsolete);
  // ID 발급 번호가 복원 데이터보다 커지도록 조정
  const maxId = Math.max(0, ...(data.collections.records || []).map((r) => Number(r._id) || 0), ...(data.collections.files || []).map((r) => Number(r._id) || 0), ...(data.collections.reports || []).map((r) => Number(r._id) || 0));
  await db.doc('meta/state').set({ nextId: maxId + 1000, codes: {} }, { merge: true });
  await bumpState('settingsRev'); await bumpState('reportsRev');
  await newEpoch();
  await recordAdminOp({restoredAt:now(),restoreReport:report});
  if(path.startsWith('backups/restore-'))await fbucket().file(path).delete().catch(() => {});
  res.json({ ok: true, report, message: `복원이 완료되었습니다. 기록 ${Object.values(report.written).reduce((a,b)=>a+b,0)}건 반영, 백업에 없던 문서 ${report.deleted.total}건 정리. 화면을 새로 불러옵니다.` });
}));

// 보안 규칙 배포 + 이메일/비밀번호 로그인 사용 설정 (서비스 계정 권한 필요)
// 사용량 모니터링: Firestore(앱 내부 계측 추정값)·AI 사용량·설정 기준 (조회 시 문서 2~3건만 읽음)
app.get('/api/admin/usage', requireAdmin, wrap(async (req, res) => {
  await flushUsage(fdb, { force: true });
  const [days, snap] = await Promise.all([usageReport(fdb, 14), fdb().doc('meta/snap').get()]);
  const sm = snap.exists ? snap.data() : null;
  const ai = await aiUsage().catch(() => null);
  const features = ai ? { week: featureUsage(ai.recentDays, 7), month: featureUsage(ai.recentDays, 31), spikes: spikeAlerts(ai.recentDays, kstToday()) } : null; // 5-S
  res.json({ days, ai, features, cost: getSettings().costConfig || {}, summary: costSummary({ ai, fsDays: days }), pending: pendingUsage(), snapshot: sm && { rev: sm.rev, chunks: sm.chunks, bytes: sm.bytes, records: sm.records, at: sm.at }, stamp: stateStamp() });
}));
// Storage 실측(버킷 목록 조회 — 관리자가 누를 때만, 10분 캐시)
app.get('/api/admin/usage/storage', requireAdmin, wrap(async (req, res) => { res.json(await storageActual(fbucket())); }));
// 재해사례 업종 재분류: preview(변경 없음) → 관리자가 고른 id만 apply
app.post('/api/admin/reclassify-industries', requireAdmin, wrap(async (req, res) => {
  if (req.body?.apply) return res.json(await reclassifyApply(req.body.ids, req.user.uid));
  res.json(await reclassifyPreview());
}));
app.post('/api/admin/deploy-rules', requireAdmin, wrap(async (req, res) => { const r = await deployRules(); await recordAdminOp({ rulesAt: now(), rulesOk: r?.firestore === 'ok' && r?.storage === 'ok' }); res.json(r); }));
app.get('/api/admin/diagnostics', requireAdmin, wrap(async (req, res) => {
  const signIn = await ensureAuthConfig();
  const c = adminCredentials();
  const known = new Set(Object.values(envReport()).flat());
  // 인식하지 못한 관련 환경변수 "이름"(값 제외): 다른 이름으로 등록된 키를 찾기 위함
  const otherEnvNames = Object.keys(process.env).filter((n) => !known.has(n) && !/^VERCEL|^AWS_|^NX_|^TURBO/.test(n) && /OPENAI|GPT|CHATGPT|CRON|FIREBASE|GOOGLE|LLM|(^|_)AI(_|$)|API_KEY|SECRET/i.test(n)).sort();
  res.json({ firebase: firebaseStatus(), signIn, envNames: envReport(), otherEnvNames, serviceAccount: c.clientEmail ? c.clientEmail.replace(/^(.{3}).*(@.*)$/, '$1…$2') : null, ai: aiStatus(), stamp: stateStamp() });
}));

// ───────── 월간 보고서 ─────────
// 보고서 목록: 접속(bootstrap)마다 컬렉션 전체를 읽지 않도록 reportsRev·usersRev가 같으면 10분간 재사용(쓰기 시 reportsRev 증가)
let reportListCache = null;
async function reportList() {
  const st = stateStamp(); const key = `${st.reportsRev}:${st.usersRev}`;
  if (reportListCache && reportListCache.key === key && Date.now() - reportListCache.t < 600e3) return reportListCache.v;
  const v = await reportListLoad();
  reportListCache = { key, t: Date.now(), v };
  return v;
}
async function reportListLoad() {
  const names = new Map(cachedUsers().map((u) => [u.uid, u.name]));
  const snap = await fdb().collection('reports').get();
  return snap.docs.map((d) => {
    const r = d.data();
    return { id: Number(d.id), ym: r.ym, status: r.status, title: r.title, created_at: r.created_at, updated_at: r.updated_at, finalized_at: r.finalized_at || null, reported_ids: r.reported_ids || {}, finalized_by_name: names.get(r.finalized_by) || null };
  }).sort((a, b) => b.ym.localeCompare(a.ym) || b.id - a.id);
}
const reportRef = (id) => fdb().collection('reports').doc(String(Number(id)));
// 5.5-B: Firestore는 배열 안의 배열을 저장하지 못한다(표가 있는 보고서 초안 생성이 500). 표의 행 [[…]]을 [{c:[…]}]로 바꿔 저장하고
// 읽을 때 되돌린다. 이전에 저장된 문서(행이 배열이 아닌 표 없는 보고서)도 그대로 읽힌다.
const encRows = (secs) => (Array.isArray(secs) ? secs.map((x) => ({ ...x, tables: (x.tables || []).map((t) => ({ ...t, rows: (t.rows || []).map((r) => (Array.isArray(r) ? { c: r.map((v) => (v == null ? '' : Array.isArray(v) ? v.join(', ') : v)) } : r)) })) })) : []);
const decRows = (secs) => (Array.isArray(secs) ? secs.map((x) => ({ ...x, tables: (x.tables || []).map((t) => ({ ...t, rows: (t.rows || []).map((r) => (Array.isArray(r) ? r : Array.isArray(r?.c) ? r.c : [])) })) })) : []);
const decReport = (r) => ({ ...r, sections: decRows(r.sections), ...(r.snapshot ? { snapshot: { ...r.snapshot, sections: decRows(r.snapshot.sections) } } : {}) });
app.get('/api/reports', wrap(async (req, res) => res.json({ reports: await reportList() })));
app.get('/api/reports/:id', wrap(async (req, res) => {
  const s = await reportRef(req.params.id).get();
  if (!s.exists) return res.status(404).json({ error: '보고서가 없습니다.' });
  res.json({ report: { id: Number(s.id), ...decReport(s.data()) } });
}));
app.post('/api/reports', requireEditor, wrap(async (req, res) => {
  const { ym, title, sections, reportedIds } = req.body || {};
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return res.status(400).json({ error: '보고 연월 형식 오류' });
  const id = await allocId(); const t = now();
  await reportRef(id).set({ ym, status: 'draft', title: title || `${ym} 월간 안전보건 업무 보고서`, sections: encRows(sections || []), reported_ids: reportedIds || {}, snapshot: null, created_at: t, updated_at: t, created_by: req.user.uid, finalized_at: null, finalized_by: null });
  await bumpState('reportsRev');
  res.json({ id });
}));
app.put('/api/reports/:id', requireEditor, wrap(async (req, res) => {
  const ref = reportRef(req.params.id);
  const s = await ref.get();
  if (!s.exists) return res.status(404).json({ error: '보고서가 없습니다.' });
  const r = s.data();
  if (r.status === 'final') return res.status(400).json({ error: '확정된 보고서는 수정할 수 없습니다. 새 버전을 작성하세요.' });
  const { title, sections, reportedIds } = req.body || {};
  await ref.set({ title: title || r.title, sections: sections ? encRows(sections) : r.sections, reported_ids: reportedIds || r.reported_ids || {}, updated_at: now() }, { merge: true });
  await bumpState('reportsRev');
  res.json({ ok: true });
}));
app.post('/api/reports/:id/finalize', requireEditor, wrap(async (req, res) => {
  const ref = reportRef(req.params.id);
  // 확정은 트랜잭션으로 처리해 동시에 확정·수정되는 것을 막는다
  const result = await fdb().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return { status: 404, error: '보고서가 없습니다.' };
    const r = s.data();
    if (r.status === 'final') return { status: 400, error: '이미 확정된 보고서입니다.' };
    const t = now();
    const snapshot = { sections: r.sections, title: r.title, ym: r.ym, finalizedAt: t, finalizedBy: req.user.name };
    tx.set(ref, { status: 'final', snapshot, finalized_at: t, finalized_by: req.user.uid, updated_at: t }, { merge: true });
    return { ok: true };
  });
  if (result.error) return res.status(result.status).json({ error: result.error });
  await bumpState('reportsRev');
  res.json({ ok: true });
}));
app.delete('/api/reports/:id', requireEditor, wrap(async (req, res) => {
  const ref = reportRef(req.params.id);
  const s = await ref.get();
  if (!s.exists) return res.status(404).json({ error: '보고서가 없습니다.' });
  if (s.data().status === 'final' && req.user.role !== 'admin') return res.status(403).json({ error: '확정 보고서는 관리자만 삭제할 수 있습니다.' });
  await ref.delete();
  await bumpState('reportsRev');
  res.json({ ok: true });
}));
app.get('/api/reports/:id/xlsx', wrap(async (req, res) => {
  const s = await reportRef(req.params.id).get();
  if (!s.exists) return res.status(404).json({ error: '보고서가 없습니다.' });
  const r = s.data();
  const sections = decRows(r.status === 'final' ? r.snapshot.sections : r.sections);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('월간보고서');
  ws.columns = [{ width: 8 }, { width: 40 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([`상태: ${r.status === 'final' ? '확정' : '작성 중'}  ${r.finalized_at ? '확정일시: ' + new Date(r.finalized_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : ''}`]);
  for (const sec of sections) {
    ws.addRow([]);
    const h = ws.addRow([sec.no, sec.title]); h.font = { bold: true, color: { argb: 'FF1E3A5F' } };
    if (sec.text) for (const line of String(sec.text).split('\n')) ws.addRow(['', line]);
    for (const t of sec.tables || []) {
      const hr = ws.addRow(['', ...t.columns]); hr.font = { bold: true }; hr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF6' } };
      for (const row of t.rows) ws.addRow(['', ...row]);
    }
  }
  ws.eachRow((row) => { row.alignment = { vertical: 'top', wrapText: true }; });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(r.title + '.xlsx')}`);
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}));

// ───────── AI (OpenAI) ─────────
app.post('/api/ai/run', requireEditor, wrap(async (req, res) => {
  const { task, recordId, question, extraText } = req.body || {};
  const out = await runAi({ task, recordId, question, extraText });
  const rec = await createRecord('ai', { title: out.title, task: out.task, targetId: recordId || null, output: out.output, status: '검토 대기', model: out.model, basis: out.basis }, { userId: req.user.uid });
  if (recordId && getRecord(recordId)) link(rec.id, recordId);
  await commit();
  res.json({ record: rec, truncated: out.truncated });
}));

app.use('/api', (_req, res) => res.status(404).json({ error: '요청한 기능을 찾을 수 없습니다.' }));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500 && status !== 503) console.error(err);
  res.status(status).json({ error: status === 413 ? '파일 크기가 허용 범위를 초과했습니다.' : status >= 500 && status !== 503 && !err.expose ? `서버 오류가 발생했습니다: ${err.message}` : err.message, ...(err.needConfirmLarge ? { needConfirmLarge: true, chars: err.chars, max: err.max } : {}), ...(err.availableAt ? { availableAt: err.availableAt } : {}), ...(err.duplicate ? { duplicate: true, duplicateOf: err.duplicateOf || null } : {}) });
});

export default app;
