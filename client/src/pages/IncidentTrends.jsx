// 5-G 사고 동향: 등록된 재해사례 건수만 표시(재해율·확률·예측 없음). 표본이 작으면 추세 판단 안 함.
import React, { useMemo, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { kstToday } from '../util.js';
import { PageHead, Badge } from '../components/ui.jsx';
import { incidentTrend, comparePeriods, MIN_TREND_N } from '@shared/incidentTrend.js';

const TABS = ['', '레미콘', '석산', '아스콘'];
const addY = (d, n) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;

function Bars({ rows, label }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return <div className="card card-b"><h3 style={{ fontSize: 14 }}>{label}</h3>
    {rows.length ? <table className="tbl compact"><tbody>{rows.map((r) => <tr key={r.key}><td style={{ width: '40%' }}>{r.key}</td>
      <td><div style={{ background: 'var(--blue-200, #bcd3f5)', height: 10, borderRadius: 4, width: `${(r.n / max) * 100}%`, minWidth: 2 }} aria-hidden /></td><td className="num" style={{ width: 50 }}>{r.n}</td></tr>)}</tbody></table>
      : <p className="small muted">해당 사례 없음</p>}</div>;
}

export function IncidentTrendsPage() {
  const store = useStore(); const { query } = useRoute(); const today = kstToday();
  const [ind, setInd] = useState(query.industry || ''); const [unit, setUnit] = useState('month');
  const [from, setFrom] = useState(addY(today, -1)); const [to, setTo] = useState(today);
  const list = store.scoped('incident');
  const t = useMemo(() => incidentTrend(list, { from, to, industry: ind, unit }), [list, from, to, ind, unit]);
  const cmp = useMemo(() => comparePeriods(list, { from: addY(from, -1), to: addY(to, -1) }, { from, to }, { industry: ind }), [list, from, to, ind]);
  return <div>
    <PageHead crumb="02. 안전보건 정보" title="사고 동향 분석" desc="등록된 재해사례를 기간·유형·공정별로 셉니다. 실제 재해율·사고 발생확률·예측이 아니며, 표본이 적으면 추세를 판단하지 않습니다." />
    <div className="row mb-12" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="trend-tabs">
      {TABS.map((x) => <button key={x || 'all'} className={`btn sm ${ind === x ? 'primary' : ''}`} onClick={() => setInd(x)}>{x || '전체 업종'}</button>)}
      <label className="small">기간 <input type="date" className="input sm" value={from} onChange={(e) => setFrom(e.target.value)} /> ~ <input type="date" className="input sm" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <select className="input sm" value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="집계 단위"><option value="month">월별</option><option value="quarter">분기별</option><option value="year">연도별</option></select>
    </div>
    <div className="notice info small mb-12" data-testid="trend-limits"><div><b>표본 {t.n}건</b> · {t.from} ~ {t.to}{t.industry ? ` · ${t.industry}` : ''} {!t.trendAllowed && <Badge cls="orange">추세 판단 안 함(표본 {MIN_TREND_N}건 미만)</Badge>}
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{t.limits.map((l) => <li key={l}>{l}</li>)}</ul></div></div>
    <div className="card card-b mb-12 small">전년 같은 기간과 비교: {cmp.allowed ? <>작년 {cmp.a}건 → 올해 {cmp.b}건(차이 {cmp.diff > 0 ? '+' : ''}{cmp.diff}건) · <span className="muted">{cmp.note}</span></> : <span className="muted">작년 {cmp.a}건·올해 {cmp.b}건 — {cmp.note}</span>}</div>
    <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
      <Bars rows={t.periods} label={`기간별 건수(${unit === 'month' ? '월' : unit === 'quarter' ? '분기' : '연'})`} />
      <Bars rows={t.byType} label="재해 유형별" />
      <Bars rows={t.byProcess} label="공정별(상위 10)" />
      <Bars rows={t.byEquipment} label="설비별(상위 10)" />
      <Bars rows={t.byCause} label="원인 확정 여부" />
    </div>
    {!list.length && <p className="muted mt-12">등록된 재해사례가 없습니다. 수집함에서 재해사례를 정식 등록하면 집계됩니다.</p>}
    <p className="small mt-12"><a href="/incidents" onClick={(e) => { e.preventDefault(); navigate('/incidents'); }}>재해사례 목록으로</a></p>
  </div>;
}
