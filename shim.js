/* APEXFIT: Supabase adapter.
   The app was first built for a host that offered window.claude.use('db'|'user'|'assets'|'downloads').
   This file gives the same small API on top of Supabase (Auth + Postgres + Storage + Realtime),
   so the app code stays almost unchanged. */
(function(){
const CFG=window.APEXFIT_CONFIG||{};
const sb=window.supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY);
window.__sb=sb;
const BUCKET='images';
window.__blob=id=>sb.storage.from(BUCKET).getPublicUrl(id).data.publicUrl;

/* ---------- login screen ---------- */
let session=null,ready;const readyP=new Promise(r=>ready=r);
const css=`#lg{position:fixed;inset:0;z-index:99;background:#0b0b0b;display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Schibsted Grotesk",system-ui,sans-serif}
#lg form{background:#fff;color:#0b0b0b;border-radius:16px;padding:24px;width:min(380px,100%);border-top:6px solid #ffd400}
#lg h1{margin:0;font-size:32px;letter-spacing:-.5px}#lg h1 span{color:#0b0b0b;background:#ffd400;padding:0 6px;border-radius:6px}
#lg p{margin:6px 0 16px;color:#5f5f5a;font-size:14px}#lg label{display:block;font-size:14px;font-weight:600;margin:10px 0 4px}
#lg input{width:100%;min-height:44px;padding:8px 10px;border:1px solid #333;border-radius:8px;font:inherit;font-size:16px;box-sizing:border-box;background:#151515;color:#fff;caret-color:#ffd400;color-scheme:dark}
#lg input:focus{outline:3px solid #ffd400;outline-offset:1px}#lg input::placeholder{color:#9a9a94}
#lg input:-webkit-autofill{-webkit-text-fill-color:#fff;-webkit-box-shadow:0 0 0 1000px #151515 inset;caret-color:#ffd400}
#lg button{width:100%;min-height:46px;margin-top:16px;border:0;border-radius:10px;background:#ffd400;color:#0b0b0b;font:inherit;font-weight:700;font-size:16px;cursor:pointer}
#lg .lk{background:none;margin-top:8px;font-weight:600;text-decoration:underline;min-height:36px}#lg .er{color:#c0283c;font-size:14px;margin-top:10px;min-height:1em}`;
function showLogin(mode){let el=document.getElementById('lg');if(!el){const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);el=document.createElement('div');el.id='lg';document.body.appendChild(el)}
 const up=mode==='up';
 el.innerHTML=`<form><h1><span>APEXFIT</span></h1><p>${up?'Create your staff account. After that, choose your team and wait for Account to approve.':'Sign in with your staff email and password.'}</p>
 <label for="lg_e">Email</label><input id="lg_e" type="email" autocomplete="email" required>
 <label for="lg_p">Password</label><input id="lg_p" type="password" autocomplete="${up?'new-password':'current-password'}" minlength="6" required>
 <button type="submit">${up?'Create Account':'Sign In'}</button><button type="button" class="lk" id="lg_sw">${up?'I already have an account':'New staff? Create an account'}</button>
 ${up?'':'<button type="button" class="lk" id="lg_fp">Forgot password</button>'}<div class="er" id="lg_er" role="alert"></div></form>`;
 const er=t=>el.querySelector('#lg_er').textContent=t;
 el.querySelector('#lg_sw').onclick=()=>showLogin(up?'in':'up');
 const fp=el.querySelector('#lg_fp');if(fp)fp.onclick=async()=>{const e=el.querySelector('#lg_e').value.trim();if(!e)return er('Enter your email first');const {error}=await sb.auth.resetPasswordForEmail(e,{redirectTo:location.origin+location.pathname});er(error?error.message:'Password reset email sent. Check your inbox.')};
 el.querySelector('form').onsubmit=async ev=>{ev.preventDefault();er('');const e=el.querySelector('#lg_e').value.trim(),p=el.querySelector('#lg_p').value;
  const bt=el.querySelector('button[type=submit]'),bl=bt.textContent;bt.disabled=true;bt.textContent=up?'Creating…':'Signing In…';
  const to=new Promise(res=>setTimeout(()=>res({error:{message:'Server not responding. The database may be restarting or busy. Please try again in 1-2 minutes.'}}),20000));
  let r;try{r=await Promise.race([up?sb.auth.signUp({email:e,password:p}):sb.auth.signInWithPassword({email:e,password:p}),to])}catch(x){r={error:{message:'Cannot reach the server: '+(x&&x.message||x)}}}
  bt.disabled=false;bt.textContent=bl;
  if(r.error)return er(r.error.message);if(up&&!r.data.session)return er('Account created. Check your email to confirm, then sign in.')}}
function hideLogin(){const el=document.getElementById('lg');if(el)el.remove()}
function addSignOut(){const w=document.querySelector('.who');if(!w||document.getElementById('soBtn'))return;const b=document.createElement('button');b.id='soBtn';b.textContent='Sign Out';b.onclick=async()=>{await sb.auth.signOut();location.reload()};w.insertBefore(b,w.firstChild)}

sb.auth.onAuthStateChange((ev,s)=>{
 if(ev==='PASSWORD_RECOVERY'){const np=prompt('Enter a new password (at least 6 characters)');if(np)sb.auth.updateUser({password:np}).then(({error})=>alert(error?error.message:'Password updated'))}
 if(s&&!session){session=s;hideLogin();ready(s);setTimeout(addSignOut,0)}
 else if(!s&&session){location.reload()}});
sb.auth.getSession().then(({data})=>{if(data.session){session=data.session;ready(data.session);document.addEventListener('DOMContentLoaded',addSignOut);setTimeout(addSignOut,500)}else{const go=()=>showLogin('in');document.body?go():document.addEventListener('DOMContentLoaded',go)}});

/* ---------- db: documents in table public.docs(path, coll, data) ---------- */
const err=e=>({code:(e&&(e.code||e.message))||'error'});
const cp=v=>v==null?v:JSON.parse(JSON.stringify(v));
const snapDoc=(path,row)=>({id:path.split('/').pop(),exists:!!row,data:()=>row?cp(row.data):undefined});
async function getDoc(path){const {data,error}=await sb.from('docs').select('path,data').eq('path',path).maybeSingle();if(error)throw err(error);return snapDoc(path,data)}
async function getColl(coll){const {data,error}=await sb.from('docs').select('path,data').eq('coll',coll);if(error)throw err(error);const docs=(data||[]).map(r=>snapDoc(r.path,r));return{docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false}}}
/* Disk IO saver: each listener keeps its own copy and is patched with the changed row from realtime,
   instead of re-reading every collection from the database on every change. */
const subs=new Set();
function collSnap(m){const docs=[...m.entries()].map(([p,d])=>snapDoc(p,{data:d}));return{docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false}}}
function subColl(coll,ok,bad){const s={coll,m:null,
  load(){return sb.from('docs').select('path,data').eq('coll',coll).then(({data,error})=>{if(error){bad&&bad(err(error));return}s.m=new Map((data||[]).map(r=>[r.path,r.data]));ok(collSnap(s.m))},e=>bad&&bad(err(e)))},
  patch(path,row){if(!s.m)return;if(row)s.m.set(path,row);else s.m.delete(path);ok(collSnap(s.m))}};
 subs.add(s);s.load();return()=>subs.delete(s)}
function subDoc(path,ok,bad){const s={path,
  load(){return getDoc(path).then(ok,e=>bad&&bad(e))},
  patch(p,row){ok(snapDoc(path,row?{data:row}:null))}};
 subs.add(s);s.load();return()=>subs.delete(s)}
function applyChange(path,row){if(!path)return;const c=path.split('/')[0];subs.forEach(s=>{if(s.path===path||s.coll===c)s.patch(path,row)})}
function reloadAll(){subs.forEach(s=>s.load())}
let chan=null,chanDown=false;function ensureChan(){if(chan)return;chan=sb.channel('docs-all').on('postgres_changes',{event:'*',schema:'public',table:'docs'},pl=>{
  if(pl.eventType==='DELETE'){const p=pl.old&&pl.old.path;if(p)applyChange(p,null);else reloadAll();return}
  const r=pl.new;if(r&&r.path&&r.data!==undefined)applyChange(r.path,r.data);else reloadAll()}).subscribe(st=>{if(st==='SUBSCRIBED'){if(chanDown){chanDown=false;reloadAll()}}else if(st==='CHANNEL_ERROR'||st==='TIMED_OUT'||st==='CLOSED')chanDown=true})}
let hiddenAt=0;document.addEventListener('visibilitychange',()=>{if(document.hidden){hiddenAt=Date.now();return}if(hiddenAt&&Date.now()-hiddenAt>120000)reloadAll();hiddenAt=0});
const docRef=path=>({id:path.split('/').pop(),path,
 get:()=>getDoc(path),
 set:async v=>{const d=cp(v);const {error}=await sb.from('docs').upsert({path,data:d,updated_at:new Date().toISOString()});if(error)throw err(error);applyChange(path,d)},
 update:async v=>{const cur=await getDoc(path);if(!cur.exists)throw{code:'not-found'};const d={...cur.data(),...cp(v)};const {error}=await sb.from('docs').update({data:d,updated_at:new Date().toISOString()}).eq('path',path);if(error)throw err(error);applyChange(path,d)},
 delete:async()=>{const {error}=await sb.from('docs').delete().eq('path',path);if(error)throw err(error);applyChange(path,null)},
 onSnapshot:(ok,bad)=>{ensureChan();return subDoc(path,ok,bad)}});
const db={doc:docRef,collection:coll=>({doc:id=>docRef(coll+'/'+id),get:()=>getColl(coll),onSnapshot:(ok,bad)=>{ensureChan();return subColl(coll,ok,bad)}})};

/* ---------- user ---------- */
const user={id:async()=>session.user.id,
 isOwner:async()=>{const {data}=await sb.rpc('is_owner');return !!data},
 profiles:async ids=>{const {data}=await sb.from('profiles').select('id,email').in('id',ids);const o={};(data||[]).forEach(r=>o[r.id]={name:r.email});return o}};

/* ---------- assets (Supabase Storage, bucket "images") ---------- */
const assets={upload:async(blob,opt)=>{const id=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const {error}=await sb.storage.from(BUCKET).upload(id,blob,{contentType:(opt&&opt.type)||blob.type||'image/jpeg',upsert:false});if(error)throw err(error);return{id}}};

/* ---------- downloads ---------- */
const downloads={save:async({filename,data})=>{const u=URL.createObjectURL(data);const a=document.createElement('a');a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}};

const NS={db,user,assets,downloads};
window.claude={use:async name=>{await readyP;return NS[name]||null}};
})();
