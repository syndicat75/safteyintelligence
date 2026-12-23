// 5-H 위험성평가 작업표: 평가 방법별 계산·등급(사내 기준이 있을 때만)·규칙 기반 검토.
// 점수·등급·개선 후 위험성은 담당자가 입력한 값으로만 계산하고, 근로자 참여·서명·조치 완료는 사람이 기록한다.
export const RA_METHODS = ['빈도·강도법', '3단계 판단법', '체크리스트법', '사용자 정의'];
export const RA_COLS = [
  ['id', 'text'], ['process', 'text'], ['hazard', 'text'], ['cause', 'text'], ['current', 'text'],
  ['freq', 'number'], ['sev', 'number'], ['grade3', 'text'], ['check', 'text'], ['risk', 'number'],
  ['measures', 'text'], ['owner', 'text'], ['dueAt', 'date'], ['freqAfter', 'number'], ['sevAfter', 'number'], ['grade3After', 'text'], ['riskAfter', 'number'], ['doneAt', 'date'],
];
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
  const issues = []; const add = (kind, row, msg) => issues.push({ kind, row, msg });
  if (!rows.length) add('누락', null, '평가 행이 없습니다.');
  if (!String(sheet.participants || '').trim()) add('참여 기록', null, '근로자 참여 기록이 없습니다. 실제 참여한 근로자·일시·방법을 담당자가 기록하세요(시스템이 작성하지 않음).');
  if ((sheet.method === '빈도·강도법' || sheet.method === '사용자 정의' || !sheet.method) && !parseBands(sheet.bands).length) add('기준', null, '사내 위험성 등급 기준(점수 구간)이 없어 등급을 표시하지 않습니다.');
  rows.forEach((row, i) => {
    const n = i + 1; const c = calcRow(row, sheet);
    for (const e of c.errors) add('계산 오류', n, e);
    if (!String(row.hazard || '').trim()) add('누락', n, '유해·위험요인이 비어 있습니다.');
    if (!String(row.process || '').trim()) add('누락', n, '공정·작업이 비어 있습니다.');
    if (row.risk != null && c.risk != null && Number(row.risk) !== c.risk) add('계산 오류', n, `저장된 위험성 ${row.risk}이 빈도×강도 ${c.risk}와 다릅니다.`);
    if (row.riskAfter != null && c.riskAfter != null && Number(row.riskAfter) !== c.riskAfter) add('계산 오류', n, `저장된 개선 후 위험성 ${row.riskAfter}이 계산값 ${c.riskAfter}와 다릅니다.`);
    const high = isHigh(c, row, sheet);
    const meas = String(row.measures || '').trim();
    if (high && !meas) add('누락', n, '위험성이 낮지 않은데 감소대책이 없습니다.');
    if (meas && VAGUE.test(meas)) add('형식적 문구', n, `'${meas}'는 형식적 문구입니다. 무엇을·어디에·어떻게 할지 적으세요.`);
    else if (meas && meas.length < 8) add('대책 구체성', n, '감소대책이 너무 짧습니다(설비·방법·대상 구체화).');
    if (meas && (!row.owner || !row.dueAt)) add('누락', n, '감소대책의 담당자 또는 완료 예정일이 없습니다.');
    const b = rank(c, row, sheet, false); const a = rank(c, row, sheet, true);
    if (a != null && !meas) add('전후 논리', n, '감소대책 없이 개선 후 위험성이 입력되었습니다.');
    if (a != null && b != null && a > b) add('전후 논리', n, '개선 후 위험성이 개선 전보다 높습니다.');
    if (row.doneAt && !meas) add('전후 논리', n, '감소대책 없이 조치 완료일이 입력되었습니다.');
  });
  const by = {}; for (const x of issues) by[x.kind] = (by[x.kind] || 0) + 1;
  return { issues, by, total: issues.length };
}

// 저장 전 계산값 반영(사용자가 입력한 빈도·강도로만), 행 수 제한
export function normalizeRows(rows, sheet) {
  return (Array.isArray(rows) ? rows : []).slice(0, 300).map((r) => { const c = calcRow(r, sheet); return { ...r, risk: c.risk, riskAfter: c.riskAfter }; });
}
