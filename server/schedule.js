import {randomUUID} from 'node:crypto';
import {fdb} from './firebase.js';
import {outcome} from '../shared/schedule.js';

function summarize({ai,impact,collect,reflected,snapshot}) {
  const parts=[ai,ai?.extra,impact].filter(Boolean);
  const sum=k=>parts.reduce((n,x)=>n+(x[k]||0),0);
  const rows=collect?.results||[];
  const failed=rows.filter(x=>x.error).length;
  const r=collect?{
    analyzed:rows.reduce((n,x)=>n+(x.added||0),0),failed,success:rows.length-failed,
    stoppedBy:collect.busy?'다른 수집 실행 중':collect.skipped||((collect.pending?.length||rows.some(x=>x.partial))?'실행 시간 부족':'')
  }:{analyzed:sum('analyzed'),fresh:sum('fresh'),backlog:sum('backlog'),reused:sum('reused'),
    failed:sum('failed'),calls:sum('calls'),stoppedBy:parts.map(x=>x.stoppedBy).filter(Boolean).join(' · ')};
  if(parts.some(x=>x.reflectFailed))r.stoppedBy='원문 반영 실패';
  if(reflected?.error||snapshot?.error)r.stoppedBy='후속 처리 오류';
  const code=outcome(r);
  return {...r,code};
}

// 한 예약당 한 번만 시작한다. 전송 여부가 불명확한 묶음은 같은 시간대에 다시 보내지 않는다.
export async function scheduled(slot,day,fn){
  const db=fdb(),ref=db.doc('meta/analysis_schedule');
  const id=randomUUID(),startedAt=new Date().toISOString();
  const start={id,day,startedAt,code:'RUNNING',deadline:new Date(Date.now()+330000).toISOString()};
  const claimed=await db.runTransaction(async tx=>{
    const data=(await tx.get(ref)).data()||{};
    if(data[slot]?.day===day)return false;
    const history=(data[slot]?.history||[]).slice(0,30).map(x=>x.code==='RUNNING'?{...x,code:'INTERRUPTED'}:x);
    const patch={[slot]:{...start,history:[start,...history]}};
    if(!data.since)patch.since=startedAt;
    tx.set(ref,patch,{mergeFields:Object.keys(patch)});
    return true;
  });
  if(!claimed)return {skipped:'이미 실행한 시간대'};
  const finish=async stats=>db.runTransaction(async tx=>{
    const prev=(await tx.get(ref)).data()?.[slot];
    if(prev?.id!==id)return;
    const end={...start,...stats,finishedAt:new Date().toISOString(),seconds:Math.round((Date.now()-Date.parse(startedAt))/1000)};
    tx.update(ref,{[slot]:{...end,history:[end,...prev.history.slice(1)]}});
  });
  let result;
  try{result=await fn()}catch(e){
    await finish({code:'SERVER_ERROR',stoppedBy:'서버 처리 오류'}).catch(()=>{});
    throw e;
  }
  await finish(summarize(result));
  return result;
}
