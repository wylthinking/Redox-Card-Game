import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {availableActions,chooseUraniumTarget,maxInitialHand,validateInitialDeal,aiCandidates,drawCards,resolveChain,projectedSolutionMol,createGame,makeCard,playCard,playUtility,endTurn,solutionMol,aiTakeTurn,chooseAIAction,setEnvironment,findBestReaction,normalizeSpeciesForEnvironment} from './dist/engine.js';
import {TEMPLATE_COUNTS,TEMPLATE_WHITELIST,MANUAL_ONLY_SPECIES,SPECIAL_REACTIONS,round2,REDOX_REACTIONS,HALF_REACTIONS,combineHalfReactions} from './dist/chem-data.js';
import {localTransport} from './dist/transport.js';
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
const aiMols=()=>Array.from(aiCandidates(large,1),a=>a.mol).sort((a,b)=>a-b);
assert.deepEqual(aiMols(),[.01,.1,.5,1]);
large.solution=[makeCard('Fe2+',1.85)];
assert.deepEqual(aiMols(),[.01,.1,.37,.5,1]);
large.solution=[makeCard('Fe2+',1.86)];
assert.deepEqual(aiMols(),[.01,.1,.37,.38,.5,1]);
large.solution=[makeCard('Na+',14.63)];
assert.deepEqual(aiMols(),[.01,.1,.37]);
assert.equal(chooseAIAction(large,1).mol,.37);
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
const html=await readFile(new URL('./index.html',import.meta.url),'utf8');const ui=await readFile(new URL('./src/game.ts',import.meta.url),'utf8');assert.ok(!html.includes('电子的流向，由你决定。'));assert.ok(html.indexOf('id="rules-btn"')<html.indexOf('id="settings-btn"')&&html.indexOf('id="settings-btn"')<html.indexOf('id="end-turn"'));assert.match(ui,/function cancelSetup\(/);assert.match(ui,/function abandonToStart\(/);assert.match(ui,/当前对局仍保留/);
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
let order=createGame(4,4,{aiCount:3,atmosphere:'inert'});assert.equal(order.currentPlayer,0);order.hands[0][0]=makeCard('逆转',1,'逆转');playUtility(order,0,0);assert.equal(order.direction,-1);assert.equal(order.currentPlayer,3);endTurn(order);assert.equal(order.currentPlayer,2);
let overflow=createGame(4,4,{aiCount:3,atmosphere:'inert'});overflow.hands[0][0]=makeCard('洗气',1,'洗气');overflow.gases=[makeCard('Cl2',13,'Cl')];const wash=playUtility(overflow,0,0);assert.equal(wash.penalty.reduce((sum,x)=>sum+x.count,0),20);assert.deepEqual(wash.penalty.map(x=>x.count),[5,5,5,5]);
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

const gameAt=ph=>createGame(2,5,{aiCount:0,ph,atmosphere:'inert'});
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

for(const ph of ['acid','base']){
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
 assert.equal(x.solution[0].species.formula,product);assert.equal(x.solution[0].mol,n);
}
const invalid=gameAt('acid');invalid.hands[0][0]=makeCard('Fe2+',.8);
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

import {recordsCSV} from './dist/records.js';
import {UTILITY_CARDS} from './dist/chem-data.js';
for(const rx of REDOX_REACTIONS){
 assert.equal(rx.oxHalf.coefficients['e-'],-rx.oxHalf.n);
 assert.equal(rx.redHalf.coefficients['e-'],rx.redHalf.n);
 assert.equal(rx.n%rx.redHalf.n,0);assert.equal(rx.n%rx.oxHalf.n,0);
 const net={};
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
const snap=g=>({hands:g.hands.map(h=>h.length),deck:g.deck.length,
 zones:['solution','gases','solids'].map(k=>g[k].map(c=>c.species.formula+' '+c.mol).join(','))});
for(const kind of UTILITY_CARDS){
 const g=createGame(3,5,{aiCount:0,atmosphere:'inert'});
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
  assert.deepEqual(snap(g),initial);assert.equal(g.actionPoints,0);
  assert(availableActions(g,0).some(a=>a.type==='target'&&a.index===1));
  assert.throws(()=>endTurn(g));assert.throws(()=>playUtility(g,0,0));
  chooseUraniumTarget(g,0,1);assert.equal(g.uraniumTurns[0],5);
 }
 const after=snap(g),mass=['通氟','加钠'].includes(kind),reverse=kind==='逆转';
 const draws=mass?[1,1,1]:reverse?[1,0,0]:kind==='铀'?[0,0,0]:[0,2,0];
 assert.deepEqual(after.hands,draws.map((n,i)=>n+(i?5:4)));
 assert.equal(after.deck,initial.deck-draws.reduce((n,x)=>n+x,0));
 assert.equal(g.currentPlayer,reverse?2:1);assert.equal(g.actionPoints,1);
 assert(!g.logs.some(l=>l.reward>0));
 for(let i=0;i<3;i++){
  const kept=ids[i].slice(i?0:1);
  assert.deepEqual(g.hands[i].slice(0,kept.length).map(c=>c.id),kept);
 }
 if(!mass)assert.deepEqual(after.zones,initial.zones.map((z,i)=>kind===['蒸馏','洗气','过滤'][i]?'':z));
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
