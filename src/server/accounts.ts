import {isAccount,isRole,object} from '../shared/protocol.ts';
import {createHash,createHmac,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Account,Profile,RoomProfile} from '../shared/types.ts';
import {decodeAvatar} from './avatar.ts';

import type {User,Session} from './types.ts';
const dir=resolve(process.env.REDOX_DATA_DIR||fileURLToPath(new URL('../../data/',import.meta.url)));
const usersFile=join(dir,'users.json'),sessionFile=join(dir,'sessions.json');
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const avatarFile=(user:User)=>join(dir,'avatars',user.id+'.png');
const maxBytes=512*1024;
const lifetime=7*24*60*60*1000;
const secretFile=join(dir,'secret.json');
let authSecret:Buffer;
// Wrap the existing token digest so valid pre-upgrade sessions migrate without raw tokens.
const keyedDigest=(hash:string)=>'v1:'+createHmac('sha256',authSecret).update(hash).digest('hex');
const digest=(token:string)=>keyedDigest(createHash('sha256').update(token).digest('hex'));
let users:User[]=[],sessions:Session[]=[];
class ApiError extends Error{
 readonly status:number;
 constructor(message:string,status=400){super(message);this.status=status}
}
function ensure(ok:unknown,message:string,status=400):asserts ok{
 if(!ok)throw new ApiError(message,status);
}
// Mutations in this single-process store are synchronous between awaits.
// Never truncate the previous JSON file before the replacement is complete.
function replace(file:string,body:Buffer|string){
 const temp=file+'.'+randomUUID()+'.tmp';
 try{
  writeFileSync(temp,body,{flag:'wx',mode:0o600});
  renameSync(temp,file);
 }finally{rmSync(temp,{force:true})}
}
function saveUsers(next:User[]){
 replace(usersFile,JSON.stringify(next,null,2));users=next;
}
function saveSessions(next:Session[]){
 const valid=next.filter(s=>s.expiresAt>Date.now());
 replace(sessionFile,JSON.stringify(valid,null,2));sessions=valid;
}
function update(user:User,patch:Partial<User>){
 const updated={...user,...patch};
 saveUsers(users.map(u=>u.id===user.id?updated:u));
 return updated;
}
function clean(value:unknown,max:number,field:string,empty=false){
 ensure(typeof value==='string',field+'必须是文本');
 const text=value.replace(/[\p{Cc}\p{Cf}]/gu,'').trim();
 ensure((empty||text.length>0)&&Array.from(text).length<=max,field+'长度应为 '+(empty?'0':'1')+'–'+max+' 字');
 return text;
}
function usernameOf(raw:unknown){
 const name=clean(raw,32,'用户名');
 ensure(/^[\p{L}\p{N}_.-]{3,32}$/u.test(name),'用户名限 3–32 个字母、汉字、数字、点、下划线或短横线');
 return name.toLowerCase();
}
function derive(password:unknown,salt:string){
 ensure(typeof password==='string'&&password.length>=8&&password.length<=128,'密码须为 8–128 个字符');
 return new Promise<Buffer>((resolve,reject)=>{
  scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024},(error,key)=>error?reject(error):resolve(key));
 });
}
async function makeUser(username:string,password:unknown,nickname:string,role:Account['role']):Promise<User>{
 const salt=randomBytes(16).toString('hex');
 const hash=await derive(password,salt);
 return {id:randomUUID(),username,passwordHash:'scrypt:'+salt+':'+hash.toString('hex'),
  nickname,signature:'',avatarUrl:'',role,createdAt:new Date().toISOString(),lastLoginAt:null};
}
function createOnce(file:string,contents:string){
 try{writeFileSync(file,contents,{flag:'wx',mode:0o600})}
 catch(e){if(!object(e)||e.code!=='EEXIST')throw e}
}
export function prepareLocalData(){
 mkdirSync(join(dir,'avatars'),{recursive:true,mode:0o700});
 if(!existsSync(secretFile))createOnce(secretFile,JSON.stringify({AUTH_SECRET:randomBytes(32).toString('hex')}));
 let secret:unknown;
 try{const data:unknown=JSON.parse(readFileSync(secretFile,'utf8'));if(object(data))secret=data.AUTH_SECRET}catch{}
 if(typeof secret!=='string'||!/^[0-9a-f]{64}$/.test(secret))
  throw Error('本地 secret.json 无效，请从备份恢复。未覆盖原文件。');
 authSecret=Buffer.from(secret,'hex');
 createOnce(usersFile,'[]');
 createOnce(sessionFile,'[]');
}
export async function initAccounts(){
 prepareLocalData();
 const accounts:unknown=JSON.parse(readFileSync(usersFile,'utf8'));
 const saved:unknown=JSON.parse(readFileSync(sessionFile,'utf8'));
 if(!Array.isArray(accounts)||!accounts.every((u:unknown):u is User=>
   object(u)&&isAccount(u)&&uuid.test(u.id)&&typeof u.passwordHash==='string'&&/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(u.passwordHash)))
  throw Error('账号文件格式无效，未覆盖原文件');
 if(!Array.isArray(saved)||!saved.every((s:unknown):s is Session=>
   object(s)&&typeof s.accountId==='string'&&uuid.test(s.accountId)&&typeof s.digest==='string'&&
   /^(?:v1:)?[a-f0-9]{64}$/.test(s.digest)&&Number.isSafeInteger(s.expiresAt)))
  throw Error('会话文件格式无效，未覆盖原文件');
 users=accounts;
 sessions=saved;
 if(!users.length){
  const username=usernameOf(process.env.ADMIN_USERNAME||'admin-'+randomBytes(5).toString('hex'));
  const password=process.env.ADMIN_PASSWORD||randomBytes(20).toString('base64url');
  const admin=await makeUser(username,password,'管理员','admin');
  saveUsers([admin]);
  if(!process.env.ADMIN_USERNAME||!process.env.ADMIN_PASSWORD)
   console.log('首次管理员（仅显示一次） '+username+(process.env.ADMIN_PASSWORD?'（密码来自环境变量）':' / '+password));
 }
 saveSessions(sessions.map(s=>/^[a-f0-9]{64}$/.test(s.digest)?{...s,digest:keyedDigest(s.digest)}:s));
}
function safe({passwordHash,...account}:User):Account{return account}
function profile({nickname,signature,avatarUrl}:User):Profile{return {nickname,signature,avatarUrl}}
function findUser(id:string){
 const u=users.find(u=>u.id===id);
 ensure(u,'用户不存在',404);
 return u;
}
function authorize(token:unknown){
 ensure(typeof token==='string'&&token.length===64,'请先登录',401);
 const key=digest(token);
 const session=sessions.find(s=>s.digest===key&&s.expiresAt>Date.now());
 ensure(session,'登录已失效，请重新登录',401);
 const user=findUser(session.accountId);
 ensure(user.role!=='banned','账号已禁用',403);
 return user;
}
export function roomProfile(token:unknown):RoomProfile{
 const user=authorize(token);
 return {...profile(user),accountId:user.id};
}
export function accountEnabled(id:string){
 return users.some(u=>u.id===id&&u.role!=='banned');
}
async function readBody(req:IncomingMessage,max:number){
 if(Number(req.headers['content-length'])>max){req.resume();throw new ApiError('请求体过大',413)}
 const parts:Buffer[]=[];
 let length=0;
 for await(const part of req.iterator({destroyOnReturn:false})){
  length+=part.length;
  if(length>max){req.resume();throw new ApiError('请求体过大',413)}
  parts.push(part);
 }
 return Buffer.concat(parts);
}
async function readJson(req:IncomingMessage){
 ensure(req.headers['content-type']?.split(';')[0]==='application/json','需要 JSON 请求体',415);
 const body:unknown=JSON.parse((await readBody(req,8192)).toString('utf8'));
 ensure(object(body),'请求格式有误');
 return body;
}
export async function accountsApi(req:IncomingMessage,res:ServerResponse,path:string,onBan:(id:string)=>void){
 const json=(data:unknown,status=200)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data));
 const method=req.method;
 const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 try{
  if(method==='POST'&&(path==='/api/auth/register'||path==='/api/auth/login')){
   const body=await readJson(req);
   const username=usernameOf(body.username);
   if(path.endsWith('/register')){
    const u=await makeUser(username,body.password,clean(body.nickname??Array.from(username).slice(0,20).join(''),20,'昵称'),'user');
    ensure(!users.some(x=>x.username===username),'用户名已被使用',409);
    saveUsers([...users,u]);
    return json({user:safe(u)},201);
   }
   const record=users.find(x=>x.username===username);
   const [,salt,hash]=record?.passwordHash.split(':')||['',randomBytes(16).toString('hex'),''];
   const candidate=await derive(body.password,salt);
   ensure(record&&timingSafeEqual(candidate,Buffer.from(hash,'hex')),'用户名或密码错误',401);
   const user=findUser(record.id);
   ensure(user.role!=='banned','账号已禁用',403);
   const loginToken=randomBytes(32).toString('hex');
   const current=update(user,{lastLoginAt:new Date().toISOString()});
   saveSessions([...sessions,{digest:digest(loginToken),accountId:user.id,expiresAt:Date.now()+lifetime}]);
   return json({token:loginToken,user:safe(current)});
  }
  const avatar=path.match(/^\/api\/avatars\/([0-9a-f-]{36})$/);
  const publicUser=path.match(/^\/api\/users\/([0-9a-f-]{36})\/profile$/);
  if(method==='GET'&&(avatar||publicUser)){
   const u=findUser((avatar||publicUser)[1]);
   ensure(u.role!=='banned','资料不可用',404);
   if(publicUser)return json(profile(u));
   ensure(u.avatarUrl&&existsSync(avatarFile(u)),'尚无头像',404);
   return res.writeHead(200,{'Content-Type':'image/png','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}).end(readFileSync(avatarFile(u)));
  }
  if(method==='GET'&&path==='/api/auth/me')return json({user:safe(authorize(token))});
  if(method==='POST'&&path==='/api/auth/logout'){
   authorize(token);
   saveSessions(sessions.filter(s=>s.digest!==digest(token)));
   return json({ok:true});
  }
  if(method==='PATCH'&&path==='/api/auth/profile'){
   authorize(token);
   const body=await readJson(req),u=authorize(token);
   ensure(Object.keys(body).length&&Object.keys(body).every(k=>['nickname','signature'].includes(k)),'只能修改昵称和签名');
   const patch:Partial<Profile>={};
   if('nickname' in body)patch.nickname=clean(body.nickname,20,'昵称');
   if('signature' in body)patch.signature=clean(body.signature,100,'签名',true);
   return json({user:safe(update(u,patch))});
  }
  if(method==='POST'&&path==='/api/auth/avatar'){
   authorize(token);
   const mime=req.headers['content-type']?.split(';')[0];
   ensure(['image/png','image/jpeg','image/webp'].includes(mime),'仅支持 PNG、JPEG 或 WebP',415);
   const bytes=await readBody(req,maxBytes);
   const image=await decodeAvatar(mime,bytes).catch(()=>{throw new ApiError('无法解码头像，请上传 128×128 PNG 或使用页面裁剪')});
   const user=authorize(token);
   replace(avatarFile(user),image);
   const avatarUrl='/api/avatars/'+user.id;
   return json({avatarUrl,user:safe(update(user,{avatarUrl}))});
  }
  const adminTarget=path.match(/^\/api\/admin\/users\/([0-9a-f-]{36})$/);
  if(path==='/api/admin/users'||adminTarget){
   ensure(authorize(token).role==='admin','需要管理员权限',403);
   if(method==='GET'&&!adminTarget)return json({users:users.map(safe)});
   ensure(method==='PATCH'&&adminTarget,'请求方法无效',405);
   const body=await readJson(req);
   ensure(authorize(token).role==='admin','需要管理员权限',403);
   const target=findUser(adminTarget[1]);
   ensure(Object.keys(body).every(k=>k==='role'||k==='resetProfile'),'管理接口只接受角色和资料重置');
   const role='role' in body?body.role:target.role;
   ensure(isRole(role)&&('role' in body||body.resetProfile===true),'请选择角色或重置资料');
   ensure(role==='admin'||target.role!=='admin'||users.some(u=>u.id!==target.id&&u.role==='admin'),'必须保留至少一位管理员',409);
   const reset=body.resetProfile===true;
   const updated=update(target,{role,...(reset?{nickname:'玩家',signature:'',avatarUrl:''}:{})});
   if(role==='banned'){
    saveSessions(sessions.filter(s=>s.accountId!==target.id));
    onBan(target.id);
   }
   if(reset)rmSync(avatarFile(target),{force:true});
   return json({user:safe(updated)});
  }
  return json({error:'接口不存在'},404);
 }catch(error){
  if(error instanceof ApiError)return json({error:error.message},error.status);
  if(error instanceof SyntaxError)return json({error:'JSON 格式错误'},400);
  return json({error:'账号操作失败，请检查服务端数据目录'},500);
 }
}
