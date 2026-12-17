// 백그라운드 작업: 알림 생성, RSS/Atom 자동 수집
import crypto from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { db, now, getSettings, allRecords, createRecord, updateRecord, getRecord } from './db.js';
import { kstToday, daysBetween, titleOf, isOverdue, ENTITIES } from '../shared/schema.js';
import { safeFetch } from './netguard.js';

let broadcaster = () => {};
export function setBroadcaster(fn) { broadcaster = fn; }

// ───────── 알림 ─────────
function notifyAll(kind, title, body, link, key) {
  const users = db.prepare('SELECT id FROM users WHERE active = 1').all();
  let created = 0;
  const stmt = db.prepare(`INSERT OR IGNORE INTO notifications(user_id, kind, title, body, link, dedup_key, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)`);
  for (const u of users) {
    const r = stmt.run(u.id, kind, title, body || '', link || '', key, now());
    created += Number(r.changes);
  }
  return created;
}

const linkOf = (rec) => `/${ENTITIES[rec.type].path}/${rec.id}`;

function thresholdHit(daysLeft, thresholds) {
  // 남은 일수가 해당되는 가장 작은 기준(예: 7일 이내 → 7)을 반환
  const sorted = [...thresholds].map(Number).filter((n) => n >= 0).sort((a, b) => a - b);
  for (const t of sorted) if (daysLeft <= t) return t;
  return null;
}

export function runNotifier() {
  const s = getSettings();
  const today = kstToday();
  const th = s.alertDays?.length ? s.alertDays : [30, 14, 7, 1];
  let n = 0;
  const recs = allRecords();
  for (const r of recs) {
    const d = r.data;
    const title = titleOf(r);
    const demoTag = r.demo ? '[DEMO] ' : '';
    if (r.type === 'info') {
      if (d.priority === '긴급' || d.priority === '중요') {
        n += notifyAll('important', `${demoTag}${d.priority} 정보 등록`, title, linkOf(r), `imp:${r.id}`);
      }
      if (['신규 등록', '검토 예정'].includes(d.reviewStatus)) {
        const age = daysBetween(r.createdAt.slice(0, 10), today);
        if (age >= (s.unreviewedDays ?? 3)) n += notifyAll('unreviewed', `${demoTag}검토 미완료 정보 (${age}일 경과)`, title, linkOf(r), `unrev:${r.id}`);
      }
      for (const [k, lbl] of [['effectiveAt', '시행일'], ['applyAt', '적용일']]) {
        if (d[k] && d[k] >= today) {
          const t = thresholdHit(daysBetween(today, d[k]), th);
          if (t !== null) n += notifyAll('effective', `${demoTag}${lbl} 임박 (D-${daysBetween(today, d[k])})`, title, linkOf(r), `eff:${r.id}:${k}:${d[k]}:${t}`);
        }
      }
    }
    if (r.type === 'law_change') {
      const sig = crypto.createHash('md5').update(`${d.before}|${d.after}|${d.effectiveAt}`).digest('hex').slice(0, 10);
      n += notifyAll('law', `${demoTag}법령·지침 변경사항 등록/변경`, title, linkOf(r), `law:${r.id}:${sig}`);
      if (d.effectiveAt && d.effectiveAt >= today) {
        const t = thresholdHit(daysBetween(today, d.effectiveAt), th);
        if (t !== null) n += notifyAll('effective', `${demoTag}법령 시행일 임박 (D-${daysBetween(today, d.effectiveAt)})`, title, linkOf(r), `eff:${r.id}:${d.effectiveAt}:${t}`);
      }
    }
    if (r.type === 'task' && isOverdue(r, today)) {
      n += notifyAll('overdue', `${demoTag}기한 초과 업무`, `${title} (완료 예정일 ${d.dueAt})`, linkOf(r), `overdue:${r.id}:${d.dueAt}`);
    }
    if (r.type === 'cert') {
      for (const [k, lbl] of [['auditAt', '심사 예정일'], ['validUntil', '인정 유효기간 만료']]) {
        if (d[k] && d[k] >= today) {
          const t = thresholdHit(daysBetween(today, d[k]), th);
          if (t !== null) n += notifyAll('cert', `${demoTag}${lbl} 임박 (D-${daysBetween(today, d[k])})`, title, linkOf(r), `cert:${r.id}:${k}:${d[k]}:${t}`);
        }
      }
    }
    if (r.type === 'content' && d.dueAt && d.dueAt >= today && !['제작 완료', '배포 완료', '보류'].includes(d.status)) {
      const t = thresholdHit(daysBetween(today, d.dueAt), th);
      if (t !== null) n += notifyAll('content', `${demoTag}콘텐츠 제작 일정 임박 (D-${daysBetween(today, d.dueAt)})`, title, linkOf(r), `cnt:${r.id}:${d.dueAt}:${t}`);
    }
    if (r.type === 'inbox' && r.data.status === '검토 대기' && r.data.important) {
      n += notifyAll('collect', '자동 수집: 중요 키워드 포함 신규 자료', title, '/inbox', `inb:${r.id}`);
    }
  }
  // 월간 보고서 작성일 도래: 매월 reportDay 이후 전월 보고서가 확정되지 않은 경우
  const [y, m, dd] = today.split('-').map(Number);
  if (dd >= (s.reportDay || 5)) {
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    const fin = db.prepare(`SELECT id FROM reports WHERE ym = ? AND status = 'final'`).get(prev);
    if (!fin) n += notifyAll('report', `${prev} 월간 보고서 작성일 도래`, `매월 ${s.reportDay}일 기준 작성 대상입니다.`, '/reports', `report:${prev}`);
  }
  if (n) broadcaster('notifications', { count: n });
  return n;
}

let notifyTimer = null;
export function scheduleNotify() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => { try { runNotifier(); } catch (e) { console.error('notifier', e); } }, 1500);
}

// ───────── 자동 수집 (RSS/Atom) ─────────
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text' });
const text = (v) => (v == null ? '' : typeof v === 'object' ? (v['#text'] ?? '') : String(v)).toString().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export function parseFeed(xml) {
  const j = parser.parse(xml);
  const items = [];
  const arr = (x) => (x ? (Array.isArray(x) ? x : [x]) : []);
  if (j.rss?.channel) {
    for (const it of arr(j.rss.channel.item)) {
      items.push({ title: text(it.title), url: text(it.link), date: text(it.pubDate || it['dc:date']), summary: text(it.description).slice(0, 2000), guid: text(it.guid) });
    }
  } else if (j.feed) {
    for (const it of arr(j.feed.entry)) {
      const links = arr(it.link);
      const href = (links.find((l) => !l['@rel'] || l['@rel'] === 'alternate') || links[0] || {})['@href'] || '';
      items.push({ title: text(it.title), url: href, date: text(it.updated || it.published), summary: text(it.summary || it.content).slice(0, 2000), guid: text(it.id) });
    }
  } else if (j['rdf:RDF']) {
    for (const it of arr(j['rdf:RDF'].item)) items.push({ title: text(it.title), url: text(it.link), date: text(it['dc:date']), summary: text(it.description).slice(0, 2000), guid: '' });
  } else {
    throw new Error('RSS/Atom 형식이 아닙니다.');
  }
  return items.filter((i) => i.title);
}

function toDate(s) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(d);
}

export async function collectSource(sourceId) {
  const src = getRecord(sourceId);
  if (!src || src.type !== 'source') throw new Error('수집처를 찾을 수 없습니다.');
  const d = src.data;
  const at = now();
  if (!d.feedUrl) {
    const msg = 'RSS/Atom 피드 URL이 설정되지 않아 자동 수집을 실행할 수 없습니다.';
    db.prepare('INSERT INTO collect_logs(source_id, at, ok, message) VALUES(?, ?, 0, ?)').run(src.id, at, msg);
    throw new Error(msg);
  }
  try {
    const res = await safeFetch(d.feedUrl, { timeoutMs: 15000, maxBytes: 5 * 1024 * 1024 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parseFeed(res.text);
    const existing = new Map(allRecords({ type: 'inbox', includeDeleted: true }).map((r) => [r.data.hash || '', r]));
    const infoUrls = new Set(allRecords({ type: 'info' }).map((r) => r.data.url).filter(Boolean));
    const kws = (d.keywords || []).map((k) => k.toLowerCase());
    let added = 0; let changed = 0;
    for (const it of items.slice(0, 200)) {
      const hash = crypto.createHash('sha1').update(`${src.id}|${it.guid || it.url || it.title}`).digest('hex');
      const sig = crypto.createHash('md5').update(`${it.title}|${it.summary}|${it.date}`).digest('hex');
      const important = kws.some((k) => it.title.toLowerCase().includes(k));
      const prev = existing.get(hash);
      if (!prev) {
        if (it.url && infoUrls.has(it.url)) continue; // 이미 정식 등록된 원문
        createRecord('inbox', { title: it.title, sourceId: src.id, url: it.url, publishedAt: toDate(it.date), summary: it.summary, status: '검토 대기', important, changed: false }, { extra: { hash, sig } });
        added++;
      } else if (prev.data.sig && prev.data.sig !== sig) {
        updateRecord(prev.id, { title: it.title, summary: it.summary, publishedAt: toDate(it.date), changed: true, status: prev.data.status === '제외' ? '검토 대기' : prev.data.status }, { extra: { sig } });
        changed++;
      }
    }
    db.prepare('INSERT INTO collect_logs(source_id, at, ok, message, new_count, changed_count) VALUES(?, ?, 1, ?, ?, ?)').run(src.id, at, `${items.length}건 확인`, added, changed);
    broadcaster('changed', { type: 'inbox' });
    scheduleNotify();
    return { total: items.length, added, changed };
  } catch (e) {
    const msg = e.name === 'AbortError' ? '응답 시간 초과' : e.message;
    db.prepare('INSERT INTO collect_logs(source_id, at, ok, message) VALUES(?, ?, 0, ?)').run(src.id, at, msg);
    notifyAll('collect-fail', '자동 정보 수집 실패', `${d.name}: ${msg}`, `/sources/${src.id}`, `cfail:${src.id}:${kstToday()}`);
    broadcaster('notifications', {});
    throw new Error(msg);
  }
}

export function lastCollect(sourceId) {
  const ok = db.prepare('SELECT at FROM collect_logs WHERE source_id = ? AND ok = 1 ORDER BY id DESC LIMIT 1').get(sourceId);
  const last = db.prepare('SELECT at, ok, message FROM collect_logs WHERE source_id = ? ORDER BY id DESC LIMIT 1').get(sourceId);
  return { lastSuccessAt: ok?.at || null, lastAttemptAt: last?.at || null, lastOk: last ? !!last.ok : null, lastMessage: last?.message || '' };
}

export async function runCollector() {
  if (!getSettings().collectorEnabled) return;
  for (const src of allRecords({ type: 'source' })) {
    const d = src.data;
    if (!d.active || d.method !== 'RSS/Atom 자동' || !d.feedUrl) continue;
    const lc = lastCollect(src.id);
    const due = !lc.lastAttemptAt || Date.now() - new Date(lc.lastAttemptAt).getTime() >= (Number(d.intervalHours) || 24) * 3600000;
    if (!due) continue;
    try { await collectSource(src.id); } catch { /* 로그에 기록됨 */ }
  }
}

export function startJobs() {
  setTimeout(() => { try { runNotifier(); } catch (e) { console.error(e); } }, 3000);
  setInterval(() => { try { runNotifier(); } catch (e) { console.error(e); } }, 10 * 60 * 1000);
  setInterval(() => { runCollector().catch((e) => console.error('collector', e)); }, 15 * 60 * 1000);
  setTimeout(() => { runCollector().catch(() => {}); }, 10000);
}
