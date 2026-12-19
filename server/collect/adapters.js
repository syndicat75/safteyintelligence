// 수집 방식별 수집기(어댑터). 모든 수집기는 공통 항목 구조로 변환해 돌려준다.
// 공통 항목: { externalId, url, title, postedAt, modifiedAt, promulgatedAt, effectiveAt, occurredAt,
//             body, attachments:[{name,url}], category, extra }
// 출처에서 확인되지 않는 값은 빈 문자열('미확인')로 둔다. 가상 결과를 만들지 않는다.
import crypto from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { env } from '../env.js';
import { politeFetch, checkRobots, hostAllowed, parseConfig, htmlToText } from './net.js';
import { parseTable } from '../xlsx.js';

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', processEntities: true, htmlEntities: true });
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = (v) => (v == null ? '' : typeof v === 'object' ? (v['#text'] ?? '') : String(v)).toString();
const clean = (v) => htmlToText(txt(v)).replace(/\s+/g, ' ').trim();

export function toKstDate(s) {
  if (!s) return '';
  const str = String(s).trim();
  let m = /^(\d{4})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/.exec(str);
  if (m && !/[A-Za-z]/.test(str.slice(0, 4))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(str);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(d);
}

// ───────── RSS / Atom ─────────
export function parseFeed(text) {
  const j = xml.parse(text);
  const items = [];
  if (j.rss?.channel) {
    for (const it of arr(j.rss.channel.item)) {
      const enc = arr(it.enclosure).map((e) => ({ name: e['@url']?.split('/').pop() || '첨부', url: e['@url'] })).filter((a) => a.url);
      items.push({ title: clean(it.title), url: txt(it.link).trim(), date: txt(it.pubDate || it['dc:date']).trim(), body: clean(it.description || it['content:encoded']).slice(0, 8000), guid: txt(it.guid).trim(), attachments: enc, category: arr(it.category).map(txt).join(', ') });
    }
  } else if (j.feed) {
    for (const it of arr(j.feed.entry)) {
      const links = arr(it.link);
      const href = (links.find((l) => !l['@rel'] || l['@rel'] === 'alternate') || links[0] || {})['@href'] || '';
      const enc = links.filter((l) => l['@rel'] === 'enclosure').map((l) => ({ name: l['@title'] || '첨부', url: l['@href'] }));
      items.push({ title: clean(it.title), url: href, date: txt(it.published || it.updated).trim(), updated: txt(it.updated).trim(), body: clean(it.summary || it.content).slice(0, 8000), guid: txt(it.id).trim(), attachments: enc });
    }
  } else if (j['rdf:RDF']) {
    for (const it of arr(j['rdf:RDF'].item)) items.push({ title: clean(it.title), url: txt(it.link).trim(), date: txt(it['dc:date']).trim(), body: clean(it.description).slice(0, 8000), guid: '' });
  } else {
    throw new Error('RSS/Atom 형식이 아닙니다.');
  }
  return items.filter((i) => i.title);
}

async function rss(src, ctx) {
  const cfg = parseConfig(src);
  const res = await politeFetch(src.data.feedUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (/<html[\s>]/i.test(res.text.slice(0, 500)) && !/<rss|<feed|<rdf/i.test(res.text.slice(0, 2000))) throw new Error('피드 대신 웹페이지(HTML)가 응답되었습니다. 피드 주소를 확인하세요.');
  const raw = parseFeed(res.text);
  const items = raw.map((it) => ({
    externalId: it.guid || it.url || it.title, url: it.url, title: it.title,
    postedAt: toKstDate(it.date), modifiedAt: it.updated ? toKstDate(it.updated) : '',
    body: it.body, attachments: it.attachments || [], extra: it.category ? { feedCategory: it.category } : undefined,
  }));
  const fresh = items.filter((i) => !i.postedAt || !ctx.since || i.postedAt >= ctx.since);
  // 선택: 원문 페이지 본문 보강(피드 요약이 짧을 때). robots.txt 허용·허용 도메인인 경우만, 회당 최대 개수 제한
  if (cfg.fetchDetail) await enrichDetails(src, fresh.filter((i) => ctx.isNew(i)), cfg, ctx);
  return { items: fresh, done: true, note: `피드 ${raw.length}건 (가장 오래된 게시일 ${items.map((i) => i.postedAt).filter(Boolean).sort()[0] || '미확인'})` };
}

async function enrichDetails(src, items, cfg, ctx) {
  const max = Math.min(Number(cfg.detailMax) || 15, 30);
  for (const it of items.slice(0, max)) {
    if (ctx.timeLeft() < 20000) break;
    if (!it.url || !hostAllowed(src, it.url)) continue;
    try {
      if (!(await checkRobots(it.url)).allowed) continue;
      const r = await politeFetch(it.url, { timeoutMs: 15000, maxBytes: 3 * 1024 * 1024 });
      if (!r.ok) continue;
      let html = r.text;
      if (cfg.bodyStart && cfg.bodyEnd) { const a = html.indexOf(cfg.bodyStart); const b = a >= 0 ? html.indexOf(cfg.bodyEnd, a) : -1; if (a >= 0 && b > a) html = html.slice(a, b); }
      const body = htmlToText(html).slice(0, 8000);
      if (body.length > (it.body || '').length) it.body = body;
      const att = [...r.text.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([^<]{1,200}\.(?:pdf|hwp|hwpx|docx?|xlsx?|pptx?|zip))\s*</gi)].map((m) => ({ name: m[2].trim(), url: new URL(m[1], it.url).toString() }));
      if (att.length) it.attachments = [...(it.attachments || []), ...att].slice(0, 20);
    } catch { /* 본문 보강 실패는 무시(피드 정보로 저장) */ }
  }
}

// ───────── 공개 게시판(HTML) ─────────
// 설정: { linkPattern: "정규식(상세 링크 href)", idGroup: 1, pages: 1, pageParam: "pageIndex", fetchDetail: true }
async function htmlBoard(src, ctx) {
  const cfg = parseConfig(src);
  if (cfg.__error) throw new Error(cfg.__error);
  if (!cfg.linkPattern) throw new Error('공개 게시판 수집에는 수집 세부 설정의 linkPattern(상세 글 링크 정규식)이 필요합니다.');
  const re = new RegExp(cfg.linkPattern);
  const pages = Math.min(Number(cfg.pages) || 1, 5);
  const out = []; const seen = new Set();
  for (let p = 1; p <= pages; p++) {
    const u = new URL(src.data.feedUrl);
    if (p > 1 && cfg.pageParam) u.searchParams.set(cfg.pageParam, String(p));
    const rb = await checkRobots(u.toString());
    if (!rb.allowed) throw new Error('robots.txt에서 이 게시판 수집을 허용하지 않습니다. 수집을 중단합니다.');
    const res = await politeFetch(u.toString());
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // 목록의 행 단위(tr/li)로 잘라 링크·제목·날짜를 찾는다
    const rows = res.text.split(/<\/tr>|<\/li>/i);
    for (const row of rows) {
      const a = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(row.replace(/&amp;/g, '&'));
      if (!a) continue;
      const m = re.exec(a[1]); if (!m) continue;
      const url = new URL(a[1], u).toString();
      const title = htmlToText(a[2]).replace(/\s+/g, ' ').trim() || htmlToText(row).slice(0, 200);
      if (!title || seen.has(url)) continue;
      seen.add(url);
      const date = (/(\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2})/.exec(htmlToText(row)) || [])[1] || '';
      out.push({ externalId: m[Number(cfg.idGroup) || 1] || url, url, title, postedAt: toKstDate(date), body: '', attachments: [] });
    }
    if (ctx.timeLeft() < 30000) break;
  }
  const fresh = out.filter((i) => !i.postedAt || !ctx.since || i.postedAt >= ctx.since);
  if (cfg.fetchDetail !== false) await enrichDetails(src, fresh.filter((i) => ctx.isNew(i)), cfg, ctx);
  return { items: fresh, done: true, note: `목록 ${out.length}건` };
}

// ───────── 공공데이터포털 Open API ─────────
// 설정: { params: {...}, itemsPath: "response.body.items.item", map: { title, url, postedAt, body, externalId, occurredAt }, pageSize: 100, maxPages: 5 }
// 서비스키는 DATA_GO_KR_SERVICE_KEY 환경변수에서만 읽고 로그·화면에 남기지 않는다.
function getPath(o, p) { return String(p || '').split('.').filter(Boolean).reduce((a, k) => (a == null ? a : a[k]), o); }
// HTML 본문 안의 이미지·링크 주소(src/href) 추출
const htmlUrls = (html) => [...String(html || '').matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].replace(/&amp;/g, '&').trim()).filter((u) => /^https?:\/\//i.test(u));
// 게시물 번호가 YYYYMMDD로 시작하면 그 날짜를 게시일로 사용(예: 2026121708252585HKXP → 2026-12-17)
function dateFromId(v) {
  const m = /^(20\d{2})(\d{2})(\d{2})/.exec(String(v || ''));
  if (!m) return '';
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}` ? '' : `${m[1]}-${m[2]}-${m[3]}`;
}
// 제목 앞의 "[12/15, 지역]" 표기 → 발생일(연도는 게시일 기준, 게시월보다 뒤의 월이면 전년도)
function monthDayDate(text, refDate) {
  const m = /^\s*\[(\d{1,2})\/(\d{1,2})\s*[,\]]/.exec(String(text || ''));
  if (!m || !refDate) return '';
  const mo = Number(m[1]); const da = Number(m[2]);
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return '';
  let y = Number(refDate.slice(0, 4));
  if (mo > Number(refDate.slice(5, 7))) y -= 1;
  return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
}
function mapRow(row, map = {}) {
  const pick = (k) => { const f = map[k]; if (!f) return ''; if (Array.isArray(f)) return f.map((x) => row[x]).filter((x) => x != null && x !== '').join(' / '); return row[f] ?? ''; };
  const labels = map.labels || {};
  // 첨부: map.attachments = [{ field, name, fromHtml }] — http(s) 주소만 사용(fromHtml이면 HTML 안의 src/href 추출)
  const attachments = (map.attachments || []).flatMap((a) => (a.fromHtml ? htmlUrls(row[a.field]) : [String(row[a.field] ?? '').trim()]).map((url, i, all) => ({ name: all.length > 1 ? `${a.name || a.field} ${i + 1}` : a.name || a.field, url }))).filter((a) => /^https?:\/\//i.test(a.url));
  let url = String(pick('url')).trim().split(/,(?=https?:\/\/)/)[0]; // 여러 주소가 쉼표로 이어진 경우 첫 주소
  if (!/^https?:\/\//i.test(url)) url = map.urlFromAttachment && attachments[0] ? attachments[0].url : '';
  // fixedUrl: 원문 상세 주소 대신 고정 안내 주소 사용(예: 상세 화면 링크가 금지된 사이트) — 여러 자료가 같은 주소를 쓰므로 sharedUrl
  if (map.fixedUrl) url = map.fixedUrl;
  const postedAt = toKstDate(pick('postedAt')) || (map.postedAtFromId ? dateFromId(row[map.postedAtFromId]) : '');
  const occurredAt = toKstDate(pick('occurredAt')) || (map.occurredFromTitle ? monthDayDate(row[map.occurredFromTitle], postedAt) : '');
  return {
    externalId: String(pick('externalId') || ''), url, title: clean(pick('title')).slice(0, 300), postedAt, occurredAt,
    body: Object.entries(map.bodyFields ? Object.fromEntries(map.bodyFields.map((k) => [k, row[k]])) : row).map(([k, v]) => [k, typeof v === 'object' || v == null ? '' : clean(v)]).filter(([, v]) => v !== '').map(([k, v]) => `${labels[k] || k}: ${v}`).join('\n').slice(0, 8000),
    ...(map.fixedUrl ? { sharedUrl: true } : {}),
    attachments, extra: { raw: Object.fromEntries(Object.entries(row).filter(([k, v]) => typeof v !== 'object' && !(map.rawExclude || []).includes(k)).map(([k, v]) => [k, String(v).slice(0, 1000)]).slice(0, 40)) },
  };
}
// 공공데이터포털 응답은 { response: { header, body } } 또는 { header, body } 형태 — 설정이 없으면 두 위치를 모두 확인
const firstPath = (j, paths) => { for (const p of paths) { const v = getPath(j, p); if (v !== undefined && v !== null && v !== '') return v; } return undefined; };
// 기간 조회형 API(예: 관보 국가표준 제·개정 reqFrom/reqTo): 세부 설정 값의 {since}·{today}(YYYY-MM-DD), {sinceYmd}·{todayYmd}(YYYYMMDD)를 수집 기간으로 바꾼다
function fillDates(v, ctx) {
  if (!v.includes('{')) return v;
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const since = ctx?.since || new Date(Date.now() + 9 * 3600000 - 30 * 86400000).toISOString().slice(0, 10);
  return v.replace(/\{sinceYmd\}/g, since.replace(/-/g, '')).replace(/\{todayYmd\}/g, today.replace(/-/g, '')).replace(/\{since\}/g, since).replace(/\{today\}/g, today);
}
async function dataGoKr(src, ctx) {
  const key = env('dataGoKrKey');
  if (!key) { const e = new Error('DATA_GO_KR_SERVICE_KEY 환경변수가 설정되지 않았습니다. 공공데이터포털에서 활용신청 후 발급받은 일반 인증키(Decoding)를 Vercel 환경변수에 등록하세요.'); e.needsSetup = true; throw e; }
  const cfg = parseConfig(src);
  if (cfg.__error) throw new Error(cfg.__error);
  const pageSize = Math.min(Number(cfg.pageSize) || 100, 1000);
  const maxPages = Math.min(Number(cfg.maxPages) || 5, 50);
  // latestOnly: 날짜가 없는 최신순 게시판 — 매번 1쪽부터 maxPages까지만 확인하고, 한 쪽 전체가 이미 저장된 자료면 중단
  // paramSets: 검색형 API(예: SIF 아카이브)는 검색어별로 여러 번 조회 — 매번 처음부터 확인(번호·내용으로 중복 제거)
  const paramSets = Array.isArray(cfg.paramSets) && cfg.paramSets.length ? cfg.paramSets : null;
  const latestOnly = !!cfg.latestOnly || !!paramSets;
  let page = latestOnly ? 1 : Number(ctx.cursor?.page) || 1;
  const itemsPaths = cfg.itemsPath ? [cfg.itemsPath] : ['response.body.items.item', 'body.items.item', 'response.body.items', 'body.items', 'response.items.item'];
  const totalPaths = cfg.totalPath ? [cfg.totalPath] : ['response.body.totalCount', 'body.totalCount', 'response.totalCount'];
  const items = []; let total = null; let done = false; let rawSample = null; let pages = 0; let emptyBody = null;
  for (const set of paramSets || [null]) {
  if (set) { page = 1; total = null; }
  for (let n = 0; n < maxPages; n++) {
    const u = new URL(src.data.feedUrl);
    for (const [k, v] of Object.entries({ ...(cfg.params || {}), ...(set || {}) })) u.searchParams.set(k, fillDates(String(v), ctx));
    u.searchParams.set(cfg.pageNoParam || 'pageNo', String(page));
    u.searchParams.set(cfg.pageSizeParam || 'numOfRows', String(pageSize));
    if (!u.searchParams.has('type') && !u.searchParams.has('_type') && cfg.json !== false) u.searchParams.set(cfg.typeParam || 'type', 'json');
    u.searchParams.set('serviceKey', key);
    let res;
    try { res = await politeFetch(u.toString(), { timeoutMs: 25000 }); } catch (e) { throw new Error(String(e.message).split(key).join('***').split(encodeURIComponent(key)).join('***')); }
    const body = res.text.split(key).join('***').split(encodeURIComponent(key)).join('***');
    let j = null;
    try { j = /^\s*[{[]/.test(body) ? JSON.parse(body) : xml.parse(body); } catch { j = null; }
    // 게이트웨이 오류(인증키 미등록·서비스 없음 등)는 HTTP 상태와 관계없이 이 형식으로 온다
    const gw = j && getPath(j, 'OpenAPI_ServiceResponse.cmmMsgHeader');
    if (gw) { const e = new Error(`공공데이터포털 오류: ${gw.errMsg || ''} ${gw.returnAuthMsg || ''} (코드 ${gw.returnReasonCode ?? '-'})`.trim()); if (/SERVICE_KEY|등록되지 않은|NOT_REGISTERED/i.test(`${gw.errMsg} ${gw.returnAuthMsg}`)) e.needsSetup = true; throw e; }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${clean(body).slice(0, 200)}`);
    if (!j) throw new Error(`응답 형식을 해석하지 못했습니다: ${clean(body).slice(0, 150)}`);
    const header = getPath(j, 'response.header') || getPath(j, 'header') || {};
    const code = String(header.resultCode ?? '00');
    if (!['00', '0', '000'].includes(code)) throw new Error(`API 오류 ${code}: ${header.resultMsg || ''}`);
    const rows = arr(firstPath(j, itemsPaths));
    if (!rows.length && emptyBody == null) emptyBody = clean(body).slice(0, 600); // 0건일 때 원인 확인용(인증키는 가린 상태)
    const t = firstPath(j, totalPaths);
    if (t !== undefined) total = Number(t);
    pages++;
    if (!rawSample && rows[0]) rawSample = Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, typeof v === 'object' ? '[object]' : String(v).slice(0, 200)]));
    const mapped = rows.map((row) => mapRow(row, cfg.map || {}));
    items.push(...mapped);
    if (!rows.length || (total != null && page * pageSize >= total)) { done = true; break; }
    if (latestOnly && ctx.isNew && !mapped.some((m) => ctx.isNew(m))) { done = true; break; }
    page++;
    if (ctx.timeLeft() < 40000) break;
  }
  if (set && ctx.timeLeft() < 40000) break;
  }
  if (latestOnly) done = true;
  // 같은 응답 안에서 식별값이 겹치는 서로 다른 행(예: 제목이 같은 재해사례)은 두 번째부터 "#2"… 를 붙여 따로 저장 — 첫 행은 기존 식별값 유지(이미 저장된 자료와 중복 방지), 내용까지 같으면 버림
  const seenExt = new Map();
  for (let i = 0; i < items.length; i++) {
    const k = items[i].externalId; if (!k) continue;
    const prev = seenExt.get(k);
    if (!prev) { seenExt.set(k, { n: 1, bodies: new Set([items[i].body]) }); continue; }
    if (prev.bodies.has(items[i].body)) { items.splice(i--, 1); continue; }
    prev.n += 1; prev.bodies.add(items[i].body); items[i] = { ...items[i], externalId: `${k}#${prev.n}` };
  }
  const kws = (cfg.filterKeywords || []).map((k) => String(k).toLowerCase());
  const fresh = items.filter((i) => i.title).filter((i) => !i.postedAt || !ctx.since || i.postedAt >= ctx.since || cfg.ignoreSince)
    .filter((i) => !kws.length || kws.some((k) => `${i.title}\n${i.body}`.toLowerCase().includes(k)))
    .map((i) => ({ ...i, ...(cfg.bodyNote ? { body: `${i.body}\n${cfg.bodyNote}`.slice(0, 8000) } : {}), title: cfg.titlePrefix ? `${cfg.titlePrefix} ${i.title}`.slice(0, 300) : i.title, ...(cfg.category && !i.category ? { category: cfg.category } : {}) }));
  return { items: fresh, done, cursor: done ? null : { page }, rawSample, emptyBody: items.length ? null : emptyBody, note: `응답 ${items.length}건(${pages}쪽)${total != null ? ` / 전체 ${total}건` : ''}${fresh.length !== items.length ? ` · 저장 대상 ${fresh.length}건` : ''}` };
}

// ───────── 공개 데이터 파일 (CSV/XLSX/JSON) ─────────
// 설정: { map: {...}, filterKeywords: [...], maxRows: 300 }  filterKeywords가 있으면 일치하는 행만 저장
async function dataFile(src, ctx) {
  const cfg = parseConfig(src);
  if (cfg.__error) throw new Error(cfg.__error);
  const res = await politeFetch(src.data.feedUrl, { timeoutMs: 60000, maxBytes: 30 * 1024 * 1024, binary: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let rows;
  const ct = (res.contentType || '').toLowerCase();
  if (/json/.test(ct) || /^\s*[[{]/.test(res.text?.slice(0, 5) || '')) {
    const j = JSON.parse(res.text); rows = arr(cfg.itemsPath ? getPath(j, cfg.itemsPath) : j);
  } else {
    rows = await parseTable(res.buffer, src.data.feedUrl);
  }
  const offset = Number(ctx.cursor?.offset) || 0;
  const kws = (cfg.filterKeywords || []).map((k) => String(k).toLowerCase());
  const maxRows = Math.min(Number(cfg.maxRows) || 300, 2000);
  const picked = []; let i = offset;
  for (; i < rows.length && picked.length < maxRows; i++) {
    const r = rows[i];
    const line = Object.values(r).join(' ').toLowerCase();
    if (kws.length && !kws.some((k) => line.includes(k))) continue;
    const m = mapRow(r, cfg.map || {});
    if (!m.externalId) m.externalId = `${src.data.feedUrl}#${i}`;
    if (!m.url) m.url = cfg.pageUrl || src.data.url || '';
    picked.push(m);
  }
  const done = i >= rows.length;
  return { items: picked.filter((x) => x.title), done, cursor: done ? null : { offset: i }, note: `파일 ${rows.length}행 중 ${offset + 1}~${i}행 확인, 조건 일치 ${picked.length}건`, ignoreSince: true };
}

// ───────── 뉴스 검색 API (네이버 검색 API — NAVER API HUB 우선, 기존 개발자센터 키 호환) ─────────
// 설정: { queries: ["레미콘 사고", ...], display: 20 }  인증: NAVER_CLIENT_ID / NAVER_CLIENT_SECRET (헤더)
// 네이버 뉴스 검색: 2026년 개발자센터 검색 API가 NAVER API HUB(네이버 클라우드)로 이관됨.
// API HUB 방식(호스트 naverapihub.apigw.ntruss.com, 헤더 X-NCP-APIGW-API-KEY-ID / X-NCP-APIGW-API-KEY)을 먼저 시도하고,
// 인증 실패·주소 없음이면 기존 개발자센터 방식(openapi.naver.com, X-Naver-Client-Id / Secret)으로 다시 시도한다. 성공한 방식을 결과에 표시.
const NAVER_MODES = [
  { name: 'NAVER API HUB', url: 'https://naverapihub.apigw.ntruss.com/search/v1/news', headers: (id, sec) => ({ 'X-NCP-APIGW-API-KEY-ID': id, 'X-NCP-APIGW-API-KEY': sec }) },
  { name: '네이버 개발자센터(기존)', url: 'https://openapi.naver.com/v1/search/news.json', headers: (id, sec) => ({ 'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': sec }) },
];
// 테스트 전용: 내부 접근이 명시 허용된 모의 서버만 대체 주소로 인정
function naverUrl(mode, i) {
  const t = process.env[i === 0 ? 'NAVER_HUB_BASE' : 'NAVER_LEGACY_BASE'];
  if (t) { try { const allowed = String(process.env.ALLOW_PRIVATE_FETCH_HOSTS || '').split(',').map((x) => x.trim()); if (allowed.includes(new URL(t).host)) return t; } catch { /* ignore */ } }
  return mode.url;
}
const naverErr = (j) => j.errorMessage || j.error?.message || j.error?.errorMessage || j.message || '';
async function naverNews(src, ctx) {
  const id = env('naverClientId'); const secret = env('naverClientSecret');
  if (!id || !secret) { const e = new Error('NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 환경변수가 없습니다. 네이버 클라우드 NAVER API HUB에서 검색 API를 구독하고 애플리케이션의 Client ID / Client Secret을 등록하세요.'); e.needsSetup = true; throw e; }
  const cfg = parseConfig(src);
  const queries = (cfg.queries?.length ? cfg.queries : ['중대재해 레미콘', '석산 사고', '아스콘 공장 사고', '산업안전보건법 개정']).slice(0, 10);
  const items = [];
  let mode = null; // 첫 검색어에서 동작하는 방식을 정한 뒤 나머지 검색어에 사용
  const call = async (m, i, q) => {
    const u = new URL(naverUrl(m, i));
    u.searchParams.set('query', q); u.searchParams.set('display', String(Math.min(Number(cfg.display) || 20, 100))); u.searchParams.set('sort', 'date');
    const r = await fetch(u, { headers: m.headers(id, secret), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    return { r, j };
  };
  for (const q of queries) {
    let res = null;
    if (mode) { res = await call(NAVER_MODES[mode.i], mode.i, q); if (!res.r.ok) throw new Error(`네이버 검색 API 오류 (${NAVER_MODES[mode.i].name}, HTTP ${res.r.status}) ${naverErr(res.j)}`.trim()); }
    else {
      const errs = [];
      for (let i = 0; i < NAVER_MODES.length && !mode; i++) {
        try { res = await call(NAVER_MODES[i], i, q); } catch (e) { errs.push(`${NAVER_MODES[i].name}: ${e.message}`); res = null; continue; }
        if (res.r.ok && Array.isArray(res.j.items)) mode = { i };
        else errs.push(`${NAVER_MODES[i].name}: HTTP ${res.r.status} ${res.r.ok ? '응답 형식이 다름(items 없음)' : naverErr(res.j)}`.trim());
      }
      if (!mode) { const e = new Error(`네이버 검색 API 인증·연결 실패 — ${errs.join(' / ')}. NAVER API HUB(네이버 클라우드 콘솔)에서 검색 API 구독과 애플리케이션 Client ID / Client Secret을 확인하세요(IAM 액세스 키가 아님).`); e.needsSetup = errs.some((x) => /HTTP 40[13]/.test(x)); throw e; }
    }
    for (const it of res.j.items || []) items.push({ externalId: it.originallink || it.link, url: it.originallink || it.link, title: clean(it.title), postedAt: toKstDate(it.pubDate), body: clean(it.description), attachments: [], extra: { query: q, naverLink: it.link } });
  }
  const fresh = items.filter((i) => !i.postedAt || !ctx.since || i.postedAt >= ctx.since);
  return { items: fresh, done: true, note: `검색어 ${queries.length}개 · 인증 방식: ${NAVER_MODES[mode.i].name}` };
}

// ───────── KOSHA 산업안전포털 '중대재해 발생 알림(중대재해 사이렌)' ─────────
// 포털 화면(https://portal.kosha.or.kr/archive/imprtnDsstrAlrame/CSADV50000)이 사용하는 공개 조회 요청과 같은 방식으로 목록만 읽는다.
// 로그인·인증이 필요 없는 공개 목록이며, 하루 1회·소량(페이지당 4건)만 요청한다. 알림 내용은 이미지 카드로 게시되어 텍스트 본문이 없다.
const SIREN_PAGE = 'https://portal.kosha.or.kr/archive/imprtnDsstrAlrame/CSADV50000';
async function koshaSiren(src, ctx) {
  const cfg = parseConfig(src);
  const endpoint = src.data.feedUrl || 'https://portal.kosha.or.kr/api/portal24/bizC/p/CSADV50000/selectImprtnDsstrSirnList';
  if (!/^https:\/\/portal\.kosha\.or\.kr\//.test(endpoint)) throw new Error('KOSHA 포털 주소만 사용할 수 있습니다.');
  const rows = Math.min(Number(cfg.rowsPerPage) || 8, 8); // 포털 화면 기본값 8건
  const maxPages = Math.min(Number(cfg.maxPages) || 6, 15);
  let page = Number(ctx.cursor?.page) || 1;
  const items = []; let total = null; let done = false; let prevFirst = null;
  for (let n = 0; n < maxPages; n++) {
    const res = await politeFetch(endpoint, {
      method: 'POST', timeoutMs: 40000, maxBytes: 20 * 1024 * 1024,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Referer: SIREN_PAGE },
      // resultPageTotalCnt가 없으면 포털이 page/rowsPerPage를 무시하고 최신 10건만 돌려준다(화면과 같은 형식으로 요청).
      body: JSON.stringify({ crtrDate: '', pstSeCd: '', tpbizCd: '', typeCd: '', sggCd: '', ocrnDate: '', page, resultPageTotalCnt: total || 0, rowsPerPage: rows }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = JSON.parse(res.text);
    if (j.result !== 'success') throw new Error(`KOSHA 포털 응답 오류: ${String(j.message || j.result || '').slice(0, 100)}`);
    const list = arr(j.payload?.imprtnDsstrSirnList);
    total = Number(j.payload?.totalCount ?? total);
    const first = list[0]?.imprtnDsstrSirnNo;
    if (n > 0 && first != null && first === prevFirst) { done = true; break; } // 페이지 이동이 반영되지 않으면 중단(중복 방지)
    prevFirst = first;
    let older = false;
    for (const r of list) {
      const no = r.imprtnDsstrSirnNo;
      const postedAt = toKstDate(r.frstRegDt);
      if (ctx.since && postedAt && postedAt < ctx.since) { older = true; continue; }
      const title = clean(r.imprtnDsstrSirnNm);
      const m = /\((\d{2})(\d{2})(\d{2})\)/.exec(title); // 제목의 (YYMMDD) = 재해 발생일 표기
      items.push({
        externalId: `kosha-siren:${no}`, url: `${SIREN_PAGE}?imprtnDsstrSirnNo=${no}`, title: `[KOSHA 중대재해 발생 알림] ${title}`,
        postedAt, occurredAt: m ? `20${m[1]}-${m[2]}-${m[3]}` : '', category: '재해사례',
        body: `KOSHA 산업안전포털 '중대재해 발생 알림(중대재해 사이렌)' 게시물입니다. 재해 내용은 원문 페이지의 이미지 카드로 게시되어 있어 텍스트로 수집되지 않았습니다. 원문에서 업종·재해유형·발생 개요를 확인하세요.\n※ 중대재해 사이렌은 동종·유사재해 예방을 위해 신속 전파하는 자료로, 고용노동부 공표 통계와 차이가 있을 수 있습니다(포털 안내문).`,
        attachments: [], extra: { koshaSirenNo: no, imageOnly: true },
      });
    }
    if (older || !list.length || (total != null && page * rows >= total)) { done = true; break; }
    page++;
    if (ctx.timeLeft() < 50000) break;
  }
  return { items, done, cursor: done ? null : { page }, note: `목록 ${items.length}건 확인(전체 ${total ?? '미확인'}건)`, ignoreSince: true };
}

// ───────── KOSHA 산업안전포털 공개 조회(연구보고서·교육자료·표준게시판) ─────────
// 포털 화면(SPA)이 로그인 없이 호출하는 공개 조회 API를 화면과 같은 형식으로 요청한다(2026-12 포털 스크립트에서 확인).
//  research : /api/portal24/bizV/p/VCPDG04001/searchRschList (산업안전보건연구원 연구보고서)
//  media    : /api/portal24/bizV/p/VCPDG01007/selectMediaList (안전보건 자료실 교재/교안 등, shpCd)
//  tboard   : /api/compn24/auth/stdtboard/process.do (표준게시판 bbsId — KRAS 자료실, 공지사항 등)
// 응답 구조가 바뀌면 '구조 변경 의심' 오류로 처리한다(빈 결과를 성공으로 보지 않음).
export const KOSHA_PORTAL = 'https://portal.kosha.or.kr';
const structErr = (msg) => Object.assign(new Error(`응답 구조 변경 의심: ${msg}`), { structure: true });
const keysOf = (o) => Object.keys(o || {}).sort().join(',');
const ymd = (v) => toKstDate(String(v || '').slice(0, 10).replace(/T.*/, ''));
const dtStamp = (v) => { const m = /^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/.exec(String(v || '')); return m ? `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ${m[4]}:${m[5] || '00'}` : ''}` : ''; };

function tboardBody(bbsId, page, rows) {
  const param = {
    common: { frontInfo: { viewId: '', menuId: '', siteId: '' }, frontAuthKey: '', auth: {}, securityInfo: {}, data: { pagingInfo: null, whereId: null, tboard: { systemCd: '20', channel: 'web', bbsId, bbsGrpId: '', serviceId: 'basicAccess' } } },
    service: { info: { id: '', type: '' }, data: { searchDefaultCndGrid: [{ curPageCo: page, recodePageCo: rows, rowsPerPage: rows, pstSeCd: '1200001', atcflCntSrchYn: 'Y', artclNoList: [], pstNoOrder: 'Y', isDesc: 'Y', sortType: '01', sortOrder: '1', isAddPstCn: 'N' }], searchArtclCndGrid: [] } },
  };
  return '_JSON=' + encodeURIComponent(encodeURIComponent(JSON.stringify(param)).replace(/'/g, '%27'));
}

async function koshaPortalPage(kind, endpoint, cfg, page, rows) {
  const isTb = kind === 'tboard';
  let body;
  if (kind === 'research') body = JSON.stringify({ page, rowsPerPage: rows, rschCd: 'all', rschRptpPlcyRschCd: '', startDt: 1989, endDt: new Date().getFullYear(), searchType: 'all', searchVal: '' });
  else if (kind === 'media') body = JSON.stringify({ shpCd: String(cfg.shpCd || '07'), searchCondition: 'all', searchValue: null, ascDesc: 'desc', page, rowsPerPage: rows });
  else body = tboardBody(String(cfg.bbsId), page, rows);
  const res = await politeFetch(endpoint, {
    method: 'POST', timeoutMs: 40000, maxBytes: 20 * 1024 * 1024,
    headers: { 'Content-Type': isTb ? 'application/x-www-form-urlencoded; charset=UTF-8' : 'application/json', Accept: 'application/json', chnlId: 'portal24', Referer: cfg.pageUrl ? new URL(cfg.pageUrl, KOSHA_PORTAL).toString() : `${KOSHA_PORTAL}/` },
    body,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let j; try { j = JSON.parse(res.text); } catch { throw structErr('JSON이 아닌 응답'); }
  if (isTb) {
    if (j.code !== 0 || !j.response) throw new Error(`KOSHA 게시판 응답 오류: ${String(j.message || j.code).slice(0, 100)}`);
    const R = j.response;
    if (!Array.isArray(R.pstNoGrid) || !Array.isArray(R.bbsPstGrid)) throw structErr('게시판 목록(pstNoGrid/bbsPstGrid) 없음');
    const byNo = new Map(R.bbsPstGrid.map((p) => [p.pstNo, p]));
    const list = R.pstNoGrid.map((b) => byNo.get(b.pstNo)).filter(Boolean);
    if (list.length && (list[0].pstNm === undefined || list[0].regYmd === undefined)) throw structErr('게시물 제목·등록일 항목 없음');
    return { list, total: Number(R.totalCnt ?? 0), shape: `tboard:${keysOf(list[0])}` };
  }
  if (j.result !== 'success') throw new Error(`KOSHA 포털 응답 오류: ${String(j.message || j.result || '').slice(0, 100)}`);
  const list = j.payload?.list;
  if (!Array.isArray(list)) throw structErr('payload.list 없음');
  const need = kind === 'research' ? ['rschRptpNo', 'rschRptpTtl'] : ['medSeq', 'medName'];
  if (list.length && need.some((k) => list[0][k] === undefined)) throw structErr(`필수 항목(${need.join('·')}) 없음`);
  return { list, total: Number(j.payload.totalCount ?? 0), shape: `${kind}:${keysOf(list[0])}` };
}

function koshaPortalItem(kind, r, cfg) {
  const label = cfg.titlePrefix ? `${cfg.titlePrefix} ` : '';
  if (kind === 'research') {
    const summary = htmlToText(r.rschRptpSmryCn || '').replace(/\s+/g, ' ').trim();
    return {
      externalId: `kosha-rsch:${r.rschRptpNo}`, url: `${KOSHA_PORTAL}/archive/research/Research-Data-Report1/Research-Data/Research-Report-Detail1?rschRptpNo=${r.rschRptpNo}`,
      title: `${label}${clean(r.rschRptpTtl)}`, postedAt: '', category: cfg.category || '연구보고서',
      body: [`연구자: ${clean(r.rschRptpRscrCn) || '미확인'}`, `연구 수행연도: ${r.rschRptpFlfmtYr || '미확인'}`, r.rschRptpKywdCn ? `중심어: ${clean(r.rschRptpKywdCn)}` : '', summary ? `요약: ${summary.slice(0, 6000)}` : '요약: 포털 목록에 요약이 없습니다. 원문에서 확인하세요.', '※ 포털 목록 API는 등록일을 제공하지 않아 게시일은 미확인으로 둡니다.'].filter(Boolean).join('\n'),
      attachments: [], extra: { rschRptpNo: r.rschRptpNo, researchYear: r.rschRptpFlfmtYr || '' },
    };
  }
  if (kind === 'media') {
    return {
      externalId: `kosha-media:${r.medSeq}`, url: `${KOSHA_PORTAL}/archive/cent-archive/master-arch/master-list5/master-detail5?medSeq=${r.medSeq}&shpCd=${encodeURIComponent(cfg.shpCd || '07')}`,
      title: `${label}${clean(r.medName)}`, postedAt: toKstDate(r.contsRegYmd) || ymd(r.frstRegDt), category: cfg.category || '교육자료',
      body: [clean(r.medNote), r.medKeyword ? `키워드: ${clean(r.medKeyword)}` : ''].filter(Boolean).join('\n'),
      attachments: [], extra: { medSeq: r.medSeq },
    };
  }
  const page = new URL(cfg.pageUrl, KOSHA_PORTAL).toString();
  return {
    externalId: `kosha-tboard:${cfg.bbsId}:${r.pstNo}`, url: `${page}?bbsId=${encodeURIComponent(cfg.bbsId)}&pstNo=${encodeURIComponent(r.pstNo)}`,
    title: `${label}${clean(r.pstNm)}`, postedAt: toKstDate(r.regYmd || r.pstgYmd), modifiedAt: toKstDate(String(r.lastMdfcnDt || '').slice(0, 8)), category: cfg.category || '',
    body: `KOSHA 산업안전포털 게시판 '${cfg.boardName || cfg.bbsId}' 게시물입니다. 게시판 목록 API는 제목·게시일·수정일만 제공하므로 본문과 첨부파일은 원문 페이지에서 확인하세요.\n등록일: ${toKstDate(r.regYmd) || '미확인'} · 최종 수정: ${dtStamp(r.lastMdfcnDt) || '미확인'}`,
    // 수정일시가 바뀌면 기존 자료 변경으로 감지한다
    version: String(r.lastMdfcnDt || ''), attachments: [], extra: { pstNo: r.pstNo, bbsId: cfg.bbsId, lastMdfcnDt: r.lastMdfcnDt || '', titleOnly: true },
  };
}

async function koshaPortal(src, ctx) {
  const cfg = parseConfig(src);
  if (cfg.__error) throw new Error(cfg.__error);
  const kind = cfg.kind;
  if (!['research', 'media', 'tboard'].includes(kind)) throw Object.assign(new Error('수집 세부 설정의 kind(research·media·tboard)가 필요합니다.'), { needsSetup: true });
  if (kind === 'tboard' && (!cfg.bbsId || !cfg.pageUrl)) throw Object.assign(new Error('표준게시판 수집에는 bbsId와 pageUrl(게시판 화면 경로)이 필요합니다.'), { needsSetup: true });
  const endpoint = src.data.feedUrl;
  const testHosts = String(process.env.ALLOW_PRIVATE_FETCH_HOSTS || '').split(',').filter(Boolean); // 자동 테스트용 모의 서버만
  if (!endpoint || !(endpoint.startsWith(`${KOSHA_PORTAL}/api/`) || testHosts.some((h) => endpoint.startsWith(`http://${h}/`)))) throw new Error('KOSHA 산업안전포털(portal.kosha.or.kr) 공개 조회 주소만 사용할 수 있습니다.');
  const rows = Math.min(Math.max(Number(cfg.rowsPerPage) || 10, 1), 20);
  const maxPages = Math.min(Number(cfg.maxPages) || 5, 30);
  const items = []; let total = null; let shape = ''; let done = false; let cut = false; let page = Number(ctx.cursor?.page) || 1; let prevFirst = null; let skipped = 0;
  for (let n = 0; n < maxPages; n++) {
    const r = await koshaPortalPage(kind, endpoint, cfg, page, rows);
    total = r.total; shape = shape || r.shape;
    const first = JSON.stringify(r.list[0] ? [r.list[0].rschRptpNo, r.list[0].medSeq, r.list[0].pstNo] : null);
    if (n > 0 && first === prevFirst) { done = true; break; } // 페이지 이동이 반영되지 않으면 중단(중복 방지)
    prevFirst = first;
    let kept = 0; let fresh = 0; let older = false;
    for (const row of r.list) {
      if (cfg.skipTranslated && row.langCrtrNtnltyNm) { skipped++; continue; } // 외국어 번역본 제외
      const it = koshaPortalItem(kind, row, cfg);
      const isNew = ctx.isNew(it);
      // 기존 자료는 기간과 관계없이 넘겨 수정 여부를 확인하고, 새 자료는 최초 수집 기간 안의 것만 저장
      if (isNew && it.postedAt && ctx.since && it.postedAt < ctx.since) { older = true; continue; }
      kept++; if (isNew) fresh++;
      items.push(it);
    }
    const end = !r.list.length || (total != null && page * rows >= total);
    if (end || older || (kept > 0 && fresh === 0 && n + 1 >= (Number(cfg.minPages) || 1))) { done = true; break; }
    page++;
    if (ctx.timeLeft() < 50000) { cut = true; break; }
  }
  // 최대 페이지까지 확인했으면 이번 실행은 완료(다음 실행은 최신 목록부터 다시 확인). 시간이 부족해 멈춘 경우만 이어서 처리.
  if (!cut) done = true;
  return { items, done, cursor: done ? null : { page }, shape, total, note: `목록 확인 ${items.length}건(전체 ${total ?? '미확인'}건${skipped ? `, 외국어 번역본 ${skipped}건 제외` : ''})`, ignoreSince: true };
}

// ───────── 웹페이지 변경 감지 ─────────
// 공식 API·RSS·게시판 목록이 없는 안내 페이지(제도·심사기준 등)를 정해진 주기로 읽어 본문이 바뀌었는지 확인한다.
// robots.txt 허용·허용 도메인만 대상으로 하며, 변경 시 기존 자료의 변경 이력으로 남긴다(내용을 생성하지 않음).
async function pageWatch(src, ctx) {
  const cfg = parseConfig(src);
  if (cfg.__error) throw new Error(cfg.__error);
  const url = src.data.feedUrl;
  if (!hostAllowed(src, url)) throw new Error('허용 도메인 밖의 주소입니다.');
  const rb = await checkRobots(url);
  if (!rb.allowed) throw new Error('robots.txt에서 이 페이지 수집을 허용하지 않습니다. 수집을 중단합니다.');
  const res = await politeFetch(url, { timeoutMs: 30000, maxBytes: 5 * 1024 * 1024 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let html = res.text;
  if (cfg.bodyStart) {
    const a = html.indexOf(cfg.bodyStart);
    if (a < 0) throw structErr(`본문 시작 표식(${String(cfg.bodyStart).slice(0, 40)})을 찾지 못함`);
    const b = cfg.bodyEnd ? html.indexOf(cfg.bodyEnd, a) : -1;
    html = html.slice(a, b > a ? b : undefined);
  }
  const text = htmlToText(html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  const min = Number(cfg.minChars) || 200;
  if (text.length < min) throw structErr(`본문이 ${text.length}자로 너무 짧음(스크립트로 그리는 화면이거나 구조가 바뀜)`);
  const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);
  const title = cfg.title || `${src.data.name} 안내 페이지`;
  return {
    items: [{ externalId: `page:${url}`, url, title: `[페이지 감시] ${title}`, postedAt: '', category: cfg.category || '', body: text.slice(0, 8000), version: hash, attachments: [], extra: { pageHash: hash, pageChars: text.length } }],
    done: true, shape: `page:${cfg.bodyStart ? 'marked' : 'full'}`, total: 1, note: `페이지 본문 ${text.length}자 확인(지문 ${hash})`, ignoreSince: true,
  };
}

export const ADAPTERS = {
  'KOSHA 중대재해 사이렌(포털 공개 조회)': koshaSiren,
  'RSS/Atom 자동': rss,
  '공개 게시판(HTML)': htmlBoard,
  '공식 Open API(공공데이터포털)': dataGoKr,
  '공개 데이터 파일': dataFile,
  '뉴스 검색 API(네이버)': naverNews,
  'KOSHA 산업안전포털 공개 조회(게시판·자료실)': koshaPortal,
  '웹페이지 변경 감지': pageWatch,
};
