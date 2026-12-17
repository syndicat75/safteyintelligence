// 백그라운드 작업: 알림 생성, RSS/Atom 자동 수집
import crypto from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { now, getSettings, allRecords, createRecord, updateRecord, getRecord, cachedUsers, commit } from './store.js';
import { fdb } from './firebase.js';
import { kstToday, daysBetween, titleOf, isOverdue, ENTITIES } from '../shared/schema.js';
import { safeFetch } from './netguard.js';

// ───────── 알림 (users/{uid}/notifications) ─────────
// 같은 대상·같은 시점 알림은 한 번만 만든다: 보낸 키는 meta/notify 문서에 기록(오래된 키는 정리).
const keyHash = (k) => crypto.createHash('sha1').update(k).digest('hex').slice(0, 20);
function makeNotifier(sentKeys) {
  const pending = [];
  const notifyAll = (kind, title, body, link, key) => {
    const h = keyHash(key);
    if (sentKeys[h]) return 0;
    sentKeys[h] = kstToday();
    pending.push({ id: h, kind, title, body: body || '', link: link || '', dedup_key: key, created_at: now(), read_at: null });
    return 1;
  };
  return { notifyAll, pending };
}
async function flushNotifications(pending, sentKeys) {
  if (!pending.length) return;
  const users = cachedUsers().filter((u) => u.active !== false);
  const writer = fdb().bulkWriter();
  for (const u of users) for (const n of pending) writer.set(fdb().doc(`users/${u.uid}/notifications/${n.id}`), n);
  // 400일 지난 키 정리
  const cutoff = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
  for (const [k, d] of Object.entries(sentKeys)) if (d < cutoff) delete sentKeys[k];
  writer.set(fdb().doc('meta/notify'), { keys: sentKeys, lastRunAt: now() });
  await writer.close();
}
export async function notifyOnce(kind, title, body, link, key) {
  const snap = await fdb().doc('meta/notify').get();
  const sent = (snap.exists && snap.data().keys) || {};
  const { notifyAll, pending } = makeNotifier(sent);
  notifyAll(kind, title, body, link, key);
  await flushNotifications(pending, sent);
}

const linkOf = (rec) => `/${ENTITIES[rec.type].path}/${rec.id}`;

function thresholdHit(daysLeft, thresholds) {
  // 남은 일수가 해당되는 가장 작은 기준(예: 7일 이내 → 7)을 반환
  const sorted = [...thresholds].map(Number).filter((n) => n >= 0).sort((a, b) => a - b);
  for (const t of sorted) if (daysLeft <= t) return t;
  return null;
}

// 알림 점검. force가 아니면 10분 이내 재실행하지 않는다(서버리스 환경에서 상주 타이머 대신 사용).
export async function runNotifier({ force = false } = {}) {
  const snap = await fdb().doc('meta/notify').get();
  const meta = snap.exists ? snap.data() : {};
  if (!force && meta.lastRunAt && Date.now() - new Date(meta.lastRunAt).getTime() < 10 * 60 * 1000) return 0;
  const sentKeys = meta.keys || {};
  const { notifyAll, pending } = makeNotifier(sentKeys);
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
    const fin = await fdb().collection('reports').where('ym', '==', prev).get();
    if (!fin.docs.some((d) => d.data().status === 'final')) n += notifyAll('report', `${prev} 월간 보고서 작성일 도래`, `매월 ${s.reportDay}일 기준 작성 대상입니다.`, '/reports', `report:${prev}`);
  }
  await flushNotifications(pending, sentKeys);
  return n;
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
    await logCollect(src.id, { at, ok: false, message: msg });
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
        await createRecord('inbox', { title: it.title, sourceId: src.id, url: it.url, publishedAt: toDate(it.date), summary: it.summary, status: '검토 대기', important, changed: false }, { extra: { hash, sig } });
        added++;
      } else if (prev.data.sig && prev.data.sig !== sig) {
        updateRecord(prev.id, { title: it.title, summary: it.summary, publishedAt: toDate(it.date), changed: true, status: prev.data.status === '제외' ? '검토 대기' : prev.data.status }, { extra: { sig } });
        changed++;
      }
    }
    await commit();
    await logCollect(src.id, { at, ok: true, message: `${items.length}건 확인`, new_count: added, changed_count: changed });
    return { total: items.length, added, changed };
  } catch (e) {
    const msg = e.name === 'AbortError' ? '응답 시간 초과' : e.message;
    await logCollect(src.id, { at, ok: false, message: msg });
    await notifyOnce('collect-fail', '자동 정보 수집 실패', `${d.name}: ${msg}`, `/sources/${src.id}`, `cfail:${src.id}:${kstToday()}`).catch(() => {});
    throw new Error(msg);
  }
}

// 수집 로그(collect_logs)와 수집처별 최근 상태(collect_status/{sourceId})
async function logCollect(sourceId, log) {
  const row = { source_id: sourceId, new_count: 0, changed_count: 0, ...log };
  await fdb().collection('collect_logs').add(row);
  const patch = { lastAttemptAt: log.at, lastOk: !!log.ok, lastMessage: log.message || '' };
  if (log.ok) patch.lastSuccessAt = log.at;
  await fdb().doc(`collect_status/${sourceId}`).set(patch, { merge: true });
}
export async function collectStatusAll() {
  const snap = await fdb().collection('collect_status').get();
  const m = new Map(snap.docs.map((d) => [Number(d.id), d.data()]));
  return allRecords({ type: 'source' }).map((r) => ({ id: r.id, lastSuccessAt: null, lastAttemptAt: null, lastOk: null, lastMessage: '', ...(m.get(r.id) || {}) }));
}
export async function collectLogs(sourceId) {
  const snap = await fdb().collection('collect_logs').orderBy('at', 'desc').limit(sourceId ? 500 : 200).get();
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data(), ok: d.data().ok ? 1 : 0 }));
  if (sourceId) rows = rows.filter((r) => r.source_id === sourceId).slice(0, 100);
  return rows;
}

export async function runCollector() {
  if (!getSettings().collectorEnabled) return { skipped: '자동 수집 사용 안 함' };
  const status = new Map((await collectStatusAll()).map((x) => [x.id, x]));
  const results = [];
  for (const src of allRecords({ type: 'source' })) {
    const d = src.data;
    if (!d.active || d.method !== 'RSS/Atom 자동' || !d.feedUrl) continue;
    const lc = status.get(src.id) || {};
    const due = !lc.lastAttemptAt || Date.now() - new Date(lc.lastAttemptAt).getTime() >= (Number(d.intervalHours) || 24) * 3600000;
    if (!due) continue;
    try { results.push({ id: src.id, ...(await collectSource(src.id)) }); } catch (e) { results.push({ id: src.id, error: e.message }); }
  }
  return { results };
}
