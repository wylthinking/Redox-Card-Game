import {confirmAction} from './ui/dialogs.ts';
import {messageOf,isProfile,isAccount,object} from '../shared/protocol.ts';
import type {Account,Profile,RoomProfile} from '../shared/types.ts';

const key='redox.account.v1';
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=(id:string)=>el<HTMLInputElement>(id);
const auth=el<HTMLDialogElement>('auth-dialog'),profile=el<HTMLDialogElement>('profile-dialog');
const admin=el<HTMLDialogElement>('admin-dialog'),viewer=el<HTMLDialogElement>('public-dialog');
export let account:Account|null=null;
let token='',registering=false;
let notify:(msg:string)=>void;
const error=(dialog:HTMLDialogElement,message='')=>dialog.querySelector<HTMLElement>('[role=alert]').textContent=message;
const count=(text:string)=>Array.from(text).length;
const node=(tag:string,text:string)=>{
 const item=document.createElement(tag);
 item.textContent=text;
 return item;
};
export function roomCredentials(nickname:string){
 return account?{accountToken:token}:{nickname};
}
async function api(path:string,method='GET',body?:object){
 const blob=body instanceof Blob;
 const response=await fetch('/api/'+path,{method,
  signal:path==='auth/me'?AbortSignal.timeout(6000):undefined,
  headers:{...(token&&!path.startsWith('users/')?{Authorization:'Bearer '+token}:{}),
   ...(body?{'Content-Type':blob?body.type:'application/json'}:{})},
  body:blob?body:JSON.stringify(body)
 });
 if(response.status===204)return {};
 const data:unknown=await response.json();
 if(!object(data))throw Error('账号响应无效');
 if(!response.ok){
  if(response.status===401&&token){
   setAccount(null,'');
   for(const dialog of [passwordDialog,profile,admin])if(dialog.open)dialog.close();
   notify('登录已失效，请重新登录');
  }
  throw Error(typeof data.error==='string'?data.error:'账号操作失败');
 }
 return data;
}
async function userApi(...args:Parameters<typeof api>){
 const data=await api(...args);
 if(!isAccount(data.user))throw Error('账号资料无效');
 return data.user;
}
function setAccount(user:Account|null,next=token){
 account=user;token=next;
 if(token)localStorage.setItem(key,token);else localStorage.removeItem(key);
 el('guest-actions').hidden=!!user;
 el('account-actions').hidden=!user;
 el('admin-btn').hidden=user?.role!=='admin';
 input('join-name').closest('label').hidden=!!user;
 el('profile-btn').replaceChildren();
 if(user)el('profile-btn').append(face(user),node('strong',user.nickname),node('small','个人资料 ›'));
}
export async function initAccountUI(report:(message:string)=>void){
 notify=report;
 try{
  token=localStorage.getItem(key)||'';
  if(token)setAccount(await userApi('auth/me'));
 }catch(e){report('恢复账号失败 · '+messageOf(e))}
}
function face(p:Profile){
 const icon=node('span',p.avatarUrl?'':Array.from(p.nickname)[0]||'客');
 icon.className='portrait';
 if(/^\/api\/avatars\/[0-9a-f-]{36}$/.test(p.avatarUrl)){
  const img=new Image();
  img.alt='';img.src=p.avatarUrl;
  img.onerror=()=>{icon.textContent=Array.from(p.nickname)[0]||'客'};
  icon.append(img);
 }
 return icon;
}
export function displayName(p:RoomProfile){
 return p.accountId||p.nickname==='游客'?p.nickname:'游客 · '+p.nickname;
}
export function badge(p:RoomProfile,compact=false){
 const button=document.createElement('button');
 button.className='profile-badge'+(compact?' compact':'');
 button.title='查看 '+displayName(p)+' 的资料';
 button.append(face(p),node('strong',displayName(p)));
 if(!compact&&p.signature)button.append(node('small',p.signature));
 button.onclick=()=>showProfile(p);
 return button;
}
async function showProfile(p:RoomProfile){
 error(viewer);
 viewer.dataset.owner=p.accountId||'';
 const info=el('public-info');
 info.textContent='读取中…';viewer.showModal();
 try{
  const current=p.accountId?await api('users/'+p.accountId+'/profile'):p;
  if(!isProfile(current))throw Error('个人资料无效');
  if(!viewer.open||viewer.dataset.owner!==(p.accountId||''))return;
  info.replaceChildren(face(current),node('h2',displayName({...p,...current})),node('p',current.signature||'暂无签名'));
 }catch(e){info.textContent='';error(viewer,messageOf(e))}
}
document.querySelectorAll<HTMLDialogElement>('.account-dialog:not(#confirm-dialog)').forEach(dialog=>{
 dialog.querySelector<HTMLButtonElement>('.modal-close').onclick=()=>dialog.close();
});
let authVersion=0;
async function openAuth(create:boolean){
 const version=++authVersion;
 registering=create;
 error(auth);
 el<HTMLFormElement>('auth-form').reset();
 el('auth-title').textContent=create?'注册账号':'账号登录';
 el('register-field').hidden=!create;
 input('password').autocomplete=create?'new-password':'current-password';
 el('auth-submit').textContent=create?'注册并登录':'登录';
 const submit=el<HTMLButtonElement>('auth-submit');
 submit.disabled=create;
 auth.showModal();input('username').focus();
 if(create)try{
  const config=await api('auth/config');
  if(version!==authVersion||!auth.open)return;
  submit.disabled=config.registrationEnabled!==true;
  if(submit.disabled)error(auth,'当前已关闭注册，请联系管理员。');
 }catch(e){if(version===authVersion)error(auth,messageOf(e))}
}
el('login-btn').onclick=()=>openAuth(false);
el('register-btn').onclick=()=>openAuth(true);
auth.onclose=()=>{if(!auth.open)input('password').value=''};
el('auth-form').onsubmit=async event=>{
 event.preventDefault();if(el<HTMLButtonElement>('auth-submit').disabled)return;error(auth);
 const credentials={username:input('username').value.trim(),password:input('password').value};
 const submit=el<HTMLButtonElement>('auth-submit');
 submit.disabled=true;
 try{
  if(registering)await api('auth/register','POST',{...credentials,nickname:input('register-nickname').value.trim()||undefined});
  const result=await api('auth/login','POST',credentials);
  if(!isAccount(result.user)||typeof result.token!=='string')throw Error('登录响应无效');
  setAccount(result.user,result.token);auth.close();
 }catch(e){error(auth,messageOf(e))}
 finally{submit.disabled=false}
};

const file=input('avatar-file'),signature=el<HTMLTextAreaElement>('signature');
const save=el<HTMLButtonElement>('profile-save');
const logout=el<HTMLButtonElement>('logout');
let pending:HTMLCanvasElement|null=null,revision=0;
function canvas(){
 const c=document.createElement('canvas');
 c.width=c.height=128;
 return c;
}
function preview(c:HTMLCanvasElement){
 revision++;
 pending=c;
 el('avatar-preview').replaceChildren(c);
 save.disabled=false;error(profile);
}
for(const [symbol,color] of [['H','#256d60'],['Cu','#a35832'],['Fe','#445b88'],['Ag','#68608a']]){
 const button=document.createElement('button');
 button.type='button';button.title='使用 '+symbol+' 头像';
 const make=()=>{
  const c=canvas(),g=c.getContext('2d');
  g.fillStyle=color;g.fillRect(0,0,128,128);
  g.strokeStyle='#ffffff55';g.lineWidth=2;
  g.beginPath();g.ellipse(64,64,60,38,-.55,0,Math.PI*2);g.stroke();
  g.fillStyle='white';g.font='bold 46px sans-serif';g.textAlign='center';
  g.fillText(symbol,64,80);
  return c;
 };
 button.append(make());button.onclick=()=>preview(make());
 el('presets').append(button);
}
async function crop(source:File){
 if(source.size>512*1024)throw Error('原图不能超过 512 KB');
 const bytes=new Uint8Array(await source.slice(0,12).arrayBuffer());
 const header=String.fromCharCode(...bytes);
 const valid=source.type==='image/png'&&header.startsWith('\x89PNG\r\n\x1a\n')||
  source.type==='image/jpeg'&&header.startsWith('\xff\xd8\xff')||
  source.type==='image/webp'&&header.startsWith('RIFF')&&header.slice(8)==='WEBP';
 if(!valid)throw Error('请选择格式正确的 PNG、JPEG 或 WebP 图片');
 const image=new Image();
 image.src=await new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(Error('头像读取失败'));
  reader.readAsDataURL(source);
 });
 await image.decode().catch(()=>{throw Error('图片无法解码')});
 const w=image.naturalWidth,h=image.naturalHeight,side=Math.min(w,h);
 const c=canvas(),ctx=c.getContext('2d');
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,128,128);
 return c;
}
file.onchange=async()=>{
 const source=file.files[0];if(!source)return;
 const version=++revision;
 file.value='';save.disabled=true;
 try{const c=await crop(source);if(revision===version)preview(c)}
 catch(e){if(revision===version){error(profile,messageOf(e));save.disabled=false}}
};
signature.oninput=()=>{el('char-count').textContent=count(signature.value)+' / 100'};
el('profile-btn').onclick=()=>{
 error(profile);pending=null;revision++;save.disabled=false;
 el('avatar-preview').replaceChildren(face(account));
 input('nickname').value=account.nickname;signature.value=account.signature;
 signature.dispatchEvent(new Event('input'));
 profile.showModal();
};
el('profile-form').onsubmit=async event=>{
 event.preventDefault();error(profile);
 const nickname=input('nickname').value.trim(),text=signature.value.trim();
 if(!nickname||count(nickname)>20||count(text)>100)return error(profile,'昵称限 1–20 字，签名最多 100 字');
 save.disabled=logout.disabled=true;
 let avatarSaved=false;
 try{
  if(pending){
   const blob=await new Promise<Blob>(resolve=>pending.toBlob(resolve,'image/png'));
   if(!blob)throw Error('头像编码失败');
   setAccount(await userApi('auth/avatar','POST',blob));pending=null;avatarSaved=true;
  }
  setAccount(await userApi('auth/profile','PATCH',{nickname,signature:text}));
  profile.close();notify('资料已保存');
 }catch(e){error(profile,(avatarSaved?'头像已保存，文字资料保存失败 · ':'')+messageOf(e))}
 finally{save.disabled=logout.disabled=false}
};
logout.onclick=async()=>{
 try{await api('auth/logout','POST');setAccount(null,'');profile.close();notify('已退出登录')}
 catch(e){error(profile,messageOf(e))}
};

const passwordDialog=el<HTMLDialogElement>('password-dialog');
const passwordForm=el<HTMLFormElement>('password-form');
const current=input('current-password');
const sendPassword=el<HTMLButtonElement>('password-submit');
let target:Account|null=null;
function openPassword(user:Account|null){
 target=user;
 passwordForm.reset();
 error(passwordDialog);
 current.disabled=!!target;
 el('current-field').hidden=!!target;
 el('password-title').textContent=target?'重置密码 · @'+target.username:'修改密码';
 el('password-help').textContent=target?'此用户的所有账号会话都会失效。':'修改后只保留当前账号会话。';
 passwordDialog.showModal();
 (target?input('new-password'):current).focus();
}
passwordDialog.onclose=()=>{if(!passwordDialog.open){passwordForm.reset();target=null}};
el('change-password').onclick=()=>openPassword(null);
passwordForm.onsubmit=async e=>{
 e.preventDefault();
 const newPassword=input('new-password').value,reset=target;
 if(newPassword!==input('confirm-password').value)return error(passwordDialog,'两次输入的密码不一致');
 sendPassword.disabled=true;
 try{
  if(reset)await api('admin/users/'+reset.id+'/reset-password','POST',{newPassword});
  else await api('auth/change-password','POST',{currentPassword:current.value,newPassword});
  passwordDialog.close();
  if(reset){await refreshAudit();notify('密码已重置')}
  else{profile.close();notify('密码已更新，其他设备已退出账号')}
 }catch(e){error(passwordDialog,messageOf(e))}
 finally{sendPassword.disabled=false}
};
el('logout-all').onclick=async()=>{
 if(!await confirmAction('退出所有设备上的账号？当前房间席位将保留。'))return;
 try{await api('auth/logout-all','POST');setAccount(null,'');profile.close();notify('所有设备已退出账号')}
 catch(e){error(profile,messageOf(e))}
};

const controls=['registrationEnabled','guestRoomCreation','guestRoomJoin'];
const switches=el<HTMLFieldSetElement>('admin-settings');
function renderSettings(data:Record<string,unknown>){
 for(const k of controls){
  if(typeof data[k]!=='boolean')throw Error('设置响应无效');
  input(k).checked=data[k];
 }
}
const labels:Record<string,string>={'reset-profile':'重置资料','reset-password':'重置密码',ban:'禁用',restore:'恢复',role:'调整角色',settings:'修改准入设置','rotate-secret':'轮换密钥'};
async function refreshAudit(){
 const {entries}=await api('admin/audit?limit=100');
 if(!Array.isArray(entries))throw Error('记录响应无效');
 const list=el('audit-list');
 list.replaceChildren(...entries.map(row=>{
  const people=[row.operatorId,row.targetId].filter(Boolean).map(s=>s.slice(0,8)).join(' → ');
  const change=row.previousRole&&row.previousRole!==row.nextRole?' · '+row.previousRole+' → '+row.nextRole:'';
  return node('li',[new Date(row.time).toLocaleString(),people,labels[row.action]||row.action,row.result==='success'?'成功':'失败'].join(' · ')+change);
 }));
 if(!entries.length)list.append(node('li','暂无记录'));
}
el('refresh-audit').onclick=()=>refreshAudit().catch(e=>error(admin,messageOf(e)));
for(const key of controls)input(key).onchange=async()=>{
 const value=input(key).checked;
 switches.disabled=true;error(admin);
 try{renderSettings(await api('admin/settings','PATCH',{[key]:value}))}
 catch(e){input(key).checked=!value;error(admin,messageOf(e));return}
 finally{switches.disabled=false}
 await refreshAudit().catch(e=>error(admin,messageOf(e)));
};

async function listUsers(){
 const {users}=await api('admin/users');
 if(!Array.isArray(users)||!users.every(isAccount))throw Error('用户列表无效');
 el('admin-users').replaceChildren(...users.map(u=>{
  const row=document.createElement('div');
  const select=document.createElement('select');
  select.setAttribute('aria-label',u.username+' 的角色');
  for(const [value,title] of [['user','用户'],['admin','管理员'],['banned','禁用']])select.add(new Option(title,value));
  select.value=u.role;
  const reset=document.createElement('button');
  reset.textContent='重置资料';reset.className='chip';
  async function change(patch:object,message:string){
   if(!await confirmAction('确认'+message+' @'+u.username+'？')){select.value=u.role;return}
   error(admin);reset.disabled=select.disabled=true;
   try{
    const user=await userApi('admin/users/'+u.id,'PATCH',patch);
    if(u.id===account.id){
     setAccount(user.role==='banned'?null:user,user.role==='banned'?'':token);
     if(user.role!=='admin'){admin.close();return}
    }
    if(admin.open)await Promise.all([listUsers(),refreshAudit()]);
   }catch(e){error(admin,messageOf(e));select.value=u.role}
   finally{reset.disabled=select.disabled=false}
  }
  select.onchange=()=>change({role:select.value},'修改角色为'+select.selectedOptions[0].text);
  reset.onclick=()=>change({resetProfile:true},'清空头像、昵称和签名');
  const actions=node('div','');actions.className='security-actions';actions.append(reset);
  if(u.role==='user'){
   const button=document.createElement('button');
   button.className='chip reset-password';button.textContent='重置密码';
   button.onclick=()=>openPassword(u);actions.append(button);
  }
  row.append(node('span',u.nickname+' · @'+u.username),select,actions);
  return row;
 }));
}
el('admin-btn').onclick=async()=>{
 error(admin);el('admin-users').textContent='';admin.showModal();
 switches.disabled=true;el('audit-list').replaceChildren();
 try{await Promise.all([listUsers(),refreshAudit(),api('admin/settings').then(renderSettings)]);switches.disabled=false}
 catch(e){error(admin,messageOf(e))}
};
