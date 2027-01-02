import type {Card,GameState,PublicState} from '../shared/types.ts';
import {round2} from '../shared/chem-data.ts';
export function pretty(formula:string){
 const subs:Record<string,string>={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉'};
 const sups:Record<string,string>={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'};
 const raw=String(formula);
 let base=raw, magnitude='', sign='';
 const caretCharge=raw.match(/\^(\d*)([+-])$/);
 const elementIon=raw.match(/^([A-Z][a-z]?)(\d+)([+-])$/);
 const signOnly=raw.match(/([+-])$/);
 if(caretCharge){base=raw.slice(0,-caretCharge[0].length);magnitude=caretCharge[1];sign=caretCharge[2]}
 else if(elementIon){base=elementIon[1];magnitude=elementIon[2];sign=elementIon[3]}
 else if(signOnly){base=raw.slice(0,-1);sign=signOnly[1]}
 const charge=sign?`${magnitude&&magnitude!=='1'?magnitude.split('').map(n=>sups[n]).join(''):''}${sign==='+'?'⁺':'⁻'}`:'';
 return base.replace(/\^/g,'').replace(/\d/g,n=>subs[n]||n)+charge;
}

export interface HandGroup{
 entries:{card:Card;index:number}[];
 mol:number;remaining?:number;
}
export function handGroups(state:Pick<GameState,'hands'|'uraniumEffects'>|Pick<PublicState,'hands'|'ownUranium'>,seat:number){
 const cards=state.hands[seat];
 if(!Array.isArray(cards))return [];
 const effects='ownUranium' in state?state.ownUranium:state.uraniumEffects;
 const groups=new Map<string,HandGroup>();
 cards.forEach((card,index)=>{
  const {formula,state:phase,charge}=card.species;
  const remaining=effects.find(e=>e.cardId===card.id)?.remaining;
  const key=remaining||card.templateType==='UTILITY'?card.id:[formula,phase,charge].join('|');
  let group=groups.get(key);
  if(!group){group={entries:[],mol:0,remaining};groups.set(key,group)}
  group.entries.push({card,index});group.mol=round2(group.mol+card.mol);
 });
 return [...groups.values()];
}
const entities:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export function escapeHtml(value:string){
 return value.replace(/[&<>"']/g,ch=>entities[ch]);
}
const phases={aqueous:'水溶液',gas:'气体',solid:'固体',liquid:'液体'};
const tone=(c:Card)=>c.species.charge>0?'cation':c.species.charge<0?'anion':c.species.state;
export function cardMarkup(g:HandGroup){
 const {entries,remaining,mol}=g,{card:c,index}=entries[0],n=entries.length;
 const utility=c.templateType==='UTILITY',symbol=pretty(c.species.formula);
 return `<button type="button" class="card ${utility?'utility-card':tone(c)} ${n>1?'stack':''} ${remaining?'radioactive':''}"
 style="--stack-growth:${n>1?Math.min(18,Math.round(6*Math.log2(1+mol))):0}px" data-index="${index}" data-ids="${escapeHtml(entries.map(e=>e.card.id).join(' '))}" data-count="${n}" data-mol="${mol}">
 <span class="card-top">${remaining?'铀 · '+Number(remaining):utility?'✦':c.species.charge>0?'⊕':c.species.charge<0?'⊖':'◇'}${n>1?'<b>×'+n+'</b>':''}</span>
 <span class="card-symbol" style="--chars:${Math.max(4,symbol.length)}">${escapeHtml(symbol)}</span>
 <span class="card-name">${utility?'功能牌':phases[c.species.state]}</span>
 <span class="card-bottom"><b>${utility?'整张使用':mol.toFixed(2)+' mol'}</b></span></button>`;
}
export function zoneMarkup(c:Card){
 const symbol=pretty(c.species.formula);
 return `<div class="species-pill ${tone(c)}" data-formula="${escapeHtml(c.species.formula)}" data-mol="${c.mol}"
 style="--size:${52+29*Math.sqrt(c.mol)}px;--chars:${Math.max(4,symbol.length)}"><strong>${escapeHtml(symbol)}</strong><span>${c.mol.toFixed(2)} mol</span></div>`;
}
