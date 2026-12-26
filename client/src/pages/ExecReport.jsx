// 3-6 경영진 업무보고: 보고서 종류 16·항목 28(5.5-K 이전 보고 비교·원본 바로가기·개정 이력)·통계 14·그래프 7, 요약 형식(A4·PPT 1/3/5·상세), 출력(PPTX·Excel·PDF·Word·텍스트·인쇄), 확정본 고정
import { useUnsaved } from '../ux.js';
import React, { useEffect, useMemo, useState } from 'react';
import { useStore, useRoute, navigate } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import RecordList from '../components/RecordList.jsx';
import { PageHead, Badge, Empty } from '../components/ui.jsx';
import { CHART_TYPES, SUMMARY_FORMATS, OUTPUT_FORMATS, FORMAT_OUTPUTS, PPT_RATIOS, NEEDS_INPUT, ORIGIN, valueText, growthText, scopeText, chartSvg, reportBlocks, summarySlides, detailSlides, slideSvg, rangeText, MARK_FILL } from '@shared/execreport.js';
import { ENTITIES } from '@shared/schema.js';

const CRUMB = '10. 업무 보고 · 경영진 업무보고';
const fitSvg = (svg) => svg.replace(/^<svg([^>]*?) width="[\d.]+" height="[\d.]+"/, '<svg$1 style="width:100%;height:auto;display:block"');
const Svg = ({ svg, maxWidth = 640 }) => <div style={{ maxWidth, border: '1px solid #e2e8f0', background: '#fff' }} dangerouslySetInnerHTML={{ __html: fitSvg(svg) }} />;
const STATUS_CLS = { '작성 중': 'gray', '검토 완료': 'blue', '확정': 'green' };

export function ExecNav() {
  const { path } = useRoute(); const store = useStore();
  const tabs = [['/execreport/new', '보고서 만들기'], ['/execreports', '보고서 목록'], ['/reports', '월간 업무 보고서(기존)'], ...(store.isAdmin ? [['/execreport/items', '보고 항목 설정']] : [])];
  return <div className="row mb-16 no-print" style={{ gap: 6, flexWrap: 'wrap' }}>{tabs.map(([to, l]) => <button key={to} className={`btn xs ${path === to ? 'primary' : ''}`} onClick={() => navigate(to)}>{l}</button>)}</div>;
}

export function ExecListPage() {
  return <div><PageHead crumb={CRUMB} title="경영진 업무보고 목록" desc="등록된 자료로 집계한 보고서입니다. 확정된 보고서는 내용이 고정되며, 고칠 때는 새 판을 만듭니다." /><ExecNav />
    <RecordList type="execreport" columns={['title', 'kind', 'status', 'periodFrom', 'version']} defaultSort="updatedAt" allowImport={false} /></div>;
}

const CODE_CELL = /^[A-Z]{2,5}-\d/;
// 보고서 표: 이전 보고에 없던 행 강조, 관리번호(없으면 첫 칸)에서 원본 자료로 이동
function ListTable({ cols, rows, marks = [], links = [] }) {
  const cell = (row, ri, x, j) => {
    const l = links[ri]; const path = l && ENTITIES[l[0]]?.path;
    const codeAt = row.findIndex((v) => CODE_CELL.test(String(v)));
    if (!path || j !== (codeAt >= 0 ? codeAt : Math.min(1, row.length - 1))) return x;
    return <a href={`/${path}/${l[1]}`} title="원본 자료 열기" data-testid="exec-source-link" onClick={(e) => { e.preventDefault(); navigate(`/${path}/${l[1]}`); }}>{x}</a>;
  };
  return <table className="tbl compact"><thead><tr>{cols.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>
    {rows.map((r, k) => <tr key={k} style={marks.includes(k) ? { background: MARK_FILL, color: '#1B2B4B' } : undefined} data-new={marks.includes(k) ? '1' : undefined}>{r.map((x, j) => <td key={j}>{j === 0 && marks.includes(k) && <Badge cls="orange">신규</Badge>}{cell(r, k, x, j)}</td>)}</tr>)}
  </tbody></table>;
}

function StatTable({ stats }) {
  return <div className="table-wrap"><table className="tbl compact"><thead><tr><th>지표</th><th>값</th><th>이전 기간 대비</th><th>집계 범위·출처</th></tr></thead><tbody>
    {Object.values(stats).map((s) => <tr key={s.key}><td>{s.label}</td><td><b style={{ color: s.value === null ? '#64748b' : undefined }}>{valueText(s)}</b></td><td className="small">{growthText(s)}</td><td className="small muted">{scopeText(s)}</td></tr>)}
  </tbody></table></div>;
}

export function ExecNewPage() {
  const store = useStore(); const { query } = useRoute();
  const [cfg, setCfg] = useState(null);
  const [f, setF] = useState({ kind: query.kind && typeof query.kind === 'string' ? query.kind : '월간 업무보고', from: '', to: '', title: '', scope: '' });
  const [pv, setPv] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!store.canEdit) return; api.get('/api/execreport/config').then((c) => { setCfg(c); setF((x) => { const kind = c.kinds[x.kind] ? x.kind : '월간 업무보고'; return { ...x, kind, ...c.kinds[kind].defaultPeriod }; }); }).catch((e) => store.toast(e.message, 'error')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setKind = (kind) => { setF({ ...f, kind, ...cfg.kinds[kind].defaultPeriod }); setPv(null); };
  const preview = async () => { setBusy(true); try { setPv(await api.post('/api/execreport/preview', f)); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  const create = async () => { setBusy(true); try { const r = await api.post('/api/execreports', f); await store.sync(); store.toast('보고서를 만들었습니다(작성 중).'); navigate(`/execreports/${r.record.id}`); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  if (!store.canEdit) return <div><PageHead crumb={CRUMB} title="경영진 업무보고 만들기" /><Empty>편집 권한이 필요합니다.</Empty></div>;
  return <div>
    <PageHead crumb={CRUMB} title="경영진 업무보고 만들기" desc="선택한 기간의 등록 자료를 자동 집계합니다. 실적을 지어내지 않으며, 자료가 없으면 '데이터 없음'(0건과 구분)으로 표시합니다. DEMO 자료는 집계에서 뺍니다." />
    <ExecNav />
    {!cfg ? <div className="muted">불러오는 중…</div> : <div className="card card-b">
      <div className="label">보고서 종류({Object.keys(cfg.kinds).length})</div>
      <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>{Object.keys(cfg.kinds).map((k) => <button key={k} className={`btn sm ${f.kind === k ? 'primary' : ''}`} onClick={() => setKind(k)}>{k}</button>)}</div>
      <div className="grid2">
        <label><div className="label">보고 기간 시작</div><input className="input" type="date" value={f.from} onChange={(e) => { setF({ ...f, from: e.target.value }); setPv(null); }} /></label>
        <label><div className="label">보고 기간 끝</div><input className="input" type="date" value={f.to} onChange={(e) => { setF({ ...f, to: e.target.value }); setPv(null); }} /></label>
        <label style={{ gridColumn: '1 / -1' }}><div className="label">보고서명(비우면 자동)</div><input className="input" value={f.title} placeholder={`${f.kind} (${f.from} ~ ${f.to})`} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      </div>
      <label className="small mt-8" style={{ display: 'block' }}><input type="checkbox" data-testid="exec-external" checked={f.scope === 'external'} onChange={(e) => { setF({ ...f, scope: e.target.checked ? 'external' : '' }); setPv(null); }} /> 외부 안전보건 동향 중심으로 만들기(사내 업무자료가 없거나 빼고 싶을 때 — 정책·법령·재해 항목만 담습니다)</label>
      <div className="small muted mt-8">날짜는 한국 표준시 기준입니다. 포함 항목: {cfg.kinds[f.kind].items === 'monthly' ? `월간 항목 ${cfg.items.filter((i) => i.enabled).length}개(관리자 설정)` : cfg.kinds[f.kind].items.map((k) => cfg.items.find((i) => i.key === k)?.label || k).join(', ')}</div>
      <div className="row mt-16" style={{ gap: 8 }}>
        <button className="btn" disabled={busy} onClick={preview}>집계 미리보기</button>
        <button className="btn primary" disabled={busy} onClick={create}>보고서 만들기</button>
      </div>
      {pv && <div className="mt-16"><h4>집계 미리보기(저장 안 됨)</h4><StatTable stats={pv.stats} /></div>}
    </div>}
  </div>;
}

export function ExecItemsPage() {
  const store = useStore();
  const [items, setItems] = useState(null); const [defs, setDefs] = useState([]);
  useEffect(() => { if (!store.canEdit) return; api.get('/api/execreport/config').then((c) => { setItems(c.items); setDefs(c.defaults); }).catch((e) => store.toast(e.message, 'error')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; const n = items.slice(); [n[i], n[j]] = [n[j], n[i]]; setItems(n); };
  const save = async () => { try { const r = await api.put('/api/execreport/items', { items }); setItems(r.items); store.toast('보고 항목을 저장했습니다. 새로 만드는 보고서부터 적용됩니다.'); } catch (e) { store.toast(e.message, 'error'); } };
  return <div>
    <PageHead crumb={CRUMB} title="월간 보고 항목 설정" desc="월간·분기·반기·연간 업무보고에 들어가는 20개 항목의 이름·사용 여부·순서를 정합니다. 이미 만든 보고서는 바뀌지 않습니다." />
    <ExecNav />
    {!store.isAdmin && <div className="card card-b mb-16 small">관리자만 바꿀 수 있습니다(보기 전용).</div>}
    {!store.canEdit ? <Empty>편집 권한(담당자 이상)이 필요한 화면입니다.</Empty> : !items ? <div className="muted">불러오는 중…</div> : <div className="card card-b">
      <table className="tbl compact"><thead><tr><th>순서</th><th>사용</th><th>항목 이름</th><th>집계 내용</th><th /></tr></thead><tbody>
        {items.map((it, i) => { const d = defs.find((x) => x.key === it.key); return <tr key={it.key}>
          <td>{i + 1}</td>
          <td><input type="checkbox" disabled={!store.isAdmin} checked={it.enabled} onChange={(e) => setItems(items.map((x) => (x.key === it.key ? { ...x, enabled: e.target.checked } : x)))} /></td>
          <td><input className="input" disabled={!store.isAdmin} value={it.label} onChange={(e) => setItems(items.map((x) => (x.key === it.key ? { ...x, label: e.target.value } : x)))} /></td>
          <td className="small muted">{d?.staff ? '담당자 작성' : d?.stats?.length ? `통계 ${d.stats.length}종${d.list ? ' + 목록' : ''}` : '목록'} · 기본 이름: {d?.label}</td>
          <td>{store.isAdmin && <><button className="btn xs" onClick={() => move(i, -1)}>▲</button> <button className="btn xs" onClick={() => move(i, 1)}>▼</button></>}</td>
        </tr>; })}
      </tbody></table>
      {store.isAdmin && <div className="row mt-16" style={{ gap: 8 }}><button className="btn primary" onClick={save}>저장</button><button className="btn" onClick={() => setItems(defs.map((d) => ({ key: d.key, label: d.label, enabled: true })))}>기본값으로</button></div>}
    </div>}
  </div>;
}

// ───────── 문서 미리보기(블록) ─────────
export function DocView({ c, mode }) {
  const blocks = useMemo(() => reportBlocks(c, mode), [c, mode]);
  return <div className="report-doc card card-b" style={{ maxWidth: 860 }}>
    {blocks.map((b, i) => {
      if (b.t === 'h1') return <h2 key={i} style={{ marginTop: 0 }}>{b.text}</h2>;
      if (b.t === 'meta') return <div key={i} className="small muted mb-8">{b.lines.map((l, k) => <div key={k}>{l}</div>)}</div>;
      if (b.t === 'h2') return <h3 key={i} style={{ color: '#1D4ED8', marginTop: 18 }}>{b.text}</h3>;
      if (b.t === 'p') return <p key={i} style={{ whiteSpace: 'pre-wrap', color: b.origin === 'none' ? '#c2410c' : undefined }}>{b.text}{b.origin && b.origin !== 'none' && <span className="small muted"> · {ORIGIN[b.origin]}</span>}</p>;
      if (b.t === 'note') return <div key={i} className="small muted">※ {b.text}</div>;
      if (b.t === 'kpis') return <div key={i} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }} className="mb-8">{b.items.map((k) => <div key={k.label} className="card card-b" style={{ background: '#F1F5FB' }}><div className="small muted">{k.label}</div><div style={{ fontSize: 22, fontWeight: 700 }}>{k.value}</div><div className="small muted">{k.sub}</div></div>)}</div>;
      if (b.t === 'chart') return <div key={i} className="mb-8"><Svg svg={chartSvg(c.stats[b.stat], b.chart)} maxWidth={b.small ? 560 : 760} /></div>;
      if (b.t === 'charts') return <div key={i} className="mb-8" style={{ display: 'grid', gridTemplateColumns: `repeat(${b.list.length}, 1fr)`, gap: 8 }}>{b.list.map((x) => <Svg key={x.stat} svg={chartSvg(c.stats[x.stat], x.chart)} />)}</div>;
      if (b.t === 'table') return <div key={i} className="table-wrap mb-8"><ListTable cols={b.cols} rows={b.rows} marks={b.marks} /></div>;
      return null;
    })}
  </div>;
}
function SlidesView({ c, mode }) {
  const slides = useMemo(() => (mode === 'detail' ? detailSlides(c) : summarySlides(c, Number(mode.slice(3)))), [c, mode]);
  return <div style={{ display: 'grid', gap: 10, maxWidth: 760 }}>{slides.map((s, i) => <div key={i}><Svg svg={slideSvg(s, c.stats, { page: i + 1 })} maxWidth={760} />{s.notes && <div className="small muted" style={{ whiteSpace: 'pre-wrap' }}>발표자 메모: {s.notes}</div>}</div>)}</div>;
}

// 인쇄 보기
export function ExecPrintPage() {
  const store = useStore(); const { query } = useRoute();
  const [c, setC] = useState(null); const mode = ['a4', 'detail'].includes(query.mode) ? query.mode : 'detail';
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); setC(null); if (!Number(query.id)) return; api.get(`/api/execreports/${Number(query.id)}/content`).then((r) => setC(r.content)).catch((e) => { setErr(e.message); store.toast(e.message, 'error'); }); }, [query.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 4.5-S 보고서 번호 없이 열거나 불러오기에 실패하면 '불러오는 중'에 머물지 않고 안내한다
  if (!Number(query.id) || err) return <div className="card card-b" data-testid="exec-print-empty"><h3>인쇄할 보고서를 찾지 못했습니다</h3><p className="small muted">{err || '보고서 목록에서 인쇄할 보고서를 열고 \'인쇄용 보기\'를 누르세요.'}</p><button className="btn primary" onClick={() => navigate('/execreports')}>보고서 목록</button></div>;
  if (!c) return <div className="muted">불러오는 중…</div>;
  return <div><div className="row mb-16 no-print" style={{ gap: 8 }}><button className="btn primary" onClick={() => window.print()}>인쇄</button><button className="btn" onClick={() => navigate(`/execreports/${query.id}`)}>보고서로 돌아가기</button><span className="small muted">{SUMMARY_FORMATS[mode]} · 브라우저 인쇄(또는 PDF로 저장)</span></div><DocView c={c} mode={mode} /></div>;
}

// ───────── 상세 화면 패널 ─────────
export function ExecPanel({ rec }) {
  const store = useStore();
  const [c, setC] = useState(null); const [integrity, setIntegrity] = useState(null); const [cfg, setCfg] = useState(null);
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const [mode, setMode] = useState('a4'); const [tab, setTab] = useState('edit');
  useUnsaved(dirty);
  const [history, setHistory] = useState([]); const [reason, setReason] = useState('');
  const load = () => api.get(`/api/execreports/${rec.id}/content`).then((r) => { setC(r.content); setIntegrity(r.integrity); setHistory(r.history || []); setDirty(false); }).catch((e) => store.toast(e.message, 'error'));
  useEffect(() => { load(); api.get('/api/execreport/config').then(setCfg).catch(() => {}); }, [rec.id, rec.data.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ratio, setRatio] = useState('16:9'); // 8-M PPTX 비율
  if (!c) return <div className="card card-b mb-16 muted">보고서를 불러오는 중…</div>;
  const final = rec.data.status === '확정'; const ro = final || !store.canEdit;
  const upd = (patch) => { setC({ ...c, ...patch }); setDirty(true); };
  const updItem = (key, patch) => upd({ items: c.items.map((x) => (x.key === key ? { ...x, ...patch } : x)) });
  const act = async (fn, okMsg) => { setBusy(true); try { const r = await fn(); if (r?.content) { setC(r.content); setDirty(false); } await store.sync(); if (okMsg) store.toast(okMsg); return r; } catch (e) { store.toast(e.message, 'error'); return null; } finally { setBusy(false); } };
  const save = (status) => act(() => api.put(`/api/execreports/${rec.id}/content`, { content: c, status }), '저장했습니다.');
  const regen = async () => { if (!(await store.confirm('등록 자료로 숫자·목록을 다시 집계합니다. 담당자가 쓴 요약·의견은 그대로 둡니다. 진행할까요?'))) return; if (dirty) await save(); act(() => api.post(`/api/execreports/${rec.id}/regenerate`), '다시 집계했습니다.'); };
  const ai = async () => { if (!(await store.confirm('집계 숫자·항목명만 AI로 보내 요약 문장 초안을 만듭니다(개인정보·원문 미전송). 집계에 없는 숫자가 들어간 문장은 버립니다. 진행할까요?'))) return; if (dirty) await save(); const r = await act(() => api.post(`/api/execreports/${rec.id}/ai-summary`)); if (r) store.toast(`AI 요약 초안 ${r.aiSummary.lines.length}문장${r.aiSummary.dropped ? `, 근거 없는 숫자 문장 ${r.aiSummary.dropped}건 제외` : ''}`); };
  const finalize = async () => {
    if (dirty && !(await save())) return;
    if (!(await store.confirm('확정하면 이 보고서의 내용·집계가 고정되어 더 이상 바꿀 수 없습니다(고칠 때는 새 판). 확정할까요?'))) return;
    try { await api.post(`/api/execreports/${rec.id}/finalize`, {}); } catch (e) {
      if (!/비어 있는/.test(e.message) || !(await store.confirm(e.message))) { if (!/비어 있는/.test(e.message)) store.toast(e.message, 'error'); return; }
      try { await api.post(`/api/execreports/${rec.id}/finalize`, { confirmMissing: true }); } catch (e2) { store.toast(e2.message, 'error'); return; }
    }
    await store.sync(); store.toast('확정했습니다. 확정본은 바꿀 수 없습니다.');
  };
  const newVersion = async (regenerate) => { const r = await act(() => api.post(`/api/execreports/${rec.id}/new-version`, { regenerate, reason })); if (r?.record) { store.toast(`새 판(v${r.record.data.version})을 만들었습니다.`); navigate(`/execreports/${r.record.id}`); } };
  const out = async (fmt) => { if (dirty && !(await save())) return; try { const b = await api.blob('GET', `/api/execreports/${rec.id}/out?format=${fmt}&mode=${mode}${fmt === 'pptx' ? `&ratio=${encodeURIComponent(ratio)}` : ''}`); download(b, `${rec.data.title}_${mode}${fmt === 'pptx' && ratio === '4:3' ? '_4x3' : ''}.${fmt}`); await store.sync(); } catch (e) { store.toast(e.message, 'error'); } };
  const missing = [...(!c.summary ? ['요약'] : []), ...c.items.filter((i) => i.enabled && i.staff && !i.text).map((i) => i.label)];

  return <div className="card card-b mb-16">
    <div className="row between mb-8" style={{ flexWrap: 'wrap', gap: 8 }}>
      <div className="small"><Badge cls={STATUS_CLS[rec.data.status] || 'gray'}>{rec.data.status === '작성 중' ? '초안(작성 중)' : rec.data.status}</Badge>{c.version > 1 && <Badge cls="indigo" title="확정본을 고치기 위해 만든 새 판 — 이전 판은 그대로 보존">개정 v{c.version}</Badge>} {c.kind} · v{c.version} · {rangeText(c.range)} · 집계 {String(c.generatedAt).slice(0, 16).replace('T', ' ')} UTC{integrity && <> · <Badge cls={/일치$/.test(integrity) && !/불일치/.test(integrity) ? 'green' : 'red'}>{integrity}</Badge></>}</div>
      <div className="row no-print" style={{ gap: 6, flexWrap: 'wrap' }}>
        {!ro && <><button className="btn sm primary" disabled={busy || !dirty} onClick={() => save()}>{dirty ? '저장' : '저장됨'}</button>
          <button className="btn sm" disabled={busy} onClick={regen}>다시 집계</button>
          {rec.data.status === '작성 중' && <button className="btn sm" disabled={busy} onClick={() => save('검토 완료')}>검토 완료로 표시</button>}
          <button className="btn sm" disabled={busy} onClick={finalize}>확정</button></>}
        {store.canEdit && <button className="btn sm" disabled={busy} onClick={() => newVersion(false)}>새 판 만들기</button>}
        {store.canEdit && final && <button className="btn sm" disabled={busy} onClick={() => newVersion(true)}>새 판(다시 집계)</button>}
      </div>
    </div>
    {store.canEdit && <label className="small no-print" style={{ display: 'block' }}><div className="label">개정 사유(새 판을 만들 때 기록)</div><input className="input" data-testid="exec-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="예: 재해사례 추가 반영" /></label>}
    {history.length > 1 && <details className="mt-8 mb-8" data-testid="exec-history"><summary className="small">개정 이력 {history.length}판</summary>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>판</th><th>상태</th><th>개정 사유</th><th>이전 판과 달라진 점</th><th>확정</th></tr></thead><tbody>
        {history.map((h) => <tr key={h.id}><td><a href={`/execreports/${h.id}`} onClick={(e) => { e.preventDefault(); navigate(`/execreports/${h.id}`); }}>v{h.version} {h.code}</a></td><td>{h.status}</td><td>{h.reason || '-'}</td><td className="small">{h.changes.join(', ') || (h.version === 1 ? '최초 작성' : '달라진 점 없음')}</td><td className="small">{h.finalizedAt ? `${h.finalizedAt.slice(0, 10)} ${h.finalizedBy || ''}` : '-'}</td></tr>)}
      </tbody></table></div></details>}
    {c.compare && <div className="small muted">비교 대상: {c.compare.code} {c.compare.title} — 신규 {c.compare.added}건, 해소·제외 {c.compare.gone}건(노란 줄이 신규)</div>}
    {final && <div className="small mb-8">확정본(지문 {String(rec.data.contentHash || '').slice(0, 16)}…) — {rec.data.finalizedAt?.slice(0, 16).replace('T', ' ')} UTC {rec.data.finalizedBy}. 내용·집계를 바꿀 수 없습니다.</div>}
    {!final && missing.length > 0 && <div className="small" style={{ color: '#c2410c' }}>⚠ 담당자 작성 필요: {missing.join(', ')}</div>}
    <div className="row mt-8 mb-8 no-print" style={{ gap: 6, flexWrap: 'wrap' }}>
      <button className={`btn xs ${tab === 'edit' ? 'primary' : ''}`} onClick={() => setTab('edit')}>내용 편집·집계</button>
      <button className={`btn xs ${tab === 'preview' ? 'primary' : ''}`} onClick={() => setTab('preview')}>미리보기·출력</button>
    </div>
    {tab === 'preview' && <div>
      <div className="row mb-8 no-print" style={{ gap: 6, flexWrap: 'wrap' }}>{Object.entries(SUMMARY_FORMATS).map(([k, l]) => <button key={k} className={`btn xs ${mode === k ? 'primary' : ''}`} onClick={() => setMode(k)}>{l}</button>)}</div>
      <div className="row mb-8 no-print" style={{ gap: 6, flexWrap: 'wrap' }}>
        {FORMAT_OUTPUTS[mode].includes('pptx') && <select className="input sm" style={{ width: 'auto' }} data-testid="exec-ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} title="PPTX 화면 비율">{Object.entries(PPT_RATIOS).map(([k, l]) => <option key={k} value={k}>PPT {l}</option>)}</select>}
        {FORMAT_OUTPUTS[mode].map((f) => <button key={f} className="btn sm" data-testid={`exec-out-${f}`} onClick={() => out(f)}>{OUTPUT_FORMATS[f]}</button>)}
        {['a4', 'detail'].includes(mode) && <button className="btn sm" onClick={() => navigate(`/execreport/print?id=${rec.id}&mode=${mode}`)}>인쇄 보기</button>}
        {rec.data.lastOutput && <span className="small muted">최근 출력: {rec.data.lastOutput}</span>}
      </div>
      {mode.startsWith('ppt') ? <SlidesView c={c} mode={mode} /> : <DocView c={c} mode={mode} />}
      {mode === 'detail' && <details className="mt-8"><summary className="small">상세 PPTX 슬라이드 미리보기</summary><SlidesView c={c} mode="detail" /></details>}
    </div>}
    {tab === 'edit' && <div>
      <label><div className="label">보고서명</div><input className="input" disabled={ro} value={c.title} onChange={(e) => upd({ title: e.target.value })} /></label>
      <label className="mt-8"><div className="label">요약(담당자 작성, 한 줄에 하나) — 출력물 요약에 그대로 들어갑니다</div><textarea className="input" rows={4} disabled={ro} value={c.summary} placeholder={NEEDS_INPUT} onChange={(e) => upd({ summary: e.target.value })} /></label>
      <label className="mt-8"><div className="label">요청·결정 필요 사항(선택)</div><textarea className="input" rows={2} disabled={ro} value={c.requests} onChange={(e) => upd({ requests: e.target.value })} /></label>
      <div className="card card-b mt-8" style={{ background: '#FFF7ED' }}>
        <div className="row between" style={{ flexWrap: 'wrap', gap: 6 }}><b className="small">AI 요약 초안(검토 전) — 담당자가 반영해야 출력에 들어갑니다</b>
          {!ro && <button className="btn xs" disabled={busy || !cfg?.ai?.ok} title={cfg?.ai?.ok ? '' : cfg?.ai?.reason} onClick={ai}>AI 요약 초안 만들기</button>}</div>
        {!cfg?.ai?.ok && <div className="small muted">AI 사용 불가: {cfg?.ai?.reason || '확인 중'}</div>}
        {c.aiSummary?.lines?.length > 0 && <div className="mt-8">{c.aiSummary.lines.map((l, i) => <div key={i} className="small">• {l}</div>)}
          <div className="small muted">근거 없는 숫자 문장 {c.aiSummary.dropped}건 제외 · {String(c.aiSummary.at).slice(0, 16).replace('T', ' ')} UTC</div>
          {!ro && <button className="btn xs mt-8" onClick={() => upd({ summary: [c.summary, ...c.aiSummary.lines].filter(Boolean).join('\n') })}>요약에 반영</button>}</div>}
      </div>
      <h4 className="mt-16">통계 {Object.keys(c.stats).length}종(자동 집계)</h4>
      <StatTable stats={c.stats} />
      <h4 className="mt-16">보고 항목</h4>
      {c.items.map((it, n) => <div key={it.key} className="card card-b mt-8" style={{ opacity: it.enabled ? 1 : 0.55 }}>
        <div className="row between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <b>{n + 1}. {it.label}</b>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <label className="small"><input type="checkbox" disabled={ro} checked={it.enabled} onChange={(e) => updItem(it.key, { enabled: e.target.checked })} /> 포함</label>
            {it.stats.length > 0 && <select className="input" style={{ width: 'auto' }} disabled={ro} value={it.chart} onChange={(e) => updItem(it.key, { chart: e.target.value })}>{Object.entries(CHART_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
            <label className="small"><input type="checkbox" disabled={ro} checked={!!it.confirmed} onChange={(e) => updItem(it.key, { confirmed: e.target.checked })} /> 담당자 확인</label>
          </div>
        </div>
        {it.enabled && <>
          {it.stats.map((k) => { const s = c.stats[k]; return s && <div key={k} className="small mt-8"><b>{s.label}</b>: {valueText(s)} · {growthText(s)} <span className="muted">· {ORIGIN.auto}</span></div>; })}
          {it.stats[0] && !(it.chart === 'kpi' && it.stats.length > 1) && <div className="mt-8"><Svg svg={chartSvg(c.stats[it.stats[0]], it.chart)} maxWidth={520} /></div>}
          {it.list && (it.list.rows.length ? <div className="table-wrap mt-8"><ListTable cols={it.list.cols} rows={it.list.rows} marks={it.list.marks} links={it.list.links} /></div> : <div className="small muted mt-8">{it.list.empty}</div>)}
          {it.list?.note && <div className="small muted">※ {it.list.note}</div>}
          <label className="mt-8"><div className="label">{it.staff ? '담당자 작성(필수)' : '담당자 의견(선택)'}</div><textarea className="input" rows={it.staff ? 3 : 2} disabled={ro} value={it.text} placeholder={it.staff ? NEEDS_INPUT : ''} onChange={(e) => updItem(it.key, { text: e.target.value })} /></label>
          <label className="mt-8"><div className="label">발표자 메모 추가(선택)</div><input className="input" disabled={ro} value={it.notes} onChange={(e) => updItem(it.key, { notes: e.target.value })} /></label>
        </>}
      </div>)}
    </div>}
  </div>;
}
