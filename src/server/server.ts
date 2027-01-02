import {messageOf,object} from '../shared/protocol.ts';
import {rateLimit,fail,readBody} from './http.ts';
import {reportPolicy,cspReport} from './csp.ts';
import {existsSync} from 'node:fs';
import {accountsApi,initAccounts} from './accounts.ts';
import {roomsApi,removeBannedMember} from './rooms.ts';
import http from 'node:http';
import {randomInt} from 'node:crypto';
import {readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const publicRoot=new URL('../../dist/client/',import.meta.url);
if(!existsSync(new URL('index.html',publicRoot))){
  if(import.meta.url.endsWith('.js'))throw Error('缺少前端产物，请先 npm run build');
  const {build}=await import('vite');
  await build({root:fileURLToPath(new URL('../../',import.meta.url))});
}
const root=await realpath(publicRoot);
// Capture the matching HTML and hashed assets together, even across a future rebuild.
const assets=new Map<string,Buffer>();
const index=await readAsset(new URL('index.html',publicRoot));
assets.set('/',index);
assets.set('/index.html',index);
for(const [,route] of index.toString('utf8').matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g)){
  assets.set(route,await readAsset(new URL('.'+route,publicRoot)));
}
if(![...assets.keys()].some(path=>path.endsWith('.js')))throw Error('缺少前端入口，请运行 npm run build');

async function readAsset(url:URL) {
  const file = await realpath(url);
  const relative = path.relative(root, file);
  if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))
    throw Error('静态文件超出项目目录');
  const body=await readFile(file);
  if(url.pathname.endsWith('.js')&&(!body.length||/^\s*</.test(body.toString('utf8',0,128))))
    throw Error('脚本为空或返回了 HTML');
  return body;
}

async function handleRequest(req:http.IncomingMessage,res:http.ServerResponse) {
  res.setHeader('Content-Security-Policy-Report-Only',reportPolicy);
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method==='GET' && req.url.split('?')[0]==='/api/health'){
    res.writeHead(200,{'X-Redox-API':'1','Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true}));
    return;
  }
  if(req.url.startsWith('/api/')){
    const route=req.url.split('?')[0];
    rateLimit(req,res,route);
    if(route==='/api/csp-report'&&req.method==='POST')return cspReport(req,res);
    if(req.method==='POST'&&['/api/auth/logout','/api/auth/logout-all'].includes(route))await readBody(req,8192);
    if(!/^\/api\/(?:admin|auth|rooms)(?:\/|$)/.test(route)&&req.headers['content-type']?.startsWith('application/json'))await readBody(req);
    if(route==='/api/rooms'||route.startsWith('/api/rooms/'))return roomsApi(req,res,route);
    return accountsApi(req,res,route,removeBannedMember);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow: 'GET, HEAD'}).end();
    return;
  }

  let pathname:string;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  const body=assets.get(pathname);
  if(!body){
    res.writeHead(404).end('Not found');
    return;
  }

  const mime=pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html';
  res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Content-Length':body.length,'Cache-Control':'no-store'});
  res.end(req.method==='HEAD'?undefined:body);
}
function hasCode(error:unknown,...codes:string[]){
  return object(error)&&typeof error.code==='string'&&codes.includes(error.code);
}
function listen(host:string,port:number):Promise<http.Server> {
  return new Promise((resolve,reject)=>{
    const server=http.createServer((req,res)=>handleRequest(req,res).catch(e=>fail(req,res,e)));
    server.once('error',reject);
    server.listen(port,host,()=>{
      server.off('error',reject);
      resolve(server);
    });
  });
}
async function start() {
  const dev=process.env.REDOX_DEV_WATCH==='1'&&!!process.send;
  const pinned=dev?process.env.REDOX_DEV_PORT:undefined;
  const override=pinned||process.env.PORT?.trim();
  const requestedHost=process.env.HOST?.trim();
  const host=requestedHost==='localhost'?undefined:requestedHost;
  if(override&&(!/^\d+$/.test(override)||Number(override)<1||Number(override)>65535))
    throw Error('PORT 必须是 1–65535 之间的整数。');
  // Some Windows ephemeral ranges include ports blocked by browser fetch.
  await initAccounts();
  const fixed=!!pinned||override&&Number(override)!==3000;
  const ports=fixed?[Number(override)]:[3000,3001,3002,...Array.from({length:16},()=>randomInt(20000,49000))];
  for(const port of ports){
    let primary:http.Server;
    try{
      primary=await listen(host||'127.0.0.1',port);
      const address=primary.address();
      if(!address||typeof address==='string')throw Error('未获取到 TCP 地址');
      const actual=address.port;
      if(!host){
        try{await listen('::1',actual)}
        catch(error){
          if(!hasCode(error,'EAFNOSUPPORT','EADDRNOTAVAIL'))throw error;
        }
      }
      if(dev)process.send({type:'listening',port:actual});
      console.log('REDOX Lab: http://localhost:'+actual);
      console.log('Health: http://localhost:'+actual+'/api/health');
      if(actual>3002)console.log('Vite 开发代理请指定 REDOX_API_PORT='+actual);
      return;
    }catch(error){
      if(primary)await new Promise(resolve=>primary.close(resolve));
      if(fixed||!hasCode(error,'EADDRINUSE','EACCES'))throw error;
      console.warn('端口 '+port+' 已被占用或不可用，尝试下一个端口。');
    }
  }
  throw Error('未找到可用端口，请设置 PORT。');
}
start().catch((error:unknown)=>{
  console.error('REDOX Lab 启动失败：'+(object(error)&&error.code?'请检查存储权限、端口和配置':messageOf(error)));
  process.exitCode=1;
});
