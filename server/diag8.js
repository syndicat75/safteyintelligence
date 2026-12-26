// 8단계 6차(8-R) 집계 점검 API: 같은 조건의 수치를 화면별 계산 경로로 다시 구해 비교 + 자료 누락 감지 + 캐시 상태.
// 읽기 전용(자료를 고치지 않음). 관리자·본사 담당자만(사업장 계정은 SITE_ALLOW에 없어 차단, 열람자는 403).
import { allRecords, getSettings } from './store.js';
import { canSee } from './access.js';
import { resolveSites, visibleBase, cc8CacheStats, calcCached, inspectSummaryC } from './command8.js';
import { visibleLists } from './watch8.js';
import { monitorData } from './insight8.js';
import { kstToday, isOverdue } from '../shared/schema.js';
import { ccOverview, sumInspect, resolveStatsScope } from '../shared/command8.js';
import { periodRange, kpiItems, taskUnits, taskOpen } from '../shared/dashboard.js';
import { metricValue } from '../shared/kpi8.js';
import { lawWatch } from '../shared/watch8.js';
import { compareRows, diagSummary, dataGaps, DIAG_NOTICE } from '../shared/diag8.js';

const err = (status, message) => Object.assign(new Error(message), { status });
const PERIODS = new Set(['today', '7d', '30d', 'month', 'lastMonth', 'custom']);
const cardVal = (ov, key) => ov.top.find((c) => c.key === key);

export async function diagData(u, { period = '30d', from, to, sites = '' } = {}) {
  const sel = resolveSites(u, sites);
  const today = kstToday(); const range = periodRange(period, { today, from, to });
  const asOf = new Date().toISOString();
  // (가) 종합상황실 경로: 공통 기준 모듈(basisList)
  const base = visibleBase(u, sel.ids);
  const ov = ccOverview(base, { today, period, from, to, sites: sel.ids });
  // (나) 기존 메인 대시보드 경로: 볼 수 있는 자료 → 삭제 제외 → 집계 범위(예시 자료) → 대시보드 계산(사업장 선택 없음)
  let dash = null;
  if (sel.all) {
    const recs = allRecords().filter((r) => !r.deletedAt && canSee(u, r));
    const sc = resolveStatsScope(recs, getSettings().statsScope || 'auto');
    const by = new Map(); for (const r of recs) if (sc.inScope(r)) (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r);
    const list = (t) => by.get(t) || [];
    dash = { list, overdue: kpiItems('overdue', list, { today, range }).length, open: kpiItems('openTasks', list, { today, range }).length, eff30Items: kpiItems('effective30', list, { today, range }) };
    dash.eff30 = dash.eff30Items.length;
    // 법령 관제는 정식 등록 자료만 보므로(검토 전 초안 제외) 같은 기준으로 비교하고, 카드 값과의 차이는 설명으로 보인다
    dash.eff30Draft = dash.eff30Items.filter((r) => r.data?.draftState && r.data.draftState !== '정식 등록(담당자 확인)').length;
  }
  // (다) 사업장별 현황 경로: 사업장 행의 합 + 사업장 미지정 업무
  const noSite = taskUnits(base.list('task')).filter((t) => !t.data.site);
  const sumSites = (f) => ov.sites.reduce((a, s) => a + (s[f] || 0), 0);
  const boardOverdue = sumSites('overdue') + (sel.all ? noSite.filter((t) => isOverdue(t, today)).length : 0);
  const boardOpen = sumSites('open') + (sel.all ? noSite.filter(taskOpen).length : 0);
  // (라) 현장점검·개선: 현장점검 집계(기간) ↔ 사업장 행 합 ↔ 목표관리 지표
  const one = sel.ids.length === 1 ? sel.ids[0] : null;
  const [summ, mon] = await Promise.all([
    inspectSummaryC(u, { from: range.from, to: range.to, site: one }).catch(() => null),
    calcCached('diagmon', u, sel.ids.join(','), () => monitorData(u, { sites: sel.ids, pub: false })).catch(() => null),
  ]);
  const siteRows = summ ? (sel.all || one ? summ.sites : summ.sites.filter((x) => sel.ids.some((id) => x.key === `s${id}`))) : [];
  const rowsSum = summ ? sumInspect(siteRows) : null;
  const kIns = summ ? metricValue('inspections', base.list, range, { today, ins: summ }) : null;
  const kOver = metricValue('overdueTasks', base.list, range, { today });
  const lw = lawWatch(visibleLists(u), { today });
  const monK = (k) => mon?.kpi?.find((c) => c.key === k)?.value ?? null;
  const rate = cardVal(ov, 'siteRate');
  const v = (screen, value, note = '') => ({ screen, value, note });
  const rows = compareRows([
    { key: 'overdue', label: '기한 초과 업무', basis: `기준일 ${today} 현재(기간과 무관)`, values: [
      v('메인 대시보드', dash ? dash.overdue : null, dash ? '' : '사업장을 고르면 비교하지 않음(메인 대시보드는 사업장 선택 없음)'),
      v('종합상황실 카드', cardVal(ov, 'overdue').value), v('사업장별 현황(행 합 + 사업장 미지정)', boardOverdue),
      v('목표관리 지표(기한 초과 업무 수)', kOver?.value ?? null, kOver?.none ? kOver.text : ''), v('대형 모니터', monK('overdue')) ] },
    { key: 'openTasks', label: '미처리 업무', basis: `기준일 ${today} 현재`, values: [
      v('메인 대시보드', dash ? dash.open : null), v('종합상황실 카드', cardVal(ov, 'openTasks').value),
      v('사업장별 현황(행 합 + 사업장 미지정)', boardOpen), v('대형 모니터', monK('openTasks')) ] },
    { key: 'siteRate', label: '사업장 조치 이행률(완료/분모)', basis: '배정된 사업장 업무 전체(기간과 무관)', values: [
      v('종합상황실 카드', rate.numerator !== undefined && rate.denominator ? `${rate.numerator}/${rate.denominator}` : null, rate.denominator ? '' : '대상 없음(분모 0)'),
      v('사업장별 현황(행 합)', ov.sites.reduce((a, s) => a + s.denom, 0) ? `${sumSites('done')}/${ov.sites.reduce((a, s) => a + s.denom, 0)}` : null) ] },
    { key: 'inspections', label: '현장점검 건수', basis: `점검일 ${range.from}~${range.to}`, values: [
      v('현장점검 집계', summ?.any ? (sel.all || one ? summ.total.inspections : rowsSum.inspections) : null, summ ? (summ.any ? '' : '자료 없음(등록된 현장점검 없음)') : '불러오지 못함'),
      v('사업장별 행 합', summ?.any ? rowsSum.inspections : null), v('목표관리 지표', kIns?.value ?? null, kIns?.none ? kIns.text : '') ] },
    { key: 'improveOpen', label: '개선조치 미완료', basis: `점검일 ${range.from}~${range.to}`, values: [
      v('현장점검 집계', summ?.any ? (sel.all || one ? summ.total.open : rowsSum.open) : null), v('사업장별 행 합', summ?.any ? rowsSum.open : null) ] },
    { key: 'law30', label: '30일 내 시행 법령', basis: `시행일(조문별 시행일 포함) ${today}~30일 뒤`, values: [
      v('메인 대시보드(정식 등록만)', dash ? dash.eff30 - dash.eff30Draft : null, dash?.eff30Draft ? `대시보드 카드 값 ${dash.eff30}건 — 검토 전 초안 ${dash.eff30Draft}건 포함(법령 관제는 정식 등록만 표시)` : ''), v('법령 관제(시행 예정 30일)', lw.counts.upcoming30) ] },
  ]);
  const gaps = dataGaps(base.list, { today, siteIds: base.list('site').map((s) => s.id) });
  return {
    today, range, period, asOf, notice: DIAG_NOTICE, summary: diagSummary(rows), rows, gaps,
    gapTotal: gaps.reduce((a, g) => a + g.count, 0),
    basis: { scope: base.scopeText, excluded: base.excluded, selection: sel.all ? '전체 사업장(볼 수 있는 자료 전체)' : `선택한 사업장 ${sel.ids.length}곳` },
    times: [{ label: '종합상황실·사업장별·메인 대시보드 계산', at: asOf, note: '요청 시점 자료(같은 서버 메모리 사본)' }, { label: '현장점검 집계', at: asOf, note: '요청 시점 조회' }, { label: '대형 모니터', at: mon?.asOf || null, note: '대형 모니터는 최대 60초 재사용' }],
    cache: cc8CacheStats(),
  };
}

export function registerDiag8Routes(app, { wrap }) {
  app.get('/api/cc8/diag', wrap(async (req, res) => {
    if (!['admin', 'user'].includes(req.user?.role)) throw err(403, '관리자·본사 담당자만 집계 점검을 볼 수 있습니다.');
    const period = PERIODS.has(req.query.period) ? req.query.period : '30d';
    res.json(await diagData(req.user, { period, from: req.query.from, to: req.query.to, sites: req.query.sites }));
  }));
}
