// 4.5-B AI 분석 우선순위 점수(규칙 기반, AI 호출 없음). 점수와 근거를 함께 돌려 관리자가 확인할 수 있게 한다.
// 점수는 대기열 정렬에만 쓰며 자료의 중요도(priority) 값을 바꾸지 않는다.
import { kstDateOf } from './schema.js';

export const DEFAULT_INTEREST = ['레미콘', '석산', '아스콘'];
const LAW_CATS = ['법령 변경', '입법·행정예고', '고시·지침'];
const OFFICIAL = /고용노동부|안전보건공단|KOSHA|법제처|국가법령|행정안전부|국토교통부|소방청|환경부/;
const dayOf = (v) => (!v ? '' : String(v).length === 10 ? String(v) : kstDateOf(v));
const diff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

// d: 수집함 자료 data, ctx: { today, interest:[업종], keywords:[단어] }
export function priorityOf(d = {}, { today, interest = DEFAULT_INTEREST, keywords = [] } = {}) {
  const reasons = [];
  let score = 0;
  const add = (n, why) => { if (n) { score += n; reasons.push(`${why} +${n}`); } };
  const text = [d.title, d.summary, (d.matchedKeywords || []).join(' ')].join(' ');
  if (d.priority === '긴급') add(40, '긴급 자료');
  else if (d.priority === '중요' || d.important) add(20, '중요 자료');
  if (LAW_CATS.includes(d.category)) add(d.category === '법령 변경' ? 30 : 22, `법령·고시(${d.category})`);
  if (d.effectiveAt && today) {
    const left = diff(d.effectiveAt, today);
    if (left >= 0 && left <= 30) add(left <= 7 ? 25 : 15, `시행일 임박 D-${left}`);
  }
  if (d.category === '재해사례') add(/사망|중대재해|숨져|숨진/.test(text) ? 25 : 10, /사망|중대재해|숨져|숨진/.test(text) ? '중대재해' : '사고사례');
  if (d.category === '정책·감독 동향' || /감독|점검계획|집중 점검|일제 점검/.test(d.title || '')) add(15, '정부 감독·점검');
  if (d.category === '위험성평가' || /위험성평가/.test(text)) add(12, '위험성평가 관련');
  const inds = [...new Set([...(d.industries || []), ...interest.filter((w) => text.includes(w))])].filter((w) => interest.includes(w));
  if (inds.length) add(Math.min(20, inds.length * 10), `관심 업종(${inds.join('·')})`);
  const kw = keywords.filter((w) => w && text.includes(w)).slice(0, 3);
  const mk = (d.matchedKeywords || []).length;
  if (kw.length || mk) add(Math.min(9, (kw.length || mk) * 3), '관심 키워드');
  const org = d.sourceOrg || '';
  if (OFFICIAL.test(org)) add(8, '공식기관 원문');
  else if (d.naverLink || d.category === '뉴스') add(-5, '언론 보도(원문 확인 필요)');
  if (d.relevance === '낮음') add(-15, '관련성 낮음');
  const start = dayOf(d.collectedAt);
  if (start && today) {
    const age = diff(today, start);
    if (age <= 0) add(8, '오늘 수집');
    else if (age <= 3) add(4, '최근 3일');
    else if (age > 14) add(Math.min(25, age - 14), `장기 대기 ${age}일`);
  }
  if ((d.aiTries || 0) > 0) add(-5 * d.aiTries, `재시도 ${d.aiTries}회`);
  return { score, reasons };
}

// 대기열 분류(8종). aiState: shared/aiState.js aiStateOf 결과, hold: 보류 사유
export function queueTier(d = {}, { state, hold, score, today }) {
  if (state === 'excluded' && !hold) return 'excluded';
  if (hold) return 'hold';
  if (state === 'fail') return 'fail';
  if (state === 'changed') return 'changed';
  if (!['wait', 'quota', 'setup'].includes(state)) return null; // 완료·진행 중은 대기열 아님
  if (d.priority === '긴급' || score >= 70) return 'urgent';
  if (d.priority === '중요' || d.important || score >= 45) return 'important';
  if (dayOf(d.collectedAt) === today) return 'fresh';
  return 'backlog';
}
export const TIERS = {
  urgent: '긴급자료', important: '중요자료', fresh: '신규자료', backlog: '누적자료',
  changed: '재분석 필요', hold: '분석 보류', fail: '분석 실패', excluded: '분석 제외',
};
