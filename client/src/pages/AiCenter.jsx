import React, { useState, useEffect } from 'react';
import { api } from '../api.js';
import { useStore, navigate } from '../store.jsx';
import { addDays, kstToday, kstDate, fmtDateTime } from '../util.js';
import { PageHead, Badge } from '../components/ui.jsx';
import { AI_STATES, aiStateOf } from '@shared/aiState.js';
import { availableLabel } from '@shared/aiAvailable.js';
import './AiCenter.css';

const labels = { law:'법령 변경', fresh:'오늘 신규', backlog:'누적 자료', impact:'당사 영향',
  morning:'오전 정기 분석', midday:'낮 정기 분석', afternoon:'오후 정기 분석', cron:'정기 분석', all:'균형 처리', spill:'잔여 한도 활용', select:'선택 분석' };
const shares = { law:4, fresh:4, backlog:4, impact:3 };
const reason = r => r.running ? (Date.parse(r.deadline)<Date.now()?'종료 응답 없음 · 시간 초과 여부 확인':'실행 중')
  : r.stoppedBy || (r.reflectFailed?'초안 반영 확인 필요':r.failed?'일부 실패':'완료');

function Trend({ usage }) {
  const [period,setPeriod] = useState(7);
  const days = Array.from({length:period},(_,i)=>addDays(kstToday(),i-period+1));
  const points = days.map(d=>usage.recentDays.find(x=>x.date===d)?.auto || 0);
  const peak = Math.max(1,...points);
  return <section className="card card-b">
    <div className="row"><h3 className="grow">자동 분석 요청 추이</h3>
      {[7,30].map(n=><button key={n} className={'btn sm '+(period===n?'primary':'')} onClick={()=>setPeriod(n)}>{n}일</button>)}
    </div>
    <p className="small muted">총 {points.reduce((a,b)=>a+b,0)}회 · 실패와 예약 포함 · 한국 시간</p>
    <div className="ai-bars">{days.map((d,i)=><div key={d} title={d+' · '+points[i]+'회'}>
      <small>{points[i]||''}</small><i style={{height:Math.max(2,points[i]*76/peak),opacity:points[i]?1:0.2}}/>
    </div>)}</div>
    <div className="row small muted"><span className="grow">{days[0]}</span>{days.at(-1)}</div>
  </section>;
}

const PRI={긴급:4,중요:3,일반:2,참고:1};
function StatusPanel({ data }) {
  const { states:st, stats, api:a, tokens:t, cost, lastDoneAt, nextCronAt, failReasons } = data;
  const cell=(label,v,testid,sub)=><div className="ai-stat" data-testid={testid}><span className="small muted">{label}</span><b>{v}</b>{sub&&<span className="small muted">{sub}</span>}</div>;
  const apiState=!a.configured?<Badge cls="orange">설정 미완료</Badge>:a.paused?<Badge cls="gray">자동 분석 일시 중지</Badge>:a.verified?<Badge cls="green">설정됨 · 최근 호출 기록 있음</Badge>:<Badge cls="orange">설정됨 · 호출 기록 없음(연결 미확인)</Badge>;
  return <section className="card card-b" data-testid="ai-status-panel"><h3>분석 상태 현황</h3>
    <div className="ai-stats">
      {cell('전체 수집자료',st.target+st.excluded,'ai-st-total','수집함 전체(제외 포함)')}
      {cell('AI 분석 대상',st.target,'ai-st-target','제외 자료 뺀 전체')}
      {cell('분석 완료',st.done,'ai-st-done')}
      {cell('미분석',st.unanalyzed,'ai-st-unanalyzed','대기+한도 대기+설정 미완료+재분석 필요')}
      {cell('분석 실패',st.fail,'ai-st-fail')}
      {cell('분석 제외',st.excluded,'ai-st-excluded')}
      {cell('오늘 분석',stats.analyzedToday,'ai-st-today','재사용 제외')}
      {cell('최근 분석 완료',lastDoneAt?fmtDateTime(lastDoneAt):'없음','ai-st-last')}
      {cell('다음 정기 분석',fmtDateTime(nextCronAt),'ai-st-next','07:30 · 11:30 · 16:30 KST 목표(지연 가능)')}
    </div>
    <div className="row mt-8" style={{flexWrap:'wrap',gap:6}}>{Object.entries(AI_STATES).filter(([k])=>k!=='running'&&st[k]).map(([k,v])=><span key={k} title={v.help}><Badge cls={v.cls}>{v.label} {st[k]}</Badge></span>)}</div>
    <div className="ai-api mt-8 small"><div>AI API 연결: {apiState} · 모델 {a.model||'-'}{a.lastModel&&a.lastModel!==a.model?` (최근 사용 ${a.lastModel})`:''} · 최근 호출 {a.lastAt?fmtDateTime(a.lastAt):'없음'} · 오늘 호출 {a.todayCalls}회(실패 {a.todayFail})</div>
      <div>사용 토큰: 분석 1건 평균 {t.avgIn!=null?`입력 ${t.avgIn.toLocaleString()} · 출력 ${t.avgOut.toLocaleString()}`:'기록 없음'}{t.samples?` (최근 ${t.samples}건)`:''} · 오늘 입력 {t.todayIn.toLocaleString()} · 출력 {t.todayOut.toLocaleString()}</div>
      <div>오늘 예상 비용: {cost.rated?<b>{cost.amount} <span className="muted">({cost.basis}) — 앱 추정치, 실제 청구액 아님</span></b>:<span className="muted">{cost.note}</span>}</div></div>
    {Object.keys(failReasons).length>0&&<details className="mt-8"><summary className="small"><b>분석 실패 원인</b></summary><ul className="plain small">{Object.entries(failReasons).map(([k,n])=><li key={k}>{n}건 — {k}</li>)}</ul></details>}
  </section>;
}


// 4.5-D 지표 분리: 정상적인 한도 도달은 장애가 아니다
function RatesPanel({ rates, flow }) {
  const v = (x, unit = '%') => x == null ? '—' : `${x}${unit}`;
  const items = [
    ['예약 실행 성공률', v(rates.scheduledSuccess), `정기 분석 ${rates.scheduledRuns}회 · 한도 도달 포함`],
    ['한도 도달률', v(rates.limitReached), '하루·시간대 한도로 멈춘 비율(정상 동작)'],
    ['정상 분석 성공률', v(rates.analysisSuccess), `분석 ${rates.basis.analyzed} · 실패 ${rates.basis.runFailed}`],
    ['API 오류율', v(rates.apiErrorRate), `무료 한도 거부 ${rates.quotaRejects}회 제외`],
    ['재사용률', v(rates.reuseRate), `재사용 ${rates.basis.reused}건 · AI 호출 없음`],
    ['대기열 감소율', v(rates.queueReduction), '최근 7일 첫날 대비(음수 = 증가)'],
    ['수집 성공률', v(rates.collectSuccess), '자동 수집처 최근 실행 기준'],
    ['평균 실행 지연', v(rates.avgDelayMin, '분'), '예정 시각 대비 시작'],
  ];
  const w = flow.week;
  const growing = w.ready && w.inflow > w.done;
  return <section className="card card-b" data-testid="ai-rates"><h3>운영 지표</h3>
    {growing && <div className="notice warn small" data-testid="ai-backlog-warn">최근 7일 유입 {w.inflow}건이 처리 {w.done}건보다 많습니다. 현재 처리량으로는 대기자료를 해소하기 어렵습니다(하루 한도 또는 분석 대상 기준 조정 검토).</div>}
    <div className="ai-stats">{items.map(([k, val, sub]) => <div key={k} className="ai-stat"><span className="small muted">{k}</span><b>{val}</b><span className="small muted">{sub}</span></div>)}</div>
    <p className="small muted">기록이 없으면 —로 표시합니다. 성공률은 서버 실행 기록(최근 100회)과 일별 사용량으로 계산합니다.</p>
  </section>;
}

// 4.5-B 대기열 8분류와 우선순위 산정 근거
function BoardPanel({ board, nav }) {
  const [open, setOpen] = useState('urgent');
  const order = ['urgent', 'important', 'fresh', 'backlog', 'changed', 'hold', 'fail', 'excluded'];
  const b = board[open];
  return <section className="card card-b" data-testid="ai-board"><h3>분석 대기열 구분 · 우선순위</h3>
    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{order.map((k) => <button key={k} data-testid={`ai-board-${k}`} className={'btn sm ' + (open === k ? 'primary' : '')} onClick={() => setOpen(k)}>{board[k].label} {board[k].count}</button>)}</div>
    <div className="table-wrap mt-8"><table className="tbl compact"><thead><tr><th>자료</th><th>점수</th><th>산정 근거</th></tr></thead><tbody>
      {b.items.map((x) => <tr key={x.id}><td><button className="btn xs" onClick={() => nav('/inbox/' + x.id)}>{x.code || '#' + x.id}</button> {x.title}{x.hold && <div className="small muted">보류 사유: {x.hold}</div>}</td>
        <td className="nowrap"><b>{x.score}</b></td><td className="small">{x.reasons.join(' · ') || '가점 없음'}</td></tr>)}
    </tbody></table>{!b.items.length && <p className="small muted">해당 자료가 없습니다.</p>}</div>
    <p className="small muted">점수는 대기열 정렬에만 쓰며 자료의 중요도 값을 바꾸지 않습니다. 같은 중요도 안에서 법령·시행일 임박·중대재해·감독·위험성평가·관심 업종·공식기관·최신성·장기 대기 순으로 가점합니다. 상위 8건 표시.</p>
  </section>;
}

// 4.5-C 시간대 배분(관리자 설정)
// 5-R AI 답변 품질(업무비서 답변 기록·평가·오류 신고 검토) — 신뢰도 백분율은 만들지 않음
function QualityPanel() {
  const store = useStore(); const [q, setQ] = useState(null); const [err, setErr] = useState('');
  const load = () => api.get('/api/admin/ai-quality').then(setQ).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <section className="card card-b small muted" data-testid="ai-quality">AI 답변 품질: 불러오지 못했습니다({err}).</section>;
  if (!q) return null;
  const s = q.stats; const pct = (v) => (v == null ? '기록 없음' : `${v}%`);
  const setSt = async (id, status) => { try { await api.patch(`/api/admin/ai-quality/${id}`, { status }); store.toast('검토 상태를 바꿨습니다.'); load(); } catch (e) { store.toast(e.message, 'error'); } };
  return <section className="card card-b" data-testid="ai-quality"><h3>AI 답변 품질 · 최근 {q.days}일(업무비서)</h3>
    <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
      <span>AI 답변 {s.answers}건</span><span>생성 실패율 {pct(s.failRate)}</span><span>재사용률 {pct(s.reuseRate)}</span>
      <span title="근거 표시 없음·자료에 없는 법령명·조문·날짜 등으로 검증에서 뺀 문장의 비율">검증 제외 문장 비율 {pct(s.dropRate)}</span>
      <span>평가: 도움됨 {s.feedback.good} · 도움 안 됨 {s.feedback.bad} · 오류 신고 {s.feedback.report} · 수정 요청 {s.feedback.fix}</span>
    </div>
    {Object.keys(s.reasons).length > 0 && <p className="small muted">제외 사유: {Object.entries(s.reasons).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>}
    <p className="small muted">수치는 저장된 답변 기록에서 계산한 실제 값이며 정답률·신뢰도가 아닙니다. 질문자 계정은 표시하지 않습니다.</p>
    {q.review.length === 0 ? <p className="small muted">검토할 오류 신고·수정 요청이 없습니다.</p> :
      <div className="table-wrap"><table className="tbl compact"><thead><tr><th>접수</th><th>종류</th><th>질문</th><th>내용</th><th>상태</th></tr></thead><tbody>
        {q.review.map((f) => <tr key={f.id}><td>{fmtDateTime(f.at)}</td><td>{f.kind}</td><td>{f.question}</td><td className="small">{f.note || '-'}</td>
          <td><select className="input" value={f.status} onChange={(e) => setSt(f.id, e.target.value)} aria-label="검토 상태">{q.statuses.map((x) => <option key={x}>{x}</option>)}</select></td></tr>)}
      </tbody></table></div>}
  </section>;
}

function SlotPanel({ plan, used, onSave, busy }) {
  const [f, setF] = useState(null);
  const names = { morning: '07:30', midday: '11:30', afternoon: '16:30', urgent: '긴급 예비' };
  return <section className="card card-b" data-testid="ai-slots"><h3>시간대별 자동 분석 배분</h3>
    <div className="ai-stats">{Object.keys(names).map((k) => <div key={k} className="ai-stat"><span className="small muted">{names[k]}</span><b>{plan[k]}건</b>
      {k !== 'urgent' && <span className="small muted">지금 쓸 수 있는 몫 {plan.allowance[k]}건</span>}</div>)}</div>
    <p className="small muted">하루 한도 {plan.limit}건 · 오늘 사용 {used}건. 미사용분은 같은 날 다음 시간대로 이월되고, 긴급 예비분은 긴급자료가 있을 때만 앞 시간대에서 씁니다. 마지막 시간대는 남은 몫을 모두 씁니다. 하루 한도는 넘지 않습니다. {plan.custom ? '관리자 설정 비율 적용 중.' : '기본 비율(7·4·3·1) 적용 중.'}</p>
    {!f ? <button className="btn sm" data-testid="ai-slot-edit" onClick={() => setF({ morning: plan.morning, midday: plan.midday, afternoon: plan.afternoon, urgent: plan.urgent })}>배분 비율 변경</button>
      : <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{Object.keys(names).map((k) => <label key={k} className="small">{names[k]} <input type="number" min="0" max="15" style={{ width: 64 }} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        <button className="btn sm primary" disabled={busy} data-testid="ai-slot-save" onClick={() => onSave(f).then(() => setF(null))}>저장</button>
        <button className="btn sm" onClick={() => onSave(null).then(() => setF(null))}>기본값</button>
        <button className="btn sm" onClick={() => setF(null)}>취소</button>
        <span className="small muted">입력값은 비율로 쓰며 하루 한도에 맞춰 조정됩니다.</span></div>}
  </section>;
}

function SelectPanel({ data, busy, load, setNotice }) {
  const store=useStore();
  const [tab,setTab]=useState('wait'), [sel,setSel]=useState([]), [est,setEst]=useState(null);
  const env={};
  const pool=store.list('inbox').filter(r=>!r.demo && r.data.status!=='제외');
  const lists={
    wait: pool.filter(r=>r.data.aiStatus==='대기'),
    fail: pool.filter(r=>r.data.aiStatus==='실패'),
    changed: pool.filter(r=>aiStateOf(r.data,env)==='changed'),
  };
  const rows=lists[tab].slice().sort((a,b)=>(PRI[b.data.priority]||0)-(PRI[a.data.priority]||0)||String(b.data.collectedAt||'').localeCompare(String(a.data.collectedAt||''))).slice(0,60);
  const toggle=id=>{setEst(null);setSel(x=>x.includes(id)?x.filter(y=>y!==id):x.length>=5?x:[...x,id]);};
  async function estimate(){ try{ setEst(await api.post('/api/ai/center/estimate',{ids:sel})); }catch(e){store.toast(e.message,'error');} }
  async function runSel(){
    const e=est||await api.post('/api/ai/center/estimate',{ids:sel});
    setEst(e);
    if(!e.calls && !e.reuse){store.toast('분석할 자료가 없습니다(제외·보류·이미 완료).','error');return;}
    const ok=await store.confirm(`선택 ${e.selected}건 · 새 AI 호출 예상 ${e.calls}건 · 재사용 ${e.reuse}건 · 제외 ${e.skip.length}건\n오늘 남은 자동 분석 ${e.left}건${e.overLimit?' — 한도를 넘는 자료는 내일로 넘어갑니다':''}.\n${e.cost.rated?`예상 비용 ${e.cost.amount} (앱 추정)`:e.cost.note}\nGemini 무료 등급 사용량이 발생하고 검토 전 초안이 저장됩니다. 실행할까요?`,{ok:'선택 분석 실행'});
    if(!ok)return;
    await load(async()=>{const r=await api.post('/api/ai/center/run',{ids:sel,confirm:true}); setSel([]); setEst(null); setNotice(`선택 분석: 분석 ${r.analyzed}건 · 재사용 ${r.reused||0}건 · 실패 ${r.failed||0}건 · ${r.stoppedBy||'완료'}${r.availableAt?` · 다음 사용 가능 ${availableLabel(r.availableAt)}`:''}`);});
  }
  return <section className="card card-b" data-testid="ai-select-panel"><h3>선택 분석·재분석</h3>
    <p className="small muted">자료를 골라(최대 5건) 예상 호출 건수를 확인한 뒤 실행합니다. 이미 분석했고 원문이 바뀌지 않은 자료는 다시 호출하지 않습니다. 개별 자료는 수집함 상세의 [AI 분석]으로도 실행할 수 있습니다.</p>
    <div className="row" style={{flexWrap:'wrap',gap:6}}>
      {Object.entries({wait:'미분석(대기)',fail:'분석 실패',changed:'재분석 필요'}).map(([k,l])=><button key={k} data-testid={`ai-sel-tab-${k}`} className={'btn sm '+(tab===k?'primary':'')} onClick={()=>{setTab(k);setSel([]);setEst(null);}}>{l} {lists[k].length}</button>)}
      <span className="grow"/>
      <button className="btn sm" disabled={busy||!sel.length} onClick={estimate} data-testid="ai-sel-estimate">예상 확인</button>
      <button className="btn sm primary" disabled={busy||!sel.length} onClick={runSel} data-testid="ai-sel-run">선택 분석 실행 ({sel.length})</button>
      {tab==='changed'&&lists.changed.length>0&&<button className="btn sm" disabled={busy} data-testid="ai-requeue-changed" onClick={async()=>{const p=await api.post('/api/ai/center/requeue-changed',{});if(await store.confirm(`재분석 필요 ${p.count}건을 대기열에 다시 등록합니다(즉시 분석하지 않음). 계속할까요?`))load(async()=>{const r=await api.post('/api/ai/center/requeue-changed',{confirm:true});setNotice(`재분석 필요 ${r.count}건을 대기열에 등록했습니다.`);});}}>전체 대기 등록</button>}
    </div>
    {est&&<div className="notice info mt-8 small" data-testid="ai-sel-estimate-box">새 호출 예상 {est.calls}건 · 재사용 {est.reuse}건 · 제외 {est.skip.length}건 · 오늘 남은 한도 {est.left}건{est.overLimit?' (한도 초과분은 다음 날)':''}<br/>토큰: {est.tokens.in!=null?`입력 약 ${est.tokens.in.toLocaleString()} · 출력 약 ${est.tokens.out.toLocaleString()}`:'추정 불가'} — {est.tokens.basis}<br/>비용: {est.cost.rated?`약 ${est.cost.amount} (앱 추정)`:est.cost.note}{est.skip.length>0&&<ul className="plain">{est.skip.map(x=><li key={x.id}>{store.get(x.id)?.code||x.id}: {x.why}</li>)}</ul>}</div>}
    <div className="table-wrap mt-8"><table className="tbl compact"><tbody>{rows.map(r=><tr key={r.id}>
      <td className="chk"><input type="checkbox" aria-label="선택" checked={sel.includes(r.id)} disabled={!sel.includes(r.id)&&sel.length>=5} onChange={()=>toggle(r.id)}/></td>
      <td className="nowrap"><button className="btn xs" onClick={()=>navigate('/inbox/'+r.id)}>{r.code}</button></td>
      <td>{r.data.priority&&<Badge v={r.data.priority}/>} {r.data.title}{tab==='fail'&&r.data.aiError&&<div className="small muted">{String(r.data.aiError).slice(0,120)}</div>}</td>
      <td className="hide-sm small nowrap">{r.data.collectedAt||''}</td></tr>)}</tbody></table>
      {!rows.length&&<p className="small muted">해당 자료가 없습니다.</p>}{lists[tab].length>60&&<p className="small muted">우선순위 순 상위 60건만 표시합니다.</p>}</div>
  </section>;
}

export default function AiCenter(){
  const store=useStore();
  const [data,setData]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [notice,setNotice]=useState(''), [view,setView]=useState('hold');
  async function load(action){
    if(busy)return;
    setBusy(true); setError('');
    try {
      if(action){setNotice('');await action();await store.sync();}
      setData(await api.get('/api/ai/center'));
    } catch(e){setError(e.message+' · 새로고침으로 처리 결과를 확인하세요.');}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(store.isAdmin)load();},[store.isAdmin]);
  if(!store.isAdmin)return <div className="notice warn">관리자만 볼 수 있습니다.</div>;
  const head=<PageHead title="AI 자동 분석 관리센터" crumb="02. 산업안전보건 정보 모니터링" desc="매일 06:10 수집 · 07:30, 11:30, 16:30 별도 분석 · 한국 시간 기준 목표">
    <button className="btn" onClick={()=>navigate('/inbox?tab=aiwait')}>수집함</button>
    <button className="btn" disabled={busy} onClick={()=>load()}>{busy?'처리 중…':'새로고침'}</button>
  </PageHead>;
  const alert=error && <div role="alert" className="notice warn">{error}</div>;
  if(!data)return <>{head}{alert}</>;
  const {counts,stats,usage,limit,runs,enabled,hold,duplicates,failed}=data;
  const used=usage.today.auto||0, left=Math.min(data.monthlyLeft ?? Infinity, Math.max(0,limit-used));
  const blocked=Date.parse(usage.blockedUntil)>Date.now();
  const running=runs.some(r=>r.running && Date.parse(r.deadline)>Date.now());
  const disabled=busy || running || !left || blocked || !enabled;
  const {week,month,current,series,average,max:oldest,long,excluded}=data.flow;
  async function run(mode){
    const max=Math.min(5,left);
    if(!await store.confirm(labels[mode]+' · 자동 분석 한도 안에서 최대 '+max+'건을 요청합니다. Gemini 사용량이 발생하고 운영 자료에 검토 전 초안이 저장됩니다. 계속할까요?'))return;
    await load(async()=>{
      const r=await api.post(mode==='impact'?'/api/impact-queue/run':'/api/ai/queue/run',{mode,max});
      setNotice('분석 '+r.analyzed+'건 · 재사용 '+(r.reused||0)+'건 · '+reason(r));
    });
  }
  const lists={hold,duplicates,failed:failed.map(id=>({id}))};
  const item=id=><button className="btn sm" onClick={()=>navigate('/inbox/'+id)}>{store.get(id)?.code||'#'+id}</button>;
  return <div className="ai-center">{head}{alert}
    {notice && <div role="status" className="notice info">{notice}</div>}
    <section className="ai-quota">
      <div className="grow"><div>오늘 자동 분석 · {used} / {limit}건 사용</div>
        <strong>{left}건 남음</strong>{data.monthlyLeft != null && <span> · 전체 AI 월 잔여 {data.monthlyLeft}회</span>}<progress max={limit||1} value={used}/>
        <div>{!enabled?'연결과 자동 분석 설정을 확인하세요':blocked?'무료 한도 대기 · '+fmtDateTime(usage.blockedUntil):running?'분석 실행 중':data.monthlyLeft===0?'월간 AI 한도 도달':!left?'일일 한도 도달':'신규 중요자료·누적·법령을 순환 처리합니다'}</div>
      </div>
      <div className="col" style={{gap:6}}>
        <button className="btn" disabled={disabled} onClick={()=>run('all')}>균형 처리 · 최대 5건</button>
        <button className="btn sm" data-testid="ai-pause" disabled={busy} onClick={async()=>{const paused=!data.api.paused; if(await store.confirm(paused?'정기 자동 분석을 일시 중지합니다(수집은 계속). 계속할까요?':'정기 자동 분석을 다시 켭니다. 계속할까요?'))load(async()=>{await api.post('/api/ai/center/pause',{paused});setNotice(paused?'자동 분석을 일시 중지했습니다.':'자동 분석을 재개했습니다.');});}}>{data.api.paused?'자동 분석 재개':'자동 분석 일시 중지'}</button>
        {running&&<button className="btn sm" data-testid="ai-stop" onClick={async()=>{const r=await api.post('/api/ai/center/stop',{});setNotice(r.message);}}>실행 중 작업 중지</button>}
      </div>
    </section>
    <StatusPanel data={data}/>
    {data.rates && <RatesPanel rates={data.rates} flow={data.flow}/>}
    {data.board && <BoardPanel board={data.board} nav={navigate}/>}
    <QualityPanel/>
    {data.slotPlan && <SlotPanel plan={data.slotPlan} used={used} busy={busy} onSave={(f)=>load(async()=>{await api.put('/api/settings',{aiSlotPlan:f}); setNotice(f?'시간대 배분 비율을 저장했습니다.':'기본 배분(7·4·3·1)으로 되돌렸습니다.');})}/>}
    {data.stalePrompt>0 && <div className="notice info small" data-testid="ai-stale-prompt">이전 분석 기준으로 만든 결과 {data.stalePrompt}건이 있습니다(현재 기준 {data.promptVer}). 자동으로 다시 호출하지 않으며, 필요한 자료만 선택 분석으로 재검토하세요.</div>}
    <div className="row"><b>수집함 {stats.total}건</b> · 누적 완료 {stats.completed}건 · 오늘 수집 {stats.newToday}건 · 오늘 신규 분석 {stats.analyzedToday}건 (재사용 제외)</div>
    <div className="ai-lanes">{Object.keys(shares).map(k=><section key={k} className="card card-b">
      <b>{labels[k]}</b><strong>{counts[k]}건</strong>
      <p className="small muted">오늘 요청 {usage.today.slots?.[k]||0}건 · 기본 배정 {shares[k]}건</p>
      <button className="btn sm" disabled={disabled || (!counts[k] && k!=='impact')} onClick={()=>run(k)}>{k==='impact'?'영향 분석 실행':'우선 처리'}</button>
    </section>)}</div>
    <section className="card">
      <h3>대기 흐름 · 수집함 기준</h3>
      {usage.today.pendingCount>0&&<p className="notice warn">처리 중 또는 결과 미확인 {usage.today.pendingCount}건 · 결과 저장 전에는 다시 호출하지 마세요. 종료 기록이 없으면 당일 자동 재시도를 보류합니다.</p>}
      <p>오늘 유입 {current.inflow}건 · 분석 {current.done-current.reuse}건 · 재사용 {current.reuse}건 · 현재 제외 {excluded}건 · 대기 평균 {average??'—'}일 / 최장 {oldest??'—'}일</p>
      <p>오늘 자동 요청 {used}회 · 남은 자동 {left}회 / 월간 {data.monthlyLeft??'미설정'} · 지연 사유 {runs[0]?.stoppedBy||'기록 없음'}</p>
      {[week,month].map((x,i)=><div key={x.from}>{x.from} ~ {x.to} · {x.ready?<span>일평균 유입 {(x.inflow/(i?30:7)).toFixed(2)} / 완료 {(x.done/(i?30:7)).toFixed(2)} · 순증감 {x.inflow-x.done}건</span>:'자료 부족'} · {x.estimate}</div>)}
      <p className="small muted">현재 남아 있는 자료로 추정합니다. 대기 ÷ (하루 완료 − 유입), 올림. 재사용 포함, 삭제·제외 제외. 아래는 하루 마지막 실행 대기와 오늘 현재값입니다. —는 기록 없음입니다.</p>
      <div className="row" style={{flexWrap:'wrap'}}>{series.map(x=><div key={x.day}>{x.day.slice(5)} <meter min="0" max={Math.max(1,...series.map(y=>y.wait||0))} value={x.wait||0}/> {x.wait??'—'}</div>)}</div>
      <details><summary>15일 이상 장기 대기 {long.length}건 · 30일 초과 중 최장 대기 우선 배정</summary>{long.slice(0,30).map(x=><div key={x.id}>자료 #{x.id} · {x.days}일</div>)}</details>
    </section>
    <p className="small muted">수집함 대기 {counts.fresh+counts.backlog+hold.length}건 중 보류 {hold.length}건 · 예상 해소 {week.estimate}.
    일일 15건 기준이며 빈 몫은 다른 분야에 배정합니다. 실제 요청은 시간과 공급자 할당량에 따라 줄어듭니다. 분야별 기록은 관리센터 도입 이후부터 집계합니다.</p>
    <SelectPanel data={data} busy={busy} load={load} setNotice={setNotice}/>
    <Trend usage={usage}/>
    <section className="card card-b"><h3>실행 이력과 중단 사유</h3>
      <div className="table-wrap"><table className="tbl"><thead><tr>{['시작','구분','법령','신규','누적','영향','재사용','실패','소요','결과'].map(s=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{runs.map(r=><tr key={r.owner}><td>{fmtDateTime(r.at)}</td><td>{labels[r.mode]}</td>
          <td>{r.law||0}</td><td>{r.fresh||0}</td><td>{r.backlog||0}</td><td>{r.mode==='impact'?r.analyzed||0:0}</td>
          <td>{r.reused||0}</td><td>{r.failed||0}</td><td>{r.running?'—':r.seconds+'초'}</td><td>{reason(r)}{r.pairs?' · 뉴스 '+r.pairs+'쌍':''}</td></tr>)}</tbody>
      </table></div>{!runs.length&&<p>배포 후 첫 실행부터 최근 100회가 표시됩니다.</p>}
    </section>
    <section className="card card-b"><h3>수집 자료 검토</h3>
      <div className="row">{Object.entries({hold:'보류',duplicates:'중복 후보',failed:'실패'}).map(([key,label])=>
        <button key={key} className={'btn sm '+(view===key?'primary':'')} onClick={()=>setView(key)}>{label} {lists[key].length}</button>)}</div>
      <p className="small muted">원문과 첨부파일을 확인하세요. 후보는 자동 삭제되지 않습니다. 재등록은 다음 분석을 위해 대기 상태로만 변경합니다.</p>
      {lists[view].map(r=><div key={r.id} className="row ai-review">{item(r.id)}{r.other&&item(r.other)}
        <span className="grow">{store.get(r.id)?.data.title}</span>
        {r.reason || (r.other?(r.exact?'동일 내용 · 재사용 후보':'유사 제목 · 원문 비교'):<button className="btn sm" disabled={busy} onClick={async()=>{
          if(await store.confirm('실패 자료를 대기열에 다시 등록할까요?'))load(async()=>{await api.post('/api/inbox/bulk',{ids:[r.id],action:'queue'});setNotice('대기열에 다시 등록했습니다.');});
        }}>다시 등록</button>)}</div>)}
      {!lists[view].length&&<p>검토할 자료가 없습니다.</p>}
    </section>
  </div>;
}
