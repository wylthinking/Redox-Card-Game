import {defineConfig,type UserConfig} from 'vite';
import {fileURLToPath} from 'node:url';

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
   host:'127.0.0.1',port:5173,
   fs:{deny:['.env','.env.*','**/.env*','**/*.{crt,pem}','**/.git/**','**/data/**','**/src/server/**','**/src/shared/self-test.ts',buildDir+'**']},
   proxy:{'/api':{target:'http://127.0.0.1:'+port,timeout:0,proxyTimeout:0}},
  },
  build:{target:'es2022',outDir:'dist/client',emptyOutDir:true}
 };
});
