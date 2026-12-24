// 5-L 사용자 지정 자동화: 관리자가 만든 규칙으로 내부 작업(앱 안 알림, 업무 초안 생성)만 수행.
// 원칙: 새 규칙은 항상 비활성으로 저장, 사전 점검(실제 변경 없음) 제공, 1회 처리 한도·중복 방지 기간,
// 외부 발송(이메일·문자·메신저)·외부 시스템 변경·AI 호출 동작은 제공하지 않는다(비용 0).
export const AUTO_TARGETS = ['task', 'obligation', 'cert', 'inbox', 'law_change', 'ra', 'certdoc', 'content', 'execreport']; // 5.5-G 반복업무 템플릿용 콘텐츠·경영진 보고 추가
export const AUTO_OPS = { eq: '같음', in: '다음 중 하나', empty: '비어 있음', notEmpty: '값 있음', dueWithin: 'N일 이내 기한(날짜 필드)', overdue: '기한 경과(날짜 필드)' };
export const AUTO_ACTIONS = { notify: '앱 안 알림', create_task: '업무 초안 만들기' };
export const AUTO_TRIGGERS = { manual: '수동 실행', daily: '매일(기존 일일 작업 시간에 함께)' };
export const AUTO_TO = { owner: '자료 담당자', admins: '관리자 전체' };
export const AUTO_LIMIT = { maxPerRun: 50, maxRunsPerDay: 24, defaultRunsPerDay: 5, rules: 30, conds: 6, history: 50 };
const s = (v, n) => String(v ?? '').trim().slice(0, n);
const d10 = (v) => String(v || '').slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// 입력 정리·검증. 오류가 있으면 { error }. enabled는 호출 쪽에서 정한다(생성 시 항상 false).
export function cleanRule(b = {}, fieldsOf = () => []) {
  const name = s(b.name, 80); if (!name) return { error: '규칙 이름을 입력하세요.' };
  const trigger = AUTO_TRIGGERS[b.trigger] ? b.trigger : 'manual';
  const type = b.target?.type; if (!AUTO_TARGETS.includes(type)) return { error: '대상 자료 유형을 선택하세요.' };
  const fields = fieldsOf(type);
  const where = [];
  for (const c of (Array.isArray(b.target?.where) ? b.target.where : []).slice(0, AUTO_LIMIT.conds)) {
    if (!AUTO_OPS[c?.op]) return { error: '조건 연산이 올바르지 않습니다.' };
    const f = fields.find((x) => x.key === c.field); if (!f) return { error: `대상 유형에 없는 항목입니다: ${s(c?.field, 40)}` };
    if (['dueWithin', 'overdue'].includes(c.op) && f.type !== 'date') return { error: `'${f.label}'은 날짜 항목이 아닙니다.` };
    let value = c.value;
    if (c.op === 'dueWithin') { value = Number(value); if (!Number.isInteger(value) || value < 0 || value > 365) return { error: '기한 일수는 0~365' }; }
    else if (c.op === 'in') value = (Array.isArray(value) ? value : String(value || '').split(',')).map((x) => s(x, 60)).filter(Boolean).slice(0, 20);
    else if (c.op === 'eq') value = s(value, 120);
    else value = null;
    where.push({ field: f.key, op: c.op, value });
  }
  if (!where.length) return { error: '조건을 1개 이상 지정하세요(전체 자료 대상 규칙은 만들 수 없습니다).' };
  const kind = b.action?.kind; if (!AUTO_ACTIONS[kind]) return { error: '동작을 선택하세요(앱 안 알림 또는 업무 초안).' };
  const action = { kind, title: s(b.action.title, 80) || name, body: s(b.action.body, 300), to: AUTO_TO[b.action.to] ? b.action.to : 'owner' };
  const maxPerRun = Math.min(AUTO_LIMIT.maxPerRun, Math.max(1, Number(b.maxPerRun) || 10));
  const cooldownDays = Math.min(365, Math.max(1, Number(b.cooldownDays) || 7));
  const maxRunsPerDay = Math.min(AUTO_LIMIT.maxRunsPerDay, Math.max(1, Number(b.maxRunsPerDay) || AUTO_LIMIT.defaultRunsPerDay));
  return { rule: { name, trigger, target: { type, where }, action, maxPerRun, cooldownDays, maxRunsPerDay } };
}

function test(rec, c, today) {
  const v = rec.data?.[c.field];
  const str = Array.isArray(v) ? v.map(String) : v == null ? '' : String(v);
  switch (c.op) {
    case 'eq': return Array.isArray(str) ? str.includes(c.value) : str === c.value;
    case 'in': return Array.isArray(str) ? str.some((x) => c.value.includes(x)) : c.value.includes(str);
    case 'empty': return Array.isArray(str) ? !str.length : !str;
    case 'notEmpty': return Array.isArray(str) ? !!str.length : !!str;
    case 'dueWithin': { const d = d10(v); return !!d && d >= today && d <= addDays(today, c.value); }
    case 'overdue': { const d = d10(v); return !!d && d < today; }
    default: return false;
  }
}
export function matchRecords(rule, records, today) {
  return records.filter((r) => r && r.type === rule.target.type && !r.deletedAt && !r.demo && rule.target.where.every((c) => test(r, c, today)));
}

// 실행 계획: 중복 방지(같은 규칙·자료는 cooldownDays 안에 다시 하지 않음)와 1회 한도 적용
export function planRun(rule, matches, sentKeys = {}, today) {
  const plan = []; let dedup = 0; let overLimit = 0;
  for (const r of matches) {
    const key = `${r.id}`;
    const last = sentKeys[key];
    if (last && last > addDays(today, -rule.cooldownDays)) { dedup++; continue; }
    if (plan.length >= rule.maxPerRun) { overLimit++; continue; }
    plan.push({ recordId: r.id, code: r.code || '', title: r.data?.title || r.data?.name || '', key, kind: rule.action.kind });
  }
  return { plan, matched: matches.length, dedup, overLimit };
}
// 중복 방지 기록 정리(400일 지난 것 삭제)
export function pruneKeys(keys, today) { const cut = addDays(today, -400); const out = {}; for (const [k, d] of Object.entries(keys || {})) if (d >= cut) out[k] = d; return out; }
