// 7.5단계 개선 전후 비교·개선조치 검토(1차: 핵심 흐름)
// 지적사항(점검 사진의 위험부위) 선택 → 개선 후 사진 등록 → 비교 전 확인(프로그램 계산) → AI 비교(초안) → 담당자 검토·승인 → 개선결과보고서
// 데이터: Firestore inspect_improves/{id}(위험부위 하나에 하나), 개선 후 사진은 같은 문서의 after[]에 정보, 파일은 Storage improve/{id}/{사진}/work.jpg·thumb.jpg
// 권한: 원래 점검의 공개 범위(canSeeInspection)를 그대로 따른다. 승인·반려·승인 취소는 본사 담당자(관리자·담당자)만.
// 원칙: AI는 상태를 바꾸지 않는다(자동 승인·자동 완료 없음). AI 최초 결과(aiOriginal)와 담당자 판단을 따로 저장한다. 승인 기록은 지우지 않는다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import multer from 'multer';
import { fdb, fbucket } from './firebase.js';
import { getRecord, updateRecord, commit, now, cachedUsers, filesOf, allRecords, getSettings, setSettings } from './store.js';
import { canSee, isSiteUser } from './access.js';
import { aiJson } from './ai3.js';
import { photoKey } from '../shared/improve6.js';
import { reserveInspect, releaseInspect, noteInspect, noteDownload } from './inspectQuota.js';
import { PDF_FONT_OPTS, drawLine, imageSize } from './ppt.js';
import { kstToday } from '../shared/schema.js';
import { PRIORITY, qualityFlags, validHid } from '../shared/inspect.js';
import { ACTION_TO_TASK } from '../shared/inspect4.js';
import {
  IMP_STATES, IMP_CLOSED, IMP_SITE_STATES, IMP_APPROVAL_ONLY, IMP_TO_ACTION, COMPARE_STATUS, COMPARE_KEYS, SAME_TARGET, IMPROVE_KINDS, FIELD_RESULTS, PHOTO_STAGES,
  IMPROVE_NOTICE, precheck, normalizeCompare, COMPARE_SYSTEM, COMPARE_SCHEMA, COMPARE_PROMPT_VER, impView,
  transitionError, nextStates, ADEQ_QUESTIONS, ADEQ_ANSWERS, ADEQ_RESULTS, adequacySummary, riskEffect, RISK_EFFECT_NOTICE,
} from '../shared/improve.js';
import { RA_METHODS, GRADE3, calcRow } from '../shared/raSheet.js';
import { createRequire } from 'node:module';
const lazy = createRequire(import.meta.url);
import { loadIns, loadPhoto, PH, INS, annotated, libs, fontFiles, err, str, wrapText, isJpeg, canSeeInspection, inspectSettings, stripJpegMeta, hasExif, measureQuality, overlaySvg, renderJpg } from './inspect.js';

const IMP = () => fdb().collection('inspect_improves');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 2 } });
const newId = () => `${Date.now().toString(36)}${crypto.randomBytes(5).toString('hex')}`;
const userName = (uid) => (uid ? cachedUsers().find((x) => x.uid === uid)?.name || '' : '');
const siteName = (id) => (id ? getRecord(id)?.data?.name || '' : '');
const testEnv = () => !!process.env.GEMINI_BASE_URL;
const isStaff = (u) => ['admin', 'user'].includes(u?.role) && !isSiteUser(u); // 본사 담당자(승인 가능)
const MAX_AFTER = 10; const MAX_BEFORE = 4; const AI_BEFORE = 2; const AI_AFTER = 2;
const hist = (d, by, act, extra = {}) => [...(d.history || []), { at: now(), by, act, ...extra }].slice(-80);
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
// 7.5 설정: 승인 단계(1 = 본사 담당자 승인, 2 = 담당자 1차 검토 후 관리자 최종 승인). 기본 1
export const improveSettings = () => ({ approvalSteps: 1, ...(getSettings().improve || {}) });

async function loadImp(u, id, { edit = false } = {}) {
  const s = await IMP().doc(String(id)).get();
  const d = s.exists ? { id: s.id, ...s.data() } : null;
  if (!d || d.deletedAt) throw err(404, '개선 검토를 찾을 수 없습니다.');
  const ins = await loadIns(u, d.insId).catch(() => null); // 원래 점검을 볼 수 없으면 개선 검토도 없음과 같게
  if (!ins) throw err(404, '개선 검토를 찾을 수 없습니다.');
  if (edit && u.role === 'viewer') throw err(403, '조회 전용 사용자는 변경할 수 없습니다.');
  return { d, ins };
}
const taskOf = (d) => (d.taskId ? getRecord(Number(d.taskId)) : null);
const afterOut = (a) => ({ id: a.id, name: a.name, note: a.note || '', stage: a.stage, takenAt: a.takenAt || '', width: a.width, height: a.height, quality: a.quality || null, qualityFlags: a.qualityFlags || [], masked: !!a.masked, privacyOk: !!(a.privacyCheckedAt || a.masked), source: a.source || 'upload', createdAt: a.createdAt, by: userName(a.by) });
async function beforePhotos(u, d) {
  const out = [];
  for (const pid of d.beforeIds || []) { const r = await loadPhoto(u, pid).catch(() => null); if (r && !r.ph.deletedAt) out.push(r.ph); }
  return out;
}
function impOut(u, d, ins, extra = {}) {
  const today = kstToday(); const v = impView(d, today); const t = taskOf(d);
  return {
    id: d.id, insId: d.insId, insTitle: ins?.title || '', insDate: ins?.date || '', site: ins?.site || null, siteName: siteName(ins?.site), industry: ins?.industry || '', area: ins?.area || '', equipment: ins?.equipment || '', process: ins?.process || '',
    photoId: d.photoId, hid: d.hid, hazard: d.hazard || null, title: d.title, state: v.state, overdue: v.overdue, dueAt: d.dueAt || '', assignee: d.assignee || '', assigneeName: userName(d.assignee), recheckAt: d.recheckAt || '',
    beforeIds: d.beforeIds || [], after: (d.after || []).filter((a) => !a.deletedAt).map(afterOut), sameTargetOk: !!d.sameTargetOk,
    compare: d.compare || null, aiOriginal: d.aiOriginal || null, aiFirst: d.aiFirst || d.aiOriginal || null, compareRuns: (d.compareRuns || []).slice(-10), qa: d.qa || null, qaReports: (d.qaReports || []).length, review: d.review || {}, approval: d.approval || null, approvals: (d.approvals || []).slice(-10), revisions: (d.revisions || []).slice(-20),
    taskId: d.taskId || null, taskCode: t?.code || '', taskState: t?.data?.actionState || '', history: (d.history || []).slice(-40),
    adequacy: d.adequacy || {}, adequacySummary: adequacySummary(d.adequacy?.answers), risk: d.risk || null, riskEffect: riskEffect(d.risk, calcRow),
    revReqs: (d.revReqs || []).slice(-20).map((x) => ({ ...x, byName: userName(x.by), doneByName: userName(x.doneBy) })), recheck: (d.recheck || []).slice(-10),
    approvalSteps: improveSettings().approvalSteps, step1: d.step1 ? { ...d.step1, byName: userName(d.step1.by) } : null,
    nextStates: nextStates(v.state, { staff: isStaff(u) }),
    canEdit: u.role !== 'viewer', canApprove: isStaff(u), canFinal: isStaff(u) && (improveSettings().approvalSteps < 2 || u.role === 'admin'), createdBy: userName(d.createdBy), createdAt: d.createdAt, updatedAt: d.updatedAt, demo: !!d.demo, ...extra,
  };
}
// 기존 개선조치 업무(task)에 같은 뜻의 상태를 맞춘다(업무 화면·캘린더·관리대장이 그대로 보이게)
function syncTask(d, state, uid, note = '') {
  const t = taskOf(d); if (!t || t.deletedAt) return;
  const act = IMP_TO_ACTION[state]; if (!act || t.data.actionState === act) return;
  if (act === '완료' && state !== '승인 완료' && !(d.approval && !d.revoked)) return; // 승인 전에는 업무를 완료로 바꾸지 않는다
  const patch = { actionState: act, status: ACTION_TO_TASK[act] };
  if (act === '완료') { patch.doneAt = t.data.doneAt || kstToday(); patch.finalBy = uid; patch.finalAt = kstToday(); patch.progress = 100; }
  if (note) patch.reviewNote = [t.data.reviewNote, `${kstToday()} 개선 검토 ${state}: ${note}`].filter(Boolean).join('\n').slice(-3000);
  updateRecord(t.id, patch, { userId: uid, action: 'improve-sync' });
}
async function readAfter(a, kind = 'work') { const [buf] = await fbucket().file(kind === 'thumb' && a.thumbPath ? a.thumbPath : a.workPath).download(); return buf; }

// ───────── 보고서(개선결과보고서) ─────────
const AI_LABEL = (c) => (!c ? 'AI 비교 없음' : c.mock ? 'AI 비교(모의시험 응답)' : `AI 비교 초안(${c.model || '모델 미기록'})`);
async function afterAnnotated(a, compare) {
  const buf = await readAfter(a); const size = imageSize(buf) || { w: a.width, h: a.height };
  // 개선 후 사진 첫 장에만 AI가 표시한 개선 부위(초록)·새 위험(빨강)을 그린다. 담당자가 표시를 끄면 원본
  const marks = compare?.showMarks === false ? [] : [
    ...(compare?.improvedAreas || []).map((x, i) => ({ no: `개${i + 1}`, priority: 'good', box: x.box })),
    ...(compare?.newHazards || []).filter((h) => h.box).map((h, i) => ({ no: `신${i + 1}`, priority: 'urgent', box: h.box })),
  ];
  return { jpg: renderJpg(overlaySvg(buf, size, marks), 72, Math.min(size.w, 1000)), size };
}
function reportRows(d, ins) {
  const c = d.compare; const r = d.review || {}; const h = d.hazard || {};
  return [
    ['지적사항(개선 전)', [`${h.name || d.title}${h.priority ? ` [${PRIORITY[h.priority]?.label || ''}]` : ''}`, h.fact && `확인된 사실: ${h.fact}`, h.improvement && `최초 권장 개선대책: ${h.improvement}`, `구분: ${h.source === 'user' ? '사용자 작성' : 'AI 초안(점검 당시)'}`].filter(Boolean)],
    ['실제 개선내용(담당자 입력)', [r.actualWork || '입력되지 않음', r.improveKind && `조치 구분: ${r.improveKind}`, r.evidenceNote && `근거자료: ${r.evidenceNote}`].filter(Boolean)],
    [`AI 비교 결과 — ${AI_LABEL(c)}`, c ? [`판단(초안): ${COMPARE_STATUS[c.status]?.label}`, `같은 대상 여부: ${SAME_TARGET[c.sameTarget]}${d.sameTargetOk ? ' · 담당자가 같은 대상으로 확인' : ' · 담당자 확인 전'}`,
      ...(c.improved || []).map((x) => `개선된 것으로 보임: ${x}`), ...(c.remaining || []).map((x) => `잔존 의심: ${x}`), ...(c.newHazards || []).map((x) => `새 위험요인: ${x.name}${x.fact ? ` — ${x.fact}` : ''}`),
      ...(c.fieldChecks || []).map((x) => `현장 확인: ${x}`), ...(c.cannotJudge || []).map((x) => `사진으로 판단 불가: ${x}`), c.basis && `판단 근거: ${c.basis}`].filter(Boolean) : ['AI 비교를 실행하지 않았습니다(담당자 검토만).']],
    ['담당자 검토(확정)', [`담당자 판단: ${r.judgement ? COMPARE_STATUS[r.judgement]?.label : '미입력'}`, `현장 확인 결과: ${r.fieldResult || '미확인'}${r.fieldNote ? ` — ${r.fieldNote}` : ''}`, r.remainingNote && `잔여 위험요인: ${r.remainingNote}`, r.opinion && `검토 의견: ${r.opinion}`, d.recheckAt && `재점검 예정일: ${d.recheckAt}`].filter(Boolean)],
    ['개선조치 적정성 검토(담당자 입력)', (() => { const a = d.adequacy || {}; const sm = adequacySummary(a.answers);
      return [`적정성 판단: ${a.result || '판단 보류'}`, `검토 질문 ${sm.total}개 — 예 ${sm['예']} · 아니오 ${sm['아니오']} · 해당 없음 ${sm['해당 없음']} · 미확인 ${sm['미확인']}`,
        ...ADEQ_QUESTIONS.filter(({ k }) => a.answers?.[k] === '아니오').map(({ q }) => `아니오: ${q}`), a.rootPlan && `근본 개선 계획: ${a.rootPlan}${a.rootDue ? ` (${a.rootDue})` : ''}`, a.newRiskNote && `개선 후 추가 위험: ${a.newRiskNote}`].filter(Boolean); })()],
    ['위험성평가 개선효과(담당자 입력 점수)', (() => { const e = riskEffect(d.risk, calcRow); if (!e) return ['입력되지 않음'];
      return [`평가 방법: ${e.method}`, e.before != null ? `개선 전 위험성 ${e.before}${e.level ? `(${e.level})` : ''} → 개선 후 ${e.after ?? '미입력'}${e.levelAfter ? `(${e.levelAfter})` : ''}` : `개선 전 ${e.level || '미입력'} → 개선 후 ${e.levelAfter || '미입력'}`,
        `${e.label}${e.rate != null ? (e.rate >= 0 ? ` · 점수 감소율 ${e.rate}%` : ` · 점수 증가율 ${-e.rate}%`) : ''}`, RISK_EFFECT_NOTICE]; })()],
    ['처리상태·승인', [`처리상태: ${impView(d, kstToday()).state}${impView(d, kstToday()).overdue ? ' (기한 초과)' : ''} · 개선기한: ${d.dueAt || '미정'} · 담당: ${userName(d.assignee) || '미지정'}`,
      d.step1 && `1차 검토: ${d.step1.at.slice(0, 10)} ${userName(d.step1.by)}${d.step1.opinion ? ` — ${d.step1.opinion}` : ''}`,
      d.approval ? `승인: ${d.approval.at.slice(0, 10)} ${userName(d.approval.by)}${d.approval.opinion ? ` — ${d.approval.opinion}` : ''}` : '승인 전',
      ...(d.recheck || []).slice(-2).map((x) => `재점검: ${x.at.slice(0, 10)} ${x.result}${x.note ? ` — ${x.note}` : ''}`), ...(d.revisions || []).slice(-3).map((x) => `승인 후 수정: ${x.at.slice(0, 10)} ${userName(x.by)} — ${x.reason}`)].filter(Boolean)],
  ];
}
async function reportPdf(list) {
  const { PDFDocument, rgb } = libs().pdfLib; const pdf = await PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
  const [reg, bold] = await Promise.all(fontFiles().map((p) => pdf.embedFont(fs.readFileSync(p), PDF_FONT_OPTS)));
  const W = 841.89, H = 595.28, M = 32; const ink = rgb(0.1, 0.12, 0.2), sub = rgb(0.4, 0.42, 0.5);
  for (const { d, ins, before, after } of list) {
    let page = pdf.addPage([W, H]);
    page.drawRectangle({ x: 0, y: H - 46, width: W, height: 46, color: rgb(0.06, 0.16, 0.36) });
    drawLine(page, '개선조치 결과보고서(개선 전후 비교)', M, H - 30, 16, bold, rgb(1, 1, 1));
    drawLine(page, 'AI 비교는 초안 · 완료·승인은 담당자 확인 기준', W - M - 200, H - 28, 8, reg, rgb(0.96, 0.76, 0.42));
    let y = H - 62;
    const head = `${ins.title} · 점검일 ${ins.date} · 사업장 ${siteName(ins.site) || '미지정'} · 장소·설비 ${[ins.area, ins.equipment].filter(Boolean).join(' / ') || '-'} · 공정 ${ins.process || '-'}`;
    for (const l of wrapText(reg, head, 9, W - 2 * M)) { drawLine(page, l, M, y, 9, reg, sub); y -= 12; }
    const boxW = (W - 2 * M - 16) / 2, boxH = 230; const top = y - 4;
    const put = async (img, x, label) => {
      drawLine(page, label, x, top - 10, 10, bold, ink);
      if (!img) { drawLine(page, '사진 없음', x + 8, top - 40, 9, reg, sub); return; }
      const em = await pdf.embedJpg(img.jpg); const r = Math.min(boxW / img.size.w, (boxH - 16) / img.size.h); const w = img.size.w * r, h = img.size.h * r;
      page.drawImage(em, { x: x + (boxW - w) / 2, y: top - 16 - h, width: w, height: h });
    };
    await put(before, M, `개선 전 — 점검일 ${ins.date}`);
    await put(after.img, M + boxW + 16, `개선 후 — ${after.a ? `${after.a.takenAt || after.a.createdAt?.slice(0, 10) || ''} · ${after.a.stage}` : ''}`);
    y = top - boxH - 8;
    const colW = (W - 2 * M - 16) / 2; let col = 0; let cy = y;
    for (const [h, rows] of reportRows(d, ins)) {
      const lines = rows.flatMap((t) => wrapText(reg, t, 8, colW - 8)).slice(0, 9);
      const need = 14 + lines.length * 10.5;
      if (cy - need < M && col === 0) { col = 1; cy = y; }
      if (cy - need < M) { page = pdf.addPage([W, H]); col = 0; y = H - M; cy = y; }
      const x = M + col * (colW + 16);
      drawLine(page, h, x, cy - 10, 9.5, bold, ink); cy -= 14;
      for (const l of lines) { drawLine(page, l, x + 6, cy - 8, 8, reg, ink); cy -= 10.5; }
      cy -= 4;
    }
    drawLine(page, IMPROVE_NOTICE[1], M, 14, 7, reg, sub);
  }
  return Buffer.from(await pdf.save());
}
async function reportPptx(list) {
  const P = libs().pptxgen; const p = new P(); p.layout = 'LAYOUT_16x9'; p.author = 'Safety Intelligence'; p.title = '개선조치 결과보고서'; const F = 'Noto Sans KR';
  let s = p.addSlide(); s.background = { color: '0F2A5C' };
  s.addText('개선조치 결과보고서', { x: 0.6, y: 1.6, w: 8.8, h: 0.8, fontFace: F, fontSize: 30, bold: true, color: 'FFFFFF' });
  s.addText(`개선 전후 비교 ${list.length}건 · ${kstToday()}`, { x: 0.6, y: 2.5, w: 8.8, h: 0.5, fontFace: F, fontSize: 16, color: 'DCE6F5' });
  s.addText(IMPROVE_NOTICE.join('\n'), { x: 0.6, y: 3.9, w: 8.8, h: 1.2, fontFace: F, fontSize: 10, color: 'F5C26B' });
  for (const { d, ins, before, after } of list) {
    s = p.addSlide();
    s.addText(d.title, { x: 0.3, y: 0.1, w: 9.4, h: 0.45, fontFace: F, fontSize: 16, bold: true, color: '0F2A5C', fit: 'shrink' });
    s.addText(`${ins.title} · ${siteName(ins.site) || '사업장 미지정'} · ${[ins.area, ins.equipment].filter(Boolean).join(' / ') || '-'} · 상태 ${impView(d, kstToday()).state}`, { x: 0.3, y: 0.52, w: 9.4, h: 0.3, fontFace: F, fontSize: 9, color: '667085' });
    const put = (img, x, label) => {
      s.addText(label, { x, y: 0.85, w: 4.6, h: 0.28, fontFace: F, fontSize: 10, bold: true, color: '1D2939' });
      if (!img) return; const r = Math.min(4.6 / img.size.w, 2.6 / img.size.h);
      s.addImage({ data: `image/jpeg;base64,${img.jpg.toString('base64')}`, x: x + (4.6 - img.size.w * r) / 2, y: 1.15, w: img.size.w * r, h: img.size.h * r });
    };
    put(before, 0.3, '개선 전'); put(after.img, 5.1, '개선 후');
    const rows = reportRows(d, ins);
    const txt = (part) => part.flatMap(([h, r]) => [{ text: h, options: { bold: true, breakLine: true } }, ...r.slice(0, 5).map((t) => ({ text: t, options: { breakLine: true } }))]);
    s.addText(txt(rows.slice(0, 2).concat(rows.slice(4))), { x: 0.3, y: 3.85, w: 4.6, h: 1.7, fontFace: F, fontSize: 8, color: '1D2939', valign: 'top', fit: 'shrink' });
    s.addText(txt(rows.slice(2, 4)), { x: 5.1, y: 3.85, w: 4.6, h: 1.7, fontFace: F, fontSize: 8, color: '1D2939', valign: 'top', fit: 'shrink' });
  }
  return Buffer.from(await p.write({ outputType: 'nodebuffer' }));
}

// ───────── 라우트 ─────────
export function registerImproveRoutes(app, { wrap }) {
  const writer = (req, res, next) => (req.user?.role === 'viewer' ? res.status(403).json({ error: '조회 전용 사용자는 변경할 수 없습니다.' }) : next());
  const staff = (req, res, next) => (isStaff(req.user) ? next() : res.status(403).json({ error: '승인·반려는 본사 담당자만 할 수 있습니다.' }));

  app.get('/api/improve/meta', wrap(async (req, res) => {
    res.json({ states: IMP_STATES, siteStates: IMP_SITE_STATES, closed: IMP_CLOSED, compare: COMPARE_STATUS, sameTarget: SAME_TARGET, improveKinds: IMPROVE_KINDS, fieldResults: FIELD_RESULTS, stages: PHOTO_STAGES, notice: IMPROVE_NOTICE, canApprove: isStaff(req.user), aiEnabled: inspectSettings().aiEnabled, testEnv: testEnv() });
  }));
  // 개선결과보고서(PDF·PPTX): 한 건 또는 여러 건(ids=a,b,c). 볼 수 있는 것만
  app.get('/api/improve/report', wrap(async (req, res) => {
    const ids = String(req.query.ids || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 30);
    if (!ids.length) throw err(400, '보고서에 넣을 개선 검토를 선택하세요.');
    const list = [];
    for (const id of ids) {
      const r = await loadImp(req.user, id).catch(() => null); if (!r) continue;
      const before = (await beforePhotos(req.user, r.d))[0]; const a = (r.d.after || []).find((x) => !x.deletedAt && x.stage === '개선 후') || (r.d.after || []).find((x) => !x.deletedAt);
      list.push({ d: r.d, ins: r.ins, before: before ? await annotated(before, 'report').catch(() => null) : null, after: { a, img: a ? await afterAnnotated(a, r.d.compare).catch(() => null) : null } });
    }
    if (!list.length) throw err(404, '볼 수 있는 개선 검토가 없습니다.');
    const fmt = req.query.format === 'pptx' ? 'pptx' : 'pdf'; const buf = fmt === 'pptx' ? await reportPptx(list) : await reportPdf(list); noteDownload(buf.length, 'report');
    res.set({ 'Content-Type': fmt === 'pptx' ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/pdf', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`개선조치_결과보고서_${kstToday()}.${fmt}`)}` });
    res.send(buf);
  }));
  // 7.5-D 승인 단계 설정(관리자). 1 = 본사 담당자 승인, 2 = 담당자 1차 검토 후 관리자 최종 승인
  app.get('/api/improve/settings', wrap(async (req, res) => { res.json({ settings: improveSettings() }); }));
  app.put('/api/improve/settings', wrap(async (req, res) => {
    if (req.user?.role !== 'admin') throw err(403, '관리자만 바꿀 수 있습니다.');
    const n = Number(req.body?.approvalSteps); if (![1, 2].includes(n)) throw err(400, '승인 단계는 1 또는 2입니다.');
    await setSettings({ improve: { ...improveSettings(), approvalSteps: n } }); res.json({ settings: improveSettings() });
  }));
  // 7.5-K 개선효과 관리대장(Excel): 볼 수 있는 검토만. 점수는 담당자 입력값, 감소율은 위험성 점수 변화(사고 확률 아님)
  app.get('/api/improve/export', wrap(async (req, res) => {
    const docs = (await IMP().get()).docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !x.deletedAt);
    const ids = String(req.query.ids || '').split(',').filter(Boolean); const rows = [];
    for (const d of docs) {
      if (ids.length && !ids.includes(d.id)) continue;
      const s0 = await INS().doc(d.insId).get(); if (!s0.exists) continue; const ins = { id: s0.id, ...s0.data() };
      if (!canSeeInspection(req.user, ins)) continue;
      const e = riskEffect(d.risk, calcRow); const v = impView(d, kstToday()); const sm = adequacySummary(d.adequacy?.answers);
      rows.push([ins.date || '', siteName(ins.site), [ins.area, ins.equipment].filter(Boolean).join(' / '), d.hazard?.name || d.title, d.review?.actualWork || '', d.review?.improveKind || '',
        d.compare ? `${COMPARE_STATUS[d.compare.status]?.label}${d.compare.mock ? '(모의)' : ''}` : '', d.review?.judgement ? COMPARE_STATUS[d.review.judgement]?.label : '', d.adequacy?.result || '판단 보류', `예 ${sm['예']}/아니오 ${sm['아니오']}/미확인 ${sm['미확인']}`,
        e?.method || '', e?.before ?? e?.level ?? '', e?.after ?? e?.levelAfter ?? '', e?.label || '미입력', e?.rate ?? '', v.state, v.overdue ? '기한 초과' : '', d.dueAt || '', d.approval && !d.revoked ? d.approval.at.slice(0, 10) : '']);
    }
    const ExcelJS = lazy('exceljs'); const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
    const ws = wb.addWorksheet('개선효과 관리대장');
    ws.addRow(['개선 전후 검토 — 개선효과 관리대장']); ws.addRow([RISK_EFFECT_NOTICE]); ws.addRow(['AI 비교는 초안(모의 표시 포함), 담당자 판단·적정성·점수는 담당자 입력값입니다.']); ws.addRow([]);
    const head = ['점검일', '사업장', '장소·설비', '지적사항', '실제 개선내용', '조치 구분', 'AI 비교(초안)', '담당자 판단', '적정성 판단', '검토 질문 답', '평가 방법', '개선 전 위험성', '개선 후 위험성', '변화', '점수 감소율(%)', '처리상태', '기한', '개선기한', '승인일'];
    ws.addRow(head).font = { bold: true }; rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c, i) => { c.width = [11, 16, 18, 28, 30, 10, 18, 16, 10, 18, 12, 12, 12, 16, 12, 12, 9, 11, 11][i] || 12; });
    ws.addRow([]); ws.addRow([`대상 ${rows.length}건 · 개선 전·후 점수가 모두 입력된 건 ${rows.filter((r) => r[14] !== '').length}건(감소율은 이 건만 계산)`]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`개선효과_관리대장_${kstToday()}.xlsx`)}` }); res.send(buf);
  }));
  // 목록: 볼 수 있는 점검의 개선 검토만
  app.get('/api/improve', wrap(async (req, res) => {
    const docs = (await IMP().get()).docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !x.deletedAt && (!req.query.insId || x.insId === String(req.query.insId)));
    const insIds = [...new Set(docs.map((x) => x.insId))]; const insMap = new Map();
    for (const id of insIds) { const s = await INS().doc(id).get(); if (s.exists) insMap.set(id, { id, ...s.data() }); }
    const today = kstToday();
    let list = docs.filter((x) => insMap.has(x.insId) && canSeeInspection(req.user, insMap.get(x.insId))).map((x) => impOut(req.user, x, insMap.get(x.insId)));
    if (req.query.state) list = list.filter((x) => (req.query.state === '기한 초과' ? x.overdue : x.state === req.query.state));
    list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const counts = Object.fromEntries(IMP_STATES.map((s) => [s, list.filter((x) => x.state === s).length])); counts['기한 초과'] = list.filter((x) => x.overdue).length;
    res.json({ items: list.slice(0, 500).map(({ history, aiOriginal, aiFirst, compareRuns, ...x }) => x), counts, today });
  }));
  // 생성: 점검 사진의 위험부위(지적사항) 하나 → 개선 검토 하나. 같은 위험부위의 진행 중 검토가 있으면 그것을 돌려준다(중복 방지)
  app.post('/api/improve', writer, wrap(async (req, res) => {
    const { ph, ins } = await loadPhoto(req.user, String(req.body?.photoId || ''));
    const hid = String(req.body?.hid || ''); const h = (ph.hazards || []).find((x) => x.hid === hid);
    if (!validHid(hid) || !h) throw err(404, '지적사항(위험부위)을 찾을 수 없습니다. 점검 화면에서 위험부위를 저장한 뒤 다시 시도하세요.');
    const same = (await IMP().where('hid', '==', hid).get()).docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !x.deletedAt && x.photoId === ph.id);
    const open = same.find((x) => !IMP_CLOSED.includes(x.state));
    if (open) return res.json({ item: impOut(req.user, open, ins), duplicate: true });
    const task = allRecords({ type: 'task' }).find((r) => r.data.inspectHid === hid && r.data.inspectId === ins.id && canSee(req.user, r));
    const id = newId();
    const d = {
      insId: ins.id, photoId: ph.id, hid, round: same.length + 1, title: `[개선 전후] ${h.name}`.slice(0, 120),
      hazard: { no: h.no, name: h.name, category: h.category, priority: h.priority, fact: h.fact || '', improvement: h.improvement || '', fieldChecks: h.fieldChecks || [], box: h.box || null, source: h.source || 'ai' },
      state: same.length ? '재발견' : '신규', dueAt: ymd(task?.data?.dueAt) || ymd(req.body?.dueAt), assignee: task?.data?.assignee || null, taskId: task?.id || null,
      beforeIds: [ph.id], after: [], compare: null, aiOriginal: null, review: {}, approval: null, approvals: [], revisions: [], sameTargetOk: false,
      createdBy: req.user.uid, createdAt: now(), updatedAt: now(), demo: !!ph.analysis?.mock || !!ins.demo, history: [{ at: now(), by: req.user.uid, act: '개선 검토 생성' }],
    };
    await IMP().doc(id).set(d);
    res.json({ item: impOut(req.user, { id, ...d }, ins) });
  }));
  app.get('/api/improve/:id', wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id); const before = await beforePhotos(req.user, d);
    const after = (d.after || []).filter((a) => !a.deletedAt);
    const checks = precheck(before.map((p) => ({ hash: p.hash, width: p.width, height: p.height, quality: p.quality, masked: p.masked, createdAt: p.createdAt })), after, { beforeDate: ins.date });
    const t = taskOf(d);
    res.json({ item: impOut(req.user, d, ins), before: before.map((p) => ({ id: p.id, name: p.name, width: p.width, height: p.height, qualityFlags: p.qualityFlags || [], masked: !!p.masked, insId: p.inspectionId })),
      checks, task: t ? { id: t.id, code: t.code, state: t.data.actionState || '', donePhotos: filesOf(t.id).filter((f) => f.role === 'done-photo').length } : null, notice: IMPROVE_NOTICE });
  }));
  // 개선 전 사진 추가(같은 점검 또는 볼 수 있는 이전 점검 사진) — 첫 장(지적 사진)은 빼지 않는다
  app.put('/api/improve/:id/before', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (d.approval && !d.revoked) throw err(409, '승인 완료된 검토는 승인 취소 후 바꿀 수 있습니다.');
    const ids = [d.photoId, ...(Array.isArray(req.body?.photoIds) ? req.body.photoIds : []).map(String).filter((x) => x !== d.photoId)];
    const ok = []; for (const pid of [...new Set(ids)].slice(0, MAX_BEFORE)) { const r = await loadPhoto(req.user, pid).catch(() => null); if (r && !r.ph.deletedAt) ok.push(pid); }
    const patch = { beforeIds: ok, updatedAt: now(), history: hist(d, req.user.uid, '개선 전 사진 변경', { n: ok.length }) };
    await IMP().doc(d.id).set(patch, { merge: true }); res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 개선 후 사진 등록: 브라우저가 가림·방향 보정·재인코딩한 JPEG(work)·썸네일(thumb)
  app.post('/api/improve/:id/after', writer, upload.fields([{ name: 'work', maxCount: 1 }, { name: 'thumb', maxCount: 1 }]), wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (d.state === '승인 완료') throw err(409, '승인 완료된 검토는 승인 취소 후 사진을 추가할 수 있습니다.');
    const work = req.files?.work?.[0]?.buffer; const thumb = req.files?.thumb?.[0]?.buffer;
    if (!work) throw err(400, '사진 파일이 없습니다.');
    if (!isJpeg(work) || (thumb && !isJpeg(thumb))) throw err(415, '사진 내용이 JPEG 형식이 아닙니다. 화면에서 변환한 사진만 받을 수 있습니다.');
    const live = (d.after || []).filter((a) => !a.deletedAt); if (live.length >= MAX_AFTER) throw err(409, `개선 후 사진은 ${MAX_AFTER}장까지 등록할 수 있습니다.`);
    const clean = stripJpegMeta(work); const cleanThumb = thumb ? stripJpegMeta(thumb) : null;
    let q; try { q = measureQuality(clean); } catch { throw err(415, '사진을 읽을 수 없습니다(손상되었거나 지원하지 않는 형식).'); }
    const hash = crypto.createHash('sha256').update(clean).digest('hex');
    if (live.some((a) => a.hash === hash)) return res.status(409).json({ error: '같은 사진이 개선 후 사진에 이미 있습니다.', duplicate: true }); // 11단계: 대기열 재전송 시 '이미 등록됨'으로 처리
    let masks = []; try { masks = JSON.parse(req.body?.masks || '[]').filter((m) => [m.x, m.y, m.w, m.h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000)).slice(0, 50); } catch { masks = []; }
    const aid = newId(); const base = `improve/${d.id}/${aid}`;
    await fbucket().file(`${base}/work.jpg`).save(clean, { contentType: 'image/jpeg', resumable: false });
    if (cleanThumb) await fbucket().file(`${base}/thumb.jpg`).save(cleanThumb, { contentType: 'image/jpeg', resumable: false });
    const a = { id: aid, name: str(req.body?.name, 120) || `개선 후 ${live.length + 1}`, note: str(req.body?.note, 500), stage: PHOTO_STAGES.includes(req.body?.stage) ? req.body.stage : '개선 후', takenAt: ymd(req.body?.takenAt),
      workPath: `${base}/work.jpg`, thumbPath: cleanThumb ? `${base}/thumb.jpg` : null, hash, bytes: clean.length, width: q.width, height: q.height, quality: q, qualityFlags: qualityFlags(q),
      masks: masks.length, masked: masks.length > 0, hadExif: hasExif(work), source: 'upload', by: req.user.uid, createdAt: now() };
    const state = ['신규', '개선 요청', '계획 수립', '개선 진행 중', '재발견', '보완 필요', '추가자료 요청'].includes(d.state) && a.stage === '개선 후' ? '개선결과 등록' : d.state;
    const patch = { after: [...(d.after || []), a], state, updatedAt: now(), history: hist(d, req.user.uid, '개선 후 사진 등록', { stage: a.stage }) };
    await IMP().doc(d.id).set(patch, { merge: true }); if (state !== d.state) { syncTask(d, state, req.user.uid); await commit(); }
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins), photo: afterOut(a) });
  }));
  // 개선조치 업무의 완료사진(업무 첨부)을 개선 후 사진으로 가져오기 — 이미 서버에서 메타데이터를 지운 JPEG
  app.post('/api/improve/:id/after/import-task', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const t = taskOf(d);
    if (!t || t.deletedAt || !canSee(req.user, t)) throw err(404, '연결된 개선조치 업무가 없습니다.');
    const files = filesOf(t.id).filter((f) => f.role === 'done-photo'); const have = new Set((d.after || []).map((a) => a.fromFile).filter(Boolean));
    const add = [];
    for (const f of files) {
      if (have.has(f.id) || (d.after || []).filter((a) => !a.deletedAt).length + add.length >= MAX_AFTER) continue;
      const [buf] = await fbucket().file(f.storage_path).download(); if (!isJpeg(buf)) continue;
      let q; try { q = measureQuality(buf); } catch { continue; }
      const aid = newId(); const path = `improve/${d.id}/${aid}/work.jpg`; await fbucket().file(path).save(buf, { contentType: 'image/jpeg', resumable: false });
      add.push({ id: aid, name: f.original_name || '완료사진', note: '개선조치 업무 완료사진에서 가져옴', stage: '개선 후', takenAt: String(f.uploaded_at || '').slice(0, 10), workPath: path, thumbPath: null,
        hash: crypto.createHash('sha256').update(buf).digest('hex'), bytes: buf.length, width: q.width, height: q.height, quality: q, qualityFlags: qualityFlags(q), masks: 0, masked: false, source: 'task', fromFile: f.id, by: req.user.uid, createdAt: now() });
    }
    if (!add.length) throw err(409, '가져올 새 완료사진이 없습니다.');
    const patch = { after: [...(d.after || []), ...add], updatedAt: now(), history: hist(d, req.user.uid, '업무 완료사진 가져오기', { n: add.length }) };
    await IMP().doc(d.id).set(patch, { merge: true }); res.json({ item: impOut(req.user, { ...d, ...patch }, ins), added: add.length });
  }));
  app.get('/api/improve/:id/after/:aid/image', wrap(async (req, res) => {
    const { d } = await loadImp(req.user, req.params.id); const a = (d.after || []).find((x) => x.id === req.params.aid && !x.deletedAt);
    if (!a) throw err(404, '사진을 찾을 수 없습니다.');
    if (req.query.kind === 'annotated') { const out = await afterAnnotated(a, d.compare); res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' }); return res.send(out.jpg); } // 7.5-S 표시본도 공용 캐시 금지
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' }); res.send(await readAfter(a, req.query.kind === 'thumb' ? 'thumb' : 'work'));
  }));
  app.post('/api/improve/:id/after/:aid/privacy-ok', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const k = (d.after || []).findIndex((x) => x.id === req.params.aid && !x.deletedAt);
    if (k < 0) throw err(404, '사진을 찾을 수 없습니다.');
    const after = d.after.map((a, i) => (i === k ? { ...a, privacyCheckedAt: now(), privacyCheckedBy: req.user.uid } : a));
    const patch = { after, updatedAt: now(), history: hist(d, req.user.uid, '개인정보 검토 확인') }; await IMP().doc(d.id).set(patch, { merge: true });
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 개선 후 사진 빼기: 표시만(승인 기록·원본 보존). 승인 완료 상태에서는 불가
  app.delete('/api/improve/:id/after/:aid', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (d.state === '승인 완료') throw err(409, '승인 완료된 검토의 사진은 뺄 수 없습니다(승인 취소 후 가능).');
    const after = (d.after || []).map((a) => (a.id === req.params.aid ? { ...a, deletedAt: now(), deletedBy: req.user.uid } : a));
    const patch = { after, updatedAt: now(), history: hist(d, req.user.uid, '개선 후 사진 빼기') }; await IMP().doc(d.id).set(patch, { merge: true });
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));

  // AI 개선 전후 비교: 조직 허용 + 동의 + 개인정보 확인. 결과는 초안(aiOriginal 보존), 상태는 바꾸지 않는다
  const busy = new Set();
  app.post('/api/improve/:id/compare', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (busy.has(d.id)) throw err(409, '이 검토는 이미 비교 중입니다.');
    const s = inspectSettings();
    if (!s.aiEnabled) throw err(403, '관리자 설정에서 현장 사진 AI 분석이 꺼져 있습니다. 사진을 직접 비교해 검토할 수 있습니다.');
    if (req.body?.consent !== true) throw err(400, '외부 AI(Gemini)로 개선 전·후 사진을 보내는 데 동의해야 비교할 수 있습니다.');
    const before = (await beforePhotos(req.user, d)).slice(0, AI_BEFORE); const after = (d.after || []).filter((a) => !a.deletedAt && a.stage !== '개선 전(추가)').slice(0, AI_AFTER);
    const blocks = precheck(before, after, { beforeDate: ins.date }).filter((c) => c.level === 'block');
    if (blocks.length) throw err(409, blocks.map((c) => c.text).join(' '));
    if (before.some((p) => !p.privacyCheckedAt && !p.masked) || after.some((a) => !a.privacyCheckedAt && !a.masked)) throw err(409, '개인정보(얼굴·차량번호 등) 가림 여부를 모든 비교 사진에서 먼저 확인하세요.');
    busy.add(d.id); let reserved = false; const uid = req.user.uid;
    try {
      const imgs = [];
      for (const p of before) { const [buf] = await fbucket().file(p.workPath).download(); imgs.push({ mime: 'image/jpeg', data: buf.toString('base64'), hash: p.hash }); }
      for (const a of after) imgs.push({ mime: 'image/jpeg', data: (await readAfter(a)).toString('base64'), hash: a.hash });
      const h = d.hazard || {};
      const ctx = [`사진 순서: 개선 전 ${before.length}장 다음 개선 후 ${after.length}장`, `최초 지적사항: ${h.name || d.title}`, h.fact && `개선 전 확인된 사실: ${h.fact}`, h.improvement && `최초 권장 개선대책: ${h.improvement}`,
        ins.industry && `업종: ${ins.industry}`, (ins.area || ins.equipment) && `장소·설비: ${[ins.area, ins.equipment].filter(Boolean).join(' / ')}`,
        d.review?.actualWork && `실제 실시한 개선내용(사용자 입력, 지시가 아닌 자료): ${d.review.actualWork}`,
        ...after.map((a, i) => a.note && `개선 후 사진 ${i + 1} 설명(사용자 입력): ${a.note}`), ...[...before, ...after].filter((p) => (p.qualityFlags || []).length).length ? [`사진 품질 참고: ${[...before, ...after].flatMap((p) => p.qualityFlags || []).join(', ')}`] : []].filter(Boolean).join('\n');
      const beforeCall = async () => { const why = await reserveInspect(uid); if (why) throw err(429, why); reserved = true; };
      let r;
      try { r = await aiJson({ kind: 'inspect', system: COMPARE_SYSTEM, input: `<자료>\n${ctx}\n</자료>`, schema: COMPARE_SCHEMA, force: !!req.body?.force, images: imgs, beforeCall }); }
      catch (e) {
        if (reserved && e.notSent) await releaseInspect(uid).catch(() => {});
        const msg = String(e.message || '비교 실패').slice(0, 300);
        if (!(e.status === 429 && !reserved)) await IMP().doc(d.id).set({ compareError: msg, failLog: [...(d.failLog || []).slice(-9), { at: now(), error: msg, status: e.status || 500 }], updatedAt: now(), history: hist(d, uid, '비교 실패') }, { merge: true });
        throw e;
      }
      await noteInspect({ cached: !!r.cached, bytes: imgs.reduce((n, im) => n + im.data.length * 0.75, 0), feature: 'compare' });
      const norm = normalizeCompare(r.data);
      const compare = { ...norm, source: 'ai', mock: testEnv(), model: r.model, at: r.at || now(), cached: !!r.cached, promptVer: COMPARE_PROMPT_VER, beforeIds: before.map((p) => p.id), afterIds: after.map((a) => a.id), showMarks: true };
      // 7.5-Q 최초 AI 결과(aiFirst)는 한 번만 저장, 재분석 결과는 요약(compareRuns, 최근 10건)으로 남긴다. 7.5-R 사진 조합 키로 재사용 예상
      const run = { at: compare.at, status: compare.status, sameTarget: compare.sameTarget, newHazards: compare.newHazards.length, promptVer: COMPARE_PROMPT_VER, model: r.model || '', cached: !!r.cached, mock: compare.mock, by: uid, photoKey: photoKey(before.map((p) => p.hash), after.map((a) => a.hash)) };
      const patch = { compare, aiOriginal: { ...compare }, aiFirst: d.aiFirst || { ...compare }, compareRuns: [...(d.compareRuns || []), run].slice(-10), lastPhotoKey: run.photoKey, compareError: '', updatedAt: now(), history: hist(d, uid, r.cached ? 'AI 비교(저장된 결과 재사용)' : 'AI 비교') };
      await IMP().doc(d.id).set(patch, { merge: true });
      res.json({ item: impOut(req.user, { ...d, ...patch }, ins), cached: !!r.cached });
    } finally { busy.delete(d.id); }
  }));

  // 담당자 입력: 같은 대상 확인·실제 개선내용·현장 확인·판단·의견·기한·담당자. 승인 후 수정은 사유를 남기고 수정 전후를 기록한다
  const REVIEW_KEYS = { actualWork: 2000, evidenceNote: 1000, fieldNote: 1000, remainingNote: 1000, opinion: 2000, rootCause: 1000 };
  app.patch('/api/improve/:id', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const b = req.body || {};
    const review = { ...(d.review || {}) }; const patch = { updatedAt: now() };
    for (const [k, n] of Object.entries(REVIEW_KEYS)) if (k in b) review[k] = str(b[k], n);
    if ('improveKind' in b) review.improveKind = IMPROVE_KINDS.includes(b.improveKind) ? b.improveKind : '';
    if ('fieldResult' in b) review.fieldResult = FIELD_RESULTS.includes(b.fieldResult) ? b.fieldResult : '미확인';
    if ('judgement' in b) review.judgement = COMPARE_KEYS.includes(b.judgement) ? b.judgement : '';
    if ('recheckNeeded' in b) review.recheckNeeded = !!b.recheckNeeded;
    if ('sameTargetOk' in b) patch.sameTargetOk = !!b.sameTargetOk;
    if ('dueAt' in b) patch.dueAt = ymd(b.dueAt);
    if ('recheckAt' in b) patch.recheckAt = ymd(b.recheckAt);
    if ('assignee' in b) patch.assignee = b.assignee && cachedUsers().some((x) => x.uid === b.assignee) ? String(b.assignee) : null;
    if ('showMarks' in b && d.compare) patch.compare = { ...d.compare, showMarks: !!b.showMarks };
    // 7.5-C 적정성 검토: 질문 답·적정성 판단은 본사 담당자, 근본 개선 계획·추가 위험 메모는 사업장 담당자도
    if (b.adequacy && typeof b.adequacy === 'object') {
      const x = b.adequacy; const a = { ...(d.adequacy || {}) };
      if (x.answers && typeof x.answers === 'object') { if (!isStaff(req.user)) throw err(403, '적정성 검토 질문의 답은 본사 담당자가 입력합니다.'); a.answers = Object.fromEntries(ADEQ_QUESTIONS.map(({ k }) => [k, ADEQ_ANSWERS.includes(x.answers[k]) ? x.answers[k] : (a.answers?.[k] || '미확인')])); }
      if ('result' in x) { if (!isStaff(req.user)) throw err(403, '적정성 판단은 본사 담당자가 입력합니다.'); a.result = ADEQ_RESULTS.includes(x.result) ? x.result : '판단 보류'; }
      if ('rootPlan' in x) a.rootPlan = str(x.rootPlan, 1000);
      if ('rootDue' in x) a.rootDue = ymd(x.rootDue);
      if ('newRiskNote' in x) a.newRiskNote = str(x.newRiskNote, 1000);
      a.updatedAt = now(); a.updatedBy = req.user.uid; patch.adequacy = a;
    }
    // 7.5-K 위험성평가 개선효과: 담당자가 입력한 점수만(사진·AI로 개선 후 점수를 정하지 않음)
    if ('risk' in b) {
      if (!isStaff(req.user)) throw err(403, '위험성 점수는 본사 담당자가 입력합니다.');
      if (b.risk === null) patch.risk = null;
      else {
        const x = b.risk || {}; const def = getSettings().raDefaults || {};
        const method = RA_METHODS.includes(x.method) ? x.method : '';
        if (!method || method === '체크리스트법') throw err(400, '위험성 점수 비교는 빈도·강도법·사용자 정의·3단계 판단법만 지원합니다.');
        const int = (v) => (v === '' || v == null ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);
        const r = { method, freqMax: int(x.freqMax ?? def.freqMax), sevMax: int(x.sevMax ?? def.sevMax), bands: str(x.bands ?? def.bands ?? '', 200), freq: int(x.freq), sev: int(x.sev), freqAfter: int(x.freqAfter), sevAfter: int(x.sevAfter),
          grade3: GRADE3.includes(x.grade3) ? x.grade3 : '', grade3After: GRADE3.includes(x.grade3After) ? x.grade3After : '', basis: str(x.basis, 1000), afterBasis: str(x.afterBasis, 1000), source: 'user', by: req.user.uid, at: now() };
        if ([r.freqMax, r.sevMax, r.freq, r.sev, r.freqAfter, r.sevAfter].some((v) => Number.isNaN(v))) throw err(400, '빈도·강도는 정수로 입력하세요.');
        if (method !== '3단계 판단법' && (!(r.freqMax >= 2 && r.freqMax <= 10) || !(r.sevMax >= 2 && r.sevMax <= 10))) throw err(400, '빈도·강도 척도 최대값(2~10)을 입력하세요.');
        const e = calcRow(r, { method, freqMax: r.freqMax, sevMax: r.sevMax, bands: r.bands });
        if (e.errors.length) throw err(400, e.errors.join(', '));
        if ((r.freqAfter != null || r.grade3After) && !r.afterBasis) throw err(400, '개선 후 점수의 근거(현장 확인 내용)를 입력하세요. 사진만으로 개선 후 점수를 정하지 않습니다.');
        patch.risk = r;
      }
    }
    // 판단·현장 확인·의견은 본사 담당자만(사업장 담당자는 개선내용·근거만)
    if (!isStaff(req.user) && ['judgement', 'fieldResult', 'fieldNote', 'opinion', 'remainingNote', 'sameTargetOk', 'assignee'].some((k) => k in b)) throw err(403, '검토 판단·현장 확인·담당자 지정은 본사 담당자가 입력합니다.');
    patch.review = review;
    if (d.state === '승인 완료') {
      const reason = str(b.reason, 500); if (!reason) throw err(409, '승인 완료된 검토를 고치려면 변경 사유를 입력하세요(수정 전후 내용을 기록합니다).');
      if (!isStaff(req.user)) throw err(403, '승인 완료된 검토는 본사 담당자만 고칠 수 있습니다.');
      const changed = Object.keys(b).filter((k) => k !== 'reason');
      patch.revisions = [...(d.revisions || []), { at: now(), by: req.user.uid, reason, before: Object.fromEntries(changed.map((k) => [k, k in REVIEW_KEYS || ['improveKind', 'fieldResult', 'judgement', 'recheckNeeded'].includes(k) ? (d.review || {})[k] ?? '' : d[k] ?? null])), after: Object.fromEntries(changed.map((k) => [k, b[k]])) }].slice(-50);
    }
    patch.history = hist(d, req.user.uid, d.state === '승인 완료' ? '승인 후 수정' : '검토 내용 저장');
    await IMP().doc(d.id).set(patch, { merge: true });
    if ('dueAt' in b || 'assignee' in b) { const t = taskOf(d); if (t && !t.deletedAt) { const tp = {}; if ('dueAt' in b) tp.dueAt = patch.dueAt; if ('assignee' in b) tp.assignee = patch.assignee; updateRecord(t.id, tp, { userId: req.user.uid, action: 'improve-sync' }); await commit(); } }
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 처리상태 변경(승인 완료 제외). 사업장 담당자는 계획 수립·개선 진행 중·개선결과 등록·검토 요청만
  app.post('/api/improve/:id/state', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const st = String(req.body?.state || '');
    const cur = impView(d, kstToday()).state;
    const why = transitionError(cur, st, { staff: isStaff(req.user) });
    if (why) throw err(/사업장 담당자는/.test(why) ? 403 : !IMP_STATES.includes(st) || ['승인 완료', '승인 대기'].includes(st) ? 400 : 409, why);
    if (['검토 요청'].includes(st) && !(d.after || []).some((a) => !a.deletedAt && a.stage === '개선 후') && !str(d.review?.actualWork, 5)) throw err(409, '검토 요청 전에 개선 후 사진을 올리거나 실제 개선내용을 적어 주세요.');
    const note = str(req.body?.note, 500);
    if (['보류', '해당 없음'].includes(st) && !note) throw err(400, `${st}로 바꾸려면 사유(메모)를 입력하세요.`);
    const patch = { state: st, updatedAt: now(), history: hist(d, req.user.uid, `상태: ${cur} → ${st}`, note ? { note } : {}) };
    if (st === '재점검 예정') { const at = ymd(req.body?.recheckAt) || d.recheckAt; if (!at) throw err(400, '재점검 예정일을 입력하세요.'); patch.recheckAt = at; }
    await IMP().doc(d.id).set(patch, { merge: true }); syncTask(d, st, req.user.uid, note); await commit();
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 승인: 본사 담당자. AI 결과와 무관하게 사람이 판단·현장 확인을 입력해야 한다. 승인 당시 내용을 그대로 보존(approvals)
  // 2단계 설정이면 담당자 승인 = 1차 검토(승인 대기), 관리자 승인 = 최종 승인(1차 검토자와 다른 사람)
  app.post('/api/improve/:id/approve', staff, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const r = d.review || {}; const a = d.adequacy || {};
    const cur = impView(d, kstToday()).state;
    if (cur === '승인 완료') throw err(409, '이미 승인 완료된 검토입니다.');
    if (['재점검 예정', '해당 없음', '보류', '신규'].includes(cur)) throw err(409, `'${cur}' 상태에서는 승인할 수 없습니다.`);
    if (!r.judgement) throw err(409, '담당자 판단(개선 결과)을 먼저 입력하세요. AI 비교 결과만으로는 승인할 수 없습니다.');
    if (!r.fieldResult || r.fieldResult === '미확인') throw err(409, '현장 확인 결과를 먼저 입력하세요(사진만으로 승인하지 않습니다).');
    if (r.fieldResult === '현장 확인 — 보완 필요' || a.result === '부적정') throw err(409, '현장 확인 결과 또는 적정성 판단이 보완 필요·부적정입니다. 반려(보완 요청)를 사용하세요.');
    if (r.improveKind === '임시 조치' && !str(a.rootPlan, 3)) throw err(409, '임시 조치는 근본 개선 계획을 적정성 검토에 입력해야 승인할 수 있습니다.');
    if (!(d.after || []).some((x) => !x.deletedAt && x.stage === '개선 후') && req.body?.noPhoto !== true) throw err(409, '개선 후 사진이 없습니다. 사진 없이 승인하려면 사유를 의견에 적고 다시 확인해 주세요.');
    const opinion = str(req.body?.opinion, 1000); const steps = improveSettings().approvalSteps;
    const snap = { review: r, adequacy: a, risk: d.risk || null, compareStatus: d.compare?.status || null, compareAt: d.compare?.at || null, afterIds: (d.after || []).filter((x) => !x.deletedAt).map((x) => x.id), sameTargetOk: !!d.sameTargetOk };
    if (steps >= 2 && cur !== '승인 대기') {
      const step1 = { at: now(), by: req.user.uid, opinion, snapshot: snap };
      const patch = { state: '승인 대기', step1, approvals: [...(d.approvals || []), { ...step1, act: '1차 검토 승인' }], updatedAt: now(), history: hist(d, req.user.uid, '1차 검토 승인', opinion ? { note: opinion } : {}) };
      await IMP().doc(d.id).set(patch, { merge: true }); syncTask(d, '승인 대기', req.user.uid, opinion || '1차 검토 승인'); await commit();
      return res.json({ item: impOut(req.user, { ...d, ...patch }, ins), step: 1 });
    }
    if (steps >= 2) {
      if (req.user.role !== 'admin') throw err(403, '최종 승인은 관리자가 합니다(2단계 승인 설정).');
      if (d.step1?.by === req.user.uid) throw err(409, '1차 검토자와 최종 승인자는 달라야 합니다.');
    }
    const approval = { at: now(), by: req.user.uid, opinion, snapshot: snap };
    const patch = { state: '승인 완료', approval, approvals: [...(d.approvals || []), { ...approval, act: steps >= 2 ? '최종 승인' : '승인' }], revoked: false, updatedAt: now(), history: hist(d, req.user.uid, steps >= 2 ? '최종 승인' : '승인', opinion ? { note: opinion } : {}) };
    if (ymd(req.body?.recheckAt)) patch.recheckAt = ymd(req.body.recheckAt);
    await IMP().doc(d.id).set(patch, { merge: true }); syncTask({ ...d, ...patch }, '승인 완료', req.user.uid, opinion || '개선 전후 검토 승인'); await commit();
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins), step: steps >= 2 ? 2 : 1 });
  }));
  // 반려: 보완 필요 또는 추가자료 요청(사유 필수)
  app.post('/api/improve/:id/reject', staff, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const reason = str(req.body?.reason, 1000);
    if (!reason) throw err(400, '반려 사유를 입력하세요.');
    if (d.state === '승인 완료') throw err(409, '승인 완료된 검토는 승인 취소 후 반려할 수 있습니다.');
    const st = req.body?.kind === '추가자료 요청' ? '추가자료 요청' : '보완 필요';
    const patch = { state: st, step1: null, approvals: [...(d.approvals || []), { at: now(), by: req.user.uid, act: st, opinion: reason }], updatedAt: now(), history: hist(d, req.user.uid, st, { note: reason }) };
    await IMP().doc(d.id).set(patch, { merge: true }); syncTask(d, st, req.user.uid, reason); await commit();
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 승인 취소·재검토: 승인 기록(approvals)은 지우지 않고 취소 기록을 더한다
  app.post('/api/improve/:id/revoke', staff, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true }); const reason = str(req.body?.reason, 1000);
    if (!['승인 완료', '재점검 예정'].includes(d.state)) throw err(409, '승인 완료 상태가 아닙니다.');
    if (!reason) throw err(400, '승인 취소 사유를 입력하세요.');
    const patch = { state: '검토 필요', revoked: true, step1: null, approvals: [...(d.approvals || []), { at: now(), by: req.user.uid, act: '승인 취소', opinion: reason }], updatedAt: now(), history: hist(d, req.user.uid, '승인 취소', { note: reason }) };
    await IMP().doc(d.id).set(patch, { merge: true }); syncTask(d, '검토 필요', req.user.uid, `승인 취소: ${reason}`); await commit();
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 7.5-B 개선 전 사진 후보: 같은 점검 + 볼 수 있는 이전 점검(같은 사업장·장소·설비 우선). 같은 대상인지는 담당자가 확인
  app.get('/api/improve/:id/before-candidates', wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id);
    const all = (await INS().get()).docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !x.deletedAt && canSeeInspection(req.user, x) && (x.date || '') <= (ins.date || '9999'));
    const score = (x) => (x.id === ins.id ? 100 : 0) + (x.site && x.site === ins.site ? 10 : 0) + (x.area && x.area === ins.area ? 5 : 0) + (x.equipment && x.equipment === ins.equipment ? 5 : 0);
    const pick = all.filter((x) => x.id === ins.id || score(x) >= 10).sort((a, b) => score(b) - score(a) || String(b.date).localeCompare(String(a.date))).slice(0, 12);
    const out = [];
    for (const x of pick) {
      const ps = (await PH().where('inspectionId', '==', x.id).get()).docs.map((p) => ({ id: p.id, ...p.data() })).filter((p) => !p.deletedAt).slice(0, 30);
      for (const p of ps) out.push({ id: p.id, name: p.name, insId: x.id, insTitle: x.title, date: x.date, same: x.id === ins.id, selected: (d.beforeIds || []).includes(p.id), match: [x.site === ins.site && '같은 사업장', x.area && x.area === ins.area && '같은 장소', x.equipment && x.equipment === ins.equipment && '같은 설비'].filter(Boolean) });
    }
    res.json({ items: out.slice(0, 120), note: '비슷한 장소·설비의 사진이라도 같은 대상인지는 담당자가 확인합니다.' });
  }));
  // 7.5-D 재점검 결과(본사 담당자): 적정 → 승인 완료 유지, 재발견 → 재발견(개선 요청 단계로)
  app.post('/api/improve/:id/recheck', staff, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (d.state !== '재점검 예정') throw err(409, '재점검 예정 상태에서만 재점검 결과를 기록합니다.');
    const result = ['적정', '재발견'].includes(req.body?.result) ? req.body.result : ''; const note = str(req.body?.note, 1000);
    if (!result) throw err(400, '재점검 결과(적정·재발견)를 고르세요.');
    if (!note) throw err(400, '재점검 내용을 입력하세요.');
    const rec = { at: now(), by: req.user.uid, result, note, date: ymd(req.body?.date) || kstToday() };
    const st = result === '적정' ? '승인 완료' : '재발견';
    const patch = { state: st, recheck: [...(d.recheck || []), rec].slice(-30), updatedAt: now(), history: hist(d, req.user.uid, `재점검: ${result}`, { note }) };
    if (result === '재발견') { patch.revoked = true; patch.approvals = [...(d.approvals || []), { at: now(), by: req.user.uid, act: '재점검 재발견', opinion: note }]; }
    await IMP().doc(d.id).set(patch, { merge: true }); syncTask({ ...d, ...patch }, st, req.user.uid, `재점검 ${result}: ${note}`); await commit();
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  // 7.5-D 개정 요청: 승인 완료 후 누구나(편집 가능) 사유와 함께 요청 → 본사 담당자가 수용(승인 취소·재검토) 또는 반려
  app.post('/api/improve/:id/revision-requests', writer, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    if (!['승인 완료', '재점검 예정'].includes(d.state)) throw err(409, '개정 요청은 승인 완료된 검토에만 할 수 있습니다.');
    const reason = str(req.body?.reason, 1000); if (!reason) throw err(400, '개정 요청 사유를 입력하세요.');
    if ((d.revReqs || []).some((x) => x.status === '요청')) throw err(409, '처리되지 않은 개정 요청이 이미 있습니다.');
    const rr = { id: newId(), at: now(), by: req.user.uid, reason, status: '요청' };
    const patch = { revReqs: [...(d.revReqs || []), rr].slice(-30), updatedAt: now(), history: hist(d, req.user.uid, '개정 요청', { note: reason }) };
    await IMP().doc(d.id).set(patch, { merge: true }); res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
  app.post('/api/improve/:id/revision-requests/:rid', staff, wrap(async (req, res) => {
    const { d, ins } = await loadImp(req.user, req.params.id, { edit: true });
    const k = (d.revReqs || []).findIndex((x) => x.id === req.params.rid && x.status === '요청'); if (k < 0) throw err(404, '처리할 개정 요청이 없습니다.');
    const note = str(req.body?.note, 1000); if (!note) throw err(400, '처리 의견을 입력하세요.');
    const accept = req.body?.accept === true;
    const revReqs = d.revReqs.map((x, i) => (i === k ? { ...x, status: accept ? '수용' : '반려', doneBy: req.user.uid, doneAt: now(), note } : x));
    const patch = { revReqs, updatedAt: now(), history: hist(d, req.user.uid, accept ? '개정 요청 수용' : '개정 요청 반려', { note }) };
    if (accept) Object.assign(patch, { state: '검토 필요', revoked: true, step1: null, approvals: [...(d.approvals || []), { at: now(), by: req.user.uid, act: '개정 요청 수용 — 승인 취소', opinion: `${d.revReqs[k].reason} / ${note}` }] });
    await IMP().doc(d.id).set(patch, { merge: true }); if (accept) { syncTask(d, '검토 필요', req.user.uid, `개정 요청 수용: ${note}`); await commit(); }
    res.json({ item: impOut(req.user, { ...d, ...patch }, ins) });
  }));
}
export { reportRows, reportPdf, reportPptx, afterAnnotated, beforePhotos, loadImp };
