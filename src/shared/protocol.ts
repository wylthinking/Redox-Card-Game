import {round2} from './chem-data.ts';
import type {Account,ActionPayload,Card,Environment,GameState,Identity,Profile,RoomView} from './types.ts';

export const object = (v:unknown):v is Record<string,unknown> =>
 typeof v==='object'&&v!==null&&!Array.isArray(v);
export const messageOf=(e:unknown)=>e instanceof Error?e.message:'操作失败';
const text=(v:unknown):v is string=>typeof v==='string';
const integer=(v:unknown):v is number=>Number.isSafeInteger(v);
export function isProfile(x:unknown):x is Profile{
 return object(x)&&text(x.nickname)&&text(x.signature)&&text(x.avatarUrl);
}
export const isRole=(value:unknown):value is Account['role']=>value==='user'||value==='admin'||value==='banned';
export function isAccount(x:unknown):x is Account{
 return object(x)&&isProfile(x)&&text(x.id)&&text(x.username)&&isRole(x.role)&&
  text(x.createdAt)&&(x.lastLoginAt===null||text(x.lastLoginAt));
}
export function isIdentity(x:unknown):x is Identity{
 return object(x)&&text(x.code)&&/^[A-Z0-9]{6}$/.test(x.code)&&text(x.playerId)&&text(x.playerToken)&&/^[a-f0-9]{64}$/.test(x.playerToken);
}
export function isEnvironment(x:unknown):x is Environment{
 return object(x)&&(x.ph==='acid'||x.ph==='base')&&(x.atmosphere==='air'||x.atmosphere==='inert');
}
// Only validate the wire shape here. The server independently checks identity,
// revision, phase, ownership, AP and the current pending decision.
export function isActionPayload(x:unknown):x is ActionPayload{
 if(!object(x)||!integer(x.revision)||x.revision<0)return false;
 const only=(...keys:string[])=>Object.keys(x).every(k=>k==='type'||k==='revision'||keys.includes(k));
 switch(x.type){
  case 'env':return only('ph','atmosphere')&&isEnvironment(x);
  case 'playCard':return only('cardId','mol')&&text(x.cardId)&&typeof x.mol==='number'&&Number.isFinite(x.mol)&&
   x.mol>=.01&&round2(x.mol)===x.mol;
  case 'utility':case 'uraniumChoice':return only('cardId')&&text(x.cardId);
  case 'bomb':case 'block':return only('sodiumId','fluorineId')&&text(x.sodiumId)&&text(x.fluorineId)&&x.sodiumId!==x.fluorineId;
  case 'accept-draw':case 'endTurn':return only();
  default:return false;
 }
}
function template(c:unknown){
 return object(c)&&text(c.id)&&text(c.templateName)&&
  (c.templateType==='UTILITY'||c.templateType==='ELEMENT'||c.templateType==='COMPOUND');
}
function cards(a:unknown):a is Card[]{
 return Array.isArray(a)&&a.every((c:unknown)=>{
  if(!object(c)||!template(c)||typeof c.mol!=='number'||!Number.isFinite(c.mol)||c.mol<=0||round2(c.mol)!==c.mol)return false;
  const species=c.species;
  return object(species)&&text(species.formula)&&integer(species.charge)&&
   (species.state==='gas'||species.state==='solid'||species.state==='aqueous'||species.state==='liquid')&&
   object(species.oxidationStates)&&Object.values(species.oxidationStates).every(Number.isFinite)&&
   (species.template===null||text(species.template))&&
   [species.acidE0,species.baseE0].every(e=>e===null||Number.isFinite(e));
 });
}
function seat(x:unknown,total:number){return integer(x)&&x>=0&&x<total}
function table(s:Record<string,unknown>){
 return isEnvironment(s.env)&&cards(s.solution)&&cards(s.gases)&&cards(s.solids)&&Array.isArray(s.players)&&
  s.players.length>=2&&s.players.length<=12&&s.players.every((p:unknown)=>object(p)&&text(p.name)&&typeof p.isAI==='boolean')&&
  seat(s.currentPlayer,s.players.length)&&(s.direction===1||s.direction===-1)&&
  Number.isFinite(s.actionPoints)&&integer(s.turn)&&integer(s.round)&&typeof s.envSwitchAvailable==='boolean'&&
  typeof s.burstTriggered==='boolean'&&integer(s.burstCount)&&(s.lastBurstPlayer===null||seat(s.lastBurstPlayer,s.players.length))&&
  (s.winner===null||seat(s.winner,s.players.length))&&Array.isArray(s.uraniumTurns)&&s.uraniumTurns.every(integer)&&
  (s.pendingDefense==null||(object(s.pendingDefense)&&seat(s.pendingDefense.player,s.players.length)&&
   text(s.pendingDefense.kind)&&integer(s.pendingDefense.count)))&&
  (s.pendingUranium===null||(object(s.pendingUranium)&&seat(s.pendingUranium.player,s.players.length)))&&
  Array.isArray(s.logs)&&
  s.logs.every((r:unknown)=>object(r)&&text(r.type)&&text(r.text)&&isEnvironment(r.env))&&
  Array.isArray(s.hands)&&s.hands.length===s.players.length;
}
export function isGameState(s:unknown):s is GameState{
 return object(s)&&table(s)&&Array.isArray(s.hands)&&s.hands.every(cards)&&Array.isArray(s.deck)&&
  s.deck.length<=200&&s.deck.every(template)&&Array.isArray(s.discard)&&s.discard.every(template)&&
  Array.isArray(s.uraniumEffects)&&s.uraniumEffects.every((e:unknown)=>object(e)&&(e.cardId===undefined||text(e.cardId))&&
   integer(e.remaining)&&integer(e.player)&&typeof e.skipFirst==='boolean')&&
  object(s.settings)&&s.settings.playerCount===s.hands.length&&integer(s.settings.initialHand)&&integer(s.settings.aiCount);
}
export function isRoomView(v:unknown):v is RoomView{
 if(!object(v)||!text(v.code)||!integer(v.revision)||!text(v.hostId)||!object(v.config)||
  !isEnvironment(v.config)||!integer(v.config.playerCount)||!integer(v.config.aiCount)||!integer(v.config.initialHand)||
  !Array.isArray(v.members)||!v.members.every((m:unknown)=>object(m)&&isProfile(m)&&text(m.playerId)&&
   typeof m.ready==='boolean'&&!('playerToken' in m)))return false;
 if(v.phase==='lobby'||v.phase==='closed')return v.state===undefined;
 const s=v.state;
 return (v.phase==='game'||v.phase==='result')&&object(s)&&table(s)&&integer(s.seat)&&integer(s.deckCount)&&
  Array.isArray(s.ownUranium)&&Array.isArray(s.drawCounts)&&!('deck' in s)&&!('discard' in s)&&!('uraniumEffects' in s)&&
  Array.isArray(s.hands)&&s.seat>=0&&s.seat<s.hands.length&&s.hands.every((hand:unknown,i:number)=>
   i===s.seat?cards(hand):object(hand)&&integer(hand.count)&&Object.keys(hand).length===1);
}
