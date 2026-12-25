import {kstDateOf} from './schema.js';
import {holdReason} from './aiState.js';
const day=v=>!v?'':v.length===10?v:kstDateOf(v);
export const age=(r,today)=>Math.floor((Date.parse(today)-Date.parse(day(r.data.collectedAt||r.createdAt)))/86400000);
export function forecast(wait,done,inflow,days){
 if(!wait)return '대기자료 없음';
 if(days<7)return '예상기간 산정자료 부족';
 if(done<inflow)return '현재 처리량으로는 대기자료 증가';
 if(done===inflow)return '현재 처리량으로는 해소 어려움';
 return Math.ceil(wait*days/(done-inflow))+'일';
}
export function flow(rows,runs,today){
 const series=Array.from({length:31},(_,i)=>({day:new Date(Date.parse(today)-(30-i)*86400000).toISOString().slice(0,10),inflow:0,done:0,reuse:0}));
 const map=new Map(series.map(x=>[x.day,x]));
 let oldest=today,wait=0,days=0,max=0,known=0,excluded=0;
 const long=[];
 for(const r of rows){
  if(r.deletedAt||r.demo)continue;
  const d=r.data,start=day(d.collectedAt||r.createdAt),end=day(d.ai?.reusedFrom?d.ai.reusedAt:d.ai?.at);
  if(d.status==='제외'){excluded++;continue}
  if(start&&start<oldest)oldest=start;
  if(map.has(start))map.get(start).inflow++;
  if(d.aiStatus==='완료'&&map.has(end)){
    map.get(end).done++;
    if(d.ai.reusedFrom)map.get(end).reuse++;
  }
  if(d.aiStatus!=='대기'||holdReason(d))continue; // 4.5-D 보류 자료는 대기에서 뺀다(공통 집계와 같은 기준)
  wait++;
  const n=age(r,today);
  if(n>=0){days+=n;known++;max=Math.max(max,n);if(n>=15)long.push({id:r.id,days:n})}
 }
 for(const r of runs){
   const x=map.get(day(r.at));
   if(x&&!r.running&&r.waiting!=null&&(!x.at||r.at>x.at)){x.at=r.at;x.wait=r.waiting}
 }
 const current=series.pop();current.wait=wait;
 const stats=n=>{
   const period=series.slice(-n),sum=k=>period.reduce((s,x)=>s+x[k],0);
   const ready=oldest<=period[0].day;
   return {from:period[0].day,to:period.at(-1).day,ready,done:sum('done'),inflow:sum('inflow'),
     estimate:forecast(wait,sum('done'),sum('inflow'),ready?n:0)};
 };
 return {current,week:stats(7),month:stats(30),series:[...series.slice(-6),current],excluded,
   average:known?(days/known).toFixed(1):null,max:known?max:null,long:long.sort((a,b)=>b.days-a.days)};
}
