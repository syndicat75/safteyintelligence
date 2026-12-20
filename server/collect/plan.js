import {age} from '../../shared/flow36.js';
import { kstToday, kstDateOf } from '../../shared/schema.js';
import { holdReason } from '../../shared/aiState.js';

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
// 뉴스는 날짜·본문 전체·첨부가 같은 경우에만 공유한다. 제목만 일치하면 후보로 표시한다.
export function reuseKey(d) {
  const body = norm(d.summary);
  if (newsItem(d) && d.publishedAt && body.length >= 80 && d.summary.length < 800 && !d.attachments && !holdReason(d))
    return JSON.stringify(['news',d.category,d.publishedAt,norm(d.title),body]);
  return d.contentHash ? 'hash:' + d.contentHash : null;
}
export function plan(inbox, laws, today = kstToday()) {
  const lanes = { law: [], fresh: [], backlog: [] };
  const hold = [], duplicates = [], failed = [], seen = new Map(), news = new Map();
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
    if (twin) duplicates.push({id:r.id, other:twin.id, exact:!!key && seen.has(key)});
    if (key) seen.set(key,r);
    if (headline) news.set(headline,r);
    lanes[day(r) >= today ? 'fresh' : 'backlog'].push(r);
  }
  lanes.law = laws.filter(r => !r.demo && r.data.aiStatus === '대기');
  for (const [lane, list] of Object.entries(lanes)) list.sort((a,b) =>
    rank(b.data)-rank(a.data) || fit(b.data)-fit(a.data) ||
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
