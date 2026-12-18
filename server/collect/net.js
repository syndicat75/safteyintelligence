// 수집용 네트워크 도우미: 공개 게시판 수집 시 robots.txt 준수, 같은 서버에 대한 요청 간격 유지,
// 수집처별 허용 도메인 확인. 실제 요청은 netguard.safeFetch(내부망 차단·크기/시간 제한)를 사용한다.
import { safeFetch } from '../netguard.js';

const robotsCache = new Map(); // origin -> { at, rules: [{ allow, path }] | null }
const lastHit = new Map(); // host -> ms
const MIN_GAP_MS = 1200;

const UA_TOKEN = 'safetyintelligence';

function parseRobots(txt) {
  // User-agent: * 또는 이 수집기 이름에 해당하는 그룹의 Allow/Disallow만 사용
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const groups = []; let cur = null; let lastWasAgent = false;
  for (const l of lines) {
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(l); if (!m) continue;
    const k = m[1].toLowerCase(); const v = m[2].trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!cur) continue;
      if (k === 'allow' || k === 'disallow') cur.rules.push({ allow: k === 'allow', path: v });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && UA_TOKEN.includes(a)));
  const star = groups.filter((g) => g.agents.includes('*'));
  return (mine.length ? mine : star).flatMap((g) => g.rules);
}
function ruleMatch(path, pattern) {
  if (!pattern) return false;
  const re = new RegExp('^' + pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*').replace(/\\\$$/, '$'));
  return re.test(path);
}
export function robotsAllows(rules, pathWithQuery) {
  if (!rules) return true;
  let best = null;
  for (const r of rules) {
    if (r.path === '' && !r.allow) continue; // 'Disallow:' (빈 값) = 전체 허용
    if (ruleMatch(pathWithQuery, r.path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

export async function checkRobots(urlStr) {
  const u = new URL(urlStr);
  const origin = u.origin;
  let c = robotsCache.get(origin);
  if (!c || Date.now() - c.at > 6 * 3600 * 1000) {
    let rules = null; let note = '';
    try {
      const r = await safeFetch(`${origin}/robots.txt`, { timeoutMs: 8000, maxBytes: 512 * 1024 });
      if (r.ok && !/<html/i.test(r.text.slice(0, 200))) rules = parseRobots(r.text);
      else note = `robots.txt 없음(HTTP ${r.status})`;
    } catch (e) { note = `robots.txt 확인 실패: ${e.message}`; }
    c = { at: Date.now(), rules, note };
    robotsCache.set(origin, c);
  }
  return { allowed: robotsAllows(c.rules, u.pathname + u.search), note: c.note };
}

// 같은 호스트에는 최소 간격을 두고 요청한다(과도한 요청 방지)
export async function politeFetch(urlStr, opts = {}) {
  const host = new URL(urlStr).host;
  const wait = (lastHit.get(host) || 0) + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(host, Date.now());
  return safeFetch(urlStr, { timeoutMs: 20000, maxBytes: 8 * 1024 * 1024, ...opts });
}

// 수집처에 등록된 주소의 도메인(및 하위 도메인)만 허용
export function allowedHosts(src) {
  const hosts = new Set();
  for (const k of ['url', 'feedUrl']) { try { if (src.data[k]) hosts.add(new URL(src.data[k]).hostname.replace(/^www\./, '')); } catch { /* ignore */ } }
  for (const h of (parseConfig(src).allowDomains || [])) hosts.add(String(h).replace(/^www\./, ''));
  return hosts;
}
export function hostAllowed(src, urlStr, extra = []) {
  let h; try { h = new URL(urlStr).hostname.replace(/^www\./, ''); } catch { return false; }
  for (const a of [...allowedHosts(src), ...extra]) if (h === a || h.endsWith('.' + a)) return true;
  return false;
}
export function parseConfig(src) {
  const t = String(src?.data?.collectConfig || '').trim();
  if (!t) return {};
  try { const j = JSON.parse(t); return j && typeof j === 'object' ? j : {}; } catch { return { __error: '수집 세부 설정(JSON) 형식이 올바르지 않습니다.' }; }
}

// HTML → 텍스트
export function htmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
