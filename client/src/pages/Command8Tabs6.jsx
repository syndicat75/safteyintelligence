// 8단계 6차(8-R): 종합현황 아래 '집계 점검'(관리자·본사 담당자). 같은 조건의 수치를 화면별 계산 경로로 다시 구해 비교하고,
// 집계에서 빠지거나 두 번 셀 수 있는 자료를 보여준다. 읽기 전용(자동으로 고치지 않음). 펼칠 때만 불러온다(반복 요청 방지).
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Badge } from '../components/ui.jsx';
import { go } from './Command8Tabs.jsx';
import { ENTITIES } from '@shared/schema.js';

const fmtTime = (iso) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 19).replace('T', ' ') : '');
const ST = { 일치: 'green', 불일치: 'red' };

export function DiagPanel({ period, sites }) {
  const [d, setD] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const ref = useRef(null); const key = `${period}|${sites.join(',')}`; const first = useRef(true);
  // 기간·사업장을 바꾸면 이전 결과를 버리고, 펼쳐 둔 상태면 새 조건으로 다시 점검한다
  useEffect(() => { if (first.current) { first.current = false; return; } setD(null); if (ref.current?.open) load(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = async () => {
    setBusy(true); setError('');
    try { setD(await api.get(`/api/cc8/diag?period=${period}${sites.length ? `&sites=${sites.join(',')}` : ''}`)); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <details ref={ref} className="card cc8-diag" data-testid="cc8-diag" onToggle={(e) => { if (e.currentTarget.open && !d && !busy) load(); }}>
      <summary className="card-b">집계 점검(화면별 수치 비교·자료 누락 확인)</summary>
      <div className="card-b">
        {busy && <p className="muted small">점검 중…</p>}
        {error && <p role="alert">불러오지 못했습니다: {error} <button className="btn xs" onClick={load}>다시 시도</button></p>}
        {d && <>
          <p className="small muted" data-testid="cc8-diag-notice">{d.notice}</p>
          <p data-testid="cc8-diag-sum"><b>비교 {d.summary.total}항목</b> · <Badge cls="green">일치 {d.summary.ok}</Badge> <Badge cls={d.summary.bad ? 'red' : 'gray'}>불일치 {d.summary.bad}</Badge> <Badge cls="gray">비교 불가 {d.summary.na}</Badge>
            <span className="muted small"> · 조회 {d.range.from}~{d.range.to} · {d.basis.selection} · {d.basis.scope}</span> <button className="btn xs" onClick={load} data-testid="cc8-diag-reload">다시 점검</button></p>
          <div className="table-wrap"><table className="table small" data-testid="cc8-diag-table">
            <thead><tr><th>항목</th><th>기준</th><th>화면별 값</th><th>결과</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.key} data-testid={`cc8-diag-${r.key}`}>
              <td>{r.label}</td><td className="muted">{r.basis}</td>
              <td><ul className="cc8-diag-vals">{r.values.map((v) => <li key={v.screen}>{v.screen}: <b>{v.value === null || v.value === undefined ? '자료 없음' : String(v.value)}</b>{v.note && <span className="muted"> ({v.note})</span>}</li>)}</ul></td>
              <td><Badge cls={ST[r.status] || 'gray'}>{r.status}</Badge></td>
            </tr>)}</tbody>
          </table></div>
          <h4 className="cc8-diag-h">자료 누락·이상 감지 <span className="muted small">(총 {d.gapTotal}건 — 해당 화면에서 담당자가 확인·수정)</span></h4>
          <ul className="cc8-diag-gaps" data-testid="cc8-diag-gaps">{d.gaps.map((g) => <li key={g.key} data-testid={`cc8-gap-${g.key}`}>
            <b>{g.label}</b> <Badge cls={g.count ? 'orange' : 'gray'}>{g.count}건</Badge> <span className="muted small">{g.why}</span>
            {g.count > 0 && <details><summary className="small">대상 보기{g.count > g.items.length ? `(앞 ${g.items.length}건)` : ''}</summary><ul className="small">{g.items.map((x) => {
              const to = ENTITIES[x.type]?.path ? `/${ENTITIES[x.type].path}/${x.id}` : ''; return <li key={`${x.type}${x.id}`}>{to ? <a href={to} onClick={go(to)}>{x.code || x.id}</a> : (x.code || x.id)} {x.title} <span className="muted">· {x.why}</span></li>;
            })}</ul></details>}
          </li>)}</ul>
          <p className="small muted" data-testid="cc8-diag-times">자료 기준 시각: {d.times.map((x) => `${x.label} ${x.at ? fmtTime(x.at) : '불러오지 못함'}${x.note ? `(${x.note})` : ''}`).join(' · ')}</p>
        </>}
      </div>
    </details>
  );
}
