// 자동 정보 모니터링 기본 설정(한 번만 적용, 버전 관리). 사용자가 수정한 값은 덮어쓰지 않는다.
// - 기본 법령 7건: 국가법령정보센터 자동 추적 켜기
// - 국가법령정보센터 수집처: 공식 Open API 방식으로 전환
// - 공식 RSS·공개 조회·Open API 수집처 추가(검증 상태를 메모에 기록)
import { fdb } from '../firebase.js';
import { allRecords, createRecord, updateRecord, commit, now } from '../store.js';

const VERSION = 6;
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
    const exists = sources.some((s) => s.data.setupKey === d.key || (d.feedUrl && s.data.feedUrl === d.feedUrl) || (d.method === '수동 URL 등록' && s.data.method === d.method));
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
  await commit();
  await ref.set({ version: VERSION, at: now(), done }, { merge: true });
  applied = VERSION;
  return { ok: true, done };
}
