import type {RoomState,Member,ActionPayload,EngineIntent,RoomView,Config} from './types.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {createGame,dispatchIntent,nextAIIntent,validateInitialDeal} from './engine.js';
import {round2} from './chem-data.js';

import {accountEnabled,roomProfile} from './accounts.js';

const rooms=new Map<string,RoomState>();
function requireThat(ok:unknown,message:string,status=400):asserts ok{
 if(!ok)throw Object.assign(new Error(message),{status});
}
function configOf({playerCount,aiCount,initialHand,ph,atmosphere}:Config){
 validateInitialDeal(playerCount,initialHand);
 requireThat(Number.isInteger(aiCount)&&aiCount>=0&&aiCount<playerCount,'AI 数量须为 0 至总人数减 1 的整数');
 checkEnv(ph,atmosphere);
 return {playerCount,aiCount,initialHand,ph,atmosphere};
}
function checkEnv(ph,atmosphere){
 requireThat(['acid','base'].includes(ph)&&['air','inert'].includes(atmosphere),'环境无效');
}
function member({nickname,accountToken}):Member{
 const seat={playerId:randomUUID(),playerToken:randomBytes(32).toString('hex'),ready:false};
 if(accountToken!==undefined)return {...seat,...roomProfile(accountToken)};
 if(nickname==null)nickname='';
 requireThat(typeof nickname==='string','昵称须为文本');
 nickname=nickname.replace(/[\p{Cc}\p{Cf}]/gu,'').trim();
 requireThat(Array.from(nickname).length<=20,'昵称最多 20 字');
 return {...seat,accountId:null,nickname:nickname||'游客',signature:'',avatarUrl:''};
}
export function removeBannedMember(accountId:string){
 for(const r of rooms.values()){
  const index=r.members.findIndex(m=>m.accountId===accountId);
  if(index<0)continue;
  if(index===0||r.game){closeRoom(r);continue}
  const [removed]=r.members.splice(index,1);
  for(const [res,m] of r.clients)if(m===removed)detach(r,res);
  publish(r);
 }
}
function summary(r:RoomState):RoomView{
 return {code:r.code,revision:r.revision,config:r.config,hostId:r.members[0].playerId,
  phase:r.closed?'closed':r.game?.winner!=null?'result':r.game?'game':'lobby',
  members:r.members.map(({nickname,playerId,ready,seat,accountId,signature,avatarUrl})=>({nickname,playerId,ready,seat,accountId,signature,avatarUrl}))};
}
function snapshot(r:RoomState,m:Member){
 const view=summary(r),s=r.game;
 if(!s||r.closed)return view;
 const {env,solution,gases,solids,players,currentPlayer,direction,actionPoints,winner,round,envSwitchAvailable,burstTriggered,burstCount,lastBurstPlayer,uraniumTurns}=s;
 view.state={env,solution,gases,solids,players,currentPlayer,direction,actionPoints,winner,round,envSwitchAvailable,burstTriggered,burstCount,lastBurstPlayer,uraniumTurns,
  pendingDefense:s.pendingDefense?{player:s.pendingDefense.player,kind:s.pendingDefense.kind,count:s.pendingDefense.count}:null,
  ownUranium:s.uraniumEffects.filter(e=>e.player===m.seat).map(({cardId,remaining})=>({cardId,remaining})),
  drawCounts:r.drawCounts??[],turn:s.turn,seat:m.seat,deckCount:s.deck.length,logs:s.logs.filter(x=>x.privatePlayer===undefined||x.privatePlayer===m.seat),
  hands:s.hands.map((h,i)=>i===m.seat?h:{count:h.length}),
  pendingUranium:s.pendingUranium?.player===m.seat?{player:m.seat}:null};
 return view;
}
function detach(r:RoomState,res:ServerResponse){
 r.clients.delete(res);
 if(!res.destroyed&&!res.writableEnded)res.end();
}
function sendEvent(res:ServerResponse,view:RoomView){
 if(res.destroyed||res.writableEnded)return;
 res.write('id: '+view.revision+'\ndata: '+JSON.stringify(view)+'\n\n');
}
function publish(r:RoomState,drawCounts:number[]=[]){
 r.drawCounts=drawCounts; // Keep each revision identical on SSE reconnect.
 r.revision++;
 r.updated=Date.now();
 for(const [res,m] of r.clients){
  if(r.members.includes(m))sendEvent(res,snapshot(r,m));
  if(r.closed||!r.members.includes(m))detach(r,res);
 }
 clearTimeout(r.timer);
 if(r.closed){rooms.delete(r.code);return}
 const s=r.game;
 if(s&&s.winner===null&&s.players[s.pendingDefense?.player??s.currentPlayer].isAI){
  r.timer=setTimeout(()=>{
   try{apply(r,nextAIIntent(r.game,r.steps))}
   catch(error){console.error(error);r.closed=true;publish(r)}
  },1000);
 }
}
function apply(r:RoomState,intent:EngineIntent){
 const previous=r.game.currentPlayer;
 const held=r.game.hands.map(h=>new Set(h.map(c=>c.id)));
 r.game=dispatchIntent(r.game,intent).state;
 const drawCounts=r.game.hands.map((h,i)=>h.filter(c=>!held[i].has(c.id)).length);
 r.steps=previous===r.game.currentPlayer?r.steps+1:0;
 publish(r,drawCounts);
}
function action(r:RoomState,m:Member,a:ActionPayload){
 const s=r.game,player=m.seat;
 requireThat(a.type==='playCard'||!('mol' in a),'只有物种牌可指定投放量');
 requireThat(s&&s.winner===null&&player===(s.pendingDefense?.player??s.currentPlayer),'当前无法行动',409);
 requireThat(a.revision===r.revision,'对局已更新，请重试',409);
 if(s.pendingDefense){
  if(a.type==='accept-draw')return apply(r,{type:a.type,player});
  requireThat(a.type==='block','请决定是否使用王炸抵挡');
  return apply(r,{type:a.type,player,sodiumId:a.sodiumId,fluorineId:a.fluorineId});
 }
 if(s.pendingUranium){
  requireThat(a.type==='uraniumChoice'&&s.pendingUranium.player===player,'请先选择铀目标');
  const handIndex=s.hands[player].findIndex(c=>c.id===a.cardId);
  requireThat(handIndex>=0,'目标手牌无效');
  return apply(r,{type:'uranium-target',player,handIndex});
 }
 if(s.envSwitchAvailable){
  requireThat(a.type==='env','请先选择环境');
  checkEnv(a.ph,a.atmosphere);
  return apply(r,{type:'set-environment',ph:a.ph,atmosphere:a.atmosphere});
 }
 if(a.type==='bomb')return apply(r,{type:a.type,player,sodiumId:a.sodiumId,fluorineId:a.fluorineId});
 if(a.type==='endTurn')return apply(r,{type:'end-turn'});
 if(a.type!=='utility'&&a.type!=='playCard')throw Error('动作阶段无效');
 const index=s.hands[player].findIndex(c=>c.id===a.cardId);
 requireThat(index>=0,'手牌无效');
 const card=s.hands[player][index];
 if(card.templateType==='UTILITY'){
  requireThat(a.type==='utility'&&a.mol===undefined&&s.actionPoints>=1,'功能牌操作或额度无效');
  return apply(r,{type:'play-utility',player,index});
 }
 requireThat(a.type==='playCard'&&Number.isFinite(a.mol)&&round2(a.mol)===a.mol&&a.mol>=.01&&a.mol<=Math.min(card.mol,s.actionPoints),'投放量或动作无效');
 apply(r,{type:'play-card',player,cardId:card.id,mol:a.mol});
}
function closeRoom(r){r.closed=true;publish(r)}
setInterval(()=>{
 for(const r of rooms.values()){
  if(!r.clients.size&&Date.now()-r.updated>3600000)closeRoom(r);
  else for(const res of r.clients.keys()){
   if(res.destroyed||res.writableEnded)r.clients.delete(res);
   else res.write(': heartbeat\n\n');
  }
 }
},15000).unref();

export async function roomsApi(req:IncomingMessage,res:ServerResponse,path:string){
 const json=(data,status=200)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data));
 try{
  const post=req.method==='POST';
  requireThat(post||req.method==='GET','请求方法无效',405);
  let body;
  if(post){
   requireThat(req.headers['content-type']?.split(';')[0]==='application/json','需要 JSON');
   let raw='';req.setEncoding('utf8');
   for await(const chunk of req){raw+=chunk;requireThat(raw.length<=8192,'请求过长',413)}
   body=JSON.parse(raw||'{}');
   requireThat(body&&typeof body==='object'&&!Array.isArray(body),'请求无效');
  }
  const match=path.match(/^\/api\/rooms(?:\/([A-Z0-9]{6})(?:\/(join|ready|start|leave|events|action))?)?$/i);
  requireThat(match,'未知接口',404);
  const code=match[1]?.toUpperCase(),op=match[2];
  if(!code&&post){
   const config=configOf(body),m=member(body);
   let id;do{id=randomBytes(3).toString('hex').toUpperCase()}while(rooms.has(id));
   const r:RoomState={code:id,config,revision:0,steps:0,members:[m],clients:new Map()};
   rooms.set(id,r);publish(r);
   return json({code:id,playerId:m.playerId,playerToken:m.playerToken},201);
  }
  const r=rooms.get(code);
  requireThat(r,'房间已解散或不存在',404);
  if(!post&&!op)return json(summary(r));
  const humans=r.config.playerCount-r.config.aiCount;
  if(post&&op==='join'){
   requireThat(!r.game&&r.members.length<humans,'房间已满或已开始',409);
   const m=member(body);
   requireThat(!m.accountId||!r.members.some(x=>x.accountId===m.accountId),'该账号已经入座',409);
   r.members.push(m);publish(r);
   return json({code,playerId:m.playerId,playerToken:m.playerToken});
  }
  const m=r.members.find(x=>req.headers.authorization==='Bearer '+x.playerToken);
  requireThat(m&&!r.departed?.has(m.playerId),'身份失效',401);
  requireThat(!m.accountId||accountEnabled(m.accountId),'账号已禁用',403);
  if(!post&&op==='events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
   res.once('close',()=>r.clients.delete(res));
   res.once('error',()=>{r.clients.delete(res);res.destroy()});
   r.clients.set(res,m);sendEvent(res,snapshot(r,m));return;
  }
  requireThat(post,'请求方法无效',405);
  if(op==='action')action(r,m,body);
  else if(op==='leave'){
   if(r.game?.winner!=null){
    // A finished match remains available to the other seats on refresh.
    (r.departed??=new Set()).add(m.playerId);
    for(const [client,owner] of r.clients)if(owner===m)detach(r,client);
    if(r.departed.size===r.members.length)closeRoom(r);
   }else if(m===r.members[0]||r.game)closeRoom(r);
   else{r.members.splice(r.members.indexOf(m),1);publish(r)}
  }else{
   requireThat(!r.game,'已经开局',409);
   if(op==='ready'){
    requireThat(typeof body.ready==='boolean','准备状态无效');
    m.ready=body.ready;
   }else if(op==='start'){
    requireThat(m===r.members[0],'仅限房主',403);
    requireThat(r.members.length===humans&&r.members.every(x=>x.ready),'请等待所有真人入座并准备',409);
    const c=r.config;
    r.game=createGame(c.playerCount,c.initialHand,c);
    r.members.forEach((x,i)=>{
     x.seat=i===0?0:i+c.aiCount;
    });
   }else requireThat(false,'未知操作',404);
   publish(r);
  }
  json({revision:r.revision});
 }catch(error){json({error:error instanceof SyntaxError?'JSON 格式无效':error.message},error.status||400)}
}
