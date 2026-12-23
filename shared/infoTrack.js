// 5-E 지능형 모니터링: 정보 추적 상태·변경 부분만 보기·후속 정보 묶음(규칙 기반, AI 호출 없음)
export const TRACK_STATUS = ['신규', '확인 중', '대응 필요', '대응 중', '후속 확인', '종결', '관련 없음'];
export const TRACK_OPEN = ['신규', '확인 중', '대응 필요', '대응 중', '후속 확인'];
// 기록된 추적 상태가 없으면 기존 검토 상태로 보여 준다(값을 새로 저장하지 않음)
export function trackOf(rec) {
  const d = rec?.data || {};
  if (TRACK_STATUS.includes(d.track)) return { status: d.track, derived: false };
  if (d.status === '제외' || d.relevance === '낮음') return { status: '관련 없음', derived: true };
  if (['검토 완료', '정식 등록'].includes(d.status) || d.reviewStatus === '검토 완료') return { status: '종결', derived: true };
  if (d.reviewStatus === '지속 모니터링') return { status: '후속 확인', derived: true };
  if (d.reviewStatus === '검토 중' || d.reviewStatus === '추가 확인 필요') return { status: '확인 중', derived: true };
  return { status: '신규', derived: true };
}
// 줄 단위 변경분(추가·삭제만, 각 최대 n줄·줄당 200자) — 수집 원문이 바뀐 경우 저장용
export function lineDiff(before = '', after = '', n = 6) {
  const split = (s) => String(s || '').replace(/\r/g, '').split(/\n|(?<=[.!?。])\s+/).map((x) => x.trim()).filter(Boolean);
  const a = split(before); const b = split(after); const A = new Set(a); const B = new Set(b);
  const cut = (x) => x.slice(0, 200);
  return { added: b.filter((x) => !A.has(x)).slice(0, n).map(cut), removed: a.filter((x) => !B.has(x)).slice(0, n).map(cut) };
}
const STOP = new Set(['관련', '안내', '공지', '알림', '사항', '자료', '보도자료', '안전', '안전보건', '및', '등', '대한', '관한', '위한', '[가상]']);
const toks = (s) => [...new Set(String(s || '').replace(/[^\w가-힣\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w)))];
const dateOf = (r) => String(r.data?.publishedAt || r.data?.collectedAt || r.createdAt || '').slice(0, 10);
// 같은 주제 후속 정보: 제목 공통어 3개 이상(또는 공통어 2개 + 같은 출처), 날짜순
export function followThread(rec, all, { limit = 10 } = {}) {
  const my = new Set(toks(rec?.data?.title)); if (my.size < 2) return [];
  const src = rec.data.source || rec.data.sourceName || '';
  return all.filter((r) => r && r.id !== rec.id && !r.deletedAt && !r.demo && ['inbox', 'info'].includes(r.type))
    .map((r) => { const c = toks(r.data?.title).filter((w) => my.has(w)); const same = src && (r.data.source || r.data.sourceName) === src; return { r, c, ok: c.length >= 3 || (c.length >= 2 && same) }; })
    .filter((x) => x.ok).sort((a, b) => dateOf(a.r).localeCompare(dateOf(b.r))).slice(-limit)
    .map((x) => ({ rec: x.r, date: dateOf(x.r), common: x.c.slice(0, 4), after: dateOf(x.r) > dateOf(rec) }));
}
