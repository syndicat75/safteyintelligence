// 3-3 세이프티 가디언스 연동: 표준 데이터 구조(양쪽 공통 약속)
// 두 시스템은 독립 운영한다(Firebase 프로젝트 통합 없음). 이 파일은 주고받는 "봉투(envelope)" 형식과
// 유형별 허용 필드(화이트리스트)를 정의한다. 개인정보·내부 메모·비공개 필드는 전송 대상에서 제외한다.

export const GX_SCHEMA = 'si-sg/1';

// 관리 메뉴 11종
export const GX_MENUS = [
  { key: 'hub', label: '연동 현황', path: '/guardians' },
  { key: 'settings', label: '연동 설정·연결 시험', path: '/guardians/settings', adminOnly: true },
  { key: 'sites', label: '사업장 매핑', path: '/guardians/sites' },
  { key: 'map', label: '자료 ID 매핑', path: '/guardians/map' },
  { key: 'queue', label: '전송 승인 대기', path: '/guardians/outbox?status=' + encodeURIComponent('승인 대기') },
  { key: 'outbox', label: '전송 이력', path: '/guardians/outbox' },
  { key: 'inbox', label: '수신 자료 검토', path: '/guardians/inbox' },
  { key: 'conflicts', label: '충돌 검토', path: '/guardians/inbox?status=' + encodeURIComponent('충돌 검토') },
  { key: 'errors', label: '오류·재시도', path: '/guardians/outbox?status=' + encodeURIComponent('전송 실패') },
  { key: 'files', label: '파일 내보내기·가져오기', path: '/guardians/files', adminOnly: true },
  { key: 'log', label: '연동 기록·상대측 준비사항', path: '/guardians/log', adminOnly: true },
];

// 보내는 자료 12종 (세이프티 인텔리전스 → 세이프티 가디언스) — 4.5-R 교육 PPT 안내 추가
// fields: 전송 허용 필드(그 외는 보내지 않음). site: 대상 사업장 필드
export const GX_SEND = {
  law_change_notice: { label: '법령·제도 변경 안내', entity: 'law_change', site: 'targetSites', fields: ['title', 'promulgationNo', 'articles', 'changeType', 'lawStatus', 'promulgatedAt', 'effectiveAt', 'companyApplyAt', 'keyChanges', 'obligations', 'workerItems', 'industries', 'url'] },
  incident_lesson: { label: '재해사례 교훈 공유', entity: 'incident', fields: ['title', 'occurredAt', 'accidentType', 'industries', 'process', 'work', 'agent', 'overview', 'directCause', 'mgmtCause', 'prevention', 'extraPrevention', 'url'] },
  hazard_info: { label: '유해·위험요인 정보', entity: 'hazard', fields: ['name', 'category', 'keywords', 'measures', 'laws', 'description'] },
  checklist_template: { label: '점검표 양식', entity: 'checklist', site: 'site', fields: ['title', 'ctype', 'items'] },
  ra_reference: { label: '위험성평가 참고자료', entity: 'ra', site: 'site', fields: ['title', 'section', 'topic', 'year', 'industries', 'content', 'url'] },
  education_material: { label: '교육자료 안내', entity: 'content', fields: ['title', 'contentType', 'purpose', 'audience', 'industries', 'message', 'eduYear', 'eduMonth', 'eduHours', 'publishUrl'] },
  action_request: { label: '조치 요청(업무)', entity: 'task', site: 'site', fields: ['title', 'taskType', 'priority', 'urgency', 'relatedLaw', 'dueAt', 'legalDue', 'details', 'needDocs', 'status'] },
  calendar_event: { label: '안전보건 일정', entity: 'event', fields: ['title', 'kind', 'date', 'endDate'] },
  cert_schedule: { label: '인정·재인정 심사 일정', entity: 'cert', site: 'site', fields: ['title', 'kind', 'status', 'validUntil', 'applyPlanAt', 'auditAt', 'nextPrepAt'] },
  regulation_notice: { label: '사내 규정 개정 안내', entity: 'docdraft', fields: ['title', 'kind', 'body'], when: (r) => r.data.status === '승인' },
  // 4.5-R 교육 PPT 안내(검토 완료 이후만, 슬라이드 본문은 보내지 않고 안내 정보만)
  edu_ppt_notice: { label: '교육 PPT 안내', entity: 'ppt', fields: ['title', 'target', 'purpose', 'audience', 'industries', 'durationMin', 'slideCount', 'status'], when: (r) => ['검토 완료', '자료실 등록'].includes(r.data.status) },
  // 5-Q 법규 이행 항목(적용 여부가 정해진 항목만, 검토 의견·증빙 설명·확인자는 보내지 않음)
  obligation_notice: { label: '법규 이행 항목 안내', entity: 'obligation', site: 'site', fields: ['title', 'status', 'lawName', 'article', 'basisText', 'sourceUrl', 'effectiveAt', 'cycle', 'legalDue', 'dueAt', 'action'], when: (r) => !['적용 여부 검토 필요', '자료 확인 필요'].includes(r.data.status) },
  // 5-Q 위험성평가 작업표(행 단위, 담당자 이름·근로자 참여 기록은 보내지 않음)
  ra_worksheet: { label: '위험성평가 작업표', entity: 'ra', site: 'site', fields: ['title', 'raMethod', 'freqMax', 'sevMax', 'bands', 'evalDate', 'sheetRows'], when: (r) => (r.data.sheetRows || []).length > 0 },
  safety_notice: { label: '안전보건 정보 공지', entity: 'info', fields: ['title', 'infoTypes', 'postedAt', 'effectiveAt', 'industries', 'summary', 'url'] },
};

// 받는 자료 10종 (세이프티 가디언스 → 세이프티 인텔리전스)
// fields: 받아들일 필드(그 외·개인정보는 버림). apply: 반영 대상(없으면 참고 보관)
export const GX_RECV = {
  workplace: { label: '사업장 정보', fields: ['name', 'workplaceCode', 'region', 'industry', 'status', 'statusLabel'], apply: 'site' },
  inspection_result: { label: '현장 점검 결과(요약)', fields: ['workplaceId', 'quarter', 'inspectionDate', 'score', 'grade', 'poorCount', 'totalItems'] },
  improvement_status: { label: '개선조치 이행 현황', fields: ['workplaceId', 'requestKey', 'status', 'dueDate', 'completedAt', 'actionSummary'], apply: 'task' },
  accident_report: { label: '재해 발생 보고(개인정보 제외)', fields: ['workplaceId', 'accidentDate', 'accidentType', 'seriousAccidentStatus', 'injuryPart', 'summary', 'cause', 'countermeasure'] },
  self_inspection_result: { label: '사업장 자체점검 결과', fields: ['workplaceId', 'templateName', 'inspectionDate', 'result', 'issueCount', 'openActions'] },
  legal_training_status: { label: '법정교육 이행 현황(집계)', fields: ['workplaceId', 'trainingType', 'period', 'targetCount', 'completedCount', 'dueSoonCount', 'expiredCount'] },
  legal_inspection_status: { label: '법정검사 이행 현황', fields: ['workplaceId', 'assetType', 'assetCount', 'validCount', 'dueSoonCount', 'expiredCount', 'nextDueDate'] },
  calendar_progress: { label: '안전보건 일정 이행', fields: ['workplaceId', 'eventKey', 'title', 'date', 'status', 'completedAt'], apply: 'event' },
  monthly_checklist: { label: '월별 점검표 결과', fields: ['workplaceId', 'month', 'templateName', 'completed', 'issueCount'] },
  safety_goal: { label: '안전보건 목표 이행', fields: ['workplaceId', 'year', 'goalTitle', 'target', 'actual', 'rate', 'status'] },
};

// 개인정보로 보이는 키는 수신 시 무조건 버린다(화이트리스트에 실수로 들어가도 차단)
// 5-Q 작업표 행에서 보낼 열(담당자 owner 등 사람 이름 열 제외)
export const GX_RA_ROW_COLS = ['process', 'hazard', 'cause', 'current', 'freq', 'sev', 'grade3', 'check', 'risk', 'measures', 'dueAt', 'freqAfter', 'sevAfter', 'grade3After', 'riskAfter', 'doneAt'];
export const GX_PII_KEYS = /name$|phone|email|birth|address|resident|signature|photo|victim|uid|account/i;
const PII_OK = new Set(['name', 'templateName']); // 사업장명·양식명은 허용

export const GX_OUT_STATUS = ['승인 대기', '승인됨', '전송 완료', '전송 실패', '반려', '취소', '파일로 전달'];
export const GX_IN_STATUS = ['검토 대기', '충돌 검토', '반영 완료', '참고 보관', '반영 안 함', '오류'];

export const kstNow = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace('Z', '+09:00');

// 개인정보 형태(전화·이메일·주민번호)는 값에서도 가린다
export function scrubText(s) {
  return String(s ?? '')
    .replace(/\d{6}\s*-\s*[1-4]\d{6}/g, '[주민번호 가림]')
    .replace(/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, '[전화 가림]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[이메일 가림]');
}

// 수신 데이터 정리: 허용 필드만, 개인정보 키 제거, 문자열 길이 제한, data:URL 제거
export function cleanInbound(type, payload) {
  const def = GX_RECV[type];
  if (!def) return null;
  const out = {}; const dropped = [];
  for (const [k, v] of Object.entries(payload || {})) {
    if (!def.fields.includes(k) || (GX_PII_KEYS.test(k) && !PII_OK.has(k))) { dropped.push(k); continue; }
    if (v === null || v === undefined) continue;
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') { if (/^data:/i.test(v)) { dropped.push(k); continue; } out[k] = scrubText(v).slice(0, 2000); }
    else dropped.push(k);
  }
  return { data: out, dropped };
}

// 5.5-S 유형별 필수 항목(없으면 전송 요청을 만들지 않는다). 나머지 필드는 선택 항목
export const GX_REQUIRED = {
  law_change_notice: ['title'], incident_lesson: ['title'], hazard_info: ['name'], checklist_template: ['title', 'items'],
  ra_reference: ['title'], education_material: ['title'], action_request: ['title'], calendar_event: ['title', 'date'],
  cert_schedule: ['title'], regulation_notice: ['title', 'body'], edu_ppt_notice: ['title'], obligation_notice: ['title'],
  ra_worksheet: ['title', 'sheetRows'], safety_notice: ['title'],
};
export function missingRequired(type, payload = {}) {
  return (GX_REQUIRED[type] || []).filter((k) => { const v = payload[k]; return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length); });
}
