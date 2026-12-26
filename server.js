// Keep node server.js and npm start equivalent, even after editing TypeScript.
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const cwd=new URL('.',import.meta.url);
const compiler=fileURLToPath(new URL('./node_modules/typescript/bin/tsc',cwd));
if(!existsSync(compiler)||!existsSync(new URL('./node_modules/@types/node/package.json',cwd))){
  console.log('首次启动，正在安装锁文件中的编译工具…');
  const command=existsSync(new URL('./node_modules/',cwd))?'install --no-save':'ci';
  const install=spawnSync('npm '+command+' --include=dev --ignore-scripts --no-audit --no-fund',{
    cwd,stdio:'inherit',shell:true
  });
  if(install.error)throw install.error;
  if(install.status!==0)process.exit(install.status??1);
}
if(!existsSync(compiler)){
  console.error('缺少 TypeScript，请在项目目录执行 npm ci。');
  process.exit(1);
}
const build=spawnSync(process.execPath,[compiler],{cwd,stdio:'inherit'});
if(build.error)throw build.error;
if(build.status!==0)process.exit(build.status??1);
await import('./dist/server.js');
