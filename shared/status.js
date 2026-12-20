// 상세·목록 공통 처리 상태 배지 9종. 기록에 이미 있는 값으로만 판단하고, 근거가 없으면 배지를 붙이지 않는다.
export const STATUS_BADGES = ['자동수집', 'AI 분석 대기', 'AI 분석 완료', '담당자 검토 전', '담당자 검토 완료', '공식 확정자료', '원문 변경', '재검토 필요', '오류 발생'];
export const STATUS_CLS = { 자동수집: 'gray', 'AI 분석 대기': 'orange', 'AI 분석 완료': 'indigo', '담당자 검토 전': 'orange', '담당자 검토 완료': 'green', '공식 확정자료': 'blue', '원문 변경': 'red', '재검토 필요': 'red', '오류 발생': 'red' };
export const STATUS_HELP = {
  자동수집: '정보 수집처에서 자동으로 수집·반영된 자료', 'AI 분석 대기': 'AI 분석 대기열에 있음(무료 한도 안에서 처리)', 'AI 분석 완료': 'AI 분석 결과가 있음(검토 전 초안)',
  '담당자 검토 전': '담당자 확인 전 자료', '담당자 검토 완료': '담당자가 검토·확인한 자료', '공식 확정자료': '공식 확인·확정·승인 처리된 자료',
  '원문 변경': '수집처 원문이 바뀐 것이 감지됨', '재검토 필요': '추가 확인이 필요하다고 표시됨', '오류 발생': '자동 처리 중 오류가 기록됨',
};
const AUTO_DRAFT = '자동 반영(검토 전 초안)';
const REVIEW_BEFORE = ['신규 등록', '검토 예정', '검토 중'];

export function statusBadges(rec) {
  if (!rec) return [];
  const d = rec.data || {}; const out = new Set();
  if (d.autoFrom || rec.type === 'inbox' || (rec.createdBy == null && d.draftState === AUTO_DRAFT)) out.add('자동수집');
  if (d.aiStatus === '대기') out.add('AI 분석 대기');
  if (d.aiStatus === '완료' || (rec.type === 'inbox' && d.aiSummary)) out.add('AI 분석 완료');
  if (d.aiStatus === '실패' || d.lastError || ['전송 실패', '실패'].includes(d.status)) out.add('오류 발생');
  // 담당자 검토
  const reviewedDone = d.reviewStatus === '검토 완료' || (rec.type === 'inbox' && ['검토 완료', '정식 등록'].includes(d.status)) || ['검토 완료', '승인'].includes(d.status);
  if (d.draftState === AUTO_DRAFT || REVIEW_BEFORE.includes(d.reviewStatus) || (rec.type === 'inbox' && d.status === '검토 대기') || ['초안(검토 전)', '검토 대기'].includes(d.status)) out.add('담당자 검토 전');
  else if (reviewedDone || (d.autoFrom && d.draftState && d.draftState !== AUTO_DRAFT)) out.add('담당자 검토 완료');
  // 공식 확정: 공식 확인 완료 기준·확정 보고서·승인 초안·확정 원인
  if ((rec.type === 'criteria' && d.status === '공식 확인 완료') || (rec.type === 'execreport' && d.status === '확정') || (rec.type === 'docdraft' && d.status === '승인') || (rec.type === 'incident' && d.causeStatus === '확정') || (rec.type === 'ai' && d.status === '확정')) out.add('공식 확정자료');
  if (d.sourceStale || d.changed) out.add('원문 변경');
  if (d.sourceStale || d.reviewStatus === '추가 확인 필요' || d.needsRecheck || d.checklistFlag) out.add('재검토 필요');
  return STATUS_BADGES.filter((b) => out.has(b));
}
