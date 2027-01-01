// 3.5-G 오늘의 안전보건 업무 브리핑 — 저장된 자료 집계만으로 만든 문장(AI 호출 없음).
// 각 줄은 {tone, text, to}: 숫자가 0이면 줄을 만들지 않고, 모두 0이면 '확인할 항목 없음'.
import { todayWork, lawSchedule } from './dashboard.js';
import { buildRecs, recSummary } from './recs.js';
import { aiStateCounts } from './aiState.js';

export function todayBrief({ list, get, today, collectStatuses = null, aiEnv = {} }) {
  const lines = [];
  const L = (tone, text, to) => lines.push({ tone, text, to });
  const inbox = list('inbox').filter((r) => !r.demo);
  const newToday = inbox.filter((r) => r.data.collectedAt === today);
  const newImp = newToday.filter((r) => r.data.important || ['긴급', '중요'].includes(r.data.priority));
  if (newToday.length) L(newImp.length ? 'warn' : 'info', `오늘 새로 수집된 자료 ${newToday.length}건${newImp.length ? `(중요 후보 ${newImp.length}건)` : ''}이 있습니다.`, '/inbox');
  const { recs } = buildRecs({ list, get, today });
  const sum = recSummary(recs, today);
  if (sum.byP.P1) L('alert', `즉시 대응(P1) 미처리 추천 ${sum.byP.P1}건을 먼저 확인하세요.`, '/recs?period=open&p=P1');
  if (sum.overdue) L('alert', `권장·목표·법정 기한이 지난 미처리 추천 ${sum.overdue}건이 있습니다.`, '/recs?period=open&due=overdue');
  if (sum.legalSoon) L('warn', `30일 안에 법정기한(시행일)이 오는 추천 ${sum.legalSoon}건이 있습니다.`, '/recs?period=open&due=legal30');
  if (sum.byLegal['적용 여부 확인 필요']) L('info', `당사 적용 여부 결정이 필요한 항목 ${sum.byLegal['적용 여부 확인 필요']}건(담당자 확정 전).`, '/recs?period=open&legal=' + encodeURIComponent('적용 여부 확인 필요'));
  const work = Object.fromEntries(todayWork(list, { today }));
  const W = (k, tone, fmt, to) => { const n = (work[k] || []).length; if (n) L(tone, fmt(n), to); };
  W('기한을 초과한 업무', 'alert', (n) => `기한을 넘긴 업무 ${n}건이 있습니다.`, '/tasks');
  W('오늘 완료해야 할 업무', 'warn', (n) => `오늘이 기한인 업무 ${n}건.`, '/tasks');
  W('사업장이 제출한 조치결과', 'info', (n) => `사업장이 제출한 조치결과 ${n}건이 검토를 기다립니다.`, '/tasks');
  W('담당자 최종 확인 대기', 'info', (n) => `담당자 최종 확인 대기 ${n}건.`, '/tasks');
  const sched = lawSchedule(list, { today }).filter((r) => r.bucket === '7일 이내');
  if (sched.length) L('warn', `7일 안에 시행되는 법령 변경 ${sched.length}건 — 사내 준비 상태를 확인하세요.`, '/changes');
  const st = aiStateCounts(inbox, aiEnv);
  if (st.fail) L('warn', `AI 분석 실패 ${st.fail}건 — 관리센터에서 원인을 확인하세요.`, '/ai-center');
  if (st.setup && aiEnv.aiEnabled === false) L('info', `AI 연동이 설정되지 않아 분석 대기 자료 ${st.setup}건이 처리되지 않습니다.`, '/ai-center');
  if (collectStatuses) {
    const bad = collectStatuses.filter((s) => s.auto && s.lastOk === false && !s.needsSetup).length;
    if (bad) L('warn', `자동 수집 실패 수집처 ${bad}곳이 있습니다.`, '/sources');
  }
  return { lines, empty: !lines.length };
}
