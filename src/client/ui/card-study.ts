import {REVERSIBLE_FORMS,SPECIAL_REACTIONS} from '../../shared/chem-data.ts';
import {HALF_REACTIONS,REDOX_REACTIONS,SPONTANEOUS_REACTIONS,directedHalf} from '../../shared/half-reactions.ts';
import {stableForm,type TableView} from '../../shared/engine.ts';
import {halfText} from '../../shared/records.ts';
import type {Card,Environment} from '../../shared/types.ts';

export function studyFor(card:Card,env:Environment){
 const formula=card.species.formula;
 const [stable]=stableForm({env},formula);
 const relevant=new Set([stable]);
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
 if(SPECIAL_REACTIONS[formula])box.append(el('p','先单向水解为 '+SPECIAL_REACTIONS[formula][0]+'，切换环境不会脱水还原。'));
 const pair=Object.entries(REVERSIBLE_FORMS).find(([acid,[base]])=>stable===acid||stable===base);
 if(pair){
  const [acid,[base,ratio]]=pair;
  const note=ratio===1?'等量转换':ratio===.5?'极碱余 0.01 mol 待配对，切酸归还':'极酸余 0.01 mol 铬酸根留在溶液';
  box.append(el('p','可逆形态 · 极酸 '+(ratio===.5?'2 ':'')+acid+' ⇄ 极碱 '+(ratio===2?'2 ':'')+base+' · '+note));
 }
 const spontaneous=SPONTANEOUS_REACTIONS.find(r=>r.environment===s.env.ph&&r.reductant===stable);
 if(spontaneous)box.append(el('p','环境自发 · '+spontaneous.totalEquation+'　ΔE° +'+spontaneous.deltaE.toFixed(2)+' V。主动连锁优先，析氢不奖励、不塞牌。'));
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
 const partner=(r:typeof reactions[number])=>r.oxidant===stable?r.reductant:r.oxidant;
 reactions.sort((a,b)=>Number(inPool.has(partner(b)))-Number(inPool.has(partner(a)))||b.deltaE-a.deltaE);
 for(const r of reactions){
  const other=partner(r),item=el('article','');
  item.dataset.reaction=r.id;
  item.append(el('strong',(inPool.has(other)?'场上 · ':'')+other+'　ΔE = +'+r.deltaE.toFixed(2)+' V'),el('p',r.totalEquation));
  box.append(item);
 }
}
