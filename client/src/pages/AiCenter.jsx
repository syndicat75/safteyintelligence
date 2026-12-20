import React, { useState, useEffect } from 'react';
import { api } from '../api.js';
import { useStore, navigate } from '../store.jsx';
import { addDays, kstToday, kstDate, fmtDateTime } from '../util.js';
import { PageHead } from '../components/ui.jsx';
import './AiCenter.css';

const labels = { law:'법령 변경', fresh:'오늘 신규', backlog:'누적 자료', impact:'당사 영향',
  cron:'정기 분석', all:'균형 처리', spill:'잔여 한도 활용' };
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
  const head=<PageHead title="AI 자동 분석 관리센터" crumb="02. 산업안전보건 정보 모니터링" desc="매일 06:10 정기 수집 후 실행 · 한국 시간">
    <button className="btn" onClick={()=>navigate('/inbox?tab=aiwait')}>수집함</button>
    <button className="btn" disabled={busy} onClick={()=>load()}>{busy?'처리 중…':'새로고침'}</button>
  </PageHead>;
  const alert=error && <div role="alert" className="notice warn">{error}</div>;
  if(!data)return <>{head}{alert}</>;
  const {counts,stats,usage,limit,runs,enabled,hold,duplicates,failed}=data;
  const used=usage.today.auto||0, left=Math.max(0,limit-used);
  const blocked=Date.parse(usage.blockedUntil)>Date.now();
  const running=runs.some(r=>r.running && Date.parse(r.deadline)>Date.now());
  const disabled=busy || running || !left || blocked || !enabled;
  const week=runs.filter(r=>kstDate(r.at)>=addDays(kstToday(),-6));
  const pastDays=new Set(week.map(r=>kstDate(r.at))).size;
  const processed=week.reduce((sum,r)=>sum+(r.backlog||0),0);
  const estimate=processed && pastDays>=2 ? Math.ceil(counts.backlog*pastDays/processed) : null;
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
        <strong>{left}건 남음</strong><progress max={limit||1} value={used}/>
        <div>{!enabled?'연결과 자동 분석 설정을 확인하세요':blocked?'무료 한도 대기 · '+fmtDateTime(usage.blockedUntil):running?'분석 실행 중':!left?'일일 한도 도달':'법령·신규·누적을 번갈아 처리합니다'}</div>
      </div>
      <button className="btn" disabled={disabled} onClick={()=>run('all')}>균형 처리 · 최대 5건</button>
    </section>
    <div className="row"><b>수집함 {stats.total}건</b> · 누적 완료 {stats.completed}건 · 오늘 수집 {stats.newToday}건 · 오늘 신규 분석 {stats.analyzedToday}건 (재사용 제외)</div>
    <div className="ai-lanes">{Object.keys(shares).map(k=><section key={k} className="card card-b">
      <b>{labels[k]}</b><strong>{counts[k]}건</strong>
      <p className="small muted">오늘 요청 {usage.today.slots?.[k]||0}건 · 기본 배정 {shares[k]}건</p>
      <button className="btn sm" disabled={disabled || (!counts[k] && k!=='impact')} onClick={()=>run(k)}>{k==='impact'?'영향 분석 실행':'우선 처리'}</button>
    </section>)}</div>
    <p className="small muted">수집함 대기 {counts.fresh+counts.backlog+hold.length}건 중 보류 {hold.length}건 · 누적 소진 예상 {estimate?estimate+'일 (최근 7일 실행일 평균, 새 유입 제외)':'산정 자료 부족'}.
    일일 15건 기준이며 빈 몫은 다른 분야에 배정합니다. 실제 요청은 시간과 공급자 할당량에 따라 줄어듭니다. 분야별 기록은 관리센터 도입 이후부터 집계합니다.</p>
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
