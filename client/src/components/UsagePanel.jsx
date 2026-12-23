// 2-F 사용량·비용 모니터링(관리자) — 앱 내부 계측 추정치. 단가·한도를 입력하지 않으면 비용·한도를 추정하지 않는다.
import { scaleTable, costTips, SCALE_ASSUME } from '@shared/scaleModel.js';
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
  ['storagePerGB', 'Storage 저장 단가(GB·월당)'],
];
const bytes = (b) => (b == null ? '-' : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)}GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)}MB` : `${Math.round(b / 1024)}KB`);
const PART = { firestore: 'Firestore', ai: 'Gemini', storage: 'Storage' };

// 3-I 비용 관리 요약(13개 항목). 실제 청구 정보는 연결되지 않았으므로 '확인 불가'로 두고 0원으로 표시하지 않는다.
function CostSummary({ s, cur }) {
  const store = useStore();
  const [st, setSt] = useState(null); const [busy, setBusy] = useState(false);
  const m = (v) => (v == null ? '확인 불가' : `${cur === 'KRW' ? '₩' : '$'}${Number(v).toFixed(cur === 'KRW' ? 0 : 4)}`);
  const last7 = s.daily.slice(-7);
  const loadStorage = async () => { setBusy(true); try { setSt(await api.get('/api/admin/usage/storage')); } catch (e) { store.toast(e.message, 'error'); } finally { setBusy(false); } };
  return (
    <div className="mb-16" data-testid="cost-summary">
      <h3>비용 관리 요약</h3>
      <div className="notice warn mb-8"><div><b>실제 청구 정보: 연결 안 됨</b> — {s.billing.note} 아래 값은 모두 <b>앱 내부 계측 추정치</b>이며, 단가가 비어 있으면 비용을 계산하지 않습니다(0원으로 표시하지 않음).</div></div>
      <div className="card card-b mb-8" data-testid="cost-alerts"><div className="card-title">경고·차단 현황 (50·80·100% 단계)</div>
        <div className="help">‘알림’은 알리기만 하고 실행을 막지 않습니다. ‘차단’은 실제로 새 AI 호출을 멈춘 항목입니다. 월 예산 단계는 입력한 단가 기반 앱 추정치이므로 차단하지 않습니다.</div>
        {(s.alerts || []).length ? <ul className="plain">{s.alerts.map((a) => <li key={a.key} data-testid={`cost-alert-${a.key}`} data-kind={a.kind}><Badge cls={a.kind === 'block' ? 'red' : 'orange'}>{a.kind === 'block' ? '차단' : '알림'}</Badge> {a.text}</li>)}</ul> : <div className="small muted">현재 경고·차단 없음{s.budget.ratio == null ? ' (월 예산 단계는 단가·예산 미입력으로 계산하지 않음)' : ''}</div>}
        <div className="small muted mt-8">월간 AI 호출: {s.month?.set ? `${s.month.used} / ${s.month.max}건 (${s.month.pct}%)` : `${s.month?.used ?? 0}건 · 월간 한도 미설정(환경설정 → 일반 → AI 기능별 사용 한도)`}</div></div>
      <div className="grid g2" style={{ gap: 12 }}>
        <div className="card card-b"><div className="card-title">① AI 일별 요청 현황 (최근 7일, 추정)</div>
          <table className="tbl compact"><thead><tr><th>날짜</th><th>요청</th><th>실패</th><th>⑦ 캐시 재사용</th></tr></thead><tbody>{last7.map((d) => <tr key={d.date}><td className="nowrap">{d.date.slice(5)}</td><td>{d.calls}</td><td>{d.fail}</td><td>{d.reused}</td></tr>)}</tbody></table>
          <div className="small muted">캐시 재사용: 오늘 {s.reuse.today}건 · 14일 {s.reuse.d14}건(AI 호출 없이 기존 결과 사용)</div></div>
        <div className="card card-b"><div className="card-title">② 모델별 토큰 사용량 (14일, 추정)</div>
          {s.models.length ? <table className="tbl compact"><thead><tr><th>모델</th><th>호출</th><th>입력</th><th>출력</th></tr></thead><tbody>{s.models.map((x) => <tr key={x.model}><td className="small">{x.model}</td><td>{x.calls}</td><td>{x.in.toLocaleString()}</td><td>{x.out.toLocaleString()}</td></tr>)}</tbody></table> : <div className="small muted">모델별 기록 없음(이번 단계부터 기록)</div>}</div>
        <div className="card card-b"><div className="card-title">③ 분석 유형별 사용량 (14일 / 오늘)</div>
          {s.kinds.length ? <table className="tbl compact"><tbody>{s.kinds.map((k) => <tr key={k.kind}><td>{k.label}</td><td>{k.calls}</td><td className="small muted">오늘 {k.today}</td></tr>)}</tbody></table> : <div className="small muted">기록 없음</div>}
          <div className="small mt-8">{s.limitUse.map((l) => <div key={l.key}>{l.label}: 오늘 {l.used} / 한도 {l.max}{l.pct != null ? ` (${l.pct}%)` : ''} {l.warn && <Badge cls="orange">경고 기준 도달</Badge>}</div>)}</div></div>
        <div className="card card-b"><div className="card-title">④ 문서 분석 · ⑤ 교육자료 · ⑥ 이미지 생성 (14일)</div>
          <div className="small">사내문서 법령 대조 {s.work.docAnalyses.reduce((n, d) => n + d.docimpact, 0)}건 · 준비서류 AI 점검 {s.work.docAnalyses.reduce((n, d) => n + d.certdoc, 0)}건</div>
          <div className="small">교육 PPT {s.work.edu.reduce((n, d) => n + d.ppt, 0)}건 · 웹툰·포스터·카드뉴스 등 {s.work.edu.reduce((n, d) => n + d.creative, 0)}건 (DEMO 제외, 생성일 기준)</div>
          <div className="small">이미지 생성 <b>{s.images.generated}건</b> — {s.images.note} (설정: {s.images.enabled ? '켜짐' : '꺼짐'}, 일일 한도 {s.images.daily})</div></div>
        <div className="card card-b"><div className="card-title">⑧ Firestore 읽기 · ⑨ 쓰기 추정량 (이번 달)</div>
          <div className="small">읽기 {s.firestore.monthReads.toLocaleString()}건 · 쓰기 {s.firestore.monthWrites.toLocaleString()}건</div><div className="small muted">{s.firestore.note}</div></div>
        <div className="card card-b"><div className="card-title">⑩ Storage 사용량</div>
          <div className="small">업로드 파일 {s.storage.files}개 · {bytes(s.storage.bytes)} <span className="muted">({s.storage.basis})</span></div>
          {st ? <div className="small">버킷 실측: {st.count}개 · {bytes(st.bytes)}{st.partial ? ' (일부만 조회)' : ''} — {Object.entries(st.byPrefix).map(([k, v]) => `${k} ${bytes(v)}`).join(', ')}</div> : <button className="btn xs mt-8" disabled={busy} onClick={loadStorage}>{busy ? '조회 중…' : '버킷 실측 조회(목록 조회 비용 발생)'}</button>}</div>
        <div className="card card-b"><div className="card-title">⑪ 예상 비용 · ⑫ 예산 대비 사용률 ({s.estimate.month})</div>
          <div className="small">{Object.entries(s.estimate.parts).map(([k, v]) => <span key={k} className="mr-8">{PART[k]} {m(v)}</span>)}</div>
          <div className="small">합계(추정): <b>{m(s.estimate.total)}</b> {s.estimate.missing.length > 0 && <span className="muted">— {s.estimate.note} (미입력: {s.estimate.missing.map((k) => PART[k]).join(', ')})</span>}</div>
          <div className="small">월 예산: {s.budget.monthly != null ? m(s.budget.monthly) : '미설정'} · 사용률: {s.budget.ratio != null ? `${s.budget.ratio}%` : '계산 불가'} {s.budget.step?.step ? <Badge cls={s.budget.step.tone === 'red' ? 'red' : 'orange'}>{s.budget.step.label} · 알림</Badge> : null}</div></div>
        <div className="card card-b"><div className="card-title">⑬ 최근 한도 초과 이력 (14일)</div>
          {s.hits.length ? <table className="tbl compact"><tbody>{s.hits.map((h) => <tr key={h.date + h.kind}><td className="nowrap">{h.date}</td><td>{h.label}</td><td>{h.count}회</td></tr>)}</tbody></table> : <div className="small muted">기록된 한도 초과 없음</div>}
          {s.lastLimit && <div className="small muted">마지막: {fmtDateTime(s.lastLimit.at)} · {s.lastLimit.reason}</div>}
          {s.blockedUntil && s.blockedUntil > new Date().toISOString() && <div className="small"><Badge cls="red">대기 중</Badge> {fmtDateTime(s.blockedUntil)}까지 Gemini 자동 대기(유료 전환 없음)</div>}</div>
      </div>
    </div>
  );
}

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
  for (const sp of u.features?.spikes || []) warns.push(`${sp.label} 오늘 ${sp.today}회 — 직전 7일 평균 ${sp.avg7}회의 2배 이상(급증)`);
  if (ai.blockedUntil && ai.blockedUntil > new Date().toISOString()) warns.push(`Gemini 무료 사용량 초과 응답 — ${fmtDateTime(ai.blockedUntil)}까지 자동 분석 대기`);
  async function save() {
    try { await api.put('/api/settings', { costConfig: cfg }); await store.reload(); await load(); store.toast('저장되었습니다.'); } catch (e) { store.toast(e.message, 'error'); }
  }
  return (
    <div>
      <div className="notice info mb-16"><div><b>앱 내부 계측 추정치입니다.</b> 서버가 직접 센 Firestore 문서 읽기·쓰기와 Gemini 호출·토큰 수이며, 실제 청구액·잔여 무료 한도와 다를 수 있습니다. 정확한 값은 Firebase 콘솔(사용량·결제)과 Google AI Studio에서 확인하세요. 단가·경고 기준은 비워 두면 비용·한도를 추정하지 않습니다. 유료 API·유료 모델로 자동 전환하지 않습니다.</div></div>
      {u.summary && <CostSummary s={u.summary} cur={cur} />}
      {warns.length > 0 && <div className="notice warn mb-16"><div><b>경고</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{warns.map((w) => <li key={w}>{w}</li>)}</ul></div></div>}
      {u.features && <div className="card mb-16" data-testid="usage-features"><div className="card-title">기능별 AI 호출 수(기록 기준)</div>
        {u.features.week.length === 0 ? <p className="small muted">최근 7일 기록된 AI 호출이 없습니다.</p> :
          <div className="table-wrap"><table className="tbl compact"><thead><tr><th>기능</th><th className="num">최근 7일</th><th className="num">최근 31일</th></tr></thead><tbody>
            {u.features.month.map((f) => <tr key={f.kind}><td>{f.label}</td><td className="num">{(u.features.week.find((w) => w.kind === f.kind)?.calls || 0).toLocaleString()}</td><td className="num">{f.calls.toLocaleString()}</td></tr>)}
          </tbody></table></div>}
        <p className="small muted">서버가 기록한 호출 수만 표시합니다(재사용·캐시는 호출로 세지 않음). 금액은 위 단가를 입력한 경우에만 추정합니다.</p></div>}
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
      <ScaleSim summary={u.summary} cost={c} />
    </div>
  );
}

// 4.5-O 절감 권장사항 + 규모별 모의분석(계산 모델, 실제 데이터 생성 없음)
function ScaleSim({ summary, cost }) {
  const rows = scaleTable(undefined, cost || {}); const tips = costTips(summary);
  const n = (v) => (v == null ? '단가 미입력' : v.toLocaleString());
  return (
    <div className="mt-16" data-testid="scale-sim">
      <h3>비용 절감 권장사항</h3>
      <ul className="small">{tips.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="small muted">회원별 AI 사용량은 회원 관리센터 → 정렬 '이번 달 AI 사용 많은 순'에서 확인합니다.</p>
      <h3>규모별 모의분석(추정)</h3>
      <p className="small muted">코드 구조와 4.3-B 에뮬레이터 측정 크기를 바탕으로 한 계산값입니다. 접속 비율 {SCALE_ASSUME.activeRate * 100}%·하루 피드 {SCALE_ASSUME.feedPerDay}회·회원당 스크랩 {SCALE_ASSUME.scrapsPerMember}건 등은 가정이며 운영 실측이 아닙니다. 개선 전 = 4.5-O 이전 구조, 개선 후 = 스크랩 캐시·회원 목록 페이지 나누기 적용.</p>
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>회원</th><th>수집자료</th><th>월 문서 읽기(개선 전→후)</th><th>읽기 비용(전→후)</th><th>사내 첫 화면 전송량</th><th>회원 목록 응답(전→후)</th><th>주의</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={`${r.members}-${r.items}`}><td>{r.members.toLocaleString()}</td><td>{r.items.toLocaleString()}</td><td>{r.monthReads.before.toLocaleString()} → {r.monthReads.after.toLocaleString()}</td><td>{n(r.readCost.before)} → {n(r.readCost.after)}</td><td>{(r.bootstrapKB / 1024).toFixed(1)}MB</td><td>{r.memberListKB.before}KB → {r.memberListKB.after}KB</td><td className="small">{r.warn.join(' · ') || '-'}</td></tr>)}</tbody></table></div>
    </div>
  );
}
