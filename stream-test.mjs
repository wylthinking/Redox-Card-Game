import assert from 'node:assert/strict';
import {withServer} from './test-server.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {onlineTransport as transport} from './src/client/transport.ts';

import {EventEmitter} from 'node:events';
import {attach,detach,connectionCount} from './src/server/sse.ts';

const room={clients:new Map()};
const res=Object.assign(new EventEmitter(),{writeHead(){},write(){},end(){}});
attach(room,{},res,{revision:1});
assert.equal(connectionCount(),1);
detach(room,res);res.emit('close');
assert.equal(connectionCount(),0);

await withServer(async origin=>{
 const api=origin+'/api/rooms';
 async function create(expected=201){
  const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({playerCount:2,initialHand:5,aiCount:0,ph:'acid',atmosphere:'air'})});
  assert.equal(r.status,expected);return r.json();
 }
 async function events(member,expected=200){
  const r=await fetch(api+'/'+member.code+'/events',{headers:{Authorization:'Bearer '+member.playerToken}});
  assert.equal(r.status,expected);return r.body;
 }
 const a=await create(),b=await create(),c=await create();
 await create(503);
 const stream=await events(a);
 await events(a,503);
 const second=await events(b);
 await events(c,503);
 await stream.cancel();await delay(250);
 const recovered=await events(c);
 await recovered.cancel();await second.cancel();
 console.log('Room count, per-room connections, global connections and close/release passed');
},{isolated:true,env:{REDOX_MAX_ROOMS:'3',REDOX_MAX_ROOM_SSE:'1',REDOX_MAX_SSE:'2'}});

// Give the real transport a silent local stream. Accelerate timers only inside this test.
const realTimeout=globalThis.setTimeout,realFetch=globalThis.fetch;
let calls=0,arms=0,retries=0;
try{
 globalThis.setTimeout=(callback,ms,...args)=>{
  if(ms===45000)arms++;
  if(ms===1500)retries++;
  return realTimeout(callback,ms===45000?60:ms===1500?5:ms,...args);
 };
 globalThis.fetch=async(_,options)=>{
  calls++;
  return new Response(new ReadableStream({start(controller){
   controller.enqueue(new TextEncoder().encode(': heartbeat\n\n'));
   options.signal.addEventListener('abort',()=>controller.error(Error('idle')),{once:true});
  }}));
 };
 transport.onStatus=()=>{};
 const task=transport.connect({code:'LOCAL0',playerId:'local',playerToken:''});
 for(let i=0;i<100&&calls<2;i++)await delay(10);
 transport.controller.abort();await task;
 assert(calls>=2&&arms>=3&&retries>=1);
 console.log('SSE heartbeat reset and silent 45s watchdog reconnect passed (accelerated test clock)');
}finally{globalThis.setTimeout=realTimeout;globalThis.fetch=realFetch}
