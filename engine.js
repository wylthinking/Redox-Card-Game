import {round2,SPECIES_DB,HALF_REACTIONS,combineHalfReactions,TEMPLATE_COUNTS,TEMPLATE_WHITELIST,FORMULA_TEMPLATE,UTILITY_CARDS,REDOX_REACTIONS,URANIUM_SPECIES,speciesFor,templateForFormula,ELEMENT_ORDER} from './chem-data.js';

export const MAX_SOLUTION_MOL=15, MAX_CHAIN_REWARD=5, DECK_LIMIT=200, BASE_ACTION_POINTS=1;
const HALF_REACTION_POOL=combineHalfReactions();
const uid=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`;
const rand=n=>Math.floor(Math.random()*n);
export const makeCard=(formula,mol=1,template=templateForFormula(formula))=>({id:uid(),species:{...speciesFor(formula),oxidationStates:{...speciesFor(formula).oxidationStates}},mol:round2(mol),templateType:UTILITY_CARDS.includes(formula)?'UTILITY':(TEMPLATE_COUNTS.element[template]?'ELEMENT':'COMPOUND'),templateName:template});

export function createGame(playerCount=4,initialHand=5,config={}){
 const total=Math.max(2,Math.min(12,Math.round(playerCount))), cards=Math.max(4,Math.min(20,Math.round(initialHand)));
 const aiTotal=Math.max(0,Math.min(total-1,config.aiCount??total-1));
 const state={env:{ph:config.ph==='base'?'base':'acid',atmosphere:config.atmosphere==='inert'?'inert':'air'},solution:[],solids:[],gases:[],deck:buildDeck(),discard:[],hands:Array.from({length:total},()=>[]),players:Array.from({length:total},(_,i)=>({name:i===0?'你':i<=aiTotal?`AI ${i}`:`玩家 ${i+1}`,isAI:i>0&&i<=aiTotal})),currentPlayer:0,direction:1,actionPoints:BASE_ACTION_POINTS,burstTriggered:false,winner:null,round:1,envSwitchAvailable:true,uraniumTurns:Array(total).fill(0),uraniumEffects:[],logs:[],pendingUranium:null,settings:{playerCount:total,aiCount:aiTotal,initialHand:cards}};
 for(let p=0;p<total;p++)drawCards(state,p,cards);return state;
}
export function buildDeck(){const deck=[];for(const [kind,templates] of Object.entries(TEMPLATE_COUNTS))for(const [templateName,count] of Object.entries(templates))for(let i=0;i<count;i++)deck.push({id:uid(),templateType:kind==='utility'?'UTILITY':kind.toUpperCase(),templateName});return shuffle(deck)}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function collapse(template){if(template.templateType==='UTILITY')return makeCard(template.templateName,1,template.templateName);const formulas=TEMPLATE_WHITELIST[template.templateName];return makeCard(formulas[rand(formulas.length)],1,template.templateName)}
export function drawCards(state,player,count=1){let drawn=0;for(let i=0;i<count;i++){if(!state.deck.length)recycleDiscard(state);if(!state.deck.length)break;state.hands[player].push(collapse(state.deck.pop()));drawn++}return drawn}
function recycleDiscard(state){state.deck=shuffle(state.discard.splice(0).map(c=>({id:uid(),templateType:c.templateType,templateName:c.templateName})));}
function log(state,type,text){state.logs.unshift({type,text,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})})}
export function switchEnvironment(state,key,value){if(!state.envSwitchAvailable)return false;if(key==='ph')state.env.ph=value|| (state.env.ph==='acid'?'base':'acid');else if(key==='atmosphere')state.env.atmosphere=value||(state.env.atmosphere==='air'?'inert':'air');else return false;state.envSwitchAvailable=false;log(state,'info',`环境已切换：${state.env.ph==='acid'?'极酸':'极碱'}，${state.env.atmosphere==='air'?'空气':'惰性气氛'}。`);return true}
export function setEnvironment(state,ph,atmosphere){if(!state.envSwitchAvailable)return false;state.env.ph=ph==='base'?'base':'acid';state.env.atmosphere=atmosphere==='inert'?'inert':'air';state.envSwitchAvailable=false;log(state,'info',`环境已切换：${state.env.ph==='acid'?'极酸':'极碱'}，${state.env.atmosphere==='air'?'空气':'惰性气氛'}。`);return true}
export function areaFor(species){return species.state==='gas'?'gases':species.state==='solid'?'solids':'solution'}
function addProduct(state,formula,mol){if(mol<=0)return;const card=makeCard(formula,mol);state[areaFor(card.species)].push(card);if(!FORMULA_TEMPLATE[formula])return;for(let n=0;n<Math.ceil(card.mol);n++)state.deck.unshift({id:uid(),templateType:card.templateType,templateName:card.templateName});while(state.deck.length>DECK_LIMIT)state.deck.shift()}
function speciesAmount(state,formula){return round2(['solution','gases','solids'].flatMap(k=>state[k]).filter(c=>c.species.formula===formula).reduce((sum,c)=>sum+c.mol,0))}
function consumeSpecies(state,formula,mol){let remaining=round2(mol);for(const zone of ['solution','gases','solids'])for(let i=state[zone].length-1;i>=0&&remaining>0;i--){const c=state[zone][i];if(c.species.formula!==formula)continue;const taken=Math.min(c.mol,remaining);c.mol=round2(c.mol-taken);remaining=round2(remaining-taken);if(c.mol<=0)state[zone].splice(i,1)}return round2(mol-remaining)}
function eFor(r,state){const key=state.env.ph==='acid'?'acidE0':'baseE0';const ox=SPECIES_DB[r.oxidant]?.[key]??r[key]?.oxidant??0;const red=SPECIES_DB[r.reductant]?.[key]??r[key]?.reductant??0;return round2(ox-red)}
export function findBestReaction(state,chooser){let options=[];for(const r of HALF_REACTION_POOL){if(r.environment!=='both'&&r.environment!==state.env.ph)continue;const ox=speciesAmount(state,r.oxidant),red=speciesAmount(state,r.reductant);const groups=round2(Math.min(ox/r.oxidantCoef,red/r.reductantCoef));const deltaE=round2(eFor(r,state));if(groups>0&&deltaE>0)options.push({reaction:r,groups,deltaE})}options.sort((a,b)=>b.deltaE-a.deltaE||a.reaction.id.localeCompare(b.reaction.id));if(options.length>1&&Math.abs(options[0].deltaE-options[1].deltaE)<1e-9&&chooser)return chooser(options.slice(0,options.filter(x=>x.deltaE===options[0].deltaE).length));return options[0]||null}
function settleOne(state,choice){const {reaction:r,groups,deltaE}=choice;const oxUsed=round2(groups*r.oxidantCoef),redUsed=round2(groups*r.reductantCoef);consumeSpecies(state,r.oxidant,oxUsed);consumeSpecies(state,r.reductant,redUsed);const envUsed=round2(groups*r.environmentCoef);const totalConsumed=round2(oxUsed+redUsed+envUsed);for(const p of r.products)addProduct(state,p.species,round2(groups*p.coef));return {totalConsumed,reaction:r,groups,deltaE,environmentIon:r.environmentIon,environmentMol:envUsed}}
export function resolveChain(state,{passive=false,chooser}={}){let totalConsumed=0,events=[],guard=0;while(guard++<100){const choice=findBestReaction(state,chooser);if(!choice)break;const event=settleOne(state,choice);totalConsumed=round2(totalConsumed+event.totalConsumed);events.push(event);log(state,passive?'passive':'reaction',`${passive?'空气被动氧化':'ΔE° '+event.reaction.deltaE} · ${event.reaction.name||`${event.reaction.oxidant} + ${event.reaction.reductant}`}，${event.groups.toFixed(2)} mol${event.environmentIon?`，消耗 ${event.environmentIon} ${event.environmentMol.toFixed(2)} mol`:''}。`);if(solutionMol(state)>MAX_SOLUTION_MOL){state.solution=[];state.burstTriggered=true;log(state,'burst','连锁产物使溶液超过 15.00 mol，爆仓并清空溶液。');advanceTurn(state);return {totalConsumed:0,events,burst:true}}}return {totalConsumed,events}}
export function solutionMol(state){return round2(state.solution.filter(c=>c.species.charge!==0).reduce((sum,c)=>sum+c.mol,0))}
function passDraw(state,fromPlayer,count){let remaining=Math.max(0,Math.floor(count)),player=(fromPlayer+state.direction+state.hands.length)%state.hands.length,report=[],visited=new Set();while(remaining>0&&!visited.has(player)){visited.add(player);const taken=Math.min(5,remaining);drawCards(state,player,taken);report.push({player,count:taken});remaining-=taken;player=(player+state.direction+state.hands.length)%state.hands.length}return report}
function checkWinner(state,p){if(state.hands[p].length===0){state.winner=p;log(state,'info',`玩家 ${p+1} 手牌清空，获得胜利。`);return true}return false}
export function playCard(state,player,cardId,mol=1,{chooser}={}){if(state.currentPlayer!==player)throw Error('当前不是该玩家的回合');const hand=state.hands[player],index=hand.findIndex(c=>c.id===cardId);if(index<0)throw Error('手牌不存在');const card=hand[index];if(card.templateType==='UTILITY')return playUtility(state,player,index);mol=round2(mol);if(mol<.01||mol>card.mol||mol>state.actionPoints)throw Error('投放量必须在 0.01 mol 至可用额度/手牌量之间');state.actionPoints=round2(state.actionPoints-mol);const played=makeCard(card.species.formula,mol,card.templateName);card.mol=round2(card.mol-mol);if(card.mol===0){hand.splice(index,1);state.discard.push({templateType:card.templateType,templateName:card.templateName,id:uid()})}state.solution.push(played);if(solutionMol(state)>MAX_SOLUTION_MOL){state.solution=[];state.burstTriggered=true;log(state,'burst','溶液区游离离子超过 15.00 mol，爆仓并清空溶液，本次无额度奖励。');advanceTurn(state);return {burst:true,totalConsumed:0}}const chain=resolveChain(state,{chooser});if(chain.burst)return {...chain,penalty:[]};state.actionPoints=round2(state.actionPoints+Math.min(MAX_CHAIN_REWARD,chain.totalConsumed));const penalty=passDraw(state,player,chain.totalConsumed);if(checkWinner(state,player))return {...chain,penalty};return {...chain,penalty}}

export function playUtility(state,player,index){if(state.currentPlayer!==player)throw Error('当前不是该玩家的回合');if(state.actionPoints<1)throw Error('功能牌需要 1.00 mol 行动额度');state.actionPoints=round2(state.actionPoints-1);const hand=state.hands[player],card=hand[index],kind=card.species.formula;let zone=null,multiplier=1;if(kind==='蒸馏'){if(state.solids.length){log(state,'utility','蒸馏作废：场上存在沉淀，此牌弃置。');return finishUtility(state,player,index,{invalid:true})}zone='solution'}if(kind==='过滤')zone='solids';if(kind==='洗气'){zone='gases';multiplier=2}if(zone){const removed=state[zone].splice(0),mol=round2(removed.reduce((s,c)=>s+c.mol,0));removed.forEach(c=>state.discard.push({id:uid(),templateType:c.templateType,templateName:c.templateName}));const penalty=passDraw(state,player,Math.floor(mol)*multiplier);log(state,'utility',`${kind}清除 ${mol.toFixed(2)} mol，按溢出规则抽牌。`);return finishUtility(state,player,index,{penalty})}
 if(kind==='逆转'){state.direction*= -1;drawCards(state,player,1);log(state,'utility','方向逆转，出牌者抽 1 张。');return finishUtility(state,player,index,{reverse:true})}
 if(kind==='铀'){const elements=state.hands[player].map((c,i)=>({i,formula:c.species.formula,element:Object.keys(c.species.oxidationStates).find(e=>ELEMENT_ORDER.includes(e))})).filter(x=>x.element&&ELEMENT_ORDER.indexOf(x.element)<ELEMENT_ORDER.length-1);if(!elements.length){log(state,'utility','铀牌无效：手牌中没有可跃迁元素，此牌弃置。');return finishUtility(state,player,index,{invalid:true})}state.pendingUranium={player,utilityIndex:index};return {requiresChoice:'uranium',elements}}
 if(kind==='通氟'||kind==='加钠'){transformAll(state,kind==='通氟'?'max':'min');for(let p=0;p<state.hands.length;p++)drawCards(state,p,1);log(state,'utility',`${kind}已改变场上价态，所有玩家各抽 1 张并结束当前回合。`);const finished=finishUtility(state,player,index,{endTurn:true});if(finished.winner)return finished;advanceTurn(state);return {...finished,endTurn:true}}
 return finishUtility(state,player,index,{})}
function finishUtility(state,player,index,result){const [removed]=state.hands[player].splice(index,1);state.discard.push({id:uid(),templateType:'UTILITY',templateName:removed.species.formula});if(checkWinner(state,player))return {...result,winner:player};if(!result.endTurn)advanceTurn(state);return result}
function transformAll(state,extreme){for(const zone of ['solution','gases','solids']){const moved=[];for(let i=state[zone].length-1;i>=0;i--){const card=state[zone][i],mainElement=Object.keys(card.species.oxidationStates).find(e=>ELEMENT_ORDER.includes(e));if(!mainElement)continue;const candidates=Object.values(SPECIES_DB).filter(s=>s.template&&s.oxidationStates[mainElement]!==undefined);if(!candidates.length)continue;const target=candidates.reduce((best,s)=>extreme==='max'?(s.oxidationStates[mainElement]>best.oxidationStates[mainElement]?s:best):(s.oxidationStates[mainElement]<best.oxidationStates[mainElement]?s:best),candidates[0]);state[zone].splice(i,1);card.species={...target,oxidationStates:{...target.oxidationStates}};moved.push(card)}for(const card of moved)state[areaFor(card.species)].push(card)}}
export function chooseUraniumTarget(state,player,handIndex){const source=state.hands[player][handIndex];if(!source)throw Error('目标手牌不存在');const element=Object.keys(source.species.oxidationStates).find(e=>ELEMENT_ORDER.includes(e));const next=ELEMENT_ORDER[ELEMENT_ORDER.indexOf(element)+1];if(!next)throw Error('该元素已达升阶序列末端');const target=SPECIES_DB[URANIUM_SPECIES[next]];if(!target)throw Error('目标元素缺少铀牌价态映射');const original={species:source.species,templateName:source.templateName,mol:source.mol};source.species={...target,oxidationStates:{...target.oxidationStates}};state.uraniumEffects.push({cardId:source.id,player,original,remaining:5,skipFirst:true});state.uraniumTurns[player]=5;log(state,'utility',`${element}跃迁为 ${next}（${target.formula}），效果持续 5 回合。`);const {utilityIndex}=state.pendingUranium||{};if(Number.isInteger(utilityIndex)){const [utilityCard]=state.hands[player].splice(utilityIndex,1);if(utilityCard)state.discard.push({id:uid(),templateType:'UTILITY',templateName:utilityCard.species.formula})}state.pendingUranium=null;checkWinner(state,player);if(state.winner===null)advanceTurn(state);return {ok:true}}
export function advanceTurn(state){if(state.winner!==null)return;state.currentPlayer=(state.currentPlayer+state.direction+state.hands.length)%state.hands.length;if(state.currentPlayer===0)state.round++;state.actionPoints=BASE_ACTION_POINTS;state.burstTriggered=false;state.envSwitchAvailable=true;for(const effect of [...state.uraniumEffects]){if(effect.skipFirst){effect.skipFirst=false;continue}effect.remaining--;if(effect.remaining<=0){const card=state.hands[effect.player].find(c=>c.id===effect.cardId);if(card){card.species=effect.original.species;card.templateName=effect.original.templateName;card.mol=effect.original.mol}state.uraniumEffects.splice(state.uraniumEffects.indexOf(effect),1);state.uraniumTurns[effect.player]=0;log(state,'utility','铀牌跃迁效果到期，物种恢复。')}}state.uraniumTurns[state.currentPlayer]=Math.max(0,state.uraniumTurns[state.currentPlayer]-1);if(state.env.atmosphere==='air'){const result=resolveChain(state,{passive:true});if(result.events.length)log(state,'passive','空气氛围触发被动氧化，未计入行动奖励。')}}
export function endTurn(state){advanceTurn(state);return state.currentPlayer}
export function checkWin(state,player){return checkWinner(state,player)}

function projectedOverflow(state,mol){return solutionMol(state)+mol>MAX_SOLUTION_MOL}
function estimateAction(state,player,card,mol){
 const before=state.hands[player].length;
 const risk=projectedOverflow(state,mol)?-10000:(solutionMol(state)+mol>12?-25:0);
 let reactionPotential=card.templateType==='UTILITY'?0:Math.min(5,mol*2);
 if(card.templateType!=='UTILITY') for(const reaction of REDOX_REACTIONS){const matches=reaction.oxidant===card.species.formula||reaction.reductant===card.species.formula;if(matches){const partner=reaction.oxidant===card.species.formula?reaction.reductant:reaction.oxidant;const available=state.solution.concat(state.gases,state.solids).filter(c=>c.species.formula===partner).reduce((sum,c)=>sum+c.mol,0);if(available>0)reactionPotential+=Math.min(30,available*reaction.environmentCoef+mol*reaction.oxidantCoef+mol*reaction.reductantCoef)}}
 const splitBonus=0;
 const win=mol>=card.mol&&before===1?5000:0;
 const passive=state.env.atmosphere==='air'&&card.species.charge===0?-4:0;
 const utility={蒸馏:8,过滤:7,洗气:7,逆转:5,铀:6,通氟:9,加钠:9}[card.species.formula]||0;
 return win+risk+reactionPotential+splitBonus+passive+(card.templateType==='UTILITY'?utility:0);
}
export function chooseAIEnvironment(state,player){
 const current=state.env.ph==='acid'?0:1;
 const options=[{ph:state.env.ph,atmosphere:state.env.atmosphere},{ph:current?'acid':'base',atmosphere:state.env.atmosphere},{ph:state.env.ph,atmosphere:state.env.atmosphere==='air'?'inert':'air'}];
 const scored=options.map(option=>{let score=0;if(option.ph==='acid')score+=state.solution.some(c=>c.species.formula.includes('MnO4')||c.species.formula.includes('Cr2O7'))?4:0;if(option.atmosphere==='inert')score+=state.solution.length>5?3:0;return {option,score}}).sort((a,b)=>b.score-a.score);return scored[0].option;
}
export function chooseAIAction(state,player){
 const hand=state.hands[player];let best=null;
 for(let i=0;i<hand.length;i++){
  const card=hand[i];if(card.templateType==='UTILITY'){if(state.actionPoints<1)continue;
   const score=estimateAction(state,player,card,0);if(!best||score>best.score)best={type:'utility',index:i,score};continue;
  }
  const max=Math.min(card.mol,state.actionPoints);
  for(let mol=.01;mol<=max+.0001;mol=round2(mol+.01)){
   const score=estimateAction(state,player,card,round2(mol));
   if(!best||score>best.score||(score===best.score&&actionMolIsLarger(mol,best.mol)))best={type:'card',index:i,mol:round2(mol),score};
  }
 }
 return best;
}
function actionMolIsLarger(mol,current){return typeof current!=='number'||mol>current}
export function aiTakeTurn(state,player){
 if(state.currentPlayer!==player)throw Error('AI回合顺序错误');
 let env={ph:state.env.ph,atmosphere:state.env.atmosphere},actions=[],guard=0;
 if(state.envSwitchAvailable){env=chooseAIEnvironment(state,player);setEnvironment(state,env.ph,env.atmosphere)}
 while(state.currentPlayer===player&&state.winner===null&&state.actionPoints>=.01&&guard++<20){
  const action=chooseAIAction(state,player);if(!action)break;
  let result=action.type==='utility'?playUtility(state,player,action.index):playCard(state,player,state.hands[player][action.index].id,action.mol);
  if(result?.requiresChoice==='uranium'){const target=result.elements?.[0]?.i;if(Number.isInteger(target))result=chooseUraniumTarget(state,player,target);else break}
  actions.push({action,result});
 }
 if(state.currentPlayer===player&&state.winner===null)advanceTurn(state);
 return {actions,environment:env};
}
