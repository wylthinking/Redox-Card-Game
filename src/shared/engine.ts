import {stacks,stackOf,asCard,type HandGroup} from './stacks.ts';
import {isGameState} from './protocol.ts';
import {REDOX_REACTIONS,SPONTANEOUS_REACTIONS} from './half-reactions.ts';
import {bombPair,BOMB_COST,canBlock,consumePair,atomShift,applyAtomShift} from './bomb.ts';
import type {RecordEvent,PublicState,Card,Choice,Chooser,Config,EngineIntent,GameState,Species,TemplateCard,Environment,CombinedReaction} from './types.ts';
import {round2,SPECIES_DB,ENVIRONMENT_FORMS,SPECIAL_REACTIONS,MANUAL_ONLY_SPECIES,TEMPLATE_COUNTS,TEMPLATE_WHITELIST,FORMULA_TEMPLATE,UTILITY_CARDS,speciesFor,templateForFormula,ELEMENT_ORDER} from './chem-data.ts';

export const MAX_SOLUTION_MOL=15, MAX_CHAIN_REWARD=5, DECK_LIMIT=200, BASE_ACTION_POINTS=1;
const HALF_REACTION_POOL=REDOX_REACTIONS;
const MAX_CHAIN_STEPS=100;
const uid=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`;
const rand=(n:number)=>Math.floor(Math.random()*n);
export const makeCard=(formula:string,mol=1,template=templateForFormula(formula)):Card=>({id:uid(),species:{...speciesFor(formula),oxidationStates:{...speciesFor(formula).oxidationStates}},mol:round2(mol),templateType:UTILITY_CARDS.includes(formula)?'UTILITY':(TEMPLATE_COUNTS.element[template]?'ELEMENT':'COMPOUND'),templateName:template});

export function maxInitialHand(playerCount:number){
 if(!Number.isInteger(playerCount)||playerCount<2||playerCount>12)throw Error('玩家总人数须为 2–12 的整数');
 return Math.min(25,Math.floor(DECK_LIMIT/playerCount));
}
export function validateInitialDeal(players:number,cards:number,remaining=DECK_LIMIT){
 const max=maxInitialHand(players);
 if(!Number.isInteger(cards)||cards<4||cards>max)
  throw Error(`${players} 人局每人起手须为 4–${max} 张的整数`);
 if(players*cards>remaining)
  throw Error(`起手需要 ${players*cards} 张，牌库仅剩 ${remaining} 张，无法发牌`);
}
export function createGame(playerCount=4,initialHand=5,config:Partial<Config>={}):GameState{
 const total=playerCount,cards=initialHand,deck=buildDeck();
 validateInitialDeal(total,cards,deck.length);
 const aiTotal=Math.max(0,Math.min(total-1,config.aiCount??total-1));
 const state:GameState={env:{ph:config.ph==='base'?'base':'acid',atmosphere:config.atmosphere==='inert'?'inert':'air'},solution:[],solids:[],gases:[],deck,discard:[],hands:Array.from({length:total},():Card[]=>[]),players:Array.from({length:total},(_,i)=>({name:i===0?'你':i<=aiTotal?`AI ${i}`:`玩家 ${i+1}`,isAI:i>0&&i<=aiTotal})),currentPlayer:0,direction:1,actionPoints:BASE_ACTION_POINTS,burstCount:0,lastBurstPlayer:null,burstTriggered:false,winner:null,round:1,turn:1,envSwitchAvailable:true,logs:[],pendingUranium:null,settings:{playerCount:total,aiCount:aiTotal,initialHand:cards}};
 for(let p=0;p<total;p++){
  if(drawCards(state,p,cards)!==cards)throw Error('起手发牌未完成，已取消开局');
 }
 return state;
}
export function buildDeck(){const deck:TemplateCard[]=[];for(const [kind,templates] of Object.entries(TEMPLATE_COUNTS))for(const [templateName,count] of Object.entries(templates))for(let i=0;i<count;i++)deck.push({id:uid(),templateType:kind==='utility'?'UTILITY':kind==='element'?'ELEMENT':'COMPOUND',templateName});return shuffle(deck)}
function shuffle<T>(a:T[]){for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function collapse(template:TemplateCard){if(template.templateType==='UTILITY')return makeCard(template.templateName,1,template.templateName);const formulas=TEMPLATE_WHITELIST[template.templateName];return makeCard(formulas[rand(formulas.length)],1,template.templateName)}
export function drawCards(state:GameState,player:number,count=1){let drawn=0;for(let i=0;i<count;i++){if(!state.deck.length)recycleDiscard(state);if(!state.deck.length)break;state.hands[player].push(collapse(state.deck.pop()));drawn++}return drawn}
function recycleDiscard(state:GameState){state.deck=shuffle(state.discard.splice(0).map(c=>({id:uid(),templateType:c.templateType,templateName:c.templateName})));}
function log(state:GameState,type:string,text:string,extra:Partial<RecordEvent>={}){
 const player=state.currentPlayer;
 if(type==='burst'){state.burstCount++;state.lastBurstPlayer=player}
 const record:RecordEvent={type,text,round:state.round,turn:state.turn,player,
  actor:type==='passive'?'被动':state.players[player].name,
  time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),env:{...state.env},
  passive:type==='passive',utility:type==='utility',burst:type==='burst',...extra};
 state.logs.unshift(record);
 return record;
}
export function switchEnvironment(state:GameState,key:keyof Environment,value?:string){
 if(!['ph','atmosphere'].includes(key))return false;
 const env={...state.env};
 if(key==='ph')env.ph=value?(value==='base'?'base':'acid'):(env.ph==='acid'?'base':'acid');
 else env.atmosphere=value?(value==='inert'?'inert':'air'):(env.atmosphere==='air'?'inert':'air');
 return setEnvironment(state,env.ph,env.atmosphere);
}
export function setEnvironment(state:GameState,ph:Environment['ph'],atmosphere:Environment['atmosphere']){
 if(!state.envSwitchAvailable||state.pendingDefense||state.pendingUranium)return false;
 state.env.ph=ph==='base'?'base':'acid';
 state.env.atmosphere=atmosphere==='inert'?'inert':'air';
 state.envSwitchAvailable=false;
 log(state,'environment','环境已切换：'+(state.env.ph==='acid'?'极酸':'极碱')+'，'+(state.env.atmosphere==='air'?'空气':'惰性气氛')+'。');
 normalizeSpeciesForEnvironment(state);
 if(!checkOverflow(state,'环境转换'))resolveSpontaneous(state);
 return true;
}
function checkOverflow(state:GameState,source:string,extra:Partial<RecordEvent>={}){
 if(solutionMol(state)<=MAX_SOLUTION_MOL)return false;
 state.solution=[];state.burstTriggered=true;
 log(state,'burst',source+'使游离离子超过 15.00 mol，爆仓清空溶液，本次无奖励。',{...extra,reward:0});
 advanceTurn(state);
 return true;
}
export function areaFor(species:Species){return species.state==='gas'?'gases':species.state==='solid'?'solids':'solution'}
type Area=ReturnType<typeof areaFor>;
function addToArea(state:GameState,area:Area,card:Card){const existing=state[area].find(item=>item.species.formula===card.species.formula&&item.species.state===card.species.state);if(existing)existing.mol=round2(existing.mol+card.mol);else state[area].push(card)}
function mergeArea(state:GameState,area:Area){const merged:Card[]=[];for(const card of state[area]){const existing=!card.uraniumRemaining&&merged.find(item=>item.species.formula===card.species.formula&&item.species.state===card.species.state);if(existing)existing.mol=round2(existing.mol+card.mol);else merged.push(card)}state[area]=merged}
// Apply formal hydrolysis once. Only the acid/base pairs have an inverse.
export function stableForm(state:{env:Environment},formula:string):[string,number]{
 const [source,factor]=SPECIAL_REACTIONS[formula]??[formula,1];
 const conversion=ENVIRONMENT_FORMS[state.env.ph][source];
 return conversion?[conversion[0],factor*conversion[1]]:[source,factor];
}
export function pairedHundredths(mol:number,carry=0){
 const units=Math.round(mol*100)+carry;
 return {amount:Math.floor(units/2)/100,remainder:units%2};
}
export function normalizeSpeciesForEnvironment(state:GameState){
 let changed=0;
 const base=state.env.ph==='base';
 // Hydrolysis is one-way. Pool its products before pairing, including CrO3
 // and any unpaired chromate already on the table.
 const areas=['solution','gases','solids'] as const;
 for(const area of areas){
  for(let i=state[area].length-1;i>=0;i--){
   const card=state[area][i],source=card.species.formula;
   const hydrolysis=SPECIAL_REACTIONS[source];
   if(!hydrolysis&&areaFor(card.species)===area)continue;
   state[area].splice(i,1);
   if(!hydrolysis){addToArea(state,areaFor(card.species),card);continue}
   const [formula,ratio]=hydrolysis;
   const product=makeCard(formula,card.mol*ratio,card.templateName);
   addToArea(state,areaFor(product.species),product);
   log(state,'passive','水解转换：'+source+' '+card.mol.toFixed(2)+' → '+formula+' '+product.mol.toFixed(2)+' mol，无奖励。');
   changed++;
  }
 }
 for(const area of areas)mergeArea(state,area);
 if(!base&&state.oxideCarry){
  for(const source of ['Ag+','Cu+']){
   if(state.oxideCarry[source]!==1)continue;
   addToArea(state,'solution',makeCard(source,.01));
   delete state.oxideCarry[source];
   log(state,'passive','极酸形态转换：未配对的 '+source+' 0.01 mol 归入溶液，无奖励。');
   changed++;
  }
 }
 for(const area of areas){
  for(let i=state[area].length-1;i>=0;i--){
   const card=state[area][i],source=card.species.formula;
   const conversion=ENVIRONMENT_FORMS[state.env.ph][source];
   if(!conversion)continue;
   const [target,factor]=conversion;
   let amount=round2(card.mol*factor),remainder=0;
   if(factor===.5){
    ({amount,remainder}=pairedHundredths(card.mol,base?state.oxideCarry?.[source]:0));
    if(base){
     const carry=state.oxideCarry??={};
     carry[source]=remainder;
    }else if(!amount)continue; // A single visible chromate hundredth is already normalized.
   }
   const original=card.mol;
   if(!base&&remainder)card.mol=.01;
   else state[area].splice(i,1);
   if(amount)addToArea(state,areaFor(speciesFor(target)),makeCard(target,amount,card.templateName));
   const label=base?'极碱沉淀/络合形态转换':'极酸形态转换';
   log(state,'passive',label+'：'+source+' '+original.toFixed(2)+' → '+target+' '+amount.toFixed(2)+' mol'+(remainder?'（余 0.01 mol 待配对）':'')+'，无奖励。');
   changed++;
  }
 }
 return changed;
}
function ionFactor(state:Pick<GameState,'env'>,species:Species){
 const [formula,factor]=stableForm(state,species.formula);
 const s=SPECIES_DB[formula]||species;
 return s.state==='aqueous'&&s.charge!==0&&!['H2O','H+','OH-'].includes(formula)?factor:0;
}
export function solutionMol(state:Pick<GameState,'env'|'solution'>){
 // Half a dichromate per chromate pair, plus a full ion for an odd hundredth.
 let total=0,chromate=0;
 for(const c of state.solution){
  const factor=ionFactor(state,c.species);
  if(factor===.5)chromate+=Math.round(c.mol*100);
  else total+=c.mol*factor;
 }
 return round2(total+Math.ceil(chromate/2)/100);
}
function chromateCarry(state:Pick<GameState,'solution'>){
 return state.solution.reduce((sum,c)=>c.species.formula==='CrO4^2-'?sum+Math.round(c.mol*100):sum,0)%2;
}
export function projectedSolutionMol(state:Pick<GameState,'env'|'solution'>,species:Species,mol:number){
 const factor=ionFactor(state,species);
 const gain=factor===.5?Math.ceil((Math.round(mol*100)-chromateCarry(state))/2)/100:mol*factor;
 return round2(solutionMol(state)+gain);
}
type Preview={stock:number};
function addProduct(state:GameState,formula:string,mol:number,preview?:Preview){
 if(mol<=0)return;
 const card=makeCard(formula,mol);
 addToArea(state,areaFor(card.species),card);
 if(!FORMULA_TEMPLATE[formula]||MANUAL_ONLY_SPECIES.includes(formula))return;
 const count=Math.ceil(card.mol);
 if(preview){preview.stock=Math.min(DECK_LIMIT,preview.stock+count);return}
 for(let n=0;n<count;n++)state.deck.unshift({id:uid(),templateType:card.templateType,templateName:card.templateName});
 while(state.deck.length>DECK_LIMIT)state.deck.shift();
}
function consumeSpecies(state:GameState,formula:string,mol:number){let remaining=round2(mol);for(const zone of ['solution','gases','solids'] as const)for(let i=state[zone].length-1;i>=0&&remaining>0;i--){const c=state[zone][i];if(c.species.formula!==formula)continue;const taken=Math.min(c.mol,remaining);c.mol=round2(c.mol-taken);remaining=round2(remaining-taken);if(c.mol<=0)state[zone].splice(i,1)}return round2(mol-remaining)}
function boardAmounts(state:Pick<GameState,'solution'|'gases'|'solids'>){
 const available=new Map<string,number>();
 for(const c of [...state.solution,...state.gases,...state.solids]){
  const f=c.species.formula;
  available.set(f,round2((available.get(f)||0)+c.mol));
 }
 return available;
}
export function findBestReaction(state:GameState,chooser?:Chooser,passive=false):Choice|null{
 normalizeSpeciesForEnvironment(state);
 const options:Choice[]=[],available=boardAmounts(state);
 for(const r of HALF_REACTION_POOL){
  if(r.environment!==state.env.ph||(passive&&r.oxidant==='O2'))continue;
  const ox=available.get(r.oxidant),red=available.get(r.reductant);
  if(!ox||!red)continue;
  const pair=state.env.ph==='acid'?r.acidE0:r.baseE0;
  const deltaE=round2(pair.oxidant-pair.reductant);
  const groups=Math.min(ox/r.oxidantCoef,red/r.reductantCoef);
  if(deltaE>0&&round2(groups*r.oxidantCoef)>0&&round2(groups*r.reductantCoef)>0)
   options.push({reaction:r,groups,deltaE});
 }
 options.sort((a,b)=>b.deltaE-a.deltaE||a.reaction.id.localeCompare(b.reaction.id));
 if(chooser&&options.length>1&&options[0].deltaE===options[1].deltaE)return chooser(options.filter(x=>x.deltaE===options[0].deltaE));
 return options[0]||null;
}
function settleOne(state:GameState,{reaction:r,groups,deltaE,air=false}:Choice & {air?:boolean},preview?:Preview){
 // H+ is already counted as environmentMol. Solvent water is detail only.
 const background=r.oxidant===r.environmentIon||r.oxidant==='H2O';
 // Only the air phase can request more O2 than is on the board. Draw the
 // available gas first, then account for the remainder from the atmosphere.
 const fromBoard=background?0:consumeSpecies(state,r.oxidant,groups*r.oxidantCoef);
 const oxUsed=air?round2(groups*r.oxidantCoef):fromBoard;
 const redUsed=consumeSpecies(state,r.reductant,groups*r.reductantCoef);
 const environmentMol=round2(groups*r.environmentCoef);
 const environmentProduced=round2(groups*r.environmentProductCoef);
 const totalConsumed=round2(oxUsed+redUsed+environmentMol+environmentProduced);
 for(const p of r.products){
  if(p.species!==r.environmentIon&&p.species!=='H2O')addProduct(state,p.species,round2(groups*p.coef),preview);
 }
 const amounts=(terms:CombinedReaction['products'])=>Object.fromEntries(terms.map(p=>[p.species,round2(groups*p.coef)]));
 return {electronTransfer:round2(r.n*groups),consumed:amounts(r.reactants),produced:amounts(r.products),
  totalConsumed,reaction:r,groups,deltaE,environmentIon:r.environmentIon,environmentMol,environmentProduced,
  waterMol:round2(groups*r.waterCoef),waterProduced:round2(groups*r.waterProductCoef)};
}
type PlayContext={playedMol?:number;playedCard?:string};
function recordReaction(state:GameState,event:ReturnType<typeof settleOne>,type:'reaction'|'passive'|'air-oxidation'|'spontaneous',context:PlayContext){
 const {groups,deltaE,consumed,produced,electronTransfer,totalConsumed}=event;
 const {n,oxHalf,redHalf,totalEquation}=event.reaction;
 const details=['ΔE° '+deltaE+' V',totalEquation];
 for(const [f,used,made] of [[event.environmentIon,event.environmentMol,event.environmentProduced],['H2O',event.waterMol,event.waterProduced]] as const){
  if(used||made)details.push((used?'消耗 ':'生成 ')+f+' '+(used||made).toFixed(2)+' mol');
 }
 details.push('转移 '+electronTransfer.toFixed(2)+' mol e⁻');
 const prefix=type==='spontaneous'?'环境自发 · 无奖励、不塞牌 · ':type==='passive'?'场上被动反应 · ':
  type==='air-oxidation'?'空气缓慢氧化 '+event.reaction.reductant+' '+consumed[event.reaction.reductant].toFixed(2)+' mol · 无奖励、不塞牌 · ':'';
 return log(state,type,prefix+details.join('，'),{...context,oxHalf,redHalf,totalEquation,n,groups,deltaE,
  consumed,produced,electronTransfer,totalConsumed,reward:type==='reaction'?undefined:0,
  ...(type==='spontaneous'?{actor:'环境'}:type==='air-oxidation'?{actor:'被动',passive:true}:{})});
}

// Only the metal limits these reactions. Never introduce H+, water or O2 as board cards.
// Return immediately on overflow: checkOverflow has already advanced to another seat.
function metalReaction(state:GameState,c:Card){
 return SPONTANEOUS_REACTIONS.find(r=>r.environment===state.env.ph&&r.reductant===c.species.formula);
}
function resolveSpontaneous(state:GameState,context:PlayContext={},preview?:Preview){
 for(let step=0;step<MAX_CHAIN_STEPS;step++){
  const metal=state.solids.find(c=>metalReaction(state,c));
  if(!metal)break;
  const reaction=metalReaction(state,metal);
  const groups=metal.mol/reaction.reductantCoef;
  const event=settleOne(state,{reaction,groups,deltaE:reaction.deltaE},preview);
  normalizeSpeciesForEnvironment(state);
  if(preview){
   if(solutionMol(state)>MAX_SOLUTION_MOL)return true;
   continue;
  }
  const row=recordReaction(state,event,'spontaneous',context);
  if(checkOverflow(state,'环境自发反应',{...context,actor:'环境'})){
   row.burst=true;
   return true;
  }
 }
 return false;
}

type ChainOptions=PlayContext&{passive?:boolean;chooser?:Chooser};
export function resolveChain(state:GameState,options:ChainOptions={}){
 return runChain(state,options,false);
}
function runChain(state:GameState,{passive=false,chooser,playedMol,playedCard}:ChainOptions,afterPlay:boolean,preview?:Preview):{
 totalConsumed:number;electronTransfer:number;reward:number;events:ReturnType<typeof settleOne>[];burst?:boolean;
}{
 let totalConsumed=0,electrons=0;
 const events:ReturnType<typeof settleOne>[]=[];
 const records:RecordEvent[]=[];
 const context={playedMol,playedCard};
 const cancel=()=>{
  for(const record of records){record.burst=true;record.reward=0}
  return {totalConsumed,electronTransfer:round2(electrons),reward:0,events,burst:true};
 };
 for(let step=0;step<MAX_CHAIN_STEPS;step++){
  const choice=findBestReaction(state,chooser,passive);
  if(!choice)break;
  const event=settleOne(state,choice,preview);
  totalConsumed=round2(totalConsumed+event.totalConsumed);
  electrons+=choice.reaction.n*choice.groups;
  events.push(event);
  normalizeSpeciesForEnvironment(state);
  if(preview){
   if(solutionMol(state)>MAX_SOLUTION_MOL)return cancel();
   continue;
  }
  records.push(recordReaction(state,event,passive?'passive':'reaction',context));
  if(checkOverflow(state,'连锁产物',{...context,passive,electronTransfer:round2(electrons),totalConsumed}))return cancel();
 }
 // Commit the ordinary reward only after the independent metal phase succeeds.
 if(afterPlay&&resolveSpontaneous(state,context,preview))return cancel();
 const electronTransfer=round2(electrons);
 const reward=passive?0:Math.min(MAX_CHAIN_REWARD,electronTransfer);
 if(!preview&&!passive&&events.length)log(state,'chain','连锁 '+events.length+' 步 · 总消耗 '+totalConsumed.toFixed(2)+
  ' mol · 转移 '+electronTransfer.toFixed(2)+' mol e⁻ · 奖励 +'+reward.toFixed(2)+' mol',
  {...context,totalConsumed,electronTransfer,reward});
 return {totalConsumed,electronTransfer,reward,events};
}
// Only ordinary penalties and the three area-clearing cards use this route.
// Global draws (e.g. an active bomb) retain their own one-per-seat rules.
function penaltyShares(state:GameState,from:number,count:number){
 const size=state.hands.length,shares:{player:number;count:number}[]=[];
 let left=Math.floor(count);
 for(let step=1;step<=size&&left>0;step++){
  const player=(from+step*state.direction+size)%size;
  const take=size===2?left:Math.min(5,left);
  shares.push({player,count:take});
  left-=take;
 }
 return shares;
}
function passDraw(state:GameState,fromPlayer:number,count:number){
 return penaltyShares(state,fromPlayer,count).map(({player,count})=>
  dealShare(state,'普通反应',player,count,false));
}
function checkWinner(state:GameState,p:number){if(state.hands[p].length===0){state.winner=p;log(state,'win',`玩家 ${p+1} 手牌清空，获得胜利。`);return true}return false}
interface Settlement {
 requiresChoice?:'uranium'|'defense';elements?:{i:number;formula:string;element:string}[];
 events?:ReturnType<typeof settleOne>[];totalConsumed?:number;reward?:number;electronTransfer?:number;
 penalty?:{player:number;count:number}[];burst?:boolean;playedCard?:string;invalid?:boolean;
 reverse?:boolean;drawn?:number;ok?:boolean;endTurn?:boolean;winner?:number;
}
export function playCard(state:GameState,player:number,cardId:string,mol:unknown=1,{chooser}:{chooser?:Chooser}={}):Settlement{
 if(state.currentPlayer!==player||state.winner!==null||state.pendingDefense||state.pendingUranium)throw Error('当前无法出牌');
 const hand=state.hands[player],index=hand.findIndex(c=>c.id===cardId);
 if(index<0)throw Error('手牌不存在');
 const card=hand[index];
 if(card.templateType==='UTILITY')return playUtility(state,player,index);
 const stack=stackOf(hand,cardId);
 if(typeof mol!=='number'||!Number.isFinite(mol)||round2(mol)!==mol||mol<.01||mol>stack.mol||mol>state.actionPoints)
  throw Error('投放量必须为 0.01 mol 的整数倍且不超过可用额度和手牌量');
 state.actionPoints=round2(state.actionPoints-mol);
 const played=makeCard(card.species.formula,mol,card.templateName);
 // Spend small remainders first. Resolve the whole stack as one action.
 let left=mol;
 for(const {card:part} of stack.entries.sort((a,b)=>a.card.mol-b.card.mol)){
  const take=Math.min(part.mol,left);
  part.mol=round2(part.mol-take);left=round2(left-take);
  if(!part.mol){
   hand.splice(hand.indexOf(part),1);
   state.discard.push({templateType:part.templateType,templateName:part.templateName,id:uid()});
  }
  if(!left)break;
 }
 const context={playedMol:mol,playedCard:played.species.formula};
 log(state,'play','玩家 '+(player+1)+' 投入 '+played.species.formula+' '+mol.toFixed(2)+' mol',context);
 addToArea(state,areaFor(played.species),played);
 normalizeSpeciesForEnvironment(state);
 if(checkOverflow(state,'投放',context))return {burst:true,totalConsumed:0,electronTransfer:0,reward:0};
 const chain=runChain(state,{chooser,...context},true);
 if(chain.burst)return {...chain,penalty:[]};
 state.actionPoints=round2(state.actionPoints+chain.reward);
 const penalty=passDraw(state,player,chain.totalConsumed);
 // Finish the entire play, including rewards and any draw that came back
 // to the actor, before deciding whether to win or pass the turn.
 if(!checkWinner(state,player)&&state.actionPoints===0){
  endTurn(state,true);
  return {...chain,penalty,endTurn:true};
 }
 return {...chain,penalty};
}

export function playBomb(s:GameState,a:EngineIntent & {type:'bomb'}){
 const p=a.player;
 if(s.winner!==null||s.pendingUranium||s.pendingDefense||s.envSwitchAvailable||s.currentPlayer!==p||s.actionPoints<BOMB_COST)
  throw Error('王炸需要在本人出牌阶段拥有 2.00 mol 额度');
 consumePair(s,p,a);
 s.actionPoints=round2(s.actionPoints-BOMB_COST);
 return clearBomb(s,p,false)?beginBombChoices(s,'bomb'):finishBomb(s,'bomb');
}

function clearBomb(s:GameState,p:number,defense:boolean){
 const uranium=hasUranium(s);
 const zones:Record<string,number>={},consumed:Record<string,number>={};
 for(const area of ['solution','gases','solids'] as const){
  zones[area]=0;
  s[area]=s[area].filter(card=>{
   const f=card.species.formula;
   if(['H+','OH-','H2O'].includes(f))return true;
   if(card.uraniumRemaining){discardUranium(s,card);return false}
   zones[area]=round2(zones[area]+card.mol);
   consumed[f]=round2((consumed[f]||0)+card.mol);
   return false;
  });
 }
 s.oxideCarry={};
 const source=defense?'王炸抵挡':'王炸';
 log(s,'utility',source+' · 清空溶液 '+zones.solution+'、气体 '+zones.gases+'、沉淀 '+zones.solids+' mol。全员各摸 1 张。'+(uranium?'铀效果已清除，触发原子升降。':''),
  {actor:s.players[p].name,player:p,playedCard:source,playedMol:defense?0:BOMB_COST,consumed,reward:0,electronTransfer:0,bomb:{kind:'clear',zones,uranium}});
 // If stock is exhausted, recycle the consumed pair for the bomber first.
 for(let i=0;i<s.hands.length;i++)dealShare(s,source,(p+i)%s.hands.length,1);
 return uranium;
}
function dealShare(s:GameState,source:string,target:number,n:number,utility=true){
 const count=drawCards(s,target,n);
 log(s,'draw',source+' · 玩家 '+(target+1)+' 摸 '+count+' 张。',{utility,playedCard:utility?source:undefined,bomb:{kind:'draw',target,count,source}});
 return {player:target,count};
}
function startDraws(s:GameState,utilityIndex:number,kind:string,n:number,global=false,burst=false){
 const source=s.currentPlayer,size=s.hands.length;
 const rest=global?[]:penaltyShares(s,source,n);
 if(global)for(let step=1;step<=size&&step<=n;step++){
  const player=(source+step*s.direction+size)%size;
  if(player===source&&!burst&&s.hands[source].length===1)continue;
  rest.push({player,count:1});
 }
 s.pendingDefense={kind,utilityIndex,global,burst,rest,dealt:[],player:-1,count:0};
 return continueDraws(s);
}
function continueDraws(s:GameState):Settlement{
 const q=s.pendingDefense,p=s.currentPlayer;
 while(q.rest.length){
  const next=q.rest.shift();
  if(canBlock(q.kind,p,next.player,s.hands[next.player])){
   Object.assign(q,next);
   return {requiresChoice:'defense',penalty:q.dealt};
  }
  q.dealt.push(dealShare(s,q.kind,next.player,next.count));
 }
 s.pendingDefense=null;
 return finishUtility(s,p,q.utilityIndex,{penalty:q.dealt,burst:q.burst,playedCard:q.kind});
}
export function answerDefense(s:GameState,a:EngineIntent & {type:'block'|'accept-draw'}){
 const q=s.pendingDefense,target=a.player;
 if(!q||s.winner!==null||q.player!==target||!canBlock(q.kind,s.currentPlayer,target,s.hands[target]))throw Error('当前无法抵挡');
 const block=a.type==='block';
 if(block)consumePair(s,target,a);
 log(s,'utility','玩家 '+(target+1)+(block?' 王炸抵挡 ':' 接受 ')+q.kind+' 的 '+q.count+' 张加牌。'+(block?'停止全部剩余加牌，已发保留。':''),{
  player:target,actor:s.players[target].name,playedCard:block?'王炸抵挡':q.kind,reward:0,electronTransfer:0,
  bomb:{kind:block?'block':'accept',source:q.kind,target,count:q.count}});
 if(block){
  q.rest=[];q.burst=false;
  if(clearBomb(s,target,true)){
   s.pendingDefense=null;
   discardUtility(s,s.currentPlayer,q.utilityIndex);
   return beginBombChoices(s,s.actionPoints>0?'continue':'end');
  }
 }else q.dealt.push(dealShare(s,q.kind,target,q.count));
 return continueDraws(s);
}
function discardUtility(state:GameState,player:number,index:number){
 const [removed]=state.hands[player].splice(index,1);
 state.discard.push({id:uid(),templateType:'UTILITY',templateName:removed.species.formula});
}

function clearDrawCount(kind:string,mol:number){return Math.floor(mol)*(kind==='洗气'?2:1)}
export function playUtility(state:GameState,player:number,index:number):Settlement{
 if(state.currentPlayer!==player||state.winner!==null||state.pendingDefense||state.pendingUranium||
    state.hands[player][index]?.templateType!=='UTILITY')throw Error('功能牌操作无效');
 if(state.actionPoints<1)throw Error('功能牌需要 1.00 mol 行动额度');
 state.actionPoints=round2(state.actionPoints-1);
 const hand=state.hands[player],kind=hand[index].species.formula;
 const detail={playedCard:kind,reward:0};
 log(state,'utility','玩家 '+(player+1)+' 使用 '+kind+'，消耗 1.00 mol 额度。',detail);
 if(kind==='蒸馏'&&state.solids.length){
  log(state,'utility','蒸馏作废：场上存在沉淀，此牌弃置。',detail);
  return finishUtility(state,player,index,{invalid:true});
 }
 const zone=({蒸馏:'solution',过滤:'solids',洗气:'gases'} as const)[kind] as 'solution'|'solids'|'gases'|undefined;
 if(zone){
  const removed=state[zone].splice(0);
  const mol=round2(removed.reduce((sum,c)=>sum+c.mol,0));
  const consumed:Record<string,number>={};
  for(const c of removed){
   const f=c.species.formula;
   consumed[f]=round2((consumed[f]||0)+c.mol);
   if(c.uraniumRemaining)discardUranium(state,c);
   else state.discard.push({id:uid(),templateType:c.templateType,templateName:c.templateName});
  }
  if(removed.some(c=>c.uraniumRemaining))log(state,'utility','过滤移除沉淀区的铀，停止升变。',detail);
  const count=clearDrawCount(kind,mol);
  log(state,'utility',kind+'清除 '+mol.toFixed(2)+' mol，按溢出规则抽牌。',{...detail,consumed});
  return startDraws(state,index,kind,count);
 }
 if(kind==='逆转'){
  discardUtility(state,player,index);
  const drawn=dealShare(state,kind,player,1).count;
  state.direction*=-1;
  log(state,'utility','逆转 · 方向改为'+(state.direction===1?'顺时针':'逆时针')+'，仍由出牌者行动。',detail);
  return {reverse:true,drawn,reward:0,endTurn:false};
 }
 if(kind==='铀'){
  const [field]=hand.splice(index,1);
  field.templateName=kind;
  field.species={...field.species,template:kind,state:'solid'};
  field.uraniumRemaining=URANIUM_TURNS;
  state.solids.push(field);
  log(state,'utility','铀进入沉淀区，含本回合持续 5 回合。',{playedCard:'铀',playedMol:1,reward:0});
  return fieldChoice(state,true);
 }
 if(kind==='通氟'||kind==='加钠'){

  transformAll(state,kind==='通氟'?'max':'min');
  normalizeSpeciesForEnvironment(state);
  const burst=solutionMol(state)>MAX_SOLUTION_MOL;

  log(state,'utility',kind+'已改变场上价态，按顺序处理全员摸牌。');
  return startDraws(state,index,kind,state.hands.length,true,burst);
 }
 return finishUtility(state,player,index,{});
}
function finishUtility(state:GameState,player:number,index:number,result:Settlement):Settlement{
 discardUtility(state,player,index);
 if(result.burst&&checkOverflow(state,'功能牌转换',{utility:true,playedCard:result.playedCard}))return result;
 if(checkWinner(state,player))return {...result,winner:player};
 if(state.actionPoints>0)return {...result,endTurn:false};
 endTurn(state,true);
 return {...result,endTurn:true};
}
function transformAll(state:GameState,extreme:'max'|'min'){for(const zone of ['solution','gases','solids'] as const){const moved=[];for(let i=state[zone].length-1;i>=0;i--){const card=state[zone][i],mainElement=Object.keys(card.species.oxidationStates).find(e=>ELEMENT_ORDER.includes(e));if(!mainElement)continue;const candidates=Object.values(SPECIES_DB).filter(s=>s.template&&!MANUAL_ONLY_SPECIES.includes(s.formula)&&s.oxidationStates[mainElement]!==undefined);if(!candidates.length)continue;const target=candidates.reduce((best,s)=>extreme==='max'?(s.oxidationStates[mainElement]>best.oxidationStates[mainElement]?s:best):(s.oxidationStates[mainElement]<best.oxidationStates[mainElement]?s:best),candidates[0]);state[zone].splice(i,1);card.species={...target,oxidationStates:{...target.oxidationStates}};moved.push(card)}for(const card of moved)state[areaFor(card.species)].push(card)}}
const URANIUM_TURNS=5;

type Pending=NonNullable<GameState['pendingUranium']>;
type Resume=Pending['resume'];
const hasUranium=(s:GameState)=>s.solids.some(c=>!!c.uraniumRemaining);
function discardUranium(s:GameState,card:Card){
 s.discard.push({id:card.id,templateType:'UTILITY',templateName:'铀'});
}
function targets(hand:Card[],q:Pending,base:boolean){
 const groups=stacks(hand);
 const choices=(direction:'up'|'down')=>groups.flatMap(group=>{
  if(group.entries.some(e=>e.card.id===q.firstId))return [];
  const {card,index}=group.entries[0],change=atomShift(card,direction,base);
  return change?[{group,index,change}]:[];
 });
 if(q.mode==='down')return choices('down');
 const up=choices('up');
 if(q.mode==='field')return up;
 // Keep a distinct second target available whenever both steps are possible.
 const down=choices('down');
 const paired=up.filter(a=>down.some(b=>a.group!==b.group));
 return paired.length?paired:up;
}
function applyStackShift(group:HandGroup,direction:'up'|'down',base:boolean){
 const changes=group.entries.map(e=>atomShift(e.card,direction,base));
 if(changes.some(c=>!c))throw Error('该牌摞无法升降');
 changes.forEach(applyAtomShift);
}
function finishField(s:GameState,resume?:Resume):Settlement{
 if(!resume)return {ok:true};
 if(checkWinner(s,s.currentPlayer))return {winner:s.currentPlayer};
 if(resume==='end')endTurn(s,true);
 return {endTurn:resume==='end',reward:0};
}
function fieldChoice(s:GameState,played:boolean):Settlement{
 const player=s.currentPlayer,resume=played?(s.actionPoints?'continue':'end'):undefined;
 if(s.uraniumUsedTurn===s.turn)return finishField(s,resume);
 s.uraniumUsedTurn=s.turn;
 const q:Pending={player,mode:'field',resume};
 const options=targets(s.hands[player],q,s.env.ph==='base');
 if(!options.length){
  log(s,'utility','铀 · 无合法升变目标，本次跳过。',{privatePlayer:player,playedCard:'铀',reward:0});
  return finishField(s,resume);
 }
 s.pendingUranium=q;
 return {requiresChoice:'uranium',elements:options.map(({index,change})=>({i:index,formula:change.card.species.formula,element:change.element}))};
}
function finishBomb(s:GameState,resume:Resume):Settlement{
 if(resume==='bomb')advanceTurn(s);
 if(resume==='end')endTurn(s,true);
 return {endTurn:resume!=='continue',reward:0,electronTransfer:0};
}
function logAtom(s:GameState,q:Pending,group?:HandGroup){
 const target=q.player,direction=q.mode==='down'?'down':'up';
 const source=q.resume==='bomb'?'王炸':'王炸抵挡';
 const from=group?.entries[0].card.species.formula;
 if(group)applyStackShift(group,direction,s.env.ph==='base');
 const to=group?.entries[0].card.species.formula;
 const reason=group?undefined:'无可用的不同牌摞';
 const desc=group?from+' → '+to+' · '+group.mol.toFixed(2)+' mol':'跳过 · '+reason;
 log(s,'utility',source+' · 铀原子'+(direction==='up'?'升阶':'降阶')+' · '+desc,{
  privatePlayer:target,player:target,actor:s.players[target].name,playedCard:source,reward:0,electronTransfer:0,
  bomb:{kind:'atom',target,direction,from,to,before:group?.mol,after:group?.mol,reason}
 });
}
// Two private decisions per seat. Keep the first stack unchanged until the
// second is selected, so it cannot merge into a possible down target.
function beginBombChoices(s:GameState,resume:Resume,position=0):Settlement{
 const n=s.hands.length;
 for(;position<n;position++){
  const player=(s.currentPlayer+position*s.direction+n)%n;
  const q:Pending={player,position,resume,mode:'up'};
  for(const mode of ['up','down'] as const){
   q.mode=mode;
   if(targets(s.hands[player],q,s.env.ph==='base').length){
    s.pendingUranium=q;return {requiresChoice:'uranium'};
   }
   logAtom(s,q);
  }
 }
 return finishBomb(s,resume);
}
export function chooseUraniumTarget(s:GameState,player:number,handIndex:number):Settlement{
 const q=s.pendingUranium;
 if(q?.player!==player)throw Error('当前无需升降');
 const hand=s.hands[player],base=s.env.ph==='base';
 const option=targets(hand,q,base).find(t=>t.group.entries.some(e=>e.index===handIndex));
 if(!option)throw Error('该手牌无法升阶或降阶');
 const {group,change}=option,from=change.card.species.formula;
 s.pendingUranium=null;
 if(q.mode==='field'){
  applyStackShift(group,'up',base);
  log(s,'utility','铀 · 选中 '+from+'，'+change.element+' 永久跃迁为 '+change.next+'（'+change.to.formula+'），保留 '+group.mol.toFixed(2)+' mol。',{privatePlayer:player,playedCard:'铀',reward:0});
  return finishField(s,q.resume);
 }
 if(q.mode==='up'){
  const down:Pending={...q,mode:'down',firstId:change.card.id};
  if(targets(hand,down,base).length){
   s.pendingUranium=down;return {requiresChoice:'uranium'};
  }
  logAtom(s,q,group);logAtom(s,down);
 }else{
  if(q.firstId)logAtom(s,{...q,mode:'up'},stackOf(hand,q.firstId));
  logAtom(s,q,group);
 }
 return beginBombChoices(s,q.resume,q.position+1);
}
export const AIR_LIMIT=.10, AIR_THRESHOLD=.20;
// Order only. The actual partners, products and stoichiometry all come from
// the conservation-checked combinations. Rank normalized forms in each pH.
const airPriority=['Fe2+','Cu+','Cr2+','S2-','SO3^2-','I-','NO2-'];
function airCandidates(ph:Environment['ph']){
 const env:Environment={ph,atmosphere:'air'};
 const stable=(f:string)=>stableForm({env},f)[0];
 const preferred=airPriority.map(stable);
 const rank=(f:string)=>preferred.includes(f)?preferred.indexOf(f):preferred.length;
 const choices=REDOX_REACTIONS.filter(r=>r.environment===ph&&r.oxidant==='O2'&&
  r.deltaE>AIR_THRESHOLD&&stable(r.reductant)===r.reductant)
  .sort((a,b)=>rank(a.reductant)-rank(b.reductant)||b.deltaE-a.deltaE||a.id.localeCompare(b.id));
 // One best route per substrate, even if O2 can also yield peroxide.
 return choices.filter((r,i)=>choices.findIndex(x=>x.reductant===r.reductant)===i);
}
export const AIR_CANDIDATES={acid:airCandidates('acid'),base:airCandidates('base')};

function resolveAirOxidation(state:GameState){
 // Freeze initial amounts so fresh products cannot oxidize a second time.
 const available=boardAmounts(state);
 let remaining=AIR_LIMIT;
 for(const reaction of AIR_CANDIDATES[state.env.ph]){
  const amount=Math.min(remaining,available.get(reaction.reductant)??0);
  if(!amount)continue;
  const groups=amount/reaction.reductantCoef;
  const event=settleOne(state,{reaction,groups,deltaE:reaction.deltaE,air:true});
  normalizeSpeciesForEnvironment(state);
  const row=recordReaction(state,event,'air-oxidation',{});
  if(checkOverflow(state,'空气缓慢氧化',{passive:true})){
   row.burst=true;
   return;
  }
  remaining=round2(remaining-amount);
  if(!remaining)break;
 }
}

export function advanceTurn(state:GameState){
 if(state.winner!==null||state.pendingDefense||state.pendingUranium)return;
 const turn=++state.turn;
 state.currentPlayer=(state.currentPlayer+state.direction+state.hands.length)%state.hands.length;
 if(state.currentPlayer===0)state.round++;
 state.actionPoints=BASE_ACTION_POINTS;state.burstTriggered=false;state.envSwitchAvailable=true;
 normalizeSpeciesForEnvironment(state);
 state.solids=state.solids.filter(card=>{
  if(!card.uraniumRemaining||--card.uraniumRemaining>0)return true;
  discardUranium(state,card);
  log(state,'utility','铀已在沉淀区停留 5 回合，移入弃牌堆。',{playedCard:'铀',reward:0});
  return false;
 });
 if(state.env.atmosphere==='air'){
  const result=resolveChain(state,{passive:true});
  if(!result.burst)resolveAirOxidation(state);
 }
 // An air overflow has already advanced and prepared the next seat. Multiple
 // active timers still grant just one choice per new turn.
 if(state.turn===turn&&hasUranium(state))fieldChoice(state,false);
}
export function endTurn(state:GameState,automatic=false){
 if(state.pendingDefense||state.pendingUranium)throw Error('请先完成待选操作');
 log(state,'end',automatic?'行动额度已用完，自动结束回合。':'结束回合');
 advanceTurn(state);
 return state.currentPlayer;
}
export function checkWin(state:GameState,player:number){return checkWinner(state,player)}

export function serializeGameState(state:GameState){return JSON.stringify(state)}
export function deserializeGameState(serialized:string|GameState):GameState{
 const state:unknown=typeof serialized==='string'?JSON.parse(serialized):serialized;
 if(!isGameState(state))throw Error('无效的对局状态');
 return state;
}

// A rejected intent must never partially mutate the authoritative table.
export function dispatchIntent(state:GameState,intent:EngineIntent){
 const next=structuredClone(state);
 let result:boolean|number|Settlement;
 if(next.pendingDefense&&intent.type!=='block'&&intent.type!=='accept-draw')throw Error('等待王炸抵挡决定');
 if(next.pendingUranium&&intent.type!=='uranium-target')throw Error('请先选择铀目标');
 switch(intent.type){
  case 'bomb':result=playBomb(next,intent);break;
  case 'block':case 'accept-draw':result=answerDefense(next,intent);break;
  case 'set-environment':result=setEnvironment(next,intent.ph,intent.atmosphere);break;
  case 'play-card':result=playCard(next,intent.player,intent.cardId,intent.mol);break;
  case 'play-utility':result=playUtility(next,intent.player,intent.index);break;
  case 'uranium-target':result=chooseUraniumTarget(next,intent.player,intent.handIndex);break;
  case 'end-turn':result=endTurn(next);break;
  default:throw Error('未知动作意图');
 }
 return {state:next,result};
}

const partners=new Map<string,CombinedReaction[]>();
for(const r of REDOX_REACTIONS)for(const f of [r.oxidant,r.reductant]){
 const key=r.environment+':'+f;
 if(!partners.has(key))partners.set(key,[]);
 partners.get(key).push(r);
}
// Compute the capacity boundary in hundredths to avoid e.g. 15 - 14.9 rounding down.
export function maxSafeMol(state:Pick<GameState,'env'|'solution'|'actionPoints'>,card:Card,capacity=solutionMol(state)){
 const factor=ionFactor(state,card.species);
 const limit=Math.min(card.mol,state.actionPoints);
 if(!factor)return limit;
 const space=Math.max(0,Math.round((MAX_SOLUTION_MOL-capacity)*100));
 const units=factor===.5?2*space+chromateCarry(state):Math.floor(space/factor);
 return Math.min(limit,units/100);
}

type Match={own:number;other:number;available:number};
function matchingPairs(state:{env:Environment},card:Card,amounts:Map<string,number>){
 const [formula,factor]=stableForm(state,card.species.formula);
 const matches:Match[]=[];
 for(const r of partners.get(state.env.ph+':'+formula)||[]){
  const ox=r.oxidant===formula;
  const available=amounts.get(ox?r.reductant:r.oxidant);
  if(!available)continue;
  matches.push({
   own:(ox?r.oxidantCoef:r.reductantCoef)/factor,
   other:ox?r.reductantCoef:r.oxidantCoef,
   available
  });
 }
 return {matches,existing:(amounts.get(formula)||0)/factor};
}
function candidateMols(limit:number,matches:Match[],existing:number){
 const values=new Set<number>();
 const add=(mol:number)=>{if(mol>=.01&&mol<=limit)values.add(mol)};
 for(const mol of [.01,.1,.5,1,limit])add(mol);
 for(const {own,other,available} of matches){
  // Try both adjacent playable amounts when an exact ratio falls between cents.
  const cents=(available*own/other-existing)*100;
  add(Math.floor(cents+1e-8)/100);
  add(Math.ceil(cents-1e-8)/100);
 }
 return values;
}
// Board cards change their mol, never their species, during ordinary/metal previews.
// No hand, history, deck or turn mutations are needed to test a candidate.
function previewBoard(s:GameState,env=s.env):GameState{
 const copy=(cards:Card[])=>cards.map(c=>({...c}));
 return {...s,env:{...env},logs:[],oxideCarry:{...s.oxideCarry},
  solution:copy(s.solution),gases:copy(s.gases),solids:copy(s.solids)};
}
function estimateAction(state:GameState,player:number,card:Card,mol:number,capacity:number){
 let reactionPotential=Math.min(5,mol*2);
 const kind=card.species.formula;
 if(card.templateType!=='UTILITY'){
  const board=previewBoard(state);
  addToArea(board,areaFor(card.species),{...card,mol});
  normalizeSpeciesForEnvironment(board);
  if(solutionMol(board)>MAX_SOLUTION_MOL)return -Infinity;
  const preview={stock:state.deck.length};
  const chain=runChain(board,{},true,preview);
  if(chain.burst)return -Infinity;
  capacity=solutionMol(board);
  reactionPotential+=chain.reward;
  const demand=Math.floor(chain.totalConsumed);
  if(state.hands.length===2){
   const stock=preview.stock+state.discard.length+Number(mol===card.mol);
   reactionPotential+=Math.min(demand,stock);
  }else reactionPotential+=Math.min(25,demand);
 }else if(state.hands.length===2){
  const zone=kind==='洗气'?state.gases:kind==='过滤'?state.solids:kind==='蒸馏'&&!state.solids.length?state.solution:null;
  if(zone){
   const demand=clearDrawCount(kind,round2(zone.reduce((n,c)=>n+c.mol,0)));
   reactionPotential+=Math.min(demand,state.deck.length+state.discard.length+zone.length);
  }
 }
 const risk=capacity>12?-25:0;
 const win=kind!=='逆转'&&(card.templateType==='UTILITY'||mol>=card.mol)&&stacks(state.hands[player]).length===1?5000:0;
 if(kind==='逆转'){
  const size=state.hands.length;
  const avoid=state.hands[(player+state.direction+size)%size].length<=2;
  const expose=state.hands[(player-state.direction+size)%size].length<=2;
  return 5-2+3*Number(state.actionPoints>1)+4*(Number(avoid)-Number(expose));
 }
 if(kind==='铀'){
  const immediate=state.uraniumUsedTurn!==state.turn&&state.hands[player].some(uraniumElement);
  const ownFuture=Math.floor((URANIUM_TURNS-1)/state.hands.length);
  return win+3+(immediate?3:0)+ownFuture+Number(state.actionPoints>1);
 }
 const passive=state.env.atmosphere==='air'&&card.species.charge===0?-4:0;
 const weights:Record<string,number>={蒸馏:8,过滤:7,洗气:7,通氟:9,加钠:9};
 return win+risk+reactionPotential+passive+(weights[kind]||0);
}
export function chooseAIEnvironment(state:GameState,player:number):Environment{
 const current=state.env.ph==='acid'?0:1;
 const options:Environment[]=[{ph:state.env.ph,atmosphere:state.env.atmosphere},{ph:current?'acid':'base',atmosphere:state.env.atmosphere},{ph:state.env.ph,atmosphere:state.env.atmosphere==='air'?'inert':'air'}];
 const scored=options.flatMap(option=>{
  const board=previewBoard(state,option);
  normalizeSpeciesForEnvironment(board);
  if(solutionMol(board)>MAX_SOLUTION_MOL||resolveSpontaneous(board,{},{stock:state.deck.length}))return [];
  const capacity=solutionMol(board);
  let score=0;
  if(option.ph==='acid'&&board.solution.some(c=>['MnO4-','Cr2O7^2-'].includes(c.species.formula)))score+=4;
  if(option.atmosphere==='inert'&&board.solution.length>5)score+=3;
  if(capacity>12)score-=capacity-12;
  return [{option,score}];
 });
 return scored.sort((a,b)=>b.score-a.score)[0]?.option??options[0];
}
type AIAction={index:number;score:number}&({type:'bomb';sodiumId:string;fluorineId:string}|{type:'utility'}|{type:'card';mol:number});
export function* aiCandidates(state:GameState,player:number):Generator<AIAction>{
 const amounts=boardAmounts(state),capacity=solutionMol(state);
 const seen=new Set<string>();
 const pair=bombPair(state.hands[player]);
 if(pair&&!state.envSwitchAvailable&&state.actionPoints>=BOMB_COST){
  const exposed=state.hands.some((h,i)=>i!==player&&h.length<=2);
  const score=10+Math.min(15,capacity)+state.solids.length+state.gases.length+(exposed?6:0)+(hasUranium(state)?2:0);
  yield {type:'bomb',...pair,index:-1,score};
 }
 for(const group of stacks(state.hands[player])){
  const index=group.entries[0].index,card=asCard(group);
  const key=card.species.formula+':'+card.mol;
  if(seen.has(key))continue;
  seen.add(key);
  if(card.templateType==='UTILITY'){
   if(state.actionPoints>=1)yield {type:'utility',index,score:estimateAction(state,player,card,0,capacity)};
   continue;
  }
  const limit=maxSafeMol(state,card,capacity);
  if(limit<.01)continue;
  const {matches,existing}=matchingPairs(state,card,amounts);
  const candidates=candidateMols(limit,matches,existing);
  const space=round2(MAX_SOLUTION_MOL-capacity);
  if(space>0&&space<limit&&metalReaction(state,card))candidates.add(space);
  for(const mol of candidates){
   const score=estimateAction(state,player,card,mol,capacity);
   if(Number.isFinite(score))yield {type:'card',index,mol,score};
  }
 }
}
export function chooseAIAction(state:GameState,player:number){
 let best:AIAction|null=null;
 for(const action of aiCandidates(state,player)){
  if(!best||action.score>best.score||(action.score===best.score&&action.type==='card'&&
     (best.type!=='card'||action.mol>best.mol)))best=action;
 }
 return best;
}
export function aiTakeTurn(state:GameState,player:number){
 if(state.currentPlayer!==player)throw Error('AI回合顺序错误');
 const turn=state.turn,actions=[];
 let environment={...state.env};
 // Resolve required choices even when the last action exhausted the budget.
 while(state.turn===turn&&state.winner===null){
  if(state.pendingDefense){
   if(!state.players[state.pendingDefense.player].isAI)break;
   answerDefense(state,defenseIntent(state));continue;
  }
  if(state.pendingUranium){
   const seat=state.pendingUranium.player;
   if(seat!==player&&!state.players[seat].isAI)break;
   chooseUraniumTarget(state,seat,aiUraniumTarget(state));continue;
  }
  if(state.envSwitchAvailable){
   environment=chooseAIEnvironment(state,player);
   setEnvironment(state,environment.ph,environment.atmosphere);continue;
  }
  const action:AIAction|null=actions.length<20&&state.actionPoints>0?chooseAIAction(state,player):null;
  if(!action){endTurn(state);break}
  const result:Settlement=action.type==='bomb'?playBomb(state,{...action,player}):action.type==='utility'?
   playUtility(state,player,action.index):playCard(state,player,state.hands[player][action.index].id,action.mol);
  actions.push({action,result});
 }
 return {actions,environment};
}

function aiUraniumTarget(s:GameState){
 const amounts=boardAmounts(s);
 let best=-Infinity,index=-1;
 const q=s.pendingUranium;
 targets(s.hands[q.player],q,s.env.ph==='base').forEach(({group,index:i,change})=>{
  const card=asCard(group);
  const candidate={...card,species:change.to};
  const score=matchingPairs(s,candidate,amounts).matches.length-matchingPairs(s,card,amounts).matches.length+
   Number(!!maxSafeMol(s,candidate,solutionMol(s)));
  if(score>best){best=score;index=i}
 });
 return index;
}
function defenseIntent(s:GameState):EngineIntent & {type:'block'|'accept-draw'}{
 const {player,count,rest}=s.pendingDefense,hand=s.hands[player];
 const pair=bombPair(hand);
 // Lose two cards, draw one, and stop all outstanding shares. Opponents
 // each draw one too, but may be spared a larger outstanding penalty.
 const spared=rest.reduce((n,r)=>n+Math.max(0,r.count-1),0);
 const score=(count+2-1)*3+solutionMol(s)/5+(hand.length<=4?4:0)
  -Math.min(5,spared)+(hasUranium(s)?1:0);
 return pair&&score>=5?{type:'block',player,...pair}:{type:'accept-draw',player};
}
export function nextAIIntent(state:GameState,steps=0):EngineIntent{
 if(state.pendingDefense)return defenseIntent(state);
 const player=state.currentPlayer;
 if(state.pendingUranium){
  const handIndex=aiUraniumTarget(state);
  return {type:'uranium-target',player:state.pendingUranium.player,handIndex};
 }
 if(state.envSwitchAvailable)return {type:'set-environment',...chooseAIEnvironment(state,player)};
 const action=steps<20&&state.actionPoints>=.01?chooseAIAction(state,player):null;
 if(!action)return {type:'end-turn'};
 if(action.type==='bomb')return {type:'bomb',player,sodiumId:action.sodiumId,fluorineId:action.fluorineId};
 if(action.type==='utility')return {type:'play-utility',player,index:action.index};
 return {type:'play-card',player,cardId:state.hands[player][action.index].id,mol:action.mol};
}

export type TableView=GameState|PublicState;
export type TableAction={
 type:'card'|'utility'|'env'|'end'|'target'|'bomb'|'block'|'accept-draw'; label:string;reason?:string;
 index?:number;mol?:number;env?:Environment;
};
export function uraniumElement(card:Card){return atomShift(card,'up')?.element??null}
// Only read the viewer's own hand. All button actions still pass through dispatch.
export function availableActions(s:TableView,viewer:number):TableAction[]{
 const hand=s.hands[viewer];
 if(s.winner!==null||s.players[viewer].isAI||!Array.isArray(hand))return [];
 if(s.pendingDefense)return s.pendingDefense.player===viewer?[
  {type:'block',label:'王炸抵挡'},{type:'accept-draw',label:'接受 '+s.pendingDefense.count+' 张'}]:[];
 if(s.pendingUranium){
  const q=s.pendingUranium;
  if(q.player!==viewer)return [];
  return targets(hand,q,s.env.ph==='base').map(({index,change,group})=>({
   type:'target',index,mol:group.mol,label:change.card.species.formula+' · '+change.element+' → '+change.next
  }));
 }
 if(viewer!==s.currentPlayer||('choiceSeat' in s&&s.choiceSeat!=null))return [];
 const rows:TableAction[]=[];
 if(s.envSwitchAvailable){
  for(const ph of ['acid','base'] as const)for(const atmosphere of ['air','inert'] as const)
   rows.push({type:'env',env:{ph,atmosphere},label:(ph==='acid'?'极酸':'极碱')+' · '+(atmosphere==='air'?'空气':'稀有气体')});
 }else rows.push({type:'env',label:'切换环境',reason:'本回合已确认'});
 const wait=s.envSwitchAvailable?'请先确认环境':'';
 if(bombPair(hand))rows.push({type:'bomb',label:'打出王炸 · 2.00 mol',reason:wait||(s.actionPoints<BOMB_COST?'额度不足':'')});
 const amounts=boardAmounts(s),capacity=solutionMol(s);
 stacks(hand).forEach(group=>{
  const index=group.entries[0].index,card=asCard(group);
  if(card.templateType==='UTILITY'){
   const f=card.species.formula;
   const invalid=f==='蒸馏'&&s.solids.length;
   rows.push({type:'utility',index,label:f+(invalid?' · 无效弃置':' · 1.00 mol'),reason:wait||(s.actionPoints<1?'额度不足':'')});
   return;
  }
  const limit=maxSafeMol(s,card,capacity);
  const {matches,existing}=matchingPairs(s,card,amounts);
  const options=new Set([...candidateMols(limit,matches,existing),.01,.1,.5,1]);
  for(const mol of [...options].sort((a,b)=>a-b)){
   const reason=wait||(mol>card.mol?'牌量不足':mol>s.actionPoints?'额度不足':mol>limit?'投放将爆仓':'');
   rows.push({type:'card',index,mol,label:mol.toFixed(2)+(limit===mol?' 最大':''),reason});
  }
 });
 rows.push({type:'end',label:'结束回合',reason:wait});
 return rows;
}
