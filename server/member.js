// 공개 기관의 자동 수집 원문만 제공한다. 사내 메모·분석·첨부·관리번호는 출력하지 않는다.
const agencies = new Map([
  ['law.go.kr', '국가법령정보센터'], ['moel.go.kr', '고용노동부'],
  ['kosha.or.kr', '한국산업안전보건공단'], ['korea.kr', '정책브리핑'],
]);
export function publicArticles(records) {
  const items = new Map();
  for (const { data: d, demo, deletedAt } of records) {
    if (demo || deletedAt || !d?.sourceId || !d.firstSeenAt || d.status === '제외' || !d.title) continue;
    let url;
    try { url = new URL(d.url); } catch { continue; }
    const agency = agencies.get(url.hostname.replace(/^www\./, ''));
    if (!agency || url.protocol !== 'https:' || url.username || url.password || url.port) continue;
    if ([...url.searchParams.keys()].some(k => /key|token|secret|auth|session|password|signature|^oc$/i.test(k))) continue;
    const date = [d.publishedAt, d.collectedAt].find(v => /^\d{4}-\d\d-\d\d$/.test(v)) || '';
    items.set(url.href, { title: String(d.title).slice(0, 300), date, agency, url: url.href });
  }
  return [...items.values()].sort((a,b) => b.date.localeCompare(a.date)).slice(0, 300);
}
