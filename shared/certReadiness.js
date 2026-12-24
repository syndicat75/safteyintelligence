// 5-I 인정심사 대응: 사업장별 준비 항목을 나란히 비교(건수·누락만). 종합 점수·합격 가능성·순위는 만들지 않는다.
// 공식 배점은 등록된 심사기준에 있을 때만 모의심사 화면에서 쓰이며, 여기서는 '미충족·미평가·증빙 부족' 건수만 센다.
import { CERT_CLOSED, mockSummary, applicableCriteria } from './cert.js';
import { reviewRa } from './raReview.js'; // 5.5-H 위험성평가 품질검토 12종(규칙 기반)
import { OBL_CLOSED } from './obligation.js';

const DOC_DONE = ['등록 완료', '검토 완료', '해당 없음'];
const NEEDS_FIX = (it) => ['미충족', '일부 충족'].includes(it.met) || ['미흡 가능성', '증빙 부족', '일부 충족'].includes(it.aiStatus);
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const sameSite = (r, site) => String(r.data.site || '') === String(site);

// lists: { cert, mock, certdoc, criteria, ra, obligation } (각 레코드 배열), raCtx(r): 평가표별 연결 자료 맥락(선택 — 없으면 연결 자료 0건으로 봄), today: 'YYYY-MM-DD'
export function siteReadiness(sites, lists, today) {
  const L = (k) => (lists[k] || []).filter((r) => !r.deletedAt);
  return sites.map((s) => {
    const certs = L('cert').filter((c) => sameSite(c, s.id));
    const active = certs.filter((c) => !CERT_CLOSED.includes(c.data.status));
    const next = [...active].filter((c) => c.data.auditAt).sort((a, b) => a.data.auditAt.localeCompare(b.data.auditAt))[0] || null;
    const cert = next || active[0] || null;
    const mocks = L('mock').filter((m) => sameSite(m, s.id)).sort((a, b) => String(b.data.mockAt || b.createdAt || '').localeCompare(String(a.data.mockAt || a.createdAt || '')));
    const m = mocks[0] || null; const ms = m ? mockSummary(m.data.items || [], { today }) : null;
    const docs = L('certdoc').filter((d) => sameSite(d, s.id));
    const ras = L('ra').filter((r) => sameSite(r, s.id) && (r.data.sheetRows || []).length);
    const raIssues = ras.reduce((n, r) => n + reviewRa({ ...r.data, method: r.data.raMethod }, r.data.sheetRows, lists.raCtx ? lists.raCtx(r) : {}).total, 0);
    const raNoPart = ras.filter((r) => !String(r.data.participants || '').trim()).length;
    const obls = L('obligation').filter((o) => sameSite(o, s.id));
    const oblLate = obls.filter((o) => { const d = String(o.data.legalDue || o.data.dueAt || '').slice(0, 10); return d && d < today && !OBL_CLOSED.includes(o.data.status); }).length;
    const crit = cert ? applicableCriteria(L('criteria'), cert.data) : null;
    const gaps = [];
    if (!certs.length) gaps.push('인정·재인정 심사 미등록');
    if (cert && !cert.data.auditAt) gaps.push('심사 예정일 미입력');
    if (cert && crit && crit.state !== '판단 근거 있음') gaps.push(`적용 심사기준: ${crit.state}`);
    if (cert && !m) gaps.push('모의심사 기록 없음');
    if (ms && ms.requiredUnmet.length) gaps.push(`필수 항목 미충족·미평가 ${ms.requiredUnmet.length}건`);
    if (ms && ms.evidenceShort.length) gaps.push(`증빙 부족 ${ms.evidenceShort.length}건`);
    if (docs.length && docs.some((d) => !DOC_DONE.includes(d.data.status))) gaps.push(`준비서류 미완료 ${docs.filter((d) => !DOC_DONE.includes(d.data.status)).length}건`);
    if (!ras.length) gaps.push('작업표가 있는 위험성평가 없음');
    if (raNoPart) gaps.push(`근로자 참여 기록 없는 평가 ${raNoPart}건`);
    if (oblLate) gaps.push(`기한 경과 법규 이행 항목 ${oblLate}건`);
    return {
      site: s.id, name: s.data?.name || String(s.id),
      certTitle: cert?.data?.title || '', status: cert?.data?.status || '', auditAt: cert?.data?.auditAt || '',
      dday: cert?.data?.auditAt ? days(today, cert.data.auditAt) : null, validUntil: cert?.data?.validUntil || '',
      criteriaState: crit?.state || '',
      mockAt: m?.data?.mockAt || '', requiredUnmet: ms ? ms.requiredUnmet.length : null, evidenceShort: ms ? ms.evidenceShort.length : null,
      openFix: m ? (m.data.items || []).filter(NEEDS_FIX).filter((it) => it.improveStatus !== '개선 완료').length : null,
      docsDone: docs.filter((d) => DOC_DONE.includes(d.data.status)).length, docsTotal: docs.length,
      raSheets: ras.length, raIssues, raNoPart, oblTotal: obls.length, oblLate, gaps,
    };
  });
}
export const READINESS_NOTE = '사업장별 준비 항목의 건수·누락만 비교합니다. 종합 점수·순위·합격 가능성은 표시하지 않으며 공식 심사 결과와 무관합니다.';
