import http from 'node:http';
import {readFile, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)));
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

const server = http.createServer(async (req, res) => {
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

  const requested = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
  if (!isWithinRoot(requested)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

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
});

const override = process.env.PORT;
const port = Number(override);
if (override !== undefined && (!/^\d+$/.test(override) || port < 1 || port > 65535)) {
  console.error('PORT 必须是 1–65535 之间的整数。');
  process.exitCode = 1;
} else {
  const ports = override === undefined ? [3000, 3001, 3002] : [port];
  server.on('error', error => {
    if (error.code === 'EADDRINUSE' && ports.length) {
      server.listen(ports.shift(), 'localhost');
      return;
    }
    console.error(`REDOX Lab 启动失败（${error.code ?? error.message}）。请检查端口或设置 PORT。`);
    process.exitCode = 1;
  });
  server.once('listening', () => {
    console.log(`REDOX Lab: http://localhost:${server.address().port}`);
  });
  server.listen(ports.shift(), 'localhost');
}
