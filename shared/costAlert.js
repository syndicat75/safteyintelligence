// 3.5-H 비용·사용량 경고 단계 (화면·서버 공용)
// - '경고(alert)'는 알림만 하고 실행을 막지 않는다. '차단(block)'은 실제로 AI 호출을 멈추는 항목이다.
// - 예산 대비 비용은 관리자가 입력한 단가 기반 '앱 추정치'이며 실제 청구액이 아니다. 단가가 없으면 단계를 계산하지 않는다.
// - 월 예산 경고는 비용 추정치가 정확하지 않을 수 있으므로 차단하지 않는다(실제 차단은 일일·월간 AI 건수 한도와 무료 한도 대기로만 한다).

export const BUDGET_STEPS = [50, 80, 100];

// ratio: 예산 대비 사용률(%) 또는 null → { step, tone, label }
export function budgetStep(ratio) {
  if (ratio == null || !Number.isFinite(Number(ratio))) return { step: null, tone: 'muted', label: '계산 불가(단가 또는 예산 미입력)' };
  const r = Number(ratio);
  const step = [...BUDGET_STEPS].reverse().find((s) => r >= s) || 0;
  if (step >= 100) return { step, tone: 'red', label: `예산 100% 도달(${r}%)` };
  if (step >= 80) return { step, tone: 'orange', label: `예산 80% 도달(${r}%)` };
  if (step >= 50) return { step, tone: 'yellow', label: `예산 50% 도달(${r}%)` };
  return { step: 0, tone: 'green', label: `예산 50% 미만(${r}%)` };
}

// 월간 AI 호출 한도: max 가 0·빈 값이면 미설정(제한 없음). 0으로 막고 싶으면 '자동 분석 일시정지'를 사용한다.
export function monthlyUse(used, max) {
  const m = Number(max);
  if (!Number.isFinite(m) || m <= 0) return { set: false, used: Number(used) || 0, max: null, pct: null, blocked: false };
  const u = Number(used) || 0;
  return { set: true, used: u, max: m, pct: Math.round((u / m) * 100), blocked: u >= m };
}

// 경고·차단 목록. 입력은 모두 저장된 값(추정 포함)만 사용한다.
// { budgetRatio, limitUse:[{label,used,max,pct,warn}], month:{used,max}, blockedUntil, paused, nowIso }
export function costAlerts({ budgetRatio = null, limitUse = [], month = {}, blockedUntil = null, paused = false, nowIso = new Date().toISOString() } = {}) {
  const out = [];
  const b = budgetStep(budgetRatio);
  if (b.step) out.push({ key: `budget${b.step}`, kind: 'alert', tone: b.tone, text: `${b.label} — 앱 추정 비용 기준 알림이며 AI 실행을 막지 않습니다. 실제 청구는 Firebase·Google AI Studio 결제 화면에서 확인하세요.` });
  const mu = monthlyUse(month.used, month.max);
  if (mu.set) {
    if (mu.blocked) out.push({ key: 'month100', kind: 'block', tone: 'red', text: `이번 달 AI 호출이 월간 한도(${mu.max}건)에 도달해 새 AI 호출을 멈췄습니다. 다음 달 1일(한국시간)에 다시 시작합니다.` });
    else if (mu.pct >= 80) out.push({ key: 'month80', kind: 'alert', tone: 'orange', text: `이번 달 AI 호출 ${mu.used}/${mu.max}건(${mu.pct}%) — 80% 경고(실행은 계속됨)` });
    else if (mu.pct >= 50) out.push({ key: 'month50', kind: 'alert', tone: 'yellow', text: `이번 달 AI 호출 ${mu.used}/${mu.max}건(${mu.pct}%) — 50% 알림(실행은 계속됨)` });
  }
  for (const l of limitUse) {
    if (!(l.max > 0)) continue;
    if (l.used >= l.max) out.push({ key: `day-${l.key}`, kind: 'block', tone: 'red', text: `${l.label} 일일 한도(${l.max}건) 도달 — 오늘은 이 기능의 새 AI 호출을 멈춥니다.` });
    else if (l.warn) out.push({ key: `daywarn-${l.key}`, kind: 'alert', tone: 'orange', text: `${l.label} ${l.used}/${l.max}건(${l.pct}%) — 경고 기준 도달(실행은 계속됨)` });
  }
  if (blockedUntil && blockedUntil > nowIso) out.push({ key: 'quota', kind: 'block', tone: 'red', text: `Gemini 무료 한도 초과 응답으로 대기 중 — 유료 모델로 자동 전환하지 않습니다.` });
  if (paused) out.push({ key: 'paused', kind: 'block', tone: 'gray', text: '관리자가 자동 분석을 일시정지했습니다(수동 실행 기능은 각 일일 한도 안에서 사용 가능).' });
  return out;
}
