// 공통 데이터 스키마 — 서버(검증·내보내기)와 클라이언트(폼·목록·필터)가 함께 사용한다.
// 새 항목을 추가하려면 ENTITIES의 fields 배열에 필드를 추가하면 폼·상세·목록·내보내기에 자동 반영된다.

export const OPT = {
  priority: ['긴급', '중요', '일반', '참고'],
  infoTypes: [
    '법령 제·개정', '고시·지침·행정해석', '정책 및 감독 동향', '기관 공지사항',
    '중대재해 및 산업재해 사례', '안전보건 기술지침', '신규 기술 및 AI 동향', '위험성평가',
  ],
  industries: ['레미콘', '석산', '아스콘', '공통'],
  workAreas: [
    '법령 준수', '위험성평가', '인정·재인정심사', '안전보건교육', '설비 안전', '작업환경',
    '화학물질', '중대재해 대응', '협력업체 관리', '안전보건 콘텐츠', '기타',
  ],
  reviewStatus: ['신규 등록', '검토 예정', '검토 중', '검토 완료', '추가 확인 필요', '지속 모니터링'],
  applicability: ['적용 대상', '일부 적용', '적용 대상 아님', '추가 검토 필요'],
  legalNature: ['법적 의무사항', '행정지침', '권고사항', '기술적 참고사항', '확인 필요'],
  followupStatus: ['해당 없음', '미착수', '진행 중', '검토 중', '완료', '보류'],
  contentTypes: [
    '정기 안전보건교육', '채용 시 안전보건교육', '작업내용 변경 시 교육', '특별안전보건교육',
    '안전보건 웹툰', '안전보건 포스터', 'TBM 자료', '카드뉴스', '전자책', '홈페이지 게시용 콘텐츠',
  ],
  contentStatus: ['주제 발굴', '제작 예정', '자료 수집 중', '기획 중', '제작 중', '검토 중', '수정 중', '제작 완료', '배포 완료', '보류'],
  contentNeedStatus: ['해당 없음', '제작 필요', '제작 과제 등록', '제작 완료'],
  taskTypes: [
    '법령 적용 검토', '사내 기준 개정', '안전보건 서식 개정', '위험성평가 반영', '재인정심사 준비',
    '사업장 안내', '교육자료 제작', '안전보건 콘텐츠 제작', '현장 적용 검토', '추가 정보 조사', '지속 모니터링',
  ],
  taskStatus: ['미착수', '진행 중', '검토 중', '완료', '보류'],
  lawKinds: ['법률', '시행령', '시행규칙', '고시', '훈령·예규', '지침', 'KOSHA GUIDE', '행정해석', '기타'],
  changeTypes: ['제정', '일부개정', '전부개정', '타법개정', '폐지', '고시·지침 개정', '기타'],
  accidentTypes: ['떨어짐', '끼임', '부딪힘', '깔림·뒤집힘', '맞음', '무너짐', '화재', '폭발', '질식', '감전', '넘어짐', '절단·베임', '이상온도 접촉', '기타', '미확인'],
  causeStatus: ['확정', '추정', '조사 중', '미확인'],
  // 자동 반영 자료와 담당자가 확인한 자료 구분
  draftStates: ['자동 반영(검토 전 초안)', '정식 등록(담당자 확인)'],
  reviewNeed: ['반영 필요', '검토 필요', '불필요', '미확인'],
  compareStates: ['비교 완료', '비교 불가(이전 버전 미확보)', '기준본(비교 대상 없음)'],
  raSections: ['위험성평가 제도 및 지침', '정기위험성평가', '수시위험성평가', '우수사업장 인정·재인정', '평가 양식 및 참고자료'],
  raTopics: {
    '위험성평가 제도 및 지침': ['제도 개요', '지침 개정사항', '행정해석·질의회시', '기타'],
    '정기위험성평가': [
      '연도별 주요 이슈', '법령 및 지침 변경 반영사항', '사전 준비사항', '안전보건정보 관리', '위험성 판단기준 검토',
      '유해위험요인 파악', '근로자 참여', '근로자대표 참여', '위험성 결정', '위험성 감소대책', '결과 공유 및 교육',
      '평가 기록 및 보존', '관련 양식 개정 이력',
    ],
    '수시위험성평가': [
      '실시 사유', '실시 대상 여부 검토', '주요 유해위험요인', '유사 재해사례', '관련 법령 및 지침',
      '참고 감소대책', '수시평가 서식', '외주공사·협력업체 공동 위험성평가',
    ],
    '우수사업장 인정·재인정': [
      '인정·재인정 제도', '최신 심사기준 및 변경사항', '심사항목별 준비사항', '심사항목별 증빙자료',
      '기존 심사 지적사항', '개선 필요 사항', '예상 질의 및 답변', '심사 대비 자체점검', '유효기간 및 심사 예정일',
    ],
    '평가 양식 및 참고자료': ['평가 양식', '작성 예시', '참고자료', '교육자료'],
  },
  certKinds: ['최초 인정', '재인정'],
  certStatus: ['준비 중', '심사 신청', '심사 완료', '인정', '미인정', '보류'],
  checkResult: ['미확인', '적합', '일부 적합', '부적합', '해당 없음'],
  checklistTypes: [
    '신규 법령 적용 검토', '위험성평가 지침 개정 반영', '정기위험성평가 준비', '수시위험성평가 검토',
    '우수사업장 인정심사 대비', '우수사업장 재인정심사 대비', '안전보건교육 자료 검토',
    '월간 안전보건 정보 모니터링', '콘텐츠 제작 및 배포', '기타',
  ],
  eventKinds: [
    '법령 공포일', '법령 시행일', '신규 제도 적용일', '정기위험성평가', '수시위험성평가', '인정·재인정심사',
    '인정 유효기간 만료', '후속조치 완료 예정', '콘텐츠 제작', '정기교육 자료 제작', '월간 보고서 작성', '기타 안전보건 일정',
  ],
  sourceCategories: [
    '국가법령정보센터', '고용노동부', '한국산업안전보건공단', '산업안전보건연구원', '위험성평가 지원시스템(KRAS)',
    'KS 관련 기관', '학회·협회', '지방고용노동관서', '관련 공공기관', '전문 언론', '업종 관련 기관·협회', '기타',
  ],
  collectMethods: ['수동', 'RSS/Atom 자동', '공식 Open API(국가법령정보센터)', '공식 Open API(공공데이터포털)', '공개 게시판(HTML)', 'KOSHA 중대재해 사이렌(포털 공개 조회)', 'KOSHA 산업안전포털 공개 조회(게시판·자료실)', '웹페이지 변경 감지', '공개 데이터 파일', '뉴스 검색 API(네이버)', '수동 URL 등록'],
  backfillOptions: ['7일', '30일', '90일', '1년', '사용자 지정'],
  // 수집처별 자동화 검증 결과(실제 연결 확인 여부를 그대로 기록 — 확인되지 않은 곳을 자동화 완료로 표시하지 않음)
  automationStates: ['운영 수집·저장 확인', '연결 확인(운영 저장 확인 전)', '추가 설정 필요', '자동화 불가 — 수동 유지', '미확인'],
  inboxCategories: ['법령 변경', '입법·행정예고', '고시·지침', '재해사례', '정책·감독 동향', '기관 공지', '기술자료', '교육자료', '연구·통계', '위험성평가', '뉴스', '기타'],
  relevance: ['높음', '보통', '낮음', '미분류'],
  aiQueueStatus: ['미대상', '대기', '완료', '실패'],
  lawStatus: ['입법예고', '공포(시행 예정)', '일부 시행(시행 예정 조문 있음)', '시행 중', '연혁(이전 버전)', '폐지', '확인 필요'],
  docCategories: [
    '법령 및 고시 원문', '위험성평가 안내서', '안전보건 기술지침', '위험성평가 양식', '인정·재인정심사 참고자료',
    '업종별 안전보건정보', '안전보건교육 자료', '산업재해 사례집', '사내 업무 참고자료', '안전보건 콘텐츠 결과물',
  ],
  inboxStatus: ['검토 대기', '검토 완료', '정식 등록', '제외'],
  aiStatus: ['검토 대기', '확정', '폐기'],
};

// 업종별 세부 공정·설비 기본 분류 (환경설정에서 관리자가 수정 가능)
export const DEFAULT_TAXONOMY = {
  레미콘: ['B/P 설비', '믹서', '컨베이어', '골재 저장시설', '사일로', '믹서트럭', '로더', '정비작업', '청소작업'],
  석산: ['채석', '천공', '발파', '굴착', '운반', '파쇄', '선별', '컨베이어', '중장비', '사면 붕괴'],
  아스콘: ['골재 공급', '건조', '가열', '혼합', '아스팔트 저장', '제품 출하', '고온물질', '화재·폭발'],
  공통: ['전기설비', '지게차', '크레인·호이스트', '밀폐공간', '고소작업', '화학물질', '소음·분진', '협력업체 작업'],
};

// 필드 타입: text, textarea, select, multi, date, url, bool, number, tags, user, site, ref(관계), taxonomy(업종 세부분류)
// tab: basic(기본정보) | analysis(분석내용)
const F = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });

export const ENTITIES = {
  info: {
    label: '산업안전보건 정보', prefix: 'INF', titleKey: 'title', path: 'info',
    fields: [
      F('title', '제목', 'text', { required: true, group: '기본정보', wide: true }),
      F('draftState', '등록 구분', 'select', { options: 'draftStates', group: '기본정보', list: true, filter: true, default: '정식 등록(담당자 확인)', help: '자동 수집 자료는 "자동 반영(검토 전 초안)"으로 등록되며, 담당자가 확인하면 정식 등록으로 바뀝니다.' }),
      F('sourceStale', '원문 변경 — 재확인 필요', 'bool', { group: '기본정보', filter: true }),
      F('infoTypes', '정보 유형', 'multi', { options: 'infoTypes', group: '기본정보', list: true, filter: true }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', list: true, filter: true, default: '일반' }),
      F('sourceOrg', '출처 기관', 'source', { group: '출처정보', list: true, filter: true }),
      F('url', '원문 URL', 'url', { group: '출처정보' }),
      F('postedAt', '게시일', 'date', { group: '날짜정보', list: true }),
      F('collectedAt', '수집일', 'date', { group: '날짜정보', default: '@today' }),
      F('effectiveAt', '시행일', 'date', { group: '날짜정보' }),
      F('applyAt', '적용일', 'date', { group: '날짜정보' }),
      F('industries', '업종', 'multi', { options: 'industries', group: '분류정보', list: true, filter: true }),
      F('workAreas', '관련 업무', 'multi', { options: 'workAreas', group: '분류정보', filter: true }),
      F('subcategories', '세부 분류(공정·설비)', 'taxonomy', { group: '분류정보', filter: true }),
      F('tags', '태그', 'tags', { group: '분류정보' }),
      F('content', '주요 내용', 'textarea', { group: '내용정보', wide: true }),
      F('summary', '핵심 요약', 'textarea', { group: '내용정보', wide: true, tab: 'analysis' }),
      F('analysis', '세부 분석', 'textarea', { group: '내용정보', wide: true, tab: 'analysis' }),
      F('legalNature', '법적 성격', 'select', { options: 'legalNature', group: '적용 검토', filter: true, tab: 'analysis' }),
      F('applicability', '당사 적용 여부', 'select', { options: 'applicability', group: '적용 검토', list: true, filter: true, default: '추가 검토 필요', tab: 'analysis' }),
      F('reviewStatus', '검토상태', 'select', { options: 'reviewStatus', group: '검토정보', list: true, filter: true, default: '신규 등록' }),
      F('reviewedAt', '검토일', 'date', { group: '검토정보' }),
      F('reviewResult', '검토 결과', 'textarea', { group: '검토정보', wide: true, tab: 'analysis' }),
      F('followupNeeded', '후속조치 필요', 'bool', { group: '후속관리' }),
      F('followupStatus', '후속조치 상태', 'select', { options: 'followupStatus', group: '후속관리', filter: true, default: '해당 없음' }),
      F('followupAction', '조치 내용', 'textarea', { group: '후속관리', wide: true }),
      F('followupDue', '완료 예정일', 'date', { group: '후속관리' }),
      F('contentNeeded', '콘텐츠 제작 필요', 'bool', { group: '콘텐츠' }),
      F('contentTypes', '콘텐츠 유형', 'multi', { options: 'contentTypes', group: '콘텐츠' }),
      F('contentStatus', '콘텐츠 제작 상태', 'select', { options: 'contentNeedStatus', group: '콘텐츠', filter: true, default: '해당 없음' }),
      F('memo', '메모', 'textarea', { group: '기타', wide: true }),
      F('favorite', '즐겨찾기', 'bool', { group: '기타', hidden: true }),
    ],
  },
  law: {
    label: '법령·지침', prefix: 'LAW', titleKey: 'name', path: 'laws',
    fields: [
      F('name', '법령·고시·지침명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('kind', '구분', 'select', { options: 'lawKinds', list: true, filter: true, group: '기본정보' }),
      F('ministry', '소관 기관', 'text', { list: true, group: '기본정보' }),
      F('url', '원문 URL', 'url', { group: '기본정보' }),
      F('industries', '관련 업종', 'multi', { options: 'industries', group: '기본정보', filter: true }),
      F('track', '국가법령정보센터 자동 추적', 'bool', { group: '자동 추적', help: 'LAW_API_OC 환경변수가 설정되면 매일 공포·개정 여부를 확인하고 조문을 비교합니다.' }),
      F('lawTarget', '추적 대상 구분', 'select', { options: ['법령', '행정규칙'], group: '자동 추적', default: '법령' }),
      F('lawApiId', '법령ID·행정규칙ID', 'text', { group: '자동 추적' }),
      F('lawMst', '법령일련번호(현재 버전)', 'text', { group: '자동 추적' }),
      F('promulgationNo', '공포번호', 'text', { group: '자동 추적', list: true }),
      F('promulgatedAt', '공포일', 'date', { group: '자동 추적' }),
      F('effectiveAt', '시행일', 'date', { group: '자동 추적', list: true }),
      F('lawStatus', '상태', 'select', { options: 'lawStatus', group: '자동 추적', list: true, filter: true }),
      F('lastCheckedAt', '마지막 확인', 'text', { group: '자동 추적' }),
      F('memo', '메모', 'textarea', { wide: true, group: '기본정보' }),
    ],
  },
  law_change: {
    label: '법령·제도 변경사항', prefix: 'CHG', titleKey: 'title', path: 'changes',
    fields: [
      F('title', '변경사항 제목', 'text', { required: true, wide: true, group: '기본정보' }),
      F('lawId', '대상 법령·지침', 'ref', { refType: 'law', group: '기본정보', list: true }),
      F('promulgationNo', '공포번호·고시번호', 'text', { group: '기본정보' }),
      F('articles', '해당 조문', 'text', { group: '기본정보', list: true }),
      F('changeType', '개정 유형', 'select', { options: 'changeTypes', group: '기본정보', list: true, filter: true }),
      F('lawStatus', '진행 단계', 'select', { options: 'lawStatus', group: '기본정보', list: true, filter: true }),
      F('draftState', '등록 구분', 'select', { options: 'draftStates', group: '기본정보', filter: true, default: '정식 등록(담당자 확인)' }),
      F('compareState', '조문 비교 상태', 'select', { options: 'compareStates', group: '기본정보', filter: true }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', filter: true, default: '일반' }),
      F('promulgatedAt', '공포일', 'date', { group: '일정', list: true }),
      F('effectiveAt', '시행일', 'date', { group: '일정', list: true }),
      F('companyApplyAt', '사내 적용일', 'date', { group: '일정' }),
      F('transition', '경과조치 및 특례', 'textarea', { group: '일정', wide: true }),
      F('target', '적용 대상', 'textarea', { group: '내용', wide: true }),
      F('before', '개정 전 내용', 'textarea', { group: '내용', wide: true, rows: 8 }),
      F('after', '개정 후 내용', 'textarea', { group: '내용', wide: true, rows: 8 }),
      F('annexChanges', '부칙·별표·별지 서식 변경', 'textarea', { group: '내용', wide: true }),
      F('keyChanges', '주요 변경사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('articleCompare', '조문별 개정 전후 비교(AI 정리)', 'textarea', { group: '분석', wide: true, tab: 'analysis', rows: 8 }),
      F('obligations', '법적 의무사항(원문 근거)', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('recommendations', '권고·참고사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('industryImpact', '레미콘·석산·아스콘 업종별 영향', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('raImpact', '위험성평가 운영 영향', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('certImpact', '우수사업장 인정·재인정심사 영향', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('ruleChange', '사내 규정·업무 절차 변경 필요성', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('formChange', '위험성평가서 등 관련 양식 개정 필요성', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('eduNeedText', '근로자·관리감독자 교육 필요성', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('basisArticles', '근거 조문·공식 원문', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('aiStatus', 'AI 분석', 'select', { options: 'aiQueueStatus', group: '분석', filter: true, default: '미대상' }),
      F('purpose', '개정 취지', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('impact', '당사 업무에 미치는 영향', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('actions', '필요한 대응조치', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('industries', '관련 업종', 'multi', { options: 'industries', group: '적용 검토', filter: true }),
      F('applicability', '당사 적용 여부', 'select', { options: 'applicability', group: '적용 검토', list: true, filter: true, default: '추가 검토 필요' }),
      F('reviewStatus', '검토상태', 'select', { options: 'reviewStatus', group: '적용 검토', filter: true, default: '신규 등록' }),
      F('responseNeeded', '대응 필요', 'bool', { group: '적용 검토' }),
      F('responseDone', '대응 완료', 'bool', { group: '적용 검토' }),
      F('formRevision', '관련 서식 개정 필요', 'bool', { group: '적용 검토' }),
      F('eduNeeded', '교육 필요', 'bool', { group: '적용 검토' }),
      F('url', '근거 자료·원문 URL', 'url', { group: '적용 검토', wide: true }),
      F('memo', '메모', 'textarea', { group: '적용 검토', wide: true }),
    ],
  },
  incident: {
    label: '산업재해 사례', prefix: 'ACC', titleKey: 'title', path: 'incidents',
    fields: [
      F('title', '사고명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('draftState', '등록 구분', 'select', { options: 'draftStates', group: '기본정보', list: true, filter: true, default: '정식 등록(담당자 확인)' }),
      F('sourceStale', '원문 변경 — 재확인 필요', 'bool', { group: '기본정보', filter: true }),
      F('occurredAt', '발생일', 'date', { group: '기본정보', list: true }),
      F('disclosedAt', '자료 게시일', 'date', { group: '기본정보' }),
      F('accidentType', '재해 유형', 'select', { options: 'accidentTypes', group: '기본정보', list: true, filter: true }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', filter: true, default: '일반' }),
      F('industries', '발생 업종', 'multi', { options: 'industries', group: '분류', list: true, filter: true }),
      F('industryText', '발생 업종(원문 표기)', 'text', { group: '분류' }),
      F('process', '발생 공정', 'text', { group: '분류', filter: true }),
      F('work', '발생 작업', 'text', { group: '분류' }),
      F('equipment', '관련 설비', 'taxonomy', { group: '분류', filter: true }),
      F('equipmentText', '관련 설비(원문 표기)', 'text', { group: '분류' }),
      F('overview', '재해 발생 개요', 'textarea', { group: '사고 내용', wide: true }),
      F('causeStatus', '원인 확정 여부', 'select', { options: 'causeStatus', group: '사고 내용', list: true, filter: true, default: '조사 중' }),
      F('directCause', '직접 원인', 'textarea', { group: '사고 내용', wide: true }),
      F('mgmtCause', '관리적 원인', 'textarea', { group: '사고 내용', wide: true }),
      F('prevention', '예방대책', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('laws', '관련 법령', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('similarRisk', '당사 유사 위험요인', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('applyNeeds', '당사 적용 필요 사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('raItems', '관련 위험성평가 항목', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('raReview', '위험성평가 반영 검토', 'select', { options: 'reviewNeed', group: '분석', filter: true, tab: 'analysis' }),
      F('eduReview', '안전보건교육 반영 검토', 'select', { options: 'reviewNeed', group: '분석', tab: 'analysis' }),
      F('contentReview', '콘텐츠 제작 필요성', 'select', { options: 'reviewNeed', group: '분석', tab: 'analysis' }),
      F('raNeeded', '위험성평가 반영 필요', 'bool', { group: '출처' }),
      F('eduNeeded', '교육 필요', 'bool', { group: '출처' }),
      F('contentNeeded', '콘텐츠 제작 필요', 'bool', { group: '출처' }),
      F('sourceOrg', '원문 출처', 'source', { group: '출처', filter: true }),
      F('url', '원문 URL', 'url', { group: '출처' }),
      F('tags', '태그', 'tags', { group: '출처' }),
      F('memo', '메모', 'textarea', { group: '출처', wide: true }),
    ],
  },
  task: {
    label: '업무·후속조치', prefix: 'TSK', titleKey: 'title', path: 'tasks',
    fields: [
      F('title', '업무명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('taskType', '업무 유형', 'select', { options: 'taskTypes', group: '기본정보', list: true, filter: true }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', list: true, filter: true, default: '일반' }),
      F('assignee', '업무 담당자', 'user', { group: '기본정보', list: true, filter: true }),
      F('relatedLaw', '관련 법령', 'text', { group: '분류' }),
      F('industries', '관련 업종', 'multi', { options: 'industries', group: '분류', filter: true }),
      F('site', '관련 사업장', 'site', { group: '분류', filter: true }),
      F('startAt', '시작일', 'date', { group: '일정' }),
      F('dueAt', '완료 예정일', 'date', { group: '일정', list: true }),
      F('doneAt', '완료일', 'date', { group: '일정' }),
      F('status', '진행상태', 'select', { options: 'taskStatus', group: '진행', list: true, filter: true, default: '미착수' }),
      F('progress', '진행률(%)', 'number', { group: '진행', min: 0, max: 100, list: true }),
      F('subtasks', '세부 업무 체크리스트', 'subtasks', { group: '진행', wide: true }),
      F('result', '처리 결과', 'textarea', { group: '진행', wide: true }),
      F('memo', '메모', 'textarea', { group: '진행', wide: true }),
    ],
  },
  content: {
    label: '안전보건 콘텐츠', prefix: 'CNT', titleKey: 'title', path: 'contents',
    fields: [
      F('title', '콘텐츠 제목', 'text', { required: true, wide: true, group: '기본정보' }),
      F('contentType', '콘텐츠 유형', 'select', { options: 'contentTypes', group: '기본정보', list: true, filter: true }),
      F('status', '제작 상태', 'select', { options: 'contentStatus', group: '기본정보', list: true, filter: true, default: '주제 발굴' }),
      F('priority', '제작 우선순위', 'select', { options: 'priority', group: '기본정보', list: true, filter: true, default: '일반' }),
      F('purpose', '제작 목적', 'textarea', { group: '기획', wide: true }),
      F('audience', '교육 대상', 'text', { group: '기획' }),
      F('industries', '적용 업종', 'multi', { options: 'industries', group: '기획', filter: true }),
      F('message', '주요 메시지', 'textarea', { group: '기획', wide: true }),
      F('laws', '관련 법령', 'text', { group: '기획' }),
      F('planAt', '제작 예정일', 'date', { group: '일정' }),
      F('dueAt', '완료 예정일', 'date', { group: '일정', list: true }),
      F('eduYear', '교육계획 연도', 'number', { group: '정기교육 계획', showIf: { contentType: '정기 안전보건교육' } }),
      F('eduMonth', '교육 월', 'number', { group: '정기교육 계획', min: 1, max: 12, showIf: { contentType: '정기 안전보건교육' } }),
      F('eduHours', '교육시간(시간)', 'number', { group: '정기교육 계획', showIf: { contentType: '정기 안전보건교육' } }),
      F('review', '검토 의견', 'textarea', { group: '결과', wide: true }),
      F('published', '게시·배포 완료', 'bool', { group: '결과' }),
      F('publishUrl', '게시 URL', 'url', { group: '결과' }),
      F('memo', '메모', 'textarea', { group: '결과', wide: true }),
    ],
  },
  ra: {
    label: '위험성평가 자료', prefix: 'RA', titleKey: 'title', path: 'ra',
    fields: [
      F('title', '제목', 'text', { required: true, wide: true, group: '기본정보' }),
      F('section', '구분', 'select', { options: 'raSections', group: '기본정보', list: true, filter: true }),
      F('topic', '세부 항목', 'select', { optionsBy: 'section', optionsMap: 'raTopics', group: '기본정보', list: true, filter: true }),
      F('year', '연도', 'number', { group: '기본정보', list: true }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', filter: true, default: '일반' }),
      F('site', '사업장', 'site', { group: '기본정보', filter: true }),
      F('industries', '업종', 'multi', { options: 'industries', group: '기본정보', filter: true }),
      F('dueAt', '관련 일정(예정일)', 'date', { group: '기본정보', list: true }),
      F('content', '내용', 'textarea', { group: '내용', wide: true, rows: 8 }),
      F('analysis', '검토·적용 의견', 'textarea', { group: '내용', wide: true, tab: 'analysis' }),
      F('reviewFlag', '검토 필요(기준 변경)', 'bool', { group: '내용' }),
      F('url', '참고 URL', 'url', { group: '내용' }),
      F('memo', '메모', 'textarea', { group: '내용', wide: true }),
    ],
  },
  cert: {
    label: '인정·재인정심사', prefix: 'CRT', titleKey: 'title', path: 'certs',
    fields: [
      F('title', '심사 관리명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true }),
      F('kind', '구분', 'select', { options: 'certKinds', group: '기본정보', list: true }),
      F('status', '진행 상태', 'select', { options: 'certStatus', group: '기본정보', list: true, filter: true, default: '준비 중' }),
      F('certifiedAt', '인정일', 'date', { group: '일정' }),
      F('validUntil', '인정 유효기간 만료일', 'date', { group: '일정', list: true }),
      F('auditAt', '심사 예정일', 'date', { group: '일정', list: true }),
      F('checklistId', '대비 체크리스트', 'ref', { refType: 'checklist', group: '준비', wide: true }),
      F('officialScore', '공식 심사점수(기관 통보)', 'text', { group: '준비', help: '심사기관이 공식 통보한 결과만 입력합니다. 내부 준비율과 별개입니다.' }),
      F('prevFindings', '기존 심사 지적사항', 'textarea', { group: '준비', wide: true }),
      F('improvements', '개선 필요 사항', 'textarea', { group: '준비', wide: true }),
      F('qna', '예상 질의 및 답변', 'textarea', { group: '준비', wide: true, rows: 6 }),
      F('memo', '메모', 'textarea', { group: '준비', wide: true }),
    ],
  },
  checklist: {
    label: '체크리스트', prefix: 'CHK', titleKey: 'title', path: 'checklists',
    fields: [
      F('title', '체크리스트명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('ctype', '체크리스트 유형', 'select', { options: 'checklistTypes', group: '기본정보', list: true, filter: true }),
      F('isTemplate', '템플릿', 'bool', { group: '기본정보', filter: true }),
      F('site', '사업장', 'site', { group: '기본정보', filter: true }),
      F('dueAt', '완료 목표일', 'date', { group: '기본정보', list: true }),
      F('memo', '메모', 'textarea', { group: '기본정보', wide: true }),
      F('items', '점검 항목', 'checkitems', { group: '항목', wide: true, hidden: true }),
    ],
  },
  event: {
    label: '일정', prefix: 'EVT', titleKey: 'title', path: 'events',
    fields: [
      F('title', '일정명', 'text', { required: true, wide: true }),
      F('kind', '일정 유형', 'select', { options: 'eventKinds', list: true, filter: true }),
      F('date', '일자', 'date', { required: true, list: true }),
      F('endDate', '종료일', 'date'),
      F('memo', '메모', 'textarea', { wide: true }),
    ],
  },
  source: {
    label: '정보 수집처', prefix: 'SRC', titleKey: 'name', path: 'sources',
    fields: [
      F('name', '수집처명', 'text', { required: true, wide: true }),
      F('category', '기관 구분', 'select', { options: 'sourceCategories', list: true, filter: true }),
      F('url', '홈페이지 URL', 'url', { list: true }),
      F('method', '수집 방식', 'select', { options: 'collectMethods', list: true, default: '수동' }),
      F('feedUrl', '수집 주소(피드·API·게시판 URL)', 'url', { help: '기관이 공식 제공하는 RSS/Atom·Open API 주소 또는 수집이 허용된 공개 게시판 주소. API 인증값은 여기에 넣지 말고 서버 환경변수로 등록하세요.' }),
      F('collectConfig', '수집 세부 설정(JSON)', 'textarea', { wide: true, rows: 4, help: '수집 방식별 세부 설정(검색어, 목록 링크 패턴 등). 비워 두면 기본값을 사용합니다.' }),
      F('intervalHours', '수집 주기(시간)', 'number', { default: 24, help: 'Vercel Hobby 요금제의 정기 작업은 하루 1회 실행되므로 24시간보다 짧게 설정해도 자동 수집은 하루 1회입니다. 수동 수집은 언제든 가능합니다.' }),
      F('backfill', '최초 수집 대상 기간', 'select', { options: 'backfillOptions', default: '30일' }),
      F('backfillFrom', '사용자 지정 시작일', 'date'),
      F('historyRange', '수집 가능한 과거 자료 범위', 'text', { help: '출처가 제공하는 과거 자료 범위(예: 피드에 최근 20건만 제공)' }),
      F('active', '사용', 'bool', { default: true, list: true }),
      F('keywords', '중요 키워드', 'tags', { help: '이 수집처 자료의 제목·본문에 포함되면 중요 후보로 표시합니다(공통 키워드에 추가).' }),
      F('targets', '주요 모니터링 대상', 'textarea', { wide: true }),
      F('automation', '자동화 검증 결과', 'select', { options: 'automationStates', default: '미확인', help: '실제 연결·수집·저장 테스트 결과. 검증되지 않은 곳은 자동화 완료로 표시하지 않습니다.' }),
      F('automationNote', '자동화 검증 내용', 'textarea', { wide: true, help: '확인한 제공 방식·수집 주소·이용정책(robots.txt·약관)·응답 구조와 테스트 결과, 자동화하지 못한 사유' }),
      F('memo', '메모', 'textarea', { wide: true }),
    ],
  },
  doc: {
    label: '자료실', prefix: 'DOC', titleKey: 'title', path: 'library',
    fields: [
      F('title', '자료명', 'text', { required: true, wide: true }),
      F('category', '자료 분류', 'select', { options: 'docCategories', list: true, filter: true }),
      F('version', '버전', 'text', { list: true, default: 'v1.0' }),
      F('isLatest', '최신본', 'bool', { list: true, default: true }),
      F('inUse', '사용 중', 'bool', { default: true, filter: true }),
      F('industries', '관련 업종', 'multi', { options: 'industries', filter: true }),
      F('tags', '태그', 'tags'),
      F('description', '설명', 'textarea', { wide: true }),
    ],
  },
  site: {
    label: '사업장', prefix: 'SITE', titleKey: 'name', path: 'sites',
    fields: [
      F('name', '사업장명', 'text', { required: true }),
      F('industry', '업종', 'select', { options: 'industries', list: true }),
      F('address', '소재지', 'text', { list: true }),
      F('memo', '메모', 'textarea', { wide: true }),
    ],
  },
  industry: {
    label: '업종 정보', prefix: 'IND', titleKey: 'industry', path: 'industry', hiddenType: true,
    fields: [
      F('industry', '업종', 'select', { options: 'industries', required: true }),
      F('overview', '업종 개요', 'textarea', { wide: true }),
      F('processes', '주요 생산공정', 'textarea', { wide: true }),
      F('hazards', '공정별 유해위험요인', 'textarea', { wide: true, rows: 8 }),
      F('equipment', '주요 기계·기구 및 설비', 'textarea', { wide: true }),
      F('laws', '주요 적용 법령', 'textarea', { wide: true }),
      F('measures', '위험성 감소대책', 'textarea', { wide: true, rows: 8 }),
      F('sop', '안전작업절차', 'textarea', { wide: true }),
      F('techRefs', '안전보건 기술자료·위험성평가 참고자료', 'textarea', { wide: true }),
    ],
  },
  inbox: {
    label: '자동 정보 수집함', prefix: 'INB', titleKey: 'title', path: 'inbox', hiddenType: true,
    fields: [
      F('title', '제목', 'text', { required: true, wide: true }),
      F('sourceId', '수집처', 'ref', { refType: 'source', list: true }),
      F('sourceOrg', '출처 기관', 'text'),
      F('category', '정보 유형', 'select', { options: 'inboxCategories', list: true, filter: true }),
      F('url', '원문 URL', 'url'),
      F('publishedAt', '게시일', 'date', { list: true }),
      F('modifiedAt', '수정일', 'date'),
      F('collectedAt', '수집일', 'date'),
      F('promulgatedAt', '공포일', 'date'),
      F('effectiveAt', '시행일', 'date'),
      F('occurredAt', '사고 발생일', 'date'),
      F('summary', '원문 주요 내용', 'textarea', { wide: true }),
      F('attachments', '첨부자료 링크', 'textarea', { wide: true }),
      F('industries', '관련 업종', 'multi', { options: 'industries', filter: true }),
      F('workAreas', '관련 업무', 'multi', { options: 'workAreas' }),
      F('priority', '중요도', 'select', { options: 'priority', filter: true }),
      F('tags', '태그', 'tags'),
      F('matchedKeywords', '일치 키워드', 'tags'),
      F('relevance', '산업안전보건 관련성', 'select', { options: 'relevance', filter: true, default: '미분류' }),
      F('status', '검토상태', 'select', { options: 'inboxStatus', list: true, default: '검토 대기' }),
      F('aiStatus', 'AI 분석', 'select', { options: 'aiQueueStatus', default: '미대상' }),
      F('important', '중요 후보', 'bool', { list: true }),
      F('changed', '변경 감지', 'bool'),
      F('favorite', '즐겨찾기', 'bool'),
      F('memo', '검토 메모', 'textarea', { wide: true }),
    ],
  },
  ai: {
    label: 'AI 분석 결과', prefix: 'AI', titleKey: 'title', path: 'ai', hiddenType: true,
    fields: [
      F('title', '분석명', 'text', { required: true }),
      F('task', '분석 유형', 'text'),
      F('targetId', '대상 자료', 'number'),
      F('output', '분석 결과(편집 가능)', 'textarea', { wide: true, rows: 14 }),
      F('status', '상태', 'select', { options: 'aiStatus', default: '검토 대기' }),
      F('model', '모델', 'text'),
      F('basis', '근거 자료', 'textarea', { wide: true }),
    ],
  },
};

export const RECORD_TYPES = Object.keys(ENTITIES);

export function fieldOf(type, key) {
  return ENTITIES[type]?.fields.find((f) => f.key === key);
}

export function titleOf(rec) {
  if (!rec) return '';
  const e = ENTITIES[rec.type];
  return rec.data?.[e?.titleKey || 'title'] || rec.data?.title || rec.code || '';
}

// 체크리스트 완료율: '해당 없음' 항목은 분모에서 제외
export function checklistRate(items = []) {
  const valid = items.filter((i) => i.result !== '해당 없음');
  if (!valid.length) return null;
  const done = valid.filter((i) => i.done).length;
  return Math.round((done / valid.length) * 100);
}

// 업무 진행률: 세부 업무가 있으면 자동 계산, 완료 상태이면 100
export function taskProgress(d = {}) {
  if (d.status === '완료') return 100;
  const st = d.subtasks || [];
  if (st.length) return Math.round((st.filter((s) => s.done).length / st.length) * 100);
  return Number(d.progress) || 0;
}

// 한국 표준시 기준 날짜 유틸
export function kstToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
}
export function kstDateOf(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(iso));
}
export function daysBetween(a, b) {
  // a, b: YYYY-MM-DD → b - a (일)
  const da = Date.UTC(...a.split('-').map((n, i) => (i === 1 ? n - 1 : +n)));
  const db = Date.UTC(...b.split('-').map((n, i) => (i === 1 ? n - 1 : +n)));
  return Math.round((db - da) / 86400000);
}
export function isOverdue(rec, today = kstToday()) {
  if (rec.type !== 'task') return false;
  const d = rec.data;
  return !!d.dueAt && d.status !== '완료' && d.status !== '보류' && d.dueAt < today;
}

// 데이터 정규화: 스키마 기준으로 허용된 키만 남기고 타입을 맞춘다.
export function sanitize(type, data = {}) {
  const ent = ENTITIES[type];
  if (!ent) throw new Error('알 수 없는 데이터 유형');
  const out = {};
  for (const f of ent.fields) {
    let v = data[f.key];
    if (v === undefined) continue;
    switch (f.type) {
      case 'multi': case 'tags': case 'taxonomy':
        v = Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : String(v || '').split(/[,;]/).map((s) => s.trim()).filter(Boolean);
        v = [...new Set(v)];
        break;
      case 'bool': v = v === true || v === 'true' || v === 1 || v === '1' || v === 'Y' || v === '예'; break;
      case 'number': case 'ref': v = v === '' || v === null ? null : Number(v); if (Number.isNaN(v)) v = null; break;
      case 'user': v = v === '' || v === null || v === undefined ? null : String(v).slice(0, 128); break;
      case 'date': v = v ? String(v).slice(0, 10) : ''; if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) v = ''; break;
      case 'subtasks': v = Array.isArray(v) ? v.map((s) => ({ text: String(s.text || '').slice(0, 500), done: !!s.done })).filter((s) => s.text) : []; break;
      case 'checkitems': v = Array.isArray(v) ? v.map(cleanCheckItem) : []; break;
      default: v = v === null ? '' : String(v);
    }
    out[f.key] = v;
  }
  return out;
}

function cleanCheckItem(i = {}) {
  const s = (x) => (x == null ? '' : String(x));
  return {
    id: s(i.id) || Math.random().toString(36).slice(2, 10),
    name: s(i.name), criteria: s(i.criteria), basis: s(i.basis), refs: s(i.refs),
    result: OPT.checkResult.includes(i.result) ? i.result : '미확인',
    evidence: s(i.evidence), fix: s(i.fix), done: !!i.done,
    checkedAt: /^\d{4}-\d{2}-\d{2}$/.test(i.checkedAt || '') ? i.checkedAt : '',
    memo: s(i.memo), reviewFlag: !!i.reviewFlag,
  };
}

export function validate(type, data) {
  const errors = [];
  for (const f of ENTITIES[type].fields) {
    if (f.required) {
      const v = data[f.key];
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) errors.push(`${f.label}은(는) 필수 입력 항목입니다.`);
    }
  }
  return errors;
}

// 사이드바 메뉴 정의 (클라이언트 라우팅과 공유)
export const MENU = [
  { no: '01', label: '통합 대시보드', path: '/', children: [{ label: '통합 대시보드', path: '/' }, { label: '중요 정보 브리핑', path: '/briefing' }] },
  {
    no: '02', label: '산업안전보건 정보 모니터링', path: '/info', children: [
      { label: '전체 정보', path: '/info' },
      ...OPT.infoTypes.map((t) => ({ label: t === '위험성평가' ? '위험성평가 관련 정보' : t, path: t === '중대재해 및 산업재해 사례' ? '/incidents' : `/info?infoTypes=${encodeURIComponent(t)}` })),
      { label: '자동 정보 수집함', path: '/inbox' },
    ],
  },
  {
    no: '03', label: '위험성평가', path: '/ra', children: [
      ...OPT.raSections.map((s) => ({ label: s, path: `/ra?section=${encodeURIComponent(s)}` })),
      { label: '인정·재인정심사 관리', path: '/certs' },
      { label: '재인정심사 대비 체크리스트', path: '/checklists?ctype=' + encodeURIComponent('우수사업장 재인정심사 대비') },
    ],
  },
  { no: '04', label: '업종별 안전보건 정보', path: '/industry/레미콘', children: OPT.industries.map((i) => ({ label: i === '공통' ? '공통 산업안전보건' : i, path: `/industry/${i}` })) },
  {
    no: '05', label: '법령·제도 변경사항 분석', path: '/changes', children: [
      { label: '변경사항 목록', path: '/changes' },
      { label: '개정 전후 비교', path: '/changes/compare' },
      { label: '시행 예정 사항', path: '/changes?view=upcoming' },
      { label: '사내 적용 검토', path: '/changes?view=review' },
      { label: '대응 필요 사항', path: '/changes?view=response' },
      { label: '법령·지침 마스터', path: '/laws' },
    ],
  },
  {
    no: '06', label: '안전보건 콘텐츠 제작', path: '/contents', children: [
      { label: '콘텐츠 제작 주제', path: '/contents?status=' + encodeURIComponent('주제 발굴') },
      ...OPT.contentTypes.map((t) => ({ label: t, path: `/contents?contentType=${encodeURIComponent(t)}` })),
      { label: '정기교육 연간계획', path: '/contents/plan' },
    ],
  },
  { no: '07', label: '업무 및 후속조치 관리', path: '/tasks' },
  { no: '08', label: '안전보건 캘린더', path: '/calendar' },
  { no: '09', label: '체크리스트', path: '/checklists' },
  { no: '10', label: '월간 업무 보고서', path: '/reports' },
  { no: '11', label: '자료실', path: '/library' },
  { no: '12', label: '정보 수집처 관리', path: '/sources' },
  { no: '13', label: '환경설정', path: '/settings' },
];
