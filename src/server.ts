import {accountsApi,initAccounts} from './accounts.js';
import {roomsApi,removeBannedMember} from './rooms.js';
import http from 'node:http';
import {randomInt} from 'node:crypto';
import {readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
// The compiled server and browser modules are siblings in dist/.
// Public URLs stay at the site root. Never expose the server modules.
const scripts = ['/game.js','/account-ui.js','/panels.js','/records.js','/number-wheel.js','/hand-view.js','/motion.js','/solution-motion.js','/bomb.js','/card-study.js','/card-fx.js','/reaction-fx.js','/engine.js','/chem-data.js','/transport.js'];
const assets = new Map<string, URL>([
  ['/',new URL('../index.html',import.meta.url)],
  ['/index.html',new URL('../index.html',import.meta.url)],
  ['/style.css',new URL('../style.css',import.meta.url)],
]);
for(const url of scripts)assets.set(url,new URL('.'+url,import.meta.url));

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
  if (req.method==='GET' && req.url.split('?')[0]==='/api/health'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true}));
    return;
  }
  if(req.url.startsWith('/api/')){
    const route=req.url.split('?')[0];
    if(route==='/api/rooms'||route.startsWith('/api/rooms/'))return roomsApi(req,res,route);
    return accountsApi(req,res,route,removeBannedMember);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow: 'GET, HEAD'}).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  const requested=assets.get(pathname);
  if(!requested){
    res.writeHead(404).end('Not found');
    return;
  }

  try {
    const body = await readAsset(requested);
    const mime=scripts.includes(pathname)?'text/javascript':pathname==='/style.css'?'text/css':'text/html';
    res.setHeader('Content-Type',mime+'; charset=utf-8');
    res.setHeader('Content-Length',body.length);
    res.setHeader('Cache-Control','no-store');
    res.end(req.method==='HEAD'?undefined:body);
  } catch(error) {
    console.error('静态资源读取失败',pathname,error.message);
    res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'}).end('静态资源不可用，请重新运行 npm start');
  }
}
function listen(host:string,port:number):Promise<http.Server> {
  return new Promise((resolve,reject)=>{
    const server=http.createServer((req,res)=>{
      const url=req.url.split('?')[0];
      if(scripts.includes(url))res.once('finish',()=>{
        console.log(req.method,url,res.statusCode,res.getHeader('Content-Type'));
      });
      return handleRequest(req,res);
    });
    server.once('error',reject);
    server.listen(port,host,()=>{
      server.off('error',reject);
      resolve(server);
    });
  });
}
async function start() {
  // Fail before publishing an address if a browser import is missing from the allowlist.
  for(const [route,asset] of assets){
    const body=await readAsset(asset);
    if(!scripts.includes(route))continue;
    for(const [,name] of body.toString('utf8').matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)){
      const path=new URL(name,'http://localhost'+route).pathname;
      if(!scripts.includes(path))throw Error(route+' 引用了未托管的前端模块 '+name);
    }
  }
  const override=process.env.PORT?.trim();
  const requestedHost=process.env.HOST?.trim();
  const host=requestedHost==='localhost'?undefined:requestedHost;
  if(override&&(!/^\d+$/.test(override)||Number(override)<1||Number(override)>65535))
    throw Error('PORT 必须是 1–65535 之间的整数。');
  // Some Windows ephemeral ranges include ports blocked by browser fetch.
  await initAccounts();
  const fixed=override&&Number(override)!==3000;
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
          if(!['EAFNOSUPPORT','EADDRNOTAVAIL'].includes(error.code))throw error;
        }
      }
      console.log('REDOX Lab: http://localhost:'+actual);
      console.log('Health: http://localhost:'+actual+'/api/health');
      console.log('Browser modules: '+scripts.join(', ')+' → dist/');
      return;
    }catch(error){
      if(primary)await new Promise(resolve=>primary.close(resolve));
      if(fixed||!['EADDRINUSE','EACCES'].includes(error.code))throw error;
      console.warn('端口 '+port+' 已被占用或不可用，尝试下一个端口。');
    }
  }
  throw Error('未找到可用端口，请设置 PORT。');
}
start().catch(error=>{
  console.error('REDOX Lab 启动失败：'+error.message);
  process.exitCode=1;
});
