import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';

async function request(route,method='GET',body){
 const response=await fetch('/api'+route,{method,...(body&&{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 if(response.status===204)return null;
 const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error),{status:response.status});
 return result;
}
function Composer({label,button,max,onSave,defaultValue='',multiline=false}){
 const [value,setValue]=useState(defaultValue),[busy,setBusy]=useState(false);
 async function submit(e){
  e.preventDefault();setBusy(true);
  try{if(await onSave(value))setValue('');}finally{setBusy(false);}
 }
 const properties={value,onChange:e=>setValue(e.target.value),maxLength:max,required:true};
 return <form onSubmit={submit}><label>{label}{multiline?<textarea {...properties}/>:<input {...properties}/>}</label><button disabled={busy}>{button}</button></form>;
}
function Card({post,user,mutate}){
 const [editing,setEditing]=useState(false);
 const path='/posts/'+post.id;
 return <article>
  <header><h2>{post.groupName}</h2><span>By {post.author}</span></header>
  {editing?<Composer label="Edit post" button="Save changes" max={1600} multiline defaultValue={post.body} onSave={async body=>{const ok=await mutate(path,'PATCH',{body});if(ok)setEditing(false);return ok;}}/>:<p>{post.body}</p>}
  <div className="row">
   <button aria-pressed={post.liked} onClick={()=>mutate(path+'/mark','PUT',{kind:'likes',on:!post.liked})}>Like ({post.likes})</button>
   <button aria-pressed={post.saved} onClick={()=>mutate(path+'/mark','PUT',{kind:'saved',on:!post.saved})}>{post.saved?'Saved':'Save post'}</button>
   {post.author===user&&<><button onClick={()=>setEditing(x=>!x)}>{editing?'Cancel edit':'Edit'}</button><button onClick={()=>mutate(path,'DELETE')}>Delete post</button></>}
  </div>
  <ul>{post.comments.map(c=><li key={c.id}><strong>{c.author}:</strong> {c.body} {c.author===user&&<button onClick={()=>mutate(path+'/comments/'+c.id,'DELETE')}>Delete comment</button>}</li>)}</ul>
  <Composer label="Add a comment" button="Comment" max={800} onSave={body=>mutate(path+'/comments','POST',{body})}/>
 </article>;
}
function App(){
 const [user,setUser]=useState(undefined),[groups,setGroups]=useState([]),[feed,setFeed]=useState([]);
 const [saved,setSaved]=useState(false),[target,setTarget]=useState(''),[error,setError]=useState('');
 const [scope,setScope]=useState(''),[feedState,setFeedState]=useState('loading');
 const visible=feed.filter(p=>(!saved||p.saved)&&(!scope||p.group===scope));
 function expire(){
   setUser(null);setGroups([]);setFeed([]);setSaved(false);setScope('');setTarget('');
   setError('Your demo session ended. Pick a profile to continue.');
 }
 async function load(){
   setFeedState('loading');setError('');
   try{await refresh();setFeedState('ready');}
   catch(e){if(e.status===401)expire();else {setError(e.message);setFeedState('failed');}}
 }
 async function refresh(){
   const [g,p]=await Promise.all([request('/groups'),request('/posts')]);
   setGroups(g);setFeed(p);
   setScope(old=>g.some(x=>x.id===old&&x.member)?old:'');
   setTarget(old=>g.some(x=>x.id===old&&x.member)?old:g.find(x=>x.member)?.id||'');
 }
 useEffect(()=>{request('/session').then(r=>setUser(r.user),e=>{if(e.status!==401)setError(e.message);setUser(null);});},[]);
 useEffect(()=>{if(user)load();},[user]);
 async function auth(identity){
   setError('');
   try{
    if(identity){const s=await request('/session','POST',{user:identity});setUser(s.user);}
    else{await request('/session','DELETE');setUser(null);setGroups([]);setFeed([]);setSaved(false);setScope('');setTarget('');}
   }catch(e){setError(e.message);}
 }
 async function mutate(path,method,body){
   setError('');
   try{await request(path,method,body);await refresh();return true;}
   catch(e){if(e.status===401)expire();else setError(e.message);return false;}
 }
 return <><div className="brand"><div><strong>SlugBook</strong><p>A community notebook for campus life.</p></div>
 {user&&<button onClick={()=>auth(null)}>Sign out ({user})</button>}</div>
 {error&&<p className="error" role="alert">{error}</p>}
 {user===undefined?<p role="status">Loading session…</p>:!user?<main className="welcome"><h1>Join the conversation</h1><p>This is an offline demo. Pick a synthetic profile; no credentials are needed.</p><div className="row"><button onClick={()=>auth('fern')}>Sign in as fern</button><button onClick={()=>auth('wave')}>Sign in as wave</button></div></main>:
 <main className="columns">
 <aside><h1>Groups</h1>
 <Composer label="Group name" button="Create group" max={80} onSave={name=>mutate('/groups','POST',{name})}/>
 {groups.map(g=><section key={g.id} className="group"><h2>{g.name}</h2><p>{g.memberCount} member{g.memberCount===1?'':'s'}</p>
 {g.owner===user?<><details><summary>Manage group</summary><Composer label="New group name" button="Rename group" max={80} onSave={name=>mutate('/groups/'+g.id,'PATCH',{name})}/><button onClick={()=>{if(window.confirm('Delete this group and its posts?'))mutate('/groups/'+g.id,'DELETE');}}>Delete group</button></details></>:
 <button onClick={()=>mutate('/groups/'+g.id+'/member','PUT',{member:!g.member})}>{g.member?'Leave group':'Join group'}</button>}
 </section>)}</aside>
 <section aria-label="Community feed">
 <h1>Community feed</h1>
 <label>Filter feed by group<select value={scope} onChange={e=>setScope(e.target.value)}>
   <option value="">All joined groups</option>{groups.filter(g=>g.member).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
 </select></label>
 {feedState==='loading'&&<p role="status">Loading your groups and posts…</p>}
 {feedState==='failed'&&<button onClick={load}>Retry feed</button>}
 <div className="row"><button aria-pressed={!saved} onClick={()=>setSaved(false)}>All posts</button><button aria-pressed={saved} onClick={()=>setSaved(true)}>Saved posts</button></div>
 {target&&<section className="compose"><label>Post to<select value={target} onChange={e=>setTarget(e.target.value)}>{groups.filter(g=>g.member).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
 <Composer label="Write a post" button="Publish" max={1600} multiline onSave={body=>mutate('/posts','POST',{body,group:target})}/></section>}
 {visible.map(p=><Card key={p.id} post={p} user={user} mutate={mutate}/>)}
 {feedState==='ready'&&!visible.length&&<p role="status">No posts match this view.</p>}
 </section>
 </main>}
 </>;
}
createRoot(document.getElementById('root')).render(<App />);
