// Keep node server.js and npm start equivalent, even after editing TypeScript.
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const compiler=fileURLToPath(new URL('./node_modules/typescript/bin/tsc',import.meta.url));
if(!existsSync(compiler)){
  console.error('缺少 TypeScript，请在项目目录执行 npm ci。');
  process.exit(1);
}
const build=spawnSync(process.execPath,[compiler],{cwd:new URL('.',import.meta.url),stdio:'inherit'});
if(build.error)throw build.error;
if(build.status!==0)process.exit(build.status??1);
await import('./dist/server.js');
