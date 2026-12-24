// 3-4 교육 PPT 자동 제작
// - 근거 자료(법령 변경·재해사례·위험요인·사내 문서·위험성평가·체크리스트·정보·콘텐츠)의 내용으로 슬라이드를 규칙 생성한다.
//   자료에 없는 구성 요소는 지어내지 않고 "(담당자 작성 필요)"로 둔다. AI(선택)는 발췌문만 보내고, 근거에 없는 조문 번호는 버린다.
// - 출력: 편집 가능한 PPTX(텍스트 상자·표·그림·발표자 메모, 글꼴 Noto Sans KR), PDF(Noto Sans KR 부분 내장), 자료실 등록
// - 넘침 검사: Noto Sans KR 글자 폭으로 줄바꿈을 계산해 상자 높이를 넘으면 경고
// - PPT 제작·다운로드는 법정교육 실시·이수가 아니다(교육 이력·콘텐츠 상태를 바꾸지 않음).
import { quizFromSlides, handoutHtml } from '../shared/eduHandout.js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { OPT, kstToday, daysBetween } from '../shared/schema.js';
import { PPT_BLOCKS, BLOCK_LABEL, PPT_DESIGNS, PPT_RATIOS, PPT_FONT, DEFAULT_SIZES, NEEDS_INPUT, PPT_LEGAL_NOTE, AI_IMAGE_LABEL, TOPIC_CRITERIA, slideBoxes, sanitizeSlide, linesOf, clip, estimateMinutes } from '../shared/ppt.js';
import { fbucket } from './firebase.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, link, commit, allFilesMeta, getFile, putFile, allocId, getSettings, setSettings, now } from './store.js';
import { canSee } from './access.js';
import { aiJson, aiGate, AI_RULES } from './ai3.js';
import { factProblems } from '../shared/evidence.js';
import { unknownLaws } from '../shared/citeCheck.js';

// 문서 생성 라이브러리는 CommonJS 빌드를 필요할 때 불러온다(배포 환경에서 ESM 판별 차이로 서버 시작이 실패하지 않도록).
const requireCjs = createRequire(import.meta.url);
let LIBS = null;
const libs = () => (LIBS ||= { pptxgen: requireCjs('pptxgenjs'), pdfLib: requireCjs('pdf-lib'), fontkit: requireCjs('@pdf-lib/fontkit') });

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const err = (status, msg) => Object.assign(new Error(msg), { status, expose: true });

// ───────── 글꼴(부분 집합: 한글 음절·기본 라틴·기호) ─────────
const FONT_DIR = new URL('./fonts/', import.meta.url);
let FONTS = null;
function fonts() {
  if (!FONTS) {
    const regular = fs.readFileSync(new URL('NotoSansKR-400Regular.ttf', FONT_DIR));
    const bold = fs.readFileSync(new URL('NotoSansKR-700Bold.ttf', FONT_DIR));
    FONTS = { regular, bold, metric: libs().fontkit.create(regular), cache: new Map() };
  }
  return FONTS;
}
// 글자 폭(pt)
export function textWidth(text, size) {
  const f = fonts(); let w = 0;
  for (const ch of String(text)) {
    let a = f.cache.get(ch);
    if (a === undefined) { const g = f.metric.glyphForCodePoint(ch.codePointAt(0)); a = (g?.advanceWidth || f.metric.unitsPerEm * 0.5) / f.metric.unitsPerEm; f.cache.set(ch, a); }
    w += a * size;
  }
  return w;
}
// 줄바꿈: 공백 단위 우선, 긴 단어(한글 포함)는 글자 단위
export function wrap(text, size, maxPt) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (textWidth(line + word, size) <= maxPt) { line += word; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; }
      if (textWidth(word, size) <= maxPt) { line = word.trimStart(); continue; }
      for (const ch of word) { if (textWidth(line + ch, size) > maxPt && line) { out.push(line); line = ''; } line += ch; }
    }
    out.push(line.trimEnd());
  }
  return out;
}
const LH = 1.3; const PAD = 0.1; const INDENT = 0.3;

// ───────── 넘침 검사 ─────────
export function checkSlides(slides, ratio) {
  const issues = [];
  slides.forEach((s, i) => {
    const bx = slideBoxes(ratio, s.layout);
    const titleSize = s.layout === 'title' ? DEFAULT_SIZES.cover : DEFAULT_SIZES.title;
    const tLines = wrap(s.title, titleSize, (bx.title.w - 2 * PAD) * 72).length;
    if (tLines * titleSize * LH > bx.title.h * 72 + 1) issues.push({ slide: i + 1, id: s.id, kind: '제목 넘침', detail: `제목이 ${tLines}줄로 상자를 넘습니다.` });
    const bodyCheck = (items, box) => {
      if (!box || !items?.length) return;
      const lines = items.reduce((n, b) => n + wrap(b, s.fontSize, (box.w - 2 * PAD - INDENT) * 72).length, 0);
      const need = lines * s.fontSize * LH + items.length * s.fontSize * 0.35;
      if (need > box.h * 72) issues.push({ slide: i + 1, id: s.id, kind: '본문 넘침', detail: `본문이 약 ${Math.round((need / (box.h * 72)) * 100)}% 높이로 상자를 넘습니다(글자 크기 ${s.fontSize}pt). 글자를 줄이거나 슬라이드를 나누세요.` });
    };
    if (s.table && bx.body) {
      const cw = (bx.body.w * 72) / Math.max(1, s.table.cols.length); const fz = Math.min(s.fontSize, 16);
      const rowH = (r) => Math.max(...r.map((c) => wrap(c, fz, cw - 8).length)) * fz * LH + 8;
      const total = rowH(s.table.cols) + s.table.rows.reduce((n, r) => n + rowH(r), 0);
      if (total > bx.body.h * 72) issues.push({ slide: i + 1, id: s.id, kind: '표 넘침', detail: '표가 슬라이드 아래로 넘칩니다. 행을 줄이거나 나누세요.' });
    } else {
      bodyCheck(s.bullets, s.layout === 'title' ? bx.body : bx.body);
      bodyCheck(s.bullets2, bx.body2);
    }
    if (s.image && !s.image.ai && (!s.image.source || !s.image.license)) issues.push({ slide: i + 1, id: s.id, kind: '이미지 출처', detail: '그림의 출처 또는 이용 조건(라이선스)이 비어 있습니다.' });
    if (s.image?.ai && !String(s.image.caption || '').includes('AI')) issues.push({ slide: i + 1, id: s.id, kind: 'AI 이미지 표시', detail: `AI 생성 이미지는 "${AI_IMAGE_LABEL}" 문구가 함께 표시됩니다.` });
    if (s.needsInput || s.bullets.some((b) => b.includes(NEEDS_INPUT))) issues.push({ slide: i + 1, id: s.id, kind: '작성 필요', detail: '근거 자료가 없어 담당자 작성이 필요한 내용이 있습니다.' });
  });
  return issues;
}

// ───────── 근거 자료 → 슬라이드(규칙) ─────────
const KW = {
  ppe: /보호구|안전모|안전화|안전대|장갑|보안경|마스크|귀마개|방진|보호복/,
  emergency: /비상\s*(조치|연락|대피|상황|대응)|대피|응급|119|신고|구조|소화/,
  checkpoint: /점검|확인|측정|검사/,
  procedure: /순서|절차|단계|전에|후에|먼저/,
};
export function sourceLines(recs) {
  const L = { purpose: [], law: [], lawChange: [], incident: [], cause: [], hazard: [], rules: [], company: [], ra: [], checklist: [], refs: [], all: [] };
  const add = (k, text, id) => { const t = clip(text, 220); if (t && !L[k].some((x) => x.text === t)) L[k].push({ text: t, id }); if (t && k !== 'refs') L.all.push({ text: t, id }); };
  for (const r of recs) {
    const d = r.data; const id = r.id;
    const ref = `${r.code} ${d.title || d.name || ''}${d.url ? ` — ${d.url}` : ''}`;
    add('refs', ref, id);
    if (r.type === 'law_change') {
      add('law', `${d.title}${d.articles ? ` (${d.articles})` : ''}${d.effectiveAt ? ` — 시행 ${d.effectiveAt}` : ''}`, id);
      for (const x of linesOf(d.keyChanges, 6)) add('lawChange', x, id);
      for (const x of linesOf(d.obligations, 6)) add('rules', x, id);
      for (const x of linesOf(d.workerItems, 6)) add('rules', x, id);
    } else if (r.type === 'law') {
      add('law', `${d.name}${d.kind ? ` (${d.kind})` : ''}`, id);
    } else if (r.type === 'incident') {
      add('incident', `${d.occurredAt ? `${d.occurredAt} ` : ''}${d.accidentType ? `[${d.accidentType}] ` : ''}${d.title}`, id);
      for (const x of linesOf(d.overview, 3)) add('incident', x, id);
      for (const x of linesOf(d.directCause, 3)) add('cause', x, id);
      for (const x of linesOf(d.mgmtCause, 3)) add('cause', x, id);
      for (const x of linesOf(d.prevention, 5)) add('rules', x, id);
    } else if (r.type === 'hazard') {
      add('hazard', `${d.name}${d.description ? ` — ${clip(d.description, 120)}` : ''}`, id);
      for (const x of linesOf(d.measures, 5)) add('rules', x, id);
      for (const x of linesOf(d.laws, 3)) add('law', x, id);
    } else if (r.type === 'regdoc') {
      add('company', `${d.title}${d.docNo ? ` (${d.docNo})` : ''}`, id);
      for (const x of linesOf(d.stricter, 4)) add('company', x, id);
    } else if (r.type === 'ra') {
      for (const x of linesOf(d.content, 5)) add('ra', x, id);
      for (const x of linesOf(d.analysis, 3)) add('ra', x, id);
    } else if (r.type === 'checklist') {
      for (const it of (d.items || []).slice(0, 12)) add('checklist', it.text || it.title || '', id);
    } else if (r.type === 'info') {
      for (const x of linesOf(d.summary, 4)) add('purpose', x, id);
    } else if (r.type === 'content') {
      for (const x of linesOf(d.purpose, 4)) add('purpose', x, id);
      for (const x of linesOf(d.message, 4)) add('rules', x, id);
    }
  }
  return L;
}

export function buildRuleSlides(meta, recs, blocks) {
  const L = sourceLines(recs);
  const pick = (k, n = 7) => L[k].slice(0, n);
  const byKw = (re, n = 7) => [...L.rules, ...L.company, ...L.ra, ...L.checklist].filter((x) => re.test(x.text)).slice(0, n); // 수칙·사내기준·위험성평가 문장에서만
  const mk = (block, title, items, extra = {}) => {
    const has = items.length > 0;
    return { block, layout: 'bullets', title, bullets: has ? items.map((x) => x.text) : [NEEDS_INPUT], sources: [...new Set(items.map((x) => x.id))], needsInput: !has, ...extra };
  };
  const chosen = PPT_BLOCKS.filter((b) => blocks.includes(b.key)).map((b) => b.key);
  const slides = [];
  for (const k of chosen) {
    if (k === 'cover') slides.push({ block: k, layout: 'title', title: meta.title, bullets: [meta.target || '', [meta.orgName, kstToday()].filter(Boolean).join(' · ')].filter(Boolean), notes: PPT_LEGAL_NOTE });
    else if (k === 'purpose') slides.push(meta.purpose ? { block: k, layout: 'bullets', title: '교육 목적', bullets: linesOf(meta.purpose, 6).length ? linesOf(meta.purpose, 6) : [clip(meta.purpose, 300)] } : mk(k, '교육 목적', pick('purpose', 5)));
    else if (k === 'agenda') { const items = chosen.filter((x) => !['cover', 'agenda', 'closing'].includes(x)).map((x, i) => `${i + 1}. ${BLOCK_LABEL[x]}`); const half = Math.ceil(items.length / 2); slides.push(items.length > 7 ? { block: k, layout: 'twoCol', title: '목차', bullets: items.slice(0, half), bullets2: items.slice(half), fontSize: 16 } : { block: k, layout: 'bullets', title: '목차', bullets: items }); }
    else if (k === 'overview') slides.push({ block: k, layout: 'table', title: '교육 개요', bullets: [], table: { cols: ['항목', '내용'], rows: [['교육 구분', meta.target || NEEDS_INPUT], ['교육 대상', meta.audience || NEEDS_INPUT], ['교육 시간', meta.durationMin ? `${meta.durationMin}분(법정 시간 충족 여부는 담당자 확인)` : NEEDS_INPUT], ['업종', (meta.industries || []).join(', ') || '-']] }, needsInput: !meta.audience || !meta.durationMin });
    else if (k === 'law') slides.push(mk(k, '관련 법령·기준', pick('law')));
    else if (k === 'lawChange') slides.push(mk(k, '법령 개정 사항', pick('lawChange')));
    else if (k === 'incident') slides.push(mk(k, '재해 사례', pick('incident', 6)));
    else if (k === 'cause') slides.push(mk(k, '사고 원인', pick('cause', 6)));
    else if (k === 'hazard') slides.push(mk(k, '주요 위험요인', pick('hazard')));
    else if (k === 'rules') slides.push(mk(k, '안전수칙', pick('rules', 8)));
    else if (k === 'procedure') slides.push(mk(k, '작업 절차', byKw(KW.procedure)));
    else if (k === 'ppe') slides.push(mk(k, '보호구', byKw(KW.ppe)));
    else if (k === 'checkpoint') { const c = pick('checklist', 8); slides.push(mk(k, '점검 포인트', c.length ? c : byKw(KW.checkpoint))); }
    else if (k === 'emergency') slides.push(mk(k, '비상조치', byKw(KW.emergency)));
    else if (k === 'company') slides.push(mk(k, '사내 기준', pick('company')));
    else if (k === 'ra') slides.push(mk(k, '위험성평가 반영 사항', pick('ra')));
    else if (k === 'checklist') { const c = pick('checklist', 10); slides.push(c.length ? { block: k, layout: 'table', title: '체크리스트', bullets: [], table: { cols: ['점검 항목', '확인'], rows: c.map((x) => [x.text, '□']) }, sources: [...new Set(c.map((x) => x.id))] } : mk(k, '체크리스트', [])); }
    else if (k === 'quiz') { const r = pick('rules', 4); slides.push(r.length ? { block: k, layout: 'bullets', title: '확인 퀴즈(O/X)', bullets: r.map((x, i) => `Q${i + 1}. ${x.text} (O / X)`), notes: '정답: 모두 O — 교육 내용(안전수칙)에서 그대로 만든 문항입니다.', sources: [...new Set(r.map((x) => x.id))] } : mk(k, '확인 퀴즈', [])); }
    else if (k === 'summary') { const s = [...pick('rules', 2), ...pick('cause', 1), ...pick('lawChange', 1)]; slides.push(mk(k, '핵심 요약', s)); }
    else if (k === 'qna') slides.push({ block: k, layout: 'title', title: '질의응답', bullets: ['궁금한 점을 질문해 주세요.'] });
    else if (k === 'refs') slides.push(mk(k, '참고자료·출처', pick('refs', 10)));
    else if (k === 'closing') slides.push({ block: k, layout: 'title', title: '수고하셨습니다', bullets: ['교육 실시 기록(일시·대상자·교육시간·서명)은 별도로 작성·보관합니다.'], notes: PPT_LEGAL_NOTE });
  }
  return slides.map((s, i) => sanitizeSlide({ ...s, fontSize: s.fontSize || (s.layout === 'title' ? 22 : DEFAULT_SIZES.body), id: `s${i + 1}${crypto.randomBytes(3).toString('hex')}` }, i));
}

// ───────── AI(선택): 발췌문만 전송, 근거 없는 조문 번호 제거 ─────────
const AI_BLOCKS = ['purpose', 'law', 'lawChange', 'incident', 'cause', 'hazard', 'rules', 'procedure', 'ppe', 'checkpoint', 'emergency', 'company', 'ra', 'quiz', 'summary'];
export const artNums = (t) => [...String(t || '').matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g)].map((m) => (m[2] ? `${m[1]}-${m[2]}` : m[1]));
export function excerptOf(recs) {
  const L = sourceLines(recs);
  return Object.entries(L).filter(([k]) => k !== 'all').map(([k, arr]) => (arr.length ? `[${k}]\n${arr.map((x) => `- ${x.text}`).join('\n')}` : '')).filter(Boolean).join('\n\n');
}
function validateAi(slidesIn, blocks, srcText) {
  const allowed = new Set(artNums(srcText));
  let dropped = 0;
  const out = [];
  for (const s of (Array.isArray(slidesIn) ? slidesIn : [])) {
    if (!blocks.includes(s?.block) || !AI_BLOCKS.includes(s.block)) continue;
    // 근거 자료에 없는 조문 번호(3-E) + 5.5-D 법령명·수치·통계·신뢰도 표현 문장 제외
    const bullets = (s.bullets || []).map((b) => clip(b, 220)).filter((b) => { const bad = artNums(b).some((n) => !allowed.has(n)) || (b && (unknownLaws(b, srcText).length > 0 || !!factProblems(b, srcText))); if (bad) dropped++; return b && !bad; });
    if (!bullets.length) continue;
    out.push({ block: s.block, title: clip(s.title || BLOCK_LABEL[s.block], 80), bullets: bullets.slice(0, 7), notes: clip(s.notes, 800) });
  }
  return { slides: out, dropped };
}
async function aiSlides(meta, recs, blocks, only = null) {
  const src = excerptOf(recs);
  const target = only ? [only] : blocks.filter((b) => AI_BLOCKS.includes(b));
  const r = await aiJson({
    kind: only ? 'slide' : 'ppt',
    system: `당신은 사업장 안전보건교육 자료 초안을 만드는 도우미입니다.\n${AI_RULES}\n- 교육 대상: ${meta.target || '미지정'}. 근로자가 이해하기 쉬운 짧은 문장(한 줄 40자 이내)으로 씁니다.\n- <자료>에 없는 내용은 만들지 말고, 해당 구성 요소는 빼세요.`,
    input: `교육 제목: ${meta.title}\n만들 구성 요소: ${target.map((b) => `${b}(${BLOCK_LABEL[b]})`).join(', ')}\n<자료>\n${src}\n</자료>`,
    schema: '{"slides":[{"block":"구성요소 키","title":"슬라이드 제목","bullets":["…"],"notes":"발표자 메모"}]}',
  });
  return { ...validateAi(r.data?.slides, target, src), cached: r.cached, model: r.model };
}

// ───────── 저장(슬라이드 JSON은 Storage에) ─────────
const slidesPath = (id) => `ppt/${id}.json`;
async function loadSlides(id) {
  try { const [buf] = await fbucket().file(slidesPath(id)).download(); return JSON.parse(buf.toString('utf8')).slides || []; } catch { return []; }
}
async function saveSlides(rec, slides, userId, action = 'ppt-slides') {
  const clean = slides.slice(0, 80).map((s, i) => sanitizeSlide(s, i));
  await fbucket().file(slidesPath(rec.id)).save(JSON.stringify({ v: 1, savedAt: now(), slides: clean }), { contentType: 'application/json', resumable: false });
  const issues = checkSlides(clean, rec.data.ratio);
  updateRecord(rec.id, { slideCount: clean.length, estMinutes: estimateMinutes(clean), overflow: issues.filter((x) => /넘침/.test(x.kind)).length, aiUsed: clean.some((s) => s.ai), slidesSavedAt: now() }, { userId, action, noHistory: action === 'ppt-autosave' });
  return { slides: clean, issues };
}

// ───────── 그림 ─────────
async function imageData(fileId, rec) {
  const f = getFile(fileId);
  if (!f || (f.record_id !== rec.id && !canSeeFile(f))) return null;
  const [buf] = await fbucket().file(f.storage_path).download();
  const png = buf[0] === 0x89 && buf[1] === 0x50; const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!png && !jpg) return null;
  return { buf, png, jpg };
}
const canSeeFile = (f) => !!f; // 같은 기관 내부 파일(로고 등) 허용 — 호출 전에 권한 확인됨

// ───────── PPTX ─────────
export async function buildPptx(rec, slides) {
  const d = PPT_DESIGNS[rec.data.design] || PPT_DESIGNS['화이트 기본'];
  const ratio = PPT_RATIOS[rec.data.ratio] ? rec.data.ratio : '16:9';
  const { w, h } = PPT_RATIOS[ratio];
  const PptxGen = libs().pptxgen; const p = new PptxGen(); p.layout = PPT_RATIOS[ratio].layout; p.title = rec.data.title; p.company = rec.data.orgName || ''; p.author = 'Safety Intelligence';
  p.theme = { headFontFace: PPT_FONT, bodyFontFace: PPT_FONT };
  const logo = rec.data.logoFileId ? await imageData(rec.data.logoFileId, rec).catch(() => null) : null;
  const ch = rec.data.characterFileId ? await imageData(rec.data.characterFileId, rec).catch(() => null) : null;
  const dataUrl = (im) => `${im.png ? 'image/png' : 'image/jpeg'};base64,${im.buf.toString('base64')}`;
  for (const [i, s] of slides.entries()) {
    const sl = p.addSlide(); sl.background = { color: d.bg };
    const bx = slideBoxes(ratio, s.layout);
    if (s.layout === 'title') {
      sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w, h: 0.25, fill: { color: d.accent }, line: { color: d.accent } });
      sl.addText(s.title, { ...bx.title, fontFace: PPT_FONT, fontSize: DEFAULT_SIZES.cover, bold: true, color: d.titleBg ? d.titleBg : d.title, align: 'center', valign: 'middle', fit: 'none' });
      if (s.bullets.length) sl.addText(s.bullets.join('\n'), { ...bx.body, fontFace: PPT_FONT, fontSize: s.fontSize, color: d.sub, align: 'center', valign: 'top' });
      if (ch && ['cover', 'closing'].includes(s.block)) sl.addImage({ data: dataUrl(ch), x: w - 2.3, y: h - 2.6, w: 1.8, h: 1.8, sizing: { type: 'contain', w: 1.8, h: 1.8 } });
    } else {
      if (d.titleBg) sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w, h: bx.title.y + bx.title.h + 0.05, fill: { color: d.titleBg }, line: { color: d.titleBg } });
      else sl.addShape(p.ShapeType.line, { x: bx.title.x, y: bx.title.y + bx.title.h + 0.05, w: bx.title.w, h: 0, line: { color: d.accent, width: 2 } });
      sl.addText(s.title, { ...bx.title, fontFace: PPT_FONT, fontSize: DEFAULT_SIZES.title, bold: true, color: d.title, valign: 'middle' });
      const bulletText = (items, box) => { if (box && items.length) sl.addText(items.map((t) => ({ text: t, options: { bullet: { indent: 18 }, paraSpaceAfter: 6 } })), { ...box, fontFace: PPT_FONT, fontSize: s.fontSize, color: d.text, valign: 'top' }); };
      if (s.table && bx.body) {
        const fz = Math.min(s.fontSize, 16);
        const rows = [s.table.cols.map((c) => ({ text: c, options: { bold: true, color: 'FFFFFF', fill: { color: d.accent } } })), ...s.table.rows.map((r) => r.map((c) => ({ text: c })))];
        sl.addTable(rows, { x: bx.body.x, y: bx.body.y, w: bx.body.w, fontFace: PPT_FONT, fontSize: fz, color: d.text, border: { type: 'solid', color: 'B8C4D8', pt: 0.75 }, valign: 'middle' });
      } else {
        bulletText(s.bullets, bx.body); bulletText(s.bullets2, bx.body2);
      }
      if (s.image && bx.image) {
        const im = await imageData(s.image.fileId, rec).catch(() => null);
        if (im) sl.addImage({ data: dataUrl(im), ...bx.image, sizing: { type: 'contain', w: bx.image.w, h: bx.image.h } });
        const cap = [s.image.ai ? AI_IMAGE_LABEL : '', s.image.caption, s.image.source ? `출처: ${s.image.source}` : '', s.image.license ? `(${s.image.license})` : ''].filter(Boolean).join(' · ');
        if (cap) sl.addText(cap, { ...bx.caption, fontFace: PPT_FONT, fontSize: 10, color: d.sub, italic: !!s.image.ai });
      }
    }
    if (logo) sl.addImage({ data: dataUrl(logo), x: w - 1.4, y: 0.12, w: 1.1, h: 0.45, sizing: { type: 'contain', w: 1.1, h: 0.45 } });
    if (s.layout !== 'title') sl.addText(`${i + 1}`, { x: w - 0.9, y: h - 0.45, w: 0.6, h: 0.3, fontFace: PPT_FONT, fontSize: 10, color: d.sub, align: 'right' });
    const notes = [s.notes, s.ai ? '[AI 초안 — 담당자 검토 필요]' : '', s.needsInput ? '[근거 자료 없음 — 담당자 작성 필요]' : ''].filter(Boolean).join('\n');
    if (notes) sl.addNotes(notes);
  }
  return p.write({ outputType: 'nodebuffer' });
}

// ───────── PDF ─────────
// 단어 단위로 위치를 계산해 그린다(일부 PDF 뷰어의 공백 폭 차이 방지)
export function drawLine(pg, text, x, y, size, font, color) {
  let cx = x;
  for (const part of String(text).split(/( +)/)) {
    if (!part) continue;
    if (/^ +$/.test(part)) { cx += textWidth(part, size); continue; }
    pg.drawText(part, { x: cx, y, size, font, color });
    cx += textWidth(part, size);
  }
}
const hex = (c) => libs().pdfLib.rgb(parseInt(c.slice(0, 2), 16) / 255, parseInt(c.slice(2, 4), 16) / 255, parseInt(c.slice(4, 6), 16) / 255);
export async function buildPdf(rec, slides) {
  const d = PPT_DESIGNS[rec.data.design] || PPT_DESIGNS['화이트 기본'];
  const ratio = PPT_RATIOS[rec.data.ratio] ? rec.data.ratio : '16:9';
  const { w, h } = PPT_RATIOS[ratio]; const W = w * 72; const H = h * 72;
  const pdf = await libs().pdfLib.PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
  pdf.setTitle(rec.data.title); pdf.setProducer('Safety Intelligence'); pdf.setCreator('Safety Intelligence');
  const F = fonts();
  const reg = await pdf.embedFont(F.regular, { subset: false }); const bold = await pdf.embedFont(F.bold, { subset: false });
  const embed = async (fileId) => { const im = fileId ? await imageData(fileId, rec).catch(() => null) : null; return im ? (im.png ? pdf.embedPng(im.buf) : pdf.embedJpg(im.buf)) : null; };
  const logo = await embed(rec.data.logoFileId); const ch = await embed(rec.data.characterFileId);
  for (const [i, s] of slides.entries()) {
    const pg = pdf.addPage([W, H]);
    pg.drawRectangle({ x: 0, y: 0, width: W, height: H, color: hex(d.bg) });
    const bx = slideBoxes(ratio, s.layout);
    const Y = (box) => H - box.y * 72; // 상자 위쪽 y(pt)
    const text = (lines, box, size, font, color, { align = 'left', indent = 0, bullet = false } = {}) => {
      const x0 = box.x * 72 + PAD * 72;
      let y = Y(box) - PAD * 72 - size;
      for (const ln of lines) {
        if (y < H - (box.y + box.h) * 72 - size * 0.3) break; // 상자 밖은 그리지 않음(넘침 검사로 경고)
        if (bullet && ln.first) pg.drawText('•', { x: x0, y, size, font, color });
        const x = bullet ? x0 + indent : align === 'center' ? box.x * 72 + (box.w * 72 - textWidth(ln.text, size)) / 2 : x0;
        if (ln.text) drawLine(pg, ln.text, x, y, size, font, color);
        y -= size * LH + (ln.last ? size * 0.35 : 0);
      }
    };
    const para = (items, box, size, bullet) => items.flatMap((t) => { const ls = wrap(t, size, (box.w - 2 * PAD) * 72 - (bullet ? INDENT * 72 : 0)); return ls.map((x, k) => ({ text: x, first: k === 0, last: k === ls.length - 1 })); });
    if (s.layout === 'title') {
      pg.drawRectangle({ x: 0, y: H - 18, width: W, height: 18, color: hex(d.accent) });
      text(para([s.title], bx.title, DEFAULT_SIZES.cover, false), bx.title, DEFAULT_SIZES.cover, bold, hex(d.titleBg || d.title), { align: 'center' });
      if (s.bullets.length) text(para(s.bullets, bx.body, s.fontSize, false), bx.body, s.fontSize, reg, hex(d.sub), { align: 'center' });
      if (ch && ['cover', 'closing'].includes(s.block)) { const sc = ch.scaleToFit(130, 130); pg.drawImage(ch, { x: W - 165, y: 40, width: sc.width, height: sc.height }); }
    } else {
      if (d.titleBg) pg.drawRectangle({ x: 0, y: H - (bx.title.y + bx.title.h + 0.05) * 72, width: W, height: (bx.title.y + bx.title.h + 0.05) * 72, color: hex(d.titleBg) });
      else pg.drawLine({ start: { x: bx.title.x * 72, y: H - (bx.title.y + bx.title.h + 0.05) * 72 }, end: { x: (bx.title.x + bx.title.w) * 72, y: H - (bx.title.y + bx.title.h + 0.05) * 72 }, thickness: 2, color: hex(d.accent) });
      const tl = para([s.title], bx.title, DEFAULT_SIZES.title, false);
      const tbox = { ...bx.title, y: bx.title.y + Math.max(0, (bx.title.h * 72 - tl.length * DEFAULT_SIZES.title * LH) / 2) / 72 - 0.05 };
      text(tl, tbox, DEFAULT_SIZES.title, bold, hex(d.title));
      if (s.table && bx.body) {
        const fz = Math.min(s.fontSize, 16); const cw = (bx.body.w * 72) / Math.max(1, s.table.cols.length);
        let y = Y(bx.body);
        for (const [ri, row] of [s.table.cols, ...s.table.rows].entries()) {
          const cells = row.map((c) => wrap(c, fz, cw - 8)); const rh = Math.max(1, ...cells.map((c) => c.length)) * fz * LH + 8;
          if (y - rh < H - (bx.body.y + bx.body.h) * 72) break;
          cells.forEach((lines, ci) => {
            const x = bx.body.x * 72 + ci * cw;
            pg.drawRectangle({ x, y: y - rh, width: cw, height: rh, color: ri === 0 ? hex(d.accent) : hex(ri % 2 ? 'FFFFFF' : d.band), borderColor: hex('B8C4D8'), borderWidth: 0.75 });
            lines.forEach((ln, li) => drawLine(pg, ln, x + 4, y - 4 - fz - li * fz * LH, fz, ri === 0 ? bold : reg, ri === 0 ? hex('FFFFFF') : hex(d.text)));
          });
          y -= rh;
        }
      } else {
        if (bx.body && s.bullets.length) text(para(s.bullets, bx.body, s.fontSize, true), bx.body, s.fontSize, reg, hex(d.text), { bullet: true, indent: INDENT * 72 });
        if (bx.body2 && s.bullets2.length) text(para(s.bullets2, bx.body2, s.fontSize, true), bx.body2, s.fontSize, reg, hex(d.text), { bullet: true, indent: INDENT * 72 });
      }
      if (s.image && bx.image) {
        const im = await embed(s.image.fileId);
        if (im) { const sc = im.scaleToFit(bx.image.w * 72, bx.image.h * 72); pg.drawImage(im, { x: bx.image.x * 72 + (bx.image.w * 72 - sc.width) / 2, y: H - (bx.image.y * 72) - sc.height, width: sc.width, height: sc.height }); }
        const cap = [s.image.ai ? AI_IMAGE_LABEL : '', s.image.caption, s.image.source ? `출처: ${s.image.source}` : '', s.image.license ? `(${s.image.license})` : ''].filter(Boolean).join(' · ');
        if (cap) text(para([cap], bx.caption, 10, false), bx.caption, 10, reg, hex(d.sub));
      }
      pg.drawText(String(i + 1), { x: W - 40, y: 18, size: 10, font: reg, color: hex(d.sub) });
    }
    if (logo) { const sc = logo.scaleToFit(80, 32); pg.drawImage(logo, { x: W - 100, y: H - 42, width: sc.width, height: sc.height }); }
  }
  return Buffer.from(await pdf.save());
}

// ───────── 주제 추천(규칙, AI 없음) ─────────
const SEASON = [
  { months: [2, 3, 4], topic: '해빙기 붕괴·낙석 위험', kw: /붕괴|낙석|해빙|토사|사면/ },
  { months: [6, 7, 8, 9], topic: '여름철 온열질환 예방', kw: /온열|폭염|열사병|더위/ },
  { months: [6, 7, 8], topic: '장마철 감전·침수 위험', kw: /감전|침수|우기|장마|누전/ },
  { months: [11, 12, 1, 2], topic: '동절기 화재·한랭질환·미끄러짐', kw: /화재|한랭|동절기|결빙|미끄러/ },
];
export function topicRecommendations() {
  const today = kstToday(); const month = Number(today.slice(5, 7));
  const recent = (iso, days) => iso && daysBetween(String(iso).slice(0, 10), today) <= days && daysBetween(String(iso).slice(0, 10), today) >= -days;
  const sites = allRecords({ type: 'site' }).filter((s) => !s.demo);
  const myInd = new Set(sites.map((s) => s.data.industry).filter(Boolean));
  const ppts = allRecords({ type: 'ppt' }).filter((p) => p.data.status !== '폐기');
  const existingFor = (srcId, title) => ppts.find((p) => (p.data.sourceIds || []).includes(String(srcId))) || ppts.find((p) => title && p.data.title === title);
  const out = [];
  const push = (o) => { const ex = existingFor(o.sourceIds?.[0], o.topic); const isUpdate = !!ex && (o.basisDate || '') > String(ex.createdAt || '').slice(0, 10); if (ex && !isUpdate && o.criterion !== TOPIC_CRITERIA[8]) return; out.push({ slides: 10, ...o, kind: ex ? '갱신(기존 자료 있음)' : '신규', existing: ex ? { id: ex.id, code: ex.code, title: ex.data.title } : null }); };
  // 1 법령 개정·시행 예정
  for (const c of allRecords({ type: 'law_change' }).filter((c) => !c.demo && (c.data.eduNeeded || recent(c.data.effectiveAt, 120))).slice(0, 8))
    push({ criterion: TOPIC_CRITERIA[0], topic: `${clip(c.data.title, 60)} 교육`, reason: c.data.eduNeeded ? '법령 변경 검토에서 교육 필요로 표시됨' : `시행일 ${c.data.effectiveAt} 전후 120일 이내`, sourceIds: [c.id], basis: `${c.code} ${clip(c.data.title, 60)}`, basisDate: c.data.effectiveAt || '', target: '근로자 정기교육', industries: c.data.industries || [], priority: c.data.eduNeeded ? '높음' : '보통' });
  // 2 최근 재해사례(당사 업종)
  const incs = allRecords({ type: 'incident' }).filter((r) => !r.demo && r.data.draftState !== '자동 반영(검토 전 초안)');
  for (const r of incs.filter((r) => recent(r.data.occurredAt || r.createdAt, 90) && (!myInd.size || (r.data.industries || []).some((x) => myInd.has(x)))).slice(0, 6))
    push({ criterion: TOPIC_CRITERIA[1], topic: `${r.data.accidentType || '재해'} 사례로 본 예방대책 — ${clip(r.data.title, 40)}`, reason: '최근 90일 이내 당사 업종 관련 재해사례', sourceIds: [r.id], basis: `${r.code} ${clip(r.data.title, 60)}`, basisDate: r.data.occurredAt || '', target: '근로자 정기교육', industries: r.data.industries || [], priority: '높음' });
  // 3 반복 재해 유형(최근 1년, 3건 이상)
  const cnt = {}; for (const r of incs.filter((r) => recent(r.data.occurredAt || r.createdAt, 365))) if (r.data.accidentType) (cnt[r.data.accidentType] ||= []).push(r);
  for (const [t, arr] of Object.entries(cnt).filter(([, a]) => a.length >= 3).sort((a, b) => b[1].length - a[1].length).slice(0, 4))
    push({ criterion: TOPIC_CRITERIA[2], topic: `${t} 재해 예방`, reason: `최근 1년 재해사례 ${arr.length}건이 같은 유형`, sourceIds: arr.slice(0, 5).map((r) => r.id), basis: `재해사례 ${arr.length}건`, basisDate: arr.map((r) => r.data.occurredAt || '').sort().pop() || '', target: '근로자 정기교육', industries: [...new Set(arr.flatMap((r) => r.data.industries || []))], priority: arr.length >= 5 ? '높음' : '보통' });
  // 4 계절·시기
  for (const s of SEASON.filter((x) => x.months.includes(month) || x.months.includes((month % 12) + 1))) {
    const hz = allRecords({ type: 'hazard' }).filter((hzd) => s.kw.test(`${hzd.data.name} ${(hzd.data.keywords || []).join(' ')}`)).slice(0, 4);
    const ic = incs.filter((r) => s.kw.test(`${r.data.title} ${r.data.accidentType || ''}`)).slice(0, 3);
    push({ criterion: TOPIC_CRITERIA[3], topic: s.topic, reason: `${month}월 전후 계절 위험(일반 안내)`, sourceIds: [...hz, ...ic].map((r) => r.id), basis: hz.length + ic.length ? `관련 위험요인 ${hz.length}건·재해사례 ${ic.length}건` : '근거 자료 없음(작성 필요)', basisDate: today, target: 'TBM(작업 전 안전점검회의)', industries: [], priority: '보통', slides: 6 });
  }
  // 5 위험성평가·위험요인
  for (const r of allRecords({ type: 'ra' }).filter((r) => !r.demo && r.data.reviewFlag).slice(0, 4))
    push({ criterion: TOPIC_CRITERIA[4], topic: `위험성평가 결과 공유 — ${clip(r.data.title, 40)}`, reason: '위험성평가 자료에 검토 필요 표시', sourceIds: [r.id], basis: `${r.code} ${clip(r.data.title, 60)}`, basisDate: String(r.updatedAt).slice(0, 10), target: '근로자 정기교육', industries: r.data.industries || [], priority: '보통' });
  // 6 인정심사 미흡사항
  for (const m of allRecords({ type: 'mock' }).filter((m) => !m.demo)) {
    const poor = (m.data.items || []).filter((it) => ['미충족', '일부 충족'].includes(it.met) || ['미흡 가능성', '증빙 부족'].includes(it.aiStatus)).slice(0, 5);
    if (poor.length) push({ criterion: TOPIC_CRITERIA[5], topic: `위험성평가 인정심사 미흡사항 보완 교육 — ${clip(m.data.title, 30)}`, reason: `모의심사 미흡·증빙 부족 ${poor.length}항목`, sourceIds: [m.id], basis: `${m.code} ${clip(m.data.title, 60)}`, basisDate: String(m.updatedAt).slice(0, 10), target: '관리감독자 정기교육', industries: [], priority: '높음' });
  }
  // 7 교육 연간계획
  const ym = (y, mm) => y * 12 + mm; const nowYm = ym(Number(today.slice(0, 4)), month);
  for (const c of allRecords({ type: 'content' }).filter((c) => !c.demo && c.data.eduYear && c.data.eduMonth && ym(c.data.eduYear, c.data.eduMonth) >= nowYm && ym(c.data.eduYear, c.data.eduMonth) <= nowYm + 1 && !['제작 완료', '배포 완료'].includes(c.data.status)).slice(0, 6))
    push({ criterion: TOPIC_CRITERIA[6], topic: c.data.title, reason: `정기교육 연간계획 ${c.data.eduYear}년 ${c.data.eduMonth}월 예정, 자료 미완성`, sourceIds: [c.id], basis: `${c.code} ${clip(c.data.title, 60)}`, basisDate: `${c.data.eduYear}-${String(c.data.eduMonth).padStart(2, '0')}-01`, target: c.data.contentType === '정기 안전보건교육' ? '근로자 정기교육' : (c.data.audience || '근로자 정기교육'), industries: c.data.industries || [], priority: '높음' });
  // 8 업종 특성
  for (const ind of myInd) {
    const hz = allRecords({ type: 'hazard' }).filter((x) => (x.data.keywords || []).some((k) => k.includes(ind)) || String(x.data.description || '').includes(ind)).slice(0, 5);
    const ic = incs.filter((r) => (r.data.industries || []).includes(ind)).slice(0, 3);
    if (hz.length + ic.length) push({ criterion: TOPIC_CRITERIA[7], topic: `${ind} 업종 주요 위험과 안전수칙`, reason: `당사 ${ind} 사업장 대상 업종 특화`, sourceIds: [...hz, ...ic].map((r) => r.id), basis: `위험요인 ${hz.length}건·재해사례 ${ic.length}건`, basisDate: today, target: '근로자 정기교육', industries: [ind], priority: '보통' });
  }
  // 9 기존 교육자료 갱신 필요(1년 경과 또는 근거 법령 변경 이후)
  for (const p of ppts) {
    const age = daysBetween(String(p.createdAt).slice(0, 10), today);
    const changed = (p.data.sourceIds || []).map((id) => getRecord(id)).filter((r) => r && r.updatedAt > p.createdAt);
    if (age >= 365 || changed.length) out.push({ criterion: TOPIC_CRITERIA[8], topic: p.data.title, reason: changed.length ? `근거 자료 ${changed.length}건이 PPT 작성 후 변경됨` : `작성 후 ${age}일 경과`, sourceIds: (p.data.sourceIds || []).map(Number), basis: changed.length ? changed.map((r) => r.code).join(', ') : `${p.code}`, basisDate: changed.length ? String(changed[0].updatedAt).slice(0, 10) : String(p.createdAt).slice(0, 10), target: p.data.target, industries: p.data.industries || [], priority: changed.length ? '높음' : '낮음', kind: '갱신(기존 자료 있음)', existing: { id: p.id, code: p.code, title: p.data.title }, slides: p.data.slideCount || 10 });
  }
  const rank = { 높음: 0, 보통: 1, 낮음: 2 };
  return out.sort((a, b) => rank[a.priority] - rank[b.priority] || String(b.basisDate).localeCompare(String(a.basisDate))).slice(0, 40)
    .map((o, i) => ({ no: i + 1, ...o, score: (o.priority === '높음' ? 3 : o.priority === '보통' ? 2 : 1) + Math.min(2, o.sourceIds.length), sources: o.sourceIds.map((id) => { const r = getRecord(id); return r ? { id: r.id, code: r.code, type: r.type, title: r.data.title || r.data.name } : null; }).filter(Boolean) }));
}

// ───────── 라우트 ─────────
export function pptBlockDefaults() {
  const s = getSettings().pptBlocks;
  const valid = (arr) => (Array.isArray(arr) ? arr.filter((k) => BLOCK_LABEL[k]) : null);
  return { defaults: valid(s?.defaults) || PPT_BLOCKS.filter((b) => b.def).map((b) => b.key), byTarget: Object.fromEntries(Object.entries(s?.byTarget || {}).filter(([t]) => OPT.pptTargets.includes(t)).map(([t, a]) => [t, valid(a)])) };
}

// 배포 환경 점검용(로그인 불필요): 저장 자료를 쓰지 않는 고정 1장으로 PPTX·PDF 생성 가능 여부만 확인. 인스턴스당 1회만 실제 생성.
let SELFTEST = null;
export function registerPptPublic(app, { wrap }) {
  app.get('/api/ppt/selftest', wrap(async (req, res) => {
    SELFTEST ||= (async () => {
      const rec = { id: 0, code: 'SELFTEST', data: { title: '자체 점검', ratio: '16:9', design: '화이트 기본' } };
      const slides = [sanitizeSlide({ id: 't', block: 'rules', layout: 'bullets', title: '한글 글꼴 점검', bullets: ['가나다 ABC 123'] }, 0)];
      const out = { at: now() };
      try { const b = await buildPptx(rec, slides); out.pptx = b.slice(0, 2).toString() === 'PK'; } catch (e) { out.pptx = false; out.pptxError = String(e.message).slice(0, 200); }
      try { const b = await buildPdf(rec, slides); out.pdf = b.slice(0, 4).toString() === '%PDF'; } catch (e) { out.pdf = false; out.pdfError = String(e.message).slice(0, 200); }
      return out;
    })();
    const r = await SELFTEST; if (!r.pptx || !r.pdf) SELFTEST = null;
    res.json(r);
  }));
}

export function registerPptRoutes(app, { wrap, requireEditor, requireAdmin }) {
  const getPpt = (req, res) => { const r = getRecord(req.params.id); if (!r || r.type !== 'ppt' || r.deletedAt || !canSee(req.user, r)) { bad(res, 'PPT 자료를 찾을 수 없습니다.', 404); return null; } return r; };
  const sourcesOf = (req, ids) => (ids || []).map((id) => getRecord(id)).filter((r) => r && !r.deletedAt && canSee(req.user, r));

  app.get('/api/ppt/config', requireEditor, wrap(async (req, res) => {
    const gate = await aiGate('ppt');
    res.json({ blocks: PPT_BLOCKS, ...pptBlockDefaults(), targets: OPT.pptTargets, designs: Object.keys(PPT_DESIGNS), ratios: Object.keys(PPT_RATIOS), ai: gate, legal: PPT_LEGAL_NOTE });
  }));
  app.put('/api/ppt/blocks', requireAdmin, wrap(async (req, res) => {
    const valid = (arr) => (Array.isArray(arr) ? [...new Set(arr.filter((k) => BLOCK_LABEL[k]))] : null);
    const defaults = valid(req.body?.defaults); if (!defaults?.length) return bad(res, '기본 구성 요소를 1개 이상 선택하세요.');
    const byTarget = {}; for (const [t, a] of Object.entries(req.body?.byTarget || {})) if (OPT.pptTargets.includes(t) && valid(a)?.length) byTarget[t] = valid(a);
    await setSettings({ pptBlocks: { defaults, byTarget } });
    res.json(pptBlockDefaults());
  }));
  app.get('/api/ppt/topics', requireEditor, wrap(async (req, res) => res.json({ criteria: TOPIC_CRITERIA, topics: topicRecommendations() })));

  // 1~4단계: 생성
  app.post('/api/ppts', requireEditor, wrap(async (req, res) => {
    const b = req.body || {};
    if (!String(b.title || '').trim()) return bad(res, '교육 제목을 입력하세요.');
    const blocks = (Array.isArray(b.blocks) ? b.blocks : pptBlockDefaults().defaults).filter((k) => BLOCK_LABEL[k]);
    if (!blocks.length) return bad(res, '구성 요소를 1개 이상 선택하세요.');
    const srcs = sourcesOf(req, b.sourceIds).slice(0, 30);
    const meta = { title: clip(b.title, 120), target: OPT.pptTargets.includes(b.target) ? b.target : '', purpose: clip(b.purpose, 1000), audience: clip(b.audience, 200), industries: (b.industries || []).filter((x) => OPT.industries.includes(x)), durationMin: Number(b.durationMin) || null, ratio: PPT_RATIOS[b.ratio] ? b.ratio : '16:9', design: PPT_DESIGNS[b.design] ? b.design : '화이트 기본', orgName: clip(b.orgName, 60) };
    let slides = buildRuleSlides(meta, srcs, blocks);
    let aiInfo = null;
    if (b.ai) {
      if (!srcs.length) return bad(res, 'AI 초안은 근거 자료를 1개 이상 선택해야 만들 수 있습니다.');
      const r = await aiSlides(meta, srcs, blocks);
      for (const a of r.slides) { const i = slides.findIndex((s) => s.block === a.block); if (i >= 0) slides[i] = sanitizeSlide({ ...slides[i], title: a.title, bullets: a.bullets, notes: a.notes, ai: true, needsInput: false }, i); }
      aiInfo = { applied: r.slides.length, dropped: r.dropped, cached: r.cached };
    }
    const rec = await createRecord('ppt', { ...meta, status: '초안(검토 전)', sourceIds: srcs.map((s) => String(s.id)), blocks }, { userId: req.user.uid });
    for (const s of srcs) link(rec.id, s.id);
    const out = await saveSlides(rec, slides, req.user.uid, 'ppt-create');
    await commit();
    res.json({ record: getRecord(rec.id), ...out, ai: aiInfo });
  }));

  // 5단계: 편집
  app.get('/api/ppts/:id/slides', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const slides = await loadSlides(rec.id);
    res.json({ slides, issues: checkSlides(slides, rec.data.ratio), estMinutes: estimateMinutes(slides), images: allFilesMeta().filter((f) => f.record_id === rec.id && /\.(png|jpe?g)$/i.test(f.original_name)).map((f) => ({ id: f.id, name: f.original_name })) });
  }));
  app.put('/api/ppts/:id/slides', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    if (!Array.isArray(req.body?.slides)) return bad(res, 'slides 배열이 필요합니다.');
    const patch = {};
    if (PPT_RATIOS[req.body.ratio]) patch.ratio = req.body.ratio;
    if (PPT_DESIGNS[req.body.design]) patch.design = req.body.design;
    for (const k of ['logoFileId', 'characterFileId']) if (k in req.body) patch[k] = Number(req.body[k]) || null;
    if (Object.keys(patch).length) updateRecord(rec.id, patch, { userId: req.user.uid });
    const out = await saveSlides(getRecord(rec.id), req.body.slides, req.user.uid, req.body.autosave ? 'ppt-autosave' : 'ppt-slides');
    await commit();
    res.json({ record: getRecord(rec.id), ...out, estMinutes: estimateMinutes(out.slides) });
  }));
  // 슬라이드 하나 다시 만들기(규칙 또는 AI)
  app.post('/api/ppts/:id/slides/:sid/regenerate', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const slides = await loadSlides(rec.id);
    const i = slides.findIndex((s) => s.id === req.params.sid); if (i < 0) return bad(res, '슬라이드를 찾을 수 없습니다.', 404);
    const block = slides[i].block; if (!BLOCK_LABEL[block]) return bad(res, '직접 추가한 슬라이드는 다시 만들 수 없습니다.');
    const srcs = sourcesOf(req, rec.data.sourceIds);
    let next;
    if (req.body?.mode === 'ai') {
      if (!srcs.length) return bad(res, '근거 자료가 없어 AI로 다시 만들 수 없습니다.');
      if (!AI_BLOCKS.includes(block)) return bad(res, '이 구성 요소는 AI로 만들지 않습니다(규칙으로 다시 만들기 사용).');
      const r = await aiSlides(rec.data, srcs, [block], block);
      const a = r.slides[0]; if (!a) return bad(res, `AI가 근거 자료로 이 슬라이드를 만들지 못했습니다${r.dropped ? `(근거 없는 조문 ${r.dropped}건 제외)` : ''}. 기존 내용을 유지합니다.`, 422);
      next = { ...slides[i], title: a.title, bullets: a.bullets, notes: a.notes, ai: true, needsInput: false };
    } else {
      const r = buildRuleSlides(rec.data, srcs, [block])[0];
      next = { ...r, id: slides[i].id, fontSize: slides[i].fontSize, image: slides[i].image };
    }
    slides[i] = next;
    const out = await saveSlides(rec, slides, req.user.uid, 'ppt-regenerate');
    await commit();
    res.json({ ...out, slide: out.slides[i] });
  }));

  // 6단계: 출력
  const fname = (rec, ext) => `${String(rec.data.title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}.${ext}`;
  app.get('/api/ppts/:id/pptx', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const buf = await buildPptx(rec, await loadSlides(rec.id));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname(rec, 'pptx'))}`);
    res.end(buf);
  }));
  app.get('/api/ppts/:id/pdf', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const buf = await buildPdf(rec, await loadSlides(rec.id));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname(rec, 'pdf'))}`);
    res.end(buf);
  }));
  // 5-J 퀴즈·정답지·유인물(슬라이드 근거 문장 그대로, AI 호출 없음)
  app.get('/api/ppts/:id/quiz', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    res.json(quizFromSlides(await loadSlides(rec.id)));
  }));
  app.get('/api/ppts/:id/handout', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const html = handoutHtml({ title: rec.data.title, target: rec.data.target || '', orgName: rec.data.orgName || '' }, await loadSlides(rec.id));
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname(rec, 'html').replace(/\.html$/, '_유인물.html'))}`);
    res.end(html);
  }));
  app.post('/api/ppts/:id/library', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const slides = await loadSlides(rec.id); if (!slides.length) return bad(res, '슬라이드가 없습니다.');
    const issues = checkSlides(slides, rec.data.ratio);
    if (rec.data.status === '초안(검토 전)' && !req.body?.confirmDraft) return bad(res, '검토 전 초안입니다. 검토 상태를 바꾸거나, 초안 그대로 등록함을 확인하세요.', 409);
    if (issues.some((x) => /넘침/.test(x.kind)) && !req.body?.confirmOverflow) return bad(res, `글자가 상자를 넘는 슬라이드가 ${issues.filter((x) => /넘침/.test(x.kind)).length}장 있습니다. 수정하거나 그대로 등록함을 확인하세요.`, 409);
    const [pptx, pdf] = [await buildPptx(rec, slides), await buildPdf(rec, slides)];
    const prev = rec.data.docId ? getRecord(rec.data.docId) : null;
    const version = prev ? `v${(Number(String(prev.data.version || 'v1').replace(/\D/g, '')) || 1) + 1}` : 'v1';
    const doc = await createRecord('doc', { title: rec.data.title, category: '안전보건교육 자료', version, isLatest: true, inUse: false, industries: rec.data.industries || [], tags: ['교육 PPT', rec.data.target].filter(Boolean), description: `${rec.code} 교육 PPT에서 생성(상태: ${rec.data.status}${rec.data.aiUsed ? ', AI 초안 포함' : ''}). ${PPT_LEGAL_NOTE}` }, { userId: req.user.uid });
    if (prev) updateRecord(prev.id, { isLatest: false }, { userId: req.user.uid });
    for (const [buf, ext, mime] of [[pptx, 'pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'], [pdf, 'pdf', 'application/pdf']]) {
      const id = await allocId();
      const path = `files/${doc.id}/${id}-${crypto.randomBytes(6).toString('hex')}`;
      await fbucket().file(path).save(buf, { contentType: mime, resumable: false });
      putFile({ id, record_id: doc.id, original_name: fname(rec, ext), storage_path: path, mime, size: buf.length, uploaded_by: req.user.uid, uploaded_at: now() });
    }
    link(rec.id, doc.id);
    updateRecord(rec.id, { status: '자료실 등록', docId: doc.id }, { userId: req.user.uid, action: 'ppt-library' });
    addHistory(doc.id, req.user.uid, 'ppt-library', [{ field: '_from', from: '', to: rec.code }]);
    await commit();
    res.json({ record: getRecord(rec.id), doc: getRecord(doc.id), issues });
  }));
}
