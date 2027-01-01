// 5.5-I 교육자료 보조 기능: 강사용 발표 대본(Word)·영상 내레이션 원고·자막(SRT) 초안·기존 SRT 검사/교정·문장 하나 다듬기
// - 대본·내레이션·SRT 초안은 규칙으로 만든다(슬라이드에 있는 문장만 사용, AI 호출 없음).
// - SRT 교정: 규칙 정리(공백·문장부호)는 항상, AI 교정(맞춤법·문맥)은 요청 시만. 순번·타임코드는 원래 문자열 그대로 유지하고,
//   숫자·법령 이름이 바뀐 교정은 받아들이지 않는다. 순번 다시 매기기는 사용자가 고른 경우만.
// - 문장 하나 다듬기(AI): 정해진 방식(쉽게·짧게…)만 받고, 원래 문장에 없는 숫자·조문·법령 이름이 들어가면 버린다. 저장은 화면에서 사용자가 한다.
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import { getRecord } from './store.js';
import { canSee } from './access.js';
import { aiJson, aiGate, AI_RULES } from './ai3.js';
import { loadSlides, artNums } from './ppt.js';
import { BLOCK_LABEL, MIN_PER_SLIDE, PPT_LEGAL_NOTE, clip } from '../shared/ppt.js';
import { scriptOf, narrationOf, levelOf, EDU_LEVELS } from '../shared/eduScript.js';
import { quizFromSlides } from '../shared/eduHandout.js';
import { parseSrt, buildSrt, checkCues, spellHints, tidyText, applyCorrections, draftSrt, splitLines, SRT_DEFAULTS, SRT_MAX } from '../shared/srt.js';
import { numberProblem, numbersIn } from '../shared/evidence.js';
import { unknownLaws } from '../shared/citeCheck.js';

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const FONT = 'Noto Sans KR';
const run = (text, o = {}) => new TextRun({ text: String(text ?? ''), font: FONT, ...o });
const para = (text, o = {}) => new Paragraph({ children: [run(text, o.run)], ...o.p });
const fname = (rec, suffix, ext) => `${String(rec.data.title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}_${suffix}.${ext}`;
const attach = (res, name, type) => { res.setHeader('Content-Type', type); res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`); };
const levelOfRec = (rec) => (EDU_LEVELS[rec.data.level] ? rec.data.level : levelOf(rec.data.target));

// 슬라이드 → 대본·내레이션(화면 미리보기와 파일이 같은 값을 쓴다)
export function eduKit(rec, slides) {
  const level = levelOfRec(rec);
  const script = slides.map((s, i) => ({ no: i + 1, id: s.id, title: s.title, block: BLOCK_LABEL[s.block] || '직접 추가', key: s.key || '', text: scriptOf(s, { level }), notes: String(s.notes || '').replace(PPT_LEGAL_NOTE, '').trim(), ai: !!s.ai, needsInput: !!s.needsInput }));
  const narration = slides.map((s, i) => ({ no: i + 1, id: s.id, title: s.title, text: narrationOf(s) })).filter((x) => x.text);
  const cues = draftSrt(narration.map((x) => x.text));
  return { level, script, narration, cues, srt: buildSrt(cues, { newline: '\r\n' }), checks: checkCues(cues), quiz: quizFromSlides(slides) };
}

async function scriptDocx(rec, kit) {
  const d = rec.data;
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [run(`${d.title} — 강사용 발표 대본(초안)`)] }),
    para(`교육 대상: ${d.target || '-'}${d.audience ? ` (${d.audience})` : ''} · 난이도: ${kit.level} · 슬라이드 ${kit.script.length}장 · 예상 소요 약 ${Math.round(kit.script.filter((x) => x.no > 1).length * MIN_PER_SLIDE)}분${d.durationMin ? ` / 교육시간 ${d.durationMin}분` : ''}`, { run: { size: 20 } }),
    para('※ 슬라이드에 있는 문장으로 자동 작성한 초안입니다. 슬라이드에 없는 사실·수치·조문은 넣지 않았습니다. 발표 전에 담당자가 다듬으세요.', { run: { size: 18, color: '7A4B00' } }),
    para(`※ ${PPT_LEGAL_NOTE}`, { run: { size: 18, color: '7A4B00' } }),
  ];
  for (const x of kit.script) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [run(`${x.no}. ${x.title || x.block}`)] }));
    if (x.key) children.push(para(`핵심 메시지: ${x.key}`, { run: { bold: true } }));
    if (x.ai || x.needsInput) children.push(para([x.ai ? '[AI 초안 — 담당자 검토 필요]' : '', x.needsInput ? '[근거 자료 없음 — 담당자 작성 필요]' : ''].filter(Boolean).join(' '), { run: { size: 18, color: 'B42318' } }));
    for (const line of x.text.split('\n')) children.push(para(line));
    if (x.notes) { children.push(para('발표자 메모', { run: { bold: true, size: 18, color: '5A6478' } })); for (const line of x.notes.split('\n')) children.push(para(line, { run: { size: 18, color: '5A6478' } })); }
  }
  if (kit.quiz.items.length) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [run('평가문제 정답(강사용)')] }));
    for (const q of kit.quiz.items) children.push(para(`${q.no}. ${q.q} — 정답: ${q.answer} (${q.from})`));
    children.push(para(kit.quiz.note, { run: { size: 18, color: '5A6478' } }));
  }
  children.push(para('교육 실시 기록(일시·대상자·교육시간·서명)은 별도 양식으로 작성·보관합니다. 이 대본은 참석·이수 기록이 아닙니다.', { run: { size: 18, color: '5A6478' } }));
  return Packer.toBuffer(new Document({ creator: 'Safety Intelligence', title: `${d.title} 강사용 발표 대본`, sections: [{ children }] }));
}

const narrationTxt = (rec, kit) => `\ufeff${rec.data.title} — 교육영상 내레이션 원고(초안)\r\n※ 슬라이드 문장으로 만든 초안입니다. 녹음 전에 담당자가 다듬으세요.\r\n\r\n${kit.narration.map((x) => `[슬라이드 ${x.no}] ${x.title}\r\n${x.text}`).join('\r\n\r\n')}\r\n`;

// ───────── SRT 교정 ─────────
const SRT_AI_SYSTEM = `당신은 한국어 교육영상 자막 교정 도우미입니다.
${AI_RULES}
- 맞춤법·띄어쓰기·문맥상 어색한 표현만 고칩니다. 뜻·숫자·단위·법령 이름·고유명사·전문용어는 바꾸지 않습니다.
- 자막을 합치거나 나누지 말고, 받은 번호마다 하나씩 돌려줍니다. 고칠 것이 없으면 원문 그대로 돌려줍니다.
- 한 자막 안의 줄 나눔은 ' | '로 표시되어 있습니다. 줄 나눔 위치는 되도록 유지합니다.`;
const AI_CHUNK_CHARS = 5000;

function srtInput(body) {
  const text = String(body?.text ?? '');
  if (!text.trim()) return { error: 'SRT 내용이 비어 있습니다. 파일을 고르거나 붙여 넣으세요.' };
  if (text.length > SRT_MAX.chars) return { error: `SRT가 너무 깁니다(${SRT_MAX.chars.toLocaleString()}자 이하).` };
  const p = parseSrt(text);
  if (!p.cues.length) return { error: '자막(순번·타임코드·글자)을 찾지 못했습니다. SRT 형식인지 확인하세요.' };
  if (p.cues.length > SRT_MAX.cues) return { error: `자막이 너무 많습니다(${SRT_MAX.cues}개 이하).` };
  const opt = {}; for (const k of ['lineChars', 'maxLines', 'cps']) { const v = Number(body?.opt?.[k]); if (v > 0 && v < 100) opt[k] = v; }
  return { p, opt };
}
const view = (cues) => cues.map((c, j) => ({ i: j + 1, no: c.no, time: c.time, text: c.text }));

export function registerEduRoutes(app, { wrap, requireEditor }) {
  const getPpt = (req, res) => { const r = getRecord(req.params.id); if (!r || r.type !== 'ppt' || r.deletedAt || !canSee(req.user, r)) { bad(res, 'PPT 자료를 찾을 수 없습니다.', 404); return null; } return r; };

  // 화면 미리보기: 대본·내레이션·SRT 초안
  app.get('/api/ppts/:id/edukit', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const kit = eduKit(rec, await loadSlides(rec.id));
    res.json({ level: kit.level, script: kit.script, narration: kit.narration, cues: view(kit.cues), srt: kit.srt, checks: kit.checks, quiz: kit.quiz, note: '슬라이드 문장으로 만든 초안입니다(AI 사용 안 함). 자막 시간은 글자 수로 추정한 값이라 실제 영상에 맞춰 조정해야 합니다.' });
  }));
  app.get('/api/ppts/:id/script', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const buf = await scriptDocx(rec, eduKit(rec, await loadSlides(rec.id)));
    attach(res, fname(rec, '강사용_발표대본', 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); res.end(buf);
  }));
  app.get('/api/ppts/:id/narration', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    attach(res, fname(rec, '내레이션_원고', 'txt'), 'text/plain; charset=utf-8'); res.end(narrationTxt(rec, eduKit(rec, await loadSlides(rec.id))));
  }));
  app.get('/api/ppts/:id/srt', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    attach(res, fname(rec, '자막_초안', 'srt'), 'application/x-subrip; charset=utf-8'); res.end(eduKit(rec, await loadSlides(rec.id)).srt);
  }));

  app.get('/api/srt/config', requireEditor, wrap(async (req, res) => res.json({ ai: await aiGate('srt'), defaults: SRT_DEFAULTS, max: SRT_MAX })));
  // 기존 SRT 검사(규칙, AI 없음)
  app.post('/api/srt/check', requireEditor, wrap(async (req, res) => {
    const x = srtInput(req.body); if (x.error) return bad(res, x.error);
    res.json({ cues: view(x.p.cues), errors: x.p.errors, checks: checkCues(x.p.cues, x.opt), hints: spellHints(x.p.cues), defaults: SRT_DEFAULTS, newline: x.p.newline === '\r\n' ? 'CRLF' : 'LF', bom: x.p.bom });
  }));
  // SRT 교정: 규칙 정리 + (선택) AI 맞춤법·문맥 교정. 순번·타임코드 유지.
  app.post('/api/srt/correct', requireEditor, wrap(async (req, res) => {
    const x = srtInput(req.body); if (x.error) return bad(res, x.error);
    const orig = x.p.cues;
    // 1) 규칙 정리(의미를 바꾸지 않는 공백·문장부호)
    const ruled = applyCorrections(orig, orig.map((c, j) => ({ i: j + 1, text: tidyText(c.text) })));
    let cur = ruled.cues; const changes = ruled.changes.map((c) => ({ ...c, by: '규칙' })); const rejected = [...ruled.rejected];
    let ai = null;
    if (req.body?.ai) {
      const from = Math.max(1, Math.min(cur.length, Number(req.body.from) || 1));
      const lines = []; let size = 0; let to = from - 1;
      for (let j = from - 1; j < cur.length; j++) { const l = `[${j + 1}] ${cur[j].text.replace(/\n/g, ' | ')}`; if (lines.length && size + l.length > AI_CHUNK_CHARS) break; lines.push(l); size += l.length + 1; to = j + 1; }
      const r = await aiJson({ kind: 'srt', system: SRT_AI_SYSTEM, input: `<자막>\n${lines.join('\n')}\n</자막>`, schema: '{"items":[{"i":자막 번호,"text":"교정한 자막(줄 나눔은 | )"}]}' });
      const items = (Array.isArray(r.data?.items) ? r.data.items : []).filter((it) => Number(it?.i) >= from && Number(it?.i) <= to).map((it) => {
        let t = String(it.text ?? '').split('|').map((s) => s.trim()).filter(Boolean).join('\n');
        const before = cur[Number(it.i) - 1].text;
        if (!t.includes('\n') && before.split('\n').length === 2) t = splitLines(t, Math.max(...before.split('\n').map((l) => [...l].length))).join('\n'); // 두 줄 자막의 줄 나눔을 지운 경우 다시 두 줄로
        return { i: Number(it.i), text: clip(t, 400) };
      });
      const ar = applyCorrections(cur, items);
      cur = ar.cues; changes.push(...ar.changes.map((c) => ({ ...c, by: 'AI' }))); rejected.push(...ar.rejected.map((c) => ({ ...c, by: 'AI' })));
      ai = { used: true, cached: !!r.cached, from, to, total: cur.length, next: to < cur.length ? to + 1 : null };
    }
    // 2) 순번 다시 매기기: 사용자가 고른 경우만(타임코드는 바꾸지 않음)
    const renumber = req.body?.renumber === true;
    const outCues = renumber ? cur.map((c, j) => ({ ...c, no: String(j + 1) })) : cur;
    // 같은 자막의 규칙+AI 변경은 하나로 합쳐 보여 줌(원문 → 최종)
    const merged = [...new Map(changes.map((c) => [c.cue, c])).values()].map((c) => ({ cue: c.cue, from: orig[c.cue - 1].text, to: outCues[c.cue - 1].text, by: changes.filter((y) => y.cue === c.cue).map((y) => y.by).join('+') })).filter((c) => c.from !== c.to).sort((a, b) => a.cue - b.cue);
    res.json({
      srt: buildSrt(outCues, { newline: x.p.newline, bom: x.p.bom }), cues: view(outCues), original: view(orig), changes: merged, rejected, ai, renumbered: renumber,
      kept: { numbering: !renumber, timecodes: true }, errors: x.p.errors, checks: checkCues(outCues, x.opt), hints: spellHints(outCues),
      note: renumber ? '요청에 따라 순번을 1부터 다시 매겼습니다. 타임코드는 그대로입니다.' : '순번과 타임코드는 원래 파일 그대로입니다. 자막 글자만 바뀌었습니다.',
    });
  }));

  // 문장 하나 다듬기(AI): 결과는 저장하지 않고 화면에 후보로 돌려준다
  const STYLES = {
    쉽게: '근로자가 바로 이해할 수 있게 쉬운 말로 바꿉니다.',
    짧게: '뜻은 그대로 두고 더 짧게(40자 안팎) 줄입니다.',
    '현장 말투': '현장에서 말하듯 자연스러운 말투로 바꿉니다.',
    '외국인 근로자용': '외국인 근로자도 이해하도록 아주 쉬운 낱말과 짧은 문장으로 바꿉니다.',
    맞춤법: '맞춤법·띄어쓰기만 고칩니다.',
  };
  app.get('/api/ppt/sentence-styles', requireEditor, (req, res) => res.json({ styles: Object.keys(STYLES) }));
  app.post('/api/ppts/:id/slides/:sid/sentence', requireEditor, wrap(async (req, res) => {
    const rec = getPpt(req, res); if (!rec) return;
    const b = req.body || {};
    if (!STYLES[b.style]) return bad(res, `다듬는 방식을 고르세요(${Object.keys(STYLES).join('·')}).`);
    const slides = await loadSlides(rec.id); const s = slides.find((x) => x.id === req.params.sid);
    if (!s) return bad(res, '슬라이드를 찾을 수 없습니다. 먼저 저장하세요.', 404);
    const field = ['bullets', 'bullets2', 'title', 'key'].includes(b.field) ? b.field : 'bullets';
    const original = Array.isArray(s[field]) ? s[field][Number(b.index)] : s[field];
    const given = clip(b.text, 300);
    const text = given || original;
    if (!text || !String(text).trim()) return bad(res, '다듬을 문장이 없습니다.');
    if (given && given !== original) return bad(res, '저장된 문장과 다릅니다. 먼저 저장한 뒤 다듬으세요.', 409);
    const level = levelOfRec(rec);
    const r = await aiJson({
      kind: 'slide',
      system: `당신은 사업장 안전보건교육 슬라이드의 문장 하나를 다듬는 도우미입니다.\n${AI_RULES}\n- ${STYLES[b.style]}\n- 교육 대상: ${rec.data.target || '미지정'}(난이도 ${level}).\n- 원래 문장에 없는 숫자·조문·법령 이름·사실을 더하지 않습니다. 문장 하나만 돌려줍니다.`,
      input: `<문장>\n${text}\n</문장>`,
      schema: '{"text":"다듬은 문장"}',
    });
    const out = clip(String(r.data?.text || '').replace(/\s*\n\s*/g, ' '), 300);
    if (!out) return bad(res, 'AI가 문장을 돌려주지 않았습니다. 원래 문장을 유지합니다.', 422);
    const digits = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map((d) => d.replace(/,/g, ''));
    const reason = artNums(out).some((n) => !artNums(text).includes(n)) ? '원래 문장에 없는 조문 번호'
      : (digits(out).some((d) => !digits(text).includes(d)) || numberProblem(out, numbersIn(text))) ? '원래 문장에 없는 숫자'
        : unknownLaws(out, text).length ? '원래 문장에 없는 법령 이름' : '';
    if (reason) return bad(res, `다듬은 문장에 ${reason}가 들어가 반영하지 않았습니다. 원래 문장을 유지합니다.`, 422);
    res.json({ field, index: Number(b.index) || 0, original: text, text: out, style: b.style, cached: !!r.cached, note: 'AI 초안입니다. 적용하면 슬라이드에 반영되고, 저장해야 파일에 들어갑니다.' });
  }));
}
