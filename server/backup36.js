import {createHash} from 'node:crypto';

const secret=/^(?:password(?:Hash)?|passwd|api[_-]?key|(?:access|refresh|id|auth|bearer)?[_-]?token|authorization|cookie|(?:client|server|cron)?[_-]?secret|private[_-]?key|serviceAccount|credentials)$/i;
export function safeExport(value){
 return JSON.parse(JSON.stringify(value,(k,v)=>{
   if(secret.test(k))return undefined;
   if(typeof v==='string'&&/(?:[?&](?:key|token|api_?key|serviceKey|access_token|X-Goog-Signature)=|-----BEGIN (?:RSA )?PRIVATE KEY-----|Bearer [\w.-]{12,})/i.test(v))return '[인증정보 제외]';
   return v;
 }));
}
export function digest({checksum,...data}){
 return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}
export function inspect(data,names){
 if(data?.app!=='safety-intelligence'||![2,3].includes(data.version)||!data.collections)throw Error('지원하지 않는 백업 형식');
 if(data.version===3&&digest(data)!==data.checksum)throw Error('백업 무결성 검사 실패');
 for(const c of names){
   const rows=data.collections[c];
   if(!Array.isArray(rows))throw Error(c+' 목록 누락');
   const ids=new Set();
   for(const row of rows){
     if(typeof row?._id!=='string'||!row._id||/[\/]/.test(row._id)||['.','..'].includes(row._id)||ids.has(row._id))throw Error(c+' 문서 번호 중복 또는 오류');
     ids.add(row._id);
     if(c==='records'&&(!row.type||!row.data||String(row.id)!==row._id))throw Error('자료 형식 오류');
   }
 }
 if(!Array.isArray(data.users)||!data.settings||typeof data.settings!=='object'||Array.isArray(data.settings))throw Error('설정 또는 사용자 목록 누락');
 const files=new Set(data.collections.files.filter(f=>!f.deleted).map(f=>f.storage_path));
 for(const [path,b64] of Object.entries(data.fileContents||{})){
   if(!files.has(path)||!/^files\/\d+\/[\w-]+$/.test(path)||typeof b64!=='string'||Buffer.from(b64,'base64').toString('base64')!==b64)throw Error('첨부 경로 또는 내용 오류');
 }
 if(data.fileContents&&[...files].some(x=>!Object.hasOwn(data.fileContents,x)))throw Error('첨부 본문 누락');
 return {version:data.version,records:data.collections.records.length,files:files.size,bodies:Object.keys(data.fileContents||{}).length,checksum:digest(data)};
}

// 4.5-Q 복원 전 변경사항 미리보기(순수 함수). current: {컬렉션: [{_id, updatedAt?}]}
// added=백업에만 있음(복원 시 생김), removed=현재에만 있음(복원 시 삭제), changed=양쪽에 있으나 수정시각이 다름,
// newer=백업 이후 현재 쪽에서 수정된 문서(복원하면 백업 시점 내용으로 되돌아감 = 충돌 후보)
export function diffPreview(data,current,settingsNow={}){
 const at=String(data.exportedAt||'');
 const cols={};
 for(const [c,rows] of Object.entries(data.collections||{})){
   const cur=new Map((current[c]||[]).map(r=>[r._id,r]));
   const ids=new Set(rows.map(r=>r._id));
   let added=0,changed=0,newer=0;const conflicts=[];
   for(const r of rows){
     const x=cur.get(r._id);
     if(!x){added++;continue}
     const u=x.updatedAt||x.updated_at||'';const b=r.updatedAt||r.updated_at||'';
     if(u&&b&&u!==b){changed++;if(at&&u>at){newer++;if(conflicts.length<20)conflicts.push(r._id)}}
   }
   const removed=[...cur.keys()].filter(k=>!ids.has(k)).length;
   cols[c]={backup:rows.length,current:cur.size,added,removed,changed,newer,conflicts};
 }
 const keys=new Set([...Object.keys(data.settings||{}),...Object.keys(settingsNow||{})]);
 const settingsChanged=[...keys].filter(k=>JSON.stringify(data.settings?.[k])!==JSON.stringify(settingsNow?.[k])).sort();
 const ageDays=at?Math.floor((Date.now()-Date.parse(at))/86400000):null;
 return {exportedAt:at,ageDays,collections:cols,settingsChanged,
   conflicts:Object.values(cols).reduce((a,c)=>a+c.newer,0),
   removedTotal:Object.values(cols).reduce((a,c)=>a+c.removed,0)};
}
// 백업 대상·제외 대상 안내(화면·문서 공통)
export const BACKUP_SCOPE={
 included:['업무 자료(수집함·법령·재해·업무·보고서 등 records)','자료 연결·변경 이력','첨부 목록(본문은 "첨부파일 포함" 선택 시)','월간 보고서','수집 기록·수집처 상태','관리자 설정(AI 한도·시간대 배분·회원 서비스 설정 포함)','사내 사용자 식별자와 이름','이용약관·처리방침 버전(4.5부터)','자동화 규칙(5.5부터, 복원하면 꺼진 상태)','현장점검 기록(점검·사진 정보·위험요인·찾기 기록 — 사진 파일 제외, 복원 시 지금 없는 기록만 되살리고 있는 기록은 덮어쓰지 않음)','개선 전후 비교·우수사례·설비·위험지도·맞춤 점검표·반복 위험요인 기록(7.5부터, 사진·도면 파일 제외, 복원 시 지금 없는 기록만 되살림 — 승인 기록 등 현재 기록은 덮어쓰지 않음)'],
 excluded:['로그인 비밀번호·인증 토큰·API Key·비밀키(서버 환경변수와 Firebase Authentication에만 있음)','사내 사용자 권한(users 문서의 역할) — 복원해도 현재 권한 유지','일반회원 계정·개인 스크랩·메모·일정(members·personal) — 개인정보 보호를 위해 일반 백업에서 제외','Storage에 따로 둔 추출 본문·생성물(texts/, ppt/, creative/, execreport/)','계정 관리 이력·자동화 실행 기록·AI 답변 평가','AI 사용량·잠금 등 운영 계측(meta/)'],
 notes:['복원은 업무 데이터와 설정만 백업 시점으로 교체하며, 로그인 계정·회원 개인자료는 건드리지 않습니다.','회원 개인자료 장애 시에는 Firebase 콘솔의 Firestore 관리형 내보내기(PITR·예약 내보내기, 별도 설정 필요)로 복구합니다.','실제 운영 복원은 관리자 승인 후 직전 전체 백업을 받은 다음 실행합니다.','복원 직전에 현재 자료(첨부 본문 제외)를 자동으로 백업해 둡니다(이름에 before-restore 포함).','현장점검 기록은 사진 파일 없이 정보만 백업 파일에 들어갑니다. 백업 파일은 관리자만 내려받을 수 있으며, 비공개 점검 정보도 포함되므로 외부로 옮기지 마세요. 복원은 현장점검 기록을 바꾸지 않습니다.'],
};
