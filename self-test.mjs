import assert from 'node:assert/strict';
import {createGame,makeCard,playCard,playUtility,endTurn,solutionMol,aiTakeTurn,chooseAIAction,setEnvironment} from './engine.js';
import {round2,REDOX_REACTIONS,HALF_REACTIONS,combineHalfReactions} from './chem-data.js';
const autoReactions=combineHalfReactions();
assert.ok(HALF_REACTIONS.length>=60);
assert.ok(autoReactions.length>REDOX_REACTIONS.length);
for(const [oxidant,reductant,environment] of [['MnO4-','I-','acid'],['Cl2','Fe2+','acid'],['Cr2O7^2-','I-','acid'],['NO3-','Fe2+','acid'],['CrO4^2-','Fe(OH)2','base']]) assert.ok(autoReactions.some(r=>r.oxidant===oxidant&&r.reductant===reductant&&r.environment===environment));

for(const players of [2,4,12]){const s=createGame(players,5,{aiCount:players-1});assert.equal(s.hands.length,players);assert.equal(s.hands.flat().length,players*5);assert.equal(s.deck.length+players*5,200);assert.equal(s.players.filter(p=>p.isAI).length,players-1)}
assert.equal(round2(.1+.2),.3);
let s=createGame(2,5,{aiCount:1,ph:'acid',atmosphere:'inert'});s.solution.push(makeCard('Fe2+',1,'Fe'));s.hands[0][0]=makeCard('MnO4-',1,'Mn_mO_n');const r=playCard(s,0,s.hands[0][0].id,.01);assert.ok(r.events.length);assert.ok(r.totalConsumed>=.14);assert.ok(s.logs.some(x=>x.text.includes('H+')));
let env=createGame(2,4,{aiCount:1});assert.equal(setEnvironment(env,'base','inert'),true);assert.equal(env.env.ph,'base');assert.equal(env.env.atmosphere,'inert');assert.equal(env.envSwitchAvailable,false);
let base=createGame(2,5,{aiCount:1,ph:'base',atmosphere:'inert'});base.solution.push(makeCard('CrO4^2-',1,'Cr_mO_n'),makeCard('Fe2+',1,'Fe'));assert.ok(base.logs);const cr=REDOX_REACTIONS.find(x=>x.oxidant==='CrO4^2-');assert.ok(cr);
let burst=createGame(2,5,{atmosphere:'inert'});burst.hands[0][0]=makeCard('Fe2+',1,'Fe');burst.solution.push(makeCard('Fe2+',15,'Fe'));const b=playCard(burst,0,burst.hands[0][0].id,1);assert.equal(b.burst,true);assert.equal(burst.solution.length,0);assert.equal(burst.currentPlayer,1);
let order=createGame(4,4,{aiCount:3,atmosphere:'inert'});assert.equal(order.currentPlayer,0);order.hands[0][0]=makeCard('逆转',1,'逆转');playUtility(order,0,0);assert.equal(order.direction,-1);assert.equal(order.currentPlayer,3);endTurn(order);assert.equal(order.currentPlayer,2);
let overflow=createGame(4,4,{aiCount:3,atmosphere:'inert'});overflow.hands[0][0]=makeCard('洗气',1,'洗气');overflow.gases=[makeCard('Cl2',13,'Cl')];const wash=playUtility(overflow,0,0);assert.equal(wash.penalty.reduce((sum,x)=>sum+x.count,0),20);assert.deepEqual(wash.penalty.map(x=>x.count),[5,5,5,5]);
for(const kind of ['蒸馏','过滤','洗气','逆转','通氟','加钠','铀']){const f=createGame(2,5,{aiCount:1,atmosphere:'inert'});f.hands[0][0]=makeCard(kind,1,kind);if(kind==='蒸馏')f.solution.push(makeCard('Fe2+',1,'Fe'));if(kind==='过滤')f.solids.push(makeCard('Fe',1,'Fe'));if(kind==='洗气')f.gases.push(makeCard('Cl2',1,'Cl'));if(kind==='铀')f.hands[0][1]=makeCard('Fe2+',1,'Fe');const result=playUtility(f,0,0);if(kind==='铀'){assert.equal(result.requiresChoice,'uranium');}else assert.ok(result)}
let splitSeen=false,utilitySeen=false,environmentSeen=false,lastAI=null;for(const players of [2,4,12]){const ai=createGame(players,5,{aiCount:players-1,atmosphere:'inert'});lastAI=ai;for(let turn=0;turn<20&&ai.winner===null;turn++){if(ai.players[ai.currentPlayer].isAI){const choice=chooseAIAction(ai,ai.currentPlayer);if(choice?.type==='card'&&choice.mol<ai.hands[ai.currentPlayer][choice.index].mol)splitSeen=true;if(choice?.type==='utility')utilitySeen=true;aiTakeTurn(ai,ai.currentPlayer);environmentSeen ||= ai.logs.some(x=>x.text.includes('环境已切换'))}else endTurn(ai);assert.ok(solutionMol(ai)<=15)}assert.ok(ai.round>=1)}assert.ok(splitSeen||utilitySeen);assert.ok(environmentSeen);
console.log('self-test passed',JSON.stringify({reactions:REDOX_REACTIONS.length,halfReactions:HALF_REACTIONS.length,autoReactions:autoReactions.length,players:12,splitSeen,utilitySeen,environmentSeen,round:lastAI.round}));



