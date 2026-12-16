import pg from 'pg';

const schema=[
 `CREATE TABLE IF NOT EXISTS settings (singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton))`,
 `CREATE TABLE IF NOT EXISTS groups (id text PRIMARY KEY, name text NOT NULL, owner text NOT NULL, position integer NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS members (group_id text REFERENCES groups(id) ON DELETE CASCADE, username text NOT NULL, PRIMARY KEY(group_id,username))`,
 `CREATE TABLE IF NOT EXISTS posts (id text PRIMARY KEY, group_id text NOT NULL REFERENCES groups(id) ON DELETE CASCADE, author text NOT NULL, body text NOT NULL, position integer NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS posts_by_group ON posts(group_id,position)`,
 `CREATE TABLE IF NOT EXISTS comments (id text PRIMARY KEY, post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE, author text NOT NULL, body text NOT NULL, position integer NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS comments_by_post ON comments(post_id,position)`,
 `CREATE TABLE IF NOT EXISTS marks (post_id text REFERENCES posts(id) ON DELETE CASCADE, username text NOT NULL, kind text CHECK (kind IN ('likes','saved')), PRIMARY KEY(post_id,username,kind))`
];
const lock='SELECT pg_advisory_xact_lock(610268421)';
const statement={
 groups:{put:'INSERT INTO groups VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,owner=EXCLUDED.owner,position=EXCLUDED.position',drop:'DELETE FROM groups WHERE id=$1'},
 members:{put:'INSERT INTO members VALUES($1,$2) ON CONFLICT DO NOTHING',drop:'DELETE FROM members WHERE group_id=$1 AND username=$2'},
 posts:{put:'INSERT INTO posts VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET author=EXCLUDED.author,body=EXCLUDED.body,position=EXCLUDED.position',drop:'DELETE FROM posts WHERE id=$1'},
 comments:{put:'INSERT INTO comments VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET author=EXCLUDED.author,body=EXCLUDED.body,position=EXCLUDED.position',drop:'DELETE FROM comments WHERE id=$1'},
 marks:{put:'INSERT INTO marks VALUES($1,$2,$3) ON CONFLICT DO NOTHING',drop:'DELETE FROM marks WHERE post_id=$1 AND username=$2 AND kind=$3'},
};
function flatten({groups,posts}){
 return {
  groups: groups.map((g,i)=>[[g.id],[g.id,g.name,g.owner,i]]),
  members: groups.flatMap(g=>g.members.map(u=>[[g.id,u],[g.id,u]])),
  posts: posts.map((p,i)=>[[p.id],[p.id,p.group,p.author,p.body,i]]),
  comments: posts.flatMap(p=>p.comments.map((c,i)=>[[c.id],[c.id,p.id,c.author,c.body,i]])),
  marks: posts.flatMap(p=>['likes','saved'].flatMap(k=>p[k].map(u=>[[p.id,u,k],[p.id,u,k]]))),
 };
}
async function read(c){
 const groups=(await c.query('SELECT id,name,owner FROM groups ORDER BY position,id')).rows.map(g=>({...g,members:[]}));
 const byGroup=new Map(groups.map(x=>[x.id,x]));
 for(const {group_id,username} of (await c.query('SELECT group_id,username FROM members ORDER BY username')).rows)byGroup.get(group_id).members.push(username);
 const posts=(await c.query('SELECT id,group_id AS "group",author,body FROM posts ORDER BY position,id')).rows.map(p=>({...p,comments:[],likes:[],saved:[]}));
 const byPost=new Map(posts.map(x=>[x.id,x]));
 for(const {post_id,id,author,body} of (await c.query('SELECT post_id,id,author,body FROM comments ORDER BY position,id')).rows)byPost.get(post_id).comments.push({id,author,body});
 for(const {post_id,username,kind} of (await c.query('SELECT post_id,username,kind FROM marks ORDER BY username')).rows)byPost.get(post_id)[kind].push(username);
 return {groups,posts};
}
async function delta(c,prev,next){
 const a=flatten(prev),b=flatten(next);
 const tables=Object.keys(statement);
 for(const table of [...tables].reverse()) {
  const wanted=new Set(b[table].map(([key])=>JSON.stringify(key)));
  for(const [key] of a[table])if(!wanted.has(JSON.stringify(key)))await c.query(statement[table].drop,key);
 }
 for(const table of tables){
  const old=new Map(a[table].map(([key,v])=>[JSON.stringify(key),JSON.stringify(v)]));
  for(const [key,v] of b[table])if(old.get(JSON.stringify(key))!==JSON.stringify(v))await c.query(statement[table].put,v);
 }
}
async function transaction(pool,begin,work){
 const c=await pool.connect();
 try{
   await c.query(begin);
   try{const result=await work(c);await c.query('COMMIT');return result;}
   catch(err){try{await c.query('ROLLBACK');}catch{/* connection failed */} throw err;}
 }finally{c.release();}
}
export async function openPostgres(connectionString,seed){
 const pool=new pg.Pool({connectionString,connectionTimeoutMillis:4000});
 pool.on('error',()=>{ /* The request-level handler reports database errors without leaking connection details. */ });
 try{
   await transaction(pool,'BEGIN',async c=>{
     await c.query(lock);
     for(const sql of schema)await c.query(sql);
     const inserted=await c.query('INSERT INTO settings DEFAULT VALUES ON CONFLICT DO NOTHING RETURNING singleton');
     if(inserted.rowCount)await delta(c,{groups:[],posts:[]},seed);
   });
 }catch(e){await pool.end();throw e;}
 return {
   read:()=>transaction(pool,'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',read),
   update:fn=>transaction(pool,'BEGIN',async c=>{
     await c.query(lock);
     const prev=await read(c), next=structuredClone(prev), result=fn(next);
     await delta(c,prev,next);
     return result;
   }),
   close:()=>pool.end(),
 };
}
