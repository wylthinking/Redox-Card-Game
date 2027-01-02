// Windows one-click development launcher. Keep both npm trees in this console.
import {spawn, spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readdir, readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'node:net';
import {createHash} from 'node:crypto';

const children = new Set();
const env = {...process.env, HOST: 'localhost', NO_COLOR: '1'};
delete env.FORCE_COLOR;

let fail;
const stopped = new Promise((_, reject) => { fail = reject; });
function run(label, command, ready) {
  console.log('[' + label + '] ' + command);
  const child = spawn(command, {shell: true, env, stdio: ['ignore', 'pipe', 'pipe']});
  children.add(child);
  child.once('error', fail);
  child.once('exit', (code, signal) => {
    children.delete(child);
    fail(Error(label + '已退出，退出码或信号 ' + (signal ?? code)));
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(label + '启动超时，请检查上方日志。')), 90000);
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({input: stream}).on('line', line => {
        console.log('[' + label + '] ' + line);
        const match = line.match(ready);
        if (match) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
    }
  });
}

function stopAll() {
  for (const child of children) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true});
    }
  }
}
process.on('exit', stopAll);
process.once('SIGINT', () => process.exit(0));
process.once('SIGBREAK', () => process.exit(0));

async function request(url) {
  const res = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(15000)});
  if (!res.ok) throw Error(url + ' HTTP ' + res.status);
  return res;
}
async function health(url) {
  const res = await request(url);
  if (res.headers.get('x-redox-api') !== '1' || (await res.json()).ok !== true)
    throw Error('健康检查未连接到氧还服务 ' + url);
}

const cache=resolve(env.REDOX_TEST_VITE_CACHE || 'node_modules/.vite');
// Vite 8 publishes its actual local URL here, including fallback ports.
// Only reuse this checkout and verify both the page and its API proxy.
async function runningPage(){
  const dir=join(cache,'lock');
  const files=await readdir(dir).catch(error=>{
    if(error.code==='ENOENT')return [];
    throw error;
  });
  for(const file of files){
    if(!file.endsWith('.json'))continue;
    let record, address;
    try{
      record=JSON.parse(await readFile(join(dir,file),'utf8'));
      if(record.command!=='dev'||resolve(record.root)!==process.cwd()||
        !Number.isSafeInteger(record.pid)||record.pid<=0)continue;
      process.kill(record.pid,0);
      address=new URL(record.urls.local[0]);
    }catch{continue}
    if(address.protocol!=='http:'||!['localhost','127.0.0.1'].includes(address.hostname)||!address.port)continue;
    const url='http://localhost:'+address.port;
    const page=await request(url).catch(()=>null);
    if(!page)continue;
    const html=await page.text();
    if(!html.includes('/@vite/client')||!html.includes('/src/client/main.ts'))continue;
    for(let attempt=0;attempt<5;attempt++){
      try{await health(url+'/api/health');return url}
      catch{await delay(500)}
    }
    throw Error('已有游戏页面 '+url+'，但后端未就绪。请检查原启动窗口的后端日志。');
  }
}

// Two double-clicks can arrive before Vite has written its lock.
async function claimLaunch(){
  if(process.platform!=='win32')return true;
  const key=createHash('sha256').update(cache.toLowerCase()).digest('hex').slice(0,24);
  const guard=createServer(socket=>socket.destroy());
  return new Promise((resolve,reject)=>{
    guard.once('error',error=>error.code==='EADDRINUSE'?resolve(false):reject(error));
    guard.listen('\\\\.\\pipe\\redox-launch-'+key,()=>resolve(true)).unref();
  });
}

function openPage(url){
  if(process.env.REDOX_NO_OPEN==='1')return;
  const result=spawnSync('start "" '+url,{shell:true,stdio:'inherit'});
  if(result.status!==0)console.warn('无法自动打开浏览器，请手动访问 '+url);
}

async function start() {
  const owner=await claimLaunch();
  for(let i=0;i<(owner?1:90);i++){
    const existing=await runningPage();
    if(existing){
      console.log('游戏已运行，复用现有服务 '+existing);
      openPage(existing);
      return;
    }
    if(!owner)await delay(500);
  }
  if(!owner)throw Error('已有启动窗口，但暂未找到可用页面，请查看原窗口。');
  // The backend binds 3000, 3001, 3002 or a spare port. Proxy only the actual listener.
  env.PORT = '3000';
  const api = await run('后端', 'npm run server', /REDOX Lab: http:\/\/localhost:(\d+)/);
  const endpoint = 'http://localhost:' + api + '/api/health';
  await health(endpoint);
  env.REDOX_API_PORT = env.PORT = String(api);
  const actual = await run('前端', 'npm run dev -- --host 127.0.0.1 --strictPort',
    /Local:\s+http:\/\/127\.0\.0\.1:(\d+)/);
  const url = 'http://localhost:' + actual;
  const html = await (await request(url)).text();
  if (!html.includes('/@vite/client') || !html.includes('/src/client/main.ts'))
    throw Error('未找到 Vite 页面入口 ' + url);
  const entry = await request(url + '/src/client/main.ts');
  if (!entry.headers.get('content-type')?.includes('javascript')) throw Error('前端模块加载失败');
  await entry.text();
  await health(url + '/api/health');
  console.log('\n后端就绪 ' + endpoint + '\n前端就绪 ' + url);
  console.log('请保留此窗口。关闭窗口或按 Ctrl+C 可停止前后端。');
  openPage(url);
  return stopped;
}

try {
  await Promise.race([start(), stopped]);
} catch (error) {
  console.error('氧化还原牌启动或运行失败：' + error.message, error.cause?.message ?? '');
  process.exit(1);
}
