// Exercise the actual launchers with a disposable, separate account directory.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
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
async function verify(launcher,first){
 const env={...process.env,REDOX_DATA_DIR:dir,REDOX_LAUNCH:join(root,'start.bat')};
 for(const key of ['ADMIN_PASSWORD','ADMIN_USERNAME','HOST','PORT'])delete env[key];
 const batch=launcher.startsWith('call ');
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
    if(match)resolve(match[1]);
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
   assert(page.includes('type="module" src="/game.js"'));
   const js=await fetch(base+'/game.js');
   assert.equal(js.status,200);
   assert(js.headers.get('content-type').startsWith('text/javascript'));
   await js.text();
  }
  console.log(launcher+' passed on '+origin+' with '+held.length+' reserved ports');
 }finally{
  clearTimeout(timer);
  // Stop only the launcher tree started above.
  if(child.exitCode===null&&child.signalCode===null){
   if(windows)spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});
   else process.kill(-child.pid);
  }
  await exit;
 }
}
try{
 await occupy(3000);
 await verify('npm start',true);
 await occupy(3001);
 if(windows)await verify('call "%REDOX_LAUNCH%"',false);
 await verify('node server.js',false);
}finally{
 for(const server of held)server.close();
 await rm(dir,{recursive:true,force:true,maxRetries:4});
}
