// Windows one-click development launcher. Keep both npm trees in this console.
import {spawn, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline';

const children = new Set();
const env = {...process.env, HOST: 'localhost', NO_COLOR: '1'};
delete env.FORCE_COLOR;

// localhost can resolve to either family, even when Vite listens on IPv4 only.
async function available(port) {
  for (const host of ['127.0.0.1', '::1']) {
    const probe = createServer().listen(port, host);
    try {
      await once(probe, 'listening');
    } catch (error) {
      if (['EADDRINUSE', 'EACCES'].includes(error.code)) return false;
      if (host === '::1' && ['EAFNOSUPPORT', 'EADDRNOTAVAIL'].includes(error.code)) continue;
      throw error;
    }
    await new Promise(resolve => probe.close(resolve));
  }
  return true;
}

async function selectPort(first, last) {
  for (let port = first; port <= last; port++) {
    if (await available(port)) return port;
    console.log('端口 ' + port + ' 不可用，尝试下一个。');
  }
  throw Error(first + '–' + last + ' 没有空闲端口，请关闭不再使用的服务。');
}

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

async function start() {
  env.PORT = String(await selectPort(3000, 3002));
  // Use the actual bound port even if 3000 was taken between probe and bind.
  const api = await run('后端', 'npm run server', /REDOX Lab: http:\/\/localhost:(\d+)/);
  const endpoint = 'http://localhost:' + api + '/api/health';
  await health(endpoint);
  env.REDOX_API_PORT = env.PORT = String(api);
  const port = await selectPort(5173, 5199);
  const actual = await run('前端', 'npm run dev -- --host 127.0.0.1 --port ' + port + ' --strictPort',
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
  if (process.env.REDOX_NO_OPEN !== '1') {
    const result = spawnSync('start "" ' + url, {shell: true, stdio: 'inherit'});
    if (result.status !== 0) console.warn('无法自动打开浏览器，请手动访问 ' + url);
  }
  return stopped;
}

try {
  await Promise.race([start(), stopped]);
} catch (error) {
  console.error('氧化还原牌启动或运行失败：' + error.message, error.cause?.message ?? '');
  process.exit(1);
}
