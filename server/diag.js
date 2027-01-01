import { failureStreaks } from '../shared/incidents.js';
import {schedule} from '../shared/schedule.js';
// 3.5-L 시스템 상태 진단 · 3.5-M 초기 설정 도우미 — 관리자 전용.
// 저장된 상태(Firestore meta·수집 상태·사용량)와 환경변수 '설정 여부'만 모은다. 외부 API를 호출하지 않는다(유료 호출 없음).
import { fdb, firebaseStatus } from './firebase.js';
import { getSettings, allRecords, cachedUsers, now } from './store.js';
import { aiStatus } from './ai.js';
import { aiUsage } from './collect/analyze.js';
import { collectStatusAll, collectMeta } from './collect/runner.js';
import { collectEnv } from './collect/routes.js';
import { sourceHealth, healthSummary } from '../shared/sourceHealth.js';
import { diagnose, setupGuide } from '../shared/sysDiag.js';
import { aiStateCounts } from '../shared/aiState.js';

// 운영 작업 기록(백업·보안 규칙 배포) — 새 문서 meta/admin_ops, 기존 데이터 영향 없음
export async function recordAdminOp(patch) {
  try { await fdb().doc('meta/admin_ops').set({ ...patch }, { merge: true }); } catch (e) { console.error('admin_ops', e.message); }
}

const kindOf = (m = '') => (/국가법령정보센터/.test(m) ? 'law' : /공공데이터포털/.test(m) ? 'datagokr' : /네이버/.test(m) ? 'naver' : '');

export async function diagFacts() {
  const s = getSettings();
  const [statuses, meta, usage, qSnap, opsSnap,ledger] = await Promise.all([
    collectStatusAll(), collectMeta(), aiUsage().catch(() => null), fdb().doc('meta/ai_queue').get(), fdb().doc('meta/admin_ops').get(), fdb().doc('meta/analysis_schedule').get(),
  ]);
  const byId = new Map(statuses.map((x) => [Number(x.id), x]));
  const srcs = allRecords({ type: 'source' }).filter((r) => !r.demo && r.data.active);
  const rows = []; const apis = {};
  for (const src of srcs) {
    const st = byId.get(src.id) || {};
    const h = sourceHealth(src, { ...st, auto: st.auto ?? true }, { collectorEnabled: s.collectorEnabled !== false, running: !!meta.running });
    if (h.code === 'manual') continue;
    rows.push(h);
    const k = kindOf(src.data.method);
    if (k) {
      const a = (apis[k] ||= { okAt: null, fail: null });
      if (st.lastSuccessAt && (!a.okAt || st.lastSuccessAt > a.okAt)) a.okAt = st.lastSuccessAt;
      if (st.lastOk === false && !st.needsSetup && !a.fail) a.fail = st.lastMessage || '실패';
    }
  }
  const sum = healthSummary(rows);
  const inbox = allRecords({ type: 'inbox' }).filter((r) => !r.demo && r.data.status !== '제외');
  const runs = qSnap.exists ? qSnap.data().runs || [] : [];
  const lastRun = runs[0] || null;
  const scheduled = runs.find(r => ['morning','midday','afternoon'].includes(r.mode));
  const ops = opsSnap.exists ? opsSnap.data() : {};
  const cc = s.costConfig || {};
  return {
    at: now(), schedule:schedule(ledger.data()),
    firebase: { configured: firebaseStatus().configured, emulator: firebaseStatus().emulator },
    env: collectEnv(),
    collectorEnabled: s.collectorEnabled !== false,
    collect: { lastRunAt: meta.lastRunAt || null, lastTrigger: meta.lastTrigger || null, lastCronAt: meta.lastCronAt || (meta.lastTrigger === 'cron' ? meta.lastRunAt : null) || null, pending: (meta.pending || []).length },
    sources: { total: rows.length, ...sum },
    apis,
    ai: { unavailable:!usage, configured: aiStatus().enabled, paused: s.aiAutoEnabled === false || s.limits3?.autoAnalyze === false, lastAt: usage?.lastAt || null, lastModel: usage?.lastModel || null,
      blockedUntil: usage?.blockedUntil || null, todayCalls: usage?.today?.calls || 0, todayFail: usage?.today?.fail || 0 },
    analysisCron: scheduled ? { failed:scheduled.failed||0,analyzed:scheduled.analyzed||0,reused:scheduled.reused||0,at:scheduled.at, running:!!scheduled.running, deadline:scheduled.deadline, reason:scheduled.stoppedBy || null } : null,
    aiQueue: { running:!!lastRun?.running,deadline:lastRun?.deadline,...(() => { const c = aiStateCounts(inbox); return { wait: c.pending, hold: c.hold, fail: c.fail }; })(), lastRunAt: lastRun?.at || lastRun?.startedAt || null, lastStop: lastRun?.stoppedBy || null },
    ops: { backupAt: ops.backupAt || null, rulesAt: ops.rulesAt || null, rulesOk: !!ops.rulesOk },
    guardians: !!s.guardians?.enabled,
    cost: { rated: !!(cc.aiInPer1M || cc.fsReadPer100k), budget: !!cc.monthlyBudget },
    orgName: !!String(s.orgName || '').trim(),
    sites: allRecords({ type: 'site' }).filter((r) => !r.demo && r.data.active !== false).length,
    users: cachedUsers().filter((u) => u.active !== false).length,
    masters: ['process', 'equipment'].reduce((n, t) => n + allRecords({ type: t }).filter((r) => !r.demo).length, 0),
  };
}

// 5.5-R 장애·실패 작업 목록: 최근 수집 기록 500건, AI 예약 실행 기록, 자동화 마지막 결과
export async function incidentFacts() {
  const [logs, q, autos] = await Promise.all([
    fdb().collection('collect_logs').orderBy('at', 'desc').limit(500).get(), fdb().doc('meta/ai_queue').get(), fdb().collection('automations').get(),
  ]);
  const src = new Map(allRecords({ type: 'source' }).map((r) => [r.id, r]));
  const events = [];
  for (const d of logs.docs) {
    const l = d.data(); const s = src.get(Number(l.source_id));
    if (s && !s.demo) events.push({ kind: '정보 수집', target: s.data.name, at: l.at, ok: !!l.ok, message: String(l.message || '').slice(0, 300), link: `/sources/${s.id}` });
  }
  for (const r of q.exists ? q.data().runs || [] : []) {
    if (r.running) continue;
    events.push({ kind: 'AI 분석', target: 'AI 대기열 실행', at: r.at || r.startedAt, ok: !r.failed, message: `분석 실패 ${r.failed || 0}건${r.stoppedBy ? ` · ${r.stoppedBy}` : ''}`, link: '/ai-center' });
  }
  for (const d of autos.docs) {
    const a = d.data();
    if (a.lastRunAt) events.push({ kind: '자동화', target: a.name || d.id, at: a.lastRunAt, ok: !a.lastResult?.errors, message: `실행 오류 ${a.lastResult?.errors || 0}건`, link: '/automations' });
  }
  const list = failureStreaks(events);
  return { at: now(), list: list.slice(0, 100), open: list.filter((x) => !x.recoveredAt).length, repeated: list.filter((x) => x.repeated).length, scanned: events.length };
}

export function registerDiagRoutes(app, { wrap, requireAdmin }) {
  app.get('/api/system/incidents', requireAdmin, wrap(async (_req, res) => res.json(await incidentFacts())));
  app.get('/api/system/diag', requireAdmin, wrap(async (req, res) => {
    const f = await diagFacts();
    res.json({ facts: f, diag: diagnose(f, f.at), setup: setupGuide(f) });
  }));
}
