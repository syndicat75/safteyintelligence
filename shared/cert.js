// 3-1 위험성평가 인정·재인정 심사관리 — 서버·브라우저 공통 계산
// 원칙: 공식 기준에 등록된 배점만 사용한다. 배점이 없는 항목은 점수를 만들지 않고 '배점 미확인'으로 둔다.
// 모든 비교·판단 결과는 '검토 후보'이며 공식 해석이 아니다.
import { daysBetween, kstToday } from './schema.js';

export const ALL_ALERT_DAYS = [180, 120, 90, 60, 30, 14, 7, 3, 1];
export const CERT_CLOSED = ['인정 완료', '미인정', '유효기간 만료'];

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const key = (it) => norm(it.no) || norm(it.item);

// ───────── 심사기준 개정 비교 ─────────
const TOPICS = [
  ['평가방법 변경', (a, b) => norm(a.method) !== norm(b.method) || /평가\s*방법|확인\s*방법|면담|현장\s*확인/.test(`${a.criteria} ${b.criteria}`)],
  ['준비서류 변경', (a, b) => norm(a.evidence) !== norm(b.evidence)],
  ['근로자 참여기준 변경', (a, b) => /근로자|참여|근로자대표|의견/.test(`${a.item} ${b.item} ${a.criteria} ${b.criteria}`)],
  ['위험성 결정방법 변경', (a, b) => /위험성\s*(결정|추정|판단|수준)|빈도|강도|허용\s*가능|3단계|체크리스트법/.test(`${a.item} ${b.item} ${a.criteria} ${b.criteria}`)],
  ['감소대책 관련 변경', (a, b) => /감소\s*대책|개선\s*대책|대책|개선/.test(`${a.item} ${b.item} ${a.criteria} ${b.criteria}`)],
  ['결과 공유 관련 변경', (a, b) => /공유|게시|주지|TBM|작업\s*전\s*안전점검/.test(`${a.item} ${b.item} ${a.criteria} ${b.criteria}`)],
];

export function compareCriteria(oldRec, newRec) {
  const A = (oldRec?.data?.items || []); const B = (newRec?.data?.items || []);
  const mapA = new Map(A.map((x) => [key(x), x])); const mapB = new Map(B.map((x) => [key(x), x]));
  const added = B.filter((x) => !mapA.has(key(x)));
  const removed = A.filter((x) => !mapB.has(key(x)));
  const changed = [];
  for (const b of B) {
    const a = mapA.get(key(b)); if (!a) continue;
    const fields = [];
    for (const [k, l] of [['area', '평가영역'], ['item', '평가항목'], ['criteria', '평가기준'], ['points', '배점'], ['required', '필수 여부'], ['evidence', '확인 증빙'], ['method', '평가방법']]) {
      const va = k === 'points' ? a[k] ?? null : k === 'required' ? !!a[k] : norm(a[k]); const vb = k === 'points' ? b[k] ?? null : k === 'required' ? !!b[k] : norm(b[k]);
      if (va !== vb) fields.push({ field: l, from: a[k] ?? '', to: b[k] ?? '' });
    }
    if (fields.length) changed.push({ no: b.no, item: b.item, before: a, after: b, fields, topics: TOPICS.filter(([, t]) => t(a, b)).map(([n]) => n) });
  }
  const pointsChanged = changed.filter((c) => c.fields.some((f) => f.field === '배점'));
  const sum = (l) => (l.some((x) => x.points == null) ? null : l.reduce((s, x) => s + Number(x.points || 0), 0));
  const topic = (name) => [...changed.filter((c) => c.topics.includes(name)).map((c) => `${c.no} ${c.item}`),
    ...added.filter((x) => TOPICS.find(([n]) => n === name)[1]({}, x)).map((x) => `[신설] ${x.no} ${x.item}`),
    ...removed.filter((x) => TOPICS.find(([n]) => n === name)[1](x, {})).map((x) => `[삭제] ${x.no} ${x.item}`)];
  const textChanges = [['mandatory', '필수 확인사항'], ['judgment', '인정 판단기준'], ['transition', '예외 및 경과조치'], ['appliesTo', '적용 대상'], ['validity', '유효기간']]
    .filter(([k]) => norm(oldRec?.data?.[k]) !== norm(newRec?.data?.[k])).map(([k, l]) => ({ field: l, from: oldRec?.data?.[k] || '', to: newRec?.data?.[k] || '' }));
  return {
    added, removed, changed, pointsChanged, textChanges,
    totalBefore: sum(A), totalAfter: sum(B),
    topics: Object.fromEntries(TOPICS.map(([n]) => [n, topic(n)])),
    certImpact: [
      ...added.filter((x) => x.required).map((x) => `필수 항목 신설: ${x.no} ${x.item}`),
      ...changed.filter((c) => c.after.required && c.fields.length).map((c) => `필수 항목 변경: ${c.no} ${c.item}`),
      ...removed.filter((x) => x.required).map((x) => `필수 항목 삭제: ${x.no} ${x.item}`),
      ...textChanges.filter((t) => ['인정 판단기준', '예외 및 경과조치'].includes(t.field)).map((t) => `${t.field} 변경 — 원문 확인 필요`),
    ],
    note: '등록된 두 버전의 입력값을 기계적으로 비교한 결과입니다. 변경 의미와 적용 여부는 공식 원문으로 확인하세요.',
  };
}

// 사업장별 추가 준비사항 후보: 진행 중인 심사에 대해 신설·변경 항목을 나열
export function sitePrepFromDiff(diff, certs, siteName = (id) => id) {
  const active = certs.filter((c) => !CERT_CLOSED.includes(c.data.status));
  const items = [
    ...diff.added.map((x) => `신설 항목 준비: ${x.no} ${x.item}${x.evidence ? ` (증빙: ${x.evidence})` : ''}`),
    ...diff.changed.filter((c) => c.fields.some((f) => ['평가기준', '확인 증빙', '평가방법', '배점'].includes(f.field))).map((c) => `변경 항목 재점검: ${c.no} ${c.item} (${c.fields.map((f) => f.field).join('·')})`),
  ];
  return active.map((c) => ({ certId: c.id, site: c.data.site, siteName: siteName(c.data.site), title: c.data.title, items }));
}

// ───────── 심사일 적용 기준 판단 ─────────
// 기준일 = 신청일(있으면) 또는 심사 예정일. 해당 날짜 이전 시행된 최신 버전을 후보로 보고, 판단 근거가 부족하면 '공식 확인 필요'.
export function applicableCriteria(criteriaList, { appliedAt = '', auditAt = '', kind = '' } = {}) {
  const ref = appliedAt || auditAt;
  const reasons = [];
  const list = criteriaList.filter((c) => c.data.status !== '폐지·대체됨' && !c.deletedAt)
    .filter((c) => !kind || !c.data.appliesTo || c.data.appliesTo === '최초 인정·재인정 공통' || c.data.appliesTo === '확인 필요' || c.data.appliesTo === kind);
  if (!ref) return { criteria: null, state: '공식 확인 필요', reasons: ['신청일·심사 예정일이 없어 적용 기준일을 정할 수 없습니다.'] };
  if (!list.length) return { criteria: null, state: '공식 확인 필요', reasons: ['등록된 심사기준이 없습니다.'] };
  const dated = list.filter((c) => c.data.effectiveAt);
  const undated = list.filter((c) => !c.data.effectiveAt);
  const cands = dated.filter((c) => c.data.effectiveAt <= ref).sort((a, b) => b.data.effectiveAt.localeCompare(a.data.effectiveAt));
  const pick = cands[0] || null;
  if (undated.length) reasons.push(`시행일이 없는 기준 ${undated.length}건은 판단에서 제외했습니다(시행일 확인 필요).`);
  if (!pick) return { criteria: null, state: '공식 확인 필요', reasons: [...reasons, `기준일(${ref}) 이전에 시행된 기준이 없습니다.`] };
  reasons.push(`기준일 ${ref}(${appliedAt ? '신청일' : '심사 예정일'}) 이전 시행된 최신 기준: ${pick.data.name} ${pick.data.version} (시행 ${pick.data.effectiveAt})`);
  let state = '판단 근거 있음';
  if (pick.data.status !== '공식 확인 완료') { state = '공식 확인 필요'; reasons.push('선택된 기준이 아직 공식 원문 대조 전입니다.'); }
  if (norm(pick.data.transition)) { state = '공식 확인 필요'; reasons.push('경과조치·예외 규정이 있어 공식 적용 안내 확인이 필요합니다.'); }
  const later = dated.filter((c) => appliedAt && auditAt && c.data.effectiveAt > appliedAt && c.data.effectiveAt <= auditAt);
  if (later.length) { state = '공식 확인 필요'; reasons.push(`신청일과 심사일 사이에 시행된 기준(${later.map((c) => c.data.version).join(', ')})이 있어 어느 기준이 적용되는지 공식 확인이 필요합니다.`); }
  return { criteria: pick, state, reasons };
}

// ───────── 모의심사 집계 ─────────
const NEEDS_FIX = (it) => ['미충족', '일부 충족'].includes(it.met) || ['미흡 가능성', '증빙 부족', '일부 충족'].includes(it.aiStatus);
export function mockSummary(items = [], { auditAt = '', today = kstToday() } = {}) {
  const pointed = items.filter((it) => it.points != null && it.met !== '해당 없음');
  const unknownPoints = items.filter((it) => it.points == null && it.met !== '해당 없음');
  const total = pointed.reduce((s, it) => s + Number(it.points), 0);
  const got = pointed.reduce((s, it) => s + (it.selfScore == null ? 0 : Math.min(Number(it.selfScore), Number(it.points))), 0);
  const scoredPoints = pointed.filter((it) => it.selfScore != null).reduce((s, it) => s + Number(it.points), 0);
  const areas = {};
  for (const it of pointed) {
    const a = it.area || '(영역 미지정)';
    areas[a] = areas[a] || { area: a, total: 0, got: 0, rated: 0, count: 0 };
    areas[a].total += Number(it.points); areas[a].count += 1;
    if (it.selfScore != null) { areas[a].got += Math.min(Number(it.selfScore), Number(it.points)); areas[a].rated += 1; }
  }
  const fixes = items.filter(NEEDS_FIX);
  const done = fixes.filter((it) => it.improveStatus === '개선 완료').length;
  return {
    total: pointed.length ? total : null, got, scoredPoints,
    rate: total > 0 ? Math.round((got / total) * 1000) / 10 : null,
    areas: Object.values(areas).map((a) => ({ ...a, rate: a.total > 0 ? Math.round((a.got / a.total) * 1000) / 10 : null })),
    requiredUnmet: items.filter((it) => it.required && ['미충족', '미평가', ''].includes(it.met || '')),
    evidenceShort: items.filter((it) => it.aiStatus === '증빙 부족' || norm(it.missingEvidence)),
    unrated: items.filter((it) => it.met !== '해당 없음' && (it.selfScore == null || !it.met || it.met === '미평가')),
    unknownPoints,
    deductions: pointed.filter((it) => it.selfScore != null && Number(it.selfScore) < Number(it.points)).map((it) => ({ no: it.no, item: it.item, lost: Number(it.points) - Number(it.selfScore), reason: it.scoreReason || it.missingEvidence || it.aiOpinion || '' })).sort((a, b) => b.lost - a.lost),
    priorities: [...fixes].sort((a, b) => (b.required - a.required) || ((Number(b.points || 0) - Number(b.selfScore || 0)) - (Number(a.points || 0) - Number(a.selfScore || 0)))).slice(0, 10),
    daysToAudit: auditAt ? daysBetween(today, auditAt) : null,
    improveTotal: fixes.length, improveDone: done,
    improveRate: fixes.length ? Math.round((done / fixes.length) * 1000) / 10 : null,
    label: '내부 참고용 모의심사 결과입니다. 공식 인정 여부나 합격을 의미하지 않습니다.',
  };
}

// 공식 기준 항목으로 모의심사 항목 생성(배점은 기준값 그대로, 없으면 null)
export function mockItemsFrom(criteria) {
  return (criteria?.data?.items || []).map((x) => ({
    id: Math.random().toString(36).slice(2, 10), critItemId: x.id, no: x.no, area: x.area, item: x.item, criteria: x.criteria,
    points: x.points ?? null, required: !!x.required, selfScore: null, scoreReason: '', aiStatus: '', aiOpinion: '', aiScore: null, met: '미평가',
    missingEvidence: '', recommend: '', owner: '', dueAt: '', improveStatus: '해당 없음', taskId: null, fileIds: [], docIds: [],
  }));
}

// ───────── 알림 ─────────
export function certAlertHits(cert, today = kstToday()) {
  const d = cert.data;
  const days = (d.alertDays?.length ? d.alertDays.map(Number) : ALL_ALERT_DAYS).filter((n) => Number.isFinite(n));
  const out = [];
  for (const [k, lbl] of [['validUntil', '인정 만료일'], ['auditAt', '심사 예정일']]) {
    if (!d[k] || d[k] < today) continue;
    if (k === 'auditAt' && d.auditedAt) continue;
    const left = daysBetween(today, d[k]);
    if (days.includes(left)) out.push({ key: k, label: lbl, date: d[k], left });
  }
  return out;
}

// 설정된 공식 기준값(유효기간 년수)으로 만료일 후보 계산. 설정이 없으면 계산하지 않음.
export function suggestValidUntil(certifiedAt, rule = {}) {
  const y = Number(rule.validYears);
  if (!certifiedAt || !Number.isFinite(y) || y <= 0) return '';
  const [Y, M, D] = certifiedAt.split('-').map(Number);
  const dt = new Date(Date.UTC(Y + Math.floor(y), M - 1, D));
  dt.setUTCDate(dt.getUTCDate() - (rule.minusOneDay ? 1 : 0));
  return dt.toISOString().slice(0, 10);
}
