import {isRoomView} from './src/shared/protocol.ts';
import {bombPair} from './src/shared/bomb.ts';
import {availableActions,createGame,makeCard,playCard,endTurn,uraniumElement,normalizeSpeciesForEnvironment,setEnvironment,stableForm} from './src/shared/engine.ts';
import {SPONTANEOUS_REACTIONS} from './src/shared/half-reactions.ts';
import {recordsCSV} from './src/shared/records.ts';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {withServer} from './test-server.mjs';

await withServer(async origin=>{
 const api=origin+'/api/rooms';
 assert.deepEqual(await (await fetch(origin+'/api/health')).json(),{ok:true});
 const page=await (await fetch(origin)).text();
 const paths=Array.from(page.matchAll(/(?:src|href)="\/(assets\/[\w.-]+\.(?:js|css))"/g),m=>m[1]);
 assert(paths.some(p=>p.endsWith('.css'))&&paths.some(p=>p.endsWith('.js')));
 for(const path of ['index.html',...paths]){
  const asset=await fetch(origin+'/'+path);
  assert.equal(asset.status,200);
  assert(asset.headers.get('content-type').startsWith('text/'+(path.endsWith('js')?'javascript':path.split('.')[1])));
  const body=await asset.text();
  assert(body.length>0);
  if(path==='index.html')assert.equal(page,body);
  if(path.endsWith('.js')){
   assert.doesNotMatch(body,/^\s*</);
   assert.equal(body,await readFile(new URL('./dist/client/'+path,import.meta.url),'utf8'));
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
   assert(isRoomView(view),'invalid SSE view: '+view.phase);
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
  await act({...env,ph:'neutral'},400);
  await act({...env,revision:String(view.revision)},400);
  await act({...env,winner:0},400);
  await act({type:'unknown'},400);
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
  const card=view.state.hands[0].find(c=>['Ag+','Fe2+','Fe3+','Cu+','Cu2+','Cr2O7^2-','Al3+','Zn2+','SO2'].includes(c.species.formula))
   ??view.state.hands[0].find(c=>c.templateType!=='UTILITY');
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
  if(!aiCount&&card){
   const expected=createGame(2,4,{ph:'base',atmosphere:'inert'});
   expected.solution=[makeCard(card.species.formula,.37)];
   normalizeSpeciesForEnvironment(expected);
   setEnvironment(expected,'acid','inert');
   const guest=await stream(members[1]);await guest.next();
   await act({...env,ph:'acid'},200,members[1]);
   view=await events.next();
   const peer=await guest.next();
   for(const zone of ['solution','solids','gases']){
    const amounts=s=>s[zone].map(c=>[c.species.formula,c.mol]);
    assert.deepEqual(amounts(view.state),amounts(expected));
    assert.deepEqual(peer.state[zone],view.state[zone]);
   }
   assert(!('oxideCarry' in view.state)&&!('oxideCarry' in peer.state));
   assert.deepEqual(peer.state.hands[0],{count:10});
   await guest.close();
  }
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
 // An ordinary whole-card play hands off automatically. Both seats must
 // see the same capped air event, including after a fresh SSE connection.
 let airVerified=false;
 for(let attempt=0;attempt<30&&!airVerified;attempt++){
  const host=await post('',{playerCount:2,aiCount:0,initialHand:25,ph:'acid',atmosphere:'air',nickname:'A'},null,201);
  const path='/'+host.code,peer=await post(path+'/join',{nickname:'B'});
  for(const m of [host,peer])await post(path+'/ready',{ready:true},m);
  await post(path+'/start',{},host);
  const a=await stream(host);let view=await a.next();
  const target=view.state.hands[0].find(c=>['Cu+','Fe2+','NO2-','I-'].includes(c.species.formula));
  if(target){
   for(const action of [{type:'env',ph:'acid',atmosphere:'air'},{type:'playCard',cardId:target.id,mol:1}]){
    await post(path+'/action',{...action,revision:view.revision},host);view=await a.next();
   }
   const b=await stream(peer),other=await b.next();
   const rows=s=>s.logs.filter(r=>r.type==='air-oxidation');
   assert.equal(view.state.turn,2);assert.equal(view.state.actionPoints,1);
   assert.equal(rows(view.state).length,1);assert.deepEqual(rows(view.state),rows(other.state));
   const [row]=rows(other.state);
   assert.equal(row.consumed[target.species.formula],.1);assert.equal(row.reward,0);
   assert.deepEqual(other.state.hands[0],{count:24});assert.equal(other.state.hands[1].length,25);
   const csv=recordsCSV(other.state.logs,String);
   assert(csv.includes('air-oxidation')&&!csv.includes('chain')&&!csv.includes(target.id));
   await b.close();airVerified=true;
  }
  await post(path+'/leave',{},host);await a.close();
 }
 assert(airVerified);console.log('联机空气氧化上限、公开记录与重连通过');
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
  const target=hand.find(c=>uraniumElement(c));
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
   assert.equal(view.state.solids.find(c=>c.id===uranium.id).uraniumRemaining,4);
   const streamB=await stream(peer),other=await streamB.next();
   assert.deepEqual(other.state.solids,view.state.solids);
   assert(!JSON.stringify(other).includes(target.id));
   assert(!other.state.logs.some(l=>l.text.includes('跃迁为')));
   assert(!recordsCSV(other.state.logs,()=> 'B').includes('跃迁为'));
   assert(recordsCSV(view.state.logs,()=> 'A').includes('跃迁为'));
   assert.equal(other.state.turn,2);assert.equal(other.state.deckCount,180);
   assert.deepEqual(other.state.hands[0],{count:9});
   assert.equal(view.state.pendingUranium,null);
   const otherTarget=other.state.hands[1].find(c=>uraniumElement(c));
   if(otherTarget){
    assert.deepEqual(other.state.pendingUranium,{player:1,mode:'field'});
    await post(path+'/action',{type:'env',ph:'acid',atmosphere:'air',revision:other.revision},peer,400);
    await post(path+'/action',{type:'uraniumChoice',cardId:otherTarget.id,revision:other.revision},peer);
    const hidden=await streamA.next(),visible=await streamB.next();
    assert(visible.state.envSwitchAvailable&&!visible.state.pendingUranium);
    assert(visible.state.logs.some(l=>l.privatePlayer===1&&l.text.includes('永久跃迁')));
    assert(!hidden.state.logs.some(l=>l.privatePlayer===1));
    assert(!JSON.stringify(hidden).includes(otherTarget.id));
    testedUranium=true;
   }
   await streamB.close();
  }
  await post(path+'/leave',{},host);await streamA.close();
 }
 assert(testedUranium);console.log('联机铀选择、额度和隐私通过');
 // Exercise both combo paths against the real HTTP / SSE service. No test
 // hooks on the server. Select a deal with the cards needed for each path.
 const env={type:'env',ph:'acid',atmosphere:'inert'};
 let active=false,defended=false,stacked=false;
 for(let attempt=0;attempt<180&&(!active||!defended||!stacked);attempt++){
  const host=await post('',{...env,playerCount:2,aiCount:0,initialHand:25,nickname:'A'},null,201);
  const path='/'+host.code,peer=await post(path+'/join',{nickname:'B'});
  for(const m of [host,peer])await post(path+'/ready',{ready:true},m);
  await post(path+'/start',{},host);
  const A=await stream(host),B=await stream(peer);
  try{
   let a=await A.next(),b=await B.next();
   const send=async(who,intent,status=200)=>{
    await post(path+'/action',{...intent,revision:a.revision},who,status);
    if(status!==200)return;
    a=await A.next();b=await B.next();
    assert.equal(a.revision,b.revision);assert.equal(a.state.deckCount,b.state.deckCount);
    assert.deepEqual(a.state.hands[1],{count:b.state.hands[1].length});
    assert.deepEqual(b.state.hands[0],{count:a.state.hands[0].length});
    assert.deepEqual(a.state.logs.filter(r=>r.privatePlayer==null),b.state.logs.filter(r=>r.privatePlayer==null));
   };
   const hostHand=a.state.hands[0],other=b.state.hands[1];
   const utility=(h,kind)=>h.find(c=>c.species.formula===kind);
   const sodium=bombPair(hostHand),counter=bombPair(other);
   const uranium=utility(other,'铀'),target=other.find(c=>uraniumElement(c));
   // A charged card may become a gas or yield <1 mol after acid normalization.
   const liquid=hostHand.find(({species:s})=>s.state==='aqueous'&&s.charge!==0&&
    stableForm({env},s.formula)[0]===s.formula&&
    !SPONTANEOUS_REACTIONS.some(r=>r.environment===env.ph&&r.reductant===s.formula));
   const distill=utility(hostHand,'蒸馏');
   if(!stacked){
    const stack=hostHand.filter(c=>c.templateType!=='UTILITY').find(c=>hostHand.some(d=>d!==c&&d.species.formula===c.species.formula));
    if(stack){
     const choices=hostHand.filter(c=>c.templateType!=='UTILITY'&&c.species.formula!==stack.species.formula);
     const test=createGame(2,4,{atmosphere:'inert'});
     let pair;
     search:for(const x of choices)for(const y of choices){
      if(x===y)continue;
      const t=structuredClone(test);
      t.hands[0]=[structuredClone(x),structuredClone(y),makeCard('Na+')];
      setEnvironment(t,'acid','inert');playCard(t,0,x.id);
      if(t.currentPlayer!==1)continue;
      setEnvironment(t,'acid','inert');endTurn(t);setEnvironment(t,'acid','inert');
      playCard(t,0,y.id);
      if(t.actionPoints>=1.30){pair=[x,y];break search}
     }
     if(pair){
      await send(host,env);await send(host,{type:'playCard',cardId:pair[0].id,mol:1});
      await send(peer,env);await send(peer,{type:'endTurn'});await send(host,env);
      await send(host,{type:'playCard',cardId:pair[1].id,mol:1});
      const units=()=>a.state.hands[0].filter(c=>c.species.formula===stack.species.formula).reduce((sum,c)=>sum+Math.round(100*c.mol),0);
      const old=units();
      await send(host,{type:'playCard',cardId:stack.id,mol:1.301},400);
      await send(host,{type:'playCard',cardId:stack.id,mol:1.30});
      assert.equal(units(),old-130);assert.equal(a.state.logs.filter(l=>l.type==='play'&&l.playedMol===1.30).length,1);
      const reloaded=await stream(host);assert.deepEqual(await reloaded.next(),a);await reloaded.close();
      stacked=true;continue;
     }
    }
   }
   if(!defended&&counter&&liquid&&distill){
    await send(host,env);await send(host,{type:'playCard',cardId:liquid.id,mol:1});
    assert.equal(a.state.currentPlayer,1);assert.equal(a.state.turn,2);
    assert(a.state.envSwitchAvailable&&a.state.logs.some(l=>l.type==='end'&&l.text.includes('自动')));
    await send(host,{type:'endTurn'},409);
    await send(peer,env);await send(peer,{type:'endTurn'});
    assert.equal(b.state.turn,3);assert.equal(b.state.hands[1].length,other.length);
    await send(host,env);
    assert.deepEqual(a.state.solution.map(c=>[c.species.formula,c.mol]),[[liquid.species.formula,1]]);
    await send(host,{type:'utility',cardId:distill.id});
    assert.equal(a.state.pendingDefense.player,1);assert.deepEqual(a.state.pendingDefense,b.state.pendingDefense);
    const replay=await stream(peer);assert.deepEqual(await replay.next(),b);await replay.close();
    const block={type:'block',...counter};
    await send(host,block,409);
    await send(peer,{...block,sodiumId:liquid.id},400);
    await send(peer,block);
    assert(!a.state.pendingDefense);assert.equal(a.state.currentPlayer,1);
    assert.equal(a.state.deckCount,148);assert.equal(b.state.hands[1].length,24);
    assert.equal(a.state.hands[0].length,24);assert.equal(a.state.logs.filter(l=>l.playedCard==='王炸抵挡'&&l.type==='draw').length,2);
    assert(a.state.logs.some(l=>l.bomb?.kind==='block'));
    await send(peer,block,400);
    defended=true;
   }else if(!active&&sodium&&uranium&&target){
    // Find a genuine two-card reaction which funds the 2 mol action.
    let first,second;
    const normal=hostHand.filter(c=>c.templateType!=='UTILITY');
    outer:for(const x of normal)for(const y of normal){
     if(x.id===y.id)continue;
     const test=createGame(2,4,{atmosphere:'inert'});
     test.hands[0]=[structuredClone(x),structuredClone(y),makeCard('Na+')];
     setEnvironment(test,'acid','inert');playCard(test,0,x.id);
     if(test.currentPlayer!==1)continue;
     setEnvironment(test,'acid','inert');endTurn(test);setEnvironment(test,'acid','inert');
     playCard(test,0,y.id);
     if(test.actionPoints>=2){first=x;second=y;break outer}
    }
    const follow=hostHand.find(c=>c!==first&&c.species.formula!==second?.species.formula&&uraniumElement(c));
    if(!first||!follow)continue;
    const bomb={type:'bomb',...sodium};
    await send(host,bomb,400);await send(host,env);await send(host,bomb,400);
    await send(host,{type:'playCard',cardId:first.id,mol:1});assert.equal(a.state.currentPlayer,1);
    await send(peer,env);await send(peer,{type:'utility',cardId:uranium.id});
    await send(peer,{type:'uraniumChoice',cardId:target.id});
    assert(a.state.pendingUranium&&!b.state.pendingUranium);
    await send(host,{type:'uraniumChoice',cardId:follow.id});
    await send(host,env);await send(host,{type:'playCard',cardId:second.id,mol:1});
    assert(a.state.actionPoints>=2);
    const deck=a.state.deckCount,size=a.state.hands[0].length;
    await send(host,{...bomb,sodiumId:target.id},400);
    await send(host,bomb);
    assert.equal(a.state.hands[0].length,size-1);assert.equal(a.state.deckCount,deck-2);
    assert.equal(a.state.solution.length+a.state.gases.length+a.state.solids.length,0);
    for(const [seat,who] of [host,peer].entries()){
     let firstId;
     for(const mode of ['up','down']){
      const [mine,hidden]=seat?[b,a]:[a,b];
      assert.equal(mine.state.pendingUranium.mode,mode);
      assert.equal(hidden.state.pendingUranium,null);assert.equal(hidden.state.choiceSeat,seat);
      assert.deepEqual(availableActions(hidden.state,1-seat),[]);
      const action=availableActions(mine.state,seat)[0];
      const cardId=mine.state.hands[seat][action.index].id;
      if(mode==='up')firstId=cardId;
      else{
       assert.equal(mine.state.pendingUranium.firstId,firstId);
       assert(!JSON.stringify(hidden).includes(firstId));
       const replay=await stream(who);assert.deepEqual(await replay.next(),mine);await replay.close();
       await send(who,{type:'uraniumChoice',cardId:firstId},400);
      }
      await send(who,{type:'uraniumChoice',cardId});
     }
    }
    assert.equal(a.state.currentPlayer,1);
    for(const v of [a,b]){
     assert(v.state.logs.some(l=>l.bomb?.kind==='clear'&&l.bomb.uranium));
     assert(!v.state.solids.some(c=>c.uraniumRemaining)&&!v.state.pendingUranium);
     const changes=v.state.logs.filter(l=>l.bomb?.kind==='atom');
     assert.equal(recordsCSV(v.state.logs,String).split('铀原子').length,3);
     assert.equal(changes.length,2);assert(changes.every(l=>l.privatePlayer===v.state.seat));
    }
    active=true;
   }
  }finally{await post(path+'/leave',{},host);await A.close();await B.close()}
 }
 assert(active&&defended&&stacked);console.log('联机整摞 1.30 mol 投放、王炸通过 · 真实反应赚取额度、铀原子升降隐私、抵挡重连、越权与重放拒绝');
});
