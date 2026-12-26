// 8단계 안전보건 종합상황실 — 공통 집계기준(8-R)과 종합현황·사업장별 미처리 집계(8-B·8-D 기반).
// 화면·서버·시험이 같은 함수를 쓴다. 기존 대시보드(shared/dashboard.js)의 카드 정의(KPIS·kpiItems)를 그대로 재사용해
// 같은 조건이면 대시보드와 종합상황실의 건수가 같게 한다. AI 호출 없음(프로그램 계산).
import { KPIS, kpiItems, kpiValue, periodRange, briefing, todayWork } from './dashboard.js';
import { kstToday, isOverdue, FLOW_CLOSED, taskStats, titleOf } from './schema.js';

// 예시(DEMO) 자료 집계 범위 — 기존 화면 규칙(client/src/store.jsx)과 같다: 실제 자료가 하나라도 있으면 예시 자료는 뺀다.
export const MAIN_TYPES = ['info', 'law_change', 'incident', 'task', 'content', 'ra', 'cert', 'checklist', 'doc'];
export function resolveStatsScope(records = [], setting = 'auto') {
  const hasReal = records.some((r) => !r.deletedAt && !r.demo && MAIN_TYPES.includes(r.type) && !(r.type === 'checklist' && r.data?.isTemplate));
  const scope = setting === 'auto' ? (hasReal ? 'real' : 'all') : ['real', 'all', 'demo'].includes(setting) ? setting : 'real';
  return { scope, hasReal, setting, inScope: (r) => (scope === 'all' ? true : scope === 'real' ? !r.demo : !!r.demo) };
}
export const SCOPE_TEXT = { real: '실제 자료만(예시 자료 제외)', all: '실제·예시 자료 모두(실제 자료 등록 전)', demo: '예시 자료만' };

// 사업장으로 범위를 나누는 자료 유형(data.site). 공개 수집정보(정보·법령·재해사례)는 사업장 선택과 무관하게 같은 값을 쓴다.
export const SITE_TYPES = new Set(['task', 'ra', 'checklist', 'cert', 'mock', 'certdoc', 'obligation', 'nearmiss', 'goodcase']);

// 8-R 공통 집계기준(화면 '집계 기준' 설명과 문서 PHASE8_KPI_DEFINITIONS.md가 같은 내용을 쓴다)
export const CC_BASIS = [
  '날짜는 대한민국 표준시(KST) 기준. 조회기간은 시작일·종료일을 모두 포함한다.',
  '삭제(휴지통) 자료는 제외한다.',
  '예시(DEMO) 자료는 관리자 설정의 집계 범위를 따른다(기본: 실제 자료가 있으면 예시 자료 제외).',
  '사업장을 고르면 업무·위험성평가·체크리스트·인정심사·법규 이행·아차사고 자료는 그 사업장 것만 센다. 공개 수집정보는 사업장과 무관하다.',
  '공통 업무에 사업장별 업무가 있으면 공통 업무는 빼고 사업장 업무만 센다(중복 집계 방지).',
  "'해당 없음 승인'·'취소'는 완료율 분모에서 뺀다. 분모가 0이면 비율을 표시하지 않는다('대상 없음').",
  '사용자가 볼 수 있는 자료만 센다(사업장 계정은 자기 사업장 자료만 — 서버에서 거른다).',
];

const parseSites = (v) => [...new Set(String(v ?? '').split(',').map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];
export { parseSites };

// 공통 기준을 적용한 자료 목록. records는 이미 권한(canSee)으로 거른 목록이어야 한다.
export function basisList(records = [], { siteIds = [], statsScope = 'auto' } = {}) {
  const live = records.filter((r) => !r.deletedAt);
  const sc = resolveStatsScope(live, statsScope);
  const sel = new Set(siteIds.map(Number));
  const excluded = { deleted: records.length - live.length, scope: 0, otherSite: 0 };
  const by = new Map();
  for (const r of live) {
    if (!sc.inScope(r)) { excluded.scope++; continue; }
    if (sel.size && r.type === 'site' && !sel.has(r.id)) { excluded.otherSite++; continue; }
    if (sel.size && SITE_TYPES.has(r.type) && !sel.has(Number(r.data?.site))) { excluded.otherSite++; continue; }
    (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r);
  }
  return { list: (type) => by.get(type) || [], scope: sc.scope, scopeText: SCOPE_TEXT[sc.scope], excluded };
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const weekdayOf = (d) => WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()];
const mini = (r) => ({ id: r.id, code: r.code, type: r.type, title: titleOf(r), site: r.data?.site ? Number(r.data.site) : null, due: r.data?.dueAt || '', flow: r.data?.flow || r.data?.status || '', priority: r.data?.priority || '' });
const MAX_ITEMS = 50; // 카드 안 목록은 50건까지(전체 건수는 value) — 상세 목록 화면으로 이동해 전체를 본다

// 카드: 값·단위·계산식(분자/분모)·포함 자료(관리번호). value === null 이면 '대상 없음'
function card(key, label, desc, items, extra = {}) {
  return { key, label, desc, value: items.length, unit: '건', items: items.slice(0, MAX_ITEMS).map(mini), more: Math.max(0, items.length - MAX_ITEMS), ...extra };
}

// 종합현황 상단 카드 + 오늘의 핵심 브리핑 + 오늘 처리할 업무 + 사업장별 미처리
export function ccOverview(base, { today = kstToday(), period = '7d', from, to, sites = [] } = {}) {
  const range = periodRange(period, { today, from, to });
  const { list } = base;
  const k = (key) => kpiItems(key, list, { today, range });
  const work = todayWork(list, { today });
  const W = Object.fromEntries(work);
  const waiting = [...W['사업장이 제출한 조치결과'], ...W['보완 요청 후 재제출된 업무'], ...W['담당자 최종 확인 대기']];
  const rateItems = k('siteRate'); const rv = kpiValue('siteRate', rateItems); const st = taskStats(rateItems, today);
  const top = [
    card('urgent', KPIS.urgent.label, KPIS.urgent.desc, k('urgent'), { href: '/info?priority=긴급' }),
    card('todayDue', '오늘 마감 업무', '완료기한이 오늘인 미종료 업무', W['오늘 완료해야 할 업무'], { href: '/tasks?open=1' }),
    card('overdue', KPIS.overdue.label, KPIS.overdue.desc, k('overdue'), { href: '/tasks?overdue=1' }),
    card('waiting', '승인·검토 대기', '사업장이 제출한 조치결과 + 보완 후 재제출 + 담당자 최종 확인 대기', waiting, { href: '/tasks/followup' }),
    card('newImportant', KPIS.newImportant.label, `${KPIS.newImportant.desc} · ${range.from}~${range.to}`, k('newImportant'), { href: '/briefing', period: true }),
    card('openTasks', KPIS.openTasks.label, KPIS.openTasks.desc, k('openTasks'), { href: '/tasks?open=1' }),
    { ...card('siteRate', KPIS.siteRate.label, KPIS.siteRate.desc, rateItems, { href: '/tasks/followup' }), value: st.rate, unit: st.rate === null ? '' : '%', text: rv.unit === '%' ? `${rv.v}% (${st.done}/${st.denom})` : '대상 없음', numerator: st.done, denominator: st.denom, formula: '최종 완료 ÷ (사업장 업무 − 해당 없음 승인 − 취소)' },
  ];
  const brief = briefing(list, { today, limit: 10 }).map((b) => ({ ...mini(b.rec), kind: b.kind, score: b.score, summary: b.summary, action: b.action, due: b.due, impact: b.impact, created: b.created }));
  return {
    today, weekday: weekdayOf(today), range, period, top, briefing: brief,
    work: work.map(([label, items]) => ({ label, value: items.length, items: items.slice(0, MAX_ITEMS).map(mini) })),
    sites: siteBoard(list, { today, sites }),
    basis: CC_BASIS, scope: base.scope, scopeText: base.scopeText, excluded: base.excluded,
  };
}

const open = (t) => (t.data.flow ? !FLOW_CLOSED.includes(t.data.flow) : !['완료', '보류', '해당 없음'].includes(t.data.status));
// 사업장별 미처리 사항: 사업장마다 업무(사업장 배정 업무·사업장 지정 업무) 미종료·기한 초과·보완 요청·제출 대기.
// 자료가 없는 사업장은 '등록된 업무 없음(안전 여부와 무관)'으로 표시하고 순위·우열을 매기지 않는다(사업장명 순).
export function siteBoard(list, { today = kstToday(), sites = [] } = {}) {
  const sel = new Set(sites.map(Number));
  const tasks = list('task').filter((t) => t.data.site);
  const by = new Map();
  for (const t of tasks) (by.get(Number(t.data.site)) || by.set(Number(t.data.site), []).get(Number(t.data.site))).push(t);
  return list('site').filter((s) => !sel.size || sel.has(s.id)).map((s) => {
    // 완료율은 기존 대시보드 '사업장 조치 이행률'과 같은 기준(공통 업무에서 배정된 사업장 업무). 미처리·기한 초과는 사업장의 모든 업무
    const ts = by.get(s.id) || []; const st = taskStats(ts.filter((t) => t.data.parentTask), today); const all = taskStats(ts, today);
    const opens = ts.filter(open);
    const last = ts.map((t) => t.updatedAt || '').sort().pop() || '';
    return {
      id: s.id, code: s.code, name: titleOf(s), industry: (s.data.industries || [s.data.industry]).filter(Boolean).join('·'),
      tasks: ts.length, open: opens.length, overdue: ts.filter((t) => isOverdue(t, today)).length, supplement: all.supplement, submitted: all.submitted + all.reviewing, assigned: st.total,
      rate: st.rate, rateText: st.rate === null ? '대상 없음' : `${st.rate}% (${st.done}/${st.denom})`, lastAt: last,
      status: ts.length ? (opens.length ? '미처리 있음' : '미처리 없음') : '등록된 업무 없음(안전 여부와 무관)',
      items: opens.sort((a, b) => (a.data.dueAt || '9999').localeCompare(b.data.dueAt || '9999')).slice(0, 20).map(mini),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
