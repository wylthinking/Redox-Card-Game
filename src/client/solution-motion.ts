import {compact,enabled,skip} from './ui/motion.ts';
type Body={key:string;node:HTMLElement;x:number;y:number;vx:number;vy:number;w:number;h:number};
const box=document.getElementById('solution-cards');
let density=1;
let bodies:Body[]=[],width=0,height=0,frame=0,last=0,resizeTimer=0;
function contain(b:Body){
 if(b.x<b.w/2){b.x=b.w/2;b.vx=Math.abs(b.vx)}
 if(b.x>width-b.w/2){b.x=width-b.w/2;b.vx=-Math.abs(b.vx)}
 if(b.y<b.h/2){b.y=b.h/2;b.vy=Math.abs(b.vy)}
 if(b.y>height-b.h/2){b.y=height-b.h/2;b.vy=-Math.abs(b.vy)}
}
function integrate(dt:number){
 for(const b of bodies){b.x+=b.vx*dt;b.y+=b.vy*dt;contain(b)}
 for(let pass=0;pass<4;pass++)for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
  const a=bodies[i],b=bodies[j];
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
 const pixel=(n:number)=>Math.round(n*density)/density;
 for(const b of bodies)b.node.style.transform='translate3d('+pixel(b.x-b.w/2)+'px,'+pixel(b.y-b.h/2)+'px,0)';
}
function staticPool(){
 resetPool();skip();box.classList.remove('frozen');box.dataset.motion='static';
 box.querySelectorAll<HTMLElement>('.species-pill').forEach(n=>n.style.removeProperty('transform'));
}
function tick(now:number){
 try{advance(now)}catch{staticPool()}
}
function advance(now:number){
 if(!enabled()||!box.isConnected)return;
 if(!last||!compact.matches||now-last>=30){
  const elapsed=last?Math.min(48,now-last):0;last=now;
  const steps=Math.max(1,Math.min(3,Math.ceil(elapsed/16.67)));
  for(let i=0;i<steps;i++)integrate(elapsed/steps/1000);
  paint();
 }
 frame=requestAnimationFrame(tick);
}
export function resetPool(){
 cancelAnimationFrame(frame);clearTimeout(resizeTimer);bodies=[];last=0;
}
export function layoutPool(){
 try{measurePool()}catch{staticPool()}
}
function measurePool(){
 cancelAnimationFrame(frame);last=0;
 density=window.devicePixelRatio||1;
 const old=new Map(bodies.map(b=>[b.key,b]));
 const w=box.clientWidth,h=box.clientHeight;
 const nodes=Array.from(box.querySelectorAll<HTMLElement>('.species-pill'));
 const sizes=nodes.map(node=>({node,w:node.offsetWidth,h:node.offsetHeight}));
 const area=sizes.reduce((a,b)=>a+b.w*b.h,0);
 const maxW=Math.max(1,...sizes.map(b=>b.w)),maxH=Math.max(1,...sizes.map(b=>b.h));
 const cols=Math.floor(w/maxW),rows=Math.floor(h/maxH);
 const reason=!enabled()?'paused':!nodes.length?'empty':area>w*h*.6?'dense':cols*rows<nodes.length?'space':'moving';
 box.classList.remove('frozen');box.dataset.motion=reason;
 if(reason!=='moving'){
  nodes.forEach(n=>n.style.removeProperty('transform'));
  if(!nodes.length)bodies=[];
  return;
 }
 const across=Math.min(cols,Math.max(Math.ceil(nodes.length/rows),Math.ceil(Math.sqrt(nodes.length*w/h))));
 const down=Math.ceil(nodes.length/across);
 bodies=sizes.map(({node,w:bw,h:bh},i)=>{
  const key=node.dataset.formula,prev=old.get(key);
  const x=prev?prev.x/width*w:(i%across+.5)*w/across;
  const y=prev?prev.y/height*h:(Math.floor(i/across)+.5)*h/down;
  const speed=22+18/(1+Math.sqrt(+node.dataset.mol)),angle=prev?Math.atan2(prev.vy,prev.vx):.7+i*2.39996;
  return {node,key,w:bw,h:bh,x,y,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle)};
 });
 width=w;height=h;box.scrollTop=0;integrate(0);paint();frame=requestAnimationFrame(tick);
}
const resize=()=>{clearTimeout(resizeTimer);resizeTimer=window.setTimeout(layoutPool,150)};
new ResizeObserver(resize).observe(box);
window.addEventListener('resize',resize);
document.addEventListener('labmotion',()=>{
 if(!document.hidden&&document.body.classList.contains('still')&&box.dataset.motion==='moving'){
  cancelAnimationFrame(frame);box.dataset.motion='paused';box.classList.add('frozen');
 }else layoutPool();
});
