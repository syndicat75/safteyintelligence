// 7.5단계 4차 화면: 사업장별 성과분석(/inspect/perf) · 사고예방 우선순위(/inspect/priority) · 현장점검 비서(/inspect/assistant)
// - 모든 수치는 서버가 볼 수 있는 기록만 집계한 '프로그램 계산결과'다. 분모가 0이면 '자료 없음'으로 두고 0%·100%로 바꾸지 않는다.
// - 점검이 없는 사업장은 평가하지 않고 '점검 없음'으로 표시한다(좋아 보이지 않게). 종합점수는 관리자가 항목·가중치를 정했을 때만.
// - 우선순위는 관리자가 보고 고칠 수 있는 규칙 점수이며 사고 발생확률 예측이 아니다.
// - 비서 답변의 수치는 서버 집계값이다. AI 요약은 선택(동의 후)이며 집계에 없는 숫자 문장은 서버가 뺀다.
import React, { useEffect, useState } from 'react';
import { navigate } from '../store.jsx';
import { api } from '../api.js';
import { download, fmtDateTime } from '../util.js';
import { PageHead, Badge, Empty, Spinner, Link } from '../components/ui.jsx';
import { GroupedBars } from '../components/Charts.jsx';
import { useAuthImage } from './Inspect.jsx';
import './Inspect.css';

const CRUMB = '10. AI 현장점검';
const Err = ({ e }) => (e ? <div className="notice warn" role="alert">{e}</div> : null);
const useMeta = () => { const [m, setM] = useState(null); const load = () => api.get('/api/imp4/meta').then(setM).catch(() => setM({ periods: [], units: [], metrics: [], scoreItems: [], weights: {}, rules: {}, ruleKeys: [], ruleDefaults: {}, rulesHistory: [], views: [], examples: [], sites: [] })); useEffect(() => { load(); }, []); return [m, load]; };
const qs = () => new URLSearchParams(window.location.search);
function Thumb({ url, alt }) { const src = useAuthImage(url); return src ? <img src={src} alt={alt} className="imp4-thumb" /> : <span className="imp4-thumb ph" aria-label="사진 불러오는 중" />; }
const STATUS_TONE = { 정상: 'blue', '자료 부족': 'orange', '점검 없음': 'gray' };
const StatusMark = ({ s }) => <span className={`imp4-st st-${STATUS_TONE[s] || 'gray'}`}><b aria-hidden="true">{s === '정상' ? '●' : s === '자료 부족' ? '◐' : '○'}</b>{s}</span>;
const BAND_ICON = { 긴급: '▲', 높음: '◆', 보통: '●' };
const BandMark = ({ b }) => (b ? <span className={`imp4-band band-${b}`}><b aria-hidden="true">{BAND_ICON[b] || '●'}</b>{b}</span> : null);
const Rate = ({ r }) => (r?.value == null ? <span className="muted" title="분모가 0이라 비율을 계산하지 않습니다">{r?.text || '자료 없음'}</span> : <span>{r.text}</span>);

// 가로 막대(한 계열): 값 글자를 항상 표시, 값이 없으면 막대 대신 사유 글자. 표로 보기 제공.
function HBars({ rows, max, unit = '', label, valueKey = 'v', testid }) {
  const [hover, setHover] = useState(null);
  const top = max ?? Math.max(1, ...rows.map((r) => (r[valueKey] == null ? 0 : r[valueKey])));
  if (!rows.length) return <div className="small muted">표시할 자료가 없습니다.</div>;
  return (
    <div data-testid={testid}>
      <div role="img" aria-label={label} className="imp4-hbars">
        {rows.map((r, i) => (
          <div key={r.label + i} className={`imp4-hrow${hover === i ? ' on' : ''}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} title={r.title || ''}>
            <span className="imp4-hl">{r.label}</span>
            <span className="imp4-htrack">{r[valueKey] == null ? <span className="small muted">{r.empty || '자료 없음'}</span>
              : <span className="imp4-hbar" style={{ width: `${Math.max(1.5, (r[valueKey] / top) * 100)}%` }} />}</span>
            <span className="imp4-hv">{r[valueKey] == null ? '' : r.text || `${r[valueKey]}${unit}`}</span>
          </div>
        ))}
      </div>
      <details className="small muted mt-8"><summary>표로 보기</summary>
        <table className="tbl compact mt-8"><tbody>{rows.map((r, i) => <tr key={i}><td>{r.label}</td><td>{r[valueKey] == null ? (r.empty || '자료 없음') : (r.text || `${r[valueKey]}${unit}`)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

// ═════════ 7.5-J 사업장별 안전관리 성과분석 ═════════
export function PerfPage() {
  const [meta, reloadMeta] = useMeta(); const q = qs();
  const [f, setF] = useState({ period: q.get('period') || '3m', unit: q.get('unit') || 'site', site: q.get('site') || '', from: '', to: '' });
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [w, setW] = useState(null); const [showF, setShowF] = useState(false);
  const url = () => `period=${f.period}&unit=${f.unit}${f.site ? `&site=${f.site}` : ''}${f.period === 'custom' ? `&from=${f.from}&to=${f.to}` : ''}`;
  const load = () => { if (f.period === 'custom' && (!f.from || !f.to)) return; setD(null); setErr(''); api.get(`/api/imp4/perf?${url()}`).then(setD).catch((e) => { setErr(e.message); setD({ error: true }); }); };
  useEffect(load, [f.period, f.unit, f.site, f.from, f.to]);
  const saveW = async () => { try { await api.put('/api/imp4/weights', { weights: w }); setW(null); reloadMeta(); load(); } catch (e) { setErr(e.message); } };
  const M = Object.fromEntries((meta?.metrics || []).map((m) => [m.k, m]));
  const cols = [['inspections', '점검'], ['items', '점검항목'], ['hazards', '위험요인'], ['major', '중요'], ['requested', '개선요청'], ['done', '개선완료'], ['open', '미완료'], ['overdue', '기한 초과']];
  return (
    <div>
      <PageHead title="사업장별 안전관리 성과분석" crumb={CRUMB} desc="등록된 점검·개선 기록을 서버가 집계한 프로그램 계산결과입니다. 원시 건수와 규모를 고려한 비율을 나눠 보여주며, 각 비율의 계산식과 분모를 함께 표시합니다.">
        <button className="btn sm" onClick={async () => { try { download(await api.blob('GET', `/api/imp4/perf/export?${url()}`), `성과분석_${d?.range?.from || ''}_${d?.range?.to || ''}.xlsx`); } catch (e) { setErr(e.message); } }} data-testid="perf-export">엑셀 내려받기</button>
      </PageHead>
      <div className="notice small" data-testid="perf-notice">{meta?.perfNotice || d?.notice}</div>
      <div className="imp4-filters" data-testid="perf-filters">
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>{(meta?.periods || []).map((p) => <button key={p.k} className={`btn xs${f.period === p.k ? ' primary' : ''}`} onClick={() => setF({ ...f, period: p.k })} data-testid={`perf-period-${p.k}`}>{p.label}</button>)}</div>
        {f.period === 'custom' && <span className="row" style={{ gap: 4 }}><input type="date" className="input sm" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="시작일" data-testid="perf-from" />~<input type="date" className="input sm" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="종료일" data-testid="perf-to" /></span>}
        <select className="input sm" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} aria-label="분석 단위" data-testid="perf-unit">{(meta?.units || []).map((u) => <option key={u.k} value={u.k}>{u.label}</option>)}</select>
        <select className="input sm" value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} aria-label="사업장" data-testid="perf-site"><option value="">전체 사업장</option>{(meta?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </div>
      <Err e={err} />
      {!d ? <Spinner /> : d.error ? null : (<>
        <div className="small muted" data-testid="perf-range">조회기간 {d.range.from} ~ {d.range.to} · 비교기간 {d.range.prevFrom} ~ {d.range.prevTo} · {d.unitLabel}</div>
        <div className="imp4-kpis" data-testid="perf-kpis">
          {[['inspections', d.total.inspections], ['hazards', d.total.hazards], ['open', d.total.open], ['overdue', d.total.overdue]].map(([k, v]) => <div key={k} className="kpi" title={M[k]?.formula}><div className="k">{M[k]?.label}</div><div className="v">{v}<small>건</small></div></div>)}
          <div className="kpi" title={M.doneRate?.formula}><div className="k">개선완료율</div><div className="v" style={{ fontSize: 20 }}><Rate r={d.total.doneRate} /></div><div className="s">{M.doneRate?.formula}</div></div>
          <div className="kpi" title={M.onTimeRate?.formula}><div className="k">기한 내 완료율</div><div className="v" style={{ fontSize: 20 }}><Rate r={d.total.onTimeRate} /></div><div className="s">{M.onTimeRate?.formula}</div></div>
          <div className="kpi"><div className="k">평균 / 중간 개선소요일</div><div className="v" style={{ fontSize: 20 }}>{d.total.daysN ? `${d.total.avgDays}일 / ${d.total.medDays}일` : <span className="muted">자료 없음</span>}</div><div className="s">개선완료 {d.total.daysN}건 기준</div></div>
        </div>

        <h3 className="imp4-h">{d.unitLabel} 지표 <span className="small muted">(상태: ● 정상 · ◐ 자료 부족 · ○ 점검 없음 — 점검 없음은 평가하지 않음)</span></h3>
        {!d.groups.length ? <Empty>조회기간에 집계할 기록이 없습니다. 기록이 없다는 것이 안전하다는 뜻은 아닙니다.</Empty> : (
          <div className="table-wrap"><table className="tbl compact" data-testid="perf-table"><thead><tr><th>{d.unitLabel.replace('별', '')}</th><th>상태</th>{cols.map(([k, l]) => <th key={k} title={M[k]?.formula} className="num">{l}</th>)}
            <th title={M.doneRate?.formula}>개선완료율</th><th title={M.onTimeRate?.formula}>기한 내</th><th className="num" title={M.avgDays?.formula}>평균일</th><th className="num">반복</th><th className="num">재발 의심</th><th className="num">양호</th><th className="num">아차</th><th title={M.density?.formula}>점검당 위험요인</th>{d.weightsSet && <th>종합점수</th>}</tr></thead>
            <tbody>{d.groups.map((g) => <tr key={g.key} data-testid="perf-row" data-status={g.status}>
              <td>{f.unit === 'site' && /^s\d+$/.test(g.key) && !f.site ? <button className="btn xs ghost" style={{ textAlign: 'left', padding: 0 }} title="이 사업장의 공정별 보기" onClick={() => setF({ ...f, site: g.key.slice(1), unit: 'process' })}>{g.label}</button> : g.label}</td>
              <td style={{ minWidth: 150 }}><StatusMark s={g.status} />{g.note && <div className="small muted">{g.note}</div>}</td>
              {cols.map(([k]) => <td key={k} className="num">{g[k] == null ? <span className="muted" title="이 단위에는 해당 없음">-</span> : g[k]}</td>)}
              <td><Rate r={g.doneRate} /></td><td><Rate r={g.onTimeRate} /></td><td className="num">{g.avgDays ?? <span className="muted">-</span>}</td>
              <td className="num">{g.repeat}</td><td className="num">{g.recurSuspect}</td><td className="num">{g.good}</td><td className="num">{g.nearmiss ?? '-'}</td><td><Rate r={g.density} /></td>
              {d.weightsSet && <td>{g.score?.value == null ? <span className="small muted">{g.score?.reason}</span> : <b>{g.score.value}</b>}</td>}
            </tr>)}</tbody></table></div>
        )}
        <details className="small mt-8" data-testid="perf-formulas"><summary>지표 계산식·분모 보기</summary>
          <table className="tbl compact mt-8"><tbody>{(meta?.metrics || []).map((m) => <tr key={m.k}><td>{m.label}</td><td>{m.formula}</td></tr>)}</tbody></table>
          <p className="muted">점검 {meta?.minInspections}건 미만 또는 개선요청 3건 미만이면 '자료 부족'으로 표시합니다. 분모가 0인 비율은 0%·100%로 바꾸지 않고 '자료 없음'으로 둡니다.</p>
        </details>

        <h3 className="imp4-h">이전 기간 대비 변화</h3>
        <div className="table-wrap"><table className="tbl compact" data-testid="perf-change"><thead><tr><th>지표</th><th>이번 기간</th><th>이전 기간</th><th>변화</th></tr></thead>
          <tbody>{d.change.map((c) => <tr key={c.k}><td>{c.label}</td><td>{c.cur}</td><td>{c.prev}</td><td>{c.diff == null ? <span className="muted">비교 불가(분모 0)</span> : `${c.diff > 0 ? '+' : ''}${c.diff}${typeof c.cur === 'string' ? '%p' : ''}`}</td></tr>)}</tbody></table></div>
        <p className="small muted">건수의 증가·감소만으로 안전 수준이 좋아지거나 나빠졌다고 판단하지 않습니다(점검이 늘면 발견도 늘 수 있음).</p>

        <div className="imp4-charts">
          <section className="card" data-testid="chart-done-rate"><h4>사업장별 개선완료율</h4>
            <HBars label="사업장별 개선완료율" max={100} rows={d.charts.doneRateBySite.map((x) => ({ label: x.label, v: x.rate.value, text: x.rate.text, empty: x.status === '점검 없음' ? '점검 없음(평가 제외)' : x.rate.text }))} /></section>
          <section className="card" data-testid="chart-monthly"><h4>월별 지적사항 추이</h4>
            {d.charts.monthly.length ? <GroupedBars ariaLabel="월별 발견 위험요인과 개선완료 수" data={d.charts.monthly} series={[{ key: 'hazards', label: '발견 위험요인', color: 'var(--series-1)' }, { key: 'done', label: '개선완료(승인)', color: 'var(--series-2)' }]} height={180} /> : <div className="small muted">표시할 자료가 없습니다.</div>}</section>
          <section className="card" data-testid="chart-category"><h4>위험유형별 발생현황</h4><HBars label="위험유형별 발견 수" unit="건" rows={d.charts.byCategory.slice(0, 12).map((x) => ({ label: x.label, v: x.n }))} /></section>
          <section className="card" data-testid="chart-overdue"><h4>기한 초과 현황</h4><HBars label="사업장별 기한 초과 수" unit="건" rows={d.charts.overdueBySite.map((x) => ({ label: x.label, v: x.n, text: `${x.n}건 / 미완료 ${x.open}건` }))} /></section>
          <section className="card" data-testid="chart-repeat"><h4>반복 지적사항 현황</h4>
            {d.charts.repeatBySite.length ? <GroupedBars ariaLabel="사업장별 반복 지적과 재발 의심" firstCol="사업장" data={d.charts.repeatBySite.map((x) => ({ label: x.label.replace('[DEMO] ', '').slice(0, 10), full: x.label, repeat: x.repeat, recur: x.recur }))} series={[{ key: 'repeat', label: '반복 지적', color: 'var(--series-1)' }, { key: 'recur', label: '재발 의심', color: 'var(--series-2)' }]} height={170} />
              : <div className="small muted">담당자가 연결한 반복 지적이 없습니다(후보는 [반복 위험요인] 화면).</div>}</section>
          <section className="card" data-testid="chart-proc"><h4>공정별 주요 위험요인</h4>
            {d.charts.procTop.length ? <table className="tbl compact"><thead><tr><th>공정</th><th>주요 위험유형(건수)</th></tr></thead><tbody>{d.charts.procTop.map((p) => <tr key={p.process}><td>{p.process}</td><td>{p.top.map((t) => `${t.category}(${t.n})`).join(', ')}</td></tr>)}</tbody></table> : <div className="small muted">표시할 자료가 없습니다.</div>}</section>
          <section className="card" data-testid="chart-days"><h4>개선소요일 분포 <span className="small muted">(개선완료 {d.charts.daysN}건)</span></h4>
            {d.charts.daysN ? <HBars label="개선소요일 구간별 건수" unit="건" rows={d.charts.daysDist.map((x) => ({ label: x.label, v: x.n }))} /> : <div className="small muted">개선완료(승인) 기록이 없어 분포를 계산하지 않습니다.</div>}</section>
        </div>

        <h3 className="imp4-h">종합점수(선택)</h3>
        <div className="card small" data-testid="perf-weights">
          {d.weightsSet ? <div>관리자가 정한 가중치로 계산합니다: {(meta?.scoreItems || []).filter((s) => (meta.weights[s.k] || 0) > 0).map((s) => `${s.label} ${meta.weights[s.k]}`).join(' · ')} {meta?.weightsAt && <span className="muted">({fmtDateTime(meta.weightsAt)} {meta.weightsBy})</span>}</div>
            : <div>종합점수는 관리자가 항목과 가중치를 정한 경우에만 계산합니다. 현재 설정되지 않아 표시하지 않습니다.</div>}
          <div className="muted">점검 없음이거나 사용 항목의 분모가 0이면 계산하지 않습니다(남은 항목으로 다시 나누지 않음). Safety Guardians 공식평가를 대신하지 않습니다.</div>
          {meta?.admin && !w && <button className="btn xs mt-8" onClick={() => setW({ ...Object.fromEntries((meta.scoreItems || []).map((s) => [s.k, 0])), ...meta.weights })} data-testid="perf-weights-edit">가중치 설정</button>}
          {w && <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }}>
            {(meta.scoreItems || []).map((s) => <label key={s.k}>{s.label}<input type="number" min="0" max="100" step="1" className="input sm" style={{ width: 70 }} value={w[s.k] ?? 0} onChange={(e) => setW({ ...w, [s.k]: Number(e.target.value) })} data-testid={`w-${s.k}`} /></label>)}
            <button className="btn xs primary" onClick={saveW} data-testid="perf-weights-save">저장</button><button className="btn xs" onClick={() => setW(null)}>취소</button>
            <span className="muted">모두 0이면 종합점수를 쓰지 않습니다.</span></div>}
        </div>
        {!showF && <button className="btn xs mt-8" onClick={() => setShowF(true)}>단위별 바로가기</button>}
        {showF && <div className="row small mt-8" style={{ gap: 6, flexWrap: 'wrap' }}><Link to="/inspect/priority">사고예방 우선순위</Link><Link to="/inspect/actions">개선조치 현황</Link><Link to="/inspect/recur">반복 위험요인</Link><Link to="/inspect/assistant">현장점검 비서</Link></div>}
      </>)}
    </div>
  );
}

// ═════════ 7.5-L AI 사고예방 우선순위 ═════════
export function PriorityPage() {
  const [meta, reloadMeta] = useMeta(); const [site, setSite] = useState(qs().get('site') || ''); const [view, setView] = useState(qs().get('view') || 'today');
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [ed, setEd] = useState(null); const [note, setNote] = useState('');
  const load = () => { setD(null); api.get(`/api/imp4/priority${site ? `?site=${site}` : ''}`).then(setD).catch((e) => { setErr(e.message); setD({ error: true }); }); };
  useEffect(load, [site]);
  const saveRules = async () => { setErr(''); try { await api.put('/api/imp4/rules', { rules: ed, note }); setEd(null); setNote(''); reloadMeta(); load(); } catch (e) { setErr(e.message); } };
  const reset = async () => { if (!window.confirm('우선순위 규칙을 기본값으로 되돌릴까요? 변경 이력에 남습니다.')) return; try { await api.del('/api/imp4/rules'); reloadMeta(); load(); } catch (e) { setErr(e.message); } };
  const list = d?.views?.[view] || [];
  const setRule = (k, patch) => setEd({ ...ed, [k]: { ...ed[k], ...patch } });
  return (
    <div>
      <PageHead title="사고예방 우선순위" crumb={CRUMB} desc="등록된 미완료 위험요인·반복·기한·재해사례·법령 변경을 관리자가 정한 규칙 점수로 정렬한 관리 우선순위입니다(프로그램 계산결과). 사고 발생확률을 예측하지 않습니다." />
      <div className="notice small" data-testid="prio-notice">{d?.notice || meta?.prioNotice}</div>
      <div className="imp4-filters">
        <select className="input sm" value={site} onChange={(e) => setSite(e.target.value)} aria-label="사업장" data-testid="prio-site"><option value="">전체 사업장</option>{(meta?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        {d?.counts && <span className="small muted" data-testid="prio-counts">기준일 {d.today} · 미완료 {d.counts.open}건 · 점검 {d.counts.inspections}건 · 반영 재해사례 {d.counts.incidents}건 · 법령 변경 {d.counts.laws}건</span>}
      </div>
      <div className="imp4-tabs" role="tablist">{(meta?.views || []).map((v) => <button key={v.k} role="tab" aria-selected={view === v.k} className={`btn xs${view === v.k ? ' primary' : ''}`} onClick={() => setView(v.k)} data-testid={`prio-view-${v.k}`}>{v.label}{d?.views?.[v.k] ? ` ${d.views[v.k].length}` : ''}</button>)}</div>
      <Err e={err} />
      {!d ? <Spinner /> : d.error ? null : !list.length ? <Empty>{view === 'today' ? '볼 수 있는 사업장이 없습니다.' : '해당 규칙에 걸린 항목이 없습니다. 기록이 없는 곳은 안전하다는 뜻이 아니며, 점검되지 않았을 수 있습니다.'}</Empty> : (
        <div className="imp4-cards" data-testid="prio-list">{list.map((x, i) => <article key={`${x.kind || 'o'}-${x.key || x.target}-${i}`} className="card imp4-card" data-testid="prio-card">
          <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div><b>{i + 1}. {x.target || x.name || x.category}</b> <span className="small muted">{x.siteName || ''}</span></div>
            <div className="row" style={{ gap: 6 }}><BandMark b={x.band} />{x.score != null && <span className="small" title={x.formula || '규칙 점수 합'}>점수 {x.score}</span>}</div>
          </div>
          <div className="small"><b>추천 업무</b> {x.task || '미완료 위험요인 확인'}{x.due && <> · <b>권장 처리기한</b> {x.due}</>}{x.age != null && x.kind == null && <> · 발견 후 {x.age}일</>}</div>
          {x.uncertain && <div className="notice warn small" data-testid="prio-uncertain">⚠ {x.uncertain}</div>}
          <div className="small"><b>사유</b><ul className="imp4-ul">{(x.reasons || []).map((r, j) => <li key={j}>{r.label}{r.points != null && <span className="muted"> (+{r.points})</span>}</li>)}</ul>{x.formula && <div className="muted">계산: {x.formula}</div>}</div>
          {!!x.evidence?.length && <div className="small"><b>근거자료</b><div className="imp4-evid">{x.evidence.map((e, j) => <Link key={j} to={e.link} className="imp4-ev">{e.thumb && <Thumb url={e.thumb} alt={e.label} />}<span>{e.label}</span></Link>)}</div></div>}
          {x.thumb && !x.evidence && <Link to={x.link || (x.improveId ? `/inspect/improve/${x.improveId}` : `/inspect/${x.insId}`)} className="imp4-ev"><Thumb url={x.thumb} alt={x.name || '위험요인 사진'} /><span>{x.insTitle} ({x.date})</span></Link>}
          {!!x.incidents?.length && <div className="small"><b>관련 재해사례</b> {x.incidents.map((c) => <Link key={c.id} to={c.link} className="mr-8">{c.code} {c.type} {c.date}</Link>)}</div>}
          {!!x.checks?.length && <div className="small"><b>담당자 확인사항</b><ul className="imp4-ul">{x.checks.map((c, j) => <li key={j}>{c}</li>)}</ul></div>}
          <div className="row" style={{ gap: 6 }}><button className="btn xs" onClick={() => navigate(x.link || (x.improveId ? `/inspect/improve/${x.improveId}` : `/inspect/${x.insId}`))} data-testid="prio-go">바로가기</button></div>
        </article>)}</div>
      )}

      <h3 className="imp4-h">우선순위 규칙 <span className="small muted">(관리자가 보고 고칠 수 있는 설명 가능한 규칙)</span></h3>
      <div className="card small" data-testid="prio-rules">
        {!ed ? <>
          <table className="tbl compact"><thead><tr><th>규칙</th><th>사용</th><th className="num">점수</th><th>기준</th></tr></thead><tbody>
            {(meta?.ruleKeys || []).map((k) => { const r = meta.rules[k] || {}; return <tr key={k}><td>{meta.ruleDefaults[k]?.label}</td><td>{r.enabled ? '사용' : '사용 안 함'}</td><td className="num">{r.points}</td>
              <td>{r.days != null ? `${r.days}일` : ''}{r.min != null ? `${r.min}건 이상` : ''}{k === 'season' ? (r.sets || []).map((s) => `${s.months.join('·')}월: ${s.words.join('·')}`).join(' / ') : ''}</td></tr>; })}
          </tbody></table>
          {meta?.rules?.bands && <div className="mt-8">우선순위 구간: 긴급 {meta.rules.bands.urgent}점 이상 · 높음 {meta.rules.bands.high}점 이상 · 그 외 보통 / 권장 처리기한: 긴급 {meta.rules.due.urgent}일 · 높음 {meta.rules.due.high}일 · 보통 {meta.rules.due.normal}일</div>}
          {meta?.rulesAt && <div className="muted">마지막 변경 {fmtDateTime(meta.rulesAt)} {meta.rulesBy}</div>}
          {meta?.admin && <div className="row mt-8" style={{ gap: 6 }}><button className="btn xs" onClick={() => setEd(JSON.parse(JSON.stringify(meta.rules)))} data-testid="prio-rules-edit">규칙 고치기</button><button className="btn xs" onClick={reset} data-testid="prio-rules-reset">기본값으로</button></div>}
          {!!meta?.rulesHistory?.length && <details className="mt-8"><summary>변경 이력 {meta.rulesHistory.length}건</summary><ul className="imp4-ul">{meta.rulesHistory.slice().reverse().map((h, j) => <li key={j}>{fmtDateTime(h.at)} {h.by} — {h.note}</li>)}</ul></details>}
        </> : <div data-testid="prio-rules-form">
          <table className="tbl compact"><thead><tr><th>규칙</th><th>사용</th><th>점수(0~100)</th><th>기준</th></tr></thead><tbody>
            {meta.ruleKeys.map((k) => <tr key={k}><td>{meta.ruleDefaults[k]?.label}</td><td><input type="checkbox" checked={!!ed[k].enabled} onChange={(e) => setRule(k, { enabled: e.target.checked })} aria-label={`${meta.ruleDefaults[k]?.label} 사용`} /></td>
              <td><input type="number" min="0" max="100" className="input sm" style={{ width: 70 }} value={ed[k].points} onChange={(e) => setRule(k, { points: Number(e.target.value) })} data-testid={`rule-${k}`} aria-label={`${meta.ruleDefaults[k]?.label} 점수`} /></td>
              <td>{ed[k].days != null && <label><input type="number" min="1" max="3650" className="input sm" style={{ width: 70 }} value={ed[k].days} onChange={(e) => setRule(k, { days: Number(e.target.value) })} />일</label>}
                {ed[k].min != null && <label><input type="number" min="2" max="20" className="input sm" style={{ width: 60 }} value={ed[k].min} onChange={(e) => setRule(k, { min: Number(e.target.value) })} />건 이상</label>}
                {k === 'season' && ed.season.sets.map((s, j) => <div key={j}><input className="input sm" style={{ width: 90 }} value={s.months.join(',')} aria-label="월(쉼표)" onChange={(e) => { const sets = ed.season.sets.slice(); sets[j] = { ...s, months: e.target.value.split(',').map((x) => Number(x.trim())).filter(Boolean) }; setRule('season', { sets }); }} />
                  <input className="input sm" style={{ width: 200 }} value={s.words.join(',')} aria-label="낱말(쉼표)" onChange={(e) => { const sets = ed.season.sets.slice(); sets[j] = { ...s, words: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) }; setRule('season', { sets }); }} /></div>)}</td></tr>)}
          </tbody></table>
          <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }}>
            <label>긴급 기준<input type="number" className="input sm" style={{ width: 70 }} value={ed.bands.urgent} onChange={(e) => setEd({ ...ed, bands: { ...ed.bands, urgent: Number(e.target.value) } })} /></label>
            <label>높음 기준<input type="number" className="input sm" style={{ width: 70 }} value={ed.bands.high} onChange={(e) => setEd({ ...ed, bands: { ...ed.bands, high: Number(e.target.value) } })} /></label>
            {['urgent', 'high', 'normal'].map((b) => <label key={b}>{{ urgent: '긴급', high: '높음', normal: '보통' }[b]} 처리기한(일)<input type="number" className="input sm" style={{ width: 60 }} value={ed.due[b]} onChange={(e) => setEd({ ...ed, due: { ...ed.due, [b]: Number(e.target.value) } })} /></label>)}
          </div>
          <label className="mt-8" style={{ display: 'block' }}>변경 사유(필수)<input className="input" value={note} onChange={(e) => setNote(e.target.value)} data-testid="prio-rules-note" /></label>
          <div className="row mt-8" style={{ gap: 6 }}><button className="btn xs primary" onClick={saveRules} disabled={!note.trim()} data-testid="prio-rules-save">저장</button><button className="btn xs" onClick={() => setEd(null)}>취소</button></div>
        </div>}
      </div>
    </div>
  );
}

// ═════════ 7.5-P AI 현장점검 전문비서 ═════════
function Answer({ t, idx, convId, aiEnabled, canAi, onAi }) {
  const a = t.answer || t; const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const ai = async () => { setBusy(true); setErr(''); try { const r = await api.post('/api/imp4/ask/ai', { convId, turnIndex: idx, consent }); onAi(idx, r.ai); } catch (e) { setErr(e.message); } setBusy(false); };
  return (
    <div className="card imp4-ans" data-testid="ask-answer">
      <div className="imp4-q">🙋 {t.question}</div>
      <div className="small muted" data-testid="ask-interp">해석: {a.interpretation?.intent}{a.interpretation?.site ? ` · ${a.interpretation.site}` : ''}{a.interpretation?.industry ? ` · ${a.interpretation.industry}` : ''}{a.interpretation?.topic ? ` · ${a.interpretation.topic}` : ''}{a.interpretation?.equip ? ` · ${a.interpretation.equip}` : ''} — {a.interpretation?.how}
        {!!a.interpretation?.inherited?.length && <> · 앞 질문에서 이어받음: {a.interpretation.inherited.join(', ')}</>}</div>
      <h4>핵심 답변 <Badge cls="outline">프로그램 계산결과</Badge></h4>
      <ul className="imp4-ul" data-testid="ask-core">{(a.core || []).map((c, i) => <li key={i}>{c}</li>)}</ul>
      <div className="small"><b>조회기간</b> {a.period?.label} ({a.period?.from} ~ {a.period?.to}) · <b>자료범위</b> {a.scope?.text}<div className="muted">{a.scope?.excluded} 출처: {(a.scope?.sources || []).join(', ')}</div></div>
      <h4>통계 수치</h4>
      <table className="tbl compact" data-testid="ask-stats"><tbody>{(a.stats || []).map((s) => <tr key={s.label}><td>{s.label}</td><td>{s.value == null ? <span className="muted">{s.text}</span> : s.text || s.value}</td><td className="small muted">{s.formula || ''}</td></tr>)}</tbody></table>
      {!!a.extra?.bySite?.length && <><h4>사업장별</h4><table className="tbl compact" data-testid="ask-bysite"><tbody>{a.extra.bySite.map((x) => <tr key={x.site}><td>{x.site}</td><td>{x.n}건</td></tr>)}</tbody></table></>}
      {!!a.extra?.recommend && <><h4>추천(규칙 점수, 사고 발생확률 아님)</h4><ul className="imp4-ul">{a.extra.recommend.sites.map((x) => <li key={x.target}><Link to={x.link}>{x.target}</Link> — {x.band} {x.score}점{x.uncertain ? ` · ${x.uncertain}` : ''}</li>)}
        {a.extra.recommend.edu.map((x) => <li key={x.target}>교육 검토: {x.target} ({x.reason})</li>)}</ul></>}
      {!!a.photos?.length && <><h4>관련 사진</h4><div className="imp4-evid">{a.photos.map((p, i) => <Link key={i} to={p.link} className="imp4-ev"><Thumb url={p.thumb} alt={p.label} /><span>{p.label}</span></Link>)}</div></>}
      {!!a.items?.length && <details className="small"><summary>근거 위험요인 {a.items.length}건{a.total > a.items.length ? ` (전체 ${a.total}건 중)` : ''}</summary>
        <table className="tbl compact"><thead><tr><th>날짜</th><th>사업장</th><th>위험요인</th><th>상태</th><th>완료예정일</th><th>반복 분류</th></tr></thead><tbody>{a.items.map((o) => <tr key={o.key}><td>{o.date}</td><td>{o.siteName}</td><td><Link to={o.link}>{o.name || o.category}</Link></td><td>{o.doneAt ? `개선 확인 ${o.doneAt}` : o.state || '개선요청 전'}</td><td>{o.dueAt || '-'}</td><td>{o.recurClass || '-'}</td></tr>)}</tbody></table></details>}
      {!!a.extra?.improves?.length && <><h4>개선 전후 검토</h4><ul className="imp4-ul">{a.extra.improves.map((x) => <li key={x.id}><Link to={x.link}>{x.label}</Link> <span className="muted">(개선 후 사진 {x.after}장)</span></li>)}</ul></>}
      {!!a.extra?.goodcases?.length && <><h4>확정 양호사례</h4><ul className="imp4-ul">{a.extra.goodcases.map((x) => <li key={x.id}><Link to={x.link}>{x.code} {x.title}</Link></li>)}</ul></>}
      {!!a.evidence?.length && <div className="small"><b>근거자료</b> {a.evidence.map((e, i) => <Link key={i} to={e.link} className="mr-8">{e.label}</Link>)}</div>}
      {!!a.tasks?.length && <div className="small"><b>관련 업무</b> {a.tasks.map((x) => <Link key={x.code} to={x.link} className="mr-8">{x.code} {x.title} ({x.status})</Link>)}</div>}
      {!!a.followups?.length && <div className="small"><b>추천 후속조치</b> {a.followups.map((x, i) => <button key={i} className="btn xs mr-8" onClick={() => navigate(x.link)}>{x.label}</button>)}</div>}
      <div className="small"><b>추가 확인 필요사항</b><ul className="imp4-ul">{(a.needsCheck || []).map((c, i) => <li key={i}>{c}</li>)}</ul></div>
      <div className="imp4-ai small" data-testid="ask-ai">
        {t.ai ? <><b>AI 문장 정리</b> <Badge cls="ai">AI 초안</Badge> <span className="muted">{t.ai.source}</span>
          <ul className="imp4-ul">{t.ai.sentences.map((s, i) => <li key={i}>{s}</li>)}</ul>{t.ai.dropped > 0 && <div className="muted">집계에 없는 숫자가 들어간 문장 {t.ai.dropped}개는 표시하지 않았습니다.</div>}</>
          : !aiEnabled ? <span className="muted">AI 현장점검 기능이 꺼져 있어 AI 문장 정리는 쓸 수 없습니다(위 답변은 AI 없이 계산).</span>
          : !canAi ? <span className="muted">조회 전용 계정은 AI 문장 정리를 쓸 수 없습니다.</span>
          : <><label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="ask-ai-consent" /> 질문(사업장 이름 가림)과 위 집계 수치만 외부 AI로 보내는 데 동의합니다(사진·개인정보 미전송, 무료 한도 사용)</label>
            <button className="btn xs" style={{ marginLeft: 8 }} disabled={!consent || busy} onClick={ai} data-testid="ask-ai-run">AI로 문장 정리</button></>}
        <Err e={err} />
      </div>
    </div>
  );
}

export function InspectAssistantPage() {
  const [meta] = useMeta(); const [q, setQ] = useState(''); const [conv, setConv] = useState(null); const [chats, setChats] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const loadChats = () => api.get('/api/imp4/chats').then((r) => setChats(r.chats)).catch(() => setChats([]));
  useEffect(() => { loadChats(); const id = qs().get('c'); if (id) open(id); }, []);
  const open = async (id) => { try { const r = await api.get(`/api/imp4/chats/${id}`); setConv({ id, turns: r.chat.turns || [] }); } catch (e) { setErr(e.message); } };
  const ask = async (text) => {
    const question = (text ?? q).trim(); if (!question) return; setBusy(true); setErr('');
    try { const r = await api.post('/api/imp4/ask', { question, convId: conv?.id || undefined }); setConv({ id: r.convId, turns: [...(conv?.id === r.convId ? conv.turns : []), { question, answer: r }] }); setQ(''); loadChats(); }
    catch (e) { setErr(e.message); } setBusy(false);
  };
  const del = async (id) => { if (!window.confirm('이 대화를 삭제할까요?')) return; await api.del(`/api/imp4/chats/${id}`).catch(() => {}); if (conv?.id === id) setConv(null); loadChats(); };
  const onAi = (i, ai) => setConv({ ...conv, turns: conv.turns.map((t, j) => (j === i ? { ...t, ai } : t)) });
  return (
    <div>
      <PageHead title="현장점검 비서" crumb={CRUMB} desc="질문을 규칙(낱말)으로 해석하고, 볼 수 있는 점검·개선 기록만 서버가 집계해 답합니다. AI가 자료 건수나 완료율을 만들지 않습니다. 같은 대화에서 '그 중 기한 초과만'처럼 이어서 물을 수 있습니다." />
      <div className="imp4-chat">
        <aside className="card imp4-side" data-testid="ask-chats"><div className="row" style={{ justifyContent: 'space-between' }}><b>대화</b><button className="btn xs" onClick={() => setConv(null)} data-testid="ask-new">새 대화</button></div>
          {!chats ? <Spinner /> : !chats.length ? <div className="small muted">대화 기록이 없습니다.</div> : <ul className="imp4-ul">{chats.map((c) => <li key={c.id} className={conv?.id === c.id ? 'on' : ''}><button className="btn xs ghost" style={{ textAlign: 'left' }} onClick={() => open(c.id)}>{c.title}</button> <span className="small muted">{c.turns}회</span> <button className="btn xs ghost" aria-label="대화 삭제" onClick={() => del(c.id)}>✕</button></li>)}</ul>}
        </aside>
        <div className="imp4-main">
          {!conv && <div className="card small" data-testid="ask-examples"><b>예시 질문</b><div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>{(meta?.examples || []).map((e) => <button key={e} className="btn xs" onClick={() => ask(e)} disabled={busy}>{e}</button>)}</div>
            <p className="muted mt-8">답변의 수치는 등록 기록을 집계한 값이며, 기록이 없다고 위험요인이 없다는 뜻은 아닙니다. 접근 권한이 없는 사업장·회원의 자료는 조회하지 않습니다.</p></div>}
          {conv?.turns?.map((t, i) => <Answer key={i} t={t} idx={i} convId={conv.id} aiEnabled={meta?.aiEnabled} canAi={!!meta?.canAi} onAi={onAi} />)}
          <Err e={err} />
          <form className="imp4-ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <textarea className="input" rows={2} value={q} onChange={(e) => setQ(e.target.value)} placeholder={conv ? '이어서 묻기(예: 그 중 기한 초과만)' : '예: 지난달 개선하지 못한 위험요인을 알려줘'} aria-label="질문" data-testid="ask-input" maxLength={300}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }} />
            <button className="btn primary" disabled={busy || !q.trim()} data-testid="ask-send">{busy ? '조회 중…' : '질문'}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
