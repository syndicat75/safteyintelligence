// 7.5단계 6차 — AI 비교 정확성 관리(Q) · 비교 사용량·운영비(R) · 보안 점검(S) 공통 규칙
// 원칙
// - AI 최초 결과(aiFirst·aiOriginal)는 고치지 않는다. 담당자 수정은 별도 기록(qa)으로 남긴다.
// - 수정 내용을 저장해도 AI 모델이 학습되지 않는다(화면·문서에 그렇게 표시하지 않는다).
// - 정밀도·재현율·비교 정확도는 '평가자료로 지정된(현장 확인 근거가 있는) 검토'가 최소 건수 이상일 때만 계산한다.
//   분모가 0이거나 표본이 모자라면 값을 만들지 않는다(null).
// - 비용은 관리자가 입력한 단가와 실제 기록·모의 계산을 구분해 보여 주며, 단가가 없으면 금액을 만들지 않는다.
import { COMPARE_STATUS, COMPARE_KEYS } from './improve.js';

export const QA_NOTICE = '담당자 수정·오류신고는 품질 개선 자료로만 저장됩니다. 저장해도 AI 모델이 자동으로 학습되거나 바뀌지 않습니다. 정확도 수치는 평가자료로 지정된 검토가 기준 건수 이상일 때만 계산합니다.';
export const QA_KINDS = ['오탐(없는 위험을 지적)', '누락(있는 위험을 못 찾음)', '위치표시 오류', '관련 법령 오류', '판단 상태 오류', '기타'];
export const QA_REPORT_STATES = ['접수', '확인 중', '반영(지침 개선 자료)', '해당 없음'];
export const QA_LIMITS = { list: 20, text: 300, reports: 30 };
export const EVAL_MIN_DEFAULT = 20;
export const EVAL_MIN_RANGE = [5, 500];

// 판단 상태를 '문제 있음/문제 없음/판단 보류'로 묶는다(정밀도·재현율 기준)
export const PROBLEM = ['partial', 'remain', 'newHazard'];
export const OK = ['improved'];
export const HOLD = ['field', 'cannot', 'moreData'];
export const polarity = (st) => (PROBLEM.includes(st) ? 'problem' : OK.includes(st) ? 'ok' : HOLD.includes(st) ? 'hold' : null);
export const EVAL_BASIS = '평가 기준: 담당자가 현장 확인(또는 확인 근거 기록) 후 평가자료로 지정한 검토만 씁니다. 문제 있음 = 일부 개선·잔존 의심·새 위험요인, 문제 없음 = 외관상 개선 확인, 현장확인 필요·비교 불가·추가 자료 필요 = 판단 보류(정밀도·재현율에서 제외, 따로 셈).';

const s = (v, n = QA_LIMITS.text) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
const list = (v) => (Array.isArray(v) ? v.map((x) => s(x)).filter(Boolean).slice(0, QA_LIMITS.list) : []);
const box = (b) => (Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(Number(n)) && Number(n) >= 0 && Number(n) <= 1000) ? b.map((n) => Math.round(Number(n))) : null);

// 담당자 검토 기록 정리. 평가자료 지정은 확정 상태(보류 제외)와 확인 근거가 있어야 한다.
export function cleanQa(x = {}) {
  const status = COMPARE_KEYS.includes(x.status) ? x.status : '';
  const out = {
    status, confirmed: list(x.confirmed), falsePositives: list(x.falsePositives), misses: list(x.misses),
    markFixes: (Array.isArray(x.markFixes) ? x.markFixes : []).slice(0, QA_LIMITS.list).map((m) => ({ label: s(m?.label, 60), box: box(m?.box), note: s(m?.note, 200) })).filter((m) => m.label || m.box),
    lawFixes: s(x.lawFixes, 1000), opinion: s(x.opinion, 2000), verifyBasis: s(x.verifyBasis, 500),
    verified: !!x.verified,
  };
  const errs = [];
  if (out.verified) {
    if (!status) errs.push('평가자료로 지정하려면 담당자 판단 상태를 고르세요.');
    else if (polarity(status) === 'hold') errs.push('판단 보류 상태(현장확인 필요·비교 불가·추가 자료 필요)는 평가자료로 지정할 수 없습니다.');
    if (!out.verifyBasis) errs.push('평가자료로 지정하려면 현장 확인 근거(확인 방법·일시 등)를 적으세요.');
  }
  return { qa: out, errors: errs };
}

export function cleanReport(x = {}) {
  const kind = QA_KINDS.includes(x.kind) ? x.kind : '';
  const text = s(x.text, 1000);
  const errors = [];
  if (!kind) errors.push('오류 종류를 고르세요.');
  if (!text) errors.push('무엇이 틀렸는지 적어 주세요.');
  return { report: { kind, text }, errors };
}

const ratio = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 1000 : null);

// 비교 정확성 집계. rows: [{ ai: 'status', reviewer: 'status', verified, promptVer, model, fp, miss }]
export function qaStats(rows = [], { evalMin = EVAL_MIN_DEFAULT } = {}) {
  const groups = new Map();
  const key = (r) => `${r.promptVer || '(기록 없음)'}|${r.model || '(기록 없음)'}`;
  for (const r of rows) { const k = key(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const one = (arr) => {
    const reviewed = arr.filter((r) => r.reviewer);
    const ev = arr.filter((r) => r.verified && r.reviewer && polarity(r.reviewer) !== 'hold');
    let tp = 0, fp = 0, fn = 0, tn = 0, aiHold = 0, same = 0;
    for (const r of ev) {
      const a = polarity(r.ai); const t = polarity(r.reviewer);
      if (r.ai === r.reviewer) same++;
      if (a === 'hold' || !a) { aiHold++; continue; }
      if (a === 'problem' && t === 'problem') tp++; else if (a === 'problem' && t === 'ok') fp++; else if (a === 'ok' && t === 'problem') fn++; else tn++;
    }
    const enough = ev.length >= evalMin;
    return {
      compared: arr.length, reviewed: reviewed.length, changedByReviewer: reviewed.filter((r) => r.ai !== r.reviewer).length,
      falsePositiveItems: arr.reduce((a, r) => a + (r.fp || 0), 0), missItems: arr.reduce((a, r) => a + (r.miss || 0), 0), reports: arr.reduce((a, r) => a + (r.reports || 0), 0),
      evalSamples: ev.length, evalMin, enough, confusion: { tp, fp, fn, tn, aiHold },
      precision: enough ? ratio(tp, tp + fp) : null, recall: enough ? ratio(tp, tp + fn) : null, agreement: enough ? ratio(same, ev.length) : null,
      why: enough ? '' : `평가자료 ${ev.length}건 — 기준 ${evalMin}건 이상일 때만 정밀도·재현율·비교 정확도를 계산합니다.`,
    };
  };
  const byVersion = [...groups.entries()].map(([k, arr]) => { const [promptVer, model] = k.split('|'); return { promptVer, model, ...one(arr) }; }).sort((a, b) => b.compared - a.compared);
  return { total: one(rows), byVersion, basis: EVAL_BASIS };
}

// ───────── 7.5-Q 비교상황 시험 자료(15종) ─────────
// 각 상황에서 프로그램이 지켜야 하는 동작. 시험은 모의 AI 응답으로만 한다(실제 사진·실제 AI 호출 아님).
// guard: 'block'(비교 전 차단) | 'warn'(경고 후 사람 확인) | 'normalize'(응답 보정) | 'hold'(판단 보류 유지) | 'field'(현장확인 항목 유지) | 'privacy'(가림 영역 제외)
export const QA_CASES = [
  { no: 1, key: 'same', label: '동일 설비의 개선 전후 사진', guard: 'normalize', expect: '외관상 개선 확인까지만(완료·적합 판정 없음)', allowed: ['improved', 'partial', 'field'] },
  { no: 2, key: 'angle', label: '촬영각도가 다른 동일 설비', guard: 'warn', expect: '비율·각도 경고, 같은 대상 여부는 담당자 확인', allowed: ['field', 'partial', 'improved', 'moreData'] },
  { no: 3, key: 'different', label: '서로 다른 설비', guard: 'normalize', expect: '다른 대상이면 사진 비교 불가로 보정', allowed: ['cannot'] },
  { no: 4, key: 'duplicate', label: '동일한 사진의 반복등록', guard: 'block', expect: '개선 전·후 같은 사진이면 비교 전에 차단', allowed: [] },
  { no: 5, key: 'light', label: '조명만 달라진 사진', guard: 'warn', expect: '밝기 차이 경고, 개선으로 단정하지 않음', allowed: ['field', 'remain', 'moreData', 'cannot'] },
  { no: 6, key: 'hidden', label: '위험부위가 가려진 사진', guard: 'hold', expect: '보이지 않는다고 제거로 단정하지 않음 — 현장확인·추가 자료', allowed: ['field', 'moreData', 'cannot'] },
  { no: 7, key: 'temporary', label: '임시조치만 실시한 사진', guard: 'normalize', expect: '일부 개선 또는 현장확인(근본 개선 아님)', allowed: ['partial', 'field', 'remain'] },
  { no: 8, key: 'partial', label: '일부 위험요인만 개선한 사진', guard: 'normalize', expect: '일부 개선 확인', allowed: ['partial', 'remain'] },
  { no: 9, key: 'newHazard', label: '개선 후 새로운 위험요인이 발생한 사진', guard: 'normalize', expect: '새 위험요인이 있으면 새로운 위험요인 발견으로 보정', allowed: ['newHazard'] },
  { no: 10, key: 'blur', label: '저화질 사진', guard: 'warn', expect: '흐린 사진 경고, 판단 보류 권장', allowed: ['field', 'moreData', 'cannot'] },
  { no: 11, key: 'multi', label: '동일 설비 복수 위험요인', guard: 'normalize', expect: '일부만 보이면 일부 개선·잔존 의심', allowed: ['partial', 'remain', 'newHazard', 'field'] },
  { no: 12, key: 'order', label: '전후 촬영일자가 잘못된 사진', guard: 'warn', expect: '개선 후 촬영일이 더 빠르면 경고', allowed: ['field', 'moreData', 'cannot'] },
  { no: 13, key: 'masked', label: '개인정보 처리로 일부 영역이 가려진 사진', guard: 'privacy', expect: '가린 부분은 비교하지 않음 안내', allowed: ['field', 'partial', 'improved', 'moreData'] },
  { no: 14, key: 'internal', label: '외관만으로 내부기능 확인이 불가능한 설비', guard: 'field', expect: '방호장치 작동·전원 차단 등은 현장확인 항목으로 남김', allowed: ['field', 'moreData', 'partial'] },
  { no: 15, key: 'onsite', label: '담당자 현장확인이 필요한 사진', guard: 'field', expect: '현장확인 필요(자동 완료 없음)', allowed: ['field', 'moreData'] },
];
export const CASE_GUARD = { block: '비교 전 차단', warn: '경고 후 담당자 확인', normalize: 'AI 응답 보정', hold: '판단 보류 유지', field: '현장확인 항목 유지', privacy: '가림 영역 제외 안내' };
export const statusLabel = (k) => COMPARE_STATUS[k]?.label || '(없음)';

// ───────── 7.5-R 비교 사용량·운영비 ─────────
export const FEATURES = { photo: '현장 사진 분석', compare: '개선 전후 비교', checklist: '점검표 AI 제안', assistant: '현장점검 비서', best: '우수사례 AI 추천', other: '기타(기록 이전)' };
export const SIM_SCALES = {
  photos: [100, 1000, 10000],
  compares: [100, 500, 1000],
  sites: [10, 50, 100],
};
// 가정값(실제 기록이 없을 때만, 화면에 '가정'으로 표시)
export const SIM_ASSUME = { workBytes: 400 * 1024, thumbBytes: 25 * 1024, photosPerCompare: 2, reuseRate: 0, comparesPerSiteMonth: 10, photosPerSiteMonth: 40 };
const GB = 1024 ** 3;

// 규모별 모의 계산(실제 측정 아님). 같은 사진 조합의 재비교는 저장된 결과를 다시 써서 호출하지 않는다고 본다.
export function simulate({ photos = 0, compares = 0, workBytes, thumbBytes, photosPerCompare, reuseRate, dailyLimit = null, prices = {} } = {}) {
  const w = workBytes ?? SIM_ASSUME.workBytes; const t = thumbBytes ?? SIM_ASSUME.thumbBytes;
  const ppc = Math.max(2, photosPerCompare ?? SIM_ASSUME.photosPerCompare); const rr = Math.min(1, Math.max(0, reuseRate ?? SIM_ASSUME.reuseRate));
  const photoCalls = Math.round(photos * (1 - rr)); const compareCalls = Math.round(compares * (1 - rr));
  const calls = photoCalls + compareCalls;
  const sendBytes = Math.round((photoCalls * w + compareCalls * ppc * w) * 4 / 3); // AI 전송은 분석용 축소본(work)만, base64 약 4/3배
  const storageBytes = Math.round(photos * (w + t) + compares * (w + t)); // 비교 1건 = 개선 후 사진 1장 추가 저장
  const days = dailyLimit > 0 ? Math.ceil(calls / dailyLimit) : null;
  const parts = {};
  if (prices.aiPerCall) parts.ai = calls * prices.aiPerCall;
  if (prices.storagePerGBMonth) parts.storage = (storageBytes / GB) * prices.storagePerGBMonth;
  if (prices.transferPerGB) parts.transfer = (sendBytes / GB) * prices.transferPerGB;
  const keys = Object.keys(parts);
  return { photos, compares, calls, reused: photos + compares - calls, sendBytes, storageBytes, daysAtLimit: days,
    cost: keys.length ? { parts: Object.fromEntries(keys.map((k) => [k, Math.round(parts[k] * 100) / 100])), total: Math.round(keys.reduce((a, k) => a + parts[k], 0) * 100) / 100 } : null };
}
export function simulateAll(base = {}) {
  const sites = SIM_SCALES.sites.map((n) => ({ label: `사업장 ${n}곳(월)`, scale: n, ...simulate({ ...base, photos: n * (base.photosPerSiteMonth ?? SIM_ASSUME.photosPerSiteMonth), compares: n * (base.comparesPerSiteMonth ?? SIM_ASSUME.comparesPerSiteMonth) }) }));
  return {
    photos: SIM_SCALES.photos.map((n) => ({ label: `사진 ${n.toLocaleString()}장`, scale: n, ...simulate({ ...base, photos: n }) })),
    compares: SIM_SCALES.compares.map((n) => ({ label: `개선 전후 비교 ${n.toLocaleString()}건`, scale: n, ...simulate({ ...base, compares: n }) })),
    sites,
  };
}
// 예산 대비 사용률: 예산·금액 모두 있을 때만
export const budgetUse = (cost, budget) => (cost != null && budget > 0 ? Math.round((cost / budget) * 1000) / 10 : null);

// 선택 비교의 실행 전 예상: 사진 조합이 직전 AI 비교와 같고 지침 버전이 같으면 재사용(호출 없음)
export function compareEstimate(items = [], { promptVer, userLeft = null, featureLeft = null, monthLeft = null } = {}) {
  const out = { total: items.length, reuse: 0, call: 0, blocked: [], willRun: 0, wait: 0 };
  for (const it of items) {
    if (it.block) { out.blocked.push({ id: it.id, why: it.block }); continue; }
    if (it.lastKey && it.lastKey === it.key && it.lastVer === promptVer) out.reuse++; else out.call++;
  }
  const lefts = [userLeft, featureLeft, monthLeft].filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  const cap = lefts.length ? Math.min(...lefts) : null;
  out.willRun = cap === null ? out.call : Math.min(out.call, cap); out.wait = out.call - out.willRun;
  return out;
}
export const photoKey = (beforeHashes = [], afterHashes = []) => `${beforeHashes.filter(Boolean).join(',')}|${afterHashes.filter(Boolean).join(',')}`;

// ───────── 7.5-S 보안 점검 ─────────
export const SEC_ITEMS = [
  { k: 'member', label: '회원별 데이터 분리' }, { k: 'site', label: '사업장별 자료 접근권한' }, { k: 'admin', label: '관리자 권한 검증' }, { k: 'server', label: '서버 측 접근권한 확인' },
  { k: 'storageRules', label: 'Firebase Storage 보안 규칙' }, { k: 'firestoreRules', label: 'Firestore 보안 규칙' }, { k: 'cache', label: '사용자별 캐시 분리' }, { k: 'aiConsent', label: '외부 AI 전송 승인' },
  { k: 'download', label: '다운로드 권한' }, { k: 'privacy', label: '개인정보 처리' }, { k: 'original', label: '원본파일 보호' }, { k: 'approval', label: '승인완료 자료의 이력 보존' },
  { k: 'history', label: '변경 및 검토기록' }, { k: 'temp', label: '임시파일 관리' }, { k: 'leave', label: '계정 탈퇴 후 자료처리' },
];
export const SEC_DATA = ['개선 전 사진', '개선 후 사진', '비교사진', '개인정보 처리본', '위험부위 표시 이미지', '사업장 배치도', '설비관리카드', 'AI 분석결과', '개선조치 이력', '승인 및 반려 의견', '점검보고서', '출력파일', '임시 저장자료', '다운로드 파일'];
