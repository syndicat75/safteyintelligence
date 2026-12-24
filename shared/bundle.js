// 5.5-M 업무별 자료함 공통 규칙(서버·화면). 기록된 값만 사용한다.
export const ZIP_MAX = 4_000_000; // 한 번에 묶는 원본 크기 상한(서버 응답 크기 제한)
export const BUNDLE_SECTIONS = [
  ['incident', '사고사례·재해정보', ['incident']], ['info', '안전보건 정보', ['info', 'inbox']], ['law', '법령·기술지침', ['law', 'law_change', 'obligation']],
  ['ra', '위험성평가·점검', ['ra', 'checklist', 'cert', 'certdoc', 'mock']], ['edu', '교육·홍보', ['content', 'ppt', 'creative']],
  ['report', '업무보고·문서', ['execreport', 'report', 'docreview', 'regdoc', 'docimpact', 'docdraft']], ['task', '업무·개선조치', ['task']],
  ['etc', '기타', []],
];
export const sectionOf = (type) => (BUNDLE_SECTIONS.find(([, , ts]) => ts.includes(type)) || BUNDLE_SECTIONS.at(-1))[0];
// 초안·확정 구분: 업무·원자료가 아닌 작성 문서의 상태 글에 그 낱말이 있을 때만 표시
const DOC_TYPES = new Set(['ra', 'checklist', 'certdoc', 'content', 'ppt', 'creative', 'execreport', 'report', 'docreview', 'regdoc', 'docdraft']);
export function stageOf(type, status) {
  if (!DOC_TYPES.has(type)) return '';
  const s = String(status || '');
  if (/확정|승인(?! ?대기)/.test(s)) return '확정본';
  if (/초안|검토 전|작성 중/.test(s)) return '초안';
  return '';
}
// 같은 자료의 파일 버전: 확장자와 '_v2'·'_수정본_v1'·'(2)' 꼬리표를 뺀 이름이 같으면 한 묶음(올린 순서가 버전)
export const fileBase = (name) => String(name || '').replace(/\.[^.]+$/, '').replace(/(\s*\(\d+\)|(_수정본)?_v\d+|_수정본)+$/i, '').trim().toLowerCase();
export function withVersions(files) {
  const groups = new Map();
  for (const f of files) { const k = `${f.record_id}|${fileBase(f.original_name)}`; (groups.get(k) || groups.set(k, []).get(k)).push(f); }
  const info = new Map();
  for (const g of groups.values()) g.slice().sort((a, b) => String(a.uploaded_at).localeCompare(String(b.uploaded_at)) || a.id - b.id).forEach((f, i) => info.set(f.id, { version: i + 1, versions: g.length, latest: i === g.length - 1 }));
  return files.map((f) => ({ ...f, ...info.get(f.id) }));
}
// ZIP을 상한 안의 묶음으로 나눔. 상한보다 큰 파일은 따로 받는다.
export function zipBatches(files, max = ZIP_MAX) {
  const big = files.filter((f) => f.size > max); const batches = [];
  let cur = []; let n = 0;
  for (const f of files.filter((x) => !(x.size > max))) { if (cur.length && n + f.size > max) { batches.push(cur); cur = []; n = 0; } cur.push(f); n += f.size; }
  if (cur.length) batches.push(cur);
  return { batches, big };
}
