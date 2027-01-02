import type {IncomingMessage,ServerResponse} from 'node:http';
import {isIP} from 'node:net';
import {object} from '../shared/protocol.ts';

export function reply(res:ServerResponse,data:unknown,status=200){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(status===204?undefined:JSON.stringify(data));
}
export function fail(req:IncomingMessage,res:ServerResponse,error:unknown){
 req.resume();
 if(error instanceof ApiError){
  if(error.status>=500)console.error('API 暂不可用，状态码',error.status);
  return reply(res,{error:error.message},error.status);
 }
 console.error('API 内部错误，请检查存储和服务状态');
 if(res.headersSent)res.destroy();
 else reply(res,{error:'服务暂时不可用'},500);
}
export async function readJson(req:IncomingMessage,max=16384){
 ensure(req.headers['content-type']?.split(';')[0]==='application/json','需要 JSON 请求体',415);
 const raw=await readBody(req,max);
 let data:unknown;
 try{data=JSON.parse(raw.toString('utf8'))}catch{throw new ApiError('JSON 格式错误')}
 ensure(object(data),'请求格式有误');
 return data;
}
export function positive(name:string,fallback:number){
 const n=Number(process.env['REDOX_'+name]);
 return Number.isSafeInteger(n)&&n>0?n:fallback;
}
const limits=[
 [/^\/api\/auth\/login$/,positive('LIMIT_LOGIN',10)],
 [/^\/api\/auth\/register$/,positive('LIMIT_REGISTER',5)],
 [/^\/api\/auth\/avatar$/,positive('LIMIT_AVATAR',10)],
 [/^\/api\/rooms$/,positive('LIMIT_CREATE',10)],
 [/^\/api\/rooms\/[a-z0-9]{6}\/join$/i,positive('LIMIT_JOIN',30)],
 [/^\/api\/csp-report$/,positive('LIMIT_CSP',30)]
] as const;
const buckets=new Map<string,{until:number;count:number}>();
let cleanupAt=0;
export function rateLimit(req:IncomingMessage,res:ServerResponse,path:string){
 if(req.method!=='POST')return;
 const index=limits.findIndex(([pattern])=>pattern.test(path));
 if(index===-1)return;
 const now=Date.now();
 if(now>=cleanupAt){
  for(const [key,b] of buckets)if(b.until<=now)buckets.delete(key);
  cleanupAt=now+60000;
 }
 // Trust only the last hop supplied by our directly connected proxy.
 const forwarded=String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim();
 const ip=process.env.REDOX_TRUST_PROXY==='1'&&isIP(forwarded)?forwarded:req.socket.remoteAddress;
 const key=index+':'+ip;
 let b=buckets.get(key);
 if(!b||b.until<=now){
  b={until:now+60000,count:0};buckets.set(key,b);
 }
 if(++b.count>limits[index][1]){
  res.setHeader('Retry-After',String(Math.ceil((b.until-now)/1000)));
  throw new ApiError('操作频繁，请稍后重试',429);
 }
}
export class ApiError extends Error{
 readonly status:number;
 constructor(message:string,status=400){super(message);this.status=status}
}
export function ensure(ok:unknown,message:string,status=400):asserts ok{
 if(!ok)throw new ApiError(message,status);
}
export async function readBody(req:IncomingMessage,max=16384){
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
