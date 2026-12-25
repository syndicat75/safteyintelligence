// 5-G 사고 동향 분석: 수집·등록된 재해사례만 기간·유형·공정별로 센다(AI 호출 없음).
// 수집 사례 건수는 실제 재해율·발생확률이 아니다. 표본이 작으면 추세·증감을 표시하지 않는다.
export const MIN_TREND_N = 30; // 이 수 미만이면 추세 판단 문구를 만들지 않음
export const MIN_COMPARE_N = 10; // 두 기간 모두 이 수 이상일 때만 증감 표시
const d10 = (v) => String(v || '').slice(0, 10);
// 발생일 → 발생 연·월(그 달 1일로 집계) → 자료 게시일 순서
export const incDate = (r) => d10(r.data?.occurredAt || (/^\d{4}-\d{2}$/.test(r.data?.occurredMonth || '') ? `${r.data.occurredMonth}-01` : '') || r.data?.disclosedAt) || '';
const periodKey = (date, unit) => (unit === 'quarter' ? `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}` : unit === 'year' ? date.slice(0, 4) : date.slice(0, 7));
const count = (arr, f) => { const m = {}; for (const r of arr) for (const k of [].concat(f(r) || '미분류')) m[k || '미분류'] = (m[k || '미분류'] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ key: k, n })); };

export function incidentTrend(list, { from, to, industry = '', unit = 'month' } = {}) {
  const all = list.filter((r) => r && !r.deletedAt && !r.demo);
  const noDate = all.filter((r) => !incDate(r)).length;
  const inRange = all.filter((r) => { const d = incDate(r); return d && (!from || d >= from) && (!to || d <= to); })
    .filter((r) => !industry || (r.data.industries || []).includes(industry));
  const periods = count(inRange, (r) => periodKey(incDate(r), unit)).sort((a, b) => a.key.localeCompare(b.key));
  const n = inRange.length;
  const limits = [
    '수집·등록된 사례 기준 건수입니다. 전체 산업의 실제 재해율이나 특정 사업장의 사고 발생확률이 아닙니다.',
    '수집 기관·수집 시작 시점에 따라 기간별 건수가 달라질 수 있습니다(수집량 변화와 실제 사고 증감을 구분할 수 없음).',
  ];
  if (n < MIN_TREND_N) limits.push(`표본 ${n}건으로 ${MIN_TREND_N}건 미만이라 추세를 판단하지 않습니다.`);
  const monthOnly = inRange.filter((r) => !r.data.occurredAt && /^\d{4}-\d{2}$/.test(r.data.occurredMonth || '')).length;
  if (monthOnly) limits.push(`발생 연·월만 있는 사례 ${monthOnly}건은 그 달 1일 기준으로 셌습니다(일 단위 기간 경계에서 오차 가능).`);
  const pubOnly = inRange.filter((r) => !r.data.occurredAt && !r.data.occurredMonth).length;
  if (pubOnly) limits.push(`발생 시점이 없는 사례 ${pubOnly}건은 자료 게시일 기준입니다.`);
  if (noDate) limits.push(`발생일·공개일이 없는 사례 ${noDate}건은 기간 집계에서 빠졌습니다.`);
  return {
    n, unit, from: from || '', to: to || '', industry, noDate, periods,
    byType: count(inRange, (r) => r.data.accidentType),
    byProcess: count(inRange, (r) => r.data.process).slice(0, 10),
    byEquipment: count(inRange, (r) => r.data.equipment).slice(0, 10),
    byCause: count(inRange, (r) => r.data.causeStatus || '조사 중'),
    trendAllowed: n >= MIN_TREND_N, limits,
  };
}

// 두 기간 비교: 두 기간 모두 표본이 충분할 때만 증감(건수 차이)을 돌려준다. 비율(%)은 만들지 않는다.
export function comparePeriods(list, a, b, opts = {}) {
  const A = incidentTrend(list, { ...opts, ...a }); const B = incidentTrend(list, { ...opts, ...b });
  const ok = A.n >= MIN_COMPARE_N && B.n >= MIN_COMPARE_N;
  return { a: A.n, b: B.n, allowed: ok, diff: ok ? B.n - A.n : null, note: ok ? '건수 차이만 표시(수집량 변화 영향 가능)' : `두 기간 모두 ${MIN_COMPARE_N}건 이상일 때만 비교합니다.` };
}
