import {physicsEnabled,skip} from './ui/motion.ts';
type Body={key:string;node:HTMLElement;x:number;y:number;vx:number;vy:number;w:number;h:number};
// Reuse the same collision solver in the air layer. Each layer owns its bounds.
function motionLayer(box:HTMLElement,gas=false){
let bodies:Body[]=[],width=0,height=0,frame=0,last=0,resizeTimer=0;
function contain(b:Body){
 if(b.x<b.w/2){b.x=b.w/2;b.vx=Math.abs(b.vx)}
 if(b.x>width-b.w/2){b.x=width-b.w/2;b.vx=-Math.abs(b.vx)}
 if(b.y<b.h/2){b.y=b.h/2;b.vy=Math.abs(b.vy)}
 if(b.y>height-b.h/2){b.y=height-b.h/2;b.vy=-Math.abs(b.vy)}
}
function integrate(dt:number){
 for(const b of bodies){if(b.node.dataset.arriving)continue;b.x+=b.vx*dt;b.y+=b.vy*dt;contain(b)}
 for(let pass=0;pass<4;pass++)for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
  const a=bodies[i],b=bodies[j];
  if(a.node.dataset.arriving||b.node.dataset.arriving)continue;
  const dx=b.x-a.x,dy=b.y-a.y;
  const ox=(a.w+b.w)/2+4-Math.abs(dx),oy=(a.h+b.h)/2+4-Math.abs(dy);
  if(ox<=0||oy<=0)continue;
  const axis=ox<oy?'x':'y',speed=ox<oy?'vx':'vy';
  const sign=b[axis]>=a[axis]?1:-1;
  const push=sign*(Math.min(ox,oy)*.48+.04);
  a[axis]-=push;b[axis]+=push;
  if((a[speed]-b[speed])*sign>0)[a[speed],b[speed]]=[b[speed],a[speed]];
  contain(a);contain(b);
 }
}
function paint(){
 for(const b of bodies)b.node.style.transform='translate3d('+(b.x-b.w/2)+'px,'+(b.y-b.h/2)+'px,0)';
}
function staticPool(){
 resetPool();skip();box.dataset.motion='static';
 box.querySelectorAll<HTMLElement>('.species-pill').forEach(n=>n.style.removeProperty('transform'));
}
function tick(now:number){
 try{advance(now)}catch{staticPool()}
}
function advance(now:number){
 if(!physicsEnabled()||!box.isConnected){resetPool();return}
 const elapsed=last?Math.max(0,Math.min(48,now-last)):0;last=now;
 const steps=Math.max(1,Math.ceil(elapsed/16.67));
 for(let i=0;i<steps;i++)integrate(elapsed/steps/1000);
 paint();
 frame=requestAnimationFrame(tick);
}
function resetPool(){
 cancelAnimationFrame(frame);clearTimeout(resizeTimer);
 for(const b of bodies)b.node.style.removeProperty('transform');
 bodies=[];frame=last=resizeTimer=0;box.dataset.motion='paused';
}
function layoutPool(){
 try{measurePool()}catch{staticPool()}
}
function measurePool(){
 if(!physicsEnabled()){resetPool();return}
 cancelAnimationFrame(frame);frame=last=0;
 const old=new Map(bodies.map(b=>[b.key,b]));
 const w=box.clientWidth,h=box.clientHeight;
 const nodes=Array.from(box.querySelectorAll<HTMLElement>('.species-pill'));
 const sizes=nodes.map(node=>({node,w:node.offsetWidth,h:node.offsetHeight}));
 const area=sizes.reduce((a,b)=>a+b.w*b.h,0);
 const maxW=Math.max(1,...sizes.map(b=>b.w)),maxH=Math.max(1,...sizes.map(b=>b.h));
 const cols=Math.floor(w/maxW),rows=Math.floor(h/maxH);
 const reason=!nodes.length?'empty':area>w*h*(gas ? .9 : .6)?'dense':cols*rows<nodes.length?'space':'moving';
 box.dataset.motion=reason;
 if(reason!=='moving'){
  nodes.forEach(n=>n.style.removeProperty('transform'));
  bodies=[];
  return;
 }
 const across=Math.min(cols,Math.max(Math.ceil(nodes.length/rows),Math.ceil(Math.sqrt(nodes.length*w/h))));
 const down=Math.ceil(nodes.length/across);
 bodies=sizes.map(({node,w:bw,h:bh},i)=>{
  const key=node.dataset.formula,prev=old.get(key);
  const x=prev?prev.x/width*w:(i%across+.5)*w/across;
  const y=prev?prev.y/height*h:(Math.floor(i/across)+.5)*h/down;
  const speed=(gas ? .68 : 1)*(22+18/(1+Math.sqrt(+node.dataset.mol))),angle=prev?Math.atan2(prev.vy,prev.vx):.7+i*2.39996;
  return {node,key,w:bw,h:bh,x,y,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle)};
 });
 width=w;height=h;box.scrollTop=box.scrollLeft=0;integrate(0);paint();frame=requestAnimationFrame(tick);
}
const resize=()=>{
 if(!physicsEnabled()){resetPool();return}
 clearTimeout(resizeTimer);resizeTimer=window.setTimeout(layoutPool,150);
};
new ResizeObserver(resize).observe(box);
window.addEventListener('resize',resize);
// Prefer a free spot near the collision for new ions, keeping the measured
// slot for merges and crowded boards. Positions are in viewport coordinates.
function aim(node:HTMLElement,x:number,y:number,sign:number){
 const body=bodies.find(b=>b.node===node);
 if(!body)return;
 const bounds=box.getBoundingClientRect();
 const candidate={...body,x:x-bounds.left,y:y-bounds.top};
 contain(candidate);
 if(!bodies.some(b=>b!==body&&Math.abs(candidate.x-b.x)<(b.w+body.w)/2+4&&Math.abs(candidate.y-b.y)<(b.h+body.h)/2+4)){
  body.x=candidate.x;body.y=candidate.y;
 }
 body.vx=sign*Math.abs(body.vx);
 if(gas)body.vy=-Math.abs(body.vy);
 paint();
}
return {resetPool,layoutPool,aim};
}
const solution=motionLayer(document.getElementById('solution-cards'));
const air=motionLayer(document.getElementById('gas-cards'),true);
export function aimLanding(node:HTMLElement,x:number,y:number,sign:number){
 (node.parentElement.id==='gas-cards'?air:solution).aim(node,x,y,sign);
}
export function resetPool(){solution.resetPool();air.resetPool()}
export function layoutPool(){solution.layoutPool();air.layoutPool()}
document.addEventListener('labmotion',layoutPool);
