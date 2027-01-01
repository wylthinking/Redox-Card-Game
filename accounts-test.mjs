import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {withServer} from './test-server.mjs';

function fixture(side=128){
 const chunk=(name,content)=>{
  const block=Buffer.alloc(content.length+12);
  block.writeUInt32BE(content.length);block.write(name,4);
  content.copy(block,8);block.writeUInt32BE(crc32(block.subarray(4,-4)),block.length-4);
  return block;
 };
 const header=Buffer.alloc(13);
 header.writeUInt32BE(side);header.writeUInt32BE(side,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
  chunk('IDAT',deflateSync(Buffer.alloc(side*(side*4+1)))),chunk('IEND',Buffer.alloc(0))]);
}
const directory=await mkdtemp(join(tmpdir(),'redox-users-'));
const adminPassword=randomBytes(18).toString('hex');
const options={isolated:true,directory,adminPassword};
const credentials={username:'test_player',password:randomBytes(16).toString('hex')};
const read=name=>readFile(join(directory,name),'utf8');
let origin,remember,admin,id,avatar;
async function request(path,method='GET',body,token,expected=200,type='application/json'){
 const res=await fetch(origin+'/api/'+path,{
  method,body:Buffer.isBuffer(body)?body:JSON.stringify(body),
  headers:{'Content-Type':type,...(token?{Authorization:'Bearer '+token}:{})}
 });
 assert.equal(res.status,expected,method+' '+path+' returned '+res.status);
 const result=await res.json();
 assert(!JSON.stringify(result).includes('passwordHash'));
 if(expected>=400)assert(result.error);
 return result;
}
const post=(path,body,token,expected)=>request(path,'POST',body,token,expected);
const patch=(path,body,token,expected)=>request(path,'PATCH',body,token,expected);
const get=(path,token,expected)=>request(path,'GET',undefined,token,expected);
const login=()=>post('auth/login',credentials);
try{
 // Verify the one-time bootstrap in a separate directory, suppressing all credentials.
 const bootstrap=join(directory,'bootstrap');
 process.env.REDOX_DATA_DIR=bootstrap;
 delete process.env.ADMIN_USERNAME;delete process.env.ADMIN_PASSWORD;
 const {initAccounts}=await import('./src/server/accounts.ts');
 let messages=0,firstSecret;
 const log=console.log;
 try{
  console.log=message=>{if(message.startsWith('首次管理员'))messages++};
  await initAccounts();
  firstSecret=JSON.parse(await read('bootstrap/secret.json')).AUTH_SECRET;
  assert(typeof firstSecret==='string'&&/^[0-9a-f]{64}$/.test(firstSecret));
  await initAccounts();
  assert(firstSecret===JSON.parse(await read('bootstrap/secret.json')).AUTH_SECRET);
 }finally{console.log=log}
 assert.equal(messages,1);
 const records=JSON.parse(await read('bootstrap/users.json'));
 assert.equal(records.length,1);
 assert.equal(records[0].role,'admin');
 assert.notEqual(records[0].username,'admin');
 await writeFile(join(bootstrap,'secret.json'),'{}');
 await assert.rejects(initAccounts,/secret.json/);
 assert.equal(await read('bootstrap/secret.json'),'{}');
 console.log('One-time administrator bootstrap, 32-byte secret reuse and invalid file protection passed');
 await withServer(async base=>{
  origin=base;
  await patch('auth/profile',{nickname:'x'},null,401);
  await post('auth/avatar',fixture(),null,401);
  await post('auth/register',{...credentials,nickname:'A'.repeat(21)},null,400);
  const {user}=await post('auth/register',{...credentials,nickname:'甲',role:'admin'},null,201);
  id=user.id;
  assert.equal(user.role,'user');assert.equal(user.lastLoginAt,null);
  await post('auth/register',credentials,null,409);
  await post('auth/login',{...credentials,password:randomBytes(16).toString('hex')},null,401);
  const {token}=await login();
  assert.match(token,/^[0-9a-f]{64}$/);
  assert((await get('auth/me',token)).user.lastLoginAt);
  await get('admin/users',token,403);
  await patch('auth/profile',{role:'admin'},token,400);
  await patch('auth/profile',{signature:'字'.repeat(101)},token,400);
  const profile={nickname:'铜离子',signature:'<b>电荷守恒</b>'};
  const changed=await patch('auth/profile',{...profile,signature:'\u0000'+profile.signature+'\n\u202e'},token);
  assert.equal(changed.user.signature,profile.signature);
  for(const [body,type,status] of [
   [Buffer.alloc(524289),'image/png',413],[fixture(64),'image/png',400],
   [fixture(),'image/jpeg',400],[fixture(),'image/webp',400],[fixture(),'text/html',415],
   [fixture().subarray(0,48),'image/png',400],[Buffer.alloc(48),'image/png',400]
  ])await request('auth/avatar','POST',body,token,status,type);
  const uploaded=await request('auth/avatar','POST',fixture(),token,200,'image/png');
  avatar=uploaded.avatarUrl;
  assert.equal(avatar,'/api/avatars/'+id);
  assert.deepEqual(await get('users/'+id+'/profile'),{...profile,avatarUrl:avatar});
  const picture=await fetch(origin+avatar);
  assert.equal(picture.headers.get('content-type'),'image/png');
  const file=await readFile(join(directory,'avatars',id+'.png'));
  assert.deepEqual(Buffer.from(await picture.arrayBuffer()),file);
  assert.equal(file.readUInt32BE(16),128);assert.equal(file.readUInt32BE(20),128);
  for(const path of ['/data/secret.json','/.env.local','/data/users.json','/data/sessions.json','/data/avatars/'+id+'.png','/accounts.js',
   '/api/avatars/..%2Fusers.json','/api/avatars/%5c..%5csessions.json','/api/avatars/'+id+'.png']){
   assert.equal((await fetch(origin+path)).status,404,path);
  }
  const raw=await read('users.json'),sessions=await read('sessions.json');
  assert(!raw.includes(credentials.password)&&!raw.includes(adminPassword)&&!raw.includes('base64')&&!raw.includes(file.toString('base64')));
  assert(!sessions.includes(token));
  const secret=JSON.parse(await read('secret.json')).AUTH_SECRET;
  assert(secret!==firstSecret&&!sessions.includes(secret)&&!raw.includes(secret));
  const hashed=createHash('sha256').update(token).digest('hex');
  const expected='v1:'+createHmac('sha256',Buffer.from(secret,'hex')).update(hashed).digest('hex');
  assert(JSON.parse(sessions).some(s=>s.digest===expected));
  const users=JSON.parse(raw);
  assert.equal(users.length,2);
  for(const u of users)assert.match(u.passwordHash,/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.notEqual(users[0].passwordHash.split(':')[1],users[1].passwordHash.split(':')[1]);
  await post('auth/logout',{},token);
  await get('auth/me',token,401);
  remember=(await login()).token;
  assert.notEqual(remember,token);
  admin=(await post('auth/login',{username:'test_admin',password:adminPassword})).token;
  // Simulate one existing pre-upgrade session alongside a newly keyed session.
  const legacy=JSON.parse(await read('sessions.json'));
  legacy.find(s=>s.accountId===id).digest=createHash('sha256').update(remember).digest('hex');
  await writeFile(join(directory,'sessions.json'),JSON.stringify(legacy));
  console.log('Account APIs passed: register/login/logout, validation, private storage, PNG, type/size/path checks');
 },options);
 await withServer(async base=>{
  origin=base;
  assert.equal((await get('auth/me',remember)).user.avatarUrl,avatar);
  assert(JSON.parse(await read('sessions.json')).every(s=>s.digest.startsWith('v1:')));
  const {users}=await get('admin/users',admin);
  assert.equal(users.length,2);
  const target='admin/users/'+id;
  await patch('admin/users/'+users.find(u=>u.role==='admin').id,{role:'user'},admin,409);
  await patch(target,{role:'admin'},admin);
  await get('admin/users',remember);
  await patch(target,{role:'user'},admin);
  const config={playerCount:3,aiCount:0,initialHand:5,ph:'base',atmosphere:'air'};
  const host=await post('rooms',{...config,accountToken:admin},null,201);
  const path='rooms/'+host.code;
  const seat=await post(path+'/join',{accountToken:remember,nickname:'伪造昵称'});
  assert.notEqual(seat.playerToken,remember);
  await post(path+'/ready',{ready:true},remember,401);
  await get('auth/me',seat.playerToken,401);
  await post(path+'/ready',{ready:true},seat.playerToken);
  const summary=await get(path),member=summary.members[1];
  assert.equal(member.accountId,id);assert.equal(member.nickname,'铜离子');
  assert.equal(member.signature,'<b>电荷守恒</b>');assert.equal(member.avatarUrl,avatar);
  assert(!JSON.stringify(summary).includes('Token')&&!JSON.stringify(summary).includes(remember));
  await post(path+'/join',{accountToken:remember},null,409);
  await patch(target,{role:'banned'},admin);
  assert.equal((await get(path)).members.length,1);
  await post('auth/login',credentials,null,403);
  await post(path+'/join',{accountToken:remember},null,401);
  await post(path+'/ready',{ready:true},seat.playerToken,401);
  await post('rooms',{...config,accountToken:remember},null,401);
  await post(path+'/join',{signature:'假签名',avatarUrl:avatar,accountId:id});
  const guest=(await get(path)).members[1];
  assert.equal(guest.nickname,'游客');assert.equal(guest.accountId,null);
  assert.equal(guest.signature,'');assert.equal(guest.avatarUrl,'');
  const reset=await patch(target,{role:'user',resetProfile:true},admin);
  assert.equal(reset.user.signature,'');assert.equal(reset.user.avatarUrl,'');
  assert.equal((await fetch(origin+avatar)).status,404);
  await get('auth/me',remember,401);
  remember=(await login()).token;
  console.log('Room and admin passed: restart, role changes, credentials separated, ban, ejection, guest, reset');
 },options);
 const sessions=JSON.parse(await read('sessions.json'));
 for(const session of sessions)session.expiresAt=Date.now()-1;
 await writeFile(join(directory,'sessions.json'),JSON.stringify(sessions));
 await withServer(async base=>{
  origin=base;
  await get('auth/me',remember,401);
  assert.deepEqual(JSON.parse(await read('sessions.json')),[]);
 },options);
 console.log('Session expiry passed');
}finally{await rm(directory,{recursive:true,force:true,maxRetries:4})}
