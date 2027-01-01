import type {ServerResponse} from 'node:http';
import type {RoomState} from './types.ts';
import type {RoomPlayer,RoomView} from '../shared/types.ts';

export function attach(r:RoomState,m:RoomPlayer,res:ServerResponse,view:RoomView){
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
 res.once('close',()=>r.clients.delete(res));
 res.once('error',()=>{r.clients.delete(res);res.destroy()});
 r.clients.set(res,m);
 sendEvent(res,view);
}
export function heartbeat(r:RoomState){
 for(const res of r.clients.keys()){
  if(res.destroyed||res.writableEnded)r.clients.delete(res);
  else res.write(': heartbeat\n\n');
 }
}
export function detach(r:RoomState,res:ServerResponse){
 r.clients.delete(res);
 if(!res.destroyed&&!res.writableEnded)res.end();
}
export function sendEvent(res:ServerResponse,view:RoomView){
 if(res.destroyed||res.writableEnded)return;
 res.write('id: '+view.revision+'\ndata: '+JSON.stringify(view)+'\n\n');
}
