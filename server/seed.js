// 기본 데이터(수집처·법령 마스터·체크리스트 템플릿)와 DEMO 예시 데이터
// DEMO 데이터는 실제 법령·재해사례가 아닌 가상의 사용법 안내용 자료이며 [DEMO] 표시와 별도 플래그로 구분된다.
import { createRecord, allRecords, purgeMany, link, commit } from './store.js';
import { kstToday } from '../shared/schema.js';

const addDays = (n) => {
  const d = new Date(kstToday() + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const ci = (name, criteria = '', basis = '') => ({ name, criteria, basis, result: '미확인', done: false });

export async function seedBase(userId) {
  if (allRecords({ type: 'source' }).length) return;
  const sources = [
    ['국가법령정보센터', '국가법령정보센터', 'https://www.law.go.kr', '산업안전보건법 및 하위법령, 중대재해처벌법, 산업안전보건기준에 관한 규칙'],
    ['고용노동부', '고용노동부', 'https://www.moel.go.kr', '고시·훈령·예규, 행정해석, 정책 및 감독 방향, 보도자료'],
    ['한국산업안전보건공단', '한국산업안전보건공단', 'https://www.kosha.or.kr', 'KOSHA GUIDE, 재해사례, 기술자료, 교육자료'],
    ['산업안전보건연구원', '산업안전보건연구원', 'https://oshri.kosha.or.kr', '연구보고서, 신규 안전보건 기술'],
    ['위험성평가 지원시스템(KRAS)', '위험성평가 지원시스템(KRAS)', 'https://kras.kosha.or.kr', '위험성평가 지침·양식, 우수사업장 인정·재인정 제도'],
    ['e나라표준인증', 'KS 관련 기관', 'https://www.standard.go.kr', '한국산업표준(KS) 제·개정'],
  ];
  for (const [name, category, url, targets] of sources) {
    await createRecord('source', { name, category, url, method: '수동', active: true, intervalHours: 24, targets, memo: 'RSS/Atom 피드 주소는 기관에서 공식 제공 여부를 확인한 후 입력하세요.' }, { userId });
  }
  const laws = [
    ['산업안전보건법', '법률', '고용노동부'], ['산업안전보건법 시행령', '시행령', '고용노동부'], ['산업안전보건법 시행규칙', '시행규칙', '고용노동부'],
    ['산업안전보건기준에 관한 규칙', '시행규칙', '고용노동부'], ['중대재해 처벌 등에 관한 법률', '법률', '고용노동부'],
    ['중대재해 처벌 등에 관한 법률 시행령', '시행령', '고용노동부'], ['사업장 위험성평가에 관한 지침', '고시', '고용노동부'],
  ];
  for (const [name, kind, ministry] of laws) await createRecord('law', { name, kind, ministry, industries: ['공통'], url: 'https://www.law.go.kr' }, { userId });

  const templates = [
    ['신규 법령 적용 검토', [ci('개정 원문 확보 및 공포·시행일 확인', '국가법령정보센터 원문과 일치 여부'), ci('개정 전후 조문 비교'), ci('당사 적용 대상 여부 판단', '업종·사업장 규모·작업 기준'), ci('사내 규정·서식 개정 필요성 검토'), ci('교육 필요성 검토'), ci('사업장 안내 및 후속조치 등록')]],
    ['위험성평가 지침 개정 반영', [ci('지침 개정 내용 확인'), ci('사내 위험성평가 절차서 개정 필요 여부'), ci('평가 양식 개정 필요 여부'), ci('근로자 참여·공유 절차 반영 여부'), ci('담당자 교육 실시')]],
    ['정기위험성평가 준비', [ci('전년도 평가 결과 및 감소대책 이행 확인'), ci('안전보건정보(재해사례·작업표준·MSDS 등) 최신화'), ci('위험성 판단기준 검토'), ci('근로자·근로자대표 참여 계획 수립'), ci('평가 일정 및 평가자 지정'), ci('결과 공유·교육 계획'), ci('기록 보존 방법 확인')]],
    ['수시위험성평가 검토', [ci('수시평가 실시 사유 해당 여부'), ci('대상 작업·설비의 유해위험요인 파악'), ci('유사 재해사례 검토'), ci('감소대책 수립 및 이행 확인'), ci('협력업체 공동 평가 필요 여부')]],
    ['우수사업장 인정심사 대비', [ci('최신 심사기준 확인', 'KRAS 등 공식 자료로 확인 후 항목을 보완하세요'), ci('위험성평가 실시 기록 정리'), ci('근로자 참여 증빙 정리'), ci('감소대책 이행 증빙 정리'), ci('예상 질의 답변 준비')]],
    ['우수사업장 재인정심사 대비', [ci('최신 재인정 심사기준 확인', '공식 기준 확인 후 항목을 보완하세요'), ci('인정 유효기간 및 신청 일정 확인'), ci('기존 심사 지적사항 개선 결과 정리'), ci('인정 이후 위험성평가 실시 기록 정리'), ci('근로자 참여·교육 증빙 정리'), ci('예상 질의 답변 준비')]],
    ['안전보건교육 자료 검토', [ci('교육 대상·시간 기준 확인'), ci('최신 법령·지침 반영 여부'), ci('업종별 재해사례 반영 여부'), ci('이해도 확인 방법 포함 여부')]],
    ['월간 안전보건 정보 모니터링', [ci('국가법령정보센터 입법예고·공포 확인'), ci('고용노동부 고시·보도자료 확인'), ci('KOSHA 재해사례·기술자료 확인'), ci('KRAS 공지 확인'), ci('업종 관련 기관·협회 공지 확인'), ci('수집 임시보관함 검토 완료')]],
    ['콘텐츠 제작 및 배포', [ci('기획안 확정'), ci('근거 자료 출처 확인'), ci('초안 제작'), ci('내부 검토'), ci('수정 반영'), ci('배포·게시 승인'), ci('배포 결과 기록')]],
  ];
  for (const [ctype, items] of templates) await createRecord('checklist', { title: `${ctype} (템플릿)`, ctype, isTemplate: true, items }, { userId });
}

const D = (s) => `[DEMO] ${s}`;
const NOTE = '※ 이 자료는 시스템 사용법 안내를 위한 가상의 예시(DEMO)이며 실제 법령·재해사례·정책이 아닙니다.';

export async function seedDemo(userId) {
  const o = { userId, demo: true };
  const c = (type, data) => createRecord(type, data, o);
  const ids = {};

  ids.site1 = await c('site', { name: 'DEMO 레미콘 1공장', industry: '레미콘', address: '예시시 예시구' });
  ids.site2 = await c('site', { name: 'DEMO 석산 사업소', industry: '석산', address: '예시군 예시면' });

  for (const [ind, data] of Object.entries(industryProfiles())) await c('industry', { industry: ind, ...data });

  const lawA = await c('law', { name: D('가상 안전보건 고시(예시)'), kind: '고시', ministry: '예시 기관', industries: ['공통'], memo: NOTE });

  const i1 = await c('info', { title: D('컨베이어 정비작업 시 기동장치 잠금 관리 강화 안내(예시)'), infoTypes: ['고시·지침·행정해석'], priority: '긴급', sourceOrg: '예시 기관', postedAt: addDays(-3), collectedAt: addDays(-2), effectiveAt: addDays(12), industries: ['레미콘', '석산', '아스콘'], workAreas: ['설비 안전', '법령 준수'], subcategories: ['컨베이어', '정비작업'], tags: ['LOTO', '컨베이어'], content: `${NOTE}\n정비·청소 작업 시 기동장치 잠금·표지 부착 절차를 점검하도록 안내하는 가상의 자료입니다.`, summary: '정비작업 전 전원 차단·잠금·표지 절차 점검 필요(예시)', legalNature: '확인 필요', applicability: '적용 대상', reviewStatus: '검토 중', followupNeeded: true, followupStatus: '진행 중', followupAction: '사업장별 LOTO 절차 점검', followupDue: addDays(7), contentNeeded: true, contentTypes: ['TBM 자료', '안전보건 포스터'], contentStatus: '제작 과제 등록' });
  const i2 = await c('info', { title: D('위험성평가 근로자 참여 방법 관련 질의회시(예시)'), infoTypes: ['고시·지침·행정해석', '위험성평가'], priority: '중요', sourceOrg: '예시 기관', postedAt: addDays(-10), collectedAt: addDays(-9), industries: ['공통'], workAreas: ['위험성평가'], content: `${NOTE}\n근로자 참여 증빙 방식에 관한 가상의 질의회시입니다.`, legalNature: '행정지침', applicability: '추가 검토 필요', reviewStatus: '신규 등록', followupStatus: '해당 없음', contentStatus: '해당 없음' });
  const i3 = await c('info', { title: D('골재 사일로 내부 작업 질식 예방 기술자료(예시)'), infoTypes: ['안전보건 기술지침'], priority: '일반', sourceOrg: '예시 기관', postedAt: addDays(-20), collectedAt: addDays(-18), industries: ['레미콘'], workAreas: ['작업환경'], subcategories: ['사일로', '골재 저장시설'], content: `${NOTE}\n밀폐공간 작업 전 산소농도 측정 등 일반적 예방 절차를 정리한 가상 자료입니다.`, legalNature: '기술적 참고사항', applicability: '일부 적용', reviewStatus: '검토 완료', reviewedAt: addDays(-15), reviewResult: '레미콘 1공장 사일로 청소작업 절차서에 반영 검토', followupStatus: '완료', contentStatus: '해당 없음' });
  const i4 = await c('info', { title: D('발파작업 안전관리 감독 계획 발표(예시)'), infoTypes: ['정책 및 감독 동향'], priority: '중요', sourceOrg: '예시 기관', postedAt: addDays(-5), collectedAt: addDays(-4), industries: ['석산'], workAreas: ['중대재해 대응'], subcategories: ['발파'], content: `${NOTE}`, applicability: '적용 대상', reviewStatus: '검토 예정', followupStatus: '미착수', contentStatus: '해당 없음' });
  const i5 = await c('info', { title: D('AI 영상분석 기반 중장비 접근 경보 기술 동향(예시)'), infoTypes: ['신규 기술 및 AI 동향'], priority: '참고', sourceOrg: '예시 전문지', postedAt: addDays(-35), collectedAt: addDays(-34), industries: ['공통'], workAreas: ['설비 안전'], subcategories: ['중장비'], content: `${NOTE}`, applicability: '추가 검토 필요', reviewStatus: '지속 모니터링', followupStatus: '해당 없음', contentStatus: '해당 없음' });
  const i6 = await c('info', { title: D('아스콘 플랜트 버너 점검 관련 기관 공지(예시)'), infoTypes: ['기관 공지사항'], priority: '일반', sourceOrg: '예시 협회', postedAt: addDays(-40), collectedAt: addDays(-38), industries: ['아스콘'], subcategories: ['가열', '화재·폭발'], content: `${NOTE}`, applicability: '적용 대상', reviewStatus: '검토 완료', reviewedAt: addDays(-30), followupStatus: '해당 없음', contentStatus: '해당 없음' });

  const ch1 = await c('law_change', { title: D('가상 고시 제5조 정비작업 기준 개정(예시)'), lawId: lawA.id, promulgationNo: 'DEMO-제2026-0호', articles: '제5조', changeType: '고시·지침 개정', priority: '긴급', promulgatedAt: addDays(-3), effectiveAt: addDays(12), companyApplyAt: addDays(20), transition: '(예시) 시행 후 3개월 이내 절차서 정비', target: '컨베이어·믹서 등 회전체 설비 보유 사업장(예시)', before: '제5조(정비작업) ① 사업주는 정비작업 시 기계의 운전을 정지하여야 한다.\n② 사업주는 기동장치에 표지판을 부착하여야 한다.\n③ 작업 종료 후 안전을 확인하여야 한다.', after: '제5조(정비작업) ① 사업주는 정비·청소작업 시 기계의 운전을 정지하고 잠금장치를 설치하여야 한다.\n② 사업주는 기동장치에 표지판을 부착하여야 한다.\n③ 작업 종료 후 작업자 전원의 위치를 확인한 후 재가동하여야 한다.\n④ 제1항의 잠금장치 열쇠는 작업자가 직접 보관한다.', keyChanges: '청소작업 포함, 잠금장치 의무 명시, 재가동 전 인원 확인, 열쇠 보관 주체 신설(예시)', purpose: '(예시) 정비 중 오조작에 의한 끼임 예방', impact: '(예시) 각 사업장 LOTO 절차서 및 점검표 개정 필요', actions: '절차서 개정, 잠금장치 구매, 작업자 교육', industries: ['레미콘', '석산', '아스콘'], applicability: '적용 대상', reviewStatus: '검토 중', responseNeeded: true, formRevision: true, eduNeeded: true, memo: NOTE });
  const ch0 = await c('law_change', { title: D('가상 고시 제5조 최초 제정(예시)'), lawId: lawA.id, promulgationNo: 'DEMO-제2024-0호', articles: '제5조', changeType: '제정', priority: '참고', promulgatedAt: addDays(-700), effectiveAt: addDays(-650), before: '', after: '제5조(정비작업) ① 사업주는 정비작업 시 기계의 운전을 정지하여야 한다.\n② 사업주는 기동장치에 표지판을 부착하여야 한다.\n③ 작업 종료 후 안전을 확인하여야 한다.', applicability: '적용 대상', reviewStatus: '검토 완료', memo: NOTE });

  const a1 = await c('incident', { title: D('컨베이어 벨트 청소 중 끼임 사고(가상 사례)'), occurredAt: addDays(-25), disclosedAt: addDays(-12), accidentType: '끼임', priority: '긴급', industries: ['레미콘'], process: '골재 이송', work: '벨트 청소', equipment: ['컨베이어', '청소작업'], overview: `${NOTE}\n운전 중인 컨베이어 테일풀리 부근 청소 중 끼임이 발생한 가상의 사례입니다.`, causeStatus: '추정', directCause: '(추정) 운전 정지 없이 청소 실시', mgmtCause: '(추정) 잠금·표지 절차 미운영', prevention: '운전 정지 및 잠금장치 설치, 방호덮개 설치, 청소작업 표준 수립', similarRisk: '1공장 골재 컨베이어 하부 청소작업', eduNeeded: true, sourceOrg: '예시 기관' });
  const a2 = await c('incident', { title: D('석산 사면 하부 작업 중 낙석 맞음(가상 사례)'), occurredAt: addDays(-60), accidentType: '맞음', priority: '중요', industries: ['석산'], process: '채석', work: '하부 정리작업', equipment: ['사면 붕괴', '채석'], overview: NOTE, causeStatus: '조사 중', prevention: '사면 점검, 출입 통제', eduNeeded: false });
  const a3 = await c('incident', { title: D('아스콘 플랜트 건조기 화재(가상 사례)'), occurredAt: addDays(-90), accidentType: '화재', priority: '일반', industries: ['아스콘'], process: '건조', equipment: ['건조', '화재·폭발'], overview: NOTE, causeStatus: '확정', directCause: '(예시) 버너 점화 불량', prevention: '(예시) 점화 전 퍼지 절차 준수', eduNeeded: true });

  const t1 = await c('task', { title: D('사업장별 컨베이어 LOTO 절차 점검'), taskType: '현장 적용 검토', priority: '긴급', assignee: userId, industries: ['레미콘'], site: ids.site1.id, startAt: addDays(-2), dueAt: addDays(7), status: '진행 중', subtasks: [{ text: '절차서 현황 확인', done: true }, { text: '현장 점검', done: false }, { text: '개선사항 정리', done: false }], relatedLaw: '가상 고시 제5조(예시)' });
  const t2 = await c('task', { title: D('LOTO 절차서 및 점검표 개정'), taskType: '안전보건 서식 개정', priority: '중요', assignee: userId, dueAt: addDays(-3), status: '미착수', relatedLaw: '가상 고시 제5조(예시)' });
  const t3 = await c('task', { title: D('근로자 참여 질의회시 검토 및 절차 반영'), taskType: '위험성평가 반영', priority: '중요', assignee: userId, dueAt: addDays(14), status: '미착수' });
  const t4 = await c('task', { title: D('사일로 청소작업 절차서 반영'), taskType: '사내 기준 개정', priority: '일반', assignee: userId, startAt: addDays(-15), dueAt: addDays(-5), doneAt: addDays(-6), status: '완료', result: '절차서 rev.3 반영 완료(예시)' });
  const t5 = await c('task', { title: D('재인정심사 증빙자료 정리'), taskType: '재인정심사 준비', priority: '중요', assignee: userId, site: ids.site1.id, dueAt: addDays(30), status: '진행 중', progress: 40 });

  const k1 = await c('content', { title: D('컨베이어 청소작업 끼임 예방 TBM'), contentType: 'TBM 자료', status: '제작 중', priority: '긴급', purpose: '정비·청소작업 LOTO 준수', audience: '레미콘 현장 근로자', industries: ['레미콘'], message: '멈추고, 잠그고, 확인하고', planAt: addDays(-1), dueAt: addDays(5) });
  const k2 = await c('content', { title: D('끼임 사고 예방 포스터'), contentType: '안전보건 포스터', status: '기획 중', priority: '중요', industries: ['레미콘', '석산', '아스콘'], dueAt: addDays(20) });
  const k3 = await c('content', { title: D('하반기 정기교육 - 밀폐공간 질식 예방'), contentType: '정기 안전보건교육', status: '배포 완료', priority: '일반', eduYear: Number(kstToday().slice(0, 4)), eduMonth: Number(kstToday().slice(5, 7)), eduHours: 2, audience: '전 근로자', dueAt: addDays(-8), published: true });
  const k4 = await c('content', { title: D('발파작업 안전 웹툰 주제'), contentType: '안전보건 웹툰', status: '주제 발굴', priority: '참고', industries: ['석산'] });

  const chk = await c('checklist', { title: D('DEMO 레미콘 1공장 재인정심사 대비'), ctype: '우수사업장 재인정심사 대비', site: ids.site1.id, dueAt: addDays(45), items: [
    { ...ci('최신 재인정 심사기준 확인', '공식 기준 확인 필요'), result: '적합', done: true, checkedAt: addDays(-10) },
    { ...ci('기존 심사 지적사항 개선 결과 정리'), result: '일부 적합', done: false, fix: '개선 사진 보완 필요' },
    { ...ci('인정 이후 위험성평가 실시 기록 정리'), result: '적합', done: true, checkedAt: addDays(-5) },
    { ...ci('근로자 참여·교육 증빙 정리'), result: '미확인', done: false, reviewFlag: true },
    { ...ci('협력업체 공동 평가 기록'), result: '해당 없음', done: false },
  ] });
  const cert = await c('cert', { title: D('레미콘 1공장 위험성평가 우수사업장 재인정'), site: ids.site1.id, kind: '재인정', status: '재인정 준비', certifiedAt: addDays(-1050), validUntil: addDays(40), auditAt: addDays(25), checklistId: chk.id, prevFindings: '(예시) 근로자 참여 기록 일부 누락', memo: NOTE });

  const r1 = await c('ra', { title: D('정기위험성평가 사전 준비사항 정리'), section: '정기위험성평가', topic: '사전 준비사항', year: Number(kstToday().slice(0, 4)), priority: '중요', site: ids.site1.id, dueAt: addDays(50), content: NOTE });
  const r2 = await c('ra', { title: D('컨베이어 정비작업 수시평가 검토'), section: '수시위험성평가', topic: '실시 대상 여부 검토', priority: '긴급', industries: ['레미콘'], content: NOTE, reviewFlag: true });
  const r3 = await c('ra', { title: D('재인정 예상 질의 및 답변 정리'), section: '우수사업장 인정·재인정', topic: '예상 질의 및 답변', priority: '일반', site: ids.site1.id, content: NOTE });
  const r4 = await c('ra', { title: D('위험성평가 지침 개정 반영 검토'), section: '위험성평가 제도 및 지침', topic: '지침 개정사항', priority: '일반', content: NOTE });

  await c('event', { title: D('분기 안전보건협의체 회의'), kind: '기타 안전보건 일정', date: addDays(9), memo: NOTE });
  await c('doc', { title: D('컨베이어 LOTO 절차서 예시'), category: '사내 업무 참고자료', version: 'v0.9', isLatest: true, inUse: true, industries: ['레미콘'], description: `${NOTE} 첨부파일을 등록하면 미리보기·다운로드가 가능합니다.` });
  await c('inbox', { title: D('자동 수집 예시 항목 — 검토 후 정식 등록하세요'), publishedAt: addDays(-1), summary: '자동 수집 기능이 설정되면 이와 같이 임시보관함에 쌓입니다. 이 항목은 예시입니다.', status: '검토 대기', important: true });

  const L = [[i1, ch1], [i1, t1], [i1, t2], [i1, k1], [ch1, t1], [ch1, t2], [ch1, a1], [a1, k1], [a1, k2], [a1, r2], [i2, t3], [i3, t4], [cert, t5], [cert, chk], [cert, r3], [i4, a2], [i6, a3], [ch1, ch0], [i2, r4], [r1, t5]];
  for (const [a, b] of L) link(a.id, b.id);
  await commit();
  return allRecords().filter((r) => r.demo).length;
}

export async function deleteDemo(opts) {
  const ids = allRecords({ includeDeleted: true }).filter((r) => r.demo).map((r) => r.id);
  return purgeMany(ids, opts);
}

function industryProfiles() {
  const n = '※ 예시(DEMO) 내용입니다. 사내 공정·설비에 맞게 검토 후 수정하세요.\n';
  return {
    레미콘: {
      overview: n + '골재·시멘트·혼화제 등을 계량·혼합하여 굳지 않은 콘크리트를 생산하고 믹서트럭으로 출하하는 업종.',
      processes: '원자재 입고 → 골재 저장(야적장·빈) → 시멘트 사일로 저장 → 계량(B/P) → 믹서 혼합 → 믹서트럭 출하 → 회수수·잔재 처리',
      hazards: '• 컨베이어: 회전체 끼임, 청소·정비 중 오조작\n• 믹서: 내부 청소 시 끼임·협착, 밀폐공간\n• 사일로: 질식, 추락, 분진\n• 믹서트럭·로더: 부딪힘, 깔림, 후진 시 충돌\n• 정비작업: 추락, 감전',
      equipment: 'B/P(배치플랜트), 믹서, 벨트컨베이어, 골재 빈·저장시설, 시멘트 사일로, 믹서트럭, 로더, 지게차, 압축기',
      laws: '산업안전보건법, 산업안전보건기준에 관한 규칙(조문은 원문 확인 후 기재)',
      measures: '정비·청소 시 잠금장치·표지(LOTO), 회전체 방호덮개, 밀폐공간 작업허가, 차량 유도자 배치 및 작업구역 분리',
      sop: '믹서 내부 청소 작업절차, 컨베이어 정비 작업절차, 믹서트럭 상차 작업절차',
      techRefs: 'KOSHA GUIDE 등 관련 기술자료를 자료실에 등록하여 연결하세요.',
    },
    석산: {
      overview: n + '암석을 채굴·파쇄·선별하여 골재를 생산하는 업종.',
      processes: '표토 제거 → 천공 → 발파 → 굴착·상차 → 운반 → 1·2차 파쇄 → 선별 → 저장·출하',
      hazards: '• 발파: 비석, 불발 잔약\n• 사면: 붕괴, 낙석\n• 중장비: 덤프트럭·굴착기 부딪힘·전도\n• 파쇄·선별: 끼임, 분진, 소음\n• 컨베이어: 끼임',
      equipment: '천공기, 굴착기, 덤프트럭, 크러셔(조·콘), 스크린, 벨트컨베이어, 살수설비',
      laws: '산업안전보건법, 산업안전보건기준에 관한 규칙, 관련 광산·화약류 법령(원문 확인)',
      measures: '사면 정기점검, 발파 경계·대피, 운반로 관리, 파쇄기 정비 시 LOTO, 분진 저감',
      sop: '발파작업 절차, 사면 점검 절차, 크러셔 막힘 해소 작업절차',
      techRefs: '관련 기술지침을 자료실에 등록하여 연결하세요.',
    },
    아스콘: {
      overview: n + '골재를 건조·가열하고 아스팔트와 혼합하여 아스팔트 콘크리트를 생산하는 업종.',
      processes: '골재 공급 → 건조(드라이어) → 가열 → 계량·혼합 → 저장(사일로) → 제품 출하',
      hazards: '• 버너·건조기: 화재·폭발\n• 아스팔트 저장·이송: 고온물질 화상\n• 혼합기: 끼임\n• 출하: 차량 부딪힘\n• 유류 저장: 화재',
      equipment: '골재 공급 빈, 드라이어, 버너, 혼합기(믹서), 아스팔트 저장탱크, 제품 사일로, 집진기',
      laws: '산업안전보건법, 산업안전보건기준에 관한 규칙, 위험물 관련 법령(원문 확인)',
      measures: '점화 전 퍼지, 고온부 단열·표지, 화기작업 허가, 정비 시 LOTO, 출하 동선 분리',
      sop: '버너 점화 절차, 아스팔트 탱크 점검 절차, 혼합기 정비 절차',
      techRefs: '관련 기술지침을 자료실에 등록하여 연결하세요.',
    },
    공통: {
      overview: n + '업종과 무관하게 공통으로 적용되는 산업안전보건 관리 사항.',
      processes: '전기설비, 지게차·크레인 등 운반하역, 밀폐공간, 고소작업, 화학물질, 협력업체 작업',
      hazards: '감전, 추락, 질식, 화학물질 노출, 운반기계 부딪힘',
      equipment: '수변전설비, 지게차, 크레인·호이스트, 고소작업대',
      laws: '산업안전보건법, 중대재해 처벌 등에 관한 법률(원문 확인)',
      measures: '작업허가제, 안전보건교육, 위험성평가, 협력업체 안전보건 협의',
      sop: '작업허가 절차, 밀폐공간 작업절차',
      techRefs: '',
    },
  };
}
