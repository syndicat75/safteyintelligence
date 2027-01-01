import test from 'node:test';
import assert from 'node:assert/strict';
import {parseQuestion,searchRecords} from '../shared/assistant.js';
const today='2026-12-20';
const rows=[];
function add(type,data){rows.push({id:rows.length+1,type,createdAt:'2025-01-01T01:00Z',data:{title:'모의',...data}})}
add('incident',{title:'중대재해',occurredAt:today,collectedAt:'2026-12-19T16:00Z',priority:'긴급',industries:['레미콘']});
add('incident',{occurredAt:'2026-12-19',disclosedAt:today,priority:'중요',reviewStatus:'검토 완료',industries:['아스콘']});
add('incident',{occurredAt:'2026-11-15',industries:['석산'],priority:'긴급'});
add('incident',{occurredAt:'2026-12-10',industries:['공통'],priority:'일반'});
add('incident',{collectedAt:today,priority:'참고'});
add('law',{title:'위험성평가',promulgatedAt:today,priority:'중요'});
add('law',{effectiveAt:'2027-01-05'});
add('task',{dueAt:today});
add('task',{dueAt:'2026-12-15',priority:'중요'});
add('task',{dueAt:today,doneAt:today,flow:'최종 완료'});
const cases=[
 ['오늘 재해사례는?',[1]],
 ['오늘 발생한 재해사례는?',[1]],
 ['어제 발생한 재해사례는?',[2]],
 ['최근 3일간 발생한 재해사례는?',[1,2]],
 ['지난주 안전보건 관련 주요 내용은?',[4]],
 ['이번 달 개정된 법령은?',[6]],
 ['다음 달 시행 예정인 법령은?',[7]],
 ['올해 발생한 레미콘 업종 재해사례는?',[1,4]],
 ['지난달 석산 업종 재해사례는?',[3]],
 ['아스콘 관련 사고만 보여줘.',[2]],
 ['긴급정보만 보여줘.',[1,3]],
 ['중요정보만 보여줘.',[1,2,3,6,9]],
 ['긴급 및 중요정보를 정리해줘.',[1,2,3,6,9]],
 ['아직 검토하지 않은 중요정보는?',[1,3,6]],
 ['검토 완료된 자료만 알려줘.',[2]],
 ['오늘 처리해야 할 업무는?',[8]],
 ['오늘까지 완료해야 할 업무는?',[8,9]],
 ['조치기한이 지난 업무는?',[9]],
 ['이번 주 완료한 업무는?',[10]],
 ['레미콘 직접 관련 정보만 보여줘.',[1]],
 ['석산 사업장에 전파할 정보는?',[3,4]],
 ['전 업종 공통자료만 보여줘.',[4]],
 ['위험성평가 관련 개정사항은?',[6]],
 ['최근 수집된 중대재해 사례는?',[1]],
 ['교육자료로 활용할 사고사례는?',[1,2,3,4,5]],
 ['오늘 수집한 자료는?',[1,5]],
 ['오늘 공개된 사고사례는?',[2]],
 ['최근 30일간 미검토 긴급정보는?',[1]],
 ['지난달과 이번 달의 사고사례를 비교해줘.',[1,2,3,4]],
 ['조치가 필요한 업무 중 가장 중요한 것은?',[9]],
];
const query=q=>searchRecords(rows,parseQuestion(q,today),{today});
test('질문 30종의 전체 포함·제외 자료와 건수 비교',()=>{
 const errors=[];
 for(const [q,expected] of cases){
   const result=query(q),ids=result.hits.map(x=>x.r.id).sort((a,b)=>a-b);
   if(String(ids)!==String(expected)||result.total!==expected.length)errors.push([q,expected,ids]);
 }
 assert.deepEqual(errors,[]);
});
test('한국시간 월말·윤년·기간과 날짜 미상',()=>{
 for(const [q,t,from,to] of [
 ['어제','2024-03-01','2024-02-29','2024-02-29'],['지난 분기','2026-01-01','2025-10-01','2025-12-31'],
 ['12월 1일부터 12월 20일까지',today,'2026-12-01',today],['올해 3분기',today,'2026-07-01','2026-09-30'],
 ['2026년 하반기',today,'2026-07-01','2026-12-31'],['다음 주',today,'2026-12-21','2026-12-27']
 ])assert.deepEqual(parseQuestion(q,t).range,{from,to});
 assert.deepEqual(query('올해 발생한 레미콘 업종 재해사례는?').hits.map(x=>x.group),['직접 관련','전 업종 공통']);
 assert.equal(query('오늘 발생한 사고').counts.missing,1);
 assert.equal(query('석산 재해사례').counts.common,1);
 assert.deepEqual(query('석산 관련자료만').hits.map(x=>x.r.id),[3]);
});
test('담당자 판정과 이행 최종 확인을 검색에 적용',()=>{
 const data=[{applicability:'적용 대상 아님'},{followupNeeded:true,priority:'중요'},{flow:'조치결과 제출',doneAt:today},{flow:'최종 완료',doneAt:today}];
 const find=q=>searchRecords(data.map((x,i)=>({id:i,type:i<2?'info':'task',data:{title:'모의',...x}})),parseQuestion(q,today),{today}).hits.map(x=>x.r.id);
 assert.deepEqual(find('비해당 처리된 자료'),[0]);
 assert.deepEqual(find('조치가 필요한 중요정보'),[1]);
 assert.deepEqual(find('오늘 완료한 업무'),[3]);
});
