// 5-H 위험성평가 작업표: 방법별 입력·계산(입력값으로만)·사내 등급 기준·규칙 기반 검토·CSV 내려받기.
// 근로자 참여·서명·조치 완료는 담당자가 기록하며, 시스템·AI가 채우지 않는다.
// 5.5-H 평가 작업 유형 10종·상세 항목(작업명·단계·장소·설비·기인물·재해형태·판단근거·조치 후 확인·근로자 의견 확인)·
//   품질검토 12종(규칙 기반)·규칙 기반 대책 후보·AI 행 초안(확인 전 표시)·사내 기본 기준·편집 가능한 Excel/PPTX 내려받기.
import React, { useMemo, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { Badge, Modal } from '../components/ui.jsx';
import { RA_METHODS, RA_KINDS, GRADE3, CHECK, RA_DETAIL_KEYS, calcRow, parseBands, raContext, isGenericMeasure } from '@shared/raSheet.js';
import { reviewRa, measureCandidates } from '@shared/raReview.js';

const blank = () => ({ id: Math.random().toString(36).slice(2, 10), process: '', hazard: '', cause: '', current: '', freq: null, sev: null, grade3: '', check: '', measures: '', owner: '', dueAt: '', freqAfter: null, sevAfter: null, grade3After: '', doneAt: '' });
const num = (v) => (v === '' || v == null ? null : Number(v));
const sameDefaults = (a, d) => !d || (a.raMethod === d.method && String(a.freqMax || '') === String(d.freqMax || '') && String(a.sevMax || '') === String(d.sevMax || '') && String(a.bands || '').trim() === String(d.bands || '').trim());

export function RaSheetPanel({ rec }) {
  const store = useStore(); const d = rec.data;
  const defs = store.settings?.raDefaults || null; // 5.5-H 사내 기본 기준(관리자 설정)
  const [sheet, setSheet] = useState({ raKind: d.raKind || '', raMethod: d.raMethod || '빈도·강도법', freqMax: d.freqMax || '', sevMax: d.sevMax || '', bands: d.bands || '', participants: d.participants || '', evalDate: d.evalDate || '', shareMethod: d.shareMethod || '', refs: d.refs || '', evidence: d.evidence || '' });
  const [rows, setRows] = useState(() => (d.sheetRows?.length ? d.sheetRows : []));
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(() => (d.sheetRows || []).some((r) => RA_DETAIL_KEYS.some((k) => r[k])));
  const [ratio, setRatio] = useState('16:9'); const [aiOpen, setAiOpen] = useState(false); const [showCand, setShowCand] = useState(false);
  const s = { ...sheet, method: sheet.raMethod, title: d.title };
  const ctx = raContext(store.linked(rec.id), store.filesOf(rec.id).length); // 연결된 법령·지침·사고사례·첨부 수(검토 11·12번)
  const review = useMemo(() => reviewRa(s, rows, ctx), [sheet, rows, ctx.refs, ctx.files, ctx.incidents]); // eslint-disable-line react-hooks/exhaustive-deps
  const bands = parseBands(sheet.bands);
  const fs = s.method === '빈도·강도법' || s.method === '사용자 정의';
  const g3 = s.method === '3단계 판단법';
  const setRow = (i, k, v) => { setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setDirty(true); };
  const setS = (k, v) => { setSheet((x) => ({ ...x, [k]: v })); setDirty(true); };
  const save = async () => {
    setBusy(true);
    try { const r = await api.patch(`/api/records/${rec.id}`, { data: { ...sheet, freqMax: num(sheet.freqMax), sevMax: num(sheet.sevMax), sheetRows: rows } }); store.patchRecord(r.record); setRows(r.record.data.sheetRows || []); setDirty(false); store.toast('평가표를 저장했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const csv = () => {
    const head = ['번호', '공정·작업', '유해·위험요인', '원인', '현재 안전조치', ...(fs ? ['빈도', '강도', '위험성', '등급'] : g3 ? ['판단'] : ['점검 결과']), '감소대책', '담당자', '완료 예정일', ...(fs ? ['개선 후 빈도', '개선 후 강도', '개선 후 위험성', '개선 후 등급'] : g3 ? ['개선 후 판단'] : []), '조치 완료일'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const body = rows.map((r, i) => { const c = calcRow(r, s); return [i + 1, r.process, r.hazard, r.cause, r.current, ...(fs ? [r.freq, r.sev, c.risk, c.level] : g3 ? [r.grade3] : [r.check]), r.measures, r.owner, r.dueAt, ...(fs ? [r.freqAfter, r.sevAfter, c.riskAfter, c.levelAfter] : g3 ? [r.grade3After] : []), r.doneAt].map(q).join(','); });
    download(new Blob(['\ufeff' + [head.map(q).join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${rec.code}_위험성평가표.csv`);
  };
  const exportFile = async (format) => {
    if (dirty) store.toast('저장하지 않은 변경은 파일에 들어가지 않습니다. 먼저 평가표를 저장하세요.');
    try { download(await api.blob('GET', `/api/ra/${rec.id}/export?format=${format}${format === 'pptx' ? `&ratio=${encodeURIComponent(ratio)}` : ''}`), `${rec.code}_위험성평가표.${format}`); }
    catch (e) { store.toast(e.message, 'error'); }
  };
  const loadDefaults = () => { setSheet((x) => ({ ...x, raMethod: defs.method || x.raMethod, freqMax: defs.freqMax || '', sevMax: defs.sevMax || '', bands: defs.bands || '' })); setDirty(true); store.toast('사내 기본 기준을 불러왔습니다. 평가표를 저장해야 반영됩니다.'); };
  const saveDefaults = async () => {
    try { await api.put('/api/settings', { raDefaults: { method: sheet.raMethod, freqMax: num(sheet.freqMax), sevMax: num(sheet.sevMax), bands: sheet.bands } }); await store.reload(); store.toast('사내 기본 기준으로 저장했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); }
  };
  const addCand = (i, text) => { const cur = String(rows[i].measures || '').trim(); setRow(i, 'measures', cur && !isGenericMeasure(cur) ? `${cur}, ${text}` : text); };
  const ro = !store.canEdit;
  const inp = (i, k, type = 'text', w = 120) => <input className="input sm" style={{ width: w }} type={type} disabled={ro} aria-label={k} value={rows[i][k] ?? ''} onChange={(e) => setRow(i, k, type === 'number' ? num(e.target.value) : e.target.value)} />;
  const sel = (i, k, opts) => <select className="input sm" disabled={ro} aria-label={k} value={rows[i][k] || ''} onChange={(e) => setRow(i, k, e.target.value)}><option value="">-</option>{opts.map((o) => <option key={o}>{o}</option>)}</select>;
  const candRows = rows.map((r, i) => ({ i, r, cands: (!String(r.measures || '').trim() || isGenericMeasure(r.measures)) && r.hazard ? measureCandidates(r, sheet.raKind) : [] })).filter((x) => x.cands.length).slice(0, 12);
  return <div className="card card-b mb-12" data-testid="ra-sheet">
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><b>위험성평가 작업표</b>
      <label className="small">평가 작업 유형 <select className="input sm" disabled={ro} value={sheet.raKind} onChange={(e) => setS('raKind', e.target.value)}><option value="">-</option>{RA_KINDS.map((m) => <option key={m}>{m}</option>)}</select></label>
      <label className="small">방법 <select className="input sm" disabled={ro} value={sheet.raMethod} onChange={(e) => setS('raMethod', e.target.value)}>{RA_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
      {fs && <><label className="small">빈도 최대 <input className="input sm" style={{ width: 56 }} type="number" min={2} max={10} disabled={ro} value={sheet.freqMax} onChange={(e) => setS('freqMax', e.target.value)} /></label>
        <label className="small">강도 최대 <input className="input sm" style={{ width: 56 }} type="number" min={2} max={10} disabled={ro} value={sheet.sevMax} onChange={(e) => setS('sevMax', e.target.value)} /></label>
        <label className="small" style={{ flex: 1, minWidth: 240 }}>사내 등급 기준 <input className="input sm" style={{ width: '100%' }} placeholder="예: 1-4:허용 가능, 5-9:개선 필요, 10-20:즉시 개선" disabled={ro} value={sheet.bands} onChange={(e) => setS('bands', e.target.value)} /></label></>}
      <label className="small">평가일 <input className="input sm" type="date" disabled={ro} value={sheet.evalDate} onChange={(e) => setS('evalDate', e.target.value)} /></label>
    </div>
    <div className="row mt-4" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {defs ? <span className="small muted">사내 기본 기준: {defs.method}{defs.freqMax ? ` · 빈도 1~${defs.freqMax}` : ''}{defs.sevMax ? ` · 강도 1~${defs.sevMax}` : ''}{defs.bands ? ` · ${defs.bands}` : ''}</span> : <span className="small muted">사내 기본 기준이 없습니다{store.isAdmin ? '(이 평가표의 기준을 기본으로 저장할 수 있습니다)' : '(관리자가 정함)'}.</span>}
      {!ro && defs && !sameDefaults(sheet, defs) && <button className="btn xs" onClick={loadDefaults}>사내 기본 기준 불러오기</button>}
      {store.isAdmin && !sameDefaults(sheet, defs) && (sheet.freqMax || sheet.sevMax || sheet.bands || !fs) && <button className="btn xs" onClick={saveDefaults}>이 기준을 사내 기본으로 저장</button>}
    </div>
    {fs && !bands.length && <p className="small muted">사내 등급 기준이 없어 점수(빈도×강도)만 표시하고 등급은 표시하지 않습니다.</p>}
    <label className="small mt-8" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> 상세 항목 표시(작업명·세부 단계·장소·설비·기인물·재해형태·판단근거·조치 후 확인·근로자 의견 확인)</label>
    {review.aiPending > 0 && <div className="notice mt-8" data-testid="ra-ai-pending">AI 초안 행 {review.aiPending}개가 담당자 확인 전입니다. 현장과 맞는지 확인한 뒤 행의 '확인'을 누르세요(점수·담당자·날짜는 직접 입력).</div>}
    <div className="table-wrap mt-8"><table className="tbl compact"><thead><tr><th>#</th><th>공정</th>{detail && <><th>작업명</th><th>세부 단계</th><th>장소</th><th>설비</th><th>기인물</th></>}<th>유해·위험요인</th><th>사고 발생 과정(원인)</th>{detail && <th>재해형태</th>}<th>현재 조치</th>
      {fs ? <><th>빈도</th><th>강도</th><th>위험성</th></> : g3 ? <th>판단</th> : <th>점검</th>}{detail && <th>판단근거</th>}
      <th>감소대책</th><th>담당</th><th>예정일</th>{fs ? <><th>후 빈도</th><th>후 강도</th><th>후 위험성</th></> : g3 ? <th>후 판단</th> : null}{detail && <><th>조치 후 확인</th><th>근로자 의견 확인</th></>}<th>완료일</th><th /></tr></thead>
      <tbody>{rows.map((r, i) => { const c = calcRow(r, s); return <tr key={r.id || i} style={r.aiDraft ? { background: '#fff8e6' } : undefined}>
        <td>{i + 1}{r.aiDraft && <div><Badge cls="orange">AI 초안</Badge>{!ro && <button className="btn xs" onClick={() => setRow(i, 'aiDraft', false)} title="현장과 맞는지 확인했으면 누르세요">확인</button>}</div>}</td>
        <td>{inp(i, 'process', 'text', 100)}</td>{detail && <><td>{inp(i, 'work')}</td><td>{inp(i, 'step')}</td><td>{inp(i, 'place', 'text', 100)}</td><td>{inp(i, 'equip', 'text', 100)}</td><td>{inp(i, 'agent', 'text', 100)}</td></>}
        <td>{inp(i, 'hazard', 'text', 160)}</td><td>{inp(i, 'cause', 'text', 160)}</td>{detail && <td>{inp(i, 'accType', 'text', 90)}</td>}<td>{inp(i, 'current')}</td>
        {fs ? <><td>{inp(i, 'freq', 'number', 50)}</td><td>{inp(i, 'sev', 'number', 50)}</td><td>{c.risk ?? '-'}{c.level && <> <Badge>{c.level}</Badge></>}</td></> : g3 ? <td>{sel(i, 'grade3', GRADE3)}</td> : <td>{sel(i, 'check', CHECK)}</td>}
        {detail && <td>{inp(i, 'basis', 'text', 160)}</td>}
        <td>{inp(i, 'measures', 'text', 200)}</td><td>{inp(i, 'owner', 'text', 80)}</td><td>{inp(i, 'dueAt', 'date', 130)}</td>
        {fs ? <><td>{inp(i, 'freqAfter', 'number', 50)}</td><td>{inp(i, 'sevAfter', 'number', 50)}</td><td>{c.riskAfter ?? '-'}{c.levelAfter && <> <Badge>{c.levelAfter}</Badge></>}</td></> : g3 ? <td>{sel(i, 'grade3After', GRADE3)}</td> : null}
        {detail && <><td>{inp(i, 'verify', 'text', 150)}</td><td>{inp(i, 'workerAsk', 'text', 150)}</td></>}
        <td>{inp(i, 'doneAt', 'date', 130)}</td><td>{!ro && <button className="btn xs ghost" onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }} aria-label="행 삭제">✕</button>}</td></tr>; })}
        {!rows.length && <tr><td colSpan={30} className="muted">평가 행이 없습니다.</td></tr>}</tbody></table></div>
    <label className="field-block mt-8"><span className="label">근로자 참여 기록(실제 참여만, 담당자 작성)</span><textarea className="input" rows={2} disabled={ro} value={sheet.participants} onChange={(e) => setS('participants', e.target.value)} placeholder="참여 근로자(직무)·일시·방법 — 시스템이 작성하지 않습니다" /></label>
    <div className="grid g3 mt-4" style={{ gap: 8 }}>
      <label className="field-block"><span className="label">평가결과 공유 방법(실제 공유만)</span><textarea className="input" rows={2} disabled={ro} value={sheet.shareMethod} onChange={(e) => setS('shareMethod', e.target.value)} placeholder="예: TBM·게시·교육 — 일시·대상" /></label>
      <label className="field-block"><span className="label">관련 법령·기술지침 확인</span><textarea className="input" rows={2} disabled={ro} value={sheet.refs} onChange={(e) => setS('refs', e.target.value)} placeholder={`확인한 법령·지침 이름(조문은 원문 확인 후) · 연결된 법령·지침 ${ctx.refs}건`} /></label>
      <label className="field-block"><span className="label">증빙자료 확인(실제 확인만)</span><textarea className="input" rows={2} disabled={ro} value={sheet.evidence} onChange={(e) => setS('evidence', e.target.value)} placeholder={`사진·점검표 등과 보관 위치 · 첨부파일 ${ctx.files}개`} /></label>
    </div>
    <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {!ro && <button className="btn sm" onClick={() => { setRows([...rows, blank()]); setDirty(true); }} disabled={rows.length >= 300}>+ 행 추가</button>}
      {!ro && <button className="btn sm" onClick={() => setAiOpen(true)} disabled={rows.length >= 300}>AI로 행 초안 만들기</button>}
      {!ro && candRows.length > 0 && <button className="btn sm" onClick={() => setShowCand((v) => !v)}>{showCand ? '대책 후보 닫기' : `감소대책 후보 보기(${candRows.length}행)`}</button>}
      {!ro && <button className="btn sm primary" disabled={busy || !dirty} onClick={save}>{busy ? '저장 중…' : '평가표 저장'}</button>}
      <button className="btn sm" disabled={!rows.length} onClick={csv}>CSV 내려받기(엑셀에서 열기)</button>
      <button className="btn sm" onClick={() => exportFile('xlsx')}>Excel 내려받기(수식 포함)</button>
      <select className="input sm" style={{ width: 'auto' }} aria-label="PPTX 비율" value={ratio} onChange={(e) => setRatio(e.target.value)}><option>16:9</option><option>4:3</option></select>
      <button className="btn sm" onClick={() => exportFile('pptx')}>PPTX 내려받기</button>
      {dirty && <span className="small muted">저장하지 않은 변경이 있습니다.</span>}
    </div>
    {showCand && candRows.length > 0 && <div className="mt-8" data-testid="ra-cands"><b className="small">규칙 기반 감소대책 후보</b> <span className="small muted">작업·설비·위험요인 표현으로 고른 후보입니다. 눌러서 그 행의 감소대책에 넣고, 위치·대상을 구체화하세요(자동 저장 없음).</span>
      <ul className="small mt-4">{candRows.map(({ i, r, cands }) => <li key={r.id || i} className="mt-4">{i + 1}행({r.hazard}): {cands.map((c) => <button key={c} className="btn xs" style={{ margin: '0 4px 4px 0' }} onClick={() => addCand(i, c)}>{c}</button>)}</li>)}</ul></div>}
    <div className="mt-12" data-testid="ra-review"><b>품질검토 12종</b> <Badge cls={review.total ? 'orange' : 'green'}>{review.total ? `의견 ${review.total}건` : '지적 사항 없음'}</Badge>
      <span className="small muted"> 규칙 기반 확인 질문입니다(자동 수정 없음, AI 호출 없음). 법령 조문·공식 기준은 만들지 않습니다.</span>
      <div className="table-wrap mt-4"><table className="tbl compact"><tbody>{[0, 1, 2].map((k) => <tr key={k}>{review.checks.slice(k * 4, k * 4 + 4).map((c) => <td key={c.no} data-testid={`ra-check-${c.no}`}><span className="small">{c.no}. {c.name}</span> <Badge cls={c.count ? 'orange' : c.state === '이상 없음' ? 'green' : ''}>{c.count ? `${c.count}건` : c.state}</Badge></td>)}</tr>)}</tbody></table></div>
      {review.total > 0 && <ul className="small mt-4">{review.issues.slice().sort((a, b) => a.check - b.check || (a.row || 0) - (b.row || 0)).slice(0, 60).map((x, i) => <li key={i}><Badge>{x.check}. {x.kind}</Badge> {x.row ? `${x.row}행: ` : ''}{x.msg}</li>)}</ul>}</div>
    {aiOpen && <RaAiModal rec={rec} kind={sheet.raKind} onClose={() => setAiOpen(false)} onAdd={(list) => { setRows((rs) => [...rs, ...list].slice(0, 300)); setDirty(true); setDetail(true); setAiOpen(false); store.toast(`AI 초안 ${list.length}행을 추가했습니다. 확인 후 저장하세요.`); }} />}
  </div>;
}

// AI 행 초안: 이 창에 입력한 작업 정보만 보낸다(기존 평가표·사내 자료는 보내지 않음). 결과는 저장 전 미리보기.
function RaAiModal({ rec, kind, onClose, onAdd }) {
  const store = useStore();
  const [f, setF] = useState({ kind: kind || '', process: '', work: '', steps: '', place: '', equip: '', conditions: '', max: 8 });
  const [busy, setBusy] = useState(false); const [res, setRes] = useState(null); const [pick, setPick] = useState({}); const [error, setError] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const run = async () => {
    setBusy(true); setError('');
    try { const r = await api.post(`/api/ra/${rec.id}/ai-rows`, f); setRes(r); setPick(Object.fromEntries(r.rows.map((x) => [x.id, true]))); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const chosen = (res?.rows || []).filter((x) => pick[x.id]);
  return <Modal title="AI로 위험성평가 행 초안 만들기" onClose={onClose} size="lg"
    footer={<>{res && <button className="btn primary" disabled={!chosen.length} onClick={() => onAdd(chosen)}>선택한 {chosen.length}행을 평가표에 추가</button>}<button className="btn" onClick={onClose}>닫기</button></>}>
    <p className="small muted">이 창에 입력한 작업 정보만 AI(Gemini 무료 등급)로 보냅니다(개인정보는 가려서 보냄, 기존 평가표·사내 자료는 보내지 않음). 빈도·강도·점수·담당자·날짜·근로자 참여·조치 완료는 AI가 쓰지 않습니다. 결과는 'AI 초안'으로 표시되고 저장 전까지 반영되지 않습니다.</p>
    <div className="grid g2" style={{ gap: 8 }}>
      <label className="field-block"><span className="label">평가 작업 유형</span><select className="input" value={f.kind} onChange={(e) => set('kind', e.target.value)}><option value="">-</option>{RA_KINDS.map((m) => <option key={m}>{m}</option>)}</select></label>
      <label className="field-block"><span className="label">공정</span><input className="input" value={f.process} onChange={(e) => set('process', e.target.value)} placeholder="예: 배합" /></label>
      <label className="field-block"><span className="label">작업명</span><input className="input" value={f.work} onChange={(e) => set('work', e.target.value)} placeholder="예: 믹서 내부 청소" /></label>
      <label className="field-block"><span className="label">작업장소</span><input className="input" value={f.place} onChange={(e) => set('place', e.target.value)} placeholder="예: 배치플랜트 2층 믹서실" /></label>
      <label className="field-block"><span className="label">사용설비</span><input className="input" value={f.equip} onChange={(e) => set('equip', e.target.value)} placeholder="예: 트윈샤프트 믹서, 고압 세척기" /></label>
      <label className="field-block"><span className="label">만들 행 수(최대 15)</span><input className="input" type="number" min={1} max={15} value={f.max} onChange={(e) => set('max', e.target.value)} /></label>
      <label className="field-block"><span className="label">세부작업 단계(한 줄에 하나)</span><textarea className="input" rows={4} value={f.steps} onChange={(e) => set('steps', e.target.value)} placeholder={'예:\n운전 정지·전원 차단\n점검구 개방·내부 진입\n고착 콘크리트 제거\n복구·시운전'} /></label>
      <label className="field-block"><span className="label">작업 조건·현재 조치(아는 것만)</span><textarea className="input" rows={4} value={f.conditions} onChange={(e) => set('conditions', e.target.value)} placeholder="예: 월 1회, 2인 작업, 점검구 인터록 있음(작동 여부 미확인)" /></label>
    </div>
    <div className="row mt-8" style={{ gap: 6 }}><button className="btn primary" disabled={busy || (!f.work.trim() && !f.steps.trim())} onClick={run}>{busy ? '만드는 중…' : res ? '다시 만들기' : '초안 만들기'}</button>
      {store.isAdmin && <span className="small muted">AI 사용 한도는 설정 → AI 사용 한도(일일)에서 관리합니다.</span>}</div>
    {error && <div className="notice mt-8" role="alert">{error}<br /><span className="small">AI를 쓸 수 없을 때는 평가표의 '감소대책 후보 보기'(규칙 기반)를 이용하세요.</span></div>}
    {res && <div className="mt-8" data-testid="ra-ai-result">
      <p className="small">{res.note}{res.cached ? ' (같은 입력의 이전 결과를 다시 사용 — 추가 호출 없음)' : ''}{res.generic ? ` · 일반 문구 대책 ${res.generic}건은 구체화가 필요합니다.` : ''}{res.dropped ? ` · 작업·위험요인이 없는 ${res.dropped}행은 뺐습니다.` : ''}</p>
      {!res.rows.length ? <p className="muted small">만들어진 행이 없습니다. 작업 정보를 더 구체적으로 입력해 보세요.</p> :
        <div className="table-wrap"><table className="tbl compact"><thead><tr><th>추가</th><th>세부 단계</th><th>유해위험요인</th><th>사고 발생 과정</th><th>재해형태</th><th>현재 조치</th><th>추가 감소대책</th><th>조치 후 확인</th><th>근로자에게 확인할 내용</th></tr></thead>
          <tbody>{res.rows.map((x) => <tr key={x.id}><td><input type="checkbox" aria-label="이 행 추가" checked={!!pick[x.id]} onChange={(e) => setPick((p) => ({ ...p, [x.id]: e.target.checked }))} /></td><td>{x.step || x.work || '-'}</td><td>{x.hazard}</td><td>{x.cause || '-'}</td><td>{x.accType || '-'}</td><td>{x.current || '-'}</td><td>{x.measures || '-'}{x.measures && isGenericMeasure(x.measures) && <> <Badge cls="orange">일반 문구</Badge></>}</td><td>{x.verify || '-'}</td><td>{x.workerAsk || '-'}</td></tr>)}</tbody></table></div>}
    </div>}
  </Modal>;
}
