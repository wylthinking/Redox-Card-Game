// Native dialogs release focus and the top layer through close(). CSS keeps
// the outgoing pixels visible during the exit transition, without a second modal.
const dialog=document.querySelector<HTMLDialogElement>('#confirm-dialog');
let pending=false;
export function confirmAction(message:string):Promise<boolean>{
 if(pending)return Promise.resolve(false);
 pending=true;
 dialog.returnValue='cancel';
 dialog.querySelector('#confirm-message').textContent=message;
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>{
   pending=false;
   resolve(dialog.returnValue==='accept');
  },{once:true});
  dialog.showModal();
 });
}

const triggers=new WeakMap<HTMLElement,HTMLElement>();
export function setPanelVisible(panel:HTMLElement,visible:boolean){
 const floating=panel.classList.contains('lab-window');
 if(visible===(floating?!panel.hidden:!panel.classList.contains('hidden')))return;
 const active=document.activeElement;
 if(visible&&active instanceof HTMLElement)triggers.set(panel,active);
 // Ignore pointer and keyboard input immediately, even during a fade-out.
 panel.inert=!visible;
 if(floating)panel.hidden=!visible;
 else panel.classList.toggle('hidden',!visible);
 if(!visible&&active&&panel.contains(active)){
  const trigger=triggers.get(panel);
  if(trigger?.isConnected)trigger.focus({preventScroll:true});
 }
}
