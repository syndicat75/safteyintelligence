// 문서 텍스트 추출 (서버, 무료 라이브러리만 사용)
// 결과는 위치 단위(units: [{loc, text}])로 돌려준다. 위치를 실제로 확인할 수 없으면 loc를 비워 두고 가상의 페이지·조항을 만들지 않는다.
// 상태: '추출 완료' | '일부 추출' | 'OCR 필요' | '변환 필요' | '수동 확인 필요'
// 추출 실패는 분석 성공으로 표시하지 않는다.
import crypto from 'node:crypto';
import { unzipSync, inflateSync, strFromU8 } from 'fflate';
import CFB from 'cfb';
import ExcelJS from 'exceljs';
import { fileURLToPath } from 'node:url';

// 한글 CID 글꼴 PDF용 CMap(pdf.js, Apache-2.0) — 한국어 관련 파일만 포함
// PDF.js는 Windows에서도 경로 끝에 /를 요구한다(getFactoryUrlProp). Node에서는 이 문자열에 파일 이름을 붙여 fs.readFile로 읽는다.
// 한글·공백 경로는 fileURLToPath가 %XX를 원래 글자로 되돌리고, Windows 드라이브 경로(C:\\...)는 / 로 바꾼다.
export function cmapDirOf(baseUrl, { windows } = {}) {
  const p = fileURLToPath(new URL('./cmaps/', baseUrl), windows === undefined ? undefined : { windows }).replaceAll('\\', '/');
  return p.endsWith('/') ? p : p + '/';
}
const CMAP_DIR = cmapDirOf(import.meta.url);

export const EXTRACT_MAX_BYTES = 30 * 1024 * 1024;
const MAX_CHARS = 600000;
const ext = (name) => (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
export const SUPPORTED = {
  pdf: 'PDF', docx: 'Word(DOCX)', pptx: 'PowerPoint(PPTX)', xlsx: 'Excel(XLSX)', hwp: '한글(HWP 5.0)', hwpx: '한글(HWPX)', txt: '텍스트', csv: '텍스트(CSV)', md: '텍스트',
  jpg: '이미지(OCR 선택)', jpeg: '이미지(OCR 선택)', png: '이미지(OCR 선택)',
};
export const textHash = (s) => crypto.createHash('sha256').update(String(s || '').replace(/\s+/g, ' ').trim()).digest('hex');

const decodeXml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');

// 장·절·조 위치 추적 (한글·워드 공통)
function articleTracker() {
  const st = { chap: '', sec: '', art: '', head: '' };
  return {
    feed(text) {
      const t = text.trim();
      let m;
      if ((m = t.match(/^제\s*(\d+)\s*장(\s*[^\s].{0,30})?/))) { st.chap = `제${m[1]}장${m[2] ? ` ${m[2].trim()}` : ''}`; st.sec = ''; st.art = ''; }
      else if ((m = t.match(/^제\s*(\d+)\s*절(\s*[^\s].{0,30})?/))) { st.sec = `제${m[1]}절${m[2] ? ` ${m[2].trim()}` : ''}`; st.art = ''; }
      else if ((m = t.match(/^제\s*(\d+)\s*조(\s*의\s*\d+)?\s*(\([^)]{1,40}\))?/))) { st.art = `제${m[1]}조${m[2] ? m[2].replace(/\s/g, '') : ''}${m[3] || ''}`; }
    },
    heading(h) { st.head = h; st.art = ''; },
    loc() { return [st.chap, st.sec, st.art || st.head].filter(Boolean).join(' > '); },
  };
}

function finish(units, method, extra = {}) {
  const clean = units.map((u) => ({ loc: u.loc || '', text: String(u.text || '').replace(/[ \t]+/g, ' ').trim() })).filter((u) => u.text);
  let total = 0; const kept = [];
  for (const u of clean) { if (total > MAX_CHARS) break; kept.push(u); total += u.text.length; }
  const text = kept.map((u) => u.text).join('\n');
  const truncated = total > MAX_CHARS;
  return {
    status: extra.status || (text.replace(/\s/g, '').length < 5 ? '수동 확인 필요' : truncated ? '일부 추출' : '추출 완료'),
    method, units: kept, chars: text.length, hash: textHash(text), truncated, note: extra.note || (text.replace(/\s/g, '').length < 5 ? '추출된 텍스트가 거의 없습니다. 내용을 직접 확인하세요.' : truncated ? `문서가 길어 앞부분 ${MAX_CHARS.toLocaleString()}자만 추출했습니다.` : ''),
    ...extra.meta,
  };
}
const fail = (status, method, note) => ({ status, method, units: [], chars: 0, hash: '', truncated: false, note });

// ───────── 형식별 ─────────
async function fromPdf(buf) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf), { cMapUrl: CMAP_DIR, cMapPacked: true, isEvalSupported: false, useSystemFonts: false });
  const { text } = await extractText(pdf, { mergePages: false });
  const units = text.map((t, i) => ({ loc: `${i + 1}페이지`, text: t }));
  const chars = text.join('').replace(/\s/g, '').length;
  if (pdf.numPages > 0 && chars < pdf.numPages * 15) return { ...finish(units, 'PDF 텍스트 레이어', { meta: { pages: pdf.numPages } }), status: 'OCR 필요', note: '텍스트 레이어가 거의 없어 스캔 문서로 보입니다. OCR(선택)을 적용하거나 직접 확인하세요.' };
  return finish(units, 'PDF 텍스트 레이어', { meta: { pages: pdf.numPages } });
}

function fromDocx(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' });
  const xml = z['word/document.xml'] ? strFromU8(z['word/document.xml']) : '';
  if (!xml) return fail('변환 필요', 'DOCX', 'word/document.xml을 찾을 수 없습니다.');
  const tr = articleTracker(); const units = [];
  for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []) {
    const text = decodeXml((p.match(/<w:t[^>]*>[^<]*<\/w:t>|<w:tab\/>/g) || []).map((t) => (t === '<w:tab/>' ? '\t' : t.replace(/<[^>]+>/g, ''))).join(''));
    if (!text.trim()) continue;
    const style = (p.match(/<w:pStyle w:val="([^"]+)"/) || [])[1] || '';
    if (/^(heading|제목|title)\s*\d*$/i.test(style) || /^\d$/.test(style)) tr.heading(text.trim().slice(0, 60));
    tr.feed(text);
    units.push({ loc: tr.loc(), text });
  }
  return finish(units, 'DOCX(본문 XML)');
}

function fromPptx(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => /^ppt\/(slides|notesSlides)\/\w+\d+\.xml$/.test(f.name) });
  const num = (n) => Number((n.match(/(\d+)\.xml$/) || [])[1]);
  const units = [];
  for (const name of Object.keys(z).filter((n) => n.startsWith('ppt/slides/')).sort((a, b) => num(a) - num(b))) {
    const xml = strFromU8(z[name]);
    const paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) || []).map((p) => decodeXml((p.match(/<a:t>[^<]*<\/a:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''))).filter((t) => t.trim());
    if (paras.length) units.push({ loc: `슬라이드 ${num(name)}`, text: paras.join('\n') });
    const notes = z[`ppt/notesSlides/notesSlide${num(name)}.xml`];
    if (notes) {
      const nt = (strFromU8(notes).match(/<a:t>[^<]*<\/a:t>/g) || []).map((t) => decodeXml(t.replace(/<[^>]+>/g, ''))).join(' ').trim();
      if (nt && !/^\d+$/.test(nt)) units.push({ loc: `슬라이드 ${num(name)} 발표자 노트`, text: nt });
    }
  }
  return finish(units, 'PPTX(슬라이드 XML)', { meta: { slides: Object.keys(z).filter((n) => n.startsWith('ppt/slides/')).length } });
}

async function fromXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const units = [];
  wb.eachSheet((ws) => {
    ws.eachRow({ includeEmpty: false }, (row) => {
      // 열 위치를 유지(빈 칸 포함)해야 표 해석이 가능하므로 첫~마지막 값 사이 칸을 모두 이어 붙인다
      const cells = [];
      row.eachCell({ includeEmpty: false }, (c) => {
        let v = c.value;
        if (v && typeof v === 'object') v = v.richText ? v.richText.map((x) => x.text).join('') : v.text ?? v.result ?? (v instanceof Date ? v.toISOString().slice(0, 10) : '');
        if (v !== null && v !== undefined && String(v).trim()) cells.push([c.col, c.address, String(v).replace(/\s*\|\s*/g, '/')]);
      });
      if (!cells.length) return;
      const first = cells[0][0]; const last = cells[cells.length - 1][0];
      const byCol = new Map(cells.map((x) => [x[0], x[2]]));
      const vals = []; for (let c = first; c <= last; c++) vals.push(byCol.get(c) || '');
      units.push({ loc: `${ws.name}!${cells[0][1]}${cells.length > 1 ? `:${cells[cells.length - 1][1]}` : ''}`, text: vals.join(' | ') });
    });
  });
  return finish(units, 'XLSX(셀 값)', { meta: { sheets: wb.worksheets.length } });
}

function fromHwpx(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => /^Contents\/section\d+\.xml$/i.test(f.name) });
  const names = Object.keys(z).sort((a, b) => Number(a.match(/(\d+)\.xml/)[1]) - Number(b.match(/(\d+)\.xml/)[1]));
  if (!names.length) return fail('변환 필요', 'HWPX', '본문(Contents/section*.xml)을 찾을 수 없습니다.');
  const tr = articleTracker(); const units = [];
  for (const n of names) {
    const xml = strFromU8(z[n]);
    for (const p of xml.match(/<hp:p[ >][\s\S]*?<\/hp:p>/g) || []) {
      const text = decodeXml((p.match(/<hp:t[^>]*>[\s\S]*?<\/hp:t>|<hp:tab[^>]*\/>/g) || []).map((t) => (t.startsWith('<hp:tab') ? '\t' : t.replace(/<[^>]+>/g, ''))).join(''));
      if (!text.trim()) continue;
      tr.feed(text); units.push({ loc: tr.loc(), text });
    }
  }
  return finish(units, 'HWPX(본문 XML)');
}

// HWP 5.0: CFB 컨테이너 → BodyText/SectionN (압축 시 raw deflate) → 레코드 중 PARA_TEXT(67)
const HWP_EXT = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
function hwpParaText(u8) {
  let out = '';
  for (let i = 0; i + 1 < u8.length; i += 2) {
    const c = u8[i] | (u8[i + 1] << 8);
    if (c < 32) {
      if (HWP_EXT.has(c)) { if (c === 9) out += '\t'; i += 14; continue; }
      if (c === 10) out += '\n';
      continue;
    }
    out += String.fromCharCode(c);
  }
  return out;
}
function fromHwp(buf) {
  let cfb;
  try { cfb = CFB.read(buf, { type: 'buffer' }); } catch { return fail('변환 필요', 'HWP', 'HWP 5.0 형식이 아닙니다(HWP 3.0 이하 등). 한글에서 HWPX 또는 PDF로 저장해 다시 등록하세요.'); }
  const fh = CFB.find(cfb, 'FileHeader');
  if (!fh) return fail('변환 필요', 'HWP', 'HWP 파일 헤더가 없습니다.');
  const h = Buffer.from(fh.content);
  if (!h.slice(0, 17).toString('latin1').startsWith('HWP Document File')) return fail('변환 필요', 'HWP', 'HWP 5.0 문서가 아닙니다.');
  const flags = h.readUInt32LE(36);
  const compressed = !!(flags & 1); const encrypted = !!(flags & 2); const distribution = !!(flags & 4);
  if (encrypted) return fail('수동 확인 필요', 'HWP', '암호가 걸린 문서입니다. 암호를 해제해 다시 등록하세요.');
  if (distribution) return fail('변환 필요', 'HWP', '배포용 문서(편집 제한)는 텍스트를 추출할 수 없습니다. 원본을 PDF 또는 HWPX로 저장해 등록하세요.');
  const sections = cfb.FullPaths.map((p, i) => [p, cfb.FileIndex[i]]).filter(([p]) => /BodyText\/Section\d+$/i.test(p)).sort((a, b) => Number(a[0].match(/(\d+)$/)[1]) - Number(b[0].match(/(\d+)$/)[1]));
  if (!sections.length) return fail('변환 필요', 'HWP', '본문 스트림을 찾을 수 없습니다.');
  const tr = articleTracker(); const units = [];
  for (const [, entry] of sections) {
    let data = Buffer.from(entry.content);
    if (compressed) { try { data = Buffer.from(inflateSync(new Uint8Array(data))); } catch { return fail('변환 필요', 'HWP', '본문 압축을 해제하지 못했습니다.'); } }
    let off = 0;
    while (off + 4 <= data.length) {
      const hd = data.readUInt32LE(off); off += 4;
      const tag = hd & 0x3ff; let size = hd >>> 20;
      if (size === 0xfff) { size = data.readUInt32LE(off); off += 4; }
      if (tag === 67) {
        const text = hwpParaText(data.subarray(off, off + size));
        for (const line of text.split('\n')) { if (!line.trim()) continue; tr.feed(line); units.push({ loc: tr.loc(), text: line }); }
      }
      off += size;
    }
  }
  return finish(units, 'HWP 5.0(본문 레코드)');
}

function fromTxt(buf) {
  let s = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  if ((s.match(/\uFFFD/g) || []).length > 5) { try { s = new TextDecoder('euc-kr').decode(buf); } catch { /* 그대로 */ } }
  const tr = articleTracker();
  return finish(s.split(/\r?\n/).map((line) => { tr.feed(line); return { loc: tr.loc() || '', text: line }; }), '텍스트');
}

// 비정상 압축파일(압축 폭탄·손상) 차단: 압축을 풀기 전에 목차만 읽어 항목 수·풀린 크기·압축률을 확인한다
export const ZIP_LIMITS = { entries: 5000, total: 200 * 1024 * 1024, entry: 80 * 1024 * 1024, ratio: 200 };
export function zipProblem(buf) {
  let n = 0; let total = 0; let bad = '';
  try {
    unzipSync(new Uint8Array(buf), { filter: (f) => {
      n += 1; total += Number(f.originalSize) || 0;
      if (/(^|\/)\.\.(\/|$)|^\//.test(f.name)) bad = '압축 안에 상위 경로(../)를 가리키는 항목이 있습니다.';
      else if (Number(f.originalSize) > ZIP_LIMITS.entry) bad = `압축 안의 한 항목이 ${Math.round(ZIP_LIMITS.entry / 1048576)}MB를 넘습니다.`;
      else if (f.size > 0 && f.originalSize / f.size > ZIP_LIMITS.ratio && f.originalSize > 10 * 1024 * 1024) bad = '압축률이 비정상적으로 높습니다(압축 폭탄 의심).';
      return false;
    } });
  } catch (e) { return `압축 구조를 읽을 수 없습니다(손상 또는 비정상 파일): ${String(e.message || e).slice(0, 80)}`; }
  if (bad) return `${bad} 자동 추출하지 않았습니다.`;
  if (n > ZIP_LIMITS.entries) return `압축 항목이 ${n}개로 너무 많아 자동 추출하지 않았습니다.`;
  if (total > ZIP_LIMITS.total) return `압축을 풀면 ${Math.round(total / 1048576)}MB로 너무 커서 자동 추출하지 않았습니다.`;
  return '';
}

export async function extractText(buf, name) {
  const e = ext(name);
  if (!buf || !buf.length) return fail('수동 확인 필요', e || '알 수 없음', '빈 파일입니다.');
  if (buf.length > EXTRACT_MAX_BYTES) return fail('수동 확인 필요', e, `파일이 ${Math.round(EXTRACT_MAX_BYTES / 1048576)}MB를 넘어 자동 추출하지 않습니다.`);
  try {
    if (['docx', 'pptx', 'xlsx', 'hwpx'].includes(e)) { const why = zipProblem(buf); if (why) return fail('수동 확인 필요', e.toUpperCase(), why); }
    switch (e) {
      case 'pdf': return await fromPdf(buf);
      case 'docx': return fromDocx(buf);
      case 'pptx': return fromPptx(buf);
      case 'xlsx': return await fromXlsx(buf);
      case 'hwpx': return fromHwpx(buf);
      case 'hwp': return fromHwp(buf);
      case 'txt': case 'csv': case 'md': return fromTxt(buf);
      case 'jpg': case 'jpeg': case 'png': return fail('OCR 필요', '이미지', '이미지 파일은 텍스트가 없습니다. OCR(브라우저에서 무료 처리, 선택)을 적용하거나 내용을 직접 입력하세요.');
      case 'doc': case 'ppt': case 'xls': return fail('변환 필요', e.toUpperCase(), '구형 Office 형식입니다. DOCX·PPTX·XLSX 또는 PDF로 저장해 다시 등록하세요.');
      default: return fail('변환 필요', e || '알 수 없음', '지원하지 않는 형식입니다.');
    }
  } catch (err) {
    return fail('수동 확인 필요', SUPPORTED[e] || e, `텍스트 추출 중 오류: ${String(err.message || err).slice(0, 200)}`);
  }
}

// 긴 문서에서 질의와 관련된 부분만 고르기(AI 전송량 최소화)
export function pickRelevant(units, query, { maxChars = 6000 } = {}) {
  const words = [...new Set(String(query || '').toLowerCase().split(/[^0-9a-z가-힣]+/).filter((w) => w.length >= 2))];
  const scored = units.map((u, i) => [words.reduce((s, w) => s + (u.text.toLowerCase().includes(w) ? 1 : 0), 0), i, u]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const out = []; let n = 0;
  for (const [, , u] of scored) { if (n + u.text.length > maxChars) break; out.push(u); n += u.text.length; }
  return out;
}
