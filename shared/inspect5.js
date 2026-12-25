// 7단계 5차 공통 정의 — 7-N 현장사진 교육·홍보 연계, 위험요인 찾기 모드 · 7-O 아차사고·양호사례
// AI를 부르지 않는다. 교육자료 문장은 담당자가 확인한 위험요인·등록 자료에서만 가져온다.
import { HAZARD_ITEMS, PRIORITY } from './inspect.js';

// ───────── 7-N 교육·홍보 결과물 ─────────
// built: 이 화면에서 사진으로 바로 만드는 자료 / link: 기존 교육 PPT·홍보물 제작 화면으로 연결(사진 미포함, 근거 자료 연결)
export const EDU_KINDS = {
  worker: { no: 1, label: '근로자 안전보건교육 PPT', formats: ['pptx'], built: true },
  manager: { no: 2, label: '관리감독자 교육자료', formats: ['pptx'], built: true },
  special: { no: 3, label: '특별교육 참고자료', formats: ['pptx'], built: true },
  tbm: { no: 4, label: 'TBM 자료', formats: ['pptx', 'pdf'], built: true },
  onepage: { no: 5, label: '1페이지 안전교육자료', formats: ['pdf', 'html'], built: true },
  poster: { no: 6, label: '안전보건 포스터', link: 'creative', kind: '포스터' },
  cardnews: { no: 7, label: '카드뉴스', link: 'creative', kind: '카드뉴스' },
  webtoon: { no: 8, label: '웹툰 제작원고', link: 'creative', kind: '웹툰' },
  campaign: { no: 9, label: '사고예방 캠페인', link: 'creative', kind: '사내 게시물' },
  rules: { no: 10, label: '안전수칙 안내문', formats: ['pdf', 'html'], built: true },
  compare: { no: 11, label: '관련 사고사례 비교자료', formats: ['html', 'xlsx'], built: true },
  quiz: { no: 12, label: '교육용 퀴즈', formats: ['html', 'xlsx'], built: true },
};
export const EDU_PPT_TARGET = { worker: '근로자 정기교육', manager: '관리감독자 정기교육', special: '특별교육(유해·위험작업)', tbm: 'TBM(작업 전 안전점검회의)' };
// 교육자료 구성(지시서 예시 10단계)
export const EDU_STEPS = ['오늘의 현장사진', '사진 속 위험요인 찾기', '근로자 의견 나누기', '위험요인 위치 공개', '예상 사고상황', '관련 사고사례', '필요한 현장 확인사항', '개선방향', '핵심 안전수칙', '교육내용 확인문제'];
export const EDU_MAX_PHOTOS = 6;
export const EDU_NOTICE = '현장사진 교육자료(담당자 검토 전 초안) — 위험요인은 점검 기록에서 가져왔으며 AI 초안이 포함될 수 있습니다. 법정 교육 실시·이수로 처리되지 않습니다.';
export const INTERNAL_MARK = '내부 교육용 — 외부 공개·다른 회원 공유는 관리자 승인 후에만 가능합니다.';
export const PRIVACY_NOTE = '사진은 등록할 때 가림 처리·위치정보 제거를 거친 처리본만 사용합니다(원본은 서버에 저장하지 않음).';

// 외부 공개·공유 승인(점검 단위)
export const SHARE_STATES = ['미요청', '승인 요청', '승인', '반려'];

// 교육 대상 위험요인: 양호 확인 항목 제외
export const eduHazards = (ph) => (ph.hazards || []).filter((h) => h.priority !== 'good');
// 위험요인 찾기 공개 대상: 담당자가 검토 완료한 사진만
export const isReviewedPhoto = (ph) => ph.state === '사용자 검토 완료';

// 결정적 섞기(같은 점검이면 같은 문제·보기 순서)
function seeded(seed) { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; }; }
// 교육용 퀴즈: 사진에 표시된 번호 위치의 위험 항목 고르기 + 원칙 OX. 정답은 담당자가 기록한 위험 항목(분류)
export function buildQuiz(items, seed = 'q') {
  const rnd = seeded(seed); const qs = [];
  for (const h of items.slice(0, 10)) {
    const wrong = HAZARD_ITEMS.filter((c) => c !== h.category && c !== '기타 사용자 지정 항목');
    const picks = []; while (picks.length < 3 && wrong.length) picks.push(wrong.splice(Math.floor(rnd() * wrong.length), 1)[0]);
    const options = [h.category, ...picks]; for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    qs.push({ kind: '선택', q: `사진 ${h.photoNo}의 표시 ${h.no}번 위치에서 확인해야 할 위험 항목은?`, options, answer: options.indexOf(h.category) + 1, explain: [h.name, h.improvement && `개선방향: ${h.improvement}`].filter(Boolean).join(' — ') });
  }
  qs.push({ kind: 'OX', q: '사진에서 위험요인이 보이지 않으면 그 작업장은 안전하다고 판단해도 된다.', options: ['O', 'X'], answer: 2, explain: '사진 한 장으로 작업장 전체의 안전을 판단할 수 없습니다. 현장에서 직접 확인합니다.' });
  qs.push({ kind: 'OX', q: '위험요인을 발견하면 작업을 계속하면서 나중에 보고한다.', options: ['O', 'X'], answer: 2, explain: '위험을 발견하면 작업을 멈추고 관리감독자에게 바로 알립니다.' });
  return qs;
}

// 위험요인 찾기: 참여자가 고른 지점(0~1000 정규화)이 위험부위 상자 안(여유 40)에 있으면 찾은 것으로 본다
export function matchPicks(picks, hazards, margin = 40) {
  const located = hazards.filter((h) => h.box);
  const found = new Set(); const unmatched = [];
  picks.forEach((p, i) => {
    const hit = located.find((h) => p.x >= h.box.x - margin && p.x <= h.box.x + h.box.w + margin && p.y >= h.box.y - margin && p.y <= h.box.y + h.box.h + margin);
    if (hit) found.add(hit.no); else unmatched.push(i);
  });
  return { found: [...found], missed: located.filter((h) => !found.has(h.no)).map((h) => h.no), unmatched, located: located.length };
}
export const cleanPicks = (arr, max = 30) => (Array.isArray(arr) ? arr : []).map((p) => ({ x: Math.round(Number(p?.x)), y: Math.round(Number(p?.y)), note: String(p?.note || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120) }))
  .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 1000).slice(0, max);

// ───────── 7-O 아차사고·양호사례 ─────────
export const CASE_TYPES = { nearmiss: '아차사고', goodcase: '양호사례' };
export const NEARMISS_STATES = ['접수(검토 전)', '담당자 확인', '해당 없음'];
export const GOODCASE_STATES = ['후보(검토 전)', '확정 우수사례', '해당 없음'];
export const GOOD_CATEGORIES = ['안전통로 구분', '방호장치 설치상태', '정리정돈', '안전표지', '접근통제', '작업환경 개선', '근로자 참여활동', '위험요인 개선사례'];
export const APPLICABILITY = ['검토 필요', '높음', '보통', '낮음'];
export const CASE_NOTICE = {
  nearmiss: '사진만으로 아차사고가 실제 발생했다고 단정하지 않습니다. 등록자가 적은 상황 설명과 확인사항을 기록하며, 원인·대책은 담당자 확인 전 초안입니다.',
  goodcase: '담당자가 최종 확인한 사례만 확정 우수사례로 분류합니다. 후보는 사례집·교육자료에 넣지 않습니다.',
};
// 위험 항목 → 양호사례 분류 후보(사람이 '양호'로 기록한 위험요인에서 등록할 때 미리 채움)
export function goodCategoryOf(category = '') {
  if (/통로|동선/.test(category)) return '안전통로 구분';
  if (/방호|회전체|끼임/.test(category)) return '방호장치 설치상태';
  if (/정리정돈|적재/.test(category)) return '정리정돈';
  if (/표지|표시/.test(category)) return '안전표지';
  if (/난간|개구부|추락|접근/.test(category)) return '접근통제';
  return '위험요인 개선사례';
}
export const priorityLabel = (k) => PRIORITY[k]?.label || '판단 불가';
