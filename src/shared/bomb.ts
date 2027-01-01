import {atomCounts} from './formula.ts';
import type {Card,GameState,Species,BombEvent,WangZhaAction} from './types.ts';
import {round2,SPECIES_DB,TEMPLATE_WHITELIST,TEMPLATE_COUNTS} from './chem-data.ts';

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

const allowed=(s:Species)=>!!TEMPLATE_WHITELIST[s.template]?.includes(s.formula);
const central=(s:Species)=>Object.keys(s.oxidationStates).find(e=>e!=='H'&&e!=='O')??'O';
const pool=Object.values(SPECIES_DB).filter(allowed);
type Direction='min'|'max';
// Validate a formal half-reaction in integer 0.01 mol units. Only solvent,
// the background ion and electrons may compensate the hand transformation.
function convert(card:Card,to:Species,base:boolean){
 const from=card.species,element=central(from);
 const a=atomCounts(from.formula),b=atomCounts(to.formula);
 const before=Math.round(card.mol*100),atoms=before*a[element],after=atoms/b[element];
 if(!Number.isInteger(after)||after<=0)return null;
 const balance=(e:string)=>(a[e]||0)*before-(b[e]||0)*after;
 const oxygen=balance('O'),hydrogen=balance('H');
 const ion=base?hydrogen-2*oxygen:2*oxygen-hydrogen;
 const water=-oxygen-(base?ion:0);
 const electrons=atoms*(from.oxidationStates[element]-to.oxidationStates[element]);
 const charge=before*from.charge-after*to.charge+ion*(base?-1:1)-electrons;
 if(Math.abs(charge)>1e-7||hydrogen+2*water+ion||oxygen+water+(base?ion:0))return null;
 for(const e of new Set([...Object.keys(a),...Object.keys(b)]))if(e!=='H'&&e!=='O'&&balance(e))return null;
 return {card,to,mol:round2(after/100)};
}
function proposal(c:Card,d:Direction,base:boolean){
 const s=c.species;
 if(!allowed(s))return null;
 const e=central(s),candidates=pool.filter(x=>central(x)===e);
 const val=Math[d](...candidates.map(x=>x.oxidationStates[e]));
 if(val===s.oxidationStates[e])return null;
 for(const target of candidates)if(target.oxidationStates[e]===val){
  const next=convert(c,target,base);
  if(next)return next;
 }
 return null;
}
const sample=<T>(values:T[])=>values[Math.floor(Math.random()*values.length)];
// Select distinct original formulas, without bias towards larger stacks.
// Prefer pairs for which both changes can really be made.
type ValenceEvent=Extract<BombEvent,{kind:'valence'}>;
export function changeValences(s:GameState,target:number):ValenceEvent[]{
 const hand=s.hands[target].filter(c=>c.templateType!=='UTILITY');
 const choices=(d:Direction)=>{
  const byFormula=new Map<string,ReturnType<typeof proposal>>();
  for(const card of hand){
   const value=proposal(card,d,s.env.ph==='base');
   if(value&&!byFormula.has(card.species.formula))byFormula.set(card.species.formula,value);
  }
  return [...byFormula.values()];
 };
 const high=choices('max'),low=choices('min');
 const distinct=(a:{card:Card},b:{card:Card})=>a.card.species.formula!==b.card.species.formula;
 const paired=high.filter(a=>low.some(b=>distinct(a,b)));
 const up=sample(paired.length?paired:high);
 const down=sample(low.filter(b=>!up||distinct(up,b)));
 return (['max','min'] as const).map((direction,i):ValenceEvent=>{
  const task=i?down:up;
  if(!task)return {kind:'valence',target,direction,reason:'无不同且满足白名单、守恒和精度要求的可变价物种'};
  const {card,to,mol}=task;
  const before=card.mol,from=card.species.formula;
  card.species={...to,oxidationStates:{...to.oxidationStates}};
  card.templateName=to.template;
  card.templateType=TEMPLATE_COUNTS.element[to.template]?'ELEMENT':'COMPOUND';
  card.mol=mol;
  return {kind:'valence',target,direction,from,to:to.formula,before,after:mol};
 });
}
