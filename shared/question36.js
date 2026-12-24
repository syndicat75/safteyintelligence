// 날짜 전용 값은 달력 날짜로, 시각이 있는 값은 한국 표준시로 해석한다.
const iso=d=>d.toISOString().slice(0,10);
const date=(y,m,d=1)=>iso(new Date(Date.UTC(y,m-1,d)));
const plus=(s,n)=>iso(new Date(Date.parse(s)+86400000*n));
export function calendar(q,today){
 const [year,month]=today.split('-').map(Number);
 const period=(y,m,len)=>({from:date(y,m),to:date(y,m+len,0)});
 const single=s=>({from:s,to:s});
 let a;
 if(/지난\s*달.*이번\s*달/.test(q))return period(year,month-1,2);
 if((a=q.match(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일(?:\s*(?:부터|~|–)\s*(?:(\d{4})년\s*)?(?:(\d{1,2})월\s*)?(\d{1,2})일)?/))){
   const [,y=year,m,d,z=y,b=m,e=d]=a;
   const from=date(+y,+m,+d),to=date(+z,+b,+e);
   return +from.slice(-2)===+d&&+to.slice(-2)===+e&&+m<=12&&+b<=12&&+m&&+b?{from,to}:{from:'9999-12-31',to:'0001-01-01'};
 }
 if((a=q.match(/(\d{4}-\d\d-\d\d)(?:\s*(?:부터|~)\s*(\d{4}-\d\d-\d\d))?/)))return {from:a[1],to:a[2]||a[1]};
 if((a=q.match(/(오늘|금일|어제|전일|그저께|그제|내일)/)))return single(plus(today,({어제:-1,전일:-1,그저께:-2,그제:-2,내일:1})[a[1]]||0));
 if((a=q.replace(/다음\s*달\s*(?:추진\s*)?계획/g,' ').match(/(지난|이번|다음)\s*(주|분기|달)/))){ // 5.5-D '다음 달 추진계획'은 기간 아님
  const n={지난:-1,이번:0,다음:1}[a[1]];
  if(a[2]==='주'){const from=plus(today,7*n-(new Date(today).getUTCDay()+6)%7);return {from,to:plus(from,6)}}
  return a[2]==='달'?period(year,month+n,1):period(year,1+3*(Math.floor((month-1)/3)+n),3);
 }
 const y=Number(q.match(/(\d{4})년/)?.[1])||year+(/작년/.test(q)?-1:/내년/.test(q)?1:0);
 if((a=q.match(/([1-4])분기/)))return period(y,3*a[1]-2,3);
 if(/상반기|하반기/.test(q))return period(y,/상반기/.test(q)?1:7,6);
 if((a=q.match(/(\d{1,2})월/)))return period(y,+a[1],1);
 if(/올해|작년|내년|\d{4}년/.test(q))return period(y,1,12);
}
const aliases=[['레미콘',/레미콘|레디믹(?:스트|스)\s*콘크리트|콘크리트\s*제조/g],['석산',/석산|채석|쇄석|골재\s*생산|암석\s*파쇄/g],['아스콘',/아스콘|아스팔트\s*(?:콘크리트|혼합물)/g]];
export function refine(p,today){
 const q=p.text,has=re=>re.test(q);
 const reviewToday=has(/오늘.*확인해야/);
 const dates=calendar(q,today);
 if(reviewToday){
   p.currentReview=true;p.unreviewedOnly=true;p.rangeLabel='현재 미처리';
   if(!has(/사고|재해/))p.sources=new Set(['siteresult','law_current','law_upcoming','notice','incident','guide','interp','cases']);
 }else if(dates){p.range=dates;p.rangeLabel='지정 기간'}
 if(has(/중요\s*등급만/))p.grades=['중요'];
 else if(has(/중요/))p.grades=['긴급','중요'];
 else if(has(/긴급/))p.grades=['긴급'];
 else if(has(/일반\s*(?:자료|정보|등급)?만/))p.grades=['일반'];
 else if(has(/참고\s*(?:자료|정보|등급)?만/))p.grades=['참고'];
 p.review=has(/비해당/)?'비해당':has(/검토\s*완료/)?'검토 완료':p.unreviewedOnly?'미검토':has(/조치가?\s*필요/)&&!has(/업무/)?'조치 필요':'';
 const incident=p.intents.has('incident'),task=has(/업무/) && !has(/보고/);
 if(incident&&!p.intents.has('make_edu')&&!has(/위험요인|위험성평가|법령|판례|처벌|가이드/))p.sources=new Set(['incident']);
 if(task&&!has(/법령|개정|재해|사고/))p.sources=new Set(['siteresult']);
 if(has(/개정/)&&has(/위험성\s*평가/))p.sources=new Set(['law_current','law_upcoming','notice']);
 if(has(/시행/)&&!has(/시행령|시행규칙/)&&p.range?.from<=today&&p.sources.has('law_upcoming'))p.sources.add('law_current');
 if(task&&has(/처리할|처리해야|완료해야|조치가 필요한|확인해야/))p.openOnly=true;
 p.field=reviewToday?'현재 검토 대상':has(/수집/)?'수집일':has(/공개/)?'공개일':has(/등록/)?'등록일':
   has(/시행(?!령|규칙)/)?'시행일':has(/개정|공포/)?'개정·공포일':incident?'발생일':
   task&&has(/완료한|완료된/)?'완료일':task||p.overdueOnly?'조치기한':'자료별 날짜';
 if(p.field==='조치기한'&&has(/까지/)&&p.range)p.range.from='0001-01-01';
 p.commonOnly=has(/전\s*업종\s*공통/);
 p.directOnly=has(/직접|관련\s*자료만|업종\s*자료만|사고만|재해사례만/);
 let cleaned=q;
 for(const [name,re] of aliases){cleaned=cleaned.replace(re,()=>{if(!p.industries.includes(name))p.industries.push(name);return ' '})}
 if(has(/아스팔트\s*콘크리트\s*제조/)&&!has(/레미콘/))p.industries=['아스콘'];
 p.terms=p.terms.filter(w=>cleaned.includes(w)&&!(/^(사고정보|달의|것은|오늘|어제|그제|그저께|금일|전일|내일|지난주|지난달과|이번|지난|다음|분기|올해|작년|내년|상반기|하반기|말까지|오늘까지|최근|부터|까지|시행되는|발생한|발생했던|발생된|발생하고|발생하였는지|있는|관련된|해당하는|어떤|것이|있어|뭐가|무엇인가요|직접|공통자료|관련자료|긴급정보|중요정보|긴급자료|중요자료|일반자료|참고자료|긴급|중요|중요한|일반|참고|등급|이상|자료|미검토|검토|완료|완료한|비해당|처리|가장|수집한|수집|공개|등록한|개정사항|개정|시행|예정인|조치|필요한|완료해야|처리해야|활용할|사고|재해사례|사고사례|사례|관련|내용|공통|전파할|교육자료|업무|통해|조치기한|보여줘|알려주세요|주간|비교해줘)(만|는|가|을|를|으로|까지|로|된|한)?$|^\d+(년|월|일|분기|주)/.test(w)));
}
export function fieldDates(r,field){
 const d=r.data;
 const fields={'수집일':[d.collectedAt],'발생일':[d.occurredAt],'공개일':[d.disclosedAt||d.postedAt],'등록일':[r.createdAt],'시행일':[d.effectiveAt,...(d.effectiveDates||[])],'개정·공포일':[d.promulgatedAt,d.revisedAt],'완료일':[d.doneAt],'조치기한':[d.dueAt]};
 return fields[field]?.filter(Boolean).map(s=>/^\d{4}-\d\d-\d\d$/.test(s)?s:Number.isFinite(Date.parse(s))?iso(new Date(Date.parse(s)+32400000)):null).filter(Boolean);
}
export function relation(d,inds){
 const list=d.industries?.length?d.industries:d.industry?[d.industry]:[];
 if(['비해당','적용 대상 아님'].includes(d.applicability))return '비해당';
 if(list.some(x=>inds.includes(x)||aliases.some(([name,re])=>inds.includes(name)&&String(x).match(re))))return '직접 관련';
 if(list.some(x=>['공통','전 업종 공통'].includes(x)))return '전 업종 공통';
 if(d.applicableIndustries?.some(x=>inds.includes(x)))return '적용 가능';
 return list.length?'관련성 낮음':'미분류';
}
