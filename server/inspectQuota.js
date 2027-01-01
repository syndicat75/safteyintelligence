// 7-R 현장 사진 AI 분석 사용량: 사용자별 하루 한도·월간 한도·자동 분석 몫 보호
// 기록: Firestore meta/inspect_usage { days: { YYYY-MM-DD: { total, users: { uid: n } } }, months: { YYYY-MM: { calls, cached, bytes } } }
// 실제 AI로 보낼 때만(저장된 결과 재사용 제외) 예약한다. 상대 서버에 전달되지 않은 요청은 예약을 돌려준다.
import { fdb } from './firebase.js';
import { getSettings } from './store.js';
import { kstToday } from '../shared/schema.js';

export const DEFAULT_QUOTA = { userDaily: 10, monthlyMax: 0, autoReserve: 10 };
const ref = () => fdb().doc('meta/inspect_usage');
const quotaOf = (s) => ({ ...DEFAULT_QUOTA, ...Object.fromEntries(Object.keys(DEFAULT_QUOTA).filter((k) => s?.inspect?.[k] !== undefined).map((k) => [k, Number(s.inspect[k]) || 0])) });
export const inspectQuota = () => quotaOf(getSettings());

// 남은 몫 계산(호출 없이). aiUsageMonthCalls: meta/ai_usage 의 이번 달 전체 AI 호출 수(모든 기능 합계)
export function leftOf(q, usage, uid, aiMonthly, aiUsageMonthCalls) {
  const d = kstToday(); const day = usage.days?.[d] || {}; const month = usage.months?.[d.slice(0, 7)] || {};
  const userUsed = Number(day.users?.[uid] || 0); const monthUsed = Number(month.calls || 0);
  const userLeft = q.userDaily > 0 ? Math.max(0, q.userDaily - userUsed) : null;
  const ownLeft = q.monthlyMax > 0 ? Math.max(0, q.monthlyMax - monthUsed) : null;
  // 전체 월간 AI 한도가 있으면 자동 텍스트 분석 몫(autoReserve)을 남기고 사진 분석을 멈춘다
  const sharedLeft = aiMonthly > 0 ? Math.max(0, aiMonthly - Number(aiUsageMonthCalls || 0) - Math.max(0, q.autoReserve)) : null;
  const monthLeft = [ownLeft, sharedLeft].filter((v) => v !== null).reduce((a, v) => (a === null ? v : Math.min(a, v)), null);
  return { userUsed, userMax: q.userDaily || null, userLeft, monthUsed, monthMax: q.monthlyMax || null, monthLeft, sharedLeft, autoReserve: q.autoReserve };
}
function reasonOf(l) {
  if (l.userLeft === 0) return `오늘 내 사진 AI 분석 한도(${l.userMax}장)에 도달했습니다. 내일(한국시간) 다시 사용할 수 있습니다.`;
  if (l.sharedLeft === 0) return `이번 달 전체 AI 한도에서 자동 자료 분석 몫(${l.autoReserve}건)을 남기기 위해 사진 분석을 멈췄습니다. 관리자에게 문의하세요.`;
  if (l.monthLeft === 0) return `이번 달 사진 AI 분석 한도(${l.monthMax}장)에 도달했습니다. 다음 달 1일(한국시간)부터 다시 사용할 수 있습니다.`;
  return '';
}

export async function readUsage() { const s = await ref().get(); return s.exists ? s.data() : {}; }

export async function usageLeft(uid) {
  const db = fdb();
  const [u, a] = await Promise.all([ref().get(), db.doc('meta/ai_usage').get()]);
  const s = getSettings(); const ai = a.exists ? a.data() : {};
  const aiMonthly = Number(s.limits3?.aiMonthly) || 0;
  const l = leftOf(quotaOf(s), u.exists ? u.data() : {}, uid, aiMonthly, ai.months?.[kstToday().slice(0, 7)]?.calls);
  return { ...l, reason: reasonOf(l) };
}

// 실제 호출 직전 예약(트랜잭션). 막히면 이유 문자열, 통과하면 null
export async function reserveInspect(uid) {
  const db = fdb();
  return db.runTransaction(async (tx) => {
    const [u, a, conf] = await tx.getAll(ref(), db.doc('meta/ai_usage'), db.doc('settings/app'));
    const s = conf.data() || {}; const usage = u.data() || {}; const d = kstToday(); const ym = d.slice(0, 7);
    const l = leftOf(quotaOf(s), usage, uid, Number(s.limits3?.aiMonthly) || 0, a.data()?.months?.[ym]?.calls);
    const why = reasonOf(l); if (why) return why;
    const day = usage.days?.[d] || {}; const month = usage.months?.[ym] || {};
    tx.set(ref(), { days: { [d]: { total: (day.total || 0) + 1, users: { [uid]: (day.users?.[uid] || 0) + 1 } } }, months: { [ym]: { calls: (month.calls || 0) + 1 } } }, { merge: true });
    return null;
  });
}
export async function releaseInspect(uid) {
  const db = fdb();
  await db.runTransaction(async (tx) => {
    const usage = (await tx.get(ref())).data() || {}; const d = kstToday(); const ym = d.slice(0, 7);
    const day = usage.days?.[d] || {}; const month = usage.months?.[ym] || {};
    tx.set(ref(), { days: { [d]: { total: Math.max(0, (day.total || 0) - 1), users: { [uid]: Math.max(0, (day.users?.[uid] || 0) - 1) } } }, months: { [ym]: { calls: Math.max(0, (month.calls || 0) - 1) } } }, { merge: true });
  });
}
// 결과 기록: 저장된 결과 재사용 건수·실제 전송 바이트(사진 내용은 남기지 않는다)
// 7.5-R feature: 기능별 사용량(photo·compare·checklist·assistant·best). 실제 호출(calls)과 재사용(cached)을 기능별로 나눠 센다
export async function noteInspect({ cached, bytes = 0, feature = 'other' }) {
  const db = fdb(); const f = /^[a-z]{2,16}$/.test(feature) ? feature : 'other';
  await db.runTransaction(async (tx) => {
    const usage = (await tx.get(ref())).data() || {}; const ym = kstToday().slice(0, 7); const m = usage.months?.[ym] || {}; const fx = m.features?.[f] || {};
    const feat = { features: { [f]: cached ? { cached: (fx.cached || 0) + 1 } : { calls: (fx.calls || 0) + 1, bytes: (fx.bytes || 0) + Math.round(bytes * 4 / 3) } } };
    tx.set(ref(), { months: { [ym]: cached ? { cached: (m.cached || 0) + 1, ...feat } : { bytes: (m.bytes || 0) + Math.round(bytes * 4 / 3), ...feat } } }, { merge: true });
  }).catch(() => {});
}
// 7.5-R 결과물 다운로드 전송량(바이트·건수, 내용은 남기지 않음)
export async function noteDownload(bytes = 0, kind = 'output') {
  const db = fdb(); const k = /^[a-z]{2,16}$/.test(kind) ? kind : 'output';
  await db.runTransaction(async (tx) => {
    const usage = (await tx.get(ref())).data() || {}; const ym = kstToday().slice(0, 7); const d = usage.months?.[ym]?.downloads?.[k] || {};
    tx.set(ref(), { months: { [ym]: { downloads: { [k]: { n: (d.n || 0) + 1, bytes: (d.bytes || 0) + Math.max(0, Math.round(bytes)) } } } } }, { merge: true });
  }).catch(() => {});
}
