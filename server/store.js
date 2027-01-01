// Firestore 영구 저장소
// - records / links / files 는 각 서버리스 인스턴스 메모리에 캐시하고, meta/state 문서의 rev(변경 번호)로 변경분만 다시 읽는다.
// - 요청 하나에서 발생한 쓰기는 모아 두었다가 commit() 시 하나의 트랜잭션으로 저장한다(관리번호도 이때 확정).
// - 서버 내부 디스크에는 아무것도 저장하지 않는다.
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { AsyncLocalStorage } from 'node:async_hooks';
import { FieldPath } from 'firebase-admin/firestore';
import { fdb } from './firebase.js';
import { countFullLoad } from './usage.js';
import { ENTITIES, sanitize, validate } from '../shared/schema.js';

export const now = () => new Date().toISOString();

export const DEFAULT_SETTINGS = {
  guardians: { enabled: false, send: {}, recv: {}, lastTest: null }, // 세이프티 가디언스 연동(기본 꺼짐)
  pptBlocks: null, execItems: null, imageGen: { enabled: false, provider: '', costPerImage: null, currency: 'KRW' }, // 교육 PPT 기본 구성(관리자 변경, 없으면 기본값)
  assistant: null, // 3-H AI 업무비서 설정(사내 자료 AI 전송 여부 — 기본 꺼짐)
  alertDays: [30, 14, 7, 1],
  bootCache: true, // 9단계: 재접속 시 공개 수집자료(수집함)를 브라우저에 보관하고 바뀐 것만 받는다(관리자가 끌 수 있음)
  unreviewedDays: 3,
  reportDay: 5,
  statsScope: 'auto', // auto | real | all | demo
  taxonomy: null, // null이면 DEFAULT_TAXONOMY 사용
  orgName: '',
  collectorEnabled: true,
  keywords: null, // null이면 기본 키워드(server/collect/keywords.js) 사용. [{word, group, priority(1~3)}]
  excludeKeywords: [],
  aiAutoEnabled: true, // 자동 수집 자료 Gemini 자동 분석
  aiDailyLimit: 15, // 하루 최대 자동 분석 건수 (Gemini 무료 등급 기준)
  aiSlotPlan: null, // 4.5-C 시간대별 배분 비율 {morning, midday, afternoon, urgent}. null이면 7·4·3·1
  aiInterest: null, // 4.5-B 우선순위 관심 업종. null이면 레미콘·석산·아스콘
  impactDailyLimit: 5, // 하루 최대 당사 영향 분석(자동) 건수 — 전체 자동 분석 한도 안에서 사용
  // 비용 추정용 단가·경고 기준(관리자 입력). 비어 있으면 비용·한도를 추정하지 않는다(임의 단가·한도 사용 금지)
  certRules: { validYears: '', minusOneDay: false, applyWindowDays: '', note: '' }, // 인정 유효기간·신청가능기간: 공식 기준을 관리자가 입력(빈 값이면 계산 안 함)
  limits3: {},
  costConfig: { currency: 'USD', fsReadPer100k: '', fsWritePer100k: '', fsReadDailyWarn: '', fsWriteDailyWarn: '', aiInPer1M: '', aiOutPer1M: '', aiDailyCallWarn: '', monthlyBudget: '', storagePerGB: '' },
  memberService: null, // 4단계 일반회원 서비스 설정(가입 허용·비회원 공개·회원 AI 한도). null이면 server/members.js 기본값
  raDefaults: null, // 5.5-H 사내 위험성평가 기본 기준 {method, freqMax, sevMax, bands, note} — 새 평가표에서 '사내 기본 기준 불러오기'로 사용
  improve6: null, // 7.5단계 6차 {evalMin(평가자료 기준 건수), monthlyBudget(월 예산, 관리자 입력)} — 전용 API(관리자)로만 변경
  improve4: null, // 7.5단계 4차 {weights(종합점수 가중치), rules(우선순위 규칙), rulesHistory} — 전용 API(관리자)로만 변경
  cc8Alert: null, // 8단계 3차 조기경보 기준값 {rules, at, by, history} — 전용 API(관리자)로만 변경
  improve: null, // 7.5단계 개선 전후 비교 설정 {approvalSteps: 1|2} — 전용 API(관리자)로만 변경
  inspect: null, // 7단계 AI 현장점검 설정(외부 AI 전송 허용 — 기본 꺼짐, 사진 수 한도·원본 보관·보존기간). 전용 API로만 변경
  aiAllowedModels: ['flash', 'flash-lite'], // 자동 분석 허용 모델 계열(무료 등급). Pro 등 유료 위주 모델은 사용하지 않음
};

const STATE = () => fdb().doc('meta/state');
const recRef = (id) => fdb().collection('records').doc(String(id));
const linkRef = (key) => fdb().collection('links').doc(key);
const fileRef = (id) => fdb().collection('files').doc(String(id));

// ───────── 캐시 ─────────
const C = {
  loaded: false, rev: -1, epoch: null, state: {},
  records: new Map(), links: new Map(), files: new Map(),
  settings: null, settingsRev: -1, users: null, usersRev: -1,
  syncedAt: 0, snapRev: -1, sinceSnap: 0, needSnap: false,
};
let syncing = null;
// 아직 저장(commit)되지 않은 변경 키 — 스냅샷에 미확정 데이터가 섞이지 않도록 확인
const uncommitted = new Map(); // key -> 변경 시각(ms)

const clean = (obj) => obj;

async function fullLoad() {
  const db = fdb();
  const [r, l, f] = await Promise.all([db.collection('records').get(), db.collection('links').get(), db.collection('files').get()]);
  C.records = new Map(r.docs.map((d) => [Number(d.id), clean(d.data())]));
  C.links = new Map(l.docs.map((d) => [d.id, d.data()]));
  C.files = new Map(f.docs.map((d) => [Number(d.id), d.data()]));
  countFullLoad('store-full-load');
}

async function deltaLoad(since) {
  const db = fdb();
  const [r, l, f] = await Promise.all([
    db.collection('records').where('rev', '>', since).get(),
    db.collection('links').where('rev', '>', since).get(),
    db.collection('files').where('rev', '>', since).get(),
  ]);
  for (const d of r.docs) C.records.set(Number(d.id), clean(d.data()));
  for (const d of l.docs) C.links.set(d.id, d.data());
  for (const d of f.docs) C.files.set(Number(d.id), d.data());
  return r.size + l.size + f.size;
}

// ───────── 스냅샷 (서버리스 콜드 스타트 비용 절감) ─────────
// 전체 records·links·files를 압축해 meta/snap_N 문서(각 900KB 이하)에 저장해 두고,
// 새 인스턴스는 스냅샷 문서 몇 건 + 그 이후 변경분만 읽는다(컬렉션 전체 읽기 대신).
const SNAP_CHUNK = 900 * 1024;
const SNAP_META = () => fdb().doc('meta/snap');
const snapRef = (i) => fdb().doc(`meta/snap_${i}`);
async function loadSnapshot(epoch) {
  const m = await SNAP_META().get();
  if (!m.exists) return null;
  const meta = m.data();
  if (!meta.chunks || meta.epoch !== epoch) return null;
  const docs = await fdb().getAll(...Array.from({ length: meta.chunks }, (_, i) => snapRef(i)));
  if (docs.some((d) => !d.exists || d.data().sid !== meta.sid)) return null;
  const buf = Buffer.concat(docs.map((d) => Buffer.from(d.data().b)));
  const j = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
  return { rev: meta.rev, ...j };
}
export async function saveSnapshot() {
  // 5분 넘게 저장되지 않은 변경(오류로 중단된 요청)이 있으면 캐시를 버리고 다음 요청에서 다시 읽는다
  if ([...uncommitted.values()].some((t) => Date.now() - t > 300000)) { uncommitted.clear(); invalidate(); return { skipped: true }; }
  if (uncommitted.size || !C.loaded) return { skipped: true };
  const rev = C.rev; const epoch = C.epoch;
  const payload = { records: [...C.records.values()], links: [...C.links.entries()], files: [...C.files.values()] };
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
  const sid = crypto.randomBytes(6).toString('hex');
  const n = Math.ceil(gz.length / SNAP_CHUNK);
  const batch = fdb().batch();
  for (let i = 0; i < n; i++) batch.set(snapRef(i), { sid, b: gz.subarray(i * SNAP_CHUNK, (i + 1) * SNAP_CHUNK) });
  batch.set(SNAP_META(), { sid, rev, epoch, chunks: n, bytes: gz.length, records: payload.records.length, at: now() });
  await batch.commit();
  C.snapRev = rev; C.sinceSnap = 0; C.needSnap = false;
  return { rev, chunks: n, bytes: gz.length };
}
async function coldLoad(epoch) {
  let snap = null;
  try { snap = await loadSnapshot(epoch); } catch (e) { console.error('snapshot load failed', e.message); }
  if (snap) {
    C.records = new Map(snap.records.map((r) => [r.id, r]));
    C.links = new Map(snap.links);
    C.files = new Map(snap.files.map((f) => [f.id, f]));
    const n = await deltaLoad(snap.rev);
    C.snapRev = snap.rev; C.sinceSnap = n; C.needSnap = n > 300;
    return;
  }
  await fullLoad();
  C.needSnap = true;
}

// 요청 시작 시 호출: 다른 인스턴스·사용자의 변경을 반영 (meta/state 1건 읽기, 변경 시에만 추가 읽기)
// maxAgeMs: 같은 인스턴스에서 직전 동기화 후 이 시간 이내이면 다시 확인하지 않는다(조회 요청 전용).
export function sync({ maxAgeMs = 0 } = {}) {
  if (syncing) return syncing;
  if (maxAgeMs && C.loaded && Date.now() - C.syncedAt < maxAgeMs) return Promise.resolve();
  syncing = (async () => {
    const snap = await STATE().get();
    const st = snap.exists ? snap.data() : {};
    const rev = st.rev || 0; const epoch = st.epoch || 'e0';
    if (!C.loaded || epoch !== C.epoch) { C.epoch = epoch; await coldLoad(epoch); C.loaded = true; }
    else if (rev !== C.rev) { C.sinceSnap += await deltaLoad(C.rev); if (C.sinceSnap > 300) C.needSnap = true; }
    C.rev = rev; C.epoch = epoch; C.state = st;
    if (C.settings === null || (st.settingsRev || 0) !== C.settingsRev) {
      const s = await fdb().doc('settings/app').get();
      C.settings = { ...DEFAULT_SETTINGS, ...(s.exists ? s.data() : {}) };
      C.settingsRev = st.settingsRev || 0;
    }
    if (C.users === null || (st.usersRev || 0) !== C.usersRev) {
      const u = await fdb().collection('users').get();
      C.users = u.docs.map((d) => ({ uid: d.id, ...d.data() }));
      C.usersRev = st.usersRev || 0;
    }
    C.syncedAt = Date.now();
    if (C.needSnap) await saveSnapshot().catch((e) => console.error('snapshot save failed', e.message));
  })().finally(() => { syncing = null; });
  return syncing;
}
export const stateField = (k) => C.state?.[k];
export const stateStamp = () => ({ rev: C.rev, epoch: C.epoch, settingsRev: C.state.settingsRev || 0, usersRev: C.state.usersRev || 0, reportsRev: C.state.reportsRev || 0 });
export function invalidate() { C.loaded = false; C.settings = null; C.users = null; C.syncedAt = 0; }

// ───────── 요청 단위 쓰기 묶음 (Unit of Work) ─────────
const als = new AsyncLocalStorage();
export const withUow = (fn) => als.run({ records: new Set(), newCodes: new Map(), links: new Set(), files: new Set(), history: [] }, fn);
function uow() {
  const u = als.getStore();
  if (!u) throw new Error('internal: unit of work missing');
  return u;
}

const kstYear = () => new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' });
function codePrefix(type, demo) { return `${demo ? 'DEMO-' : ''}${ENTITIES[type].prefix}-${kstYear()}-`; }
function maxCodeInCache(prefix) {
  let max = 0;
  for (const r of C.records.values()) if (r.code?.startsWith(prefix)) { const n = parseInt(r.code.slice(prefix.length), 10); if (n > max) max = n; }
  return max;
}

// 쓰기 확정: 400건 단위 트랜잭션. 각 트랜잭션에서 rev를 1 올리고 관리번호를 원자적으로 배정한다.
export async function commit() {
  const u = als.getStore();
  if (!u) return;
  const recIds = [...u.records]; const linkKeys = [...u.links]; const fileIds = [...u.files]; const hist = u.history.splice(0);
  u.records.clear(); u.links.clear(); u.files.clear();
  const keys = [...recIds.map((id) => `r:${id}`), ...linkKeys.map((k) => `l:${k}`), ...fileIds.map((id) => `f:${id}`)];
  const ops = [
    ...recIds.map((id) => ({ k: 'r', id })), ...linkKeys.map((key) => ({ k: 'l', key })),
    ...fileIds.map((id) => ({ k: 'f', id })), ...hist.map((h) => ({ k: 'h', h })),
  ];
  if (!ops.length) return;
  const newCodes = new Map(u.newCodes); u.newCodes.clear();
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      let committedRev = 0; let touched = [];
      await fdb().runTransaction(async (tx) => {
        const snap = await tx.get(STATE());
        const st = snap.exists ? snap.data() : {};
        const rev = (st.rev || 0) + 1;
        const codes = { ...(st.codes || {}) };
        const writes = [];
        for (const op of chunk) {
          if (op.k === 'r') {
            const rec = C.records.get(op.id);
            if (!rec) continue;
            const nc = newCodes.get(op.id);
            if (nc) {
              if (codes[nc] === undefined) codes[nc] = maxCodeInCache(nc);
              codes[nc] += 1;
              rec.code = nc + String(codes[nc]).padStart(4, '0');
            }
            writes.push([recRef(op.id), { ...rec, rev }, rec]);
          } else if (op.k === 'l') {
            const l = C.links.get(op.key);
            if (l) writes.push([linkRef(op.key), { ...l, rev }, l]);
          } else if (op.k === 'f') {
            const f = C.files.get(op.id);
            if (f) writes.push([fileRef(op.id), { ...f, rev }, f]);
          } else {
            writes.push([fdb().collection('history').doc(), op.h]);
          }
        }
        for (const [ref, data] of writes) tx.set(ref, data);
        tx.set(STATE(), { rev, codes, epoch: st.epoch || 'e0' }, { merge: true });
        committedRev = rev; touched = writes.map((w) => w[2]).filter(Boolean);
      });
      for (const obj of touched) obj.rev = committedRev;
      // 9단계: 그 사이 다른 기록이 없었으면(번호가 바로 다음) 캐시가 이미 최신이다. 변경 번호를 올려 다음 요청에서
      // 자기 변경을 Firestore에서 다시 읽지 않게 하고, 브라우저 증분 동기화도 이미 받은 자료를 다시 받지 않게 한다.
      // 다른 인스턴스가 끼어든 경우(번호가 건너뜀)는 그대로 두어 다음 요청의 sync가 차이를 읽는다.
      if (C.loaded && committedRev === C.rev + 1) { C.rev = committedRev; C.sinceSnap += touched.length; if (C.sinceSnap > 300) C.needSnap = true; }
    }
  } catch (e) {
    invalidate(); // 캐시가 저장 실패분을 포함하므로 다음 요청에서 전체 재적재
    throw e;
  } finally {
    for (const k of keys) uncommitted.delete(k);
  }
}
export async function runInUow(fn) {
  return withUow(async () => { const r = await fn(); await commit(); return r; });
}

// ───────── ID 발급 (인스턴스별 블록 예약) ─────────
let lease = { next: 0, end: 0 };
let leasing = null;
export async function allocId() {
  while (lease.next >= lease.end) {
    if (!leasing) {
      leasing = fdb().runTransaction(async (tx) => {
        const snap = await tx.get(STATE());
        const start = (snap.exists && snap.data().nextId) || 1;
        tx.set(STATE(), { nextId: start + 25 }, { merge: true });
        return start;
      }).then((start) => { lease = { next: start, end: start + 25 }; }).finally(() => { leasing = null; });
    }
    await leasing;
  }
  return lease.next++;
}

// ───────── settings ─────────
export function getSettings() { return { ...DEFAULT_SETTINGS, ...(C.settings || {}) }; }
export async function setSettings(patch) {
  // 5.5 최상위 항목 단위로 바꿔 쓴다(아래 메모리 캐시와 같은 방식). merge:true는 하위 항목까지 깊게 합쳐서,
  // 지운 하위 값(예: limits3.aiDaily)이 저장소에는 남아 새 인스턴스가 시작될 때 되살아났다.
  const fields = Object.keys(patch).filter((k) => patch[k] !== undefined).map((k) => new FieldPath(k));
  if (fields.length) await fdb().doc('settings/app').set(patch, { mergeFields: fields });
  await bumpState('settingsRev');
  C.settings = { ...getSettings(), ...patch };
}
export async function bumpState(field) {
  const v = Date.now();
  await STATE().set({ [field]: v }, { merge: true });
  C.state = { ...(C.state || {}), [field]: v }; // 같은 인스턴스의 다음 요청(동기화 생략 구간)에서도 바로 반영
}

// ───────── records ─────────
export function getRecord(id) { return C.records.get(Number(id)); }
export function allRecords({ includeDeleted = false, type } = {}) {
  const out = [];
  for (const r of C.records.values()) {
    if (!includeDeleted && r.deletedAt) continue;
    if (type && r.type !== type) continue;
    out.push(r);
  }
  return out;
}
// 클라이언트 증분 동기화: since 이후 변경된 레코드·연결·파일
export function changesSince(since) {
  const records = []; const links = []; const files = [];
  for (const r of C.records.values()) if ((r.rev || 0) > since || r.rev === undefined) records.push(r);
  for (const l of C.links.values()) if ((l.rev || 0) > since || l.rev === undefined) links.push(l);
  for (const f of C.files.values()) if ((f.rev || 0) > since || f.rev === undefined) files.push(f);
  return { records, links, files };
}

function applyDefaults(type, data) {
  for (const f of ENTITIES[type].fields) {
    if (data[f.key] === undefined && f.default !== undefined) {
      data[f.key] = f.default === '@today' ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()) : f.default;
    }
  }
  return data;
}

export async function createRecord(type, data, { userId = null, demo = false, at, extra } = {}) {
  const cleanData = { ...applyDefaults(type, sanitize(type, data)), ...(extra || {}) };
  const errs = validate(type, cleanData);
  if (errs.length) { const e = new Error(errs.join(' ')); e.status = 400; throw e; }
  const id = await allocId();
  const t = at || now();
  const prefix = codePrefix(type, demo);
  const rec = { id, type, code: `${prefix}----`, data: cleanData, demo: !!demo, createdAt: t, updatedAt: t, createdBy: userId, updatedBy: userId, deletedAt: null, deletedBy: null };
  C.records.set(id, rec);
  const u = uow();
  u.records.add(id); u.newCodes.set(id, prefix); uncommitted.set(`r:${id}`, Date.now());
  addHistory(id, userId, 'create', null);
  return rec;
}

export function updateRecord(id, patch, { userId = null, action = 'update', extra, noHistory = false } = {}) {
  const rec = C.records.get(Number(id));
  if (!rec || rec.deletedAt) { const e = new Error('대상 자료를 찾을 수 없습니다.'); e.status = 404; throw e; }
  const cleanPatch = sanitize(rec.type, patch);
  const next = { ...rec.data, ...cleanPatch, ...(extra || {}) };
  const errs = validate(rec.type, next);
  if (errs.length) { const e = new Error(errs.join(' ')); e.status = 400; throw e; }
  const changes = [];
  for (const k of Object.keys(cleanPatch)) {
    const a = JSON.stringify(rec.data[k] ?? null); const b = JSON.stringify(next[k] ?? null);
    if (a !== b) changes.push({ field: k, from: summarize(rec.data[k]), to: summarize(next[k]) });
  }
  if (!changes.length && !extra) return rec;
  const updated = { ...rec, data: next, updatedAt: now(), updatedBy: userId };
  C.records.set(rec.id, updated);
  uow().records.add(rec.id); uncommitted.set(`r:${rec.id}`, Date.now());
  // 재분석 전의 초안·검토 표시를 같은 이력 쓰기에 보존한다.
  if(['ai-manual','ai-auto'].includes(action)){
    for(const k of ['ai','lawAi'])if(extra?.[k]&&rec.data[k]){
      const old=rec.data[k];
      changes.push({field:'_aiPrevious',from:JSON.stringify({analysis:old,suggestions:rec.data.aiSuggestions||[]}),
        to:old.contentHash!==extra[k].contentHash?'원문 변경':'재분석'});
    }
  }
  if (!noHistory) addHistory(rec.id, userId, action, changes);
  return updated;
}

function summarize(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) {
    if (v.length && typeof v[0] === 'object') return `[${v.length}개 항목]`;
    return v.join(', ');
  }
  const s = String(v);
  return s.length > 300 ? s.slice(0, 300) + '…' : s;
}

export function softDelete(id, userId) {
  const rec = C.records.get(Number(id));
  if (!rec || rec.deletedAt) return null;
  const upd = { ...rec, deletedAt: now(), deletedBy: userId };
  C.records.set(rec.id, upd);
  uow().records.add(rec.id); uncommitted.set(`r:${rec.id}`, Date.now());
  addHistory(rec.id, userId, 'delete', null);
  return upd;
}
export function restore(id, userId) {
  const rec = C.records.get(Number(id));
  if (!rec || !rec.deletedAt) return null;
  const upd = { ...rec, deletedAt: null, deletedBy: null };
  C.records.set(rec.id, upd);
  uow().records.add(rec.id); uncommitted.set(`r:${rec.id}`, Date.now());
  addHistory(rec.id, userId, 'restore', null);
  return upd;
}

// 영구 삭제: 레코드·연결·이력·첨부파일(Storage 포함)을 지우고 epoch를 바꿔 모든 인스턴스가 전체 재적재하게 한다.
export async function purgeMany(ids, { deleteObject } = {}) {
  const set = new Set(ids.map(Number));
  if (!set.size) return 0;
  const db = fdb();
  const writer = db.bulkWriter();
  for (const id of set) {
    writer.delete(recRef(id));
    C.records.delete(id);
  }
  for (const [key, l] of C.links) if (set.has(l.a) || set.has(l.b)) { writer.delete(linkRef(key)); C.links.delete(key); }
  for (const [fid, f] of C.files) {
    if (set.has(f.record_id)) {
      writer.delete(fileRef(fid)); C.files.delete(fid);
      if (deleteObject && f.storage_path) await deleteObject(f.storage_path).catch(() => {});
    }
  }
  const idList = [...set];
  for (let i = 0; i < idList.length; i += 30) {
    const h = await db.collection('history').where('record_id', 'in', idList.slice(i, i + 30)).get();
    for (const d of h.docs) writer.delete(d.ref);
  }
  await writer.close();
  await newEpoch();
  return set.size;
}
export async function newEpoch() {
  await fdb().runTransaction(async (tx) => {
    const snap = await tx.get(STATE());
    tx.set(STATE(), { epoch: crypto.randomBytes(6).toString('hex'), rev: ((snap.exists && snap.data().rev) || 0) + 1 }, { merge: true });
  });
  invalidate();
}

export function addHistory(recordId, userId, action, changes) {
  uow().history.push({ record_id: Number(recordId), user_id: userId || null, at: now(), action, changes: changes || null });
}
export async function historyOf(recordId) {
  const snap = await fdb().collection('history').where('record_id', '==', Number(recordId)).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at.localeCompare(a.at));
}

// ───────── links (양방향 관계) ─────────
const linkKey = (x, y) => `${x}_${y}`;
export function link(a, b) {
  a = Number(a); b = Number(b);
  if (!a || !b || a === b) return;
  const [x, y] = a < b ? [a, b] : [b, a];
  const key = linkKey(x, y);
  const cur = C.links.get(key);
  if (cur && !cur.deleted) return;
  C.links.set(key, { a: x, b: y, created_at: now(), deleted: false });
  uow().links.add(key); uncommitted.set(`l:${key}`, Date.now());
}
export function unlink(a, b) {
  a = Number(a); b = Number(b);
  const [x, y] = a < b ? [a, b] : [b, a];
  const key = linkKey(x, y);
  const cur = C.links.get(key);
  if (!cur || cur.deleted) return;
  C.links.set(key, { ...cur, deleted: true });
  uow().links.add(key); uncommitted.set(`l:${key}`, Date.now());
}
export function allLinks() {
  const out = [];
  for (const l of C.links.values()) if (!l.deleted) out.push([l.a, l.b]);
  return out;
}

// ───────── 첨부파일 메타데이터 (본문은 Firebase Storage) ─────────
export function putFile(meta) {
  C.files.set(meta.id, { ...meta, deleted: false });
  uow().files.add(meta.id); uncommitted.set(`f:${meta.id}`, Date.now());
}
// 한 자료의 첨부파일 메타(삭제 표시 제외)
export function filesOf(recordId) { const out = []; for (const f of C.files.values()) if (!f.deleted && Number(f.record_id) === Number(recordId)) out.push(f); return out; }
export function getFile(id) { const f = C.files.get(Number(id)); return f && !f.deleted ? f : null; }
export function markFileDeleted(id) {
  const f = C.files.get(Number(id));
  if (!f) return;
  C.files.set(f.id, { ...f, deleted: true });
  uow().files.add(f.id); uncommitted.set(`f:${f.id}`, Date.now());
}
export function allFilesMeta() {
  const out = [];
  for (const f of C.files.values()) {
    if (f.deleted) continue;
    out.push({ id: f.id, record_id: f.record_id, original_name: f.original_name, mime: f.mime, size: f.size, uploaded_by: f.uploaded_by, uploaded_at: f.uploaded_at, storage_path: f.storage_path, fileHash: f.fileHash || null, uploadHash: f.uploadHash || null, extract: f.extract || null, duplicateOf: f.duplicateOf || null });
  }
  return out;
}

// ───────── users (Firestore users/{uid}) ─────────
export function cachedUsers() { return C.users || []; }
export function publicUser(u) {
  return u && { id: u.uid, username: u.email, email: u.email, name: u.name, role: u.role, siteIds: Array.isArray(u.siteIds) ? u.siteIds : [], active: u.active !== false, createdAt: u.createdAt || null, lastLogin: u.lastLogin || null };
}
