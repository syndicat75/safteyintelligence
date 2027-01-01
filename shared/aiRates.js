// 4.5-D AI·예약 지표 분리 계산(서버·화면 공통, AI 호출 없음).
// 정상적인 사용량 한도 도달은 장애가 아니므로 '예약 실행 성공'에 포함하고 '한도 도달률'로 따로 보여 준다.
import { outcome, badge } from './schedule.js';

const SCHEDULED = ['morning', 'midday', 'afternoon'];
const pct = (n, d) => (d > 0 ? Math.round((1000 * n) / d) / 10 : null);
const KST = 9 * 3600000;
const dayOf = (iso) => new Date(Date.parse(iso) + KST).toISOString().slice(0, 10);
const planned = { morning: [7, 30], midday: [11, 30], afternoon: [16, 30] };

// runs: meta/ai_queue.runs(최신 순), days: meta/ai_usage.recentDays, collect: 수집처 상태 목록, wait: [{day, wait}]
export function aiRates({ runs = [], days = [], collect = [], waitSeries = [], now = Date.now() } = {}) {
  const closed = runs.filter((r) => SCHEDULED.includes(r.mode) && !r.running);
  const states = closed.map((r) => badge(outcome(r, now))[0]);
  const ok = states.filter((s) => s === 'ok' || s === 'limit').length;
  const limit = states.filter((s) => s === 'limit').length;
  // 정상 분석 성공률: 실제 AI 요청 중 결과를 저장한 비율(무료 한도 초과 거부는 따로 센다)
  const sum = (k) => days.reduce((n, d) => n + (Number(d[k]) || 0), 0);
  const calls = sum('auto') + sum('manual');
  const fail = sum('fail');
  const quota = days.reduce((n, d) => n + (Number(d.limitHits?.quota) || 0), 0);
  const analyzed = runs.reduce((n, r) => n + (r.analyzed || 0), 0);
  const reused = runs.reduce((n, r) => n + (r.reused || 0), 0);
  const runFailed = runs.reduce((n, r) => n + (r.failed || 0), 0);
  // 평균 실행 지연: 예정 시각(KST) 대비 실제 시작(분)
  const delays = closed.map((r) => {
    const [h, m] = planned[r.mode];
    const due = Date.parse(dayOf(r.at) + 'T' + String(h).padStart(2, '0') + ':' + m + ':00+09:00');
    return (Date.parse(r.at) - due) / 60000;
  }).filter((x) => Number.isFinite(x) && x >= 0 && x < 600);
  const autoCollect = collect.filter((s) => s.auto && !s.needsSetup);
  const collectOk = autoCollect.filter((s) => s.lastOk !== false).length;
  const w = waitSeries.filter((x) => x.wait != null);
  const first = w[0]?.wait, last = w.at(-1)?.wait;
  return {
    scheduledRuns: closed.length,
    scheduledSuccess: pct(ok, closed.length), // 예약 실행 성공률
    limitReached: pct(limit, closed.length), // 한도 도달률
    analysisSuccess: pct(analyzed, analyzed + runFailed), // 정상 분석 성공률(대기열 실행 기준)
    apiErrorRate: pct(Math.max(0, fail - quota), calls), // API 오류율(무료 한도 거부 제외)
    quotaRejects: quota,
    reuseRate: pct(reused, analyzed + reused), // 재사용률
    queueReduction: first > 0 && last != null ? pct(first - last, first) : null, // 대기열 감소율(음수 = 증가)
    collectSuccess: pct(collectOk, autoCollect.length), // 수집 성공률(최근 실행 기준 수집처 비율)
    avgDelayMin: delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null,
    basis: { calls, fail, analyzed, reused, runFailed, runs: runs.length },
  };
}
