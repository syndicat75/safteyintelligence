// 5.5-L 문서 검토·교정 — 규칙 기반 검사(AI 없이 동작). 서버·화면 공용.
// 원칙: 문서에 실제로 있는 글을 '원본'으로 보여 주고, 확인할 수 없는 것은 단정하지 않는다('가능성'·'확인 필요').
// 자동으로 바꿀 수 있는 항목만 fix(찾을 글 → 바꿀 글)를 가진다. 나머지는 담당자가 직접 고친다.
import { SPELL_HINTS, lawNames } from './srt.js';

export const DOC_TYPES = ['위험성평가서', '위험성평가 개요', '안전보건관리규정', '안전보건교육 PPT', '점검 체크리스트', '업무보고서', '실시계획서', '근로자 참여기록표', '인정심사 준비서류', '안전보건 홍보물', '교육영상 자막', '기타'];
export const SEVERITY = ['높음', '보통', '낮음'];

// 문서 종류별 필수항목(낱말이 하나도 없으면 '누락 가능성')
const REQUIRED = {
  '위험성평가서': [['작업(공정)', /작업|공정/], ['유해·위험요인', /위험\s*요인|유해\s*[·ㆍ]?\s*위험/], ['위험성(빈도·강도 또는 수준)', /위험성|빈도|강도|중대성|가능성/], ['감소대책', /감소\s*대책|개선\s*대책|대책/], ['담당자', /담당/], ['개선 예정·완료일', /예정일|완료일|기한|일자/], ['근로자 참여', /근로자|참여/]],
  '위험성평가 개요': [['목적', /목적/], ['평가 대상', /대상/], ['실시 시기', /시기|일정|기간/], ['평가 방법', /방법|절차/], ['담당자', /담당|책임/], ['근로자 참여', /근로자|참여/]],
  '안전보건관리규정': [['목적', /목적/], ['적용 범위', /적용\s*범위/], ['안전보건 조직·직무', /조직|직무/], ['안전보건교육', /교육/], ['작업장 안전·보건 관리', /작업장|안전\s*관리|보건\s*관리/], ['사고 조사·대책', /사고|재해/], ['위험성평가', /위험성\s*평가/]],
  '안전보건교육 PPT': [['교육 목표', /목표/], ['위험요인', /위험/], ['예방 수칙', /수칙|예방/], ['비상 대응', /비상|응급|대응/]],
  '점검 체크리스트': [['점검일', /점검\s*일|일자|날짜/], ['점검자', /점검자|확인자|담당/], ['점검 결과', /결과|적합|양호|○|×|이상/], ['조치 사항', /조치|개선/]],
  '업무보고서': [['보고 기간', /기간|\d{4}\s*[.\-년]/], ['주요 내용', /요약|현황|실적|내용/], ['향후 계획', /계획|예정/]],
  '실시계획서': [['목적', /목적/], ['대상', /대상/], ['일정', /일정|기간|시기/], ['방법', /방법|절차/], ['담당', /담당|책임|조직/]],
  '근로자 참여기록표': [['일시', /일시|일자|날짜/], ['장소', /장소/], ['참석자', /참석|참여/], ['서명', /서명|확인/], ['의견', /의견|건의/]],
  '인정심사 준비서류': [['사업장', /사업장|회사|사명/], ['위험성평가 실시', /위험성\s*평가/], ['근로자 참여', /근로자|참여/], ['교육', /교육/], ['개선 조치', /개선|조치/]],
  '안전보건 홍보물': [['전달 내용', /안전|수칙|금지|주의/]],
};
// 표기: [찾기, 바꿀 말, 설명]
const EXTRA_SPELL = [
  [/됬/g, '됐', "'되었'의 준말은 '됐'"], [/됌/g, '됨', "'되다'의 명사형은 '됨'"], [/할수(?=\s?[있없])/g, '할 수', '의존 명사 \'수\'는 띄어 씀'], [/수있/g, '수 있', '의존 명사 \'수\'는 띄어 씀'], [/수없(?=[다는어음])/g, '수 없', '의존 명사 \'수\'는 띄어 씀'],
  [/갯수/g, '개수', "표준어는 '개수'"], [/댓가/g, '대가', "표준어는 '대가'"], [/계시판/g, '게시판', '오탈자'], [/메뉴얼/g, '매뉴얼', '외래어 표기'], [/컨테이너벨트|콘베이어/g, '컨베이어', '외래어 표기(컨베이어)'],
];
const TERMS = [
  [/위험성 평가/g, '위험성평가', "산업안전보건법령에서는 '위험성평가'로 붙여 씀"],
  [/안전 보건 교육/g, '안전보건교육', "법령 용어는 '안전보건교육'"],
  [/산재 ?사고/g, '산업재해', "'산재사고'보다 '산업재해'가 정확한 표현"],
];
// 뜻이 분명하지 않은 표현(바꾸지 않고 알림만)
const VAGUE = [[/(?<![가-힣])등등(?![가-힣])/g, "'등등'은 '등'으로 쓰는 것이 간결함"], [/수시로 점검|주기적으로 (?:점검|확인)/g, '점검 주기(예: 매일·주 1회)를 적어야 이행 여부를 확인할 수 있음'], [/철저(?:히|를 기)/g, "'철저'만으로는 확인할 수 없음 — 무엇을 어떻게 하는지 적기"]];

const clip = (s, n = 300) => String(s ?? '').trim().slice(0, n);
const around = (text, i, len) => { const a = Math.max(0, text.lastIndexOf('\n', i) + 1); let b = text.indexOf('\n', i + len); if (b < 0) b = text.length; const line = text.slice(a, b); if (line.length <= 160) return line.trim(); const s = Math.max(0, i - a - 60); return `…${line.slice(s, s + 150).trim()}…`; };

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
function dateParts(y, m, d) { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null; }
const DATE_RE = /(20\d{2})\s*(?:[.\-/]|년)\s*(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})\s*일?\.?\s*(?:\(([일월화수목금토])\))?/g;
const num = (s) => Number(String(s).replace(/,/g, ''));

function textChecks(unit, add) {
  const t = unit.text; const loc = unit.loc || '';
  const hit = (re, fn) => { re.lastIndex = 0; let m; let n = 0; while ((m = re.exec(t)) && n++ < 20) fn(m); };
  for (const [re, to] of SPELL_HINTS) hit(re, (m) => add({ category: '맞춤법·띄어쓰기', severity: '낮음', loc, original: around(t, m.index, m[0].length), issue: `'${m[0]}' 표기`, suggestion: `'${to}'`, reason: '자주 틀리는 표기', fix: { find: m[0], replace: to } }));
  for (const [re, to, why] of EXTRA_SPELL) hit(re, (m) => add({ category: '맞춤법·띄어쓰기', severity: '낮음', loc, original: around(t, m.index, m[0].length), issue: `'${m[0]}' 표기`, suggestion: `'${to}'`, reason: why, fix: { find: m[0], replace: to } }));
  for (const [re, to, why] of TERMS) hit(re, (m) => add({ category: '전문용어', severity: '낮음', loc, original: around(t, m.index, m[0].length), issue: `용어 '${m[0]}'`, suggestion: `'${to}'`, reason: why, fix: { find: m[0], replace: to } }));
  hit(/(?<![가-힣])([가-힣]{2,})[ \t]+\1(?![가-힣])/g, (m) => add({ category: '문맥과 표현', severity: '낮음', loc, original: around(t, m.index, m[0].length), issue: `같은 낱말 반복 '${m[0]}'`, suggestion: `'${m[1]}'`, reason: '낱말이 두 번 이어짐', fix: { find: m[0], replace: m[1] } }));
  hit(/(?<![가-힣])(및|또는|그리고)[ \t]+\1(?![가-힣])/g, (m) => add({ category: '문맥과 표현', severity: '낮음', loc, original: around(t, m.index, m[0].length), issue: `접속어 반복 '${m[0]}'`, suggestion: `'${m[1]}'`, reason: '낱말이 두 번 이어짐', fix: { find: m[0], replace: m[1] } }));
  for (const [re, why] of VAGUE) hit(re, (m) => add({ category: '문맥과 표현', severity: '낮음', loc, original: around(t, m.index, m[0].length), issue: `모호한 표현 '${m[0]}'`, suggestion: '구체적으로 고쳐 쓰기', reason: why }));
  // 날짜: 없는 날짜, 요일 불일치, 기간 앞뒤
  const dates = [];
  hit(DATE_RE, (m) => {
    const dt = dateParts(+m[1], +m[2], +m[3]);
    if (!dt) { add({ category: '날짜 오류', severity: '높음', loc, original: around(t, m.index, m[0].length), issue: `달력에 없는 날짜 '${m[0].trim()}'`, suggestion: '날짜 확인', reason: '해당 월에 없는 일자' }); return; }
    if (m[4] && WEEKDAY[dt.getUTCDay()] !== m[4]) add({ category: '날짜 오류', severity: '보통', loc, original: around(t, m.index, m[0].length), issue: `요일 불일치 '${m[0].trim()}'`, suggestion: `(${WEEKDAY[dt.getUTCDay()]})`, reason: '달력의 요일과 다름', fix: { find: m[0].trimEnd(), replace: m[0].trimEnd().replace(`(${m[4]})`, `(${WEEKDAY[dt.getUTCDay()]})`) } });
    dates.push({ at: m.index, end: m.index + m[0].length, dt, raw: m[0].trim() });
  });
  for (let i = 0; i + 1 < dates.length; i++) {
    if (/^\s*[~∼～]\s*$/.test(t.slice(dates[i].end, dates[i + 1].at)) && dates[i + 1].dt < dates[i].dt) add({ category: '날짜 오류', severity: '높음', loc, original: around(t, dates[i].at, dates[i].raw.length), issue: '기간의 끝이 시작보다 빠름', suggestion: '시작·끝 날짜 확인', reason: `${dates[i].raw} ~ ${dates[i + 1].raw}` });
  }
  // 계산: a × b = c, a + b = c (등호가 있는 식만)
  hit(/(?<![\d.,])(\d[\d,]*(?:\.\d+)?)\s*([×xX*＋+])\s*(\d[\d,]*(?:\.\d+)?)\s*=\s*(\d[\d,]*(?:\.\d+)?)/g, (m) => {
    const [a, op, b, c] = [num(m[1]), m[2], num(m[3]), num(m[4])];
    const r = /[+＋]/.test(op) ? a + b : a * b;
    if (Math.abs(r - c) > 1e-9) add({ category: '계산 오류', severity: '높음', loc, original: around(t, m.index, m[0].length), issue: `계산값이 다름 '${m[0]}'`, suggestion: `= ${Math.round(r * 1000) / 1000}`, reason: '식을 다시 계산한 값과 다름(단위·반올림 확인)' });
  });
}

// 위험성 = 빈도 × 강도 표(엑셀처럼 ' | '로 나뉜 행): 머리행에서 열 위치를 찾아 곱을 확인
function riskTableChecks(units, add) {
  let cols = null;
  for (const u of units) {
    const cells = u.text.split('|').map((x) => x.trim());
    if (cells.length < 3) { continue; }
    const f = cells.findIndex((c) => /^(빈도|가능성)/.test(c)); const s = cells.findIndex((c) => /^(강도|중대성)/.test(c)); const r = cells.findIndex((c) => /^위험성(\s*\(.*\))?$|^위험성 ?(점수|값)/.test(c));
    if (f >= 0 && s >= 0 && r >= 0) { cols = { f, s, r, n: cells.length }; continue; }
    if (!cols || cells.length !== cols.n) continue;
    const [a, b, c] = [cells[cols.f], cells[cols.s], cells[cols.r]].map((x) => (/^\d+$/.test(x) ? Number(x) : null));
    if (a !== null && b !== null && c !== null && a * b !== c) add({ category: '계산 오류', severity: '높음', loc: u.loc || '', original: clip(u.text, 160), issue: `위험성 값이 빈도×강도와 다름(${a}×${b}≠${c})`, suggestion: `위험성 ${a * b}`, reason: '곱셈 방식이 아니면(행렬표 등) 이 항목은 무시' });
  }
}

function duplicateChecks(units, add) {
  const seen = new Map();
  for (const u of units) for (const line of u.text.split('\n')) {
    const k = line.replace(/[\s\p{P}\p{S}]/gu, '');
    if (k.length < 20) continue;
    const prev = seen.get(k);
    if (prev === undefined) { seen.set(k, u.loc || ''); continue; }
    if (prev === null) continue;
    add({ category: '중복내용', severity: '낮음', loc: u.loc || '', original: clip(line, 160), issue: '같은 문장이 반복됨', suggestion: '한 곳만 남기기', reason: prev ? `처음 나온 곳: ${prev}` : '문서 안에 같은 문장이 있음' });
    seen.set(k, null);
  }
}

// 법령·지침: 문서에 적힌 이름이 등록된 법령 변경 자료에 있으면 최신 여부 확인을 안내(등록 자료만 근거)
function lawChecks(units, lawChanges, docDate, add) {
  if (!lawChanges?.length) return;
  const all = units.map((u) => u.text).join('\n');
  const names = new Set(lawNames(all));
  const squash = (s) => String(s || '').replace(/\s/g, '');
  const body = squash(all);
  for (const l of lawChanges) {
    const law = squash(l.lawName);
    if (!law || law.length < 4 || !body.includes(law)) continue;
    const newer = !docDate || (l.date && l.date > docDate);
    if (!newer) continue;
    const u = units.find((x) => squash(x.text).includes(law));
    add({ category: '법령·지침 최신성', severity: docDate ? '보통' : '낮음', loc: u?.loc || '', original: clip(u?.text.split('\n').find((x) => squash(x).includes(law)) || l.lawName, 160), issue: `'${l.lawName}' 개정·변경 자료가 등록되어 있음`, suggestion: '개정 내용 반영 여부 확인', reason: docDate ? `문서 기준일(${docDate}) 뒤의 변경 ${l.date}` : '문서 기준일을 몰라 비교하지 못함', basis: `${l.code} ${l.title}` });
    if (names.size > 50) break;
  }
}

function missingChecks(units, docType, add) {
  const all = units.map((u) => u.text).join('\n');
  for (const [label, re] of REQUIRED[docType] || []) if (!re.test(all)) add({ category: '필수항목 누락 가능성', severity: '보통', loc: '문서 전체', original: '-', issue: `'${label}' 관련 낱말이 보이지 않음`, suggestion: `${label} 항목이 있는지 확인`, reason: `${docType} 점검 항목(낱말 검색 결과이며 누락 확정이 아님)`, basis: '사내 점검 목록(법정 서식 판정 아님)' });
}

// 구조 정보(PPTX·DOCX에서 서버가 뽑은 값): 작은 글자, 화면 밖 그림, 글이 많은 슬라이드, 목차 불일치
function layoutChecks(layout, add) {
  for (const x of layout?.smallText || []) add({ category: '글자 크기와 가독성', severity: '보통', loc: x.loc, original: clip(x.text, 80), issue: `글자 크기 ${x.size}pt`, suggestion: `${x.min}pt 이상 권장`, reason: x.min >= 14 ? '화면 발표에서 읽기 어려움' : '인쇄물에서 읽기 어려움' });
  for (const x of layout?.dense || []) add({ category: '페이지 구성', severity: '보통', loc: x.loc, original: clip(x.text, 80), issue: `한 장에 글이 많음(${x.chars}자)`, suggestion: '나누거나 줄이기', reason: '발표 화면에서 한눈에 읽기 어려움' });
  for (const x of layout?.outside || []) add({ category: '이미지 및 도표 배치', severity: '보통', loc: x.loc, original: clip(x.name, 80), issue: '그림·도형이 슬라이드 밖으로 벗어남', suggestion: '슬라이드 안으로 옮기기', reason: '출력·발표 때 잘림' });
  const toc = layout?.toc;
  if (toc) for (const name of toc.missing) add({ category: '목차 불일치', severity: '보통', loc: toc.loc, original: clip(name, 80), issue: `목차의 '${name}'에 해당하는 제목이 본문에 없음`, suggestion: '목차 또는 제목 맞추기', reason: '목차와 본문 제목 대조' });
}

// 검토 실행. units: [{loc, text}] · opts: { docType, lawChanges, docDate, layout }
export function reviewUnits(units, { docType = '기타', lawChanges = [], docDate = '', layout = null } = {}) {
  const items = []; const counts = new Map();
  const add = (it) => {
    const key = `${it.category}|${it.loc}|${it.original}|${it.issue}`;
    if (items.some((x) => x.key === key)) return;
    const n = counts.get(it.category) || 0; if (n >= 40) return; counts.set(it.category, n + 1);
    items.push({ key, source: '규칙', basis: '', ...it });
  };
  for (const u of units) textChecks(u, add);
  riskTableChecks(units, add);
  duplicateChecks(units, add);
  lawChecks(units, lawChanges, docDate, add);
  missingChecks(units, docType, add);
  layoutChecks(layout, add);
  return numberItems(items);
}
export function numberItems(items) {
  const rank = (s) => SEVERITY.indexOf(s);
  return items.slice().sort((a, b) => rank(a.severity) - rank(b.severity)).map((x, i) => { const { key, ...rest } = x; return { ...rest, id: i + 1 }; });
}

// 무엇을 검사했고 무엇은 못 했는지(화면·검토표에 그대로 표시)
export function coverage({ ext, docType, aiUsed, hasLayout, lawCount }) {
  const rows = [
    ['맞춤법 및 띄어쓰기', aiUsed ? '자주 틀리는 표기 + AI 초안' : '자주 틀리는 표기만(전체 맞춤법 검사 아님)'],
    ['문맥과 표현', aiUsed ? '반복·모호 표현 + AI 초안' : '반복·모호 표현만'],
    ['전문용어', '정해 둔 용어 목록'],
    ['법령 및 지침 최신성', lawCount ? '등록된 법령 변경 자료와 이름 대조(원문 대조 아님)' : '검사 못 함(등록된 법령 변경 자료 없음)'],
    ['필수항목 누락 가능성', REQUIRED[docType] ? '낱말 검색(누락 확정 아님)' : '검사 안 함(문서 종류 미지정)'],
    ['상호 모순되는 내용', aiUsed ? 'AI 초안(확인 필요)' : '검사 못 함(AI 필요)'],
    ['중복내용', '같은 문장 반복'],
    ['날짜 오류', '없는 날짜·요일·기간 앞뒤'],
    ['계산 오류', '등호가 있는 식, 빈도×강도 표'],
    ['목차 불일치', hasLayout && ext === 'pptx' ? '목차 슬라이드와 제목 대조' : '검사 안 함(PPTX만)'],
    ['표와 본문 불일치', aiUsed ? 'AI 초안(확인 필요)' : '검사 못 함(AI 필요)'],
    ['페이지 구성', hasLayout && ext === 'pptx' ? '슬라이드별 글 양' : '검사 안 함(PPTX만)'],
    ['글자 크기와 가독성', hasLayout ? '지정된 글자 크기(기본 모양 상속값은 제외)' : '검사 안 함(PPTX·DOCX만)'],
    ['이미지 및 도표 배치', hasLayout && ext === 'pptx' ? '슬라이드 밖으로 나간 개체' : '검사 안 함(PPTX만) — 겹침은 눈으로 확인'],
  ];
  return rows.map(([name, how]) => ({ name, how }));
}

// 파일 형식별 수정본 지원 범위
export const FIXABLE_EXT = ['docx', 'pptx', 'xlsx', 'hwpx', 'txt', 'csv', 'md'];
export const FORMAT_NOTE = {
  docx: '글꼴·표·그림·레이아웃을 그대로 두고 고른 글자만 바꾼 새 파일을 만듭니다.',
  pptx: '슬라이드 모양·그림을 그대로 두고 고른 글자만 바꾼 새 파일을 만듭니다.',
  xlsx: '서식·수식은 그대로 두고 글자 칸만 바꾼 새 파일을 만듭니다(수식 결과·숫자 칸은 바꾸지 않음).',
  hwpx: '문단 모양을 그대로 두고 고른 글자만 바꾼 새 파일을 만듭니다(한글 프로그램에서 열어 확인하세요).',
  txt: '글자를 바꾼 새 파일을 만듭니다.', csv: '글자를 바꾼 새 파일을 만듭니다.', md: '글자를 바꾼 새 파일을 만듭니다.',
  pdf: 'PDF는 직접 고칠 수 없습니다. 검토표를 내려받아 원본 프로그램에서 고치거나, DOCX·PPTX·XLSX 원본을 올려 주세요. 스캔 PDF는 글자를 읽지 못합니다.',
  hwp: 'HWP(5.0)는 검토만 가능합니다. 한글에서 HWPX로 저장해 올리면 수정본을 만들 수 있습니다.',
};
