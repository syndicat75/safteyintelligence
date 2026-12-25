export const qualityOptions=['매우 유용함','유용함','보통','관련성 낮음','잘못된 분석','원문 근거 부족','중복된 추천','법령 해석 오류 의심','기타 의견'];
// AI 업무 추천(통합) — 이미 저장된 분석 결과에서 "실제로 조치가 필요한 항목"만 골라 하나의 목록으로 만든다.
// 원칙
// - Gemini를 다시 호출하지 않는다. 자동수집 AI 분석·법령 AI 분석·당사 영향 분석·문서 대조·재해사례 구조화·심사 일정 등 저장된 값만 사용.
// - 같은 추천은 고정 키(원본 자료 ID + 종류 + 제목 해시)로 식별 → 날짜가 바뀌어도 처리 전이면 계속 '미처리'.
// - 처리 상태는 원본 자료의 data.recState[key]에 저장(서버 /api/recs/action). 기존 '추천 과제 확정/제외' 기록과
//   원본에서 파생된 업무(origin)도 처리 이력으로 인정(소급 반영, 데이터 변경 없음).
// - 기한·실행방법 중 AI 값이 없는 부분은 '규칙 기반'으로 표시하고, 법령·조문은 저장된 원문/분석값에 있는 것만 쓴다.
import { hash } from './match.js';

export const REC_CATS = ['회사 차원 대응사항', '본사 안전보건 담당자 업무', '사업장 담당자 업무', '법령 개정 대응', '위험성평가 관련 업무', '안전점검 관련 업무', '교육 및 콘텐츠 제작', '사내 규정 개정', '경영진 보고 필요사항', '추가 확인 및 모니터링'];
export const REC_SOURCES = ['자동수집 정보 AI 분석', '당사 영향 분석 권장사항', '법령 변경사항 대응 필요사항', '사업장별 영향 분석', '산업재해 유사사고 예방대책', '위험성평가 반영 검토', '인정·재인정 심사 준비사항', '사내 규정 및 문서 개정 필요사항', '교육자료 제작 권장사항', '특별점검 권장사항'];
export const REC_STATUS = ['미처리', '담당자 지정', '업무 등록', '조치 요청', '진행 중', '검토 완료', '완료', '해당 없음', '보류'];
// 4.5-G 끝난 상태: 원본이 바뀌면 '변경 재검토'를 안내한다
export const REC_CLOSED = ['검토 완료', '완료', '해당 없음'];
export const REC_OPEN = ['미처리', '담당자 지정'];
export const REC_PERIODS = [['open', '전체 미처리 추천'], ['today', '오늘 생성된 추천'], ['7d', '최근 7일'], ['30d', '최근 30일'], ['month', '이번 달'], ['all', '전체 기간'], ['custom', '사용자 지정']];
export const REC_ACTIONS = {
  task: '업무 등록', assign: '담당자 지정', siteReq: '사업장별 조치요청', draft: '공문 초안 작성', checklist: '점검표 생성', ra: '위험성평가 검토 등록',
  edu: '교육자료 제작', calendar: '캘린더 등록', done: '검토 완료', na: '해당 없음', hold: '보류', reopen: '미처리로 되돌리기',
  // 3.5-E 추가 전환
  tbm: 'TBM 자료 등록', notice: '사내 공지 초안', ruleRev: '사내 규정 개정 검토 업무', exec: '경영진 보고 항목 지정', link: '기존 자료와 연결',
  reanalyze: 'AI 재분석 요청', confirm: '담당자 확정', feedback: 'AI 결과 평가',
  // 4.5-G
  progress: '진행 중', complete: '완료', snooze: '나중에 알림',
};
// 상태(status)를 바꾸지 않는 처리: 확정·평가·연결·보고 지정·재분석 요청·초안
export const REC_META_ACTIONS = ['confirm', 'feedback', 'link', 'exec', 'reanalyze', 'draft', 'notice', 'snooze'];
// 4.5-G 원본 변경 감지용 서명: 제목·근거·공식 날짜·원문 변경 여부·AI 분석 시각. 같으면 같은 추천(반복 생성 안 함)
export const recSig = (r) => [r.title, r.reason, r.facts?.effectiveAt, r.facts?.promulgatedAt, r.facts?.publishedAt, r.sourceChanged ? 1 : 0, r.aiAt || ''].join('|');
const PRI = { 긴급: 4, 중요: 3, 일반: 2, 참고: 1 };
// 3.5-E 대응 우선순위(P1~P4)와 법적 구분은 서로 다른 축이다. 우선순위는 '얼마나 빨리', 법적 구분은 '어떤 성격의 근거인가'.
export const REC_P = {
  P1: { label: 'P1 즉시 대응', pri: '긴급', help: '사고·시행 임박 등 즉시 확인과 조치가 필요한 항목' },
  P2: { label: 'P2 단기 대응', pri: '중요', help: '2주 안팎으로 검토·조치 계획이 필요한 항목' },
  P3: { label: 'P3 계획 반영', pri: '일반', help: '정기 업무·교육·점검 계획에 반영할 항목' },
  P4: { label: 'P4 참고', pri: '참고', help: '참고·모니터링 항목' },
};
export const pOf = (priority) => Object.keys(REC_P).find((k) => REC_P[k].pri === priority) || 'P3';
// 법적 구분: '법적 의무'와 '당사 비해당'은 담당자 결정(법령 적용 검토 '적용'/'미적용' 또는 확정 처리)으로만 표시한다.
export const REC_LEGAL = ['법적 의무', '적용 여부 확인 필요', '행정기관 권고', '사내 개선 권고', '교육 및 전파 권장', '단순 참고', '당사 비해당', '판단자료 부족'];
export const LEGAL_HELP = {
  '법적 의무': '담당자가 법령 적용 검토에서 \'적용\'으로 결정했거나 확정한 항목',
  '적용 여부 확인 필요': '법령·고시와 관련되지만 당사 적용 여부를 아직 담당자가 결정하지 않은 항목(AI 추정)',
  '행정기관 권고': '고용노동부·안전보건공단 등의 지침·공지·감독 동향에 따른 권고(법적 의무 아님)',
  '사내 개선 권고': '재해사례·기술자료 등에서 도출한 자율 개선 권고',
  '교육 및 전파 권장': '교육·TBM·게시물로 전파를 권장하는 항목',
  '단순 참고': '조치보다는 참고·모니터링 성격',
  '당사 비해당': '담당자가 당사에 해당하지 않는다고 결정한 항목',
  '판단자료 부족': '근거 문장이 없거나 원문 확인이 필요해 성격을 판단할 수 없는 항목',
};
const LEGAL_BY_CAT = { '법령 변경': '적용 여부 확인 필요', '입법·행정예고': '적용 여부 확인 필요', '고시·지침': '행정기관 권고', '정책·감독 동향': '행정기관 권고', '기관 공지': '행정기관 권고', '재해사례': '사내 개선 권고', '기술자료': '사내 개선 권고', '위험성평가': '사내 개선 권고', '뉴스': '사내 개선 권고', '교육자료': '교육 및 전파 권장', '연구·통계': '단순 참고' };
const PRI_OF_P = Object.fromEntries(Object.entries(REC_P).map(([k, v]) => [k, v.pri]));
const MAIN = ['레미콘', '석산', '아스콘'];
const pri = (v, d = '일반') => (PRI[v] ? v : d);
const s = (v) => String(v ?? '').trim();
const arr = (v) => (Array.isArray(v) ? v : []);
const strs = (v, n = 8) => arr(v).map((x) => s(typeof x === 'string' ? x : x?.text || x?.title || '')).filter(Boolean).slice(0, n);
const d10 = (v) => (s(v).match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];
const kstOf = (iso) => { if (!iso) return ''; const t = Date.parse(iso); if (!Number.isFinite(t)) return d10(iso); return new Date(t + 9 * 3600e3).toISOString().slice(0, 10); };
const addD = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);
const AI_MARK_RE = /\[AI 초안[^\]]*\]\s*/g;
const clip = (v, n = 300) => { const t = s(v).replace(AI_MARK_RE, '').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
const titleOfRec = (r) => s(r?.data?.title || r?.data?.name || r?.code || '');

// 업무 유형 → 구분(앞이 주 구분)
const TYPE_CATS = {
  '법령 적용 검토': ['법령 개정 대응', '본사 안전보건 담당자 업무'], '사내 기준 개정': ['사내 규정 개정'], '안전보건 서식 개정': ['사내 규정 개정'],
  '위험성평가 반영': ['위험성평가 관련 업무'], '재인정심사 준비': ['본사 안전보건 담당자 업무', '위험성평가 관련 업무'], '사업장 안내': ['사업장 담당자 업무'],
  '교육자료 제작': ['교육 및 콘텐츠 제작'], '안전보건 콘텐츠 제작': ['교육 및 콘텐츠 제작'], '현장 적용 검토': ['사업장 담당자 업무', '안전점검 관련 업무'],
  '추가 정보 조사': ['추가 확인 및 모니터링'], '지속 모니터링': ['추가 확인 및 모니터링'],
};
const CAT_OUTPUT = {
  '회사 차원 대응사항': '회사 대응 방안(검토 결과·결정 기록)', '본사 안전보건 담당자 업무': '검토 결과 및 업무 배정 기록', '사업장 담당자 업무': '사업장 조치결과 보고(사진·점검표)',
  '법령 개정 대응': '법령 적용 검토서·사내 반영 결과', '위험성평가 관련 업무': '위험성평가 검토 결과(수시평가 실시 여부)', '안전점검 관련 업무': '특별점검표·점검 결과',
  '교육 및 콘텐츠 제작': '교육자료(PPT·TBM·포스터)·교육 실시 기록', '사내 규정 개정': '규정·서식 개정안(신구 대비표)', '경영진 보고 필요사항': '경영진 보고 자료',
  '추가 확인 및 모니터링': '확인 결과 메모',
};
const CAT_STEPS = {
  '법령 개정 대응': ['공식 원문(국가법령정보센터)에서 변경 조문·시행일 확인', '당사 적용 여부 결정(적용/일부 적용/미적용)', '대상 사업장 선정 후 사내 기준·서식 반영'],
  '위험성평가 관련 업무': ['관련 공정·설비의 기존 위험성평가 확인', '수시위험성평가 실시 필요 여부 결정', '감소대책 반영 후 근로자 공유'],
  '안전점검 관련 업무': ['점검 대상 사업장·설비 선정', '점검표 작성(위험요인별 확인 항목)', '점검 실시 후 미흡사항 개선 업무 등록'],
  '교육 및 콘텐츠 제작': ['교육 대상·시기 결정', '교육자료(PPT·TBM) 제작', '교육 실시 및 기록 보관'],
  '사내 규정 개정': ['관련 사내 규정·서식 위치 확인', '개정안(신구 대비표) 작성', '승인 후 공지·배포'],
  '사업장 담당자 업무': ['사업장별 해당 설비·작업 현황 확인', '현장 조치 실시', '조치결과(사진·점검표) 제출'],
  '추가 확인 및 모니터링': ['원문·후속 발표 확인', '당사 관련성 재판단', '필요 시 업무로 전환'],
};
const genericSteps = (cat) => (CAT_STEPS[cat] || ['내용 검토', '담당자 지정', '조치 및 결과 기록']).map((x) => `${x} (일반 절차)`);

export const recKey = (ownerId, kind, title) => `${ownerId}:${kind}:${hash(s(title).replace(/\s+/g, '')).slice(0, 10)}`;
export const isOpenRec = (r) => REC_OPEN.includes(r.status);

// ctx: { list(type) → 레코드 배열, get(id) → 레코드, today }
export function buildRecs(ctx) {
  const today = ctx.today;
  const alive = (r) => r && !r.deletedAt;
  const L = (t) => (ctx.list(t) || []).filter((r) => alive(r) && !r.demo);
  const get = (id) => { const r = id ? ctx.get(Number(id)) : null; return alive(r) ? r : null; };
  const out = [];
  const stats = { analyzed: 0, filtered: 0, linkErrors: [] };
  // 자동 반영 초안(autoFrom) · 파생 자료(origin) 색인 — 1회만 만든다
  const reflectedOf = new Map();
  const derivedOf = new Map();
  for (const t of ['info', 'incident', 'law_change', 'ra', 'task', 'content', 'checklist', 'event']) {
    for (const r of L(t)) {
      if (r.data.autoFrom) { const k = Number(r.data.autoFrom); (reflectedOf.get(k) || reflectedOf.set(k, []).get(k)).push(r); }
      const o = r.data.origin;
      if (o?.id) { const k = Number(o.id); (derivedOf.get(k) || derivedOf.set(k, []).get(k)).push(r); }
    }
  }
  const sites = L('site');
  const siteName = (id) => sites.find((x) => x.id === Number(id))?.data.name || '';

  function add(owner, info, kind, f) {
    const title = clip(f.title, 200);
    if (!title) return;
    const key = recKey(owner.id, kind, title);
    if (out.some((x) => x.key === key)) return;
    const cats = [...new Set((f.cats || []).filter((c) => REC_CATS.includes(c)))];
    const priority = pri(f.priority);
    if (priority === '긴급' && !cats.includes('경영진 보고 필요사항')) cats.push('경영진 보고 필요사항');
    const aiAt = f.aiAt || owner.updatedAt || owner.createdAt;
    const aiDate = kstOf(aiAt);
    let dueAt = d10(f.dueAt); let dueBasis = f.dueBasis || '';
    if (!dueAt) {
      const n = { 긴급: 3, 중요: 14, 일반: 30 }[priority];
      if (n) { dueAt = addD(aiDate || today, n); dueBasis = `규칙 기반: 중요도 '${priority}' → 분석일+${n}일`; }
    }
    const steps = strs(f.steps, 8);
    const reason = clip(f.reason, 500);
    // 법적 구분(추정): 근거 문장이 없으면 '판단자료 부족'
    // 근거 문장이 없으면 원본 유형과 관계없이 '판단자료 부족'(담당자 결정으로 법적 의무가 된 법령 항목은 예외)
    let legal = REC_LEGAL.includes(f.legal) ? f.legal : '';
    if (!reason && legal !== '법적 의무') legal = '판단자료 부족';
    if (!legal) legal = priority === '참고' ? '단순 참고' : '사내 개선 권고';
    // 기한 3종: 법정기한(공식 원문 값만) · 회사 목표기한(담당자 입력) · AI/규칙 권장기한
    const legalDue = d10(f.legalDue); const companyDue = d10(f.companyDue);
    const src = info || owner; const sd = src?.data || {};
    out.push({
      key, kind, ownerId: owner.id, ownerType: owner.type, ownerCode: owner.code, infoId: info?.id || owner.id, infoType: info?.type || owner.type, infoCode: info?.code || owner.code,
      infoTitle: titleOfRec(info || owner), source: f.source, cats: cats.length ? cats : ['본사 안전보건 담당자 업무'], priority, title,
      reason: clip(f.reason, 500) || '분석 결과에 근거 문장 없음 — 원문 확인 필요', basis: strs(f.basis, 6), basisNote: f.basisNote || '',
      companyTodo: strs(f.companyTodo, 5), hqTodo: strs(f.hqTodo, 5), siteTodo: strs(f.siteTodo, 6), sites: [...new Set(arr(f.siteIds).map(siteName).filter(Boolean))], siteIds: arr(f.siteIds).map(Number),
      industries: arr(f.industries).filter(Boolean), processes: strs(f.processes, 8), equipment: strs(f.equipment, 8),
      steps: steps.length ? steps : genericSteps((cats[0]) || ''), stepsAi: !!steps.length, dueAt, dueBasis, output: f.output || CAT_OUTPUT[cats[0]] || '검토 결과 기록',
      ai: f.ai !== false, aiAt, aiDate, taskType: f.taskType || '', legacy: f.legacy || null,
      p: pOf(priority), legal, legalAuto: legal, legalWhy: f.legalWhy || (legal === '판단자료 부족' ? '근거 문장 없음' : f.legal ? '원본 자료 유형·분석값 기준 추정' : '기본 추정'),
      dues: { legal: legalDue, legalBasis: legalDue ? (f.legalBasis || '공식 원문 값') : '', company: companyDue, companyBasis: companyDue ? (f.companyBasis || '담당자 입력') : '', ai: dueAt, aiBasis: dueBasis },
      // 사실(원문·공식 값)과 추론(AI 분석)을 나눠 보여 주기 위한 원문 정보
      facts: { url: s(sd.url || sd.sourceUrl || f.sourceUrl), source: s(sd.sourceName || sd.source || ''), publishedAt: d10(sd.publishedAt), collectedAt: d10(sd.collectedAt), promulgatedAt: d10(sd.promulgatedAt || f.promulgatedAt), effectiveAt: d10(sd.effectiveAt || f.effectiveAt) },
      model: s(f.model), sourceChanged: !!f.sourceChanged,
    });
  }

  // ① 자동수집 정보 AI 분석 (inbox.ai)
  for (const inb of L('inbox')) {
    const ai = inb.data.ai;
    if (!ai) continue;
    stats.analyzed++;
    if (inb.data.status === '제외') { stats.filtered++; continue; }
    if (ai.importance === '참고' && ai.safetyRelevance === '낮음') { stats.filtered++; continue; }
    const refl = reflectedOf.get(inb.id) || [];
    const info = refl.find((r) => r.type !== 'inbox') || inb;
    const basis = [...strs(ai.legalObligations, 4), ...arr(ai.evidence).filter((e) => e?.quote).map((e) => `"${clip(e.quote, 120)}"${e.verified === false ? ' (원문 일치 미확인)' : ''}`)];
    const changed = !!(ai.contentHash && inb.data.contentHash && ai.contentHash !== inb.data.contentHash);
    const legal = strs(ai.legalObligations).length ? '적용 여부 확인 필요' : ai.importance === '참고' ? '단순 참고' : LEGAL_BY_CAT[arr(inb.data.category)[0] || inb.data.category] || '';
    const common = { aiAt: ai.at, industries: inb.data.industries || [], basis, companyTodo: strs(ai.companyActions, 4), info, legal, model: ai.model, sourceChanged: changed, sourceUrl: ai.sourceUrl };
    let hasRa = false; let hasEdu = false;
    for (const f of arr(ai.followups).slice(0, 7)) {
      if (!f?.title) continue;
      const cats = [...(TYPE_CATS[f.type] || ['본사 안전보건 담당자 업무'])];
      if (cats.includes('위험성평가 관련 업무')) hasRa = true;
      if (cats.includes('교육 및 콘텐츠 제작')) hasEdu = true;
      if (f.priority === '긴급' || ai.importance === '긴급') cats.push('회사 차원 대응사항');
      add(inb, info, 'ai', { ...common, source: '자동수집 정보 AI 분석', title: f.title, cats, priority: f.priority || ai.importance, taskType: f.type,
        reason: ai.importanceReason || ai.summary, hqTodo: [f.title], steps: ai.recommendations, legacy: { titles: [f.title], refl: refl.map((r) => r.id) } });
    }
    if (!hasRa && ai.riskAssessment?.need === '필요') add(inb, info, 'ra', { ...common, source: '위험성평가 반영 검토', title: `위험성평가 반영 검토: ${titleOfRec(inb)}`, cats: ['위험성평가 관련 업무'], priority: ai.importance, taskType: '위험성평가 반영', reason: ai.riskAssessment.reason, legacy: { titles: ['위험성평가 반영 검토'], refl: refl.map((r) => r.id) } });
    if (['있음'].includes(ai.certImpact?.impact)) add(inb, info, 'cert', { ...common, source: '인정·재인정 심사 준비사항', title: `인정·재인정 심사 영향 검토: ${titleOfRec(inb)}`, cats: ['본사 안전보건 담당자 업무', '위험성평가 관련 업무'], priority: ai.importance, taskType: '재인정심사 준비', reason: ai.certImpact.reason });
    const topics = [...strs(ai.eduTopics, 4), ...arr(ai.contentTopics).filter((c) => c?.topic).map((c) => `[${c.type || '콘텐츠'}] ${c.topic}`)].slice(0, 6);
    if (!hasEdu && topics.length && ['긴급', '중요'].includes(ai.importance)) add(inb, info, 'edu', { ...common, legal: '교육 및 전파 권장', source: '교육자료 제작 권장사항', title: `교육·콘텐츠 제작 검토: ${topics[0].replace(/^\[[^\]]+\]\s*/, '')}`, cats: ['교육 및 콘텐츠 제작'], priority: '일반', taskType: '교육자료 제작', reason: `AI 제안 주제: ${topics.join(', ')}`, steps: topics.map((t) => `주제 후보: ${t}`) });
  }

  // ② 법령 변경사항 대응 (law_change.lawAi + 시행 전 준비)
  for (const chg of L('law_change')) {
    const d = chg.data;
    if (d.finalDecision === '미적용') { if (d.lawAi) stats.filtered++; continue; }
    const la = d.lawAi;
    const lawName = titleOfRec(get(d.lawId)) || '';
    const basis = [[lawName, d.articles].filter(Boolean).join(' '), ...arr(la?.obligations).map((o) => `${clip(o.text, 140)} [근거: ${o.basis || '확인 필요'}]${o.check || ''}`)].filter(Boolean);
    const eff = [...new Set([...(d.effectiveDates || []), d.effectiveAt])].filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && x >= today).sort()[0] || '';
    const due = d10(d.companyApplyAt) || (eff ? addD(eff, -7) : '');
    const dueBasis = d10(d.companyApplyAt) ? '사내 적용 준비기한' : eff ? `시행일(${eff}, 공식 API) 7일 전` : '';
    const legal = d.finalDecision === '적용' ? '법적 의무' : '적용 여부 확인 필요';
    const common = { aiAt: la?.at, industries: d.industries || [], basis, companyTodo: strs(la?.actions, 4), siteIds: d.targetSites || [], dueAt: eff ? addD(eff, -7) : due, dueBasis: eff ? `시행일(${eff}, 공식 API) 7일 전(규칙 기반 권장)` : dueBasis,
      legal, legalWhy: d.finalDecision === '적용' ? '법령 적용 검토에서 담당자가 \'적용\'으로 결정' : '법령 변경 — 당사 적용 여부 담당자 결정 전',
      legalDue: eff, legalBasis: eff ? '시행일(국가법령정보센터 공식 API)' : '', companyDue: d.companyApplyAt, companyBasis: '사내 적용 준비기한(담당자 입력)', model: la?.model, effectiveAt: eff, promulgatedAt: d.promulgatedAt || d.publishedAt,
      legacy: { titles: [], refl: [], aiSugg: true } };
    if (la) {
      stats.analyzed++;
      for (const f of arr(la.followups).slice(0, 6)) {
        if (!f?.title) continue;
        add(chg, chg, 'law', { ...common, source: '법령 변경사항 대응 필요사항', title: f.title, cats: [...new Set(['법령 개정 대응', ...(TYPE_CATS[f.type] || [])])], priority: f.priority || d.priority, taskType: f.type || '법령 적용 검토',
          reason: la.keyChanges || la.purpose, hqTodo: [f.title], steps: la.recommendations, legacy: { ...common.legacy, titles: [f.title] } });
      }
      if (['필요'].includes(la.raNeed)) add(chg, chg, 'ra', { ...common, source: '위험성평가 반영 검토', title: `위험성평가 반영 검토: ${titleOfRec(chg)}`, cats: ['위험성평가 관련 업무', '법령 개정 대응'], priority: d.priority, taskType: '위험성평가 반영', reason: la.raImpact, legacy: { ...common.legacy, titles: ['위험성평가 반영 검토'] } });
      if (s(la.ruleChange) && !/^(없음|해당 없음|확인 필요|불필요)/.test(s(la.ruleChange))) add(chg, chg, 'rule', { ...common, source: '사내 규정 및 문서 개정 필요사항', title: `사내 규정 개정 검토: ${titleOfRec(chg)}`, cats: ['사내 규정 개정', '법령 개정 대응'], priority: d.priority, taskType: '사내 기준 개정', reason: la.ruleChange });
    }
    if (eff && dayDiff(today, eff) <= 90 && !d.responseDone && (la || d.workflow)) {
      add(chg, chg, 'prep', { ...common, ai: false, aiAt: chg.updatedAt, source: '법령 변경사항 대응 필요사항', title: `시행 전 준비: ${titleOfRec(chg)}`, cats: ['법령 개정 대응', '회사 차원 대응사항'], priority: dayDiff(today, eff) <= 30 ? '긴급' : '중요', taskType: '법령 적용 검토',
        reason: `시행일 ${eff} (D-${dayDiff(today, eff)}) — 사내 적용 검토 단계: ${d.workflow?.step || '미시작'}`, hqTodo: ['적용 여부 결정 및 대상 사업장 선정', '사내 기준·서식 반영'], basisNote: '시행일은 국가법령정보센터 공식 API 값' });
    }
  }

  // ③ 당사 영향 분석 권장사항·사업장별 영향 (impact)
  for (const imp of L('impact')) {
    const d = imp.data; const ai = d.ai;
    if (d.status !== '완료' || !ai) continue;
    stats.analyzed++;
    const target = get(d.targetId);
    if (!target) { stats.linkErrors.push({ id: imp.id, code: imp.code, why: '영향 분석 대상 자료가 삭제되었거나 없음' }); continue; }
    if (['낮음', '관련 없음'].includes(ai.relevance) || ['적용 가능성 낮음', '해당 없음'].includes(d.review?.decision)) { stats.filtered++; continue; }
    const p = { '즉시 확인': '긴급', '7일 이내 검토': '중요', '30일 이내 검토': '일반', '시행일 전 검토': '중요', '일반 검토': '일반', 참고자료: '참고' }[ai.urgency] || '일반';
    const n = { '즉시 확인': 1, '7일 이내 검토': 7, '30일 이내 검토': 30 }[ai.urgency];
    const due = n ? addD(kstOf(ai.at || d.analyzedAt) || today, n) : '';
    const basis = arr(ai.evidence).filter((e) => e?.quote).map((e) => `"${clip(e.quote, 120)}"${e.verified === false ? ' (원문 일치 미확인)' : ''}`);
    const indActs = Object.entries(ai.industries || {}).filter(([k, v]) => MAIN.includes(k) && arr(v?.actions).length).map(([k, v]) => `${k}: ${strs(v.actions, 2).join(' / ')}`);
    const common = { aiAt: ai.at || d.analyzedAt, industries: target.data.industries || [], basis, siteIds: d.siteIds || [], dueAt: due, dueBasis: n ? `AI 긴급도 '${ai.urgency}'` : '', reason: ai.reason || ai.summary, companyTodo: indActs, legacy: { refl: [target.id], titles: [] },
      legal: target.type === 'law_change' ? (target.data.finalDecision === '적용' ? '법적 의무' : '적용 여부 확인 필요') : LEGAL_BY_CAT[target.data.category] || '사내 개선 권고', model: ai.model };
    const company = p === '긴급' || ['매우 큼', '큼'].includes(ai.impactLevel);
    if (strs(ai.checks).length) add(imp, target, 'imp-check', { ...common, source: '당사 영향 분석 권장사항', title: `당사 영향 확인: ${titleOfRec(target)}`, cats: company ? ['회사 차원 대응사항', '본사 안전보건 담당자 업무'] : ['본사 안전보건 담당자 업무', '추가 확인 및 모니터링'], priority: p, taskType: '현장 적용 검토', hqTodo: strs(ai.checks, 4), steps: ai.checks });
    if (strs(ai.inspection).length) add(imp, target, 'imp-insp', { ...common, source: '특별점검 권장사항', title: `특별점검 검토: ${titleOfRec(target)}`, cats: ['안전점검 관련 업무', '사업장 담당자 업무'], priority: p, taskType: '현장 적용 검토', siteTodo: strs(ai.inspection, 5), steps: ai.inspection, output: '특별점검표·점검 결과' });
    if (strs(ai.raPoints).length) add(imp, target, 'imp-ra', { ...common, source: '위험성평가 반영 검토', title: `위험성평가 반영 검토: ${titleOfRec(target)}`, cats: ['위험성평가 관련 업무'], priority: p, taskType: '위험성평가 반영', steps: ai.raPoints, legacy: { ...common.legacy, titles: ['위험성평가 반영 검토'] } });
    if (strs(ai.docs).length) add(imp, target, 'imp-doc', { ...common, source: '사내 규정 및 문서 개정 필요사항', title: `사내 문서 개정 검토: ${titleOfRec(target)}`, cats: ['사내 규정 개정'], priority: p === '긴급' ? '중요' : p, taskType: '사내 기준 개정', steps: ai.docs.map((x) => `검토 문서: ${x}`) });
    if (strs(ai.eduTopics).length && p !== '참고') add(imp, target, 'imp-edu', { ...common, legal: '교육 및 전파 권장', source: '교육자료 제작 권장사항', title: `교육자료 제작 검토: ${titleOfRec(target)}`, cats: ['교육 및 콘텐츠 제작'], priority: '일반', taskType: '교육자료 제작', steps: ai.eduTopics.map((x) => `주제 후보: ${x}`) });
    const groups = arr(ai.groups).filter((g) => ['적용 가능성 높음', '일부 적용 가능'].includes(g.applicability));
    if (groups.length) {
      const ruleG = arr(d.ruleAt?.groups);
      const gSites = [...new Set(groups.flatMap((g) => arr(ruleG.find((x) => x.key === g.group)?.siteIds)))];
      add(imp, target, 'imp-site', { ...common, source: '사업장별 영향 분석', title: `사업장별 영향 확인·조치: ${titleOfRec(target)}`, cats: ['사업장 담당자 업무'], priority: p, taskType: '사업장 안내', siteIds: gSites.length ? gSites : d.siteIds || [],
        siteTodo: groups.flatMap((g) => strs(g.checks, 2).map((c) => `${g.group}: ${c}`)).slice(0, 6), reason: groups.map((g) => `${g.group} ${g.applicability} — ${clip(g.reason, 120)}`).join(' / ') });
    }
  }

  // ④ 산업재해 유사사고 예방대책 (재해사례 — AI 구조화 + 당사 업종)
  for (const inc of L('incident')) {
    const d = inc.data;
    const inb = d.autoFrom ? get(d.autoFrom) : null;
    const ai = inb?.data.ai;
    if (!ai?.incident) continue;
    if (!(d.industries || []).some((i) => MAIN.includes(i))) continue;
    if (d.reviewStatus === '검토 완료' || d.draftState === '정식 등록(담당자 확인)' && s(d.raReview)) continue;
    const prev = s(d.prevention) || s(ai.incident.prevention);
    if (!prev && !d.raNeeded && !ai.incident.raNeeded) continue;
    add(inc, inc, 'inc', { aiAt: ai.at, legal: '사내 개선 권고', model: ai.model, source: '산업재해 유사사고 예방대책', title: `유사사고 예방대책 검토: ${titleOfRec(inc)}`, cats: ['안전점검 관련 업무', '위험성평가 관련 업무', '사업장 담당자 업무'], priority: d.priority || ai.importance, taskType: '현장 적용 검토',
      reason: [d.accidentType && `재해유형 ${d.accidentType}`, s(ai.incident.similarWork) && `당사 유사 작업: ${clip(ai.incident.similarWork, 160)}`, clip(d.overview || ai.incident.overview, 200)].filter(Boolean).join(' · '),
      basis: [s(d.laws) && clip(d.laws, 160)].filter(Boolean), basisNote: d.causeStatus && d.causeStatus !== '확정' ? `원인 ${d.causeStatus} — 공식 확인 전` : '',
      siteTodo: [prev && `예방대책 적용 여부 확인: ${clip(prev, 160)}`, s(d.extraPrevention) && `추가 예방대책(검토 전): ${clip(d.extraPrevention, 120)}`].filter(Boolean), industries: d.industries,
      processes: [d.process, d.work].filter(Boolean), equipment: [d.equipment, d.equipmentText].flat().filter((x) => typeof x === 'string' && x), steps: [prev && `공식 예방대책 확인: ${clip(prev, 160)}`].filter(Boolean),
      legacy: { refl: [inb.id], titles: [] } });
  }

  // ⑤ 사내 규정 및 문서 개정 필요사항 (docimpact — 담당자 결정 전 행)
  for (const di of L('docimpact')) {
    const rows = arr(di.data.rows).filter((r) => ['수정 필요 후보', '누락 후보'].includes(r.judgement) && !r.decision);
    if (!rows.length) continue;
    const lc = get(di.data.lawChangeId); const doc = get(di.data.regdocId);
    add(di, lc || di, 'doc', { legal: '적용 여부 확인 필요', legalDue: di.data.effectiveAt, legalBasis: '법령 시행일', ai: di.data.method !== '규칙', aiAt: di.data.analyzedAt, source: '사내 규정 및 문서 개정 필요사항', title: `사내 문서 개정 검토: ${titleOfRec(doc) || titleOfRec(di)}`, cats: ['사내 규정 개정'], priority: di.data.priority, taskType: '사내 기준 개정',
      reason: `${rows.length}개 위치가 개정 필요 후보(담당자 결정 전)`, basis: [...new Set(rows.map((r) => s(r.lawArticle)).filter(Boolean))], steps: rows.slice(0, 5).map((r) => `${clip(r.loc, 60)}: ${clip(r.suggestion || r.judgement, 120)}`),
      dueAt: d10(di.data.effectiveAt) ? addD(di.data.effectiveAt, -7) : '', dueBasis: d10(di.data.effectiveAt) ? '법령 시행일 7일 전' : '' });
  }

  // ⑥ 인정·재인정 심사 준비사항 (심사 예정일·만료일 180일 이내, 종료 상태 제외)
  for (const c of L('cert')) {
    const d = c.data;
    if (['인정 완료', '미인정', '유효기간 만료'].includes(d.status) && !d.auditAt) continue;
    const hits = [['auditAt', '심사 예정일'], ['validUntil', '인정 만료일']].filter(([k]) => d10(d[k]) && d[k] >= today && dayDiff(today, d[k]) <= 180 && !(k === 'auditAt' && d.auditedAt));
    if (!hits.length) continue;
    const [k, lbl] = hits[0]; const left = dayDiff(today, d[k]);
    add(c, c, 'cert', { legal: '사내 개선 권고', legalWhy: '위험성평가 인정은 자율 제도(사업장 선택)', ai: false, aiAt: c.updatedAt, source: '인정·재인정 심사 준비사항', title: `${lbl} 대비 심사 준비: ${titleOfRec(c)}`, cats: ['본사 안전보건 담당자 업무', '위험성평가 관련 업무'], priority: left <= 30 ? '긴급' : left <= 90 ? '중요' : '일반', taskType: '재인정심사 준비',
      reason: `${lbl} ${d[k]} (D-${left})`, siteIds: d.site ? [d.site] : [], dueAt: addD(d[k], -14), dueBasis: `${lbl} 14일 전(규칙 기반)`, steps: ['심사 준비서류 등록 현황 확인', '자체 모의심사 실시', '미흡사항 개선 업무 등록'], output: '심사 준비서류·모의심사 결과' });
  }

  // 처리 상태(저장값 → 기존 기록 소급 → 미처리)
  for (const r of out) {
    const owner = get(r.ownerId);
    const st = owner?.data.recState?.[r.key];
    r.state = st || null;
    applyConfirm(r, st);
    if (st?.status) {
      r.status = st.status; r.assignee = st.assignee || ''; r.createdIds = st.created || {}; r.from = 'saved';
      r.snoozeUntil = st.snoozeUntil && st.snoozeUntil > today ? st.snoozeUntil : '';
      r.reviewNeeded = REC_CLOSED.includes(st.status) && !!st.sig && st.sig !== recSig(r);
      continue;
    }
    r.status = '미처리'; r.createdIds = {}; r.assignee = '';
    const lg = r.legacy || {};
    const holders = [owner, ...arr(lg.refl).map(get)].filter(Boolean);
    let found = false;
    for (const h of holders) {
      for (const sg of arr(h.data.aiSuggestions)) {
        if (!lg.titles?.some((t) => s(t) && s(sg.title) === clip(t, 200))) continue;
        if (sg.acceptedId) {
          const t = get(sg.acceptedId);
          if (t) { r.status = '업무 등록'; r.createdIds = { [t.type]: t.id }; r.from = 'aiSuggestions'; found = true; }
          else stats.linkErrors.push({ id: h.id, code: h.code, why: `추천 과제 '${clip(sg.title, 40)}'의 등록 자료가 삭제됨 — 미처리로 표시` });
        } else if (sg.dismissedAt) { r.status = '해당 없음'; r.from = 'aiSuggestions'; found = true; }
        if (found) break;
      }
      if (found) break;
    }
    if (found) continue;
    const derived = [r.ownerId, r.infoId, ...arr(lg.refl)].flatMap((id) => derivedOf.get(Number(id)) || []);
    const hit = derived.find((x) => x.data.origin?.recKey === r.key) || derived.find((x) => x.type === 'task' && s(x.data.title).includes(r.title.slice(0, 30)));
    if (hit) { r.status = '업무 등록'; r.createdIds = { [hit.type]: hit.id }; r.from = 'origin'; continue; }
    if (r.kind === 'law' && owner?.data.responseDone) { r.status = '검토 완료'; r.from = 'workflow'; }
  }
  for (const r of out) delete r.legacy;
  out.sort((a, b) => (isOpenRec(b) - isOpenRec(a)) || (PRI[b.priority] - PRI[a.priority]) || String(a.dueAt || '9999').localeCompare(String(b.dueAt || '9999')) || String(b.aiAt || '').localeCompare(String(a.aiAt || '')));
  return { recs: out, stats };
}

// 담당자 확정값(법적 구분·우선순위·회사 목표기한)과 피드백을 추천에 덮어쓴다. AI 추정값은 legalAuto에 남는다.
function applyConfirm(r, st) {
  const c = st?.confirm;
  if (c) {
    if (REC_LEGAL.includes(c.legal)) { r.legal = c.legal; r.legalWhy = `담당자 확정 (${kstOf(c.at)})`; }
    if (REC_P[c.p]) { r.p = c.p; r.priority = PRI_OF_P[c.p]; }
    if (d10(c.companyDue)) { r.dues.company = d10(c.companyDue); r.dues.companyBasis = '담당자 확정'; }
    r.confirmed = { at: c.at, by: c.by };
  }
  if (st?.feedback) r.feedback = st.feedback;
  if (st?.exec) r.exec = st.exec;
  if (Array.isArray(st?.links) && st.links.length) r.links = st.links;
  if (st?.reanalyzeAt) r.reanalyzeAt = st.reanalyzeAt;
}
// 사내 공지(게시판·단체 안내용) 초안 — 저장·게시 기능 없음
export function noticeDraft(r, { today, org = '본사 안전보건팀' } = {}) {
  return [
    `[안전보건 안내] ${r.title}`, '',
    `■ 안내 배경: ${r.reason}`,
    r.siteTodo.length ? `■ 현장 확인 사항\n${r.siteTodo.map((x) => `- ${x}`).join('\n')}` : `■ 확인 사항\n${r.steps.slice(0, 5).map((x) => `- ${x}`).join('\n')}`,
    `■ 성격: ${r.legal}${r.legal === '법적 의무' ? '' : ' (법적 의무 여부는 담당자 확인 결과에 따름)'}`,
    r.basis.length ? `■ 근거: ${r.basis.join(' / ')}` : '■ 근거: 공식 원문 확인 필요',
    r.facts?.url ? `■ 원문: ${r.facts.url}` : '',
    '', `${today} ${org}`, '', '※ 저장된 분석 결과로 자동 작성한 검토 전 초안입니다. 시스템은 공지를 게시·발송하지 않습니다.',
  ].filter((x) => x !== '').join('\n');
}

// 3.5-E 중요 업무 통합 보기: 미처리 추천을 우선순위·법적 구분·기한 임박별로 센다(화면에서 클릭하면 같은 조건으로 목록 필터)
export function recSummary(recs, today) {
  const open = recs.filter(isOpenRec);
  const byP = Object.fromEntries(Object.keys(REC_P).map((k) => [k, open.filter((r) => r.p === k).length]));
  const byLegal = Object.fromEntries(REC_LEGAL.map((k) => [k, open.filter((r) => r.legal === k).length]));
  const dueOf = (r) => [r.dues?.legal, r.dues?.company, r.dues?.ai].filter(Boolean).sort()[0] || '';
  const overdue = open.filter((r) => dueOf(r) && dueOf(r) < today).length;
  const due7 = open.filter((r) => dueOf(r) && dueOf(r) >= today && dayDiff(today, dueOf(r)) <= 7).length;
  const legalSoon = open.filter((r) => r.dues?.legal && r.dues.legal >= today && dayDiff(today, r.dues.legal) <= 30).length;
  return { open: open.length, byP, byLegal, overdue, due7, legalSoon, changed: open.filter((r) => r.sourceChanged).length, exec: recs.filter((r) => r.exec).length, unconfirmed: open.filter((r) => !r.confirmed).length };
}
export const nearestDue = (r) => [r.dues?.legal, r.dues?.company, r.dues?.ai].filter(Boolean).sort()[0] || '';

// 조회 조건: period(open|today|7d|30d|month|all|custom), from/to(custom), status('open'|'all'|상태값), cat, source
export function filterRecs(recs, { period = 'open', from = '', to = '', status, cat = '', source = '', q = '', p = '', legal = '', due = '' } = {}, today) {
  const st = status || (period === 'open' ? 'open' : 'all');
  const inDate = (r) => {
    const d = r.aiDate || '';
    switch (period) {
      case 'today': return d === today;
      case '7d': return d >= addD(today, -6) && d <= today;
      case '30d': return d >= addD(today, -29) && d <= today;
      case 'month': return d.slice(0, 7) === today.slice(0, 7);
      case 'custom': return (!from || d >= from) && (!to || d <= to);
      default: return true;
    }
  };
  const qq = s(q).toLowerCase();
  return recs.filter((r) => inDate(r) && (st === 'all' ? true : st === 'open' ? isOpenRec(r) : r.status === st)
    && (!cat || r.cats.includes(cat)) && (!source || r.source === source) && (!p || r.p === p) && (!legal || r.legal === legal)
    && (!due || (due === 'overdue' ? nearestDue(r) && nearestDue(r) < today : due === '7d' ? nearestDue(r) >= today && dayDiff(today, nearestDue(r)) <= 7 : due === 'legal30' ? r.dues?.legal >= today && dayDiff(today, r.dues.legal) <= 30 : due === 'changed' ? r.sourceChanged : true))
    && (!qq || `${r.title} ${r.infoTitle} ${r.reason}`.toLowerCase().includes(qq)));
}
export const recCounts = (list) => ({ recs: list.length, sources: new Set(list.map((r) => r.infoId)).size });
export const periodLabel = (p) => (REC_PERIODS.find(([k]) => k === p) || REC_PERIODS[0])[1];

// 0건일 때 실제 원인(여러 개 가능, 앞이 우선)
// env: { aiEnabled, blockedUntil, waiting, failed, nowIso }
export function emptyReasons({ recs, stats, filtered, period, env }) {
  const out = [];
  const R = (code, label, fix, links) => out.push({ code, label, fix, links });
  if (filtered.length) return out;
  if (!env.aiEnabled) R('noai', 'AI 미연동', 'Gemini API 키(서버 환경변수)가 설정되지 않아 AI 분석 결과가 없습니다. 관리자가 환경변수를 등록해야 합니다.', [['/settings?tab=integrations', '외부 연동 상태']]);
  if (env.blockedUntil && env.blockedUntil > env.nowIso) R('quota', 'AI 사용량 한도 초과', `무료 사용량 초과로 ${String(env.blockedUntil).slice(0, 16).replace('T', ' ')}(UTC)까지 자동 분석이 멈춰 있습니다. 시간이 지나면 다음 실행에서 이어서 분석합니다(유료 전환 없음).`, [['/settings?tab=usage', '사용량·비용'], ['/inbox?tab=aiwait', 'AI 분석 대기 자료']]);
  if (stats.linkErrors.length) R('link', '추천 데이터 연결 오류', `${stats.linkErrors.length}건의 분석 결과가 원본 자료와 연결되지 않았습니다(삭제된 자료 등). 아래 '데이터 점검'에서 확인하세요.`, [['/recs?tab=check', '데이터 점검']]);
  if (env.failed) R('fail', 'AI 분석 실패', `AI 분석이 실패한 자료 ${env.failed}건이 있습니다. 자료 상세에서 다시 분석하거나 원문을 확인하세요.`, [['/inbox?tab=aifail', 'AI 분석 실패 자료']]);
  if (env.waiting) R('wait', 'AI 분석 대기 중', `AI 분석 대기 자료 ${env.waiting}건 — 매일 07:30·11:30·16:30 정기 분석 또는 수집함의 'AI 분석' 버튼으로 처리됩니다.`, [['/inbox?tab=aiwait', 'AI 분석 대기 자료']]);
  const open = recs.filter(isOpenRec);
  if (recs.length && !open.length) R('alldone', '전체 추천사항 처리 완료', '모든 추천사항이 업무 등록·검토 완료·해당 없음 등으로 처리되었습니다.', [['/recs?period=all', '처리 이력 보기']]);
  else if (recs.length && period !== 'open' && period !== 'all') R('period', '조회기간 내 추천사항 없음', `선택한 기간에 생성된 추천은 없지만 전체 미처리 추천은 ${open.length}건입니다.`, [['/recs?period=open', '전체 미처리 추천 보기']]);
  if (!recs.length && stats.analyzed) R('none', '분석 완료 자료 중 추천사항 없음', `AI 분석이 완료된 자료 ${stats.analyzed}건에 조치가 필요한 추천이 없습니다(선별 제외 ${stats.filtered}건).`, [['/inbox?tab=aidone', 'AI 분석 완료 자료']]);
  if (!out.length) R('none', '분석 완료 자료 중 추천사항 없음', '조건에 맞는 추천이 없습니다.', [['/recs?period=all', '전체 기간 보기']]);
  return out;
}

// 공문(내부 업무연락) 초안 — 저장된 값만 사용, 발송 기능 없음
export function letterDraft(r, { today, org = '본사 안전보건팀' } = {}) {
  return [
    `제목: ${r.title} 관련 조치 요청(안)`, '', `1. 관련: ${r.infoCode || ''} ${r.infoTitle}`,
    `2. ${r.reason}`, '', '3. 요청 사항',
    ...r.steps.map((x, i) => `  ${i + 1}) ${x}`),
    r.sites.length ? `\n4. 대상 사업장: ${r.sites.join(', ')}` : '\n4. 대상 사업장: (담당자 지정 필요)',
    `5. 회신 기한: ${r.dueAt || '(담당자 지정 필요)'}${r.dueBasis ? ` — ${r.dueBasis}` : ''}`,
    `6. 제출 자료: ${r.output}`,
    r.basis.length ? `7. 근거: ${r.basis.join(' / ')}` : '7. 근거: 공식 원문 확인 필요',
    '', `${today} ${org}`, '', '※ 이 초안은 저장된 분석 결과로 자동 작성된 검토 전 초안입니다. 법령·조문·기한은 공식 원문으로 확인 후 수정하세요. 시스템은 공문을 발송하지 않습니다.',
  ].join('\n');
}
