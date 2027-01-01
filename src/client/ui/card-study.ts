import {HALF_REACTIONS,REDOX_REACTIONS,directedHalf} from '../../shared/half-reactions.ts';
import {stableForm,type TableView} from '../../shared/engine.ts';
import {halfText} from '../../shared/records.ts';
import type {Card,Environment} from '../../shared/types.ts';

export function studyFor(card:Card,env:Environment){
 const formula=card.species.formula;
 const [stable]=stableForm({env},formula);
 const relevant=new Set([formula,stable]);
 const halves=HALF_REACTIONS.filter(h=>h.environment===env.ph&&(relevant.has(h.from)||relevant.has(h.to)))
  .map(h=>directedHalf(h,!relevant.has(h.from)));
 const reactions=REDOX_REACTIONS.filter(r=>r.environment===env.ph&&r.deltaE>0&&
  (relevant.has(r.oxidant)||relevant.has(r.reductant)));
 return {formula,stable,halves,reactions};
}
export function renderStudy(box:HTMLElement,card:Card,s:TableView){
 const {formula,stable,halves,reactions}=studyFor(card,s.env);
 const inPool=new Set([...s.solution,...s.solids,...s.gases].map(c=>c.species.formula));
 const el=(tag:string,text:string)=>{const n=document.createElement(tag);n.textContent=text;return n};
 const label=s.env.ph==='acid'?'极酸 · pH 0':'极碱 · pH 14';
 box.replaceChildren(el('strong',label+'　'+formula+(formula===stable?'':' → '+stable)));
 if(!halves.length){box.append(el('p','当前环境无可用半反应/反应'));return}
 box.append(el('p','半反应 '+halves.length+' 条 · E° 为标准还原电势。环境系数正为消耗，负为生成。'));
 for(const h of halves){
  const item=el('article','');
  item.dataset.half=h.id;
  item.append(el('strong',h.coefficients['e-']>0?'作氧化剂 · 还原':'作还原剂 · 氧化'),
   el('p',halfText(h)),el('small',['H+','OH-','H2O'].map(f=>f+' '+(h.coefficients[f]||0)).join('　')));
  box.append(item);
 }
 box.append(el('h3',reactions.length?'可组合反应 · '+reactions.length+' 条':'当前环境无可用反应'));
 const partner=(r:typeof reactions[number])=>[formula,stable].includes(r.oxidant)?r.reductant:r.oxidant;
 reactions.sort((a,b)=>Number(inPool.has(partner(b)))-Number(inPool.has(partner(a)))||b.deltaE-a.deltaE);
 for(const r of reactions){
  const other=partner(r),item=el('article','');
  item.dataset.reaction=r.id;
  item.append(el('strong',(inPool.has(other)?'场上 · ':'')+other+'　ΔE = +'+r.deltaE.toFixed(2)+' V'),el('p',r.totalEquation));
  box.append(item);
 }
}
