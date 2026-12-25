export const slots = { daily:'06:10', morning:'07:30', midday:'11:30', afternoon:'16:30' };
export const names = {daily:'정보수집',morning:'1차 분석',midday:'2차 분석',afternoon:'3차 분석'};
const dayMs=86400000;
const korea=t=>new Date(t+32400000).toISOString().slice(0,10);
const states={
  SUCCESS:['ok','정상 완료'], NO_DATA:['ok','처리 대상 없음'], RUNNING:['progress','실행 중'],
  PENDING:['progress','실행 예정'], WAIT:['progress','지연 허용 중'], UNKNOWN:['unknown','결과 확인 불가'],
  ADMIN_PAUSED:['off','관리자 중지'], SETUP:['setup','연동 필요'],
  PARTIAL_SUCCESS:['warn','일부 실패'], TIME_BUDGET_EXCEEDED:['warn','시간 부족'], BUSY:['warn','다른 작업 실행 중'],
  DAILY_LIMIT_REACHED:['limit','일일 한도'], MONTHLY_LIMIT_REACHED:['limit','월간 한도'], LIMIT:['limit','사용량 제한'],
  API_ERROR:['error','호출 실패'], SERVER_ERROR:['error','처리 오류'], INTERRUPTED:['error','종료 기록 없음'], MISSED_SCHEDULE:['error','예약 누락']
};
export function outcome(r, t=Date.now()){
  if(!r)return 'UNKNOWN';
  const s=r.stoppedBy||r.reason||'';
  if(r.running||r.code==='RUNNING')return Date.parse(r.deadline)<t?'INTERRUPTED':'RUNNING';
  if(r.code && states[r.code] && !['SUCCESS','NO_DATA'].includes(r.code))return r.code;
  if(/처리 오류|서버 오류|저장 실패|비정상 종료/.test(s))return 'SERVER_ERROR';
  if(/인증 오류|호출 실패|형식 오류|혼잡/.test(s))return 'API_ERROR';
  if(/무료|사용량|배정분|건수 도달|시간대 배분/.test(s))return 'LIMIT';
  if(/월간/.test(s))return 'MONTHLY_LIMIT_REACHED';
  if(/일일|하루/.test(s))return 'DAILY_LIMIT_REACHED';
  if(r.failed>0)return r.analyzed||r.reused||r.success?'PARTIAL_SUCCESS':'API_ERROR';
  if(/일부 실패|재시도|원문 반영 실패/.test(s))return 'PARTIAL_SUCCESS';
  if(/시간 부족|시간 초과/.test(s))return 'TIME_BUDGET_EXCEEDED';
  if(r.busy||/다른 .*실행 중/.test(s))return 'BUSY';
  if(/중지|사용 안 함/.test(s))return 'ADMIN_PAUSED';
  if(/미연동/.test(s))return 'SETUP';
  if(/대상 없음|자료 없음|신규 없음|전체 중복/.test(s))return 'NO_DATA';
  if(s&&!/정상 완료/.test(s))return 'UNKNOWN';
  if(!r.code&&r.analyzed==null&&r.reused==null&&!r.at&&!s)return 'UNKNOWN';
  return r.code||((r.analyzed===0&&!r.reused)?'NO_DATA':'SUCCESS');
}
export const badge=code=>states[code]||states.UNKNOWN;
export function schedule(data={},now=Date.now()){
  const today=korea(now);
  return Object.entries(slots).map(([slot,time])=>{
    const history=data[slot]?.history||[];
    const days=Array.from({length:30},(_,i)=>{
      const day=korea(now-i*dayMs);
      const due=Date.parse(day+'T'+time+':00+09:00');
      const run=history.find(x=>x.day===day);
      const code=run?outcome(run,now):now<due?'PENDING':now<due+3600000?'WAIT':
        !data.since||due<Date.parse(data.since)?'UNKNOWN':'MISSED_SCHEDULE';
      const [state,label]=badge(code);
      return {...run,day,code,state,label};
    });
    const closed=rows=>rows.filter(x=>!['progress','unknown','off'].includes(x.state));
    // 4.5-D 예약 실행 성공률: 정상 완료·대상 없음·사용량 한도 도달(정상 동작)을 성공으로 본다. 한도 도달률은 따로 표시한다.
    const rate=rows=>rows.length?Math.round(100*rows.filter(x=>x.state==='ok'||x.state==='limit').length/rows.length)+'%':'—';
    const limitRate=rows=>rows.length?Math.round(100*rows.filter(x=>x.state==='limit').length/rows.length)+'%':'—';
    const rows=closed(days), done=rows.filter(x=>x.finishedAt);
    const avg=key=>done.length?Math.round(done.reduce((n,x)=>n+(x[key]||0),0)/done.length*10)/10:'—';
    let streak=0;
    for(const x of rows){if(x.state!=='error')break;streak++}
    return {...days[0],slot,name:names[slot],time,next:(days[0].code==='PENDING'?today:korea(now+dayMs))+' '+time,
      week:rate(closed(days.slice(0,7))),month:rate(rows),limitMonth:limitRate(rows),streak,average:avg('analyzed'),duration:avg('seconds'),
      lastSuccess:rows.find(x=>x.state==='ok')?.finishedAt,missing:rows.filter(x=>x.code==='MISSED_SCHEDULE').map(x=>x.day)};
  });
}
