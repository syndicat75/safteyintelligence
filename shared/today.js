// 4.5-G 오늘의 업무비서: 이미 브라우저에 있는 자료·AI 업무 추천(buildRecs 결과)만으로 오늘 할 일을 묶는다.
// AI 호출·Firestore 추가 읽기 없음. 추천은 '권장'이며 법적 의무 판단은 담당자 확정(법적 구분)으로만 표시한다.
import { priorityOf } from './aiPriority.js';
import { isOpenRec } from './recs.js';

const d10 = (v) => String(v || '').slice(0, 10);
const addD = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const between = (v, a, b) => !!v && v >= a && v <= b;
const alive = (r) => r && !r.deletedAt && !r.demo;
// 이번 주 = 오늘이 속한 월~일(한국 기준 날짜 문자열)
export function weekRange(today, offset = 0) {
  const d = new Date(`${today}T00:00:00Z`); const dow = (d.getUTCDay() + 6) % 7; // 월=0
  const mon = addD(today, -dow + offset * 7); return [mon, addD(mon, 6)];
}
const TASK_DONE = ['완료'];
const CONTENT_DONE = ['제작 완료', '배포 완료'];

export const TODAY_SECTIONS = [
  ['urgent', '긴급 확인사항'], ['info', '오늘의 주요 안전보건 정보'], ['lawReview', '검토가 필요한 법령 변경'], ['lawSoon', '시행 예정 법령(30일)'],
  ['incidents', '관심 업종 관련 사고사례(14일)'], ['ra', '위험성평가 검토 권장'], ['edu', '준비해야 할 교육자료'], ['recs', '미처리 추천 업무'],
  ['dueSoon', '기한 임박 업무(3일)'], ['overdue', '기한 초과 업무'], ['thisWeek', '이번 주 진행 업무'], ['nextWeek', '다음 주 준비 업무'], ['done', '최근 완료 업무(7일)'], ['review', '변경 재검토 필요'],
];

// list(type) → 레코드 배열, recs = buildRecs(...).recs, interest = 관심 업종 배열
export function todayBoard({ list, recs = [], today, interest = [] }) {
  const L = (t) => (list(t) || []).filter(alive);
  const ind = new Set(interest);
  const hitInd = (r) => !ind.size || (r.data.industries || []).some((x) => ind.has(x));
  const visRecs = recs.filter((r) => !r.snoozeUntil);
  const out = {};
  // 긴급: P1 미처리 추천 + 최근 2일 긴급 수집자료
  out.urgent = [
    ...visRecs.filter((r) => isOpenRec(r) && r.p === 'P1').map((r) => ({ kind: 'rec', rec: r })),
    ...L('inbox').filter((r) => r.data.priority === '긴급' && d10(r.data.collectedAt) >= addD(today, -2)).map((r) => ({ kind: 'record', rec: r })),
  ];
  out.info = L('inbox').filter((r) => d10(r.data.collectedAt) >= addD(today, -1) && r.data.relevance !== '낮음')
    .map((r) => ({ kind: 'record', rec: r, score: priorityOf(r.data, { today, interest: [...ind] }).score }))
    .sort((a, b) => b.score - a.score).slice(0, 10);
  out.lawReview = L('law_change').filter((r) => ['신규 등록', '검토 중', '', undefined].includes(r.data.reviewStatus)).map((r) => ({ kind: 'record', rec: r }))
    .sort((a, b) => String(a.rec.data.effectiveAt || '9999').localeCompare(String(b.rec.data.effectiveAt || '9999'))).slice(0, 15);
  out.lawSoon = [...L('law_change'), ...L('law')].filter((r) => between(d10(r.data.effectiveAt), today, addD(today, 30)))
    .map((r) => ({ kind: 'record', rec: r, dday: Math.round((Date.parse(r.data.effectiveAt) - Date.parse(today)) / 86400000) }))
    .sort((a, b) => a.dday - b.dday).slice(0, 15);
  out.incidents = L('incident').filter((r) => d10(r.data.occurredAt || r.data.disclosedAt || r.createdAt) >= addD(today, -14) && hitInd(r)).map((r) => ({ kind: 'record', rec: r })).slice(0, 10);
  out.ra = visRecs.filter((r) => isOpenRec(r) && r.cats.some((c) => /위험성평가/.test(c))).map((r) => ({ kind: 'rec', rec: r })).slice(0, 10);
  out.edu = [
    ...L('content').filter((r) => !CONTENT_DONE.includes(r.data.status) && r.data.status !== '보류' && (!r.data.dueAt || d10(r.data.dueAt) <= addD(today, 30))).map((r) => ({ kind: 'record', rec: r })),
    ...visRecs.filter((r) => isOpenRec(r) && r.cats.some((c) => /교육/.test(c))).map((r) => ({ kind: 'rec', rec: r })),
  ].slice(0, 10);
  out.recs = visRecs.filter(isOpenRec).map((r) => ({ kind: 'rec', rec: r })).slice(0, 15);
  const tasks = L('task'); const open = tasks.filter((t) => !TASK_DONE.includes(t.data.status) && t.data.status !== '보류');
  const due = (t) => d10(t.data.dueAt || t.data.legalDue);
  out.dueSoon = open.filter((t) => between(due(t), today, addD(today, 3))).map((t) => ({ kind: 'record', rec: t }));
  out.overdue = open.filter((t) => due(t) && due(t) < today).map((t) => ({ kind: 'record', rec: t })).sort((a, b) => due(a.rec).localeCompare(due(b.rec)));
  const [w0, w1] = weekRange(today); const [n0, n1] = weekRange(today, 1);
  out.thisWeek = open.filter((t) => between(due(t), w0, w1) || (t.data.status === '진행 중' && !due(t))).map((t) => ({ kind: 'record', rec: t }));
  out.nextWeek = open.filter((t) => between(due(t), n0, n1)).map((t) => ({ kind: 'record', rec: t }));
  out.done = tasks.filter((t) => TASK_DONE.includes(t.data.status) && d10(t.data.doneAt || t.updatedAt) >= addD(today, -7)).map((t) => ({ kind: 'record', rec: t }));
  out.review = recs.filter((r) => r.reviewNeeded).map((r) => ({ kind: 'rec', rec: r }));
  const counts = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
  return { sections: out, counts, snoozed: recs.filter((r) => r.snoozeUntil).length };
}
