import {cancelTableWave} from './wave.ts';
import {motionLevel} from '../preferences.ts';
export const lite=()=>motionLevel()==='lite';
export const compact=matchMedia('(max-width:767px), (max-height:520px)');
export const enabled=()=>!document.hidden&&motionLevel()!=='off'&&document.body.dataset.view==='game';
export const physicsEnabled=()=>enabled()&&!lite();
const running=new Map<Animation,()=>void>();
// Only the presentation is deferred. A newer board supersedes every pending landing.
const reactions=new Set<()=>void>();
export function cancelReactions(){
 for(const finish of [...reactions])finish();
}
export function holdLanding(node:HTMLElement,duration:number){
 node.dataset.arriving='true';
 animate(node,[{opacity:0},{opacity:0}],duration,0,'linear',false,()=>delete node.dataset.arriving);
}
const change=()=>document.dispatchEvent(new Event('labmotion'));
export function skip(){
 cancelTableWave();
 for(const finish of [...running.values()])finish();
 document.querySelectorAll('.fx-node').forEach(n=>n.remove());
}
export function guard(fn:()=>void){
 try{fn()}catch{skip()}
}
export function animate(node:HTMLElement,frames:Keyframe[],duration:number,delay=0,easing='ease-out',temporary=false,release?:()=>void){
 // The per-action reaction timeline has its own cap. Never truncate a step
 // because a large opening deal or the previous overlay is still finishing.
 const reaction=release||node.matches('.reaction-step,.play-ghost,.waiting-reactant');
 const essential=reaction||node.closest('.deal,.draw-pile');
 if(!enabled()||(!essential&&running.size>=(compact.matches?44:78))){
  release?.();if(temporary)node.remove();return;
 }
 // Delayed products must not appear before the corresponding reaction.
 if(temporary&&delay){
  node.style.visibility='hidden';
  frames=frames.map(frame=>({...frame,visibility:'visible'}));
 }
 let anim:Animation;
 try{anim=node.animate(frames,{duration,delay,easing,fill:temporary?'forwards':'both'})}
 catch(error){release?.();throw error}
 let timer:number;
 function finish(){
  if(!running.delete(anim))return;
  clearTimeout(timer);reactions.delete(finish);release?.();
  if(temporary)node.remove();
  anim.cancel();
 }
 running.set(anim,finish);
 if(reaction)reactions.add(finish);
 anim.onfinish=anim.oncancel=finish;
 timer=window.setTimeout(finish,duration+delay+450);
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
 const update=()=>{skip();change()};
 document.addEventListener('motionlevel',update);
 document.addEventListener('visibilitychange',update);
 window.addEventListener('pagehide',skip);window.addEventListener('resize',skip);
 update();
}
