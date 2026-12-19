// 외부 AI 전송 전 개인정보 가림(등록된 사람 이름·연락처·계정, 허용 전 사업장명·주소)
import { ENTITIES } from '../shared/schema.js';
import { allRecords, cachedUsers } from './store.js';

export const shareSensitive = () => !!allRecords({ type: 'company' })[0]?.data?.aiShareSensitive;

// 시스템에 등록된 사람 이름·연락처·계정(사용자, 담당부서, 사업장 조직 필드 등 private 필드)과
// (허용 전) 사업장명·주소를 본문에서 가린다 — 형식 기반 maskPII가 못 찾는 이름까지 가리기 위함
export function maskKnown(text, { sensitive = shareSensitive() } = {}) {
  const words = new Set();
  for (const u of cachedUsers()) { if (u.name) words.add(u.name); if (u.email) words.add(u.email); }
  for (const [type, ent] of Object.entries(ENTITIES)) {
    const keys = ent.fields.filter((f) => f.private).map((f) => f.key);
    if (!keys.length) continue;
    for (const r of allRecords({ type })) for (const k of keys) String(r.data[k] || '').split(/[,;\n/·]/).forEach((x) => words.add(x.trim()));
  }
  if (!sensitive) for (const s of allRecords({ type: 'site' })) { words.add(s.data.name); words.add(s.data.address); }
  let out = String(text || '');
  for (const w of [...words].filter((x) => x && x.length >= 2).sort((a, b) => b.length - a.length)) out = out.split(w).join('[가림]');
  return out;
}

