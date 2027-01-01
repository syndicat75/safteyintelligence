// 8단계 3차 API — 8-F 조기경보 · 8-G 법령·정책 관제 · 8-H 산업재해 분석 · 8-I 위험성평가 통합 · 8-J 교육 통합.
// - 계산은 shared/watch8.js 규칙(AI 호출 없음). 사용자가 볼 수 있는 자료만 쓴다(canSee·사업장 범위).
// - 저장: cc8_alerts(경보 처리상태·직접 등록 긴급사항), cc8_edu(교육계획·실시 기록). 서버 전용(보안 규칙 기본 거부), 백업 포함.
import { allRecords, getRecord, getSettings, setSettings, now, updateRecord, addHistory, commit } from './store.js';
import { fdb } from './firebase.js';
import { userName, canSeeSite } from './improve3.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { resolveSites, priorityDataC } from './command8.js';
import { kstToday } from '../shared/schema.js';
import { resolveStatsScope } from '../shared/command8.js';
import {
  ALERT_TYPES, ALERT_LEVELS, ALERT_STATUSES, ALERT_RULE_FIELDS, ALERT_RULES_DEFAULT, ALERT_NOTICE, mergeAlertRules, validateAlertRules, buildAlerts, applyAlertStates, alertCounts, validateManualAlert,
  lawWatch, lawLinks, deadlinesOf, LAW_VIEWS, LAW_STAGES, incidentAnalysis, raOverview, lawStage, lawStageManual, validateLawStage,
  EDU_TYPES, EDU_TARGETS, EDU_SET_STATES, EDU_NOTICE, EDU_OUTPUTS, validateEduPlan, validateHeld, eduDiff, eduState, eduSummary, eduTopicCandidates, materialReady,
} from '../shared/watch8.js';

const err = (status, message) => Object.assign(new Error(message), { status });
const ALERTS = () => fdb().collection('cc8_alerts');
const EDU = () => fdb().collection('cc8_edu');
const docId = (key) => String(key || '').replace(/[/\\]/g, '_').slice(0, 300);
const editor = (req, what = '이 기능') => { if (!['admin', 'user'].includes(req.user?.role)) throw err(403, `${what}은(는) 관리자·본사 담당자만 할 수 있습니다.`); };
const notViewer = (req) => { if (req.user?.role === 'viewer') throw err(403, '조회 전용 사용자는 바꿀 수 없습니다.'); };
const visibleSites = (u) => allRecords({ type: 'site' }).filter((s) => !s.deletedAt && canSeeSite(u, s.id));

// 볼 수 있는 자료(삭제 제외·예시 자료 범위 적용)를 유형별로
export function visibleLists(u) { // 8단계 5차 인사이트·대화형 분석·모니터에서도 사용
  const recs = allRecords().filter((r) => !r.deletedAt && canSee(u, r));
  const sc = resolveStatsScope(recs, getSettings().statsScope || 'auto');
  const lists = {}; for (const r of recs) if (r.type === 'site' || sc.inScope(r)) (lists[r.type] ||= []).push(r);
  lists.site = visibleSites(u);
  return lists;
}
const rulesNow = () => mergeAlertRules(getSettings().cc8Alert?.rules);

export async function computeAlerts(u, siteIds = []) { // 8단계 4차 경영진 보고에서도 사용
  const lists = visibleLists(u);
  const prio = await priorityDataC(u, {}).catch(() => null); // 현장점검 자료를 못 읽으면 점검 기반 경보만 빠진다(아래 note로 표시)
  const raw = buildAlerts({ today: kstToday(), rules: rulesNow(), lists, prio, siteIndustries: new Set(lists.site.map((s) => s.data.industry).filter(Boolean)) });
  const snap = await ALERTS().get();
  const states = {}; const manual = [];
  for (const d of snap.docs) { const x = d.data(); if (x.manual) { if (!x.deletedAt) manual.push({ id: d.id, ...x }); } else states[x.key || d.id] = x; }
  const sel = new Set(siteIds.map(Number));
  const inSel = (site) => !sel.size || (site && sel.has(Number(site))) || !site;
  let alerts = applyAlertStates(raw, states).filter((a) => (!a.site || canSeeSite(u, a.site)) && inSel(a.site));
  const man = manual.filter((m) => (!m.site ? !isSiteUser(u) : canSeeSite(u, m.site)) && inSel(m.site)).map((m) => {
    const st = m.status || '신규';
    return { key: m.id, manual: true, type: 'manual', typeLabel: '담당자 직접 등록(긴급)', typeBasis: 'AI 분석을 기다리지 않고 담당자가 직접 등록한 긴급 현장위험', level: '긴급 확인', title: m.title, detail: m.detail || '', site: m.site || null, siteName: m.site ? getRecord(Number(m.site))?.data?.name || '' : '',
      equipment: m.equipment || '', place: m.place || '', evidence: [{ id: `manual:${m.id}`, label: `직접 등록 — ${userName(m.createdBy)}(${String(m.createdAt || '').slice(0, 10)})`, link: '', date: String(m.createdAt || '').slice(0, 10) }], photos: [], laws: [],
      checks: ['현장 즉시 확인', '필요 시 작업중지·출입통제 판단(현장 책임자)'], action: { label: '긴급 조치 업무', taskTitle: `[긴급] ${m.title}` }, basis: '담당자 직접 등록', history: 1, firstDate: String(m.createdAt || '').slice(0, 10), lastDate: String(m.createdAt || '').slice(0, 10),
      evIds: [`manual:${m.id}`], status: st === '해제' ? '해제' : st, resolved: st === '해제', newEvidence: [], state: m };
  });
  alerts = [...man, ...alerts];
  return { alerts, prioOk: !!prio };
}
const alertOut = (a) => {
  const s = a.state || {};
  const { state, ...rest } = a;
  return { ...rest, owner: s.owner || '',  taskId: s.taskId || null, task: s.taskId ? (() => { const t = getRecord(Number(s.taskId)); return t && !t.deletedAt ? { id: t.id, code: t.code, title: t.data.title, status: t.data.status || '', link: `/tasks/${t.id}` } : null; })() : null,
    note: s.note || '', resolvedAt: s.resolvedAt || '', resolvedBy: s.resolvedBy ? userName(s.resolvedBy) : '', stateHistory: (s.history || []).slice(-10).map((h) => ({ ...h, by: userName(h.by) })) };
};

export function registerWatch8Routes(app, { wrap }) {
  // ═════════ 8-F 조기경보 ═════════
  app.get('/api/cc8/alerts', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const { alerts, prioOk } = await computeAlerts(req.user, sel.all ? [] : sel.ids);
    const showResolved = req.query.resolved === '1';
    const level = ALERT_LEVELS.includes(req.query.level) ? req.query.level : '';
    const list = alerts.filter((a) => (showResolved || !a.resolved) && (!level || a.level === level));
    res.json({ today: kstToday(), alerts: list.slice(0, 200).map(alertOut), total: list.length, counts: alertCounts(alerts), resolvedCount: alerts.filter((a) => a.resolved).length, levels: ALERT_LEVELS, statuses: ALERT_STATUSES, types: ALERT_TYPES,
      rules: rulesNow(), notice: ALERT_NOTICE, inspectNote: prioOk ? '' : '현장점검 자료를 읽지 못해 점검 기반 경보(장기 미개선·반복·설비·점검자료 부족)를 이번 계산에서 뺐습니다.',
      canEdit: ['admin', 'user'].includes(req.user.role), canReport: req.user.role !== 'viewer', admin: req.user.role === 'admin' });
  }));
  app.put('/api/cc8/alerts/:key', wrap(async (req, res) => {
    notViewer(req);
    const key = String(req.params.key || '').slice(0, 300);
    const status = req.body?.status;
    if (!ALERT_STATUSES.includes(status)) throw err(400, '처리상태를 확인해 주세요.');
    const { alerts } = await computeAlerts(req.user);
    const a = alerts.find((x) => x.key === key); if (!a) throw err(404, '경보를 찾을 수 없습니다.');
    if (isSiteUser(req.user) && !(a.site && scopeOf(req.user).has(Number(a.site)))) throw err(403, '사업장 계정은 자기 사업장 경보만 처리합니다(공통 경보는 본사가 처리).');
    let taskId = null;
    if (status === '업무등록') { const t = getRecord(Number(req.body?.taskId)); if (!t || t.type !== 'task' || t.deletedAt || !canSee(req.user, t)) throw err(400, '연결할 업무를 찾을 수 없습니다.'); taskId = t.id; }
    const owner = req.body?.owner !== undefined ? String(req.body.owner || '').trim().slice(0, 50) : (a.state?.owner || ''); // 담당자(부서·직책 또는 이름 — 연락처 제외)
    const note = String(req.body?.note ?? a.state?.note ?? '').trim().slice(0, 500);
    const at = now();
    const ref = ALERTS().doc(a.manual ? key : docId(key));
    const prev = (await ref.get()).data() || {};
    const patch = { key, status, owner, note, taskId: taskId ?? prev.taskId ?? null, updatedAt: at, updatedBy: req.user.uid, history: [...(prev.history || []), { at, by: req.user.uid, status, note: note.slice(0, 100) }].slice(-50) };
    if (status === '해제') Object.assign(patch, { resolvedAt: at, resolvedBy: req.user.uid, resolvedEv: a.evIds });
    await ref.set(patch, { merge: true });
    res.json({ ok: true, key, status });
  }));
  app.post('/api/cc8/alerts/manual', wrap(async (req, res) => {
    notViewer(req);
    const v = validateManualAlert(req.body); if (v.error) throw err(400, v.error);
    if (isSiteUser(req.user)) { if (!v.alert.site || !scopeOf(req.user).has(v.alert.site)) throw err(400, '사업장 계정은 자기 사업장을 골라 등록합니다.'); }
    else if (v.alert.site && !getRecord(v.alert.site)) throw err(400, '사업장을 찾을 수 없습니다.');
    const at = now(); const ref = ALERTS().doc();
    await ref.set({ manual: true, ...v.alert, status: '신규', createdAt: at, createdBy: req.user.uid, history: [{ at, by: req.user.uid, status: '신규', note: '직접 등록' }] });
    res.json({ ok: true, key: ref.id });
  }));
  app.get('/api/cc8/alert-rules', wrap(async (req, res) => {
    const s = getSettings().cc8Alert || {};
    res.json({ rules: rulesNow(), defaults: ALERT_RULES_DEFAULT, fields: ALERT_RULE_FIELDS.map(([k, label, min, max]) => ({ k, label, min, max })), types: ALERT_TYPES, at: s.at || '', by: s.by ? userName(s.by) : '',
      history: (s.history || []).slice(-10).map((h) => ({ ...h, by: userName(h.by) })), admin: req.user.role === 'admin' });
  }));
  app.put('/api/cc8/alert-rules', wrap(async (req, res) => {
    if (req.user?.role !== 'admin') throw err(403, '경보 기준값은 관리자만 바꿀 수 있습니다.');
    const v = validateAlertRules(req.body?.rules || {}); if (v.error) throw err(400, v.error);
    const s = getSettings().cc8Alert || {}; const at = now();
    await setSettings({ cc8Alert: { rules: v.rules, at, by: req.user.uid, history: [...(s.history || []), { at, by: req.user.uid, note: String(req.body?.note || '').slice(0, 200), before: s.rules || null }].slice(-30) } });
    res.json({ rules: v.rules });
  }));

  // ═════════ 8-G 법령·정책 관제 ═════════
  app.get('/api/cc8/law', wrap(async (req, res) => {
    const lists = visibleLists(req.user);
    res.json({ today: kstToday(), ...lawWatch(lists, { today: kstToday() }), views: LAW_VIEWS, stagesList: LAW_STAGES });
  }));
  app.get('/api/cc8/law/:id', wrap(async (req, res) => {
    const r = getRecord(Number(req.params.id));
    if (!r || r.deletedAt || r.type !== 'law_change' || !canSee(req.user, r)) throw err(404, '법령 변경을 찾을 수 없습니다.');
    const lists = visibleLists(req.user);
    res.json({ id: r.id, code: r.code, title: r.data.title, links: lawLinks(r, lists), deadlines: deadlinesOf(r, lists.task || []), stage: { now: lawStage(r, kstToday()), manual: lawStageManual(r), note: r.data.lawStageNote || '', by: r.data.lawStageBy ? userName(r.data.lawStageBy) : '', at: r.data.lawStageAt || '', options: LAW_STAGES,
        canEdit: ['admin', 'user'].includes(req.user?.role), help: '수집 자료에 표시가 없는 단계(예: 심의 및 검토)는 담당자가 근거와 함께 직접 지정합니다. 지정을 지우면 자동 분류로 돌아갑니다.' },
      notice: '적용조건·적용 업종은 등록값입니다. 공식 근거 없이 적용 의무를 확정하지 않습니다.' });
  }));
  // 8.5 G1 진행 단계 직접 지정(관리자·본사 담당자). 빈 값이면 지정 해제 → 자동 분류. 기록 변경 이력은 updateRecord가 남긴다.
  app.put('/api/cc8/law/:id/stage', wrap(async (req, res) => {
    editor(req, '법령 진행 단계 지정');
    const r = getRecord(Number(req.params.id));
    if (!r || r.deletedAt || r.type !== 'law_change' || !canSee(req.user, r)) throw err(404, '법령 변경을 찾을 수 없습니다.');
    const v = validateLawStage(req.body); if (v.error) throw err(400, v.error);
    const patch = v.stage ? { lawStageManual: v.stage, lawStageNote: v.note, lawStageBy: req.user.uid, lawStageAt: now() } : { lawStageManual: '', lawStageNote: '', lawStageBy: req.user.uid, lawStageAt: now() };
    // 정의된 입력 항목이 아니므로 extra로 저장하고(입력 정리에서 빠지지 않게) 변경 이력은 직접 남긴다
    const before = lawStageManual(r) || '(자동 분류)';
    updateRecord(r.id, {}, { userId: req.user.uid, extra: patch, noHistory: true });
    addHistory(r.id, req.user.uid, 'law-stage', [{ field: 'lawStageManual', from: before, to: v.stage ? `${v.stage} — 근거: ${v.note}` : '(자동 분류)' }]);
    await commit();
    const after = getRecord(r.id);
    res.json({ stage: lawStage(after, kstToday()), manual: lawStageManual(after) });
  }));

  // ═════════ 8-H 산업재해 분석 ═════════
  app.get('/api/cc8/incidents', wrap(async (req, res) => {
    const lists = visibleLists(req.user);
    const industry = ['레미콘', '석산', '아스콘'].includes(req.query.industry) ? req.query.industry : '';
    res.json({ today: kstToday(), ...incidentAnalysis(lists.incident || [], { today: kstToday(), industry, siteIndustries: lists.site.map((s) => s.data.industry).filter(Boolean) }), canEdit: ['admin', 'user'].includes(req.user.role) });
  }));

  // ═════════ 8-I 위험성평가 통합 ═════════
  app.get('/api/cc8/ra', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const lists = visibleLists(req.user);
    const sites = lists.site.filter((s) => sel.all || sel.ids.includes(s.id)).sort((a, b) => String(a.data.name).localeCompare(String(b.data.name), 'ko'));
    const prio = await priorityDataC(req.user, {}).catch(() => null);
    const repeatBySite = new Map(); for (const o of prio?.open || []) if (['반복 발견', '개선완료 후 재발 의심', '기존 미완료 사항', '개선 진행 중 재확인'].includes(o.recurClass)) repeatBySite.set(Number(o.site), (repeatBySite.get(Number(o.site)) || 0) + 1);
    const insBySite = new Map((prio?.views?.today || []).map((s) => [s.site, s.inspections]));
    const ids = new Set(sites.map((s) => s.id));
    const l2 = { ...lists, cert: (lists.cert || []).filter((c) => sel.all || ids.has(Number(c.data.site))) };
    res.json({ today: kstToday(), ...raOverview(l2, { today: kstToday(), sites, repeatBySite, insBySite }), inspectOk: !!prio });
  }));

  // ═════════ 8-J 교육 통합 ═════════
  const getRec = (u) => (id) => { const r = getRecord(Number(id)); return r && !r.deletedAt && canSee(u, r) ? r : null; };
  const siteSet = (u) => new Set(visibleSites(u).map((s) => s.id));
  const planVisible = (u, p) => !p.deletedAt && (!p.site || canSeeSite(u, p.site)); // 전사 계획(site 없음)은 사업장 계정도 본다
  const planOut = (u, p) => {
    const g = getRec(u);
    return { ...p, state: eduState(p, g), siteName: p.site ? getRecord(Number(p.site))?.data?.name || '' : '전사', materialsInfo: (p.materials || []).map((id) => { const m = g(id); return m ? { id: m.id, code: m.code, title: m.data.title || m.data.name || '', type: m.type, status: m.data.status || '', ready: materialReady(m) } : { id, missing: true }; }),
      held: p.held ? { ...p.held, byName: userName(p.held.by) } : null, revisions: (p.revisions || []).slice(-20).map((r) => ({ ...r, byName: userName(r.by) })), createdByName: userName(p.createdBy) };
  };
  const loadPlans = async (u, year) => (await EDU().where('year', '==', year).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => planVisible(u, p));
  const checkMaterials = (u, ids) => { for (const id of ids || []) { const r = getRec(u)(id); if (!r || !['ppt', 'content', 'creative', 'doc'].includes(r.type)) throw err(400, `연결할 교육자료(${id})를 찾을 수 없습니다(교육 PPT·콘텐츠·홍보물·자료실만).`); } };
  app.get('/api/cc8/edu', wrap(async (req, res) => {
    const year = Number(req.query.year) || Number(kstToday().slice(0, 4)); if (year < 2000 || year > 2100) throw err(400, '연도를 확인해 주세요.');
    const plans = await loadPlans(req.user, year);
    const out = plans.map((p) => planOut(req.user, p)).sort((a, b) => (a.month || 13) - (b.month || 13) || String(a.date || '').localeCompare(String(b.date || '')) || String(a.topic).localeCompare(String(b.topic), 'ko'));
    res.json({ year, plans: out, summary: eduSummary(plans, getRec(req.user), { today: kstToday(), year }), types: EDU_TYPES, targets: EDU_TARGETS, states: EDU_SET_STATES, outputs: EDU_OUTPUTS, notice: EDU_NOTICE, canEdit: ['admin', 'user'].includes(req.user.role),
      sites: visibleSites(req.user).map((s) => ({ id: s.id, name: s.data.name })) });
  }));
  app.get('/api/cc8/edu/candidates', wrap(async (req, res) => {
    const year = Number(req.query.year) || Number(kstToday().slice(0, 4));
    const plans = await loadPlans(req.user, year);
    const prio = await priorityDataC(req.user, {}).catch(() => null);
    res.json(eduTopicCandidates(visibleLists(req.user), { today: kstToday(), plans, year, eduOpen: prio?.views?.edu || [] }));
  }));
  app.post('/api/cc8/edu', wrap(async (req, res) => {
    editor(req, '교육계획 등록');
    const v = validateEduPlan(req.body, { siteIds: siteSet(req.user) }); if (v.error) throw err(400, v.error);
    checkMaterials(req.user, v.plan.materials);
    const at = now(); const ref = EDU().doc();
    const p = { ...v.plan, held: null, createdAt: at, createdBy: req.user.uid, updatedAt: at, updatedBy: req.user.uid, revisions: [], deletedAt: null };
    await ref.set(p);
    res.json({ plan: planOut(req.user, { id: ref.id, ...p }) });
  }));
  const loadPlan = async (u, id) => { const ref = EDU().doc(String(id).slice(0, 60)); const s = await ref.get(); if (!s.exists || s.data().deletedAt || !planVisible(u, s.data())) throw err(404, '교육계획을 찾을 수 없습니다.'); return { ref, p: s.data() }; };
  app.put('/api/cc8/edu/:id', wrap(async (req, res) => {
    editor(req, '교육계획 수정');
    const { ref, p } = await loadPlan(req.user, req.params.id);
    const v = validateEduPlan({ ...p, ...req.body }, { siteIds: siteSet(req.user) }); if (v.error) throw err(400, v.error);
    checkMaterials(req.user, v.plan.materials.filter((id) => !(p.materials || []).includes(id)));
    const changes = eduDiff(p, v.plan); if (!Object.keys(changes).length) return res.json({ plan: planOut(req.user, { id: ref.id, ...p }), changed: false });
    const at = now(); const revisions = [...(p.revisions || []), { at, by: req.user.uid, changes, reason: String(req.body?.reason || '').trim().slice(0, 200) }].slice(-100);
    await ref.update({ ...v.plan, updatedAt: at, updatedBy: req.user.uid, revisions });
    res.json({ plan: planOut(req.user, { id: ref.id, ...p, ...v.plan, revisions }), changed: true });
  }));
  app.delete('/api/cc8/edu/:id', wrap(async (req, res) => {
    editor(req, '교육계획 삭제');
    const { ref, p } = await loadPlan(req.user, req.params.id); const at = now();
    await ref.update({ deletedAt: at, deletedBy: req.user.uid, revisions: [...(p.revisions || []), { at, by: req.user.uid, changes: { deletedAt: [null, at] }, reason: String(req.body?.reason || '').trim().slice(0, 200) }].slice(-100) });
    res.json({ ok: true });
  }));
  // 실시 기록(담당자 입력) — 교육자료 제작과 별개. 지우기(clear)는 이유를 남긴다.
  app.put('/api/cc8/edu/:id/held', wrap(async (req, res) => {
    editor(req, '교육 실시 기록');
    const { ref, p } = await loadPlan(req.user, req.params.id); const at = now();
    if (req.body?.clear) {
      const reason = String(req.body.reason || '').trim(); if (!reason) throw err(400, '실시 기록을 지우는 이유를 적어 주세요.');
      if (!p.held) throw err(400, '지울 실시 기록이 없습니다.');
      await ref.update({ held: null, updatedAt: at, updatedBy: req.user.uid, revisions: [...(p.revisions || []), { at, by: req.user.uid, changes: { held: [p.held, null] }, reason: reason.slice(0, 200) }].slice(-100) });
      return res.json({ ok: true, held: null });
    }
    if (p.status === '취소') throw err(400, '취소된 계획에는 실시 기록을 넣을 수 없습니다.');
    const v = validateHeld(req.body, kstToday()); if (v.error) throw err(400, v.error);
    const held = { ...v.held, by: req.user.uid, recordedAt: at };
    await ref.update({ held, updatedAt: at, updatedBy: req.user.uid, revisions: [...(p.revisions || []), { at, by: req.user.uid, changes: { held: [p.held || null, v.held] }, reason: '실시 기록' }].slice(-100) });
    res.json({ ok: true, held });
  }));
}
