// SQLite 영구 저장소 (Node 내장 node:sqlite 사용, 별도 네이티브 모듈 불필요)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { ENTITIES, sanitize, validate } from '../shared/schema.js';

export const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, 'safety.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  code TEXT,
  data TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by INTEGER,
  updated_by INTEGER,
  deleted_at TEXT,
  deleted_by INTEGER
);
CREATE INDEX IF NOT EXISTS idx_records_type ON records(type);
CREATE TABLE IF NOT EXISTS links (
  a INTEGER NOT NULL,
  b INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (a, b)
);
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER NOT NULL,
  user_id INTEGER,
  at TEXT NOT NULL,
  action TEXT NOT NULL,
  changes TEXT
);
CREATE INDEX IF NOT EXISTS idx_history_record ON history(record_id);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  uploaded_by INTEGER,
  uploaded_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  dedup_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT,
  UNIQUE(user_id, dedup_key)
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ym TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  title TEXT,
  sections TEXT NOT NULL,
  snapshot TEXT,
  reported_ids TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  finalized_at TEXT,
  created_by INTEGER,
  finalized_by INTEGER
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saved_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  query TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS collect_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER,
  at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  message TEXT,
  new_count INTEGER DEFAULT 0,
  changed_count INTEGER DEFAULT 0
);
`);

export const now = () => new Date().toISOString();

// ───────── settings ─────────
export const DEFAULT_SETTINGS = {
  alertDays: [30, 14, 7, 1],
  unreviewedDays: 3,
  reportDay: 5,
  statsScope: 'auto', // auto | real | all | demo
  taxonomy: null, // null이면 DEFAULT_TAXONOMY 사용
  orgName: '',
  collectorEnabled: true,
};
export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try { s[r.key] = JSON.parse(r.value); } catch { /* ignore */ }
  }
  return s;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

// ───────── records (메모리 캐시 + DB) ─────────
// 단일 프로세스 서버이므로 전체 레코드를 메모리에 유지하고 쓰기는 즉시 DB에 반영한다.
const cache = new Map(); // id -> record (삭제 포함)

function rowToRecord(r) {
  return {
    id: r.id, type: r.type, code: r.code, data: JSON.parse(r.data), demo: !!r.is_demo,
    createdAt: r.created_at, updatedAt: r.updated_at, createdBy: r.created_by, updatedBy: r.updated_by,
    deletedAt: r.deleted_at, deletedBy: r.deleted_by,
  };
}
export function loadCache() {
  cache.clear();
  for (const r of db.prepare('SELECT * FROM records').all()) cache.set(r.id, rowToRecord(r));
}
loadCache();

export function getRecord(id) { return cache.get(Number(id)); }
export function allRecords({ includeDeleted = false, type } = {}) {
  const out = [];
  for (const r of cache.values()) {
    if (!includeDeleted && r.deletedAt) continue;
    if (type && r.type !== type) continue;
    out.push(r);
  }
  return out;
}

function nextCode(type, demo) {
  const ent = ENTITIES[type];
  const year = new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' });
  const prefix = `${demo ? 'DEMO-' : ''}${ent.prefix}-${year}-`;
  const row = db.prepare('SELECT code FROM records WHERE code LIKE ? ORDER BY id DESC LIMIT 200').all(prefix + '%');
  let max = 0;
  for (const r of row) { const n = parseInt(r.code.slice(prefix.length), 10); if (n > max) max = n; }
  return prefix + String(max + 1).padStart(4, '0');
}

export function createRecord(type, data, { userId = null, demo = false, at, extra } = {}) {
  const clean = { ...applyDefaults(type, sanitize(type, data)), ...(extra || {}) };
  const errs = validate(type, clean);
  if (errs.length) { const e = new Error(errs.join(' ')); e.status = 400; throw e; }
  const t = at || now();
  const code = nextCode(type, demo);
  const res = db.prepare(`INSERT INTO records(type, code, data, is_demo, created_at, updated_at, created_by, updated_by)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?)`).run(type, code, JSON.stringify(clean), demo ? 1 : 0, t, t, userId, userId);
  const id = Number(res.lastInsertRowid);
  const rec = rowToRecord(db.prepare('SELECT * FROM records WHERE id = ?').get(id));
  cache.set(id, rec);
  addHistory(id, userId, 'create', null);
  return rec;
}

function applyDefaults(type, data) {
  for (const f of ENTITIES[type].fields) {
    if (data[f.key] === undefined && f.default !== undefined) {
      data[f.key] = f.default === '@today' ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()) : f.default;
    }
  }
  return data;
}

export function updateRecord(id, patch, { userId = null, action = 'update', extra } = {}) {
  const rec = cache.get(Number(id));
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
  const t = now();
  db.prepare('UPDATE records SET data = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(JSON.stringify(next), t, userId, rec.id);
  const updated = { ...rec, data: next, updatedAt: t, updatedBy: userId };
  cache.set(rec.id, updated);
  addHistory(rec.id, userId, action, changes);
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
  const rec = cache.get(Number(id));
  if (!rec || rec.deletedAt) return null;
  const t = now();
  db.prepare('UPDATE records SET deleted_at = ?, deleted_by = ? WHERE id = ?').run(t, userId, rec.id);
  const upd = { ...rec, deletedAt: t, deletedBy: userId };
  cache.set(rec.id, upd);
  addHistory(rec.id, userId, 'delete', null);
  return upd;
}
export function restore(id, userId) {
  const rec = cache.get(Number(id));
  if (!rec || !rec.deletedAt) return null;
  db.prepare('UPDATE records SET deleted_at = NULL, deleted_by = NULL WHERE id = ?').run(rec.id);
  const upd = { ...rec, deletedAt: null, deletedBy: null };
  cache.set(rec.id, upd);
  addHistory(rec.id, userId, 'restore', null);
  return upd;
}
export function purge(id) {
  const rec = cache.get(Number(id));
  if (!rec) return;
  db.prepare('DELETE FROM records WHERE id = ?').run(rec.id);
  db.prepare('DELETE FROM links WHERE a = ? OR b = ?').run(rec.id, rec.id);
  db.prepare('DELETE FROM history WHERE record_id = ?').run(rec.id);
  for (const f of db.prepare('SELECT * FROM files WHERE record_id = ?').all(rec.id)) removeFile(f);
  cache.delete(rec.id);
}
export function removeFile(f) {
  try { fs.unlinkSync(path.join(UPLOAD_DIR, f.stored_name)); } catch { /* 이미 없음 */ }
  db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
}

export function addHistory(recordId, userId, action, changes) {
  db.prepare('INSERT INTO history(record_id, user_id, at, action, changes) VALUES(?, ?, ?, ?, ?)')
    .run(recordId, userId, now(), action, changes ? JSON.stringify(changes) : null);
}

// ───────── links (양방향 관계) ─────────
export function link(a, b) {
  a = Number(a); b = Number(b);
  if (!a || !b || a === b) return;
  const [x, y] = a < b ? [a, b] : [b, a];
  db.prepare('INSERT OR IGNORE INTO links(a, b, created_at) VALUES(?, ?, ?)').run(x, y, now());
}
export function unlink(a, b) {
  a = Number(a); b = Number(b);
  const [x, y] = a < b ? [a, b] : [b, a];
  db.prepare('DELETE FROM links WHERE a = ? AND b = ?').run(x, y);
}
export function allLinks() {
  return db.prepare('SELECT a, b FROM links').all().map((r) => [r.a, r.b]);
}

export function allFilesMeta() {
  return db.prepare('SELECT id, record_id, original_name, mime, size, uploaded_by, uploaded_at FROM files WHERE deleted_at IS NULL').all();
}

export function publicUser(u) {
  return u && { id: u.id, username: u.username, name: u.name, role: u.role, active: !!u.active, createdAt: u.created_at, lastLogin: u.last_login };
}
