import test from 'node:test';
import assert from 'node:assert/strict';
import {flow,forecast} from '../shared/flow36.js';
import {plan,order} from '../server/collect/plan.js';
test('신규·법령과 누적 최장 대기 몫을 유지한다',()=>{
 const rows=Array.from({length:18},(_,id)=>({id,data:{title:'제목'+id,summary:'본문',collectedAt:id?'2026-12-01':'2026-01-01',aiStatus:'대기',priority:id?'중요':'일반'}}));
 rows.push({id:18,data:{...rows[0].data,collectedAt:'2026-12-20',priority:'긴급'}});
 const {lanes}=plan(rows,[{id:19,data:{aiStatus:'대기'}}],'2026-12-20');
 assert.deepEqual(order(lanes,{},'all',true).slice(0,3).map(x=>x.rec.id),[18,0,19]);
 assert.equal(flow(rows,[],'2026-12-20').long[0].id,0);
});
test('순처리량 부족·동률·증가·올림 및 제외·삭제 구분',()=>{
 assert.equal(forecast(0,0,0,0),'대기자료 없음');
 assert.match(forecast(1,1,0,1),/부족/);
 assert.match(forecast(1,0,1,7),/증가/);
 assert.match(forecast(1,1,1,7),/어려움/);
 assert.equal(forecast(13,10,3,7),'13일');
 assert.equal(forecast(3,11,3,7),'3일');
 const data={collectedAt:'2026-01-10',aiStatus:'완료',ai:{at:'2026-12-19'}};
 const x=flow([{data},{data:{...data,status:'제외'}},{data,deletedAt:'x'}],[],'2026-12-20');
 assert.equal(x.week.done,1);assert.equal(x.excluded,1);
});
