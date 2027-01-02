// Keep node server.js and npm start equivalent, even after editing TypeScript.
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const cwd=new URL('.',import.meta.url);
process.chdir(fileURLToPath(cwd));
if(process.env.REDOX_SKIP_BUILD==='1'){
  await import('./check-build.mjs');
  await import('./dist/server/server.js');
}else{
  if(['tsx','vite','typescript','@types/node'].some(name=>!existsSync('./node_modules/'+name+'/package.json'))){
    console.log('首次启动，正在安装锁文件中的编译工具…');
    const command=existsSync(new URL('./node_modules/',cwd))?'install --no-save':'ci';
    const install=spawnSync('npm '+command+' --include=dev --ignore-scripts --no-audit --no-fund',{
      cwd,stdio:'inherit',shell:true
    });
    if(install.error)throw install.error;
    if(install.status!==0)process.exit(install.status??1);
  }
  const {build}=await import('vite');
  await build();
  await import('tsx/esm');
  await import('./src/server/server.ts');
}
