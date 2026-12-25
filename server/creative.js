// 3-5 웹툰·포스터·카드뉴스·TBM 자료·홈페이지 게시글 제작
// - 근거 자료 문장으로 규칙 초안(없으면 "(담당자 작성 필요)"), AI 문장 초안은 선택(발췌·개인정보 가림, 근거 없는 조문 번호 제외)
// - 출력: SVG(shared/creative.js) → PNG(resvg, 실제 픽셀 검증)·JPG·PDF(인쇄 크기)·ZIP, TBM은 DOCX, 홈페이지는 HTML·텍스트·묶음
// - 그림: 첨부 업로드·그림 라이브러리(볼 수 있는 자료의 PNG/JPG)·기호 템플릿·설명 복사. 외부 유료 그림 생성은 기본 꺼짐·미연동
// - 서명 자동 생성 없음, 외부 자동 게시 없음, 생성 결과를 '생성 완료'로 꾸며 표시하지 않음(실제 파일을 만든 경우만 결과 반환)
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { zipSync, strToU8 } from 'fflate';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel } from 'docx';
import { OPT } from '../shared/schema.js';
import { fitCuts,
  CREATIVE_KINDS, POSTER_TYPES, DESIGNS, SIZES, CARD_SIZES, PICTOS, WEBTOON_STEPS, NEEDS_INPUT, PRINT_DPI, KIND_OF_CONTENT_TYPE,
  WEBTOON_DISCLAIMER, TBM_SIGN_NOTE, HOMEPAGE_NOTE, AI_IMAGE_LABEL,
  sanitizeSpec, checkSpec, imagesOf, posterSvg, cardSvgs, webtoonSvg, tbmSvgs, homepageHtml, homepageText, imagePrompt, dpiOf,
  PURPOSES, POSTER_STYLES, ORIENTS, IMAGE_POS, STORY_TYPES, EBOOK_SIZES, SB_RATIOS, SB_PX, SAFE_MM, EBOOK_NOTE, THUMB_PX,
  allImagesOf, posterPx, noticeSvgs, ebookSvgs, storyboardSvgs, storyboardText, storyboardSrt, webtoonThumbSvg, cutPrompts,
} from '../shared/creative.js';
import { narrationOf } from '../shared/eduScript.js';
import { fbucket } from './firebase.js';
import { getRecord, allRecords, createRecord, updateRecord, addHistory, link, commit, allFilesMeta, getFile, putFile, allocId, getSettings, setSettings, now } from './store.js';
import { canSee } from './access.js';
import { aiJson, aiGate, AI_RULES, limits3 } from './ai3.js';
import { sourceLines, excerptOf, artNums, loadSlides } from './ppt.js';
import { factProblems } from '../shared/evidence.js';
import { unknownLaws } from '../shared/citeCheck.js';

const requireCjs = createRequire(import.meta.url);
let LIBS = null;
const libs = () => (LIBS ||= { Resvg: requireCjs('@resvg/resvg-js').Resvg, jpeg: requireCjs('jpeg-js'), qrcode: requireCjs('qrcode'), pdfLib: requireCjs('pdf-lib') });
const FONT_DIR = new URL('./fonts/', import.meta.url);
const fontFiles = () => ['NotoSansKR-400Regular.ttf', 'NotoSansKR-700Bold.ttf'].map((f) => new URL(f, FONT_DIR).pathname);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const clip = (s, n) => String(s ?? '').slice(0, n);

// ───────── 규칙 초안 ─────────
export function draftSpec(kind, meta, recs) {
  const L = sourceLines(recs);
  const T = (k, n) => L[k].slice(0, n).map((x) => x.text);
  const refs = recs.map((r) => r.code).join(', ');
  const base = { orgName: meta.orgName || '', dateText: meta.dateText || '', sourceNote: refs, purpose: meta.purpose, accent: meta.accent, design: meta.design };
  if (kind === '포스터') {
    const type = POSTER_TYPES[meta.posterType] ? meta.posterType : '안전수칙 안내';
    return sanitizeSpec(kind, { ...base, posterType: type, size: meta.size, orient: meta.orient, style: meta.style, headline: meta.title, sub: T('incident', 1)[0] || T('hazard', 1)[0] || '', bullets: T('rules', 5).length ? T('rules', 5) : [NEEDS_INPUT], picto: POSTER_TYPES[type].picto });
  }
  if (kind === '카드뉴스') {
    const card = (title, body, picto = '') => ({ title, body: body.length ? body : [NEEDS_INPUT], picto });
    const cards = [{ title: meta.title, body: [], picto: L.incident.length ? 'warning' : 'info' }, card('이런 사고가 있었습니다', T('incident', 3)), card('왜 일어났을까요', T('cause', 3)), card('이렇게 지켜요', T('rules', 4), 'helmet')];
    if (L.law.length || L.lawChange.length) cards.push(card('관련 법령·기준', [...T('law', 2), ...T('lawChange', 2)].slice(0, 4), 'calendar'));
    cards.push(card('오늘부터 실천해요', T('rules', 2), 'people'));
    return sanitizeSpec(kind, { ...base, cards });
  }
  if (kind === '웹툰') {
    const inc = T('incident', 2); const cause = T('cause', 1); const rules = T('rules', 2);
    const prev = (L.prevent.length ? L.prevent : L.rules).slice(0, 4).map((x) => x.text);
    return sanitizeSpec(kind, {
      ...base, step: 1, message: rules[0] || NEEDS_INPUT, storyType: meta.storyType, series: meta.series, episode: meta.episode,
      synopsis: L.incTitle[0]?.text ? `${meta.storyType === '사고사례 만화' ? '실제 사고를 바탕으로 재구성' : '현장에서 일어날 수 있는 상황'}: ${L.incTitle[0].text}` : '',
      cause: T('cause', 3), prevention: prev, rules: T('rules', 3),
      characters: meta.characters?.length ? meta.characters : [{ name: '작업자 A', role: '현장 작업자(가상 인물)' }, { name: '관리감독자 B', role: '관리감독자(가상 인물)' }],
      cuts: fitCuts([
        { scene: `작업 상황 — ${inc[0] || NEEDS_INPUT}`, narration: '', lines: [{ who: '작업자 A', text: NEEDS_INPUT }] },
        { scene: `위험한 순간 — ${cause[0] || NEEDS_INPUT}`, narration: '', lines: [] },
        { scene: '사고 장면(잔혹하지 않게, 결과만 암시)', narration: inc[1] || NEEDS_INPUT, lines: [] },
        { scene: '올바른 작업 방법', narration: '', lines: [{ who: '관리감독자 B', text: rules[0] || NEEDS_INPUT }] },
        { scene: '마무리', narration: rules[1] || rules[0] || NEEDS_INPUT, lines: [] },
      ], meta.cutCount),
    });
  }
  if (kind === 'TBM 자료') {
    return sanitizeSpec(kind, { ...base, dateText: '', hazards: [...T('hazard', 4), ...T('cause', 3)].slice(0, 6), rules: T('rules', 8), checks: T('checklist', 8), emergency: [], attendeeRows: 10 });
  }
  if (kind === '사내 게시물') {
    const sections = [{ heading: '주요 내용', paragraphs: [...T('lawChange', 3), ...T('incident', 2)] }, { heading: '지켜 주세요', paragraphs: T('rules', 5) }, { heading: '관련 법령·기준', paragraphs: T('law', 2) }].filter((x) => x.paragraphs.length);
    return sanitizeSpec(kind, { ...base, title: meta.title, summary: T('lawChange', 1)[0] || T('rules', 1)[0] || '', sections: sections.length ? sections : [{ heading: '내용', paragraphs: [NEEDS_INPUT] }] });
  }
  if (kind === '전자책') {
    const chapters = [{ title: '사고 사례', paragraphs: T('incident', 6) }, { title: '왜 일어났을까요', paragraphs: T('cause', 6) }, { title: '위험요인', paragraphs: T('hazard', 6) }, { title: '이렇게 지켜요', paragraphs: T('rules', 10) }, { title: '관련 법령·기준', paragraphs: [...T('law', 4), ...T('lawChange', 4)] }].filter((c) => c.paragraphs.length);
    return sanitizeSpec(kind, { ...base, size: meta.ebookSize, subtitle: '', chapters: chapters.length ? chapters : [{ title: '본문', paragraphs: [NEEDS_INPUT] }] });
  }
  if (kind === '교육영상 스토리보드') {
    if (meta.slides?.length) return sanitizeSpec(kind, { ...base, ratio: meta.ratio, scenes: meta.slides.map((sl, i) => ({ visual: `슬라이드 ${i + 1}「${sl.title || ''}」 화면${['image', 'imageText'].includes(sl.layout) ? '(그림 포함)' : ''}`, narration: narrationOf(sl), caption: sl.key || sl.title || '', seconds: estSec(narrationOf(sl)) })) });
    const sc = [{ visual: '도입 — 제목 화면', narration: `${meta.title} 교육을 시작합니다.`, caption: meta.title, seconds: 5 }];
    for (const t of T('incident', 2)) sc.push({ visual: '사고 상황(재구성 그림·자료 화면)', narration: t, caption: '', seconds: estSec(t) });
    for (const t of T('cause', 2)) sc.push({ visual: '원인 설명(그림·도식)', narration: t, caption: '', seconds: estSec(t) });
    for (const t of T('rules', 4)) sc.push({ visual: '올바른 작업 방법(현장 시연)', narration: t, caption: t.slice(0, 40), seconds: estSec(t) });
    if (sc.length === 1) sc.push({ visual: NEEDS_INPUT, narration: NEEDS_INPUT, caption: '', seconds: 5 });
    sc.push({ visual: '마무리 — 핵심 수칙 정리 화면', narration: '오늘 배운 수칙을 현장에서 꼭 지켜 주세요.', caption: '', seconds: 5 });
    return sanitizeSpec(kind, { ...base, ratio: meta.ratio, scenes: sc });
  }
  if (kind === '홈페이지 게시글') {
    const sections = [{ heading: '주요 내용', paragraphs: [...T('lawChange', 3), ...T('incident', 3)] }, { heading: '발생 원인', paragraphs: T('cause', 3) }, { heading: '예방 수칙', paragraphs: T('rules', 6) }, { heading: '관련 법령', paragraphs: T('law', 3) }].filter((x) => x.paragraphs.length);
    return sanitizeSpec(kind, { ...base, title: meta.title, summary: T('lawChange', 1)[0] || T('incident', 1)[0] || '', sections: sections.length ? sections : [{ heading: '본문', paragraphs: [NEEDS_INPUT] }], links: recs.filter((r) => /^https?:\/\//.test(r.data.url || '')).map((r) => ({ label: `${r.code} ${r.data.title || r.data.name || ''}`, url: r.data.url })) });
  }
  return sanitizeSpec(kind, base);
}

// 내레이션 길이로 장면 시간 추정(초당 약 6글자, 3~60초) — 초안이며 실제 영상에서 조정
const estSec = (t) => Math.min(60, Math.max(3, Math.round([...String(t || '').replace(/\s+/g, '')].length / 6) + 1));

// ───────── AI 문장 초안(선택) ─────────
const AI_SHAPE = {
  포스터: '{"headline":"20자 이내 제목","sub":"한 줄 부제","bullets":["수칙 3~5개"]}',
  카드뉴스: '{"cards":[{"title":"카드 제목","body":["짧은 문장 2~4개"]}]}',
  웹툰: '{"message":"핵심 메시지","synopsis":"전체 줄거리 2~3문장","cause":["사고 원인"],"prevention":["예방대책"],"rules":["핵심 안전수칙"],"cuts":[{"scene":"장면 설명","narration":"내레이션","lines":[{"who":"작업자 A 또는 관리감독자 B","text":"대사"}]}]}',
  '사내 게시물': '{"title":"제목","summary":"요약","sections":[{"heading":"소제목","paragraphs":["문단"]}]}',
  전자책: '{"subtitle":"부제","chapters":[{"title":"장 제목","paragraphs":["문단"]}]}',
  '교육영상 스토리보드': '{"scenes":[{"visual":"화면 설명","narration":"내레이션","caption":"자막(짧게)"}]}',
  'TBM 자료': '{"hazards":["위험요인"],"rules":["안전수칙"],"checks":["작업 전 확인사항"]}',
  '홈페이지 게시글': '{"title":"제목","summary":"요약","sections":[{"heading":"소제목","paragraphs":["문단"]}]}',
};
function validateAiSpec(kind, ai, spec, srcText) {
  const allowed = new Set(artNums(srcText)); let dropped = 0;
  const ok = (t) => { const s = clip(t, 600).trim(); if (!s) return false; if (artNums(s).some((n) => !allowed.has(n)) || unknownLaws(s, srcText).length || factProblems(s, srcText)) { dropped++; return false; } return true; }; // 5.5-D 법령명·수치 점검 추가
  const L = (a, n) => (Array.isArray(a) ? a : []).filter(ok).slice(0, n);
  const next = { ...spec }; const fields = [];
  if (kind === '포스터') { if (ok(ai.headline)) { next.headline = ai.headline; fields.push('headline'); } if (ok(ai.sub)) { next.sub = ai.sub; fields.push('sub'); } const b = L(ai.bullets, 5); if (b.length) { next.bullets = b; fields.push('bullets'); } }
  if (kind === '카드뉴스') { const cards = (Array.isArray(ai.cards) ? ai.cards : []).map((c) => ({ title: ok(c?.title) ? c.title : '', body: L(c?.body, 4) })).filter((c) => c.title && c.body.length); if (cards.length) { next.cards = [spec.cards[0], ...cards.slice(0, 8)].map((c, i) => ({ ...(spec.cards[i] || {}), ...c })); fields.push('cards'); } }
  if (kind === '웹툰') {
    const names = spec.characters.map((c) => c.name);
    const cuts = (Array.isArray(ai.cuts) ? ai.cuts : []).slice(0, Math.max(4, spec.cuts.length)).map((c, i) => ({ ...(spec.cuts[i] || {}), scene: ok(c?.scene) ? c.scene : (spec.cuts[i]?.scene || NEEDS_INPUT), narration: ok(c?.narration) ? c.narration : '', lines: (Array.isArray(c?.lines) ? c.lines : []).filter((l) => ok(l?.text)).slice(0, 3).map((l) => ({ who: names.includes(l.who) ? l.who : (names[0] || '작업자 A'), text: l.text })) }));
    if (cuts.length) { next.cuts = cuts; fields.push('cuts'); } if (ok(ai.message)) { next.message = ai.message; fields.push('message'); }
    if (ok(ai.synopsis)) { next.synopsis = ai.synopsis; fields.push('synopsis'); }
    for (const [k, n] of [['cause', 4], ['prevention', 6], ['rules', 5]]) { const v = L(ai[k], n); if (v.length) { next[k] = v; fields.push(k); } }
  }
  if (kind === 'TBM 자료') for (const k of ['hazards', 'rules', 'checks']) { const v = L(ai[k], 8); if (v.length) { next[k] = v; fields.push(k); } }
  if (kind === '전자책') { if (ok(ai.subtitle)) { next.subtitle = ai.subtitle; fields.push('subtitle'); } const ch = (Array.isArray(ai.chapters) ? ai.chapters : []).map((c) => ({ title: ok(c?.title) ? c.title : '', paragraphs: L(c?.paragraphs, 20) })).filter((c) => c.title && c.paragraphs.length); if (ch.length) { next.chapters = ch.slice(0, 12).map((c, i) => ({ ...c, image: spec.chapters[i]?.image || null })); fields.push('chapters'); } }
  if (kind === '교육영상 스토리보드') { const sc = (Array.isArray(ai.scenes) ? ai.scenes : []).map((x) => ({ visual: ok(x?.visual) ? x.visual : '', narration: ok(x?.narration) ? x.narration : '', caption: ok(x?.caption) ? x.caption : '' })).filter((x) => x.visual || x.narration); if (sc.length) { next.scenes = sc.slice(0, 40).map((x, i) => ({ ...x, seconds: estSec(x.narration), image: spec.scenes[i]?.image || null })); fields.push('scenes'); } }
  if (kind === '홈페이지 게시글' || kind === '사내 게시물') { if (ok(ai.title)) { next.title = ai.title; fields.push('title'); } if (ok(ai.summary)) { next.summary = ai.summary; fields.push('summary'); } const sec = (Array.isArray(ai.sections) ? ai.sections : []).map((x) => ({ heading: ok(x?.heading) ? x.heading : '', paragraphs: L(x?.paragraphs, 6) })).filter((x) => x.paragraphs.length); if (sec.length) { next.sections = sec; fields.push('sections'); } }
  return { spec: sanitizeSpec(kind, { ...next, aiFields: [...new Set([...(spec.aiFields || []), ...fields])] }), fields, dropped };
}
async function aiDraft(kind, meta, recs, spec) {
  const src = excerptOf(recs);
  const r = await aiJson({
    kind: 'creative',
    system: `당신은 사업장 안전보건 홍보물(${kind}) 문장 초안을 만드는 도우미입니다.\n${AI_RULES}\n- 쉬운 우리말, 짧은 문장. 등장인물은 '작업자 A', '관리감독자 B' 같은 가상 이름만 씁니다(실명·연락처 금지).\n- <자료>에 없는 사고 내용·법령 조문·수치는 만들지 마세요.`,
    input: `제목: ${meta.title}\n종류: ${kind}${kind === '웹툰' && spec.cuts?.length ? `\n컷 수: ${spec.cuts.length}컷` : ''}\n<자료>\n${src}\n</자료>`,
    schema: AI_SHAPE[kind],
  });
  return { ...validateAiSpec(kind, r.data || {}, spec, src), cached: r.cached };
}

// ───────── 저장(내용 JSON은 Storage) ─────────
const specPath = (id) => `creative/${id}.json`;
export async function loadSpec(rec) {
  try { const [buf] = await fbucket().file(specPath(rec.id)).download(); return sanitizeSpec(rec.data.kind, JSON.parse(buf.toString('utf8')).spec); } catch { return sanitizeSpec(rec.data.kind, {}); }
}
async function saveSpec(rec, spec, userId, action = 'creative-spec') {
  const clean = sanitizeSpec(rec.data.kind, spec);
  await fbucket().file(specPath(rec.id)).save(JSON.stringify({ v: 1, savedAt: now(), spec: clean }), { contentType: 'application/json', resumable: false });
  const issues = await issuesOf(rec, clean);
  updateRecord(rec.id, { issueCount: issues.length, aiUsed: (clean.aiFields || []).length > 0, specSavedAt: now(), ...(clean.size ? { size: clean.size } : {}), ...(clean.design ? { design: clean.design } : {}), ...(clean.posterType ? { posterType: clean.posterType } : {}), ...(rec.data.kind === '웹툰' ? { series: clean.series || '', episode: clean.series ? clean.episode : null } : {}) }, { userId, action });
  return { spec: clean, issues };
}

// ───────── 그림 ─────────
function imageSize(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return { type: 'png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) { if (buf[i] !== 0xff) { i++; continue; } const mk = buf[i + 1]; const len = buf.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { type: 'jpg', w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) }; i += 2 + len; }
    return { type: 'jpg', w: 0, h: 0 };
  }
  return null;
}
const visibleFile = (user, f) => { if (!f) return false; const r = getRecord(f.record_id); return !!r && !r.deletedAt && canSee(user, r); };
async function loadImages(user, kind, spec) {
  const map = new Map();
  for (const im of allImagesOf(kind, spec)) {
    if (map.has(im.fileId)) continue;
    const f = getFile(im.fileId); if (!visibleFile(user, f)) continue;
    try { const [buf] = await fbucket().file(f.storage_path).download(); const sz = imageSize(buf); if (sz) map.set(im.fileId, { ...sz, uri: `data:image/${sz.type === 'png' ? 'png' : 'jpeg'};base64,${buf.toString('base64')}` }); } catch { /* 없는 파일은 그림 자리로 */ }
  }
  return map;
}
// 인쇄 시 그림 실해상도(유효 dpi) — 그림이 차지하는 폭 기준
function imageDpiIssues(kind, spec, images) {
  const out = [];
  if (kind !== '포스터' || !SIZES[spec.size]?.print || !spec.image) return out;
  const im = images.get(spec.image.fileId); if (!im?.w) return out;
  const [W, H] = posterPx(spec); const boxPx = spec.style === '이미지 중심형' || spec.imagePos === '배경' ? W : W > H * 1.1 ? W * 0.36 : W * 0.88;
  const eff = Math.round(im.w / (boxPx / PRINT_DPI));
  if (eff < 150) out.push({ kind: '그림 해상도 낮음', detail: `그림이 ${im.w}×${im.h}px라 ${SIZES[spec.size].label} 인쇄 시 약 ${eff}dpi입니다(150dpi 미만은 흐릴 수 있음).` });
  return out;
}
const userForChecks = { role: 'admin' };
async function issuesOf(rec, spec, user = userForChecks) {
  const kind = rec.data.kind; const images = await loadImages(user, kind, spec);
  const layout = renderSvgs(rec, spec, images, null).issues;
  const missing = allImagesOf(kind, spec).filter((im) => !images.has(im.fileId)).map(() => ({ kind: '그림 없음', detail: '선택한 그림 파일을 찾을 수 없거나 볼 권한이 없습니다(PNG·JPG만 사용).' }));
  return [...checkSpec(kind, spec), ...layout, ...imageDpiIssues(kind, spec, images), ...missing];
}

// ───────── 출력 ─────────
async function qrFor(spec) { if (!spec.qr?.url) return null; return libs().qrcode.toString(spec.qr.url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }); }
function renderSvgs(rec, spec, images, qrSvg) {
  const kind = rec.data.kind; const o = { imgHref: (id) => images.get(id)?.uri || null, qrSvg, title: rec.data.title };
  if (kind === '포스터') { const r = posterSvg(spec, o); return { pages: [r.svg], w: r.w, h: r.h, issues: r.issues }; }
  if (kind === '카드뉴스') return cardSvgs(spec, o);
  if (kind === '웹툰') { const r = webtoonSvg(spec, o); return { pages: [r.svg], w: r.w, h: r.h, issues: r.issues }; }
  if (kind === 'TBM 자료') return tbmSvgs(spec, o);
  if (kind === '사내 게시물') return noticeSvgs(spec, o);
  if (kind === '전자책') return ebookSvgs(spec, o);
  if (kind === '교육영상 스토리보드') return storyboardSvgs(spec, o);
  return { pages: [], w: 0, h: 0, issues: [] };
}
// 실제 인쇄 크기(mm): 포스터(방향 반영)·TBM·사내 게시물 A4·전자책·스토리보드 A4 가로
function printMm(kind, spec) {
  if (kind === '포스터') { const z = SIZES[spec.size]; if (!z?.mm) return null; return spec.orient === '가로' ? [z.mm[1], z.mm[0]] : z.mm; }
  if (kind === 'TBM 자료' || kind === '사내 게시물') return SIZES.A4.mm;
  if (kind === '전자책') return (EBOOK_SIZES[spec.size] || EBOOK_SIZES.A5).mm;
  if (kind === '교육영상 스토리보드') return [297, 210];
  return null;
}
function rasterize(svg) {
  const r = new (libs().Resvg)(svg, { font: { fontFiles: fontFiles(), loadSystemFonts: false, defaultFontFamily: 'Noto Sans KR' }, imageRendering: 0 });
  const img = r.render();
  return { png: img.asPng(), pixels: img.pixels, w: img.width, h: img.height };
}
const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
function toJpg(rs) { return Buffer.from(libs().jpeg.encode({ data: rs.pixels, width: rs.w, height: rs.h }, 90).data); }
async function pagesToPdf(rec, spec, rendered) {
  const { PDFDocument } = libs().pdfLib; const pdf = await PDFDocument.create();
  pdf.setTitle(rec.data.title); pdf.setCreator('Safety Intelligence');
  const mm = printMm(rec.data.kind, spec);
  for (const rs of rendered) {
    const png = await pdf.embedPng(rs.png);
    const pw = mm ? (mm[0] / 25.4) * 72 : rs.w * 0.75; const ph = mm ? (mm[1] / 25.4) * 72 : rs.h * 0.75;
    const page = pdf.addPage([pw, ph]); page.drawImage(png, { x: 0, y: 0, width: pw, height: ph });
  }
  return Buffer.from(await pdf.save());
}
function tbmDocx(rec, spec) {
  const cell = (t, bold) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t, bold, font: 'Noto Sans KR' })] })] });
  const list = (title, items, mark) => [new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: title, font: 'Noto Sans KR' })] }), ...(items.length ? items : [NEEDS_INPUT]).map((t) => new Paragraph({ children: [new TextRun({ text: `${mark} ${t}`, font: 'Noto Sans KR' })] }))];
  const doc = new Document({ sections: [{ children: [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: 'TBM(작업 전 안전점검회의) 자료', font: 'Noto Sans KR' })] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [['일시', spec.dateText], ['장소', spec.place], ['작업 내용', spec.work], ['진행자', '']].map(([k, v]) => new TableRow({ children: [cell(k, true), cell(v || '')] })) }),
    ...list('오늘의 위험요인', spec.hazards, '•'), ...list('안전수칙', spec.rules, '•'), ...list('작업 전 확인사항', spec.checks, '□'), ...list('비상시 조치', spec.emergency, '•'),
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: '참석자 확인', font: 'Noto Sans KR' })] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: ['번호', '소속', '성명', '서명'].map((t) => cell(t, true)) }), ...Array.from({ length: spec.attendeeRows }, (_, i) => new TableRow({ children: [cell(String(i + 1)), cell(''), cell(''), cell('')] }))] }),
    new Paragraph({ children: [new TextRun({ text: `※ ${TBM_SIGN_NOTE}`, size: 18, font: 'Noto Sans KR' })] }),
    ...(spec.sourceNote ? [new Paragraph({ children: [new TextRun({ text: `근거: ${spec.sourceNote}`, size: 16, font: 'Noto Sans KR' })] })] : []),
  ] }] });
  return Packer.toBuffer(doc);
}
const safeName = (rec) => String(rec.data.title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || rec.code;
// 실제 파일을 만들고 픽셀 크기를 검증해 돌려줌
export async function renderOutput(user, rec, spec, format, page = null) {
  const kind = rec.data.kind;
  if (kind === '홈페이지 게시글') {
    const images = await loadImages(user, kind, spec);
    const im = spec.image && images.get(spec.image.fileId); const imgName = im ? `images/그림.${im.type === 'png' ? 'png' : 'jpg'}` : '';
    if (format === 'html') return { buf: Buffer.from(homepageHtml(spec, { imgSrc: imgName }), 'utf8'), mime: 'text/html; charset=utf-8', ext: 'html' };
    if (format === 'txt') return { buf: Buffer.from(homepageText(spec), 'utf8'), mime: 'text/plain; charset=utf-8', ext: 'txt' };
    if (format === 'zip') {
      const files = { 'index.html': strToU8(`<!DOCTYPE html>\n<html lang="ko"><head><meta charset="utf-8"><title>${String(spec.title).replace(/</g, '&lt;')}</title></head><body>\n${homepageHtml(spec, { imgSrc: imgName })}\n</body></html>`), '본문.txt': strToU8(homepageText(spec)), '안내.txt': strToU8(`${HOMEPAGE_NOTE}\n출처: ${spec.sourceNote || '-'}\n${spec.image ? `그림 출처: ${spec.image.source || '(미입력)'} / 이용 조건: ${spec.image.license || '(미입력)'}${spec.image.ai ? ` / ${AI_IMAGE_LABEL}` : ''}` : ''}\n`) };
      if (im) files[imgName] = Buffer.from(im.uri.split(',')[1], 'base64');
      return { buf: Buffer.from(zipSync(files)), mime: 'application/zip', ext: 'zip' };
    }
    throw Object.assign(new Error('홈페이지 게시글은 html·txt·zip으로 내려받습니다.'), { status: 400, expose: true });
  }
  if (kind === '교육영상 스토리보드' && format === 'txt') return { buf: Buffer.from(`\ufeff${storyboardText(spec, rec.data.title).replace(/\n/g, '\r\n')}`, 'utf8'), mime: 'text/plain; charset=utf-8', ext: 'txt', suffix: '_대본' };
  if (kind === '교육영상 스토리보드' && format === 'srt') return { buf: Buffer.from(`\ufeff${storyboardSrt(spec)}`, 'utf8'), mime: 'application/x-subrip; charset=utf-8', ext: 'srt', suffix: '_자막초안' };
  if (kind === '웹툰' && format === 'thumb') {
    const images = await loadImages(user, kind, spec); const r = webtoonThumbSvg(spec, { imgHref: (id) => images.get(id)?.uri || null, title: rec.data.title }); const rs = rasterize(r.svg);
    const sz = pngSize(rs.png); const verify = { expected: THUMB_PX, actual: [sz.w, sz.h], allMatch: sz.w === THUMB_PX[0] && sz.h === THUMB_PX[1], dpi: null, pages: 1 };
    if (!verify.allMatch) throw Object.assign(new Error(`출력 크기 검증 실패: 예상 ${THUMB_PX.join('×')}, 실제 ${sz.w}×${sz.h}`), { status: 500, expose: true });
    return { buf: rs.png, mime: 'image/png', ext: 'png', verify, suffix: '_썸네일' };
  }
  if (kind === 'TBM 자료' && format === 'docx') return { buf: await tbmDocx(rec, spec), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
  if (!['png', 'jpg', 'pdf', 'zip'].includes(format)) throw Object.assign(new Error('지원하지 않는 형식입니다.'), { status: 400, expose: true });
  const images = await loadImages(user, kind, spec);
  const r = renderSvgs(rec, spec, images, kind === '포스터' ? await qrFor(spec) : null);
  const idx = page ? Math.min(r.pages.length, Math.max(1, Number(page))) - 1 : null;
  const sel = format === 'png' || format === 'jpg' ? [r.pages[idx ?? 0]] : r.pages;
  const rendered = sel.map(rasterize);
  // 실제 픽셀 검증
  const check = rendered.map((x) => ({ w: pngSize(x.png).w, h: pngSize(x.png).h, ok: pngSize(x.png).w === r.w && pngSize(x.png).h === r.h }));
  const mm = printMm(kind, spec);
  const verify = { expected: [r.w, r.h], actual: [check[0].w, check[0].h], allMatch: check.every((c) => c.ok), dpi: mm ? Math.round(check[0].w / (mm[0] / 25.4)) : null, pages: r.pages.length };
  if (!verify.allMatch) throw Object.assign(new Error(`출력 크기 검증 실패: 예상 ${r.w}×${r.h}, 실제 ${check[0].w}×${check[0].h}`), { status: 500, expose: true });
  if (format === 'png') return { buf: rendered[0].png, mime: 'image/png', ext: 'png', verify, suffix: r.pages.length > 1 ? `_${(idx ?? 0) + 1}` : '' };
  if (format === 'jpg') return { buf: toJpg(rendered[0]), mime: 'image/jpeg', ext: 'jpg', verify, suffix: r.pages.length > 1 ? `_${(idx ?? 0) + 1}` : '' };
  if (format === 'pdf') return { buf: await pagesToPdf(rec, spec, rendered), mime: 'application/pdf', ext: 'pdf', verify };
  const files = {}; rendered.forEach((x, i) => { files[`${safeName(rec)}_${String(i + 1).padStart(2, '0')}.png`] = x.png; });
  return { buf: Buffer.from(zipSync(files)), mime: 'application/zip', ext: 'zip', verify };
}
const OUTPUTS = { 포스터: ['png', 'jpg', 'pdf'], 카드뉴스: ['zip', 'pdf', 'png'], 웹툰: ['png', 'pdf', 'thumb'], 'TBM 자료': ['pdf', 'docx', 'png'], '홈페이지 게시글': ['html', 'txt', 'zip'], '사내 게시물': ['pdf', 'png'], 전자책: ['pdf', 'zip'], '교육영상 스토리보드': ['pdf', 'txt', 'srt', 'zip'] };
const LIBRARY_FORMATS = { 포스터: ['pdf', 'png'], 카드뉴스: ['pdf', 'zip'], 웹툰: ['pdf', 'png'], 'TBM 자료': ['pdf', 'docx'], '홈페이지 게시글': ['zip', 'html'], '사내 게시물': ['pdf'], 전자책: ['pdf'], '교육영상 스토리보드': ['pdf', 'txt'] };

// ───────── 외부 그림 생성(기본 꺼짐) ─────────
function imageGenState() {
  const s = getSettings().imageGen || {}; const daily = Number(limits3().imageDaily) || 0;
  const cost = Number(s.costPerImage); const hasCost = Number.isFinite(cost) && cost > 0;
  const reasons = [];
  if (!s.enabled) reasons.push('관리자 설정에서 꺼져 있음(기본값)');
  if (daily <= 0) reasons.push('일일 그림 생성 한도 0(운영비 설정)');
  if (!hasCost) reasons.push('1장당 비용이 입력되지 않음(비용 표시 후에만 사용 가능)');
  reasons.push('연결된 그림 생성 서비스 없음(유료 서비스 가입·인증정보 필요)');
  return { enabled: !!s.enabled, provider: s.provider || '', costPerImage: hasCost ? cost : null, currency: s.currency || 'KRW', daily, available: false, reasons };
}

// ───────── 라우트 ─────────
export function registerCreativePublic(app, { wrap }) {
  let SELF = null;
  app.get('/api/creative/selftest', wrap(async (req, res) => {
    SELF ||= (async () => {
      const rec = { id: 0, code: 'SELFTEST', data: { kind: '포스터', title: '자체 점검' } };
      const spec = sanitizeSpec('포스터', { size: 'SNS 정사각', headline: '한글 글꼴 점검', bullets: ['가나다 ABC 123'], qr: { url: 'https://example.com' } });
      const out = { at: now() };
      try { const r = await renderOutput(userForChecks, rec, spec, 'png'); out.png = r.verify.allMatch; out.size = r.verify.actual; } catch (e) { out.png = false; out.error = String(e.message).slice(0, 200); }
      try { const r = await renderOutput(userForChecks, rec, spec, 'jpg'); out.jpg = r.buf[0] === 0xff && r.buf[1] === 0xd8; } catch (e) { out.jpg = false; out.jpgError = String(e.message).slice(0, 200); }
      try { const r = await renderOutput(userForChecks, rec, spec, 'pdf'); out.pdf = r.buf.slice(0, 4).toString() === '%PDF'; } catch (e) { out.pdf = false; out.pdfError = String(e.message).slice(0, 200); }
      return out;
    })();
    const r = await SELF; if (!r.png || !r.pdf || !r.jpg) SELF = null;
    res.json(r);
  }));
}

export function registerCreativeRoutes(app, { wrap, requireEditor, requireAdmin }) {
  const getC = (req, res) => { const r = getRecord(req.params.id); if (!r || r.type !== 'creative' || r.deletedAt || !canSee(req.user, r)) { bad(res, '제작물을 찾을 수 없습니다.', 404); return null; } return r; };
  const sourcesOf = (req, ids) => (ids || []).map((id) => getRecord(id)).filter((r) => r && !r.deletedAt && canSee(req.user, r));

  app.get('/api/creative/config', requireEditor, wrap(async (req, res) => {
    res.json({ purposes: PURPOSES, posterStyles: POSTER_STYLES, orients: ORIENTS, imagePos: IMAGE_POS, storyTypes: STORY_TYPES, ebookSizes: EBOOK_SIZES, sbRatios: Object.keys(SB_RATIOS), safeMm: SAFE_MM, notes2: { ebook: EBOOK_NOTE },
      kinds: CREATIVE_KINDS, posterTypes: Object.keys(POSTER_TYPES), designs: Object.keys(DESIGNS), sizes: Object.entries(SIZES).map(([k, v]) => ({ key: k, ...v })), cardSizes: Object.keys(CARD_SIZES), pictos: PICTOS, webtoonSteps: WEBTOON_STEPS, outputs: OUTPUTS, ai: await aiGate('creative'), imageGen: imageGenState(), notes: { webtoon: WEBTOON_DISCLAIMER, tbm: TBM_SIGN_NOTE, homepage: HOMEPAGE_NOTE, ai: AI_IMAGE_LABEL } });
  }));
  // 그림 라이브러리: 볼 수 있는 자료에 첨부된 PNG·JPG
  app.get('/api/creative/images', requireEditor, wrap(async (req, res) => {
    const items = allFilesMeta().filter((f) => /\.(png|jpe?g)$/i.test(f.original_name) && visibleFile(req.user, f)).slice(-300).reverse()
      .map((f) => { const r = getRecord(f.record_id); return { id: f.id, name: f.original_name, size: f.size, recordId: r.id, recordCode: r.code, recordTitle: r.data.title || r.data.name || '', uploadedAt: f.uploaded_at }; });
    res.json({ items });
  }));
  app.put('/api/creative/image-settings', requireAdmin, wrap(async (req, res) => {
    const b = req.body || {}; const cost = b.costPerImage === '' || b.costPerImage == null ? null : Number(b.costPerImage);
    if (cost != null && (!Number.isFinite(cost) || cost < 0)) return bad(res, '1장당 비용은 0 이상의 숫자로 입력하세요.');
    await setSettings({ imageGen: { enabled: !!b.enabled, provider: clip(b.provider, 60), costPerImage: cost, currency: clip(b.currency || 'KRW', 8) } });
    res.json(imageGenState());
  }));
  app.post('/api/creatives/:id/image-generate', requireEditor, wrap(async (req, res) => {
    const rec = getC(req, res); if (!rec) return;
    const st = imageGenState(); const n = Math.min(10, Math.max(1, Number(req.body?.count) || 1));
    const estimate = st.costPerImage != null ? { count: n, total: st.costPerImage * n, currency: st.currency } : null;
    // 연결된 서비스가 없으므로 항상 생성하지 않음(가짜 결과 없음)
    return res.status(409).json({ error: `외부 그림 생성을 사용할 수 없습니다: ${st.reasons.join(', ')}.`, generated: 0, estimate, state: st, prompt: imagePrompt(rec.data.kind, await loadSpec(rec), rec.data.title) });
  }));

  // 5.5-J 웹툰 시리즈: 이전 편의 등장인물(이름·역할·외형)·시리즈 이름·색·이야기 유형을 이어받는다
  const seriesFrom = async (req, res, id) => {
    const prev = getRecord(id);
    if (!prev || prev.type !== 'creative' || prev.deletedAt || !canSee(req.user, prev) || prev.data.kind !== '웹툰') { bad(res, '이어 만들 웹툰을 찾을 수 없습니다.', 404); return null; }
    const ps = await loadSpec(prev);
    return { prev, ps, meta: { series: ps.series || prev.data.title, episode: Math.min(99, (ps.series ? ps.episode : 1) + 1), characters: ps.characters, accent: ps.accent, storyType: ps.storyType } };
  };
  const createFrom = async (req, res, b, extra = {}) => {
    if (!CREATIVE_KINDS.includes(b.kind)) return bad(res, '제작물 종류를 선택하세요.');
    if (!String(b.title || '').trim()) return bad(res, '제목을 입력하세요.');
    const content = b.contentId ? getRecord(b.contentId) : null;
    let ppt = null; let slides = null;
    if (b.kind === '교육영상 스토리보드' && b.pptId) {
      ppt = getRecord(b.pptId);
      if (!ppt || ppt.type !== 'ppt' || ppt.deletedAt || !canSee(req.user, ppt)) return bad(res, '스토리보드로 바꿀 교육 PPT를 찾을 수 없습니다.', 404);
      slides = (await loadSlides(ppt.id)).filter((x) => x.block !== 'agenda');
      if (!slides.length) return bad(res, '이 교육 PPT에 슬라이드가 없습니다.');
    }
    const ids = [...new Set([...(b.sourceIds || []).map(Number), ...(content && canSee(req.user, content) ? [content.id] : []), ...(ppt ? [ppt.id] : [])])];
    const srcs = sourcesOf(req, ids).slice(0, 30);
    const meta = { title: clip(b.title, 120).trim(), orgName: clip(b.orgName, 60), dateText: clip(b.dateText, 40), posterType: b.posterType, design: b.design, size: b.size, cutCount: Number(b.cutCount) || 0,
      purpose: b.purpose, accent: b.accent, orient: b.orient, style: b.style, storyType: b.storyType, series: clip(b.series, 40), episode: Number(b.episode) || 1, ebookSize: b.ebookSize, ratio: b.ratio, slides, ...extra };
    let spec = draftSpec(b.kind, meta, srcs.filter((x) => x.type !== 'ppt'));
    if (extra.prevNote && spec.cuts?.length) spec = sanitizeSpec('웹툰', { ...spec, cuts: [{ scene: `지난 이야기 — ${extra.prevNote}`, narration: '', lines: [] }, ...spec.cuts.slice(0, 11)] });
    let ai = null;
    if (b.ai) {
      if (!srcs.length) return bad(res, 'AI 초안은 근거 자료를 1개 이상 선택해야 만들 수 있습니다.');
      const r = await aiDraft(b.kind, meta, srcs, spec); spec = r.spec; ai = { fields: r.fields, dropped: r.dropped, cached: r.cached };
    }
    const rec = await createRecord('creative', { title: meta.title, kind: b.kind, status: '초안(검토 전)', contentId: content?.id || null, sourceIds: srcs.map((s) => String(s.id)), ...(extra.prevId ? { prevId: extra.prevId } : {}), ...(ppt ? { pptId: ppt.id } : {}), industries: (b.industries || []).filter((x) => OPT.industries.includes(x)) }, { userId: req.user.uid });
    for (const s of srcs) link(rec.id, s.id);
    if (extra.prevId) link(rec.id, extra.prevId);
    const out = await saveSpec(rec, spec, req.user.uid, extra.prevId ? 'creative-sequel' : 'creative-create');
    await commit();
    res.json({ record: getRecord(rec.id), ...out, ai });
  };
  app.post('/api/creatives', requireEditor, wrap(async (req, res) => {
    const b = req.body || {};
    if (b.kind === '웹툰' && b.seriesFrom) { const sf = await seriesFrom(req, res, b.seriesFrom); if (!sf) return; return createFrom(req, res, b, { ...sf.meta, prevId: sf.prev.id, prevNote: sf.ps.synopsis || sf.ps.message || sf.prev.data.title }); }
    return createFrom(req, res, b);
  }));
  // 후속편: 같은 시리즈·등장인물로 새 웹툰 초안(근거 자료는 고른 것, 없으면 이전 편 근거)
  app.post('/api/creatives/:id/sequel', requireEditor, wrap(async (req, res) => {
    const sf = await seriesFrom(req, res, req.params.id); if (!sf) return;
    const b = req.body || {};
    const title = String(b.title || '').trim() || `${sf.meta.series} 제${sf.meta.episode}화`;
    return createFrom(req, res, { kind: '웹툰', title, orgName: sf.ps.orgName, dateText: b.dateText || '', cutCount: (sf.ps.cuts || []).length || 6, sourceIds: (b.sourceIds && b.sourceIds.length ? b.sourceIds : sf.prev.data.sourceIds || []).map(Number), industries: sf.prev.data.industries || [], purpose: sf.ps.purpose, design: sf.ps.design }, { ...sf.meta, prevId: sf.prev.id, prevNote: sf.ps.synopsis || sf.ps.message || sf.prev.data.title });
  }));
  // 시리즈 목록(볼 수 있는 웹툰 중 시리즈 이름이 있는 것)
  app.get('/api/creative/series', requireEditor, wrap(async (req, res) => {
    const map = new Map();
    for (const r of allRecords({ type: 'creative' })) {
      if (r.deletedAt || r.data.kind !== '웹툰' || !r.data.series || !canSee(req.user, r)) continue;
      const x = map.get(r.data.series) || { series: r.data.series, count: 0, latest: null };
      x.count++; if (!x.latest || (Number(r.data.episode) || 0) > x.latest.episode) x.latest = { id: r.id, code: r.code, title: r.data.title, episode: Number(r.data.episode) || 1 };
      map.set(r.data.series, x);
    }
    res.json({ items: [...map.values()].sort((a, b) => a.series.localeCompare(b.series, 'ko')) });
  }));
  app.get('/api/creatives/:id/spec', requireEditor, wrap(async (req, res) => {
    const rec = getC(req, res); if (!rec) return;
    const spec = await loadSpec(rec);
    res.json({ spec, issues: await issuesOf(rec, spec, req.user), prompt: imagePrompt(rec.data.kind, spec, rec.data.title), outputs: OUTPUTS[rec.data.kind], cutPrompts: rec.data.kind === '웹툰' ? cutPrompts(spec, rec.data.title) : [] });
  }));
  app.put('/api/creatives/:id/spec', requireEditor, wrap(async (req, res) => {
    const rec = getC(req, res); if (!rec) return;
    if (!req.body?.spec || typeof req.body.spec !== 'object') return bad(res, 'spec이 필요합니다.');
    const out = await saveSpec(rec, req.body.spec, req.user.uid);
    await commit();
    res.json({ record: getRecord(rec.id), ...out, prompt: imagePrompt(rec.data.kind, out.spec, rec.data.title), cutPrompts: rec.data.kind === '웹툰' ? cutPrompts(out.spec, rec.data.title) : [] });
  }));
  app.post('/api/creatives/:id/redraft', requireEditor, wrap(async (req, res) => {
    const rec = getC(req, res); if (!rec) return;
    const srcs = sourcesOf(req, rec.data.sourceIds); const old = await loadSpec(rec);
    const meta = { title: rec.data.title, orgName: old.orgName, dateText: old.dateText, posterType: old.posterType, design: old.design, size: old.size, cutCount: (old.cuts || []).length,
      purpose: old.purpose, accent: old.accent, orient: old.orient, style: old.style, storyType: old.storyType, series: old.series, episode: old.episode, characters: old.characters, ebookSize: old.size, ratio: old.ratio,
      slides: rec.data.pptId && getRecord(rec.data.pptId) && canSee(req.user, getRecord(rec.data.pptId)) ? (await loadSlides(rec.data.pptId)).filter((x) => x.block !== 'agenda') : null };
    let spec; let ai = null;
    if (req.body?.mode === 'ai') {
      if (!srcs.length) return bad(res, '근거 자료가 없어 AI 초안을 만들 수 없습니다.');
      const r = await aiDraft(rec.data.kind, meta, srcs, old); if (!r.fields.length) return bad(res, `AI가 근거 자료로 쓸 문장을 만들지 못했습니다${r.dropped ? `(근거 없는 조문 ${r.dropped}건 제외)` : ''}. 기존 내용을 유지합니다.`, 422);
      spec = r.spec; ai = { fields: r.fields, dropped: r.dropped, cached: r.cached };
    } else spec = { ...draftSpec(rec.data.kind, meta, srcs.filter((x) => x.type !== 'ppt')), qr: old.qr, image: old.image, cardSize: old.cardSize, logo: old.logo, useLogo: old.useLogo, slogan: old.slogan, emphasis: old.emphasis, imagePos: old.imagePos, setting: old.setting, coverImage: old.coverImage, period: old.period, contact: old.contact };
    const out = await saveSpec(rec, spec, req.user.uid, req.body?.mode === 'ai' ? 'creative-ai' : 'creative-redraft');
    await commit();
    res.json({ record: getRecord(rec.id), ...out, ai });
  }));
  app.get('/api/creatives/:id/out', requireEditor, wrap(async (req, res) => {
    const rec = getC(req, res); if (!rec) return;
    const fmt = String(req.query.format || ''); if (!OUTPUTS[rec.data.kind].includes(fmt)) return bad(res, `이 제작물은 ${OUTPUTS[rec.data.kind].join('·')} 형식만 내려받을 수 있습니다.`);
    const r = await renderOutput(req.user, rec, await loadSpec(rec), fmt, req.query.page);
    if (r.verify) { updateRecord(rec.id, { lastRender: `${fmt.toUpperCase()} ${r.verify.actual.join('×')}px${r.verify.dpi ? ` · ${r.verify.dpi}dpi` : ''} · ${r.verify.pages}쪽 · 크기 검증 통과` }, { userId: req.user.uid, noHistory: true }); await commit(); res.setHeader('X-Render-Check', encodeURIComponent(JSON.stringify(r.verify))); }
    res.setHeader('Content-Type', r.mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${safeName(rec)}${r.suffix || ''}.${r.ext}`)}`);
    res.end(r.buf);
  }));
  app.post('/api/creatives/:id/library', requireEditor, wrap(async (req, res) => {
    const rec = getC(req, res); if (!rec) return;
    const spec = await loadSpec(rec); const issues = await issuesOf(rec, spec, req.user);
    if (issues.some((x) => x.kind === '개인정보 의심')) return bad(res, '개인정보로 보이는 내용이 있어 등록할 수 없습니다. 먼저 지워 주세요.', 422);
    if (rec.data.status === '초안(검토 전)' && !req.body?.confirmDraft) return bad(res, '검토 전 초안입니다. 검토 상태를 바꾸거나, 초안 그대로 등록함을 확인하세요.', 409);
    const warn = issues.filter((x) => x.kind !== '작성 필요');
    if (warn.length && !req.body?.confirmIssues) return bad(res, `확인이 필요한 항목이 ${warn.length}건 있습니다(${[...new Set(warn.map((x) => x.kind))].join(', ')}). 수정하거나 그대로 등록함을 확인하세요.`, 409);
    const outs = []; for (const f of LIBRARY_FORMATS[rec.data.kind]) outs.push(await renderOutput(req.user, rec, spec, f));
    const prev = rec.data.docId ? getRecord(rec.data.docId) : null;
    const version = prev ? `v${(Number(String(prev.data.version || 'v1').replace(/\D/g, '')) || 1) + 1}` : 'v1';
    const doc = await createRecord('doc', { title: rec.data.title, category: '안전보건 콘텐츠 결과물', version, isLatest: true, inUse: false, industries: rec.data.industries || [], tags: [rec.data.kind, '제작물'], description: `${rec.code} ${rec.data.kind} 제작물에서 생성(상태: ${rec.data.status}${rec.data.aiUsed ? ', AI 문장 초안 포함' : ''}). 외부 게시는 담당자가 직접 합니다.` }, { userId: req.user.uid });
    if (prev) updateRecord(prev.id, { isLatest: false }, { userId: req.user.uid });
    for (const o of outs) {
      const id = await allocId(); const path = `files/${doc.id}/${id}-${crypto.randomBytes(6).toString('hex')}`;
      await fbucket().file(path).save(o.buf, { contentType: o.mime.split(';')[0], resumable: false });
      putFile({ id, record_id: doc.id, original_name: `${safeName(rec)}.${o.ext}`, storage_path: path, mime: o.mime.split(';')[0], size: o.buf.length, uploaded_by: req.user.uid, uploaded_at: now() });
    }
    link(rec.id, doc.id);
    updateRecord(rec.id, { status: '자료실 등록', docId: doc.id }, { userId: req.user.uid, action: 'creative-library' });
    addHistory(doc.id, req.user.uid, 'creative-library', [{ field: '_from', from: '', to: rec.code }]);
    await commit();
    res.json({ record: getRecord(rec.id), doc: getRecord(doc.id), files: outs.map((o) => o.ext), issues });
  }));
}
