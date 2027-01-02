// Exercise the actual launchers with a disposable, separate account directory.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,copyFile,cp,symlink,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('.',import.meta.url));
const dir=await mkdtemp(join(tmpdir(),'redox-start-'));
const held=[];
async function occupy(port){
 const socket=createServer().listen(port,'127.0.0.1');
 try{await once(socket,'listening');held.push(socket)}
 catch(e){if(!['EADDRINUSE','EACCES'].includes(e.code))throw e}
}
const windows=process.platform==='win32';
let secret;
async function stop(child,exit){
 if(child.exitCode===null&&child.signalCode===null){
  if(windows)spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});
  else process.kill(-child.pid);
 }
 await exit;
}
async function verifyDev(port,env){
 // Explicit port when another project already occupies one of the defaults.
 const viteEnv={...env,NO_COLOR:'1',REDOX_TEST_VITE_CACHE:join(dir,'vite-cache')};
 delete viteEnv.REDOX_API_PORT;
 if(![3000,3001].every(p=>held.some(s=>s.address().port===p))||port>3002)viteEnv.REDOX_API_PORT=String(port);
 const child=spawn('npm run dev',[],{env:viteEnv,cwd:root,shell:true,windowsHide:true,
  detached:!windows,stdio:['ignore','pipe','inherit']});
 let timer;
 const exit=once(child,'exit');
 try{
  const base=await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Timed out starting Vite')),30000);
   child.once('error',reject);
   child.once('exit',()=>reject(Error('Vite exited early')));
   let output='';
   child.stdout.setEncoding('utf8').on('data',part=>{
    output+=part;
    const url=output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if(url)resolve(url[0]);
   });
  });
  await verifyProxy(base,port);
 }finally{
  clearTimeout(timer);
  await stop(child,exit);
 }
}
async function verifyProxy(base,port){
  const html=await (await fetch(base)).text();
  assert(html.includes('/src/client/main.ts')&&html.includes('/@vite/client'));
  for(const path of ['@vite/client','src/client/main.ts']){
   const res=await fetch(base+path);
   assert.equal(res.status,200);
   assert.match(res.headers.get('content-type'),/javascript/);
   await res.text();
  }
  const health=await fetch(base+'api/health');
  assert.equal(health.headers.get('x-redox-api'),'1');
  const rooms=base+'api/rooms';
  const reply=await fetch(rooms,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({playerCount:2,aiCount:1,initialHand:5,ph:'acid',atmosphere:'air'})});
  assert.equal(reply.status,201);
  const {code,playerToken}=await reply.json();
  const direct=await fetch('http://127.0.0.1:'+port+'/api/rooms/'+code);
  assert.equal((await direct.json()).code,code);
  const stream=await fetch(rooms+'/'+code+'/events',{headers:{Authorization:'Bearer '+playerToken},signal:AbortSignal.timeout(4000)});
  assert.equal(stream.status,200);
  const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader();
  let frame='';
  while(!frame.includes('\n\n')){const {value,done}=await reader.read();assert(!done);frame+=value}
  assert.equal(JSON.parse(frame.split('data: ')[1]).phase,'lobby');
  await reader.cancel();
  console.log('npm run dev passed on '+base+' → '+port+' via POST + SSE');
}
// Edit only a disposable copy. Verify a real rule change through the same
// Vite URL even when the API initially had to fall back to a different port.
async function verifyWatch(){
 const cwd=join(dir,'watch');
 await cp(join(root,'src'),join(cwd,'src'),{recursive:true});
 await cp(join(root,'dist/client'),join(cwd,'dist/client'),{recursive:true});
 for(const file of ['watch-server.mjs','package.json','vite.config.ts','index.html','style.css'])
  await copyFile(join(root,file),join(cwd,file));
 await symlink(join(root,'node_modules'),join(cwd,'node_modules'),windows?'junction':'dir');
 const env={...process.env,REDOX_DATA_DIR:dir,REDOX_NO_OPEN:'1',REDOX_TEST_VITE_CACHE:join(dir,'watch-cache'),NO_COLOR:'1'};
 for(const key of ['ADMIN_PASSWORD','ADMIN_USERNAME','HOST','PORT'])delete env[key];
 const child=spawn(process.execPath,[join(root,'start-dev.mjs')],{
  cwd,env,windowsHide:true,detached:!windows,stdio:['ignore','pipe','pipe']
 });
 const exit=once(child,'exit');
 let output='';
 child.stdout.setEncoding('utf8').on('data',chunk=>output+=chunk);
 child.stderr.resume();
 async function ready(pattern){
  for(let n=0;n<200;n++){
   const match=output.match(pattern);
   if(match)return match[1];
   assert.equal(child.exitCode,null,'watch launcher exited');
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('Backend reload timed out: '+pattern);
 }
 try{
  const front=await ready(/前端就绪 (http:\/\/localhost:\d+)/);
  const api=await ready(/后端就绪 (http:\/\/localhost:\d+)/);
  const port=Number(new URL(api).port);
  assert(port!==3000);
  const post=()=>fetch(front+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({playerCount:2,aiCount:1,initialHand:25,ph:'acid',atmosphere:'air'})});
  assert.equal((await post()).status,201);
  for(const [path,from,to,status] of [
   ['shared/engine.ts','Math.min(25,Math.floor(DECK_LIMIT','Math.min(24,Math.floor(DECK_LIMIT',400],
   ['server/rooms.ts','validateInitialDeal(playerCount,initialHand)','validateInitialDeal(playerCount,4)',201]
  ]){
   const file=join(cwd,'src',path),old=await readFile(file,'utf8');
   assert(old.includes(from));output='';
   await writeFile(file,old.replace(from,to));
   assert.equal(await ready(/开发监听已就绪 · API 端口 (\d+)/),String(port));
   assert.equal((await post()).status,status);
  }
  await verifyProxy(front+'/',port);
  console.log('Shared rules and server reload passed on the same Vite proxy and API port');
 }finally{await stop(child,exit)}
}

async function verify(launcher,first){
 const env={...process.env,REDOX_DATA_DIR:dir,REDOX_LAUNCH:join(root,'start.bat')};
 for(const key of ['ADMIN_PASSWORD','ADMIN_USERNAME','HOST','PORT'])delete env[key];
 if(launcher==='npm run serve')env.NODE_ENV='production';
 if(launcher==='npm start'&&!first)env.REDOX_SKIP_BUILD='1';else delete env.REDOX_SKIP_BUILD;
 const batch=launcher.startsWith('call ');
 if(batch)Object.assign(env,{REDOX_NO_OPEN:'1',REDOX_API_PORT:'3000',REDOX_TEST_VITE_CACHE:join(dir,'batch-cache')});
 const child=spawn(launcher,[],{env,cwd:batch?dir:root,shell:true,windowsHide:true,
  detached:!windows,stdio:['ignore','pipe','pipe']});
 const exit=once(child,'exit');
 let timer,output='';
 try{
  const origin=await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Timed out starting '+launcher)),60000);
   child.once('error',reject);
   child.once('exit',()=>reject(Error('Could not start '+launcher)));
   child.stdout.setEncoding('utf8').on('data',part=>{
    output+=part;
    const match=output.match(/REDOX Lab: (http:\/\/localhost:\d+)\s/);
    if(match&&(!batch||/前端就绪 http:\/\/localhost:\d+\s/.test(output)))resolve(match[1]);
   });
  });
  const port=Number(new URL(origin).port);
  assert(port>=3000&&!held.some(server=>server.address().port===port));
  const key=JSON.parse(await readFile(join(dir,'secret.json'),'utf8')).AUTH_SECRET;
  assert(/^[0-9a-f]{64}$/.test(key)&&!output.includes(key));
  if(first)secret=key;
  assert(secret===key);
  assert.equal((output.match(/首次管理员/g)||[]).length,first?1:0);
  for(const base of [origin,'http://127.0.0.1:'+port]){
   assert.deepEqual(await (await fetch(base+'/api/health')).json(),{ok:true});
   const page=await (await fetch(base)).text();
   const script=page.match(/<script type="module"[^>]+src="(\/assets\/[\w.-]+\.js)"/);
   assert(script);
   const js=await fetch(base+script[1]);
   assert.equal(js.status,200);
   assert(js.headers.get('content-type').startsWith('text/javascript'));
   await js.text();
  }
  if(batch){
   const front=output.match(/前端就绪 (http:\/\/localhost:(\d+))\s/);
   assert(Number(front[2])>5199,'Vite should escape the entire unavailable default range');
   assert(output.includes('后端就绪 '+origin+'/api/health'));
   const again=spawnSync(launcher,{env,cwd:dir,shell:true,windowsHide:true,encoding:'utf8',timeout:15000});
   assert.equal(again.status,0,'duplicate launch should exit successfully');
   assert(again.stdout.includes('复用现有服务 '+front[1]));
   assert(!again.stdout.includes('npm run server'),'must not start another API process');
   console.log('Duplicate launch reused '+front[1]+' without a second backend');
   await verifyProxy(front[1]+'/',port);
  }
  if(launcher==='npm run server')await verifyDev(port,env);
  console.log(launcher+' passed on '+origin+' with '+held.length+' reserved ports');
 }finally{
  clearTimeout(timer);
  await stop(child,exit);
 }
}
try{
 for(const f of ['server.js','check-build.mjs','package.json'])await copyFile(join(root,f),join(dir,f));
 const missing=spawnSync(process.execPath,['server.js'],{cwd:dir,encoding:'utf8',
  env:{...process.env,REDOX_SKIP_BUILD:'1',REDOX_DATA_DIR:join(dir,'missing')}});
 assert.equal(missing.status,1);assert.match(missing.stderr,/npm run build/);
 await occupy(3000);
 await verify('npm start',true);
 const compiled=spawnSync('npm run build',[],{cwd:root,shell:true,windowsHide:true,stdio:'inherit'});
 assert.equal(compiled.status,0);
 await verify('npm run serve',false);
 await verify('npm start',false);
 // Cover both active listeners and Windows reservations (EACCES).
 if(windows)for(let port=5173;port<=5199;port++)await occupy(port);
 if(windows)await verify('call "%REDOX_LAUNCH%"',false);
 await occupy(3001);
 if(windows)await verify('call "%REDOX_LAUNCH%"',false);
 await verify('node server.js',false);
 await verify('npm run server',false);
 await verifyWatch();
}finally{
 for(const server of held)server.close();
 await rm(dir,{recursive:true,force:true,maxRetries:4});
}
