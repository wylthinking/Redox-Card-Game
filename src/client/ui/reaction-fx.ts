import type {Layout} from './card-fx.ts';
import type {RecordEvent} from '../../shared/types.ts';
import {pretty} from '../hand-view.ts';
import {SPECIES_DB} from '../../shared/chem-data.ts';
import {center,lite,compact,shift,animate,effect,fly,pulse,type Point} from './motion.ts';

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
function reaction(record:RecordEvent,old:Layout,next:Layout,start:Point,delay:number){
 const {oxHalf,redHalf,consumed,produced,playedCard,passive}=record;
 const first=playedCard&&consumed[playedCard]?playedCard:redHalf.from;
 const second=first===redHalf.from?oxHalf.from:redHalf.from;
 const a=first===playedCard?start:at(old,first)??pool(),b=at(old,second)??pool();
 const target={x:b.x-34,y:b.y-12};
 const offset=shift(target.x-a.x,target.y-a.y);
 const piece=effect('reagent',a,pretty(first));
 piece.title=record.totalEquation;
 fly(piece,[{transform:shift(0,0),opacity:1},{transform:offset,opacity:1,offset:280/450},
  {transform:shift(b.x-a.x,b.y-a.y)+' scale(.4)',opacity:0}],450,delay,'ease-in-out');
 fly(effect('partner',b,pretty(second)),[{transform:'scale(1)'},{transform:shift(-12,0)+' scale(.45)',opacity:0}],170,delay+280);
 const donor=first===oxHalf.from?target:b,acceptor=first===oxHalf.from?b:target;
 fly(effect('electron',donor,'e⁻'),[{transform:'scale(.7)'},{transform:shift(acceptor.x-donor.x,acceptor.y-donor.y-24),opacity:0}],170,delay+280);
 const label=effect('transfer',b,record.electronTransfer.toFixed(2)+' mol e⁻ · '+record.deltaE+' V');
 fly(label,[{opacity:0},{opacity:1,offset:.2},{translate:'0px -58px',opacity:0}],700,delay+310);
 let n=0;
 for(const [f,mol] of Object.entries(produced)){
  if(!mol||['H+','OH-','H2O'].includes(f))continue;
  const phase=SPECIES_DB[f]?.state;
  const tone=phase==='gas'?'gas':phase==='solid'?'solid':'aqueous';
  const dest=at(next,f)??center(byId(tone==='gas'?'gas-cards':tone==='solid'?'solid-cards':'solution-cards').getBoundingClientRect());
  const dx=dest.x-b.x,dy=dest.y-b.y;
  const t=delay+450+n++*70;
  glow(b,passive?'passive':tone,t);
  fly(effect('product '+tone,b,pretty(f)),[
   {transform:'scale(.45)'},{transform:shift(dx*.5,dy*.5+(tone==='solid'?58:tone==='gas'?-72:-18))+' scale(1.1)',opacity:1},
   {transform:shift(dx,dy),opacity:0}
  ],420,t+200,'ease-in-out');
  pulse(next.zones.get(f),t+590);
 }
}
export function reactionEffects(records:RecordEvent[],old:Layout,next:Layout,origin?:DOMRect,sweeping=false){
 const play=records.find(r=>r.type==='play'),utility=records.find(r=>r.type==='utility'&&r.playedCard&&(!r.bomb||r.bomb.kind==='clear'))?.playedCard;
 const start=origin?center(origin):pool();
 const chain=records.filter(r=>r.oxHalf&&r.redHalf);
 const end=play?(at(next,play.playedCard)??pool()):start;
 if(lite()){
  const burst=records.some(r=>r.type==='burst');
  if(play||utility||chain.length||burst)glow(end,burst?'burst':'',0);
  if(utility==='逆转')pulse(byId('direction-label'));
  return;
 }
 if(play){
  const target=shift(end.x-start.x,end.y-start.y);
  fly(effect('play-ghost',start,pretty(play.playedCard)),[
   {transform:'scale(1)',opacity:1},{transform:target,opacity:1,offset:.85},{transform:target+' scale(.88)',opacity:0}
  ],300,0,'cubic-bezier(.215,.61,.355,1)');
 }
 chain.slice(0,compact.matches?2:5).forEach((r,i)=>reaction(r,old,next,end,(play?300:0)+i*235));
 const burst=records.some(r=>r.type==='burst');
 const blast=utility==='通氟'||utility==='加钠';
 if(utility==='逆转'){
  animate(byId('direction-label'),[{transform:'rotate(0)'},{transform:'rotate(360deg)'}],460);
  pulse(document.querySelector('.seat.active'));
 }else if(utility==='铀'&&document.querySelector('.u-clock')){
  fly(effect('orbit',pool(),'铀 · 5 回合'),[{scale:.65,opacity:0},{scale:1,opacity:1},{scale:1.2,opacity:0}],950);
 }else if(blast||records.some(r=>r.utility&&r.consumed))scatter(old,utility);
 if(burst){
  if(!sweeping)scatter(old,'爆仓');
  glow(pool(),'burst',0);
  animate(document.querySelector('.solution-panel'),[{boxShadow:'inset 0 0 70px #df453680'},{boxShadow:'none'}],850);
  animate(byId('meter-fill'),[{width:'100%',background:'#d63f38'},{width:'0%',background:'#d63f38'}],620);
 }
 if(sweeping)return;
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
