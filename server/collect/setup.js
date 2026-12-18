// 자동 정보 모니터링 기본 설정(한 번만 적용, 버전 관리). 사용자가 수정한 값은 덮어쓰지 않는다.
// - 기본 법령 7건: 국가법령정보센터 자동 추적 켜기
// - 국가법령정보센터 수집처: 공식 Open API 방식으로 전환
// - 공식 RSS·공개 조회·Open API 수집처 추가(검증 상태를 메모에 기록)
import { fdb } from '../firebase.js';
import { allRecords, createRecord, updateRecord, commit, now } from '../store.js';

const VERSION = 1;
const LAW_METHOD = '공식 Open API(국가법령정보센터)';
const SEED_MEMO = 'RSS/Atom 피드 주소는 기관에서 공식 제공 여부를 확인한 후 입력하세요.';
const ADMIN_RULES = new Set(['사업장 위험성평가에 관한 지침']);
const TRACK_LAWS = ['산업안전보건법', '산업안전보건법 시행령', '산업안전보건법 시행규칙', '산업안전보건기준에 관한 규칙', '중대재해 처벌 등에 관한 법률', '중대재해 처벌 등에 관한 법률 시행령', '사업장 위험성평가에 관한 지침'];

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
    key: 'datagokr-fatal', name: '공공데이터포털 — 사망사고 고위험요인 아카이브 (Open API)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15161362/openapi.do', method: '공식 Open API(공공데이터포털)',
    feedUrl: '', collectConfig: '', active: false,
    historyRange: 'API 제공 범위(활용신청 후 확인)', targets: '사망사고 고위험요인(업종·작업·기인물별)',
    memo: '추가 설정 필요: ① 공공데이터포털에서 이 API 활용신청 → ② 발급된 일반 인증키(Decoding)를 Vercel 환경변수 DATA_GO_KR_SERVICE_KEY로 등록 → ③ 상세 페이지의 요청 주소(End Point)와 응답 항목을 수집 주소·세부 설정에 입력 후 사용으로 전환.',
  },
  {
    key: 'datagokr-mfg-file', name: '공공데이터포털 — 제조업 산업재해 사례 (파일데이터)', category: '한국산업안전보건공단', url: 'https://www.data.go.kr/data/15163146/fileData.do', method: '공개 데이터 파일',
    feedUrl: '', collectConfig: '{"filterKeywords":["레미콘","콘크리트","골재","석산","채석","아스콘","아스팔트","크러셔","파쇄","컨베이어","믹서","사일로"],"maxRows":300}', active: false,
    historyRange: '파일 전체(갱신 주기는 데이터 상세 페이지 참조)', targets: '제조업 재해사례 중 레미콘·석산·아스콘 관련 키워드 행',
    memo: '추가 설정 필요: 데이터 상세 페이지의 파일 다운로드 주소(또는 파일데이터 Open API 주소)를 수집 주소에 입력하고 사용으로 전환하세요. 파일 형식(CSV/XLSX)은 자동 인식합니다.',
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
    await createRecord('source', { ...data, intervalHours: 24, backfill: '30일' }, { extra: { setupKey: key } });
    done.push(`수집처 추가: ${d.name}`);
  }
  await commit();
  await ref.set({ version: VERSION, at: now(), done }, { merge: true });
  applied = VERSION;
  return { ok: true, done };
}
