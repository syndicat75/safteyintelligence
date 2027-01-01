// 3-4 교육 PPT 자동 제작
// - 근거 자료(법령 변경·재해사례·위험요인·사내 문서·위험성평가·체크리스트·정보·콘텐츠)의 내용으로 슬라이드를 규칙 생성한다.
//   자료에 없는 구성 요소는 지어내지 않고 "(담당자 작성 필요)"로 둔다. AI(선택)는 발췌문만 보내고, 근거에 없는 조문 번호는 버린다.
// - 출력: 편집 가능한 PPTX(텍스트 상자·표·그림·발표자 메모, 사용자가 고른 글꼴·기본 Noto Sans KR), PDF(Noto Sans KR 내장), 자료실 등록
// - 5.5-I: 표준 구성 17종(교육 필요성·사고 발생 과정·예방대책·비교·참여형 질문·현장 실습·정답 및 해설 추가), 난이도(기초·일반·심화),
//   작업 흐름도·비교 배치, 핵심 메시지 띠, 위험요인 강조·아이콘, 사진 자리 표시, 그림 원래 비율 유지, 목차·본문 대조·빈 슬라이드·글자 양 검사
// - 넘침 검사: Noto Sans KR 글자 폭으로 줄바꿈을 계산해 상자 높이를 넘으면 경고
// - PPT 제작·다운로드는 법정교육 실시·이수가 아니다(교육 이력·콘텐츠 상태를 바꾸지 않음).
import { quizFromSlides, handoutHtml } from '../shared/eduHandout.js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { OPT, kstToday, daysBetween } from '../shared/schema.js';
import { PPT_BLOCKS, BLOCK_LABEL, PPT_DESIGNS, PPT_RATIOS, PPT_FONT, PPT_FONTS, PPT_STANDARD, DEFAULT_SIZES, NEEDS_INPUT, PPT_LEGAL_NOTE, AI_IMAGE_LABEL, TOPIC_CRITERIA, ICONS, DANGER_BLOCKS, COMPARE_HEADS, FLOW_MAX, boxesFor, flowBoxes, cleanFont, sanitizeSlide, linesOf, clip, estimateMinutes } from '../shared/ppt.js';
import { EDU_LEVELS, levelOf, levelSpec, textLoad, isEmptySlide, agendaIssues, agendaFromSlides, answersFromQuiz } from '../shared/eduScript.js';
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
export const KEY_SIZE = 16; // 핵심 메시지 글자 크기(pt)
// 핵심 메시지 띠에서 글자가 들어갈 너비(pt): 띠 왼쪽 표시·'핵심' 글자·여백을 뺀 값. 한 줄만 허용(PDF·미리보기도 한 줄)
export const keyWidth = (box) => (box.w - 0.55) * 72 - textWidth('핵심  ', KEY_SIZE);
// 흐름도 상자 글자 크기: 상자에 들어가는 가장 큰 크기(본문 크기·20pt 이하, 12pt까지 줄임). 0이면 12pt로도 넘침
export function flowFont(text, box, size) {
  for (let f = Math.min(Number(size) || DEFAULT_SIZES.body, 20); f >= 12; f--) {
    if (wrap(text, f, (box.w - 0.3) * 72).length * f * LH <= (box.h - 0.72) * 72) return f;
  }
  return 0;
}
export function checkSlides(slides, ratio, { level = '일반' } = {}) {
  const issues = [];
  slides.forEach((s, i) => {
    const bx = boxesFor(ratio, s);
    const titleSize = s.layout === 'title' ? DEFAULT_SIZES.cover : DEFAULT_SIZES.title;
    const tLines = wrap(s.title, titleSize, (bx.title.w - 2 * PAD) * 72).length;
    if (tLines * titleSize * LH > bx.title.h * 72 + 1) issues.push({ slide: i + 1, id: s.id, kind: '제목 넘침', detail: `제목이 ${tLines}줄로 상자를 넘습니다.` });
    const bodyCheck = (items, box) => {
      if (!box || !items?.length) return;
      const lines = items.reduce((n, b) => n + wrap(b, s.fontSize, (box.w - 2 * PAD - INDENT) * 72).length, 0);
      const need = lines * s.fontSize * LH + items.length * s.fontSize * 0.35;
      if (need > box.h * 72) issues.push({ slide: i + 1, id: s.id, kind: '본문 넘침', detail: `본문이 약 ${Math.round((need / (box.h * 72)) * 100)}% 높이로 상자를 넘습니다(글자 크기 ${s.fontSize}pt). 글자를 줄이거나 슬라이드를 나누세요.` });
    };
    if (isEmptySlide(s)) issues.push({ slide: i + 1, id: s.id, kind: '빈 슬라이드', detail: '제목과 내용이 모두 비어 있습니다. 내용을 넣거나 슬라이드를 삭제하세요.' });
    if (s.table && bx.body) {
      const cw = (bx.body.w * 72) / Math.max(1, s.table.cols.length); const fz = Math.min(s.fontSize, 16);
      const rowH = (r) => Math.max(...r.map((c) => wrap(c, fz, cw - 8).length)) * fz * LH + 8;
      const total = rowH(s.table.cols) + s.table.rows.reduce((n, r) => n + rowH(r), 0);
      if (total > bx.body.h * 72) issues.push({ slide: i + 1, id: s.id, kind: '표 넘침', detail: '표가 슬라이드 아래로 넘칩니다. 행을 줄이거나 나누세요.' });
    } else if (s.layout === 'flow' && bx.body) {
      const steps = s.bullets.filter(Boolean);
      if (steps.length > FLOW_MAX) issues.push({ slide: i + 1, id: s.id, kind: '흐름도 단계 많음', detail: `단계가 ${steps.length}개입니다. 흐름도에는 앞 ${FLOW_MAX}단계만 들어갑니다 — 슬라이드를 나누세요.` });
      const fb = flowBoxes(bx.body, steps.length);
      const tooLong = steps.slice(0, FLOW_MAX).filter((t, k) => !flowFont(t, fb[k], s.fontSize)).length;
      if (tooLong) issues.push({ slide: i + 1, id: s.id, kind: '본문 넘침', detail: `흐름도 상자 ${tooLong}개에 글자가 너무 많습니다(12pt로 줄여도 넘침). 단계 문장을 짧게 쓰세요.` });
    } else {
      bodyCheck(s.bullets, bx.body);
      bodyCheck(s.bullets2, bx.body2);
    }
    if (bx.key && wrap(s.key, KEY_SIZE, keyWidth(bx.key)).length > 1) issues.push({ slide: i + 1, id: s.id, kind: '핵심 메시지 넘침', detail: `핵심 메시지가 한 줄 띠를 넘습니다(이 비율에서 약 ${Math.floor(keyWidth(bx.key) / KEY_SIZE)}자 이내). 짧게 쓰세요.` });
    if (s.image && !s.image.ai && (!s.image.source || !s.image.license)) issues.push({ slide: i + 1, id: s.id, kind: '이미지 출처', detail: '그림의 출처 또는 이용 조건(라이선스)이 비어 있습니다.' });
    if (s.image?.ai && !String(s.image.caption || '').includes('AI')) issues.push({ slide: i + 1, id: s.id, kind: 'AI 이미지 표시', detail: `AI 생성 이미지는 "${AI_IMAGE_LABEL}" 문구가 함께 표시됩니다.` });
    const hidden = [...(s.bullets || []), ...(s.bullets2 || [])].filter((b) => String(b).trim()).length;
    if (!bx.body && !bx.body2 && s.layout !== 'title' && hidden) issues.push({ slide: i + 1, id: s.id, kind: '본문 숨김', detail: `이 배치(${s.layout === 'image' ? '그림' : s.layout})에서는 본문 ${hidden}줄이 슬라이드에 나오지 않습니다(대본·메모에는 남음). '그림+글' 배치를 쓰거나 본문을 지우세요.` });
    if (['image', 'imageText'].includes(s.layout) && !s.image) issues.push({ slide: i + 1, id: s.id, kind: '그림 자리', detail: '사진·일러스트 자리가 비어 있습니다(PPTX에는 넣을 자리만 표시). 그림을 고르거나 배치를 바꾸세요.' });
    if (s.needsInput || s.bullets.some((b) => b.includes(NEEDS_INPUT))) issues.push({ slide: i + 1, id: s.id, kind: '작성 필요', detail: '근거 자료가 없어 담당자 작성이 필요한 내용이 있습니다.' });
    for (const x of textLoad(s, level)) issues.push({ slide: i + 1, id: s.id, ...x });
  });
  for (const x of agendaIssues(slides)) issues.push({ slide: slides.findIndex((s) => s.id === x.id) + 1, ...x });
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
  const L = { purpose: [], law: [], lawChange: [], incident: [], cause: [], hazard: [], rules: [], company: [], ra: [], checklist: [], refs: [], all: [], prevent: [], wrong: [], incTitle: [], process: [], steps: [] };
  const add = (k, text, id) => { const t = clip(text, 220); if (t && !L[k].some((x) => x.text === t)) L[k].push({ text: t, id }); if (t && k !== 'refs') L.all.push({ text: t, id }); };
  const also = (k, text, id) => { const t = clip(text, 220); if (t && !L[k].some((x) => x.text === t)) L[k].push({ text: t, id }); }; // 5.5-I 다른 목록과 겹치는 보조 목록(발췌문에는 넣지 않음)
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
      for (const x of linesOf(d.directCause, 3)) { add('cause', x, id); also('wrong', x, id); }
      for (const x of linesOf(d.mgmtCause, 3)) add('cause', x, id);
      for (const x of linesOf(d.prevention, 5)) { add('rules', x, id); also('prevent', x, id); }
      also('incTitle', d.title, id);
      // 사고 발생 과정(흐름도): 사고 개요(작업 상황·경위) → 직접 원인 → 결과(사고 유형) — 사례에 적힌 내용만
      const steps = [...linesOf(d.overview, 3), ...linesOf(d.directCause, 2).map((x) => `원인: ${x}`), d.accidentType ? `결과: ${d.accidentType}` : ''].filter(Boolean).map((x) => clip(x, 120));
      if (steps.length >= 2) L.process.push({ id, title: d.title, steps: steps.slice(0, 6) });
    } else if (r.type === 'hazard') {
      add('hazard', `${d.name}${d.description ? ` — ${clip(d.description, 120)}` : ''}`, id);
      for (const x of linesOf(d.measures, 5)) { add('rules', x, id); also('prevent', x, id); }
      for (const x of linesOf(d.laws, 3)) add('law', x, id);
    } else if (r.type === 'regdoc') {
      add('company', `${d.title}${d.docNo ? ` (${d.docNo})` : ''}`, id);
      for (const x of linesOf(d.stricter, 4)) add('company', x, id);
    } else if (r.type === 'ra') {
      for (const x of linesOf(d.content, 5)) add('ra', x, id);
      for (const x of linesOf(d.analysis, 3)) add('ra', x, id);
      // 5.5-H 평가표의 세부작업 단계(행 순서) → 올바른 작업절차·현장 실습의 근거
      const st = [...new Set((Array.isArray(d.sheetRows) ? d.sheetRows : []).map((row) => clip(row?.step || row?.work || '', 80)).filter(Boolean))];
      if (st.length >= 2) L.steps.push({ id, title: d.title, steps: st.slice(0, FLOW_MAX) });
      for (const row of (Array.isArray(d.sheetRows) ? d.sheetRows : []).slice(0, 12)) for (const x of linesOf(row?.measures, 3)) also('prevent', x, id);
    } else if (r.type === 'checklist') {
      for (const it of (d.items || []).slice(0, 12)) add('checklist', it.text || it.title || '', id);
    } else if (r.type === 'info') {
      for (const x of linesOf(d.summary, 4)) add('purpose', x, id);
    } else if (r.type === 'nearmiss') {
      // 7-O 아차사고: 등록자 설명은 사례로, 원인·대책은 담당자 확인된 것만
      add('incident', `[아차사고] ${d.occurredAt ? `${d.occurredAt} ` : ''}${d.title}`, id);
      for (const x of linesOf(d.situation, 3)) add('incident', x, id);
      for (const x of linesOf(d.conditions, 3)) also('wrong', x, id);
      if (d.status === '담당자 확인') { for (const x of linesOf(d.cause, 3)) add('cause', x, id); for (const x of linesOf(d.prevention, 5)) { add('rules', x, id); also('prevent', x, id); } }
    } else if (r.type === 'goodcase') {
      if (d.status === '확정 우수사례') { add('company', `[양호사례] ${d.title}${d.category ? ` (${d.category})` : ''}`, id); for (const x of linesOf(d.improvement, 4)) { add('company', x, id); also('prevent', x, id); } }
    } else if (r.type === 'content') {
      for (const x of linesOf(d.purpose, 4)) add('purpose', x, id);
      for (const x of linesOf(d.message, 4)) add('rules', x, id);
    }
  }
  return L;
}

export function buildRuleSlides(meta, recs, blocks) {
  const L = sourceLines(recs);
  const lv = levelSpec(EDU_LEVELS[meta.level] ? meta.level : levelOf(meta.target)); // 5.5-I 난이도: 슬라이드당 항목 수·기본 글자 크기
  const cap = (n) => Math.min(n, lv.maxBullets);
  const pick = (k, n = 7) => L[k].slice(0, cap(n));
  const byKw = (re, n = 7) => [...L.rules, ...L.company, ...L.ra, ...L.checklist].filter((x) => re.test(x.text)).slice(0, cap(n)); // 수칙·사내기준·위험성평가 문장에서만
  const mk = (block, title, items, extra = {}) => {
    const has = items.length > 0;
    return { block, layout: 'bullets', title, bullets: has ? items.map((x) => x.text) : [NEEDS_INPUT], sources: [...new Set(items.map((x) => x.id))], needsInput: !has, ...extra };
  };
  const ids = (arr) => [...new Set(arr.map((x) => x.id))];
  const chosen = PPT_BLOCKS.filter((b) => blocks.includes(b.key)).map((b) => b.key);
  const slides = [];
  for (const k of chosen) {
    if (k === 'cover') slides.push({ block: k, layout: 'title', title: meta.title, bullets: [[meta.target, ...(meta.industries || [])].filter(Boolean).join(' · '), [meta.orgName, kstToday()].filter(Boolean).join(' · ')].filter(Boolean), notes: PPT_LEGAL_NOTE });
    else if (k === 'purpose') slides.push(meta.purpose ? { block: k, layout: 'bullets', title: '교육 목표', bullets: linesOf(meta.purpose, 6).length ? linesOf(meta.purpose, 6) : [clip(meta.purpose, 300)] } : mk(k, '교육 목표', pick('purpose', 5)));
    else if (k === 'agenda') slides.push({ block: k, layout: 'bullets', title: '교육 목차', bullets: [] }); // 아래에서 실제 슬라이드 제목으로 채움
    else if (k === 'overview') slides.push({ block: k, layout: 'table', title: '교육 개요', bullets: [], table: { cols: ['항목', '내용'], rows: [['교육 구분', meta.target || NEEDS_INPUT], ['교육 대상', meta.audience || NEEDS_INPUT], ['교육 시간', meta.durationMin ? `${meta.durationMin}분(법정 시간 충족 여부는 담당자 확인)` : NEEDS_INPUT], ['난이도', lv.label], ...(meta.industries?.length ? [['업종', meta.industries.join(', ')]] : [])] } });
    else if (k === 'need') {
      const items = [...L.lawChange.slice(0, 1).map((x) => ({ ...x, text: `법령 개정: ${x.text}` })), ...L.law.slice(0, 1).map((x) => ({ ...x, text: `관련 법령·기준: ${x.text}` })), ...L.incTitle.slice(0, 2).map((x) => ({ ...x, text: `최근 사례: ${x.text}` })), ...L.hazard.slice(0, 2).map((x) => ({ ...x, text: `우리 작업의 위험요인: ${x.text.split(' — ')[0]}` })), ...L.ra.slice(0, 1).map((x) => ({ ...x, text: `위험성평가: ${x.text}` }))];
      slides.push(mk(k, '교육 필요성', items.slice(0, cap(6))));
    }
    else if (k === 'law') slides.push(mk(k, '관련 법령·기준', pick('law')));
    else if (k === 'lawChange') slides.push(mk(k, '법령 개정 사항', pick('lawChange')));
    else if (k === 'incident') slides.push(mk(k, '재해 사례', pick('incident', 6), { notes: '근거 자료(등록된 사고사례)의 내용입니다. 가상 사례를 쓰는 경우 제목에 "가상 사례"라고 표시하세요.' }));
    else if (k === 'hazard') slides.push(mk(k, '주요 위험요인', pick('hazard')));
    else if (k === 'accProcess') { const pr = L.process[0]; slides.push(pr ? { block: k, layout: 'flow', title: '사고 발생 과정', bullets: pr.steps, sources: [pr.id], notes: `근거 사례: ${pr.title}\n작업 상황 → 원인 → 결과 순서로 설명합니다.` } : { ...mk(k, '사고 발생 과정', []), layout: 'flow' }); }
    else if (k === 'cause') slides.push(mk(k, '사고 원인', pick('cause', 6)));
    else if (k === 'prevent') slides.push(mk(k, '예방대책', pick('prevent', 7)));
    else if (k === 'procedure') {
      const st = L.steps[0];
      slides.push(st ? { block: k, layout: 'flow', title: '올바른 작업절차', bullets: st.steps, sources: [st.id], notes: `근거: ${st.title}의 세부작업 단계(평가표 순서)` } : mk(k, '올바른 작업절차', byKw(KW.procedure)));
    }
    else if (k === 'compare') {
      const wr = pick('wrong', 5); const ok = pick('prevent', 5);
      slides.push({ block: k, layout: 'compare', title: '잘못된 행동과 올바른 행동', bullets: wr.length ? wr.map((x) => x.text) : [NEEDS_INPUT], bullets2: ok.length ? ok.map((x) => x.text) : [NEEDS_INPUT], sources: ids([...wr, ...ok]), needsInput: !wr.length || !ok.length, notes: '왼쪽은 근거 자료의 사고 원인(잘못된 행동), 오른쪽은 예방대책(올바른 행동) 문장입니다. 같은 줄끼리 짝이 아닐 수 있으니 발표 전에 확인하세요.' });
    }
    else if (k === 'rules') slides.push(mk(k, '핵심 안전수칙', pick('rules', 8)));
    else if (k === 'ppe') slides.push(mk(k, '보호구', byKw(KW.ppe)));
    else if (k === 'checkpoint') { const c = pick('checklist', 8); slides.push(mk(k, '점검 포인트', c.length ? c : byKw(KW.checkpoint))); }
    else if (k === 'emergency') slides.push(mk(k, '비상조치', byKw(KW.emergency)));
    else if (k === 'company') slides.push(mk(k, '사내 기준', pick('company')));
    else if (k === 'ra') slides.push(mk(k, '위험성평가 반영 사항', pick('ra')));
    else if (k === 'checklist') { const c = L.checklist.slice(0, 10); slides.push(c.length ? { block: k, layout: 'table', title: '체크리스트', bullets: [], table: { cols: ['점검 항목', '확인'], rows: c.map((x) => [x.text, '□']) }, sources: ids(c) } : mk(k, '체크리스트', [])); }
    else if (k === 'discuss') {
      const hz = L.hazard.slice(0, 2); const inc = L.incTitle.slice(0, 1);
      const qs = [...hz.map((x) => `우리 작업장에서 '${x.text.split(' — ')[0]}' 위험이 있는 곳은 어디입니까?`), ...inc.map((x) => `'${x.text}' 같은 사고가 우리 현장에서 일어난다면 원인은 무엇일까요?`), '작업을 시작하기 전에 반드시 확인해야 할 것은 무엇입니까?', '위험하다고 느끼면 작업을 멈추고 누구에게 알려야 합니까?'];
      slides.push({ block: k, layout: 'bullets', title: '함께 생각해 봅시다', bullets: qs.slice(0, cap(5)), sources: ids([...hz, ...inc]), notes: '정답을 먼저 알려 주지 말고 근로자가 먼저 말하게 합니다. 나온 의견은 위험성평가·개선 제안에 활용할 수 있습니다(참여 기록은 별도로 작성).' });
    }
    else if (k === 'practice') {
      const st = L.steps[0]; const base = st ? st.steps.map((t) => ({ text: t, id: st.id })) : (pick('checklist', 5).length ? pick('checklist', 5) : byKw(KW.procedure, 5));
      slides.push(base.length ? { block: k, layout: 'bullets', title: '현장 실습', bullets: [...base.slice(0, Math.max(1, cap(6) - 1)).map((x) => `직접 해 보기: ${x.text}`), '강사는 동작을 보고 잘된 점과 고칠 점을 바로 알려 줍니다.'], sources: ids(base), notes: '실습 장소·준비물·안전조치는 담당자가 정합니다. 실습 실시 여부는 교육 기록에 따로 적습니다.' } : mk(k, '현장 실습', []));
    }
    else if (k === 'quiz') { const r = pick('rules', 4); slides.push(r.length ? { block: k, layout: 'bullets', title: '평가문제(O/X)', bullets: r.map((x, i) => `Q${i + 1}. ${x.text} (O / X)`), notes: '정답: 모두 O — 교육 내용(안전수칙)에서 그대로 만든 문항입니다.', sources: ids(r) } : mk(k, '평가문제', [])); }
    else if (k === 'answers') { const q = slides.find((x) => x.block === 'quiz'); const a = q && !q.needsInput ? answersFromQuiz(q, slides) : []; slides.push(a.length ? { block: k, layout: 'bullets', title: '정답 및 해설', bullets: a.slice(0, 8), sources: q.sources || [] } : mk(k, '정답 및 해설', [])); }
    else if (k === 'summary') { const s = [...pick('rules', 2), ...pick('cause', 1), ...pick('lawChange', 1)]; slides.push(mk(k, '교육내용 요약', s)); }
    else if (k === 'qna') slides.push({ block: k, layout: 'title', title: '질의응답', bullets: ['궁금한 점을 질문해 주세요.'] });
    else if (k === 'refs') slides.push(mk(k, '근거 및 출처', L.refs.slice(0, 10)));
    else if (k === 'closing') slides.push({ block: k, layout: 'title', title: '수고하셨습니다', bullets: ['교육 실시 기록(일시·대상자·교육시간·서명)은 별도로 작성·보관합니다.'], notes: PPT_LEGAL_NOTE });
  }
  // 목차는 실제로 만든 슬라이드 제목·순서로 채운다(목차와 본문 불일치 방지)
  const ag = slides.find((x) => x.block === 'agenda');
  if (ag) Object.assign(ag, agendaSlide(slides));
  return slides.map((s, i) => sanitizeSlide({ ...s, fontSize: s.fontSize || (s.layout === 'title' ? 22 : lv.body), id: `s${i + 1}${crypto.randomBytes(3).toString('hex')}` }, i));
}
// 목차 슬라이드 내용(7개 넘으면 2단)
export function agendaSlide(slides) {
  const items = agendaFromSlides(slides); const half = Math.ceil(items.length / 2);
  return items.length > 7 ? { layout: 'twoCol', bullets: items.slice(0, half), bullets2: items.slice(half), needsInput: false } : { layout: 'bullets', bullets: items.length ? items : [NEEDS_INPUT], bullets2: [], needsInput: !items.length };
}

// ───────── AI(선택): 발췌문만 전송, 근거 없는 조문 번호 제거 ─────────
const AI_BLOCKS = ['purpose', 'need', 'law', 'lawChange', 'incident', 'cause', 'hazard', 'prevent', 'rules', 'procedure', 'ppe', 'checkpoint', 'emergency', 'company', 'ra', 'discuss', 'quiz', 'summary'];
export const artNums = (t) => [...String(t || '').matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g)].map((m) => (m[2] ? `${m[1]}-${m[2]}` : m[1]));
export function excerptOf(recs) {
  const L = sourceLines(recs);
  return Object.entries(L).filter(([k]) => !['all', 'prevent', 'wrong', 'incTitle', 'process', 'steps'].includes(k)).map(([k, arr]) => (arr.length ? `[${k}]\n${arr.map((x) => `- ${x.text}`).join('\n')}` : '')).filter(Boolean).join('\n\n');
}
function validateAi(slidesIn, blocks, srcText, max = 7) {
  const allowed = new Set(artNums(srcText));
  let dropped = 0;
  const out = [];
  for (const s of (Array.isArray(slidesIn) ? slidesIn : [])) {
    if (!blocks.includes(s?.block) || !AI_BLOCKS.includes(s.block)) continue;
    // 근거 자료에 없는 조문 번호(3-E) + 5.5-D 법령명·수치·통계·신뢰도 표현 문장 제외
    const bullets = (s.bullets || []).map((b) => clip(b, 220)).filter((b) => { const bad = artNums(b).some((n) => !allowed.has(n)) || (b && (unknownLaws(b, srcText).length > 0 || !!factProblems(b, srcText))); if (bad) dropped++; return b && !bad; });
    if (!bullets.length) continue;
    out.push({ block: s.block, title: clip(s.title || BLOCK_LABEL[s.block], 80), bullets: bullets.slice(0, max), notes: clip(s.notes, 800) });
  }
  return { slides: out, dropped };
}
async function aiSlides(meta, recs, blocks, only = null) {
  const src = excerptOf(recs);
  const target = only ? [only] : blocks.filter((b) => AI_BLOCKS.includes(b));
  const level = EDU_LEVELS[meta.level] ? meta.level : levelOf(meta.target); const lv = levelSpec(level);
  const r = await aiJson({
    kind: only ? 'slide' : 'ppt',
    system: `당신은 사업장 안전보건교육 자료 초안을 만드는 도우미입니다.\n${AI_RULES}\n- 교육 대상: ${meta.target || '미지정'}${meta.industries?.length ? ` · 업종: ${meta.industries.join(', ')}` : ''} · 난이도: ${lv.label}. 근로자가 이해하기 쉬운 짧은 문장(한 줄 40자 이내)으로 씁니다.\n- 슬라이드 하나에 항목 ${Math.min(7, lv.maxBullets)}개 이하, 한 항목 ${lv.maxChars}자 이내로 씁니다. 근로자 참여형 질문(discuss)은 질문 문장으로 씁니다.\n- <자료>에 없는 내용은 만들지 말고, 해당 구성 요소는 빼세요.`,
    input: `교육 제목: ${meta.title}\n만들 구성 요소: ${target.map((b) => `${b}(${BLOCK_LABEL[b]})`).join(', ')}\n<자료>\n${src}\n</자료>`,
    schema: '{"slides":[{"block":"구성요소 키","title":"슬라이드 제목","bullets":["…"],"notes":"발표자 메모"}]}',
  });
  return { ...validateAi(r.data?.slides, target, src, Math.min(7, lv.maxBullets)), cached: r.cached, model: r.model };
}

// ───────── 저장(슬라이드 JSON은 Storage에) ─────────
const slidesPath = (id) => `ppt/${id}.json`;
export async function loadSlides(id) {
  try { const [buf] = await fbucket().file(slidesPath(id)).download(); return JSON.parse(buf.toString('utf8')).slides || []; } catch { return []; }
}
async function saveSlides(rec, slides, userId, action = 'ppt-slides') {
  const clean = slides.slice(0, 80).map((s, i) => sanitizeSlide(s, i));
  await fbucket().file(slidesPath(rec.id)).save(JSON.stringify({ v: 1, savedAt: now(), slides: clean }), { contentType: 'application/json', resumable: false });
  const issues = checkSlides(clean, rec.data.ratio, { level: rec.data.level });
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
  return { buf, png, jpg, size: imageSize(buf) };
}
// 그림 원래 크기(PNG IHDR·JPEG SOF) — PPTX에서 비율을 지키며 상자 안에 맞추는 데 사용(5.5-I 비율 왜곡 수정)
export function imageSize(buf) {
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  } catch { /* 크기를 못 읽으면 상자 크기 그대로 */ }
  return null;
}
export const fitBox = (size, box) => {
  if (!size?.w || !size?.h) return { x: box.x, y: box.y, w: box.w, h: box.h };
  const r = Math.min(box.w / size.w, box.h / size.h); const w = size.w * r; const h = size.h * r;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
};
const canSeeFile = (f) => !!f; // 같은 기관 내부 파일(로고 등) 허용 — 호출 전에 권한 확인됨

// ───────── PPTX ─────────
const ARROW_W = 0.29;
export async function buildPptx(rec, slides) {
  const d = PPT_DESIGNS[rec.data.design] || PPT_DESIGNS['화이트 기본'];
  const ratio = PPT_RATIOS[rec.data.ratio] ? rec.data.ratio : '16:9';
  const { w, h } = PPT_RATIOS[ratio];
  const font = cleanFont(rec.data.fontFace); // 5.5-I 사용자가 고른 글꼴(기본 Noto Sans KR)
  const T = { fontFace: font, lang: 'ko-KR' }; // 한국어 문단(줄바꿈·맞춤법 검사 언어)
  const PptxGen = libs().pptxgen; const p = new PptxGen(); p.layout = PPT_RATIOS[ratio].layout; p.title = rec.data.title; p.company = rec.data.orgName || ''; p.author = 'Safety Intelligence';
  p.theme = { headFontFace: font, bodyFontFace: font };
  const logo = rec.data.logoFileId ? await imageData(rec.data.logoFileId, rec).catch(() => null) : null;
  const ch = rec.data.characterFileId ? await imageData(rec.data.characterFileId, rec).catch(() => null) : null;
  const dataUrl = (im) => `${im.png ? 'image/png' : 'image/jpeg'};base64,${im.buf.toString('base64')}`;
  const none = { type: 'none' };
  for (const [i, s] of slides.entries()) {
    const sl = p.addSlide(); sl.background = { color: d.bg };
    const bx = boxesFor(ratio, s);
    if (s.layout === 'title') {
      sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w, h: 0.25, fill: { color: d.accent }, line: { color: d.accent } });
      sl.addText(s.title, { ...bx.title, ...T, fontSize: DEFAULT_SIZES.cover, bold: true, color: d.titleBg ? d.titleBg : d.title, align: 'center', valign: 'middle', fit: 'none' });
      if (s.bullets.length) sl.addText(s.bullets.join('\n'), { ...bx.body, ...T, fontSize: s.fontSize, color: d.sub, align: 'center', valign: 'top' });
      if (ch && ['cover', 'closing'].includes(s.block)) sl.addImage({ data: dataUrl(ch), ...fitBox(ch.size, { x: w - 2.3, y: h - 2.6, w: 1.8, h: 1.8 }) });
    } else {
      if (d.titleBg) sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w, h: bx.title.y + bx.title.h + 0.05, fill: { color: d.titleBg }, line: { color: d.titleBg } });
      else sl.addShape(p.ShapeType.line, { x: 0.5, y: bx.title.y + bx.title.h + 0.05, w: w - 1, h: 0, line: { color: d.accent, width: 2 } });
      const icon = ICONS[s.block];
      if (bx.icon && icon) {
        sl.addShape(icon.shape === 'tri' ? p.ShapeType.triangle : p.ShapeType.ellipse, { ...bx.icon, fill: { color: icon.color }, line: { color: d.titleBg ? 'FFFFFF' : icon.color, width: 1 } });
        sl.addText(icon.glyph, { ...bx.icon, ...(icon.shape === 'tri' ? { y: bx.icon.y + 0.1, h: bx.icon.h - 0.08 } : {}), ...T, fontSize: 18, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
      }
      sl.addText(s.title, { ...bx.title, ...T, fontSize: DEFAULT_SIZES.title, bold: true, color: d.title, valign: 'middle' });
      const danger = DANGER_BLOCKS.has(s.block);
      // 위험요인 강조: '이름 — 설명'이면 이름을 굵은 붉은 글자로
      const runs = (t, bullet) => {
        const [head, ...rest] = String(t).split(' — ');
        const base = { bullet, paraSpaceAfter: 6 };
        return danger && rest.length ? [{ text: head, options: { ...base, bold: true, color: 'B42318' } }, { text: ` — ${rest.join(' — ')}`, options: { ...base, breakLine: true } }] : [{ text: t, options: { ...base, breakLine: true } }];
      };
      const bulletText = (items, box, bullet = { indent: 18 }) => { if (box && items.length) sl.addText(items.flatMap((t) => runs(t, bullet)), { ...box, ...T, fontSize: s.fontSize, color: d.text, valign: 'top' }); };
      if (danger && bx.body && s.layout !== 'flow') sl.addShape(p.ShapeType.rect, { x: bx.body.x - 0.14, y: bx.body.y + 0.05, w: 0.06, h: bx.body.h - 0.1, fill: { color: 'D9480F' }, line: none });
      if (s.table && bx.body) {
        const fz = Math.min(s.fontSize, 16);
        const rows = [s.table.cols.map((c) => ({ text: c, options: { bold: true, color: 'FFFFFF', fill: { color: d.accent } } })), ...s.table.rows.map((r) => r.map((c) => ({ text: c })))];
        sl.addTable(rows, { x: bx.body.x, y: bx.body.y, w: bx.body.w, ...T, fontSize: fz, color: d.text, border: { type: 'solid', color: 'B8C4D8', pt: 0.75 }, valign: 'middle' });
      } else if (s.layout === 'flow' && bx.body) {
        // 작업 흐름도: 번호 원 + 단계 상자 + 화살표(줄마다 왼쪽→오른쪽)
        const steps = s.bullets.filter(Boolean).slice(0, FLOW_MAX); const fb = flowBoxes(bx.body, steps.length);
        steps.forEach((t, k) => {
          const b = fb[k]; const fz = flowFont(t, b, s.fontSize) || 12;
          sl.addShape(p.ShapeType.roundRect, { x: b.x, y: b.y, w: b.w, h: b.h, rectRadius: 0.08, fill: { color: danger ? 'FDF1EC' : d.band }, line: { color: danger ? 'D9480F' : d.accent, width: 1.25 } });
          sl.addShape(p.ShapeType.ellipse, { x: b.x + 0.12, y: b.y + 0.12, w: 0.42, h: 0.42, fill: { color: danger ? 'D9480F' : d.accent }, line: none });
          sl.addText(String(k + 1), { x: b.x + 0.12, y: b.y + 0.12, w: 0.42, h: 0.42, ...T, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
          sl.addText(t, { x: b.x + 0.15, y: b.y + 0.62, w: b.w - 0.3, h: b.h - 0.72, ...T, fontSize: fz, color: d.text, valign: 'top', margin: 0, fit: 'none' });
          if (!b.last) sl.addShape(p.ShapeType.rightArrow, { x: b.x + b.w + (0.45 - ARROW_W) / 2, y: b.y + b.h / 2 - 0.15, w: ARROW_W, h: 0.3, fill: { color: d.accent }, line: none });
        });
      } else if (s.layout === 'compare') {
        // 비교: 왼쪽 잘못된 행동(×) · 오른쪽 올바른 행동(○)
        [[bx.head1, bx.body, s.bullets, 'B42318', 'FDF1F0', '00D7'], [bx.head2, bx.body2, s.bullets2, '15803D', 'EEF7F0', '25CB']].forEach(([hb, body, items, col, bg, code], k) => {
          sl.addShape(p.ShapeType.rect, { ...hb, fill: { color: col }, line: none });
          sl.addText(COMPARE_HEADS[k], { ...hb, ...T, fontSize: 18, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
          sl.addShape(p.ShapeType.rect, { ...body, fill: { color: bg }, line: none });
          bulletText(items, body, { code, indent: 18 });
        });
      } else {
        bulletText(s.bullets, bx.body); bulletText(s.bullets2, bx.body2);
      }
      if (bx.image) {
        const im = s.image ? await imageData(s.image.fileId, rec).catch(() => null) : null;
        if (im) sl.addImage({ data: dataUrl(im), ...fitBox(im.size, bx.image) }); // 원래 비율 유지(늘이지 않음)
        else { // 사진·일러스트 넣을 자리
          sl.addShape(p.ShapeType.rect, { ...bx.image, fill: { color: 'F1F5F9' }, line: { color: '94A3B8', width: 1, dashType: 'dash' } });
          sl.addText(s.image ? '그림을 불러오지 못했습니다' : '사진·일러스트 넣을 자리', { ...bx.image, ...T, fontSize: 14, color: '64748B', align: 'center', valign: 'middle' });
        }
        const cap = s.image ? [s.image.ai ? AI_IMAGE_LABEL : '', s.image.caption, s.image.source ? `출처: ${s.image.source}` : '', s.image.license ? `(${s.image.license})` : ''].filter(Boolean).join(' · ') : '';
        if (cap) sl.addText(cap, { ...bx.caption, ...T, fontSize: 10, color: d.sub, italic: !!s.image.ai });
      }
      if (bx.key) { // 핵심 메시지 띠
        sl.addShape(p.ShapeType.rect, { ...bx.key, fill: { color: d.band }, line: { color: d.accent, width: 1 } });
        sl.addShape(p.ShapeType.rect, { x: bx.key.x, y: bx.key.y, w: 0.12, h: bx.key.h, fill: { color: d.accent }, line: none });
        sl.addText([{ text: '핵심  ', options: { bold: true, color: d.accent } }, { text: s.key, options: { bold: true } }], { x: bx.key.x + 0.25, y: bx.key.y, w: bx.key.w - 0.35, h: bx.key.h, ...T, fontSize: KEY_SIZE, color: d.text, valign: 'middle', fit: 'none' });
      }
    }
    if (logo) sl.addImage({ data: dataUrl(logo), ...fitBox(logo.size, { x: w - 1.4, y: 0.12, w: 1.1, h: 0.45 }) });
    if (s.layout !== 'title') sl.addText(`${i + 1}`, { x: w - 0.9, y: h - 0.45, w: 0.6, h: 0.3, ...T, fontSize: 10, color: d.sub, align: 'right' });
    const notes = [s.notes, s.ai ? '[AI 초안 — 담당자 검토 필요]' : '', s.needsInput ? '[근거 자료 없음 — 담당자 작성 필요]' : ''].filter(Boolean).join('\n');
    if (notes) sl.addNotes(notes);
  }
  return Buffer.from(await p.stream({ compression: true })); // 5.5-I 압축 저장(I-24)
}

// ───────── PDF ─────────
// 단어 단위로 위치를 계산해 그린다(일부 PDF 뷰어의 공백 폭 차이 방지)
// PDF 글꼴 포함 방식(I-32): Noto Sans KR의 대체 글자 기능(locl·liga·calt)을 끈다. 켜 두면 'Q1'·'0.5m'·'CO2'처럼 글자 뒤 숫자가
// 다른 모양 글자로 바뀌어 PDF에서 숫자 뒤가 벌어지고 복사·검색 때 숫자가 빠진다. 끄면 글자 폭 계산(textWidth, 글자별 기본 모양)과도 같아진다.
export const PDF_FONT_OPTS = { subset: false, features: { locl: false, liga: false, calt: false } };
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
export async function buildPdf(rec, slides, { print = false } = {}) {
  const base = PPT_DESIGNS[rec.data.design] || PPT_DESIGNS['화이트 기본'];
  const d = print ? { ...base, bg: 'FFFFFF', titleBg: '', title: '1B2B4B' } : base; // 인쇄용: 흰 바탕·제목 띠 없음
  const ratio = PPT_RATIOS[rec.data.ratio] ? rec.data.ratio : '16:9';
  const { w, h } = PPT_RATIOS[ratio]; const W = w * 72; const H = h * 72;
  const pdf = await libs().pdfLib.PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
  pdf.setTitle(rec.data.title); pdf.setProducer('Safety Intelligence'); pdf.setCreator('Safety Intelligence');
  const F = fonts();
  const reg = await pdf.embedFont(F.regular, PDF_FONT_OPTS); const bold = await pdf.embedFont(F.bold, PDF_FONT_OPTS);
  const embed = async (fileId) => { const im = fileId ? await imageData(fileId, rec).catch(() => null) : null; return im ? (im.png ? pdf.embedPng(im.buf) : pdf.embedJpg(im.buf)) : null; };
  const logo = await embed(rec.data.logoFileId); const ch = await embed(rec.data.characterFileId);
  for (const [i, s] of slides.entries()) {
    const pg = pdf.addPage([W, H]);
    pg.drawRectangle({ x: 0, y: 0, width: W, height: H, color: hex(d.bg) });
    const bx = boxesFor(ratio, s);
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
      const icon = ICONS[s.block];
      if (bx.icon && icon) {
        const ix = bx.icon.x * 72; const iy = Y(bx.icon); const iw = bx.icon.w * 72;
        if (icon.shape === 'tri') pg.drawSvgPath(`M 0 ${iw} L ${iw / 2} 0 L ${iw} ${iw} Z`, { x: ix, y: iy, color: hex(icon.color) });
        else pg.drawEllipse({ x: ix + iw / 2, y: iy - iw / 2, xScale: iw / 2, yScale: iw / 2, color: hex(icon.color) });
        const gs = 16; drawLine(pg, icon.glyph, ix + (iw - textWidth(icon.glyph, gs)) / 2, iy - iw / 2 - gs * 0.36 + (icon.shape === 'tri' ? -4 : 0), gs, bold, hex('FFFFFF'));
      }
      const danger = DANGER_BLOCKS.has(s.block);
      if (danger && bx.body && s.layout !== 'flow') pg.drawRectangle({ x: (bx.body.x - 0.14) * 72, y: H - (bx.body.y + bx.body.h - 0.05) * 72, width: 0.06 * 72, height: (bx.body.h - 0.1) * 72, color: hex('D9480F') });
      const tl = para([s.title], bx.title, DEFAULT_SIZES.title, false);
      const tbox = { ...bx.title, y: bx.title.y + Math.max(0, (bx.title.h * 72 - tl.length * DEFAULT_SIZES.title * LH) / 2) / 72 - 0.05 };
      text(tl, tbox, DEFAULT_SIZES.title, bold, hex(d.title));
      if (s.layout === 'flow' && bx.body && !s.table) {
        const steps = s.bullets.filter(Boolean).slice(0, FLOW_MAX); const fb = flowBoxes(bx.body, steps.length);
        steps.forEach((t, k) => {
          const b = fb[k]; const fz = flowFont(t, b, s.fontSize) || 12; const top = Y(b);
          pg.drawRectangle({ x: b.x * 72, y: top - b.h * 72, width: b.w * 72, height: b.h * 72, color: hex(danger ? 'FDF1EC' : d.band), borderColor: hex(danger ? 'D9480F' : d.accent), borderWidth: 1.25 });
          pg.drawEllipse({ x: (b.x + 0.33) * 72, y: top - 0.33 * 72, xScale: 0.21 * 72, yScale: 0.21 * 72, color: hex(danger ? 'D9480F' : d.accent) });
          const n = String(k + 1); drawLine(pg, n, (b.x + 0.33) * 72 - textWidth(n, 14) / 2, top - 0.33 * 72 - 5, 14, bold, hex('FFFFFF'));
          text(para([t], { ...b, w: b.w - 0.1 }, fz, false), { x: b.x + 0.05, y: b.y + 0.52, w: b.w - 0.1, h: b.h - 0.62 }, fz, reg, hex(d.text));
          if (!b.last) { const ax = (b.x + b.w + (0.45 - ARROW_W) / 2) * 72; const ay = top - (b.h / 2) * 72; pg.drawSvgPath(`M 0 4 L 12 4 L 12 0 L ${ARROW_W * 72} 11 L 12 22 L 12 18 L 0 18 Z`, { x: ax, y: ay + 11, color: hex(d.accent) }); }
        });
      } else if (s.layout === 'compare' && !s.table) {
        [[bx.head1, bx.body, s.bullets, 'B42318', 'FDF1F0'], [bx.head2, bx.body2, s.bullets2, '15803D', 'EEF7F0']].forEach(([hb, body, items, col, bg], k) => {
          pg.drawRectangle({ x: hb.x * 72, y: H - (hb.y + hb.h) * 72, width: hb.w * 72, height: hb.h * 72, color: hex(col) });
          const ht = COMPARE_HEADS[k]; drawLine(pg, ht, hb.x * 72 + (hb.w * 72 - textWidth(ht, 18)) / 2, H - (hb.y + hb.h / 2) * 72 - 6, 18, bold, hex('FFFFFF'));
          pg.drawRectangle({ x: body.x * 72, y: H - (body.y + body.h) * 72, width: body.w * 72, height: body.h * 72, color: hex(bg) });
          if (items.length) text(para(items, body, s.fontSize, true), body, s.fontSize, reg, hex(d.text), { bullet: true, indent: INDENT * 72 });
        });
      } else if (s.table && bx.body) {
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
      if (bx.image && !s.image) { // 사진·일러스트 넣을 자리
        pg.drawRectangle({ x: bx.image.x * 72, y: H - (bx.image.y + bx.image.h) * 72, width: bx.image.w * 72, height: bx.image.h * 72, color: hex('F1F5F9'), borderColor: hex('94A3B8'), borderWidth: 1, borderDashArray: [6, 4] });
        const ph = '사진·일러스트 넣을 자리'; drawLine(pg, ph, bx.image.x * 72 + (bx.image.w * 72 - textWidth(ph, 14)) / 2, H - (bx.image.y + bx.image.h / 2) * 72 - 5, 14, reg, hex('64748B'));
      }
      if (s.image && bx.image) {
        const im = await embed(s.image.fileId);
        if (im) { const sc = im.scaleToFit(bx.image.w * 72, bx.image.h * 72); pg.drawImage(im, { x: bx.image.x * 72 + (bx.image.w * 72 - sc.width) / 2, y: H - (bx.image.y * 72) - (bx.image.h * 72 - sc.height) / 2 - sc.height, width: sc.width, height: sc.height }); }
        const cap = [s.image.ai ? AI_IMAGE_LABEL : '', s.image.caption, s.image.source ? `출처: ${s.image.source}` : '', s.image.license ? `(${s.image.license})` : ''].filter(Boolean).join(' · ');
        if (cap) text(para([cap], bx.caption, 10, false), bx.caption, 10, reg, hex(d.sub));
      }
      if (bx.key) {
        pg.drawRectangle({ x: bx.key.x * 72, y: H - (bx.key.y + bx.key.h) * 72, width: bx.key.w * 72, height: bx.key.h * 72, color: hex(d.band), borderColor: hex(d.accent), borderWidth: 1 });
        pg.drawRectangle({ x: bx.key.x * 72, y: H - (bx.key.y + bx.key.h) * 72, width: 0.12 * 72, height: bx.key.h * 72, color: hex(d.accent) });
        const ky = H - (bx.key.y + bx.key.h / 2) * 72 - KEY_SIZE * 0.36; const kx = (bx.key.x + 0.25) * 72;
        drawLine(pg, '핵심', kx, ky, KEY_SIZE, bold, hex(d.accent)); const lines = wrap(s.key, KEY_SIZE, (bx.key.w - 0.45) * 72 - textWidth('핵심  ', KEY_SIZE));
        drawLine(pg, lines[0] || '', kx + textWidth('핵심  ', KEY_SIZE), ky, KEY_SIZE, bold, hex(d.text));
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
    res.json({ blocks: PPT_BLOCKS, standard: PPT_STANDARD, levels: EDU_LEVELS, fonts: PPT_FONTS, ...pptBlockDefaults(), targets: OPT.pptTargets, designs: Object.keys(PPT_DESIGNS), ratios: Object.keys(PPT_RATIOS), ai: gate, legal: PPT_LEGAL_NOTE });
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
    const meta = { title: clip(b.title, 120), target: OPT.pptTargets.includes(b.target) ? b.target : '', purpose: clip(b.purpose, 1000), audience: clip(b.audience, 200), industries: (b.industries || []).filter((x) => OPT.industries.includes(x)), durationMin: Number(b.durationMin) || null, ratio: PPT_RATIOS[b.ratio] ? b.ratio : '16:9', design: PPT_DESIGNS[b.design] ? b.design : '화이트 기본', orgName: clip(b.orgName, 60), level: EDU_LEVELS[b.level] ? b.level : levelOf(b.target), fontFace: cleanFont(b.fontFace) };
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
    res.json({ slides, issues: checkSlides(slides, rec.data.ratio, { level: rec.data.level }), estMinutes: estimateMinutes(slides), images: allFilesMeta().filter((f) => f.record_id === rec.id && /\.(png|jpe?g)$/i.test(f.original_name)).map((f) => ({ id: f.id, name: f.original_name })) });
  }));
  app.put('/api/ppts/:id/slides', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    if (!Array.isArray(req.body?.slides)) return bad(res, 'slides 배열이 필요합니다.');
    const patch = {};
    if (PPT_RATIOS[req.body.ratio]) patch.ratio = req.body.ratio;
    if (PPT_DESIGNS[req.body.design]) patch.design = req.body.design;
    for (const k of ['logoFileId', 'characterFileId']) if (k in req.body) patch[k] = Number(req.body[k]) || null;
    if (EDU_LEVELS[req.body.level]) patch.level = req.body.level;
    if ('fontFace' in req.body) patch.fontFace = cleanFont(req.body.fontFace);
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
    } else if (block === 'agenda') {
      next = { ...slides[i], ...agendaSlide(slides) }; // 현재 슬라이드 순서·제목으로 목차를 다시 만듦
    } else if (block === 'answers') {
      const q = slides.find((x) => x.block === 'quiz'); const a = q ? answersFromQuiz(q, slides) : [];
      next = { ...slides[i], bullets: a.length ? a.slice(0, 8) : [NEEDS_INPUT], needsInput: !a.length, ai: false };
    } else {
      const r = buildRuleSlides(rec.data, srcs, [block])[0];
      next = { ...r, id: slides[i].id, fontSize: slides[i].fontSize, image: slides[i].image, key: slides[i].key };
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
    const print = req.query.print === '1';
    const buf = await buildPdf(rec, await loadSlides(rec.id), { print });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(print ? fname(rec, 'pdf').replace(/\.pdf$/, '_인쇄용.pdf') : fname(rec, 'pdf'))}`);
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
    const issues = checkSlides(slides, rec.data.ratio, { level: rec.data.level });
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
