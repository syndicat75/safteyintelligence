// node --expose-gc scripts/phase36-bench.mjs [비교용 소스 폴더]
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=path=>import(pathToFileURL(resolve(process.argv[2]||'.',path)));
const {parseQuestion,searchRecords}=await load('shared/assistant.js');
const {plan}=await load('server/collect/plan.js');
const {briefing,kpiItems}=await load('shared/dashboard.js');
const today='2026-12-20';
const median=fn=>{
 fn();
 const t=[];
 for(let i=0;i<7;i++){const s=performance.now();fn();t.push(performance.now()-s)}
 return +t.sort((a,b)=>a-b)[3].toFixed(2);
};
const heap=()=>{global.gc();return +(process.memoryUsage().heapUsed/1048576).toFixed(1)};
for(const n of [1000,5000,10000]){
 const rows=Array.from({length:n},(_,id)=>({id,type:'incident',createdAt:today+'T00:00Z',data:{
 title:'모의 자료 '+id,priority:['일반','중요','긴급'][id%3],industries:['석산'],occurredAt:today,summary:'모의 원문 '+id,aiStatus:'대기',collectedAt:id%2?'2026-11-01':today}}));
 const list=t=>t==='incident'?rows:[];
 const json=JSON.stringify(rows);
 const query=()=>searchRecords(rows,parseQuestion('오늘 발생한 중요 재해사례',today),{today});
 const queue=()=>plan(rows,[],today);
 const measures=[()=>JSON.parse(json),()=>briefing(list,{today}),()=>rows.filter(x=>x.data.title.includes('13')),()=>rows.filter(x=>x.data.priority==='중요'),()=>rows.slice().sort((a,b)=>a.data.priority.localeCompare(b.data.priority)),query,queue,()=>kpiItems('fatal',list,{today}),()=>JSON.stringify(rows)];
 const times=measures.map(median);
 const memory=[heap()];
 for(let i=1;i<=30;i++){queue();query();if(i%10===0)memory.push(heap())}
 console.log(JSON.stringify({n,bytes:Buffer.byteLength(json),times,memory,hits:query().total}));
}
