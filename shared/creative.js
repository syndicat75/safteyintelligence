// 3-5 웹툰·포스터·카드뉴스·TBM·홈페이지 제작물 — 화면 미리보기와 서버 출력(PNG·JPG·PDF)이 같은 SVG를 쓰도록 공용으로 둔다.
// 원칙: 근거 자료 문장만 사용(없으면 작성 필요), 개인정보·실명 금지, AI 그림은 실제 사진처럼 표시하지 않음, 서명 자동 생성 없음, 자동 게시 없음.

export const NEEDS_INPUT = '(담당자 작성 필요)';
export const CREATIVE_KINDS = ['포스터', '카드뉴스', '웹툰', 'TBM 자료', '홈페이지 게시글'];
export const CREATIVE_STATUS = ['초안(검토 전)', '검토 중', '검토 완료', '자료실 등록', '폐기'];
// 기존 콘텐츠 제작 과제(content.contentType)와 연결
export const KIND_OF_CONTENT_TYPE = { '안전보건 포스터': '포스터', 카드뉴스: '카드뉴스', '안전보건 웹툰': '웹툰', 'TBM 자료': 'TBM 자료', '홈페이지 게시용 콘텐츠': '홈페이지 게시글' };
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
export function sanitizeSpec(kind, s = {}) {
  const base = { orgName: clip(s.orgName, 60), dateText: clip(s.dateText, 40), sourceNote: clip(s.sourceNote, 300), aiFields: arr(s.aiFields, 40, 40) };
  if (kind === '포스터') return { ...base, posterType: POSTER_TYPES[s.posterType] ? s.posterType : '안전수칙 안내', design: DESIGNS[s.design] ? s.design : '네이비 기본', size: SIZES[s.size] ? s.size : 'A3', headline: clip(s.headline, 60), sub: clip(s.sub, 120), bullets: arr(s.bullets, 6, 80), picto: PICTOS[s.picto] ? s.picto : '', image: img(s.image), qr: { url: safeUrl(s.qr?.url), label: clip(s.qr?.label, 40) } };
  if (kind === '카드뉴스') return { ...base, design: DESIGNS[s.design] ? s.design : '네이비 기본', cardSize: CARD_SIZES[s.cardSize] ? s.cardSize : '정사각 1080', cards: (Array.isArray(s.cards) ? s.cards : []).slice(0, 12).map((c) => ({ title: clip(c?.title, 50), body: arr(c?.body, 6, 90), picto: PICTOS[c?.picto] ? c.picto : '', image: img(c?.image) })) };
  if (kind === '웹툰') return { ...base, step: Math.min(10, Math.max(1, Number(s.step) || 1)), message: clip(s.message, 120), characters: (Array.isArray(s.characters) ? s.characters : []).slice(0, 4).map((c) => ({ name: clip(c?.name, 12), role: clip(c?.role, 40) })).filter((c) => c.name), cuts: (Array.isArray(s.cuts) ? s.cuts : []).slice(0, 12).map((c) => ({ scene: clip(c?.scene, 200), narration: clip(c?.narration, 100), lines: (Array.isArray(c?.lines) ? c.lines : []).slice(0, 3).map((l) => ({ who: clip(l?.who, 12), text: clip(l?.text, 80) })).filter((l) => l.text), image: img(c?.image) })), disclaimer: WEBTOON_DISCLAIMER };
  if (kind === 'TBM 자료') return { ...base, work: clip(s.work, 200), place: clip(s.place, 80), hazards: arr(s.hazards, 8, 120), rules: arr(s.rules, 10, 120), checks: arr(s.checks, 10, 100), emergency: arr(s.emergency, 4, 120), attendeeRows: Math.min(30, Math.max(5, Number(s.attendeeRows) || 10)) };
  if (kind === '홈페이지 게시글') return { ...base, title: clip(s.title, 120), summary: clip(s.summary, 400), sections: (Array.isArray(s.sections) ? s.sections : []).slice(0, 8).map((x) => ({ heading: clip(x?.heading, 80), paragraphs: arr(x?.paragraphs, 6, 600) })).filter((x) => x.heading || x.paragraphs.length), links: (Array.isArray(s.links) ? s.links : []).slice(0, 10).map((l) => ({ label: clip(l?.label, 120), url: safeUrl(l?.url) })).filter((l) => l.label), image: img(s.image) };
  return base;
}

// ───────── 점검(개인정보·작성 필요·출처) ─────────
const PII_RE = [/\b\d{6}\s*[-–]\s*[1-4]\d{6}\b/, /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/, /[\w.+-]+@[\w-]+\.[\w.]+/];
const GENERIC_NAME = /작업자|근로자|관리자|감독자|반장|팀장|조장|기사|운전원|신입|선배|후배|동료|안전|담당|직원|소장|과장|대리|주임|사원/;
export function textsOf(kind, s) {
  const t = [s.orgName, s.sourceNote];
  if (kind === '포스터') t.push(s.headline, s.sub, ...s.bullets, s.qr?.label);
  if (kind === '카드뉴스') for (const c of s.cards) t.push(c.title, ...c.body);
  if (kind === '웹툰') { t.push(s.message); for (const c of s.cuts) t.push(c.scene, c.narration, ...c.lines.map((l) => `${l.who} ${l.text}`)); }
  if (kind === 'TBM 자료') t.push(s.work, s.place, ...s.hazards, ...s.rules, ...s.checks, ...s.emergency);
  if (kind === '홈페이지 게시글') { t.push(s.title, s.summary); for (const x of s.sections) t.push(x.heading, ...x.paragraphs); }
  return t.filter(Boolean);
}
export function imagesOf(kind, s) {
  if (kind === '카드뉴스') return s.cards.map((c) => c.image).filter(Boolean);
  if (kind === '웹툰') return s.cuts.map((c) => c.image).filter(Boolean);
  return s.image ? [s.image] : [];
}
export function checkSpec(kind, s) {
  const issues = [];
  const all = textsOf(kind, s).join('\n');
  if (PII_RE.some((re) => re.test(all))) issues.push({ kind: '개인정보 의심', detail: '전화번호·이메일·주민등록번호 형태가 있습니다. 지워 주세요.' });
  if (kind === '웹툰') for (const c of s.characters) if (/^[가-힣]{2,4}$/.test(c.name) && !GENERIC_NAME.test(c.name)) issues.push({ kind: '개인정보 의심', detail: `등장인물 '${c.name}'이 실명처럼 보입니다. '작업자 A'처럼 가상 이름을 쓰세요.` });
  if (all.includes(NEEDS_INPUT)) issues.push({ kind: '작성 필요', detail: '근거 자료가 없어 담당자 작성이 필요한 부분이 남아 있습니다.' });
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
  const d = DESIGNS[s.design]; const [W, H] = o.px || SIZES[s.size].px; const u = Math.min(W, H) / 1000; const land = W > H * 1.1;
  const issues = []; const m = 60 * u; let out = svgOpen(W, H, d.bg);
  const lead = POSTER_TYPES[s.posterType]?.lead || '';
  const hlText = s.headline || NEEDS_INPUT; let hs = (land ? 84 : 92) * u;
  for (const k of [1, 0.88, 0.78, 0.7]) { hs = (land ? 84 : 92) * u * k; if (wrapText(hlText, hs, W - 2 * m, true).length <= 2) break; }
  const need = m * 0.7 + 52 * u + wrapText(hlText, hs, W - 2 * m, true).length * hs * 1.18 + 36 * u;
  const bandH = Math.min(H * (land ? 0.4 : 0.32), Math.max(land ? H * 0.26 : H * 0.2, need));
  if (d.band) out += `<rect width="${W}" height="${bandH}" fill="${d.band}"/>`; else out += `<rect y="${bandH - 8 * u}" width="${W}" height="${8 * u}" fill="${d.accent}"/>`;
  out += textBlock({ x: m, y: m * 0.7, w: W - 2 * m, text: lead, size: 34 * u, color: d.band ? d.head : d.accent, bold: true }).svg;
  const hl = textBlock({ x: m, y: m * 0.7 + 52 * u, w: W - 2 * m, maxH: bandH - m * 0.7 - 60 * u, text: hlText, size: hs, color: d.head, bold: true, lh: 1.18 });
  out += hl.svg; if (hl.overflow) issues.push({ kind: '제목 넘침', detail: '제목이 머리 띠를 넘습니다. 줄이거나 글자를 줄이세요.' });
  const footH = 150 * u; const top = bandH + m * 0.6; const bottom = H - footH;
  let tx = m; let tw = W - 2 * m; let ty = top;
  const hasVis = !!(s.image || s.picto);
  if (land) { if (hasVis) { const vw = W * 0.36; out += imageOrPicto(o, { x: W - m - vw, y: top, w: vw, h: bottom - top - m * 0.3, image: s.image, picto: s.picto, d }); tw = W - 3 * m - vw; } }
  else if (hasVis) { const vh = (bottom - top) * 0.38; out += imageOrPicto(o, { x: m, y: top, w: W - 2 * m, h: vh, image: s.image, picto: s.picto, d }); ty = top + vh + m * 0.5; }
  if (s.sub) { const b = textBlock({ x: tx, y: ty, w: tw, text: s.sub, size: 46 * u, color: d.accent, bold: true }); out += b.svg; ty += b.h + 18 * u; }
  const bl = textBlock({ x: tx, y: ty, w: tw, maxH: bottom - ty - 20 * u, text: s.bullets.length ? s.bullets : [NEEDS_INPUT], size: (land ? 42 : 50) * u, color: d.text, bullet: '•', lh: 1.32 });
  out += bl.svg; if (bl.overflow) issues.push({ kind: '본문 넘침', detail: '수칙 문장이 포스터 안에 다 들어가지 않습니다. 줄이거나 항목을 줄이세요.' });
  // 바닥: 기관명·날짜·출처·QR
  out += `<rect y="${bottom}" width="${W}" height="${footH}" fill="${d.band || d.card}"/>`;
  const fc = d.band ? d.head : d.text; const qs = footH * 0.78; const hasQr = !!(o.qrSvg && s.qr?.url);
  const fw = W - 2 * m - (hasQr ? qs + m : 0);
  out += textBlock({ x: m, y: bottom + 18 * u, w: fw, text: [s.orgName, s.dateText].filter(Boolean).join('  ·  ') || ' ', size: 30 * u, color: fc, bold: true }).svg;
  out += textBlock({ x: m, y: bottom + 62 * u, w: fw, maxH: footH - 70 * u, text: s.sourceNote ? `출처: ${s.sourceNote}` : '', size: 20 * u, color: fc, lh: 1.25 }).svg;
  if (hasQr) out += qrBlock({ qrSvg: o.qrSvg }, W - m - qs, bottom + (footH - qs) / 2, qs, '', d);
  return { svg: `${out}</svg>`, w: W, h: H, issues };
}

export function cardSvgs(s, o = {}) {
  const d = DESIGNS[s.design]; const [W, H] = CARD_SIZES[s.cardSize]; const u = W / 1000; const m = 64 * u; const n = s.cards.length;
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
    return `${out}</svg>`;
  });
  return { pages, w: W, h: H, issues };
}

export function webtoonSvg(s, o = {}) {
  const d = DESIGNS['미니멀 화이트']; const W = 1080; const m = 40; const panelH = 760; const gap = 36; const headH = 170; const footH = 230;
  const n = Math.max(1, s.cuts.length); const H = headH + n * (panelH + gap) + footH; const issues = [];
  let out = svgOpen(W, H, '#FFFFFF');
  out += `<rect width="${W}" height="${headH - 30}" fill="#1B2B4B"/>`;
  out += textBlock({ x: m, y: 22, w: W - 2 * m, maxH: 66, text: o.title || '안전 웹툰', size: 46, color: '#FFFFFF', bold: true }).svg;
  out += textBlock({ x: m, y: 88, w: W - 2 * m, maxH: 40, text: s.message || NEEDS_INPUT, size: 26, color: '#CFE0FF' }).svg;
  (s.cuts.length ? s.cuts : [{ scene: NEEDS_INPUT, narration: '', lines: [] }]).forEach((c, i) => {
    const y = headH + i * (panelH + gap);
    out += `<rect x="${m}" y="${y}" width="${W - 2 * m}" height="${panelH}" fill="#F7F9FD" stroke="#1B2B4B" stroke-width="6" rx="6"/>`;
    const href = c.image && o.imgHref ? o.imgHref(c.image.fileId) : null;
    if (href) out += `<image x="${m + 3}" y="${y + 3}" width="${W - 2 * m - 6}" height="${panelH - 6}" preserveAspectRatio="xMidYMid slice" xlink:href="${esc(href)}" href="${esc(href)}"/>`;
    else {
      out += `<rect x="${m + 40}" y="${y + 120}" width="${W - 2 * m - 80}" height="${panelH - 380}" fill="none" stroke="#9AA6BC" stroke-width="3" stroke-dasharray="14 10"/>`;
      out += textBlock({ x: m + 70, y: y + 150, w: W - 2 * m - 140, maxH: panelH - 440, text: `그림 자리 — ${c.scene || NEEDS_INPUT}`, size: 28, color: '#5A6478' }).svg;
    }
    out += `<text x="${m + 18}" y="${y + 46}" font-family="${FONT}" font-size="26" font-weight="700" fill="#1F5FD1">#${i + 1}</text>`;
    if (c.narration) { const nb = textBlock({ x: m + 90, y: y + 18, w: W - 2 * m - 120, maxH: 80, text: c.narration, size: 28, color: '#1B2B4B', bold: true }); out += `<rect x="${m + 76}" y="${y + 14}" width="${W - 2 * m - 96}" height="${nb.h + 16}" fill="#FFFFFF" stroke="#1B2B4B" stroke-width="3"/>${nb.svg}`; if (nb.overflow) issues.push({ kind: '본문 넘침', detail: `${i + 1}컷 내레이션이 넘칩니다.` }); }
    let by = y + panelH - 30;
    [...c.lines].reverse().forEach((l) => {
      const bw = W - 2 * m - 120; const tb = textBlock({ x: m + 90, y: 0, w: bw - 40, maxH: 110, text: `${l.who ? `${l.who}: ` : ''}${l.text}`, size: 30, color: '#111' });
      const bh = Math.min(tb.h, 110) + 24; by -= bh + 14;
      out += `<rect x="${m + 70}" y="${by}" width="${bw}" height="${bh}" rx="28" fill="#FFFFFF" stroke="#111" stroke-width="3"/>`;
      out += textBlock({ x: m + 90, y: by + 12, w: bw - 40, maxH: 110, text: `${l.who ? `${l.who}: ` : ''}${l.text}`, size: 30, color: '#111' }).svg;
      if (tb.overflow) issues.push({ kind: '본문 넘침', detail: `${i + 1}컷 대사가 말풍선을 넘습니다.` });
    });
    if (c.image?.ai) out += `<text x="${W - m - 14}" y="${y + panelH - 10}" font-family="${FONT}" font-size="20" fill="#5A6478" text-anchor="end">${esc(AI_IMAGE_LABEL)}</text>`;
  });
  const fy = H - footH + 10;
  out += `<rect x="0" y="${fy}" width="${W}" height="${footH - 10}" fill="${d.card}"/>`;
  out += textBlock({ x: m, y: fy + 24, w: W - 2 * m, text: `※ ${WEBTOON_DISCLAIMER}`, size: 24, color: '#1F2937', lh: 1.4 }).svg;
  out += textBlock({ x: m, y: fy + 140, w: W - 2 * m, maxH: 70, text: [s.sourceNote && `출처: ${s.sourceNote}`, s.orgName].filter(Boolean).join(' · '), size: 20, color: '#5A6478' }).svg;
  return { svg: `${out}</svg>`, w: W, h: H, issues };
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
  const what = kind === '웹툰' ? s.cuts.map((c, i) => `${i + 1}컷: ${c.scene}`).join(' / ') : kind === '카드뉴스' ? s.cards.map((c) => c.title).join(' / ') : kind === '포스터' ? `${s.headline} — ${s.bullets.slice(0, 3).join(', ')}` : s.title || title;
  return [
    `산업 현장 안전교육용 ${kind} 삽화. 주제: ${title || s.headline || s.title || ''}`,
    `장면: ${String(what || '').slice(0, 600)}`,
    '스타일: 단순한 플랫 일러스트, 밝은 색, 네이비·블루 계열. 실제 사진처럼 보이지 않게 그림체로.',
    '조건: 실존 인물·실제 회사 로고·상표·글자 넣지 않기, 얼굴은 특정 인물로 보이지 않게, 다치는 장면은 잔혹하지 않게, 보호구는 올바르게 착용한 모습.',
  ].join('\n');
}
