import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withServer} from './test-server.mjs';

const temp=await mkdtemp(join(tmpdir(),'redox-lifecycle-'));
const random=()=>randomBytes(22).toString('hex');
const adminPassword=random(),username='member',password=random();
const options={directory:temp,adminPassword,isolated:true};
const file=name=>join(temp,name);
const read=name=>readFile(file(name),'utf8');
let base;
async function api(route,body,token,status=200,method=body?'POST':'GET',headers={}){
 const result=await fetch(base+'/api/'+route,{method,body:body&&JSON.stringify(body),
  headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers}});
 assert.equal(result.status,status,route+' returned '+result.status);
 if(status===429)assert(Number(result.headers.get('retry-after'))>0);
 if(status===204){assert.equal(await result.text(),'');return}
 const data=await result.json();
 if(status>=400)assert.equal(typeof data.error,'string');
 return data;
}
const login=async pass=>(await api('auth/login',{username,password:pass})).token;
const me=(id,code=200)=>api('auth/me',null,id,code);
const config={playerCount:2,aiCount:0,initialHand:5,ph:'acid',atmosphere:'air'};
const defaults={registrationEnabled:true,guestRoomCreation:true,guestRoomJoin:true};
const closed={registrationEnabled:false,guestRoomCreation:false,guestRoomJoin:false};
let last,admin;
try{
 await withServer(async origin=>{
  base=origin;
  const response=await fetch(base);
  assert.match(response.headers.get('content-security-policy-report-only'),/report-uri \/api\/csp-report/);
  assert(!response.headers.has('content-security-policy'));
  assert(!(await response.text()).includes('onerror='));
  const privateText=random();
  await api('csp-report',{'csp-report':{'effective-directive':'script-src','blocked-uri':privateText,'script-sample':privateText}},null,204,'POST',{'Content-Type':'application/csp-report'});
  const log=await read('csp-reports.jsonl');
  assert(!log.includes(privateText)&&log.includes('script-src'));
  for(const route of ['auth/register','rooms','csp-report','other'])
   await api(route,{value:'字'.repeat(route.includes('/')||route==='rooms'?2800:5500)},null,413);
  const owner=await api('auth/login',{username:'test_admin',password:adminPassword});
  admin=owner.token;
  assert.deepEqual(await api('auth/config'),defaults);
  assert.deepEqual(await api('admin/settings',null,admin),defaults);
  const {user}=await api('auth/register',{username,password},null,201);
  const a=await login(password),b=await login(password),fresh=random();
  const target='admin/users/'+user.id+'/reset-password';
  await api('auth/change-password',{currentPassword:random(),newPassword:fresh},a,400);
  await api('auth/change-password',{currentPassword:password,newPassword:'short'},a,400);
  await me(b);
  await api('auth/change-password',{currentPassword:password,newPassword:fresh},a);
  await me(a);await me(b,401);
  await api('auth/login',{username,password},null,401);
  const c=await login(fresh);
  await api(target,{newPassword:random()},a,403);
  await api('admin/users/'+owner.user.id+'/reset-password',{newPassword:random()},admin,403);
  const reset=random();
  await api(target,{newPassword:reset},admin);
  await me(c,401);await me(a,401);
  const d=await login(reset),e=await login(reset);
  assert.equal((await me(d)).user.role,'user');
  await api('admin/settings',null,d,403);
  await api('admin/audit',null,d,403);
  await api('admin/settings',{role:true},admin,400,'PATCH');
  await api('admin/settings',{guestRoomJoin:1},admin,400,'PATCH');
  await api('admin/settings',closed,admin,200,'PATCH');
  assert.deepEqual(await api('auth/config'),closed);
  await api('auth/register',{username:'member2',password},null,403);
  await api('rooms',config,null,403);
  const host=await api('rooms',{...config,accountToken:admin},null,201);
  const path='rooms/'+host.code;
  await api(path+'/join',{},null,403);
  const seat=await api(path+'/join',{accountToken:d});
  await api('auth/logout-all',{},d,204);
  await me(d,401);await me(e,401);
  await api(path+'/ready',{ready:true},seat.playerToken);
  last=await login(reset);
  const {entries}=await api('admin/audit?limit=100',null,admin);
  assert(entries.some(r=>r.action==='reset-password'&&r.result==='success'));
  assert(entries.some(r=>r.action==='settings'&&r.result==='success'));
  for(const r of entries)assert(Object.keys(r).every(k=>['operatorId','targetId','time','result','action','previousRole','nextRole','detail'].includes(k)));
  const text=await read('audit.jsonl');
  for(const value of [password,adminPassword,fresh,reset,a,b,c,d,e,admin,last,seat.playerToken,privateText])assert(!text.includes(value));
  assert(!/"(password|newPassword|token|secret|avatar|passwordHash)"\s*:/i.test(text));
  assert.equal((await api('admin/audit?limit=1',null,admin)).entries.length,1);
  assert.equal(JSON.parse(await read('meta.json')).schemaVersion,1);

 },options);
 console.log('Lifecycle passed: self change and revocation, admin reset, logout-all, seat independence, settings, audit, CSP, UTF-8 limits');
 const key=await read('secret.json');
 await withServer(async origin=>{
  base=origin;await me(last,401);await me(admin,401);
  assert.equal(JSON.parse(await read('sessions.json')).length,0);
  assert.deepEqual(await api('auth/config'),closed);
  assert((await read('audit.jsonl')).includes('rotate-secret'));
  const backup=(await readdir(temp)).find(n=>n.startsWith('secret.previous-'));
  assert(backup&&(await read(backup))===key&&(await read('secret.json'))!==key);
 },{...options,env:{REDOX_ROTATE_SECRET:'1'}});
 const users=await read('users.json');
 for(const [name,bad] of [['users.json','[]'],['users.json','{'],['sessions.json','{}'],['settings.json','{}'],['meta.json','{"schemaVersion":99}']]){
  const original=await read(name);
  await writeFile(file(name),bad);
  await assert.rejects(withServer(async()=>assert.fail('invalid data accepted'),{...options,env:{NODE_ENV:'production',REDOX_ALLOW_EMPTY_USER_STORE:'0'}}),/server exited/);
  assert((await read(name))===bad);
  await writeFile(file(name),original);
 }
 assert((await read('users.json'))===users);
 console.log('Production startup protection passed: rotation, retained backup, malformed stores, empty array, future schema');
 // Inject a rename failure after the temporary file is complete.
 process.env.REDOX_DATA_DIR=temp;
 const {replace,audit,appendLog,recent}=await import('./src/server/store.ts');
 const fs=(await import('node:fs')).default;
 const {syncBuiltinESMExports}=await import('node:module');
 const original=fs.renameSync;
 try{
  fs.renameSync=()=>{throw Error('simulated write failure')};syncBuiltinESMExports();
  assert.throws(()=>replace(file('users.json'),'[]'),/simulated/);
 }finally{fs.renameSync=original;syncBuiltinESMExports()}
 assert((await read('users.json'))===users);
 assert(!(await readdir(temp)).some(f=>f.endsWith('.tmp')));
 // Exercise rotation without large fixture account sets. Never use application data.
 for(const name of ['audit','csp-reports']){
  await writeFile(file(name+'.jsonl'),' '.repeat(2*1024*1024));
  if(name==='audit')audit('system',null,'rotate-secret');
  else appendLog('csp-reports',{directive:'other'});
  assert.equal((await read(name+'.1.jsonl')).length,2*1024*1024);
 }
 for(let i=0;i<105;i++)audit('system',null,'settings',null,null,'success',{i});
 assert.equal(recent(100).length,100);
 assert.equal(recent(1)[0].detail.i,104);
 const append=fs.appendFileSync,stderr=console.error;
 let warned=false;
 try{
  fs.appendFileSync=()=>{throw Error('simulated')};syncBuiltinESMExports();
  console.error=()=>{warned=true};
  audit('system',null,'settings');
 }finally{fs.appendFileSync=append;syncBuiltinESMExports();console.error=stderr}
 assert(warned);
 console.log('Audit and CSP rotation, newest-first, non-blocking append failure passed');
 const env=Object.fromEntries(['LOGIN','REGISTER','CREATE','JOIN','CSP','AVATAR'].map(k=>['REDOX_LIMIT_'+k,'1']));
 await withServer(async origin=>{
  base=origin;
  const account={username,password};
  await api('auth/register',account,null,201);
  const seat=await api('rooms',config,null,201);
  const joinPath='rooms/'+seat.code+'/join';
  await api(joinPath,{});
  const t=await login(password);
  await api('auth/avatar',{},t,415);
  await api('csp-report',{},null,400);
  for(const path of ['auth/register','auth/login','auth/avatar','rooms',joinPath,'csp-report'])
   await api(path,{},t,429);
  await me(t);await me(t);
  await api('auth/login',{},null,429,'POST',{'X-Forwarded-For':'192.0.2.9'});
 },{env,isolated:true});
 await withServer(async origin=>{
  base=origin;
  const loginRequest=ip=>api('auth/login',{},null,400,'POST',{'X-Forwarded-For':ip});
  await loginRequest('192.0.2.5');await loginRequest('192.0.2.6');
 },{isolated:true,env:{...env,REDOX_TRUST_PROXY:'1'}});
 console.log('Atomic write rollback, six per-IP limits, Retry-After and unthrottled GET passed');
}finally{await rm(temp,{recursive:true,force:true,maxRetries:4})}
