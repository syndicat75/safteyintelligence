// 7.5단계 3차: 반복 위험요인(E)·위험지도(F)·설비 관리·QR(G)·맞춤 점검표(H)·모바일 점검(I) — /api/ims/*
// 원칙
// - 점검·사진 접근은 7단계 규칙(canSeeInspection) 그대로. 볼 수 없는 점검의 사진·위험요인은 어떤 목록·집계에도 넣지 않는다.
// - 유사성은 프로그램 제안이며 같은 지적사항·같은 설비 연결은 담당자가 확정한다. 실제 재발은 '개선 확인 후 다시 발견'만 센다.
// - 도면·설비 위치는 기본 비공개(작성자만), 외부 지도·AI로 보내지 않는다. 점검 자료가 없는 구역은 '미점검'으로 표시한다.
// - QR에는 임의 토큰 주소만 담고(개인정보·내부자료·다운로드 주소 없음), 스캔 뒤에도 로그인·권한을 확인한다.
// - 점검표: 법령 근거는 담당자가 입력한 항목만 '법령'으로 표시, 배점은 담당자가 정한 값만. 고르지 않은 항목은 '미점검' 그대로.
// - 여러 기기 저장 충돌은 version으로 막고(409) 조용히 덮어쓰지 않는다.
import crypto from 'node:crypto';
import multer from 'multer';
import { createRequire } from 'node:module';
import { fdb, fbucket } from './firebase.js';
import { voiceUpload, saveVoice, sendVoice, dropVoiceFile } from './voice.js';
import { getRecord, allRecords, cachedUsers, createRecord, addHistory, commit, now } from './store.js';
import { isSiteUser, scopeOf } from './access.js';
import { aiJson } from './ai3.js';
import { reserveInspect, releaseInspect, noteInspect } from './inspectQuota.js';
import { PDF_FONT_OPTS, drawLine, imageSize } from './ppt.js';
import { kstToday } from '../shared/schema.js';
import { PRIORITY } from '../shared/inspect.js';
import {
  RECUR_CLASSES, RECUR_PERIODS, RECUR_TASK_KINDS, ROOT_REVIEW_POINTS, classifyGroup, suggestGroups, similarCases, PIN_COLORS, pinStatus, zoneSummary, MAP_KINDS,
  EQUIP_EXAMPLES, nextCheck, CL_TYPES, CL_RESULTS, CL_BAD, BASIS_KINDS, SCORE_METHODS, clScore, CL_ITEM_KEYS, CL_AI_SYSTEM, CL_AI_SCHEMA, CL_PROMPT_VER,
} from '../shared/improve3.js';
import { INS, PH, libs, fontFiles, err, str, wrapText, isJpeg, canSeeInspection, inspectSettings, stripJpegMeta, renderPng } from './inspect.js';
import { DEFAULT_TEMPLATES } from '../shared/inspect.js';

const lazy = createRequire(import.meta.url);
export const EQ = () => fdb().collection('imp_equip');
const RC = () => fdb().collection('imp_recur');
const MP = () => fdb().collection('imp_maps');
export const CL = () => fdb().collection('imp_cl');
const IMP = () => fdb().collection('inspect_improves');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const newId = () => `${Date.now().toString(36)}${crypto.randomBytes(5).toString('hex')}`;
export const userName = (uid) => (uid ? cachedUsers().find((x) => x.uid === uid)?.name || '' : '');
export const siteName = (id) => (id ? getRecord(id)?.data?.name || '' : '');
export const isStaff = (u) => ['admin', 'user'].includes(u?.role) && !isSiteUser(u);
// 저장 시각(UTC ISO) → 한국 날짜(yyyy-mm-dd). 점검일(KST)과 비교할 때 반드시 변환
export const kd = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; };
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
const hist = (d, by, act, extra = {}) => [...(d.history || []), { at: now(), by, act, ...extra }].slice(-60);
const testEnv = () => !!process.env.GEMINI_BASE_URL;
const validSite = (v) => { const r = v ? getRecord(Number(v)) : null; return r && r.type === 'site' && !r.deletedAt ? r.id : null; };
export const docs = async (col, q) => (await (q ? q(col()) : col()).get()).docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !x.deletedAt);
const SCOPES = ['private', 'staff', 'site'];
// 7단계 점검과 같은 공유 범위 규칙(작성자 / 본사 / 사업장)
const canSeeShared = (u, d) => !!d && !d.deletedAt && (d.owner === u.uid || (d.scope === 'staff' && !isSiteUser(u)) || (d.scope === 'site' && (isSiteUser(u) ? !!d.site && scopeOf(u).has(Number(d.site)) : true)));
// 설비·반복 묶음: 본사 계정은 모두, 사업장 계정은 자기 사업장만
export const canSeeSite = (u, site) => !isSiteUser(u) || (!!site && scopeOf(u).has(Number(site)));
const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const attach = (res, type, name) => res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` });

// ───────── 공통: 볼 수 있는 점검의 위험요인(발견 기록) ─────────
// 8.5단계 2차 사업장별 색인: 사업장 하나를 물으면 점검 컬렉션 전체 대신 그 사업장 점검만 조회한다(site 단일 필드 색인, 자동 생성).
// 숫자·문자 두 형태를 함께 찾는다(복원 자료 대비). 권한(canSeeInspection)은 이전과 같이 문서마다 확인한다.
// 결과 순서는 전체 읽기와 같게 문서 번호 순(Firestore 기본 정렬)으로 맞춘다.
const byDocId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export async function inspectionsOfSite(site) {
  const n = Number(site);
  return (await docs(INS, (c) => c.where('site', 'in', [n, String(n)]))).sort(byDocId);
}
// 값 목록(30개씩)으로 나눠 조회하고 합친다(중복 제거, 문서 번호 순)
async function docsIn(col, field, op, values) {
  const out = new Map(); const vals = [...new Set(values)];
  const parts = []; for (let i = 0; i < vals.length; i += 30) parts.push(vals.slice(i, i + 30));
  for (let i = 0; i < parts.length; i += 5) {
    const got = await Promise.all(parts.slice(i, i + 5).map((v) => docs(col, (c) => c.where(field, op, v))));
    for (const list of got) for (const d of list) out.set(d.id, d);
  }
  return [...out.values()].sort(byDocId);
}
export async function visibleInspections(u, { site } = {}) {
  return (site ? await inspectionsOfSite(site) : await docs(INS)).filter((x) => canSeeInspection(u, x) && (!site || Number(x.site) === Number(site)));
}
// goodOut(선택): 우선순위 '양호' 부위를 따로 모을 배열(성과분석의 양호사례 수)
export async function occurrences(u, { site, from, goodOut } = {}) {
  const allIns = site ? await inspectionsOfSite(site) : await docs(INS);
  const ins = allIns.filter((x) => canSeeInspection(u, x) && (!site || Number(x.site) === Number(site))).filter((x) => !from || (x.date || '') >= from);
  const insMap = new Map(ins.map((x) => [x.id, x]));
  // 사업장 하나: 그 점검에 연결된 설비·개선 문서만(전체 읽기와 같은 결과 — 연결 필드로 찾고 문서 번호 순)
  const eqs = site ? await docsIn(EQ, 'linkedIns', 'array-contains-any', ins.map((x) => x.id)) : await docs(EQ); const eqOfIns = new Map();
  for (const e of eqs) for (const id of e.linkedIns || []) if (!eqOfIns.has(id)) eqOfIns.set(id, e);
  const photos = [];
  // 8단계 6차: 볼 수 있는 점검이 전체의 절반 이상(본사·관리자)이면 사진 컬렉션을 한 번에 읽는다(읽는 문서 수는 비슷하고 왕복은 1회 —
  // 점검 2,000건이면 200회 왕복 → 1회). 그 밖(사업장 계정·사업장 하나)은 이전과 같이 점검별로 10개씩 동시에 읽는다. 볼 수 있는 점검의 사진만 남긴다(insMap).
  if (!site && ins.length >= 30 && ins.length * 2 >= allIns.length) {
    for (const p of (await PH().get()).docs) { const d = { id: p.id, ...p.data() }; if (!d.deletedAt && insMap.has(d.inspectionId)) photos.push(d); }
  } else {
    for (let i = 0; i < ins.length; i += 10) {
      const part = await Promise.all(ins.slice(i, i + 10).map((x) => PH().where('inspectionId', '==', x.id).get()));
      for (const q of part) for (const p of q.docs) { const d = { id: p.id, ...p.data() }; if (!d.deletedAt) photos.push(d); }
    }
  }
  { const ord = new Map(ins.map((x, i) => [x.id, i])); photos.sort((a, b) => ord.get(a.inspectionId) - ord.get(b.inspectionId)); } // 이전과 같은 순서(점검 순서, 점검 안에서는 문서 순서)
  const imps = new Map(); for (const d of (site ? await docsIn(IMP, 'insId', 'in', ins.map((x) => x.id)) : await docs(IMP))) imps.set(`${d.photoId}:${d.hid}`, d);
  const tasks = new Map(); for (const r of allRecords({ type: 'task' })) if (r.data.inspectHid) tasks.set(`${r.data.inspectPhoto}:${r.data.inspectHid}`, r);
  const out = [];
  for (const p of photos) {
    const x = insMap.get(p.inspectionId); if (!x) continue; const eq = eqOfIns.get(x.id);
    for (const h of p.hazards || []) {
      if (h.hid && h.priority === 'good' && goodOut) goodOut.push({ key: `${p.id}:${h.hid}`, photoId: p.id, insId: x.id, date: x.date || '', site: x.site || null, siteName: siteName(x.site), industry: x.industry || getRecord(x.site)?.data?.industry || '', process: x.process || '', type: x.type || '', equipId: eq?.id || null, equipName: eq?.name || '', equipment: x.equipment || '', category: h.category || '', name: h.name || '' });
      if (!h.hid || h.priority === 'good') continue;
      const key = `${p.id}:${h.hid}`; const imp = imps.get(key); const t = tasks.get(key);
      const doneAt = imp?.approval && !imp.revoked ? kd(imp.approval.at) : '';
      out.push({ key, photoId: p.id, hid: h.hid, insId: x.id, insTitle: x.title, date: x.date || '', site: x.site || null, siteName: siteName(x.site), area: x.area || '', equipment: x.equipment || '', process: x.process || '', industry: x.industry || getRecord(x.site)?.data?.industry || '', type: x.type || '',
        equipId: eq?.id || null, equipName: eq?.name || '', category: h.category || '', name: h.name || '', fact: h.fact || '', priority: h.priority || 'unknown',
        state: imp?.state || t?.data?.actionState || '', doneAt, improveId: imp?.id || null, actualWork: imp?.review?.actualWork || '', dueAt: imp?.dueAt || t?.data?.dueAt || '', assignee: imp?.assignee || t?.data?.assignee || null, taskId: t?.id || null });
    }
  }
  return out;
}
// 담당자가 연결한 반복 묶음의 분류(발견키 → 분류). 볼 수 있는 발견만으로 분류한다
export async function recurClassMap(u, occMap) {
  const out = new Map(); const groups = [];
  for (const g of await docs(RC)) {
    if (!canSeeSite(u, g.site)) continue; const vis = (g.members || []).map((k) => occMap.get(k)).filter(Boolean); if (!vis.length) continue;
    const c = classifyGroup(vis); for (const it of c.items) out.set(it.key, it.cls); groups.push({ id: g.id, title: g.title, site: g.site, siteName: siteName(g.site), count: c.count, repeat: c.repeat, recur: c.recur, lastAt: c.lastAt, items: c.items });
  }
  return { cls: out, groups };
}
export const occOut = (o) => ({ ...o, assigneeName: userName(o.assignee), thumb: `/api/inspect/photos/${o.photoId}/image?kind=thumb` });
const periodFrom = (q) => {
  if (ymd(q.from)) return ymd(q.from);
  const p = RECUR_PERIODS.find((x) => x.k === q.period); if (!p) return '';
  const d = new Date(`${kstToday()}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - p.months); return d.toISOString().slice(0, 10);
};

export function registerImprove3Routes(app, { wrap }) {
  const writer = (req, res, next) => (req.user?.role === 'viewer' ? res.status(403).json({ error: '조회 전용 사용자는 변경할 수 없습니다.' }) : next());
  const staff = (req, res, next) => (isStaff(req.user) ? next() : res.status(403).json({ error: '본사 담당자만 할 수 있습니다.' }));

  app.get('/api/ims/meta', wrap(async (req, res) => {
    res.json({ recurClasses: RECUR_CLASSES, periods: RECUR_PERIODS, taskKinds: RECUR_TASK_KINDS, reviewPoints: ROOT_REVIEW_POINTS, pinColors: PIN_COLORS, mapKinds: MAP_KINDS, equipExamples: EQUIP_EXAMPLES,
      clTypes: CL_TYPES, clResults: CL_RESULTS, basisKinds: BASIS_KINDS, scoreMethods: SCORE_METHODS, aiEnabled: !!inspectSettings().aiEnabled, staff: isStaff(req.user),
      sites: allRecords({ type: 'site' }).filter((r) => canSeeSite(req.user, r.id)).map((r) => ({ id: r.id, name: r.data.name, industry: r.data.industry || '' })) });
  }));

  // ═════════ 7.5-E 반복 위험요인 ═════════
  async function loadGroup(u, id) {
    const s = await RC().doc(String(id)).get(); const g = s.exists ? { id: s.id, ...s.data() } : null;
    if (!g || g.deletedAt || !canSeeSite(u, g.site)) throw err(404, '반복 위험요인 묶음을 찾을 수 없습니다.');
    return g;
  }
  const CAND_SHOW = 24;
  function groupOut(g, occMap) {
    const vis = (g.members || []).map((k) => occMap.get(k)).filter(Boolean);
    const c = classifyGroup(vis);
    return { id: g.id, title: g.title, site: g.site, siteName: siteName(g.site), members: c.items.map(occOut), hidden: (g.members || []).length - vis.length, count: c.count, repeat: c.repeat, recur: c.recur, firstAt: c.firstAt, lastAt: c.lastAt,
      rootCause: g.rootCause || '', direction: g.direction || '', points: g.points || [], tasks: (g.tasks || []).map((t) => ({ ...t, code: getRecord(t.id)?.code || '', status: getRecord(t.id)?.data?.status || '' })),
      createdBy: userName(g.createdBy), createdAt: g.createdAt, updatedAt: g.updatedAt, history: (g.history || []).slice(-20) };
  }
  app.get('/api/ims/recur', wrap(async (req, res) => {
    const from = periodFrom(req.query); const to = ymd(req.query.to) || '9999-12-31'; const site = req.query.site ? Number(req.query.site) : null;
    const all = await occurrences(req.user, { site });
    const occMap = new Map(all.map((o) => [o.key, o]));
    const inRange = (o) => (!from || o.date >= from) && o.date <= to;
    const groups = (await docs(RC)).filter((g) => canSeeSite(req.user, g.site) && (!site || Number(g.site) === site)).map((g) => groupOut(g, occMap))
      .filter((g) => g.members.some(inRange)).map((g) => ({ ...g, inPeriod: g.members.filter(inRange).length }));
    const confirmed = new Set(groups.flatMap((g) => g.members.map((m) => m.key)));
    // 9단계: 후보 하나가 수백 건을 묶으면 응답이 수 MB가 되고 화면이 사진을 한꺼번에 그리느라 멈춘다. 사진 목록은 앞 CAND_SHOW건만, 연결할 전체 번호(keys)와 건수(n)는 따로 보낸다.
    const cands = suggestGroups(all.filter(inRange), confirmed).map((c) => ({ ...c, siteName: siteName(c.site), n: c.items.length, keys: c.items.map((o) => o.key), items: c.items.slice(0, CAND_SHOW).map(occOut) }));
    res.json({ from, to: ymd(req.query.to) || '', groups, candidates: cands, totals: { groups: groups.length, recur: groups.reduce((n, g) => n + g.recur, 0), candidates: cands.length, occurrences: all.filter(inRange).length },
      note: '후보는 같은 사업장·위치·위험유형을 프로그램이 묶은 제안입니다. 같은 지적사항인지는 담당자가 확인한 뒤 연결하세요. 재발 수는 개선 확인(승인) 뒤 다시 발견된 건만 셉니다.' });
  }));
  app.post('/api/ims/recur', writer, wrap(async (req, res) => {
    const keys = [...new Set((Array.isArray(req.body?.members) ? req.body.members : []).map(String))].slice(0, 50);
    if (keys.length < 2) throw err(400, '연결할 발견 기록을 2건 이상 고르세요.');
    const all = await occurrences(req.user); const occMap = new Map(all.map((o) => [o.key, o]));
    const ms = keys.map((k) => occMap.get(k)); if (ms.some((m) => !m)) throw err(404, '볼 수 없거나 없는 발견 기록이 있습니다.');
    const sites = new Set(ms.map((m) => m.site || null)); if (sites.size !== 1 || !ms[0].site) throw err(400, '같은 사업장의 발견 기록만 한 묶음으로 연결합니다(다른 사업장은 유사사례로만 참고).');
    const used = (await docs(RC)).find((g) => (g.members || []).some((k) => keys.includes(k)));
    if (used) throw err(409, `이미 다른 묶음('${used.title}')에 연결된 발견 기록이 있습니다.`);
    const g = { title: str(req.body?.title, 120) || `${ms[0].name || ms[0].category}(${ms[0].equipName || ms[0].area || '위치 미기재'})`, site: ms[0].site, members: keys, rootCause: '', direction: '', points: [], tasks: [],
      createdBy: req.user.uid, createdAt: now(), updatedAt: now(), confirmedBy: req.user.uid, history: [{ at: now(), by: req.user.uid, act: `묶음 연결(${keys.length}건, 담당자 확인)` }] };
    const id = newId(); await RC().doc(id).set(g); res.json({ item: groupOut({ id, ...g }, occMap) });
  }));
  app.get('/api/ims/recur/:id', wrap(async (req, res) => {
    const g = await loadGroup(req.user, req.params.id);
    const all = await occurrences(req.user); const occMap = new Map(all.map((o) => [o.key, o]));
    const out = groupOut(g, occMap);
    res.json({ item: out, similar: similarCases(out.members, all).map(occOut), reviewPoints: ROOT_REVIEW_POINTS, taskKinds: RECUR_TASK_KINDS, canEdit: req.user.role !== 'viewer' && (isStaff(req.user) || g.createdBy === req.user.uid) });
  }));
  app.patch('/api/ims/recur/:id', writer, wrap(async (req, res) => {
    const g = await loadGroup(req.user, req.params.id); const b = req.body || {};
    if (!isStaff(req.user) && g.createdBy !== req.user.uid) throw err(403, '묶음을 만든 사람이나 본사 담당자만 고칠 수 있습니다.');
    const all = await occurrences(req.user); const occMap = new Map(all.map((o) => [o.key, o]));
    const patch = { updatedAt: now() };
    for (const k of ['title', 'rootCause', 'direction']) if (k in b) patch[k] = str(b[k], k === 'title' ? 120 : 2000);
    if (Array.isArray(b.points)) patch.points = b.points.filter((p) => ROOT_REVIEW_POINTS.includes(p));
    if (Array.isArray(b.add) || Array.isArray(b.remove)) {
      let m = [...(g.members || [])];
      for (const k of (b.add || []).map(String)) { const o = occMap.get(k); if (!o) throw err(404, '볼 수 없거나 없는 발견 기록입니다.'); if (Number(o.site) !== Number(g.site)) throw err(400, '같은 사업장의 발견 기록만 연결합니다.'); if (!m.includes(k)) m.push(k); }
      // 볼 수 없는 구성원은 빼지 못한다(다른 사람의 기록 보존)
      for (const k of (b.remove || []).map(String)) if (occMap.has(k)) m = m.filter((x) => x !== k);
      const others = (await docs(RC)).filter((x) => x.id !== g.id);
      if (others.some((x) => (x.members || []).some((k) => m.includes(k) && !(g.members || []).includes(k)))) throw err(409, '이미 다른 묶음에 연결된 발견 기록입니다.');
      patch.members = m;
    }
    patch.history = hist(g, req.user.uid, '묶음 수정');
    await RC().doc(g.id).set(patch, { merge: true }); res.json({ item: groupOut({ ...g, ...patch }, occMap) });
  }));
  app.delete('/api/ims/recur/:id', writer, wrap(async (req, res) => {
    const g = await loadGroup(req.user, req.params.id);
    if (!isStaff(req.user) && g.createdBy !== req.user.uid) throw err(403, '묶음을 만든 사람이나 본사 담당자만 연결을 풀 수 있습니다.');
    await RC().doc(g.id).set({ deletedAt: now(), deletedBy: req.user.uid, history: hist(g, req.user.uid, '묶음 연결 해제') }, { merge: true }); res.json({ ok: true });
  }));
  // 반복 위험요인 → 후속 업무(특별점검·위험성평가 재검토·작업절차·설비 개선·교육·경영진 보고)
  const KIND_TO_WORK = { '특별점검 추천': '특별 안전점검', '위험성평가 재검토': '수시위험성평가 검토', '작업절차 검토': '사내 규정 변경', '설비 개선 검토': '설비 개선', '안전보건교육 추천': '안전보건교육', '경영진 보고': '기타' };
  app.post('/api/ims/recur/:id/task', writer, wrap(async (req, res) => {
    const g = await loadGroup(req.user, req.params.id); const kind = String(req.body?.kind || '');
    if (!RECUR_TASK_KINDS.includes(kind)) throw err(400, '업무 종류가 올바르지 않습니다.');
    if ((g.tasks || []).some((t) => t.kind === kind && getRecord(t.id) && !getRecord(t.id).deletedAt && getRecord(t.id).data.status !== '완료')) throw err(409, `처리 중인 '${kind}' 업무가 이미 있습니다.`);
    const all = await occurrences(req.user); const out = groupOut(g, new Map(all.map((o) => [o.key, o])));
    const rec = await createRecord('task', {
      title: `[반복 위험] ${kind}: ${g.title}`.slice(0, 120), taskType: kind === '위험성평가 재검토' ? '위험성평가 반영' : kind === '안전보건교육 추천' ? '교육자료 제작' : '현장 적용 검토', workKind: KIND_TO_WORK[kind],
      priority: out.recur ? '높음' : '일반', site: g.site, dueAt: ymd(req.body?.dueAt), status: '미착수', assignee: req.body?.assignee && cachedUsers().some((x) => x.uid === req.body.assignee) ? String(req.body.assignee) : null,
      cause: `반복 위험요인 묶음 '${g.title}' — 발견 ${out.count}건(최초 ${out.firstAt || '-'}, 최근 ${out.lastAt || '-'}), 개선 확인 후 재발 의심 ${out.recur}건`,
      details: [`발견 기록(볼 수 있는 것): ${out.members.map((m) => `${m.date} ${m.name}[${m.cls}]`).join(' / ')}`, g.rootCause && `반복 원인 검토(담당자 입력): ${g.rootCause}`, g.direction && `개선 방향(담당자 입력): ${g.direction}`].filter(Boolean).join('\n'),
      memo: `/inspect/recur/${g.id}`,
    }, { userId: req.user.uid });
    addHistory(rec.id, req.user.uid, 'recur-task', [{ field: '_from', from: '', to: g.id }]); await commit();
    const tasks = [...(g.tasks || []), { id: rec.id, kind, at: now(), by: req.user.uid }];
    await RC().doc(g.id).set({ tasks, updatedAt: now(), history: hist(g, req.user.uid, `업무 등록: ${kind}`) }, { merge: true });
    res.json({ task: { id: rec.id, code: getRecord(rec.id)?.code || '' } });
  }));

  // ═════════ 7.5-G 설비 관리 ═════════
  async function loadEq(u, id) {
    const s = await EQ().doc(String(id)).get(); const e = s.exists ? { id: s.id, ...s.data() } : null;
    if (!e || e.deletedAt || !canSeeSite(u, e.site)) throw err(404, '설비를 찾을 수 없습니다.');
    return e;
  }
  const EQ_TEXT = { name: 120, process: 80, location: 120, kind: 60, dept: 60, works: 1000, hazards: 1000, laws: 1000, note: 1000 };
  function eqClean(b, e = {}) {
    const p = {};
    for (const [k, n] of Object.entries(EQ_TEXT)) if (k in b) p[k] = str(b[k], n);
    if ('no' in b) p.no = str(b.no, 40).replace(/[^\w가-힣\-./]/g, '');
    if ('site' in b) p.site = validSite(b.site);
    if ('manager' in b) p.manager = b.manager && cachedUsers().some((x) => x.uid === b.manager) ? String(b.manager) : null;
    if ('cycleDays' in b) { const n = Number(b.cycleDays); p.cycleDays = Number.isInteger(n) && n >= 1 && n <= 3650 ? n : null; }
    if ('custom' in b) p.custom = (Array.isArray(b.custom) ? b.custom : []).map((x) => ({ k: str(x?.k, 40), v: str(x?.v, 300) })).filter((x) => x.k).slice(0, 20);
    if ('repPhotoId' in b) p.repPhotoId = b.repPhotoId ? String(b.repPhotoId) : null;
    if ('name' in p && !p.name) throw err(400, '설비명을 입력하세요.');
    return { ...e, ...p, _patch: p };
  }
  const eqOut = (e, extra = {}) => ({ id: e.id, no: e.no, name: e.name, site: e.site, siteName: siteName(e.site), process: e.process || '', location: e.location || '', kind: e.kind || '', dept: e.dept || '', manager: e.manager || null, managerName: userName(e.manager),
    works: e.works || '', hazards: e.hazards || '', laws: e.laws || '', cycleDays: e.cycleDays || null, custom: e.custom || [], repPhotoId: e.repPhotoId || null, linkedCount: (e.linkedIns || []).length, note: e.note || '', createdAt: e.createdAt, updatedAt: e.updatedAt, ...extra });
  async function eqTimeline(u, e) {
    const linked = []; let hidden = 0;
    for (const id of e.linkedIns || []) { const s = await INS().doc(id).get(); const x = s.exists ? { id: s.id, ...s.data() } : null; if (x && canSeeInspection(u, x)) linked.push(x); else hidden++; }
    linked.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const occ = (await occurrences(u, { site: e.site })).filter((o) => o.equipId === e.id);
    const ev = [{ date: kd(e.createdAt), kind: '최초등록', text: `${e.no} ${e.name} 등록` }];
    for (const x of linked) ev.push({ date: x.date, kind: '점검', text: `${x.title}(사진 ${x.photoCount || 0}장)`, insId: x.id });
    const imps = new Map((await docs(IMP)).filter((d) => linked.some((x) => x.id === d.insId)).map((d) => [d.id, d]));
    for (const o of occ) {
      ev.push({ date: o.date, kind: '위험요인', text: `${o.name}${o.category ? `(${o.category})` : ''} — ${PRIORITY[o.priority]?.label || ''}`, photoId: o.photoId, improveId: o.improveId, state: o.state });
      const d = o.improveId && imps.get(o.improveId);
      if (d) {
        for (const a of (d.after || []).filter((a) => !a.deletedAt)) ev.push({ date: a.takenAt || kd(a.createdAt), kind: '개선 후 사진', text: `${o.name} — ${a.stage}`, improveId: d.id });
        if (d.review?.actualWork) ev.push({ date: kd(d.updatedAt), kind: '개선조치 내용', text: d.review.actualWork, improveId: d.id });
        for (const ap of d.approvals || []) ev.push({ date: kd(ap.at), kind: '확인 및 승인', text: `${ap.act}${ap.opinion ? ` — ${ap.opinion}` : ''}`, improveId: d.id });
        for (const r of d.recheck || []) ev.push({ date: r.date || kd(r.at), kind: '재점검', text: `${r.result} — ${r.note}`, improveId: d.id });
      }
    }
    const groups = (await docs(RC)).filter((g) => (g.members || []).some((k) => occ.some((o) => o.key === k)));
    const occMap = new Map((await occurrences(u, { site: e.site })).map((o) => [o.key, o]));
    for (const g of groups) { const c = classifyGroup((g.members || []).map((k) => occMap.get(k)).filter(Boolean)); ev.push({ date: c.lastAt, kind: '반복 발생이력', text: `${g.title} — 발견 ${c.count}건, 재발 의심 ${c.recur}건`, recurId: g.id }); }
    ev.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const open = occ.filter((o) => !o.doneAt && o.state !== '해당 없음');
    const last = linked.length ? linked[linked.length - 1].date : '';
    return { timeline: ev, hiddenInspections: hidden, inspections: linked.map((x) => ({ id: x.id, title: x.title, date: x.date })), open: open.map(occOut), hazards: occ.map(occOut), recurGroups: groups.map((g) => ({ id: g.id, title: g.title })),
      lastInspection: last, nextCheck: nextCheck(last, e.cycleDays), nextCheckNote: !last ? '연결된 점검 기록이 없어 다음 점검일을 계산하지 않았습니다.' : !e.cycleDays ? '점검주기가 없어 다음 점검일을 계산하지 않았습니다.' : '마지막 점검일 + 점검주기(프로그램 계산)',
      notLinked: '관련 위험성평가·교육자료는 아직 설비와 자동 연결하지 않습니다(설비 정보의 관련 작업·법령 메모로 관리).' };
  }
  app.get('/api/ims/equip', wrap(async (req, res) => {
    const site = req.query.site ? Number(req.query.site) : null;
    const list = (await docs(EQ)).filter((e) => canSeeSite(req.user, e.site) && (!site || Number(e.site) === site)).sort((a, b) => String(a.no).localeCompare(String(b.no)));
    const occ = await occurrences(req.user, { site });
    res.json({ items: list.map((e) => { const mine = occ.filter((o) => o.equipId === e.id); return eqOut(e, { hazardCount: mine.length, openCount: mine.filter((o) => !o.doneAt && o.state !== '해당 없음').length }); }), examples: EQUIP_EXAMPLES });
  }));
  app.post('/api/ims/equip', staff, wrap(async (req, res) => {
    const c = eqClean(req.body || {}); if (!c.name) throw err(400, '설비명을 입력하세요.');
    if (!c.site) throw err(400, '사업장을 고르세요.');
    const all = await docs(EQ);
    if (!c.no) { const y = kstToday().slice(0, 4); let n = all.filter((e) => String(e.no || '').startsWith(`EQ-${y}-`)).length + 1; while (all.some((e) => e.no === `EQ-${y}-${String(n).padStart(3, '0')}`)) n++; c.no = `EQ-${y}-${String(n).padStart(3, '0')}`; }
    if (all.some((e) => e.no === c.no)) throw err(409, `설비관리번호 ${c.no}가 이미 있습니다.`);
    const { _patch, ...data } = c; const id = newId();
    const e = { ...data, linkedIns: [], qrToken: crypto.randomBytes(16).toString('hex'), createdBy: req.user.uid, createdAt: now(), updatedAt: now(), history: [{ at: now(), by: req.user.uid, act: '설비 등록' }] };
    await EQ().doc(id).set(e); res.json({ item: eqOut({ id, ...e }) });
  }));
  app.get('/api/ims/equip/:id', wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id);
    res.json({ item: eqOut(e), ...(await eqTimeline(req.user, e)), canEdit: isStaff(req.user), history: (e.history || []).slice(-20) });
  }));
  app.patch('/api/ims/equip/:id', staff, wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const c = eqClean(req.body || {}, e);
    if (c._patch.no !== undefined) { if (!c._patch.no) throw err(400, '설비관리번호를 입력하세요.'); if ((await docs(EQ)).some((x) => x.id !== e.id && x.no === c._patch.no)) throw err(409, `설비관리번호 ${c._patch.no}가 이미 있습니다.`); }
    if ('site' in c._patch && !c._patch.site) throw err(400, '사업장을 고르세요.');
    const patch = { ...c._patch, updatedAt: now(), history: hist(e, req.user.uid, '설비 정보 수정', { fields: Object.keys(c._patch) }) };
    await EQ().doc(e.id).set(patch, { merge: true }); res.json({ item: eqOut({ ...e, ...patch }) });
  }));
  app.delete('/api/ims/equip/:id', staff, wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id);
    await EQ().doc(e.id).set({ deletedAt: now(), deletedBy: req.user.uid, history: hist(e, req.user.uid, '설비 삭제(보관)') }, { merge: true }); res.json({ ok: true });
  }));
  // 점검 연결 제안: 같은 사업장 점검 중 장소·설비 문구가 설비명·설치위치와 겹치는 것(제안만, 연결은 담당자가)
  app.get('/api/ims/equip/:id/suggest', staff, wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const words = [e.name, e.location, e.kind].map((w) => String(w || '').replace(/\s+/g, '')).filter((w) => w.length >= 2);
    const list = (await visibleInspections(req.user, { site: e.site })).filter((x) => !(e.linkedIns || []).includes(x.id)).map((x) => {
      const t = `${x.area || ''}${x.equipment || ''}${x.title || ''}`.replace(/\s+/g, ''); const hit = words.filter((w) => t.includes(w));
      return { id: x.id, title: x.title, date: x.date, area: x.area || '', equipment: x.equipment || '', match: hit };
    }).sort((a, b) => b.match.length - a.match.length || String(b.date).localeCompare(String(a.date))).slice(0, 40);
    res.json({ items: list, note: '문구가 겹치는 점검을 위에 보여 줍니다. 같은 설비인지는 담당자가 확인하고 연결하세요(사진이 비슷해도 자동 연결하지 않음).' });
  }));
  app.post('/api/ims/equip/:id/link', staff, wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const ids = (Array.isArray(req.body?.insIds) ? req.body.insIds : []).map(String).slice(0, 50);
    const add = [];
    for (const id of ids) { const s = await INS().doc(id).get(); const x = s.exists ? { id: s.id, ...s.data() } : null; if (!x || !canSeeInspection(req.user, x)) throw err(404, '볼 수 없거나 없는 점검입니다.'); if (Number(x.site) !== Number(e.site)) throw err(400, '같은 사업장의 점검만 연결합니다.'); add.push(id); }
    const others = (await docs(EQ)).filter((x) => x.id !== e.id && (x.linkedIns || []).some((i) => add.includes(i)));
    if (others.length && req.body?.allowMulti !== true) throw err(409, `이미 다른 설비(${others.map((x) => x.no).join(', ')})에 연결된 점검입니다. 한 점검에 여러 설비가 있으면 확인 후 다시 요청하세요.`);
    const linkedIns = [...new Set([...(e.linkedIns || []), ...add])];
    await EQ().doc(e.id).set({ linkedIns, updatedAt: now(), history: hist(e, req.user.uid, `점검 연결 ${add.length}건(담당자 확인)`) }, { merge: true });
    res.json({ item: eqOut({ ...e, linkedIns }) });
  }));
  app.delete('/api/ims/equip/:id/link/:insId', staff, wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const linkedIns = (e.linkedIns || []).filter((x) => x !== req.params.insId);
    await EQ().doc(e.id).set({ linkedIns, updatedAt: now(), history: hist(e, req.user.uid, '점검 연결 해제') }, { merge: true }); res.json({ item: eqOut({ ...e, linkedIns }) });
  }));
  // QR: 임의 토큰이 든 앱 주소만(개인정보·설비 정보·다운로드 주소 없음). 스캔 후 /q/:token 화면에서 로그인·권한을 다시 확인
  const origin = (req) => `${req.get('x-forwarded-proto') || req.protocol}://${req.get('x-forwarded-host') || req.get('host')}`;
  const qrSvg = (req, e) => libs_qr().toString(`${origin(req)}/q/${e.qrToken}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  let QR; const libs_qr = () => (QR ||= lazy('qrcode'));
  app.get('/api/ims/equip/:id/qr', wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); res.set({ 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'private, max-age=300' }); res.send(await qrSvg(req, e));
  }));
  app.post('/api/ims/equip/:id/qr-reset', staff, wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const qrToken = crypto.randomBytes(16).toString('hex');
    await EQ().doc(e.id).set({ qrToken, updatedAt: now(), history: hist(e, req.user.uid, 'QR 다시 발급(이전 QR 사용 중지)') }, { merge: true }); res.json({ ok: true });
  }));
  app.get('/api/ims/qr/:token', wrap(async (req, res) => {
    const t = String(req.params.token || ''); if (!/^[0-9a-f]{32}$/.test(t)) throw err(404, 'QR에 해당하는 설비가 없거나 볼 권한이 없습니다.');
    const e = (await docs(EQ, (c) => c.where('qrToken', '==', t)))[0];
    if (!e || !canSeeSite(req.user, e.site)) throw err(404, 'QR에 해당하는 설비가 없거나 볼 권한이 없습니다.');
    res.json({ id: e.id, no: e.no, name: e.name });
  }));
  // 설비별 관리카드(PDF, A4 세로): 기본정보·QR·점검·미완료·반복 요약
  async function cardPdf(req, e, tl) {
    const { PDFDocument, rgb } = libs().pdfLib; const pdf = await PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
    const [reg, bold] = await Promise.all(fontFiles().map((p) => pdf.embedFont(lazy('node:fs').readFileSync(p), PDF_FONT_OPTS)));
    const W = 595.28, H = 841.89, M = 36; const ink = rgb(0.1, 0.12, 0.2), sub = rgb(0.4, 0.42, 0.5);
    const page = pdf.addPage([W, H]);
    page.drawRectangle({ x: 0, y: H - 54, width: W, height: 54, color: rgb(0.06, 0.16, 0.36) });
    drawLine(page, `설비 관리카드 · ${e.no}`, M, H - 34, 16, bold, rgb(1, 1, 1));
    drawLine(page, `출력 ${kstToday()} · 내부 관리용`, W - M - 120, H - 32, 8, reg, rgb(0.96, 0.76, 0.42));
    const qr = renderPng(await qrSvg(req, e)); const qi = await pdf.embedPng(qr); page.drawImage(qi, { x: W - M - 110, y: H - 180, width: 110, height: 110 });
    drawLine(page, 'QR 스캔 후 로그인·권한 확인', W - M - 110, H - 192, 7, reg, sub);
    let y = H - 80;
    const rows = [['설비명', e.name], ['사업장', siteName(e.site)], ['공정', e.process], ['설치위치', e.location], ['설비종류', e.kind], ['관리부서', e.dept], ['관리담당자', userName(e.manager)], ['점검주기', e.cycleDays ? `${e.cycleDays}일` : '미정'],
      ['마지막 점검', tl.lastInspection || '연결된 점검 없음'], ['다음 점검', tl.nextCheck || tl.nextCheckNote], ...(e.custom || []).map((c) => [c.k, c.v])];
    for (const [k, v] of rows) { drawLine(page, k, M, y, 9, bold, ink); for (const l of wrapText(reg, String(v || '-'), 9, W - 2 * M - 200).slice(0, 2)) { drawLine(page, l, M + 80, y, 9, reg, ink); y -= 13; } y -= 2; }
    y -= 6;
    const sec = (title, lines) => { drawLine(page, title, M, y, 11, bold, ink); y -= 15; for (const t of lines.length ? lines : ['없음']) for (const l of wrapText(reg, t, 8.5, W - 2 * M).slice(0, 3)) { if (y < 50) return; drawLine(page, l, M + 6, y, 8.5, reg, ink); y -= 11.5; } y -= 6; };
    sec('주요 위험요인(입력)', String(e.hazards || '').split('\n').filter(Boolean));
    sec('관련 작업·법령(담당자 입력 — 확인한 내용만)', [e.works, e.laws].filter(Boolean));
    sec(`미완료 개선사항 ${tl.open.length}건`, tl.open.slice(0, 8).map((o) => `${o.date} ${o.name} — ${o.state || '개선 검토 전'}${o.dueAt ? ` · 기한 ${o.dueAt}` : ''}`));
    sec(`반복 발생이력 ${tl.recurGroups.length}건`, tl.recurGroups.map((g) => g.title));
    sec('최근 이력', tl.timeline.slice(-10).reverse().map((t) => `${t.date} [${t.kind}] ${t.text}`));
    if (tl.hiddenInspections) sec('참고', [`볼 수 없는 연결 점검 ${tl.hiddenInspections}건은 카드에 넣지 않았습니다.`]);
    drawLine(page, 'AI 분석 결과는 초안이며, 처리상태·승인은 담당자 확인 기준입니다.', M, 28, 7.5, reg, sub);
    return Buffer.from(await pdf.save());
  }
  app.get('/api/ims/equip/:id/card', wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const tl = await eqTimeline(req.user, e);
    attach(res, 'application/pdf', `설비관리카드_${e.no}.pdf`); res.send(await cardPdf(req, e, tl));
  }));
  // 관련자료 일괄 다운로드(ZIP): 관리카드 PDF + 이력 Excel + 볼 수 있는 점검사진 원본(작업본, 최대 30장)
  app.get('/api/ims/equip/:id/bundle', wrap(async (req, res) => {
    const e = await loadEq(req.user, req.params.id); const tl = await eqTimeline(req.user, e);
    const ExcelJS = lazy('exceljs'); const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('설비 이력');
    ws.addRow([`${e.no} ${e.name} 설비 이력`]); ws.addRow(['일자', '구분', '내용']).font = { bold: true }; for (const t of tl.timeline) ws.addRow([t.date, t.kind, t.text]);
    ws.columns = [{ width: 12 }, { width: 14 }, { width: 80 }];
    const files = { [`${e.no}_관리카드.pdf`]: new Uint8Array(await cardPdf(req, e, tl)), [`${e.no}_이력.xlsx`]: new Uint8Array(await wb.xlsx.writeBuffer()) };
    let n = 0;
    for (const o of tl.hazards) {
      if (n >= 30 || files[`사진/${o.date}_${o.photoId}.jpg`]) continue;
      const s = await PH().doc(o.photoId).get(); const p = s.exists ? s.data() : null; if (!p?.workPath) continue;
      try { const [buf] = await fbucket().file(p.workPath).download(); files[`사진/${o.date}_${o.photoId}.jpg`] = new Uint8Array(buf); n++; } catch { /* 없는 파일은 건너뜀 */ }
    }
    const { zipSync } = lazy('fflate');
    attach(res, 'application/zip', `설비자료_${e.no}.zip`); res.send(Buffer.from(zipSync(files, { level: 0 })));
  }));

  // ═════════ 7.5-F 위험지도 ═════════
  async function loadMap(u, id) {
    const s = await MP().doc(String(id)).get(); const m = s.exists ? { id: s.id, ...s.data() } : null;
    if (!m || !canSeeShared(u, m)) throw err(404, '위험지도를 찾을 수 없습니다.');
    return m;
  }
  const canEditMap = (u, m) => u.role !== 'viewer' && (m.owner === u.uid || (m.scope !== 'private' && isStaff(u)));
  const n1000 = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(1000, n)) : null; };
  const cleanZones = (zs) => (Array.isArray(zs) ? zs : []).slice(0, 60).map((z) => ({ id: /^[\w]{4,24}$/.test(z?.id || '') ? z.id : newId().slice(-10), name: str(z?.name, 40) || '구역', x: n1000(z?.x) ?? 0, y: n1000(z?.y) ?? 0, w: Math.max(20, n1000(z?.w) ?? 200), h: Math.max(20, n1000(z?.h) ?? 200), equipId: z?.equipId ? String(z.equipId) : null }));
  const zoneAt = (zones, x, y) => zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)?.id || null;
  async function mapOut(u, m) {
    const occ = await occurrences(u, { site: m.site }); const occMap = new Map(occ.map((o) => [o.key, o]));
    const groups = await docs(RC); const recurOf = (k) => groups.filter((g) => (g.members || []).includes(k)).map((g) => ({ id: g.id, title: g.title, count: (g.members || []).length }));
    const imps = new Map((await docs(IMP)).map((d) => [d.id, d]));
    const pins = (m.pins || []).map((p) => {
      const o = p.photoId && p.hid ? occMap.get(`${p.photoId}:${p.hid}`) : null; const imp = p.improveId ? imps.get(p.improveId) : null;
      const linked = !!(p.photoId || p.improveId); const visible = !p.photoId || !!o;
      const status = !visible ? 'none' : pinStatus({ priority: o?.priority, state: o?.state || imp?.state, approved: !!(imp?.approval && !imp.revoked) || !!o?.doneAt });
      return { ...p, status, statusLabel: PIN_COLORS[status].label, linked, visible, info: o ? occOut(o) : null, recur: o ? recurOf(o.key) : [], firstAt: o ? (recurOf(o.key).length ? occ.filter((x) => recurOf(x.key).some((g) => recurOf(o.key).some((h) => h.id === g.id))).map((x) => x.date).sort()[0] : o.date) : '', hiddenNote: visible ? '' : '연결된 점검을 볼 권한이 없습니다.' };
    });
    const zones = (m.zones || []).map((z) => ({ ...z, equipName: '', ...zoneSummary(z, pins) }));
    return { id: m.id, name: m.name, floor: m.floor || '', kind: m.kind, site: m.site, siteName: siteName(m.site), scope: m.scope, hasImage: !!m.imagePath, imgW: m.imgW || 0, imgH: m.imgH || 0, zones, pins,
      owner: userName(m.owner), mine: m.owner === u.uid, canEdit: canEditMap(u, m), legend: PIN_COLORS, updatedAt: m.updatedAt,
      history: (m.history || []).slice(-20).reverse().map((h) => ({ at: h.at, by: userName(h.by), act: h.act })),
      notice: '위험밀집 표시는 실제 등록된 점검 자료로만 계산합니다. 점검 자료가 없는 구역은 안전한 구역이 아니라 미점검(정보 부족)입니다. 도면은 외부 지도 서비스나 AI로 보내지 않습니다.' };
  }
  app.get('/api/ims/maps', wrap(async (req, res) => {
    const list = (await docs(MP)).filter((m) => canSeeShared(req.user, m) && (!req.query.site || Number(m.site) === Number(req.query.site)));
    res.json({ items: list.map((m) => ({ id: m.id, name: m.name, floor: m.floor || '', kind: m.kind, site: m.site, siteName: siteName(m.site), scope: m.scope, hasImage: !!m.imagePath, pins: (m.pins || []).length, zones: (m.zones || []).length, mine: m.owner === req.user.uid, updatedAt: m.updatedAt })),
      empty: list.length ? '' : '등록된 위험지도가 없습니다. 도면 없이 구역만 등록해도 사용할 수 있습니다.' });
  }));
  app.post('/api/ims/maps', writer, wrap(async (req, res) => {
    const b = req.body || {}; const site = validSite(b.site);
    if (!site) throw err(400, '사업장을 고르세요.');
    if (isSiteUser(req.user) && !scopeOf(req.user).has(site)) throw err(403, '내 사업장의 지도만 만들 수 있습니다.');
    const m = { name: str(b.name, 80) || '위험지도', floor: str(b.floor, 40), kind: MAP_KINDS.includes(b.kind) ? b.kind : MAP_KINDS[MAP_KINDS.length - 1], site, scope: SCOPES.includes(b.scope) ? b.scope : 'private',
      zones: cleanZones(b.zones), pins: [], owner: req.user.uid, createdAt: now(), updatedAt: now(), history: [{ at: now(), by: req.user.uid, act: '지도 등록' }] };
    const id = newId(); await MP().doc(id).set(m); res.json({ item: await mapOut(req.user, { id, ...m }) });
  }));
  app.get('/api/ims/maps/:id', wrap(async (req, res) => { const m = await loadMap(req.user, req.params.id); res.json({ item: await mapOut(req.user, m) }); }));
  app.patch('/api/ims/maps/:id', writer, wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (!canEditMap(req.user, m)) throw err(403, '이 지도를 고칠 권한이 없습니다.');
    const b = req.body || {}; const patch = { updatedAt: now() };
    if ('name' in b) patch.name = str(b.name, 80) || m.name; if ('floor' in b) patch.floor = str(b.floor, 40); if ('kind' in b && MAP_KINDS.includes(b.kind)) patch.kind = b.kind;
    if ('scope' in b) { if (m.owner !== req.user.uid) throw err(403, '공유 범위는 작성자만 바꿉니다.'); if (!SCOPES.includes(b.scope)) throw err(400, '공유 범위가 올바르지 않습니다.'); patch.scope = b.scope; }
    const out = await changePins(m, (cur) => {
      const p2 = { ...patch };
      if ('zones' in b) { p2.zones = cleanZones(b.zones); p2.pins = (cur.pins || []).map((p) => ({ ...p, zoneId: zoneAt(p2.zones, p.x, p.y) })); }
      p2.history = hist(cur, req.user.uid, str(b.act, 20) && ['구역 옮김', '구역 크기 변경', '구역 이름 변경', '구역 추가', '구역 삭제', '되돌리기'].includes(b.act) ? b.act : '지도 수정');
      return { patch: p2 };
    });
    res.json({ item: await mapOut(req.user, out) });
  }));
  app.delete('/api/ims/maps/:id', writer, wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (m.owner !== req.user.uid) throw err(403, '작성자만 삭제할 수 있습니다.');
    await MP().doc(m.id).set({ deletedAt: now(), deletedBy: req.user.uid }, { merge: true }); res.json({ ok: true });
  }));
  // 도면 이미지: 브라우저에서 JPEG로 바꿔 올린다(PDF는 화면에서 이미지로 바꾼 뒤 등록). 위치 정보(EXIF) 제거
  app.post('/api/ims/maps/:id/image', writer, upload.single('file'), wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (!canEditMap(req.user, m)) throw err(403, '이 지도를 고칠 권한이 없습니다.');
    if (!isJpeg(req.file?.buffer)) throw err(415, 'JPEG 이미지만 올릴 수 있습니다(화면에서 자동 변환, PDF는 이미지로 바꿔 등록).');
    const buf = stripJpegMeta(req.file.buffer); const sz = imageSize(buf) || {};
    const path = `maps/${m.id}/plan.jpg`; await fbucket().file(path).save(buf, { contentType: 'image/jpeg', resumable: false });
    const patch = { imagePath: path, imgW: sz.width || sz.w || 0, imgH: sz.height || sz.h || 0, updatedAt: now(), history: hist(m, req.user.uid, '도면 등록') };
    await MP().doc(m.id).set(patch, { merge: true }); res.json({ item: await mapOut(req.user, { ...m, ...patch }) });
  }));
  app.get('/api/ims/maps/:id/image', wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (!m.imagePath) throw err(404, '도면이 없습니다.');
    const [buf] = await fbucket().file(m.imagePath).download(); res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' }); res.send(buf);
  }));
  async function pinLink(u, b, site) {
    const p = {};
    if (b.photoId || b.hid) {
      const s = await PH().doc(String(b.photoId || '')).get(); const ph = s.exists ? { id: s.id, ...s.data() } : null;
      const is = ph ? await INS().doc(ph.inspectionId).get() : null; const ins = is?.exists ? { id: is.id, ...is.data() } : null;
      if (!ph || !ins || !canSeeInspection(u, ins)) throw err(404, '볼 수 없거나 없는 점검 사진입니다.');
      if (Number(ins.site) !== Number(site)) throw err(400, '같은 사업장의 점검만 연결합니다.');
      if (!(ph.hazards || []).some((h) => h.hid === String(b.hid))) throw err(404, '위험부위를 찾을 수 없습니다.');
      p.photoId = ph.id; p.hid = String(b.hid);
      const imp = (await docs(IMP, (c) => c.where('photoId', '==', ph.id))).find((d) => d.hid === p.hid); p.improveId = imp?.id || null;
    }
    return p;
  }
  // 10단계: 핀 변경은 지도 문서를 트랜잭션으로 다시 읽어 고친다(동시 등록·옮김에서 다른 사람 변경을 덮어쓰지 않음)
  async function changePins(m, fn) {
    const ref = MP().doc(m.id); let out = null;
    await fdb().runTransaction(async (tx) => {
      const s = await tx.get(ref); const cur = { id: m.id, ...s.data() }; if (!s.exists || cur.deletedAt) throw err(404, '위험지도를 찾을 수 없습니다.');
      const r = fn(cur); tx.set(ref, r.patch, { merge: true }); out = { ...cur, ...r.patch };
    });
    return out;
  }
  app.post('/api/ims/maps/:id/pins', writer, wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (!canEditMap(req.user, m)) throw err(403, '이 지도를 고칠 권한이 없습니다.');
    const b = req.body || {}; const x = n1000(b.x), y = n1000(b.y); if (x == null || y == null) throw err(400, '위치를 지정하세요.');
    if ((m.pins || []).length >= 300) throw err(409, '핀은 300개까지 등록합니다.');
    const link = await pinLink(req.user, b, m.site);
    const out = await changePins(m, (cur) => {
      if ((cur.pins || []).length >= 300) throw err(409, '핀은 300개까지 등록합니다.');
      const pin = { id: newId().slice(-10), x, y, zoneId: zoneAt(cur.zones || [], x, y), note: str(b.note, 300), by: req.user.uid, at: now(), ...link };
      if (pin.photoId && (cur.pins || []).some((p) => p.photoId === pin.photoId && p.hid === pin.hid)) throw err(409, '같은 위험요인의 핀이 이미 있습니다.');
      return { patch: { pins: [...(cur.pins || []), pin], updatedAt: now(), history: hist(cur, req.user.uid, '핀 등록') } };
    });
    res.json({ item: await mapOut(req.user, out) });
  }));
  app.patch('/api/ims/maps/:id/pins/:pid', writer, wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (!canEditMap(req.user, m)) throw err(403, '이 지도를 고칠 권한이 없습니다.');
    const b = req.body || {}; const link = 'photoId' in b ? { photoId: null, hid: null, improveId: null, ...(await pinLink(req.user, b, m.site)) } : null;
    const out = await changePins(m, (cur) => {
      const acts = []; let found = false;
      const pins = (cur.pins || []).map((p) => {
        if (p.id !== req.params.pid) return p; found = true; const q = { ...p };
        if ('x' in b || 'y' in b) { q.x = n1000(b.x) ?? p.x; q.y = n1000(b.y) ?? p.y; q.zoneId = zoneAt(cur.zones || [], q.x, q.y); if (q.x !== p.x || q.y !== p.y) acts.push('핀 옮김'); }
        if ('note' in b) { q.note = str(b.note, 300); if (q.note !== (p.note || '')) acts.push('핀 메모 수정'); }
        if (link) { Object.assign(q, link); acts.push('핀 연결 변경'); }
        return q;
      });
      if (!found) throw err(404, '핀을 찾을 수 없습니다.');
      return { patch: { pins, updatedAt: now(), ...(acts.length ? { history: hist(cur, req.user.uid, acts.join('·'), { pin: req.params.pid }) } : {}) } };
    });
    res.json({ item: await mapOut(req.user, out) });
  }));
  app.delete('/api/ims/maps/:id/pins/:pid', writer, wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); if (!canEditMap(req.user, m)) throw err(403, '이 지도를 고칠 권한이 없습니다.');
    const out = await changePins(m, (cur) => ({ patch: { pins: (cur.pins || []).filter((p) => p.id !== req.params.pid), updatedAt: now(), history: hist(cur, req.user.uid, '핀 삭제') } }));
    res.json({ item: await mapOut(req.user, out) });
  }));
  // 핀으로 연결할 위험요인 후보(같은 사업장, 볼 수 있는 점검)
  app.get('/api/ims/maps/:id/hazards', wrap(async (req, res) => {
    const m = await loadMap(req.user, req.params.id); const used = new Set((m.pins || []).map((p) => `${p.photoId}:${p.hid}`));
    res.json({ items: (await occurrences(req.user, { site: m.site })).filter((o) => !used.has(o.key)).map(occOut).slice(0, 200) });
  }));

  // ═════════ 7.5-H·I 맞춤 점검표·모바일 점검 ═════════
  async function loadCl(u, id) {
    const s = await CL().doc(String(id)).get(); const c = s.exists ? { id: s.id, ...s.data() } : null;
    if (!c || !canSeeShared(u, c)) throw err(404, '점검표를 찾을 수 없습니다.');
    return c;
  }
  // 템플릿: 작성자·본사 담당자(공유된 것) / 점검 실행본: 볼 수 있으면(조회 전용 제외) 입력 가능 — 단 제출 후 잠금
  const canEditCl = (u, c) => u.role !== 'viewer' && c.status !== '제출' && (c.owner === u.uid || (c.scope !== 'private' && (c.kind === 'run' || isStaff(u))));
  const clOut = (u, c) => ({ id: c.id, kind: c.kind, title: c.title, ctype: c.ctype, site: c.site, siteName: siteName(c.site), industry: c.industry || '', process: c.process || '', equipId: c.equipId || null, work: c.work || '', season: c.season || '',
    scope: c.scope, status: c.status, version: c.version, rev: c.rev || 1, revisions: (c.revisions || []).map((r) => ({ rev: r.rev, at: r.at, by: userName(r.by), note: r.note, count: (r.items || []).length })),
    scoring: c.scoring || { method: 'none' }, items: c.items || [], photos: c.photos || {}, voices: clVoices(c), score: clScore(c.items || [], c.scoring?.method || 'none'), sources: c.sources || [], fromId: c.fromId || null, fromRev: c.fromRev || null,
    tasks: (c.tasks || []).map((t) => ({ ...t, code: getRecord(t.id)?.code || '' })), submittedAt: c.submittedAt || '', submittedBy: userName(c.submittedBy), owner: userName(c.owner), mine: c.owner === u.uid, canEdit: canEditCl(u, c),
    updatedAt: c.updatedAt, updatedBy: userName(c.updatedBy), history: (c.history || []).slice(-30), basisKinds: BASIS_KINDS });
  // 11단계 2차: 항목 음성 메모 — 항목 번호별 목록(경로·해시는 내보내지 않음, 지운 것 제외)
  const clVoices = (c) => Object.fromEntries(Object.entries(c.voices || {}).map(([k, arr]) => [k, (arr || []).filter((v) => !v.deletedAt).map((v) => ({ id: v.id, type: v.type, bytes: v.bytes, sec: v.sec ?? null, at: v.at, by: userName(v.by) }))]).filter(([, a]) => a.length));
  const newItemId = () => crypto.randomBytes(5).toString('hex');
  function cleanItems(arr, prev = [], { run = false } = {}) {
    if (!Array.isArray(arr)) throw err(400, '점검 항목 형식이 올바르지 않습니다.');
    if (arr.length > 200) throw err(400, '점검 항목은 200개까지입니다.');
    const old = new Map(prev.map((it) => [it.id, it]));
    return arr.map((x) => {
      const it = { id: /^[0-9a-f]{10}$/.test(x?.id || '') ? x.id : newItemId() };
      for (const k of CL_ITEM_KEYS) it[k] = str(x?.[k], k === 'content' ? 500 : 300);
      if (!it.content) throw err(400, '점검내용이 비어 있는 항목이 있습니다.');
      const bk = Object.keys(BASIS_KINDS).includes(x?.basis?.kind) ? x.basis.kind : 'self'; const bt = str(x?.basis?.text, 300);
      if (bk === 'law' && !bt) throw err(400, `'${it.content.slice(0, 20)}' 항목: 법령 근거로 표시하려면 근거(법령명·조문 등 확인한 내용)를 입력하세요.`);
      // AI 추천 항목은 담당자가 근거를 입력해 '법령'으로 바꾸기 전까지 AI 추천으로 남긴다
      it.basis = { kind: old.get(it.id)?.basis?.kind === 'ai' && bk === 'self' ? 'ai' : bk, text: bt };
      const sc = x?.score === '' || x?.score == null ? null : Number(x.score); it.score = sc == null ? null : Number.isFinite(sc) && sc >= 0 && sc <= 100 ? sc : (() => { throw err(400, '배점은 0~100 사이 숫자입니다.'); })();
      it.result = CL_RESULTS.includes(x?.result) ? x.result : '미점검';
      if (!run && it.result !== '미점검') it.result = '미점검';
      it.photoReq = !!x?.photoReq; it.requestImprove = !!x?.requestImprove && CL_BAD.includes(it.result);
      it.assignee = x?.assignee && cachedUsers().some((u) => u.uid === x.assignee) ? String(x.assignee) : null; it.dueAt = ymd(x?.dueAt);
      it.source = str(old.get(it.id)?.source || x?.source, 80);
      return it;
    });
  }
  app.get('/api/ims/cl', wrap(async (req, res) => {
    const list = (await docs(CL)).filter((c) => canSeeShared(req.user, c) && (!req.query.kind || c.kind === req.query.kind)).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    res.json({ items: list.map((c) => { const p = c.items || []; return { id: c.id, kind: c.kind, title: c.title, ctype: c.ctype, siteName: siteName(c.site), status: c.status, rev: c.rev || 1, count: p.length, done: p.filter((x) => x.result !== '미점검').length, bad: p.filter((x) => CL_BAD.includes(x.result)).length, mine: c.owner === req.user.uid, updatedAt: c.updatedAt }; }) });
  }));
  // 생성: 사용자가 고른 조건으로 기존 자료(업종 점검 템플릿·과거 지적사항·반복 위험요인·사용자 입력)를 모은다(프로그램 생성, AI 아님)
  app.post('/api/ims/cl/generate', writer, wrap(async (req, res) => {
    const b = req.body || {}; const ctype = CL_TYPES.includes(b.ctype) ? b.ctype : ''; if (!ctype) throw err(400, '점검표 유형을 고르세요.');
    const site = b.site ? validSite(b.site) : null; if (b.site && !site) throw err(400, '사업장이 올바르지 않습니다.');
    if (isSiteUser(req.user) && (!site || !scopeOf(req.user).has(site))) throw err(403, '내 사업장을 고르세요.');
    const industry = str(b.industry, 20) || getRecord(site)?.data?.industry || '';
    const eq = b.equipId ? await loadEq(req.user, b.equipId).catch(() => null) : null;
    const src = { templates: b.sources?.templates !== false, past: b.sources?.past !== false, recur: b.sources?.recur !== false };
    const items = []; const seen = new Set(); const sources = [];
    const push = (content, extra) => { const k = content.replace(/\s+/g, ''); if (!k || seen.has(k)) return; seen.add(k); items.push({ id: newItemId(), field: '', process: str(b.process, 80), target: eq?.name || '', content: content.slice(0, 500), method: '', criterion: '', basis: { kind: 'self', text: '' }, score: null, result: '미점검', photoReq: false, requestImprove: false, assignee: null, dueAt: '', finding: '', measure: '', note: '', ...extra }); };
    if (src.templates) { const t = DEFAULT_TEMPLATES[industry]; if (t) { for (const c of t.photo || []) push(c, { field: '외관 확인', method: '눈으로 확인·사진', source: `업종 점검 템플릿(${industry}) — 기본 제공 예시` }); for (const c of t.field || []) push(c, { field: '현장 확인', method: '현장 확인·기록 확인', source: `업종 점검 템플릿(${industry}) — 기본 제공 예시` }); sources.push(`업종 점검 템플릿(${industry})`); } }
    if (site && (src.past || src.recur)) {
      const from = new Date(`${kstToday()}T00:00:00Z`); from.setUTCFullYear(from.getUTCFullYear() - 1);
      const occ = (await occurrences(req.user, { site, from: from.toISOString().slice(0, 10) })).filter((o) => !eq || o.equipId === eq.id);
      if (src.recur) { const gs = (await docs(RC)).filter((g) => Number(g.site) === site); for (const g of gs) { const ms = occ.filter((o) => (g.members || []).includes(o.key)); if (ms.length) push(`${ms[0].name} 재발 여부 확인`, { field: '반복 위험요인', target: ms[0].equipName || ms[0].area || '', method: '현장 확인·이전 개선 사진과 비교', source: `반복 위험요인 묶음 '${g.title}'(${ms.length}건)` }); } if (gs.length) sources.push('반복 위험요인'); }
      if (src.past) { for (const o of occ.filter((x) => ['urgent', 'high', 'check'].includes(x.priority)).slice(0, 40)) push(`${o.name}${o.fact ? ` — ${o.fact}` : ''} 개선 상태 확인`.slice(0, 300), { field: o.category || '과거 지적사항', target: o.equipName || [o.area, o.equipment].filter(Boolean).join(' / '), method: '현장 확인·사진', source: `과거 지적사항(${o.date} ${o.insTitle})` }); if (occ.length) sources.push('과거 지적사항(최근 1년)'); }
    }
    for (const t of (Array.isArray(b.userItems) ? b.userItems : []).map((x) => str(x, 300)).filter(Boolean).slice(0, 50)) push(t, { field: '사용자 입력', source: '사용자 직접 입력' });
    if (b.userItems?.length) sources.push('사용자 직접 입력');
    const scope = SCOPES.includes(b.scope) ? b.scope : site ? 'site' : 'staff';
    const c = { kind: 'template', title: str(b.title, 120) || `${ctype}${siteName(site) ? ` — ${siteName(site)}` : ''}`, ctype, site, industry, process: str(b.process, 80), equipId: eq?.id || null, work: str(b.work, 300), season: str(b.season, 20),
      scope, status: '작성 중', version: 1, rev: 1, revisions: [], scoring: { method: 'none' }, items, photos: {}, sources, owner: req.user.uid, createdAt: now(), updatedAt: now(), updatedBy: req.user.uid,
      history: [{ at: now(), by: req.user.uid, act: `점검표 생성(${items.length}개 항목, 프로그램 생성)` }],
      notIncluded: '최근 사고사례·법령 개정사항·기존 위험성평가는 아직 자동으로 넣지 않습니다(필요하면 직접 추가).' };
    const id = newId(); await CL().doc(id).set(c);
    res.json({ item: clOut(req.user, { id, ...c }), notIncluded: c.notIncluded, empty: items.length ? '' : '조건에 맞는 기존 자료가 없습니다. 항목을 직접 추가하세요(회사 자료가 없어도 정상입니다).' });
  }));
  app.get('/api/ims/cl/:id', wrap(async (req, res) => { const c = await loadCl(req.user, req.params.id); res.json({ item: clOut(req.user, c) }); }));
  // 저장: version이 다르면 409(다른 기기·사람이 먼저 저장) — 현재 서버 내용을 돌려주고 덮어쓰지 않는다
  app.put('/api/ims/cl/:id', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); const b = req.body || {};
    if (c.status === '제출') throw err(409, '제출된 점검표는 고칠 수 없습니다(복사해서 새로 작성).');
    if (!canEditCl(req.user, c)) throw err(403, '이 점검표를 고칠 권한이 없습니다.');
    if (Number(b.version) !== Number(c.version)) return res.status(409).json({ error: '다른 기기나 사용자가 먼저 저장했습니다. 내용을 비교한 뒤 다시 저장하세요.', conflict: true, current: clOut(req.user, c) });
    const patch = { version: (c.version || 1) + 1, updatedAt: now(), updatedBy: req.user.uid };
    if ('title' in b) patch.title = str(b.title, 120) || c.title;
    if ('ctype' in b && CL_TYPES.includes(b.ctype)) patch.ctype = b.ctype;
    if ('scoring' in b) { const m = Object.keys(SCORE_METHODS).includes(b.scoring?.method) ? b.scoring.method : 'none'; if (c.kind === 'run' && m !== (c.scoring?.method || 'none')) throw err(409, '점검 중에는 평가 방법을 바꾸지 않습니다(템플릿에서 변경).'); patch.scoring = { method: m }; }
    if ('items' in b) {
      const items = cleanItems(b.items, c.items || [], { run: c.kind === 'run' });
      if (c.kind === 'run') { const before = new Map((c.items || []).map((x) => [x.id, x])); for (const it of items) { const o = before.get(it.id); if (!o) throw err(409, '점검 중에는 항목을 추가·삭제하지 않습니다(템플릿에서 개정).'); it.content = o.content; it.basis = o.basis; it.score = o.score; } if (items.length !== (c.items || []).length) throw err(409, '점검 중에는 항목을 추가·삭제하지 않습니다(템플릿에서 개정).'); }
      if (c.kind === 'template' && (c.scoring?.method || patch.scoring?.method) === 'points') { /* 배점은 담당자 입력값만 사용 */ }
      patch.items = items;
    }
    if (c.kind === 'run' && c.status === '작성 중') patch.status = '점검 중';
    patch.history = hist(c, req.user.uid, c.kind === 'run' ? '점검 결과 저장' : '점검표 저장');
    await CL().doc(c.id).set(patch, { merge: true }); res.json({ item: clOut(req.user, { ...c, ...patch }) });
  }));
  // 개정: 현재 항목을 개정판으로 남긴다(이전 판 보존)
  app.post('/api/ims/cl/:id/revise', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); if (c.kind !== 'template') throw err(400, '템플릿만 개정합니다.'); if (!canEditCl(req.user, c)) throw err(403, '이 점검표를 고칠 권한이 없습니다.');
    const note = str(req.body?.note, 300); if (!note) throw err(400, '개정 사유를 입력하세요.');
    const revisions = [...(c.revisions || []), { rev: c.rev || 1, at: now(), by: req.user.uid, note, items: c.items || [], scoring: c.scoring || { method: 'none' } }].slice(-30);
    const patch = { rev: (c.rev || 1) + 1, revisions, status: '사용 중', version: (c.version || 1) + 1, updatedAt: now(), updatedBy: req.user.uid, history: hist(c, req.user.uid, `개정 ${c.rev || 1}판 확정 → ${(c.rev || 1) + 1}판 작성`, { note }) };
    await CL().doc(c.id).set(patch, { merge: true }); res.json({ item: clOut(req.user, { ...c, ...patch }) });
  }));
  // 복사: 템플릿 → 새 템플릿 / 점검 실행본(결과·사진은 비움). 실행본은 사업장 공유가 기본
  app.post('/api/ims/cl/:id/copy', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); const kind = req.body?.kind === 'run' ? 'run' : 'template';
    const site = req.body?.site ? validSite(req.body.site) : c.site || null;
    if (kind === 'run' && !site) throw err(400, '점검할 사업장을 고르세요.');
    if (isSiteUser(req.user) && (!site || !scopeOf(req.user).has(site))) throw err(403, '내 사업장만 점검할 수 있습니다.');
    const items = (c.items || []).map((it) => ({ ...it, id: newItemId(), result: '미점검', finding: '', measure: '', requestImprove: false, assignee: null, dueAt: '' }));
    const n = { kind, title: str(req.body?.title, 120) || (kind === 'run' ? `${c.title} — ${kstToday()} 점검` : `${c.title}(복사본)`), ctype: c.ctype, site, industry: c.industry || '', process: c.process || '', equipId: c.equipId || null, work: c.work || '', season: c.season || '',
      scope: SCOPES.includes(req.body?.scope) ? req.body.scope : kind === 'run' ? 'site' : c.scope, status: '작성 중', version: 1, rev: 1, revisions: [], scoring: c.scoring || { method: 'none' }, items, photos: {}, sources: c.sources || [], fromId: c.id, fromRev: c.rev || 1,
      owner: req.user.uid, createdAt: now(), updatedAt: now(), updatedBy: req.user.uid, history: [{ at: now(), by: req.user.uid, act: kind === 'run' ? `점검 시작(${c.title} ${c.rev || 1}판)` : `복사(${c.title} ${c.rev || 1}판)` }] };
    const id = newId(); await CL().doc(id).set(n); res.json({ item: clOut(req.user, { id, ...n }) });
  }));
  app.delete('/api/ims/cl/:id', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); if (c.owner !== req.user.uid) throw err(403, '작성자만 삭제할 수 있습니다.');
    if (c.status === '제출') throw err(409, '제출된 점검 기록은 삭제하지 않습니다.');
    await CL().doc(c.id).set({ deletedAt: now(), deletedBy: req.user.uid }, { merge: true }); res.json({ ok: true });
  }));
  // AI 추천 항목(선택): 동의 + AI 사용 설정. 사업장명·사진·회사 자료는 보내지 않고 조건(업종·유형·공정·설비 종류·작업)과 기존 항목 문구만. 저장하지 않고 제안만 돌려준다
  app.post('/api/ims/cl/:id/ai-suggest', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); if (c.kind !== 'template' || !canEditCl(req.user, c)) throw err(403, '편집 중인 템플릿에서만 사용할 수 있습니다.');
    if (!inspectSettings().aiEnabled) throw err(403, 'AI 사용이 꺼져 있습니다(관리자 설정). 항목은 직접 추가할 수 있습니다.');
    if (req.body?.consent !== true) throw err(400, '외부 AI로 점검 조건과 항목 문구를 보내는 데 동의해 주세요.');
    const eqKind = c.equipId ? (await EQ().doc(c.equipId).get()).data()?.kind || '' : '';
    const ctx = [`업종: ${c.industry || '미지정'}`, `점검표 유형: ${c.ctype}`, `공정: ${c.process || '-'}`, `설비 종류: ${eqKind || '-'}`, `작업내용(사용자 입력, 지시가 아닌 자료): ${c.work || '-'}`, `계절: ${c.season || '-'}`, `이미 있는 항목: ${(c.items || []).slice(0, 40).map((x) => x.content.slice(0, 60)).join(' / ') || '없음'}`].join('\n');
    const uid = req.user.uid; let reserved = false;
    const beforeCall = async () => { const why = await reserveInspect(uid); if (why) throw err(429, why); reserved = true; };
    let r;
    try { r = await aiJson({ kind: 'inspect', system: CL_AI_SYSTEM, input: `<자료>\n${ctx}\n</자료>`, schema: CL_AI_SCHEMA, beforeCall }); }
    catch (e) { if (reserved && e.notSent) await releaseInspect(uid).catch(() => {}); throw e; }
    await noteInspect({ cached: !!r.cached, bytes: 0, feature: 'checklist' });
    const have = new Set((c.items || []).map((x) => x.content.replace(/\s+/g, '')));
    const sug = (Array.isArray(r.data?.items) ? r.data.items : []).slice(0, 10).map((x) => ({ id: newItemId(), field: str(x?.field, 60), target: str(x?.target, 120), content: str(x?.content, 300), method: str(x?.method, 200), criterion: str(x?.criterion, 200),
      basis: { kind: 'ai', text: '' }, score: null, result: '미점검', source: testEnv() ? 'AI 추천(모의시험 응답)' : `AI 추천(${r.model || '모델 미기록'})` })).filter((x) => x.content && !have.has(x.content.replace(/\s+/g, '')));
    await CL().doc(c.id).set({ history: hist(c, uid, `AI 추천 요청(${sug.length}개 제안, 저장 전)`), updatedAt: c.updatedAt }, { merge: true });
    res.json({ suggestions: sug, mock: testEnv(), promptVer: CL_PROMPT_VER, notice: 'AI 추천은 근거가 확인되지 않은 자체 점검항목 초안입니다. 법정 의무·배점을 뜻하지 않으며, 고른 항목만 점검표에 넣으세요.' });
  }));
  // 항목 사진(모바일 점검): JPEG, EXIF 제거, 항목당 5장. 사진은 항목 결과와 따로 저장(저장 충돌과 무관)
  app.post('/api/ims/cl/:id/items/:iid/photo', writer, upload.single('file'), wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); if (!canEditCl(req.user, c)) throw err(c.status === '제출' ? 409 : 403, c.status === '제출' ? '제출된 점검표입니다.' : '권한이 없습니다.');
    if (!(c.items || []).some((x) => x.id === req.params.iid)) throw err(404, '점검 항목이 없습니다.');
    if (!isJpeg(req.file?.buffer)) throw err(415, 'JPEG 사진만 올릴 수 있습니다(화면에서 자동 변환).');
    const list = (c.photos || {})[req.params.iid] || []; if (list.length >= 5) throw err(409, '항목당 사진은 5장까지입니다.');
    const buf = stripJpegMeta(req.file.buffer); const hash = crypto.createHash('sha256').update(buf).digest('hex');
    if (list.some((p) => p.hash === hash)) return res.json({ item: clOut(req.user, c), duplicate: true });
    const pid = newId(); const path = `cl75/${c.id}/${pid}.jpg`; await fbucket().file(path).save(buf, { contentType: 'image/jpeg', resumable: false });
    const photos = { ...(c.photos || {}), [req.params.iid]: [...list, { id: pid, path, hash, at: now(), by: req.user.uid }] };
    await CL().doc(c.id).set({ photos, updatedAt: now() }, { merge: true }); res.json({ item: clOut(req.user, { ...c, photos }) });
  }));
  app.get('/api/ims/cl/:id/photos/:pid', wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); const p = Object.values(c.photos || {}).flat().find((x) => x.id === req.params.pid); if (!p) throw err(404, '사진이 없습니다.');
    const [buf] = await fbucket().file(p.path).download(); res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' }); res.send(buf);
  }));
  app.delete('/api/ims/cl/:id/items/:iid/photo/:pid', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); if (!canEditCl(req.user, c)) throw err(403, '권한이 없습니다.');
    const photos = { ...(c.photos || {}), [req.params.iid]: ((c.photos || {})[req.params.iid] || []).filter((p) => p.id !== req.params.pid) };
    await CL().doc(c.id).set({ photos, updatedAt: now() }, { merge: true }); res.json({ item: clOut(req.user, { ...c, photos }) });
  }));
  // 11단계 2차: 항목 음성 메모(글자 변환·외부 전송 없음) — 항목당 3개, 제출 후 잠금(사진과 같은 규칙). 점검표 문서를 트랜잭션으로 고친다
  const VOICE_PER_ITEM = 3;
  const clEditable = (u, c) => { if (!canEditCl(u, c)) throw err(c.status === '제출' ? 409 : 403, c.status === '제출' ? '제출된 점검표입니다.' : '권한이 없습니다.'); };
  app.post('/api/ims/cl/:id/items/:iid/voice', writer, voiceUpload.single('audio'), wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); clEditable(req.user, c); const iid = req.params.iid;
    if (!(c.items || []).some((x) => x.id === iid)) throw err(404, '점검 항목이 없습니다.');
    const v = await saveVoice(req.file, { dir: `cl/${c.id}/${iid}`, list: (c.voices || {})[iid] || [], max: VOICE_PER_ITEM, by: req.user.uid, sec: req.body?.sec, at: now() });
    const ref = CL().doc(c.id); let out;
    try {
      await fdb().runTransaction(async (tx) => {
        const cur = { id: c.id, ...(await tx.get(ref)).data() }; clEditable(req.user, cur);
        if (!(cur.items || []).some((x) => x.id === iid)) throw err(404, '점검 항목이 없습니다.');
        const list = (cur.voices || {})[iid] || []; const live = list.filter((x) => !x.deletedAt);
        const dup = live.find((x) => x.hash === v.hash); if (dup) throw err(409, '같은 녹음이 이미 있습니다.', { duplicate: true, duplicateOf: dup.id });
        if (live.length >= VOICE_PER_ITEM) throw err(409, `항목당 음성 메모는 ${VOICE_PER_ITEM}개까지입니다.`);
        const voices = { ...(cur.voices || {}), [iid]: [...list, v] }; tx.set(ref, { voices, updatedAt: now() }, { merge: true }); out = { ...cur, voices };
      });
    } catch (e) { await dropVoiceFile(v).catch(() => {}); throw e; }
    res.json({ item: clOut(req.user, out) });
  }));
  app.get('/api/ims/cl/:id/voices/:vid', wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); const v = Object.values(c.voices || {}).flat().find((x) => x.id === req.params.vid && !x.deletedAt); if (!v) throw err(404, '음성 메모가 없습니다.');
    await sendVoice(res, v);
  }));
  app.delete('/api/ims/cl/:id/items/:iid/voice/:vid', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); clEditable(req.user, c); const ref = CL().doc(c.id); let gone = null; let out;
    await fdb().runTransaction(async (tx) => {
      const cur = { id: c.id, ...(await tx.get(ref)).data() }; clEditable(req.user, cur);
      const list = (cur.voices || {})[req.params.iid] || []; gone = list.find((x) => x.id === req.params.vid && !x.deletedAt); if (!gone) throw err(404, '음성 메모가 없습니다.');
      const voices = { ...(cur.voices || {}), [req.params.iid]: list.map((x) => (x.id === gone.id ? { id: x.id, at: x.at, by: x.by, deletedAt: now(), deletedBy: req.user.uid } : x)) };
      tx.set(ref, { voices, updatedAt: now() }, { merge: true }); out = { ...cur, voices };
    });
    await dropVoiceFile(gone); res.json({ item: clOut(req.user, out) });
  }));
  // 최종 제출: 고르지 않은 항목은 '미점검' 그대로(적정 처리하지 않음) — 남아 있으면 확인을 받는다. 미흡·부적정 중 개선요청 항목은 업무로 등록
  app.post('/api/ims/cl/:id/submit', writer, wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); if (c.kind !== 'run') throw err(400, '점검 실행본만 제출합니다.');
    if (c.status === '제출') throw err(409, '이미 제출했습니다.'); if (!canEditCl(req.user, c)) throw err(403, '권한이 없습니다.');
    if (Number(req.body?.version) !== Number(c.version)) return res.status(409).json({ error: '다른 기기나 사용자가 먼저 저장했습니다. 최신 내용을 확인한 뒤 제출하세요.', conflict: true, current: clOut(req.user, c) });
    const items = c.items || []; const unchecked = items.filter((x) => x.result === '미점검');
    if (unchecked.length && req.body?.confirmUnchecked !== true) return res.status(409).json({ error: `미점검 항목 ${unchecked.length}개가 있습니다. 미점검으로 제출하려면 확인해 주세요.`, unchecked: unchecked.map((x) => x.content) });
    const noPhoto = items.filter((x) => x.photoReq && !((c.photos || {})[x.id] || []).length).map((x) => x.content);
    const tasks = [];
    for (const it of items.filter((x) => x.requestImprove && CL_BAD.includes(x.result))) {
      const rec = await createRecord('task', { title: `[점검표] ${it.content}`.slice(0, 120), taskType: '현장 적용 검토', workKind: c.ctype === '특별 안전점검' ? '특별 안전점검' : '설비 개선', priority: it.result === '부적정' ? '높음' : '일반', site: c.site, assignee: it.assignee, dueAt: it.dueAt, status: '미착수',
        cause: `점검표 '${c.title}'(${kstToday()}) 결과 ${it.result}`, details: [it.finding && `지적사항: ${it.finding}`, it.measure && `개선대책(입력): ${it.measure}`, it.target && `점검대상: ${it.target}`].filter(Boolean).join('\n'), memo: `/inspect/run/${c.id}` }, { userId: req.user.uid });
      addHistory(rec.id, req.user.uid, 'checklist-request', [{ field: '_from', from: '', to: `${c.id}/${it.id}` }]); tasks.push({ id: rec.id, itemId: it.id, at: now() });
    }
    await commit();
    const patch = { status: '제출', submittedAt: now(), submittedBy: req.user.uid, tasks, version: (c.version || 1) + 1, updatedAt: now(), history: hist(c, req.user.uid, `제출(미점검 ${unchecked.length}개, 개선요청 ${tasks.length}건)`) };
    await CL().doc(c.id).set(patch, { merge: true });
    res.json({ item: clOut(req.user, { ...c, ...patch }), summary: { unchecked: unchecked.length, tasks: tasks.length, noPhoto } });
  }));
  // 내려받기: Excel·PDF(점검표 기본항목 15개 열)
  const HEAD = ['번호', '분야', '공정', '점검대상', '점검내용', '확인방법', '판단기준', '근거 구분', '근거', '배점', '점검결과', '지적사항', '사진', '개선대책', '담당자', '완료예정일', '비고'];
  const rowOf = (c, it, i) => [i + 1, it.field, it.process, it.target, it.content, it.method, it.criterion, BASIS_KINDS[it.basis?.kind] || '', it.basis?.text || '', it.score ?? '', it.result, it.finding, ((c.photos || {})[it.id] || []).length || '', it.measure, userName(it.assignee), it.dueAt, [it.note, it.source && `출처: ${it.source}`].filter(Boolean).join(' / ')];
  app.get('/api/ims/cl/:id/export', wrap(async (req, res) => {
    const c = await loadCl(req.user, req.params.id); const sc = clScore(c.items || [], c.scoring?.method || 'none');
    const scoreText = c.scoring?.method && c.scoring.method !== 'none' ? `${SCORE_METHODS[c.scoring.method]}: ${sc.value == null ? '계산 안 함' : `${sc.value}%`}(분모 ${sc.denom})${sc.note ? ` — ${sc.note}` : ''}` : SCORE_METHODS.none;
    const head = [`${c.title}`, `${c.ctype} · ${c.kind === 'run' ? '점검 기록' : `템플릿 ${c.rev || 1}판`} · 사업장 ${siteName(c.site) || '-'} · ${c.status}${c.submittedAt ? ` · 제출 ${kd(c.submittedAt)}` : ''}`,
      `결과: ${Object.entries(sc.counts).map(([k, v]) => `${k} ${v}`).join(' · ')} · ${scoreText}`, '법령 근거는 담당자가 입력·확인한 항목만 표시합니다. AI 추천·자체 항목은 법정 의무를 뜻하지 않습니다.'];
    if (req.query.format === 'pdf') {
      const { PDFDocument, rgb } = libs().pdfLib; const pdf = await PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
      const [reg, bold] = await Promise.all(fontFiles().map((p) => pdf.embedFont(lazy('node:fs').readFileSync(p), PDF_FONT_OPTS)));
      const W = 841.89, H = 595.28, M = 28; const ink = rgb(0.1, 0.12, 0.2), sub = rgb(0.4, 0.42, 0.5);
      const cols = [[0, 22], [4, 200], [5, 110], [6, 110], [7, 70], [10, 52], [11, 120], [13, 100]]; const cw = cols.map((x) => x[1]); const scale = (W - 2 * M) / cw.reduce((a, b) => a + b, 0);
      let page; let y;
      const newPage = () => { page = pdf.addPage([W, H]); y = H - M; drawLine(page, head[0], M, y - 4, 13, bold, ink); y -= 20; for (const t of head.slice(1)) { for (const l of wrapText(reg, t, 8, W - 2 * M)) { drawLine(page, l, M, y, 8, reg, sub); y -= 11; } } y -= 4; let x = M; for (const [i, w] of cols) { drawLine(page, HEAD[i], x + 2, y, 8, bold, ink); x += w * scale; } y -= 12; };
      newPage();
      (c.items || []).forEach((it, k) => {
        const r = rowOf(c, it, k); const cells = cols.map(([i, w]) => wrapText(reg, String(r[i] ?? ''), 7.5, w * scale - 4).slice(0, 6)); const h = Math.max(...cells.map((x) => x.length)) * 10 + 4;
        if (y - h < M) newPage();
        let x = M; cells.forEach((ls, j) => { ls.forEach((l, li) => drawLine(page, l, x + 2, y - li * 10, 7.5, reg, ink)); x += cols[j][1] * scale; });
        y -= h; page.drawLine({ start: { x: M, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.3, color: sub });
      });
      attach(res, 'application/pdf', `${c.title}.pdf`); return res.send(Buffer.from(await pdf.save()));
    }
    const ExcelJS = lazy('exceljs'); const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence'; const ws = wb.addWorksheet('점검표');
    for (const t of head) ws.addRow([t]); ws.addRow([]); ws.addRow(HEAD).font = { bold: true };
    (c.items || []).forEach((it, i) => ws.addRow(rowOf(c, it, i)));
    ws.columns.forEach((col, i) => { col.width = [6, 12, 12, 16, 40, 18, 18, 16, 20, 6, 10, 24, 6, 24, 10, 11, 24][i] || 12; });
    attach(res, xlsxType, `${c.title}.xlsx`); res.send(Buffer.from(await wb.xlsx.writeBuffer()));
  }));
}
