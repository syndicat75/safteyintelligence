// 4.5-I 조문 단위 신설·삭제·수정 구분. 공식 원문(개정 전·후 본문)이 둘 다 있을 때만 계산한다.
// 원문이 없으면 비교하지 않는다(개정 전후 내용을 만들어 내지 않음).
const HEAD = /(?:^|\n)\s*(제\s*\d+\s*조(?:\s*의\s*\d+)?)/g;
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const keyOf = (h) => h.replace(/\s+/g, '');
export function splitArticles(text) {
  const t = String(text || ''); const out = new Map(); const marks = [];
  for (const m of t.matchAll(HEAD)) marks.push({ key: keyOf(m[1]), at: m.index + m[0].indexOf(m[1]) });
  for (let i = 0; i < marks.length; i++) {
    const body = t.slice(marks[i].at, i + 1 < marks.length ? marks[i + 1].at : t.length);
    if (!out.has(marks[i].key)) out.set(marks[i].key, body.trim());
  }
  return out;
}
// 결과: { ok, reason, rows:[{article, kind:'신설'|'삭제'|'수정'|'유지', before, after}], counts }
export function articleDiff(before, after) {
  if (!norm(before) || !norm(after)) return { ok: false, reason: '공식 개정 전·후 원문이 모두 확보되지 않아 조문 비교를 하지 않습니다.', rows: [], counts: {} };
  const a = splitArticles(before); const b = splitArticles(after);
  if (!a.size || !b.size) return { ok: false, reason: "본문에서 '제N조' 조문 구분을 찾지 못했습니다. 전체 문장 비교만 표시합니다.", rows: [], counts: {} };
  const keys = [...new Set([...a.keys(), ...b.keys()])];
  const num = (k) => k.match(/\d+/g).map(Number);
  keys.sort((x, y) => { const p = num(x); const q = num(y); return p[0] - q[0] || (p[1] || 0) - (q[1] || 0); });
  const rows = keys.map((k) => {
    const x = a.get(k); const y = b.get(k);
    const deleted = y !== undefined && /^제\s*\d+\s*조(?:\s*의\s*\d+)?\s*(?:\([^)]*\))?\s*삭제/.test(norm(y));
    const kind = x === undefined ? '신설' : y === undefined || deleted ? '삭제' : norm(x) === norm(y) ? '유지' : '수정';
    return { article: k, kind, before: x || '', after: y || '' };
  });
  const counts = rows.reduce((c, r) => ((c[r.kind] = (c[r.kind] || 0) + 1), c), {});
  return { ok: true, reason: '', rows, counts };
}
