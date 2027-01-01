// 5.5-I 교육자료 보조 규칙(서버·화면 공용, AI 호출 없음)
// - 교육 대상별 난이도(기초·일반·심화)와 글자 양 기준(사내 권장값 — 공식 기준 아님)
// - 강사용 발표 대본·영상 내레이션 원고 초안: 슬라이드에 있는 문장만 말투로 바꾼다(새 사실·수치·조문을 만들지 않음)
// - 목차와 본문 대조, 빈 슬라이드, 글자 양 검사, 평가문제 정답·해설
import { BLOCK_LABEL, NEEDS_INPUT } from './ppt.js';

export const EDU_LEVELS = {
  기초: { label: '기초(쉬운 말·적은 글자)', maxBullets: 5, maxChars: 40, total: 160, body: 20 },
  일반: { label: '일반', maxBullets: 8, maxChars: 60, total: 260, body: 18 },
  심화: { label: '심화(관리감독자·담당자)', maxBullets: 8, maxChars: 80, total: 320, body: 16 },
};
const BASIC = ['채용 시 교육', '외국인 근로자 교육', 'TBM(작업 전 안전점검회의)', '협력업체 근로자 교육'];
const ADV = ['관리감독자 정기교육', '경영진·관리자 보고형 교육', '안전보건 담당자 직무교육'];
export const levelOf = (target) => (BASIC.includes(target) ? '기초' : ADV.includes(target) ? '심화' : '일반');
export const levelSpec = (level) => EDU_LEVELS[level] || EDU_LEVELS['일반'];

const NO_BODY = new Set(['cover', 'agenda', 'closing']); // 목차에 넣지 않는 슬라이드(기존 목차 생성 규칙과 같음)
const strip = (t) => String(t || '').replace(/^\s*(?:\d{1,2}[.)]\s*|Q\d+\.\s*)/, '').replace(/\s*\(O \/ X\)\s*$/, '').trim();
const real = (t) => { const x = strip(t); return x && !x.includes(NEEDS_INPUT) ? x : ''; };
const ORD = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째', '아홉째', '열째'];
const endDot = (t) => (/[.?!。]$/.test(t) ? t : `${t}.`);

export function isEmptySlide(s) {
  return !String(s?.title || '').trim() && !(s?.bullets || []).some((b) => String(b).trim()) && !(s?.bullets2 || []).some((b) => String(b).trim()) && !s?.table?.rows?.length && !s?.image;
}

// 글자 양 검사(경고): 항목 수·한 항목 길이·전체 글자·발표용 최소 글자 크기
export function textLoad(s, level = '일반') {
  if (!s || s.layout === 'title' || s.table) return [];
  const L = levelSpec(level); const items = [...(s.bullets || []), ...(s.bullets2 || [])].map(strip).filter(Boolean);
  const out = [];
  if (items.length > L.maxBullets) out.push({ kind: '글자 많음', detail: `항목 ${items.length}개(난이도 '${level}' 권장 ${L.maxBullets}개 이하) — 핵심만 남기고 슬라이드를 나누세요.` });
  const long = items.filter((x) => [...x].length > L.maxChars);
  if (long.length) out.push({ kind: '긴 문장', detail: `${long.length}개 항목이 ${L.maxChars}자를 넘습니다 — 짧게 나누세요.` });
  const total = items.reduce((n, x) => n + [...x].length, 0);
  if (total > L.total && items.length <= L.maxBullets) out.push({ kind: '글자 많음', detail: `글자 ${total}자(권장 ${L.total}자 이하).` });
  if (Number(s.fontSize) < 14) out.push({ kind: '글자 작음', detail: `본문 ${s.fontSize}pt — 발표 화면에서 읽기 어렵습니다(14pt 이상 권장).` });
  return out;
}

// 목차(현재 슬라이드 순서로 만듦) — 목차 슬라이드를 다시 만들 때 사용
export function agendaFromSlides(slides) {
  return (slides || []).filter((s) => !NO_BODY.has(s.block) && !isEmptySlide(s)).map((s, i) => `${i + 1}. ${String(s.title || BLOCK_LABEL[s.block] || '').trim()}`);
}
const norm = (t) => String(t || '').replace(/[\s·.,()[\]'"「」-]/g, '').toLowerCase();
// 목차와 본문 대조: 목차에 있는데 본문에 없는 항목, 본문에 있는데 목차에 없는 슬라이드, 순서 다름
export function agendaIssues(slides) {
  const ag = (slides || []).find((s) => s.block === 'agenda'); if (!ag) return [];
  const items = [...(ag.bullets || []), ...(ag.bullets2 || [])].map(strip).filter(Boolean);
  const body = (slides || []).filter((s) => !NO_BODY.has(s.block) && !isEmptySlide(s));
  const keyOf = (s) => [norm(s.title), norm(BLOCK_LABEL[s.block])].filter(Boolean);
  // 짝짓기: 먼저 제목이 같은 슬라이드, 남은 항목만 일부 일치(한 슬라이드는 한 항목에만)
  const used = new Set(); const found = items.map(() => -1);
  const pass = (ok) => items.forEach((it, i) => {
    if (found[i] >= 0) return; const n = norm(it); if (!n) return;
    const j = body.findIndex((s, k) => !used.has(k) && keyOf(s).some((x) => ok(x, n)));
    if (j >= 0) { found[i] = j; used.add(j); }
  });
  pass((x, n) => x === n); pass((x, n) => x.includes(n) || n.includes(x));
  const out = [];
  items.forEach((it, i) => { if (found[i] < 0) out.push({ id: ag.id, kind: '목차 불일치', detail: `목차의 '${it}'에 해당하는 슬라이드가 없습니다.` }); });
  const hit = new Set(found.filter((x) => x >= 0));
  body.forEach((s, j) => { if (!hit.has(j)) out.push({ id: ag.id, kind: '목차 불일치', detail: `'${s.title || BLOCK_LABEL[s.block]}' 슬라이드가 목차에 없습니다.` }); });
  const order = found.filter((x) => x >= 0); if (order.some((x, k) => k && x < order[k - 1])) out.push({ id: ag.id, kind: '목차 순서', detail: '목차 순서가 슬라이드 순서와 다릅니다.' });
  if (out.length) out.push({ id: ag.id, kind: '안내', detail: "목차 슬라이드에서 '근거 자료로 다시 만들기'를 누르면 현재 슬라이드 순서로 목차를 다시 만듭니다." });
  return out;
}

// 평가문제 슬라이드(Qn. 문장 (O / X))에서 정답·해설: 문항이 교육 슬라이드 문장 그대로이므로 정답은 O, 해설은 그 문장이 나온 슬라이드
export function answersFromQuiz(quizSlide, slides = []) {
  const qs = (quizSlide?.bullets || []).filter((b) => /^Q\d+\./.test(b) && !b.includes(NEEDS_INPUT));
  return qs.map((b, i) => {
    const t = strip(b); const from = (slides || []).find((s) => s !== quizSlide && s.block !== 'quiz' && (s.bullets || []).some((x) => strip(x) === t));
    return `Q${i + 1}. 정답 O — ${from ? `'${from.title}' 슬라이드의 내용입니다.` : '교육 내용의 수칙 그대로입니다.'}`;
  });
}

// 강사용 발표 대본 초안(규칙): 제목·항목을 말하는 순서로 정리. 슬라이드에 없는 내용은 넣지 않는다.
export function scriptOf(s, { level = '일반' } = {}) {
  const items = (s?.bullets || []).map(real).filter(Boolean); const items2 = (s?.bullets2 || []).map(real).filter(Boolean);
  const title = String(s?.title || '').trim();
  if (s?.block === 'cover') return `지금부터 '${title}' 교육을 시작하겠습니다.${items[0] ? ` 교육 대상은 ${items[0]}입니다.` : ''}`;
  if (s?.block === 'closing') return '오늘 교육을 마치겠습니다. 교육 실시 기록(일시·대상자·교육시간·서명)은 별도 양식으로 작성합니다.';
  if (s?.block === 'qna') return '궁금한 점이나 현장에서 어려운 점을 질문받습니다.';
  if (s?.needsInput && !items.length) return '(발표 대본 작성 필요 — 이 슬라이드는 근거 자료가 없어 내용을 먼저 채워야 합니다)';
  const lines = [`이번 장은 '${title}'입니다.`];
  if (s?.table?.rows?.length) lines.push(`표에서 ${s.table.cols.filter(Boolean).join(', ')} 항목을 함께 확인합니다.`);
  if (s?.block === 'discuss') { lines.push('근로자에게 질문하고 답을 들은 뒤, 들은 내용을 정리합니다.'); items.forEach((x, i) => lines.push(`질문 ${i + 1}: ${endDot(x)}`)); }
  else if (s?.block === 'quiz') { lines.push('문항을 읽어 주고 근로자가 답하게 합니다. 정답은 다음 슬라이드(정답 및 해설)에서 설명합니다.'); }
  else if (s?.layout === 'compare' || s?.block === 'compare') { if (items.length) lines.push(`위험한 행동: ${items.map(endDot).join(' ')}`); if (items2.length) lines.push(`올바른 행동: ${items2.map(endDot).join(' ')}`); }
  else if (s?.layout === 'flow') items.forEach((x, i) => lines.push(`${i + 1}단계, ${endDot(x)}`));
  else items.forEach((x, i) => lines.push(`${ORD[i] || `${i + 1}번째`}, ${endDot(x)}`));
  if (s?.key) lines.push(`핵심은 '${String(s.key).trim()}'입니다.`);
  if (level === '기초') lines.push('어려운 말은 현장에서 쓰는 말로 바꿔 설명하고, 이해했는지 한 명씩 확인합니다.');
  return lines.join('\n');
}

// 영상 내레이션 원고 초안(규칙): 발표 대본보다 짧게, 화면 글자를 읽는 말투. 발표자 메모가 있으면 우선 사용.
export function narrationOf(s) {
  const notes = String(s?.notes || '').split('\n').map((x) => x.trim()).filter((x) => x && !/^\[.*\]$/.test(x) && !x.includes('법정 안전보건교육 실시·이수로 처리되지 않습니다'));
  if (notes.length && s?.block !== 'cover') return notes.join(' ');
  const items = [...(s?.bullets || []), ...(s?.bullets2 || [])].map(real).filter(Boolean);
  const title = String(s?.title || '').trim();
  if (s?.block === 'cover') return `${title} 교육을 시작합니다.`;
  if (s?.block === 'closing') return '교육을 마칩니다.';
  if (s?.block === 'quiz') return `${title}. 화면의 문항을 보고 답해 보세요.`;
  if (!items.length) return '';
  return [endDot(title), ...items.map(endDot)].join(' ');
}
