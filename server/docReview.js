// 5.5-L 문서 검토·교정
// - 첨부파일 글을 추출해 규칙 검사(+선택: AI 초안). 결과는 Storage docreview/{id}.json 에만 둔다(records 크기 증가 방지).
// - 고른 항목만 수정본에 반영하고 원본 파일은 절대 덮어쓰지 않는다(새 첨부파일로 저장).
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { reviewUnits, numberItems, coverage, DOC_TYPES, SEVERITY, FIXABLE_EXT, FORMAT_NOTE } from '../shared/docReview.js';
import { lawNames } from '../shared/srt.js';
import { sealTags } from '../shared/fence.js';
import { titleOf } from '../shared/schema.js';
import { fbucket } from './firebase.js';
import { getRecord, getFile, putFile, allFilesMeta, allRecords, allocId, updateRecord, addHistory, commit, now } from './store.js';
import { fileText } from './doctext.js';
import { zipProblem } from './extract.js';
import { aiJson, aiGate, AI_RULES } from './ai3.js';

const requireCjs = createRequire(import.meta.url);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const clip = (s, n) => String(s ?? '').replace(/\r/g, '').slice(0, n);
const ext = (name) => (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
const path = (id) => `docreview/${Number(id)}.json`;
const readJson = async (p) => { try { const [b] = await fbucket().file(p).download(); return JSON.parse(b.toString('utf8')); } catch { return null; } };
const writeJson = (p, o) => fbucket().file(p).save(JSON.stringify(o), { contentType: 'application/json', resumable: false });
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const encode = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ───────── 배치·가독성 정보(PPTX·DOCX) ─────────
export function layoutOf(buf, kind) {
  if (!['pptx', 'docx'].includes(kind) || zipProblem(buf)) return null;
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => /^(ppt\/presentation\.xml|ppt\/slides\/slide\d+\.xml|word\/document\.xml)$/.test(f.name) });
  const out = { smallText: [], dense: [], outside: [], toc: null };
  const textsIn = (xml, tag) => decode([...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'g'))].map((m) => m[1]).join(''));
  if (kind === 'docx') {
    const xml = z['word/document.xml'] ? strFromU8(z['word/document.xml']) : '';
    for (const r of xml.match(/<w:r[ >][\s\S]*?<\/w:r>/g) || []) {
      const sz = Number((r.match(/<w:sz w:val="(\d+)"/) || [])[1]) / 2;
      const t = textsIn(r, 'w:t').trim();
      if (sz && sz < 8 && t.length > 3 && out.smallText.length < 10) out.smallText.push({ loc: '본문', text: t, size: sz, min: 9 });
    }
    return out;
  }
  const pres = z['ppt/presentation.xml'] ? strFromU8(z['ppt/presentation.xml']) : '';
  const cx = Number((pres.match(/<p:sldSz[^>]*cx="(\d+)"/) || [])[1]) || 12192000;
  const cy = Number((pres.match(/<p:sldSz[^>]*cy="(\d+)"/) || [])[1]) || 6858000;
  const names = Object.keys(z).filter((n) => n.startsWith('ppt/slides/')).sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
  const slides = names.map((n) => {
    const no = Number(n.match(/(\d+)\.xml$/)[1]); const xml = strFromU8(z[n]); const loc = `슬라이드 ${no}`;
    const paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) || []).map((p) => textsIn(p, 'a:t').trim()).filter(Boolean);
    const chars = paras.join('').length;
    if (chars > 350) out.dense.push({ loc, text: paras[0], chars });
    for (const r of xml.match(/<a:r>[\s\S]*?<\/a:r>/g) || []) {
      const sz = Number((r.match(/<a:rPr[^>]*\ssz="(\d+)"/) || [])[1]) / 100; const t = textsIn(r, 'a:t').trim();
      // 바닥글·쪽번호처럼 짧은 글은 제외
      if (sz && sz < 12 && t.length > 8 && out.smallText.length < 20) out.smallText.push({ loc, text: t, size: sz, min: 14 });
    }
    for (const m of xml.matchAll(/<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/g)) {
      const [x, y, w, h] = m.slice(1).map(Number); const tol = 91440; // 0.1인치
      if (w && h && (x < -tol || y < -tol || x + w > cx + tol || y + h > cy + tol) && out.outside.length < 20) { out.outside.push({ loc, name: paras[0] || '그림·도형' }); break; }
    }
    return { no, loc, paras };
  });
  const squash = (s) => String(s).replace(/^[\d①-⑳]+[.)\s]*/, '').replace(/[\s\p{P}\p{S}]/gu, '');
  const toc = slides.find((s) => /^(목차|차례|교육 ?순서|contents)$/i.test(s.paras[0] || ''));
  if (toc) {
    const titles = slides.filter((s) => s !== toc).map((s) => squash(s.paras[0] || ''));
    const missing = toc.paras.slice(1).filter((x) => squash(x).length > 1 && !titles.some((t) => t && (t.includes(squash(x)) || squash(x).includes(t))));
    out.toc = { loc: toc.loc, missing: missing.slice(0, 10) };
  }
  return out;
}

// ───────── 고른 글자만 바꾼 수정본 ─────────
// 문단 안에서 글이 여러 조각(run)으로 나뉘어 있어도 이어 붙인 글에서 찾아, 첫 조각에 바꿀 글을 넣고 나머지에서 빼서 모양을 유지한다.
function replaceInParagraph(xml, textTag, edits, counts) {
  const re = new RegExp(`(<${textTag}(?:\\s[^>]*)?>)([^<]*)(</${textTag}>)`, 'g');
  const parts = [...xml.matchAll(re)].map((m) => ({ start: m.index, len: m[0].length, open: m[1], text: decode(m[2]), close: m[3], changed: false }));
  if (!parts.length) return xml;
  for (const e of edits) {
    let from = 0;
    for (let guard = 0; guard < 50; guard++) {
      const all = parts.map((p) => p.text).join('');
      const at = all.indexOf(e.find, from);
      if (at < 0) break;
      let pos = 0; let done = false; let left = e.find.length;
      for (const p of parts) {
        const end = pos + p.text.length;
        if (end > at && left > 0) {
          const a = Math.max(0, at - pos); const take = Math.min(p.text.length - a, left);
          p.text = p.text.slice(0, a) + (done ? '' : e.replace) + p.text.slice(a + take);
          p.changed = true; done = true; left -= take;
        }
        pos = end;
      }
      counts.set(e.id, (counts.get(e.id) || 0) + 1);
      from = at + e.replace.length;
    }
  }
  let out = ''; let last = 0;
  for (const p of parts) {
    const open = p.changed && /^\s|\s$/.test(p.text) && !/xml:space=/.test(p.open) && /^<(w|hp):t/.test(p.open) && textTag === 'w:t' ? p.open.replace(/>$/, ' xml:space="preserve">') : p.open;
    out += xml.slice(last, p.start) + (p.changed ? `${open}${encode(p.text)}${p.close}` : xml.slice(p.start, p.start + p.len));
    last = p.start + p.len;
  }
  return out + xml.slice(last);
}
const ZIP_PARTS = {
  docx: { files: /^word\/(document|header\d*|footer\d*|footnotes)\.xml$/, para: /<w:p[ >][\s\S]*?<\/w:p>/g, text: 'w:t' },
  pptx: { files: /^ppt\/(slides|notesSlides)\/\w+\d+\.xml$/, para: /<a:p>[\s\S]*?<\/a:p>/g, text: 'a:t' },
  xlsx: { files: /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/, para: /<(si|is)>[\s\S]*?<\/\1>/g, text: 't' },
  hwpx: { files: /^Contents\/section\d+\.xml$/i, para: /<hp:p[ >][\s\S]*?<\/hp:p>/g, text: 'hp:t' },
};
// edits: [{ id, find, replace }] → { buf, counts(Map id→바꾼 횟수) }
export function reviseFile(buf, kind, edits) {
  const counts = new Map();
  if (['txt', 'csv', 'md'].includes(kind)) {
    let s = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    if (s.includes('�')) throw Object.assign(new Error('UTF-8이 아닌 글 파일은 고치지 않습니다. UTF-8로 저장해 다시 올려 주세요.'), { status: 400, expose: true });
    for (const e of edits) { const n = s.split(e.find).length - 1; if (n) { s = s.split(e.find).join(e.replace); counts.set(e.id, n); } }
    return { buf: Buffer.from(s, 'utf8'), counts };
  }
  const spec = ZIP_PARTS[kind];
  const why = zipProblem(buf); if (why) throw Object.assign(new Error(why), { status: 400, expose: true });
  const z = unzipSync(new Uint8Array(buf));
  for (const name of Object.keys(z)) {
    if (!spec.files.test(name)) continue;
    const xml = strFromU8(z[name]);
    const next = xml.replace(spec.para, (p) => replaceInParagraph(p, spec.text, edits, counts));
    if (next !== xml) z[name] = strToU8(next);
  }
  return { buf: Buffer.from(zipSync(z, { level: 6 })), counts };
}

// ───────── 검토표(Excel) ─────────
export async function reviewXlsx(title, result) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('검토표');
  ws.columns = [['번호', 6], ['중요도', 8], ['분류', 18], ['해당 위치', 16], ['원본 내용', 46], ['발견 문제', 34], ['수정 권장', 30], ['수정 이유', 34], ['관련 근거', 26], ['출처', 8], ['반영', 10]].map(([header, width]) => ({ header, width }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }; });
  const safe = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? `'${s}` : s; }; // 수식 삽입 방지
  for (const i of result.items) ws.addRow([i.id, i.severity, i.category, safe(i.loc), safe(i.original), safe(i.issue), safe(i.suggestion), safe(i.reason), safe(i.basis), i.source, result.applied?.includes(i.id) ? '수정본 반영' : '']);
  ws.eachRow((r) => { r.alignment = { wrapText: true, vertical: 'top' }; });
  const s2 = wb.addWorksheet('검사 범위'); s2.columns = [{ header: '검토 기준', width: 24 }, { header: '이번에 검사한 방법', width: 70 }];
  for (const c of result.coverage) s2.addRow([c.name, c.how]);
  s2.addRow([]); s2.addRow([`문서: ${title} · 파일: ${result.fileName} · 검토 시각(UTC): ${result.at}`]); s2.addRow(['자동 검토 결과는 초안이며 담당자 확인이 필요합니다.']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ───────── AI 초안(문서에 있는 글만, 새 숫자·법령 이름 금지) ─────────
const digits = (s) => (String(s).match(/\d+(?:[.,]\d+)?/g) || []).sort().join('|');
export function acceptAiItems(raw, units) {
  const out = []; let dropped = 0;
  const find = (q) => units.find((u) => u.text.includes(q));
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, 30)) {
    const original = clip(x?.original, 200).trim(); const replacement = clip(x?.replacement, 200).trim();
    const u = original.length >= 2 ? find(original) : null;
    if (!u || !x?.issue) { dropped++; continue; }
    const safe = replacement && replacement !== original && digits(replacement) === digits(original) && lawNames(replacement).every((n) => original.includes(n));
    out.push({ source: 'AI 초안', category: clip(x.category, 20) || '문맥과 표현', severity: SEVERITY.includes(x.severity) ? x.severity : '보통', loc: u.loc || '', original, issue: clip(x.issue, 200), suggestion: replacement || clip(x.suggestion, 200), reason: clip(x.reason, 200), basis: '', ...(safe && !original.includes('\n') ? { fix: { find: original, replace: replacement } } : {}) });
  }
  return { items: out, dropped };
}
async function aiReview(units, docType) {
  const input = units.map((u) => `${u.loc ? `[${u.loc}] ` : ''}${u.text}`).join('\n');
  const system = `당신은 산업안전보건 업무문서 교정 보조자입니다. <원문>의 ${docType} 내용을 읽고 맞춤법·띄어쓰기, 문맥, 서로 모순되는 내용, 표와 본문 불일치를 찾습니다.\n${AI_RULES}\n- original 은 원문에 있는 글자를 그대로(한 줄) 옮깁니다. replacement 에 원문에 없는 숫자·법령 이름을 넣지 않습니다.\n- 고칠 것이 없으면 빈 배열.`;
  const r = await aiJson({ kind: 'docreview', system, input: sealTags(`<원문>\n${input}\n</원문>`), schema: '{"items":[{"category":"","severity":"높음|보통|낮음","original":"","issue":"","replacement":"","reason":""}]}' });
  return { ...acceptAiItems(r.data?.items, units), cut: !!r.inputCut };
}

const lawChangeList = () => allRecords({ type: 'law_change' }).filter((r) => !r.deletedAt && !r.demo).map((r) => ({ code: r.code, title: titleOf(r), lawName: r.data.lawName || '', date: r.data.promulgatedAt || r.data.effectiveAt || '' }));

export function registerDocReviewRoutes(app, { wrap, requireEditor }) {
  const getR = (req, res) => { const r = getRecord(req.params.id); if (!r || r.type !== 'docreview' || r.deletedAt) { bad(res, '검토 건을 찾을 수 없습니다.', 404); return null; } return r; };
  const view = async (rec) => ({ result: await readJson(path(rec.id)), docTypes: DOC_TYPES, formatNote: FORMAT_NOTE, fixable: FIXABLE_EXT, ai: await aiGate('docreview') });
  app.get('/api/docreviews/:id', wrap(async (req, res) => { const rec = getR(req, res); if (!rec) return; res.json(await view(rec)); }));
  app.post('/api/docreviews/:id/analyze', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec) return;
    const f = getFile(req.body?.fileId);
    if (!f || f.record_id !== rec.id) return bad(res, '이 검토 건에 첨부한 파일을 고르세요.');
    const kind = ext(f.original_name);
    if (kind === 'srt') return bad(res, '자막(SRT)은 교육 PPT의 자막 검사·교정 화면을 사용하세요.');
    const t = await fileText(f.id);
    if (!t.units.length) return bad(res, `글을 읽지 못했습니다(${t.status}). ${t.note || ''} ${FORMAT_NOTE[kind] || ''}`.trim());
    const docType = DOC_TYPES.includes(rec.data.docKind) ? rec.data.docKind : '기타';
    const [buf] = await fbucket().file(f.storage_path).download();
    let layout = null; try { layout = layoutOf(buf, kind); } catch { layout = null; }
    const laws = lawChangeList();
    let items = reviewUnits(t.units, { docType, lawChanges: laws, docDate: rec.data.docDate || '', layout });
    let ai = null;
    if (req.body?.useAi) {
      if (String(rec.data.security || '').startsWith('민감')) return bad(res, "'민감' 문서는 AI로 보내지 않습니다. 규칙 검사만 사용하세요.", 403);
      const a = await aiReview(t.units, docType);
      ai = { added: a.items.length, dropped: a.dropped, cut: a.cut };
      items = numberItems([...items.map(({ id, ...x }) => x), ...a.items]);
    }
    const result = { v: 1, fileId: f.id, fileName: f.original_name, ext: kind, docType, at: now(), status: t.status, truncated: !!t.truncated, note: t.note || '', items, ai, applied: [], versions: (await readJson(path(rec.id)))?.versions || [], coverage: coverage({ ext: kind, docType, aiUsed: !!ai, hasLayout: !!layout, lawCount: laws.length }) };
    await writeJson(path(rec.id), result);
    updateRecord(rec.id, { status: '검토 결과 확인 중', fileName: f.original_name, found: items.length, reviewedAt: result.at }, { userId: req.user.uid, action: 'docreview-analyze' });
    await commit();
    res.json(await view(getRecord(rec.id)));
  }));
  // 고른 항목만 반영한 수정본을 새 첨부파일로 저장(원본 유지)
  app.post('/api/docreviews/:id/apply', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec) return;
    const result = await readJson(path(rec.id));
    if (!result) return bad(res, '먼저 검토를 실행하세요.', 409);
    if (!FIXABLE_EXT.includes(result.ext)) return bad(res, FORMAT_NOTE[result.ext] || '이 형식은 수정본을 만들 수 없습니다.');
    const want = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number));
    const custom = req.body?.replacements || {};
    const edits = result.items.filter((i) => want.has(i.id) && i.fix).map((i) => ({ id: i.id, find: i.fix.find, replace: typeof custom[i.id] === 'string' && custom[i.id].trim() ? clip(custom[i.id], 500) : i.fix.replace }));
    if (!edits.length) return bad(res, '수정본에 반영할 항목을 고르세요(자동 수정이 가능한 항목만 반영됩니다).');
    const f = getFile(result.fileId);
    if (!f || f.record_id !== rec.id) return bad(res, '원본 파일이 없습니다.', 404);
    const [buf] = await fbucket().file(f.storage_path).download();
    const r = reviseFile(buf, result.ext, edits);
    if (!r.counts.size) return bad(res, '고른 글을 파일에서 찾지 못했습니다(글이 도형 속성이나 머리글 등 바꿀 수 없는 곳에 있을 수 있음).', 409);
    const version = (result.versions?.length || 0) + 1;
    const name = `${f.original_name.replace(/\.[^.]+$/, '')}_수정본_v${version}.${result.ext}`;
    const id = await allocId();
    const p = `files/${rec.id}/${id}-${crypto.randomBytes(6).toString('hex')}`;
    await fbucket().file(p).save(r.buf, { contentType: f.mime || 'application/octet-stream', resumable: false });
    putFile({ id, record_id: rec.id, original_name: name, storage_path: p, mime: f.mime || 'application/octet-stream', size: r.buf.length, uploaded_by: req.user.uid, uploaded_at: now() });
    addHistory(rec.id, req.user.uid, 'file', [{ field: '_file', from: '', to: name }]);
    const applied = [...r.counts.keys()];
    result.applied = applied;
    result.versions = [...(result.versions || []), { version, fileId: id, name, at: now(), by: req.user.name, count: applied.length }];
    await writeJson(path(rec.id), result);
    updateRecord(rec.id, { status: '수정본 생성', revisedFile: name }, { userId: req.user.uid, action: 'docreview-apply' });
    await commit();
    res.json({ fileId: id, name, applied, missed: edits.filter((e) => !r.counts.has(e.id)).map((e) => e.id), files: allFilesMeta().filter((x) => x.record_id === rec.id), ...(await view(getRecord(rec.id))) });
  }));
  app.get('/api/docreviews/:id/report', wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec) return;
    const result = await readJson(path(rec.id));
    if (!result) return bad(res, '먼저 검토를 실행하세요.', 409);
    const buf = await reviewXlsx(titleOf(rec), result);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${titleOf(rec).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}_검토표.xlsx`)}`);
    res.send(buf);
  }));
}
