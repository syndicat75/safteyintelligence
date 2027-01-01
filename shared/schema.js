// 공통 데이터 스키마 — 서버(검증·내보내기)와 클라이언트(폼·목록·필터)가 함께 사용한다.
// 새 항목을 추가하려면 ENTITIES의 fields 배열에 필드를 추가하면 폼·상세·목록·내보내기에 자동 반영된다.
import { RA_COLS } from './raSheet.js'; // 5-H 위험성평가 작업표 열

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
    '사고사례 만화', '사내 게시물', '교육영상 스토리보드', // 5.5-J
  ],
  contentStatus: ['주제 발굴', '제작 예정', '자료 수집 중', '기획 중', '제작 중', '검토 중', '수정 중', '제작 완료', '배포 완료', '보류'],
  contentNeedStatus: ['해당 없음', '제작 필요', '제작 과제 등록', '제작 완료'],
  taskTypes: [
    '법령 적용 검토', '사내 기준 개정', '안전보건 서식 개정', '위험성평가 반영', '재인정심사 준비',
    '사업장 안내', '교육자료 제작', '안전보건 콘텐츠 제작', '현장 적용 검토', '추가 정보 조사', '지속 모니터링',
  ],
  // 5-B 검토 요청·재검토 추가, 5.5-G 검토 예정·보완 필요·승인 대기·해당 없음 추가(기존 값 유지 — 후속관리 화면은 미착수=신규, 검토 중=승인 대기로 묶고 '기한 초과'는 날짜로 계산)
  actionStates: ['신규', '현장 확인 필요', '검토 중', '개선 요청', '조치 예정', '조치 진행', '완료 확인 요청', '보완 필요', '완료', '해당 없음'], // 7-M 현장점검 개선조치(shared/inspect4.js ACTION_STORED와 같음, '기한 초과'는 날짜로 계산)
  taskStatus: ['미착수', '검토 예정', '진행 중', '검토 요청', '보완 필요', '검토 중', '승인 대기', '재검토', '완료', '보류', '해당 없음'],
  lawKinds: ['법률', '시행령', '시행규칙', '고시', '훈령·예규', '지침', 'KOSHA GUIDE', '행정해석', '기타'],
  changeTypes: ['제정', '일부개정', '전부개정', '타법개정', '폐지', '고시·지침 개정', '기타'],
  accidentTypes: ['떨어짐', '끼임', '부딪힘', '깔림·뒤집힘', '맞음', '무너짐', '화재', '폭발', '질식', '감전', '넘어짐', '절단·베임', '이상온도 접촉', '기타', '미확인'],
  causeStatus: ['확정', '추정', '조사 중', '미확인'],
  incidentOrigins: ['외부 수집·공개 사례', '당사 내부 사고'], // 8-H(비워 두면 외부 사례로 본다)
  // 7-O 아차사고·양호사례(현장점검 연계). 확정은 본사 담당자
  nearmissStates: ['접수(검토 전)', '담당자 확인', '해당 없음'],
  goodcaseStates: ['후보(검토 전)', '확정 우수사례', '해당 없음'],
  goodCategories: ['안전통로 구분', '방호장치 설치상태', '정리정돈', '안전표지', '접근통제', '작업환경 개선', '근로자 참여활동', '위험요인 개선사례'],
  applicability: ['검토 필요', '높음', '보통', '낮음'],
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
  checkResult: ['미확인', '적합', '일부 적합', '부적합', '해당 없음'],
  checklistTypes: [
    '신규 법령 적용 검토', '위험성평가 지침 개정 반영', '정기위험성평가 준비', '수시위험성평가 검토',
    '우수사업장 인정심사 대비', '우수사업장 재인정심사 대비', '안전보건교육 자료 검토',
    '월간 안전보건 정보 모니터링', '콘텐츠 제작 및 배포', '기타',
  ],
  eventKinds: [
    '법령 공포일', '법령 시행일', '신규 제도 적용일', '정기위험성평가', '수시위험성평가', '인정·재인정심사',
    '인정 유효기간 만료', '후속조치 완료 예정', '콘텐츠 제작', '정기교육 자료 제작', '월간 보고서 작성', '기타 안전보건 일정',
    '안전보건교육', '안전검사', '사업장 점검', '업무보고', '개인 일정', // 4.5-M 추가(기존 값 유지)
  ],
  eventRepeats: ['반복 안 함', '매주', '매월', '분기', '매년'],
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
  lawStatus: ['입법예고', '행정예고', '공포(시행 예정)', '일부 시행(시행 예정 조문 있음)', '시행 중', '연혁(이전 버전)', '폐지', '확인 필요'],
  docCategories: [
    '법령 및 고시 원문', '위험성평가 안내서', '안전보건 기술지침', '위험성평가 양식', '인정·재인정심사 참고자료',
    '업종별 안전보건정보', '안전보건교육 자료', '산업재해 사례집', '사내 업무 참고자료', '안전보건 콘텐츠 결과물',
  ],
  inboxStatus: ['검토 대기', '검토 완료', '정식 등록', '제외'],
  oblStatus: ['적용 여부 검토 필요', '자료 확인 필요', '적용 대상', '해당 없음', '이행 예정', '진행 중', '이행 확인 요청', '이행 확인 완료', '재검토 필요'], // 5-F
  raMethods: ['빈도·강도법', '3단계 판단법', '체크리스트법', '사용자 정의'], // 5-H
  raKinds: ['정기 위험성평가', '수시 위험성평가', '비정형작업', '유지보수작업', '설비 변경작업', '외주공사', '도급 및 협력업체 작업', '사고 발생 후 재검토', '폭염 및 한랭작업', '화학물질 취급작업'], // 5.5-H (shared/raSheet.js RA_KINDS와 같음)
  oblOrigin: ['담당자 등록', '법령 변경에서 초안'],
  oblCycle: ['1회', '수시', '매월', '분기', '반기', '매년', '기타'],
  trackStatus: ['신규', '확인 중', '대응 필요', '대응 중', '후속 확인', '종결', '관련 없음'], // 5-E 모니터링 추적
  aiStatus: ['검토 대기', '확정', '폐기'],
  // ───── 2단계: 당사 안전보건 기준정보 ─────
  siteIndustries: ['레미콘', '석산', '아스콘', '본사', '기타'],
  siteKinds: ['생산 사업장(공장)', '채석 사업장', '본사·지사', '출하·영업소', '기타'],
  siteOpStatus: ['운영 중', '일시 중지', '비활성(폐쇄·매각 등)'],
  certState: ['인정 사업장', '인정 준비 중', '미인정', '확인 필요'],
  hazardCategories: ['사고성 위험', '건강장해 요인', '작업·관리 요인'],
  contractorEval: ['적격', '조건부 적격', '부적격', '미평가'],
  deptRoles: ['본사 안전보건 총괄', '사업장 안전보건', '생산·운영', '설비·정비', '구매·계약', '인사·교육', '기타'],
  regDocKinds: [
    '안전보건관리규정', '위험성평가 실시규정', '정기위험성평가 양식', '수시위험성평가 양식', '근로자 참여기록', '작업계획서', '작업절차서',
    '안전보건교육자료', '도급사업 안전보건관리 절차', '협력업체 관리기준', '안전점검표', '법정 선임 및 조직', '법정검사 및 측정',
    '안전보건 예산', '보호구 지급기준', '비상조치계획', '위험성평가 인정·재인정 준비사항', '기타 관리문서',
  ],
  regDocStatus: ['사용 중', '개정 중', '폐지'],
  docSecurity: ['일반', '사내 한정', '민감(AI 전송 안 함)'],
  docImpactStatus: ['분석 대기', '텍스트 추출 필요', '관련 내용 없음(후보)', '일부 변경 검토', '개정 필요 후보', '사내 강화기준 유지', '담당자 확인 완료', '개정 반영 완료'],
  docJudgement: ['일치(조치 불필요 후보)', '수정 필요 후보', '누락 후보', '사내 강화기준(유지)', '판단 불가'],
  docDecision: ['', '반영', '반영 안 함', '추가 확인'],
  docDraftKinds: ['신구조문 대비표', '개정 사유서', '개정안', '검토요청서', '사업장 안내문', '요약본', '교육 반영사항'],
  docReviewKinds: ['위험성평가서', '위험성평가 개요', '안전보건관리규정', '안전보건교육 PPT', '점검 체크리스트', '업무보고서', '실시계획서', '근로자 참여기록표', '인정심사 준비서류', '안전보건 홍보물', '교육영상 자막', '기타'],
  docReviewStatus: ['검토 전', '검토 결과 확인 중', '수정본 생성', '검토 완료'],
  docDraftStatus: ['초안(검토 전)', '검토 중', '승인', '반려', '폐기'],
  eduLevels: ['기초', '일반', '심화'], // 5.5-I 교육자료 난이도(교육 대상에 따라 자동, 바꿀 수 있음)
  pptTargets: ['근로자 정기교육', '관리감독자 정기교육', '채용 시 교육', '작업내용 변경 시 교육', '특별교육(유해·위험작업)', 'TBM(작업 전 안전점검회의)', '협력업체 근로자 교육', '외국인 근로자 교육', '장비 운전원 교육', '사무직 근로자 교육', '경영진·관리자 보고형 교육', '안전보건 담당자 직무교육'],
  pptStatus: ['초안(검토 전)', '검토 중', '검토 완료', '자료실 등록', '폐기'],
  pptRatios: ['16:9', '4:3'],
  pptDesigns: ['화이트 기본', '네이비 강조', '블루 라인'],
  creativeKinds: ['포스터', '카드뉴스', '웹툰', 'TBM 자료', '홈페이지 게시글', '사내 게시물', '전자책', '교육영상 스토리보드'],
  creativeStatus: ['초안(검토 전)', '검토 중', '검토 완료', '자료실 등록', '폐기'],
  execKinds: ['월간 업무보고', '주간 업무보고', '분기 업무보고', '반기 업무보고', '연간 업무보고', '법령 개정 대응 보고', '재해사례 동향 보고', '위험성평가·인정심사 현황 보고', '사업장 이행 현황 보고', '교육·홍보 실적 보고', '법규 이행 현황 보고', '수시 보고(특정 주제)', '일일 업무보고', '중대재해 특별보고', '업무 추진현황 보고', '경영진 1페이지 요약'],
  execStatus: ['작성 중', '검토 중', '검토 완료', '확정'], // 4.5-K '검토 중' 추가(기존 값 유지). 개정은 새 판(version·prevId)으로 표시
  legalItems: [
    '안전보건관리책임자', '안전관리자', '보건관리자', '안전보건관리담당자', '산업안전보건위원회', '안전보건관리규정', '위험성평가',
    '정기 안전보건교육', '특별안전보건교육', '안전검사', '작업환경측정', '특수건강진단', '근골격계 유해요인조사', '밀폐공간 작업 프로그램',
    '공정안전관리(PSM)', '유해·위험방지계획서', '도급사업 안전보건관리', '물질안전보건자료(MSDS)', '기타 법정관리 사항',
  ],
  legalStatus: ['해당', '일부 해당', '비해당', '확인 필요', '미등록'],
  // ───── 2단계: 당사 영향 분석 ─────
  impactRelevance: ['매우 높음', '높음', '보통', '낮음', '관련 없음', '판단 불가'],
  impactLevel: ['매우 큼', '큼', '보통', '경미', '영향 없음', '확인 필요'],
  impactUrgency: ['즉시 확인', '7일 이내 검토', '30일 이내 검토', '시행일 전 검토', '일반 검토', '참고자료'],
  impactApplicability: ['적용 가능성 높음', '일부 적용 가능', '적용 가능성 낮음', '해당 없음', '확인 필요'],
  impactStatus: ['미분석', '분석 대기', '분석 중', '완료', '실패', '재분석 필요'],
  impactReview: ['검토 대기', '검토 중', '검토 완료', '재검토 필요'],
  docImpact: ['변경 필요', '일부 변경 검토', '영향 없음', '추가 확인 필요', '관련 문서 미등록'],
  holdState: ['보유', '미보유(확인됨)', '보유 여부 확인 필요'],
  lawWorkflow: ['AI 분석 완료', '본사 담당자 검토', '적용 여부 결정', '대상 사업장 선정', '후속조치 등록', '사업장 조치결과 확인', '본사 검증', '최종 완료'],
  finalDecision: ['적용', '일부 적용', '미적용', '보류(추가 확인)'],
  // ───── 2단계: 사업장별 업무 ─────
  // 8-L 업무지시 유형(선택 입력 — 비워 두면 기존 업무와 같음)
  orderKinds: ['전체 사업장 공통업무', '업종별 공통업무', '특정 사업장 업무', '담당자 개인업무', '긴급 확인업무', '자료제출 요청', '개선조치 요청', '교육실시 요청', '특별점검 요청', '기타 업무'],
  workKinds: ['법령 개정 대응', '사내 규정 변경', '위험성평가 검토', '수시위험성평가 검토', '특별 안전점검', '설비 개선', '안전보건교육', '협력업체 관리', '감독 대비', '인정·재인정 심사 준비', '자료 제출', '기타'],
  workFlow: ['초안', '조치 요청', '접수', '조치 진행 중', '조치결과 제출', '본사 검토 중', '보완 요청', '최종 완료', '해당 없음 검토', '해당 없음 승인', '취소'],
  urgency: ['즉시', '7일 이내', '30일 이내', '일반'],
  // ───── 3단계: 위험성평가 인정·재인정 심사관리 ─────
  certKinds: ['최초 인정', '재인정', '사후관리', '기타'],
  certStatus: ['인정 준비', '인정 유지', '재인정 준비', '신청 완료', '심사 예정', '심사 진행', '보완 진행', '결과 대기', '인정 완료', '미인정', '유효기간 만료', '확인 필요'],
  certYesNo: ['인정 사업장', '미인정', '확인 필요'],
  certResult: ['결과 대기', '인정', '조건부(보완 후 인정)', '미인정', '확인 필요'],
  improveDone: ['해당 없음', '개선 진행 중', '개선 완료', '확인 필요'],
  certAlertDays: ['180', '120', '90', '60', '30', '14', '7', '3', '1'],
  critKinds: ['사업장 위험성평가에 관한 지침', '위험성평가 인정 운영기준', '위험성평가 인정심사표', '재인정 심사기준', '공단 공식 안내자료', 'KRAS 공지사항', '고시·매뉴얼', '공식 질의회시', '기타'],
  critStatus: ['공식 확인 필요', '공식 확인 완료', '폐지·대체됨'],
  critAppliesTo: ['최초 인정', '재인정', '최초 인정·재인정 공통', '사후관리', '확인 필요'],
  mockAiStatus: ['충족 근거 확인', '일부 충족', '미흡 가능성', '증빙 부족', '확인 불가', '해당 여부 검토 필요'],
  mockMet: ['미평가', '충족', '일부 충족', '미충족', '해당 없음'],
  improveStatus: ['해당 없음', '개선 필요', '개선 중', '개선 완료'],
  mockState: ['작성 중', '평가 완료', '개선 진행', '종료'],
  certDocTypes: [
    '위험성평가 실시규정', '위험성평가 실시계획서', '정기위험성평가서', '수시위험성평가서', '수시위험성평가 관리대장', '근로자 참여자 명단',
    '근로자 참여기록표', '근로자대표 참여기록 및 확인서', '위험성 판단기준 검토자료', '감소대책 수립 및 실행자료', '개선 전후 사진', '개선조치 완료 확인서',
    '위험성평가 결과 공유자료', '안전보건교육 실시자료', 'TBM 실시자료', '협력업체 위험성평가 자료', '도급 관련 협의자료', '기타 심사 관련 증빙자료',
  ],
  certDocClass: ['법령상 의무자료', '공식 심사기준 확인자료', '사내 관리자료', '권장 보완자료', '적용 여부 확인 필요'],
  certDocStatus: ['미등록', '등록 완료', '최신성 확인 필요', '내용 보완 필요', '검토 완료', '해당 없음', '기준 확인 필요'],
};

// 업종별 기본 공정·설비 목록(선택 가능한 기준 목록 — 실제 사업장 보유 여부와 무관). 관리자가 추가·수정·비활성화할 수 있다.
export const BASE_MASTERS = {
  process: {
    레미콘: ['골재 반입', '골재 저장', '골재 이송', '원재료 계량', '원재료 혼합', '레미콘 생산', '제품 출하', '믹서트럭 운행 및 대기', '믹서트럭 승하차', '믹서트럭 세척', '설비 점검 및 정비', '혼합기 내부 청소', '폐수 및 슬러지 처리'],
    석산: ['천공', '발파', '원석 채취', '굴착', '상차', '운반', '투입', '파쇄', '선별', '골재 이송', '골재 적치', '설비 정비', '사면 관리'],
    아스콘: ['골재 반입 및 저장', '골재 이송', '골재 가열 및 건조', '골재 선별', '원재료 계량', '혼합', '아스팔트 저장', '제품 출하', '설비 정비', '화기작업'],
  },
  equipment: {
    레미콘: ['배처플랜트(B/P)', '골재 호퍼', '벨트컨베이어', '스크루컨베이어', '계량설비', '혼합기', '시멘트 사일로', '집진설비', '공기압축기', '믹서트럭', '로더', '폐수처리설비', '승강설비', '작업발판 및 안전난간'],
    석산: ['천공기', '굴착기', '덤프트럭', '로더', '조크러셔', '콘크러셔', '임팩트크러셔', '진동스크린', '호퍼', '컨베이어', '급광설비', '집진설비', '세륜시설'],
    아스콘: ['아스콘 플랜트', '콜드빈', '컨베이어', '건조드럼', '버너', '핫빈', '혼합기', '아스팔트 저장탱크', '열매체 보일러', '집진설비', '배관 및 펌프', '로더', '덤프트럭'],
  },
  hazard: ['떨어짐', '끼임', '부딪힘', '맞음', '깔림·뒤집힘', '무너짐', '넘어짐', '감전', '화재', '폭발', '질식', '화상', '중독', '소음', '분진', '진동', '근골격계 부담', '온열질환', '한랭질환', '비정형작업', '도급작업', '정비작업', '밀폐공간 작업', '위험에너지 차단 미흡'],
};
// 서버 연관성 비교용 동의어(원문 표기 차이 보정). 관리자는 각 기준정보의 '매칭 키워드'로 추가할 수 있다.
export const MASTER_ALIASES = {
  '벨트컨베이어': ['벨트컨베이어', '벨트 컨베이어', '컨베이어벨트', '컨베이어 벨트', '컨베이어'],
  '스크루컨베이어': ['스크루컨베이어', '스크류컨베이어', '스크루 컨베이어', '스크류 컨베이어'],
  '컨베이어': ['컨베이어', '콘베이어', '벨트컨베이어', '컨베이어벨트'],
  '배처플랜트(B/P)': ['배처플랜트', '배치플랜트', 'B/P', '배칭플랜트'],
  '혼합기': ['혼합기', '믹서', '믹싱', '믹서기'],
  '믹서트럭': ['믹서트럭', '레미콘 트럭', '레미콘트럭', '콘크리트 믹서 트럭', '애지테이터'],
  '시멘트 사일로': ['사일로', '시멘트 사일로'],
  '골재 호퍼': ['호퍼', '골재 호퍼'],
  '호퍼': ['호퍼'],
  '로더': ['로더', '페이로더', '휠로더'],
  '굴착기': ['굴착기', '굴삭기', '포크레인', '백호'],
  '덤프트럭': ['덤프트럭', '덤프 트럭', '덤프'],
  '조크러셔': ['조크러셔', '조 크러셔', '크러셔', '쇄석기', '파쇄기'],
  '콘크러셔': ['콘크러셔', '콘 크러셔', '크러셔', '파쇄기'],
  '임팩트크러셔': ['임팩트크러셔', '임팩트 크러셔', '크러셔', '파쇄기'],
  '진동스크린': ['진동스크린', '스크린', '선별기'],
  '천공기': ['천공기', '드릴', '크롤러드릴'],
  '집진설비': ['집진기', '집진설비', '백필터'],
  '공기압축기': ['공기압축기', '컴프레서', '압축기'],
  '건조드럼': ['건조드럼', '드라이어', '건조기'],
  '버너': ['버너'],
  '아스팔트 저장탱크': ['아스팔트 탱크', '저장탱크', '아스팔트 저장탱크'],
  '열매체 보일러': ['열매체 보일러', '보일러', '열매유'],
  '작업발판 및 안전난간': ['작업발판', '안전난간', '난간'],
  '승강설비': ['승강기', '리프트', '승강설비'],
  '폐수처리설비': ['폐수처리', '침전조', '슬러지'],
  '세륜시설': ['세륜'],
  '아스콘 플랜트': ['아스콘 플랜트', '아스팔트 플랜트', '아스콘플랜트'],
  '끼임': ['끼임', '협착', '말려', '감김'],
  '떨어짐': ['떨어짐', '추락'],
  '깔림·뒤집힘': ['깔림', '뒤집힘', '전도', '전복'],
  '맞음': ['맞음', '낙하', '비래'],
  '부딪힘': ['부딪힘', '충돌', '치임'],
  '무너짐': ['무너짐', '붕괴', '토사'],
  '넘어짐': ['넘어짐', '미끄러'],
  '질식': ['질식', '산소결핍', '밀폐공간'],
  '밀폐공간 작업': ['밀폐공간', '산소결핍', '사일로 내부', '탱크 내부'],
  '정비작업': ['정비', '수리', '보수', '점검 중', '청소 중'],
  '위험에너지 차단 미흡': ['운전 정지', '전원 차단', '잠금', 'LOTO', '오조작', '불시 가동', '기동'],
  '비정형작업': ['비정형', '이물질 제거', '청소 중', '막힘'],
  '도급작업': ['도급', '하청', '협력업체', '수급인'],
  '화상': ['화상', '고온'],
  '분진': ['분진', '먼지', '진폐'],
  '온열질환': ['온열', '폭염', '열사병'],
  '한랭질환': ['한랭', '동상', '한파'],
  '근골격계 부담': ['근골격계'],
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
// 표 형태(rows) 필드의 열 정의: [key, 타입('text'|'number'|'bool'|'date'|'list'), 선택지(OPT 키)]
export const CRIT_COLS = [['id', 'text'], ['no', 'text'], ['area', 'text'], ['item', 'text'], ['criteria', 'text'], ['points', 'number'], ['required', 'bool'], ['evidence', 'text'], ['method', 'text'], ['note', 'text']];
export const MOCK_COLS = [
  ['id', 'text'], ['critItemId', 'text'], ['no', 'text'], ['area', 'text'], ['item', 'text'], ['criteria', 'text'], ['points', 'number'], ['required', 'bool'],
  ['selfScore', 'number'], ['scoreReason', 'text'], ['aiStatus', 'text'], ['aiOpinion', 'text'], ['aiScore', 'number'], ['met', 'text'], ['missingEvidence', 'text'], ['recommend', 'text'],
  ['owner', 'text'], ['dueAt', 'date'], ['improveStatus', 'text'], ['taskId', 'number'], ['fileIds', 'list'], ['docIds', 'list'],
];

export const DOC_VER_COLS = [['fileId', 'number'], ['version', 'text'], ['revisedAt', 'date'], ['note', 'text'], ['by', 'text'], ['at', 'text']];
export const DIMP_COLS = [['id', 'text'], ['loc', 'text'], ['docText', 'text'], ['lawArticle', 'text'], ['lawBefore', 'text'], ['lawAfter', 'text'], ['judgement', 'text'], ['obligation', 'text'], ['stricter', 'bool'], ['suggestion', 'text'], ['basis', 'text'], ['needsCheck', 'text'], ['ai', 'bool'], ['decision', 'text']];
export const COMP_COLS = [['id', 'text'], ['gubun', 'text'], ['current', 'text'], ['proposed', 'text'], ['reason', 'text'], ['law', 'text'], ['effectiveAt', 'text'], ['opinion', 'text']];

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
      F('track', '모니터링 상태', 'select', { options: 'trackStatus', group: '검토정보', filter: true }), // 5-E
      F('trackNote', '후속 확인 메모', 'textarea', { group: '검토정보', wide: true }),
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
      F('articleEffective', '조문별 시행일', 'textarea', { group: '일정', wide: true, help: '조문마다 시행일이 다르면 "제00조: 2027-01-01"처럼 원문 부칙 기준으로 입력' }),
      F('transition', '경과조치 및 특례', 'textarea', { group: '일정', wide: true }),
      F('target', '적용 대상', 'textarea', { group: '내용', wide: true }),
      F('before', '개정 전 내용', 'textarea', { group: '내용', wide: true, rows: 8 }),
      F('after', '개정 후 내용', 'textarea', { group: '내용', wide: true, rows: 8 }),
      F('annexChanges', '부칙·별표·별지 서식 변경', 'textarea', { group: '내용', wide: true }),
      F('compareNote', '비교 불가 사유', 'text', { group: '내용', wide: true, help: '개정 전후 원문을 확보하지 못한 경우 사유' }),
      F('keyChanges', '주요 변경사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('articleCompare', '조문별 개정 전후 비교(AI 정리)', 'textarea', { group: '분석', wide: true, tab: 'analysis', rows: 8 }),
      F('obligations', '법적 의무사항(원문 근거)', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('recommendations', '권고·참고사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('workerItems', '근로자 관련 사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('prepNeeds', '준비 필요사항', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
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
      F('targetSites', '적용 대상 사업장', 'sites', { group: '적용 검토', wide: true }),
      F('reviewOpinion', '담당자 검토 의견', 'textarea', { group: '적용 검토', wide: true }),
      F('finalDecision', '최종 적용 결정', 'select', { options: 'finalDecision', group: '적용 검토', filter: true, list: true }),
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
      F('occurredMonth', '발생 연·월(일자 미상)', 'text', { group: '기본정보', help: '원문에 연·월만 있을 때(YYYY-MM). 일자를 추정해 넣지 않습니다.' }),
      F('disclosedAt', '자료 게시일', 'date', { group: '기본정보' }),
      F('place', '발생 장소', 'text', { group: '기본정보' }),
      F('origin', '사례 구분', 'select', { options: 'incidentOrigins', group: '기본정보', filter: true, help: '당사에서 발생한 사고만 "당사 내부 사고"로 고릅니다. 비워 두면 외부 수집·공개 사례로 집계합니다(8단계 산업재해 분석).' }),
      F('parentIncident', '동일 사고 선행 자료', 'ref', { refType: 'incident', group: '기본정보', help: '같은 사고의 이전 보도·자료가 있으면 연결(후속 자료 이력으로 표시)' }),
      F('accidentType', '재해 유형', 'select', { options: 'accidentTypes', group: '기본정보', list: true, filter: true }),
      F('accidentTypeHint', '재해 유형 후보(원문 표현)', 'text', { group: '기본정보', help: '원문에 여러 유형 표현이 있어 자동으로 정하지 않은 경우의 후보입니다. 담당자가 재해 유형을 선택하세요.' }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', filter: true, default: '일반' }),
      F('industries', '발생 업종', 'multi', { options: 'industries', group: '분류', list: true, filter: true }),
      F('industryText', '발생 업종(원문 표기)', 'text', { group: '분류' }),
      F('process', '발생 공정', 'text', { group: '분류', filter: true }),
      F('work', '발생 작업', 'text', { group: '분류' }),
      F('equipment', '관련 설비', 'taxonomy', { group: '분류', filter: true }),
      F('equipmentText', '관련 설비(원문 표기)', 'text', { group: '분류' }),
      F('agent', '기인물', 'text', { group: '분류' }),
      F('damage', '피해 규모', 'text', { group: '분류' }),
      F('overview', '재해 발생 개요', 'textarea', { group: '사고 내용', wide: true }),
      F('sequence', '사고 발생 경위', 'textarea', { group: '사고 내용', wide: true }),
      F('causeStatus', '원인 확정 여부', 'select', { options: 'causeStatus', group: '사고 내용', list: true, filter: true, default: '조사 중' }),
      F('directCause', '직접 원인', 'textarea', { group: '사고 내용', wide: true }),
      F('mgmtCause', '관리적 원인', 'textarea', { group: '사고 내용', wide: true }),
      F('estimatedCause', '추정 원인(공식 확인 전)', 'textarea', { group: '사고 내용', wide: true }),
      F('prevention', '예방대책(공식 발표)', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
      F('extraPrevention', '추가 예방대책 제안(검토 전)', 'textarea', { group: '분석', wide: true, tab: 'analysis' }),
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
      F('workKind', '업무 구분', 'select', { options: 'workKinds', group: '기본정보', filter: true }),
      F('orderKind', '업무지시 유형', 'select', { options: 'orderKinds', group: '기본정보', filter: true, help: '8-L 본사 업무지시(선택)' }),
      F('priority', '중요도', 'select', { options: 'priority', group: '기본정보', list: true, filter: true, default: '일반' }),
      F('urgency', '긴급도', 'select', { options: 'urgency', group: '기본정보', filter: true }),
      F('cause', '발생 근거(업무 발생 원인)', 'text', { group: '기본정보', wide: true, help: '법령 개정, 사고사례, 점검 지적 등 — 관리번호(예: 산업재해 사례 ACC-2026-0001)를 적으면 해당 자료와 자동 연결' }),
      F('foundAt', '최초 발굴일', 'date', { group: '기본정보', help: '비워 두면 등록일을 최초 발굴일로 봅니다' }),
      F('assignee', '업무 담당자', 'user', { group: '기본정보', list: true, filter: true }),
      F('reqDept', '요청부서', 'text', { group: '요청·담당' }),
      F('requester', '요청자', 'user', { group: '요청·담당' }),
      F('ownerDept', '담당부서', 'text', { group: '요청·담당' }),
      F('relatedLaw', '관련 법령', 'text', { group: '분류' }),
      F('incidentRefs', '관련 사고사례', 'mref', { refType: 'incident', group: '분류', help: '선택한 사고사례는 업무와 자동 연결됩니다' }),
      F('industries', '관련 업종', 'multi', { options: 'industries', group: '분류', filter: true }),
      F('site', '관련 사업장', 'site', { group: '분류', filter: true }),
      F('processes', '관련 공정', 'mref', { refType: 'process', group: '분류' }),
      F('equipmentRefs', '관련 설비', 'mref', { refType: 'equipment', group: '분류' }),
      F('parentTask', '공통 업무', 'ref', { refType: 'task', group: '분류', hidden: true }),
      F('requestedAt', '요청일', 'date', { group: '일정' }),
      F('startAt', '시작일', 'date', { group: '일정' }),
      F('dueAt', '완료 예정일', 'date', { group: '일정', list: true }),
      F('internalDue', '내부 준비기한', 'date', { group: '일정' }),
      F('legalDue', '법정기한', 'date', { group: '일정' }),
      F('doneAt', '실제 완료일', 'date', { group: '일정' }),
      F('flow', '이행 상태(본사·사업장)', 'select', { options: 'workFlow', group: '진행', list: true, filter: true, help: '사업장 배정 업무의 진행상태. 상태 변경은 업무 상세의 이행 절차 버튼으로 기록됩니다.' }),
      F('status', '진행상태', 'select', { options: 'taskStatus', group: '진행', list: true, filter: true, default: '미착수' }),
      F('details', '세부 조치내용', 'textarea', { group: '진행', wide: true }),
      F('needDocs', '제출 필요자료', 'textarea', { group: '진행', wide: true, help: '조치 전·후 사진, 증빙자료 등 — 첨부자료 탭에 등록' }),
      F('background', '업무배경', 'textarea', { group: '진행', wide: true, help: '업무를 요청하는 이유(8-L 업무지시)' }),
      F('submitForm', '제출양식', 'text', { group: '진행', wide: true, help: '예: 첨부 점검표 양식, 사진 2장 이상' }),
      F('mustCheck', '필수 확인사항', 'textarea', { group: '진행', wide: true }),
      F('planRef', '연간 업무계획 회차', 'text', { group: '계획', hidden: true }),
      F('progress', '진행률(%)', 'number', { group: '진행', min: 0, max: 100, list: true }),
      F('subtasks', '세부 업무 체크리스트', 'subtasks', { group: '진행', wide: true }),
      F('result', '조치결과', 'textarea', { group: '진행', wide: true }),
      F('reviewNote', '본사 검토 의견', 'textarea', { group: '본사 확인', wide: true }),
      F('finalBy', '최종 확인자', 'user', { group: '본사 확인' }),
      F('finalAt', '최종 확인일', 'date', { group: '본사 확인' }),
      // 5.5-G 완료 후 효과 확인(담당자 입력 — 시스템이 결과를 만들지 않음)
      F('followupAt', '후속 확인일(효과 확인)', 'date', { group: '본사 확인', help: '완료 후 조치 효과를 다시 확인할 날짜' }),
      F('followupResult', '효과 확인 결과', 'textarea', { group: '본사 확인', wide: true }),
      F('memo', '메모', 'textarea', { group: '진행', wide: true }),
      // 5-B 업무총괄센터용 필드(선택 입력, 비워 두면 표시만 생략)
      F('estHours', '예상 소요(시간)', 'number', { group: '계획', min: 0, max: 1000 }),
      F('procedure', '처리 절차', 'textarea', { group: '계획', wide: true, help: '한 줄에 한 단계' }),
      F('deliverable', '결과물', 'text', { group: '계획', wide: true, help: '예: 점검표, 교육 결과 보고서' }),
      F('repeat', '반복', 'select', { options: 'eventRepeats', group: '계획', default: '반복 안 함', help: '완료 후 다음 회차 업무를 만들 수 있습니다(자동 생성 아님)' }),
      F('repeatUntil', '반복 종료일', 'date', { group: '계획' }),
      // 7-M AI 현장점검 개선조치(현장점검 화면에서 등록 — 점검·사진·위험부위 참조)
      F('inspectNo', '지적사항 번호', 'text', { group: '현장점검 개선조치' }),
      F('actionState', '개선조치 처리상태', 'select', { options: 'actionStates', group: '현장점검 개선조치', filter: true, help: "'완료'·'보완 필요'·'해당 없음'은 본사 담당자가 확인합니다. 기한이 지나면 '기한 초과'로 표시됩니다." }),
      F('inspectId', '현장점검', 'text', { group: '현장점검 개선조치', hidden: true }),
      F('inspectPhoto', '원본 사진', 'text', { group: '현장점검 개선조치', hidden: true }),
      F('inspectHid', '위험부위', 'text', { group: '현장점검 개선조치', hidden: true }),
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
      // 5-H 위험성평가 작업표(선택): 방법·척도·사내 등급 기준·참여 기록·평가 행
      F('raKind', '평가 작업 유형', 'select', { options: 'raKinds', group: '평가표', filter: true }), // 5.5-H
      F('raMethod', '평가 방법', 'select', { options: 'raMethods', group: '평가표' }),
      F('freqMax', '빈도 척도 최대', 'number', { group: '평가표', min: 2, max: 10 }),
      F('sevMax', '강도 척도 최대', 'number', { group: '평가표', min: 2, max: 10 }),
      F('bands', '사내 위험성 등급 기준', 'text', { group: '평가표', wide: true, help: '예: 1-4:허용 가능, 5-9:개선 필요, 10-20:즉시 개선 — 사내 기준이 없으면 비워 두세요(등급 표시 안 함)' }),
      F('participants', '근로자 참여 기록', 'textarea', { group: '평가표', wide: true, help: '실제 참여한 근로자·일시·방법(시스템이 작성하지 않음)' }),
      F('evalDate', '평가일', 'date', { group: '평가표' }),
      // 5.5-H 평가결과 공유·관련 법령/기술지침·증빙 확인 기록(실제 한 것만 담당자가 작성 — 시스템·AI가 채우지 않음)
      F('shareMethod', '평가결과 공유 방법', 'textarea', { group: '평가표', wide: true, help: '실제 공유한 방법·일시·대상(예: TBM, 게시, 교육) — 담당자 작성' }),
      F('refs', '관련 법령·기술지침 확인', 'textarea', { group: '평가표', wide: true, help: '실제 확인한 법령·지침 이름(조문은 원문 확인 후 기재). 관련 자료를 연결해도 됩니다.' }),
      F('evidence', '증빙자료 확인', 'textarea', { group: '평가표', wide: true, help: '조치 완료를 확인한 증빙(사진·점검표 등)과 보관 위치 — 담당자 작성' }),
      F('sheetRows', '평가표 행', 'rows', { group: '평가표', wide: true, hidden: true, cols: RA_COLS }),
    ],
  },
  cert: {
    label: '인정·재인정심사', prefix: 'CRT', titleKey: 'title', path: 'certs',
    fields: [
      F('title', '심사 관리명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true, help: '업종·소재지는 사업장 기준정보에서 가져와 표시합니다.' }),
      F('owner', '담당자', 'text', { group: '기본정보', private: true }),
      F('kind', '심사 구분', 'select', { options: 'certKinds', group: '기본정보', list: true, filter: true }),
      F('status', '진행 상태', 'select', { options: 'certStatus', group: '기본정보', list: true, filter: true, default: '확인 필요' }),
      F('certified', '인정사업장 여부', 'select', { options: 'certYesNo', group: '인정 현황', filter: true, default: '확인 필요' }),
      F('firstCertAt', '최초 인정일', 'date', { group: '인정 현황' }),
      F('certifiedAt', '최근 인정일', 'date', { group: '인정 현황' }),
      F('certNo', '인정번호', 'text', { group: '인정 현황' }),
      F('validPeriod', '인정 유효기간', 'text', { group: '인정 현황', help: '공식 기준(인정서·운영기준)에 적힌 기간을 그대로 입력합니다. 시스템이 임의로 정하지 않습니다.' }),
      F('validUntil', '인정 만료일', 'date', { group: '인정 현황', list: true }),
      F('applyPlanAt', '신청 예정일', 'date', { group: '심사 일정' }),
      F('appliedAt', '신청일', 'date', { group: '심사 일정' }),
      F('auditAt', '심사 예정일', 'date', { group: '심사 일정', list: true }),
      F('auditedAt', '실제 심사일', 'date', { group: '심사 일정' }),
      F('auditOrg', '심사기관', 'text', { group: '심사 일정' }),
      F('nextPrepAt', '다음 심사 준비일', 'date', { group: '심사 일정' }),
      F('alertDays', '알림 기준(D-day)', 'multi', { options: 'certAlertDays', group: '심사 일정', help: '비워 두면 D-180·120·90·60·30·14·7·3·1 전체로 알립니다. 인정 만료일·심사 예정일 기준.' }),
      F('criteriaId', '적용 심사기준', 'ref', { refType: 'criteria', group: '심사 결과', help: '심사일에 적용되는 공식 기준을 담당자가 확인해 선택합니다.' }),
      F('result', '심사 결과', 'select', { options: 'certResult', group: '심사 결과', list: true, filter: true }),
      F('officialScore', '심사 점수(기관 통보)', 'text', { group: '심사 결과', help: '심사기관이 공식 통보한 결과만 입력합니다. 모의심사 점수와 구분됩니다.' }),
      F('auditOpinion', '심사 의견', 'textarea', { group: '심사 결과', wide: true }),
      F('improvements', '개선 요구사항', 'textarea', { group: '심사 결과', wide: true }),
      F('improveDone', '개선 완료 여부', 'select', { options: 'improveDone', group: '심사 결과' }),
      F('checklistId', '대비 체크리스트', 'ref', { refType: 'checklist', group: '준비', wide: true }),
      F('prevFindings', '기존 심사 지적사항', 'textarea', { group: '준비', wide: true }),
      F('qna', '예상 질의 및 답변', 'textarea', { group: '준비', wide: true, rows: 6 }),
      F('memo', '비고', 'textarea', { group: '준비', wide: true, help: '인정서·심사결과서는 아래 첨부파일에 등록하세요(파일명에 "인정서", "심사결과서" 포함 권장).' }),
    ],
  },
  criteria: {
    label: '인정심사 기준', prefix: 'CRI', titleKey: 'name', path: 'criteria',
    fields: [
      F('name', '기준명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('critKind', '자료 구분', 'select', { options: 'critKinds', group: '기본정보', list: true, filter: true }),
      F('version', '버전', 'text', { group: '기본정보', list: true, required: true, help: '공식 자료의 개정 차수·발행 연도 등 원문 표기를 입력합니다.' }),
      F('prevId', '이전 버전', 'ref', { refType: 'criteria', group: '기본정보', help: '개정 비교 기준이 되는 직전 버전.' }),
      F('issuer', '발행기관', 'text', { group: '기본정보', list: true }),
      F('issuedAt', '발행일', 'date', { group: '기본정보' }),
      F('effectiveAt', '시행일', 'date', { group: '기본정보', list: true }),
      F('appliesTo', '적용 대상', 'select', { options: 'critAppliesTo', group: '기본정보', filter: true }),
      F('validity', '유효기간', 'text', { group: '기본정보' }),
      F('status', '공식 확인 상태', 'select', { options: 'critStatus', group: '기본정보', list: true, filter: true, default: '공식 확인 필요' }),
      F('items', '심사항목·배점·평가기준', 'rows', { group: '심사항목', wide: true, hidden: true, cols: CRIT_COLS }),
      F('mandatory', '필수 확인사항', 'textarea', { group: '판단기준', wide: true }),
      F('judgment', '인정 판단기준', 'textarea', { group: '판단기준', wide: true }),
      F('transition', '예외 및 경과조치', 'textarea', { group: '판단기준', wide: true, help: '경과조치·적용 안내가 있으면 원문 그대로 입력합니다. 내용이 있으면 적용 기준 판단이 "공식 확인 필요"로 표시됩니다.' }),
      F('sourceUrl', '공식 출처(URL)', 'url', { group: '출처' }),
      F('sourceNote', '출처 표기', 'text', { group: '출처', wide: true }),
      F('lastCheckedAt', '최종 확인일', 'date', { group: '출처', list: true }),
      F('memo', '메모', 'textarea', { group: '출처', wide: true, help: '원문 파일은 첨부파일로 등록합니다.' }),
    ],
  },
  mock: {
    label: '자체 모의심사', prefix: 'MCK', titleKey: 'title', path: 'mocks',
    fields: [
      F('title', '모의심사명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true }),
      F('certId', '인정·재인정심사', 'ref', { refType: 'cert', group: '기본정보' }),
      F('criteriaId', '적용 심사기준', 'ref', { refType: 'criteria', group: '기본정보', required: true }),
      F('mockAt', '모의심사일', 'date', { group: '기본정보', list: true }),
      F('state', '진행 상태', 'select', { options: 'mockState', group: '기본정보', list: true, filter: true, default: '작성 중' }),
      F('items', '심사항목별 평가', 'rows', { group: '평가', wide: true, hidden: true, cols: MOCK_COLS }),
      F('memo', '메모', 'textarea', { group: '기본정보', wide: true }),
    ],
  },
  certdoc: {
    label: '심사 준비서류', prefix: 'CED', titleKey: 'title', path: 'certdocs',
    fields: [
      F('title', '자료명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true }),
      F('certId', '인정·재인정심사', 'ref', { refType: 'cert', group: '기본정보' }),
      F('docType', '자료 종류', 'select', { options: 'certDocTypes', group: '기본정보', list: true, filter: true }),
      F('docClass', '자료 구분', 'select', { options: 'certDocClass', group: '기본정보', list: true, filter: true, default: '적용 여부 확인 필요', help: '법령상 의무 여부는 담당자가 근거를 확인해 지정합니다. 일률적으로 법정 필수서류로 보지 않습니다.' }),
      F('status', '등록 상태', 'select', { options: 'certDocStatus', group: '기본정보', list: true, filter: true, default: '미등록' }),
      F('writtenAt', '작성일', 'date', { group: '문서 정보' }),
      F('conductedAt', '실시일(문서 기재)', 'date', { group: '문서 정보', help: '문서에 적힌 날짜입니다. 실제 실시 사실을 확정하는 값이 아닙니다.' }),
      F('approvedAt', '확인·승인일(문서 기재)', 'date', { group: '문서 정보' }),
      F('basis', '구분 근거', 'text', { group: '문서 정보', wide: true, help: '법령 조문·심사기준 항목 등 구분의 근거.' }),
      F('aiReview', 'AI 점검 결과(검토 전 초안)', 'textarea', { group: '점검', wide: true, rows: 8 }),
      F('reviewNote', '담당자 검토 의견', 'textarea', { group: '점검', wide: true }),
      F('memo', '메모', 'textarea', { group: '점검', wide: true }),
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
      F('repeat', '반복', 'select', { options: 'eventRepeats', default: '반복 안 함' }),
      F('repeatUntil', '반복 종료일', 'date', { help: '비워 두면 캘린더에 보이는 기간까지 반복' }),
      F('priority', '중요도', 'select', { options: 'priority', list: true, filter: true }),
      F('done', '완료', 'bool', { list: true, filter: true }),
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
      F('name', '사업장명', 'text', { required: true, group: '기본정보', wide: true }),
      F('siteNo', '사업장 관리번호(사내)', 'text', { group: '기본정보', list: true, help: '사내에서 쓰는 사업장 번호. 시스템 관리번호(SITE-…)와 별도입니다.' }),
      F('siteKind', '사업장 구분', 'select', { options: 'siteKinds', group: '기본정보', filter: true }),
      F('industry', '업종', 'select', { options: 'siteIndustries', group: '기본정보', list: true, filter: true }),
      F('ksic', '산업분류코드', 'text', { group: '기본정보' }),
      F('address', '소재지', 'text', { group: '기본정보', list: true, wide: true }),
      F('laborOffice', '관할 고용노동지청', 'text', { group: '기본정보', filter: true }),
      F('opStatus', '운영 상태', 'select', { options: 'siteOpStatus', group: '기본정보', list: true, filter: true, default: '운영 중' }),
      F('workers', '상시근로자 수', 'number', { group: '인원', list: true, min: 0, help: '확인된 값만 입력하세요. 비워 두면 "미등록"으로 처리되어 법정관리 대상 검토 시 확인 필요로 표시됩니다.' }),
      F('subWorkers', '협력업체 근로자 수', 'number', { group: '인원', min: 0 }),
      F('products', '주요 생산제품', 'tags', { group: '생산정보' }),
      F('processes', '주요 생산공정(작업)', 'mref', { refType: 'process', group: '생산정보', filter: true, help: '공정 기준정보에서 선택합니다. 등록되지 않은 공정은 영향 분석에서 "수행 여부 확인 필요"로 표시됩니다.' }),
      F('equipment', '주요 보유설비', 'mref', { refType: 'equipment', group: '생산정보', filter: true, help: '등록한 설비만 "보유"로 판단합니다. 미등록 설비는 자동으로 미보유 처리하지 않습니다.' }),
      F('absentEquipment', '미보유 확인 설비', 'mref', { refType: 'equipment', group: '생산정보', help: '현장 확인으로 보유하지 않음이 확인된 설비만 선택하세요(영향 분석에서 "미보유(확인됨)"으로 표시).' }),
      F('hazards', '주요 유해·위험요인', 'mref', { refType: 'hazard', group: '생산정보' }),
      F('chemicals', '취급 화학물질', 'mref', { refType: 'chemical', group: '생산정보' }),
      F('mgrResponsible', '안전보건관리책임자', 'text', { group: '안전보건 조직', private: true }),
      F('mgrSafety', '안전관리자', 'text', { group: '안전보건 조직', private: true }),
      F('mgrHealth', '보건관리자', 'text', { group: '안전보건 조직', private: true }),
      F('supervisors', '관리감독자', 'textarea', { group: '안전보건 조직', private: true, rows: 2 }),
      F('contactPerson', '안전보건 담당자', 'text', { group: '안전보건 조직', private: true }),
      F('siteUsers', '사업장 담당자 계정(접근 권한)', 'users', { group: '안전보건 조직', help: '사업장 담당자 권한 사용자가 이 사업장 자료와 배정 업무를 볼 수 있습니다.' }),
      F('raCert', '위험성평가 인정 여부', 'select', { options: 'certState', group: '위험성평가 인정', filter: true }),
      F('certValidUntil', '인정 유효기간 만료일', 'date', { group: '위험성평가 인정', list: true }),
      F('lastConfirmedAt', '최종 확인일', 'date', { group: '관리', list: true }),
      F('memo', '특이사항', 'textarea', { group: '관리', wide: true }),
    ],
  },
  company: {
    label: '회사 기본정보', prefix: 'COM', titleKey: 'name', path: 'company', hiddenType: true,
    fields: [
      F('name', '회사명', 'text', { required: true, wide: true }),
      F('business', '주요 사업내용', 'textarea', { wide: true, rows: 2 }),
      F('industries', '업종', 'multi', { options: 'siteIndustries' }),
      F('ksic', '산업분류코드', 'text'),
      F('siteCount', '전체 사업장 수', 'number', { min: 0 }),
      F('workerCount', '전체 근로자 수', 'number', { min: 0 }),
      F('hqOrg', '본사 안전보건관리 조직', 'textarea', { wide: true, rows: 3 }),
      F('policy', '주요 안전보건관리 방침', 'textarea', { wide: true, rows: 3 }),
      F('products', '주요 생산제품', 'tags'),
      F('riskProcesses', '주요 위험공정', 'tags'),
      F('mainLaws', '주요 관리 대상 법령', 'textarea', { wide: true, rows: 3 }),
      F('notes', '기타 회사 특이사항', 'textarea', { wide: true, rows: 3 }),
      F('aiShareSensitive', '사내 민감자료 AI 전송 허용', 'bool', { help: '켜지 않으면 사업장명·담당자·사내 문서 내용은 외부 AI(Gemini)로 보내지 않습니다. 업종·공정·설비 등 일반 기준정보만 사용합니다.' }),
    ],
  },
  process: {
    label: '공정(작업)', prefix: 'PRC', titleKey: 'name', path: 'processes',
    fields: [
      F('name', '공정·작업명', 'text', { required: true, wide: true }),
      F('industries', '관련 업종', 'multi', { options: 'industries', list: true, filter: true }),
      F('active', '사용', 'bool', { default: true, list: true, filter: true }),
      F('keywords', '매칭 키워드(동의어)', 'tags', { help: '수집 자료에서 이 공정을 찾을 때 함께 쓰는 표현' }),
      F('hazards', '관련 위험요인', 'mref', { refType: 'hazard' }),
      F('laws', '관련 법령 및 조문', 'textarea', { wide: true, rows: 3, help: '확인한 법령·조문만 입력하세요.' }),
      F('raPoints', '위험성평가 검토사항', 'textarea', { wide: true, rows: 3 }),
      F('description', '설명', 'textarea', { wide: true }),
      F('builtin', '기본 제공 목록', 'bool', { hidden: true }),
    ],
  },
  equipment: {
    label: '기계·기구 및 설비', prefix: 'EQP', titleKey: 'name', path: 'equipment',
    fields: [
      F('name', '설비명', 'text', { required: true, wide: true }),
      F('industries', '관련 업종', 'multi', { options: 'industries', list: true, filter: true }),
      F('active', '사용', 'bool', { default: true, list: true, filter: true }),
      F('keywords', '매칭 키워드(동의어)', 'tags'),
      F('processes', '관련 공정', 'mref', { refType: 'process' }),
      F('hazards', '관련 위험요인', 'mref', { refType: 'hazard' }),
      F('laws', '관련 법령 및 조문', 'textarea', { wide: true, rows: 3, help: '확인한 법령·조문만 입력하세요.' }),
      F('raPoints', '위험성평가 검토사항', 'textarea', { wide: true, rows: 3 }),
      F('description', '설명', 'textarea', { wide: true }),
      F('builtin', '기본 제공 목록', 'bool', { hidden: true }),
    ],
  },
  hazard: {
    label: '유해·위험요인', prefix: 'HAZ', titleKey: 'name', path: 'hazards',
    fields: [
      F('name', '유해·위험요인', 'text', { required: true, wide: true }),
      F('category', '구분', 'select', { options: 'hazardCategories', list: true, filter: true }),
      F('active', '사용', 'bool', { default: true, list: true, filter: true }),
      F('keywords', '매칭 키워드(동의어)', 'tags'),
      F('measures', '일반 감소대책', 'textarea', { wide: true, rows: 3 }),
      F('laws', '관련 법령 및 조문', 'textarea', { wide: true, rows: 3, help: '확인한 법령·조문만 입력하세요.' }),
      F('description', '설명', 'textarea', { wide: true }),
      F('builtin', '기본 제공 목록', 'bool', { hidden: true }),
    ],
  },
  chemical: {
    label: '화학물질', prefix: 'CHM', titleKey: 'name', path: 'chemicals',
    fields: [
      F('name', '화학물질(제품)명', 'text', { required: true, wide: true }),
      F('casNo', 'CAS 번호', 'text', { list: true }),
      F('usage', '용도', 'text', { list: true }),
      F('hazardClass', '유해성 분류', 'text'),
      F('msds', 'MSDS 비치', 'bool', { filter: true }),
      F('workEnv', '작업환경측정 대상 여부', 'select', { options: 'legalStatus' }),
      F('specialHealth', '특수건강진단 대상 여부', 'select', { options: 'legalStatus' }),
      F('psm', '공정안전관리(PSM) 대상 여부', 'select', { options: 'legalStatus' }),
      F('active', '사용', 'bool', { default: true, list: true, filter: true }),
      F('memo', '메모', 'textarea', { wide: true }),
    ],
  },
  contractor: {
    label: '도급·협력업체', prefix: 'CTR', titleKey: 'name', path: 'contractors',
    fields: [
      F('name', '업체명', 'text', { required: true, wide: true }),
      F('sites', '작업 사업장', 'sites', { list: true, filter: true }),
      F('workType', '도급 작업 내용', 'text', { list: true, wide: true }),
      F('riskWorks', '위험작업', 'mref', { refType: 'hazard' }),
      F('workers', '작업 근로자 수', 'number', { min: 0 }),
      F('contractFrom', '계약 시작일', 'date'),
      F('contractTo', '계약 종료일', 'date', { list: true }),
      F('evaluation', '안전보건 수준 평가', 'select', { options: 'contractorEval', filter: true, default: '미평가' }),
      F('council', '안전보건 협의체 운영', 'bool'),
      F('active', '사용', 'bool', { default: true, filter: true }),
      F('memo', '메모', 'textarea', { wide: true }),
    ],
  },
  dept: {
    label: '담당부서·담당자', prefix: 'DPT', titleKey: 'name', path: 'depts',
    fields: [
      F('name', '부서명', 'text', { required: true }),
      F('role', '역할', 'select', { options: 'deptRoles', list: true, filter: true }),
      F('person', '담당자', 'text', { list: true, private: true }),
      F('position', '직위', 'text', { private: true }),
      F('phone', '연락처', 'text', { private: true, help: '내부 연락용. 외부 AI로 전송하지 않습니다.' }),
      F('user', '시스템 사용자 계정', 'user'),
      F('sites', '담당 사업장', 'sites', { list: true }),
      F('duties', '담당 업무', 'textarea', { wide: true }),
      F('active', '사용', 'bool', { default: true, filter: true }),
    ],
  },
  // 5-F 법규 이행관리: 법령 근거가 있는 의무만, 사업장별로 적용 여부·이행·증빙을 관리. '이행 확인 완료'는 관리자 확인 API로만.
  obligation: {
    label: '법규 이행 항목', prefix: 'OBL', titleKey: 'title', path: 'obligations',
    fields: [
      F('title', '의무 내용', 'text', { required: true, wide: true, group: '기본정보' }),
      F('status', '이행 상태', 'select', { options: 'oblStatus', group: '기본정보', list: true, filter: true, default: '적용 여부 검토 필요' }),
      F('site', '대상 사업장', 'site', { group: '기본정보', list: true, filter: true, help: '사업장이 없으면 적용 대상·해당 없음을 확정할 수 없습니다.' }),
      F('lawName', '근거 법령', 'text', { group: '근거', list: true, required: true }),
      F('article', '근거 조문', 'text', { group: '근거', help: '원문에서 확인한 조문만 입력(모르면 비워 두고 자료 확인 필요)' }),
      F('basisText', '근거 원문 발췌', 'textarea', { group: '근거', wide: true }),
      F('sourceUrl', '원문 링크', 'url', { group: '근거' }),
      F('lawChange', '관련 법령 변경', 'ref', { refType: 'law_change', group: '근거' }),
      F('effectiveAt', '시행일', 'date', { group: '일정', list: true }),
      F('cycle', '이행 주기', 'select', { options: 'oblCycle', group: '일정' }),
      F('legalDue', '법정기한', 'date', { group: '일정', help: '법령 원문에 기한이 있는 경우만' }),
      F('dueAt', '내부 목표일', 'date', { group: '일정', list: true }),
      F('owner', '담당자', 'user', { group: '이행', list: true, filter: true }),
      F('action', '이행 방법·조치 내용', 'textarea', { group: '이행', wide: true }),
      F('evidence', '증빙 설명', 'textarea', { group: '이행', wide: true, help: '증빙 파일은 첨부자료 탭에 등록' }),
      F('reviewNote', '검토 의견', 'textarea', { group: '이행', wide: true }),
      F('origin', '작성 구분', 'select', { options: 'oblOrigin', group: '기본정보', default: '담당자 등록' }),
    ],
  },
  regdoc: {
    label: '사내 규정·관리문서', prefix: 'RDC', titleKey: 'title', path: 'regdocs',
    fields: [
      F('title', '문서명', 'text', { required: true, wide: true }),
      F('docNo', '문서 식별번호', 'text', { list: true, help: '사내 문서번호. 향후 문서 내용과 법령 조문을 대조할 때 이 번호로 연결합니다.' }),
      F('docKind', '문서 구분', 'select', { options: 'regDocKinds', list: true, filter: true }),
      F('version', '버전·개정 차수', 'text', { list: true }),
      F('revisedAt', '최종 개정일', 'date', { list: true }),
      F('status', '상태', 'select', { options: 'regDocStatus', default: '사용 중', filter: true }),
      F('ownerDept', '관리 부서', 'text'),
      F('sites', '적용 사업장', 'sites', { help: '비워 두면 전사 공통 문서로 봅니다.' }),
      F('articleRefs', '관련 법령·조문', 'tags', { help: '예: 산업안전보건법 제36조 — 한 조문씩 입력. 법령 개정 시 이 문서를 영향 후보로 찾는 데 사용합니다.' }),
      F('fileUrl', '문서 위치(사내 URL)', 'url'),
      F('enactedAt', '제정일', 'date'),
      F('nextReviewAt', '차기 정기 검토일', 'date', { list: true }),
      F('owner', '문서 담당자', 'text', { private: true }),
      F('approver', '승인권자(직책)', 'text'),
      F('industries', '적용 업종', 'multi', { options: 'industries', filter: true }),
      F('keywords', '검색 키워드', 'tags', { help: '법령 변경 시 이 문서를 찾을 때 함께 쓰는 단어(예: 컨베이어, LOTO).' }),
      F('security', '보안 등급', 'select', { options: 'docSecurity', default: '사내 한정', filter: true, help: '"민감"은 외부 AI로 본문을 보내지 않습니다(규칙 비교만).' }),
      F('stricter', '사내 강화기준(법령보다 엄격한 내용)', 'textarea', { wide: true, help: '법령보다 엄격하게 정한 사내 기준을 적어 두면, 법령 개정 비교 때 완화 권고 대상에서 제외합니다.' }),
      F('currentFileId', '현행 원본 파일', 'number', { hidden: true }),
      F('versions', '버전 이력', 'rows', { hidden: true, cols: DOC_VER_COLS }),
      F('lastAnalyzedAt', '최종 영향 분석일', 'date'),
      F('memo', '메모', 'textarea', { wide: true }),
    ],
  },
  docimpact: {
    label: '사내 문서 영향 검토', prefix: 'DIM', titleKey: 'title', path: 'docimpacts',
    fields: [
      F('title', '검토명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('lawChangeId', '법령 변경사항', 'ref', { refType: 'law_change', group: '기본정보' }),
      F('regdocId', '사내 문서', 'ref', { refType: 'regdoc', group: '기본정보', list: true }),
      F('fileName', '비교한 파일', 'text', { group: '기본정보' }),
      F('fileId', '파일 ID', 'number', { hidden: true }),
      F('status', '검토 상태', 'select', { options: 'docImpactStatus', group: '기본정보', list: true, filter: true, default: '분석 대기' }),
      F('effectiveAt', '법령 시행일', 'date', { group: '기본정보', list: true }),
      F('priority', '우선순위', 'select', { options: 'priority', group: '기본정보', filter: true, default: '일반' }),
      F('method', '분석 방식', 'text', { group: '분석' }),
      F('summary', '검토 요약(검토 전 초안)', 'textarea', { group: '분석', wide: true }),
      F('rows', '위치별 비교', 'rows', { hidden: true, cols: DIMP_COLS }),
      F('analyzedAt', '분석 일시', 'text', { group: '분석' }),
      F('sentChars', 'AI 전송 글자 수', 'number', { group: '분석' }),
      F('reviewNote', '담당자 검토 의견', 'textarea', { group: '검토', wide: true }),
      F('reviewedAt', '담당자 확인일', 'date', { group: '검토' }),
    ],
  },
  docdraft: {
    label: '사내 문서 개정 초안', prefix: 'DDR', titleKey: 'title', path: 'docdrafts',
    fields: [
      F('title', '초안명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('kind', '초안 종류', 'select', { options: 'docDraftKinds', group: '기본정보', list: true, filter: true }),
      F('status', '상태', 'select', { options: 'docDraftStatus', group: '기본정보', list: true, filter: true, default: '초안(검토 전)' }),
      F('impactId', '영향 검토', 'ref', { refType: 'docimpact', group: '기본정보' }),
      F('regdocId', '대상 문서', 'ref', { refType: 'regdoc', group: '기본정보', list: true }),
      F('body', '본문', 'textarea', { group: '본문', wide: true, rows: 14 }),
      F('table', '신구조문 대비표', 'rows', { hidden: true, cols: COMP_COLS }),
      F('approvedBy', '승인자', 'text', { group: '승인', private: true }),
      F('approvedAt', '승인일', 'date', { group: '승인' }),
      F('memo', '메모', 'textarea', { group: '승인', wide: true, help: '승인해도 현행 원본 문서는 자동으로 바뀌지 않습니다. 개정본 파일을 사내 문서에 새 버전으로 등록하세요.' }),
    ],
  },
  docreview: {
    label: 'AI 문서 검토', prefix: 'DRV', titleKey: 'title', path: 'docreviews',
    fields: [
      F('title', '검토명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('docKind', '문서 종류', 'select', { options: 'docReviewKinds', group: '기본정보', list: true, filter: true, default: '기타', help: '종류에 따라 필수항목 점검 목록이 달라집니다.' }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true }),
      F('docDate', '문서 기준일', 'date', { group: '기본정보', list: true, help: '법령 변경 자료와 비교할 때 사용합니다. 비우면 비교하지 않고 안내만 합니다.' }),
      F('security', '보안 등급', 'select', { options: 'docSecurity', group: '기본정보', default: '사내 한정', help: '"민감" 문서는 AI로 보내지 않습니다(규칙 검사만).' }),
      F('status', '상태', 'select', { options: 'docReviewStatus', group: '기본정보', list: true, filter: true, default: '검토 전' }),
      F('fileName', '검토한 파일', 'text', { group: '결과' }),
      F('found', '발견 건수', 'number', { group: '결과', list: true }),
      F('reviewedAt', '검토 일시', 'text', { group: '결과' }),
      F('revisedFile', '최근 수정본', 'text', { group: '결과' }),
      F('memo', '메모', 'textarea', { group: '결과', wide: true }),
    ],
  },
  // 7-O 아차사고(사진만으로 발생을 단정하지 않음 — 등록자가 적은 상황 설명이 필수)
  nearmiss: {
    label: '아차사고', prefix: 'NMS', titleKey: 'title', path: 'nearmisses', noCreate: '/inspect/cases',
    fields: [
      F('title', '제목', 'text', { required: true, wide: true, group: '기본정보' }),
      F('status', '검토 상태', 'select', { options: 'nearmissStates', group: '기본정보', list: true, filter: true, default: '접수(검토 전)' }),
      F('occurredAt', '발생일', 'date', { group: '기본정보', list: true }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true }),
      F('place', '발생장소', 'text', { group: '기본정보' }),
      F('work', '작업내용', 'text', { group: '기본정보' }),
      F('situation', '당시 상황(등록자 설명)', 'textarea', { group: '상황', wide: true }),
      F('conditions', '사고로 이어질 수 있었던 조건', 'textarea', { group: '상황', wide: true }),
      F('expectedDamage', '예상 피해', 'text', { group: '상황' }),
      F('cause', '확인된 원인', 'textarea', { group: '원인·대책', wide: true, help: '확인된 내용만 적습니다. 추정은 추가 검토사항에 적습니다.' }),
      F('extraReview', '추가 검토사항', 'textarea', { group: '원인·대책', wide: true }),
      F('prevention', '재발방지대책', 'textarea', { group: '원인·대책', wide: true }),
      F('followUp', '후속조치', 'textarea', { group: '원인·대책', wide: true }),
      F('eduRefs', '관련 교육자료', 'tags', { group: '원인·대책' }),
      F('inspectId', '현장점검', 'text', { hidden: true }),
      F('inspectPhoto', '관련 사진', 'text', { hidden: true }),
      F('confirmedBy', '확인자', 'text', { hidden: true }),
      F('confirmedAt', '확인일', 'date', { group: '기본정보' }),
      F('memo', '메모', 'textarea', { group: '원인·대책', wide: true }),
    ],
  },
  // 7-O 양호사례(담당자가 확정한 것만 우수사례)
  goodcase: {
    label: '양호사례', prefix: 'GDC', titleKey: 'title', path: 'goodcases', noCreate: '/inspect/cases',
    fields: [
      F('title', '사례명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('status', '검토 상태', 'select', { options: 'goodcaseStates', group: '기본정보', list: true, filter: true, default: '후보(검토 전)' }),
      F('category', '사례 분류', 'select', { options: 'goodCategories', group: '기본정보', list: true, filter: true }),
      F('site', '사업장', 'site', { group: '기본정보', list: true, filter: true }),
      F('process', '공정', 'text', { group: '기본정보' }),
      F('improvement', '확인된 개선내용', 'textarea', { group: '내용', wide: true }),
      F('target', '적용대상', 'text', { group: '내용' }),
      F('effect', '기대효과', 'textarea', { group: '내용', wide: true }),
      F('applicability', '다른 사업장 적용 가능성', 'select', { options: 'applicability', group: '내용', default: '검토 필요' }),
      F('extraCheck', '추가 확인사항', 'textarea', { group: '내용', wide: true }),
      F('inspectId', '현장점검', 'text', { hidden: true }),
      F('inspectPhoto', '관련 사진', 'text', { hidden: true }),
      F('inspectHid', '관련 위험부위', 'text', { hidden: true }),
      F('confirmedBy', '확인자', 'text', { hidden: true }),
      F('confirmedAt', '확정일', 'date', { group: '기본정보' }),
      F('memo', '메모', 'textarea', { group: '내용', wide: true }),
    ],
  },
  ppt: {
    label: '교육 PPT', prefix: 'PPT', titleKey: 'title', path: 'ppts', noCreate: '/ppt/new',
    fields: [
      F('title', '교육 제목', 'text', { required: true, wide: true, group: '기본정보' }),
      F('target', '교육 대상 구분', 'select', { options: 'pptTargets', group: '기본정보', list: true, filter: true }),
      F('status', '상태', 'select', { options: 'pptStatus', group: '기본정보', list: true, filter: true, default: '초안(검토 전)' }),
      F('purpose', '교육 목적', 'textarea', { group: '기본정보', wide: true }),
      F('audience', '교육 대상자', 'text', { group: '기본정보' }),
      F('level', '난이도', 'select', { options: 'eduLevels', group: '기본정보', help: '슬라이드당 항목 수·기본 글자 크기·AI 문장 길이에 반영(교육 대상에 따라 자동).' }),
      F('industries', '업종', 'multi', { options: 'industries', group: '기본정보', filter: true }),
      F('durationMin', '교육시간(분)', 'number', { group: '기본정보', help: '법정 교육시간 충족 여부는 담당자가 확인합니다.' }),
      F('ratio', '화면 비율', 'select', { options: 'pptRatios', group: '디자인', default: '16:9' }),
      F('design', '디자인', 'select', { options: 'pptDesigns', group: '디자인', default: '화이트 기본' }),
      F('orgName', '표지 기관명', 'text', { group: '디자인' }),
      F('fontFace', '글꼴(PPTX)', 'text', { group: '디자인', help: '비우면 Noto Sans KR. PDF·미리보기는 Noto Sans KR 기준.' }),
      F('logoFileId', '로고 파일', 'number', { hidden: true }),
      F('characterFileId', '캐릭터 파일', 'number', { hidden: true }),
      F('sourceIds', '근거 자료', 'tags', { hidden: true }),
      F('blocks', '구성 요소', 'tags', { hidden: true }),
      F('slideCount', '슬라이드 수', 'number', { group: '제작 정보', list: true }),
      F('estMinutes', '예상 소요(분)', 'number', { group: '제작 정보' }),
      F('overflow', '넘침 경고 수', 'number', { group: '제작 정보' }),
      F('aiUsed', 'AI 초안 포함', 'bool', { group: '제작 정보' }),
      F('slidesSavedAt', '슬라이드 저장일시', 'text', { hidden: true }),
      F('docId', '자료실 등록 자료', 'ref', { refType: 'doc', group: '제작 정보' }),
      F('memo', '메모', 'textarea', { group: '제작 정보', wide: true, help: 'PPT 제작·다운로드는 법정 안전보건교육 실시·이수로 처리되지 않습니다.' }),
    ],
  },
  creative: {
    label: '홍보물 제작', prefix: 'CRV', titleKey: 'title', path: 'creatives', noCreate: '/creative/new',
    fields: [
      F('title', '제목', 'text', { required: true, wide: true, group: '기본정보' }),
      F('kind', '종류', 'select', { options: 'creativeKinds', group: '기본정보', list: true, filter: true }),
      F('status', '상태', 'select', { options: 'creativeStatus', group: '기본정보', list: true, filter: true, default: '초안(검토 전)' }),
      F('industries', '업종', 'multi', { options: 'industries', group: '기본정보', filter: true }),
      F('contentId', '콘텐츠 제작 과제', 'ref', { refType: 'content', group: '기본정보' }),
      F('posterType', '포스터 종류', 'text', { group: '제작 정보' }),
      F('design', '디자인', 'text', { group: '제작 정보' }),
      F('size', '크기', 'text', { group: '제작 정보' }),
      F('sourceIds', '근거 자료', 'tags', { hidden: true }),
      F('issueCount', '확인 필요 항목 수', 'number', { group: '제작 정보', list: true }),
      F('aiUsed', 'AI 문장 초안 포함', 'bool', { group: '제작 정보' }),
      F('lastRender', '최근 출력 검증', 'text', { group: '제작 정보' }),
      F('specSavedAt', '내용 저장일시', 'text', { hidden: true }),
      // 5.5-J 웹툰 시리즈·후속편, 스토리보드 원본 PPT(내용은 화면 편집기에서만 고친다)
      F('series', '웹툰 시리즈', 'text', { hidden: true }),
      F('episode', '회차', 'number', { hidden: true }),
      F('prevId', '이전 편', 'ref', { refType: 'creative', hidden: true }),
      F('pptId', '원본 교육 PPT', 'ref', { refType: 'ppt', hidden: true }),
      F('docId', '자료실 등록 자료', 'ref', { refType: 'doc', group: '제작 정보' }),
      F('memo', '메모', 'textarea', { group: '제작 정보', wide: true, help: '외부 홈페이지·SNS 게시는 자동으로 하지 않습니다. 담당자가 확인 후 직접 게시하세요.' }),
    ],
  },
  execreport: {
    label: '경영진 업무보고', prefix: 'EXR', titleKey: 'title', path: 'execreports', noCreate: '/execreport/new',
    fields: [
      F('title', '보고서명', 'text', { required: true, wide: true, group: '기본정보' }),
      F('kind', '보고서 종류', 'select', { options: 'execKinds', group: '기본정보', list: true, filter: true }),
      F('status', '상태', 'select', { options: 'execStatus', group: '기본정보', list: true, filter: true, default: '작성 중' }),
      F('periodFrom', '보고 기간 시작', 'date', { group: '기본정보', list: true }),
      F('periodTo', '보고 기간 끝', 'date', { group: '기본정보' }),
      F('version', '판', 'number', { group: '기본정보' }),
      F('prevId', '이전 판', 'ref', { refType: 'execreport', group: '기본정보' }),
      F('revisionReason', '개정 사유', 'text', { group: '기본정보', wide: true }),
      F('generatedAt', '집계 시각', 'text', { hidden: true }),
      F('finalizedAt', '확정 일시', 'text', { group: '확정 정보' }),
      F('finalizedBy', '확정자', 'text', { group: '확정 정보' }),
      F('contentHash', '확정본 지문(SHA-256)', 'text', { group: '확정 정보' }),
      F('aiUsed', 'AI 요약 초안 사용', 'bool', { group: '확정 정보' }),
      F('lastOutput', '최근 출력 검증', 'text', { group: '확정 정보' }),
      F('memo', '메모', 'textarea', { group: '확정 정보', wide: true, help: '확정된 보고서는 내용·집계를 바꿀 수 없습니다. 고칠 때는 새 판을 만드세요.' }),
    ],
  },
  impact: {
    label: '당사 영향 분석', prefix: 'IMP', titleKey: 'title', path: 'impacts', hiddenType: true,
    fields: [
      F('title', '분석명', 'text', { required: true }),
      F('targetId', '대상 자료', 'number'),
      F('status', '분석 상태', 'select', { options: 'impactStatus', default: '미분석' }),
      F('reviewStatus', '담당자 검토상태', 'select', { options: 'impactReview', default: '검토 대기' }),
      F('baseVersion', '기준정보 버전', 'text'),
      F('sourceHash', '원문 해시', 'text'),
      F('model', 'AI 모델', 'text'),
      F('analyzedAt', 'AI 분석일', 'text'),
      F('siteIds', '관련 사업장', 'sites'),
      F('reviewNote', '담당자 검토 의견', 'textarea', { wide: true }),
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
      F('track', '모니터링 상태', 'select', { options: 'trackStatus', filter: true }), // 5-E(비어 있으면 검토 상태로 표시)
      F('trackNote', '후속 확인 메모', 'textarea', { wide: true }),
      F('memo', '검토 메모', 'textarea', { wide: true }),
    ],
  },
  // 4단계 공개 콘텐츠(일반회원 자료실: 교육자료·서식·공지). 공개 승인·중지는 /api/pubadmin 에서만 처리
  pub: {
    label: '공개 콘텐츠', prefix: 'PUB', titleKey: 'title', path: 'pubadmin', hiddenType: true,
    fields: [
      F('title', '자료명', 'text', { required: true, wide: true }),
      F('kind', '자료 종류', 'text', { list: true }),
      F('category', '카테고리', 'text', { list: true }),
      F('state', '공개 상태', 'text', { list: true }),
      F('audience', '공개 대상', 'text'),
      F('version', '버전', 'text'),
      F('description', '자료 설명', 'textarea', { wide: true }),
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
  if (d.status === '완료' || d.flow === '최종 완료') return 100;
  const st = d.subtasks || [];
  if (st.length) return Math.round((st.filter((s) => s.done).length / st.length) * 100);
  return Number(d.progress) || 0;
}

// 한국 표준시 기준 날짜 유틸
const kstFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
export function kstToday() {
  return kstFormat.format(new Date());
}
// 9단계: 1989년 이후 한국 표준시는 일광절약시간이 없어 UTC+9로 바로 계산한다(형식기 호출보다 수십 배 빠름, 결과 같음).
// 그 이전(1987·1988년 일광절약시간 등)과 해석할 수 없는 값은 형식기에 넘겨 이전과 같게 처리한다.
const KST_FIXED_FROM = Date.UTC(1989, 0, 1);
export function kstDateOf(iso) {
  if (!iso) return '';
  const t = typeof iso === 'number' ? iso : Date.parse(iso);
  return Number.isFinite(t) && t >= KST_FIXED_FROM ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : kstFormat.format(new Date(iso));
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
  if (!d.dueAt || d.dueAt >= today) return false;
  if (d.flow) return !FLOW_CLOSED.includes(d.flow) && d.flow !== '초안';
  return !['완료', '보류', '해당 없음'].includes(d.status); // 5.5-G 해당 없음도 종료로 본다
}
// 사업장 이행 상태 중 종료(기한 초과 판단 제외) 상태
export const ROLE_LABEL = { admin: '최고관리자', user: '본사 안전보건 담당자', site: '사업장 담당자', viewer: '일반 열람자' };
export const FLOW_CLOSED = ['최종 완료', '해당 없음 승인', '취소'];

// 업무별 사업장 이행현황. 이행률 = 최종 완료 ÷ (대상 − 해당 없음 승인 − 취소) × 100.
// '해당 없음 검토' 중인 사업장은 분모에서 빼지 않는다. 분모 0 → rate null('대상 없음').
export function taskStats(children, today = kstToday()) {
  const c = (f) => children.filter((r) => r.data.flow === f).length;
  const total = children.length;
  const excluded = c('해당 없음 승인') + c('취소');
  const done = c('최종 완료');
  const denom = total - excluded;
  return {
    total, notAccepted: c('조치 요청') + c('초안'), accepted: c('접수'), inProgress: c('조치 진행 중'), submitted: c('조치결과 제출'), reviewing: c('본사 검토 중'),
    supplement: c('보완 요청'), done, naReview: c('해당 없음 검토'), naApproved: c('해당 없음 승인'), canceled: c('취소'),
    overdue: children.filter((r) => isOverdue(r, today)).length, denom, rate: denom > 0 ? Math.round((done / denom) * 1000) / 10 : null,
  };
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
      case 'sites':
        v = (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0);
        v = [...new Set(v)];
        break;
      case 'users':
        v = (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map((x) => String(x).trim().slice(0, 128)).filter(Boolean);
        v = [...new Set(v)];
        break;
      case 'multi': case 'tags': case 'taxonomy': case 'mref':
        v = Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : String(v || '').split(/[,;]/).map((s) => s.trim()).filter(Boolean);
        v = [...new Set(v)];
        break;
      case 'bool': v = v === true || v === 'true' || v === 1 || v === '1' || v === 'Y' || v === '예'; break;
      case 'number': case 'ref': v = v === '' || v === null ? null : Number(v); if (Number.isNaN(v)) v = null; break;
      case 'user': v = v === '' || v === null || v === undefined ? null : String(v).slice(0, 128); break;
      case 'date': v = v ? String(v).slice(0, 10) : ''; if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) v = ''; break;
      case 'subtasks': v = Array.isArray(v) ? v.map((s) => ({ text: String(s.text || '').slice(0, 500), done: !!s.done })).filter((s) => s.text) : []; break;
      case 'checkitems': v = Array.isArray(v) ? v.map(cleanCheckItem) : []; break;
      case 'rows': v = Array.isArray(v) ? v.slice(0, 300).map((r) => cleanRow(r, f.cols)) : []; break;
      default: v = v === null ? '' : String(v);
    }
    out[f.key] = v;
  }
  return out;
}

function cleanRow(r = {}, cols = []) {
  const o = {};
  for (const [k, t] of cols) {
    const v = r?.[k];
    if (t === 'number') { const n = v === '' || v === null || v === undefined ? null : Number(v); o[k] = Number.isFinite(n) ? n : null; }
    else if (t === 'bool') o[k] = v === true || v === 'true' || v === 1 || v === '1' || v === 'Y' || v === '예';
    else if (t === 'date') o[k] = /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '';
    else if (t === 'list') o[k] = Array.isArray(v) ? v.map((x) => (typeof x === 'number' ? x : String(x))).slice(0, 50) : [];
    else if (t === 'opt') { const x = v == null ? '' : String(v).trim(); if (x) o[k] = x.slice(0, 4000); } // 5.5-H 빈 값은 저장하지 않는 선택 열
    else if (t === 'flag') { if (v === true || v === 'true' || v === 1 || v === '1') o[k] = true; } // 5.5-H 참일 때만 저장
    else o[k] = v == null ? '' : String(v).slice(0, 4000);
  }
  if (!o.id && cols.some(([k]) => k === 'id')) o.id = Math.random().toString(36).slice(2, 10);
  return o;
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
// 4.1-C 메뉴 9그룹(2026-12 개편). 주소(path)는 기존과 같아 즐겨찾기·내부 연결·북마크가 그대로 동작한다.
// 기존 메뉴 → 새 위치 매핑은 docs/PHASE4_MENU_MAP.md. 기능 삭제 없음(기존 17개 그룹의 하위 메뉴를 모두 재배치).
const enc = encodeURIComponent;
export const MENU = [
  { no: '01', label: '홈', icon: 'home', path: '/', children: [
    { label: '안전보건 종합상황실', path: '/command' },
    { label: '메인 대시보드', path: '/' },
    { label: 'AI 업무총괄센터', path: '/today' },
    { label: '오늘의 브리핑(중요 정보)', path: '/briefing' },
    { label: '알림센터', path: '/notifications' },
  ] },
  { no: '02', label: '안전보건 정보', icon: 'info', path: '/info', children: [
    { label: '전체 정보', path: '/info' },
    ...OPT.infoTypes.map((t) => ({ label: t === '위험성평가' ? '위험성평가 관련 정보' : t === '중대재해 및 산업재해 사례' ? '산업재해 및 중대재해' : t, path: t === '중대재해 및 산업재해 사례' ? '/incidents' : `/info?infoTypes=${enc(t)}` })),
    ...OPT.industries.map((i) => ({ label: `업종별 — ${i === '공통' ? '공통 산업안전보건' : i}`, path: `/industry/${i}` })),
    { label: '사고 동향 분석', path: '/incidents/trends' },
    { label: '안전보건 자료실', path: '/library' },
    { label: '자동 정보 수집함', path: '/inbox' },
  ] },
  { no: '03', label: 'AI 분석센터', icon: 'ai', path: '/assistant', children: [
    { label: 'AI 업무비서', path: '/assistant' },
    { label: 'AI 업무비서 즐겨찾기', path: '/assistant/favorites' },
    { label: 'AI 업무 대응센터(추천 업무)', path: '/recs' },
    { label: 'AI 분석 결과', path: '/ai' },
    { label: 'AI 자동 분석 관리센터', path: '/ai-center', adminOnly: true },
  ] },
  { no: '04', label: '업무관리', icon: 'task', path: '/tasks', children: [
    { label: '업무 및 후속조치 관리', path: '/tasks' },
    { label: '업무 후속관리(분류·이월·효과 확인)', path: '/tasks/followup' },
    { label: '안전보건 캘린더', path: '/calendar' },
    { label: '체크리스트', path: '/checklists' },
  ] },
  { no: '05', label: '사업장 관리', icon: 'site', path: '/base', children: [
    { label: '기준정보 현황', path: '/base' },
    { label: '회사 기본정보', path: '/base/company' },
    { label: '사업장 관리', path: '/sites' },
    { label: '업종 및 공정 관리', path: '/processes' },
    { label: '기계·기구 및 설비 관리', path: '/equipment' },
    { label: '유해·위험요인 관리', path: '/hazards' },
    { label: '화학물질 관리', path: '/chemicals' },
    { label: '법정 안전보건관리 대상', path: '/base/legal' },
    { label: '도급 및 협력업체 관리', path: '/contractors' },
    { label: '위험성평가 및 인정 현황', path: '/base/cert' },
    { label: '담당부서 및 담당자 관리', path: '/depts' },
  ] },
  { no: '06', label: '법규 및 심사관리', icon: 'law', path: '/changes', children: [
    { label: '법령·제도 변경사항', path: '/changes' },
    { label: '개정 전후 비교', path: '/changes/compare' },
    { label: '시행 예정 사항', path: '/changes?view=upcoming' },
    { label: '사내 적용 검토', path: '/changes?view=review' },
    { label: '법규 이행관리', path: '/obligations' },
    { label: '대응 필요 사항', path: '/changes?view=response' },
    { label: '법령·지침 마스터', path: '/laws' },
    { label: '사내 규정 및 관리문서 목록', path: '/regdocs' },
    { label: '문서 영향 현황', path: '/docs/hub' },
    { label: '법령 변경 → 문서 대조', path: '/docs/run' },
    { label: '영향 검토 목록', path: '/docimpacts' },
    { label: '개정 필요 후보', path: '/docimpacts?status=' + enc('개정 필요 후보') },
    { label: '개정 초안·승인', path: '/docdrafts' },
    { label: '사내 강화기준', path: '/docs/stricter' },
    { label: '텍스트 추출 현황', path: '/docs/extract' },
    { label: 'AI 문서 검토·교정', path: '/docreviews' },
    { label: '위험성평가 전체', path: '/ra' },
    ...OPT.raSections.map((x) => ({ label: `위험성평가 — ${x}`, path: `/ra?section=${enc(x)}` })),
    { label: '인정·재인정 종합현황', path: '/certs/hub' },
    { label: '사업장별 인정현황', path: '/certs' },
    { label: '최신 심사기준 관리', path: '/criteria' },
    { label: '심사기준 변경사항', path: '/criteria/changes' },
    { label: '자체 모의심사', path: '/mocks' },
    { label: '심사 준비서류(증빙)', path: '/certdocs' },
    { label: '미흡사항 및 개선관리', path: '/certs/improve' },
    { label: '심사 일정 관리', path: '/certs/schedule' },
    { label: '과거 심사결과 및 이력', path: '/certs/history' },
    { label: '인정·재인정 관련 자료실', path: '/library?category=' + enc('인정·재인정심사 참고자료') },
    { label: '재인정심사 대비 체크리스트', path: '/checklists?ctype=' + enc('우수사업장 재인정심사 대비') },
  ] },
  { no: '07', label: '교육 및 콘텐츠', icon: 'edu', path: '/contents', children: [
    { label: '안전보건 콘텐츠 전체', path: '/contents' },
    { label: '콘텐츠 제작 주제', path: '/contents?status=' + enc('주제 발굴') },
    { label: '교육 PPT 만들기', path: '/ppt/new' },
    { label: '교육 PPT 목록', path: '/ppts' },
    { label: '교육 주제 추천', path: '/ppt/topics' },
    { label: '자막(SRT) 검사·교정', path: '/ppt/srt' },
    { label: '홍보물 만들기(웹툰·포스터·카드뉴스·TBM)', path: '/creative/new' },
    { label: '홍보물 목록(제작 이력)', path: '/creatives' },
    { label: '그림 라이브러리', path: '/creative/images' },
    ...OPT.contentTypes.map((t) => ({ label: t, path: `/contents?contentType=${enc(t)}` })),
    { label: '정기교육 연간계획', path: '/contents/plan' },
    { label: '공개 콘텐츠 관리', path: '/pubadmin' },
  ] },
  { no: '08', label: '보고서 및 통계', icon: 'report', path: '/execreports', children: [
    { label: '경영진 업무보고 만들기', path: '/execreport/new' },
    { label: '경영진 업무보고 목록', path: '/execreports' },
    { label: '월간 업무 보고서', path: '/reports' },
    { label: '보고 항목 설정(관리자)', path: '/execreport/items' },
  ] },
  { no: '09', label: '관리센터', icon: 'admin', path: '/settings', children: [
    { label: '회원 관리센터', path: '/members-admin', adminOnly: true },
    { label: '회원 화면 미리보기', path: '/member-preview', adminOnly: true },
    { label: '사용자 및 권한관리', path: '/settings?tab=users', adminOnly: true },
    { label: '정보 수집처 관리', path: '/sources' },
    { label: '공개자료 관리', path: '/pubadmin' },
    { label: '시스템 상태 진단', path: '/system', adminOnly: true },
    { label: '사용자 지정 자동화', path: '/automations', adminOnly: true },
    { label: '초기 설정 도우미', path: '/system?tab=setup', adminOnly: true },
    { label: '비용 및 사용량', path: '/settings?tab=usage', adminOnly: true },
    { label: 'AI·자동 모니터링 설정', path: '/settings?tab=monitor' },
    { label: '환경설정', path: '/settings' },
    { label: '세이프티 가디언스 연동 현황', path: '/guardians' },
    { label: '가디언스 연동 설정·연결 시험', path: '/guardians/settings', adminOnly: true },
    { label: '가디언스 사업장 매핑', path: '/guardians/sites' },
    { label: '가디언스 자료 ID 매핑', path: '/guardians/map' },
    { label: '가디언스 전송 승인 대기', path: '/guardians/outbox?status=' + enc('승인 대기') },
    { label: '가디언스 전송 이력', path: '/guardians/outbox' },
    { label: '가디언스 수신 자료 검토', path: '/guardians/inbox' },
    { label: '가디언스 충돌 검토', path: '/guardians/inbox?status=' + enc('충돌 검토') },
    { label: '가디언스 오류·재시도', path: '/guardians/outbox?status=' + enc('전송 실패') },
    { label: '가디언스 파일 내보내기·가져오기', path: '/guardians/files', adminOnly: true },
    { label: '가디언스 연동 기록·상대측 준비사항', path: '/guardians/log', adminOnly: true },
    { label: '외부 연동 상태', path: '/settings?tab=integrations' },
    { label: '데이터 관리·백업 및 복원', path: '/settings?tab=data', adminOnly: true },
    { label: '휴지통', path: '/settings?tab=trash' },
  ] },
  { no: '10', label: 'AI 현장점검', icon: 'search', path: '/inspect', children: [
    { label: 'AI 현장점검 대시보드', path: '/inspect' },
    { label: '새 현장점검(사진 등록·AI 분석)', path: '/inspect/new' },
    { label: '내 점검 목록', path: '/inspect?mine=1' },
    { label: '사진 자료실', path: '/inspect/library' },
    { label: '개선조치 현황', path: '/inspect/actions' },
    { label: '개선 전후 비교·검토', path: '/inspect/improve' },
    { label: '반복 위험요인', path: '/inspect/recur' },
    { label: '위험지도(도면·구역)', path: '/inspect/maps' },
    { label: '설비 관리·QR', path: '/inspect/equip' },
    { label: '맞춤 점검표·현장 점검', path: '/inspect/checklists' },
    { label: '사업장별 성과분석', path: '/inspect/perf' },
    { label: '사고예방 우선순위', path: '/inspect/priority' },
    { label: '현장점검 비서', path: '/inspect/assistant' },
    { label: '우수 개선사례', path: '/inspect/best' },
    { label: '개선 결과물 제작', path: '/inspect/outputs' },
    { label: '개선사례 교육자료', path: '/inspect/edu' },
    { label: 'AI 비교 품질 관리', path: '/inspect/ai-quality' },
    { label: '비교 사용량·운영비', path: '/inspect/improve-cost', adminOnly: true },
    { label: '개선자료 보안 점검', path: '/inspect/improve-security', adminOnly: true },
    { label: '아차사고·양호사례', path: '/inspect/cases' },
  ] },
];
