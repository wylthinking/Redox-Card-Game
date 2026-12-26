import {initPanels,detailRow} from './panels.js';
import {availableActions,type TableAction} from './engine.js';
import {account,badge,displayName,initAccountUI,roomCredentials} from './account-ui.js';
import type {RoomProfile} from './types.js';
import type {Config,Environment,GameState,RoomView,PublicState,Card,ClientIntent,EngineIntent} from './types.js';
import {createGame,nextAIIntent,solutionMol,projectedSolutionMol,maxInitialHand,maxSafeMol,DECK_LIMIT} from './engine.js';
import {round2} from './chem-data.js';
import {localTransport,onlineTransport as online} from './transport.js';
function $(s:'#mol-input'|'#mol-range'|'#join-code'|'#join-name'|'#host-name'):HTMLInputElement;
function $(s:'#turn-ph'|'#turn-atmosphere'|'#initial-ph'|'#initial-atmosphere'):HTMLSelectElement;
function $(s:'#start-game'|'#join-submit'|'#play-card'|'#settings-btn'|'#end-turn'|'#clear-log'|'#room-start'):HTMLButtonElement;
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

let state:ViewState=null,selectedIndex:number=null,aiTimer=null,envReady=false,setupOrigin='start',steps=0;
let noticeTimer, resultState:ViewState=null, seenBursts=0;
function clearResult(){
 resultState=null;seenBursts=0;panels.reset();clearBefore=0;
 $('#restart').hidden=$('#review-tools').hidden=$('#review-hands').hidden=true;
 $('#review-hands').replaceChildren();allHands.checked=false;
 $('#end-turn').hidden=$('#settings-btn').hidden=false;
 hide('winner-screen');hide('last-turn-screen');
}
function notify(message){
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
function hide(id,hidden=true){$('#'+id).classList.toggle('hidden',hidden)}
function errorNotice(error){notify(error.message)}

function pretty(formula){
 const subs={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉'};
 const sups={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'};
 const raw=String(formula);
 let base=raw, magnitude='', sign='';
 const caretCharge=raw.match(/\^(\d*)([+-])$/);
 const elementIon=raw.match(/^([A-Z][a-z]?)(\d+)([+-])$/);
 const signOnly=raw.match(/([+-])$/);
 if(caretCharge){base=raw.slice(0,-caretCharge[0].length);magnitude=caretCharge[1];sign=caretCharge[2]}
 else if(elementIon){base=elementIon[1];magnitude=elementIon[2];sign=elementIon[3]}
 else if(signOnly){base=raw.slice(0,-1);sign=signOnly[1]}
 const charge=sign?`${magnitude&&magnitude!=='1'?magnitude.split('').map(n=>sups[n]).join(''):''}${sign==='+'?'⁺':'⁻'}`:'';
 return base.replace(/\^/g,'').replace(/\d/g,n=>subs[n]||n)+charge;
}
const setupFields=['#player-count','#ai-count','#hand-count'].map(s=>document.querySelector<HTMLInputElement>(s));
function setupError(field){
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
 catch(error){$('#setup-error').textContent=error.message;return}
 clearResult();
 document.body.dataset.view='game';$('#landing-screen').classList.add('hidden');$('#setup-screen').classList.add('hidden');envReady=false;render();beginTurn()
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
 for(const field of [...setupFields,$('#initial-ph'),$('#initial-atmosphere'),$('#host-name')])field.value='';
 updateDealHint();
 roomMode=createRoom===true;$('#host-field').hidden=!roomMode||!!account;$('#setup-error').textContent='';
 const inGame=state!==null;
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
 document.body.dataset.view='setup';$('#landing-screen').classList.add('hidden');$('#setup-screen').classList.remove('hidden');
}
function resetToSetup(){if(resultState)return;if(online.identity)return leaveRoom();clearTimeout(aiTimer);openSinglePlayerSetup()}
function cancelSetup(){if(setupOrigin==='game'&&state){$('#setup-screen').classList.add('hidden');document.body.dataset.view='game';render();if(needsResult())scheduleWinner();else if(state.players[state.currentPlayer].isAI)aiTimer=setTimeout(runAI,1000);return}$('#setup-screen').classList.add('hidden');showMainMenu()}
function abandonToStart(){if(!state)return showMainMenu();if(!window.confirm('返回开始界面会放弃当前对局，确定继续吗？'))return;showMainMenu()}
function showMainMenu(){
 clearTimeout(aiTimer);clearResult();closeModal();state=null;envReady=false;members=[];
 for(const id of ['setup-screen','env-modal','winner-screen','last-turn-screen','rules-modal','lobby','join-screen'])hide(id);
 document.body.dataset.view='start';hide('landing-screen',false);
}
function beginTurn(){
 if(!state||state.winner!==null||online.identity)return;
 envReady=false;steps=0;clearTimeout(aiTimer);render();
 if(state.players[state.currentPlayer].isAI)aiTimer=setTimeout(runAI,1000);
 else openEnvironmentModal();
}
function openEnvironmentModal(){
 $('#turn-ph').value=state.env.ph;$('#turn-atmosphere').value=state.env.atmosphere;hide('env-modal',false);
}
function submit(intent:EngineIntent,remote:ClientIntent){
 if(online.identity){online.dispatch(remote).catch(errorNotice);return}
 const before=state.turn;
 try{
  dispatchLocal(intent);
  hide('env-modal');closeModal();
  envReady=!state.envSwitchAvailable&&!state.pendingUranium;
  render();
  if(needsResult())scheduleWinner();
  else if(state.pendingUranium)showUraniumChoice();
  else if(before!==state.turn)beginTurn();
 }catch(error){errorNotice(error)}
}
function confirmEnvironment(){
 const env=readEnvironment('turn');
 submit({type:'set-environment',...env},{type:'env',...env});
}
function runAI(){
 if(!state||!("deck" in state)||online.identity||state.winner!==null||!state.players[state.currentPlayer].isAI)return;
 const turn=state.turn;
 try{dispatchLocal(nextAIIntent(state,steps++))}
 catch(error){notify(error.message);dispatchLocal({type:'end-turn'})}
 render();
 if(needsResult())scheduleWinner();
 else if(state.turn!==turn)beginTurn();
 else aiTimer=setTimeout(runAI,1000);
}
async function enterRoom(config?:Config){
 const creating=!!config,button=creating?$('#start-game'):$('#join-submit');
 const code=creating?'':$('#join-code').value.trim().toUpperCase();
 const target=creating?$('#setup-error'):$('#join-error');
 if(!creating&&!/^[A-Z0-9]{6}$/.test(code)){target.textContent='请输入六位房间码';return}
 button.disabled=true;
 try{
  await online.enter(code,{...config,...roomCredentials($(creating?'#host-name':'#join-name').value)});
 }catch(error){target.textContent=error.message}
 finally{button.disabled=false}
}
async function leaveRoom(){
 if(state?.winner==null&&!confirm('确定离开？房主离开或对局中主动退出会解散房间。'))return;
 try{await online.send('leave');online.reset();showMainMenu()}catch(error){errorNotice(error)}
}
function renderRoom(view:RoomView,id:string){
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
 renderOnlineGame(view.state);
}
function renderOnlineGame(snapshot:PublicState){
 document.body.dataset.view='game';state=snapshot;
 const mine=state.currentPlayer===state.seat&&state.winner===null;
 envReady=mine&&!state.envSwitchAvailable&&!state.pendingUranium;
 render();
 if(needsResult())scheduleWinner();
 else if(mine&&state.envSwitchAvailable)openEnvironmentModal();
 else if(mine&&state.pendingUranium)showUraniumChoice();
}

function render(){
 if(!state)return;
 $('#ph-label').textContent=state.env.ph==='acid'?'极酸 · pH 0':'极碱 · pH 14';
 $('#air-label').textContent=state.env.atmosphere==='air'?'空气':'稀有气体';
 $('#direction-label').textContent=state.direction===1?'顺时针 →':'逆时针 ←';
 $('#ap').innerHTML=`${state.actionPoints.toFixed(2)} <small>mol</small>`;
 $('#round').textContent=String(state.turn);
 $('#settings-btn').disabled=state.winner!==null;
 $('#settings-btn').textContent=online.identity?'离开房间':'返回设置';
 $('#clear-log').disabled=false;
 $('#clear-log').hidden=!!online.identity;
 $('#deck-count').textContent=String('deckCount' in state?state.deckCount:state.deck.length);
 $('#capacity').textContent=solutionMol(state).toFixed(2);
 const fill=$('#meter-fill'),capacity=solutionMol(state);
 fill.style.width=`${Math.min(100,capacity/15*100)}%`;
 fill.classList.toggle('warn',capacity>12&&capacity<=15);
 fill.classList.toggle('danger',capacity>15);
 $('#reaction-state').textContent=state.winner!==null?'实验完成':state.envSwitchAvailable?'等待环境选择':'出牌阶段';
 $('#solution-cards').className='species-grid'+(state.solution.length?'':' empty-state');
 $('#solution-cards').innerHTML=state.solution.length?state.solution.map(pill).join(''):'将物种投入反应池，观察电子转移';
 for(const [zone,selector] of [['gases','#gas-cards'],['solids','#solid-cards']]){$(`#${zone==='gases'?'gas-total':'solid-total'}`).textContent=state[zone].reduce((a,c)=>a+c.mol,0).toFixed(2)+' mol';
 $(selector).innerHTML=state[zone].length?state[zone].map(c=>`${pretty(c.species.formula)} <b>${c.mol.toFixed(2)}</b>`).join('　'):(zone==='gases'?'尚无气体':'尚无沉淀')}
 renderSeats();
 renderHand();
 renderLogs();
 panels.refresh();
 if(state.burstCount>seenBursts&&state.winner===null){
  seenBursts=state.burstCount;notify(playerName(state.lastBurstPlayer)+' 爆仓，溶液已清空，轮到 '+playerName(state.currentPlayer));
 }
 $('#env-reopen').hidden=!(state.envSwitchAvailable&&state.currentPlayer===humanPlayer()&&state.winner===null);
 $('#end-turn').disabled=state.winner!==null||state.currentPlayer!==humanPlayer()||!envReady}
function humanPlayer(){
 if(state.seat!==undefined)return state.seat;
 return state.players[state.currentPlayer].isAI?state.players.findIndex(p=>!p.isAI):state.currentPlayer;
}
function renderSeats(){
 $('#seats').replaceChildren(...state.players.map((p,i)=>{
  const row=document.createElement('div');
  row.className='seat'+(i===state.currentPlayer?' active':'')+(p.isAI?' ai':'');
  const person=profileForSeat(i);
  const count=document.createElement('b'),cards=state.hands[i];
  count.textContent=(Array.isArray(cards)?cards.length:cards.count)+' 张'+(i===state.seat?' · 你':'')+(i===state.currentPlayer?' · 当前':'');
  if(person){
   row.classList.add('has-profile');
   row.append(badge(person));
  }else{
   const number=document.createElement('i'),name=document.createElement('span');
   number.textContent=String(i+1);name.textContent=p.name;
   row.append(number,name);
  }
  row.append(count);
  return row;
 }));
}
function renderHand(){
 const player=humanPlayer(),hand=handOf(player);
 $('#turn-label').textContent=playerName(state.currentPlayer)+(state.winner===null?' 的回合':' 获胜');
 $('#hand-owner').textContent=playerName(player)+' 的手牌';
 $('#hand-size').textContent=String(hand.length);
 if(state.winner===null&&state.seat===undefined&&state.currentPlayer!==player){
  $('#hand').innerHTML='<div class="waiting-hand">AI 行动中，每次间隔 1 秒。</div>';return;
 }
 $('#hand').innerHTML=hand.map(cardMarkup).join('');
 if(state.winner===null)document.querySelectorAll<HTMLElement>('#hand .card').forEach(el=>el.onclick=()=>openCardModal(+el.dataset.index));
}

function pill(c:Card){return `<div class="species-pill"><strong>${pretty(c.species.formula)}</strong><small>${({aqueous:'水溶液',solid:'固体',gas:'气体',liquid:'液体'})[c.species.state]||'物种'}</small><span>${c.mol.toFixed(2)}</span></div>`}
function cardMarkup(c:Card,i:number){
 const utility=c.templateType==='UTILITY';
 const phase=({aqueous:'水溶液',gas:'气体',solid:'固体',liquid:'液体'})[c.species.state];
 return '<article class="card '+(utility?'utility-card':'')+'" data-index="'+i+'"><div class="card-top">'+
  (utility?'✦':'⚗')+'</div><div class="card-symbol">'+(utility?c.species.formula:pretty(c.species.formula))+
  '</div><div class="card-name">'+(utility?'功能牌':phase)+'</div><div class="card-bottom"><b>'+
  (utility?'整张使用':c.mol.toFixed(2)+' mol')+'</b></div></article>';
}
function logRow(x:GameState['logs'][number]){
 const row=document.createElement('div'),time=document.createElement('span');
 row.className='log-item '+x.type;time.className='log-time';time.textContent=x.time||'';
 const person=profileForSeat(x.player);
 if(person)time.append(badge(person,true));
 row.append(time,document.createTextNode(x.text.replace(/玩家 (\d+)/g,(label,n)=>profileForSeat(+n-1)?playerName(+n-1):label)));
 return row;
}
let clearBefore=0;
function renderLogs(){$('#logs').replaceChildren(...state.logs.slice(0,Math.min(45,Math.max(0,state.logs.length-clearBefore))).map(logRow))}
const amountField=$('#mol-input'),slider=$('#mol-range');
function openCardModal(i){
 const player=humanPlayer();
 if(resultState||!envReady||state.currentPlayer!==player||state.winner!==null)return;
 selectedIndex=i;
 const c=handOf(player)[i],utility=c.templateType==='UTILITY';
 $('#modal-name').textContent=utility?c.species.formula:pretty(c.species.formula);
 $('#modal-meta').textContent=utility?'功能牌 · 需要 1.00 mol 额度':'手牌 '+c.mol.toFixed(2)+' mol';
 $('#split-controls').hidden=utility;
 $('#risk-warning').textContent='';
 $('#play-card').textContent=utility?'打出功能牌 →':'投入反应池 →';
 $('#play-card').disabled=utility?state.actionPoints<1:state.actionPoints<.01;
 if(!utility){
  const max=round2(Math.min(c.mol,state.actionPoints));
  amountField.max=slider.max=String(max);
  amountField.value=max.toFixed(2);
  $('#max-mol').textContent=max.toFixed(2)+' mol';
  updateRange(true);
 }
 $('#modal').classList.remove('hidden');
}
function updateRange(commit=false){
 const c=state&&handOf(humanPlayer())[selectedIndex];
 if(!c||c.templateType==='UTILITY')return false;
 const limit=round2(Math.min(c.mol,state.actionPoints)),n=amountField.valueAsNumber;
 const valid=Number.isFinite(n)&&n>=.01&&n<=limit&&round2(n)===n;
 const warning=$('#risk-warning');
 warning.textContent='';
 if(valid){
  slider.value=String(n);
  if(commit)amountField.value=n.toFixed(2);
  const risk=projectedSolutionMol(state,c.species,n);
  warning.textContent=risk>15?'⚠ 必然爆仓，无法出牌':risk>12?'接近 15.00 mol 上限，请谨慎投放':'';
 }else if(commit)warning.textContent=limit<.01?'额度不足，请结束回合':'请输入 0.01–'+limit.toFixed(2)+' mol，最多两位小数';
 $('#mol-value').textContent='将打出 '+(valid?n.toFixed(2):'—')+' mol / 剩余 '+(valid?round2(c.mol-n).toFixed(2):'—')+' mol / 当前额度 '+state.actionPoints.toFixed(2)+' mol';
 return valid&&projectedSolutionMol(state,c.species,n)<=15;
}
amountField.oninput=()=>updateRange();
amountField.onblur=()=>updateRange(true);
amountField.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#play-card').click()}};
slider.oninput=()=>{amountField.value=slider.valueAsNumber.toFixed(2);updateRange()};
document.querySelectorAll<HTMLButtonElement>('.quick-values button').forEach(btn=>btn.onclick=()=>{
 const c=handOf(humanPlayer())[selectedIndex];
 let n=Math.min(c.mol,state.actionPoints);
 if(btn.dataset.mol==='max'){
  n=maxSafeMol(state,c);
  if(!n){$('#risk-warning').textContent='当前没有可安全投放的额度';return}
 }else n=Math.min(n,Number(btn.dataset.mol));
 amountField.value=n.toFixed(2);updateRange(true);
});
function closeModal(){
 hide('modal');selectedIndex=null;
 $('#modal .uranium-choice')?.remove();
 $('#play-card').hidden=$('#modal-close').hidden=false;
}
function playHuman(){
 const player=humanPlayer(),card=handOf(player)[selectedIndex];
 if(!card)return;
 const cardId=card.id;
 if(card.templateType==='UTILITY'){
  submit({type:'play-utility',player,index:selectedIndex},{type:'utility',cardId});
 }else{
  if(!updateRange(true)){amountField.focus();return}
  const mol=round2(amountField.valueAsNumber);
  submit({type:'play-card',player,cardId,mol},{type:'playCard',cardId,mol});
 }
}
function showUraniumChoice(){
 hide('modal',false);$('#modal-name').textContent='铀 · 选择升阶目标';
 $('#modal-meta').textContent='效果持续 5 回合';$('#risk-warning').textContent='';
 $('#split-controls').hidden=$('#play-card').hidden=$('#modal-close').hidden=true;
 const box=document.createElement('div');
 box.className='uranium-choice';
 for(const a of availableActions(state,humanPlayer())){
  const button=document.createElement('button');
  button.textContent=a.label;button.onclick=()=>executeAction(a);
  box.append(button);
 }
 $('#modal .modal-card').append(box);
}
function executeAction(a:TableAction){
 if(a.reason||!state||state.winner!==null||state.currentPlayer!==humanPlayer())return;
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
  cards.innerHTML=hand.map(cardMarkup).join('');
  box.append(heading);
  if(hand.length)box.append(cards);
 });
};
function needsResult(){return state.winner!==null}
function scheduleWinner(){
 envReady=false;clearTimeout(aiTimer);resultState=state;
 $('#end-turn').disabled=$('#settings-btn').disabled=$('#clear-log').disabled=true;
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
$('#env-reopen').onclick=openEnvironmentModal;
function onDisconnect(){
 if(!resultState)showMainMenu();
 notify('房间已关闭');
}

fillSetup();
$('#single-player-btn').onclick=()=>openSinglePlayerSetup();
$('#create-room-btn').onclick=()=>openSinglePlayerSetup(true);
$('#settings-menu-btn').onclick=()=>openSinglePlayerSetup();
$('#join-btn').onclick=()=>{hide('landing-screen');document.body.dataset.view='join';hide('join-screen',false)};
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
$('#clear-log').onclick=()=>{if(!online.identity){clearBefore=state.logs.length;renderLogs()}};
$('#end-turn').onclick=()=>{if(state.winner===null&&state.currentPlayer===humanPlayer()&&envReady)submit({type:'end-turn'},{type:'endTurn'})};
$('#modal-close').onclick=closeModal;
$('#modal').onclick=e=>{if(e.target===e.currentTarget&&e.currentTarget instanceof HTMLElement&&e.currentTarget.id==='modal'&&!state.pendingUranium)closeModal()};
$('#setup-screen').onclick=e=>{if(e.target===e.currentTarget&&e.currentTarget instanceof HTMLElement&&e.currentTarget.id==='setup-screen')cancelSetup()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#setup-screen').classList.contains('hidden'))cancelSetup()});
$('#play-card').onclick=playHuman;
$('#restart').onclick=async()=>{
 if(online.identity){
  if(resultState?.winner==null&&!confirm('离开将解散当前房间，确定继续吗？'))return;
  try{await online.send('leave')}catch(error){errorNotice(error)}
  online.reset();
 }
 showMainMenu();
};
$('#landing-screen').inert=true;
await initAccountUI(notify);
$('#landing-screen').inert=false;
document.body.dataset.view='start';
online.restore(renderRoom,notify,onDisconnect);
