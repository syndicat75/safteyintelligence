// 7.5단계 5차: 우수 개선사례(M) · 개선 전후 결과물 12종(N) · 개선사례 기반 교육자료(O) — /api/imp5/*
// 원칙
// - 우수사례 후보는 승인 완료된 개선 검토에서만 고른다. 프로그램(규칙)·AI(선택·동의)는 추천만, 선정·승인은 사용자(본사 담당자)가 한다.
// - 다른 사업장 적용(업무 생성)과 사내 공유는 별도 승인. 외부 공유·발송 기능은 두지 않는다.
// - 절감비용·생산성·사고예방 효과는 확인 근거를 함께 입력한 값만 저장·표시한다.
// - 결과물은 사용자가 볼 수 있는 점검·개선 기록만으로 만든다. 숫자는 서버 집계이며, 분모가 0이면 비율을 '값 없음'으로 둔다.
// - 교육자료·카드뉴스·뉴스레터는 사업장명·사람 이름을 기본으로 가리고, 개인정보 확인(가림)된 사진만 넣는다.
import crypto from 'node:crypto';
import { fdb, fbucket } from './firebase.js';
import { getRecord, allRecords, createRecord, addHistory, commit, now, cachedUsers } from './store.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { aiJson } from './ai3.js';
import { reserveInspect, releaseInspect, noteInspect, noteDownload } from './inspectQuota.js';
import { imageSize } from './ppt.js';
import { PH, annotated, err, canSeeInspection, inspectSettings, overlaySvg, renderJpg } from './inspect.js';
import { reportRows, reportPdf, reportPptx, afterAnnotated, beforePhotos } from './improve.js';
import { occurrences, visibleInspections, recurClassMap, docs, canSeeSite, isStaff, siteName, userName, kd } from './improve3.js';
import { toPdf, toPptx, toHtml, toXlsx, compareJpg, zipOf, MIME5 } from './improve5render.js';
import { kstToday, ENTITIES } from '../shared/schema.js';
import { PRIORITY } from '../shared/inspect.js';
import { COMPARE_STATUS, impView, riskEffect, RISK_EFFECT_NOTICE, IMPROVE_NOTICE } from '../shared/improve.js';
import { calcRow } from '../shared/raSheet.js';
import {
  BEST_CRITERIA, BEST_CRITERIA_KEYS, BEST_STATES, SHARE_STATES, BEST_FIELDS, BEST_METRICS, validateBest, bestTransition, candidateReasons, BEST_NOTICE, BEST_AI_SYSTEM, BEST_AI_SCHEMA, BEST_PROMPT_VER, cleanAiPicks,
  OUTPUTS, OUTPUT, LAYOUTS, PER_PAGE, FORMAT_LABEL, SHEET_FIELDS, SHEET_FIELDS_SHORT, maskLabel, OUTPUT_NOTICE,
  EDU_MODES, EDU_MODE_KEYS, EDU_KINDS, EDU_KIND, EDU_NOTICE, CONTROL_LEVELS, eduFlow, makeQuiz, webtoonScript,
} from '../shared/improve5.js';

const IMP = () => fdb().collection('inspect_improves');
const BEST = () => fdb().collection('imp_best');
const newId = () => `${Date.now().toString(36)}${crypto.randomBytes(5).toString('hex')}`;
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
const testEnv = () => !!process.env.GEMINI_BASE_URL;
const hist = (d, by, act, extra = {}) => [...(d.history || []), { at: now(), by, act, ...extra }].slice(-60);
const approvedImp = (d) => !!d?.approval && !d.revoked && ['승인 완료', '재점검 예정'].includes(d.state); // 재점검 예정 = 승인 후 재확인 대기
const MAX_CASES = 30; const MAX_ROWS = 2000;
const pad = (n) => String(n).padStart(2, '0');
const frac = (n, d) => (d ? `${Math.round((n / d) * 1000) / 10}% (${n}/${d})` : `값 없음 (분모 0)`);
const writer = (req) => { if (req.user.role === 'viewer') throw err(403, '조회 전용 사용자는 변경할 수 없습니다.'); };
const staffOnly = (req, what = '승인·반려') => { if (!isStaff(req.user)) throw err(403, `${what}는 본사 담당자만 할 수 있습니다.`); };

// ───────── 기간 ─────────
export function rangeOf(q = {}, src = 'period') {
  const today = kstToday();
  const monthR = (ym) => { const [y, m] = ym.split('-').map(Number); return { from: `${ym}-01`, to: `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`, label: `${y}년 ${m}월` }; };
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(q.month || '')) return monthR(q.month);
  const qm = /^(\d{4})-Q([1-4])$/.exec(q.quarter || '');
  if (qm) { const y = Number(qm[1]); const n = Number(qm[2]); const a = monthR(`${y}-${pad(n * 3 - 2)}`); const b = monthR(`${y}-${pad(n * 3)}`); return { from: a.from, to: b.to, label: `${y}년 ${n}분기`, months: [1, 2, 3].map((i) => `${y}-${pad(n * 3 - 3 + i)}`) }; }
  if (ymd(q.from) || ymd(q.to)) { const from = ymd(q.from) || '0000-01-01'; const to = ymd(q.to) || today; if (from > to) throw err(400, '시작일이 종료일보다 늦습니다.'); return { from, to, label: `${ymd(q.from) || '처음'} ~ ${to}` }; }
  if (src === 'month' || src === 'bestmonth') return monthR(today.slice(0, 7));
  if (src === 'quarter') { const y = today.slice(0, 4); const n = Math.ceil(Number(today.slice(5, 7)) / 3); return rangeOf({ quarter: `${y}-Q${n}` }); }
  return { from: '0000-01-01', to: today, label: `전체 기간(~${today})` };
}

// ───────── 볼 수 있는 개선 검토 ─────────
async function visibleImps(u, { site, ids } = {}) {
  const ins = await visibleInspections(u, { site }); const insMap = new Map(ins.map((x) => [x.id, x]));
  let list = (await docs(IMP)).filter((d) => insMap.has(d.insId)).map((d) => ({ d, ins: insMap.get(d.insId) }));
  if (ids) { const pos = new Map(ids.map((id, i) => [id, i])); list = list.filter((x) => pos.has(x.d.id)).sort((a, b) => pos.get(a.d.id) - pos.get(b.d.id)); }
  return list;
}
const idList = (v, max = MAX_CASES) => [...new Set(String(v || '').split(',').map((x) => x.trim()).filter((x) => /^[0-9a-z]{6,40}$/.test(x)))].slice(0, max);
const lawsOf = (u, ph, hid) => {
  const h = (ph?.hazards || []).find((x) => x.hid === hid); const out = [];
  for (const id of h?.refs || []) { const r = getRecord(Number(id)); if (!r || r.deletedAt || !canSee(u, r)) continue; const k = ENTITIES[r.type]?.titleKey || 'title'; out.push(`${ENTITIES[r.type]?.label || r.type}: ${r.data[k] || r.data.title || r.data.name || r.code}`); }
  return out;
};
async function photoDoc(id) { if (!id) return null; const s = await PH().doc(String(id)).get(); return s.exists && !s.data().deletedAt ? { id: s.id, ...s.data() } : null; }
const phPrivacyOk = (ph) => !!(ph?.privacyCheckedAt || ph?.masked);
const afPrivacyOk = (a) => !!(a?.privacyCheckedAt || a?.masked);
async function afterPlain(a) { const [buf] = await fbucket().file(a.workPath).download(); const size = imageSize(buf) || { w: a.width, h: a.height }; return { jpg: renderJpg(overlaySvg(buf, size, []), 72, Math.min(size.w, 1000)), size }; }
const pickAfter = (d) => (d.after || []).find((x) => !x.deletedAt && x.stage === '개선 후') || (d.after || []).find((x) => !x.deletedAt) || null;

// 개선 검토 1건 → 결과물용 사례. opt: { images, marks, privacy(개인정보 확인 사진만), mask(사업장·이름 가림), maskMap }
async function caseOf(u, d, ins, opt = {}) {
  const h = d.hazard || {}; const r = d.review || {}; const c = d.compare || null; const ok = approvedImp(d); const v = impView(d, kstToday());
  const orig = await photoDoc(d.photoId); const e = riskEffect(d.risk, calcRow);
  const sName = siteName(ins.site) || '사업장 미지정';
  const out = {
    id: d.id, improveId: d.id, site: ins.site || null, siteName: opt.mask ? (opt.maskMap?.get(ins.site || 0) || '사업장(가림)') : sName, date: ins.date || '', area: ins.area || '', process: ins.process || '', equipment: ins.equipment || '', insType: ins.type || '',
    finding: h.name || d.title || '', category: h.category || '', fact: h.fact || '', work: r.actualWork || '', improveKind: r.improveKind || '', basis: lawsOf(u, orig, d.hid).join(' / ') || '연결된 근거 없음',
    assignee: opt.mask ? '담당자' : userName(d.assignee) || '미지정', doneAt: ok ? kd(d.approval.at) : '미완료(승인 전)', confirmer: ok ? (opt.mask ? '확인자' : userName(d.approval.by) || '-') : '-',
    checks: [r.remainingNote && `잔여 위험(담당자): ${r.remainingNote}`, d.adequacy?.newRiskNote && `개선 후 추가 위험: ${d.adequacy.newRiskNote}`, ...(c?.fieldChecks || []).map((x) => `현장 확인: ${x}`), ...(c?.cannotJudge || []).map((x) => `사진으로 판단 불가: ${x}`)].filter(Boolean).slice(0, 6),
    remaining: [...(c?.remaining || [])], newHazards: (c?.newHazards || []).map((x) => x.name).filter(Boolean), fieldChecks: [...(c?.fieldChecks || [])],
    state: v.state + (v.overdue ? ' (기한 초과)' : ''), approved: ok, dueAt: d.dueAt || '', priority: PRIORITY[h.priority]?.label || '',
    risk: e ? (e.before != null ? `개선 전 ${e.before}${e.level ? `(${e.level})` : ''} → 개선 후 ${e.after ?? '미입력'}${e.levelAfter ? `(${e.levelAfter})` : ''} · ${e.label}${e.rate != null ? ` · 점수 ${e.rate >= 0 ? '감소' : '증가'}율 ${Math.abs(e.rate)}%` : ''}` : `${e.level || '미입력'} → ${e.levelAfter || '미입력'} · ${e.label}`) : '입력되지 않음',
    riskRate: e?.rate ?? null, compareLabel: !c ? 'AI 비교 없음' : c.mock ? 'AI 비교(모의시험 응답)' : 'AI 비교 초안', aiJudge: c ? `${COMPARE_STATUS[c.status]?.label || ''}(AI 초안)` : '',
    judge: r.judgement ? `${COMPARE_STATUS[r.judgement]?.label}(담당자)` : '담당자 판단 미입력', field: r.fieldResult || '미확인', opinion: r.opinion || '',
    caseTitle: `${h.name || d.title || ''}`, before: null, after: null, beforeNote: '', afterNote: '',
  };
  if (opt.images) {
    const bp = (await beforePhotos(u, d))[0] || orig;
    if (bp && (!opt.privacy || phPrivacyOk(bp))) out.before = await annotated(bp, opt.marks === false ? 'clean' : 'report').catch(() => null); else if (bp) out.beforeNote = '개인정보 확인 전이라 제외';
    const a = pickAfter(d);
    if (a && (!opt.privacy || afPrivacyOk(a))) out.after = await (opt.marks === false ? afterPlain(a) : afterAnnotated(a, c)).catch(() => null); else if (a) out.afterNote = '개인정보 확인 전이라 제외';
  }
  return out;
}
const maskMapOf = (list) => { const m = new Map(); for (const x of list) { const s = x.ins?.site || x.site || 0; if (!m.has(s)) m.set(s, maskLabel(m.size)); } return m; };

// ───────── 우수사례 ─────────
async function loadBest(u, id, { edit = false } = {}) {
  const s = await BEST().doc(String(id)).get(); const b = s.exists ? { id: s.id, ...s.data() } : null;
  if (!b || b.deletedAt) throw err(404, '우수사례를 찾을 수 없습니다.');
  const im = await IMP().doc(String(b.improveId)).get(); const d = im.exists ? { id: im.id, ...im.data() } : null;
  const insSnap = d ? await fdb().collection('inspections').doc(String(d.insId)).get() : null; const ins = insSnap?.exists ? { id: insSnap.id, ...insSnap.data() } : null;
  const own = !!ins && canSeeInspection(u, ins);
  const shared = b.share?.state === 'company' && b.state === '우수사례 승인' && u.role !== 'member';
  if (!own && !shared) throw err(404, '우수사례를 찾을 수 없습니다.');
  if (edit) { if (u.role === 'viewer') throw err(403, '조회 전용 사용자는 변경할 수 없습니다.'); if (!own) throw err(403, '공유받은 우수사례는 원래 사업장·본사 담당자만 수정할 수 있습니다.'); }
  return { b, d, ins, own };
}
const metricsOut = (m = {}) => BEST_METRICS.filter(([k]) => m[k]).map(([k, l]) => `${l}: ${k === 'saving' ? `${Number(m[k].value).toLocaleString('ko-KR')}원` : k === 'productivity' ? `${m[k].value}%` : m[k].value} (근거: ${m[k].basis})`);
function bestOut(u, b, d, ins, own) {
  return {
    id: b.id, improveId: b.improveId, title: b.title, site: ins?.site || null, siteName: siteName(ins?.site), process: ins?.process || '', equipment: ins?.equipment || '', area: ins?.area || '', insDate: ins?.date || '',
    ...Object.fromEntries(BEST_FIELDS.map(([k]) => [k, b[k] || ''])), criteria: b.criteria || [], metrics: b.metrics || {}, metricsText: metricsOut(b.metrics), source: b.source || 'user', recommend: b.recommend || [],
    state: b.state, approval: b.approval ? { ...b.approval, byName: userName(b.approval.by), snapshot: undefined } : null, firstApproval: b.firstApproval ? { at: b.firstApproval.at, byName: userName(b.firstApproval.by), opinion: b.firstApproval.opinion || '' } : null,
    revisions: (b.revisions || []).slice(-20).map((x) => ({ at: x.at, byName: userName(x.by), reason: x.reason, fields: x.fields })), share: { state: b.share?.state || 'none', label: SHARE_STATES[b.share?.state || 'none'], note: b.share?.note || '', reqByName: userName(b.share?.reqBy), byName: userName(b.share?.by), at: b.share?.at || '' },
    applyReqs: (b.applyReqs || []).slice(-20).map((x) => ({ ...x, siteName: siteName(x.site), byName: userName(x.by), doneByName: userName(x.doneBy) })),
    improveState: d ? impView(d, kstToday()).state : '', improveApproved: approvedImp(d), own, history: (b.history || []).slice(-30).map((x) => ({ ...x, byName: userName(x.by) })),
    thumbBefore: `/api/imp5/best/${b.id}/image?which=before`, thumbAfter: `/api/imp5/best/${b.id}/image?which=after`,
    canEdit: own && u.role !== 'viewer', canApprove: isStaff(u) && own, canShare: u.role === 'admin', createdByName: userName(b.createdBy), createdAt: b.createdAt, updatedAt: b.updatedAt, demo: !!b.demo,
  };
}
async function visibleBest(u, { site, state } = {}) {
  const out = [];
  for (const b of await docs(BEST)) {
    if (state && b.state !== state) continue;
    const r = await loadBest(u, b.id).catch(() => null); if (!r) continue;
    if (site && Number(r.ins?.site) !== Number(site)) continue; out.push(r);
  }
  return out.sort((a, b) => String(b.b.updatedAt || '').localeCompare(String(a.b.updatedAt || '')));
}
// 우수사례 → 결과물 사례(기본 사례 + 우수사례 항목)
async function bestCase(u, r, opt) {
  const c = await caseOf(u, r.d, r.ins, opt);
  return { ...c, id: r.b.id, caseTitle: r.b.title, title: r.b.title, problem: r.b.problem || c.finding, work: r.b.work || c.work, effect: r.b.effect || '확인된 효과 미입력', checksBest: r.b.checks || c.checks.join(' / ') || '-', transferability: r.b.transferability || '-', caution: r.b.caution || '-', opinionBest: r.b.opinion || '-',
    criteriaText: (r.b.criteria || []).map((k) => BEST_CRITERIA.find((x) => x.k === k)?.label).filter(Boolean).join(', ') || '-', metricsText: metricsOut(r.b.metrics).join(' / ') || '확인 근거가 있는 수치 없음', bestState: r.b.state };
}
const BEST_CASE_FIELDS = [['siteName', '사업장'], ['equipment', '공정·설비'], ['problem', '기존 문제점'], ['work', '개선내용'], ['effect', '확인된 개선효과'], ['checksBest', '추가 확인사항'], ['transferability', '다른 사업장 적용 가능성'], ['caution', '적용 시 주의사항'], ['opinionBest', '담당자 검토의견'], ['metricsText', '수치 효과(근거 있음)'], ['criteriaText', '발굴기준']];
const BEST_CASE_SHORT = [['siteName', '사업장'], ['problem', '기존 문제점'], ['work', '개선내용'], ['effect', '확인된 개선효과'], ['caution', '적용 시 주의사항']];

// ───────── 기간 집계(결과물 3~6·8~10·12) ─────────
async function periodData(u, q, src) {
  const site = q.site ? Number(q.site) : null; if (site && !canSeeSite(u, site)) throw err(404, '사업장을 찾을 수 없습니다.');
  const range = rangeOf(q, src); const today = kstToday();
  const all = await occurrences(u, { site }); const occMap = new Map(all.map((o) => [o.key, o]));
  const { cls, groups } = await recurClassMap(u, occMap);
  const occ = all.filter((o) => (o.date || '') >= range.from && (o.date || '') <= range.to).slice(0, MAX_ROWS);
  const open = (o) => !o.doneAt && o.state !== '해당 없음'; const overdue = (o) => open(o) && !!o.dueAt && o.dueAt < today;
  const imps = await visibleImps(u, { site });
  const approvedIn = imps.filter(({ d }) => approvedImp(d) && kd(d.approval.at) >= range.from && kd(d.approval.at) <= range.to);
  return { range, today, all, occ, cls, groups, open, overdue, imps, approvedIn, site };
}
const occRow = (o, cls) => [o.date, o.siteName || '-', o.area || '-', [o.process, o.equipment].filter(Boolean).join(' / ') || '-', o.category || '-', o.name, PRIORITY[o.priority]?.label || '판단 불가', o.state || '미등록', o.dueAt || '-', o.doneAt || '-', o.actualWork || '-', userName(o.assignee) || '-', cls.get(o.key) || '-'];
const OCC_COLS = [['점검일', 8], ['사업장', 9], ['장소', 8], ['공정·설비', 10], ['위험분류', 10], ['지적사항', 16], ['우선순위', 6], ['처리상태', 8], ['개선기한', 8], ['개선완료일(승인)', 8], ['실제 개선내용', 14], ['담당자', 6], ['반복 분류', 9]];
function siteTable(P) {
  const by = new Map();
  for (const o of P.occ) { const k = o.site || 0; const x = by.get(k) || { name: o.siteName || '사업장 미지정', n: 0, done: 0, open: 0, over: 0, hot: 0 }; x.n++; if (o.doneAt) x.done++; if (P.open(o)) { x.open++; if (['urgent', 'high'].includes(o.priority)) x.hot++; } if (P.overdue(o)) x.over++; by.set(k, x); }
  const rows = [...by.values()].sort((a, b) => b.open - a.open).map((x) => [x.name, x.n, x.done, x.open, frac(x.open, x.n), x.over, x.hot]);
  const sites = allRecords({ type: 'site' }).filter((s) => !s.deletedAt && canSeeSite({ ...P.user }, s.id) && !by.has(s.id) && (!P.site || s.id === P.site));
  for (const s of sites) rows.push([s.data.name || s.code, '점검 기록 없음(평가 제외)', '-', '-', '-', '-', '-']);
  return { h: '사업장별 현황', t: 'table', cols: [['사업장', 18], ['지적', 8], ['개선 승인', 8], ['미개선', 8], ['미개선 비율(미개선/지적)', 18], ['기한 초과', 8], ['긴급·높음 미개선', 10]], rows };
}
function kpisOf(P, extra = []) {
  const n = P.occ.length; const done = P.occ.filter((o) => o.doneAt).length; const open = P.occ.filter(P.open).length; const over = P.occ.filter(P.overdue).length;
  const recur = P.occ.filter((o) => P.cls.get(o.key) === '개선완료 후 재발 의심').length;
  return { t: 'kpis', h: `요약 — ${P.range.label}`, items: [
    { label: '지적사항(기간 내 점검)', value: `${n}건`, detail: '볼 수 있는 점검의 위험요인 기록(양호 제외)' },
    { label: '개선 승인 완료', value: `${done}건`, detail: `승인 비율 ${frac(done, n)}` },
    { label: '미개선', value: `${open}건`, detail: `기한 초과 ${over}건 · '해당 없음' 제외` },
    { label: '개선완료 후 재발 의심', value: `${recur}건`, detail: '담당자가 연결한 반복 묶음 기준(미완료 재확인과 구분)' }, ...extra] };
}
const catTable = (occ) => { const m = new Map(); for (const o of occ) { const k = o.category || '분류 없음'; m.set(k, (m.get(k) || 0) + 1); } return { t: 'table', h: '위험분류별 지적 건수', cols: [['위험분류', 30], ['건수', 10], ['비율', 14]], rows: [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, v, frac(v, occ.length)]) }; };

// ───────── 결과물 만들기 ─────────
const fname = (label, extra = '') => `${label.replace(/\s+/g, '_')}${extra ? `_${extra}` : ''}_${kstToday()}`;
async function buildOutput(u, kind, q) {
  const o = OUTPUT[kind]; if (!o) throw err(404, '없는 결과물 종류입니다.');
  const layout = LAYOUTS[q.layout] ? q.layout : null; const per = PER_PAGE.includes(Number(q.per)) ? Number(q.per) : 1; const marks = q.marks !== '0';
  const masked = o.masked ? q.mask !== '0' : q.mask === '1'; const privacy = !!o.masked || masked;
  const base = { badge: 'AI 결과는 초안 · 완료·승인은 담당자 확인 기준', notice: OUTPUT_NOTICE, sections: [] };
  // 개선 검토 선택형(1·2·7)
  if (o.src === 'improve') {
    const ids = idList(q.ids); if (!ids.length) throw err(400, '결과물에 넣을 개선 검토를 선택하세요.');
    const list = await visibleImps(u, { ids }); if (!list.length) throw err(404, '볼 수 있는 개선 검토가 없습니다.');
    const mm = maskMapOf(list); const cases = []; for (const { d, ins } of list) cases.push(await caseOf(u, d, ins, { images: true, marks, privacy, mask: masked, maskMap: mm }));
    if (kind === 'sheet') return { ...base, title: '개선 전후 사진대지', subtitle: `${cases.length}건 · ${LAYOUTS[layout || 'A4L'].label} · 페이지당 ${per}건`, layout: layout || 'A4L', list, cases, fields: SHEET_FIELDS, sections: [{ t: 'cases', cases, per, fields: per === 4 ? SHEET_FIELDS.filter(([k]) => SHEET_FIELDS_SHORT.includes(k) || k === 'siteName') : SHEET_FIELDS }], file: fname('개선전후_사진대지') };
    if (kind === 'result') return { ...base, title: '개선조치 결과보고서', layout: layout || 'A4L', list, cases, fields: SHEET_FIELDS, sections: list.flatMap(({ d, ins }, i) => [{ t: 'cases', cases: [cases[i]], per: 1, fields: [['siteName', '사업장'], ['date', '점검일'], ['area', '점검장소'], ['equipment', '설비'], ['state', '처리상태']] }, ...reportRows(d, ins).map(([h, lines]) => ({ t: 'lines', h, lines })) ]), file: fname('개선조치_결과보고서') };
    // 7 개선효과 확인서
    return { ...base, title: '개선효과 확인서', layout: layout || 'A4P', list, cases, fields: SHEET_FIELDS, badge: cases.every((c) => c.approved) ? '담당자 승인 완료 건' : '승인 전 건 포함 — 승인 전 건은 확인서로 사용할 수 없음',
      sections: cases.flatMap((c) => [{ t: 'cases', cases: [c], per: 1, fields: [['siteName', '사업장'], ['date', '점검일'], ['area', '점검장소'], ['equipment', '설비'], ['finding', '지적사항'], ['work', '개선내용'], ['doneAt', '개선완료일(승인)']] },
        { t: 'lines', h: `확인 내용 — ${c.approved ? '승인 완료' : '승인 전(확인서로 사용 불가)'}`, lines: [`담당자 판단: ${c.judge} · 현장 확인: ${c.field}`, `AI 비교: ${c.compareLabel}${c.aiJudge ? ` — ${c.aiJudge}` : ''}`, `위험성 점수(담당자 입력): ${c.risk}`, RISK_EFFECT_NOTICE, ...c.checks, c.opinion && `검토 의견: ${c.opinion}`].filter(Boolean) },
        { t: 'table', h: '확인·서명', cols: [['구분', 12], ['성명(기록)', 18], ['일자', 12], ['서명', 18]], rows: [['개선 담당', c.assignee, '', ''], ['확인(승인)', c.confirmer, c.approved ? c.doneAt : '', '']] }]), file: fname('개선효과_확인서') };
  }
  // 우수사례 선택형·월간(11, M 결과물)
  if (o.src === 'best' || o.src === 'bestmonth') {
    let rs;
    if (o.src === 'bestmonth' || (!q.ids && kind === 'bestbook')) { const R = rangeOf(q, 'bestmonth'); const all = await visibleBest(u, { state: '우수사례 승인', site: q.site }); rs = all.filter((r) => (o.src !== 'bestmonth' && !q.month) || (kd(r.b.approval?.at) >= R.from && kd(r.b.approval?.at) <= R.to)); base.subtitle = o.src === 'bestmonth' || q.month ? R.label : '승인된 우수사례 전체'; }
    else { const ids = idList(q.ids); if (!ids.length) throw err(400, '우수사례를 선택하세요.'); rs = []; for (const id of ids) { const r = await loadBest(u, id).catch(() => null); if (r) rs.push(r); } if (!rs.length) throw err(404, '볼 수 있는 우수사례가 없습니다.'); }
    if (['card', 'newsletter', 'bestexec', 'best1', 'bestmonthly', 'bestbook'].includes(kind)) rs = rs.filter((r) => r.b.state === '우수사례 승인');
    rs = rs.slice(0, MAX_CASES);
    const mm = maskMapOf(rs.map((r) => ({ site: r.ins?.site }))); const cases = []; for (const r of rs) cases.push(await bestCase(u, r, { images: true, marks, privacy, mask: masked, maskMap: mm }));
    const none = { t: 'lines', h: '자료 없음', lines: ['조건에 맞는 승인된 우수사례가 없습니다. 우수사례는 담당자 승인 후 결과물에 들어갑니다.'] };
    const B = { ...base, notice: BEST_NOTICE, cases, fields: BEST_CASE_FIELDS };
    if (kind === 'best1') return { ...B, title: '우수 개선사례(1페이지)', layout: layout || 'A4P', sections: cases.length ? [{ t: 'cases', cases, per: 1, fields: BEST_CASE_FIELDS }] : [none], file: fname('우수사례_1페이지') };
    if (kind === 'bestbook' || kind === 'bestmonthly') return { ...B, title: kind === 'bestbook' ? '우수 개선사례집' : `월간 개선사례집 — ${base.subtitle}`, layout: layout || 'A4P', sections: cases.length ? [{ t: 'table', h: '수록 사례', cols: [['번호', 6], ['사례명', 30], ['사업장', 14], ['발굴기준', 30]], rows: cases.map((c, i) => [i + 1, c.title, c.siteName, c.criteriaText]) }, { t: 'cases', cases, per, fields: per === 4 ? BEST_CASE_SHORT : BEST_CASE_FIELDS }] : [none], file: fname(kind === 'bestbook' ? '우수개선사례집' : '월간개선사례집') };
    if (kind === 'card') return { ...B, title: '사내 게시용 카드뉴스', size: { w: 540, h: 540 }, badge: '사내 게시용 · 사업장명·이름 가림', sections: cases.length ? cases.flatMap((c, i) => [
      { t: 'slide', title: `${i + 1}. 무엇이 위험했을까요?`, img: c.before, lines: [c.problem], big: true },
      { t: 'slide', title: '이렇게 바꿨습니다', img: c.after, lines: [c.work], big: true },
      { t: 'slide', title: '함께 기억해요', lines: [`효과(확인된 내용): ${c.effect}`, `적용 시 주의: ${c.caution}`, EDU_NOTICE[0]], big: true }]) : [none], file: fname('카드뉴스') };
    if (kind === 'newsletter') {
      const R = rangeOf(q, 'bestmonth'); const P = await periodData(u, { ...q, month: q.month || R.from.slice(0, 7) }, 'month'); P.user = u;
      return { ...B, title: `사내 안전보건 뉴스레터 — ${R.label}`, layout: 'A4P', badge: '사내 게시용 · 사업장명·이름 가림', sections: [
        { t: 'kpis', h: '이달의 개선활동(등록 기록 집계)', items: [{ label: '개선 승인 완료', value: `${P.approvedIn.length}건`, detail: '담당자 승인 기준' }, { label: '우수 개선사례', value: `${cases.length}건`, detail: '이달 승인' }, { label: '미개선', value: `${P.occ.filter(P.open).length}건`, detail: '이달 점검의 지적사항 중' }] },
        ...(cases.length ? [{ t: 'cases', cases, per: 2, fields: BEST_CASE_SHORT.filter(([k]) => k !== 'siteName') }] : [none]),
        { t: 'lines', h: '이달의 안전 한마디', lines: ['위험을 줄이는 순서: 제거 → 대체 → 설비·방호장치 → 절차·표지·교육 → 보호구', EDU_NOTICE[0], EDU_NOTICE[1]] }], file: fname('안전보건_뉴스레터') };
    }
    if (kind === 'bestexec') return { ...B, title: '경영진 보고 — 우수 개선사례', layout: layout || 'PPT169', sections: [
      { t: 'kpis', h: '요약', items: [{ label: '보고 대상 우수사례', value: `${cases.length}건`, detail: '담당자 승인 완료' }, { label: '사내 공유 승인', value: `${rs.filter((r) => r.b.share?.state === 'company').length}건`, detail: '관리자 별도 승인' }, { label: '근거 있는 수치 효과', value: `${rs.filter((r) => Object.keys(r.b.metrics || {}).length).length}건`, detail: '근거 없는 비용은 적지 않음' }] },
      ...cases.map((c) => ({ t: 'slide', title: c.title, pair: [c.before, c.after], lines: [`${c.siteName} · ${c.equipment || '-'}`, `개선: ${c.work}`, `효과(확인): ${c.effect}`, `수치: ${c.metricsText}`, `타 사업장 적용: ${c.transferability}`] })),
      { t: 'lines', h: '검토 요청 사항', lines: ['다른 사업장 적용 여부는 사업장별 적용 검토 후 별도 승인합니다.', '수치 효과는 확인 근거가 있는 경우만 표시했습니다.', BEST_NOTICE] }], file: fname('경영진보고_우수사례') };
    // apply 다른 사업장 적용 검토자료
    return { ...B, title: '다른 사업장 적용 검토자료', layout: layout || 'A4P', sections: cases.length ? cases.flatMap((c, i) => [{ t: 'cases', cases: [c], per: 1, fields: BEST_CASE_SHORT },
      { t: 'table', h: '적용 검토 확인표(대상 사업장 담당자 작성)', cols: [['확인 항목', 40], ['결과(예/아니오/해당 없음)', 16], ['비고', 30]], rows: [['대상 설비의 형식·크기·작업 방법이 같은가', '', ''], ['그대로 적용하면 새로 생기는 위험(끼임·걸림·시야 가림 등)은 없는가', '', ''], ['관련 법령·안전인증·제조사 기준 확인이 필요한가', '', ''], ['근로자 의견을 들었는가', '', ''], ['비용·기간(확인된 견적이 있을 때만)', '', ''], ['적용 후 효과 확인 방법(점검·사진)', '', '']] },
      { t: 'lines', h: '적용 요청 이력', lines: (rs[i].b.applyReqs || []).map((x) => `${String(x.at).slice(0, 10)} ${siteName(x.site)} — ${x.state}${x.note ? ` (${x.note})` : ''}`).concat((rs[i].b.applyReqs || []).length ? [] : ['적용 요청 없음']) }]) : [none], file: fname('타사업장_적용검토') };
  }
  // 기간 집계형
  const P = await periodData(u, q, o.src); P.user = u;
  if (kind === 'ledger') return { ...base, title: '위험요인 개선관리대장', subtitle: P.range.label, layout: layout || 'A4L', sections: [{ t: 'table', h: `지적사항 ${P.occ.length}건 — ${P.range.label}`, cols: OCC_COLS, rows: P.occ.map((x) => occRow(x, P.cls)) }], file: fname('위험요인_개선관리대장') };
  if (kind === 'open') { const op = P.occ.filter(P.open); return { ...base, title: '사업장별 미개선 현황', subtitle: P.range.label, layout: layout || 'A4L', sections: [kpisOf(P), siteTable(P), { t: 'table', h: `미개선 목록 ${op.length}건`, cols: OCC_COLS, rows: op.sort((a, b) => String(a.dueAt || '9').localeCompare(String(b.dueAt || '9'))).map((x) => occRow(x, P.cls)) }], file: fname('사업장별_미개선현황') }; }
  if (kind === 'repeat') {
    const dist = new Map(); for (const x of P.occ) { const c = P.cls.get(x.key); if (c) dist.set(c, (dist.get(c) || 0) + 1); }
    return { ...base, title: '반복 지적사항 분석보고서', subtitle: P.range.label, layout: layout || 'A4L', sections: [
      { t: 'lines', h: '분석 기준', lines: ['담당자가 같은 지적사항으로 연결(확정)한 반복 묶음만 집계합니다. 사진이 비슷하다는 이유만으로 같은 설비로 보지 않습니다.', "'반복 발견'(미완료 상태에서 다시 본 기록 포함)과 '개선완료 후 재발 의심'(승인 후 다시 발견)을 구분합니다.", '같은 점검에서 여러 번 등록된 것은 재발로 세지 않습니다.'] },
      { t: 'table', h: '반복 분류별 건수(기간 내 점검)', cols: [['분류', 30], ['건수', 10]], rows: [...dist.entries()].sort((a, b) => b[1] - a[1]) , empty: '연결된 반복 묶음이 없습니다.' },
      { t: 'table', h: `반복 묶음 ${P.groups.length}개`, cols: [['묶음', 28], ['사업장', 14], ['발견 수', 8], ['반복 발견', 8], ['개선 후 재발 의심', 10], ['마지막 발견', 10]], rows: P.groups.sort((a, b) => b.recur - a.recur || b.repeat - a.repeat).map((g) => [g.title, g.siteName || '-', g.count, g.repeat, g.recur, g.lastAt || '-']), empty: '담당자가 연결한 반복 묶음이 없습니다.' }, catTable(P.occ)], file: fname('반복지적_분석보고서') };
  }
  if (kind === 'risk') {
    const rows = []; let dn = 0, same = 0, up = 0;
    for (const { d, ins } of P.imps) { if (!d.risk || (ins.date || '') < P.range.from || (ins.date || '') > P.range.to) continue; const e = riskEffect(d.risk, calcRow); if (!e) continue; if (e.rate > 0) dn++; else if (e.rate < 0) up++; else same++;
      rows.push([ins.date, siteName(ins.site) || '-', d.hazard?.name || d.title, e.method, e.before ?? e.level ?? '-', e.after ?? e.levelAfter ?? '미입력', e.rate != null ? `${e.rate}%` : '-', e.label, approvedImp(d) ? '승인 완료' : impView(d, P.today).state]); }
    return { ...base, title: '위험성 감소대책 이행결과', subtitle: P.range.label, layout: layout || 'A4L', sections: [
      { t: 'kpis', h: '요약(담당자 입력 점수)', items: [{ label: '점수 입력 건', value: `${rows.length}건`, detail: '개선 전·후 점수가 입력된 개선 검토' }, { label: '점수 감소', value: `${dn}건`, detail: '' }, { label: '변화 없음', value: `${same}건`, detail: '' }, { label: '점수 증가', value: `${up}건`, detail: '' }] },
      { t: 'lines', h: '읽는 법', lines: [RISK_EFFECT_NOTICE, '사진만으로 개선 후 점수를 확정하지 않습니다. 점수는 담당자가 입력한 값입니다.'] },
      { t: 'table', h: '이행결과', cols: [['점검일', 8], ['사업장', 10], ['지적사항', 20], ['평가 방법', 10], ['개선 전', 8], ['개선 후', 8], ['점수 변화율', 8], ['판단', 10], ['처리상태', 9]], rows, empty: '위험성 점수가 입력된 개선 검토가 없습니다.' }], file: fname('위험성감소대책_이행결과') };
  }
  if (kind === 'special') {
    const sp = P.occ.filter((x) => x.type === '특별점검'); const ids = [...new Set(sp.map((x) => x.improveId).filter(Boolean))].slice(0, 20);
    const list = await visibleImps(u, { ids }); const cases = []; for (const { d, ins } of list) cases.push(await caseOf(u, d, ins, { images: true, marks }));
    const insN = new Set(sp.map((x) => x.insId)).size;
    return { ...base, title: '특별점검 후속조치 결과보고서', subtitle: P.range.label, layout: layout || 'A4L', sections: [
      { t: 'kpis', h: `특별점검 ${insN}회 — ${P.range.label}`, items: [{ label: '지적사항', value: `${sp.length}건`, detail: "점검 종류 '특별점검'" }, { label: '개선 승인 완료', value: `${sp.filter((x) => x.doneAt).length}건`, detail: frac(sp.filter((x) => x.doneAt).length, sp.length) }, { label: '미개선', value: `${sp.filter(P.open).length}건`, detail: `기한 초과 ${sp.filter(P.overdue).length}건` }] },
      { t: 'table', h: '후속조치 목록', cols: OCC_COLS, rows: sp.map((x) => occRow(x, P.cls)), empty: '기간 내 특별점검 지적사항이 없습니다.' },
      ...(cases.length ? [{ t: 'cases', cases, per: 2, fields: SHEET_FIELDS_SHORT.map((k) => SHEET_FIELDS.find((f) => f[0] === k)) }] : [])], file: fname('특별점검_후속조치') };
  }
  // 8 월간 · 9 분기 · 10 경영진 1페이지
  const bests = (await visibleBest(u, { state: '우수사례 승인', site: P.site })).filter((r) => kd(r.b.approval?.at) >= P.range.from && kd(r.b.approval?.at) <= P.range.to);
  const bestRows = bests.map((r) => [r.b.title, siteName(r.ins?.site) || '-', kd(r.b.approval.at)]);
  if (kind === 'exec') {
    const hot = P.occ.filter((x) => P.open(x) && ['urgent', 'high'].includes(x.priority)).sort((a, b) => (a.priority === 'urgent' ? -1 : 1) - (b.priority === 'urgent' ? -1 : 1)).slice(0, 5);
    return { ...base, title: `경영진 1페이지 요약 — ${P.range.label}`, layout: layout || 'A4P', sections: [kpisOf(P),
      { t: 'table', h: '우선 확인이 필요한 미개선(긴급·높음, 최대 5건)', cols: [['사업장', 12], ['지적사항', 30], ['우선순위', 8], ['개선기한', 10]], rows: hot.map((x) => [x.siteName || '-', x.name, PRIORITY[x.priority]?.label, x.dueAt || '미정']), empty: '긴급·높음 미개선 없음(기록 기준)' },
      { t: 'table', h: '이달 승인된 우수 개선사례', cols: [['사례명', 30], ['사업장', 12], ['승인일', 10]], rows: bestRows.slice(0, 3), empty: '없음' },
      { t: 'lines', h: '읽는 법', lines: ['수치는 등록 기록 집계이며 사고 발생확률 예측이 아닙니다.', '점검 기록이 없는 사업장은 평가에서 제외했습니다(안전하다는 뜻 아님).'] }], file: fname('경영진_1페이지_요약') };
  }
  const sections = [kpisOf(P, [{ label: '승인된 우수사례', value: `${bests.length}건`, detail: '기간 내 승인' }]), siteTable(P), catTable(P.occ)];
  if (kind === 'quarterly' && P.range.months) sections.push({ t: 'table', h: '월별 추이', cols: [['월', 12], ['지적', 10], ['개선 승인(기간 내 승인일)', 18], ['미개선(현재)', 12]], rows: P.range.months.map((m) => [m, P.occ.filter((x) => x.date.startsWith(m)).length, P.approvedIn.filter(({ d }) => kd(d.approval.at).startsWith(m)).length, P.occ.filter((x) => x.date.startsWith(m) && P.open(x)).length]) });
  sections.push({ t: 'table', h: '기간 내 승인된 개선(최대 50건)', cols: [['승인일', 10], ['사업장', 12], ['지적사항', 26], ['실제 개선내용', 30]], rows: P.approvedIn.slice(0, 50).map(({ d, ins }) => [kd(d.approval.at), siteName(ins.site) || '-', d.hazard?.name || d.title, d.review?.actualWork || '-']), empty: '기간 내 승인된 개선 없음' });
  sections.push({ t: 'table', h: '우수 개선사례', cols: [['사례명', 30], ['사업장', 12], ['승인일', 10]], rows: bestRows, empty: '없음' });
  return { ...base, title: `${kind === 'monthly' ? '월간 개선활동 보고서' : '분기별 개선실적 보고서'} — ${P.range.label}`, layout: layout || (kind === 'monthly' ? 'A4P' : 'A4L'), sections, file: fname(kind === 'monthly' ? '월간_개선활동보고서' : '분기별_개선실적보고서') };
}

async function render(doc, fmt, kind) {
  if (fmt === 'pdf') return toPdf(doc); if (fmt === 'pptx') return toPptx(doc); if (fmt === 'html') return Buffer.from(toHtml(doc)); if (fmt === 'xlsx') return toXlsx(doc);
  const cases = doc.cases || [];
  if (fmt === 'jpg') { const files = {}; cases.forEach((c, i) => { files[`${pad(i + 1)}_${(c.caseTitle || 'case').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30)}.jpg`] = compareJpg(c, doc.fields || SHEET_FIELDS); }); if (!cases.length) throw err(400, '비교 이미지로 만들 사례가 없습니다.'); return zipOf(files); }
  if (fmt === 'zip') {
    const files = { [`${doc.file}.pdf`]: await toPdf(doc), [`${doc.file}.html`]: Buffer.from(toHtml(doc)) };
    if (OUTPUT[kind]?.formats.includes('xlsx')) files[`${doc.file}.xlsx`] = await toXlsx(doc);
    if (OUTPUT[kind]?.formats.includes('pptx')) files[`${doc.file}.pptx`] = await toPptx(doc);
    cases.forEach((c, i) => { files[`비교이미지/${pad(i + 1)}.jpg`] = compareJpg(c, doc.fields || SHEET_FIELDS); });
    files['읽어보기.txt'] = Buffer.from([doc.title, OUTPUT_NOTICE, doc.notice !== OUTPUT_NOTICE ? doc.notice : '', `만든 날: ${kstToday()}`].filter(Boolean).join('\n'));
    return zipOf(files);
  }
  throw err(400, '지원하지 않는 형식입니다.');
}

// ───────── 교육자료(7.5-O) ─────────
const incidentsFor = (u, category) => {
  if (!category) return [];
  const words = String(category).replace(/(위험요인|관련 위험|상태|의심|사용상태)$/g, '').split(/[ ·및]+/).filter((w) => w.length >= 2);
  return allRecords({ type: 'incident' }).filter((r) => !r.deletedAt && canSee(u, r) && words.some((w) => `${r.data.title || ''} ${r.data.accidentType || ''} ${r.data.cause || ''}`.includes(w))).slice(0, 3).map((r) => ({ title: r.data.title || r.code, type: r.data.accidentType || '', date: String(r.data.occurredAt || '').slice(0, 10) }));
};
async function eduCases(u, q) {
  const bestIds = idList(q.best, 10); const impIds = idList(q.ids, 10); if (!bestIds.length && !impIds.length) throw err(400, '교육에 쓸 개선사례(승인 완료) 또는 우수사례를 고르세요.');
  const mask = q.mask !== '0' || !isStaff(u); const out = []; const pool = [];
  for (const id of bestIds) { const r = await loadBest(u, id).catch(() => null); if (r && r.b.state === '우수사례 승인') pool.push({ d: r.d, ins: r.ins, b: r.b }); }
  for (const x of await visibleImps(u, { ids: impIds })) if (approvedImp(x.d)) pool.push(x);
  if (!pool.length) throw err(404, '교육자료로 쓸 수 있는 자료가 없습니다(승인 완료된 개선·우수사례만 사용).');
  const mm = maskMapOf(pool);
  for (const x of pool.slice(0, 10)) {
    const c = await caseOf(u, x.d, x.ins, { images: true, marks: false, privacy: true, mask, maskMap: mm });
    if (x.b) Object.assign(c, { caseTitle: x.b.title, work: x.b.work || c.work, caution: x.b.caution || '', rule: '' });
    c.incidents = incidentsFor(u, c.category); out.push(c);
  }
  return { cases: out, mask };
}
function eduDoc(kind, cases, modes, { mask }) {
  const K = EDU_KIND[kind]; const slideKinds = ['regular', 'ra', 'supervisor', 'tbm', 'card'];
  const notice = `${EDU_NOTICE.join(' ')}${mask ? '' : ' (사업장명 표시 — 본사 담당자 선택)'}`;
  const doc = { title: K.label, subtitle: `개선사례 ${cases.length}건 · 교육모드 ${modes.map((m) => EDU_MODES.find((x) => x.k === m)?.label).join(', ')}`, badge: '개선 후 사진은 표준 정답이 아님 · 현장 확인 필요', notice, sections: [], cases, fields: SHEET_FIELDS_SHORT.map((k) => SHEET_FIELDS.find((f) => f[0] === k)) };
  const toSlide = (c) => (s) => ({ t: 'slide', title: s.title, ...(s.t === 'photo' ? { img: s.which === 'before' ? c.before : c.after } : s.t === 'pair' ? { pair: [c.before, c.after] } : {}), lines: [...(s.q || []), ...(s.lines || [])], note: s.note });
  if (slideKinds.includes(kind)) {
    doc.layout = kind === 'card' ? null : 'PPT169'; if (kind === 'card') doc.size = { w: 540, h: 540 };
    if (kind !== 'tbm') doc.sections.push({ t: 'slide', title: '오늘 교육의 약속', lines: [...EDU_NOTICE, '정답을 맞히는 시간이 아니라 함께 위험을 찾는 시간입니다.'], note: '사진 속 사업장·사람은 가려져 있습니다. 특정인의 잘못을 따지지 않습니다.' });
    if (kind === 'ra') doc.sections.push({ t: 'slide', title: '위험성평가 참여 — 순서', lines: ['1. 위험요인 찾기(사진·현장)', '2. 위험성 정하기(얼마나 자주·얼마나 크게)', '3. 감소대책 정하기(제거→대체→공학적→관리적→보호구)', '4. 개선 후 다시 확인하기', '점수는 담당자가 평가표에 입력합니다. 점수 감소는 사고확률 감소를 뜻하지 않습니다.'], note: '' });
    cases.forEach((c, i) => {
      doc.sections.push({ t: 'slide', title: `사례 ${i + 1}. ${c.area || c.equipment || '작업장'} — ${c.category || '위험요인'}`, lines: [`장소·설비: ${[c.area, c.equipment].filter(Boolean).join(' / ') || '-'}`, `사업장: ${c.siteName}`], note: '' });
      doc.sections.push(...eduFlow(c, modes, { kind }).map(toSlide(c)));
      if (kind === 'ra') doc.sections.push({ t: 'slide', title: '위험성 점수(담당자 입력)', lines: [c.risk, RISK_EFFECT_NOTICE], note: '' });
      if (kind === 'supervisor') doc.sections.push({ t: 'slide', title: '관리감독자 확인 포인트', lines: [`작업 전 확인: ${c.finding} 상태가 다시 생기지 않았는지`, ...(c.checks.length ? c.checks.slice(0, 3) : ['등록된 추가 확인사항 없음 — 현장에서 확인']), '이상 발견 시: 작업 중지 → 보고 → 개선요청 등록', '근로자 의견을 듣고 기록합니다.'], note: '관리감독자는 개선 상태 유지 여부를 정기적으로 확인합니다.' });
    });
    if (modes.includes('quiz') && kind !== 'tbm') makeQuiz(cases).forEach((x, i) => doc.sections.push({ t: 'slide', title: `확인퀴즈 ${i + 1}`, lines: [x.q, ...x.options.map((o, j) => `${j + 1}) ${o}`)], note: `정답 ${x.answer}번 — ${x.why}` }));
    doc.sections.push({ t: 'slide', title: '정리 — 핵심 안전수칙', lines: [...cases.map((c) => `· ${c.finding}${c.work ? ` → ${c.work}` : ''}`).slice(0, 6), EDU_NOTICE[1]], note: '' });
    return doc;
  }
  doc.layout = 'A4P';
  if (kind === 'poster') { doc.title = '안전 포스터'; doc.showNotes = false; doc.sections = cases.map((c) => ({ t: 'slide', title: `${c.category || '위험요인'} — 이렇게 바꿨어요`, pair: [c.before, c.after], lines: [`위험했던 점: ${c.finding}`, `바꾼 점: ${c.work || '-'}`, '작업 전 확인 · 이상하면 바로 알리기', EDU_NOTICE[0]], big: true })); return doc; }
  if (kind === 'onepage') { doc.sections = cases.flatMap((c, i) => [{ t: 'cases', cases: [{ ...c, caseTitle: `현장교육 ${i + 1}. ${c.finding}` }], per: 1, fields: [['area', '장소'], ['equipment', '설비'], ['finding', '개선 전 위험'], ['work', '실제 개선'], ['checks', '추가 확인사항']] }, { t: 'lines', h: '함께 이야기해요', lines: ['이 상태로 일하면 어떤 사고가 날 수 있나요?', '우리 작업장에도 같은 위험이 있나요?', '그대로 적용하면 안 되는 조건은?', ...EDU_NOTICE.slice(0, 2)] }]); return doc; }
  if (kind === 'quiz') { const qs = makeQuiz(cases); doc.sections = [{ t: 'table', h: '교육 평가문제', cols: [['번호', 6], ['문제', 50], ['보기', 40]], rows: qs.map((x, i) => [i + 1, x.q, x.options.map((o, j) => `${j + 1}) ${o}`).join('  ')]) }, { t: 'table', h: '정답·해설(강사용)', cols: [['번호', 6], ['정답', 8], ['해설', 70]], rows: qs.map((x, i) => [i + 1, `${x.answer}번`, x.why]) }]; return doc; }
  if (kind === 'instructor') { doc.showNotes = true; doc.sections = cases.flatMap((c, i) => [{ t: 'lines', h: `사례 ${i + 1}. ${c.finding}`, lines: [`장소·설비: ${[c.area, c.equipment].filter(Boolean).join(' / ') || '-'} · 위험 분류: ${c.category || '-'}`, `실제 개선(담당자 입력): ${c.work || '-'}`, `관련 사고사례(등록 자료): ${c.incidents.map((x) => x.title).join(' / ') || '연결 없음'}`] }, { t: 'table', h: '진행 순서와 강사 참고', cols: [['화면', 22], ['질문·내용', 46], ['강사 참고', 40]], rows: eduFlow(c, modes, { kind }).map((s) => [s.title, [...(s.q || []), ...(s.lines || [])].join(' / '), s.note || '']) }]); doc.sections.push({ t: 'lines', h: '유의사항', lines: [...EDU_NOTICE, '특정 근로자의 과실로 설명하지 않습니다.', '사고 원인은 공식 조사 결과 기준으로만 설명합니다.'] }); return doc; }
  if (kind === 'webtoon') { doc.sections = cases.map((c, i) => ({ t: 'table', h: `웹툰 원고 ${i + 1} — ${c.finding}`, cols: [['장면', 6], ['컷', 16], ['내용(초안)', 70]], rows: webtoonScript(c, i).map((x) => [x.scene, x.cut, x.text]) })); doc.sections.push({ t: 'lines', h: '제작 시 유의', lines: ['등장인물은 가상 인물입니다. 실제 근로자 얼굴·이름을 쓰지 않습니다.', ...EDU_NOTICE.slice(0, 2)] }); return doc; }
  throw err(400, '없는 교육자료 종류입니다.');
}
const webtoonTxt = (doc) => doc.sections.map((s) => (s.t === 'table' ? [`[${s.h}]`, ...s.rows.map((r) => `${r[0]}. (${r[1]}) ${r[2]}`)].join('\n') : [`[${s.h}]`, ...s.lines].join('\n'))).join('\n\n');

// ───────── 라우트 ─────────
export function registerImprove5Routes(app, { wrap }) {
  const attach = (res, fmt, name) => res.set({ 'Content-Type': MIME5[fmt], 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.${fmt === 'jpg' ? 'zip' : fmt}`)}` });

  app.get('/api/imp5/meta', wrap(async (req, res) => {
    res.json({ criteria: BEST_CRITERIA, states: BEST_STATES, share: SHARE_STATES, fields: BEST_FIELDS, metrics: BEST_METRICS, outputs: OUTPUTS, layouts: LAYOUTS, perPage: PER_PAGE, formatLabel: FORMAT_LABEL, sheetFields: SHEET_FIELDS,
      eduModes: EDU_MODES, eduKinds: EDU_KINDS, eduNotice: EDU_NOTICE, notice: BEST_NOTICE, outputNotice: OUTPUT_NOTICE, controlLevels: CONTROL_LEVELS,
      sites: allRecords({ type: 'site' }).filter((x) => !x.deletedAt && canSeeSite(req.user, x.id)).map((x) => ({ id: x.id, name: x.data.name || x.code })),
      canEdit: req.user.role !== 'viewer', canApprove: isStaff(req.user), canShare: req.user.role === 'admin', canAi: req.user.role !== 'viewer', aiEnabled: inspectSettings().aiEnabled, testEnv: testEnv(), today: kstToday() });
  }));
  // 우수사례 후보(프로그램 추천): 승인 완료된 개선 검토 중 아직 우수사례로 등록하지 않은 것
  app.get('/api/imp5/candidates', wrap(async (req, res) => {
    const site = req.query.site ? Number(req.query.site) : null; const R = rangeOf(req.query, 'period');
    const used = new Set((await docs(BEST)).map((b) => b.improveId));
    const all = await occurrences(req.user, { site }); const occMap = new Map(all.map((o) => [o.key, o])); const { cls, groups } = await recurClassMap(req.user, occMap);
    const resolved = new Map(); for (const g of groups) if (g.repeat > 0 && !g.items.some((it) => it.cls === '개선완료 후 재발 의심' && it.date > (it.doneAt || ''))) for (const it of g.items) resolved.set(it.key, g.title);
    const items = [];
    for (const { d, ins } of await visibleImps(req.user, { site })) {
      if (!approvedImp(d) || used.has(d.id)) continue; const at = kd(d.approval.at); if (at < R.from || at > R.to) continue;
      const key = `${d.photoId}:${d.hid}`; const e = riskEffect(d.risk, calcRow);
      const reasons = candidateReasons({ approved: true, actualWork: d.review?.actualWork, improveKind: d.review?.improveKind, riskRate: e?.rate ?? null, recurResolved: resolved.has(key) && cls.get(key) !== '개선완료 후 재발 의심', recurTitle: resolved.get(key) });
      items.push({ improveId: d.id, title: d.hazard?.name || d.title, category: d.hazard?.category || '', work: d.review?.actualWork || '', improveKind: d.review?.improveKind || '', siteName: siteName(ins.site), site: ins.site || null, insDate: ins.date || '', approvedAt: at, reasons, criteria: [...new Set(reasons.map((x) => x.k))], thumb: `/api/inspect/photos/${d.photoId}/image?kind=thumb` });
    }
    items.sort((a, b) => b.criteria.length - a.criteria.length || String(b.approvedAt).localeCompare(String(a.approvedAt)));
    res.json({ items: items.slice(0, 200), total: items.length, range: R, notice: '프로그램 추천(등록 기록의 낱말·상태 기준)입니다. 우수사례 선정은 담당자가 합니다.' });
  }));
  // 선택형 AI 추천(동의 필수, 사업장명·사진·이름 제외, 기준 키만 고르게 함)
  app.post('/api/imp5/candidates/ai', wrap(async (req, res) => {
    writer(req);
    if (!inspectSettings().aiEnabled) throw err(403, 'AI 사용이 꺼져 있습니다(관리자 설정). 프로그램 추천은 그대로 볼 수 있습니다.');
    if (req.body?.consent !== true) throw err(400, '외부 AI로 지적사항·개선내용 글(사업장명·사진·이름 제외)을 보내는 데 동의해 주세요.');
    const ids = idList((req.body?.ids || []).join(','), 15); if (!ids.length) throw err(400, '추천받을 후보를 고르세요.');
    const list = (await visibleImps(req.user, { ids })).filter(({ d }) => approvedImp(d)); if (!list.length) throw err(404, '볼 수 있는 승인 완료 개선이 없습니다.');
    const names = new Set(allRecords({ type: 'site' }).map((s) => s.data.name).filter(Boolean)); const scrub = (t) => { let s = String(t || '').replace(/[<>]/g, ' ').slice(0, 300); for (const n of names) s = s.split(n).join('(사업장)'); return s; };
    const input = `<기준>${BEST_CRITERIA.map((c) => `${c.k}=${c.label}`).join(', ')}</기준>\n${list.map(({ d }, i) => `<기록 번호="${i + 1}">분류: ${scrub(d.hazard?.category)} / 지적: ${scrub(d.hazard?.name || d.title)} / 개선: ${scrub(d.review?.actualWork)} / 조치 구분: ${scrub(d.review?.improveKind)}</기록>`).join('\n')}`;
    const uid = req.user.uid; let reserved = false; const beforeCall = async () => { const why = await reserveInspect(uid); if (why) throw err(429, why); reserved = true; };
    let r; try { r = await aiJson({ kind: 'inspect', system: BEST_AI_SYSTEM, input, schema: BEST_AI_SCHEMA, beforeCall }); } catch (e) { if (reserved && e.notSent) await releaseInspect(uid).catch(() => {}); throw e; }
    await noteInspect({ cached: !!r.cached, bytes: 0, feature: 'best' });
    const picks = cleanAiPicks(r.data?.picks, list.length).map((p) => ({ improveId: list[p.no - 1].d.id, criteria: p.criteria, reason: p.reason }));
    res.json({ picks, source: testEnv() ? 'AI 추천(모의시험 응답)' : 'AI 추천 초안', promptVer: BEST_PROMPT_VER, notice: 'AI 추천은 초안입니다. 정해진 기준 외 답과 숫자 효과는 버렸습니다. 선정은 담당자가 합니다.' });
  }));
  app.get('/api/imp5/best', wrap(async (req, res) => {
    const list = await visibleBest(req.user, { site: req.query.site, state: BEST_STATES.includes(req.query.state) ? req.query.state : '' });
    const items = list.filter(({ b }) => !req.query.criteria || (b.criteria || []).includes(req.query.criteria)).filter(({ b }) => !req.query.shared || b.share?.state === 'company').map(({ b, d, ins, own }) => bestOut(req.user, b, d, ins, own));
    res.json({ items, counts: Object.fromEntries(BEST_STATES.map((s) => [s, list.filter((x) => x.b.state === s).length])) });
  }));
  app.post('/api/imp5/best', wrap(async (req, res) => {
    writer(req);
    const id = String(req.body?.improveId || ''); const [x] = await visibleImps(req.user, { ids: idList(id, 1) }); if (!x) throw err(404, '개선 검토를 찾을 수 없습니다.');
    if (!approvedImp(x.d)) throw err(409, '승인 완료된 개선만 우수사례 후보로 등록할 수 있습니다.');
    if ((await docs(BEST)).some((b) => b.improveId === x.d.id)) throw err(409, '이미 우수사례로 등록된 개선입니다.');
    const r = x.d.review || {}; const pre = { title: (x.d.hazard?.name || x.d.title || '').slice(0, 60) + ' 개선', problem: [x.d.hazard?.name, x.d.hazard?.fact].filter(Boolean).join(' — '), work: r.actualWork || '', checks: [r.remainingNote, x.d.adequacy?.newRiskNote].filter(Boolean).join(' / ') };
    const v = validateBest({ ...pre, ...Object.fromEntries(BEST_FIELDS.map(([k]) => [k, req.body?.[k] ?? pre[k] ?? ''])), criteria: req.body?.criteria || [], metrics: req.body?.metrics || {} }); if (v.error) throw err(400, v.error);
    const source = ['program', 'ai'].includes(req.body?.source) ? req.body.source : 'user';
    const recommend = Array.isArray(req.body?.recommend) ? req.body.recommend.slice(0, 12).map((y) => ({ k: BEST_CRITERIA_KEYS.includes(y?.k) ? y.k : '', why: String(y?.why || '').slice(0, 200) })).filter((y) => y.k) : [];
    const b = { improveId: x.d.id, photoId: x.d.photoId, insId: x.d.insId, site: x.ins.site || null, ...v.best, source, recommend, state: '작성 중', share: { state: 'none' }, createdBy: req.user.uid, createdAt: now(), updatedAt: now(), demo: !!x.d.demo || !!x.ins.demo };
    b.history = hist(b, req.user.uid, `우수사례 후보 등록(${source === 'ai' ? 'AI 추천 참고' : source === 'program' ? '프로그램 추천 참고' : '직접 선택'})`);
    const nid = newId(); await BEST().doc(nid).set(b);
    const rr = await loadBest(req.user, nid); res.status(201).json({ item: bestOut(req.user, rr.b, rr.d, rr.ins, rr.own) });
  }));
  app.get('/api/imp5/best/:id', wrap(async (req, res) => { const r = await loadBest(req.user, req.params.id); res.json({ item: bestOut(req.user, r.b, r.d, r.ins, r.own) }); }));
  app.put('/api/imp5/best/:id', wrap(async (req, res) => {
    const r = await loadBest(req.user, req.params.id, { edit: true }); const b = r.b;
    if (b.state === '검토 요청') throw err(409, '검토 요청 중에는 수정할 수 없습니다. 작성 중으로 되돌린 뒤 수정하세요.');
    if (b.state === '보관') throw err(409, '보관된 우수사례는 작성 중으로 되돌린 뒤 수정하세요.');
    const v = validateBest(req.body || {}); if (v.error) throw err(400, v.error);
    const changed = Object.keys(v.best).filter((k) => JSON.stringify(v.best[k]) !== JSON.stringify(b[k] ?? (k === 'criteria' ? [] : k === 'metrics' ? {} : '')));
    if (!changed.length) return res.json({ item: bestOut(req.user, b, r.d, r.ins, r.own), unchanged: true });
    const patch = { ...v.best, updatedAt: now() };
    if (b.state === '우수사례 승인') { // 승인 후 수정: 사유 필수 · 승인 당시 기록(snapshot)·최초 승인 보존 · 수정 이력
      if (!isStaff(req.user)) throw err(403, '승인된 우수사례는 본사 담당자만 수정할 수 있습니다.');
      const reason = String(req.body?.reason || '').trim(); if (!reason) throw err(400, '승인된 우수사례를 수정하려면 수정 사유를 입력하세요.');
      patch.revisions = [...(b.revisions || []), { at: now(), by: req.user.uid, reason: reason.slice(0, 300), fields: changed, before: Object.fromEntries(changed.map((k) => [k, b[k] ?? null])) }].slice(-40);
    }
    patch.history = hist(b, req.user.uid, `수정: ${changed.map((k) => BEST_FIELDS.find((f) => f[0] === k)?.[1] || (k === 'criteria' ? '발굴기준' : '수치 효과')).join(', ')}`);
    await BEST().doc(b.id).set(patch, { merge: true }); res.json({ item: bestOut(req.user, { ...b, ...patch }, r.d, r.ins, r.own) });
  }));
  app.post('/api/imp5/best/:id/state', wrap(async (req, res) => {
    const r = await loadBest(req.user, req.params.id, { edit: true }); const to = String(req.body?.to || '');
    if (!BEST_STATES.includes(to)) throw err(400, '없는 상태입니다.'); const why = bestTransition(r.b.state, to); if (why) throw err(409, why);
    if (to === '검토 요청') { if (!(r.b.criteria || []).length) throw err(400, '발굴기준을 하나 이상 고르세요.'); if (!r.b.problem || !r.b.work) throw err(400, '기존 문제점과 개선내용을 입력하세요.'); }
    if (r.b.state === '우수사례 승인' && to === '보관' && !isStaff(req.user)) throw err(403, '승인된 우수사례 보관은 본사 담당자만 할 수 있습니다.');
    const patch = { state: to, updatedAt: now(), history: hist(r.b, req.user.uid, `상태: ${r.b.state} → ${to}`) };
    if (to === '보관' && r.b.share?.state === 'company') patch.share = { ...r.b.share, state: 'none', endedAt: now() }; // 보관하면 사내 공유도 끝난다
    await BEST().doc(r.b.id).set(patch, { merge: true }); res.json({ item: bestOut(req.user, { ...r.b, ...patch }, r.d, r.ins, r.own) });
  }));
  app.post('/api/imp5/best/:id/approve', wrap(async (req, res) => {
    staffOnly(req); const r = await loadBest(req.user, req.params.id, { edit: true });
    if (r.b.state !== '검토 요청') throw err(409, "'검토 요청' 상태에서만 승인할 수 있습니다.");
    if (!approvedImp(r.d)) throw err(409, '원래 개선 검토의 승인이 취소되었거나 승인 상태가 아닙니다. 우수사례로 승인할 수 없습니다.');
    const approval = { at: now(), by: req.user.uid, opinion: String(req.body?.opinion || '').slice(0, 500), snapshot: Object.fromEntries([...BEST_FIELDS.map(([k]) => k), 'criteria', 'metrics'].map((k) => [k, r.b[k] ?? null])) };
    const patch = { state: '우수사례 승인', approval, firstApproval: r.b.firstApproval || approval, updatedAt: now(), history: hist(r.b, req.user.uid, `우수사례 승인${approval.opinion ? `: ${approval.opinion}` : ''}`) };
    await BEST().doc(r.b.id).set(patch, { merge: true }); res.json({ item: bestOut(req.user, { ...r.b, ...patch }, r.d, r.ins, r.own) });
  }));
  app.post('/api/imp5/best/:id/reject', wrap(async (req, res) => {
    staffOnly(req); const r = await loadBest(req.user, req.params.id, { edit: true });
    if (r.b.state !== '검토 요청') throw err(409, "'검토 요청' 상태에서만 반려할 수 있습니다.");
    const opinion = String(req.body?.opinion || '').trim(); if (!opinion) throw err(400, '반려 사유를 입력하세요.');
    const patch = { state: '반려', updatedAt: now(), history: hist(r.b, req.user.uid, `반려: ${opinion.slice(0, 300)}`) };
    await BEST().doc(r.b.id).set(patch, { merge: true }); res.json({ item: bestOut(req.user, { ...r.b, ...patch }, r.d, r.ins, r.own) });
  }));
  // 사내 공유: 요청(작성 가능자) → 관리자 승인·반려. 외부 공유는 없음
  app.post('/api/imp5/best/:id/share', wrap(async (req, res) => {
    const act = String(req.body?.action || ''); const r = await loadBest(req.user, req.params.id, { edit: act === 'request' }); const sh = r.b.share || { state: 'none' };
    let share;
    if (act === 'request') { if (r.b.state !== '우수사례 승인') throw err(409, '승인된 우수사례만 사내 공유를 요청할 수 있습니다.'); if (['requested', 'company'].includes(sh.state)) throw err(409, '이미 공유 요청 중이거나 공유 중입니다.'); share = { state: 'requested', reqBy: req.user.uid, reqAt: now(), note: String(req.body?.note || '').slice(0, 300) }; }
    else if (act === 'approve' || act === 'reject') { if (req.user.role !== 'admin') throw err(403, '사내 공유 승인·반려는 관리자만 할 수 있습니다.'); if (sh.state !== 'requested') throw err(409, '공유 요청이 없습니다.'); if (r.b.state !== '우수사례 승인') throw err(409, '승인된 우수사례만 공유할 수 있습니다.'); share = { ...sh, state: act === 'approve' ? 'company' : 'rejected', by: req.user.uid, at: now(), opinion: String(req.body?.opinion || '').slice(0, 300) }; }
    else if (act === 'cancel') { if (req.user.role !== 'admin' && sh.reqBy !== req.user.uid) throw err(403, '요청한 사람이나 관리자만 공유를 끝낼 수 있습니다.'); share = { ...sh, state: 'none', endedAt: now(), endedBy: req.user.uid }; }
    else throw err(400, '없는 공유 동작입니다.');
    const patch = { share, updatedAt: now(), history: hist(r.b, req.user.uid, `사내 공유: ${SHARE_STATES[share.state]}`) };
    await BEST().doc(r.b.id).set(patch, { merge: true }); res.json({ item: bestOut(req.user, { ...r.b, ...patch }, r.d, r.ins, r.own) });
  }));
  // 다른 사업장 적용 검토: 요청 → 본사 담당자 승인 시 대상 사업장에 '현장 적용 검토' 업무 생성
  app.post('/api/imp5/best/:id/apply', wrap(async (req, res) => {
    writer(req); const r = await loadBest(req.user, req.params.id); if (r.b.state !== '우수사례 승인') throw err(409, '승인된 우수사례만 다른 사업장 적용을 검토할 수 있습니다.');
    const site = Number(req.body?.site); const s = getRecord(site); if (!s || s.type !== 'site' || s.deletedAt || !canSeeSite(req.user, site)) throw err(400, '적용할 사업장을 고르세요(볼 수 있는 사업장만).');
    if (Number(r.ins?.site) === site) throw err(400, '원래 사업장과 다른 사업장을 고르세요.');
    if ((r.b.applyReqs || []).some((x) => Number(x.site) === site && x.state === '승인 대기')) throw err(409, '같은 사업장의 적용 요청이 이미 승인 대기 중입니다.');
    const reqx = { id: crypto.randomBytes(6).toString('hex'), site, note: String(req.body?.note || '').slice(0, 300), by: req.user.uid, at: now(), state: '승인 대기' };
    const patch = { applyReqs: [...(r.b.applyReqs || []), reqx].slice(-40), updatedAt: now(), history: hist(r.b, req.user.uid, `다른 사업장 적용 요청: ${s.data.name}`) };
    await BEST().doc(r.b.id).set(patch, { merge: true }); res.status(201).json({ item: bestOut(req.user, { ...r.b, ...patch }, r.d, r.ins, r.own) });
  }));
  app.post('/api/imp5/best/:id/apply/:rid', wrap(async (req, res) => {
    staffOnly(req); const r = await loadBest(req.user, req.params.id); const list = r.b.applyReqs || []; const i = list.findIndex((x) => x.id === req.params.rid); if (i < 0) throw err(404, '적용 요청을 찾을 수 없습니다.');
    const x = list[i]; if (x.state !== '승인 대기') throw err(409, '이미 처리된 요청입니다.'); const act = req.body?.action;
    if (!['approve', 'reject'].includes(act)) throw err(400, '없는 동작입니다.');
    let taskId = null;
    if (act === 'approve') {
      const rec = await createRecord('task', { title: `[우수사례 적용 검토] ${r.b.title}`.slice(0, 120), taskType: '현장 적용 검토', workKind: '설비 개선', priority: '일반', site: x.site, status: '미착수', dueAt: ymd(req.body?.dueAt),
        cause: `우수 개선사례 '${r.b.title}'(원래 사업장 ${siteName(r.ins?.site) || '-'})의 적용 가능성 검토`, details: [`기존 문제점: ${r.b.problem}`, `개선내용: ${r.b.work}`, r.b.caution && `적용 시 주의사항: ${r.b.caution}`, '그대로 적용하지 말고 설비 형식·작업 방법·추가 위험을 확인하세요.'].filter(Boolean).join('\n'), memo: `/inspect/best/${r.b.id}` }, { userId: req.user.uid });
      addHistory(rec.id, req.user.uid, 'best-apply', [{ field: '_from', from: '', to: r.b.id }]); await commit(); taskId = rec.id;
    }
    list[i] = { ...x, state: act === 'approve' ? '승인(업무 생성)' : '반려', doneBy: req.user.uid, doneAt: now(), opinion: String(req.body?.opinion || '').slice(0, 300), taskId };
    const patch = { applyReqs: list, updatedAt: now(), history: hist(r.b, req.user.uid, `적용 요청 ${act === 'approve' ? '승인' : '반려'}: ${siteName(x.site)}`) };
    await BEST().doc(r.b.id).set(patch, { merge: true }); res.json({ item: bestOut(req.user, { ...r.b, ...patch }, r.d, r.ins, r.own), taskId });
  }));
  app.delete('/api/imp5/best/:id', wrap(async (req, res) => {
    const r = await loadBest(req.user, req.params.id, { edit: true });
    if (r.b.approval && req.user.role !== 'admin') throw err(403, '승인 기록이 있는 우수사례는 관리자만 삭제할 수 있습니다(보관을 권장).');
    await BEST().doc(r.b.id).set({ deletedAt: now(), deletedBy: req.user.uid, history: hist(r.b, req.user.uid, '삭제(복구 가능)') }, { merge: true }); res.json({ ok: true });
  }));
  // 우수사례 사진(공유받은 사용자도 볼 수 있게 별도 경로). 공유로 볼 때는 개인정보 확인된 사진만
  app.get('/api/imp5/best/:id/image', wrap(async (req, res) => {
    const r = await loadBest(req.user, req.params.id); const which = req.query.which === 'after' ? 'after' : 'before'; let img = null;
    if (which === 'before') { const bp = (r.own ? (await beforePhotos(req.user, r.d))[0] : null) || await photoDoc(r.d.photoId); if (bp && (r.own || phPrivacyOk(bp))) img = await annotated(bp, 'small').catch(() => null); }
    else { const a = pickAfter(r.d); if (a && (r.own || afPrivacyOk(a))) img = await afterPlain(a).catch(() => null); }
    if (!img) throw err(404, '사진이 없거나 개인정보 확인 전입니다.');
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' }); res.send(img.jpg);
  }));
  // 결과물(7.5-N 12종 + 7.5-M 우수사례 결과물)
  app.get('/api/imp5/outputs/:kind', wrap(async (req, res) => {
    const o = OUTPUT[req.params.kind]; if (!o) throw err(404, '없는 결과물 종류입니다.');
    const fmt = String(req.query.format || o.formats[0]); if (!o.formats.includes(fmt)) throw err(400, `${o.label}은(는) ${o.formats.map((f) => FORMAT_LABEL[f]).join(', ')} 형식만 지원합니다.`);
    const doc = await buildOutput(req.user, req.params.kind, req.query);
    if (req.params.kind === 'result' && (fmt === 'pdf' || fmt === 'pptx')) { // 1차 개선조치 결과보고서 양식을 그대로 쓴다
      const list = []; for (const { d, ins } of doc.list) { const bp = (await beforePhotos(req.user, d))[0]; const a = pickAfter(d); list.push({ d, ins, before: bp ? await annotated(bp, 'report').catch(() => null) : null, after: { a, img: a ? await afterAnnotated(a, d.compare).catch(() => null) : null } }); }
      const out = fmt === 'pptx' ? await reportPptx(list) : await reportPdf(list); noteDownload(out.length, 'output'); attach(res, fmt, doc.file); return res.send(out);
    }
    const buf = await render(doc, fmt, req.params.kind); noteDownload(buf.length, 'output'); attach(res, fmt, doc.file); res.send(buf);
  }));
  // 미리보기(파일 없이 구성 확인): 구획 제목·행 수·사례 수
  app.get('/api/imp5/outputs/:kind/preview', wrap(async (req, res) => {
    const doc = await buildOutput(req.user, req.params.kind, req.query);
    res.json({ title: doc.title, subtitle: doc.subtitle || '', layout: doc.layout || 'custom', badge: doc.badge, notice: doc.notice, sections: doc.sections.map((s) => ({ t: s.t, h: s.h || s.title || '', rows: s.rows?.length ?? s.lines?.length ?? s.items?.length ?? s.cases?.length ?? 0, items: s.t === 'kpis' ? s.items : undefined, cases: s.t === 'cases' ? s.cases.map((c) => ({ id: c.id, title: c.caseTitle, siteName: c.siteName, approved: c.approved, before: !!c.before, after: !!c.after, beforeNote: c.beforeNote, afterNote: c.afterNote })) : undefined })) });
  }));
  // 교육자료(7.5-O)
  app.get('/api/imp5/edu/preview', wrap(async (req, res) => {
    const kind = EDU_KIND[req.query.kind] ? req.query.kind : 'regular'; const modes = String(req.query.modes || EDU_MODE_KEYS.join(',')).split(',').filter((m) => EDU_MODE_KEYS.includes(m));
    const { cases, mask } = await eduCases(req.user, req.query); const doc = eduDoc(kind, cases, modes.length ? modes : ['find', 'compare'], { mask });
    res.json({ title: doc.title, subtitle: doc.subtitle, mask, notice: doc.notice, cases: cases.map((c) => ({ id: c.id, title: c.caseTitle, siteName: c.siteName, before: !!c.before, after: !!c.after, beforeNote: c.beforeNote, afterNote: c.afterNote, incidents: c.incidents.length })),
      sections: doc.sections.map((s) => ({ t: s.t, title: s.title || s.h || '', lines: (s.lines || []).slice(0, 8), rows: s.rows?.length, note: s.note || '', photo: s.img !== undefined ? (s.img ? 'yes' : 'missing') : s.pair ? (s.pair.every(Boolean) ? 'yes' : 'missing') : '' })) });
  }));
  app.get('/api/imp5/edu', wrap(async (req, res) => {
    const kind = EDU_KIND[req.query.kind] ? req.query.kind : null; if (!kind) throw err(400, '교육자료 종류를 고르세요.');
    const fmt = String(req.query.format || EDU_KIND[kind].formats[0]); if (!EDU_KIND[kind].formats.includes(fmt)) throw err(400, `${EDU_KIND[kind].label}은(는) ${EDU_KIND[kind].formats.join(', ')} 형식만 지원합니다.`);
    const modes = String(req.query.modes || 'find,discuss,compare,extra,quiz').split(',').filter((m) => EDU_MODE_KEYS.includes(m));
    const { cases, mask } = await eduCases(req.user, req.query); const doc = eduDoc(kind, cases, modes.length ? modes : ['find', 'compare'], { mask }); const name = fname(EDU_KIND[kind].label);
    if (fmt === 'txt') { res.set({ 'Content-Type': MIME5.txt, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.txt`)}` }); return res.send(Buffer.from(`${doc.title}\n${doc.notice}\n\n${webtoonTxt(doc)}`)); }
    const buf = await render(doc, fmt, null); noteDownload(buf.length, 'edu'); attach(res, fmt, name); res.send(buf);
  }));
}
