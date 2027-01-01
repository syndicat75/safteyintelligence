// 백그라운드 작업: 알림 생성, RSS/Atom 자동 수집
import crypto from 'node:crypto';
import { now, getSettings, allRecords, cachedUsers, bumpState, getRecord } from './store.js';
import { fdb } from './firebase.js';
import { canSee } from './access.js';
import { certAlertHits, CERT_CLOSED } from '../shared/cert.js';
import { kstToday, daysBetween, titleOf, isOverdue, ENTITIES, FLOW_CLOSED } from '../shared/schema.js';

// ───────── 알림 (users/{uid}/notifications) ─────────
// 같은 대상·같은 시점 알림은 한 번만 만든다: 보낸 키는 meta/notify 문서에 기록(오래된 키는 정리).
const keyHash = (k) => crypto.createHash('sha1').update(k).digest('hex').slice(0, 20);
function makeNotifier(sentKeys) {
  const pending = [];
  // to: 받는 사용자 uid 목록(없으면 전체 사용자). 빈 배열이면 보내지 않는다.
  const notifyAll = (kind, title, body, link, key, to = null) => {
    if (Array.isArray(to) && !to.length) return 0;
    const h = keyHash(key);
    if (sentKeys[h]) return 0;
    sentKeys[h] = kstToday();
    pending.push({ id: h, kind, title, body: body || '', link: link || '', dedup_key: key, created_at: now(), read_at: null, to });
    return 1;
  };
  return { notifyAll, pending };
}
// 알림 링크(/<경로>/<번호>)가 가리키는 자료 — 자료가 아닌 화면 링크는 null
const recOfLink = (link) => { const m = /^\/[a-z-]+\/(\d+)$/.exec(link || ''); return m ? getRecord(Number(m[1])) : null; };
async function flushNotifications(pending, sentKeys) {
  if (!pending.length) return;
  const users = cachedUsers().filter((u) => u.active !== false);
  const writer = fdb().bulkWriter();
  for (const { to, ...n } of pending) {
    // 5.5-B·Q 전체 알림(to 없음)은 사업장 계정에게는 볼 수 있는 자료의 알림만 보낸다
    // (다른 사업장 업무·인정심사, 수집함·수집처·보고서처럼 열 수 없는 화면의 알림이 가지 않게)
    const targets = Array.isArray(to) ? users.filter((u) => to.includes(u.uid)) : users.filter((u) => u.role !== 'site' || canSee(u, recOfLink(n.link)));
    for (const u of targets) writer.set(fdb().doc(`users/${u.uid}/notifications/${n.id}`), n);
  }
  // 400일 지난 키 정리
  const cutoff = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
  for (const [k, d] of Object.entries(sentKeys)) if (d < cutoff) delete sentKeys[k];
  writer.set(fdb().doc('meta/notify'), { keys: sentKeys, lastRunAt: now() });
  await writer.close();
  await bumpState('notifyRev').catch(() => {});
}
export async function notifyOnce(kind, title, body, link, key, to = null) {
  const snap = await fdb().doc('meta/notify').get();
  const sent = (snap.exists && snap.data().keys) || {};
  const { notifyAll, pending } = makeNotifier(sent);
  notifyAll(kind, title, body, link, key, to);
  await flushNotifications(pending, sent);
}

const linkOf = (rec) => `/${ENTITIES[rec.type].path}/${rec.id}`;

function thresholdHit(daysLeft, thresholds) {
  // 남은 일수가 해당되는 가장 작은 기준(예: 7일 이내 → 7)을 반환
  const sorted = [...thresholds].map(Number).filter((n) => n >= 0).sort((a, b) => a - b);
  for (const t of sorted) if (daysLeft <= t) return t;
  return null;
}

// 사업장 배정 업무 알림 대상: 해당 사업장 담당자 + 업무 담당자(+ 기한 초과는 요청자)
export function taskAudience(r, { hq = false } = {}) {
  const users = cachedUsers().filter((u) => u.active !== false);
  const ids = new Set();
  if (r.data.site) for (const u of users) if (u.role === 'site' && (u.siteIds || []).map(Number).includes(Number(r.data.site))) ids.add(u.uid);
  if (r.data.assignee) ids.add(r.data.assignee);
  if (hq) {
    const parent = r.data.parentTask ? allRecords({ type: 'task' }).find((x) => x.id === Number(r.data.parentTask)) : null;
    for (const uid of [r.data.requester, parent?.data.requester, parent?.data.assignee]) if (uid) ids.add(uid);
  }
  return [...ids].filter((uid) => users.some((u) => u.uid === uid));
}
const TASK_DUE = [14, 7, 3, 1, 0];
function taskReminders(r, today, notifyAll) {
  const d = r.data;
  if (FLOW_CLOSED.includes(d.flow) || d.flow === '초안') return 0;
  if (!d.parentTask && allRecords({ type: 'task' }).some((c) => Number(c.data.parentTask) === r.id)) return 0; // 공통 업무는 사업장별 업무로 알림
  const title = titleOf(r); const link = linkOf(r);
  let n = 0;
  if (d.flow === '조치 요청' && d.requestedAt && daysBetween(d.requestedAt, today) >= 1) n += notifyAll('task', '업무 접수 요청', title, link, `taccept:${r.id}:${d.requestedAt}`, taskAudience(r));
  if (d.dueAt && d.dueAt >= today && !['조치결과 제출', '본사 검토 중'].includes(d.flow)) {
    const left = daysBetween(today, d.dueAt);
    const t = thresholdHit(left, TASK_DUE); // 하루 건너뛰어도 가장 가까운 기준으로 한 번만
    if (t !== null) n += notifyAll('task', t === 0 ? '업무 완료기한 당일' : `업무 완료기한 D-${t}`, title, link, `tdue:${r.id}:${d.dueAt}:${t}`, taskAudience(r));
  }
  if (isOverdue(r, today)) n += notifyAll('overdue', '기한 초과 업무', `${title} (완료기한 ${d.dueAt})`, link, `overdue:${r.id}:${d.dueAt}`, taskAudience(r, { hq: true }));
  return n;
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
    if (r.type === 'task' && d.flow && !r.demo) { n += taskReminders(r, today, notifyAll); continue; }
    // 7-M 현장점검 개선조치 기한 임박(완료·해당 없음 제외)
    if (r.type === 'task' && d.inspectId && d.dueAt && d.dueAt >= today && !['완료', '해당 없음'].includes(d.actionState)) {
      const t = thresholdHit(daysBetween(today, d.dueAt), th);
      if (t !== null) n += notifyAll('overdue', `${demoTag}개선조치 기한 임박 (D-${daysBetween(today, d.dueAt)})`, `${d.inspectNo || ''} ${title}`.trim(), linkOf(r), `insact:${r.id}:${d.dueAt}:${t}`);
    }
    if (r.type === 'task' && isOverdue(r, today)) {
      n += notifyAll('overdue', `${demoTag}기한 초과 업무`, `${title} (완료 예정일 ${d.dueAt})`, linkOf(r), `overdue:${r.id}:${d.dueAt}`);
    }
    if (r.type === 'cert' && !r.demo && !CERT_CLOSED.includes(d.status)) {
      // 사업장별 알림 기준(D-180~D-1 중 선택, 비워 두면 전체)
      for (const h of certAlertHits(r, today)) n += notifyAll('cert', `${h.label} D-${h.left}`, title, linkOf(r), `cert:${r.id}:${h.key}:${h.date}:${h.left}`);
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

// ───────── 자동 수집 → server/collect/* 로 이동 ─────────
export { collectStatusAll, collectLogs, collectMeta, runCollection, requestRecollect } from './collect/runner.js';
export { parseFeed } from './collect/adapters.js';

// 수집 작업 중 여러 알림을 한 번에 저장(같은 키는 한 번만)
export async function notifyBatch() {
  const snap = await fdb().doc('meta/notify').get();
  const sent = (snap.exists && snap.data().keys) || {};
  const { notifyAll, pending } = makeNotifier(sent);
  return {
    notify: async (kind, title, body, link, key) => notifyAll(kind, title, body, link, key),
    flush: async () => { await flushNotifications(pending, sent); return pending.length; },
  };
}
