// 서버·화면 공용 규칙 기반 연관성 비교(외부 AI 호출 없음, 추가 Firestore 읽기 없음).
// 기준정보(공정·설비·위험요인)의 이름 + 동의어 + 관리자가 입력한 매칭 키워드를 자료 본문에서 찾는다.
// 결과는 "관련 후보"일 뿐이며 적용 여부를 확정하지 않는다.
import { MASTER_ALIASES } from './schema.js';

export const norm = (s) => String(s || '').toLowerCase().replace(/[\s·・‧\-_/()[\]{}.,'"“”‘’]/g, '');

// 기준정보 1건의 검색어 목록
export function termsOf(rec) {
  const name = rec?.data?.name || '';
  const list = [name, ...(MASTER_ALIASES[name] || []), ...(rec?.data?.keywords || [])];
  const out = [...new Set(list.map(norm).filter((t) => t.length >= 2))];
  return out;
}

// 자료(레코드)에서 비교에 쓸 본문 — 개인정보성 필드는 비교에도 쓰지 않는다
const TEXT_KEYS = ['title', 'name', 'content', 'summary', 'overview', 'process', 'work', 'equipmentText', 'industryText', 'directCause', 'mgmtCause', 'prevention', 'keyChanges', 'target', 'after', 'obligations', 'articles', 'body', 'keywords', 'subcategories', 'equipment', 'accidentType'];
export function textOf(rec) {
  const d = rec?.data || {};
  return TEXT_KEYS.map((k) => (Array.isArray(d[k]) ? d[k].join(' ') : typeof d[k] === 'string' ? d[k] : '')).join(' ');
}

// text 안에서 masters(레코드 배열) 중 언급된 항목 → [{ id, name, type, hits }]
export function findMasters(text, masters) {
  const t = norm(text);
  if (!t) return [];
  const out = [];
  for (const m of masters) {
    if (m.data?.active === false) continue;
    const hits = termsOf(m).filter((x) => t.includes(x));
    if (hits.length) out.push({ id: m.id, name: m.data.name, type: m.type, hits });
  }
  return out;
}

// 사업장의 특정 설비 보유 상태: 등록된 보유설비만 '보유', 미보유 확인 목록만 '미보유(확인됨)', 그 외는 '보유 여부 확인 필요'
export function holdState(site, name) {
  if ((site?.data?.equipment || []).includes(name)) return '보유';
  if ((site?.data?.absentEquipment || []).includes(name)) return '미보유(확인됨)';
  return '보유 여부 확인 필요';
}
export function processState(site, name) {
  if ((site?.data?.processes || []).includes(name)) return '수행';
  return '수행 여부 확인 필요';
}

// 기준정보 버전: 영향 분석 재사용 판단에 쓰는 값(사업장·공정·설비·위험요인 구성이 바뀌면 달라짐)
export function baseSignature(sites, masters) {
  const parts = [
    ...sites.map((s) => `${s.id}|${s.data.industry}|${s.data.opStatus}|${(s.data.processes || []).slice().sort().join(',')}|${(s.data.equipment || []).slice().sort().join(',')}|${(s.data.absentEquipment || []).slice().sort().join(',')}|${s.data.workers ?? ''}`),
    ...masters.filter((m) => m.data.active !== false).map((m) => `${m.type}:${m.data.name}:${(m.data.keywords || []).join(',')}`),
  ].sort();
  return hash(parts.join('\n'));
}
export function hash(s) {
  let h1 = 0x811c9dc5; let h2 = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (h2 * 31 + c) | 0; }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

// 사업장 그룹: 업종 + (관련 설비 중 보유한 것) + (관련 공정 중 수행하는 것)이 같은 사업장끼리 묶어 AI 분석을 재사용
export function groupSites(sites, equipNames = [], procNames = []) {
  const groups = new Map();
  for (const s of sites) {
    const eq = equipNames.map((n) => `${n}=${holdState(s, n)}`).join(';');
    const pr = procNames.map((n) => `${n}=${processState(s, n)}`).join(';');
    const key = `${s.data.industry || '업종 미등록'}|${eq}|${pr}`;
    if (!groups.has(key)) groups.set(key, { key, industry: s.data.industry || '업종 미등록', sites: [] });
    groups.get(key).sites.push(s);
  }
  return [...groups.values()];
}
