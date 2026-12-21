// Optional integration test. Uses the installed Chromium browser, no npm packages.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {withServer,testPort} from './test-server.mjs';

async function browser(origin,test){
 const dir=await mkdtemp(join(tmpdir(),'redox-test-'));
 const debugPort=await testPort();
 const child=spawn(process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--disable-gpu','--remote-debugging-port='+debugPort,'--user-data-dir='+dir,'about:blank'],
  {windowsHide:true,stdio:'ignore'});
 let ws;
 try{
  let tabs;
  for(let i=0;i<100&&!tabs;i++){
   await delay(100);
   tabs=await fetch('http://127.0.0.1:'+debugPort+'/json/list').then(r=>r.json()).catch(()=>null);
  }
  assert(tabs,'缺少 Chromium 调试端口，请指定 BROWSER_PATH');
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>ws.onopen=resolve);
  let seq=0;const callbacks=new Map(),errors=[];
  ws.onmessage=({data})=>{
   const {id,result,error,method,params}=JSON.parse(data);
   if(id){callbacks.get(id)?.(result,error);callbacks.delete(id)}
   if(method==='Runtime.exceptionThrown'||method==='Runtime.consoleAPICalled'&&params.type==='error'||method==='Log.entryAdded'&&params.entry.level==='error')errors.push(params);
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++seq;callbacks.set(id,(result,error)=>error?reject(Error(error.message)):resolve(result));
   ws.send(JSON.stringify({id,method,params}));
  });
  const js=async expression=>{
   const res=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
   if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description||expression);
   return res.result.value;
  };
  const wait=async expression=>{
   for(let i=0;i<120;i++){if(await js(expression))return;await delay(50)}
   throw Error(expression+' timed out '+JSON.stringify(errors)+' '+await js('document.body.innerText.slice(0,350)'));
  };
  await send('Runtime.enable');await send('Log.enable');await send('Page.enable');
  await send('Page.navigate',{url:origin});
  await wait("document.body?.dataset.view==='start'");
  const click=selector=>js("document.querySelector('"+selector+"').click()");
  const type=async (selector,value)=>{
   await js("document.querySelector('"+selector+"').select()");
   if(value)await send('Input.insertText',{text:value});
   else for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Backspace',windowsVirtualKeyCode:8});
   assert.equal(await js("document.querySelector('"+selector+"').value"),value);
  };
  await test({js,click,type,send,wait});
  assert.deepEqual(errors,[]);
 }finally{
  if(ws?.readyState===1){ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await delay(500);ws.close()}
  if(child.exitCode===null)child.kill();
  await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:250});
 }
}
await withServer(async origin=>browser(origin,async({js,click,type,send,wait})=>{
 const visible=id=>js("!!document.querySelector('"+id+"').offsetWidth");
 assert(!await visible('.app-shell'));
 await click('#create-room-btn');
 assert(!await visible('#setup-abandon'));
 for(const field of ['#player-count','#ai-count','#hand-count']){
  for(const val of ['','1','-1','4.5','999']){
   await type(field,val);
   await js('document.activeElement.blur()');
   assert.equal(await js("document.querySelector('"+field+"').value"),val);
  }
  await js('document.activeElement.blur()');
  assert(await js("!!document.querySelector('#setup-error').textContent"));
  await click('#start-game');
  assert.equal(await js('document.activeElement.id'),field.slice(1));
  await type(field,field==='#player-count'?'12':field==='#ai-count'?'0':'10');
 }
 await type('#player-count','8');await type('#player-count','2');await type('#ai-count','0');
 await click('#start-game');await wait("document.body.dataset.view==='lobby'");
 const code=await js("document.querySelector('#room-code').textContent");
 await browser(origin,async guest=>{
  await guest.click('#join-btn');await guest.type('#join-code',code);
  await guest.type('#join-name','访客');await guest.click('#join-submit');
  await guest.wait("document.body.dataset.view==='lobby'");
  await guest.click('#ready');
 await click('#ready');await wait("!document.querySelector('#room-start').disabled");
 await click('#room-start');await wait("document.querySelector('#env-modal').offsetWidth");
 await click('#confirm-env');await wait("!document.querySelector('#env-modal').offsetWidth");
 await click('.card:not(.utility-card)');
 for(const val of ['','0','-0.1','1.01','999','0.001']){
  await type('#mol-input',val);await click('#play-card');
  assert(await visible('#modal'));assert.equal(await js('document.activeElement.id'),'mol-input');
 }
 await type('#mol-input','0.36');
 for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'ArrowUp',windowsVirtualKeyCode:38});
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.37');
 await type('#mol-input','0.1');await js('document.activeElement.blur()');
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.10');
 await js("const slider=document.querySelector('#mol-range');slider.value=.25;slider.dispatchEvent(new Event('input'))");
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.25');
 await type('#mol-input','');await type('#mol-input','0.37');
 assert.equal(await js("document.querySelector('#mol-range').value"),'0.37');
 await send('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:false});
 assert(await js("document.querySelector('#play-card').getBoundingClientRect().bottom<=640&&document.documentElement.scrollWidth<=360"));
 await click('#play-card');await wait("document.querySelector('#ap').innerText.includes('0.63')");
 await send('Page.reload');await delay(300);
 await wait("document.body.dataset.view==='game'&&document.querySelector('#ap').innerText.includes('0.63')");
 await click('#end-turn');
 await guest.wait("document.querySelector('#env-modal').offsetWidth");
 await guest.click('#confirm-env');
 await guest.wait("!document.querySelector('#env-modal').offsetWidth");
 assert.equal(await guest.js("document.querySelectorAll('.card').length"),10);
 await guest.click('#end-turn');
 await wait("document.querySelector('#env-modal').offsetWidth");
 await click('#confirm-env');
 await wait("!document.querySelector('#env-modal').offsetWidth");
 await js("window.confirm=()=>true");await click('#settings-btn');
 await wait("document.body.dataset.view==='start'");
 await guest.wait("document.body.dataset.view==='start'");
 // Play a real two-seat match through the UI. Skip deals with forced
 // draws, and let the guest pass after their first 0.01 mol action.
 let won=false;
 for(let deal=0;deal<30&&!won;deal++){
  await click('#create-room-btn');await type('#player-count','2');await type('#ai-count','0');await type('#hand-count','4');
  await click('#start-game');await wait("document.body.dataset.view==='lobby'");
  const room=await js("document.querySelector('#room-code').textContent");
  await guest.click('#join-btn');await guest.type('#join-code',room);await guest.click('#join-submit');
  await guest.wait("document.body.dataset.view==='lobby'");await guest.click('#ready');
  await click('#ready');await wait("!document.querySelector('#room-start').disabled");
  await click('#room-start');
  const env="!!document.querySelector('#env-modal').offsetWidth";
  await wait(env);
  const normal=".card:not(.utility-card)";
  for(let i=0;i<4;i++){
   await click('#confirm-env');await wait('!'+env);
   if(await js("!!document.querySelector('.utility-card')||document.querySelectorAll('.card').length!=="+(4-i)))break;
   await click(normal);await click('#play-card');
   await wait("!document.querySelector('#modal').offsetWidth");
   if(await js("document.querySelector('#logs').innerText.includes('获得胜利')")){
    won=true;break;
   }
   await click('#end-turn');await guest.wait(env);
   await guest.click('#confirm-env');await guest.wait('!'+env);
   if(i===0&&await guest.js("!!document.querySelector('.card:not(.utility-card)')")){
    await guest.click(normal);await guest.type('#mol-input','0.01');await guest.click('#play-card');
    await guest.wait("!document.querySelector('#modal').offsetWidth");
   }
   await guest.click('#end-turn');await wait(env);
  }
  if(!won){
   if(await js(env)){await click('#confirm-env');await wait('!'+env)}
   await click('#settings-btn');
   await wait("document.body.dataset.view==='start'");await guest.wait("document.body.dataset.view==='start'");
  }
 }
 assert(won,'未完成双人终局');
 await delay(450);assert(!await visible('#winner-screen'));
 for(const client of [{js,click,wait},guest]){
  await client.wait("document.body.dataset.view==='result'");
  assert(await client.js("document.querySelector('#restart').getBoundingClientRect().top<55&&document.querySelector('#restart').getBoundingClientRect().right>innerWidth-50"));
  await client.click('#last-turn-btn');
  assert(await client.js("document.querySelector('#last-turn-logs').innerText.includes('获得胜利')"));
  await client.click('#last-turn-close');
 }
 await click('#restart');await wait("document.body.dataset.view==='start'");
 await delay(500);assert.equal(await guest.js('document.body.dataset.view'),'result');
 await guest.send('Page.reload');await delay(350);
 await guest.wait("document.body.dataset.view==='result'");
 await guest.click('#last-turn-btn');
 assert(await guest.js("document.querySelector('#last-turn-logs').innerText.includes('获得胜利')"));
 await guest.click('#last-turn-close');await guest.click('#restart');await guest.wait("document.body.dataset.view==='start'");
 await delay(350);
 assert.deepEqual(await (await fetch(origin+'/api/health')).json(),{ok:true});
 await click('#create-room-btn');await click('#start-game');
 await wait("document.body.dataset.view==='lobby'");
 await click('#leave');await wait("document.body.dataset.view==='start'");
 console.log('Online final passed: both clients retained result and exited independently; health and new room passed');

 });
 await send('Emulation.clearDeviceMetricsOverride');
 await click('#single-player-btn');await type('#player-count','4');await type('#ai-count','2');await type('#hand-count','10');
 await click('#start-game');await click('#confirm-env');
 const seats=await js("document.querySelector('#seats').innerText");
 await click('#settings-btn');assert(await visible('#setup-abandon'));
 assert(await js("document.querySelector('#setup-abandon').offsetTop===document.querySelector('#setup-cancel').offsetTop"));
 await click('#setup-back');assert.equal(await js("document.querySelector('#seats').innerText"),seats);
 if(await js("!!document.querySelector('.utility-card')")){
  await click('.utility-card');assert(!await visible('#split-controls'));await click('#modal-close');
 }
 await click('.card:not(.utility-card)');await type('#mol-input','0.37');await click('#play-card');
 assert(await js("document.querySelector('#ap').innerText.includes('0.63')"));
 await click('#end-turn');await delay(500);
 assert(await js("document.querySelector('#reaction-state').innerText.includes('等待')"));
 await delay(750);assert(await js("document.querySelector('#reaction-state').innerText.includes('出牌')"));
 // Finish a real hot-seat game. Choose a four-species hand and pass other seats.
 await click('#settings-btn');
 await type('#player-count','12');await type('#ai-count','0');await type('#hand-count','4');
 await click('#start-game');
 const finished=await js(`(()=>{
  const q=s=>document.querySelector(s),click=s=>q(s).click();
  for(let deal=0;deal<20;deal++){
   click('#confirm-env');
   if(!q('.utility-card')){
    for(let i=0;i<4;i++){
     click('.card');click('#play-card');
     if(i===3&&q('#logs').innerText.includes('获得胜利'))return true;
     if(q('#env-modal').offsetWidth)break;
     if(i<3){
      click('#end-turn');
      for(let seat=1;seat<12;seat++){click('#confirm-env');click('#end-turn')}
      click('#confirm-env');
     }
    }
   }
   if(q('#env-modal').offsetWidth)click('#confirm-env');
   click('#settings-btn');click('#start-game');
  }
  return false
 })()`);
 assert(finished);
 await delay(450);assert(!await visible('#winner-screen'));
 await wait("document.body.dataset.view==='result'");
 await click('#last-turn-btn');assert(await visible('#last-turn-screen'));
 assert(await js("document.querySelector('#last-turn-logs').innerText.includes('获得胜利')"));
 await click('#last-turn-close');assert(await visible('#winner-screen'));assert(!await visible('#landing-screen'));
 await click('#restart');assert(await visible('#landing-screen'));
 // Stage the pre-burst board only. The unchanged engine handles the environment conversion.
 await click('#single-player-btn');await type('#player-count','2');await type('#ai-count','0');await click('#start-game');
 await js(`(async()=>{
  const {localTransport}=await import('./transport.js');
  const {makeCard}=await import('./engine.js');
  const dispatch=localTransport.dispatch;
  localTransport.dispatch=function(s,intent){
   localTransport.dispatch=dispatch;
   s.solution=[makeCard('Cr2O7^2-',8)];
   return dispatch.call(this,s,intent);
  };
  document.querySelector('#turn-ph').value='base';
 })()`);
 await click('#confirm-env');await wait("document.body.dataset.view==='result'");
 assert(await visible('#continue-game'));
 await click('#last-turn-btn');assert(await js("document.querySelector('#last-turn-logs').innerText.includes('爆仓')"));
 await click('#last-turn-close');await click('#continue-game');
 assert(await visible('#env-modal'));await click('#confirm-env');
 assert.equal(await js("document.querySelector('#capacity').innerText"),'0.00');
 console.log('Browser passed: burst settlement and continuation,  2 clients, delayed result, last turn, draft, blur, limits, 0.37, slider, mobile, room, reload, local, AI');
}));
