// Wedding photo service (Cloudflare Worker + R2). Bindings: BUCKET (R2). Secrets: UPLOAD_KEY, COUPLE_TOKEN, SISTER_TOKEN, EDITOR_TOKEN.
// Challenges: stored in R2 (challenges.json), each handed out once (claims/<n>.json, atomic). EDITOR_TOKEN (sister) edits challenges and sees progress only.
// Roles: guests upload only (UPLOAD_KEY). Couple: everything (COUPLE_TOKEN). Sister: sees ALL photos, picks which to print (pick) and ticks printed; cannot publish, star or delete (SISTER_TOKEN).
// Guests see published photos only. Nothing is public until the couple publish a photo.
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','cache-control':'no-store'}});
const MOM=['ceremony','cocktail','party','preboda'];
const ID=/^[A-Za-z0-9_-]{8,64}$/;
const CLOSE=Date.parse('2027-03-08T23:00:00.000Z'); // uploads close at the end of Mon 8 Mar 2027, midnight Madrid time (CET)
const closed=()=>Date.now()>=CLOSE;
async function meta(env,id){const o=await env.BUCKET.get('meta/'+id+'.json');return o?await o.json():null}
const role=(env,t)=>t&&env.COUPLE_TOKEN&&t===env.COUPLE_TOKEN?'couple':t&&env.SISTER_TOKEN&&t===env.SISTER_TOKEN?'sister':null;
const isEditor=(env,t)=>!!t&&((env.COUPLE_TOKEN&&t===env.COUPLE_TOKEN)||(env.EDITOR_TOKEN&&t===env.EDITOR_TOKEN));
async function chals(env){const o=await env.BUCKET.get('challenges.json');return o?await o.json():[]}
async function claimOf(env,n){const o=await env.BUCKET.get('claims/'+n+'.json');return o?await o.json():null}
async function allMeta(env){const out=[];let c;do{const l=await env.BUCKET.list({prefix:'meta/',cursor:c});for(const o of l.objects){const m=await meta(env,o.key.slice(5,-5));if(m)out.push(m)}c=l.truncated?l.cursor:null}while(c);return out}
const guestOk=(env,req)=>env.UPLOAD_KEY&&req.headers.get('x-upload-key')===env.UPLOAD_KEY;
export default{async fetch(req,env){
 if(req.method==='OPTIONS')return J({});
 const u=new URL(req.url),p=u.pathname,tok=u.searchParams.get('t')||req.headers.get('x-token');
 try{
 if(p==='/api/upload'&&req.method==='POST'){
  if(closed())return J({error:'closed'},403);
  if(!env.UPLOAD_KEY||req.headers.get('x-upload-key')!==env.UPLOAD_KEY)return J({error:'forbidden'},403);
  const id=req.headers.get('x-photo-id')||'';if(!ID.test(id))return J({error:'bad id'},400);
  const ch=Number(req.headers.get('x-challenge'))||0,cl=req.headers.get('x-client')||'';
  if(ch>0){const c=await claimOf(env,ch);if(!c||c.client!==cl)return J({error:'challenge not yours'},403)}
  const ex=await meta(env,id);if(ex)return J({ok:true,id,duplicate:true}); // idempotent retries
  const buf=await req.arrayBuffer();if(buf.byteLength<1000||buf.byteLength>12e6)return J({error:'size'},413);
  const ct=req.headers.get('content-type')||'';if(!/^image\/(jpeg|png|webp)$/.test(ct))return J({error:'type'},415);
  await env.BUCKET.put('photos/'+id,buf,{httpMetadata:{contentType:ct}});
  const mo=req.headers.get('x-moment')||'';const m={id,ts:Date.now(),challenge:ch,star:false,pub:false};if(MOM.includes(mo))m.moment=mo;
  await env.BUCKET.put('meta/'+id+'.json',JSON.stringify(m));return J({ok:true,id});}
 if(p==='/api/upload-thumb'&&req.method==='POST'){
  if(closed())return J({error:'closed'},403);
  if(!guestOk(env,req))return J({error:'forbidden'},403);
  const id=req.headers.get('x-photo-id')||'';if(!ID.test(id)||!(await meta(env,id)))return J({error:'unknown photo'},404);
  const buf=await req.arrayBuffer();if(buf.byteLength<200||buf.byteLength>250000)return J({error:'size'},413);
  await env.BUCKET.put('thumbs/'+id,buf,{httpMetadata:{contentType:'image/jpeg'}});return J({ok:true,id});}
 if(p==='/api/welcome'&&req.method==='GET'){if(!guestOk(env,req)&&!(u.searchParams.get('k')&&u.searchParams.get('k')===env.UPLOAD_KEY))return J({error:'forbidden'},403);const o=await env.BUCKET.get('welcome.json');return J(o?await o.json():{})}
 if(p.startsWith('/api/welcome-photo/')&&req.method==='GET'){if(!guestOk(env,req)&&!(u.searchParams.get('k')&&u.searchParams.get('k')===env.UPLOAD_KEY))return J({error:'forbidden'},403);const n=p.slice(19);if(!/^[1-3]$/.test(n))return J({error:'not found'},404);const o=await env.BUCKET.get('welcome/'+n);if(!o)return J({error:'none'},404);return new Response(o.body,{headers:{'content-type':'image/jpeg','access-control-allow-origin':'*','cache-control':'private, max-age=3600'}})}
 if(p==='/api/admin/welcome'&&req.method==='POST'){if(!(env.COUPLE_TOKEN&&tok===env.COUPLE_TOKEN))return J({error:'forbidden'},403);const b=await req.json();const keep={names:String(b.names||'').slice(0,120),date:String(b.date||'').slice(0,80),venue:String(b.venue||'').slice(0,120),text:{}};for(const l of ['en','es','de'])if(b.text&&b.text[l])keep.text[l]=String(b.text[l]).slice(0,2000);await env.BUCKET.put('welcome.json',JSON.stringify(keep));return J({ok:true})}
 if(p.startsWith('/api/admin/welcome-photo/')&&req.method==='POST'){if(!(env.COUPLE_TOKEN&&tok===env.COUPLE_TOKEN))return J({error:'forbidden'},403);const n=p.slice(25);if(!/^[1-3]$/.test(n))return J({error:'bad slot'},400);const buf=await req.arrayBuffer();if(buf.byteLength<1000||buf.byteLength>800000)return J({error:'size'},413);await env.BUCKET.put('welcome/'+n,buf,{httpMetadata:{contentType:'image/jpeg'}});return J({ok:true})}
 if(p==='/api/claim'&&req.method==='POST'){
  if(closed())return J({error:'closed'},403);
  if(!guestOk(env,req))return J({error:'forbidden'},403);
  const b=await req.json(),cl=String(b.client||'');if(!ID.test(cl))return J({error:'bad client'},400);
  const list=await chals(env);if(!list.length)return J({error:'none'},404);
  const take=async n=>{const r=await env.BUCKET.put('claims/'+n+'.json',JSON.stringify({client:cl,ts:Date.now()}),{onlyIf:{etagDoesNotMatch:'*'}});return r!==null};
  if(b.number){const n=Number(b.number);if(!(n>=1&&n<=list.length))return J({error:'unknown number'},404);
   const c=await claimOf(env,n);if(c&&c.client===cl)return J({n,text:list[n-1]});
   if(c)return J({error:'taken'},409);
   if(await take(n))return J({n,text:list[n-1]});return J({error:'taken'},409)}
  const free=[];for(let n=1;n<=list.length;n++)if(!(await claimOf(env,n)))free.push(n);
  while(free.length){const i=Math.floor(Math.random()*free.length),n=free.splice(i,1)[0];if(await take(n))return J({n,text:list[n-1]})}
  return J({error:'none left'},410)}
 if(p==='/api/release'&&req.method==='POST'){
  if(!guestOk(env,req))return J({error:'forbidden'},403);
  const b=await req.json(),n=Number(b.n),c=await claimOf(env,n);if(!c||c.client!==b.client)return J({ok:true});
  if((await allMeta(env)).some(m=>m.challenge===n))return J({error:'already used'},409);
  await env.BUCKET.delete('claims/'+n+'.json');return J({ok:true})}
 if(p==='/api/public'){const out=[];let c;do{const l=await env.BUCKET.list({prefix:'meta/',cursor:c});for(const o of l.objects){const m=await meta(env,o.key.slice(5,-5));if(m&&m.pub)out.push(m.id)}c=l.truncated?l.cursor:null}while(c);return J({ids:out})}
 if(p.startsWith('/api/public/')){const id=p.slice(12);const m=ID.test(id)&&await meta(env,id);if(!m||!m.pub)return J({error:'not found'},404);return img(env,id)}
 if(p==='/api/admin/challenges'){
  if(!isEditor(env,tok))return J({error:'forbidden'},403);
  if(req.method==='POST'){const b=await req.json();const list=(b.list||[]).map(x=>String(x).trim()).filter(Boolean).slice(0,200);
   let top=0;for(let n=1;n<=300;n++)if(await claimOf(env,n))top=n;
   if(list.length<top)return J({error:'cannot remove challenges already handed out (up to number '+top+')'},409);
   await env.BUCKET.put('challenges.json',JSON.stringify(list));}
  const list=await chals(env),ms=await allMeta(env),out=[];
  for(let n=1;n<=list.length;n++){const c=await claimOf(env,n);out.push({n,text:list[n-1],status:ms.some(m=>m.challenge===n)?'done':c?'handed out':'free'})}
  return J({challenges:out})}
 const r=role(env,tok);if(!r)return J({error:'forbidden'},403);
 if(p==='/api/photos'){const out=[];let c;do{const l=await env.BUCKET.list({prefix:'meta/',cursor:c});for(const o of l.objects){const m=await meta(env,o.key.slice(5,-5));if(m)out.push(r==='couple'?m:{id:m.id,ts:m.ts,challenge:m.challenge,moment:m.moment||'',pick:!!m.pick,printed:!!m.printed})}c=l.truncated?l.cursor:null}while(c);out.sort((a,b)=>a.ts-b.ts);return J({role:r,photos:out})}
 if(p.startsWith('/api/thumb/')){const id=p.slice(11);if(!ID.test(id))return J({error:'not found'},404);const o=await env.BUCKET.get('thumbs/'+id);if(!o)return J({error:'no thumb'},404);return new Response(o.body,{headers:{'content-type':'image/jpeg','access-control-allow-origin':'*','cache-control':'private, max-age=86400'}})}
 if(p.startsWith('/api/photo/')){const id=p.slice(11);const m=ID.test(id)&&await meta(env,id);if(!m)return J({error:'not found'},404);return img(env,id,u.searchParams.get('dl'))}
 if(p==='/api/mark'&&req.method==='POST'){const b=await req.json();if(r!=='couple'&&!(r==='sister'&&Object.keys(b).every(k=>k==='ids'||k==='printed'||k==='pick')))return J({error:'forbidden'},403);const ids=(b.ids||[]).filter(i=>ID.test(i));
  for(const id of ids){const m=await meta(env,id);if(!m)continue;if('printed'in b)m.printed=!!b.printed;if('pick'in b){m.pick=!!b.pick;if(!m.pick)m.printed=false}if(r==='sister'){await env.BUCKET.put('meta/'+id+'.json',JSON.stringify(m));continue}if('star'in b)m.star=!!b.star;if('pub'in b)m.pub=!!b.pub;await env.BUCKET.put('meta/'+id+'.json',JSON.stringify(m))}return J({ok:true,count:ids.length})}
 return J({error:'not found'},404);
 }catch(e){return J({error:'server'},500)}}};
async function img(env,id,dl){const o=await env.BUCKET.get('photos/'+id);if(!o)return J({error:'not found'},404);
 const h={'content-type':o.httpMetadata&&o.httpMetadata.contentType||'image/jpeg','access-control-allow-origin':'*','cache-control':'private, max-age=3600'};if(dl)h['content-disposition']='attachment; filename="wedding-'+id+'.jpg"';return new Response(o.body,{headers:h})}
