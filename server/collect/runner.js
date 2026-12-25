// 자동 수집 실행기: 수집처별 독립 실행(오류 격리), 시간 예산 안에서 분할 처리 → 남은 작업은 다음 실행에서 이어서,
// 중복 실행 방지(잠금), 제한적 재시도, 수집 이력 기록, 중복 등록 방지와 기존 자료 변경 감지.
import crypto from 'node:crypto';
import { lineDiff } from '../../shared/infoTrack.js';
import { fdb } from '../firebase.js';
import { now, getSettings, allRecords, createRecord, updateRecord, getRecord, commit, bumpState, stateField } from '../store.js';
import { kstToday } from '../../shared/schema.js';
import { ADAPTERS } from './adapters.js';
import { lawAdapter } from './laws.js';
import { classify, guessCategory } from './keywords.js';
import { parseConfig } from './net.js';
import { aiStatus } from '../ai.js';
import { reflectInbox } from './reflect.js';
import { relationIndex, attachmentAdds, importantChange } from '../../shared/collectDiag.js';

export const LAW_METHOD = '공식 Open API(국가법령정보센터)';
export const adapterFor = (method) => (method === LAW_METHOD ? lawAdapter : ADAPTERS[method]);
export const isAutoMethod = (m) => !!adapterFor(m);

const sha1 = (x) => crypto.createHash('sha1').update(String(x)).digest('hex');
const md5 = (x) => crypto.createHash('md5').update(String(x)).digest('hex');
const normUrl = (u) => String(u || '').trim().replace(/#.*$/, '').replace(/\/$/, '').toLowerCase();

// ───────── 일정 ─────────
// Vercel Cron: vercel.json "10 21 * * *"(UTC) = 매일 06:10 KST. Hobby 요금제는 하루 1회, 지정한 시(hour) 안에서 실행 시각이 달라질 수 있다.
export const CRON_DESC = '매일 06:10(KST) 목표 · 수집 하루 1회, AI 분석 07:30·11:30·16:30 별도 실행(지연 가능)';
export function nextCronAt(from = new Date()) {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 21, 10));
  if (d <= from) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
// 정기 작업은 하루 1회(06:10)라 수집 주기를 그대로 적용하면 오후에 수동 수집한 곳이 다음 날 아침을 건너뛴다.
// 하루 단위 실행 간격만큼 여유(최대 18시간, 주기의 75% 이내)를 두고 '수집할 때가 됨'으로 판단한다.
const intervalMs = (src) => Math.max(Number(src.data.intervalHours) || 24, 1) * 3600000;
const slackMs = (src) => Math.min(18 * 3600000, intervalMs(src) * 0.75);
export function isDue(src, st = {}, at = Date.now()) {
  if (st.cursor || !st.lastSuccessAt) return true;
  return at - new Date(st.lastSuccessAt).getTime() >= intervalMs(src) - slackMs(src);
}
export function nextRunAt(src, st = {}) {
  if (!src.data.active || !isAutoMethod(src.data.method)) return null;
  if (st.cursor) return nextCronAt().toISOString();
  const base = st.lastSuccessAt ? new Date(st.lastSuccessAt).getTime() + intervalMs(src) - slackMs(src) : Date.now();
  return nextCronAt(new Date(Math.max(base, Date.now()))).toISOString();
}
const BACKFILL_DAYS = { '7일': 7, '30일': 30, '90일': 90, '1년': 365 };
export function backfillStart(src) {
  if (src.data.backfill === '사용자 지정' && src.data.backfillFrom) return src.data.backfillFrom;
  const days = BACKFILL_DAYS[src.data.backfill] || 30;
  return new Date(Date.now() - days * 86400000 + 9 * 3600000).toISOString().slice(0, 10);
}

// ───────── 상태·이력 ─────────
const statusRef = (id) => fdb().doc(`collect_status/${id}`);
// 수집 상태는 수집 실행이 끝날 때만 바뀌므로 메모리에 캐시하고, meta/state.collectRev가 바뀌었거나 10분이 지나면 다시 읽는다.
// (화면 동기화마다 collect_status 컬렉션 전체를 읽던 비용을 줄임)
let statusCache = null;
async function statusMap() {
  const rev = stateField('collectRev') || 0;
  if (statusCache && statusCache.rev === rev && Date.now() - statusCache.at < 600000) return statusCache.map;
  const snap = await fdb().collection('collect_status').get();
  statusCache = { rev, at: Date.now(), map: new Map(snap.docs.map((d) => [Number(d.id), d.data()])) };
  return statusCache.map;
}
async function statusChanged() { statusCache = null; await bumpState('collectRev').catch(() => {}); }
export const invalidateCollectStatus = statusChanged; // 5.5-E 링크 점검·읽기 진단 기록 후 화면 갱신
export async function collectStatusAll() {
  const m = await statusMap();
  return allRecords({ type: 'source' }).map((r) => {
    const st = m.get(r.id) || {};
    return { id: r.id, lastSuccessAt: null, lastAttemptAt: null, lastOk: null, lastMessage: '', ...st, cursor: st.cursor ? true : false, nextRunAt: nextRunAt(r, st), auto: isAutoMethod(r.data.method) };
  });
}
export async function collectLogs(sourceId) {
  const snap = await fdb().collection('collect_logs').orderBy('at', 'desc').limit(sourceId ? 500 : 200).get();
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data(), ok: d.data().ok ? 1 : 0 }));
  if (sourceId) rows = rows.filter((r) => r.source_id === sourceId).slice(0, 100);
  return rows;
}
async function logCollect(sourceId, log) {
  await fdb().collection('collect_logs').add({ source_id: sourceId, new_count: 0, changed_count: 0, ...log });
}

// ───────── 저장: 중복 방지 + 변경 감지 ─────────
function indexes() {
  const byHash = new Map(); const byUrl = new Map(); const byExt = new Map();
  for (const r of allRecords({ type: 'inbox', includeDeleted: true })) {
    if (r.data.hash) byHash.set(r.data.hash, r);
    if (r.data.url) byUrl.set(normUrl(r.data.url), r);
    if (r.data.externalId) byExt.set(`${r.data.sourceId}|${r.data.externalId}`, r);
  }
  const infoUrls = new Set(allRecords({ type: 'info' }).map((r) => normUrl(r.data.url)).filter(Boolean));
  return { byHash, byUrl, byExt, infoUrls };
}
// 5.5-E 연결 테스트용 읽기 진단: 수집처에서 읽은 항목이 이미 저장됐는지(저장 없이 판정)
export function storedCheck(src, items = [], st = {}) {
  const idx = indexes();
  const lastOkDay = st.lastSuccessAt ? new Date(new Date(st.lastSuccessAt).getTime() + 9 * 3600000).toISOString().slice(0, 10) : '';
  const from = backfillStart(src); // 최초 수집 기간보다 오래된 게시물은 원래 수집 대상이 아니다
  let invalid = 0; let stored = 0; const fresh = []; const missed = [];
  for (const it of items.slice(0, 500)) {
    if (!it.title) { invalid++; continue; }
    const externalId = String(it.externalId || it.url || it.title).slice(0, 500);
    const byUrl = it.url && !it.sharedUrl;
    const hit = idx.byHash.get(sha1(`${src.id}|${externalId}`)) || idx.byExt.get(`${src.id}|${externalId}`) || (byUrl ? idx.byUrl.get(normUrl(it.url)) || (idx.infoUrls.has(normUrl(it.url)) ? true : null) : null);
    if (hit) { stored++; continue; }
    const posted = String(it.postedAt || '').slice(0, 10);
    // 마지막 성공 수집일보다 먼저 게시됐는데 저장되지 않은 항목 = 누락 의심(다음 수집에서 저장됨)
    if (lastOkDay && posted && posted < lastOkDay && posted >= from) missed.push({ title: String(it.title).slice(0, 120), postedAt: posted });
    else if (!posted || posted >= from) fresh.push({ title: String(it.title).slice(0, 120), postedAt: posted });
  }
  return { fetched: Math.min(items.length, 500), invalid, stored, fresh: fresh.length, missed: missed.length, missedSamples: missed.slice(0, 5), freshSamples: fresh.slice(0, 3) };
}
const attText = (atts = []) => atts.filter((a) => a?.url).map((a) => `${a.name || '첨부'} | ${a.url}`).join('\n');
// version(게시판 수정일시·페이지 지문 등)을 주는 수집기만 해시에 포함한다(기존 자료의 해시는 그대로 유지)
const contentHashOf = (it) => md5(`${it.title}|${(it.body || '').replace(/\s+/g, ' ').trim()}|${(it.attachments || []).map((a) => a.url).sort().join(',')}${it.version ? `|v:${it.version}` : ''}`);

async function saveBody(id, body) {
  if (!body) return;
  await fdb().doc(`collect_text/${id}`).set({ body: String(body).slice(0, 20000), at: now() }).catch(() => {});
}
export async function getBody(id) {
  const s = await fdb().doc(`collect_text/${id}`).get();
  return s.exists ? s.data().body || '' : '';
}

export async function saveItems(src, items, { onNew, onChanged } = {}) {
  const settings = getSettings();
  const idx = indexes();
  const cfg = parseConfig(src);
  const aiOn = aiStatus().enabled && settings.aiAutoEnabled !== false && settings.limits3?.autoAnalyze !== false;
  const today = kstToday();
  let added = 0; let changed = 0; let skipped = 0; let invalid = 0; let dup = 0; let excluded = 0; let related = 0;
  // 5.5-E 정정·후속·다른 수집처 중복 후보 판정용(최근 45일 수집 자료 제목, 수집 실행당 1회 계산)
  const rel = relationIndex(allRecords({ type: 'inbox' }).filter((r) => !r.deletedAt && !r.demo), { today, days: 45 });
  for (const it of items.slice(0, 500)) {
    if (!it.title) { skipped++; invalid++; continue; }
    const externalId = String(it.externalId || it.url || it.title).slice(0, 500);
    const hash = sha1(`${src.id}|${externalId}`);
    const contentHash = contentHashOf(it);
    // sharedUrl: 여러 자료가 같은 주소를 쓰는 경우(예: 법령 본문 페이지) — 주소로 같은 자료를 판단하지 않는다
    const byUrl = it.url && !it.sharedUrl;
    const prev = idx.byHash.get(hash) || idx.byExt.get(`${src.id}|${externalId}`) || (byUrl ? idx.byUrl.get(normUrl(it.url)) : null);
    if (!prev) {
      if (byUrl && idx.infoUrls.has(normUrl(it.url))) { skipped++; excluded++; continue; } // 이미 정식 등록된 원문
      const found = rel.match(it.title, { sourceId: src.id, official: rel.isOfficial(src) });
      // 공식 원문 우선: 공식 기관 자료가 나중에 들어오면 먼저 수집된 비공식 자료를 '중복 후보'로 돌리고 새 공식 자료를 기준으로 둔다
      const relation = found && !(found.kind === 'duplicate' && found.preferThis) ? found : null;
      const c = classify({ title: it.title, body: it.body }, settings, src.data.keywords || []);
      const category = it.category || guessCategory(it, cfg.category);
      const rec = await createRecord('inbox', {
        title: it.title.slice(0, 300), sourceId: src.id, sourceOrg: cfg.org || src.data.name, category, url: it.url || '',
        publishedAt: it.postedAt || '', modifiedAt: it.modifiedAt || '', collectedAt: today, promulgatedAt: it.promulgatedAt || '', effectiveAt: it.effectiveAt || '', occurredAt: it.occurredAt || '',
        summary: (it.body || '').slice(0, 800), attachments: attText(it.attachments),
        industries: c.industries, workAreas: c.workAreas, priority: c.priority, tags: c.matchedKeywords.slice(0, 8), matchedKeywords: c.matchedKeywords,
        relevance: c.relevance, status: '검토 대기', aiStatus: aiOn && c.relevance !== '낮음' && !it.extra?.imageOnly && !it.extra?.titleOnly ? '대기' : '미대상', important: c.important || relation?.kind === 'correction', changed: false,
      }, { extra: { hash, sig: contentHash, contentHash, externalId, score: c.score, firstSeenAt: now(), changeCount: 0, ...(it.extra || {}), ...(relation ? { relKind: relation.kind, relTo: relation.id || null } : {}) } });
      await saveBody(rec.id, it.body);
      idx.byHash.set(hash, rec); if (byUrl) idx.byUrl.set(normUrl(it.url), rec);
      rel.add(rec);
      // 정정 보도: 선행 자료에 '정정 보도 있음'을 남긴다(선행 자료 내용은 바꾸지 않음)
      if (relation?.kind === 'correction' && relation.id) { const o = getRecord(relation.id); if (o && !o.deletedAt) updateRecord(o.id, {}, { action: 'correction-linked', extra: { correctedBy: rec.id } }); }
      if (found && found !== relation) { const o = getRecord(found.id); if (o && !o.deletedAt && o.data.relKind !== 'correction') { /* 정정 보도 표시는 유지 */ updateRecord(o.id, {}, { action: 'duplicate-official', extra: { relKind: 'duplicate', relTo: rec.id } }); related++; } }
      if (relation) related++;
      added++;
      // 수집 즉시 정보 유형을 분류해 모니터링 메뉴에 초안으로 반영(실패해도 수집 결과는 유지)
      try { await reflectInbox(rec); } catch (e) { console.error('reflect', rec.id, e.message); }
      if (onNew) await onNew(rec, c);
      continue;
    }
    if (prev.deletedAt) { skipped++; excluded++; continue; }
    const prevHash = prev.data.contentHash;
    if (!prevHash) { updateRecord(prev.id, {}, { extra: { contentHash, externalId } }); skipped++; dup++; continue; } // 이전 버전 자료: 기준값만 기록
    if (prevHash === contentHash) { skipped++; dup++; continue; }
    // 원문 또는 첨부 변경 → 신규 등록하지 않고 변경 이력 생성(updateRecord가 변경 내역을 이력에 남김)
    const patch = { title: it.title.slice(0, 300), summary: (it.body || '').slice(0, 800), attachments: attText(it.attachments), changed: true };
    if (it.modifiedAt) patch.modifiedAt = it.modifiedAt;
    if (it.effectiveAt) patch.effectiveAt = it.effectiveAt;
    if (prev.data.status === '제외') patch.status = '검토 대기';
    if (prev.data.aiStatus === '완료' && aiOn) patch.aiStatus = '대기';
    // 5-E 변경 부분만 보기: 요약(최대 800자) 기준 추가·삭제 문장 최대 6줄씩만 저장(자료 크기 최소화)
    const lastDiff = lineDiff(prev.data.summary, patch.summary);
    // 5.5-E 신규 첨부·중요 변경(날짜·기한·조문·벌칙 등) 표시 — 변경 판단 근거만 짧게 저장
    const attAdded = attachmentAdds(prev.data.attachments, patch.attachments);
    const imp = importantChange(lastDiff, attAdded);
    const upd = updateRecord(prev.id, patch, { action: 'source-changed', extra: { sig: contentHash, contentHash, changeCount: (prev.data.changeCount || 0) + 1, lastChangedAt: now(), lastDiff, lastAttAdded: attAdded.slice(0, 5), changeImportant: imp.important, changeNote: imp.note } });
    await saveBody(prev.id, it.body);
    changed++;
    try { await reflectInbox(upd, { sourceChanged: true }); } catch (e) { console.error('reflect', upd.id, e.message); }
    if (onChanged) await onChanged(upd);
  }
  return { added, changed, skipped, invalid, dup, excluded, related, fetched: Math.min(items.length, 500) };
}

// ───────── 잠금 ─────────
async function acquireLock(ms, owner) {
  const ref = fdb().doc('meta/collect_lock');
  return fdb().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists && s.data().until > Date.now()) return false;
    tx.set(ref, { until: Date.now() + ms, owner, at: now() });
    return true;
  });
}
async function releaseLock(owner) {
  const ref = fdb().doc('meta/collect_lock');
  await fdb().runTransaction(async (tx) => { const s = await tx.get(ref); if (s.exists && s.data().owner === owner) tx.delete(ref); }).catch(() => {});
}

// ───────── 사이트 구조 변경 감지 ─────────
// 수집기가 돌려준 응답 형태(shape: 항목 이름 목록)와 전체 건수를 직전 성공 때와 비교한다.
// 항목 구성이 바뀌거나, 전에는 자료가 있었는데 0건이 되면 '구조 변경 의심'으로 표시하고 알린다(수집 결과는 그대로 저장).
export function structureCheck(st, r) {
  const fields = {};
  if (r.shape !== undefined) fields.shape = r.shape;
  if (r.total !== undefined && r.total !== null) fields.lastTotal = r.total;
  let alert = '';
  if (r.shape && st.shape && r.shape !== st.shape) alert = '응답 항목 구성이 이전과 다릅니다(사이트 구조 변경 의심).';
  else if (r.total === 0 && Number(st.lastTotal) > 0) alert = `이전에는 ${st.lastTotal}건이 조회되었으나 이번에는 0건입니다(구조 변경 또는 일시 장애 의심).`;
  if (alert) { fields.structureAlert = alert; fields.structureAlertAt = now(); } else if (r.shape !== undefined || r.total !== undefined) fields.structureAlert = '';
  return { alert, fields };
}

// ───────── 수집처 1건 실행 ─────────
// 실제 수집 실행이 성공하고 이 수집처에서 저장된 자료가 1건 이상 있으면 "연결 확인(운영 저장 확인 전)"·"미확인"·"추가 설정 필요" 상태를 "운영 수집·저장 확인"으로 올린다(시스템이 확인한 사실만 기록).
// 같은 이름의 기관 바로가기(수동) 항목도 같은 상태일 때만 함께 갱신. 다른 상태(사용자가 바꾼 값 포함)는 건드리지 않는다.
const PENDING = ['연결 확인(운영 저장 확인 전)', '미확인', '추가 설정 필요'];
function promoteVerified(src, added, stored, at) {
  const day = String(at).slice(0, 10);
  const note = () => `운영 서버 ${day} 자동 확인: 실제 수집 성공(이번 신규 ${added}건), 이 수집처에서 저장된 자료 ${stored}건 확인 → "운영 수집·저장 확인"으로 갱신.`;
  const cur = getRecord(src.id);
  if (PENDING.includes(cur?.data.automation || '미확인')) updateRecord(src.id, { automation: '운영 수집·저장 확인', automationNote: [cur.data.automationNote, note()].filter(Boolean).join('\n') }, { action: 'collect-verify' });
  const org = allRecords({ type: 'source' }).find((o) => (o.data.method || '수동') === '수동' && o.data.name === src.data.category && PENDING.includes(o.data.automation || '미확인'));
  if (org) updateRecord(org.id, { automation: '운영 수집·저장 확인', automationNote: [org.data.automationNote, `${note()} (수집처: ${src.data.name})`].filter(Boolean).join('\n') }, { action: 'collect-verify' });
}
async function runSource(src, { timeLeft, recollect = false, notify }) {
  const adapter = adapterFor(src.data.method);
  const at = now();
  const ref = statusRef(src.id);
  const st = (await ref.get()).data() || {};
  if (!adapter) return { id: src.id, skipped: '자동 수집 방식이 아님' };
  if (!src.data.feedUrl && src.data.method !== LAW_METHOD) {
    const msg = '수집 주소가 설정되지 않았습니다.';
    await ref.set({ lastAttemptAt: at, lastOk: false, lastMessage: msg, needsSetup: true }, { merge: true });
    await logCollect(src.id, { at, ok: false, message: msg });
    return { id: src.id, error: msg };
  }
  const since = recollect ? backfillStart(src) : st.lastSuccessAt ? new Date(new Date(st.lastSuccessAt).getTime() - 3 * 86400000 + 9 * 3600000).toISOString().slice(0, 10) : backfillStart(src);
  const isNewIdx = indexes();
  const ctx = {
    since, cursor: recollect ? null : st.cursor || null, timeLeft,
    isNew: (it) => !isNewIdx.byHash.get(sha1(`${src.id}|${String(it.externalId || it.url || it.title).slice(0, 500)}`)) && !(it.url && !it.sharedUrl && isNewIdx.byUrl.get(normUrl(it.url))),
  };
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await adapter(src, ctx);
      const saved = await saveItems(src, r.items || [], {
        onNew: async (rec, c) => {
          if (rec.data.relKind === 'correction') await notify('collect', '자동 수집: 정정 보도', rec.data.title, `/inbox/${rec.id}`, `inb:${rec.id}`);
          else if (c.important) await notify('collect', '자동 수집: 중요 정보', rec.data.title, `/inbox/${rec.id}`, `inb:${rec.id}`);
        },
        onChanged: async (rec) => { await notify('collect', rec.data.changeImportant ? '자동 수집: 기존 자료 중요 변경 감지' : '자동 수집: 기존 자료 변경 감지', `${rec.data.title}${rec.data.changeNote ? ` — ${rec.data.changeNote}` : ''}`, `/inbox/${rec.id}`, `chg:${rec.id}:${rec.data.contentHash}`); },
      });
      if (r.done !== false) { const stored = allRecords({ type: 'inbox' }).filter((x) => x.data.sourceId === src.id).length; if (stored > 0) promoteVerified(src, saved.added, stored, at); }
      await commit();
      // 5.5-E 요청 성공과 별개로 '실제로 읽은 자료'를 기록(읽은 건수·제목 없는 항목·중복·제외·연속 0건 횟수)
      const read = { lastFetched: saved.fetched, lastInvalid: saved.invalid, lastDup: saved.dup, lastExcluded: saved.excluded, lastRelated: saved.related, zeroStreak: saved.fetched > 0 ? 0 : (Number(st.zeroStreak) || 0) + 1, ...(saved.fetched > 0 ? { lastReadAt: at } : {}) };
      const readLog = { fetched_count: saved.fetched, dup_count: saved.dup, invalid_count: saved.invalid };
      if (r.partialError) { // 일부 대상 확인 실패: 처리된 자료는 저장하고, 수집처는 실패로 기록(성공·변경 없음으로 숨기지 않음)
        const pm = String(r.partialError).slice(0, 500);
        await ref.set({ runs: (st.runs || 0) + 1, lastAttemptAt: at, lastOk: false, lastMessage: pm, failCount: (st.failCount || 0) + 1, needsSetup: false, lastNew: saved.added, lastChanged: saved.changed, ...read }, { merge: true });
        await logCollect(src.id, { at, ok: false, message: pm, new_count: saved.added, changed_count: saved.changed, ...readLog });
        await notify('collect-fail', '자동 정보 수집 일부 실패', `${src.data.name}: ${pm}`, `/sources/${src.id}`, `cfail:${src.id}:${kstToday()}`);
        return { id: src.id, name: src.data.name, ...saved, error: pm };
      }
      const struct = structureCheck(st, r);
      const msg = `${r.note || ''}${r.done === false ? ' · 남은 작업은 다음 실행에서 이어서 처리' : ''}${struct.alert ? ` · ⚠ ${struct.alert}` : ''}`.trim();
      await ref.set({ runs: (st.runs || 0) + 1, okRuns: (st.okRuns || 0) + 1, lastAttemptAt: at, lastOk: true, lastMessage: msg.slice(0, 500), ...(r.done === false ? {} : { lastSuccessAt: at }), cursor: r.done === false ? (r.cursor || { resume: true }) : null, failCount: 0, needsSetup: false, lastNew: saved.added, lastChanged: saved.changed, lastSkipped: saved.skipped, ...read, ...struct.fields }, { merge: true });
      if (struct.alert) await notify('collect-fail', '수집처 구조 변경 의심', `${src.data.name}: ${struct.alert}`, `/sources/${src.id}`, `cstruct:${src.id}:${kstToday()}`);
      await logCollect(src.id, { at, ok: true, message: msg.slice(0, 500), new_count: saved.added, changed_count: saved.changed, skip_count: saved.skipped, ...readLog, partial: r.done === false, recollect, since });
      return { id: src.id, name: src.data.name, ...saved, partial: r.done === false, note: r.note };
    } catch (e) {
      lastErr = e;
      const msg = e.name === 'AbortError' || e.name === 'TimeoutError' ? '응답 시간 초과' : e.message;
      lastErr.msg = msg;
      if (e.needsSetup || attempt === 2 || timeLeft() < 40000 || /robots\.txt|형식이 아닙니다|HTTP 4\d\d/.test(msg)) break;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  const msg = String(lastErr.msg || lastErr.message).slice(0, 500);
  await ref.set({ runs: (st.runs || 0) + 1, lastAttemptAt: at, lastOk: false, lastMessage: msg, failCount: (st.failCount || 0) + 1, needsSetup: !!lastErr.needsSetup, ...(lastErr.structure ? { structureAlert: msg, structureAlertAt: at } : {}) }, { merge: true });
  await logCollect(src.id, { at, ok: false, message: msg });
  if (!lastErr.needsSetup) await notify('collect-fail', '자동 정보 수집 실패', `${src.data.name}: ${msg}`, `/sources/${src.id}`, `cfail:${src.id}:${kstToday()}`);
  return { id: src.id, name: src.data.name, error: msg, needsSetup: !!lastErr.needsSetup };
}

// ───────── 전체/선택 실행 ─────────
// sourceIds가 있으면 그 수집처만(주기와 무관하게) 실행. budgetMs 안에서 처리하고 남은 수집처는 pending으로 돌려준다.
export async function runCollection({ sourceIds = null, budgetMs = 200000, recollect = false, trigger = 'manual', notify = async () => {}, manualAll = false } = {}) {
  const settings = getSettings();
  if (!sourceIds && !manualAll && !settings.collectorEnabled) return { skipped: '자동 수집 사용 안 함(환경설정에서 자동 수집을 켜세요)', results: [], pending: [] };
  const started = Date.now();
  const timeLeft = () => budgetMs - (Date.now() - started);
  const owner = `${trigger}-${started}-${Math.random().toString(36).slice(2, 8)}`;
  if (!(await acquireLock(budgetMs + 60000, owner))) return { busy: true, message: '다른 수집 작업이 실행 중입니다. 잠시 후 다시 시도하세요.' };
  try {
    const status = new Map((await fdb().collection('collect_status').get()).docs.map((d) => [Number(d.id), d.data()]));
    let targets = allRecords({ type: 'source' }).filter((s) => isAutoMethod(s.data.method));
    if (sourceIds) targets = targets.filter((s) => sourceIds.includes(s.id));
    else {
      targets = targets.filter((s) => s.data.active).filter((s) => {
        if (manualAll) return true;
        return isDue(s, status.get(s.id) || {});
      });
      // 이어서 처리할 작업 → 한 번도 성공 못한 곳 → 오래된 순
      targets.sort((a, b) => (status.get(b.id)?.cursor ? 1 : 0) - (status.get(a.id)?.cursor ? 1 : 0) || String(status.get(a.id)?.lastSuccessAt || '').localeCompare(String(status.get(b.id)?.lastSuccessAt || '')));
    }
    const results = []; const pending = [];
    for (const src of targets) {
      if (timeLeft() < 35000) { pending.push(src.id); continue; }
      try { results.push(await runSource(src, { timeLeft, recollect, notify })); } catch (e) { results.push({ id: src.id, name: src.data.name, error: e.message }); }
    }
    await fdb().doc('meta/collect').set({ lastRunAt: now(), lastTrigger: trigger, ...(trigger === 'cron' ? { lastCronAt: now() } : {}), lastResults: results.map((r) => ({ id: r.id, ok: !r.error, added: r.added || 0, changed: r.changed || 0 })), pending }, { merge: true });
    return { results, pending, elapsedMs: Date.now() - started };
  } finally {
    await releaseLock(owner);
    await statusChanged();
  }
}

export async function collectMeta() {
  const [s, lock] = await Promise.all([fdb().doc('meta/collect').get(), fdb().doc('meta/collect_lock').get()]);
  const running = lock.exists && lock.data().until > Date.now() ? { since: lock.data().at || null } : null; // 수집 작업 실행 중(잠금 유효)
  return { ...(s.exists ? s.data() : {}), running, schedule: CRON_DESC, nextCronAt: nextCronAt().toISOString() };
}

// 누락 자료 재수집: 다음 실행에서 최초 수집 기간 전체를 다시 확인(중복은 자동 제외)
export async function requestRecollect(sourceId) {
  const src = getRecord(sourceId);
  if (!src || src.type !== 'source') throw Object.assign(new Error('수집처를 찾을 수 없습니다.'), { status: 404 });
  await statusRef(sourceId).set({ cursor: null }, { merge: true });
  await statusChanged();
}
