// Development only. Vite keeps the proxy target it received on startup.
import {spawn} from 'node:child_process';
import {watch} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('.',import.meta.url));
let child, port, timer, restarting=false;
const changed=new Set();

function launch(){
 const env={...process.env,REDOX_DEV_WATCH:'1'};
 if(port)env.REDOX_DEV_PORT=String(port);
 else delete env.REDOX_DEV_PORT;
 child=spawn(process.execPath,['--import','tsx','src/server/server.ts'],{
  cwd:root,env,stdio:['ignore','inherit','inherit','ipc']
 });
 child.on('message',message=>{
  if(message?.type==='listening'){
   port=message.port;
   console.log('开发监听已就绪 · API 端口 '+port+' · 修改服务端或共享规则会重启后端并清空内存房间。');
  }
 });
 child.once('error',error=>{console.error(error.message);process.exit(1)});
 child.once('exit',code=>{
  child=undefined;
  if(restarting){
   restarting=false;
   launch();
  }else if(!port)process.exit(code||1);
  else console.error('开发后端已停止。修正源码并保存后将重新启动。');
 });
}

function reload(){
 console.log('已修改 '+[...changed].join('、')+'，正在重新加载后端…');
 changed.clear();
 if(!child)return launch();
 restarting=true;
 child.kill();
}
for(const dir of ['server','shared']){
 watch(new URL('./src/'+dir+'/',import.meta.url),{recursive:true},(_,file)=>{
  if(!file||!file.endsWith('.ts')||file==='self-test.ts')return;
  changed.add('src/'+dir+'/'+file);
  clearTimeout(timer);
  timer=setTimeout(reload,450);
 });
}
process.once('exit',()=>child?.kill());
for(const signal of ['SIGINT','SIGTERM','SIGBREAK'])process.once(signal,()=>process.exit(0));
launch();
