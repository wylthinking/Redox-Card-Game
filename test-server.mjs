import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {randomInt} from 'node:crypto';

export async function testPort(){
 for(let attempt=0;attempt<16;attempt++){
  const port=randomInt(20000,49000);
  const probe=createServer().listen(port,'127.0.0.1');
  try{await once(probe,'listening')}catch(error){
   if(error.code==='EADDRINUSE'||error.code==='EACCES')continue;
   throw error;
  }
  await new Promise(resolve=>probe.close(resolve));
  return port;
 }
 throw Error('没有空闲测试端口');
}

export async function withServer(test,{directory,adminPassword=randomBytes(16).toString('hex'),isolated=false,env={}}={}){
 if(!isolated&&process.env.REDOX_TEST_ORIGIN)return test(process.env.REDOX_TEST_ORIGIN);
 const port=await testPort();
 const dataDir=directory||await mkdtemp(join(tmpdir(),'redox-data-'));
 const child=spawn(process.execPath,['--import','tsx','src/server/server.ts'],{
  env:{...process.env,REDOX_LIMIT_CREATE:'100',REDOX_LIMIT_JOIN:'100',...env,REDOX_DATA_DIR:dataDir,ADMIN_USERNAME:'test_admin',ADMIN_PASSWORD:adminPassword,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']});
 try{
  await new Promise((resolve,reject)=>{
   let output='';
   child.stdout.setEncoding('utf8');
   child.stdout.on('data',function ready(chunk){
    output+=chunk;
    if(!output.includes('REDOX Lab: http://localhost:'+port))return;
    child.stdout.off('data',ready);child.stdout.resume();resolve();
   });
   child.once('error',reject);
   child.once('exit',()=>reject(Error('server exited before listening')));
  });
  await test('http://127.0.0.1:'+port,{dataDir,adminPassword});
 }finally{
  if(child.exitCode===null){const exit=once(child,'exit');child.kill();await exit}
  if(!directory)await rm(dataDir,{recursive:true,force:true,maxRetries:5});
 }
}
