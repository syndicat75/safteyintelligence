// 7단계 7차 — 사진 임시저장(이 기기 브라우저 IndexedDB). 서버로 보내지 않는다.
// 저장 내용: 긴 변 1600px로 줄인 사진(가림 전), 이름·설명·가림 영역. 7일이 지나면 불러올 때 지운다.
// 공용 PC에서는 임시저장을 쓰지 않도록 화면에 안내한다. 등록이 끝나거나 목록에서 빼면 바로 지운다.
const DB = 'si-inspect-drafts'; const ST = 'items'; const TTL = 7 * 86400000;
const open = () => new Promise((ok, no) => {
  if (typeof indexedDB === 'undefined') return no(new Error('이 브라우저는 임시저장을 지원하지 않습니다.'));
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { const s = r.result.createObjectStore(ST, { keyPath: 'key' }); s.createIndex('insId', 'insId'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(ST, mode); const out = fn(t.objectStore(ST)); t.oncomplete = () => { db.close(); ok(out?.result ?? out); }; t.onerror = () => { db.close(); no(t.error); }; }); };

export async function saveDrafts(insId, items) {
  await tx('readwrite', (s) => { for (const it of items) s.put({ ...it, insId: String(insId), at: Date.now() }); });
}
export async function listDrafts(insId) {
  const rows = await tx('readonly', (s) => s.index('insId').getAll(String(insId)));
  const old = rows.filter((r) => Date.now() - r.at > TTL);
  if (old.length) await deleteDrafts(old.map((r) => r.key));
  return rows.filter((r) => Date.now() - r.at <= TTL);
}
export async function deleteDrafts(keys) {
  if (!keys.length) return;
  await tx('readwrite', (s) => { for (const k of keys) s.delete(k); }).catch(() => {});
}
