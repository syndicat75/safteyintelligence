// 8단계 5차 8-N 안전보건 인사이트(놓치고 있는 업무 발굴) — 규칙 기반(AI 호출 없음).
// - 사고 예측 수치·위험 점수를 만들지 않는다. 관련성은 '확인이 필요하다'로만 쓰고 인과관계를 단정하지 않는다.
// - 자료가 부족하면 카드를 만들지 않고 '분석하지 못한 항목'에 한계를 적는다(자료 없음 ≠ 문제 없음).
// - 같은 대상은 같은 키로 한 번만 추천한다. 해당 없음·이미 처리함·숨김은 새 근거가 생길 때만 다시 보인다.
import { kstToday } from './schema.js';
import { lawWatch } from './watch8.js';

const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const toD = (s) => new Date(`${s}T00:00:00Z`);
export const addDays = (s, n) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => (isYmd(a) && isYmd(b) ? Math.round((toD(b) - toD(a)) / 86400000) : null);
const kd = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; };
const live = (r) => r && !r.deletedAt;
const formal = (r) => !r.data?.draftState || r.data.draftState === '정식 등록(담당자 확인)';
const T = (r) => r?.data?.title || r?.data?.name || r?.code || '';
const PATH = { law_change: 'changes', incident: 'incidents', task: 'tasks', ppt: 'ppts', content: 'contents', regdoc: 'regdocs', cert: 'certs' };
const rp = (r) => `/${PATH[r.type] || r.type}/${r.id}`;
export const normTitle = (s) => String(s || '').replace(/\[[^\]]*\]/g, '').replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase();
const TASK_DONE = new Set(['완료', '취소']);
const taskClosed = (t) => TASK_DONE.has(t.data.status) || ['최종 완료', '해당 없음 승인', '취소'].includes(t.data.flow);

export const INSIGHT_TYPES = [
  ['repeat', '반복 발생 위험요인'], ['longEquip', '개선기간이 길어지는 설비'], ['lawOpen', '처리되지 않은 법령 변경'], ['staleDoc', '오래 갱신되지 않은 업무자료'],
  ['delay', '반복 지연 업무'], ['incident', '최근 사고사례와 같은 분류의 현장 위험요인'], ['eduIncident', '교육계획과 사고동향 비교'], ['common', '사업장 공통 문제'],
  ['follow', '점검 후 후속조치 누락'], ['material', '교육자료 최신성'], ['dup', '유사 업무 중복'], ['auto', '자동화(반복업무 계획화) 후보'],
];
export const INSIGHT_LABEL = Object.fromEntries(INSIGHT_TYPES);
// 담당자 선택(확인상태). '업무 등록'은 업무를 만들 때만 서버가 기록한다.
export const INSIGHT_CHOICES = [['task', '업무로 등록'], ['more', '추가 분석'], ['seen', '관련자료 확인'], ['later', '나중에 검토'], ['na', '해당 없음'], ['done', '이미 처리함'], ['hide', '추천 숨기기']];
export const INSIGHT_STATUS = { new: '신규', task: '업무 등록', more: '추가 분석', seen: '관련자료 확인', later: '나중에 검토', na: '해당 없음', done: '이미 처리함', hide: '숨김' };
export const INSIGHT_CLOSED = new Set(['na', 'done', 'hide']);
export const INSIGHT_RULES = { longDays: 60, followDays: 14, delayMin: 3, staleDocYears: 3, materialDays: 365, eduIncidentDays: 180, eduIncidentMin: 2, autoMonths: 3 };
export const INSIGHT_NOTICE = '등록된 자료와 업무 이력을 정해진 규칙으로 살펴 놓치기 쉬운 업무를 추천합니다. 사고 발생확률·위험 점수를 계산하지 않으며, 함께 나타난 자료는 관련 가능성일 뿐 원인으로 단정하지 않습니다. 추천 기한은 검토 권장일이며 법정 기한이 아닙니다.';

const card = (o) => ({ evidence: [], data: [], limits: '', site: null, ...o, typeLabel: INSIGHT_LABEL[o.type], evIds: (o.evIds || (o.evidence || []).map((e) => String(e.id || e.link))).map(String) });

// ctx: { today, lists(유형별 볼 수 있는 기록), prio(priorityData 결과 또는 null), edu(cc8_edu 계획), plans(cc8_plan 계획) }
export function buildInsights(ctx) {
  const today = ctx.today || kstToday(); const R = { ...INSIGHT_RULES, ...(ctx.rules || {}) };
  const L = (t) => (ctx.lists?.[t] || []).filter(live);
  const prio = ctx.prio; const out = []; const gaps = [];
  const due = (n) => addDays(today, n);
  const open = prio?.open || [];
  // 1) 반복 발생 위험요인(담당자가 연결한 반복 묶음)
  if (!prio) gaps.push({ type: 'repeat', note: '현장점검 자료를 읽지 못해 반복 위험요인·설비·사고 유사·공통 문제·후속조치 누락을 분석하지 않았습니다.' });
  else if (!prio.counts?.inspections) gaps.push({ type: 'repeat', note: '현장점검 기록이 없어 현장 기반 인사이트(반복·설비·공통 문제·후속조치 누락·사고 유사)를 만들지 않았습니다. 기록이 없다는 것이 위험요인이 없다는 뜻은 아닙니다.' });
  else {
    for (const g of (prio.views?.repeat || []).slice(0, 5)) out.push(card({ type: 'repeat', key: `repeat:${g.link}`, site: g.site, title: `${g.siteName ? `${g.siteName} — ` : ''}${g.target} 반복 발견`,
      evidence: g.evidence.map((e) => ({ id: e.link, label: e.label, link: e.link })), data: [{ label: '반복 발견', value: `${g.repeat}건` }, { label: '개선완료 후 재발 의심', value: `${g.recur || 0}건` }, { label: '마지막 발견', value: g.lastAt || '-' }],
      why: '같은 위험요인이 반복되면 이전 조치가 원인을 다루지 못했을 수 있습니다(원인은 현장에서 확인해야 합니다).', impact: '같은 지적과 개선 요청이 반복되어 업무가 늘고, 남은 위험요인이 오래 유지될 수 있습니다.',
      action: '반복 묶음의 이전 조치 내용 확인 → 근본 원인 검토 또는 특별점검 계획', due: due(14), link: { label: '반복 위험요인 묶음', path: g.link }, limits: '반복 여부는 담당자가 반복 위험요인 화면에서 연결한 묶음 기준입니다.' }));
    // 2) 개선기간이 길어지는 설비
    const byEq = new Map(); for (const o of open) if (o.equipId && o.age != null && o.age >= R.longDays) byEq.set(o.equipId, [...(byEq.get(o.equipId) || []), o]);
    for (const [eq, list] of [...byEq.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 5)) {
      const max = Math.max(...list.map((o) => o.age));
      out.push(card({ type: 'longEquip', key: `equip:${eq}`, site: list[0].site, title: `${list[0].siteName ? `${list[0].siteName} — ` : ''}${list[0].equipName || list[0].equipment || '설비'} 개선 장기화`,
        evidence: list.slice(0, 5).map((o) => ({ id: o.key, label: `${o.name || o.category} (발견 ${o.date}, ${o.age}일 경과)`, link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}` })),
        data: [{ label: `${R.longDays}일 이상 미완료`, value: `${list.length}건` }, { label: '최장 경과', value: `${max}일` }],
        why: `발견 후 ${R.longDays}일이 지나도 개선 확인(승인)이 없는 위험요인이 같은 설비에 남아 있습니다.`, impact: '설비 개선이 늦어지면 같은 설비의 위험요인이 오래 노출됩니다.',
        action: '설비 담당자·완료예정일 확인, 예산·공사 필요 여부 검토', due: due(7), link: { label: '설비 이력', path: `/inspect/equip/${eq}` } }));
    }
  }
  // 3) 처리되지 않은 법령 변경(관련 업무 미등록)
  const lw = lawWatch(ctx.lists || {}, { today });
  const noTask = lw.lists.noTask || [];
  if (noTask.length) {
    const soon = noTask.filter((r) => isYmd(r.effectiveAt) && daysBetween(today, r.effectiveAt) <= 30).length;
    out.push(card({ type: 'lawOpen', key: 'law:noTask', title: `대응이 필요하다고 표시됐지만 관련 업무가 없는 법령 변경 ${lw.counts.noTask}건`,
      evidence: noTask.slice(0, 8).map((r) => ({ id: r.id, label: `${r.code} ${r.title}${r.effectiveAt ? ` (시행 ${r.effectiveAt})` : ''}`, link: r.link })), evIds: noTask.map((r) => String(r.id)),
      data: [{ label: '업무 미등록', value: `${lw.counts.noTask}건` }, { label: '30일 이내 시행(지난 것 포함)', value: `${soon}건` }],
      why: '적용 대상 또는 대응 필요로 표시된 법령 변경에 연결된 업무가 없습니다.', impact: '시행일까지 사내 규정·점검표·교육 반영이 늦어질 수 있습니다.',
      action: '법령별 대응 업무 등록(담당자·기한 지정)', due: due(soon ? 3 : 14), link: { label: '법령·정책 관제(관련 업무 미등록)', path: '/command?tab=trends&view=law' }, limits: '당사 적용 여부는 담당자가 판단한 값 기준입니다.' }));
  }
  // 4) 오래 갱신되지 않은 업무자료(사내 규정·관리문서)
  const regs = L('regdoc').filter((r) => (r.data.status || '사용 중') === '사용 중');
  if (!regs.length) gaps.push({ type: 'staleDoc', note: '사용 중인 사내 규정·관리문서가 등록되지 않아 자료 최신성을 분석하지 않았습니다.' });
  else {
    const stale = regs.filter((r) => (isYmd(r.data.nextReviewAt) ? r.data.nextReviewAt < today : (() => { const base = r.data.revisedAt || r.data.enactedAt || kd(r.updatedAt || r.createdAt); return isYmd(base) && daysBetween(base, today) > R.staleDocYears * 365; })()));
    if (stale.length) out.push(card({ type: 'staleDoc', key: 'doc:stale', title: `검토일이 지났거나 ${R.staleDocYears}년 넘게 개정되지 않은 사내 문서 ${stale.length}건`,
      evidence: stale.slice(0, 8).map((r) => ({ id: r.id, label: `${r.code} ${T(r)} (${isYmd(r.data.nextReviewAt) ? `검토 예정일 ${r.data.nextReviewAt}` : `최종 개정 ${r.data.revisedAt || r.data.enactedAt || '기록 없음'}`})`, link: rp(r) })), evIds: stale.map((r) => String(r.id)),
      data: [{ label: '사용 중 문서', value: `${regs.length}건` }, { label: '검토 필요', value: `${stale.length}건` }],
      why: '정기 검토일이 지났거나 오래 개정 기록이 없습니다.', impact: '바뀐 법령·작업방법이 사내 문서에 반영되지 않았을 수 있습니다.', action: '문서 담당자에게 정기 검토 요청(개정 불필요 시 검토일 갱신)', due: due(30),
      link: { label: '사내 규정·관리문서', path: '/regdocs' }, limits: '검토일이 비어 있으면 최종 개정일(없으면 등록일) 기준입니다.' }));
  }
  // 5) 반복 지연 업무(업무 구분별 기한 초과·기한 후 완료)
  const tasks = L('task'); const yearAgo = addDays(today, -365);
  const late = (t) => isYmd(t.data.dueAt) && t.data.dueAt >= yearAgo && (taskClosed(t) ? (isYmd(t.data.doneAt) && t.data.doneAt > t.data.dueAt) : t.data.dueAt < today);
  const byKind = new Map(); for (const t of tasks) if (isYmd(t.data.dueAt) && t.data.dueAt >= yearAgo && t.data.dueAt <= today) { const k = t.data.workKind || '(업무 구분 없음)'; const g = byKind.get(k) || { all: [], late: [] }; g.all.push(t); if (late(t)) g.late.push(t); byKind.set(k, g); }
  for (const [k, g] of byKind) if (g.late.length >= R.delayMin) out.push(card({ type: 'delay', key: `delay:${k}`, title: `'${k}' 업무 지연 반복(최근 1년 ${g.late.length}건)`,
    evidence: g.late.slice(0, 8).map((t) => ({ id: t.id, label: `${t.code} ${T(t)} (기한 ${t.data.dueAt}${t.data.doneAt ? `, 완료 ${t.data.doneAt}` : ', 미완료'})`, link: rp(t) })), evIds: g.late.map((t) => String(t.id)),
    data: [{ label: '기한이 든 업무', value: `${g.all.length}건` }, { label: '지연(기한 초과·기한 후 완료)', value: `${g.late.length}건` }],
    why: '같은 구분의 업무가 여러 번 기한을 넘겼습니다.', impact: '기한 설정·담당 인력·처리 절차에 맞지 않는 부분이 있을 수 있습니다(원인은 확인 필요).', action: '지연 사유 확인, 기한 산정 기준·담당 배분 재검토', due: due(30),
    link: { label: '업무 후속관리', path: '/tasks/followup' } }));
  // 6) 최근 사고사례와 같은 위험 분류의 현장 위험요인
  if (prio?.counts?.inspections) for (const x of (prio.views?.incident || []).filter((x) => x.related > 0).slice(0, 5)) {
    const inc = x.incidents[0]; if (!inc) continue;
    out.push(card({ type: 'incident', key: `inc:${inc.id}`, title: `최근 ${inc.type} 사고사례와 같은 분류의 미완료 위험요인`,
      evidence: [{ id: `i${inc.id}`, label: `사고사례 ${inc.code} ${inc.title} (${inc.date})`, link: inc.link }, ...x.evidence.map((e) => ({ id: e.link, label: e.label, link: e.link }))],
      data: [{ label: '같은 분류 미완료 위험요인', value: `${x.evidence.length}건 이상` }],
      why: '최근 사고사례와 같은 위험 분류의 위험요인이 당사 현장에 미완료로 남아 있습니다.', impact: '같은 유형의 위험이 현장에 남아 있는지 우선 확인할 필요가 있습니다.',
      action: '해당 위험요인 현장 확인, 사고사례 예방대책과 비교', due: due(7), link: { label: '사고예방 우선순위(유사사고)', path: '/inspect/priority' }, limits: '위험 분류가 같다는 뜻이며 같은 원인이나 같은 결과를 뜻하지 않습니다.' }));
  }
  // 7) 교육계획과 사고동향(최근 사고 유형이 올해 교육 주제에 없는지)
  const year = Number(today.slice(0, 4));
  const plans = (ctx.edu || []).filter((p) => !p.deletedAt && Number(p.year) === year);
  const incs = L('incident').filter((r) => formal(r) && r.data.accidentType && (() => { const d = r.data.occurredAt || kd(r.createdAt); return isYmd(d) && daysBetween(d, today) >= 0 && daysBetween(d, today) <= R.eduIncidentDays; })());
  if (!plans.length) gaps.push({ type: 'eduIncident', note: `${year}년 교육계획이 없어 사고동향과 비교하지 않았습니다(교육계획 미등록).` });
  else if (!incs.length) gaps.push({ type: 'eduIncident', note: `최근 ${R.eduIncidentDays}일 정식 등록 사고사례가 없어 교육계획과 비교하지 않았습니다.` });
  else {
    const byType = new Map(); for (const r of incs) byType.set(r.data.accidentType, [...(byType.get(r.data.accidentType) || []), r]);
    const text = plans.map((p) => `${p.topic || ''} ${p.note || ''}`).join(' ');
    for (const [type, list] of byType) {
      const words = String(type).split(/[·\s]/).filter(Boolean);
      if (list.length < R.eduIncidentMin || words.some((w) => text.includes(w))) continue;
      out.push(card({ type: 'eduIncident', key: `edu:${type}`, title: `최근 '${type}' 사고사례 ${list.length}건 — 올해 교육계획 주제에 없음`,
        evidence: list.slice(0, 6).map((r) => ({ id: r.id, label: `${r.code} ${T(r)} (${r.data.occurredAt || kd(r.createdAt)})`, link: rp(r) })), evIds: list.map((r) => String(r.id)),
        data: [{ label: `최근 ${R.eduIncidentDays}일 사고사례`, value: `${list.length}건` }, { label: `${year}년 교육계획`, value: `${plans.length}건` }],
        why: '최근 반복된 사고 유형이 올해 교육계획 주제·비고에서 찾아지지 않습니다.', impact: '해당 유형 교육 필요 여부를 담당자가 판단해야 합니다(교육 부족이 사고 원인이라는 뜻이 아님).',
        action: '교육계획에 해당 주제 반영 여부 검토', due: due(30), link: { label: '연간 교육계획', path: '/command?tab=raedu&view=edu' }, limits: '교육 주제 낱말 일치로만 비교합니다. 다른 이름으로 계획된 교육은 찾지 못할 수 있습니다.' }));
    }
  }
  // 8) 사업장 공통 문제(같은 위험 분류 미완료가 여러 사업장에)
  if (prio?.counts?.inspections) {
    const byCat = new Map(); for (const o of open) if (o.category && o.site) { const g = byCat.get(o.category) || { sites: new Map(), list: [] }; g.sites.set(Number(o.site), o.siteName); g.list.push(o); byCat.set(o.category, g); }
    for (const [cat, g] of [...byCat.entries()].filter(([, g]) => g.sites.size >= 2).sort((a, b) => b[1].sites.size - a[1].sites.size).slice(0, 5)) out.push(card({ type: 'common', key: `common:${cat}`, title: `${g.sites.size}개 사업장 공통 미완료 — ${cat}`,
      evidence: g.list.slice(0, 6).map((o) => ({ id: o.key, label: `${o.siteName} ${o.name || cat} (${o.date})`, link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}` })), evIds: g.list.map((o) => o.key),
      data: [{ label: '사업장', value: `${g.sites.size}곳(${[...g.sites.values()].join('·')})` }, { label: '미완료', value: `${g.list.length}건` }],
      why: '같은 위험 분류의 미완료 위험요인이 여러 사업장에 있습니다.', impact: '본사 차원의 공통 기준(표준 조치·점검표)으로 한 번에 다루는 편이 나을 수 있습니다.', action: '공통 개선 기준 마련 또는 전 사업장 업무지시 검토', due: due(30),
      link: { label: '업무지시 관제', path: '/command?tab=today&w=orders' } }));
  }
  // 9) 점검 이후 후속조치 누락(개선요청·업무 모두 없음)
  if (prio?.counts?.inspections) {
    const miss = open.filter((o) => !o.improveId && !o.taskId && o.age != null && o.age >= R.followDays);
    if (miss.length) out.push(card({ type: 'follow', key: 'follow:missing', title: `발견 후 ${R.followDays}일이 지나도 개선요청·업무가 없는 위험요인 ${miss.length}건`,
      evidence: miss.slice(0, 8).map((o) => ({ id: o.key, label: `${o.siteName || '사업장 미지정'} ${o.name || o.category} (${o.date})`, link: `/inspect/${o.insId}` })), evIds: miss.map((o) => o.key),
      data: [{ label: '후속조치 없음', value: `${miss.length}건` }, { label: '사업장', value: `${new Set(miss.map((o) => o.siteName || '미지정')).size}곳` }],
      why: '점검에서 발견했지만 개선 요청이나 업무로 이어지지 않았습니다.', impact: '발견만 되고 조치되지 않은 위험요인이 남을 수 있습니다.', action: '개선 요청 또는 해당 없음 판단 기록', due: due(7), link: { label: '개선조치 현황', path: '/inspect/actions' } }));
  }
  // 10) 교육자료 최신성
  const mats = [...L('ppt').filter((r) => ['검토 완료', '자료실 등록'].includes(r.data.status)), ...L('content').filter((r) => ['제작 완료', '배포 완료'].includes(r.data.status))];
  if (!mats.length) gaps.push({ type: 'material', note: '완성된 교육자료(교육 PPT·콘텐츠)가 없어 최신성을 분석하지 않았습니다.' });
  else {
    const old = mats.filter((r) => { const d = kd(r.updatedAt || r.createdAt); return isYmd(d) && daysBetween(d, today) > R.materialDays; });
    if (old.length) {
      const oldest = old.map((r) => kd(r.updatedAt || r.createdAt)).sort()[0];
      const lawsSince = L('law_change').filter((r) => formal(r) && isYmd(r.data.effectiveAt) && r.data.effectiveAt >= oldest && r.data.effectiveAt <= today).length;
      out.push(card({ type: 'material', key: 'material:stale', title: `${Math.round(R.materialDays / 30)}개월 넘게 갱신되지 않은 교육자료 ${old.length}건`,
        evidence: old.slice(0, 8).map((r) => ({ id: r.id, label: `${r.code} ${T(r)} (최종 수정 ${kd(r.updatedAt || r.createdAt)})`, link: rp(r) })), evIds: old.map((r) => String(r.id)),
        data: [{ label: '완성 교육자료', value: `${mats.length}건` }, { label: '갱신 필요 검토', value: `${old.length}건` }, { label: `${oldest} 이후 시행된 법령 변경`, value: `${lawsSince}건(관련 여부 확인 필요)` }],
        why: '오래된 교육자료에는 이후 바뀐 법령·사례가 반영되지 않았을 수 있습니다.', impact: '교육 내용이 현재 기준과 다를 수 있습니다.', action: '자료별 최신성 확인 후 개정 또는 확인일 기록', due: due(30), link: { label: '교육 PPT', path: '/ppts' } }));
    }
  }
  // 11) 유사 업무 중복(처리 중인 같은 제목·같은 사업장 업무가 둘 이상)
  const openTasks = tasks.filter((t) => !taskClosed(t));
  const byNorm = new Map(); for (const t of openTasks) { const n = normTitle(t.data.title); if (n.length < 4) continue; const k = `${n}|${t.data.site || ''}`; byNorm.set(k, [...(byNorm.get(k) || []), t]); }
  for (const [k, list] of byNorm) {
    const ids = new Set(list.map((t) => t.id)); const indep = list.filter((t) => !ids.has(Number(t.data.parentTask)));
    if (indep.length < 2) continue;
    out.push(card({ type: 'dup', key: `dup:${k}`, site: list[0].data.site || null, title: `처리 중인 같은 업무 ${indep.length}건 — ${T(list[0])}`,
      evidence: indep.slice(0, 6).map((t) => ({ id: t.id, label: `${t.code} ${T(t)} (기한 ${t.data.dueAt || '없음'}, ${t.data.status || '상태 없음'})`, link: rp(t) })),
      data: [{ label: '같은 제목(공백·기호 무시)', value: `${indep.length}건` }],
      why: '제목과 사업장이 같은 처리 중 업무가 여러 건 있습니다.', impact: '같은 일을 두 번 하거나 처리 결과가 나뉠 수 있습니다.', action: '하나로 합치거나 서로 다른 업무면 제목을 구분', due: due(7), link: { label: '업무 목록', path: '/tasks?open=1' } }));
  }
  // 12) 자동화 후보(계획에 없이 여러 달 반복 등록된 업무)
  const planned = new Set((ctx.plans || []).filter((p) => !p.deletedAt).map((p) => normTitle(p.title)));
  const byRep = new Map(); for (const t of tasks) { const d = kd(t.createdAt); if (!isYmd(d) || d < yearAgo || t.data.planRef || t.data.parentTask) continue; const n = normTitle(t.data.title); if (n.length < 4 || planned.has(n)) continue; byRep.set(n, [...(byRep.get(n) || []), t]); }
  for (const [n, list] of byRep) {
    const months = [...new Set(list.map((t) => kd(t.createdAt).slice(0, 7)))].sort();
    if (months.length < R.autoMonths) continue;
    out.push(card({ type: 'auto', key: `auto:${n}`, title: `여러 달 반복 등록된 업무 — ${T(list[0])}(${months.length}개월)`,
      evidence: list.slice(-6).map((t) => ({ id: t.id, label: `${t.code} ${T(t)} (등록 ${kd(t.createdAt)})`, link: rp(t) })), evIds: list.map((t) => String(t.id)),
      data: [{ label: '등록 월', value: months.join(', ') }],
      why: '같은 업무를 매번 손으로 만들고 있습니다.', impact: '연간 업무계획의 반복업무로 두면 회차가 자동으로 잡혀 빠뜨림을 줄일 수 있습니다.', action: '연간 업무계획에 반복업무로 등록 검토', due: due(30),
      link: { label: '연간 업무계획', path: '/command?tab=today&w=plan' }, limits: '제목이 같으면 같은 업무로 봅니다(공백·기호·대괄호 머리말 무시).' }));
  }
  const order = Object.fromEntries(INSIGHT_TYPES.map(([k], i) => [k, i]));
  out.sort((a, b) => String(a.due).localeCompare(String(b.due)) || order[a.type] - order[b.type]);
  return { items: out, gaps };
}

// 저장된 확인상태 적용: 닫힌 추천은 새 근거가 없으면 숨기고, 새 근거가 생기면 다시 '신규'로 보인다.
export function applyInsightStates(items, states = {}) {
  return items.map((it) => {
    const s = states[it.key];
    if (!s) return { ...it, status: 'new', newEvidence: [] };
    const known = new Set(s.evIds || []); const fresh = it.evIds.filter((id) => !known.has(id));
    if (INSIGHT_CLOSED.has(s.status)) return fresh.length ? { ...it, status: 'new', reopened: true, prevStatus: s.status, newEvidence: fresh } : { ...it, status: s.status, hidden: true, newEvidence: [] };
    return { ...it, status: s.status, newEvidence: fresh };
  });
}
export function insightCounts(items) {
  const c = { total: 0, byType: {}, byStatus: {} };
  for (const it of items) { if (it.hidden) continue; c.total += 1; c.byType[it.type] = (c.byType[it.type] || 0) + 1; c.byStatus[it.status] = (c.byStatus[it.status] || 0) + 1; }
  return c;
}
