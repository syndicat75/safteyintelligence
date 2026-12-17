// Safety Intelligence API 서버
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  db, now, getSettings, setSetting, allRecords, getRecord, createRecord, updateRecord, softDelete, restore, purge,
  link, unlink, allLinks, allFilesMeta, publicUser, UPLOAD_DIR, removeFile, loadCache, DEFAULT_SETTINGS, addHistory,
} from './db.js';
import {
  sessionMiddleware, requireAuth, requireEditor, requireAdmin, hashPassword, verifyPassword, checkPasswordPolicy,
  createSession, destroySession, userCount, loginLimited, recordFailure,
} from './auth.js';
import { ENTITIES, RECORD_TYPES, titleOf, DEFAULT_TAXONOMY } from '../shared/schema.js';
import { exportRecords, parseImport, templateFor } from './xlsx.js';
import { startJobs, setBroadcaster, scheduleNotify, collectSource, lastCollect, runNotifier } from './jobs.js';
import { aiStatus, runAi, AI_TASKS } from './ai.js';
import { safeFetch, extractMeta } from './netguard.js';
import { seedDemo, deleteDemo, seedBase } from './seed.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === '1');
app.use(express.json({ limit: '30mb' }));
app.use(sessionMiddleware);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
// CSRF 완화: 상태 변경 요청은 동일 출처에서 온 JSON/폼 요청만 허용
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    try {
      const o = new URL(origin);
      if (o.host !== req.headers.host && !(process.env.ALLOWED_ORIGINS || '').split(',').includes(origin)) return res.status(403).json({ error: '허용되지 않은 요청 출처입니다.' });
    } catch { return res.status(403).json({ error: '잘못된 요청 출처' }); }
  }
  next();
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, _file, cb) => cb(null, crypto.randomBytes(16).toString('hex')),
  }),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_MB || 50) * 1024 * 1024 },
});
const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });
const ALLOWED_EXT = /\.(pdf|pptx?|docx?|xlsx?|csv|hwpx?|png|jpe?g|gif|webp|bmp|txt|zip)$/i;

// ───────── 실시간 변경 알림 (SSE) ─────────
const clients = new Set();
function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const c of clients) c.write(msg);
}
setBroadcaster(broadcast);
const changed = (rec, extra = {}) => { broadcast('changed', { ids: rec ? [rec.id] : [], ...extra }); scheduleNotify(); };

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const getUsers = () => db.prepare('SELECT * FROM users ORDER BY id').all().map(publicUser);

// ───────── 인증 ─────────
app.get('/api/auth/state', (req, res) => res.json({ needsSetup: userCount() === 0, user: req.user || null }));

app.post('/api/auth/setup', (req, res) => {
  if (userCount() > 0) return res.status(400).json({ error: '이미 초기 설정이 완료되었습니다.' });
  const { username, name, password, withDemo } = req.body || {};
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username || '')) return res.status(400).json({ error: '아이디는 영문·숫자 3~30자로 입력하세요.' });
  const pe = checkPasswordPolicy(password); if (pe) return res.status(400).json({ error: pe });
  const r = db.prepare('INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, ?, ?, ?, ?)')
    .run(username, name || username, hashPassword(password), 'admin', now());
  seedBase(Number(r.lastInsertRowid));
  if (withDemo) seedDemo(Number(r.lastInsertRowid));
  createSession(res, Number(r.lastInsertRowid));
  scheduleNotify();
  res.json({ ok: true });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const key = `${req.ip}|${username}`;
  if (loginLimited(key)) return res.status(429).json({ error: '로그인 시도가 너무 많습니다. 10분 후 다시 시도하세요.' });
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || ''));
  if (!u || !u.active || !verifyPassword(String(password || ''), u.password_hash)) {
    recordFailure(key);
    return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' });
  }
  createSession(res, u.id);
  res.json({ user: publicUser(u) });
});
app.post('/api/auth/logout', (req, res) => { destroySession(req, res); res.json({ ok: true }); });
app.post('/api/auth/password', requireAuth, (req, res) => {
  const { current, next } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(String(current || ''), u.password_hash)) return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다.' });
  const pe = checkPasswordPolicy(next); if (pe) return res.status(400).json({ error: pe });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), u.id);
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => (req.path.startsWith('/auth/') ? next() : requireAuth(req, res, next)));

// ───────── 초기 데이터 로딩 ─────────
app.get('/api/bootstrap', (req, res) => {
  const s = getSettings();
  const sources = allRecords({ type: 'source' }).map((r) => ({ id: r.id, ...lastCollect(r.id) }));
  res.json({
    user: req.user,
    users: getUsers().map((u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active })),
    settings: { ...s, taxonomy: s.taxonomy || DEFAULT_TAXONOMY },
    records: allRecords(),
    links: allLinks(),
    files: allFilesMeta(),
    collect: sources,
    savedSearches: db.prepare('SELECT * FROM saved_searches WHERE user_id = ? ORDER BY id').all(req.user.id).map((r) => ({ ...r, query: JSON.parse(r.query) })),
    reports: reportList(),
    ai: aiStatus(),
    aiTasks: Object.fromEntries(Object.entries(AI_TASKS).map(([k, v]) => [k, v.label])),
    serverTime: now(),
  });
});

app.get('/api/events', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('event: hello\ndata: {}\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

app.get('/api/records/sync', (req, res) => {
  // 변경된 레코드만 다시 받기 (삭제 포함)
  const ids = String(req.query.ids || '').split(',').map(Number).filter(Boolean);
  const recs = ids.length ? ids.map(getRecord).filter(Boolean) : allRecords({ includeDeleted: true });
  res.json({ records: recs, links: allLinks(), files: allFilesMeta(), collect: allRecords({ type: 'source' }).map((r) => ({ id: r.id, ...lastCollect(r.id) })) });
});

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
  res.json({ duplicates: findDuplicates(type, data || {}, excludeId) });
});

// ───────── 레코드 CRUD ─────────
const DUP_TYPES = new Set(['info', 'incident', 'law_change', 'doc']);
app.post('/api/records', requireEditor, (req, res) => {
  const { type, data, links = [], force } = req.body || {};
  if (!RECORD_TYPES.includes(type)) return res.status(400).json({ error: '알 수 없는 데이터 유형입니다.' });
  if (DUP_TYPES.has(type) && !force) {
    const dups = findDuplicates(type, data || {});
    if (dups.length) return res.status(409).json({ error: '중복 가능성이 있는 자료가 있습니다.', duplicates: dups });
  }
  const rec = createRecord(type, data || {}, { userId: req.user.id });
  for (const id of links) if (getRecord(id)) link(rec.id, id);
  changed(rec);
  res.json({ record: rec });
});

app.post('/api/records/bulk-create', requireEditor, (req, res) => {
  const { type, rows = [], skipDuplicates = true } = req.body || {};
  if (!RECORD_TYPES.includes(type)) return res.status(400).json({ error: '알 수 없는 데이터 유형입니다.' });
  const created = []; const skipped = []; const errors = [];
  db.exec('BEGIN');
  try {
    rows.forEach((row, i) => {
      if (skipDuplicates && DUP_TYPES.has(type) && findDuplicates(type, row).length) { skipped.push(i + 1); return; }
      try { created.push(createRecord(type, row, { userId: req.user.id }).id); } catch (e) { errors.push(`${i + 1}행: ${e.message}`); }
    });
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); loadCache(); throw e; }
  broadcast('changed', { ids: created }); scheduleNotify();
  res.json({ created: created.length, skipped, errors });
});

app.patch('/api/records/:id', requireEditor, (req, res) => {
  const rec = updateRecord(req.params.id, req.body?.data || {}, { userId: req.user.id });
  changed(rec);
  res.json({ record: rec });
});

app.post('/api/records/bulk-update', requireEditor, (req, res) => {
  const { ids = [], patch = {}, mode = 'set' } = req.body || {};
  let n = 0;
  db.exec('BEGIN');
  try {
    for (const id of ids) {
      const rec = getRecord(id);
      if (!rec || rec.deletedAt) continue;
      let p = patch;
      if (mode === 'add') { // 다중값 필드에 값 추가
        p = {};
        for (const [k, v] of Object.entries(patch)) p[k] = [...new Set([...(rec.data[k] || []), ...(Array.isArray(v) ? v : [v])])];
      }
      updateRecord(id, p, { userId: req.user.id, action: 'bulk-update' }); n++;
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); loadCache(); throw e; }
  broadcast('changed', { ids }); scheduleNotify();
  res.json({ updated: n });
});

app.post('/api/records/:id/duplicate', requireEditor, (req, res) => {
  const src = getRecord(req.params.id);
  if (!src || src.deletedAt) return res.status(404).json({ error: '원본을 찾을 수 없습니다.' });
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
  const rec = createRecord(src.type, data, { userId: req.user.id });
  link(rec.id, src.id);
  changed(rec);
  res.json({ record: rec });
});

app.delete('/api/records/:id', requireEditor, (req, res) => {
  const rec = softDelete(req.params.id, req.user.id);
  if (!rec) return res.status(404).json({ error: '대상을 찾을 수 없습니다.' });
  changed(rec);
  res.json({ ok: true });
});
app.post('/api/records/bulk-delete', requireEditor, (req, res) => {
  const ids = (req.body?.ids || []).map(Number);
  for (const id of ids) softDelete(id, req.user.id);
  broadcast('changed', { ids }); scheduleNotify();
  res.json({ deleted: ids.length });
});

app.get('/api/records/:id/history', (req, res) => {
  const rows = db.prepare(`SELECT h.*, u.name AS user_name FROM history h LEFT JOIN users u ON u.id = h.user_id WHERE record_id = ? ORDER BY h.id DESC`).all(Number(req.params.id));
  res.json({ history: rows.map((r) => ({ ...r, changes: r.changes ? JSON.parse(r.changes) : null })) });
});

// ───────── 관계 연결 ─────────
app.post('/api/links', requireEditor, (req, res) => {
  const { a, b } = req.body || {};
  if (!getRecord(a) || !getRecord(b)) return res.status(404).json({ error: '연결 대상을 찾을 수 없습니다.' });
  link(a, b);
  addHistory(Number(a), req.user.id, 'link', [{ field: '_link', from: '', to: `${getRecord(b).code} ${titleOf(getRecord(b))}` }]);
  addHistory(Number(b), req.user.id, 'link', [{ field: '_link', from: '', to: `${getRecord(a).code} ${titleOf(getRecord(a))}` }]);
  broadcast('changed', { ids: [Number(a), Number(b)] });
  res.json({ ok: true });
});
app.delete('/api/links', requireEditor, (req, res) => {
  const { a, b } = req.body || {};
  unlink(a, b);
  broadcast('changed', { ids: [Number(a), Number(b)] });
  res.json({ ok: true });
});

// ───────── 휴지통 ─────────
app.get('/api/trash', (req, res) => {
  res.json({ records: allRecords({ includeDeleted: true }).filter((r) => r.deletedAt).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)) });
});
app.post('/api/trash/:id/restore', requireEditor, (req, res) => {
  const rec = restore(req.params.id, req.user.id);
  if (!rec) return res.status(404).json({ error: '복구할 자료가 없습니다.' });
  changed(rec);
  res.json({ record: rec });
});
app.delete('/api/trash/:id', requireAdmin, (req, res) => {
  const rec = getRecord(req.params.id);
  if (!rec?.deletedAt) return res.status(400).json({ error: '휴지통에 있는 자료만 영구 삭제할 수 있습니다.' });
  purge(rec.id);
  broadcast('changed', { ids: [rec.id] });
  res.json({ ok: true });
});
app.delete('/api/trash', requireAdmin, (req, res) => {
  const ids = allRecords({ includeDeleted: true }).filter((r) => r.deletedAt).map((r) => r.id);
  for (const id of ids) purge(id);
  broadcast('changed', { ids });
  res.json({ purged: ids.length });
});

// ───────── 첨부파일 ─────────
app.post('/api/files', requireEditor, upload.array('files', 20), (req, res) => {
  const recordId = req.body.recordId ? Number(req.body.recordId) : null;
  if (recordId && !getRecord(recordId)) return res.status(404).json({ error: '대상 자료가 없습니다.' });
  const saved = [];
  for (const f of req.files || []) {
    // multer는 파일명을 latin1로 해석하므로 UTF-8로 복원
    const name = Buffer.from(f.originalname, 'latin1').toString('utf8');
    if (!ALLOWED_EXT.test(name)) { fs.unlinkSync(f.path); continue; }
    const r = db.prepare('INSERT INTO files(record_id, original_name, stored_name, mime, size, uploaded_by, uploaded_at) VALUES(?, ?, ?, ?, ?, ?, ?)')
      .run(recordId, name, f.filename, f.mimetype, f.size, req.user.id, now());
    saved.push(Number(r.lastInsertRowid));
    if (recordId) addHistory(recordId, req.user.id, 'file', [{ field: '_file', from: '', to: name }]);
  }
  const rejected = (req.files || []).length - saved.length;
  broadcast('changed', { ids: recordId ? [recordId] : [] });
  res.json({ ids: saved, rejected, files: allFilesMeta() });
});
const PREVIEW_MIME = /^(application\/pdf|image\/(png|jpeg|gif|webp|bmp)|text\/plain)$/;
app.get('/api/files/:id', (req, res) => {
  const f = db.prepare('SELECT * FROM files WHERE id = ? AND deleted_at IS NULL').get(Number(req.params.id));
  if (!f) return res.status(404).json({ error: '파일이 없습니다.' });
  const p = path.join(UPLOAD_DIR, f.stored_name);
  if (!fs.existsSync(p)) return res.status(404).json({ error: '저장된 파일을 찾을 수 없습니다.' });
  const inline = req.query.inline === '1' && PREVIEW_MIME.test(f.mime || '');
  res.setHeader('Content-Type', inline ? f.mime : (f.mime || 'application/octet-stream'));
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.original_name)}`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  fs.createReadStream(p).pipe(res);
});
app.delete('/api/files/:id', requireEditor, (req, res) => {
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(req.params.id));
  if (!f) return res.status(404).json({ error: '파일이 없습니다.' });
  removeFile(f);
  if (f.record_id) addHistory(f.record_id, req.user.id, 'file-delete', [{ field: '_file', from: f.original_name, to: '' }]);
  broadcast('changed', { ids: f.record_id ? [f.record_id] : [] });
  res.json({ ok: true });
});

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
  const { rows, unknown } = await parseImport(type, req.file.buffer, name);
  res.json({ rows: rows.map((r) => ({ data: r, duplicates: DUP_TYPES.has(type) ? findDuplicates(type, r) : [] })), unknown });
}));

// ───────── URL 정보 가져오기 ─────────
app.post('/api/fetch-url', requireEditor, wrap(async (req, res) => {
  try {
    const r = await safeFetch(String(req.body?.url || ''), { timeoutMs: 10000, maxBytes: 3 * 1024 * 1024 });
    if (!r.ok) return res.json({ ok: false, error: `원문 서버 응답 오류 (HTTP ${r.status})` });
    res.json({ ok: true, ...extractMeta(r.text), finalUrl: r.url });
  } catch (e) {
    res.json({ ok: false, error: e.name === 'AbortError' ? '응답 시간이 초과되었습니다.' : e.message });
  }
}));

// ───────── 수집 임시보관함 → 정식 등록 ─────────
app.post('/api/inbox/:id/accept', requireEditor, (req, res) => {
  const inb = getRecord(req.params.id);
  if (!inb || inb.type !== 'inbox') return res.status(404).json({ error: '수집 자료가 없습니다.' });
  const src = inb.data.sourceId ? getRecord(inb.data.sourceId) : null;
  const data = {
    title: inb.data.title, url: inb.data.url, postedAt: inb.data.publishedAt, content: inb.data.summary,
    sourceOrg: src?.data.name || '', reviewStatus: '검토 예정', priority: inb.data.important ? '중요' : '일반', ...(req.body?.data || {}),
  };
  const rec = createRecord('info', data, { userId: req.user.id });
  if (src) link(rec.id, src.id);
  updateRecord(inb.id, { status: '정식 등록' }, { userId: req.user.id, extra: { infoId: rec.id } });
  changed(rec, { ids: [rec.id, inb.id] });
  res.json({ record: rec });
});

// ───────── 수집처: 수동 실행 / 로그 ─────────
app.post('/api/sources/:id/collect', requireEditor, wrap(async (req, res) => {
  try { res.json({ ok: true, ...(await collectSource(Number(req.params.id))) }); } catch (e) { res.json({ ok: false, error: e.message }); }
}));
app.get('/api/collect/logs', (req, res) => {
  const sid = req.query.sourceId ? Number(req.query.sourceId) : null;
  const rows = sid ? db.prepare('SELECT * FROM collect_logs WHERE source_id = ? ORDER BY id DESC LIMIT 100').all(sid) : db.prepare('SELECT * FROM collect_logs ORDER BY id DESC LIMIT 200').all();
  res.json({ logs: rows });
});

// ───────── 알림 ─────────
app.get('/api/notifications', (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 300').all(req.user.id);
  res.json({ notifications: rows, unread: rows.filter((r) => !r.read_at).length });
});
app.post('/api/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL').run(now(), Number(req.params.id), req.user.id);
  res.json({ ok: true });
});
app.post('/api/notifications/:id/unread', (req, res) => {
  db.prepare('UPDATE notifications SET read_at = NULL WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});
app.post('/api/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now(), req.user.id);
  res.json({ ok: true });
});
app.post('/api/notifications/refresh', (req, res) => { res.json({ created: runNotifier() }); });

// ───────── 저장된 검색 ─────────
app.post('/api/saved-searches', (req, res) => {
  const { name, query } = req.body || {};
  if (!name) return res.status(400).json({ error: '이름을 입력하세요.' });
  const r = db.prepare('INSERT INTO saved_searches(user_id, name, query, created_at) VALUES(?, ?, ?, ?)').run(req.user.id, String(name).slice(0, 60), JSON.stringify(query || {}), now());
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete('/api/saved-searches/:id', (req, res) => {
  db.prepare('DELETE FROM saved_searches WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

// ───────── 환경설정 ─────────
app.put('/api/settings', requireAdmin, (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) if (k in DEFAULT_SETTINGS) setSetting(k, v);
  broadcast('settings', {}); scheduleNotify();
  res.json({ settings: getSettings() });
});

// ───────── 사용자 관리 ─────────
app.get('/api/users', requireAdmin, (req, res) => res.json({ users: getUsers() }));
app.post('/api/users', requireAdmin, (req, res) => {
  const { username, name, password, role = 'user' } = req.body || {};
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username || '')) return res.status(400).json({ error: '아이디는 영문·숫자 3~30자로 입력하세요.' });
  if (!['admin', 'user', 'viewer'].includes(role)) return res.status(400).json({ error: '권한 값 오류' });
  const pe = checkPasswordPolicy(password); if (pe) return res.status(400).json({ error: pe });
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) return res.status(400).json({ error: '이미 사용 중인 아이디입니다.' });
  db.prepare('INSERT INTO users(username, name, password_hash, role, created_at) VALUES(?, ?, ?, ?, ?)').run(username, name || username, hashPassword(password), role, now());
  broadcast('settings', {});
  res.json({ users: getUsers() });
});
app.patch('/api/users/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: '사용자가 없습니다.' });
  const { name, role, active, password } = req.body || {};
  if (id === req.user.id && (role && role !== 'admin' || active === false)) return res.status(400).json({ error: '본인의 관리자 권한·활성 상태는 변경할 수 없습니다.' });
  if (name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name), id);
  if (role && ['admin', 'user', 'viewer'].includes(role)) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  if (active !== undefined) { db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, id); if (!active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); }
  if (password) { const pe = checkPasswordPolicy(password); if (pe) return res.status(400).json({ error: pe }); db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id); }
  broadcast('settings', {});
  res.json({ users: getUsers() });
});

// ───────── 예시 데이터 / 백업 / 복원 ─────────
app.delete('/api/admin/demo', requireAdmin, (req, res) => {
  const n = deleteDemo();
  broadcast('changed', { all: true });
  res.json({ deleted: n });
});
app.post('/api/admin/demo', requireAdmin, (req, res) => {
  const n = seedDemo(req.user.id);
  broadcast('changed', { all: true }); scheduleNotify();
  res.json({ created: n });
});

const BACKUP_TABLES = ['users', 'records', 'links', 'history', 'files', 'notifications', 'reports', 'settings', 'saved_searches', 'collect_logs'];
app.get('/api/admin/backup', requireAdmin, (req, res) => {
  const out = { app: 'safety-intelligence', version: 1, exportedAt: now(), tables: {} };
  for (const t of BACKUP_TABLES) out.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  if (req.query.files === '1') {
    out.fileContents = {};
    for (const f of out.tables.files) {
      const p = path.join(UPLOAD_DIR, f.stored_name);
      if (fs.existsSync(p)) out.fileContents[f.stored_name] = fs.readFileSync(p).toString('base64');
    }
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="safety-intelligence-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(out));
});
app.post('/api/admin/restore', requireAdmin, memUpload.single('file'), (req, res) => {
  let data;
  try { data = JSON.parse(req.file.buffer.toString('utf8')); } catch { return res.status(400).json({ error: '백업 파일을 읽을 수 없습니다.' }); }
  if (data.app !== 'safety-intelligence' || !data.tables?.users?.length) return res.status(400).json({ error: '올바른 백업 파일이 아닙니다.' });
  db.exec('BEGIN');
  try {
    for (const t of BACKUP_TABLES) {
      db.exec(`DELETE FROM ${t}`);
      for (const row of data.tables[t] || []) {
        const cols = Object.keys(row);
        db.prepare(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c]));
      }
    }
    db.exec('DELETE FROM sessions');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); return res.status(400).json({ error: '복원 실패: ' + e.message }); }
  for (const [name, b64] of Object.entries(data.fileContents || {})) {
    if (/^[a-f0-9]{32}$/.test(name)) fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(b64, 'base64'));
  }
  loadCache();
  broadcast('changed', { all: true });
  res.json({ ok: true, message: '복원이 완료되었습니다. 다시 로그인하세요.' });
});

// ───────── 월간 보고서 ─────────
function reportList() {
  return db.prepare('SELECT r.id, r.ym, r.status, r.title, r.created_at, r.updated_at, r.finalized_at, r.reported_ids, u.name AS finalized_by_name FROM reports r LEFT JOIN users u ON u.id = r.finalized_by ORDER BY r.ym DESC, r.id DESC').all()
    .map((r) => ({ ...r, reported_ids: r.reported_ids ? JSON.parse(r.reported_ids) : {} }));
}
app.get('/api/reports', (req, res) => res.json({ reports: reportList() }));
app.get('/api/reports/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: '보고서가 없습니다.' });
  res.json({ report: { ...r, sections: JSON.parse(r.sections), snapshot: r.snapshot ? JSON.parse(r.snapshot) : null, reported_ids: r.reported_ids ? JSON.parse(r.reported_ids) : {} } });
});
app.post('/api/reports', requireEditor, (req, res) => {
  const { ym, title, sections, reportedIds } = req.body || {};
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return res.status(400).json({ error: '보고 연월 형식 오류' });
  const t = now();
  const r = db.prepare('INSERT INTO reports(ym, status, title, sections, reported_ids, created_at, updated_at, created_by) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
    .run(ym, 'draft', title || `${ym} 월간 안전보건 업무 보고서`, JSON.stringify(sections || []), JSON.stringify(reportedIds || {}), t, t, req.user.id);
  broadcast('reports', {});
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/reports/:id', requireEditor, (req, res) => {
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: '보고서가 없습니다.' });
  if (r.status === 'final') return res.status(400).json({ error: '확정된 보고서는 수정할 수 없습니다. 새 버전을 작성하세요.' });
  const { title, sections, reportedIds } = req.body || {};
  db.prepare('UPDATE reports SET title = ?, sections = ?, reported_ids = ?, updated_at = ? WHERE id = ?')
    .run(title || r.title, JSON.stringify(sections || JSON.parse(r.sections)), JSON.stringify(reportedIds || JSON.parse(r.reported_ids || '{}')), now(), r.id);
  broadcast('reports', {});
  res.json({ ok: true });
});
app.post('/api/reports/:id/finalize', requireEditor, (req, res) => {
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: '보고서가 없습니다.' });
  if (r.status === 'final') return res.status(400).json({ error: '이미 확정된 보고서입니다.' });
  // 확정 시점의 보고 내용 전체를 스냅샷으로 고정
  const snapshot = { sections: JSON.parse(r.sections), title: r.title, ym: r.ym, finalizedAt: now(), finalizedBy: req.user.name };
  db.prepare(`UPDATE reports SET status = 'final', snapshot = ?, finalized_at = ?, finalized_by = ?, updated_at = ? WHERE id = ?`)
    .run(JSON.stringify(snapshot), now(), req.user.id, now(), r.id);
  broadcast('reports', {}); scheduleNotify();
  res.json({ ok: true });
});
app.delete('/api/reports/:id', requireEditor, (req, res) => {
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: '보고서가 없습니다.' });
  if (r.status === 'final' && req.user.role !== 'admin') return res.status(403).json({ error: '확정 보고서는 관리자만 삭제할 수 있습니다.' });
  db.prepare('DELETE FROM reports WHERE id = ?').run(r.id);
  broadcast('reports', {});
  res.json({ ok: true });
});
app.get('/api/reports/:id/xlsx', wrap(async (req, res) => {
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: '보고서가 없습니다.' });
  const sections = r.status === 'final' ? JSON.parse(r.snapshot).sections : JSON.parse(r.sections);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('월간보고서');
  ws.columns = [{ width: 8 }, { width: 40 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([`상태: ${r.status === 'final' ? '확정' : '작성 중'}  ${r.finalized_at ? '확정일시: ' + new Date(r.finalized_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : ''}`]);
  for (const s of sections) {
    ws.addRow([]);
    const h = ws.addRow([s.no, s.title]); h.font = { bold: true, color: { argb: 'FF1E3A5F' } };
    if (s.text) for (const line of String(s.text).split('\n')) ws.addRow(['', line]);
    for (const t of s.tables || []) {
      const hr = ws.addRow(['', ...t.columns]); hr.font = { bold: true }; hr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF6' } };
      for (const row of t.rows) ws.addRow(['', ...row]);
    }
  }
  ws.eachRow((row) => { row.alignment = { vertical: 'top', wrapText: true }; });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(r.title + '.xlsx')}`);
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}));

// ───────── AI ─────────
app.post('/api/ai/run', requireEditor, wrap(async (req, res) => {
  const { task, recordId, question, extraText } = req.body || {};
  const out = await runAi({ task, recordId, question, extraText });
  const rec = createRecord('ai', { title: out.title, task: out.task, targetId: recordId || null, output: out.output, status: '검토 대기', model: out.model, basis: out.basis }, { userId: req.user.id });
  if (recordId && getRecord(recordId)) link(rec.id, recordId);
  changed(rec);
  res.json({ record: rec, truncated: out.truncated });
}));

// ───────── 정적 파일 (빌드된 클라이언트) ─────────
const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use('/api', (_req, res) => res.status(404).json({ error: '요청한 기능을 찾을 수 없습니다.' }));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status === 413 ? '파일 크기가 허용 범위를 초과했습니다.' : status >= 500 && !err.expose ? `서버 오류가 발생했습니다: ${err.message}` : err.message });
});

const PORT = Number(process.env.PORT || 3000);
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Safety Intelligence 서버 실행: http://localhost:${PORT}`);
    console.log(`AI 연동: ${aiStatus().enabled ? '사용 (' + aiStatus().model + ')' : '미연동 (ANTHROPIC_API_KEY 미설정)'}`);
    startJobs();
  });
}
export default app;
