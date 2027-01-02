import type {Layout} from './card-fx.ts';
import type {RecordEvent} from '../../shared/types.ts';
import {pretty} from '../hand-view.ts';
import {SPECIES_DB} from '../../shared/chem-data.ts';
import {center,enabled,lite,compact,shift,animate,effect,fly,pulse,type Point} from './motion.ts';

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
// Timings share one action clock. All offsets are relative to the step start.
export const REACTION_TIMING={limit:8,step:240,gap:10,impact:90,separate:110,batch:180} as const;
const {step,impact,separate,gap,limit,batch}=REACTION_TIMING;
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
  {scale:.18,opacity:0},{scale:1,opacity:1,offset:.3},{scale:1.55,opacity:0}
 ],ms,delay,'ease-out');
}
function reaction(record:Step,old:Layout,next:Layout,start:Point,index:number,delay:number,positions:Map<string,Point>){
 const {oxHalf,redHalf,produced,playedCard,passive}=record;
 const mid=pool();
 const reactants=[oxHalf.from,redHalf.from];
 // Reuse a previous product's landing point even if it has vanished from the final board.
 const sources=reactants.map((f,i)=>{
  const pos=positions.get(f)??(f===playedCard?start:at(old,f));
  return pos&&Math.hypot(pos.x-mid.x,pos.y-mid.y)>44?pos:
   {x:mid.x+(i?1:-1)*Math.min(96,innerWidth*.22),y:mid.y};
 });
 if(Math.hypot(sources[0].x-sources[1].x,sources[0].y-sources[1].y)<64){
  sources[0]={x:mid.x-72,y:mid.y};sources[1]={x:mid.x+72,y:mid.y};
 }
 reactants.forEach((f,i)=>{
  const from=sources[i];
  const ghost=marker(i?'partner':'reagent vanish',from,index,pretty(f));
  ghost.title=record.totalEquation??'';
  fly(ghost,[
   {transform:shift(0,0),opacity:1},
   {transform:shift(mid.x-from.x,mid.y-from.y)+' scale(.5)',opacity:0}
  ],impact,delay,'ease-in');
 });
 const donor=sources[0];
 fly(marker('electron',donor,index,'e⁻'),[
  {transform:'scale(.7)',opacity:1},
  {transform:shift(mid.x-donor.x,mid.y-donor.y-8),opacity:0}
 ],impact,delay,'ease-in');
 const air=record.type==='air-oxidation';
 flash(mid,index,delay+impact-12,air?'passive air-oxidation':passive?'passive':'impact',air?150:95);
 if(record.electronTransfer!=null&&record.deltaE!=null){
  const label=marker('transfer',mid,index,record.electronTransfer.toFixed(2)+' mol e⁻ · '+record.deltaE+' V');
  fly(label,[{opacity:0},{opacity:1,offset:.16},{opacity:1,offset:.72},{opacity:0}],step-impact,delay+impact);
 }
 let n=0;
 for(const [f,mol] of Object.entries(produced)){
  if(!mol||['H+','OH-','H2O'].includes(f))continue;
  const phase=SPECIES_DB[f]?.state;
  const tone=phase==='gas'?'gas':phase==='solid'?'solid':'aqueous';
  const zone=tone==='gas'?'gas-cards':tone==='solid'?'solid-cards':'solution-cards';
  const dest=at(next,f)??center(next.zoneBounds.get(zone));
  positions.set(f,dest);
  const sign=n++%2?1:-1;
  const dy=tone==='gas'?-38:tone==='solid'?38:sign*12;
  fly(marker('product '+tone,mid,index,pretty(f)),[
   {transform:'translate3d(0,0,0) scale(.5)',opacity:1},
   {transform:shift(sign*48,0)+' scale(1)',opacity:1,offset:.20},
   {transform:shift(sign*56,dy),opacity:1,offset:.39},
   {transform:shift(dest.x-mid.x,dest.y-mid.y),opacity:0}
  ],step-separate,delay+separate,'linear');
 }
}
function timeline(records:RecordEvent[],old:Layout,next:Layout,start:Point,delay:number){
 const rows=records.filter(r=>complete(r)||r.type==='reaction'||r.type==='spontaneous'||r.oxHalf||r.redHalf);
 const positions=new Map<string,Point>();
 // A summary alone confirms a reaction, but cannot supply identities or the step count.
 if(!rows.length&&records.some(r=>r.type==='chain'))flash(pool(),0,delay,'summary',batch);
 for(const [i,row] of rows.slice(0,limit).entries()){
  const time=delay+i*(step+gap);
  if(complete(row))reaction(row,old,next,start,i,time,positions);
  else flash(pool(),i,time,'summary',batch);
 }
 if(rows.length>limit){
  const air=rows.slice(limit).some(r=>r.type==='air-oxidation');
  flash(pool(),limit,delay+limit*(step+gap),air?'batch air-oxidation':'batch',batch);
 }
 return rows.length>0;
}
export function reactionEffects(records:RecordEvent[],old:Layout,next:Layout,origin?:DOMRect,sweeping=false){
 if(!enabled())return;
 const play=records.find(r=>r.type==='play'),utility=records.find(r=>r.type==='utility'&&r.playedCard&&(!r.bomb||r.bomb.kind==='clear'))?.playedCard;
 const start=origin?center(origin):pool();
 const end=play?(at(next,play.playedCard)??pool()):start;
 const reacting=timeline(records,old,next,end,play&&!lite()?110:0);
 if(lite())return;
 if(play){
  const target=shift(end.x-start.x,end.y-start.y);
  fly(effect('play-ghost',start,pretty(play.playedCard)),[
   {transform:'scale(1)',opacity:1},{transform:target,opacity:1,offset:.85},{transform:target+' scale(.88)',opacity:0}
  ],reacting?110:300,0,'cubic-bezier(.215,.61,.355,1)');
 }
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
  glow(pool(),'burst',0);
  animate(document.querySelector('.solution-panel'),[{boxShadow:'inset 0 0 70px #df453680'},{boxShadow:'none'}],850);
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
