import {existsSync} from 'node:fs';
for(const file of ['dist/server/server.js','dist/client/index.html']){
 if(!existsSync(new URL(file,import.meta.url))){
  console.error('缺少 '+file+'，请先执行 npm run build');
  process.exit(1);
 }
}
