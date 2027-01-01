// 3-3 세이프티 가디언스 연동 (서버 간 연동 인터페이스)
// 원칙
// - 두 시스템은 독립 운영(Firebase 통합 없음). 기본값은 "연동 꺼짐"이며, 관리자가 켜고 유형별로 허용해야 한다.
// - 보내기: 담당자 요청 → 관리자 승인 → (연동이 켜져 있으면) 전송. 승인되지 않은 자료는 절대 보내지 않는다.
// - 받기: 서명(HMAC)·시각·일회용 값(nonce)·중복키(Idempotency-Key)를 확인한 뒤 "검토 대기"로만 저장한다.
//   자동 반영하지 않으며, 기존 자료와 다르면 "충돌 검토"로 두고 관리자가 항목별로 선택한다.
// - 인증값은 서버 환경변수에만 둔다(GUARDIANS_API_URL, GUARDIANS_SHARED_SECRET). 화면·로그에 값을 남기지 않는다.
// - 실제 상대 시스템과 서명 검증까지 성공한 연결 시험 기록이 없으면 "연결 확인됨"을 표시하지 않는다.
// - 연동이 꺼져 있어도 JSON·Excel 파일로 수동 전달·가져오기가 가능하다.
import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { OPT, ENTITIES, kstToday } from '../shared/schema.js';
import { GX_RA_ROW_COLS, GX_SCHEMA, GX_SEND, GX_RECV, GX_OUT_STATUS, GX_IN_STATUS, cleanInbound, scrubText, missingRequired } from '../shared/guardians.js';
import { fdb } from './firebase.js';
import { getSettings, setSettings, getRecord, allRecords, createRecord, updateRecord, addHistory, commit, now } from './store.js';
import { safeFetch } from './netguard.js';

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const COL = { out: 'gx_outbox', in: 'gx_inbox', map: 'gx_map', log: 'gx_log', nonce: 'gx_nonce' };
const SKEW_SEC = 300;

// ───────── 환경변수(값은 서버에서만) ─────────
export function gxConfig() {
  const url = String(process.env.GUARDIANS_API_URL || process.env.SAFETY_GUARDIANS_API_URL || '').trim().replace(/\/+$/, '');
  const secret = String(process.env.GUARDIANS_SHARED_SECRET || process.env.SAFETY_GUARDIANS_SECRET || '').trim();
  const keyId = String(process.env.GUARDIANS_KEY_ID || 'si-1').trim();
  return { url, secret, keyId };
}
export const DEFAULT_GX = { enabled: false, send: {}, recv: {}, lastTest: null };
export const gxSettings = () => ({ ...DEFAULT_GX, ...(getSettings().guardians || {}) });

// 연결 상태: 실제 확인한 사실만 표시
export function gxState() {
  const c = gxConfig(); const s = gxSettings();
  const configured = !!(c.url && c.secret);
  let label; let level;
  if (!configured) { label = '연동 정보 미설정(상대 시스템 주소·공유 비밀키 없음)'; level = 'none'; }
  else if (!s.enabled) { label = '연동 꺼짐(관리자 설정)'; level = 'off'; }
  else if (!s.lastTest) { label = '연결 시험 전(실제 연결 확인 안 됨)'; level = 'untested'; }
  else if (!s.lastTest.ok) { label = `최근 연결 시험 실패: ${s.lastTest.message || ''}`; level = 'fail'; }
  else { label = `연결 시험 성공(${String(s.lastTest.at).slice(0, 16).replace('T', ' ')} UTC 기준, 상대 서명 확인)`; level = 'ok'; }
  return { configured, urlSet: !!c.url, secretSet: !!c.secret, enabled: !!s.enabled, label, level, lastTest: s.lastTest, send: s.send || {}, recv: s.recv || {} };
}

// ───────── 서명(HMAC-SHA256) ─────────
export function signRequest(secret, { method, path, ts, nonce, body }) {
  return crypto.createHmac('sha256', secret).update(`${method.toUpperCase()}\n${path}\n${ts}\n${nonce}\n${sha(body || '')}`).digest('hex');
}
export function signResponse(secret, { status, ts, body }) {
  return crypto.createHmac('sha256', secret).update(`${status}\n${ts}\n${sha(body || '')}`).digest('hex');
}
const safeEq = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function verifyInbound(req) {
  const c = gxConfig();
  if (!c.secret) return '연동 비밀키가 설정되지 않았습니다.';
  const ts = Number(req.headers['x-si-timestamp']); const nonce = String(req.headers['x-si-nonce'] || ''); const sig = String(req.headers['x-si-signature'] || '');
  if (!ts || !nonce || !sig) return '서명 정보가 없습니다.';
  if (Math.abs(Date.now() / 1000 - ts) > SKEW_SEC) return '요청 시각이 허용 범위를 벗어났습니다.';
  if (!/^[\w-]{8,80}$/.test(nonce)) return '일회용 값 형식이 올바르지 않습니다.';
  const path = req.originalUrl.split('?')[0];
  const expect = signRequest(c.secret, { method: req.method, path, ts, nonce, body: req.rawBody ? req.rawBody.toString('utf8') : '' });
  if (!safeEq(expect, sig)) return '서명이 일치하지 않습니다.';
  const ref = fdb().collection(COL.nonce).doc(nonce);
  const ok = await fdb().runTransaction(async (t) => { const d = await t.get(ref); if (d.exists) return false; t.set(ref, { at: now() }); return true; });
  if (!ok) return '이미 사용된 요청입니다(재전송 차단).';
  return null;
}

// ───────── 기록 ─────────
async function gxLog(action, by, detail = {}) {
  await fdb().collection(COL.log).add({ at: now(), action, by: by || 'system', detail }).catch(() => {});
}

// ───────── 매핑 ─────────
const siteMapId = (siteId) => `site__${siteId}`;
async function siteMaps() {
  const q = await fdb().collection(COL.map).where('kind', '==', 'site').get();
  return q.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function siteBySg(sgId) {
  if (!sgId) return null;
  const q = await fdb().collection(COL.map).where('kind', '==', 'site').where('sgId', '==', String(sgId)).limit(1).get();
  return q.empty ? null : { id: q.docs[0].id, ...q.docs[0].data() };
}
async function recordMapBySg(sgType, sgId) {
  const q = await fdb().collection(COL.map).where('kind', '==', 'record').where('sgId', '==', String(sgId)).get();
  const hit = q.docs.map((d) => ({ id: d.id, ...d.data() })).find((m) => !sgType || m.sgType === sgType);
  return hit || null;
}

// ───────── 보내기 자료 만들기 ─────────
function valueOut(f, v) {
  if (v === undefined || v === null || v === '') return undefined;
  if (f?.type === 'rows' && f.key === 'sheetRows') return (v || []).slice(0, 300).map((row) => Object.fromEntries(GX_RA_ROW_COLS.filter((k) => row[k] !== undefined && row[k] !== null && row[k] !== '').map((k) => [k, typeof row[k] === 'string' ? scrubText(row[k]).slice(0, 1000) : row[k]]))); // 5-Q
  if (f?.type === 'checkitems') return (v || []).map((it) => ({ category: scrubText(it.category || it.group || ''), text: scrubText(it.text || it.title || '') })).filter((x) => x.text).slice(0, 300);
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? scrubText(x) : x)).filter((x) => typeof x === 'string' || typeof x === 'number');
  if (typeof v === 'string') return scrubText(v).slice(0, 8000);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  return undefined;
}
export function buildPayload(type, rec) {
  const def = GX_SEND[type];
  const ent = ENTITIES[rec.type];
  const payload = {}; const fields = new Map(ent.fields.map((f) => [f.key, f]));
  for (const k of def.fields) {
    const f = fields.get(k);
    if (!f || f.private) continue;
    const v = valueOut(f, rec.data[k]);
    if (v !== undefined && !(Array.isArray(v) && !v.length)) payload[k] = v;
  }
  return payload;
}
function siteIdsOf(type, rec) {
  const key = GX_SEND[type].site; if (!key) return [];
  const v = rec.data[key];
  return (Array.isArray(v) ? v : v ? [v] : []).map(Number).filter(Boolean);
}
export function sendTypesFor(rec) {
  return Object.entries(GX_SEND).filter(([, d]) => d.entity === rec.type && (!d.when || d.when(rec))).map(([k, d]) => ({ type: k, label: d.label }));
}

async function previewFor(rec, type) {
  const payload = buildPayload(type, rec);
  const siteIds = siteIdsOf(type, rec);
  const maps = await siteMaps();
  const targets = siteIds.map((id) => { const m = maps.find((x) => Number(x.siteId) === id); return { siteId: id, siteName: getRecord(id)?.data?.name || '', sgId: m?.sgId || '', mapped: !!m }; });
  const warnings = [];
  if (rec.demo) warnings.push('예시(DEMO) 자료는 전송할 수 없습니다.');
  if (targets.some((t) => !t.mapped)) warnings.push('대상 사업장 중 가디언스 사업장과 매핑되지 않은 곳이 있습니다(사업장 매핑에서 연결).');
  if (!Object.keys(payload).length) warnings.push('보낼 내용이 없습니다.');
  const miss = missingRequired(type, payload);
  if (miss.length) warnings.push(`필수 항목이 비어 있습니다: ${miss.join(', ')}`);
  return { type, label: GX_SEND[type].label, payload, targets, warnings, excluded: '비공개 필드·메모·담당자 개인정보는 보내지 않습니다.' };
}

function envelope(item) {
  return {
    schema: GX_SCHEMA, direction: 'si→sg', type: item.type, idempotencyKey: item.idempotencyKey, sentAt: now(),
    source: { system: 'safety-intelligence', id: String(item.recordId), code: item.recordCode, version: item.recordVersion },
    targets: (item.targets || []).map((t) => ({ sgWorkplaceId: t.sgId || null, siSiteId: String(t.siteId) })),
    approvedAt: item.approvedAt || null, approvedRole: 'admin',
    payload: item.payload,
  };
}

// ───────── 실제 전송(서명 포함) ─────────
async function signedFetch(method, path, bodyObj) {
  const c = gxConfig();
  if (!c.url || !c.secret) throw Object.assign(new Error('연동 정보(GUARDIANS_API_URL·GUARDIANS_SHARED_SECRET)가 설정되지 않았습니다.'), { status: 400, expose: true });
  const full = new URL(c.url + path);
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const ts = Math.floor(Date.now() / 1000); const nonce = crypto.randomUUID();
  const sig = signRequest(c.secret, { method, path: full.pathname, ts, nonce, body });
  const r = await safeFetch(full.toString(), {
    method, body: body || undefined, timeoutMs: 15000, maxBytes: 512 * 1024,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-SI-Key-Id': c.keyId, 'X-SI-Timestamp': String(ts), 'X-SI-Nonce': nonce, 'X-SI-Signature': sig, ...(bodyObj?.idempotencyKey ? { 'Idempotency-Key': bodyObj.idempotencyKey } : {}) },
  });
  // 상대 응답 서명 확인(가짜 서버·중간 변조 차단)
  const rts = Number(r.headers?.['x-sg-timestamp'] || 0);
  const rsig = r.headers?.['x-sg-signature'] || '';
  const verified = !!rsig && Math.abs(Date.now() / 1000 - rts) <= SKEW_SEC && safeEq(signResponse(c.secret, { status: r.status, ts: rts, body: r.text }), rsig);
  let json = null; try { json = JSON.parse(r.text || 'null'); } catch { /* 형식 오류 */ }
  return { status: r.status, ok: r.ok, verified, json };
}

async function sendItems(items, by) {
  const st = gxState();
  if (!st.configured) throw Object.assign(new Error('연동 정보가 설정되지 않아 전송할 수 없습니다. 파일 내보내기를 이용하세요.'), { status: 400, expose: true });
  if (!st.enabled) throw Object.assign(new Error('연동이 꺼져 있습니다. 연동 설정에서 켜거나 파일 내보내기를 이용하세요.'), { status: 400, expose: true });
  const results = [];
  for (const it of items) {
    const ref = fdb().collection(COL.out).doc(it.id);
    if (!['승인됨', '전송 실패'].includes(it.status)) { results.push({ id: it.id, result: 'skip', reason: `상태가 ${it.status}입니다.` }); continue; }
    if (!st.send[it.type]) { results.push({ id: it.id, result: 'skip', reason: '이 유형은 전송 허용이 꺼져 있습니다.' }); continue; }
    let r; let error = '';
    // 5.5-S 보내기 직전 사업장 매핑을 다시 확인한다. 매핑이 빠진 사업장이 있으면 상대에 보내지 않는다
    if (GX_SEND[it.type]?.site && (it.targets || []).length) {
      const maps = await siteMaps();
      it.targets = it.targets.map((t) => { const m = maps.find((x) => Number(x.siteId) === Number(t.siteId)); return { ...t, sgId: m?.sgId || '', mapped: !!m }; });
      const un = it.targets.filter((t) => !t.mapped);
      if (un.length) error = `가디언스 사업장과 매핑되지 않은 사업장이 있어 보내지 않았습니다: ${un.map((t) => t.siteName || t.siteId).join(', ')}. 사업장 매핑 후 다시 전송하세요.`;
    }
    if (!error) {
      try { r = await signedFetch('POST', '/si/v1/inbound', envelope(it)); }
      catch (e) { error = e.name === 'AbortError' || /abort/i.test(e.message) ? '상대 서버 응답 시간 초과(15초). 잠시 후 다시 전송하세요.' : /fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET/i.test(`${e.message} ${e.cause?.code || ''}`) ? '상대 서버에 연결할 수 없습니다. 주소·서버 상태를 확인한 뒤 다시 전송하세요.' : e.message; }
    }
    const one = r?.json?.results?.find((x) => x.idempotencyKey === it.idempotencyKey) || r?.json;
    const accepted = r && r.ok && r.verified && one && ['accepted', 'duplicate'].includes(one.result);
    if (!error && r && !r.verified) error = '상대 시스템 응답 서명을 확인하지 못했습니다.';
    if (!error && r && !accepted) error = `상대 시스템이 거부했습니다(${r.status}${one?.reason ? `: ${one.reason}` : ''}).`;
    const patch = { attempts: (it.attempts || 0) + 1, lastTriedAt: now(), lastTriedBy: by, targets: it.targets || [] };
    if (accepted) {
      Object.assign(patch, { status: '전송 완료', sentAt: now(), lastError: '', sgId: String(one.sgId || ''), sgResult: one.result });
      if (one.sgId) await fdb().collection(COL.map).doc(`rec__${it.recordId}__${it.type}`).set({ kind: 'record', siId: String(it.recordId), siCode: it.recordCode, siType: getRecord(it.recordId)?.type || '', sgType: it.type, sgId: String(one.sgId), lastSyncedAt: now(), by, at: now() }, { merge: true });
    } else Object.assign(patch, { status: '전송 실패', lastError: String(error).slice(0, 300) });
    await ref.update(patch);
    await gxLog(accepted ? 'send-ok' : 'send-fail', by, { outbox: it.id, type: it.type, code: it.recordCode, error: patch.lastError || '' });
    results.push({ id: it.id, result: accepted ? 'sent' : 'failed', reason: patch.lastError || '' });
  }
  return results;
}

// ───────── 받기: 공통 처리(서버 간 API·파일 가져오기 모두) ─────────
const SG_FLOW = { 접수: '접수', 조치중: '조치 진행 중', 조치완료: '조치결과 제출', 검토중: '조치결과 제출', 반려: '보완 요청', 최종완료: '조치결과 제출' };

async function detectConflict(type, data, siteMap, sourceId) {
  if (type === 'workplace' && siteMap) {
    const site = getRecord(siteMap.siteId); if (!site) return null;
    const diffs = [];
    if (data.name && data.name !== site.data.name) diffs.push({ key: 'name', label: '사업장명', si: site.data.name || '', sg: data.name });
    if (data.industry && OPT.industries.includes(data.industry) && data.industry !== site.data.industry) diffs.push({ key: 'industry', label: '업종', si: site.data.industry || '', sg: data.industry });
    return diffs.length ? { recordId: site.id, diffs } : null;
  }
  if (type === 'improvement_status' && data.requestKey) {
    const m = await recordMapBySg('action_request', data.requestKey);
    const task = m && getRecord(m.siId);
    if (!task) return null;
    const flow = SG_FLOW[data.status];
    if (flow && task.data.flow && task.data.flow !== flow && task.updatedAt > (m.lastSyncedAt || '')) return { recordId: task.id, diffs: [{ key: 'flow', label: '진행 단계', si: task.data.flow, sg: flow }] };
  }
  return null;
}

export async function ingest(env, { via, by = 'guardians' }) {
  const fail = (reason) => ({ idempotencyKey: env?.idempotencyKey || null, result: 'rejected', reason });
  if (!env || typeof env !== 'object') return fail('형식 오류');
  if (env.schema !== GX_SCHEMA) return fail(`schema는 ${GX_SCHEMA} 이어야 합니다.`);
  if (env.direction !== 'sg→si') return fail('direction은 sg→si 이어야 합니다.');
  const key = String(env.idempotencyKey || '');
  if (!/^[\w:.\-/]{6,200}$/.test(key)) return fail('idempotencyKey 형식 오류');
  const def = GX_RECV[env.type]; if (!def) return fail('알 수 없는 자료 유형');
  const sourceId = String(env.source?.id || '').slice(0, 120); if (!sourceId) return fail('source.id 없음');
  if (via === 'api') { const s = gxSettings(); if (!s.enabled || !s.recv?.[env.type]) return fail('이 유형의 수신이 허용되어 있지 않습니다.'); }
  const cleaned = cleanInbound(env.type, env.payload);
  const id = sha(key).slice(0, 40);
  const ref = fdb().collection(COL.in).doc(id);
  const workplaceId = env.type === 'workplace' ? sourceId : String(cleaned.data.workplaceId || '');
  const sm = await siteBySg(workplaceId);
  const conflict = await detectConflict(env.type, cleaned.data, sm, sourceId);
  const doc = {
    type: env.type, label: def.label, idempotencyKey: key, via, receivedAt: now(), sentAt: String(env.sentAt || '').slice(0, 40),
    externalId: sourceId, externalVersion: String(env.source?.version || '').slice(0, 60), sgWorkplaceId: workplaceId || '',
    siteId: sm ? Number(sm.siteId) : null, data: cleaned.data, dropped: cleaned.dropped,
    status: conflict ? '충돌 검토' : '검토 대기', conflict: conflict || null, by,
  };
  const created = await fdb().runTransaction(async (t) => { const d = await t.get(ref); if (d.exists) return false; t.set(ref, doc); return true; });
  if (!created) return { idempotencyKey: key, result: 'duplicate', siId: id };
  await gxLog('receive', by, { inbox: id, type: env.type, via, conflict: !!conflict, dropped: cleaned.dropped });
  return { idempotencyKey: key, result: 'accepted', siId: id, status: doc.status, dropped: cleaned.dropped };
}

// 관리자 결정: apply(반영) / keep(참고 보관) / ignore(반영 안 함)
async function decide(id, body, user) {
  const ref = fdb().collection(COL.in).doc(id);
  const snap = await ref.get(); if (!snap.exists) throw Object.assign(new Error('수신 자료를 찾을 수 없습니다.'), { status: 404, expose: true });
  const it = snap.data();
  if (!['검토 대기', '충돌 검토', '오류'].includes(it.status)) throw Object.assign(new Error(`이미 처리된 자료입니다(${it.status}).`), { status: 409, expose: true });
  const action = body.action;
  const stamp = `[가디언스 수신 ${kstToday()}]`;
  let applied = null;
  if (action === 'ignore' || action === 'keep') {
    await ref.update({ status: action === 'ignore' ? '반영 안 함' : '참고 보관', decidedBy: user.uid, decidedAt: now(), note: String(body.note || '').slice(0, 500) });
    await gxLog(`inbox-${action}`, user.uid, { inbox: id, type: it.type });
    return { status: action === 'ignore' ? '반영 안 함' : '참고 보관' };
  }
  if (action !== 'apply') throw Object.assign(new Error('action은 apply, keep, ignore 중 하나입니다.'), { status: 400, expose: true });
  const target = GX_RECV[it.type].apply;
  if (!target) throw Object.assign(new Error('이 유형은 반영 대상이 없어 "참고 보관"만 가능합니다.'), { status: 400, expose: true });
  const choose = body.fields || {}; // {key: 'si'|'sg'} 충돌 항목별 선택
  if (it.conflict?.diffs?.some((d) => !['si', 'sg'].includes(choose[d.key]))) throw Object.assign(new Error('충돌 항목마다 유지(si) 또는 수신값(sg)을 선택하세요.'), { status: 400, expose: true });
  const takeSg = (k) => !it.conflict || choose[k] === 'sg';

  if (target === 'site') {
    let siteId = it.siteId;
    if (!siteId && body.siteId) { const s = getRecord(body.siteId); if (!s || s.type !== 'site') throw Object.assign(new Error('연결할 사업장을 찾을 수 없습니다.'), { status: 400, expose: true }); siteId = s.id; }
    if (!siteId && body.create) {
      const ind = OPT.industries.includes(it.data.industry) ? it.data.industry : undefined;
      const rec = await createRecord('site', { name: it.data.name || `가디언스 사업장 ${it.externalId}`, ...(ind ? { industry: ind } : {}), memo: `${stamp} 세이프티 가디언스 사업장 정보로 등록(외부 ID ${it.externalId})` }, { userId: user.uid });
      siteId = rec.id;
    }
    if (!siteId) throw Object.assign(new Error('매핑된 사업장이 없습니다. 기존 사업장을 선택하거나 새로 등록을 선택하세요.'), { status: 400, expose: true });
    const site = getRecord(siteId); const patch = {};
    if (it.data.name && takeSg('name') && it.data.name !== site.data.name && (it.siteId || body.siteId)) patch.name = it.data.name;
    if (it.data.industry && OPT.industries.includes(it.data.industry) && takeSg('industry') && it.data.industry !== site.data.industry) patch.industry = it.data.industry;
    if (Object.keys(patch).length) updateRecord(siteId, patch, { userId: user.uid, action: 'guardians-sync' });
    await fdb().collection(COL.map).doc(siteMapId(siteId)).set({ kind: 'site', siteId: String(siteId), sgId: it.externalId, sgName: it.data.name || '', lastSyncedAt: now(), by: user.uid, at: now() }, { merge: true });
    applied = { recordId: siteId, changed: Object.keys(patch) };
  } else if (target === 'task') {
    const m = it.data.requestKey ? await recordMapBySg('action_request', it.data.requestKey) : null;
    const task = m && getRecord(m.siId);
    if (!task) throw Object.assign(new Error('연결된 조치 요청(업무)을 찾지 못했습니다. "참고 보관"으로 처리하세요.'), { status: 400, expose: true });
    const patch = {};
    const flow = SG_FLOW[it.data.status];
    if (flow && takeSg('flow') && flow !== task.data.flow) patch.flow = flow; // 본사 '최종 완료'는 자동으로 하지 않음
    const line = `${stamp} 상태 ${it.data.status || '-'}${it.data.completedAt ? `, 완료일 ${it.data.completedAt}` : ''}${it.data.actionSummary ? ` — ${it.data.actionSummary}` : ''}`;
    patch.result = [task.data.result, line].filter(Boolean).join('\n').slice(-8000);
    updateRecord(task.id, patch, { userId: user.uid, action: 'guardians-sync' });
    await fdb().collection(COL.map).doc(m.id).update({ lastSyncedAt: now() });
    applied = { recordId: task.id, changed: Object.keys(patch) };
  } else if (target === 'event') {
    const m = it.data.eventKey ? await recordMapBySg('calendar_event', it.data.eventKey) : null;
    const ev = m && getRecord(m.siId);
    if (!ev) throw Object.assign(new Error('연결된 일정을 찾지 못했습니다. "참고 보관"으로 처리하세요.'), { status: 400, expose: true });
    const line = `${stamp} ${it.data.workplaceId ? `가디언스 사업장 ${it.data.workplaceId} ` : ''}이행 상태 ${it.data.status || '-'}${it.data.completedAt ? ` (${it.data.completedAt})` : ''}`;
    updateRecord(ev.id, { memo: [ev.data.memo, line].filter(Boolean).join('\n').slice(-4000) }, { userId: user.uid, action: 'guardians-sync' });
    applied = { recordId: ev.id, changed: ['memo'] };
  }
  await commit();
  await ref.update({ status: '반영 완료', decidedBy: user.uid, decidedAt: now(), applied, choices: choose });
  await gxLog('inbox-apply', user.uid, { inbox: id, type: it.type, applied });
  return { status: '반영 완료', applied };
}

// ───────── 상대측 준비사항(작업 목록) ─────────
export const SG_TODO = [
  '서버 함수 추가: POST /si/v1/inbound (세이프티 인텔리전스 → 가디언스 수신), GET /si/v1/ping (연결 시험)',
  '요청 서명 검증: X-SI-Timestamp·X-SI-Nonce·X-SI-Signature = HMAC-SHA256(공유비밀키, "METHOD\\n경로\\n시각\\nnonce\\nsha256(본문)"), 5분 이내·nonce 1회만 허용',
  '응답 서명: X-SG-Timestamp·X-SG-Signature = HMAC-SHA256(공유비밀키, "상태코드\\n시각\\nsha256(응답본문)")',
  '중복 방지: Idempotency-Key(봉투의 idempotencyKey) 기준 1회만 저장하고, 다시 오면 result "duplicate" 응답',
  '응답 형식: {"results":[{"idempotencyKey","result":"accepted|duplicate|rejected","sgId","reason"}]}',
  '수신 자료는 가디언스 관리자 승인 화면을 거쳐 반영(자동 공지·자동 업무 배정·알림 대량 발송 금지)',
  '보내기(가디언스 → 인텔리전스): POST {인텔리전스 주소}/api/guardians/inbound 로 같은 서명 방식, 봉투 schema "si-sg/1", direction "sg→si"',
  '보내기 전 개인정보 제거: 재해자 성명·생년월일·연락처·주소·서명·사진은 보내지 않음(인텔리전스도 수신 시 다시 제거)',
  'ID 매핑: 가디언스 사업장 ID(workplaces 문서 ID)를 그대로 workplaceId로 사용, 조치 요청 응답의 sgId를 개선조치 연결키(requestKey)로 사용',
  '공유 비밀키는 양쪽 서버 환경변수에만 저장(VITE_ 접두어 금지, 저장소·로그 금지), 키 교체 시 양쪽 동시 변경',
];

// ───────── 라우트 ─────────
// 서버 간(사용자 로그인 없음) 경로: app.js에서 requireAuth 앞에 등록
export function registerGuardiansPublic(app, { wrap }) {
  app.get('/api/guardians/ping', wrap(async (req, res) => {
    const e = await verifyInbound(req);
    if (e) return res.status(401).json({ ok: false, error: e });
    res.json({ ok: true, schema: GX_SCHEMA, enabled: gxSettings().enabled });
  }));
  app.post('/api/guardians/inbound', wrap(async (req, res) => {
    const e = await verifyInbound(req);
    if (e) { await gxLog('inbound-reject', 'guardians', { reason: e }); return res.status(401).json({ ok: false, error: e }); }
    if (!gxSettings().enabled) return res.status(403).json({ ok: false, error: '세이프티 인텔리전스에서 연동이 꺼져 있습니다.' });
    const list = Array.isArray(req.body?.items) ? req.body.items : [req.body];
    if (list.length > 100) return res.status(413).json({ ok: false, error: '한 번에 100건까지 보낼 수 있습니다.' });
    const results = [];
    for (const env of list) results.push(await ingest(env, { via: 'api' }));
    res.json({ ok: true, results });
  }));
}

export function registerGuardiansRoutes(app, { wrap, requireEditor, requireAdmin }) {
  const outCol = () => fdb().collection(COL.out);
  const inCol = () => fdb().collection(COL.in);

  app.get('/api/guardians/status', requireEditor, wrap(async (req, res) => {
    const count = async (col, field, values) => {
      const o = {};
      for (const v of values) { try { o[v] = (await fdb().collection(col).where(field, '==', v).count().get()).data().count; } catch { o[v] = null; } }
      return o;
    };
    res.json({ state: gxState(), out: await count(COL.out, 'status', GX_OUT_STATUS), in: await count(COL.in, 'status', GX_IN_STATUS), sendTypes: Object.entries(GX_SEND).map(([k, d]) => ({ type: k, label: d.label, entity: d.entity })), recvTypes: Object.entries(GX_RECV).map(([k, d]) => ({ type: k, label: d.label, apply: d.apply || '' })), todo: SG_TODO, schema: GX_SCHEMA });
  }));

  app.put('/api/guardians/settings', requireAdmin, wrap(async (req, res) => {
    const b = req.body || {}; const cur = gxSettings();
    const pickBool = (src, keys) => Object.fromEntries(keys.map((k) => [k, !!src?.[k]]));
    const next = { ...cur, enabled: !!b.enabled, send: pickBool(b.send, Object.keys(GX_SEND)), recv: pickBool(b.recv, Object.keys(GX_RECV)) };
    await setSettings({ guardians: next });
    await gxLog('settings', req.user.uid, { enabled: next.enabled, send: Object.keys(next.send).filter((k) => next.send[k]), recv: Object.keys(next.recv).filter((k) => next.recv[k]) });
    res.json({ state: gxState() });
  }));

  app.post('/api/guardians/test', requireAdmin, wrap(async (req, res) => {
    let result;
    try {
      const r = await signedFetch('GET', '/si/v1/ping');
      if (!r.ok) result = { ok: false, message: `응답 코드 ${r.status}` };
      else if (!r.verified) result = { ok: false, message: '응답 서명을 확인하지 못했습니다(상대 시스템 연동 기능 미구현 또는 비밀키 불일치).' };
      else if (r.json?.schema !== GX_SCHEMA) result = { ok: false, message: `규격 불일치(${r.json?.schema || '없음'})` };
      else result = { ok: true, message: '서명 확인 완료' };
    } catch (e) { result = { ok: false, message: String(e.message).slice(0, 200) }; }
    const lastTest = { ...result, at: now(), by: req.user.uid };
    await setSettings({ guardians: { ...gxSettings(), lastTest } });
    await gxLog('test', req.user.uid, result);
    res.json({ state: gxState(), result });
  }));

  // 자료별 전송 가능 유형·미리보기
  app.get('/api/guardians/preview/:id', requireEditor, wrap(async (req, res) => {
    const rec = getRecord(req.params.id); if (!rec || rec.deletedAt) return bad(res, '자료를 찾을 수 없습니다.', 404);
    const types = sendTypesFor(rec);
    const type = String(req.query.type || types[0]?.type || '');
    if (!types.some((t) => t.type === type)) return res.json({ types, preview: null, state: gxState() });
    res.json({ types, preview: await previewFor(rec, type), state: gxState() });
  }));

  // 전송 요청(승인 대기)
  app.post('/api/guardians/outbox', requireEditor, wrap(async (req, res) => {
    const rec = getRecord(req.body?.recordId); const type = String(req.body?.type || '');
    if (!rec || rec.deletedAt) return bad(res, '자료를 찾을 수 없습니다.', 404);
    if (!sendTypesFor(rec).some((t) => t.type === type)) return bad(res, '이 자료로 보낼 수 없는 유형입니다.');
    const pv = await previewFor(rec, type);
    if (rec.demo) return bad(res, '예시(DEMO) 자료는 전송할 수 없습니다.');
    if (!Object.keys(pv.payload).length) return bad(res, '보낼 내용이 없습니다.');
    const miss = missingRequired(type, pv.payload);
    if (miss.length) return bad(res, `필수 항목이 비어 있어 보낼 수 없습니다: ${miss.join(', ')}`);
    const hash = sha(JSON.stringify(pv.payload)).slice(0, 16);
    const idempotencyKey = `si:${type}:${rec.id}:${hash}`;
    const id = sha(idempotencyKey).slice(0, 32);
    const ref = outCol().doc(id);
    const item = { type, label: pv.label, recordId: rec.id, recordCode: rec.code, recordVersion: rec.updatedAt, title: String(rec.data.title || rec.data.name || '').slice(0, 200), payload: pv.payload, targets: pv.targets, idempotencyKey, status: '승인 대기', requestedBy: req.user.uid, requestedAt: now(), note: String(req.body?.note || '').slice(0, 500), attempts: 0 };
    const created = await fdb().runTransaction(async (t) => { const d = await t.get(ref); if (d.exists && !['반려', '취소'].includes(d.data().status)) return d.data(); t.set(ref, item); return null; });
    if (created) return res.status(409).json({ error: `같은 내용의 전송 요청이 이미 있습니다(${created.status}).`, id });
    await gxLog('request', req.user.uid, { outbox: id, type, code: rec.code });
    res.json({ id, item });
  }));

  app.get('/api/guardians/outbox', requireEditor, wrap(async (req, res) => {
    let q = outCol();
    if (req.query.status) q = q.where('status', '==', String(req.query.status));
    const s = await q.limit(300).get();
    const items = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
    res.json({ items, state: gxState() });
  }));

  const outAction = (fn) => wrap(async (req, res) => {
    const ref = outCol().doc(String(req.params.id)); const d = await ref.get();
    if (!d.exists) return bad(res, '전송 요청을 찾을 수 없습니다.', 404);
    const out = await fn({ ...d.data(), id: d.id }, ref, req, res);
    if (out !== undefined) res.json(out);
  });
  app.post('/api/guardians/outbox/:id/approve', requireAdmin, outAction(async (it, ref, req, res) => {
    if (it.status !== '승인 대기') return bad(res, `승인 대기 상태가 아닙니다(${it.status}).`, 409);
    const rec = getRecord(it.recordId);
    const changed = !rec || rec.updatedAt !== it.recordVersion;
    if (changed && !req.body?.confirmChanged) return bad(res, '요청 이후 원본 자료가 변경되었습니다. 새로 요청하거나 변경 사실을 확인하고 승인하세요.', 409);
    await ref.update({ status: '승인됨', approvedBy: req.user.uid, approvedAt: now(), approvedWithChange: changed });
    await gxLog('approve', req.user.uid, { outbox: it.id, type: it.type, code: it.recordCode });
    return { ok: true };
  }));
  app.post('/api/guardians/outbox/:id/reject', requireAdmin, outAction(async (it, ref, req, res) => {
    if (!['승인 대기', '승인됨', '전송 실패'].includes(it.status)) return bad(res, `반려할 수 없는 상태입니다(${it.status}).`, 409);
    await ref.update({ status: '반려', rejectedBy: req.user.uid, rejectedAt: now(), rejectReason: String(req.body?.reason || '').slice(0, 500) });
    await gxLog('reject', req.user.uid, { outbox: it.id });
    return { ok: true };
  }));
  app.post('/api/guardians/outbox/:id/cancel', requireEditor, outAction(async (it, ref, req, res) => {
    if (it.status !== '승인 대기') return bad(res, '승인 대기 중인 요청만 취소할 수 있습니다.', 409);
    if (it.requestedBy !== req.user.uid && req.user.role !== 'admin') return bad(res, '요청자 또는 관리자만 취소할 수 있습니다.', 403);
    await ref.update({ status: '취소', canceledAt: now(), canceledBy: req.user.uid });
    return { ok: true };
  }));
  app.post('/api/guardians/outbox/:id/send', requireAdmin, outAction(async (it, _ref, req) => ({ results: await sendItems([it], req.user.uid) })));
  app.post('/api/guardians/send-approved', requireAdmin, wrap(async (req, res) => {
    const s = await outCol().where('status', '==', '승인됨').limit(20).get();
    res.json({ results: await sendItems(s.docs.map((d) => ({ id: d.id, ...d.data() })), req.user.uid) });
  }));

  // 수신함
  app.get('/api/guardians/inbox', requireEditor, wrap(async (req, res) => {
    let q = inCol();
    if (req.query.status) q = q.where('status', '==', String(req.query.status));
    const s = await q.limit(300).get();
    res.json({ items: s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt))) });
  }));
  app.post('/api/guardians/inbox/:id/decide', requireAdmin, wrap(async (req, res) => res.json(await decide(String(req.params.id), req.body || {}, req.user))));

  // 사업장 매핑
  app.get('/api/guardians/sites', requireEditor, wrap(async (req, res) => {
    const maps = await siteMaps();
    const sites = allRecords({ type: 'site' }).map((s) => { const m = maps.find((x) => Number(x.siteId) === s.id); return { siteId: s.id, code: s.code, name: s.data.name, industry: s.data.industry || '', demo: !!s.demo, sgId: m?.sgId || '', sgName: m?.sgName || '', lastSyncedAt: m?.lastSyncedAt || '' }; });
    res.json({ sites });
  }));
  app.put('/api/guardians/sites/:siteId', requireAdmin, wrap(async (req, res) => {
    const s = getRecord(req.params.siteId); if (!s || s.type !== 'site') return bad(res, '사업장을 찾을 수 없습니다.', 404);
    const sgId = String(req.body?.sgId || '').trim().slice(0, 120);
    const ref = fdb().collection(COL.map).doc(siteMapId(s.id));
    if (!sgId) { await ref.delete(); await gxLog('site-unmap', req.user.uid, { siteId: s.id }); return res.json({ ok: true }); }
    const dup = await siteBySg(sgId);
    if (dup && Number(dup.siteId) !== s.id) return bad(res, `이 가디언스 사업장 ID는 이미 다른 사업장(${getRecord(dup.siteId)?.data?.name || dup.siteId})에 연결되어 있습니다.`, 409);
    await ref.set({ kind: 'site', siteId: String(s.id), sgId, sgName: String(req.body?.sgName || '').slice(0, 120), by: req.user.uid, at: now() }, { merge: true });
    await gxLog('site-map', req.user.uid, { siteId: s.id, sgId });
    res.json({ ok: true });
  }));

  // 자료 ID 매핑
  app.get('/api/guardians/map', requireEditor, wrap(async (req, res) => {
    const s = await fdb().collection(COL.map).where('kind', '==', 'record').limit(500).get();
    res.json({ items: s.docs.map((d) => ({ id: d.id, ...d.data(), title: getRecord(d.data().siId)?.data?.title || '' })) });
  }));
  app.delete('/api/guardians/map/:id', requireAdmin, wrap(async (req, res) => {
    const ref = fdb().collection(COL.map).doc(String(req.params.id)); const d = await ref.get();
    if (!d.exists || d.data().kind !== 'record') return bad(res, '매핑을 찾을 수 없습니다.', 404);
    await ref.delete(); await gxLog('record-unmap', req.user.uid, { map: d.id });
    res.json({ ok: true });
  }));

  // 기록
  app.get('/api/guardians/log', requireAdmin, wrap(async (req, res) => {
    const s = await fdb().collection(COL.log).orderBy('at', 'desc').limit(200).get();
    res.json({ items: s.docs.map((d) => ({ id: d.id, ...d.data() })), todo: SG_TODO });
  }));

  // 파일 대체(연동이 꺼져 있어도 사용 가능): 승인된 자료 내보내기
  app.get('/api/guardians/export', requireAdmin, wrap(async (req, res) => {
    const s = await outCol().where('status', 'in', ['승인됨', '전송 실패']).limit(500).get();
    const items = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const envs = items.map(envelope);
    if (req.query.mark === '1') {
      for (const it of items) await outCol().doc(it.id).update({ status: '파일로 전달', fileAt: now(), fileBy: req.user.uid });
      await gxLog('export-mark', req.user.uid, { count: items.length });
    }
    const stamp = kstToday();
    if (req.query.format === 'xlsx') {
      const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
      const ws = wb.addWorksheet('전송자료');
      ws.columns = [{ header: '유형코드', key: 't', width: 22 }, { header: '유형', key: 'l', width: 22 }, { header: '관리번호', key: 'c', width: 18 }, { header: '제목', key: 'ti', width: 40 }, { header: '대상 사업장(가디언스 ID)', key: 'tg', width: 24 }, { header: '중복방지키', key: 'k', width: 40 }, { header: '승인일시', key: 'a', width: 20 }, { header: '내용(JSON)', key: 'p', width: 80 }];
      items.forEach((it, i) => ws.addRow({ t: it.type, l: it.label, c: it.recordCode, ti: it.title, tg: (it.targets || []).map((x) => x.sgId || `미매핑:${x.siteName}`).join(', '), k: it.idempotencyKey, a: it.approvedAt || '', p: JSON.stringify(envs[i].payload) }));
      ws.getRow(1).font = { bold: true };
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`가디언스_전송자료_${stamp}.xlsx`)}`);
      return res.end(Buffer.from(await wb.xlsx.writeBuffer()));
    }
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`가디언스_전송자료_${stamp}.json`)}`);
    res.json({ schema: GX_SCHEMA, exportedAt: now(), count: envs.length, items: envs });
  }));

  // 파일 가져오기(JSON 봉투 목록 또는 엑셀 양식) → 수신 검토함으로만 저장
  app.post('/api/guardians/import', requireAdmin, wrap(async (req, res) => {
    let list = req.body?.items;
    if (req.body?.xlsxBase64) list = await envelopesFromXlsx(Buffer.from(String(req.body.xlsxBase64), 'base64'));
    if (!Array.isArray(list)) return bad(res, 'items 배열(JSON) 또는 엑셀 파일이 필요합니다.');
    if (list.length > 500) return bad(res, '한 번에 500건까지 가져올 수 있습니다.');
    const results = [];
    for (const env of list) results.push(await ingest(env, { via: 'file', by: req.user.uid }));
    res.json({ results });
  }));
  app.get('/api/guardians/import-template', requireAdmin, wrap(async (req, res) => {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('수신자료');
    ws.columns = [{ header: '유형코드', key: 't', width: 24 }, { header: '외부ID', key: 'i', width: 20 }, { header: '버전', key: 'v', width: 20 }, { header: '중복방지키', key: 'k', width: 36 }, { header: '내용(JSON)', key: 'p', width: 80 }];
    ws.getRow(1).font = { bold: true };
    const help = wb.addWorksheet('유형 안내');
    help.columns = [{ header: '유형코드', key: 't', width: 26 }, { header: '설명', key: 'l', width: 30 }, { header: '허용 항목', key: 'f', width: 90 }];
    for (const [k, d] of Object.entries(GX_RECV)) help.addRow({ t: k, l: d.label, f: d.fields.join(', ') });
    help.addRow({}); help.addRow({ t: '주의', l: '개인정보(성명·연락처·생년월일·주소·서명·사진)는 넣지 마세요. 들어 있어도 가져올 때 제거됩니다.' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('가디언스_수신자료_양식.xlsx')}`);
    res.end(Buffer.from(await wb.xlsx.writeBuffer()));
  }));
}

async function envelopesFromXlsx(buf) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  const ws = wb.getWorksheet('수신자료') || wb.worksheets[0];
  const out = [];
  const txt = (c) => { const v = c?.value; return v && typeof v === 'object' ? String(v.text ?? v.result ?? '') : String(v ?? ''); };
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const type = txt(row.getCell(1)).trim(); if (!type) return;
    let payload = null; try { payload = JSON.parse(txt(row.getCell(5)) || '{}'); } catch { payload = null; }
    const extId = txt(row.getCell(2)).trim(); const ver = txt(row.getCell(3)).trim();
    out.push({ schema: GX_SCHEMA, direction: 'sg→si', type, idempotencyKey: txt(row.getCell(4)).trim() || `sgfile:${type}:${extId}:${ver}`, source: { system: 'safety-guardians', id: extId, version: ver }, payload: payload || {} });
  });
  return out;
}
