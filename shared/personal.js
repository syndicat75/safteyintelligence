// 4.2 개인화(규칙 기반, AI 호출 없음): 맞춤 추천·추천 이유·알림 대상·브리핑·ICS 내보내기
// 입력 자료는 server/member.js 의 publicArticles 결과(공개용 필드만)이다.

export const INDUSTRY_OPTIONS = ['레미콘', '석산', '아스콘', '제조업', '건설업', '운수업', '물류업', '전기·가스업', '서비스업', '공공기관', '기타'];
export const FIELD_OPTIONS = ['산업안전보건법', '중대재해처벌법', '위험성평가', '산업재해 사례', '안전보건교육', '도급사업 관리', '외주공사', '안전검사', '유해위험기계기구', '작업환경측정', '건강진단', '화학물질', '안전보건관리체계', '정부지원사업', '안전보건 신기술', '안전보건 AI', '정책 및 감독계획'];
// 관심 분야 → 자료에서 찾을 단어
const FIELD_WORDS = {
  산업안전보건법: ['산업안전보건법', '산안법'], 중대재해처벌법: ['중대재해처벌', '중대재해 처벌'], 위험성평가: ['위험성평가'],
  '산업재해 사례': ['재해', '사고', '사망'], 안전보건교육: ['교육'], '도급사업 관리': ['도급', '수급'], 외주공사: ['외주', '공사'],
  안전검사: ['안전검사', '검사'], 유해위험기계기구: ['기계', '기구', '컨베이어', '크레인', '지게차'], 작업환경측정: ['작업환경측정', '측정'],
  건강진단: ['건강진단', '검진'], 화학물질: ['화학물질', 'MSDS', '물질안전'], 안전보건관리체계: ['관리체계'], 정부지원사업: ['지원사업', '지원', '보조금'],
  '안전보건 신기술': ['기술', '스마트'], '안전보건 AI': ['AI', '인공지능'], '정책 및 감독계획': ['감독', '정책', '계획'],
};
// 공개 피드 카테고리(자료 분류 → 화면 탭)
export const FEED_TABS = ['전체', '맞춤정보', '중요정보', '법령 개정', '산업재해', '중대재해', '감독 및 정책', '안전기술', '교육자료', '정부지원사업', '스크랩'];
export function tabOf(a) {
  const c = `${a.category || ''} ${a.title || ''}`;
  if (/법령|고시|훈령|입법|개정|시행령|시행규칙/.test(c)) return '법령 개정';
  if (/중대재해/.test(c)) return '중대재해';
  if (/재해|사고|사망/.test(c)) return '산업재해';
  if (/감독|정책|계획|보도/.test(c)) return '감독 및 정책';
  if (/교육|미디어|자료/.test(c)) return '교육자료';
  if (/지원사업|지원|공모/.test(c)) return '정부지원사업';
  if (/기술|연구/.test(c)) return '안전기술';
  return '기타';
}

const norm = (s) => String(s || '').toLowerCase();
// 4.5-F 업종별 설비·작업 사전: 업종 이름이 없어도 이 단어가 있으면 해당 업종 관련으로 본다
export const INDUSTRY_WORDS = {
  레미콘: ['믹서트럭', '배처플랜트', '배칭플랜트', 'b/p', '골재', '사일로', '계량설비', '출하설비', '콘크리트 펌프', '레미콘'],
  석산: ['채석', '파쇄기', '크러셔', '선별설비', '발파', '토사붕괴', '낙석', '석산', '쇄석'],
  아스콘: ['아스팔트', '아스콘', '혼합설비', '가열설비', '버너', '저장탱크', '고온작업'],
  제조업: ['프레스', '사출', '공작기계', '로봇', '제조'],
  건설업: ['비계', '거푸집', '타워크레인', '굴착', '건설현장', '건설업'],
  운수업: ['화물차', '지게차', '운송', '상하차'],
  물류업: ['물류센터', '지게차', '컨베이어', '상하차', '물류'],
};
const addDays = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// 한 자료의 추천 점수와 이유. prefs: { industries, fields, keywords, laws } / ctx: { today, scrapWords }
export function reasonsFor(a, prefs = {}, ctx = {}) {
  const text = norm(`${a.title} ${a.category} ${(a.tags || []).join(' ')} ${(a.industries || []).join(' ')} ${a.summary || ''}`);
  const reasons = []; let score = 0;
  for (const ind of prefs.industries || []) {
    if ((a.industries || []).includes(ind) || text.includes(norm(ind))) { reasons.push(`관심 업종 ${ind} 관련자료`); score += 3; }
    else { const w = (INDUSTRY_WORDS[ind] || []).find((x) => text.includes(norm(x))); if (w) { reasons.push(`관심 업종 ${ind} 설비·작업(${w})`); score += 2; } }
  }
  for (const kw of prefs.keywords || []) {
    if (kw && text.includes(norm(kw))) { reasons.push(`등록한 키워드 ${kw} 포함`); score += 4; }
  }
  for (const f of prefs.fields || []) {
    if ((FIELD_WORDS[f] || [f]).some((w) => text.includes(norm(w)))) { reasons.push(`관심 분야 ${f}`); score += 2; break; }
  }
  for (const law of prefs.laws || []) {
    if (law && text.includes(norm(law))) { reasons.push(`관심 법령 ${law} 개정사항`); score += 4; }
  }
  if (a.effectiveAt && ctx.today && a.effectiveAt >= ctx.today && a.effectiveAt <= addDays(ctx.today, 60)) { reasons.push(`시행일이 가까운 법령(${a.effectiveAt})`); score += 2; }
  if (a.priority === '긴급' || a.priority === '중요') { reasons.push(`중요도 ${a.priority}`); score += a.priority === '긴급' ? 2 : 1; }
  if (ctx.scrapWords?.size) {
    const hit = [...ctx.scrapWords].find((w) => w.length >= 2 && text.includes(w));
    if (hit) { reasons.push(`기존 스크랩과 관련(${hit})`); score += 1; }
  }
  return { score, reasons: [...new Set(reasons)].slice(0, 4) };
}
// 스크랩한 자료 제목에서 비교용 단어를 뽑는다(2글자 이상, 흔한 말 제외)
const STOP = new Set(['관련', '안내', '공지', '자료', '사항', '보도자료', '알림', '개정', '시행']);
export function scrapWordsOf(scraps = []) {
  const s = new Set();
  for (const x of scraps) for (const w of String(x.title || '').split(/[\s,·()[\]「」『』"'.:-]+/)) { const t = norm(w); if (t.length >= 2 && !STOP.has(t)) s.add(t); }
  return s;
}

// 맞춤 피드: 개인화 끄기(personalize=false) 또는 관심정보가 없으면 최신순 그대로(이유 없음)
export function recommend(articles = [], prefs = {}, ctx = {}) {
  const hasPrefs = ['industries', 'keywords', 'fields', 'laws'].some((k) => (prefs[k] || []).length);
  if (prefs.personalize === false || !hasPrefs) return { personalized: false, items: articles.map((a) => ({ ...a, reasons: [] })) };
  const scored = articles.map((a, i) => ({ a, i, ...reasonsFor(a, prefs, ctx) }));
  const items = scored.filter((x) => x.score > 0 && x.reasons.some((r) => !/^중요도/.test(r)))
    .sort((x, y) => y.score - x.score || String(y.a.date).localeCompare(String(x.a.date)) || x.i - y.i)
    .map((x) => ({ ...x.a, reasons: x.reasons }));
  return { personalized: true, items };
}

// 알림 대상(관심 키워드·업종·분야에 맞는 신규 자료). since 이후 수집된 것만, 이미 알린 pid 제외
export function notifyTargets(articles = [], prefs = {}, { since = '', seen = new Set(), max = 30 } = {}) {
  const out = [];
  for (const a of articles) {
    if (since && String(a.collectedAt || a.date || '') < since) continue;
    if (seen.has(a.pid)) continue;
    const r = reasonsFor(a, { ...prefs, fields: prefs.fields }, {});
    const why = r.reasons.filter((x) => !/^중요도/.test(x));
    if (!why.length) continue;
    out.push({ pid: a.pid, title: a.title, url: a.url, kind: tabOf(a), reason: why[0], important: a.priority === '긴급' || a.priority === '중요' });
    if (out.length >= max) break;
  }
  return out;
}
// 알림 주기 판단: immediate(확인할 때마다), daily(하루 1회), weekly(7일 1회), off
export function dueForNotify(freq, lastAt, nowIso) {
  if (freq === 'off') return false;
  if (!lastAt) return true;
  const gap = Date.parse(nowIso) - Date.parse(lastAt);
  if (freq === 'weekly') return gap >= 7 * 864e5;
  if (freq === 'daily') return gap >= 864e5 - 60e3;
  return true;
}
// 방해금지 시간(한국시간 시 0~23). from>to 이면 자정을 넘는 구간
export function inQuiet(hourKst, quiet) {
  if (!quiet || quiet.from === undefined || quiet.to === undefined || quiet.from === quiet.to) return false;
  const { from, to } = quiet;
  return from < to ? hourKst >= from && hourKst < to : hourKst >= from || hourKst < to;
}

// 반복 일정 펼치기(from~to 사이 날짜). ev: { date, repeat: none|weekly|monthly|yearly, until }
export function expandEvent(ev, from, to) {
  const out = []; if (!ev?.date) return out;
  const rep = ev.repeat || 'none';
  const [y0, m0, d0] = ev.date.split('-').map(Number);
  // n번째 반복일: 매월·매년은 원래 일자 기준으로 계산하고 말일을 넘으면 그달 말일로 맞춘다(1/31 → 2/28)
  const nth = (n) => {
    if (rep === 'weekly') { const x = new Date(Date.UTC(y0, m0 - 1, d0 + 7 * n)); return x.toISOString().slice(0, 10); }
    const months = rep === 'monthly' ? n : n * 12;
    const y = y0 + Math.floor((m0 - 1 + months) / 12); const m = (m0 - 1 + months) % 12;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d0, last))).toISOString().slice(0, 10);
  };
  for (let n = 0; n < 800; n++) {
    const d = n === 0 ? ev.date : nth(n);
    if (d > to || (ev.until && d > ev.until)) break;
    if (d >= from) out.push(d);
    if (rep === 'none' || !['weekly', 'monthly', 'yearly'].includes(rep)) break;
  }
  return out;
}

// ICS(iCalendar) 내보내기. 종일 일정 기준, 줄 길이 75자 접기는 생략(대부분 달력 앱이 허용)
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
export function toIcs(events = [], { stamp = '20260101T000000Z' } = {}) {
  const rule = { weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Safety Intelligence//KO', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    if (!/^\d{4}-\d\d-\d\d$/.test(e.date || '')) continue;
    const start = e.date.replace(/-/g, '');
    const end = addDays(/^\d{4}-\d\d-\d\d$/.test(e.end || '') && e.end >= e.date ? e.end : e.date, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${icsText(e.id || start)}@safety-intelligence`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${icsText(e.title)}`);
    const desc = [e.deadlineKind, e.memo, e.ref?.url].filter(Boolean).join('\n');
    if (desc) lines.push(`DESCRIPTION:${icsText(desc)}`);
    if (rule[e.repeat]) lines.push(`RRULE:${rule[e.repeat]}${e.until ? `;UNTIL=${e.until.replace(/-/g, '')}` : ''}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// 4.2-I 개인 브리핑(규칙 기반). period: day|week
export function briefing(articles = [], prefs = {}, { today, period = 'day', events = [], library = [], seen = new Set() } = {}) {
  const from = period === 'week' ? addDays(today, -6) : addDays(today, -1);
  const inRange = articles.filter((a) => String(a.collectedAt || a.date || '') >= from);
  const used = new Set();
  const take = (list, n) => { const out = []; for (const a of list) { if (used.has(a.pid) || seen.has(a.pid)) continue; used.add(a.pid); out.push(a); if (out.length >= n) break; } return out; };
  const imp = (a) => (a.priority === '긴급' ? 0 : a.priority === '중요' ? 1 : 2);
  const sorted = [...inRange].sort((a, b) => imp(a) - imp(b) || String(b.date).localeCompare(String(a.date)));
  const inds = prefs.industries || [];
  const sections = [
    { key: 'top', title: '기간 내 주요 안전보건 정보', items: take(sorted.filter((a) => imp(a) < 2), 5) },
    { key: 'industry', title: '관심 업종 주요 재해사례', items: inds.length ? take(sorted.filter((a) => /재해|사고/.test(tabOf(a)) && inds.some((i) => (a.industries || []).includes(i) || String(a.title).includes(i))), 5) : [], note: inds.length ? '' : '관심 업종을 설정하면 표시합니다.' },
    { key: 'law', title: '신규 법령 및 고시', items: take(sorted.filter((a) => tabOf(a) === '법령 개정'), 5) },
    { key: 'upcoming', title: '시행 예정 법령', items: take(articles.filter((a) => a.effectiveAt && a.effectiveAt >= today && a.effectiveAt <= addDays(today, 60)).sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt)), 5) },
    { key: 'policy', title: '정부정책 및 감독계획', items: take(sorted.filter((a) => tabOf(a) === '감독 및 정책'), 5) },
    { key: 'library', title: '신규 교육 및 서식자료', items: library.filter((x) => String(x.publishedAt || '').slice(0, 10) >= from).slice(0, 5) },
    { key: 'events', title: '개인 업무일정', items: events.filter((e) => !e.done).flatMap((e) => expandEvent(e, today, addDays(today, period === 'week' ? 13 : 6)).map((d) => ({ ...e, on: d }))).sort((a, b) => a.on.localeCompare(b.on)).slice(0, 10) },
    { key: 'keywords', title: '관심 키워드 관련자료', items: (prefs.keywords || []).length ? take(sorted.filter((a) => (prefs.keywords || []).some((k) => norm(`${a.title} ${(a.tags || []).join(' ')}`).includes(norm(k)))), 5) : [], note: (prefs.keywords || []).length ? '' : '관심 키워드를 등록하면 표시합니다.' },
  ];
  const tips = [];
  if (sections[3].items.length) tips.push('시행 예정 법령의 적용 대상과 시행일을 원문에서 확인하세요.');
  if (sections[1].items.length) tips.push('관심 업종 재해사례와 같은 작업·설비가 있는지 현장에서 확인하세요.');
  sections.splice(5, 0, { key: 'tips', title: '안전보건 담당자 권장 확인사항', items: tips.map((t) => ({ title: t })), note: tips.length ? '자료 내용에서 자동으로 만든 일반 확인사항이며 법적 의무 판단이 아닙니다.' : '' });
  return { period, from, to: today, newCount: inRange.length, sections };
}

// 4.5-F 유사자료: 제목·태그·업종 단어가 2개 이상 겹치는 순(같은 자료 제외). AI 호출 없음.
export function similarTo(a, articles = [], n = 6) {
  const words = (x) => new Set([...String(x.title || '').split(/[\s,·()[\]「」『』"'.:-]+/), ...(x.tags || []), ...(x.industries || [])].map(norm).filter((w) => w.length >= 2 && !STOP.has(w)));
  const base = words(a);
  return articles.filter((x) => x.pid !== a.pid).map((x) => { const w = words(x); let c = 0; for (const t of w) if (base.has(t)) c++; return { x, c }; })
    .filter((y) => y.c >= 2).sort((p, q) => q.c - p.c || String(q.x.date).localeCompare(String(p.x.date))).slice(0, n).map((y) => ({ ...y.x, common: y.c }));
}

// 5.5-O 공개 피드 거르기(분류·검색어·업종·기간·중요도) — 공개 피드와 맞춤 피드가 같은 조건을 쓴다
export function filterFeed(items = [], query = {}) {
  const q = String(query.q || '').trim().toLowerCase(); const tab = String(query.tab || '전체');
  let out = items;
  if (tab === '중요정보') out = out.filter((a) => a.priority === '긴급' || a.priority === '중요');
  else if (!['전체', '맞춤정보', '스크랩'].includes(tab)) out = out.filter((a) => tabOf(a) === tab);
  if (q) { const words = q.split(/\s+/).filter(Boolean); out = out.filter((a) => words.every((w) => `${a.title} ${a.agency} ${a.category} ${(a.tags || []).join(' ')} ${a.summary}`.toLowerCase().includes(w))); }
  if (query.industry) out = out.filter((a) => (a.industries || []).includes(String(query.industry)));
  if (query.from) out = out.filter((a) => a.date >= String(query.from));
  if (query.to) out = out.filter((a) => a.date <= String(query.to));
  if (query.priority) out = out.filter((a) => a.priority === String(query.priority));
  return out;
}
// 새 자료: 최근 1일(브리핑의 '신규'와 같은 기준)
export const isNewItem = (a, today) => String(a.collectedAt || a.date || '') >= addDays(today, -1);

// 5.5-O 추천 키워드: 고른 업종의 공개 자료에 붙은 태그 중 자주 나온 것(2건 이상). 정해 둔 목록이 아니라 수집 자료에서 센다
export function suggestKeywords(articles = [], { industries = [], keywords = [] } = {}, n = 12) {
  const have = new Set([...keywords, ...industries].map(norm)); const count = new Map();
  for (const a of articles) {
    if (industries.length && !industries.some((i) => (a.industries || []).includes(i))) continue;
    for (const t of new Set((a.tags || []).map((x) => String(x).trim()))) if (t.length >= 2 && !have.has(norm(t)) && !STOP.has(t)) count.set(t, (count.get(t) || 0) + 1);
  }
  return [...count.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([word, c]) => ({ word, count: c }));
}

// 5-O 개인 제외 설정: 제외 키워드(제목·태그·요약)와 제외 기관. 개인 화면(피드·브리핑·알림)에서만 빼며 원본 자료는 그대로.
export function excludeFilter(prefs = {}) {
  const kws = (prefs.excludeKeywords || []).map(norm).filter((k) => k.length >= 2);
  const ags = new Set((prefs.excludeAgencies || []).map((x) => String(x).trim()).filter(Boolean));
  if (!kws.length && !ags.size) return () => true;
  return (a) => !(ags.has(String(a.agency || '').trim()) || (kws.length && kws.some((k) => norm(`${a.title} ${(a.tags || []).join(' ')} ${a.summary || ''}`).includes(k))));
}
