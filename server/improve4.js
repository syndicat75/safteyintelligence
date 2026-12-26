// 7.5단계 4차: 사업장별 성과분석(J)·사고예방 우선순위(L)·현장점검 전문비서(P) — /api/imp4/*
// 원칙
// - 모든 집계는 사용자가 볼 수 있는 점검(canSeeInspection)·사업장·기록만으로 계산한다. 볼 수 없는 자료는 결과·답변·건수에 넣지 않는다.
// - 비율은 분자·분모·계산식과 함께 돌려주고, 분모가 0이면 값 없음으로 둔다. 점검하지 않은 사업장은 '점검 없음(평가 제외)'.
// - 종합점수는 관리자가 가중치를 정했을 때만. 우선순위는 규칙 점수 합(관리자 수정 가능)이며 사고 발생확률 예측이 아니다.
// - 비서: 질문은 규칙(낱말)으로 해석하고 숫자는 서버 집계만 쓴다. AI 요약은 선택(동의)이며 집계에 없는 숫자가 든 문장은 버린다.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fdb } from './firebase.js';
import { allRecords, getRecord, getSettings, setSettings, now } from './store.js';
import { canSee, isSiteUser } from './access.js';
import { aiJson } from './ai3.js';
import { reserveInspect, releaseInspect, noteInspect } from './inspectQuota.js';
import { saveHistory } from './assistant.js';
import { err, str, inspectSettings } from './inspect.js';
import { occurrences, visibleInspections, recurClassMap, docs, canSeeSite, isStaff, siteName, userName, kd, occOut, EQ, CL } from './improve3.js';
import { kstToday, ENTITIES } from '../shared/schema.js';
import { riskEffect } from '../shared/improve.js';
import { calcRow } from '../shared/raSheet.js';
import { nextCheck } from '../shared/improve3.js';
import {
  PERF_PERIODS, periodRange, PERF_UNITS, UNIT_NO_INSPECTION, unitKey, frac, PERF_METRICS, groupMetrics, daysDistribution, SCORE_ITEMS, validateWeights, compositeScore, PERF_NOTICE,
  MIN_INSPECTIONS, ACC_TO_HAZARD, PRIO_RULES_DEFAULT, PRIO_RULE_KEYS, mergeRules, validateRules, prioBand, prioDue, seasonWords, PRIO_NOTICE, PRIO_VIEWS, daysBetween, addDaysYmd,
  ASK_EXAMPLES, ASK_INTENTS, parseAsk, matchAsk, checkAiNumbers, ASK_AI_SYSTEM, ASK_AI_SCHEMA, ASK_PROMPT_VER,
} from '../shared/improve4.js';

const lazy = createRequire(import.meta.url);
const IMP = () => fdb().collection('inspect_improves');
const CHAT = (uid) => fdb().collection(`users/${uid}/imp_chat`);
const settings4 = () => getSettings().improve4 || {};
const rulesNow = () => mergeRules(settings4().rules);
const weightsNow = () => settings4().weights || {};
const testEnv = () => !!process.env.GEMINI_BASE_URL;
const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const attach = (res, type, name) => res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` });
const recPath = (r) => `/${ENTITIES[r.type]?.path || r.type}/${r.id}`;
const visibleSites = (u) => allRecords({ type: 'site' }).filter((r) => !r.deletedAt && canSeeSite(u, r.id));
const incDate = (r) => r.data.occurredAt || r.data.disclosedAt || (r.data.occurredMonth ? `${r.data.occurredMonth}-01` : '');

// ───────── 7.5-J 성과분석 ─────────
async function perfData(u, { range, site }) {
  const today = kstToday();
  const goods = [];
  const all = await occurrences(u, { site, goodOut: goods });
  const occMap = new Map(all.map((o) => [o.key, o]));
  const { cls } = await recurClassMap(u, occMap);
  const ins = await visibleInspections(u, { site });
  const inR = (d) => !!d && d >= range.from && d <= range.to;
  const inP = (d) => !!d && d >= range.prevFrom && d <= range.prevTo;
  // 제출된 맞춤 점검표(실행본)의 결과 입력 항목 수
  const runs = (await docs(CL, (c) => c.where('kind', '==', 'run'))).filter((c) => c.status === '제출' && (!site || Number(c.site) === Number(site)) && canSeeSite(u, c.site))
    .map((c) => ({ site: c.site, siteName: siteName(c.site), industry: c.industry || getRecord(c.site)?.data?.industry || '', process: c.process || '', type: '맞춤 점검표', date: kd(c.submittedAt), n: (c.items || []).filter((x) => x.result && x.result !== '미점검').length }));
  const near = allRecords({ type: 'nearmiss' }).filter((r) => !r.deletedAt && canSee(u, r) && r.data.status !== '해당 없음' && (!site || Number(r.data.site) === Number(site)))
    .map((r) => ({ site: r.data.site || null, siteName: siteName(r.data.site), industry: getRecord(r.data.site)?.data?.industry || '', process: '', type: '아차사고', date: r.data.occurredAt || '' }));
  const goodRecs = allRecords({ type: 'goodcase' }).filter((r) => !r.deletedAt && canSee(u, r) && r.data.status === '확정 우수사례' && (!site || Number(r.data.site) === Number(site)))
    .map((r) => ({ site: r.data.site || null, siteName: siteName(r.data.site), industry: getRecord(r.data.site)?.data?.industry || '', process: r.data.process || '', type: '양호사례', date: r.data.confirmedAt || '' }));
  const insRows = ins.map((x) => ({ ...x, siteName: siteName(x.site), industry: x.industry || getRecord(x.site)?.data?.industry || '' }));
  return { today, all, cls, insRows, runs, near, goodRecs, goods, inR, inP };
}
function summarize(d, unit, filt) {
  const { all, cls, insRows, runs, near, goodRecs, goods, today } = d;
  const occs = all.filter((o) => filt(o.date)); const ins = insRows.filter((x) => filt(x.date));
  const groups = new Map();
  const g = (r) => { const k = unitKey(unit, r); if (!groups.has(k.key)) groups.set(k.key, { key: k.key, label: k.label, occs: [], ins: [], analyzed: 0, cl: 0, near: 0, goodR: 0, goodH: 0 }); return groups.get(k.key); };
  // 사업장 단위는 볼 수 있는 모든 사업장을 보여준다(점검 없는 사업장도 '점검 없음'으로 — 숨기면 좋아 보이므로)
  if (unit === 'site') for (const s of d.sites || []) g({ site: s.id, siteName: s.data.name });
  for (const o of occs) g(o).occs.push(o);
  const noIns = UNIT_NO_INSPECTION.has(unit);
  if (!noIns) {
    for (const x of ins) { const G = g(x); G.ins.push(x); G.analyzed += Number(x.analyzed || 0); }
    for (const r of runs.filter((r) => filt(r.date))) g(r).cl += r.n;
    for (const r of near.filter((r) => filt(r.date))) g(r).near += 1;
    for (const r of goodRecs.filter((r) => filt(r.date))) g(r).goodR += 1;
  }
  for (const o of goods.filter((x) => filt(x.date))) g(o).goodH += 1;
  const total = groupMetrics({ occs, ins, analyzedPhotos: ins.reduce((a, x) => a + Number(x.analyzed || 0), 0), clItems: runs.filter((r) => filt(r.date)).reduce((a, r) => a + r.n, 0),
    nearmiss: near.filter((r) => filt(r.date)).length, goodRecords: goodRecs.filter((r) => filt(r.date)).length, goodHazards: goods.filter((x) => filt(x.date)).length, recurOf: cls, today });
  const list = [...groups.values()].map((G) => ({ key: G.key, label: G.label, ...groupMetrics({ occs: G.occs, ins: G.ins, analyzedPhotos: G.analyzed, clItems: G.cl, nearmiss: G.near, goodRecords: G.goodR, goodHazards: G.goodH, recurOf: cls, today, noInspection: noIns }) }));
  return { total, list, occs };
}
const strip = ({ days, ...m }) => m;

// ───────── 7.5-L 우선순위 ─────────
export async function priorityData(u, { site }) { // 8단계 조기경보·위험성평가 통합에서도 사용
  const today = kstToday(); const rules = rulesNow(); const month = Number(today.slice(5, 7));
  const all = await occurrences(u, { site }); const occMap = new Map(all.map((o) => [o.key, o]));
  const { cls, groups } = await recurClassMap(u, occMap);
  const ins = await visibleInspections(u, { site });
  const sites = visibleSites(u).filter((r) => !site || r.id === Number(site));
  const imps = new Map((await docs(IMP)).map((x) => [x.id, x]));
  const incidents = rules.similarIncident.enabled ? allRecords({ type: 'incident' }).filter((r) => !r.deletedAt && canSee(u, r) && r.data.draftState === '정식 등록(담당자 확인)' && r.data.accidentType && ACC_TO_HAZARD[r.data.accidentType]
    && (() => { const d = incDate(r); return d && d <= today && daysBetween(d, today) <= rules.similarIncident.days; })()) : [];
  const laws = rules.lawChange.enabled ? allRecords({ type: 'law_change' }).filter((r) => !r.deletedAt && canSee(u, r) && r.data.effectiveAt && Math.abs(daysBetween(today, r.data.effectiveAt)) <= rules.lawChange.days)
    .sort((a, b) => String(a.data.effectiveAt).localeCompare(String(b.data.effectiveAt))) : [];
  const sw = seasonWords(rules, month);
  const R = (k, extra = '') => ({ rule: k, label: `${PRIO_RULES_DEFAULT[k].label}${extra}`, points: rules[k].points });
  const incOf = (o) => incidents.filter((r) => ACC_TO_HAZARD[r.data.accidentType].includes(o.category) && (!(r.data.industries || []).length || !o.industry || r.data.industries.includes(o.industry) || r.data.industries.includes('공통')));
  // 미완료 발견(개선요청 전 포함, '해당 없음' 제외)
  const open = all.filter((o) => !o.doneAt && o.state !== '해당 없음').map((o) => {
    const reasons = []; const age = daysBetween(o.date, today); const c = cls.get(o.key);
    if (rules.urgentOpen.enabled && o.priority === 'urgent') reasons.push(R('urgentOpen'));
    if (rules.highOpen.enabled && o.priority === 'high') reasons.push(R('highOpen'));
    if (rules.overdue.enabled && /^\d{4}-\d{2}-\d{2}$/.test(o.dueAt || '') && o.dueAt < today) reasons.push(R('overdue', ` — 완료예정일 ${o.dueAt}`));
    if (rules.longOpen.enabled && age != null && age >= rules.longOpen.days) reasons.push(R('longOpen', ` — 발견 후 ${age}일(기준 ${rules.longOpen.days}일)`));
    if (rules.recurSuspect.enabled && c === '개선완료 후 재발 의심') reasons.push(R('recurSuspect'));
    else if (rules.repeat.enabled && c && !['최초 발견', '동일 항목 중복등록', '비교정보 부족'].includes(c)) reasons.push(R('repeat', ` — ${c}`));
    if (sw.length && sw.some((w) => `${o.category} ${o.name}`.includes(w))) reasons.push(R('season', ` — ${sw.filter((w) => `${o.category} ${o.name}`.includes(w)).join('·')}`));
    const inc = incOf(o); if (inc.length) reasons.push(R('similarIncident', ` — ${inc[0].data.accidentType} ${inc.length}건`));
    const imp = o.improveId ? imps.get(o.improveId) : null;
    if (rules.raPending.enabled && imp?.risk?.method && riskEffect(imp.risk, calcRow)?.label === '개선 후 점수 미입력') reasons.push(R('raPending'));
    return { ...occOut(o), age, recurClass: c || '', reasons, score: reasons.reduce((a, r) => a + r.points, 0), incidents: inc.slice(0, 3).map((r) => ({ id: r.id, code: r.code, title: r.data.title, type: r.data.accidentType, date: incDate(r), link: recPath(r) })) };
  }).sort((a, b) => b.score - a.score || (b.age || 0) - (a.age || 0));
  const lastIns = new Map(); for (const x of ins) if (x.site && (!lastIns.get(Number(x.site)) || x.date > lastIns.get(Number(x.site)))) lastIns.set(Number(x.site), x.date);
  const insCount = new Map(); for (const x of ins) if (x.site) insCount.set(Number(x.site), (insCount.get(Number(x.site)) || 0) + 1);
  const item = (o) => ({ ...o, band: prioBand(o.score, rules), due: prioDue(prioBand(o.score, rules), today, rules) });

  // 오늘 우선 확인할 현장: 점수 = 상위 3개 미완료 점수 합 + 사업장 규칙(경과일·같은 설비 반복)
  const todayList = sites.map((s) => {
    const mine = open.filter((o) => Number(o.site) === s.id); const top = mine.slice(0, 3); const reasons = [];
    const last = lastIns.get(s.id) || ''; const gap = last ? daysBetween(last, today) : null; const n = insCount.get(s.id) || 0;
    if (rules.stale.enabled && (!last || gap >= rules.stale.days)) reasons.push(R('stale', last ? ` — 마지막 점검 ${last}(${gap}일 전)` : ' — 점검 기록 없음'));
    if (rules.sameEquip.enabled) {
      const by = new Map(); for (const o of mine) { const k = o.equipId || (o.equipment ? `t:${o.equipment}` : ''); if (k) by.set(k, [...(by.get(k) || []), o]); }
      for (const [, list] of by) if (list.length >= rules.sameEquip.min) reasons.push(R('sameEquip', ` — ${list[0].equipName || list[0].equipment} ${list.length}건`));
    }
    const ruleCount = {}; for (const o of mine) for (const r of o.reasons) ruleCount[r.rule] = (ruleCount[r.rule] || 0) + 1;
    const score = top.reduce((a, o) => a + o.score, 0) + reasons.reduce((a, r) => a + r.points, 0);
    const uncertain = !n ? '점검 기록이 없습니다 — 위험요인이 없다는 뜻이 아니며, 현장 확인이 필요합니다.' : n < MIN_INSPECTIONS ? `점검 기록 ${n}건 — 추천 근거가 적어 불확실합니다.` : '';
    return { kind: 'site', target: s.data.name, site: s.id, task: '현장 확인(미완료 위험요인·기한 확인)', score, band: prioBand(score, rules), due: prioDue(prioBand(score, rules), today, rules), uncertain,
      reasons: [...reasons, ...Object.entries(ruleCount).map(([k, c]) => ({ rule: k, label: `${PRIO_RULES_DEFAULT[k].label} ${c}건`, points: null }))],
      formula: `상위 미완료 3건 점수 합 ${top.reduce((a, o) => a + o.score, 0)} + 사업장 규칙 ${reasons.reduce((a, r) => a + r.points, 0)}`,
      evidence: top.map((o) => ({ label: `${o.name || o.category} (${o.date || '날짜 없음'}, ${o.score}점)`, link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}`, thumb: o.thumb })),
      incidents: [...new Map(top.flatMap((o) => o.incidents).map((x) => [x.id, x])).values()].slice(0, 3),
      checks: ['상위 위험요인이 현재도 남아 있는지 현장에서 확인', '미완료 항목의 담당자·완료예정일 확인', ...(uncertain ? ['점검 기록이 부족하므로 현장점검 일정 확인'] : [])],
      link: `/inspect/perf?unit=site&site=${s.id}`, openCount: mine.length, inspections: n, lastInspection: last };
  }).sort((a, b) => b.score - a.score);

  // 이번 주 중점 점검설비: 연결된 미완료 점수 + 다음 점검일 도래(7일 이내·지남) + 같은 설비 반복
  const eqs = (await docs(EQ)).filter((e) => canSeeSite(u, e.site) && (!site || Number(e.site) === Number(site)));
  const equipList = eqs.map((e) => {
    const mine = open.filter((o) => o.equipId === e.id); const reasons = [];
    const last = ins.filter((x) => (e.linkedIns || []).includes(x.id)).map((x) => x.date).sort().pop() || ''; const nc = nextCheck(last, e.cycleDays);
    if (nc && daysBetween(today, nc) <= 7) reasons.push({ rule: 'cycle', label: `점검주기 도래 — 다음 점검일 ${nc}`, points: rules.stale.points });
    if (rules.stale.enabled && !last) reasons.push(R('stale', ' — 연결된 점검 기록 없음'));
    if (rules.sameEquip.enabled && mine.length >= rules.sameEquip.min) reasons.push(R('sameEquip', ` — ${mine.length}건`));
    const score = mine.slice(0, 3).reduce((a, o) => a + o.score, 0) + reasons.reduce((a, r) => a + r.points, 0);
    return { kind: 'equip', target: `${e.no} ${e.name}`, site: e.site, siteName: siteName(e.site), task: '설비 중점 점검', score, band: prioBand(score, rules), due: prioDue(prioBand(score, rules), today, rules),
      uncertain: !last ? '연결된 점검 기록이 없어 근거가 부족합니다.' : '', reasons: [...reasons, ...(mine.length ? [{ rule: 'open', label: `미완료 위험요인 ${mine.length}건(상위 3건 점수 반영)`, points: null }] : [])],
      evidence: mine.slice(0, 3).map((o) => ({ label: `${o.name || o.category} (${o.date})`, link: `/inspect/${o.insId}`, thumb: o.thumb })), incidents: [], checks: ['설비 방호장치·외관 상태 현장 확인(사진만으로 정상 작동을 판단하지 않음)', '미완료 개선사항 진행 확인'],
      link: `/inspect/equip/${e.id}`, nextCheck: nc };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);

  // 반복·재발 묶음 → 이번 달 특별점검 추천, 반복 발견 목록
  const repeatList = groups.filter((g) => g.repeat > 0).map((g) => {
    const reasons = []; if (g.recur && rules.recurSuspect.enabled) reasons.push(R('recurSuspect', ` ${g.recur}건`)); if (rules.repeat.enabled) reasons.push(R('repeat', ` ${g.repeat}건`));
    const score = reasons.reduce((a, r) => a + r.points, 0);
    return { kind: 'recur', target: g.title, site: g.site, siteName: g.siteName, task: g.recur ? '특별점검(재발 의심 원인 확인)' : '반복 원인 확인', score, band: prioBand(score, rules), due: prioDue(prioBand(score, rules), today, rules), uncertain: '',
      reasons, evidence: g.items.slice(-3).map((o) => ({ label: `${o.cls} (${o.date || '날짜 없음'})`, link: `/inspect/${o.insId}`, thumb: `/api/inspect/photos/${o.photoId}/image?kind=thumb` })), incidents: [],
      checks: ['이전 개선조치가 근본 원인을 다뤘는지 확인', '같은 설비·작업의 다른 위치 확인'], link: `/inspect/recur/${g.id}`, recur: g.recur, repeat: g.repeat, lastAt: g.lastAt };
  }).sort((a, b) => b.score - a.score);
  const special = [...repeatList.filter((x) => x.recur > 0),
    ...laws.map((r) => ({ kind: 'law', target: r.data.title, task: '법령 변경 확인(당사 적용 여부는 담당자 판단)', score: rules.lawChange.points, band: prioBand(rules.lawChange.points, rules), due: r.data.effectiveAt > today ? r.data.effectiveAt : prioDue('보통', today, rules),
      reasons: [R('lawChange', ` — 시행일 ${r.data.effectiveAt}`)], evidence: [{ label: `${r.code} ${r.data.title}`, link: recPath(r) }], incidents: [], uncertain: '', checks: ['해당 조문·시행일 원문 확인', '관련 점검표·작업절차 반영 필요 여부'], link: recPath(r) }))];
  // 유사사고 관련 확인사항: 사고 → 같은 위험 분류의 미완료 발견
  const incidentList = incidents.map((r) => {
    const rel = open.filter((o) => o.incidents.some((x) => x.id === r.id));
    return { kind: 'incident', target: `${r.data.accidentType} — ${r.data.title}`, task: '유사 위험요인 현장 확인', score: rel.length ? rules.similarIncident.points * Math.min(rel.length, 3) : 0, band: prioBand(rel.length ? rules.similarIncident.points * Math.min(rel.length, 3) : 0, rules),
      due: prioDue(prioBand(rules.similarIncident.points * Math.min(rel.length, 3), rules), today, rules), uncertain: rel.length ? '' : '같은 위험 분류의 미완료 발견이 없습니다(점검되지 않은 곳일 수 있음).',
      reasons: [R('similarIncident', ` — 발생 ${incDate(r)}, ${(r.data.industries || []).join('·') || '업종 미기재'}`)], incidents: [{ id: r.id, code: r.code, title: r.data.title, type: r.data.accidentType, date: incDate(r), link: recPath(r) }],
      evidence: rel.slice(0, 3).map((o) => ({ label: `${o.siteName} ${o.name || o.category}`, link: `/inspect/${o.insId}`, thumb: o.thumb })), checks: ['사고 원인은 공식 조사 결과 기준으로 확인(조사 중이면 단정하지 않음)', '당사 유사 공정·설비 여부 확인'], link: recPath(r), related: rel.length };
  }).sort((a, b) => b.related - a.related);
  // 추가 교육이 필요한 분야: 위험 분류별 미완료·반복·유사사고 수(교육 검토 후보)
  const byCat = new Map(); for (const o of open) { const c = byCat.get(o.category) || { open: 0, repeat: 0, inc: 0 }; c.open += 1; if (o.reasons.some((r) => ['repeat', 'recurSuspect'].includes(r.rule))) c.repeat += 1; if (o.incidents.length) c.inc += 1; byCat.set(o.category, c); }
  const eduList = [...byCat.entries()].map(([cat, c]) => ({ kind: 'edu', target: cat || '(분류 없음)', task: '교육 주제 검토(교육 필요 여부는 담당자 판단)', score: c.open + c.repeat * 2 + c.inc * 2, band: '', due: '',
    reasons: [{ rule: 'edu', label: `미완료 ${c.open}건 · 반복 ${c.repeat}건 · 유사사고 연결 ${c.inc}건`, points: null }], formula: '미완료 + 반복×2 + 유사사고 연결×2', evidence: [], incidents: [], uncertain: '', checks: ['교육 대상·시간 기준은 법령 원문 확인'], link: '/ppt/topics' }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 10);
  const views = {
    today: todayList, equip: equipList.slice(0, 20), special: special.slice(0, 20), longOpen: open.filter((o) => rules.longOpen.enabled && o.age != null && o.age >= rules.longOpen.days).sort((a, b) => b.age - a.age).slice(0, 30).map(item),
    repeat: repeatList.slice(0, 20), incident: incidentList.slice(0, 20), edu: eduList,
  };
  return { today, rules, views, open, counts: { open: open.length, sites: sites.length, inspections: ins.length, incidents: incidents.length, laws: laws.length }, sites };
}

// ───────── 7.5-P 현장점검 비서 ─────────
const turnStats = (stats) => stats.map((s) => ({ label: s.label, value: s.value, text: s.text || String(s.value) }));
async function answer(u, p) {
  const sites = visibleSites(u);
  const all = await occurrences(u, { site: p.site || undefined });
  const occMap = new Map(all.map((o) => [o.key, o]));
  const { cls, groups } = await recurClassMap(u, occMap);
  const rows = all.filter((o) => matchAsk(o, p));
  const today = kstToday();
  const open = rows.filter((o) => !o.doneAt && o.state !== '해당 없음'); const done = rows.filter((o) => o.doneAt);
  const req = rows.filter((o) => (o.improveId || o.taskId) && o.state !== '해당 없음');
  const overdue = open.filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.dueAt || '') && o.dueAt < today);
  const rep = rows.filter((o) => { const c = cls.get(o.key); return c && !['최초 발견', '동일 항목 중복등록', '비교정보 부족'].includes(c); });
  const rate = frac(req.filter((o) => o.doneAt).length, req.length);
  const scopeTxt = `${p.siteName || (isSiteUser(u) ? '배정된 사업장' : '볼 수 있는 모든 사업장')}${p.industry ? ` · ${p.industry}` : ''}${p.topic ? ` · ${p.topic.label}` : ''}${p.equipWord ? ` · ${p.equipWord}` : ''}`;
  const stats = [
    { label: '조건에 맞는 위험요인', value: rows.length }, { label: '미완료(개선요청 전 포함)', value: open.length }, { label: '개선완료(승인)', value: done.length },
    { label: '기한 초과', value: overdue.length }, { label: '반복 지적(담당자 연결 묶음)', value: rep.length },
    { label: '개선완료율', value: rate.value, text: rate.text, formula: '개선완료 ÷ 개선요청' },
  ];
  let list = rows; let core = []; const followups = []; const evidence = []; const needsCheck = []; let bySite = null; let extra = {};
  const lim = p.limit || 20;
  const sentenceBase = `${p.period.label}, ${scopeTxt} 범위에서`;
  switch (p.intent) {
    case 'open': list = open; core.push(`${sentenceBase} 아직 개선이 확인(승인)되지 않은 위험요인은 ${open.length}건입니다${overdue.length ? `(그중 기한 초과 ${overdue.length}건)` : ''}.`); break;
    case 'overdue': list = overdue; core.push(`${sentenceBase} 완료예정일이 지난 미완료 항목은 ${overdue.length}건입니다.`); bySite = true; break;
    case 'repeat': list = rep; core.push(`${sentenceBase} 담당자가 같은 지적사항으로 연결한 반복 지적은 ${rep.length}건입니다.`);
      if (!rep.length) needsCheck.push('반복 여부는 담당자가 [반복 위험요인] 화면에서 연결해야 집계됩니다. 연결 전 후보는 그 화면에서 확인하세요.');
      followups.push({ label: '반복 위험요인 화면', link: '/inspect/recur' }); break;
    case 'compare': {
      const imps = (await docs(IMP)).filter((x) => occMap.has(`${x.photoId}:${x.hid}`) && rows.some((o) => o.key === `${x.photoId}:${x.hid}`));
      extra.improves = imps.slice(0, lim).map((x) => ({ id: x.id, state: x.state, link: `/inspect/improve/${x.id}`, label: `${occMap.get(`${x.photoId}:${x.hid}`)?.name || '위험요인'} — ${x.state}`, after: (x.after || []).length }));
      core.push(`${sentenceBase} 개선 전후 검토가 만들어진 항목은 ${imps.length}건입니다. 사진 비교는 각 검토 화면에서 확인하고, AI 비교는 그 화면에서 동의 후 실행합니다.`);
      if (!imps.length) needsCheck.push('조건에 맞는 개선 전후 검토가 없습니다. 위험요인 화면에서 [개선 전후 검토]를 만들어야 비교할 수 있습니다.');
      list = rows.filter((o) => o.improveId); break;
    }
    case 'recommend': {
      const pr = await priorityData(u, { site: p.site || undefined });
      const nm = Number(addDaysYmd(`${today.slice(0, 7)}-01`, 32).slice(5, 7)); const sw = seasonWords(pr.rules, nm);
      extra.recommend = { sites: pr.views.today.slice(0, 5).map((x) => ({ target: x.target, score: x.score, band: x.band, uncertain: x.uncertain, link: x.link })), edu: pr.views.edu.slice(0, 5).map((x) => ({ target: x.target, reason: x.reasons[0]?.label })), season: sw, month: nm };
      core.push(`관리 우선순위 규칙으로 계산한 상위 현장과 위험 분류를 보여드립니다(사고 발생확률 예측 아님).${sw.length ? ` ${nm}월 계절 낱말(관리자 설정): ${sw.join('·')}.` : ''}`);
      followups.push({ label: '사고예방 우선순위 화면(근거·규칙 보기)', link: '/inspect/priority' }); list = pr.open.filter((o) => rows.some((r) => r.key === o.key)); break;
    }
    case 'checklist': core.push(`맞춤 점검표 화면에서 조건(${p.industry || '업종'}·유형 '특별 안전점검')을 확인한 뒤 프로그램 생성으로 만듭니다. 이 답변에서 점검표를 자동 저장하지 않습니다.`);
      followups.push({ label: '맞춤 점검표 만들기', link: `/inspect/checklists?new=1&ctype=${encodeURIComponent('특별 안전점검')}${p.site ? `&site=${p.site}` : ''}` }); break;
    case 'edu': { const withAfter = (await docs(IMP)).filter((x) => rows.some((o) => o.key === `${x.photoId}:${x.hid}`) && (x.after || []).length && x.approval && !x.revoked);
      extra.improves = withAfter.slice(0, lim).map((x) => ({ id: x.id, state: x.state, link: `/inspect/improve/${x.id}`, label: occMap.get(`${x.photoId}:${x.hid}`)?.name || '위험요인', after: (x.after || []).length }));
      core.push(`${sentenceBase} 개선 후 사진이 있고 승인된 사례는 ${withAfter.length}건입니다. 교육자료는 교육 PPT 만들기에서 사례를 골라 만들며(사진 공개 범위 확인), 자동 생성하지 않습니다.`);
      followups.push({ label: '교육 PPT 만들기', link: '/ppt/new' }); list = []; break; }
    case 'best': { const appr = (await docs(IMP)).filter((x) => rows.some((o) => o.key === `${x.photoId}:${x.hid}`) && x.approval && !x.revoked);
      const gc = allRecords({ type: 'goodcase' }).filter((r) => !r.deletedAt && canSee(u, r) && r.data.status === '확정 우수사례');
      extra.improves = appr.slice(0, lim).map((x) => ({ id: x.id, state: x.state, link: `/inspect/improve/${x.id}`, label: occMap.get(`${x.photoId}:${x.hid}`)?.name || '위험요인', after: (x.after || []).length }));
      extra.goodcases = gc.slice(0, lim).map((r) => ({ id: r.id, code: r.code, title: r.data.title, link: recPath(r) }));
      core.push(`${sentenceBase} 승인된 개선사례 ${appr.length}건, 담당자가 확정한 양호사례 ${gc.length}건이 있습니다. 우수사례 선정은 담당자가 합니다(자동 선정하지 않음).`); list = []; break; }
    case 'report': core.push(`${sentenceBase} 집계는 아래 수치와 같습니다. 경영진 업무보고는 보고서 화면에서 만들며, 이 수치를 그대로 옮기고 추정치는 넣지 않습니다.`);
      followups.push({ label: '경영진 업무보고 만들기', link: '/execreport/new' }, { label: '사업장별 성과분석', link: '/inspect/perf' }); list = []; break;
    case 'stats': core.push(`${sentenceBase} 위험요인 ${rows.length}건, 개선완료율 ${rate.text}입니다.`); followups.push({ label: '사업장별 성과분석', link: '/inspect/perf' }); break;
    default: core.push(`${sentenceBase} 등록된 위험요인은 ${rows.length}건입니다(미완료 ${open.length}건, 개선완료 ${done.length}건).`);
  }
  if (p.bySite || bySite) {
    const m = new Map(); for (const o of list) { const k = o.siteName || '(사업장 미지정)'; m.set(k, (m.get(k) || 0) + 1); }
    extra.bySite = [...m.entries()].map(([k, n]) => ({ site: k, n })).sort((a, b) => b.n - a.n);
  }
  const items = list.slice(0, lim).map((o) => ({ ...occOut(o), recurClass: cls.get(o.key) || '', link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}` }));
  const photos = items.slice(0, 8).map((o) => ({ thumb: o.thumb, label: `${o.name || o.category} · ${o.date}`, link: o.link }));
  const tasks = [...new Map(list.filter((o) => o.taskId).map((o) => [o.taskId, o])).values()].slice(0, 10).map((o) => { const t = getRecord(o.taskId); return t ? { code: t.code, title: t.data.title, status: t.data.status || '', link: recPath(t) } : null; }).filter(Boolean);
  for (const g of groups.filter((g) => g.items.some((it) => rows.some((r) => r.key === it.key))).slice(0, 5)) evidence.push({ label: `반복 묶음: ${g.title}`, link: `/inspect/recur/${g.id}` });
  if (open.length && !followups.some((f) => f.link === '/inspect/priority')) followups.push({ label: '우선순위·근거 보기', link: '/inspect/priority' });
  if (overdue.length) followups.push({ label: '개선조치 현황(기한 확인)', link: '/inspect/actions' });
  if (p.period.defaulted) needsCheck.push('기간을 말하지 않아 최근 1년으로 조회했습니다.');
  if (p.siteName === '' && p.industry && !rows.length) needsCheck.push(`'${p.industry}' 업종으로 기록된 점검이 없거나 볼 수 없습니다.`);
  if (!rows.length && !['checklist', 'report'].includes(p.intent)) needsCheck.push('조건에 맞는 점검 기록이 없습니다. 기록이 없다는 것이 위험요인이 없다는 뜻은 아닙니다.');
  needsCheck.push('수치는 서버가 등록 기록을 집계한 값입니다. 현장 상태·조치 완료 여부는 담당자가 확인합니다.');
  return {
    core, stats, items, photos, tasks, evidence, followups, needsCheck, extra, total: list.length,
    period: { label: p.period.label, from: p.period.from, to: p.period.to },
    scope: { text: scopeTxt, sites: p.site ? [p.siteName] : sites.map((s) => s.data.name), sources: ['현장점검 위험요인(볼 수 있는 점검)', '개선 전후 검토', '반복 위험요인 묶음', '업무'], excluded: '접근 권한이 없는 사업장·회원의 자료는 조회·집계하지 않았습니다.' },
    interpretation: { intent: ASK_INTENTS[p.intent], site: p.siteName, industry: p.industry, topic: p.topic?.label || '', equip: p.equipWord, inherited: p.inherited, how: '규칙(낱말) 기반 해석 — AI 미사용' },
  };
}

export function registerImprove4Routes(app, { wrap }) {
  const admin = (req) => { if (req.user?.role !== 'admin') throw err(403, '관리자만 바꿀 수 있습니다.'); };
  const writer = (req) => { if (req.user?.role === 'viewer') throw err(403, '조회 전용 사용자는 사용할 수 없습니다.'); };

  app.get('/api/imp4/meta', wrap(async (req, res) => {
    const s4 = settings4();
    res.json({ periods: PERF_PERIODS, units: PERF_UNITS, metrics: PERF_METRICS, scoreItems: SCORE_ITEMS, weights: weightsNow(), weightsAt: s4.weightsAt || '', weightsBy: userName(s4.weightsBy),
      rules: rulesNow(), ruleKeys: PRIO_RULE_KEYS, ruleDefaults: PRIO_RULES_DEFAULT, rulesAt: s4.rulesAt || '', rulesBy: userName(s4.rulesBy), rulesHistory: (s4.rulesHistory || []).slice(-10).map((h) => ({ ...h, by: userName(h.by) })),
      views: PRIO_VIEWS, examples: ASK_EXAMPLES, admin: req.user?.role === 'admin', staff: isStaff(req.user), canAi: req.user?.role !== 'viewer', aiEnabled: !!inspectSettings().aiEnabled, perfNotice: PERF_NOTICE, prioNotice: PRIO_NOTICE, minInspections: MIN_INSPECTIONS,
      sites: visibleSites(req.user).map((r) => ({ id: r.id, name: r.data.name, industry: r.data.industry || '' })) });
  }));

  // ═════════ 7.5-J 성과분석 ═════════
  async function perf(req) {
    const q = req.query; const today = kstToday();
    const range = periodRange(q.period || '3m', today, q.from, q.to); if (range.error) throw err(400, range.error);
    const unit = PERF_UNITS.some((x) => x.k === q.unit) ? q.unit : 'site';
    const site = q.site ? Number(q.site) : null; if (site && !canSeeSite(req.user, site)) throw err(404, '사업장을 찾을 수 없습니다.');
    const d = await perfData(req.user, { range, site }); d.sites = visibleSites(req.user).filter((r) => !site || r.id === site);
    const cur = summarize(d, unit, d.inR); const prev = summarize(d, unit, d.inP);
    const w = weightsNow();
    const groups = cur.list.map((g) => ({ ...strip(g), score: compositeScore(g, w) })).sort((a, b) => (b.hazards - a.hazards) || String(a.label).localeCompare(String(b.label)));
    // 그래프용(분석 단위와 별개로 고정 축)
    const bySite = unit === 'site' ? groups : summarize(d, 'site', d.inR).list.map(strip);
    const monthly = summarize(d, 'month', d.inR).list.filter((x) => x.key !== '-').map((x) => ({ label: x.key.slice(2), full: x.label, hazards: x.hazards, done: x.done })).sort((a, b) => a.full.localeCompare(b.full));
    const byCat = summarize(d, 'category', d.inR).list.map((x) => ({ label: x.label, n: x.hazards })).sort((a, b) => b.n - a.n);
    const byProc = new Map(); for (const o of cur.occs) { const k = o.process || '(공정 미입력)'; const m = byProc.get(k) || new Map(); m.set(o.category, (m.get(o.category) || 0) + 1); byProc.set(k, m); }
    const procTop = [...byProc.entries()].map(([proc, m]) => ({ process: proc, top: [...m.entries()].map(([c, n]) => ({ category: c, n })).sort((a, b) => b.n - a.n).slice(0, 3), total: [...m.values()].reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total).slice(0, 10);
    const change = ['inspections', 'hazards', 'major', 'requested', 'done', 'open', 'overdue', 'repeat', 'recurSuspect', 'nearmiss'].map((k) => ({ k, label: PERF_METRICS.find((m) => m.k === k).label, cur: cur.total[k], prev: prev.total[k], diff: cur.total[k] - prev.total[k] }))
      .concat(['doneRate', 'onTimeRate'].map((k) => ({ k, label: PERF_METRICS.find((m) => m.k === k).label, cur: cur.total[k].text, prev: prev.total[k].text, diff: cur.total[k].value != null && prev.total[k].value != null ? Math.round((cur.total[k].value - prev.total[k].value) * 10) / 10 : null })));
    return { range, unit, unitLabel: PERF_UNITS.find((x) => x.k === unit).label, groups, total: { ...strip(cur.total), score: compositeScore(cur.total, w) }, prevTotal: strip(prev.total), change,
      charts: { doneRateBySite: bySite.map((g) => ({ label: g.label, rate: g.doneRate, status: g.status })), monthly, byCategory: byCat, overdueBySite: bySite.filter((g) => g.overdue).map((g) => ({ label: g.label, n: g.overdue, open: g.open })),
        repeatBySite: bySite.filter((g) => g.repeat || g.recurSuspect).map((g) => ({ label: g.label, repeat: g.repeat, recur: g.recurSuspect })), procTop, daysDist: daysDistribution(cur.total.days), daysN: cur.total.daysN },
      weightsSet: SCORE_ITEMS.some((s) => (w[s.k] || 0) > 0), notice: PERF_NOTICE, noInspectionUnit: UNIT_NO_INSPECTION.has(unit) };
  }
  app.get('/api/imp4/perf', wrap(async (req, res) => { res.json(await perf(req)); }));
  app.get('/api/imp4/perf/export', wrap(async (req, res) => {
    const r = await perf(req); const ExcelJS = lazy('exceljs'); const wb = new ExcelJS.Workbook(); wb.creator = 'Safety Intelligence';
    const ws = wb.addWorksheet('성과분석');
    ws.addRow([`사업장별 안전관리 성과분석 — ${r.unitLabel}`]); ws.addRow([`기간 ${r.range.from} ~ ${r.range.to} (${r.range.label}) · 이전 기간 ${r.range.prevFrom} ~ ${r.range.prevTo}`]); ws.addRow([r.notice]); ws.addRow([]);
    const cols = PERF_METRICS.map((m) => m.k);
    ws.addRow(['구분', '자료 상태', ...PERF_METRICS.map((m) => m.label), '종합점수(관리자 설정)']).font = { bold: true };
    const val = (g, k) => (g[k] && typeof g[k] === 'object' ? g[k].text : g[k] == null ? '해당 없음' : g[k]);
    for (const g of [...r.groups, { label: '합계', status: '', ...r.total }]) ws.addRow([g.label, g.status, ...cols.map((k) => val(g, k)), g.score?.value ?? (g.score?.reason || '')]);
    ws.addRow([]); ws.addRow(['계산식']).font = { bold: true }; for (const m of PERF_METRICS) ws.addRow([m.label, m.formula]);
    ws.columns.forEach((c, i) => { c.width = i === 0 ? 26 : 14; });
    attach(res, xlsxType, `성과분석_${r.range.from}_${r.range.to}.xlsx`); res.send(Buffer.from(await wb.xlsx.writeBuffer()));
  }));
  app.put('/api/imp4/weights', wrap(async (req, res) => {
    admin(req); const v = validateWeights(req.body?.weights); if (v.error) throw err(400, v.error);
    await setSettings({ improve4: { ...settings4(), weights: v.weights, weightsAt: now(), weightsBy: req.user.uid } }); res.json({ weights: v.weights });
  }));

  // ═════════ 7.5-L 우선순위 ═════════
  app.get('/api/imp4/priority', wrap(async (req, res) => {
    const site = req.query.site ? Number(req.query.site) : null; if (site && !canSeeSite(req.user, site)) throw err(404, '사업장을 찾을 수 없습니다.');
    const d = await priorityData(req.user, { site });
    res.json({ today: d.today, views: d.views, counts: d.counts, rules: d.rules, notice: PRIO_NOTICE,
      formula: '항목 점수 = 해당하는 규칙 점수의 합. 현장 점수 = 상위 미완료 3건 점수 합 + 사업장 규칙(최근 점검 경과·같은 설비 반복). 구간·권장 처리기한은 관리자 설정.' });
  }));
  app.put('/api/imp4/rules', wrap(async (req, res) => {
    admin(req); const v = validateRules(req.body?.rules); if (v.error) throw err(400, v.error);
    const note = str(req.body?.note, 200); if (!note) throw err(400, '변경 사유를 적어 주세요(기준 변경 이력에 남습니다).');
    const s4 = settings4();
    await setSettings({ improve4: { ...s4, rules: v.rules, rulesAt: now(), rulesBy: req.user.uid, rulesHistory: [...(s4.rulesHistory || []), { at: now(), by: req.user.uid, note }].slice(-30) } });
    res.json({ rules: mergeRules(v.rules) });
  }));
  app.delete('/api/imp4/rules', wrap(async (req, res) => {
    admin(req); const s4 = settings4();
    await setSettings({ improve4: { ...s4, rules: null, rulesAt: now(), rulesBy: req.user.uid, rulesHistory: [...(s4.rulesHistory || []), { at: now(), by: req.user.uid, note: '기본 규칙으로 되돌림' }].slice(-30) } });
    res.json({ rules: rulesNow() });
  }));

  // ═════════ 7.5-P 현장점검 비서 ═════════
  app.post('/api/imp4/ask', wrap(async (req, res) => { // 조회 전용 사용자도 질문 가능(자기 대화 기록만 저장)
    const q = str(req.body?.question, 300); if (q.length < 2) throw err(400, '질문을 입력해 주세요.');
    const uid = req.user.uid; let conv = null; let convId = req.body?.convId ? String(req.body.convId) : '';
    if (convId) { const s = await CHAT(uid).doc(convId).get(); if (!s.exists) throw err(404, '대화를 찾을 수 없습니다.'); conv = s.data(); }
    const sites = visibleSites(req.user).map((r) => ({ id: r.id, name: r.data.name }));
    const prevP = conv?.turns?.length ? conv.turns[conv.turns.length - 1].parsed : null;
    // 이어받은 사업장이 지금 볼 수 없는 곳이면 버린다
    if (prevP?.site && !sites.some((s) => s.id === Number(prevP.site))) { prevP.site = null; prevP.siteName = ''; }
    const p = parseAsk(q, kstToday(), { sites, prev: prevP });
    const a = await answer(req.user, p);
    const turn = { q, at: now(), parsed: { ...p, topic: p.topic ? { label: p.topic.label, words: p.topic.words, cats: p.topic.cats } : null }, core: a.core, stats: turnStats(a.stats), period: a.period, scope: a.scope.text, total: a.total };
    if (!conv) { convId = crypto.randomBytes(8).toString('hex'); conv = { title: q.slice(0, 60), turns: [], createdAt: now() }; }
    conv.turns = [...(conv.turns || []), turn].slice(-30); conv.updatedAt = now();
    await CHAT(uid).doc(convId).set(conv);
    await saveHistory(uid, { question: q, domain: 'inspect', hits: a.total, refs: [], convId });
    res.json({ convId, turnIndex: conv.turns.length - 1, ...a });
  }));
  app.post('/api/imp4/ask/ai', wrap(async (req, res) => {
    writer(req);
    if (!inspectSettings().aiEnabled) throw err(403, 'AI 사용이 꺼져 있습니다(관리자 설정). 서버 집계 답변은 그대로 볼 수 있습니다.');
    if (req.body?.consent !== true) throw err(400, '외부 AI로 질문과 집계 수치(사업장명·사진 제외)를 보내는 데 동의해 주세요.');
    const uid = req.user.uid; const ref = CHAT(uid).doc(String(req.body?.convId || '-')); const s = await ref.get(); if (!s.exists) throw err(404, '대화를 찾을 수 없습니다.');
    const conv = s.data(); const i = Number(req.body?.turnIndex); const t = conv.turns?.[i]; if (!t) throw err(404, '답변을 찾을 수 없습니다.');
    if (t.ai) return res.json({ ai: t.ai, reused: true });
    const lines = t.stats.map((x) => `${x.label}: ${x.text}`);
    const allowed = new Set(); for (const x of t.stats) { for (const n of String(x.text).match(/\d+(?:\.\d+)?/g) || []) allowed.add(n); }
    for (const n of `${t.period.from} ${t.period.to}`.match(/\d+/g) || []) { allowed.add(n); allowed.add(String(Number(n))); }
    const neutral = (v) => String(v).replace(/[<>]/g, ' ');
    const input = `<질문>${neutral(t.q).replace(/[가-힣A-Za-z0-9]*사업장[가-힣A-Za-z0-9]*/g, '(사업장)')}</질문>\n<집계 기간="${t.period.from}~${t.period.to}">\n${lines.join('\n')}\n</집계>`;
    let reserved = false; const beforeCall = async () => { const why = await reserveInspect(uid); if (why) throw err(429, why); reserved = true; };
    let r;
    try { r = await aiJson({ kind: 'inspect', system: ASK_AI_SYSTEM, input, schema: ASK_AI_SCHEMA, beforeCall }); }
    catch (e) { if (reserved && e.notSent) await releaseInspect(uid).catch(() => {}); throw e; }
    await noteInspect({ cached: !!r.cached, bytes: 0, feature: 'assistant' });
    const v = checkAiNumbers(r.data?.sentences, allowed);
    const ai = { sentences: v.kept, dropped: v.dropped.length, at: now(), promptVer: ASK_PROMPT_VER, source: testEnv() ? 'AI 요약(모의시험 응답)' : `AI 요약(${r.model || '모델 미기록'})`,
      notice: 'AI 요약 초안입니다. 서버 집계에 없는 숫자가 든 문장은 표시하지 않았습니다. 판단·확정은 담당자가 합니다.' };
    conv.turns[i] = { ...t, ai }; await ref.set(conv);
    res.json({ ai });
  }));
  app.get('/api/imp4/chats', wrap(async (req, res) => {
    const snap = await CHAT(req.user.uid).orderBy('updatedAt', 'desc').limit(30).get().catch(() => ({ docs: [] }));
    res.json({ chats: snap.docs.map((d) => ({ id: d.id, title: d.data().title, turns: (d.data().turns || []).length, updatedAt: d.data().updatedAt })) });
  }));
  app.get('/api/imp4/chats/:id', wrap(async (req, res) => {
    const s = await CHAT(req.user.uid).doc(String(req.params.id)).get(); if (!s.exists) throw err(404, '대화를 찾을 수 없습니다.');
    res.json({ chat: { id: s.id, ...s.data() } });
  }));
  app.delete('/api/imp4/chats/:id', wrap(async (req, res) => {
    const ref = CHAT(req.user.uid).doc(String(req.params.id)); const s = await ref.get(); if (!s.exists) throw err(404, '대화를 찾을 수 없습니다.');
    await ref.delete(); res.json({ ok: true });
  }));
}

// 8단계 종합상황실·목표관리용: 기간 안 현장점검·개선 집계(사업장 단위). 성과분석(/api/imp4/perf)과 같은 계산.
// any: 볼 수 있는 점검이 하나라도 있는지(없으면 '자료 없음' — 0건 실적으로 보지 않음)
export async function inspectSummary(u, { from, to, site = null }) {
  const range = { from, to, prevFrom: from, prevTo: to };
  const d = await perfData(u, { range, site: site ? Number(site) : null });
  d.sites = visibleSites(u).filter((r) => !site || r.id === Number(site));
  const cur = summarize(d, 'site', d.inR);
  return { any: d.insRows.length > 0, total: strip(cur.total), sites: cur.list.map(strip), notice: PERF_NOTICE };
}
