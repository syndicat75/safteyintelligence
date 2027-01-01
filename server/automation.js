// 5-L 사용자 지정 자동화(관리자 전용). 규칙: Firestore automations/{id}, 실행 기록: automation_runs/{id}.
// 새 규칙은 비활성으로 저장되고, '매일' 규칙도 관리자가 켠 경우에만 기존 일일 작업 끝에 함께 실행된다(일정 변경 없음).
import crypto from 'node:crypto';
import { fdb } from './firebase.js';
import { allRecords, createRecord, link, commit, now, cachedUsers } from './store.js';
import { notifyOnce } from './jobs.js';
import { ENTITIES, kstToday } from '../shared/schema.js';
import { cleanRule, matchRecords, planRun, pruneKeys, AUTO_LIMIT, AUTO_TARGETS, AUTO_OPS, AUTO_ACTIONS, AUTO_TRIGGERS, AUTO_TO } from '../shared/automation.js';

const col = () => fdb().collection('automations');
const runDoc = (id) => fdb().doc(`automation_runs/${id}`);
const fieldsOf = (type) => (ENTITIES[type]?.fields || []).map((f) => ({ key: f.key, label: f.label, type: f.type }));
const linkOf = (r) => `/${ENTITIES[r.type].path}/${r.id}`;

async function loadRule(id) { const s = await col().doc(String(id)).get(); return s.exists ? { id: s.id, ...s.data() } : null; }

// 실제 실행(dry=true면 계획만). 결과는 실행 기록에 남긴다.
export async function runRule(rule, { dry = false, by = 'system', today = kstToday() } = {}) {
  const ref = runDoc(rule.id); const snap = await ref.get();
  const state = snap.exists ? snap.data() : { keys: {}, history: [] };
  const matches = matchRecords(rule, allRecords({ type: rule.target.type }), today);
  const p = planRun(rule, matches, state.keys || {}, today);
  // 5.5-P 규칙별 하루(한국시간) 실행횟수 상한. 동시에 실행해도 넘지 않도록 트랜잭션으로 먼저 차감한다
  const maxRuns = rule.maxRunsPerDay || AUTO_LIMIT.defaultRunsPerDay;
  if (dry) return { dry: true, ...p, runsToday: state.day === today ? state.runs || 0 : 0, maxRunsPerDay: maxRuns };
  const runs = await fdb().runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data() || {}; const n = s.day === today ? Number(s.runs || 0) : 0;
    if (n >= maxRuns) return 0;
    tx.set(ref, { day: today, runs: n + 1 }, { merge: true }); return n + 1;
  });
  if (!runs) throw Object.assign(new Error(`이 규칙은 오늘 실행횟수 상한(${maxRuns}회)에 도달했습니다. 내일 다시 실행할 수 있습니다.`), { status: 429, expose: true });
  const done = []; const errors = [];
  const admins = cachedUsers().filter((u) => u.role === 'admin' && u.active !== false).map((u) => u.uid);
  for (const it of p.plan) {
    const rec = allRecords({ type: rule.target.type }).find((r) => r.id === it.recordId);
    try {
      if (rule.action.kind === 'notify') {
        const to = rule.action.to === 'admins' ? admins : [rec.data.owner || rec.data.assignee].filter(Boolean);
        if (!to.length) { errors.push(`${it.code}: 받는 사람(담당자) 없음`); continue; }
        await notifyOnce('automation', `[자동화] ${rule.action.title}`, `${it.code} ${it.title}${rule.action.body ? ` — ${rule.action.body}` : ''}`, linkOf(rec), `auto:${rule.id}:${it.recordId}:${today}`, to);
      } else if (rule.action.kind === 'create_task') {
        const t = await createRecord('task', { title: `[자동화 초안] ${rule.action.title}: ${it.title}`.slice(0, 200), status: '미착수', site: rec.data.site || null, assignee: rec.data.owner || rec.data.assignee || null, details: `자동화 규칙 '${rule.name}'이 만든 업무 초안입니다. 담당자가 확인 후 진행하세요.\n대상: ${it.code} ${it.title}${rule.action.body ? `\n${rule.action.body}` : ''}` }, { userId: by });
        link(t.id, rec.id);
      }
      state.keys = { ...(state.keys || {}), [it.key]: today }; done.push(it.recordId);
    } catch (e) { errors.push(`${it.code}: ${String(e.message || e).slice(0, 120)}`); }
  }
  if (rule.action.kind === 'create_task' && done.length) await commit();
  const entry = { at: now(), by, matched: p.matched, done: done.length, dedup: p.dedup, overLimit: p.overLimit, errors: errors.slice(0, 10) };
  await ref.set({ day: today, runs, keys: pruneKeys(state.keys, today), history: [entry, ...(state.history || [])].slice(0, AUTO_LIMIT.history) });
  await col().doc(rule.id).set({ lastRunAt: entry.at, lastResult: { done: entry.done, matched: entry.matched, errors: errors.length } }, { merge: true });
  return { dry: false, ...p, done: done.length, errors };
}

// 기존 일일 작업 끝에서 호출: 관리자가 켠 '매일' 규칙만
export async function runDailyAutomations() {
  const snap = await col().where('enabled', '==', true).where('trigger', '==', 'daily').get();
  const out = [];
  for (const d of snap.docs) { try { const r = await runRule({ id: d.id, ...d.data() }, { by: 'system' }); out.push({ id: d.id, done: r.done }); } catch (e) { out.push({ id: d.id, error: String(e.message || e).slice(0, 120) }); } }
  return out;
}

export function registerAutomationRoutes(app, { wrap, requireAdmin }) {
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
  app.get('/api/admin/automations', requireAdmin, wrap(async (req, res) => {
    const snap = await col().get();
    res.json({
      rules: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      options: { targets: AUTO_TARGETS.map((t) => ({ type: t, label: ENTITIES[t].label, fields: fieldsOf(t) })), ops: AUTO_OPS, actions: AUTO_ACTIONS, triggers: AUTO_TRIGGERS, to: AUTO_TO, limit: AUTO_LIMIT },
    });
  }));
  app.post('/api/admin/automations', requireAdmin, wrap(async (req, res) => {
    const c = cleanRule(req.body, fieldsOf); if (c.error) return bad(res, c.error);
    if ((await col().count().get()).data().count >= AUTO_LIMIT.rules) return bad(res, `규칙은 ${AUTO_LIMIT.rules}개까지 만들 수 있습니다.`);
    const id = crypto.randomBytes(8).toString('hex');
    const rule = { ...c.rule, enabled: false, createdAt: now(), createdBy: req.user.uid, updatedAt: now() };
    await col().doc(id).set(rule);
    res.json({ rule: { id, ...rule } });
  }));
  app.patch('/api/admin/automations/:id', requireAdmin, wrap(async (req, res) => {
    const cur = await loadRule(req.params.id); if (!cur) return bad(res, '규칙을 찾을 수 없습니다.', 404);
    const patch = { updatedAt: now(), updatedBy: req.user.uid };
    if (req.body && ('name' in req.body || 'target' in req.body || 'action' in req.body || 'trigger' in req.body || 'maxPerRun' in req.body || 'cooldownDays' in req.body || 'maxRunsPerDay' in req.body)) {
      const c = cleanRule({ ...cur, ...req.body }, fieldsOf); if (c.error) return bad(res, c.error); Object.assign(patch, c.rule);
      patch.enabled = false; // 내용을 바꾸면 다시 확인하도록 비활성
    }
    if (typeof req.body?.enabled === 'boolean' && !('target' in req.body) && !('action' in req.body)) {
      if (req.body.enabled && req.body.confirm !== true) return bad(res, '켜기 전에 사전 점검 결과를 확인하고 confirm을 보내세요.');
      patch.enabled = req.body.enabled;
    }
    await col().doc(cur.id).set(patch, { merge: true });
    res.json({ rule: { ...cur, ...patch } });
  }));
  app.delete('/api/admin/automations/:id', requireAdmin, wrap(async (req, res) => {
    const cur = await loadRule(req.params.id); if (!cur) return bad(res, '규칙을 찾을 수 없습니다.', 404);
    await col().doc(cur.id).delete(); await runDoc(cur.id).delete();
    res.json({ ok: true });
  }));
  app.post('/api/admin/automations/:id/dry-run', requireAdmin, wrap(async (req, res) => {
    const cur = await loadRule(req.params.id); if (!cur) return bad(res, '규칙을 찾을 수 없습니다.', 404);
    res.json(await runRule(cur, { dry: true }));
  }));
  app.post('/api/admin/automations/:id/run', requireAdmin, wrap(async (req, res) => {
    const cur = await loadRule(req.params.id); if (!cur) return bad(res, '규칙을 찾을 수 없습니다.', 404);
    if (req.body?.confirm !== true) return bad(res, '실행 확인(confirm)이 필요합니다. 먼저 사전 점검을 하세요.');
    res.json(await runRule(cur, { by: req.user.uid }));
  }));
  app.get('/api/admin/automations/:id/history', requireAdmin, wrap(async (req, res) => {
    const s = await runDoc(req.params.id).get();
    res.json({ history: s.exists ? s.data().history || [] : [] });
  }));
}
