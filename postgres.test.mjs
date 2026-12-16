import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {createApp,initial} from './server.mjs';
import {openPostgres} from './storage/postgres.mjs';

const url=process.env.SLUGBOOK_TEST_DATABASE_URL;
async function serve(){
 const storage=await openPostgres(url,initial);
 const server=createApp(null,storage).listen(0,'127.0.0.1');await once(server,'listening');
 const request=(p,method='GET',body,cookie)=>fetch('http://127.0.0.1:'+server.address().port+'/api'+p,{
  method,headers:{...(body&&{'content-type':'application/json'}),...(cookie&&{cookie})},...(body&&{body:JSON.stringify(body)})
 });
 return {storage,request,
  async login(user){const r=await request('/session','POST',{user});assert.equal(r.status,201);return r.headers.get('set-cookie').split(';')[0];},
  async close(){await new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()));await storage.close();}
 };
}
test('PostgreSQL HTTP workflows persist relational records and concurrent changes', async()=>{
 assert.ok(url,'Set SLUGBOOK_TEST_DATABASE_URL to a dedicated throwaway database before running this suite.');
 let s=await serve();
 const db=new pg.Pool({connectionString:url});
 try{
  const fern=await s.login('fern'),wave=await s.login('wave');
  const label='PG test '+randomUUID();
  const created=await s.request('/groups','POST',{name:label},fern);assert.equal(created.status,201);
  const {id}=await created.json();
  assert.equal((await s.request('/groups/'+id+'/member','PUT',{member:true},wave)).status,200);
  const simultaneous=await Promise.all(Array.from({length:8},(_,i)=>s.request('/posts','POST',{group:id,body:'Synthetic '+i},i%2?wave:fern)));
  assert.deepEqual(simultaneous.map(x=>x.status),Array(8).fill(201));
  const [first]=await Promise.all(simultaneous.map(x=>x.json()));
  const where='/posts/'+first.id;
  assert.equal((await s.request(where,'PATCH',{body:'Forbidden edit'},wave)).status,403);
  const marks=await Promise.all([
   s.request(where+'/mark','PUT',{kind:'saved',on:true},fern),
   s.request(where+'/mark','PUT',{kind:'likes',on:true},wave),
   s.request(where+'/comments','POST',{body:'Preserved across restart'},wave)
  ]);
  assert.deepEqual(marks.map(x=>x.status),[200,200,201]);
  await assert.rejects(s.storage.update(state=>{
    state.groups.find(x=>x.id===id).name='Must roll back';
    state.posts.push({id:randomUUID(),group:'missing-parent',author:'fern',body:'Rejected by FK',likes:[],saved:[],comments:[]});
  }),{code:'23503'});
  const live=await db.query('SELECT name FROM groups WHERE id=$1',[id]);assert.equal(live.rows[0].name,label);
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM posts WHERE group_id=$1',[id])).rows[0].count,8);
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM members WHERE group_id=$1',[id])).rows[0].count,2);
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM marks WHERE post_id=$1',[first.id])).rows[0].count,2);
  await s.close();s=null;s=await serve();
  const resumed=await s.login('fern');
  const visible=await(await s.request('/posts?group='+id,'GET',undefined,resumed)).json();
  assert.equal(visible.length,8);
  const preserved=visible.find(x=>x.id===first.id);
  assert.equal(preserved.saved,true);assert.equal(preserved.likes,1);
  assert.equal(preserved.comments[0].body,'Preserved across restart');
  assert.equal((await s.request('/groups/'+id,'DELETE',undefined,resumed)).status,204);
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM marks WHERE post_id=$1',[first.id])).rows[0].count,0);
 } finally {if(s)await s.close();await db.end();}
});
