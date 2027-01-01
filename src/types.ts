import type {ServerResponse} from 'node:http';

export type Phase='acid'|'base';
export interface Environment { ph:Phase; atmosphere:'air'|'inert' }
export interface Species {
 formula:string;
 state:'gas'|'solid'|'liquid'|'aqueous';
 charge:number;
 oxidationStates:Record<string,number>;
 acidE0:number|null;
 baseE0:number|null;
 template:string|null;
}
export interface TemplateCard {
 id:string;
 templateType:'UTILITY'|'ELEMENT'|'COMPOUND';
 templateName:string;
}
export interface Card extends TemplateCard { species:Species; mol:number }
interface Coefficients {
 environmentIon:string;
 environmentCoef:number;
 environmentProductCoef:number;
 waterCoef:number;
 waterProductCoef:number;
}
export interface Couple {from:string;to:string;E0:number;toCoef?:number}
export interface HalfReaction extends Couple,Coefficients {
 id:string;
 element:string;
 n:number;
 environment:Phase;
 estimated:boolean;
 coefficients:Record<string,number>;
 acid?:Couple;
 base?:Couple;
}
type Term={species:string;coef:number};
type Potential={oxidant:number;reductant:number};

export interface DirectedHalf {
 id:string;from:string;to:string;equation:string;n:number;E0:number;estimated:boolean;
 coefficients:Record<string,number>;
}
export interface ReactionDetail {
 oxHalf:DirectedHalf;redHalf:DirectedHalf;totalEquation:string;n:number;
}
export interface Defense {
 player:number;kind:string;count:number;
}
export interface DrawQueue extends Defense {
 utilityIndex:number;global:boolean;burst:boolean;
 rest:{player:number;count:number}[];dealt:{player:number;count:number}[];
}
export type BombEvent=
 | {kind:'clear';uranium:boolean;zones:Record<string,number>}
 | {kind:'draw';target:number;count:number;source:string}
 | {kind:'block'|'accept';target:number;count:number;source:string}
 | {kind:'valence';target:number;direction:'max'|'min';from?:string;to?:string;before?:number;after?:number;reason?:string};
export interface LogRecord extends Partial<ReactionDetail> {
 type:string;text:string;time:string;round:number;turn:number;player:number;actor:string;
 bomb?:BombEvent;privatePlayer?:number;env:Environment;playedMol?:number;playedCard?:string;
 groups?:number;deltaE?:number;electronTransfer?:number;reward?:number;totalConsumed?:number;
 consumed?:Record<string,number>;produced?:Record<string,number>;
 passive?:boolean;burst?:boolean;utility?:boolean;
}
export interface Reaction extends ReactionDetail, Coefficients {
 id:string;name:string;
 oxidant:string;reductant:string;
 oxidantCoef:number;reductantCoef:number;
 reactants:Term[];products:Term[];
 environment:Phase;
 acidE0?:Potential;baseE0?:Potential;
 sourceHalfReactions:[string,string];
 deltaE:number;
}
export interface Choice {reaction:Reaction;groups:number;deltaE:number}
export type Chooser=(options:Choice[])=>Choice;
export interface Config extends Environment {playerCount:number;aiCount:number;initialHand:number}
export interface GameState {
 env:Environment;
 solution:Card[];solids:Card[];gases:Card[];
 deck:TemplateCard[];discard:TemplateCard[];
 hands:Card[][];
 players:{name:string;isAI:boolean}[];
 currentPlayer:number;direction:number;actionPoints:number;
 burstTriggered:boolean;burstCount:number;lastBurstPlayer:number|null;
 winner:number|null;round:number;envSwitchAvailable:boolean;
 uraniumTurns:number[];
 uraniumEffects:{cardId:string;player:number;original:Pick<Card,'species'|'templateName'|'mol'>;remaining:number;skipFirst:boolean}[];
 turn:number;logs:LogRecord[];
 pendingDefense?:DrawQueue|null;
 pendingUranium:{player:number;utilityIndex:number}|null;
 settings:Omit<Config,keyof Environment>;
 oxideCarry?:Record<string,number>;
}
export type PublicState=Omit<GameState,'hands'|'deck'|'discard'|'settings'|'pendingDefense'|'pendingUranium'|'uraniumEffects'|'oxideCarry'>&{
 pendingDefense?:Defense|null;ownUranium:{cardId:string;remaining:number}[];drawCounts:number[];seat:number;deckCount:number;hands:(Card[]|{count:number})[];pendingUranium:{player:number}|null;
};
export type BombIntent={type:'bomb';sodiumId:string;fluorineId:string}
 | {type:'block';sodiumId:string;fluorineId:string}
 | {type:'accept-draw'};
export type ClientIntent=
 | BombIntent
 | ({type:'env'}&Environment)
 | {type:'playCard';cardId:string;mol:number}
 | {type:'utility'|'uraniumChoice';cardId:string;mol?:never}
 | {type:'endTurn'};
export type ActionPayload=ClientIntent&{revision:number};
export type EngineIntent=
 | (BombIntent&{player:number})
 | ({type:'set-environment'}&Environment)
 | {type:'play-card';player:number;cardId:string;mol:number}
 | {type:'play-utility';player:number;index:number}
 | {type:'uranium-target';player:number;handIndex:number}
 | {type:'end-turn'};
export interface Identity {code:string;playerId:string;playerToken:string}
export interface Profile {nickname:string;signature:string;avatarUrl:string}
export interface Account extends Profile {
 id:string;username:string;role:'user'|'admin'|'banned';createdAt:string;lastLoginAt:string|null;
}
export interface RoomProfile extends Profile {accountId:string|null}
export interface Member extends Omit<Identity,'code'>,RoomProfile {ready:boolean;seat?:number}
export interface RoomState {
 code:string;revision:number;config:Config;steps:number;drawCounts?:number[];
 members:Member[];clients:Map<ServerResponse,Member>;
 departed?:Set<string>;game?:GameState;timer?:NodeJS.Timeout;closed?:boolean;updated?:number;
}
export interface RoomView {
 code:string;revision:number;config:Config;hostId:string;
 phase:'game'|'lobby'|'result'|'closed';
 members:Omit<Member,'playerToken'>[];
 state?:PublicState;
}
