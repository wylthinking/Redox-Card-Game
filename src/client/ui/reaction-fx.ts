import type {Layout} from './card-fx.ts';
import type {RecordEvent} from '../../shared/types.ts';
import {pretty} from '../hand-view.ts';
import {SPECIES_DB} from '../../shared/chem-data.ts';
import {stableForm} from '../../shared/engine.ts';
import {aimLanding} from '../solution-motion.ts';
import {center,holdLanding,enabled,lite,compact,shift,animate,effect,fly,pulse,type Point} from './motion.ts';

const byId=(id:string)=>document.getElementById(id);
const pool=()=>center(byId('solution-cards').getBoundingClientRect());
function at(layout:Layout,f:string){
 const rect=layout.rects.get(layout.zones.get(f));
 return rect?center(rect):undefined;
}
function glow(point:Point,tone:string,delay:number){
 fly(effect('glow '+tone,point),[{scale:.25,opacity:0},{scale:1,opacity:.94},{scale:1.55,opacity:0}],200,delay);
}
function scatter(old:Layout,kind:string){
 const blast=kind==='加钠'||kind==='通氟';
 const zone=({蒸馏:'solution-cards',过滤:'solid-cards',洗气:'gas-cards',爆仓:'solution-cards'})[kind];
 const mid={x:innerWidth/2,y:innerHeight/2};
 const distance=Math.hypot(innerWidth,innerHeight);
 if(blast){
  const tone=kind==='通氟'?'fluorine':'sodium';
  for(const delay of [0,125])fly(effect('wave '+tone,mid),[
   {scale:.12,opacity:0},{scale:1,opacity:1,offset:.12},{scale:distance/100,opacity:0}
  ],680,delay);
  if(tone==='fluorine')fly(effect('cold-flash',mid),[{opacity:0},{opacity:.4},{opacity:0}],310);
  // Only shake the board, keeping dialogs and fixed panels anchored.
  for(const node of document.querySelectorAll<HTMLElement>('.topbar,main,footer'))
   animate(node,['0px 0px','-9px 5px','8px -6px','-7px -3px','5px 4px','-4px 2px','3px -2px','-1px 1px','0px 0px'].map(translate=>({translate})),390,0,'linear');
 }
 let i=0;
 for(const [f,node] of old.zones){
  if(!blast&&node.parentElement?.id!==zone&&node.dataset.zone!==zone)continue;
  if(i>=(compact.matches?6:14))break;
  const p=at(old,f),angle=Math.atan2(p.y-mid.y,p.x-mid.x);
  const target=blast?shift(distance*Math.cos(angle),distance*Math.sin(angle))+' rotate('+(i%2?-420:420)+'deg) scale(.6)':
   shift(0,kind==='过滤'?100:-110)+' scale('+(kind==='洗气'?1.5:.34)+')';
  fly(effect('shard '+(blast?'blast':'evaporate'),p,pretty(f)),[{transform:'scale(1)',opacity:.95},{transform:target,opacity:0}],blast?780:540,i++*9,'ease-in');
 }
}
// All durations are milliseconds on the presentation clock, never the turn clock.
export const REACTION_TIMING={
 limit:6,approach:380,hold:240,rebound:400,batch:700,
 get step(){return this.approach+this.hold+this.rebound}
} as const;
const {step,approach,hold,rebound,limit,batch}=REACTION_TIMING;
type Step=RecordEvent&Required<Pick<RecordEvent,'oxHalf'|'redHalf'|'produced'>>;
function complete(r:RecordEvent):r is Step{
 return !!(r.oxHalf?.from&&r.redHalf?.from&&r.produced);
}
function marker(kind:string,point:Point,index:number,label=''){
 const node=effect('reaction-step '+kind,point,label);
 node.dataset.step=String(index+1);
 return node;
}
function flash(point:Point,index:number,delay:number,kind:string,ms:number){
 fly(marker('glow '+kind,point,index),[
  {scale:.18,opacity:0},{scale:1,opacity:1,offset:.3},{scale:1.45,opacity:0}
 ],ms,delay,'ease-out');
}
const clamp=(value:number,lo:number,hi:number)=>Math.max(lo,Math.min(value,hi));
function midpoint(a:Point,b:Point){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
type Landing={point:Point;time:number};

// The initial impulse is distinct from the trip to a phase. Sample the
// vertical arc so solids accelerate downwards and gases coast into place.
function productPath(from:Point,to:Point,side:number,tone:string){
 const dx=to.x-from.x,dy=to.y-from.y;
 const kick=side*Math.min(50,innerWidth*.1);
 const frames:Keyframe[]=[
  {transform:shift(0,0)+' scale(.56)',opacity:1,offset:0},
  {transform:shift(kick,side*9),opacity:1,offset:.25}
 ];
 for(let i=1;i<=6;i++){
  const t=i/6,ease=t*(2-t);
  const y=tone==='solid'?t*t:ease;
  frames.push({transform:shift(kick+(dx-kick)*ease,side*9+(dy-side*9)*y),
   opacity:i===6?0.95:1,offset:.25+.75*t});
 }
 return frames;
}
function destination(next:Layout,f:string,mid:Point,side:number,tone:string,merge:boolean){
 const zone=tone==='gas'?'gas-cards':tone==='solid'?'solid-cards':'solution-cards';
 const bounds=next.zoneBounds.get(zone);
 const target=next.zones.get(f);
 // Intermediate products can be consumed before the final DOM is built.
 // Keep a physical landing for them too, including in the static grid.
 const x=clamp(mid.x+side*90,bounds.left+42,bounds.right-42);
 const y=tone==='gas'?bounds.top+32:tone==='solid'?bounds.bottom-32:
  clamp(mid.y+side*25,bounds.top+28,bounds.bottom-28);
 if(!target)return {x,y};
 if(!merge&&tone!=='solid')aimLanding(target,x,y,side);
 return center(target.getBoundingClientRect());
}
function reaction(record:Step,next:Layout,start:Point,index:number,handIndex:number,
 positions:Map<string,Landing>,arrivals:Map<string,number>,fallback:Point){
 const {oxHalf,redHalf,produced,passive}=record;
 const delay=index*step;
 const reactants=[oxHalf.from,redHalf.from];
 const sources=reactants.map((f,i)=>i===handIndex?start:positions.get(f)?.point);
 const [a,b]=sources;
 // No invented location for background H+, OH-, water or atmospheric O₂.
 const mid=handIndex>=0?sources[1-handIndex]??fallback:a&&b?midpoint(a,b):a??b??fallback;
 reactants.forEach((f,i)=>{
  const from=sources[i];
  if(!from)return;
  const landing=positions.get(f);
  if(i!==handIndex&&landing&&delay>landing.time){
   fly(effect('waiting-reactant',from,pretty(f)),[{opacity:1},{opacity:1}],delay-landing.time,landing.time);
  }
  const ghost=marker((i?'partner':'reagent vanish')+(i===handIndex?' play-ghost':''),from,index,pretty(f));
  ghost.title=record.totalEquation??'';
  const contact=shift(mid.x-from.x,mid.y-from.y);
  fly(ghost,[
   {transform:shift(0,0),opacity:1,easing:'cubic-bezier(.36,.02,.3,1)'},
   {transform:contact+' scale(.87)',opacity:1,offset:approach/(approach+hold)},
   {transform:contact+' scale(.8)',opacity:.86,offset:.87},
   {transform:contact+' scale(.48)',opacity:0}
  ],approach+hold,delay,'linear');
  // A later reaction can consume the remainder of the same played stack.
  // Its origin is now on the table, never back in the hand.
  positions.set(f,{point:i===handIndex?mid:from,time:delay+approach+hold});
  if(next.zones.has(f))arrivals.set(f,delay+approach+hold);
 });
 if(a&&!lite())fly(marker('electron',a,index,'e⁻'),[
  {transform:'scale(.7)',opacity:1},
  {transform:shift(mid.x-a.x,mid.y-a.y-8),opacity:0}
 ],approach,delay,'ease-in');
 const kind=record.type==='air-oxidation'?'passive air-oxidation':passive?'passive':'impact';
 flash(mid,index,delay+approach,kind,hold+90);
 if(record.electronTransfer!=null&&record.deltaE!=null){
  const anchor={x:clamp(mid.x,90,innerWidth-90),y:Math.max(mid.y,70)};
  const label=marker('transfer',anchor,index,record.electronTransfer.toFixed(2)+' mol e⁻ · '+record.deltaE+' V');
  fly(label,[{opacity:0},{opacity:1,offset:.16},{opacity:1,offset:.72},{opacity:0}],step-approach,delay+approach);
 }
 let n=0;
 for(const [f,mol] of Object.entries(produced)){
  if(!mol||['H+','OH-','H2O'].includes(f))continue;
  const phase=SPECIES_DB[f]?.state;
  const tone=phase==='gas'?'gas':phase==='solid'?'solid':'aqueous';
  const side=n++%2?1:-1;
  const dest=destination(next,f,mid,side,tone,positions.has(f));
  positions.set(f,{point:dest,time:delay+step});
  if(next.zones.has(f))arrivals.set(f,delay+step);
  fly(marker('product '+tone,mid,index,pretty(f)),productPath(mid,dest,side,tone),
   rebound,delay+approach+hold,'linear');
 }
 return mid;
}
function timeline(records:RecordEvent[],old:Layout,next:Layout,start:Point,play?:RecordEvent){
 const rows=records.filter(r=>complete(r)||r.type==='reaction'||r.type==='spontaneous'||r.type==='air-oxidation'||r.oxHalf||r.redHalf);
 const positions=new Map<string,Landing>(),arrivals=new Map<string,number>();
 const env=play?.env??rows[0]?.env;
 const stable=(f:string)=>env?stableForm({env},f)[0]:f;
 for(const f of old.zones.keys()){
  const point=at(old,f);
  positions.set(f,{point,time:0});
  if(!positions.has(stable(f)))positions.set(stable(f),{point,time:0});
 }
 const played=play?.playedCard&&stable(play.playedCard);
 let used=false;
 const end=played&&at(next,played);
 let last=end||start;
 // A summary alone conveys no identities or step count.
 if(!rows.length&&records.some(r=>r.type==='chain'))flash(last,0,0,'summary',batch);
 for(const [i,row] of rows.slice(0,limit).entries()){
  if(!complete(row)){flash(last,i,i*step,'summary',batch);break}
  const handIndex=used||!played?-1:[row.oxHalf.from,row.redHalf.from].indexOf(played);
  last=reaction(row,next,start,i,handIndex,positions,arrivals,last);
  if(handIndex>=0)used=true;
 }
 if(rows.length>limit&&rows.slice(0,limit).every(complete)){
  flash(last,limit,limit*step,'batch',batch);
  // Do not show final-only products before the combined flash.
  for(const f of next.zones.keys()){
   if(!positions.has(f)&&f!==played)arrivals.set(f,limit*step+batch);
  }
 }
 for(const [f,until] of arrivals)holdLanding(next.zones.get(f),until);
 if(play&&!used&&end&&!lite()){
  const target=shift(end.x-start.x,end.y-start.y);
  fly(effect('play-ghost',start,pretty(play.playedCard)),[
   {transform:'scale(1)',opacity:1},{transform:target,opacity:1,offset:.85},{transform:target+' scale(.88)',opacity:0}
  ],approach,0,'cubic-bezier(.215,.61,.355,1)');
 }
 return rows.length>0;
}
export function reactionEffects(records:RecordEvent[],old:Layout,next:Layout,origin?:DOMRect,sweeping=false){
 if(!enabled())return;
 const play=records.find(r=>r.type==='play'),utility=records.find(r=>r.type==='utility'&&r.playedCard&&(!r.bomb||r.bomb.kind==='clear'))?.playedCard;
 const start=origin?center(origin):center(byId('meter-fill').parentElement.getBoundingClientRect());
 const reacting=timeline(records,old,next,start,play);
 if(lite())return;
 const burst=records.some(r=>r.type==='burst');
 const blast=utility==='通氟'||utility==='加钠';
 if(utility==='逆转'){
  animate(byId('direction-label'),[{transform:'rotate(0)'},{transform:'rotate(360deg)'}],460);
  pulse(document.querySelector('.seat.active'));
 }else if(records.some(r=>r.playedCard==='铀'&&r.playedMol===1)&&document.querySelector('.u-clock')){
  fly(effect('orbit',pool(),'铀 · 5 回合'),[{scale:.65,opacity:0},{scale:1,opacity:1},{scale:1.2,opacity:0}],950);
 }else if(blast||records.some(r=>r.utility&&r.consumed))scatter(old,utility);
 if(burst){
  if(!sweeping)scatter(old,'爆仓');
  glow(center(byId('capacity').getBoundingClientRect()),'burst',0);
  animate(byId('meter-fill'),[{width:'100%',background:'#d63f38'},{width:'0%',background:'#d63f38'}],620);
 }
 if(sweeping||reacting)return;
 for(const [f,node] of next.zones){
  const prior=old.zones.get(f);
  if(blast){
   animate(node,[{opacity:.42,scale:.82},{opacity:1,scale:1}],320,570);
  }else if(prior&&prior.dataset.mol!==node.dataset.mol){
   const ratio=old.rects.get(prior).width/Math.max(1,next.rects.get(node).width);
   const delta=+node.dataset.mol-Number(prior.dataset.mol);
   animate(node,[{scale:ratio},{scale:delta>0?1.08:.96},{scale:1}],360);
   fly(effect('delta',at(next,f),(delta>0?'+':'')+delta.toFixed(2)+' mol'),[{opacity:1},{translate:'0px -45px',opacity:0}],750);
  }
 }
 if(!blast&&!burst)for(const [f] of old.zones){
  if(!next.zones.has(f))fly(effect('vanish',at(old,f),pretty(f)),[{opacity:1},{opacity:0,scale:.4}],340);
 }
}
