// 재해사례 정보 보완(규칙 기반, AI 호출 없음): 미리보기 → 실행 → 되돌리기.
// - 비어 있거나 '미확인'인 발생일·발생 연월·재해 유형만 원문 표현으로 채운다. 담당자가 입력한 값은 바꾸지 않는다.
// - 실행한 기록마다 이전 값을 fillLog에 남겨 되돌릴 수 있다(되돌리기는 그 뒤 담당자가 바꾸지 않은 항목만).
import { allRecords, getRecord, updateRecord, commit, now } from './store.js';
import { kstToday } from '../shared/schema.js';
import { fillPatch, fillSummary } from '../shared/incidentFill.js';
import { incidentDataOf, AUTO_DRAFT, stable, pick } from './collect/reflect.js';

const strip = (v) => String(v || '').replace(/<[^>]*>/g, ' ');
function sourceText(inb) {
  if (!inb) return '';
  const raw = inb.data.raw && typeof inb.data.raw === 'object' ? Object.values(inb.data.raw).filter((v) => typeof v === 'string') : [];
  return [strip(inb.data.summary), ...raw.map(strip)].join('\n');
}

// 이미 보완한 사례를 다시 보완하면 처음 값(prev)과 처음 해시를 유지해 한 번에 모두 되돌릴 수 있게 한다.
function mergeLog(old, cur) {
  if (!old?.set) return cur;
  return { ...cur, prev: { ...cur.prev, ...old.prev }, set: { ...old.set, ...cur.set }, basis: { ...(old.basis || {}), ...(cur.basis || {}) }, prevAutoHash: old.prevAutoHash ?? cur.prevAutoHash };
}

export function planFill({ ids = null } = {}) {
  const today = kstToday();
  const want = ids ? new Set(ids.map(Number)) : null;
  const items = []; let skippedConfirmed = 0; let scanned = 0;
  for (const r of allRecords({ type: 'incident' })) {
    if (r.demo || (want && !want.has(r.id))) continue;
    scanned++;
    const inb = r.data.autoFrom ? getRecord(r.data.autoFrom) : null;
    const { patch, basis } = fillPatch(r.data, sourceText(inb), { today });
    if (!Object.keys(patch).length) continue;
    if (r.data.draftState && r.data.draftState !== AUTO_DRAFT) { skippedConfirmed++; continue; } // 담당자 확인 자료는 손대지 않음
    items.push({
      id: r.id, title: String(r.data.title || '').slice(0, 120),
      changes: Object.entries(patch).map(([field, to]) => ({ field, from: r.data[field] ?? '', to, basis: basis[field] })),
      patch, basis, inbId: inb && !inb.deletedAt ? inb.id : null,
    });
  }
  return { scanned, items, skippedConfirmed, summary: fillSummary(items) };
}

export async function runFill({ ids = null, userId = null } = {}) {
  const plan = planFill({ ids });
  let applied = 0;
  for (const it of plan.items) {
    const r = getRecord(it.id); if (!r || r.deletedAt) continue;
    const inb = it.inbId ? getRecord(it.inbId) : null;
    let keys = null; let wasUntouched = false;
    if (inb && r.data.autoFrom === inb.id && r.data.autoHash) {
      keys = Object.keys(incidentDataOf(inb));
      wasUntouched = stable('incident', pick(r.data, keys)) === r.data.autoHash;
    }
    const prev = Object.fromEntries(Object.keys(it.patch).map((k) => [k, r.data[k] ?? '']));
    const next = { ...r.data, ...it.patch };
    // 손대지 않은 초안이면 변경 판정 해시도 맞춰, 이후 원문 갱신 시 평소처럼 자동 갱신되게 한다.
    const autoHash = wasUntouched ? stable('incident', pick(next, [...new Set([...keys, ...Object.keys(it.patch)])])) : r.data.autoHash;
    updateRecord(r.id, it.patch, { userId, action: 'incident-fill', extra: { autoHash: autoHash ?? null, fillLog: mergeLog(r.data.fillLog, { at: now(), by: userId, prev, set: it.patch, basis: it.basis, prevAutoHash: r.data.autoHash ?? null }) } });
    applied++;
  }
  await commit();
  return { applied, summary: plan.summary, skippedConfirmed: plan.skippedConfirmed };
}

export async function undoFill({ userId = null } = {}) {
  let reverted = 0; let kept = 0;
  for (const r of allRecords({ type: 'incident' })) {
    const log = r.data.fillLog; if (!log?.set) continue;
    const back = {};
    for (const [k, v] of Object.entries(log.set)) { if (r.data[k] === v) back[k] = log.prev?.[k] ?? ''; else kept++; }
    const allBack = Object.keys(back).length === Object.keys(log.set).length;
    updateRecord(r.id, back, { userId, action: 'incident-fill-undo', extra: { fillLog: null, ...(allBack ? { autoHash: log.prevAutoHash ?? null } : {}) } });
    reverted++;
  }
  await commit();
  return { reverted, keptEdited: kept };
}

export function registerIncidentFillRoutes(app, { wrap, requireAdmin }) {
  app.get('/api/incidents/fill/preview', requireAdmin, wrap(async (req, res) => {
    const p = planFill();
    res.json({ scanned: p.scanned, summary: p.summary, skippedConfirmed: p.skippedConfirmed, items: p.items.slice(0, 300).map(({ patch, basis, inbId, ...x }) => x),
      undoable: allRecords({ type: 'incident' }).filter((r) => r.data.fillLog?.set).length });
  }));
  app.post('/api/incidents/fill/run', requireAdmin, wrap(async (req, res) => {
    if (req.body?.confirm !== true) return res.status(400).json({ error: '미리보기를 확인한 뒤 실행 확인(confirm)이 필요합니다.' });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 2000) : null;
    res.json(await runFill({ ids, userId: req.user.uid }));
  }));
  app.post('/api/incidents/fill/undo', requireAdmin, wrap(async (req, res) => {
    if (req.body?.confirm !== true) return res.status(400).json({ error: '되돌리기 확인(confirm)이 필요합니다.' });
    res.json(await undoFill({ userId: req.user.uid }));
  }));
}
