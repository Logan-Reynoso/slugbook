import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './server.mjs';

async function serve(file){
 const server=createApp(file).listen(0,'127.0.0.1');await once(server,'listening');
 const run=(path,method='GET',body,cookie)=>fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{
  method,headers:{...(body&&{'content-type':'application/json'}),...(cookie&&{cookie})},...(body&&{body:JSON.stringify(body)})
 });
 return {
  run, close:()=>new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve())),
  async login(user){
   const res=await run('/session','POST',{user});
   assert.equal(res.status,201);
   const c=res.headers.get('set-cookie');
   assert.match(c,/HttpOnly/i);assert.match(c,/SameSite=Strict/i);
   return c.split(';')[0];
  }
 };
}
test('membership, visibility, ownership, group lifecycle, post marks and comments',async()=>{
 const s=await serve();
 try{
  const fern=await s.login('fern'), wave=await s.login('wave');
  const create=await s.run('/groups','POST',{name:'Workshop crew'},fern);
  assert.equal(create.status,201);
  const {id}=await create.json();
  const group='/groups/'+id;
  assert.equal((await s.run(group,'PATCH',{name:'Not the owner'},wave)).status,403);
  assert.equal((await s.run(group,'PATCH',{name:'Workshop v2'},fern)).status,200);
  assert.equal((await s.run('/posts','POST',{body:'Not a member yet',group:id},wave)).status,403);
  assert.equal((await s.run(group+'/member','PUT',{member:true},wave)).status,200);
  const posted=await s.run('/posts','POST',{body:'Meet at the library',group:id},fern);
  assert.equal(posted.status,201);
  const post='/posts/'+(await posted.json()).id;
  assert.equal((await s.run(post,'DELETE',undefined,wave)).status,403);
  assert.equal((await s.run(post,'PATCH',{body:'Meet at 11'},fern)).status,200);
  await s.run(post+'/mark','PUT',{kind:'likes',on:true},wave);
  const vote=await(await s.run(post+'/mark','PUT',{kind:'likes',on:true},wave)).json();
  assert.equal(vote.likes,1);
  await s.run(post+'/mark','PUT',{kind:'saved',on:true},wave);
  const saved=await(await s.run('/posts?saved=1','GET',undefined,wave)).json();
  assert.deepEqual(saved.map(x=>x.body),['Meet at 11']);
  const comment=await s.run(post+'/comments','POST',{body:'See you there'},wave);
  assert.equal(comment.status,201);const c=post+'/comments/'+(await comment.json()).id;
  assert.equal((await s.run(c,'DELETE',undefined,fern)).status,403);
  assert.equal((await s.run(c,'DELETE',undefined,wave)).status,204);
  assert.equal((await s.run(group+'/member','PUT',{member:false},wave)).status,200);
  assert.deepEqual(await(await s.run('/posts?group='+id,'GET',undefined,wave)).json(),[]);
  assert.equal((await s.run(group,'DELETE',undefined,fern)).status,204);
  assert.deepEqual(await(await s.run('/posts?group='+id,'GET',undefined,fern)).json(),[]);
 }finally{await s.close();}
});
test('sign-out revokes the cookie and data survives app restarts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'slugbook-'));let s;
 try{
  const file=join(dir,'db.json');s=await serve(file);
  assert.equal((await s.run('/session')).status,401);
  const cookie=await s.login('fern');
  assert.equal((await s.run('/groups','POST',{name:'Persistence club'},cookie)).status,201);
  assert.equal((await s.run('/session','DELETE',undefined,cookie)).status,204);
  assert.equal((await s.run('/session','GET',undefined,cookie)).status,401);
  await s.close();s=null;s=await serve(file);
  const cookie2=await s.login('fern');const groups=await(await s.run('/groups','GET',undefined,cookie2)).json();
  assert.ok(groups.some(g=>g.name==='Persistence club'));
 }finally{if(s)await s.close();await rm(dir,{recursive:true,force:true});}
});
