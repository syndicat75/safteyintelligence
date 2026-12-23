// 4.5-E 수집처별 정보 품질(저장된 수집함 자료만 집계, 외부 호출·AI 호출 없음).
// 유용성 = 최근 90일 수집 자료 중 관련성 있음·중요·정식 등록/검토 완료 비율로 본 규칙 점수(0~100).
// 관련성이 낮은 자료도 삭제하지 않으며 이 집계는 정렬·경고용이다.
const dayOf = (v) => String(v || '').slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

export function sourceQuality(sources, inbox, { today, staleDays = 30, statuses = [] } = {}) {
  const st = new Map(statuses.map((s) => [Number(s.id), s]));
  const by = new Map();
  for (const r of inbox) {
    if (r.deletedAt || r.demo) continue;
    const id = Number(r.data.sourceId); if (!id) continue;
    const d = r.data, day = dayOf(d.collectedAt || r.createdAt);
    const x = by.get(id) || { total: 0, recent: 0, relevant: 0, important: 0, used: 0, low: 0, aiDone: 0, last: '' };
    x.total++;
    if (day > x.last) x.last = day;
    if (today && diff(today, day) <= 90) {
      x.recent++;
      if (d.relevance !== '낮음') x.relevant++; else x.low++;
      if (d.important || ['긴급', '중요'].includes(d.priority)) x.important++;
      if (['정식 등록', '검토 완료'].includes(d.status) || d.infoId || d.incidentId) x.used++;
      if (d.aiStatus === '완료') x.aiDone++;
    }
    by.set(id, x);
  }
  return sources.filter((s) => !s.demo && !s.deletedAt).map((s) => {
    const x = by.get(s.id) || { total: 0, recent: 0, relevant: 0, important: 0, used: 0, low: 0, aiDone: 0, last: '' };
    const c = st.get(s.id) || {};
    const pct = (n) => (x.recent ? Math.round((100 * n) / x.recent) : null);
    const usefulness = x.recent ? Math.round(0.5 * pct(x.relevant) + 0.3 * pct(x.important) + 0.2 * pct(x.used)) : null;
    const idle = x.last && today ? diff(today, x.last) : null;
    const warn = [];
    if (s.data.active && c.auto !== false) {
      if (!x.last) warn.push('수집 자료 없음');
      else if (idle > staleDays) warn.push(`${idle}일째 신규 자료 없음`);
      if (c.lastOk === false && !c.needsSetup) warn.push('최근 수집 실패');
      if (x.recent >= 10 && pct(x.low) >= 70) warn.push('관련성 낮은 자료 비율 높음');
    }
    const runs = Number(c.runs) || 0, okRuns = Number(c.okRuns) || 0;
    return {
      id: s.id, name: s.data.name || s.code, org: s.data.org || '', active: !!s.data.active,
      official: /고용노동부|안전보건공단|법제처|국가법령|공공데이터/.test(`${s.data.name} ${s.data.org} ${s.data.method}`),
      total: x.total, recent: x.recent, relevantPct: pct(x.relevant), importantPct: pct(x.important), usedPct: pct(x.used), lowPct: pct(x.low),
      usefulness, lastItemAt: x.last || null, idleDays: idle,
      successRate: runs ? Math.round((100 * okRuns) / runs) : null, runs,
      warn,
    };
  }).sort((a, b) => (b.warn.length - a.warn.length) || ((b.usefulness ?? -1) - (a.usefulness ?? -1)));
}
