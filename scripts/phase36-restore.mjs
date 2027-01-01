// 비어 있는 demo-safety 전용. export와 import는 각각 새 에뮬레이터에서 실행한다.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
const mode=process.argv[2], file=process.argv[3];
assert.ok(['export','import'].includes(mode)&&/^\.firebase\/mock-[\w-]+\.json$/.test(file));
for(const [key,port] of Object.entries({FIREBASE_AUTH_EMULATOR_HOST:9099,FIRESTORE_EMULATOR_HOST:8080,FIREBASE_STORAGE_EMULATOR_HOST:9199})){
 assert.ok(['localhost','127.0.0.1'].includes(process.env[key]?.split(':')[0]));
 assert.equal(process.env[key].split(':')[1],String(port));
}
const project='demo-safety',bucket=project+'.appspot.com';
const base='http://127.0.0.1:17136/api',storage='http://127.0.0.1:9199/v0/b/'+bucket+'/o';
assert.equal(await fetch(base+'/config').then(()=>true,()=>false),false,'시험 포트 사용 중');
const app=spawn(process.execPath,['server/dev.js'],{env:{...process.env,PORT:'17136',GCLOUD_PROJECT:project,VITE_FIREBASE_PROJECT_ID:project,VITE_FIREBASE_STORAGE_BUCKET:bucket,VITE_FIREBASE_API_KEY:'fake',VITE_FIREBASE_APP_ID:'1:1:web:1',GEMINI_API_KEY:'',OPENAI_API_KEY:''},stdio:['ignore','ignore','inherit']});
let token;
const call=async (route,payload,method=payload?'POST':'GET')=>{
 const response=await fetch(base+route,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:payload&&JSON.stringify(payload)});
 assert.ok(response.ok,route+' '+response.status);
 return response.json();
};
async function transfer(path,bytes){
 const res=await fetch(storage+(bytes?'?name=':'/')+encodeURIComponent(path)+(bytes?'':'?alt=media'),{method:bytes?'POST':'GET',headers:{Authorization:'Firebase '+token,'Content-Type':'text/plain'},body:bytes});
 assert.ok(res.ok,'Storage '+res.status);
 return res.text();
}
try{
 for(let n=0;n<150;n++){try{if((await fetch(base+'/config')).ok)break}catch{}await new Promise(r=>setTimeout(r,100))}
 assert.equal((await call('/auth/state')).needsSetup,true);
 const email='roundtrip@example.invalid',password=randomUUID();
 await call('/auth/setup',{email,password,name:'시험 관리자',withDemo:false});
 const auth=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 token=(await auth.json()).idToken;assert.ok(token);
 if(mode==='export'){
  const {record:r}=await call('/records',{type:'info',data:{title:'[DEMO] 복원 시험'}});
  await call('/records/'+r.id,{data:{reviewStatus:'검토 완료'}},'PATCH');
  await call('/records',{type:'task',data:{title:'[DEMO] 확인',status:'미착수'},links:[r.id]});
  const [attachment]=(await call('/files/prepare',{recordId:r.id,files:[{name:'sample.txt',size:5}]})).files;
  await transfer(attachment.path,'hello');
  await call('/files/commit',{recordId:r.id,files:[attachment]});
  const json=await transfer((await call('/admin/backup',{withFiles:true})).path);
  assert.ok(!json.includes(password)&&!json.includes(token));
  await writeFile(file,json,{flag:'wx'});
  const start=performance.now();
  for(let n=0;n<12;n++){
   const copy=JSON.parse(await transfer((await call('/admin/backup',{withFiles:true})).path));
   assert.equal(copy.fileContents[attachment.path],Buffer.from('hello').toString('base64'));
  }
  console.log('EXPORT OK',Math.round(performance.now()-start),'ms/12 repeats');
  await new Promise(resolve=>setTimeout(resolve,11000));
 }else{
  const json=await readFile(file,'utf8'),data=JSON.parse(json);
  const path='backups/restore-'+randomUUID()+'.json';
  const before=(await call('/bootstrap')).records;
  assert.ok(!before.some(r=>r.data.title==='[DEMO] 복원 시험'));
  await transfer(path,json);
  const preview=await call('/admin/restore',{path,preview:true});
  assert.equal(preview.bodies,1);
  const start=performance.now();
  for(let n=0;n<12;n++)assert.equal((await call('/admin/restore',{path,preview:true})).checksum,preview.checksum);
  console.log('PREVIEW OK',Math.round(performance.now()-start),'ms/12 repeats');
  await call('/admin/restore',{path,checksum:preview.checksum});
  const after=await call('/bootstrap');
  for(const r of data.collections.records.filter(x=>!x.deletedAt)){
    assert.equal(after.records.find(x=>x.id===r.id)?.code,r.code);
  }
  const info=after.records.find(x=>x.data.title==='[DEMO] 복원 시험');
  assert.equal(info.data.reviewStatus,'검토 완료');
  assert.ok(after.links.some(x=>x.includes(info.id)));
  assert.ok((await call('/records/'+info.id+'/history')).history.some(x=>x.action==='update'));
  assert.equal(await transfer(Object.keys(data.fileContents)[0]),'hello');
  await new Promise(resolve=>setTimeout(resolve,21000));
  console.log('IMPORT OK',preview.records,'records',preview.bodies,'attachments');
 }
}finally{app.kill()}
