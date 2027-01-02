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
 assert(await js("!document.querySelector('#motion-toggle,#skip-motion,#skip-deal')"));
 await wait("!document.querySelector('.fx-node')");
 await stage("s.hands[0]=[c('Na+',.63),c('Na+',.37)];s.solution=[c('Na+',.25),c('Cl-',.01)];");
 assert(await js("document.querySelectorAll('#hand .card').length===1&&document.querySelector('#hand .stack').dataset.mol==='1'"));
 await click('#hand .stack');
 assert.equal(await js("document.querySelector('#mol-input').value"),'1.00');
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
 assert.equal(await js(`(async()=>{
  const frames=new Set();
  for(let i=0;i<10;i++){
   await new Promise(requestAnimationFrame);
   frames.add([...document.querySelectorAll('#solution-cards .species-pill')].map(n=>n.style.transform).join());
  }
  return frames.size;
 })()`),10,'continuous pool frames');
 await js(pool+".style.cssText='width:100px;height:120px;min-height:120px;flex:none'");
 await wait(pool+".dataset.motion==='dense'");
 assert.equal(await js(coord),'');
 await js(pool+".style.cssText=''");
 await wait(pool+".dataset.motion==='moving'");
 for(const level of ['lite','off','full']){
  await click('#settings-btn');await click('#setup-motion');await click('#setup-cancel');
  assert.equal(await js("document.documentElement.dataset.motion"),level);
  await wait(pool+".dataset.motion==='"+(level==='full'?'moving':'paused')+"'");
  assert.equal(await js("document.querySelector('#capacity').textContent"),'0.63');
 }
 for(const value of ['reduce','no-preference']){
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value}]});
  assert.equal(await js(pool+'.dataset.motion'),'moving');
 }
 await click('#hand .card');await click('#play-card');
 assert.equal(await js("document.querySelector('#hand-size').textContent"),'0');
 await wait("document.querySelector('#winner-screen').offsetWidth");
 await click('#restart');await game();
 await stage("s.hands[0]=[c('MnO4-'),c('Na+')];s.solution=[c('Fe2+',5),c('Na+',.2)];");
 await click('#hand .card');
 const strike=await js(`(()=>{
  const q=s=>document.querySelector(s);
  const pos=n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]};
  const anchor=pos(q('#solution-cards [data-formula="Fe2+"]')),hand=pos(q('#hand .card')),middle=pos(q('#solution-cards'));
  q('#play-card').click();
  const origin=n=>[parseFloat(n.style.left),parseFloat(n.style.top)];
  const glow=q('.reaction-step.glow'),card=q('.reaction-step.play-ghost');
  const {dataset}=document.documentElement,theme=dataset.theme;
  const gold=['light','dark'].map(t=>{dataset.theme=t;return getComputedStyle(glow).backgroundImage});
  dataset.theme=theme;
  const products=[...document.querySelectorAll('.product')];
  return {anchor,hand,middle,gold,start:origin(card),hit:origin(glow),products:products.map(origin),
   waiting:document.querySelectorAll('[data-arriving]').length};
 })()`);
 const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.1;
 assert(near(strike.hand,strike.start)&&near(strike.anchor,strike.hit)&&!near(strike.middle,strike.hit),JSON.stringify(strike));
 assert.equal(strike.waiting,2);
 assert(strike.products.length===2&&strike.products.every(p=>near(p,strike.hit)));
 assert.match(strike.gold[0],/245, 183, 19/);assert.match(strike.gold[1],/255, 202, 70/);
 assert(await js(`['.deal.other','.electron','.product.aqueous','.glow','.transfer','.vanish','.play-ghost']
   .every(sel=>document.querySelector(sel))&&!document.querySelector('.other strong,.own .flip strong')&&
   document.querySelector('#hand-size').innerText==='1'&&document.querySelectorAll('.seat b')[1].innerText.startsWith('19 张')`),'双人 14 张全部给对手，不展示对手牌面');
 await wait("!document.querySelector('[data-arriving],.reaction-step')");
 const landed=await js(coord);
 await delay(100);assert.notEqual(await js(coord),landed,'ion drift resumes after landing');
 await click('#record-btn');
 assert(await js("document.querySelector('#records').textContent.includes('玩家 2 摸 14 张')"));
 await click('#record-panel [data-dismiss]');
 await js("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))");
 assert(await js("!document.querySelector('.fx-node')&&"+pool+".dataset.motion==='paused'"));
 await js("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");
 await click('#end-turn');await stage("s.hands[1]=[c('Na+'),c('Na+')];");
 await js("window.realAnimate=Element.prototype.animate;Element.prototype.animate=()=>{throw Error('WAAPI unavailable')}");
 await click('#hand .card');await click('#play-card');
 await js('Element.prototype.animate=window.realAnimate');
 assert(await js("!document.querySelector('.fx-node')&&document.querySelectorAll('.seat b')[1].innerText.startsWith('1 张')"));
 assert(await js("!document.querySelector('#env-modal').classList.contains('hidden')&&document.querySelector('#round').textContent==='3'"),'auto-end exactly once');
 await stage("s.solution=[c('Ag+',.5),c('O2^2-',.25)];s.solids=[];s.gases=[];");
 await click('#end-turn');await js("document.querySelector('#turn-atmosphere').value='air'");
 await click('#confirm-env');
 // On the same turn Ag⁺ and peroxide react, then the new Ag and O₂ participate
 // in air oxidation. Compare screen positions, not just the presence of ghosts.
 const phases=await js(`(()=>{
  const q=s=>document.querySelector(s);
  const center=n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]};
  const [a,b]=[...document.querySelectorAll('#solution-cards .species-pill')].map(center);
  q('#end-turn').click();
  const pos=n=>[parseFloat(n.style.left),parseFloat(n.style.top)];
  const path=phase=>{
   const product=q('.product.'+phase),p=pos(product);
   const frames=product.getAnimations()[0].effect.getKeyframes().map(k=>new DOMMatrix(k.transform));
   const point=m=>[p[0]+m.m41,p[1]+m.m42];
   const next=[...document.querySelectorAll('[data-step="2"]:is(.reagent,.partner)')].find(n=>n.textContent===product.textContent);
   return {end:point(frames.at(-1)),next:pos(next),start:p,dy:frames.at(-1).m42,kick:frames[1].m41,
    first:frames[2].m42-frames[1].m42,last:frames.at(-1).m42-frames.at(-2).m42};
  };
  return {mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],hit:pos(q('.glow.passive')),gas:path('gas'),solid:path('solid'),
   second:pos(q('.glow.air-oxidation')),ap:q('#ap').innerText};
 })()`);
 const {gas,solid,mid,hit,second}=phases;
 assert(near(hit,mid)&&near(hit,gas.start)&&near(hit,solid.start),JSON.stringify(phases));
 assert(near(gas.end,gas.next)&&near(solid.end,solid.next));
 assert(near(second,gas.end.map((v,i)=>(v+solid.end[i])/2)));
 assert(gas.kick*solid.kick<0&&gas.dy<0&&solid.dy>0&&solid.last>solid.first);
 assert.match(phases.ap,/1\.00/);
 await wait("!document.querySelector('.reaction-step,[data-arriving]')");
 const landedPhases=()=>js(`['gas','solid'].map(p=>document.querySelector('#'+p+'-cards .species-pill').style.transform)`);
 const [gasBefore,solidBefore]=await landedPhases();
 await delay(140);
 const [gasAfter,solidAfter]=await landedPhases();
 assert.notEqual(gasBefore,gasAfter,'gas continues drifting');
 assert.equal(solidBefore,solidAfter,'precipitate rests in the solid layer');
 await click('#confirm-env');
 await wait("!document.querySelector('.fx-node')");
 console.log('Motion passed: wheels, touch, virtual slots, 12-seat deal, stack/split/win, pool, density, three manual levels, system override protection, draw privacy, transfer, cleanup');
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
  if(await js("!document.querySelector('#env-modal').classList.contains('hidden')"))await click('#confirm-env');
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
 await stage("s.hands[0]=[c('Na+'),c('Na+'),c('I-'),c('Cu2+'),c('Ag+'),c('Fe2+')];s.solution=[c('Na+',.1),c('I-',2.5),c('Cu2+'),c('Cl-'),c('Fe2+'),c('Zn2+')];s.gases=[c('O2',.2),c('H2',3)];s.solids=[c('Ag',.1),c('Cu',3)];");
 const prefs="JSON.parse(localStorage.getItem('redox.appearance.v1'))";
 const saved=await js(prefs);
 await hit('#table-theme-btn');await hit('#table-sound-btn');await hit('#table-motion-btn');
 const local=await js(prefs);
 assert.notEqual(local.theme,saved.theme);assert.notEqual(local.muted,saved.muted);
 assert.equal(local.motion,'lite');
 assert(await js("['theme','sound','motion'].every(k=>document.getElementById(k+'-btn').title===document.getElementById('table-'+k+'-btn').title)"));
 for(const width of [360,1366]){
  await size(width,800);await delay(220);
  const check=await js(`(()=>{
   const controls=document.querySelector('#table-preferences').getBoundingClientRect();
   const results={toolbar:controls.x<=30&&controls.y<=30&&document.documentElement.scrollWidth<=innerWidth};
   for(const id of ['hand','solution-cards','solid-cards','gas-cards']){
    const area=document.getElementById(id),rect=area.getBoundingClientRect(),css=getComputedStyle(area);
    const cards=[...area.children].map(el=>el.getBoundingClientRect());
    const left=rect.left+area.clientLeft+parseFloat(css.paddingLeft),top=rect.top+area.clientTop+parseFloat(css.paddingTop);
    results[id]=Math.abs(cards[0].x-left)<1&&Math.abs(cards[0].y-top)<1&&
     (id==='hand'?cards[0].width>cards[1].width:cards[1].width>cards[0].width)&&
     cards.every((r,i)=>!i||(r.top===cards[i-1].top?r.left>=cards[i-1].right:
      Math.abs(r.left-left)<1&&r.top>=cards[i-1].bottom));
   }
   return results;
  })()`);
  assert(Object.values(check).every(Boolean),width+': '+JSON.stringify(check));
 }
 await hit('#table-theme-btn');await hit('#table-sound-btn');await hit('#table-motion-btn');
 assert.equal((await js(prefs)).motion,'off');
 await hit('#table-motion-btn');assert.deepEqual(await js(prefs),saved);
 await wait("document.querySelector('#solution-cards').dataset.motion==='moving'");
 console.log('Table settings sync and lite top-left flow with merged sizes passed at 360/1366');
 await stage("s.hands[0]=[c('铀'),c('Fe3+'),c('Ag+')];s.hands[1]=[c('Na+'),c('Ag+')];s.solution=[c('Fe2+')];");
 await click('#hand .utility-card');await click('#play-card');
 assert.deepEqual(await js("[...document.querySelectorAll('.uranium-choice button')].map(b=>b.textContent)"),['#1 · Fe3+ · Fe → Cu · 1.00 mol']);
 await click('.uranium-choice button');
 assert(await js("document.querySelector('.uranium-choice button').innerText.includes('Na → Mg')"));
 await click('.uranium-choice button');
 await js("document.querySelector('#turn-atmosphere').value='air'");
 await click('#confirm-env');await click('#end-turn');
 assert(await js("!!document.querySelector('.glow.air-oxidation')&&document.querySelector('#capacity').textContent==='1.00'"));
 assert.equal(await js("document.querySelector('#hand .card-symbol').textContent"),'Cu²⁺');
 await click('.uranium-choice button');
 await click('#confirm-env');
 assert.equal(await js("document.querySelector('#hand .card-symbol').textContent"),'Zn²⁺');
 await click('#record-btn');
 const reportAir=await js("document.querySelector('#records').innerText");
 assert.equal(reportAir.split('空气缓慢氧化').length,2);
 assert(reportAir.includes('Fe2+ 0.10')&&reportAir.includes('Fe3+ 0.10')&&reportAir.includes('无奖励、不塞牌'));
 await click('#record-panel [data-dismiss]');
 console.log('Air glow, 0.10 mol record, uranium Fe → Cu and terminal Ag passed');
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
 await hit('#hand .stack');await hit('#modal .quick-values button[data-mol="0.01"]');await hit('#play-card');
 assert.equal(await js("document.querySelector('#capacity').textContent"),'0.38');
 await hit('#hand .card:last-child');
 assert.equal(await js("document.querySelectorAll('#digits .number-wheel:not([hidden])').length"),4);
 await type('#digit-1000','1');
 assert.equal(await js("document.querySelector('#mol-input').value"),'10.62');
 await hit('#play-card');assert(await js("!document.querySelector('#modal').hidden&&document.querySelector('#risk-warning').textContent.length>0"));
 await hit('#modal .quick-values button[data-mol="max"]');await hit('#play-card');
 assert.equal(await js("document.querySelector('#capacity').textContent"),'1.00');
 assert.equal(await js("document.querySelector('#round').textContent"),'2');
 await click('#confirm-env');
 const beforePass=await js("[...document.querySelectorAll('.seat b')].map(n=>n.innerText.split(' ')[0])");
 await click('#end-turn');
 assert.equal(await js("document.querySelector('#round').textContent"),'3');
 assert.deepEqual(await js("[...document.querySelectorAll('.seat b')].map(n=>n.innerText.split(' ')[0])"),beforePass);
 await click('#confirm-env');
 await hit('#hand .utility-card');await hit('#study-tab');
 assert(await js("document.querySelector('#study-pane').innerText.includes('当前环境无可用半反应/反应')"));
 await hit('#modal-close');
 await size(360,640);await stage("s.hands[0]=[c('Fe2+'),c('Fe2+'),c('Cu2+'),c('逆转')];",'base');
 await js("window.scrollTo(0,document.documentElement.scrollHeight)");await delay(200);
 await hit('#hand .stack');await delay(170);await hit('#study-tab');
 await checkStudy('base','Fe(OH)2');await delay(170);
 assert(await js("document.querySelector('#study-pane').textContent.includes('可逆形态')"));
 assert(await js("(()=>{const r=document.querySelector('#modal').getBoundingClientRect();return r.right<=document.documentElement.clientWidth&&r.bottom<=document.querySelector('#hand').getBoundingClientRect().top})()"));
 await hit('#hand .card:nth-child(2)');
 assert.equal(await js("document.querySelector('#modal-name').textContent"),'Cu²⁺');
 await hit('#modal .quick-values button[data-mol="0.01"]');await hit('#play-card');
 assert.equal(await js("document.querySelector('#solid-total').textContent"),'0.01 mol');
 await size(1240,790);
 await stage("s.solution=[c('Fe2+'),c('Na+')];");
 await click('#end-turn');
 await js("document.querySelector('#turn-ph').value='base';document.querySelector('#turn-atmosphere').value='inert'");
 await click('#confirm-env');
 assert(await js(`(()=>{
  const board=document.querySelector('.arena').getBoundingClientRect();
  const wave=document.querySelector('.sweep.base').getBoundingClientRect();
  return Math.abs(wave.top-board.top)<1&&Math.abs(wave.bottom-board.bottom)<1&&
   !document.querySelector('.wave-copies,.arena.sweeping')&&
   !!document.querySelector('#solid-cards [data-formula="Fe(OH)2"]')&&
   !!document.querySelector('#solution-cards [data-formula="Na+"]');
 })()`),'pH wave matches final arena after toolbar layout');
 await wait("!document.querySelector('.sweep')");
 assert(await js("!!document.querySelector('#solid-cards [data-formula=\"Fe(OH)2\"]')&&!!document.querySelector('#solution-cards [data-formula=\"Na+\"]')"));
 await click('#end-turn');await js("document.querySelector('#turn-ph').value='acid'");await click('#confirm-env');
 assert(await js("!!document.querySelector('.sweep.acid')"));
 assert(await js(`!!document.querySelector('#solution-cards [data-formula="Fe2+"]')&&!document.querySelector('#solid-cards [data-formula="Fe(OH)2"]')`));
 await wait("!document.querySelector('.sweep')");
 await stage("s.hands[0]=[c('加钠'),c('通氟'),c('Fe2+')];s.actionPoints=2;s.solution=[c('Na+')];s.solids=[c('S')];s.gases=[c('O2')];");
 await hit('#bomb-btn');
 assert(await js("!document.querySelector('.arena .species-pill')&&document.querySelector('#deck-count').innerText==='188'&&document.querySelectorAll('.sweep.bomb .bomb-projectile').length===2&&document.querySelectorAll('.wave-copies .species-pill').length===3"));
 assert.equal(await js("getComputedStyle(document.querySelector('#env-modal .modal-card')).visibility"),'hidden');
 await wait("document.querySelector('.sweep.bomb .wave-front')&&!document.querySelector('.bomb-projectile')");
 await wait("!document.querySelector('.sweep,.wave-copies,.arena.sweeping')");
 assert.equal(await js("getComputedStyle(document.querySelector('#env-modal .modal-card')).visibility"),'visible');
 await click('#confirm-env');await click('#record-btn');
 assert(await js("document.querySelector('#records').innerText.includes('王炸')"));
 await stage("s.hands[0]=[c('过滤'),c('Na+')];s.hands[1]=[c('加钠'),c('通氟'),c('Fe2+')];s.solids=[c('Cu',8)];");
 await hit('#hand .utility-card');await hit('#play-card');
 assert(await js("document.querySelector('#defense-text').innerText.includes('8 张')"));
 await hit('#block-btn');await wait("!document.querySelector('.sweep')");await click('#confirm-env');
 assert(await js("document.querySelector('#hand-size').innerText==='2'&&document.querySelector('#deck-count').innerText==='188'"));
 await stage("s.hands[0]=[c('蒸馏'),c('Na+')];s.hands[1]=[c('加钠'),c('通氟'),c('Fe2+')];s.solution=[c('Fe2+',3)];",'acid','1');
 await hit('#hand .utility-card');await hit('#play-card');
 await delay(450);assert(await js("document.querySelector('#reaction-state').innerText.includes('抵挡')"));
 await wait("document.querySelectorAll('.seat b')[1].innerText.startsWith('2 张')");
 assert.equal(await js("document.querySelector('#deck-count').innerText"),'188');
 await stage("s.solution=[c('Fe2+',.01),c('Cl-',10)];s.solids=[c('Cu')];s.gases=[c('O2')];");
 for(const [width,height] of [[320,690],[360,740],[740,360],[768,690],[1366,800],[1920,927]]){
  await size(width,height);await delay(200);
  const cardSizes=await js(`['#hand .card','#solution-cards .species-pill','.zone-cards .species-pill']
   .map(selector=>[...document.querySelectorAll(selector)].map(n=>n.offsetWidth))`);
  console.log('Card widths (hand, solution, gas/solid)',width,height,cardSizes.map(group=>[...new Set(group)]));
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

async function testDialogs(js,level){
 const report=await js(`(async()=>{
  const q=id=>document.getElementById(id);
  const auth=q('auth-dialog'),login=q('login-btn'),close=auth.querySelector('.modal-close');
  const duration=()=>auth.getAnimations().filter(a=>a.transitionProperty==='opacity').map(a=>a.effect.getTiming().duration);
  const settled=()=>Promise.all(auth.getAnimations().map(a=>a.finished.catch(()=>{})));
  login.focus();login.click();
  const entry=duration();await settled();
  const paints=[];
  for(let i=0;i<10;i++){
   await new Promise(requestAnimationFrame);
   paints.push([...document.querySelectorAll('#particles .scene-card:not([hidden])')].map(n=>n.style.transform).join());
  }
  close.click();const exit=duration();await settled();
  const returned=document.activeElement===login;
  for(let i=0;i<4;i++){login.click();close.click()}
  login.click();await settled();
  const focus=document.activeElement.id,duplicates=document.querySelectorAll('dialog[open]').length;
  close.click();await settled();
  return {entry,exit,returned,focus,duplicates,frames:new Set(paints).size,hidden:q('particles').hidden,closed:auth.offsetWidth===0};
 })()`);
 const durations=level==='off'?[]:[150];
 assert.deepEqual(report.entry,durations);assert.deepEqual(report.exit,durations);
 assert.equal(report.duplicates,1);assert.equal(report.focus,'username');
 assert(report.returned&&report.closed);
 assert.equal(report.hidden,level!=='full');
 if(level==='full')assert.equal(report.frames,10,'continuous home frames behind login');
 else assert.equal(report.frames,1);
 console.log('Login fades / rapid focus / distinct positions over 10 frames',level,report.frames);
}

export async function testMenu({js,click,send,wait}){
 const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const active="document.querySelectorAll('#particles .scene-card:not([hidden])').length";
 const mode="document.documentElement.dataset.motion";
 const positions="[...document.querySelectorAll('#particles .scene-card:not([hidden])')].map(n=>n.style.transform).join()";
 let previous;
 for(const [w,h] of [[360,740],[1366,800],[1920,927],[360,520],[360,320],[740,360]]){
  await size(w,h);
  const [single,online]=await js(`[...document.querySelectorAll('.mode-picker button')].map(button=>{
   const r=button.getBoundingClientRect();
   return {width:button.offsetWidth,height:button.offsetHeight,font:parseFloat(getComputedStyle(button).fontSize),
    centered:Math.abs(r.x+r.width/2-innerWidth/2)<1,hit:button.contains(document.elementFromPoint(innerWidth/2,r.y+r.height/2))};
  })`);
  assert.deepEqual(single,online);
  assert(single.centered&&single.hit&&single.width>=250&&single.height>=44&&single.font>=16);
  if(w===1920)assert(Math.abs(single.width-444*.8)<1&&Math.abs(single.height-76*.8)<1&&Math.abs(single.font-24.32*.8)<.1);
  if(w>=1366)assert(single.width>previous.width&&single.height>previous.height&&single.font>previous.font);
  previous=single;
  console.log('Mode buttons',w,h,single);
  assert(await js(`(()=>{
   const controls=[...document.querySelectorAll('#landing-screen button,.home-brand h1,.air-label')].filter(el=>el.offsetWidth);
   const rects=controls.map(el=>el.getBoundingClientRect());
   const brand=document.querySelector('.home-brand').getBoundingClientRect();
   const tools=document.querySelector('.home-tools').getBoundingClientRect();
   return (brand.top>=tools.bottom||brand.left>=tools.right)&&
    rects.length===14&&rects.every((r,i)=>r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth&&
    rects.every((s,j)=>i===j||r.right<=s.left||r.left>=s.right||r.bottom<=s.top||r.top>=s.bottom));
  })()`),'menu collision '+w+'x'+h);
 }
 await size(1366,800);
 if(await js(mode)==='off')await click('#motion-btn');
 await wait(active+'>=6');
 await testDialogs(js,'full');
 await click('#credits-btn');
 await wait("document.querySelector('#credits-dialog').open&&document.querySelector('#start-scene.dim')");
 assert.equal(await js("document.querySelectorAll('dialog[open]').length"),1);
 await click('#credits-dialog button');
 await click('#theme-btn');await click('#sound-btn');await click('#motion-btn');
 await send('Page.reload');
 await wait("document.body?.dataset.view==='start'&&"+mode+"==='lite'&&"+active+"===0&&document.querySelector('#particles').hidden");
 assert(await js("document.documentElement.dataset.theme==='dark'&&document.querySelector('#sound-btn').ariaPressed==='false'"));
 await testDialogs(js,'lite');
 await click('#motion-btn');assert.equal(await js(mode),'off');assert.equal(await js(active),0);
 await testDialogs(js,'off');
 await click('#motion-btn');await wait(active+'>=2');
 await js("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))");
 const frozen=await js(positions);
 await delay(160);assert.equal(await js(positions),frozen);
 await js("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");
 // Fix two visible cards at opposite ends to check the actual front, independently
 // of the current random deal. All subsequent frames use the real scene callbacks.
 for(const kind of ['base','acid','bomb']){
  await wait(active+'>=2');
  const swept=await js(`(async()=>{
   const kind='${kind}',bomb=kind==='bomb';
   const cards=[...document.querySelectorAll('#particles .scene-card:not([hidden])')];
   if(!cards.every(n=>n.querySelector('small')?.textContent===n.dataset.mol+' mol'))return false;
   const [near,far]=cards;
   const nearPos=bomb?'translate(52vw,45vh)':kind==='acid'?'translate(40vw,75vh)':'translate(40vw,10vh)';
   const farPos=kind==='base'?'translate(80vw,75vh)':'translate(4vw,6vh)';
   near.style.transform=nearPos;far.style.transform=farPos;
   document.querySelector(bomb?'#clear-scene':'[data-ph='+kind+']').click();
   const layer=document.querySelector('.sweep.'+kind);
   const paired=layer.querySelectorAll('.bomb-projectile');
   if(bomb&&(paired.length!==2||!paired[0].textContent.includes('加钠')||!paired[1].textContent.includes('通氟')))return false;
   let intermediate=false,frontSeen=false;
   for(let i=0;i<180&&layer.isConnected;i++){
    const front=layer.querySelector('.wave-front');
    if(!front){
     if(!bomb||near.hidden||far.hidden)return false;
    }else{
     if(layer.querySelector('.bomb-projectile'))return false;
     const r=front.getBoundingClientRect();
     if(!bomb&&(kind==='acid'?r.top:r.bottom)>0&&(kind==='acid'?r.top:r.bottom)<innerHeight)frontSeen=true;
     if(!bomb&&cards.some(n=>n.hidden))return false;
     if(near.hidden&&!far.hidden)intermediate=true;
     if(far.hidden&&!near.hidden)return false;
    }
    await new Promise(requestAnimationFrame);
   }
   return !layer.isConnected&&(bomb?intermediate:frontSeen&&cards.every(n=>!n.hidden));
  })()`);
  assert(swept,'progressive contact: '+kind);
  if(kind==='bomb'){
   assert.equal(await js(active),0);
   await delay(3750);assert.equal(await js(active),0);
   await wait(active+'>0');
  }
 }
await click('#theme-btn');await click('#sound-btn');
 const result=await js(`(async()=>{
  const {ScenePhysics,collisionPair}=await import('/src/client/scene-physics.ts');
  const w=new ScenePhysics();w.resize(900,600);
  const active=()=>w.bodies.filter(p=>p.active);
  // Identical ions merge, so track total amount across launches instead of slot count.
  const spawn=w.spawn.bind(w),throws=[];
  let tick=0;
  let launched;
  w.spawn=(formula,x,y,vx,vy)=>{
   const particle=spawn('Na+',x,y,vx,vy);
   launched={formula,particle};
   return particle;
  };
  spawn('Na+',340,240,30,0);
  for(;tick<120*15;tick++){
   launched=null;
   w.step();
   if(launched) throws.push({...launched.particle,formula:launched.formula,tick});
  }
  const periodic=throws.length===30&&throws.every((p,i)=>p.tick===i*60);
  const persistent=active().reduce((sum,p)=>sum+p.mol,0)===31;
  const varied=new Set(throws.map(p=>p.formula)).size>1&&new Set(throws.map(p=>p.y)).size>10;
  const fromEdges=throws.every(p=>p.x<0&&p.vx>0||p.x>w.width&&p.vx<0);
  w.spawn=spawn;
  w.clear();w.resize(860,1050);
  // 80 adjacent cards out of 100 fill exactly 80% of this viewport.
  for(let i=0;i<80;i++)spawn('Na+',w.w*(i%10+.5),w.h*(Math.floor(i/10)+.5),0,0);
  const edge=w.bodies[79];
  const exact=w.coverage()===.8;
  edge.x-=w.w;
  const overlap=w.coverage()===.79;
  edge.x=w.width;
  const clipped=w.coverage()===.795;
  edge.x=9.5*w.w;
  for(let i=0;i<600;i++)w.step();
  const stopped=active().length===80;
  w.resize(1720,1050);w.step();
  const resumed=active().length===81;
  w.clear();w.resize(900,600);
  const advance=n=>{for(let i=0;i<n;i++)w.integrate()};
  const find=f=>w.bodies.find(p=>p.active&&p.formula===f);
  w.spawn('SO2',321,350,28,0);w.spawn('Cl2',579,350,-28,0);
  advance(150);
  const ceiling=find('SO2')?.y<60;
  advance(120);
  const gasPair=find('Cl-')?.mol===2&&find('SO4^2-')?.mol===1;
  w.clear();w.spawn('Fe',450,220,0,0);w.spawn('Cu',450,340,0,0);advance(240);
  const ys=w.bodies.filter(b=>b.active).map(b=>b.y).sort((a,b)=>a-b);
  const stacked=ys[1]>540&&ys[1]-ys[0]>95;
  w.spawn('Cl2',451,ys[0],0,0);advance(1);
  const ion=find('Fe2+');
  w.spawn('Cl2',ion.x,ion.y-25,0,0);advance(1);
  const again=!!find('Fe3+');
  w.clear();w.spawn('Ag+',460,300,0,0);w.spawn('O2^2-',400,300,0,0);advance(150);
  const phases=find('Ag')?.y>540&&find('O2')?.y<60;
  w.clear();
  const first=w.spawn('Na+',400,200,0,0,.37);
  const prior=first.w;
  w.spawn('Na+',405,200,0,0,.63);advance(1);
  const merged=active().length===1&&first.mol===1&&first.w>prior;
  w.spawn('Na+',401,200,0,0);advance(1);
  const combined=find('Na+');
  const larger=active().length===1&&combined.mol===2&&combined.w>w.w&&combined.h>w.h&&
   Math.abs(w.coverage()*w.width*w.height-combined.w*combined.h)<.001;
  w.clear();
  w.spawn('Fe2+',400,300,0,0,1);
  w.spawn('MnO4-',420,300,0,0,1);advance(1);
  const partial=find('MnO4-')?.mol===.8&&find('Mn2+')?.mol===.2&&find('Fe3+')?.mol===1&&!find('Fe2+');
  w.clear();
  w.spawn('MnO4-',400,300,0,0,.01);
  w.spawn('Fe2+',420,300,0,0,.37);advance(1);
  const tiny=find('Fe2+')?.mol===.32&&find('Fe3+')?.mol===.05&&find('Mn2+')?.mol===.01&&!find('MnO4-');
  w.clear();
  w.spawn('MnO4-',420,300,0,0);w.spawn('Fe2+',400,300,0,0);
  w.spawn('Na+',100,250,0,0,.37);w.spawn('Ag+',200,400,0,0);
  w.spawn('Al3+',800,300,0,0);w.spawn('Zn2+',100,50,0,0);
  w.setPhase('base');
  const converted=active().length===6&&find('Fe(OH)2')?.state==='solid'&&find('Ag2O')?.mol===.5&&
   find('Na+')?.mol===.37&&find('Al(OH)4-')?.state==='aqueous'&&find('Zn(OH)4^2-')?.state==='aqueous';
  advance(1);
  const potentials=collisionPair('acid','MnO4-','Fe2+').deltaE===.74&&
   collisionPair('base','MnO4-','Fe(OH)2').deltaE===1.15&&
   find('MnO4-')?.mol===.67&&find('MnO2')?.mol===.33&&find('Fe(OH)3')?.mol===1;
  w.setPhase('acid');
  const kept=find('Na+')?.mol===.37&&find('Ag+')?.mol===1&&!find('Ag2O')&&find('Fe3+')?.mol===1;
  w.clear();w.setPhase('base');w.spawn('Ag+',400,250,0,0,.03);w.spawn('CrO4^2-',220,260,0,0,.03);
  w.setPhase('acid');
  const remainder=find('Ag+')?.mol===.03&&find('CrO4^2-')?.mol===.01&&find('Cr2O7^2-')?.mol===.01;
  w.clear();w.setPhase('base');
  return {remainder,merged,larger,partial,tiny,converted,potentials,kept,persistent,periodic,varied,fromEdges,exact,overlap,clipped,stopped,resumed,ceiling,gasPair,stacked,again,phases,base:w.spawn('Fe2+',10,10,0,0).formula==='Fe(OH)2'&&
   !!collisionPair('base','Fe(OH)2','CrO4^2-')};
 })()`);
 assert(Object.values(result).every(Boolean),JSON.stringify(result));
 await send('Emulation.clearDeviceMetricsOverride');
 console.log('Start scene passed: responsive controls, preferences, panel dimming, hidden, persistence, 30 staggered throws in 15s, area union and 80% cutoff/resume, directional sweeps, bomb contact and 4s clear, gas/solid collisions, pH retention, stable forms, merge size and fractional redox');
}

// Stage only the starting board. The actual engine produces eleven reactions;
// inspect the overlay synchronously before even a fast first step can disappear.
export async function testLevels({js,click,type,send,wait}){
 const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const mode='document.documentElement.dataset.motion';
 for(const level of ['full','lite','off']){
  await size(level==='lite'?360:1366,level==='lite'?740:800);
  await click('#settings-btn');
  if(await js(mode)!==level)await click('#setup-motion');
  assert.equal(await js(mode),level);
  assert.equal(await js("JSON.parse(localStorage.getItem('redox.appearance.v1')).motion"),level);
  await type('#player-count','2');await type('#ai-count','0');await click('#start-game');
  assert.equal(await js("!!document.querySelector('.deal.opening')"),level!=='off');
  await js(`(async()=>{
   const {localTransport:t}=await import('/src/client/transport.ts');
   const {makeCard:c,areaFor}=await import('/src/shared/engine.ts');
   const dispatch=t.dispatch;
   t.dispatch=function(s,a){
    t.dispatch=dispatch;s.hands[0]=[c('Na+'),c('I-')];
    for(const f of ['O2^2-','MnO4-','ClO3-','ClO-','H2S','I-','S','H2','O2','MnO2']){
     const card=c(f,.2);s[areaFor(card.species)].push(card);
    }
    return dispatch.call(this,s,a);
   };
   document.querySelector('#turn-atmosphere').value='inert';
   document.querySelector('#turn-ph').value='acid';
  })()`);
  await click('#confirm-env');
  await wait("!document.querySelector('.deal.opening')");
  assert(await js("document.querySelector('#particles').hidden"));
  if(level!=='full')assert(await js("document.querySelector('#solution-cards').dataset.motion==='paused'&&![...document.querySelectorAll('#solution-cards .species-pill')].some(n=>n.style.transform)"));
  const fades=await js(`(async()=>{
   const n=document.querySelector('#modal');
   const duration=()=>n.getAnimations().find(a=>a.transitionProperty==='opacity')?.effect.getTiming().duration||0;
   document.querySelector('#hand .card').click();
   const open=duration();
   await Promise.all(n.getAnimations().map(a=>a.finished.catch(()=>{})));
   document.querySelector('#modal-close').click();
   return [open,duration(),n.inert];
  })()`);
  assert.deepEqual(fades,level==='off'?[0,0,true]:[150,150,true],level+' card fade');
  await click('#hand .card');
  const result=await js(`(()=>{
   const q=s=>document.querySelector(s);
   q('#play-card').click();
   const nodes=[...document.querySelectorAll('.reaction-step')];
   const timings=nodes.map(node=>{
    const a=node.getAnimations()[0].effect,t=a.getTiming();
    const [,second]=a.getKeyframes(),last=a.getKeyframes().at(-1);
    const shift=k=>k?.transform?new DOMMatrix(k.transform):null;
    const dx=shift(second)?.m41,dy=shift(last)?.m42;
    return {i:+node.dataset.step,start:t.delay,end:t.delay+t.duration,dx,dy,
     title:node.title,cls:node.className,pass:getComputedStyle(node).pointerEvents==='none'};
   });
   const draw=!!q('.deal.other'),ghost=!!q('.play-ghost');
   q('#record-btn').click();
   const steps=[...document.querySelectorAll('#records b')].map(e=>e.textContent.replace('总式　','')).reverse();
   q('#end-turn').click();
   return {timings,draw,ghost,steps,stale:!!q('.reaction-step,.waiting-reactant,[data-arriving]'),turn:q('#round').textContent};
  })()`);
  assert.equal(result.steps.length,11);
  assert(!result.stale,'new turn supersedes pending steps');
  assert.equal(result.turn,'2','engine advances while effects are playing');
  assert.equal(result.draw,level!=='off');assert.equal(result.ghost,level==='full');
  const times=result.timings;
  if(level==='off'){assert.equal(times.length,0);continue}
  assert.deepEqual(times.filter(t=>t.cls.includes('reagent')).map(t=>t.title),result.steps.slice(0,6));
  assert(times.every(t=>t.pass));
  let end;
  for(let i=1;i<=7;i++){
   const part=times.filter(t=>t.i===i);
   const from=Math.min(...part.map(t=>t.start)),until=Math.max(...part.map(t=>t.end));
   assert.equal(until-from,i===7?700:1020);
   if(i>1)assert(from>=end&&from-end<=30);
   end=until;
   if(i===7){assert.equal(part.length,1);assert.match(part[0].cls,/batch/);break}
   const [a,b]=part.filter(t=>t.cls.includes('product'));
   assert(part.some(t=>t.cls.includes('impact')));
   assert(part.some(t=>t.cls.includes('partner')));
   if(b)assert(a.dx*b.dx<0);
  }
  assert(times.some(t=>t.cls.includes('product gas')&&t.dy<0));
  assert(times.some(t=>t.cls.includes('product solid')&&t.dy>0));
  await wait("!document.querySelector('.reaction-step')");
  const fallback=await js(`(async()=>{
   const {measureTable}=await import('/src/client/ui/card-fx.ts');
   const {reactionEffects}=await import('/src/client/ui/reaction-fx.ts');
   const layout=measureTable();reactionEffects([{type:'chain'}],layout,layout);
   return [...document.querySelectorAll('.reaction-step')].map(n=>n.className);
  })()`);
  assert.equal(fallback.length,1);assert.match(fallback[0],/summary/);
  await click('#confirm-env');
 }
 console.log('Motion levels passed: 11 real reactions, 6 ordered steps + batch, timings, phases, privacy fallback, nonblocking turns, draws, card fades and off');
}

export async function testUtilityTurns({js,click,type,send,wait}){
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false});
 const stage=async(players,code)=>{
  await click('#settings-btn');await type('#player-count',String(players));await type('#ai-count','0');await click('#start-game');
  await js(`(async()=>{
   const {localTransport:t}=await import('/src/client/transport.ts'),{makeCard:c}=await import('/src/shared/engine.ts');
   const dispatch=t.dispatch;
   t.dispatch=function(s,a){
    t.dispatch=dispatch;
    const hand=(...fs)=>fs.map(f=>c(f));
    ${code}
    return dispatch.call(this,s,a);
   };
   document.querySelector('#turn-atmosphere').value='inert';
  })()`);
  await click('#confirm-env');
 };
 const play=async()=>{await click('#hand .utility-card');await click('#play-card')};
 await stage(2,"s.hands[0]=hand('逆转','逆转','Na+');s.actionPoints=3;s.deck=s.deck.map(c=>({...c,templateType:'UTILITY',templateName:'过滤'}));");
 await click('#hand .utility-card');await click('#study-tab');
 assert(await js("document.querySelector('#study-pane').innerText.includes('继续自己出牌')"));
 await click('#play-tab');await click('#play-card');
 assert(await js("document.querySelector('#direction-label').innerText.includes('逆时针')&&document.querySelector('#ap').innerText.includes('2.00')"));
 await play();await click('#record-btn');
 assert(await js("document.querySelector('#direction-label').innerText.includes('顺时针')&&document.querySelector('#round').textContent==='1'&&document.querySelector('#hand-size').innerText==='3'"));
 await click('#record-panel [data-dismiss]');
 await click('#hand .card');await type('#mol-input','0.37');await click('#play-card');
 assert.equal(await js("document.querySelector('#capacity').textContent"),'0.37');
 await stage(2,"s.hands[0]=hand('Na+','Na+','Ag+');s.actionPoints=2;");
 await click('#hand .stack');
 assert.equal(await js("document.querySelector('#mol-input').max"),'2');
 await type('#mol-input','1.30');
 assert(await js("document.querySelector('#mol-value').innerText.includes('剩余 0.70 mol')"));
 await click('#play-card');
 assert.equal(await js("document.querySelector('#capacity').textContent"),'1.30');
 assert.equal(await js("document.querySelector('#hand .card').dataset.mol"),'0.7');
 await stage(2,"s.hands=[hand('铀','Zn2+','Ag'),hand('Ag+')];");
 await click('#hand .utility-card');await click('#study-tab');
 assert(await js("document.querySelector('#study-pane').innerText.includes('永久升变')"));
 await click('#play-tab');await click('#play-card');await click('.uranium-choice button');
 for(let i=0;i<5;i++){
  assert(await js("!document.querySelector('#env-modal').classList.contains('hidden')"));
  await click('#confirm-env');await click('#end-turn');
 }
 await click('#confirm-env');await click('#record-btn');
 assert(await js("!document.querySelector('.u-clock')&&document.querySelector('#hand').innerText.includes('Ag⁺')&&document.querySelector('#round').textContent==='7'"));
 await click('#record-panel [data-dismiss]');
 await stage(4,`s.hands=[hand('铀','洗气','Fe3+','Na+'),hand('NO3-','Na+'),hand('加钠','通氟','Fe2+','Cu+'),hand('Zn','Ag+')];
  s.deck=s.deck.map(c=>({...c,templateType:'UTILITY',templateName:'过滤'}));
  s.solution=hand('Na+');s.gases=[c('O2',7)];s.solids=hand('S');s.actionPoints=3;`);
 await play();
 assert(await js("document.querySelector('#solid-cards .u-clock').textContent.includes('5 回合')"));
 await click('.uranium-choice button');
 await click('#hand .utility-card');await click('#study-tab');
 assert(await js("document.querySelector('#study-pane').innerText.includes('停止剩余加牌')"));
 await click('#play-tab');await click('#play-card');
 assert(await js("document.querySelector('#defense-text').innerText.startsWith('玩家 1 使用洗气')&&document.querySelector('#defense-text').innerText.includes('全员各摸 1 张')"));
 await click('#block-btn');
 await wait("!document.querySelector('.sweep')");
 for(let seat=0;seat<4;seat++){
  for(const step of ['1/2','2/2']){
   assert(await js("document.querySelector('#modal-name').innerText.includes('"+step+"')&&document.querySelector('#modal-meta').innerText.includes('玩家 "+(seat+1)+"')"));
   assert(await js("document.querySelector('#end-turn').disabled&&!document.querySelector('#solid-cards .u-clock')"));
   await click('.uranium-choice button');
  }
 }
 assert.deepEqual(await js("[...document.querySelectorAll('.seat b')].map(n=>parseInt(n.innerText))"),[3,8,3,3]);
 assert(await js("!document.querySelector('.u-clock,.arena .species-pill')&&document.querySelector('#round').textContent==='1'&&!document.querySelector('#end-turn').disabled"));
 await click('#record-btn');
 assert.equal(await js("document.querySelector('#records').innerText.split('铀原子').length-1"),8);
 await click('#record-panel [data-dismiss]');
 console.log('Table passed: double reverse, permanent upgrade after 5 turns, four-seat mid-queue defense and atomic shifts');
}
