// 7.5단계 6차 화면: AI 비교 품질 관리(/inspect/ai-quality) · 비교 사용량·운영비(/inspect/improve-cost, 관리자) · 개선자료 보안 점검(/inspect/improve-security, 관리자)
// - AI 최초 결과는 그대로 두고 담당자 수정·오류신고를 따로 남긴다. 저장해도 AI가 학습되지 않는다.
// - 정확도 수치는 평가자료가 기준 건수 이상일 때만 서버가 계산한다(없으면 '계산 안 함').
// - 비용은 실제 기록·모의 계산을 나눠 보여 주며, 단가가 없으면 금액을 표시하지 않는다.
import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { download, fmtDateTime } from '../util.js';
import { PageHead, Badge, Empty, Spinner, Link } from '../components/ui.jsx';
import './Inspect.css';

const CRUMB = '10. AI 현장점검';
const Err = ({ e }) => (e ? <div className="notice warn" role="alert">{e}</div> : null);
const Ok = ({ m }) => (m ? <div className="notice info" role="status">{m}</div> : null);
const qs = () => new URLSearchParams(window.location.search);
const pct = (v) => (v === null || v === undefined ? '계산 안 함' : `${Math.round(v * 1000) / 10}%`);
const kb = (n) => (n === null || n === undefined ? '-' : n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
const num = (n) => (n === null || n === undefined ? '-' : Number(n).toLocaleString());
const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
const useMeta = () => { const [m, setM] = useState(null); useEffect(() => { api.get('/api/imp6/meta').then(setM).catch(() => setM({ error: true, statuses: {}, cases: [], kinds: [], reportStates: [], guards: {}, secItems: [] })); }, []); return m; };
const SL = (meta, k) => (k ? meta?.statuses?.[k] || k : '(없음)');

// ───────── AI 비교 품질 관리 ─────────
export function QualityPage() {
  const meta = useMeta(); const [tab, setTab] = useState(qs().get("tab") || "list");
  const [data, setData] = useState(null); const [err, setErr] = useState(''); const [filter, setFilter] = useState('');
  const [sel, setSel] = useState(qs().get('id') || '');
  const load = (quiet = false) => { if (!quiet) setData(null); const f = filter ? { [filter]: '1' } : {}; api.get(`/api/imp6/quality?${new URLSearchParams(f)}`).then(setData).catch((e) => { setErr(e.message); setData({ items: [], stats: null }); }); };
  useEffect(() => { if (tab === 'list') load(); }, [tab, filter]);
  const t = data?.stats?.total;
  return (
    <div className="page imp6">
      <PageHead crumb={CRUMB} title="AI 비교 품질 관리" desc="AI 개선 전후 비교 결과와 담당자 판단을 나란히 두고 오탐·누락·위치·법령 수정과 오류신고를 관리합니다." />
      <div className="notice info">{meta?.notice || '담당자 수정·오류신고는 품질 개선 자료로만 저장됩니다. 저장해도 AI 모델이 자동으로 학습되지 않습니다.'}</div>
      <div className="tabs" role="tablist">
        {[['list', '비교 결과·담당자 검토'], ['estimate', '비교 실행 전 예상'], ['cases', '비교상황 시험 목록(15종)']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)} data-testid={`q6-tab-${k}`}>{l}</button>)}
      </div>
      <Err e={err} />
      {tab === 'list' && (
        <>
          {!data ? <Spinner /> : (
            <>
              {data.mock && <div className="notice demo">시험 환경의 모의 AI 응답이 포함되어 있습니다(실제 AI 분석 결과가 아님).</div>}
              <section className="card mt-8" aria-label="정확성 요약">
                <h3>정확성 요약 <small className="muted">— 표본 수와 기준을 함께 봅니다</small></h3>
                {t ? (
                  <div className="imp6-kpis" data-testid="q6-kpis">
                    <div><b>{num(t.compared)}</b><span>AI 비교 건수</span></div>
                    <div><b>{num(t.reviewed)}</b><span>담당자 검토 건수</span></div>
                    <div><b>{num(t.changedByReviewer)}</b><span>담당자가 판단을 바꾼 건수</span></div>
                    <div><b>{num(t.falsePositiveItems)} / {num(t.missItems)}</b><span>오탐 / 누락 기록(항목)</span></div>
                    <div><b>{num(t.reports)}</b><span>오류신고</span></div>
                    <div><b>{num(t.evalSamples)}</b><span>평가자료(기준 {num(t.evalMin)}건)</span></div>
                    <div><b data-testid="q6-precision">{pct(t.precision)}</b><span>정밀도</span></div>
                    <div><b data-testid="q6-recall">{pct(t.recall)}</b><span>재현율</span></div>
                    <div><b data-testid="q6-agreement">{pct(t.agreement)}</b><span>비교 정확도(상태 일치)</span></div>
                  </div>
                ) : <Empty>집계할 자료가 없습니다.</Empty>}
                {t && !t.enough && <div className="notice warn" data-testid="q6-why">{t.why}</div>}
                <p className="muted small">{data.basis}</p>
                {data.stats?.byVersion?.length > 0 && (
                  <div className="table-wrap"><table className="table" data-testid="q6-versions">
                    <thead><tr><th>분석 지침 버전</th><th>분석 모델</th><th>비교</th><th>검토</th><th>평가자료</th><th>정밀도</th><th>재현율</th><th>비교 정확도</th></tr></thead>
                    <tbody>{data.stats.byVersion.map((v) => <tr key={`${v.promptVer}|${v.model}`}><td>{v.promptVer}</td><td>{v.model}</td><td>{v.compared}</td><td>{v.reviewed}</td><td>{v.evalSamples}/{v.evalMin}</td><td>{pct(v.precision)}</td><td>{pct(v.recall)}</td><td>{pct(v.agreement)}</td></tr>)}</tbody>
                  </table></div>
                )}
              </section>
              <div className="toolbar mt-8">
                <label className="field">보기 <select value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="q6-filter">
                  <option value="">전체</option><option value="reviewed">담당자 검토함</option><option value="verified">평가자료만</option><option value="changed">판단이 바뀐 것</option><option value="reports">오류신고 있음</option>
                </select></label>
                {meta?.staff && <button className="btn sm" onClick={async () => { try { download(await api.blob('GET', '/api/imp6/quality/export'), 'AI비교_품질개선자료.xlsx'); } catch (e) { setErr(e.message); } }} data-testid="q6-export">품질 개선 자료(Excel)</button>}
              </div>
              {data.items.length ? (
                <div className="table-wrap"><table className="table" data-testid="q6-list">
                  <thead><tr><th>지적사항</th><th>사업장</th><th>AI 최초 판단</th><th>담당자 판단</th><th>평가자료</th><th>재분석</th><th>오류신고</th><th>지침 버전</th><th /></tr></thead>
                  <tbody>{data.items.map((r) => (
                    <tr key={r.id} className={sel === r.id ? 'sel' : ''}>
                      <td><Link to={`/inspect/improve/${r.id}`}>{r.title}</Link></td><td>{r.siteName || '-'}</td>
                      <td>{SL(meta, r.ai)}{r.mock ? <Badge cls="outline">모의</Badge> : null}</td>
                      <td>{r.reviewer ? <>{SL(meta, r.reviewer)}{r.reviewer !== r.ai ? <Badge cls="orange">변경</Badge> : null}</> : <span className="muted">미검토</span>}</td>
                      <td>{r.verified ? '✓ 지정' : '-'}</td><td>{r.runs}</td><td>{r.reports || '-'}</td><td>{r.promptVer || '-'}</td>
                      <td><button className="btn sm" onClick={() => setSel(r.id)} data-testid={`q6-open-${r.id}`}>검토·신고</button></td>
                    </tr>
                  ))}</tbody>
                </table></div>
              ) : <Empty>AI 비교 결과가 있는 개선 검토가 없습니다. 개선 전후 비교·검토 화면에서 AI 비교를 실행하면 여기에 나타납니다.</Empty>}
              {sel && <QaEditor key={sel} id={sel} meta={meta} onSaved={() => load(true)} />}
            </>
          )}
        </>
      )}
      {tab === 'estimate' && <EstimatePanel />}
      {tab === 'cases' && (
        <section className="card mt-8" aria-label="비교상황 시험 목록">
          <p className="muted">각 상황에서 프로그램이 지키는 동작입니다. 시험은 격리 환경의 모의 AI 응답으로만 합니다(실제 사진·실제 AI 호출 아님).</p>
          <div className="table-wrap"><table className="table" data-testid="q6-cases">
            <thead><tr><th>번호</th><th>비교상황</th><th>프로그램 동작</th><th>기대 결과</th><th>허용 판단</th></tr></thead>
            <tbody>{(meta?.cases || []).map((c) => <tr key={c.no}><td>{c.no}</td><td>{c.label}</td><td>{meta.guards?.[c.guard] || c.guard}</td><td>{c.expect}</td><td>{c.allowed.length ? c.allowed.map((k) => SL(meta, k)).join(', ') : '비교 안 함(차단)'}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}

function QaEditor({ id, meta, onSaved }) {
  const [it, setIt] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({}); const [rep, setRep] = useState({ kind: '', text: '' });
  const fill = (x) => { const q = x.qa || {}; setF({ status: q.status || '', confirmed: (q.confirmed || []).join('\n'), falsePositives: (q.falsePositives || []).join('\n'), misses: (q.misses || []).join('\n'), markFixes: (q.markFixes || []).map((m) => m.label).join('\n'), lawFixes: q.lawFixes || '', opinion: q.opinion || '', verified: !!q.verified, verifyBasis: q.verifyBasis || '' }); };
  useEffect(() => { api.get(`/api/imp6/qa/${id}`).then((r) => { setIt(r.item); fill(r.item); }).catch((e) => { setErr(e.message); setIt(false); }); }, [id]);
  if (it === null) return <Spinner />;
  if (it === false) return <Err e={err} />;
  const save = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const r = await api.put(`/api/imp6/qa/${id}`, { ...f, confirmed: lines(f.confirmed), falsePositives: lines(f.falsePositives), misses: lines(f.misses), markFixes: lines(f.markFixes).map((label) => ({ label })) });
      setIt(r.item); fill(r.item); setMsg('담당자 검토 기록을 저장했습니다. AI 최초 결과는 바뀌지 않습니다.'); onSaved?.();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const report = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try { const r = await api.post(`/api/imp6/qa/${id}/reports`, rep); setIt(r.item); setRep({ kind: '', text: '' }); setMsg('오류신고를 접수했습니다.'); onSaved?.(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const handle = async (rid, state) => { setErr(''); try { const r = await api.patch(`/api/imp6/qa/${id}/reports/${rid}`, { state }); setIt(r.item); onSaved?.(); } catch (e) { setErr(e.message); } };
  const A = it.aiFirst || {}; const L = it.aiLatest || {};
  return (
    <section className="card mt-8 imp6-editor" aria-label="AI 결과 검토" data-testid="q6-editor">
      <h3>{it.title} <small className="muted">{it.siteName || ''}</small></h3>
      <Err e={err} /><Ok m={msg} />
      <div className="imp6-cols">
        <div>
          <h4>AI 최초 판단 <Badge cls="outline">AI 초안</Badge>{A.mock ? <Badge cls="outline">모의</Badge> : null}</h4>
          <p data-testid="q6-ai-first"><b>{SL(meta, A.status)}</b> · 같은 대상: {A.sameTarget || '-'} · 지침 {A.promptVer || '-'} · 모델 {A.model || '-'}</p>
          {(A.newHazards || []).length > 0 && <p>새 위험요인: {A.newHazards.map((h) => h.name).join(', ')}</p>}
          {(A.fieldChecks || []).length > 0 && <p>현장확인 항목: {A.fieldChecks.join(' / ')}</p>}
          {L.at && L.at !== A.at && <p className="muted">최근 재분석: {SL(meta, L.status)} ({fmtDateTime(L.at)})</p>}
          {it.compareRuns.length > 0 && <details><summary>재분석 기록 {it.compareRuns.length}건</summary><ul>{it.compareRuns.map((r, i) => <li key={i}>{fmtDateTime(r.at)} · {SL(meta, r.status)} · 지침 {r.promptVer}{r.cached ? ' · 저장 결과 재사용' : ''}{r.mock ? ' · 모의' : ''}</li>)}</ul></details>}
          <p className="muted small">담당자 판단(개선 검토 화면): {SL(meta, it.review.judgement)} · 현장 확인: {it.review.fieldResult}</p>
        </div>
        <div>
          <h4>담당자 수정 {it.qa ? <small className="muted">({it.qa.byName || '-'} · {fmtDateTime(it.qa.at)})</small> : null}</h4>
          <fieldset disabled={!it.canQa || busy} className="plain">
            <label className="field">실제 판단 상태 <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="q6-status"><option value="">선택</option>{Object.entries(meta?.statuses || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="field">실제 확인된 위험요인(줄마다 하나) <textarea rows={2} value={f.confirmed} onChange={(e) => setF({ ...f, confirmed: e.target.value })} /></label>
            <label className="field">AI 오탐사항 <textarea rows={2} value={f.falsePositives} onChange={(e) => setF({ ...f, falsePositives: e.target.value })} data-testid="q6-fp" /></label>
            <label className="field">AI 누락사항 <textarea rows={2} value={f.misses} onChange={(e) => setF({ ...f, misses: e.target.value })} data-testid="q6-miss" /></label>
            <label className="field">위치표시 수정사항 <textarea rows={2} value={f.markFixes} onChange={(e) => setF({ ...f, markFixes: e.target.value })} /></label>
            <label className="field">관련 법령 수정사항 <textarea rows={2} value={f.lawFixes} onChange={(e) => setF({ ...f, lawFixes: e.target.value })} /></label>
            <label className="field">최종 검토의견 <textarea rows={2} value={f.opinion} onChange={(e) => setF({ ...f, opinion: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={f.verified} onChange={(e) => setF({ ...f, verified: e.target.checked })} data-testid="q6-verified" /> 평가자료로 지정(현장 확인 근거가 있을 때만)</label>
            {f.verified && <label className="field">현장 확인 근거 <input value={f.verifyBasis} onChange={(e) => setF({ ...f, verifyBasis: e.target.value })} placeholder="예: 12/20 현장 확인, 덮개 고정 상태 직접 확인" data-testid="q6-basis" /></label>}
            {it.canQa ? <button className="btn primary" onClick={save} data-testid="q6-save">수정 기록 저장</button> : <p className="muted small">담당자 수정은 본사 담당자가 입력합니다.</p>}
          </fieldset>
          {it.qaHistory.length > 0 && <details className="mt-8"><summary>이전 수정 기록 {it.qaHistory.length}건</summary><ul>{it.qaHistory.map((h, i) => <li key={i}>{fmtDateTime(h.at)} · {h.byName || '-'} · {SL(meta, h.status)}{h.verified ? ' · 평가자료' : ''}</li>)}</ul></details>}
        </div>
      </div>
      <h4 className="mt-8">오류신고</h4>
      {it.reports.length ? (
        <div className="table-wrap"><table className="table" data-testid="q6-reports">
          <thead><tr><th>종류</th><th>내용</th><th>신고</th><th>처리</th></tr></thead>
          <tbody>{it.reports.map((r) => <tr key={r.id}><td>{r.kind}</td><td>{r.text}</td><td>{r.byName || '-'} · {fmtDateTime(r.at)}</td>
            <td>{it.canQa ? <select value={r.state} onChange={(e) => handle(r.id, e.target.value)} aria-label="처리 상태" data-testid={`q6-rstate-${r.id}`}>{meta.reportStates.map((s) => <option key={s}>{s}</option>)}</select> : r.state}</td></tr>)}</tbody>
        </table></div>
      ) : <Empty>오류신고가 없습니다.</Empty>}
      {it.canReport && (
        <div className="toolbar mt-8">
          <label className="field">종류 <select value={rep.kind} onChange={(e) => setRep({ ...rep, kind: e.target.value })} data-testid="q6-rkind"><option value="">선택</option>{meta.kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="field grow">내용 <input value={rep.text} onChange={(e) => setRep({ ...rep, text: e.target.value })} placeholder="무엇이 틀렸는지 적어 주세요" data-testid="q6-rtext" /></label>
          <button className="btn" disabled={busy} onClick={report} data-testid="q6-report">오류신고</button>
        </div>
      )}
    </section>
  );
}

function EstimatePanel() {
  const [list, setList] = useState(null); const [sel, setSel] = useState([]); const [est, setEst] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/api/improve').then((r) => setList((r.items || []).filter((x) => (x.after || []).length))).catch((e) => { setErr(e.message); setList([]); }); }, []);
  const run = async () => { setErr(''); setEst(null); try { setEst(await api.get(`/api/imp6/estimate?ids=${sel.join(',')}`)); } catch (e) { setErr(e.message); } };
  if (!list) return <Spinner />;
  return (
    <section className="card mt-8" aria-label="비교 실행 전 예상">
      <p className="muted">고른 개선 검토를 AI로 비교할 때 새로 호출될 건수, 저장된 결과를 다시 쓸 건수, 비교 전에 막힐 건수와 한도 대기를 미리 봅니다. AI를 호출하지 않습니다.</p>
      <Err e={err} />
      {list.length ? (
        <div className="table-wrap"><table className="table" data-testid="q6-est-list">
          <thead><tr><th><input type="checkbox" aria-label="전체 선택" checked={sel.length === list.length} onChange={(e) => setSel(e.target.checked ? list.map((x) => x.id) : [])} /></th><th>지적사항</th><th>사업장</th><th>상태</th><th>개선 후 사진</th><th>AI 비교</th></tr></thead>
          <tbody>{list.map((x) => <tr key={x.id}><td><input type="checkbox" aria-label={`${x.title} 선택`} checked={sel.includes(x.id)} onChange={(e) => setSel(e.target.checked ? [...sel, x.id] : sel.filter((y) => y !== x.id))} /></td><td>{x.title}</td><td>{x.siteName || '-'}</td><td>{x.state}</td><td>{x.after.length}</td><td>{x.compare ? '있음' : '-'}</td></tr>)}</tbody>
        </table></div>
      ) : <Empty>개선 후 사진이 등록된 개선 검토가 없습니다.</Empty>}
      <button className="btn primary mt-8" disabled={!sel.length} onClick={run} data-testid="q6-est-run">예상 보기({sel.length}건)</button>
      {est && (
        <div className="mt-8" data-testid="q6-est-result">
          <div className="imp6-kpis">
            <div><b>{est.total}</b><span>대상</span></div><div><b>{est.reuse}</b><span>저장 결과 재사용(호출 없음)</span></div><div><b>{est.call}</b><span>새 AI 호출 필요</span></div>
            <div><b>{est.willRun}</b><span>지금 한도로 실행 가능</span></div><div><b>{est.wait}</b><span>한도 대기</span></div><div><b>{est.blocked.length}</b><span>비교 전 차단</span></div>
            <div><b>{kb(est.sendBytes)}</b><span>예상 전송량(축소본)</span></div>
          </div>
          {est.blockedReason && <div className="notice warn">{est.blockedReason}</div>}
          {est.blocked.length > 0 && <ul>{est.blocked.map((b) => <li key={b.id}>{list.find((x) => x.id === b.id)?.title || b.id}: {b.why}</li>)}</ul>}
          <p className="muted small">{est.note}</p>
        </div>
      )}
    </section>
  );
}

// ───────── 비교 사용량·운영비(관리자) ─────────
export function CostPage() {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [f, setF] = useState({ monthlyBudget: '', evalMin: '' });
  const load = () => api.get('/api/imp6/cost').then((r) => { setD(r); }).catch((e) => { setErr(e.message); setD(false); });
  useEffect(() => { load(); api.get('/api/imp6/meta').then((m) => setF({ monthlyBudget: m.settings?.monthlyBudget ?? '', evalMin: m.settings?.evalMin ?? '' })).catch(() => {}); }, []);
  const save = async () => { setErr(''); setMsg(''); try { await api.put('/api/imp6/settings', { monthlyBudget: f.monthlyBudget === '' ? null : Number(f.monthlyBudget), evalMin: Number(f.evalMin) }); setMsg('저장했습니다.'); load(); } catch (e) { setErr(e.message); } };
  if (d === null) return <Spinner />;
  if (d === false) return <div className="page"><PageHead crumb={CRUMB} title="비교 사용량·운영비" /><Err e={err} /></div>;
  const a = d.actual; const cur = d.currency || '';
  const Sim = ({ rows, testid }) => (
    <div className="table-wrap"><table className="table imp6-num" data-testid={testid}>
      <thead><tr><th>규모</th><th>AI 호출</th><th>재사용</th><th>AI 전송량</th><th>저장공간</th><th>일일 한도 기준 소요</th><th>추정 금액</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.label}><td>{r.label}</td><td>{num(r.calls)}</td><td>{num(r.reused)}</td><td>{kb(r.sendBytes)}</td><td>{kb(r.storageBytes)}</td><td>{r.daysAtLimit === null ? '한도 없음' : `${num(r.daysAtLimit)}일`}</td><td>{r.cost ? `${num(r.cost.total)} ${cur}` : '단가 없음'}</td></tr>)}</tbody>
    </table></div>
  );
  return (
    <div className="page imp6">
      <PageHead crumb={CRUMB} title="비교 사용량·운영비" desc="사진 분석·개선 전후 비교의 실제 AI 호출·재사용·전송·저장 기록과 규모별 모의 계산을 나눠 봅니다(관리자)." />
      <Err e={err} /><Ok m={msg} />
      <section className="card" aria-label="실제 기록">
        <h3>이번 달 실제 기록 <Badge cls="blue">실제 기록</Badge> <small className="muted">{d.month}</small></h3>
        <div className="imp6-kpis" data-testid="c6-actual">
          <div><b>{num(a.photoAnalyses)}</b><span>사진 AI 분석(누적)</span></div><div><b>{num(a.compares)}</b><span>개선 전후 AI 비교(누적)</span></div>
          <div><b>{num(a.videoAnalyses)} / {num(a.videoFrames)}</b><span>영상 장면 분석 / 추출 장면</span></div>
          <div><b data-testid="c6-calls">{num(a.monthCalls)}</b><span>실제 AI 호출(이번 달)</span></div><div><b data-testid="c6-cached">{num(a.monthCached)}</b><span>저장 결과 재사용(이번 달)</span></div>
          <div><b>{kb(a.monthSentBytes)}</b><span>AI 전송량(이번 달)</span></div><div><b>{kb(d.storage.photoBytes + d.storage.afterBytes)}</b><span>사진 저장공간{d.storage.afterUnknown ? `(크기 미기록 ${d.storage.afterUnknown}장 제외)` : ''}</span></div>
          <div><b>{kb(a.downloadBytes)}</b><span>결과물 다운로드 {num(a.downloadCount)}건</span></div>
        </div>
        <div className="imp6-cols mt-8">
          <div>
            <h4>기능별 사용량</h4>
            {d.features.length ? <div className="table-wrap"><table className="table" data-testid="c6-features"><thead><tr><th>기능</th><th>AI 호출</th><th>재사용</th><th>전송량</th></tr></thead>
              <tbody>{d.features.map((x) => <tr key={x.k}><td>{x.label}</td><td>{num(x.calls)}</td><td>{num(x.cached)}</td><td>{kb(x.bytes)}</td></tr>)}{a.untrackedCalls > 0 && <tr><td>기능 미기록(이전 호출)</td><td>{num(a.untrackedCalls)}</td><td>-</td><td>-</td></tr>}</tbody></table></div> : <Empty>이번 달 기능별 기록이 없습니다.</Empty>}
          </div>
          <div>
            <h4>회원별 사용량(이번 달 AI 호출)</h4>
            {d.perUser.length ? <div className="table-wrap"><table className="table" data-testid="c6-users"><thead><tr><th>사용자</th><th>호출</th></tr></thead><tbody>{d.perUser.map((u, i) => <tr key={i}><td>{u.name}</td><td>{num(u.n)}</td></tr>)}</tbody></table></div> : <Empty>이번 달 사용 기록이 없습니다.</Empty>}
          </div>
        </div>
      </section>
      <section className="card mt-8" aria-label="운영비와 예산">
        <h3>예상 월간 운영비 <Badge cls="outline">관리자 단가 기준 추정</Badge></h3>
        {d.monthCost === null ? <div className="notice info" data-testid="c6-noprice">입력된 단가가 없어 금액을 계산하지 않습니다. 단가는 AI 현장점검 설정의 비용 화면에서 공식 요금표를 확인해 입력합니다.</div>
          : <p data-testid="c6-cost">이번 달 기록 기준 {num(d.monthCost)} {cur} ({Object.entries(d.costParts).map(([k, v]) => `${k} ${num(v)}`).join(', ')}) · 예산 대비 {d.budgetUse === null ? '예산 미입력' : `${d.budgetUse}%`}</p>}
        <div className="toolbar">
          <label className="field">월 예산({cur || '통화 미입력'}) <input type="number" min="0" value={f.monthlyBudget} onChange={(e) => setF({ ...f, monthlyBudget: e.target.value })} data-testid="c6-budget" /></label>
          <label className="field">평가자료 기준 건수 <input type="number" min="5" max="500" value={f.evalMin} onChange={(e) => setF({ ...f, evalMin: e.target.value })} data-testid="c6-evalmin" /></label>
          <button className="btn" onClick={save} data-testid="c6-save">저장</button>
        </div>
        <p className="muted small">한도: 사용자별 하루 {d.limits.userDaily || '제한 없음'}장 · 월 {d.limits.monthlyMax || '제한 없음'}장 · 전체 하루 {d.limits.inspectDaily || '제한 없음'}건. 한도에 도달하면 실행하지 않고 대기로 남깁니다.</p>
      </section>
      <section className="card mt-8" aria-label="규모별 모의 계산">
        <h3>규모별 모의 계산 <Badge cls="orange">모의 계산(실제 측정 아님)</Badge></h3>
        <p className="muted small">기준: 사진 1장 {kb(d.simBasis.workBytes ?? d.simBasis.assume.workBytes)}{d.simBasis.assumed.workBytes ? '(가정)' : '(실제 평균)'} · 재사용률 {d.simBasis.reuseRate === null ? '0%(가정)' : `${Math.round(d.simBasis.reuseRate * 100)}%(이번 달 실제)`} · 비교 1건 = 개선 전·후 각 1장 · 사업장 1곳 월 사진 {d.simBasis.assume.photosPerSiteMonth}장·비교 {d.simBasis.assume.comparesPerSiteMonth}건(가정)</p>
        <h4>사진 분석</h4><Sim rows={d.sim.photos} testid="c6-sim-photos" />
        <h4>개선 전후 비교</h4><Sim rows={d.sim.compares} testid="c6-sim-compares" />
        <h4>사업장 규모</h4><Sim rows={d.sim.sites} testid="c6-sim-sites" />
      </section>
      <ul className="muted small mt-8">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </div>
  );
}

// ───────── 개선자료 보안 점검(관리자) ─────────
const SEC_ICON = { ok: ['✓', '적정', 'green'], warn: ['▲', '확인 필요', 'orange'], info: ['ℹ', '참고', 'blue'] };
export function SecurityPage() {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.get('/api/imp6/security').then(setD).catch((e) => { setErr(e.message); setD(false); }); }, []);
  if (d === null) return <Spinner />;
  return (
    <div className="page imp6">
      <PageHead crumb={CRUMB} title="개선자료 보안 점검" desc="개선 전후 사진·배치도·설비자료·AI 결과·보고서의 접근권한과 보호 상태를 점검합니다(관리자)." />
      <Err e={err} />
      {d && (
        <>
          <div className="table-wrap"><table className="table" data-testid="s6-items">
            <thead><tr><th>점검 항목</th><th>상태</th><th>근거</th><th>내용</th></tr></thead>
            <tbody>{d.items.map((x) => { const [ic, lb, tone] = SEC_ICON[x.state] || SEC_ICON.info; return <tr key={x.k}><td>{x.label}</td><td><Badge cls={tone}><span aria-hidden="true">{ic}</span> {lb}</Badge></td><td>{d.basisLabel[x.basis] || x.basis}</td><td>{x.text}</td></tr>; })}</tbody>
          </table></div>
          <section className="card mt-8"><h3>같은 접근권한을 적용하는 자료</h3><p>{d.data.join(' · ')}</p><p className="muted small">{d.backup}</p><ul className="muted small">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></section>
        </>
      )}
    </div>
  );
}
