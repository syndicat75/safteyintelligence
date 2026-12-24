// 5.5-E 정보 수집 진단(서버·화면 공통). 저장된 수집 상태(collect_status)·수집 기록(collect_logs)·수집함 자료만 쓰며
// 외부 호출·AI 호출을 하지 않는다. "수집 요청 성공"과 "실제 자료를 읽었는지"를 따로 판정한다.
import { linkProblem } from './evidence.js';

// 지시서 중점 기관(7). 수집처 이름·기관·분류·주소·방식 글자로 대응 여부를 찾는다(대응 판정일 뿐 수집 품질 평가는 아님).
export const FOCUS = [
  { key: 'law', label: '국가법령정보센터', re: /국가법령|law\.go\.kr|법제처/ }, // '고용노동부 법령정보' RSS는 국가법령정보센터가 아님
  { key: 'moel', label: '고용노동부', re: /고용노동부|moel\.go\.kr/ },
  { key: 'kosha', label: '한국산업안전보건공단', re: /안전보건공단|kosha\.or\.kr|KOSHA/i },
  { key: 'library', label: '안전보건 자료실', re: /자료실|자료마당|기술지침|KOSHA\s*GUIDE|미디어|교육자료/i },
  { key: 'regional', label: '고용노동부 지방관서', re: /지방\s*(고용)?노동청|노동지청|지청|지방관서/ },
  { key: 'policy', label: '정부 정책·보도자료', re: /보도\s*자료|정책\s*(브리핑|자료|뉴스|동향)|korea\.kr|브리핑|policy\.do/ },
  { key: 'admrule', label: '행정규칙·고시', re: /행정규칙|고시|훈령|예규|admRul|행정예고|입법예고/ },
];
const srcText = (s) => { const d = s?.data || {}; return `${d.name || ''} ${d.org || ''} ${d.category || ''} ${d.feedUrl || ''} ${d.method || ''} ${d.memo || ''} ${d.targets || ''} ${d.collectConfig || ''}`; };
export const focusOf = (src) => FOCUS.filter((f) => f.re.test(srcText(src))).map((f) => f.key);
export const isOfficialSource = (src) => /고용노동부|안전보건공단|법제처|국가법령|공공데이터|노동청|정책브리핑|\.go\.kr|kosha\.or\.kr/.test(srcText(src));

const RESTRICT = [
  [/robots\.txt/i, '로봇 배제 규칙(robots.txt)으로 수집 금지 — 우회하지 않음'],
  [/로그인|CAPTCHA|캡차|captcha/i, '로그인·CAPTCHA가 필요한 페이지 — 우회하지 않음'],
  [/HTTP 429|Too Many|호출 한도|LIMITED_NUMBER/i, '호출 한도 초과(HTTP 429 등) — 다음 실행에서 재시도'],
  [/HTTP 40[13]\b|\b40[13]\b|forbidden|unauthorized|접근\s*(제한|거부)/i, '접근 거부(HTTP 401/403) — 인증키 또는 접근 제한 확인'],
];
export function restrictionOf(message) {
  const m = String(message || '');
  for (const [re, why] of RESTRICT) if (re.test(m)) return why;
  return '';
}

const day = (v) => String(v || '').slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${day(a)}T00:00:00Z`) - Date.parse(`${day(b)}T00:00:00Z`)) / 86400000);
const LEVEL = { '확인 불가': -1, 낮음: 0, 중간: 1, 높음: 2 };

// 마지막 실행에서 읽은 자료 판정
export function readVerdict(st = {}) {
  if (st.lastOk !== true) return { code: 'none', label: st.lastOk === false ? '요청 실패 — 읽은 자료 판정 불가' : '실행 기록 없음' };
  if (st.lastFetched === undefined || st.lastFetched === null) return { code: 'unknown', label: '읽은 건수 기록 전(5.5 이전 실행) — 다음 실행부터 판정' };
  const f = Number(st.lastFetched) || 0; const inv = Number(st.lastInvalid) || 0;
  if (f > 0 && inv / f >= 0.5) return { code: 'suspect', label: `읽은 ${f}건 중 제목 없는 항목 ${inv}건 — 화면 구조 변경 의심` };
  if (f > 0) return { code: 'ok', label: `정상 읽음 ${f}건(신규 ${st.lastNew || 0} · 변경 ${st.lastChanged || 0} · 중복 ${st.lastDup ?? st.lastSkipped ?? 0})` };
  if (st.structureAlert) return { code: 'suspect', label: `요청은 성공했으나 읽은 자료 0건 — ${st.structureAlert}` };
  if ((Number(st.zeroStreak) || 0) >= 3) return { code: 'suspect', label: `요청은 성공했으나 연속 ${st.zeroStreak}회 읽은 자료 0건 — 주소·구조 확인 필요` };
  return { code: 'empty', label: '요청 성공·읽은 자료 0건 — 새 게시물이 없었을 수 있음' };
}

// 중복 수집률: 최근 성공 실행(최대 10회) 기준. 읽은 건수가 기록된 실행만 쓰고, 없으면 신규+변경+제외 합으로 추정
export function dupRateOf(logs = []) {
  const ok = logs.filter((l) => l.ok).slice(0, 10);
  let dup = 0; let all = 0; let estimated = false;
  for (const l of ok) {
    if (Number.isFinite(Number(l.fetched_count)) && l.fetched_count !== undefined) { all += Number(l.fetched_count) || 0; dup += Number(l.dup_count ?? l.skip_count) || 0; }
    else if (l.skip_count !== undefined) { estimated = true; all += (Number(l.new_count) || 0) + (Number(l.changed_count) || 0) + (Number(l.skip_count) || 0); dup += Number(l.skip_count) || 0; }
  }
  return all ? { pct: Math.round((100 * dup) / all), runs: ok.length, estimated } : { pct: null, runs: ok.length, estimated };
}

// src: 수집처 레코드, st: collectStatusAll() 행, logs: 이 수집처 수집 기록(최신순), items: 이 수집처 수집함 자료(최신순), quality: sourceQuality 행
export function diagnoseSource(src, st = {}, { logs = [], items = [], quality = null, today, staleDays = 30 } = {}) {
  const d = src?.data || {};
  const reasons = []; const add = (level, text) => reasons.push({ level, text });
  const read = readVerdict(st);
  const linkBlocked = (st.linkCheck?.results || []).filter((r) => r.verdict === '접근 제한').length;
  const restricted = restrictionOf(st.lastOk === false ? st.lastMessage : '') || (linkBlocked ? `원문 링크 ${linkBlocked}건 접근 제한(HTTP 401/403/429)` : '');
  const interval = Math.max(Number(d.intervalHours) || 24, 1);
  const idle = quality?.idleDays ?? (items[0] ? daysBetween(today, items[0].data?.collectedAt || items[0].createdAt) : null);
  const recentItems = items.slice(0, 20);
  const noUrl = recentItems.filter((r) => !r.data?.url).length;
  const badUrl = recentItems.filter((r) => r.data?.url && linkProblem(r.data.url)).length;
  const fails30 = logs.filter((l) => !l.ok && today && daysBetween(today, l.at) <= 30);
  if (!d.active) add('확인 불가', '수집처 사용 안 함');
  else if (!st.auto) add('확인 불가', '수동 관리 정보원 — 자동 진단 대상 아님(원문 직접 확인)');
  else {
    if (!st.lastSuccessAt) add('높음', st.lastAttemptAt ? '한 번도 수집에 성공하지 않음' : '아직 실행 기록 없음');
    else {
      const gap = today ? daysBetween(today, st.lastSuccessAt) : 0;
      if (gap * 24 >= Math.max(2 * interval, 48)) add('중간', `마지막 성공 후 ${gap}일 수집 공백 — 그 사이 게시물 누락 가능`);
    }
    if (st.lastOk === false) add((Number(st.failCount) || 0) >= 3 ? '높음' : '중간', `최근 수집 실패${st.failCount ? `(연속 ${st.failCount}회)` : ''}: ${String(st.lastMessage || '').slice(0, 120)}`);
    if (read.code === 'suspect') add('높음', read.label);
    if (st.structureAlert && read.code !== 'suspect') add('높음', `구조 변경 의심: ${st.structureAlert}`);
    if (st.cursor) add('중간', '남은 작업이 다음 실행으로 이월됨(분할 처리 중)');
    if (restricted) add('높음', restricted);
    if (idle !== null && idle > staleDays) add('낮음', `${idle}일째 신규 자료 없음 — 정보원 갱신 여부 확인`);
    if (badUrl) add('중간', `최근 자료 ${badUrl}건 원문 링크 형식 오류`);
    if (recentItems.length && noUrl === recentItems.length) add('중간', '최근 자료 모두 원문 링크 없음');
  }
  const level = reasons.reduce((m, r) => (LEVEL[r.level] > LEVEL[m] ? r.level : m), reasons.length && reasons.every((r) => r.level === '확인 불가') ? '확인 불가' : '낮음');
  const dupRate = dupRateOf(logs);
  return {
    id: src.id, name: d.name || src.code, org: d.org || '', target: d.category || '', method: d.method || '수동',
    official: isOfficialSource(src), focus: focusOf(src), active: !!d.active, auto: !!st.auto, intervalHours: interval,
    lastSuccessAt: st.lastSuccessAt || null, lastAttemptAt: st.lastAttemptAt || null,
    request: { ok: st.lastOk ?? null, label: st.lastOk === true ? '성공' : st.lastOk === false ? '실패' : '기록 없음', message: String(st.lastMessage || '').slice(0, 300) },
    read: { ...read, fetched: st.lastFetched ?? null, added: st.lastNew ?? null, changed: st.lastChanged ?? null, dup: st.lastDup ?? null, invalid: st.lastInvalid ?? null, zeroStreak: Number(st.zeroStreak) || 0, lastReadAt: st.lastReadAt || null },
    recent: items.slice(0, 3).map((r) => ({ id: r.id, title: r.data?.title || '', date: r.data?.publishedAt || r.data?.collectedAt || '', url: linkProblem(r.data?.url) ? '' : r.data?.url || '' })),
    errors: { count30: fails30.length, last: fails30[0]?.message || '', lastAt: fails30[0]?.at || null },
    missing: { level, reasons: reasons.length ? reasons : [{ level: '낮음', text: '이상 징후 없음' }] },
    dupRate,
    relevance: { pct: quality?.relevantPct ?? null, usefulness: quality?.usefulness ?? null },
    links: { recent: recentItems.length, noUrl, bad: badUrl, check: st.linkCheck || null },
    restricted: restricted || '',
    idleDays: idle,
  };
}

// 중점 기관 대응 현황: 자동 수집 중 / 자동 수집 오류 / 수동 확인만 / 수집처 없음
export function focusCoverage(sources = [], statuses = new Map()) {
  return FOCUS.map((f) => {
    const list = sources.filter((s) => !s.deletedAt && !s.demo && f.re.test(srcText(s)));
    const auto = list.filter((s) => s.data?.active && statuses.get(s.id)?.auto);
    const okAuto = auto.filter((s) => statuses.get(s.id)?.lastOk !== false && statuses.get(s.id)?.lastSuccessAt);
    const manual = list.filter((s) => s.data?.active && !statuses.get(s.id)?.auto);
    const state = okAuto.length ? '자동 수집 중' : auto.length ? '자동 수집 오류·미실행' : manual.length ? '수동 확인만' : '수집처 없음';
    return { key: f.key, label: f.label, state, sources: list.map((s) => ({ id: s.id, name: s.data?.name || s.code, active: !!s.data?.active, auto: !!statuses.get(s.id)?.auto })), autoCount: auto.length, manualCount: manual.length };
  });
}

export function diagSummary(rows, coverage) {
  const by = (k) => rows.filter((r) => r.missing.level === k).length;
  return {
    sources: rows.length, high: by('높음'), mid: by('중간'), low: by('낮음'), na: by('확인 불가'),
    readSuspect: rows.filter((r) => r.read.code === 'suspect').length, restricted: rows.filter((r) => r.restricted).length,
    gaps: coverage.filter((c) => c.state === '수집처 없음').map((c) => c.label),
    manualOnly: coverage.filter((c) => c.state === '수동 확인만').map((c) => c.label),
  };
}

// ───────── 수집 시 기사 관계 판정(정정·후속·중복 후보) ─────────
// 제목의 두 글자 묶음 겹침만 쓰는 규칙 판정이다. 확정이 아니라 '후보'로 표시하고 원래 자료는 지우거나 바꾸지 않는다.
export const CORRECTION_RE = /정정\s*보도|정정|바로\s*잡|반론\s*보도|수정\s*보도|해명/;
export const FOLLOWUP_RE = /후속|속보|\(\s*\d\s*보\s*\)|추가\s*(확인|발표|조사)|경과\s*보고|결과\s*발표|중간\s*발표/;
const titleKey = (t) => String(t || '').replace(/\[[^\]]*\]|\([^)]*\)|정정\s*보도|정정|바로\s*잡[^\s]*|반론\s*보도|후속|속보|단독|종합|해명/g, ' ');
const bigramSet = (s) => {
  const out = new Set();
  for (const w of String(s || '').replace(/[^가-힣A-Za-z0-9]/g, ' ').split(/\s+/)) { if (w.length < 2) continue; for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2).toLowerCase()); }
  return out;
};
const OFFICIAL_ITEM = /고용노동부|안전보건공단|법제처|국가법령|노동청|\.go\.kr|kosha\.or\.kr/;
const entryOf = (r) => ({ id: r.id, title: String(r.data?.title || ''), sourceId: r.data?.sourceId, official: OFFICIAL_ITEM.test(`${r.data?.sourceOrg || ''} ${r.data?.url || ''}`), bg: bigramSet(titleKey(r.data?.title)) });
function bestMatch(bg, pool) {
  let best = null;
  if (!bg.size) return null;
  for (const p of pool) {
    let n = 0; for (const x of bg) if (p.bg.has(x)) n++;
    const ratio = Math.round((n / bg.size) * 100) / 100;
    // 같은 비율이면 공식 기관 자료를 기준으로 고른다(공식 원문 우선)
    if (n >= 4 && ratio >= 0.55 && (!best || ratio > best.ratio || (ratio === best.ratio && p.official && !best.official))) best = { id: p.id, title: p.title || '', ratio, sourceId: p.sourceId, official: p.official };
  }
  return best;
}
// 정정·후속 표시어는 새 제목에만 있고 비교 대상 제목에는 없을 때만 인정한다(원래 제목에 '결과 발표'가 있는 같은 기사는 중복)
const newMark = (re, title, prev) => { const m = String(title).match(re); return !!m && !String(prev || '').includes(m[0]); };
// 정정·후속 연결은 제목이 70% 이상 같을 때만(같은 업종·소재를 다룬 다른 기사와 잘못 묶지 않도록). 정정 표시는 연결 대상이 없어도 남긴다.
export const LINK_MIN = 0.7;
function judge(title, best, { sourceId, official = false } = {}) {
  if (newMark(CORRECTION_RE, title, best?.title)) { const ok = !!best && best.ratio >= LINK_MIN; return { kind: 'correction', id: ok ? best.id : null, ratio: ok ? best.ratio : 0 }; }
  if (!best) return null;
  if (best.ratio >= LINK_MIN && newMark(FOLLOWUP_RE, title, best.title)) return { kind: 'followup', id: best.id, ratio: best.ratio };
  if (best.ratio >= 0.8 && String(best.sourceId) !== String(sourceId)) return { kind: 'duplicate', id: best.id, ratio: best.ratio, preferThis: official && !best.official };
  return null;
}
// title: 새 자료 제목, pool: [{ id, title, sourceId, official }] 최근 자료. 반환: { kind: 'correction'|'followup'|'duplicate', id, ratio } | null
export function relateTitle(title, pool = [], opts = {}) {
  const entries = pool.map((p) => ({ id: p.id, title: String(p.title || ''), sourceId: p.sourceId, official: !!p.official, bg: bigramSet(titleKey(p.title)) }));
  return judge(title, bestMatch(bigramSet(titleKey(title)), entries), opts);
}
// 수집 실행 1회에 한 번 만드는 색인(최근 days일 자료). 새로 저장한 자료는 add로 넣어 같은 실행 안의 후속 자료도 연결한다.
export function relationIndex(records = [], { today = '', days = 45 } = {}) {
  const cutoff = today ? new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10) : '';
  const pool = records.filter((r) => r?.data?.title && (!cutoff || String(r.data.collectedAt || r.createdAt || '').slice(0, 10) >= cutoff)).map(entryOf);
  return {
    size: () => pool.length,
    match: (title, opts) => judge(title, bestMatch(bigramSet(titleKey(title)), pool), opts),
    add: (rec) => { if (rec?.data?.title) pool.push(entryOf(rec)); },
    isOfficial: (src) => isOfficialSource(src),
  };
}
export const REL_LABEL = { correction: '정정 보도', followup: '후속 보도', duplicate: '다른 수집처 중복 후보' };

// ───────── 원문 변경 비교 ─────────
// 수집함 attachments 글자('이름 | 주소' 줄)에서 새로 생긴 첨부 이름만
export function attachmentAdds(prevText, nextText) {
  const urls = (t) => new Set(String(t || '').split('\n').map((l) => l.split(' | ')[1]?.trim()).filter(Boolean));
  const before = urls(prevText);
  return String(nextText || '').split('\n').map((l) => { const [name, url] = l.split(' | '); return url && !before.has(url.trim()) ? (name || '첨부').trim().slice(0, 80) : null; }).filter(Boolean);
}
// 변경 부분(lastDiff.added/removed) 중 날짜·기한·시행·조문·벌칙·수치 변화가 있으면 '중요 변경'
const IMPORTANT_CHANGE = /시행|기한|마감|연장|과태료|벌칙|벌금|처벌|의무|폐지|신설|제\s*\d+\s*조|\d{4}\s*[.-]\s*\d{1,2}\s*[.-]\s*\d{1,2}|\d{1,2}\s*월\s*\d{1,2}\s*일|\d+\s*(명|건|%|만\s*원|억)/;
export function importantChange(lastDiff, attAdded = []) {
  const lines = [...(lastDiff?.added || []), ...(lastDiff?.removed || [])];
  const hit = lines.find((l) => IMPORTANT_CHANGE.test(l));
  const notes = [];
  if (hit) notes.push(`날짜·기한·조문·수치 등 변경: ${String(hit).slice(0, 80)}`);
  if (attAdded.length) notes.push(`신규 첨부 ${attAdded.length}건: ${attAdded.slice(0, 3).join(', ')}`);
  return { important: !!hit || attAdded.length > 0, note: notes.join(' / ') };
}
