// 국가법령정보센터 공동활용(Open API, open.law.go.kr) 기반 법령·행정규칙 변경 추적
// - 인증: LAW_API_OC 환경변수(신청자 이메일 ID). 값은 로그·화면에 남기지 않는다.
// - 법령명이 아니라 법령ID·법령일련번호(MST)로 버전을 식별하고, 새 버전이 나오면 공식 원문 조문을 비교한다.
// - 조문 비교는 공식 원문 데이터만으로 수행한다(AI 사용 안 함). AI는 이후 해석·대응방안 제안에만 쓴다.
import crypto from 'node:crypto';
import { env } from '../env.js';
import { fbucket } from '../firebase.js';
import { politeFetch } from './net.js';
import { toKstDate } from './adapters.js';
import { allRecords, updateRecord, createRecord, link, commit, now } from '../store.js';
import { kstToday } from '../../shared/schema.js';

const BASE = 'https://www.law.go.kr/DRF';
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const s = (v) => (v == null ? '' : typeof v === 'object' ? (v.content ?? v['#text'] ?? '') : String(v)).toString().trim();

function hide(msg, oc) { return oc ? String(msg).split(oc).join('***') : String(msg); }

async function drf(path, params) {
  const oc = env('lawOc');
  if (!oc) { const e = new Error('LAW_API_OC 환경변수가 설정되지 않았습니다. 국가법령정보 공동활용(open.law.go.kr)에서 OPEN API 사용 신청 후 발급된 OC 값을 Vercel 환경변수에 등록하세요.'); e.needsSetup = true; throw e; }
  const u = new URL(`${BASE}/${path}`);
  u.searchParams.set('OC', oc);
  u.searchParams.set('type', 'JSON');
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
  let r;
  try { r = await politeFetch(u.toString(), { timeoutMs: 30000, maxBytes: 20 * 1024 * 1024 }); } catch (e) { throw new Error(hide(e.message, oc)); }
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

// 현행 법령/행정규칙 검색 → 이름이 정확히 일치하는 항목
export async function findCurrent(name, target) {
  if (target === '행정규칙') {
    const j = await drf('lawSearch.do', { target: 'admrul', query: name, display: 50 });
    const list = arr(j.AdmRulSearch?.admrul);
    const hit = list.find((x) => norm(s(x.행정규칙명)) === norm(name) && (!s(x.현행연혁구분) || /현행/.test(s(x.현행연혁구분)))) || list.find((x) => norm(s(x.행정규칙명)) === norm(name));
    if (!hit) return null;
    return { target: 'admrul', id: s(hit.행정규칙ID), mst: s(hit.행정규칙일련번호), name: s(hit.행정규칙명), promulgatedAt: toKstDate(s(hit.발령일자)), promulgationNo: s(hit.발령번호), effectiveAt: toKstDate(s(hit.시행일자)), changeType: s(hit.제개정구분명), ministry: s(hit.소관부처명), kind: s(hit.행정규칙종류), link: s(hit.행정규칙상세링크) };
  }
  const j = await drf('lawSearch.do', { target: 'law', query: name, display: 50 });
  const list = arr(j.LawSearch?.law);
  const hit = list.find((x) => norm(s(x.법령명한글)) === norm(name));
  if (!hit) return null;
  return { target: 'law', id: s(hit.법령ID), mst: s(hit.법령일련번호), name: s(hit.법령명한글), promulgatedAt: toKstDate(s(hit.공포일자)), promulgationNo: s(hit.공포번호), effectiveAt: toKstDate(s(hit.시행일자)), changeType: s(hit.제개정구분명), ministry: s(hit.소관부처명), kind: s(hit.법령구분명), link: s(hit.법령상세링크) };
}

// 시행 예정 버전(공포되었으나 아직 시행 전) — 시행일 법령 검색(target=eflaw, nw=2: 시행예정)
export async function findUpcoming(name) {
  try {
    const j = await drf('lawSearch.do', { target: 'eflaw', query: name, nw: 2, display: 50 });
    const list = arr(j.LawSearch?.law).filter((x) => norm(s(x.법령명한글)) === norm(name));
    const today = kstToday();
    return list.map((hit) => ({ target: 'law', id: s(hit.법령ID), mst: s(hit.법령일련번호), name: s(hit.법령명한글), promulgatedAt: toKstDate(s(hit.공포일자)), promulgationNo: s(hit.공포번호), effectiveAt: toKstDate(s(hit.시행일자)), changeType: s(hit.제개정구분명) }))
      .filter((x) => x.effectiveAt > today).sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
  } catch { return []; }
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
    return { meta: cur, articles, addenda: arr(svc.부칙?.부칙내용 || svc.부칙).map(s).join('\n').slice(0, 20000) };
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
  return { meta: cur, articles, addenda: addenda.slice(0, 30000), reason: reason.slice(0, 20000) };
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

const statusOf = (effectiveAt) => (!effectiveAt ? '확인 필요' : effectiveAt > kstToday() ? '공포(시행 예정)' : '시행 중');
const CHANGE_TYPES = ['제정', '일부개정', '전부개정', '타법개정', '폐지'];

// 추적 대상 법령 1건 점검. 반환: { status: 'baseline'|'unchanged'|'changed'|'notfound', ... }
export async function checkLaw(rec, { onChange } = {}) {
  const d = rec.data;
  const target = d.lawTarget === '행정규칙' ? '행정규칙' : '법령';
  const cur = await findCurrent(d.name, target);
  if (!cur) return { status: 'notfound', message: `국가법령정보센터에서 '${d.name}'(${target})을 찾지 못했습니다. 정확한 법령명을 확인하세요.` };
  const upcoming = target === '법령' ? await findUpcoming(d.name) : [];
  const latest = upcoming[0] && upcoming[0].mst !== cur.mst ? upcoming[0] : cur; // 시행 예정 버전이 있으면 그 버전까지 추적
  const base = { lawApiId: latest.id, lawMst: latest.mst, promulgationNo: latest.promulgationNo, promulgatedAt: latest.promulgatedAt, effectiveAt: latest.effectiveAt, lawStatus: statusOf(latest.effectiveAt), lastCheckedAt: now() };
  const viewUrl = target === '행정규칙' ? `https://www.law.go.kr/행정규칙/${encodeURIComponent(d.name)}` : `https://www.law.go.kr/법령/${encodeURIComponent(d.name)}`;
  if (!d.lawMst) {
    // 최초 확인: 현재 버전을 기준본으로 저장 (변경사항 등록 없음)
    const v = await fetchVersion(latest);
    await saveVersion(rec, v);
    updateRecord(rec.id, { ...base, url: viewUrl }, { action: 'auto-law' });
    return { status: 'baseline', mst: latest.mst, articles: v.articles.length };
  }
  if (d.lawMst === latest.mst) { updateRecord(rec.id, { lastCheckedAt: base.lastCheckedAt, lawStatus: base.lawStatus }, { action: 'auto-law' }); return { status: 'unchanged' }; }
  const next = await fetchVersion(latest);
  const prev = await loadVersion(rec, d.lawMst);
  await saveVersion(rec, next);
  const diff = diffArticles(prev, next);
  const changeType = CHANGE_TYPES.find((t) => latest.changeType.includes(t)) || (target === '행정규칙' ? '고시·지침 개정' : '기타');
  const notes = [
    `[자동 비교 결과 — 국가법령정보센터 공식 원문 기준] ${diff.summary}`,
    diff.raRelated.length ? `위험성평가 관련 조문 변경: ${diff.raRelated.join(', ')} → 위험성평가 절차서·인정/재인정심사 영향 검토 필요` : '',
    !prev ? '※ 이전 버전 원문이 저장되어 있지 않아 개정 전 내용은 비어 있습니다. 국가법령정보센터 신구법 비교에서 확인하세요.' : '',
  ].filter(Boolean).join('\n');
  const chg = await createRecord('law_change', {
    title: `${d.name} ${latest.changeType || '개정'} (${target === '행정규칙' ? '발령' : '공포'} ${latest.promulgatedAt || '미확인'}${latest.promulgationNo ? `, 제${latest.promulgationNo}호` : ''})`,
    lawId: rec.id, promulgationNo: latest.promulgationNo, articles: diff.articles, changeType, lawStatus: statusOf(latest.effectiveAt),
    priority: diff.raRelated.length ? '긴급' : '중요', promulgatedAt: latest.promulgatedAt, effectiveAt: latest.effectiveAt,
    transition: next.addenda ? `[부칙 원문 — 경과조치·특례 확인]\n${next.addenda.slice(0, 8000)}` : '',
    before: diff.before, after: diff.after, keyChanges: notes, purpose: next.reason ? `[제·개정이유 원문]\n${next.reason.slice(0, 8000)}` : '',
    industries: ['공통'], applicability: '추가 검토 필요', reviewStatus: '신규 등록', responseNeeded: true, url: viewUrl,
  }, { extra: { auto: true, lawMst: latest.mst, prevMst: d.lawMst } });
  link(chg.id, rec.id);
  updateRecord(rec.id, { ...base, url: viewUrl }, { action: 'auto-law' });
  if (onChange) await onChange(rec, chg, latest, diff);
  return { status: 'changed', changeId: chg.id, summary: diff.summary };
}

// 수집처 어댑터: 추적 대상 법령을 순서대로 점검(시간 예산 안에서, 다 못하면 다음 실행에서 이어서)
export async function lawAdapter(src, ctx) {
  if (!env('lawOc')) { const e = new Error('LAW_API_OC 환경변수가 설정되지 않았습니다. 국가법령정보 공동활용(open.law.go.kr) → OPEN API 신청 후 OC 값을 등록하세요.'); e.needsSetup = true; throw e; }
  const laws = allRecords({ type: 'law' }).filter((r) => r.data.track).sort((a, b) => a.id - b.id);
  const startAfter = Number(ctx.cursor?.after) || 0;
  const items = []; const notes = []; let last = startAfter; let done = true; let checked = 0; let found = 0;
  for (const law of laws.filter((l) => l.id > startAfter)) {
    if (ctx.timeLeft() < 45000) { done = false; break; }
    try {
      const r = await checkLaw(law, {
        onChange: async (rec, chg, latest, diff) => {
          items.push({ externalId: `law:${latest.id}:${latest.mst}`, url: chg.data.url, title: chg.data.title, category: '법령 변경', postedAt: latest.promulgatedAt, promulgatedAt: latest.promulgatedAt, effectiveAt: latest.effectiveAt, body: `${diff.summary}\n변경 조문: ${diff.articles}`.slice(0, 4000), attachments: [], extra: { lawChangeId: chg.id, lawId: rec.id } });
        },
      });
      checked++; if (r.status !== 'notfound') found++;
      notes.push(`${law.data.name}: ${r.status === 'baseline' ? '기준본 저장' : r.status === 'unchanged' ? '변경 없음' : r.status === 'changed' ? `변경 감지(${r.summary})` : r.message}`);
      await commit();
    } catch (e) {
      if (e.needsSetup) throw e;
      checked++;
      notes.push(`${law.data.name}: 오류 ${e.message}`);
    }
    last = law.id;
  }
  // 확인한 법령을 하나도 찾지 못했으면 성공으로 기록하지 않는다(인증·주소 문제일 가능성)
  if (checked >= 2 && found === 0) throw new Error(`추적 법령 ${checked}건을 모두 확인하지 못했습니다: ${notes.join(' / ')}`.slice(0, 1500));
  return { items, done, cursor: done ? null : { after: last }, note: notes.join(' / '), ignoreSince: true };
}

export const lawHash = (x) => crypto.createHash('sha1').update(x).digest('hex');
