const root=document.documentElement;
const labels={full:'完整',lite:'精简',off:'关闭'};
type Level=keyof typeof labels;
export const motionLevel=()=>root.dataset.motion as Level;

export function initPreferences(){
 const theme=document.getElementById('theme-btn'),sound=document.getElementById('sound-btn');
 const controls=document.querySelectorAll<HTMLButtonElement>('[data-motion-control]');
 const key='redox.appearance.v1';
 let saved:{theme?:string;muted?:boolean;motion?:Level}={};
 try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{/* Storage is optional. */}
 let dark=saved.theme==='dark', muted=saved.muted!==false;
 let motion:Level=Object.hasOwn(labels,saved.motion)?saved.motion:
  matchMedia('(prefers-reduced-motion: reduce)').matches?'off':'full';
 function render(){
  root.dataset.theme=dark?'dark':'light';
  root.dataset.motion=motion;
  theme.setAttribute('aria-pressed',String(dark));
  sound.setAttribute('aria-pressed',String(muted));
  theme.setAttribute('aria-label',theme.title=dark?'深色模式 · 切换到浅色':'浅色模式 · 切换到深色');
  sound.setAttribute('aria-label',sound.title=(muted?'静音':'音效已开启')+' · 暂无音效资源');
  controls.forEach(button=>{
   button.querySelector('span').textContent=labels[motion];
   button.setAttribute('aria-label',button.title='动画 · '+labels[motion]+'（点击切换）');
  });
  try{localStorage.setItem(key,JSON.stringify({theme:root.dataset.theme,muted,motion}))}catch{/* In-memory fallback. */}
 }
 theme.onclick=()=>{dark=!dark;render()};
 sound.onclick=()=>{muted=!muted;render()};
 controls.forEach(button=>button.onclick=()=>{
  motion=motion==='full'?'lite':motion==='lite'?'off':'full';
  render();document.dispatchEvent(new Event('motionlevel'));
 });
 render();
}
