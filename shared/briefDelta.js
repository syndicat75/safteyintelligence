// 4.5-K 브리핑 기간 비교·업무 요약(서버·브라우저 공통, 집계만 — 문장 생성·AI 없음).
// 비교 기간은 같은 길이만큼 바로 앞(일간=전일, 주간=전주 같은 요일 구간, 월간=전월 같은 날짜 구간).
// 이전 기간이 0이면 증감률을 계산하지 않는다(0 기준 증감률 금지 — 경영진 보고와 같은 규칙).
const addD = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const d10 = (v) => String(v || '').slice(0, 10);
const inR = (v, a, b) => !!v && v >= a && v <= b;
export function prevRange(view, from, to) {
  if (view === 'month') {
    const [y, m] = from.split('-').map(Number); const pm = m === 1 ? 12 : m - 1; const py = m === 1 ? y - 1 : y;
    const p = `${py}-${String(pm).padStart(2, '0')}`; const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    return [`${p}-01`, `${p}-${String(Math.min(Number(to.slice(8, 10)), last)).padStart(2, '0')}`];
  }
  const len = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const step = view === 'week' ? 7 : len;
  return [addD(from, -step), addD(to, -step)];
}
const alive = (r) => r && !r.deletedAt && !r.demo;
export function briefDelta(list, { view, from, to, today }) {
  const [pf, pt] = prevRange(view, from, to);
  const L = (t) => (list(t) || []).filter(alive);
  const metric = (label, t, dateOf, f = () => true) => {
    const rows = L(t).filter(f); const cur = rows.filter((r) => inR(dateOf(r), from, to)).length; const prev = rows.filter((r) => inR(dateOf(r), pf, pt)).length;
    return { label, cur, prev, diff: cur - prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null };
  };
  const metrics = [
    metric('수집 자료', 'inbox', (r) => d10(r.data.collectedAt)),
    metric('중요·긴급 자료', 'inbox', (r) => d10(r.data.collectedAt), (r) => ['긴급', '중요'].includes(r.data.priority)),
    metric('법령 변경', 'law_change', (r) => d10(r.data.promulgatedAt || r.createdAt)),
    metric('사고사례', 'incident', (r) => d10(r.data.occurredAt || r.data.disclosedAt || r.createdAt)),
    metric('완료 업무', 'task', (r) => d10(r.data.doneAt), (r) => r.data.status === '완료'),
  ];
  const tasks = L('task'); const open = tasks.filter((t) => !['완료', '보류', '해당 없음'].includes(t.data.status));
  const due = (t) => d10(t.data.dueAt || t.data.legalDue);
  const nf = addD(to, 1); const nt = view === 'month' ? addD(nf, 30) : addD(nf, 6);
  return {
    prev: [pf, pt], metrics,
    work: {
      today: open.filter((t) => due(t) === today),
      done: tasks.filter((t) => t.data.status === '완료' && inR(d10(t.data.doneAt), from, to)),
      open: open.length, overdue: open.filter((t) => due(t) && due(t) < today).length,
      next: open.filter((t) => inR(due(t), nf, nt)), nextRange: [nf, nt],
    },
    // 교육·점검 추천: 기간 안 사고사례의 재해 유형 상위(실제 자료가 있을 때만)
    hazards: Object.entries(L('incident').filter((r) => inR(d10(r.data.occurredAt || r.data.disclosedAt || r.createdAt), from, to)).reduce((c, r) => { const k = r.data.accidentType; if (k) c[k] = (c[k] || 0) + 1; return c; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5),
  };
}
