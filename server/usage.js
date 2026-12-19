// Firestore 사용량 앱 내부 계측 (추정값)
// - Firestore SDK의 읽기·쓰기 호출을 가로채 기능(요청 경로)별로 문서 읽기·쓰기 건수를 센다.
// - 실제 과금 기준(Google Cloud 청구)과 차이가 있을 수 있으므로 화면에는 항상 "앱 내부 추정값"으로 표시한다.
// - 계측 결과는 인스턴스 메모리에 모았다가 최대 1분에 한 번 meta/usage 문서 1건에 합산 저장한다(계측 자체의 비용 최소화).
import { AsyncLocalStorage } from 'node:async_hooks';
import { Firestore, DocumentReference, Query, Transaction, WriteBatch, BulkWriter, FieldValue, FieldPath } from 'firebase-admin/firestore';

export const usageCtx = new AsyncLocalStorage();
const pending = new Map(); // feature -> { r, w, full }
let lastFlush = Date.now();
let patched = false;

const kstDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const featureKey = (f) => String(f || 'background').replace(/[^\w가-힣/-]+/g, '_').replace(/\/\d+(?=\/|$)/g, '/:id').slice(0, 80);

export function countUsage(kind, n = 1, feature) {
  const f = featureKey(feature || usageCtx.getStore()?.feature);
  const c = pending.get(f) || { r: 0, w: 0, full: 0 };
  c[kind] += n;
  pending.set(f, c);
}
// 기능 이름을 붙여 실행 (예: 정기 작업)
export const withFeature = (feature, fn) => usageCtx.run({ feature }, fn);

export function instrumentFirestore() {
  if (patched) return;
  patched = true;
  const wrapRead = (proto, name, countOf) => {
    const orig = proto?.[name];
    if (typeof orig !== 'function') return;
    proto[name] = async function (...args) {
      const res = await orig.apply(this, args);
      try { countUsage('r', countOf(res, args)); } catch { /* ignore */ }
      return res;
    };
  };
  const wrapWrite = (proto, names) => {
    for (const name of names) {
      const orig = proto?.[name];
      if (typeof orig !== 'function') continue;
      proto[name] = function (...args) { countUsage('w', 1); return orig.apply(this, args); };
    }
  };
  wrapRead(DocumentReference.prototype, 'get', () => 1);
  wrapRead(Query.prototype, 'get', (snap) => Math.max(1, snap?.size || 0)); // 결과가 없어도 최소 1건 과금
  // 집계(count) 쿼리: 1건으로 계산 (AggregateQuery 클래스는 공개 export가 없어 count() 결과를 감싼다)
  const origCount = Query.prototype.count;
  if (typeof origCount === 'function') {
    Query.prototype.count = function (...args) {
      const aq = origCount.apply(this, args);
      const g = aq.get.bind(aq);
      aq.get = async (...a) => { const r = await g(...a); countUsage('r', 1); return r; };
      return aq;
    };
  }
  wrapRead(Firestore.prototype, 'getAll', (res) => Math.max(1, res?.length || 0));
  wrapRead(Transaction.prototype, 'get', (res) => (res && typeof res.size === 'number' ? Math.max(1, res.size) : 1));
  wrapWrite(DocumentReference.prototype, ['set', 'update', 'delete', 'create']);
  wrapWrite(WriteBatch.prototype, ['set', 'update', 'delete', 'create']);
  wrapWrite(Transaction.prototype, ['set', 'update', 'delete', 'create']);
  wrapWrite(BulkWriter.prototype, ['set', 'update', 'delete', 'create']);
}

// 전체 조회(컬렉션 전체 읽기) 발생 기록
export const countFullLoad = (feature) => countUsage('full', 1, feature);

// 1분에 한 번만 저장(force: 정기 작업 종료 시 등)
export async function flushUsage(fdb, { force = false } = {}) {
  if (!pending.size) return;
  if (!force && Date.now() - lastFlush < 60000) return;
  lastFlush = Date.now();
  const d = kstDay();
  // 기능 이름에 '/'가 들어가므로 점 표기 문자열 경로 대신 FieldPath를 쓴다(문자열 경로는 '/' 불가 → 저장 실패)
  const args = [new FieldPath('updatedAt'), new Date().toISOString()];
  for (const [f, c] of pending) {
    for (const k of ['r', 'w', 'full']) if (c[k]) args.push(new FieldPath('days', d, f, k), FieldValue.increment(c[k]));
  }
  pending.clear();
  const ref = fdb().doc('meta/usage');
  await usageCtx.run({ feature: 'usage-meter' }, async () => {
    await ref.update(...args).catch(async (e) => {
      if (e.code !== 5 && !/NOT_FOUND|No document/i.test(e.message)) throw e;
      await ref.set({ days: {} });
      await ref.update(...args);
    });
  }).catch((e) => console.error('usage flush failed', e.message));
}

// 관리자 화면용: 최근 일자별 기능별 합계 (문서 1건 읽기)
export async function usageReport(fdb, days = 14) {
  const s = await fdb().doc('meta/usage').get();
  const all = (s.exists && s.data().days) || {};
  const keys = Object.keys(all).sort().slice(-days);
  // 오래된 날짜(40일 초과)는 정리
  const old = Object.keys(all).sort().slice(0, -40);
  if (old.length) { const p = {}; for (const k of old) p[`days.${k}`] = FieldValue.delete(); await fdb().doc('meta/usage').update(p).catch(() => {}); }
  return keys.map((date) => {
    const fs = all[date] || {};
    const features = Object.entries(fs).map(([f, c]) => ({ feature: f, r: c.r || 0, w: c.w || 0, full: c.full || 0 })).sort((a, b) => b.r - a.r);
    return { date, reads: features.reduce((n, x) => n + x.r, 0), writes: features.reduce((n, x) => n + x.w, 0), fullLoads: features.reduce((n, x) => n + x.full, 0), features };
  });
}
// 이 인스턴스에서 아직 저장되지 않은 계측값(테스트·진단용)
export const pendingUsage = () => Object.fromEntries(pending);
