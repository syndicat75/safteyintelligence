// 7단계 6차 — 사진 분석 사용량 한도·실행 전 예상·월 비용 추정(7-R), 보존기간 정리(7-S)
// 원칙: 모델명·무료 한도·단가를 코드에 넣지 않는다. 단가는 관리자가 공식 요금표를 보고 입력한 값만 쓴다.
//       아래 '코드 기준 횟수'는 현재 코드의 저장·읽기 흐름을 센 대략값이며, 실제 청구 금액이 아니다.

export const PHOTO_SCENARIOS = [100, 500, 1000, 5000];
export const VIDEO_SCENARIOS = [10, 50, 100];
// 영상은 서버·AI로 보내지 않고 브라우저에서 뽑은 장면(JPEG)만 사진처럼 처리한다. 화면 기본값: 영상당 최대 10장면
export const DEFAULT_FRAMES_PER_VIDEO = 10;
// 실제 사진이 없을 때 쓰는 가정값(화면에 '가정'으로 표시). 브라우저가 긴 변 1600px·JPEG 85%로 줄여 올린다.
export const ASSUMED_WORK_BYTES = 400 * 1024;
export const ASSUMED_THUMB_BYTES = 25 * 1024;
export const ASSUMED_PER_INSPECTION = 10;

// 사진 1장 기본 흐름(등록 → 분석 → 검토)의 코드 기준 Firestore 쓰기·읽기·서버 요청 횟수.
// 점검 집계(refreshCounts)가 같은 점검의 사진을 모두 읽으므로 읽기는 점검당 사진 수(n)에 비례한다.
export const OPS_PER_PHOTO = {
  writes: { upload: 2, analyze: 6, review: 2 },
  reads: { fixed: 8, perInspectionPhoto: 3 },
  requests: 3,
};

// 관리자가 입력하는 단가(통화는 관리자가 적는 이름 그대로). 비우면 금액을 계산하지 않는다.
export const PRICE_KEYS = {
  aiPerCall: 'AI 사진 분석 1회',
  storagePerGBMonth: '파일 저장 1GB·월',
  transferPerGB: '데이터 전송 1GB',
  writesPer100k: 'Firestore 쓰기 10만 회',
  readsPer100k: 'Firestore 읽기 10만 회',
  requestsPer1M: '서버 요청 100만 회',
};
export function cleanPrices(p = {}) {
  const out = { currency: String(p.currency || '').replace(/[^\p{L}$€₩¥£ ]/gu, '').slice(0, 8) };
  for (const k of Object.keys(PRICE_KEYS)) { const v = Number(p[k]); if (Number.isFinite(v) && v > 0 && v < 1e9) out[k] = Math.round(v * 1e6) / 1e6; }
  return out;
}
const GB = 1024 ** 3;

// 월 비용 시나리오 하나. 같은 사진(같은 내용·같은 조건)은 저장된 결과를 다시 쓰므로 분석 호출은 사진 1장당 최대 1회로 본다.
export function costScenario({ photos = 0, videos = 0, framesPerVideo = DEFAULT_FRAMES_PER_VIDEO, avgBytes, avgThumb, perInspection = ASSUMED_PER_INSPECTION, prices = {}, aiCalls = null } = {}) {
  const n = Math.max(0, Math.round(photos)) + Math.max(0, Math.round(videos)) * Math.max(1, Math.round(framesPerVideo));
  const work = avgBytes ?? ASSUMED_WORK_BYTES; const thumb = avgThumb ?? ASSUMED_THUMB_BYTES;
  const w = OPS_PER_PHOTO.writes; const r = OPS_PER_PHOTO.reads;
  const out = {
    images: n,
    aiCalls: aiCalls ?? n,
    storageBytes: n * (work + thumb),
    // 업로드(브라우저→서버) + AI 전송(base64, 약 4/3배) + 검토 화면에서 사진 1회 보기
    transferBytes: Math.round(n * (work + thumb) + (aiCalls ?? n) * work * 4 / 3 + n * work),
    writes: n * (w.upload + w.analyze + w.review),
    reads: n * (r.fixed + r.perInspectionPhoto * Math.max(1, perInspection)),
    requests: n * OPS_PER_PHOTO.requests,
  };
  const parts = {};
  if (prices.aiPerCall) parts.ai = out.aiCalls * prices.aiPerCall;
  if (prices.storagePerGBMonth) parts.storage = (out.storageBytes / GB) * prices.storagePerGBMonth;
  if (prices.transferPerGB) parts.transfer = (out.transferBytes / GB) * prices.transferPerGB;
  if (prices.writesPer100k) parts.writes = (out.writes / 1e5) * prices.writesPer100k;
  if (prices.readsPer100k) parts.reads = (out.reads / 1e5) * prices.readsPer100k;
  if (prices.requestsPer1M) parts.requests = (out.requests / 1e6) * prices.requestsPer1M;
  const keys = Object.keys(parts);
  out.cost = keys.length ? { parts: Object.fromEntries(keys.map((k) => [k, Math.round(parts[k] * 100) / 100])), total: Math.round(keys.reduce((a, k) => a + parts[k], 0) * 100) / 100, missing: ['ai', 'storage', 'transfer', 'writes', 'reads', 'requests'].filter((k) => !keys.includes(k)) } : null;
  return out;
}

export function costScenarios(base = {}) {
  return {
    photos: PHOTO_SCENARIOS.map((photos) => ({ label: `사진 ${photos.toLocaleString()}장`, ...costScenario({ ...base, photos }) })),
    videos: VIDEO_SCENARIOS.map((videos) => ({ label: `영상 ${videos}개(영상당 ${base.framesPerVideo || DEFAULT_FRAMES_PER_VIDEO}장면)`, ...costScenario({ ...base, videos }) })),
  };
}

// 실행 전 예상: 남은 한도 중 가장 작은 값까지만 이번에 분석된다(나머지는 '분석 대기'로 남는다)
export function estimateRun({ targets = 0, reusable = 0, featureLeft = null, userLeft = null, monthLeft = null }) {
  const calls = Math.max(0, targets - reusable);
  const lefts = [featureLeft, userLeft, monthLeft].filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  const cap = lefts.length ? Math.max(0, Math.min(...lefts)) : calls;
  const fits = Math.min(calls, cap);
  return { targets, reusable, calls, fits, waiting: calls - fits, limited: fits < calls };
}

export const fmtBytes = (b) => (b >= GB ? `${(b / GB).toFixed(2)}GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)}MB` : `${Math.round(b / 1024)}KB`);

// 보존기간 정리 대상: 사용자가 삭제 표시한 지 보존기간이 지난 점검·사진만(삭제 안 된 자료는 대상 아님)
export function retentionDue(deletedAt, days, nowIso) {
  if (!deletedAt || !(days > 0)) return false;
  return Date.parse(nowIso) - Date.parse(deletedAt) >= days * 86400000;
}
