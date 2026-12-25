// 7단계 6차 화면 — 실행 전 예상 사용량(일괄 분석 창), 사진 분석 사용량·비용 추정·보존기간 정리(관리자)
// 금액은 관리자가 입력한 단가로만 계산하고, 모델명·무료 한도는 표시하지 않는다(공식 문서·AI Studio에서 확인).
import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Spinner } from '../components/ui.jsx';
import { PHOTO_SCENARIOS, fmtBytes } from '@shared/inspect6.js';

const num = (v) => (v === null || v === undefined ? '–' : Number(v).toLocaleString());
const left = (v, max) => (v === null || v === undefined ? '한도 없음' : `${num(v)}장${max ? ` / ${num(max)}` : ''}`);

// 일괄 분석 창 안: 이번에 실제로 분석될 장수·대기로 남을 장수·전송 용량
export function EstimateBox({ ids }) {
  const [e, setE] = useState(null);
  const key = ids.join(',');
  useEffect(() => { setE(null); if (ids.length) api.get(`/api/inspect/estimate?ids=${encodeURIComponent(key)}`).then(setE).catch((x) => setE({ error: x.message })); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ids.length) return null;
  if (!e) return <div className="small muted">예상 사용량 계산 중…</div>;
  if (e.error) return <div className="small muted" data-testid="ins6-est">예상 사용량을 계산하지 못했습니다: {e.error}</div>;
  return (
    <div className={`notice ${e.blocked || e.limited ? 'warn' : 'info'} small`} data-testid="ins6-est">
      <b>실행 전 예상</b> — 선택 {e.targets}장 중 AI 호출 예상 {e.calls}장{e.reusable ? `(저장 결과 재사용 ${e.reusable}장)` : ''}, 전송 약 {fmtBytes(e.sendBytes)}.
      {e.blocked ? <div data-testid="ins6-est-blocked">지금은 분석할 수 없습니다: {e.blocked}</div>
        : <div>오늘 한도로 <b data-testid="ins6-est-fits">{e.fits}장</b> 분석{e.waiting ? <>, <b>{e.waiting}장</b>은 '분석 대기'로 남습니다</> : ''}.
          <span className="muted"> (기능 {left(e.limits.featureLeft, e.limits.featureMax)} · 내 하루 {left(e.limits.userLeft, e.limits.userMax)} · 이번 달 {left(e.limits.monthLeft)})</span></div>}
      <div className="muted">{e.note}</div>
    </div>
  );
}

// 관리자: 사용량 한도·단가·규모별 추정·실제 기록·보존기간 정리
export function InspectCostPanel() {
  const [open, setOpen] = useState(false); const [c, setC] = useState(null); const [ret, setRet] = useState(null);
  const [form, setForm] = useState(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const load = () => Promise.all([api.get('/api/inspect/cost'), api.get('/api/inspect/retention')]).then(([a, b]) => {
    setC(a); setRet(b);
    setForm({ userDaily: a.limits.userDaily, monthlyMax: a.limits.monthlyMax, autoReserve: a.limits.autoReserve, retentionDays: b.days, prices: { currency: '', ...a.prices } });
  }).catch((x) => setC({ error: x.message }));
  useEffect(() => { if (open && !c) load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true); setMsg('');
    try { await api.put('/api/inspect/settings', form); setMsg('저장했습니다.'); await load(); } catch (x) { setMsg(x.message); }
    setBusy(false);
  };
  const purge = async () => {
    if (!window.confirm(`삭제한 지 ${ret.days}일이 지난 점검 ${ret.inspections}건·사진 ${ret.photos}장(${fmtBytes(ret.bytes)})의 파일과 기록을 지웁니다. 되돌릴 수 없습니다. 계속할까요?`)) return;
    setBusy(true); setMsg('');
    try { const r = await api.post('/api/inspect/retention/run', { confirm: { inspections: ret.inspections, photos: ret.photos } }); setMsg(`정리했습니다: 점검 ${r.inspections}건 · 사진 ${r.photos}장 · 파일 ${r.files}개`); await load(); } catch (x) { setMsg(x.message); }
    setBusy(false);
  };
  const f = (k, label, hint) => <label className="small">{label}<input className="input" type="number" min="0" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`ins6-${k}`} /><span className="muted">{hint}</span></label>;
  const row = (s) => <tr key={s.label}><td>{s.label}</td><td>{num(s.images)}</td><td>{num(s.aiCalls)}</td><td>{fmtBytes(s.storageBytes)}</td><td>{fmtBytes(s.transferBytes)}</td><td>{num(s.writes)}</td><td>{num(s.reads)}</td><td>{num(s.requests)}</td>
    <td>{s.cost ? <>{num(s.cost.total)} {c.prices.currency}{s.cost.missing.length ? <span className="muted">(일부 단가 미입력)</span> : ''}</> : <span className="muted">단가 미입력</span>}</td></tr>;
  return (
    <details className="card" style={{ marginTop: 12 }} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="ins6-cost">
      <summary className="card-b"><b>사진 분석 사용량·비용 추정</b> <span className="small muted">— 관리자 전용 · 건수·용량만 표시(사진 내용 열람 없음)</span></summary>
      <div className="card-b" style={{ paddingTop: 0 }}>
        {!c ? <Spinner /> : c.error ? <div className="small muted">불러오지 못했습니다: {c.error}</div> : <>
          <h4 className="ins6-h">사용량 한도</h4>
          <div className="ins6-form">
            {f('userDaily', '사용자별 하루 사진 분석', '0 = 제한 없음')}
            {f('monthlyMax', '이번 달 사진 분석 최대', '0 = 제한 없음')}
            {f('autoReserve', '자동 자료 분석 몫 남기기', `전체 월간 AI 한도(${c.limits.aiMonthly ? `${num(c.limits.aiMonthly)}건` : '미설정'})에서 남길 건수`)}
            {f('retentionDays', '삭제 자료 보존기간(일)', '0 = 정리 안 함')}
          </div>
          <div className="small muted">기능 전체 하루 한도(사진 분석 {num(c.limits.inspectDaily)}건)는 '설정 → AI 사용량'에서 바꿉니다. 오늘 사진 분석 {num(c.today.total)}건(사용자 {c.today.users}명).</div>
          <h4 className="ins6-h">단가(선택)</h4>
          <div className="small muted">공식 요금표를 확인해 입력한 값으로만 금액을 계산합니다. 무료 사용량 차감은 반영하지 않습니다.</div>
          <div className="ins6-form">
            <label className="small">통화<input className="input" value={form.prices.currency || ''} onChange={(e) => setForm({ ...form, prices: { ...form.prices, currency: e.target.value } })} data-testid="ins6-price-currency" /></label>
            {Object.entries(c.priceKeys).map(([k, label]) => <label key={k} className="small">{label}<input className="input" type="number" min="0" step="any" value={form.prices[k] ?? ''} onChange={(e) => setForm({ ...form, prices: { ...form.prices, [k]: e.target.value } })} data-testid={`ins6-price-${k}`} /></label>)}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}><button className="btn sm primary" disabled={busy} onClick={save} data-testid="ins6-save">한도·단가 저장</button>{msg && <span className="small" data-testid="ins6-msg">{msg}</span>}</div>

          <h4 className="ins6-h">이번 달 실제와 추정</h4>
          <div className="table-wrap"><table className="tbl compact" data-testid="ins6-actual"><thead><tr><th></th><th>등록 사진</th><th>AI 호출</th><th>저장 결과 재사용</th><th>AI 전송량</th></tr></thead><tbody>
            <tr><td>실제(기록)</td><td>{num(c.actual.photos)}</td><td>{num(c.actual.aiCalls)}</td><td>{num(c.actual.cached)}</td><td>{fmtBytes(c.actual.sentBytes)}</td></tr>
            <tr><td>추정(같은 장수)</td><td>{num(c.actual.photos)}</td><td>{num(c.estimate.aiCalls)}</td><td>–</td><td>{fmtBytes(Math.round(c.basis.avgBytes ?? 0) * c.actual.photos * 4 / 3)}</td></tr>
          </tbody></table></div>

          <h4 className="ins6-h">월 규모별 추정</h4>
          <div className="small muted">기준: 사진 평균 {c.basis.avgBytes ? fmtBytes(c.basis.avgBytes) : '실제 사진 없음 — 가정 400KB'} · 썸네일 {c.basis.avgThumb ? fmtBytes(c.basis.avgThumb) : '가정 25KB'} · 점검당 사진 {c.basis.perInspection}장{c.basis.assumed.perInspection ? '(가정)' : ''} · 영상당 {c.basis.framesPerVideo}장면 · 현재 저장 {num(c.basis.photos)}장 {fmtBytes(c.basis.storedBytes)}</div>
          <div className="table-wrap"><table className="tbl compact" data-testid="ins6-scen"><thead><tr><th>규모</th><th>사진(장면)</th><th>AI 호출</th><th>저장 용량</th><th>전송량</th><th>DB 쓰기</th><th>DB 읽기</th><th>서버 요청</th><th>금액</th></tr></thead>
            <tbody>{c.scenarios.photos.map(row)}{c.scenarios.videos.map(row)}</tbody></table></div>
          <ul className="small muted">{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          <div className="small muted">사진 {PHOTO_SCENARIOS.join('·')}장, 영상 10·50·100개 기준. 실제 청구 금액이 아닙니다.</div>

          <h4 className="ins6-h">삭제 자료 보존기간 정리</h4>
          {ret && <div className="small" data-testid="ins6-ret">{ret.note} 정리 대상: 점검 <b>{ret.inspections}</b>건 · 사진 <b>{ret.photos}</b>장 · 찾기 기록 {ret.finds}건 · {fmtBytes(ret.bytes)}. 보존기간이 남은 삭제 자료 {ret.deletedWaiting}건.
            <div style={{ marginTop: 6 }}><button className="btn sm" disabled={busy || !ret.days || !(ret.inspections + ret.photos)} onClick={purge} data-testid="ins6-ret-run">대상 정리 실행</button></div></div>}
        </>}
      </div>
    </details>
  );
}
