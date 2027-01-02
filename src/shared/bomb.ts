import {atomCounts} from './formula.ts';
import type {Card,GameState,Species,BombEvent,WangZhaAction} from './types.ts';
import {ELEMENT_ORDER,URANIUM_SPECIES,round2,SPECIES_DB,TEMPLATE_WHITELIST,TEMPLATE_COUNTS} from './chem-data.ts';

export const BOMB_COST=2;
function component(c:Card,formula:string){
 return c?.templateType==='UTILITY'&&c.species.formula===formula&&c.mol===1;
}
export function bombPair(hand:Card[]){
 const sodium=hand.find(c=>component(c,'加钠')),fluorine=hand.find(c=>component(c,'通氟'));
 return sodium&&fluorine?{sodiumId:sodium.id,fluorineId:fluorine.id}:null;
}
export function consumePair(s:GameState,player:number,pair:Exclude<WangZhaAction,{type:'accept-draw'}>){
 const hand=s.hands[player];
 const indices=[pair.sodiumId,pair.fluorineId].map(id=>hand.findIndex(c=>c.id===id));
 if(!component(hand[indices[0]],'加钠')||!component(hand[indices[1]],'通氟'))throw Error('王炸需要本人各一张完整加钠、通氟');
 for(const i of indices.sort((a,b)=>b-a)){
  const [c]=hand.splice(i,1);
  s.discard.push({id:c.id,templateName:c.species.formula,templateType:'UTILITY'});
 }
}
export function canBlock(kind:string,source:number,target:number,hand:Card[]){
 return source!==target&&['蒸馏','洗气','过滤','通氟','加钠'].includes(kind)&&!!bombPair(hand);
}

type Direction='up'|'down';
type AtomEvent=Extract<BombEvent,{kind:'atom'}>;
const allowed=(s:Species)=>s?.template?TEMPLATE_WHITELIST[s.template]?.includes(s.formula):
 !!s&&Object.values(URANIUM_SPECIES).includes(s.formula);

// A game transmutation replaces one designated atom per formula unit. Only
// H/O, background ions and electrons may compensate the remaining difference.
// E.g. Na → O2 needs one more O from water. Cr2O7 → MnO4 leaves an unmatched Cr.
function balancedAfterShift(from:Species,to:Species,element:string,next:string,base:boolean){
 const atoms=atomCounts(from.formula),product=atomCounts(to.formula);
 if(!atoms[element]||!product[next])return false;
 atoms[element]--;atoms[next]=(atoms[next]||0)+1;
 const balance=(e:string)=>(atoms[e]||0)-(product[e]||0);
 for(const e of new Set([...Object.keys(atoms),...Object.keys(product)])){
  if(e!=='H'&&e!=='O'&&balance(e))return false;
 }
 const o=balance('O'),h=balance('H');
 const ion=base?h-2*o:2*o-h,water=-o-(base?ion:0);
 const electrons=from.charge-to.charge+ion*(base?-1:1);
 return Number.isInteger(electrons)&&h+ion+2*water===0&&o+(base?ion:0)+water===0&&
  from.charge-to.charge+ion*(base?-1:1)-electrons===0;
}
export function atomShift(card:Card,direction:Direction,base=false){
 if(!card||card.templateType==='UTILITY'||!allowed(card.species)||
    card.mol<=0||!Number.isFinite(card.mol)||round2(card.mol)!==card.mol)return null;
 const from=card.species,keys=Object.keys(from.oxidationStates);
 const element=keys.find(e=>e!=='O'&&e!=='H')??(keys.includes('O')?'O':'H');
 const index=ELEMENT_ORDER.indexOf(element);
 if(index<0)return null;
 const next=ELEMENT_ORDER[index+(direction==='up'?1:-1)];
 const to=SPECIES_DB[URANIUM_SPECIES[next]];
 if(!to||!allowed(to)||!balancedAfterShift(from,to,element,next,base))return null;
 return {card,element,next,to};
}
export function applyAtomShift({card,to}:NonNullable<ReturnType<typeof atomShift>>){
 card.species={...to,oxidationStates:{...to.oxidationStates}};
 // Some uranium-only forms have no draw template. Preserve the recyclable
 // backing template for these, never insert a non-drawable key in the deck.
 if(to.template){
  card.templateName=to.template;
  card.templateType=TEMPLATE_COUNTS.element[to.template]?'ELEMENT':'COMPOUND';
 }
}
const sample=<T>(values:T[])=>values[Math.floor(Math.random()*values.length)];
export function changeAtoms(s:GameState,target:number):AtomEvent[]{
 const choices=(direction:Direction)=>{
  const byFormula=new Map<string,NonNullable<ReturnType<typeof atomShift>>>();
  for(const card of s.hands[target]){
   const value=atomShift(card,direction,s.env.ph==='base');
   if(value&&!byFormula.has(card.species.formula))byFormula.set(card.species.formula,value);
  }
  return [...byFormula.values()];
 };
 const high=choices('up'),low=choices('down');
 const distinct=(a:{card:Card},b:{card:Card})=>a.card.species.formula!==b.card.species.formula;
 const paired=high.filter(a=>low.some(b=>distinct(a,b)));
 const up=sample(paired.length?paired:high);
 const down=sample(low.filter(b=>!up||distinct(up,b)));
 return (['up','down'] as const).map((direction,i):AtomEvent=>{
  const task=i?down:up;
  if(!task)return {kind:'atom',target,direction,reason:'无不同且符合升降顺序、开放形态、配平与精度要求的物种'};
  const {card,to}=task,from=card.species.formula;
  applyAtomShift(task);
  return {kind:'atom',target,direction,from,to:to.formula,before:card.mol,after:card.mol};
 });
}
