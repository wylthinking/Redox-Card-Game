import {utilityHelp} from './ui/card-study.ts';
import {ENVIRONMENT_FORMS} from '../shared/chem-data.ts';
import {setPanelVisible} from './ui/dialogs.ts';
import {motionLevel} from './preferences.ts';
import {exportCSV} from './records.ts';
import {HALF_REACTIONS,directedHalf,SPONTANEOUS_THRESHOLD} from '../shared/half-reactions.ts';
import {AIR_LIMIT,AIR_THRESHOLD,availableActions,type TableView,type TableAction} from '../shared/engine.ts';
import type {RecordEvent} from '../shared/types.ts';
import {actorName,amounts,environmentName,halfText} from '../shared/records.ts';

const el=(id:string)=>document.getElementById(id);
function node<K extends keyof HTMLElementTagNameMap>(tag:K,text=''){
 const item=document.createElement(tag);item.textContent=text;return item;
}
export function draggable(panel:HTMLElement){
 const bar=panel.querySelector('header');
 const key='redox.window.'+panel.id;
 const floor=()=>Math.max(8,Math.min(innerHeight-64,document.querySelector('.topbar').getBoundingClientRect().bottom+8));
 function place(x:number,y:number,snap=false){
  const top=floor();
  const hand=el('hand').getBoundingClientRect();
  const limit=hand.top>=top+210?Math.min(innerHeight,hand.top):innerHeight;
  const width=document.documentElement.clientWidth;
  panel.style.maxWidth=Math.max(1,width-16)+'px';
  panel.style.maxHeight=Math.max(48,limit-top-8)+'px';
  const right=width-panel.offsetWidth-8,bottom=limit-panel.offsetHeight-8;
  if(snap){
   if(x<=22)x=8;else if(right-x<=14)x=right;
   if(y-top<=14)y=top;else if(bottom-y<=14)y=bottom;
  }
  panel.style.right='auto';
  panel.style.left=Math.max(8,Math.min(right,x))+'px';
  panel.style.top=Math.max(top,Math.min(bottom,y))+'px';
 }
 let dx=0,dy=0,pointer=-1;
 const fit=()=>{if(!panel.hidden&&pointer<0&&panel.offsetWidth)place(panel.offsetLeft,panel.offsetTop)};
 bar.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||pointer>=0||(e.target as Element).closest('button,input,select,a'))return;
  dx=e.clientX-panel.offsetLeft;dy=e.clientY-panel.offsetTop;
  panel.classList.add('dragging');pointer=e.pointerId;
  bar.setPointerCapture(pointer);
 };
 bar.onpointermove=e=>{if(pointer===e.pointerId&&bar.hasPointerCapture(pointer))place(e.clientX-dx,e.clientY-dy)};
 function release(e:PointerEvent){
  if(e.pointerId!==pointer)return;
  pointer=-1;panel.classList.remove('dragging');
  const x=panel.offsetLeft,y=panel.offsetTop;
  place(x,y,true);
  try{localStorage.setItem(key,JSON.stringify([panel.offsetLeft,panel.offsetTop]))}catch{}
  if(typeof panel.animate==='function'&&motionLevel()==='full')
   panel.animate([{translate:(x-panel.offsetLeft)+'px '+(y-panel.offsetTop)+'px'},{translate:'0px 0px'}],{duration:140,easing:'ease-out'});
 }
 bar.onpointerup=bar.onpointercancel=bar.onlostpointercapture=release;
 panel.onpointerdown=()=>{
  document.querySelectorAll('.lab-window').forEach(p=>p.classList.toggle('front',p===panel));
 };
 const fold=bar.querySelector<HTMLButtonElement>('[data-fold]');
 fold.onclick=()=>{fold.textContent=panel.classList.toggle('folded')?'+':'−';fit()};
 bar.querySelector<HTMLButtonElement>('[data-dismiss]').onclick=()=>{setPanelVisible(panel,false)};
 window.addEventListener('resize',fit);window.addEventListener('scroll',fit,{passive:true});
 const observer=new ResizeObserver(fit);
 observer.observe(panel);observer.observe(el('hand'));observer.observe(el('seats'));
 return ()=>{
  // On a scrolled phone, leave room for the first row of selectable cards.
  const hand=el('hand').getBoundingClientRect();
  if(hand.top<innerHeight&&hand.bottom>0&&scrollY>0){
   const desired=Math.min(465,innerHeight-120);
   if(hand.top<desired)window.scrollBy(0,hand.top-desired);
  }
  setPanelVisible(panel,true);panel.classList.remove('folded');fold.textContent='−';
  try{const pos:unknown=JSON.parse(localStorage.getItem(key));if(Array.isArray(pos)&&pos.length===2&&pos.every(Number.isFinite))place(pos[0],pos[1])}catch{}
  document.querySelectorAll('.lab-window').forEach(p=>p.classList.toggle('front',p===panel));fit();
 };
}
export function detailRow(r:RecordEvent,name:(i:number)=>string){
 const box=node('article');
 box.append(node('small','第 '+r.turn+' 回合 · '+r.time+' · '+environmentName(r.env)),
  node('strong',[actorName(r,name),r.playedCard,r.playedMol!=null?r.playedMol.toFixed(2)+' mol':''].filter(Boolean).join(' · ')));
 if(r.oxHalf&&r.redHalf){
  box.append(node('p','氧化　'+halfText(r.oxHalf)),node('p','还原　'+halfText(r.redHalf)),
   node('b','总式　'+r.totalEquation),
   node('p','ΔE° '+r.deltaE+' V · '+Number(r.groups.toPrecision(6))+' 组 · '+r.electronTransfer.toFixed(2)+' mol e⁻'),
   node('p','消耗　'+amounts(r.consumed)+' mol'),node('p','生成　'+amounts(r.produced)+' mol'));
 }else box.append(node('p',r.text));
 if(r.type==='spontaneous')box.append(node('small','环境自发 · 无奖励、不塞牌'));
 if(r.type==='air-oxidation')box.append(node('small','空气缓慢氧化 · 无奖励、不塞牌'+(r.burst?' · 爆仓':'')));
 else if(r.burst||r.passive)box.append(node('small',(r.burst?'爆仓':'被动')+' · 无奖励'));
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
  const note=document.createElement('details');
  note.append(node('summary','可逆形态 · 当前'+(s.env.ph==='acid'?'极酸':'极碱')+'的转换方向'));
  for(const [from,[to,k]] of Object.entries(ENVIRONMENT_FORMS[s.env.ph])){
   note.append(node('p',(k===.5?'2 ':'')+from+' → '+(k===2?'2 ':'')+to));
  }
  note.append(node('small','形式水解单向。确认环境或主动连锁结束后，剩余单质金属可与环境自发析氢（ΔE° > '+SPONTANEOUS_THRESHOLD.toFixed(2)+' V），无奖励、不塞牌。'));
  note.append(node('small','换人时若为空气，O₂ 最多氧化合计 '+AIR_LIMIT.toFixed(2)+' mol 物种（ΔE° > '+AIR_THRESHOLD.toFixed(2)+' V），无奖励、不塞牌。稀有气体跳过。'));
  const utilities=document.createElement('details');
  utilities.append(node('summary','功能牌与王炸抵挡'));
  for(const [name,text] of Object.entries(utilityHelp))utilities.append(node('p',name+' · '+text));
  el('half-list').replaceChildren(note,utilities,...halves.map(h=>{
   const item=node('article');item.append(node('strong',h.element+' · '+h.from+' / '+h.to),node('p',halfText(directedHalf(h))));
   return item;
  }));
 }
 for(const input of [element,oxidant,reductant])input.oninput=renderInfo;
 function renderActions(){
  const s=get(),viewer='seat' in s?s.seat:(s.pendingUranium?.player??s.pendingDefense?.player??s.currentPlayer);
  const list=availableActions(s,viewer);
  actions.replaceChildren();
  if(!list.length){actions.textContent=s.winner!==null?'本局已结束':'等待当前玩家行动';return}
  const hand=s.hands[viewer];
  let row:HTMLElement,last:number;
  for(const a of list){
   if(!row||a.index!==last||a.type==='bomb'){
    row=node('article');actions.append(row);last=a.index;
    if(a.index!=null&&Array.isArray(hand)){
     const c=hand[a.index];
     row.append(node('strong','#'+(a.index+1)+'　'+c.species.formula+(a.type==='card'?' · '+c.mol.toFixed(2)+' mol':'')));
    }
   }
   const help=a.type==='block'?'王炸抵挡':a.type==='bomb'?'王炸':a.type==='utility'&&Array.isArray(hand)?hand[a.index].species.formula:'';
   if(utilityHelp[help])row.append(node('small',utilityHelp[help]));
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
  setPanelVisible(learn,false);setPanelVisible(records,false);
  element.value=oxidant.value=reductant.value='';
  actions.hidden=false;info.hidden=true;
  el('actions-tab').setAttribute('aria-pressed','true');el('info-tab').setAttribute('aria-pressed','false');
  actions.replaceChildren();el('records').replaceChildren();
 }};
}
