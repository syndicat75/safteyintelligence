// 7.5단계 5차 화면: 우수 개선사례(/inspect/best) · 개선 결과물 제작(/inspect/outputs) · 개선사례 교육자료(/inspect/edu)
// - 우수사례 후보는 프로그램(규칙)·AI(선택·동의) 추천이며, 선정·승인은 담당자가 한다. 다른 사업장 적용·사내 공유는 별도 승인.
// - 절감비용·생산성·사고예방 효과는 확인 근거를 함께 입력해야 저장된다.
// - 결과물·교육자료는 볼 수 있는 기록으로 서버가 만든다. 교육자료·카드뉴스·뉴스레터는 사업장명·이름을 기본으로 가린다.
import React, { useEffect, useState } from 'react';
import { navigate } from '../store.jsx';
import { api } from '../api.js';
import { download, fmtDateTime } from '../util.js';
import { PageHead, Badge, Empty, Spinner, Link } from '../components/ui.jsx';
import { useAuthImage } from './Inspect.jsx';
import './Inspect.css';

const CRUMB = '10. AI 현장점검';
const Err = ({ e }) => (e ? <div className="notice warn" role="alert">{e}</div> : null);
const Ok = ({ m }) => (m ? <div className="notice info" role="status">{m}</div> : null);
const qs = () => new URLSearchParams(window.location.search);
const STATE_CLS = { '작성 중': 'outline', '검토 요청': 'blue', '우수사례 승인': 'green', 반려: 'orange', 보관: 'outline' };
const SHARE_CLS = { none: 'outline', requested: 'blue', company: 'indigo', rejected: 'orange' };
function Thumb({ url, alt }) { const src = useAuthImage(url); return src ? <img src={src} alt={alt} className="imp4-thumb" /> : <span className="imp4-thumb ph" aria-label={`${alt} 없음 또는 불러오는 중`} />; }
const useMeta = () => { const [m, setM] = useState(null); useEffect(() => { api.get('/api/imp5/meta').then(setM).catch(() => setM({ error: true, criteria: [], outputs: [], layouts: {}, eduModes: [], eduKinds: [], sites: [] })); }, []); return m; };
const crit = (meta, k) => meta?.criteria?.find((c) => c.k === k)?.label || k;
async function getFile(url, name, setErr) { try { download(await api.blob('GET', url), name); } catch (e) { setErr(e.message); } }

// ───────── 우수 개선사례 목록·후보 ─────────
export function BestPage() {
  const meta = useMeta(); const [tab, setTab] = useState(qs().get('tab') || 'list'); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [list, setList] = useState(null); const [state, setState] = useState(''); const [site, setSite] = useState('');
  const [cand, setCand] = useState(null); const [sel, setSel] = useState([]); const [ai, setAi] = useState(null); const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false);
  const loadList = () => { setList(null); api.get(`/api/imp5/best?${new URLSearchParams({ ...(state ? { state } : {}), ...(site ? { site } : {}) })}`).then(setList).catch((e) => { setErr(e.message); setList({ items: [], counts: {} }); }); };
  const loadCand = () => { setCand(null); api.get(`/api/imp5/candidates${site ? `?site=${site}` : ''}`).then(setCand).catch((e) => { setErr(e.message); setCand({ items: [] }); }); };
  useEffect(() => { if (tab === 'list') loadList(); else loadCand(); }, [tab, state, site]);
  const register = async (c, source) => {
    setErr(''); setBusy(true);
    try {
      const aiPick = ai?.picks?.find((p) => p.improveId === c.improveId);
      const criteria = [...new Set([...(c.criteria || []), ...(aiPick?.criteria || [])])];
      const recommend = [...c.reasons, ...(aiPick ? aiPick.criteria.map((k) => ({ k, why: `AI 추천 초안: ${aiPick.reason}` })) : [])];
      const r = await api.post('/api/imp5/best', { improveId: c.improveId, criteria, source, recommend }); navigate(`/inspect/best/${r.item.id}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const runAi = async () => { setErr(''); setBusy(true); try { setAi(await api.post('/api/imp5/candidates/ai', { ids: sel, consent: true })); setMsg('AI 추천 초안을 받았습니다. 선정은 담당자가 합니다.'); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <div className="page imp5" data-testid="best-page">
      <PageHead crumb={CRUMB} title="우수 개선사례" desc="승인 완료된 개선 중 우수사례 후보를 고르고, 담당자 검토·승인 후 사례집·카드뉴스·교육자료로 씁니다." />
      <div className="notice" role="note">{meta?.notice}</div>
      <Err e={err} /><Ok m={msg} />
      <div className="tabs" role="tablist" aria-label="우수사례 화면">
        {[['list', '우수사례 목록'], ['cand', '후보 찾기(추천)']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)} data-testid={`best-tab-${k}`}>{l}</button>)}
      </div>
      <div className="toolbar">
        <select className="input sm" value={site} onChange={(e) => setSite(e.target.value)} aria-label="사업장" data-testid="best-site"><option value="">전체 사업장</option>{(meta?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        {tab === 'list' && <select className="input sm" value={state} onChange={(e) => setState(e.target.value)} aria-label="상태" data-testid="best-state"><option value="">전체 상태</option>{(meta?.states || []).map((s) => <option key={s} value={s}>{s} ({list?.counts?.[s] ?? 0})</option>)}</select>}
        <Link className="btn sm ghost" to="/inspect/outputs?kind=bestbook">우수사례집 만들기</Link>
      </div>
      {tab === 'list' && (!list ? <Spinner /> : !list.items.length ? <Empty><b>등록된 우수사례가 없습니다</b><div className="muted small">'후보 찾기'에서 승인 완료된 개선을 골라 등록하세요.</div></Empty> : (
        <div className="table-wrap"><table className="tbl" data-testid="best-list"><thead><tr><th>사진</th><th>사례명</th><th>사업장</th><th>발굴기준</th><th style={{ minWidth: 110 }}>상태</th><th>사내 공유</th><th>수정</th></tr></thead><tbody>
          {list.items.map((b) => <tr key={b.id}>
            <td><div className="imp5-pair"><Thumb url={b.thumbBefore} alt="개선 전" /><Thumb url={b.thumbAfter} alt="개선 후" /></div></td>
            <td><Link to={`/inspect/best/${b.id}`}>{b.title}</Link>{b.demo && <Badge cls="demo">DEMO</Badge>}{!b.own && <div className="muted small">공유받은 사례(조회 전용)</div>}</td>
            <td>{b.siteName || '-'}</td><td className="small">{b.criteria.map((k) => crit(meta, k)).join(', ') || '-'}</td>
            <td><Badge cls={STATE_CLS[b.state]}>{b.state}</Badge></td><td><Badge cls={SHARE_CLS[b.share.state]}>{b.share.label.split('(')[0]}</Badge></td><td className="small">{fmtDateTime(b.updatedAt)}</td>
          </tr>)}
        </tbody></table></div>))}
      {tab === 'cand' && (!cand ? <Spinner /> : (<>
        <p className="muted small">{cand.notice} 대상: 승인 완료된 개선 중 아직 우수사례로 등록하지 않은 {cand.total ?? 0}건.</p>
        {meta?.canAi && <div className="card imp5-ai" data-testid="best-ai">
          <b>AI 추천(선택)</b> <span className="muted small">고른 후보의 위험 분류·지적사항·개선내용 글만 보냅니다(사업장명·사진·이름 제외). 기준 키 외의 답과 숫자 효과는 서버가 버립니다.</span>
          {!meta.aiEnabled ? <div className="muted small mt-8">AI 사용이 꺼져 있습니다(관리자 설정). 프로그램 추천만 사용할 수 있습니다.</div> : <div className="mt-8">
            <label className="small"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="best-ai-consent" /> 외부 AI 전송에 동의합니다</label>{' '}
            <button className="btn sm" disabled={!consent || !sel.length || busy} onClick={runAi} data-testid="best-ai-run">선택 {sel.length}건 AI 추천 받기</button>
            {ai && <span className="small"> · {ai.source} {ai.picks.length}건</span>}
          </div>}
        </div>}
        {!cand.items.length ? <Empty><b>우수사례 후보가 없습니다</b><div className="muted small">승인 완료된 개선 검토가 있어야 후보가 됩니다. 기록이 없다고 개선이 없다는 뜻은 아닙니다.</div></Empty> : (
          <div className="table-wrap"><table className="tbl" data-testid="best-cand"><thead><tr><th><span className="imp5-sr">선택</span></th><th>사진</th><th>지적사항·개선내용</th><th>사업장</th><th style={{ minWidth: 220 }}>추천 사유</th><th>등록</th></tr></thead><tbody>
            {cand.items.map((c) => { const p = ai?.picks?.find((x) => x.improveId === c.improveId); return <tr key={c.improveId}>
              <td><input type="checkbox" aria-label={`${c.title} 선택`} checked={sel.includes(c.improveId)} onChange={(e) => setSel(e.target.checked ? [...sel, c.improveId].slice(0, 15) : sel.filter((x) => x !== c.improveId))} /></td>
              <td><Thumb url={c.thumb} alt="개선 전" /></td>
              <td><b>{c.title}</b><div className="small muted">{c.category}{c.improveKind ? ` · ${c.improveKind}` : ''}</div><div className="small">{c.work || '개선내용 미입력'}</div></td>
              <td className="small">{c.siteName || '-'}<div className="muted">승인 {c.approvedAt}</div></td>
              <td className="small">{c.reasons.length ? <ul className="plain">{c.reasons.map((r, i) => <li key={i}><Badge cls="outline">{crit(meta, r.k)}</Badge> {r.why}</li>)}</ul> : <span className="muted">규칙에 맞는 사유 없음</span>}
                {p && <div className="mt-8"><Badge cls="ai">AI 초안</Badge> {p.criteria.map((k) => crit(meta, k)).join(', ')} — {p.reason}</div>}</td>
              <td>{meta?.canEdit ? <button className="btn sm" disabled={busy} onClick={() => register(c, p ? 'ai' : c.reasons.length ? 'program' : 'user')} data-testid={`best-register-${c.improveId}`}>후보로 등록</button> : <span className="muted small">조회 전용</span>}</td>
            </tr>; })}
          </tbody></table></div>)}
      </>))}
    </div>
  );
}

// ───────── 우수사례 상세 ─────────
export function BestDetailPage({ id }) {
  const meta = useMeta(); const [b, setB] = useState(null); const [f, setF] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [opinion, setOpinion] = useState(''); const [reason, setReason] = useState(''); const [applySite, setApplySite] = useState(''); const [applyNote, setApplyNote] = useState('');
  const pick = (x) => ({ ...Object.fromEntries((meta?.fields || []).map(([k]) => [k, x[k] || ''])), criteria: x.criteria || [], metrics: Object.fromEntries((meta?.metrics || []).map(([k]) => [k, { value: x.metrics?.[k]?.value ?? '', basis: x.metrics?.[k]?.basis || '' }])) });
  const load = () => api.get(`/api/imp5/best/${id}`).then((r) => { setB(r.item); }).catch((e) => { setErr(e.message); setB({ error: true }); });
  useEffect(() => { load(); }, [id]);
  useEffect(() => { if (b && !b.error && meta) setF(pick(b)); }, [b, meta]);
  const act = async (fn, done) => { setErr(''); setMsg(''); setBusy(true); try { const r = await fn(); if (r?.item) setB(r.item); setMsg(done); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  if (!b || !meta) return <Spinner />;
  if (b.error) return <div className="page"><Err e={err || '우수사례를 찾을 수 없습니다.'} /><Link to="/inspect/best">목록으로</Link></div>;
  const approved = b.state === '우수사례 승인'; const editable = b.canEdit && ['작성 중', '반려', '우수사례 승인'].includes(b.state) && (!approved || meta.canApprove);
  const save = () => act(() => api.put(`/api/imp5/best/${id}`, { ...f, ...(approved ? { reason } : {}) }), '저장했습니다. (저장은 AI 학습이 아닙니다)');
  const out = (kind, fmt) => getFile(`/api/imp5/outputs/${kind}?ids=${id}&format=${fmt}`, `${b.title}_${kind}.${fmt === 'jpg' ? 'zip' : fmt}`, setErr);
  return (
    <div className="page imp5" data-testid="best-detail">
      <PageHead crumb={CRUMB} title={b.title} desc={`${b.siteName || '사업장 미지정'} · ${[b.area, b.process, b.equipment].filter(Boolean).join(' / ') || '-'} · 점검일 ${b.insDate || '-'}`} />
      <div className="toolbar"><Link className="btn sm ghost" to="/inspect/best">← 목록</Link><Badge cls={STATE_CLS[b.state]}>{b.state}</Badge><Badge cls={SHARE_CLS[b.share.state]}>{b.share.label}</Badge>
        {b.improveApproved ? <Badge cls="green">원래 개선 승인 완료</Badge> : <Badge cls="red">원래 개선 승인 취소·변경됨({b.improveState})</Badge>}<Link className="btn sm ghost" to={`/inspect/improve/${b.improveId}`}>원래 개선 검토</Link></div>
      <Err e={err} /><Ok m={msg} />
      <div className="imp5-photos"><figure><figcaption>개선 전</figcaption><Big url={b.thumbBefore} alt="개선 전 사진" /></figure><figure><figcaption>개선 후</figcaption><Big url={b.thumbAfter} alt="개선 후 사진" /></figure></div>
      <div className="imp5-grid">
        <section className="card" aria-label="우수사례 내용">
          <h3>우수사례 구성</h3>
          {f && <form onSubmit={(e) => { e.preventDefault(); save(); }}>
            {meta.fields.map(([k, l, max]) => <label key={k} className="field"><span>{l}</span>{k === 'title' ? <input className="input" value={f[k]} maxLength={max} disabled={!editable} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`best-f-${k}`} /> : <textarea className="input" rows={k === 'work' || k === 'problem' ? 3 : 2} maxLength={max} value={f[k]} disabled={!editable} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`best-f-${k}`} />}</label>)}
            <fieldset className="field"><legend>발굴기준(담당자 선택)</legend><div className="imp5-checks">{meta.criteria.map((c) => <label key={c.k} className="small"><input type="checkbox" disabled={!editable} checked={f.criteria.includes(c.k)} onChange={(e) => setF({ ...f, criteria: e.target.checked ? [...f.criteria, c.k] : f.criteria.filter((x) => x !== c.k) })} data-testid={`best-c-${c.k}`} /> {c.label}</label>)}</div>
              {b.recommend.length > 0 && <div className="small muted mt-8">추천 사유(참고): {b.recommend.map((r) => `${crit(meta, r.k)} — ${r.why}`).join(' / ')}</div>}</fieldset>
            <fieldset className="field"><legend>수치 효과(확인 근거가 있을 때만)</legend>
              {meta.metrics.map(([k, l]) => <div key={k} className="imp5-metric"><span className="small">{l}</span><input className="input sm" aria-label={`${l} 값`} value={f.metrics[k].value} disabled={!editable} onChange={(e) => setF({ ...f, metrics: { ...f.metrics, [k]: { ...f.metrics[k], value: e.target.value } } })} data-testid={`best-m-${k}`} /><input className="input sm" aria-label={`${l} 근거`} placeholder="근거(자료명·확인 방법)" value={f.metrics[k].basis} disabled={!editable} onChange={(e) => setF({ ...f, metrics: { ...f.metrics, [k]: { ...f.metrics[k], basis: e.target.value } } })} data-testid={`best-mb-${k}`} /></div>)}
              <div className="small muted">근거 없이 값만 넣으면 저장되지 않습니다. 추정 비용은 적지 마세요.</div></fieldset>
            {approved && editable && <label className="field"><span>수정 사유(승인 후 수정 — 승인 당시 기록은 보존)</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="best-reason" /></label>}
            {editable && <button className="btn" disabled={busy} data-testid="best-save">저장</button>}
            {!editable && <p className="muted small">{b.canEdit ? `'${b.state}' 상태에서는 수정할 수 없습니다.` : '조회 전용입니다.'}</p>}
          </form>}
        </section>
        <section className="card" aria-label="검토·승인">
          <h3>검토·승인</h3>
          <div className="toolbar">
            {b.canEdit && b.state !== '우수사례 승인' && (meta.states || []).filter((s) => ({ '작성 중': ['검토 요청', '보관'], '검토 요청': ['작성 중'], 반려: ['작성 중', '보관'], 보관: ['작성 중'] }[b.state] || []).includes(s)).map((s) => <button key={s} className="btn sm" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/state`, { to: s }), `'${s}'(으)로 바꿨습니다.`)} data-testid={`best-to-${s}`}>{s === '검토 요청' ? '검토 요청' : `${s}(으)로`}</button>)}
            {approved && b.canApprove && <button className="btn sm ghost" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/state`, { to: '보관' }), '보관했습니다.')}>보관</button>}
          </div>
          {b.canApprove && b.state === '검토 요청' && <div className="mt-8"><label className="field"><span>검토 의견(반려 시 필수)</span><textarea className="input" rows={2} value={opinion} onChange={(e) => setOpinion(e.target.value)} data-testid="best-opinion" /></label>
            <button className="btn sm" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/approve`, { opinion }), '우수사례로 승인했습니다.')} data-testid="best-approve">우수사례 승인</button>{' '}
            <button className="btn sm ghost" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/reject`, { opinion }), '반려했습니다.')} data-testid="best-reject">반려</button></div>}
          {b.approval && <p className="small">승인: {fmtDateTime(b.approval.at)} {b.approval.byName}{b.approval.opinion ? ` — ${b.approval.opinion}` : ''}</p>}
          {b.firstApproval && b.revisions.length > 0 && <p className="small muted">최초 승인: {fmtDateTime(b.firstApproval.at)} {b.firstApproval.byName}</p>}
          <h4>사내 공유(관리자 별도 승인 · 외부 공유 없음)</h4>
          <div className="toolbar">
            {approved && b.canEdit && ['none', 'rejected'].includes(b.share.state) && <button className="btn sm" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/share`, { action: 'request' }), '사내 공유 승인을 요청했습니다.')} data-testid="best-share-request">사내 공유 요청</button>}
            {b.canShare && b.share.state === 'requested' && <><button className="btn sm" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/share`, { action: 'approve' }), '사내 공유를 승인했습니다.')} data-testid="best-share-approve">공유 승인</button><button className="btn sm ghost" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/share`, { action: 'reject' }), '공유를 반려했습니다.')}>공유 반려</button></>}
            {b.canShare && b.share.state === 'company' && <button className="btn sm ghost" disabled={busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/share`, { action: 'cancel' }), '사내 공유를 끝냈습니다.')}>공유 끝내기</button>}
            {!approved && <span className="muted small">승인된 우수사례만 공유할 수 있습니다.</span>}
          </div>
          <h4>다른 사업장 적용 검토</h4>
          {approved && b.canEdit !== false && <div className="toolbar"><select className="input sm" value={applySite} onChange={(e) => setApplySite(e.target.value)} aria-label="적용할 사업장" data-testid="best-apply-site"><option value="">사업장 선택</option>{(meta.sites || []).filter((s) => s.id !== b.site).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <input className="input sm" placeholder="요청 메모" value={applyNote} onChange={(e) => setApplyNote(e.target.value)} aria-label="적용 요청 메모" />
            <button className="btn sm" disabled={!applySite || busy} onClick={() => act(() => api.post(`/api/imp5/best/${id}/apply`, { site: Number(applySite), note: applyNote }), '적용 검토를 요청했습니다(본사 담당자 승인 후 업무 생성).')} data-testid="best-apply">적용 검토 요청</button></div>}
          {b.applyReqs.length ? <ul className="plain small">{b.applyReqs.map((x) => <li key={x.id}>{x.siteName} — <Badge cls={x.state === '승인 대기' ? 'blue' : x.state === '반려' ? 'orange' : 'green'}>{x.state}</Badge> {x.byName} {String(x.at).slice(0, 10)}{x.taskId ? <> · <Link to={`/tasks/${x.taskId}`}>업무</Link></> : null}
            {x.state === '승인 대기' && meta.canApprove && <> <button className="btn xs" onClick={() => act(() => api.post(`/api/imp5/best/${id}/apply/${x.id}`, { action: 'approve' }), '승인했습니다. 대상 사업장에 업무를 만들었습니다.')} data-testid={`best-apply-ok-${x.id}`}>승인(업무 생성)</button> <button className="btn xs ghost" onClick={() => act(() => api.post(`/api/imp5/best/${id}/apply/${x.id}`, { action: 'reject' }), '반려했습니다.')}>반려</button></>}</li>)}</ul> : <p className="muted small">적용 요청 없음</p>}
          <h4>결과물</h4>
          {approved ? <div className="toolbar imp5-outs">
            <button className="btn sm ghost" onClick={() => out('best1', 'pdf')} data-testid="best-out-best1">1페이지 우수사례 PDF</button>
            <button className="btn sm ghost" onClick={() => out('card', 'pptx')}>카드뉴스 PPTX</button>
            <button className="btn sm ghost" onClick={() => out('bestexec', 'pptx')}>경영진 보고 PPTX</button>
            <button className="btn sm ghost" onClick={() => out('apply', 'pdf')}>적용 검토자료 PDF</button>
            <Link className="btn sm ghost" to={`/inspect/edu?best=${id}`}>교육자료 만들기</Link>
          </div> : <p className="muted small">우수사례 승인 후 결과물을 만들 수 있습니다.</p>}
          <h4>이력</h4>
          <ul className="plain small imp5-hist">{b.history.slice().reverse().map((h, i) => <li key={i}>{fmtDateTime(h.at)} {h.byName} — {h.act}</li>)}</ul>
          {b.revisions.length > 0 && <><h4>승인 후 수정 기록</h4><ul className="plain small">{b.revisions.map((r, i) => <li key={i}>{fmtDateTime(r.at)} {r.byName} — {r.reason} ({r.fields.join(', ')})</li>)}</ul></>}
        </section>
      </div>
    </div>
  );
}
function Big({ url, alt }) { const src = useAuthImage(url); return src ? <img src={src} alt={alt} className="imp5-big" /> : <div className="imp5-big ph">사진 없음 또는 개인정보 확인 전</div>; }

// ───────── 결과물 제작 ─────────
const SRC_HELP = { improve: '개선 검토를 고릅니다(최대 30건).', best: '우수사례를 고릅니다(비우면 승인된 우수사례 전체).', bestmonth: '월을 고릅니다(그 달에 승인된 우수사례).', period: '기간·사업장을 고릅니다.', month: '월을 고릅니다.', quarter: '분기를 고릅니다.' };
export function OutputsPage() {
  const meta = useMeta(); const q0 = qs(); const [kind, setKind] = useState(q0.get('kind') || 'sheet'); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const today = meta?.today || ''; const [p, setP] = useState({ site: '', month: '', quarter: '', from: '', to: '', layout: '', per: '1', marks: '1', mask: '' });
  const [imps, setImps] = useState(null); const [bests, setBests] = useState(null); const [sel, setSel] = useState((q0.get('ids') || '').split(',').filter(Boolean)); const [pv, setPv] = useState(null);
  const o = meta?.outputs?.find((x) => x.k === kind);
  useEffect(() => { if (!o) return; setPv(null); if (o.src === 'improve' && !imps) api.get('/api/improve').then((r) => setImps(r.items)).catch(() => setImps([])); if (o.src === 'best' && !bests) api.get('/api/imp5/best?state=우수사례 승인').then((r) => setBests(r.items)).catch(() => setBests([])); }, [kind, o]);
  const params = () => { const x = new URLSearchParams(); if (sel.length && ['improve', 'best'].includes(o.src)) x.set('ids', sel.join(',')); for (const k of ['site', 'month', 'quarter', 'from', 'to', 'layout']) if (p[k]) x.set(k, p[k]); if (o.layout || o.src === 'improve' || o.src === 'best') { x.set('per', p.per); x.set('marks', p.marks); } if (p.mask) x.set('mask', p.mask); return x; };
  const preview = async () => { setErr(''); setBusy('preview'); try { setPv(await api.get(`/api/imp5/outputs/${kind}/preview?${params()}`)); } catch (e) { setErr(e.message); setPv(null); } finally { setBusy(''); } };
  const make = async (fmt) => { setErr(''); setBusy(fmt); const x = params(); x.set('format', fmt); await getFile(`/api/imp5/outputs/${kind}?${x}`, `${o.label}_${today}.${['jpg', 'zip'].includes(fmt) ? 'zip' : fmt}`, setErr); setBusy(''); };
  if (!meta) return <Spinner />;
  const pickList = o?.src === 'improve' ? (imps || []).map((x) => ({ id: x.id, title: x.title, sub: `${x.siteName || '-'} · ${x.state}${x.overdue ? '(기한 초과)' : ''}`, ok: x.state === '승인 완료' })) : o?.src === 'best' ? (bests || []).map((x) => ({ id: x.id, title: x.title, sub: x.siteName || '-', ok: true })) : [];
  return (
    <div className="page imp5" data-testid="outputs-page">
      <PageHead crumb={CRUMB} title="개선 결과물 제작" desc="개선 전후 사진대지·결과보고서·관리대장 등 12종과 우수사례 결과물을 PDF·PPTX·Excel·인쇄용 HTML·비교 이미지·ZIP으로 만듭니다." />
      <div className="notice" role="note">{meta.outputNotice}</div>
      <Err e={err} />
      <div className="imp5-grid">
        <section className="card" aria-label="결과물 종류">
          <h3>결과물 종류</h3>
          <div className="imp5-kinds" role="radiogroup" aria-label="결과물 종류">
            {meta.outputs.map((x) => <label key={x.k} className={`imp5-kind ${kind === x.k ? 'on' : ''}`}><input type="radio" name="kind" value={x.k} checked={kind === x.k} onChange={() => { setKind(x.k); setSel([]); }} data-testid={`out-kind-${x.k}`} /> {x.no ? `${x.no}. ` : '우수사례 · '}{x.label}</label>)}
          </div>
        </section>
        {o && <section className="card" aria-label="만들기 설정">
          <h3>{o.label}</h3><p className="muted small">{SRC_HELP[o.src]}</p>
          {['improve', 'best'].includes(o.src) && <div className="imp5-pick" data-testid="out-pick">{!(o.src === 'improve' ? imps : bests) ? <Spinner /> : !pickList.length ? <p className="muted small">고를 수 있는 자료가 없습니다.</p> : pickList.map((x) => <label key={x.id} className="small"><input type="checkbox" checked={sel.includes(x.id)} onChange={(e) => setSel(e.target.checked ? [...sel, x.id].slice(0, 30) : sel.filter((y) => y !== x.id))} /> {x.title} <span className="muted">{x.sub}</span>{!x.ok && <Badge cls="orange">승인 전</Badge>}</label>)}</div>}
          <div className="imp5-form">
            {!['improve'].includes(o.src) && <label className="field"><span>사업장</span><select className="input sm" value={p.site} onChange={(e) => setP({ ...p, site: e.target.value })} data-testid="out-site"><option value="">전체(볼 수 있는 곳)</option>{meta.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            {['month', 'bestmonth'].includes(o.src) && <label className="field"><span>월</span><input type="month" className="input sm" value={p.month} max={today.slice(0, 7)} onChange={(e) => setP({ ...p, month: e.target.value })} data-testid="out-month" /></label>}
            {o.src === 'quarter' && <label className="field"><span>분기</span><select className="input sm" value={p.quarter} onChange={(e) => setP({ ...p, quarter: e.target.value })} data-testid="out-quarter"><option value="">이번 분기</option>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const y = Number(today.slice(0, 4)); const n = Math.ceil(Number(today.slice(5, 7)) / 3) - i; const yy = y + Math.floor((n - 1) / 4); const qq = ((n - 1) % 4 + 4) % 4 + 1; return `${yy}-Q${qq}`; }).map((v) => <option key={v} value={v}>{v.replace('-Q', '년 ')}분기</option>)}</select></label>}
            {o.src === 'period' && <><label className="field"><span>시작일</span><input type="date" className="input sm" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} data-testid="out-from" /></label><label className="field"><span>종료일</span><input type="date" className="input sm" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} data-testid="out-to" /></label></>}
            <label className="field"><span>용지·화면</span><select className="input sm" value={p.layout} onChange={(e) => setP({ ...p, layout: e.target.value })} data-testid="out-layout"><option value="">기본</option>{Object.entries(meta.layouts).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
            {(o.layout || o.k === 'bestmonthly') && <label className="field"><span>페이지당 사례</span><select className="input sm" value={p.per} onChange={(e) => setP({ ...p, per: e.target.value })} data-testid="out-per">{meta.perPage.map((n) => <option key={n} value={n}>{n}건</option>)}</select></label>}
            {['improve', 'best', 'bestmonth'].includes(o.src) && <label className="small"><input type="checkbox" checked={p.marks === '1'} onChange={(e) => setP({ ...p, marks: e.target.checked ? '1' : '0' })} data-testid="out-marks" /> 위험부위·개선부위 표시</label>}
            {!o.masked && <label className="small"><input type="checkbox" checked={p.mask === '1'} onChange={(e) => setP({ ...p, mask: e.target.checked ? '1' : '' })} data-testid="out-mask" /> 사업장명·이름 가리기(개인정보 확인된 사진만)</label>}
            {o.masked && <p className="small muted">사내 게시용: 사업장명·이름을 가리고 개인정보 확인된 사진만 넣습니다.</p>}
          </div>
          <div className="toolbar mt-8">
            <button className="btn sm ghost" disabled={!!busy} onClick={preview} data-testid="out-preview">{busy === 'preview' ? '확인 중…' : '구성 미리보기'}</button>
            {o.formats.map((fmt) => <button key={fmt} className="btn sm" disabled={!!busy || (['improve'].includes(o.src) && !sel.length)} onClick={() => make(fmt)} data-testid={`out-make-${fmt}`}>{busy === fmt ? '만드는 중…' : meta.formatLabel[fmt]}</button>)}
          </div>
          {pv && <div className="imp5-pv" data-testid="out-pv"><b>{pv.title}</b> <span className="muted small">{pv.subtitle} · {meta.layouts[pv.layout]?.label || '정사각형'}</span>
            <ul className="plain small">{pv.sections.map((s, i) => <li key={i}>{({ lines: '글', kpis: '핵심 수치', table: '표', cases: '사진 사례', slide: '화면' })[s.t]} — {s.h || '(제목 없음)'} · {s.t === 'cases' ? `${s.rows}건` : s.t === 'kpis' ? `${s.rows}항목` : s.t === 'table' ? `${s.rows}행` : `${s.rows}줄`}
              {s.items && <span> · {s.items.map((k) => `${k.label} ${k.value}`).join(' / ')}</span>}
              {s.cases && s.cases.some((c) => !c.before || !c.after) && <span className="warn"> · 사진 빠짐: {s.cases.filter((c) => !c.before || !c.after).map((c) => `${c.title}(${[!c.before && (c.beforeNote || '개선 전 없음'), !c.after && (c.afterNote || '개선 후 없음')].filter(Boolean).join(', ')})`).join(' / ')}</span>}</li>)}</ul></div>}
        </section>}
      </div>
    </div>
  );
}

// ───────── 교육자료 ─────────
export function EduPage() {
  const meta = useMeta(); const q0 = qs(); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const [kind, setKind] = useState('regular'); const [modes, setModes] = useState(['find', 'discuss', 'compare', 'extra', 'quiz']); const [mask, setMask] = useState(true);
  const [imps, setImps] = useState(null); const [bests, setBests] = useState(null); const [selI, setSelI] = useState([]); const [selB, setSelB] = useState((q0.get('best') || '').split(',').filter(Boolean)); const [pv, setPv] = useState(null);
  useEffect(() => { api.get('/api/improve?state=승인 완료').then((r) => setImps(r.items)).catch(() => setImps([])); api.get('/api/imp5/best?state=우수사례 승인').then((r) => setBests(r.items)).catch(() => setBests([])); }, []);
  const params = () => new URLSearchParams({ kind, modes: modes.join(','), ...(selI.length ? { ids: selI.join(',') } : {}), ...(selB.length ? { best: selB.join(',') } : {}), mask: mask ? '1' : '0' });
  const preview = async () => { setErr(''); setBusy('pv'); try { setPv(await api.get(`/api/imp5/edu/preview?${params()}`)); } catch (e) { setErr(e.message); setPv(null); } finally { setBusy(''); } };
  const make = async (fmt) => { setBusy(fmt); setErr(''); const x = params(); x.set('format', fmt); await getFile(`/api/imp5/edu?${x}`, `${meta.eduKinds.find((k) => k.k === kind)?.label}_${meta.today}.${fmt}`, setErr); setBusy(''); };
  if (!meta) return <Spinner />;
  const K = meta.eduKinds.find((k) => k.k === kind); const none = !selI.length && !selB.length;
  return (
    <div className="page imp5" data-testid="edu-page">
      <PageHead crumb={CRUMB} title="개선사례 교육자료" desc="실제 개선 전후 사진으로 근로자 참여형 교육자료(PPT·TBM·카드뉴스·포스터·웹툰 원고·평가문제·강사용 자료)를 만듭니다." />
      <div className="notice" role="note"><ul className="plain">{meta.eduNotice.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
      <Err e={err} />
      <div className="imp5-grid">
        <section className="card" aria-label="교육 사례 선택">
          <h3>사례 고르기(최대 10건)</h3>
          <p className="muted small">승인 완료된 개선과 승인된 우수사례만 쓸 수 있습니다. 개인정보 확인 전 사진은 빠집니다.</p>
          <h4>우수 개선사례</h4>
          <div className="imp5-pick" data-testid="edu-pick-best">{!bests ? <Spinner /> : !bests.length ? <p className="muted small">승인된 우수사례가 없습니다.</p> : bests.map((b) => <label key={b.id} className="small"><input type="checkbox" checked={selB.includes(b.id)} onChange={(e) => setSelB(e.target.checked ? [...selB, b.id].slice(0, 10) : selB.filter((x) => x !== b.id))} /> {b.title} <span className="muted">{b.siteName}</span></label>)}</div>
          <h4>승인 완료된 개선</h4>
          <div className="imp5-pick" data-testid="edu-pick-imp">{!imps ? <Spinner /> : !imps.length ? <p className="muted small">승인 완료된 개선이 없습니다.</p> : imps.map((x) => <label key={x.id} className="small"><input type="checkbox" checked={selI.includes(x.id)} onChange={(e) => setSelI(e.target.checked ? [...selI, x.id].slice(0, 10) : selI.filter((y) => y !== x.id))} /> {x.title} <span className="muted">{x.siteName}</span></label>)}</div>
        </section>
        <section className="card" aria-label="교육자료 설정">
          <h3>교육자료 종류</h3>
          <select className="input" value={kind} onChange={(e) => { setKind(e.target.value); setPv(null); }} aria-label="교육자료 종류" data-testid="edu-kind">{meta.eduKinds.map((k) => <option key={k.k} value={k.k}>{k.label}</option>)}</select>
          <fieldset className="field mt-8"><legend>교육모드</legend><div className="imp5-checks">{meta.eduModes.map((m) => <label key={m.k} className="small"><input type="checkbox" checked={modes.includes(m.k)} onChange={(e) => setModes(e.target.checked ? [...modes, m.k] : modes.filter((x) => x !== m.k))} data-testid={`edu-mode-${m.k}`} /> {m.label}</label>)}</div></fieldset>
          {meta.canApprove ? <label className="small"><input type="checkbox" checked={mask} onChange={(e) => setMask(e.target.checked)} data-testid="edu-mask" /> 사업장명·이름 가리기(기본)</label> : <p className="small muted">사업장명·이름은 가려서 만듭니다.</p>}
          <div className="toolbar mt-8">
            <button className="btn sm ghost" disabled={none || !!busy} onClick={preview} data-testid="edu-preview">{busy === 'pv' ? '확인 중…' : '흐름 미리보기'}</button>
            {K.formats.map((f) => <button key={f} className="btn sm" disabled={none || !!busy} onClick={() => make(f)} data-testid={`edu-make-${f}`}>{busy === f ? '만드는 중…' : (meta.formatLabel[f] || f.toUpperCase())}</button>)}
          </div>
          {none && <p className="muted small">사례를 하나 이상 고르세요.</p>}
          {pv && <div className="imp5-pv" data-testid="edu-pv"><b>{pv.title}</b> <span className="muted small">{pv.subtitle}</span>
            {pv.cases.some((c) => !c.before || !c.after) && <div className="notice warn small">사진 빠짐: {pv.cases.filter((c) => !c.before || !c.after).map((c) => `${c.title}(${[c.beforeNote || (!c.before && '개선 전 없음'), c.afterNote || (!c.after && '개선 후 없음')].filter(Boolean).join(', ')})`).join(' / ')}</div>}
            <ol className="small imp5-flow">{pv.sections.map((s, i) => <li key={i}><b>{s.title}</b>{s.photo === 'missing' && <Badge cls="orange">사진 없음</Badge>}{s.lines?.length > 0 && <div className="muted">{s.lines.slice(0, 3).join(' / ')}</div>}{s.note && <div className="imp5-note">강사 참고: {s.note}</div>}</li>)}</ol></div>}
        </section>
      </div>
    </div>
  );
}
