// 3-4 교육 PPT 자동 제작: 공통 정의(서버·화면 공용)
// 원칙: 근거 자료에 있는 내용만 채우고, 없으면 "(담당자 작성 필요)"로 남긴다. PPT 제작은 법정교육 실시·이수가 아니다.

export const PPT_STEPS = ['교육 대상·목적', '주제·근거 자료', '구성 요소', '슬라이드 생성', '편집', '출력·자료실 등록'];

export const PPT_TARGETS = [
  '근로자 정기교육', '관리감독자 정기교육', '채용 시 교육', '작업내용 변경 시 교육', '특별교육(유해·위험작업)', 'TBM(작업 전 안전점검회의)',
  '협력업체 근로자 교육', '외국인 근로자 교육', '장비 운전원 교육', '사무직 근로자 교육', '경영진·관리자 보고형 교육', '안전보건 담당자 직무교육',
];

// 구성 요소 29종(3-4 기본 22종 + 5.5-I 표준 구성 7종 추가). def: 기본 선택 여부(관리자가 바꿀 수 있음)
// std: 5.5-I 표준 교육자료 구성 17종의 순번(표지 → 근거 및 출처). 배열 순서가 슬라이드 순서다.
export const PPT_BLOCKS = [
  { key: 'cover', label: '표지', def: true, std: 1 },
  { key: 'purpose', label: '교육 목표', def: true, std: 2 },
  { key: 'agenda', label: '교육 목차', def: true, std: 3 },
  { key: 'overview', label: '교육 개요(대상·시간)', def: true },
  { key: 'need', label: '교육 필요성', def: false, std: 4 },
  { key: 'law', label: '관련 법령·기준', def: true },
  { key: 'lawChange', label: '법령 개정 사항', def: false },
  { key: 'incident', label: '사례(실제·가상)', def: true, std: 5 },
  { key: 'hazard', label: '주요 위험요인', def: true, std: 6 },
  { key: 'accProcess', label: '사고 발생 과정', def: false, std: 7 },
  { key: 'cause', label: '사고 원인', def: true },
  { key: 'prevent', label: '예방대책', def: false, std: 8 },
  { key: 'procedure', label: '올바른 작업절차', def: false, std: 9 },
  { key: 'compare', label: '잘못된 행동과 올바른 행동 비교', def: false, std: 10 },
  { key: 'ppe', label: '보호구', def: false },
  { key: 'checkpoint', label: '점검 포인트', def: true },
  { key: 'emergency', label: '비상조치', def: false },
  { key: 'company', label: '사내 기준', def: false },
  { key: 'ra', label: '위험성평가 반영 사항', def: false },
  { key: 'checklist', label: '체크리스트', def: false },
  { key: 'discuss', label: '근로자 참여형 질문', def: false, std: 11 },
  { key: 'practice', label: '현장 실습', def: false, std: 12 },
  { key: 'rules', label: '핵심 안전수칙', def: true, std: 13 },
  { key: 'quiz', label: '평가문제(확인 퀴즈)', def: false, std: 14 },
  { key: 'answers', label: '정답 및 해설', def: false, std: 15 },
  { key: 'summary', label: '교육내용 요약', def: true, std: 16 },
  { key: 'qna', label: '질의응답', def: false },
  { key: 'refs', label: '근거 및 출처', def: true, std: 17 },
  { key: 'closing', label: '마무리', def: true },
];
export const PPT_STANDARD = PPT_BLOCKS.filter((b) => b.std).sort((a, b) => a.std - b.std).map((b) => b.key);
export const BLOCK_LABEL = Object.fromEntries(PPT_BLOCKS.map((b) => [b.key, b.label]));

export const PPT_DESIGNS = {
  '화이트 기본': { bg: 'FFFFFF', title: '1B2B4B', titleBg: '', accent: '1F5FD1', text: '222222', sub: '5A6478', band: 'E8EEF8' },
  '네이비 강조': { bg: 'FFFFFF', title: 'FFFFFF', titleBg: '1B2B4B', accent: '1F5FD1', text: '222222', sub: '5A6478', band: 'E8EEF8' },
  '블루 라인': { bg: 'F7F9FD', title: '1F5FD1', titleBg: '', accent: '1B2B4B', text: '1F2937', sub: '5A6478', band: 'DCE7FA' },
};
export const PPT_RATIOS = { '16:9': { w: 13.333, h: 7.5, layout: 'LAYOUT_WIDE' }, '4:3': { w: 10, h: 7.5, layout: 'LAYOUT_4x3' } };
export const PPT_LAYOUTS = { title: '제목', bullets: '글머리', table: '표', image: '그림', imageText: '그림+글', twoCol: '2단 글', flow: '작업 흐름도', compare: '비교(잘못된·올바른 행동)' };
// 5.5-I 글꼴: PPTX는 사용자가 고른 글꼴을 그대로 쓴다(PC에 없는 글꼴은 PowerPoint가 다른 글꼴로 바꿔 보여 줌).
// PDF·화면 미리보기·넘침 검사는 내장한 Noto Sans KR 글자 폭으로 계산한다.
export const PPT_FONTS = ['Noto Sans KR', '맑은 고딕', '나눔고딕', '나눔스퀘어', 'Pretendard', '본고딕'];
export const PPT_FONT = 'Noto Sans KR';
export const cleanFont = (f) => { const t = String(f ?? '').replace(/[^0-9A-Za-z가-힣 \-_]/g, '').trim().slice(0, 40); return t || PPT_FONT; };
// 아이콘(도형 + 기본 글자): 위험(삼각형 !), 질문(원 ?), 정답(원 A), 절차·실습(원 ▶), 수칙·대책(원 ※)
export const ICONS = {
  hazard: { shape: 'tri', glyph: '!', color: 'D9480F', label: '위험' }, accProcess: { shape: 'tri', glyph: '!', color: 'D9480F', label: '위험' }, cause: { shape: 'tri', glyph: '!', color: 'D9480F', label: '위험' },
  discuss: { shape: 'circle', glyph: '?', color: '1F5FD1', label: '질문' }, quiz: { shape: 'circle', glyph: '?', color: '1F5FD1', label: '질문' }, answers: { shape: 'circle', glyph: 'A', color: '15803D', label: '정답' },
  procedure: { shape: 'circle', glyph: '▶', color: '1F5FD1', label: '절차' }, practice: { shape: 'circle', glyph: '▶', color: '1F5FD1', label: '실습' },
  rules: { shape: 'circle', glyph: '※', color: '15803D', label: '수칙' }, prevent: { shape: 'circle', glyph: '※', color: '15803D', label: '대책' }, ppe: { shape: 'circle', glyph: '※', color: '15803D', label: '보호구' },
};
export const DANGER_BLOCKS = new Set(['hazard', 'accProcess', 'cause']);
export const COMPARE_HEADS = ['× 잘못된 행동', '○ 올바른 행동'];
export const DEFAULT_SIZES = { title: 28, body: 18, cover: 36 };
export const MIN_PER_SLIDE = 1.5; // 예상 소요시간(분/장) — 담당자가 교육시간과 비교하는 참고값
export const NEEDS_INPUT = '(담당자 작성 필요)';

export const PPT_LEGAL_NOTE = '이 PPT를 만들거나 내려받는 것은 법정 안전보건교육 실시·이수로 처리되지 않습니다. 교육 실시 기록(일시·대상자·교육시간·서명)은 별도로 관리하세요.';
export const AI_IMAGE_LABEL = 'AI 생성 이미지(실제 사진 아님)';

// 레이아웃별 상자 위치(인치). 화면 미리보기·PPTX·PDF·넘침 검사가 같은 값을 쓴다.
// opts.icon: 제목 왼쪽 아이콘 자리, opts.key: 아래쪽 핵심 메시지 띠(본문 높이를 줄임)
export function slideBoxes(ratio, layout, opts = {}) {
  const { w, h } = PPT_RATIOS[ratio] || PPT_RATIOS['16:9'];
  const m = 0.5; const titleH = 0.9; const top = m + titleH + 0.2; let bodyH = h - top - 0.6;
  if (layout === 'title') return { title: { x: m, y: h * 0.32, w: w - 2 * m, h: 1.3 }, body: { x: m, y: h * 0.32 + 1.5, w: w - 2 * m, h: 1.6 } };
  const ic = opts.icon ? 0.7 : 0;
  const title = { x: m + ic, y: m, w: w - 2 * m - ic, h: titleH };
  const extra = {};
  if (opts.icon) extra.icon = { x: m, y: m + (titleH - 0.55) / 2, w: 0.55, h: 0.55 };
  if (opts.key) { bodyH -= 0.75; extra.key = { x: m, y: top + bodyH + 0.15, w: w - 2 * m, h: 0.6 }; }
  if (layout === 'image') return { title, image: { x: m, y: top, w: w - 2 * m, h: bodyH - 0.45 }, caption: { x: m, y: top + bodyH - 0.4, w: w - 2 * m, h: 0.4 }, ...extra };
  if (layout === 'imageText') { const half = (w - 2 * m - 0.3) / 2; return { title, body: { x: m, y: top, w: half, h: bodyH }, image: { x: m + half + 0.3, y: top, w: half, h: bodyH - 0.45 }, caption: { x: m + half + 0.3, y: top + bodyH - 0.4, w: half, h: 0.4 }, ...extra }; }
  if (layout === 'twoCol') { const half = (w - 2 * m - 0.3) / 2; return { title, body: { x: m, y: top, w: half, h: bodyH }, body2: { x: m + half + 0.3, y: top, w: half, h: bodyH }, ...extra }; }
  if (layout === 'compare') { const half = (w - 2 * m - 0.3) / 2; return { title, head1: { x: m, y: top, w: half, h: 0.5 }, body: { x: m, y: top + 0.6, w: half, h: bodyH - 0.6 }, head2: { x: m + half + 0.3, y: top, w: half, h: 0.5 }, body2: { x: m + half + 0.3, y: top + 0.6, w: half, h: bodyH - 0.6 }, ...extra }; }
  return { title, body: { x: m, y: top, w: w - 2 * m, h: bodyH }, ...extra };
}
export const boxesFor = (ratio, s) => slideBoxes(ratio, s?.layout, { icon: s?.layout !== 'title' && !!ICONS[s?.block], key: s?.layout !== 'title' && !!String(s?.key || '').trim() });

// 작업 흐름도 단계 상자: 4단계 이하 한 줄, 5~8단계 두 줄(줄마다 왼쪽→오른쪽). 상자 사이 화살표 자리 0.45인치
export const FLOW_MAX = 8;
export function flowBoxes(body, n) {
  const k = Math.max(1, Math.min(FLOW_MAX, n)); const rows = k <= 4 ? 1 : 2; const cols = Math.ceil(k / rows); const gap = 0.45; const vgap = 0.35;
  const bw = (body.w - gap * (cols - 1)) / cols; const bh = rows === 1 ? Math.min(2.6, body.h) : Math.min(2.2, (body.h - vgap) / 2);
  const y0 = body.y + (body.h - (rows * bh + (rows - 1) * vgap)) / 2;
  return Array.from({ length: k }, (_, i) => { const r = Math.floor(i / cols); const c = i % cols; return { x: body.x + c * (bw + gap), y: y0 + r * (bh + vgap), w: bw, h: bh, row: r, col: c, last: c === cols - 1 || i === k - 1 }; });
}

// 텍스트 정리
export const clip = (s, n = 400) => String(s ?? '').replace(/\r/g, '').trim().slice(0, n);
export function linesOf(text, max = 8) {
  return String(text || '').split(/\n|(?<=[.。])\s+|·\s|•\s|\s-\s/).map((x) => x.replace(/^(?:\s*(?:[\-•·○●▪◦*]+|\d{1,3}[.)](?!\d)))+\s*/, '').trim()) /* 5-T: 번호(1. 2))만 지우고 '2인 1조'·'1.5m' 같은 숫자는 유지 */.filter((x) => x.length > 1).slice(0, max);
}

export function sanitizeSlide(s, i = 0) {
  const layout = PPT_LAYOUTS[s?.layout] ? s.layout : 'bullets';
  const out = {
    id: String(s?.id || `s${Date.now().toString(36)}${i}`).slice(0, 40),
    block: BLOCK_LABEL[s?.block] ? s.block : 'custom',
    layout,
    title: clip(s?.title, 120),
    bullets: (Array.isArray(s?.bullets) ? s.bullets : []).map((b) => clip(b, 300)).filter(Boolean).slice(0, 14),
    bullets2: (Array.isArray(s?.bullets2) ? s.bullets2 : []).map((b) => clip(b, 300)).filter(Boolean).slice(0, 14),
    notes: clip(s?.notes, 3000),
    key: clip(s?.key, 80), // 5.5-I 핵심 메시지(슬라이드당 하나)
    fontSize: Math.max(10, Math.min(40, Number(s?.fontSize) || DEFAULT_SIZES.body)),
    ai: !!s?.ai, needsInput: !!s?.needsInput,
    sources: (Array.isArray(s?.sources) ? s.sources : []).map(Number).filter(Boolean).slice(0, 20),
  };
  if (s?.table && Array.isArray(s.table.cols)) {
    out.table = { cols: s.table.cols.map((c) => clip(c, 60)).slice(0, 6), rows: (s.table.rows || []).slice(0, 12).map((r) => (Array.isArray(r) ? r : []).slice(0, 6).map((c) => clip(c, 200))) };
  }
  if (s?.image && Number(s.image.fileId)) {
    const ai = !!s.image.ai;
    out.image = { fileId: Number(s.image.fileId), caption: clip(s.image.caption, 160), source: clip(s.image.source, 200), license: clip(s.image.license, 120), ai };
  }
  return out;
}

export const estimateMinutes = (slides) => Math.round((slides || []).filter((s) => s.block !== 'cover').length * MIN_PER_SLIDE);

// 교육 주제 추천 기준 9종
export const TOPIC_CRITERIA = ['법령 개정·시행 예정', '최근 재해사례', '반복 재해 유형', '계절·시기 위험', '위험성평가·위험요인', '인정심사 미흡사항', '교육 연간계획', '업종 특성', '기존 교육자료 갱신 필요'];
