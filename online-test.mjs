import {recordsCSV} from './dist/records.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {withServer} from './test-server.mjs';

await withServer(async origin=>{
 const api=origin+'/api/rooms';
 assert.deepEqual(await (await fetch(origin+'/api/health')).json(),{ok:true});
 for(const path of ['index.html','style.css','game.js','account-ui.js','panels.js','records.js','engine.js','transport.js','chem-data.js']){
  const asset=await fetch(origin+'/'+path);
  assert.equal(asset.status,200);
  assert(asset.headers.get('content-type').startsWith('text/'+(path.endsWith('js')?'javascript':path.split('.')[1])));
  const body=await asset.text();
  assert(body.length>0);
  if(path==='index.html')assert.match(body,/<script type="module" src="\/game\.js"[^>]*>/);
  if(path.endsWith('.js')){
   assert.doesNotMatch(body,/^\s*</);
   assert.equal(body,await readFile(new URL('./dist/'+path,import.meta.url),'utf8'));
   const head=await fetch(origin+'/'+path+'?v=test',{method:'HEAD'});
   assert.equal(head.status,200);
   assert.equal(head.headers.get('content-type'),asset.headers.get('content-type'));
  }
 }
 for(const path of ['missing.js','server.js','rooms.js','accounts.js','avatar.js']){
  const missing=await fetch(origin+'/'+path);
  assert.equal(missing.status,404);
  assert.doesNotMatch(await missing.text(),/<html/i);
 }
 async function post(path,body={},who,status=200){
  const res=await fetch(api+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+who?.playerToken},body:JSON.stringify(body)});
  const data=await res.json();
  assert.equal(res.status,status,JSON.stringify(data));return data;
 }
 async function stream(who){
  const res=await fetch(api+'/'+who.code+'/events',{headers:{Authorization:'Bearer '+who.playerToken},signal:AbortSignal.timeout(20000)});
  assert.equal(res.status,200);
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='',revision=-1;
  return {close:()=>reader.cancel(),async next(){
   while(!buffer.includes('\n\n')){
    const {value,done}=await reader.read();assert(!done);buffer+=value;
   }
   const boundary=buffer.indexOf('\n\n'),frame=buffer.slice(0,boundary);
   buffer=buffer.slice(boundary+2);
   if(!frame.includes('data: '))return this.next();
   const view=JSON.parse(frame.split('data: ')[1]);
   assert(view.revision>revision);revision=view.revision;
   assert(!JSON.stringify(view).includes('playerToken'));
   return view;
  }};
 }
 for(const [playerCount,initialHand,left] of [[4,25,100],[8,25,0],[9,22,2],[10,20,0],[11,18,2],[12,16,8]]){
  const config={playerCount,initialHand,aiCount:playerCount-1,ph:'acid',atmosphere:'inert'};
  const error=await post('',{...config,initialHand:initialHand+1},null,400);
  assert(error.error.includes('4–'+initialHand));
  const host=await post('',config,null,201),path='/'+host.code;
  await post(path+'/ready',{ready:true},host);
  await post(path+'/start',{},host);
  const events=await stream(host),view=await events.next();
  assert.equal(view.config.initialHand,initialHand);
  assert.equal(view.state.deckCount,left);
  assert.equal(view.state.hands.length,playerCount);
  assert(view.state.hands.every(h=>(h.length??h.count)===initialHand));
  await post(path+'/leave',{},host);await events.close();
 }
 console.log('联机起手上限、超限拒绝、余牌数通过');
 for(const [playerCount,aiCount] of [[2,0],[12,0],[12,11]]){
  const config={playerCount,aiCount,initialHand:10,ph:'base',atmosphere:'inert',nickname:'房主'};
  for(const bad of [{playerCount:13},{aiCount:playerCount},{initialHand:3},{initialHand:4.5}])
   await post('',{...config,...bad},null,400);
  const host=await post('',config,null,201),path='/'+host.code,members=[host];
  assert(!('maxTurns' in (await (await fetch(api+path)).json()).config));
  await post(path+'/start',{},host,409);
  for(let i=1;i<playerCount-aiCount;i++)members.push(await post(path+'/join',{nickname:'客人'+i}));
  await post(path+'/join',{nickname:'多余'},null,409);
  for(const m of members)await post(path+'/ready',{ready:true},m);
  const lobby=await (await fetch(api+path)).json();
  assert.equal(lobby.members.length,members.length);
  assert(!lobby.state&&!JSON.stringify(lobby).includes('playerToken'));
  if(members[1])await post(path+'/start',{},members[1],403);
  const events=await stream(host);
  assert.equal((await events.next()).phase,'lobby');
  await post(path+'/start',{},host);
  let view=await events.next();
  assert.equal(view.state.deckCount,200-10*playerCount);
  assert(!view.state.deck);
  assert.deepEqual(view.state.hands[1],{count:10});
  assert.equal(view.state.hands[0].length,10);
  const act=(body,status=200,m=host)=>post(path+'/action',{revision:view.revision,...body},m,status);
  const env={type:'env',ph:'base',atmosphere:'inert'};
  await act({type:'endTurn'},400);
  if(members[1])await act(env,409,members[1]);
  await act(env);view=await events.next();
  await act(env,400);
  await act({type:'endTurn',revision:0},409);
  if(members[1]){
   const guest=await stream(members[1]),peer=await guest.next();
   assert.deepEqual(peer.state.hands[0],{count:10});
   await act({type:'playCard',cardId:peer.state.hands[1][0].id,mol:.1},400);
   await guest.close();
  }
  const card=view.state.hands[0].find(c=>c.templateType!=='UTILITY');
  if(card){
   const play={type:'playCard',cardId:card.id};
   for(const mol of [null,0,-.1,.001,1.01,'0.37'])await act({...play,mol},400);
   await act({...play,type:'utility'},400);
   await act({...play,mol:.37});view=await events.next();
   assert.equal(view.state.hands[0].find(c=>c.id===card.id).mol,.63);
   assert.equal(view.state.actionPoints,.63);
   await act({...play,mol:.64},400);
  }
  const restore=await stream(host);
  assert.deepEqual(await restore.next(),view);await restore.close();
  await act({type:'endTurn'});view=await events.next();
  assert.equal(view.state.currentPlayer,1);
  if(aiCount){
   for(let i=0;i<2;i++){
    const start=Date.now();view=await events.next();assert(Date.now()-start>=900);
    if(!i)assert(!view.state.envSwitchAvailable);
   }
  }
  await post(path+'/leave',{},host);
  assert.equal((await events.next()).phase,'closed');
  await events.close();
  assert.equal((await fetch(api+path)).status,404);
  console.log('联机通过', {playerCount,aiCount,split:!!card,revision:view.revision});
 }
 // Use only public APIs. Deal until a host has uranium and a legal upgrade.
 let testedUranium=false;
 for(let attempt=0;attempt<80&&!testedUranium;attempt++){
  const host=await post('',{playerCount:2,aiCount:0,initialHand:10,ph:'acid',atmosphere:'inert',nickname:'A'},null,201);
  const path='/'+host.code,peer=await post(path+'/join',{nickname:'B'});
  for(const m of [host,peer])await post(path+'/ready',{ready:true},m);
  await post(path+'/start',{},host);
  const streamA=await stream(host);
  let view=await streamA.next();
  const hand=view.state.hands[0];
  const uranium=hand.find(c=>c.species.formula==='铀');
  const target=hand.find(c=>['Fe','Zn','Ag','Na','Cl','S','O'].includes(c.templateName)&&c.templateType!=='UTILITY');
  if(uranium&&target){
   const act=(intent,status=200)=>post(path+'/action',{...intent,revision:view.revision},host,status);
   await act({type:'env',ph:'acid',atmosphere:'inert'});view=await streamA.next();
   await act({type:'utility',cardId:uranium.id,mol:1},400);
   await act({type:'utility',cardId:uranium.id});view=await streamA.next();
   assert(view.state.pendingUranium);assert.equal(view.state.actionPoints,0);
   await act({type:'endTurn'},400);
   await act({type:'uraniumChoice',cardId:uranium.id},400);
   await act({type:'uraniumChoice',cardId:target.id,mol:1},400);
   await act({type:'uraniumChoice',cardId:target.id});view=await streamA.next();
   assert.equal(view.state.currentPlayer,1);assert.equal(view.state.hands[0].length,9);
   assert.equal(view.state.uraniumTurns[0],5);
   const streamB=await stream(peer),other=await streamB.next();
   assert(!JSON.stringify(other).includes(target.id));
   assert(!other.state.logs.some(l=>l.text.includes('跃迁为')));
   assert(!recordsCSV(other.state.logs,()=> 'B').includes('跃迁为'));
   assert(recordsCSV(view.state.logs,()=> 'A').includes('跃迁为'));
   assert.equal(other.state.turn,2);assert.equal(other.state.deckCount,180);
   assert.deepEqual(other.state.hands[0],{count:9});
   await streamB.close();testedUranium=true;
  }
  await post(path+'/leave',{},host);await streamA.close();
 }
 assert(testedUranium);console.log('联机铀选择、额度和隐私通过');
});
