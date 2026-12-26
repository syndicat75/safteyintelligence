// 3-6 경영진 업무보고 자동화
// - 등록된 자료로 통계 14종·항목 20종을 집계(DEMO 제외, 데이터 없음 ≠ 0, 0 기준 증감률 없음, 범위·출처 표시)
// - 담당자 작성 문장과 자동 집계·AI 초안을 구분. AI는 집계 숫자만 받아 요약 초안을 쓰고, 집계에 없는 숫자 문장은 버린다.
// - 확정하면 내용·집계를 별도 파일로 고정(SHA-256 지문)하고 이후 수정·재집계·일반 편집을 막는다. 고칠 때는 새 판.
// - 출력: PPTX(편집 가능한 차트·표·발표자 메모), Excel, PDF, Word, 텍스트(인쇄는 화면 인쇄 보기)
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel, ImageRun } from 'docx';
import { kstToday, kstDateOf, titleOf } from '../shared/schema.js';
import { effectiveDates } from '../shared/dashboard.js';
import {
  STATS, STAT, MONTHLY_ITEMS, ITEM, REPORT_KINDS, SUMMARY_FORMATS, OUTPUT_FORMATS, FORMAT_OUTPUTS, CHART_TYPES, NEEDS_INPUT, EXEC_STATUS,
  EXTERNAL_ITEMS, yoyRange, PPT_RATIOS, applyCompare, dedupeEntries, MARK_FILL, defaultPeriod, isDate, addDays, computeStats, growthText, valueText, scopeText, rangeText, chartSvg, sanitizeContent, reportBlocks, summarySlides, detailSlides, reportText, slideSvg, statSentence, SLIDE_W, SLIDE_H, PALETTE,
} from '../shared/execreport.js';
import { fbucket } from './firebase.js';
import { allRecords, getRecord, createRecord, updateRecord, link, commit, getSettings, setSettings, now } from './store.js';
import { aiJson, aiGate, AI_RULES } from './ai3.js';
import { wrap as wrapPt, drawLine, PDF_FONT_OPTS } from './ppt.js';
import { cc8ReportLists, CC8_ITEM_KEYS } from './report8.js';

const requireCjs = createRequire(import.meta.url);
let LIBS = null;
const libs = () => (LIBS ||= { pptxgen: requireCjs('pptxgenjs'), pdfLib: requireCjs('pdf-lib'), fontkit: requireCjs('@pdf-lib/fontkit'), Resvg: requireCjs('@resvg/resvg-js').Resvg });
const FONT_DIR = new URL('./fonts/', import.meta.url);
const fontFiles = () => ['NotoSansKR-400Regular.ttf', 'NotoSansKR-700Bold.ttf'].map((f) => new URL(f, FONT_DIR).pathname);
let FONTS = null;
const fonts = () => (FONTS ||= { regular: fs.readFileSync(new URL('NotoSansKR-400Regular.ttf', FONT_DIR)), bold: fs.readFileSync(new URL('NotoSansKR-700Bold.ttf', FONT_DIR)) });
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const err = (status, msg) => Object.assign(new Error(msg), { status, expose: true });
const clip = (v, n = 200) => String(v ?? '').replace(/\r/g, '').slice(0, n);
const kd = (x) => kstDateOf(x);
const inR = (d, r) => !!d && d >= r.from && d <= r.to;
const MAX_ROWS = 50;

// ───────── 보고 항목 설정(관리자) ─────────
export function itemConfig() {
  const saved = Array.isArray(getSettings().execItems) ? getSettings().execItems : [];
  const out = [];
  for (const s of saved) { const def = ITEM[s.key]; if (def && !out.some((x) => x.key === s.key)) out.push({ key: s.key, label: clip(s.label, 40).trim() || def.label, enabled: s.enabled !== false }); }
  MONTHLY_ITEMS.forEach((d, i) => {
    if (out.some((x) => x.key === d.key)) return;
    const before = MONTHLY_ITEMS.slice(0, i).reverse().map((p) => out.findIndex((x) => x.key === p.key)).find((n) => n >= 0);
    out.splice(before === undefined ? out.length : before + 1, 0, { key: d.key, label: d.label, enabled: !d.defaultOff });
  });
  return out;
}

// ───────── 집계 컨텍스트(DEMO·삭제 제외) ─────────
function makeCtx() {
  const by = new Map(); const demo = new Map();
  for (const r of allRecords()) { if (r.demo) { demo.set(r.type, (demo.get(r.type) || 0) + 1); continue; } (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r); }
  return { list: (t) => by.get(t) || [], get: (id) => { const r = getRecord(id); return r && !r.deletedAt ? r : null; }, demoCount: (t) => demo.get(t) || 0, today: kstToday() };
}

// ───────── 항목별 목록 ─────────
// entries: 행 또는 { row, link:[유형, id] }. link 는 화면의 '원본 바로가기'와 근거자료 목록에 쓴다.
const cut = (entries, note = '') => {
  const all = entries.map((e) => (Array.isArray(e) ? { row: e, link: null } : e));
  return { rows: all.slice(0, MAX_ROWS).map((e) => e.row), links: all.slice(0, MAX_ROWS).map((e) => e.link), note: [all.length > MAX_ROWS ? `외 ${all.length - MAX_ROWS}건(Excel·화면 목록에서 확인)` : '', note].filter(Boolean).join(' · ') };
};
const E = (x, row) => ({ row, link: [x.type, x.id] });
const deduped = (entries, keyOf, note = '') => { const d = dedupeEntries(entries, keyOf); return cut(d.entries, [note, d.merged ? `같은 제목 ${d.merged}건은 한 줄로 합침` : ''].filter(Boolean).join(' · ')); };
const SERIOUS = /사망|중대재해/;
const incDate = (x) => x.data.occurredAt || x.data.disclosedAt || '';
function lists(ctx, r) {
  const T = (x) => titleOf(x);
  const lawClass = (x) => (effectiveDates(x).some((d) => inR(d, r)) ? '시행' : inR(x.data.promulgatedAt, r) ? '공포' : inR(kd(x.createdAt), r) ? '등록' : null);
  const laws = ctx.list('law_change').filter(lawClass);
  const isDoneT = (t) => (t.data.flow ? t.data.flow === '최종 완료' : t.data.status === '완료');
  const parents = new Set(ctx.list('task').map((t) => Number(t.data.parentTask)).filter(Boolean));
  const units = ctx.list('task').filter((t) => !parents.has(t.id));
  const day = r.to < ctx.today ? addDays(r.to, 1) : ctx.today;
  const overdue = units.filter((t) => kd(t.createdAt) <= day && !(isDoneT(t)) && !['해당 없음 승인', '취소', '초안'].includes(t.data.flow) && !['보류', '해당 없음'].includes(t.data.status) && t.data.dueAt && t.data.dueAt < day);
  const nextR = { from: addDays(r.to, 1), to: addDays(r.to, Math.round((new Date(`${r.to}T00:00:00Z`) - new Date(`${r.from}T00:00:00Z`)) / 86400000) + 1) };
  const site = (id) => (ctx.get(id) ? T(ctx.get(id)) : '본사·공통');
  const inboxR = ctx.list('inbox').filter((x) => inR(x.data.collectedAt ? kd(x.data.collectedAt) : kd(x.createdAt), r));
  const byStatus = {}; for (const x of inboxR) byStatus[x.data.status || '미지정'] = (byStatus[x.data.status || '미지정'] || 0) + 1;
  const serious = ctx.list('incident').filter((x) => inR(incDate(x), r) && SERIOUS.test(`${x.data.title} ${x.data.damage || ''}`)).sort((a, b) => incDate(b).localeCompare(incDate(a)));
  const pendingLaw = laws.filter((x) => ['적용 대상', '일부 적용'].includes(x.data.applicability) && x.data.responseNeeded && !x.data.responseDone);
  const issues = [
    ...ctx.list('info').filter((x) => ['긴급', '중요'].includes(x.data.priority) && (inR(kd(x.createdAt), r) || inR(kd(x.updatedAt), r))).map((x) => E(x, ['정보', x.code, T(x), x.data.priority, x.data.reviewStatus || ''])),
    ...pendingLaw.map((x) => E(x, ['법령 대응', x.code, T(x), x.data.applicability, '대응 필요'])),
    ...serious.map((x) => E(x, ['중대재해', x.code, T(x), x.data.accidentType || '', x.data.causeStatus || ''])),
  ];
  // 경영진 확인 필요: 등록 자료의 상태·기한으로만 고른다
  const lateObl = ctx.list('obligation').filter((x) => { const d = String(x.data.legalDue || x.data.dueAt || '').slice(0, 10); return d && d < ctx.today && !['해당 없음', '이행 확인 완료'].includes(x.data.status); });
  const waiting = units.filter((t) => ['본사 검토 중', '해당 없음 검토'].includes(t.data.flow) || (!t.data.flow && t.data.status === '검토 중'));
  const execCheck = [
    ...serious.map((x) => E(x, ['중대재해', x.code, T(x), incDate(x)])),
    ...pendingLaw.map((x) => E(x, ['적용 법령 대응 필요', x.code, T(x), effectiveDates(x).join(', ') || '-'])),
    ...waiting.map((t) => E(t, ['승인 대기', t.code, T(t), t.data.dueAt || '-'])),
    ...lateObl.map((x) => E(x, ['법규 이행 기한 경과', x.code, T(x), String(x.data.legalDue || x.data.dueAt).slice(0, 10)])),
    ...overdue.slice().sort((a, b) => a.data.dueAt.localeCompare(b.data.dueAt)).map((t) => E(t, ['업무 기한 초과', t.code, T(t), t.data.dueAt])),
  ];
  const policy = ctx.list('info').filter((x) => inR(x.data.postedAt || kd(x.createdAt), r) && (x.data.infoTypes || []).some((t) => ['정책 및 감독 동향', '고시·지침·행정해석', '기관 공지사항'].includes(t)));
  const inc = ctx.list('incident').filter((x) => inR(incDate(x), r));
  const byInd = new Map();
  for (const x of inc) for (const k of (x.data.industries?.length ? x.data.industries : ['미분류'])) { const v = byInd.get(k) || { n: 0, types: new Map() }; v.n++; const ty = x.data.accidentType || '유형 미분류'; v.types.set(ty, (v.types.get(ty) || 0) + 1); byInd.set(k, v); }
  const riskRows = [...byInd.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, String(v.n), [...v.types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([ty, n]) => `${ty} ${n}건`).join(', ')]);
  // 계획 대비 실적: 기간에 완료 예정일이 온 업무(취소·해당 없음·초안 제외) 중 완료
  const planned = units.filter((t) => inR(t.data.dueAt, r) && !['해당 없음 승인', '취소', '초안'].includes(t.data.flow) && t.data.status !== '해당 없음');
  const byKind = new Map();
  for (const t of planned) { const k = t.data.workKind || t.data.taskType || '미분류'; const v = byKind.get(k) || [0, 0]; v[0]++; if (isDoneT(t)) v[1]++; byKind.set(k, v); }
  const planRow = ([k, [p, d]]) => [k, String(p), String(d), p ? `${Math.round((d / p) * 100)}%` : '대상 없음'];
  const planRows = [...byKind.entries()].sort((a, b) => b[1][0] - a[1][0]).map(planRow);
  if (planned.length) planRows.push(planRow(['합계', [planned.length, planned.filter(isDoneT).length]]));
  const next = [
    ...units.filter((t) => !isDoneT(t) && inR(t.data.dueAt, nextR)).map((t) => E(t, ['업무 기한', T(t), t.data.dueAt, t.data.flow || t.data.status || ''])),
    ...ctx.list('law_change').flatMap((c) => effectiveDates(c).filter((d) => inR(d, nextR)).map((d) => E(c, ['법령 시행', T(c), d, c.data.applicability || '']))),
    ...ctx.list('cert').filter((c) => inR(c.data.auditAt, nextR)).map((c) => E(c, ['인정·재인정 심사', T(c), c.data.auditAt, c.data.status || ''])),
    ...ctx.list('content').filter((c) => inR(c.data.dueAt, nextR)).map((c) => E(c, ['콘텐츠 기한', T(c), c.data.dueAt, c.data.status || ''])),
  ].sort((a, b) => a.row[2].localeCompare(b.row[2]));
  return {
    issues: { cols: ['구분', '관리번호', '제목', '중요도·적용', '상태'], ...deduped(issues, (x) => `${x[0]}|${x[2]}`), empty: '해당 기간 긴급·중요 정보, 미대응 적용 법령, 중대재해 사례 없음' },
    changes: { cols: ['구분', '내용', '이전 보고', '이번 보고'], rows: [], links: [], note: '', empty: '비교할 이전 보고서가 없습니다(같은 종류의 이전 기간 보고 없음).' },
    exec_check: { cols: ['확인 사유', '관리번호', '내용', '기한·일자'], ...cut(execCheck), empty: '등록 자료 기준으로 경영진 확인이 필요한 항목 없음' },
    policy: { cols: ['게시·등록일', '관리번호', '제목', '출처'], ...deduped(policy.map((x) => E(x, [x.data.postedAt || kd(x.createdAt), x.code, T(x), x.data.sourceOrg || '-'])).sort((a, b) => b.row[0].localeCompare(a.row[0])), (x) => x[2]), empty: '해당 기간 정책·감독 동향 등록 없음' },
    law: { cols: ['구분', '관리번호', '변경사항', '공포일', '시행일', '당사 적용'], ...cut(laws.map((x) => E(x, [lawClass(x), x.code, T(x), x.data.promulgatedAt || '-', effectiveDates(x).join(', ') || '-', x.data.applicability || '-']))), empty: '해당 기간 법령·제도 변경 등록 없음' },
    law_response: { cols: ['관리번호', '변경사항', '시행일', '대응'], ...cut(laws.filter((x) => ['적용 대상', '일부 적용'].includes(x.data.applicability)).map((x) => E(x, [x.code, T(x), effectiveDates(x).join(', ') || '-', x.data.responseNeeded ? (x.data.responseDone ? '대응 완료' : '대응 필요') : '미지정']))), empty: '해당 기간 당사 적용 법령 변경 없음' },
    incidents: { cols: ['발생·공개일', '관리번호', '사고명', '재해 유형', '업종'], ...deduped(inc.map((x) => E(x, [incDate(x), x.code, T(x), x.data.accidentType || '', (x.data.industries || []).join(', ')])).sort((a, b) => b.row[0].localeCompare(a.row[0])), (x) => `${x[0]}|${x[2]}`, '발생일·공개일이 없는 사례는 기간 집계에서 제외'), empty: '해당 기간 발생·공개 재해사례 없음' },
    serious: { cols: ['발생·공개일', '관리번호', '사고명', '재해 유형', '원인 확인'], ...deduped(serious.map((x) => E(x, [incDate(x), x.code, T(x), x.data.accidentType || '', x.data.causeStatus || '-'])), (x) => `${x[0]}|${x[2]}`, "제목·피해 내용에 '사망' 또는 '중대재해'가 있는 사례(법적 판정 아님)"), empty: '해당 기간 등록된 사망·중대재해 사례 없음' },
    risk_factors: { cols: ['업종', '사례 수', '주요 재해 유형(상위 3)'], ...cut(riskRows, '등록된 재해사례 기준(국가 통계 아님)'), empty: '해당 기간 재해사례가 없어 위험요인을 산출하지 않음' },
    progress: { cols: ['업무 구분', '계획(기한 도래)', '완료', '계획 대비'], ...cut(planRows, '계획 = 기간 안에 완료 예정일이 있는 업무(취소·해당 없음·초안 제외)'), empty: '해당 기간 완료 예정 업무 없음' },
    overdue: { cols: ['관리번호', '업무명', '사업장', '완료 예정일', '상태'], ...cut(overdue.map((t) => E(t, [t.code, T(t), site(t.data.site), t.data.dueAt, t.data.flow || t.data.status || '']))), empty: '기간 마지막 날 기준 기한 초과 미완료 업무 없음' },
    sites: null, // 통계 행으로 채움
    ra: { cols: ['관리번호', '제목', '구분', '예정일'], ...cut(ctx.list('ra').filter((x) => inR(kd(x.createdAt), r) || inR(x.data.dueAt, r)).map((x) => E(x, [x.code, T(x), x.data.section || '', x.data.dueAt || '-']))), empty: '해당 기간 위험성평가 등록·예정 없음' },
    cert: { cols: ['사업장', '구분', '진행 상태', '심사 예정일', '공식 심사점수'], ...cut(ctx.list('cert').map((c) => E(c, [ctx.get(c.data.site) ? T(ctx.get(c.data.site)) : T(c), c.data.kind || '', c.data.status || '', c.data.auditAt || '-', c.data.officialScore || '미통보'])), '진행 상태는 작성 시점 기준이며 공식 심사결과가 아님'), empty: '등록된 인정·재인정 현황 없음' },
    ppt: { cols: ['관리번호', '제목', '교육 대상', '상태'], ...cut(ctx.list('ppt').filter((x) => inR(kd(x.createdAt), r)).map((x) => E(x, [x.code, T(x), x.data.target || '', x.data.status || ''])), 'PPT 제작은 법정교육 실시·이수가 아님'), empty: '해당 기간 교육 PPT 제작 없음' },
    creative: { cols: ['관리번호', '제목', '종류', '상태'], ...cut(ctx.list('creative').filter((x) => inR(kd(x.createdAt), r)).map((x) => E(x, [x.code, T(x), x.data.kind || '', x.data.status || '']))), empty: '해당 기간 홍보물 제작 없음' },
    contents: { cols: ['관리번호', '콘텐츠', '유형', '상태'], ...cut(ctx.list('content').filter((x) => ['제작 완료', '배포 완료'].includes(x.data.status) && inR(kd(x.updatedAt), r)).map((x) => E(x, [x.code, T(x), x.data.contentType || '', x.data.status]))), empty: '해당 기간 제작 완료 콘텐츠 없음' },
    collect: { cols: ['수집함 상태', '건수'], ...cut(Object.entries(byStatus).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, String(v)])), empty: ctx.list('inbox').length ? '해당 기간 자동 수집 자료 없음' : '자동 수집 자료 없음(데이터 없음)' },
    held: { cols: ['관리번호', '업무명', '상태', '사유(메모)'], ...cut(units.filter((t) => (t.data.status === '보류' || t.data.flow === '해당 없음 검토') && inR(kd(t.updatedAt), r)).map((t) => E(t, [t.code, T(t), t.data.flow || t.data.status, t.data.memo ? clip(t.data.memo, 80) : '사유 입력 필요']))), empty: '해당 기간 보류·미수행 업무 없음' },
    next: { cols: ['구분', '항목', '예정일', '상태'], ...deduped(next, (x) => `${x[0]}|${x[1]}|${x[2]}`, `다음 기간: ${nextR.from} ~ ${nextR.to}`), empty: `다음 기간(${nextR.from} ~ ${nextR.to}) 등록된 일정 없음` },
  };
}

// ───────── 보고서 내용 생성 ─────────
// 근거자료 목록: 보고서에 담긴 법령·재해·정보 원본(관리번호·출처 링크)
function sourceList(items) {
  const LABEL = { law_change: '법령·제도 변경', incident: '재해사례', info: '안전보건 정보' };
  const seen = new Set(); const entries = [];
  for (const it of items) {
    if (!it.enabled || !it.list || it.key === 'sources') continue;
    for (const l of it.list.links || []) {
      if (!l || !LABEL[l[0]] || seen.has(l[1])) continue; seen.add(l[1]);
      const x = getRecord(l[1]); if (!x) continue;
      entries.push({ row: [x.code, titleOf(x), LABEL[x.type], x.data.sourceUrl || x.data.url || x.data.sourceOrg || '출처 미기재'], link: l });
    }
  }
  return { cols: ['관리번호', '자료명', '유형', '출처·원문'], ...cut(entries, '보고서에 인용한 등록 자료'), empty: '인용한 법령·재해·정보 자료 없음' };
}
export function buildContent(kind, range, { base = null, title, scope = base?.scope, extra = {} } = {}) {
  const ctx = makeCtx();
  const stats = computeStats(ctx, range);
  const L = lists(ctx, range);
  // 8-M 전년 동기 비교(기간 집계형 지표만). 전년 동기보다 늦게 쌓이기 시작한 자료는 '자료 없음'(0으로 비교하지 않음)
  const yr = yoyRange(range);
  const ys = computeStats(ctx, yr, STATS.filter((x) => x.kind === 'count').map((x) => x.key));
  L.yoy = { cols: ['지표', `이번 기간(${range.from}~${range.to})`, `전년 동기(${yr.from}~${yr.to})`, '증감'], rows: Object.values(ys).map((y) => {
    const cur = stats[y.key];
    const noPrev = y.noData || !y.firstDate || y.firstDate > yr.to;
    const a = cur?.value; const b = noPrev ? null : y.value;
    return [y.label, a === null || a === undefined ? '데이터 없음' : `${a}${y.unit}`, b === null ? '자료 없음(전년 동기에 등록 자료 없음)' : `${b}${y.unit}`, a === null || a === undefined || b === null ? '비교 안 함' : b === 0 ? `${a - b >= 0 ? '+' : ''}${a - b}${y.unit}(전년 0 — 증감률 없음)` : `${a - b >= 0 ? '+' : ''}${a - b}${y.unit} (${Math.round(((a - b) / b) * 1000) / 10}%)`];
  }), links: [], note: '같은 집계기준으로 1년 전 같은 기간을 다시 계산(등록 자료 기준)', empty: '비교할 기간 집계 지표 없음' };
  L.carry = { cols: ['이전 보고', '관리번호', '업무명', '이전 상태', '현재 상태'], rows: [], links: [], note: '', empty: '비교할 이전 보고서가 없거나 이전 보고의 미완료 업무가 없습니다.' };
  for (const k of CC8_ITEM_KEYS) L[k] = extra[k] || { cols: ['항목'], rows: [], links: [], note: '', empty: '종합상황실 자료를 집계하지 않았습니다(다시 집계하세요).' };
  L.sites = { cols: ['사업장(사업장명 순)', '배정', '완료', '기한 초과', '이행률'], ...cut((stats.site_rate?.rows || []).map((r) => r.map(String)), '사업장별 이행 현황은 순위·평가가 아님'), empty: '사업장 배정 업무 없음' };
  const cfg = itemConfig();
  const kdef = REPORT_KINDS[kind];
  const external = scope === 'external';
  const keys = (kdef.items === 'monthly' ? cfg.map((c) => c.key) : kdef.items).filter((k) => !external || EXTERNAL_ITEMS.includes(k));
  const items = keys.map((k) => {
    const d = ITEM[k]; const c = cfg.find((x) => x.key === k);
    const old = base?.items?.find((x) => x.key === k);
    const enabled = kdef.items === 'monthly' ? c.enabled : true;
    return { key: k, label: kdef.items === 'monthly' ? c.label : (c?.label || d.label), stats: d.stats, staff: !!d.staff, chart: old?.chart || d.chart || STAT[d.stats[0]]?.chart || 'table', list: d.list && d.list !== 'sources' ? { ...L[d.list] } : null, text: old?.text || '', notes: old?.notes || '', enabled: old ? old.enabled : enabled, confirmed: old ? old.confirmed : false };
  });
  const src = items.find((i) => i.key === 'sources'); if (src) src.list = sourceList(items);
  return { v: 1, kind, range, title: title || base?.title || `${kind} (${range.from} ~ ${range.to})`, generatedAt: now(), ...(external ? { scope: 'external' } : {}), stats, items, summary: base?.summary || '', requests: base?.requests || '', aiSummary: base?.aiSummary || null, status: base?.status || '작성 중' };
}
// 같은 종류의 직전 기간 보고서(확정본 우선, 같은 조건이면 최신 판)
async function previousReport(kind, range, selfId) {
  const list = allRecords({ type: 'execreport' }).filter((r) => !r.deletedAt && !r.demo && r.id !== selfId && r.data.kind === kind && r.data.periodTo && r.data.periodTo < range.from);
  list.sort((a, b) => b.data.periodTo.localeCompare(a.data.periodTo) || Number(b.data.status === '확정') - Number(a.data.status === '확정') || b.id - a.id);
  for (const r of list.slice(0, 3)) { const c = await loadContent(r); if (c) return { ...c, id: r.id, code: r.code }; }
  return null;
}
const withCompare = async (c, selfId) => {
  const prev = await previousReport(c.kind, c.range, selfId);
  const out = applyCompare(c, prev);
  // 8-M 이전 보고의 기한 초과·보류 업무가 지금 어떻게 되었는지(현재 기록 상태)
  const carry = (out || c).items?.find((i) => i.key === 'carry');
  if (carry?.list && prev) {
    const seen = new Set(); const rows = []; const links = [];
    for (const it of prev.items || []) {
      if (!['overdue', 'held'].includes(it.key) || !it.list) continue;
      (it.list.links || []).forEach((l, i) => {
        if (!l || l[0] !== 'task' || seen.has(l[1])) return; seen.add(l[1]);
        const t = getRecord(l[1]); const old = it.list.rows?.[i] || [];
        const now0 = !t || t.deletedAt ? '삭제됨' : t.data.flow || t.data.status || '-';
        rows.push([`${prev.code || ''} (${prev.range?.from}~${prev.range?.to})`, t?.code || old[0] || '-', t ? titleOf(t) : old[1] || '-', String(old[old.length - 1] || '-'), now0]); links.push(t ? ['task', t.id] : null);
      });
    }
    carry.list = { ...carry.list, rows: rows.slice(0, MAX_ROWS), links: links.slice(0, MAX_ROWS), note: rows.length ? `이전 보고(${prev.code || ''})의 기한 초과·보류 업무 ${rows.length}건의 현재 상태` : '' };
  }
  return out;
};
// 8-M 보고 종류에 필요한 종합상황실 항목만 집계
async function extraFor(kind, range, user) {
  const kdef = REPORT_KINDS[kind];
  const keys = kdef.items === 'monthly' ? itemConfig().filter((c) => c.enabled).map((c) => c.key) : kdef.items;
  const need = keys.filter((k) => CC8_ITEM_KEYS.includes(k));
  return need.length ? cc8ReportLists(range, user, need) : {};
}
// 개정 이력: 이 보고서에서 첫 판까지 거슬러 올라가며 바뀐 점을 정리
async function revisionHistory(rec) {
  const out = []; let cur = rec; const seen = new Set();
  while (cur && cur.type === 'execreport' && !seen.has(cur.id) && out.length < 20) {
    seen.add(cur.id);
    const prev = cur.data.prevId ? getRecord(cur.data.prevId) : null;
    const changes = [];
    if (prev) {
      const [a, b] = [await loadContent(prev), await loadContent(cur)];
      if (a && b) {
        if (a.title !== b.title) changes.push('보고서명');
        if ((a.summary || '') !== (b.summary || '')) changes.push('요약');
        if ((a.requests || '') !== (b.requests || '')) changes.push('의사결정 요청사항');
        for (const it of b.items) { const o = a.items.find((x) => x.key === it.key); if (!o) changes.push(`항목 추가: ${it.label}`); else if (o.text !== it.text) changes.push(`의견: ${it.label}`); else if (o.enabled !== it.enabled) changes.push(`${it.enabled ? '포함' : '제외'}: ${it.label}`); }
        for (const [k, s] of Object.entries(b.stats)) if (a.stats[k] && a.stats[k].value !== s.value) changes.push(`지표: ${s.label} ${a.stats[k].value ?? '데이터 없음'} → ${s.value ?? '데이터 없음'}`);
      }
    }
    out.push({ id: cur.id, code: cur.code, version: cur.data.version || 1, status: cur.data.status, finalizedAt: cur.data.finalizedAt || null, finalizedBy: cur.data.finalizedBy || null, reason: cur.data.revisionReason || '', changes: changes.slice(0, 20) });
    cur = prev && !prev.deletedAt ? prev : null;
  }
  return out;
}

// ───────── 저장(Storage JSON) ─────────
const path = (id, final = false) => `execreport/${id}${final ? '.final' : ''}.json`;
async function readJson(p) { try { const [buf] = await fbucket().file(p).download(); return JSON.parse(buf.toString('utf8')); } catch { return null; } }
const writeJson = (p, obj) => fbucket().file(p).save(JSON.stringify(obj), { contentType: 'application/json', resumable: false });
// 다른 화면(AI 업무비서 등)에서 작성 중 보고서의 항목 메모에 참고 문장 추가 — 담당자 작성 칸은 건드리지 않음
export async function appendReportNote(rec, itemKey, text, userId) {
  if (rec.data.status === '확정') throw err(409, '확정된 보고서에는 추가할 수 없습니다. 새 판을 만드세요.');
  const c = await readJson(path(rec.id)); if (!c) throw err(404, '보고서 내용 파일이 없습니다.');
  const it = c.items.find((x) => x.key === itemKey) || c.items.find((x) => x.key === 'issues') || c.items[0];
  if (!it) throw err(400, '추가할 항목이 없습니다.');
  it.notes = `${it.notes ? `${it.notes}\n` : ''}${clip(text, 3000)}`.slice(0, 6000);
  await writeJson(path(rec.id), c);
  updateRecord(rec.id, { generatedAt: rec.data.generatedAt }, { userId, action: 'execreport-note-from-assistant' });
  return { itemKey: it.key, label: it.label };
}
export async function loadContent(rec) {
  if (rec.data.status === '확정') { const f = await readJson(path(rec.id, true)); if (f) return f; }
  return (await readJson(path(rec.id))) || null;
}
const hashOf = (c) => crypto.createHash('sha256').update(JSON.stringify({ ...c, finalizedAt: undefined, finalizedBy: undefined, contentHash: undefined })).digest('hex');
const withMeta = (rec, c) => ({ ...c, status: rec.data.status, finalizedAt: rec.data.finalizedAt || null, finalizedBy: rec.data.finalizedBy || null, code: rec.code, version: rec.data.version || 1 });

// ───────── AI 요약 초안(집계 숫자만 전송) ─────────
function allowedNumbers(c) {
  const set = new Set();
  const add = (n) => { if (n === null || n === undefined || Number.isNaN(Number(n))) return; set.add(String(n)); set.add(String(Math.abs(Number(n)))); };
  for (const s of Object.values(c.stats)) {
    add(s.value); add(s.prev);
    if (s.value != null && s.prev != null) { add(s.value - s.prev); if (s.prev) add(Math.round(((s.value - s.prev) / s.prev) * 1000) / 10); if (s.prev) add(Math.round(((s.value - s.prev) / s.prev) * 100)); }
    for (const [, v] of s.breakdown || []) add(v);
    for (const t of s.trend || []) add(t.value);
  }
  for (const d of [c.range.from, c.range.to]) for (const p of d.split('-')) { add(Number(p)); add(p); }
  return set;
}
export function validateAiLines(lines, c) {
  const ok = allowedNumbers(c); const kept = []; let dropped = 0;
  for (const raw of (Array.isArray(lines) ? lines : []).slice(0, 8)) {
    const t = clip(raw, 300).trim(); if (!t || kept.includes(t)) continue;
    const nums = [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
    if (nums.every((n) => ok.has(n) || ok.has(String(Number(n))))) kept.push(t); else dropped++;
  }
  return { lines: kept, dropped };
}
async function aiSummary(c) {
  const input = [`보고서: ${c.kind}`, `기간: ${rangeText(c.range)}`, ...Object.values(c.stats).map((s) => `- ${s.label}: ${valueText(s)}; 이전 기간 대비: ${growthText(s)}; 세부: ${(s.breakdown || []).slice(0, 5).map(([k, v]) => `${k} ${v ?? '대상 없음'}`).join(', ') || '없음'}`)].join('\n');
  const system = `당신은 산업안전보건 업무보고 작성 보조자입니다. 아래 <자료>의 집계 숫자만으로 경영진 보고용 요약 문장 3~5개를 씁니다.\n${AI_RULES}\n- 자료에 없는 숫자·비율·원인·평가를 만들지 않습니다. '데이터 없음'은 0건으로 바꾸지 않습니다. 이전 값이 0이면 증감률을 쓰지 않습니다.\n- 사업장 이행률로 순위나 우열을 매기지 않습니다.`;
  const r = await aiJson({ kind: 'report3', system, input: `<자료>\n${input}\n</자료>`, schema: '{"lines":["문장"]}' });
  const v = validateAiLines(r.data?.lines, c);
  return { ...v, at: now(), cached: !!r.cached };
}

// ───────── 차트 그림 ─────────
function svgPng(svg, width) {
  const r = new (libs().Resvg)(svg, { font: { fontFiles: fontFiles(), loadSystemFonts: false, defaultFontFamily: 'Noto Sans KR' }, fitTo: width ? { mode: 'width', value: width } : { mode: 'original' } });
  const img = r.render(); return { png: img.asPng(), w: img.width, h: img.height };
}

// ───────── PPTX ─────────
const PFONT = 'Noto Sans KR'; const NAVY = '1B2B4B'; const BLUE = '1D4ED8'; const MUT = '64748B';
function pptChart(p, sl, stat, type, box) {
  const s = stat;
  if (!s || s.value === null || s.value === undefined) { sl.addText('데이터 없음(등록 자료 없음)', { ...box, fontFace: PFONT, fontSize: 16, color: MUT, align: 'center', valign: 'middle' }); return; }
  const title = { showTitle: true, title: s.label, titleFontFace: PFONT, titleFontSize: 14, titleColor: NAVY };
  const base = { ...box, ...title, catAxisLabelFontFace: PFONT, valAxisLabelFontFace: PFONT, dataLabelFontFace: PFONT, legendFontFace: PFONT, catAxisLabelFontSize: 11, valAxisLabelFontSize: 10, chartColors: PALETTE.map((c) => c.slice(1)), valGridLine: { color: 'E2E8F0', size: 0.5 } };
  if (type === 'line' || type === 'stacked') {
    const tr = s.trend || [];
    if (!tr.length) { sl.addText(`${s.label}: 시점 현황 — 추이 그래프 없음`, { ...box, fontFace: PFONT, fontSize: 14, color: MUT, align: 'center' }); return; }
    if (type === 'line') { sl.addChart(p.ChartType.line, [{ name: s.label, labels: tr.map((t) => t.label), values: tr.map((t) => t.value ?? 0) }], { ...base, lineSize: 2, lineDataSymbolSize: 7, showValue: true, dataLabelPosition: 't', dataLabelFontSize: 10 }); return; }
    const keys = [...new Set(tr.flatMap((t) => t.breakdown.map(([k]) => k)))].slice(0, 5);
    const data = keys.map((k) => ({ name: k, labels: tr.map((t) => t.label), values: tr.map((t) => (t.breakdown.find(([kk]) => kk === k) || [k, 0])[1]) }));
    sl.addChart(p.ChartType.bar, data.length ? data : [{ name: s.label, labels: tr.map((t) => t.label), values: tr.map((t) => t.value ?? 0) }], { ...base, barDir: 'col', barGrouping: 'stacked', showLegend: true, legendPos: 'b', legendFontSize: 10 }); return;
  }
  const data = (s.breakdown || []).filter(([, v]) => v !== null).slice(0, 8);
  if (!data.length) { sl.addText(`${s.label}: 해당 기간 0${s.unit}`, { ...box, fontFace: PFONT, fontSize: 16, color: MUT, align: 'center', valign: 'middle' }); return; }
  if (type === 'table' || type === 'kpi') { sl.addTable([[{ text: '구분', options: { bold: true, color: 'FFFFFF', fill: { color: BLUE } } }, { text: s.unit, options: { bold: true, color: 'FFFFFF', fill: { color: BLUE } } }], ...data.map(([k, v]) => [{ text: String(k) }, { text: String(v) }])], { x: box.x, y: box.y, w: box.w, fontFace: PFONT, fontSize: 12, color: NAVY, border: { type: 'solid', color: 'D5DEEA', pt: 0.75 } }); return; }
  const series = [{ name: s.label, labels: data.map(([k]) => String(k)), values: data.map(([, v]) => v) }];
  if (type === 'doughnut') { sl.addChart(p.ChartType.doughnut, series, { ...base, holeSize: 55, showLegend: true, legendPos: 'r', legendFontSize: 11, showPercent: true, dataLabelColor: 'FFFFFF' }); return; }
  sl.addChart(p.ChartType.bar, series, { ...base, barDir: type === 'hbar' ? 'bar' : 'col', showValue: true, dataLabelFontSize: 10, chartColors: [PALETTE[0].slice(1)] });
}
export async function buildPptx(c, slides, { ratio = '16:9' } = {}) {
  const PptxGen = libs().pptxgen; const p = new PptxGen(); p.layout = ratio === '4:3' ? 'LAYOUT_4x3' : 'LAYOUT_WIDE'; p.title = c.title; p.author = 'Safety Intelligence';
  p.theme = { headFontFace: PFONT, bodyFontFace: PFONT };
  const W = ratio === '4:3' ? 10 : 13.333; const H = 7.5; // 8-M 4:3 지원(모든 좌표가 W 기준)
  for (const [i, s] of slides.entries()) {
    const sl = p.addSlide(); sl.background = { color: 'FFFFFF' };
    sl.addShape(p.ShapeType.rect, { x: 0, y: 0, w: W, h: 1.0, fill: { color: NAVY }, line: { color: NAVY } });
    sl.addText(s.title, { x: 0.5, y: 0.1, w: W - 1, h: 0.8, fontFace: PFONT, fontSize: 26, bold: true, color: 'FFFFFF', valign: 'middle', fit: 'shrink' });
    let top = 1.2;
    if (s.subtitle) { sl.addText(s.subtitle, { x: 0.5, y: top, w: W - 1, h: 0.35, fontFace: PFONT, fontSize: 14, color: MUT }); top += 0.45; }
    if (s.kpis?.length) {
      const n = s.kpis.length; const per = n > 4 ? 3 : n; const gap = 0.2; const cw = (W - 1 - gap * (per - 1)) / per; const ch = (s.bullets?.length || s.chart || s.table) ? 1.1 : 1.5;
      s.kpis.forEach((k, j) => { const x = 0.5 + (j % per) * (cw + gap); const y = top + Math.floor(j / per) * (ch + gap);
        sl.addShape(p.ShapeType.roundRect, { x, y, w: cw, h: ch, fill: { color: 'F1F5FB' }, line: { color: 'D5DEEA' }, rectRadius: 0.08 });
        sl.addText([{ text: k.label, options: { fontSize: 12, color: MUT, breakLine: true } }, { text: k.value, options: { fontSize: k.value === '데이터 없음' ? 18 : 26, bold: true, color: NAVY, breakLine: true } }, { text: k.sub, options: { fontSize: 10, color: MUT } }], { x: x + 0.1, y: y + 0.05, w: cw - 0.2, h: ch - 0.1, fontFace: PFONT, valign: 'middle' }); });
      top += Math.ceil(n / per) * (ch + gap);
    }
    const charts = [s.chart, s.chart2].filter(Boolean); const side = charts.length || s.table;
    const bw = s.bullets?.length ? (side ? (W - 1) * 0.42 : W - 1) : 0;
    if (s.bullets?.length) sl.addText(s.bullets.map((t) => ({ text: t, options: { bullet: { indent: 16 }, paraSpaceAfter: 6, color: t === NEEDS_INPUT ? 'C2410C' : NAVY } })), { x: 0.5, y: top, w: bw, h: H - top - 0.5, fontFace: PFONT, fontSize: 16, valign: 'top' });
    const sx = 0.5 + (bw ? bw + 0.2 : 0); const sw = W - 0.5 - sx; const sh = H - top - 0.5;
    const chH = s.table ? sh * 0.55 : sh;
    charts.forEach((ch, j) => { const two = charts.length > 1; const box = two && !bw ? { x: sx + j * (sw / 2 + 0.05), y: top, w: sw / 2 - 0.05, h: chH } : two ? { x: sx, y: top + j * (chH / 2), w: sw, h: chH / 2 - 0.05 } : { x: sx, y: top, w: sw, h: chH }; pptChart(p, sl, c.stats[ch.stat], ch.type, box); });
    if (s.table) {
      const ty = charts.length ? top + sh * 0.58 : top;
      sl.addTable([s.table.cols.map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: BLUE } } })), ...s.table.rows.map((r, ri) => r.map((t) => ({ text: String(t ?? ''), options: s.table.marks?.includes(ri) ? { fill: { color: MARK_FILL.slice(1) } } : {} })))], { x: sx, y: ty, w: sw, fontFace: PFONT, fontSize: 11, color: NAVY, border: { type: 'solid', color: 'D5DEEA', pt: 0.75 }, autoPage: false });
    }
    sl.addText(String(i + 1), { x: W - 0.9, y: H - 0.4, w: 0.6, h: 0.3, fontFace: PFONT, fontSize: 10, color: MUT, align: 'right' });
    const notes = [s.notes, c.status === '확정' ? `확정본(${c.code} v${c.version}, 지문 ${String(c.contentHash || '').slice(0, 12)})` : '작성 중(미확정) 보고서'].filter(Boolean).join('\n');
    sl.addNotes(notes);
  }
  return Buffer.from(await p.stream({ compression: true })); // 5.5-I 압축 저장(I-24, 비압축 대비 약 1/4 크기)
}

// ───────── PDF ─────────
const A4 = [595.28, 841.89]; const M = 48;
const rgb = (h) => libs().pdfLib.rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
export async function buildPdfDoc(c, mode) {
  const { PDFDocument } = libs().pdfLib; const pdf = await PDFDocument.create(); pdf.registerFontkit(libs().fontkit);
  pdf.setTitle(c.title); pdf.setCreator('Safety Intelligence'); pdf.setProducer('Safety Intelligence');
  const F = fonts(); const reg = await pdf.embedFont(F.regular, PDF_FONT_OPTS); const bold = await pdf.embedFont(F.bold, PDF_FONT_OPTS);
  let pg = null; let y = 0; const W = A4[0] - 2 * M;
  const newPage = () => { pg = pdf.addPage(A4); y = A4[1] - M; };
  const ensure = (h) => { if (!pg || y - h < M + 14) { if (mode === 'a4' && pg) return false; newPage(); } return true; };
  const line = (t, size, font, color = NAVY, x = M) => { drawLine(pg, t, x, y - size, size, font, rgb(color)); y -= size * 1.45; };
  const txt = (t, x, yy, size, font, color) => drawLine(pg, String(t ?? ''), x, yy, size, font, rgb(color));
  const para = (text, size = 10.5, font = reg, color = NAVY) => { for (const ln of wrapPt(text, size, W)) { if (!ensure(size * 1.5)) return; line(ln, size, font, color); } };
  newPage();
  for (const b of reportBlocks(c, mode)) {
    if (b.t === 'h1') { para(b.text, 18, bold); y -= 2; }
    else if (b.t === 'meta') { for (const l of b.lines) para(l, 9, reg, MUT); y -= 4; pg.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 1.5, color: rgb(BLUE) }); y -= 8; }
    else if (b.t === 'h2') { if (!ensure(40)) break; y -= 6; para(b.text, 13, bold, BLUE); }
    else if (b.t === 'p') para(b.text, 10.5, reg, b.origin === 'none' ? 'C2410C' : NAVY);
    else if (b.t === 'note') para(`※ ${b.text}`, 8, reg, MUT);
    else if (b.t === 'kpis') {
      const per = 3; const cw = (W - 16) / per; const ch = 52;
      for (let i = 0; i < b.items.length; i += per) {
        if (!ensure(ch + 6)) break;
        b.items.slice(i, i + per).forEach((k, j) => { const x = M + j * (cw + 8); pg.drawRectangle({ x, y: y - ch, width: cw, height: ch, color: rgb('F1F5FB'), borderColor: rgb('D5DEEA'), borderWidth: 0.75 }); txt(wrapPt(k.label, 8.5, cw - 12)[0], x + 6, y - 13, 8.5, reg, MUT); txt(k.value, x + 6, y - 33, k.value === '데이터 없음' ? 12 : 16, bold, NAVY); txt(wrapPt(k.sub, 7.5, cw - 12)[0] || '', x + 6, y - 46, 7.5, reg, MUT); });
        y -= ch + 8;
      }
    } else if (b.t === 'chart' || b.t === 'charts') {
      const list = b.t === 'charts' ? b.list : [b]; const n = list.length; const cwPt = n > 1 ? (W - 10 * (n - 1)) / n : b.small ? W * 0.78 : W; const chPt = cwPt * 0.5;
      if (!ensure(chPt + 6)) continue;
      for (const [i, x] of list.entries()) { const img = svgPng(chartSvg(c.stats[x.stat], x.chart, { w: 640, h: 320 }), 1280); const png = await pdf.embedPng(img.png); pg.drawImage(png, { x: M + i * (cwPt + 10), y: y - chPt, width: cwPt, height: chPt }); }
      y -= chPt + 6;
    } else if (b.t === 'table') {
      const n = b.cols.length; const cw = W / n; const fz = 8.5;
      const row = (cells, head, mark) => { const wr = cells.map((t) => wrapPt(String(t ?? ''), fz, cw - 6).slice(0, 4)); const rh = Math.max(...wr.map((l) => l.length)) * fz * 1.35 + 6; if (!ensure(rh)) return false; wr.forEach((ls, i) => { const x = M + i * cw; pg.drawRectangle({ x, y: y - rh, width: cw, height: rh, color: rgb(head ? '1D4ED8' : mark ? MARK_FILL.slice(1) : 'FFFFFF'), borderColor: rgb('D5DEEA'), borderWidth: 0.6 }); ls.forEach((ln, k) => txt(ln, x + 3, y - 3 - fz - k * fz * 1.35, fz, head ? bold : reg, head ? 'FFFFFF' : NAVY)); }); y -= rh; return true; };
      if (!ensure(fz * 6 + 14)) continue; // 머리행만 남지 않도록 최소 2행 공간 확인
      if (!row(b.cols, true)) continue;
      for (const [ri, r] of b.rows.entries()) if (!row(r, false, b.marks?.includes(ri))) break;
      y -= 6;
    }
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => drawLine(p, `${c.title} · ${i + 1}/${pages.length}${c.status === '확정' ? ' · 확정본' : ' · 작성 중'}`, M, 24, 7.5, reg, rgb(MUT)));
  return Buffer.from(await pdf.save());
}
// 요약 슬라이드 PDF(가로, 슬라이드 그림)
export async function buildSlidesPdf(c, slides) {
  const { PDFDocument } = libs().pdfLib; const pdf = await PDFDocument.create(); pdf.setTitle(c.title); pdf.setCreator('Safety Intelligence');
  for (const [i, s] of slides.entries()) { const img = svgPng(slideSvg(s, c.stats, { page: i + 1 }), SLIDE_W * 1.5); const png = await pdf.embedPng(img.png); const pg = pdf.addPage([960, 540]); pg.drawImage(png, { x: 0, y: 0, width: 960, height: 540 }); }
  return Buffer.from(await pdf.save());
}

// ───────── Word ─────────
export async function buildDocx(c, mode) {
  const R = (t, o = {}) => new TextRun({ text: String(t ?? ''), font: PFONT, ...o });
  const children = [];
  for (const b of reportBlocks(c, mode)) {
    if (b.t === 'h1') children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [R(b.text)] }));
    else if (b.t === 'meta') b.lines.forEach((l) => children.push(new Paragraph({ children: [R(l, { size: 18, color: MUT })] })));
    else if (b.t === 'h2') children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [R(b.text)] }));
    else if (b.t === 'p') children.push(new Paragraph({ children: [R(b.text, { color: b.origin === 'none' ? 'C2410C' : NAVY })] }));
    else if (b.t === 'note') children.push(new Paragraph({ children: [R(`※ ${b.text}`, { size: 16, color: MUT })] }));
    else if (b.t === 'kpis' || b.t === 'table') {
      const cols = b.t === 'kpis' ? ['지표', '값', '이전 기간 대비'] : b.cols; const rows = b.t === 'kpis' ? b.items.map((k) => [k.label, k.value, k.sub]) : b.rows;
      const cell = (t, head, mark) => new TableCell({ children: [new Paragraph({ children: [R(t, { bold: head, size: 18, color: head ? 'FFFFFF' : NAVY })] })], shading: head ? { fill: BLUE } : mark ? { fill: MARK_FILL.slice(1) } : undefined });
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: cols.map((t) => cell(t, true)) }), ...rows.map((r, ri) => new TableRow({ children: r.map((t) => cell(t, false, b.marks?.includes(ri))) }))] }));
      children.push(new Paragraph({ children: [] }));
    } else if (b.t === 'chart' || b.t === 'charts') {
      const list = b.t === 'charts' ? b.list : [b]; const wpx = list.length > 1 ? 300 : 520;
      children.push(new Paragraph({ children: list.map((x) => { const img = svgPng(chartSvg(c.stats[x.stat], x.chart, { w: 640, h: 320 }), 1280); return new ImageRun({ type: 'png', data: img.png, transformation: { width: wpx, height: wpx / 2 }, altText: { title: c.stats[x.stat]?.label || '그래프', description: `${c.stats[x.stat]?.label}: ${valueText(c.stats[x.stat])}`, name: x.stat } }); }) }));
    }
  }
  children.push(new Paragraph({ children: [R(c.status === '확정' ? `확정본 ${c.code} v${c.version} · 지문 ${String(c.contentHash || '').slice(0, 16)}` : '작성 중(미확정) 보고서', { size: 16, color: MUT })] }));
  return Packer.toBuffer(new Document({ creator: 'Safety Intelligence', title: c.title, sections: [{ children }] }));
}

// ───────── Excel ─────────
export async function buildXlsx(c) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
  const head = (row) => { row.font = { bold: true, color: { argb: 'FFFFFFFF' } }; row.eachCell((x) => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }; }); };
  const s1 = wb.addWorksheet('요약'); s1.columns = [{ width: 28 }, { width: 16 }, { width: 34 }, { width: 60 }];
  s1.addRow([c.title]).font = { bold: true, size: 14 };
  s1.addRow([`보고 기간: ${rangeText(c.range)}`]); s1.addRow([`상태: ${c.status}${c.finalizedAt ? ` · 확정 ${c.finalizedAt} · ${c.finalizedBy}` : ''}`]); s1.addRow([`집계 시각(UTC): ${c.generatedAt} · DEMO 자료 제외`]);
  s1.addRow([]); head(s1.addRow(['요약(담당자 작성)']));
  for (const l of (c.summary || NEEDS_INPUT).split('\n')) s1.addRow([l]);
  if (c.requests) { s1.addRow([]); head(s1.addRow(['요청·결정 필요 사항'])); for (const l of c.requests.split('\n')) s1.addRow([l]); }
  const s2 = wb.addWorksheet('통계'); s2.columns = [{ width: 26 }, { width: 12 }, { width: 8 }, { width: 12 }, { width: 34 }, { width: 14 }, { width: 50 }, { width: 50 }, { width: 50 }];
  head(s2.addRow(['지표', '값', '단위', '이전 기간', '이전 대비', '구분', '집계 범위', '기준', '출처']));
  for (const s of Object.values(c.stats)) s2.addRow([s.label, s.value === null ? '데이터 없음' : s.value, s.unit, s.kind === 'count' ? (s.prev ?? '비교 불가') : '시점 현황', growthText(s), s.kind === 'count' ? '기간 집계' : '시점 현황', s.kind === 'count' ? rangeText(s.range) : '작성 시점', s.basis, `${s.source}${s.demoExcluded ? ` (DEMO ${s.demoExcluded}건 제외)` : ''}`]);
  const s3 = wb.addWorksheet('세부 구성'); s3.columns = [{ width: 26 }, { width: 34 }, { width: 12 }];
  head(s3.addRow(['지표', '구분', '값']));
  for (const s of Object.values(c.stats)) for (const [k, v] of s.breakdown || []) s3.addRow([s.label, k, v === null ? '대상 없음' : v]);
  const s4 = wb.addWorksheet('추이'); s4.columns = [{ width: 26 }, { width: 14 }, { width: 24 }, { width: 12 }];
  head(s4.addRow(['지표', '구간', '기간', '값']));
  for (const s of Object.values(c.stats)) for (const t of s.trend || []) s4.addRow([s.label, t.label, `${t.from} ~ ${t.to}`, t.value === null ? '자료 없음' : t.value]);
  s4.addRow([]); s4.addRow(['※ Excel에는 그래프 대신 데이터만 담습니다(그래프는 PPTX·PDF·Word).']);
  for (const it of c.items.filter((i) => i.enabled)) {
    const ws = wb.addWorksheet(it.label.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || it.key);
    ws.addRow([it.label]).font = { bold: true, size: 12 };
    for (const k of it.stats) { const s = c.stats[k]; if (s) { ws.addRow([`${s.label}: ${valueText(s)} (${growthText(s)})`]); ws.addRow([scopeText(s)]).font = { size: 9, color: { argb: 'FF64748B' } }; } }
    if (it.list) { ws.addRow([]); if (it.list.rows.length) { head(ws.addRow(it.list.cols)); it.list.rows.forEach((r, ri) => { const row = ws.addRow(r); if (it.list.marks?.includes(ri)) row.eachCell((x) => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${MARK_FILL.slice(1)}` } }; }); }); } else ws.addRow([it.list.empty]); if (it.list.note) ws.addRow([`※ ${it.list.note}`]); }
    if (it.text || it.staff) { ws.addRow([]); ws.addRow([`담당자 작성: ${it.text || NEEDS_INPUT}`]); }
    ws.columns.forEach((col) => { col.width = 22; });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ───────── 출력 + 검증 ─────────
async function verify(format, buf, expect) {
  if (format === 'pptx' || format === 'docx' || format === 'xlsx') { if (buf.slice(0, 2).toString() !== 'PK') throw err(500, '파일 생성 검증 실패(압축 형식 아님)'); }
  if (format === 'pdf') { const doc = await libs().pdfLib.PDFDocument.load(buf); const n = doc.getPageCount(); if (expect?.pages && n !== expect.pages) throw err(500, `PDF 쪽수 검증 실패(${n}쪽, 예상 ${expect.pages}쪽)`); if (expect?.maxPages && n > expect.maxPages) throw err(500, `A4 1쪽 요약이 ${n}쪽으로 넘칩니다. 요약 문장을 줄이세요.`); return `PDF ${n}쪽`; }
  if (format === 'pptx') { const { unzipSync } = await import('fflate'); const z = unzipSync(new Uint8Array(buf)); const n = Object.keys(z).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).length; if (expect?.pages && n !== expect.pages) throw err(500, `PPTX 장수 검증 실패(${n}장, 예상 ${expect.pages}장)`); return `PPTX ${n}장`; }
  return `${format.toUpperCase()} ${buf.length}바이트`;
}
// 8-M 인쇄용 HTML(보고서 블록 그대로 — 그래프는 같은 SVG)
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
export function buildHtml(c, mode) {
  const out = [];
  for (const b of reportBlocks(c, mode)) {
    if (b.t === 'h1') out.push(`<h1>${esc(b.text)}</h1>`);
    else if (b.t === 'h2') out.push(`<h2>${esc(b.text)}</h2>`);
    else if (b.t === 'meta') out.push(`<div class="meta">${b.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`);
    else if (b.t === 'kpis') out.push(`<div class="kpis">${b.items.map((k) => `<div class="kpi"><div class="l">${esc(k.label)}</div><div class="v">${esc(k.value)}</div><div class="s">${esc(k.sub)}</div></div>`).join('')}</div>`);
    else if (b.t === 'p') out.push(`<p class="${b.origin || ''}">${esc(b.text).replace(/\n/g, '<br>')}</p>`);
    else if (b.t === 'note') out.push(`<p class="note">${esc(b.text)}</p>`);
    else if (b.t === 'table') out.push(`<table><thead><tr>${b.cols.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r, i) => `<tr${b.marks?.includes(i) ? ' class="mark"' : ''}>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>${b.more ? `<p class="note">${esc(b.more)}</p>` : ''}`);
    else if (b.t === 'chart' && c.stats?.[b.stat]) { try { out.push(`<div class="chart">${chartSvg(c.stats[b.stat], b.chart)}</div>`); } catch { /* 그래프 실패 시 표만 */ } }
    else if (b.t === 'charts') for (const x of b.list || []) { if (c.stats?.[x.stat]) { try { out.push(`<div class="chart">${chartSvg(c.stats[x.stat], x.chart)}</div>`); } catch { /* 생략 */ } } }
  }
  const tag = c.status === '확정' ? `확정본 ${esc(c.code)} v${esc(c.version)} · 지문 ${esc(String(c.contentHash || '').slice(0, 12))}` : '작성 중(미확정) 보고서';
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(c.title)}</title><style>
body{font-family:'Noto Sans KR','Malgun Gothic',sans-serif;color:#1b2b4b;margin:28px;max-width:1000px}h1{font-size:22px;border-bottom:3px solid #1b2b4b;padding-bottom:6px}h2{font-size:16px;color:#1d4ed8;margin-top:22px}
.meta{color:#64748b;font-size:12px}.kpis{display:flex;flex-wrap:wrap;gap:8px}.kpi{border:1px solid #d5deea;background:#f1f5fb;border-radius:6px;padding:8px 12px;min-width:150px}.kpi .l{font-size:11px;color:#64748b}.kpi .v{font-size:20px;font-weight:700}.kpi .s{font-size:11px;color:#64748b}
table{border-collapse:collapse;width:100%;font-size:12px;margin:6px 0}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}th{background:#1d4ed8;color:#fff}tr.mark td{background:#fff7d6}
.note{color:#64748b;font-size:11px}p.none{color:#c2410c}.chart svg{max-width:100%;height:auto}.foot{margin-top:24px;color:#64748b;font-size:11px;border-top:1px solid #cbd5e1;padding-top:6px}
@media print{body{margin:10mm;max-width:none}h2{break-after:avoid}table,.chart{break-inside:avoid}}</style></head><body>${out.join('\n')}<div class="foot">${tag} · 수치는 프로그램 집계(등록 자료 기준), AI 문장은 별도 표시</div></body></html>`;
}
export async function renderOutput(c, format, mode, { ratio = '16:9' } = {}) {
  if (!PPT_RATIOS[ratio]) throw err(400, 'PPT 비율은 16:9 또는 4:3입니다.');
  if (!SUMMARY_FORMATS[mode]) throw err(400, '보고 형식을 선택하세요.');
  if (!FORMAT_OUTPUTS[mode].includes(format)) throw err(400, `${SUMMARY_FORMATS[mode]} 형식은 ${FORMAT_OUTPUTS[mode].map((f) => OUTPUT_FORMATS[f]).join('·')}로만 내려받을 수 있습니다.`);
  const pages = mode.startsWith('ppt') ? Number(mode.slice(3)) : null;
  const slides = pages ? summarySlides(c, pages) : mode === 'detail' ? detailSlides(c) : null;
  let buf; let mime; let check;
  if (format === 'pptx') { buf = await buildPptx(c, slides, { ratio }); mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'; check = await verify('pptx', buf, { pages: slides.length }); }
  else if (format === 'pdf') { buf = pages ? await buildSlidesPdf(c, slides) : await buildPdfDoc(c, mode); mime = 'application/pdf'; check = await verify('pdf', buf, pages ? { pages: slides.length } : mode === 'a4' ? { maxPages: 1 } : {}); }
  else if (format === 'docx') { buf = await buildDocx(c, mode); mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'; check = await verify('docx', buf); }
  else if (format === 'xlsx') { buf = await buildXlsx(c); mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; check = await verify('xlsx', buf); }
  else if (format === 'html') { buf = Buffer.from(buildHtml(c, pages ? 'a4' : mode), 'utf8'); mime = 'text/html; charset=utf-8'; check = `인쇄용 HTML ${buf.length}바이트`; }
  else { buf = Buffer.from(reportText(c, pages ? 'a4' : mode), 'utf8'); mime = 'text/plain; charset=utf-8'; check = `텍스트 ${buf.length}바이트`; }
  return { buf, mime, check, ext: format };
}

// ───────── 라우트 ─────────
export function registerExecReportRoutes(app, { wrap, requireEditor, requireAdmin }) {
  const getR = (req, res) => { const r = getRecord(req.params.id); if (!r || r.type !== 'execreport' || r.deletedAt) { bad(res, '보고서를 찾을 수 없습니다.', 404); return null; } return r; };
  const locked = (rec, res) => { if (rec.data.status === '확정') { bad(res, '확정된 보고서는 바꿀 수 없습니다. 새 판을 만들어 고치세요.', 409); return true; } return false; };

  app.get('/api/execreport/config', requireEditor, wrap(async (req, res) => {
    res.json({ kinds: Object.fromEntries(Object.entries(REPORT_KINDS).map(([k, v]) => [k, { ...v, defaultPeriod: defaultPeriod(k) }])), items: itemConfig(), defaults: MONTHLY_ITEMS, stats: STATS, charts: CHART_TYPES, formats: SUMMARY_FORMATS, outputs: OUTPUT_FORMATS, formatOutputs: FORMAT_OUTPUTS, statuses: EXEC_STATUS, ai: await aiGate('report3') });
  }));
  app.put('/api/execreport/items', requireAdmin, wrap(async (req, res) => {
    const list = Array.isArray(req.body?.items) ? req.body.items : null;
    if (!list) return bad(res, 'items 목록이 필요합니다.');
    const seen = new Set(); const items = [];
    for (const x of list) { if (!ITEM[x?.key] || seen.has(x.key)) return bad(res, `알 수 없거나 중복된 항목: ${x?.key}`); seen.add(x.key); const label = clip(x.label, 40).trim(); if (!label) return bad(res, '항목 이름을 입력하세요.'); items.push({ key: x.key, label, enabled: x.enabled !== false }); }
    if (!items.some((i) => i.enabled)) return bad(res, '사용할 항목을 1개 이상 남기세요.');
    await setSettings({ execItems: items });
    res.json({ items: itemConfig() });
  }));
  // 미리 집계(저장하지 않음)
  app.post('/api/execreport/preview', requireEditor, wrap(async (req, res) => {
    const b = req.body || {}; if (!REPORT_KINDS[b.kind]) return bad(res, '보고서 종류를 선택하세요.');
    const range = { from: b.from, to: b.to }; if (!isDate(range.from) || !isDate(range.to) || range.from > range.to) return bad(res, '보고 기간을 확인하세요(시작 ≤ 끝).');
    const c = buildContent(b.kind, range, { scope: b.scope, extra: await extraFor(b.kind, range, req.user) }); res.json({ stats: c.stats, items: c.items.map((i) => ({ key: i.key, label: i.label, enabled: i.enabled, rows: i.list?.rows.length ?? null })) });
  }));
  app.post('/api/execreports', requireEditor, wrap(async (req, res) => {
    const b = req.body || {}; if (!REPORT_KINDS[b.kind]) return bad(res, '보고서 종류를 선택하세요.');
    const range = { from: b.from, to: b.to }; if (!isDate(range.from) || !isDate(range.to) || range.from > range.to) return bad(res, '보고 기간을 확인하세요(시작 ≤ 끝).');
    if (range.from > kstToday()) return bad(res, '시작일이 오늘 이후입니다. 실적이 없는 기간은 보고서를 만들 수 없습니다.');
    const c = await withCompare(buildContent(b.kind, range, { title: clip(b.title, 120).trim() || undefined, scope: b.scope, extra: await extraFor(b.kind, range, req.user) }), null);
    const rec = await createRecord('execreport', { title: c.title, kind: b.kind, status: '작성 중', periodFrom: range.from, periodTo: range.to, version: 1, generatedAt: c.generatedAt }, { userId: req.user.uid });
    await writeJson(path(rec.id), c); await commit();
    res.json({ record: getRecord(rec.id), content: withMeta(getRecord(rec.id), c) });
  }));
  app.get('/api/execreports/:id/content', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec) return;
    const c = await loadContent(rec); if (!c) return bad(res, '보고서 내용 파일이 없습니다.', 404);
    const content = withMeta(rec, c);
    let integrity = null;
    if (rec.data.status === '확정') integrity = hashOf(c) === rec.data.contentHash ? '확정본 지문 일치' : '확정본 지문 불일치 — 관리자 확인 필요';
    res.json({ content, integrity, history: await revisionHistory(rec) });
  }));
  app.put('/api/execreports/:id/content', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec || locked(rec, res)) return;
    const base = await loadContent(rec); if (!base) return bad(res, '보고서 내용 파일이 없습니다.', 404);
    const c = sanitizeContent(req.body?.content || {}, base);
    const status = EXEC_STATUS.includes(req.body?.status) && req.body.status !== '확정' ? req.body.status : rec.data.status;
    await writeJson(path(rec.id), { ...c, status });
    updateRecord(rec.id, { title: c.title, status }, { userId: req.user.uid, action: 'execreport-edit' }); await commit();
    res.json({ content: withMeta(getRecord(rec.id), c) });
  }));
  // 다시 집계: 숫자·목록만 새로 고치고 담당자 작성 내용은 유지
  app.post('/api/execreports/:id/regenerate', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec || locked(rec, res)) return;
    const base = await loadContent(rec);
    const rg = { from: rec.data.periodFrom, to: rec.data.periodTo };
    const c = await withCompare(buildContent(rec.data.kind, rg, { base, extra: await extraFor(rec.data.kind, rg, req.user) }), rec.id);
    await writeJson(path(rec.id), c);
    updateRecord(rec.id, { generatedAt: c.generatedAt }, { userId: req.user.uid, action: 'execreport-regenerate' }); await commit();
    res.json({ content: withMeta(getRecord(rec.id), c) });
  }));
  app.post('/api/execreports/:id/ai-summary', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec || locked(rec, res)) return;
    const c = await loadContent(rec);
    const s = await aiSummary(c);
    c.aiSummary = s; await writeJson(path(rec.id), c);
    updateRecord(rec.id, { aiUsed: true }, { userId: req.user.uid, action: 'execreport-ai', noHistory: true }); await commit();
    res.json({ aiSummary: s, content: withMeta(getRecord(rec.id), c) });
  }));
  // 확정: 내용 고정(별도 파일, 덮어쓰기 금지) + 지문
  app.post('/api/execreports/:id/finalize', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec || locked(rec, res)) return;
    const c = await loadContent(rec); if (!c) return bad(res, '보고서 내용 파일이 없습니다.', 404);
    const missing = c.items.filter((i) => i.enabled && i.staff && !i.text).map((i) => i.label);
    if (!c.summary) missing.unshift('요약');
    if (missing.length && !req.body?.confirmMissing) return res.status(409).json({ error: `담당자 작성이 비어 있는 항목: ${missing.join(', ')}. 비어 있는 채로 확정할까요?`, missing });
    const at = now(); const final = { ...c, status: '확정', finalizedAt: at, finalizedBy: req.user.name };
    const h = hashOf(final);
    const f = fbucket().file(path(rec.id, true));
    const [exists] = await f.exists(); if (exists) return bad(res, '이미 확정본이 있습니다.', 409);
    await f.save(JSON.stringify({ ...final, contentHash: h }), { contentType: 'application/json', resumable: false, preconditionOpts: { ifGenerationMatch: 0 } });
    updateRecord(rec.id, { status: '확정', finalizedAt: at, finalizedBy: req.user.name, contentHash: h }, { userId: req.user.uid, action: 'execreport-finalize' }); await commit();
    res.json({ record: getRecord(rec.id), contentHash: h });
  }));
  // 새 판: 확정본(또는 현재본)을 복사해 작성 중 상태로
  app.post('/api/execreports/:id/new-version', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec) return;
    const c = await loadContent(rec); if (!c) return bad(res, '보고서 내용 파일이 없습니다.', 404);
    const reason = clip(req.body?.reason, 300).trim();
    const fresh = req.body?.regenerate ? await withCompare(buildContent(rec.data.kind, { from: rec.data.periodFrom, to: rec.data.periodTo }, { base: c, extra: await extraFor(rec.data.kind, { from: rec.data.periodFrom, to: rec.data.periodTo }, req.user) }), rec.id) : { ...c };
    delete fresh.finalizedAt; delete fresh.finalizedBy; delete fresh.contentHash; fresh.status = '작성 중';
    const v = (Number(rec.data.version) || 1) + 1;
    const nr = await createRecord('execreport', { title: rec.data.title, kind: rec.data.kind, status: '작성 중', periodFrom: rec.data.periodFrom, periodTo: rec.data.periodTo, version: v, prevId: rec.id, ...(reason ? { revisionReason: reason } : {}), generatedAt: fresh.generatedAt }, { userId: req.user.uid });
    link(nr.id, rec.id); await writeJson(path(nr.id), fresh); await commit();
    res.json({ record: getRecord(nr.id) });
  }));
  app.get('/api/execreports/:id/out', requireEditor, wrap(async (req, res) => {
    const rec = getR(req, res); if (!rec) return;
    const c0 = await loadContent(rec); if (!c0) return bad(res, '보고서 내용 파일이 없습니다.', 404);
    const c = { ...withMeta(rec, c0), contentHash: rec.data.contentHash || null };
    const r = await renderOutput(c, String(req.query.format || ''), String(req.query.mode || 'detail'), { ratio: String(req.query.ratio || '16:9') });
    updateRecord(rec.id, { lastOutput: `${SUMMARY_FORMATS[req.query.mode] || ''} ${r.check} · 검증 통과 (${now().slice(0, 16).replace('T', ' ')} UTC)` }, { userId: req.user.uid, action: 'execreport-out', noHistory: true }); await commit();
    const name = `${String(rec.data.title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}_${req.query.mode}${r.ext === 'pptx' && req.query.ratio === '4:3' ? '_4x3' : ''}.${r.ext}`;
    res.setHeader('Content-Type', r.mime); res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`); res.setHeader('X-Render-Check', encodeURIComponent(r.check));
    res.send(r.buf);
  }));
}
export { statSentence };
