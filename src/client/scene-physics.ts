import {SPECIES_DB,TEMPLATE_WHITELIST,round2} from '../shared/chem-data.ts';
import {REDOX_REACTIONS} from '../shared/half-reactions.ts';
import {pairedHundredths,stableForm} from '../shared/engine.ts';
import type {CombinedReaction,Phase,Species} from '../shared/types.ts';

// REDOX_REACTIONS already passed combineHalfReactions → validateCombined (atoms and charge).
// Keep the table's tie-break only within one colliding pair. Never search the board.
type PairIndex=Map<string,Map<string,CombinedReaction[]>>;
const pairs:Record<Phase,PairIndex>={acid:new Map(),base:new Map()};
for(const r of [...REDOX_REACTIONS].sort((a,b)=>b.deltaE-a.deltaE||a.id.localeCompare(b.id))){
 const index=pairs[r.environment];
 for(const [a,b] of [[r.oxidant,r.reductant],[r.reductant,r.oxidant]]){
  if(!index.has(a))index.set(a,new Map());
  const row=index.get(a);
  if(!row.has(b))row.set(b,[]);
  row.get(b).push(r);
 }
}
export const collisionPair=(ph:Phase,a:string,b:string)=>pairs[ph].get(a)?.get(b)?.[0];
const background=new Set(['H+','OH-','H2O']);
const draw=Object.values(TEMPLATE_WHITELIST).flat().filter(f=>!background.has(f));
const random=(min:number,max:number)=>min+Math.random()*(max-min);
export const dt=1/120;
const launchInterval=Math.round(5/10/dt);
const coverageLimit=.8;

class Particle {
 active=false;
 entering=false;
 formula='';
 state:Species['state']='aqueous';
 mol=1;
 w=0;h=0;
 ready=false;
 x=0;y=0;vx=0;vy=0;
}
export class ScenePhysics {
 readonly bodies=Array.from({length:16},()=>new Particle());
 private ticks=0;
 private readonly oxideCarry=new Map<string,number>();
 private readonly moving:Particle[]=[];
 readonly env={ph:'acid' as Phase,atmosphere:'air' as const};
 width=0;height=0;w=0;h=0;
 flash=(x:number,y:number)=>{};
 resize(width:number,height:number){
  for(const p of this.bodies){
   if(!p.active)continue;
   p.x*=width/this.width;p.y*=height/this.height;
  }
  this.width=width;this.height=height;
  this.w=Math.min(width<550?62:86,width*.18,height*.16);
  this.h=Math.round(this.w*1.22);
  for(const p of this.bodies)if(p.active)this.size(p);
 }
 clear(){
  for(const p of this.bodies)p.active=false;
  this.ticks=0;
  this.oxideCarry.clear();
 }
 private size(p:Particle){
  // A 1 mol card retains the base size. Keep traces readable and bound large stacks.
  const scale=Math.sqrt(.5+.5*p.mol);
  p.w=Math.min(this.w*scale,this.width*.38,this.height*.3);
  p.h=Math.round(p.w*1.22);
 }
 private setSpecies(p:Particle,species:string,mol:number){
  let [formula,ratio]=stableForm(this,species);
  let amount=round2(mol*ratio),spare=false;
  if(ratio===.5){
   const base=this.env.ph==='base';
   const pair=pairedHundredths(mol,base?this.oxideCarry.get(species):0);
   amount=pair.amount;
   if(base)this.oxideCarry.set(species,pair.remainder);
   else if(!amount){formula='CrO4^2-';amount=.01}
   else spare=!!pair.remainder;
  }
  p.active=amount>0;
  if(spare)this.spawn('CrO4^2-',p.x,p.y,-p.vx,p.vy,.01);
  p.formula=formula;p.state=SPECIES_DB[formula].state;p.mol=amount;
  this.size(p);
 }
 setPhase(ph:Phase){
  this.env.ph=ph;
  for(const p of this.bodies){
   if(!p.active)continue;
   this.setSpecies(p,p.formula,p.mol);
   this.contain(p);
  }
  if(ph==='acid'){
   for(const [ion,units] of this.oxideCarry){
    if(!units)continue;
    const particle=this.bodies.find(p=>p.active&&p.formula===ion);
    if(particle)this.setSpecies(particle,ion,round2(particle.mol+.01));
    else this.spawn(ion,this.width/2,this.height/2,80,0,.01);
   }
   this.oxideCarry.clear();
  }
 }
 spawn(species:string,x:number,y:number,vx:number,vy:number,mol=1){
  if(background.has(species)||round2(mol)<=0)return;
  let p=this.bodies.find(b=>!b.active);
  if(!p){p=new Particle();this.bodies.push(p)}
  p.ready=false;p.entering=false;p.x=x;p.y=y;p.vx=vx;p.vy=vy;
  this.setSpecies(p,species,round2(mol));
  return p;
 }
 // Union of visible collision rectangles. Sweep in x, merging the y intervals
 // in each strip. Only necessary at launch time, and only near capacity.
 coverage(){
  if(!this.width||!this.height)return 0;
  const cards=this.bodies.filter(p=>p.active).sort((a,b)=>(a.y-a.h/2)-(b.y-b.h/2));
  const xs:number[]=[];
  for(const p of cards){
   xs.push(Math.max(0,p.x-p.w/2),Math.min(this.width,p.x+p.w/2));
  }
  xs.sort((a,b)=>a-b);
  let area=0;
  for(let i=1;i<xs.length;i++){
   const left=xs[i-1],right=xs[i];
   if(left===right||left<0||right>this.width)continue;
   let bottom=0;
   for(const p of cards){
    if(p.x+p.w/2<=left||p.x-p.w/2>=right)continue;
    const top=Math.max(bottom,p.y-p.h/2);
    const end=Math.min(this.height,p.y+p.h/2);
    if(end<=top)continue;
    area+=(right-left)*(end-top);
    bottom=end;
   }
  }
  return area/(this.width*this.height);
 }
 private launch(){
  if(!this.width||!this.height)return;
  const total=this.bodies.reduce((sum,p)=>sum+(p.active?p.w*p.h:0),0);
  if(total>=coverageLimit*this.width*this.height&&this.coverage()>=coverageLimit)return;
  const direction=Math.random()<.5?1:-1;
  const species=draw[Math.floor(Math.random()*draw.length)];

  const speed=Math.min(this.w*80,this.width*random(3.6,4.8));
  const p=this.spawn(species,0,0,direction*speed,random(-160,160));
  p.x=direction>0?-p.w/2:this.width+p.w/2;
  p.y=random(p.h/2,this.height-p.h/2);
  p.entering=true;
 }
 private move(p:Particle){
  const gas=p.state==='gas',solid=p.state==='solid';
  // Fast throw, then coast. Gas retains lateral drift even at the ceiling.
  const coast=solid?0:gas?92:68;
  p.vx+=(Math.sign(p.vx)*coast-p.vx)*dt*(Math.abs(p.vx)>240?5:solid?2:.65);
  p.vy+=dt*(gas?-510:solid?790:-.25*p.vy);
  p.x+=dt*p.vx;p.y+=dt*p.vy;
  if(p.entering&&p.x>=p.w/2&&p.x<=this.width-p.w/2)p.entering=false;
  this.contain(p);
 }
 private contain(p:Particle){
  const floor=this.height-p.h/2,ceiling=p.h/2;
  const left=p.w/2,right=this.width-left;
  if(!p.entering&&(p.x<left||p.x>right)){
   p.x=p.x<left?left:right;
   if((p.x===left&&p.vx<0)||(p.x===right&&p.vx>0))p.vx*=-.74;
  }
  if(p.y>floor||p.y<ceiling){
   p.y=p.y>floor?floor:ceiling;
   if((p.y===floor&&p.vy>0)||(p.y===ceiling&&p.vy<0))p.vy*=p.state==='solid'||p.state==='gas'?-.15:-.9;
   if(p.state==='solid'&&p.y===floor)p.vx*=.91;
  }
 }
 private collide(a:Particle,b:Particle){
  const dx=b.x-a.x,dy=b.y-a.y;
  const overlapX=(a.w+b.w)/2-Math.abs(dx),overlapY=(a.h+b.h)/2-Math.abs(dy);
  if(overlapX<=0||overlapY<=0)return;
  if(a.formula===b.formula&&a.state===b.state){
   const share=b.mol/(a.mol+b.mol);
   a.x+=dx*share;a.y+=dy*share;
   a.vx+=(b.vx-a.vx)*share;a.vy+=(b.vy-a.vy)*share;
   this.setSpecies(a,a.formula,round2(a.mol+b.mol));
   b.active=false;a.ready=false;
   return;
  }
  const options=pairs[this.env.ph].get(a.formula)?.get(b.formula);
  if(options)for(const reaction of options){
   const ox=a.formula===reaction.oxidant?a:b,red=ox===a?b:a;
   const groups=Math.min(ox.mol/reaction.oxidantCoef,red.mol/reaction.reductantCoef);
   const usedOx=round2(groups*reaction.oxidantCoef),usedRed=round2(groups*reaction.reductantCoef);
   if(!usedOx||!usedRed)continue;
   const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
   ox.mol=round2(ox.mol-usedOx);red.mol=round2(red.mol-usedRed);
   for(const p of [a,b]){
    p.ready=false;p.active=p.mol>0;
    if(p.active)this.size(p);
   }
   this.flash(x,y);
   let sign=-1;
   for(const {species,coef} of reaction.products){
    if(background.has(species))continue;
    const product=this.spawn(species,x,y,sign*160,random(-100,100),round2(groups*coef));
    if(!product?.active)continue;
    product.x+=sign*product.w*.51;
    this.contain(product);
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
 integrate(){
  const moving=this.moving;
  moving.length=0;
  for(const p of this.bodies)if(p.active){
   this.move(p);
   p.ready=!p.entering;
   if(p.ready)moving.push(p);
  }
  // Discard distant pairs early as the scene fills up.
  moving.sort((a,b)=>(a.x-a.w/2)-(b.x-b.w/2));
  for(let i=0;i<moving.length;i++){
   const a=moving[i];
   for(let j=i+1;a.ready&&a.active&&j<moving.length;j++){
    const b=moving[j];
    if(!b.active||!b.ready)continue;
    if(b.x-b.w/2>=a.x+a.w/2)break;
    this.collide(a,b);
   }
  }
  // Dense contacts at the walls must not push resident cards offscreen.
  for(const p of moving)if(p.active)this.contain(p);
 }
 step(){
  this.integrate();
  // One independent draw every half second. A blocked slot is never backfilled.
  if(this.ticks===0)this.launch();
  this.ticks=(this.ticks+1)%launchInterval;
 }
}
