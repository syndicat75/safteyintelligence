// 8단계 3차 — 8-F 위험징후 조기경보 · 8-G 법령·정책 관제 · 8-H 산업재해 분석 · 8-I 위험성평가 통합 · 8-J 교육 통합.
// 모두 등록 자료로 계산하는 규칙이다(AI 호출 없음). 사고 발생확률·위험점수를 만들지 않고, 자료가 없으면 '자료 없음'·'자료 부족'으로 표시한다.
// 화면·서버·시험이 같은 함수를 쓴다.
import { kstToday, FLOW_CLOSED } from './schema.js';
import { SEASON_TOPICS } from './seasonRisk.js';
import { parseBands, calcRow } from './raSheet.js';

const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const toD = (s) => new Date(`${s}T00:00:00Z`);
export const addDays = (s, n) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => (isYmd(a) && isYmd(b) ? Math.round((toD(b) - toD(a)) / 86400000) : null);
const KD = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const kd = (iso) => (iso ? KD.format(new Date(iso)) : '');
const T = (r) => r?.data?.title || r?.data?.name || r?.code || '';
const live = (r) => r && !r.deletedAt;
const formal = (r) => !r.data?.draftState || r.data.draftState === '정식 등록(담당자 확인)';
// 법령 시행일: 대표 시행일(effectiveAt)과 조문별 시행일(effectiveDates)을 함께 본다(메인 대시보드 '30일 이내 법령 시행'과 같은 기준)
export const lawDates = (r) => [...new Set([...(Array.isArray(r?.data?.effectiveDates) ? r.data.effectiveDates : []), r?.data?.effectiveAt].filter(isYmd))].sort();
export const nextEffective = (r, today) => lawDates(r).find((d) => d >= today) || '';
const rp = (r) => `/${({ law_change: 'changes', incident: 'incidents', ra: 'ra', task: 'tasks', info: 'info', ppt: 'ppts', content: 'contents', cert: 'certs', checklist: 'checklists', obligation: 'obligations', creative: 'creatives', nearmiss: 'nearmisses' })[r.type] || r.type}/${r.id}`;
// 근거의 '발생일': 재해는 발생일, 그 밖의 자료는 등록일(시행일 같은 미래 날짜를 발생일로 쓰지 않음 — 시행일은 label에 표시)
const ev = (r, extra = '') => ({ id: `${r.type}:${r.id}`, label: `${r.code} ${T(r)}${extra}`, link: rp(r), date: (r.type === 'incident' && r.data.occurredAt) || kd(r.createdAt) });
const frac = (num, den) => (den ? { num, den, value: Math.round((num / den) * 1000) / 10, text: `${Math.round((num / den) * 1000) / 10}% (${num}/${den})` } : { num, den, value: null, text: '대상 없음(분모 0)' });

// 업무가 자료를 참조하는지(발생 근거에 관리번호, 관련 사고사례, 관련 법령 문구)
export function linkedTasks(tasks, r) {
  return tasks.filter((t) => live(t) && (String(t.data.cause || '').includes(r.code) || (t.data.incidentRefs || []).map(Number).includes(r.id) || String(t.data.relatedLaw || '').includes(r.code)));
}

// ═════════ 8-F 조기경보 ═════════
export const ALERT_LEVELS = ['긴급 확인', '우선 검토', '일반 확인', '참고사항', '자료 부족'];
export const ALERT_TYPES = [
  { k: 'longOpen', label: '중요 위험요인 장기 미개선', basis: "현장점검에서 '긴급 확인 권장'·'우선 개선 검토'로 남은 위험요인이 발견 후 기준일 이상 미완료" },
  { k: 'overdueRepeat', label: '개선기한 반복 초과', basis: '한 사업장에서 완료예정일이 지난 미완료 위험요인이 기준 건수 이상' },
  { k: 'repeatFound', label: '동일 위험요인 반복 발견', basis: '담당자가 같은 묶음으로 연결한 위험요인이 다시 발견됨' },
  { k: 'recurAfterDone', label: '개선완료 이후 재발 의심', basis: "반복 묶음 분류가 '개선완료 후 재발 의심'" },
  { k: 'equipRepeat', label: '동일 설비 반복 이상', basis: '같은 설비에 연결된 미완료 위험요인이 기준 건수 이상' },
  { k: 'similarIncident', label: '유사 업종 중대재해(수집 사례)', basis: "당사 사업장 업종과 같은 업종의 정식 등록 재해사례 중 피해에 '사망'이 적힌 사례가 기준일 안에 발생(공식 통계 아님)" },
  { k: 'lawSoon', label: '관련 법령 시행일 임박', basis: '검토 완료 전인 법령 변경의 시행일이 기준일 안' },
  { k: 'stdChange', label: '주요 안전보건 기준 변경', basis: "중요도 '긴급'·'중요' 법령 변경이 기준일 안에 등록됐고 검토 완료 전" },
  { k: 'staleEquip', label: '장기간 미점검 설비', basis: '설비 점검주기가 다가왔거나 연결된 점검 기록이 없음' },
  { k: 'staleData', label: '점검자료 부족·장기간 미갱신', basis: '사업장에 현장점검 기록이 없거나 마지막 점검이 기준일보다 오래됨(안전하다는 뜻이 아님)' },
  { k: 'raReview', label: '위험성평가 재검토 필요사항', basis: "위험성평가 '검토 필요' 표시, 또는 재해사례·법령 변경에 위험성평가 반영 검토가 필요하다고 적혔는데 연결 업무 없음" },
  { k: 'season', label: '계절성 위험요인', basis: '이번 달에 해당하는 계절 주제(관리 기준표)' },
  { k: 'eduStale', label: '교육자료 최신성', basis: '교육 필요로 표시된 법령 변경 이후 그 법령을 근거로 만든 교육자료가 없음, 또는 교육 PPT가 기준일 이상 갱신되지 않음' },
  { k: 'missingFollow', label: '후속조치 누락', basis: "'대응 필요'·'반영 필요'로 표시됐지만 기준일이 지나도 연결된 업무가 없음" },
];
export const ALERT_TYPE = Object.fromEntries(ALERT_TYPES.map((t) => [t.k, t]));
export const ALERT_RULES_DEFAULT = {
  disabled: [], longOpenDays: 30, overdueMin: 2, incidentDays: 30, lawDays: 30, lawUrgentDays: 7, stdDays: 30, staleDays: 60, eduDays: 365, followDays: 14,
};
export const ALERT_RULE_FIELDS = [
  ['longOpenDays', '장기 미개선 기준(일)', 1, 365], ['overdueMin', '기한 초과 반복 기준(건)', 2, 50], ['incidentDays', '유사 업종 재해 확인 기간(일)', 1, 365],
  ['lawDays', '시행일 임박 기준(일)', 1, 180], ['lawUrgentDays', '시행일 긴급 기준(일)', 0, 60], ['stdDays', '기준 변경 확인 기간(일)', 1, 180],
  ['staleDays', '점검 미갱신 기준(일)', 7, 365], ['eduDays', '교육자료 갱신 기준(일)', 30, 1095], ['followDays', '후속조치 누락 기준(일, 0이면 즉시)', 0, 180],
];
export const ALERT_NOTICE = '조기경보는 등록 자료에 아래 규칙(관리자가 기준값 조정)을 적용한 확인 권고입니다. 사고 발생확률을 계산하지 않으며, 경보가 없거나 점검자료가 적은 사업장을 안전한 사업장으로 보지 않습니다.';
export const ALERT_STATUSES = ['신규', '확인 중', '업무등록', '보류', '해제'];
export function mergeAlertRules(saved) {
  const out = { ...ALERT_RULES_DEFAULT, disabled: [] };
  if (saved && typeof saved === 'object') {
    for (const [k] of ALERT_RULE_FIELDS) if (Number.isInteger(saved[k])) out[k] = saved[k];
    if (Array.isArray(saved.disabled)) out.disabled = saved.disabled.filter((k) => ALERT_TYPE[k]);
  }
  return out;
}
export function validateAlertRules(input = {}) {
  const out = { disabled: [] };
  for (const [k, label, lo, hi] of ALERT_RULE_FIELDS) {
    const v = input[k] ?? ALERT_RULES_DEFAULT[k];
    if (!Number.isInteger(Number(v)) || Number(v) < lo || Number(v) > hi || String(v).trim() === '') return { error: `${label}: ${lo}~${hi} 사이 정수로 입력해 주세요.` };
    out[k] = Number(v);
  }
  if (out.lawUrgentDays >= out.lawDays) return { error: '시행일 긴급 기준은 임박 기준보다 작아야 합니다.' };
  const dis = Array.isArray(input.disabled) ? input.disabled : [];
  if (dis.some((k) => !ALERT_TYPE[k])) return { error: '알 수 없는 경보 유형입니다.' };
  out.disabled = [...new Set(dis)];
  return { rules: out };
}

const REPEAT_CLASSES = new Set(['기존 미완료 사항', '개선 진행 중 재확인', '반복 발견', '개선완료 후 재발 의심']);
// ctx: { today, rules, lists: { law_change, incident, ra, ppt, task, site }, prio: { open, views } | null, siteIndustries:Set }
export function buildAlerts(ctx) {
  const { today = kstToday(), lists, prio } = ctx; const rules = mergeAlertRules(ctx.rules);
  const on = (k) => !rules.disabled.includes(k);
  const L = (t) => (lists[t] || []).filter(live);
  const tasks = L('task'); const sitesById = new Map(L('site').map((s) => [s.id, s]));
  const out = new Map();
  const add = (a) => {
    const prev = out.get(a.key);
    if (prev) { const seen = new Set(prev.evidence.map((e) => e.id)); for (const e of a.evidence) if (!seen.has(e.id)) prev.evidence.push(e); prev.photos = [...new Set([...prev.photos, ...(a.photos || [])])].slice(0, 6); return; }
    out.set(a.key, { photos: [], laws: [], equipment: '', site: null, siteName: '', ...a });
  };
  const siteNm = (id) => sitesById.get(Number(id))?.data?.name || '';
  const occEv = (o) => ({ id: `occ:${o.key}`, label: `${o.siteName || ''} ${o.name || o.category} (발견 ${o.date || '날짜 없음'}${o.dueAt ? `, 완료예정 ${o.dueAt}` : ''})`, link: o.improveId ? `/inspect/improve/${o.improveId}` : `/inspect/${o.insId}`, date: o.date || '' });
  const open = prio?.open || [];
  // 1·3·4 현장점검 미완료 위험요인
  for (const o of open) {
    const sc = `${o.site || 0}_${o.category || '분류 없음'}`;
    if (on('longOpen') && ['urgent', 'high'].includes(o.priority) && o.age != null && o.age >= rules.longOpenDays) {
      add({ key: `longOpen_${sc}`, type: 'longOpen', level: o.priority === 'urgent' ? '긴급 확인' : '우선 검토', title: `${o.siteName || ''} ${o.category || '위험요인'} 장기 미개선`, site: o.site || null, siteName: o.siteName || '', equipment: o.equipName || o.equipment || '',
        evidence: [occEv(o)], photos: o.thumb ? [o.thumb] : [], checks: ['위험요인이 현재도 남아 있는지 현장 확인', '개선 담당자·완료예정일 재확인'], action: { label: '개선 이행 확인 업무', taskTitle: `${o.siteName || ''} ${o.category || '위험요인'} 장기 미개선 사항 이행 확인` },
        basis: `기준 ${rules.longOpenDays}일 이상 미완료` });
    }
    if (on('recurAfterDone') && o.recurClass === '개선완료 후 재발 의심') {
      add({ key: `recur_${sc}`, type: 'recurAfterDone', level: '우선 검토', title: `${o.siteName || ''} ${o.category || '위험요인'} 개선 후 재발 의심`, site: o.site || null, siteName: o.siteName || '', equipment: o.equipName || o.equipment || '',
        evidence: [occEv(o)], photos: o.thumb ? [o.thumb] : [], checks: ['이전 개선조치가 근본 원인을 다뤘는지 확인', '같은 설비·작업의 다른 위치 확인'], action: { label: '재발 원인 특별점검 업무', taskTitle: `${o.siteName || ''} ${o.category || '위험요인'} 재발 원인 특별점검` }, basis: '반복 묶음 분류 기준' });
    } else if (on('repeatFound') && REPEAT_CLASSES.has(o.recurClass)) {
      add({ key: `repeat_${sc}`, type: 'repeatFound', level: '일반 확인', title: `${o.siteName || ''} ${o.category || '위험요인'} 반복 발견`, site: o.site || null, siteName: o.siteName || '', equipment: o.equipName || o.equipment || '',
        evidence: [occEv(o)], photos: o.thumb ? [o.thumb] : [], checks: ['반복 원인(설비·작업방법·관리) 확인', '위험성평가 반영 여부 확인'], action: { label: '반복 원인 확인 업무', taskTitle: `${o.siteName || ''} ${o.category || '위험요인'} 반복 원인 확인` }, basis: `분류: ${o.recurClass}` });
    }
  }
  // 2 기한 반복 초과(사업장 단위)
  if (on('overdueRepeat')) {
    const by = new Map(); for (const o of open) if (isYmd(o.dueAt) && o.dueAt < today) by.set(o.site || 0, [...(by.get(o.site || 0) || []), o]);
    for (const [site, list] of by) if (list.length >= rules.overdueMin) {
      add({ key: `overdue_${site}`, type: 'overdueRepeat', level: '우선 검토', title: `${list[0].siteName || ''} 개선기한 초과 ${list.length}건`, site: site || null, siteName: list[0].siteName || '', evidence: list.slice(0, 10).map(occEv), photos: list.map((o) => o.thumb).filter(Boolean).slice(0, 3),
        checks: ['기한이 지난 사유와 새 완료예정일 확인', '자원·외주 등 지연 원인 확인'], action: { label: '기한 초과 사항 점검 업무', taskTitle: `${list[0].siteName || ''} 개선기한 초과 사항 점검` }, basis: `기준 ${rules.overdueMin}건 이상` });
    }
  }
  // 5·9 설비(7.5 설비 우선순위 목록 재사용)
  for (const e of prio?.views?.equip || []) {
    const id = String(e.link || '').split('/').pop();
    if (on('equipRepeat') && e.reasons.some((r) => r.rule === 'sameEquip')) add({ key: `equip_${id}`, type: 'equipRepeat', level: '우선 검토', title: `${e.target} 반복 이상`, site: e.site || null, siteName: e.siteName || '', equipment: e.target,
      evidence: e.evidence.map((x, i) => ({ id: `eqev:${id}:${i}`, label: x.label, link: x.link, date: '' })), photos: e.evidence.map((x) => x.thumb).filter(Boolean).slice(0, 3), checks: e.checks, action: { label: '설비 중점 점검 업무', taskTitle: `${e.target} 중점 점검` }, basis: e.reasons.find((r) => r.rule === 'sameEquip').label });
    const st = e.reasons.find((r) => r.rule === 'cycle' || r.rule === 'stale');
    if (on('staleEquip') && st) add({ key: `staleEq_${id}`, type: 'staleEquip', level: st.rule === 'cycle' ? '일반 확인' : '자료 부족', title: `${e.target} ${st.rule === 'cycle' ? '점검주기 도래' : '점검 기록 없음'}`, site: e.site || null, siteName: e.siteName || '', equipment: e.target,
      evidence: [{ id: `eq:${id}:${st.rule}`, label: st.label, link: e.link, date: e.nextCheck || '' }], checks: ['설비 점검 일정 확인'], action: { label: '설비 점검 업무', taskTitle: `${e.target} 점검` }, basis: st.label });
  }
  // 10 점검자료 부족·미갱신(사업장)
  if (on('staleData')) for (const s of prio?.views?.today || []) {
    const gap = s.lastInspection ? daysBetween(s.lastInspection, today) : null;
    if (!s.inspections || gap >= rules.staleDays) add({ key: `stale_${s.site}`, type: 'staleData', level: '자료 부족', title: `${s.target} ${s.inspections ? `마지막 점검 ${gap}일 전` : '현장점검 기록 없음'}`, site: s.site, siteName: s.target,
      evidence: [{ id: `site:${s.site}:${s.lastInspection || 'none'}`, label: s.inspections ? `마지막 점검 ${s.lastInspection}(점검 ${s.inspections}건)` : '등록된 현장점검 없음', link: `/inspect?site=${s.site}`, date: s.lastInspection || '' }],
      checks: ['현장점검 일정 확인', '점검 기록이 없다는 것은 위험요인이 없다는 뜻이 아님'], action: { label: '현장점검 실시 업무', taskTitle: `${s.target} 현장점검 실시` }, basis: s.inspections ? `기준 ${rules.staleDays}일` : '점검 기록 없음' });
  }
  // 6 유사 업종 중대재해(수집 사례)
  const inds = ctx.siteIndustries || new Set(L('site').map((s) => s.data.industry).filter(Boolean));
  if (on('similarIncident')) for (const r of L('incident').filter((x) => formal(x) && !x.data.parentIncident)) { // 후속 보도는 같은 사고 — 근거로 따로 세지 않음
    const d = r.data.occurredAt || ''; const age = daysBetween(d, today);
    if (age == null || age < 0 || age > rules.incidentDays) continue;
    if (!/사망/.test(`${r.data.damage || ''} ${r.data.title || ''}`)) continue;
    const hit = (r.data.industries || []).filter((i) => inds.has(i)); if (!hit.length) continue;
    const type = r.data.accidentType || '유형 미확인';
    add({ key: `inc_${hit[0]}_${type}`, type: 'similarIncident', level: '우선 검토', title: `${hit[0]} 업종 ${type} 사망 사례(수집)`, evidence: [ev(r, ` — 발생 ${d}`)], laws: r.data.laws ? [{ label: String(r.data.laws).slice(0, 80), link: rp(r) }] : [],
      checks: ['당사 유사 공정·설비 여부 확인', '사고 원인은 공식 조사 결과 기준(조사 중이면 단정하지 않음)'], action: { label: '유사 위험 현장 확인 업무', taskTitle: `${hit[0]} ${type} 유사 위험 현장 확인`, cause: r.code, incidentRefs: [r.id] }, basis: `최근 ${rules.incidentDays}일 발생, 업종 ${hit.join('·')}` });
  }
  // 7·8 법령
  const lawDone = (r) => ['검토 완료'].includes(r.data.reviewStatus);
  for (const r of L('law_change').filter(formal)) {
    const ef = nextEffective(r, today); const left = ef ? daysBetween(today, ef) : null; // 조문별 시행일 포함 — 다음 시행일 기준
    if (on('lawSoon') && !lawDone(r) && left != null && left >= 0 && left <= rules.lawDays) {
      add({ key: `law_${r.id}`, type: 'lawSoon', level: left <= rules.lawUrgentDays ? '긴급 확인' : '우선 검토', title: `${T(r)} 시행 D-${left}`, evidence: [ev(r, ` — 시행 ${ef}`)], laws: [{ label: `${r.code} ${T(r)}`, link: rp(r) }],
        checks: ['해당 조문·시행일 원문 확인', '당사 적용 여부는 담당자 판단(공식 근거 확인 전 확정하지 않음)'], action: { label: '법령 변경 대응 검토 업무', taskTitle: `${T(r)} 시행 대응 검토`, cause: r.code }, basis: `시행일 ${ef}(기준 ${rules.lawDays}일, 긴급 ${rules.lawUrgentDays}일)` });
    } else if (on('stdChange') && !lawDone(r) && ['긴급', '중요'].includes(r.data.priority) && daysBetween(kd(r.createdAt), today) <= rules.stdDays) {
      add({ key: `std_${r.id}`, type: 'stdChange', level: '일반 확인', title: `${T(r)}(${r.data.priority})`, evidence: [ev(r)], laws: [{ label: `${r.code} ${T(r)}`, link: rp(r) }],
        checks: ['변경 전후 내용 확인', '관련 점검표·작업절차 반영 필요 여부 검토'], action: { label: '기준 변경 검토 업무', taskTitle: `${T(r)} 검토`, cause: r.code }, basis: `등록 ${kd(r.createdAt)}(기준 ${rules.stdDays}일)` });
    }
    // 14 후속조치 누락 / 13 교육
    const age = daysBetween(kd(r.createdAt), today);
    if (on('missingFollow') && r.data.responseNeeded && !r.data.responseDone && age >= rules.followDays && !linkedTasks(tasks, r).length)
      add({ key: `follow_${r.id}`, type: 'missingFollow', level: '우선 검토', title: `${T(r)} 대응 업무 미등록`, evidence: [ev(r, ` — 등록 ${age}일 전`)], laws: [{ label: `${r.code} ${T(r)}`, link: rp(r) }],
        checks: ['대응 필요 여부 재확인', '필요하면 업무 등록'], action: { label: '대응 업무 등록', taskTitle: `${T(r)} 대응`, cause: r.code }, basis: `'대응 필요' 표시 후 ${rules.followDays}일 이상 연결 업무 없음` });
    if (on('eduStale') && r.data.eduNeeded && age >= rules.followDays && !L('ppt').some((p) => (p.data.sourceIds || []).map(Number).includes(r.id)) && !linkedTasks(tasks, r).length)
      add({ key: `edu_${r.id}`, type: 'eduStale', level: '일반 확인', title: `${T(r)} 교육자료 미반영`, evidence: [ev(r)], laws: [{ label: `${r.code} ${T(r)}`, link: rp(r) }],
        checks: ['교육 필요 여부·대상 확인', '기존 교육자료 개정 필요 여부'], action: { label: '교육자료 개정 업무', taskTitle: `${T(r)} 교육자료 반영`, cause: r.code }, basis: "'교육 필요' 표시, 이 법령을 근거로 만든 교육 PPT·연결 업무 없음" });
    if (on('raReview') && r.data.raImpact && !lawDone(r) && !linkedTasks(tasks, r).length)
      add({ key: `raLaw_${r.id}`, type: 'raReview', level: '일반 확인', title: `${T(r)} 위험성평가 영향 검토`, evidence: [ev(r)], laws: [{ label: `${r.code} ${T(r)}`, link: rp(r) }],
        checks: ['위험성평가 운영 영향 내용 확인', '평가표·절차 개정 필요 여부'], action: { label: '위험성평가 재검토 업무', taskTitle: `${T(r)} 위험성평가 반영 검토`, cause: r.code }, basis: '위험성평가 운영 영향이 적혀 있고 검토 완료 전·연결 업무 없음' });
  }
  for (const r of L('incident').filter(formal)) {
    const age = daysBetween(kd(r.createdAt), today); const tl = linkedTasks(tasks, r).length;
    if (on('raReview') && (r.data.raNeeded || r.data.raReview === '필요') && !tl) add({ key: `raInc_${r.id}`, type: 'raReview', level: '일반 확인', title: `${T(r)} 위험성평가 반영 검토`, evidence: [ev(r)],
      checks: ['당사 유사 작업의 위험성평가 항목 확인'], action: { label: '위험성평가 재검토 업무', taskTitle: `${T(r)} 위험성평가 반영 검토`, cause: r.code, incidentRefs: [r.id] }, basis: '재해사례에 위험성평가 반영 필요 표시, 연결 업무 없음' });
    if (on('missingFollow') && (r.data.eduNeeded || r.data.contentNeeded) && age >= rules.followDays && !tl) add({ key: `followInc_${r.id}`, type: 'missingFollow', level: '일반 확인', title: `${T(r)} 후속(교육·콘텐츠) 미등록`, evidence: [ev(r)],
      checks: ['교육·콘텐츠 제작 필요 여부 재확인'], action: { label: '후속 업무 등록', taskTitle: `${T(r)} 사고사례 교육·콘텐츠`, cause: r.code, incidentRefs: [r.id] }, basis: `'교육·콘텐츠 필요' 표시 후 ${rules.followDays}일 이상 연결 업무 없음` });
  }
  for (const r of L('ra')) if (on('raReview') && r.data.reviewFlag) add({ key: `raFlag_${r.id}`, type: 'raReview', level: '일반 확인', title: `${T(r)} 검토 필요 표시`, site: r.data.site || null, siteName: siteNm(r.data.site), evidence: [ev(r)],
    checks: ['기준 변경 내용 확인 후 평가표 수정'], action: { label: '위험성평가 재검토 업무', taskTitle: `${T(r)} 재검토`, cause: r.code }, basis: "위험성평가 자료의 '검토 필요(기준 변경)' 표시" });
  if (on('eduStale')) for (const p of L('ppt').filter((p) => ['검토 완료', '자료실 등록'].includes(p.data.status))) {
    const age = daysBetween(kd(p.updatedAt || p.createdAt), today);
    if (age >= rules.eduDays) add({ key: `pptOld_${p.id}`, type: 'eduStale', level: '참고사항', title: `${T(p)} ${age}일 미갱신`, evidence: [ev(p, ` — 마지막 수정 ${kd(p.updatedAt || p.createdAt)}`)], checks: ['최근 법령·사고사례 반영 여부 확인'], action: { label: '교육자료 갱신 검토 업무', taskTitle: `${T(p)} 갱신 검토`, cause: p.code }, basis: `기준 ${rules.eduDays}일` });
  }
  // 12 계절성(참고)
  if (on('season')) {
    const m = Number(today.slice(5, 7));
    for (const t of SEASON_TOPICS.filter((x) => x.months.includes(m))) add({ key: `season_${t.key}_${today.slice(0, 7)}`, type: 'season', level: '참고사항', title: t.label, evidence: [{ id: `season:${t.key}:${today.slice(0, 7)}`, label: `${t.months.join('·')}월 계절 주제(관리 기준표)`, link: '/calendar', date: `${today.slice(0, 7)}-01` }],
      checks: [`관련 작업(${t.words.join('·')}) 사전 점검`], action: { label: '계절 안전활동 업무', taskTitle: `${today.slice(0, 7)} ${t.label} 사전 점검` }, basis: '이번 달 해당 계절 주제' });
  }
  const order = (a) => ALERT_LEVELS.indexOf(a.level);
  return [...out.values()].map((a) => {
    const dates = a.evidence.map((e) => e.date).filter(isYmd).sort();
    const t = ALERT_TYPE[a.type];
    return { ...a, typeLabel: t.label, typeBasis: t.basis, history: a.evidence.length, firstDate: dates[0] || '', lastDate: dates.at(-1) || '', evIds: a.evidence.map((e) => e.id) };
  }).sort((a, b) => order(a) - order(b) || String(b.lastDate).localeCompare(String(a.lastDate)) || a.key.localeCompare(b.key));
}

// 처리 상태 반영: 해제 후에는 새 근거가 생긴 경우에만 다시 '재검토 필요(새 근거)'로 올린다.
export function applyAlertStates(alerts, states = {}) {
  return alerts.map((a) => {
    const s = states[a.key]; if (!s) return { ...a, status: '신규', newEvidence: [] };
    if (s.status === '해제') {
      const was = new Set(s.resolvedEv || []); const fresh = a.evIds.filter((id) => !was.has(id));
      if (!fresh.length) return { ...a, status: '해제', resolved: true, newEvidence: [], state: s };
      return { ...a, status: '재검토 필요(새 근거)', reopened: true, newEvidence: fresh, state: s };
    }
    return { ...a, status: s.status || '신규', newEvidence: [], state: s };
  });
}
export function alertCounts(alerts) {
  const c = Object.fromEntries(ALERT_LEVELS.map((l) => [l, 0])); for (const a of alerts) if (!a.resolved) c[a.level] += 1;
  return c;
}
export function validateManualAlert(b = {}) {
  const title = String(b.title || '').trim(); if (!title || title.length > 100) return { error: '제목은 1~100자로 입력해 주세요.' };
  const detail = String(b.detail || '').trim(); if (detail.length > 1000) return { error: '내용은 1000자 이내입니다.' };
  const site = b.site ? Number(b.site) : null; if (b.site && !Number.isInteger(site)) return { error: '사업장을 확인해 주세요.' };
  return { alert: { title, detail, site, equipment: String(b.equipment || '').trim().slice(0, 60), place: String(b.place || '').trim().slice(0, 60) } };
}

// ═════════ 8-G 법령·정책 관제 ═════════
export const LAW_STAGES = ['신규 발표', '입법예고', '행정예고', '심의 및 검토', '공포', '시행 예정', '시행', '개정', '폐지', '정정'];
export const LAW_TARGETS = [
  ['중대재해처벌법 및 하위법령', /중대재해/], ['산업안전보건기준에 관한 규칙', /안전보건기준/], ['산업안전보건법 및 하위법령', /산업안전보건법|산안법|산업안전보건법\s*시행/],
  ['위험성평가 관련 지침', /위험성\s*평가/], ['인정 및 재인정 심사기준', /재?인정|우수사업장/], ['고용노동부 고시', /고시/], ['행정해석', /해석|질의|회시/], ['행정규칙', /훈령|예규|지침|규정/],
  ['안전보건기술지침', /KOSHA\s*GUIDE|기술지침/i], ['정부 지원사업', /지원사업|지원\s*사업|보조금|컨설팅\s*지원/], ['주요 안전보건 연구자료', /연구|보고서/], ['정부 감독 및 점검방향', /감독|점검\s*방향|기획\s*점검/],
  ['고용노동부 주요 정책', /정책|대책|로드맵|계획/], ['한국산업안전보건공단 주요 공지', /공단|KOSHA/i],
];
export const watchTargetOf = (r) => {
  const t = `${T(r)} ${(r.data.infoTypes || []).join(' ')} ${r.data.sourceOrg || ''}`;
  if ((r.data.infoTypes || []).includes('정책 및 감독 동향')) return /감독|점검/.test(t) ? '정부 감독 및 점검방향' : '고용노동부 주요 정책';
  if ((r.data.infoTypes || []).includes('안전보건 기술지침')) return '안전보건기술지침';
  return (LAW_TARGETS.find(([, re]) => re.test(t)) || ['기타'])[0];
};
// 8.5 G1: 담당자가 직접 지정한 진행 단계(수집 자료에 '심의 및 검토' 등 표시가 없을 때). 지정값이 있으면 자동 분류보다 우선한다.
export const lawStageManual = (r) => (r?.type === 'law_change' && LAW_STAGES.includes(r.data?.lawStageManual) ? r.data.lawStageManual : '');
export function validateLawStage(body) {
  const stage = String(body?.stage ?? '').trim(); const note = String(body?.note ?? '').trim().slice(0, 300);
  if (stage && !LAW_STAGES.includes(stage)) return { error: `진행 단계는 ${LAW_STAGES.join('·')} 중에서 고르세요.` };
  if (stage && stage !== '신규 발표' && !note) return { error: '직접 지정할 때는 근거(공식 발표·공문 등)를 적어 주세요.' };
  return { stage, note };
}
export function lawStage(r, today = kstToday()) {
  if (r.type === 'info') return '신규 발표';
  const manual = lawStageManual(r); if (manual) return manual;
  const ls = r.data.lawStatus || ''; const ef = r.data.effectiveAt || '';
  if (/정정/.test(T(r))) return '정정';
  if (ls === '폐지' || r.data.changeType === '폐지') return '폐지';
  if (ls === '입법예고') return '입법예고';
  if (ls === '행정예고') return '행정예고';
  if (ls === '연혁(이전 버전)') return '개정';
  if (ls === '공포(시행 예정)' || ls === '일부 시행(시행 예정 조문 있음)') return isYmd(ef) && ef > today ? '시행 예정' : isYmd(ef) ? '시행' : '공포';
  if (ls === '시행 중') return '시행';
  if (isYmd(ef)) return ef > today ? '시행 예정' : '시행';
  if (isYmd(r.data.promulgatedAt)) return '공포';
  return '확인 필요';
}
export const LAW_NOTICE = '진행 단계는 등록 자료의 상태·시행일로 분류했습니다(심의 단계는 수집 자료에 표시가 없어 자동 분류하지 않음). 공식 근거가 없으면 당사 적용 의무를 확정하지 않으며, 최종 적용 결정은 담당자가 합니다.';
const LAW_APPLY = new Set(['적용 대상', '일부 적용']);
export function deadlinesOf(r, tasks) {
  const lt = linkedTasks(tasks, r);
  const mgr = [r.data.companyApplyAt, ...lt.map((t) => t.data.dueAt)].filter(isYmd).sort()[0] || '';
  const legal = [r.data.effectiveAt, ...lt.map((t) => t.data.legalDue)].filter(isYmd).sort()[0] || '';
  return {
    legal: legal ? { date: legal, basis: r.data.effectiveAt === legal ? '시행일(등록값 — 원문 부칙 확인)' : '연결 업무의 법정기한' } : null,
    manager: mgr ? { date: mgr, basis: r.data.companyApplyAt === mgr ? '사내 적용일(담당자 입력)' : '연결 업무 완료 예정일' } : null,
    ai: null, aiNote: 'AI 권장기한은 AI 추천 후속조치 화면에서 따로 봅니다(법정·관리자 기한과 섞지 않음).',
    tasks: lt.map((t) => ({ id: t.id, code: t.code, title: T(t), dueAt: t.data.dueAt || '', status: t.data.status || '' })),
  };
}
export function lawWatch(lists, { today = kstToday(), nowMs = Date.now() } = {}) {
  const tasks = (lists.task || []).filter(live);
  const laws = (lists.law_change || []).filter((r) => live(r) && formal(r)); const infos = (lists.info || []).filter((r) => live(r) && formal(r));
  const row = (r) => ({ id: r.id, type: r.type, code: r.code, title: T(r), link: rp(r), stage: lawStage(r, today), stageManual: !!lawStageManual(r), stageNote: lawStageManual(r) ? String(r.data.lawStageNote || '') : '', target: watchTargetOf(r), priority: r.data.priority || '일반', effectiveAt: nextEffective(r, today) || r.data.effectiveAt || '', effectiveMain: r.data.effectiveAt || '', effectiveDates: lawDates(r), createdAt: kd(r.createdAt),
    reviewStatus: r.data.reviewStatus || '', applicability: r.data.applicability || '', dl: r.type === 'law_change' ? deadlinesOf(r, tasks) : null });
  const created = (r) => new Date(r.createdAt || 0).getTime();
  const both = [...laws, ...infos];
  const ef = (r, a, b) => lawDates(r).some((x) => { const d = daysBetween(today, x); return d != null && d > a && d <= b; });
  const imp = (r) => ['긴급', '중요'].includes(r.data.priority);
  const sortEf = (a, b) => String(a.effectiveAt).localeCompare(String(b.effectiveAt));
  const lists2 = {
    new24h: both.filter((r) => nowMs - created(r) <= 86400000).map(row),
    week7: both.filter((r) => imp(r) && daysBetween(kd(r.createdAt), today) <= 7).map(row),
    changes30: laws.filter((r) => daysBetween(kd(r.createdAt), today) <= 30 || (isYmd(r.data.promulgatedAt) && daysBetween(r.data.promulgatedAt, today) >= 0 && daysBetween(r.data.promulgatedAt, today) <= 30)).map(row),
    upcoming30: laws.filter((r) => ef(r, -1, 30)).map(row).sort(sortEf),
    upcoming90: laws.filter((r) => ef(r, 30, 90)).map(row).sort(sortEf),
    reviewWait: laws.filter((r) => r.data.reviewStatus !== '검토 완료').map(row),
    noTask: laws.filter((r) => (LAW_APPLY.has(r.data.applicability) || ['적용', '일부 적용'].includes(r.data.finalDecision) || r.data.responseNeeded) && !r.data.responseDone && !linkedTasks(tasks, r).length).map(row),
    siteReview: laws.filter((r) => r.data.applicability === '추가 검토 필요' || r.data.finalDecision === '보류(추가 확인)').map(row),
    policy: infos.filter((r) => ['고용노동부 주요 정책', '정부 감독 및 점검방향', '정부 지원사업'].includes(watchTargetOf(r)) && daysBetween(kd(r.createdAt), today) <= 30).map(row),
  };
  const stages = Object.fromEntries([...LAW_STAGES, '확인 필요'].map((s) => [s, 0])); for (const r of laws) stages[lawStage(r, today)] += 1;
  const targets = {}; for (const r of both) { const k = watchTargetOf(r); targets[k] = (targets[k] || 0) + 1; }
  return { lists: Object.fromEntries(Object.entries(lists2).map(([k, v]) => [k, v.slice(0, 50)])), counts: Object.fromEntries(Object.entries(lists2).map(([k, v]) => [k, v.length])), stages, targets, notice: LAW_NOTICE, total: { laws: laws.length, infos: infos.length } };
}
export const LAW_VIEWS = [['new24h', '최근 24시간 신규정보'], ['week7', '최근 7일 주요정보'], ['changes30', '최근 30일 변경사항'], ['upcoming30', '향후 30일 시행 예정'], ['upcoming90', '31~90일 시행 예정'],
  ['reviewWait', '검토대기 법령'], ['noTask', '관련 업무 미등록'], ['siteReview', '사업장 적용 여부 검토대상'], ['policy', '정부 감독 및 정책동향(30일)']];
// 법령 변경 한 건에 연결된 자료(관리번호·근거 자료 연결로 찾음 — 추정 연결 아님)
export function lawLinks(r, lists) {
  const has = (x) => JSON.stringify(x.data || {}).includes(r.code);
  const pick = (t, f) => (lists[t] || []).filter((x) => live(x) && f(x)).slice(0, 10).map((x) => ({ id: x.id, code: x.code, title: T(x), link: rp(x) }));
  return {
    compare: { before: r.data.before || '', after: r.data.after || '', articleCompare: r.data.articleCompare || '', compareNote: r.data.compareNote || '' },
    url: r.data.url || '', target: r.data.target || '', industries: r.data.industries || [], prepNeeds: r.data.prepNeeds || '', impact: r.data.impact || '', applicability: r.data.applicability || '', finalDecision: r.data.finalDecision || '',
    edu: pick('ppt', (x) => (x.data.sourceIds || []).map(Number).includes(r.id)), checklists: pick('checklist', has), ra: pick('ra', has), obligations: pick('obligation', (x) => Number(x.data.lawChange || x.data.lawChangeId) === r.id || has(x)),
    tasks: pick('task', (x) => linkedTasks([x], r).length > 0),
  };
}

// ═════════ 8-H 산업재해 분석 ═════════
export const INCIDENT_NOTICE = '아래 수치는 이 시스템에 수집·등록된 재해 사례 수입니다. 공식 산업재해 통계(발생건수)가 아니며, 공식 통계는 이 시스템에 연동되어 있지 않습니다. 같은 사고의 여러 기사·후속 보도는 하나의 사례로 묶어 셉니다(선행 자료 연결 기준).';
export const INTERNAL_ORIGIN = '당사 내부 사고';
const incDate = (r) => r.data.occurredAt || (r.data.occurredMonth ? `${r.data.occurredMonth}-01` : '');
const injuryOf = (r) => (/사망/.test(`${r.data.damage || ''} ${r.data.title || ''}`) ? '사망' : /부상|골절|중상|경상/.test(`${r.data.damage || ''}`) ? '부상' : '미기재');
export function incidentCases(records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const rootOf = (r) => { let c = r; const seen = new Set(); while (c.data.parentIncident && byId.has(Number(c.data.parentIncident)) && !seen.has(c.id)) { seen.add(c.id); c = byId.get(Number(c.data.parentIncident)); } return c; };
  const cases = new Map();
  for (const r of records) { const root = rootOf(r); const c = cases.get(root.id) || { root, items: [] }; c.items.push(r); cases.set(root.id, c); }
  return [...cases.values()].map(({ root, items }) => ({ id: root.id, code: root.code, title: T(root), link: rp(root), date: incDate(root), type: root.data.accidentType || '미확인', industries: root.data.industries || [], process: root.data.process || '',
    equipment: root.data.equipmentText || (Array.isArray(root.data.equipment) ? root.data.equipment.join('·') : root.data.equipment || ''), agent: root.data.agent || '', injury: injuryOf(root), place: root.data.place || '', causeStatus: root.data.causeStatus || '',
    internal: root.data.origin === INTERNAL_ORIGIN, articles: items.length, prevention: root.data.prevention || '', items: items.map((x) => ({ id: x.id, code: x.code, title: T(x), link: rp(x) })) }));
}
export function incidentAnalysis(records, { today = kstToday(), industry = '', siteIndustries = [] } = {}) {
  const recs = records.filter((r) => live(r) && formal(r));
  const draft = records.filter((r) => live(r) && !formal(r)).length;
  let cases = incidentCases(recs);
  if (industry) cases = cases.filter((c) => c.industries.includes(industry));
  const ext = cases.filter((c) => !c.internal); const internal = cases.filter((c) => c.internal);
  const inRange = (c, a, b) => { const d = daysBetween(c.date, today); return d != null && d >= a && d <= b; };
  const count = (list, f) => { const m = new Map(); for (const c of list) { const k = f(c); if (k) m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k, 'ko')); };
  const months = []; for (let i = 11; i >= 0; i--) { const d = toD(`${today.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() - i); months.push(d.toISOString().slice(0, 7)); }
  const types = count(ext, (c) => c.type).slice(0, 6).map((x) => x.k);
  const monthly = months.map((m) => ({ month: m, total: ext.filter((c) => c.date.startsWith(m)).length, byType: Object.fromEntries(types.map((t) => [t, ext.filter((c) => c.date.startsWith(m) && c.type === t).length])) }));
  const cur = count(ext.filter((c) => inRange(c, 0, 29)), (c) => c.type); const prev = count(ext.filter((c) => inRange(c, 30, 59)), (c) => c.type);
  const increase = cur.map((x) => ({ type: x.k, cur: x.n, prev: prev.find((p) => p.k === x.k)?.n || 0 })).filter((x) => x.cur > x.prev).sort((a, b) => (b.cur - b.prev) - (a.cur - a.prev));
  const m = Number(today.slice(5, 7)); const near = new Set([m === 1 ? 12 : m - 1, m, m === 12 ? 1 : m + 1]);
  const seasonal = count(ext.filter((c) => c.date && near.has(Number(c.date.slice(5, 7)))), (c) => c.type);
  // 동일 사고 의심(연결되지 않은 서로 다른 사례: 같은 발생일·재해 유형·업종)
  const dup = new Map(); for (const c of ext) if (isYmd(c.date)) { const k = `${c.date}|${c.type}|${c.industries.slice().sort().join(',')}`; dup.set(k, [...(dup.get(k) || []), c]); }
  const dupSuspects = [...dup.values()].filter((l) => l.length > 1).map((l) => l.map((c) => ({ id: c.id, code: c.code, title: c.title, link: c.link, date: c.date }))).slice(0, 20);
  const ours = new Set(siteIndustries);
  const byIndustry = ['레미콘', '석산', '아스콘'].map((ind) => ({ industry: ind, cases: ext.filter((c) => c.industries.includes(ind)).length, top: count(ext.filter((c) => c.industries.includes(ind)), (c) => c.type).slice(0, 3) }));
  return {
    notice: INCIDENT_NOTICE, industry, draft,
    totals: { externalCases: ext.length, externalArticles: ext.reduce((a, c) => a + c.articles, 0), internalCases: internal.length, deaths: ext.filter((c) => c.injury === '사망').length, injuries: ext.filter((c) => c.injury === '부상').length, unknownInjury: ext.filter((c) => c.injury === '미기재').length },
    recent: ext.filter((c) => inRange(c, 0, 30)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15),
    ours: ext.filter((c) => c.industries.some((i) => ours.has(i))).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 15),
    internal: internal.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 15),
    monthly, types, byIndustry, byEquipment: count(ext, (c) => c.equipment).slice(0, 10), agents: count(ext, (c) => c.agent).filter((x) => x.n >= 2).slice(0, 10), byProcess: count(ext, (c) => c.process).slice(0, 10),
    increase, increaseNote: '최근 30일과 그 전 30일의 수집 사례 수 비교입니다. 보도·수집이 늘어난 것이며 실제 재해 증가를 뜻하지 않을 수 있습니다.',
    seasonal: seasonal.slice(0, 6), seasonNote: `${[...near].join('·')}월(올해·이전 연도 포함) 수집 사례의 재해 유형`,
    prevention: ext.filter((c) => c.prevention).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8).map((c) => ({ id: c.id, code: c.code, title: c.title, link: c.link, text: c.prevention.slice(0, 300) })),
    dupSuspects, dupNote: '발생일·재해 유형·업종이 같지만 선행 자료로 연결되지 않은 사례입니다. 같은 사고인지 담당자가 확인해 연결하세요(자동으로 합치지 않음).',
  };
}

// ═════════ 8-I 위험성평가 통합 ═════════
export const RA_NOTICE = '근로자 참여·서명·평가완료·개선결과는 담당자가 기록한 값만 보여 줍니다(시스템·AI가 만들지 않음). 수시 위험성평가 실시 의무 여부는 공식 기준과 실제 작업조건을 확인한 후 담당자가 판단합니다.';
const topBand = (r, row) => {
  const sheet = { method: r.data.raMethod, freqMax: r.data.freqMax, sevMax: r.data.sevMax, bands: r.data.bands };
  const m = sheet.method || '빈도·강도법';
  if (m === '3단계 판단법') return { now: row.grade3 === '상', after: row.grade3After === '상' };
  if (m === '체크리스트법') return { now: row.check === '부적합', after: false };
  const bands = parseBands(sheet.bands); if (!bands.length) return { now: false, after: false, noBand: true };
  const c = calcRow(row, sheet); const top = bands.at(-1);
  return { now: c.risk != null && c.risk >= top.min, after: c.riskAfter != null && c.riskAfter >= top.min };
};
export function raOverview(lists, { today = kstToday(), sites = [], repeatBySite = new Map(), insBySite = new Map() } = {}) {
  const ras = (lists.ra || []).filter(live); const tasks = (lists.task || []).filter(live);
  const incidents = (lists.incident || []).filter((r) => live(r) && formal(r)); const laws = (lists.law_change || []).filter((r) => live(r) && formal(r));
  const certs = (lists.cert || []).filter(live);
  const year = today.slice(0, 4);
  const siteRows = sites.map((s) => {
    const mine = ras.filter((r) => Number(r.data.site) === s.id);
    const sheets = mine.filter((r) => Array.isArray(r.data.sheetRows) && r.data.sheetRows.length);
    const rows = sheets.flatMap((r) => r.data.sheetRows.map((row) => ({ r, row })));
    const imp = rows.filter(({ r, row }) => topBand(r, row).now);
    const openMeasures = rows.filter(({ row }) => String(row.measures || '').trim() && !isYmd(row.doneAt));
    const residual = rows.filter(({ r, row }) => isYmd(row.doneAt) && topBand(r, row).after);
    const kinds = {}; for (const r of mine) { const k = r.data.raKind || r.data.section || '구분 없음'; kinds[k] = (kinds[k] || 0) + 1; }
    const last = mine.map((r) => r.data.evalDate).filter(isYmd).sort().at(-1) || '';
    return { site: s.id, name: s.data.name, industry: s.data.industry || '', records: mine.length, sheets: sheets.length, rows: rows.length, kinds, lastEval: last, thisYear: mine.filter((r) => String(r.data.evalDate || '').startsWith(year)).length,
      important: imp.length, openMeasures: openMeasures.length, residual: residual.length, noBand: sheets.filter((r) => !['3단계 판단법', '체크리스트법'].includes(r.data.raMethod) && !parseBands(r.data.bands).length).length,
      participants: { recorded: sheets.filter((r) => String(r.data.participants || '').trim()).length, of: sheets.length }, share: { recorded: sheets.filter((r) => String(r.data.shareMethod || '').trim()).length, of: sheets.length },
      evidence: { recorded: sheets.filter((r) => String(r.data.evidence || '').trim()).length, of: sheets.length }, status: mine.length ? '' : '위험성평가 기록 없음(확인 필요)' };
  });
  const procCount = new Map(); for (const r of ras) for (const row of r.data.sheetRows || []) { const k = String(row.process || '').trim() || '(공정 미입력)'; procCount.set(k, (procCount.get(k) || 0) + 1); }
  // 자동 추천(검토 권장 — 의무 판단 아님)
  const recs = [];
  for (const s of siteRows) {
    const lastEval = s.lastEval || '0000-00-00';
    const incNew = incidents.filter((r) => !r.data.parentIncident && (r.data.industries || []).includes(s.industry) && isYmd(r.data.occurredAt) && r.data.occurredAt > lastEval && daysBetween(r.data.occurredAt, today) <= 180);
    if (incNew.length) recs.push({ kind: '신규 사고 발생에 따른 검토사항', site: s.site, siteName: s.name, n: incNew.length, evidence: incNew.slice(0, 5).map((r) => ev(r)), why: `마지막 평가일(${s.lastEval || '없음'}) 이후 같은 업종(${s.industry}) 재해사례 ${incNew.length}건` });
    const lawNew = laws.filter((r) => String(r.data.raImpact || '').trim() && kd(r.createdAt) > lastEval && (!(r.data.industries || []).length || (r.data.industries || []).includes(s.industry)));
    if (lawNew.length) recs.push({ kind: '법령 변경에 따른 검토사항', site: s.site, siteName: s.name, n: lawNew.length, evidence: lawNew.slice(0, 5).map((r) => ev(r)), why: `마지막 평가일 이후 위험성평가 영향이 적힌 법령 변경 ${lawNew.length}건` });
    const rep = repeatBySite.get(s.site) || 0;
    if (rep) recs.push({ kind: '반복 지적사항의 위험성평가 반영 검토', site: s.site, siteName: s.name, n: rep, evidence: [{ id: `rep:${s.site}`, label: `반복·재발 묶음 위험요인 ${rep}건`, link: `/inspect/recur?site=${s.site}`, date: '' }], why: '현장점검 반복 발견 묶음' });
    if (s.residual) recs.push({ kind: '개선 후 잔여 위험요인 확인', site: s.site, siteName: s.name, n: s.residual, evidence: [], why: `조치 완료일이 있지만 개선 후 위험성이 사내 최고 등급인 행 ${s.residual}건` });
    const ins = insBySite.get(s.site) || 0;
    if (ins && s.sheets && s.evidence.recorded < s.sheets) recs.push({ kind: '평가서와 현장사진 연결 추천', site: s.site, siteName: s.name, n: s.sheets - s.evidence.recorded, evidence: [{ id: `ins:${s.site}`, label: `현장점검 ${ins}건`, link: `/inspect?site=${s.site}`, date: '' }], why: '현장점검 기록이 있으나 증빙자료 확인 기록이 없는 평가표' });
  }
  recs.push({ kind: '설비 변경에 따른 검토사항', site: null, siteName: '', n: 0, evidence: [], why: '설비 변경 기록이 위험성평가와 연결되어 있지 않아 자동 추천하지 않습니다(설비 변경 시 담당자가 수시평가 필요 여부 판단).', unavailable: true });
  const certRows = certs.map((c) => ({ id: c.id, code: c.code, title: T(c), link: rp(c), site: c.data.site || null, status: c.data.status || '', validUntil: c.data.validUntil || '', left: daysBetween(today, c.data.validUntil), auditAt: c.data.auditAt || '', nextPrepAt: c.data.nextPrepAt || '' }))
    .sort((a, b) => String(a.validUntil || '9999').localeCompare(String(b.validUntil || '9999')));
  const tot = (k) => siteRows.reduce((a, s) => a + (typeof s[k] === 'number' ? s[k] : 0), 0);
  return { notice: RA_NOTICE, sites: siteRows, unevaluated: siteRows.filter((s) => !s.records).map((s) => ({ site: s.site, name: s.name })),
    totals: { records: tot('records'), important: tot('important'), openMeasures: tot('openMeasures'), residual: tot('residual'), participants: frac(siteRows.reduce((a, s) => a + s.participants.recorded, 0), siteRows.reduce((a, s) => a + s.participants.of, 0)), share: frac(siteRows.reduce((a, s) => a + s.share.recorded, 0), siteRows.reduce((a, s) => a + s.share.of, 0)) },
    processes: [...procCount.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n).slice(0, 12), recs, certs: certRows,
    tasksOpen: tasks.filter((t) => /위험성\s*평가/.test(T(t)) && !FLOW_CLOSED.includes(t.data.flow) && !['완료', '취소'].includes(t.data.status)).length };
}

// ═════════ 8-J 교육 통합 ═════════
export const EDU_TYPES = ['정기안전보건교육', '채용 시 교육', '작업내용 변경 시 교육', '특별교육', '관리감독자 교육', '위험성평가 교육', '계절별 안전교육', '사고사례 교육', 'TBM 교육', '협력업체 교육', '사용자 지정 교육'];
export const EDU_TARGETS = ['사무직', '사무직 외 근로자', '관리감독자', '신규 근로자', '협력업체', '운송종사자', '사용자 지정 대상'];
export const EDU_SET_STATES = ['계획', '연기', '취소'];
export const EDU_NOTICE = "교육자료 제작 완료는 교육 실시가 아닙니다. '실시 완료'는 담당자가 실시일·인원·시간을 기록한 경우에만 표시합니다. 법정교육 시간·적용조건은 최신 공식 근거를 확인해 관리자가 입력합니다.";
export const EDU_OUTPUTS = [['PPTX·교육용 PDF·강사용 교안·근로자 요약·평가문제·정답 해설·내레이션', '/ppt/new'], ['SRT 자막 초안', '/ppt/srt'], ['TBM·포스터·카드뉴스', '/creative/new']];
const READY_PPT = new Set(['검토 완료', '자료실 등록']); const READY_CONTENT = new Set(['제작 완료', '배포 완료']);
export function materialReady(m) { return !!m && ((m.type === 'ppt' && READY_PPT.has(m.data.status)) || (m.type === 'content' && READY_CONTENT.has(m.data.status)) || (m.type === 'creative' && /확정|완료|검토 완료/.test(m.data.status || '')) || m.type === 'doc'); }
export function eduState(p, getRec) {
  if (p.status === '취소' || p.status === '연기') return p.status;
  if (p.held?.at) return '실시 완료';
  const mats = (p.materials || []).map(getRec).filter((m) => live(m));
  if (mats.some(materialReady)) return '자료 준비 완료';
  if (mats.length) return '자료 준비 중';
  return '계획';
}
const S = (v, n) => String(v ?? '').trim().slice(0, n);
export function validateEduPlan(b = {}, { siteIds = null } = {}) {
  const year = Number(b.year); if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: '연도를 확인해 주세요.' };
  const month = b.month === '' || b.month == null ? null : Number(b.month); if (month != null && (!Number.isInteger(month) || month < 1 || month > 12)) return { error: '월은 1~12입니다.' };
  const date = S(b.date, 10); if (date && (!isYmd(date) || !date.startsWith(String(year)))) return { error: '교육 예정일은 계획 연도 안의 날짜여야 합니다.' };
  if (date && month && Number(date.slice(5, 7)) !== month) return { error: '교육 예정일과 월이 다릅니다.' };
  if (!EDU_TYPES.includes(b.eduType)) return { error: '교육 유형을 고르세요.' };
  const targets = [...new Set(Array.isArray(b.targets) ? b.targets : [])]; if (!targets.length || targets.some((t) => !EDU_TARGETS.includes(t))) return { error: '교육 대상을 하나 이상 고르세요.' };
  const topic = S(b.topic, 200); if (!topic || topic.length > 100) return { error: '교육 주제는 1~100자입니다.' };
  const hours = b.hours === '' || b.hours == null ? null : Number(b.hours); if (hours != null && !(hours > 0 && hours <= 100)) return { error: '교육시간은 0 초과 100 이하(시간)입니다.' };
  const status = b.status || '계획'; if (!EDU_SET_STATES.includes(status)) return { error: "상태는 계획·연기·취소만 직접 고릅니다('실시 완료'는 실시 기록으로만)." };
  const site = b.site ? Number(b.site) : null; if (site && siteIds && !siteIds.has(site)) return { error: '사업장을 찾을 수 없습니다.' };
  const materials = [...new Set((Array.isArray(b.materials) ? b.materials : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))]; if (materials.length > 20) return { error: '교육자료는 20개까지 연결합니다.' };
  return { plan: { year, month: month ?? (date ? Number(date.slice(5, 7)) : null), date, eduType: b.eduType, targets, topic, hours, status, site, materials, owner: S(b.owner, 50), legalBasis: S(b.legalBasis, 200), note: S(b.note, 500) } };
}
export const EDU_FIELDS = ['year', 'month', 'date', 'eduType', 'targets', 'topic', 'hours', 'status', 'site', 'materials', 'owner', 'legalBasis', 'note'];
export function eduDiff(a, b) { const out = {}; for (const k of EDU_FIELDS) if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out[k] = [a[k] ?? null, b[k] ?? null]; return out; }
export function validateHeld(b = {}, today = kstToday()) {
  const at = S(b.at, 10); if (!isYmd(at) || at > today) return { error: '실시일은 오늘 이전 날짜로 입력해 주세요.' };
  const count = Number(b.count); if (!Number.isInteger(count) || count < 1 || count > 100000) return { error: '참석 인원은 1 이상 정수입니다.' };
  const hours = Number(b.hours); if (!(hours > 0 && hours <= 100)) return { error: '실시 시간은 0 초과 100 이하(시간)입니다.' };
  return { held: { at, count, hours, instructor: S(b.instructor, 50), evidence: S(b.evidence, 500), note: S(b.note, 500) } };
}
export function eduSummary(plans, getRec, { today = kstToday(), year } = {}) {
  const act = plans.filter((p) => !p.deletedAt && p.year === year && p.status !== '취소');
  const due = act.filter((p) => (p.date ? p.date <= today : p.month ? `${year}-${String(p.month).padStart(2, '0')}` <= today.slice(0, 7) : false));
  const held = act.filter((p) => p.held?.at);
  const ready = act.filter((p) => (p.materials || []).map(getRec).some(materialReady));
  const byMonth = Array.from({ length: 12 }, (_, i) => { const m = i + 1; const l = act.filter((p) => p.month === m); return { month: m, plans: l.length, held: l.filter((p) => p.held?.at).length, ready: l.filter((p) => (p.materials || []).map(getRec).some(materialReady)).length }; });
  const byType = EDU_TYPES.map((t) => ({ k: t, plans: act.filter((p) => p.eduType === t).length, held: act.filter((p) => p.eduType === t && p.held?.at).length })).filter((x) => x.plans);
  const byTarget = EDU_TARGETS.map((t) => ({ k: t, plans: act.filter((p) => p.targets.includes(t)).length, held: act.filter((p) => p.targets.includes(t) && p.held?.at).length })).filter((x) => x.plans);
  return { year, plans: act.length, canceled: plans.filter((p) => !p.deletedAt && p.year === year && p.status === '취소').length, progress: frac(held.length, due.length), prepared: frac(ready.length, act.length),
    progressNote: '교육진행률 = 실시 기록이 있는 계획 ÷ 예정일(또는 예정 월)이 지난 계획(취소 제외)', preparedNote: '자료 준비율 = 검토 완료·자료실 등록·제작 완료된 교육자료가 연결된 계획 ÷ 전체 계획(취소 제외)',
    hoursHeld: Math.round(held.reduce((a, p) => a + Number(p.held.hours || 0), 0) * 10) / 10, attendees: held.reduce((a, p) => a + Number(p.held.count || 0), 0), byMonth, byType, byTarget, notice: EDU_NOTICE };
}
// 규칙 기반 주제 후보(AI 아님): 근거 자료가 있는 것만
export function eduTopicCandidates(lists, { today = kstToday(), plans = [], year, eduOpen = [] } = {}) {
  const have = plans.filter((p) => !p.deletedAt && p.year === year).map((p) => p.topic);
  const dupOf = (t) => have.find((h) => h.includes(t) || t.includes(h)) || '';
  const out = [];
  const push = (topic, eduType, basis, evidence = []) => { if (out.some((x) => x.topic === topic)) return; out.push({ topic, eduType, basis, evidence, duplicate: dupOf(topic) }); };
  const inc = (lists.incident || []).filter((r) => live(r) && formal(r) && !r.data.parentIncident && isYmd(r.data.occurredAt) && daysBetween(r.data.occurredAt, today) <= 90 && r.data.accidentType); // 후속 보도(선행 자료 연결)는 사례 수에서 뺀다
  const byType = new Map(); for (const r of inc) byType.set(r.data.accidentType, [...(byType.get(r.data.accidentType) || []), r]);
  for (const [t, l] of [...byType.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 3)) push(`${t} 재해 사례와 예방`, '사고사례 교육', `최근 90일 ${t} 수집 사례 ${l.length}건`, l.slice(0, 3).map((r) => ev(r)));
  const m = Number(today.slice(5, 7)); const nm = m === 12 ? 1 : m + 1;
  for (const s of SEASON_TOPICS.filter((x) => x.months.includes(m) || x.months.includes(nm))) push(s.label, '계절별 안전교육', `${s.months.join('·')}월 계절 주제`);
  for (const r of (lists.law_change || []).filter((r) => live(r) && formal(r) && (r.data.eduNeeded || String(r.data.eduNeedText || '').trim()) && daysBetween(kd(r.createdAt), today) <= 180).slice(0, 5)) push(`${T(r)} 주요 내용`, '정기안전보건교육', "법령 변경에 '교육 필요' 표시", [ev(r)]);
  for (const e of eduOpen.slice(0, 3)) push(`${e.target} 위험요인 관리`, '정기안전보건교육', `현장점검 ${e.reasons?.[0]?.label || ''}`);
  return { candidates: out.slice(0, 15), note: '규칙 추천(AI 아님) — 최근 사고·계절·법령 변경·반복 지적사항에서 근거가 있는 주제만 고릅니다. 같은 해 계획에 비슷한 주제가 있으면 표시합니다.' };
}
