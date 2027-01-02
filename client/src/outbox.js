// 11단계 1차 — 사진 보내기 대기열(이 기기 브라우저 IndexedDB).
// 통신이 끊긴 현장에서 '등록'한 사진을 가림·축소·메타정보 제거가 끝난 JPEG(서버로 보낼 그대로)로 이 기기에 보관했다가,
// 연결되면 순서대로 자동으로 올린다. 보관 항목은 로그인한 계정(uid)별로 나뉘며 다른 계정은 보지도 보내지도 않는다.
// - 같은 사진을 두 번 보내도 서버가 같은 사진(해시)으로 거절(409, duplicate)하므로 '이미 등록됨'으로 보고 지운다(응답만 끊긴 경우 대비).
// - 통신 오류·서버 오류(5xx)·혼잡(429)·로그인 만료(401)는 다시 시도, 권한·한도·삭제된 점검 등은 '확인 필요'로 남겨 담당자가 지우거나 다시 보낸다.
// - 30일이 지난 항목은 목록을 읽을 때 지운다(25일부터 화면에 안내).
const DB = 'si-outbox'; const ST = 'items';
export const OUTBOX_TTL = 30 * 86400000; export const OUTBOX_WARN = 25 * 86400000;
export const OUTBOX_EVENT = 'si-outbox';
const open = () => new Promise((ok, no) => {
  if (typeof indexedDB === 'undefined') return no(new Error('이 브라우저는 사진 대기열을 지원하지 않습니다.'));
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { const s = r.result.createObjectStore(ST, { keyPath: 'key' }); s.createIndex('uid', 'uid'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(ST, mode); const out = fn(t.objectStore(ST)); t.oncomplete = () => { db.close(); ok(out?.result ?? out); }; t.onerror = () => { db.close(); no(t.error); }; t.onabort = () => { db.close(); no(t.error || new Error('저장하지 못했습니다.')); }; }); };
const emit = (detail) => { try { window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail })); } catch { /* 시험 환경 */ } };

// 항목: { kind: 'inspect'|'improve', target, label, fields: {name,note,masks,...}, work: Blob, thumb: Blob }
export async function outboxAdd(uid, items) {
  if (!uid) throw new Error('로그인 정보가 없어 대기열에 넣을 수 없습니다.');
  const at = Date.now();
  const rows = items.map((it, i) => ({ key: `${at}-${i}-${Math.random().toString(36).slice(2, 8)}`, uid: String(uid), kind: it.kind, target: String(it.target), label: String(it.label || '').slice(0, 120), fields: it.fields || {}, work: it.work, thumb: it.thumb || null, bytes: (it.work?.size || 0) + (it.thumb?.size || 0), at: at + i, state: 'wait', tries: 0, lastError: '', lastTry: 0 }));
  await tx('readwrite', (s) => { for (const r of rows) s.put(r); });
  try { navigator.storage?.persist?.(); } catch { /* 지원 안 함 */ }
  emit({ type: 'add', n: rows.length });
  return rows.map((r) => r.key);
}
export async function outboxList(uid) {
  if (!uid) return [];
  const rows = await tx('readonly', (s) => s.index('uid').getAll(String(uid))).catch(() => []);
  const old = rows.filter((r) => Date.now() - r.at > OUTBOX_TTL);
  if (old.length) await outboxRemove(old.map((r) => r.key), 'expire');
  return rows.filter((r) => Date.now() - r.at <= OUTBOX_TTL).sort((a, b) => a.at - b.at);
}
export async function outboxRemove(keys, why = 'remove') {
  if (!keys.length) return;
  await tx('readwrite', (s) => { for (const k of keys) s.delete(k); }).catch(() => {});
  emit({ type: why, keys });
}
const patch = async (key, p) => tx('readwrite', (s) => { const g = s.get(key); g.onsuccess = () => { if (g.result) s.put({ ...g.result, ...p }); }; }).catch(() => {});
export async function outboxRetry(keys) { for (const k of keys) await patch(k, { state: 'wait', lastError: '' }); emit({ type: 'retry', keys }); }
// 다른 계정 항목 수(로그아웃·계정 전환 안내용, 내용은 읽지 않음)
export async function outboxCountAll() { return tx('readonly', (s) => s.count()).catch(() => 0); }
export async function outboxClearUser(uid) { const rows = await outboxList(uid); await outboxRemove(rows.map((r) => r.key), 'clear'); return rows.length; }

const URLS = { inspect: (t) => `/api/inspect/${encodeURIComponent(t)}/photos`, improve: (t) => `/api/improve/${encodeURIComponent(t)}/after` };
// 다시 시도할 오류인지: 통신 끊김(0)·시간 초과·혼잡·서버 오류·로그인 만료
export const retryable = (status) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;

// 순서대로 보낸다. send(url, FormData) → Promise(응답) / 실패 시 {status, message, body}를 가진 오류.
// 같은 기기의 다른 탭과 겹치지 않도록 navigator.locks를 쓰고(없으면 이 탭 안에서만 잠금), 이미 보내는 중이면 건너뛴다.
let running = false;
export async function outboxFlush(uid, send, { onProgress } = {}) {
  if (!uid) return { skipped: true };
  const run = async () => {
    const res = { sent: 0, dup: 0, failed: 0, held: 0, stopped: false, targets: [] };
    const rows = (await outboxList(uid)).filter((r) => r.state === 'wait');
    for (const r of rows) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { res.stopped = true; break; }
      onProgress?.({ key: r.key, ...res, total: rows.length });
      const fd = new FormData(); fd.append('work', r.work, 'work.jpg'); if (r.thumb) fd.append('thumb', r.thumb, 'thumb.jpg');
      for (const [k, v] of Object.entries(r.fields || {})) if (v !== undefined && v !== null && v !== '') fd.append(k, typeof v === 'string' ? v : JSON.stringify(v));
      try {
        await send(URLS[r.kind](r.target), fd);
        await outboxRemove([r.key], 'sent'); res.sent++; if (!res.targets.includes(`${r.kind}:${r.target}`)) res.targets.push(`${r.kind}:${r.target}`);
      } catch (e) {
        const st = Number(e?.status) || 0;
        if (st === 409 && e?.body?.duplicate) { await outboxRemove([r.key], 'dup'); res.dup++; if (!res.targets.includes(`${r.kind}:${r.target}`)) res.targets.push(`${r.kind}:${r.target}`); continue; }
        if (retryable(st)) { await patch(r.key, { tries: (r.tries || 0) + 1, lastTry: Date.now(), lastError: e?.message || '통신 오류' }); res.held++; res.stopped = true; break; }
        await patch(r.key, { state: 'error', tries: (r.tries || 0) + 1, lastTry: Date.now(), lastError: e?.message || `오류(HTTP ${st})`, status: st }); res.failed++;
      }
    }
    emit({ type: 'flush', ...res });
    return res;
  };
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('si-outbox-flush', { ifAvailable: true }, async (lock) => (lock ? run() : { skipped: true }));
  }
  if (running) return { skipped: true };
  running = true; try { return await run(); } finally { running = false; }
}
