// 5-S 기능별 AI 사용량·급증 경고(기록된 일별 호출 수에서만 계산, 비용 금액을 추정하지 않음)
export const FEATURE_LABEL = {
  auto: '정기 자동 분석', manual: '수동 분석', select: '선택 분석', assistant: '업무비서 AI 답변', cert: '인정심사 분석', certdoc: '심사 문서 분석',
  docimpact: '사내 문서 영향', docdraft: '문서 개정 초안', ppt: '교육 PPT', slide: '슬라이드 수정', creative: '홍보 콘텐츠', report3: '경영 보고서', ra: '위험성평가 행 초안', srt: '자막 교정', docreview: '문서 검토·교정',
  impact: '당사 영향 분석', law: '법령 분석', member: '회원 AI',
};
// 일별 기록 안의 집계용 필드(기능이 아님)
const NOT_FEATURE = new Set(['calls', 'fail', 'tokensIn', 'tokensOut', 'models', 'limitHits', 'pendingCount', 'pendingIds', 'slots', 'date', 'reused', 'quota']);

export function featureUsage(recentDays = [], days = 7) {
  const list = recentDays.slice(-days);
  const byFeature = {};
  for (const d of list) for (const [k, v] of Object.entries(d || {})) {
    if (NOT_FEATURE.has(k) || typeof v !== 'number') continue;
    byFeature[k] = (byFeature[k] || 0) + v;
  }
  return Object.entries(byFeature).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ kind: k, label: FEATURE_LABEL[k] || k, calls: n }));
}

// 급증 경고: 오늘 호출 수가 직전 7일 평균의 2배 이상이면서 10건 이상 늘었을 때(직전 기록이 3일 미만이면 판단하지 않음)
export function spikeAlerts(recentDays = [], today) {
  const cur = recentDays.find((d) => d.date === today); if (!cur) return [];
  const prev = recentDays.filter((d) => d.date < today).slice(-7);
  if (prev.length < 3) return [];
  const out = [];
  const keys = new Set(['calls', ...Object.keys(cur).filter((k) => !NOT_FEATURE.has(k) && typeof cur[k] === 'number')]);
  for (const k of keys) {
    const avg = prev.reduce((s, d) => s + Number(d[k] || 0), 0) / prev.length;
    const n = Number(cur[k] || 0);
    if (n >= 10 && n >= avg * 2 && n - avg >= 10) out.push({ kind: k, label: k === 'calls' ? '전체 AI 호출' : FEATURE_LABEL[k] || k, today: n, avg7: Math.round(avg * 10) / 10 });
  }
  return out;
}
