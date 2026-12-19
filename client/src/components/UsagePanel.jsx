// 2-F 사용량·비용 모니터링(관리자) — 앱 내부 계측 추정치. 단가·한도를 입력하지 않으면 비용·한도를 추정하지 않는다.
import React, { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { fmtDateTime } from '../util.js';
import { Spinner, Badge } from './ui.jsx';

const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const money = (v, cur) => (v == null ? '추정 불가(단가 미입력)' : `${cur === 'KRW' ? '₩' : '$'}${v.toFixed(cur === 'KRW' ? 0 : 4)} (추정)`);
const FIELDS = [
  ['fsReadPer100k', 'Firestore 읽기 단가(10만 건당)'], ['fsWritePer100k', 'Firestore 쓰기 단가(10만 건당)'],
  ['fsReadDailyWarn', 'Firestore 일 읽기 경고 기준(건)'], ['fsWriteDailyWarn', 'Firestore 일 쓰기 경고 기준(건)'],
  ['aiInPer1M', 'Gemini 입력 단가(100만 토큰당)'], ['aiOutPer1M', 'Gemini 출력 단가(100만 토큰당)'],
  ['aiDailyCallWarn', 'Gemini 일 호출 경고 기준(회)'], ['monthlyBudget', '월 예산 경고 기준(추정 비용)'],
];

export default function UsagePanel() {
  const store = useStore();
  const [u, setU] = useState(null);
  const [err, setErr] = useState('');
  const [cfg, setCfg] = useState(null);
  const load = () => api.get('/api/admin/usage').then((r) => { setU(r); setCfg({ currency: 'USD', ...(r.cost || {}) }); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <div className="notice warn">{err}</div>;
  if (!u) return <Spinner />;
  const c = u.cost || {}; const cur = c.currency || 'USD';
  const fsCost = (d) => (num(c.fsReadPer100k) == null || num(c.fsWritePer100k) == null ? null : (d.reads / 1e5) * num(c.fsReadPer100k) + (d.writes / 1e5) * num(c.fsWritePer100k));
  const aiCost = (d) => (num(c.aiInPer1M) == null || num(c.aiOutPer1M) == null ? null : ((d.tokensIn || 0) / 1e6) * num(c.aiInPer1M) + ((d.tokensOut || 0) / 1e6) * num(c.aiOutPer1M));
  const ai = u.ai || {}; const aiDays = (ai.recentDays || []).slice(-14);
  const ym = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  const monthFs = u.days.filter((d) => d.date.startsWith(ym)); const monthAi = (ai.recentDays || []).filter((d) => d.date.startsWith(ym));
  const sum = (arr, f) => arr.reduce((n, x) => (n == null || f(x) == null ? null : n + f(x)), 0);
  const priced = ['fsReadPer100k', 'fsWritePer100k', 'aiInPer1M', 'aiOutPer1M'].every((k) => num(c[k]) != null);
  const monthCost = !priced ? null : (() => { const a = sum(monthFs, fsCost); const b = sum(monthAi, aiCost); return a == null || b == null ? null : a + b; })();
  const last = u.days[u.days.length - 1];
  const warns = [];
  if (last && num(c.fsReadDailyWarn) != null && last.reads > num(c.fsReadDailyWarn)) warns.push(`${last.date} Firestore 읽기 ${last.reads.toLocaleString()}건 — 경고 기준 ${Number(c.fsReadDailyWarn).toLocaleString()}건 초과`);
  if (last && num(c.fsWriteDailyWarn) != null && last.writes > num(c.fsWriteDailyWarn)) warns.push(`${last.date} Firestore 쓰기 ${last.writes.toLocaleString()}건 — 경고 기준 초과`);
  if (num(c.aiDailyCallWarn) != null && (ai.today?.calls || 0) > num(c.aiDailyCallWarn)) warns.push(`오늘 Gemini 호출 ${ai.today.calls}회 — 경고 기준 ${c.aiDailyCallWarn}회 초과`);
  if (monthCost != null && num(c.monthlyBudget) != null && monthCost > num(c.monthlyBudget)) warns.push(`이번 달 추정 비용이 월 예산 경고 기준을 넘었습니다.`);
  if (ai.blockedUntil && ai.blockedUntil > new Date().toISOString()) warns.push(`Gemini 무료 사용량 초과 응답 — ${fmtDateTime(ai.blockedUntil)}까지 자동 분석 대기`);
  async function save() {
    try { await api.put('/api/settings', { costConfig: cfg }); await store.reload(); await load(); store.toast('저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div>
      <div className="notice info mb-16"><div><b>앱 내부 계측 추정치입니다.</b> 서버가 직접 센 Firestore 문서 읽기·쓰기와 Gemini 호출·토큰 수이며, 실제 청구액·잔여 무료 한도와 다를 수 있습니다. 정확한 값은 Firebase 콘솔(사용량·결제)과 Google AI Studio에서 확인하세요. 단가·경고 기준은 비워 두면 비용·한도를 추정하지 않습니다. 유료 API·유료 모델로 자동 전환하지 않습니다.</div></div>
      {warns.length > 0 && <div className="notice warn mb-16"><div><b>경고</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{warns.map((w) => <li key={w}>{w}</li>)}</ul></div></div>}
      <div className="stat-strip mb-16">
        <span>오늘 Firestore 읽기<b>{last ? last.reads.toLocaleString() : '기록 없음'}</b></span><span>쓰기<b>{last ? last.writes.toLocaleString() : '-'}</b></span><span>전체 로드<b>{last ? last.fullLoads : '-'}</b></span>
        <span>오늘 Gemini 호출<b>{ai.today?.calls || 0}</b></span><span>기존 결과 재사용<b>{ai.today?.reused || 0}</b></span><span>이번 달 추정 비용<b>{money(monthCost, cur)}</b></span>
      </div>
      <h3>Firestore (최근 {u.days.length}일)</h3>
      {u.days.length ? <div className="table-wrap mb-16"><table className="tbl compact"><thead><tr><th>날짜</th><th>읽기</th><th>쓰기</th><th>전체 로드</th><th>추정 비용</th><th>읽기 상위 기능</th></tr></thead><tbody>{[...u.days].reverse().map((d) => (
        <tr key={d.date}><td className="nowrap">{d.date}</td><td>{d.reads.toLocaleString()}</td><td>{d.writes.toLocaleString()}</td><td>{d.fullLoads}</td><td className="small">{money(fsCost(d), cur)}</td><td className="small">{d.features.slice(0, 3).map((f) => `${f.feature} ${f.r}`).join(', ')}</td></tr>))}</tbody></table></div> : <div className="small muted mb-16">아직 계측 기록이 없습니다(서버가 요청을 처리하면 1분 단위로 기록).</div>}
      {u.snapshot && <div className="small muted mb-16">초기 로딩 스냅샷: 자료 {u.snapshot.records}건 · {u.snapshot.chunks}개 묶음 · {Math.round((u.snapshot.bytes || 0) / 1024)}KB · 생성 {fmtDateTime(u.snapshot.at)} — 새로 접속할 때 문서 전체 대신 묶음 문서만 읽어 읽기 횟수를 줄입니다.</div>}
      <h3>Gemini AI (최근 {aiDays.length}일)</h3>
      {aiDays.length ? <div className="table-wrap mb-16"><table className="tbl compact"><thead><tr><th>날짜</th><th>호출</th><th>자동</th><th>수동</th><th>영향 분석</th><th>실패</th><th>재사용(호출 없음)</th><th>입력 토큰</th><th>출력 토큰</th><th>추정 비용</th></tr></thead><tbody>{[...aiDays].reverse().map((d) => (
        <tr key={d.date}><td className="nowrap">{d.date}</td><td>{d.calls || 0}</td><td>{d.auto || 0}</td><td>{d.manual || 0}</td><td>{d.impact || 0}</td><td>{d.fail ? <Badge cls="red">{d.fail}</Badge> : 0}</td><td>{d.reused || 0}</td><td>{d.tokensIn != null ? d.tokensIn.toLocaleString() : '기록 없음'}</td><td>{d.tokensOut != null ? d.tokensOut.toLocaleString() : '기록 없음'}</td><td className="small">{d.tokensIn == null ? '토큰 기록 없음' : money(aiCost(d), cur)}</td></tr>))}</tbody></table></div> : <div className="small muted mb-16">AI 호출 기록이 없습니다.</div>}
      <div className="small muted mb-16">최근 모델: {ai.lastModel || '-'} · 마지막 호출 {ai.lastAt ? fmtDateTime(ai.lastAt) : '-'}. 무료 등급 키를 쓰는 동안에는 청구가 발생하지 않는 것이 일반적이지만, 실제 과금 여부는 Google AI Studio의 결제 설정으로 확인해야 합니다.</div>
      <h3>단가·경고 기준</h3>
      <p className="small muted">공식 요금표·콘솔에서 확인한 값을 입력하세요. 시스템이 단가나 한도를 임의로 채우지 않습니다.</p>
      <div className="grid g2" style={{ gap: 8 }}>
        <label className="small">통화 <select className="input sm" value={cfg.currency} onChange={(e) => setCfg({ ...cfg, currency: e.target.value })}><option>USD</option><option>KRW</option></select></label>
        {FIELDS.map(([k, l]) => <label key={k} className="small">{l}<input className="input sm" inputMode="decimal" placeholder="미입력" value={cfg[k] ?? ''} onChange={(e) => setCfg({ ...cfg, [k]: e.target.value })} /></label>)}
      </div>
      <button className="btn primary mt-8" onClick={save}>저장</button>
    </div>
  );
}
