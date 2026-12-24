// 5.5-F 계정별 AI 업무 기억과 업무 이어가기.
// 저장 위치: work_memory/{uid}(사용 여부) · work_memory/{uid}/items/{id}(기억) — 서버 전용 컬렉션(브라우저 직접 접근 없음, 보안 규칙 기본 거부).
// 계정(uid)마다 따로 저장하며 다른 사용자의 기억을 읽거나 바꾸는 경로가 없다. 백업 범위(backup36 BACKUP_SCOPE)에도 넣지 않는다(개인 자료).
import { fdb } from './firebase.js';
import { now, allRecords, getRecord, allLinks } from './store.js';
import { canSee } from './access.js';
import { kstToday, ENTITIES } from '../shared/schema.js';
import { MEMORY_KINDS, MEMORY_MAX, memoryReject, cleanMemoryInput, memoryForQuestion, continuityIntent } from '../shared/workMemory.js';

const metaRef = (uid) => fdb().doc(`work_memory/${uid}`);
const itemsRef = (uid) => fdb().collection(`work_memory/${uid}/items`);
const who = (req) => req.member?.uid || req.user?.uid || null;
const bad = (res, msg, status = 400, extra = {}) => res.status(status).json({ error: msg, ...extra });

export async function loadMemory(uid) {
  if (!uid) return { enabled: false, items: [] };
  const [m, snap] = await Promise.all([metaRef(uid).get(), itemsRef(uid).limit(MEMORY_MAX + 20).get()]);
  const enabled = m.exists ? m.data().enabled !== false : true;
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return { enabled, items };
}
export async function deleteMemory(uid) {
  for (;;) { const qs = await itemsRef(uid).limit(400).get(); if (qs.empty) break; const b = fdb().batch(); qs.docs.forEach((d) => b.delete(d.ref)); await b.commit(); }
  await metaRef(uid).delete().catch(() => {});
}
// 답변에 쓴 기억: 사용 횟수·마지막 사용 시각만 갱신(내용은 그대로, 그사이 지운 기억은 되살리지 않음)
export async function touchMemory(uid, ids = []) {
  if (!uid || !ids.length) return;
  const { FieldValue } = await import('firebase-admin/firestore');
  const at = now();
  await Promise.all(ids.slice(0, 10).map((id) => itemsRef(uid).doc(String(id)).update({ usedAt: at, useCount: FieldValue.increment(1) }).catch(() => {})));
}
// 질문에 맞는 기억(사용 중일 때만)
export async function memoryContext(uid, question) {
  const m = await loadMemory(uid).catch(() => ({ enabled: false, items: [] }));
  if (!m.enabled) return { enabled: false, used: [], count: m.items.length };
  return { enabled: true, used: memoryForQuestion(m.items, question), count: m.items.length };
}
// AI에 함께 보낼 기억: 선호·관심(업종·법령·키워드·형식·비율·글꼴·대상·자주 하는 일)은 보내고,
// 업무 내용(담당 업무·양식·진행 중 업무·검토사항·판단기준)은 관리자 '사내 자료 AI 전송'이 켜진 경우만 보낸다(가림 처리는 aiJson이 함).
const PREF_KINDS = new Set(['industry', 'law', 'keyword', 'reportFormat', 'eduRatio', 'font', 'audience', 'frequent']);
export function memoryForAi(ctx, { sendInternal = false } = {}) {
  if (!ctx?.enabled || !ctx.used?.length) return { lines: [], used: ctx?.used || [] };
  const used = ctx.used.map((m) => ({ ...m, sentToAi: PREF_KINDS.has(m.kind) || !!sendInternal }));
  const lines = used.filter((m) => m.sentToAi).map((m) => `- ${m.label}: ${m.text}`);
  return { lines, used };
}

// ───────── 업무 이어가기(사용자 본인 기록·볼 수 있는 자료만) ─────────
const T = (r) => r?.data?.title || r?.data?.name || r?.code || '';
const kd = (v) => new Date(new Date(v).getTime() + 9 * 3600000).toISOString().slice(0, 10);
const mine = (r, uid) => r.createdBy === uid || r.updatedBy === uid;
const latest = (a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')) || b.id - a.id;
// 완료 판단은 기록된 값만(사업장 배정 업무는 이행 상태, 아니면 진행상태) — 경영진 보고 집계(isDoneT)와 같은 기준 + 해당 없음·취소
const DONE = (t) => (t.data.flow ? ['최종 완료', '해당 없음 승인', '취소'].includes(t.data.flow) : ['완료', '해당 없음'].includes(t.data.status));
const bg = (s) => { const o = new Set(); for (const w of String(s || '').replace(/[^가-힣A-Za-z0-9]/g, ' ').split(/\s+/)) { if (w.length < 2) continue; for (let i = 0; i < w.length - 1; i++) o.add(w.slice(i, i + 2)); } return o; };
const sim = (a, b) => { const A = bg(a); const B = bg(b); if (!A.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / A.size; };
const linkedOf = (id) => allLinks().filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a)).map((x) => getRecord(x)).filter((r) => r && !r.deletedAt);
const view = (r, extra = {}) => ({ id: r.id, type: r.type, code: r.code, title: T(r), at: r.updatedAt || r.createdAt, to: ENTITIES[r.type]?.path ? `/${ENTITIES[r.type].path}/${r.id}` : '', ...extra });

export async function continuity(user, question, { today = kstToday(), history = [] } = {}) {
  const intent = continuityIntent(question);
  if (!intent || !user?.uid) return null;
  const uid = user.uid;
  const visible = (type) => allRecords({ type }).filter((r) => !r.deletedAt && !r.demo && canSee(user, r));
  const histIds = new Set(history.flatMap((h) => (h.ids || []).map(Number).filter(Boolean))); // 최근 질문에서 본 자료(질문 기록의 근거 자료 번호)
  const out = { key: intent.key, label: intent.label, items: [], actions: [], note: '' };
  if (intent.key === 'edu') {
    const recs = ['ppt', 'creative', 'content'].flatMap(visible).filter((r) => mine(r, uid)).sort(latest).slice(0, 3);
    out.items = recs.map((r) => view(r, { format: r.type === 'ppt' ? { ratio: r.data.ratio || '16:9', design: r.data.design || '', target: r.data.target || '', audience: r.data.audience || '', durationMin: r.data.durationMin || '' } : r.type === 'creative' ? { kind: r.data.kind || '' } : { contentType: r.data.contentType || '' } }));
    const ppt = recs.find((r) => r.type === 'ppt');
    if (ppt) out.actions.push({ label: '같은 형식(비율·디자인·대상)으로 새 교육자료 만들기', to: `/ppt/new?from=${ppt.id}` });
    out.note = recs.length ? '내가 만든 교육자료 중 가장 최근 것입니다. 새로 만들 때 같은 설정을 불러옵니다(내용은 새 근거 자료로 다시 만듭니다).' : '내가 만든 교육자료(PPT·홍보물·콘텐츠)가 없습니다.';
  } else if (intent.key === 'ra') {
    const ras = visible('ra').filter((r) => mine(r, uid) || histIds.has(r.id)).sort(latest);
    const ra = ras[0];
    if (ra) {
      const open = linkedOf(ra.id).filter((r) => r.type === 'task' && canSee(user, r) && !DONE(r));
      out.items = [view(ra, { role: '최근 검토한 위험성평가' }), ...open.map((t) => view(t, { role: '미완료 후속 업무', status: t.data.flow || t.data.status || '', dueAt: t.data.dueAt || '' }))];
      out.note = open.length ? `연결된 후속 업무 중 완료되지 않은 ${open.length}건입니다(완료 여부는 담당자 확인 기준).` : '이 위험성평가에 연결된 미완료 후속 업무가 없습니다. 검토사항을 업무로 만들지 않았다면 위험성평가 화면에서 확인하세요.';
    } else out.note = '내가 작성·수정했거나 최근 질문에서 본 위험성평가가 없습니다.';
  } else if (intent.key === 'report') {
    const ym = today.slice(0, 7); const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); const prevYm = d.toISOString().slice(0, 7);
    const reps = visible('execreport').filter((r) => String(r.data.periodFrom || '').slice(0, 7) === prevYm || String(r.data.periodTo || '').slice(0, 7) === prevYm).sort(latest);
    const monthly = (r) => r.data.kind === '월간 업무보고';
    const rep = reps.find((r) => monthly(r) && mine(r, uid)) || reps.find(monthly) || reps.find((r) => mine(r, uid)) || reps[0];
    if (rep) {
      const { loadContent } = await import('./execreport.js');
      const c = await loadContent(rep).catch(() => null);
      const rows = (c?.items || []).find((i) => i.key === 'next')?.list?.rows || [];
      const TYPE = { '업무 기한': 'task', '법령 시행': 'law_change', '인정·재인정 심사': 'cert', '콘텐츠 기한': 'content' };
      const pool = {}; const cands = (t) => (pool[t] ||= visible(t));
      out.items = [view(rep, { role: `${rep.data.kind || '업무보고'} · ${prevYm}` }), ...rows.slice(0, 30).map((row) => {
        const [kind, title, date, was] = row; const t = TYPE[kind];
        // 같은 제목 우선(같은 날짜 일정이면 그것), 없으면 제목 유사도 0.8 이상
        const exact = t ? cands(t).filter((r) => T(r) === title) : [];
        const cur = t ? exact.find((r) => [r.data.dueAt, r.data.auditAt, r.data.effectiveAt].includes(date)) || exact[0] || cands(t).find((r) => sim(title, T(r)) >= 0.8) || null : null;
        return { title, kind, date, was, now: cur ? (cur.data.flow || cur.data.status || cur.data.applicability || '') : '', done: cur && t === 'task' ? DONE(cur) : null, id: cur?.id || null, type: cur?.type || null, to: cur && ENTITIES[cur.type]?.path ? `/${ENTITIES[cur.type].path}/${cur.id}` : '' };
      })];
      out.note = rows.length ? `보고서의 '다음 기간 주요 일정' ${rows.length}건${rows.length > 30 ? '(앞 30건)' : ''}과 현재 상태를 비교했습니다(현재 상태는 자료에 기록된 값 그대로, 완료 여부는 담당자 확인 기준).` : (c ? "보고서의 '다음 기간 주요 일정'이 비어 있습니다." : '보고서 내용을 불러오지 못했습니다(집계 전이거나 저장 파일 없음).');
    } else out.note = `${prevYm} 기간 업무보고가 없습니다.`;
  } else if (intent.key === 'incident') {
    const incs = visible('incident').filter((r) => mine(r, uid) || histIds.has(r.id)).sort(latest);
    const inc = incs[0];
    if (inc) {
      const since = kd(inc.updatedAt || inc.createdAt);
      const pool = ['inbox', 'info', 'incident'].flatMap(visible).filter((r) => r.id !== inc.id && kd(r.createdAt) >= since);
      const rel = pool.map((r) => ({ r, s: sim(T(inc), T(r)) })).filter((x) => x.s >= 0.35).sort((a, b) => b.s - a.s).slice(0, 8);
      const linked = linkedOf(inc.id).filter((r) => kd(r.createdAt) >= since && canSee(user, r));
      const seen = new Set();
      out.items = [view(inc, { role: `최근 검토한 사고사례(${since})` }), ...[...linked, ...rel.map((x) => x.r)].filter((r) => !seen.has(r.id) && seen.add(r.id)).map((r) => view(r, { role: '이후 들어온 관련 자료' }))];
      out.note = out.items.length > 1 ? `검토일(${since}) 이후 들어온 같은 주제 자료입니다(제목 비교·연결 기준, 같은 사고인지 원문으로 확인).` : `검토일(${since}) 이후 들어온 관련 자료가 없습니다.`;
    } else out.note = '내가 수정했거나 최근 질문에서 본 사고사례가 없습니다.';
  }
  return out;
}

// ───────── 기억 관리 API(본인 것만) ─────────
export function registerMemoryRoutes(app, { wrap }) {
  app.get('/api/me/memory', wrap(async (req, res) => {
    const uid = who(req); const m = await loadMemory(uid);
    res.json({ enabled: m.enabled, items: m.items, kinds: MEMORY_KINDS, max: MEMORY_MAX });
  }));
  app.post('/api/me/memory', wrap(async (req, res) => {
    const uid = who(req); const { kind, text } = cleanMemoryInput(req.body);
    if (!kind) return bad(res, '기억 종류를 고르세요.');
    if (!text) return bad(res, '기억할 내용을 입력하세요.');
    const why = memoryReject(text);
    if (why.length) return bad(res, `${why.join('·')}로 보이는 내용은 기억하지 않습니다. 해당 부분을 지우고 다시 저장하세요.`, 400, { rejected: why });
    const m = await loadMemory(uid);
    if (m.items.some((x) => x.kind === kind && x.text === text)) return bad(res, '같은 내용이 이미 기억되어 있습니다.', 409);
    if (m.items.length >= MEMORY_MAX) return bad(res, `기억은 ${MEMORY_MAX}개까지 저장합니다. 쓰지 않는 기억을 지우세요.`, 409);
    const at = now(); const ref = itemsRef(uid).doc();
    const item = { kind, text, active: true, source: 'manual', createdAt: at, updatedAt: at, useCount: 0 };
    await ref.set(item);
    if (!(await metaRef(uid).get()).exists) await metaRef(uid).set({ enabled: true, updatedAt: at });
    res.json({ item: { id: ref.id, ...item } });
  }));
  app.patch('/api/me/memory/:id', wrap(async (req, res) => {
    const uid = who(req); const ref = itemsRef(uid).doc(String(req.params.id).replace(/[^\w-]/g, ''));
    const cur = await ref.get(); if (!cur.exists) return bad(res, '기억을 찾을 수 없습니다.', 404);
    const patch = {};
    if (req.body?.text !== undefined || req.body?.kind !== undefined) {
      const { kind, text } = cleanMemoryInput({ kind: req.body.kind ?? cur.data().kind, text: req.body.text ?? cur.data().text });
      if (!kind || !text) return bad(res, '기억 종류와 내용이 필요합니다.');
      const why = memoryReject(text);
      if (why.length) return bad(res, `${why.join('·')}로 보이는 내용은 기억하지 않습니다.`, 400, { rejected: why });
      Object.assign(patch, { kind, text });
    }
    if (req.body?.active !== undefined) patch.active = !!req.body.active;
    patch.updatedAt = now();
    await ref.set(patch, { merge: true });
    res.json({ item: { id: ref.id, ...cur.data(), ...patch } });
  }));
  app.delete('/api/me/memory/:id', wrap(async (req, res) => {
    const uid = who(req); await itemsRef(uid).doc(String(req.params.id).replace(/[^\w-]/g, '')).delete(); res.json({ ok: true });
  }));
  app.post('/api/me/memory/reset', wrap(async (req, res) => {
    const uid = who(req); const n = (await loadMemory(uid)).items.length; await deleteMemory(uid); res.json({ ok: true, deleted: n });
  }));
  app.post('/api/me/memory/settings', wrap(async (req, res) => {
    const uid = who(req); const enabled = req.body?.enabled !== false;
    await metaRef(uid).set({ enabled, updatedAt: now() }, { merge: true });
    res.json({ enabled });
  }));
}
