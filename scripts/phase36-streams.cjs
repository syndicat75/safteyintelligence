// 격리 시험용. 경고를 억제하거나 리스너 제한을 바꾸지 않는다.
const refs=[];
let timer;
function sample(){
 const live=refs.map(x=>x.deref()).filter(Boolean);
 console.error('STREAM_SAMPLE',process.pid,JSON.stringify({seen:refs.length,live:live.length,closed:live.filter(s=>s.closed).length,
 maxError:Math.max(0,...live.map(s=>s.listenerCount('error'))),maxClose:Math.max(0,...live.map(s=>s.listenerCount('close'))),
 heapMB:Math.round(process.memoryUsage().heapUsed/1048576)}));
}
process.on('warning',w=>{
 if(w.name!=='MaxListenersExceededWarning'||w.emitter?.constructor.name!=='PassThrough')return;
 if(!refs.some(r=>r.deref()===w.emitter))refs.push(new WeakRef(w.emitter));
 if(!timer){sample();timer=setInterval(sample,10000);timer.unref();process.once('exit',sample)}
});
