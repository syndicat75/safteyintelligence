import test from 'node:test';
import assert from 'node:assert/strict';
import {schedule,outcome} from '../shared/schedule.js';
import {diagnose} from '../shared/sysDiag.js';
test('실행 결과와 기존 중단 사유를 구분',()=>{
 for(const [r,expected] of [
 [{analyzed:3},'SUCCESS'],[{analyzed:0},'NO_DATA'],[{reason:'신규 없음'},'NO_DATA'],[{analyzed:1,failed:1},'PARTIAL_SUCCESS'],
 [{failed:1},'API_ERROR'],[{reason:'실행 시간 부족 — 다음 실행에서 계속'},'TIME_BUDGET_EXCEEDED'],
 [{reason:'처리 오류 — 서버 기록 확인 필요'},'SERVER_ERROR'],[{reason:'하루 자동 분석 한도 도달'},'DAILY_LIMIT_REACHED'],
 [{reason:'월간 AI 한도 도달'},'MONTHLY_LIMIT_REACHED'],[{reason:'관리자 중지'},'ADMIN_PAUSED'],
 [{reason:'일부 실패 · 재시도 대상 확인'},'PARTIAL_SUCCESS'],[{running:true},'RUNNING'],[{running:true,deadline:'2000-01-01'},'INTERRUPTED'],[null,'UNKNOWN']]){
 assert.equal(outcome(r),expected);
 if(!['SUCCESS','NO_DATA'].includes(expected))assert.notEqual(diagnose({analysisCron:r&&{...r,at:new Date().toISOString()}}).items.find(x=>x.key==='analysis-cron').state,'ok');
 }
});
test('한국 시간대별 실패·누락·지연·연도 전환과 첫 배포',()=>{
 const t=Date.parse('2026-12-31T18:00+09:00'),data={since:'2026-12-30'};
 for(let mask=0;mask<8;mask++){
 const expected=['MISSED_SCHEDULE'];
 for(const [i,k] of ['morning','midday','afternoon'].entries()){
 const code=mask&(1<<i)?'SERVER_ERROR':'SUCCESS';
 data[k]={history:[{day:'2026-12-31',code}]};expected.push(code);
 }
 assert.deepEqual(schedule(data,t).map(x=>x.code),expected);
 }
 delete data.midday;
 assert.equal(schedule(data,t)[2].code,'MISSED_SCHEDULE');
 assert.equal(schedule({},t)[2].code,'UNKNOWN');
 assert.equal(schedule(data,t-6*3600000)[2].code,'WAIT');
 assert.equal(schedule(data,t+6*3600000)[0].code,'PENDING');
});
