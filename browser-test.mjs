import {createServer as createVite} from 'vite';
import {testMenu,testMotion,testCardPanel,testLevels,testUtilityTurns} from './motion-test.mjs';
import {randomBytes} from 'node:crypto';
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
   assert(await js("document.querySelector('"+selector+"').value")===value,'input value mismatch: '+selector);
  };
  await test({js,click,type,send,wait});
  assert.deepEqual(errors,[]);
 }finally{
  if(ws?.readyState===1){ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await delay(500);ws.close()}
  if(child.exitCode===null)child.kill();
  await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:250});
 }
}
// Check the compiled app first. Exercise fixtures against the exact Vite modules
// loaded by the UI so the production bundle needs no test hooks.
async function withFrontend(test){
 return withServer(async(api,context)=>{
  await browser(api,async({js,click,type,wait})=>{
   await click('#single-player-btn');
   await type('#hand-count','25');
   await click('#start-game');
   await wait("document.querySelector('#env-modal').offsetWidth");
   await click('#confirm-env');
   await click('#hand .card:not(.utility-card)');
   await type('#mol-input','0.37');
   await click('#play-card');
   await wait("document.body.dataset.view==='game'&&!document.querySelector('#modal').offsetWidth");
   console.log('Production Vite assets, single-player and 0.37 mol split passed');
  });
  const vite=await createVite({logLevel:'error',server:{host:'127.0.0.1',port:await testPort(),strictPort:true,
   proxy:{'/api':{target:api,timeout:0,proxyTimeout:0}}}});
  try{
   await vite.listen();
   return await test(new URL(vite.resolvedUrls.local[0]).origin,context);
  }finally{await vite.close()}
 });
}
await withFrontend(async (origin,context)=>browser(origin,async({js,click,type,send,wait})=>{
 const visible=id=>js("!!document.querySelector('"+id+"').offsetWidth");
 assert(!await visible('.app-shell'));
 await testMenu({js,click,send,wait});
 for(const [button,screen,cancel] of [
  ['#single-player-btn','#setup-screen','#setup-cancel'],
  ['#settings-menu-btn','#settings-dialog','#settings-dialog .modal-close'],
  ['#join-btn','#join-screen','#join-cancel'],
  ['#create-room-btn','#setup-screen','#setup-cancel']
 ]){
  if(['#create-room-btn','#join-btn'].includes(button))await click('#online-btn');
  await click(button);
  assert(await visible(screen),button+' did not open '+screen);
  if(screen==='#settings-dialog'){
   assert(!await visible('#setup-screen'));
   assert.equal(await js("document.querySelector('#settings-dialog').querySelectorAll('input,select,textarea').length"),0);
  }
  await click(cancel);
  await wait("!document.querySelector('"+screen+"').offsetWidth");
  assert(await visible('#landing-screen'));
 }
 await click('#settings-menu-btn');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await wait("!document.querySelector('#settings-dialog').open");
 console.log('Menu buttons passed:',origin);
 if(process.argv.includes('--menu-only'))return;
 if(context){
  const password=randomBytes(16).toString('hex');
  await click('#login-btn');await type('#username','test_admin');await type('#password',context.adminPassword);
  await click('#auth-submit');await wait("!document.querySelector('#admin-btn').hidden");
  await click('#admin-btn');await wait("document.querySelector('#admin-users').innerText.includes('test_admin')");
  assert(!await visible('#profile-dialog'));
  await click('#admin-dialog .modal-close');await click('#profile-btn');await click('#logout');
  await wait("!document.querySelector('#guest-actions').hidden");
  await click('#register-btn');await type('#username','test_molecule');await type('#password',password);
  await type('#register-nickname','烧杯');await click('#auth-submit');
  await wait("document.querySelector('#profile-btn').textContent.includes('烧杯')");
  assert(!await visible('#admin-btn'));
  await click('#profile-btn');await type('#nickname','<img onerror>');await click('#profile-save');
  await wait("document.querySelector('#profile-btn strong').textContent==='<img onerror>'");
  assert(await js("!document.querySelector('#profile-btn img')"));
  await click('#profile-btn');await type('#nickname','实验员');
  await type('#signature','电荷 <b>守恒</b>');
  await click('#presets button');await click('#profile-save');
  await wait("document.querySelector('#profile-btn img')?.naturalWidth===128");
  await click('#profile-btn');
  await js(`(async()=>{
   const c=document.createElement('canvas');c.width=512;c.height=256;
   const ctx=c.getContext('2d');ctx.fillStyle='teal';ctx.fillRect(0,0,512,256);
   const pick=async(blob)=>{
    const dt=new DataTransfer(),input=document.querySelector('#avatar-file');
    dt.items.add(new File([blob],'picture.webp',{type:'image/webp'}));
    input.files=dt.files;
    await input.onchange();
   };
   await pick(new Blob([new Uint8Array(524289)]));
   if(!document.querySelector('#profile-dialog [role=alert]').textContent.includes('512'))throw Error('size');
   await pick(await new Promise(resolve=>c.toBlob(resolve,'image/webp')));
  })()`);
  assert.equal(await js("document.querySelector('#avatar-preview canvas').width"),128);
  await click('#profile-save');await wait("!document.querySelector('#profile-dialog').open");
  // Check the system decoder independently of the browser's PNG conversion.
  if(process.platform==='win32'){
   const {token}=await (await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username:'test_molecule',password})})).json();
   for(const mime of ['image/jpeg','image/webp']){
    const bytes=await js(`(()=>{const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');ctx.fillStyle='teal';ctx.fillRect(0,0,128,128);return c.toDataURL('${mime}').split(',')[1]})()`);
    const result=await fetch(origin+'/api/auth/avatar',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':mime},body:Buffer.from(bytes,'base64')});
    assert.equal(result.status,200,'System codec failed: '+mime);
   }
  }
  const newPass=()=>randomBytes(16).toString('hex');
  const changed=newPass(),replacement=newPass();
  async function signIn(name,secret){
   await click('#login-btn');await type('#username',name);await type('#password',secret);
   await click('#auth-submit');await wait("!document.querySelector('#account-actions').hidden");
  }
  async function change(value){
   await type('#new-password',value);await type('#confirm-password',value);
   await click('#password-submit');await wait("!document.querySelector('#password-dialog').open");
  }
  await click('#profile-btn');await click('#change-password');await type('#current-password',password);
  await change(changed);await click('#profile-btn');
  await click('#logout-all');await click('#confirm-accept');
  await wait("!document.querySelector('#guest-actions').hidden");
  assert(await js("!localStorage.getItem('redox.account.v1')"));
  await signIn('test_admin',context.adminPassword);
  const panel=async()=>{
   await click('#admin-btn');
   await wait("!document.querySelector('#admin-settings').disabled&&!!document.querySelector('.reset-password')");
  };
  const exitAdmin=async()=>{
   await click('#admin-dialog .modal-close');await click('#profile-btn');await click('#logout');
   await wait("!document.querySelector('#guest-actions').hidden");
  };
  await panel();await click('.reset-password');await change(replacement);
  await wait("document.querySelector('#audit-list').textContent.includes('重置密码')");
  await click('#registrationEnabled');await wait("!document.querySelector('#admin-settings').disabled");
  await click('#refresh-audit');await wait("document.querySelector('#audit-list').textContent.includes('修改准入')");
  await exitAdmin();await click('#register-btn');
  await wait("document.querySelector('#auth-dialog [role=alert]').textContent.includes('关闭注册')");
  assert(await js("document.querySelector('#auth-submit').disabled"));
  // The same dialog is reused. Wait for its queued close handler to clear the old form.
  await js(`new Promise(resolve=>{
   const dialog=document.querySelector('#auth-dialog');
   dialog.addEventListener('close',()=>resolve(true),{once:true});
   dialog.querySelector('.modal-close').click();
  })`);
  await signIn('test_admin',context.adminPassword);
  await panel();await click('#registrationEnabled');await wait("!document.querySelector('#admin-settings').disabled");
  await exitAdmin();await signIn('test_molecule',replacement);
  console.log('Account UI passed: text-only nickname, change, logout-all, admin reset, settings, audit, closed registration');
  console.log('Profile passed: register, admin panel, logout, presets, 512 KB limit, WebP crop, PNG and system codecs');
 }
 await click('#online-btn');await click('#create-room-btn');
 assert(await js("['player-count','ai-count','hand-count','initial-ph','initial-atmosphere'].every(id=>!document.getElementById(id).value)"));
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
 await type('#hand-count','25');
 for(const [players,max] of [[4,25],[8,25],[9,22],[10,20],[11,18],[12,16]]){
  await type('#player-count',String(players));
  assert.equal(await js("document.querySelector('#hand-count').max"),String(max));
  assert.equal(await js("document.querySelector('#hand-count').value"),'25');
  assert((await js("document.querySelector('#deal-hint').textContent")).includes('最多 '+max+' 张'));
  if(max<25){
   await click('#start-game');
   assert.equal(await js('document.activeElement.id'),'hand-count');
   assert(await visible('#setup-screen'));
  }
 }
 await type('#player-count','8');await type('#ai-count','6');
 assert((await js("document.querySelector('#deal-hint').textContent")).includes('剩余 0 张'));
 await type('#player-count','2');await type('#ai-count','0');
 await click('#start-game');await wait("document.body.dataset.view==='lobby'");
 const code=await js("document.querySelector('#room-code').textContent");
 await browser(origin,async guest=>{
  await guest.click('#online-btn');await guest.click('#join-btn');await guest.type('#join-code',code);
  await guest.type('#join-name','访客');await guest.click('#join-submit');
  await guest.wait("document.body.dataset.view==='lobby'");
  if(context){
   await guest.wait("document.querySelector('#members img')?.naturalWidth===128");
   assert(await guest.js("document.querySelector('#members').innerText.includes('电荷 <b>守恒</b>')&&!document.querySelector('#members b')"));
   assert(await js("document.querySelector('#members').innerText.includes('游客 · 访客')"));
   await guest.click('#members .profile-badge');
   await guest.wait("document.querySelector('#public-info').textContent.includes('实验员')");
   assert(await guest.js("document.querySelector('#public-info p').textContent==='电荷 <b>守恒</b>'&&!document.querySelector('#public-info b')"));
   await guest.click('#public-dialog .modal-close');
  }
  await guest.click('#ready');
 await click('#ready');await wait("!document.querySelector('#room-start').disabled");
 await js(`(async()=>{
  const {onlineTransport:t}=await import('/src/client/transport.ts'),update=t.onUpdate,dispatch=t.dispatch;
  t.onUpdate=function(v,...args){window.snapshot=v.state;return update.call(this,v,...args)};
  t.dispatch=function(a){window.submitted=a;return dispatch.call(this,a)};
 })()`);
 await click('#room-start');await wait("document.querySelector('#env-modal').offsetWidth");
 await click('#confirm-env');await wait("!document.querySelector('#env-modal').offsetWidth");
 // Check that a 25-card hand fits without shrinking or clipping any card.
 for(const [width,height] of [[1366,768],[360,640]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const layout=await js(`(()=>{
   const hand=document.querySelector('#hand'),cards=[...hand.querySelectorAll('.card')];
   const real=snapshot.hands[snapshot.seat],keys=new Set(real.map(c=>c.templateType==='UTILITY'?c.id:[c.species.formula,c.species.state,c.species.charge].join('|')));
   const grouped=cards.length===keys.size&&cards.every(c=>{
    const ids=c.dataset.ids.split(' '),items=real.filter(h=>ids.includes(h.id));
    return items.length===+c.dataset.count&&items.every(h=>h.species.formula===items[0].species.formula)&&
     Math.abs(items.reduce((sum,h)=>sum+h.mol,0)-Number(c.dataset.mol))<.001;
   });
   return {count:cards.reduce((n,c)=>n+Number(c.dataset.count),0),grouped,deck:document.querySelector('#deck-count').innerText,
    wrap:cards.at(-1).offsetTop>cards[0].offsetTop,
    scroll:innerWidth>767||hand.scrollHeight>hand.clientHeight,
    fits:hand.scrollWidth<=hand.clientWidth&&cards.every(c=>(innerWidth>767?c.offsetWidth>=80&&c.offsetWidth<=92:c.offsetWidth>=68&&c.offsetWidth<=78)&&
     [...c.children].every(el=>el.scrollWidth<=el.clientWidth)&&
     c.querySelector('.card-name').getBoundingClientRect().bottom<=c.querySelector('.card-bottom').getBoundingClientRect().top)};
  })()`);
  assert.deepEqual(layout,{grouped:true,count:25,deck:'150',wrap:true,scroll:true,fits:true});
 }
 const point=await js(`(()=>{
  const card=[...document.querySelectorAll('#hand .card:not(.utility-card)')].at(-1);
  card.scrollIntoView({block:'center'});
  const rect=card.getBoundingClientRect();
  return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,top:document.querySelector('#hand').scrollTop};
 })()`);
 assert(point.top>0);
 for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1});
 await wait("document.querySelector('#mol-input').offsetWidth");
 const expected=await js(`(()=>{
  if(document.querySelector('#stack-select'))throw Error('obsolete sub-card picker');
  const stack=document.querySelector('#hand .stack');
  if(stack){
   document.querySelector('#modal-close').click();stack.click();
   if(!document.querySelector('#modal-meta').textContent.includes(Number(stack.dataset.mol).toFixed(2)))throw Error('stack amount');
  }
  return document.querySelector('#hand [aria-pressed=true]').dataset.ids.split(' ')[0];
 })()`);
 console.log('25-card layout passed at 1366 and 360 px, scrolled hand selection passed');
 for(const val of ['','0','-0.1','1.01','999','0.001']){
  await type('#mol-input',val);await click('#play-card');
  assert(await visible('#modal'));assert.equal(await js('document.activeElement.id'),'mol-input');
 }
 await type('#mol-input','0.36');
 for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'ArrowUp',windowsVirtualKeyCode:38});
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.37');
 await type('#mol-input','0.1');await js('document.activeElement.blur()');
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.10');
 assert(await js("!document.querySelector('#mol-range,#logs,.log-panel,#clear-log')"));
 await type('#digit-10','2');await type('#digit-1','5');
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.25');
 await type('#mol-input','');await type('#mol-input','0.37');
 assert.equal(await js("'0.'+document.querySelector('#digit-10').value+document.querySelector('#digit-1').value"),'0.37');
 await send('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:false});
 assert(await js("document.querySelector('#play-card').getBoundingClientRect().bottom<=640&&document.documentElement.scrollWidth<=360"));
 await click('#play-card');await wait("document.querySelector('#ap').innerText.includes('0.63')");
 assert.equal(await js("submitted.cardId"),expected);
 assert.equal(await js("snapshot.hands[snapshot.seat].find(c=>c.id===submitted.cardId).mol"),.63);
 await send('Page.reload');await delay(300);
 await wait("document.body.dataset.view==='game'&&document.querySelector('#ap').innerText.includes('0.63')");
 assert(!await js("document.querySelector('.fx-node')!==null"));
 if(context){
  assert(await js("document.querySelector('#profile-btn').textContent.includes('实验员')&&document.querySelector('#seats').innerText.includes('实验员')"));
  await guest.click('#record-btn');
  await guest.wait("document.querySelector('#records').innerText.includes('实验员')");
  await guest.click('#record-panel [data-dismiss]');
  console.log('Room profiles passed: guest, public text, seats, log and account/seat refresh');
 }
 await click('#end-turn');
 await guest.wait("document.querySelector('#env-modal').offsetWidth");
 await guest.click('#confirm-env');
 await guest.wait("!document.querySelector('#env-modal').offsetWidth");
 assert.equal(await guest.js("Number(document.querySelector('#hand-size').textContent)"),25);
 await guest.click('#end-turn');
 await wait("document.querySelector('#env-modal').offsetWidth");
 await click('#confirm-env');
 await wait("!document.querySelector('#env-modal').offsetWidth");
 await click('#settings-btn');await click('#confirm-accept');
 await wait("document.body.dataset.view==='start'");
 await guest.wait("document.body.dataset.view==='start'");
 // Play a real two-seat match through the UI. Skip deals with forced
 // draws, and let the guest pass after their first 0.01 mol action.
 let won=false;
 for(let deal=0;deal<30&&!won;deal++){
  await click('#online-btn');await click('#create-room-btn');await type('#player-count','2');await type('#ai-count','0');await type('#hand-count','4');
  await click('#start-game');await wait("document.body.dataset.view==='lobby'");
  const room=await js("document.querySelector('#room-code').textContent");
  await guest.click('#online-btn');await guest.click('#join-btn');await guest.type('#join-code',room);await guest.click('#join-submit');
  await guest.wait("document.body.dataset.view==='lobby'");await guest.click('#ready');
  await click('#ready');await wait("!document.querySelector('#room-start').disabled");
  await click('#room-start');
  const env="!!document.querySelector('#env-modal').offsetWidth";
  await wait(env);
  const normal=".card:not(.utility-card)";
  for(let i=0;i<4;i++){
   await click('#confirm-env');await wait('!'+env);
   if(await js("!!document.querySelector('.utility-card')||Number(document.querySelector('#hand-size').textContent)!=="+(4-i)))break;
   await click(normal);await click('#play-card');
   await wait("!document.querySelector('#modal').offsetWidth");
   if(await js("document.querySelector('#reaction-state').innerText.includes('实验完成')")){
    won=true;break;
   }
   if(await js("!document.querySelector('#end-turn').disabled"))await click('#end-turn');
   await guest.wait(env);
   await guest.click('#confirm-env');await guest.wait('!'+env);
   if(i===0&&await guest.js("!!document.querySelector('.card:not(.utility-card)')")){
    await guest.click(normal);await guest.type('#mol-input','0.01');await guest.click('#play-card');
    await guest.wait("!document.querySelector('#modal').offsetWidth");
   }
   await guest.click('#end-turn');await wait(env);
  }
  if(!won){
   if(await js(env)){await click('#confirm-env');await wait('!'+env)}
   await click('#settings-btn');await click('#confirm-accept');
   await wait("document.body.dataset.view==='start'");await guest.wait("document.body.dataset.view==='start'");
  }
 }
 assert(won,'未完成双人终局');
 await delay(450);assert(!await visible('#winner-screen'));
 for(const client of [{js,click,wait},guest]){
  await client.wait("document.body.dataset.view==='game'&&document.getElementById('winner-screen').offsetWidth>0");
  assert(await client.js("document.querySelector('#restart').offsetWidth>0&&!document.querySelector('#host-review').offsetWidth&&document.querySelector('.arena').offsetWidth>0"));
  if(context)await client.wait("document.querySelector('#result-profile').innerText.includes('实验员')&&document.querySelector('#result-profile img')?.naturalWidth===128");
  await client.click('#last-turn-btn');
  assert(await client.js("document.querySelector('#last-turn-logs').innerText.includes('获得胜利')"));
  await client.click('#last-turn-close');
 }
 await click('#restart');await wait("document.body.dataset.view==='start'");
 await delay(500);assert.equal(await guest.js('document.body.dataset.view'),'game');
 await guest.send('Page.reload');await delay(350);
 await guest.wait("document.body.dataset.view==='game'&&document.getElementById('winner-screen').offsetWidth>0");
 await guest.click('#last-turn-btn');
 assert(await guest.js("document.querySelector('#last-turn-logs').innerText.includes('获得胜利')"));
 await guest.click('#last-turn-close');await guest.click('#restart');await guest.wait("document.body.dataset.view==='start'");
 await delay(350);
 assert.deepEqual(await (await fetch(origin+'/api/health')).json(),{ok:true});
 await click('#online-btn');await click('#create-room-btn');await click('#start-game');
 await wait("document.body.dataset.view==='lobby'");
 await click('#leave');await click('#confirm-accept');await wait("document.body.dataset.view==='start'");
 console.log('Online final passed: both clients retained result and exited independently; health and new room passed');

 });
 await send('Emulation.clearDeviceMetricsOverride');
 await click('#single-player-btn');await type('#player-count','8');await type('#ai-count','7');await type('#hand-count','25');
 await click('#start-game');await click('#confirm-env');
 assert.equal(await js("Number(document.querySelector('#hand-size').textContent)"),25);
 assert.equal(await js("document.querySelector('#deck-count').innerText"),'0');
 const seats=await js("document.querySelector('#seats').innerText");
 await click('#settings-btn');assert(await visible('#setup-abandon'));
 assert(await js("['player-count','ai-count','hand-count','initial-ph','initial-atmosphere'].every(id=>!document.getElementById(id).value)"));
 assert(await js("document.querySelector('#setup-abandon').offsetTop===document.querySelector('#setup-cancel').offsetTop"));
 await click('#setup-back');assert.equal(await js("document.querySelector('#seats').innerText"),seats);
 if(await js("!!document.querySelector('.utility-card')")){
  await click('.utility-card');assert(!await visible('#split-controls'));await click('#modal-close');
 }
 await click('.card:not(.utility-card)');await type('#mol-input','0.37');await click('#play-card');
 assert(await js("document.querySelector('#ap').innerText.includes('0.63')"));
 await click('#end-turn');await delay(500);await click('#learn-btn');assert(await js("!document.querySelector('#actions button')"));await click('#learn-panel [data-dismiss]');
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
     if(i===3&&q('#reaction-state').innerText.includes('实验完成'))return true;
     if(i<3){
      if(q('#env-modal').classList.contains('hidden'))click('#end-turn');
      for(let seat=1;seat<12;seat++){click('#confirm-env');click('#end-turn')}
      click('#confirm-env');
     }
    }
   }
   if(!q('#env-modal').classList.contains('hidden'))click('#confirm-env');
   click('#settings-btn');q('#player-count').value=12;q('#ai-count').value=0;q('#hand-count').value=4;click('#start-game');
  }
  return false
 })()`);
 assert(finished);
 await delay(450);assert(!await visible('#winner-screen'));
 await wait("document.body.dataset.view==='game'&&document.getElementById('winner-screen').offsetWidth>0");
 await click('#last-turn-btn');assert(await visible('#last-turn-screen'));
 assert(await js("document.querySelector('#last-turn-logs').innerText.includes('获得胜利')"));
 await click('#last-turn-close');assert(await visible('#winner-screen'));assert(!await visible('#landing-screen'));
 assert(await visible('.arena'));await click('#all-hands');
 assert.equal(await js("document.querySelectorAll('#review-hands strong').length"),12);
 await click('#winner-close');await wait("!document.querySelector('#winner-screen').offsetWidth");assert(await visible('#review-hands'));
 await click('#restart');assert(await visible('#landing-screen'));
 // Stage the pre-burst board only. The unchanged engine handles the environment conversion.
 await click('#single-player-btn');await type('#player-count','2');await type('#ai-count','0');await click('#start-game');
 await js(`(async()=>{
  const {localTransport}=await import('/src/client/transport.ts');
  const {makeCard}=await import('/src/shared/engine.ts');
  const dispatch=localTransport.dispatch;
  localTransport.dispatch=function(s,intent){
   localTransport.dispatch=dispatch;
   s.solution=[makeCard('Cr2O7^2-',8)];
   return dispatch.call(this,s,intent);
  };
  document.querySelector('#turn-ph').value='base';
 })()`);
 await click('#confirm-env');assert(await visible('.glow.burst'));await delay(1150);
 assert(!await visible('#winner-screen'));
 await click('#record-btn');
 assert(await js("document.body.dataset.view==='game'&&document.querySelector('#records').innerText.includes('爆仓')&&document.querySelectorAll('.seat')[1].classList.contains('active')"));
 assert(await visible('#env-modal'));await click('#confirm-env');
 assert.equal(await js("document.querySelector('#capacity').innerText"),'0.00');
 await click('#settings-btn');await click('#start-game');
 assert.deepEqual(await js("['.seat','.seat.ai'].map(s=>document.querySelectorAll(s).length).concat(+document.querySelector('#hand-size').textContent)"),[4,3,5]);
 assert.equal(await js("document.getElementById('deck-count').textContent"),'180');
 await click('#confirm-env');
 // Stage only the input cards. Exercise the real selection, UI dispatch and advance paths.
 const runUtilities=await js(`(async()=>{
  const q=s=>document.querySelector(s),click=s=>q(s).click();
  const {localTransport:t}=await import('/src/client/transport.ts');
  const {makeCard}=await import('/src/shared/engine.ts');
  const {UTILITY_CARDS}=await import('/src/shared/chem-data.ts');
  const out=[];
  for(const kind of UTILITY_CARDS){
   click('#settings-btn');q('#ai-count').value=0;click('#start-game');
   const dispatch=t.dispatch;
   t.dispatch=function(s,a){
    t.dispatch=dispatch;
    for(const hand of s.hands.slice(1))hand[0]=makeCard('Fe2+');
    s.hands=s.hands.map(h=>h.map(c=>c.species.formula==='加钠'?makeCard('Na+'):c));
    if(kind==='过滤')s.solids=[makeCard('Cu',.25)];
    else if(kind==='洗气')s.gases=[makeCard('SO2',.25)];
    else s.solution=[makeCard('Fe2+',.25)];
    s.hands[0][0]=makeCard(kind);s.hands[0][1]=makeCard('Fe2+');
    return dispatch.call(this,s,a);
   };
   q('#turn-atmosphere').value='inert';click('#confirm-env');click('#hand .card');
   if(q('#split-controls').offsetWidth||q('#play-card').disabled)throw Error(kind);
   click('#play-card');
   if(kind==='铀'){
    if(!q('.uranium-choice')||q('#hand-size').innerText!=='4'||!q('#solid-cards .u-clock')?.innerText.includes('5 回合')||!q('.orbit'))throw Error('铀待选');
    click('.uranium-choice button');
   }
   if(kind==='逆转'){
    if(!q('#direction-label').getAnimations().length)throw Error('direction feedback');
   }else if(kind==='铀'){
    if(!q('#solid-cards .u-clock')?.innerText.includes('4 回合')||!q('.uranium-choice button'))throw Error('uranium clock');
    click('.uranium-choice button');
   }else if(kind==='通氟'||kind==='加钠'){
    if(document.querySelectorAll('.wave').length!==2||!q('.blast')||!q('.arena .species-pill')
       ||!q(kind==='通氟'?'.cold-flash':'.sodium'))throw Error(kind+' wave');
   }else if(!q('.evaporate'))throw Error(kind+' clear');
   out.push([kind,q('.seat b').innerText.split(' ')[0],q('#deck-count').innerText,!q('#env-modal').classList.contains('hidden')]);
   if(kind==='逆转')click('#end-turn');
   click('#confirm-env');
  }
  return out;
 })()`);
 for(const [kind,count,deck,next] of runUtilities){
  const mass=['通氟','加钠'].includes(kind);
  assert.deepEqual([+count,+deck,next],[mass||kind==='逆转'?5:4,mass?176:kind==='逆转'?179:180,kind!=='逆转'],kind);
 }
 assert.equal(runUtilities.length,7);
 await click('#learn-btn');await click('#info-tab');
 await click('#end-turn');await click('.uranium-choice button');await js("document.querySelector('#turn-ph').value='base'");
 await click('#confirm-env');
 assert(await js("document.getElementById('half-count').innerText.includes('极碱')"));
 assert.equal(await js("document.querySelectorAll('#half-list article').length"),await js("(async()=> (await import('/src/shared/half-reactions.ts')).HALF_REACTIONS.filter(h=>h.environment==='base').length)()"));
 await type('#red-filter','Fe(OH)2');
 assert(await js("document.getElementById('half-list').innerText.includes('Fe(OH)3')"));
 await click('#record-btn');assert(await js("document.querySelector('#export-records').disabled"));
 await click('#record-panel [data-dismiss]');await click('#learn-panel [data-dismiss]');
 await click('#settings-btn');await type('#ai-count','0');await click('#start-game');
 await js(`(async()=>{
  const {localTransport:t}=await import('/src/client/transport.ts');
  const {makeCard}=await import('/src/shared/engine.ts'),dispatch=t.dispatch;
  t.dispatch=function(s,a){
   t.dispatch=dispatch;s.hands[0]=[makeCard('MnO4-',.37,'Mn_mO_n')];
   s.solution=[makeCard('Fe2+',1.85)];return dispatch.call(this,s,a);
  };
 })()`);
 await click('#env-actions');
 assert.equal(await js("document.querySelectorAll('#actions article:first-child button:not(:disabled)').length"),4);
 await click('#info-tab');
 const halfCount=ph=>js("(async()=> (await import('/src/shared/half-reactions.ts')).HALF_REACTIONS.filter(h=>h.environment==='"+ph+"').length)()");
 assert.equal(await js("document.querySelectorAll('#half-list article').length"),await halfCount('acid'));
 assert(await js("document.querySelector('#half-list details').textContent.includes('Fe(OH)2 → Fe2+')"));
 await type('#ox-filter','MnO4-');
 assert(await js("document.querySelector('#half-list').innerText.includes('1.51 V')"));
 await type('#ox-filter','');await click('#actions-tab');
 await click('#actions article:first-child button:nth-child(2)');
 assert(!await js("document.querySelector('#hand').innerText.includes('Mn_mO_n')"));
 await js("[...document.querySelectorAll('#actions button')].find(b=>b.innerText.startsWith('0.37')).click()");
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.37');
 await click('#play-card');await click('#record-btn');
 assert(await js("['氧化','还原','总式','1.85 mol e⁻','0.37 mol','Fe2+','H+'].every(t=>document.querySelector('#records').innerText.includes(t))"));
 await wait("document.querySelector('#winner-screen').offsetWidth");
 for(const id of ['record-panel','learn-panel']){
  await click(id==='record-panel'?'#record-btn':'#learn-btn');
  const p=await js("(()=>{const r=document.getElementById('"+id+"').getBoundingClientRect();return {x:r.x+20,y:r.y+20}})()");
  for(const [type,x,y] of [['mousePressed',p.x,p.y],['mouseMoved',38,215],['mouseReleased',38,215]]){
   await send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  }
  await delay(190);
  const check="(()=>{const r=document.getElementById('"+id+"').getBoundingClientRect();return r.x===8&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&r.y>=document.querySelector('.topbar').getBoundingClientRect().bottom&&JSON.parse(localStorage.getItem('redox.window."+id+"'))[0]===8})()";
  assert(await js(check),id+' snap');
  await click('#'+id+' [data-dismiss]');await js("document.getElementById('"+id+"').style.left='88px'");
  await click(id==='record-panel'?'#record-btn':'#learn-btn');assert(await js(check),id+' restore');
  await click('#'+id+' [data-fold]');assert(!await visible('#'+id+' .window-content'));await click('#'+id+' [data-fold]');
 }
 const exported=await js(`(async()=>{
  const original=HTMLAnchorElement.prototype.click;let name,blob;
  HTMLAnchorElement.prototype.click=function(){name=this.download;blob=fetch(this.href).then(r=>r.arrayBuffer())};
  document.querySelector('#export-records').click();HTMLAnchorElement.prototype.click=original;
  const data=new Uint8Array(await blob);return [name,[...data.slice(0,3)],new TextDecoder().decode(data)];
 })()`);
 assert.match(exported[0],/^redox-log-\d{8}-\d{4}\.csv$/);assert.deepEqual(exported[1],[239,187,191]);
 assert(exported[2].includes('MnO4-')&&exported[2].includes('1.85')&&exported[2].includes('Fe3+'));
 console.log('7 utility clicks, empty defaults, host hands, action choices, half filters, drag/fold, CSV passed');
 await click('#restart');await testMotion({js,click,type,send,wait});await testCardPanel({js,click,type,send,wait});
 await testUtilityTurns({js,click,type,send,wait});
 await testLevels({js,click,type,send,wait});
 console.log('Browser passed: burst continuation,  2 clients, delayed result, last turn, draft, blur, limits, 0.37, digit wheels, mobile, room, reload, local, AI');
}));
