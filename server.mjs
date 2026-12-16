import express from 'express';
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const demoUsers = ['fern','wave'];
export const initial = {
  groups:[{id:'trail',name:'Trail Notes',owner:'fern',members:['fern','wave']}],
  posts:[{id:'note',group:'trail',author:'fern',body:'Found a quiet bench below the bridge. Drop your favorite campus walks here!',likes:[],saved:[],comments:[]}]
};
export function createApp(file, storage){
 let state = file&&existsSync(file)? JSON.parse(readFileSync(file,'utf8')):structuredClone(initial);
 const sessions=new Map();
 const getState=()=>storage?storage.read():state;
 const commit=fn=>{
   if(storage)return storage.update(fn);
   const candidate=structuredClone(state), result=fn(candidate);
   if(file){writeFileSync(file+'.tmp',JSON.stringify(candidate),{mode:0o600});renameSync(file+'.tmp',file);}
   state=candidate;
   return result;
 };
 const app=express();
 app.disable('x-powered-by');
 app.use('/api',express.json({limit:'8kb'}));
 const reject=(status,message)=>{throw Object.assign(new Error(message),{status});};
 const keyed=(items,id)=>items.find(x=>x.id===id)??reject(404,'Item not found');
 const groupOf=(data,p)=>keyed(data.groups,p.group);
 const cookie=req=>req.headers.cookie?.match(/(?:^|; *)slug_session=([\da-f-]+)(?:;|$)/i)?.[1];
 const brief=(g,user)=>({id:g.id,name:g.name,owner:g.owner,member:g.members.includes(user),memberCount:g.members.length});
 const mine=(a,u)=>{if(a!==u) reject(403,'Only the author can do that');};
 const joined=(g,u)=>{if(!g.members.includes(u))reject(403,'Join this group first');};
 const payload=(value,max)=>typeof value==='string'&&value.trim()&&value.length<=max?value.trim():reject(400,'Enter text within the length limit');
 app.use('/api',(req,res,next)=>{
   res.set('Cache-Control','no-store');
   if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!=='http://'+req.headers.host) return next(Object.assign(new Error('Use this same local origin'),{status:403}));
   next();
 });
 app.post('/api/session',(req,res)=>{
   const user=req.body?.user;
   if(!demoUsers.includes(user)) reject(400,'Choose a demo profile');
   sessions.delete(cookie(req));
   const id=randomUUID();
   sessions.set(id,{user,expires:Date.now()+3600000});
   res.cookie('slug_session',id,{httpOnly:true,sameSite:'strict',path:'/api',maxAge:3600000}).status(201).json({user});
 });
 app.use('/api',(req,res,next)=>{
   const id=cookie(req), session=sessions.get(id);
   if(!session || session.expires<=Date.now()){
     sessions.delete(id);
     return next(Object.assign(new Error('Sign in to continue'),{status:401}));
   }
   req.user=session.user;
   next();
 });
 app.get('/api/session',(req,res)=>res.json({user:req.user}));
 app.delete('/api/session',(req,res)=>{
   sessions.delete(cookie(req));
   res.clearCookie('slug_session',{httpOnly:true,sameSite:'strict',path:'/api'}).status(204).end();
 });
 app.get('/api/groups',async(req,res)=>res.json((await getState()).groups.map(g=>brief(g,req.user))));
 app.post('/api/groups',async(req,res)=>{
   const name=payload(req.body?.name,80), id=randomUUID();
   const g=await commit(s=>{const g={id,name,owner:req.user,members:[req.user]};s.groups.push(g);return g;});
   res.status(201).json(brief(g,req.user));
 });
 app.patch('/api/groups/:id',async(req,res)=>{
   const name=payload(req.body?.name,80);
   const g=await commit(s=>{const g=keyed(s.groups,req.params.id);mine(g.owner,req.user);g.name=name;return g;});
   res.json(brief(g,req.user));
 });
 app.delete('/api/groups/:id',async(req,res)=>{
   await commit(s=>{const g=keyed(s.groups,req.params.id);mine(g.owner,req.user);s.groups=s.groups.filter(x=>x.id!==g.id);s.posts=s.posts.filter(p=>p.group!==g.id);});
   res.status(204).end();
 });
 app.put('/api/groups/:id/member',async(req,res)=>{
   const member=req.body?.member;
   if(typeof member!=='boolean')reject(400,'Membership must be true or false');
   const g=await commit(s=>{const g=keyed(s.groups,req.params.id);
   if(!member&&g.owner===req.user)reject(409,'Owners cannot leave their own group');
   g.members=member?[...new Set([...g.members,req.user])]:g.members.filter(u=>u!==req.user);return g;});
   res.json(brief(g,req.user));
 });
 const format=(s,p,u)=>({...p,groupName:groupOf(s,p).name,likes:p.likes.length,liked:p.likes.includes(u),saved:p.saved.includes(u)});
 app.get('/api/posts',async(req,res)=>{
   const state=await getState();
   const {group,saved}=req.query;
   const visible=state.posts.filter(p=>groupOf(state,p).members.includes(req.user)&&(!group||p.group===group)&&(!saved||p.saved.includes(req.user)));
   res.json(visible.map(p=>format(state,p,req.user)));
 });
 app.post('/api/posts',async(req,res)=>{
   const body=payload(req.body?.body,1600);
   const post=await commit(s=>{const group=keyed(s.groups,req.body?.group);joined(group,req.user);
     const p={id:randomUUID(),group:group.id,author:req.user,body,likes:[],saved:[],comments:[]};s.posts.unshift(p);return format(s,p,req.user);});
   res.status(201).json(post);
 });
 app.patch('/api/posts/:id',async(req,res)=>{
   const body=payload(req.body?.body,1600);
   const p=await commit(s=>{const p=keyed(s.posts,req.params.id);joined(groupOf(s,p),req.user);mine(p.author,req.user);p.body=body;return format(s,p,req.user);});
   res.json(p);
 });
 app.delete('/api/posts/:id',async(req,res)=>{
   await commit(s=>{const p=keyed(s.posts,req.params.id);joined(groupOf(s,p),req.user);mine(p.author,req.user);s.posts=s.posts.filter(x=>x.id!==p.id);});
   res.status(204).end();
 });
 app.put('/api/posts/:id/mark',async(req,res)=>{
   const {kind,on}=req.body??{};
   if(!['likes','saved'].includes(kind)||typeof on!=='boolean')reject(400,'Invalid post mark');
   const p=await commit(s=>{const p=keyed(s.posts,req.params.id);joined(groupOf(s,p),req.user);
     p[kind]=on?[...new Set([...p[kind],req.user])]:p[kind].filter(x=>x!==req.user);return format(s,p,req.user);});
   res.json(p);
 });
 app.post('/api/posts/:id/comments',async(req,res)=>{
   const body=payload(req.body?.body,800);
   const item=await commit(s=>{const p=keyed(s.posts,req.params.id);joined(groupOf(s,p),req.user);
      const item={id:randomUUID(),author:req.user,body};p.comments.push(item);return item;});
   res.status(201).json(item);
 });
 app.delete('/api/posts/:id/comments/:comment',async(req,res)=>{
   await commit(s=>{const p=keyed(s.posts,req.params.id);joined(groupOf(s,p),req.user);const c=keyed(p.comments,req.params.comment);
     mine(c.author,req.user);p.comments=p.comments.filter(x=>x.id!==c.id);});
   res.status(204).end();
 });
 app.use('/api',(_,res)=>res.status(404).json({error:'Route not found'}));
 app.use(express.static(fileURLToPath(new URL('./dist',import.meta.url))));
 app.use((err,req,res,next)=>{
   if(res.headersSent)return next(err);
   const code=[400,401,403,404,409,413].includes(err.status)?err.status:500;
   res.status(code).json({error:code===500?'Unexpected service error':err.type?'Invalid request body':err.message});
 });
 return app;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const path=process.env.BOOK_FILE??'slugbook.json';
 let storage;
 if(process.env.SLUGBOOK_DATABASE_URL){
   const {openPostgres}=await import('./storage/postgres.mjs');
   try{storage=await openPostgres(process.env.SLUGBOOK_DATABASE_URL,initial);}
   catch{console.error('Could not initialize the SlugBook demo database. Check your local connection and schema permissions.');process.exit(1);}
 }
 const server=createApp(storage?null:path,storage).listen(Number(process.env.PORT??4325),'127.0.0.1',()=>console.log('SlugBook: http://127.0.0.1:'+server.address().port));
 for(const name of ['SIGINT','SIGTERM'])process.on(name,()=>server.close(async()=>{if(storage)await storage.close();process.exit(0);}));
}
