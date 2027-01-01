// 4.5-H 사고사례 기반 업무 흐름: 15단계마다 '원문·공식 값 / 추정(검토 전) / 생성된 자료'를 구분해 보여 준다.
// 이미 만든 자료(연결·근거 자료 sourceIds)를 다시 만들지 않도록 단계별 기존 자료를 찾는다. AI 호출 없음.
const has = (v) => (Array.isArray(v) ? v.length > 0 : !!String(v ?? '').trim());
const alive = (r) => r && !r.deletedAt;
const srcOf = (r, id) => (r.data.sourceIds || []).map(String).includes(String(id));

// ctx: { linked(id) → 연결 레코드 배열, list(type) → 레코드 배열 }
export function incidentFlow(inc, ctx) {
  const d = inc.data || {}; const id = inc.id;
  const linked = (ctx.linked(id) || []).filter(alive);
  const by = (t, f = () => true) => linked.filter((r) => r.type === t && f(r));
  const made = (t, f = () => true) => [...by(t, f), ...(ctx.list(t) || []).filter((r) => alive(r) && srcOf(r, id) && f(r) && !linked.includes(r))];
  const tTask = (re) => by('task', (t) => re.test(`${t.data.title} ${t.data.taskType || ''}`));
  const cKind = (re) => made('creative', (c) => re.test(c.data.kind || ''));
  const official = d.causeStatus === '확정';
  const S = (no, key, label, state, note, items = [], go = null) => ({ no, key, label, state, note, items, go });
  // state: fact(원문·공식) · estimate(추정·검토 전) · made(자료 생성됨) · todo(미작성) · na(해당 자료 없음)
  return [
    S(1, 'overview', '사고 개요', has(d.overview) ? 'fact' : 'todo', has(d.overview) ? '원문 기준 개요' : '개요 미입력 — 원문 확인 필요'),
    S(2, 'cause', '사고 발생 원인 분석', official ? 'fact' : has(d.estimatedCause) ? 'estimate' : 'todo', official ? '원인 공식 확정' : `원인 ${d.causeStatus || '미확인'} — 추정 원인은 공식 확인 전`),
    S(3, 'causes', '직접원인·간접(관리적)원인', has(d.directCause) || has(d.mgmtCause) ? (official ? 'fact' : 'estimate') : 'todo', has(d.directCause) || has(d.mgmtCause) ? (official ? '공식 확정 원인' : '입력됨(공식 확정 전)') : '미입력'),
    S(4, 'similar', '유사 위험요인 도출', has(d.similarRisk) ? 'estimate' : 'todo', has(d.similarRisk) ? '당사 유사 위험요인(담당자 검토)' : "'유사사고·활용' 탭에서 확인"),
    S(5, 'prevention', '재발방지대책', has(d.prevention) ? 'fact' : has(d.extraPrevention) ? 'estimate' : 'todo', has(d.prevention) ? '공식 발표 대책' : has(d.extraPrevention) ? '추가 대책 제안(검토 전)' : '미입력'),
    S(6, 'ra', '수시위험성평가 초안', made('ra').length || tTask(/위험성평가/).length ? 'made' : 'todo', '', [...made('ra'), ...tTask(/위험성평가/)]),
    S(7, 'ppt', '안전보건교육 PPT', made('ppt').length ? 'made' : 'todo', '', made('ppt'), `/ppt/new?sources=${id}`),
    S(8, 'tbm', 'TBM 자료', cKind(/TBM/).length ? 'made' : 'todo', '', cKind(/TBM/), `/creative/new?kind=${encodeURIComponent('TBM 자료')}&sources=${id}`),
    S(9, 'checklist', '특별점검 체크리스트', made('checklist').length || tTask(/특별점검/).length ? 'made' : 'todo', '', [...made('checklist'), ...tTask(/특별점검/)]),
    S(10, 'poster', '안전보건 포스터', cKind(/포스터/).length ? 'made' : 'todo', '', cKind(/포스터/), `/creative/new?kind=${encodeURIComponent('포스터')}&sources=${id}`),
    S(11, 'webtoon', '웹툰·카드뉴스', cKind(/웹툰|카드뉴스/).length ? 'made' : 'todo', '', cKind(/웹툰|카드뉴스/), `/creative/new?kind=${encodeURIComponent('카드뉴스')}&sources=${id}`),
    S(12, 'exec', '경영진 업무보고 초안', made('execreport').length ? 'made' : 'todo', '', made('execreport'), '/execreport/new'),
    S(13, 'laws', '관련 법령·기술지침', has(d.laws) || by('law').length ? 'fact' : 'todo', has(d.laws) ? '입력된 관련 법령' : '', by('law')),
    S(14, 'task', '개선조치 업무', tTask(/개선|후속조치/).length ? 'made' : 'todo', '', tTask(/개선|후속조치/)),
    S(15, 'guardians', 'Safety Guardians 연동 준비', 'na', '전송은 연동 화면에서 관리자 승인 후(실제 전송은 연동 설정 완료 시)', [], '/guardians/outbox'),
  ];
}
export const FLOW_STATE = { fact: ['원문·공식', 'green'], estimate: ['추정·검토 전', 'orange'], made: ['자료 생성됨', 'blue'], todo: ['미작성', 'gray'], na: ['별도 화면', 'gray'] };
// 한 번에 등록할 수 있는 규칙 기반 업무(AI 호출 없음). 이미 같은 단계 업무가 있으면 건너뛴다.
export const FLOW_TASKS = [
  { key: 'task', title: '[개선조치]', taskType: '현장 적용 검토', memo: '사고사례 기반 개선조치 검토·이행' },
  { key: 'ra', title: '[위험성평가 검토]', taskType: '위험성평가 반영', memo: '유사 재해 위험요인이 위험성평가에 반영되어 있는지 검토(수시위험성평가 필요 여부 판단)' },
  { key: 'checklist', title: '[특별점검]', taskType: '현장 적용 검토', memo: '유사 설비·작업 특별점검' },
];
