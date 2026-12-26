// 3-6 경영진 업무보고 — 종류·항목·통계·그래프·문서 구성(서버·화면 공용)
// 원칙: 등록된 자료로만 집계한다(실적을 지어내지 않음). 자료가 아예 없으면 '데이터 없음'(0건과 구분),
// 이전 기간 값이 0이면 증감률을 계산하지 않는다. 모든 통계에 집계 범위·출처를 붙인다. DEMO 자료는 집계에서 뺀다.
import { kstDateOf, kstToday, titleOf, taskStats, FLOW_CLOSED } from './schema.js';
import { incidentDate, effectiveDates, sitePerformance } from './dashboard.js';
import { wrapText } from './creative.js';

export const NEEDS_INPUT = '(담당자 작성 필요)';
export const EXEC_STATUS = ['작성 중', '검토 완료', '확정'];
export const ORIGIN = { auto: '자동 집계', staff: '담당자 작성', ai: 'AI 초안(검토 전)' };

// ───────── 보고 형식 ─────────
export const SUMMARY_FORMATS = {
  a4: 'A4 1쪽 핵심 요약',
  ppt1: 'PPT 1장 요약',
  ppt3: 'PPT 3장 요약',
  ppt5: 'PPT 5장 요약',
  detail: '상세 보고서',
};
export const OUTPUT_FORMATS = { pptx: 'PPTX', xlsx: 'Excel', pdf: 'PDF', docx: 'Word', txt: '텍스트', html: '인쇄용 HTML' }; // 8-M 인쇄용 HTML 추가
export const PPT_RATIOS = { '16:9': '와이드(16:9)', '4:3': '표준(4:3)' }; // 8-M
// 형식별 가능한 출력(인쇄는 화면 인쇄 보기에서)
export const FORMAT_OUTPUTS = { a4: ['pdf', 'docx', 'txt', 'xlsx', 'html'], ppt1: ['pptx', 'pdf', 'txt', 'html'], ppt3: ['pptx', 'pdf', 'txt', 'html'], ppt5: ['pptx', 'pdf', 'txt', 'html'], detail: ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'html'] };

// ───────── 그래프 7종 ─────────
export const CHART_TYPES = { bar: '세로 막대', hbar: '가로 막대', line: '꺾은선(추이)', stacked: '누적 막대(추이)', doughnut: '도넛(구성비)', table: '표', kpi: '숫자 카드' };
// 추이 그래프(꺾은선·누적 막대)는 기간 집계형 통계에서만 가능
export const TREND_CHARTS = ['line', 'stacked'];

// ───────── 통계 14종 ─────────
// kind: count(기간 집계, 이전 기간과 비교) / point(시점 현황, 작성 시점 기준) / rate(비율 %)
export const STATS = [
  { key: 'info_new', label: '신규 수집·등록 정보', unit: '건', kind: 'count', source: '안전보건 정보 + 자동 정보 수집함(정식 등록된 수집 자료는 정보로 한 번만 집계)', basis: '등록일·수집일', chart: 'bar' },
  { key: 'law_changes', label: '법령·제도 변경사항', unit: '건', kind: 'count', source: '법령·제도 변경사항', basis: '시행일 → 공포일 → 등록일 순으로 한 구분에만 집계', chart: 'doughnut' },
  { key: 'law_applicable', label: '당사 적용 법령 변경', unit: '건', kind: 'count', source: '법령·제도 변경사항 중 당사 적용 여부 = 적용 대상·일부 적용', basis: '위와 같음', chart: 'bar' },
  { key: 'incidents', label: '재해사례(발생·공개 기준)', unit: '건', kind: 'count', source: '중대재해 및 산업재해 사례(동일 사고의 선행 자료 제외)', basis: '발생일 → 공개일(날짜 미상은 제외)', chart: 'line' },
  { key: 'incidents_industry', label: '업종별 재해사례', unit: '건', kind: 'count', source: '재해사례 업종 분류(복수 업종은 각 업종에 집계)', basis: '발생일 → 공개일', chart: 'hbar' },
  { key: 'tasks_assigned', label: '후속조치 업무 배정', unit: '건', kind: 'count', source: '업무 및 후속조치(공통 업무는 사업장별 업무로 집계)', basis: '등록일', chart: 'bar' },
  { key: 'tasks_done', label: '후속조치 업무 완료', unit: '건', kind: 'count', source: '업무 및 후속조치(최종 완료·완료)', basis: '실제 완료일·최종 확인일', chart: 'stacked' },
  { key: 'tasks_overdue', label: '기한 초과 미완료 업무', unit: '건', kind: 'count', source: '업무 및 후속조치(종료·보류·초안 제외)', basis: '기간 마지막 날 기준 미완료이면서 완료 예정일이 지난 업무', chart: 'bar' },
  { key: 'site_rate', label: '사업장 후속조치 이행률', unit: '%', kind: 'point', source: '사업장별 배정 업무(이행률 = 최종 완료 ÷ (대상 − 해당 없음 승인 − 취소))', basis: '작성 시점 현황(순위·평가 아님)', chart: 'hbar' },
  { key: 'ra', label: '위험성평가 업무', unit: '건', kind: 'count', source: '위험성평가 자료', basis: '등록일 또는 예정일', chart: 'bar' },
  { key: 'cert', label: '인정·재인정 진행 현황', unit: '개소', kind: 'point', source: '사업장별 인정현황', basis: '작성 시점 진행 상태(공식 심사점수와 다름)', chart: 'table' },
  { key: 'ppt', label: '교육 PPT 제작', unit: '건', kind: 'count', source: '교육 PPT(제작은 법정교육 실시가 아님)', basis: '등록일', chart: 'bar' },
  { key: 'creative', label: '홍보물 제작(포스터·웹툰 등)', unit: '건', kind: 'count', source: '홍보물 제작', basis: '등록일', chart: 'doughnut' },
  { key: 'obligations_confirmed', label: '법규 이행 확인 완료', unit: '건', kind: 'count', source: '법규 이행관리(관리자가 증빙 확인한 항목)', basis: '이행 확인일', chart: 'bar' },
  { key: 'obligations_late', label: '기한 경과 법규 이행 항목', unit: '건', kind: 'point', source: '법규 이행관리(해당 없음·이행 확인 완료 제외)', basis: '작성 시점 법정기한(없으면 내부 목표일) 경과', chart: 'hbar' },
  { key: 'contents_done', label: '콘텐츠 제작 완료', unit: '건', kind: 'count', source: '안전보건 콘텐츠(상태 제작 완료·배포 완료)', basis: '최종 수정일(완료일 필드 없음)', chart: 'bar' },
];
export const STAT = Object.fromEntries(STATS.map((s) => [s.key, s]));

// ───────── 월간 보고 항목 20종(관리자가 이름·사용 여부·순서 편집) ─────────
export const MONTHLY_ITEMS = [
  { key: 'overview', label: '업무 총괄 요약', stats: ['info_new', 'law_changes', 'incidents', 'tasks_done', 'tasks_overdue', 'site_rate'], chart: 'kpi' },
  { key: 'issues', label: '주요 안전보건 이슈', stats: [], list: 'issues' },
  { key: 'changes', label: '이전 보고 대비 주요 변경', stats: [], list: 'changes' }, // 5.5-K
  { key: 'exec_check', label: '경영진 확인 필요사항', stats: [], list: 'exec_check' },
  { key: 'info', label: '신규 수집 정보 현황', stats: ['info_new'] },
  { key: 'policy', label: '산업안전보건 정책 동향', stats: [], list: 'policy' },
  { key: 'law', label: '법령·제도 변경사항', stats: ['law_changes'], list: 'law' },
  { key: 'law_response', label: '당사 적용 법령 대응 현황', stats: ['law_applicable'], list: 'law_response' },
  { key: 'incidents', label: '재해사례 동향', stats: ['incidents'], list: 'incidents' },
  { key: 'serious', label: '중대재해 현황', stats: [], list: 'serious', defaultOff: true },
  { key: 'incidents_industry', label: '업종별 재해사례', stats: ['incidents_industry'] },
  { key: 'risk_factors', label: '업종별 주요 위험요인(등록 재해사례 기준)', stats: [], list: 'risk_factors' },
  { key: 'progress', label: '주요 업무 추진실적(계획 대비)', stats: ['tasks_done'], list: 'progress' },
  { key: 'tasks', label: '후속조치 배정·완료', stats: ['tasks_assigned', 'tasks_done'] },
  { key: 'overdue', label: '기한 초과·지연 업무', stats: ['tasks_overdue'], list: 'overdue' },
  { key: 'sites', label: '사업장별 이행 현황', stats: ['site_rate'], list: 'sites' },
  { key: 'ra', label: '위험성평가 진행', stats: ['ra'], list: 'ra' },
  { key: 'cert', label: '인정·재인정 준비 현황', stats: ['cert'], list: 'cert' },
  { key: 'ppt', label: '교육 PPT 제작 실적', stats: ['ppt'], list: 'ppt' },
  { key: 'creative', label: '홍보물 제작 실적', stats: ['creative'], list: 'creative' },
  { key: 'contents', label: '안전보건 콘텐츠 제작 완료', stats: ['contents_done'], list: 'contents' },
  { key: 'obligations', label: '법규 이행 현황', stats: ['obligations_confirmed', 'obligations_late'], defaultOff: true }, // 5-N: 기존 월간 보고 구성은 그대로(관리자가 켜면 포함)
  { key: 'collect', label: '자동 정보 수집 운영 현황', stats: [], list: 'collect' },
  { key: 'held', label: '미수행·보류 업무와 사유', stats: [], list: 'held' },
  // 8-M 종합상황실 연결 항목(기존 월간 보고 구성은 그대로 — 관리자가 켜거나 8-M 보고 종류에서 사용)
  { key: 'yoy', label: '전년 동기 비교', stats: [], list: 'yoy', defaultOff: true },
  { key: 'carry', label: '이전 보고 미완료 업무의 진행결과', stats: [], list: 'carry', defaultOff: true },
  { key: 'cc_goals', label: '안전보건목표 대비 실적', stats: [], list: 'cc_goals', defaultOff: true },
  { key: 'cc_risks', label: '주요 미해결 위험요인(조기경보)', stats: [], list: 'cc_risks', defaultOff: true },
  { key: 'cc_improve', label: '점검 및 개선조치 실적', stats: [], list: 'cc_improve', defaultOff: true },
  { key: 'cc_edu', label: '교육실적(실시 기록 기준)', stats: [], list: 'cc_edu', defaultOff: true },
  { key: 'cc_siteperf', label: '사업장별 성과분석', stats: [], list: 'cc_siteperf', defaultOff: true },
  { key: 'cc_plan', label: '연간 업무계획 대비 실적', stats: [], list: 'cc_plan', defaultOff: true },
  { key: 'cc_nextplan', label: '다음 연도 업무계획(안)', stats: [], list: 'cc_nextplan', defaultOff: true },
  { key: 'proposals', label: '개선 제안사항', stats: [], staff: true },
  { key: 'next', label: '다음 기간 주요 일정', stats: [], list: 'next' },
  { key: 'opinion', label: '종합 검토 의견', stats: [], staff: true },
  { key: 'sources', label: '근거자료 및 출처', stats: [], list: 'sources' },
];
// 5.5-K 사내 자료 없이 외부 안전보건 동향 중심으로 만들 때의 항목·지표
export const EXTERNAL_ITEMS = ['issues', 'changes', 'policy', 'law', 'incidents', 'serious', 'incidents_industry', 'risk_factors', 'proposals', 'opinion', 'sources'];
export const EXTERNAL_KPIS = ['info_new', 'law_changes', 'incidents'];
export const ITEM = Object.fromEntries(MONTHLY_ITEMS.map((i) => [i.key, i]));

// ───────── 보고서 종류 11종 ─────────
const ALL = MONTHLY_ITEMS.map((i) => i.key);
export const REPORT_KINDS = {
  '월간 업무보고': { period: 'month', items: 'monthly' },
  '주간 업무보고': { period: 'week', items: ['overview', 'issues', 'law', 'incidents', 'tasks', 'overdue', 'next', 'opinion'] },
  '분기 업무보고': { period: 'quarter', items: 'monthly' },
  '반기 업무보고': { period: 'half', items: 'monthly' },
  '연간 업무보고': { period: 'year', items: 'monthly' },
  '법령 개정 대응 보고': { period: 'month', items: ['overview', 'law', 'law_response', 'issues', 'next', 'opinion'] },
  '재해사례 동향 보고': { period: 'quarter', items: ['incidents', 'incidents_industry', 'issues', 'proposals', 'opinion'] },
  '위험성평가·인정심사 현황 보고': { period: 'quarter', items: ['ra', 'cert', 'overdue', 'next', 'opinion'] },
  '사업장 이행 현황 보고': { period: 'month', items: ['sites', 'tasks', 'overdue', 'held', 'opinion'] },
  '교육·홍보 실적 보고': { period: 'quarter', items: ['ppt', 'creative', 'contents', 'opinion'] },
  '법규 이행 현황 보고': { period: 'quarter', items: ['obligations', 'law_response', 'next', 'opinion'] }, // 5-N
  '수시 보고(특정 주제)': { period: 'month', items: ['issues', 'proposals', 'opinion'] },
  '일일 업무보고': { period: 'day', items: ['issues', 'exec_check', 'law', 'incidents', 'tasks', 'overdue', 'next', 'opinion'] }, // 5.5-K
  '중대재해 특별보고': { period: 'month', items: ['serious', 'changes', 'incidents_industry', 'risk_factors', 'exec_check', 'proposals', 'opinion', 'sources'] },
  '업무 추진현황 보고': { period: 'month', items: ['overview', 'progress', 'tasks', 'overdue', 'held', 'sites', 'next', 'opinion'] },
  '경영진 1페이지 요약': { period: 'month', items: ['overview', 'exec_check', 'issues', 'opinion'], mode: 'a4' },
  // 8-M 종합상황실 연결 보고 5종
  '사업장별 성과분석': { period: 'quarter', items: ['cc_siteperf', 'sites', 'cc_improve', 'overdue', 'opinion'] },
  '안전보건목표 달성현황': { period: 'quarter', items: ['overview', 'cc_goals', 'yoy', 'progress', 'opinion'] },
  '주요 미해결 위험요인 보고': { period: 'month', items: ['cc_risks', 'risk_factors', 'overdue', 'exec_check', 'opinion'] },
  '개선조치 추진실적': { period: 'quarter', items: ['cc_improve', 'tasks', 'overdue', 'carry', 'held', 'opinion'] },
  '다음 연도 업무계획': { period: 'year', items: ['cc_plan', 'cc_nextplan', 'cc_edu', 'cc_goals', 'proposals', 'opinion'] },
};
// 8-M 전년 동기(같은 기간을 1년 앞으로, 2/29 → 2/28)
const backYear = (d) => { const y = Number(d.slice(0, 4)) - 1; const md = d.slice(5) === '02-29' ? '02-28' : d.slice(5); return `${y}-${md}`; };
export const yoyRange = (r) => ({ from: backYear(r.from), to: backYear(r.to) });
export const PERIOD_LABEL = { day: '일', week: '주', month: '월', quarter: '분기', half: '반기', year: '연' };

// ───────── 날짜·기간 ─────────
const D = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const endOfMonth = (y, m) => iso(new Date(Date.UTC(y, m, 0))); // m: 1~12
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(D(s).getTime());
// 종류의 기본 기간: 작성일 기준 직전 기간(월간 → 지난달)
export function defaultPeriod(kind, today = kstToday()) {
  const p = REPORT_KINDS[kind]?.period || 'month';
  const [y, m] = today.split('-').map(Number);
  if (p === 'day') { const y1 = addDays(today, -1); return { from: y1, to: y1 }; }
  if (p === 'week') { const dow = (D(today).getUTCDay() + 6) % 7; const mon = addDays(today, -dow - 7); return { from: mon, to: addDays(mon, 6) }; }
  if (p === 'month') { const pm = m === 1 ? 12 : m - 1; const py = m === 1 ? y - 1 : y; return { from: `${py}-${String(pm).padStart(2, '0')}-01`, to: endOfMonth(py, pm) }; }
  if (p === 'quarter') { let q = Math.floor((m - 1) / 3) - 1; let qy = y; if (q < 0) { q = 3; qy -= 1; } const sm = q * 3 + 1; return { from: `${qy}-${String(sm).padStart(2, '0')}-01`, to: endOfMonth(qy, sm + 2) }; }
  if (p === 'half') { const h = m <= 6 ? { y: y - 1, s: 7 } : { y, s: 1 }; return { from: `${h.y}-${String(h.s).padStart(2, '0')}-01`, to: endOfMonth(h.y, h.s + 5) }; }
  return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
}
const isMonthAligned = (r) => r.from.endsWith('-01') && r.to === endOfMonth(Number(r.to.slice(0, 4)), Number(r.to.slice(5, 7)));
const monthsIn = (r) => (Number(r.to.slice(0, 4)) - Number(r.from.slice(0, 4))) * 12 + Number(r.to.slice(5, 7)) - Number(r.from.slice(5, 7)) + 1;
const shiftMonths = (s, n) => { const d = D(s); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return iso(d); };
// 바로 이전 같은 길이 기간(월 단위 기간은 달력 월 기준)
export function prevRange(r) {
  if (isMonthAligned(r)) { const n = monthsIn(r); const from = shiftMonths(r.from, -n); const e = shiftMonths(r.from, -1); return { from, to: endOfMonth(Number(e.slice(0, 4)), Number(e.slice(5, 7))) }; }
  const len = Math.round((D(r.to) - D(r.from)) / 86400000) + 1;
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}
// 추이용: 기간 끝에서 거슬러 올라간 6개 구간(월 단위 기간은 월별, 1년 이상은 분기별 아님 — 단순 월별 6개)
export function trendRanges(r, n = 6) {
  if (isMonthAligned(r)) {
    const out = []; for (let i = n - 1; i >= 0; i--) { const s = shiftMonths(`${r.to.slice(0, 7)}-01`, -i); out.push({ from: s, to: endOfMonth(Number(s.slice(0, 4)), Number(s.slice(5, 7))), label: `${Number(s.slice(5, 7))}월` }); }
    return out;
  }
  const out = []; let cur = r;
  for (let i = 0; i < n; i++) { out.unshift({ ...cur, label: `${cur.from.slice(5).replace('-', '/')}~` }); cur = prevRange(cur); }
  return out;
}
export const rangeText = (r) => `${r.from} ~ ${r.to}(한국 표준시)`;

// ───────── 집계 ─────────
const kd = (iso2) => kstDateOf(iso2);
const inR = (d, r) => !!d && d >= r.from && d <= r.to;
const isDone = (t) => (t.data.flow ? t.data.flow === '최종 완료' : t.data.status === '완료');
const doneAt = (t) => (t.data.flow ? t.data.finalAt || t.data.doneAt || kd(t.updatedAt) : t.data.doneAt || kd(t.updatedAt));
function taskUnits(tasks) { const parents = new Set(tasks.map((t) => Number(t.data.parentTask)).filter(Boolean)); return tasks.filter((t) => !parents.has(t.id)); }
const tally = (list, f) => { const m = new Map(); for (const r of list) for (const k of [].concat(f(r))) m.set(k || '미분류', (m.get(k || '미분류') || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
const lawDates = (r) => ({ eff: effectiveDates(r), prom: r.data.promulgatedAt || '', created: kd(r.createdAt) });
const lawClass = (r, rg) => { const x = lawDates(r); return x.eff.some((d) => inR(d, rg)) ? '기간 내 시행' : inR(x.prom, rg) ? '기간 내 공포' : inR(x.created, rg) ? '기간 내 등록(공포·시행 이전 등)' : null; };
function incidentSet(ctx, rg) { const inc = ctx.list('incident').filter((x) => inR(incidentDate(x), rg)); return inc.filter((x) => !inc.some((y) => Number(y.data.parentIncident) === x.id)); }
function overdueAt(ctx, day) {
  return taskUnits(ctx.list('task')).filter((t) => {
    if (kd(t.createdAt) > day) return false;
    if (isDone(t) && doneAt(t) <= day) return false;
    if (t.data.flow && (['해당 없음 승인', '취소', '초안'].includes(t.data.flow))) return false;
    if (!t.data.flow && ['보류', '해당 없음'].includes(t.data.status)) return false;
    if (isDone(t) && !doneAt(t)) return false;
    return !!t.data.dueAt && t.data.dueAt < day;
  });
}

// 통계 하나 계산 → { value(null=데이터 없음), breakdown, count(set) }
const COMPUTE = {
  info_new: (c, r) => { const info = c.list('info').filter((x) => inR(kd(x.createdAt), r)); const inbox = c.list('inbox').filter((x) => x.data.status !== '정식 등록' && x.data.status !== '제외' && inR(x.data.collectedAt ? kd(x.data.collectedAt) : kd(x.createdAt), r)); return { set: [...info, ...inbox], breakdown: [...tally(info, (x) => (x.data.infoTypes?.length ? x.data.infoTypes[0] : '미분류')), ...(inbox.length ? [['자동 수집함(정식 등록 전)', inbox.length]] : [])] }; },
  law_changes: (c, r) => { const set = c.list('law_change').filter((x) => lawClass(x, r)); return { set, breakdown: tally(set, (x) => lawClass(x, r)) }; },
  law_applicable: (c, r) => { const set = c.list('law_change').filter((x) => lawClass(x, r) && ['적용 대상', '일부 적용'].includes(x.data.applicability)); return { set, breakdown: tally(set, (x) => (x.data.responseNeeded ? (x.data.responseDone ? '대응 완료' : '대응 필요(진행 중)') : '대응 필요 여부 미지정')) }; },
  incidents: (c, r) => { const set = incidentSet(c, r); return { set, breakdown: tally(set, (x) => x.data.accidentType || '미분류') }; },
  incidents_industry: (c, r) => { const set = incidentSet(c, r); return { set, breakdown: tally(set, (x) => (x.data.industries?.length ? x.data.industries : ['미분류'])) }; },
  tasks_assigned: (c, r) => { const set = taskUnits(c.list('task')).filter((t) => inR(kd(t.createdAt), r) && t.data.flow !== '초안'); return { set, breakdown: tally(set, (t) => t.data.workKind || t.data.taskType || '미분류') }; },
  tasks_done: (c, r) => { const set = taskUnits(c.list('task')).filter((t) => isDone(t) && inR(doneAt(t), r)); return { set, breakdown: tally(set, (t) => t.data.workKind || t.data.taskType || '미분류') }; },
  tasks_overdue: (c, r) => { const day = r.to < c.today ? addDays(r.to, 1) : c.today; const set = overdueAt(c, day); return { set, breakdown: tally(set, (t) => (c.get(t.data.site) ? titleOf(c.get(t.data.site)) : '본사·공통')) }; },
  site_rate: (c) => { const kids = c.list('task').filter((t) => t.data.parentTask && t.data.site); const perf = sitePerformance(c.list, { today: c.today }); return { set: perf, value: kids.length ? taskStats(kids, c.today).rate : null, breakdown: perf.map((p) => [titleOf(p.site), p.rate]), rows: perf.map((p) => [titleOf(p.site), p.assigned, p.done, p.overdue, p.rate === null ? '대상 없음' : `${p.rate}%`]) }; },
  ra: (c, r) => { const set = c.list('ra').filter((x) => inR(kd(x.createdAt), r) || inR(x.data.dueAt, r)); return { set, breakdown: tally(set, (x) => x.data.section || '미분류') }; },
  cert: (c) => { const set = c.list('cert'); return { set, breakdown: tally(set, (x) => x.data.status || '확인 필요') }; },
  ppt: (c, r) => { const set = c.list('ppt').filter((x) => inR(kd(x.createdAt), r)); return { set, breakdown: tally(set, (x) => x.data.status || '미분류') }; },
  creative: (c, r) => { const set = c.list('creative').filter((x) => inR(kd(x.createdAt), r)); return { set, breakdown: tally(set, (x) => x.data.kind || '미분류') }; },
  obligations_confirmed: (c, r) => { const set = c.list('obligation').filter((x) => x.data.status === '이행 확인 완료' && inR(kd(x.data.confirmedAt), r)); return { set, breakdown: tally(set, (x) => (c.get(x.data.site) ? titleOf(c.get(x.data.site)) : '사업장 미지정')) }; },
  obligations_late: (c) => { const set = c.list('obligation').filter((x) => { const d = String(x.data.legalDue || x.data.dueAt || '').slice(0, 10); return d && d < c.today && !['해당 없음', '이행 확인 완료'].includes(x.data.status); }); return { set, breakdown: tally(set, (x) => (c.get(x.data.site) ? titleOf(c.get(x.data.site)) : '사업장 미지정')) }; },
  contents_done: (c, r) => { const set = c.list('content').filter((x) => ['제작 완료', '배포 완료'].includes(x.data.status) && inR(kd(x.updatedAt), r)); return { set, breakdown: tally(set, (x) => x.data.contentType || '미분류') }; },
};
// 통계별로 '자료가 하나라도 등록되어 있는지' 판단하는 유형(없으면 데이터 없음)
const SOURCE_TYPES = { obligations_confirmed: ['obligation'], obligations_late: ['obligation'], info_new: ['info', 'inbox'], law_changes: ['law_change'], law_applicable: ['law_change'], incidents: ['incident'], incidents_industry: ['incident'], tasks_assigned: ['task'], tasks_done: ['task'], tasks_overdue: ['task'], site_rate: ['task'], ra: ['ra'], cert: ['cert'], ppt: ['ppt'], creative: ['creative'], contents_done: ['content'] };

// ctx: { list(type) — DEMO·삭제 제외 자료, get(id), demoCount(type), today }
export function computeStats(ctx, range, keys = STATS.map((s) => s.key)) {
  const prev = prevRange(range);
  const out = {};
  for (const key of keys) {
    const def = STAT[key]; const types = SOURCE_TYPES[key];
    const all = types.flatMap((t) => ctx.list(t));
    const demo = types.reduce((a, t) => a + (ctx.demoCount?.(t) || 0), 0);
    const first = all.map((x) => kd(x.createdAt)).filter(Boolean).sort()[0] || null;
    const base = { key, label: def.label, unit: def.unit, kind: def.kind, source: def.source, basis: def.basis, range, demoExcluded: demo, firstDate: first };
    if (!all.length) { out[key] = { ...base, value: null, prev: null, noData: true, note: '등록된 자료 없음(데이터 없음 — 0건과 다름)', breakdown: [], trend: [] }; continue; }
    const cur = COMPUTE[key](ctx, range);
    const value = cur.value !== undefined ? cur.value : cur.set.length;
    let prevVal = null; let prevNote = '';
    if (def.kind === 'count') {
      if (first && first > prev.to) prevNote = '이전 기간에는 등록 자료 없음(비교 불가)';
      else prevVal = COMPUTE[key](ctx, prev).set.length;
    } else prevNote = '시점 현황 — 이전 기간 비교 안 함';
    const tr = def.kind === 'count' ? trendRanges(range).map((t) => ({ label: t.label, from: t.from, to: t.to, value: first && first > t.to ? null : COMPUTE[key](ctx, t).set.length, breakdown: first && first > t.to ? [] : COMPUTE[key](ctx, t).breakdown.slice(0, 5) })) : [];
    out[key] = { ...base, value, prev: prevVal, prevRange: prev, prevNote, breakdown: cur.breakdown.slice(0, 12), rows: cur.rows || null, trend: tr, noData: value === null, note: value === null ? (key === 'site_rate' ? '이행률 산출 대상 없음(데이터 없음)' : '데이터 없음') : '' };
  }
  return out;
}

// 증감 문구(0 기준 증감률 금지, %는 %p 차이만)
export function growthText(s) {
  if (!s || s.value === null || s.value === undefined) return '데이터 없음';
  if (s.kind !== 'count') return s.prevNote || '비교 안 함';
  if (s.prev === null || s.prev === undefined) return s.prevNote || '비교 불가';
  const d = s.value - s.prev; const sign = d > 0 ? '+' : '';
  if (s.prev === 0) return `${sign}${d}${s.unit} (이전 0${s.unit} — 증감률 산출 안 함)`;
  return `${sign}${d}${s.unit} (${sign}${Math.round((d / s.prev) * 1000) / 10}%)`;
}
export const valueText = (s) => (!s || s.value === null || s.value === undefined ? '데이터 없음' : `${s.value}${s.unit}`);
export const scopeText = (s) => `집계 범위: ${s.kind === 'point' ? '작성 시점 현황' : rangeText(s.range)} · 기준: ${s.basis} · 출처: ${s.source}${s.demoExcluded ? ` · DEMO 자료 ${s.demoExcluded}건 제외` : ''}`;

// ───────── 그래프(SVG, 화면·PDF·Word 공용) ─────────
export const PALETTE = ['#1D4ED8', '#0F766E', '#C2410C', '#7C3AED', '#BE185D', '#4D7C0F', '#0369A1', '#A16207'];
const INK = '#1B2B4B'; const MUTED = '#64748B'; const GRID = '#E2E8F0';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const short = (s, n = 12) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const FONT = "font-family=\"'Noto Sans KR', 'Malgun Gothic', sans-serif\"";
function frame(w, h, title, body, foot) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${FONT}><rect width="${w}" height="${h}" fill="#FFFFFF"/>`
    + `<text x="16" y="26" font-size="16" font-weight="700" fill="${INK}">${esc(title)}</text>${body}`
    + (foot ? `<text x="16" y="${h - 10}" font-size="11" fill="${MUTED}">${esc(short(foot, 90))}</text>` : '') + '</svg>';
}
const niceMax = (m) => { if (m <= 5) return Math.max(1, m); const p = 10 ** Math.floor(Math.log10(m)); const n = m / p; return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
// 그래프로 그릴 수 없는 경우(데이터 없음·추이 불가)를 문구로 대신
function placeholder(w, h, title, msg, foot) { return frame(w, h, title, `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="15" fill="${MUTED}">${esc(msg)}</text>`, foot); }
export function chartSvg(s, type = 'bar', { w = 640, h = 320, title } = {}) {
  const t = title || s?.label || ''; const foot = s ? (s.kind === 'point' ? '작성 시점 현황' : rangeText(s.range)) : '';
  if (!s || s.value === null || s.value === undefined) return placeholder(w, h, t, '데이터 없음(등록 자료 없음)', foot);
  if (type === 'kpi') {
    return frame(w, h, t, `<text x="16" y="${h / 2 + 18}" font-size="54" font-weight="700" fill="${INK}">${esc(s.value)}<tspan font-size="22" fill="${MUTED}"> ${esc(s.unit)}</tspan></text>`
      + `<text x="16" y="${h / 2 + 52}" font-size="15" fill="${MUTED}">${esc(growthText(s))}</text>`, foot);
  }
  if (type === 'table') {
    const rows = s.breakdown.slice(0, 8); const rh = Math.min(30, (h - 70) / Math.max(1, rows.length + 1));
    let y = 44; let body = `<rect x="16" y="${y}" width="${w - 32}" height="${rh}" fill="#E8EEF6"/><text x="24" y="${y + rh * 0.68}" font-size="13" font-weight="700" fill="${INK}">구분</text><text x="${w - 24}" y="${y + rh * 0.68}" font-size="13" font-weight="700" fill="${INK}" text-anchor="end">${esc(s.unit)}</text>`;
    for (const [k, v] of rows) { y += rh; body += `<line x1="16" x2="${w - 16}" y1="${y + rh}" y2="${y + rh}" stroke="${GRID}"/><text x="24" y="${y + rh * 0.68}" font-size="13" fill="${INK}">${esc(short(k, 30))}</text><text x="${w - 24}" y="${y + rh * 0.68}" font-size="13" fill="${INK}" text-anchor="end">${esc(v === null ? '대상 없음' : v)}</text>`; }
    if (!rows.length) body += `<text x="24" y="${y + rh * 1.7}" font-size="13" fill="${MUTED}">해당 기간 0${esc(s.unit)}</text>`;
    return frame(w, h, t, body, foot);
  }
  if (TREND_CHARTS.includes(type)) {
    const tr = s.trend || [];
    if (!tr.length) return placeholder(w, h, t, '시점 현황 통계는 추이 그래프를 그리지 않습니다', foot);
    const L = 48; const R = w - 20; const T = 44; const B = h - 46; const n = tr.length; const step = (R - L) / n;
    const vals = tr.map((x) => x.value); const max = niceMax(Math.max(1, ...vals.filter((v) => v !== null)));
    const yv = (v) => B - (v / max) * (B - T);
    let body = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${R}" y1="${yv(max * f)}" y2="${yv(max * f)}" stroke="${GRID}"/><text x="${L - 6}" y="${yv(max * f) + 4}" font-size="11" fill="${MUTED}" text-anchor="end">${Math.round(max * f)}</text>`).join('');
    body += tr.map((x, i) => `<text x="${L + step * (i + 0.5)}" y="${B + 18}" font-size="11" fill="${MUTED}" text-anchor="middle">${esc(x.label)}</text>`).join('');
    if (type === 'line') {
      const pts = tr.map((x, i) => (x.value === null ? null : [L + step * (i + 0.5), yv(x.value)]));
      const segs = []; let cur = []; for (const p of pts) { if (p) cur.push(p); else { if (cur.length) segs.push(cur); cur = []; } } if (cur.length) segs.push(cur);
      body += segs.map((sg) => `<polyline points="${sg.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${PALETTE[0]}" stroke-width="2"/>`).join('');
      body += pts.map((p, i) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${PALETTE[0]}" stroke="#FFFFFF" stroke-width="2"/>${i === n - 1 ? `<text x="${p[0]}" y="${p[1] - 9}" font-size="12" font-weight="700" fill="${INK}" text-anchor="middle">${tr[i].value}</text>` : ''}` : `<text x="${L + step * (i + 0.5)}" y="${B - 6}" font-size="10" fill="${MUTED}" text-anchor="middle">자료 없음</text>`)).join('');
    } else {
      const keys = [...new Set(tr.flatMap((x) => x.breakdown.map(([k]) => k)))].slice(0, 5);
      const bw = Math.min(40, step * 0.6);
      tr.forEach((x, i) => {
        if (x.value === null) { body += `<text x="${L + step * (i + 0.5)}" y="${B - 6}" font-size="10" fill="${MUTED}" text-anchor="middle">자료 없음</text>`; return; }
        let acc = 0; const cx = L + step * (i + 0.5) - bw / 2;
        const parts = keys.map((k, j) => [j, (x.breakdown.find(([kk]) => kk === k) || [k, 0])[1]]);
        const other = x.value - parts.reduce((a, [, v]) => a + v, 0); if (other > 0) parts.push([keys.length, other]);
        for (const [j, v] of parts) { if (!v) continue; const y0 = yv(acc); const y1 = yv(acc + v); body += `<rect x="${cx}" y="${y1 + 1}" width="${bw}" height="${Math.max(0, y0 - y1 - 2)}" fill="${j < keys.length ? PALETTE[j] : '#94A3B8'}"/>`; acc += v; }
        body += `<text x="${cx + bw / 2}" y="${yv(acc) - 5}" font-size="11" fill="${INK}" text-anchor="middle">${x.value}</text>`;
      });
      const lg = [...keys, ...(tr.some((x) => x.value > x.breakdown.filter(([k]) => keys.includes(k)).reduce((a, [, v]) => a + v, 0)) ? ['기타'] : [])];
      body += lg.map((k, j) => `<rect x="${L + j * ((R - L) / Math.max(1, lg.length))}" y="${h - 26}" width="10" height="10" fill="${j < keys.length ? PALETTE[j] : '#94A3B8'}"/><text x="${L + 14 + j * ((R - L) / Math.max(1, lg.length))}" y="${h - 17}" font-size="11" fill="${INK}">${esc(short(k, 9))}</text>`).join('');
      return frame(w, h, t, body, '');
    }
    return frame(w, h, t, body, foot);
  }
  const data = s.breakdown.filter(([, v]) => v !== null).slice(0, type === 'doughnut' ? 6 : 8);
  if (!data.length) return placeholder(w, h, t, `해당 기간 0${s.unit}`, foot);
  if (type === 'doughnut') {
    const total = data.reduce((a, [, v]) => a + v, 0) || 1; const cx = Math.min(w * 0.3, h * 0.55); const cy = h / 2 + 8; const ro = Math.min(cx - 20, h / 2 - 40); const ri = ro * 0.6;
    let a0 = -Math.PI / 2; let body = '';
    data.forEach(([, v], i) => {
      const a1 = a0 + (v / total) * Math.PI * 2; const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a, r) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      body += data.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${(ro + ri) / 2}" fill="none" stroke="${PALETTE[0]}" stroke-width="${ro - ri}"/>` : `<path d="M${p(a0, ro)} A${ro},${ro} 0 ${large} 1 ${p(a1, ro)} L${p(a1, ri)} A${ri},${ri} 0 ${large} 0 ${p(a0, ri)} Z" fill="${PALETTE[i]}" stroke="#FFFFFF" stroke-width="2"/>`;
      a0 = a1;
    });
    body += `<text x="${cx}" y="${cy + 8}" font-size="22" font-weight="700" fill="${INK}" text-anchor="middle">${s.value}</text>`;
    const lx = cx + ro + 30;
    body += data.map(([k, v], i) => `<rect x="${lx}" y="${52 + i * 26}" width="12" height="12" fill="${PALETTE[i]}"/><text x="${lx + 18}" y="${63 + i * 26}" font-size="13" fill="${INK}">${esc(short(k, 18))} ${v}${esc(s.unit)} (${Math.round((v / total) * 100)}%)</text>`).join('');
    return frame(w, h, t, body, foot);
  }
  const max = niceMax(Math.max(1, ...data.map(([, v]) => v)));
  if (type === 'hbar') {
    const L = Math.min(170, w * 0.32); const R = w - 60; const T = 42; const B = h - 30; const bh = Math.min(26, (B - T) / data.length - 6);
    let body = '';
    data.forEach(([k, v], i) => { const y = T + i * ((B - T) / data.length); const bw = (v / max) * (R - L); body += `<text x="${L - 8}" y="${y + bh * 0.72}" font-size="12" fill="${INK}" text-anchor="end">${esc(short(k, 14))}</text><rect x="${L}" y="${y}" width="${Math.max(1, bw)}" height="${bh}" rx="3" fill="${PALETTE[0]}"/><text x="${L + bw + 6}" y="${y + bh * 0.72}" font-size="12" fill="${INK}">${v}${esc(s.unit)}</text>`; });
    return frame(w, h, t, body, foot);
  }
  const L = 44; const R = w - 16; const T = 44; const B = h - 52; const step = (R - L) / data.length; const bw = Math.min(46, step * 0.6);
  const yv = (v) => B - (v / max) * (B - T);
  let body = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${R}" y1="${yv(max * f)}" y2="${yv(max * f)}" stroke="${GRID}"/><text x="${L - 6}" y="${yv(max * f) + 4}" font-size="11" fill="${MUTED}" text-anchor="end">${Math.round(max * f)}</text>`).join('');
  data.forEach(([k, v], i) => { const x = L + step * (i + 0.5) - bw / 2; body += `<rect x="${x}" y="${yv(v)}" width="${bw}" height="${Math.max(1, B - yv(v))}" rx="3" fill="${PALETTE[0]}"/><text x="${x + bw / 2}" y="${yv(v) - 5}" font-size="12" fill="${INK}" text-anchor="middle">${v}</text><text x="${x + bw / 2}" y="${B + 16}" font-size="11" fill="${MUTED}" text-anchor="middle">${esc(short(k, Math.max(4, Math.floor(step / 11))))}</text>`; });
  return frame(w, h, t, body, foot);
}

// ───────── 보고서 내용 정리(저장 전 검증) ─────────
const clip = (v, n = 2000) => String(v ?? '').replace(/\r/g, '').slice(0, n);
export function sanitizeContent(c, base) {
  const out = { ...base };
  out.title = clip(c?.title ?? base.title, 120) || base.title;
  out.summary = clip(c?.summary ?? base.summary, 3000);
  out.requests = clip(c?.requests ?? base.requests, 2000);
  out.scope = base.scope === 'external' ? 'external' : undefined;
  out.items = base.items.map((it) => {
    const inc = (c?.items || []).find((x) => x.key === it.key) || {};
    const chart = CHART_TYPES[inc.chart] ? inc.chart : it.chart;
    return { ...it, enabled: inc.enabled === undefined ? it.enabled : !!inc.enabled, chart, text: clip(inc.text ?? it.text, 4000), notes: clip(inc.notes ?? it.notes, 2000), confirmed: inc.confirmed === undefined ? it.confirmed : !!inc.confirmed };
  });
  return out;
}

// ───────── 발표자 메모(규칙 문장) ─────────
export function statSentence(s) {
  if (!s) return '';
  if (s.value === null || s.value === undefined) return `${s.label}: 데이터 없음(등록 자료 없음).`;
  const g = growthText(s);
  return `${s.label}은(는) ${s.value}${s.unit}입니다${s.kind === 'count' ? (s.prev === null || s.prev === undefined ? `(${g})` : `(이전 기간 대비 ${g})`) : `(${s.basis})`}.`;
}
export function itemNotes(it, stats) {
  const lines = (it.stats || []).map((k) => statSentence(stats[k]));
  if (it.text) lines.push(`담당자 의견: ${it.text}`);
  if (it.list?.rows?.length) lines.push(`세부 목록 ${it.list.rows.length}건은 상세 보고서·Excel을 참고하세요.`);
  if (it.notes) lines.push(it.notes);
  return lines.filter(Boolean).join('\n');
}

// ───────── 5.5-K 이전 보고 비교·중복 제거 ─────────
const CODE_RE = /^[A-Z]{2,5}-\d/;
// 행 식별값: 관리번호가 있으면 그것, 없으면 앞 세 칸
export const rowKey = (row) => String(row.find((x) => CODE_RE.test(String(x))) || row.slice(0, 3).join('|'));
const normTitle = (s) => String(s ?? '').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
// entries: [{ row, link }] — 같은 제목(과 날짜)의 행은 첫 것만 남기고 합친 수를 돌려준다
export function dedupeEntries(entries, keyOf) {
  const seen = new Set(); const out = []; let merged = 0;
  for (const e of entries) { const k = keyOf(e.row).split('|').map(normTitle).join('|'); if (k.replace(/\|/g, '') && seen.has(k)) { merged++; continue; } seen.add(k); out.push(e); }
  return { entries: out, merged };
}
const COMPARE_LISTS = ['issues', 'law', 'law_response', 'incidents', 'serious', 'overdue', 'exec_check', 'policy'];
const GONE_LISTS = ['law_response', 'overdue', 'exec_check']; // 빠지면 '해소·제외'로 볼 수 있는 현황형 목록
// 이전 보고 내용과 비교해 '변경 표'를 채우고 새 행에 표시(marks)를 단다. prev 가 없으면 안내만 남긴다.
export function applyCompare(rep, prev) {
  const item = rep.items.find((i) => i.key === 'changes');
  for (const it of rep.items) if (it.list) delete it.list.marks;
  if (!prev) { rep.compare = null; if (item?.list) item.list = { cols: item.list.cols, rows: [], links: [], note: '', empty: '비교할 이전 보고서가 없습니다(같은 종류의 이전 기간 보고 없음).' }; return rep; }
  const rows = []; let added = 0; let gone = 0;
  for (const [k, s] of Object.entries(rep.stats)) {
    const p = prev.stats?.[k];
    if (!p || p.value === s.value) continue;
    rows.push(['지표', s.label, p.value === null ? '데이터 없음' : `${p.value}${p.unit}`, s.value === null ? '데이터 없음' : `${s.value}${s.unit}`]);
  }
  for (const it of rep.items) {
    if (!it.list || !COMPARE_LISTS.includes(it.key)) continue;
    const old = prev.items?.find((x) => x.key === it.key)?.list;
    if (!old) continue;
    const before = new Set(old.rows.map(rowKey)); const now = new Set(it.list.rows.map(rowKey));
    const marks = [];
    it.list.rows.forEach((r, i) => { if (!before.has(rowKey(r))) { marks.push(i); added++; rows.push(['신규', `${it.label}: ${r.slice(0, 3).join(' · ')}`, '-', '신규']); } });
    if (marks.length) it.list.marks = marks;
    if (GONE_LISTS.includes(it.key)) for (const r of old.rows) if (!now.has(rowKey(r))) { gone++; rows.push(['해소·제외', `${it.label}: ${r.slice(0, 3).join(' · ')}`, '있음', '없음']); }
  }
  rep.compare = { id: prev.id ?? null, code: prev.code || '', title: prev.title, range: prev.range, added, gone };
  if (item?.list) item.list = { cols: ['구분', '내용', '이전 보고', '이번 보고'], rows: rows.slice(0, 40), links: [], note: `비교 대상: ${prev.code ? `${prev.code} ` : ''}${prev.title}(${rangeText(prev.range)})${rows.length > 40 ? ` · 외 ${rows.length - 40}건` : ''}`, empty: '이전 보고와 달라진 지표·항목이 없습니다.' };
  return rep;
}

// ───────── 문서 구성(블록) ─────────
// 블록: h1 · meta · h2 · p · kpis · chart · table · note
export const KPI_KEYS = ['info_new', 'law_changes', 'incidents', 'tasks_done', 'tasks_overdue', 'site_rate'];
export const kpiKeys = (rep) => (rep.scope === 'external' ? EXTERNAL_KPIS : KPI_KEYS);
const tableBlock = (list, limit) => ({ t: 'table', cols: list.cols, rows: limit ? list.rows.slice(0, limit) : list.rows, ...(list.marks?.length ? { marks: list.marks.filter((i) => !limit || i < limit) } : {}) });
export function reportBlocks(rep, mode = 'detail') {
  const st = rep.stats || {}; const b = [];
  const meta = [`보고 기간: ${rangeText(rep.range)}`, `보고서 종류: ${rep.kind} · 상태: ${rep.status}${rep.finalizedAt ? ` (확정 ${rep.finalizedAt.slice(0, 16).replace('T', ' ')} UTC, ${rep.finalizedBy || ''})` : ''}`, `집계 시각: ${String(rep.generatedAt || '').slice(0, 16).replace('T', ' ')} UTC · 등록된 자료 기준(DEMO 자료 제외)`];
  b.push({ t: 'h1', text: rep.title }, { t: 'meta', lines: meta });
  const kpis = kpiKeys(rep).map((k) => st[k]).filter(Boolean).map((s) => ({ label: s.label, value: valueText(s), sub: growthText(s) }));
  const items = rep.items.filter((i) => i.enabled);
  if (mode === 'a4') {
    b.push({ t: 'h2', text: '핵심 지표' }, { t: 'kpis', items: kpis });
    b.push({ t: 'h2', text: '요약' }, { t: 'p', text: rep.summary || NEEDS_INPUT, origin: rep.summary ? 'staff' : 'none' });
    const check = rep.items.find((i) => i.key === 'exec_check' && i.enabled);
    if (check?.list?.rows?.length) b.push({ t: 'h2', text: '경영진 확인 필요' }, tableBlock(check.list, 4));
    const charts = [['incidents', 'line'], ['tasks_done', 'stacked']].filter(([k]) => st[k] && kpiKeys(rep).includes(k));
    if (charts.length) b.push({ t: 'charts', list: charts.map(([k, ty]) => ({ stat: k, chart: ty })) });
    const issues = rep.items.find((i) => i.key === 'issues');
    if (issues?.list?.rows?.length) b.push({ t: 'h2', text: '주요 이슈' }, tableBlock(issues.list, check?.list?.rows?.length ? 3 : 5));
    if (rep.requests) b.push({ t: 'h2', text: '의사결정 요청사항' }, { t: 'p', text: rep.requests, origin: 'staff' });
    b.push({ t: 'note', text: '집계 기준: 등록된 자료만 집계(데이터 없음 ≠ 0건, 이전 0건이면 증감률 산출 안 함). 세부 범위·출처는 상세 보고서 참고.' });
    return b;
  }
  b.push({ t: 'h2', text: '요약' }, { t: 'kpis', items: kpis }, { t: 'p', text: rep.summary || NEEDS_INPUT, origin: rep.summary ? 'staff' : 'none' });
  if (rep.requests) b.push({ t: 'h2', text: '의사결정 요청사항' }, { t: 'p', text: rep.requests, origin: 'staff' });
  items.forEach((it, n) => {
    b.push({ t: 'h2', text: `${n + 1}. ${it.label}` });
    for (const k of it.stats || []) {
      const s = st[k]; if (!s) continue;
      b.push({ t: 'p', text: `${s.label}: ${valueText(s)}${s.kind === 'count' ? ` · 이전 기간 대비 ${growthText(s)}` : ''}`, origin: 'auto' });
      if (s.value !== null && s.value !== undefined && (it.chart !== 'kpi' || (it.stats || []).length === 1)) b.push({ t: 'chart', stat: k, chart: it.chart === 'kpi' && (it.stats || []).length > 1 ? 'table' : it.chart, small: true });
      b.push({ t: 'note', text: scopeText(s) });
    }
    if (it.list) { if (it.list.rows.length) b.push(tableBlock(it.list)); else b.push({ t: 'p', text: it.list.empty || '해당 기간 자료 없음', origin: 'auto' }); if (it.list.note) b.push({ t: 'note', text: it.list.note }); }
    if (it.text) b.push({ t: 'p', text: it.text, origin: 'staff' });
    else if (it.staff) b.push({ t: 'p', text: NEEDS_INPUT, origin: 'none' });
  });
  return b;
}

// ───────── 요약 슬라이드 구성(PPT 1·3·5장) ─────────
export function summarySlides(rep, pages = 3) {
  const st = rep.stats || {}; const kp = kpiKeys(rep).map((k) => st[k]).filter(Boolean);
  const kpis = kp.map((s) => ({ label: s.label, value: valueText(s), sub: growthText(s) }));
  const sumLines = (rep.summary || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const notesAll = kp.map(statSentence).join('\n');
  const issues = rep.items.find((i) => i.key === 'issues');
  const next = rep.items.find((i) => i.key === 'next');
  const opinion = rep.items.find((i) => i.key === 'opinion');
  const head = `${rep.title}`; const sub = rangeText(rep.range);
  if (pages === 1) return [{ title: head, subtitle: sub, kpis: kpis.slice(0, 4), bullets: sumLines.length ? sumLines.slice(0, 3) : [NEEDS_INPUT], notes: notesAll }];
  const s1 = { title: head, subtitle: sub, kpis, bullets: [], notes: `${sub}\n${notesAll}` };
  const has = (k) => st[k] && st[k].value !== null && st[k].value !== undefined;
  const key2 = [['incidents', 'line'], ['law_changes', 'doughnut'], ['tasks_done', 'stacked']].find(([k]) => has(k));
  const s2 = { title: '핵심 요약', bullets: sumLines.length ? sumLines.slice(0, 6) : [NEEDS_INPUT], chart: key2 ? { stat: key2[0], type: key2[1] } : null, notes: notesAll };
  const s3 = { title: '조치·요청 사항', bullets: [...(rep.requests ? rep.requests.split('\n').filter(Boolean) : []), ...(opinion?.text ? [opinion.text] : [])].slice(0, 6), table: next?.list?.rows?.length ? { cols: next.list.cols, rows: next.list.rows.slice(0, 6) } : null, notes: next?.list?.rows?.length ? `다음 기간 일정 ${next.list.rows.length}건` : '' };
  if (!s3.bullets.length) s3.bullets = [NEEDS_INPUT];
  if (pages === 3) return [s1, s2, s3];
  const s4 = { title: '법령 변경·재해사례', chart: st.law_changes ? { stat: 'law_changes', type: 'doughnut' } : null, chart2: st.incidents_industry ? { stat: 'incidents_industry', type: 'hbar' } : null, bullets: [], table: issues?.list?.rows?.length ? { cols: issues.list.cols.slice(0, 3), rows: issues.list.rows.slice(0, 4).map((r) => r.slice(0, 3)) } : null, notes: [st.law_changes, st.incidents_industry].map(statSentence).join('\n') };
  const s5 = { title: '후속조치·사업장 이행', chart: st.tasks_done ? { stat: 'tasks_done', type: 'stacked' } : null, chart2: st.site_rate ? { stat: 'site_rate', type: 'hbar' } : null, bullets: [], notes: [st.tasks_assigned, st.tasks_done, st.tasks_overdue, st.site_rate].map(statSentence).join('\n') + '\n사업장별 이행률은 순위·평가가 아닙니다.' };
  return [s1, s2, s4, s5, s3];
}
export function detailSlides(rep) {
  const st = rep.stats || {};
  const slides = [{ title: rep.title, subtitle: rangeText(rep.range), kpis: kpiKeys(rep).map((k) => st[k]).filter(Boolean).map((s) => ({ label: s.label, value: valueText(s), sub: growthText(s) })), bullets: [], notes: (rep.summary || '') }];
  rep.items.filter((i) => i.enabled).forEach((it) => {
    const k = (it.stats || [])[0];
    slides.push({ title: it.label, chart: k && it.chart !== 'table' && it.chart !== 'kpi' ? { stat: k, type: it.chart } : null, kpis: it.chart === 'kpi' ? (it.stats || []).map((x) => st[x]).filter(Boolean).map((s) => ({ label: s.label, value: valueText(s), sub: growthText(s) })) : null, table: it.list?.rows?.length ? { cols: it.list.cols.slice(0, 5), rows: it.list.rows.slice(0, 8).map((r) => r.slice(0, 5)), marks: (it.list.marks || []).filter((i) => i < 8) } : (k && it.chart === 'table' ? { cols: ['구분', STAT[k].unit], rows: (st[k]?.breakdown || []).slice(0, 8).map(([a, v]) => [a, v === null ? '대상 없음' : String(v)]) } : null), bullets: it.text ? it.text.split('\n').filter(Boolean).slice(0, 5) : it.staff ? [NEEDS_INPUT] : (it.list && !it.list.rows.length ? [it.list.empty || '해당 기간 자료 없음'] : []), notes: itemNotes(it, st) });
  });
  return slides;
}

// ───────── 슬라이드 그림(화면 미리보기·PDF 공용, 1280×720) ─────────
export const SLIDE_W = 1280; export const SLIDE_H = 720;
const embedSvg = (svg, x, y, w, h) => svg.replace(/^<svg /, `<svg x="${x}" y="${y}" `).replace(/width="\d+(\.\d+)?" height="\d+(\.\d+)?"/, `width="${w}" height="${h}"`);
export const MARK_FILL = '#FEF3C7'; // 이전 보고에 없던 행(변경 강조)
function tableSvg(tb, x, y, w, h) {
  const cols = tb.cols; const cw = w / cols.length; const rows = tb.rows; const rh = Math.min(40, h / (rows.length + 1));
  const fs = Math.max(12, Math.min(16, rh * 0.42));
  let out = `<rect x="${x}" y="${y}" width="${w}" height="${rh}" fill="#1D4ED8"/>`;
  cols.forEach((c, i) => { out += `<text x="${x + i * cw + 8}" y="${y + rh * 0.66}" font-size="${fs}" font-weight="700" fill="#FFFFFF">${esc(short(c, Math.floor(cw / (fs * 0.95))))}</text>`; });
  rows.forEach((r, ri) => { const yy = y + rh * (ri + 1); out += `<rect x="${x}" y="${yy}" width="${w}" height="${rh}" fill="${tb.marks?.includes(ri) ? MARK_FILL : ri % 2 ? '#F1F5FB' : '#FFFFFF'}" stroke="#D5DEEA"/>`; r.forEach((c, i) => { out += `<text x="${x + i * cw + 8}" y="${yy + rh * 0.66}" font-size="${fs}" fill="${INK}">${esc(short(c, Math.floor(cw / (fs * 0.95))))}</text>`; }); });
  return out;
}
export function slideSvg(sl, stats, { page = 1, org = '' } = {}) {
  const W = SLIDE_W; const H = SLIDE_H; let b = '';
  b += `<rect width="${W}" height="${H}" fill="#FFFFFF"/><rect width="${W}" height="96" fill="#1B2B4B"/>`;
  const tl = wrapText(sl.title, 34, W - 120, true).slice(0, 2);
  b += tl.map((ln, i) => `<text x="56" y="${(tl.length > 1 ? 44 : 60) + i * 38}" font-size="${tl.length > 1 ? 28 : 34}" font-weight="700" fill="#FFFFFF">${esc(ln)}</text>`).join('');
  let top = 120;
  if (sl.subtitle) { b += `<text x="56" y="${top + 12}" font-size="18" fill="${MUTED}">${esc(sl.subtitle)}</text>`; top += 34; }
  if (sl.kpis?.length) {
    const n = sl.kpis.length; const perRow = n > 4 ? 3 : n; const rowsN = Math.ceil(n / perRow); const gap = 18; const cw = (W - 112 - gap * (perRow - 1)) / perRow; const ch = sl.bullets?.length || sl.chart || sl.table ? 112 : 150;
    sl.kpis.forEach((k, i) => { const x = 56 + (i % perRow) * (cw + gap); const y = top + Math.floor(i / perRow) * (ch + gap);
      b += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="10" fill="#F1F5FB" stroke="#D5DEEA"/><text x="${x + 18}" y="${y + 30}" font-size="16" fill="${MUTED}">${esc(short(k.label, Math.floor(cw / 16)))}</text><text x="${x + 18}" y="${y + 72}" font-size="${k.value === '데이터 없음' ? 24 : 36}" font-weight="700" fill="${INK}">${esc(k.value)}</text><text x="${x + 18}" y="${y + ch - 16}" font-size="13" fill="${MUTED}">${esc(short(k.sub, Math.floor(cw / 13)))}</text>`; });
    top += rowsN * (ch + gap) + 6;
  }
  const charts = [sl.chart, sl.chart2].filter(Boolean);
  const hasSide = charts.length || sl.table;
  const bw = sl.bullets?.length ? (hasSide ? (W - 112) * 0.42 : W - 112) : 0;
  if (sl.bullets?.length) {
    let y = top + 26;
    for (const t of sl.bullets) { const ls = wrapText(t, 22, bw - 30); for (const [i, ln] of ls.entries()) { if (y > H - 50) break; b += `${i === 0 ? `<circle cx="64" cy="${y - 7}" r="4" fill="#1D4ED8"/>` : ''}<text x="80" y="${y}" font-size="22" fill="${t === NEEDS_INPUT ? '#C2410C' : INK}">${esc(ln)}</text>`; y += 32; } y += 8; }
  }
  const sx = 56 + (bw ? bw + 24 : 0); const sw = W - 56 - sx; const sh = H - top - 40;
  if (charts.length) { const ch = sl.table ? sh * 0.55 : sh; const each = charts.length > 1 && !bw ? sw / 2 - 8 : sw; charts.forEach((c, i) => { const x = sx + (charts.length > 1 && !bw ? i * (each + 16) : 0); const y = top + (charts.length > 1 && bw ? i * (ch / 2 + 8) : 0); const hh = charts.length > 1 && bw ? ch / 2 - 8 : ch; b += embedSvg(chartSvg(stats[c.stat], c.type, { w: Math.round(each), h: Math.round(hh) }), x, y, each, hh); }); }
  if (sl.table) { const ty = charts.length ? top + sh * 0.58 : top; b += tableSvg(sl.table, sx, ty, sw, H - ty - 40); }
  b += `<text x="${W - 40}" y="${H - 16}" font-size="14" fill="${MUTED}" text-anchor="end">${esc(org ? `${org} · ` : '')}${page}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT}>${b}</svg>`;
}

// 텍스트 출력
export function reportText(rep, mode = 'detail') {
  const out = [];
  for (const x of reportBlocks(rep, mode)) {
    if (x.t === 'h1') out.push(x.text, '='.repeat(30));
    else if (x.t === 'meta') out.push(...x.lines, '');
    else if (x.t === 'h2') out.push('', `■ ${x.text}`);
    else if (x.t === 'p') out.push(`${x.origin === 'staff' ? '' : ''}${x.text}`);
    else if (x.t === 'kpis') out.push(...x.items.map((k) => `- ${k.label}: ${k.value} (${k.sub})`));
    else if (x.t === 'table') out.push(`| ${x.cols.join(' | ')} |`, ...x.rows.map((r, i) => `| ${x.marks?.includes(i) ? '[신규] ' : ''}${r.join(' | ')} |`));
    else if (x.t === 'note') out.push(`※ ${x.text}`);
  }
  return out.join('\n');
}
export { taskStats, FLOW_CLOSED };
