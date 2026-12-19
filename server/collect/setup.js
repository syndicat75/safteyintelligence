// 자동 정보 모니터링 기본 설정(한 번만 적용, 버전 관리). 사용자가 수정한 값은 덮어쓰지 않는다.
import { deployRules } from '../rules.js';
// - 기본 법령 7건: 국가법령정보센터 자동 추적 켜기
// - 국가법령정보센터 수집처: 공식 Open API 방식으로 전환
// - 공식 RSS·공개 조회·Open API 수집처 추가(검증 상태를 메모에 기록)
import { fdb } from '../firebase.js';
import { allRecords, createRecord, updateRecord, commit, now } from '../store.js';

import { refreshLawStages } from './laws.js';
import { seedMasters } from '../base.js';
const VERSION = 16;
const LAW_METHOD = '공식 Open API(국가법령정보센터)';
const SEED_MEMO = 'RSS/Atom 피드 주소는 기관에서 공식 제공 여부를 확인한 후 입력하세요.';
const ADMIN_RULES = new Set(['사업장 위험성평가에 관한 지침']);
const TRACK_LAWS = ['산업안전보건법', '산업안전보건법 시행령', '산업안전보건법 시행규칙', '산업안전보건기준에 관한 규칙', '중대재해 처벌 등에 관한 법률', '중대재해 처벌 등에 관한 법률 시행령', '사업장 위험성평가에 관한 지침'];

// 공공데이터포털 수집처: 2026-12 운영 서버(서울 리전)에서 데이터 상세 페이지의 Swagger 명세로 확인한 호출 주소.
// 인증키 없이 호출하면 SERVICE_KEY_IS_NULL / "인증키는 필수 항목" 응답이 오는 것까지 확인(실제 데이터 응답은 인증키 발급 후 확인 필요).
const DATAGOKR_PRESETS = {
  'datagokr-fatal': {
    feedUrl: 'https://apis.data.go.kr/B552468/sifArchive/view',
    // 운영 응답 확인(2026-12): 최상위가 { header, body } 형태, cateSeCd=1 → '전업종'(2는 0건). 검색어별로 조회해 신규 사례만 추가.
    collectConfig: JSON.stringify({ org: '한국산업안전보건공단', category: '재해사례', titlePrefix: '[SIF 고위험요인]', json: false, params: { callApiId: '1170', cateSeCd: '1' }, paramSets: [{ disasterOverview: '컨베이어' }, { disasterOverview: '믹서' }, { disasterOverview: '파쇄' }, { disasterOverview: '덤프' }], pageSize: 30, maxPages: 1,
      map: { title: ['orgtNm', 'disasterOverview'], externalId: 'disasterOverview', bodyFields: ['cateSeNm', 'sifLclsfNm', 'sifMclsfNm', 'sifSclsfNm', 'disasterType', 'orgtNm', 'situation', 'disasterOverview', 'disasterFactor', 'dcrsCntrplnCn'], labels: { cateSeNm: '구분', sifLclsfNm: '업종 대분류', sifMclsfNm: '업종 중분류(작업)', sifSclsfNm: '업종 소분류(단위작업)', disasterType: '재해종류', orgtNm: '기인물', situation: '고위험작업·상황', disasterOverview: '재해 개요', disasterFactor: '재해유발요인', dcrsCntrplnCn: '위험성 감소대책(예시)' } } }),
  },
  'datagokr-mfg-file': {
    feedUrl: 'https://api.odcloud.kr/api/15163146/v1/uddi:3c9aaf7a-965f-4531-9f31-d1049e13e115',
    collectConfig: JSON.stringify({ org: '한국산업안전보건공단', category: '재해사례', pageNoParam: 'page', pageSizeParam: 'perPage', json: false, itemsPath: 'data', totalPath: 'totalCount', pageSize: 200, maxPages: 6, map: { title: '재해구분(제목)', externalId: '재해구분(제목)' }, filterKeywords: ['레미콘', '콘크리트', '골재', '석산', '채석', '아스콘', '아스팔트', '크러셔', '파쇄', '컨베이어', '믹서', '사일로'] }),
  },
};
// 2026-12 운영 서버에서 확인한 공식 명세(데이터 상세 페이지 Swagger): 호출 주소·필수 고정값 callApiId·응답 항목명
const KOSHA_BOARD_PRESETS = {
  'datagokr-kosha-news': {
    feedUrl: 'https://apis.data.go.kr/B552468/news_api02/getNews_api02',
    collectConfig: JSON.stringify({ org: '한국산업안전보건공단', category: '재해사례', titlePrefix: '[사고사망 속보]', json: false, params: { callApiId: '1040' }, pageSize: 50, maxPages: 2, latestOnly: true,
      map: { title: 'keyword', externalId: 'arno', postedAtFromId: 'arno', occurredFromTitle: 'keyword', urlFromAttachment: true, bodyFields: ['keyword'], labels: { keyword: '사망사고 속보' }, attachments: [{ field: 'contents', name: '사망사고 속보 이미지', fromHtml: true }] } }),
  },
  'datagokr-kosha-disaster': {
    feedUrl: 'https://apis.data.go.kr/B552468/disaster_api02/getdisaster_api02',
    collectConfig: JSON.stringify({ org: '한국산업안전보건공단', category: '재해사례', titlePrefix: '[국내재해사례]', json: false, params: { callApiId: '1060' }, pageSize: 50, maxPages: 2, latestOnly: true,
      map: { title: 'keyword', externalId: 'boardno', postedAtFromId: 'boardno', bodyFields: ['business', 'keyword', 'contents', 'atcflcnt'], labels: { business: '업종(게시판 종류)', keyword: '제목', contents: '내용', atcflcnt: '첨부파일 건수' } } }),
  },
  'datagokr-kosha-guide': {
    feedUrl: 'https://apis.data.go.kr/B552468/koshaguide/getKoshaGuide',
    collectConfig: JSON.stringify({ org: '한국산업안전보건공단', category: '기술자료', titlePrefix: '[KOSHA GUIDE]', json: false, params: { callApiId: '1050' }, pageSize: 100, maxPages: 20,
      map: { title: ['techGdlnNo', 'techGdlnNm'], externalId: 'techGdlnNo', postedAt: 'techGdlnOfancYmd', url: 'fileDownloadUrl', bodyFields: ['techGdlnNo', 'techGdlnNm', 'techGdlnOfancYmd'], labels: { techGdlnNo: '기술지원규정 번호', techGdlnNm: '기술지원규정명', techGdlnOfancYmd: '공표일자' }, attachments: [{ field: 'fileDownloadUrl', name: 'KOSHA GUIDE 원문 파일' }] } }),
  },
};

// v2에서 등록한 SIF 세부 설정(응답 경로가 실제와 달라 0건) — 그대로면 v5 설정으로 교체
const SIF_V2_CONFIG = '{"org":"한국산업안전보건공단","category":"재해사례","params":{"callApiId":"1170","cateSeCd":"1","disasterOverview":"컨베이어"},"pageSize":50,"maxPages":2,"itemsPath":"response.body.items.item","totalPath":"response.body.totalCount","map":{"title":"disasterOverview","externalId":"disasterOverview"}}';
const SIF_V5_CONFIG = "{\"org\":\"한국산업안전보건공단\",\"category\":\"재해사례\",\"titlePrefix\":\"[SIF 고위험요인]\",\"json\":false,\"params\":{\"callApiId\":\"1170\",\"cateSeCd\":\"1\"},\"paramSets\":[{\"disasterOverview\":\"컨베이어\"},{\"disasterOverview\":\"믹서\"},{\"disasterOverview\":\"파쇄\"},{\"disasterOverview\":\"덤프\"}],\"pageSize\":30,\"maxPages\":1,\"map\":{\"title\":[\"orgtNm\",\"situation\"],\"externalId\":\"disasterOverview\",\"bodyFields\":[\"cateSeNm\",\"sifLclsfNm\",\"sifMclsfNm\",\"sifSclsfNm\",\"disasterType\",\"orgtNm\",\"situation\",\"disasterOverview\",\"disasterFactor\",\"dcrsCntrplnCn\"],\"labels\":{\"cateSeNm\":\"구분\",\"sifLclsfNm\":\"업종 대분류\",\"sifMclsfNm\":\"업종 중분류(작업)\",\"sifSclsfNm\":\"업종 소분류(단위작업)\",\"disasterType\":\"재해종류\",\"orgtNm\":\"기인물\",\"situation\":\"고위험작업·상황\",\"disasterOverview\":\"재해 개요\",\"disasterFactor\":\"재해유발요인\",\"dcrsCntrplnCn\":\"위험성 감소대책(예시)\"}}}";
// v3에서 등록한 세부 설정(그대로면 v4 설정으로 교체)
const V3_CONFIGS = ["{\"org\":\"한국산업안전보건공단\",\"category\":\"재해사례\",\"titlePrefix\":\"[사고사망 속보]\",\"json\":false,\"params\":{\"callApiId\":\"1040\"},\"pageSize\":50,\"maxPages\":2,\"latestOnly\":true,\"map\":{\"title\":\"keyword\",\"externalId\":\"arno\",\"url\":\"contents\",\"bodyFields\":[\"keyword\",\"contents\"],\"labels\":{\"keyword\":\"사망사고 속보\",\"contents\":\"속보 이미지\"},\"attachments\":[{\"field\":\"contents\",\"name\":\"사망사고 속보 이미지\"}]}}", "{\"org\":\"한국산업안전보건공단\",\"category\":\"재해사례\",\"titlePrefix\":\"[국내재해사례]\",\"json\":false,\"params\":{\"callApiId\":\"1060\"},\"pageSize\":50,\"maxPages\":2,\"latestOnly\":true,\"map\":{\"title\":\"keyword\",\"externalId\":\"boardno\",\"bodyFields\":[\"business\",\"keyword\",\"contents\",\"atcflcnt\"],\"labels\":{\"business\":\"업종(게시판 종류)\",\"keyword\":\"제목\",\"contents\":\"내용\",\"atcflcnt\":\"첨부파일 건수\"}}}"];
const DATAGOKR_MEMO = {
  'datagokr-fatal': '공식 명세: GET /B552468/sifArchive/view, 필수 callApiId=1170·cateSeCd·disasterOverview(검색어). 운영 확인(2026-12): cateSeCd=1이 전업종 사례를 반환하고, 응답 항목은 cateSeNm·sifLclsfNm~sifSclsfNm·orgtNm(기인물)·situation·disasterOverview·disasterFactor·dcrsCntrplnCn(감소대책 예시). 날짜가 없는 검색형 서비스라 세부 설정 paramSets의 검색어별로 조회해 새 사례만 추가합니다. 인증키: DATA_GO_KR_SERVICE_KEY(15161362 활용신청 필요).',
  'datagokr-mfg-file': '추가 설정 필요: ① 공공데이터포털 15163146 "산업재해 사례(업무상 사고사례)" 파일데이터의 "API 활용신청"(odcloud) → ② DATA_GO_KR_SERVICE_KEY 등록(공공데이터포털 인증키 공용) → ③ 사용으로 전환. 1회성 데이터라 최초 1회 수집 후에는 새 자료가 거의 없습니다. 원본 파일의 직접 다운로드 주소는 공개되어 있지 않아(로그인 필요) 파일 데이터 API를 사용합니다.',
};


// KOSHA 산업안전포털 공개 조회(2026-12 확인): 포털 화면 스크립트가 로그인 없이 호출하는 목록 API.
// robots.txt: portal.kosha.or.kr은 robots.txt 대신 화면(HTML)을 돌려줌(별도 제한 없음), oshri.kosha.or.kr은 "Allow: /".
const PORTAL_API = 'https://portal.kosha.or.kr/api';
const TBOARD_API = `${PORTAL_API}/compn24/auth/stdtboard/process.do`;
const tb = (o) => JSON.stringify({ kind: 'tboard', rowsPerPage: 10, maxPages: 3, ...o });
const PORTAL_SOURCES = [
  {
    key: 'kosha-oshri-report', name: '산업안전보건연구원 연구보고서 (KOSHA 포털 공개 조회)', category: '산업안전보건연구원', url: 'https://portal.kosha.or.kr/archive/research/Research-Data-Report1/Research-Data',
    feedUrl: `${PORTAL_API}/portal24/bizV/p/VCPDG04001/searchRschList`, collectConfig: JSON.stringify({ kind: 'research', org: '산업안전보건연구원', category: '연구·통계', titlePrefix: '[연구보고서]', rowsPerPage: 10, maxPages: 3 }),
    historyRange: '1989년 이후 전체(약 2,400건) — 최신 등록순 30건부터 확인, 이후 신규 등록분만 추가(등록일 항목 없음)', targets: '산업안전보건연구원 연구보고서(연구자·수행연도·중심어·요약)',
    automationNote: '산업안전보건연구원 누리집(oshri.kosha.or.kr)은 KOSHA 산업안전포털로 통합 운영되며 RSS·공식 Open API는 확인되지 않음. 포털 "연구보고서 > 연구자료" 화면이 호출하는 공개 조회 POST /api/portal24/bizV/p/VCPDG04001/searchRschList(로그인 불필요)를 사용. 응답: payload.list[rschRptpNo, rschRptpTtl, rschRptpRscrCn, rschRptpFlfmtYr, rschRptpKywdCn, rschRptpSmryCn], totalCount. 2026-12-18 개발 환경 연결 테스트: 전체 2,365건 조회 성공. 상세 링크: Research-Report-Detail1?rschRptpNo=번호. 등록일 항목이 없어 게시일은 "미확인"으로 저장.',
  },
  {
    key: 'kosha-edu-material', name: 'KOSHA 안전보건 자료실 — 교재/교안 (KOSHA 포털 공개 조회)', category: '한국산업안전보건공단', url: 'https://portal.kosha.or.kr/archive/cent-archive/master-arch/master-list5',
    feedUrl: `${PORTAL_API}/portal24/bizV/p/VCPDG01007/selectMediaList`, collectConfig: JSON.stringify({ kind: 'media', shpCd: '07', org: '한국산업안전보건공단', category: '교육자료', titlePrefix: '[교육자료]', skipTranslated: true, rowsPerPage: 20, maxPages: 5 }),
    backfill: '90일', historyRange: '전체 약 600건(교재/교안) — 등록일(contsRegYmd) 기준, 외국어 번역본 제외', targets: 'KOSHA 안전보건교육 교재·교안(실무길잡이·SIF 교안 등)',
    automationNote: '포털 "안전보건 자료실 > 전체 자료 > 교재/교안" 화면이 호출하는 공개 조회 POST /api/portal24/bizV/p/VCPDG01007/selectMediaList(shpCd=07). 응답: payload.list[medSeq, medName, medNote, medKeyword, contsRegYmd, langCrtrNtnltyNm], totalCount. 2026-12-18 개발 환경 연결 테스트: 612건 조회 성공. 같은 교안의 외국어 번역본(langCrtrNtnltyNm 있음)은 제외. 상세 링크: master-detail5?medSeq=번호&shpCd=07.',
  },
  {
    key: 'kras-data', name: 'KRAS 위험성평가 자료실 (KOSHA 포털 공개 조회)', category: '위험성평가 지원시스템(KRAS)', url: 'https://portal.kosha.or.kr/kras/evaluation/risk-data',
    feedUrl: TBOARD_API, collectConfig: tb({ bbsId: 'B2025080500003', pageUrl: '/kras/evaluation/risk-data', boardName: 'KRAS 위험성평가 자료실', org: '위험성평가 지원시스템(KRAS)', category: '위험성평가', titlePrefix: '[KRAS 자료실]' }),
    backfill: '1년', historyRange: '전체 약 50건 — 등록일 기준, 수정일시가 바뀌면 변경 이력으로 기록', targets: '위험성평가 안내서·제도 개편 안내·우수사례집·OPS',
    automationNote: 'KRAS는 KOSHA 산업안전포털 "KRAS(위험성평가)" 메뉴로 통합되어 있으며 자료실은 표준게시판(bbsId B2025080500003, 로그인 불필요). 포털 게시판 스크립트와 같은 형식으로 POST /api/compn24/auth/stdtboard/process.do(serviceId basicAccess) 호출. 응답: response.pstNoGrid·bbsPstGrid[pstNo, pstNm, regYmd, lastMdfcnDt], totalCnt. 2026-12-18 개발 환경 연결 테스트: 54건 조회 성공. 목록 API는 본문을 주지 않아 제목·게시일·수정일만 저장(AI 자동 분석 제외, 원문 확인 필요). "위험성평가 인정" 메뉴는 외부 링크라 별도 확인 필요.',
  },
  {
    key: 'kosha-ra-best', name: 'KOSHA 위험성평가 우수사례 (KOSHA 포털 공개 조회)', category: '한국산업안전보건공단', url: 'https://portal.kosha.or.kr/archive/cent-archive/knowhow/induestry-safety/type1',
    feedUrl: TBOARD_API, collectConfig: tb({ bbsId: 'B2025012000003', pageUrl: '/archive/cent-archive/knowhow/induestry-safety/type1', boardName: '노하우/사례 > 위험성평가 우수사례', org: '한국산업안전보건공단', category: '위험성평가', titlePrefix: '[위험성평가 우수사례]' }),
    backfill: '사용자 지정', backfillFrom: '2024-01-01', historyRange: '전체 약 180건 — 2024년 이후 등록분부터 저장(최근 게시가 드물어 1년으로는 0건)', targets: '위험성평가·안전보건관리체계 우수사례집',
    automationNote: '표준게시판 bbsId B2025012000003(로그인 불필요), 호출 방식은 KRAS 자료실과 같음. 2026-12-18 개발 환경 연결 테스트: 184건 조회 성공. 제목·게시일·수정일만 제공.',
  },
  {
    key: 'kosha-guide-notice', name: 'KOSHA GUIDE 알림마당 공지사항 (KOSHA 포털 공개 조회)', category: '한국산업안전보건공단', url: 'https://portal.kosha.or.kr/archive/resources/tech-support/revision/RevisionNoticePage',
    feedUrl: TBOARD_API, collectConfig: tb({ bbsId: 'B2025011500001', pageUrl: '/archive/resources/tech-support/revision/RevisionNoticePage', boardName: 'KOSHA GUIDE 알림마당 공지사항', org: '한국산업안전보건공단', category: '기술자료', titlePrefix: '[KOSHA GUIDE 공지]' }),
    backfill: '1년', historyRange: '전체 약 10여 건 — 제·개정 공표문·신구 연계표', targets: 'KOSHA GUIDE 제·개정 공표, 신·구 연계표',
    automationNote: '표준게시판 bbsId B2025011500001(로그인 불필요). 2026-12-18 개발 환경 연결 테스트: 13건 조회 성공. KOSHA GUIDE 목록 자체는 공공데이터포털 15144147 수집처에서 수집(중복 아님: 이 게시판은 제·개정 공표문·연계표).',
  },
  {
    key: 'kosha-critical-issue', name: 'KOSHA 중대사고 이슈리포트 (KOSHA 포털 공개 조회)', category: '한국산업안전보건공단', url: 'https://portal.kosha.or.kr/archive/disaster-case/disaster-collec/accident-collec/critical-issue',
    feedUrl: TBOARD_API, collectConfig: tb({ bbsId: 'B2025022104015', pageUrl: '/archive/disaster-case/disaster-collec/accident-collec/critical-issue', boardName: '재해사례집 > 중대사고 이슈리포트', org: '한국산업안전보건공단', category: '재해사례', titlePrefix: '[중대사고 이슈리포트]', maxPages: 1 }),
    backfill: '사용자 지정', backfillFrom: '2022-01-01', historyRange: '전체 10건(연 1회 내외 발간) — 2022년 이후 등록분 저장', targets: '중대사고 이슈리포트(재해사례집)',
    automationNote: '표준게시판 bbsId B2025022104015(로그인 불필요). 2026-12-18 개발 환경 연결 테스트: 10건 조회 성공. 업무상 사고사례 게시판은 공공데이터포털 15121001(국내재해사례) 수집처와 중복되어 추가하지 않음.',
  },
].map((d) => ({ method: 'KOSHA 산업안전포털 공개 조회(게시판·자료실)', active: true, automation: '연결 확인(운영 저장 확인 전)', memo: '공식 Open API가 아닌 포털 화면의 공개 조회 요청을 하루 1회 소량 호출합니다. 포털 구조가 바뀌면 "구조 변경 의심"으로 표시됩니다.', ...d }));

// e나라표준인증(국가기술표준원) KS 제·개정 — 공공데이터포털 15109174 "행정안전부_관보_국가표준 제·개정(기술표준원)" 공식 Open API.
// 명세(2026-12-19 데이터 상세 페이지 Swagger 확인): GET https://apis.data.go.kr/1741000/ApiNtnlStnd2Service/getApiNtnlStndList2
// 필수 serviceKey·pageNo·pageSize·reqFrom·reqTo·type(1=json), 선택 search(관보제목)·pblcnSearch·lawNmSearch.
// 응답 items.item[cntntSeqNo, cntntSj, hopePblictDt, pblcnInstNm, basisLawNm, crtnYn, rvsnRsnMainCn, pdfFilePath, detailPath]. 이용허락범위 제한 없음.
const KS_KEYWORDS = ['콘크리트', '레디믹스트', '레미콘', '골재', '시멘트', '아스팔트', '아스콘', '쇄석', '석재', '채석', '모르타르', '혼화', '플라이 애시', '슬래그'];
// 목록에는 고시 번호·제목만 있고 개별 KS 표준명이 없어 키워드 필터 없이 전체 저장(2026-12-19 사용자 결정).
// 원문 링크: e나라표준인증 상세 화면은 저작권정책상 링크 금지 → 공공데이터포털 API 안내 페이지를 고정 주소로 사용
const KATS_CONFIG = { org: '국가기술표준원', category: 'KS 표준', titlePrefix: '[KS 제·개정]', params: { type: '1', reqFrom: '{sinceYmd}', reqTo: '{todayYmd}' }, pageSizeParam: 'pageSize', pageSize: 100, maxPages: 10,
  itemsPath: 'response.items.item', totalPath: 'response.totalCount',
  bodyNote: '※ 목록 정보만 제공됩니다. 개정된 KS 표준명·내용은 e나라표준인증(www.standard.go.kr) KS 고시에서 고시 번호로 검색해 확인하세요.',
  map: { externalId: 'cntntSeqNo', title: 'cntntSj', postedAt: 'hopePblictDt', fixedUrl: 'https://www.data.go.kr/data/15109174/openapi.do', rawExclude: ['detailPath', 'pdfFilePath'], bodyFields: ['cntntSj', 'hopePblictDt', 'cmplatSeNm', 'pblcnInstNm', 'basisLawNm', 'crtnYn', 'rvsnRsnMainCn'], labels: { cntntSj: '관보 제목', hopePblictDt: '관보 발행일', cmplatSeNm: '구분', pblcnInstNm: '발행기관', basisLawNm: '근거법령', crtnYn: '정정 여부', rvsnRsnMainCn: '개정이유 및 주요내용' } } };
const KATS_SOURCE = {
  key: 'kats-ks-notice', name: '국가표준(KS) 제·개정 고시 — 관보 (공공데이터포털 Open API)', category: 'e나라표준인증', url: 'https://www.data.go.kr/data/15109174/openapi.do', method: '공식 Open API(공공데이터포털)',
  feedUrl: 'https://apis.data.go.kr/1741000/ApiNtnlStnd2Service/getApiNtnlStndList2',
  collectConfig: JSON.stringify(KATS_CONFIG),
  active: false, backfill: '90일', automation: '미확인',
  historyRange: '관보 발행일 기준(최초 90일) — KS 제·개정 고시 전체 저장(목록에 개별 표준명이 없어 업종 키워드로 거를 수 없음)', targets: 'KS 표준 제정·개정·폐지 고시(관보)',
  automationNote: '공공데이터포털 15109174 "행정안전부_관보_국가표준 제·개정(기술표준원)" 공식 Open API(이용허락범위 제한 없음, 개발계정 일 10,000건). 인증키는 공공데이터포털 공용 DATA_GO_KR_SERVICE_KEY 사용 — 15109174 활용신청이 되어 있어야 합니다. e나라표준인증(www.standard.go.kr)에는 RSS가 없고 KS 고시 목록은 공개 HTML 게시판으로만 제공됩니다.',
  memo: '고시 전체를 저장합니다(하루 1건 내외). 목록에는 고시 번호·제목만 있으므로 개정된 표준명은 e나라표준인증에서 고시 번호로 확인하세요. 원문 링크는 공공데이터포털 API 안내 페이지입니다(e나라표준인증 상세 화면은 저작권정책상 링크 금지).',
};

// 기존 기관 항목(수동) — 자동화 검증 결과 기록(값이 없을 때만)
const ORG_AUTOMATION = {
  고용노동부: { automation: '운영 수집·저장 확인', automationNote: '공식 RSS(https://www.moel.go.kr/rss/notice.do·policy.do·lawinfo.do)를 별도 수집처 3곳(고용노동부 공지사항·정책자료·법령정보 RSS)에서 자동 수집 중(2026-12 운영 서버 수집·저장 확인). 이 항목은 기관 바로가기용으로 수동 유지. moel.go.kr은 해외 접속을 차단해 개발 환경에서는 확인할 수 없고 운영 서버(서울 리전)에서만 확인 가능.' },
  한국산업안전보건공단: { automation: '연결 확인(운영 저장 확인 전)', automationNote: '자동 수집은 별도 수집처에서 수행: 중대재해 사이렌(포털 공개 조회, 운영 확인), 공공데이터포털 사고사망·국내재해사례·KOSHA GUIDE(Open API, 운영 확인), 교재/교안·위험성평가 우수사례·KOSHA GUIDE 공지·중대사고 이슈리포트(포털 공개 조회, 2026-12-18 추가). 이 항목은 기관 바로가기용으로 수동 유지.' },
  산업안전보건연구원: { automation: '연결 확인(운영 저장 확인 전)', automationNote: '누리집이 KOSHA 산업안전포털로 통합되어 RSS·Open API 없음. 연구보고서는 "산업안전보건연구원 연구보고서" 수집처(포털 공개 조회)에서 자동 수집. 이 항목은 기관 바로가기용으로 수동 유지.' },
  '위험성평가 지원시스템(KRAS)': { automation: '연결 확인(운영 저장 확인 전)', automationNote: 'KRAS 메뉴가 KOSHA 산업안전포털로 통합됨. 위험성평가 자료실은 "KRAS 위험성평가 자료실" 수집처(포털 공개 조회)에서 자동 수집. 인정·재인정 심사기준 안내는 별도 확인 필요(kras.kosha.or.kr은 해외 접속 차단으로 운영 서버에서 확인 예정). 이 항목은 기관 바로가기용으로 수동 유지.' },
  e나라표준인증: { automation: '미확인', automationNote: '확인 중: www.standard.go.kr 접속 허용 후 공식 Open API·RSS·KS 제·개정 고시 게시판 제공 여부와 이용정책을 확인합니다. 확인 전까지 수동 관리.' },
};
// 기존 자동 수집처 — 이미 확인된 검증 결과(값이 없을 때만)
const KEY_AUTOMATION = {
  'moel-notice': '운영 수집·저장 확인', 'moel-policy': '운영 수집·저장 확인', 'moel-lawinfo': '운영 수집·저장 확인', 'kosha-siren': '운영 수집·저장 확인',
  'datagokr-kosha-news': '운영 수집·저장 확인', 'datagokr-kosha-disaster': '운영 수집·저장 확인', 'datagokr-kosha-guide': '운영 수집·저장 확인',
  'datagokr-fatal': '연결 확인(운영 저장 확인 전)', 'datagokr-mfg-file': '추가 설정 필요', 'naver-news': '미확인',
};

// (v9) 2026-12-19 운영 서버(서울 리전) 수집·저장 테스트 결과 — setup이 기록한 값 그대로일 때만 갱신(사용자가 바꾼 값은 유지)
const PROD_VERIFIED = '운영 서버 2026-12-19 수집·저장 확인';
const V9_SOURCE_UPDATES = {
  'kosha-oshri-report': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 최신 30건 저장(전체 2,365건), 재실행 시 신규 0·변경 0(중복 제거 확인).` },
  'kosha-edu-material': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 최근 90일 등록분 20건 저장(전체 612건, 외국어 번역본 51건 제외), 재실행 시 신규 0·변경 0.` },
  'kras-data': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 최근 1년 등록분 9건 저장(전체 54건), 재실행 시 신규 0·변경 0. kras.kosha.or.kr는 운영 서버(서울)에서도 접속 거부(ECONNREFUSED) — 포털로 통합된 것으로 판단.` },
  'kosha-ra-best': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 2024-01-01 이후 등록분 31건 저장(전체 183건), 재실행 시 신규 0·변경 0.` },
  'kosha-guide-notice': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 최근 1년 등록분 8건 저장(전체 13건), 재실행 시 신규 0·변경 0.` },
  'kosha-critical-issue': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 2022-01-01 이후 등록분 5건 저장(전체 10건), 재실행 시 신규 0·변경 0.` },
  'kats-ks-notice': { from: '미확인', automation: '추가 설정 필요', add: '운영 서버 2026-12-19 연결 테스트: 공공데이터포털 응답 "SERVICE_KEY_IS_NOT_REGISTERED_ERROR(등록되지 않은 서비스키)". 필요한 조치: 공공데이터포털에서 15109174 "행정안전부_관보_국가표준 제·개정(기술표준원)" 활용신청(기존 인증키 그대로 사용) → 승인 후 이 수집처를 "사용"으로 전환하고 "수집 테스트"로 확인. www.standard.go.kr의 KS 고시 목록(공개 HTML)은 저작권정책상 DB 정보 무단 복제·세부화면 링크가 금지되어 자동 수집하지 않음.' },
};
const V9_ORG_UPDATES = {
  한국산업안전보건공단: { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 교재/교안·위험성평가 우수사례·KOSHA GUIDE 공지·중대사고 이슈리포트 수집처 모두 운영 저장 및 중복 제거 확인.` },
  산업안전보건연구원: { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: 연구보고서 30건 저장, 재실행 시 중복 0.` },
  '위험성평가 지원시스템(KRAS)': { from: '연결 확인(운영 저장 확인 전)', automation: '운영 수집·저장 확인', add: `${PROD_VERIFIED}: KRAS 위험성평가 자료실 9건 저장. 인정·재인정 심사기준은 고시 "사업장 위험성평가에 관한 지침"(법령·지침 자동 추적 대상, 국가법령정보센터 Open API)과 KRAS 자료실의 제도 안내로 확인 — 법령 API는 현재 OC 설정 확인 필요. kras.kosha.or.kr는 운영 서버(서울)에서도 접속 거부(ECONNREFUSED)되어 별도 감시 불가.` },
  e나라표준인증: { from: '미확인', automation: '추가 설정 필요', automationNote: '확인 결과(2026-12-19, 운영 서버): ① RSS 없음 ② 공식 Open API는 공공데이터포털 15109174 "행정안전부_관보_국가표준 제·개정(기술표준원)"(이용허락범위 제한 없음) — "국가표준(KS) 제·개정 고시 — 관보" 수집처로 등록했으나 현재 인증키가 이 API에 활용신청되지 않아 "등록되지 않은 서비스키" 응답 → 활용신청 후 사용 전환 필요 ③ www.standard.go.kr KS 고시 목록은 공개 HTML이지만 저작권정책(DB 정보 무단 복제·세부화면 링크 금지)으로 자동 수집하지 않음. 이 항목은 기관 바로가기용으로 수동 유지.' },
};
const LAW_V9 = { automation: '추가 설정 필요', automationNote: '운영 서버 2026-12-19 확인: LAW_API_OC는 전달되지만 국가법령정보센터가 "필수입력요소 검증에 실패하였습니다(필수 입력값이 존재하지 않습니다)"를 반환(임의 OC·예시 OC는 "사용자 정보 검증 실패"로 다르게 응답). open.law.go.kr 마이페이지에서 OPEN API 신청 승인 상태, 신청 API 종류(법령·행정규칙 목록/본문 조회), 서버 IP·도메인 등록을 확인해야 합니다. 이전에는 이 응답을 "법령을 찾지 못함"으로 잘못 표시하던 문제를 수정해 이제 수집 실패(설정 필요)로 표시됩니다.' };

// (v11) 2026-12-19 Referer(등록 도메인) 전송 수정 후 운영 서버 수집·저장 확인 — v9가 기록한 값 그대로일 때만 갱신
const LAW_V11 = { automation: '운영 수집·저장 확인', automationNote: '운영 서버 2026-12-19 수집·저장 확인: 국가법령정보센터는 요청의 Referer(등록 도메인 safteyintelligence.vercel.app)로 사용자를 검증합니다. Referer를 보내도록 수정한 뒤 법령 목록·본문 조회 정상 — 최근 1년 개정 이력 13건(산업안전보건법 4, 시행령 3, 시행규칙 5, 사업장 위험성평가에 관한 지침 1) 저장·비교 완료, 재실행 시 중복 0. (이전 기록: OC는 전달되지만 "필수입력요소 검증에 실패" 응답 — 원인은 Referer 누락이었음)' };
const KRAS_LAW_OLD = '법령 API는 현재 OC 설정 확인 필요';
const KRAS_LAW_NEW = '법령 API는 2026-12-19 운영 수집 확인';

export const DEFAULT_SOURCES = [
  {
    key: 'moel-notice', name: '고용노동부 공지사항 (RSS)', category: '고용노동부', url: 'https://www.moel.go.kr/news/notice/noticeList.do', method: 'RSS/Atom 자동',
    feedUrl: 'https://www.moel.go.kr/rss/notice.do', collectConfig: '{"org":"고용노동부","category":"기관 공지"}', active: true,
    historyRange: '피드에 최근 게시물(약 10건)만 제공 — 과거 자료는 원문 게시판에서 확인', targets: '고용노동부 공지사항(공고·모집·명단공표 등)',
    memo: '공식 RSS(https://www.moel.go.kr/rss/notice.do). 제목·링크·게시일만 제공되며 본문은 원문 링크에서 확인합니다.',
  },
  {
    key: 'moel-policy', name: '고용노동부 정책자료 (RSS)', category: '고용노동부', url: 'https://www.moel.go.kr', method: 'RSS/Atom 자동',
    feedUrl: 'https://www.moel.go.kr/rss/policy.do', collectConfig: '{"org":"고용노동부","category":"정책·감독 동향"}', active: true,
    historyRange: '피드에 최근 게시물만 제공', targets: '정책자료·감독 동향',
    memo: '공식 RSS 주소(사용자 지정). 운영 서버에서 연결 결과를 확인하세요.',
  },
  {
    key: 'moel-lawinfo', name: '고용노동부 법령정보 (RSS)', category: '고용노동부', url: 'https://www.moel.go.kr', method: 'RSS/Atom 자동',
    feedUrl: 'https://www.moel.go.kr/rss/lawinfo.do', collectConfig: '{"org":"고용노동부","category":"입법·행정예고"}', active: true,
    historyRange: '피드에 최근 게시물만 제공', targets: '입법·행정예고, 고시·훈령·예규, 법령 정보',
    memo: '공식 RSS 주소(사용자 지정). 입법예고 자료는 확정 법령이 아니므로 "입법·행정예고"로 분류됩니다.',
  },
  {
    key: 'kosha-siren', name: 'KOSHA 중대재해 발생 알림(중대재해 사이렌)', category: '한국산업안전보건공단', url: 'https://portal.kosha.or.kr/archive/imprtnDsstrAlrame/CSADV50000', method: 'KOSHA 중대재해 사이렌(포털 공개 조회)',
    feedUrl: 'https://portal.kosha.or.kr/api/portal24/bizC/p/CSADV50000/selectImprtnDsstrSirnList', collectConfig: '{"org":"한국산업안전보건공단","rowsPerPage":8,"maxPages":6}', active: true,
    historyRange: '2019년 이후 전체 목록(900건 이상) — 최초 수집은 설정한 기간만', targets: '중대재해 발생 알림(업종·재해유형은 이미지 카드)',
    memo: '산업안전포털 화면이 사용하는 공개 목록 조회와 같은 요청(로그인 불필요)을 하루 1회 소량으로 호출합니다. 공식 Open API가 아니므로 포털 구조가 바뀌면 실패할 수 있습니다. 알림 내용은 이미지라 텍스트·AI 분석 대상에서 제외되며 원문에서 확인해야 합니다.',
  },
  {
    key: 'datagokr-fatal', name: '공공데이터포털 — 사망사고 고위험요인(SIF) 아카이브 (Open API)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15161362/openapi.do', method: '공식 Open API(공공데이터포털)',
    ...DATAGOKR_PRESETS['datagokr-fatal'], active: false,
    historyRange: '검색어에 일치하는 재해사례 전체(날짜 없음 — 신규 사례만 추가 저장)', targets: '사망·중상해 사례의 고위험작업·재해유발요인·감소대책(예시)',
    memo: DATAGOKR_MEMO['datagokr-fatal'],
  },
  {
    key: 'datagokr-mfg-file', name: '공공데이터포털 — 산업재해 사례(업무상 사고사례) (파일데이터 API)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15163146/fileData.do', method: '공식 Open API(공공데이터포털)',
    ...DATAGOKR_PRESETS['datagokr-mfg-file'], active: false,
    historyRange: '2026-09-03 기준 1회성 데이터(약 1,100건) — 키워드 일치 행만 저장', targets: '제조업 사고사례 중 레미콘·석산·아스콘 관련 키워드 행',
    memo: DATAGOKR_MEMO['datagokr-mfg-file'],
  },
  {
    key: 'datagokr-kosha-news', name: '공공데이터포털 — 사고사망 게시판 정보 조회서비스 (Open API)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15119137/openapi.do', method: '공식 Open API(공공데이터포털)',
    ...KOSHA_BOARD_PRESETS['datagokr-kosha-news'], active: true, backfill: '30일',
    historyRange: '최신 게시물부터 최대 100건(게시일 항목 없음 — 번호로 중복 확인)', targets: 'KOSHA 사망사고 속보(내용·속보 이미지 링크)',
    memo: '공식 명세: GET /B552468/news_api02/getNews_api02, 필수 callApiId=1040(고정값). 응답 항목: arno(번호), keyword(속보 내용), contents(속보 이미지 링크). 게시일 항목이 없어 매번 최신 2쪽만 확인하고 번호로 중복을 걸러냅니다. 인증키: DATA_GO_KR_SERVICE_KEY(공공데이터포털 15119137 활용신청 필요).',
  },
  {
    key: 'datagokr-kosha-disaster', name: '공공데이터포털 — 국내재해사례 게시판 정보 조회서비스 (Open API)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15121001/openapi.do', method: '공식 Open API(공공데이터포털)',
    ...KOSHA_BOARD_PRESETS['datagokr-kosha-disaster'], active: true, backfill: '30일',
    historyRange: '최신 게시물부터 최대 100건(게시일 항목 없음 — 게시판 번호로 중복 확인)', targets: 'KOSHA 국내재해사례(업종·제목·내용)',
    memo: '공식 명세: GET /B552468/disaster_api02/getdisaster_api02, 필수 callApiId=1060(고정값), 선택 business(게시판 종류, 예: 제조업)·keyword(제목 검색). 응답 항목: boardno, business, keyword, contents, atcflcnt. 업종을 좁히려면 세부 설정 params에 business를 추가하세요. 인증키: DATA_GO_KR_SERVICE_KEY(15121001 활용신청 필요).',
  },
  {
    key: 'datagokr-kosha-guide', name: '공공데이터포털 — 기술지원규정(KOSHA GUIDE) 조회서비스 (Open API)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15144147/openapi.do', method: '공식 Open API(공공데이터포털)',
    ...KOSHA_BOARD_PRESETS['datagokr-kosha-guide'], active: true, backfill: '1년',
    historyRange: '공표일자 기준(최초 수집 1년) — 같은 규정 번호의 공표일·명칭이 바뀌면 변경 이력으로 기록', targets: 'KOSHA GUIDE 번호·명칭·공표일자·원문 파일',
    memo: '공식 명세: GET /B552468/koshaguide/getKoshaGuide, 필수 callApiId=1050(고정값), 선택 techGdlnNm·techGdlnNo·ofancYmd. 응답 항목: techGdlnNo, techGdlnNm, techGdlnOfancYmd(공표일자), fileDownloadUrl. 인증키: DATA_GO_KR_SERVICE_KEY(15144147 활용신청 필요).',
  },
  {
    key: 'naver-news', name: '안전 뉴스 검색 (네이버 검색 API)', category: '안전 전문 언론', url: 'https://developers.naver.com/docs/serviceapi/search/news/news.md', method: '뉴스 검색 API(네이버)',
    feedUrl: 'https://openapi.naver.com/v1/search/news.json', collectConfig: '{"queries":["레미콘 중대재해","석산 사고","채석장 사고","아스콘 공장 사고","산업안전보건법 개정","위험성평가 지침"],"display":20}', active: false,
    historyRange: '검색 결과 최신순(검색어당 최대 100건)', targets: '레미콘·석산·아스콘 관련 안전 뉴스',
    memo: '추가 설정 필요: 네이버 개발자센터(developers.naver.com) → Application 등록(검색 API 선택) → Client ID/Secret을 Vercel 환경변수 NAVER_CLIENT_ID / NAVER_CLIENT_SECRET로 등록 후 사용으로 전환. 일 25,000회 호출 한도.',
  },
  {
    key: 'manual-url', name: '수동 URL 등록', category: '기타', url: '', method: '수동 URL 등록', feedUrl: '', collectConfig: '', active: true,
    historyRange: '해당 없음', targets: '담당자가 직접 등록한 공개 웹페이지',
    memo: '자동 정보 수집함의 "URL로 추가"로 등록한 자료가 이 수집처로 분류됩니다.',
  },
  ...PORTAL_SOURCES,
  KATS_SOURCE,
];

let applied = 0;
export async function ensureCollectSetup({ force = false } = {}) {
  if (!force && applied >= VERSION) return { ok: true, skipped: true };
  const ref = fdb().doc('meta/collect_setup');
  const snap = await ref.get();
  const cur = snap.exists ? snap.data() : {};
  if (!force && (cur.version || 0) >= VERSION) { applied = cur.version; return { ok: true, skipped: true }; }
  if (!allRecords({ type: 'source' }).length) return { ok: false, skipped: true, reason: '초기 설정 전' };
  const done = [];
  // 1) 법령 자동 추적
  for (const law of allRecords({ type: 'law' })) {
    if (!TRACK_LAWS.includes(law.data.name) || law.data.track !== undefined) continue;
    updateRecord(law.id, { track: true, lawTarget: ADMIN_RULES.has(law.data.name) ? '행정규칙' : '법령' }, { action: 'collect-setup' });
    done.push(`법령 추적: ${law.data.name}`);
  }
  // 2) 국가법령정보센터 수집처 → 공식 Open API
  const sources = allRecords({ type: 'source', includeDeleted: true });
  const lawSrc = sources.find((s) => !s.deletedAt && s.data.name === '국가법령정보센터');
  if (lawSrc && (lawSrc.data.method || '수동') === '수동') {
    updateRecord(lawSrc.id, {
      method: LAW_METHOD, feedUrl: 'https://www.law.go.kr/DRF/lawSearch.do', active: true,
      historyRange: '현행 법령·행정규칙과 시행 예정 법령(최초 확인 시 현재 버전을 기준본으로 저장)',
      ...(lawSrc.data.memo === SEED_MEMO || !lawSrc.data.memo ? { memo: '공식 Open API(open.law.go.kr). 법령·지침 메뉴에서 "자동 추적"이 켜진 법령의 공포·개정 여부를 확인하고 조문을 비교합니다. Vercel 환경변수 LAW_API_OC(공동활용 신청 시 등록한 OC 값)가 필요합니다.' } : {}),
    }, { action: 'collect-setup' });
    done.push('국가법령정보센터 → 공식 Open API');
  }
  // 3) 기존 수동 수집처 메모 안내(기본 메모일 때만)
  for (const s of sources) {
    if (s.deletedAt || s.data.memo !== SEED_MEMO) continue;
    if (['한국산업안전보건공단', '산업안전보건연구원', '위험성평가 지원시스템(KRAS)', 'e나라표준인증'].includes(s.data.name)) {
      updateRecord(s.id, { memo: '공식 RSS·Open API가 확인되지 않아 수동 관리합니다(추가 설정 필요). 공식 피드나 수집이 허용된 공개 게시판 주소가 확인되면 수집 방식과 수집 주소를 입력하세요.' }, { action: 'collect-setup' });
    }
  }
  // 4) 기본 수집처 추가(이미 같은 키·같은 수집 주소가 있으면 건너뜀)
  for (const d of DEFAULT_SOURCES) {
    const exists = sources.some((s) => s.data.setupKey === d.key || (d.feedUrl && d.feedUrl !== TBOARD_API && s.data.feedUrl === d.feedUrl) || (d.method === '수동 URL 등록' && s.data.method === d.method));
    if (exists) continue;
    const { key, ...data } = d;
    await createRecord('source', { intervalHours: 24, backfill: '30일', ...data }, { extra: { setupKey: key } });
    done.push(`수집처 추가: ${d.name}`);
  }
  // 5) (v2) 공공데이터포털 수집처: 확인된 호출 주소·세부 설정 채우기(주소가 비어 있을 때만 — 사용자가 입력한 값은 유지)
  for (const s of allRecords({ type: 'source' })) {
    const preset = DATAGOKR_PRESETS[s.data.setupKey];
    if (!preset || s.data.feedUrl) continue;
    updateRecord(s.id, { ...preset, method: '공식 Open API(공공데이터포털)', ...(s.data.memo?.startsWith('추가 설정 필요') ? { memo: DATAGOKR_MEMO[s.data.setupKey] } : {}) }, { action: 'collect-setup' });
    done.push(`공공데이터포털 호출 주소 설정: ${s.data.name}`);
  }
  // 6) (v4) 공공데이터포털 KOSHA 게시판: 운영 응답 확인 후 보완한 설정(게시일·발생일·이미지 링크)으로 교체(사용자가 세부 설정을 바꾸지 않았을 때만)
  for (const s of allRecords({ type: 'source' })) {
    const preset = KOSHA_BOARD_PRESETS[s.data.setupKey];
    if (!preset || s.data.collectConfig === preset.collectConfig || !V3_CONFIGS.includes(s.data.collectConfig)) continue;
    updateRecord(s.id, { collectConfig: preset.collectConfig }, { action: 'collect-setup' });
    done.push(`세부 설정 보완: ${s.data.name}`);
  }
  // 7) (v5·v6) SIF 아카이브: 응답 경로 수정·검색어별 조회(사용자가 세부 설정을 바꾸지 않았을 때만)
  for (const s of allRecords({ type: 'source' })) {
    if (s.data.setupKey !== 'datagokr-fatal' || ![SIF_V2_CONFIG, SIF_V5_CONFIG].includes(s.data.collectConfig)) continue;
    updateRecord(s.id, { collectConfig: DATAGOKR_PRESETS['datagokr-fatal'].collectConfig, ...(s.data.memo?.startsWith('추가 설정 필요') ? { memo: DATAGOKR_MEMO['datagokr-fatal'] } : {}), historyRange: '검색어(컨베이어·믹서·파쇄·덤프)별 최대 30건 — 날짜 없음, 신규 사례만 추가' }, { action: 'collect-setup' });
    done.push(`세부 설정 보완: ${s.data.name}`);
  }
  // 8) (v7) 자동화 검증 결과 기록(값이 없을 때만 — 사용자가 입력한 값은 유지)
  for (const s of allRecords({ type: 'source' })) {
    if (s.data.automation) continue;
    const org = (s.data.method || '수동') === '수동' ? ORG_AUTOMATION[s.data.name] : null;
    if (org) { updateRecord(s.id, org, { action: 'collect-setup' }); done.push(`자동화 검증 결과 기록: ${s.data.name}`); continue; }
    const st = KEY_AUTOMATION[s.data.setupKey];
    if (st) updateRecord(s.id, { automation: st }, { action: 'collect-setup' });
  }
  // 9) (v9) 운영 수집·저장 테스트 결과 반영(setup이 기록한 상태 그대로일 때만)
  if ((cur.version || 0) < 9) {
    for (const s of allRecords({ type: 'source' })) {
      const u = V9_SOURCE_UPDATES[s.data.setupKey] || ((s.data.method || '수동') === '수동' ? V9_ORG_UPDATES[s.data.name] : null);
      if (u && (s.data.automation || '미확인') === u.from) {
        updateRecord(s.id, { automation: u.automation, automationNote: u.automationNote || [s.data.automationNote, u.add].filter(Boolean).join('\n') }, { action: 'collect-setup' });
        done.push(`자동화 검증 결과 갱신: ${s.data.name} → ${u.automation}`);
      }
      if (s.data.method === LAW_METHOD && !s.data.automation) {
        updateRecord(s.id, LAW_V9, { action: 'collect-setup' });
        done.push(`자동화 검증 결과 기록: ${s.data.name} → ${LAW_V9.automation}`);
      }
    }
  }
  // 10) (v10) 기관 바로가기(수동) 항목의 옛 안내 메모 교체 — setup이 넣은 문구 그대로일 때만
  const OLD_ORG_MEMO = '공식 RSS·Open API가 확인되지 않아 수동 관리합니다(추가 설정 필요). 공식 피드나 수집이 허용된 공개 게시판 주소가 확인되면 수집 방식과 수집 주소를 입력하세요.';
  for (const s of allRecords({ type: 'source' })) {
    if ((s.data.method || '수동') !== '수동' || ![OLD_ORG_MEMO, SEED_MEMO].includes(s.data.memo) || !ORG_AUTOMATION[s.data.name]) continue;
    updateRecord(s.id, { memo: '기관 바로가기 항목(수동). 자동 수집 여부와 근거는 "자동화 검증" 메모를 참고하세요.' }, { action: 'collect-setup' });
    done.push(`안내 메모 갱신: ${s.data.name}`);
  }
  // 11) (v11) 국가법령정보센터 연결 확인 결과 반영
  if ((cur.version || 0) < 11) {
    for (const s of allRecords({ type: 'source' })) {
      if (s.data.method === LAW_METHOD && s.data.automation === LAW_V9.automation && s.data.automationNote === LAW_V9.automationNote) {
        updateRecord(s.id, LAW_V11, { action: 'collect-setup' });
        done.push(`자동화 검증 결과 갱신: ${s.data.name} → ${LAW_V11.automation}`);
      } else if (typeof s.data.automationNote === 'string' && s.data.automationNote.includes(KRAS_LAW_OLD)) {
        updateRecord(s.id, { automationNote: s.data.automationNote.replace(KRAS_LAW_OLD, KRAS_LAW_NEW) }, { action: 'collect-setup' });
        done.push(`자동화 검증 메모 갱신: ${s.data.name}`);
      }
    }
  }
  // 12) (v12) KS 고시(관보) API 활용신청 후 운영 연결 확인 — 저장은 아직 확인 전이므로 "연결 확인"까지만
  if ((cur.version || 0) < 12) {
    const KS_NOTE = '운영 서버 2026-12-19 재확인(활용신청 후): 인증키 정상, 최근 90일 KS 고시 99건 응답 확인(응답 구조 response.items.item 대응 수정). 다만 목록에는 고시 번호·제목("한국산업표준 개정 예고" 등)만 있고 개별 KS 표준명은 없어, 레미콘·석산·아스콘 키워드 필터로는 저장 대상 0건 — 저장 방식 결정 전까지 "사용 안 함" 유지.';
    for (const s of allRecords({ type: 'source' })) {
      const isKats = s.data.setupKey === 'kats-ks-notice';
      const isOrg = (s.data.method || '수동') === '수동' && s.data.name === 'e나라표준인증';
      if ((isKats || isOrg) && s.data.automation === '추가 설정 필요') {
        updateRecord(s.id, { automation: '연결 확인(운영 저장 확인 전)', automationNote: [s.data.automationNote, KS_NOTE].filter(Boolean).join('\n') }, { action: 'collect-setup' });
        done.push(`자동화 검증 결과 갱신: ${s.data.name} → 연결 확인(운영 저장 확인 전)`);
      }
    }
  }
  // 13) (v13) KS 고시: 사용자 결정에 따라 키워드 필터 없이 전체 저장으로 전환하고 사용 시작 — setup이 넣은 키워드 목록 그대로일 때만
  if ((cur.version || 0) < 13) {
    for (const s of allRecords({ type: 'source' })) {
      if (s.data.setupKey !== 'kats-ks-notice') continue;
      let c = null; try { c = JSON.parse(s.data.collectConfig || '{}'); } catch { c = null; }
      if (!c || JSON.stringify(c.filterKeywords || []) !== JSON.stringify(KS_KEYWORDS)) continue;
      updateRecord(s.id, { collectConfig: JSON.stringify(KATS_CONFIG), active: true, historyRange: KATS_SOURCE.historyRange, memo: KATS_SOURCE.memo }, { action: 'collect-setup' });
      done.push(`수집 방식 변경: ${s.data.name} → 고시 전체 저장, 사용 시작`);
    }
  }
  // 14) (v14) 자동 초안 법령 변경사항의 시행 단계를 조문별 시행일 기준으로 다시 계산(일부 시행 구분)
  if ((cur.version || 0) < 14) { const n = refreshLawStages(); if (n) done.push(`시행 단계 재계산: ${n}건`); }
  // 15) (v15) 2단계 기준정보: 업종별 공정·설비·공통 위험요인 "선택 목록" 등록(사업장·담당자는 만들지 않음, 같은 이름이 있으면 건너뜀)
  if ((cur.version || 0) < 15) { const c = await seedMasters(); const n = c.process + c.equipment + c.hazard; if (n) done.push(`기준정보 기본 목록 등록: 공정 ${c.process}·설비 ${c.equipment}·위험요인 ${c.hazard}건`); }
  await commit();
  if ((cur.version || 0) < 16) { const r = await deployRules().catch((e) => ({ error: e.message })); done.push(`보안 규칙 재배포(사업장 담당자 첨부 허용): ${JSON.stringify(r)}`); }
  await ref.set({ version: VERSION, at: now(), done }, { merge: true });
  applied = VERSION;
  return { ok: true, done };
}
