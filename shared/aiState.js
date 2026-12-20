// 수집 자료의 AI 분석 상태 판정(서버·화면 공통). 저장된 값만 사용하고 AI를 호출하지 않는다.
// 상태: 분석 대기 · 분석 진행 중(전체 작업 단위) · 분석 완료 · 분석 실패 · 분석 제외 · 재분석 필요 · 사용량 제한으로 대기 · 설정 미완료
// '분석 대상' = 제외를 뺀 전체(대기·완료·실패·재분석 필요·한도 대기·설정 미완료).
export const AI_STATES = {
  wait: { label: '분석 대기', cls: 'blue', help: '다음 정기 분석(매일 07:30·11:30·16:30 KST 목표) 또는 관리자 선택 분석에서 처리합니다.' },
  running: { label: '분석 진행 중', cls: 'blue', help: '분석 작업이 실행 중입니다. 끝나면 새로고침하세요.' },
  done: { label: '분석 완료', cls: 'green', help: 'AI 초안이 저장되었습니다. 담당자 검토 전에는 확정 정보가 아닙니다.' },
  fail: { label: '분석 실패', cls: 'red', help: '실패 원인을 확인한 뒤 [다시 등록]하거나 선택 분석으로 다시 실행하세요.' },
  excluded: { label: '분석 제외', cls: 'gray', help: '수집함에서 제외했거나 관련성 낮음·제목만·이미지 자료여서 자동 분석 대상이 아닙니다.' },
  changed: { label: '재분석 필요', cls: 'orange', help: '분석 후 원문이 바뀌었습니다. 이전 분석은 예전 원문 기준입니다.' },
  quota: { label: '사용량 제한으로 대기', cls: 'orange', help: '오늘 자동 분석 한도를 다 썼거나 무료 한도 초과로 쉬는 중입니다. 다음 날 자동으로 이어집니다.' },
  setup: { label: '설정 미완료', cls: 'orange', help: 'AI 연동(GEMINI_API_KEY) 또는 자동 분석 허용 설정이 꺼져 있습니다.' },
};

// 자동 분석 보류 사유(대기열 plan()과 화면이 같은 규칙을 쓴다): 원문 확인 필요·관련성 낮음
const norm = (v) => String(v || '').normalize('NFC').replace(/\s+/g, ' ').trim();
const rank = (d) => d.priority === '긴급' ? 4 : d.important || d.priority === '중요' ? 3 : d.priority === '일반' ? 2 : 1;
export function holdReason(d = {}) {
  if (d.imageOnly || d.titleOnly || !norm(d.summary) || norm(d.summary) === norm(d.title)) return '원문 확인';
  if (d.relevance === '낮음' && rank(d) < 3) return '관련성 검토';
  return '';
}

// env: { aiEnabled, autoEnabled, quotaBlocked, limitLeft }
export function aiStateOf(d = {}, env = {}) {
  if (d.status === '제외' || d.aiStatus === '미대상' || !d.aiStatus) return 'excluded';
  if (d.aiStatus === '실패') return 'fail';
  if (d.aiStatus === '완료') {
    const was = d.ai?.contentHash; const now = d.contentHash;
    return was && now && was !== now ? 'changed' : 'done';
  }
  if (d.aiStatus === '진행 중') return 'running';
  // 대기 — 보류 사유가 있으면 자동 분석이 고르지 않으므로 '분석 제외'로 본다
  if (holdReason(d)) return 'excluded';
  if (env.aiEnabled === false || env.autoEnabled === false) return 'setup';
  if (env.quotaBlocked || env.limitLeft === 0) return 'quota';
  return 'wait';
}

export function aiStateCounts(records, env = {}) {
  const out = Object.fromEntries(Object.keys(AI_STATES).map((k) => [k, 0]));
  for (const r of records) out[aiStateOf(r.data, env)] += 1;
  out.target = records.length - out.excluded;
  out.unanalyzed = out.wait + out.quota + out.setup + out.changed;
  return out;
}
