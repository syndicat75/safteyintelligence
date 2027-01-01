// 8단계 5차: 오늘의 업무 탭 안 '인사이트'(8-N)·'데이터 질문'(8-O), 종합현황 위 '내 화면'(8-P), 대형 모니터 화면(8-Q).
// 모든 수치는 서버 규칙 계산값(AI 호출 없음). 자료가 없으면 0건이 아니라 '자료 없음'으로 보이고, 인과관계·사고확률을 말하지 않는다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { navigate, useRoute } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { Badge, Empty, Spinner } from '../components/ui.jsx';
import { go, qs, useLoad, State } from './Command8Tabs.jsx';
import { createTask } from './Command8Tabs3.jsx';

const ST_CLS = { new: 'blue', task: 'green', more: 'indigo', seen: 'gray', later: 'orange', na: 'gray', done: 'green', hide: 'gray' };
const fmtTime = (iso) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '');
const Lk = ({ to, children, testid }) => <a href={to} onClick={go(to)} data-testid={testid}>{children}</a>;

// ═════════ 8-N 인사이트 ═════════
export function InsightView({ store, sites }) {
  const [hidden, setHidden] = useState(false); const [type, setType] = useState('');
  const { d, error, busy, load } = useLoad(`/api/cc8/insights?${qs({ sites, hidden: hidden ? 1 : '' })}`);
  const [open, setOpen] = useState('');
  if (!d) return <State error={error} busy={busy} d={d} load={load} />;
  const set = async (it, status, extra = {}) => {
    try { await api.put(`/api/cc8/insights/${encodeURIComponent(it.key)}`, { status, ...extra }); store.toast(`'${d.statusLabels[status]}'(으)로 기록했습니다.`); load(); } catch (e) { store.toast(e.message, 'error'); }
  };
  const toTask = async (it) => {
    const links = it.evidence.map((e) => Number(e.id)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 10);
    const id = await createTask(store, { title: `[인사이트] ${it.title}`.slice(0, 200), dueAt: it.due, site: it.site || undefined, memo: `발견 근거: ${it.why}\n권장 조치: ${it.action}\n(규칙 기반 추천 — 담당자 확인 후 처리)` }, links);
    if (id) await set(it, 'task', { taskId: id });
  };
  const items = d.items.filter((x) => !type || x.type === type);
  return <div data-testid="cc8-insight">
    <section className="card"><div className="card-b">
      <div className="small" data-testid="cc8-insight-notice">{d.notice}</div>
      {d.inspectNote && <div className="small cc8-warn mt-4">{d.inspectNote}</div>}
      <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span className="small">범위: <b>{d.scope}</b> · 추천 {d.counts.total}건 · 확인할 것 {d.counts.byStatus.new || 0}건</span>
        <select className="input sm" style={{ width: 'auto', maxWidth: '100%', minWidth: 0 }} value={type} onChange={(e) => setType(e.target.value)} aria-label="분석 대상" data-testid="cc8-insight-type"><option value="">분석 대상 전체</option>{d.types.map(([k, l]) => <option key={k} value={k}>{l}{d.counts.byType[k] ? ` (${d.counts.byType[k]})` : ''}</option>)}</select>
        <label className="small"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} data-testid="cc8-insight-hidden" /> 닫은 추천도 보기({d.hiddenCount})</label>
        <button className="btn xs" onClick={load} disabled={busy}>{busy ? <Spinner /> : '다시 계산'}</button>
      </div>
    </div></section>
    {items.length ? items.map((it) => (
      <section key={it.key} className="card cc8-ins" data-testid={`cc8-ins-${it.type}`}>
        <div className="card-h"><Badge>{it.typeLabel}</Badge> <b>{it.title}</b> <span className={`badge ${ST_CLS[it.status] || ''}`} data-testid="cc8-ins-status">{d.statusLabels[it.status]}</span>{it.reopened && <span className="small cc8-warn"> 새 근거로 다시 표시</span>}</div>
        <div className="card-b">
          <div className="cc8-ins-grid small">
            <div><b>발견된 사항</b><div>{it.title}</div></div>
            <div><b>검토 필요 이유</b><div>{it.why}</div></div>
            <div><b>예상 업무 영향</b><div>{it.impact}</div></div>
            <div><b>권장 조치</b><div>{it.action}</div></div>
            <div><b>추천 기한</b><div>{it.due} <span className="muted">(검토 권장일 — 법정 기한 아님)</span></div></div>
            <div><b>관련 데이터</b><div>{it.data.map((x) => `${x.label} ${x.value}`).join(' · ')}</div></div>
          </div>
          {it.limits && <div className="small muted mt-4">한계: {it.limits}</div>}
          <details className="mt-4" open={open === it.key} onToggle={(e) => e.target.open && setOpen(it.key)}><summary className="small">발견 근거 {it.evidence.length}건{it.newEvidence?.length ? ` (새 근거 ${it.newEvidence.length})` : ''}</summary>
            <ul className="cc8-items">{it.evidence.map((e) => <li key={String(e.id)}>{e.link ? <Lk to={e.link}>{e.label}</Lk> : e.label}</li>)}</ul></details>
          {it.task && <div className="small mt-4">연결 업무: <Lk to={it.task.link}>{it.task.code}</Lk> {it.task.title} ({it.task.status || '상태 없음'})</div>}
          <div className="row mt-8" style={{ gap: 4, flexWrap: 'wrap' }}>
            <a className="btn xs" href={it.link.path} onClick={go(it.link.path)} data-testid="cc8-ins-go">{it.link.label} 바로가기</a>
            {d.canEdit && <>
              {!it.task && <button className="btn xs primary" onClick={() => toTask(it)} data-testid="cc8-ins-task">업무로 등록</button>}
              <button className="btn xs" onClick={() => { set(it, 'more'); if (it.ask) navigate(`/command?tab=today&w=ask&q=${encodeURIComponent(it.ask)}`); }} data-testid="cc8-ins-more">추가 분석</button>
              <button className="btn xs" onClick={() => { setOpen(it.key); set(it, 'seen'); }} data-testid="cc8-ins-seen">관련자료 확인</button>
              <button className="btn xs" onClick={() => set(it, 'later')} data-testid="cc8-ins-later">나중에 검토</button>
              <button className="btn xs" onClick={() => set(it, 'na')} data-testid="cc8-ins-na">해당 없음</button>
              <button className="btn xs" onClick={() => set(it, 'done')} data-testid="cc8-ins-done">이미 처리함</button>
              <button className="btn xs" onClick={() => set(it, 'hide')} data-testid="cc8-ins-hide">추천 숨기기</button>
            </>}
          </div>
        </div>
      </section>)) : <Empty icon="🔎">{type ? '이 분석 대상의 추천이 없습니다.' : '지금 추천할 사항이 없습니다.'} 자료가 없어 분석하지 못한 항목은 아래에 적었습니다.</Empty>}
    {d.gaps.length > 0 && <section className="card" data-testid="cc8-insight-gaps"><div className="card-h"><b>분석하지 못한 항목(자료 부족)</b></div><div className="card-b"><ul className="small">{d.gaps.map((g, i) => <li key={i}>{g.note}</li>)}</ul></div></section>}
  </div>;
}

// ═════════ 8-O 데이터 질문 ═════════
const COLORS = ['#2563eb', '#94a3b8'];
export function Chart({ chart }) {
  if (!chart?.points?.length) return null;
  const multi = chart.type === 'compare';
  const vals = chart.points.flatMap((p) => (multi ? p.values : [p.value])).map(Number).filter(Number.isFinite);
  const max = Math.max(1, ...vals); const rowH = multi ? 30 : 22; const W = 560; const L = 150; const H = chart.points.length * rowH + 8;
  return <figure className="cc8-chart" data-testid="cc8-chart">
    <figcaption className="small"><b>{chart.title}</b> <span className="muted">(단위 {chart.unit}, 막대 길이 = 값 ÷ 최댓값 {max})</span>
      {multi && <span className="cc8-legend">{chart.series.map((s, i) => <span key={s}><i style={{ background: COLORS[i] }} /> {s}</span>)}</span>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={chart.title}>
      {chart.points.map((p, i) => {
        const y = 4 + i * rowH; const bars = multi ? p.values : [p.value];
        return <g key={p.label}>
          <text x={L - 6} y={y + rowH / 2 + 4} textAnchor="end" fontSize="11" fill="currentColor">{String(p.label).slice(0, 14)}</text>
          {bars.map((v, j) => { const bw = Math.max(0, (Number(v) / max) * (W - L - 50)); const bh = multi ? 11 : 14; const by = y + (multi ? 3 + j * 13 : 4);
            return <g key={j}><rect x={L} y={by} width={bw} height={bh} rx="3" fill={COLORS[j]}><title>{`${p.label}${multi ? ` · ${chart.series[j]}` : ''}: ${v}${chart.unit}`}</title></rect>
              <text x={L + bw + 4} y={by + bh - 2} fontSize="10" fill="currentColor">{v}</text></g>; })}
        </g>;
      })}
    </svg>
  </figure>;
}
export function AskView({ store, sites }) {
  const { query } = useRoute();
  const [q, setQ] = useState(query.q || ''); const [r, setR] = useState(null); const [busy, setBusy] = useState(false); const [cat, setCat] = useState(null);
  useEffect(() => { api.get('/api/cc8/ask/catalog').then(setCat).catch(() => {}); }, []);
  const ask = useCallback(async (text) => {
    const t = String(text ?? q).trim(); if (!t) return; setQ(t); setBusy(true);
    try { setR(await api.post('/api/cc8/ask', { q: t, sites })); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  }, [q, sites, store]);
  useEffect(() => { if (query.q) ask(query.q); }, [query.q]); // eslint-disable-line react-hooks/exhaustive-deps -- 주소의 질문이 바뀔 때마다 조회
  const xlsx = async () => { try { download(await api.blob('GET', `/api/cc8/ask/xlsx?${qs({ q: r.q, sites })}`), `대화형분석_${r.query?.label || '결과'}.xlsx`); } catch (e) { store.toast(e.message, 'error'); } };
  return <div data-testid="cc8-ask">
    <section className="card"><div className="card-b">
      <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <input className="input" style={{ flex: 1 }} value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="예: 이번 달 개선조치가 지연되고 있는 사업장을 보여줘." aria-label="데이터 질문" data-testid="cc8-ask-input" />
        <button className="btn primary" disabled={busy || !q.trim()} data-testid="cc8-ask-go">{busy ? <Spinner /> : '조회'}</button>
      </form>
      <div className="small muted mt-4">{cat?.notice}</div>
      {cat && <div className="cc8-chips mt-4">{cat.queries.map((x) => <button key={x.id} className="btn xs" onClick={() => ask(x.example)} data-testid={`cc8-ask-ex-${x.id}`}>{x.label}</button>)}</div>}
    </div></section>
    {r && <section className="card" data-testid="cc8-ask-result">
      <div className="card-h"><b>{r.query ? r.query.label : '조회를 정하지 못함'}</b> <Badge>읽기 전용</Badge></div>
      <div className="card-b">
        <div className="small cc8-basis" data-testid="cc8-ask-basis">
          {r.basis.period && <span>조회 기간: <b>{r.basis.period}</b></span>}{r.basis.compare && <span> · 비교 기간: <b>{r.basis.compare}</b></span>}
          <span> · 범위: {r.basis.scope}</span>{r.basis.source && <span> · 자료 기준: {r.basis.source}</span>}<span> · {r.basis.rule} · {fmtTime(r.basis.asOf)}</span>
        </div>
        {r.summary.length > 0 && <ul className="mt-8" data-testid="cc8-ask-summary">{r.summary.filter(Boolean).map((s, i) => <li key={i}>{s}</li>)}</ul>}
        {r.empty && <Empty icon="ℹ️">{r.empty}</Empty>}
        {r.suggest && <div className="cc8-chips">{r.suggest.map((s) => <button key={s} className="btn xs" onClick={() => ask(s)}>{s}</button>)}</div>}
        <Chart chart={r.chart} />
        {r.table && <div className="table-wrap mt-8"><table className="table cc8-wide" data-testid="cc8-ask-table"><thead><tr>{r.table.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{r.table.rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j}>{j === 0 && r.table.rowLinks?.[i] ? <Lk to={r.table.rowLinks[i]}>{String(v)}</Lk> : String(v)}</td>)}</tr>)}</tbody></table></div>}
        {r.items?.length > 0 && <details className="mt-8"><summary className="small">원본 자료 {r.items.length}건</summary><ul className="cc8-items">{r.items.map((x, i) => <li key={i}><Lk to={x.link}>{x.label}</Lk></li>)}</ul></details>}
        <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
          {r.table && r.query && <button className="btn xs" onClick={xlsx} data-testid="cc8-ask-xlsx">Excel 내려받기</button>}
          {r.query && r.query.id !== 'execReport' && store.user.role !== 'viewer' && <a className="btn xs" href="/command?tab=report" onClick={go('/command?tab=report')}>PPT 보고서는 경영진 보고에서</a>}
          {r.links.map((l) => <a key={l.path} className="btn xs" href={l.path} onClick={go(l.path)}>{l.label}</a>)}
        </div>
      </div>
    </section>}
  </div>;
}

// ═════════ 8-P 내 화면(역할별 위젯) ═════════
const applyLook = (p) => {
  try {
    if (p?.font) { const v = JSON.parse(localStorage.getItem('si:view') || '{}'); if (v.fs !== p.font) { localStorage.setItem('si:view', JSON.stringify({ ...v, fs: p.font })); document.documentElement.dataset.fs = p.font; } }
    if (p?.theme) { const cur = localStorage.getItem('si:theme') || 'system'; if (cur !== p.theme) { if (p.theme === 'system') localStorage.removeItem('si:theme'); else localStorage.setItem('si:theme', p.theme); window.dispatchEvent(new Event('si:theme')); } }
  } catch { /* 무시 */ }
};
function Widget({ w }) {
  const x = w.data || {};
  return <section className={`card cc8-w cc8-w-${w.size}`} data-testid={`cc8-w-${w.key}`}>
    <div className="card-h"><b>{w.label}</b> <a className="small" href={w.path} onClick={go(w.path)}>바로가기</a></div>
    <div className="card-b small">
      {x.error ? <span className="muted">{x.error}</span> : <>
        {x.stats?.length > 0 && <dl className="cc8-wstats">{x.stats.map(([l, v]) => <div key={l} className={x.alert ? 'alert' : ''}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>}
        {x.rows?.length > 0 && <ul className="cc8-items">{x.rows.map((r, i) => <li key={i}>{r.link ? <Lk to={r.link}>{r.label}</Lk> : r.label} {r.value && <span className="muted">· {r.value}</span>}</li>)}</ul>}
        {x.empty && <span className="muted">{x.empty}</span>}
        {x.note && <div className="muted mt-4">{x.note}</div>}
      </>}
    </div>
  </section>;
}
export function MyPanel({ store, onDefaults }) {
  const [preset, setPreset] = useState('');
  const { d, error, busy, load } = useLoad(`/api/cc8/my${preset ? `?preset=${preset}` : ''}`);
  const [edit, setEdit] = useState(false); const [meta, setMeta] = useState(null); const [form, setForm] = useState(null);
  const applied = useRef(false);
  useEffect(() => { if (!d || applied.current) return; applied.current = true; onDefaults?.({ period: d.period, sites: d.sites }); }, [d, onDefaults]);
  useEffect(() => { api.get('/api/cc8/my/prefs').then((m) => { setMeta(m); applyLook(m.prefs); }).catch(() => {}); }, []);
  if (!d) return error ? <State error={error} busy={busy} d={d} load={load} /> : <div className="card small"><Spinner /> 내 화면 불러오는 중…</div>;
  const startEdit = () => { const p = meta?.prefs || {}; setForm({ preset: p.preset || d.preset, widgets: p.widgets || {}, favorites: p.favorites || [], period: p.period || '7d', sites: p.sites || [], interests: p.interests || [], stats: p.stats || [], font: p.font || '', theme: p.theme || '' }); setEdit(true); };
  const cfg = form?.widgets?.[form.preset] || {};
  const pm = meta?.presets.find((x) => x.k === form?.preset); const mixable = pm?.mixable || [];
  const extra = (cfg.extra || []).filter((k) => mixable.some((w) => w.k === k)); // 8.5 P1 다른 구성에서 가져온 위젯
  const pw = [...(pm?.widgets || []), ...mixable.filter((w) => extra.includes(w.k)).map((w) => ({ ...w, extra: true }))];
  const order = form ? [...(cfg.order || []).filter((k) => pw.some((w) => w.k === k)), ...pw.map((w) => w.k).filter((k) => !(cfg.order || []).includes(k))] : [];
  const setCfg = (c) => setForm({ ...form, widgets: { ...form.widgets, [form.preset]: { order, hidden: cfg.hidden || [], size: cfg.size || {}, extra, ...c } } });
  const addExtra = (k) => { if (!k || extra.includes(k)) return; setCfg({ extra: [...extra, k], order: [...order, k] }); };
  const dropExtra = (k) => setCfg({ extra: extra.filter((x) => x !== k), order: order.filter((x) => x !== k), hidden: (cfg.hidden || []).filter((x) => x !== k) });
  const move = (k, dir) => { const o = [...order]; const i = o.indexOf(k); const j = i + dir; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setCfg({ order: o }); };
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const save = async () => { try { const r = await api.put('/api/cc8/my/prefs', form); setMeta({ ...meta, prefs: r.prefs }); applyLook(r.prefs); setEdit(false); setPreset(form.preset); applied.current = false; store.toast('내 화면 설정을 계정에 저장했습니다(다른 기기에서도 같은 구성).'); load(); } catch (e) { store.toast(e.message, 'error'); } };
  const reset = async () => { if (!(await store.confirm('내 화면 설정을 기본값으로 되돌릴까요?'))) return; try { await api.del('/api/cc8/my/prefs'); setMeta({ ...meta, prefs: null }); setEdit(false); setPreset(''); store.toast('기본 설정으로 복원했습니다.'); load(); } catch (e) { store.toast(e.message, 'error'); } };
  const fav = () => `${location.pathname}${location.search}`;
  return <section className="card cc8-my" aria-label="내 화면" data-testid="cc8-my">
    <div className="card-h row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <b>내 화면 — {d.presetLabel}</b>
      {d.presets.length > 1 && <select className="input sm" style={{ width: 'auto' }} value={d.preset} onChange={(e) => setPreset(e.target.value)} aria-label="화면 구성" data-testid="cc8-my-preset">{d.presets.map((p) => <option key={p.k} value={p.k}>{p.label}</option>)}</select>}
      <span className="small muted">{d.notice} · 기준 {fmtTime(d.asOf)}</span>
      <span style={{ flex: 1 }} />
      <button className="btn xs" onClick={edit ? () => setEdit(false) : startEdit} data-testid="cc8-my-edit">{edit ? '설정 닫기' : '화면 설정'}</button>
      <a className="btn xs" href="/command/monitor" onClick={go('/command/monitor')} data-testid="cc8-monitor-link">대형 모니터</a>
    </div>
    <div className="card-b">
      {d.favorites.length > 0 && <div className="cc8-chips mb-8" data-testid="cc8-my-favs">즐겨찾기: {d.favorites.map((f) => <a key={f} className="btn xs" href={f} onClick={go(f)}>{f}</a>)}</div>}
      {d.interests.length > 0 && <div className="small mb-8">관심분야: {d.interests.map((x) => <a key={x} className="badge" href={`/search?q=${encodeURIComponent(x)}`} onClick={go(`/search?q=${encodeURIComponent(x)}`)}>{x}</a>)}</div>}
      {edit && form && meta && <div className="cc8-my-edit card" data-testid="cc8-my-form"><div className="card-b small">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label>화면 구성 <select className="input sm" value={form.preset} onChange={(e) => setForm({ ...form, preset: e.target.value })} data-testid="cc8-my-f-preset">{meta.presets.map((p) => <option key={p.k} value={p.k}>{p.label}</option>)}</select></label>
          <label>기본 조회기간 <select className="input sm" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} data-testid="cc8-my-f-period">{meta.periods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>글자 크기 <select className="input sm" value={form.font} onChange={(e) => setForm({ ...form, font: e.target.value })} data-testid="cc8-my-f-font"><option value="">이 기기 설정 유지</option>{meta.fonts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>화면 테마 <select className="input sm" value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} data-testid="cc8-my-f-theme"><option value="">이 기기 설정 유지</option>{meta.themes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <div className="mt-8"><b>위젯</b> <span className="muted">(순서·크기·표시)</span>
          <ul className="cc8-wedit">{order.map((k, i) => { const w = pw.find((x) => x.k === k); const hid = (cfg.hidden || []).includes(k); return <li key={k} data-testid={`cc8-my-wd-${k}`}>
            <label><input type="checkbox" checked={!hid} onChange={() => setCfg({ hidden: toggle(cfg.hidden || [], k) })} data-testid={`cc8-my-show-${k}`} /> {w?.label}{w?.extra && <span className="muted"> (다른 구성)</span>}</label>
            <select className="input xs" value={cfg.size?.[k] || 'm'} onChange={(e) => setCfg({ size: { ...(cfg.size || {}), [k]: e.target.value } })} aria-label={`${w?.label} 크기`}><option value="s">작게</option><option value="m">보통</option><option value="l">크게</option></select>
            <button className="btn xs" disabled={i === 0} onClick={() => move(k, -1)} aria-label="위로">▲</button><button className="btn xs" disabled={i === order.length - 1} onClick={() => move(k, 1)} aria-label="아래로">▼</button>
            {w?.extra && <button className="btn xs" onClick={() => dropExtra(k)} aria-label={`${w.label} 빼기`} data-testid={`cc8-my-drop-${k}`}>빼기</button>}
          </li>; })}</ul>
          {mixable.length > 0 && <div className="row mt-4" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><span>다른 구성의 위젯 추가</span>
            <select className="input sm" style={{ width: 'auto' }} value="" onChange={(e) => addExtra(e.target.value)} disabled={extra.length >= (meta.extraMax || 8)} aria-label="다른 구성의 위젯 추가" data-testid="cc8-my-add-extra"><option value="">위젯 고르기</option>{mixable.filter((w) => !extra.includes(w.k)).map((w) => <option key={w.k} value={w.k}>{w.label}</option>)}</select>
            <span className="muted">내 역할이 볼 수 있는 구성의 위젯만, 최대 {meta.extraMax || 8}개</span></div>}</div>
        {meta.sites.length > 1 && <div className="mt-8"><b>기본 사업장</b> {meta.sites.map((s) => <label key={s.id} className="mr-8"><input type="checkbox" checked={form.sites.includes(s.id)} onChange={() => setForm({ ...form, sites: toggle(form.sites, s.id) })} /> {s.name}</label>)}</div>}
        <div className="mt-8"><b>관심분야</b> {meta.interests.map((x) => <label key={x} className="mr-8"><input type="checkbox" checked={form.interests.includes(x)} onChange={() => setForm({ ...form, interests: toggle(form.interests, x) })} /> {x}</label>)}</div>
        <div className="mt-8"><b>KPI 위젯 표시 통계</b> <span className="muted">(고르지 않으면 전체)</span> {meta.stats.map((x) => <label key={x} className="mr-8"><input type="checkbox" checked={form.stats.includes(x)} onChange={() => setForm({ ...form, stats: toggle(form.stats, x) })} /> {x}</label>)}</div>
        <div className="mt-8"><b>즐겨찾기</b> {form.favorites.map((f) => <span key={f} className="badge">{f} <button className="btn xs" onClick={() => setForm({ ...form, favorites: form.favorites.filter((x) => x !== f) })} aria-label={`${f} 빼기`}>×</button></span>)}
          <button className="btn xs" onClick={() => { const p = fav(); if (!form.favorites.includes(p)) setForm({ ...form, favorites: [...form.favorites, p].slice(0, 12) }); }} data-testid="cc8-my-fav-add">지금 화면 추가</button></div>
        <div className="row mt-8" style={{ gap: 6 }}><button className="btn sm primary" onClick={save} data-testid="cc8-my-save">저장(계정 동기화)</button><button className="btn sm" onClick={reset} data-testid="cc8-my-reset">기본설정 복원</button>
          <span className="muted">내 계정에만 저장되며 다른 사용자 화면에는 영향이 없습니다.</span></div>
      </div></div>}
      <div className="cc8-wgrid">{d.widgets.filter((w) => !w.hidden).map((w) => <Widget key={w.key} w={w} />)}</div>
    </div>
  </section>;
}

// ═════════ 8-Q 대형 모니터 ═════════
const MON_SECTIONS = {
  exec: ['kpi', 'urgent', 'improve', 'laws'], improve: ['improve', 'sites', 'urgent'], external: ['external', 'laws', 'week'],
  incident: ['incidents', 'briefing'], campaign: ['campaign', 'week'], best: ['best', 'improve'],
};
function MonBlock({ k, d }) {
  const none = (t) => <div className="mon-empty">{t}</div>;
  switch (k) {
    case 'kpi': return <div className="mon-block" data-testid="mon-kpi"><h3>주요 지표 <small>{d.basis.kpi}</small></h3><div className="mon-kpis">{d.kpi.map((c) => <div key={c.key}><span>{c.label}</span><b>{c.value === null ? '대상 없음' : `${c.value}${c.unit}`}</b></div>)}</div></div>;
    case 'urgent': return <div className="mon-block" data-testid="mon-urgent"><h3>긴급 확인사항</h3>{d.urgent.total ? <div className="mon-kpis">{Object.entries(d.urgent.levels).map(([l, n]) => <div key={l} className={l === '긴급 확인' ? 'alert' : ''}><span>{l}</span><b>{n}건</b></div>)}</div> : none('미해결 경보 없음(등록 자료 기준)')}
      {d.urgent.items?.length > 0 && <ul>{d.urgent.items.map((x, i) => <li key={i}>{x.level} · {x.title}</li>)}</ul>}{d.urgent.note && <small>{d.urgent.note}</small>}</div>;
    case 'improve': return <div className="mon-block" data-testid="mon-improve"><h3>개선조치 진행 <small>{d.basis.improve}</small></h3>{d.improve ? <div className="mon-kpis">{[['점검', d.improve.inspections], ['위험요인', d.improve.hazards], ['개선요청', d.improve.requested], ['완료', d.improve.done], ['미완료', d.improve.open], ['기한 초과', d.improve.overdue], ['개선 완료율', d.improve.doneRate]].map(([l, v]) => <div key={l}><span>{l}</span><b>{v ?? '-'}</b></div>)}</div> : none('이번 달 현장점검 기록 없음(0건이 아니라 자료 없음)')}</div>;
    case 'sites': return <div className="mon-block" data-testid="mon-sites"><h3>사업장별 현황</h3>{d.sites.length ? <table className="mon-table"><thead><tr><th>사업장</th><th>미완료</th><th>점검</th><th>마지막 점검</th></tr></thead><tbody>{d.sites.slice(0, 10).map((s) => <tr key={s.name}><td>{s.name}</td><td>{s.open}</td><td>{s.inspections}</td><td>{s.lastInspection || '기록 없음'}</td></tr>)}</tbody></table> : none('사업장 자료 없음')}</div>;
    case 'laws': return <div className="mon-block" data-testid="mon-laws"><h3>주요 법령 <small>{d.basis.laws}</small></h3>{d.laws.length ? <ul>{d.laws.map((x, i) => <li key={i}>{x.effectiveAt} 시행 · {x.title}</li>)}</ul> : none('30일 안 시행 예정 법령 없음(등록 자료 기준)')}</div>;
    case 'external': return <div className="mon-block" data-testid="mon-external"><h3>외부 안전보건 정보(최근 7일)</h3>{d.external.length ? <ul>{d.external.map((x, i) => <li key={i}>{x.date} · [{x.kind}] {x.title}</li>)}</ul> : none('최근 7일 신규 정보 없음')}</div>;
    case 'incidents': return <div className="mon-block" data-testid="mon-incidents"><h3>최근 사고사례·예방정보 <small>{d.basis.incidents}</small></h3>{d.incidents.length ? <ul>{d.incidents.map((x, i) => <li key={i}>{x.date} · {x.type && `[${x.type}] `}{x.title}{x.industry && ` (${x.industry})`}{x.prevention && <div className="mon-sub">예방: {x.prevention}</div>}</li>)}</ul> : none('최근 90일 정식 등록 사고사례 없음')}</div>;
    case 'briefing': return <div className="mon-block" data-testid="mon-briefing"><h3>오늘 주요 정보</h3>{d.briefing.length ? <ul>{d.briefing.map((x, i) => <li key={i}>[{x.kind}] {x.title}</li>)}</ul> : none('새로 확인할 중요 정보 없음')}</div>;
    case 'week': return <div className="mon-block" data-testid="mon-week"><h3>이번 주 일정 <small>{d.basis.week}</small></h3>{d.week.length ? <ul>{d.week.map((x, i) => <li key={i}>{x.date} · [{x.kind}] {x.title}{x.site && ` · ${x.site}`}</li>)}</ul> : none('이번 주 등록 일정 없음')}</div>;
    case 'campaign': return <div className="mon-block" data-testid="mon-campaign"><h3>안전보건 캠페인</h3>{d.campaign.length ? <ul>{d.campaign.map((x, i) => <li key={i}>[{x.kind}] {x.title}</li>)}</ul> : none('검토 완료된 홍보물·배포 콘텐츠 없음')}</div>;
    case 'best': return <div className="mon-block" data-testid="mon-best"><h3>우수 개선사례</h3>{d.best.length ? <ul>{d.best.map((x, i) => <li key={i}><b>{x.title}</b>{x.site && ` · ${x.site}`}{x.improvement && <div className="mon-sub">{x.improvement}</div>}</li>)}</ul> : none('확정 우수사례 없음')}</div>;
    default: return null;
  }
}
export function MonitorPage() {
  const { query } = useRoute();
  const [pub, setPub] = useState(query.public !== '0');
  const [d, setD] = useState(null); const [error, setError] = useState('');
  const modes = d?.modes || [['exec', '경영진 종합현황']];
  const [sel, setSel] = useState(() => (query.modes ? query.modes.split(',') : ['exec', 'improve', 'external', 'incident', 'campaign', 'best']));
  const [idx, setIdx] = useState(0); const [paused, setPaused] = useState(false);
  const [secs, setSecs] = useState(Number(query.secs) || 20); const [refresh, setRefresh] = useState(Math.max(60, Number(query.refresh) || 300));
  const [fmt, setFmt] = useState(query.fmt || 'auto'); const [big, setBig] = useState(query.big === '1');
  const [clock, setClock] = useState(Date.now()); const box = useRef(null);
  const load = useCallback(async () => { try { setD(await api.get(`/api/cc8/monitor?public=${pub ? 1 : 0}`)); setError(''); } catch (e) { setError(e.message); } }, [pub]);
  useEffect(() => { load(); const t = setInterval(load, Math.max(60, refresh) * 1000); return () => clearInterval(t); }, [load, refresh]); // 자료는 갱신 주기에만 다시 읽는다(화면 전환 때는 다시 읽지 않음)
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(t); }, []);
  const list = useMemo(() => modes.filter(([k]) => sel.includes(k)), [modes, sel]);
  useEffect(() => { if (paused || list.length < 2) return undefined; const t = setInterval(() => setIdx((i) => (i + 1) % list.length), Math.max(5, secs) * 1000); return () => clearInterval(t); }, [paused, list.length, secs]);
  const cur = list[idx % Math.max(1, list.length)] || modes[0];
  const full = () => { const el = box.current; if (!document.fullscreenElement) el?.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); };
  const now = new Date(clock + 9 * 3600000).toISOString();
  return <div ref={box} className={`mon mon-${fmt}${big ? ' mon-big' : ''}`} data-testid="mon">
    <header className="mon-head">
      <div><b className="mon-title">안전보건 종합관제</b> <span className="mon-mode" data-testid="mon-mode">{cur?.[1]}</span></div>
      <div className="mon-clock" data-testid="mon-clock">{now.slice(0, 10)} {now.slice(11, 19)}</div>
    </header>
    <div className="mon-ctrl" data-testid="mon-ctrl">
      <button className="btn xs" onClick={() => setIdx((i) => (i - 1 + list.length) % Math.max(1, list.length))} aria-label="이전 화면" data-testid="mon-prev">◀</button>
      <button className="btn xs" onClick={() => setPaused(!paused)} data-testid="mon-pause">{paused ? '자동 전환 재개' : '일시정지'}</button>
      <button className="btn xs" onClick={() => setIdx((i) => (i + 1) % Math.max(1, list.length))} aria-label="다음 화면" data-testid="mon-next">▶</button>
      <label className="small">화면별 표시 <input className="input xs" type="number" min="5" max="600" value={secs} onChange={(e) => setSecs(Number(e.target.value) || 20)} style={{ width: 60 }} data-testid="mon-secs" />초</label>
      <label className="small">자동갱신 <select className="input xs" value={refresh} onChange={(e) => setRefresh(Number(e.target.value))} data-testid="mon-refresh">{[60, 300, 600, 1800].map((s) => <option key={s} value={s}>{s / 60}분</option>)}</select></label>
      <label className="small">해상도 <select className="input xs" value={fmt} onChange={(e) => setFmt(e.target.value)} data-testid="mon-fmt">{(d?.formats || [['auto', '자동']]).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="small"><input type="checkbox" checked={big} onChange={(e) => setBig(e.target.checked)} data-testid="mon-big" /> 대형 글꼴</label>
      <label className="small"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} data-testid="mon-public" /> 공개 표시 모드</label>
      <details className="small"><summary>표시 화면 선택</summary>{modes.map(([k, l]) => <label key={k} className="mr-8"><input type="checkbox" checked={sel.includes(k)} onChange={() => setSel(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])} data-testid={`mon-sel-${k}`} /> {l}</label>)}</details>
      <button className="btn xs" onClick={full} data-testid="mon-full">전체화면</button>
      <a className="btn xs" href="/command" onClick={go('/command')}>상황실로</a>
    </div>
    {error && <div className="mon-empty" role="alert" data-testid="mon-error">자료를 불러오지 못했습니다: {error}{d ? ` — 마지막으로 받은 자료(${fmtTime(d.asOf)})를 계속 표시합니다. 다음 자동갱신 때 다시 시도합니다.` : ''}</div>}
    {!d && !error && <div className="mon-empty"><Spinner /> 불러오는 중…</div>}
    {d && cur && <main className="mon-body" data-testid={`mon-view-${cur[0]}`}>{MON_SECTIONS[cur[0]].map((k) => <MonBlock key={k} k={k} d={d} />)}</main>}
    {d && <footer className="mon-foot small" data-testid="mon-foot">마지막 갱신 {fmtTime(d.asOf)}{d.cache ? '(같은 자료 재사용)' : ''} · 범위 {d.scope} · 화면 {idx % Math.max(1, list.length) + 1}/{list.length}{paused ? ' · 일시정지' : ''} · {d.notice} · 실시간 자료가 아니며 표시 시각 기준입니다.</footer>}
  </div>;
}
