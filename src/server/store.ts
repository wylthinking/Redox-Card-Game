import {appendFileSync,existsSync,readFileSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {object} from '../shared/protocol.ts';
import {ensure} from './http.ts';

export const dir=resolve(process.env.REDOX_DATA_DIR||fileURLToPath(new URL('../../data/',import.meta.url)));
export function replace(file:string,body:Buffer|string){
 const temp=file+'.'+randomUUID()+'.tmp';
 try{
  writeFileSync(temp,body,{flag:'wx',mode:0o600});
  renameSync(temp,file);
 }finally{rmSync(temp,{force:true})}
}
export function load(name:string):unknown{
 try{return JSON.parse(readFileSync(join(dir,name),'utf8'))}
 catch{throw Error(name+' 读取或解析失败，请从备份恢复')}
}
const defaults={registrationEnabled:true,guestRoomCreation:true,guestRoomJoin:true};
export let settings={...defaults};
const meta=join(dir,'meta.json'),config=join(dir,'settings.json');
const valid=(o:unknown)=>object(o)&&Object.keys(o).length>0&&
 Object.keys(o).every(k=>Object.hasOwn(defaults,k)&&typeof o[k]==='boolean');
export function checkStore(){
 if(existsSync(meta)){
  const m=load('meta.json');
  if(!object(m)||m.schemaVersion!==1)throw Error('meta.json 版本不支持');
  if(!existsSync(config))throw Error('settings.json 缺失，请恢复');
 }
 if(existsSync(config)){
  const s=load('settings.json');
  if(!object(s)||!valid(s)||Object.keys(s).length!==3)throw Error('settings.json 格式无效');
  settings={...defaults,...s};
 }else settings={...defaults};
}
export function initStore(){
 if(!existsSync(config))replace(config,JSON.stringify(settings));
 if(!existsSync(meta))replace(meta,JSON.stringify({schemaVersion:1}));
}
export function patchSettings(body:Record<string,unknown>){
 ensure(valid(body),'请提供允许的布尔设置');
 const next={...settings,...body};
 replace(config,JSON.stringify(next));
 settings=next;
}

// Only append records built from server fields. Never pass request bodies here.
function logFile(name:string,previous=false){
 return join(dir,name+(previous?'.1':'')+'.jsonl');
}
export function appendLog(name:'audit'|'csp-reports',record:object){
 const file=logFile(name);
 try{
  const line=JSON.stringify({time:new Date().toISOString(),...record})+'\n';
  if(existsSync(file)&&statSync(file).size+Buffer.byteLength(line)>2*1024*1024)
   renameSync(file,logFile(name,true));
  appendFileSync(file,line,{mode:0o600});
 }catch{console.error(name+' 写入失败，请检查存储权限和容量')}
}
export function audit(operatorId:string,targetId:string|null,action:string,previousRole:string|null=null,nextRole:string|null=null,result='success',detail?:object){
 appendLog('audit',{operatorId,targetId,action,result,previousRole,nextRole,detail});
}
export function recent(limit:number){
 const entries:unknown[]=[];
 for(const file of [logFile('audit'),logFile('audit',true)]){
  if(!existsSync(file))continue;
  const lines=readFileSync(file,'utf8').trim().split('\n');
  for(let i=lines.length-1;i>=0&&entries.length<limit;i--){
   try{entries.push(JSON.parse(lines[i]))}catch{console.error('审计行格式无效')}
  }
  if(entries.length>=limit)break;
 }
 return entries;
}
