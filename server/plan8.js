// 8단계 4차 API — 8-K 연간 안전보건 업무계획 · 8-L 업무지시·후속관리.
// - 계획: cc8_plan(서버 전용, 백업 포함). 회차·진행률은 shared/plan8.js 규칙으로 계산(AI 없음).
// - 업무지시: 기존 공통 업무 → 사업장별 업무(2-D)를 그대로 쓰고, 진행상태 10종·기한 초과·제출 판·일괄 처리·Excel·결과 보고·문안 초안을 더한다.
// - 이메일·문자·메신저 발송 없음. 사업장 계정은 자기 사업장 계획만 조회(업무지시 관제 화면은 본사 전용).
import { createRequire } from 'node:module';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, commit, now, allFilesMeta } from './store.js';
import { fbucket } from './firebase.js';
import { zipSync } from 'fflate';
import { ZIP_MAX } from '../shared/bundle.js';
import { fdb } from './firebase.js';
import { userName, canSeeSite } from './improve3.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { childrenOf, moveTask, allowedMoves } from './tasks.js';
import { kstToday } from '../shared/schema.js';
import {
  PLAN_CATEGORIES, PLAN_CYCLES, PLAN_IMPORTANCE, PLAN_ITEM_STATES, OCC_SET_STATES, PLAN_VIEWS, PLAN_NOTICE, validatePlan, planDiff, cycleOk, occurrences, occState, planRows, yearGrid, planSummary, planCompare, nextYearDrafts, isDate,
  ORDER_KINDS, ORDER_STATES, ORDER_NOTICE, ORDER_FILTERS, orderRow, orderSummary, filterOrderRows, submissions, reviews, DRAFT_KINDS, orderDraft, orderAssigneeStats,
} from '../shared/plan8.js';

const requireCjs = createRequire(import.meta.url);
const err = (status, message) => Object.assign(new Error(message), { status });
const PLAN = () => fdb().collection('cc8_plan');
const editor = (req, what = '이 기능') => { if (!['admin', 'user'].includes(req.user?.role)) throw err(403, `${what}은(는) 관리자·본사 담당자만 할 수 있습니다.`); };
const hqOnly = (req) => { if (isSiteUser(req.user)) throw err(403, '업무지시 관제는 본사 화면입니다. 사업장 업무는 업무 화면에서 처리하세요.'); };
const siteSet = (u) => new Set(allRecords({ type: 'site' }).filter((s) => !s.deletedAt && canSeeSite(u, s.id)).map((s) => s.id));
const siteName = (id) => (id ? getRecord(Number(id))?.data?.name || `사업장 ${id}` : '본사·전사');
const canSeeItem = (u, it) => !it.deletedAt && (isSiteUser(u) ? it.site !== null && scopeOf(u).has(Number(it.site)) : (it.site === null || canSeeSite(u, it.site)));
const taskOfFor = (u) => (id) => { const t = getRecord(Number(id)); return t && !t.deletedAt && t.type === 'task' && canSee(u, t) ? t : null; };
const itemOut = (it) => ({ ...it, siteName: siteName(it.site), createdBy: userName(it.createdBy), updatedBy: userName(it.updatedBy), cycleConfirmed: it.cycleConfirmed ? { ...it.cycleConfirmed, by: userName(it.cycleConfirmed.by) } : null,
  revisions: (it.revisions || []).slice(-20).map((r) => ({ ...r, by: userName(r.by) })), occCount: occurrences(it).length, cycleOk: cycleOk(it) });

export async function loadItems(u, { year } = {}) { // 8단계 5차 인사이트·모니터에서도 사용
  const q = year ? PLAN().where('year', '==', Number(year)) : PLAN();
  return (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((it) => canSeeItem(u, it));
}
async function getItem(u, id) {
  const ref = PLAN().doc(String(id || '').slice(0, 60)); const snap = await ref.get();
  if (!snap.exists || snap.data().deletedAt || !canSeeItem(u, { id: snap.id, ...snap.data() })) throw err(404, '계획 업무를 찾을 수 없습니다.');
  return { ref, it: { id: snap.id, ...snap.data() } };
}

// 계획 일정 변경 → 회차를 순서대로 맞추고, 연결 업무 중 사람이 따로 바꾸지 않은(옛 일정 그대로인) 미완료 업무의 일정을 옮긴다
function remapOccurrences(before, after, userId) {
  const oldO = occurrences(before); const newO = occurrences(after);
  const occ = {}; const tasks = {}; const synced = []; const orphan = [];
  oldO.forEach((o, i) => {
    const n = newO[i];
    const rec = before.occ?.[o.key]; const tid = before.tasks?.[o.key];
    if (!n) { if (rec) orphan.push(o.key); if (tid) orphan.push(o.key); return; }
    if (rec) occ[n.key] = rec;
    if (tid) {
      tasks[n.key] = tid;
      const t = getRecord(Number(tid));
      if (t && !t.deletedAt && !['최종 완료', '해당 없음 승인', '취소'].includes(t.data.flow) && t.data.status !== '완료' && (o.due !== n.due || o.start !== n.start)) {
        const patch = {};
        if ((t.data.dueAt || '') === o.due) patch.dueAt = n.due;
        if ((t.data.startAt || '') === o.start) patch.startAt = n.start;
        patch.planRef = `${after.id}|${n.key}`;
        if (patch.dueAt || patch.startAt) { updateRecord(t.id, patch, { userId, action: 'plan-sync' }); synced.push({ id: t.id, code: t.code, from: o.due, to: patch.dueAt || t.data.dueAt }); }
        else updateRecord(t.id, { planRef: patch.planRef }, { userId, action: 'plan-sync', noHistory: true });
      }
    }
  });
  return { occ, tasks, synced, orphan: [...new Set(orphan)] };
}

export function registerPlan8Routes(app, { wrap }) {
  // ───────── 8-K 연간 업무계획 ─────────
  app.get('/api/cc8/plan', wrap(async (req, res) => {
    const today = kstToday();
    const year = Number(req.query.year) || Number(today.slice(0, 4));
    const view = PLAN_VIEWS.some(([k]) => k === req.query.view) ? req.query.view : 'month';
    const date = isDate(req.query.date) ? req.query.date : (String(year) === today.slice(0, 4) ? today : `${year}-01-01`);
    const items = await loadItems(req.user, { year });
    const taskOf = taskOfFor(req.user);
    const filter = { category: PLAN_CATEGORIES.includes(req.query.category) ? req.query.category : '', site: req.query.site === 'hq' ? 'hq' : (Number(req.query.site) || ''), kind: ['repeat', 'special'].includes(req.query.kind) ? req.query.kind : '' };
    const pr = planRows(items, { view, year, date, today, taskOf, filter });
    res.json({ today, year, view, date, range: pr.range, rows: pr.rows.map((r) => ({ ...r, siteName: siteName(r.site) })), adhoc: pr.adhoc.map((a) => ({ ...a, siteName: siteName(a.site) })),
      grid: view === 'year' ? yearGrid(items, { year, today, taskOf }) : null, summary: planSummary(items, { today, taskOf }), items: items.map(itemOut).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))),
      meta: { categories: PLAN_CATEGORIES, cycles: PLAN_CYCLES, importance: PLAN_IMPORTANCE, itemStates: PLAN_ITEM_STATES, occStates: OCC_SET_STATES, views: PLAN_VIEWS, sites: [...siteSet(req.user)].map((id) => ({ id, name: siteName(id) })) },
      canEdit: ['admin', 'user'].includes(req.user.role), isAdmin: req.user.role === 'admin', notice: PLAN_NOTICE });
  }));
  app.post('/api/cc8/plan', wrap(async (req, res) => {
    editor(req, '계획 등록');
    const v = validatePlan(req.body || {}, { siteIds: siteSet(req.user) }); if (v.error) throw err(400, v.error);
    const at = now(); const ref = PLAN().doc();
    const it = { ...v.item, occ: {}, tasks: {}, cycleConfirmed: null, createdAt: at, createdBy: req.user.uid, updatedAt: at, updatedBy: req.user.uid, revisions: [], deletedAt: null };
    await ref.set(it);
    res.json({ item: itemOut({ id: ref.id, ...it }) });
  }));
  app.put('/api/cc8/plan/:id', wrap(async (req, res) => {
    editor(req, '계획 수정');
    const { ref, it } = await getItem(req.user, req.params.id);
    const v = validatePlan({ ...it, ...(req.body || {}) }, { siteIds: siteSet(req.user) }); if (v.error) throw err(400, v.error);
    const changes = planDiff(it, v.item);
    if (!Object.keys(changes).length) return res.json({ item: itemOut(it), changed: false, synced: [] });
    const after = { ...it, ...v.item };
    // 법정 주기 업무의 주기·일정이 바뀌면 관리자 확정을 다시 받는다
    const cycleChanged = ['cycle', 'startDate', 'dueDate', 'endDate', 'legalCycle'].some((k) => changes[k]);
    if (cycleChanged && after.legalCycle) after.cycleConfirmed = null;
    const m = cycleChanged ? remapOccurrences(it, after, req.user.uid) : { occ: it.occ || {}, tasks: it.tasks || {}, synced: [], orphan: [] };
    if (m.synced.length) await commit();
    const at = now();
    const revisions = [...(it.revisions || []), { at, by: req.user.uid, changes, reason: String(req.body?.reason || '').trim().slice(0, 200), synced: m.synced.map((s) => s.code) }].slice(-100);
    const patch = { ...v.item, occ: m.occ, tasks: m.tasks, cycleConfirmed: after.cycleConfirmed ?? null, updatedAt: at, updatedBy: req.user.uid, revisions };
    await ref.update(patch);
    res.json({ item: itemOut({ ...it, ...patch }), changed: true, synced: m.synced, orphan: m.orphan, reconfirm: cycleChanged && after.legalCycle });
  }));
  app.delete('/api/cc8/plan/:id', wrap(async (req, res) => {
    editor(req, '계획 삭제');
    const { ref, it } = await getItem(req.user, req.params.id);
    const at = now();
    await ref.update({ deletedAt: at, deletedBy: req.user.uid, revisions: [...(it.revisions || []), { at, by: req.user.uid, changes: { deletedAt: [null, at] }, reason: String(req.body?.reason || '').trim().slice(0, 200) }].slice(-100) });
    res.json({ ok: true, note: '연결된 업무는 그대로 둡니다(필요하면 업무 화면에서 정리).' });
  }));
  // 법정 주기 확정(관리자)
  app.put('/api/cc8/plan/:id/confirm-cycle', wrap(async (req, res) => {
    if (req.user?.role !== 'admin') throw err(403, '법정 업무주기 확정은 관리자만 할 수 있습니다.');
    const { ref, it } = await getItem(req.user, req.params.id);
    if (!it.legalCycle) throw err(400, '법정 주기로 표시한 업무만 확정합니다.');
    const on = req.body?.confirm !== false;
    const basis = String(req.body?.basis || '').trim().slice(0, 300);
    if (on && !basis && !it.basis) throw err(400, '확정 근거(법령·조문·사내 기준)를 입력하세요.');
    const at = now();
    const cycleConfirmed = on ? { at, by: req.user.uid, basis: basis || it.basis } : null;
    await ref.update({ cycleConfirmed, updatedAt: at, updatedBy: req.user.uid, revisions: [...(it.revisions || []), { at, by: req.user.uid, changes: { cycleConfirmed: [it.cycleConfirmed ? '확정' : '확정 전', on ? '확정' : '확정 전'] }, reason: basis }].slice(-100) });
    res.json({ item: itemOut({ ...it, cycleConfirmed }) });
  }));
  // 회차 실적 기록(담당자). 완료 기록은 완료일이 필요하다
  app.put('/api/cc8/plan/:id/occ', wrap(async (req, res) => {
    editor(req, '회차 실적 기록');
    const { ref, it } = await getItem(req.user, req.params.id);
    const key = String(req.body?.key || '');
    const o = occurrences(it).find((x) => x.key === key); if (!o) throw err(400, '해당 회차가 없습니다.');
    const status = String(req.body?.status ?? '');
    if (!OCC_SET_STATES.includes(status)) throw err(400, '회차 상태를 확인하세요.');
    const note = String(req.body?.note || '').trim().slice(0, 500);
    const doneAt = String(req.body?.doneAt || '');
    if (status === '완료' && !isDate(doneAt)) throw err(400, '완료일을 입력하세요(실제 수행한 날짜).');
    if (status === '완료' && doneAt > kstToday()) throw err(400, '완료일은 오늘 이후일 수 없습니다.');
    if (['보류', '해당 없음'].includes(status) && !note) throw err(400, `${status} 사유를 입력하세요.`);
    const at = now();
    const occ = { ...(it.occ || {}) };
    if (!status) delete occ[key]; else occ[key] = { status, note, doneAt: status === '완료' ? doneAt : '', at, by: req.user.uid };
    const revisions = [...(it.revisions || []), { at, by: req.user.uid, changes: { [`회차 ${key}`]: [it.occ?.[key]?.status || '', status || '(기록 삭제)'] }, reason: note }].slice(-100);
    await ref.update({ occ, updatedAt: at, updatedBy: req.user.uid, revisions });
    res.json({ key, state: occState({ ...it, occ }, o, { taskOf: taskOfFor(req.user), today: kstToday() }) });
  }));
  // 회차 → 업무 생성(연결). 법정 주기 확정 전·초안 계획은 만들지 않는다
  app.post('/api/cc8/plan/:id/task', wrap(async (req, res) => {
    editor(req, '업무 생성');
    const { ref, it } = await getItem(req.user, req.params.id);
    if (it.draft) throw err(409, '초안 계획입니다. 계획을 확정한 뒤 업무를 만드세요.');
    if (!cycleOk(it)) throw err(409, '법정 업무주기가 관리자 확정 전입니다. 관리자가 주기를 확정한 뒤 업무를 만드세요.');
    const key = String(req.body?.key || '');
    const o = occurrences(it).find((x) => x.key === key); if (!o) throw err(400, '해당 회차가 없습니다.');
    const ex = it.tasks?.[key] ? getRecord(Number(it.tasks[key])) : null;
    if (ex && !ex.deletedAt) return res.json({ task: { id: ex.id, code: ex.code }, existed: true });
    const t = await createRecord('task', {
      title: `${it.title} (${o.due})`.slice(0, 200), dueAt: o.due, startAt: o.start, site: it.site || undefined, procedure: it.procedure || undefined, deliverable: it.outputs || undefined, needDocs: [it.needDocs, it.evidence && `증빙: ${it.evidence}`].filter(Boolean).join('\n') || undefined,
      relatedLaw: it.basis || undefined, cause: `연간 업무계획(${it.year}) — ${it.category}`, ownerDept: it.owner || undefined, priority: it.importance === '상' ? '중요' : '일반', status: '미착수', planRef: `${it.id}|${key}`,
    }, { userId: req.user.uid });
    await commit();
    const at = now();
    await ref.update({ tasks: { ...(it.tasks || {}), [key]: t.id }, updatedAt: at, updatedBy: req.user.uid });
    res.json({ task: { id: t.id, code: t.code }, existed: false });
  }));
  app.get('/api/cc8/plan/compare', wrap(async (req, res) => {
    const today = kstToday(); const year = Number(req.query.year) || Number(today.slice(0, 4));
    const items = await loadItems(req.user, { year });
    const c = planCompare(items, { year, today, taskOf: taskOfFor(req.user) });
    res.json({ ...c, rows: c.rows.map((r) => ({ ...r, siteName: siteName(r.site) })) });
  }));
  // 다음 연도 초안(미리보기 → 실행). 이미 옮긴 항목은 건너뛴다
  app.post('/api/cc8/plan/next-year', wrap(async (req, res) => {
    editor(req, '다음 연도 계획 초안');
    const today = kstToday(); const year = Number(req.body?.year) || Number(today.slice(0, 4));
    const items = await loadItems(req.user, { year });
    if (!items.length) throw err(400, `${year}년 계획이 없습니다(초안을 만들 원본 없음).`);
    const compare = planCompare(items, { year, today, taskOf: taskOfFor(req.user) });
    const next = await loadItems(req.user, { year: year + 1 });
    const done = new Set(next.map((x) => x.sourceId).filter(Boolean));
    const drafts = nextYearDrafts(items, { year, compare });
    const list = drafts.map((d) => ({ ...d, exists: done.has(d.sourceId), siteName: siteName(d.site) }));
    if (req.body?.preview !== false) return res.json({ preview: true, year: year + 1, drafts: list, create: list.filter((d) => !d.exists).length, note: '날짜는 1년 뒤로 옮기고, 실적·업무 연결은 비우며, 법정 주기는 관리자 확정을 다시 받습니다.' });
    const at = now(); const created = [];
    for (const d of list.filter((x) => !x.exists)) {
      const v = validatePlan(d, { siteIds: siteSet(req.user) }); if (v.error) continue;
      const ref = PLAN().doc();
      await ref.set({ ...v.item, sourceId: d.sourceId, advice: d.advice, occ: {}, tasks: {}, cycleConfirmed: null, createdAt: at, createdBy: req.user.uid, updatedAt: at, updatedBy: req.user.uid, revisions: [], deletedAt: null });
      created.push(ref.id);
    }
    res.json({ preview: false, year: year + 1, created: created.length, skipped: list.length - created.length });
  }));

  // ───────── 8-L 업무지시·후속관리(본사) ─────────
  const parentOk = (u, t) => t && !t.deletedAt && t.type === 'task' && !t.data.parentTask && canSee(u, t);
  const orderParents = (u) => {
    const kids = new Map();
    for (const t of allRecords({ type: 'task' })) { if (t.deletedAt || !t.data.parentTask) continue; const p = Number(t.data.parentTask); (kids.get(p) || kids.set(p, []).get(p)).push(t); }
    return { kids, parents: allRecords({ type: 'task' }).filter((t) => parentOk(u, t) && (kids.has(t.id) || t.data.orderKind)) };
  };
  const rowsOf = (u, kids, today) => kids.filter((c) => canSee(u, c)).map((c) => orderRow(c, { today, siteName: siteName(c.data.site) })).sort((a, b) => a.siteName.localeCompare(b.siteName));
  app.get('/api/cc8/orders', wrap(async (req, res) => {
    hqOnly(req);
    const today = kstToday();
    const { kids, parents } = orderParents(req.user);
    const allRows = [];
    const list = parents.map((p) => {
      const rows = rowsOf(req.user, kids.get(p.id) || [], today);
      for (const r of rows) allRows.push({ ...r, orderId: p.id });
      return { id: p.id, code: p.code, title: p.data.title, orderKind: p.data.orderKind || '', dueAt: p.data.dueAt || '', createdAt: p.createdAt, summary: orderSummary(rows) };
    }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const f = req.query.filter;
    const shown = f === 'late' ? list.filter((x) => x.summary.late) : f === 'review' ? list.filter((x) => x.summary.reviewWait) : f === 'open' ? list.filter((x) => x.summary.total && x.summary.by['완료'] + x.summary.by['해당 없음'] < x.summary.total) : list;
    res.json({ today, orders: shown.slice(0, 200), total: list.length, byAssignee: orderAssigneeStats(allRows, userName), byAssigneeNotice: '사업장 업무의 업무 담당자 기준 · 전체 업무지시 합계(목록 필터와 무관) · 완료율 분모는 해당 없음 제외', kinds: ORDER_KINDS, states: ORDER_STATES, filters: ORDER_FILTERS, drafts: DRAFT_KINDS, notice: ORDER_NOTICE, canEdit: ['admin', 'user'].includes(req.user.role) });
  }));
  const getOrder = (req) => {
    hqOnly(req);
    const p = getRecord(Number(req.params.id));
    if (!parentOk(req.user, p)) throw err(404, '업무지시를 찾을 수 없습니다.');
    return p;
  };
  const detail = (req, p) => {
    const today = kstToday();
    const kids = childrenOf(p.id).filter((c) => !c.deletedAt && canSee(req.user, c));
    const rows = rowsOf(req.user, kids, today);
    const byId = new Map(kids.map((c) => [c.id, c]));
    const full = rows.map((r) => { const c = byId.get(r.id); return { ...r, submissions: submissions(c).map((s) => ({ ...s, by: userName(s.by) })), reviews: reviews(c).map((x) => ({ ...x, by: userName(x.by) })), moves: allowedMoves(req.user, c) }; });
    return { today, kids, rows: full.map((r) => ({ ...r, assignee: r.assignee ? userName(r.assignee) : '' })), summary: orderSummary(rows), byAssignee: orderAssigneeStats(rows, userName) };
  };
  app.get('/api/cc8/orders/:id', wrap(async (req, res) => {
    const p = getOrder(req); const d = detail(req, p);
    const f = ORDER_FILTERS.some(([k]) => k === req.query.filter) ? req.query.filter : 'all';
    res.json({ order: { id: p.id, code: p.code, title: p.data.title, orderKind: p.data.orderKind || '', background: p.data.background || p.data.cause || '', details: p.data.details || '', relatedLaw: p.data.relatedLaw || '', needDocs: p.data.needDocs || '', submitForm: p.data.submitForm || '', mustCheck: p.data.mustCheck || '', dueAt: p.data.dueAt || '', incidentRefs: p.data.incidentRefs || [] },
      filter: f, rows: filterOrderRows(d.rows, f), summary: d.summary, byAssignee: d.byAssignee, today: d.today, states: ORDER_STATES, filters: ORDER_FILTERS, drafts: DRAFT_KINDS, notice: ORDER_NOTICE, canEdit: ['admin', 'user'].includes(req.user.role) });
  }));
  // 제출기한 변경(전체 또는 선택 사업장). 사유 필수, 업무별 변경 이력
  app.put('/api/cc8/orders/:id/due', wrap(async (req, res) => {
    editor(req, '제출기한 변경');
    const p = getOrder(req);
    const dueAt = String(req.body?.dueAt || ''); if (!isDate(dueAt)) throw err(400, '새 제출기한을 YYYY-MM-DD로 입력하세요.');
    const reason = String(req.body?.reason || '').trim().slice(0, 200); if (!reason) throw err(400, '기한 변경 사유를 입력하세요.');
    const pick = new Set((Array.isArray(req.body?.siteIds) ? req.body.siteIds : []).map(Number));
    const kids = childrenOf(p.id).filter((c) => !c.deletedAt && canSee(req.user, c) && (!pick.size || pick.has(Number(c.data.site))) && !['최종 완료', '해당 없음 승인', '취소'].includes(c.data.flow));
    if (!kids.length) throw err(400, '기한을 바꿀 진행 중 사업장 업무가 없습니다.');
    for (const c of kids) { if (c.data.dueAt === dueAt) continue; updateRecord(c.id, { dueAt }, { userId: req.user.uid, action: 'order-due' }); addHistory(c.id, req.user.uid, 'order-due', [{ field: '제출기한 변경 사유', from: c.data.dueAt || '', to: `${dueAt} — ${reason}` }]); }
    if (!pick.size) { updateRecord(p.id, { dueAt }, { userId: req.user.uid, action: 'order-due' }); addHistory(p.id, req.user.uid, 'order-due', [{ field: '제출기한 변경 사유', from: p.data.dueAt || '', to: `${dueAt} — ${reason}` }]); }
    await commit();
    res.json({ changed: kids.length, dueAt });
  }));
  // 제출자료 일괄 확인: 제출·재제출 상태를 '본사 검토 중'으로(검토 착수 기록)
  app.post('/api/cc8/orders/:id/review-all', wrap(async (req, res) => {
    editor(req, '제출자료 일괄 확인');
    const p = getOrder(req);
    const kids = childrenOf(p.id).filter((c) => !c.deletedAt && canSee(req.user, c) && c.data.flow === '조치결과 제출');
    const moved = [];
    for (const c of kids) { await moveTask(getRecord(c.id), { to: '본사 검토 중', note: String(req.body?.note || '').slice(0, 500) }, req.user); moved.push(c.id); }
    res.json({ moved: moved.length });
  }));
  const orderXlsx = async (p, d) => {
    const ExcelJS = requireCjs('exceljs');
    const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
    const ws = wb.addWorksheet('처리현황');
    ws.addRow([`업무지시: ${p.code} ${p.data.title}`]); ws.addRow([`기준일: ${d.today} · 완료율 ${d.summary.rate === null ? '대상 없음(분모 0)' : `${d.summary.rate}%`} (${d.summary.rateNote}) · 기한 초과 ${d.summary.late}`]); ws.addRow([]);
    const head = ws.addRow(['사업장', '관리번호', '진행상태', '기한 초과', '제출기한', '최근 제출', '제출 판', '최근 검토의견', '업무 담당자', '첨부 수']); head.font = { bold: true };
    for (const r of d.rows) ws.addRow([r.siteName, r.code, r.state, r.late ? `초과 ${r.lateDays}일` : '', r.dueAt, r.submittedAt ? r.submittedAt.slice(0, 10) : '', r.versions, r.lastReview, r.assignee || '미지정', r.fileCount]);
    ws.columns.forEach((c, i) => { c.width = [16, 14, 10, 10, 12, 12, 8, 40, 14, 8][i] || 12; });
    const ws3 = wb.addWorksheet('담당자별');
    const h3 = ws3.addRow(['업무 담당자', '사업장 업무', '완료', '해당 없음', '검토 대기', '미제출', '기한 초과', '완료율']); h3.font = { bold: true };
    for (const g of d.byAssignee) ws3.addRow([g.name, g.total, g.done, g.na, g.reviewWait, g.unsubmitted, g.late, g.rate === null ? g.rateNote : `${g.rate}%`]);
    ws3.columns.forEach((c, i) => { c.width = [16, 10, 8, 10, 10, 8, 10, 18][i] || 10; });
    const ws2 = wb.addWorksheet('제출 이력');
    const h2 = ws2.addRow(['사업장', '판', '제출 시각(UTC)', '제출자', '조치결과', '실제 완료일']); h2.font = { bold: true };
    for (const r of d.rows) for (const s of r.submissions) ws2.addRow([r.siteName, s.version, s.at.slice(0, 16).replace('T', ' '), s.by, s.result, s.doneAt]);
    return Buffer.from(await wb.xlsx.writeBuffer());
  };
  app.get('/api/cc8/orders/:id/xlsx', wrap(async (req, res) => {
    const p = getOrder(req); const d = detail(req, p);
    const buf = await orderXlsx(p, d);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${p.code}_업무지시_처리현황.xlsx`)}`);
    res.send(buf);
  }));
  // 8.5 L1 사업장 제출 첨부 묶음: 볼 수 있는 사업장 업무에 붙은 파일(삭제 제외). 제출 판에 연결된 파일은 판 번호를 표시.
  const orderFiles = (req, d) => {
    const byTask = new Map(d.kids.map((c) => [c.id, c])); const rowById = new Map(d.rows.map((r) => [r.id, r]));
    return allFilesMeta().filter((f) => !f.deleted && byTask.has(Number(f.record_id))).map((f) => {
      const c = byTask.get(Number(f.record_id)); const r = rowById.get(c.id);
      const sub = submissions(c).filter((x) => (x.fileIds || []).map(Number).includes(Number(f.id))).slice(-1)[0];
      return { id: f.id, taskId: c.id, code: c.code, site: r?.siteName || '사업장 미지정', name: f.original_name, size: Number(f.size) || 0, uploadedAt: f.uploaded_at || '', version: sub ? sub.version : null, path: f.storage_path };
    }).sort((x, y) => x.site.localeCompare(y.site) || String(x.uploadedAt).localeCompare(String(y.uploadedAt)));
  };
  const zipName = (v) => String(v).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_').slice(0, 120) || 'file';
  app.get('/api/cc8/orders/:id/files', wrap(async (req, res) => {
    const p = getOrder(req); const d = detail(req, p);
    const files = orderFiles(req, d).map(({ path, ...f }) => f);
    res.json({ files, total: files.length, size: files.reduce((n, f) => n + f.size, 0), zipMax: ZIP_MAX, sites: [...new Set(files.map((f) => f.site))],
      notice: `한 번에 묶을 수 있는 원본 크기는 ${Math.round(ZIP_MAX / 1e6)}MB입니다. 넘으면 사업장별로 나눠 받으세요. 묶음에는 처리현황 Excel이 함께 들어갑니다.` });
  }));
  app.post('/api/cc8/orders/:id/files/zip', wrap(async (req, res) => {
    const p = getOrder(req); const d = detail(req, p);
    const all = orderFiles(req, d); const byId = new Map(all.map((f) => [Number(f.id), f]));
    const want = [...new Set((Array.isArray(req.body?.fileIds) ? req.body.fileIds : all.map((f) => f.id)).map(Number))];
    if (!want.length) throw err(400, '묶을 첨부파일이 없습니다.');
    if (want.some((id) => !byId.has(id))) throw err(403, '이 업무지시에서 볼 수 없는 파일이 포함되어 있습니다.');
    const total = want.reduce((n, id) => n + byId.get(id).size, 0);
    if (total > ZIP_MAX) throw err(413, `선택한 파일이 한 번에 묶을 수 있는 크기(${Math.round(ZIP_MAX / 1e6)}MB)를 넘습니다. 사업장별로 나눠 받으세요.`);
    const entries = {};
    for (const id of want) {
      const f = byId.get(id); const [buf] = await fbucket().file(f.path).download();
      const dir = zipName(`${f.site}_${f.code}`); let name = `${dir}/${f.version ? `제출${f.version}판_` : ''}${zipName(f.name)}`;
      if (entries[name]) name = `${dir}/${id}_${zipName(f.name)}`;
      entries[name] = new Uint8Array(buf);
    }
    entries['처리현황.xlsx'] = new Uint8Array(await orderXlsx(p, d));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${zipName(p.code)}_업무지시_제출자료.zip`)}`);
    res.send(Buffer.from(zipSync(entries, { level: 1 })));
  }));
  // 처리결과 종합보고서(인쇄용 HTML) — 시스템 기록만, 자동 평가 문장 없음
  app.get('/api/cc8/orders/:id/report', wrap(async (req, res) => {
    const p = getOrder(req); const d = detail(req, p);
    const e = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const s = d.summary;
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${e(p.code)} 처리결과 종합보고서</title><style>body{font-family:'Noto Sans KR',sans-serif;color:#1b2b4b;margin:32px}h1{font-size:20px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}th{background:#1d4ed8;color:#fff}.late{color:#b91c1c;font-weight:700}.note{color:#64748b;font-size:11px}@media print{body{margin:12mm}}</style></head><body>
<h1>처리결과 종합보고서 — ${e(p.data.title)}</h1>
<p>관리번호 ${e(p.code)} · 업무지시 유형 ${e(p.data.orderKind || '-')} · 제출기한 ${e(p.data.dueAt || '-')} · 기준일 ${e(d.today)}</p>
<p>대상 ${s.total}개 사업장 · 완료 ${s.by['완료']} · 검토 대기 ${s.reviewWait} · 미제출 ${s.unsubmitted} · 해당 없음 ${s.by['해당 없음']} · <span class="late">기한 초과 ${s.late}</span> · 완료율 ${s.rate === null ? '대상 없음(분모 0)' : `${s.rate}%`}</p>
<table><thead><tr><th>사업장</th><th>진행상태</th><th>기한</th><th>제출 판</th><th>최근 조치결과</th><th>검토의견</th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td>${e(r.siteName)}<br><span class="note">${e(r.code)}</span></td><td>${e(r.state)}${r.late ? `<br><span class="late">기한 초과 ${r.lateDays}일</span>` : ''}</td><td>${e(r.dueAt || '-')}</td><td>${r.versions}</td><td>${e(r.submissions.slice(-1)[0]?.result || '-')}</td><td>${e(r.reviews.map((x) => `${x.to}${x.note ? `: ${x.note}` : ''}`).join(' / ') || '-')}</td></tr>`).join('\n')}
</tbody></table>
<p class="note">${e(ORDER_NOTICE)} 수치는 시스템 기록 기준이며, 이 보고서는 자동 평가·순위를 포함하지 않습니다.</p></body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(`${p.code}_처리결과_종합보고서.html`)}`);
    res.send(html);
  }));
  // 문서 초안(규칙 기반). 발송 기능 없음
  app.post('/api/cc8/orders/:id/draft', wrap(async (req, res) => {
    editor(req, '문서 초안');
    const p = getOrder(req); const d = detail(req, p);
    const kind = String(req.body?.kind || '');
    const rows = kind === 'remind' ? filterOrderRows(d.rows, 'unsubmitted') : d.rows;
    const out = orderDraft(kind, { task: p, sum: d.summary, rows, today: d.today });
    if (!out) throw err(400, '초안 종류를 선택하세요.');
    res.json(out);
  }));
}
