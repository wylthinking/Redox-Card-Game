import type {ServerResponse} from 'node:http';
import type {RoomState} from './types.ts';
import type {RoomPlayer,RoomView} from '../shared/types.ts';

import {ensure,positive} from './http.ts';
const roomLimit=positive('MAX_ROOM_SSE',24),totalLimit=positive('MAX_SSE',500);
let connected=0;
export function connectionCount(){return connected}
function release(r:RoomState,res:ServerResponse){
 if(r.clients.delete(res))connected--;
}
export function attach(r:RoomState,m:RoomPlayer,res:ServerResponse,view:RoomView){
 ensure(r.clients.size<roomLimit&&connected<totalLimit,'实时连接已达上限',503);
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
 res.once('close',()=>release(r,res));
 res.once('error',()=>{release(r,res);res.destroy()});
 r.clients.set(res,m);connected++;
 sendEvent(res,view);
}
export function heartbeat(r:RoomState){
 for(const res of r.clients.keys()){
  if(res.destroyed||res.writableEnded)release(r,res);
  else res.write(': heartbeat\n\n');
 }
}
export function detach(r:RoomState,res:ServerResponse){
 release(r,res);
 if(!res.destroyed&&!res.writableEnded)res.end();
}
export function sendEvent(res:ServerResponse,view:RoomView){
 if(res.destroyed||res.writableEnded)return;
 res.write('id: '+view.revision+'\ndata: '+JSON.stringify(view)+'\n\n');
}
