import {defineConfig,type UserConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {randomInt} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:net';

// Windows can reserve an entire TCP range without any process listening on it.
// Check both loopback addresses because the launcher opens localhost in a browser.
async function available(port:number){
 for(const host of ['127.0.0.1','::1']){
  const probe=createServer().listen(port,host);
  try{await once(probe,'listening')}
  catch(error){
   const code=(error as NodeJS.ErrnoException).code;
   if(code==='EACCES'||code==='EADDRINUSE')return false;
   if(host==='::1'&&(code==='EAFNOSUPPORT'||code==='EADDRNOTAVAIL'))continue;
   throw error;
  }
  await new Promise<void>(resolve=>probe.close(()=>resolve()));
 }
 return true;
}

async function frontendPort(){
 // Prefer stable origins so browser profiles keep their saved room and login.
 for(let port=5173;port<=5199;port++)if(await available(port))return port;
 for(const port of [15173,25173,35173,45173,...Array.from({length:16},()=>randomInt(20000,49000))]){
  if(await available(port)){
   console.log('5173–5199 已被占用或由系统保留，前端改用 '+port+'。');
   return port;
  }
 }
 throw Error('前端无法绑定本机端口，常用端口和备用端口均不可用。');
}

// Resolve the local server once on startup, including port fallback.
// An explicit target always wins when several copies are running.
async function backendPort(){
 const preferred=process.env.REDOX_API_PORT||process.env.PORT;
 if(preferred&&(+preferred!==3000||process.env.REDOX_API_PORT))return Number(preferred);
 for(const port of [3000,3001,3002]){
  try{
   const res=await fetch('http://127.0.0.1:'+port+'/api/health',{
    signal:AbortSignal.timeout(500),redirect:'error'
   });
   await res.body?.cancel();
   if(res.ok&&res.headers.get('x-redox-api')==='1')return port;
  }catch{ /* The standalone client can start before the backend. */ }
 }
 return 3000;
}

export default defineConfig(async ({command}):Promise<UserConfig>=>{
 const port=command==='serve'?await backendPort():3000;
 if(command==='serve')console.log('REDOX API → http://127.0.0.1:'+port);
 const buildDir=fileURLToPath(new URL('./dist/',import.meta.url)).replaceAll('\\','/');
 return {
  cacheDir:process.env.REDOX_TEST_VITE_CACHE,
  publicDir:false,
  envDir:false,
  server:{
   host:'127.0.0.1',port:command==='serve'?await frontendPort():5173,
   fs:{deny:['.env','.env.*','**/.env*','**/*.{crt,pem}','**/.git/**','**/data/**','**/src/server/**','**/src/shared/self-test.ts',buildDir+'**']},
   proxy:{'/api':{target:'http://127.0.0.1:'+port,timeout:0,proxyTimeout:0}},
  },
  build:{target:'es2022',outDir:'dist/client',emptyOutDir:true}
 };
});
