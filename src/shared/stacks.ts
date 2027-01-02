import type {Card} from './types.ts';
import {round2} from './chem-data.ts';

// One playable stack, backed by the original cards for dealing and recycling.
export interface HandGroup{
 entries:{card:Card;index:number}[];
 mol:number;
}
export function stacks(hand:Card[]){
 const groups=new Map<string,HandGroup>();
 hand.forEach((card,index)=>{
  const {formula,state,charge}=card.species;
  const key=card.templateType==='UTILITY'?card.id:[formula,state,charge].join('|');
  let group=groups.get(key);
  if(!group){group={entries:[],mol:0};groups.set(key,group)}
  group.entries.push({card,index});
  group.mol=round2(group.mol+card.mol);
 });
 return [...groups.values()];
}
export function stackOf(hand:Card[],id:string){
 return stacks(hand).find(g=>g.entries.some(e=>e.card.id===id));
}
export function asCard(group:HandGroup){
 return {...group.entries[0].card,mol:group.mol};
}
