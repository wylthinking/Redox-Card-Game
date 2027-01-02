import {motionLevel} from './preferences.ts';
// The text box remains the form value. The cylinder only ever owns six neighbours.
export function numberWheel(field:HTMLInputElement,fallback:()=>number){
 const digit=field.hasAttribute('data-digit'),unit=1;
 const box=document.createElement('span');
 box.className='number-wheel';box.dataset.for=field.id;
 field.before(box);box.append(field);
 const slots=Array.from({length:6},()=>{
  const slot=document.createElement('span');slot.setAttribute('aria-hidden','true');box.append(slot);return slot;
 });
 const min=()=>Math.round(+field.min*unit),max=()=>Math.round(+field.max*unit);
 const wrap=(v:number)=>((v%10)+10)%10;
 const clamp=(v:number)=>digit?wrap(v):Math.max(min(),Math.min(max(),v));
 const format=(v:number)=>String(digit?wrap(v):v);
 let frame=0,position=0,velocity=0,active=-1,y=0,last=0,moved=false,origin=0,internal=false;
 function stop(){
  cancelAnimationFrame(frame);frame=0;active=-1;box.classList.remove('spinning');
 }
 function paint(){
  const center=Math.round(position);
  const empty=!field.value;
  box.toggleAttribute('data-empty',empty);
  slots.forEach((s,i)=>{
   const offset=i<3?i-3:i-2,value=center+offset;
   const d=value-position;
   s.textContent=!digit&&(value<min()||value>max())?'':format(value);
   s.style.transform='translateY('+d*24+'px) rotateX('+(-d*29)+'deg) scale('+(1-.1*Math.abs(d))+')';
   s.style.opacity=String(Math.max(0,.84-.27*Math.abs(d)));
  });
  field.style.transform='translateY('+((center-position)*20)+'px)';
 }
 function sync(){
  if(internal)return;
  stop();position=clamp(Number.isFinite(field.valueAsNumber)?Math.round(field.valueAsNumber*unit):Math.round(fallback()*unit));paint();
 }
 function move(next:number){
  if(max()<min())return;
  position=clamp(next);
  const value=format(Math.round(position));
  if(value!==field.value){
   field.value=value;internal=true;
   try{field.dispatchEvent(new Event('input',{bubbles:true}))}finally{internal=false}
  }
  paint();
 }
 function settle(){
  cancelAnimationFrame(frame);
  if(motionLevel()!=='full')velocity=0;
  let previous=performance.now();
  function tick(now:number){
   const dt=Math.max(1,Math.min(32,now-previous));previous=now;
   velocity*=Math.exp(-dt/105);
   if(Math.abs(velocity)>.002&&clamp(position+velocity*dt)!==position){
    move(position+velocity*dt);frame=requestAnimationFrame(tick);
   }else{move(Math.round(position));stop()}
  }
  tick(previous);
 }
 function step(delta:number){
  sync();move(position+delta);
 }
 field.addEventListener('keydown',e=>{
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();step(e.key==='ArrowUp'?1:-1)}
 });
 field.addEventListener('input',sync);
 field.addEventListener('blur',sync);
 box.addEventListener('wheel',e=>{
  if(!e.deltaY||e.ctrlKey)return;
  e.preventDefault();step(Math.sign(e.deltaY));
 },{passive:false});
 box.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  e.preventDefault();sync();active=e.pointerId;origin=y=e.clientY;last=performance.now();moved=false;velocity=0;
  box.setPointerCapture(active);
 };
 box.onpointermove=e=>{
  if(e.pointerId!==active||(!moved&&Math.abs(e.clientY-origin)<4))return;
  moved=true;box.classList.add('spinning');
  const now=performance.now(),delta=(y-e.clientY)/24;
  velocity=Math.max(-.045,Math.min(.045,delta/Math.max(14,now-last)));
  last=now;y=e.clientY;move(position+delta);
 };
 box.onpointerup=e=>{
  if(active!==e.pointerId)return;
  active=-1;
  if(moved){if(performance.now()-last>85)velocity=0;settle();return}
  const r=box.getBoundingClientRect(),delta=Math.round((e.clientY-r.top-r.height/2)/24);
  if(delta)step(delta);
  else{field.focus({preventScroll:true});field.select()}
 };
 box.onlostpointercapture=box.onpointercancel=e=>{if(active===e.pointerId)sync()};
 document.addEventListener('motionlevel',()=>{if(frame&&motionLevel()!=='full')sync()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)sync()});
 sync();return sync;
}

export function molWheels(box:HTMLElement,amount:HTMLInputElement){
 const places=[1000,100,10,1];
 let internal=false;
 const digits=places.map((place,i)=>{
  if(place===10){
   const dot=document.createElement('b');dot.textContent='.';box.append(dot);
  }
  const input=document.createElement('input');
  input.id='digit-'+place;input.type='number';input.inputMode='numeric';
  input.min='0';input.max='9';input.dataset.digit=String(place);
  input.setAttribute('aria-label',['十位','个位','十分位','百分位'][i]);
  box.append(input);
  const sync=numberWheel(input,()=>0);
  input.oninput=()=>{
   if(internal)return;
   const valid=digits.every(d=>d.input.parentElement.hidden||Number.isInteger(d.input.valueAsNumber)&&d.input.validity.valid);
   const cents=digits.reduce((v,d)=>v+(d.input.parentElement.hidden?0:d.input.valueAsNumber*d.place),0);
   amount.value=valid?(cents/100).toFixed(2):'';
   internal=true;
   try{amount.dispatchEvent(new Event('input',{bubbles:true}))}finally{internal=false}
  };
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('play-card').click()}};
  return {place,input,sync};
 });
 return (cardMol?:number)=>{
  if(internal)return;
  if(cardMol!==undefined)digits[0].input.parentElement.hidden=cardMol<10;
  const cents=Math.round(amount.valueAsNumber*100);
  const valid=Number.isFinite(cents)&&cents>=0&&cents<(digits[0].input.parentElement.hidden?1000:10000);
  for(const d of digits){
   d.input.value=valid?String(Math.floor(cents/d.place)%10):'';
   d.sync();
  }
 };
}
