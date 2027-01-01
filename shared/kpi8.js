// 8-E KPI·목표관리 — 지표 정의(계산식·분자·분모·출처)와 목표 평가. 실적은 등록 자료로 프로그램이 계산한다(AI·임의 입력 없음).
// 원칙: 분모가 0이면 비율을 만들지 않는다('대상 없음'). 원천 자료가 하나도 없으면 0건 실적으로 보지 않는다('자료 없음').
//       관찰 지표(아차사고 등)는 많고 적음으로 평가하지 않는다. 목표값을 바꾸면 이전 값과 이유를 변경 이력에 남긴다.
import { taskUnits, taskOpen, reviewed } from './dashboard.js';
import { isOverdue, kstToday } from './schema.js';

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const kst = (iso) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10) : '');
const inR = (d, r) => !!d && d >= r.from && d <= r.to;
const pct = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

export const DIRECTIONS = [
  { k: 'up', label: '높을수록 좋음' },
  { k: 'down', label: '낮을수록 좋음' },
  { k: 'range', label: '목표 범위 안 유지' },
  { k: 'exact', label: '목표값과 같아야 함' },
  { k: 'observe', label: '관찰 지표(평가하지 않음)' },
];
export const GOAL_PERIODS = [
  { k: 'ytd', label: '연간(기준일까지 누적)' }, { k: 'year', label: '연간 전체' },
  { k: 'h1', label: '상반기' }, { k: 'h2', label: '하반기' },
  { k: 'q1', label: '1분기' }, { k: 'q2', label: '2분기' }, { k: 'q3', label: '3분기' }, { k: 'q4', label: '4분기' },
  ...Array.from({ length: 12 }, (_, i) => ({ k: `m${String(i + 1).padStart(2, '0')}`, label: `${i + 1}월` })),
];
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function goalRange(year, period = 'ytd', today = kstToday()) {
  const y = Number(year); if (!Number.isInteger(y) || y < 2000 || y > 2100) return { error: '연도를 확인해 주세요.' };
  const span = (m1, m2) => ({ from: `${y}-${String(m1).padStart(2, '0')}-01`, to: `${y}-${String(m2).padStart(2, '0')}-${lastDay(y, m2)}` });
  let r;
  if (period === 'ytd' || period === 'year') r = span(1, 12);
  else if (period === 'h1') r = span(1, 6); else if (period === 'h2') r = span(7, 12);
  else if (/^q[1-4]$/.test(period)) { const q = Number(period[1]); r = span(q * 3 - 2, q * 3); }
  else if (/^m(0[1-9]|1[0-2])$/.test(period)) { const m = Number(period.slice(1)); r = span(m, m); }
  else return { error: '알 수 없는 기간입니다.' };
  const label = GOAL_PERIODS.find((p) => p.k === period).label;
  if (period === 'ytd' && r.to > today) r.to = today < r.from ? r.from : today;
  return { ...r, period, label: `${y}년 ${label}`, notStarted: r.from > today, partial: r.to >= today };
}

// 업무 실제 완료일: 실제 완료일(doneAt) → 흐름 기록의 최종 완료 시각
const doneDate = (t) => t.data.doneAt || kst([...(t.data.flowLog || [])].reverse().find((l) => l.to === '최종 완료')?.at);
const isDone = (t) => t.data.flow === '최종 완료' || (!t.data.flow && t.data.status === '완료');
const isExcluded = (t) => ['해당 없음 승인', '취소'].includes(t.data.flow) || (!t.data.flow && t.data.status === '해당 없음');

// 지표 정의서(docs/PHASE8_KPI_DEFINITIONS.md와 같은 내용)
export const METRICS = [
  { k: 'taskDoneRate', mean: '기한이 돌아온 업무를 얼마나 끝냈는지', label: '업무 완료율', unit: '%', kind: 'rate', dir: 'up', source: '업무관리', cycle: '월', formula: '완료 업무 ÷ (완료기한이 기간 안인 업무 − 해당 없음·취소)', num: '완료(최종 완료·완료) 업무', den: '완료기한이 기간 안인 업무(해당 없음·취소 제외)', include: '공통 업무에 사업장 업무가 있으면 사업장 업무만', exclude: '삭제·해당 없음·취소, 완료기한 없는 업무', caution: '완료기한을 입력하지 않은 업무는 집계되지 않습니다.' },
  { k: 'taskOnTimeRate', mean: '끝낸 업무 중 기한을 지킨 비율', label: '업무 기한 내 완료율', unit: '%', kind: 'rate', dir: 'up', source: '업무관리', cycle: '월', formula: '기한 내 완료 ÷ 완료일·기한이 모두 있는 완료 업무', num: '실제 완료일 ≤ 완료기한인 업무', den: '완료기한이 기간 안이고 완료일이 확인되는 완료 업무', include: '실제 완료일(없으면 최종 완료 처리 시각)', exclude: '완료일을 확인할 수 없는 업무', caution: '완료일이 기록되지 않은 과거 업무는 분모에서 빠집니다.' },
  { k: 'overdueTasks', mean: '지금 기한을 넘긴 채 남아 있는 업무', label: '기한 초과 업무 수', unit: '건', kind: 'count', dir: 'down', source: '업무관리', cycle: '일', formula: '기준일 현재 완료기한이 지난 미종료 업무 수', num: '기한 초과 미종료 업무', den: '—', include: '기준일 현재 상태', exclude: '종료(완료·해당 없음·취소·보류) 업무', caution: '기간과 무관하게 기준일(오늘) 현재 값입니다.' },
  { k: 'siteRate', mean: '본사가 사업장에 배정한 공통 업무의 이행 정도', label: '사업장 조치 이행률', unit: '%', kind: 'rate', dir: 'up', source: '업무관리(사업장 배정 업무)', cycle: '월', formula: '최종 완료 ÷ (배정된 사업장 업무 − 해당 없음 승인 − 취소)', num: '최종 완료된 사업장 업무', den: '공통 업무에서 배정된 사업장 업무 중 완료기한이 기간 안인 것(해당 없음 승인·취소 제외)', include: '공통 업무 배정분', exclude: '삭제·해당 없음 승인·취소', caution: '대시보드 카드는 전체 기간, 목표 평가는 완료기한이 기간 안인 업무만 셉니다.' },
  { k: 'lawReviewRate', mean: '새로 등록된 법령 변경을 담당자가 검토한 정도', label: '법령 변경 검토 완료율', unit: '%', kind: 'rate', dir: 'up', source: '법령 변경', cycle: '월', formula: '검토 완료 ÷ 기간 안 등록된 법령 변경', num: "검토 상태가 '검토 완료'이고 이후 변경이 없는 건", den: '기간 안 등록된 법령 변경', include: '수집·직접 등록 모두', exclude: '삭제 자료', caution: '검토 완료 후 원문이 바뀌면 다시 미검토로 셉니다.' },
  { k: 'raDone', mean: '기간 안에 실시(평가일 기준)한 위험성평가 기록', label: '위험성평가 실시 건수', unit: '건', kind: 'count', dir: 'up', source: '위험성평가', cycle: '분기', formula: '평가일이 기간 안인 위험성평가 기록 수', num: '평가일이 기간 안인 기록', den: '—', include: '평가일이 입력된 기록', exclude: '평가일 없는 기록·삭제 자료', caution: '근로자 참여·서명·완료 여부는 담당자가 입력한 기록만 사용합니다.', sourceType: 'ra' },
  { k: 'inspections', mean: '기간 안에 실시한 현장점검', label: '현장점검 건수', unit: '건', kind: 'count', dir: 'up', source: 'AI 현장점검', cycle: '월', formula: '점검일이 기간 안인 현장점검 수', num: '볼 수 있는 점검', den: '—', include: '현장점검 메뉴의 점검', exclude: '삭제된 점검', caution: '점검 건수가 많고 적음만으로 안전수준을 판단하지 않습니다.', sourceType: 'inspect' },
  { k: 'improveDoneRate', mean: '현장점검에서 요청한 개선조치를 승인 완료한 정도', label: '개선조치 완료율', unit: '%', kind: 'rate', dir: 'up', source: 'AI 현장점검·개선 전후', cycle: '월', formula: '개선완료(승인 완료) ÷ 개선요청', num: '승인 완료된 개선요청', den: "점검일이 기간 안인 위험요인 중 개선요청이 만들어진 것('해당 없음' 제외)", include: '개선 전후 검토·개선 업무', exclude: "'해당 없음'", caution: '7.5단계 성과분석과 같은 계산입니다.', sourceType: 'inspect' },
  { k: 'improveOnTimeRate', mean: '개선조치를 완료예정일 안에 끝낸 정도', label: '개선 기한 내 완료율', unit: '%', kind: 'rate', dir: 'up', source: 'AI 현장점검·개선 전후', cycle: '월', formula: '완료예정일 이전 승인 ÷ 완료예정일이 있는 개선완료', num: '완료예정일 이전(당일 포함) 승인', den: '완료예정일이 있는 개선완료', include: '승인 완료 건', exclude: '완료예정일 없는 건', caution: '', sourceType: 'inspect' },
  { k: 'nearmissCount', mean: '기간 안에 등록된 아차사고 기록', label: '아차사고 등록건수', unit: '건', kind: 'count', dir: 'observe', source: '아차사고', cycle: '월', formula: "발생일이 기간 안인 아차사고 기록 수('해당 없음' 제외)", num: '기간 안 발생 기록', den: '—', include: '발생일이 입력된 기록', exclude: "'해당 없음'·삭제 자료", caution: '신고가 많다는 것만으로 안전관리 수준이 낮다고 평가하지 않습니다(관찰 지표 권장).', sourceType: 'nearmiss' },
];
export const metricOf = (k) => METRICS.find((m) => m.k === k);

const val = (m, value, num, den, extra = {}) => ({ value, num, den, text: value === null ? (m.kind === 'rate' ? '대상 없음(분모 0)' : '자료 없음') : m.kind === 'rate' ? `${value}% (${num}/${den})` : `${value}${m.unit}`, ...extra });
const NONE = (m, why) => ({ value: null, num: null, den: null, text: why, none: true });

// 실적 계산. list(type)는 공통 기준(basisList)을 적용한 목록, ins는 현장점검 집계({any, total}) 또는 null
export function metricValue(key, list, range, { today = kstToday(), ins = null } = {}) {
  const m = metricOf(key); if (!m) return null;
  const units = () => taskUnits(list('task'));
  switch (key) {
    case 'taskDoneRate': {
      const t = units().filter((x) => inR(x.data.dueAt, range) && !isExcluded(x));
      const d = t.filter(isDone).length; return val(m, pct(d, t.length), d, t.length);
    }
    case 'taskOnTimeRate': {
      const t = units().filter((x) => inR(x.data.dueAt, range) && isDone(x) && ymd.test(doneDate(x) || ''));
      const d = t.filter((x) => doneDate(x) <= x.data.dueAt).length; return val(m, pct(d, t.length), d, t.length);
    }
    case 'overdueTasks': {
      if (!list('task').length) return NONE(m, '자료 없음(등록된 업무 없음)');
      const n = units().filter((x) => taskOpen(x) && isOverdue(x, today)).length; return val(m, n, n, null);
    }
    case 'siteRate': {
      const t = list('task').filter((x) => x.data.parentTask && inR(x.data.dueAt, range) && !isExcluded(x));
      const d = t.filter(isDone).length; return val(m, pct(d, t.length), d, t.length);
    }
    case 'lawReviewRate': {
      const t = list('law_change').filter((x) => inR(kst(x.createdAt), range));
      const d = t.filter(reviewed).length; return val(m, pct(d, t.length), d, t.length);
    }
    case 'raDone': {
      if (!list('ra').length) return NONE(m, '자료 없음(등록된 위험성평가 없음)');
      const n = list('ra').filter((x) => inR(x.data.evalDate, range)).length; return val(m, n, n, null);
    }
    case 'nearmissCount': {
      if (!list('nearmiss').length) return NONE(m, '자료 없음(등록된 아차사고 기록 없음)');
      const n = list('nearmiss').filter((x) => x.data.status !== '해당 없음' && inR(x.data.occurredAt, range)).length; return val(m, n, n, null);
    }
    case 'inspections': case 'improveDoneRate': case 'improveOnTimeRate': {
      if (!ins) return NONE(m, '현장점검 집계를 불러오지 못했습니다');
      if (!ins.any) return NONE(m, '자료 없음(등록된 현장점검 없음)');
      if (key === 'inspections') return val(m, ins.total.inspections, ins.total.inspections, null);
      const f = ins.total[key === 'improveDoneRate' ? 'doneRate' : 'onTimeRate'];
      return val(m, f.value, f.num, f.den);
    }
    default: return null;
  }
}

// 목표 평가. 반환 status: 달성 / 미달 / 평가 불가 / 관찰 지표 / 기간 시작 전
export function evaluateGoal(goal, actual, range) {
  if (range?.notStarted) return { status: '기간 시작 전', achieved: null, note: '평가 기간이 아직 시작되지 않았습니다.' };
  if (goal.direction === 'observe') return { status: '관찰 지표', achieved: null, note: '추이만 보며 달성 여부를 판단하지 않습니다.' };
  if (!actual || actual.value === null) return { status: '평가 불가', achieved: null, note: actual?.text || '실적 없음' };
  const v = actual.value; const t = Number(goal.target); const tx = goal.targetMax === null || goal.targetMax === undefined ? null : Number(goal.targetMax);
  let ok;
  if (goal.direction === 'up') ok = v >= t;
  else if (goal.direction === 'down') ok = v <= t;
  else if (goal.direction === 'range') ok = v >= t && v <= tx;
  else ok = v === t;
  const partial = range?.partial && range.period !== 'ytd';
  return { status: ok ? '달성' : '미달', achieved: ok, gap: Math.round((v - t) * 10) / 10,
    rate: goal.direction === 'up' && t > 0 ? Math.round((v / t) * 1000) / 10 : null,
    note: partial ? '기간이 끝나지 않아 기준일 현재 값입니다.' : '' };
}

// 가중 달성 비율: 평가 가능한(달성/미달) 목표 중 가중치 합 기준. 평가 가능한 목표가 없으면 값 없음
export function overallScore(rows) {
  const ev = rows.filter((r) => r.eval.achieved !== null && Number(r.goal.weight) > 0);
  const wSum = ev.reduce((a, r) => a + Number(r.goal.weight), 0);
  const okW = ev.filter((r) => r.eval.achieved).reduce((a, r) => a + Number(r.goal.weight), 0);
  const skipped = rows.length - ev.length;
  if (!wSum) return { value: null, text: '평가 가능한 목표 없음', skipped };
  const v = Math.round((okW / wSum) * 1000) / 10;
  return { value: v, text: `${v}% (달성 가중치 ${okW}/${wSum})`, achieved: ev.filter((r) => r.eval.achieved).length, evaluable: ev.length, skipped };
}

// 입력 검사(서버). 반환: { goal } 또는 { error }
const str = (v, n) => String(v ?? '').trim().slice(0, n);
export function validateGoal(b = {}, { siteIds = null } = {}) {
  const year = Number(b.year); if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: '연도를 확인해 주세요.' };
  const m = metricOf(b.metric); if (!m) return { error: '지표를 골라 주세요.' };
  const direction = DIRECTIONS.some((d) => d.k === b.direction) ? b.direction : m.dir;
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  const target = num(b.target); const targetMax = num(b.targetMax);
  if (direction !== 'observe') {
    if (target === null || !Number.isFinite(target) || target < 0) return { error: '목표값은 0 이상의 숫자로 입력해 주세요.' };
    if (m.kind === 'rate' && target > 100) return { error: '비율 목표는 0~100 사이로 입력해 주세요.' };
    if (direction === 'range' && (targetMax === null || !Number.isFinite(targetMax) || targetMax < target || (m.kind === 'rate' && targetMax > 100))) return { error: '범위 목표는 최댓값을 최솟값 이상으로 입력해 주세요.' };
  }
  const weight = b.weight === '' || b.weight === undefined || b.weight === null ? 0 : Number(b.weight);
  if (!Number.isInteger(weight) || weight < 0 || weight > 100) return { error: '가중치는 0~100 사이 정수로 입력해 주세요.' };
  const site = b.site === '' || b.site === null || b.site === undefined ? null : Number(b.site);
  if (site !== null && (!Number.isInteger(site) || (siteIds && !siteIds.has(site)))) return { error: '사업장을 찾을 수 없습니다.' };
  const cycle = GOAL_PERIODS.some((p) => p.k === b.cycle) ? b.cycle : 'ytd';
  return { goal: { year, metric: m.k, direction, target: direction === 'observe' ? null : target, targetMax: direction === 'range' ? targetMax : null, unit: m.unit, weight, site, cycle,
    title: str(b.title, 100) || m.label, owner: str(b.owner, 50), note: str(b.note, 500) } };
}
export const GOAL_FIELDS = ['year', 'metric', 'direction', 'target', 'targetMax', 'weight', 'site', 'cycle', 'title', 'owner', 'note'];
export function goalDiff(before, after) {
  const ch = {};
  for (const f of GOAL_FIELDS) if (JSON.stringify(before[f] ?? null) !== JSON.stringify(after[f] ?? null)) ch[f] = [before[f] ?? null, after[f] ?? null];
  return ch;
}
