import {createGame,playCard,playUtility,chooseUraniumTarget,setEnvironment,endTurn,aiTakeTurn,solutionMol} from './engine.js';
import {round2,ELEMENT_ORDER} from './chem-data.js';

let state=null, selectedIndex=null, aiTimer=null, envReady=false;
const $=s=>document.querySelector(s);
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
function clampSetupInput(id){const input=$(`#${id}`);const min=Number(input.min),max=Number(input.max);input.value=Math.max(min,Math.min(max,Math.round(Number(input.value)||min)))}
function fillSetup(){const p=$('#player-count'),a=$('#ai-count'),h=$('#hand-count');p.value=4;h.value=5;updateAIOptions();p.oninput=()=>{clampSetupInput('player-count');updateAIOptions()};a.oninput=()=>clampSetupInput('ai-count');h.oninput=()=>clampSetupInput('hand-count')}
function updateAIOptions(){const count=Math.max(2,Math.min(12,Number($('#player-count').value)||4));const ai=$('#ai-count');ai.max=count-1;ai.value=Math.min(count-1,Math.max(0,Number(ai.value)||count-1))}
function startGame(){state=createGame(Number($('#player-count').value),Number($('#hand-count').value),{aiCount:Number($('#ai-count').value),ph:$('#initial-ph').value,atmosphere:$('#initial-atmosphere').value});$('#landing-screen').classList.add('hidden');$('#setup-screen').classList.add('hidden');envReady=false;render();beginTurn()}
function openSinglePlayerSetup(){
 $('#setup-eyebrow').textContent='SINGLE PLAYER PARTY　/　GAME SETUP';
 $('#setup-title').textContent='建立实验室牌局';
 $('#setup-subhead').textContent='配置 2–12 人的单机 UNO 派对结构。';
 $('#start-game').innerHTML='开始实验 <span>→</span>';
 $('#landing-screen').classList.add('hidden');$('#setup-screen').classList.remove('hidden');
}
function resetToSetup(){openSinglePlayerSetup();clearTimeout(aiTimer)}
function showMainMenu(){clearTimeout(aiTimer);$('#setup-screen').classList.add('hidden');$('#feature-modal').classList.add('hidden');$('#landing-screen').classList.remove('hidden')}
function openFeatureModal(kind){
 const online=kind==='room';
 $('#feature-eyebrow').textContent=online?'ONLINE　/　CREATE ROOM':'LAB SETTINGS　/　COMING SOON';
 $('#feature-title').textContent=online?'创建房间':'设置';
 $('#feature-text').textContent=online?'联机房间功能将在后续版本开放。房间规则与玩家配置会沿用单机设置。':'更多实验室设置将在后续版本加入。当前对局设置仍可从单机入口配置。';
 $('#feature-modal').classList.remove('hidden');
}
function beginTurn(){if(!state||state.winner!==null)return;envReady=false;state.envSwitchAvailable=true;if(state.players[state.currentPlayer].isAI){clearTimeout(aiTimer);aiTimer=setTimeout(runAI,1000)}else{openEnvironmentModal()}}
function openEnvironmentModal(){$('#turn-ph').value=state.env.ph;$('#turn-atmosphere').value=state.env.atmosphere;$('#env-modal').classList.remove('hidden')}
function confirmEnvironment(){setEnvironment(state,$('#turn-ph').value,$('#turn-atmosphere').value);envReady=true;$('#env-modal').classList.add('hidden');render()}
function runAI(){if(!state||state.winner!==null||!state.players[state.currentPlayer].isAI)return;try{aiTakeTurn(state,state.currentPlayer);render();if(state.winner!==null)showWinner();else if(state.players[state.currentPlayer].isAI){clearTimeout(aiTimer);aiTimer=setTimeout(runAI,1000)}else beginTurn()}catch(error){state.logs.unshift({type:'burst',time:'',text:`AI 行动异常：${error.message}`});render();endTurn(state);beginTurn()}}
function render(){if(!state)return;$('#ph-label').textContent=state.env.ph==='acid'?'极酸 · pH 0':'极碱 · pH 14';$('#air-label').textContent=state.env.atmosphere==='air'?'空气':'稀有气体';$('#direction-label').textContent=state.direction===1?'顺时针 →':'逆时针 ←';$('#ap').innerHTML=`${state.actionPoints.toFixed(2)} <small>mol</small>`;$('#round').textContent=state.round;$('#deck-count').textContent=state.deck.length;$('#capacity').textContent=solutionMol(state).toFixed(2);const fill=$('#meter-fill'),capacity=solutionMol(state);fill.style.width=`${Math.min(100,capacity/15*100)}%`;fill.classList.toggle('warn',capacity>12&&capacity<=15);fill.classList.toggle('danger',capacity>15);$('#reaction-state').textContent=state.envSwitchAvailable?'等待环境选择':'出牌阶段';$('#solution-cards').className='species-grid'+(state.solution.length?'':' empty-state');$('#solution-cards').innerHTML=state.solution.length?state.solution.map(pill).join(''):'将物种投入反应池，观察电子转移';for(const [zone,selector] of [['gases','#gas-cards'],['solids','#solid-cards']]){$(`#${zone==='gases'?'gas-total':'solid-total'}`).textContent=state[zone].reduce((a,c)=>a+c.mol,0).toFixed(2)+' mol';$(selector).innerHTML=state[zone].length?state[zone].map(c=>`${pretty(c.species.formula)} <b>${c.mol.toFixed(2)}</b>`).join('　'):(zone==='gases'?'尚无气体':'尚无沉淀')}renderSeats();renderHand();renderLogs();$('#end-turn').disabled=state.currentPlayer!==humanPlayer()||!envReady}
function humanPlayer(){if(!state)return 0;return state.players[state.currentPlayer]?.isAI?state.players.findIndex(p=>!p.isAI):state.currentPlayer}
function renderSeats(){const seats=$('#seats');seats.innerHTML=state.players.map((p,i)=>`<div class="seat ${i===state.currentPlayer?'active':''} ${p.isAI?'ai':''}"><i>${i===0&&!p.isAI?'你':i+1}</i><span>${p.isAI?`AI ${i+1}`:i===0?'你':`玩家 ${i+1}`}</span><b>${state.hands[i].length} 张</b>${i===state.currentPlayer?'<em>当前</em>':''}</div>`).join('')}
function renderHand(){const player=humanPlayer();if(state.currentPlayer!==player){$('#hand').innerHTML='<div class="waiting-hand">当前行动由 AI 执行，AI 每次行动间隔 1 秒。</div>';$('#hand-size').textContent=state.hands[player].length;return}$('#hand-size').textContent=state.hands[player].length;$('#turn-label').textContent=player===0?'你的回合':`玩家 ${player+1} 的回合`;$(`#hand`).innerHTML=state.hands[player].map((c,i)=>cardMarkup(c,i)).join('');document.querySelectorAll('.card').forEach(el=>el.onclick=()=>openCardModal(+el.dataset.index))}
function pill(c){return `<div class="species-pill"><strong>${pretty(c.species.formula)}</strong><small>${({aqueous:'水溶液',solid:'固体',gas:'气体',liquid:'液体'})[c.species.state]||'物种'}</small><span>${c.mol.toFixed(2)}</span></div>`}
function cardMarkup(c,i){const utility=c.templateType==='UTILITY';return `<article class="card ${utility?'utility-card':''}" data-index="${i}"><div class="card-top">${utility?'功能牌':c.templateName}</div><div class="card-symbol">${utility?c.species.formula:pretty(c.species.formula)}</div><div class="card-name">${utility?'实验操作':c.species.state}</div><div class="card-bottom"><span>${utility?'ACTION':c.species.state.toUpperCase()}</span><b>${c.mol.toFixed(2)} mol</b></div></article>`}
function renderLogs(){$('#logs').innerHTML=state.logs.slice(0,45).map(x=>`<div class="log-item ${x.type}"><span class="log-time">${x.time||''}</span>${x.text}</div>`).join('')}
function openCardModal(i){const player=humanPlayer();if(!envReady||state.currentPlayer!==player)return;selectedIndex=i;const c=state.hands[player][i],utility=c.templateType==='UTILITY';$('#modal-name').textContent=utility?c.species.formula:pretty(c.species.formula);$('#modal-meta').textContent=`${c.species.state} · 手牌 ${c.mol.toFixed(2)} mol · 当前额度 ${state.actionPoints.toFixed(2)} mol`;$('[for="mol-range"]').classList.toggle('hidden',utility);$('#mol-range').classList.toggle('hidden',utility);$('.quick-values').classList.toggle('hidden',utility);$('.range-hints').classList.toggle('hidden',utility);$('#risk-warning').classList.toggle('hidden',utility);$('#play-card').textContent=utility?'打出功能牌 →':'投入反应池 →';if(!utility){const max=Math.min(c.mol,state.actionPoints);$('#mol-range').max=max;$('#mol-range').value=max;$('#max-mol').textContent=max.toFixed(2)+' mol';updateRange()}$('#modal').classList.toggle('utility-mode',utility);$('#modal').classList.remove('hidden')}
function updateRange(){const c=state.hands[humanPlayer()][selectedIndex];if(!c)return;const amount=round2(Number($('#mol-range').value));$('#mol-value').textContent=`将打出 ${amount.toFixed(2)} mol / 剩余 ${round2(c.mol-amount).toFixed(2)} mol / 当前额度 ${state.actionPoints.toFixed(2)} mol`;const risk=solutionMol(state)+amount;$('#risk-warning').textContent=risk>15?'⚠ 必然爆仓，无法出牌':risk>12?'接近 15.00 mol 上限，请谨慎投放':' '}
function closeModal(){$('#modal').classList.add('hidden')}
function playHuman(){const player=humanPlayer(),c=state.hands[player][selectedIndex];if(!c)return;const playerBefore=state.currentPlayer;try{const result=c.templateType==='UTILITY'?playUtility(state,player,selectedIndex):playCard(state,player,c.id,Number($('#mol-range').value));if(result?.requiresChoice==='uranium'){showUraniumChoice();return}closeModal();render();if(state.winner!==null)showWinner();else if(state.currentPlayer!==playerBefore)beginTurn();else{envReady=true;render()}}catch(error){$('#risk-warning').textContent=error.message}}
function showUraniumChoice(){const player=humanPlayer(),modal=$('.modal-card'),old=modal.querySelector('.uranium-choice');if(old)old.remove();const options=state.hands[player].map((c,i)=>({c,i,e:Object.keys(c.species.oxidationStates).find(x=>ELEMENT_ORDER.includes(x))})).filter(x=>x.e&&ELEMENT_ORDER.indexOf(x.e)<ELEMENT_ORDER.length-1);const box=document.createElement('div');box.className='uranium-choice';box.innerHTML='<p>选择一张手牌升阶，效果持续 5 回合</p>'+options.map(x=>`<button data-i="${x.i}">${x.e} → ${ELEMENT_ORDER[ELEMENT_ORDER.indexOf(x.e)+1]} · ${pretty(x.c.species.formula)}</button>`).join('');modal.append(box);box.querySelectorAll('button').forEach(btn=>btn.onclick=()=>{chooseUraniumTarget(state,player,Number(btn.dataset.i));closeModal();render();beginTurn()})}
function showWinner(){clearTimeout(aiTimer);$('#winner-text').textContent=state.winner===0?'你赢了':`${state.players[state.winner].name} 获胜`;$('#winner-detail').textContent=state.burstTriggered?'爆仓已结算。':'手牌清空，实验完成。';$('#winner-screen').classList.remove('hidden')}
function closeByData(){document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>$('#'+btn.dataset.close).classList.add('hidden'))}
fillSetup();
$('#single-player-btn').onclick=openSinglePlayerSetup;
$('#create-room-btn').onclick=()=>openFeatureModal('room');
$('#settings-menu-btn').onclick=()=>openFeatureModal('settings');
$('#feature-close').onclick=()=>$('#feature-modal').classList.add('hidden');
$('#setup-back').onclick=showMainMenu;
$('#start-game').onclick=startGame;$('#settings-btn').onclick=resetToSetup;$('#confirm-env').onclick=confirmEnvironment;$('#rules-btn').onclick=()=>$('#rules-modal').classList.remove('hidden');$('#clear-log').onclick=()=>{state.logs=[];renderLogs()};$('#end-turn').onclick=()=>{if(state.currentPlayer===humanPlayer()&&envReady){endTurn(state);render();beginTurn()}};$('#modal-close').onclick=closeModal;$('#modal').onclick=e=>{if(e.target.id==='modal')closeModal()};$('#play-card').onclick=playHuman;$('#mol-range').oninput=updateRange;document.querySelectorAll('.quick-values button').forEach(btn=>btn.onclick=()=>{const c=state.hands[humanPlayer()][selectedIndex];const max=Math.min(c.mol,state.actionPoints,15-solutionMol(state));const value=btn.dataset.mol==='max'?Math.max(.01,max):Math.min(Number(btn.dataset.mol),max);$('#mol-range').value=round2(value);updateRange()});$('#restart').onclick=()=>{state=null;$('#winner-screen').classList.add('hidden');showMainMenu()};closeByData();
