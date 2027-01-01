import test from 'node:test';
import assert from 'node:assert/strict';
import { plan,order,limitOf,reuseKey,related } from '../server/collect/plan.js';
import { nextAnalysisAt, analysisHours } from '../server/collect/schedule.js';
import { readFileSync } from 'node:fs';
const today='2026-12-20';
const make=(id,extra={})=>({id,data:{aiStatus:'대기',priority:'일반',collectedAt:today,title:'안전 자료',summary:'공개 자료 본문',...extra}});
const many=(extra)=>Array.from({length:20},(_,i)=>make(i,extra));
test('정기 분석 예약은 수집 후 별도 시간대에 하루 한 번씩 실행하고 한국 날짜 경계를 넘긴다',()=>{
  const {crons} = JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
  assert.deepEqual(crons[0],{path:'/api/cron/daily',schedule:'10 21 * * *'});
  assert.equal(crons.length,4);
  for(const [key,hour] of Object.entries(analysisHours)){
    assert.equal(crons.find(c=>c.path==='/api/cron/analysis-'+key).schedule,'30 '+((hour+15)%24)+' * * *');
  }
  let from = new Date('2026-12-20T21:10:00Z');
  for(const iso of ['20T22:30','21T02:30','21T07:30','21T22:30']){
    from = nextAnalysisAt(from);
    assert.equal(from.toISOString(),'2026-12-'+iso+':00.000Z');
  }
});
test('445건 누적과 신규 중요자료 동시 유입 시 첫 두 자리 및 다음 실행의 미사용 몫 확보',()=>{
  const old = Array.from({length:445},(_,i)=>make(100+i,{collectedAt:'2026-12-18',priority:'긴급'}));
  const {lanes}=plan([...old,make(1),make(2,{priority:'중요'})],many(),today);
  const first=order(lanes,{},'all',true);
  assert.equal(first[0].rec.id,2);
  assert.deepEqual(first.slice(0,3).map(x=>x.lane),['fresh','backlog','law']);
  assert.equal(order(lanes,{law:4,fresh:4},'all',true)[0].lane,'backlog');
  assert.equal(new Set(first.map(x=>x.rec)).size,467);
});
test('451건 적체 모의 시험에서 7일간 첫 세 자리와 누적 몫을 매일 확보한다',()=>{
  let old=Array.from({length:451},(_,i)=>make(100+i,{collectedAt:'2026-12-18'}));
  for(let day=0;day<7;day++){
    const {lanes}=plan([...old,...many({important:true})],many(),today);
    const picks=order(lanes).slice(0,12);
    assert.deepEqual(picks.slice(0,3).map(p=>p.lane),['law','fresh','backlog']);
    const ids=new Set(picks.filter(p=>p.lane==='backlog').map(p=>p.rec.id));
    assert.equal(ids.size,4);
    old=old.filter(r=>!ids.has(r.id));
  }
  assert.equal(old.length,423);
});
test('유사 사건은 같은 날짜·같은 유형의 기사만 묶고 실패한 자료는 개별 재처리한다',()=>{
  const d={naverLink:'https://example.org/',title:'공장 끼임 사고',summary:'설비 안전 점검 작업 재해 사고 발생',publishedAt:today,category:'재해사례'};
  assert.ok(related(d,{...d,title:'공장 끼임 사고 소식'}));
  for(const extra of [{publishedAt:'2026-12-19'},{aiTries:1},{attachments:'첨부'},{category:'법령 변경'}])
    assert.ok(!related(d,{...d,...extra}));
});
test('법령 적체와 신규·누적 동시 처리, 4건씩 배분하고 빈 몫 재분배',()=>{
  const {lanes}=plan([...many(),...many({collectedAt:'2026-12-18'})],many(),today);
  assert.deepEqual(order(lanes).slice(0,12).map(x=>x.lane),Array(4).fill(['law','fresh','backlog']).flat());
  assert.equal(order(lanes,{law:4})[0].lane,'fresh');
  assert.equal(order({...lanes,law:[],fresh:[]}).length,20);
  assert.ok(order(lanes,{},'backlog').every(x=>x.lane==='backlog'));
});
test('신규 중요자료와 당사 업종 우선, 제외·예시·제목·이미지·관련성 낮음 선별',()=>{
  const rows=[{}, {important:true},{important:true,industries:['레미콘']},{titleOnly:true},{imageOnly:true},{summary:'안전 자료'},{status:'제외'},{relevance:'낮음'}].map((d,i)=>make(i,d));
  const p=plan([...rows,{...make(99),demo:true}],[],today);
  assert.deepEqual(p.lanes.fresh.map(r=>r.id),[2,1,0]);
  assert.equal(p.hold.length,4);
});
test('뉴스 같은 제목만으로 재사용 금지, 동일 본문 및 첨부 검증',()=>{
  const a={category:'뉴스',title:'사고',publishedAt:today,summary:'본문 내용 '.repeat(25),contentHash:'a'};
  const b={...a,contentHash:'b'};
  assert.equal(reuseKey(a),reuseKey(b));
  assert.notEqual(reuseKey(a),reuseKey({...b,attachments:'file'}));
  assert.notEqual(reuseKey(a),reuseKey({...b,summary:'다른 내용'}));
  const p=plan([make(1,a),make(2,b),make(3,{...b,summary:'다른 내용'})],[],today);
  assert.deepEqual(p.duplicates.map(r=>r.exact),[true,false]);
});
test('일일 한도 상향 금지 및 0건 설정 유지',()=>{
  for(const [v,n] of [[0,0],[7,7],[100,15],[-1,0],[undefined,15]])assert.equal(limitOf({aiDailyLimit:v}),n);
});
