// 7.5단계 5차 결과물 공통 렌더러: 한 가지 문서 모형(doc) → PDF · PPTX · 인쇄용 HTML · Excel · 비교 이미지
// doc = { title, badge, notice, layout(LAYOUTS 키) | size{w,h}, sections: [...] }
// 구획(section) 종류
//   { t: 'lines', h, lines: [] }              제목과 줄글
//   { t: 'kpis', h, items: [{ label, value, detail }] }  요약 수치(값은 서버 집계)
//   { t: 'table', h, cols: [[이름, 폭 비율]], rows: [[]], empty }
//   { t: 'cases', cases, per, fields: [[키, 이름]], labels }  사례 칸(왼쪽 개선 전 · 오른쪽 개선 후)
//   { t: 'slide', title, lines, img, pair: [전, 후], note, big }  한 장 화면(교육·카드뉴스·경영진 보고)
// 사진 칸은 비율을 유지해 맞추고(fitBox), 글자는 칸 안에서 줄바꿈하며 넘치면 '…'로 줄인다(잘림·겹침 방지).
import { createRequire } from 'node:module';
import { zipSync } from 'fflate';
import { libs, wrapText, renderJpg } from './inspect.js';
import { drawLine } from './ppt.js';
import { pdfKit, boxText, esc } from './inspect4.js';
import { LAYOUTS, caseGrid, cellParts, fitBox } from '../shared/improve5.js';

const lazy = createRequire(import.meta.url);
export const MIME5 = { pdf: 'application/pdf', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', html: 'text/html; charset=utf-8', zip: 'application/zip', jpg: 'image/jpeg', txt: 'text/plain; charset=utf-8' };
export const sizeOf = (doc) => doc.size || LAYOUTS[doc.layout] || LAYOUTS.A4P;
const val = (c, k) => { const v = c[k]; return Array.isArray(v) ? v.filter(Boolean).join(' / ') : v == null || v === '' ? '-' : String(v); };
const fieldLines = (c, fields) => fields.map(([k, l]) => `${l}: ${val(c, k)}`);
const HEAD = 40; const M = 28; const FOOT = 20;

// ───────── PDF ─────────
export async function toPdf(doc) {
  const { pdf, rgb, reg, bold } = await pdfKit();
  const { w: W, h: H } = sizeOf(doc); const ink = rgb(0.1, 0.12, 0.2), sub = rgb(0.4, 0.42, 0.5), navy = rgb(0.06, 0.16, 0.36), line = rgb(0.81, 0.83, 0.86);
  const cache = new Map(); const emb = async (img) => { if (!cache.has(img)) cache.set(img, await pdf.embedJpg(img.jpg)); return cache.get(img); };
  let page; let y = 0; let fresh = false; let no = 0;
  const T = (text, x, top, w, h, { size = 9, f = reg, color = ink } = {}) => boxText(page, f, text, { x, y: H - top, w, h, size, color });
  const newPage = () => {
    page = pdf.addPage([W, H]); no++; fresh = true;
    page.drawRectangle({ x: 0, y: H - HEAD, width: W, height: HEAD, color: navy });
    T(doc.title, M, 10, W - 2 * M - (doc.badge ? 170 : 0), 22, { size: 13, f: bold, color: rgb(1, 1, 1) });
    if (doc.badge) T(doc.badge, W - M - 165, 12, 165, 22, { size: 7, color: rgb(0.96, 0.76, 0.42) });
    T(doc.notice || '', M, H - 15, W - 2 * M - 40, 10, { size: 6.5, color: sub });
    drawLine(page, String(no), W - M - 10, 7, 7, reg, sub);
    y = HEAD + 14;
  };
  const need = (h) => { if (!page || y + h > H - FOOT - 4) newPage(); };
  const head = (h) => { if (!h) return; need(22); T(h, M, y, W - 2 * M, 16, { size: 11.5, f: bold, color: navy }); y += 19; fresh = false; };
  const image = async (img, box, label) => {
    page.drawRectangle({ x: box.x, y: H - box.y - box.h, width: box.w, height: box.h, borderColor: line, borderWidth: 0.6 });
    if (label) T(label, box.x, box.y - 13, box.w, 12, { size: 8, f: bold });
    if (!img) { T('사진 없음 또는 사용 제외', box.x + 6, box.y + box.h / 2 - 5, box.w - 12, 12, { size: 8, color: sub }); return; }
    const f = fitBox(img.size.w, img.size.h, box.w - 2, box.h - 2);
    page.drawImage(await emb(img), { x: box.x + 1 + f.dx, y: H - (box.y + 1 + f.dy + f.h), width: f.w, height: f.h });
  };
  newPage();
  for (const s of doc.sections) {
    if (s.t === 'lines') {
      head(s.h);
      for (const t of s.lines.length ? s.lines : ['-']) for (const l of wrapText(reg, t, 9, W - 2 * M - 8)) { need(12); T(l, M + 6, y, W - 2 * M - 8, 12); y += 12; fresh = false; }
      y += 6;
    } else if (s.t === 'kpis') {
      head(s.h); const n = Math.min(4, s.items.length || 1); const bw = (W - 2 * M - (n - 1) * 8) / n;
      for (let i = 0; i < s.items.length; i += n) {
        need(62);
        s.items.slice(i, i + n).forEach((k, j) => {
          const x = M + j * (bw + 8); page.drawRectangle({ x, y: H - y - 56, width: bw, height: 56, borderColor: line, borderWidth: 0.8 });
          T(k.label, x + 6, y + 4, bw - 12, 11, { size: 7.5, color: sub }); T(String(k.value), x + 6, y + 16, bw - 12, 20, { size: 15, f: bold, color: navy }); T(k.detail || '', x + 6, y + 37, bw - 12, 18, { size: 6.5, color: sub });
        });
        y += 64; fresh = false;
      }
    } else if (s.t === 'table') {
      head(s.h); const tot = s.cols.reduce((a, c) => a + c[1], 0); const ws = s.cols.map((c) => ((W - 2 * M) * c[1]) / tot);
      const drawRow = (cells, { b = false, fill = null } = {}) => {
        const lines = cells.map((v, i) => wrapText(b ? bold : reg, String(v ?? ''), 7.5, ws[i] - 6).slice(0, 6));
        const h = Math.max(1, ...lines.map((l) => l.length)) * 9.5 + 6; need(h); let x = M;
        cells.forEach((v, i) => { page.drawRectangle({ x, y: H - y - h, width: ws[i], height: h, borderColor: line, borderWidth: 0.5, ...(fill ? { color: fill } : {}) }); T(String(v ?? ''), x + 3, y + 3, ws[i] - 6, h - 4, { size: 7.5, f: b ? bold : reg }); x += ws[i]; });
        y += h; fresh = false; return h;
      };
      const hdr = () => drawRow(s.cols.map((c) => c[0]), { b: true, fill: rgb(0.93, 0.95, 0.97) });
      hdr();
      if (!s.rows.length) { need(14); T(s.empty || '해당 자료 없음', M + 4, y + 2, W - 2 * M, 12, { size: 8, color: sub }); y += 14; }
      for (const r of s.rows) { const before = no; const lines = r.map((v, i) => wrapText(reg, String(v ?? ''), 7.5, ws[i] - 6).slice(0, 6)); const h = Math.max(1, ...lines.map((l) => l.length)) * 9.5 + 6; need(h); if (no !== before) hdr(); drawRow(r); }
      y += 8;
    } else if (s.t === 'cases') {
      const per = [1, 2, 4].includes(s.per) ? s.per : 1;
      for (let i = 0; i < s.cases.length; i += per) {
        if (!fresh) newPage(); fresh = false;
        const cells = caseGrid(W, H, { margin: M, header: HEAD - M + 14, footer: FOOT, per });
        for (const [j, c] of s.cases.slice(i, i + per).entries()) {
          const cell = cells[j]; const parts = cellParts(cell, { photoRatio: per === 4 ? 0.5 : W > H ? 0.6 : 0.5 });
          T(c.caseTitle || c.finding || '', cell.x, cell.y - 1, cell.w, 12, { size: per === 4 ? 7.5 : 8.5, f: bold, color: navy });
          await image(c.before, { ...parts.before, y: parts.before.y + 13, h: parts.before.h - 13 }, (s.labels || ['개선 전', '개선 후'])[0]);
          await image(c.after, { ...parts.after, y: parts.after.y + 13, h: parts.after.h - 13 }, (s.labels || ['개선 전', '개선 후'])[1]);
          T(fieldLines(c, s.fields), parts.text.x, parts.text.y + 2, parts.text.w, parts.text.h - 2, { size: per === 4 ? 6.5 : per === 2 ? 7.5 : 8.5 });
        }
      }
    } else if (s.t === 'slide') {
      if (!fresh) newPage(); fresh = false;
      T(s.title || '', M, y, W - 2 * M, 22, { size: s.big ? 18 : 14, f: bold, color: navy }); let top = y + (s.big ? 28 : 24);
      const textH = s.lines?.length ? Math.min(H * 0.32, 14 + s.lines.length * 15) : 0; const noteH = s.note && doc.showNotes ? 34 : 0;
      const imgH = H - FOOT - 8 - top - textH - noteH;
      if (s.pair) { const bw = (W - 2 * M - 12) / 2; await image(s.pair[0], { x: M, y: top + 13, w: bw, h: imgH - 13 }, '개선 전'); await image(s.pair[1], { x: M + bw + 12, y: top + 13, w: bw, h: imgH - 13 }, '개선 후'); top += imgH + 4; }
      else if (s.img !== undefined) { await image(s.img, { x: M + (W - 2 * M) * 0.1, y: top, w: (W - 2 * M) * 0.8, h: imgH }); top += imgH + 4; }
      if (s.lines?.length) { T(s.lines, M, top + 2, W - 2 * M, (s.pair || s.img !== undefined ? textH : H - FOOT - top - noteH) - 4, { size: s.big ? 12 : 10.5 }); top += textH; }
      if (noteH) T(`강사 참고: ${s.note}`, M, H - FOOT - noteH, W - 2 * M, noteH - 2, { size: 7.5, color: sub });
    }
  }
  return Buffer.from(await pdf.save());
}

// ───────── PPTX(편집 가능) ─────────
export async function toPptx(doc) {
  const P = libs().pptxgen; const p = new P(); const { w: W, h: H } = sizeOf(doc); const F = 'Noto Sans KR'; const I = (v) => v / 72;
  p.defineLayout({ name: 'SI5', width: I(W), height: I(H) }); p.layout = 'SI5'; p.author = 'Safety Intelligence'; p.title = doc.title;
  const txt = (s, text, x, y, w, h, o = {}) => s.addText(text, { x: I(x), y: I(y), w: I(w), h: I(h), fontFace: F, fontSize: 10, color: '1D2939', valign: 'top', fit: 'shrink', margin: 2, ...o });
  const frame = (title) => {
    const s = p.addSlide(); s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: I(W), h: I(HEAD), fill: { color: '0F2A5C' }, line: { color: '0F2A5C' } });
    txt(s, title, M, 6, W - 2 * M - (doc.badge ? 170 : 0), HEAD - 10, { fontSize: 14, bold: true, color: 'FFFFFF', valign: 'middle' });
    if (doc.badge) txt(s, doc.badge, W - M - 165, 6, 165, HEAD - 10, { fontSize: 7, color: 'F5C26B', valign: 'middle' });
    txt(s, doc.notice || '', M, H - 16, W - 2 * M, 14, { fontSize: 6.5, color: '667085' });
    return s;
  };
  const pic = (s, img, box, label) => {
    s.addShape(p.ShapeType.rect, { x: I(box.x), y: I(box.y), w: I(box.w), h: I(box.h), fill: { color: 'FFFFFF' }, line: { color: 'CFD4DC', width: 0.6 } });
    if (label) txt(s, label, box.x, box.y - 14, box.w, 13, { fontSize: 8, bold: true });
    if (!img) { txt(s, '사진 없음 또는 사용 제외', box.x + 4, box.y + box.h / 2 - 8, box.w - 8, 16, { fontSize: 8, color: '667085', align: 'center' }); return; }
    const f = fitBox(img.size.w, img.size.h, box.w - 2, box.h - 2);
    s.addImage({ data: `image/jpeg;base64,${img.jpg.toString('base64')}`, x: I(box.x + 1 + f.dx), y: I(box.y + 1 + f.dy), w: I(f.w), h: I(f.h) });
  };
  // 표지
  const c = p.addSlide(); c.background = { color: '0F2A5C' };
  txt(c, doc.title, M, H * 0.3, W - 2 * M, 40, { fontSize: 24, bold: true, color: 'FFFFFF' });
  txt(c, doc.subtitle || '', M, H * 0.3 + 46, W - 2 * M, 24, { fontSize: 12, color: 'DCE6F5' });
  txt(c, [doc.badge, doc.notice].filter(Boolean).join('\n'), M, H * 0.62, W - 2 * M, H * 0.3, { fontSize: 9, color: 'F5C26B' });
  for (const s of doc.sections) {
    if (s.t === 'lines') {
      const rows = s.lines.length ? s.lines : ['-'];
      for (let i = 0; i < rows.length; i += 14) { const sl = frame(s.h || doc.title); txt(sl, rows.slice(i, i + 14).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), M, HEAD + 12, W - 2 * M, H - HEAD - 36, { fontSize: 11 }); }
    } else if (s.t === 'kpis') {
      const sl = frame(s.h || '요약'); const n = Math.min(4, s.items.length || 1); const bw = (W - 2 * M - (n - 1) * 10) / n; const bh = 70;
      s.items.forEach((k, i) => { const r = Math.floor(i / n); const x = M + (i % n) * (bw + 10); const y = HEAD + 16 + r * (bh + 10);
        sl.addShape(p.ShapeType.rect, { x: I(x), y: I(y), w: I(bw), h: I(bh), fill: { color: 'F5F8FC' }, line: { color: 'CFD4DC' } });
        txt(sl, k.label, x + 6, y + 4, bw - 12, 14, { fontSize: 8, color: '667085' }); txt(sl, String(k.value), x + 6, y + 18, bw - 12, 26, { fontSize: 18, bold: true, color: '0F2A5C' }); txt(sl, k.detail || '', x + 6, y + 46, bw - 12, 22, { fontSize: 7, color: '667085' }); });
    } else if (s.t === 'table') {
      const tot = s.cols.reduce((a, x) => a + x[1], 0); const colW = s.cols.map((x) => I(((W - 2 * M) * x[1]) / tot)); const per = W > H ? 10 : 16;
      const rows = s.rows.length ? s.rows : [[s.empty || '해당 자료 없음', ...s.cols.slice(1).map(() => '')]];
      for (let i = 0; i < rows.length; i += per) {
        const sl = frame(`${s.h || '목록'}${rows.length > per ? ` (${Math.floor(i / per) + 1}/${Math.ceil(rows.length / per)})` : ''}`);
        const body = [s.cols.map((x) => ({ text: x[0], options: { bold: true, fill: { color: 'EEF2F8' } } })), ...rows.slice(i, i + per).map((r) => r.map((v) => ({ text: String(v ?? '').slice(0, 160) })))];
        sl.addTable(body, { x: I(M), y: I(HEAD + 10), w: I(W - 2 * M), colW, fontFace: F, fontSize: 7, color: '1D2939', border: { type: 'solid', color: 'CFD4DC', pt: 0.5 }, valign: 'top' });
      }
    } else if (s.t === 'cases') {
      const per = [1, 2, 4].includes(s.per) ? s.per : 1;
      for (let i = 0; i < s.cases.length; i += per) {
        const sl = frame(doc.title); const cells = caseGrid(W, H, { margin: M, header: HEAD - M + 14, footer: FOOT, per });
        s.cases.slice(i, i + per).forEach((cs, j) => {
          const cell = cells[j]; const parts = cellParts(cell, { photoRatio: per === 4 ? 0.5 : W > H ? 0.6 : 0.5 });
          txt(sl, cs.caseTitle || cs.finding || '', cell.x, cell.y - 2, cell.w, 13, { fontSize: per === 4 ? 7.5 : 9, bold: true, color: '0F2A5C' });
          pic(sl, cs.before, { ...parts.before, y: parts.before.y + 14, h: parts.before.h - 14 }, (s.labels || ['개선 전', '개선 후'])[0]);
          pic(sl, cs.after, { ...parts.after, y: parts.after.y + 14, h: parts.after.h - 14 }, (s.labels || ['개선 전', '개선 후'])[1]);
          txt(sl, fieldLines(cs, s.fields).map((t) => ({ text: t, options: { breakLine: true } })), parts.text.x, parts.text.y + 2, parts.text.w, parts.text.h - 2, { fontSize: per === 4 ? 6.5 : 8 });
        });
      }
    } else if (s.t === 'slide') {
      const sl = frame(s.title || doc.title); let top = HEAD + 10;
      const textH = s.lines?.length ? Math.min(H * 0.32, 16 + s.lines.length * 16) : 0; const imgH = H - FOOT - 8 - top - textH;
      if (s.pair) { const bw = (W - 2 * M - 12) / 2; pic(sl, s.pair[0], { x: M, y: top + 14, w: bw, h: imgH - 14 }, '개선 전'); pic(sl, s.pair[1], { x: M + bw + 12, y: top + 14, w: bw, h: imgH - 14 }, '개선 후'); top += imgH + 4; }
      else if (s.img !== undefined) { pic(sl, s.img, { x: M + (W - 2 * M) * 0.1, y: top, w: (W - 2 * M) * 0.8, h: imgH }); top += imgH + 4; }
      if (s.lines?.length) txt(sl, s.lines.map((t) => ({ text: t, options: { breakLine: true } })), M, top, W - 2 * M, (s.pair || s.img !== undefined ? textH : H - FOOT - top) - 4, { fontSize: s.big ? 14 : 11 });
      if (s.note) sl.addNotes(s.note);
    }
  }
  return Buffer.from(await p.write({ outputType: 'nodebuffer' }));
}

// ───────── 인쇄용 HTML ─────────
const uri = (img) => (img ? `data:image/jpeg;base64,${img.jpg.toString('base64')}` : '');
export function toHtml(doc) {
  const { w: W, h: H } = sizeOf(doc); const pic = (img, label) => `<figure>${label ? `<figcaption>${esc(label)}</figcaption>` : ''}${img ? `<img alt="${esc(label || '사진')}" src="${uri(img)}">` : '<div class="nophoto">사진 없음 또는 사용 제외</div>'}</figure>`;
  const top = `<header><h1>${esc(doc.title)}</h1>${doc.subtitle ? `<p class="muted">${esc(doc.subtitle)}</p>` : ''}${doc.badge ? `<p class="badge">${esc(doc.badge)}</p>` : ''}<p class="note">${esc(doc.notice || '')}</p></header>`;
  const body = doc.sections.map((s) => {
    if (s.t === 'lines') return `<section class="flow">${s.h ? `<h2>${esc(s.h)}</h2>` : ''}<ul>${(s.lines.length ? s.lines : ['-']).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>`;
    if (s.t === 'kpis') return `<section class="flow">${s.h ? `<h2>${esc(s.h)}</h2>` : ''}<div class="kpis">${s.items.map((k) => `<div class="kpi"><span>${esc(k.label)}</span><b>${esc(k.value)}</b><small>${esc(k.detail || '')}</small></div>`).join('')}</div></section>`;
    if (s.t === 'table') return `<section class="flow">${s.h ? `<h2>${esc(s.h)}</h2>` : ''}<table><thead><tr>${s.cols.map((c) => `<th style="width:${c[1]}%">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${s.rows.length ? s.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${s.cols.length}" class="muted">${esc(s.empty || '해당 자료 없음')}</td></tr>`}</tbody></table></section>`;
    if (s.t === 'cases') {
      const per = [1, 2, 4].includes(s.per) ? s.per : 1; const cols = per === 4 ? 2 : per === 2 && W >= H ? 2 : 1; const out = [];
      for (let i = 0; i < s.cases.length; i += per) out.push(`<section class="page"><div class="grid" style="grid-template-columns:repeat(${cols},1fr)">${s.cases.slice(i, i + per).map((c) => `<article class="cell"><h3>${esc(c.caseTitle || c.finding || '')}</h3><div class="pair">${pic(c.before, (s.labels || ['개선 전'])[0])}${pic(c.after, (s.labels || ['', '개선 후'])[1])}</div><dl>${s.fields.map(([k, l]) => `<dt>${esc(l)}</dt><dd>${esc(val(c, k))}</dd>`).join('')}</dl></article>`).join('')}</div></section>`);
      return out.join('');
    }
    if (s.t === 'slide') return `<section class="page slide"><h2>${esc(s.title || '')}</h2>${s.pair ? `<div class="pair">${pic(s.pair[0], '개선 전')}${pic(s.pair[1], '개선 후')}</div>` : s.img !== undefined ? `<div class="one">${pic(s.img, '')}</div>` : ''}${s.lines?.length ? `<ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}${s.note && doc.showNotes ? `<p class="note">강사 참고: ${esc(s.note)}</p>` : ''}</section>`;
    return '';
  }).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title)}</title><style>
@page{size:${W}pt ${H}pt;margin:10mm}*{box-sizing:border-box}body{font-family:'Noto Sans KR','Malgun Gothic',sans-serif;color:#1d2939;font-size:10pt;margin:0}
h1{font-size:17pt;color:#0f2a5c;margin:0 0 4px}h2{font-size:12pt;color:#0f2a5c;border-bottom:2px solid #0f2a5c;padding-bottom:2px;margin:12px 0 6px}h3{font-size:10pt;color:#0f2a5c;margin:0 0 4px}
.note{color:#8a5a00;font-size:8.5pt;margin:4px 0}.badge{display:inline-block;background:#fff4e0;color:#8a5a00;border:1px solid #f0c27a;border-radius:4px;padding:1px 6px;font-size:8.5pt}.muted{color:#667085}
table{border-collapse:collapse;width:100%;font-size:8.5pt;table-layout:fixed}th,td{border:1px solid #cfd4dc;padding:3px 5px;vertical-align:top;word-break:break-all}th{background:#eef2f8}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}.kpi{border:1px solid #cfd4dc;border-radius:6px;padding:6px 8px}.kpi span,.kpi small{display:block;color:#667085;font-size:8pt}.kpi b{font-size:16pt;color:#0f2a5c}
.page{break-after:page;break-inside:avoid;padding-top:6px}.grid{display:grid;gap:10px}.cell{border:1px solid #cfd4dc;padding:6px;break-inside:avoid}.pair{display:grid;grid-template-columns:1fr 1fr;gap:6px}
figure{margin:0}figcaption{font-weight:700;font-size:8.5pt}figure img{width:100%;height:auto;max-height:${Math.round(H * 0.45)}pt;object-fit:contain;border:1px solid #cfd4dc;background:#fafafa}.nophoto{border:1px dashed #cfd4dc;padding:24px 6px;text-align:center;color:#667085;font-size:8.5pt}
.one{max-width:80%;margin:0 auto}dl{display:grid;grid-template-columns:max-content 1fr;gap:1px 8px;font-size:8.5pt;margin:6px 0 0}dt{color:#667085}dd{margin:0;word-break:break-all}ul{margin:2px 0 6px 18px;padding:0}
@media screen{body{max-width:1100px;margin:16px auto;padding:0 12px}.page{border-top:1px dashed #cfd4dc;margin-top:12px}}</style></head><body>${top}${body}</body></html>`;
}

// ───────── Excel ─────────
export async function toXlsx(doc) {
  const ExcelJS = lazy('exceljs'); const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence'; let n = 0;
  const sheet = (name, note, cols) => {
    const ws = wb.addWorksheet(`${++n}.${name}`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
    ws.addRow([note]).font = { italic: true, color: { argb: 'FF8A5A00' } }; ws.mergeCells(1, 1, 1, Math.max(1, cols.length));
    const hr = ws.addRow(cols.map((c) => c[0])); hr.font = { bold: true }; hr.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } }; });
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c[1]; ws.getColumn(i + 1).alignment = { wrapText: true, vertical: 'top' }; });
    ws.views = [{ state: 'frozen', ySplit: 2 }]; return ws;
  };
  for (const s of doc.sections) {
    if (s.t === 'table') { const ws = sheet(s.h || '목록', doc.notice, s.cols.map((c) => [c[0], Math.max(8, Math.min(50, c[1] * 1.6))])); for (const r of s.rows) ws.addRow(r); if (s.rows.length) ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: s.cols.length } }; }
    else if (s.t === 'kpis') { const ws = sheet(s.h || '요약', doc.notice, [['항목', 26], ['값', 14], ['설명', 60]]); for (const k of s.items) ws.addRow([k.label, k.value, k.detail || '']); }
    else if (s.t === 'lines') { const ws = sheet(s.h || '내용', doc.notice, [['내용', 110]]); for (const l of s.lines) ws.addRow([l]); }
    else if (s.t === 'cases') {
      const ws = sheet('사진대지', doc.notice, [['번호', 6], ['개선 전 사진', 30], ['개선 후 사진', 30], ...s.fields.map(([, l]) => [l, 18])]);
      s.cases.forEach((c, i) => {
        const row = ws.addRow([i + 1, c.before ? '' : '사진 없음', c.after ? '' : '사진 없음', ...s.fields.map(([k]) => val(c, k))]); row.height = 150;
        [c.before, c.after].forEach((img, j) => { if (!img) return; const f = fitBox(img.size.w, img.size.h, 210, 190); const id = wb.addImage({ buffer: img.jpg, extension: 'jpeg' }); ws.addImage(id, { tl: { col: 1 + j + 0.05, row: row.number - 1 + 0.05 }, ext: { width: f.w, height: f.h } }); });
      });
    } else if (s.t === 'slide') { const ws = wb.getWorksheet('슬라이드 내용') || sheet('슬라이드 내용', doc.notice, [['화면', 30], ['내용', 80], ['강사 참고', 50]]); ws.addRow([s.title, (s.lines || []).join('\n'), s.note || '']); }
  }
  if (!n) sheet('내용', doc.notice, [['내용', 80]]).addRow(['자료 없음']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ───────── 개별 비교 이미지(왼쪽 개선 전 · 오른쪽 개선 후) ─────────
const ex = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const clip = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export function compareJpg(c, fields) {
  const W = 1600, PH = 760, TOP = 96, BOT = 210; const H = TOP + PH + BOT; const bw = (W - 3 * 24) / 2;
  const put = (img, x, label) => {
    const out = [`<rect x="${x}" y="${TOP}" width="${bw}" height="${PH}" fill="#f4f6f9" stroke="#cfd4dc"/>`, `<text x="${x + 10}" y="${TOP - 12}" font-family="Noto Sans KR" font-weight="700" font-size="28" fill="#1d2939">${ex(label)}</text>`];
    if (!img) { out.push(`<text x="${x + bw / 2}" y="${TOP + PH / 2}" font-family="Noto Sans KR" font-size="26" fill="#667085" text-anchor="middle">사진 없음 또는 사용 제외</text>`); return out.join(''); }
    const f = fitBox(img.size.w, img.size.h, bw - 4, PH - 4);
    out.push(`<image x="${x + 2 + f.dx}" y="${TOP + 2 + f.dy}" width="${f.w}" height="${f.h}" xlink:href="data:image/jpeg;base64,${img.jpg.toString('base64')}"/>`); return out.join('');
  };
  const lines = fields.map(([k, l]) => clip(`${l}: ${val(c, k)}`, 78)).slice(0, 5);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>
<rect width="${W}" height="44" fill="#0f2a5c"/><text x="24" y="31" font-family="Noto Sans KR" font-weight="700" font-size="24" fill="#ffffff">${ex(clip(c.caseTitle || c.finding || '개선 전후 비교', 60))}</text>
${put(c.before, 24, '개선 전')}${put(c.after, 48 + bw, '개선 후')}
${lines.map((t, i) => `<text x="24" y="${TOP + PH + 40 + i * 34}" font-family="Noto Sans KR" font-size="24" fill="#1d2939">${ex(t)}</text>`).join('')}
<text x="24" y="${H - 12}" font-family="Noto Sans KR" font-size="18" fill="#8a5a00">AI 결과는 초안이며 완료·승인은 담당자 확인 기준입니다.</text></svg>`;
  return renderJpg(svg, 82);
}
export const zipOf = (files) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, new Uint8Array(v)])), { level: 6 }));
