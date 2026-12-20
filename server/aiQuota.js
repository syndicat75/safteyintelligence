import { kstToday } from '../shared/schema.js';
import { fdb } from './firebase.js';
import { limitOf } from './collect/plan.js';

export function monthLeft(settings, usage) {
  const cap = Number(settings.limits3?.aiMonthly);
  return cap > 0 ? Math.max(0, Math.floor(cap) - (usage.month?.calls || 0)) : Infinity;
}

// 모든 생성 요청이 같은 월간 카운터를 사용한다. 자동 묶음은 일일 몫도 한 번에 확보한다.
// 응답 대기 중 종료돼도 요청이 전달됐을 가능성이 있어 차감을 취소하지 않는다.
export async function reserveGeneration(lanes = [], limit = 15, queueIds = []) {
  const db = fdb(), ref = db.doc('meta/ai_usage');
  return db.runTransaction(async tx => {
    const [usage, config] = await tx.getAll(ref, db.doc('settings/app'));
    const settings = config.data() || {}, data = usage.data() || {};
    const day = kstToday(), key = day.slice(0, 7), month = data.months?.[key] || {};
    const count = lanes.length || 1;
    if (monthLeft(settings, { month }) < count) return '월간 AI 한도 도달';
    if (data.blockedUntil > new Date().toISOString()) return '무료 사용량 초과 대기 중';
    const patch = { months: { [key]: { calls: (month.calls || 0) + count } } };
    if (lanes.length) {
      if (settings.aiAutoEnabled === false || settings.limits3?.autoAnalyze === false)
        return '관리자 설정으로 자동 분석 중지';
      const today = data.days?.[day] || {}, auto = (today.auto || 0) + count;
      if (auto > Math.min(limit, limitOf(settings))) return '하루 자동 분석 한도 도달';
      const slots = { ...today.slots };
      for (const lane of lanes) slots[lane] = (slots[lane] || 0) + 1;
      patch.days = { [day]: { auto, slots } };
      // 서버가 응답 저장 전에 종료되면 당일 자동 재전송하지 않는다.
      if(queueIds.length)patch.days[day].pendingIds=[...new Set([...(today.pendingIds||[]),...queueIds])];
    }
    tx.set(ref, patch, { merge: true });
    return null;
  });
}

export async function reserveManual() {
  const reason = await reserveGeneration();
  if (reason) throw Object.assign(new Error(reason), { status: 429, expose: true, notSent: true });
}
