// 5-H 위험성평가 작업표: 방법별 입력·계산(입력값으로만)·사내 등급 기준·규칙 기반 검토·CSV 내려받기.
// 근로자 참여·서명·조치 완료는 담당자가 기록하며, 시스템·AI가 채우지 않는다.
import React, { useMemo, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { download } from '../util.js';
import { Badge } from '../components/ui.jsx';
import { RA_METHODS, GRADE3, CHECK, calcRow, reviewSheet, parseBands } from '@shared/raSheet.js';

const blank = () => ({ id: Math.random().toString(36).slice(2, 10), process: '', hazard: '', cause: '', current: '', freq: null, sev: null, grade3: '', check: '', measures: '', owner: '', dueAt: '', freqAfter: null, sevAfter: null, grade3After: '', doneAt: '' });
const num = (v) => (v === '' || v == null ? null : Number(v));

export function RaSheetPanel({ rec }) {
  const store = useStore(); const d = rec.data;
  const [sheet, setSheet] = useState({ raMethod: d.raMethod || '빈도·강도법', freqMax: d.freqMax || '', sevMax: d.sevMax || '', bands: d.bands || '', participants: d.participants || '', evalDate: d.evalDate || '' });
  const [rows, setRows] = useState(() => (d.sheetRows?.length ? d.sheetRows : []));
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false);
  const s = { ...sheet, method: sheet.raMethod };
  const review = useMemo(() => reviewSheet(s, rows), [sheet, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const bands = parseBands(sheet.bands);
  const fs = s.method === '빈도·강도법' || s.method === '사용자 정의';
  const setRow = (i, k, v) => { setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setDirty(true); };
  const setS = (k, v) => { setSheet((x) => ({ ...x, [k]: v })); setDirty(true); };
  const save = async () => {
    setBusy(true);
    try { const r = await api.patch(`/api/records/${rec.id}`, { data: { ...sheet, freqMax: num(sheet.freqMax), sevMax: num(sheet.sevMax), sheetRows: rows } }); store.patchRecord(r.record); setRows(r.record.data.sheetRows || []); setDirty(false); store.toast('평가표를 저장했습니다.'); }
    catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const csv = () => {
    const head = ['번호', '공정·작업', '유해·위험요인', '원인', '현재 안전조치', ...(fs ? ['빈도', '강도', '위험성', '등급'] : s.method === '3단계 판단법' ? ['판단'] : ['점검 결과']), '감소대책', '담당자', '완료 예정일', ...(fs ? ['개선 후 빈도', '개선 후 강도', '개선 후 위험성'] : s.method === '3단계 판단법' ? ['개선 후 판단'] : []), '조치 완료일'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const body = rows.map((r, i) => { const c = calcRow(r, s); return [i + 1, r.process, r.hazard, r.cause, r.current, ...(fs ? [r.freq, r.sev, c.risk, c.level] : s.method === '3단계 판단법' ? [r.grade3] : [r.check]), r.measures, r.owner, r.dueAt, ...(fs ? [r.freqAfter, r.sevAfter, c.riskAfter] : s.method === '3단계 판단법' ? [r.grade3After] : []), r.doneAt].map(q).join(','); });
    download(new Blob(['\ufeff' + [head.map(q).join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${rec.code}_위험성평가표.csv`);
  };
  const ro = !store.canEdit;
  const inp = (i, k, type = 'text', w = 120) => <input className="input sm" style={{ width: w }} type={type} disabled={ro} value={rows[i][k] ?? ''} onChange={(e) => setRow(i, k, type === 'number' ? num(e.target.value) : e.target.value)} />;
  const sel = (i, k, opts) => <select className="input sm" disabled={ro} value={rows[i][k] || ''} onChange={(e) => setRow(i, k, e.target.value)}><option value="">-</option>{opts.map((o) => <option key={o}>{o}</option>)}</select>;
  return <div className="card card-b mb-12" data-testid="ra-sheet">
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><b>위험성평가 작업표</b>
      <label className="small">방법 <select className="input sm" disabled={ro} value={sheet.raMethod} onChange={(e) => setS('raMethod', e.target.value)}>{RA_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
      {fs && <><label className="small">빈도 최대 <input className="input sm" style={{ width: 56 }} type="number" min={2} max={10} disabled={ro} value={sheet.freqMax} onChange={(e) => setS('freqMax', e.target.value)} /></label>
        <label className="small">강도 최대 <input className="input sm" style={{ width: 56 }} type="number" min={2} max={10} disabled={ro} value={sheet.sevMax} onChange={(e) => setS('sevMax', e.target.value)} /></label>
        <label className="small" style={{ flex: 1, minWidth: 240 }}>사내 등급 기준 <input className="input sm" style={{ width: '100%' }} placeholder="예: 1-4:허용 가능, 5-9:개선 필요, 10-20:즉시 개선" disabled={ro} value={sheet.bands} onChange={(e) => setS('bands', e.target.value)} /></label></>}
      <label className="small">평가일 <input className="input sm" type="date" disabled={ro} value={sheet.evalDate} onChange={(e) => setS('evalDate', e.target.value)} /></label>
    </div>
    {fs && !bands.length && <p className="small muted">사내 등급 기준이 없어 점수(빈도×강도)만 표시하고 등급은 표시하지 않습니다.</p>}
    <div className="table-wrap mt-8"><table className="tbl compact"><thead><tr><th>#</th><th>공정·작업</th><th>유해·위험요인</th><th>원인</th><th>현재 조치</th>
      {fs ? <><th>빈도</th><th>강도</th><th>위험성</th></> : s.method === '3단계 판단법' ? <th>판단</th> : <th>점검</th>}
      <th>감소대책</th><th>담당</th><th>예정일</th>{fs ? <><th>후 빈도</th><th>후 강도</th><th>후 위험성</th></> : s.method === '3단계 판단법' ? <th>후 판단</th> : null}<th>완료일</th><th /></tr></thead>
      <tbody>{rows.map((r, i) => { const c = calcRow(r, s); return <tr key={r.id || i}><td>{i + 1}</td><td>{inp(i, 'process')}</td><td>{inp(i, 'hazard', 'text', 160)}</td><td>{inp(i, 'cause')}</td><td>{inp(i, 'current')}</td>
        {fs ? <><td>{inp(i, 'freq', 'number', 50)}</td><td>{inp(i, 'sev', 'number', 50)}</td><td>{c.risk ?? '-'}{c.level && <> <Badge>{c.level}</Badge></>}</td></> : s.method === '3단계 판단법' ? <td>{sel(i, 'grade3', GRADE3)}</td> : <td>{sel(i, 'check', CHECK)}</td>}
        <td>{inp(i, 'measures', 'text', 200)}</td><td>{inp(i, 'owner', 'text', 80)}</td><td>{inp(i, 'dueAt', 'date', 130)}</td>
        {fs ? <><td>{inp(i, 'freqAfter', 'number', 50)}</td><td>{inp(i, 'sevAfter', 'number', 50)}</td><td>{c.riskAfter ?? '-'}{c.levelAfter && <> <Badge>{c.levelAfter}</Badge></>}</td></> : s.method === '3단계 판단법' ? <td>{sel(i, 'grade3After', GRADE3)}</td> : null}
        <td>{inp(i, 'doneAt', 'date', 130)}</td><td>{!ro && <button className="btn xs ghost" onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }} aria-label="행 삭제">✕</button>}</td></tr>; })}
        {!rows.length && <tr><td colSpan={18} className="muted">평가 행이 없습니다.</td></tr>}</tbody></table></div>
    <label className="field-block mt-8"><span className="lbl">근로자 참여 기록(실제 참여만, 담당자 작성)</span><textarea className="input" rows={2} disabled={ro} value={sheet.participants} onChange={(e) => setS('participants', e.target.value)} /></label>
    <div className="row mt-8" style={{ gap: 6, flexWrap: 'wrap' }}>
      {!ro && <button className="btn sm" onClick={() => { setRows([...rows, blank()]); setDirty(true); }} disabled={rows.length >= 300}>+ 행 추가</button>}
      {!ro && <button className="btn sm primary" disabled={busy || !dirty} onClick={save}>{busy ? '저장 중…' : '평가표 저장'}</button>}
      <button className="btn sm" disabled={!rows.length} onClick={csv}>CSV 내려받기(엑셀에서 열기)</button>
      {dirty && <span className="small muted">저장하지 않은 변경이 있습니다.</span>}
    </div>
    <div className="mt-12" data-testid="ra-review"><b>규칙 기반 검토</b> <Badge cls={review.total ? 'orange' : 'green'}>{review.total ? `의견 ${review.total}건` : '지적 사항 없음'}</Badge>
      <span className="small muted"> 누락·형식적 문구·대책 구체성·계산 오류·전후 논리·참여 기록을 확인합니다(자동 수정 없음, AI 호출 없음).</span>
      {review.total > 0 && <ul className="small mt-4">{review.issues.slice(0, 50).map((x, i) => <li key={i}><Badge>{x.kind}</Badge> {x.row ? `${x.row}행: ` : ''}{x.msg}</li>)}</ul>}</div>
  </div>;
}
