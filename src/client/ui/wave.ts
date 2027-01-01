import type {Layout} from './card-fx.ts';
import type {Phase} from '../../shared/types.ts';
import {motionLevel} from '../preferences.ts';

export type WaveKind='bomb'|Phase;
export type WaveTarget={rect:DOMRect;hit:()=>void};
export const viewport=()=>new DOMRect(0,0,innerWidth,innerHeight);

// First contact with the visible edge of a card, in the same CSS pixels as the wave.
export function contactDistance(kind:WaveKind,area:DOMRect,r:DOMRect){
 if(kind==='acid')return Math.max(0,area.bottom-r.bottom);
 if(kind==='base')return Math.max(0,r.top-area.top);
 const x=area.left+area.width/2,y=area.top+area.height/2;
 return Math.hypot(Math.max(0,r.left-x,x-r.right),Math.max(0,r.top-y,y-r.bottom));
}

function projectile(name:string,symbol:string){
 const card=document.createElement('div');
 card.className='bomb-projectile';
 const label=document.createElement('strong');
 label.textContent=symbol;
 card.append(label,name);
 return card;
}

// The visual front and all hit tests share one clock. No per-card timers.
export function playWave(kind:WaveKind,area:DOMRect,targets:WaveTarget[],done:()=>void){
 const bomb=kind==='bomb',simple=motionLevel()==='lite';
 const layer=document.createElement('div');
 layer.className='sweep '+kind+(simple?' simple':'');
 layer.inert=true;layer.setAttribute('aria-hidden','true');
 layer.style.cssText='left:'+area.left+'px;top:'+area.top+'px;width:'+area.width+'px;height:'+area.height+'px';
 const front=document.createElement('div');
 front.className='wave-front';
 const radius=bomb?Math.hypot(area.width,area.height)/2:area.height;
 const flight=bomb?(simple?290:420):0;
 const duration=simple?400:bomb?560:720;
 const size=Math.max(54,Math.min(106,area.width*.16,area.height*.2));
 const cards=bomb?[projectile('加钠','Na'),projectile('通氟','F₂')]:[];
 if(bomb){
  layer.style.setProperty('--projectile',size+'px');
  front.style.width=2*radius+'px';
  layer.append(...cards);
 }
 const pending=targets.map(t=>({...t,distance:contactDistance(kind,area,t.rect)}))
  .sort((a,b)=>b.distance-a.distance);
 document.body.append(layer);
 let frame=0,elapsed=0,last=performance.now(),finished=false;
 function finish(){
  if(finished)return;
  finished=true;
  cancelAnimationFrame(frame);
  document.removeEventListener('visibilitychange',visibility);
  layer.remove();
  for(const t of pending)t.hit();
  done();
 }
 function render(){
  if(elapsed<flight){
   // Let the two edges meet for a few frames before replacing the cards with the ring.
   const t=Math.min(1,elapsed/(flight-48));
   const x=size/2+(area.width+size)/2*(1-t*t*.35-t*.65);
   const y=-Math.sin(Math.PI*t)*Math.min(area.height*.11,86);
   for(const [i,card] of cards.entries()){
    const sign=i===0?-1:1;
    card.style.transform='translate3d('+sign*x+'px,'+y+'px,0) rotate('+sign*(1-t)*(simple?12:46)+'deg)';
   }
   return;
  }
  if(!front.isConnected){
   for(const card of cards)card.remove();
   layer.append(front);
  }
  const t=Math.min(1,(elapsed-flight)/duration);
  const progress=bomb?1-(1-t)**1.55:t;
  const reach=radius*progress;
  if(bomb)front.style.transform='scale('+progress+')';
  else front.style.translate='0 '+(kind==='acid'?-reach:reach)+'px';
  if(t>.85&&bomb)front.style.opacity=String((1-t)/.15);
  while(pending.length&&pending[pending.length-1].distance<=reach)pending.pop().hit();
  if(t>=1)finish();
 }
 function tick(now:number){
  elapsed+=Math.max(0,now-last);last=now;
  render();
  if(!finished)frame=requestAnimationFrame(tick);
 }
 function visibility(){
  cancelAnimationFrame(frame);
  if(!document.hidden){last=performance.now();frame=requestAnimationFrame(tick)}
 }
 document.addEventListener('visibilitychange',visibility);
 render();
 if(!document.hidden)frame=requestAnimationFrame(tick);
 return finish;
}

// Only public, visible zone cards are copied. The engine already owns the new board.
let finishTableWave:()=>void;
export function cancelTableWave(){finishTableWave?.()}
export function playTableWave(kind:WaveKind,old:Layout){
 cancelTableWave();
 const arena=document.querySelector<HTMLElement>('.arena');
 if(kind!=='bomb'){
  // The table already shows the normalized species. The pH wave is only a cue.
  finishTableWave=playWave(kind,arena.getBoundingClientRect(),[],()=>{finishTableWave=undefined});
  return;
 }
 const area=viewport();
 const ghosts=document.createElement('div');
 ghosts.className='wave-copies';ghosts.inert=true;ghosts.setAttribute('aria-hidden','true');
 const targets:WaveTarget[]=[];
 for(const node of old.zones.values()){
  const r=old.rects.get(node),box=old.zoneBounds.get(node.dataset.zone);
  const x=Math.max(r.left,box.left,0),y=Math.max(r.top,box.top,0);
  const right=Math.min(r.right,box.right,innerWidth),bottom=Math.min(r.bottom,box.bottom,innerHeight);
  if(x>=right||y>=bottom)continue;
  const copy=node.cloneNode(true) as HTMLElement;
  copy.style.transform='none';
  copy.style.left=r.left+'px';copy.style.top=r.top+'px';
  copy.style.setProperty('--w',r.width+'px');
  if(x!==r.left||y!==r.top||right!==r.right||bottom!==r.bottom){
   copy.style.clipPath='inset('+[y-r.top,r.right-right,r.bottom-bottom,x-r.left].join('px ')+'px)';
  }
  ghosts.append(copy);
  targets.push({rect:new DOMRect(x,y,right-x,bottom-y),hit:()=>copy.remove()});
 }
 document.body.append(ghosts);
 arena.classList.add('sweeping');
 finishTableWave=playWave(kind,area,targets,()=>{
  ghosts.remove();arena.classList.remove('sweeping');finishTableWave=undefined;
 });
}
