// 3-I 비용 관리 화면용 요약: 모두 앱 내부 계측·기록 기반 "추정치". 실제 청구 정보는 연결하지 않았으므로 확인 불가로 표시한다.
// - 읽는 문서: meta/ai_usage 1건(호출부에서 전달), 메모리 캐시(records·files). Storage 실측은 관리자가 요청할 때만 목록 조회.
import { allRecords, allFilesMeta, getSettings } from './store.js';
import { limits3, KIND_LIMIT } from './ai3.js';
import { kstToday, kstDateOf } from '../shared/schema.js';
import { costAlerts, budgetStep, monthlyUse } from '../shared/costAlert.js';

const KIND_LABEL = { auto: '자동 분석(수집자료)', manual: '수동 분석', impact: '당사 영향 분석', cert: '인정심사', certdoc: '준비서류 점검', docimpact: '사내문서 법령 대조', docdraft: '개정 초안', ppt: '교육 PPT', slide: 'PPT 개별 슬라이드', creative: '홍보물', report3: '업무보고', assistant: 'AI 업무비서', ra: '위험성평가 행 초안', srt: '자막 교정', topics: '교육 주제', law: '법령 분석' };
const NON_KIND = new Set(['calls', 'fail', 'reused', 'tokensIn', 'tokensOut', 'models', 'limitHits', 'impact']);
const LIMIT_KEYS = { aiDaily: '일일 AI 분석', docDaily: '일일 문서 분석', pptDaily: '일일 PPT 생성', imageDaily: '일일 이미지 생성' };

const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

// 기록 생성일(한국시간) 기준 일자별 건수
function countByDay(types, days, filter = () => true) {
  const set = new Set(days); const out = Object.fromEntries(days.map((d) => [d, 0]));
  for (const t of types) for (const r of allRecords({ type: t })) {
    if (r.deletedAt || r.demo || !filter(r)) continue;
    const d = kstDateOf(r.createdAt); if (set.has(d)) out[d] += 1;
  }
  return out;
}

export function costSummary({ ai, fsDays }) {
  const today = kstToday();
  const days = []; for (let i = 13; i >= 0; i -= 1) days.push(kstDateOf(new Date(Date.parse(`${today}T12:00:00+09:00`) - i * 864e5).toISOString()));
  const aiDays = Object.fromEntries((ai?.recentDays || []).map((d) => [d.date, d]));
  const lim = limits3(); const cost = getSettings().costConfig || {};
  // 1) AI 일별 요청 2) 모델별 토큰 3) 분석 유형별 7) 캐시 재사용
  const daily = days.map((d) => { const x = aiDays[d] || {}; return { date: d, calls: x.calls || 0, fail: x.fail || 0, reused: x.reused || 0, tokensIn: x.tokensIn ?? null, tokensOut: x.tokensOut ?? null }; });
  const models = {}; const kinds = {};
  for (const d of days) {
    const x = aiDays[d]; if (!x) continue;
    for (const [m, v] of Object.entries(x.models || {})) { const t = (models[m] ||= { model: m, calls: 0, in: 0, out: 0 }); t.calls += v.calls || 0; t.in += v.in || 0; t.out += v.out || 0; }
    for (const [k, v] of Object.entries(x)) if (!NON_KIND.has(k) && typeof v === 'number') { const t = (kinds[k] ||= { kind: k, label: KIND_LABEL[k] || k, calls: 0, today: 0 }); t.calls += v; if (d === today) t.today += v; }
  }
  // 오늘 기능별 사용량 대 관리자 한도
  const todayAi = aiDays[today] || {};
  const limitUse = Object.entries(LIMIT_KEYS).map(([key, label]) => {
    const used = key === 'imageDaily' ? 0 : Object.entries(KIND_LIMIT).filter(([, v]) => v === key).reduce((n, [k]) => n + (todayAi[k] || 0), 0);
    const max = Number(lim[key] ?? 0);
    return { key, label, used, max, pct: max > 0 ? Math.round((used / max) * 100) : null, warn: max > 0 && (used / max) * 100 >= Number(lim.warnPercent ?? 80) };
  });
  // 4) 문서 분석 건수 5) 교육자료 생성 건수 6) 이미지 생성 건수 (기록 생성일 기준, DEMO 제외)
  const docAnalyses = countByDay(['docimpact'], days);
  const certChecks = days.map((d) => (aiDays[d]?.certdoc || 0));
  const ppt = countByDay(['ppt'], days); const creative = countByDay(['creative'], days);
  const ig = getSettings().imageGen || {};
  // 9) Storage: 업로드 파일 메타의 크기 합(무료 계산). 보고서·PPT 등 서버가 만든 JSON은 포함되지 않음
  const files = allFilesMeta();
  const storage = { files: files.length, bytes: files.reduce((n, f) => n + (Number(f.size) || 0), 0), basis: '업로드 파일 기록(메타)의 크기 합 — 서버가 만든 보고서·PPT 데이터는 제외' };
  // 10) 예상 비용 11) 예산 대비: 단가가 모두 입력된 경우에만 계산
  const ym = today.slice(0, 7);
  const mFs = (fsDays || []).filter((d) => d.date.startsWith(ym)); const mAi = (ai?.recentDays || []).filter((d) => d.date.startsWith(ym));
  const reads = mFs.reduce((n, d) => n + d.reads, 0); const writes = mFs.reduce((n, d) => n + d.writes, 0);
  const tin = mAi.reduce((n, d) => n + (d.tokensIn || 0), 0); const tout = mAi.reduce((n, d) => n + (d.tokensOut || 0), 0);
  const parts = {
    firestore: num(cost.fsReadPer100k) != null && num(cost.fsWritePer100k) != null ? (reads / 1e5) * num(cost.fsReadPer100k) + (writes / 1e5) * num(cost.fsWritePer100k) : null,
    ai: num(cost.aiInPer1M) != null && num(cost.aiOutPer1M) != null ? (tin / 1e6) * num(cost.aiInPer1M) + (tout / 1e6) * num(cost.aiOutPer1M) : null,
    storage: num(cost.storagePerGB) != null ? (storage.bytes / 1024 ** 3) * num(cost.storagePerGB) : null,
  };
  const missing = Object.entries(parts).filter(([, v]) => v == null).map(([k]) => k);
  const monthEstimate = missing.length ? null : parts.firestore + parts.ai + parts.storage;
  const budget = num(cost.monthlyBudget);
  // 12) 최근 한도 초과 이력
  const hits = [];
  for (const d of [...days].reverse()) for (const [k, n] of Object.entries(aiDays[d]?.limitHits || {})) hits.push({ date: d, kind: k, label: k === 'quota' ? 'Gemini 무료 한도 초과 응답' : `${KIND_LABEL[k] || k} 관리자 한도 도달`, count: n });
  const ratio = budget && monthEstimate != null ? Math.round((monthEstimate / budget) * 1000) / 10 : null;
  const st = getSettings();
  const month = monthlyUse(ai?.month?.calls || 0, lim.aiMonthly);
  const paused = st.aiAutoEnabled === false || lim.autoAnalyze === false;
  const alerts = costAlerts({ budgetRatio: ratio, limitUse, month, blockedUntil: ai?.blockedUntil || null, paused });
  return {
    basis: '앱 내부 계측 추정치',
    alerts, month,
    billing: { connected: false, note: '실제 청구 정보는 연결되어 있지 않습니다. Firebase 콘솔(사용량 및 결제)과 Google AI Studio(결제)에서 확인하세요.' },
    days, daily, models: Object.values(models).sort((a, b) => b.calls - a.calls), kinds: Object.values(kinds).sort((a, b) => b.calls - a.calls),
    limitUse, limits: lim,
    work: { docAnalyses: days.map((d) => ({ date: d, docimpact: docAnalyses[d], certdoc: certChecks[days.indexOf(d)] })), edu: days.map((d) => ({ date: d, ppt: ppt[d], creative: creative[d] })) },
    images: { generated: 0, actual: true, service: false, enabled: !!ig.enabled, daily: Number(lim.imageDaily) || 0, note: '연결된 이미지 생성 서비스가 없어 생성 0건(실제 기록). 그림은 내장 픽토그램·도형으로만 만듭니다.' },
    reuse: { today: todayAi.reused || 0, d14: daily.reduce((n, d) => n + d.reused, 0) },
    firestore: { monthReads: reads, monthWrites: writes, note: '서버가 센 문서 읽기·쓰기(추정). 브라우저 실시간 구독·콘솔 조회는 포함되지 않음' },
    storage,
    estimate: { month: ym, parts, missing, total: monthEstimate, currency: cost.currency || 'USD', note: missing.length ? '단가가 입력되지 않은 항목이 있어 총 예상 비용을 계산하지 않았습니다.' : '입력한 단가 기준 추정치(실제 청구액 아님)' },
    budget: { monthly: budget, ratio, step: budgetStep(ratio), warnPercent: Number(lim.warnPercent ?? 80) },
    hits, lastLimit: ai?.lastLimit || null, quotaHitAt: ai?.quotaHitAt || null, blockedUntil: ai?.blockedUntil || null,
  };
}

// Storage 실측(관리자 요청 시에만): 버킷 목록 조회 1회, 10분 캐시
let storageCache = null;
export async function storageActual(bucket) {
  if (storageCache && Date.now() - storageCache.t < 600e3) return { ...storageCache.v, cached: true };
  let bytes = 0; let count = 0; const byPrefix = {};
  let q = { maxResults: 1000, autoPaginate: false };
  for (let page = 0; page < 10; page += 1) {
    const [files, next] = await bucket.getFiles(q);
    for (const f of files) { const s = Number(f.metadata?.size) || 0; bytes += s; count += 1; const p = String(f.name).split('/')[0]; byPrefix[p] = (byPrefix[p] || 0) + s; }
    if (!next?.pageToken) { q = null; break; }
    q = { ...q, pageToken: next.pageToken };
  }
  const v = { bytes, count, byPrefix, partial: !!q, at: new Date().toISOString() };
  storageCache = { t: Date.now(), v };
  return v;
}
