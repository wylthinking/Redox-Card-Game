const preference=matchMedia('(prefers-reduced-motion: reduce)');
export const compact=matchMedia('(max-width:767px), (max-height:520px)');
export const enabled=()=>!document.hidden&&!preference.matches&&document.body.dataset.view==='game'&&!paused;
const running=new Map<Animation,{finish:()=>void;setPaused:(pause:boolean)=>void}>();
let paused=false;
const change=()=>document.dispatchEvent(new Event('labmotion'));
export function skip(){
 for(const task of [...running.values()])task.finish();
 document.querySelectorAll('.fx-node').forEach(n=>n.remove());
}
export function guard(fn:()=>void){
 try{fn()}catch{skip()}
}
export function animate(node:HTMLElement,frames:Keyframe[],duration:number,delay=0,easing='ease-out',temporary=false){
 if(!enabled()||running.size>=(compact.matches?44:78)){
  if(temporary)node.remove();return;
 }
 // Delayed products must not appear before the corresponding reaction.
 if(temporary&&delay){
  node.style.visibility='hidden';
  frames=frames.map(frame=>({...frame,visibility:'visible'}));
 }
 const anim=node.animate(frames,{duration,delay,easing,fill:temporary?'forwards':'both'});
 let timer:number;
 function finish(){
  if(!running.delete(anim))return;
  clearTimeout(timer);
  if(temporary)node.remove();
  anim.cancel();
 }
 function setPaused(pause:boolean){
  clearTimeout(timer);
  if(pause){anim.pause();return}
  if(anim.playState==='paused')anim.play();
  const remaining=duration+delay-Number(anim.currentTime??0);
  timer=window.setTimeout(finish,Math.max(0,remaining)+450);
 }
 running.set(anim,{finish,setPaused});
 anim.onfinish=anim.oncancel=finish;
 setPaused(false);
}
export type Point={x:number;y:number};
export function center(r:DOMRect):Point{return {x:r.x+r.width/2,y:r.y+r.height/2}}
export function effect(kind:string,p:Point,label=''){
 const ghost=document.createElement('div');ghost.className='fx-node '+kind;
 ghost.inert=true;ghost.setAttribute('aria-hidden','true');
 ghost.style.left=p.x+'px';ghost.style.top=p.y+'px';ghost.textContent=label;
 document.body.append(ghost);return ghost;
}
export function fly(node:HTMLElement,frames:Keyframe[],ms:number,delay=0,easing='ease-out'){
 animate(node,frames,ms,delay,easing,true);
}
export const shift=(x:number,y:number)=>'translate3d('+x+'px,'+y+'px,0)';
export function pulse(node:HTMLElement,delay=0){
 if(node)animate(node,[{scale:1},{scale:1.09},{scale:1}],160,delay);
}
export function initMotion(){
 const toggle=document.getElementById('motion-toggle');
 toggle.onclick=()=>{
  paused=!paused;document.body.classList.toggle('still',paused);
  toggle.textContent=paused?'恢复动效':'暂停动效';
  guard(()=>{for(const task of running.values())task.setPaused(paused)});
  change();
 };
 document.getElementById('skip-motion').onclick=skip;
 document.getElementById('skip-deal').onclick=skip;
 const update=()=>{skip();toggle.hidden=preference.matches;document.getElementById('skip-motion').hidden=preference.matches;change()};
 preference.onchange=update;document.addEventListener('visibilitychange',update);
 window.addEventListener('pagehide',skip);window.addEventListener('resize',skip);
 update();
}
