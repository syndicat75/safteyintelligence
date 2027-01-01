// 5.5-I 자막(SRT) 공통 규칙: 읽기·쓰기·검사·초안 만들기·교정 결과 합치기. AI 호출 없음.
// 원칙
// - 교정은 자막 글자만 바꾼다. 사용자가 바꾸라고 하지 않는 한 순번·타임코드(원래 문자열 그대로)는 유지한다.
// - 줄 길이·읽기 속도 기준은 사내 권장값(화면에서 조정 가능)이며 공식 기준이 아니다.
// - 숫자·법령 이름이 바뀐 교정 결과는 받아들이지 않고 원문을 유지한다(사실 변경 방지).

export const SRT_DEFAULTS = { lineChars: 18, maxLines: 2, cps: 8, minSec: 1, maxSec: 7, gapMs: 200 };
export const SRT_MAX = { chars: 300000, cues: 3000 };

const TIME_RE = /^\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})(.*)$/;
const ms = (h, m, s, f) => ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(String(f).padEnd(3, '0').slice(0, 3));
export function fmtTime(t) {
  const v = Math.max(0, Math.round(t)); const h = Math.floor(v / 3600000); const m = Math.floor(v / 60000) % 60; const s = Math.floor(v / 1000) % 60; const f = v % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(f).padStart(3, '0')}`;
}

// SRT 읽기: { cues:[{ no(표시 순번 문자열), index(정수 또는 null), time(타임코드 줄 원문), start, end, text }], errors:[{ cue, msg }], newline, bom }
export function parseSrt(input) {
  const raw = String(input ?? '');
  const bom = raw.charCodeAt(0) === 0xfeff;
  const body = bom ? raw.slice(1) : raw;
  const newline = /\r\n/.test(body) ? '\r\n' : '\n';
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const cues = []; const errors = [];
  let i = 0;
  while (i < lines.length) {
    while (i < lines.length && !lines[i].trim()) i++;
    if (i >= lines.length) break;
    const block = [];
    while (i < lines.length && lines[i].trim()) block.push(lines[i++]);
    const n = cues.length + 1;
    let k = 0; let no = ''; let index = null;
    if (/^\s*\d+\s*$/.test(block[0]) && TIME_RE.test(block[1] || '')) { no = block[0].trim(); index = Number(no); k = 1; }
    else if (TIME_RE.test(block[0])) { errors.push({ cue: n, msg: '순번 줄이 없습니다.' }); }
    else { errors.push({ cue: n, msg: `자막 형식이 아닙니다: "${block[0].slice(0, 40)}"` }); continue; }
    const m = block[k].match(TIME_RE);
    const start = ms(m[1], m[2], m[3], m[4]); const end = ms(m[5], m[6], m[7], m[8]);
    const text = block.slice(k + 1).join('\n');
    if (!text.trim()) errors.push({ cue: n, msg: '자막 글자가 비어 있습니다.' });
    if (end <= start) errors.push({ cue: n, msg: '끝 시각이 시작 시각보다 빠르거나 같습니다.' });
    cues.push({ no, index, time: block[k].trim(), start, end, text });
  }
  cues.forEach((c, j) => {
    if (c.index != null && c.index !== j + 1) errors.push({ cue: j + 1, msg: `순번이 ${j + 1}이 아니라 ${c.no}입니다(교정 시 그대로 유지).` });
    const next = cues[j + 1]; if (next && next.start < c.end) errors.push({ cue: j + 1, msg: `다음 자막(${j + 2})과 시간이 겹칩니다.` });
  });
  return { cues, errors, newline, bom };
}

// SRT 쓰기: 순번·타임코드는 원문 문자열 그대로(없던 순번만 위치로 채움), 줄바꿈 방식·BOM 유지
export function buildSrt(cues, { newline = '\n', bom = false } = {}) {
  const out = cues.map((c, j) => [c.no || String(j + 1), c.time || `${fmtTime(c.start)} --> ${fmtTime(c.end)}`, String(c.text ?? '').replace(/\r\n?/g, '\n')].join('\n')).join('\n\n');
  return (bom ? '\ufeff' : '') + `${out}\n`.replace(/\n/g, newline);
}

const visLen = (s) => [...String(s ?? '')].length;
// 검사(경고만, 자동 수정 없음): 줄 수·줄 길이·읽기 속도·표시 시간
export function checkCues(cues, opt = {}) {
  const o = { ...SRT_DEFAULTS, ...opt }; const out = [];
  cues.forEach((c, j) => {
    const lines = String(c.text || '').split('\n');
    const chars = lines.reduce((n, l) => n + visLen(l.replace(/\s+/g, '')), 0);
    const sec = (c.end - c.start) / 1000;
    if (lines.length > o.maxLines) out.push({ cue: j + 1, kind: '줄 수', msg: `${lines.length}줄(권장 ${o.maxLines}줄 이하)` });
    const long = lines.filter((l) => visLen(l) > o.lineChars);
    if (long.length) out.push({ cue: j + 1, kind: '줄 길이', msg: `한 줄 ${Math.max(...long.map(visLen))}자(권장 ${o.lineChars}자 이하)` });
    if (sec > 0 && chars / sec > o.cps) out.push({ cue: j + 1, kind: '읽기 속도', msg: `초당 ${(chars / sec).toFixed(1)}자(권장 ${o.cps}자 이하) — 표시 시간을 늘리거나 글자를 줄이세요.` });
    if (sec > 0 && sec < o.minSec * 0.7) out.push({ cue: j + 1, kind: '표시 시간', msg: `${sec.toFixed(2)}초로 짧습니다.` });
  });
  return out;
}

// 문장을 자막 단위로 나누기: 어절(공백) 단위로 자르고, 한 자막은 lineChars×maxLines 이내, 두 줄은 길이를 비슷하게
export function splitLines(text, lineChars) {
  const words = text.split(/\s+/).filter(Boolean);
  if (visLen(text) <= lineChars) return [text];
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(' '); const b = words.slice(k).join(' ');
    const score = Math.max(visLen(a), visLen(b));
    if (!best || score < best.score) best = { a, b, score };
  }
  return best ? [best.a, best.b] : [text];
}
export function chunkText(text, opt = {}) {
  const o = { ...SRT_DEFAULTS, ...opt }; const cap = o.lineChars * o.maxLines;
  const sentences = String(text || '').replace(/\s+/g, ' ').split(/(?<=[.?!。])\s+/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const s of sentences) {
    // 필요한 자막 수만큼 비슷한 길이로 나눔(마지막 자막에 한두 어절만 남지 않게)
    const k = Math.max(1, Math.ceil(visLen(s) / (cap - 2))); const target = visLen(s) / k;
    let cur = '';
    for (const w of s.split(' ')) {
      const next = cur ? `${cur} ${w}` : w;
      if (!cur || (visLen(next) <= cap - 2 && (visLen(next) <= target + 2 || out.length === k - 1))) { cur = next; continue; }
      out.push(cur); cur = w;
    }
    if (cur) out.push(cur);
  }
  // 한 어절이 너무 길면 글자 단위로 자름(드묾)
  return out.flatMap((c) => (visLen(c) <= cap ? [c] : [...c].reduce((a, ch) => { if (!a.length || visLen(a[a.length - 1]) >= cap) a.push(''); a[a.length - 1] += ch; return a; }, [])))
    .map((c) => splitLines(c, o.lineChars).join('\n'));
}

// 내레이션 원고(문단 배열) → SRT 초안. 시간은 글자 수로 추정(초안 — 실제 영상에 맞춰 조정)
export function draftSrt(paragraphs, opt = {}) {
  const o = { ...SRT_DEFAULTS, ...opt };
  let t = Math.max(0, Number(o.startMs) || 0); const cues = [];
  for (const p of paragraphs || []) {
    for (const text of chunkText(p, o)) {
      const chars = visLen(text.replace(/\s+/g, ''));
      const dur = Math.round(Math.min(o.maxSec, Math.max(o.minSec, chars / o.cps)) * 1000);
      cues.push({ no: String(cues.length + 1), start: t, end: t + dur, time: `${fmtTime(t)} --> ${fmtTime(t + dur)}`, text });
      t += dur + o.gapMs;
    }
    t += 300; // 문단(슬라이드) 사이 쉼
  }
  return cues;
}

// 규칙 기반 표기 정리(의미를 바꾸지 않는 것만): 연속 공백, 문장부호 앞 공백, 줄 끝 공백
export function tidyText(text) {
  return String(text ?? '').split('\n').map((l) => l.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,?!])/g, '$1').trim()).join('\n');
}
// 자주 틀리는 표기 후보(자동으로 바꾸지 않고 '확인 후보'로만 보여 줌)
export const SPELL_HINTS = [
  [/되요/g, '돼요'], [/몇일/g, '며칠'], [/금새/g, '금세'], [/왠만/g, '웬만'], [/희안/g, '희한'], [/일일히/g, '일일이'], [/오랫만/g, '오랜만'],
  [/역활/g, '역할'], [/할께/g, '할게'], [/어떻해/g, '어떡해'], [/설겆이/g, '설거지'], [/않되/g, '안 돼'], [/뵈요/g, '봬요'],
];
export function spellHints(cues) {
  const out = [];
  cues.forEach((c, j) => { for (const [re, to] of SPELL_HINTS) { re.lastIndex = 0; const m = String(c.text || '').match(re); if (m) out.push({ cue: j + 1, from: m[0], to }); } });
  return out;
}

const NUM_RE = /\d+(?:[.,]\d+)?/g;
const nums = (s) => (String(s || '').match(NUM_RE) || []).map((x) => x.replace(/,/g, '')).sort().join('|');
// 법령·기준 이름: 어절 끝 조사(에·을·의…)를 떼고 '…법·…시행령·…규칙·…고시·…지침·…기준'으로 끝나는 말(방법·요령 같은 일반 낱말 제외)
const LAW_END = /(?:법률|법|시행령|령|시행규칙|규칙|고시|지침|기준|훈령|예규|조례)$/;
const NOT_LAW = new Set(['법', '령', '방법', '사용법', '기법', '해법', '문법', '요법', '용법', '수법', '편법', '요령', '명령', '연령', '수령', '지령', '규칙', '지침', '기준', '고시']);
const PARTICLE = /(?:으로부터|에서는|으로는|에서|에는|으로|에게|부터|까지|이나|이며|이고|과는|와는|에|을|를|이|가|은|는|의|과|와|로|도|만|상)$/;
export const lawNames = (s) => String(s || '').split(/[\s,.()[\]「」『』"'·/]+/).map((w) => w.replace(PARTICLE, '')).filter((w) => w.length >= 2 && LAW_END.test(w) && !NOT_LAW.has(w));
const laws = (s) => lawNames(s).sort().join('|');
// 교정 결과 합치기: 같은 위치의 자막 글자만 바꾸고 순번·타임코드는 유지.
// 숫자·법령 이름이 달라졌거나 비었거나 너무 달라진(길이 2배 이상 차이) 교정은 거절하고 원문 유지.
export function applyCorrections(cues, corrected) {
  const byPos = new Map(); for (const x of corrected || []) { const p = Number(x?.i); if (Number.isInteger(p) && p >= 1 && p <= cues.length && typeof x.text === 'string') byPos.set(p, x.text); }
  const changes = []; const rejected = [];
  const next = cues.map((c, j) => {
    if (!byPos.has(j + 1)) return c;
    const t = byPos.get(j + 1).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    if (t === c.text) return c;
    const reason = !t ? '빈 결과' : nums(t) !== nums(c.text) ? '숫자가 바뀜' : laws(t) !== laws(c.text) ? '법령 이름이 바뀜'
      : (visLen(t) > visLen(c.text) * 2 + 4 || visLen(t) * 2 + 4 < visLen(c.text)) ? '내용이 크게 바뀜' : '';
    if (reason) { rejected.push({ cue: j + 1, reason, text: t }); return c; }
    changes.push({ cue: j + 1, from: c.text, to: t });
    return { ...c, text: t };
  });
  return { cues: next, changes, rejected };
}
