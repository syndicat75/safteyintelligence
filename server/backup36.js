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
