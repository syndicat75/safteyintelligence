// 8단계 5차 8-O 대화형 데이터 분석 — 질문을 '허용된 조회' 하나와 검증된 조건으로 바꾼다(규칙 기반, AI 호출 없음).
// - 서버는 아래 ASK8_QUERIES에 정해 둔 조회·집계만 실행한다(자유 데이터베이스 명령 없음). 기본 동작은 읽기 전용.
// - 등록·수정·삭제·발송 요청은 실행하지 않고, 미리보기·확인을 거치는 기존 화면으로 안내한다.
import { parseAsk } from './improve4.js';

const pad = (n) => String(n).padStart(2, '0');
const toD = (s) => new Date(`${s}T00:00:00Z`);
const ymd = (d) => d.toISOString().slice(0, 10);
export function monthRange(today, offset = 0) {
  const d = toD(`${today.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + offset);
  const from = ymd(d); const e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); e.setUTCDate(0);
  return { from, to: ymd(e), label: `${from.slice(0, 4)}년 ${Number(from.slice(5, 7))}월` };
}
// 같은 길이의 바로 앞 기간(비교 기간)
export function prevRange(p) {
  const days = Math.round((toD(p.to) - toD(p.from)) / 86400000) + 1;
  // 이번 달(오늘까지)은 앞 달의 같은 날짜 구간과 비교(날 수를 맞춤)
  if (p.k === 'thisMonth') { const f = toD(p.from); f.setUTCMonth(f.getUTCMonth() - 1); const last = toD(p.from); last.setUTCDate(0); const t = new Date(f); t.setUTCDate(Math.min(Number(p.to.slice(8)), last.getUTCDate())); return { from: ymd(f), to: ymd(t), label: `전월 같은 기간(${ymd(f)}~${ymd(t)})` }; }
  // 달 단위 기간이면 앞 달 전체
  if (p.from.slice(8) === '01') {
    const end = toD(p.to); const next = new Date(end); next.setUTCDate(next.getUTCDate() + 1);
    const months = (end.getUTCFullYear() - toD(p.from).getUTCFullYear()) * 12 + end.getUTCMonth() - toD(p.from).getUTCMonth() + 1;
    if (next.getUTCDate() === 1) { const f = toD(p.from); f.setUTCMonth(f.getUTCMonth() - months); const t = toD(p.from); t.setUTCDate(0); return { from: ymd(f), to: ymd(t), label: `직전 ${months}개월(${ymd(f)}~${ymd(t)})` }; }
  }
  const t = toD(p.from); t.setUTCDate(t.getUTCDate() - 1); const f = new Date(t); f.setUTCDate(f.getUTCDate() - days + 1);
  return { from: ymd(f), to: ymd(t), label: `직전 같은 기간(${ymd(f)}~${ymd(t)})` };
}

// 허용된 조회(이 목록 밖의 조회는 하지 않는다)
export const ASK8_QUERIES = [
  { id: 'improveOverdue', label: '개선조치 지연 사업장', words: ['지연', '기한 초과', '기한초과', '기한이 지난', '늦어', '밀린'], need: ['개선', '조치', '사업장', '지적'], example: '이번 달 개선조치가 지연되고 있는 사업장을 보여줘.', source: '현장점검 발견·개선조치(7·7.5단계)' },
  { id: 'repeat', label: '반복 지적사항', words: ['반복', '재발'], example: '최근 6개월 동안 반복 지적된 위험요인을 알려줘.', source: '현장점검 발견·반복 위험요인 묶음' },
  { id: 'equipCompare', label: '업종·설비 지적 비교', words: ['비교'], need: ['컨베이어', '믹서', '호퍼', '사일로', '크러셔', '파쇄기', '스크린', '벨트', '플랜트', '로더', '덤프', '굴착기', '지게차', '크레인', '펌프카', '드라이어', '레미콘', '석산', '아스콘'], example: '레미콘 사업장의 컨베이어 관련 지적사항을 비교해줘.', source: '현장점검 발견(업종·설비 낱말 일치)' },
  { id: 'inspectTrend', label: '점검실적 비교', words: ['점검실적', '점검 실적', '점검 건수', '점검건수', '대비'], example: '지난달 대비 이번 달 점검실적을 비교해줘.', source: '현장점검 기록·개선조치' },
  { id: 'lawOpen', label: '처리되지 않은 법령', words: ['미처리', '처리되지', '처리 안', '검토 안', '미검토', '대응 안'], need: ['법령', '법규', '고시', '규칙'], example: '아직 처리되지 않은 법령 개정사항을 정리해줘.', source: '법령 변경(검토상태·관련 업무 연결)' },
  { id: 'lawUpcoming', label: '시행 예정 법령', words: ['시행', '다음 달', '다음달', '예정'], need: ['법령', '법규', '고시', '규칙', '시행'], example: '다음 달 시행되는 법령을 알려줘.', source: '법령 변경(시행일)' },
  { id: 'incidentItems', label: '사고사례 기반 점검 항목', words: ['사고사례', '사고 사례', '재해사례'], need: ['점검', '항목', '추천'], example: '최근 사고사례를 바탕으로 특별점검 항목을 추천해줘.', source: '정식 등록 사고사례·위험 분류 대응표(7.5단계)' },
  { id: 'eduPlan', label: '교육계획 대비 실적', words: ['교육'], need: ['계획', '실적', '실시', '대비'], example: '교육계획 대비 실시 실적을 보여줘.', source: '연간 교육계획·실시 기록(8-J)' },
  { id: 'certReady', label: '인정·재인정 심사 준비', words: ['재인정', '인정 심사', '인정심사', '심사 준비', '심사준비'], example: '재인정 심사 준비가 필요한 사업장을 알려줘.', source: '위험성평가 인정·재인정 심사관리(3단계)' },
  { id: 'ownerOpen', label: '담당자별 미개선', words: ['담당자별', '담당자 별', '담당별'], example: '담당자별 미개선 항목을 정리해줘.', source: '현장점검 발견·개선조치 담당자' },
  { id: 'siteInspect', label: '사업장별 점검결과', words: ['사업장별', '사업장 별'], need: ['점검', '결과', 'excel', '엑셀'], example: '사업장별 점검결과를 Excel로 만들어줘.', source: '현장점검 기록·개선조치' },
  { id: 'execReport', label: '경영진 보고 작성 안내', words: ['경영진', '업무보고', '보고서'], example: '이번 달 경영진 보고자료를 작성해줘.', source: '경영진 보고(8-M) — 작성은 보고서 화면에서' },
];
export const ASK8_EXAMPLES = ASK8_QUERIES.map((q) => q.example);
export const ASK8_NOTICE = '질문을 정해진 조회 12종 중 하나로 바꿔 서버가 집계합니다(규칙 기반, AI 호출·외부 전송 없음). 기본은 조회만 하며, 등록·수정·발송은 해당 화면에서 미리보기·확인 후 진행합니다. 볼 수 없는 사업장 자료는 집계에 넣지 않습니다.';
const CHANGE_WORDS = ['삭제', '지워', '수정해', '바꿔', '변경해', '등록해', '추가해', '발송', '보내', '전송', '승인해', '완료 처리', '완료처리', '배포해'];
const low = (s) => String(s || '').toLowerCase();
const has = (t, ws) => ws.some((w) => t.includes(w));

// 질문 → { query, params, change } (조건은 서버가 다시 검증한다)
export function parseAsk8(q, today, { sites = [] } = {}) {
  const t = low(String(q || '').replace(/\s+/g, ' ').trim()).slice(0, 300);
  if (!t) return { error: '질문을 입력해 주세요.' };
  const base = parseAsk(t, today, { sites });
  const change = has(t, CHANGE_WORDS) && !has(t, ['보고서', '보고자료', '엑셀', 'excel']) ? true : false;
  let query = null;
  // 우선순위: 구체적인 조회가 먼저
  const order = ['execReport', 'certReady', 'ownerOpen', 'siteInspect', 'incidentItems', 'eduPlan', 'lawUpcoming', 'lawOpen', 'equipCompare', 'inspectTrend', 'repeat', 'improveOverdue'];
  for (const id of order) {
    const d = ASK8_QUERIES.find((x) => x.id === id);
    if (!has(t, d.words)) continue;
    if (d.need && !has(t, d.need)) continue;
    if (id === 'lawUpcoming' && !has(t, ['법령', '법규', '고시', '규칙'])) continue;
    if (id === 'inspectTrend' && !has(t, ['점검'])) continue;
    if (id === 'equipCompare' && !(base.equipWord || base.industry)) continue;
    query = d; break;
  }
  // 기간: 질문에 없으면 조회별 기본 기간
  let period = base.period;
  if (period?.defaulted) {
    if (['improveOverdue', 'inspectTrend', 'eduPlan'].includes(query?.id)) period = { k: 'thisMonth', ...monthRange(today, 0), to: today, label: `${monthRange(today, 0).label}(${today}까지)`, defaulted: true };
    else if (query?.id === 'repeat') period = { k: '6m', label: '최근 6개월(기간 미지정 시 기본)', from: (() => { const d = toD(today); d.setUTCMonth(d.getUTCMonth() - 6); return ymd(d); })(), to: today, defaulted: true };
  }
  if (query?.id === 'inspectTrend' && has(t, ['이번 달', '이번달', '금월'])) period = { k: 'thisMonth', ...monthRange(today, 0), to: today, label: `${monthRange(today, 0).label}(${today}까지)` };
  if (has(t, ['다음 달', '다음달'])) period = { k: 'nextMonth', ...monthRange(today, 1) };
  if (query?.id === 'lawUpcoming' && !has(t, ['다음 달', '다음달']) && period?.defaulted) period = { k: 'next30', label: '앞으로 30일(기간 미지정 시 기본)', from: today, to: (() => { const d = toD(today); d.setUTCDate(d.getUTCDate() + 30); return ymd(d); })(), defaulted: true };
  if (period && !period.label) period.label = `${period.from}~${period.to}`;
  const compare = query?.id === 'inspectTrend' ? prevRange(period) : null; // 기간 비교는 점검실적 조회만
  return { query: query ? { id: query.id, label: query.label, source: query.source } : null, change, params: { period, compare, site: base.site, siteName: base.siteName, industry: base.industry, equipWord: base.equipWord, topic: base.topic ? { label: base.topic.label, cats: base.topic.cats } : null, excel: has(t, ['excel', '엑셀']) } };
}
// 표 → 막대 그래프 자료(숫자 열 하나). 값이 없으면 그래프를 만들지 않는다
export function barOf(rows, labelIdx, valueIdx, { title = '', unit = '건' } = {}) {
  const pts = rows.map((r) => ({ label: String(r[labelIdx]), value: Number(r[valueIdx]) })).filter((p) => Number.isFinite(p.value));
  if (!pts.length || pts.every((p) => p.value === 0)) return null;
  return { type: 'bar', title, unit, points: pts.slice(0, 20) };
}
