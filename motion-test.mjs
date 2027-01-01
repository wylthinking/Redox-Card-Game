import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

// Reuse browser-test's isolated Chromium session. Fixture injection is limited to
// the pre-turn board. All subsequent actions take the real UI / transport path.
export async function testMotion({js,click,type,send,wait}){
 const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const point=selector=>js(`(()=>{
  const el=document.querySelector('${selector}');el.scrollIntoView({block:'nearest'});
  const r=el.getBoundingClientRect();return {x:Math.floor(r.x+r.width/2),y:Math.floor(r.y+r.height/2)};
 })()`);
 const mouse=(type,p)=>send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 const stage=async code=>{
  await js(`(async()=>{
   const {localTransport:t}=await import('/src/client/transport.ts'),{makeCard:c}=await import('/src/shared/engine.ts');
   const dispatch=t.dispatch;
   t.dispatch=function(s,a){
    t.dispatch=dispatch;${code}
    return dispatch.call(this,s,a);
   };
   document.querySelector('#turn-atmosphere').value='inert';
  })()`);
  await click('#confirm-env');
 };
 const game=async()=>{
  await click('#single-player-btn');await type('#player-count','2');await type('#ai-count','0');await click('#start-game');
 };
 await size(1366,800);await click('#single-player-btn');
 await type('#player-count','4');
 const p=await point('#player-count');
 await send('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:98});
 await wait("document.querySelector('#player-count').value==='5'");
 await mouse('mousePressed',p);await mouse('mouseMoved',{...p,y:p.y-35});await mouse('mouseReleased',{...p,y:p.y-35});
 await wait("!document.querySelector('.spinning')");
 assert(await js("Number(document.querySelector('#player-count').value)>=6"));
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 const t=await point('#hand-count');
 for(const [type,dy] of [['touchStart',0],['touchMove',-60],['touchEnd',0]]){
  await send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{...t,y:t.y+dy}]});
 }
 await wait("!document.querySelector('.spinning')&&Number(document.querySelector('#hand-count').value)>=7");
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await type('#player-count','12');await type('#hand-count','16');await type('#ai-count','0');
 await click('#start-game');
 assert(await js("document.querySelectorAll('.deal.opening').length===12&&[...document.querySelectorAll('.deal')].every(el=>el.textContent==='×16'&&!el.querySelector('strong')&&getComputedStyle(el).pointerEvents==='none')"));
 await click('#motion-toggle');
 assert(await js("document.querySelector('.deal').getAnimations()[0].playState==='paused'"));
 await click('#motion-toggle');await click('#skip-deal');assert(await js("!document.querySelector('.fx-node')"));
 await stage("s.hands[0]=[c('Na+',.63),c('Na+',.37)];s.solution=[c('Na+',.25),c('Cl-',.01)];");
 assert(await js("document.querySelectorAll('#hand .card').length===1&&document.querySelector('#hand .stack').dataset.mol==='1'"));
 await click('#hand .stack');
 await js("const pick=document.querySelector('#stack-select');pick.selectedIndex=1;pick.dispatchEvent(new Event('change'))");
 assert.equal(await js("document.querySelector('#mol-input').value"),'0.37');
 const mol=await point('#mol-input');
 await mouse('mousePressed',mol);await mouse('mouseReleased',mol);
 assert.equal(await js('document.activeElement.id'),'mol-input');
 assert(await js(`(()=>{
  const wheels=[...document.querySelectorAll('#digits .number-wheel:not([hidden])')];
  return wheels.length===3&&wheels.every(w=>w.childElementCount===7&&w.lastChild.style.transform.includes('rotateX'));
 })()`));
 await type('#mol-input','0.37');await click('#play-card');
 const pool="document.querySelector('#solution-cards')";
 assert(await js(`document.querySelector('#hand-size').innerText==='1'&&document.querySelector('#hand .card').dataset.mol==='0.63'&&
  ${pool}.children.length===2&&${pool}.firstChild.dataset.mol==='0.62'&&${pool}.firstChild.offsetWidth===75&&
  ${pool}.firstChild.offsetWidth>${pool}.lastChild.offsetWidth&&document.querySelector('#capacity').textContent==='0.63'&&
  !!document.querySelector('.delta')&&!!document.querySelector('.play-ghost')`));
 const coord=pool+'.firstChild.style.transform';
 const before=await js(coord);
 await delay(135);assert.notEqual(await js(coord),before);
 await js(pool+".style.cssText='width:100px;height:120px;min-height:120px;flex:none'");
 await wait(pool+".dataset.motion==='dense'");
 assert.equal(await js(coord),'');
 await js(pool+".style.cssText=''");
 await wait(pool+".dataset.motion==='moving'");
 await click('#motion-toggle');assert.equal(await js(pool+'.dataset.motion'),'paused');
 await click('#motion-toggle');
 for(const value of ['reduce','no-preference']){
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value}]});
  await wait(pool+".dataset.motion==='"+(value==='reduce'?'paused':'moving')+"'");
 }
 await click('#hand .card');await click('#play-card');
 assert.equal(await js("document.querySelector('#hand-size').textContent"),'0');
 await wait("document.querySelector('#winner-screen').offsetWidth");
 await click('#restart');await game();
 await stage("s.hands[0]=[c('MnO4-'),c('Na+')];s.solution=[c('Fe2+',5)];");
 await click('#hand .card');await click('#play-card');
 assert(await js(`['.own .flip strong','.deal.other','.electron','.product.aqueous','.glow','.transfer','.vanish','.play-ghost']
   .every(sel=>document.querySelector(sel))&&!document.querySelector('.other strong')&&document.querySelector('#hand-size').innerText==='6'`));
 await js("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))");
 assert(await js("!document.querySelector('.fx-node')&&"+pool+".dataset.motion==='paused'"));
 await js("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");
 await click('#end-turn');await stage("s.hands[1]=[c('Na+'),c('Na+')];");
 await js("window.realAnimate=Element.prototype.animate;Element.prototype.animate=()=>{throw Error('WAAPI unavailable')}");
 await click('#hand .card');await click('#play-card');
 await js('Element.prototype.animate=window.realAnimate');
 assert(await js("!document.querySelector('.fx-node')&&document.querySelector('#hand-size').innerText==='1'"));
 await click('#end-turn');
 await stage("s.solution=[c('Ag+',.5),c('O2^2-',.25)];s.solids=[];s.gases=[];");
 await click('#end-turn');await js("document.querySelector('#turn-atmosphere').value='air'");
 await click('#confirm-env');await click('#end-turn');
 assert(await js("['.product.gas','.product.solid','.glow.passive'].every(s=>document.querySelector(s))&&document.querySelector('#ap').innerText.includes('1.00')"));
 await click('#motion-toggle');await click('#confirm-env');
 assert(await js("!document.querySelector('.fx-node')"));
 await click('#motion-toggle');assert(await js("!document.querySelector('.fx-node')"));
 console.log('Motion passed: wheels, touch, virtual slots, 12-seat deal, stack/split/win, pool, density, pause, reduced motion, draw privacy, transfer, cleanup');
}

export async function testCardPanel({js,click,type,send,wait}){
 const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 const hit=async(selector)=>{
  const p=await js(`(()=>{
   const el=document.querySelector('${selector}');
   el.scrollIntoView({block:'nearest'});
   const r=el.getBoundingClientRect(),x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
   const target=document.elementFromPoint(x,y);
   return {x,y,ok:el.contains(target),blockedBy:target?.outerHTML.slice(0,120)};
  })()`);
  assert(p.ok,selector+' blocked by '+p.blockedBy);
  await mouse('mousePressed',p.x,p.y);await mouse('mouseReleased',p.x,p.y);
 };
 const stage=async (fixture,ph='acid',ai='0')=>{
  if(await js("document.querySelector('#env-modal').offsetWidth>0"))await click('#confirm-env');
  await click('#settings-btn');await type('#player-count','2');await type('#ai-count',ai);await click('#start-game');
  await js(`(async()=>{
   const {localTransport:t}=await import('/src/client/transport.ts'),{makeCard:c}=await import('/src/shared/engine.ts');
   const dispatch=t.dispatch;
   t.dispatch=function(s,a){
    t.dispatch=dispatch;${fixture}
    return dispatch.call(this,s,a);
   };
   document.querySelector('#turn-atmosphere').value='inert';
   document.querySelector('#turn-ph').value='${ph}';
  })()`);
  await click('#confirm-env');
 };
 await size(1366,800);
 await stage("s.hands[0]=[c('Fe2+'),c('Fe2+',.62),c('Zn2+'),c('逆转'),c('Na+',12.34)];");
 await click('#record-btn');await click('#learn-btn');
 await hit('#hand .stack');
 await hit('#study-tab');
 const checkStudy=async(ph,formula)=>{
  const report=await js(`(async()=>{
   const {HALF_REACTIONS,REDOX_REACTIONS}=await import('/src/shared/half-reactions.ts');
   const box=document.querySelector('#study-pane'),f='${formula}';
   const halves=HALF_REACTIONS.filter(h=>h.environment==='${ph}'&&[h.from,h.to].includes(f));
   const combos=REDOX_REACTIONS.filter(r=>r.environment==='${ph}'&&[r.oxidant,r.reductant].includes(f)&&r.deltaE>0);
   return [box.querySelectorAll('[data-half]').length===halves.length,box.querySelectorAll('[data-reaction]').length===combos.length,
    halves.every(h=>box.innerText.includes('n='+h.n)&&box.innerText.includes(h.E0+' V')),
    combos.every(r=>box.innerText.includes(r.totalEquation)&&box.innerText.includes(r.deltaE.toFixed(2)+' V')),
    ['H+','OH-','H2O','E°','ΔE'].every(k=>box.innerText.includes(k))];
  })()`);
  assert(report.every(Boolean),ph+':'+report);
 };
 await checkStudy('acid','Fe2+');
 const drag=await js("(()=>{const r=document.querySelector('#modal header').getBoundingClientRect();return [r.left+22,r.top+20]})()");
 await mouse('mousePressed',...drag);await mouse('mouseMoved',drag[0]+102,drag[1]);await mouse('mouseReleased',drag[0]+102,drag[1]);
 assert(await js("JSON.parse(localStorage.getItem('redox.window.modal'))[0] > "+(drag[0]+40)));
 await hit('#play-tab');await hit('#digit-100');
 await type('#digit-100','0');await type('#digit-10','3');await type('#digit-1','6');
 const xy=await js("(()=>{const r=document.querySelector('#digit-1').getBoundingClientRect();return {x:r.x+20,y:r.y+12}})()");
 await send('Input.dispatchMouseEvent',{type:'mouseWheel',...xy,deltaX:0,deltaY:90});
 await wait("document.querySelector('#mol-input').value==='0.37'");
 await hit('#play-card');
 assert(await js("document.querySelector('#hand .stack').dataset.mol==='1.25'&&document.querySelector('#capacity').textContent==='0.37'"));
 await hit('#hand .stack');await hit('[data-mol="0.01"]');await hit('#play-card');
 assert.equal(await js("document.querySelector('#capacity').textContent"),'0.38');
 await hit('#hand .card:last-child');
 assert.equal(await js("document.querySelectorAll('#digits .number-wheel:not([hidden])').length"),4);
 await type('#digit-1000','1');
 assert.equal(await js("document.querySelector('#mol-input').value"),'10.62');
 await hit('#play-card');assert(await js("!document.querySelector('#modal').hidden&&document.querySelector('#risk-warning').textContent.length>0"));
 await hit('[data-mol="max"]');await hit('#play-card');
 assert.equal(await js("document.querySelector('#capacity').textContent"),'1.00');
 await hit('#hand .utility-card');await hit('#study-tab');
 assert(await js("document.querySelector('#study-pane').innerText.includes('当前环境无可用半反应/反应')"));
 await hit('#modal-close');
 await size(360,640);await stage("s.hands[0]=[c('Fe2+'),c('Fe2+'),c('Cu2+'),c('逆转')];",'base');
 await js("window.scrollTo(0,document.documentElement.scrollHeight)");await delay(200);
 await hit('#hand .stack');await delay(170);await hit('#study-tab');
 await checkStudy('base','Fe(OH)2');await delay(170);
 assert(await js("(()=>{const r=document.querySelector('#modal').getBoundingClientRect();return r.right<=document.documentElement.clientWidth&&r.bottom<=document.querySelector('#hand').getBoundingClientRect().top})()"));
 await hit('#hand .card:nth-child(2)');
 assert.equal(await js("document.querySelector('#modal-name').textContent"),'Cu²⁺');
 await hit('[data-mol="0.01"]');await hit('#play-card');
 assert.equal(await js("document.querySelector('#solid-total').textContent"),'0.01 mol');
 await size(1240,790);
 await stage("s.hands[0]=[c('加钠'),c('通氟'),c('Fe2+')];s.actionPoints=2;s.solution=[c('Na+')];s.solids=[c('S')];s.gases=[c('O2')];");
 await hit('#bomb-btn');
 assert(await js("!document.querySelector('.arena .species-pill')&&document.querySelector('#deck-count').innerText==='188'&&document.querySelectorAll('.wave').length===2"));
 await click('#confirm-env');await click('#record-btn');
 assert(await js("document.querySelector('#records').innerText.includes('王炸')"));
 await stage("s.hands[0]=[c('过滤'),c('Na+')];s.hands[1]=[c('加钠'),c('通氟'),c('Fe2+')];s.solids=[c('Fe',8)];");
 await hit('#hand .utility-card');await hit('#play-card');
 await hit('#block-btn');await click('#confirm-env');
 assert(await js("document.querySelector('#hand-size').innerText==='1'&&document.querySelector('#deck-count').innerText==='190'"));
 await stage("s.hands[0]=[c('蒸馏'),c('Na+')];s.hands[1]=[c('加钠'),c('通氟'),c('Fe2+')];s.solution=[c('Fe2+',3)];",'acid','1');
 await hit('#hand .utility-card');await hit('#play-card');
 await delay(450);assert(await js("document.querySelector('#reaction-state').innerText.includes('抵挡')"));
 await wait("document.querySelectorAll('.seat b')[1].innerText.startsWith('1 张')");
 assert.equal(await js("document.querySelector('#deck-count').innerText"),'190');
 await stage("s.solution=[c('Fe2+',.01),c('Cl-',10)];s.solids=[c('Fe')];s.gases=[c('O2')];");
 for(const width of [320,360,768,1366]){
  await size(width,690);await delay(200);
  assert(await js(`(()=>{
   const widths=innerWidth>767?[[80,92],[58,120],[64,88]]:[[68,78],[50,96],[54,74]];
   const ions=document.querySelectorAll('#solution-cards .species-pill');
   return document.documentElement.scrollWidth<=innerWidth&&ions[0].offsetWidth<ions[1].offsetWidth&&
    ['#hand .card','#solution-cards .species-pill','.zone-cards .species-pill'].every((selector,i)=>{
     const nodes=[...document.querySelectorAll(selector)];
     return nodes.length&&nodes.every(n=>n.offsetWidth>=widths[i][0]&&n.offsetWidth<=widths[i][1]&&
      [...n.children].every(c=>c.scrollWidth<=c.clientWidth+1&&c.offsetWidth<=n.offsetWidth));
    });
  })()`),'Card widths and contents at '+width);
 }
 console.log('Card UI passed: pointer hit testing, drag, acid/base study, 3/4 drums, 0.01/0.37/safe limit, mobile, bomb and block');
}
