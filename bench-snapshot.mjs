import {createGame,dispatchIntent} from './src/shared/engine.ts';
import {snapshot} from './src/server/rooms.ts';

for(const [playerCount,initialHand] of [[2,5],[12,16]]){
 const config={playerCount,initialHand,aiCount:0,ph:'acid',atmosphere:'inert'};
 const game=createGame(playerCount,initialHand,config);
 const members=game.players.map((_,seat)=>({seat,playerId:String(seat),nickname:'玩家'+seat,signature:'',avatarUrl:'',ready:true}));
 const room={code:'SAMPLE',config,revision:1,game,members};
 const act=()=>dispatchIntent(game,{type:'set-environment',ph:'base',atmosphere:'inert'}).state;
 const bytes=()=>Buffer.byteLength(JSON.stringify(snapshot(room,members[0])));
 for(let i=0;i<20;i++){room.game=act();bytes()}
 const n=300,t0=performance.now();
 for(let i=0;i<n;i++)room.game=act();
 const t1=performance.now();
 let size=0;
 for(let i=0;i<n;i++)size+=bytes();
 const t2=performance.now();
 console.log({playerCount,initialHand,n,action:'set-environment',seatBytes:size/n,
  dispatchMs:+((t1-t0)/n).toFixed(4),snapshotAndJsonMs:+((t2-t1)/n).toFixed(4)});
}
