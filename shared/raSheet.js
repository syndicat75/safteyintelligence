// 5-H 위험성평가 작업표: 평가 방법별 계산·등급(사내 기준이 있을 때만)·규칙 기반 검토.
// 점수·등급·개선 후 위험성은 담당자가 입력한 값으로만 계산하고, 근로자 참여·서명·조치 완료는 사람이 기록한다.
// 5.5-H 평가 유형 10종·상세 항목(작업명·세부 단계·장소·설비·기인물·재해형태·판단근거·조치 후 확인·근로자 의견 확인)·
//   AI 행 초안 정리·사내 기본 기준. 품질검토 12종은 shared/raReview.js(이 파일은 schema.js가 불러 순환 참조를 피함).
export const RA_METHODS = ['빈도·강도법', '3단계 판단법', '체크리스트법', '사용자 정의'];
export const RA_KINDS = ['정기 위험성평가', '수시 위험성평가', '비정형작업', '유지보수작업', '설비 변경작업', '외주공사', '도급 및 협력업체 작업', '사고 발생 후 재검토', '폭염 및 한랭작업', '화학물질 취급작업'];
export const RA_COLS = [
  ['id', 'text'], ['process', 'text'], ['hazard', 'text'], ['cause', 'text'], ['current', 'text'],
  ['freq', 'number'], ['sev', 'number'], ['grade3', 'text'], ['check', 'text'], ['risk', 'number'],
  ['measures', 'text'], ['owner', 'text'], ['dueAt', 'date'], ['freqAfter', 'number'], ['sevAfter', 'number'], ['grade3After', 'text'], ['riskAfter', 'number'], ['doneAt', 'date'],
  // 5.5-H 상세 항목: 'opt'는 빈 값이면 저장하지 않고(기존 평가표 크기 유지), 'flag'는 참일 때만 저장
  ['work', 'opt'], ['step', 'opt'], ['place', 'opt'], ['equip', 'opt'], ['agent', 'opt'], ['accType', 'opt'],
  ['basis', 'opt'], ['verify', 'opt'], ['workerAsk', 'opt'], ['aiDraft', 'flag'],
];
// 열 이름(화면·내려받기 공용). cause는 기존 '원인' 열을 '사고 발생 과정(원인)'으로 함께 쓴다.
export const RA_COL_LABELS = {
  process: '공정', work: '작업명', step: '세부작업 단계', place: '작업장소', equip: '사용설비', agent: '기인물',
  hazard: '유해위험요인', cause: '사고 발생 과정(원인)', accType: '예상 재해형태', current: '현재 안전조치',
  freq: '빈도', sev: '강도', risk: '위험성', grade3: '판단', check: '점검 결과', basis: '위험성 판단근거',
  measures: '추가 감소대책', owner: '조치 담당자', dueAt: '조치 예정일', freqAfter: '개선 후 빈도', sevAfter: '개선 후 강도',
  riskAfter: '개선 후 위험성', grade3After: '개선 후 판단', verify: '조치 후 확인사항', workerAsk: '근로자 의견 확인사항', doneAt: '조치 완료일',
};
export const RA_DETAIL_KEYS = ['work', 'step', 'place', 'equip', 'agent', 'accType', 'basis', 'verify', 'workerAsk'];
export const GRADE3 = ['상', '중', '하'];
export const CHECK = ['적합', '부적합', '해당 없음'];

// 사내 등급 기준 문자열 "1-4:낮음, 5-9:보통, 10-20:높음" → [{min,max,label}] (비어 있으면 등급 표시 안 함)
export function parseBands(s) {
  const out = [];
  for (const part of String(s || '').split(/[,\n]/)) {
    const m = part.trim().match(/^(\d+)\s*[-~]\s*(\d+)\s*:\s*(.+)$/); if (!m) continue;
    const a = Number(m[1]); const b = Number(m[2]); if (a > b) continue; out.push({ min: a, max: b, label: m[3].trim().slice(0, 20) });
  }
  return out.sort((x, y) => x.min - y.min);
}
const bandOf = (bands, v) => (v == null ? '' : (bands.find((b) => v >= b.min && v <= b.max) || {}).label || '');
const inRange = (v, max) => v == null || (Number.isInteger(v) && v >= 1 && v <= max);

// sheet: { method, freqMax, sevMax, bands }
export function calcRow(row, sheet) {
  const m = sheet.method || RA_METHODS[0]; const errors = [];
  if (m === '빈도·강도법' || m === '사용자 정의') {
    const F = Number(sheet.freqMax) || 0; const S = Number(sheet.sevMax) || 0;
    if (!F || !S) return { risk: null, riskAfter: null, level: '', levelAfter: '', errors: ['빈도·강도 최대값(척도)을 먼저 정하세요.'] };
    for (const [k, max, l] of [['freq', F, '빈도'], ['sev', S, '강도'], ['freqAfter', F, '개선 후 빈도'], ['sevAfter', S, '개선 후 강도']]) if (!inRange(row[k], max)) errors.push(`${l}는 1~${max} 정수`);
    const risk = row.freq != null && row.sev != null && !errors.length ? row.freq * row.sev : null;
    const riskAfter = row.freqAfter != null && row.sevAfter != null && !errors.length ? row.freqAfter * row.sevAfter : null;
    const bands = parseBands(sheet.bands);
    return { risk, riskAfter, level: bands.length ? bandOf(bands, risk) : '', levelAfter: bands.length ? bandOf(bands, riskAfter) : '', errors };
  }
  if (m === '3단계 판단법') {
    for (const [k, l] of [['grade3', '판단'], ['grade3After', '개선 후 판단']]) if (row[k] && !GRADE3.includes(row[k])) errors.push(`${l}은 상·중·하 중 하나`);
    return { risk: null, riskAfter: null, level: row.grade3 || '', levelAfter: row.grade3After || '', errors };
  }
  if (row.check && !CHECK.includes(row.check)) errors.push('점검 결과는 적합·부적합·해당 없음 중 하나');
  return { risk: null, riskAfter: null, level: row.check || '', levelAfter: '', errors };
}

const VAGUE = /^(안전\s*교육\s*(실시|강화)?|주의\s*(철저|요망)?|안전\s*수칙\s*준수|관리\s*감독\s*(강화|철저)?|철저(히)?\s*관리|유의|교육\s*강화|안전\s*의식\s*(고취|제고))[.\s]*$/;
// 5.5-H 지시서의 일반 문구 5종(안전교육 실시·보호구 착용·안전수칙 준수·작업 전 점검·관리감독 철저)과 비슷한 표현.
// 쉼표·가운뎃점·'및'으로 나눈 항목이 모두 이런 문구뿐이면 형식적 문구로 본다(보호구 종류·대상처럼 구체적이면 아님).
const GENERIC_ITEM = /^(안전\s*)?(교육|안전\s*교육|특별\s*교육|정기\s*교육)\s*(실시|강화|철저)?$|^(개인\s*)?보호구\s*(착용|지급|착용\s*(철저|지도|확인))?$|^안전\s*수칙\s*(준수|교육|철저)?$|^작업\s*전\s*(안전\s*)?점검\s*(실시|철저|강화)?$|^관리\s*감독(자)?\s*(강화|철저|지도)?$|^주의\s*(철저|요망)?$|^철저(히)?\s*관리$|^유의$|^안전\s*의식\s*(고취|제고)$|^정리\s*정돈$/;
export const measureItems = (s) => String(s || '').split(/[,·\n;/]|\s및\s|\s그리고\s/).map((x) => x.replace(/[.\s]+$/g, '').trim()).filter(Boolean);
export const isGenericMeasure = (s) => { const t = String(s || '').trim(); if (!t) return false; if (VAGUE.test(t)) return true; const it = measureItems(t); return it.length > 0 && it.every((x) => GENERIC_ITEM.test(x)); };
const isHigh = (calc, row, sheet) => {
  const m = sheet.method || RA_METHODS[0];
  if (m === '3단계 판단법') return row.grade3 === '상' || row.grade3 === '중';
  if (m === '체크리스트법') return row.check === '부적합';
  const bands = parseBands(sheet.bands); if (!bands.length || calc.risk == null) return false;
  return bands.findIndex((b) => calc.risk >= b.min && calc.risk <= b.max) >= 1; // 가장 낮은 구간 위
};
const rank = (calc, row, sheet, after) => {
  const m = sheet.method || RA_METHODS[0];
  if (m === '3단계 판단법') { const g = after ? row.grade3After : row.grade3; return g ? 3 - GRADE3.indexOf(g) : null; }
  return after ? calc.riskAfter : calc.risk;
};

// 검토: 누락·형식적 문구·대책 구체성·계산 오류·전후 논리·참여 기록. 결과는 '검토 의견'이며 자동 수정하지 않음
export function reviewSheet(sheet, rows = []) {
  // check: 5.5-H 품질검토 번호(1 작업단계·2 위험요인 누락·6 점수 계산·7 대책 구체성·8 전후 판단근거·9 근로자 참여)
  const issues = []; const add = (kind, row, msg, check) => issues.push({ kind, row, msg, check });
  if (!rows.length) add('누락', null, '평가 행이 없습니다.', 1);
  if (!String(sheet.participants || '').trim()) add('참여 기록', null, '근로자 참여 기록이 없습니다. 실제 참여한 근로자·일시·방법을 담당자가 기록하세요(시스템이 작성하지 않음).', 9);
  if ((sheet.method === '빈도·강도법' || sheet.method === '사용자 정의' || !sheet.method) && !parseBands(sheet.bands).length) add('기준', null, '사내 위험성 등급 기준(점수 구간)이 없어 등급을 표시하지 않습니다.', 6);
  rows.forEach((row, i) => {
    const n = i + 1; const c = calcRow(row, sheet);
    for (const e of c.errors) add('계산 오류', n, e, 6);
    if (!String(row.hazard || '').trim()) add('누락', n, '유해·위험요인이 비어 있습니다.', 2);
    if (!String(row.process || '').trim() && !String(row.work || '').trim()) add('누락', n, '공정·작업이 비어 있습니다.', 1);
    if (row.risk != null && c.risk != null && Number(row.risk) !== c.risk) add('계산 오류', n, `저장된 위험성 ${row.risk}이 빈도×강도 ${c.risk}와 다릅니다.`, 6);
    if (row.riskAfter != null && c.riskAfter != null && Number(row.riskAfter) !== c.riskAfter) add('계산 오류', n, `저장된 개선 후 위험성 ${row.riskAfter}이 계산값 ${c.riskAfter}와 다릅니다.`, 6);
    const high = isHigh(c, row, sheet);
    const meas = String(row.measures || '').trim();
    if (high && !meas) add('누락', n, '위험성이 낮지 않은데 감소대책이 없습니다.', 7);
    if (meas && isGenericMeasure(meas)) add('형식적 문구', n, `'${meas}'는 형식적 문구입니다. 무엇을·어디에·어떻게 할지 적으세요.`, 7);
    else if (meas && meas.length < 8) add('대책 구체성', n, '감소대책이 너무 짧습니다(설비·방법·대상 구체화).', 7);
    if (meas && (!row.owner || !row.dueAt)) add('누락', n, '감소대책의 담당자 또는 완료 예정일이 없습니다.', 7);
    const b = rank(c, row, sheet, false); const a = rank(c, row, sheet, true);
    if (a != null && !meas) add('전후 논리', n, '감소대책 없이 개선 후 위험성이 입력되었습니다.', 8);
    if (a != null && b != null && a > b) add('전후 논리', n, '개선 후 위험성이 개선 전보다 높습니다.', 8);
    if (row.doneAt && !meas) add('전후 논리', n, '감소대책 없이 조치 완료일이 입력되었습니다.', 8);
  });
  const by = {}; for (const x of issues) by[x.kind] = (by[x.kind] || 0) + 1;
  return { issues, by, total: issues.length };
}

// 저장 전 계산값 반영(사용자가 입력한 빈도·강도로만), 행 수 제한
export function normalizeRows(rows, sheet) {
  return (Array.isArray(rows) ? rows : []).slice(0, 300).map((r) => { const c = calcRow(r, sheet); return { ...r, risk: c.risk, riskAfter: c.riskAfter }; });
}

// 5.5-H 사내 기본 기준(관리자 설정 raDefaults): 새 평가표가 처음 열릴 때 방법·척도·등급 기준을 채운다(저장은 담당자가 함).
export function cleanRaDefaults(src) {
  if (!src || typeof src !== 'object') return null;
  const scale = (v) => { const x = Math.floor(Number(v)); return Number.isFinite(x) && x >= 2 && x <= 10 ? x : null; };
  const method = RA_METHODS.includes(src.method) ? src.method : RA_METHODS[0];
  const bands = parseBands(src.bands).map((b) => `${b.min}-${b.max}:${b.label}`).join(', ');
  const o = { method, freqMax: scale(src.freqMax), sevMax: scale(src.sevMax), bands, note: String(src.note || '').trim().slice(0, 300) };
  return o.freqMax || o.sevMax || o.bands || o.note || o.method !== RA_METHODS[0] ? o : null;
}

// 5.5-H AI 행 초안 정리: 정해진 글 항목만 받고(길이 제한), 점수·담당자·날짜·참여·완료 여부는 받지 않는다.
// 모든 행은 'AI 초안'(aiDraft) 표시 — 담당자가 확인해야 표시가 사라진다.
export const AI_ROW_KEYS = ['process', 'work', 'step', 'place', 'equip', 'agent', 'hazard', 'cause', 'accType', 'current', 'basis', 'measures', 'verify', 'workerAsk'];
export function cleanAiRows(list, max = 15) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object') continue;
    const o = {};
    for (const k of AI_ROW_KEYS) { const v = String(x[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300); if (v) o[k] = v; }
    if (!o.hazard || !(o.process || o.work || o.step)) continue; // 위험요인과 작업이 없는 행은 버림
    out.push({ id: Math.random().toString(36).slice(2, 10), ...o, aiDraft: true });
    if (out.length >= max) break;
  }
  return out;
}

// 5.5-H 관련 법령·기술지침으로 볼 연결 자료(검토 11번): 법령·법령 변경·자료실의 법령/지침/안내서·공개 정보의 법령/지침 유형
const REF_DOC = ['법령 및 고시 원문', '안전보건 기술지침', '위험성평가 안내서'];
const REF_INFO = ['법령 제·개정', '고시·지침·행정해석', '안전보건 기술지침'];
export const isRaRefRecord = (r) => !!r && !r.deletedAt && (['law', 'law_change'].includes(r.type) || (r.type === 'doc' && REF_DOC.includes(r.data?.category)) || (r.type === 'info' && (r.data?.infoTypes || []).some((t) => REF_INFO.includes(t))));
// 검토 맥락: 연결된 법령·지침 수, 연결된 사고사례 수, 첨부파일 수(증빙 확인용)
export const raContext = (linked = [], files = 0) => ({ refs: linked.filter(isRaRefRecord).length, incidents: linked.filter((r) => r && !r.deletedAt && r.type === 'incident').length, files: Number(files) || 0 });
