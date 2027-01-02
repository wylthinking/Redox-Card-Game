import {messageOf} from '../../shared/protocol.ts';
import {bombPair,BOMB_COST} from '../../shared/bomb.ts';
import {renderStudy,utilityHelp} from './card-study.ts';
import {confirmAction,setPanelVisible} from './dialogs.ts';
import {initMotion,skip} from './motion.ts';
import {beforePaint,resetTableFx} from './card-fx.ts';
import {layoutPool,resetPool} from '../solution-motion.ts';
import {pretty,handGroups,cardMarkup,zoneMarkup} from '../hand-view.ts';
import {numberWheel,molWheels} from '../number-wheel.ts';
import {initPanels,detailRow,draggable} from '../panels.ts';
import {availableActions,type TableAction} from '../../shared/engine.ts';
import {account,badge,displayName,initAccountUI,roomCredentials} from '../accounts-ui.ts';
import type {RoomProfile} from '../../shared/types.ts';
import type {Config,Environment,GameState,RoomView,PublicState,Card,ClientIntent,EngineIntent} from '../../shared/types.ts';
import {createGame,nextAIIntent,solutionMol,projectedSolutionMol,maxInitialHand,maxSafeMol,DECK_LIMIT} from '../../shared/engine.ts';
import {round2} from '../../shared/chem-data.ts';
import {localTransport,onlineTransport as online} from '../transport.ts';
function $(s:'#mol-input'|'#join-code'|'#join-name'|'#host-name'):HTMLInputElement;
function $(s:'#turn-ph'|'#turn-atmosphere'|'#initial-ph'|'#initial-atmosphere'):HTMLSelectElement;
function $(s:'#start-game'|'#join-submit'|'#play-card'|'#settings-btn'|'#end-turn'|'#room-start'):HTMLButtonElement;
function $(s:string):HTMLElement;
function $(s:string){return document.querySelector<HTMLElement>(s)}
type ViewState=(GameState&{seat?:never})|PublicState;
function readEnvironment(prefix:'turn'|'initial'):Environment{
 const ph=prefix==='turn'?$('#turn-ph').value:$('#initial-ph').value||'acid';
 const atmosphere=prefix==='turn'?$('#turn-atmosphere').value:$('#initial-atmosphere').value||'air';
 if((ph!=='acid'&&ph!=='base')||(atmosphere!=='air'&&atmosphere!=='inert'))throw Error('请选择酸碱与气体氛围');
 return {ph,atmosphere};
}
function handOf(player:number):Card[]{
 const hand=state.hands[player];
 if(!Array.isArray(hand))throw Error('该手牌不可见');
 return hand;
}

let state:ViewState=null,selectedId:string=null,aiTimer:ReturnType<typeof setTimeout>=null,envReady=false,setupOrigin='start',steps=0;
let noticeTimer:ReturnType<typeof setTimeout>, resultState:ViewState=null, seenBursts=0;
function clearResult(){
 resetTableFx();resetPool();
 resultState=null;seenBursts=0;panels.reset();hide('defense-modal');closeModal();
 $('#restart').hidden=$('#review-tools').hidden=$('#review-hands').hidden=true;
 $('#review-hands').replaceChildren();allHands.checked=false;
 $('#end-turn').hidden=$('#settings-btn').hidden=false;
 hide('winner-screen');hide('last-turn-screen');
}
function notify(message:string){
 clearTimeout(noticeTimer);
 $('#notice').textContent=message;$('#notice').hidden=!message;
 if(message)noticeTimer=setTimeout(()=>notify(''),4000);
}
function dispatchLocal(intent:EngineIntent){
 if(!("deck" in state))throw Error("联机对局由服务端结算");
 const dispatched=localTransport.dispatch(state,intent);
 state=dispatched.state;
 return dispatched.result;
}
function hide(id:string,hidden=true){setPanelVisible($('#'+id),!hidden)}
function errorNotice(error:unknown){notify(messageOf(error))}

const setupFields=['#player-count','#ai-count','#hand-count'].map(s=>document.querySelector<HTMLInputElement>(s));
const refreshSetup=setupFields.map((f,i)=>numberWheel(f,()=>[4,Number(setupFields[0].value||4)-1,5][i]));
function setupError(field:HTMLInputElement){
 if(field.value===''&&!field.validity.badInput)return '';
 const n=field.valueAsNumber;
 return Number.isInteger(n)&&n>=+field.min&&n<=+field.max?'':field.closest('label').firstChild.textContent.trim()+'请输入 '+field.min+'–'+field.max+' 的整数';
}
function updateDealHint(){
 const [players,ai,hand]=setupFields;
 const hint=$('#deal-hint');
 if(setupError(players)){
  hint.textContent='请输入 2–12 人以计算起手上限';
  return;
 }
 const count=players.valueAsNumber||4;
 ai.max=String(count-1);
 hand.max=String(maxInitialHand(count));
 ai.placeholder='0–'+ai.max+' 人';hand.placeholder='4–'+hand.max+' 张';
 refreshSetup[1]();refreshSetup[2]();
 const remaining=DECK_LIMIT-count*(hand.valueAsNumber||5);
 hint.textContent=(players.value?count+' 人局':'未填人数按 4 人计算')+' · 每人最多 '+hand.max+' 张'+
  (setupError(hand)?'':' · 发牌后牌库剩余 '+remaining+' 张');
}
function fillSetup(){
 updateDealHint();
 for(const field of setupFields){
  field.oninput=()=>{
   $('#setup-error').textContent='';
   updateDealHint();
  };
  field.onblur=()=>{$('#setup-error').textContent=setupError(field)};
  field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();startGame()}};
 }
}
function startGame(){
 if($('#start-game').disabled)return;
 updateDealHint();
 for(const field of setupFields){
  const error=setupError(field);
  if(error){field.focus();$('#setup-error').textContent=error;return}
 }
 const playerCount=setupFields[0].valueAsNumber||4;
 const aiCount=setupFields[1].value===''?playerCount-1:setupFields[1].valueAsNumber;
 const initialHand=setupFields[2].valueAsNumber||5;
 const config={playerCount,aiCount,initialHand,...readEnvironment('initial')};
 if(roomMode)return enterRoom(config);
 try{state=createGame(playerCount,initialHand,config)}
 catch(error){$('#setup-error').textContent=messageOf(error);return}
 clearResult();
 document.body.dataset.view='game';$('#landing-screen').classList.add('hidden');hide('setup-screen');envReady=false;render();beginTurn()
}
let roomMode=false;
let members:RoomView['members']=[];
function profileForSeat(i:number):RoomProfile|null{
 if(state.seat!==undefined)return members.find(m=>m.seat===i)??null;
 if(i===0&&account)return {accountId:account.id,nickname:account.nickname,avatarUrl:account.avatarUrl,signature:account.signature};
 return null;
}
function playerName(i:number){
 const p=profileForSeat(i);
 return p?displayName(p):state.players[i].name;
}
function openSinglePlayerSetup(createRoom=false){
 skip();resetPool();closeModal();
 for(const field of [...setupFields,$('#initial-ph'),$('#initial-atmosphere'),$('#host-name')])field.value='';
 refreshSetup.forEach(sync=>sync());updateDealHint();
 roomMode=createRoom===true;$('#host-field').hidden=!roomMode||!!account;$('#setup-error').textContent='';
 const inGame=state!==null;
 $('#setup-motion').hidden=!inGame;
 setupOrigin=inGame?'game':'start';
 $('#setup-eyebrow').textContent=inGame?'NEW GAME　/　CURRENT GAME PRESERVED':'SINGLE PLAYER PARTY　/　GAME SETUP';
 $('#setup-title').textContent=inGame?'新一局设置':'建立实验室牌局';
 $('#setup-subhead').textContent=inGame?'当前对局仍保留。确认开始新游戏后才会重置。':'配置 2–12 人的单机 UNO 派对结构。';
 $('#start-game').innerHTML=inGame?'开始新游戏 <span>→</span>':'开始实验 <span>→</span>';
 $('#setup-back').classList.remove('hidden');$('#setup-cancel').classList.remove('hidden');$('#setup-cancel').textContent=inGame?'返回当前对局 / 取消':'取消';$('#setup-abandon').classList.toggle('hidden',!inGame);
 if(roomMode){
  $('#setup-eyebrow').textContent='ONLINE　/　CREATE ROOM';
  $('#setup-title').textContent='创建房间';
  $('#setup-subhead').textContent='真人席位为总人数减去 AI 数量，包含房主。';
  $('#start-game').textContent='创建房间 →';
 }
 document.body.dataset.view='setup';$('#landing-screen').classList.add('hidden');hide('setup-screen',false);
}
function resetToSetup(){if(resultState)return;if(online.identity)return leaveRoom();clearTimeout(aiTimer);openSinglePlayerSetup()}
function cancelSetup(){if(setupOrigin==='game'&&state){hide('setup-screen');document.body.dataset.view='game';render();resumeLocal();return}hide('setup-screen');showMainMenu()}
async function abandonToStart(){if(!state)return showMainMenu();if(!await confirmAction('返回开始界面会放弃当前对局，确定继续吗？'))return;showMainMenu()}
function showMainMenu(){
 clearTimeout(aiTimer);clearResult();closeModal();state=null;envReady=false;members=[];
 for(const id of ['setup-screen','env-modal','winner-screen','last-turn-screen','rules-modal','lobby','join-screen'])hide(id);
 document.body.dataset.view='start';hide('landing-screen',false);
}
function actingSeat(){return state.pendingDefense?.player??state.currentPlayer}
function beginTurn(){
 if(!state||state.winner!==null||online.identity)return;
 steps=0;envReady=false;
 resumeLocal();
}
function resumeLocal(){
 clearTimeout(aiTimer);
 if(needsResult()){scheduleWinner();return}
 if(state.players[actingSeat()].isAI){aiTimer=setTimeout(runAI,1000);return}
 if(state.pendingDefense)return;
 if(state.pendingUranium)showUraniumChoice();
 else if(state.envSwitchAvailable)openEnvironmentModal();
}
function afterLocalAction(turn:number){
 if(state.turn!==turn)steps=0;
 hide('env-modal');closeModal();
 envReady=!state.pendingDefense&&!state.envSwitchAvailable&&!state.pendingUranium;
 render();
 resumeLocal();
}
function openEnvironmentModal(){
 $('#turn-ph').value=state.env.ph;$('#turn-atmosphere').value=state.env.atmosphere;hide('env-modal',false);
}
function submit(intent:EngineIntent,remote:ClientIntent){
 if(online.identity){online.dispatch(remote).catch(errorNotice);return}
 const before=state.turn;
 try{
  dispatchLocal(intent);
  afterLocalAction(before);
 }catch(error){errorNotice(error)}
}
function confirmEnvironment(){
 const env=readEnvironment('turn');
 submit({type:'set-environment',...env},{type:'env',...env});
}
function runAI(){
 if(!state||!("deck" in state)||online.identity||state.winner!==null||!state.players[actingSeat()].isAI)return;
 const turn=state.turn;
 try{dispatchLocal(nextAIIntent(state,steps++))}
 catch(error){notify(messageOf(error));dispatchLocal({type:'end-turn'})}
 afterLocalAction(turn);
}
async function enterRoom(config?:Config){
 const creating=!!config,button=creating?$('#start-game'):$('#join-submit');
 const code=creating?'':$('#join-code').value.trim().toUpperCase();
 const target=creating?$('#setup-error'):$('#join-error');
 if(!creating&&!/^[A-Z0-9]{6}$/.test(code)){target.textContent='请输入六位房间码';return}
 button.disabled=true;
 try{
  await online.enter(code,{...config,...roomCredentials($(creating?'#host-name':'#join-name').value)});
 }catch(error){target.textContent=messageOf(error)}
 finally{button.disabled=false}
}
async function leaveRoom(){
 if(state?.winner==null&&!await confirmAction('确定离开？房主离开或对局中主动退出会解散房间。'))return;
 try{await online.send('leave');online.reset();showMainMenu()}catch(error){errorNotice(error)}
}
function renderRoom(view:RoomView,id:string,restore=false){
 if(resultState)return;
 members=view.members;
 hide('landing-screen');hide('setup-screen');hide('join-screen');
 if(view.phase==='lobby'){
  document.body.dataset.view='lobby';hide('lobby',false);
  const me=view.members.find(m=>m.playerId===id),c=view.config;
  $('#room-code').textContent=view.code;
  $('#room-config').textContent=c.playerCount+' 人 · '+c.aiCount+' AI · 起手 '+c.initialHand+' 张 · '+(c.ph==='base'?'极碱':'极酸')+' · '+(c.atmosphere==='air'?'空气':'稀有气体');
  $('#members').replaceChildren(...view.members.map(m=>{
   const row=document.createElement('div');
   const status=document.createElement('small');
   status.textContent=(m.playerId===view.hostId?'房主 · ':'')+(m===me?'你 · ':'')+(m.ready?'已准备':'等待准备');
   row.append(badge(m),status);
   return row;
  }));
  $('#ready').textContent=me.ready?'取消准备':'准备';
  $('#ready').onclick=()=>online.send('ready',{ready:!me.ready}).catch(errorNotice);
  $('#room-start').hidden=id!==view.hostId;
  $('#room-start').disabled=view.members.length!==c.playerCount-c.aiCount||!view.members.every(m=>m.ready);
  return;
 }
 hide('lobby');hide('env-modal');closeModal();
 renderOnlineGame(view.state,restore);
}
function renderOnlineGame(snapshot:PublicState,restore:boolean){
 document.body.dataset.view='game';state=snapshot;
 const mine=state.currentPlayer===state.seat&&state.winner===null;
 envReady=mine&&!state.pendingDefense&&!state.envSwitchAvailable&&!state.pendingUranium;
 if(restore)seenBursts=state.burstCount;
 render(restore);
 if(needsResult())scheduleWinner();
 else if(mine&&state.pendingUranium)showUraniumChoice();
 else if(mine&&state.envSwitchAvailable)openEnvironmentModal();
}

function render(restore=false){
 if(!state)return;
 const painted=beforePaint(state,restore);
 $('#ph-label').textContent=state.env.ph==='acid'?'极酸 · pH 0':'极碱 · pH 14';
 $('#air-label').textContent=state.env.atmosphere==='air'?'空气':'稀有气体';
 $('#direction-label').textContent=state.direction===1?'顺时针 →':'逆时针 ←';
 $('#ap').innerHTML=`${state.actionPoints.toFixed(2)} <small>mol</small>`;
 $('#round').textContent=String(state.turn);
 $('#settings-btn').disabled=state.winner!==null;
 $('#settings-btn').textContent=online.identity?'离开房间':'返回设置';

 $('#deck-count').textContent=String('deckCount' in state?state.deckCount:state.deck.length);
 $('#capacity').textContent=solutionMol(state).toFixed(2);
 const fill=$('#meter-fill'),capacity=solutionMol(state);
 fill.style.width=`${Math.min(100,capacity/15*100)}%`;
 fill.classList.toggle('warn',capacity>12&&capacity<=15);
 fill.classList.toggle('danger',capacity>15);
 $('#reaction-state').textContent=state.winner!==null?'实验完成':state.pendingUranium?'等待铀升变选择':state.envSwitchAvailable?'等待环境选择':'出牌阶段';
 $('#solution-cards').className='species-grid'+(state.solution.length?'':' empty-state');
 $('#solution-cards').innerHTML=state.solution.length?state.solution.map(zoneMarkup).join(''):'将物种投入反应池，观察电子转移';
 for(const [zone,selector] of [['gases','#gas-cards'],['solids','#solid-cards']] as const){$(`#${zone==='gases'?'gas-total':'solid-total'}`).textContent=state[zone].reduce((a,c)=>a+c.mol,0).toFixed(2)+' mol';
 $(selector).innerHTML=state[zone].length?state[zone].map(zoneMarkup).join(''):(zone==='gases'?'尚无气体':'尚无沉淀')}
 renderSeats();
 renderHand();
 renderCombo();
 panels.refresh();
 $('#env-reopen').hidden=!(!state.pendingUranium&&state.envSwitchAvailable&&state.currentPlayer===humanPlayer()&&state.winner===null);
 $('#end-turn').disabled=state.winner!==null||state.currentPlayer!==humanPlayer()||!envReady;
 layoutPool();painted();
 if(state.burstCount>seenBursts&&state.winner===null){
  seenBursts=state.burstCount;notify(playerName(state.lastBurstPlayer)+' 爆仓，溶液已清空，轮到 '+playerName(state.currentPlayer));
 }
}
function humanPlayer(){
 if(state.seat!==undefined)return state.seat;
 return state.players[actingSeat()].isAI?state.players.findIndex(p=>!p.isAI):actingSeat();
}
function renderSeats(){
 $('#seats').replaceChildren(...state.players.map((p,i)=>{
  const row=document.createElement('div');
  row.dataset.seat=String(i);row.className='seat'+(i===actingSeat()?' active':'')+(p.isAI?' ai':'');
  const person=profileForSeat(i);
  const count=document.createElement('b'),cards=state.hands[i];
  count.textContent=(Array.isArray(cards)?cards.length:cards.count)+' 张'+(i===state.seat?' · 你':'')+(i===actingSeat()?' · 当前':'');
  if(person){
   row.classList.add('has-profile');
   row.append(badge(person));
  }else{
   const number=document.createElement('i'),name=document.createElement('span');
   number.textContent=String(i+1);name.textContent=p.name;
   row.append(number,name);
  }
  row.append(count);
  if(state.uraniumTurns[i]){const u=document.createElement('small');u.className='u-clock';u.textContent='铀 · '+state.uraniumTurns[i]+' 回合';row.append(u)}
  return row;
 }));
 const seats=$('#seats'),active=$('#seats .active');
 if(seats.scrollHeight>seats.clientHeight){
  if(active.offsetTop<seats.scrollTop)seats.scrollTop=active.offsetTop;
  else if(active.offsetTop+active.offsetHeight>seats.scrollTop+seats.clientHeight)
   seats.scrollTop=active.offsetTop+active.offsetHeight-seats.clientHeight;
 }
}
function renderHand(){
 const player=humanPlayer(),hand=handOf(player);
 $('#turn-label').textContent=playerName(state.winner??actingSeat())+(state.winner!==null?' 获胜':state.pendingDefense?' · 决定抵挡':' 的回合');
 $('#hand-owner').textContent=playerName(player)+' 的手牌';
 $('#hand-size').textContent=String(hand.length);
 const waiting=state.winner===null&&(actingSeat()!==player||!!state.pendingDefense);
 $('.hand-hint').textContent=waiting?'等待 '+playerName(actingSeat())+' 行动':state.winner!==null?'对局已结束':'同种离子叠放 · 点击选牌或拆分';
 // Keep the sole local human's own cards visible through AI draws. In
 // pass-and-play there is no safe owner for a visible hand on an AI turn.
 if(waiting&&state.seat===undefined&&state.players[actingSeat()].isAI&&state.players.filter(p=>!p.isAI).length>1){
  $('#hand').innerHTML='<div class="waiting-hand">AI 行动中，每次间隔 1 秒。</div>';return;
 }
 $('#hand').innerHTML=handGroups(state,player).map(cardMarkup).join('');
 document.querySelectorAll<HTMLButtonElement>('#hand .card').forEach(el=>{
  el.disabled=waiting||state.winner!==null;
 });
}

const amountField=$('#mol-input');
const syncMol=molWheels($('#digits'),amountField);
const openPlay=draggable($('#modal'));
function selectedCard(){
 return state&&selectedId?handOf(humanPlayer()).find(c=>c.id===selectedId):undefined;
}
function cardTab(study:boolean){
 $('#study-pane').hidden=!study;
 $('#play-pane').hidden=study;
 $('#play-card').hidden=study;
 $('#play-tab').setAttribute('aria-pressed',String(!study));
 $('#study-tab').setAttribute('aria-pressed',String(study));
 if(study&&selectedCard())renderStudy($('#study-pane'),selectedCard(),state);
 $('#modal .window-content').scrollTop=0;
}
$('#play-tab').onclick=()=>cardTab(false);
$('#study-tab').onclick=()=>cardTab(true);
$('#hand').onclick=e=>{
 const button=(e.target as HTMLElement).closest<HTMLButtonElement>('button.card');
 if(!button||button.disabled||!state||state.pendingUranium)return;
 if(state.envSwitchAvailable){openEnvironmentModal();return}
 openCardModal(+button.dataset.index);
};
function openCardModal(i:number,keepTab=false){
 const player=humanPlayer();
 if(resultState||!envReady||state.currentPlayer!==player||state.winner!==null||state.pendingDefense)return;
 const c=handOf(player)[i];if(!c)return;
 if($('#modal').hidden||$('#modal .uranium-choice'))resetCardContent();
 selectedId=c.id;
 for(const el of document.querySelectorAll<HTMLElement>('#hand .card')){
  el.setAttribute('aria-pressed',String(el.dataset.ids.split(' ').includes(c.id)));
 }
 const utility=c.templateType==='UTILITY';
 $('#modal-name').textContent=utility?c.species.formula:pretty(c.species.formula);
 $('#modal-meta').textContent=utility?'功能牌 · 需要 1.00 mol 额度':'单张 '+c.mol.toFixed(2)+' mol · 可用 '+state.actionPoints.toFixed(2)+' mol';
 const picker=document.querySelector<HTMLSelectElement>('#stack-select');
 const group=handGroups(state,player).find(g=>g.entries.some(e=>e.card.id===selectedId));
 picker.hidden=group.entries.length<2;
 picker.replaceChildren(...group.entries.map(({card},n)=>new Option('第 '+(n+1)+' 张　·　'+card.mol.toFixed(2)+' mol',card.id,false,card.id===selectedId)));
 picker.onchange=()=>openCardModal(handOf(player).findIndex(card=>card.id===picker.value),true);
 $('#split-controls').hidden=utility;
 $('#risk-warning').textContent='';
 $('#play-card').textContent=utility?'打出功能牌 →':'投入反应池 →';
 $('#play-card').disabled=utility?state.actionPoints<1:state.actionPoints<.01;
 $('#play-card').setAttribute('aria-describedby','risk-warning');
 if(!utility){
  const max=round2(Math.min(c.mol,state.actionPoints));
  amountField.max=String(max);
  amountField.value=max.toFixed(2);
  syncMol(c.mol);updateRange(true);
 }else if(state.actionPoints<1)$('#risk-warning').textContent='额度不足，请结束回合';
 cardTab(keepTab&&!$('#study-pane').hidden);
 openPlay();
 $('#modal .window-content').scrollTop=0;
}
function updateRange(commit=false){
 const c=selectedCard();
 if(!c||c.templateType==='UTILITY')return false;
 const limit=round2(Math.min(c.mol,state.actionPoints)),n=amountField.valueAsNumber;
 const valid=Number.isFinite(n)&&n>=.01&&n<=limit&&round2(n)===n;
 const warning=$('#risk-warning');
 warning.textContent='';
 if(valid){
  if(commit)amountField.value=n.toFixed(2);
  const risk=projectedSolutionMol(state,c.species,n);
  warning.textContent=risk>15?'⚠ 必然爆仓，无法出牌':risk>12?'接近 15.00 mol 上限，请谨慎投放':'';
 }else if(commit||amountField.value)warning.textContent=limit<.01?'额度不足，请结束回合':'请输入 0.01–'+limit.toFixed(2)+' mol，最多两位小数';
 $('#mol-value').textContent='将打出 '+(valid?n.toFixed(2):'—')+' mol / 剩余 '+(valid?round2(c.mol-n).toFixed(2):'—')+' mol / 当前额度 '+state.actionPoints.toFixed(2)+' mol';
 syncMol();
 return valid&&projectedSolutionMol(state,c.species,n)<=15;
}
amountField.oninput=()=>updateRange();
amountField.onblur=()=>updateRange(true);
amountField.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#play-card').click()}};
document.querySelectorAll<HTMLButtonElement>('.quick-values button').forEach(btn=>btn.onclick=()=>{
 const c=selectedCard();if(!c)return;
 let n=Math.min(c.mol,state.actionPoints);
 if(btn.dataset.mol==='max'){
  n=maxSafeMol(state,c);
  if(!n){$('#risk-warning').textContent='当前没有可安全投放的额度';return}
 }else n=Math.min(n,Number(btn.dataset.mol));
 amountField.value=n.toFixed(2);updateRange(true);
});
function closeModal(){
 setPanelVisible($('#modal'),false);selectedId=null;
 document.querySelectorAll('#hand .card[aria-pressed]').forEach(el=>el.removeAttribute('aria-pressed'));
 // Keep the outgoing tab intact during its fade. Reset before the next use.
}
function resetCardContent(){
 syncMol();$('#stack-select').hidden=true;$('#stack-select').replaceChildren();
 $('#modal .uranium-choice')?.remove();
 $('#study-pane').replaceChildren();cardTab(false);
 $('#card-tabs').hidden=$('#play-card').hidden=$('#modal-close').hidden=false;
}
function playHuman(){
 const player=humanPlayer(),card=selectedCard();
 if(!card||!envReady)return;
 const cardId=card.id;
 if(card.templateType==='UTILITY'){
  submit({type:'play-utility',player,index:handOf(player).indexOf(card)},{type:'utility',cardId});
 }else{
  if(!updateRange(true)){amountField.focus();return}
  const mol=round2(amountField.valueAsNumber);
  submit({type:'play-card',player,cardId,mol},{type:'playCard',cardId,mol});
 }
}
function showUraniumChoice(){
 resetCardContent();
 $('#modal-name').textContent='铀 · 选择升阶目标';
 $('#modal-meta').textContent=playerName(state.currentPlayer)+' · 请选择一张永久升变，保留原牌余量。';$('#risk-warning').textContent='';
 $('#card-tabs').hidden=$('#split-controls').hidden=$('#play-card').hidden=$('#modal-close').hidden=true;
 const box=document.createElement('div');
 box.className='uranium-choice';
 for(const a of availableActions(state,humanPlayer())){
  const button=document.createElement('button');
  button.textContent='#'+(a.index+1)+' · '+a.label+' · '+handOf(humanPlayer())[a.index].mol.toFixed(2)+' mol';button.onclick=()=>executeAction(a);
  box.append(button);
 }
 $('#play-pane').append(box);openPlay();
}
function combo(type:'bomb'|'block'|'accept-draw'){
 const player=humanPlayer(),pair=bombPair(handOf(player));
 if(type==='accept-draw')return submit({type,player},{type});
 if(!pair)return notify('王炸需要一张加钠和一张通氟');
 submit({type,player,...pair},{type,...pair});
}
$('#bomb-btn').onclick=()=>combo('bomb');
$('#block-btn').onclick=()=>combo('block');
$('#accept-btn').onclick=()=>combo('accept-draw');
function renderCombo(){
 const q=state.pendingDefense,player=humanPlayer();
 const btn=document.querySelector<HTMLButtonElement>('#bomb-btn');
 btn.hidden=!!q||state.winner!==null||state.currentPlayer!==player||!bombPair(handOf(player));
 btn.disabled=!envReady||state.actionPoints<BOMB_COST;
 btn.textContent=btn.disabled?'加钠 + 通氟 · 王炸需 2.00 mol':'打出王炸 · 2.00 mol';
 hide('defense-modal',!q||q.player!==player);
 if(!q)return;
 $('#reaction-state').textContent='等待 '+playerName(q.player)+' 决定是否抵挡';
 $('#defense-player').textContent=playerName(q.player)+' · 是否使用王炸？';
 const source=state.seat===undefined?'玩家 '+(state.currentPlayer+1):playerName(state.currentPlayer);
 $('#defense-text').textContent=source+' 使用'+q.kind+'，你将摸 '+q.count+' 张。'+utilityHelp['王炸抵挡'];
 $('#accept-btn').textContent='接受摸 '+q.count+' 张';
}
function executeAction(a:TableAction){
 if(a.reason||!state||state.winner!==null||actingSeat()!==humanPlayer())return;
 if(a.type==='bomb'||a.type==='block'||a.type==='accept-draw')return combo(a.type);
 if(a.type==='env')return submit({type:'set-environment',...a.env},{type:'env',...a.env});
 if(a.type==='target'){
  const player=humanPlayer(),handIndex=a.index;
  return submit({type:'uranium-target',player,handIndex},{type:'uraniumChoice',cardId:handOf(player)[handIndex].id});
 }
 if(a.type==='end')return $('#end-turn').click();
 if(!envReady)return;
 openCardModal(a.index);
 if(a.type==='card'){amountField.value=a.mol.toFixed(2);updateRange(true)}
}
const panels=initPanels(()=>state,playerName,executeAction);
const allHands=document.querySelector<HTMLInputElement>('#all-hands');
allHands.onchange=()=>{
 const box=$('#review-hands');
 box.replaceChildren();box.hidden=true;
 if(!allHands.checked||state?.winner==null||!('deck' in state))return;
 box.hidden=false;
 state.hands.forEach((hand,i)=>{
  const heading=document.createElement('strong'),cards=document.createElement('div');
  heading.textContent=playerName(i)+' · '+hand.length+' 张';cards.className='hand';
  cards.innerHTML=handGroups(state,i).map(cardMarkup).join('');
  box.append(heading);
  if(hand.length)box.append(cards);
 });
};
function needsResult(){return state.winner!==null}
function scheduleWinner(){
 envReady=false;clearTimeout(aiTimer);resultState=state;
 $('#end-turn').disabled=$('#settings-btn').disabled=true;
 hide('rules-modal');aiTimer=setTimeout(showWinner,1000);
}
function showWinner(){
 const s=resultState;if(s?.winner==null)return;
 $('#winner-text').textContent=s.winner===(s.seat??0)?'你赢了':playerName(s.winner)+' 获胜';
 const person=profileForSeat(s.winner);
 $('#result-profile').replaceChildren(...(person?[badge(person)]:[]));
 $('#winner-detail').textContent='手牌清空 · 第 '+s.turn+' 回合 · 共 '+s.players.length+' 人';
 $('#restart').hidden=$('#review-tools').hidden=false;
 $('#end-turn').hidden=$('#settings-btn').hidden=true;
 $('#host-review').hidden=!('deck' in s);
 hide('winner-screen',false);
}
$('#winner-close').onclick=()=>hide('winner-screen');
$('#env-actions').onclick=()=>{hide('env-modal');panels.openActions()};
$('#env-reopen').onclick=()=>{if(!state.pendingUranium)openEnvironmentModal()};
function onDisconnect(){
 if(!resultState)showMainMenu();
 notify('房间已关闭');
}

initMotion();fillSetup();
$('#single-player-btn').onclick=()=>openSinglePlayerSetup();
const onlineDialog=document.querySelector<HTMLDialogElement>('#online-dialog');
$('#online-btn').onclick=()=>onlineDialog.showModal();
$('#credits-btn').onclick=()=>document.querySelector<HTMLDialogElement>('#credits-dialog').showModal();
$('#create-room-btn').onclick=()=>{onlineDialog.close();openSinglePlayerSetup(true)};
const settingsDialog=document.querySelector<HTMLDialogElement>('#settings-dialog');
$('#settings-menu-btn').onclick=()=>settingsDialog.showModal();
$('#join-btn').onclick=()=>{onlineDialog.close();hide('landing-screen');document.body.dataset.view='join';hide('join-screen',false)};
$('#join-submit').onclick=()=>enterRoom();
$('#join-cancel').onclick=showMainMenu;
$('#room-start').onclick=()=>online.send('start').catch(errorNotice);
$('#leave').onclick=leaveRoom;
$('#setup-back').onclick=cancelSetup;$('#setup-cancel').onclick=cancelSetup;$('#setup-abandon').onclick=abandonToStart;
$('#last-turn-btn').onclick=()=>{
 $('#last-turn-logs').replaceChildren(...resultState.logs.filter(x=>x.turn===resultState.turn).map(x=>detailRow(x,playerName)));hide('last-turn-screen',false);
};
$('#last-turn-close').onclick=()=>hide('last-turn-screen');
$('#start-game').onclick=()=>startGame();
$('#settings-btn').onclick=resetToSetup;
$('#confirm-env').onclick=confirmEnvironment;
$('#rules-btn').onclick=()=>hide('rules-modal',false);
$('[data-close="rules-modal"]').onclick=()=>hide('rules-modal');
$('#end-turn').onclick=()=>{if(state.winner===null&&state.currentPlayer===humanPlayer()&&envReady)submit({type:'end-turn'},{type:'endTurn'})};
$('#modal-close').onclick=closeModal;
$('#setup-screen').onclick=e=>{if(e.target===e.currentTarget&&e.currentTarget instanceof HTMLElement&&e.currentTarget.id==='setup-screen')cancelSetup()};
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;if(!$('#setup-screen').classList.contains('hidden'))cancelSetup();else if(!$('#modal').hidden&&!state?.pendingUranium)closeModal()});
$('#play-card').onclick=playHuman;
$('#restart').onclick=async()=>{
 if(online.identity){
  if(resultState?.winner==null&&!await confirmAction('离开将解散当前房间，确定继续吗？'))return;
  try{await online.send('leave')}catch(error){errorNotice(error)}
  online.reset();
 }
 showMainMenu();
};
export async function initializeTable(){
$('#landing-screen').inert=true;
await initAccountUI(notify);
$('#landing-screen').inert=false;
document.body.dataset.view='start';
online.restore(renderRoom,notify,onDisconnect);
}
