const GOOGLE_SCOPE='https://www.googleapis.com/auth/calendar.app.created';
const CAL_API='https://www.googleapis.com/calendar/v3';
const googleReady=env=>Boolean(env.GOOGLE_CALENDAR_CLIENT_ID&&env.GOOGLE_CALENDAR_CLIENT_SECRET&&env.GOOGLE_CALENDAR_ENCRYPTION_KEY);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function cryptKey(env){return crypto.subtle.importKey('raw',unb64(env.GOOGLE_CALENDAR_ENCRYPTION_KEY),'AES-GCM',false,['encrypt','decrypt']);}
async function encryptToken(env,text){
 const iv=crypto.getRandomValues(new Uint8Array(12)),key=await cryptKey(env);
 return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(text)));
}
async function decryptToken(env,text){
 const [iv,cipher]=text.split('.'),key=await cryptKey(env);
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},key,unb64(cipher)));
}
async function beginGoogle(db,a,env,origin){
 if(!googleReady(env))reject('O Google Agenda ainda não está configurado. Use a assinatura por link ou baixe o arquivo .ics.',503);
 const state=randomSecret(),verifier=randomSecret();
 await mutate(db,a,[stmt(db,'INSERT INTO google_states VALUES(?,?,?,?,?) ON CONFLICT(person) DO UPDATE SET state_hash=excluded.state_hash,uid=excluded.uid,verifier=excluded.verifier,expires=excluded.expires',await digest(state),a.id,a.uid,verifier,Date.now()+600000)]);
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.search=new URLSearchParams({client_id:env.GOOGLE_CALENDAR_CLIENT_ID,redirect_uri:origin+'/agenda/google/retorno',response_type:'code',scope:'openid email '+GOOGLE_SCOPE,
 state,code_challenge:b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))),code_challenge_method:'S256',access_type:'offline',prompt:'consent',login_hint:a.email,hd:'cbm.pr.gov.br'}).toString();
 return {url:url.href};
}
async function grantToken(env,params,fetcher){
 const res=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:env.GOOGLE_CALENDAR_CLIENT_ID,client_secret:env.GOOGLE_CALENDAR_CLIENT_SECRET,...params})});
 if(!res.ok)reject('O Google não autorizou a agenda. Vincule a conta novamente.',502);
 return res.json();
}
async function finishGoogle(db,a,env,url,fetcher){
 if(!googleReady(env)||!a.id)denied();
 const s=await one(db,'DELETE FROM google_states WHERE state_hash=? AND uid=? AND person=? AND expires>? RETURNING verifier',await digest(url.searchParams.get('state')||''),a.uid,a.id,Date.now());
 if(!s)reject('A autorização expirou. Abra novamente a sua agenda.',403);
 if(url.searchParams.has('error')||!url.searchParams.get('code'))reject('A autorização foi cancelada.');
 const tokens=await grantToken(env,{grant_type:'authorization_code',code:url.searchParams.get('code'),code_verifier:s.verifier,redirect_uri:url.origin+'/agenda/google/retorno'},fetcher);
 if(!tokens.scope?.split(' ').includes(GOOGLE_SCOPE)||!tokens.refresh_token)reject('O Google não concedeu sincronização contínua.',403);
 const response=await fetcher('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+tokens.access_token}});
 if(!response.ok)denied();const user=await response.json();
 if(!user.email_verified||user.email?.toLowerCase()!==a.email||!official(a.email))reject('Autorize a mesma conta funcional vinculada ao seu cadastro.',403);
 const secret=await encryptToken(env,tokens.refresh_token);
 await mutate(db,a,[stmt(db,"INSERT INTO google_links(person,email,secret) VALUES(?,?,?) ON CONFLICT(person) DO UPDATE SET email=excluded.email,secret=excluded.secret,version=google_links.version+1,error=''",a.id,a.email,secret),
  stmt(db,"INSERT INTO changes(actor,kind,new_person,fields) SELECT actor,'Google Agenda vinculado',?,'agenda' FROM change_context",a.id)]);
 return new Response(null,{status:303,headers:{...headers,Location:'/?agenda=google'}});
}
async function revokeAtGoogle(env,encrypted,fetcher=fetch){
 try{const token=await decryptToken(env,encrypted);await fetcher('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token})});}catch{/* The local authorization is already revoked. */}
}
async function syncGoogle(db,pid,env,fetcher=fetch){
 if(!googleReady(env))return;
 const lease=randomSecret();
 const lock=await one(db,"UPDATE google_links SET lease=?,until_ms=? WHERE person=? AND until_ms<? AND version<>synced RETURNING *",lease,Date.now()+180000,pid,Date.now());
 if(!lock)return;
 try{
  const p=await one(db,'SELECT * FROM people WHERE id=? AND active=1 AND access_enabled=1 AND email=?',pid,lock.email);
  if(!p)return;
  const token=await grantToken(env,{grant_type:'refresh_token',refresh_token:await decryptToken(env,lock.secret)},fetcher);
  async function request(path,method='GET',body,allowed=[]){
   const live=await one(db,'SELECT 1 AS ok FROM google_links WHERE person=? AND lease=?',pid,lease);if(!live)throw Error('revoked');
   const res=await fetcher(CAL_API+path,{method,headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
   if(!res.ok&&!allowed.includes(res.status))throw Error('provider');
   return {status:res.status,value:res.status===204||!res.ok?{}:await res.json()};
  }
  let calendar=lock.calendar;
  if(!calendar){
   const created=await request('/calendars','POST',{summary:'Escala CFP',description:'Escala individual do CFP/CBMPR',timeZone:'America/Sao_Paulo'});
   calendar=created.value.id;if(!calendar)throw Error('calendar');
   await stmt(db,'UPDATE google_links SET calendar=? WHERE person=? AND lease=?',calendar,pid,lease).run();
  }
  const path='/calendars/'+encodeURIComponent(calendar)+'/events',remote=new Map();let page='';
  do{
   const q=new URLSearchParams({privateExtendedProperty:'sistema=escala-cfp',maxResults:'2500'});if(page)q.set('pageToken',page);
   const {value}=await request(path+'?'+q);for(const e of value.items||[])remote.set(e.id,e);page=value.nextPageToken||'';
  }while(page);
  const {events}=await personalData(db,p,await rosterData(db));
  for(const e of events.filter(x=>!x.historical)){
   const id=await digest(pid+'|'+e.key+'|'+e.incarnation);
   const event={summary:eventTitle(e),description:eventDescription(e),location:eventPlace(e),start:{dateTime:e.start,timeZone:'America/Sao_Paulo'},end:{dateTime:e.end,timeZone:'America/Sao_Paulo'}};
   const mark=await digest(JSON.stringify(event));event.extendedProperties={private:{sistema:'escala-cfp',versao:mark}};
   if(remote.has(id)){
    if(remote.get(id).extendedProperties?.private?.versao!==mark)await request(path+'/'+id,'PUT',event);
    remote.delete(id);
   }else{
    const insert=await request(path,'POST',{id,...event},[409]);if(insert.status===409)await request(path+'/'+id,'PUT',event);
   }
  }
  for(const id of remote.keys())await request(path+'/'+encodeURIComponent(id),'DELETE',null,[404,410]);
  await stmt(db,"UPDATE google_links SET synced=?,error='',lease=NULL,until_ms=0 WHERE person=? AND lease=?",lock.version,pid,lease).run();
 }catch{
  await stmt(db,"UPDATE google_links SET error='Sincronização pendente. Tente novamente.',lease=NULL,until_ms=? WHERE person=? AND lease=?",Date.now()+30000,pid,lease).run();
 }
}
async function syncPending(db,env,fetcher){
 if(!googleReady(env))return;
 for(const r of await all(db,'SELECT person FROM google_links WHERE synced<>version AND until_ms<? ORDER BY until_ms LIMIT 12',Date.now()))await syncGoogle(db,r.person,env,fetcher);
}
