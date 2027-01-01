import type {ServerResponse} from 'node:http';
import type {RoomPlayer,Config,GameState,Account} from '../shared/types.ts';
export type User=Account&{passwordHash:string};
export type Session={digest:string;accountId:string;expiresAt:number};
export interface RoomState {
 code:string;revision:number;config:Config;steps:number;drawCounts?:number[];
 members:RoomPlayer[];clients:Map<ServerResponse,RoomPlayer>;
 departed?:Set<string>;game?:GameState;timer?:NodeJS.Timeout;closed?:boolean;updated?:number;
}
