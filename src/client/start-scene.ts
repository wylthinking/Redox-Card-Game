import {pretty} from './hand-view.ts';
import {motionLevel} from './preferences.ts';
import {ScenePhysics,dt} from './scene-physics.ts';
import {playWave,viewport,type WaveKind} from './ui/wave.ts';

export function initStartScene(){
 const scene=document.getElementById('start-scene'),layer=document.getElementById('particles');
 const clear=document.querySelector<HTMLButtonElement>('#clear-scene');
 let finishWave:(()=>void)|undefined;
 const world=new ScenePhysics();
 const nodes:HTMLDivElement[]=[];
 const flashes=Array.from({length:6},()=>{
  const el=document.createElement('i');el.className='spark';layer.append(el);return el;
 });
 let next=0,frame=0,last=0,acc=0,hold=0;
 world.flash=(x,y)=>{
  const spark=flashes[next++%flashes.length];
  spark.style.left=x+'px';spark.style.top=y+'px';
  spark.animate?.([{scale:.2,opacity:1},{scale:1.55,opacity:0}],380);
 };
 function paint(){
  while(nodes.length<world.bodies.length){
   const el=document.createElement('div');
   el.hidden=true;layer.append(el);nodes.push(el);
  }
  for(let i=0;i<nodes.length;i++){
   const el=nodes[i],p=world.bodies[i];
   if(el.hidden===p.active)el.hidden=!p.active;
   if(!p.active)continue;
   if(el.dataset.formula!==p.formula||Number(el.dataset.mol)!==p.mol){
    el.dataset.formula=p.formula;el.dataset.mol=p.mol.toFixed(2);
    el.className='scene-card '+p.state;
    const label=pretty(p.formula);
    el.textContent=label;
    const amount=document.createElement('small');
    amount.textContent=el.dataset.mol+' mol';el.append(amount);
    el.style.width=p.w+'px';el.style.height=p.h+'px';
    el.style.fontSize=Math.min(p.w*.26,p.w*1.35/label.length)+'px';
   }
   const tilt=Math.max(-13,Math.min(13,p.vx*.028));
   // Render the sub-step remainder at display refresh, including >120 Hz.
   const x=p.x+p.vx*acc-p.w/2,y=p.y+p.vy*acc-p.h/2;
   el.style.transform='translate3d('+x+'px,'+y+'px,0) rotate('+tilt+'deg)';
  }
 }
 function tick(now:number){
  frame=0;
  acc+=last?Math.max(0,Math.min(.1,(now-last)/1000)):dt;
  last=now;
  while(acc>=dt){world.step();acc-=dt}
  paint();
  frame=requestAnimationFrame(tick);
 }
 function reset(){
  world.clear();paint();last=acc=0;
  for(const a of scene.getAnimations({subtree:true}))a.cancel();
 }
 function stop(){
  cancelAnimationFrame(frame);frame=last=0;
 }
 function sync(){
  const view=document.body.dataset.view;
  const visible=view==='start'||view==='join'||(view==='setup'&&document.getElementById('setup-motion').hidden);
  scene.hidden=!visible;
  const dim=view!=='start'||!!document.querySelector('dialog[open]');
  const level=motionLevel();
  scene.classList.toggle('dim',dim);
  layer.hidden=!visible||level!=='full';
  if(layer.hidden){
   stop();
   finishWave?.();
   clearTimeout(hold);hold=0;
   clear.disabled=level!=='full';
   clear.querySelector('span').textContent='王炸';
   reset();
   return;
  }
  clear.disabled=!!hold||!!finishWave;
  if(document.hidden||hold||finishWave){stop();return}
  // Opening a dialog changes contrast only. Keep the existing clock and rAF.
  if(!frame)frame=requestAnimationFrame(tick);
 }
 function resize(){
  finishWave?.();
  world.resize(innerWidth,innerHeight);
  for(const el of nodes)delete el.dataset.formula;
  sync();
 }
 const phButtons=document.querySelectorAll<HTMLButtonElement>('.ph-switch button');
 function sweep(kind:WaveKind){
  if(finishWave)return;
  stop();
  clear.disabled=true;
  for(const button of phButtons)button.disabled=true;
  const done=()=>{
   finishWave=undefined;
   for(const button of phButtons)button.disabled=false;
   if(kind==='bomb'){
    reset();
    clear.querySelector('span').textContent='已清场';
    hold=window.setTimeout(()=>{
     hold=0;clear.disabled=false;clear.querySelector('span').textContent='王炸';sync();
    },4000);
   }else{
    world.setPhase(kind);paint();
    clear.disabled=!!hold;
   }
   sync();
  };
  if(motionLevel()!=='full'){
   if(kind!=='bomb')world.setPhase(kind);
   for(const button of phButtons)button.disabled=false;
   return;
  }
  const targets=kind!=='bomb'?[]:nodes.flatMap((node,i)=>node.hidden?[]:[{
   rect:node.getBoundingClientRect(),
   hit:()=>{world.bodies[i].active=false;node.hidden=true}
  }]);
  finishWave=playWave(kind,viewport(),targets,done);
 }
 for(const button of phButtons)button.onclick=()=>{
  if(button.dataset.ph===world.env.ph)return;
  for(const b of phButtons)b.setAttribute('aria-pressed',String(b===button));
  sweep(button.dataset.ph==='base'?'base':'acid');
 };
 clear.onclick=()=>sweep('bomb');
 const observer=new MutationObserver(sync);
 observer.observe(document.body,{attributes:true,attributeFilter:['data-view']});
 for(const dialog of document.querySelectorAll('dialog'))observer.observe(dialog,{attributes:true,attributeFilter:['open']});
 document.addEventListener('visibilitychange',sync);
 document.addEventListener('motionlevel',sync);
 window.addEventListener('resize',resize);
 resize();
}
