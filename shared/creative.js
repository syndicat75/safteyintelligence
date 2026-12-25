// 3-5 웹툰·포스터·카드뉴스·TBM·홈페이지 제작물 — 화면 미리보기와 서버 출력(PNG·JPG·PDF)이 같은 SVG를 쓰도록 공용으로 둔다.
// 5.5-J: 사내 게시물·전자책·교육영상 스토리보드, 제작 목적·강조색·회사 로고, 포스터 방향·디자인 유형·인쇄 안전여백·구호·강조 수칙,
//        웹툰 줄거리·작업환경·인물 표정/행동·사고 원인/예방대책/핵심 수칙·시리즈·후속편·썸네일·컷별 그림 설명.
// 원칙: 근거 자료 문장만 사용(없으면 작성 필요), 개인정보·실명 금지, AI 그림은 실제 사진처럼 표시하지 않음, 서명 자동 생성 없음, 자동 게시 없음.

import { chunkText, buildSrt, SRT_DEFAULTS } from './srt.js';

export const NEEDS_INPUT = '(담당자 작성 필요)';
export const CREATIVE_KINDS = ['포스터', '카드뉴스', '웹툰', 'TBM 자료', '홈페이지 게시글', '사내 게시물', '전자책', '교육영상 스토리보드'];
// 5.5-J 선택 항목
export const PURPOSES = ['교육', '경고·주의', '캠페인', '게시·안내'];
export const POSTER_STYLES = { 기본형: '머리 띠·그림·수칙 목록', 경고형: '노랑·검정 경고 줄무늬, 경고 기호, 굵은 수칙', 교육형: '번호를 붙인 단계별 수칙', 캠페인형: '강조색 바탕, 큰 제목·구호', '이미지 중심형': '큰 사진·일러스트 위에 제목' };
export const ORIENTS = ['세로', '가로'];
export const IMAGE_POS = ['자동', '위', '옆', '배경'];
export const STORY_TYPES = ['안전보건 웹툰', '사고사례 만화'];
export const CREATIVE_STATUS = ['초안(검토 전)', '검토 중', '검토 완료', '자료실 등록', '폐기'];
// 기존 콘텐츠 제작 과제(content.contentType)와 연결
export const KIND_OF_CONTENT_TYPE = { '안전보건 포스터': '포스터', 카드뉴스: '카드뉴스', '안전보건 웹툰': '웹툰', 'TBM 자료': 'TBM 자료', '홈페이지 게시용 콘텐츠': '홈페이지 게시글', 전자책: '전자책', '사고사례 만화': '웹툰', '사내 게시물': '사내 게시물', '교육영상 스토리보드': '교육영상 스토리보드' };
// 5-K 웹툰 컷 수 선택: 기본 흐름(상황→위험→사고 암시→올바른 방법→마무리)을 유지하고, 늘어난 컷은 빈칸(담당자 작성)으로 채운다
export const WEBTOON_CUT_COUNTS = [4, 6, 8, 10, 12];
export function fitCuts(cuts, n) {
  const N = WEBTOON_CUT_COUNTS.includes(Number(n)) ? Number(n) : cuts.length;
  if (!N || N === cuts.length) return cuts;
  const blank = (scene) => ({ scene, narration: '', lines: [] });
  if (N < cuts.length) { const keep = [...cuts]; while (keep.length > N) keep.splice(Math.max(1, keep.length - 2), 1); return keep; }
  const out = [...cuts.slice(0, -1)]; const extra = N - cuts.length;
  const mid = ['위험 신호 — 무엇이 이상한가요?', '동료의 확인(가상 장면)', '작업 전 점검 장면', '보호구 착용 장면', '작업 중지·보고 장면', '관리감독자 확인 장면', '교훈 정리'];
  for (let i = 0; i < extra; i++) out.splice(Math.min(out.length, 2 + i), 0, blank(`${mid[i % mid.length]} ${NEEDS_INPUT}`));
  return [...out, cuts[cuts.length - 1]];
}
export const AI_IMAGE_LABEL = 'AI로 만든 그림(실제 사진 아님)';
export const WEBTOON_DISCLAIMER = '이 웹툰은 안전교육을 위해 재구성한 가상의 장면입니다. 등장인물은 실제 인물이 아니며, 실제 사업장·재해와 세부 내용이 다를 수 있습니다.';
export const TBM_SIGN_NOTE = '참석자 확인란은 참석자가 직접 작성합니다(이름·서명 자동 입력 없음).';
export const HOMEPAGE_NOTE = '이 화면은 게시용 원고만 만듭니다. 홈페이지·SNS에 자동으로 게시하지 않으며, 게시는 담당자가 직접 합니다.';

export const WEBTOON_STEPS = ['주제·목적', '근거 자료', '핵심 메시지', '등장인물(가상)', '컷 구성', '장면 설명', '대사·내레이션', '그림 준비', '면책 문구·출처 확인', '검토·출력'];

// 포스터 종류 12 — 기본 그림 기호와 머리말
export const POSTER_TYPES = {
  '안전수칙 안내': { picto: 'info', lead: '꼭 지켜요' },
  '재해사례 경고': { picto: 'warning', lead: '이런 사고가 있었습니다' },
  '보호구 착용': { picto: 'helmet', lead: '보호구 착용' },
  '위험장소 경고': { picto: 'warning', lead: '위험 구역' },
  '금지 행위': { picto: 'prohibit', lead: '하지 마세요' },
  '계절 위험(폭염·한파)': { picto: 'heat', lead: '계절 위험' },
  '법령 개정 안내': { picto: 'calendar', lead: '법령이 바뀝니다' },
  '비상 대응': { picto: 'firstaid', lead: '비상시 이렇게' },
  '화재·폭발 예방': { picto: 'fire', lead: '화재 예방' },
  '전기 안전': { picto: 'electric', lead: '감전 주의' },
  '화학물질 취급': { picto: 'chemical', lead: '화학물질 취급' },
  '위험성평가 참여·캠페인': { picto: 'people', lead: '함께 만드는 안전' },
};
// 디자인 8 (네이비·블루 기본 + 안전표지 색 체계)
export const DESIGNS = {
  '네이비 기본': { bg: '#FFFFFF', band: '#1B2B4B', head: '#FFFFFF', text: '#1F2937', accent: '#1F5FD1', sub: '#5A6478', card: '#EEF3FB' },
  '블루 라인': { bg: '#F7F9FD', band: '', head: '#1F5FD1', text: '#1F2937', accent: '#1F5FD1', sub: '#5A6478', card: '#FFFFFF' },
  '경고(노랑·검정)': { bg: '#FFD400', band: '#111111', head: '#FFD400', text: '#111111', accent: '#111111', sub: '#3A3A3A', card: '#FFF3B0' },
  '금지(빨강)': { bg: '#FFFFFF', band: '#C62828', head: '#FFFFFF', text: '#1F2937', accent: '#C62828', sub: '#5A6478', card: '#FDECEC' },
  '지시(파랑)': { bg: '#FFFFFF', band: '#1565C0', head: '#FFFFFF', text: '#1F2937', accent: '#1565C0', sub: '#5A6478', card: '#E8F0FB' },
  '안내(초록)': { bg: '#FFFFFF', band: '#2E7D32', head: '#FFFFFF', text: '#1F2937', accent: '#2E7D32', sub: '#5A6478', card: '#EAF5EA' },
  '미니멀 화이트': { bg: '#FFFFFF', band: '', head: '#1B2B4B', text: '#1F2937', accent: '#1B2B4B', sub: '#6B7280', card: '#F3F4F6' },
  '다크 네이비': { bg: '#10203B', band: '#0A1528', head: '#FFFFFF', text: '#E5ECF6', accent: '#4C8DFF', sub: '#A9B6CC', card: '#1A2E52' },
};
// 크기 8(3.5-J 모바일 세로 추가) — 인쇄용은 300dpi 기준 실제 픽셀
export const SIZES = {
  A4: { label: 'A4 (210×297mm)', mm: [210, 297], px: [2480, 3508], print: true },
  A3: { label: 'A3 (297×420mm)', mm: [297, 420], px: [3508, 4961], print: true },
  A2: { label: 'A2 (420×594mm)', mm: [420, 594], px: [4961, 7016], print: true },
  B4: { label: 'B4 (257×364mm)', mm: [257, 364], px: [3035, 4299], print: true },
  B3: { label: 'B3 (364×515mm)', mm: [364, 515], px: [4299, 6083], print: true },
  'SNS 정사각': { label: 'SNS 정사각 (1080×1080px)', mm: null, px: [1080, 1080], print: false },
  '모니터 가로': { label: '모니터·전광판 가로 (1920×1080px)', mm: null, px: [1920, 1080], print: false },
  '모바일 세로': { label: '모바일 세로 (1080×1920px, 메신저·휴대폰 공유)', mm: null, px: [1080, 1920], print: false }, // 3.5-J
};
export const CARD_SIZES = { '정사각 1080': [1080, 1080], '세로 1080×1350': [1080, 1350] };
export const PRINT_DPI = 300;
export const dpiOf = (sizeKey, pxW) => { const s = SIZES[sizeKey]; return s?.mm ? Math.round(pxW / (s.mm[0] / 25.4)) : null; };

// ───────── 글자 폭(근사) — 미리보기·서버 모두 같은 값으로 줄바꿈·넘침 판단 ─────────
function charW(ch, size, bold) {
  const c = ch.codePointAt(0); let k;
  if (c >= 0xac00 && c <= 0xd7a3) k = 0.93; else if (c >= 0x3130 && c <= 0x318f) k = 0.93; else if (c > 0x2e80) k = 1.0;
  else if (ch === ' ') k = 0.26; else if (/[A-Z0-9]/.test(ch)) k = 0.62; else if (/[a-z]/.test(ch)) k = 0.54; else k = 0.38;
  return k * size * (bold ? 1.04 : 1);
}
export const textW = (t, size, bold) => [...String(t)].reduce((a, ch) => a + charW(ch, size, bold), 0);
export function wrapText(text, size, maxW, bold = false) {
  const out = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (textW(line + word, size, bold) <= maxW) { line += word; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; }
      if (/^\s+$/.test(word)) continue;
      for (const ch of word) { if (textW(line + ch, size, bold) > maxW && line) { out.push(line); line = ''; } line += ch; }
    }
    out.push(line.trimEnd());
  }
  return out;
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const FONT = "Noto Sans KR";
// 여러 줄 글자 블록: 그린 높이와 넘침 여부를 돌려줌
function textBlock({ x, y, w, maxH = Infinity, text, size, color, bold = false, lh = 1.35, anchor = 'start', bullet = '' }) {
  const items = Array.isArray(text) ? text : [text];
  let cy = y; const parts = []; let overflow = false;
  for (const it of items) {
    if (it == null || it === '') continue;
    const bw = bullet ? textW(`${bullet} `, size, bold) : 0;
    const lines = wrapText(it, size, w - bw, bold);
    lines.forEach((ln, i) => {
      if (cy + size * lh - y > maxH + 0.5) { overflow = true; return; }
      const tx = anchor === 'middle' ? x + w / 2 : x;
      const label = (bullet && i === 0 ? `${bullet} ` : '') + ln;
      parts.push(`<text x="${(tx + (bullet && i > 0 ? bw : 0)).toFixed(1)}" y="${(cy + size).toFixed(1)}" font-family="${FONT}" font-size="${size.toFixed(1)}" font-weight="${bold ? 700 : 400}" fill="${color}"${anchor === 'middle' ? ' text-anchor="middle"' : ''}${it.includes(NEEDS_INPUT) ? ' font-style="normal" fill-opacity="0.75"' : ''}>${esc(label)}</text>`);
      cy += size * lh;
    });
    if (bullet) cy += size * 0.35;
  }
  return { svg: parts.join(''), h: cy - y, overflow };
}

// ───────── 그림 기호(직접 그린 단순 도형 템플릿) ─────────
export const PICTOS = {
  warning: '경고(삼각형)', prohibit: '금지(원·사선)', helmet: '안전모 착용', firstaid: '응급·구호', fire: '화재', electric: '감전',
  chemical: '화학물질', heat: '폭염', cold: '한파', info: '안내', people: '참여·협력', calendar: '일정·시행일',
};
export function pictoSvg(key, cx, cy, r) {
  const k = r / 100; const P = (d) => d.replace(/(-?\d+(?:\.\d+)?)/g, (m) => (Number(m) * k).toFixed(1));
  const g = (inner) => `<g transform="translate(${(cx).toFixed(1)},${(cy).toFixed(1)})">${inner}</g>`;
  switch (key) {
    case 'warning': return g(`<path d="${P('M0 -92 L96 80 L-96 80 Z')}" fill="#FFD400" stroke="#111" stroke-width="${12 * k}" stroke-linejoin="round"/><rect x="${-8 * k}" y="${-40 * k}" width="${16 * k}" height="${70 * k}" rx="${6 * k}" fill="#111"/><circle cx="0" cy="${52 * k}" r="${10 * k}" fill="#111"/>`);
    case 'electric': return g(`<path d="${P('M0 -92 L96 80 L-96 80 Z')}" fill="#FFD400" stroke="#111" stroke-width="${12 * k}" stroke-linejoin="round"/><path d="${P('M10 -50 L-24 20 L2 20 L-10 64 L28 -6 L2 -6 Z')}" fill="#111"/>`);
    case 'prohibit': return g(`<circle r="${88 * k}" fill="#fff" stroke="#C62828" stroke-width="${18 * k}"/><line x1="${-62 * k}" y1="${-62 * k}" x2="${62 * k}" y2="${62 * k}" stroke="#C62828" stroke-width="${18 * k}"/>`);
    case 'helmet': return g(`<circle r="${92 * k}" fill="#1565C0"/><path d="${P('M-56 22 C-56 -40 56 -40 56 22 Z')}" fill="#fff"/><rect x="${-70 * k}" y="${20 * k}" width="${140 * k}" height="${16 * k}" rx="${8 * k}" fill="#fff"/><rect x="${-6 * k}" y="${-38 * k}" width="${12 * k}" height="${40 * k}" fill="#1565C0"/>`);
    case 'firstaid': return g(`<rect x="${-90 * k}" y="${-90 * k}" width="${180 * k}" height="${180 * k}" rx="${16 * k}" fill="#2E7D32"/><rect x="${-20 * k}" y="${-60 * k}" width="${40 * k}" height="${120 * k}" fill="#fff"/><rect x="${-60 * k}" y="${-20 * k}" width="${120 * k}" height="${40 * k}" fill="#fff"/>`);
    case 'fire': return g(`<rect x="${-90 * k}" y="${-90 * k}" width="${180 * k}" height="${180 * k}" rx="${16 * k}" fill="#C62828"/><path d="${P('M0 -62 C30 -20 52 0 40 36 C32 62 -32 62 -40 36 C-48 8 -24 -8 -14 -30 C-10 -6 4 4 8 -8 C12 -24 4 -42 0 -62 Z')}" fill="#fff"/>`);
    case 'chemical': return g(`<path d="${P('M0 -96 L96 0 L0 96 L-96 0 Z')}" fill="#fff" stroke="#C62828" stroke-width="${12 * k}"/><path d="${P('M0 -44 C22 -10 30 8 30 22 C30 40 16 50 0 50 C-16 50 -30 40 -30 22 C-30 8 -22 -10 0 -44 Z')}" fill="#111"/>`);
    case 'heat': return g(`<circle r="${44 * k}" fill="#F57C00"/>${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="${(Math.cos(a) * 58 * k).toFixed(1)}" y1="${(Math.sin(a) * 58 * k).toFixed(1)}" x2="${(Math.cos(a) * 88 * k).toFixed(1)}" y2="${(Math.sin(a) * 88 * k).toFixed(1)}" stroke="#F57C00" stroke-width="${12 * k}" stroke-linecap="round"/>`; }).join('')}`);
    case 'cold': return g(Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; const x = Math.cos(a) * 88 * k; const y = Math.sin(a) * 88 * k; return `<line x1="0" y1="0" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#1F5FD1" stroke-width="${12 * k}" stroke-linecap="round"/><circle cx="${(x * 0.62).toFixed(1)}" cy="${(y * 0.62).toFixed(1)}" r="${10 * k}" fill="#1F5FD1"/>`; }).join(''));
    case 'people': return g(`<circle cx="${-38 * k}" cy="${-38 * k}" r="${26 * k}" fill="#1F5FD1"/><circle cx="${38 * k}" cy="${-38 * k}" r="${26 * k}" fill="#1B2B4B"/><path d="${P('M-86 70 C-86 10 10 10 10 70 Z')}" fill="#1F5FD1"/><path d="${P('M-10 70 C-10 10 86 10 86 70 Z')}" fill="#1B2B4B"/>`);
    case 'calendar': return g(`<rect x="${-80 * k}" y="${-70 * k}" width="${160 * k}" height="${150 * k}" rx="${12 * k}" fill="#fff" stroke="#1B2B4B" stroke-width="${10 * k}"/><rect x="${-80 * k}" y="${-70 * k}" width="${160 * k}" height="${40 * k}" fill="#1F5FD1"/>${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${(-56 + c * 42) * k}" y="${(-14 + r * 30) * k}" width="${26 * k}" height="${18 * k}" fill="${r === 1 && c === 1 ? '#C62828' : '#B8C4D8'}"/>`).join('')).join('')}`);
    case 'info': default: return g(`<circle r="${90 * k}" fill="#1F5FD1"/><circle cx="0" cy="${-44 * k}" r="${13 * k}" fill="#fff"/><rect x="${-12 * k}" y="${-18 * k}" width="${24 * k}" height="${76 * k}" rx="${8 * k}" fill="#fff"/>`);
  }
}

// ───────── 정리(서버 저장 전·화면 공통) ─────────
const clip = (s, n) => String(s ?? '').replace(/\u0000/g, '').slice(0, n);
const arr = (a, n, m) => (Array.isArray(a) ? a : String(a ?? '').split('\n')).map((x) => clip(x, m).trim()).filter(Boolean).slice(0, n);
const img = (i) => (i && Number(i.fileId) ? { fileId: Number(i.fileId), caption: clip(i.caption, 120), source: clip(i.source, 160), license: clip(i.license, 120), ai: !!i.ai } : null);
const safeUrl = (u) => { const s = String(u || '').trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 500) : ''; };
const sections = (a) => (Array.isArray(a) ? a : []).slice(0, 8).map((x) => ({ heading: clip(x?.heading, 80), paragraphs: arr(x?.paragraphs, 6, 600) })).filter((x) => x.heading || x.paragraphs.length);
const design = (v) => (DESIGNS[v] ? v : '네이비 기본');
export function sanitizeSpec(kind, s = {}) {
  const base = { orgName: clip(s.orgName, 60), dateText: clip(s.dateText, 40), sourceNote: clip(s.sourceNote, 300), aiFields: arr(s.aiFields, 40, 40),
    purpose: PURPOSES.includes(s.purpose) ? s.purpose : '', accent: /^#[0-9a-f]{6}$/i.test(s.accent || '') ? String(s.accent).toUpperCase() : '', useLogo: !!s.useLogo, logo: s.logo && Number(s.logo.fileId) ? { fileId: Number(s.logo.fileId) } : null };
  if (kind === '포스터') return { ...base, posterType: POSTER_TYPES[s.posterType] ? s.posterType : '안전수칙 안내', design: design(s.design), size: SIZES[s.size] ? s.size : 'A3', orient: ORIENTS.includes(s.orient) ? s.orient : '세로', style: POSTER_STYLES[s.style] ? s.style : '기본형', imagePos: IMAGE_POS.includes(s.imagePos) ? s.imagePos : '자동', headline: clip(s.headline, 60), sub: clip(s.sub, 120), slogan: clip(s.slogan, 40), emphasis: clip(s.emphasis, 100).trim(), bullets: arr(s.bullets, 6, 80), picto: PICTOS[s.picto] ? s.picto : '', image: img(s.image), qr: { url: safeUrl(s.qr?.url), label: clip(s.qr?.label, 40) } };
  if (kind === '카드뉴스') return { ...base, design: DESIGNS[s.design] ? s.design : '네이비 기본', cardSize: CARD_SIZES[s.cardSize] ? s.cardSize : '정사각 1080', cards: (Array.isArray(s.cards) ? s.cards : []).slice(0, 12).map((c) => ({ title: clip(c?.title, 50), body: arr(c?.body, 6, 90), picto: PICTOS[c?.picto] ? c.picto : '', image: img(c?.image) })) };
  if (kind === '웹툰') return { ...base, step: Math.min(10, Math.max(1, Number(s.step) || 1)), storyType: STORY_TYPES.includes(s.storyType) ? s.storyType : '안전보건 웹툰', message: clip(s.message, 120), synopsis: clip(s.synopsis, 400), setting: clip(s.setting, 200), cause: arr(s.cause, 4, 120), prevention: arr(s.prevention, 6, 120), rules: arr(s.rules, 5, 100), series: clip(s.series, 40).trim(), episode: Math.min(99, Math.max(1, Number(s.episode) || 1)), characters: (Array.isArray(s.characters) ? s.characters : []).slice(0, 4).map((c) => ({ name: clip(c?.name, 12), role: clip(c?.role, 40), look: clip(c?.look, 80) })).filter((c) => c.name), cuts: (Array.isArray(s.cuts) ? s.cuts : []).slice(0, 12).map((c) => ({ scene: clip(c?.scene, 200), narration: clip(c?.narration, 100), lines: (Array.isArray(c?.lines) ? c.lines : []).slice(0, 3).map((l) => ({ who: clip(l?.who, 12), text: clip(l?.text, 80) })).filter((l) => l.text), cast: (Array.isArray(c?.cast) ? c.cast : []).slice(0, 4).map((x) => ({ who: clip(x?.who, 12), expr: clip(x?.expr, 30), action: clip(x?.action, 60) })).filter((x) => x.who && (x.expr || x.action)), fit: c?.fit === 'meet' ? 'meet' : 'slice', image: img(c?.image) })), disclaimer: WEBTOON_DISCLAIMER };
  if (kind === 'TBM 자료') return { ...base, work: clip(s.work, 200), place: clip(s.place, 80), hazards: arr(s.hazards, 8, 120), rules: arr(s.rules, 10, 120), checks: arr(s.checks, 10, 100), emergency: arr(s.emergency, 4, 120), attendeeRows: Math.min(30, Math.max(5, Number(s.attendeeRows) || 10)) };
  if (kind === '사내 게시물') return { ...base, design: design(s.design), title: clip(s.title, 120), summary: clip(s.summary, 400), sections: sections(s.sections), period: clip(s.period, 40), contact: clip(s.contact, 80), image: img(s.image) };
  if (kind === '전자책') return { ...base, design: design(s.design), size: EBOOK_SIZES[s.size] ? s.size : 'A5', subtitle: clip(s.subtitle, 120), coverImage: img(s.coverImage), chapters: (Array.isArray(s.chapters) ? s.chapters : []).slice(0, 12).map((c) => ({ title: clip(c?.title, 60), paragraphs: arr(c?.paragraphs, 20, 800), image: img(c?.image) })).filter((c) => c.title || c.paragraphs.length) };
  if (kind === '교육영상 스토리보드') return { ...base, design: design(s.design), ratio: SB_RATIOS[s.ratio] ? s.ratio : '16:9', scenes: (Array.isArray(s.scenes) ? s.scenes : []).slice(0, 40).map((x) => ({ visual: clip(x?.visual, 200), narration: clip(x?.narration, 400), caption: clip(x?.caption, 80), seconds: Math.min(120, Math.max(1, Math.round(Number(x?.seconds) || 5))), fit: x?.fit === 'slice' ? 'slice' : 'meet', image: img(x?.image) })) };
  if (kind === '홈페이지 게시글') return { ...base, title: clip(s.title, 120), summary: clip(s.summary, 400), sections: sections(s.sections), links: (Array.isArray(s.links) ? s.links : []).slice(0, 10).map((l) => ({ label: clip(l?.label, 120), url: safeUrl(l?.url) })).filter((l) => l.label), image: img(s.image) };
  return base;
}

// ───────── 점검(개인정보·작성 필요·출처) ─────────
const PII_RE = [/\b\d{6}\s*[-–]\s*[1-4]\d{6}\b/, /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/, /[\w.+-]+@[\w-]+\.[\w.]+/];
const GENERIC_NAME = /작업자|근로자|관리자|감독자|반장|팀장|조장|기사|운전원|신입|선배|후배|동료|안전|담당|직원|소장|과장|대리|주임|사원/;
export function textsOf(kind, s) {
  const t = [s.orgName, s.sourceNote];
  if (kind === '포스터') t.push(s.headline, s.sub, s.slogan, s.emphasis, ...s.bullets, s.qr?.label);
  if (kind === '카드뉴스') for (const c of s.cards) t.push(c.title, ...c.body);
  if (kind === '웹툰') { t.push(s.message, s.synopsis, s.setting, ...s.cause, ...s.prevention, ...s.rules, ...s.characters.map((c) => c.look)); for (const c of s.cuts) t.push(c.scene, c.narration, ...c.lines.map((l) => `${l.who} ${l.text}`), ...c.cast.map((x) => `${x.expr} ${x.action}`)); }
  if (kind === '사내 게시물') { t.push(s.title, s.summary, s.period, s.contact); for (const x of s.sections) t.push(x.heading, ...x.paragraphs); }
  if (kind === '전자책') { t.push(s.subtitle); for (const c of s.chapters) t.push(c.title, ...c.paragraphs); }
  if (kind === '교육영상 스토리보드') for (const x of s.scenes) t.push(x.visual, x.narration, x.caption);
  if (kind === 'TBM 자료') t.push(s.work, s.place, ...s.hazards, ...s.rules, ...s.checks, ...s.emergency);
  if (kind === '홈페이지 게시글') { t.push(s.title, s.summary); for (const x of s.sections) t.push(x.heading, ...x.paragraphs); }
  return t.filter(Boolean);
}
export function imagesOf(kind, s) {
  if (kind === '카드뉴스') return s.cards.map((c) => c.image).filter(Boolean);
  if (kind === '웹툰') return s.cuts.map((c) => c.image).filter(Boolean);
  if (kind === '전자책') return [s.coverImage, ...s.chapters.map((c) => c.image)].filter(Boolean);
  if (kind === '교육영상 스토리보드') return s.scenes.map((x) => x.image).filter(Boolean);
  return s.image ? [s.image] : [];
}
// 출력에 쓰는 모든 그림(회사 로고 포함). 로고는 회사 자산이라 출처·이용 조건 점검에서 뺀다
export function allImagesOf(kind, s) {
  return [...imagesOf(kind, s), ...(s.useLogo && s.logo ? [s.logo] : [])];
}
export function checkSpec(kind, s) {
  const issues = [];
  const all = textsOf(kind, s).join('\n');
  if (PII_RE.some((re) => re.test(all))) issues.push({ kind: '개인정보 의심', detail: '전화번호·이메일·주민등록번호 형태가 있습니다. 지워 주세요.' });
  if (kind === '웹툰') for (const c of s.characters) if (/^[가-힣]{2,4}$/.test(c.name) && !GENERIC_NAME.test(c.name)) issues.push({ kind: '개인정보 의심', detail: `등장인물 '${c.name}'이 실명처럼 보입니다. '작업자 A'처럼 가상 이름을 쓰세요.` });
  if (all.includes(NEEDS_INPUT)) issues.push({ kind: '작성 필요', detail: '근거 자료가 없어 담당자 작성이 필요한 부분이 남아 있습니다.' });
  // 5.5-J 강조색 대비(글자로 쓰이는 색이 바탕과 구분되는지)
  if (s.accent && s.style !== '캠페인형' && contrast(s.accent, (DESIGNS[s.design] || DESIGNS['네이비 기본']).bg) < 3) issues.push({ kind: '색 대비 낮음', detail: `강조색 ${s.accent}이(가) 바탕색과 비슷해 글자가 잘 안 보일 수 있습니다. 더 진한 색을 고르세요.` });
  if (s.useLogo && !s.logo) issues.push({ kind: '로고 없음', detail: "'회사 로고 사용'을 켰지만 로고 그림을 고르지 않았습니다." });
  if (kind === '웹툰') { const names = new Set(s.characters.map((c) => c.name)); for (const c of s.cuts) for (const x of c.cast) if (!names.has(x.who)) issues.push({ kind: '등장인물 확인', detail: `컷 인물 '${x.who}'이(가) 등장인물 목록에 없습니다.` }); }
  for (const im of imagesOf(kind, s)) {
    if (!im.source) issues.push({ kind: '그림 출처', detail: '그림의 출처를 입력하세요.' });
    if (!im.license) issues.push({ kind: '그림 이용 조건', detail: '그림의 이용 조건(라이선스)을 입력하세요.' });
  }
  return issues;
}

// ───────── SVG 만들기 ─────────
// opts.imgHref(fileId) → href(서버: data URI, 화면: 서명 URL), opts.qrSvg → QR 코드 SVG 조각(path), opts.px → [w,h] 지정
const svgOpen = (w, h, bg) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${bg}"/>`;
function imageOrPicto(o, { x, y, w, h, image, picto, d }) {
  if (image && o.imgHref) {
    const href = o.imgHref(image.fileId);
    if (href) {
      const cap = [image.ai ? AI_IMAGE_LABEL : '', image.caption, image.source && `출처: ${image.source}`].filter(Boolean).join(' · ');
      const cs = Math.max(10, h * 0.045);
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${d.card}"/><image x="${x}" y="${y}" width="${w}" height="${h - (cap ? cs * 1.8 : 0)}" preserveAspectRatio="xMidYMid meet" xlink:href="${esc(href)}" href="${esc(href)}"/>${cap ? textBlock({ x, y: y + h - cs * 1.6, w, text: cap, size: cs, color: d.sub, anchor: 'middle' }).svg : ''}`;
    }
  }
  const r = Math.min(w, h) * 0.42;
  return picto ? pictoSvg(picto, x + w / 2, y + h / 2, r) : '';
}
function qrBlock(o, x, y, size, label, d) {
  if (!o.qrSvg) return '';
  const m = /viewBox="0 0 (\d+) (\d+)"/.exec(o.qrSvg); const n = m ? Number(m[1]) : 33;
  const paths = (o.qrSvg.match(/<path[^>]*\/>/g) || []).join('');
  return `<rect x="${x - size * 0.06}" y="${y - size * 0.06}" width="${size * 1.12}" height="${size * 1.12}" fill="#fff"/><g transform="translate(${x},${y}) scale(${(size / n).toFixed(4)})">${paths}</g>${label ? textBlock({ x: x - size * 0.3, y: y + size * 1.1, w: size * 1.6, text: label, size: size * 0.1, color: d.sub, anchor: 'middle' }).svg : ''}`;
}

export function posterSvg(s, o = {}) {
  const style = POSTER_STYLES[s.style] ? s.style : '기본형';
  const camp = style === '캠페인형'; const imgMain = style === '이미지 중심형'; const warn = style === '경고형'; const steps = style === '교육형';
  const base = designOf(s); const [W, H] = o.px || posterPx(s); const u = Math.min(W, H) / 1000; const land = W > H * 1.1;
  const ink = inkOn(base.accent);
  const d = camp ? { ...base, bg: base.accent, band: '', head: ink, text: ink, sub: ink, accent: ink, card: '#FFFFFF' } : base;
  const safe = o.px ? 0 : posterSafe(s); const m = Math.max(60 * u, safe); const topPad = Math.max(m * 0.7, safe);
  const issues = []; let out = svgOpen(W, H, d.bg);
  const lead = POSTER_TYPES[s.posterType]?.lead || '';
  const hlText = s.headline || NEEDS_INPUT;
  const fitHead = (size0, w, maxLines) => { let hs = size0; for (const k of [1, 0.88, 0.78, 0.7, 0.62]) { hs = size0 * k; if (wrapText(hlText, hs, w, true).length <= maxLines) break; } return hs; };
  const footH = 150 * u + safe * 0.6; const bottom = H - footH;
  const sloganH = s.slogan && !camp ? 104 * u : 0; const bodyBottom = bottom - sloganH;
  const picto = s.picto || (warn ? 'warning' : '');
  const href = s.image && o.imgHref ? o.imgHref(s.image.fileId) : null;
  const capOf = (im) => [im?.ai ? AI_IMAGE_LABEL : '', im?.caption, im?.source && `출처: ${im.source}`].filter(Boolean).join(' · ');
  const placeholder = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${d.card}"/><rect x="${x + 16 * u}" y="${y + 16 * u}" width="${w - 32 * u}" height="${h - 32 * u}" fill="none" stroke="#9AA6BC" stroke-width="${3 * u}" stroke-dasharray="${14 * u} ${10 * u}"/>${picto ? pictoSvg(picto, x + w / 2, y + h * 0.42, Math.min(w, h) * 0.22) : ''}${textBlock({ x: x + 30 * u, y: y + h * 0.72, w: w - 60 * u, text: '사진·일러스트 넣을 자리', size: 30 * u, color: '#5A6478', anchor: 'middle' }).svg}`;
  let tx = m; let tw = W - 2 * m; let ty; let visTop = null; let sideW = 0;
  const head = (x, y, w, maxH, color, leadColor, size0) => {
    let h = 0; let svg = '';
    if (lead) { svg += textBlock({ x, y, w, text: lead, size: 34 * u, color: leadColor, bold: true }).svg; h += 52 * u; }
    const hs = fitHead(size0, w, 2);
    const hl = textBlock({ x, y: y + h, w, maxH: maxH - h, text: hlText, size: hs, color, bold: true, lh: 1.18 });
    if (hl.overflow) issues.push({ kind: '제목 넘침', detail: '제목이 머리 부분을 넘습니다. 줄이거나 글자를 줄이세요.' });
    return { svg: svg + hl.svg, h: h + hl.h };
  };
  const needHead = (w, size0) => (lead ? 52 * u : 0) + wrapText(hlText, fitHead(size0, w, 2), w, true).length * fitHead(size0, w, 2) * 1.18;
  if (imgMain) {
    if (land) {
      const iw = W * 0.5; out += href ? `<image x="0" y="0" width="${iw}" height="${bottom}" preserveAspectRatio="xMidYMid slice" xlink:href="${esc(href)}" href="${esc(href)}"/>` : placeholder(0, 0, iw, bottom);
      tx = iw + m * 0.7; tw = W - tx - m; ty = topPad;
      const hd = head(tx, ty, tw, bodyBottom * 0.45, d.text, d.accent, 72 * u); out += hd.svg; ty += hd.h + 30 * u;
      if (href && capOf(s.image)) out += textBlock({ x: tx, y: bodyBottom - 34 * u, w: tw, maxH: 34 * u, text: capOf(s.image), size: 18 * u, color: d.sub }).svg;
    } else {
      const ovH = needHead(W - 2 * m, 88 * u) + 64 * u; ty = 0;
      visTop = (vk) => {
        const imgH = Math.max(H * 0.5 * vk, ovH + 120 * u); let svg = href ? `<image x="0" y="0" width="${W}" height="${imgH}" preserveAspectRatio="xMidYMid slice" xlink:href="${esc(href)}" href="${esc(href)}"/>` : `<rect x="0" y="0" width="${W}" height="${imgH}" fill="${d.card}"/>${placeholder(0, 0, W, imgH - ovH)}`;
        svg += `<rect x="0" y="${imgH - ovH}" width="${W}" height="${ovH}" fill="#0B1730" fill-opacity="0.74"/>`;
        svg += head(m, imgH - ovH + 30 * u, W - 2 * m, ovH - 34 * u, '#FFFFFF', '#CFE0FF', 88 * u).svg;
        let y = imgH + 24 * u;
        if (href && capOf(s.image)) { svg += textBlock({ x: m, y, w: W - 2 * m, maxH: 30 * u, text: capOf(s.image), size: 20 * u, color: d.sub }).svg; y += 34 * u; }
        return { svg, ty: y + 16 * u };
      };
    }
  } else if (camp) {
    ty = topPad;
    const hd = head(m, ty, W - 2 * m, H * 0.4, ink, ink, (land ? 104 : 120) * u); out += hd.svg; ty += hd.h + 24 * u;
    if (s.sub) { const b = textBlock({ x: m, y: ty, w: W - 2 * m, text: s.sub, size: 48 * u, color: ink, bold: true }); out += b.svg; ty += b.h + 20 * u; }
    if ((href || picto) && land) { sideW = W * 0.3; out += imageOrPicto(o, { x: W - m - sideW, y: ty, w: sideW, h: bodyBottom - ty - 16 * u, image: s.image, picto, d: { ...d, card: d.bg, sub: ink } }); }
    else if (href || picto) { const y0 = ty; const vh0 = Math.min((bodyBottom - ty) * 0.34, H * 0.22); visTop = (vk) => { const vh = vh0 * vk; return { svg: imageOrPicto(o, { x: m, y: y0, w: W - 2 * m, h: vh, image: s.image, picto, d: { ...d, card: d.bg, sub: ink } }), ty: y0 + vh + 24 * u }; }; }
  } else {
    const need = topPad + (warn ? 40 * u : 0) + needHead(W - 2 * m, (land ? 84 : 92) * u) + 36 * u;
    const bandH = Math.min(H * (land ? 0.42 : 0.34), Math.max(land ? H * 0.26 : H * 0.2, need));
    if (d.band) out += `<rect width="${W}" height="${bandH}" fill="${d.band}"/>`; else out += `<rect y="${bandH - 8 * u}" width="${W}" height="${8 * u}" fill="${d.accent}"/>`;
    let hy = topPad;
    if (warn) { const sh = 26 * u; let st = ''; for (let x = -sh * 2; x < W + sh * 2; x += sh * 2) st += `<path d="M${x.toFixed(1)} 0 L${(x + sh).toFixed(1)} 0 L${(x + sh * 2).toFixed(1)} ${sh} L${(x + sh).toFixed(1)} ${sh} Z" fill="#111111"/>`; out += `<rect width="${W}" height="${sh}" fill="#FFD400"/>${st}`; hy = Math.max(hy, sh + 14 * u); }
    out += head(m, hy, W - 2 * m, bandH - hy - 8 * u, d.head, d.band ? d.head : d.accent, (land ? 84 : 92) * u).svg;
    const top = bandH + m * 0.6; ty = top;
    const pos = s.imagePos && s.imagePos !== '자동' ? s.imagePos : land ? '옆' : '위';
    if (href || picto) {
      if (pos === '배경') {
        if (href) out += `<image x="0" y="${bandH}" width="${W}" height="${bodyBottom - bandH}" preserveAspectRatio="xMidYMid slice" xlink:href="${esc(href)}" href="${esc(href)}"/><rect x="0" y="${bandH}" width="${W}" height="${bodyBottom - bandH}" fill="${d.bg}" fill-opacity="0.82"/>`;
        else out += `<g opacity="0.12">${pictoSvg(picto, W / 2, (bandH + bodyBottom) / 2, Math.min(W, bodyBottom - bandH) * 0.36)}</g>`;
        if (href && capOf(s.image)) out += textBlock({ x: m, y: bodyBottom - 34 * u, w: W - 2 * m, maxH: 32 * u, text: capOf(s.image), size: 18 * u, color: d.sub }).svg;
      } else if (pos === '옆') { const vw = W * (land ? 0.36 : 0.4); out += imageOrPicto(o, { x: W - m - vw, y: top, w: vw, h: bodyBottom - top - m * 0.3, image: s.image, picto, d }); tw = W - 3 * m - vw; }
      else visTop = (vk) => { const vh = (bodyBottom - top) * 0.38 * vk; return { svg: imageOrPicto(o, { x: m, y: top, w: W - 2 * m, h: vh, image: s.image, picto, d }), ty: top + vh + m * 0.5 }; };
    }
  }
  // 본문: 부제·강조 수칙·수칙 목록 — 넘치면 그림(위 배치)과 글자를 단계적으로 줄인다(최소 72%)
  if (camp) { tx = m + 30 * u; tw = W - 2 * m - 60 * u - (sideW ? sideW + m * 0.5 : 0); }
  const textColor = camp ? '#1F2937' : d.text; const accentC = camp ? base.accent : d.accent;
  const items = s.bullets.filter((b) => b !== s.emphasis);
  const list = items.length ? items : s.emphasis ? [] : [NEEDS_INPUT];
  const renderBody = (k, vk) => {
    let y = ty; let svg = ''; const over = []; let cardTop = null;
    if (visTop) { const v = visTop(vk); svg += v.svg; y = v.ty; }
    if (s.sub && !camp) { const b = textBlock({ x: tx, y, w: tw, text: s.sub, size: 46 * u * k, color: d.accent, bold: true }); svg += b.svg; y += b.h + 18 * u; }
    if (camp) { cardTop = y; y += 30 * u; }
    let card = '';
    if (s.emphasis) {
      const es = (land ? 40 : 46) * u * k; const eb = textBlock({ x: tx + 34 * u, y: y + 52 * u, w: tw - 52 * u, maxH: bodyBottom - y - 70 * u, text: s.emphasis, size: es, color: textColor, bold: true });
      card += `<rect x="${tx}" y="${y}" width="${tw}" height="${eb.h + 70 * u}" fill="${camp ? '#FFF7D6' : d.card}"/><rect x="${tx}" y="${y}" width="${12 * u}" height="${eb.h + 70 * u}" fill="${accentC}"/>`;
      card += textBlock({ x: tx + 34 * u, y: y + 12 * u, w: tw - 52 * u, text: '꼭 지킬 것', size: 26 * u, color: accentC, bold: true }).svg + eb.svg;
      if (eb.overflow) over.push('강조 수칙');
      y += eb.h + 70 * u + 22 * u;
    }
    const bs = (land ? 42 : 50) * u * (camp ? 0.86 : 1) * k; let bover = false;
    if (steps) {
      list.forEach((t, i) => {
        if (bover) return; const r = bs * 0.62; const b = textBlock({ x: tx + r * 2 + 18 * u, y, w: tw - r * 2 - 18 * u, maxH: bodyBottom - y - 20 * u, text: t, size: bs, color: textColor, lh: 1.3 });
        if (b.overflow) { bover = true; return; }
        card += `<circle cx="${(tx + r).toFixed(1)}" cy="${(y + bs * 0.62).toFixed(1)}" r="${r.toFixed(1)}" fill="${accentC}"/><text x="${(tx + r).toFixed(1)}" y="${(y + bs * 0.62 + bs * 0.3).toFixed(1)}" font-family="${FONT}" font-size="${(bs * 0.8).toFixed(1)}" font-weight="700" fill="${inkOn(accentC)}" text-anchor="middle">${i + 1}</text>${b.svg}`;
        y += b.h + bs * 0.4;
      });
    } else {
      const bl = textBlock({ x: tx, y, w: tw, maxH: bodyBottom - y - 20 * u, text: list, size: bs, color: textColor, bullet: '•', lh: 1.32, bold: warn });
      card += bl.svg; bover = bl.overflow; y += bl.h;
    }
    if (bover) over.push('수칙');
    if (camp) svg += `<rect x="${tx - 30 * u}" y="${cardTop}" width="${tw + 60 * u}" height="${Math.max(80 * u, Math.min(bodyBottom - 16 * u, y + 24 * u) - cardTop)}" rx="${18 * u}" fill="#FFFFFF" fill-opacity="0.94"/>`;
    return { svg: svg + card, over };
  };
  let body = null;
  for (const [k, vk] of [[1, 1], [0.92, 0.85], [0.84, 0.72], [0.78, 0.6], [0.72, 0.5]]) { body = renderBody(k, vk); if (!body.over.length) break; }
  out += body.svg;
  if (body.over.includes('강조 수칙')) issues.push({ kind: '본문 넘침', detail: '강조 수칙이 포스터 안에 다 들어가지 않습니다.' });
  if (body.over.includes('수칙')) issues.push({ kind: '본문 넘침', detail: '수칙 문장이 포스터 안에 다 들어가지 않습니다(글자를 72%까지 줄여도 넘침). 줄이거나 항목을 줄이세요.' });
  // 구호 띠
  if (sloganH) {
    out += `<rect y="${bodyBottom}" width="${W}" height="${sloganH}" fill="${d.accent}"/>`;
    const sb = textBlock({ x: m, y: bodyBottom + 22 * u, w: W - 2 * m, maxH: sloganH - 30 * u, text: s.slogan, size: 48 * u, color: inkOn(d.accent), bold: true, anchor: 'middle' });
    out += sb.svg; if (sb.overflow) issues.push({ kind: '구호 넘침', detail: '구호가 한 줄을 넘습니다. 짧게 줄이세요.' });
  }
  // 바닥: 기관명·날짜·출처·로고·QR
  out += camp ? `<rect y="${bottom}" width="${W}" height="${footH}" fill="#000000" fill-opacity="0.18"/>` : `<rect y="${bottom}" width="${W}" height="${footH}" fill="${d.band || d.card}"/>`;
  const fc = camp ? ink : d.band ? d.head : d.text; const fy = bottom + 14 * u;
  const qs = Math.min(footH * 0.78, footH - safe - 24 * u); const hasQr = !!(o.qrSvg && s.qr?.url);
  const logoHref = s.useLogo && s.logo && o.imgHref ? o.imgHref(s.logo.fileId) : null; const lw = logoHref ? Math.min(qs * 2.6, W * 0.22) : 0;
  const fw = W - 2 * m - (hasQr ? qs + m * 0.5 : 0) - (lw ? lw + m * 0.5 : 0);
  out += textBlock({ x: m, y: fy, w: fw, maxH: 44 * u, text: [s.orgName, s.dateText].filter(Boolean).join('  ·  ') || ' ', size: 30 * u, color: fc, bold: true }).svg;
  out += textBlock({ x: m, y: fy + 48 * u, w: fw, maxH: Math.max(26 * u, footH - 62 * u - safe), text: s.sourceNote ? `출처: ${s.sourceNote}` : '', size: 20 * u, color: fc, lh: 1.25 }).svg;
  if (hasQr) out += qrBlock({ qrSvg: o.qrSvg }, W - m - qs, fy, qs, '', d);
  if (logoHref) out += `<image x="${W - m - (hasQr ? qs + m * 0.5 : 0) - lw}" y="${fy}" width="${lw}" height="${qs}" preserveAspectRatio="xMaxYMid meet" xlink:href="${esc(logoHref)}" href="${esc(logoHref)}"/>`;
  if (o.guides && safe) out += `<rect x="${safe}" y="${safe}" width="${W - 2 * safe}" height="${H - 2 * safe}" fill="none" stroke="#E11D48" stroke-width="${3 * u}" stroke-dasharray="${18 * u} ${12 * u}"/>`;
  const seen = new Set(); for (let i = issues.length - 1; i >= 0; i--) { const k = issues[i].kind + issues[i].detail; if (seen.has(k)) issues.splice(i, 1); else seen.add(k); }
  if (safe) { const b = outOfSafe(out, W, H, safe); if (b.length) issues.push({ kind: '안전여백 침범', detail: `글자 ${b.length}곳이 인쇄 안전여백(${SAFE_MM}mm) 밖에 있습니다: ${b.slice(0, 3).join(', ')}` }); }
  return { svg: `${out}</svg>`, w: W, h: H, issues };
}

export function cardSvgs(s, o = {}) {
  const d = designOf(s); const [W, H] = CARD_SIZES[s.cardSize]; const u = W / 1000; const m = 64 * u; const n = s.cards.length;
  const issues = [];
  const pages = s.cards.map((c, i) => {
    let out = svgOpen(W, H, d.bg); const first = i === 0;
    const bandH = first ? H * 0.5 : 200 * u;
    out += d.band ? `<rect width="${W}" height="${bandH}" fill="${d.band}"/>` : `<rect y="${bandH - 8 * u}" width="${W}" height="${8 * u}" fill="${d.accent}"/>`;
    const t = textBlock({ x: m, y: first ? bandH * 0.32 : 52 * u, w: W - 2 * m, maxH: bandH - (first ? bandH * 0.32 : 52 * u) - 20 * u, text: c.title || NEEDS_INPUT, size: (first ? 76 : 54) * u, color: d.head, bold: true, lh: 1.2 });
    out += t.svg; if (t.overflow) issues.push({ kind: '제목 넘침', detail: `${i + 1}번 카드 제목이 넘칩니다.`, card: i + 1 });
    let y = bandH + 50 * u; const bottom = H - 90 * u;
    if (c.image || c.picto) { const vh = first ? (bottom - y) * 0.55 : (bottom - y) * 0.42; out += imageOrPicto(o, { x: m, y, w: W - 2 * m, h: vh, image: c.image, picto: c.picto, d }); y += vh + 30 * u; }
    const b = textBlock({ x: m, y, w: W - 2 * m, maxH: bottom - y, text: c.body.length ? c.body : (first ? [] : [NEEDS_INPUT]), size: 40 * u, color: d.text, bullet: first ? '' : '•', lh: 1.35 });
    out += b.svg; if (b.overflow) issues.push({ kind: '본문 넘침', detail: `${i + 1}번 카드 본문이 넘칩니다.`, card: i + 1 });
    out += textBlock({ x: m, y: H - 70 * u, w: W - 2 * m - 120 * u, text: i === n - 1 && s.sourceNote ? `출처: ${s.sourceNote}` : (s.orgName || ''), size: 22 * u, color: d.sub }).svg;
    out += `<text x="${W - m}" y="${H - 44 * u}" font-family="${FONT}" font-size="${26 * u}" fill="${d.sub}" text-anchor="end">${i + 1} / ${n}</text>`;
    if (first || i === n - 1) out += logoSvg(s, o, W - m - 180 * u, first ? 24 * u : H - 150 * u, 180 * u, 60 * u);
    return `${out}</svg>`;
  });
  return { pages, w: W, h: H, issues };
}

export function webtoonSvg(s, o = {}) {
  const d = DESIGNS['미니멀 화이트']; const W = 1080; const m = 40; const panelH = 760; const gap = 36; const headH = 190; const footH = 230;
  const acc = HEX.test(s.accent || '') ? s.accent : '#1B2B4B'; const ink = inkOn(acc);
  const n = Math.max(1, s.cuts.length); const issues = [];
  // 정리 칸: 사고 원인·예방대책·핵심 안전수칙(입력한 것만)
  const sum = [['사고 원인', s.cause || []], ['예방대책', s.prevention || []], ['핵심 안전수칙', s.rules || []]].filter(([, v]) => v.length);
  const sw = W - 2 * m - 60; const sumH = sum.length ? 40 + sum.reduce((a, [, v]) => a + 48 + v.reduce((b, t) => b + wrapText(`• ${t}`, 28, sw).length * 28 * 1.35 + 6, 0), 0) : 0;
  const H = Math.ceil(headH + n * (panelH + gap) + (sumH ? sumH + gap : 0) + footH); // 정수 픽셀(출력 크기 검증)
  let out = svgOpen(W, H, '#FFFFFF');
  out += `<rect width="${W}" height="${headH - 30}" fill="${acc}"/>`;
  const logoHref = s.useLogo && s.logo && o.imgHref ? o.imgHref(s.logo.fileId) : null; const tw = W - 2 * m - (logoHref ? 180 : 0);
  const label = [s.storyType === '사고사례 만화' ? '사고사례 만화' : '안전보건 웹툰', s.series && `${s.series} 제${s.episode || 1}화`].filter(Boolean).join(' · ');
  out += textBlock({ x: m, y: 12, w: tw, maxH: 30, text: label, size: 22, color: ink, bold: true }).svg;
  const tb = textBlock({ x: m, y: 44, w: tw, maxH: 60, text: o.title || '안전 웹툰', size: 44, color: ink, bold: true }); out += tb.svg;
  if (tb.overflow) issues.push({ kind: '제목 넘침', detail: '웹툰 제목이 한 줄을 넘습니다.' });
  out += textBlock({ x: m, y: 106, w: tw, maxH: 40, text: s.message || NEEDS_INPUT, size: 26, color: ink }).svg;
  if (logoHref) out += `<image x="${W - m - 160}" y="22" width="160" height="96" preserveAspectRatio="xMaxYMid meet" xlink:href="${esc(logoHref)}" href="${esc(logoHref)}"/>`;
  (s.cuts.length ? s.cuts : [{ scene: NEEDS_INPUT, narration: '', lines: [], cast: [] }]).forEach((c, i) => {
    const y = headH + i * (panelH + gap);
    out += `<rect x="${m}" y="${y}" width="${W - 2 * m}" height="${panelH}" fill="#F7F9FD" stroke="#1B2B4B" stroke-width="6" rx="6"/>`;
    const href = c.image && o.imgHref ? o.imgHref(c.image.fileId) : null;
    if (href) out += `<image x="${m + 3}" y="${y + 3}" width="${W - 2 * m - 6}" height="${panelH - 6}" preserveAspectRatio="xMidYMid ${c.fit === 'meet' ? 'meet' : 'slice'}" xlink:href="${esc(href)}" href="${esc(href)}"/>`;
    else {
      const desc = [`그림 자리 — ${c.scene || NEEDS_INPUT}`, s.setting && `작업환경: ${s.setting}`, ...(c.cast || []).map((x) => `${x.who}: ${[x.expr && `표정 ${x.expr}`, x.action && `행동 ${x.action}`].filter(Boolean).join(' · ')}`)].filter(Boolean);
      out += `<rect x="${m + 40}" y="${y + 120}" width="${W - 2 * m - 80}" height="${panelH - 380}" fill="none" stroke="#9AA6BC" stroke-width="3" stroke-dasharray="14 10"/>`;
      out += textBlock({ x: m + 70, y: y + 150, w: W - 2 * m - 140, maxH: panelH - 440, text: desc, size: 26, color: '#5A6478' }).svg;
    }
    out += `<text x="${m + 18}" y="${y + 46}" font-family="${FONT}" font-size="26" font-weight="700" fill="#1F5FD1">#${i + 1}</text>`;
    if (c.narration) { const nb = textBlock({ x: m + 90, y: y + 18, w: W - 2 * m - 120, maxH: 80, text: c.narration, size: 28, color: '#1B2B4B', bold: true }); out += `<rect x="${m + 76}" y="${y + 14}" width="${W - 2 * m - 96}" height="${nb.h + 16}" fill="#FFFFFF" stroke="#1B2B4B" stroke-width="3"/>${nb.svg}`; if (nb.overflow) issues.push({ kind: '본문 넘침', detail: `${i + 1}컷 내레이션이 깁니다.` }); }
    let by = y + panelH - 30;
    [...c.lines].reverse().forEach((l) => {
      const bw = W - 2 * m - 120; const tb2 = textBlock({ x: m + 90, y: 0, w: bw - 40, maxH: 110, text: `${l.who ? `${l.who}: ` : ''}${l.text}`, size: 30, color: '#111' });
      const bh = Math.min(tb2.h, 110) + 24; by -= bh + 14;
      out += `<rect x="${m + 70}" y="${by}" width="${bw}" height="${bh}" rx="28" fill="#FFFFFF" stroke="#111" stroke-width="3"/>`;
      out += textBlock({ x: m + 90, y: by + 12, w: bw - 40, maxH: 110, text: `${l.who ? `${l.who}: ` : ''}${l.text}`, size: 30, color: '#111' }).svg;
      if (tb2.overflow) issues.push({ kind: '본문 넘침', detail: `${i + 1}컷 대사가 말풍선을 넘습니다.` });
    });
    if (c.image?.ai) out += `<text x="${W - m - 14}" y="${y + panelH - 10}" font-family="${FONT}" font-size="20" fill="#5A6478" text-anchor="end">${esc(AI_IMAGE_LABEL)}</text>`;
  });
  if (sumH) {
    let y = headH + n * (panelH + gap);
    out += `<rect x="${m}" y="${y}" width="${W - 2 * m}" height="${sumH}" fill="#EEF3FB" stroke="${acc}" stroke-width="4" rx="10"/>`; y += 24;
    for (const [t, v] of sum) {
      out += textBlock({ x: m + 30, y, w: sw, text: t, size: 32, color: acc === '#FFFFFF' ? '#1B2B4B' : (inkOn(acc) === '#FFFFFF' ? acc : '#1B2B4B'), bold: true }).svg; y += 48;
      for (const it of v) { const b = textBlock({ x: m + 30, y, w: sw, text: `• ${it}`, size: 28, color: '#1F2937' }); out += b.svg; y += b.h + 6; }
    }
  }
  const fy = H - footH + 10;
  out += `<rect x="0" y="${fy}" width="${W}" height="${footH - 10}" fill="${d.card}"/>`;
  out += textBlock({ x: m, y: fy + 24, w: W - 2 * m, text: `※ ${WEBTOON_DISCLAIMER}`, size: 24, color: '#1F2937', lh: 1.4 }).svg;
  out += textBlock({ x: m, y: fy + 140, w: W - 2 * m, maxH: 70, text: [s.sourceNote && `출처: ${s.sourceNote}`, s.orgName].filter(Boolean).join(' · '), size: 20, color: '#5A6478' }).svg;
  return { svg: `${out}</svg>`, w: W, h: H, issues };
}

// 5.5-J 게시용 썸네일 제작안(1280×720): 첫 그림이 있는 컷 + 제목·핵심 메시지
export const THUMB_PX = [1280, 720];
export function webtoonThumbSvg(s, o = {}) {
  const [W, H] = THUMB_PX; const acc = HEX.test(s.accent || '') ? s.accent : '#1B2B4B'; const ink = inkOn(acc); const issues = [];
  let out = svgOpen(W, H, acc);
  const cut = s.cuts.find((c) => c.image && o.imgHref && o.imgHref(c.image.fileId)); const iw = Math.round(W * 0.46);
  if (cut) {
    const href = o.imgHref(cut.image.fileId);
    out += `<image x="0" y="0" width="${iw}" height="${H}" preserveAspectRatio="xMidYMid slice" xlink:href="${esc(href)}" href="${esc(href)}"/>`;
    if (cut.image.ai) out += `<rect x="0" y="${H - 40}" width="${iw}" height="40" fill="#000" fill-opacity="0.5"/><text x="16" y="${H - 13}" font-family="${FONT}" font-size="20" fill="#FFFFFF">${esc(AI_IMAGE_LABEL)}</text>`;
  } else {
    out += `<rect width="${iw}" height="${H}" fill="#FFFFFF" fill-opacity="0.12"/>${pictoSvg(s.storyType === '사고사례 만화' ? 'warning' : 'helmet', iw / 2, H * 0.44, 150)}`;
    out += textBlock({ x: 30, y: H * 0.72, w: iw - 60, text: '대표 그림 자리(컷 그림을 넣으면 첫 그림이 들어갑니다)', size: 24, color: ink, anchor: 'middle' }).svg;
  }
  const x = iw + 56; const w = W - x - 56;
  out += textBlock({ x, y: 64, w, maxH: 40, text: [s.storyType === '사고사례 만화' ? '사고사례 만화' : '안전보건 웹툰', s.series && `${s.series} 제${s.episode || 1}화`].filter(Boolean).join(' · '), size: 30, color: ink, bold: true }).svg;
  const title = o.title || NEEDS_INPUT; let ts = 76; for (const k of [1, 0.88, 0.76, 0.66]) { ts = 76 * k; if (wrapText(title, ts, w, true).length <= 3) break; }
  const tb = textBlock({ x, y: 128, w, maxH: ts * 1.2 * 3 + 4, text: title, size: ts, color: ink, bold: true, lh: 1.2 }); out += tb.svg;
  if (tb.overflow) issues.push({ kind: '제목 넘침', detail: '썸네일 제목이 3줄을 넘습니다. 제목을 줄이세요.' });
  out += textBlock({ x, y: 128 + tb.h + 28, w, maxH: 34 * 1.35 * 2 + 2, text: s.message || '', size: 34, color: ink }).svg;
  const logoHref = s.useLogo && s.logo && o.imgHref ? o.imgHref(s.logo.fileId) : null;
  if (logoHref) out += `<image x="${W - 56 - 200}" y="${H - 56 - 80}" width="200" height="80" preserveAspectRatio="xMaxYMax meet" xlink:href="${esc(logoHref)}" href="${esc(logoHref)}"/>`;
  out += textBlock({ x, y: H - 76, w: w - (logoHref ? 220 : 0), maxH: 36, text: s.orgName || '', size: 26, color: ink }).svg;
  return { svg: `${out}</svg>`, w: W, h: H, issues };
}

// 5.5-J 컷별 그림 설명(외부 그림 도구·담당자 그림 작업용, 복사해서 사용)
export function cutPrompts(s, title = '') {
  const look = (s.characters || []).filter((c) => c.look).map((c) => `${c.name}: ${c.look}`).join('; ');
  return (s.cuts || []).map((c, i) => [
    `${i + 1}컷 — 산업 현장 안전교육용 웹툰 한 컷${title ? `(${title})` : ''}`,
    `장면: ${c.scene || NEEDS_INPUT}`,
    s.setting ? `작업환경: ${s.setting}` : '',
    (c.cast || []).length ? `인물: ${c.cast.map((x) => `${x.who}${x.expr ? ` 표정 ${x.expr}` : ''}${x.action ? ` 행동 ${x.action}` : ''}`).join(' / ')}` : '',
    look ? `인물 외형(시리즈 내내 같게): ${look}` : '',
    '스타일: 깔끔한 웹툰 그림체, 실제 사진처럼 보이지 않게. 말풍선·글자는 넣지 않기(대사는 편집 화면에서 넣음).',
    '조건: 실존 인물·실제 회사 로고·상표 없이, 다치는 장면은 잔혹하지 않게, 보호구는 올바르게 착용.',
  ].filter(Boolean).join('\n'));
}

// TBM: A4 세로 1~2쪽(300dpi). 서명·이름은 비워 둠
export function tbmSvgs(s, o = {}) {
  const [W, H] = SIZES.A4.px; const u = W / 1000; const m = 80 * u; const issues = [];
  const pages = []; let out = ''; let y = 0;
  const newPage = () => { if (out) pages.push(`${out}</svg>`); out = svgOpen(W, H, '#FFFFFF'); y = m; };
  const room = (h) => y + h <= H - m;
  newPage();
  out += `<rect x="${m}" y="${y}" width="${W - 2 * m}" height="${90 * u}" fill="#1B2B4B"/>`;
  out += textBlock({ x: m + 24 * u, y: y + 18 * u, w: W - 2 * m, text: 'TBM(작업 전 안전점검회의) 자료', size: 40 * u, color: '#FFFFFF', bold: true }).svg;
  y += 110 * u;
  const meta = [['일시', s.dateText], ['장소', s.place], ['작업 내용', s.work], ['진행자', '']];
  const rh = 46 * u; const lw = 160 * u;
  meta.forEach(([k, v], i) => {
    out += `<rect x="${m}" y="${y + i * rh}" width="${lw}" height="${rh}" fill="#E8EEF8" stroke="#8796B0" stroke-width="${1.5 * u}"/><rect x="${m + lw}" y="${y + i * rh}" width="${W - 2 * m - lw}" height="${rh}" fill="#fff" stroke="#8796B0" stroke-width="${1.5 * u}"/>`;
    out += textBlock({ x: m + 14 * u, y: y + i * rh + 12 * u, w: lw - 20 * u, text: k, size: 22 * u, color: '#1B2B4B', bold: true }).svg;
    out += textBlock({ x: m + lw + 14 * u, y: y + i * rh + 12 * u, w: W - 2 * m - lw - 28 * u, maxH: rh - 14 * u, text: v || '', size: 22 * u, color: '#1F2937' }).svg;
  });
  y += meta.length * rh + 28 * u;
  const section = (title, items, bullet) => {
    const body = items.length ? items : [NEEDS_INPUT];
    const est = 40 * u + body.reduce((a, t) => a + wrapText(`${bullet} ${t}`, 22 * u, W - 2 * m - 30 * u).length * 22 * u * 1.3 + 8 * u, 0);
    if (!room(est)) { if (pages.length >= 1) issues.push({ kind: '2쪽 초과', detail: `'${title}'까지 넣으면 2쪽을 넘습니다. 항목을 줄이세요.` }); newPage(); }
    out += `<rect x="${m}" y="${y}" width="${8 * u}" height="${32 * u}" fill="#1F5FD1"/>`;
    out += textBlock({ x: m + 20 * u, y: y - 2 * u, w: W - 2 * m, text: title, size: 26 * u, color: '#1B2B4B', bold: true }).svg; y += 42 * u;
    const b = textBlock({ x: m + 16 * u, y, w: W - 2 * m - 30 * u, text: body, size: 22 * u, color: '#1F2937', bullet, lh: 1.3 }); out += b.svg; y += b.h + 14 * u;
  };
  section('오늘의 위험요인', s.hazards, '•');
  section('안전수칙', s.rules, '•');
  section('작업 전 확인사항', s.checks, '□');
  section('비상시 조치', s.emergency, '•');
  // 참석자 확인(빈칸)
  const rowH = 34 * u; const tblH = 40 * u + (s.attendeeRows + 1) * rowH + 40 * u;
  if (!room(tblH)) { if (pages.length >= 1) issues.push({ kind: '2쪽 초과', detail: '참석자 확인표가 2쪽을 넘습니다. 행 수나 항목을 줄이세요.' }); newPage(); }
  out += textBlock({ x: m, y, w: W - 2 * m, text: '참석자 확인', size: 26 * u, color: '#1B2B4B', bold: true }).svg; y += 40 * u;
  const cols = [['번호', 0.1], ['소속', 0.3], ['성명', 0.3], ['서명', 0.3]]; const tw = W - 2 * m;
  for (let r = 0; r <= s.attendeeRows; r++) {
    let x = m;
    for (const [label, f] of cols) {
      out += `<rect x="${x}" y="${y}" width="${tw * f}" height="${rowH}" fill="${r === 0 ? '#E8EEF8' : '#fff'}" stroke="#8796B0" stroke-width="${1.5 * u}"/>`;
      const t = r === 0 ? label : label === '번호' ? String(r) : '';
      if (t) out += textBlock({ x, y: y + 7 * u, w: tw * f, text: t, size: 18 * u, color: '#1B2B4B', bold: r === 0, anchor: 'middle' }).svg;
      x += tw * f;
    }
    y += rowH;
  }
  out += textBlock({ x: m, y: y + 10 * u, w: W - 2 * m, text: `※ ${TBM_SIGN_NOTE}`, size: 18 * u, color: '#5A6478' }).svg;
  const footer = [s.orgName, s.sourceNote && `근거: ${s.sourceNote}`].filter(Boolean).join(' · ');
  pages.push(`${out}</svg>`);
  const done = pages.map((p, i) => p.replace('</svg>', `${textBlock({ x: m, y: H - m * 0.8, w: W - 2 * m - 120 * u, maxH: 30 * u, text: footer, size: 16 * u, color: '#8796B0' }).svg}<text x="${W - m}" y="${H - m * 0.8 + 16 * u}" font-family="${FONT}" font-size="${16 * u}" fill="#8796B0" text-anchor="end">${i + 1} / ${pages.length}</text></svg>`));
  if (done.length > 2) issues.push({ kind: '2쪽 초과', detail: `TBM 자료가 ${done.length}쪽입니다. A4 1~2쪽으로 줄이세요.` });
  return { pages: done, w: W, h: H, issues };
}

// 홈페이지 게시글: 글자만 다루는 HTML(스크립트·스타일 속성 없음)
export function homepageHtml(s, { imgSrc } = {}) {
  const p = (t) => `<p>${esc(t)}</p>`;
  const img = s.image && imgSrc ? `<figure><img src="${esc(imgSrc)}" alt="${esc(s.image.caption || '')}"><figcaption>${esc([s.image.ai ? AI_IMAGE_LABEL : '', s.image.caption, s.image.source && `출처: ${s.image.source}`].filter(Boolean).join(' · '))}</figcaption></figure>` : '';
  const body = [
    `<h1>${esc(s.title || NEEDS_INPUT)}</h1>`,
    s.summary ? `<p><strong>${esc(s.summary)}</strong></p>` : '',
    img,
    ...s.sections.map((x) => `${x.heading ? `<h2>${esc(x.heading)}</h2>` : ''}${x.paragraphs.map(p).join('')}`),
    s.links.length ? `<h2>관련 자료</h2><ul>${s.links.map((l) => `<li>${l.url ? `<a href="${esc(l.url)}" rel="noopener noreferrer">${esc(l.label)}</a>` : esc(l.label)}</li>`).join('')}</ul>` : '',
    s.sourceNote ? `<p><small>출처: ${esc(s.sourceNote)}</small></p>` : '',
    s.orgName || s.dateText ? `<p><small>${esc([s.orgName, s.dateText].filter(Boolean).join(' · '))}</small></p>` : '',
  ].filter(Boolean).join('\n');
  return `<article>\n${body}\n</article>`;
}
export function homepageText(s) {
  const L = [s.title || NEEDS_INPUT, ''];
  if (s.summary) L.push(s.summary, '');
  for (const x of s.sections) { if (x.heading) L.push(`■ ${x.heading}`); for (const p of x.paragraphs) L.push(p); L.push(''); }
  if (s.links.length) { L.push('■ 관련 자료'); for (const l of s.links) L.push(`- ${l.label}${l.url ? ` (${l.url})` : ''}`); L.push(''); }
  if (s.sourceNote) L.push(`출처: ${s.sourceNote}`);
  if (s.orgName || s.dateText) L.push([s.orgName, s.dateText].filter(Boolean).join(' · '));
  return L.join('\n').trim();
}

// 외부 그림 생성 도구에 붙여 넣을 설명(복사용) — 실제 사진처럼 보이지 않게, 실존 인물·상표 없이
export function imagePrompt(kind, s, title = '') {
  const what = kind === '웹툰' ? [s.setting && `작업환경 ${s.setting}`, ...s.cuts.map((c, i) => `${i + 1}컷: ${c.scene}`)].filter(Boolean).join(' / ') : kind === '카드뉴스' ? s.cards.map((c) => c.title).join(' / ') : kind === '포스터' ? `${s.headline} — ${s.bullets.slice(0, 3).join(', ')}` : kind === '전자책' ? s.chapters.map((c) => c.title).join(' / ') : kind === '교육영상 스토리보드' ? s.scenes.map((x, i) => `${i + 1}: ${x.visual}`).join(' / ') : s.title || title;
  return [
    `산업 현장 안전교육용 ${kind} 삽화. 주제: ${title || s.headline || s.title || ''}`,
    `장면: ${String(what || '').slice(0, 600)}`,
    '스타일: 단순한 플랫 일러스트, 밝은 색, 네이비·블루 계열. 실제 사진처럼 보이지 않게 그림체로.',
    '조건: 실존 인물·실제 회사 로고·상표·글자 넣지 않기, 얼굴은 특정 인물로 보이지 않게, 다치는 장면은 잔혹하지 않게, 보호구는 올바르게 착용한 모습.',
  ].join('\n');
}

// ───────── 5.5-J 공통: 색·안전여백·글자 위치 점검 ─────────
const HEX = /^#[0-9a-f]{6}$/i;
const lum = (hex) => { const n = parseInt(String(hex).slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const inkOn = (hex) => (HEX.test(hex || '') && contrast(hex, '#111111') > contrast(hex, '#FFFFFF') ? '#111111' : '#FFFFFF');
// 디자인 + 사용자 색(강조색). 띠가 있는 디자인은 띠 색도 바꾸고 띠 위 글자색을 대비로 고른다
export function designOf(s) {
  const d = { ...(DESIGNS[s.design] || DESIGNS['네이비 기본']) };
  if (HEX.test(s.accent || '')) {
    d.accent = s.accent;
    if (d.band) { d.band = s.accent; d.head = inkOn(s.accent); } else if (contrast(s.accent, d.bg) >= 3) d.head = s.accent;
  }
  return d;
}
export const SAFE_MM = 10;
export const mmPx = (mm) => Math.round((mm / 25.4) * PRINT_DPI);
export function posterPx(s) { const z = SIZES[s.size] || SIZES.A3; const [w, h] = z.px; return z.print && s.orient === '가로' ? [h, w] : [w, h]; }
export const posterSafe = (s) => (SIZES[s.size]?.print ? mmPx(SAFE_MM) : 0);
// SVG 안 글자 위치(대략: 글자 폭 추정)를 읽어 여백 밖 글자를 찾는다
export function textBoxes(svg) {
  const out = []; const re = /<text x="([\d.-]+)" y="([\d.-]+)"[^>]*?font-size="([\d.]+)"([^>]*)>([^<]*)<\/text>/g; let mt;
  while ((mt = re.exec(svg))) {
    const x = Number(mt[1]); const y = Number(mt[2]); const size = Number(mt[3]); const attrs = mt[4]; const t = mt[5].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const w = textW(t, size, /font-weight="700"/.test(mt[0])); const mid = /text-anchor="middle"/.test(attrs); const end = /text-anchor="end"/.test(attrs);
    const x0 = mid ? x - w / 2 : end ? x - w : x;
    out.push({ t, x0, x1: x0 + w, y0: y - size * 0.88, y1: y + size * 0.12 });
  }
  return out;
}
export function outOfSafe(svg, W, H, safe) {
  return textBoxes(svg).filter((b) => b.t.trim() && (b.x0 < safe - 1 || b.x1 > W - safe + 1 || b.y0 < safe - 1 || b.y1 > H - safe + 1)).map((b) => `'${b.t.slice(0, 12)}'`);
}
const lineSvg = (x, y, text, size, color, { bold = false, anchor = 'start' } = {}) => `<text x="${x.toFixed(1)}" y="${(y + size).toFixed(1)}" font-family="${FONT}" font-size="${size.toFixed(1)}" font-weight="${bold ? 700 : 400}" fill="${color}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${String(text).includes(NEEDS_INPUT) ? ' fill-opacity="0.75"' : ''}>${esc(text)}</text>`;
const logoSvg = (s, o, x, y, w, h, align = 'xMaxYMid') => { const href = s.useLogo && s.logo && o.imgHref ? o.imgHref(s.logo.fileId) : null; return href ? `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${align} meet" xlink:href="${esc(href)}" href="${esc(href)}"/>` : ''; };

// 여러 쪽에 글을 흘려 넣는 도구(줄 단위로 넘김 — 잘리는 글 없음)
function flowPages({ W, H, m, top, bottom, bg = '#FFFFFF', onNew }) {
  const pages = []; let out = ''; let y = 0;
  const api = {
    get y() { return y; }, set y(v) { y = v; },
    newPage() { if (out) pages.push(out); out = svgOpen(W, H, bg); y = top; if (onNew) out += onNew(pages.length, api) || ''; },
    add(svg) { out += svg; },
    room(h) { return y + h <= bottom; },
    ensure(h) { if (!api.room(h)) api.newPage(); },
    para(text, size, color, { bold = false, lh = 1.5, indent = 0, bullet = '', gapAfter = 0.5 } = {}) {
      const bw = bullet ? textW(`${bullet} `, size, bold) : 0;
      wrapText(text, size, W - 2 * m - indent - bw, bold).forEach((ln, i) => { api.ensure(size * lh); out += lineSvg(m + indent + (bullet && i > 0 ? bw : 0), y, (bullet && i === 0 ? `${bullet} ` : '') + ln, size, color, { bold }); y += size * lh; });
      y += size * gapAfter;
    },
    finish() { if (out) pages.push(out); out = ''; return pages; },
  };
  return api;
}

// ───────── 사내 게시물(A4 세로 게시용, 1~2쪽 권장) ─────────
export function noticeSvgs(s, o = {}) {
  const [W, H] = SIZES.A4.px; const u = W / 1000; const safe = mmPx(SAFE_MM); const m = Math.max(80 * u, safe); const d = designOf(s); const issues = [];
  const band = d.band || '#1B2B4B'; const headInk = inkOn(band); const footH = 110 * u; const bottom = H - safe - footH;
  const title = o.title || s.title || NEEDS_INPUT;
  const f = flowPages({ W, H, m, top: m, bottom, onNew: (k, a) => {
    if (k === 0) return '';
    const t = lineSvg(m, m, `${title} (계속)`, 26 * u, d.sub, { bold: true }); a.y = m + 60 * u; return `<rect x="0" y="${m + 44 * u}" width="${W}" height="${3 * u}" fill="${d.accent}"/>${t}`;
  } });
  f.newPage();
  // 머리: 알림 띠 + 제목
  let ts = 64 * u; for (const k of [1, 0.88, 0.76]) { ts = 64 * u * k; if (wrapText(title, ts, W - 2 * m - 220 * u, true).length <= 2) break; }
  const tl = wrapText(title, ts, W - 2 * m - 220 * u, true).slice(0, 2); if (wrapText(title, ts, W - 2 * m - 220 * u, true).length > 2) issues.push({ kind: '제목 넘침', detail: '게시물 제목이 2줄을 넘습니다.' });
  const headH = safe + 60 * u + tl.length * ts * 1.2 + 40 * u;
  f.add(`<rect width="${W}" height="${headH}" fill="${band}"/>`);
  f.add(lineSvg(m, safe, [s.purpose || '알림', '사내 게시물'].join(' · '), 28 * u, headInk, { bold: true }));
  tl.forEach((ln, i) => f.add(lineSvg(m, safe + 56 * u + i * ts * 1.2, ln, ts, headInk, { bold: true })));
  f.add(logoSvg(s, o, W - m - 200 * u, safe, 200 * u, 100 * u));
  f.y = headH + 30 * u;
  const meta = [s.orgName, s.dateText, s.period && `게시 기간: ${s.period}`].filter(Boolean).join('  ·  ');
  if (meta) f.para(meta, 26 * u, d.sub, { gapAfter: 0.8 });
  if (s.summary) {
    const ss = 34 * u; const lines = wrapText(s.summary, ss, W - 2 * m - 60 * u, true); const bh = lines.length * ss * 1.45 + 50 * u;
    f.ensure(bh); f.add(`<rect x="${m}" y="${f.y}" width="${W - 2 * m}" height="${bh}" fill="${d.card}"/><rect x="${m}" y="${f.y}" width="${10 * u}" height="${bh}" fill="${d.accent}"/>`);
    lines.forEach((ln, i) => f.add(lineSvg(m + 36 * u, f.y + 25 * u + i * ss * 1.45, ln, ss, d.text, { bold: true }))); f.y += bh + 30 * u;
  }
  if (s.image) { const vh = H * 0.24; f.ensure(vh); f.add(imageOrPicto(o, { x: m, y: f.y, w: W - 2 * m, h: vh, image: s.image, picto: '', d })); f.y += vh + 30 * u; }
  const secs = s.sections.length ? s.sections : [{ heading: '', paragraphs: [NEEDS_INPUT] }];
  for (const x of secs) {
    if (x.heading) { f.ensure(110 * u); f.add(`<rect x="${m}" y="${f.y + 4 * u}" width="${8 * u}" height="${36 * u}" fill="${d.accent}"/>`); f.add(lineSvg(m + 24 * u, f.y, x.heading, 34 * u, d.text, { bold: true })); f.y += 58 * u; }
    for (const p of x.paragraphs) f.para(p, 28 * u, d.text, { lh: 1.55, indent: 6 * u });
    f.y += 12 * u;
  }
  const pages = f.finish();
  const foot = [s.contact && `문의: ${s.contact}`, s.sourceNote && `근거: ${s.sourceNote}`].filter(Boolean).join('  ·  ');
  const done = pages.map((p, i) => `${p}<rect x="${m}" y="${H - safe - footH + 20 * u}" width="${W - 2 * m}" height="${2 * u}" fill="#CBD5E1"/>${textBlock({ x: m, y: H - safe - footH + 34 * u, w: W - 2 * m - 140 * u, maxH: footH - 40 * u, text: foot, size: 20 * u, color: d.sub, lh: 1.3 }).svg}${lineSvg(W - m, H - safe - footH + 34 * u, `${i + 1} / ${pages.length}`, 20 * u, d.sub, { anchor: 'end' })}</svg>`);
  if (done.length > 2) issues.push({ kind: '2쪽 초과', detail: `사내 게시물이 ${done.length}쪽입니다. 게시판용은 1~2쪽으로 줄이세요.` });
  return { pages: done, w: W, h: H, issues };
}

// ───────── 전자책(A5·A4 세로, 표지·차례·장·출처) ─────────
export const EBOOK_SIZES = { A5: { label: 'A5 (148×210mm)', mm: [148, 210], px: [1748, 2480] }, A4: { label: 'A4 (210×297mm)', mm: [210, 297], px: [2480, 3508] } };
export const EBOOK_NOTE = '이 전자책은 사내 안전보건 교육·홍보용으로 등록 자료를 바탕으로 만든 자료입니다. 법령·기준은 공식 원문을 함께 확인하세요.';
export function ebookSvgs(s, o = {}) {
  const z = EBOOK_SIZES[s.size] || EBOOK_SIZES.A5; const [W, H] = z.px; const u = W / 1000; const safe = mmPx(SAFE_MM + 2); const m = Math.max(110 * u, safe); const d = designOf(s); const issues = [];
  const band = d.band || '#1B2B4B'; const ink = inkOn(band); const title = o.title || NEEDS_INPUT;
  // 표지
  let cover = svgOpen(W, H, band);
  cover += lineSvg(m, m, [s.purpose, '안전보건 전자책'].filter(Boolean).join(' · '), 34 * u, ink, { bold: true });
  let ts = 110 * u; for (const k of [1, 0.85, 0.72, 0.62]) { ts = 110 * u * k; if (wrapText(title, ts, W - 2 * m, true).length <= 3) break; }
  const tl = wrapText(title, ts, W - 2 * m, true); if (tl.length > 3) issues.push({ kind: '제목 넘침', detail: '표지 제목이 3줄을 넘습니다.' });
  tl.slice(0, 3).forEach((ln, i) => { cover += lineSvg(m, H * 0.18 + i * ts * 1.2, ln, ts, ink, { bold: true }); });
  let cy = H * 0.18 + Math.min(3, tl.length) * ts * 1.2 + 30 * u;
  if (s.subtitle) { const b = textBlock({ x: m, y: cy, w: W - 2 * m, maxH: 140 * u, text: s.subtitle, size: 44 * u, color: ink }); cover += b.svg; cy += b.h + 30 * u; }
  if (s.coverImage) cover += imageOrPicto(o, { x: m, y: Math.max(cy, H * 0.45), w: W - 2 * m, h: H * 0.3, image: s.coverImage, picto: '', d: { ...d, card: band, sub: ink } });
  cover += logoSvg(s, o, W - m - 260 * u, H - m - 110 * u, 260 * u, 110 * u);
  cover += textBlock({ x: m, y: H - m - 100 * u, w: W - 2 * m - 280 * u, maxH: 100 * u, text: [s.orgName, s.dateText].filter(Boolean).join(' · '), size: 30 * u, color: ink, bold: true }).svg;
  const chapters = s.chapters.length ? s.chapters : [{ title: NEEDS_INPUT, paragraphs: [NEEDS_INPUT] }];
  // 본문(장마다 새 쪽) — 먼저 흘려 넣어 쪽 번호를 안다
  const bodyTop = m; const bottom = H - m - 50 * u;
  const f = flowPages({ W, H, m, top: bodyTop, bottom });
  chapters.forEach((c, i) => {
    f.newPage();
    f.add(lineSvg(m, f.y, `제${i + 1}장`, 30 * u, d.accent, { bold: true })); f.y += 56 * u;
    const ct = c.title || NEEDS_INPUT; wrapText(ct, 56 * u, W - 2 * m, true).forEach((ln) => { f.add(lineSvg(m, f.y, ln, 56 * u, d.text, { bold: true })); f.y += 56 * u * 1.25; });
    f.add(`<rect x="${m}" y="${f.y + 10 * u}" width="${120 * u}" height="${6 * u}" fill="${d.accent}"/>`); f.y += 50 * u;
    if (c.image) { const vh = H * 0.26; f.ensure(vh); f.add(imageOrPicto(o, { x: m, y: f.y, w: W - 2 * m, h: vh, image: c.image, picto: '', d })); f.y += vh + 30 * u; }
    for (const p of (c.paragraphs.length ? c.paragraphs : [NEEDS_INPUT])) f.para(p, 32 * u, d.text, { lh: 1.65, gapAfter: 0.7 });
  });
  const raw = f.finish();
  // 각 장 시작 쪽 찾기(표지 1, 차례 2 다음부터)
  let p = 0; const chapterPage = []; raw.forEach((pg, idx) => { if (/>제\d+장</.test(pg)) { chapterPage[p] = idx + 3; p++; } });
  // 차례
  let toc = svgOpen(W, H, '#FFFFFF'); toc += lineSvg(m, m, '차례', 56 * u, d.text, { bold: true }); let ty = m + 120 * u;
  chapters.forEach((c, i) => { const t = `${i + 1}. ${c.title || NEEDS_INPUT}`; const lines = wrapText(t, 34 * u, W - 2 * m - 120 * u); lines.slice(0, 2).forEach((ln, k) => { toc += lineSvg(m, ty + k * 34 * u * 1.4, ln, 34 * u, d.text); }); toc += lineSvg(W - m, ty, String(chapterPage[i] || ''), 34 * u, d.sub, { anchor: 'end' }); ty += Math.min(2, lines.length) * 34 * u * 1.4 + 22 * u; });
  if (ty > H - m) issues.push({ kind: '본문 넘침', detail: '차례가 한 쪽을 넘습니다. 장 제목을 줄이세요.' });
  // 끝: 출처·안내
  let last = svgOpen(W, H, '#FFFFFF'); last += lineSvg(m, m, '출처 및 안내', 44 * u, d.text, { bold: true });
  last += textBlock({ x: m, y: m + 100 * u, w: W - 2 * m, text: [s.sourceNote ? `근거 자료: ${s.sourceNote}` : '근거 자료: (담당자 작성)', EBOOK_NOTE, [s.orgName, s.dateText].filter(Boolean).join(' · ')].filter(Boolean), size: 28 * u, color: d.text, lh: 1.6, bullet: '•' }).svg;
  const all = [cover, toc, ...raw, last];
  const done = all.map((pg, i) => (i === 0 ? `${pg}</svg>` : `${pg}${lineSvg(W / 2, H - m + 10 * u, String(i + 1), 24 * u, d.sub, { anchor: 'middle' })}</svg>`));
  if (done.length > 60) issues.push({ kind: '쪽 수 많음', detail: `전자책이 ${done.length}쪽입니다. 장을 나누거나 줄이세요.` });
  return { pages: done, w: W, h: H, issues };
}

// ───────── 교육영상 스토리보드(A4 가로, 쪽당 3장면) ─────────
export const SB_RATIOS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1] };
export const SB_PX = [3508, 2480];
export const sbTimes = (s) => { let t = 0; return s.scenes.map((x) => { const a = t; t += x.seconds; return { start: a, end: t }; }); };
export const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
export function storyboardSvgs(s, o = {}) {
  const [W, H] = SB_PX; const u = W / 1000; const safe = mmPx(SAFE_MM); const m = Math.max(40 * u, safe); const d = designOf(s); const issues = [];
  const scenes = s.scenes.length ? s.scenes : [{ visual: NEEDS_INPUT, narration: NEEDS_INPUT, caption: '', seconds: 5, image: null }];
  const times = sbTimes({ scenes }); const total = times.length ? times[times.length - 1].end : 0;
  const headH = 170; const thH = 64; const footH = 70; const per = 3; const rowH = (H - 2 * m - headH - thH - footH) / per;
  const cols = [['장면·시간', 0.09], ['화면(그림)', 0.33], ['화면 설명', 0.2], ['내레이션', 0.24], ['자막(화면 글자)', 0.14]]; const tw = W - 2 * m;
  const [rw, rh] = SB_RATIOS[s.ratio] || SB_RATIOS['16:9']; const fs = 34; const pages = [];
  for (let p = 0; p * per < scenes.length; p++) {
    let out = svgOpen(W, H, '#FFFFFF');
    out += `<rect x="${m}" y="${m}" width="${tw}" height="${headH - 20}" fill="${d.band || '#1B2B4B'}"/>`;
    const hink = inkOn(d.band || '#1B2B4B');
    out += textBlock({ x: m + 30, y: m + 16, w: tw - 460, maxH: 70, text: `교육영상 스토리보드 — ${o.title || NEEDS_INPUT}`, size: 52, color: hink, bold: true }).svg;
    out += lineSvg(m + 30, m + 92, `장면 ${scenes.length}개 · 총 ${mmss(total)} · 화면 비율 ${s.ratio || '16:9'}${s.orgName ? ` · ${s.orgName}` : ''}`, 32, hink);
    out += logoSvg(s, o, m + tw - 420, m + 12, 400, headH - 44);
    let x = m; const y0 = m + headH;
    for (const [lab, f] of cols) { out += `<rect x="${x}" y="${y0}" width="${tw * f}" height="${thH}" fill="#E8EEF8" stroke="#8796B0" stroke-width="3"/>${lineSvg(x + (tw * f) / 2, y0 + 14, lab, 32, '#1B2B4B', { bold: true, anchor: 'middle' })}`; x += tw * f; }
    scenes.slice(p * per, p * per + per).forEach((sc, k) => {
      const i = p * per + k; const y = y0 + thH + k * rowH; let cx = m;
      cols.forEach(([, f]) => { out += `<rect x="${cx}" y="${y}" width="${tw * f}" height="${rowH}" fill="#FFFFFF" stroke="#8796B0" stroke-width="3"/>`; cx += tw * f; });
      const c0 = m; const c1 = c0 + tw * cols[0][1]; const c2 = c1 + tw * cols[1][1]; const c3 = c2 + tw * cols[2][1]; const c4 = c3 + tw * cols[3][1];
      out += lineSvg(c0 + 20, y + 20, `#${i + 1}`, 48, d.accent, { bold: true });
      out += lineSvg(c0 + 20, y + 90, `${mmss(times[i].start)}~`, 30, '#1F2937'); out += lineSvg(c0 + 20, y + 132, mmss(times[i].end), 30, '#1F2937'); out += lineSvg(c0 + 20, y + 186, `${sc.seconds}초`, 30, '#5A6478');
      const fw0 = tw * cols[1][1] - 40; const fh0 = rowH - 40; const sc2 = Math.min(fw0 / rw, fh0 / rh); const fw = rw * sc2; const fh = rh * sc2; const fx = c1 + (tw * cols[1][1] - fw) / 2; const fy = y + (rowH - fh) / 2;
      const href = sc.image && o.imgHref ? o.imgHref(sc.image.fileId) : null;
      if (href) out += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="#0F172A"/><image x="${fx}" y="${fy}" width="${fw}" height="${fh}" preserveAspectRatio="xMidYMid ${sc.fit === 'slice' ? 'slice' : 'meet'}" xlink:href="${esc(href)}" href="${esc(href)}"/>${sc.image.ai ? lineSvg(fx + fw - 12, fy + fh - 34, AI_IMAGE_LABEL, 22, '#FFFFFF', { anchor: 'end' }) : ''}`;
      else out += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="#F3F6FB" stroke="#9AA6BC" stroke-width="3" stroke-dasharray="14 10"/>${textBlock({ x: fx + 24, y: fy + 24, w: fw - 48, maxH: fh - 40, text: `그림 자리 — ${sc.visual || NEEDS_INPUT}`, size: 28, color: '#5A6478' }).svg}`;
      [[c2, cols[2][1], sc.visual || NEEDS_INPUT, '화면 설명'], [c3, cols[3][1], sc.narration || '', '내레이션'], [c4, cols[4][1], sc.caption || '', '자막']].forEach(([cxx, f, t, lab]) => {
        const b = textBlock({ x: cxx + 20, y: y + 18, w: tw * f - 40, maxH: rowH - 30, text: t, size: fs, color: '#1F2937', lh: 1.4, bold: lab === '자막' });
        out += b.svg; if (b.overflow) issues.push({ kind: '본문 넘침', detail: `${i + 1}번 장면 ${lab}이(가) 칸을 넘습니다. 줄이세요.` });
      });
    });
    out += textBlock({ x: m, y: H - m - footH + 18, w: tw - 300, maxH: footH - 10, text: s.sourceNote ? `근거: ${s.sourceNote}` : '', size: 26, color: '#5A6478' }).svg;
    pages.push(out);
  }
  const done = pages.map((pg, i) => `${pg}${lineSvg(W - m, H - m - footH + 18, `${i + 1} / ${pages.length}`, 26, '#5A6478', { anchor: 'end' })}</svg>`);
  if (total > 900) issues.push({ kind: '영상 길이', detail: `총 ${mmss(total)}입니다. 교육영상은 짧게(15분 이내) 나누는 것을 권장합니다.` });
  return { pages: done, w: W, h: H, issues };
}
export function storyboardText(s, title = '') {
  const t = sbTimes(s); const L = [`교육영상 스토리보드 — ${title}`, `장면 ${s.scenes.length}개 · 총 ${mmss(t.length ? t[t.length - 1].end : 0)} · 화면 비율 ${s.ratio}`, ''];
  s.scenes.forEach((x, i) => { L.push(`■ 장면 ${i + 1} (${mmss(t[i].start)}~${mmss(t[i].end)}, ${x.seconds}초)`, `화면: ${x.visual || NEEDS_INPUT}`, `내레이션: ${x.narration || ''}`, `자막: ${x.caption || ''}`, ''); });
  if (s.sourceNote) L.push(`근거: ${s.sourceNote}`);
  return L.join('\n');
}
// 자막 초안: 장면 시간 안에서 자막(없으면 내레이션)을 나눠 배치
export function storyboardSrt(s) {
  const t = sbTimes(s); const cues = [];
  s.scenes.forEach((x, i) => {
    const text = x.caption || x.narration; if (!String(text || '').trim()) return;
    const parts = chunkText(text, SRT_DEFAULTS); const a = t[i].start * 1000; const span = (t[i].end - t[i].start) * 1000 / parts.length;
    parts.forEach((p, k) => { const st = Math.round(a + span * k); const en = Math.round(a + span * (k + 1) - (k === parts.length - 1 ? 100 : 50)); cues.push({ no: String(cues.length + 1), start: st, end: Math.max(st + 300, en), text: p }); });
  });
  return buildSrt(cues, { newline: '\r\n' });
}
