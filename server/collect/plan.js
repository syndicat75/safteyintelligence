import {age} from '../../shared/flow36.js';
import { kstToday, kstDateOf } from '../../shared/schema.js';
import { holdReason, aiStateOf } from '../../shared/aiState.js';
import { priorityOf, queueTier, TIERS } from '../../shared/aiPriority.js';

export const caps = { law: 4, fresh: 4, backlog: 4, impact: 3 };
export const limitOf = s => Math.max(0, Math.min(15, Math.floor(Number(s.aiDailyLimit ?? 15)) || 0));
const norm = v => String(v || '').normalize('NFC').replace(/\s+/g, ' ').trim();
const rank = d => d.priority === '긴급' ? 4 : d.important || d.priority === '중요' ? 3 : d.priority === '일반' ? 2 : 1;
const fit = d => /레미콘|석산|아스콘|채석|아스팔트|골재|콘크리트/.test([d.industries, d.title, d.matchedKeywords].join(' ')) ? 1 : 0;
const newsItem = d => !!d.naverLink || d.category === '뉴스';
const words = s => new Set(norm(s).toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || []);
// 유사 보도는 요청만 공유한다. 기사별 JSON과 근거 검증은 분리한다.
export function related(a,b) {
  if (!newsItem(a) || !newsItem(b) || !a.publishedAt || a.publishedAt!==b.publishedAt ||
      a.category!==b.category || a.attachments || b.attachments || a.aiTries || b.aiTries ||
      a.summary?.length>=800 || b.summary?.length>=800 || holdReason(a) || holdReason(b)) return false;
  const x=words(a.title+' '+a.summary), y=words(b.title+' '+b.summary);
  const common=[...x].filter(w=>y.has(w));
  return common.length>=6 && common.length>=0.65*Math.max(x.size,y.size) &&
    common.some(w=>/사고|끼임|추락|사망|붕괴|화재|폭발|재해/.test(w));
}
export { holdReason };
// 원문 주소 정규화: 추적 매개변수·조각·끝 슬래시 제거(게시물 번호 같은 실제 매개변수는 유지)
export function urlKey(u) {
  try {
    const x = new URL(String(u || ''));
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|from$)/i.test(k)) x.searchParams.delete(k);
    x.hash = '';
    return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + (x.search || '')).toLowerCase();
  } catch { return ''; }
}
// 뉴스는 날짜·본문 전체·첨부가 같은 경우에만 공유한다. 제목만 일치하면 후보로 표시한다.
export function reuseKey(d) {
  const body = norm(d.summary);
  if (newsItem(d) && d.publishedAt && body.length >= 80 && d.summary.length < 800 && !d.attachments && !holdReason(d))
    return JSON.stringify(['news',d.category,d.publishedAt,norm(d.title),body]);
  return d.contentHash ? 'hash:' + d.contentHash : null;
}
export function plan(inbox, laws, today = kstToday(), ctx = {}) {
  const lanes = { law: [], fresh: [], backlog: [] };
  const hold = [], duplicates = [], failed = [], seen = new Map(), news = new Map();
  const urls = new Map();
  const day = r => r.data.collectedAt || kstDateOf(r.createdAt);
  const pending = inbox.filter(r => !r.deletedAt && !r.demo && r.data.status !== '제외');
  for (const r of pending) {
    const d = r.data;
    if (d.aiStatus === '실패') failed.push(r.id);
    if (d.aiStatus !== '대기') continue;
    const reason = holdReason(d);
    if (reason) { hold.push({id:r.id, reason}); continue; }
    const key = reuseKey(d);
    const headline = norm(d.title);
    const twin = (key && seen.get(key)) || (headline && news.get(headline));
    const uk = urlKey(d.url);
    const sameUrl = !twin && uk && urls.get(uk);
    if (twin) duplicates.push({id:r.id, other:twin.id, exact:!!key && seen.has(key)});
    else if (sameUrl) duplicates.push({id:r.id, other:sameUrl.id, exact:false, url:true}); // 4.5-B 같은 원문 주소 — 후보 표시만(합치지 않음)
    if (uk && !urls.has(uk)) urls.set(uk, r);
    if (key) seen.set(key,r);
    if (headline) news.set(headline,r);
    lanes[day(r) >= today ? 'fresh' : 'backlog'].push(r);
  }
  lanes.law = laws.filter(r => !r.demo && r.data.aiStatus === '대기');
  // 4.5-B 같은 중요도 안에서는 규칙 점수(법령·시행일·중대재해·감독·관심 업종·최신성·장기 대기)로 정렬한다
  const sc = new Map();
  const scoreOf = r => { if (!sc.has(r.id)) sc.set(r.id, priorityOf(r.data, { today, ...ctx }).score); return sc.get(r.id); };
  for (const [lane, list] of Object.entries(lanes)) list.sort((a,b) =>
    rank(b.data)-rank(a.data) || scoreOf(b)-scoreOf(a) || fit(b.data)-fit(a.data) ||
    (lane === 'backlog' ? day(a).localeCompare(day(b)) : 0) ||
    (b.data.score||0)-(a.data.score||0) || b.id-a.id);
  // 누적 기본 몫 중 한 자리는 최장 대기에 배정한다. 긴급 자료는 첫 순서를 유지한다.
  const list=lanes.backlog;
  const oldest=list.filter(r=>age(r,today)>30).sort((a,b)=>day(a).localeCompare(day(b))||a.id-b.id)[0];
  const reserved=list[0]?.data.priority==='긴급'?1:0;
  if(oldest&&list.indexOf(oldest)>reserved)list.splice(reserved,0,...list.splice(list.indexOf(oldest),1));
  return { lanes, hold, duplicates, failed };
}

// 각 분야의 기본 몫까지 순환하고 남는 자리는 대기 중인 분야에 돌린다.
export function order(lanes, used = {}, mode = 'all', scheduled = false) {
  const keys = mode === 'all' ? ['law','fresh','backlog'] : [mode];
  const idx = { law:0, fresh:0, backlog:0 }, result = [];
  const take = lane => result.push({lane, rec:lanes[lane][idx[lane]++]});
  // 정기 작업 첫 묶음에는 신규 중요자료와 오래된 대기를 먼저 넣고 법령 몫도 확보한다.
  if (scheduled && mode === 'all') {
    const first = rank(lanes.fresh[0]?.data || {}) >= 3
      ? ['fresh','backlog','law'] : ['law','backlog','fresh'];
    for (const lane of first) if (lanes[lane].length && (used[lane]||0) < caps[lane]) take(lane);
  } else {
    for (const lane of keys) if (lanes[lane][0]?.data.priority === '긴급') take(lane);
  }
  for (let round=0; round<caps.law; round++) for (const lane of keys)
    if (idx[lane] < lanes[lane].length && idx[lane] + (used[lane]||0) <= round) take(lane);
  while (keys.some(k => idx[k] < lanes[k].length))
    for (const lane of keys) if (idx[lane] < lanes[lane].length) take(lane);
  return result;
}

// 4.5-B 대기열 8분류 현황 + 분류별 상위 자료(점수·근거). 수집함 자료만, AI 호출 없음.
export function queueBoard(inbox, today = kstToday(), ctx = {}, top = 8) {
  const board = Object.fromEntries(Object.keys(TIERS).map(k => [k, { label: TIERS[k], count: 0, items: [] }]));
  for (const r of inbox) {
    if (r.deletedAt || r.demo) continue;
    const d = r.data, state = aiStateOf(d), hold = d.status !== '제외' && d.aiStatus === '대기' ? holdReason(d) : '';
    const p = priorityOf(d, { today, ...ctx });
    const tier = queueTier(d, { state, hold, score: p.score, today });
    if (!tier) continue;
    const b = board[tier]; b.count++;
    b.items.push({ id: r.id, code: r.code, title: String(d.title || '').slice(0, 120), score: p.score, reasons: p.reasons, hold: hold || undefined, collectedAt: d.collectedAt || null });
  }
  for (const b of Object.values(board)) { b.items.sort((a, b2) => b2.score - a.score || a.id - b2.id); b.items = b.items.slice(0, top); }
  return board;
}

// 4.5-C 시간대별 배분. 기본 07:30 7 · 11:30 4 · 16:30 3 · 긴급 예비 1(합계 15).
// 관리자 전체 한도에 비례해 조정하고, 미사용분은 같은 날 다음 시간대로 이월한다(누적 상한 방식).
// 긴급 예비분은 긴급자료가 있을 때만 앞 시간대에서 쓰고, 마지막 시간대에는 남은 몫을 모두 쓸 수 있다.
export const SLOT_ORDER = ['morning', 'midday', 'afternoon'];
export const DEFAULT_SLOT_PLAN = { morning: 7, midday: 4, afternoon: 3, urgent: 1 };
export function slotPlanOf(settings = {}) {
  const raw = { ...DEFAULT_SLOT_PLAN, ...(settings.aiSlotPlan || {}) };
  const limit = limitOf(settings);
  const keys = [...SLOT_ORDER, 'urgent'];
  const base = keys.reduce((n, k) => n + Math.max(0, Number(raw[k]) || 0), 0) || 1;
  // 비율을 유지해 전체 한도에 맞춘다(내림 후 남는 몫은 앞 시간대부터 1씩)
  const out = Object.fromEntries(keys.map(k => [k, Math.floor(limit * Math.max(0, Number(raw[k]) || 0) / base)]));
  let rest = limit - keys.reduce((n, k) => n + out[k], 0);
  for (const k of keys) { if (rest <= 0) break; if ((Number(raw[k]) || 0) > 0) { out[k]++; rest--; } }
  return { ...out, limit };
}
// 이번 시간대에 쓸 수 있는 자동 분석 건수. used: 오늘 이미 쓴 자동 분석 수
export function slotAllowance(slot, { settings = {}, used = 0, urgentWaiting = 0 } = {}) {
  const p = slotPlanOf(settings);
  const idx = SLOT_ORDER.indexOf(slot);
  if (idx < 0) return Math.max(0, p.limit - used); // 수동·선택·잔여 실행은 시간대 배분 없이 하루 한도만 적용
  const cum = SLOT_ORDER.slice(0, idx + 1).reduce((n, k) => n + p[k], 0);
  const last = idx === SLOT_ORDER.length - 1;
  const reserve = last ? p.urgent : Math.min(p.urgent, urgentWaiting);
  const base = Math.max(0, Math.min(p.limit, cum + reserve) - used);
  // 긴급자료는 시간대 몫을 다 썼어도 하루 남은 한도 안에서 우선 처리한다(하루 한도는 넘지 않음)
  return Math.max(base, Math.min(urgentWaiting, Math.max(0, p.limit - used)));
}
