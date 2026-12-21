import {roomsApi} from './rooms.js';
import http from 'node:http';
import {randomInt} from 'node:crypto';
import {readFile, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function isWithinRoot(file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function handleRequest(req:http.IncomingMessage,res:http.ServerResponse) {
  if (req.method==='GET' && req.url.split('?')[0]==='/api/health'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true}));
    return;
  }
  if(req.url.startsWith('/api/'))return roomsApi(req,res,req.url.split('?')[0]);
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

  const scripts=['/chem-data.js','/engine.js','/game.js','/transport.js'];
  if(!scripts.includes(pathname)&&!['/','/index.html','/style.css'].includes(pathname)){
    res.writeHead(404).end('Not found');
    return;
  }
  const requested=path.join(root,scripts.includes(pathname)?'dist':'',pathname==='/'?'index.html':pathname);

  try {
    const file = await realpath(requested);
    if (!isWithinRoot(file)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const body = req.method === 'GET' ? await readFile(file) : null;
    res.writeHead(200, {
      'Content-Type': types[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': body?.length ?? info.size,
      'Cache-Control': 'no-store',
    }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}
function listen(host:string,port:number):Promise<http.Server> {
  return new Promise((resolve,reject)=>{
    const server=http.createServer(handleRequest);
    server.once('error',reject);
    server.listen(port,host,()=>{
      server.off('error',reject);
      resolve(server);
    });
  });
}
async function start() {
  const override=process.env.PORT?.trim();
  const requestedHost=process.env.HOST?.trim();
  const host=requestedHost==='localhost'?undefined:requestedHost;
  if(override&&(!/^\d+$/.test(override)||Number(override)<1||Number(override)>65535))
    throw Error('PORT 必须是 1–65535 之间的整数。');
  // Some Windows ephemeral ranges include ports blocked by browser fetch.
  const ports=override?[Number(override)]:[3000,3001,3002,...Array.from({length:16},()=>randomInt(20000,49000))];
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
      return;
    }catch(error){
      if(primary)await new Promise(resolve=>primary.close(resolve));
      if(error.code!=='EADDRINUSE'||override)throw error;
    }
  }
  throw Error('未找到可用端口，请设置 PORT。');
}
start().catch(error=>{
  console.error('REDOX Lab 启动失败：'+error.message);
  process.exitCode=1;
});
