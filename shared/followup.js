// 5.5-G 업무 후속관리 규칙(서버·화면 공통).
// 원칙: 기록된 값과 날짜만으로 계산한다(AI 판단 없음). 완료·조치결과는 담당자가 확인하며 이 모듈은 어떤 업무도 완료로 바꾸지 않는다.
// 저장 값은 기존 값을 그대로 쓰고(미착수·검토 중 등 하위 호환), 화면에는 지시서의 업무 상태 11종으로 묶어 보여 준다.
const d10 = (v) => String(v || '').slice(0, 10);
// 저장 시각(UTC ISO)은 한국 날짜로 바꿔 비교한다(00~09시에 하루 어긋남 방지). 날짜만 있는 값은 그대로
const kDay = (v) => (String(v || '').length > 10 && !Number.isNaN(Date.parse(v)) ? new Date(Date.parse(v) + 9 * 3600e3).toISOString().slice(0, 10) : d10(v));
export const addDays = (ymd, n) => { const d = new Date(`${d10(ymd)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => Math.round((Date.parse(`${d10(b)}T00:00:00Z`) - Date.parse(`${d10(a)}T00:00:00Z`)) / 86400000);
export const monthEnd = (ym) => { const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };

// ───────── 업무 상태 11종 ─────────
export const FOLLOW_STATES = ['신규', '검토 예정', '진행 중', '검토 요청', '보완 필요', '승인 대기', '완료', '보류', '해당 없음', '재검토', '기한 초과'];
export const FOLLOW_STATE_HELP = {
  '신규': "등록 후 시작 전(저장 값 '미착수', 이행 절차 '초안'·'조치 요청')",
  '검토 예정': "검토 일정만 잡힌 상태(이행 절차 '접수')",
  '진행 중': "조치 진행 중(이행 절차 '조치 진행 중')",
  '검토 요청': "담당자가 결과 검토를 요청(이행 절차 '조치결과 제출')",
  '보완 필요': "검토 결과 보완 요청(이행 절차 '보완 요청')",
  '승인 대기': "검토·승인 중(저장 값 '검토 중', 이행 절차 '본사 검토 중'·'해당 없음 검토')",
  '완료': "담당자가 완료 처리(이행 절차 '최종 완료') — 시스템·AI가 완료로 바꾸지 않음",
  '보류': '의도적으로 중단(기한 초과로 보지 않음)',
  '해당 없음': "검토 결과 해당 없음(이행 절차 '해당 없음 승인'·'취소')",
  '재검토': '완료·검토 후 다시 검토가 필요',
  '기한 초과': '완료 예정일(없으면 법정기한)이 지났고 완료·해당 없음·보류가 아님 — 날짜로 자동 표시(저장 값 아님)',
};
const STATUS_MAP = { '미착수': '신규', '신규': '신규', '검토 예정': '검토 예정', '진행 중': '진행 중', '검토 요청': '검토 요청', '검토 중': '승인 대기', '보완 필요': '보완 필요', '승인 대기': '승인 대기', '재검토': '재검토', '완료': '완료', '보류': '보류', '해당 없음': '해당 없음' };
const FLOW_MAP = { '초안': '신규', '조치 요청': '신규', '접수': '검토 예정', '조치 진행 중': '진행 중', '조치결과 제출': '검토 요청', '본사 검토 중': '승인 대기', '보완 요청': '보완 필요', '최종 완료': '완료', '해당 없음 검토': '승인 대기', '해당 없음 승인': '해당 없음', '취소': '해당 없음' };
// 열린 업무 판단에서 빼는 저장 상태(완료·해당 없음·보류) — 화면·집계 공통
export const TASK_CLOSED_STATUS = ['완료', '보류', '해당 없음'];
export function baseState(t) { const d = t?.data || {}; return (d.flow && FLOW_MAP[d.flow]) || STATUS_MAP[d.status] || '신규'; }
export const taskDue = (t) => d10(t?.data?.dueAt || t?.data?.legalDue);
export function followState(t, today) {
  const s = baseState(t);
  if (['완료', '해당 없음', '보류'].includes(s)) return s;
  const due = taskDue(t);
  return due && due < today ? '기한 초과' : s;
}
export const isOpenTask = (t) => !!t && !t.deletedAt && !['완료', '해당 없음', '보류'].includes(baseState(t));
export const foundOf = (t) => d10(t?.data?.foundAt) || kDay(t?.createdAt);
const touchOf = (t) => kDay(t?.updatedAt || t?.createdAt);

// ───────── 미처리 업무 자동 분류·장기 미처리 경고·기한 임박 ─────────
export const STALE_DAYS = 30; export const SOON_DAYS = 7;
export const OPEN_CLASSES = [
  ['overdue', '기한 초과'], ['dueSoon', `기한 임박(${SOON_DAYS}일 이내)`], ['stale', `장기 미처리(${STALE_DAYS}일 이상 변동 없음)`],
  ['fix', '보완 필요·재검토'], ['waiting', '검토·승인 대기'], ['noOwner', '담당자 미지정'], ['noDue', '기한 미지정'], ['new', '신규·검토 예정'], ['going', '정상 진행'],
];
export function classify(t, today, { staleDays = STALE_DAYS, soonDays = SOON_DAYS } = {}) {
  const s = followState(t, today); const due = taskDue(t); const out = [];
  if (s === '기한 초과') out.push('overdue');
  else if (due && due <= addDays(today, soonDays)) out.push('dueSoon');
  if (touchOf(t) && touchOf(t) <= addDays(today, -staleDays)) out.push('stale');
  if (['보완 필요', '재검토'].includes(s)) out.push('fix');
  if (['검토 요청', '승인 대기'].includes(s)) out.push('waiting');
  if (!t.data?.assignee && !t.data?.site) out.push('noOwner');
  if (!due) out.push('noDue');
  if (['신규', '검토 예정'].includes(baseState(t))) out.push('new');
  if (!out.length) out.push('going');
  return out;
}

// ───────── 업무 우선순위 추천(규칙 점수 — AI 아님) ─────────
export function priorityScore(t, today, { linkedIncidents = 0 } = {}) {
  const d = t.data || {}; const s = followState(t, today); const due = taskDue(t); const why = []; let score = 0;
  const add = (n, w) => { score += n; why.push(w); };
  if (s === '기한 초과') { const over = daysBetween(due, today); add(40 + Math.min(20, over), `기한 ${over}일 초과`); }
  else if (due) { const left = daysBetween(today, due); if (left <= 3) add(30, `기한 ${left}일 남음`); else if (left <= 7) add(20, `기한 ${left}일 남음`); else if (left <= 30) add(5, '30일 안 기한'); }
  if (d.legalDue) add(15, '법정기한 있음'); else if (d.relatedLaw) add(5, '관련 법령 있음');
  if (d.priority === '긴급') add(25, '중요도 긴급'); else if (d.priority === '중요') add(15, '중요도 중요');
  if (d.urgency === '즉시') add(15, '긴급도 즉시'); else if (d.urgency === '7일 이내') add(8, '긴급도 7일 이내');
  if (['보완 필요', '재검토'].includes(s)) add(10, s);
  if ((Array.isArray(d.incidentRefs) && d.incidentRefs.length) || linkedIncidents) add(5, '관련 사고사례');
  if (touchOf(t) && touchOf(t) <= addDays(today, -STALE_DAYS)) add(10, `${STALE_DAYS}일 이상 변동 없음`);
  return { score, why };
}
export function recommendOrder(tasks, today, { linkedIncidentsOf = () => 0, limit = 20 } = {}) {
  return tasks.filter(isOpenTask).map((t) => ({ t, ...priorityScore(t, today, { linkedIncidents: linkedIncidentsOf(t) }) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || String(taskDue(a.t) || '9999').localeCompare(String(taskDue(b.t) || '9999')) || a.t.id - b.t.id).slice(0, limit);
}

// ───────── 월간 미완료 업무 이월(미리보기 → 실행 → 되돌리기) ─────────
// 후보: 이번 달 1일 전이 기한인 열린 업무 중 이번 달로 아직 이월하지 않은 것. 상태·완료 여부는 바꾸지 않는다.
export function carryCandidates(tasks, today) {
  const month = today.slice(0, 7); const first = `${month}-01`;
  return tasks.filter((t) => isOpenTask(t) && !t.demo && taskDue(t) && taskDue(t) < first && t.data.carriedTo !== month)
    .sort((a, b) => taskDue(a).localeCompare(taskDue(b)) || a.id - b.id)
    .map((t) => ({ id: t.id, code: t.code || '', title: t.data.title || '', due: taskDue(t), state: followState(t, today), carriedTo: t.data.carriedTo || '', carryCount: Number(t.data.carryCount) || 0 }));
}
// 실행 계획 한 건: dueMode 'keep'(기한 유지 — 기한 초과 그대로 표시) | 'monthEnd'(이번 달 말일로 변경, 원래 기한은 기록)
export function carryPatch(t, today, { dueMode = 'keep', by = null, at = '' } = {}) {
  const month = today.slice(0, 7); const d = t.data || {};
  const log = { month, at, by, prevCarriedTo: d.carriedTo || null, prevCount: Number(d.carryCount) || 0, prevDue: d.dueAt || null, dueMode };
  const extra = { carriedTo: month, carryCount: (Number(d.carryCount) || 0) + 1, carryLog: [...(Array.isArray(d.carryLog) ? d.carryLog : []), log].slice(-12) };
  const patch = dueMode === 'monthEnd' && d.dueAt ? { dueAt: monthEnd(month) } : {};
  return { patch, extra };
}
export function carryUndoPatch(t, month) {
  const logs = Array.isArray(t.data?.carryLog) ? t.data.carryLog : []; const last = logs[logs.length - 1];
  if (!last || last.month !== month) return null;
  return { patch: last.dueMode === 'monthEnd' && last.prevDue ? { dueAt: last.prevDue } : {}, extra: { carriedTo: last.prevCarriedTo, carryCount: last.prevCount, carryLog: logs.slice(0, -1) } };
}

// ───────── 완료 후 효과 확인 일정·후속정보 ─────────
export const EFFECT_DAYS = 30;
export const doneDateOf = (t) => d10(t?.data?.doneAt || t?.data?.finalAt || '');
export const suggestFollowupAt = (t, today) => addDays(doneDateOf(t) || today, EFFECT_DAYS);
// 효과 확인: 완료됐고 확인일이 잡혔는데 결과가 없는 것(기한 지난 것 먼저), 확인일 미정인 최근 완료(60일)
export function effectChecks(tasks, today, { within = 14 } = {}) {
  const done = tasks.filter((t) => !t.deletedAt && baseState(t) === '완료');
  const due = done.filter((t) => t.data.followupAt && !String(t.data.followupResult || '').trim() && d10(t.data.followupAt) <= addDays(today, within))
    .sort((a, b) => d10(a.data.followupAt).localeCompare(d10(b.data.followupAt)));
  const unset = done.filter((t) => !t.data.followupAt && (doneDateOf(t) || kDay(t.updatedAt)) >= addDays(today, -60));
  return { due, unset };
}
// 제목 비교(2글자 묶음 겹침 비율) — 같은 사고·같은 업무인지는 원문으로 확인해야 함
const bg = (s) => { const o = new Set(); for (const w of String(s || '').replace(/^\[DEMO\]\s*/, '').replace(/[^가-힣A-Za-z0-9]/g, ' ').split(/\s+/)) { if (w.length < 2) continue; for (let i = 0; i < w.length - 1; i++) o.add(w.slice(i, i + 2).toLowerCase()); } return o; };
export const titleSim = (a, b) => { const A = bg(a); const B = bg(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / A.size; }; // a의 2글자 묶음 중 b에도 있는 비율
const titleOfRec = (r) => r?.data?.title || r?.data?.name || r?.data?.lawName || '';
// 완료된 업무의 후속정보: 완료일 이후 들어온 같은 주제 자료(연결·제목 비교·같은 법령)
export function afterDoneInfo(task, pool, { linkedIds = new Set(), min = 0.35, limit = 10 } = {}) {
  const done = doneDateOf(task) || kDay(task.updatedAt); const law = String(task.data?.relatedLaw || '').trim();
  return pool.filter((r) => r && r.id !== task.id && !r.deletedAt && kDay(r.createdAt) > done)
    .map((r) => ({ r, s: linkedIds.has(r.id) ? 1 : titleSim(task.data?.title, titleOfRec(r)), law: !!law && !!r.data?.lawName && law.includes(r.data.lawName) }))
    .filter((x) => x.s >= min || x.law).sort((a, b) => b.s - a.s || b.r.id - a.r.id).slice(0, limit)
    .map((x) => ({ id: x.r.id, type: x.r.type, code: x.r.code || '', title: titleOfRec(x.r), at: kDay(x.r.createdAt), why: linkedIds.has(x.r.id) ? '연결된 자료' : x.law ? '같은 관련 법령' : '제목 유사' }));
}

// ───────── 동일 업무 중복 등록 방지 ─────────
export const normTitle = (s) => String(s || '').replace(/^\[DEMO\]\s*/, '').replace(/[^가-힣A-Za-z0-9]/g, '').toLowerCase();
// 열린 업무 중 제목(공백·기호 무시)이 같고, 사업장·공통 업무가 같고, 기한이 같거나 한쪽이 비어 있으면 같은 업무로 본다(반복 업무 다음 회차는 기한이 달라 제외)
export function taskDuplicates(data = {}, tasks = [], { excludeId = null, demo = false } = {}) {
  const nt = normTitle(data.title); if (!nt) return [];
  return tasks.filter((t) => t && t.id !== excludeId && !!t.demo === !!demo && isOpenTask(t) && normTitle(t.data.title) === nt
    && String(t.data.site || '') === String(data.site || '') && String(t.data.parentTask || '') === String(data.parentTask || '')
    && (!data.dueAt || !t.data.dueAt || d10(t.data.dueAt) === d10(data.dueAt)))
    .slice(0, 5).map((t) => ({ id: t.id, code: t.code || '', title: t.data.title, reason: '같은 업무(제목·사업장·기한)가 처리 중' }));
}

// ───────── 업무별 관련 문서 자동연결 ─────────
// 자동 연결: 제목·발생 근거·세부 내용에 적힌 관리번호와 '관련 사고사례' 항목(확실한 것만). 제목이 비슷한 자료는 후보로만 보여 준다.
export const CODE_RE = /\b[A-Z]{2,5}-\d{4}-\d{3,6}\b/g;
export function codesIn(data = {}) { return [...new Set([data.title, data.cause, data.details, data.memo].map((x) => String(x || '').match(CODE_RE) || []).flat())]; }
export const RELATED_TYPES = ['regdoc', 'doc', 'law_change', 'law', 'incident', 'ra', 'info', 'content', 'checklist', 'obligation'];
export function relatedCandidates(task, pool, { linkedIds = new Set(), min = 0.4, limit = 8 } = {}) {
  const law = String(task.data?.relatedLaw || '').trim();
  return pool.filter((r) => r && r.id !== task.id && !r.deletedAt && !linkedIds.has(r.id) && RELATED_TYPES.includes(r.type))
    .map((r) => ({ r, s: titleSim(task.data?.title, titleOfRec(r)), law: !!law && !!r.data?.lawName && law.includes(r.data.lawName) }))
    .filter((x) => x.s >= min || x.law).sort((a, b) => b.s - a.s || b.r.id - a.r.id).slice(0, limit)
    .map((x) => ({ id: x.r.id, type: x.r.type, code: x.r.code || '', title: titleOfRec(x.r), why: x.law ? '같은 관련 법령' : `제목 유사 ${Math.round(x.s * 100)}%` }));
}

// ───────── 반복업무 템플릿(업무 등록 + 기존 자동화 규칙, 규칙은 항상 꺼진 상태로 생성) ─────────
// 법정 주기·의무 여부는 단정하지 않는다(사내 기준과 법령 원문 확인 후 주기를 조정).
// 기한 임박 알림은 이행 절차가 없는 업무만 대상으로 한다(이행 절차 업무는 기존 알림이 D-14·7·3·1·당일에 이미 알림).
const OPEN_TASK_STATUS = ['미착수', '검토 예정', '진행 중', '검토 요청', '검토 중', '보완 필요', '승인 대기', '재검토'];
export const REPEAT_TEMPLATES = [
  { key: 'dailyInfo', label: '일일 안전보건 정보 검토', repeat: null,
    task: { title: '일일 안전보건 정보 검토', workKind: '기타', procedure: '수집함 검토 대기 자료 확인\n관련 사업장·업종 표시\n후속 업무 필요 여부 판단', deliverable: '검토 완료 처리된 수집 자료' },
    rule: { name: '일일 안전보건 정보 검토(중요·긴급 검토 대기)', trigger: 'daily', target: { type: 'inbox', where: [{ field: 'status', op: 'eq', value: '검토 대기' }, { field: 'priority', op: 'in', value: ['긴급', '중요'] }] }, action: { kind: 'notify', title: '검토 대기 중요 정보', to: 'admins' }, maxPerRun: 10, cooldownDays: 7 } },
  { key: 'weeklyIncident', label: '주간 사고사례 검토', repeat: '매주',
    task: { title: '주간 사고사례 검토', workKind: '기타', procedure: '이번 주 수집된 재해사례 확인\n당사 유사 공정·설비 여부 확인\n교육·점검 반영 필요 여부 기록', deliverable: '주간 사고사례 검토 기록' },
    rule: { name: '주간 사고사례 검토(검토 대기 재해사례)', trigger: 'daily', target: { type: 'inbox', where: [{ field: 'status', op: 'eq', value: '검토 대기' }, { field: 'category', op: 'eq', value: '재해사례' }] }, action: { kind: 'notify', title: '검토할 재해사례', to: 'admins' }, maxPerRun: 10, cooldownDays: 7 } },
  { key: 'monthlyLaw', label: '월간 법령 변경 검토', repeat: '매월',
    task: { title: '월간 법령 변경 검토', workKind: '법령 개정 대응', procedure: '이번 달 법령 변경 목록 확인\n적용 여부 검토(담당자 확정)\n후속 업무 등록', deliverable: '법령 변경 검토 결과' },
    rule: { name: '월간 법령 변경 검토(검토 전 법령 변경)', trigger: 'daily', target: { type: 'law_change', where: [{ field: 'reviewStatus', op: 'in', value: ['신규 등록', '검토 중'] }] }, action: { kind: 'notify', title: '검토 전 법령 변경', to: 'admins' }, maxPerRun: 10, cooldownDays: 30 } },
  { key: 'monthlyReport', label: '월간 업무보고', repeat: '매월',
    task: { title: '월간 업무보고 작성', workKind: '자료 제출', procedure: '보고 기간 실적 집계 확인\n경영진 보고서 초안 작성\n검토 후 확정', deliverable: '월간 업무보고(PDF·PPTX·Excel)' },
    rule: { name: '월간 업무보고(작성 중 보고서 확인)', trigger: 'daily', target: { type: 'execreport', where: [{ field: 'kind', op: 'eq', value: '월간 업무보고' }, { field: 'status', op: 'eq', value: '작성 중' }] }, action: { kind: 'notify', title: '작성 중인 월간 업무보고', to: 'admins' }, maxPerRun: 5, cooldownDays: 7 } },
  { key: 'seasonEdu', label: '계절별 교육자료 준비', repeat: '분기',
    task: { title: '계절별 교육자료 준비', workKind: '안전보건교육', procedure: '다음 계절 위험 주제 확인(업무총괄센터 계절 위험 참고)\n교육자료 제작 일정 등록\n교육 PPT·홍보물 초안 작성', deliverable: '계절 교육자료' },
    rule: { name: '계절별 교육자료 준비(제작 기한 30일 이내)', trigger: 'daily', target: { type: 'content', where: [{ field: 'status', op: 'in', value: ['주제 발굴', '제작 예정', '자료 수집 중', '기획 중', '제작 중', '검토 중', '수정 중'] }, { field: 'dueAt', op: 'dueWithin', value: 30 }] }, action: { kind: 'notify', title: '제작 기한 임박 교육자료', to: 'admins' }, maxPerRun: 10, cooldownDays: 14 } },
  { key: 'raSchedule', label: '위험성평가 일정관리', repeat: null,
    task: { title: '위험성평가 일정 점검', workKind: '위험성평가 검토', procedure: '예정일이 다가오는 위험성평가 확인\n참여자·자료 준비\n결과 공유 일정 확인', deliverable: '위험성평가 일정표' },
    rule: { name: '위험성평가 일정관리(예정일 30일 이내)', trigger: 'daily', target: { type: 'ra', where: [{ field: 'dueAt', op: 'dueWithin', value: 30 }] }, action: { kind: 'notify', title: '예정일 임박 위험성평가', to: 'admins' }, maxPerRun: 10, cooldownDays: 14 } },
  { key: 'certPrep', label: '인정심사 준비관리', repeat: null,
    task: { title: '인정·재인정 심사 준비 점검', workKind: '인정·재인정 심사 준비', procedure: '심사 예정일·제출자료 확인\n모의 점검 결과 보완\n증빙자료 정리', deliverable: '심사 준비 점검표' },
    rule: { name: '인정심사 준비관리(심사 예정 60일 이내)', trigger: 'daily', target: { type: 'cert', where: [{ field: 'auditAt', op: 'dueWithin', value: 60 }] }, action: { kind: 'notify', title: '심사 예정 임박', to: 'owner' }, maxPerRun: 10, cooldownDays: 14 } },
  { key: 'dueAlert', label: '기한 임박 업무 알림', repeat: null,
    task: null,
    rule: { name: '기한 임박 업무 알림(7일 이내)', trigger: 'daily', target: { type: 'task', where: [{ field: 'dueAt', op: 'dueWithin', value: 7 }, { field: 'status', op: 'in', value: OPEN_TASK_STATUS }, { field: 'flow', op: 'empty' }] }, action: { kind: 'notify', title: '기한 임박 업무', to: 'owner' }, maxPerRun: 30, cooldownDays: 3 } },
];
export const REPEAT_TEMPLATE = Object.fromEntries(REPEAT_TEMPLATES.map((t) => [t.key, t]));
// 반복 업무 다음 기한(오늘 이후 첫 회차) — 반복 없음이면 null
export function firstDue(today, repeat) {
  if (!repeat) return null;
  const m = today.slice(0, 7);
  if (repeat === '매주') return addDays(today, (5 - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7); // 이번 주 금요일(지났으면 다음 주)
  if (repeat === '매월') return monthEnd(m);
  if (repeat === '분기') { const q = Math.floor((Number(m.slice(5)) - 1) / 3); return monthEnd(`${m.slice(0, 4)}-${String(q * 3 + 3).padStart(2, '0')}`); }
  if (repeat === '매년') return `${m.slice(0, 4)}-12-31`;
  return null;
}
