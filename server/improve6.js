// 7.5단계 6차: AI 비교 정확성 관리(Q) · 비교 사용량·운영비(R) · 개선자료 보안 점검(S) — /api/imp6/*
// 원칙
// - AI 최초 결과(aiFirst)·직전 AI 결과(aiOriginal)는 바꾸지 않는다. 담당자 수정(qa)·오류신고(qaReports)는 따로 저장한다.
// - 수정 내용을 저장해도 AI가 학습되지 않는다. 정확도 수치는 평가자료가 기준 건수 이상일 때만 계산한다.
// - 비용 화면은 실제 기록(meta/inspect_usage)·자료 집계·모의 계산을 구분한다. 단가는 관리자 입력값만 쓰고, 없으면 금액을 만들지 않는다.
// - 보안 점검은 코드 기준(규칙 문구 검사)과 실제 자료 집계를 구분해 보여 준다. 사진 내용·개인 이름은 다루지 않는다(건수만).
import crypto from 'node:crypto';
import { fdb } from './firebase.js';
import { now, getSettings, setSettings, cachedUsers } from './store.js';
import { isSiteUser } from './access.js';
import { aiGate, limits3 } from './ai3.js';
import { usageLeft, readUsage } from './inspectQuota.js';
import { PH, err, inspectSettings } from './inspect.js';
import { loadImp, beforePhotos } from './improve.js';
import { visibleInspections, docs, isStaff, siteName, userName } from './improve3.js';
import { toXlsx, MIME5 } from './improve5render.js';
import { FIRESTORE_RULES, STORAGE_RULES } from './rules.js';
import { kstToday } from '../shared/schema.js';
import { precheck, COMPARE_PROMPT_VER, COMPARE_STATUS, COMPARE_KEYS } from '../shared/improve.js';
import {
  QA_NOTICE, QA_KINDS, QA_REPORT_STATES, QA_LIMITS, EVAL_MIN_DEFAULT, EVAL_MIN_RANGE, EVAL_BASIS, cleanQa, cleanReport, qaStats, polarity, QA_CASES, CASE_GUARD,
  FEATURES, SIM_ASSUME, SIM_SCALES, simulateAll, budgetUse, compareEstimate, photoKey, SEC_ITEMS, SEC_DATA,
} from '../shared/improve6.js';

const IMP = () => fdb().collection('inspect_improves');
const newId = () => `${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
const hist = (d, by, act) => [...(d.history || []), { at: now(), by, act }].slice(-60);
const writer = (req) => { if (req.user.role === 'viewer') throw err(403, '조회 전용 사용자는 변경할 수 없습니다.'); };
const staffOnly = (req, what) => { if (!isStaff(req.user)) throw err(403, `${what}은(는) 본사 담당자만 할 수 있습니다.`); };
const adminOnly = (req) => { if (req.user.role !== 'admin') throw err(403, '관리자만 볼 수 있습니다.'); };
export const imp6Settings = () => { const x = getSettings().improve6 || {}; return { evalMin: Number(x.evalMin) || EVAL_MIN_DEFAULT, monthlyBudget: Number(x.monthlyBudget) > 0 ? Number(x.monthlyBudget) : null }; };
const AI_BEFORE = 2; const AI_AFTER = 2; // improve.js 비교 경로와 같은 장수

async function visibleImps(u) {
  const ins = await visibleInspections(u); const insMap = new Map(ins.map((x) => [x.id, x]));
  return (await docs(IMP)).filter((d) => insMap.has(d.insId)).map((d) => ({ d, ins: insMap.get(d.insId) }));
}
const aiCompared = (d) => d.aiOriginal?.source === 'ai';
const qaRow = (d) => {
  const first = d.aiFirst || d.aiOriginal || {};
  return { ai: first.status || '', aiLatest: d.aiOriginal?.status || '', reviewer: d.qa?.status || '', verified: !!d.qa?.verified, promptVer: first.promptVer || '', model: first.model || '', mock: !!first.mock,
    fp: (d.qa?.falsePositives || []).length, miss: (d.qa?.misses || []).length, reports: (d.qaReports || []).length, runs: (d.compareRuns || []).length };
};
const reportOut = (r) => ({ ...r, byName: userName(r.by), doneByName: userName(r.doneBy) });
function qaOut(u, d, ins) {
  return {
    id: d.id, title: d.title, state: d.state, insId: d.insId, insTitle: ins?.title || '', siteName: siteName(ins?.site), hazard: d.hazard || null,
    aiFirst: d.aiFirst || d.aiOriginal || null, aiLatest: d.aiOriginal || null, compareRuns: (d.compareRuns || []).slice(-10).map((r) => ({ ...r, byName: userName(r.by) })),
    qa: d.qa ? { ...d.qa, byName: userName(d.qa.by) } : null, qaHistory: (d.qaHistory || []).slice(-20).map((h) => ({ ...h, byName: userName(h.by) })),
    reports: (d.qaReports || []).slice(-QA_LIMITS.reports).map(reportOut), review: { judgement: d.review?.judgement || '', fieldResult: d.review?.fieldResult || '미확인' },
    canQa: isStaff(u), canReport: u.role !== 'viewer', notice: QA_NOTICE,
  };
}

export function registerImprove6Routes(app, { wrap }) {
  app.get('/api/imp6/meta', wrap(async (req, res) => {
    res.json({ notice: QA_NOTICE, kinds: QA_KINDS, reportStates: QA_REPORT_STATES, statuses: Object.fromEntries(COMPARE_KEYS.map((k) => [k, COMPARE_STATUS[k].label])),
      cases: QA_CASES, guards: CASE_GUARD, basis: EVAL_BASIS, evalMinRange: EVAL_MIN_RANGE, features: FEATURES, scales: SIM_SCALES, secItems: SEC_ITEMS, secData: SEC_DATA,
      settings: imp6Settings(), promptVer: COMPARE_PROMPT_VER, staff: isStaff(req.user), admin: req.user.role === 'admin' });
  }));

  // ───────── 7.5-Q AI 비교 정확성 ─────────
  app.get('/api/imp6/quality', wrap(async (req, res) => {
    const list = (await visibleImps(req.user)).filter(({ d }) => aiCompared(d));
    const q = req.query || {};
    const rows = list.map(({ d, ins }) => ({ id: d.id, title: d.title, state: d.state, siteName: siteName(ins.site), at: (d.aiFirst || d.aiOriginal)?.at || '', ...qaRow(d) }));
    const filtered = rows.filter((r) => (q.reviewed === '1' ? !!r.reviewer : q.reviewed === '0' ? !r.reviewer : true) && (q.verified === '1' ? r.verified : true) && (q.reports === '1' ? r.reports > 0 : true) && (q.changed === '1' ? r.reviewer && r.reviewer !== r.ai : true))
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const st = qaStats(rows, { evalMin: imp6Settings().evalMin });
    res.json({ stats: st, items: filtered.slice(0, 300), total: filtered.length, mock: rows.some((r) => r.mock), notice: QA_NOTICE, basis: EVAL_BASIS });
  }));
  // 품질 개선 자료(Excel): 사진·사업장명·이름 없이 판단 차이와 오탐·누락 글만
  app.get('/api/imp6/quality/export', wrap(async (req, res) => {
    staffOnly(req, '품질 개선 자료 내려받기');
    const list = (await visibleImps(req.user)).filter(({ d }) => aiCompared(d));
    const S = (k) => COMPARE_STATUS[k]?.label || '';
    const doc = { notice: '품질 개선 자료(지침 개선용). AI 학습 자료로 자동 반영되지 않습니다. 사진·사업장명·이름 제외.', sections: [
      { t: 'table', h: '판단 비교', cols: [['번호', 6], ['분류', 12], ['지적사항', 24], ['AI 최초 판단', 16], ['AI 최근 판단', 16], ['담당자 판단', 16], ['평가자료', 8], ['지침 버전', 10], ['재분석', 8], ['오탐', 30], ['누락', 30], ['위치표시 수정', 20], ['법령 수정', 24], ['최종 검토의견', 30]],
        rows: list.map(({ d }, i) => { const r = qaRow(d); return [i + 1, d.hazard?.category || '', d.hazard?.name || d.title || '', S(r.ai), S(r.aiLatest), S(r.reviewer), r.verified ? '예' : '', r.promptVer, r.runs, (d.qa?.falsePositives || []).join(' / '), (d.qa?.misses || []).join(' / '), (d.qa?.markFixes || []).map((m) => m.label).join(' / '), d.qa?.lawFixes || '', d.qa?.opinion || '']; }) },
      { t: 'table', h: '오류신고', cols: [['번호', 6], ['지적사항', 24], ['종류', 18], ['내용', 50], ['처리', 14], ['처리 메모', 30], ['신고일', 12]],
        rows: list.flatMap(({ d }) => (d.qaReports || []).map((x) => [d.hazard?.name || d.title || '', x.kind, x.text, x.state, x.note || '', String(x.at || '').slice(0, 10)])).map((r, i) => [i + 1, ...r]) },
    ] };
    const buf = await toXlsx(doc);
    res.set({ 'Content-Type': MIME5.xlsx, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`AI비교_품질개선자료_${kstToday()}.xlsx`)}` }); res.send(buf);
  }));
  app.get('/api/imp6/qa/:id', wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id);
    if (!aiCompared(d)) throw err(404, '이 개선 검토에는 AI 비교 결과가 없습니다.');
    res.json({ item: qaOut(req.user, d, ins) });
  }));
  // 담당자 수정(본사 담당자). AI 결과는 그대로 두고 수정 이력을 남긴다
  app.put('/api/imp6/qa/:id', wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    staffOnly(req, 'AI 결과 수정');
    if (!aiCompared(d)) throw err(409, 'AI 비교 결과가 없어 수정 기록을 남길 수 없습니다.');
    const { qa, errors } = cleanQa(req.body || {}); if (errors.length) throw err(400, errors.join(' '));
    const prev = d.qa ? [{ at: d.qa.at, by: d.qa.by, status: d.qa.status, verified: !!d.qa.verified, fp: (d.qa.falsePositives || []).length, miss: (d.qa.misses || []).length }] : [];
    const next = { ...qa, at: now(), by: req.user.uid, promptVer: (d.aiFirst || d.aiOriginal)?.promptVer || '' };
    const patch = { qa: next, qaHistory: [...(d.qaHistory || []), ...prev].slice(-20), updatedAt: now(), history: hist(d, req.user.uid, `AI 결과 수정 기록${qa.verified ? '(평가자료 지정)' : ''}`) };
    await IMP().doc(d.id).set(patch, { merge: true });
    res.json({ item: qaOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 오류신고(조회 전용 제외 — 사업장 계정은 자기 사업장 자료만). 처리는 본사 담당자
  app.post('/api/imp6/qa/:id/reports', wrap(async (req, res) => {
    writer(req);
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (!aiCompared(d)) throw err(409, 'AI 비교 결과가 없어 오류신고를 받을 수 없습니다.');
    const { report, errors } = cleanReport(req.body || {}); if (errors.length) throw err(400, errors.join(' '));
    if ((d.qaReports || []).filter((r) => r.state === '접수').length >= QA_LIMITS.reports) throw err(409, `처리하지 않은 오류신고가 ${QA_LIMITS.reports}건입니다. 먼저 처리해 주세요.`);
    const r = { id: newId(), ...report, state: '접수', by: req.user.uid, at: now(), site: isSiteUser(req.user) };
    const patch = { qaReports: [...(d.qaReports || []), r].slice(-QA_LIMITS.reports), updatedAt: now(), history: hist(d, req.user.uid, `AI 결과 오류신고(${report.kind})`) };
    await IMP().doc(d.id).set(patch, { merge: true });
    res.status(201).json({ item: qaOut(req.user, { ...d, ...patch }, ins) });
  }));
  app.patch('/api/imp6/qa/:id/reports/:rid', wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    staffOnly(req, '오류신고 처리');
    const st = req.body?.state; if (!QA_REPORT_STATES.includes(st)) throw err(400, '처리 상태를 고르세요.');
    const list = d.qaReports || []; const i = list.findIndex((x) => x.id === req.params.rid); if (i < 0) throw err(404, '오류신고를 찾을 수 없습니다.');
    const reports = list.map((x, j) => (j === i ? { ...x, state: st, note: String(req.body?.note || '').slice(0, 500), doneBy: req.user.uid, doneAt: now() } : x));
    const patch = { qaReports: reports, updatedAt: now(), history: hist(d, req.user.uid, `오류신고 처리(${st})`) };
    await IMP().doc(d.id).set(patch, { merge: true });
    res.json({ item: qaOut(req.user, { ...d, ...patch }, ins) });
  }));
  app.put('/api/imp6/settings', wrap(async (req, res) => {
    adminOnly(req); const b = req.body || {}; const cur = getSettings().improve6 || {}; const next = { ...cur };
    if ('evalMin' in b) { const n = Number(b.evalMin); if (!Number.isInteger(n) || n < EVAL_MIN_RANGE[0] || n > EVAL_MIN_RANGE[1]) throw err(400, `평가자료 기준 건수는 ${EVAL_MIN_RANGE[0]}~${EVAL_MIN_RANGE[1]} 사이 정수입니다.`); next.evalMin = n; }
    if ('monthlyBudget' in b) { if (b.monthlyBudget === null || b.monthlyBudget === '') next.monthlyBudget = null; else { const n = Number(b.monthlyBudget); if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw err(400, '월 예산은 0보다 큰 숫자로 입력하세요(비우면 계산 안 함).'); next.monthlyBudget = Math.round(n * 100) / 100; } }
    await setSettings({ improve6: next }); res.json({ settings: imp6Settings() });
  }));

  // ───────── 7.5-R 비교 사용량·운영비 ─────────
  // 선택한 개선 검토의 실행 전 예상: 재사용(같은 사진 조합·같은 지침 버전) / 새 호출 / 차단 / 한도 대기
  app.get('/api/imp6/estimate', wrap(async (req, res) => {
    writer(req);
    const ids = [...new Set(String(req.query.ids || '').split(',').filter((x) => /^[\w-]{1,64}$/.test(x)))].slice(0, 100);
    if (!ids.length) throw err(400, '예상할 개선 검토를 고르세요.');
    const items = [];
    for (const id of ids) {
      let r; try { r = await loadImp(req.user, id); } catch { continue; }
      const { d, ins } = r; const before = (await beforePhotos(req.user, d)).slice(0, AI_BEFORE); const after = (d.after || []).filter((a) => !a.deletedAt && a.stage !== '개선 전(추가)').slice(0, AI_AFTER);
      const blocks = precheck(before, after, { beforeDate: ins.date }).filter((c) => c.level === 'block').map((c) => c.text);
      if (before.some((p) => !p.privacyCheckedAt && !p.masked) || after.some((a) => !a.privacyCheckedAt && !a.masked)) blocks.push('개인정보 가림 확인 전 사진이 있습니다.');
      const runs = d.compareRuns || [];
      items.push({ id: d.id, block: blocks.join(' '), key: photoKey(before.map((p) => p.hash), after.map((a) => a.hash)), lastKey: d.lastPhotoKey || '', lastVer: runs[runs.length - 1]?.promptVer || '', sendBytes: Math.round([...before, ...after].reduce((n, p) => n + (p.bytes || 0), 0) * 4 / 3) });
    }
    if (!items.length) throw err(404, '예상할 수 있는 개선 검토가 없습니다.');
    const s = inspectSettings(); const gate = await aiGate('inspect'); const mine = await usageLeft(req.user.uid);
    const featureLeft = gate.max ? Math.max(0, gate.max - (gate.used || 0)) : gate.ok ? null : 0;
    const est = compareEstimate(items, { promptVer: COMPARE_PROMPT_VER, userLeft: mine.userLeft, featureLeft, monthLeft: mine.monthLeft });
    const callIds = new Set(items.filter((x) => !x.block && !(x.lastKey && x.lastKey === x.key && x.lastVer === COMPARE_PROMPT_VER)).map((x) => x.id));
    res.json({ ...est, skipped: ids.length - items.length, sendBytes: items.filter((x) => callIds.has(x.id)).reduce((n, x) => n + x.sendBytes, 0),
      blockedReason: !s.aiEnabled ? '관리자 설정에서 현장 사진 AI 분석이 꺼져 있습니다.' : !gate.ok ? gate.reason : mine.reason || '',
      limits: { userLeft: mine.userLeft, userMax: mine.userMax, monthLeft: mine.monthLeft, featureLeft },
      note: '예상입니다. 사진 조합과 지침 버전이 직전 AI 비교와 같으면 저장된 결과를 다시 쓰고(호출·차감 없음), 담당자 입력 글이 바뀌면 새로 호출될 수 있습니다. 한도를 넘는 건은 실행되지 않고 대기로 남습니다.' });
  }));
  // 관리자 비용·사용량: 실제 기록과 모의 계산을 나눠 보여 준다(사진 내용·작성자 글 없음)
  app.get('/api/imp6/cost', wrap(async (req, res) => {
    adminOnly(req);
    const s = inspectSettings(); const st = imp6Settings(); const usage = await readUsage(); const ym = kstToday().slice(0, 7); const month = usage.months?.[ym] || {};
    const photos = (await PH().select('bytes', 'thumbBytes', 'source', 'analysis', 'deletedAt', 'createdAt').get()).docs.map((x) => x.data()).filter((p) => !p.deletedAt);
    const imps = (await IMP().select('after', 'aiOriginal', 'compareRuns', 'deletedAt').get()).docs.map((x) => x.data()).filter((d) => !d.deletedAt);
    const afterAll = imps.flatMap((d) => (d.after || []).filter((a) => !a.deletedAt));
    const sum = (arr, f) => arr.reduce((n, x) => n + (Number(f(x)) || 0), 0);
    const users = {}; for (const [day, v] of Object.entries(usage.days || {})) if (day.startsWith(ym)) for (const [uid, n] of Object.entries(v.users || {})) users[uid] = (users[uid] || 0) + Number(n || 0);
    const known = new Set(cachedUsers().map((u) => u.uid));
    const perUser = Object.entries(users).map(([uid, n]) => ({ name: known.has(uid) ? userName(uid) || '(이름 없음)' : '(계정 없음·정리됨)', n })).sort((a, b) => b.n - a.n).slice(0, 50);
    const features = Object.entries(month.features || {}).map(([k, v]) => ({ k, label: FEATURES[k] || k, calls: v.calls || 0, cached: v.cached || 0, bytes: v.bytes || 0 }));
    const untracked = Math.max(0, (month.calls || 0) - features.reduce((n, f) => n + f.calls, 0));
    const downloads = Object.entries(month.downloads || {}).map(([k, v]) => ({ k, n: v.n || 0, bytes: v.bytes || 0 }));
    const storage = { photoBytes: sum(photos, (p) => (p.bytes || 0) + (p.thumbBytes || 0)), afterBytes: sum(afterAll, (a) => a.bytes || 0), afterUnknown: afterAll.filter((a) => !a.bytes).length };
    const actual = {
      photoAnalyses: photos.filter((p) => p.analysis?.source === 'ai').length, videoFrames: photos.filter((p) => p.source === 'video').length, videoAnalyses: photos.filter((p) => p.source === 'video' && p.analysis?.source === 'ai').length,
      compares: imps.filter((d) => d.aiOriginal?.source === 'ai').length, compareRuns: sum(imps, (d) => (d.compareRuns || []).length),
      monthCalls: month.calls || 0, monthCached: month.cached || 0, monthSentBytes: month.bytes || 0, untrackedCalls: untracked,
      downloadBytes: sum(downloads, (x) => x.bytes), downloadCount: sum(downloads, (x) => x.n),
    };
    const p = s.prices || {}; const GB = 1024 ** 3; const parts = {};
    if (p.aiPerCall) parts.ai = actual.monthCalls * p.aiPerCall;
    if (p.storagePerGBMonth) parts.storage = ((storage.photoBytes + storage.afterBytes) / GB) * p.storagePerGBMonth;
    if (p.transferPerGB) parts.transfer = ((actual.monthSentBytes + actual.downloadBytes) / GB) * p.transferPerGB;
    const keys = Object.keys(parts); const monthCost = keys.length ? Math.round(keys.reduce((a, k) => a + parts[k], 0) * 100) / 100 : null;
    const workWith = [...photos.filter((x) => x.bytes > 0).map((x) => x.bytes), ...afterAll.filter((a) => a.bytes > 0).map((a) => a.bytes)];
    const thumbWith = photos.filter((x) => x.thumbBytes > 0).map((x) => x.thumbBytes);
    const totalReq = actual.monthCalls + actual.monthCached;
    const base = { workBytes: workWith.length ? Math.round(sum(workWith, (x) => x) / workWith.length) : undefined, thumbBytes: thumbWith.length ? Math.round(sum(thumbWith, (x) => x) / thumbWith.length) : undefined,
      reuseRate: totalReq ? actual.monthCached / totalReq : undefined, dailyLimit: limits3().inspectDaily || null, prices: p };
    res.json({
      month: ym, actual, features, perUser, downloads, storage,
      prices: p, currency: p.currency || '', budget: st.monthlyBudget, monthCost, costParts: keys.length ? Object.fromEntries(keys.map((k) => [k, Math.round(parts[k] * 100) / 100])) : null, budgetUse: budgetUse(monthCost, st.monthlyBudget),
      limits: { userDaily: s.userDaily, monthlyMax: s.monthlyMax, inspectDaily: limits3().inspectDaily || 0, autoReserve: s.autoReserve },
      sim: simulateAll(base), simBasis: { workBytes: base.workBytes ?? null, thumbBytes: base.thumbBytes ?? null, reuseRate: base.reuseRate ?? null, assumed: { workBytes: base.workBytes === undefined, thumbBytes: base.thumbBytes === undefined, reuseRate: base.reuseRate === undefined }, assume: SIM_ASSUME, dailyLimit: base.dailyLimit },
      notes: [
        '실제 기록: 이번 달 AI 호출·재사용·전송 바이트는 서버가 호출 때마다 남긴 기록입니다(사진 내용 없음). 기능별 기록은 6차 이후 호출부터 쌓이며, 이전 호출은 기타로 셉니다.',
        '다운로드 전송량은 7.5 결과물·개선 보고서 내려받기만 셉니다(사진 보기·다른 메뉴 제외).',
        '모의 계산: 규모별 표는 실제 자료를 만들거나 AI를 호출하지 않은 계산값입니다. 실제 측정이 아닙니다.',
        '금액은 관리자가 공식 요금표를 확인해 입력한 단가로만 계산하며 무료 사용량 차감은 반영하지 않습니다. 단가가 없으면 금액을 표시하지 않습니다.',
      ],
    });
  }));

  // ───────── 7.5-S 보안 점검(관리자) ─────────
  app.get('/api/imp6/security', wrap(async (req, res) => {
    adminOnly(req);
    const imps = (await IMP().get()).docs.map((x) => ({ id: x.id, ...x.data() })).filter((d) => !d.deletedAt);
    const photos = (await PH().select('privacyCheckedAt', 'masked', 'originalPath', 'deletedAt').get()).docs.map((x) => x.data()).filter((p) => !p.deletedAt);
    const fsDeny = /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/.test(FIRESTORE_RULES);
    const stDeny = /match \/\{allPaths=\*\*\}\s*\{\s*allow read, write: if false;/.test(STORAGE_RULES);
    const cols = ['inspections', 'inspect_photos', 'inspect_finds', 'inspect_improves', 'imp_best', 'imp_equip', 'imp_maps', 'imp_cl', 'imp_recur'];
    const opened = cols.filter((c) => new RegExp(`match /${c}/`).test(FIRESTORE_RULES));
    const prefixes = ['inspect', 'improve', 'maps', 'cl75'];
    const openedSt = prefixes.filter((p) => new RegExp(`match /${p}/`).test(STORAGE_RULES));
    const afterAll = imps.flatMap((d) => (d.after || []).filter((a) => !a.deletedAt));
    const approved = imps.filter((d) => d.approval); const revoked = imps.filter((d) => d.revoked);
    const known = new Set(cachedUsers().filter((u) => u.active !== false).map((u) => u.uid));
    const orphan = imps.filter((d) => d.createdBy && !known.has(d.createdBy)).length;
    const s = inspectSettings();
    const C = 'code'; const D = 'data'; const T = 'test';
    const items = [
      { k: 'member', state: 'ok', basis: T, text: '일반회원 계정은 사내 API(현장점검·개선 검토)를 쓸 수 없습니다(서버 확인). 7.5 경로 전수 시험에서 확인합니다.' },
      { k: 'site', state: 'ok', basis: T, text: '사업장 계정은 자기 사업장 점검의 개선 자료만 봅니다. 다른 사업장 자료는 404(존재 여부도 알리지 않음).' },
      { k: 'admin', state: 'ok', basis: T, text: '비용·보안·설정 화면과 규칙 배포는 관리자만(서버 확인, 다른 역할 403).' },
      { k: 'server', state: 'ok', basis: C, text: '사진·보고서·출력물은 서버가 권한을 확인한 뒤에만 내보냅니다. 화면에서 숨기는 방식에 의존하지 않습니다.' },
      { k: 'storageRules', state: stDeny && !openedSt.length ? 'ok' : 'warn', basis: C, text: stDeny && !openedSt.length ? `기본 차단 규칙이 있고 현장점검·개선 사진 경로(${prefixes.join('/, ')}/)를 직접 읽는 규칙이 없습니다.` : `직접 접근 가능 경로: ${openedSt.join(', ') || '(기본 차단 규칙 없음)'}` },
      { k: 'firestoreRules', state: fsDeny && !opened.length ? 'ok' : 'warn', basis: C, text: fsDeny && !opened.length ? `기본 차단 규칙이 있고 7·7.5 컬렉션 ${cols.length}개를 직접 읽는 규칙이 없습니다.` : `직접 접근 가능 컬렉션: ${opened.join(', ') || '(기본 차단 규칙 없음)'}` },
      { k: 'cache', state: 'ok', basis: C, text: '서버 이미지 응답은 private 캐시만 허용(공용 캐시 금지). 점검표 임시저장은 브라우저에 사용자별 키로만 남고 서버로 보내지 않습니다. 공용 PC에서는 로그아웃 후 브라우저 자료를 지우세요.' },
      { k: 'aiConsent', state: s.aiEnabled ? 'info' : 'ok', basis: D, text: `외부 AI 전송: 조직 설정 ${s.aiEnabled ? '허용' : '꺼짐'}. 켜져 있어도 비교마다 사용자 동의와 개인정보 가림 확인이 있어야 보냅니다.` },
      { k: 'download', state: 'ok', basis: T, text: '보고서·출력물·Excel은 볼 수 있는 자료로만 만들고 다운로드 주소를 공개하지 않습니다(로그인 필요).' },
      { k: 'privacy', state: afterAll.some((a) => !a.privacyCheckedAt && !a.masked) ? 'warn' : 'ok', basis: D, text: `개선 후 사진 ${afterAll.length}장 중 개인정보 가림 확인 전 ${afterAll.filter((a) => !a.privacyCheckedAt && !a.masked).length}장(확인 전에는 AI 비교·교육자료에 쓰지 않음). 점검 사진 확인 전 ${photos.filter((p) => !p.privacyCheckedAt && !p.masked).length}장.` },
      { k: 'original', state: 'ok', basis: D, text: `촬영 원본 보관 설정 ${s.keepOriginal ? '켜짐' : '꺼짐'} — 원본 보관 ${photos.filter((p) => p.originalPath).length}장. 원본은 화면·AI로 내보내지 않고 위치정보 등 메타데이터를 지운 축소본만 씁니다.` },
      { k: 'approval', state: 'ok', basis: D, text: `승인 기록이 있는 개선 ${approved.length}건(승인 취소 ${revoked.length}건도 최초 승인 기록 보존). AI 결과로 자동 승인하지 않습니다.` },
      { k: 'history', state: 'ok', basis: D, text: `변경 이력: 개선 검토마다 최근 60건, AI 수정 기록 ${imps.filter((d) => d.qa).length}건(이전 판 요약 보존), 재분석 기록 ${imps.reduce((n, d) => n + (d.compareRuns || []).length, 0)}건.` },
      { k: 'temp', state: 'ok', basis: C, text: '서버 임시파일을 만들지 않습니다(메모리 처리 후 Storage 저장). 결과물은 요청 때 만들어 바로 내려주며 서버에 남기지 않습니다.' },
      { k: 'leave', state: orphan ? 'info' : 'ok', basis: D, text: `사용 중지·삭제된 계정이 만든 개선 기록 ${orphan}건 — 기록은 보존하고, 계정은 로그인·API가 막힙니다(토큰 폐기).` },
    ].map((x) => ({ ...x, label: SEC_ITEMS.find((i) => i.k === x.k)?.label || x.k }));
    res.json({ items, data: SEC_DATA, basisLabel: { code: '코드 기준', data: '실제 자료 집계', test: '격리 시험 기준(에뮬레이터)' },
      backup: '백업 파일에 7·7.5 현장점검·개선 기록(사진 파일 제외)이 포함됩니다. 복원은 현장점검·개선 기록을 바꾸지 않습니다.',
      notes: ['보안 규칙 운영 배포는 관리자 승인 후 \'보안 규칙 다시 배포\'로만 합니다.', '시험은 Firebase 에뮬레이터의 가상 계정으로만 했습니다(운영 계정·운영 자료 변경 시험 없음).'] });
  }));
}
