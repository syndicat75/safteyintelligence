// 2-C — 법령 변경사항 당사 적용 검토 절차·사내 영향표, 재해사례 활용(파생 자료 등록)
// 원칙
// - 담당자 결정(적용 여부·사내 영향 판단·검토 의견)은 AI 재분석·자동 수집으로 덮어쓰지 않는다(별도 저장).
// - 원문이 바뀌면 기존 검토결과는 보존하고 "재검토 필요"만 표시한다.
// - 사내 문서를 실제로 읽지 않았으므로 "위반·미흡"으로 단정하지 않는다(규칙 기반 후보는 "추가 확인 필요"까지만).
// - 파생 자료(위험성평가 검토·업무·체크리스트 초안 등)는 원본과 연결하고, 같은 원본·같은 종류는 중복 생성하지 않는다.
import { OPT, titleOf, kstToday } from '../shared/schema.js';
import { hash, findMasters, textOf } from '../shared/match.js';
import { computeImpact } from '../shared/impact.js';
import { similarCandidates, incidentText, checklistDraftItems } from '../shared/similar.js';
import { allRecords, getRecord, createRecord, updateRecord, addHistory, link, commit, now } from './store.js';
import { impactContext } from './impact.js';

const DOC_KINDS = OPT.regDocKinds.filter((k) => k !== '기타 관리문서');
const PRE_NOTICE = ['입법예고', '행정예고'];

// 검토 기준 해시: 원문·조문·일자만(진행 단계·담당자 입력 제외)
export function reviewHashOf(rec) {
  const d = rec.data || {};
  return hash([d.title, d.articles, d.before, d.after, d.annexChanges, d.effectiveAt, d.promulgatedAt, d.target].map((x) => x || '').join('|'));
}

export function workflowState(rec) {
  const wf = rec.data.workflow || null;
  const stepIdx = wf ? OPT.lawWorkflow.indexOf(wf.step) : -1;
  const recheck = !!(wf && wf.hashAt && wf.hashAt !== reviewHashOf(rec));
  return { workflow: wf, stepIdx, recheck, preNotice: PRE_NOTICE.includes(rec.data.lawStatus) };
}

// 사내 영향 분석표(17개 항목): 규칙 기반 후보 + 담당자 판단(별도)
export function docImpactRows(rec) {
  const rule = computeImpact(rec, impactContext(rec));
  const regdocs = allRecords({ type: 'regdoc' });
  const saved = rec.data.docImpact || {};
  const hitKinds = new Map((rule.docRows || []).map((r) => [r.kind, r]));
  const artHits = new Map((rule.regdocs || []).map((r) => [r.id, r]));
  return DOC_KINDS.map((kind) => {
    const docs = regdocs.filter((d) => d.data.docKind === kind).map((d) => ({ id: d.id, code: d.code, title: d.data.title, docNo: d.data.docNo, articleHit: !!artHits.get(d.id) && artHits.get(d.id).reason.startsWith('관련 조문') }));
    let suggested; let reason;
    if (hitKinds.has(kind)) {
      if (!docs.length) { suggested = '관련 문서 미등록'; reason = '원문에 관련 표현이 있으나 해당 사내 문서가 등록되지 않음'; }
      else if (docs.some((d) => d.articleHit)) { suggested = '일부 변경 검토'; reason = '등록 문서의 관련 조문과 변경 조문이 일치(문서 내용은 읽지 않음)'; }
      else { suggested = '추가 확인 필요'; reason = '원문에 관련 표현 있음 — 문서 내용 대조 필요'; }
    } else { suggested = '영향 없음'; reason = '원문에 관련 표현 없음(규칙 추정)'; }
    const s = saved[kind] || null;
    return { kind, suggested, reason, docs, decided: s };
  });
}

export function setDocImpact(rec, { kind, state, note = '', docIds = [] }, userId) {
  if (!DOC_KINDS.includes(kind)) throw Object.assign(new Error('알 수 없는 사내 문서 항목입니다.'), { status: 400 });
  if (state && !OPT.docImpact.includes(state)) throw Object.assign(new Error('영향 판단 값이 올바르지 않습니다.'), { status: 400 });
  const prev = rec.data.docImpact || {};
  const before = prev[kind]?.state || '';
  const next = { ...prev };
  if (!state) delete next[kind];
  else next[kind] = { state, note: String(note || '').slice(0, 2000), docIds: (Array.isArray(docIds) ? docIds : []).map(Number).filter((id) => getRecord(id)?.type === 'regdoc'), by: userId, at: now(), hashAt: reviewHashOf(rec) };
  const r = updateRecord(rec.id, {}, { userId, extra: { docImpact: next }, noHistory: true });
  addHistory(rec.id, userId, 'doc-impact', [{ field: `사내 영향: ${kind}`, from: before, to: state || '(판단 취소)' }]);
  return r;
}

// 8단계 검토 절차. 앞 단계로 되돌리기는 자유, 앞으로는 한 단계씩(첫 단계 "AI 분석 완료"는 건너뛸 수 있음)
export function advanceWorkflow(rec, { step, note = '', basis = '', fileIds = [], decision, siteIds }, userId) {
  const steps = OPT.lawWorkflow;
  const to = steps.indexOf(step);
  if (to < 0) throw Object.assign(new Error('알 수 없는 검토 단계입니다.'), { status: 400 });
  const st = workflowState(rec);
  const from = st.stepIdx;
  if (to > from + 1 && !(from === -1 && to === 1)) throw Object.assign(new Error(`'${steps[from + 1] || steps[0]}' 단계를 먼저 기록하세요(단계 건너뛰기 불가).`), { status: 400 });
  const patch = {};
  const entry = { step, from: from >= 0 ? steps[from] : '', to: step, by: userId, at: now(), note: String(note || '').slice(0, 4000), basis: String(basis || '').slice(0, 2000), fileIds: (Array.isArray(fileIds) ? fileIds : []).map(Number).filter(Boolean) };
  if (step === '적용 여부 결정') {
    if (!OPT.finalDecision.includes(decision)) throw Object.assign(new Error('적용 여부(적용/일부 적용/미적용/보류)를 선택하세요.'), { status: 400 });
    patch.finalDecision = decision;
    entry.decision = decision;
    entry.beforeDecision = rec.data.finalDecision || '';
    if (st.preNotice) entry.preliminary = true; // 예고 단계 — 확정 의무가 아님(잠정 결정)
  }
  if (step === '대상 사업장 선정') {
    const ids = (Array.isArray(siteIds) ? siteIds : []).map(Number).filter((id) => getRecord(id)?.type === 'site' && !getRecord(id).deletedAt);
    if (!ids.length && rec.data.finalDecision !== '미적용') throw Object.assign(new Error('대상 사업장을 1곳 이상 선택하세요.'), { status: 400 });
    patch.targetSites = ids;
    entry.sites = ids;
  }
  if (step === '최종 완료') patch.responseDone = true;
  const wf = rec.data.workflow || { log: [] };
  const workflow = { step, log: [...(wf.log || []), entry].slice(-200), hashAt: reviewHashOf(rec), updatedAt: entry.at };
  if (patch.finalDecision && rec.data.reviewStatus !== '검토 완료') patch.reviewStatus = '검토 중';
  const r = updateRecord(rec.id, patch, { userId, action: 'workflow', extra: { workflow } });
  addHistory(rec.id, userId, 'workflow', [{ field: '검토 단계', from: entry.from, to: step }]);
  return r;
}

// ---- 파생 자료(사고사례·법령 변경 활용 버튼) ----
export const DERIVE_KINDS = {
  ra: { label: '위험성평가 검토', type: 'ra' },
  inspect: { label: '특별점검', type: 'task' },
  task: { label: '후속조치', type: 'task' },
  checklist: { label: '체크리스트 초안', type: 'checklist' },
  tbm: { label: 'TBM 자료 초안', type: 'content' },
  edu: { label: '교육자료 제작 주제', type: 'content' },
  important: { label: '중요 정보 등록', type: null },
  monthly: { label: '월간보고서 반영', type: null },
};
const DERIVE_FROM = { incident: Object.keys(DERIVE_KINDS), law_change: ['ra', 'task', 'checklist', 'edu', 'important', 'monthly'], info: ['ra', 'task', 'checklist', 'edu', 'important', 'monthly'] };

export function derivedOf(source) {
  const out = {};
  for (const r of allRecords()) {
    const o = r.data?.origin;
    if (o && o.id === source.id && DERIVE_KINDS[o.kind]) (out[o.kind] = out[o.kind] || []).push({ id: r.id, code: r.code, type: r.type, title: titleOf(r) });
  }
  return out;
}

export async function deriveRecord(source, kind, userId, { month } = {}) {
  const def = DERIVE_KINDS[kind];
  if (!def || !(DERIVE_FROM[source.type] || []).includes(kind)) throw Object.assign(new Error('이 자료에서 사용할 수 없는 기능입니다.'), { status: 400 });
  const d = source.data;
  const title = titleOf(source).replace(/^\[DEMO\]\s*/, '');
  const basis = `원본: ${source.code} ${title}`;
  if (kind === 'important') {
    if (d.priority === '긴급' || d.priority === '중요') return { duplicate: true, record: source };
    const r = updateRecord(source.id, { priority: '중요' }, { userId, action: 'derive-important' });
    return { record: r };
  }
  if (kind === 'monthly') {
    const m = /^\d{4}-\d{2}$/.test(month || '') ? month : kstToday().slice(0, 7);
    const list = Array.isArray(d.reportMonths) ? d.reportMonths : [];
    if (list.includes(m)) return { duplicate: true, record: source, month: m };
    const r = updateRecord(source.id, {}, { userId, extra: { reportMonths: [...list, m].slice(-24) }, noHistory: true });
    addHistory(source.id, userId, 'report-flag', [{ field: '월간보고서 반영', from: '', to: m }]);
    return { record: r, month: m };
  }
  const exists = allRecords({ type: def.type }).find((r) => r.data?.origin?.id === source.id && r.data.origin.kind === kind);
  if (exists) return { duplicate: true, record: exists };
  const srcText = source.type === 'incident' ? incidentText(source) : `${textOf(source)} ${d.after || ''} ${d.keyChanges || ''}`;
  const cands = similarCandidates(srcText);
  const masters = findMasters(srcText, [...allRecords({ type: 'process' }), ...allRecords({ type: 'equipment' }), ...allRecords({ type: 'hazard' })]);
  const mNames = (t) => masters.filter((m) => m.type === t).map((m) => m.name);
  const imp = allRecords({ type: 'impact' }).find((r) => r.data.targetId === source.id);
  const siteIds = [...new Set([...(d.targetSites || []), ...(imp?.data.siteIds || [])].map(Number))];
  const siteNames = siteIds.map((i) => getRecord(i)).filter((r) => r && !r.deletedAt).map((r) => r.data.name);
  const reason = source.type === 'incident' ? '동종·유사 업종 재해사례 발생' : source.type === 'law_change' ? `법령 변경(${d.changeType || '개정'}) — 시행 ${d.effectiveAt || '미정'}` : '신규 안전보건 정보';
  const prepDue = /^\d{4}-\d{2}-\d{2}$/.test(d.companyApplyAt || '') ? d.companyApplyAt : '';
  const candText = (key) => [...new Set(cands.flatMap((c) => c[key]))];
  const origin = { id: source.id, code: source.code, type: source.type, kind, at: now() };
  const common = { industries: (d.industries || []).filter((i) => OPT.industries.includes(i)), priority: OPT.priority.includes(d.priority) ? d.priority : '일반' };
  let type = def.type; let data;
  if (kind === 'ra') {
    const line = (k, v) => `■ ${k}: ${v || '담당자 확인 필요'}`;
    data = { title: `[검토] ${title}`.slice(0, 200), section: '수시위험성평가', ...common, reviewFlag: true, url: d.url || '', dueAt: prepDue,
      content: [
        '위험성평가 검토 초안(자동 작성) — 위험성 수준(빈도·강도)은 자동 산정하지 않음 — 담당자가 현장 확인 후 결정합니다.',
        line('검토 사유', reason), line('관련 원문', `${basis}${d.url ? ` (${d.url})` : ''}`),
        line('대상 사업장', siteNames.length ? `${siteNames.join(', ')} (영향 분석·대상 사업장 기준 후보)` : ''),
        line('공정', mNames('process').join(', ') || d.process), line('설비', mNames('equipment').join(', ') || d.equipmentText),
        line('유해·위험요인', [...new Set([...mNames('hazard'), d.accidentType].filter(Boolean))].join(', ')),
        line('예상 재해 형태', d.accidentType), line('기존 안전대책 확인사항', '현장에서 현재 대책의 설치·운영 여부를 확인(기존 대책이 있다고 가정하지 않음)'),
        line('추가 감소대책 후보', [...candText('tech'), ...candText('admin')].join(', ')), line('수시위험성평가 필요성', `담당자 판단${candText('ra').length ? ` — 검토 후보 작업: ${candText('ra').join(', ')}` : ''}`),
        line('근로자 참여', '해당 작업 근로자 의견 청취·참여 방법 지정 필요'), line('담당자', '지정 필요'), line('검토 기한', prepDue ? `${prepDue} (사내 적용 준비기한)` : ''),
      ].join('\n') };
  } else if (kind === 'inspect' || kind === 'task') {
    data = { title: `${kind === 'inspect' ? '[특별점검]' : '[후속조치]'} ${title}`.slice(0, 200), ...common, status: '미착수', startAt: kstToday(),
      taskType: source.type === 'law_change' ? '법령 적용 검토' : '현장 적용 검토',
      workKind: kind === 'inspect' ? '특별 안전점검' : source.type === 'law_change' ? '법령 개정 대응' : '기타',
      relatedLaw: source.type === 'law_change' ? `${getRecord(d.lawId)?.data.name || ''} ${d.articles || ''}`.trim() : '',
      memo: [basis, kind === 'inspect' && candText('site').length ? `현장 확인 후보: ${candText('site').join(', ')}` : ''].filter(Boolean).join('\n'),
      subtasks: kind === 'inspect' ? candText('site').slice(0, 15).map((text) => ({ text, done: false })) : [] };
  } else if (kind === 'checklist') {
    const items = checklistDraftItems(source, srcText);
    data = { title: `[초안] ${title} 관련 점검`.slice(0, 200), ctype: source.type === 'law_change' ? '신규 법령 적용 검토' : '기타', isTemplate: false,
      memo: `${basis}\n자동 생성 초안 — 확정 체크리스트가 아니며(기존 확정 체크리스트를 덮어쓰지 않음) 담당자 검토 후 항목·기준·주기를 정하세요. 결과는 모두 '미확인'.${items.length ? '' : '\n규칙상 점검 후보 항목을 찾지 못했습니다 — 항목을 직접 추가하세요.'}`, items };
  } else if (kind === 'tbm' || kind === 'edu') {
    const eduType = kind === 'tbm' ? 'TBM 자료' : source.type === 'law_change' ? '법령 개정 안내교육' : source.type === 'incident' ? '사고사례 공유교육' : '정기 안전보건교육';
    const ctype = OPT.contentTypes?.includes(eduType) ? eduType : kind === 'tbm' ? 'TBM 자료' : '정기 안전보건교육';
    data = { title: `${kind === 'tbm' ? '[TBM 초안]' : '[교육 주제]'} ${title}`.slice(0, 200), contentType: ctype, status: '주제 발굴', ...common,
      purpose: [`교육 유형 후보: ${eduType}`, `교육 필요성: ${reason}`, source.type === 'incident' ? `유사 재해 예방(${d.accidentType || '재해형태 확인 필요'})` : '변경 내용 안내 및 현장 적용'].join('\n'),
      audience: [mNames('process').length ? `${mNames('process').join(', ')} 작업자` : '', '관리감독자'].filter(Boolean).join(', ') + ' (후보)',
      message: [`관련 공정·설비: ${[...mNames('process'), ...mNames('equipment')].join(', ') || '담당자 확인'}`,
        (kind === 'tbm' ? [...candText('tech'), ...candText('admin')] : candText('edu')).length ? `핵심 내용 후보: ${(kind === 'tbm' ? [...candText('tech'), ...candText('admin')] : candText('edu')).slice(0, 6).join(', ')}` : '',
        source.type === 'incident' ? `관련 사고사례: ${source.code} ${title}` : ''].filter(Boolean).join('\n'),
      laws: source.type === 'law_change' ? `${getRecord(d.lawId)?.data.name || ''} ${d.articles || ''}`.trim() : '',
      planAt: '', dueAt: prepDue,
      review: `자동 생성 주제 — 제작·교육 완료로 처리되지 않음. 권장 시기: ${prepDue ? `${prepDue} 이전(사내 적용 준비기한)` : '담당자 결정'}. 담당자 검토 후 진행` };
  }
  const rec = await createRecord(type, data, { userId, demo: !!source.demo, extra: { origin } });
  link(rec.id, source.id);
  return { record: rec };
}

export function registerReviewRoutes(app, { wrap, requireEditor }) {
  const lawChange = (req, res) => {
    const r = getRecord(req.params.id);
    if (!r || r.deletedAt || r.type !== 'law_change') { res.status(404).json({ error: '법령 변경사항을 찾을 수 없습니다.' }); return null; }
    return r;
  };
  // 조회: 메모리 계산만(AI 호출·추가 읽기 없음)
  app.get('/api/law-changes/:id/review', wrap(async (req, res) => {
    const r = lawChange(req, res); if (!r) return;
    res.json({ ...workflowState(r), rows: docImpactRows(r), steps: OPT.lawWorkflow, derived: derivedOf(r) });
  }));
  app.post('/api/law-changes/:id/workflow', requireEditor, wrap(async (req, res) => {
    const r = lawChange(req, res); if (!r) return;
    const rec = advanceWorkflow(r, req.body || {}, req.user.uid);
    await commit();
    res.json({ record: getRecord(rec.id), ...workflowState(getRecord(rec.id)) });
  }));
  app.put('/api/law-changes/:id/doc-impact', requireEditor, wrap(async (req, res) => {
    const r = lawChange(req, res); if (!r) return;
    const rec = setDocImpact(r, req.body || {}, req.user.uid);
    await commit();
    res.json({ record: getRecord(rec.id), rows: docImpactRows(getRecord(rec.id)) });
  }));
  app.get('/api/records/:id/derived', wrap(async (req, res) => {
    const r = getRecord(req.params.id);
    if (!r || r.deletedAt) return res.status(404).json({ error: '자료를 찾을 수 없습니다.' });
    res.json({ derived: derivedOf(r), kinds: DERIVE_FROM[r.type] || [], similar: r.type === 'incident' ? similarCandidates(incidentText(r)) : [] });
  }));
  app.post('/api/records/:id/derive', requireEditor, wrap(async (req, res) => {
    const r = getRecord(req.params.id);
    if (!r || r.deletedAt) return res.status(404).json({ error: '자료를 찾을 수 없습니다.' });
    const out = await deriveRecord(r, req.body?.kind, req.user.uid, { month: req.body?.month });
    await commit();
    res.json({ ...out, record: getRecord(out.record.id), source: getRecord(r.id), label: DERIVE_KINDS[req.body?.kind]?.label });
  }));
}

export { DOC_KINDS };
