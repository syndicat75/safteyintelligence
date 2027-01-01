// 5.5-G 업무 후속관리 API.
// - 월간 미완료 업무 이월: 미리보기(GET) → 선택 실행(POST) → 되돌리기(POST undo). 업무 상태·완료 여부는 바꾸지 않는다.
// - 업무별 후속정보(완료 후 새로 들어온 같은 주제 자료)·관련 문서 후보(제목 유사·같은 법령) — 볼 수 있는 자료만.
// - 관련 문서 자동연결: 제목·발생 근거·세부 내용에 적힌 관리번호와 '관련 사고사례' 항목만 자동으로 연결(추측 연결 없음).
// - 반복업무 템플릿: 업무 등록(중복 확인)만 여기서, 자동화 규칙은 기존 자동화 API로 만들며 항상 꺼진 상태로 저장된다.
import { allRecords, getRecord, createRecord, updateRecord, link, allLinks, commit, addHistory } from './store.js';
import { canSee } from './access.js';
import { kstToday, titleOf } from '../shared/schema.js';
import { carryCandidates, carryPatch, carryUndoPatch, afterDoneInfo, relatedCandidates, codesIn, REPEAT_TEMPLATE, firstDue, taskDuplicates, RELATED_TYPES, baseState } from '../shared/followup.js';

const bad = (res, msg, status = 400, extra = {}) => res.status(status).json({ error: msg, ...extra });
export const linkedIdsOf = (id) => new Set(allLinks().filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a)));

// 업무를 만들거나 고칠 때: 적힌 관리번호·관련 사고사례를 자동 연결(이미 연결된 것은 건너뜀). 연결은 변경이력에 남기고 연결 수를 돌려준다.
export function autoLinkTask(rec, user = null) {
  if (!rec || rec.type !== 'task') return 0;
  const uid = user?.uid || null;
  const linked = linkedIdsOf(rec.id); let n = 0;
  const byCode = new Map(); const codes = codesIn(rec.data);
  if (codes.length) for (const r of allRecords()) if (r.code && codes.includes(r.code)) byCode.set(r.code, r);
  const ids = [...[...byCode.values()].map((r) => r.id), ...(Array.isArray(rec.data.incidentRefs) ? rec.data.incidentRefs.map(Number) : [])];
  for (const id of new Set(ids)) {
    const r = getRecord(id);
    if (!r || r.deletedAt || r.id === rec.id || linked.has(r.id) || !!r.demo !== !!rec.demo || (user && !canSee(user, r))) continue; // 저장한 사람이 볼 수 있는 자료만
    link(rec.id, r.id); linked.add(r.id); n++;
    addHistory(rec.id, uid, 'link', [{ field: '_link', from: '', to: `${r.code} ${titleOf(r)} (자동 연결)` }]);
    addHistory(r.id, uid, 'link', [{ field: '_link', from: '', to: `${/-{4}$/.test(rec.code) ? '' : `${rec.code} `}${titleOf(rec)} (업무에서 자동 연결)` }]); // 새 업무는 저장 전이라 관리번호가 아직 없음
  }
  return n;
}
export const findTaskDuplicates = (data, { excludeId = null, demo = false } = {}) => taskDuplicates(data, allRecords({ type: 'task' }), { excludeId, demo });

export function registerFollowupRoutes(app, { wrap, requireEditor }) {
  const visibleTasks = (u) => allRecords({ type: 'task' }).filter((t) => !t.deletedAt && canSee(u, t));
  // 이월 미리보기: 이번 달 1일 전이 기한인 열린 업무(이번 달로 아직 이월 안 함)와 되돌릴 수 있는 건수
  app.get('/api/tasks/carry', requireEditor, wrap(async (req, res) => {
    const today = kstToday(); const month = today.slice(0, 7); const tasks = visibleTasks(req.user);
    const undoable = tasks.filter((t) => carryUndoPatch(t, month)).length;
    res.json({ month, today, candidates: carryCandidates(tasks, today), undoable, note: '이월은 업무 목록의 이번 달 묶음에 넣는 표시입니다. 상태·완료 여부는 바꾸지 않으며, 기한은 선택한 경우만 이번 달 말일로 바꾸고 원래 기한을 기록합니다.' });
  }));
  // 이월 실행(선택한 업무만). dueMode: keep(기한 유지) | monthEnd(이번 달 말일)
  app.post('/api/tasks/carry', requireEditor, wrap(async (req, res) => {
    const today = kstToday(); const month = today.slice(0, 7);
    const want = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Boolean));
    if (!want.size) return bad(res, '이월할 업무를 선택하세요.');
    const dueMode = req.body?.dueMode === 'monthEnd' ? 'monthEnd' : 'keep';
    const cand = new Map(carryCandidates(visibleTasks(req.user), today).map((c) => [c.id, c]));
    const done = []; const skipped = [];
    for (const id of want) {
      if (!cand.has(id)) { skipped.push(id); continue; }
      const t = getRecord(id); const { patch, extra } = carryPatch(t, today, { dueMode, by: req.user.uid, at: new Date().toISOString() });
      updateRecord(id, patch, { userId: req.user.uid, action: 'carry', extra });
      done.push(id);
    }
    if (done.length) await commit();
    res.json({ month, carried: done.length, ids: done, skipped: skipped.length, dueMode });
  }));
  // 되돌리기: 이번 달 이월 기록이 마지막인 업무만 이전 값으로
  app.post('/api/tasks/carry/undo', requireEditor, wrap(async (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.body?.month || '') ? req.body.month : kstToday().slice(0, 7);
    let n = 0;
    for (const t of visibleTasks(req.user)) {
      const u = carryUndoPatch(t, month); if (!u) continue;
      updateRecord(t.id, u.patch, { userId: req.user.uid, action: 'carry-undo', extra: u.extra }); n++;
    }
    if (n) await commit();
    res.json({ month, restored: n });
  }));
  // 업무별 후속정보·관련 문서 후보(조회만)
  app.get('/api/tasks/:id/followup', wrap(async (req, res) => {
    const t = getRecord(req.params.id);
    if (!t || t.type !== 'task' || t.deletedAt || !canSee(req.user, t)) return bad(res, '업무를 찾을 수 없습니다.', 404);
    const linked = linkedIdsOf(t.id);
    const pool = allRecords().filter((r) => !r.deletedAt && !!r.demo === !!t.demo && RELATED_TYPES.concat(['inbox']).includes(r.type) && canSee(req.user, r));
    const done = baseState(t) === '완료';
    res.json({
      afterDone: done ? afterDoneInfo(t, pool, { linkedIds: linked }) : [],
      related: relatedCandidates(t, pool, { linkedIds: linked }),
      linkedCount: [...linked].filter((id) => { const r = getRecord(id); return r && !r.deletedAt && canSee(req.user, r); }).length, // 볼 수 있는 연결만 센다
      note: '제목 비교·같은 관련 법령 기준의 후보입니다. 같은 사고·같은 업무인지는 원문으로 확인하고, 연결은 담당자가 정합니다.',
    });
  }));
  // 반복업무 템플릿으로 업무 등록(같은 업무가 처리 중이면 409, force로 그래도 등록)
  app.post('/api/tasks/templates/:key', requireEditor, wrap(async (req, res) => {
    const tpl = REPEAT_TEMPLATE[req.params.key]; if (!tpl?.task) return bad(res, '업무로 등록할 수 없는 템플릿입니다.', 404);
    const today = kstToday();
    const data = { ...tpl.task, status: '미착수', priority: '일반', repeat: tpl.repeat || '반복 안 함', dueAt: firstDue(today, tpl.repeat) || undefined, foundAt: today, cause: `반복업무 템플릿: ${tpl.label}`, assignee: req.user.uid };
    if (!data.dueAt) delete data.dueAt;
    if (!req.body?.force) { const dups = findTaskDuplicates(data); if (dups.length) return bad(res, '같은 업무가 이미 처리 중입니다.', 409, { duplicates: dups }); }
    const rec = await createRecord('task', data, { userId: req.user.uid });
    await commit();
    res.json({ record: getRecord(rec.id) });
  }));
}
