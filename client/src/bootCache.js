// 9단계 2차 — 재접속 속도: 공개 수집자료(자동 정보 수집함)만 이 기기 브라우저(IndexedDB)에 보관한다.
// - 보관 대상: 수집함(inbox) 자료. 공개 게시판·기관 누리집에서 모은 자료라 회사 내부 자료·개인정보가 아니다.
//   담당자가 쓴 검토 메모(memo·trackNote)는 빼고 보관한다(메모가 있는 자료는 서버가 늘 새로 보낸다).
// - 업무·사업장·점검·사진·회원 등 나머지 자료는 보관하지 않는다(매번 서버에서 받는다).
// - 한 기기에 한 사용자분만 둔다. 로그아웃하면 지우고, 다른 사용자가 로그인하면 버린다. 14일이 지나면 쓰지 않는다.
// - 관리자가 설정(bootCache)을 끄면 지운다. 보관에 실패해도 화면은 서버 자료로 정상 동작한다.
const DB = 'si-boot-cache'; const ST = 'kv'; const KEY = 'inbox'; const TTL = 14 * 86400000;
const CHUNK = 2000; // 나눠 저장(한 번에 수만 건을 저장하면 화면이 잠깐 멈춘다)
export const CACHE_TYPES = ['inbox'];
const NOTE_KEYS = ['memo', 'trackNote'];

const open = () => new Promise((ok, no) => {
  if (typeof indexedDB === 'undefined') return no(new Error('no idb'));
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(ST, mode); const req = fn(t.objectStore(ST));
    t.oncomplete = () => { db.close(); ok(req?.result); }; t.onerror = () => { db.close(); no(t.error); }; t.onabort = () => { db.close(); no(t.error); };
  });
};
const timeout = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(() => ok(null), ms))]);

// 보관본 읽기: 같은 사용자·14일 이내만. 늦으면(2초) 쓰지 않고 서버 전체 자료로 간다.
export async function readBootCache(uid) {
  try {
    const read = async () => {
      const v = await tx('readonly', (s) => s.get(KEY));
      if (!v || v.v !== 2 || v.uid !== uid || Date.now() - v.savedAt > TTL) return null;
      const parts = await Promise.all(Array.from({ length: v.chunks }, (_, i) => tx('readonly', (s) => s.get(`${KEY}:${i}`))));
      if (parts.some((p) => !p || p.savedAt !== v.savedAt || !Array.isArray(p.records))) return null;
      return { ...v, records: parts.flatMap((p) => p.records) };
    };
    return await timeout(read(), 2000);
  } catch { return null; }
}

export const stripNotes = (r) => {
  if (!NOTE_KEYS.some((k) => r.data && r.data[k])) return r;
  const data = { ...r.data }; for (const k of NOTE_KEYS) delete data[k];
  return { ...r, data };
};

export async function writeBootCache(uid, stamp, recMap) {
  if (!uid || !stamp) return false;
  const records = [];
  for (const r of recMap.values()) if (CACHE_TYPES.includes(r.type)) records.push(stripNotes(r));
  const savedAt = Date.now(); const chunks = Math.ceil(records.length / CHUNK);
  try {
    await tx('readwrite', (s) => s.delete(KEY)); // 다 쓰기 전에는 읽지 않게 먼저 표지를 지운다
    for (let i = 0; i < chunks; i++) {
      await tx('readwrite', (s) => s.put({ savedAt, records: records.slice(i * CHUNK, (i + 1) * CHUNK) }, `${KEY}:${i}`));
      await new Promise((ok) => setTimeout(ok, 0)); // 사이사이 화면 처리
    }
    await tx('readwrite', (s) => s.put({ v: 2, uid, epoch: stamp.epoch, rev: stamp.rev, savedAt, chunks, n: records.length }, KEY));
    return true;
  } catch { return false; }
}

export async function clearBootCache() {
  try { await tx('readwrite', (s) => s.clear()); } catch { /* 없으면 그만 */ }
}

// 보관본 + 서버 응답(보관 유형은 바뀐 것·삭제된 것만) 합치기
export function mergeBoot(cache, records) {
  const m = new Map();
  for (const r of cache.records) m.set(r.id, r);
  for (const r of records) { if (r.deletedAt) m.delete(r.id); else m.set(r.id, r); }
  return m;
}
