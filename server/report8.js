// 8-M 경영진 종합보고 — 종합상황실 자료를 경영진 보고서 항목으로 연결.
// - 수치는 프로그램 계산(목표·조기경보·현장점검 개선·교육·연간 계획). AI는 쓰지 않는다.
// - 보고서 작성자가 볼 수 있는 자료만 집계(canSee·사업장 범위). 자료가 없으면 0이 아니라 '자료 없음'.
// - 보고서를 만들 때 목록이 내용 파일에 함께 저장되므로, 확정본은 작성 당시의 수치·집계기준을 그대로 보존한다.
import { allRecords, getRecord } from './store.js';
import { fdb } from './firebase.js';
import { canSee } from './access.js';
import { canSeeSite } from './improve3.js';
import { inspectSummary } from './improve4.js';
import { visibleBase } from './command8.js';
import { computeAlerts } from './watch8.js';
import { METRICS, metricValue, evaluateGoal } from '../shared/kpi8.js';
import { eduSummary } from '../shared/watch8.js';
import { planCompare, planSummary, occurrences } from '../shared/plan8.js';
import { kstToday } from '../shared/schema.js';

export const CC8_ITEM_KEYS = ['cc_goals', 'cc_risks', 'cc_improve', 'cc_edu', 'cc_siteperf', 'cc_plan', 'cc_nextplan'];
const S = (v) => (v === null || v === undefined ? '-' : String(v));
const F = (f) => (f && f.value !== null && f.value !== undefined ? f.text : f?.text || '산출 안 함');
const inR = (d, r) => !!d && d >= r.from && d <= r.to;
const siteName = (id) => (id ? getRecord(Number(id))?.data?.name || `사업장 ${id}` : '전사');
const fail = (cols, why) => ({ cols, rows: [], links: [], note: '', empty: `종합상황실 자료를 불러오지 못했습니다(${why}). 다시 집계하세요.` });

async function goals(user, range) {
  const cols = ['목표', '대상', '목표값', '실적(보고 기간)', '평가'];
  const year = Number(range.to.slice(0, 4));
  const all = (await fdb().collection('cc8_goals').where('year', '==', year).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => !g.deletedAt && (!g.site || canSeeSite(user, g.site)));
  const today = kstToday();
  const r = { ...range, partial: range.to > today };
  const ins = new Map();
  const rows = [];
  for (const g of all) {
    const m = METRICS.find((x) => x.k === g.metric); if (!m) continue;
    let iv = null;
    if (m.sourceType === 'inspect') { const k = g.site || 'all'; if (!ins.has(k)) ins.set(k, await inspectSummary(user, { from: range.from, to: range.to, site: g.site })); iv = ins.get(k); }
    const base = visibleBase(user, g.site ? [Number(g.site)] : []);
    const actual = metricValue(g.metric, base.list, range, { today, ins: iv });
    const ev = evaluateGoal(g, actual, r);
    const tgt = g.direction === 'range' ? `${g.target}~${g.targetMax}${g.unit || m.unit || ''}` : g.direction === 'observe' ? '관찰' : `${g.direction === 'down' ? '≤' : g.direction === 'up' ? '≥' : '='} ${g.target}${g.unit || m.unit || ''}`;
    rows.push([g.title || m.label, siteName(g.site), tgt, actual?.value === null || actual?.value === undefined ? (actual?.text || '실적 없음') : `${actual.value}${m.unit || ''}`, `${ev.status}${ev.note ? `(${ev.note})` : ''}`]);
  }
  return { cols, rows, links: rows.map(() => null), note: `${year}년 목표 · 실적은 보고 기간(${range.from} ~ ${range.to}) 기준 프로그램 계산`, empty: `${year}년 등록된 안전보건 목표 없음(목표 미설정 — 달성률 산출 안 함)` };
}
async function risks(user) {
  const cols = ['등급', '유형', '대상', '내용', '처리상태'];
  const { alerts, prioOk } = await computeAlerts(user, []);
  const open = alerts.filter((a) => !a.resolved && ['긴급 확인', '우선 검토'].includes(a.level));
  const rows = open.slice(0, 50).map((a) => [a.level, a.typeLabel, a.siteName || a.equipment || a.place || '전사', a.title || a.summary || '', a.status || '신규']);
  return { cols, rows, links: rows.map(() => null), note: [`작성 시점 미해결 경보(긴급 확인·우선 검토) ${open.length}건 — 규칙 기반 경보이며 사고 확률이 아님`, prioOk ? '' : '현장점검 자료를 읽지 못해 점검 기반 경보는 빠짐'].filter(Boolean).join(' · '), empty: '작성 시점 미해결 긴급·우선 경보 없음(자료 부족 사업장은 조기경보 화면에서 별도 확인)' };
}
async function improve(user, range) {
  const cols = ['구분', '점검', '위험요인', '개선요청', '완료', '미완료', '기한 초과', '개선 완료율'];
  const s = await inspectSummary(user, { from: range.from, to: range.to });
  if (!s.any) return { cols, rows: [], links: [], note: '', empty: '보고 기간 현장점검 기록 없음(개선실적 0건이 아니라 자료 없음)' };
  const row = (label, m) => [label, S(m.inspections), S(m.hazards), S(m.requested), S(m.done), S(m.open), S(m.overdue), F(m.doneRate)];
  return { cols, rows: [row('전체', s.total), ...s.sites.map((x) => row(x.label, x))], links: [], note: '현장점검·개선조치 기록 기준(7·7.5단계). 점검 없음·자료 부족 사업장은 비율로 비교하지 않음', empty: '' };
}
async function edu(user, range) {
  const cols = ['구분', '계획', '실시(기록)', '비고'];
  const year = Number(range.to.slice(0, 4));
  const plans = (await fdb().collection('cc8_edu').where('year', '==', year).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.deletedAt && (!p.site || canSeeSite(user, p.site)));
  if (!plans.length) return { cols, rows: [], links: [], note: '', empty: `${year}년 교육계획 없음(교육실적 0건이 아니라 계획 미등록)` };
  const getRec = (id) => { const r = getRecord(Number(id)); return r && !r.deletedAt && canSee(user, r) ? r : null; };
  const sm = eduSummary(plans, getRec, { today: kstToday(), year });
  const heldIn = plans.filter((p) => p.held?.at && inR(p.held.at, range) && p.status !== '취소');
  const rows = [
    ['보고 기간 실시', '-', String(heldIn.length), `참석 ${heldIn.reduce((a, p) => a + Number(p.held.count || 0), 0)}명 · ${Math.round(heldIn.reduce((a, p) => a + Number(p.held.hours || 0), 0) * 10) / 10}시간(실시 기록 합계)`],
    [`${year}년 교육진행률`, '-', '-', `${F(sm.progress)} — ${sm.progressNote}`],
    [`${year}년 자료 준비율`, '-', '-', `${F(sm.prepared)} — 자료 준비는 교육 실시가 아님`],
    ...sm.byType.map((t) => [t.k, String(t.plans), String(t.held), '']),
  ];
  return { cols, rows, links: [], note: '교육 실시는 담당자가 기록한 실시일·인원·시간으로만 집계(교육자료 제작 ≠ 교육 실시)', empty: '' };
}
async function siteperf(user, range) {
  const cols = ['사업장', '배정 업무', '완료', '기한 초과', '현장점검', '개선 완료율', '교육 실시', '자료 상태'];
  const sites = allRecords({ type: 'site' }).filter((s) => !s.deletedAt && !s.demo && canSeeSite(user, s.id));
  if (!sites.length) return { cols, rows: [], links: [], note: '', empty: '볼 수 있는 사업장 없음' };
  const s = await inspectSummary(user, { from: range.from, to: range.to });
  const insBy = new Map((s.sites || []).map((x) => [String(x.key), x]));
  const year = Number(range.to.slice(0, 4));
  const eduPlans = (await fdb().collection('cc8_edu').where('year', '==', year).get()).docs.map((d) => d.data()).filter((p) => !p.deletedAt && p.held?.at && inR(p.held.at, range));
  const today = kstToday();
  const tasks = allRecords({ type: 'task' }).filter((t) => !t.deletedAt && !t.demo && canSee(user, t) && t.data.site);
  const rows = sites.sort((a, b) => String(a.data.name).localeCompare(String(b.data.name))).map((site) => {
    const my = tasks.filter((t) => Number(t.data.site) === site.id && (inR(String(t.createdAt || '').slice(0, 10), range) || inR(t.data.dueAt, range)));
    const done = my.filter((t) => (t.data.flow ? t.data.flow === '최종 완료' : t.data.status === '완료'));
    const late = my.filter((t) => !done.includes(t) && t.data.dueAt && t.data.dueAt < (range.to < today ? range.to : today) && !['해당 없음 승인', '취소'].includes(t.data.flow) && !['보류', '해당 없음'].includes(t.data.status));
    const iv = insBy.get(String(site.id));
    const e = eduPlans.filter((p) => Number(p.site) === site.id);
    const insN = iv ? iv.inspections : null;
    return [site.data.name, String(my.length), String(done.length), String(late.length), insN === null || insN === undefined ? '-' : String(insN), iv ? F(iv.doneRate) : '자료 없음', String(e.length), iv ? iv.status || '' : '점검 없음'];
  });
  return { cols, rows, links: rows.map(() => null), note: '사업장 순서는 이름순(순위·평가 아님). 점검 없음·자료 부족 사업장은 안전하다는 뜻이 아님. 전사 교육은 사업장 열에 포함하지 않음', empty: '' };
}
async function planItems(user, year) {
  return (await fdb().collection('cc8_plan').where('year', '==', year).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((it) => !it.deletedAt && (it.site === null || it.site === undefined || canSeeSite(user, it.site)));
}
async function plan(user, range) {
  const cols = ['업무구분', '업무', '주기', '계획(기한 도래)', '완료', '기한 후 완료', '미완료', '권장사항'];
  const year = Number(range.to.slice(0, 4));
  const items = await planItems(user, year);
  if (!items.length) return { cols, rows: [], links: [], note: '', empty: `${year}년 연간 업무계획 없음(계획 미등록 — 실적 0이 아님)` };
  const taskOf = (id) => { const t = getRecord(Number(id)); return t && !t.deletedAt && canSee(user, t) ? t : null; };
  const c = planCompare(items, { year, today: range.to < kstToday() ? range.to : kstToday(), taskOf });
  const sm = planSummary(items, { today: range.to < kstToday() ? range.to : kstToday(), taskOf });
  const rows = c.rows.map((r) => [r.category, r.title, r.cycle, String(r.planned), String(r.done), String(r.lateDone), String(r.missed), r.advice.join(' / ')]);
  rows.push(['합계', '-', '-', String(c.total.planned), String(c.total.done), String(c.total.lateDone), String(c.total.missed), c.total.rate === null ? '대상 없음(분모 0)' : `계획 대비 ${c.total.rate}%`]);
  return { cols, rows, links: rows.map(() => null), note: `${c.until}까지 기한이 온 회차 기준 · 법정 주기 확정 전 ${sm.unconfirmed}건 · ${c.note}`, empty: '' };
}
async function nextplan(user, range) {
  const cols = ['업무구분', '업무', '주기', '시작', '마감', '사업장', '상태', '권장사항'];
  const year = Number(range.to.slice(0, 4)) + 1;
  const items = await planItems(user, year);
  if (!items.length) return { cols, rows: [], links: [], note: '', empty: `${year}년 업무계획(안) 없음 — 연간 업무계획 화면에서 다음 연도 초안을 만드세요` };
  const rows = items.sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))).map((it) => [it.category, it.title, it.cycle, it.startDate || '-', it.dueDate || '-', siteName(it.site), `${it.draft ? '초안' : '확정'}${it.legalCycle && !it.cycleConfirmed?.at ? ' · 법정 주기 확정 전' : ''}`, (it.advice || []).join(' / ')]);
  return { cols, rows, links: rows.map(() => null), note: `${year}년 계획 ${items.length}건(초안 ${items.filter((x) => x.draft).length}건) · 회차 ${items.reduce((a, it) => a + occurrences(it).length, 0)}회`, empty: '' };
}
const BUILDERS = {
  cc_goals: [goals, ['목표', '대상', '목표값', '실적(보고 기간)', '평가']], cc_risks: [risks, ['등급', '유형', '대상', '내용', '처리상태']], cc_improve: [improve, ['구분', '점검', '위험요인', '개선요청', '완료', '미완료', '기한 초과', '개선 완료율']],
  cc_edu: [edu, ['구분', '계획', '실시(기록)', '비고']], cc_siteperf: [siteperf, ['사업장', '배정 업무', '완료', '기한 초과', '현장점검', '개선 완료율', '교육 실시', '자료 상태']],
  cc_plan: [plan, ['업무구분', '업무', '주기', '계획(기한 도래)', '완료', '기한 후 완료', '미완료', '권장사항']], cc_nextplan: [nextplan, ['업무구분', '업무', '주기', '시작', '마감', '사업장', '상태', '권장사항']],
};
// 필요한 항목만 계산. 하나가 실패해도 나머지는 만든다(실패 항목은 '불러오지 못함'으로 표시 — 0으로 채우지 않음)
export async function cc8ReportLists(range, user, keys) {
  const out = {};
  for (const k of keys.filter((x) => BUILDERS[x])) {
    const [fn, cols] = BUILDERS[k];
    try { out[k] = await fn(user, range); } catch (e) { out[k] = fail(cols, String(e?.message || e).slice(0, 80)); }
  }
  return out;
}
