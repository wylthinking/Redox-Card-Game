import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createGame,makeCard,playCard,playUtility,endTurn,solutionMol,aiTakeTurn,chooseAIAction,setEnvironment,findBestReaction} from './engine.js';
import {round2,REDOX_REACTIONS,HALF_REACTIONS,combineHalfReactions} from './chem-data.js';
import {localTransport} from './transport.js';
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
const html=await readFile(new URL('./index.html',import.meta.url),'utf8');const ui=await readFile(new URL('./game.js',import.meta.url),'utf8');assert.ok(!html.includes('电子的流向，由你决定。'));assert.ok(html.indexOf('id="rules-btn"')<html.indexOf('id="settings-btn"')&&html.indexOf('id="settings-btn"')<html.indexOf('id="end-turn"'));assert.match(ui,/function cancelSetup\(/);assert.match(ui,/function abandonToStart\(/);assert.match(ui,/当前对局仍保留/);
const intentState=createGame(2,5,{aiCount:1,atmosphere:'inert'});const originalPlayer=intentState.currentPlayer;const intentResult=localTransport.dispatch(intentState,{type:'set-environment',ph:'base',atmosphere:'inert'});assert.equal(intentState.env.ph,'acid');assert.equal(intentResult.state.env.ph,'base');assert.equal(localTransport.deserialize(localTransport.serialize(intentResult.state)).hands.length,2);assert.equal(originalPlayer,0);
assert.ok(HALF_REACTIONS.length>=60);
assert.ok(autoReactions.length>REDOX_REACTIONS.length);
for(const [oxidant,reductant,environment] of [['MnO4-','I-','acid'],['Cl2','Fe2+','acid'],['Cr2O7^2-','I-','acid'],['NO3-','Fe2+','acid'],['CrO4^2-','Fe(OH)2','base']]) assert.ok(autoReactions.some(r=>r.oxidant===oxidant&&r.reductant===reductant&&r.environment===environment));

for(const players of [2,4,12]){const s=createGame(players,5,{aiCount:players-1});assert.equal(s.hands.length,players);assert.equal(s.hands.flat().length,players*5);assert.equal(s.deck.length+players*5,200);assert.equal(s.players.filter(p=>p.isAI).length,players-1)}
assert.equal(round2(.1+.2),.3);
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

console.log('self-test passed', JSON.stringify({
  halfReactions: HALF_REACTIONS.length,
  autoReactions: autoReactions.length,
  chain: {steps: chain.events.length, totalConsumedMol: chain.totalConsumed},
  burst: {triggered: b.burst, remainingSolutionMol: solutionMol(burst), nextPlayer: burst.currentPlayer + 1},
  ai: {splitMol: split.mol, actionsInFixedTurn: fixedTurn.actions.length, simulations},
}, null, 2));



