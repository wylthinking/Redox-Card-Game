import {HALF_REACTIONS,directedHalf} from './chem-data.js';
import {availableActions,type TableView,type TableAction} from './engine.js';
import type {LogRecord} from './types.js';
import {actorName,amounts,environmentName,exportCSV,halfText} from './records.js';

const el=(id:string)=>document.getElementById(id);
function node<K extends keyof HTMLElementTagNameMap>(tag:K,text=''){
 const item=document.createElement(tag);item.textContent=text;return item;
}
function draggable(panel:HTMLElement){
 const bar=panel.querySelector('header');
 function place(x:number,y:number){
  panel.style.right='auto';
  panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,x))+'px';
  panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight,y))+'px';
 }
 const fit=()=>{if(!panel.hidden)place(panel.offsetLeft,panel.offsetTop)};
 let dx=0,dy=0;
 bar.onpointerdown=e=>{
  if(e.button!==0||(e.target as Element).closest('button'))return;
  dx=e.clientX-panel.offsetLeft;dy=e.clientY-panel.offsetTop;
  bar.setPointerCapture(e.pointerId);
 };
 bar.onpointermove=e=>{if(bar.hasPointerCapture(e.pointerId))place(e.clientX-dx,e.clientY-dy)};
 panel.onpointerdown=()=>{
  document.querySelectorAll('.lab-window').forEach(p=>p.classList.toggle('front',p===panel));
 };
 const fold=bar.querySelector<HTMLButtonElement>('[data-fold]');
 fold.onclick=()=>{fold.textContent=panel.classList.toggle('folded')?'+':'−';fit()};
 bar.querySelector<HTMLButtonElement>('[data-dismiss]').onclick=()=>{panel.hidden=true};
 window.addEventListener('resize',fit);
 new ResizeObserver(fit).observe(panel);
 return ()=>{
  panel.hidden=false;panel.classList.remove('folded');fold.textContent='−';
  document.querySelectorAll('.lab-window').forEach(p=>p.classList.toggle('front',p===panel));fit();
 };
}
export function detailRow(r:LogRecord,name:(i:number)=>string){
 const box=node('article');
 box.append(node('small','第 '+r.turn+' 回合 · '+r.time+' · '+environmentName(r.env)),
  node('strong',[actorName(r,name),r.playedCard,r.playedMol!=null?r.playedMol.toFixed(2)+' mol':''].filter(Boolean).join(' · ')));
 if(r.oxHalf&&r.redHalf){
  box.append(node('p','氧化　'+halfText(r.oxHalf)),node('p','还原　'+halfText(r.redHalf)),
   node('b','总式　'+r.totalEquation),
   node('p','ΔE° '+r.deltaE+' V · '+Number(r.groups.toPrecision(6))+' 组 · '+r.electronTransfer.toFixed(2)+' mol e⁻'),
   node('p','消耗　'+amounts(r.consumed)+' mol'),node('p','生成　'+amounts(r.produced)+' mol'));
 }else box.append(node('p',r.text));
 if(r.burst||r.passive)box.append(node('small',(r.burst?'爆仓':'被动')+' · 无奖励'));
 return box;
}
export function initPanels(get:()=>TableView,name:(i:number)=>string,execute:(a:TableAction)=>void){
 const learn=el('learn-panel'),records=el('record-panel'),actions=el('actions'),info=el('half-info');
 const showLearn=draggable(learn),showRecords=draggable(records);
 const element=el('element-filter') as HTMLSelectElement;
 const oxidant=el('ox-filter') as HTMLInputElement,reductant=el('red-filter') as HTMLInputElement;
 for(const e of [...new Set(HALF_REACTIONS.map(h=>h.element))].sort())element.add(new Option(e,e));
 function renderInfo(){
  const s=get();if(!s)return;
  const all=HALF_REACTIONS.filter(h=>h.environment===s.env.ph);
  const matches=(str:string,input:HTMLInputElement)=>str.toLowerCase().includes(input.value.trim().toLowerCase());
  const halves=all.filter(h=>(!element.value||h.element===element.value)&&matches(h.from,oxidant)&&matches(h.to,reductant));
  el('half-count').textContent=environmentName(s.env)+' · '+halves.length+' / '+all.length+' 条 · E° 为还原电势';
  el('half-list').replaceChildren(...halves.map(h=>{
   const item=node('article');item.append(node('strong',h.element+' · '+h.from+' / '+h.to),node('p',halfText(directedHalf(h))));
   return item;
  }));
 }
 for(const input of [element,oxidant,reductant])input.oninput=renderInfo;
 function renderActions(){
  const s=get(),viewer='seat' in s?s.seat:s.currentPlayer;
  const list=availableActions(s,viewer);
  actions.replaceChildren();
  if(!list.length){actions.textContent=s.winner!==null?'本局已结束':'等待当前玩家行动';return}
  const hand=s.hands[viewer];
  let row:HTMLElement,last:number;
  for(const a of list){
   if(!row||a.index!==last){
    row=node('article');actions.append(row);last=a.index;
    if(a.index!=null&&Array.isArray(hand)){
     const c=hand[a.index];
     row.append(node('strong','#'+(a.index+1)+'　'+c.species.formula+(a.type==='card'?' · '+c.mol.toFixed(2)+' mol':'')));
    }
   }
   const btn=node('button',a.label);
   btn.disabled=!!a.reason;
   if(a.reason){btn.title=a.reason;btn.append(node('small',a.reason))}
   btn.onclick=()=>execute(a);
   row.append(btn);
  }
 }
 function refresh(){
  const s=get();if(!s)return;
  if(!learn.hidden)info.hidden?renderActions():renderInfo();
  if(!records.hidden){
   (el('export-records') as HTMLButtonElement).disabled=s.winner===null;
   el('records').replaceChildren(...s.logs.map(r=>detailRow(r,name)));
  }
 }
 function tab(showInfo:boolean){
  actions.hidden=showInfo;info.hidden=!showInfo;
  el('actions-tab').setAttribute('aria-pressed',String(!showInfo));
  el('info-tab').setAttribute('aria-pressed',String(showInfo));refresh();
 }
 el('actions-tab').onclick=()=>tab(false);el('info-tab').onclick=()=>tab(true);
 el('learn-btn').onclick=()=>{showLearn();refresh()};
 el('record-btn').onclick=()=>{showRecords();refresh()};
 el('export-final').onclick=el('export-records').onclick=()=>{
  const s=get();if(s&&s.winner!==null)exportCSV(s.logs,name);
 };
 return {refresh,openActions(){showLearn();tab(false)},reset(){
  learn.hidden=records.hidden=true;
  element.value=oxidant.value=reductant.value='';
  actions.hidden=false;info.hidden=true;
  el('actions-tab').setAttribute('aria-pressed','true');el('info-tab').setAttribute('aria-pressed','false');
  actions.replaceChildren();el('records').replaceChildren();
 }};
}
