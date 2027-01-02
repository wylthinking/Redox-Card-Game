import {playTableWave,cancelTableWave} from './wave.ts';
import type {TableView} from '../../shared/engine.ts';
import type {Card} from '../../shared/types.ts';
import {pretty} from '../hand-view.ts';
import {compact,lite,enabled,center,effect,fly,pulse,animate,shift,guard,skip,cancelReactions} from './motion.ts';
import {reactionEffects} from './reaction-fx.ts';

export function measureTable(){
 const hand=new Map<string,HTMLElement>(),zones=new Map<string,HTMLElement>();
 for(const card of document.querySelectorAll<HTMLElement>('#hand .card')){
  for(const id of card.dataset.ids.split(' '))hand.set(id,card);
 }
 for(const node of document.querySelectorAll<HTMLElement>('.arena .species-pill')){node.dataset.zone=node.parentElement.id;zones.set(node.dataset.formula,node)}
 const rects=new Map<HTMLElement,DOMRect>();
 for(const el of [...hand.values(),...zones.values(),...document.querySelectorAll<HTMLElement>('#seats .seat')]){
  if(!rects.has(el))rects.set(el,el.getBoundingClientRect());
 }
 const seats=Array.from(document.querySelectorAll<HTMLElement>('#seats .seat'),el=>rects.get(el));
 const zoneBounds=new Map<string,DOMRect>();
 for(const el of document.querySelectorAll<HTMLElement>('#solution-cards,.zone-cards'))zoneBounds.set(el.id,el.getBoundingClientRect());
 return {hand,zones,seats,rects,zoneBounds};
}
export type Layout=ReturnType<typeof measureTable>;
function showDeck(duration:number,delay=0){
 const pile=effect('draw-pile',{x:innerWidth/2,y:innerHeight/2},'⇄');
 fly(pile,[{opacity:0,scale:.7},{opacity:1,scale:1,offset:.12},{opacity:1,offset:.75},{opacity:0,scale:.85}],duration,delay);
}
function deal(target:DOMRect,delay:number,opening:boolean,count:number,card?:Card){
 if(!target)return;
 const from={x:innerWidth/2,y:innerHeight/2},to=center(target);
 const ghost=effect('deal '+(opening?'opening':card?'own':'other'),from);
 const dx=to.x-from.x,dy=to.y-from.y;
 ghost.style.setProperty('--dx',dx+'px');ghost.style.setProperty('--dy',dy+'px');
 const flip=document.createElement('span'),back=document.createElement('b');
 flip.className='flip';back.textContent=count>1?'×'+count:'⇄';
 flip.append(back);ghost.append(flip);
 const duration=opening?1800:740;
 if(card){
  const front=document.createElement('strong');front.textContent=pretty(card.species.formula)+(count>1?' ×'+count:'');flip.append(front);
  flip.style.transform='rotateY(180deg)';
  animate(flip,[{transform:'rotateY(0)'},{transform:'rotateY(180deg)'}],230,delay+310,'ease-in-out');
 }
 const end='translate3d(var(--dx),var(--dy),0) '+(card?'scale('+target.width/68+','+target.height/90+')':'scale(.5)');
 fly(ghost,[
  {transform:'scale(.42) rotate(-12deg)',opacity:0},
  {transform:'scale(.96) rotate(-6deg)',opacity:1,offset:.16},
  {transform:shift(dx*.6,dy*.6-34)+' rotate(5deg) scale(1.05)',opacity:1,offset:.64},
  {transform:end,opacity:1,offset:.92},{transform:end,opacity:0}
 ],duration,delay,opening?'cubic-bezier(.18,.82,.22,1)':'ease-in-out');
}
function draw(before:TableView,after:TableView,old:Layout,next:Layout,wait=0){
 let serial=0;
 const shifted=new Set<HTMLElement>();
 if(!lite())for(const [id,node] of next.hand){
  const last=old.rects.get(old.hand.get(id)),dest=next.rects.get(node);
  if(!last||shifted.has(node))continue;
  shifted.add(node);
  if(last.x!==dest.x||last.y!==dest.y)
   animate(node,[{translate:(last.x-dest.x)+'px '+(last.y-dest.y)+'px'},{translate:'0px 0px'}],260,0,'ease-in-out');
 }
 after.hands.forEach((hand,i)=>{
  const prior=before.hands[i];
  const ids=new Set(Array.isArray(prior)?prior.map(c=>c.id):[]);
  const added=Array.isArray(hand)?hand.filter(c=>!ids.has(c.id)):[];
  const count=Array.isArray(hand)?added.length:('drawCounts' in after?after.drawCounts[i]:0);
  if(!count)return;
  if(!serial)showDeck(440,wait);
  const samples=count>4||after.hands.length>=8||lite()||compact.matches?1:count;
  for(let n=0;n<samples;n++){
   const node=next.hand.get(added[n]?.id);
   const target=next.rects.get(node)??next.seats[i];
   const delay=wait+55*(serial++%5);
   deal(target,delay,false,samples===1?count:1,node?added[n]:undefined);
   if(node){
    if(!old.hand.has(added[n].id)&&!shifted.has(node))animate(node,[{opacity:.42},{opacity:1}],160,delay+550);
    pulse(node,delay+680);
   }
  }
 });
}
let previous:TableView;
export function resetTableFx(){previous=null;skip()}
export function beforePaint(s:TableView,restore:boolean){
 let old:Layout;
 const before=previous;previous=s;
 // Drop stale effects on restore, backgrounding or static mode.
 if(restore||!enabled()){skip();return ()=>{}}
 if(before===s)return ()=>{};
 cancelReactions();cancelTableWave();
 if(before)guard(()=>old=measureTable());
 return ()=>guard(()=>{
  // Reveal the first newly drawn slot inside a scrollable hand, without
  // scrolling the page or changing focus. Hidden hands have no matching IDs.
  if(before&&old){
   const hand=document.getElementById('hand');
   const fresh=Array.from(hand.querySelectorAll<HTMLElement>('.card')).find(el=>
    el.dataset.ids.split(' ').some(id=>!old.hand.has(id)));
   if(fresh){
    const viewport=hand.getBoundingClientRect(),card=fresh.getBoundingClientRect();
    if(card.bottom>viewport.bottom)hand.scrollTop+=card.bottom-viewport.bottom+8;
    if(card.top<viewport.top)hand.scrollTop-=viewport.top-card.top+8;
   }
  }
  const next=measureTable();
  if(!before){
   showDeck(850);
   s.hands.forEach((h:Card[]|{count:number},i)=>{
    const count=Array.isArray(h)?h.length:h.count;
    const samples=s.hands.length>5||count>7||lite()||compact.matches?1:count;
    for(let n=0;n<samples;n++)deal(next.seats[i],(n+i)*50,true,n===0?count-samples+1:1);
   });
   return;
  }
  if(!old)return;
  const records=s.logs.slice(0,Math.max(0,s.logs.length-before.logs.length)).reverse();
  const player=before.currentPlayer;
  const held=before.hands[player],now=s.hands[player];
  const source=Array.isArray(held)&&Array.isArray(now)?held.find(c=>!now.some(x=>x.id===c.id&&x.mol===c.mol)):null;
  const origin=old.rects.get(old.hand.get(source?.id))??old.seats[player];
  const bomb=records.some(r=>r.bomb?.kind==='clear');
  const phChanged=before.env.ph!==s.env.ph;
  if(!lite()&&(bomb||phChanged))playTableWave(bomb?'bomb':s.env.ph,old);
  draw(before,s,old,next,bomb&&!lite()?440:0);
  if(!bomb)reactionEffects(records,old,next,origin,phChanged);
 });
}
