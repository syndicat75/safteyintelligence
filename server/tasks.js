// 2-D — 본사 공통 업무 → 사업장별 개별 이행 업무(배정·이행 절차·이행현황·알림)
// 원칙
// - 공통 업무(본사)와 사업장 업무(개별 이행기록)는 별도 레코드. 공통 수정은 사업장이 따로 바꾸지 않은 공통 항목에만 반영된다.
// - 같은 배정을 다시 실행해도 사업장 업무는 사업장당 1건(멱등).
// - 사업장이 조치결과를 제출해도 본사 확인 전에는 최종 완료되지 않는다. 보완 요청 시 이전 제출 내용은 이력으로 보존.
// - 알림은 앱 내 알림만(이메일·문자·메신저 발송 없음), 같은 알림은 한 번만.
import { OPT, FLOW_CLOSED, taskStats, titleOf, kstToday } from '../shared/schema.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, link, commit, now } from './store.js';
import { notifyOnce, taskAudience } from './jobs.js';
import { canSee, canActOnTask, isSiteUser } from './access.js';
import { exportRecords } from './xlsx.js';

const COMMON = ['title', 'priority', 'urgency', 'workKind', 'taskType', 'cause', 'details', 'needDocs', 'relatedLaw', 'internalDue', 'legalDue', 'dueAt', 'reqDept', 'requester', 'ownerDept', 'orderKind', 'background', 'submitForm', 'mustCheck'];
export const childrenOf = (parentId) => allRecords({ type: 'task' }).filter((r) => Number(r.data.parentTask) === Number(parentId));
const isHq = (u) => u?.role === 'admin' || u?.role === 'user';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

// 대상 사업장 선택: all | industry | equipment | process | manual
export function targetSites(parent, { mode, industry, equipment, process: proc, siteIds } = {}) {
  const sites = allRecords({ type: 'site' }).filter((s) => s.data.active !== false && s.data.opStatus !== '비활성(폐쇄·매각 등)' && (parent.demo || !s.demo));
  switch (mode) {
    case 'all': return sites;
    case 'industry': if (!industry) throw err('업종을 선택하세요.'); return sites.filter((s) => s.data.industry === industry);
    case 'equipment': if (!equipment) throw err('설비를 선택하세요.'); return sites.filter((s) => (s.data.equipment || []).includes(equipment));
    case 'process': if (!proc) throw err('공정을 선택하세요.'); return sites.filter((s) => (s.data.processes || []).includes(proc));
    case 'manual': { const ids = new Set((siteIds || []).map(Number)); return sites.filter((s) => ids.has(s.id)); }
    default: throw err('선택 방식(전체/업종/설비/공정/직접 선택)을 지정하세요.');
  }
}

export async function assignTask(parent, criteria, user, { preview = false } = {}) {
  if (parent.data.parentTask) throw err('사업장별 업무는 다시 배정할 수 없습니다. 공통 업무에서 배정하세요.');
  const sites = targetSites(parent, criteria);
  const existing = new Map(childrenOf(parent.id).map((c) => [Number(c.data.site), c]));
  const list = sites.map((s) => ({ id: s.id, name: s.data.name, industry: s.data.industry || '', exists: existing.has(s.id) }));
  if (preview) return { sites: list, create: list.filter((x) => !x.exists).length };
  if (!list.length) throw err('조건에 맞는 사업장이 없습니다.');
  const created = [];
  const today = kstToday();
  const p = parent.data;
  for (const s of sites) {
    if (existing.has(s.id)) continue;
    const data = { ...Object.fromEntries(COMMON.map((k) => [k, p[k]]).filter(([, v]) => v !== undefined && v !== '')), title: `${p.title} — ${s.data.name}`.slice(0, 200),
      parentTask: parent.id, site: s.id, industries: s.data.industry && OPT.industries.includes(s.data.industry) ? [s.data.industry] : [],
      requestedAt: p.requestedAt || today, flow: '조치 요청', status: '미착수', requester: p.requester || user.uid };
    const c = await createRecord('task', data, { userId: user.uid, demo: !!parent.demo });
    link(c.id, parent.id);
    created.push(c);
  }
  const assign = { mode: criteria.mode, industry: criteria.industry || '', equipment: criteria.equipment || '', process: criteria.process || '', at: now(), by: user.uid, count: childrenOf(parent.id).length };
  updateRecord(parent.id, { flow: ['', undefined, '초안'].includes(p.flow) ? '조치 요청' : p.flow, requestedAt: p.requestedAt || today, requester: p.requester || user.uid }, { userId: user.uid, action: 'assign', extra: { assign } });
  if (created.length) addHistory(parent.id, user.uid, 'assign', [{ field: '업무 배정', from: '', to: `${created.length}개 사업장(${created.map((c) => getRecord(c.data.site)?.data.name).join(', ').slice(0, 250)})` }]);
  await commit();
  if (!parent.demo) for (const c of created) await notifyOnce('task', '신규 업무 배정', titleOf(c), `/tasks/${c.id}`, `tassign:${c.id}`, taskAudience(c)).catch(() => {});
  return { created: created.map((c) => c.id), skipped: list.filter((x) => x.exists).length, sites: list };
}

// 공통 업무 수정 → 사업장 업무에 반영(사업장에서 따로 바꾼 항목은 유지)
export function propagateParent(before, after, userId) {
  if (!before || after.type !== 'task' || after.data.parentTask) return 0;
  const kids = childrenOf(after.id).filter((c) => !c.deletedAt);
  if (!kids.length) return 0;
  let n = 0;
  for (const c of kids) {
    const patch = {};
    for (const k of COMMON) {
      const o = before.data[k]; const v = after.data[k];
      if (JSON.stringify(o ?? null) === JSON.stringify(v ?? null)) continue;
      const site = getRecord(c.data.site)?.data.name || '';
      if (k === 'title') { if (c.data.title === `${o} — ${site}`.slice(0, 200)) patch.title = `${v} — ${site}`.slice(0, 200); continue; }
      if (JSON.stringify(c.data[k] ?? null) === JSON.stringify(o ?? null)) patch[k] = v;
    }
    if (Object.keys(patch).length) { updateRecord(c.id, patch, { userId, action: 'parent-sync' }); n++; }
  }
  return n;
}

// 이행 절차
const SITE_MOVES = {
  '조치 요청': ['접수', '해당 없음 검토'],
  접수: ['조치 진행 중', '조치결과 제출', '해당 없음 검토'],
  '조치 진행 중': ['조치결과 제출', '해당 없음 검토'],
  '보완 요청': ['조치 진행 중', '조치결과 제출'],
};
const HQ_MOVES = {
  초안: ['조치 요청'],
  '조치결과 제출': ['본사 검토 중', '최종 완료', '보완 요청'],
  '본사 검토 중': ['최종 완료', '보완 요청'],
  '해당 없음 검토': ['해당 없음 승인', '보완 요청'],
};
const ADMIN_MOVES = { '최종 완료': ['본사 검토 중'], '해당 없음 승인': ['해당 없음 검토'], 취소: ['조치 요청'] }; // 승인 취소·복구

export function allowedMoves(u, rec) {
  const f = rec.data.flow;
  if (!f) return [];
  const out = new Set();
  if (canActOnTask(u, rec)) for (const x of SITE_MOVES[f] || []) out.add(x);
  if (isHq(u)) {
    for (const x of SITE_MOVES[f] || []) out.add(x); // 본사가 사업장 대신 기록 가능
    for (const x of HQ_MOVES[f] || []) out.add(x);
    if (!FLOW_CLOSED.includes(f)) out.add('취소');
    if (u.role === 'admin') for (const x of ADMIN_MOVES[f] || []) out.add(x);
  }
  return [...out];
}

export async function moveTask(rec, { to, note = '', result, doneAt, fileIds = [] } = {}, user) {
  if (!OPT.workFlow.includes(to)) throw err('알 수 없는 진행상태입니다.');
  if (!rec.data.flow) throw err('사업장 이행 절차를 쓰지 않는 업무입니다(진행상태 필드로 관리).');
  if (childrenOf(rec.id).length) throw err('공통 업무의 상태는 사업장별 업무의 이행 결과로 집계됩니다. 사업장 업무에서 기록하세요.');
  const from = rec.data.flow;
  if (!allowedMoves(user, rec).includes(to)) throw err(`'${from}' → '${to}' 변경 권한이 없거나 허용되지 않는 단계입니다.`, 403);
  const txt = String(note || '').slice(0, 4000);
  const patch = { flow: to };
  if (to === '조치결과 제출') {
    const r = String(result ?? rec.data.result ?? '').trim();
    if (!r) throw err('조치결과를 입력하세요.');
    patch.result = r.slice(0, 8000);
    patch.doneAt = /^\d{4}-\d{2}-\d{2}$/.test(doneAt || '') ? doneAt : rec.data.doneAt || kstToday();
    patch.status = '검토 중';
  }
  if (to === '해당 없음 검토' && !txt) throw err('해당 없음 사유를 입력하세요.');
  if (to === '보완 요청' && !txt) throw err('보완 요청 내용을 입력하세요.');
  if (to === '최종 완료') { patch.finalBy = user.uid; patch.finalAt = kstToday(); patch.status = '완료'; if (txt) patch.reviewNote = txt; }
  if (from === '최종 완료') { patch.finalBy = ''; patch.finalAt = ''; patch.status = '검토 중'; }
  if (to === '보완 요청') patch.reviewNote = txt;
  if (to === '접수' || to === '조치 진행 중') patch.status = '진행 중';
  if (to === '취소') patch.status = '보류';
  const entry = { from, to, by: user.uid, at: now(), note: txt, fileIds: (Array.isArray(fileIds) ? fileIds : []).map(Number).filter(Boolean), ...(to === '조치결과 제출' ? { result: patch.result, doneAt: patch.doneAt } : {}) };
  const flowLog = [...(rec.data.flowLog || []), entry].slice(-300);
  const r = updateRecord(rec.id, patch, { userId: user.uid, action: 'flow', extra: { flowLog } });
  await commit();
  if (!rec.demo) {
    const link = `/tasks/${rec.id}`; const t = titleOf(rec);
    const key = `tflow:${rec.id}:${flowLog.length}:${to}`;
    if (to === '조치결과 제출' || to === '해당 없음 검토') await notifyOnce('task', to === '조치결과 제출' ? '조치결과 제출' : '해당 없음 검토 요청', t, link, key, hqAudience(rec)).catch(() => {});
    if (to === '보완 요청' || to === '최종 완료' || to === '해당 없음 승인') await notifyOnce('task', to, t, link, key, taskAudience(rec)).catch(() => {});
  }
  return r;
}
function hqAudience(rec) {
  const ids = taskAudience(rec, { hq: true });
  return ids.length ? ids : null; // 요청자·담당자가 없으면 전체(본사) 사용자에게
}

export function progressOf(parent) {
  const kids = childrenOf(parent.id).filter((c) => !c.deletedAt);
  return { stats: taskStats(kids), children: kids };
}

export function registerTaskRoutes(app, { wrap, requireEditor }) {
  const task = (req, res) => {
    const r = getRecord(req.params.id);
    if (!r || r.deletedAt || r.type !== 'task' || !canSee(req.user, r)) { res.status(404).json({ error: '업무를 찾을 수 없습니다.' }); return null; }
    return r;
  };
  app.post('/api/tasks/:id/assign', requireEditor, wrap(async (req, res) => {
    const r = task(req, res); if (!r) return;
    const b = req.body || {};
    res.json(await assignTask(r, b, req.user, { preview: !!b.preview }));
  }));
  app.get('/api/tasks/:id/progress', wrap(async (req, res) => {
    const r = task(req, res); if (!r) return;
    if (isSiteUser(req.user)) return res.json({ stats: null, moves: allowedMoves(req.user, r) });
    const p = progressOf(r);
    res.json({ stats: p.stats, moves: allowedMoves(req.user, r), assign: r.data.assign || null });
  }));
  app.post('/api/tasks/:id/flow', wrap(async (req, res) => {
    const r = task(req, res); if (!r) return;
    const rec = await moveTask(r, req.body || {}, req.user);
    res.json({ record: getRecord(rec.id), moves: allowedMoves(req.user, getRecord(rec.id)) });
  }));
  app.get('/api/tasks/:id/export', requireEditor, wrap(async (req, res) => {
    const r = task(req, res); if (!r) return;
    const kids = childrenOf(r.id).filter((c) => !c.deletedAt);
    const buf = await exportRecords('task', kids, 'xlsx');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${r.code}_사업장별_이행현황.xlsx`)}`);
    res.send(Buffer.from(buf));
  }));
}
