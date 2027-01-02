import type {GameState,Phase} from './types.ts';
import {ELEMENT_ORDER,URANIUM_SPECIES} from './chem-data.ts';
import {REDOX_REACTIONS,HALF_REACTIONS,combineHalfReactions} from './half-reactions.ts';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AIR_CANDIDATES,uraniumElement,chooseAIEnvironment,maxSafeMol,availableActions,chooseUraniumTarget,maxInitialHand,validateInitialDeal,aiCandidates,drawCards,resolveChain,projectedSolutionMol,createGame,makeCard,playCard,playUtility,endTurn,solutionMol,aiTakeTurn,chooseAIAction,setEnvironment,findBestReaction,normalizeSpeciesForEnvironment} from './engine.ts';
import {REVERSIBLE_FORMS,TEMPLATE_COUNTS,TEMPLATE_WHITELIST,MANUAL_ONLY_SPECIES,SPECIAL_REACTIONS,round2} from './chem-data.ts';
import {handGroups} from '../client/hand-view.ts';
import {localTransport} from '../client/transport.ts';
assert.equal(createGame().settings.initialHand,5);
const deals=[[2,25,150],[4,25,100],[8,25,0],[9,22,2],[10,20,0],[11,18,2],[12,16,8]];
for(const [players,limit,remaining] of deals){
 assert.equal(maxInitialHand(players),limit);
 const game=createGame(players,limit);
 assert.equal(game.deck.length,remaining);
 assert(game.hands.every(h=>h.length===limit));
 assert.equal(new Set(game.hands.flat().map(c=>c.id)).size,players*limit);
 assert.equal(game.settings.initialHand,limit);
 for(const invalid of [limit+1,3,4.5,NaN])assert.throws(()=>createGame(players,invalid),/起手/);
 if(remaining===0){
  assert.equal(drawCards(game,0,1),0);
  assert.equal(game.hands[0].length,limit);
  game.hands[0][0]=makeCard('Na+');
  playCard(game,0,game.hands[0][0].id,1);
  assert.equal(drawCards(game,1,1),1);
  assert.equal(game.hands[1].length,limit+1);
 }
}
assert.throws(()=>validateInitialDeal(8,25,199),/仅剩 199/);
assert.throws(()=>validateInitialDeal(4,5,19),/仅剩 19/);
// Simulate an actual short deck, not just an out-of-range form submission.
const originalFe=TEMPLATE_COUNTS.element.Fe;
try{
 TEMPLATE_COUNTS.element.Fe--;
 assert.throws(()=>createGame(8,25),/仅剩 199/);
}finally{TEMPLATE_COUNTS.element.Fe=originalFe}
const large=createGame(8,25,{atmosphere:'inert'});
large.hands[1]=Array.from({length:25},()=>makeCard('MnO4-'));
const aiMols=()=>Array.from(aiCandidates(large,1),a=>a.type==='card'?a.mol:NaN).sort((a,b)=>a-b);
assert.deepEqual(aiMols(),[.01,.1,.5,1]);
large.solution=[makeCard('Fe2+',1.85)];
assert.deepEqual(aiMols(),[.01,.1,.37,.5,1]);
large.solution=[makeCard('Fe2+',1.86)];
assert.deepEqual(aiMols(),[.01,.1,.37,.38,.5,1]);
large.solution=[makeCard('Na+',14.63)];
assert.deepEqual(aiMols(),[.01,.1,.37]);
const safeAction=chooseAIAction(large,1);assert(safeAction.type==='card');assert.equal(safeAction.mol,.37);
large.solution=[makeCard('Na+',15)];
assert.equal(chooseAIAction(large,1),null);
large.hands[1]=[makeCard('Fe2+')];
large.solution=[makeCard('MnO4-',.07)];
assert(aiMols().includes(.35));
large.env.ph='base';
large.solution=[makeCard('Na+',14.63)];
large.hands[1]=[makeCard('Cr2O7^2-')];
assert.deepEqual(aiMols(),[.01,.1,.18]);
large.hands[1]=[makeCard('Fe3+')];
assert.deepEqual(aiMols(),[.01,.1,.5,1]);
large.env.ph='acid';
large.hands[1]=Object.values(TEMPLATE_WHITELIST).flat().slice(0,25).map(f=>makeCard(f));
large.solution=[];
assert.equal(Array.from(aiCandidates(large,1)).length,100);
large.solution=[makeCard('Fe2+',1.85),makeCard('MnO4-',.26),makeCard('I-',.75),makeCard('Na+',1)];
large.solids=[makeCard('Fe',.33),makeCard('I2',.21)];
large.gases=[makeCard('Cl2',.62),makeCard('O2',.15)];
const candidateCount=Array.from(aiCandidates(large,1)).length;
assert(candidateCount<500);
const begin=performance.now();
for(let i=0;i<100;i++)assert(chooseAIAction(large,1));
console.log('起手边界通过',deals,'25 张不同手牌 AI 候选数',candidateCount,'100 次决策耗时 ms',Math.round(performance.now()-begin));
const autoReactions=combineHalfReactions();
const sulfurChlorine=autoReactions.find(r=>r.oxidant==='Cl2'&&r.reductant==='SO2'&&r.environment==='acid');
assert.ok(sulfurChlorine,'酸性 SO2/Cl2 半反应必须自动组合');
assert.equal(sulfurChlorine.deltaE,1.19);
assert.deepEqual(sulfurChlorine.reactants,[{species:'Cl2',coef:1},{species:'SO2',coef:1},{species:'H2O',coef:2}]);
assert.deepEqual(sulfurChlorine.products,[{species:'Cl-',coef:2},{species:'SO4^2-',coef:1},{species:'H+',coef:4}]);
assert.equal(sulfurChlorine.environmentProductCoef,4);
const sulfurCase=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});sulfurCase.gases=[makeCard('SO2',.67),makeCard('Cl2',.67)];assert.equal(findBestReaction(sulfurCase)?.reaction.id,sulfurChlorine.id);
const gasMerge=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});gasMerge.gases=[makeCard('SO2',.20)];gasMerge.hands[0][0]=makeCard('SO2',.40);playCard(gasMerge,0,gasMerge.hands[0][0].id,.40);assert.equal(gasMerge.gases.length,1);assert.equal(gasMerge.gases[0].mol,.60);assert.equal(gasMerge.solution.length,0);
const waterOnly=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});waterOnly.solution=[makeCard('H2O',20)];assert.equal(solutionMol(waterOnly),0);
const waterAtCapacity=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});waterAtCapacity.solution=[makeCard('Fe2+',15)];waterAtCapacity.hands[0][0]=makeCard('H2O',.01);const waterPlay=playCard(waterAtCapacity,0,waterAtCapacity.hands[0][0].id,.01);assert.equal(waterPlay.burst,undefined);assert.equal(solutionMol(waterAtCapacity),15);
const html=await readFile(new URL('../../index.html',import.meta.url),'utf8');const ui=await readFile(new URL('../client/ui/table.ts',import.meta.url),'utf8');assert.ok(!html.includes('电子的流向，由你决定。'));assert.ok(html.indexOf('id="rules-btn"')<html.indexOf('id="settings-btn"')&&html.indexOf('id="settings-btn"')<html.indexOf('id="end-turn"'));assert.match(ui,/function cancelSetup\(/);assert.match(ui,/function abandonToStart\(/);assert.match(ui,/当前对局仍保留/);
const intentState=createGame(2,5,{aiCount:1,atmosphere:'inert'});const originalPlayer=intentState.currentPlayer;const intentResult=localTransport.dispatch(intentState,{type:'set-environment',ph:'base',atmosphere:'inert'});assert.equal(intentState.env.ph,'acid');assert.equal(intentResult.state.env.ph,'base');assert.equal(localTransport.deserialize(localTransport.serialize(intentResult.state)).hands.length,2);assert.equal(originalPlayer,0);
assert.ok(HALF_REACTIONS.length>=60);
assert.ok(autoReactions.length>39&&autoReactions.length===REDOX_REACTIONS.length);
for(const [oxidant,reductant,environment] of [['MnO4-','I-','acid'],['Cl2','Fe2+','acid'],['Cr2O7^2-','I-','acid'],['NO3-','Fe2+','acid'],['CrO4^2-','Fe(OH)2','base']]) assert.ok(autoReactions.some(r=>r.oxidant===oxidant&&r.reductant===reductant&&r.environment===environment));

for(const players of [2,4,12]){const s=createGame(players,5,{aiCount:players-1});assert.equal(s.hands.length,players);assert.equal(s.hands.flat().length,players*5);assert.equal(s.deck.length+players*5,200);assert.equal(s.players.filter(p=>p.isAI).length,players-1)}
assert.equal(round2(.1+.2),.3);
for(const [source,target] of [['Fe3+','Fe(OH)3'],['Cu2+','Cu(OH)2'],['Mg2+','Mg(OH)2'],['Ag+','Ag2O']]){const baseState=createGame(2,5,{aiCount:1,ph:'base',atmosphere:'inert'});baseState.solution=[makeCard(source,.8)];normalizeSpeciesForEnvironment(baseState);assert.equal(baseState.solution.length,0,`${source} leaves solution in base`);assert.equal(baseState.solids[0].species.formula,target);assert.equal(solutionMol(baseState),0)}
const aluminate=createGame(2,5,{aiCount:1,ph:'base',atmosphere:'inert'});aluminate.solution=[makeCard('Al3+',.8)];normalizeSpeciesForEnvironment(aluminate);assert.equal(aluminate.solids.length,0);assert.equal(aluminate.solution[0].species.formula,'Al(OH)4-');assert.equal(aluminate.solution[0].species.state,'aqueous');
const alkaliCapacity=createGame(2,5,{aiCount:1,ph:'base',atmosphere:'inert'});alkaliCapacity.solution=[makeCard('Fe3+',15)];normalizeSpeciesForEnvironment(alkaliCapacity);assert.equal(solutionMol(alkaliCapacity),0);assert.equal(alkaliCapacity.solids[0].mol,15);
const customMol=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});customMol.hands[0][0]=makeCard('Fe2+',.8);playCard(customMol,0,customMol.hands[0][0].id,.37);assert.equal(customMol.actionPoints,round2(1-.37));assert.equal(customMol.solution[0].mol,.37);
for(const h of HALF_REACTIONS.filter(h=>h.environment==='base'&&['Fe','Cu','Mg','Mn','Cr','Ag','Al','Zn'].includes(h.element))){assert.ok(!['Fe3+','Fe2+','Cu2+','Mg2+','Mn2+','Cr3+','Ag+','Al3+','Zn2+'].includes(h.from),`unstable alkaline from ${h.id}`);assert.ok(!['Fe3+','Fe2+','Cu2+','Mg2+','Mn2+','Cr3+','Ag+','Al3+','Zn2+'].includes(h.to),`unstable alkaline to ${h.id}`)}
let s=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});s.solution.push(makeCard('Fe2+',1,'Fe'));s.hands[0][0]=makeCard('MnO4-',1,'Mn_mO_n');const r=playCard(s,0,s.hands[0][0].id,.01);assert.ok(r.events.length);assert.ok(r.totalConsumed>=.14);assert.ok(s.logs.some(x=>x.text.includes('H+')));
const chainState = createGame(2, 5, {ph: 'acid', atmosphere: 'inert'});
chainState.solution.push(makeCard('Fe2+', 1), makeCard('ClO3-', 1));
const chainCard = makeCard('MnO4-', 1);
chainState.hands[0][0] = chainCard;
const chain = playCard(chainState, 0, chainCard.id, .01);
assert.deepEqual(chain.events.map(event => event.reaction.oxidant), ['MnO4-', 'ClO3-']);
assert.ok(chain.events.every(event => event.environmentMol > 0));
assert.equal(chain.totalConsumed, round2(chain.events.reduce((sum, event) => sum + event.totalConsumed, 0)));
let env=createGame(2,4,{aiCount:1});assert.equal(setEnvironment(env,'base','inert'),true);assert.equal(env.env.ph,'base');assert.equal(env.env.atmosphere,'inert');assert.equal(env.envSwitchAvailable,false);
let base=createGame(2,5,{aiCount:1,ph:'base',atmosphere:'inert'});base.solution.push(makeCard('CrO4^2-',1,'Cr_mO_n'),makeCard('Fe2+',1,'Fe'));assert.ok(base.logs);const cr=REDOX_REACTIONS.find(x=>x.oxidant==='CrO4^2-');assert.ok(cr);
let burst=createGame(2,5,{atmosphere:'inert'});burst.hands[0][0]=makeCard('Fe2+',1,'Fe');burst.solution.push(makeCard('Fe2+',15,'Fe'));const b=playCard(burst,0,burst.hands[0][0].id,1);assert.equal(b.burst,true);assert.equal(burst.solution.length,0);assert.equal(burst.currentPlayer,1);
let order=createGame(4,4,{aiCount:3,atmosphere:'inert'});assert.equal(order.currentPlayer,0);order.hands[0][0]=makeCard('逆转',1,'逆转');playUtility(order,0,0);assert.equal(order.direction,-1);assert.equal(order.currentPlayer,0);endTurn(order);assert.equal(order.currentPlayer,3);
let overflow=createGame(4,4,{aiCount:3,atmosphere:'inert'});overflow.hands=overflow.hands.map(h=>h.map(()=>makeCard('Na+')));overflow.hands[0][0]=makeCard('洗气',1,'洗气');overflow.gases=[makeCard('Cl2',13,'Cl')];const wash=playUtility(overflow,0,0);assert.equal(wash.penalty.reduce((sum,x)=>sum+x.count,0),20);assert.deepEqual(wash.penalty.map(x=>x.count),[5,5,5,5]);
for(const kind of ['蒸馏','过滤','洗气','逆转','通氟','加钠','铀']){const f=createGame(2,5,{aiCount:1,atmosphere:'inert'});f.hands[0][0]=makeCard(kind,1,kind);if(kind==='蒸馏')f.solution.push(makeCard('Fe2+',1,'Fe'));if(kind==='过滤')f.solids.push(makeCard('Fe',1,'Fe'));if(kind==='洗气')f.gases.push(makeCard('Cl2',1,'Cl'));if(kind==='铀')f.hands[0][1]=makeCard('Fe2+',1,'Fe');const result=playUtility(f,0,0);if(kind==='铀'){assert.equal(result.requiresChoice,'uranium');}else assert.ok(result)}
const aiCase = createGame(2, 5, {aiCount: 1, atmosphere: 'inert'});
aiCase.hands[1] = [makeCard('Fe2+', 1), makeCard('Fe2+', 1)];
endTurn(aiCase);
const split = chooseAIAction(aiCase, 1);
assert.equal(split.type, 'card');
assert.equal(split.mol, aiCase.hands[1][split.index].mol);
const fixedTurn = aiTakeTurn(aiCase, 1);
assert.ok(fixedTurn.actions.length >= 1);
assert.equal(aiCase.currentPlayer, 0);

const simulations = [];
for (const players of [2, 4, 12]) {
  const game = createGame(players, 5, {aiCount: players - 1, atmosphere: 'inert'});
  // Keep the AI turn-order fixture independent of randomly drawn reaction pairs and utilities.
  game.hands = game.hands.map(hand => hand.map(() => makeCard('Fe2+', 1)));
  const stats = {players, turns: 0, aiTurns: 0, actions: 0, utilityActions: 0};
  while (stats.turns < 20 && game.winner === null) {
    const player = game.currentPlayer;
    if (game.players[player].isAI) {
      const {actions, environment} = aiTakeTurn(game, player);
      assert.deepEqual(environment, game.env);
      assert.ok(actions.length <= 20);
      stats.aiTurns++;
      stats.actions += actions.length;
      stats.utilityActions += actions.filter(entry => entry.action.type === 'utility').length;
    } else {
      endTurn(game);
    }
    assert.ok(game.winner !== null || game.currentPlayer !== player);
    assert.ok(solutionMol(game) <= 15);
    stats.turns++;
  }
  assert.ok(stats.aiTurns > 0);
  simulations.push(stats);
}

const gameAt=(ph:Phase)=>{const s=createGame(2,5,{aiCount:0,ph,atmosphere:'inert'});s.hands[1]=s.hands[1].map(()=>makeCard('Na+'));return s};
const displaced=gameAt('acid');
displaced.solution=[makeCard('SO2',.37)];displaced.gases=[makeCard('SO2',.30)];
assert.equal(resolveChain(displaced).events.length,0);
assert.equal(displaced.solution.length,0);
assert.deepEqual(displaced.gases.map(c=>c.mol),[.67]);
const switching=gameAt('acid');
switching.solution=[makeCard('Cr2O7^2-',8)];
setEnvironment(switching,'base','inert');
assert.equal(switching.currentPlayer,1);assert.equal(solutionMol(switching),0);
const pair=gameAt('acid');
pair.gases=[makeCard('SO2',.6),makeCard('SO2',.4)];
pair.hands[0][0]=makeCard('Cl2');
const top=pair.deck.at(-7).id,deckLength=pair.deck.length;
const reaction=playCard(pair,0,pair.hands[0][0].id,1);
assert.equal(reaction.events.length,1);
const event=reaction.events[0];
assert.deepEqual([event.deltaE,event.waterMol,event.environmentProduced,event.environmentMol,reaction.totalConsumed],[1.19,2,4,0,6]);
assert.equal(pair.actionPoints,2);assert.equal(reaction.reward,2);
assert.equal(pair.gases.length,0);
assert.deepEqual(pair.solution.map(c=>[c.species.formula,c.mol]),[['Cl-',2],['SO4^2-',1]]);
assert.equal(solutionMol(pair),3);
assert.equal(pair.deck.at(-1).id,top);
assert.equal(pair.deck.length,deckLength+3-6);
assert(pair.logs.some(l=>l.text.includes('生成 H+ 4.00 mol')&&l.text.includes('消耗 H2O 2.00 mol')));
const over=gameAt('acid');
over.solution=[makeCard('Na+',14)];
over.gases=[makeCard('Cl2'),makeCard('SO2')];
assert.equal(resolveChain(over).burst,true);
assert.equal(over.currentPlayer,1);assert.equal(over.solution.length,0);

const forms={'Fe3+':'Fe(OH)3','Fe2+':'Fe(OH)2','Cu2+':'Cu(OH)2','Mg2+':'Mg(OH)2','Mn2+':'Mn(OH)2','Cr3+':'Cr(OH)3','Ag+':'Ag2O','Al3+':'Al(OH)4-','Zn2+':'Zn(OH)4^2-'};
for(const [source,target] of Object.entries(forms)){
 const x=gameAt('acid');
 x.solution=[makeCard(source,.37),makeCard(source,.43),makeCard('H2O',40),makeCard('OH-',50),makeCard('H+',40),makeCard('K+',5),makeCard('Na+',9)];
 setEnvironment(x,'base','inert');
 assert.equal(x.actionPoints,1);assert.equal(x.deck.length,190);
 assert(x.logs.some(l=>l.text.includes('极碱沉淀/络合形态转换')));
 const complex=['Al3+','Zn2+'].includes(source);
 const cards=(complex?x.solution:x.solids).filter(c=>c.species.formula===target);
 assert.equal(cards.length,1);assert.equal(cards[0].mol,source==='Ag+'?.4:.8);
 assert(!x.solution.some(c=>c.species.formula===source));
 assert.equal(solutionMol(x),complex?14.8:14);
 assert.equal(normalizeSpeciesForEnvironment(x),0);
 assert(autoReactions.some(r=>r.environment==='base'&&[r.oxidant,r.reductant].includes(target)),target);
}
for(const r of autoReactions.filter(x=>x.environment==='base')){
 for(const p of [...r.reactants,...r.products])assert(!Object.hasOwn(forms,p.species),r.name);
}
const limit=gameAt('base');
limit.solution=[makeCard('Na+',15)];
const metal=limit.hands[0][0]=makeCard('Mg2+');
assert.equal(projectedSolutionMol(limit,metal.species,.37),15);
assert(!playCard(limit,0,metal.id,.37).burst);
assert.equal(limit.solids[0].mol,.37);assert.equal(limit.actionPoints,.63);
const al=limit.hands[0][1]=makeCard('Al3+');
assert(playCard(limit,0,al.id,.01).burst);

for(const ph of ['acid','base'] as const){
 for(const [a,b] of [['SO2','Cl2'],['H2S','Cl2'],['MnO4-','I-'],['Cr2O7^2-','Fe2+'],['NO3-','Fe2+'],['ClO-','I-'],['O2','Fe2+']]){
  const x=gameAt(ph);
  for(const f of [a,b]){
   const c=makeCard(f);
   x[c.species.state==='gas'?'gases':'solution'].push(c);
  }
  const best=findBestReaction(x);
  assert(best?.deltaE>0,[ph,a,b].join(' '));
  if(ph==='base'&&a==='Cr2O7^2-')assert.equal(best.deltaE,.43);
  if(ph==='base'&&a==='O2')assert.equal(best.deltaE,.96);
 }
}
const silver=autoReactions.find(r=>r.environment==='base'&&r.oxidant==='Ag2O'&&r.reductant==='Zn');
assert.equal(silver.products.find(p=>p.species==='Ag').coef,2);
assert.equal(silver.waterCoef,1);
for(const f of MANUAL_ONLY_SPECIES)assert(!Object.values(TEMPLATE_WHITELIST).flat().includes(f));
for(const [f,[product,n]] of Object.entries(SPECIAL_REACTIONS)){
 const x=gameAt('acid');x.solids=[makeCard(f)];
 normalizeSpeciesForEnvironment(x);
 if(f==='CrO3'){
  assert.deepEqual([product,n],['CrO4^2-',1]);
  assert.deepEqual(x.solution.map(c=>[c.species.formula,c.mol]),[['Cr2O7^2-',.5]]);
 }else{
  assert.equal(x.solution[0].species.formula,product);assert.equal(x.solution[0].mol,n);
 }
}
// Keep the stack at exactly 0.80 mol. A random second Fe²⁺ would make 0.81 legal.
const invalid=gameAt('acid');invalid.hands[0]=[makeCard('Fe2+',.8),makeCard('Na+')];
for(const n of [NaN,Infinity,0,-1,.009,.123,.81,999,'0.37'])assert.throws(()=>playCard(invalid,0,invalid.hands[0][0].id,n));
assert.equal(invalid.actionPoints,1);
for(const kind of ['通氟','加钠']){
 const x=gameAt('base');x.hands[0]=[makeCard(kind)];
 playUtility(x,0,0);assert.equal(x.winner,0);
}
console.log('self-test passed',JSON.stringify({
 halfReactions:HALF_REACTIONS.length,autoReactions:autoReactions.length,
 chain:chain.events.length,burst:b.burst,ai:simulations,stableForms:Object.keys(forms).length,
 sulfurChlorine,commonPairs:14
},null,2));

import {recordsCSV} from './records.ts';
import {UTILITY_CARDS} from './chem-data.ts';
for(const rx of REDOX_REACTIONS){
 assert.equal(rx.oxHalf.coefficients['e-'],-rx.oxHalf.n);
 assert.equal(rx.redHalf.coefficients['e-'],rx.redHalf.n);
 assert.equal(rx.n%rx.redHalf.n,0);assert.equal(rx.n%rx.oxHalf.n,0);
 const net:Record<string,number>={};
 for(const h of [rx.oxHalf,rx.redHalf])for(const [k,v] of Object.entries(h.coefficients))
  net[k]=(net[k]||0)+v*rx.n/h.n;
 for(const p of rx.reactants)net[p.species]-=p.coef;
 for(const p of rx.products)net[p.species]+=p.coef;
 assert(Object.values(net).every(x=>x===0),rx.name);
}
for(const dose of [1,.01]){
 const g=createGame(4,5,{atmosphere:'inert'});
 g.solution=[makeCard('Fe2+',5)];
 g.hands[0][0]=makeCard('MnO4-');
 const out=playCard(g,0,g.hands[0][0].id,dose);
 assert.equal(out.electronTransfer,5*dose);assert.equal(out.reward,5*dose);
 assert.equal(g.actionPoints,round2(1-dose+5*dose));
 assert.equal(out.totalConsumed,round2(14*dose));
 assert.equal(out.penalty.reduce((n,p)=>n+p.count,0),Math.floor(14*dose));
 const log=g.logs.find(l=>l.type==='reaction');
 assert.equal(log.consumed['H+'],8*dose);assert.equal(log.produced.H2O,4*dose);
 assert.equal(log.oxHalf.from,'Fe2+');assert.equal(log.redHalf.from,'MnO4-');
 assert.equal(log.playedMol,dose);assert.equal(log.groups,dose);
 const csv=recordsCSV(g.logs,()=> '姓名,"A"');
 assert(csv.startsWith('\uFEFF')&&csv.includes('"姓名,""A"""')&&csv.includes(log.totalEquation)&&csv.includes(log.oxHalf.equation));
 console.log('MnO4- mol / totalConsumed / electronTransfer / reward',dose,out.totalConsumed,out.electronTransfer,out.reward);
}
assert.equal(chain.electronTransfer,round2(chain.events.reduce((n,e)=>n+e.reaction.n*e.groups,0)));
assert.equal(chainState.actionPoints,round2(.99+Math.min(5,chain.electronTransfer)));
{
 const g=gameAt('acid');
 g.gases=[makeCard('Cl2',4),makeCard('SO2',4)];
 const passive=resolveChain(g,{passive:true});
 assert.equal(passive.electronTransfer,8);assert.equal(passive.reward,0);
 assert.equal(g.actionPoints,1);assert(g.logs.some(l=>l.passive&&l.oxHalf));
 const x=gameAt('acid');
 x.gases=[makeCard('Cl2',4),makeCard('SO2',4)];
 x.hands[0][0]=makeCard('Na+');
 const capped=playCard(x,0,x.hands[0][0].id,1);
 assert.equal(capped.reward,5);assert.equal(capped.electronTransfer,8);
}
for(const kind of ['Cl2','通氟']){
 const g=gameAt('acid');g.solution=[makeCard('Na+',15)];
 g.gases=[makeCard('SO2',1)];g.hands[0]=[makeCard(kind)];
 const out=playCard(g,0,g.hands[0][0].id,1);
 assert(out.burst,kind);assert.equal(g.winner,null);assert.equal(g.currentPlayer,1);
 assert.equal(g.actionPoints,1);assert.equal(g.solution.length,0);
 assert(g.logs.some(l=>l.type==='burst'&&l.reward===0));
}
const snap=(g:GameState)=>({hands:g.hands.map(h=>h.length),deck:g.deck.length,
 zones:(['solution','gases','solids'] as const).map(k=>g[k].map(c=>c.species.formula+' '+c.mol).join(','))});
for(const kind of UTILITY_CARDS){
 const g=createGame(3,5,{aiCount:0,atmosphere:'inert'});
 for(const hand of g.hands.slice(1))hand.forEach((c,i)=>hand[i]=makeCard('Cu'));
 g.hands[0][0]=makeCard(kind);g.hands[0][1]=makeCard('Fe2+');
 g.solution=[makeCard('Fe2+',2)];g.gases=[makeCard('Cl2',1)];
 if(kind!=='蒸馏')g.solids=[makeCard('Cu',2)];
 const initial=snap(g),ids=g.hands.map(h=>h.map(c=>c.id));
 assert.equal(availableActions(g,0).filter(a=>a.type==='env'&&!a.reason).length,4);
 setEnvironment(g,'acid','inert');
 assert(availableActions(g,0).some(a=>a.index===0&&a.type==='utility'&&!a.reason));
 assert.equal(availableActions(g,1).length,0);
 playUtility(g,0,0);
 if(kind==='铀'){
  assert.equal(g.solids.at(-1).uraniumRemaining,5);assert.equal(g.solids.at(-1).id,ids[0][0]);
  assert.equal(g.actionPoints,0);
  assert(availableActions(g,0).some(a=>a.type==='target'&&a.index===0));
  assert.throws(()=>endTurn(g));assert.throws(()=>playUtility(g,0,0));
  chooseUraniumTarget(g,0,0);assert.equal(g.solids.at(-1).uraniumRemaining,4);
 }
 const after=snap(g),mass=['通氟','加钠'].includes(kind),reverse=kind==='逆转';
 const draws=mass?[1,1,1]:reverse?[1,0,0]:kind==='铀'?[0,0,0]:[0,2,0];
 assert.deepEqual(after.hands,draws.map((n,i)=>n+(i?5:4)));
 assert.equal(after.deck,initial.deck-draws.reduce((n,x)=>n+x,0));
 assert.equal(g.currentPlayer,reverse?0:1);assert.equal(g.actionPoints,reverse?0:1);
 assert(!g.logs.some(l=>l.reward>0));
 for(let i=0;i<3;i++){
  const kept=ids[i].slice(i?0:1);
  assert.deepEqual(g.hands[i].slice(0,kept.length).map(c=>c.id),kept);
 }
 if(kind==='铀')assert.equal(after.zones[2],initial.zones[2]+',铀 1');
 else if(!mass)assert.deepEqual(after.zones,initial.zones.map((z,i)=>kind===['蒸馏','洗气','过滤'][i]?'':z));
 else assert.notDeepEqual(after.zones,initial.zones);
 console.log(kind,JSON.stringify(initial),'→',JSON.stringify(after));
}
{
 const g=gameAt('acid');g.hands[0]=[makeCard('MnO4-'),makeCard('洗气')];g.solution=[makeCard('Fe2+',1.85)];
 g.envSwitchAvailable=false;g.actionPoints=.7;
 const actions=availableActions(g,0);
 assert(actions.some(a=>a.mol===.37&&!a.reason));assert(actions.some(a=>a.mol===.7&&!a.reason));
 assert(actions.some(a=>a.type==='utility'&&a.reason));assert(actions.some(a=>a.type==='end'&&!a.reason));
 assert.equal(availableActions(g,1).length,0);
}

{
 const g=gameAt('base');
 g.solids=[makeCard('Fe(OH)2',3)];g.hands[0][0]=makeCard('CrO4^2-');
 const out=playCard(g,0,g.hands[0][0].id,1);
 assert.equal(out.events[0].produced['OH-'],2);assert.equal(out.events[0].consumed.H2O,4);
 assert.equal(out.totalConsumed,6);assert.equal(out.electronTransfer,3);
 assert.equal(out.reward,3);assert.equal(g.actionPoints,3);
 console.log('CrO4^2- + Fe(OH)2: 2 OH- generated, 3 mol e-, +3.00 mol');
}

{
 const g=createGame(2,25);
 const cards=g.hands[0]=Array.from({length:25},()=>makeCard('Fe2+'));
 cards[0].mol=.37;cards[1].mol=.63;
 const original=structuredClone(cards);
 const stack=handGroups(g,0);
 assert.equal(stack.length,1);assert.equal(stack[0].mol,24);
 assert.deepEqual(stack[0].entries.map(({index,card})=>[index,card.id]),cards.map((c,i)=>[i,c.id]));
 assert.deepEqual(cards,original);
 cards[2]=makeCard('Fe3+');
 cards[3].species={...cards[3].species,state:'solid'};
 cards[4]=makeCard('铀');cards[5]=makeCard('铀');
 const groups=handGroups(g,0);
 assert.equal(groups.length,5);
 assert.equal(groups.flatMap(x=>x.entries).length,25);
 assert.deepEqual(handGroups({hands:[{count:25}]},0),[]);
 console.log('Hand groups passed: 25 real IDs, amount, phase, charge, uranium, utilities, privacy');
}

function finishChoices(s:GameState){
 let count=0;
 while(s.pendingUranium){
  assert(++count<=2*s.hands.length);
  const q=s.pendingUranium;
  const option=availableActions(s,q.player)[0];
  assert(option&&option.type==='target');
  chooseUraniumTarget(s,q.player,option.index);
 }
 return count;
}
import {bombPair,canBlock,atomShift} from './bomb.ts';
import {dispatchIntent,nextAIIntent} from './engine.ts';
import {studyFor} from '../client/ui/card-study.ts';
import {SPECIES_DB} from './chem-data.ts';
{
 const cards=(...f:string[])=>f.map(name=>makeCard(name));
 const pair=()=>cards('加钠','通氟');
 const setup=()=>{
  const s=createGame(4,5,{aiCount:0,atmosphere:'inert'});
  s.hands=s.hands.map(()=>cards('Fe2+','Cu+','蒸馏'));
  s.hands[0].push(...pair());
  setEnvironment(s,'acid','inert');s.actionPoints=2;
  s.solution=[makeCard('Na+',9)];s.gases=[makeCard('O2',4)];s.solids=[makeCard('Fe',6)];
  return s;
 };
 for(const uranium of [false,true]){
  const g=setup(),intent={type:'bomb' as const,player:0,...bombPair(g.hands[0])};
  assert(availableActions(g,0).some(a=>a.type==='bomb'&&!a.reason));
  assert.equal(nextAIIntent(g).type,'bomb');
  assert.throws(()=>dispatchIntent(g,{...intent,player:2}));
  assert.throws(()=>dispatchIntent(g,{...intent,sodiumId:g.hands[1][0].id}));
  assert.throws(()=>dispatchIntent({...g,actionPoints:1.99},intent));
  assert.throws(()=>dispatchIntent({...g,envSwitchAvailable:true},intent));
  if(uranium){
   const u=makeCard('铀');u.uraniumRemaining=5;u.species.state='solid';g.solids.push(u);
  }
  const {state:s,result}=dispatchIntent(g,intent);
  assert(typeof result==='object');
  if(uranium){
   assert.equal(s.pendingUranium?.mode,'up');assert.equal(s.currentPlayer,0);
   assert.equal(s.solids.length,0);assert.equal(finishChoices(s),8);
  }else{assert.equal(result.reward,0);assert.equal(result.electronTransfer,0)}
  assert.deepEqual(snap(s),{hands:[4,4,4,4],deck:176,zones:['','','']});
  assert.equal(s.burstCount,0);assert.equal(s.currentPlayer,1);assert.equal(s.winner,null);
  assert(!s.solids.some(c=>c.uraniumRemaining)&&!s.pendingUranium);
  assert.equal(s.logs.filter(l=>l.bomb?.kind==='draw').length,4);
  assert.equal(s.logs.find(l=>l.bomb?.kind==='clear').playedMol,2);
  assert(!s.hands.flat().some(c=>[intent.sodiumId,intent.fluorineId].includes(c.id)));
  for(let i=0;i<4;i++){
   const edits=s.logs.flatMap(l=>l.privatePlayer===i&&l.bomb?.kind==='atom'?[l.bomb]:[]);
   if(!uranium){
    assert.equal(edits.length,0);assert.deepEqual(s.hands[i].slice(0,3),g.hands[i].slice(0,3));continue;
   }
   assert.deepEqual(edits.map(e=>e.direction).sort(),['down','up']);assert.notEqual(edits[0].from,edits[1].from);
   for(const e of edits){
    assert(!e.reason);
    const change=atomShift(makeCard(e.from,e.before),e.direction);
    assert.equal(change.to.formula,e.to);assert.equal(e.before,e.after);
    assert.equal(ELEMENT_ORDER.indexOf(change.next)-ELEMENT_ORDER.indexOf(change.element),e.direction==='up'?1:-1);
   }
  }
  assert(recordsCSV(s.logs,String).includes('王炸'));
 }
 const empty=setup();empty.deck=[];empty.discard=[];
 const recycled=dispatchIntent(empty,{type:'bomb' as const,player:0,...bombPair(empty.hands[0])}).state;
 assert.equal(recycled.deck.length,0);
 assert.equal(recycled.logs.filter(r=>r.bomb?.kind==='draw').reduce((n,r)=>n+(r.bomb.kind==='draw'?r.bomb.count:0),0),2);
 assert.equal(recycled.burstCount,0);
 const g=setup();g.hands[1]=cards('蒸馏','Cr2O7^2-');g.hands[1][1].mol=.01;
 assert(!atomShift(g.hands[1][1],'up')); // A second Cr cannot be balanced by solvent.
 for(const kind of ['蒸馏','过滤','洗气','加钠','通氟']){
  const s=setup();s.hands[0]=cards(kind,'Na+');s.hands[1].push(...pair());
  if(kind==='蒸馏')s.solids=[];
  const oldDeck=s.deck.length;
  const wait=playUtility(s,0,0);
  assert.equal(wait.requiresChoice,'defense',kind);
  assert.equal(s.deck.length,oldDeck);
  assert.deepEqual(availableActions(s,1).map(a=>a.type),['block','accept-draw']);
  assert.throws(()=>dispatchIntent(s,{type:'end-turn'}));
  assert.throws(()=>dispatchIntent(s,{type:'accept-draw',player:0}));
  const block={type:'block' as const,player:1,...bombPair(s.hands[1])};
  const next=dispatchIntent(s,block).state,global=['加钠','通氟'].includes(kind);
  assert.equal(next.currentPlayer,0);assert.equal(next.pendingDefense,null);
  assert.equal(next.actionPoints,1);assert.equal(next.deck.length,oldDeck-4);
  assert.deepEqual(next.hands.map(h=>h.length),[2,4,4,4]);
  assert.deepEqual(snap(next).zones,['','','']);
  assert(next.logs.some(l=>l.bomb?.kind==='block'));
  assert.equal(next.logs.filter(l=>l.type==='draw').length,4);
  assert.throws(()=>dispatchIntent(next,block));
  if(!global){
   assert.equal(next.hands[2].length,4);
   assert.equal(nextAIIntent(s).type,'block');
   const accept=dispatchIntent(s,{type:'accept-draw',player:1}).state;
   assert.equal(accept.hands[1].length,10);assert(accept.hands[2].length>3);
  }
 }
 const reverse=setup();reverse.direction=-1;reverse.hands[0]=cards('洗气','Fe');reverse.hands[2]=pair();
 playUtility(reverse,0,0);
 assert.equal(reverse.pendingDefense.player,2);assert.equal(reverse.hands[3].length,8);
 const win=dispatchIntent(reverse,{type:'block',player:2,...bombPair(reverse.hands[2])}).state;
 assert.equal(win.winner,null);assert.equal(win.hands[2].length,1);assert.equal(win.hands[3].length,9);assert.equal(win.currentPlayer,0);
 assert(!canBlock('铀',0,1,pair()));assert(!canBlock('反应',0,1,pair()));assert(!canBlock('洗气',0,0,pair()));
 const regular=setup();regular.hands[1].push(...pair());regular.solution=[makeCard('Fe2+',5)];regular.gases=[];regular.solids=[];
 regular.hands[0][0]=makeCard('MnO4-');
 playCard(regular,0,regular.hands[0][0].id);
 assert(!regular.pendingDefense);assert.equal(regular.hands[1].length,10);
 for(const ph of ['acid','base'] as const)for(const f of Object.keys(SPECIES_DB)){
  const {stable,halves,reactions}=studyFor(makeCard(f),{ph,atmosphere:'inert'});
  // The selected card participates as its bath form, even if the database
  // also contains a reduction couple for the original ion.
  if(ph==='acid'&&f==='S2-'){
   assert.equal(stable,'H2S');
   assert(halves.some(h=>h.id==='S/H2S:acid'));
   assert(!halves.some(h=>h.id==='S0/S-2:acid'));
  }
  const relevant=[stable];
  assert.deepEqual(halves.map(h=>h.id),HALF_REACTIONS.filter(h=>h.environment===ph&&(relevant.includes(h.from)||relevant.includes(h.to))).map(h=>h.id));
  assert.deepEqual(reactions.map(r=>r.id),REDOX_REACTIONS.filter(r=>r.environment===ph&&r.deltaE>0&&(relevant.includes(r.oxidant)||relevant.includes(r.reductant))).map(r=>r.id));
 }
 console.log('Bomb passed: cost, draw, atomic shifts, conservation, block/decline, overflow, reverse, AI, private CSV, study coverage');
}

const badTable=createGame(3,5);
for(const patch of [
 {currentPlayer:3},{deck:[{id:'incomplete'}]},{winner:10},{env:{ph:'neutral',atmosphere:'air'}},
 {solution:[{...makeCard('Fe2+'),mol:.001}]},{hands:[badTable.hands[0],{count:5},badTable.hands[2]]}
]){
 assert.throws(()=>localTransport.deserialize(JSON.stringify({...badTable,...patch})),/无效的对局状态/);
}
console.log('Invalid snapshots rejected. Half reactions:',HALF_REACTIONS.length,'combined:',REDOX_REACTIONS.length);

// Bidirectional forms use the same confirmation path locally and on the server.
{
 const amount=(s:GameState,f:string)=>[...s.solution,...s.gases,...s.solids]
  .find(c=>c.species.formula===f)?.mol??0;
 assert.equal(Object.keys(REVERSIBLE_FORMS).length,14);
 for(const [acid,[base,ratio]] of Object.entries(REVERSIBLE_FORMS)){
  const s=gameAt('acid');
  const card=makeCard(acid,.03);
  (card.species.state==='gas'?s.gases:s.solution).push(card);
  const hands=s.hands.map(h=>h.length),deck=s.deck.length;
  assert(setEnvironment(s,'base','inert'));
  assert.equal(amount(s,base),ratio===.5?.01:round2(.03*ratio),base);
  if(ratio===.5)assert.equal(s.oxideCarry[acid],1);
  assert.equal(solutionMol(s),s.solution.length?round2(.03*ratio):0);
  assert.equal(normalizeSpeciesForEnvironment(s),0);
  endTurn(s);
  const next=localTransport.dispatch(s,{type:'set-environment',ph:'acid',atmosphere:'inert'}).state;
  assert.equal(amount(next,acid),.03,acid);
  assert.equal(amount(next,base),0);
  assert.equal(solutionMol(next),card.species.state==='gas'?0:.03);
  assert.equal(next.gases.length,card.species.state==='gas'?1:0);
  assert.equal(next.solids.length,0);
  assert.equal(next.actionPoints,1);assert.equal(next.deck.length,deck);
  assert.deepEqual(next.hands.map(h=>h.length),hands);
  assert(!next.logs.some(r=>r.electronTransfer||r.reward||r.totalConsumed||r.totalEquation));
  assert.equal(normalizeSpeciesForEnvironment(next),0);
  assert.equal(next.envSwitchAvailable,false);
  assert.equal(setEnvironment(next,'base','air'),false);
 }
 for(const f of ['Ag+','Cu+']){
  const s=gameAt('base');s.solution=[makeCard(f,.01)];
  normalizeSpeciesForEnvironment(s);
  assert.equal(s.oxideCarry[f],1);
  s.solution.push(makeCard(f,.01));normalizeSpeciesForEnvironment(s);
  assert.equal(s.solids[0].mol,.01);assert.equal(s.oxideCarry[f],0);
  setEnvironment(s,'acid','inert');assert.equal(amount(s,f),.02);
 }
 const cr='CrO4^2-',di='Cr2O7^2-';
 const one=gameAt('acid');one.solution=[makeCard(di,.01)];
 setEnvironment(one,'base','inert');assert.equal(amount(one,cr),.02);
 endTurn(one);setEnvironment(one,'acid','inert');assert.equal(amount(one,di),.01);
 const rem=gameAt('base');
 rem.solution=[makeCard(cr,.03)];
 setEnvironment(rem,'acid','inert');
 assert.equal(amount(rem,di),.01);assert.equal(amount(rem,cr),.01);
 assert.equal(solutionMol(rem),.02);
 const n=rem.logs.length;
 assert.equal(normalizeSpeciesForEnvironment(rem),0);assert.equal(rem.logs.length,n);
 rem.solution.push(makeCard('Na+',14.98));
 assert.equal(solutionMol(rem),15);
 const add=rem.hands[0][0]=makeCard('CrO3');
 assert.equal(projectedSolutionMol(rem,add.species,.01),15);
 assert.equal(projectedSolutionMol(rem,add.species,.02),15.01);
 assert.equal(maxSafeMol(rem,add),.01);
 playCard(rem,0,add.id,.01);
 assert.equal(amount(rem,di),.02);assert.equal(amount(rem,cr),0);
 assert.equal(solutionMol(rem),15);assert.equal(rem.burstCount,0);

 for(const [f,[product,n]] of Object.entries(SPECIAL_REACTIONS)){
  const s=gameAt('base');
  s.solids=[makeCard(f)];normalizeSpeciesForEnvironment(s);
  setEnvironment(s,'acid','inert');
  assert.equal(amount(s,f),0);
  assert.equal(amount(s,f==='CrO3'?di:product),f==='CrO3'?.5:n);
 }
 for(const excess of [0,.01]){
  const s=gameAt('base');
  s.solution=[makeCard('Na+',12+excess),makeCard('MnO4-',1)];
  s.solids=[makeCard('Ag2O',1),makeCard('S')];s.gases=[makeCard('O2')];
  const before=JSON.stringify(s);
  assert.equal(chooseAIEnvironment(s,0).ph,excess?'base':'acid');
  assert.equal(JSON.stringify(s),before);
  setEnvironment(s,'acid','inert');
  assert.equal(s.burstCount,excess?1:0);
  assert.equal(s.currentPlayer,excess?1:0);assert.equal(s.turn,excess?2:1);
  assert.equal(s.envSwitchAvailable,!!excess);assert.equal(s.winner,null);
  assert.equal(s.actionPoints,1);assert.equal(s.burstTriggered,false);
  assert.equal(amount(s,'S'),1);assert.equal(amount(s,'O2'),1);
  assert.equal(solutionMol(s),excess?0:15);
  if(excess){
   assert.equal(s.lastBurstPlayer,0);
   assert(s.logs.some(r=>r.burst&&r.reward===0&&r.text.includes('环境转换')));
  }
 }
 const pending=gameAt('base');
 pending.solution=[makeCard('Na+',14),makeCard('MnO4-',1),makeCard('Ag+',.01)];
 normalizeSpeciesForEnvironment(pending);
 assert.equal(chooseAIEnvironment(pending,0).ph,'base');
 setEnvironment(pending,'acid','inert');assert.equal(pending.burstCount,1);
 const acidRisk=gameAt('acid');
 acidRisk.solution=[makeCard(di,8)];
 assert.equal(chooseAIEnvironment(acidRisk,0).ph,'acid');

 for(const passive of [false,true]){
  const s=gameAt('base');
  s.solids=[makeCard('Fe(OH)2',.05)];
  s.solution=[makeCard('MnO4-',.01)];
  setEnvironment(s,'acid','air');
  assert.equal(amount(s,'Fe2+'),.05);assert.equal(amount(s,'MnO4-'),.01);
  assert(!s.logs.some(r=>r.totalEquation||r.electronTransfer||r.totalConsumed));
  const csv=recordsCSV(s.logs,String);
  assert(csv.includes('极酸形态转换'));assert.equal(csv.split('\r\n').length,s.logs.length+1);
  if(passive)endTurn(s);
  else{
   const spectator=s.hands[0][0]=makeCard('Na+');
   playCard(s,0,spectator.id,.01);
  }
  const rows=s.logs.filter(r=>r.totalEquation);
  assert.equal(rows.length,1);assert.equal(rows[0].electronTransfer,.05);
  assert.equal(rows[0].totalConsumed,.14);
  assert.equal(rows[0].passive,passive);
  assert.equal(s.actionPoints,passive?1:1.04);
  assert.equal(amount(s,'Fe3+'),.05);
  // Equations appear in the description too. Count the dedicated CSV columns only.
  const [header,...lines]=recordsCSV(s.logs,String).slice(1).split('\r\n')
   .map(line=>line.slice(1,-1).split('","'));
  const equation=header.indexOf('总方程式'),electrons=header.indexOf('转移电子(mol)');
  assert.deepEqual(lines.filter(line=>line[equation]).map(line=>[line[equation],line[electrons]]),
   [[rows[0].totalEquation,'0.05']]);
  for(const line of lines.filter(line=>line.at(-1).includes('形态转换'))){
   assert.equal(line[electrons],'');assert.equal(line[header.indexOf('总消耗(mol)')],'');
  }
 }
 console.log('14 reversible forms, oxide and chromate carry, 7 one-way hydrolyses, AI, burst, delayed reaction and CSV passed');
}

// Start from real play/utility paths. Only the requested draw varies with seat count.
{
 const hand=(...formulas:string[])=>formulas.map(f=>makeCard(f));
 const draws=(s:GameState)=>s.logs.flatMap(r=>r.bomb?.kind==='draw'?[[r.bomb.target,r.bomb.count]]:[]).reverse();
 for(const [players,requested,expected] of [
  [2,15,[[1,15]]],[2,22,[[1,22]]],
  [4,14,[[1,5],[2,5],[3,4]]],[4,22,[[1,5],[2,5],[3,5],[0,5]]]
 ] as const){
  const g=createGame(players,4,{atmosphere:'inert'});
  g.hands[0]=hand('Cl2','Na+');
  g.hands[1]=hand('加钠','通氟'); // Cannot block an ordinary reaction.
  if(players===2)g.direction=-1;
  const amount=Math.ceil(requested*100/6)/100;
  g.gases=[makeCard('Cl2',amount-1),makeCard('SO2',amount)];
  const before=g.hands.map(h=>h.length);
  const out=playCard(g,0,g.hands[0][0].id);
  assert.equal(Math.floor(out.totalConsumed),requested);
  assert(!g.pendingDefense);
  assert.deepEqual(draws(g),expected);
  assert.deepEqual(out.penalty.map(x=>[x.player,x.count]),expected);
  for(let i=0;i<players;i++)assert.equal(g.hands[i].length,before[i]-Number(i===0)+(expected.find(x=>x[0]===i)?.[1]??0));
  if(players===2){
   const csv=recordsCSV(g.logs,String);
   assert(csv.includes('""target"":1,""count"":'+requested+','));
   assert(!csv.includes('""target"":0,'));
  }
 }
 for(const kind of ['蒸馏','过滤','洗气']){
  const g=gameAt('acid');
  g.hands[0]=hand(kind,'Na+');
  if(kind==='洗气')g.gases=[makeCard('O2',4)];
  if(kind==='蒸馏')g.solution=[makeCard('Na+',15)];
  if(kind==='过滤')g.solids=[makeCard('Cu',22)];
  const count=kind==='洗气'?8:kind==='蒸馏'?15:22;
  playUtility(g,0,0);
  assert.deepEqual(draws(g),[[1,count]]);
  assert.deepEqual(g.hands.map(h=>h.length),[1,5+count]);
 }
 for(const block of [true,false]){
  const g=gameAt('acid');
  g.hands=[hand('洗气','Na+'),hand('通氟','加钠','Na+')];
  g.gases=[makeCard('O2',4)];
  playUtility(g,0,0);
  assert.equal(g.pendingDefense.count,8);assert.equal(g.pendingDefense.player,1);
  const s=dispatchIntent(g,block?{type:'block',player:1,...bombPair(g.hands[1])}:{type:'accept-draw',player:1}).state;
  assert.deepEqual(draws(s),block?[[1,1],[0,1]]:[[1,8]]);
  assert.deepEqual(s.hands.map(h=>h.length),block?[2,2]:[1,11]);
  assert(!s.pendingDefense);assert.equal(s.currentPlayer,1);
 }
 const short=gameAt('acid');
 short.hands[0]=hand('洗气','Na+');
 short.gases=[makeCard('O2',4)];short.deck=short.deck.slice(0,1);
 short.discard=short.deck;short.deck=[{id:'only',templateType:'UTILITY',templateName:'逆转'}];
 playUtility(short,0,0);
 assert.equal(short.hands[1][5].species.formula,'逆转');
 assert.deepEqual(draws(short),[[1,3]]); // one in deck, one discarded, one cleared
 assert.equal(short.deck.length,0);assert.equal(short.hands[0].length,1);
 assert(recordsCSV(short.logs,String).includes('""count"":3,'));
 console.log('Draws passed: duel 15/22, wash 8, defense, limited stock, four-seat 14/22');
}

import {SPONTANEOUS_REACTIONS,SPONTANEOUS_THRESHOLD} from './half-reactions.ts';
{
 const metals=(ph:Phase)=>SPONTANEOUS_REACTIONS.filter(r=>r.environment===ph).map(r=>r.reductant).sort();
 assert.equal(SPONTANEOUS_THRESHOLD,.20);
 assert.deepEqual(metals('acid'),['Al','Cr','Fe','Mg','Mn','Na','Zn']);
 assert.deepEqual(metals('base'),['Al','Mg','Mn','Na','Zn']);
 const amount=(s:GameState,f:string)=>[...s.solids,...s.solution,...s.gases].find(c=>c.species.formula===f)?.mol??0;
 for(const [ph,metal,ion,hydrogen,electrons,potential] of [
  ['acid','Na','Na+',.5,1,2.71],['base','Na','Na+',.5,1,1.88],['acid','Fe','Fe2+',1,2,.44]
 ] as const){
  const g=gameAt(ph);g.env.atmosphere='air';g.hands[0]=[makeCard(metal)];
  const out=playCard(g,0,g.hands[0][0].id);
  const row=g.logs.find(r=>r.type==='spontaneous');
  assert.equal(row.actor,'环境');assert.equal(row.reward,0);assert.equal(row.deltaE,potential);
  assert.equal(row.electronTransfer,electrons);assert.equal(row.consumed[metal],1);
  assert.equal(row.consumed[ph==='acid'?'H+':'H2O'],electrons);
  assert.equal(row.produced['OH-'],ph==='base'?1:undefined);
  assert.equal(row.totalConsumed,1+electrons);
  assert.equal(row.produced[ion],1);assert.equal(row.produced.H2,hydrogen);
  assert.equal(amount(g,'H2'),hydrogen);assert.equal(amount(g,ion),1);assert.equal(solutionMol(g),1);
  assert.equal(amount(g,'OH-')+amount(g,'H+')+amount(g,'O2'),0);
  assert.deepEqual([out.reward,out.totalConsumed,out.electronTransfer,g.actionPoints,g.currentPlayer,g.winner],[0,0,0,0,0,0]);
  assert.deepEqual(out.penalty,[]);assert.equal(g.hands[1].length,5);
  assert(!g.logs.some(r=>['chain','reaction','draw'].includes(r.type)));
  assert(recordsCSV(g.logs,String).includes('"spontaneous"'));
 }
 for(const ph of ['acid','base'] as const){
  const g=gameAt(ph);g.gases=[makeCard('O2')];
  g.solids=['Ag','Cu','S','I2',...(ph==='base'?['Fe','Cr']:[])].map(f=>makeCard(f));
  g.solution=[makeCard('Na+')];setEnvironment(g,ph,'air');
  assert(!g.logs.some(r=>r.type==='spontaneous'));assert.equal(amount(g,'O2'),1);
  const env=gameAt(ph);env.solids=[makeCard('Na'),makeCard('Mg')];env.gases=[makeCard('O2')];
  env.actionPoints=.73;setEnvironment(env,ph,'air');
  assert.equal(env.logs.filter(r=>r.type==='spontaneous').length,2);
  assert.equal(amount(env,'O2'),1);assert.equal(amount(env,'H2'),1.5);
  assert.equal(amount(env,ph==='acid'?'Mg2+':'Mg(OH)2'),1);
  assert.equal(env.actionPoints,.73);assert.equal(env.currentPlayer,0);
  const air=gameAt(ph);air.env.atmosphere='air';air.solids=[makeCard('Na')];endTurn(air);
  assert.equal(amount(air,'Na'),.9);assert.equal(amount(air,'Na+'),.1);assert(!air.logs.some(r=>r.type==='spontaneous'));
 }
 for(const excess of [0,.01]){
  const g=gameAt('acid');g.solution=[makeCard('Na+',14+excess)];g.hands[0]=[makeCard('Na')];
  const out=playCard(g,0,g.hands[0][0].id);
  assert.equal(!!out.burst,!!excess);assert.equal(g.winner,excess?null:0);
  assert.equal(solutionMol(g),excess?0:15);assert.equal(g.currentPlayer,excess?1:0);
  assert.equal(amount(g,'H2'),.5);assert.equal(g.burstCount,excess?1:0);
  assert.equal(g.logs.some(r=>r.type==='burst'&&r.text.includes('自发')),!!excess);
 }
 for(const excess of [0,.01]){
  const g=gameAt('acid');
  g.solution=[makeCard('Cu2+',.4),makeCard('Na+',14+excess)];
  g.hands[0]=[makeCard('Na')];
  const out=playCard(g,0,g.hands[0][0].id);
  assert.equal(amount(g,'Cu'),.4);assert.equal(amount(g,'H2'),.1);
  assert.equal(out.totalConsumed,1.2);assert.equal(out.electronTransfer,.8);
  assert.equal(out.reward,excess?0:.8);assert.equal(g.hands[1].length,excess?5:6);
  assert.equal(g.winner,excess?null:0);
  const [cols,...rows]=recordsCSV(g.logs,String).slice(1).split('\r\n').map(line=>line.slice(1,-1).split('","'));
  const events=rows.filter(r=>['reaction','spontaneous','chain'].includes(r[cols.indexOf('动作')]));
  assert.deepEqual(events.map(r=>[r[cols.indexOf('动作')],r[cols.indexOf('转移电子(mol)')]]),
   [['reaction','0.80'],['spontaneous','0.20'],...(excess?[]:[['chain','0.80']])]);
  assert.equal(events[1][cols.indexOf('奖励(mol)')],'0.00');
 }
 const ai=gameAt('acid');ai.solution=[makeCard('Na+',15)];ai.solids=[makeCard('Fe')];
 const before=JSON.stringify(ai);assert.equal(chooseAIEnvironment(ai,0).ph,'base');assert.equal(JSON.stringify(ai),before);
 setEnvironment(ai,'acid','inert');assert.equal(ai.currentPlayer,1);assert.equal(ai.burstCount,1);
 const value=gameAt('acid');
 value.hands[0]=[makeCard('洗气'),makeCard('蒸馏')];
 value.gases=[makeCard('H2',11)];value.solution=[makeCard('Na+',15)];
 assert.equal(chooseAIAction(value,0).index,0); // 22 versus 15, not two capped 5s
 const plain=gameAt('acid');plain.hands[0]=[makeCard('Na'),makeCard('Ag')];
 const scores=Array.from(aiCandidates(plain,0)).filter(a=>a.type==='card'&&a.mol===1);
 assert.equal(scores[0].score,scores[1].score); // No credit for Na's spontaneous electrons.
 const risk=gameAt('base');risk.solution=[makeCard('Na+',15)];risk.hands[0]=[makeCard('Na')];
 assert.equal(chooseAIAction(risk,0),null);
 risk.solution[0].mol=14.63;
 const choice=chooseAIAction(risk,0);assert(choice?.type==='card');assert.equal(choice.mol,.37);
 assert(!playCard(risk,0,risk.hands[0][0].id,choice.mol).burst);
 assert.equal(solutionMol(risk),15);
 console.log('Spontaneous passed: 7 acid / 5 base, H2, no O2, priority, CSV, burst, winner, AI');
}

{
 const duel=gameAt('acid');
 duel.hands[0]=[makeCard('Na+'),makeCard('Cl-')];
 setEnvironment(duel,'acid','inert');
 playCard(duel,0,duel.hands[0][0].id,.99);
 assert.equal(duel.actionPoints,.01);assert.equal(duel.turn,1);
 const out=playCard(duel,0,duel.hands[0][0].id,.01);
 assert(out.endTurn);assert.equal(duel.turn,2);assert.equal(duel.currentPlayer,1);
 assert.equal(duel.actionPoints,1);assert(duel.envSwitchAvailable);
 assert.equal(duel.logs.filter(r=>r.type==='end').length,1);
 setEnvironment(duel,'acid','inert');
 const held=structuredClone(duel.hands),stock=duel.deck.length;
 assert(availableActions(duel,1).some(a=>a.type==='end'&&!a.reason));
 endTurn(duel);
 assert.equal(duel.turn,3);assert.equal(duel.currentPlayer,0);
 assert.deepEqual(duel.hands,held);assert.equal(duel.deck.length,stock);
 const active=gameAt('acid');
 active.hands[0]=[makeCard('MnO4-'),makeCard('Fe2+')];active.solution=[makeCard('Fe2+',5)];
 setEnvironment(active,'acid','inert');playCard(active,0,active.hands[0][0].id);
 assert.equal(active.actionPoints,5);assert.equal(active.currentPlayer,0);assert.equal(active.turn,1);
 const reverse=createGame(4,5,{atmosphere:'inert'});reverse.direction=-1;
 reverse.hands[0]=[makeCard('Na'),makeCard('Fe2+')];
 setEnvironment(reverse,'acid','inert');playCard(reverse,0,reverse.hands[0][0].id);
 assert.equal(reverse.currentPlayer,3);assert.equal(reverse.turn,2);
 console.log('Zero AP auto-end, empty pass, reward continuation and reverse passed');
}

{
 const amount=(s:GameState,f:string)=>[...s.solids,...s.solution,...s.gases].find(c=>c.species.formula===f)?.mol??0;
 const airRows=(s:GameState)=>s.logs.filter(r=>r.type==='air-oxidation');
 for(const ph of ['acid','base'] as const){
  const candidates=AIR_CANDIDATES[ph];
  assert.equal(new Set(candidates.map(r=>r.reductant)).size,candidates.length);
  for(const r of candidates){
   assert(REDOX_REACTIONS.includes(r)&&r.oxidant==='O2'&&r.deltaE>.2&&r.environment===ph);
   const s=gameAt(ph);s.env.atmosphere='air';s.solution=[makeCard(r.reductant,1)];
   endTurn(s);
   assert.equal(amount(s,r.reductant),.9,r.id);
   assert.equal(airRows(s).length,1,r.id);
   assert.equal(airRows(s)[0].consumed[r.reductant],.1);
  }
  console.log('Air candidates',ph,candidates.length,candidates.map(r=>r.reductant+'→'+r.oxHalf.to).join(' '));
 }
 const g=gameAt('acid');g.solution=[makeCard('Fe2+')];
 const hands=structuredClone(g.hands),stock=g.deck.length;
 setEnvironment(g,'acid','air');
 assert.equal(amount(g,'Fe2+'),1);
 for(let i=1;i<=2;i++){
  endTurn(g);
  assert.equal(g.turn,i+1);assert.equal(g.currentPlayer,i%2);assert(g.envSwitchAvailable);
  assert.equal(amount(g,'Fe2+'),round2(1-i*.1));assert.equal(amount(g,'Fe3+'),i*.1);
  assert.equal(solutionMol(g),1);assert.equal(amount(g,'O2'),0);
  assert.deepEqual(g.hands,hands);assert.equal(g.actionPoints,1);assert.equal(g.deck.length,stock+i);
  const event=airRows(g)[0];
  assert(event.passive&&event.reward===0&&event.redHalf.from==='O2');
  assert.equal(event.groups,.025);assert.equal(event.electronTransfer,.1);
  assert.equal(event.consumed.O2,.03);assert.equal(event.totalConsumed,.23);
  setEnvironment(g,'acid','air');assert.equal(airRows(g).length,i);
 }
 const csv=recordsCSV(g.logs,String);
 assert.equal(csv.split('"air-oxidation"').length,3);
 assert(!csv.includes('"chain"')&&!csv.includes('"reaction"')&&!csv.includes('"draw"'));
 for(const [ph,from,to,dose] of [['base','SO3^2-','SO4^2-',.05],['acid','Cu+','Cu2+',.08],
  ['base','S2-','S',.05],['acid','Cr2+','Cr3+',.01],['acid','I-','I2',.1],['base','NO2-','NO3-',.07]] as const){
  const s=gameAt(ph);s.env.atmosphere='air';s.solution=[makeCard(from,dose)];endTurn(s);
  assert.equal(amount(s,from),0);assert.equal(amount(s,to),from==='I-'?.05:dose);
  assert.equal(airRows(s).length,1);assert.equal(airRows(s)[0].consumed[from],dose);
  if(to==='S')assert.equal(s.solids[0].species.formula,'S');
 }
 const mixed=gameAt('acid');mixed.solution=[makeCard('Cu+',1),makeCard('Fe2+',.04)];mixed.gases=[makeCard('O2',2)];
 endTurn(mixed);assert.equal(amount(mixed,'Fe2+'),.04);assert.equal(amount(mixed,'O2'),2);
 setEnvironment(mixed,'acid','air');endTurn(mixed);
 assert.deepEqual(airRows(mixed).reverse().map(r=>[r.oxHalf.from,r.consumed[r.oxHalf.from]]),[['Fe2+',.04],['Cu+',.06]]);
 assert.equal(amount(mixed,'Cu+'),.94);assert.equal(amount(mixed,'O2'),1.97);
 assert(!mixed.logs.some(r=>r.type==='chain'||r.type==='reaction'));
 const partial=gameAt('acid');partial.solution=[makeCard('Fe2+')];partial.gases=[makeCard('O2',.01)];
 partial.env.atmosphere='air';endTurn(partial);
 assert.equal(amount(partial,'O2'),0);assert.equal(amount(partial,'Fe3+'),.1);
 assert.equal(airRows(partial)[0].consumed.O2,.03);
 const aiBoard=gameAt('acid');aiBoard.hands[0]=[makeCard('Fe2+'),makeCard('Na+')];
 setEnvironment(aiBoard,'acid','inert');
 const scores=[...aiCandidates(aiBoard,0)];aiBoard.env.atmosphere='air';
 assert.deepEqual([...aiCandidates(aiBoard,0)],scores);
 const explicit=gameAt('acid');explicit.solution=[makeCard('Fe2+')];explicit.gases=[makeCard('O2',1)];
 explicit.env.atmosphere='air';endTurn(explicit);
 assert.equal(amount(explicit,'Fe2+'),.9);assert.equal(amount(explicit,'O2'),.97);
 resolveChain(explicit,{passive:true});assert.equal(amount(explicit,'Fe2+'),.9);
 for(const excess of [0,.01]){
  const s=gameAt('acid');s.env.atmosphere='air';s.solution=[makeCard('Na+',14.9+excess)];s.solids=[makeCard('Cu',.1)];
  endTurn(s);assert.equal(solutionMol(s),excess?0:15);
  assert.equal(s.burstCount,excess?1:0);assert.equal(s.turn,excess?3:2);assert.equal(s.winner,null);
  assert.equal(!!airRows(s)[0].burst,!!excess);
 }
 console.log('Air cap, partial doses, shared O2, inert, no draws/rewards, CSV and burst passed');
}
{
 for(const [from,to] of [['Fe3+','Cu2+'],['Cu2+','Zn2+'],['Zn2+','Ag+']]){
  const s=gameAt('acid'),target=makeCard(from,.37);
  s.hands[0]=[makeCard('铀'),makeCard('Ag+'),target];
  setEnvironment(s,'acid','inert');playUtility(s,0,0);
  const choices=availableActions(s,0);
  assert.equal(choices.length,1);assert.equal(choices[0].index,1);
  assert(choices[0].label.endsWith('→ '+to.slice(0,2)));
  assert.deepEqual(nextAIIntent(s),{type:'uranium-target',player:0,handIndex:1});
  assert.throws(()=>chooseUraniumTarget(s,0,0),/无法升阶/);
  chooseUraniumTarget(s,0,1);
  assert.equal(target.species.formula,to);assert.equal(target.mol,.37);
  for(let n=4;n>0;n--){
   assert.equal(s.solids[0].uraniumRemaining,n);
   if(s.pendingUranium)chooseUraniumTarget(s,s.currentPlayer,availableActions(s,s.currentPlayer)[0].index);
   setEnvironment(s,'acid','inert');endTurn(s);
  }
  assert.equal(s.solids.length,0);assert(!s.pendingUranium);
  assert(!s.logs.some(l=>l.text.includes('恢复')));
 }
 assert.equal(uraniumElement(makeCard('Ag+')),null);assert.equal(uraniumElement(makeCard('Ag')),null);
 console.log('Uranium Fe3+ → Cu2+ → Zn2+ → Ag+ terminal, AI, choices and expiration passed');
}

{
 const cards=(...fs:string[])=>fs.map(f=>makeCard(f));
 for(const size of [2,4]){
  const s=createGame(size,5,{aiCount:0,atmosphere:'inert'});
  s.hands[0]=cards('逆转','逆转','Na+','加钠','通氟');
  setEnvironment(s,'acid','inert');s.actionPoints=3;
  for(const direction of [-1,1]){
   const result=playUtility(s,0,0);
   assert.equal(result.drawn,1);assert.equal(result.endTurn,false);
   assert.equal(s.currentPlayer,0);assert.equal(s.turn,1);assert.equal(s.direction,direction);
   assert.equal(s.hands[0].length,5);assert(!s.pendingDefense);
  }
  playCard(s,0,s.hands[0][0].id,.31);assert.equal(s.actionPoints,.69);
  const csv=recordsCSV(s.logs,String);
  assert(csv.includes('逆时针')&&csv.includes('顺时针')&&!csv.includes('普通反应'));
  assert.equal(s.logs.filter(r=>r.type==='draw'&&r.playedCard==='逆转').length,2);
  const last=gameAt('acid');last.deck=[];last.discard=[];last.hands[0]=cards('逆转');
  setEnvironment(last,'acid','inert');playUtility(last,0,0);
  assert.equal(last.hands[0].length,1);assert.equal(last.actionPoints,0);
  assert.equal(last.currentPlayer,0);assert.equal(last.winner,null);endTurn(last);
  assert.equal(last.logs.find(r=>r.type==='end').text,'结束回合');
 }
 const reverseAI=gameAt('acid');
 reverseAI.hands[0]=cards('逆转','Na+');
 reverseAI.deck=[{id:'refill',templateName:'过滤',templateType:'UTILITY'}];
 setEnvironment(reverseAI,'acid','inert');reverseAI.actionPoints=2;
 const first=nextAIIntent(reverseAI);
 assert.deepEqual(first,{type:'play-utility',player:0,index:0});
 const again=dispatchIntent(reverseAI,first).state;
 assert.equal(again.direction,-1);assert.equal(again.currentPlayer,0);
 assert.deepEqual(nextAIIntent(again),{type:'play-utility',player:0,index:1});
 const overlap=gameAt('acid');
 overlap.hands=[cards('铀','铀','Fe3+'),cards('Fe3+')];
 setEnvironment(overlap,'acid','inert');overlap.actionPoints=2;
 playUtility(overlap,0,0);chooseUraniumTarget(overlap,0,1);
 playUtility(overlap,0,0);
 assert.deepEqual(overlap.solids.map(c=>c.uraniumRemaining),[4,4]);
 assert.equal(overlap.hands[0][0].species.formula,'Cu2+');
 chooseUraniumTarget(overlap,1,0);
 assert(!overlap.pendingUranium&&overlap.envSwitchAvailable);
 assert.equal(overlap.hands[1][0].species.formula,'Cu2+');
 const backdrop=gameAt('acid');backdrop.hands[0]=cards('加钠','通氟');
 setEnvironment(backdrop,'acid','inert');backdrop.actionPoints=3;
 backdrop.solution=cards('H2O','H+','OH-','Na+');backdrop.oxideCarry={'Ag+':1};
 const cleared=dispatchIntent(backdrop,{type:'bomb',player:0,...bombPair(backdrop.hands[0])}).state;
 assert.deepEqual(cleared.solution.map(c=>c.species.formula),['H2O','H+','OH-']);
 assert.deepEqual(cleared.oxideCarry,{});assert.equal(cleared.currentPlayer,1);
 assert.equal(cleared.winner,null);assert.equal(cleared.hands[0].length,1);
 for(const kind of ['蒸馏','洗气','过滤','加钠','通氟','铀']){
  const s=gameAt('acid');s.hands[0]=cards(kind,'Na+','Fe3+');
  setEnvironment(s,'acid','inert');s.actionPoints=1.37;
  playUtility(s,0,0);if(s.pendingUranium)chooseUraniumTarget(s,0,1);
  assert.equal(s.currentPlayer,0,kind);assert.equal(s.actionPoints,.37);
  playCard(s,0,s.hands[0][0].id,.37);assert.equal(s.turn,2);
 }
 const s=createGame(6,4,{aiCount:0,atmosphere:'inert'});
 s.hands=s.hands.map(()=>cards('Fe3+','Ag+'));s.hands[0].unshift(makeCard('铀'));
 setEnvironment(s,'acid','inert');playUtility(s,0,0);chooseUraniumTarget(s,0,0);
 for(let i=1;i<=4;i++){
  assert.equal(s.solids[0].uraniumRemaining,5-i);assert.equal(s.pendingUranium.player,i);
  assert(!setEnvironment(s,'acid','inert'));assert.throws(()=>endTurn(s));
  assert.throws(()=>dispatchIntent(s,{type:'set-environment',ph:'acid',atmosphere:'inert'}));
  chooseUraniumTarget(s,i,0);assert(s.envSwitchAvailable);setEnvironment(s,'acid','inert');
  if(i===1)playCard(s,i,s.hands[i][0].id,.37);
  if(i===2)playCard(s,i,s.hands[i][0].id,1);else endTurn(s);
 }
 assert.equal(s.currentPlayer,5);assert(!s.solids.length&&!s.pendingUranium);
 assert.equal(s.hands[1][0].mol,.63);assert.equal(s.hands[2].length,1);
 assert(s.hands.every((h,i)=>i===2||h[0].species.formula===(i===5?'Fe3+':'Cu2+')));
 assert.equal(s.logs.filter(l=>l.text.includes('永久跃迁')).length,5);
 const no=gameAt('acid');no.hands=[cards('铀','Ag+'),cards('Ag','I-','过滤')];
 setEnvironment(no,'acid','inert');playUtility(no,0,0);
 assert.equal(no.currentPlayer,1);assert.equal(no.solids[0].uraniumRemaining,4);
 assert.equal(no.logs.filter(r=>r.text.includes('本次跳过')).length,2);
 assert(!no.pendingUranium);
 const ai=gameAt('acid');ai.hands=[cards('铀','Fe3+'),cards('Zn2+','Ag+')];ai.players[1].isAI=true;
 setEnvironment(ai,'acid','inert');playUtility(ai,0,0);chooseUraniumTarget(ai,0,0);
 assert.equal(nextAIIntent(ai).type,'uranium-target');aiTakeTurn(ai,1);
 assert(ai.logs.some(r=>r.privatePlayer===1&&r.text.includes('永久跃迁为 Ag')));
 for(const base of [false,true]){
  assert.equal(atomShift(makeCard('NO3-'),'up',base).to.formula,'O2');
  assert.equal(atomShift(makeCard('Na+'),'down',base).to.formula,'O2');
  assert(!atomShift(makeCard('H2'),'down',base));assert(!atomShift(makeCard('Ag+'),'up',base));
  assert(!atomShift(makeCard('IO3-'),'up',base));
  for(let i=0;i<ELEMENT_ORDER.length;i++){
   const card=makeCard(URANIUM_SPECIES[ELEMENT_ORDER[i]],.37);
   for(const d of ['up','down'] as const){
    const j=i+(d==='up'?1:-1);
    assert.equal(atomShift(card,d,base)?.to.formula,URANIUM_SPECIES[ELEMENT_ORDER[j]]);
   }
  }
 }
 for(const kind of ['通氟','加钠','洗气']){
  const g=createGame(4,4,{aiCount:0,atmosphere:'inert'});
  g.hands=g.hands.map(()=>cards('NO3-','Na+'));
  g.hands[0].unshift(makeCard('铀'),makeCard(kind));g.hands[0].push(makeCard('Fe3+'));
  g.hands[2].push(...cards('加钠','通氟'));
  g.deck=Array.from({length:10},(_,i)=>({id:String(i),templateType:'UTILITY',templateName:'过滤'}));
  setEnvironment(g,'acid','inert');g.actionPoints=3;
  playUtility(g,0,0);chooseUraniumTarget(g,0,3);
  g.solution=cards('Na+');g.gases=[makeCard('O2',7)];g.solids.push(makeCard('S'));g.oxideCarry={'Ag+':1};
  playUtility(g,0,0);assert.equal(g.pendingDefense.player,2);
  const before=g.hands.map(h=>h.length),ids=g.hands.map(h=>h.filter(c=>c.templateType!=='UTILITY').map(c=>[c.id,c.mol]));
  const next=dispatchIntent(g,{type:'block',player:2,...bombPair(g.hands[2])}).state;
  assert.equal(next.currentPlayer,0);assert.equal(next.actionPoints,1);assert.equal(next.winner,null);
  assert(!next.pendingDefense&&next.pendingUranium.mode==='up');
  assert.equal(finishChoices(next),8);assert(!next.pendingUranium);
  assert.deepEqual(next.oxideCarry,{});assert.deepEqual(snap(next).zones,['','','']);
  assert.deepEqual(next.hands.map(h=>h.length),[before[0],before[1]+1,before[2]-1,before[3]+1]);
  assert.deepEqual(next.hands.map(h=>h.filter(c=>c.templateType!=='UTILITY').map(c=>[c.id,c.mol])),ids);
  assert.equal(next.logs.filter(r=>r.type==='draw'&&r.playedCard===kind).length,1);
  assert.equal(next.logs.filter(r=>r.type==='draw'&&r.playedCard==='王炸抵挡').length,4);
  assert.equal(next.discard.filter(c=>c.templateName===kind).length,kind==='洗气'?1:2);
  for(let i=0;i<4;i++){
   const changes=next.logs.filter(r=>r.privatePlayer===i&&r.bomb?.kind==='atom');
   assert.equal(changes.length,2);assert(changes.every(r=>r.bomb.kind==='atom'&&r.bomb.to));
   assert.equal(new Set(changes.map(r=>r.bomb.kind==='atom'&&r.bomb.from)).size,2);
  }
  const csv=recordsCSV(next.logs,String);
  assert(csv.includes('停止全部剩余加牌')&&csv.includes('铀原子')&&!csv.includes('"chain"'));
  endTurn(next);assert(!next.pendingUranium);
 }
 console.log('Utility continuation, five field upgrades, AI, atomic steps, global and overflow defense passed');
}

{
 const s=gameAt('acid');
 setEnvironment(s,'acid','inert');
 s.hands[0]=[makeCard('Na+'),makeCard('Na+')];
 const [a,b]=s.hands[0];s.actionPoints=2;
 assert(availableActions(s,0).some(x=>x.type==='card'&&x.mol===2&&!x.reason));
 assert(!availableActions(s,0).some(x=>x.index===1));
 const choice=chooseAIAction(s,0);assert(choice.type==='card');assert.equal(choice.mol,2);
 for(const invalid of [2.01,1.301,0])assert.throws(()=>playCard(s,0,b.id,invalid));
 assert.equal(s.actionPoints,2);
 playCard(s,0,b.id,1.30);
 assert.equal(s.actionPoints,.70);assert.equal(solutionMol(s),1.30);
 assert.equal(s.hands[0].length,1);assert.equal(b.mol,.70);assert.equal(a.mol,0);
 assert.equal(s.logs.filter(l=>l.type==='play').length,1);assert.equal(s.discard.length,1);
 playCard(s,0,b.id,.7);assert.equal(s.winner,0);assert.equal(s.discard.length,2);
 const filter=gameAt('acid');setEnvironment(filter,'acid','inert');filter.actionPoints=2;
 const u=makeCard('铀');
 filter.hands[0]=[u,makeCard('过滤'),makeCard('Fe3+',.5),makeCard('Fe3+')];
 playUtility(filter,0,0);
 assert.equal(localTransport.deserialize(JSON.stringify(filter)).solids[0].id,u.id);
 assert.deepEqual(availableActions(filter,0).map(x=>x.mol),[1.5]);
 chooseUraniumTarget(filter,0,1);
 assert.equal(filter.solids[0].uraniumRemaining,5);
 assert(filter.hands[0].slice(1).every(c=>c.species.formula==='Cu2+'));
 playUtility(filter,0,0);assert(!filter.solids.length&&!filter.pendingUranium);
 assert.equal(filter.hands[1].length,6);assert(filter.discard.some(c=>c.id===u.id));
 const bomb=gameAt('acid');setEnvironment(bomb,'acid','inert');bomb.actionPoints=3;
 bomb.hands[0]=['铀','加钠','通氟','NO3-','Na+','Fe3+'].map(f=>makeCard(f));
 bomb.hands[1]=[makeCard('Ag+')];bomb.players[1].isAI=true;
 bomb.deck=Array.from({length:2},(_,i)=>({id:String(i),templateType:'UTILITY',templateName:'逆转'}));
 playUtility(bomb,0,0);chooseUraniumTarget(bomb,0,4);
 const g=dispatchIntent(bomb,{type:'bomb',player:0,...bombPair(bomb.hands[0])}).state;
 assert.equal(g.pendingUranium.mode,'up');assert.throws(()=>endTurn(g));
 chooseUraniumTarget(g,0,0);assert.equal(g.pendingUranium.mode,'down');
 assert.throws(()=>chooseUraniumTarget(g,0,0));assert.throws(()=>chooseUraniumTarget(g,1,0));
 chooseUraniumTarget(g,0,1);assert.deepEqual(g.hands[0].slice(0,2).map(c=>c.species.formula),['O2','O2']);
 assert.equal(g.pendingUranium.player,1);assert.equal(g.pendingUranium.mode,'down');
 const done=dispatchIntent(g,nextAIIntent(g)).state;
 assert(!done.pendingUranium);assert.equal(done.currentPlayer,1);
 assert.equal(done.hands[1][0].species.formula,'Zn2+');
 console.log('Stack 1.30/2.00, single settlement, field uranium, filtering, two-step selection and AI fallback passed');
}
