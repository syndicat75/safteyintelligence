// 2-E — 통합 대시보드 집계(화면 카드와 상세 목록이 같은 함수를 써서 건수가 정확히 일치하도록 한다)
// 브라우저에 이미 있는 자료(증분 동기화된 캐시)만 사용 — 대시보드 조회로 Firestore 추가 읽기·AI 호출 없음.
import { kstToday, daysBetween, isOverdue, FLOW_CLOSED, taskStats, titleOf } from './schema.js';

export const PERIODS = [['today', '오늘'], ['7d', '최근 7일'], ['30d', '최근 30일'], ['month', '이번 달'], ['lastMonth', '지난달'], ['custom', '사용자 지정']];
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const kst = (iso) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10) : '');

export function periodRange(period = '7d', { today = kstToday(), from, to } = {}) {
  switch (period) {
    case 'today': return { from: today, to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case 'month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastMonth': { const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCDate(0); const e = d.toISOString().slice(0, 10); return { from: `${e.slice(0, 7)}-01`, to: e }; }
    case 'custom': return { from: /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? from : addDays(today, -6), to: /^\d{4}-\d{2}-\d{2}$/.test(to || '') ? to : today };
    default: return { from: addDays(today, -6), to: today };
  }
}
const inRange = (d, r) => !!d && d >= r.from && d <= r.to;
export const effectiveDates = (r) => [...new Set([...(r.data.effectiveDates || []), r.data.effectiveAt].filter(Boolean))].sort();
export const reviewed = (r) => r.data.reviewStatus === '검토 완료' && !r.data.sourceStale && !r.data.changed;
const important = (r) => ['긴급', '중요'].includes(r.data.priority);
const FATAL = /사망|중대재해|숨[져지]|사상/;
// 사고가 아니라 정책·사업·통계 기사(예: '중대재해 예방 사업 성과', '사고사망자 감소')는 중대재해 사고로 세지 않는다
const NON_EVENT = /예방\s*(사업|지원|활동|캠페인|협약|교육)|지원\s*사업|성과|감소|캠페인|간담회|세미나|설명회|협약|공모|우수\s*사례/;
const isFatalEvent = (x) => FATAL.test(`${x.data.title} ${x.data.overview || ''} ${x.data.damage || ''}`) && !NON_EVENT.test(x.data.title || '');
const MAIN = ['레미콘', '석산', '아스콘'];
// 사고 기준일: 발생일 → 공개일. 둘 다 없으면 기간 집계에서 제외(소급 수집한 과거 사고를 '최근 사고'로 세지 않음).
export const incidentDate = (x) => {
  if (x.data.occurredAt || x.data.disclosedAt) return x.data.occurredAt || x.data.disclosedAt;
  // 날짜 필드가 없고 제목·개요에 등록 연도보다 이전 연도(예: '2022년 2월경')가 있으면 과거 사고로 본다
  const created = kst(x.createdAt);
  const ys = [...`${x.data.title || ''} ${x.data.overview || ''}`.matchAll(/((?:19|20)\d{2})년/g)].map((m) => Number(m[1])).filter((y) => y < Number(created.slice(0, 4)));
  if (ys.length) return `${Math.min(...ys)}-01-01`;
  return ''; // 발생일·공개일을 알 수 없으면 '최근 사고'로 세지 않는다(등록일은 수집일일 뿐)
};
// 공통 업무에 사업장별 업무가 있으면 공통 업무는 집계에서 빼고 사업장 업무만 센다(중복 집계 방지)
export function taskUnits(tasks) {
  const parents = new Set(tasks.map((t) => Number(t.data.parentTask)).filter(Boolean));
  return tasks.filter((t) => !parents.has(t.id));
}
export const taskOpen = (t) => (t.data.flow ? !FLOW_CLOSED.includes(t.data.flow) : !['완료', '보류', '해당 없음'].includes(t.data.status));
export function impactLevelOf(imp) {
  if (!imp) return null;
  const d = imp.data;
  return d.review?.decision ? { by: '담당자', v: d.review.decision } : d.ai?.relevance ? { by: 'AI 초안', v: d.ai.relevance } : d.ruleAt?.relevance ? { by: '규칙', v: d.ruleAt.relevance } : null;
}
const HIGH = ['매우 높음', '높음', '적용', '해당'];

export const KPIS = {
  urgent: { label: '긴급 확인 필요', desc: '중요도 긴급 · 검토 미완료(정보·법령 변경·재해사례)', period: false },
  newImportant: { label: '신규 중요정보', desc: '기간 내 등록 · 중요도 긴급/중요', period: true },
  effective30: { label: '30일 이내 법령 시행', desc: '오늘~30일 후 시행(조문별 시행일 포함)', period: false },
  highImpact: { label: '당사 영향도 높은 변경사항', desc: '법령 변경 중 영향 분석 관련성 높음 이상(담당자 판단 우선)', period: false },
  fatal: { label: '최근 동종업종 중대재해', desc: '기간 내 발생(발생일 없으면 공개일 기준, 둘 다 미확인인 자료는 제외) · 레미콘/석산/아스콘 · 사망·중대재해 표현', period: true },
  openTasks: { label: '미완료 후속조치', desc: '종료(완료·해당 없음 승인·취소·보류) 전 업무(공통 업무는 사업장 업무로 집계)', period: false },
  overdue: { label: '기한 초과 업무', desc: '완료기한이 지난 미종료 업무', period: false },
  siteRate: { label: '사업장 조치 이행률', desc: '최종 완료 ÷ (대상 − 해당 없음 승인 − 취소)', period: false },
};

// list(type) → 레코드 배열
export function kpiItems(key, list, { today = kstToday(), range } = {}) {
  const r = range || periodRange('7d', { today });
  const docs = () => [...list('info'), ...list('law_change'), ...list('incident')];
  switch (key) {
    case 'urgent': return docs().filter((x) => x.data.priority === '긴급' && !reviewed(x));
    case 'newImportant': return docs().filter((x) => important(x) && inRange(kst(x.createdAt), r));
    case 'effective30': return list('law_change').filter((x) => effectiveDates(x).some((d) => d >= today && d <= addDays(today, 30)));
    case 'highImpact': {
      const imps = new Map(list('impact').map((i) => [Number(i.data.targetId), i]));
      return list('law_change').filter((x) => { const l = impactLevelOf(imps.get(x.id)); return l && HIGH.includes(l.v); });
    }
    case 'fatal': return list('incident').filter((x) => (x.data.industries || []).some((i) => MAIN.includes(i)) && isFatalEvent(x) && inRange(incidentDate(x), r));
    case 'openTasks': return taskUnits(list('task')).filter(taskOpen);
    case 'overdue': return taskUnits(list('task')).filter((t) => isOverdue(t, today));
    case 'siteRate': return list('task').filter((t) => t.data.parentTask);
    default: return [];
  }
}
export function kpiValue(key, items) {
  if (key === 'siteRate') { const s = taskStats(items); return s.rate === null ? { v: '대상 없음', unit: '' } : { v: s.rate, unit: '%', sub: `완료 ${s.done}/${s.denom}` }; }
  return { v: items.length, unit: '건' };
}

// 오늘의 핵심 브리핑(최대 10건): 이미 검토 완료한 자료는 변경이 없는 한 제외, 오래된 자료 반복 노출 방지(최근 30일 등록 또는 30일 내 시행만)
export function briefing(list, { today = kstToday(), limit = 10 } = {}) {
  const imps = new Map(list('impact').map((i) => [Number(i.data.targetId), i]));
  const since = addDays(today, -30);
  const out = [];
  for (const x of [...list('info'), ...list('law_change'), ...list('incident')]) {
    if (reviewed(x)) continue;
    const created = kst(x.createdAt);
    const eff = effectiveDates(x).find((d) => d >= today) || (x.data.effectiveAt >= today ? x.data.effectiveAt : '');
    const effSoon = eff && eff <= addDays(today, 30);
    const lvl = impactLevelOf(imps.get(x.id));
    const fatal = x.type === 'incident' && isFatalEvent(x) && (x.data.industries || []).some((i) => MAIN.includes(i)) && incidentDate(x) >= since; // 과거 사고 소급 수집분은 '중대재해' 가점 없음
    const types = x.data.infoTypes || [];
    const policy = types.includes('정책 및 감독 동향') || /감독/.test(x.data.title || '');
    const raRule = types.includes('위험성평가') || /위험성평가|인정기준|재인정/.test(x.data.title || '');
    let score = 0; const reasons = []; // reasons: 화면에 보이는 선정 이유(점수 규칙 그대로, 8-C)
    if (x.data.priority === '긴급') { score += 4; reasons.push('중요도 긴급'); } else if (x.data.priority === '중요') { score += 2; reasons.push('중요도 중요'); }
    if (effSoon) { score += 3; reasons.push(`30일 이내 시행(${eff})`); }
    if (lvl && HIGH.includes(lvl.v)) { score += 3; reasons.push(`당사 영향도 ${lvl.v}`); }
    if (fatal) { score += 3; reasons.push('최근 동종업종 중대재해'); }
    if (policy) { score += 1; reasons.push('정책·감독 동향'); }
    if (raRule) { score += 1; reasons.push('위험성평가 관련'); }
    if (score < 3) continue;
    if (created < since && !effSoon) continue; // 과거 자료 반복 노출 방지
    if (x.type === 'incident' && incidentDate(x) && incidentDate(x) < since && !effSoon) continue; // 소급 수집한 과거 사고
    const summary = x.type === 'incident' ? x.data.overview : x.type === 'law_change' ? (x.data.keyChanges || x.data.target) : x.data.summary || x.data.body;
    const action = x.type === 'incident' ? x.data.applyNeeds || x.data.prevention : x.type === 'law_change' ? x.data.actions || x.data.prepNeeds : x.data.followupAction || x.data.applyNote;
    const imp = imps.get(x.id);
    out.push({ rec: x, score, reasons, created, due: eff || x.data.followupDue || x.data.dueAt || '', summary: String(summary || '').replace(/\s+/g, ' ').slice(0, 220),
      impact: lvl, action: String(action || '').replace(/\s+/g, ' ').slice(0, 160), siteCount: imp?.data.siteIds?.length ?? null,
      kind: x.type === 'law_change' ? '법령 변경' : x.type === 'incident' ? (fatal ? '동종업종 중대재해' : '재해사례') : (types[0] || '정보') });
  }
  const tp = (x) => (x.rec.type === 'law_change' ? 0 : x.rec.type === 'incident' ? 1 : 2); // 동점이면 법령 변경(검토 절차가 있는 자료) 우선
  out.sort((a, b) => b.score - a.score || tp(a) - tp(b) || (a.due || '9999').localeCompare(b.due || '9999') || b.created.localeCompare(a.created));
  // 같은 내용(정보·법령 변경으로 각각 등록된 같은 개정 등)은 한 번만 — 점수 높은 쪽(동점이면 법령 변경) 유지
  const key = (t) => String(t || '').replace(/^\[[^\]]*\]\s*/, '').replace(/[\s·()（）\[\]'"‘’“”.,-]/g, '').toLowerCase();
  const seen = new Set(); const uniq = [];
  for (const b of out) { const k = key(titleOf(b.rec)); if (k && seen.has(k)) continue; seen.add(k); uniq.push(b); }
  return uniq.slice(0, limit);
}

// 오늘 처리해야 할 업무
export function todayWork(list, { today = kstToday() } = {}) {
  const units = taskUnits(list('task'));
  const resubmitted = (t) => t.data.flow === '조치결과 제출' && (t.data.flowLog || []).some((l) => l.to === '보완 요청');
  return [
    ['오늘 완료해야 할 업무', units.filter((t) => taskOpen(t) && t.data.dueAt === today)],
    ['기한을 초과한 업무', units.filter((t) => isOverdue(t, today))],
    ['오늘 검토해야 하는 법령', list('law_change').filter((c) => !reviewed(c) && [c.data.companyApplyAt, ...effectiveDates(c)].some((d) => d && d >= today && d <= addDays(today, 7)))],
    ['사업장이 제출한 조치결과', units.filter((t) => t.data.flow === '조치결과 제출' && !resubmitted(t))],
    ['보완 요청 후 재제출된 업무', units.filter(resubmitted)],
    ['담당자 최종 확인 대기', units.filter((t) => t.data.flow === '본사 검토 중' || t.data.flow === '해당 없음 검토')],
    ['중요한 미검토 수집정보', list('inbox').filter((i) => i.data.important && i.data.status === '검토 대기')],
  ];
}

// 업종별 동향(기간 내)
export function industryTrend(list, industry, { range, today = kstToday() } = {}) {
  const r = range || periodRange('30d', { today });
  const ind = (x) => { const l = x.data.industries || []; return industry === '공통' ? l.includes('공통') || !l.length : l.includes(industry); };
  const recent = (x) => inRange(kst(x.createdAt), r) || inRange(x.data.disclosedAt, r) || inRange(x.data.occurredAt, r);
  const info = list('info').filter((x) => ind(x) && recent(x));
  const inc = list('incident').filter((x) => ind(x) && inRange(incidentDate(x), r));
  const hz = new Map();
  for (const x of inc) if (x.data.accidentType) hz.set(x.data.accidentType, (hz.get(x.data.accidentType) || 0) + 1);
  return {
    info, incidents: inc, fatal: inc.filter(isFatalEvent),
    laws: list('law_change').filter((x) => ind(x) && recent(x)),
    guides: info.filter((x) => (x.data.infoTypes || []).includes('안전보건 기술지침')),
    hazards: [...hz.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    openTasks: taskUnits(list('task')).filter((t) => taskOpen(t) && ind(t)),
  };
}

// 법령 시행 일정(조문별 시행일·당사 준비기한 구분)
export function lawSchedule(list, { today = kstToday() } = {}) {
  const tasksBy = new Map();
  const links = list('task');
  for (const t of links) if (t.data.origin?.id) (tasksBy.get(t.data.origin.id) || tasksBy.set(t.data.origin.id, []).get(t.data.origin.id)).push(t);
  const rows = [];
  for (const c of list('law_change')) {
    const ds = effectiveDates(c).filter((d) => d >= today);
    if (!ds.length) continue;
    const prep = c.data.companyApplyAt || (tasksBy.get(c.id) || []).map((t) => t.data.internalDue || t.data.dueAt).filter(Boolean).sort()[0] || '';
    for (const d of ds) {
      const left = daysBetween(today, d);
      rows.push({ rec: c, date: d, multi: ds.length > 1 || (c.data.effectiveDates || []).length > 1, prep, left, bucket: left <= 7 ? '7일 이내' : left <= 30 ? '30일 이내' : left <= 60 ? '60일 이내' : left <= 90 ? '90일 이내' : '이후 일정' });
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

// 사업장별 이행현황(순위·우열 판단 없음 — 사업장명 순)
export function sitePerformance(list, { today = kstToday() } = {}) {
  const kids = list('task').filter((t) => t.data.parentTask && t.data.site);
  const by = new Map();
  for (const k of kids) (by.get(Number(k.data.site)) || by.set(Number(k.data.site), []).get(Number(k.data.site))).push(k);
  return list('site').filter((s) => by.has(s.id)).map((s) => {
    const ks = by.get(s.id); const st = taskStats(ks, today);
    return { site: s, assigned: st.total, done: st.done, inProgress: st.accepted + st.inProgress + st.submitted + st.reviewing + st.notAccepted, overdue: st.overdue, supplement: st.supplement, rate: st.rate };
  }).sort((a, b) => titleOf(a.site).localeCompare(titleOf(b.site), 'ko'));
}

// 8.5단계 2차: 메인 대시보드 상단에 실제로 그리는 만큼만 남긴다(서버 응답 크기 줄이기 — 서버 집계·브라우저 계산 모두 같은 모양).
// 건수(n)는 줄이기 전 전체 건수. 화면은 오늘 업무 4건·업종 동향 2건·법령 일정 구간별 5건까지만 보여 준다.
export const TREND_KEYS = ['info', 'fatal', 'incidents', 'laws', 'guides', 'openTasks'];
export const SCHED_BUCKETS = ['7일 이내', '30일 이내', '60일 이내', '90일 이내', '이후 일정'];
export function dashView({ work, trend, sched, ...rest }) {
  const schedN = Object.fromEntries(SCHED_BUCKETS.map((b) => [b, sched.filter((r) => r.bucket === b).length]));
  return {
    ...rest,
    work: work.map(([label, items]) => [label, items.slice(0, 4), items.length]),
    trend: { ...Object.fromEntries(TREND_KEYS.map((k) => [k, { top: (trend[k] || []).slice(0, 2), n: (trend[k] || []).length }])), hazards: trend.hazards || [] },
    sched: SCHED_BUCKETS.flatMap((b) => sched.filter((r) => r.bucket === b).slice(0, 5)), schedN,
  };
}
