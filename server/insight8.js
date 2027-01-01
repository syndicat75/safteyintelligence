// 8단계 5차 API — 8-N 안전보건 인사이트 · 8-O 대화형 데이터 분석 · 8-P 개인별 맞춤 상황실 · 8-Q 대형 모니터.
// - 모두 규칙 기반(AI 호출·회사자료 외부 전송 없음). 사용자가 볼 수 있는 자료만(canSee·사업장 범위) 쓰고, 집계에도 다른 사업장 자료를 넣지 않는다.
// - 저장: cc8_insights(인사이트 확인상태 — 범위별 문서), cc8_prefs(개인 화면 설정 — 본인 uid 문서). 서버 전용(보안 규칙 기본 거부), 백업 포함.
// - 8-O는 정해 둔 조회(shared/ask8.js) 12종만 실행하고 읽기 전용이다. 8-Q 공개 모드는 서버 응답에서 개인정보·내부정보를 뺀다.
import { allRecords, getRecord, getSettings, stateStamp, now } from './store.js';
import { fdb } from './firebase.js';
import { occurrences, recurClassMap, visibleInspections, userName, siteName, canSeeSite } from './improve3.js';
import { canSee, isSiteUser, scopeOf } from './access.js';
import { resolveSites, visibleBase, calcCached, inspectSummaryC, priorityDataC } from './command8.js';
import { visibleLists, computeAlerts } from './watch8.js';
import { loadItems } from './plan8.js';
import { kstToday } from '../shared/schema.js';
import { ccOverview } from '../shared/command8.js';
import { lawWatch, eduSummary, lawDates } from '../shared/watch8.js';
import { ACC_TO_HAZARD, matchAsk } from '../shared/improve4.js';
import { occurrences as planOccs, orderState } from '../shared/plan8.js';
import { buildInsights, applyInsightStates, insightCounts, INSIGHT_TYPES, INSIGHT_CHOICES, INSIGHT_STATUS, INSIGHT_NOTICE, addDays, daysBetween } from '../shared/insight8.js';
import { parseAsk8, ASK8_QUERIES, ASK8_NOTICE, barOf } from '../shared/ask8.js';
import { MY8_PRESETS, MY8_WIDGETS, MY8_PERIODS, MY8_FONTS, MY8_THEMES, MY8_INTERESTS, MY8_STATS, presetsFor, validateMyPrefs, arrangeWidgets, mixableFor, MY8_EXTRA_MAX, MON_MODES, MON_FORMATS, MON_REFRESH_MIN, MON_PUBLIC_NOTICE, publicSafe } from '../shared/my8.js';

const err = (status, message) => Object.assign(new Error(message), { status });
const INS = () => fdb().collection('cc8_insights');
const PREFS = () => fdb().collection('cc8_prefs');
const EDU = () => fdb().collection('cc8_edu');
const notViewer = (req) => { if (req.user?.role === 'viewer') throw err(403, '조회 전용 사용자는 바꿀 수 없습니다.'); };
const docId = (s) => String(s || '').replace(/[/\\]/g, '_').slice(0, 400);
const visibleSites = (u) => allRecords({ type: 'site' }).filter((s) => !s.deletedAt && canSeeSite(u, s.id));
// 인사이트 확인상태는 볼 수 있는 범위별로 따로 둔다(사업장 계정의 '해당 없음'이 본사 화면을 가리지 않게)
const scopeKey = (u) => (isSiteUser(u) ? `site:${[...scopeOf(u)].sort((a, b) => a - b).join(',')}` : 'all');
const kd = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; };
const T = (r) => r?.data?.title || r?.data?.name || r?.code || '';
const PATH = { law_change: 'changes', incident: 'incidents', task: 'tasks', cert: 'certs', info: 'info', creative: 'creatives', content: 'contents', goodcase: 'goodcases', execreport: 'execreports', event: 'events', ra: 'ra' };
const rp = (r) => `/${PATH[r.type] || r.type}/${r.id}`;
const formal = (r) => !r.data?.draftState || r.data.draftState === '정식 등록(담당자 확인)';
const taskOpen = (t) => !['완료', '취소'].includes(t.data.status) && !['최종 완료', '해당 없음 승인', '취소'].includes(t.data.flow);
const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const pct = (f) => (f && f.value !== null && f.value !== undefined ? f.text : f?.text || '산출 안 함');
const getRecFor = (u) => (id) => { const r = getRecord(Number(id)); return r && !r.deletedAt && canSee(u, r) ? r : null; };
async function eduPlans(u, year) {
  return (await EDU().where('year', '==', year).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.deletedAt && (!p.site ? !isSiteUser(u) : canSeeSite(u, p.site)));
}

// ═════════ 8-N 인사이트 ═════════
const ASK_FOR = { repeat: '최근 6개월 동안 반복 지적된 위험요인을 알려줘.', longEquip: '담당자별 미개선 항목을 정리해줘.', lawOpen: '아직 처리되지 않은 법령 개정사항을 정리해줘.', incident: '최근 사고사례를 바탕으로 특별점검 항목을 추천해줘.',
  eduIncident: '교육계획 대비 실시 실적을 보여줘.', common: '이번 달 개선조치가 지연되고 있는 사업장을 보여줘.', follow: '담당자별 미개선 항목을 정리해줘.', delay: '', staleDoc: '', material: '', dup: '', auto: '' };
export async function insightData(u, siteIds = []) {
  const today = kstToday();
  // 규칙 계산(무거움)은 계산 캐시, 담당자 확인상태는 매번 새로 읽는다(선택 즉시 반영)
  const [calc, snap] = await Promise.all([calcCached('insights', u, '', async () => {
    const lists = visibleLists(u); const prio = await priorityDataC(u, {}).catch(() => null); const year = Number(today.slice(0, 4));
    const [edu, plans] = await Promise.all([eduPlans(u, year), loadItems(u, { year }).catch(() => [])]);
    return { ...buildInsights({ today, lists, prio, edu, plans }), prio: !!prio };
  }), INS().where('scope', '==', scopeKey(u)).get()]);
  const { items, gaps } = calc; const prio = calc.prio;
  const states = {}; for (const d of snap.docs) { const x = d.data(); states[x.key] = x; }
  const sel = new Set(siteIds.map(Number));
  const all = applyInsightStates(items, states).filter((it) => !it.site || canSeeSite(u, it.site)).filter((it) => !sel.size || !it.site || sel.has(Number(it.site)));
  return { today, all, gaps, states, prioOk: !!prio };
}
const insightOut = (it, states) => {
  const s = states[it.key] || {};
  const t = s.taskId ? getRecord(Number(s.taskId)) : null;
  return { ...it, ask: ASK_FOR[it.type] || '', note: s.note || '', task: t && !t.deletedAt ? { id: t.id, code: t.code, title: t.data.title, status: t.data.status || '', link: `/tasks/${t.id}` } : null,
    history: (s.history || []).slice(-10).map((h) => ({ ...h, by: userName(h.by) })) };
};

// ═════════ 8-O 대화형 분석(허용된 조회만) ═════════
const sumRow = (label, m) => [label, m.inspections ?? '-', m.hazards, m.requested, m.done, m.open, m.overdue, pct(m.doneRate)];
async function runAsk(u, parsed, siteIds = []) {
  return calcCached('ask', u, JSON.stringify([parsed.query?.id || '', parsed.change ? 1 : 0, parsed.params || {}, [...siteIds].map(Number).sort()]), () => runAskRaw(u, parsed, siteIds));
}
async function runAskRaw(u, parsed, siteIds = []) {
  const today = kstToday(); const p = parsed.params; const q = parsed.query;
  const sel = new Set(siteIds.map(Number)); if (p.site) { sel.clear(); sel.add(Number(p.site)); }
  const inSel = (site) => !sel.size || (site && sel.has(Number(site)));
  const scopeText = isSiteUser(u) ? '내 사업장 자료만' : sel.size ? `선택 사업장 ${sel.size}곳` : '볼 수 있는 전체 사업장';
  const basis = { period: p.period ? `${p.period.label}${p.period.label.includes(p.period.from) ? '' : ` (${p.period.from}~${p.period.to})`}` : '', compare: p.compare?.label || '', scope: scopeText, source: q?.source || '', asOf: new Date().toISOString(), rule: '규칙 기반 집계(AI 문장 생성 없음)' };
  const out = { query: q, params: { ...p, topic: p.topic?.label || '' }, basis, summary: [], table: null, chart: null, links: [], items: [], empty: '', readOnly: true };
  if (parsed.change) {
    out.summary.push('대화형 분석은 조회만 합니다. 자료 등록·수정·삭제·발송은 해당 화면에서 미리보기와 확인을 거쳐 진행해 주세요.');
    out.links.push({ label: '업무 목록', path: '/tasks' }, { label: '현장점검 개선조치', path: '/inspect/actions' }, { label: '업무지시 관제', path: '/command?tab=today&w=orders' });
    return out;
  }
  if (!q) { out.empty = '질문을 정해진 조회로 바꾸지 못했습니다. 아래 예시처럼 물어봐 주세요.'; out.suggest = ASK8_QUERIES.map((x) => x.example); return out; }
  const needPrio = ['improveOverdue', 'ownerOpen', 'incidentItems'].includes(q.id);
  const prio = needPrio ? await priorityDataC(u, {}).catch(() => null) : null;
  const noInspect = (pr) => !pr || !pr.counts?.inspections;
  const inP = (d) => !!d && d >= p.period.from && d <= p.period.to;
  switch (q.id) {
    case 'improveOverdue': {
      if (noInspect(prio)) { out.empty = '현장점검 기록이 없습니다(지연 0건이 아니라 자료 없음).'; break; }
      const od = prio.open.filter((o) => isYmd(o.dueAt) && o.dueAt < today && inSel(o.site));
      const by = new Map(); for (const o of od) { const k = o.siteName || '사업장 미지정'; const g = by.get(k) || { n: 0, inPeriod: 0, max: 0, site: o.site }; g.n += 1; if (inP(o.dueAt)) g.inPeriod += 1; g.max = Math.max(g.max, daysBetween(o.dueAt, today) || 0); by.set(k, g); }
      const rows = [...by.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, g]) => [k, g.n, g.inPeriod, `${g.max}일`]);
      out.table = { cols: ['사업장', '기한 초과(현재)', '그중 기한이 조회 기간 안', '최장 지연'], rows };
      out.chart = barOf(rows, 0, 1, { title: '사업장별 개선 기한 초과' });
      out.items = od.sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt))).slice(0, 20).map((o) => ({ label: `${o.siteName || '-'} · ${o.name || o.category} (완료예정 ${o.dueAt})`, link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}` }));
      out.summary.push(od.length ? `완료예정일이 지난 미완료 위험요인 ${od.length}건, ${rows.length}개 사업장입니다.` : '완료예정일이 지난 미완료 위험요인이 없습니다(완료예정일이 비어 있는 항목은 세지 않음).');
      out.summary.push(`조회 기간(${basis.period}) 안에 기한이 있었던 지연 ${od.filter((o) => inP(o.dueAt)).length}건.`);
      out.links.push({ label: '개선조치 현황', path: '/inspect/actions' });
      break;
    }
    case 'repeat': case 'equipCompare': {
      const occs = (await occurrences(u, {})).filter((o) => inSel(o.site));
      if (!occs.length) { out.empty = '현장점검 발견 기록이 없습니다(0건이 아니라 자료 없음).'; break; }
      if (q.id === 'repeat') {
        const { cls, groups } = await recurClassMap(u, new Map(occs.map((o) => [o.key, o])));
        const rep = occs.filter((o) => inP(o.date) && (p.topic ? p.topic.cats.includes(o.category) : true)).filter((o) => { const c = cls.get(o.key); return c && !['최초 발견', '동일 항목 중복등록', '비교정보 부족'].includes(c); });
        const by = new Map(); for (const o of rep) { const g = by.get(o.category || '(분류 없음)') || { n: 0, sites: new Set(), recur: 0 }; g.n += 1; g.sites.add(o.siteName || '-'); if (cls.get(o.key) === '개선완료 후 재발 의심') g.recur += 1; by.set(o.category || '(분류 없음)', g); }
        const rows = [...by.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, g]) => [k, g.n, g.recur, g.sites.size, [...g.sites].slice(0, 5).join(', ')]);
        out.table = { cols: ['위험 분류', '반복 발견', '개선완료 후 재발 의심', '사업장 수', '사업장'], rows };
        out.chart = barOf(rows, 0, 1, { title: '위험 분류별 반복 발견' });
        out.items = groups.filter((g) => g.repeat > 0 && inP(g.lastAt) && inSel(g.site)).slice(0, 20).map((g) => ({ label: `${g.siteName || '-'} · ${g.title} (반복 ${g.repeat}건, 마지막 ${g.lastAt})`, link: `/inspect/recur/${g.id}` }));
        out.summary.push(rep.length ? `기간 안 반복 발견 ${rep.length}건(${rows.length}개 위험 분류)입니다.` : '기간 안 반복으로 분류된 발견이 없습니다.');
        out.summary.push('반복 여부는 담당자가 연결한 반복 묶음·비교 분류 기준입니다.');
        out.links.push({ label: '반복 위험요인', path: '/inspect/recur' });
      } else {
        const ask = { site: null, industry: p.industry, topic: p.topic, equipWord: p.equipWord, period: p.period };
        const hit = occs.filter((o) => matchAsk(o, ask));
        const ins = (await visibleInspections(u, {})).filter((x) => inSel(x.site) && inP(x.date));
        const sitesOf = visibleSites(u).filter((s) => inSel(s.id) && (!p.industry || s.data.industry === p.industry));
        const rows = sitesOf.map((s) => {
          const mine = hit.filter((o) => Number(o.site) === s.id); const n = ins.filter((x) => Number(x.site) === s.id).length;
          return [s.data.name, n ? n : '점검 없음', n ? mine.length : '-', n ? mine.filter((o) => o.doneAt).length : '-', n ? mine.filter((o) => !o.doneAt && o.state !== '해당 없음').length : '-'];
        });
        out.table = { cols: ['사업장', '기간 안 점검', `${[p.industry, p.equipWord].filter(Boolean).join(' ')} 관련 발견`, '개선 완료', '미완료'], rows };
        out.chart = barOf(rows.filter((r) => typeof r[2] === 'number'), 0, 2, { title: '사업장별 관련 발견' });
        out.summary.push(`조건(${[p.industry && `업종 ${p.industry}`, p.equipWord && `설비 '${p.equipWord}'`, p.topic && `주제 ${p.topic.label}`].filter(Boolean).join(', ')})에 맞는 발견 ${hit.length}건, 사업장 ${rows.length}곳입니다.`);
        out.summary.push('점검 기록이 없는 사업장은 0건이 아니라 "점검 없음"으로 표시하며 비교하지 않습니다. 설비는 발견 내용의 낱말 일치로 찾습니다.');
        out.items = hit.slice(0, 20).map((o) => ({ label: `${o.siteName || '-'} · ${o.name || o.category} (${o.date})`, link: `/inspect/${o.insId}` }));
      }
      break;
    }
    case 'inspectTrend': case 'siteInspect': {
      const site = sel.size === 1 ? [...sel][0] : null;
      const cur = await inspectSummaryC(u, { from: p.period.from, to: p.period.to, site });
      const cols = ['구분', '점검', '위험요인', '개선요청', '완료', '미완료', '기한 초과', '개선 완료율'];
      const rowsOf = (s) => [sumRow('전체', s.total), ...s.sites.filter((x) => inSel(x.key)).map((x) => sumRow(x.label, x))];
      if (q.id === 'siteInspect') {
        if (!cur.any) { out.empty = '조회 기간 현장점검 기록이 없습니다(0건이 아니라 자료 없음).'; break; }
        out.table = { cols, rows: rowsOf(cur) };
        out.chart = barOf(out.table.rows.slice(1).filter((r) => typeof r[1] === 'number'), 0, 1, { title: '사업장별 점검 건수' });
        out.summary.push(`기간 안 점검 ${cur.total.inspections}건, 위험요인 ${cur.total.hazards}건, 개선 완료율 ${pct(cur.total.doneRate)}.`);
        out.summary.push(cur.notice);
        out.excel = true;
      } else {
        const prev = await inspectSummaryC(u, { from: p.compare.from, to: p.compare.to, site });
        if (!cur.any && !prev.any) { out.empty = '두 기간 모두 현장점검 기록이 없습니다(0건이 아니라 자료 없음).'; break; }
        const pm = new Map(prev.sites.map((x) => [String(x.key), x]));
        const rows = [['전체', cur.total, prev.total], ...cur.sites.filter((x) => inSel(x.key)).map((x) => [x.label, x, pm.get(String(x.key)) || null])]
          .map(([l, a, b]) => [l, a.inspections ?? 0, b ? b.inspections ?? 0 : 0, (a.inspections ?? 0) - (b?.inspections ?? 0), a.hazards, b?.hazards ?? 0, pct(a.doneRate), b ? pct(b.doneRate) : '-']);
        out.table = { cols: ['구분', '점검(조회)', '점검(비교)', '차이', '위험요인(조회)', '위험요인(비교)', '완료율(조회)', '완료율(비교)'], rows };
        out.chart = { type: 'compare', title: '사업장별 점검 건수 비교', unit: '건', series: [basis.period, p.compare.label], points: rows.slice(1).map((r) => ({ label: r[0], values: [r[1], r[2]] })) };
        if (!out.chart.points.length) out.chart = null;
        out.summary.push(`점검 ${cur.total.inspections ?? 0}건(비교 기간 ${prev.total.inspections ?? 0}건), 차이 ${(cur.total.inspections ?? 0) - (prev.total.inspections ?? 0)}건입니다.`);
        out.summary.push('점검 건수가 늘거나 줄었다는 것만으로 안전 수준을 평가하지 않습니다. 점검 3건 미만 사업장은 비교에 쓰지 않는 것이 좋습니다.');
        out.excel = true;
      }
      out.links.push({ label: '현장점검 성과', path: '/inspect/perf' });
      break;
    }
    case 'lawOpen': {
      const lw = lawWatch(visibleLists(u), { today });
      const map = new Map(); for (const r of [...lw.lists.noTask, ...lw.lists.reviewWait]) if (!map.has(r.id)) map.set(r.id, r);
      const noTask = new Set(lw.lists.noTask.map((r) => r.id));
      const rows = [...map.values()].map((r) => [r.code, r.title, r.effectiveAt || '-', r.reviewStatus || '신규 등록', r.applicability || '-', noTask.has(r.id) ? '관련 업무 없음' : '-']);
      out.table = { cols: ['관리번호', '제목', '시행일', '검토상태', '당사 적용(담당자 판단)', '업무 연결'], rows, rowLinks: [...map.values()].map((r) => r.link) };
      out.summary.push(`검토가 끝나지 않은 법령 변경 ${lw.counts.reviewWait}건, 대응 필요로 표시됐지만 관련 업무가 없는 것 ${lw.counts.noTask}건입니다(기간과 관계없이 현재 상태).`);
      if (!rows.length) out.empty = '처리 대기 중인 법령 변경이 없습니다(등록된 법령 변경 기준).';
      out.links.push({ label: '법령·정책 관제', path: '/command?tab=trends&view=law' });
      break;
    }
    case 'lawUpcoming': {
      // 조문별 시행일 포함: 기간 안에 드는 시행일이 하나라도 있으면 포함하고, 그 시행일을 보인다
      const effIn = (r) => lawDates(r).filter(inP);
      const laws = (visibleLists(u).law_change || []).filter((r) => formal(r) && effIn(r).length).sort((a, b) => effIn(a)[0].localeCompare(effIn(b)[0]));
      out.table = { cols: ['관리번호', '제목', '시행일(기간 안)', '검토상태', '당사 적용(담당자 판단)'], rows: laws.map((r) => [r.code, T(r), effIn(r).join(', ') + (r.data.effectiveAt && !effIn(r).includes(r.data.effectiveAt) ? ` (대표 시행일 ${r.data.effectiveAt})` : ''), r.data.reviewStatus || '신규 등록', r.data.applicability || '-']), rowLinks: laws.map(rp) };
      out.summary.push(laws.length ? `${basis.period} 시행 예정 법령 변경 ${laws.length}건입니다.` : `${basis.period} 시행 예정으로 등록된 법령 변경이 없습니다(수집·등록된 자료 기준).`);
      out.summary.push('당사 적용 여부는 담당자가 판단한 값이며, 공식 근거 없이 적용 의무를 확정하지 않습니다.');
      out.links.push({ label: '법령·정책 관제', path: '/command?tab=trends&view=law' });
      break;
    }
    case 'incidentItems': {
      const from = p.period.defaulted ? addDays(today, -90) : p.period.from; const to = p.period.defaulted ? today : p.period.to;
      const incs = (visibleLists(u).incident || []).filter((r) => formal(r) && ACC_TO_HAZARD[r.data.accidentType] && (() => { const d = r.data.occurredAt || (r.data.occurredMonth ? `${r.data.occurredMonth}-01` : ''); return d >= from && d <= to; })());
      const by = new Map(); for (const r of incs) by.set(r.data.accidentType, [...(by.get(r.data.accidentType) || []), r]);
      const open = noInspect(prio) ? null : prio.open.filter((o) => inSel(o.site));
      const rows = [...by.entries()].sort((a, b) => b[1].length - a[1].length).map(([t, l]) => [t, l.length, ACC_TO_HAZARD[t].join(', '), open ? open.filter((o) => ACC_TO_HAZARD[t].includes(o.category)).length : '점검 자료 없음']);
      out.table = { cols: ['재해 유형', '사고사례', '점검 항목(위험 분류)', '당사 미완료 위험요인'], rows };
      out.chart = barOf(rows, 0, 1, { title: '재해 유형별 사고사례' });
      out.items = incs.slice(0, 15).map((r) => ({ label: `${r.code} ${T(r)} (${r.data.accidentType}, ${r.data.occurredAt || r.data.occurredMonth || ''})`, link: rp(r) }));
      out.summary.push(incs.length ? `${from}~${to} 정식 등록 사고사례 ${incs.length}건에서 ${rows.length}개 재해 유형의 점검 항목을 골랐습니다.` : '기간 안 정식 등록 사고사례가 없습니다.');
      out.summary.push('점검 항목은 재해 유형 ↔ 위험 분류 대응표(7.5단계, 관리자 확인)로 고른 것이며 AI 추천이 아닙니다. 특별점검표는 점검표 화면에서 미리보기 후 만듭니다.');
      if (p.period.defaulted) out.basis.period = `최근 90일(기간 미지정 시 기본) (${from}~${to})`;
      out.links.push({ label: '점검표(특별점검표 만들기)', path: '/inspect/checklists' }, { label: '사고예방 우선순위', path: '/inspect/priority' });
      break;
    }
    case 'eduPlan': {
      const year = Number(p.period.to.slice(0, 4));
      const plans = (await eduPlans(u, year)).filter((x) => !sel.size || !x.site || sel.has(Number(x.site)));
      if (!plans.length) { out.empty = `${year}년 교육계획이 없습니다(실적 0건이 아니라 계획 미등록).`; break; }
      const s = eduSummary(plans, getRecFor(u), { today, year });
      out.table = { cols: ['월', '계획', '실시(기록)', '자료 준비'], rows: s.byMonth.filter((m) => m.plans).map((m) => [`${m.month}월`, m.plans, m.held, m.ready]) };
      out.chart = { type: 'compare', title: '월별 교육 계획·실시', unit: '건', series: ['계획', '실시(기록)'], points: out.table.rows.map((r) => ({ label: r[0], values: [r[1], r[2]] })) };
      out.summary.push(`${year}년 교육계획 ${s.plans}건, 교육진행률 ${pct(s.progress)}, 자료 준비율 ${pct(s.prepared)}.`);
      out.summary.push(`${s.progressNote}. 교육자료가 만들어졌다고 실시한 것으로 세지 않습니다.`);
      out.links.push({ label: '연간 교육계획', path: '/command?tab=raedu&view=edu' });
      break;
    }
    case 'certReady': {
      const certs = (visibleLists(u).cert || []).filter((r) => inSel(r.data.site));
      const near = (d) => isYmd(d) && daysBetween(today, d) <= 180;
      const rows = certs.map((r) => { const dates = [r.data.validUntil, r.data.nextPrepAt, r.data.auditAt].filter(isYmd).sort(); const next = dates.find((d) => d >= today) || dates[dates.length - 1] || '';
        return { r, next, ready: [r.data.validUntil, r.data.nextPrepAt, r.data.auditAt].some(near) }; }).sort((a, b) => String(a.next || '9').localeCompare(String(b.next || '9')));
      out.table = { cols: ['관리번호', '심사 관리명', '사업장', '진행 상태', '인정 만료일', '다음 심사 준비일', '심사 예정일', '180일 이내 일정'], rows: rows.map(({ r, ready }) => [r.code, T(r), siteName(r.data.site) || '-', r.data.status || '-', r.data.validUntil || '-', r.data.nextPrepAt || '-', r.data.auditAt || '-', ready ? '있음' : '-']), rowLinks: rows.map(({ r }) => rp(r)) };
      out.summary.push(certs.length ? `인정·재인정 심사 관리 ${certs.length}건 중 180일 안에 만료·준비·심사 일정이 있는 것 ${rows.filter((x) => x.ready).length}건입니다.` : '');
      if (!certs.length) out.empty = '등록된 인정·재인정 심사 관리 자료가 없습니다.';
      out.links.push({ label: '인정·재인정 심사관리', path: '/certs' });
      break;
    }
    case 'ownerOpen': {
      if (noInspect(prio)) { out.empty = '현장점검 기록이 없습니다(0건이 아니라 자료 없음).'; break; }
      const open = prio.open.filter((o) => inSel(o.site));
      const by = new Map(); for (const o of open) { const k = o.assigneeName || '담당자 미지정'; const g = by.get(k) || { n: 0, od: 0, max: 0 }; g.n += 1; if (isYmd(o.dueAt) && o.dueAt < today) g.od += 1; g.max = Math.max(g.max, o.age || 0); by.set(k, g); }
      const rows = [...by.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, g]) => [k, g.n, g.od, `${g.max}일`]);
      out.table = { cols: ['개선 담당자', '미완료', '기한 초과', '최장 경과(발견 후)'], rows };
      out.chart = barOf(rows, 0, 1, { title: '담당자별 미완료' });
      out.summary.push(`미완료 위험요인 ${open.length}건, 담당자 ${rows.filter((r) => r[0] !== '담당자 미지정').length}명(미지정 ${by.get('담당자 미지정')?.n || 0}건)입니다.`);
      out.summary.push('개선 담당자는 개선요청에 지정된 사용자 기준입니다. 건수로 개인을 평가하지 않습니다.');
      out.links.push({ label: '개선조치 현황', path: '/inspect/actions' });
      break;
    }
    case 'execReport': {
      out.summary.push('경영진 보고자료는 보고서 화면에서 기간·항목을 고르고 미리보기·검토 후 확정합니다(대화형 분석에서 바로 만들지 않음).');
      out.links.push({ label: '경영진 보고(빠른 작성)', path: '/command?tab=report' }, { label: '경영진 보고 목록', path: '/execreports' });
      break;
    }
    default: break;
  }
  return out;
}
async function askXlsx(res, r, q) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('결과');
  ws.addRow([`질문: ${q}`]); ws.addRow([`조회: ${r.query?.label || '-'}`]); ws.addRow([`조회 기간: ${r.basis.period}`]); if (r.basis.compare) ws.addRow([`비교 기간: ${r.basis.compare}`]);
  ws.addRow([`범위: ${r.basis.scope}`]); ws.addRow([`자료 기준: ${r.basis.source} · ${r.basis.rule}`]); ws.addRow([`작성 시각: ${r.basis.asOf}`]);
  for (const s of r.summary) ws.addRow([s]);
  ws.addRow([]);
  if (r.table) { const h = ws.addRow(r.table.cols); h.font = { bold: true }; for (const row of r.table.rows) ws.addRow(row); }
  else ws.addRow([r.empty || '표로 만들 자료가 없습니다.']);
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 36 : 16; });
  const buf = await wb.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`대화형분석_${r.query?.label || '결과'}_${kstToday()}.xlsx`)}`);
  res.send(Buffer.from(buf));
}

// ═════════ 8-P 개인별 맞춤 상황실 ═════════
const defaultPreset = (role) => presetsFor(role)[0] || '';
async function readPrefs(uid) { const s = await PREFS().doc(uid).get(); return s.exists ? s.data() : null; }
async function widgetData(u, keys, ctx) {
  return calcCached('my', u, JSON.stringify([keys, ctx]), () => widgetDataRaw(u, keys, ctx));
}
async function widgetDataRaw(u, keys, ctx) {
  const today = kstToday(); const lists = ctx.lists ||= visibleLists(u);
  const lazy = (k, fn) => (ctx[k] ||= fn());
  const prio = () => lazy('prio', () => priorityDataC(u, {}).catch(() => null));
  const alerts = () => lazy('alerts', () => computeAlerts(u, ctx.sites).catch(() => null));
  const law = () => lazy('law', () => Promise.resolve(lawWatch(lists, { today })));
  const tasks = (lists.task || []).filter((t) => taskOpen(t) && (!ctx.sites.length || !t.data.site || ctx.sites.includes(Number(t.data.site))));
  const taskItem = (t) => ({ label: `${t.code} ${T(t)}${t.data.dueAt ? ` (기한 ${t.data.dueAt})` : ''}`, link: rp(t) });
  const diag = () => lazy('diag', async () => { const { diagFacts } = await import('./diag.js'); return diagFacts().catch(() => null); });
  const inSel = (site) => !ctx.sites.length || (site && ctx.sites.includes(Number(site)));
  const out = {};
  for (const k of keys) {
    const w = MY8_WIDGETS[k];
    if (w.admin && u.role !== 'admin') { out[k] = { error: '관리자 전용' }; continue; }
    try {
      switch (k) {
        case 'system': { const d = await diag(); out[k] = d ? { stats: [['수집기', d.collectorEnabled ? '켜짐' : '꺼짐'], ['마지막 수집', d.collect.lastRunAt ? kd(d.collect.lastRunAt) : '기록 없음'], ['AI 연동', d.ai.configured ? (d.ai.paused ? '일시중지' : '사용') : '미설정'], ['백업', d.ops.backupAt ? kd(d.ops.backupAt) : '기록 없음']] } : { empty: '진단 자료를 읽지 못했습니다.' }; break; }
        case 'usage': { const d = await diag(); out[k] = d ? { stats: [['오늘 AI 호출', `${d.ai.todayCalls}회`], ['오늘 AI 실패', `${d.ai.todayFail}회`], ['분석 대기', `${d.aiQueue.wait}건`], ['비용 단가 설정', d.cost.rated ? '있음' : '없음(사용량만 표시)']] } : { empty: '사용량을 읽지 못했습니다.' }; break; }
        case 'collect': { const d = await diag(); const bad = d ? ['auth', 'quota', 'structure', 'network', 'fail', 'setup'].reduce((a, c) => a + (d.sources[c] || 0), 0) : null; out[k] = d ? { stats: [['수집 정보원', `${d.sources.total}곳`], ['오류·설정 필요', `${bad}곳`]], alert: bad > 0 } : { empty: '수집 상태를 읽지 못했습니다.' }; break; }
        case 'settings': { const d = await diag(); out[k] = d ? { stats: [['기관명', d.orgName ? '설정됨' : '미설정'], ['보안 규칙 배포', d.ops.rulesAt ? (d.ops.rulesOk ? `확인 ${kd(d.ops.rulesAt)}` : '확인 필요') : '기록 없음'], ['가디언스 연동', d.guardians ? '켜짐' : '꺼짐'], ['월 예산', d.cost.budget ? '설정됨' : '미설정']] } : { empty: '설정 상태를 읽지 못했습니다.' }; break; }
        case 'members': { const { memberStats } = await import('./members.js'); const rows = (await fdb().collection('members').get()).docs.map((d) => d.data()); const m = memberStats(rows, today); out[k] = { stats: [['회원', `${m.total}명`], ['이번 주 가입', `${m.week}명`], ['30일 활동', `${m.active30}명`], ['이용정지', `${m.suspended}명`]] }; break; }
        case 'sites': case 'siteCompare': case 'mySite': {
          const pr = await prio(); const rows = (pr?.views?.today || []).filter((s) => inSel(s.site));
          out[k] = rows.length ? { rows: rows.slice(0, k === 'mySite' ? 5 : 12).map((s) => ({ label: s.target, link: `/command?tab=sites&site=${s.site}`, value: `미완료 ${s.openCount}건 · 마지막 점검 ${s.lastInspection || '없음'}` })), note: '사업장명 순이 아닌 확인 우선순위 순(점수 규칙 — 사고 예측 아님)' }
            : { empty: pr ? '볼 수 있는 사업장이 없습니다.' : '현장점검 자료를 읽지 못했습니다.' };
          break;
        }
        case 'risks': case 'unresolved': {
          const a = await alerts(); if (!a) { out[k] = { empty: '조기경보를 계산하지 못했습니다.' }; break; }
          const open = a.alerts.filter((x) => !x.resolved && (k === 'risks' || x.level === '긴급 확인'));
          const lv = {}; for (const x of open) lv[x.level] = (lv[x.level] || 0) + 1;
          out[k] = { stats: Object.entries(lv).map(([l, n]) => [l, `${n}건`]), rows: open.slice(0, 5).map((x) => ({ label: x.title, value: x.level, link: '/command?tab=alerts' })), empty: open.length ? '' : '미해결 경보가 없습니다(등록된 자료 기준).' };
          break;
        }
        case 'improve': case 'improveDue': {
          const pr = await prio(); if (!pr || !pr.counts.inspections) { out[k] = { empty: '현장점검 기록이 없습니다(0건이 아니라 자료 없음).' }; break; }
          const open = pr.open.filter((o) => inSel(o.site)); const od = open.filter((o) => isYmd(o.dueAt) && o.dueAt < today); const soon = open.filter((o) => isYmd(o.dueAt) && o.dueAt >= today && o.dueAt <= addDays(today, 7));
          out[k] = { stats: [['미완료', `${open.length}건`], ['기한 초과', `${od.length}건`], ['7일 안 기한', `${soon.length}건`]], rows: (k === 'improveDue' ? [...od, ...soon] : od).slice(0, 5).map((o) => ({ label: `${o.siteName || '-'} · ${o.name || o.category}`, value: o.dueAt ? `기한 ${o.dueAt}` : '', link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}` })), alert: od.length > 0 };
          break;
        }
        case 'law': { const lw = await law(); out[k] = { stats: [['검토 대기', `${lw.counts.reviewWait}건`], ['관련 업무 미등록', `${lw.counts.noTask}건`], ['30일 안 시행', `${lw.counts.upcoming30}건`]], rows: lw.lists.upcoming30.slice(0, 5).map((r) => ({ label: r.title, value: `시행 ${r.effectiveAt}`, link: r.link })) }; break; }
        case 'orders': case 'newRequests': {
          const ords = tasks.filter((t) => t.data.site || t.data.parentTask).map((t) => ({ t, s: orderState(t) }));
          const pick = k === 'newRequests' ? ords.filter((x) => x.s === '미확인') : ords.filter((x) => ['제출', '재제출', '검토 중'].includes(x.s));
          const cnt = {}; for (const x of ords) cnt[x.s] = (cnt[x.s] || 0) + 1;
          out[k] = { stats: (k === 'newRequests' ? ['미확인', '보완요청'] : ['미확인', '제출', '재제출', '보완요청']).map((s) => [s, `${cnt[s] || 0}건`]), rows: pick.slice(0, 5).map((x) => ({ label: `${x.t.code} ${T(x.t)}`, value: x.s, link: rp(x.t) })) };
          break;
        }
        case 'todayTasks': { const mine = tasks.filter((t) => isYmd(t.data.dueAt) && t.data.dueAt <= today).sort((a, b) => a.data.dueAt.localeCompare(b.data.dueAt)); out[k] = { stats: [['오늘 마감', `${mine.filter((t) => t.data.dueAt === today).length}건`], ['기한 초과', `${mine.filter((t) => t.data.dueAt < today).length}건`]], rows: mine.slice(0, 6).map((t) => ({ ...taskItem(t) })) }; break; }
        case 'ra': { const ras = (lists.ra || []).filter((r) => inSel(r.data.site)); const cnt = {}; for (const r of ras) cnt[r.data.status || '상태 없음'] = (cnt[r.data.status || '상태 없음'] || 0) + 1; out[k] = ras.length ? { stats: Object.entries(cnt).slice(0, 5).map(([s, n]) => [s, `${n}건`]) } : { empty: '등록된 위험성평가가 없습니다.' }; break; }
        case 'eduPlan': case 'eduSchedule': {
          const year = Number(today.slice(0, 4)); const plans = await eduPlans(u, year);
          if (!plans.length) { out[k] = { empty: `${year}년 교육계획 미등록(실적 0건이 아님)` }; break; }
          const s = eduSummary(plans, getRecFor(u), { today, year }); const next = plans.filter((x) => x.status !== '취소' && !x.held?.at && isYmd(x.date) && x.date >= today && x.date <= addDays(today, 30)).sort((a, b) => a.date.localeCompare(b.date));
          out[k] = { stats: [['교육계획', `${s.plans}건`], ['교육진행률', pct(s.progress)], ['자료 준비율', pct(s.prepared)]], rows: next.slice(0, 5).map((x) => ({ label: x.topic, value: x.date, link: '/command?tab=raedu&view=edu' })) };
          break;
        }
        case 'inspect': { const ins = (await visibleInspections(u, {})).filter((x) => inSel(x.site)).sort((a, b) => String(b.date).localeCompare(String(a.date))); out[k] = ins.length ? { rows: ins.slice(0, 5).map((x) => ({ label: `${siteName(x.site) || '-'} · ${x.title || '현장점검'}`, value: x.date, link: `/inspect/${x.id}` })) } : { empty: '현장점검 기록이 없습니다.' }; break; }
        case 'equip': { const pr = await prio(); const eq = (pr?.views?.equip || []).filter((e) => inSel(e.site)); out[k] = eq.length ? { rows: eq.slice(0, 5).map((e) => ({ label: e.target, value: e.nextCheck ? `다음 점검 ${e.nextCheck}` : '', link: e.link })) } : { empty: '중점 점검 설비가 없습니다(등록된 설비·점검 기준).' }; break; }
        case 'kpi': {
          const ov = ccOverview(visibleBase(u, ctx.sites), { today, period: ctx.period, sites: ctx.sites });
          const pick = ctx.stats?.length ? ov.top.filter((c) => ctx.stats.includes(c.key)) : ov.top;
          out[k] = { stats: pick.map((c) => [c.label, c.value === null ? '대상 없음' : `${c.value}${c.unit || ''}`]), note: `기간 ${ov.range.from}~${ov.range.to} · ${ov.scopeText}` };
          break;
        }
        case 'monthly': {
          const m0 = { from: `${today.slice(0, 7)}-01`, to: today }; const d = new Date(`${m0.from}T00:00:00Z`); d.setUTCDate(0); const e = d.toISOString().slice(0, 10); const m1 = { from: `${e.slice(0, 7)}-01`, to: e };
          const site = ctx.sites.length === 1 ? ctx.sites[0] : null;
          const [a, b] = await Promise.all([inspectSummaryC(u, { ...m0, site }), inspectSummaryC(u, { ...m1, site })]);
          out[k] = !a.any && !b.any ? { empty: '두 달 모두 현장점검 기록 없음(0건이 아니라 자료 없음)' } : { stats: [['점검(이번 달/지난달)', `${a.total.inspections ?? 0} / ${b.total.inspections ?? 0}건`], ['위험요인', `${a.total.hazards} / ${b.total.hazards}건`], ['개선 완료', `${a.total.done} / ${b.total.done}건`]], note: '이번 달은 오늘까지, 지난달은 한 달 전체' };
          break;
        }
        case 'decisions': {
          const lw = await law(); const a = await alerts();
          const rev = tasks.filter((t) => ['제출', '재제출'].includes(orderState(t))).length;
          out[k] = { stats: [['사업장 적용 여부 검토', `${lw.counts.siteReview}건`], ['제출 자료 검토 대기', `${rev}건`], ['긴급 확인 경보', `${a ? a.alerts.filter((x) => !x.resolved && x.level === '긴급 확인').length : '-'}건`]] };
          break;
        }
        case 'insights': { const d = await insightData(u, ctx.sites); const c = insightCounts(d.all); out[k] = { stats: [['확인할 추천', `${c.byStatus.new || 0}건`], ['진행 중(업무·추가 분석·나중에)', `${(c.byStatus.task || 0) + (c.byStatus.more || 0) + (c.byStatus.later || 0)}건`]], rows: d.all.filter((x) => x.status === 'new' && !x.hidden).slice(0, 4).map((x) => ({ label: x.title, value: x.typeLabel, link: '/command?tab=today&w=insight' })) }; break; }
        case 'report': { const reps = (lists.execreport || []).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))); out[k] = reps.length ? { rows: reps.slice(0, 4).map((r) => ({ label: T(r), value: r.data.status || '', link: rp(r) })) } : { empty: '작성한 경영진 보고가 없습니다.' }; break; }
        default: out[k] = { empty: '준비 중' };
      }
    } catch (e) { out[k] = { error: '불러오지 못했습니다.' }; }
  }
  return out;
}

// ═════════ 8-Q 대형 모니터 ═════════
const MON_CACHE = new Map(); const MON_TTL = MON_REFRESH_MIN * 1000;
export async function monitorData(u, { sites, pub }) { // 8단계 6차 집계 점검에서도 사용
  const today = kstToday(); const lists = visibleLists(u);
  const inSel = (site) => !sites.length || (site && sites.includes(Number(site)));
  const recent = (r, days) => daysBetween(kd(r.createdAt), today) <= days;
  const ov = ccOverview(visibleBase(u, sites), { today, period: '7d', sites });
  const [prio, al, summ, plans] = await Promise.all([priorityDataC(u, {}).catch(() => null), computeAlerts(u, sites).catch(() => null), inspectSummaryC(u, { from: `${today.slice(0, 7)}-01`, to: today, site: sites.length === 1 ? sites[0] : null }).catch(() => null), loadItems(u, { year: Number(today.slice(0, 4)) }).catch(() => [])]);
  const lw = lawWatch(lists, { today });
  const open = (al?.alerts || []).filter((a) => !a.resolved);
  const levels = {}; for (const a of open) levels[a.level] = (levels[a.level] || 0) + 1;
  const weekEnd = addDays(today, 6);
  const week = [];
  for (const it of plans) for (const o of planOccs(it)) if (o.due >= today && o.due <= weekEnd && inSel(it.site)) week.push({ date: o.due, title: it.title, kind: '업무계획', site: siteName(it.site) || '전사' });
  for (const e of (lists.event || []).filter((r) => isYmd(r.data.date) && r.data.date >= today && r.data.date <= weekEnd)) week.push({ date: e.data.date, title: T(e), kind: e.data.kind || '일정', site: '' });
  week.sort((a, b) => a.date.localeCompare(b.date));
  const incidents = (lists.incident || []).filter((r) => formal(r) && (!pub || r.data.origin !== '당사 내부 사고') && (() => { const d = r.data.occurredAt || r.data.disclosedAt || kd(r.createdAt); return isYmd(d) && daysBetween(d, today) <= 90; })())
    .sort((a, b) => String(b.data.occurredAt || '').localeCompare(String(a.data.occurredAt || ''))).slice(0, 8)
    .map((r) => ({ title: T(r), type: r.data.accidentType || '', date: r.data.occurredAt || r.data.occurredMonth || '', industry: (r.data.industries || []).join('·'), prevention: pub ? '' : String(r.data.prevention || '').slice(0, 200), link: rp(r) }));
  const data = {
    today, asOf: new Date().toISOString(),
    briefing: ov.briefing.slice(0, 5).map((b) => ({ title: b.title, kind: b.kind, priority: b.priority || '', link: `/${PATH[b.type] || b.type}/${b.id}` })),
    urgent: { levels, total: open.length, items: pub ? [] : open.slice(0, 6).map((a) => ({ title: a.title, level: a.level, link: '/command?tab=alerts' })), note: pub ? '공개 모드: 경보 건수만 표시' : '' },
    kpi: ov.top.map((c) => ({ key: c.key, label: c.label, value: c.value, unit: c.unit || '' })),
    improve: summ?.any ? { inspections: summ.total.inspections, hazards: summ.total.hazards, requested: summ.total.requested, done: summ.total.done, open: summ.total.open, overdue: summ.total.overdue, doneRate: summ.total.doneRate?.text || '산출 안 함', period: `${today.slice(0, 7)}-01~${today}` } : null,
    sites: (prio?.views?.today || []).filter((s) => inSel(s.site)).map((s) => ({ name: s.target, open: s.openCount, inspections: s.inspections, lastInspection: s.lastInspection || '', top: pub ? undefined : s.evidence.slice(0, 2).map((e) => e.label) })),
    laws: lw.lists.upcoming30.slice(0, 6).map((r) => ({ title: r.title, effectiveAt: r.effectiveAt, link: r.link })),
    lawCounts: { upcoming30: lw.counts.upcoming30, changes30: lw.counts.changes30 },
    external: [...(lists.info || []), ...(lists.law_change || [])].filter((r) => formal(r) && recent(r, 7)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 8).map((r) => ({ title: T(r), kind: r.type === 'info' ? '안전보건 정보' : '법령 변경', date: kd(r.createdAt), link: rp(r) })),
    incidents,
    week: week.slice(0, 12),
    campaign: [...(lists.creative || []).filter((r) => ['검토 완료', '자료실 등록'].includes(r.data.status)), ...(lists.content || []).filter((r) => r.data.status === '배포 완료')].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 6).map((r) => ({ title: T(r), kind: r.type === 'creative' ? (r.data.kind || '홍보물') : '안전보건 콘텐츠', link: rp(r) })),
    best: (lists.goodcase || []).filter((r) => r.data.status === '확정 우수사례' && inSel(r.data.site)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 6).map((r) => ({ title: T(r), site: siteName(r.data.site) || '', date: kd(r.updatedAt || r.createdAt), improvement: String(r.data.improvement || '').slice(0, 160), effect: String(r.data.effect || '').slice(0, 120), link: rp(r) })),
    basis: { briefing: '종합현황 브리핑 규칙(8-B)', kpi: `종합현황 카드(최근 7일, ${ov.scopeText})`, improve: '이번 달 현장점검·개선조치(7·7.5단계)', incidents: '정식 등록 사고사례 최근 90일', laws: '시행 30일 이내 법령 변경', week: '연간 업무계획 회차·등록 일정(7일)' },
  };
  return pub ? publicSafe(data) : data;
}

export function registerInsight8Routes(app, { wrap }) {
  // ── 8-N ──
  app.get('/api/cc8/insights', wrap(async (req, res) => {
    const sel = resolveSites(req.user, req.query.sites);
    const d = await insightData(req.user, sel.all ? [] : sel.ids);
    const show = req.query.hidden === '1' ? d.all : d.all.filter((x) => !x.hidden);
    res.json({ today: d.today, items: show.slice(0, 100).map((x) => insightOut(x, d.states)), counts: insightCounts(d.all), hiddenCount: d.all.filter((x) => x.hidden).length, gaps: d.gaps, types: INSIGHT_TYPES, choices: INSIGHT_CHOICES, statusLabels: INSIGHT_STATUS,
      notice: INSIGHT_NOTICE, inspectNote: d.prioOk ? '' : '현장점검 자료를 읽지 못해 현장 기반 인사이트를 이번 계산에서 뺐습니다.', canEdit: req.user.role !== 'viewer', scope: isSiteUser(req.user) ? '내 사업장' : '전사' });
  }));
  app.put('/api/cc8/insights/:key', wrap(async (req, res) => {
    notViewer(req);
    const key = String(req.params.key || '').slice(0, 300); const status = String(req.body?.status || '');
    if (!INSIGHT_CHOICES.some(([k]) => k === status)) throw err(400, '확인상태를 확인해 주세요.');
    const d = await insightData(req.user);
    const it = d.all.find((x) => x.key === key); if (!it) throw err(404, '추천을 찾을 수 없습니다.');
    let taskId = null;
    if (status === 'task') { const t = getRecord(Number(req.body?.taskId)); if (!t || t.type !== 'task' || t.deletedAt || !canSee(req.user, t)) throw err(400, '연결할 업무를 찾을 수 없습니다.'); taskId = t.id; }
    const sk = scopeKey(req.user); const ref = INS().doc(docId(`${sk}|${key}`)); const prev = (await ref.get()).data() || {};
    const at = now(); const note = String(req.body?.note ?? prev.note ?? '').trim().slice(0, 300);
    await ref.set({ key, scope: sk, status, note, evIds: it.evIds, taskId: taskId ?? prev.taskId ?? null, updatedAt: at, updatedBy: req.user.uid, history: [...(prev.history || []), { at, by: req.user.uid, status, note: note.slice(0, 100) }].slice(-30) });
    res.json({ ok: true, key, status });
  }));
  // ── 8-O ──
  app.get('/api/cc8/ask/catalog', wrap(async (req, res) => {
    res.json({ queries: ASK8_QUERIES.map(({ id, label, example, source }) => ({ id, label, example, source })), notice: ASK8_NOTICE });
  }));
  const parseFor = (req, q) => parseAsk8(q, kstToday(), { sites: visibleSites(req.user).map((s) => ({ id: s.id, name: s.data.name })) });
  app.post('/api/cc8/ask', wrap(async (req, res) => {
    const q = String(req.body?.q || '').slice(0, 300);
    const parsed = parseFor(req, q); if (parsed.error) throw err(400, parsed.error);
    const sel = resolveSites(req.user, Array.isArray(req.body?.sites) ? req.body.sites.join(',') : req.body?.sites);
    res.json({ q, ...(await runAsk(req.user, parsed, sel.all ? [] : sel.ids)), notice: ASK8_NOTICE });
  }));
  app.get('/api/cc8/ask/xlsx', wrap(async (req, res) => {
    const q = String(req.query.q || '').slice(0, 300);
    const parsed = parseFor(req, q); if (parsed.error) throw err(400, parsed.error);
    if (!parsed.query || parsed.change) throw err(400, '표로 내려받을 조회가 아닙니다.');
    const sel = resolveSites(req.user, req.query.sites);
    await askXlsx(res, await runAsk(req.user, parsed, sel.all ? [] : sel.ids), q);
  }));
  // ── 8-P ──
  app.get('/api/cc8/my/prefs', wrap(async (req, res) => {
    const p = await readPrefs(req.user.uid);
    res.json({ prefs: p || null, presets: presetsFor(req.user.role).map((k) => ({ k, label: MY8_PRESETS[k].label, widgets: MY8_PRESETS[k].widgets.map((w) => ({ k: w, label: MY8_WIDGETS[w].label })), mixable: mixableFor(req.user.role, k).map((w) => ({ k: w, label: MY8_WIDGETS[w].label })) })), extraMax: MY8_EXTRA_MAX, defaultPreset: defaultPreset(req.user.role),
      periods: MY8_PERIODS, fonts: MY8_FONTS, themes: MY8_THEMES, interests: MY8_INTERESTS, stats: MY8_STATS, sites: visibleSites(req.user).map((s) => ({ id: s.id, name: s.data.name })) });
  }));
  app.put('/api/cc8/my/prefs', wrap(async (req, res) => {
    const v = validateMyPrefs(req.body || {}, { role: req.user.role, siteIds: new Set(visibleSites(req.user).map((s) => s.id)) });
    if (v.error) throw err(400, v.error);
    const at = now(); await PREFS().doc(req.user.uid).set({ ...v.prefs, uid: req.user.uid, updatedAt: at });
    res.json({ prefs: { ...v.prefs, updatedAt: at } });
  }));
  app.delete('/api/cc8/my/prefs', wrap(async (req, res) => { await PREFS().doc(req.user.uid).delete(); res.json({ ok: true }); }));
  app.get('/api/cc8/my', wrap(async (req, res) => {
    const p = (await readPrefs(req.user.uid)) || {};
    const allowed = presetsFor(req.user.role);
    const preset = allowed.includes(req.query.preset) ? req.query.preset : allowed.includes(p.preset) ? p.preset : defaultPreset(req.user.role);
    if (!preset) throw err(403, '이 계정은 사내 상황실을 쓰지 않습니다.');
    const layout = arrangeWidgets(preset, p.widgets?.[preset], req.user.role);
    const visible = new Set(visibleSites(req.user).map((s) => s.id));
    const sites = (p.sites || []).filter((s) => visible.has(Number(s))).map(Number);
    const data = await widgetData(req.user, layout.filter((w) => !w.hidden).map((w) => w.key), { sites, period: p.period || '7d', stats: p.stats || [] });
    res.json({ preset, presetLabel: MY8_PRESETS[preset].label, presets: allowed.map((k) => ({ k, label: MY8_PRESETS[k].label })), widgets: layout.map((w) => ({ ...w, data: w.hidden ? null : data[w.key] })), favorites: p.favorites || [], interests: p.interests || [],
      period: p.period || '7d', sites, asOf: new Date().toISOString(), notice: '역할에 맞춰 고른 위젯입니다. 볼 수 있는 자료만 집계하며, 설정은 내 계정에만 저장됩니다.' });
  }));
  // ── 8-Q ──
  app.get('/api/cc8/monitor', wrap(async (req, res) => {
    const pub = req.query.public !== '0'; // 기본은 공개 표시 모드
    const sel = resolveSites(req.user, req.query.sites);
    const st = stateStamp();
    const key = [req.user.uid, req.user.role, sel.ids.join(','), pub ? 1 : 0, st.rev, st.settingsRev, st.usersRev].join('|');
    const hit = MON_CACHE.get(key);
    if (hit && Date.now() - hit.at < MON_TTL) return res.json({ ...hit.data, cache: true });
    const data = await monitorData(req.user, { sites: sel.all ? [] : sel.ids, pub });
    const out = { ...data, public: pub, modes: MON_MODES, formats: MON_FORMATS, refreshMin: MON_REFRESH_MIN, notice: pub ? MON_PUBLIC_NOTICE : '내부 표시 모드: 사내 사용자 화면 전용입니다. 외부인이 볼 수 있는 곳에서는 공개 표시 모드를 쓰세요.', scope: isSiteUser(req.user) ? '내 사업장' : sel.all ? '전체 사업장' : `${sel.ids.length}개 사업장` };
    MON_CACHE.set(key, { at: Date.now(), data: out }); if (MON_CACHE.size > 100) MON_CACHE.delete(MON_CACHE.keys().next().value);
    res.json({ ...out, cache: false });
  }));
}
