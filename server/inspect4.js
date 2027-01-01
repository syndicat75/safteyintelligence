// 7단계 4차 — AI 현장점검 결과 활용
// 7-J 위험요인별 근거 연결(등록 자료에서만, AI 호출 없음) · 7-K 위험성평가 초안(기존 ra 작업표, 점수 미산정)
// 7-L 결과물 10종(PDF·PPTX·Excel·인쇄용 HTML) · 7-M 개선조치(기존 업무 task에 연결, 처리상태 11종)
// 원칙: 조문번호·사고사례를 만들지 않는다. 근로자 참여·서명·개선 완료를 시스템이 쓰지 않는다. 완료 확인은 본사 담당자.
import crypto from 'node:crypto';
import fs from 'node:fs';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { fbucket } from './firebase.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, commit, now, cachedUsers, allocId, putFile, filesOf, getSettings } from './store.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { PDF_FONT_OPTS, drawLine } from './ppt.js';
import { kstToday } from '../shared/schema.js';
import { PRIORITY, PRIORITY_KEYS, ALWAYS_FIELD_CHECK, validHid, newHid } from '../shared/inspect.js';
import {
  EVIDENCE_TYPES, EVIDENCE_NOTICE, matchEvidence, evidenceOut, RA_DRAFT_KINDS, RA_KIND_MAP, RA_SECTION_OF, RA_DRAFT_NOTICE, raRowOf,
  OUTPUT_KINDS, SHEET_PAPERS, SHEET_PER, gridOf, OUTPUT_NOTICE, reviewMark, periodStats,
  ACTION_STORED, ACTION_TO_TASK, ACTION_SITE_STATES, ACTION_STAFF_ONLY, actionView, PRIORITY_TO_TASK, priorityLabel,
} from '../shared/inspect4.js';
import { loadIns, loadPhoto, INS, PH, annotated, libs, fontFiles, err, str, wrapText, canEdit, SRC_LABEL, isJpeg, canSeeInspection, buildReportPdf, buildReportPptx, stripJpegMeta, REPORT_PART } from './inspect.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });
const MIME = { pdf: 'application/pdf', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', html: 'text/html; charset=utf-8' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const userName = (uid) => (uid ? cachedUsers().find((x) => x.uid === uid)?.name || '' : '');
const siteName = (id) => (id ? getRecord(id)?.data?.name || '' : '');
const kstDateTime = (iso) => (iso ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : '');
const send = (res, buf, fmt, name) => { res.set({ 'Content-Type': MIME[fmt], 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.${fmt}`)}` }); res.send(buf); };

async function photosOf(ins, { excluded = false } = {}) {
  const list = (await PH().where('inspectionId', '==', ins.id).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.deletedAt && (excluded || p.state !== '분석 제외'));
  return list.sort((a, b) => (a.order || 0) - (b.order || 0));
}
// 예전 위험부위에 고유번호(hid)가 없으면 붙여 저장(개선조치·근거 연결이 번호 변경에 흔들리지 않게)
async function ensureHids(ph) {
  const hz = ph.hazards || []; if (hz.every((h) => validHid(h.hid))) return ph;
  const hazards = hz.map((h) => (validHid(h.hid) ? h : { ...h, hid: newHid() }));
  await PH().doc(ph.id).set({ hazards }, { merge: true }); return { ...ph, hazards };
}
const evidencePool = (u) => allRecords().filter((r) => EVIDENCE_TYPES.includes(r.type) && canSee(u, r));
const actionTasks = (u, insId) => allRecords({ type: 'task' }).filter((r) => r.data.inspectId && (!insId || r.data.inspectId === insId) && canSee(u, r));
const donePhotos = (taskId) => filesOf(taskId).filter((f) => f.role === 'done-photo');

function actionOut(r, today = kstToday()) {
  const d = r.data; const v = actionView(d, today, r.updatedAt);
  return {
    id: r.id, code: r.code, title: d.title, inspectNo: d.inspectNo || '', inspectId: d.inspectId, inspectPhoto: d.inspectPhoto || '', inspectHid: d.inspectHid || '',
    site: d.site || null, siteName: siteName(d.site), assignee: d.assignee || '', assigneeName: userName(d.assignee), dueAt: d.dueAt || '', priority: d.priority || '',
    state: v.state, stored: v.stored, overdue: v.overdue, stale: v.stale, ageDays: v.ageDays, details: d.details || '', result: d.result || '', reviewNote: d.reviewNote || '',
    doneAt: d.doneAt || '', finalAt: d.finalAt || '', finalByName: userName(d.finalBy), taskStatus: d.status || '',
    photos: donePhotos(r.id).map((f) => ({ id: f.id, name: f.original_name, at: f.uploaded_at, by: userName(f.uploaded_by) })), updatedAt: r.updatedAt, demo: !!r.demo,
  };
}

// ───────── 보고서 요약 구역(7-L 결과보고서 구성) ─────────
function summaryOf(ins, photos, actions) {
  const all = photos.flatMap((p, i) => (p.hazards || []).map((h) => ({ ...h, photoNo: i + 1 })));
  const byCat = {}; for (const h of all) byCat[h.category] = (byCat[h.category] || 0) + 1;
  const urgent = all.filter((h) => h.priority === 'urgent'); const good = all.filter((h) => h.priority === 'good');
  const reviewed = photos.filter((p) => p.state === '사용자 검토 완료').length;
  const actByHid = new Map(actions.map((a) => [a.inspectHid, a]));
  return [
    ['점검 개요', [`점검일시: ${ins.date}`, `점검장소: ${[siteName(ins.site), ins.area, ins.equipment].filter(Boolean).join(' / ') || '-'}`, `점검자: ${ins.inspector || userName(ins.owner) || '-'}`,
      `점검 범위: ${[ins.type, ins.process, ins.work].filter(Boolean).join(' · ') || '-'} · 사진 ${photos.length}장`, `검토 상태: 사진 ${photos.length}장 중 담당자 검토 완료 ${reviewed}장${reviewed < photos.length ? ' (나머지는 AI 초안·검토 전)' : ''}`]],
    ['주요 점검결과', [`위험요인 ${all.length}건 — ${PRIORITY_KEYS.filter((k) => all.some((h) => h.priority === k)).map((k) => `${PRIORITY[k].label} ${all.filter((h) => h.priority === k).length}`).join(', ') || '없음'}`, '사진에서 위험요인이 확인되지 않은 곳도 안전 판정이 아닙니다.']],
    ['위험유형별 현황', Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}: ${n}건`)],
    ['긴급 확인 권장사항', urgent.map((h) => `사진 ${h.photoNo}-${h.no} ${h.name}${h.improvement ? ` → ${h.improvement}` : ''}`)],
    ['개선 권장사항·조치 담당자·개선기한', all.filter((h) => h.priority !== 'good' && h.improvement).map((h) => { const a = actByHid.get(h.hid); return `사진 ${h.photoNo}-${h.no} ${h.improvement}${a ? ` (담당 ${a.assigneeName || '미지정'} · 기한 ${a.dueAt || '미정'} · ${a.state})` : ' (개선조치 미등록)'}`; })],
    ['양호사례(담당자 확인)', good.map((h) => `사진 ${h.photoNo}-${h.no} ${h.name}`)],
    ['종합의견(담당자 작성)', ins.opinion ? String(ins.opinion).split('\n') : ['담당자 종합의견이 아직 작성되지 않았습니다.']],
    ['후속관리 계획', [...(ins.followPlan ? String(ins.followPlan).split('\n') : []), `개선조치 ${actions.length}건 등록 · 완료 ${actions.filter((a) => a.stored === '완료').length}건 · 기한 초과 ${actions.filter((a) => a.overdue).length}건`]],
  ];
}

// ───────── PDF 공통 ─────────
async function pdfKit() {
  const { PDFDocument, rgb } = libs().pdfLib; const pdf = await PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
  const [reg, bold] = await Promise.all(fontFiles().map((p) => pdf.embedFont(fs.readFileSync(p), PDF_FONT_OPTS)));
  return { pdf, rgb, reg, bold };
}
// 상자 안에 줄바꿈해 쓰고, 넘치면 마지막 줄을 '…'로 줄인다(글자가 상자 밖으로 나가지 않게)
function boxText(page, font, text, { x, y, w, h, size = 8, color, gap = 2 }) {
  const lines = []; for (const t of [].concat(text)) lines.push(...wrapText(font, t, size, w));
  const max = Math.max(1, Math.floor(h / (size + gap))); const shown = lines.slice(0, max);
  if (lines.length > max) { let last = shown[max - 1]; while (last && font.widthOfTextAtSize(`${last}…`, size) > w) last = last.slice(0, -1); shown[max - 1] = `${last}…`; }
  shown.forEach((l, i) => drawLine(page, l, x, y - (i + 1) * (size + gap) + gap, size, font, color));
  return { used: shown.length * (size + gap), cut: lines.length > max };
}
const fitBox = (iw, ih, bw, bh) => { const r = Math.min(bw / iw, bh / ih); return { w: iw * r, h: ih * r }; };

// 사진별 표시정보(사진대지·개선요청서 공용)
function photoInfo(ph, i, ins, evMap, actByHid) {
  const hz = ph.hazards || [];
  const laws = [...new Set(hz.flatMap((h) => (h.refs || []).map((id) => evMap.get(id)).filter((e) => e && e.basis === '법령').map((e) => e.title + (e.articles ? ` ${e.articles}` : ''))))];
  const acts = hz.map((h) => actByHid.get(h.hid)).filter(Boolean);
  return {
    no: i + 1, name: ph.name, at: kstDateTime(ph.createdAt), place: [ins.area, ph.note].filter(Boolean).join(' / ') || '-', mark: reviewMark(ph),
    hazards: hz.map((h) => `${h.no}. [${PRIORITY[h.priority]?.label || '판단 불가'}] ${h.name}`), laws,
    improve: hz.filter((h) => h.improvement).map((h) => `${h.no}. ${h.improvement}`), checks: [...new Set([...hz.flatMap((h) => h.fieldChecks || []), ...(ph.analysis?.fieldChecks || [])])].slice(0, 6),
    owner: [...new Set(acts.map((a) => a.assigneeName).filter(Boolean))].join(', '), due: [...new Set(acts.map((a) => a.dueAt).filter(Boolean))].sort().join(', '),
    video: ph.source === 'video' ? `${ph.videoName} ${Math.floor((ph.timeSec || 0) / 60)}:${String(Math.floor((ph.timeSec || 0) % 60)).padStart(2, '0')}` : '',
  };
}
const infoLines = (x) => [
  `사진 ${x.no} · ${x.name}${x.video ? ` (영상 ${x.video})` : ''} · ${x.mark}`, `등록일시 ${x.at} · 장소 ${x.place}`,
  `위험요인(사진 표시번호): ${x.hazards.join(' / ') || '등록 없음(안전 판정 아님)'}`, x.laws.length ? `관련 법령(담당자 연결): ${x.laws.join(' / ')}` : '관련 법령: 연결된 근거 없음',
  `개선 권장: ${x.improve.join(' / ') || '-'}`, `추가 확인: ${x.checks.join(' · ') || '-'}`, `담당자: ${x.owner || '-'} · 조치기한: ${x.due || '-'}`,
];

// ───────── 7-L 사진대지 ─────────
async function sheetPdf(ins, photos, images, infos, { paper, per }) {
  const { pdf, rgb, reg, bold } = await pdfKit();
  const P = SHEET_PAPERS[paper]; const [W, H] = P.pt || P.in.map((v) => v * 72); const land = W > H; const [cols, rows] = gridOf(per, land);
  const M = 28; const head = 34; const gap = 10;
  const cw = (W - 2 * M - (cols - 1) * gap) / cols; const ch = (H - 2 * M - head - (rows - 1) * gap) / rows;
  const fs8 = per >= 6 ? 6.5 : per >= 4 ? 7 : 8; const textH = Math.min(ch * 0.42, (fs8 + 2) * 7 + 4);
  for (let i = 0; i < photos.length; i++) {
    const k = i % per; let page;
    if (k === 0) {
      page = pdf.addPage([W, H]);
      drawLine(page, `사진대지 — ${ins.title} (${ins.date})`, M, H - M - 12, 12, bold, rgb(0.06, 0.16, 0.36));
      drawLine(page, `${OUTPUT_NOTICE} · ${Math.floor(i / per) + 1}/${Math.ceil(photos.length / per)}쪽`, M, H - M - 26, 6.5, reg, rgb(0.45, 0.45, 0.5));
    } else page = pdf.getPages().at(-1);
    const c = k % cols; const r = Math.floor(k / cols); const x = M + c * (cw + gap); const top = H - M - head - r * (ch + gap);
    page.drawRectangle({ x, y: top - ch, width: cw, height: ch, borderColor: rgb(0.8, 0.82, 0.86), borderWidth: 0.6 });
    const img = images[i]; const imgH = ch - textH - 8;
    if (img) { const em = await pdf.embedJpg(img.jpg); const f = fitBox(img.size.w, img.size.h, cw - 8, imgH); page.drawImage(em, { x: x + (cw - f.w) / 2, y: top - 4 - f.h - (imgH - f.h) / 2, width: f.w, height: f.h }); }
    else boxText(page, reg, '이미지를 불러오지 못했습니다', { x: x + 6, y: top - 10, w: cw - 12, h: 20, size: 8, color: rgb(0.7, 0.2, 0.2) });
    boxText(page, reg, infoLines(infos[i]), { x: x + 4, y: top - ch + textH, w: cw - 8, h: textH - 2, size: fs8, color: rgb(0.1, 0.12, 0.2), gap: 1.6 });
  }
  return Buffer.from(await pdf.save());
}
async function sheetPptx(ins, photos, images, infos, { paper, per }) {
  const P = libs().pptxgen; const p = new P(); const F = 'Noto Sans KR';
  const [W, H] = paper === 'ppt43' ? [10, 7.5] : [10, 5.625]; p.defineLayout({ name: 'SHEET', width: W, height: H }); p.layout = 'SHEET'; p.title = `${ins.title} 사진대지`;
  const [cols, rows] = gridOf(per, true); const M = 0.3; const head = 0.45; const gap = 0.12;
  const cw = (W - 2 * M - (cols - 1) * gap) / cols; const ch = (H - 2 * M - head - (rows - 1) * gap) / rows;
  const fsz = per >= 6 ? 6 : per >= 4 ? 7 : 9; let s;
  photos.forEach((ph, i) => {
    const k = i % per;
    if (k === 0) { s = p.addSlide(); s.addText(`사진대지 — ${ins.title} (${ins.date})`, { x: M, y: 0.08, w: W - 2 * M, h: 0.3, fontFace: F, fontSize: 13, bold: true, color: '0F2A5C' }); s.addText(OUTPUT_NOTICE, { x: M, y: 0.34, w: W - 2 * M, h: 0.2, fontFace: F, fontSize: 7, color: '667085' }); }
    const c = k % cols; const r = Math.floor(k / cols); const x = M + c * (cw + gap); const y = M + head + r * (ch + gap);
    const img = images[i]; const textW = per === 1 ? cw * 0.42 : cw; const imgW = per === 1 ? cw * 0.56 : cw; const imgH = per === 1 ? ch : ch * 0.58;
    if (img) { const f = fitBox(img.size.w, img.size.h, imgW, imgH); s.addImage({ data: `image/jpeg;base64,${img.jpg.toString('base64')}`, x: x + (imgW - f.w) / 2, y: y + (imgH - f.h) / 2, w: f.w, h: f.h }); }
    s.addText(infoLines(infos[i]).map((t) => ({ text: t, options: { breakLine: true } })), per === 1 ? { x: x + imgW + 0.1, y, w: textW - 0.1, h: ch, fontFace: F, fontSize: fsz, color: '1D2939', valign: 'top', fit: 'shrink' }
      : { x, y: y + imgH + 0.03, w: textW, h: ch - imgH - 0.03, fontFace: F, fontSize: fsz, color: '1D2939', valign: 'top', fit: 'shrink' });
  });
  return Buffer.from(await p.write({ outputType: 'nodebuffer' }));
}

// ───────── 인쇄용 HTML ─────────
const htmlDoc = (title, body, { landscape = false } = {}) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:12mm}*{box-sizing:border-box}body{font-family:'Noto Sans KR','Malgun Gothic',sans-serif;color:#1d2939;font-size:10.5pt;margin:0}
h1{font-size:18pt;color:#0f2a5c;margin:0 0 4px}h2{font-size:12.5pt;color:#0f2a5c;border-bottom:2px solid #0f2a5c;padding-bottom:2px;margin:14px 0 6px}.note{color:#8a5a00;font-size:8.5pt;margin:4px 0}
table{border-collapse:collapse;width:100%;font-size:9pt;table-layout:fixed}th,td{border:1px solid #cfd4dc;padding:3px 5px;vertical-align:top;word-break:break-all}th{background:#eef2f8}
.grid{display:grid;gap:8px}.cell{border:1px solid #cfd4dc;padding:4px;break-inside:avoid;font-size:8.5pt}.cell img{width:100%;height:auto;max-height:62vh;object-fit:contain}
.page{break-after:page}.bar{background:#2e6bd6;height:10px;display:inline-block;vertical-align:middle}.muted{color:#667085}ul{margin:2px 0 6px 18px;padding:0}
@media screen{body{max-width:1100px;margin:16px auto;padding:0 12px}}</style></head><body>${body}</body></html>`;
const ul = (rows) => `<ul>${(rows.length ? rows : ['-']).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
const dataUri = (img) => (img ? `data:image/jpeg;base64,${img.jpg.toString('base64')}` : '');
function reportHtml(ins, photos, images, summary, title) {
  const det = photos.map((ph, i) => `<div class="cell" style="margin-bottom:8px"><b>사진 ${i + 1}. ${esc(ph.name)}</b> <span class="muted">${esc(SRC_LABEL(ph))} · ${esc(reviewMark(ph))}</span>
    ${images[i] ? `<img src="${dataUri(images[i])}" alt="사진 ${i + 1}">` : ''}${ul((ph.hazards || []).map((h) => `${h.no}. [${PRIORITY[h.priority]?.label || '판단 불가'}] ${h.name}${h.located ? '' : '(위치 미확정)'}${h.fact ? ` — 사실: ${h.fact}` : ''}${h.improvement ? ` — 개선 검토: ${h.improvement}` : ''}`))}</div>`).join('');
  return htmlDoc(title, `<h1>${esc(title)}</h1><div>${esc(ins.title)} · ${esc(ins.date)}${ins.partLabel ? ` · ${esc(ins.partLabel)}` : ''}</div><p class="note">${esc(OUTPUT_NOTICE)}</p>
    ${summary.map(([h, rows]) => `<h2>${esc(h)}</h2>${ul(rows)}`).join('')}<h2>사진별 상세내용</h2>${det}
    <h2>사진만으로 확인할 수 없어 현장 확인이 필요한 항목</h2>${ul(ALWAYS_FIELD_CHECK)}<h2>작성·검토·승인</h2><p>작성: ________ 검토: ________ 승인: ________ (서명은 담당자가 직접 기재)</p>`);
}
function sheetHtml(ins, images, infos, { per, paper }) {
  const land = !['a4p'].includes(paper); const [cols] = gridOf(per, land); const pages = [];
  for (let i = 0; i < infos.length; i += per) pages.push(infos.slice(i, i + per).map((x, k) => `<div class="cell">${images[i + k] ? `<img src="${dataUri(images[i + k])}" alt="사진 ${x.no}">` : ''}${infoLines(x).map((t) => `<div>${esc(t)}</div>`).join('')}</div>`).join(''));
  return htmlDoc(`${ins.title} 사진대지`, pages.map((cells, n) => `<section class="page"><h1 style="font-size:13pt">사진대지 — ${esc(ins.title)} (${esc(ins.date)}) ${n + 1}/${pages.length}</h1><p class="note">${esc(OUTPUT_NOTICE)}</p><div class="grid" style="grid-template-columns:repeat(${cols},1fr)">${cells}</div></section>`).join(''), { landscape: land });
}

// ───────── 7-L 개선요청서 ─────────
async function requestPdf(ins, photos, images, actByHid, evMap) {
  const { pdf, rgb, reg, bold } = await pdfKit(); const A4 = [595.28, 841.89]; const M = 40; let n = 0; const emb = new Map(); // 같은 사진은 한 번만 넣는다
  for (let i = 0; i < photos.length; i++) {
    for (const h of (photos[i].hazards || []).filter((x) => x.priority !== 'good')) {
      n += 1; const a = actByHid.get(h.hid); const page = pdf.addPage(A4); let y = A4[1] - M;
      const L = (t, o = {}) => { const r = boxText(page, o.f || reg, t, { x: M + (o.indent || 0), y, w: A4[0] - 2 * M - (o.indent || 0), h: o.h || 60, size: o.size || 10, color: o.color || rgb(0.1, 0.12, 0.2) }); y -= r.used + (o.after ?? 4); };
      page.drawRectangle({ x: 0, y: A4[1] - 60, width: A4[0], height: 60, color: rgb(0.06, 0.16, 0.36) });
      drawLine(page, '위험요인 개선요청서', M, A4[1] - 40, 18, bold, rgb(1, 1, 1)); y = A4[1] - 78;
      L(`요청번호: ${a?.inspectNo || `미등록-${n}`} · 점검: ${ins.title} (${ins.date}) · 사업장: ${siteName(ins.site) || '미지정'}`, { size: 9.5 });
      L(`${reviewMark(photos[i])} — ${OUTPUT_NOTICE}`, { size: 7.5, color: rgb(0.55, 0.35, 0.05) });
      L(`[${PRIORITY[h.priority]?.label || '판단 불가'}] 사진 ${i + 1}-${h.no} ${h.name}`, { f: bold, size: 12, after: 6 });
      const img = images[i];
      if (img) { if (!emb.has(i)) emb.set(i, await pdf.embedJpg(img.jpg)); const em = emb.get(i); const f = fitBox(img.size.w, img.size.h, A4[0] - 2 * M, 250); page.drawImage(em, { x: M + (A4[0] - 2 * M - f.w) / 2, y: y - f.h, width: f.w, height: f.h }); y -= f.h + 10; }
      L(`발견사항(사진상 사실): ${h.fact || '-'}`, { h: 40 });
      L(`예상 사고: ${[h.accidentType, h.scenario].filter(Boolean).join(' — ') || '-'}`, { h: 40 });
      L(`권장 개선방향: ${h.improvement || '-'}`, { h: 50 });
      L(`현장 확인 필요: ${(h.fieldChecks || []).join(' · ') || '-'}`, { h: 40 });
      const refs = (h.refs || []).map((id) => evMap.get(id)).filter(Boolean);
      L(`관련 근거(담당자 연결): ${refs.map((e) => `${e.kind} ${e.title}${e.articles ? ` ${e.articles}` : ''}`).join(' / ') || '연결된 근거 없음'}`, { h: 40, size: 9 });
      L(`조치 담당자: ${a?.assigneeName || '________'} · 조치 기한: ${a?.dueAt || '________'} · 처리상태: ${a?.state || '개선조치 미등록'}`, { f: bold, size: 10, after: 10 });
      drawLine(page, '조치결과 회신(조치 내용·완료일·완료사진 첨부) — 조치 담당자 작성', M, y - 10, 9, bold, rgb(0.2, 0.22, 0.3));
      page.drawRectangle({ x: M, y: M + 20, width: A4[0] - 2 * M, height: Math.max(50, y - 18 - (M + 20)), borderColor: rgb(0.7, 0.72, 0.76), borderWidth: 0.8 });
      drawLine(page, '요청: ________   조치: ________   확인: ________ (서명은 담당자가 직접 기재)', M, M + 4, 8.5, reg, rgb(0.3, 0.32, 0.4));
    }
  }
  if (!n) { const page = pdf.addPage(A4); drawLine(page, '개선 요청할 위험요인이 없습니다(양호 확인 항목 제외). 안전 판정이 아닙니다.', M, A4[1] - 80, 11, reg, rgb(0.1, 0.12, 0.2)); }
  return Buffer.from(await pdf.save());
}

// ───────── 7-L 경영진 1페이지 요약 ─────────
async function execPdf(ins, photos, actions) {
  const { pdf, rgb, reg, bold } = await pdfKit(); const A4 = [595.28, 841.89]; const M = 40; const page = pdf.addPage(A4); let y = A4[1] - M;
  const all = photos.flatMap((p, i) => (p.hazards || []).map((h) => ({ ...h, photoNo: i + 1 })));
  page.drawRectangle({ x: 0, y: A4[1] - 64, width: A4[0], height: 64, color: rgb(0.06, 0.16, 0.36) });
  drawLine(page, '현장점검 1페이지 요약', M, A4[1] - 38, 18, bold, rgb(1, 1, 1)); drawLine(page, `${ins.title} · ${ins.date} · ${siteName(ins.site) || '사업장 미지정'}`, M, A4[1] - 56, 9, reg, rgb(0.86, 0.9, 0.96)); y = A4[1] - 80;
  const sec = (t, rows, h) => { drawLine(page, t, M, y - 11, 11, bold, rgb(0.06, 0.16, 0.36)); y -= 16; const r = boxText(page, reg, rows.length ? rows : ['-'], { x: M + 6, y, w: A4[0] - 2 * M - 6, h, size: 9, color: rgb(0.1, 0.12, 0.2) }); y -= r.used + 8; };
  // 핵심 숫자(기록된 값만)
  const kpi = [['사진', photos.length], ['위험요인', all.length], ['긴급 확인 권장', all.filter((h) => h.priority === 'urgent').length], ['우선 개선 검토', all.filter((h) => h.priority === 'high').length], ['개선조치 등록', actions.length], ['조치 완료', actions.filter((a) => a.stored === '완료').length], ['기한 초과', actions.filter((a) => a.overdue).length]];
  const kw = (A4[0] - 2 * M) / kpi.length;
  kpi.forEach(([l, v], i) => { const x = M + i * kw; page.drawRectangle({ x: x + 2, y: y - 46, width: kw - 4, height: 44, color: rgb(0.93, 0.95, 0.98) }); drawLine(page, String(v), x + 8, y - 24, 16, bold, rgb(0.06, 0.16, 0.36)); drawLine(page, l, x + 8, y - 40, 7.5, reg, rgb(0.3, 0.32, 0.4)); });
  y -= 56;
  const reviewed = photos.filter((p) => p.state === '사용자 검토 완료').length;
  drawLine(page, `담당자 검토 완료 사진 ${reviewed}/${photos.length}장. ${OUTPUT_NOTICE}`.slice(0, 120), M, y - 8, 7.5, reg, rgb(0.55, 0.35, 0.05)); y -= 16;
  sec('긴급 확인 권장(상위 5건)', all.filter((h) => h.priority === 'urgent').slice(0, 5).map((h) => `사진 ${h.photoNo}-${h.no} ${h.name}${h.improvement ? ` → ${h.improvement}` : ''}`), 80);
  const byCat = {}; for (const h of all) byCat[h.category] = (byCat[h.category] || 0) + 1;
  sec('위험유형 상위 5', Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, n]) => `${c} ${n}건`), 70);
  sec('개선조치 현황', [...new Set(actions.map((a) => a.state))].map((s) => `${s} ${actions.filter((a) => a.state === s).length}건`).concat(actions.filter((a) => a.overdue).slice(0, 3).map((a) => `기한 초과: ${a.inspectNo} ${a.title} (${a.dueAt})`)), 80);
  sec('종합의견(담당자 작성)', ins.opinion ? String(ins.opinion).split('\n') : ['담당자 종합의견 미작성'], 110);
  sec('후속관리 계획', ins.followPlan ? String(ins.followPlan).split('\n') : ['미작성'], 70);
  drawLine(page, '보고: ________   검토: ________ (서명은 담당자가 직접 기재)', M, M, 8.5, reg, rgb(0.3, 0.32, 0.4));
  return Buffer.from(await pdf.save());
}

// ───────── 7-L 회의자료(PPTX) ─────────
async function meetingPptx(ins, photos, images, actions) {
  const P = libs().pptxgen; const p = new P(); p.layout = 'LAYOUT_16x9'; p.title = `${ins.title} 회의자료`; const F = 'Noto Sans KR';
  const all = photos.flatMap((ph, i) => (ph.hazards || []).map((h) => ({ ...h, photoNo: i + 1 })));
  const title = (s, t) => s.addText(t, { x: 0.3, y: 0.15, w: 9.4, h: 0.5, fontFace: F, fontSize: 18, bold: true, color: '0F2A5C' });
  const bullets = (s, rows, o = {}) => s.addText((rows.length ? rows : ['-']).slice(0, 12).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: 0.4, y: 0.8, w: 9.2, h: 4.6, fontFace: F, fontSize: 12, color: '1D2939', valign: 'top', fit: 'shrink', ...o });
  let s = p.addSlide(); s.background = { color: '0F2A5C' };
  s.addText('현장점검 회의자료', { x: 0.6, y: 1.5, w: 8.8, h: 0.8, fontFace: F, fontSize: 30, bold: true, color: 'FFFFFF' });
  s.addText(`${ins.title}\n${ins.date} · ${siteName(ins.site) || '사업장 미지정'}`, { x: 0.6, y: 2.4, w: 8.8, h: 1, fontFace: F, fontSize: 15, color: 'DCE6F5' });
  s.addText(OUTPUT_NOTICE, { x: 0.6, y: 4.8, w: 8.8, h: 0.4, fontFace: F, fontSize: 9, color: 'F5C26B' });
  s = p.addSlide(); title(s, '안건'); bullets(s, ['점검 개요와 주요 결과', '긴급 확인 권장사항', '위험유형별 현황', '사진별 주요 위험요인', '개선조치 진행 현황', '논의·결정 사항(회의 중 작성)']);
  s = p.addSlide(); title(s, '점검 개요'); bullets(s, [`점검일 ${ins.date} · ${ins.type}`, `장소: ${[siteName(ins.site), ins.area, ins.equipment].filter(Boolean).join(' / ') || '-'}`, `점검자: ${ins.inspector || userName(ins.owner) || '-'}`, `사진 ${photos.length}장 · 위험요인 ${all.length}건 · 담당자 검토 완료 ${photos.filter((x) => x.state === '사용자 검토 완료').length}장`]);
  const byCat = {}; for (const h of all) byCat[h.category] = (byCat[h.category] || 0) + 1;
  s = p.addSlide(); title(s, '위험유형별 현황');
  const rows = [[{ text: '위험 항목', options: { bold: true, fill: { color: 'EEF2F8' } } }, { text: '건수', options: { bold: true, fill: { color: 'EEF2F8' } } }], ...Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c, n]) => [c, String(n)])];
  s.addTable(rows, { x: 0.5, y: 0.85, w: 6, colW: [4.8, 1.2], fontFace: F, fontSize: 11, border: { type: 'solid', color: 'CFD4DC', pt: 0.5 } });
  s = p.addSlide(); title(s, '긴급 확인 권장사항'); bullets(s, all.filter((h) => h.priority === 'urgent').map((h) => `사진 ${h.photoNo}-${h.no} ${h.name}${h.improvement ? ` → ${h.improvement}` : ''}`));
  // 긴급·우선 위험요인이 있는 사진 최대 8장
  photos.map((ph, i) => ({ ph, i })).filter(({ ph }) => (ph.hazards || []).some((h) => ['urgent', 'high'].includes(h.priority))).slice(0, 8).forEach(({ ph, i }) => {
    s = p.addSlide(); title(s, `사진 ${i + 1}. ${ph.name}`); const img = images[i];
    if (img) { const f = fitBox(img.size.w, img.size.h, 5.4, 4.5); s.addImage({ data: `image/jpeg;base64,${img.jpg.toString('base64')}`, x: 0.3 + (5.4 - f.w) / 2, y: 0.8, w: f.w, h: f.h }); }
    s.addText((ph.hazards || []).slice(0, 8).map((h) => ({ text: `${h.no}. [${PRIORITY[h.priority]?.label || '판단 불가'}] ${h.name}`, options: { breakLine: true } })), { x: 5.9, y: 0.8, w: 3.8, h: 4.5, fontFace: F, fontSize: 10, color: '1D2939', valign: 'top', fit: 'shrink' });
  });
  s = p.addSlide(); title(s, '개선조치 진행 현황');
  const ar = [['번호', '조치 내용', '담당', '기한', '상태'].map((t) => ({ text: t, options: { bold: true, fill: { color: 'EEF2F8' } } })), ...actions.slice(0, 10).map((a) => [a.inspectNo, a.title.replace(/^\[현장점검\]\s*/, ''), a.assigneeName || '-', a.dueAt || '-', a.state])];
  if (actions.length) s.addTable(ar, { x: 0.3, y: 0.8, w: 9.4, colW: [1.4, 4.2, 1.3, 1.2, 1.3], fontFace: F, fontSize: 9, border: { type: 'solid', color: 'CFD4DC', pt: 0.5 } });
  else bullets(s, ['등록된 개선조치가 없습니다.']);
  if (actions.length > 10) s.addText(`외 ${actions.length - 10}건은 개선조치 관리대장(Excel) 참고`, { x: 0.3, y: 5.2, w: 9, h: 0.3, fontFace: F, fontSize: 8, color: '667085' });
  s = p.addSlide(); title(s, '논의·결정 사항'); bullets(s, ['(회의 중 작성)', '', '', ''], { fontSize: 14 });
  return Buffer.from(await p.write({ outputType: 'nodebuffer' }));
}

// ───────── Excel ─────────
async function xlsxOf(sheets) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
  for (const { name, note, cols, rows } of sheets) {
    const ws = wb.addWorksheet(name.slice(0, 31));
    ws.addRow([note]).font = { italic: true, color: { argb: 'FF8A5A00' } }; ws.mergeCells(1, 1, 1, cols.length);
    const hr = ws.addRow(cols.map((c) => c[0])); hr.font = { bold: true }; hr.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } }; c.border = { bottom: { style: 'thin' } }; });
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c[1]; ws.getColumn(i + 1).alignment = { wrapText: true, vertical: 'top' }; });
    for (const r of rows) ws.addRow(r);
    ws.views = [{ state: 'frozen', ySplit: 2 }]; ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: cols.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const findingsRows = (photos, actByHid) => photos.flatMap((ph, i) => (ph.hazards || []).map((h) => { const a = actByHid.get(h.hid); return [
  `${i + 1}-${h.no}`, ph.name, h.name, h.category, PRIORITY[h.priority]?.label || '판단 불가', h.fact || '', [h.accidentType, h.scenario].filter(Boolean).join(' — '), h.improvement || '',
  (h.fieldChecks || []).join(' · '), h.located ? '표시됨' : '위치 미확정', h.source === 'user' ? '사용자 추가' : h.edited ? 'AI 초안(사용자 수정)' : 'AI 초안', h.review || '미검토', reviewMark(ph), a?.inspectNo || '', a?.state || '미등록']; }));
const FINDING_COLS = [['번호(사진-표시)', 12], ['사진', 18], ['위험요인', 28], ['항목', 18], ['점검 우선순위', 14], ['사진상 사실', 30], ['예상 사고', 28], ['개선 권장', 30], ['현장 확인', 28], ['위치', 10], ['결과 구분', 16], ['위험부위 검토', 12], ['사진 검토', 16], ['개선조치 번호', 16], ['처리상태', 12]];
const ledgerRows = (actions, insById = new Map()) => actions.map((a) => { const i = insById.get(a.inspectId); return [
  a.inspectNo, i?.date || '', a.siteName || '', [i?.process, i?.equipment].filter(Boolean).join(' / '), a.details.split('\n')[0]?.replace(/^발견사항:\s*/, '') || '', (a.details.match(/권장 개선방향:\s*(.*)/) || [])[1] || '',
  a.assigneeName || '', a.priority, a.dueAt, a.state, a.result, a.photos.length, a.reviewNote, a.finalAt, a.code, `/inspect/${a.inspectId}?photo=${a.inspectPhoto}`]; });
const LEDGER_COLS = [['지적사항 번호', 16], ['점검일', 11], ['사업장', 14], ['공정·설비', 16], ['발견사항', 30], ['권장 개선방향', 30], ['담당자', 10], ['중요도', 8], ['개선 예정일', 11], ['진행상태', 12], ['조치결과', 28], ['완료사진(장)', 9], ['검토결과', 24], ['완료 확인일', 11], ['업무 관리번호', 16], ['원본 사진(화면 경로)', 30]];
const LEDGER_NOTE = '개선조치 관리대장 — 처리상태·완료 확인은 담당자가 기록한 값입니다. 기한 초과는 오늘(한국 시간) 기준 계산입니다.';
const tableHtml = (cols, rows) => `<table><thead><tr>${cols.map((c) => `<th>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// ───────── 라우트 ─────────
export function registerInspect4Routes(app, { wrap }) {
  const writer = (req, res, next) => (req.user?.role === 'viewer' ? res.status(403).json({ error: '조회 전용 사용자는 변경할 수 없습니다.' }) : next());
  const staffEditor = (req, res, next) => (['admin', 'user'].includes(req.user?.role) ? next() : res.status(403).json({ error: '본사 담당자만 등록할 수 있습니다.' }));

  // 7-M 개선조치 목록(점검 하나 또는 전체). 사업장 계정은 자기 사업장 업무만(canSee)
  app.get('/api/inspect/actions', wrap(async (req, res) => {
    const today = kstToday(); let list = actionTasks(req.user, req.query.inspectionId ? String(req.query.inspectionId) : '').map((r) => actionOut(r, today));
    if (req.query.state) list = list.filter((a) => a.state === req.query.state);
    if (req.query.site) list = list.filter((a) => Number(a.site) === Number(req.query.site));
    list.sort((a, b) => (a.dueAt || '9999').localeCompare(b.dueAt || '9999'));
    const counts = Object.fromEntries([...ACTION_STORED, '기한 초과'].map((s) => [s, list.filter((a) => a.state === s).length]));
    res.json({ actions: list.slice(0, 500), counts, stale: list.filter((a) => a.stale).length, states: [...ACTION_STORED, '기한 초과'] });
  }));
  app.get('/api/inspect/actions/export', wrap(async (req, res) => {
    const list = actionTasks(req.user, req.query.inspectionId ? String(req.query.inspectionId) : '').map((r) => actionOut(r));
    const insById = new Map((await INS().get()).docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
    send(res, await xlsxOf([{ name: '개선조치 관리대장', note: LEDGER_NOTE, cols: LEDGER_COLS, rows: ledgerRows(list, insById) }]), 'xlsx', `개선조치_관리대장_${kstToday()}`);
  }));
  // 처리상태 변경: 사업장 담당자는 조치 예정·진행·완료 확인 요청까지, 완료·보완 필요·해당 없음은 본사 담당자
  app.post('/api/inspect/actions/:tid/state', writer, wrap(async (req, res) => {
    const r = getRecord(Number(req.params.tid));
    if (!r || r.deletedAt || r.type !== 'task' || !r.data.inspectId || !canSee(req.user, r)) throw err(404, '개선조치를 찾을 수 없습니다.');
    const st = String(req.body?.state || ''); const site = isSiteUser(req.user);
    if (!ACTION_STORED.includes(st)) throw err(400, '처리상태가 올바르지 않습니다.');
    if (site && !ACTION_SITE_STATES.includes(st)) throw err(403, `사업장 담당자는 ${ACTION_SITE_STATES.join('·')}만 선택할 수 있습니다. 완료 확인은 본사 담당자가 합니다.`);
    if (st === '완료 확인 요청' && !donePhotos(r.id).length && !str(req.body?.result, 10) && !r.data.result) throw err(409, '완료 확인 요청 전에 완료사진을 올리거나 조치결과를 적어 주세요.');
    if (st === '완료' && !donePhotos(r.id).length && !(req.body?.noPhoto === true)) throw err(409, '완료사진이 없습니다. 사진 없이 완료하려면 사유를 검토결과에 적고 다시 확인해 주세요.');
    const today = kstToday(); const patch = { actionState: st, status: ACTION_TO_TASK[st] };
    if ('result' in (req.body || {})) patch.result = str(req.body.result, 2000);
    if (req.body?.note) patch.reviewNote = [r.data.reviewNote, `${today} ${st}: ${str(req.body.note, 500)}`].filter(Boolean).join('\n').slice(-3000);
    if (st === '완료') { patch.doneAt = r.data.doneAt || today; patch.finalBy = req.user.uid; patch.finalAt = today; patch.progress = 100; }
    if (st === '조치 진행' && !r.data.startAt) patch.startAt = today;
    updateRecord(r.id, patch, { userId: req.user.uid, action: 'inspect-action' }); await commit();
    res.json({ action: actionOut(getRecord(r.id)) });
  }));
  // 완료사진(개선 후) 등록 — 업무 첨부파일로 저장(기존 첨부 화면에서도 보임). 위치정보 등 메타데이터 제거
  app.post('/api/inspect/actions/:tid/photo', writer, upload.single('file'), wrap(async (req, res) => {
    const r = getRecord(Number(req.params.tid));
    if (!r || r.deletedAt || r.type !== 'task' || !r.data.inspectId || !canSee(req.user, r)) throw err(404, '개선조치를 찾을 수 없습니다.');
    const buf0 = req.file?.buffer; if (!isJpeg(buf0)) throw err(400, 'JPEG 사진만 올릴 수 있습니다(화면에서 자동 변환).');
    if (donePhotos(r.id).length >= 10) throw err(409, '완료사진은 10장까지 올릴 수 있습니다.');
    const buf = stripJpegMeta(buf0); const id = await allocId(); const path = `files/${r.id}/${id}-${crypto.randomBytes(6).toString('hex')}`;
    await fbucket().file(path).save(buf, { contentType: 'image/jpeg', resumable: false });
    putFile({ id, record_id: r.id, original_name: `완료사진-${r.data.inspectNo || r.code}-${donePhotos(r.id).length + 1}.jpg`, storage_path: path, mime: 'image/jpeg', size: buf.length, uploaded_by: req.user.uid, uploaded_at: now(), role: 'done-photo' });
    addHistory(r.id, req.user.uid, 'inspect-done-photo', [{ field: '_file', from: '', to: String(id) }]); await commit();
    res.json({ action: actionOut(getRecord(r.id)) });
  }));

  // 7-L 기간 결과물(사업장별 요약·위험유형별 통계) — 볼 수 있는 점검만
  app.get('/api/inspect/outputs/:kind', wrap(async (req, res) => {
    const kind = req.params.kind; const def = OUTPUT_KINDS[kind]; if (!def?.period) throw err(404, '결과물 종류가 없습니다.');
    const fmt = def.formats.includes(req.query.format) ? req.query.format : def.formats[0];
    const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : ''; const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : '';
    const ins = (await INS().get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deletedAt && canSeeInspection(req.user, x) && (!from || x.date >= from) && (!to || x.date <= to))
      .map((x) => ({ ...x, siteName: siteName(x.site) }));
    const ids = new Set(ins.map((x) => x.id));
    const photos = (await PH().get()).docs.map((d) => d.data()).filter((p) => !p.deletedAt && ids.has(p.inspectionId) && p.state !== '분석 제외');
    const st = periodStats(ins, photos); const period = `${from || '처음'} ~ ${to || kstToday()}`;
    const note = `${def.label} (${period}) — 볼 수 있는 점검 ${ins.length}건 기준. 위험 수준은 점검 우선순위이며 AI 초안이 포함될 수 있습니다(담당자 검토 사진 수 별도 표시).`;
    const sheet = kind === 'site'
      ? { name: '사업장별 요약', note, cols: [['사업장', 18], ['점검(건)', 9], ['사진(장)', 9], ['담당자 검토 사진', 12], ['위험요인(건)', 11], ['긴급 확인 권장', 12], ['우선 개선 검토', 12]], rows: st.sites.map((s) => [s.site, s.inspections, s.photos, s.reviewed, s.hazards, s.urgent, s.high]) }
      : { name: '위험유형별 통계', note, cols: [['위험 항목', 22], ['합계', 8], ...PRIORITY_KEYS.map((k) => [PRIORITY[k].label, 12]), ['발생 사업장', 28]], rows: st.categories.map((c) => [c.category, c.total, ...PRIORITY_KEYS.map((k) => c[k] || 0), c.sites.join(', ')]) };
    if (fmt === 'xlsx') return send(res, await xlsxOf([sheet]), 'xlsx', `${def.label}_${kstToday()}`);
    const max = Math.max(1, ...sheet.rows.map((r) => Number(r[kind === 'site' ? 4 : 1]) || 0));
    const bars = sheet.rows.map((r) => [r[0], Number(r[kind === 'site' ? 4 : 1]) || 0]);
    const body = `<h1>${esc(def.label)}</h1><div>${esc(period)}</div><p class="note">${esc(note)}</p>${tableHtml(sheet.cols, sheet.rows)}
      <h2>${kind === 'site' ? '사업장별 위험요인 건수' : '항목별 건수'}</h2><table><tbody>${bars.map(([l, v]) => `<tr><td style="width:30%">${esc(l)}</td><td><span class="bar" style="width:${Math.round((v / max) * 70)}%"></span> ${v}</td></tr>`).join('')}</tbody></table>`;
    return send(res, Buffer.from(htmlDoc(def.label, body)), 'html', `${def.label}_${kstToday()}`);
  }));

  // 7-J 근거 연결: 위험요인별 등록 자료 후보·담당자가 연결한 근거
  app.get('/api/inspect/:id/evidence', wrap(async (req, res) => {
    const ins = await loadIns(req.user, req.params.id); const pool = evidencePool(req.user); const byId = new Map(pool.map((r) => [r.id, r]));
    const photos = await photosOf(ins); const out = [];
    for (let i = 0; i < photos.length; i++) {
      const ph = canEdit(req.user, ins) ? await ensureHids(photos[i]) : photos[i];
      for (const h of ph.hazards || []) {
        const pinned = (h.refs || []).map((id) => byId.get(id)).filter(Boolean).map((r) => evidenceOut(r));
        const pinnedIds = new Set(pinned.map((e) => e.id));
        const cands = matchEvidence(h, pool, { industry: ins.industry }).filter((x) => !pinnedIds.has(x.rec.id)).map((x) => evidenceOut(x.rec, x.matched));
        out.push({ photoId: ph.id, photoNo: i + 1, photoName: ph.name, hid: h.hid || '', no: h.no, name: h.name, category: h.category, priority: h.priority, fieldChecks: h.fieldChecks || [], pinned, candidates: cands, aiNote: h.source === 'user' ? '사용자 작성' : 'AI 초안' });
      }
    }
    res.json({ notice: EVIDENCE_NOTICE, hazards: out, poolSize: pool.length, canEdit: canEdit(req.user, ins) });
  }));
  app.put('/api/inspect/photos/:pid/refs', writer, wrap(async (req, res) => {
    const { ph: ph0 } = await loadPhoto(req.user, req.params.pid, { edit: true }); const ph = await ensureHids(ph0);
    const hid = String(req.body?.hid || ''); const hz = ph.hazards || []; const k = hz.findIndex((h) => h.hid === hid);
    if (k < 0) throw err(404, '위험부위를 찾을 수 없습니다.');
    const refs = [...new Set((Array.isArray(req.body?.refs) ? req.body.refs : []).map(Number))].filter((id) => { const r = getRecord(id); return r && !r.deletedAt && EVIDENCE_TYPES.includes(r.type) && canSee(req.user, r); }).slice(0, 12);
    const hazards = hz.map((h, i) => (i === k ? { ...h, refs } : h));
    await PH().doc(ph.id).set({ hazards, updatedAt: now(), history: [...(ph.history || []), { at: now(), by: req.user.uid, act: '근거 연결', n: refs.length }] }, { merge: true });
    res.json({ hid, refs });
  }));

  // 7-K 위험성평가 초안: 선택한 위험요인으로 기존 위험성평가 작업표(ra) 생성 — 빈도·강도는 비움
  app.post('/api/inspect/:id/ra-draft', staffEditor, wrap(async (req, res) => {
    const ins = await loadIns(req.user, req.params.id); const kind = RA_DRAFT_KINDS.includes(req.body?.kind) ? req.body.kind : '수시 위험성평가';
    const want = new Set((Array.isArray(req.body?.hids) ? req.body.hids : []).map(String)); const photos = await photosOf(ins);
    const pool = evidencePool(req.user); const byId = new Map(pool.map((r) => [r.id, r])); const rows = []; const used = []; let mock = false;
    for (let i = 0; i < photos.length; i++) {
      const ph = photos[i];
      for (const h of ph.hazards || []) {
        if (h.priority === 'good' || (want.size && !want.has(h.hid))) continue;
        const ev = (h.refs || []).map((id) => byId.get(id)).filter(Boolean).map((r) => evidenceOut(r));
        rows.push({ id: crypto.randomBytes(4).toString('hex'), ...raRowOf(h, { photoNo: i + 1, ins, evidence: ev }) }); used.push(`${i + 1}-${h.no}`); if (ph.analysis?.mock) mock = true;
      }
    }
    if (!rows.length) throw err(409, '위험성평가 초안에 넣을 위험요인이 없습니다(양호 확인 항목 제외).');
    const year = Number(ins.date.slice(0, 4));
    const data = {
      title: `[사진점검 초안] ${ins.title} — ${kind}`, section: RA_SECTION_OF(kind), year, site: ins.site || null, industries: ins.industry ? [ins.industry] : [],
      // 평가 방법·척도·등급 기준은 사내 기본 기준(관리자 설정)을 그대로 쓴다(없으면 작업표 기본값)
      raKind: RA_KIND_MAP[kind] || kind, raMethod: getSettings().raDefaults?.method || undefined, freqMax: getSettings().raDefaults?.freqMax || undefined, sevMax: getSettings().raDefaults?.sevMax || undefined, bands: getSettings().raDefaults?.bands || undefined, evalDate: '', participants: '', shareMethod: '', evidence: '',
      content: [`AI 현장점검 '${ins.title}'(${ins.date})의 사진 위험요인 ${rows.length}건으로 만든 초안입니다.`, `부서: ${str(req.body?.dept, 60) || '(담당자 입력)'} · 평가 유형: ${kind}`, `근거 사진: ${used.join(', ')} (화면 경로 /inspect/${ins.id})`, RA_DRAFT_NOTICE].join('\n'),
      analysis: '', reviewFlag: true, sheetRows: rows,
    };
    for (const k of ['raMethod', 'freqMax', 'sevMax', 'bands']) if (data[k] === undefined) delete data[k];
    const rec = await createRecord('ra', data, { userId: req.user.uid, demo: mock || !!ins.demo });
    addHistory(rec.id, req.user.uid, 'inspect-ra-draft', [{ field: '_from', from: '', to: ins.id }]); await commit();
    const drafts = [...(ins.raDrafts || []), { id: rec.id, code: getRecord(rec.id)?.code || rec.code, kind, rows: rows.length, at: now(), by: req.user.uid }].slice(-20);
    await INS().doc(ins.id).set({ raDrafts: drafts }, { merge: true });
    res.json({ record: { id: rec.id, code: getRecord(rec.id)?.code || rec.code }, rows: rows.length, notice: RA_DRAFT_NOTICE, xlsx: `/api/ra/${rec.id}/export?format=xlsx`, pptx: `/api/ra/${rec.id}/export?format=pptx` });
  }));

  // 7-M 개선조치 등록: 위험부위별로 기존 업무(task)를 만든다(같은 위험부위는 한 번만)
  app.post('/api/inspect/:id/actions', staffEditor, wrap(async (req, res) => {
    const ins = await loadIns(req.user, req.params.id); const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
    if (!items.length) throw err(400, '등록할 위험요인을 선택해 주세요.');
    const photos = await photosOf(ins, { excluded: true }); const byPhoto = new Map(photos.map((p, i) => [p.id, { p, no: i + 1 }]));
    const existing = new Map(actionTasks(req.user, ins.id).map((r) => [r.data.inspectHid, r]));
    let seq = allRecords({ type: 'task', includeDeleted: true }).filter((r) => r.data.inspectId === ins.id).length;
    const created = []; const skipped = [];
    for (const it of items) {
      const hit = byPhoto.get(String(it.photoId)); if (!hit) { skipped.push({ hid: it.hid, why: '사진 없음' }); continue; }
      const ph = await ensureHids(hit.p); hit.p = ph; const h = (ph.hazards || []).find((x) => x.hid === String(it.hid));
      if (!h) { skipped.push({ hid: it.hid, why: '위험부위 없음' }); continue; }
      if (existing.has(h.hid)) { skipped.push({ hid: h.hid, why: '이미 등록됨', id: existing.get(h.hid).id }); continue; }
      const assignee = it.assignee && cachedUsers().some((u) => u.uid === it.assignee) ? String(it.assignee) : null;
      seq += 1; const inspectNo = `IN${ins.date.replace(/-/g, '').slice(2)}-${ins.id.slice(-4).toUpperCase()}-${String(seq).padStart(2, '0')}`;
      const rec = await createRecord('task', {
        title: `[현장점검] ${h.name}`.slice(0, 120), taskType: '현장 적용 검토', workKind: ins.type === '특별점검' ? '특별 안전점검' : '설비 개선',
        priority: PRIORITY_TO_TASK[it.priority] || PRIORITY_TO_TASK[h.priority] || '일반', cause: `AI 현장점검 '${ins.title}'(${ins.date}) 사진 ${hit.no}번 위험부위 ${h.no}`,
        foundAt: ins.date, assignee, site: ins.site || null, industries: ins.industry ? [ins.industry] : [], dueAt: /^\d{4}-\d{2}-\d{2}$/.test(it.dueAt || '') ? it.dueAt : '',
        status: '미착수', actionState: '신규', inspectNo, inspectId: ins.id, inspectPhoto: ph.id, inspectHid: h.hid,
        details: [`발견사항: ${h.fact || h.name}`, `권장 개선방향: ${h.improvement || '(담당자 검토)'}`, (h.fieldChecks || []).length ? `현장 확인: ${h.fieldChecks.join(' · ')}` : '', `구분: ${h.source === 'user' ? '사용자 작성' : 'AI 초안'} · 점검 우선순위 ${priorityLabel(h.priority)}(위험성평가 점수 아님)`].filter(Boolean).join('\n'),
        needDocs: '조치 후 완료사진, 조치결과', memo: `원본 사진·위험부위 표시본: /inspect/${ins.id}?photo=${ph.id}`,
      }, { userId: req.user.uid, demo: !!ph.analysis?.mock || !!ins.demo });
      addHistory(rec.id, req.user.uid, 'inspect-action', [{ field: '_from', from: '', to: `${ins.id}/${ph.id}/${h.hid}` }]);
      created.push(rec.id); existing.set(h.hid, rec);
    }
    await commit();
    res.json({ created: created.map((id) => actionOut(getRecord(id))), skipped });
  }));

  // 7-L 점검별 결과물
  app.get('/api/inspect/:id/output/:kind', wrap(async (req, res) => {
    const ins = await loadIns(req.user, req.params.id); const kind = req.params.kind; const def = OUTPUT_KINDS[kind];
    if (!def || def.period) throw err(404, '결과물 종류가 없습니다.');
    const fmt = def.formats.includes(req.query.format) ? req.query.format : def.formats[0];
    let photos = await photosOf(ins); if (!photos.length && !['ledger'].includes(kind)) throw err(409, '결과물에 넣을 사진이 없습니다.');
    const actions = actionTasks(req.user, ins.id).map((r) => actionOut(r)); const actByHid = new Map(actions.map((a) => [a.inspectHid, a]));
    const pool = evidencePool(req.user); const evMap = new Map(pool.map((r) => [r.id, evidenceOut(r)]));
    const title = kind === 'special' ? '특별점검 결과보고서' : def.label; const fname = `${ins.title}-${title}`;
    if (kind === 'findings') {
      const rows = findingsRows(photos, actByHid);
      if (fmt === 'xlsx') return send(res, await xlsxOf([{ name: '지적사항 목록', note: `${ins.title}(${ins.date}) 지적사항 — ${OUTPUT_NOTICE}`, cols: FINDING_COLS, rows }]), 'xlsx', fname);
      return send(res, Buffer.from(htmlDoc(title, `<h1>${esc(title)}</h1><div>${esc(ins.title)} · ${esc(ins.date)}</div><p class="note">${esc(OUTPUT_NOTICE)}</p>${tableHtml(FINDING_COLS, rows)}`, { landscape: true })), 'html', fname);
    }
    if (kind === 'ledger') {
      const rows = ledgerRows(actions, new Map([[ins.id, ins]]));
      if (fmt === 'xlsx') return send(res, await xlsxOf([{ name: '개선조치 관리대장', note: LEDGER_NOTE, cols: LEDGER_COLS, rows }]), 'xlsx', fname);
      return send(res, Buffer.from(htmlDoc(title, `<h1>${esc(title)}</h1><div>${esc(ins.title)} · ${esc(ins.date)}</div><p class="note">${esc(LEDGER_NOTE)}</p>${tableHtml(LEDGER_COLS.slice(0, 15), rows.map((r) => r.slice(0, 15)))}`, { landscape: true })), 'html', fname);
    }
    if (kind === 'exec' && fmt === 'pdf') return send(res, await execPdf(ins, photos, actions), 'pdf', fname);
    // 사진이 들어가는 결과물은 보고서와 같이 20장씩 나눈다(응답 크기 한도 대비)
    const parts = Math.ceil(photos.length / REPORT_PART); const part = Math.min(parts, Math.max(1, Number(req.query.part) || 1));
    if (parts > 1 && kind !== 'exec') { const first = (part - 1) * REPORT_PART; photos = photos.slice(first, first + REPORT_PART); ins.partLabel = `${part}/${parts}부 · 사진 ${first + 1}~${first + photos.length}번`; }
    res.set({ 'X-Report-Parts': String(kind === 'exec' ? 1 : parts), 'X-Report-Part': String(part), 'Access-Control-Expose-Headers': 'X-Report-Parts, X-Report-Part' });
    const suffix = parts > 1 && kind !== 'exec' ? `-${part}of${parts}` : '';
    const small = kind === 'request' || (kind === 'sheet' && Number(req.query.per) >= 4);
    const images = []; for (const ph of photos) images.push(await annotated(ph, small ? 'small' : 'report').catch(() => null));
    const firstNo = (part - 1) * REPORT_PART;
    if (kind === 'report' || kind === 'special') {
      const summary = summaryOf(ins, photos, actions);
      if (fmt === 'html') return send(res, Buffer.from(reportHtml(ins, photos, images, summary, title)), 'html', fname + suffix);
      const buf = fmt === 'pptx' ? await buildReportPptx(ins, photos, images, { title, summary }) : await buildReportPdf(ins, photos, images, { title, summary });
      return send(res, buf, fmt, fname + suffix);
    }
    if (kind === 'sheet') {
      const per = SHEET_PER.includes(Number(req.query.per)) ? Number(req.query.per) : 2;
      let paper = SHEET_PAPERS[req.query.layout] ? req.query.layout : fmt === 'pptx' ? 'ppt169' : 'a4p'; if (fmt === 'pptx' && !SHEET_PAPERS[paper].in) paper = 'ppt169';
      const infos = photos.map((ph, i) => photoInfo(ph, firstNo + i, ins, evMap, actByHid));
      const opts = { paper, per }; const nm = `${fname}-${SHEET_PAPERS[paper].label.replace(/\s/g, '')}-${per}장${suffix}`;
      if (fmt === 'html') return send(res, Buffer.from(sheetHtml(ins, images, infos, opts)), 'html', nm);
      return send(res, fmt === 'pptx' ? await sheetPptx(ins, photos, images, infos, opts) : await sheetPdf(ins, photos, images, infos, opts), fmt, nm);
    }
    if (kind === 'request') {
      if (fmt === 'html') {
        const body = photos.flatMap((ph, i) => (ph.hazards || []).filter((h) => h.priority !== 'good').map((h) => { const a = actByHid.get(h.hid); return `<section class="page"><h1>위험요인 개선요청서</h1><p class="note">${esc(reviewMark(ph))} — ${esc(OUTPUT_NOTICE)}</p>
          <table><tbody><tr><th style="width:22%">요청번호</th><td>${esc(a?.inspectNo || '미등록')}</td></tr><tr><th>점검</th><td>${esc(ins.title)} (${esc(ins.date)})</td></tr><tr><th>위험요인</th><td>[${esc(PRIORITY[h.priority]?.label || '판단 불가')}] 사진 ${firstNo + i + 1}-${h.no} ${esc(h.name)}</td></tr>
          <tr><th>발견사항</th><td>${esc(h.fact || '-')}</td></tr><tr><th>권장 개선방향</th><td>${esc(h.improvement || '-')}</td></tr><tr><th>현장 확인 필요</th><td>${esc((h.fieldChecks || []).join(' · ') || '-')}</td></tr>
          <tr><th>담당자·기한</th><td>${esc(a?.assigneeName || '________')} · ${esc(a?.dueAt || '________')}</td></tr><tr><th>조치결과 회신</th><td style="height:120px"></td></tr></tbody></table>
          ${images[i] ? `<img src="${dataUri(images[i])}" style="max-width:100%;max-height:340px;margin-top:6px" alt="사진">` : ''}<p>요청: ________ 조치: ________ 확인: ________ (서명은 담당자가 직접 기재)</p></section>`; })).join('');
        return send(res, Buffer.from(htmlDoc(title, body || '<p>개선 요청할 위험요인이 없습니다.</p>')), 'html', fname + suffix);
      }
      return send(res, await requestPdf(ins, photos, images, actByHid, evMap), 'pdf', fname + suffix);
    }
    if (kind === 'exec') {
      const sm = summaryOf(ins, photos, actions);
      return send(res, Buffer.from(htmlDoc(title, `<h1>${esc(title)}</h1><div>${esc(ins.title)} · ${esc(ins.date)}</div><p class="note">${esc(OUTPUT_NOTICE)}</p>${sm.map(([h, rows]) => `<h2>${esc(h)}</h2>${ul(rows.slice(0, 6))}`).join('')}`)), 'html', fname);
    }
    if (kind === 'meeting') {
      if (fmt === 'html') { const sm = summaryOf(ins, photos, actions); return send(res, Buffer.from(reportHtml(ins, photos, images, sm, title)), 'html', fname + suffix); }
      return send(res, await meetingPptx(ins, photos, images, actions), 'pptx', fname + suffix);
    }
    throw err(404, '결과물 종류가 없습니다.');
  }));
}

// 7단계 5차(교육·사례)에서 같은 출력 도구를 재사용
export { esc, userName, siteName, kstDateTime, send, photosOf, ensureHids, evidencePool, actionTasks, actionOut, pdfKit, boxText, fitBox, htmlDoc, ul, dataUri, xlsxOf, tableHtml };
