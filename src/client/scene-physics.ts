import {SPECIES_DB,TEMPLATE_WHITELIST} from '../shared/chem-data.ts';
import {REDOX_REACTIONS} from '../shared/half-reactions.ts';
import {stableForm} from '../shared/engine.ts';
import type {CombinedReaction,Phase,Species} from '../shared/types.ts';

// REDOX_REACTIONS already passed combineHalfReactions → validateCombined (atoms and charge).
// Keep the table's tie-break only within one colliding pair. Never search the board.
type PairIndex=Map<string,Map<string,CombinedReaction>>;
const pairs:Record<Phase,PairIndex>={acid:new Map(),base:new Map()};
for(const r of REDOX_REACTIONS){
 const index=pairs[r.environment];
 for(const [a,b] of [[r.oxidant,r.reductant],[r.reductant,r.oxidant]]){
  if(!index.has(a))index.set(a,new Map());
  const row=index.get(a),prior=row.get(b);
  if(!prior||prior.deltaE<r.deltaE||(prior.deltaE===r.deltaE&&r.id.localeCompare(prior.id)<0))row.set(b,r);
 }
}
export const collisionPair=(ph:Phase,a:string,b:string)=>pairs[ph].get(a)?.get(b);
const background=new Set(['H+','OH-','H2O']);
const draw=Object.values(TEMPLATE_WHITELIST).flat().filter(f=>!background.has(f));
const random=(min:number,max:number)=>min+Math.random()*(max-min);
export const dt=1/120;
const perSide=5;
const throwPeriod=Math.round(5/dt),windup=Math.round(.45/dt);

class Particle {
 active=false;
 formula='';
 state:Species['state']='aqueous';
 coefficient=1;
 x=0;y=0;vx=0;vy=0;
}
export class ScenePhysics {
 readonly bodies=Array.from({length:16},()=>new Particle());
 private ticks=0;
 readonly env={ph:'acid' as Phase,atmosphere:'air' as const};
 width=0;height=0;w=0;h=0;
 flash=(x:number,y:number)=>{};
 resize(width:number,height:number){
  for(const p of this.bodies){
   if(!p.active)continue;
   p.x*=width/this.width;p.y*=height/this.height;
  }
  this.width=width;this.height=height;
  this.w=Math.min(width<550?62:86,width*.18,height/(perSide*1.25));
  this.h=Math.round(this.w*1.22);
 }
 clear(){
  for(const p of this.bodies)p.active=false;
  this.ticks=0;
 }
 spawn(species:string,x:number,y:number,vx:number,vy:number,coef=1){
  const [formula,ratio]=stableForm(this,species);
  if(background.has(formula))return;
  const p=this.bodies.find(b=>!b.active);
  if(!p)return;
  p.active=true;p.x=x;p.y=y;p.vx=vx;p.vy=vy;
  p.formula=formula;p.state=SPECIES_DB[formula].state;p.coefficient=coef*ratio;
  return p;
 }
 private launchBatch(){
  // Reuse particle slots only. Every launch samples all ten species anew.
  this.clear();
  const lane=this.height/perSide;
  const jitter=Math.max(0,(lane-this.h)*.36);
  for(let i=0;i<perSide;i++){
   for(const direction of [1,-1]){
    const species=draw[Math.floor(Math.random()*draw.length)];
    const x=direction>0?-this.w/2:this.width+this.w/2;
    const y=(i+.5)*lane+random(-jitter,jitter);
    const speed=Math.min(this.w*80,this.width*random(3.6,4.8));
    this.spawn(species,x,y,direction*speed,random(-160,160));
   }
  }
 }
 private move(p:Particle){
  const gas=p.state==='gas',solid=p.state==='solid';
  const floor=this.height-this.h/2,ceiling=this.h/2;
  // Fast throw, then coast. Gas retains lateral drift even at the ceiling.
  const coast=solid?0:gas?92:68;
  p.vx+=(Math.sign(p.vx)*coast-p.vx)*dt*(Math.abs(p.vx)>240?5:solid?2:.65);
  p.vy+=dt*(gas?-510:solid?790:-.25*p.vy);
  p.x+=dt*p.vx;p.y+=dt*p.vy;
  const left=this.w/2,right=this.width-left;
  if((p.x<left&&p.vx<0)||(p.x>right&&p.vx>0)){
   p.x=p.x<left?left:right;p.vx*=-.74;
  }
  if(p.y>floor||p.y<ceiling){
   p.y=p.y>floor?floor:ceiling;
   p.vy*=solid||gas?-.15:-.9;
   if(solid&&p.y===floor)p.vx*=.91;
  }
 }
 private collide(a:Particle,b:Particle){
  const dx=b.x-a.x,dy=b.y-a.y;
  const overlapX=this.w-Math.abs(dx),overlapY=this.h-Math.abs(dy);
  if(overlapX<=0||overlapY<=0)return;
  const reaction=collisionPair(this.env.ph,a.formula,b.formula);
  if(reaction){
   const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
   a.active=b.active=false;
   this.flash(x,y);
   // One token represents a term in the balanced equation, not a game card or mol.
   let sign=-1;
   for(const {species,coef} of reaction.products){
    if(background.has(species))continue;
    this.spawn(species,x+sign*this.w*.51,y,sign*160,random(-100,100),coef);
    sign=-sign;
   }
   return;
  }
  const vertical=overlapY<=overlapX;
  const pos=vertical?'y':'x',speed=vertical?'vy':'vx';
  const sign=(vertical?dy:dx)<0?-1:1;
  const offset=sign*(vertical?overlapY:overlapX)/2;
  a[pos]-=offset;b[pos]+=offset;
  const closing=(a[speed]-b[speed])*sign;
  if(closing<=0)return;
  const stack=vertical&&a.state==='solid'&&b.state==='solid';
  const impulse=sign*closing*(stack ? .51 : .92);
  a[speed]-=impulse;b[speed]+=impulse;
 }
 step(){
  if(!this.ticks&&!this.bodies.some(p=>p.active))this.launchBatch();
  if(++this.ticks>=throwPeriod){
   this.launchBatch();
   return;
  }
  if(this.ticks>throwPeriod-windup){
   // Slide the previous batch completely offscreen before changing its labels.
   const remaining=throwPeriod-this.ticks;
   for(const p of this.bodies){
    if(!p.active)continue;
    const edge=p.x<this.width/2?-this.w:this.width+this.w;
    p.x+=(edge-p.x)*Math.min(1,2/remaining);
    p.vx=p.vy=0;
   }
   return;
  }
  for(const p of this.bodies)if(p.active)this.move(p);
  for(let i=0;i<this.bodies.length;i++){
   const a=this.bodies[i];
   for(let j=i+1;a.active&&j<this.bodies.length;j++){
    const b=this.bodies[j];
    if(b.active)this.collide(a,b);
   }
  }
 }
}
