// 8단계 4차 공통 규칙 — 8-K 연간 안전보건 업무계획 · 8-L 업무지시·후속관리.
// - 계획의 회차(반복 일정)와 진행상태는 프로그램이 계산한다. 실적은 담당자가 기록하거나 연결된 업무의 최종 완료로만 정한다.
// - 법정 업무주기는 관리자가 확정하기 전에는 '확정 전'으로 두고, 확정 전 회차로는 업무를 만들지 않는다.
// - 업무지시 진행상태(10종)는 기존 사업장 이행 절차(2-D)의 기록값으로 정하고, 기한 초과는 상태와 따로 표시한다.
// - 안내문·공문 초안은 규칙 기반 문안(입력값만 사용). 실제 발송은 하지 않는다.

export const PLAN_CATEGORIES = [
  '법령 관련 확인업무', '안전보건교육', '위험성평가', '사업장 안전점검', '안전검사', '작업환경측정', '건강진단 관련 관리업무',
  '안전보건관리체계 점검', '도급 및 협력업체 관리', '사고예방 캠페인', '계절별 안전활동', '인정 및 재인정 준비', '경영진 업무보고', '기타 관리자 지정업무',
];
export const PLAN_CYCLES = ['1회', '매일(평일)', '매주', '매월', '분기', '반기', '연 1회', '수시'];
export const PLAN_IMPORTANCE = ['상', '중', '하'];
export const OCC_STATES = ['예정', '진행 중', '완료', '보류', '해당 없음'];
export const OCC_SET_STATES = ['진행 중', '완료', '보류', '해당 없음', ''];
export const PLAN_VIEWS = [['year', '연간 계획표'], ['quarter', '분기별 일정'], ['month', '월별 추진계획'], ['week', '주간 업무계획'], ['day', '일일 업무목록']];
export const PLAN_NOTICE = '회차·진행률은 등록된 계획과 기록으로 계산합니다. 법정 업무주기는 관리자가 확정해야 업무 생성에 쓰며, 계획이 없는 업무는 실적 0건이 아니라 "계획 없음"입니다.';

const D = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(D(s).getTime()) && iso(D(s)) === s;
export const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 86400000);
// 달 더하기(말일 보정: 1/31 + 1개월 = 2/28·29)
export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last)); return iso(t);
}
const clip = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const STEP = { 매주: (s) => addDays(s, 7), 매월: (s) => addMonths(s, 1), 분기: (s) => addMonths(s, 3), 반기: (s) => addMonths(s, 6) };

// ───────── 8-K 계획 항목 검증 ─────────
export const PLAN_FIELDS = [
  ['title', '업무명'], ['category', '업무구분'], ['basis', '관련 근거'], ['cycle', '수행주기'], ['startDate', '시작일'], ['dueDate', '마감일'], ['endDate', '반복 종료일'],
  ['importance', '중요도'], ['owner', '담당자(부서·직책)'], ['coDept', '협조부서'], ['procedure', '처리절차'], ['needDocs', '필요자료'], ['outputs', '결과물'], ['evidence', '증빙자료'],
  ['site', '사업장'], ['legalCycle', '법정 주기 여부'], ['special', '일시적 특별업무'], ['status', '계획 상태'], ['draft', '초안'],
];
export const PLAN_ITEM_STATES = ['계획', '보류', '해당 없음'];
export function validatePlan(b = {}, { siteIds = null } = {}) {
  const title = clip(b.title, 120); if (!title) return { error: '업무명을 입력하세요.' };
  if (!PLAN_CATEGORIES.includes(b.category)) return { error: '업무구분을 선택하세요.' };
  if (!PLAN_CYCLES.includes(b.cycle)) return { error: '수행주기를 선택하세요.' };
  const year = Number(b.year);
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return { error: '계획 연도를 확인하세요.' };
  const startDate = String(b.startDate || ''); const dueDate = String(b.dueDate || '');
  if (b.cycle !== '수시') {
    if (!isDate(startDate) || !isDate(dueDate)) return { error: '시작일과 마감일을 YYYY-MM-DD로 입력하세요(수시 업무만 비울 수 있음).' };
    if (dueDate < startDate) return { error: '마감일이 시작일보다 빠릅니다.' };
    if (Number(startDate.slice(0, 4)) !== year) return { error: '시작일은 계획 연도 안이어야 합니다.' };
  } else if ((startDate && !isDate(startDate)) || (dueDate && !isDate(dueDate))) return { error: '날짜는 YYYY-MM-DD로 입력하세요.' };
  const endDate = String(b.endDate || '');
  if (endDate && (!isDate(endDate) || endDate < startDate)) return { error: '반복 종료일을 확인하세요.' };
  const span = isDate(startDate) && isDate(dueDate) ? daysBetween(startDate, dueDate) : 0;
  const maxSpan = { '매일(평일)': 0, 매주: 6, 매월: 31, 분기: 92, 반기: 183 }[b.cycle];
  if (maxSpan !== undefined && span > maxSpan) return { error: `${b.cycle} 업무는 한 회차의 기간(시작~마감)이 ${maxSpan}일을 넘을 수 없습니다.` };
  let site = b.site === '' || b.site === undefined || b.site === null ? null : Number(b.site);
  if (site !== null && (!Number.isInteger(site) || (siteIds && !siteIds.has(site)))) return { error: '사업장을 확인하세요.' };
  const importance = PLAN_IMPORTANCE.includes(b.importance) ? b.importance : '중';
  const status = PLAN_ITEM_STATES.includes(b.status) ? b.status : '계획';
  return { item: {
    year, title, category: b.category, basis: clip(b.basis, 300), cycle: b.cycle, startDate: startDate || '', dueDate: dueDate || '', endDate,
    importance, owner: clip(b.owner, 60), coDept: clip(b.coDept, 100), procedure: clip(b.procedure, 2000), needDocs: clip(b.needDocs, 1000), outputs: clip(b.outputs, 500), evidence: clip(b.evidence, 500),
    site, legalCycle: !!b.legalCycle, special: !!b.special && b.cycle === '1회', status, draft: !!b.draft,
  } };
}
export function planDiff(a = {}, b = {}) {
  const out = {};
  for (const [k] of PLAN_FIELDS) if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out[k] = [a[k] ?? null, b[k] ?? null];
  return out;
}
// 법정 주기 업무는 관리자 확정 전에는 '확정 전'
export const cycleOk = (it) => !it.legalCycle || !!it.cycleConfirmed?.at;

// ───────── 회차 생성 ─────────
// 회차 키 = 회차 시작일. 반복 종료일이 없으면 계획 연도 말일까지.
export function occurrences(it) {
  if (it.cycle === '수시' || !isDate(it.startDate) || !isDate(it.dueDate)) return [];
  const span = daysBetween(it.startDate, it.dueDate);
  const end = it.endDate && isDate(it.endDate) ? it.endDate : `${it.year}-12-31`;
  if (it.cycle === '1회' || it.cycle === '연 1회') return [{ key: it.startDate, start: it.startDate, due: it.dueDate, n: 1 }];
  const out = [];
  if (it.cycle === '매일(평일)') {
    for (let s = it.startDate; s <= end && out.length < 400; s = addDays(s, 1)) { const w = D(s).getUTCDay(); if (w !== 0 && w !== 6) out.push({ key: s, start: s, due: s, n: out.length + 1 }); }
    return out;
  }
  // 매월·분기·반기는 첫 회차의 날짜(일)를 기준으로 달을 더한다(말일 보정이 누적되지 않게)
  const months = { 매월: 1, 분기: 3, 반기: 6 }[it.cycle];
  for (let i = 0; i < 400; i++) {
    const s = months ? addMonths(it.startDate, months * i) : addDays(it.startDate, 7 * i);
    if (s > end) break;
    out.push({ key: s, start: s, due: addDays(s, span), n: i + 1 });
  }
  return out;
}
// 회차 상태: 담당자 기록 → 연결 업무(최종 완료·진행) → 예정. 기한 초과는 따로 계산
export function occState(it, o, { taskOf = () => null, today } = {}) {
  const rec = it.occ?.[o.key] || null;
  const t = it.tasks?.[o.key] ? taskOf(it.tasks[o.key]) : null;
  let state = '예정'; let source = '';
  if (rec?.status) { state = rec.status; source = '담당자 기록'; }
  else if (t) {
    const done = t.data.flow ? t.data.flow === '최종 완료' : t.data.status === '완료';
    if (done) { state = '완료'; source = '연결 업무 완료'; }
    else if (['해당 없음 승인'].includes(t.data.flow) || t.data.status === '해당 없음') { state = '해당 없음'; source = '연결 업무'; }
    else if (['취소'].includes(t.data.flow) || t.data.status === '보류') { state = '보류'; source = '연결 업무'; }
    else if (t.data.flow ? !['초안', '조치 요청'].includes(t.data.flow) : t.data.status !== '미착수') { state = '진행 중'; source = '연결 업무'; }
  }
  if (it.status === '해당 없음' && !rec?.status) state = '해당 없음';
  const doneAt = rec?.doneAt || (state === '완료' && t ? t.data.finalAt || t.data.doneAt || '' : '');
  const late = !['완료', '해당 없음'].includes(state) && !!today && o.due < today;
  const lateDone = state === '완료' && !!doneAt && doneAt > o.due;
  return { state, source, late, lateDone, doneAt, task: t ? { id: t.id, code: t.code, flow: t.data.flow || '', status: t.data.status || '', dueAt: t.data.dueAt || '' } : null, note: rec?.note || '' };
}

// ───────── 보기(연간·분기·월·주·일) ─────────
export function viewRange(view, { year, date }) {
  if (view === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (view === 'quarter') { const m = Number(date.slice(5, 7)); const q = Math.floor((m - 1) / 3); const from = `${date.slice(0, 4)}-${String(q * 3 + 1).padStart(2, '0')}-01`; return { from, to: addDays(addMonths(from, 3), -1) }; }
  if (view === 'month') { const from = `${date.slice(0, 7)}-01`; return { from, to: addDays(addMonths(from, 1), -1) }; }
  if (view === 'week') { const dow = (D(date).getUTCDay() + 6) % 7; const from = addDays(date, -dow); return { from, to: addDays(from, 6) }; }
  return { from: date, to: date };
}
// 범위와 겹치는 회차(일일 목록은 오늘 진행 대상 + 기한 초과 미완료 포함)
export function planRows(items, { view = 'month', year, date, today, taskOf, filter = {} } = {}) {
  const r = viewRange(view, { year, date: date || today });
  const rows = []; const adhoc = [];
  for (const it of items) {
    if (filter.category && it.category !== filter.category) continue;
    if (filter.site === 'hq' && it.site) continue;
    if (filter.site && filter.site !== 'hq' && Number(filter.site) !== Number(it.site)) continue;
    if (filter.kind === 'repeat' && ['1회', '수시'].includes(it.cycle)) continue;
    if (filter.kind === 'special' && !it.special) continue;
    if (it.cycle === '수시') { adhoc.push(it); continue; }
    for (const o of occurrences(it)) {
      const st = occState(it, o, { taskOf, today });
      const inR = o.start <= r.to && o.due >= r.from;
      const carry = view === 'day' && st.late && o.due < r.from; // 지난 회차 중 아직 끝나지 않은 것
      if (!inR && !carry) continue;
      rows.push({ id: it.id, key: o.key, n: o.n, start: o.start, due: o.due, title: it.title, category: it.category, cycle: it.cycle, importance: it.importance, owner: it.owner, site: it.site, special: !!it.special, draft: !!it.draft, legalCycle: !!it.legalCycle, cycleOk: cycleOk(it), carry, ...st });
    }
  }
  rows.sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  return { range: r, rows, adhoc: adhoc.map((it) => ({ id: it.id, title: it.title, category: it.category, owner: it.owner, site: it.site })) };
}
// 연간 계획표: 업무구분 × 월 회차 수(완료/전체)
export function yearGrid(items, { year, today, taskOf }) {
  const cats = new Map();
  for (const it of items) {
    for (const o of occurrences(it)) {
      if (o.due.slice(0, 4) !== String(year)) continue;
      const m = Number(o.due.slice(5, 7)) - 1;
      const row = cats.get(it.category) || { category: it.category, months: Array.from({ length: 12 }, () => ({ total: 0, done: 0, late: 0 })) };
      const st = occState(it, o, { taskOf, today });
      if (st.state !== '해당 없음') { row.months[m].total++; if (st.state === '완료') row.months[m].done++; if (st.late) row.months[m].late++; }
      cats.set(it.category, row);
    }
  }
  return PLAN_CATEGORIES.filter((c) => cats.has(c)).map((c) => cats.get(c));
}
// 진행률: 기한이 온 회차(해당 없음 제외) 중 완료. 대상 0이면 비율 없음
export function planSummary(items, { today, taskOf }) {
  let due = 0; let done = 0; let late = 0; let upcoming = 0; let unconfirmed = 0; let draft = 0;
  for (const it of items) {
    if (!cycleOk(it)) unconfirmed++;
    if (it.draft) draft++;
    for (const o of occurrences(it)) {
      const st = occState(it, o, { taskOf, today });
      if (st.state === '해당 없음') continue;
      if (o.due <= today) { due++; if (st.state === '완료') done++; }
      else upcoming++;
      if (st.late) late++;
    }
  }
  return { items: items.length, due, done, late, upcoming, unconfirmed, draft, rate: due ? Math.round((done / due) * 1000) / 10 : null, rateNote: due ? '' : '기한이 온 회차 없음(분모 0 — 진행률 산출 안 함)' };
}

// ───────── 전년도 계획 대비 실적 → 다음 연도 권장사항 ─────────
export function planCompare(items, { year, today, taskOf }) {
  const until = `${year}-12-31` < today ? `${year}-12-31` : today;
  const rows = items.filter((it) => it.year === year).map((it) => {
    const occ = occurrences(it).filter((o) => o.due <= until);
    let planned = 0; let done = 0; let lateDone = 0; let missed = 0; let na = 0;
    for (const o of occ) {
      const st = occState(it, o, { taskOf, today });
      if (st.state === '해당 없음') { na++; continue; }
      planned++;
      if (st.state === '완료') { done++; if (st.lateDone) lateDone++; } else missed++;
    }
    const advice = [];
    if (it.cycle === '수시') advice.push('수시 업무 — 회차 실적 없음(필요 시 발생 건을 업무로 등록)');
    else if (!planned) advice.push('평가할 회차 없음(기한 전 또는 해당 없음)');
    else {
      if (!done) advice.push('실적 없음 — 수행 여부·필요성 확인');
      else if (missed) advice.push(`미완료 ${missed}회 — 일정·담당 재검토`);
      if (lateDone >= 2 || (lateDone && lateDone / planned >= 0.5)) advice.push(`기한 후 완료 ${lateDone}회 — 마감일·소요기간 재설정 검토`);
      if (done === planned && !lateDone) advice.push('계획대로 수행 — 유지');
    }
    if (it.legalCycle && !cycleOk(it)) advice.push('법정 주기 확정 필요(관리자)');
    return { id: it.id, title: it.title, category: it.category, cycle: it.cycle, site: it.site, planned, done, lateDone, missed, na, rate: planned ? Math.round((done / planned) * 1000) / 10 : null, advice };
  });
  const t = rows.reduce((a, r) => ({ planned: a.planned + r.planned, done: a.done + r.done, lateDone: a.lateDone + r.lateDone, missed: a.missed + r.missed }), { planned: 0, done: 0, lateDone: 0, missed: 0 });
  return { year, until, rows, total: { ...t, rate: t.planned ? Math.round((t.done / t.planned) * 1000) / 10 : null }, note: '실적 = 담당자 완료 기록 또는 연결 업무 최종 완료. 권장사항은 규칙 기반 참고이며 확정은 담당자가 합니다.' };
}
// 다음 연도 초안: 날짜 +1년, 실적·업무 연결 비움, 법정 주기 확정은 다시 받는다
export const shiftYear = (s) => (isDate(s) ? (s.slice(5) === '02-29' ? `${Number(s.slice(0, 4)) + 1}-02-28` : `${Number(s.slice(0, 4)) + 1}${s.slice(4)}`) : s);
export function nextYearDrafts(items, { year, compare }) {
  const adv = new Map((compare?.rows || []).map((r) => [r.id, r.advice]));
  return items.filter((it) => it.year === year && !it.special && it.status !== '해당 없음').map((it) => ({
    year: year + 1, title: it.title, category: it.category, basis: it.basis, cycle: it.cycle, startDate: shiftYear(it.startDate), dueDate: shiftYear(it.dueDate), endDate: it.endDate ? shiftYear(it.endDate) : '',
    importance: it.importance, owner: it.owner, coDept: it.coDept, procedure: it.procedure, needDocs: it.needDocs, outputs: it.outputs, evidence: it.evidence, site: it.site,
    legalCycle: !!it.legalCycle, special: false, status: '계획', draft: true, sourceId: it.id, advice: (adv.get(it.id) || []).slice(0, 5),
  }));
}

// ───────── 8-L 업무지시·후속관리 ─────────
export const ORDER_KINDS = ['전체 사업장 공통업무', '업종별 공통업무', '특정 사업장 업무', '담당자 개인업무', '긴급 확인업무', '자료제출 요청', '개선조치 요청', '교육실시 요청', '특별점검 요청', '기타 업무'];
export const ORDER_STATES = ['미확인', '확인', '진행 중', '제출', '검토 중', '보완요청', '재제출', '승인', '완료', '해당 없음'];
export const ORDER_NOTICE = '진행상태는 사업장 이행 절차 기록으로 정합니다(최종 완료 = 본사 승인 후 완료). 기한 초과는 상태와 따로 표시합니다. 안내문·공문은 초안이며 실제 발송은 하지 않습니다.';
// 2-D 이행 절차 → 업무지시 진행상태 10종
export function orderState(t) {
  const f = t.data.flow || '';
  const log = t.data.flowLog || [];
  const resub = log.some((e) => e.to === '보완 요청');
  if (f === '조치 요청' || f === '초안' || !f) return '미확인';
  if (f === '접수') return '확인';
  if (f === '조치 진행 중') return '진행 중';
  if (f === '조치결과 제출') return resub ? '재제출' : '제출';
  if (f === '본사 검토 중' || f === '해당 없음 검토') return '검토 중';
  if (f === '보완 요청') return '보완요청';
  if (f === '최종 완료') return '완료';
  if (f === '해당 없음 승인') return '해당 없음';
  if (f === '취소') return '해당 없음';
  return '미확인';
}
const CLOSED = ['완료', '해당 없음'];
// 제출자료 판(버전): 조치결과 제출 기록 순서대로
export function submissions(t) {
  return (t.data.flowLog || []).filter((e) => e.to === '조치결과 제출').map((e, i) => ({ version: i + 1, at: e.at, by: e.by, result: e.result || '', doneAt: e.doneAt || '', fileIds: e.fileIds || [], note: e.note || '' }));
}
export function reviews(t) {
  return (t.data.flowLog || []).filter((e) => ['보완 요청', '최종 완료', '본사 검토 중', '해당 없음 승인'].includes(e.to) && (e.note || e.to !== '본사 검토 중')).map((e) => ({ at: e.at, by: e.by, to: e.to, note: e.note || '' }));
}
export function orderRow(t, { today, siteName = '' }) {
  const state = orderState(t);
  const late = !CLOSED.includes(state) && !!t.data.dueAt && t.data.dueAt < today;
  const subs = submissions(t);
  return { id: t.id, code: t.code, site: Number(t.data.site) || null, siteName, state, flow: t.data.flow || '', dueAt: t.data.dueAt || '', late, lateDays: late ? daysBetween(t.data.dueAt, today) : 0,
    assignee: t.data.assignee ? String(t.data.assignee) : '', fileCount: [...new Set(subs.flatMap((s) => s.fileIds || []))].length,
    submittedAt: subs.length ? subs[subs.length - 1].at : '', versions: subs.length, lastReview: (reviews(t).slice(-1)[0]?.note) || t.data.reviewNote || '' };
}
export function orderSummary(rows) {
  const by = Object.fromEntries(ORDER_STATES.map((s) => [s, 0]));
  for (const r of rows) by[r.state] = (by[r.state] || 0) + 1;
  const target = rows.filter((r) => r.state !== '해당 없음').length;
  const done = by['완료'];
  return { total: rows.length, by, late: rows.filter((r) => r.late).length, unconfirmed: by['미확인'], unsubmitted: rows.filter((r) => ['미확인', '확인', '진행 중', '보완요청'].includes(r.state)).length,
    reviewWait: by['제출'] + by['재제출'] + by['검토 중'], rate: target ? Math.round((done / target) * 1000) / 10 : null, rateNote: target ? '완료 ÷ (대상 − 해당 없음)' : '대상 없음(분모 0)' };
}
// 8.5 L1 담당자별 통계: 사업장 업무의 '업무 담당자' 기준(지정 없으면 '담당자 미지정'). 완료율 분모는 해당 없음 제외, 0이면 표시하지 않음.
export function orderAssigneeStats(rows, nameOf = (x) => x) {
  const m = new Map();
  for (const r of rows) {
    const k = r.assignee || ''; const g = m.get(k) || { key: k, name: k ? nameOf(k) || '(이름 없음)' : '담당자 미지정', total: 0, done: 0, na: 0, late: 0, reviewWait: 0, unsubmitted: 0, orders: new Set() };
    g.total += 1; if (r.state === '완료') g.done += 1; if (r.state === '해당 없음') g.na += 1; if (r.late) g.late += 1;
    if (['제출', '재제출', '검토 중'].includes(r.state)) g.reviewWait += 1; if (['미확인', '확인', '진행 중', '보완요청'].includes(r.state)) g.unsubmitted += 1;
    if (r.orderId) g.orders.add(r.orderId); m.set(k, g);
  }
  return [...m.values()].map((g) => { const target = g.total - g.na; return { ...g, orders: g.orders.size, rate: target ? Math.round((g.done / target) * 1000) / 10 : null, rateNote: target ? '완료 ÷ (대상 − 해당 없음)' : '대상 없음(분모 0)' }; })
    .sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || b.total - a.total || a.name.localeCompare(b.name));
}
export const ORDER_FILTERS = [['all', '전체'], ['unconfirmed', '미확인 사업장'], ['unsubmitted', '미제출 사업장'], ['review', '검토 대기'], ['late', '기한 초과'], ['done', '완료']];
export function filterOrderRows(rows, f) {
  if (f === 'unconfirmed') return rows.filter((r) => r.state === '미확인');
  if (f === 'unsubmitted') return rows.filter((r) => ['미확인', '확인', '진행 중', '보완요청'].includes(r.state));
  if (f === 'review') return rows.filter((r) => ['제출', '재제출', '검토 중'].includes(r.state));
  if (f === 'late') return rows.filter((r) => r.late);
  if (f === 'done') return rows.filter((r) => r.state === '완료');
  return rows;
}

// 문서 초안 6종(규칙 기반 — 입력된 업무 내용·집계만 사용, 없는 내용은 [입력 필요])
export const DRAFT_KINDS = [['guide', '본사 업무안내문'], ['coop', '사업장 협조 요청문'], ['submit', '자료제출 요청 공문'], ['special', '특별점검 실시계획'], ['remind', '미제출 안내문'], ['result', '결과보고서']];
const NEED = '[입력 필요]';
export function orderDraft(kind, { task, sum, rows = [], today }) {
  const d = task.data; const t = d.title || NEED;
  const due = d.dueAt || NEED; const bg = d.background || d.cause || NEED; const req = d.details || NEED;
  const docs = d.needDocs || '(별도 제출자료 없음)'; const form = d.submitForm || '(지정 양식 없음)'; const must = d.mustCheck || '';
  const law = d.relatedLaw ? `관련 근거: ${d.relatedLaw}` : '';
  const head = (x) => `[${x}] ${t}\n작성일: ${today}\n`;
  const lines = {
    guide: [head('업무 안내'), `1. 업무 배경\n${bg}`, `2. 요청 사항\n${req}`, law && `3. ${law}`, `4. 제출 기한: ${due}`, `5. 제출 자료: ${docs}\n   제출 양식: ${form}`, must && `6. 필수 확인사항\n${must}`, '각 사업장은 업무를 확인(접수)한 뒤 진행 상황을 시스템에 기록해 주시기 바랍니다.'],
    coop: [head('협조 요청'), `${bg}에 따라 아래와 같이 협조를 요청드립니다.`, `- 요청 내용: ${req}`, `- 기한: ${due}`, `- 제출 자료: ${docs}`, must && `- 확인 필요: ${must}`, '바쁘시더라도 기한 내 회신 부탁드립니다.'],
    submit: [head('자료제출 요청'), '1. 관련: 본사 안전보건 업무', `2. ${bg}와 관련하여 아래 자료의 제출을 요청합니다.`, `  가. 제출 자료: ${docs}`, `  나. 제출 양식: ${form}`, `  다. 제출 기한: ${due}`, law && `  라. ${law}`, '3. 제출 자료는 시스템의 해당 업무에 첨부하여 주시기 바랍니다.  끝.'],
    special: [head('특별점검 실시계획(안)'), `1. 목적: ${bg}`, `2. 점검 내용: ${req}`, `3. 대상: ${sum ? `${sum.total}개 사업장` : NEED}`, `4. 기간: ${d.startAt || NEED} ~ ${due}`, `5. 점검 결과 제출: ${docs}`, must && `6. 중점 확인사항\n${must}`, '7. 지적사항은 개선조치 업무로 등록하여 완료까지 관리합니다.'],
    remind: [head('미제출 안내'), `${due}까지 제출 요청드린 "${t}" 자료가 아직 제출되지 않았습니다.`, rows.length ? `대상 사업장: ${rows.map((r) => r.siteName || r.code).join(', ')}` : '대상 사업장: (미제출 사업장 없음)', '확인 후 조속히 제출하여 주시기 바랍니다. 제출이 어려운 경우 사유를 기록해 주십시오.'],
    result: [head('처리결과 보고'), `1. 업무 개요: ${req}`, `2. 기한: ${due}`, sum ? `3. 처리 현황(작성일 기준): 대상 ${sum.total}개 사업장 — 완료 ${sum.by['완료']}, 검토 대기 ${sum.reviewWait}, 미제출 ${sum.unsubmitted}, 해당 없음 ${sum.by['해당 없음']}, 기한 초과 ${sum.late}` : `3. 처리 현황: ${NEED}`,
      sum ? `4. 완료율: ${sum.rate === null ? '대상 없음(분모 0)' : `${sum.rate}%`} (${sum.rateNote})` : '', `5. 향후 조치: ${NEED}`, '※ 수치는 시스템 기록 기준이며 확인되지 않은 실적은 포함하지 않았습니다.'],
  }[kind];
  if (!lines) return null;
  return { kind, label: DRAFT_KINDS.find(([k]) => k === kind)[1], text: lines.filter(Boolean).join('\n'), origin: '규칙 기반 초안(입력된 업무 내용·시스템 집계만 사용)', needInput: lines.filter(Boolean).join('\n').includes(NEED), notice: '초안입니다. 담당자가 검토·수정한 뒤 사용하세요. 이 화면에서 이메일·문자·메신저로 발송하지 않습니다.' };
}
