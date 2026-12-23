// 재해사례 정보 보완 규칙(서버·브라우저 공용, AI 호출 없음).
// 원칙: 원문에 적힌 것만 옮긴다. 여러 값이 나오면 하나로 단정하지 않고 후보로만 남긴다. 일(日)이 없으면 날짜를 만들지 않는다.

// 재해 유형 표현(한국산업안전보건공단 재해형태 이름 기준). 표현이 하나의 유형에만 맞을 때만 유형을 정한다.
export const ACC_RULES = [
  ['떨어짐', /추락|떨어짐|떨어져|떨어지/],
  ['끼임', /끼임|끼여|끼어|끼인|끼이|협착|말려|말림|말리/],
  ['부딪힘', /부딪힘|부딪혀|충돌|치여|치임/],
  ['깔림·뒤집힘', /깔림|깔려|뒤집힘|전도|넘어진\s*(장비|지게차|차량|기계)/],
  ['맞음', /맞음|맞아|낙하|비래/],
  ['무너짐', /무너짐|무너져|붕괴/],
  ['화재', /화재/], ['폭발', /폭발/], ['질식', /질식/], ['감전', /감전/],
  ['넘어짐', /넘어짐|미끄러/],
  ['절단·베임', /절단|베임/],
  ['이상온도 접촉', /고온물|이상온도/], // '화상'은 화재·폭발 결과일 때가 많아 단독 근거로 쓰지 않음,
];
// 원인·대책 부분은 다른 유형 표현(예: '추락 방지')이 섞이므로 사고 묘사 부분만 본다.
export const describedPart = (text) => String(text || '').split(/재해\s*발생\s*원인|발생\s*원인\s*[:：]|재해\s*예방\s*대책|예방\s*대책\s*[:：]|동종\s*재해|감소\s*대책/)[0];
const BURN = /화상/; const BURN_OK = ['화재', '폭발', '이상온도 접촉'];
export const accidentTypeHits = (text) => { const t = describedPart(text); return ACC_RULES.filter(([, re]) => re.test(t)).map(([k]) => k); };
// 화상이 함께 적힌 사례에서 화재·폭발·이상온도 외 유형 하나만 나오면(예: 고열 소각재 '비래'로 화상) 단정하지 않는다.
const burnConflict = (text, hits) => BURN.test(describedPart(text)) && !(hits.length === 1 && BURN_OK.includes(hits[0]));
export function accidentTypeFromText(text) {
  const hits = accidentTypeHits(text);
  return hits.length === 1 && !burnConflict(text, hits) ? hits[0] : ''; // 여러 유형이 섞이면 단정하지 않음
}
// 단정하지 않은 경우 담당자가 고를 후보 문구(유형은 '미확인' 유지)
// 제목의 재해형태: 제목(사례 요약)에 유형 표현이 1종뿐이고, 그 유형이 본문 후보(여러 유형 표현) 중 하나일 때만 쓴다.
// 작업명('절단작업')·설비명('전도기')은 결과가 아니므로 빼고, 사람이 '전도'된 경우(넘어짐/떨어짐)와 구분이 안 되는 맨 '전도'는 쓰지 않는다.
// 'SIF 고위험요인 / 본문 첫머리' 형식 제목은 사례 요약이 아니라서 쓰지 않는다.
export function accidentTypeFromTitle(title, bodyText) {
  let t = String(title || '');
  if (/\[SIF/i.test(t) || t.includes(' / ')) return '';
  t = t.replace(/\[[^\]]*\]/g, ' ').replace(/\(\d{4,6}\)\s*$/, ' ').replace(/(절단|용접|해체|철거|낙하물\s*방지)\s*작업/g, ' ').replace(/전도기/g, ' ');
  const hits = ACC_RULES.filter(([, re]) => re.test(t)).map(([k]) => k);
  if (hits.length !== 1) return '';
  if (hits[0] === '깔림·뒤집힘' && !/깔림|깔려|뒤집힘|넘어진\s*(장비|지게차|차량|기계)/.test(t)) return '';
  const body = accidentTypeHits(bodyText);
  return body.length > 1 && body.includes(hits[0]) ? hits[0] : '';
}
export function accidentTypeHint(text) {
  const hits = accidentTypeHits(text);
  if (burnConflict(text, hits)) return `원문 표현(${[...hits, '화상'].join('·')}) — 담당자 선택 필요`;
  return hits.length > 1 ? `원문에 여러 유형 표현(${hits.join('·')}) — 담당자 선택 필요` : '';
}

const pad = (n) => String(n).padStart(2, '0');
const validDate = (y, m, d) => { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; };
const Q = "['‘’`]"; // 연도 앞 따옴표('24·‘24)
const HIDE = '(?:○+|O+|ㅇ+|0{1,2}|[xX]+)'; // 가린 일자(○일·00·OO)
const FULL_RE = /(?<![\d])((?:19|20)\d{2})\s*(?:년|\.|-)\s*(\d{1,2})\s*(?:월|\.|-)\s*(\d{1,2})\s*(?:일|\.)?(?![\d])/g;
const FULL_HIDE_RE = new RegExp(`(?<![\\d])((?:19|20)\\d{2})\\s*(?:년|\\.|-)\\s*(\\d{1,2})\\s*(?:월|\\.|-)\\s*${HIDE}\\s*(?:일|\\.)?(?![\\dA-Za-z])`, 'g');
const SHORT_RE = new RegExp(`${Q}(\\d{2})\\s*\\.\\s*(\\d{1,2})\\s*\\.\\s*(\\d{1,2}|${HIDE})\\s*\\.?(?![\\d])`, 'g'); // '26.11.3. ·‘24. 7. 00.
// 두 자리 연도 + 년: 따옴표가 있거나('09년 7월) 1980~1999년(97년 2월)일 때만 — '근속 12년' 같은 기간 표현과 구분
const Y2_RE = new RegExp(`(?<![\\d.])(${Q})?(\\d{2})\\s*년\\s*(\\d{1,2})\\s*월(?:\\s*(\\d{1,2}|${HIDE})\\s*일)?`, 'g');
const YM_RE = /(?<![\d])((?:19|20)\d{2})\s*(?:년|\.)\s*(\d{1,2})\s*월(?!\s*\d{1,2}\s*일)/g;
const y2 = (yy) => (+yy >= 50 ? 1900 : 2000) + +yy;

// 원문에서 발생 시점: 서로 다른 완전한 날짜가 정확히 1개면 date, 아니면 연·월이 1개면 month. notAfter(YYYY-MM-DD) 이후 날짜는 버림.
// 일자를 가린 표기('2024. 10. 00.', '97년 2월 ○일', '2009.2.○○')는 연·월만 쓴다. 연도만 있는 표기('1999년 ○월 ○일')는 쓰지 않는다.
export function occurredFromText(text, { notAfter = '' } = {}) {
  const t = String(text || '');
  const limit = notAfter || '9999-12-31';
  const dates = new Set(); const months = new Set();
  // 날짜 바로 뒤가 '자료 공개·발간·배포' 등이면 발생 시점이 아니라 게시 시점이므로 쓰지 않는다
  const PUB = /^[^.\n]{0,25}?(공개|발간|발행|배포|게시|소식지|뉴스레터)/;
  const isPub = (m) => PUB.test(t.slice(m.index + m[0].length, m.index + m[0].length + 30));
  const each = (re, fn) => { for (const m of t.matchAll(re)) if (!isPub(m)) fn(m); };
  const addD = (y, mo, d) => { if (validDate(y, mo, d)) dates.add(`${y}-${pad(mo)}-${pad(d)}`); else if (mo >= 1 && mo <= 12) months.add(`${y}-${pad(mo)}`); };
  const addM = (y, mo) => { if (mo >= 1 && mo <= 12) months.add(`${y}-${pad(mo)}`); };
  each(FULL_RE, (m) => addD(+m[1], +m[2], +m[3]));
  each(FULL_HIDE_RE, (m) => addM(+m[1], +m[2]));
  each(SHORT_RE, (m) => { if (/^\d+$/.test(m[3])) addD(2000 + +m[1], +m[2], +m[3]); else addM(2000 + +m[1], +m[2]); });
  each(Y2_RE, (m) => {
    const y = y2(m[2]); if (!m[1] && !(y >= 1980 && y <= 1999)) return;
    if (m[4] && /^\d+$/.test(m[4])) addD(y, +m[3], +m[4]); else addM(y, +m[3]);
  });
  const okDates = [...dates].filter((x) => x <= limit);
  if (okDates.length === 1) return { date: okDates[0], month: '', basis: '원문 날짜' };
  if (okDates.length > 1) return { date: '', month: '', basis: `원문에 날짜 ${okDates.length}개 — 단정하지 않음` };
  each(YM_RE, (m) => addM(+m[1], +m[2]));
  const okMonths = [...months].filter((x) => x <= limit.slice(0, 7));
  if (okMonths.length === 1) return { date: '', month: okMonths[0], basis: '원문 연·월(일자 미상)' };
  return { date: '', month: '', basis: okMonths.length > 1 ? `원문에 연·월 ${okMonths.length}개 — 단정하지 않음` : '원문에 발생 시점 없음' };
}

// 공단 재해사례 제목 끝 사례번호 '(200909)'·'(0901)' = 발생 연·월(본문 날짜가 있는 사례 12건 모두 일치 확인). 본문에 시점이 없을 때만 쓴다.
export function occurredFromTitleCode(title, { notAfter = '' } = {}) {
  const m = String(title || '').match(/\((?:((?:19|20)\d{2})|(\d{2}))(\d{2})\)\s*$/);
  if (!m) return '';
  const y = m[1] ? +m[1] : y2(m[2]); const mo = +m[3];
  if (mo < 1 || mo > 12) return '';
  const v = `${y}-${pad(mo)}`;
  return notAfter && v > notAfter.slice(0, 7) ? '' : v;
}

// 보완 미리보기 요약(서버가 만든 변경 목록 → 화면 표시용 집계)
export function fillSummary(items = []) {
  const s = { records: items.length, occurredAt: 0, occurredMonth: 0, accidentType: 0, hint: 0, other: 0 };
  for (const it of items) for (const c of it.changes || []) {
    if (c.field === 'occurredAt') s.occurredAt++; else if (c.field === 'occurredMonth') s.occurredMonth++; else if (c.field === 'accidentType') s.accidentType++; else if (c.field === 'accidentTypeHint') s.hint++; else s.other++;
  }
  return s;
}

// 사례 1건의 보완 내용: 비어 있거나 '미확인'인 항목만 채운다(담당자가 입력한 값은 바꾸지 않음).
// data: incident.data, extraText: 연결된 수집 원문(있으면), today: YYYY-MM-DD
export const FILL_FIELDS = ['occurredAt', 'occurredMonth', 'accidentType', 'accidentTypeHint'];
const emptyish = (v) => v === undefined || v === null || v === '' || v === '미확인';
export function fillPatch(data = {}, extraText = '', { today = '' } = {}) {
  // 사례 자체의 제목·개요·경위를 먼저 보고, 거기에 표현이 전혀 없을 때만 연결된 수집 원문(대책·요인 등 포함)을 본다.
  const own = [data.title, data.overview, data.sequence].filter(Boolean).join('\n');
  const all = [own, extraText].filter(Boolean).join('\n');
  const patch = {}; const basis = {};
  if (!data.occurredAt) {
    const notAfter = String(data.disclosedAt || today || '').slice(0, 10);
    let o = occurredFromText(own, { notAfter });
    if (!o.date && !o.month && /없음/.test(o.basis)) o = occurredFromText(all, { notAfter });
    const code = !o.date && !o.month && /없음/.test(o.basis) ? occurredFromTitleCode(data.title, { notAfter }) : '';
    if (o.date) { patch.occurredAt = o.date; basis.occurredAt = o.basis; }
    else if (o.month && !data.occurredMonth) { patch.occurredMonth = o.month; basis.occurredMonth = o.basis; }
    else if (code && !data.occurredMonth) { patch.occurredMonth = code; basis.occurredMonth = '제목 사례번호(연·월)'; }
  }
  if (emptyish(data.accidentType)) {
    const text = accidentTypeHits(own).length ? own : all;
    const t = accidentTypeFromText(text);
    const tt = t ? '' : accidentTypeFromTitle(data.title, text);
    if (t) { patch.accidentType = t; basis.accidentType = '원문 재해형태 표현 1종'; }
    else if (tt) { patch.accidentType = tt; basis.accidentType = '제목의 재해형태(본문 후보 중 1종)'; }
    else { const h = accidentTypeHint(text); if (h && h !== data.accidentTypeHint) { patch.accidentTypeHint = h; basis.accidentTypeHint = '후보만 기록(유형은 미확인 유지)'; } }
  }
  return { patch, basis };
}
