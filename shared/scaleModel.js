// 4.5-O 규모별 성능·비용 모의분석(계산 모델 — 실제 대량 데이터를 만들지 않음).
// 단위값은 코드 구조(docs/PHASE4_COST_REPORT.md 4절)와 4.3-B 에뮬레이터 측정 응답 크기를 근거로 한 가정이며, 운영 실측이 아니다.
export const SCALE_ASSUME = {
  activeRate: 0.3,        // 하루 접속 회원 비율(가정)
  feedPerDay: 3,          // 접속 회원 1명의 하루 피드 조회(가정)
  scrapsPerMember: 20,    // 회원 1명 평균 스크랩(가정)
  stateReadPer: 1,        // 로그인 상태 확인 1회당 회원 문서 읽기(30초 캐시)
  itemKB: 0.6,            // 사내 첫 화면(/api/bootstrap) 자료 1건 크기(측정: 1만 건 약 6MB)
  memberRowKB: 0.29,      // 관리자 회원 목록 1명 크기(측정: 1,000명 약 292KB)
  adminViewsPerDay: 5,    // 관리자 회원 목록 열람(가정, 60초 캐시 적중 제외)
  scrapCacheHit: 0.7,     // 4.5-O 스크랩 캐시 적중률(가정: 같은 인스턴스 60초 안 재조회)
};
const SCALES = [{ members: 10, items: 10000 }, { members: 100, items: 10000 }, { members: 1000, items: 10000 }, { members: 10000, items: 10000 }, { members: 1000, items: 100000 }, { members: 10000, items: 100000 }];
// before: 4.5-O 이전(피드마다 스크랩 수만큼 읽기, 회원 목록 최대 1,000명 한 번에) / after: 캐시·페이지 나누기 적용
export function scaleRow({ members, items }, a = SCALE_ASSUME, price = {}) {
  const active = members * a.activeRate; const feeds = active * a.feedPerDay * 30;
  const scrapRead = Math.min(a.scrapsPerMember, 500);
  const readsBefore = feeds * (1 + scrapRead) + active * 30 * a.stateReadPer + a.adminViewsPerDay * 30 * members;
  const readsAfter = feeds * (1 + scrapRead * (1 - a.scrapCacheHit)) + active * 30 * a.stateReadPer + a.adminViewsPerDay * 30 * members;
  const listBefore = Math.min(members, 1000) * a.memberRowKB; const listAfter = Math.min(members, 100) * a.memberRowKB;
  const p = Number(price.fsReadPer100k);
  const cost = (r) => (Number.isFinite(p) && price.fsReadPer100k !== '' && price.fsReadPer100k != null ? Math.round((r / 1e5) * p * 100) / 100 : null);
  return {
    members, items,
    monthReads: { before: Math.round(readsBefore), after: Math.round(readsAfter) },
    readCost: { before: cost(readsBefore), after: cost(readsAfter) }, // 단가 미설정이면 null(0원으로 표시하지 않음)
    bootstrapKB: Math.round(items * a.itemKB),
    memberListKB: { before: Math.round(listBefore), after: Math.round(listAfter) },
    warn: [items * a.itemKB > 20000 && '사내 첫 화면 자료가 20MB를 넘음 — 자료 보관 기간 정리·지연 로딩 필요', members > 1000 && '회원 1,000명 초과 — 관리자 목록은 페이지 나누기 사용(적용됨)'].filter(Boolean),
  };
}
export const scaleTable = (a, price) => SCALES.map((s) => scaleRow(s, a, price));

// 비용 절감 권장사항(규칙 기반): 비용 요약(costSummary) 값으로만 판단
export function costTips(sum) {
  const t = [];
  if (!sum) return t;
  const d14 = (sum.daily || []).reduce((n, d) => n + d.calls, 0); const reuse = sum.reuse?.d14 || 0;
  if (d14 > 20 && reuse / Math.max(1, d14 + reuse) < 0.1) t.push('AI 결과 재사용 비율이 10% 미만입니다 — 같은 자료를 여러 번 분석하지 않는지(재분석 버튼 사용 빈도) 확인하세요.');
  if ((sum.hits || []).length) t.push('최근 한도 도달 기록이 있습니다 — 시간대 배분(AI 관리센터)에서 긴급·중요 자료 위주로 배분하세요. 유료 전환은 하지 않습니다.');
  if ((sum.estimate?.missing || []).length) t.push(`단가 미입력 항목(${sum.estimate.missing.join(', ')})이 있어 예상 비용을 계산하지 않았습니다 — 공식 요금표를 확인해 입력하세요.`);
  if (sum.budget?.ratio != null && sum.budget.ratio >= (sum.budget.warnPercent || 80)) t.push('예산 대비 사용률이 경고 기준 이상입니다 — 자동 분석 일일 한도를 낮추거나 대기열 우선순위를 조정하세요.');
  if ((sum.storage?.bytes || 0) > 1024 ** 3) t.push('업로드 파일이 1GB를 넘었습니다 — 오래된 첨부·중복 파일을 정리하세요(삭제 전 백업).');
  if ((sum.firestore?.monthReads || 0) > 1e6) t.push('이번 달 서버 문서 읽기가 100만 건을 넘었습니다 — 회원 피드·관리자 목록 조회 빈도를 확인하세요.');
  if (!t.length) t.push('현재 기록으로는 별도 절감 조치가 필요해 보이지 않습니다(실제 청구액은 각 콘솔에서 확인).');
  return t;
}
