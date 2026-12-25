// 5.5-H 위험성평가 작업표 서버 기능
// - AI 행 초안(POST /api/ra/:id/ai-rows): 담당자가 이 창에 입력한 작업 정보만 보낸다(기존 평가표·사내 자료는 보내지 않음).
//   개인정보 가림·입력 상한·일일 한도·결과 재사용은 aiJson. 결과는 저장하지 않고 'AI 초안' 행으로 돌려준다.
//   빈도·강도·점수·담당자·날짜·근로자 참여·조치 완료는 AI 값을 받지 않는다(담당자가 사내 기준으로 정함).
// - 편집 가능한 Excel(GET /api/ra/:id/export?format=xlsx): 위험성은 빈도×강도 수식, 등급은 사내 기준 수식이라 고치면 다시 계산된다.
// - PPTX(format=pptx, ratio=16:9|4:3): 표지·평가표(행 높이를 Noto Sans KR 글자 폭으로 계산해 장을 나눔)·품질검토 12종·평가 기록.
// - 볼 수 있는 계정만(사업장 계정은 자기 사업장 평가표만). 내려받기는 기록을 읽기만 한다.
import ExcelJS from 'exceljs';
import { createRequire } from 'node:module';
import { getRecord, allFilesMeta } from './store.js';
import { canSee } from './access.js';
import { aiJson, AI_RULES } from './ai3.js';
import { wrap as wrapText, artNums } from './ppt.js';
import { numberProblem, numbersIn } from '../shared/evidence.js';
import { unknownLaws } from '../shared/citeCheck.js';
import { linkedIdsOf } from './followup.js';
import { sealTags } from '../shared/fence.js';
import { calcRow, parseBands, cleanAiRows, raContext, isGenericMeasure, RA_COL_LABELS, RA_KINDS, RA_METHODS, AI_ROW_KEYS } from '../shared/raSheet.js';
import { reviewRa } from '../shared/raReview.js';
import { PPT_RATIOS, PPT_FONT } from '../shared/ppt.js';

const requireCjs = createRequire(import.meta.url);
let PG = null; const Pptx = () => (PG ||= requireCjs('pptxgenjs'));
const err = (status, msg) => Object.assign(new Error(msg), { status, expose: true });
const NAVY = '1E3A5F'; const NONE = '(기록 없음 — 담당자 작성)';
const fsMethod = (m) => m === '빈도·강도법' || m === '사용자 정의';

function raOf(req) {
  const rec = getRecord(req.params.id);
  if (!rec || rec.deletedAt || rec.type !== 'ra' || !canSee(req.user, rec)) throw err(404, '위험성평가 자료를 찾을 수 없습니다.');
  return rec;
}
export const sheetOf = (rec) => { const d = rec.data || {}; return { ...d, method: RA_METHODS.includes(d.raMethod) ? d.raMethod : RA_METHODS[0], title: d.title || '' }; };
// 검토 맥락: 그 계정이 볼 수 있는 연결 자료만 센다(볼 수 없는 자료가 있다는 사실도 드러내지 않음)
export function raCtxFor(rec, user) {
  const linked = [...linkedIdsOf(rec.id)].map(getRecord).filter((r) => r && !r.deletedAt && (!user || canSee(user, r)));
  return raContext(linked, allFilesMeta().filter((f) => f.record_id === rec.id).length);
}
const scaleText = (s) => (fsMethod(s.method) ? `빈도 1~${s.freqMax || '?'} × 강도 1~${s.sevMax || '?'}` : s.method === '3단계 판단법' ? '상·중·하' : '적합·부적합·해당 없음');
const metaLines = (rec, s) => [
  `관리번호 ${rec.code}${s.site ? ` · 사업장 ${getRecord(s.site)?.data?.name || ''}` : ''}`,
  `평가 작업 유형 ${s.raKind || '미지정'} · 평가일 ${s.evalDate || '미입력'}`,
  `평가 방법 ${s.method} · 척도 ${scaleText(s)} · 사내 등급 기준 ${parseBands(s.bands).length ? s.bands : '없음(등급 미표시)'}`,
];
const NOTICE = '점수·등급은 담당자가 입력한 빈도·강도와 사내 기준으로만 계산합니다. AI 초안 행은 담당자 확인 전 자료이며, 근로자 참여·공유·증빙은 담당자가 기록한 내용만 표시합니다.';

// ───────── Excel ─────────
function xlsxColumns(s) {
  const bands = parseBands(s.bands); const C = (key, width = 18, label) => ({ key, width, label: label || RA_COL_LABELS[key] || key });
  const cols = [C('no', 6, '번호'), C('process', 12), C('work', 16), C('step', 16), C('place', 12), C('equip', 14), C('agent', 12), C('hazard', 22), C('cause', 26), C('accType', 12), C('current', 24)];
  if (fsMethod(s.method)) { cols.push(C('freq', 7), C('sev', 7), C('risk', 8)); if (bands.length) cols.push(C('level', 10, '등급')); }
  else if (s.method === '3단계 판단법') cols.push(C('grade3', 8));
  else cols.push(C('check', 11));
  cols.push(C('basis', 24), C('measures', 30), C('owner', 12), C('dueAt', 12));
  if (fsMethod(s.method)) { cols.push(C('freqAfter', 8), C('sevAfter', 8), C('riskAfter', 9)); if (bands.length) cols.push(C('levelAfter', 10, '개선 후 등급')); }
  else if (s.method === '3단계 판단법') cols.push(C('grade3After', 9));
  cols.push(C('verify', 24), C('workerAsk', 24), C('doneAt', 12), C('note', 12, '구분'));
  return cols;
}
const q = (s) => String(s).replace(/"/g, '""');
// 줄바꿈 셀의 행 높이 추정(Excel은 저장된 파일을 열 때 줄바꿈 행 높이를 자동으로 늘리지 않을 수 있음): 한글 2칸·그 밖 1칸, 줄당 16pt
const cellLines = (v, width) => String(v ?? '').split('\n').reduce((n, para) => n + Math.max(1, Math.ceil([...para].reduce((w, ch) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u3000-\u303f\uff00-\uffef]/.test(ch) ? 2 : 1), 0) / Math.max(1, width - 1))), 0);
const rowHeight = (vals, cols) => Math.min(409, Math.max(18, 16 * Math.max(...cols.map((c) => cellLines(vals[c.key], c.width)))));
const levelFormula = (cell, bands) => `IF(${cell}="","",${bands.reduceRight((acc, b) => `IF(AND(${cell}>=${b.min},${cell}<=${b.max}),"${q(b.label)}",${acc})`, '""')})`;

export async function raXlsx(rec, user) {
  const s = sheetOf(rec); const rows = s.sheetRows || []; const bands = parseBands(s.bands); const cols = xlsxColumns(s);
  const review = reviewRa(s, rows, raCtxFor(rec, user));
  const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
  const ws = wb.addWorksheet('위험성평가표', { pageSetup: { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = cols.map((c) => ({ key: c.key, width: c.width }));
  const last = ws.getColumn(cols.length).letter;
  const top = (r, text, font) => { ws.mergeCells(`A${r}:${last}${r}`); const c = ws.getCell(`A${r}`); c.value = text; c.font = font; c.alignment = { vertical: 'middle', wrapText: true }; };
  top(1, `${rec.code} ${s.title}`, { bold: true, size: 14, color: { argb: `FF${NAVY}` } });
  top(2, metaLines(rec, s).join('   '), { size: 10 });
  top(3, NOTICE, { size: 9, color: { argb: 'FF64748B' } }); ws.getRow(3).height = 28;
  const H = 5; const head = ws.getRow(H);
  cols.forEach((c, i) => { const cell = head.getCell(i + 1); cell.value = c.label; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${NAVY}` } }; cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
  head.height = 30;
  const L = (key) => { const i = cols.findIndex((c) => c.key === key); return i < 0 ? null : ws.getColumn(i + 1).letter; };
  const F = s.freqMax || 0; const S = s.sevMax || 0;
  rows.forEach((r, i) => {
    const n = H + 1 + i; const c = calcRow(r, s);
    const vals = { ...r, no: i + 1, risk: c.risk, riskAfter: c.riskAfter, level: c.level, levelAfter: c.levelAfter, note: r.aiDraft ? 'AI 초안(확인 전)' : '' };
    const row = ws.getRow(n);
    cols.forEach((col, j) => { const v = vals[col.key]; row.getCell(j + 1).value = v === null || v === undefined ? '' : v; });
    row.alignment = { vertical: 'top', wrapText: true }; row.height = rowHeight(vals, cols);
    if (fsMethod(s.method)) {
      for (const [f, sv, rk, lv, val, lvVal] of [['freq', 'sev', 'risk', 'level', c.risk, c.level], ['freqAfter', 'sevAfter', 'riskAfter', 'levelAfter', c.riskAfter, c.levelAfter]]) {
        const a = `${L(f)}${n}`; const b = `${L(sv)}${n}`; const rc = `${L(rk)}${n}`;
        ws.getCell(rc).value = { formula: `IF(AND(ISNUMBER(${a}),ISNUMBER(${b})),${a}*${b},"")`, result: val ?? '' };
        if (L(lv)) ws.getCell(`${L(lv)}${n}`).value = { formula: levelFormula(rc, bands), result: lvVal || '' };
        for (const [cell, max, name] of [[a, F, '빈도'], [b, S, '강도']]) if (max) ws.getCell(cell).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [1, max], showErrorMessage: true, errorTitle: name, error: `${name}는 1~${max} 정수(사내 기준)` };
      }
    } else if (s.method === '3단계 판단법') {
      for (const k of ['grade3', 'grade3After']) if (L(k)) ws.getCell(`${L(k)}${n}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"상,중,하"'] };
    } else if (L('check')) ws.getCell(`${L('check')}${n}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"적합,부적합,해당 없음"'] };
    if (r.aiDraft) row.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7E6' } }; });
  });
  if (!rows.length) { ws.getCell(`A${H + 1}`).value = '평가 행이 없습니다.'; }
  ws.views = [{ state: 'frozen', ySplit: H, xSplit: 1 }];
  ws.autoFilter = { from: { row: H, column: 1 }, to: { row: H, column: cols.length } };

  const FIT = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 }; // A4 가로·폭 맞춤(열이 다른 쪽으로 갈라지지 않게)
  const rv = wb.addWorksheet('품질검토', { pageSetup: FIT });
  rv.columns = [{ width: 8 }, { width: 30 }, { width: 10 }, { width: 14 }, { width: 90 }];
  rv.addRow(['번호', '검토 항목', '의견 수', '상태']).font = { bold: true };
  for (const c of review.checks) rv.addRow([c.no, c.name, c.count, c.state]);
  rv.addRow([]);
  rv.addRow(['검토 번호', '행', '종류', '', '의견(규칙 기반 — 자동 수정 없음, AI 호출 없음)']).font = { bold: true };
  for (const x of review.issues) rv.addRow([x.check, x.row ?? '전체', x.kind, '', x.msg]);
  rv.eachRow((r) => { r.alignment = { vertical: 'top', wrapText: true }; r.height = Math.max(18, 16 * cellLines(r.getCell(5).value, 90)); });

  const rc = wb.addWorksheet('평가 기록', { pageSetup: FIT });
  rc.columns = [{ width: 26 }, { width: 100 }];
  const ctx = raCtxFor(rec, user);
  for (const [k, v] of [['평가 작업 유형', s.raKind || '미지정'], ['평가 방법', s.method], ['척도', scaleText(s)], ['사내 등급 기준', parseBands(s.bands).length ? s.bands : '없음(등급 미표시)'], ['평가일', s.evalDate || '미입력'],
    ['근로자 참여 기록', s.participants || NONE], ['평가결과 공유 방법', s.shareMethod || NONE], ['관련 법령·기술지침 확인', s.refs || NONE], ['연결된 법령·지침 자료 수', `${ctx.refs}건(시스템 집계)`], ['증빙자료 확인', s.evidence || NONE], ['AI 초안 행(확인 전)', `${review.aiPending}개`]]) {
    const r = rc.addRow([k, v]); r.getCell(1).font = { bold: true }; r.alignment = { vertical: 'top', wrapText: true }; r.height = Math.max(18, 16 * cellLines(v, 100));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ───────── PPTX ─────────
// 줄 높이 1.45배(Noto Sans KR 글꼴의 실제 줄 간격), 줄바꿈 폭은 칸 안쪽 폭의 88%(다른 한글 글꼴로 대체돼도 다시 줄바뀌지 않게)
const FS = 10; const LINE = (FS * 1.45) / 72; const CELL_PAD = 0.14; const MAX_LINES = 7; const WRAP_FIT = 0.88;
// 칸 너비(인치)에 맞춰 줄을 나누고 최대 줄 수를 넘으면 말줄임(전체 내용은 Excel·화면에 있음)
function fitCell(text, widthIn) {
  const lines = wrapText(String(text || '-'), FS, Math.max(20, (widthIn * 72 - 8) * WRAP_FIT));
  if (lines.length <= MAX_LINES) return { text: lines.join('\n'), lines: lines.length };
  const cut = lines.slice(0, MAX_LINES); cut[MAX_LINES - 1] = `${cut[MAX_LINES - 1].slice(0, -1)}…`;
  return { text: cut.join('\n'), lines: MAX_LINES, cut: true };
}
const riskText = (s, r, c, after) => {
  if (fsMethod(s.method)) { const f = after ? r.freqAfter : r.freq; const v = after ? r.sevAfter : r.sev; const k = after ? c.riskAfter : c.risk; const l = after ? c.levelAfter : c.level; return f == null && v == null ? '-' : `${f ?? '-'}×${v ?? '-'}=${k ?? '-'}${l ? `\n${l}` : ''}`; }
  if (s.method === '3단계 판단법') return (after ? r.grade3After : r.grade3) || '-';
  return after ? '-' : r.check || '-';
};

export async function raPptx(rec, user, ratio = '16:9') {
  const R = PPT_RATIOS[ratio] ? PPT_RATIOS[ratio] : PPT_RATIOS['16:9'];
  const s = sheetOf(rec); const rows = s.sheetRows || []; const review = reviewRa(s, rows, raCtxFor(rec, user));
  const P = Pptx(); const p = new P(); p.layout = R.layout; p.title = `${rec.code} ${s.title}`; p.author = 'Safety Intelligence';
  p.theme = { headFontFace: PPT_FONT, bodyFontFace: PPT_FONT };
  const X = 0.3; const W = R.w - 0.6; const TOP = 0.95; const BOTTOM = R.h - 0.35;
  p.defineSlideMaster({ title: 'RA', background: { color: 'FFFFFF' }, objects: [
    { rect: { x: 0, y: 0, w: R.w, h: 0.12, fill: { color: NAVY } } },
    { text: { text: `${rec.code} 위험성평가표`, options: { x: X, y: 0.22, w: W - 1.6, h: 0.55, fontFace: PPT_FONT, fontSize: 18, bold: true, color: NAVY } } },
  ] });
  // 표지
  const cover = p.addSlide(); cover.background = { color: 'FFFFFF' };
  cover.addShape(p.ShapeType.rect, { x: 0, y: 0, w: R.w, h: 0.25, fill: { color: NAVY }, line: { color: NAVY } });
  cover.addText(s.title || '위험성평가', { x: 0.6, y: 1.3, w: R.w - 1.2, h: 1.4, fontFace: PPT_FONT, fontSize: 30, bold: true, color: NAVY, align: 'center', valign: 'middle', fit: 'shrink' });
  cover.addText(metaLines(rec, s).join('\n'), { x: 0.6, y: 2.9, w: R.w - 1.2, h: 1.8, fontFace: PPT_FONT, fontSize: 15, color: '334155', align: 'center', valign: 'top' });
  cover.addText(`평가 행 ${rows.length}개 · 품질검토 의견 ${review.total}건${review.aiPending ? ` · AI 초안(확인 전) ${review.aiPending}개` : ''}`, { x: 0.6, y: 4.8, w: R.w - 1.2, h: 0.5, fontFace: PPT_FONT, fontSize: 14, bold: true, color: 'B45309', align: 'center' });
  cover.addText(NOTICE, { x: 0.6, y: R.h - 1.25, w: R.w - 1.2, h: 0.8, fontFace: PPT_FONT, fontSize: 11, color: '64748B', align: 'center', valign: 'top' });
  // 평가표: 칸 너비 비율 → 줄 수 → 행 높이 → 장 나누기
  // 담당·예정일 칸은 날짜(YYYY-MM-DD)가 한 줄에 들어가는 폭
  const frac = [0.04, 0.15, 0.2, 0.12, 0.08, 0.19, 0.11, 0.11]; const colW = frac.map((f) => +(W * f).toFixed(3));
  const headTexts = ['#', '작업(공정·작업·단계)', '유해위험요인(사고 과정·재해형태)', '현재 안전조치', '위험성', '추가 감소대책', '담당·예정일', '개선 후'];
  const headH = 2 * LINE + CELL_PAD;
  const body = rows.map((r, i) => {
    const c = calcRow(r, s);
    const texts = [
      String(i + 1),
      [r.aiDraft ? '[AI 초안]' : '', [r.process, r.work, r.step].filter(Boolean).join(' / ') || '-', r.place ? `장소: ${r.place}` : '', r.equip ? `설비: ${r.equip}` : ''].filter(Boolean).join('\n'),
      [r.hazard || '-', r.cause ? `과정: ${r.cause}` : '', r.accType ? `형태: ${r.accType}` : ''].filter(Boolean).join('\n'),
      r.current || '-', riskText(s, r, c, false), r.measures || '-', `${r.owner || '-'}\n${r.dueAt || ''}`.trim(),
      `${riskText(s, r, c, true)}${r.doneAt ? `\n완료 ${r.doneAt}` : ''}`,
    ];
    const cells = texts.map((t, j) => fitCell(t, colW[j]));
    return { cells, aiDraft: !!r.aiDraft, h: Math.max(...cells.map((x) => x.lines)) * LINE + CELL_PAD, cut: cells.some((x) => x.cut) };
  });
  const pages = []; let cur = []; let used = headH;
  for (const b of body) { if (cur.length && used + b.h > BOTTOM - TOP) { pages.push(cur); cur = []; used = headH; } cur.push(b); used += b.h; }
  if (cur.length || !pages.length) pages.push(cur);
  const anyCut = body.some((b) => b.cut);
  pages.forEach((pg, pi) => {
    const sl = p.addSlide({ masterName: 'RA' });
    sl.addText(`${pi + 1}/${pages.length}`, { x: R.w - 1.6, y: 0.25, w: 1.3, h: 0.45, fontFace: PPT_FONT, fontSize: 12, color: '64748B', align: 'right' });
    const hdr = headTexts.map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'center', valign: 'middle' } }));
    const trs = pg.map((b) => b.cells.map((c) => ({ text: c.text, options: b.aiDraft ? { fill: { color: 'FFF7E6' } } : {} })));
    if (!trs.length) trs.push([{ text: '평가 행이 없습니다.', options: { colspan: 8 } }]);
    sl.addTable([hdr, ...trs], { x: X, y: TOP, w: W, colW, rowH: [headH, ...(pg.length ? pg.map((b) => +b.h.toFixed(3)) : [0.4])], fontFace: PPT_FONT, fontSize: FS, color: '1F2937', valign: 'top', border: { type: 'solid', color: 'B8C4D8', pt: 0.75 }, margin: 0.04 });
    if (anyCut && pi === pages.length - 1) sl.addText('긴 내용은 일부만 표시했습니다. 전체 내용은 Excel 내려받기·화면에서 확인하세요.', { x: X, y: R.h - 0.33, w: W, h: 0.28, fontFace: PPT_FONT, fontSize: 9, color: '64748B' });
  });
  // 품질검토 12종
  const rvs = p.addSlide({ masterName: 'RA' });
  rvs.addText('품질검토 12종(규칙 기반 의견 — 자동 수정 없음)', { x: X, y: 0.75, w: W, h: 0.4, fontFace: PPT_FONT, fontSize: 14, bold: true, color: '334155' });
  const rh = Math.min(0.42, (BOTTOM - 1.25) / 13);
  rvs.addTable([['번호', '검토 항목', '의견 수', '상태'].map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'center' } })),
    ...review.checks.map((c) => [String(c.no), c.name, String(c.count), { text: c.state, options: { color: c.count ? 'B45309' : '047857', bold: !!c.count } }])],
  { x: X, y: 1.25, w: W, colW: [0.08, 0.56, 0.14, 0.22].map((f) => +(W * f).toFixed(3)), rowH: Array(13).fill(+rh.toFixed(3)), fontFace: PPT_FONT, fontSize: 12, color: '1F2937', valign: 'middle', border: { type: 'solid', color: 'B8C4D8', pt: 0.75 } });
  // 평가 기록(담당자가 기록한 내용만)
  const rcs = p.addSlide({ masterName: 'RA' });
  rcs.addText('평가 기록(담당자가 기록한 내용만 표시)', { x: X, y: 0.75, w: W, h: 0.4, fontFace: PPT_FONT, fontSize: 14, bold: true, color: '334155' });
  const boxes = [['근로자 참여 기록', s.participants], ['평가결과 공유 방법', s.shareMethod], ['관련 법령·기술지침 확인', s.refs], ['증빙자료 확인', s.evidence]];
  const bw = (W - 0.3) / 2; const bh = (BOTTOM - 1.3 - 0.3) / 2;
  boxes.forEach(([label, v], i) => {
    const bx = X + (i % 2) * (bw + 0.3); const by = 1.3 + Math.floor(i / 2) * (bh + 0.3);
    const lines = wrapText(String(v || NONE), 12, bw * 72 - 16); const maxL = Math.max(1, Math.floor((bh - 0.5) / ((12 * 1.25) / 72)));
    const shown = lines.length > maxL ? [...lines.slice(0, maxL - 1), `${lines[maxL - 1].slice(0, -1)}…`] : lines;
    rcs.addShape(p.ShapeType.rect, { x: bx, y: by, w: bw, h: bh, fill: { color: 'F8FAFC' }, line: { color: 'CBD5E1', width: 1 } });
    rcs.addText(label, { x: bx + 0.1, y: by + 0.05, w: bw - 0.2, h: 0.38, fontFace: PPT_FONT, fontSize: 13, bold: true, color: NAVY });
    rcs.addText(shown.join('\n'), { x: bx + 0.1, y: by + 0.45, w: bw - 0.2, h: bh - 0.5, fontFace: PPT_FONT, fontSize: 12, color: v ? '1F2937' : '94A3B8', valign: 'top' });
  });
  return Buffer.from(await p.stream({ compression: true })); // DEFLATE 압축(write의 nodebuffer는 압축 옵션을 무시함 — 표 XML이 커서 용량 약 1/10)
}

// ───────── AI 행 초안 ─────────
const RA_AI_SYSTEM = `당신은 레미콘·석산·아스콘 사업장의 위험성평가 작업표 초안을 돕는 도우미입니다.
담당자가 입력한 작업 정보만 근거로 세부작업 단계별 유해위험요인을 구체적으로 나눠 행 초안을 만듭니다.
- 한 행은 하나의 세부작업 단계와 하나의 유해위험요인입니다. 사고 발생 과정(어떤 상황에서 어떻게 다치는지)을 구체적으로 씁니다.
- 공정·작업명·세부작업 단계·작업장소·사용설비·기인물·유해위험요인·사고 발생 과정·예상 재해형태를 서로 구분해 씁니다.
- 현재 안전조치는 담당자가 입력한 내용에 있는 것만 적고, 모르면 "현장 확인 필요"로 둡니다(있다고 가정하지 않음).
- 추가 감소대책은 설비·방법·대상·위치가 드러나게 구체적으로 씁니다. "안전교육 실시", "보호구 착용", "안전수칙 준수", "작업 전 점검", "관리감독 철저"처럼 일반적인 표현만 쓰지 않습니다(보호구라면 종류와 대상 작업을 적습니다).
- 위험성 판단근거에는 빈도·강도를 정할 때 확인할 사항(작업 빈도, 노출 시간, 기존 조치 상태 등)을 적고 점수·등급 숫자는 쓰지 않습니다.
- 조치 후 확인사항에는 대책 이행을 무엇으로 확인할지(사진, 점검표, 작동 시험 등)를 적습니다.
- 근로자 의견 확인사항에는 작업자에게 물어볼 질문을 적습니다. 의견을 들은 것처럼 결과를 쓰지 않습니다.
- 빈도·강도·위험성 점수, 담당자 이름, 날짜, 근로자 참여·서명·조치 완료 여부는 쓰지 않습니다.
- 법령 이름·조문 번호와 수치 기준(높이·거리·시간·농도 등)은 담당자 입력에 있는 것만 씁니다(관련 법령·지침은 담당자가 원문으로 확인).
${AI_RULES}`;
const RA_AI_SCHEMA = '{"rows":[{"process":"공정","work":"작업명","step":"세부작업 단계","place":"작업장소","equip":"사용설비","agent":"기인물","hazard":"유해위험요인","cause":"사고 발생 과정","accType":"예상 재해형태","current":"현재 안전조치(입력된 것만, 모르면 현장 확인 필요)","basis":"위험성 판단 시 확인할 사항(숫자 없이)","measures":"추가 감소대책(구체적으로)","verify":"조치 후 확인사항","workerAsk":"근로자에게 확인할 질문"}]}';

// AI 행 문장 점검(5.5-D와 같은 기준): 담당자 입력에 없는 조문 번호·법령명·단위 있는 수치·신뢰도 표현이 든 구절은 뺀다.
// 평가 방법 이름(빈도·강도법 등)은 법령명이 아니므로 허용 문맥에 넣는다.
export function screenAiRows(list, srcText) {
  const src = `${srcText || ''}\n${RA_METHODS.join(' ')}`; const arts = new Set(artNums(src)); const nums = numbersIn(src); let removed = 0;
  const bad = (t) => artNums(t).some((a) => !arts.has(a)) || unknownLaws(t, src).length > 0 || !!numberProblem(t, nums) || /신뢰도|정확도|확신도|confidence|accuracy/i.test(t);
  const rows = (Array.isArray(list) ? list : []).map((x) => {
    if (!x || typeof x !== 'object') return x;
    const o = { ...x };
    for (const k of AI_ROW_KEYS) {
      const v = typeof o[k] === 'string' ? o[k] : ''; if (!v || !bad(v)) continue;
      const parts = v.split(/\s*[,;\n]\s*|(?<=[.。])\s+/).map((t) => t.trim()).filter(Boolean);
      const keep = parts.filter((t) => !bad(t)); removed += parts.length - keep.length; o[k] = keep.join(', ');
    }
    return o;
  });
  return { rows, removed };
}

export function registerRaRoutes(app, { wrap, requireEditor }) {
  app.post('/api/ra/:id/ai-rows', requireEditor, wrap(async (req, res) => {
    const rec = raOf(req); const b = req.body || {};
    const t = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const kind = RA_KINDS.includes(b.kind) ? b.kind : RA_KINDS.includes(rec.data.raKind) ? rec.data.raKind : '';
    const steps = String(b.steps || '').split('\n').map((x) => t(x, 120)).filter(Boolean).slice(0, 12);
    const info = { process: t(b.process, 100), work: t(b.work, 150), place: t(b.place, 120), equip: t(b.equip, 200), conditions: t(b.conditions, 600) };
    if (!info.work && !steps.length) throw err(400, '작업명이나 세부작업 단계를 입력하세요.');
    const max = Math.max(1, Math.min(15, Math.floor(Number(b.max)) || 8));
    const input = sealTags(`<자료>
평가 작업 유형: ${kind || '미지정'}
공정: ${info.process || '미입력'}
작업명: ${info.work || '미입력'}
세부작업 단계(담당자 입력):
${steps.map((x, i) => `${i + 1}. ${x}`).join('\n') || '미입력'}
작업장소: ${info.place || '미입력'}
사용설비: ${info.equip || '미입력'}
작업 조건·현재 조치(담당자 입력): ${info.conditions || '미입력'}
</자료>
행은 최대 ${max}개까지 만드세요.`);
    const r = await aiJson({ kind: 'ra', system: RA_AI_SYSTEM, input, schema: RA_AI_SCHEMA });
    const raw = Array.isArray(r.data?.rows) ? r.data.rows.slice(0, 30) : [];
    const sc = screenAiRows(raw, input);
    const rows = cleanAiRows(sc.rows, max);
    res.json({ rows, generic: rows.filter((x) => isGenericMeasure(x.measures)).length, dropped: Math.max(0, Math.min(raw.length, max) - rows.length), removed: sc.removed,
      model: r.model, cached: !!r.cached, inputCut: !!r.inputCut, note: 'AI 초안 — 담당자가 현장 확인 후 확정하세요. 평가표에 추가한 뒤 저장해야 반영됩니다.' });
  }));
  app.get('/api/ra/:id/export', wrap(async (req, res) => {
    const rec = raOf(req); const fmt = req.query.format === 'pptx' ? 'pptx' : 'xlsx';
    const buf = fmt === 'pptx' ? await raPptx(rec, req.user, String(req.query.ratio || '16:9')) : await raXlsx(rec, req.user);
    res.setHeader('Content-Type', fmt === 'pptx' ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${rec.code}_위험성평가표.${fmt}`)}`);
    res.send(buf);
  }));
}
