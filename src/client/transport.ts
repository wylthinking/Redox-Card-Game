import {isIdentity,isRoomView,object} from '../shared/protocol.ts';
import type {ClientIntent,EngineIntent,GameState,Identity,RoomView} from '../shared/types.ts';
import {dispatchIntent, deserializeGameState, serializeGameState} from '../shared/engine.ts';

export class LocalTransport {
  dispatch(state:GameState, intent:EngineIntent) {
    return dispatchIntent(state, intent);
  }

  serialize(state:GameState) {
    return serializeGameState(state);
  }

  deserialize(payload:string|GameState) {
    return deserializeGameState(payload);
  }
}


export const localTransport = new LocalTransport();

const storageKey='redox.room.v1';
async function request(path:string,body:object,token?:string){
 const response=await fetch('/api/rooms'+path,{method:'POST',
  headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify(body)});
 const data:unknown=await response.json();
 if(!object(data))throw Error('房间响应无效');
 if(!response.ok)throw Error(typeof data.error==='string'?data.error:'房间请求失败');
 return data;
}
class OnlineTransport {
 identity:Identity|null=null;
 controller?:AbortController;
 onUpdate:(view:RoomView,id:string,restore:boolean)=>void;
 onStatus:(message:string)=>void;
 onClose:()=>void;
 revision=-1;
 async enter(code:string|null,body:object){
  const identity=await request(code?'/'+code+'/join':'',body);
  if(!isIdentity(identity))throw Error('房间身份无效');
  localStorage.setItem(storageKey,JSON.stringify(identity));
  this.connect(identity);
 }
 restore(onUpdate:OnlineTransport['onUpdate'],onStatus:OnlineTransport['onStatus'],onClose:OnlineTransport['onClose']){
  Object.assign(this,{onUpdate,onStatus,onClose});
  try{
   const saved:unknown=JSON.parse(localStorage.getItem(storageKey));
   if(isIdentity(saved))this.connect(saved);
  }catch{this.onStatus("无法读取房间记录，请检查浏览器存储设置")}
 }
 reset(){
  this.controller?.abort();
  this.identity=null;
  this.revision=-1;
  localStorage.removeItem(storageKey);
 }
 send(op:'action'|'ready'|'leave'|'start',body:object={}){
  return request('/'+this.identity.code+'/'+op,body,this.identity.playerToken);
 }
 dispatch(intent:ClientIntent){return this.send('action',{...intent,revision:this.revision})}
 async connect(identity:Identity){
  this.controller?.abort();
  this.identity=identity;
  this.revision=-1;
  const controller=this.controller=new AbortController();
  const {signal}=controller;
  while(!signal.aborted){
   const attempt=new AbortController();
   let timeout:ReturnType<typeof setTimeout>;
   function pulse(){
    clearTimeout(timeout);
    timeout=setTimeout(()=>attempt.abort(),45000);
   }
   pulse();
   try{
    const response=await fetch('/api/rooms/'+identity.code+'/events',{
     headers:{Authorization:'Bearer '+identity.playerToken},signal:AbortSignal.any([signal,attempt.signal])});
    if([401,403,404].includes(response.status))break;
    if(!response.ok)throw Error('连接失败');
    this.onStatus('');
    let buffer='',initial=true;
    for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
     if(signal.aborted)return;
     buffer+=chunk;
     let boundary;
     while((boundary=buffer.indexOf('\n\n'))>=0){
      const frame=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);
      pulse();
      const row=frame.split('\n').find(line=>line.startsWith('data:'));
      if(!row)continue;
      const view:unknown=JSON.parse(row.slice(5));
      if(!isRoomView(view))throw Error('房间快照格式无效');
      // A reconnect may deliver the revision already displayed. Only the
      // first snapshot is historical. The next live action should still animate.
      const restore=initial||view.revision!==this.revision+1;
      initial=false;
      if(view.revision<=this.revision)continue;
      if(view.phase==='closed'){this.reset();this.onClose();return}
      this.revision=view.revision;
      this.onUpdate(view,identity.playerId,restore);
     }
    }
   }catch(error){if(signal.aborted)return;if(!attempt.signal.aborted&&!(error instanceof TypeError))this.onStatus('实时连接暂不可用')}
   finally{clearTimeout(timeout);attempt.abort()}
   if(signal.aborted)return;
   this.onStatus('连接中断，正在重连…');
   await new Promise(resolve=>setTimeout(resolve,1500));
  }
  if(!signal.aborted){this.reset();this.onClose()}
 }
}
export const onlineTransport=new OnlineTransport();
