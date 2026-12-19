// 국가법령정보센터 공동활용(Open API, open.law.go.kr) 기반 법령·행정규칙 변경 추적
// - 인증: LAW_API_OC 환경변수(신청자 이메일 ID). 값은 로그·화면에 남기지 않는다.
// - 법령명이 아니라 법령ID·법령일련번호(MST)로 버전을 식별하고, 새 버전이 나오면 공식 원문 조문을 비교한다.
// - 조문 비교는 공식 원문 데이터만으로 수행한다(AI 사용 안 함). AI는 이후 해석·대응방안 제안에만 쓴다.
import crypto from 'node:crypto';
import { env } from '../env.js';
import { fbucket } from '../firebase.js';
import { politeFetch } from './net.js';
import { toKstDate } from './adapters.js';
import { allRecords, updateRecord, createRecord, getRecord, link, commit, now } from '../store.js';
import { aiStatus } from '../ai.js';
import { kstToday } from '../../shared/schema.js';

const BASE_DEFAULT = 'https://www.law.go.kr/DRF';
// 테스트 전용: 내부 접근이 명시 허용된 모의 서버 주소만 대체 주소로 인정(운영에서는 항상 공식 주소)
function lawBase() {
  const t = process.env.LAW_API_BASE;
  if (!t) return BASE_DEFAULT;
  try {
    const allowed = String(process.env.ALLOW_PRIVATE_FETCH_HOSTS || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (allowed.includes(new URL(t).host)) return t.replace(/\/$/, '');
  } catch { /* ignore */ }
  return BASE_DEFAULT;
}
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const s = (v) => (v == null ? '' : typeof v === 'object' ? (v.content ?? v['#text'] ?? '') : String(v)).toString().trim();

function hide(msg, oc) { return oc ? String(msg).split(oc).join('***') : String(msg); }

// 국가법령정보센터는 OPEN API 신청 시 등록한 도메인을 Referer로 확인한다(운영 서버 확인: Referer 없으면 '필수입력요소/사용자 정보 검증 실패').
// 도메인을 바꾸면 open.law.go.kr 등록 도메인과 LAW_API_REFERER를 함께 바꾼다
function lawReferer() {
  const v = String(process.env.LAW_API_REFERER || '').trim();
  if (/^https?:\/\//.test(v)) return v;
  return 'https://safteyintelligence.vercel.app/'; // open.law.go.kr에 등록된 운영 도메인(운영 서버에서 확인)
}
async function drf(path, params) {
  const oc = env('lawOc');
  if (!oc) { const e = new Error('LAW_API_OC 환경변수가 설정되지 않았습니다. 국가법령정보 공동활용(open.law.go.kr)에서 OPEN API 사용 신청 후 발급된 OC 값을 Vercel 환경변수에 등록하세요.'); e.needsSetup = true; throw e; }
  const u = new URL(`${lawBase()}/${path}`);
  u.searchParams.set('OC', oc);
  u.searchParams.set('type', 'JSON');
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
  let r;
  try { r = await politeFetch(u.toString(), { timeoutMs: 30000, maxBytes: 20 * 1024 * 1024, headers: { Referer: lawReferer() } }); } catch (e) { throw new Error(hide(e.message, oc)); }
  const text = hide(r.text, oc);
  if (!r.ok) throw new Error(`국가법령정보센터 API HTTP ${r.status}`);
  if (!/^\s*[{[]/.test(text)) {
    const msg = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    const e = new Error(`국가법령정보센터 API 응답 오류: ${msg || '알 수 없는 응답'}${/인증|OC|등록|IP|도메인/.test(msg) ? ' (OPEN API 신청 시 등록한 OC·서버 IP/도메인 정보를 확인하세요)' : ''}`);
    e.needsSetup = /인증|OC|등록|IP|도메인/.test(msg);
    throw e;
  }
  const j = JSON.parse(text);
  // 인증 실패도 HTTP 200 + JSON({ result, msg })으로 온다 — "법령 없음"으로 오인하지 않도록 설정 오류로 처리
  if (j && !Array.isArray(j) && typeof j.result === 'string' && Object.keys(j).every((k) => ['result', 'msg'].includes(k))) {
    const hint = /필수/.test(j.result) ? ' (OC는 전달되었으나 필수 입력값 오류가 반환됨: open.law.go.kr 마이페이지에서 OPEN API 신청 승인 상태, 신청한 API 종류(법령·행정규칙 목록/본문), 서버 IP·도메인 등록을 확인하세요)' : ' (open.law.go.kr → OPEN API 신청 정보에서 OC와 서버 IP/도메인 등록을 확인하세요)';
    const e = new Error(`국가법령정보센터 API 오류: ${j.result} ${j.msg || ''}`.trim() + hint);
    e.needsSetup = true;
    throw e;
  }
  return j;
}

const norm = (x) => String(x || '').replace(/\s+/g, '');

const lawMeta = (x) => ({ target: 'law', id: s(x.법령ID), mst: s(x.법령일련번호), name: s(x.법령명한글), promulgatedAt: toKstDate(s(x.공포일자)), promulgationNo: s(x.공포번호), effectiveAt: toKstDate(s(x.시행일자)), changeType: s(x.제개정구분명), ministry: s(x.소관부처명), kind: s(x.법령구분명), current: /현행/.test(s(x.현행연혁코드) || s(x.현행연혁구분)) });
const admrulMeta = (x) => ({ target: 'admrul', id: s(x.행정규칙ID), mst: s(x.행정규칙일련번호), name: s(x.행정규칙명), promulgatedAt: toKstDate(s(x.발령일자)), promulgationNo: s(x.발령번호), effectiveAt: toKstDate(s(x.시행일자)), changeType: s(x.제개정구분명), ministry: s(x.소관부처명), kind: s(x.행정규칙종류), current: !s(x.현행연혁구분) || /현행/.test(s(x.현행연혁구분)) });

// 현행 법령/행정규칙 검색 → 이름이 정확히 일치하는 항목
export async function findCurrent(name, target) {
  if (target === '행정규칙') {
    const j = await drf('lawSearch.do', { target: 'admrul', query: name, display: 50 });
    const list = arr(j.AdmRulSearch?.admrul).filter((x) => norm(s(x.행정규칙명)) === norm(name));
    const hit = list.find((x) => !s(x.현행연혁구분) || /현행/.test(s(x.현행연혁구분))) || list[0];
    return hit ? admrulMeta(hit) : null;
  }
  const j = await drf('lawSearch.do', { target: 'law', query: name, display: 50 });
  const hit = arr(j.LawSearch?.law).find((x) => norm(s(x.법령명한글)) === norm(name));
  return hit ? { ...lawMeta(hit), current: true } : null;
}

// 버전 목록: 현행 + 시행 예정 + 연혁(공포일 내림차순, 법령일련번호로 중복 제거)
// 법령: lawSearch target=law(현행), target=eflaw nw=1(연혁)·nw=2(시행 예정) / 행정규칙: target=admrul(현행·연혁 구분 항목 포함)
export async function listVersions(name, target) {
  const out = new Map();
  // 같은 버전(법령일련번호)이 시행일별로 여러 번 나오면(조문별 시행일이 다른 개정) 시행일을 모두 모은다
  const add = (v) => {
    if (!v?.mst) return;
    const ex = out.get(v.mst);
    if (!ex) { out.set(v.mst, { ...v, effectiveDates: v.effectiveAt ? [v.effectiveAt] : [] }); return; }
    if (v.effectiveAt && !ex.effectiveDates.includes(v.effectiveAt)) ex.effectiveDates.push(v.effectiveAt);
    if (v.current) ex.current = true;
  };
  if (target === '행정규칙') {
    for (const nw of [undefined, 2]) {
      try {
        const j = await drf('lawSearch.do', { target: 'admrul', query: name, display: 100, nw });
        for (const x of arr(j.AdmRulSearch?.admrul)) if (norm(s(x.행정규칙명)) === norm(name)) add(admrulMeta(x));
      } catch (e) { if (e.needsSetup || nw === undefined) throw e; }
    }
  } else {
    add(await findCurrent(name, '법령'));
    for (const nw of [2, 1]) {
      try {
        const j = await drf('lawSearch.do', { target: 'eflaw', query: name, nw, display: 100, sort: 'ddes' });
        for (const x of arr(j.LawSearch?.law)) if (norm(s(x.법령명한글)) === norm(name)) add({ ...lawMeta(x), current: false });
      } catch (e) { e.message = `연혁(시행일 기준) 조회 실패: ${e.message}`; throw e; } // 일부 연혁 누락을 "변경 없음"으로 보이지 않게 실패로 처리
    }
  }
  for (const v of out.values()) { v.effectiveDates.sort(); if (v.effectiveDates.length) v.effectiveAt = v.effectiveDates[0]; } // 시행일 = 최초 시행일, 나머지는 effectiveDates
  return [...out.values()].sort((a, b) => String(b.promulgatedAt).localeCompare(String(a.promulgatedAt)) || Number(b.mst) - Number(a.mst));
}

export async function findUpcoming(name) {
  try {
    const j = await drf('lawSearch.do', { target: 'eflaw', query: name, nw: 2, display: 50 });
    const list = arr(j.LawSearch?.law).filter((x) => norm(s(x.법령명한글)) === norm(name));
    const today = kstToday();
    return list.map((hit) => ({ target: 'law', id: s(hit.법령ID), mst: s(hit.법령일련번호), name: s(hit.법령명한글), promulgatedAt: toKstDate(s(hit.공포일자)), promulgationNo: s(hit.공포번호), effectiveAt: toKstDate(s(hit.시행일자)), changeType: s(hit.제개정구분명) }))
      .filter((x) => x.effectiveAt > today).sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
  } catch (e) { e.message = `시행 예정 법령 조회 실패: ${e.message}`; throw e; } // 조회 실패를 "시행 예정 없음(변경 없음)"으로 처리하지 않는다
}

// 조문 본문 → [{ key, no, title, text }]
function flattenArticle(a) {
  const parts = [s(a.조문내용)];
  for (const h of arr(a.항)) {
    parts.push(s(h.항내용));
    for (const ho of arr(h.호)) { parts.push(s(ho.호내용)); for (const m of arr(ho.목)) parts.push(s(m.목내용)); }
  }
  return parts.filter(Boolean).join('\n');
}
export async function fetchVersion(cur) {
  if (cur.target === 'admrul') {
    const j = await drf('lawService.do', { target: 'admrul', ID: cur.mst });
    const svc = j.AdmRulService || j;
    const lines = arr(svc.조문내용).map(s).filter(Boolean);
    // 행정규칙은 조문이 문자열 배열로 제공된다: '제N조(제목)'로 시작하는 줄 단위로 묶는다
    const articles = []; let curA = null;
    for (const line of lines) {
      const m = /^제(\d+)조(의\d+)?\s*(\(([^)]*)\))?/.exec(line);
      if (m) { curA = { key: `${m[1]}${m[2] || ''}`, no: `제${m[1]}조${m[2] || ''}`, title: m[4] || '', text: line }; articles.push(curA); } else if (curA) curA.text += `\n${line}`; else articles.push(curA = { key: `0-${articles.length}`, no: '', title: '', text: line });
    }
    return { meta: cur, articles, addenda: arr(svc.부칙?.부칙내용 || svc.부칙).map(s).join('\n').slice(0, 20000), annexes: annexesOf(svc) };
  }
  const j = await drf('lawService.do', { target: 'law', MST: cur.mst });
  const law = j.법령 || j;
  const units = arr(law.조문?.조문단위);
  const articles = units.filter((u) => s(u.조문여부) !== '전문').map((u) => {
    const no = `제${s(u.조문번호)}조${s(u.조문가지번호) ? `의${s(u.조문가지번호)}` : ''}`;
    return { key: `${s(u.조문번호)}-${s(u.조문가지번호) || 0}`, no, title: s(u.조문제목), text: flattenArticle(u), effectiveAt: toKstDate(s(u.조문시행일자)) };
  });
  const addenda = arr(law.부칙?.부칙단위).map((b) => `[부칙 ${s(b.부칙공포일자)} 제${s(b.부칙공포번호)}호]\n${arr(b.부칙내용).flat().map(s).join('\n')}`).join('\n\n');
  const reason = arr(law.제개정이유?.제개정이유내용).flat().map(s).join('\n');
  return { meta: cur, articles, addenda: addenda.slice(0, 30000), reason: reason.slice(0, 20000), annexes: annexesOf(law) };
}

// 별표·별지 서식: 번호·제목·내용(제공되는 경우) — 응답에 없으면 빈 목록
function annexesOf(o) {
  return arr(o?.별표?.별표단위).map((b) => {
    const kind = s(b.별표구분) || '별표';
    const no = `${s(b.별표번호)}${s(b.별표가지번호) && s(b.별표가지번호) !== '00' ? `의${Number(s(b.별표가지번호))}` : ''}`;
    return { key: `${kind}-${s(b.별표번호)}-${s(b.별표가지번호)}`, label: `[${kind} ${no.replace(/^0+/, '') || no}] ${s(b.별표제목)}`.trim(), text: arr(b.별표내용).flat().map(s).join('\n').slice(0, 8000) };
  }).filter((x) => x.label);
}

const verPath = (law, mst) => `law_versions/${law.id}/${mst}.json`;
async function saveVersion(law, v) {
  await fbucket().file(verPath(law, v.meta.mst)).save(JSON.stringify(v), { contentType: 'application/json', resumable: false });
}
async function loadVersion(law, mst) {
  try { const [buf] = await fbucket().file(verPath(law, mst)).download(); return JSON.parse(buf.toString('utf8')); } catch { return null; }
}

// 조문 단위 비교: 추가·삭제·변경된 조문 목록과 비교용 전후 본문
export function diffArticles(prev, next) {
  const a = new Map((prev?.articles || []).map((x) => [x.key, x]));
  const b = new Map((next.articles || []).map((x) => [x.key, x]));
  const added = []; const removed = []; const changed = [];
  for (const [k, x] of b) { if (!a.has(k)) added.push(x); else if (a.get(k).text.replace(/\s+/g, '') !== x.text.replace(/\s+/g, '')) changed.push({ before: a.get(k), after: x }); }
  for (const [k, x] of a) if (!b.has(k)) removed.push(x);
  const label = (x) => `${x.no}${x.title ? `(${x.title})` : ''}`;
  const before = [...changed.map((c) => `【${label(c.before)}】\n${c.before.text}`), ...removed.map((x) => `【${label(x)} — 삭제】\n${x.text}`)].join('\n\n');
  const after = [...changed.map((c) => `【${label(c.after)}】\n${c.after.text}`), ...added.map((x) => `【${label(x)} — 신설】\n${x.text}`)].join('\n\n');
  const touched = [...changed.map((c) => c.after), ...added, ...removed];
  return {
    added, removed, changed,
    articles: touched.map(label).join(', ').slice(0, 500),
    before: before.slice(0, 60000), after: after.slice(0, 60000),
    summary: [changed.length && `변경 ${changed.length}개 조문`, added.length && `신설 ${added.length}개`, removed.length && `삭제 ${removed.length}개`].filter(Boolean).join(', ') || '조문 본문 변경 없음(공포 정보만 변경)',
    raRelated: touched.filter((x) => /위험성\s*평가/.test(x.text)).map(label),
  };
}

// 부칙(경과조치·특례)·별표·별지 서식 변경
export function diffAnnex(prev, next) {
  const units = (t) => String(t || '').split(/\n(?=\[부칙 )/).map((x) => x.trim()).filter(Boolean);
  const pa = new Set(units(prev?.addenda).map((u) => u.split('\n')[0]));
  const newAddenda = units(next?.addenda).filter((u) => !pa.has(u.split('\n')[0]));
  const a = new Map((prev?.annexes || []).map((x) => [x.key, x]));
  const b = new Map((next?.annexes || []).map((x) => [x.key, x]));
  const lines = [];
  for (const [k, x] of b) { if (!a.has(k)) lines.push(`신설: ${x.label}`); else if (a.get(k).label !== x.label || a.get(k).text.replace(/\s+/g, '') !== x.text.replace(/\s+/g, '')) lines.push(`변경: ${x.label}${a.get(k).label !== x.label ? ` (이전 제목: ${a.get(k).label})` : ''}`); }
  for (const [k, x] of a) if (!b.has(k)) lines.push(`삭제: ${x.label}`);
  const annexNote = (prev?.annexes || []).length || (next?.annexes || []).length ? (lines.length ? lines.join('\n') : '별표·서식 목록 변경 없음(내용 미제공 항목은 원문 확인)') : '별표·서식 정보가 응답에 없음 — 원문에서 확인 필요';
  return {
    newAddenda, annexLines: lines,
    text: [`[부칙] ${newAddenda.length ? `새로 추가된 부칙 ${newAddenda.length}건\n${newAddenda.join('\n\n').slice(0, 8000)}` : '새로 추가된 부칙 없음'}`, `[별표·별지 서식] ${annexNote}`].join('\n\n'),
  };
}

const statusOf = (effectiveAt) => (!effectiveAt ? '확인 필요' : effectiveAt > kstToday() ? '공포(시행 예정)' : '시행 중');
const CHANGE_TYPES = ['제정', '일부개정', '전부개정', '타법개정', '폐지'];

// 추적 대상 법령 1건 점검. 반환: { status: 'baseline'|'unchanged'|'changed'|'notfound', ... }
const AUTO_DRAFT = '자동 반영(검토 전 초안)';
const lawViewUrl = (target, name) => (target === '행정규칙' ? `https://www.law.go.kr/행정규칙/${encodeURIComponent(name)}` : `https://www.law.go.kr/법령/${encodeURIComponent(name)}`);
// 법령은 버전(법령일련번호)별 본문 주소가 있다. 행정규칙은 버전별 주소를 확인하지 못해 현행 본문 주소를 쓴다.
const versionUrl = (target, name, mst) => (target !== '행정규칙' && /^\d+$/.test(String(mst || '')) ? `https://www.law.go.kr/lsInfoP.do?lsiSeq=${mst}` : lawViewUrl(target, name));
// 개정 1건의 단계: 시행일(최초 시행일)이 오늘 이후면 '공포(시행 예정)', 아니면 '시행 중'(이후 개정 여부는 별도 안내 — 개정 자체가 효력을 잃은 것은 아님)
// 시행 단계: 조문별 시행일 전체로 판단 — 일부 조문만 시행된 개정은 "시행 중"으로 표시하지 않는다
const PARTIAL = '일부 시행(시행 예정 조문 있음)';
const stageOf = (v) => {
  const ds = [...new Set([...(v.effectiveDates || []), v.effectiveAt].filter(Boolean))].sort();
  if (!ds.length) return '확인 필요';
  const t = kstToday();
  if (ds[0] > t) return '공포(시행 예정)';
  return ds.some((d) => d > t) ? PARTIAL : '시행 중';
};
// 매일: 자동 초안의 시행 단계를 오늘 날짜 기준으로 다시 계산(시행일이 지나면 "시행 중"으로) — 담당자가 확정한 자료와 직접 바꾼 단계는 그대로
const AUTO_STAGES = ['공포(시행 예정)', PARTIAL, '시행 중'];
export function refreshLawStages() {
  let n = 0;
  for (const r of allRecords({ type: 'law_change' })) {
    if (!r.data.autoFrom && !r.data.lawMst) continue;
    if (r.data.draftState !== AUTO_DRAFT || !AUTO_STAGES.includes(r.data.lawStatus)) continue;
    const st = stageOf(r.data);
    if (st !== r.data.lawStatus) { updateRecord(r.id, { lawStatus: st }, { action: 'auto-law-stage' }); n++; }
  }
  return n;
}
const laterNote = (v, currentMst) => (v.mst !== currentMst && !v.current && !(v.effectiveAt > kstToday()) ? '\n※ 이후 개정이 있어 이 버전의 조문은 현행 본문과 다를 수 있음(현행 본문에서 확인)' : '');

// 버전 본문: 저장본 → 없으면 공식 API에서 받아 저장
async function versionBody(rec, v) {
  const saved = await loadVersion(rec, v.mst);
  if (saved) return saved;
  const got = await fetchVersion(v);
  await saveVersion(rec, got).catch(() => {});
  return got;
}

const existingChange = (lawId, mst) => allRecords({ type: 'law_change' }).find((c) => c.data.lawId === lawId && String(c.data.lawMst || '') === String(mst));

// 개정 1건(직전 버전과 비교) → 법령·제도 변경사항 레코드. 직전 버전을 확보하지 못하면 "비교 불가"로 표시(전체 신설로 표시하지 않음)
async function buildChange(rec, v, prevV, { target, currentMst, backfill = false } = {}) {
  const dup = existingChange(rec.id, v.mst);
  if (dup) {
    // 이미 등록된 자동 초안: 공식 시행일 목록이 달라졌으면 시행일·단계만 바로잡는다(담당자가 확정한 자료는 그대로)
    const dates = (v.effectiveDates || []).filter(Boolean);
    const stage = stageOf({ ...v, effectiveDates: dates, effectiveAt: dates[0] || v.effectiveAt });
    if (dup.data.draftState === AUTO_DRAFT && dates.length && (JSON.stringify(dup.data.effectiveDates || []) !== JSON.stringify(dates) || dup.data.lawStatus !== stage)) {
      const line = dates.length > 1 ? `시행일(공식 API, 조문별): ${dates.join(', ')}${dates.some((x) => x > kstToday()) ? ` — ${dates.filter((x) => x > kstToday()).join(', ')} 시행 예정 조문 있음(부칙에서 조문 확인)` : ''}` : '';
      const kc = String(dup.data.keyChanges || '').split('\n').filter((l) => !l.startsWith('시행일(공식 API')).join('\n');
      const bi = String(dup.data.basisArticles || '').split('\n').filter((l) => !l.startsWith('시행일(공식 API')).join('\n');
      return { chg: updateRecord(dup.id, { effectiveAt: dates[0], lawStatus: stage, keyChanges: `${line ? `${kc}\n${line}` : kc}${laterNote(v, currentMst) && !kc.includes('이후 개정이 있어') ? laterNote(v, currentMst) : ''}`, basisArticles: line ? `${bi}\n${line}` : bi }, { action: 'auto-law', extra: { effectiveDates: dates } }), created: false, corrected: true };
    }
    return { chg: dup, created: false };
  }
  const name = rec.data.name;
  const next = await versionBody(rec, v);
  let prev = null; let prevError = '';
  if (prevV) { try { prev = await versionBody(rec, prevV); } catch (e) { if (e.needsSetup) throw e; prevError = e.message; } }
  const comparable = !!(prev && prev.articles?.length);
  const diff = comparable ? diffArticles(prev, next) : null;
  const annex = comparable ? diffAnnex(prev, next) : null;
  const unit = target === '행정규칙' ? '발령' : '공포';
  const changeType = CHANGE_TYPES.find((t) => String(v.changeType).includes(t)) || (target === '행정규칙' ? '고시·지침 개정' : '기타');
  const dates = (v.effectiveDates || []).filter(Boolean);
  const dateLine = dates.length > 1 ? `\n시행일(공식 API, 조문별): ${dates.join(', ')}${dates.some((x) => x > kstToday()) ? ` — ${dates.filter((x) => x > kstToday()).join(', ')} 시행 예정 조문 있음(부칙에서 조문 확인)` : ''}` : '';
  const verLine = `대상 버전: ${unit}일 ${v.promulgatedAt || '미확인'}${v.promulgationNo ? ` 제${v.promulgationNo}호` : ''} · 시행일 ${v.effectiveAt || '미확인'} · 일련번호 ${v.mst}${dateLine}${laterNote(v, currentMst)}${prevV ? `\n직전 버전: ${unit}일 ${prevV.promulgatedAt || '미확인'}${prevV.promulgationNo ? ` 제${prevV.promulgationNo}호` : ''} · 일련번호 ${prevV.mst}` : '\n직전 버전: 국가법령정보센터 목록에서 찾지 못함'}`;
  const notes = comparable
    ? [`[자동 비교 결과 — 국가법령정보센터 공식 원문 기준] ${diff.summary}`, diff.raRelated.length ? `위험성평가 관련 조문 변경: ${diff.raRelated.join(', ')} → 위험성평가 절차서·인정/재인정심사 영향 검토 필요` : '', verLine]
    : [`[비교 불가] 직전 버전 원문을 확보하지 못해 개정 전후 조문 비교를 하지 않았습니다(전체 조문을 신설로 표시하지 않음).${prevError ? ` 사유: ${prevError}` : prevV ? '' : ' 사유: 직전 버전 미확인'} 국가법령정보센터 신구법 비교에서 확인하세요.`, verLine];
  const aiOn = aiStatus().enabled;
  const chg = await createRecord('law_change', {
    title: `${name} ${v.changeType || '개정'} (${unit} ${v.promulgatedAt || '미확인'}${v.promulgationNo ? `, 제${v.promulgationNo}호` : ''})`,
    lawId: rec.id, promulgationNo: v.promulgationNo, articles: comparable ? diff.articles : '', changeType, lawStatus: stageOf(v),
    priority: comparable && diff.raRelated.length ? '긴급' : '중요', promulgatedAt: v.promulgatedAt, effectiveAt: v.effectiveAt,
    transition: next.addenda ? `[부칙 원문 — 경과조치·특례 확인]\n${next.addenda.slice(0, 8000)}` : '',
    before: comparable ? diff.before : '', after: comparable ? diff.after : '', annexChanges: comparable ? annex.text : '',
    keyChanges: notes.filter(Boolean).join('\n'), purpose: next.reason ? `[제·개정이유 원문]\n${next.reason.slice(0, 8000)}` : '',
    compareState: comparable ? '비교 완료' : '비교 불가(이전 버전 미확보)',
    industries: ['공통'], applicability: '추가 검토 필요', reviewStatus: '신규 등록', responseNeeded: true, url: versionUrl(target, name, v.mst),
    basisArticles: `공식 원문(이 버전): ${versionUrl(target, name, v.mst)}\n현행 본문: ${lawViewUrl(target, name)}\n${verLine}${comparable && diff.articles ? `\n변경 조문: ${diff.articles}` : ''}`,
    draftState: AUTO_DRAFT, aiStatus: aiOn ? '대기' : '미대상',
  }, { extra: { auto: true, lawMst: v.mst, prevMst: prevV?.mst || null, backfill, effectiveDates: dates } });
  link(chg.id, rec.id);
  return { chg, created: true, diff, comparable };
}

export async function checkLaw(rec, { onChange } = {}) {
  const d = rec.data;
  const target = d.lawTarget === '행정규칙' ? '행정규칙' : '법령';
  const cur = await findCurrent(d.name, target);
  if (!cur) return { status: 'notfound', message: `국가법령정보센터에서 '${d.name}'(${target})을 찾지 못했습니다. 정확한 법령명을 확인하세요.` };
  const upcoming = target === '법령' ? await findUpcoming(d.name) : [];
  const latest = upcoming[0] && upcoming[0].mst !== cur.mst ? upcoming[0] : cur; // 시행 예정 버전이 있으면 그 버전까지 추적
  const base = { lawApiId: latest.id, lawMst: latest.mst, promulgationNo: latest.promulgationNo, promulgatedAt: latest.promulgatedAt, effectiveAt: latest.effectiveAt, lawStatus: statusOf(latest.effectiveAt), lastCheckedAt: now() };
  const viewUrl = lawViewUrl(target, d.name);
  if (!d.lawMst) {
    // 최초 확인: 현재 버전을 기준본으로 저장 (변경사항 등록은 1년 소급 수집에서 처리)
    const v = await versionBody(rec, latest);
    updateRecord(rec.id, { ...base, url: viewUrl }, { action: 'auto-law' });
    return { status: 'baseline', mst: latest.mst, articles: v.articles.length };
  }
  if (d.lawMst === latest.mst) { updateRecord(rec.id, { lastCheckedAt: base.lastCheckedAt, lawStatus: base.lawStatus }, { action: 'auto-law' }); return { status: 'unchanged' }; }
  const prevV = { target: latest.target, mst: d.lawMst, promulgatedAt: d.promulgatedAt, promulgationNo: d.promulgationNo, effectiveAt: d.effectiveAt };
  const r = await buildChange(rec, latest, prevV, { target, currentMst: cur.mst });
  updateRecord(rec.id, { ...base, url: viewUrl }, { action: 'auto-law' });
  if (r.created && onChange) await onChange(rec, r.chg, latest, r.diff || { summary: '비교 불가(직전 버전 미확보)', articles: '' });
  return { status: 'changed', changeId: r.chg.id, summary: r.comparable ? r.diff.summary : '비교 불가(직전 버전 미확보)' };
}

// 최근 1년 제·개정 이력 소급 수집: 기간 안의 각 버전을 직전 버전과 비교해 변경사항으로 등록(이미 있으면 건너뜀)
export async function backfillLawHistory(rec, { days = 365, timeLeft = () => 120000, onChange } = {}) {
  const d = rec.data;
  const target = d.lawTarget === '행정규칙' ? '행정규칙' : '법령';
  const versions = await listVersions(d.name, target);
  if (!versions.length) return { status: 'notfound', message: `국가법령정보센터에서 '${d.name}'(${target})의 버전 목록을 찾지 못했습니다.` };
  const from = new Date(Date.now() + 9 * 3600000 - days * 86400000).toISOString().slice(0, 10);
  const currentMst = (versions.find((v) => v.current) || {}).mst;
  const inRange = versions.filter((v) => v.promulgatedAt && v.promulgatedAt >= from); // 내림차순
  const out = { versions: versions.length, inRange: inRange.length, created: 0, existing: 0, compareUnavailable: 0, done: true, from };
  for (const v of [...inRange].reverse()) { // 오래된 개정부터
    if (timeLeft() < 40000) { out.done = false; break; }
    const idx = versions.findIndex((x) => x.mst === v.mst);
    const prevV = versions[idx + 1] || null; // 목록에서 바로 이전(더 오래된) 버전
    const r = await buildChange(rec, v, prevV, { target, currentMst, backfill: true });
    if (!r.created) { out.existing++; if (r.corrected) out.corrected = (out.corrected || 0) + 1; continue; }
    out.created++;
    if (!r.comparable) out.compareUnavailable++;
    if (onChange) await onChange(rec, r.chg, v, r.diff || { summary: '비교 불가(직전 버전 미확보)', articles: '' });
    await commit();
  }
  if (out.done) updateRecord(rec.id, {}, { action: 'auto-law', extra: { historyBackfilledAt: now(), historyBackfill: { from, ...out } } });
  return out;
}

// 수집처 어댑터: 추적 대상 법령을 순서대로 점검(시간 예산 안에서, 다 못하면 다음 실행에서 이어서)
export async function lawAdapter(src, ctx) {
  if (!env('lawOc')) { const e = new Error('LAW_API_OC 환경변수가 설정되지 않았습니다. 국가법령정보 공동활용(open.law.go.kr) → OPEN API 신청 후 OC 값을 등록하세요.'); e.needsSetup = true; throw e; }
  const laws = allRecords({ type: 'law' }).filter((r) => r.data.track).sort((a, b) => a.id - b.id);
  const startAfter = Number(ctx.cursor?.after) || 0;
  const items = []; const notes = []; let last = startAfter; let done = true; let checked = 0; let found = 0; let failed = 0;
  for (const law of laws.filter((l) => l.id > startAfter)) {
    if (ctx.timeLeft() < 45000) { done = false; break; }
    try {
      const r = await checkLaw(law, {
        onChange: async (rec, chg, latest, diff) => {
          items.push({ externalId: `law:${latest.id}:${latest.mst}`, url: chg.data.url, title: chg.data.title, category: '법령 변경', postedAt: latest.promulgatedAt, promulgatedAt: latest.promulgatedAt, effectiveAt: latest.effectiveAt, body: `${diff.summary}\n변경 조문: ${diff.articles}`.slice(0, 4000), attachments: [], sharedUrl: true, extra: { lawChangeId: chg.id, lawId: rec.id } });
        },
      });
      checked++; if (r.status !== 'notfound') found++; else failed++; // 찾지 못함은 성공·변경 없음이 아니라 확인 실패
      // 최초 1회: 최근 1년 제·개정 이력 소급 수집(시간이 부족하면 다음 실행에서 이어서)
      let hist = '';
      if (r.status !== 'notfound' && !getRecord(law.id).data.historyBackfilledAt && ctx.timeLeft() > 60000) {
        const h = await backfillLawHistory(getRecord(law.id), { timeLeft: ctx.timeLeft, onChange: async (rec, chg, v, diff) => {
          items.push({ externalId: `law:${v.id}:${v.mst}`, url: chg.data.url, title: chg.data.title, category: '법령 변경', postedAt: v.promulgatedAt, promulgatedAt: v.promulgatedAt, effectiveAt: v.effectiveAt, body: `${diff.summary}\n변경 조문: ${diff.articles || '-'}`.slice(0, 4000), attachments: [], sharedUrl: true, extra: { lawChangeId: chg.id, lawId: rec.id } });
        } });
        hist = ` · 1년 이력: 버전 ${h.inRange ?? 0}건 중 신규 ${h.created ?? 0}건${h.compareUnavailable ? `(비교 불가 ${h.compareUnavailable})` : ''}${h.done === false ? ', 다음 실행에서 이어서' : ''}`;
        if (h.done === false) done = false;
      }
      notes.push(`${law.data.name}: ${r.status === 'baseline' ? '기준본 저장' : r.status === 'unchanged' ? '변경 없음' : r.status === 'changed' ? `변경 감지(${r.summary})` : `오류 ${r.message}`}${hist}`);
      await commit();
    } catch (e) {
      if (e.needsSetup) throw e;
      checked++;
      failed++;
      notes.push(`${law.data.name}: 오류 ${e.message}`);
    }
    last = law.id;
  }
  // 확인한 법령을 하나도 찾지 못했으면 성공으로 기록하지 않는다(인증·주소 문제일 가능성)
  if (checked >= 2 && found === 0) throw new Error(`추적 법령 ${checked}건을 모두 확인하지 못했습니다: ${notes.join(' / ')}`.slice(0, 1500));
  // 일부 법령 확인 실패: 수집 자체는 계속하되 성공으로 숨기지 않도록 실패로 기록(다음 실행에서 다시 확인)
  const partialError = failed ? `법령 ${checked}건 중 ${failed}건 확인 실패(나머지는 처리됨): ${notes.filter((n) => n.includes(': 오류 ')).join(' / ')}`.slice(0, 1500) : '';
  return { items, done, cursor: done ? null : { after: last }, note: notes.join(' / '), ignoreSince: true, partialError };
}

export const lawHash = (x) => crypto.createHash('sha1').update(x).digest('hex');
