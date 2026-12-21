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

export async function withServer(test){
 if(process.env.REDOX_TEST_ORIGIN)return test(process.env.REDOX_TEST_ORIGIN);
 const port=await testPort();
 const child=spawn(process.execPath,['server.js'],{
  env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']});
 try{
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('server exited')})]);
  await test('http://127.0.0.1:'+port);
 }finally{child.kill()}
}
