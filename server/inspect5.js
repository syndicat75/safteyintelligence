// 7단계 5차 — 현장사진 교육·홍보 연계(7-N)와 아차사고·양호사례(7-O)
// AI를 부르지 않는다. 교육자료는 점검 기록(위험요인·담당자가 연결한 근거)에서만 문장을 가져온다.
// 원칙: 사진은 가림 처리본만 사용. 외부 공개·다른 회원 공유는 관리자 승인 후. AI가 찾은 위험요인을 유일한 정답으로 두지 않는다.
//       사진만으로 아차사고 발생을 단정하지 않는다(등록자 설명 필수). 양호사례는 담당자가 확정한 것만 우수사례.
import { fdb } from './firebase.js';
import { allRecords, getRecord, createRecord, updateRecord, commit, now } from './store.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { kstToday } from '../shared/schema.js';
import { HAZARD_ITEMS, newHid } from '../shared/inspect.js';
import { reviewMark, evidenceOut } from '../shared/inspect4.js';
import {
  EDU_KINDS, EDU_PPT_TARGET, EDU_MAX_PHOTOS, EDU_NOTICE, INTERNAL_MARK, PRIVACY_NOTE, SHARE_STATES, eduHazards, isReviewedPhoto, buildQuiz, matchPicks, cleanPicks,
  CASE_TYPES, NEARMISS_STATES, GOODCASE_STATES, CASE_NOTICE, priorityLabel,
} from '../shared/inspect5.js';
import { loadIns, loadPhoto, INS, PH, annotated, libs, err, str, canEdit, canSeeInspection, refreshCounts } from './inspect.js';
import { esc, userName, siteName, send, photosOf, ensureHids, actionTasks, actionOut, pdfKit, boxText, fitBox, htmlDoc, ul, dataUri, xlsxOf, tableHtml } from './inspect4.js';
import { drawLine } from './ppt.js';

const FINDS = () => fdb().collection('inspect_finds');
const F = 'Noto Sans KR';

// ───────── 공통: 교육 대상 사진·위험요인·근거 ─────────
async function eduSet(u, ins, pick) {
  const want = new Set(String(pick || '').split(',').filter(Boolean));
  let photos = (await photosOf(ins)).filter((p) => p.state !== '개인정보 검토' && eduHazards(p).length && (!want.size || want.has(p.id)));
  photos = await Promise.all(photos.slice(0, EDU_MAX_PHOTOS).map(ensureHids));
  if (!photos.length) throw err(409, '교육자료에 넣을 사진이 없습니다(개인정보 확인을 마치고 위험요인이 기록된 사진만 사용합니다).');
  const items = photos.flatMap((ph, i) => eduHazards(ph).map((h) => ({ ...h, photoNo: i + 1, photoId: ph.id, reviewed: isReviewedPhoto(ph) })));
  // 담당자가 근거로 연결한 등록 자료만(후보는 쓰지 않는다)
  const refIds = [...new Set(items.flatMap((h) => h.refs || []))];
  const refs = refIds.map((id) => getRecord(id)).filter((r) => r && !r.deletedAt && canSee(u, r));
  const incidents = refs.filter((r) => r.type === 'incident').map((r) => evidenceOut(r));
  return { photos, items, refs, incidents };
}
function audienceOf(ins, q) {
  const external = q.audience === 'external';
  if (external && ins.share?.state !== '승인') throw err(409, '외부 공개용 자료는 관리자 승인 후에 만들 수 있습니다(공유 승인 요청을 먼저 하세요).');
  return { external, mark: external ? `외부 공개 승인(${ins.share.approvedAt?.slice(0, 10) || ''}) — 사업장명·작성자 정보 제외본` : INTERNAL_MARK };
}
const uniq = (arr) => [...new Set(arr.map((x) => String(x || '').trim()).filter(Boolean))];
const rulesOf = (items) => uniq(items.map((h) => h.improvement)).slice(0, 8);
const checksOf = (items) => uniq(items.flatMap((h) => h.fieldChecks || [])).slice(0, 10);
const scenariosOf = (items) => uniq(items.map((h) => [h.accidentType && `[${h.accidentType}]`, h.scenario || h.name].filter(Boolean).join(' '))).slice(0, 8);
const COMMON_RULE = '위험을 발견하면 작업을 멈추고 관리감독자에게 바로 알린다(공통 원칙).';
const placeOf = (ins, ext) => [ext ? '' : siteName(ins.site), ins.area, ins.equipment].filter(Boolean).join(' / ') || '-';

// ───────── 7-N 교육 PPT(근로자·관리감독자·특별교육 참고·TBM) ─────────
async function eduPptx(kind, ins, set, images, clean, aud, actions) {
  const P = libs().pptxgen; const p = new P(); p.layout = 'LAYOUT_16x9'; const label = EDU_KINDS[kind].label; p.title = `${ins.title} ${label}`;
  const { photos, items, incidents } = set;
  const foot = (s) => s.addText(`${aud.mark} · ${PRIVACY_NOTE}`, { x: 0.3, y: 5.3, w: 9.4, h: 0.28, fontFace: F, fontSize: 7.5, color: '8A5A00' });
  const title = (s, t, step) => { s.addText(step ? `${step}. ${t}` : t, { x: 0.3, y: 0.15, w: 9.4, h: 0.5, fontFace: F, fontSize: 18, bold: true, color: '0F2A5C' }); foot(s); };
  const bullets = (s, rows, o = {}) => s.addText((rows.length ? rows : ['-']).slice(0, o.max || 9).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: 0.4, y: 0.8, w: o.w || 9.2, h: 4.4, fontFace: F, fontSize: o.size || 14, color: '1D2939', valign: 'top', fit: 'shrink', paraSpaceAfter: 6 });
  const img = (s, im, box = { x: 0.3, y: 0.8, w: 6, h: 4.4 }) => { if (!im) return; const f = fitBox(im.size.w, im.size.h, box.w, box.h); s.addImage({ data: `image/jpeg;base64,${im.jpg.toString('base64')}`, x: box.x + (box.w - f.w) / 2, y: box.y, w: f.w, h: f.h }); };
  const step = (n) => (kind === 'tbm' ? null : n);
  let s = p.addSlide(); s.background = { color: '0F2A5C' };
  s.addText(label, { x: 0.6, y: 1.3, w: 8.8, h: 0.8, fontFace: F, fontSize: 30, bold: true, color: 'FFFFFF' });
  s.addText(`${ins.title}\n${ins.date} · ${placeOf(ins, aud.external)}${EDU_PPT_TARGET[kind] ? `\n교육 구분: ${EDU_PPT_TARGET[kind]}` : ''}`, { x: 0.6, y: 2.2, w: 8.8, h: 1.3, fontFace: F, fontSize: 15, color: 'DCE6F5' });
  s.addText([EDU_NOTICE, kind === 'special' ? '법정 특별교육의 시간·내용 충족 여부는 담당자가 확인합니다(참고자료).' : '', aud.mark].filter(Boolean).join('\n'), { x: 0.6, y: 4.2, w: 8.8, h: 1, fontFace: F, fontSize: 9, color: 'F5C26B', valign: 'top' });
  if (kind !== 'tbm') { s = p.addSlide(); title(s, '교육 순서'); s.addText(EDU_STEPS_FOR(kind).map((t, i) => ({ text: `${i + 1}. ${t}`, options: { breakLine: true } })), { x: 0.5, y: 0.8, w: 9, h: 4.4, fontFace: F, fontSize: 14, color: '1D2939', valign: 'top', paraSpaceAfter: 4 }); }
  // 1·2 오늘의 현장사진 + 위험요인 찾기(표시 없는 사진)
  photos.forEach((ph, i) => {
    s = p.addSlide(); title(s, `오늘의 현장사진 ${i + 1}${ph.name ? ` — ${ph.name}` : ''}`, step(1)); img(s, clean[i], { x: 0.3, y: 0.8, w: 6.2, h: 4.4 });
    s.addText(['사진 속 위험요인을 찾아보세요.', '', '· 어디가 위험해 보이나요?', '· 어떤 사고가 날 수 있을까요?', '· 우리 작업장에도 같은 곳이 있나요?'].join('\n'), { x: 6.7, y: 0.9, w: 3, h: 3.5, fontFace: F, fontSize: 13, color: '1D2939', valign: 'top' });
  });
  if (kind !== 'tbm') { s = p.addSlide(); title(s, '근로자 의견 나누기', 3); bullets(s, ['찾은 위험요인(참여자 발표 — 현장에서 기록)', '', '실제 작업에서 겪은 비슷한 상황', '', '바꾸면 좋을 점'], { size: 15 }); }
  // 4 위험요인 위치 공개(표시본)
  photos.forEach((ph, i) => {
    s = p.addSlide(); title(s, `위험요인 위치 공개 — 사진 ${i + 1}`, step(4)); img(s, images[i], { x: 0.3, y: 0.8, w: 5.6, h: 4.3 });
    s.addText(eduHazards(ph).slice(0, 7).map((h) => ({ text: `${h.no}. [${priorityLabel(h.priority)}] ${h.name}`, options: { breakLine: true } })), { x: 6.1, y: 0.8, w: 3.6, h: 3.8, fontFace: F, fontSize: 11, color: '1D2939', valign: 'top', fit: 'shrink' });
    s.addText(`${reviewMark(ph)}${isReviewedPhoto(ph) ? '' : ' — 정답이 아니라 검토 전 후보입니다'}`, { x: 6.1, y: 4.7, w: 3.6, h: 0.4, fontFace: F, fontSize: 9, color: isReviewedPhoto(ph) ? '1A7F37' : 'B54708' });
  });
  if (kind !== 'tbm') {
    s = p.addSlide(); title(s, '예상 사고상황', 5); bullets(s, scenariosOf(items));
    s = p.addSlide(); title(s, '관련 사고사례', 6);
    if (incidents.length) bullets(s, incidents.slice(0, 5).map((e) => `${e.code} ${e.title}${e.occurredAt ? ` (${e.occurredAt})` : ''}${e.accidentType ? ` · ${e.accidentType}` : ''}${e.cause ? ` — 원인: ${e.cause}` : ''}`), { size: 12 });
    else bullets(s, ['담당자가 연결한 사고사례가 없습니다(사고사례를 임의로 만들지 않습니다).'], { size: 13 });
  }
  s = p.addSlide(); title(s, '필요한 현장 확인사항', step(7)); bullets(s, checksOf(items).length ? checksOf(items) : ['현장에서 확인할 사항을 담당자가 적어 주세요.']);
  if (kind !== 'tbm') { s = p.addSlide(); title(s, '개선방향', 8); bullets(s, items.filter((h) => h.improvement).slice(0, 8).map((h) => `사진 ${h.photoNo}-${h.no} ${h.name} → ${h.improvement}`), { size: 12 }); }
  s = p.addSlide(); title(s, '핵심 안전수칙', step(9)); bullets(s, [...rulesOf(items).slice(0, 6), COMMON_RULE]);
  if (kind === 'manager') {
    s = p.addSlide(); title(s, '관리감독자 확인사항');
    bullets(s, ['작업 전 위 현장 확인사항을 직접 확인', '개선조치 담당자·기한 확인(아래 현황)', '근로자 의견 중 반영할 사항 정리', '보완이 끝날 때까지의 임시 조치 확인'], { size: 13, max: 5 });
    s = p.addSlide(); title(s, '개선조치 현황(점검 등록분)');
    if (actions.length) s.addTable([['번호', '조치 내용', '담당', '기한', '상태'].map((t) => ({ text: t, options: { bold: true, fill: { color: 'EEF2F8' } } })), ...actions.slice(0, 10).map((a) => [a.inspectNo, a.title.replace(/^\[현장점검\]\s*/, ''), aud.external ? '-' : a.assigneeName || '-', a.dueAt || '-', a.state])], { x: 0.3, y: 0.8, w: 9.4, colW: [1.5, 4.1, 1.3, 1.2, 1.3], fontFace: F, fontSize: 9, border: { type: 'solid', color: 'CFD4DC', pt: 0.5 } });
    else bullets(s, ['등록된 개선조치가 없습니다.']);
  }
  if (kind === 'tbm') {
    s = p.addSlide(); title(s, '오늘 작업 전 확인(현장 작성)');
    s.addTable([['확인 항목', '확인', '비고'].map((t) => ({ text: t, options: { bold: true, fill: { color: 'EEF2F8' } } })), ...checksOf(items).slice(0, 7).map((c) => [c, '', '']), ['참석자·서명은 현장에서 직접 기록합니다(시스템이 작성하지 않음)', '', '']], { x: 0.3, y: 0.8, w: 9.4, colW: [6.4, 1, 2], fontFace: F, fontSize: 11, border: { type: 'solid', color: 'CFD4DC', pt: 0.5 } });
  } else {
    const quiz = buildQuiz(items, ins.id).slice(0, 5);
    s = p.addSlide(); title(s, '교육내용 확인문제', 10);
    s.addText(quiz.map((q, i) => ({ text: `${i + 1}. ${q.q}\n   ${q.options.map((o, k) => `${k + 1}) ${o}`).join('   ')}`, options: { breakLine: true, paraSpaceAfter: 6 } })), { x: 0.4, y: 0.8, w: 9.2, h: 4.4, fontFace: F, fontSize: 11, color: '1D2939', valign: 'top', fit: 'shrink' });
    s = p.addSlide(); title(s, '확인문제 정답·해설');
    bullets(s, quiz.map((q, i) => `${i + 1}. 정답 ${q.answer}) ${q.options[q.answer - 1]} — ${q.explain}`), { size: 11 });
  }
  return Buffer.from(await p.write({ outputType: 'nodebuffer' }));
}
const EDU_STEPS_FOR = (kind) => {
  const base = ['오늘의 현장사진', '사진 속 위험요인 찾기', '근로자 의견 나누기', '위험요인 위치 공개', '예상 사고상황', '관련 사고사례', '필요한 현장 확인사항', '개선방향', '핵심 안전수칙', '교육내용 확인문제'];
  return kind === 'manager' ? [...base.slice(0, 9), '관리감독자 확인사항·개선조치 현황', base[9]] : base;
};

// ───────── 1페이지 교육자료·TBM 1쪽·안전수칙 안내문(PDF) ─────────
async function onePagePdf(kind, ins, set, images, aud) {
  const { pdf, rgb, reg, bold } = await pdfKit(); const A4 = [595.28, 841.89]; const M = 36; const page = pdf.addPage(A4); const W = A4[0] - 2 * M;
  const navy = rgb(0.06, 0.16, 0.36); const ink = rgb(0.11, 0.16, 0.22); const warn = rgb(0.54, 0.35, 0);
  const label = kind === 'rules' ? '안전수칙 안내문' : kind === 'tbm' ? 'TBM 자료' : '1페이지 안전교육자료';
  page.drawRectangle({ x: 0, y: A4[1] - 64, width: A4[0], height: 64, color: navy });
  drawLine(page, label, M, A4[1] - 40, 20, bold, rgb(1, 1, 1));
  drawLine(page, `${ins.title} · ${ins.date} · ${placeOf(ins, aud.external)}`.slice(0, 70), M, A4[1] - 58, 9, reg, rgb(0.86, 0.9, 0.96));
  let y = A4[1] - 80;
  const head = (t) => { drawLine(page, t, M, y - 12, 12, bold, navy); y -= 18; };
  const list = (rows, h, size = 10) => { const r = boxText(page, reg, (rows.length ? rows : ['-']).map((t, i) => `${i + 1}. ${t}`), { x: M + 4, y, w: W - 8, h: Math.max(12, Math.min(h, y - M - 52)), size, color: ink, gap: 3 }); y -= Math.min(h, r.used) + 8; };
  if (kind !== 'rules') {
    const im = images[0]; if (im) { const f = fitBox(im.size.w, im.size.h, W, 250); page.drawImage(await pdf.embedJpg(im.jpg), { x: M + (W - f.w) / 2, y: y - f.h, width: f.w, height: f.h }); y -= f.h + 4; }
    drawLine(page, `사진 1 — ${reviewMark(set.photos[0])}`, M, y - 9, 8, reg, warn); y -= 16;
    head('사진 속 위험요인'); list(eduHazards(set.photos[0]).map((h) => `${h.name}${h.accidentType ? ` (${h.accidentType})` : ''}`), 90);
    if (set.photos.length > 1) { drawLine(page, `그 밖의 사진 ${set.photos.length - 1}장의 위험요인 ${set.items.length - eduHazards(set.photos[0]).length}건은 교육 PPT·결과보고서 참고`, M, y - 9, 8, reg, warn); y -= 16; }
  } else {
    head('이 작업장에서 지킬 안전수칙'); list([...rulesOf(set.items), COMMON_RULE], 330, 12);
  }
  head(kind === 'rules' ? '작업 전 확인' : '핵심 안전수칙'); list(kind === 'rules' ? checksOf(set.items) : [...rulesOf(set.items).slice(0, 5), COMMON_RULE], kind === 'rules' ? 180 : 110);
  if (kind !== 'rules') { head('현장 확인사항'); list(checksOf(set.items).slice(0, 6), 90); }
  if (kind === 'tbm') { head('참석자 확인(현장 작성)'); page.drawRectangle({ x: M, y: Math.max(M + 30, y - 60), width: W, height: Math.min(60, y - M - 50), borderColor: rgb(0.7, 0.72, 0.76), borderWidth: 0.8 }); }
  boxText(page, reg, [kind === 'rules' ? '담당자가 확인한 뒤 게시합니다. ' + EDU_NOTICE : EDU_NOTICE, `${aud.mark} ${PRIVACY_NOTE}`], { x: M, y: M + 44, w: W, h: 44, size: 7.5, color: warn });
  return Buffer.from(await pdf.save());
}
function onePageHtml(kind, ins, set, images, aud) {
  const label = EDU_KINDS[kind].label; const ph = set.photos[0];
  const body = `<h1>${esc(label)}</h1><div class="muted">${esc(ins.title)} · ${esc(ins.date)} · ${esc(placeOf(ins, aud.external))}</div><p class="note">${esc(EDU_NOTICE)}<br>${esc(aud.mark)} ${esc(PRIVACY_NOTE)}</p>
${kind === 'rules' ? `<h2>이 작업장에서 지킬 안전수칙</h2><ol>${[...rulesOf(set.items), COMMON_RULE].map((r) => `<li>${esc(r)}</li>`).join('')}</ol><h2>작업 전 확인</h2>${ul(checksOf(set.items))}`
    : `${images[0] ? `<img src="${dataUri(images[0])}" style="width:100%;max-height:60vh;object-fit:contain" alt="">` : ''}<div class="note">사진 1 — ${esc(reviewMark(ph))}</div><h2>사진 속 위험요인</h2>${ul(eduHazards(ph).map((h) => `${h.name}${h.accidentType ? ` (${h.accidentType})` : ''}`))}<h2>핵심 안전수칙</h2>${ul([...rulesOf(set.items).slice(0, 5), COMMON_RULE])}<h2>현장 확인사항</h2>${ul(checksOf(set.items).slice(0, 6))}`}`;
  return Buffer.from(htmlDoc(label, body));
}

// ───────── 사고사례 비교·퀴즈 ─────────
const COMPARE_COLS = [['사진-번호', 10], ['위험요인', 26], ['예상 재해형태', 12], ['연결 사고사례', 30], ['발생일', 11], ['사고유형', 11], ['사고개요', 40], ['공식 확인 원인', 30], ['예방대책', 30], ['출처', 24]];
function compareRows(set, u) {
  const rows = [];
  for (const h of set.items) {
    const inc = (h.refs || []).map((id) => getRecord(id)).filter((r) => r && r.type === 'incident' && !r.deletedAt && canSee(u, r)).map((r) => evidenceOut(r));
    for (const e of inc) rows.push([`${h.photoNo}-${h.no}`, h.name, h.accidentType || '', `${e.code} ${e.title}`, e.occurredAt || '', e.accidentType || '', e.overview || '', e.cause || `공식 확인 전(${e.causeStatus || '미확인'})`, e.prevention || '', e.source || e.url || '']);
  }
  return rows;
}
const COMPARE_NOTE = '담당자가 위험요인에 연결한 사고사례만 비교합니다. 연결이 없으면 행이 없으며 사례를 임의로 만들지 않습니다. 사진만으로 같은 사고가 난다고 단정하지 않습니다.';
const QUIZ_COLS = [['번호', 6], ['유형', 7], ['문항', 50], ['보기1', 22], ['보기2', 22], ['보기3', 22], ['보기4', 22], ['정답', 6], ['해설', 50]];
const QUIZ_NOTE = '교육용 퀴즈(담당자 검토 후 사용) — 정답은 점검 기록의 위험 항목이며, AI가 찾은 위험요인만 정답이 아닙니다. 다른 의견은 토의로 확인합니다.';

// ───────── 7-O 사례 출력 ─────────
const CASE_STATE_OK = { nearmiss: '담당자 확인', goodcase: '확정 우수사례' };
const caseOut = (r) => ({ id: r.id, code: r.code, type: r.type, typeLabel: CASE_TYPES[r.type], demo: !!r.demo, createdAt: r.createdAt, updatedAt: r.updatedAt, ...r.data, siteName: siteName(r.data.site), confirmedByName: userName(r.data.confirmedBy) });
async function casePhoto(u, r) {
  if (!r.data.inspectPhoto) return null;
  try { const { ph, ins } = await loadPhoto(u, r.data.inspectPhoto); if (!canSeeInspection(u, ins)) return null; return await annotated(ph, 'small'); } catch { return null; }
}
const caseLines = (c) => (c.type === 'nearmiss'
  ? [['발생일', c.occurredAt], ['사업장', c.siteName], ['발생장소', c.place], ['작업내용', c.work], ['당시 상황', c.situation], ['사고로 이어질 수 있었던 조건', c.conditions], ['예상 피해', c.expectedDamage], ['확인된 원인', c.cause], ['추가 검토사항', c.extraReview], ['재발방지대책', c.prevention], ['후속조치', c.followUp]]
  : [['분류', c.category], ['사업장', c.siteName], ['공정', c.process], ['확인된 개선내용', c.improvement], ['적용대상', c.target], ['기대효과', c.effect], ['다른 사업장 적용 가능성', c.applicability], ['추가 확인사항', c.extraCheck]]).filter(([, v]) => v);

export function registerInspect5Routes(app, { wrap }) {
  const writer = (req, res, next) => (req.user?.role === 'viewer' ? res.status(403).json({ error: '조회 전용 사용자는 변경할 수 없습니다.' }) : next());
  const staffEditor = (req, res, next) => (['admin', 'user'].includes(req.user?.role) ? next() : res.status(403).json({ error: '본사 담당자만 확인할 수 있습니다.' }));
  const admin = (req, res, next) => (req.user?.role === 'admin' ? next() : res.status(403).json({ error: '관리자만 승인할 수 있습니다.' }));

  // ── 7-O 아차사고·양호사례 ──
  app.get('/api/inspect/cases', wrap(async (req, res) => {
    const kinds = req.query.kind && CASE_TYPES[req.query.kind] ? [req.query.kind] : Object.keys(CASE_TYPES);
    let list = allRecords().filter((r) => kinds.includes(r.type) && !r.deletedAt && canSee(req.user, r));
    if (req.query.inspectionId) list = list.filter((r) => r.data.inspectId === String(req.query.inspectionId));
    if (req.query.status) list = list.filter((r) => r.data.status === req.query.status);
    list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ cases: list.slice(0, 500).map(caseOut), notice: CASE_NOTICE, states: { nearmiss: NEARMISS_STATES, goodcase: GOODCASE_STATES }, canConfirm: ['admin', 'user'].includes(req.user.role) });
  }));
  app.post('/api/inspect/cases', writer, wrap(async (req, res) => {
    const b = req.body || {}; const kind = b.kind;
    if (!CASE_TYPES[kind]) throw err(400, '사례 종류(아차사고·양호사례)를 선택하세요.');
    let site = b.site ? Number(b.site) : null; let photo = null; let ins = null;
    if (b.photoId) { ({ ph: photo, ins } = await loadPhoto(req.user, b.photoId)); site = site || (ins.site ? Number(ins.site) : null); }
    if (isSiteUser(req.user)) { const scope = scopeOf(req.user); if (!site || !scope.has(site)) { if (scope.size === 1) site = [...scope][0]; else throw err(403, '자기 사업장의 사례만 등록할 수 있습니다.'); } }
    const data = { ...b, site: site || undefined, inspectId: ins?.id || '', inspectPhoto: photo?.id || '', confirmedBy: '', confirmedAt: '' };
    delete data.kind; delete data.photoId;
    if (kind === 'nearmiss') {
      if (str(b.situation, 2000).length < 10) throw err(400, '당시 상황을 10자 이상 적어 주세요(사진만으로 아차사고를 등록하지 않습니다).');
      data.status = NEARMISS_STATES[0];
    } else {
      if (!str(b.improvement, 2000)) throw err(400, '확인된 개선내용을 적어 주세요.');
      data.status = GOODCASE_STATES[0];
      if (b.hid) data.inspectHid = String(b.hid).slice(0, 20);
    }
    if (!str(data.title, 200)) throw err(400, kind === 'nearmiss' ? '제목을 적어 주세요.' : '사례명을 적어 주세요.');
    const rec = await createRecord(kind, data, { userId: req.user.uid, demo: !!(photo?.analysis?.mock) || /\[DEMO\]/.test(data.title) });
    await commit(); res.json({ case: caseOut(rec), notice: CASE_NOTICE[kind] });
  }));
  // 확정·해당 없음은 본사 담당자. 상태 기록과 함께 확인자·확인일을 남긴다(이력)
  app.post('/api/inspect/cases/:id/confirm', staffEditor, wrap(async (req, res) => {
    const r = getRecord(req.params.id);
    if (!r || r.deletedAt || !CASE_TYPES[r.type] || !canSee(req.user, r)) throw err(404, '사례를 찾을 수 없습니다.');
    const states = r.type === 'nearmiss' ? NEARMISS_STATES : GOODCASE_STATES; const st = req.body?.status;
    if (!states.includes(st)) throw err(400, '상태 값이 올바르지 않습니다.');
    const done = st !== states[0];
    const rec = updateRecord(r.id, { status: st, confirmedBy: done ? req.user.uid : '', confirmedAt: done ? kstToday() : '' }, { userId: req.user.uid, action: 'case-confirm' });
    await commit(); res.json({ case: caseOut(rec) });
  }));
  // 사례집(확정된 것만): PDF·PPTX·HTML
  app.get('/api/inspect/cases/book', wrap(async (req, res) => {
    const kind = CASE_TYPES[req.query.kind] ? req.query.kind : 'goodcase'; const fmt = ['pdf', 'pptx', 'html'].includes(req.query.format) ? req.query.format : 'pdf';
    const list = allRecords({ type: kind }).filter((r) => !r.deletedAt && r.data.status === CASE_STATE_OK[kind] && canSee(req.user, r)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).slice(0, 40);
    if (!list.length) throw err(409, `${CASE_STATE_OK[kind]} 상태의 ${CASE_TYPES[kind]}가 없습니다(검토 전 후보는 사례집에 넣지 않습니다).`);
    const cases = list.map(caseOut); const imgs = []; for (const r of list) imgs.push(await casePhoto(req.user, r));
    const title = `${CASE_TYPES[kind]} 사례집`; const note = `${CASE_STATE_OK[kind]} ${cases.length}건 · ${kstToday()} · ${CASE_NOTICE[kind]}`;
    if (fmt === 'html') {
      return send(res, Buffer.from(htmlDoc(title, `<h1>${esc(title)}</h1><p class="note">${esc(note)}</p>${cases.map((c, i) => `<div class="page"><h2>${i + 1}. ${esc(c.code)} ${esc(c.title)}</h2>${imgs[i] ? `<img src="${dataUri(imgs[i])}" style="width:100%;max-height:45vh;object-fit:contain" alt="">` : ''}<table>${caseLines(c).map(([k, v]) => `<tr><th style="width:28%">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}<tr><th>확인</th><td>${esc(c.confirmedByName || '')} ${esc(c.confirmedAt || '')}</td></tr></table></div>`).join('')}`)), 'html', title);
    }
    if (fmt === 'pptx') {
      const P = libs().pptxgen; const p = new P(); p.layout = 'LAYOUT_16x9'; p.title = title;
      let s = p.addSlide(); s.background = { color: '0F2A5C' }; s.addText(title, { x: 0.6, y: 1.6, w: 8.8, h: 0.8, fontFace: F, fontSize: 30, bold: true, color: 'FFFFFF' }); s.addText(note, { x: 0.6, y: 2.6, w: 8.8, h: 1.2, fontFace: F, fontSize: 11, color: 'DCE6F5', valign: 'top' });
      cases.forEach((c, i) => {
        s = p.addSlide(); s.addText(`${i + 1}. ${c.title}`, { x: 0.3, y: 0.15, w: 9.4, h: 0.5, fontFace: F, fontSize: 17, bold: true, color: '0F2A5C' });
        const im = imgs[i]; const tw = im ? 4.4 : 9.4;
        if (im) { const f = fitBox(im.size.w, im.size.h, 4.8, 4.3); s.addImage({ data: `image/jpeg;base64,${im.jpg.toString('base64')}`, x: 0.3, y: 0.8, w: f.w, h: f.h }); }
        s.addText(caseLines(c).map(([k, v]) => ({ text: `${k}: ${String(v).slice(0, 160)}`, options: { breakLine: true, paraSpaceAfter: 4 } })), { x: 9.7 - tw, y: 0.8, w: tw, h: 4.4, fontFace: F, fontSize: 10, color: '1D2939', valign: 'top', fit: 'shrink' });
        s.addText(`${c.code} · 확인 ${c.confirmedAt || ''}`, { x: 0.3, y: 5.3, w: 9.4, h: 0.25, fontFace: F, fontSize: 8, color: '667085' });
      });
      return send(res, Buffer.from(await p.write({ outputType: 'nodebuffer' })), 'pptx', title);
    }
    const { pdf, rgb, reg, bold } = await pdfKit(); const A4 = [595.28, 841.89]; const M = 40; const W = A4[0] - 2 * M; const navy = rgb(0.06, 0.16, 0.36);
    let page = pdf.addPage(A4); drawLine(page, title, M, A4[1] - 80, 24, bold, navy); boxText(page, reg, note, { x: M, y: A4[1] - 100, w: W, h: 60, size: 10, color: rgb(0.54, 0.35, 0) });
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i]; page = pdf.addPage(A4); let y = A4[1] - M;
      boxText(page, bold, `${i + 1}. ${c.code} ${c.title}`, { x: M, y, w: W, h: 36, size: 13, color: navy }); y -= 40;
      const im = imgs[i]; if (im) { const f = fitBox(im.size.w, im.size.h, W, 300); page.drawImage(await pdf.embedJpg(im.jpg), { x: M + (W - f.w) / 2, y: y - f.h, width: f.w, height: f.h }); y -= f.h + 10; }
      for (const [k, v] of caseLines(c)) { if (y < M + 40) break; drawLine(page, k, M, y - 10, 9, bold, navy); const r = boxText(page, reg, String(v), { x: M + 120, y, w: W - 120, h: Math.min(80, y - M - 30), size: 9, color: rgb(0.11, 0.16, 0.22) }); y -= Math.max(14, r.used) + 6; }
      drawLine(page, `확인: ${c.confirmedByName || ''} ${c.confirmedAt || ''}`, M, M, 8, reg, rgb(0.4, 0.44, 0.52));
    }
    send(res, Buffer.from(await pdf.save()), 'pdf', title);
  }));

  // ── 7-N 위험요인 찾기 모드 ──
  // 공개: 담당자가 검토 완료한 사진의 위험부위만. 검토 전이면 409(AI 초안을 정답처럼 보여 주지 않음)
  app.get('/api/inspect/photos/:pid/find/reveal', wrap(async (req, res) => {
    const { ph } = await loadPhoto(req.user, req.params.pid);
    if (!isReviewedPhoto(ph)) throw err(409, '담당자가 이 사진의 검토를 마친 뒤에 위험영역을 공개할 수 있습니다.');
    res.json({ hazards: eduHazards(ph).map((h) => ({ no: h.no, name: h.name, category: h.category, box: h.box || null, fact: h.fact || '', accidentType: h.accidentType || '', scenario: h.scenario || '', improvement: h.improvement || '', fieldChecks: h.fieldChecks || [], source: h.source })),
      note: '담당자가 검토한 위험영역입니다. 이것만이 정답은 아니며, 참여자가 찾은 다른 위험요인은 기록해 담당자가 검토합니다.' });
  }));
  app.post('/api/inspect/photos/:pid/find/sessions', writer, wrap(async (req, res) => {
    const { ph, ins } = await loadPhoto(req.user, req.params.pid);
    const picks = cleanPicks(req.body?.picks); if (!picks.length) throw err(400, '고른 위치가 없습니다.');
    const reviewed = isReviewedPhoto(ph); const m = reviewed ? matchPicks(picks, eduHazards(ph)) : null;
    // 참여자 이름·얼굴 등 개인 식별 정보는 받지 않는다(기록자 계정만)
    const doc = { inspectionId: ins.id, photoId: ph.id, by: req.user.uid, at: now(), picks, reviewed, found: m?.found || [], missed: m?.missed || [], extras: (m ? m.unmatched : picks.map((_, i) => i)).map((i) => ({ ...picks[i], state: '검토 전' })) };
    const ref = await FINDS().add(doc);
    res.json({ session: { id: ref.id, ...doc }, result: m });
  }));
  app.get('/api/inspect/photos/:pid/find/sessions', wrap(async (req, res) => {
    const { ph, ins } = await loadPhoto(req.user, req.params.pid);
    const list = (await FINDS().where('photoId', '==', ph.id).get()).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const mine = canEdit(req.user, ins) || !isSiteUser(req.user) ? list : list.filter((x) => x.by === req.user.uid);
    res.json({ sessions: mine.slice(0, 50).map((x) => ({ ...x, byName: userName(x.by) })), canPromote: canEdit(req.user, ins) });
  }));
  // 참여자가 찾은 추가 위험요인 → 점검 작성자가 '사용자 추가(확인 필요)' 위험요인으로 반영
  app.post('/api/inspect/find-sessions/:sid/promote', writer, wrap(async (req, res) => {
    const s = await FINDS().doc(String(req.params.sid)).get(); if (!s.exists) throw err(404, '기록을 찾을 수 없습니다.');
    const ses = { id: s.id, ...s.data() }; const { ph, ins } = await loadPhoto(req.user, ses.photoId, { edit: true });
    const idx = Number(req.body?.idx); const ex = ses.extras?.[idx]; if (!ex) throw err(400, '추가 발견 항목이 없습니다.');
    if (ex.state === '위험요인 반영') throw err(409, '이미 반영했습니다.');
    const hz = ph.hazards || []; if (hz.length >= 40) throw err(409, '위험요인은 사진당 40건까지입니다.');
    const box = { x: Math.max(0, ex.x - 50), y: Math.max(0, ex.y - 50), w: 100, h: 100 };
    const name = str(req.body?.name, 80) || ex.note || '교육 중 참여자가 찾은 위험요인';
    const h = { no: hz.length + 1, aiNo: null, name, category: HAZARD_ITEMS.includes(req.body?.category) ? req.body.category : '기타 사용자 지정 항목', location: '', fact: '', accidentType: '', scenario: '', conditions: [], priority: 'check', improvement: '', moreShots: false, fieldChecks: ['교육 중 참여자 발견 — 현장 확인 필요'], box, shape: 'rect', located: true, source: 'user', review: '미검토', hid: newHid(), refs: [] };
    const reviewedBefore = ph.state === '사용자 검토 완료';
    await PH().doc(ph.id).set({ hazards: [...hz, h], state: reviewedBefore ? '분석 완료' : ph.state, updatedAt: now(), history: [...(ph.history || []), { at: now(), by: req.user.uid, act: '교육 중 추가 발견 반영', n: hz.length + 1 }] }, { merge: true });
    const extras = ses.extras.map((x, i) => (i === idx ? { ...x, state: '위험요인 반영', hazardNo: h.no } : x));
    await FINDS().doc(ses.id).set({ extras }, { merge: true }); await refreshCounts(ins.id);
    res.json({ hazard: h, reopened: reviewedBefore, note: reviewedBefore ? '위험요인이 바뀌어 사진 검토 완료가 풀렸습니다. 다시 검토를 마쳐야 공개됩니다.' : '' });
  }));

  // ── 공유 승인(외부 공개·다른 회원 공유) ──
  app.post('/api/inspect/:id/share', writer, wrap(async (req, res) => {
    const action = req.body?.action; const note = str(req.body?.note, 300);
    let ins;
    if (['approve', 'reject'].includes(action)) { if (req.user.role !== 'admin') throw err(403, '관리자만 승인할 수 있습니다.'); ins = await loadIns(req.user, req.params.id); if (ins.share?.state !== '승인 요청') throw err(409, '승인 요청 상태가 아닙니다.'); }
    else if (['request', 'cancel'].includes(action)) ins = await loadIns(req.user, req.params.id, { edit: true });
    else throw err(400, '요청 종류가 올바르지 않습니다.');
    const prev = ins.share || { state: '미요청' };
    const share = action === 'request' ? { state: '승인 요청', requestedBy: req.user.uid, requestedAt: now(), note }
      : action === 'cancel' ? { state: '미요청', cancelledAt: now() }
      : action === 'approve' ? { ...prev, state: '승인', approvedBy: req.user.uid, approvedAt: now(), approveNote: note }
      : { ...prev, state: '반려', rejectedBy: req.user.uid, rejectedAt: now(), approveNote: note };
    if (action === 'request' && prev.state === '승인') throw err(409, '이미 승인되었습니다.');
    await INS().doc(ins.id).set({ share, updatedAt: now() }, { merge: true });
    res.json({ share: { ...share, requestedByName: userName(share.requestedBy), approvedByName: userName(share.approvedBy) }, states: SHARE_STATES });
  }));

  // ── 7-N 교육·홍보 연계 ──
  // 기존 교육 PPT·홍보물 제작 화면으로 넘길 근거 자료(담당자가 연결한 근거 + 이 점검의 확정 사례)
  app.get('/api/inspect/:id/edu-links', wrap(async (req, res) => {
    const ins = await loadIns(req.user, req.params.id);
    const photos = await photosOf(ins);
    const refIds = [...new Set(photos.flatMap((p) => eduHazards(p).flatMap((h) => h.refs || [])))].filter((id) => { const r = getRecord(id); return r && !r.deletedAt && canSee(req.user, r); });
    const cases = allRecords().filter((r) => CASE_TYPES[r.type] && !r.deletedAt && r.data.inspectId === ins.id && r.data.status === CASE_STATE_OK[r.type] && canSee(req.user, r)).map((r) => r.id);
    const sources = [...refIds, ...cases].slice(0, 30); const q = (o) => new URLSearchParams(o).toString();
    const links = Object.fromEntries(Object.entries(EDU_KINDS).filter(([, v]) => v.link).map(([k, v]) => [k, `/creative/new?${q({ kind: v.kind, title: `${ins.title} — ${v.label}`, sources: sources.join(',') })}`]));
    links.pptWizard = `/ppt/new?${q({ title: `${ins.title} 현장 위험요인 교육`, target: '근로자 정기교육', sources: sources.join(',') })}`;
    res.json({ links, sources: sources.length, share: ins.share || { state: '미요청' },
      note: '포스터·카드뉴스·웹툰·캠페인은 기존 홍보물 제작 화면에서 만들며 현장사진을 넣지 않습니다. 근거는 담당자가 연결한 자료와 확정 사례만 넘깁니다.' });
  }));
  app.get('/api/inspect/:id/edu/:kind', wrap(async (req, res) => {
    const kind = req.params.kind; const def = EDU_KINDS[kind];
    if (!def || !def.built) throw err(404, '없는 교육자료 종류입니다.');
    const fmt = def.formats.includes(req.query.format) ? req.query.format : def.formats[0];
    const ins = await loadIns(req.user, req.params.id); const aud = audienceOf(ins, req.query);
    const set = await eduSet(req.user, ins, req.query.photos);
    const name = `${ins.title}-${def.label}${aud.external ? '-외부공개본' : ''}`;
    if (kind === 'compare') {
      const rows = compareRows(set, req.user);
      if (fmt === 'xlsx') return send(res, await xlsxOf([{ name: '사고사례 비교', note: COMPARE_NOTE, cols: COMPARE_COLS, rows }]), 'xlsx', name);
      return send(res, Buffer.from(htmlDoc(def.label, `<h1>${esc(def.label)}</h1><div class="muted">${esc(ins.title)} · ${esc(ins.date)}</div><p class="note">${esc(COMPARE_NOTE)}<br>${esc(aud.mark)}</p>${rows.length ? tableHtml(COMPARE_COLS, rows) : '<p>담당자가 연결한 사고사례가 없습니다. 위험요인별 \'관련 법령·사고사례\'에서 근거를 연결하세요.</p>'}`, { landscape: true })), 'html', name);
    }
    if (kind === 'quiz') {
      const qs = buildQuiz(set.items, ins.id);
      if (fmt === 'xlsx') return send(res, await xlsxOf([{ name: '교육용 퀴즈', note: QUIZ_NOTE, cols: QUIZ_COLS, rows: qs.map((q, i) => [i + 1, q.kind, q.q, ...[0, 1, 2, 3].map((k) => q.options[k] || ''), q.answer, q.explain]) }]), 'xlsx', name);
      const clean = []; for (const ph of set.photos) clean.push(await annotated(ph, 'clean').catch(() => null));
      return send(res, Buffer.from(htmlDoc(def.label, `<h1>${esc(def.label)}</h1><p class="note">${esc(QUIZ_NOTE)}<br>${esc(aud.mark)} ${esc(PRIVACY_NOTE)}</p>${clean.map((im, i) => (im ? `<div class="cell"><b>사진 ${i + 1}</b><img src="${dataUri(im)}" alt="" style="max-height:40vh"></div>` : '')).join('')}<h2>문제</h2><ol>${qs.map((q) => `<li>${esc(q.q)}<br>${q.options.map((o, k) => `${k + 1}) ${esc(o)}`).join(' &nbsp; ')}</li>`).join('')}</ol><div class="page"></div><h2>정답·해설</h2><ol>${qs.map((q) => `<li>정답 ${q.answer}) ${esc(q.options[q.answer - 1])} — ${esc(q.explain)}</li>`).join('')}</ol>`)), 'html', name);
    }
    const images = []; const clean = [];
    for (const ph of set.photos) { images.push(await annotated(ph, 'report').catch(() => null)); clean.push(await annotated(ph, 'clean').catch(() => null)); }
    if (['onepage', 'rules'].includes(kind) || (kind === 'tbm' && fmt === 'pdf')) {
      if (fmt === 'html') return send(res, onePageHtml(kind, ins, set, images, aud), 'html', name);
      return send(res, await onePagePdf(kind, ins, set, images, aud), 'pdf', name);
    }
    const actions = kind === 'manager' ? actionTasks(req.user, ins.id).map((r) => actionOut(r)) : [];
    send(res, await eduPptx(kind, ins, set, images, clean, aud, actions), 'pptx', name);
  }));
}
