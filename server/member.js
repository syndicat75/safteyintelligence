// 공개 기관의 자동 수집 원문만 제공한다. 사내 메모·분석·첨부·관리번호는 출력하지 않는다.
// 4.0-D: 화면에서 숨기는 방식이 아니라, 서버가 공개용 필드만 골라 별도 응답을 만든다.
import crypto from 'node:crypto';

const agencies = new Map([
  ['law.go.kr', '국가법령정보센터'], ['moel.go.kr', '고용노동부'],
  ['kosha.or.kr', '한국산업안전보건공단'], ['korea.kr', '정책브리핑'],
]);
const agencyOf = (host) => {
  const h = host.replace(/^www\./, '');
  if (agencies.has(h)) return agencies.get(h);
  for (const [d, name] of agencies) if (h.endsWith(`.${d}`)) return name; // portal.kosha.or.kr 등 기관 하위 주소
  return null;
};
const SECRET_PARAM = /key|token|secret|auth|session|password|signature|^oc$/i;
// 공개 식별자: 내부 관리번호·레코드 번호 대신 원문 주소의 해시를 사용한다.
export const pidOf = (url) => crypto.createHash('sha256').update(String(url)).digest('hex').slice(0, 16);

// 공개 제공 가능한 원문 주소인지(https, 공공기관, 인증값·계정정보 없음)
export function safePublicUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  const agency = agencyOf(url.hostname);
  if (!agency || url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if ([...url.searchParams.keys()].some((k) => SECRET_PARAM.test(k))) return null;
  return { url, agency };
}

const DATE = /^\d{4}-\d\d-\d\d$/;
const okDate = (v) => (DATE.test(String(v || '')) ? String(v) : '');

// 공개 피드용 항목. opts.showAi: 관리자가 공개 AI 요약 표시를 허용한 경우만 AI 요약(검토 전 초안) 포함
// opts.guest: 비회원 요청이면 관리자가 '비회원 공개'로 지정한 자료만
export function publicFeed(records, { showAi = false, guest = false, limit = 300 } = {}) {
  const items = new Map();
  for (const rec of records) {
    const { data: d, demo, deletedAt } = rec;
    if (demo || deletedAt || !d?.sourceId || !d.firstSeenAt || d.status === '제외' || !d.title) continue;
    if (d.pubVisibility === 'suspended') continue; // 공개 중지: 목록·검색·스크랩·상세 어디에도 내보내지 않는다
    if (guest && d.pubVisibility !== 'public') continue;
    const ok = safePublicUrl(d.url);
    if (!ok) continue;
    const href = ok.url.href;
    const date = [d.publishedAt, d.collectedAt].find((v) => DATE.test(v)) || '';
    const summary = typeof d.pubSummary === 'string' && d.pubSummary.trim() ? d.pubSummary.trim().slice(0, 1200) : '';
    const aiSummary = !summary && showAi && d.ai?.summary && d.aiStatus === '완료' ? String(d.ai.summary).slice(0, 800) : '';
    items.set(href, {
      pid: pidOf(href), title: String(d.title).slice(0, 300), date, agency: ok.agency, url: href,
      category: String(d.category || '').slice(0, 40), industries: (d.industries || []).slice(0, 6).map(String), tags: (d.tags || []).slice(0, 8).map(String),
      priority: ['긴급', '중요', '일반', '참고'].includes(d.priority) ? d.priority : '일반',
      collectedAt: okDate(d.collectedAt), effectiveAt: okDate(d.effectiveAt), promulgatedAt: okDate(d.promulgatedAt), occurredAt: okDate(d.occurredAt),
      summary, summaryKind: summary ? '관리자 확인 요약' : aiSummary ? 'AI 요약(검토 전 초안)' : '', ...(aiSummary ? { summary: aiSummary } : {}),
      updated: !!d.changed, public: d.pubVisibility === 'public',
    });
  }
  return [...items.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)).slice(0, limit);
}

// 기존(32beee6) 응답 형태 유지: 제목·날짜·기관·주소 4개 필드
export function publicArticles(records) {
  return publicFeed(records).map(({ title, date, agency, url }) => ({ title, date, agency, url }));
}
