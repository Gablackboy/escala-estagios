import {platoons,days,slots,fixedHours} from './schedule.mjs';
import HTML from './page.generated.js';
import {createClient} from '@supabase/supabase-js';
import {createRemoteJWKSet,jwtVerify} from 'jose';
const echoEmail='echo@cbm.pr.gov.br';
const ownerHash='bbd46dbe71615954920cde951a3834cc7ac48eb56545256bb122835313301504';
async function isOwner(email){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===ownerHash;
}
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
function json(data,status=200){return Response.json(data,{status,headers})}
const clean=v=>String(v??'').trim().normalize('NFC');
function fail(message){throw new Error(message)}
const cache={};
// Chamadas ao banco: funções public.escala_* via Supabase (chave secreta, só no servidor).
function database(env){
 if(env.RPC)return env.RPC;
 const url=env.SUPABASE_URL,key=env.SUPABASE_SECRET_KEY;
 if(!url||!key)fail('Servidor sem SUPABASE_URL ou SUPABASE_SECRET_KEY.');
 cache.client??=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 return async(name,args={})=>{
  const {data,error}=await cache.client.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data;
 };
}
// Valida o token do Supabase Auth (assinatura via JWKS, emissor e audiência) e exige login Google.
async function identify(req,env){
 if(env.IDENTIFY)return env.IDENTIFY(req);
 const token=/^Bearer (.+)$/i.exec(req.headers.get('authorization')||'')?.[1];
 if(!token)return null;
 const base=String(env.SUPABASE_URL||'').replace(/\/$/,'');
 cache.jwks??=createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL||base+'/auth/v1/.well-known/jwks.json'));
 try{
  const {payload}=await jwtVerify(token,cache.jwks,{issuer:base+'/auth/v1',audience:'authenticated'});
  const provider=payload.app_metadata?.provider,verified=payload.user_metadata?.email_verified!==false;
  const email=clean(payload.email).toLowerCase();
  if(!payload.sub||!email||provider!=='google'||!verified)return null;
  return {uid:payload.sub,email};
 }catch{return null}
}
function page(env){
 const config=JSON.stringify({url:env.SUPABASE_URL||'',key:env.SUPABASE_PUBLISHABLE_KEY||''}).replace(/</g,'\\u003c');
 return HTML.replace('/*CONFIG*/{}',()=>config);
}
// A Vercel pode passar um segundo argumento (contexto); o ambiente real é process.env.
export default {async fetch(req,context){
 try{return await handle(req,context&&(context.SUPABASE_URL||context.RPC)?context:process.env)}
 catch(e){
  console.error('escala:',e);
  const m=String(e?.message||e);
  const known=e?.code==='PGRST202'||/could not find the function|schema cache/i.test(m)?'O banco ainda não foi preparado: rode o SQL de supabase/migrations no SQL Editor do Supabase.'
   :/invalid api key|apikey|jwt|unauthorized/i.test(m)?'O Supabase recusou a SUPABASE_SECRET_KEY. Confira se é a chave secreta do projeto certo.':null;
  return json({error:(known||'Erro interno do servidor.')+' ['+m.replace(/\s+/g,' ').slice(0,160)+']',code:'server'},known?503:500);
 }
}};
async function handle(req,env){
 const url=new URL(req.url,'https://'+(req.headers.get('host')||'localhost')),path=url.pathname.replace(/^\/api\/index/,'')||'/';
 if(path==='/')return new Response(page(env),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 if(!env.RPC&&!env.IDENTIFY&&(!env.SUPABASE_URL||!env.SUPABASE_SECRET_KEY||!env.SUPABASE_PUBLISHABLE_KEY))return json({error:'Servidor sem configuração: defina SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY nas variáveis de ambiente da Vercel e faça um novo deploy.',code:'config'},503);
 const who=await identify(req,env);
 if(!who)return json({error:'Entre para acessar as escalas.',code:'signin'},401);
 const email=who.email,rpc=database(env),isAdmin=await isOwner(email);
 if(!isAdmin&&!email.endsWith('@cbm.pr.gov.br'))return json({error:'Entre com a sua conta funcional @cbm.pr.gov.br.',code:'domain'},403);
 const granted=await rpc('escala_access',{p_email:email});
 let scope=isAdmin?'Todos':granted?.platoon;
 if(!scope){
  const status=granted?.status;
  if(email===echoEmail&&!status)scope='Echo';
  else{
   if(path==='/api/state'&&req.method==='GET'&&!status)await rpc('escala_request_access',{p_email:email});
   const denied=status==='denied';
   return json({error:denied?'Acesso não autorizado.':'Seu pedido está aguardando a aprovação do administrador.',code:denied?'denied':'pending',email},403);
  }
 }
 const overrides=new Map((await rpc('escala_teams')).map(r=>[r.slot,r.team]));
 const roster=slots.map(s=>overrides.has(s.key)?{...s,team:overrides.get(s.key)}:s);
 const can=t=>isAdmin||t===scope;
 try{
 if(path==='/api/state'&&req.method==='GET'){
 const data=await rpc('escala_state',{p_admin:isAdmin,p_scope:scope,p_echo:echoEmail});
 const durations={...data.durations,...fixedHours},access=data.access;
 if(isAdmin&&!access.some(a=>a.email===echoEmail)&&!data.echoRequested)access.push({email:echoEmail,platoon:'Echo'});
 return json({pending:data.pending,durations,email,isAdmin,scope,days,slots:roster,fixedHours,platoons,people:data.people,assigned:data.assigned,access});
 }
 if(path==='/api/pdf'&&req.method==='GET'){
 const chosen=[...new Set((url.searchParams.get('days')||'').split(','))].sort(),bbm=url.searchParams.get('bbm')==='cobom'?0:Number(url.searchParams.get('bbm')||NaN);
 if(![0,1,6,7].includes(bbm)||!chosen.length||chosen.some(d=>!days.includes(d)||(!bbm&&!slots.some(s=>s.board==='COBOM'&&s.day===d))))return json({error:'Seleção inválida.'},400);
 const data=await rpc('escala_pdf');
 const validDays=chosen.filter(d=>roster.some(s=>s.day===d&&s.bbm===bbm));
 if(!validDays.length)return json({error:'Sem vagas para o batalhão nas datas selecionadas.'},400);
 const bytes=generatePDF(bbm,validDays,new Map(data.rows.map(r=>[r.slot,r])),{...data.durations,...fixedHours},roster);
 return new Response(bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Escala-'+(bbm?bbm+'BBM':'COBOM')+'-'+chosen[0]+'-a-'+chosen.at(-1)+'.pdf"'}});
 }
 if(req.method!=='POST'||req.headers.get('origin')!==url.origin||!(req.headers.get('content-type')||'').startsWith('application/json'))return json({error:'Solicitação inválida.'},403);
 const body=await req.json();
 if(path==='/api/duration'&&isAdmin){
 if(fixedHours[body.day])fail('Carga horária já definida na escala.');
 if(!days.includes(body.day)||!Number.isInteger(body.hours)||body.hours<1||body.hours>24)fail('Informe uma duração de 1 a 24 horas.');
 await rpc('escala_set_duration',{p_day:body.day,p_hours:body.hours});
 }else if(path==='/api/team'&&isAdmin){
 const slot=roster.find(s=>s.key===body.key);
 if(!slot||!slot.bbm||(body.team!==''&&!platoons.includes(body.team)))fail('Vaga ou pelotão inválido.');
 const targets=body.unit?roster.filter(s=>s.day===slot.day&&s.bbm===slot.bbm&&s.unit===slot.unit):[slot];
 await rpc('escala_set_teams',{p_keys:targets.map(s=>s.key),p_team:body.team});
 }else if(path==='/api/access'&&isAdmin){
 const address=clean(body.email).toLowerCase();
 if(!/^[a-z0-9._+-]+@cbm\.pr\.gov\.br$/.test(address))fail('Informe outro e-mail funcional válido.');
 if(body.remove)await rpc('escala_revoke_access',{p_email:address});
 else{
 if(!platoons.includes(body.platoon))fail('Selecione o pelotão.');
 await rpc('escala_set_access',{p_email:address,p_platoon:body.platoon});
 }
 }else if(path==='/api/people'){
 if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>500)fail('Envie de 1 a 500 militares por importação.');
 const rows=body.rows.map((r,i)=>{
 const [p,num,name,alias,raw,rg]=['platoon','num','name','alias','cpf','rg'].map(k=>clean(r[k]));
 const cpf=raw.toUpperCase().replace(/[.\s-]/g,'');
 const masked=/^\d{3}X{6}\d{2}$/.test(cpf);
 if(!can(p)||!platoons.includes(p)||!/^\d{1,8}$/.test(num)||!name||!alias||(!masked&&!/^\d{11}$/.test(cpf))||!rg||[name,alias,rg].some(v=>v.length>150))fail('Confira pelotão, número, nomes, CPF e RG no registro '+(i+1)+'.');
 const id=crypto.randomUUID();
 return {id,platoon:p,num,name,alias,cpf:masked?'partial:'+id:cpf,rg,masked_cpf:masked?cpf:null};
 });
 await rpc('escala_import_people',{p_rows:rows});
 }else if(path==='/api/assign'){
 const s=roster.find(x=>x.key===body.key);
 if(!s||!can(s.team))return json({error:'Esta vaga não está designada ao seu pelotão.'},403);
 const person=body.person?await rpc('escala_person',{p_id:String(body.person)}):null;
 if(body.person&&(!person||!can(person.platoon)||(s.team&&person.platoon!==s.team)))fail('Militar indisponível para esta vaga.');
 const old=clean(body.old);
 if(old||person){
 // O banco confere de novo a equipe efetiva, caso o administrador a tenha mudado.
 const changed=await rpc('escala_assign',{p_slot:s.key,p_person:person?.id??'',p_day:s.day,p_old:old,p_admin:isAdmin,p_scope:scope,p_base_team:slots.find(slot=>slot.key===s.key).team});
 if(!changed)fail('A vaga foi alterada por outro escalante. Atualize a escala.');
 }
 }else return json({error:'Operação indisponível.'},403);
 return json({ok:true});
 }catch(e){return json({error:/INCOMPATIBLE_TEAM/.test(e.message)?'Há um militar de outro pelotão nessa vaga. Retire a escalação antes de mudar o pelotão.':e.code==='23505'||e.code==='23503'||e.code==='23514'?'Cadastro duplicado ou inválido. Confira CPF e número por pelotão. O lote foi cancelado.':e.message},400)}
}
function sameDocument(rg,cpf){
 const value=rg.toUpperCase().replace(/[.\s-]/g,'');
 return value===cpf||(cpf.includes('X')&&/^\d{11}$/.test(value)&&value.slice(0,3)===cpf.slice(0,3)&&value.slice(-2)===cpf.slice(-2));
}
function nameParts(name,alias){
 const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const words=[...name.matchAll(/[\p{L}\p{N}]+/gu)];
 const tokens=fold(alias||'').match(/[\p{L}\p{N}]+/gu)||[];
 const runs=[];let w=0,end=0;
 for(const t of tokens){
  while(w<words.length){
   const word=words[w++],full=fold(word[0]);
   if(full!==t&&!(t.length===1&&full.startsWith(t)))continue;
   const start=word.index,part=t.length===1?word[0][0]:word[0];
   runs.push([name.slice(end,start),false],[part,true]);end=start+part.length;break;
  }
 }
 runs.push([name.slice(end),false]);return runs.filter(r=>r[0]);
}
function generatePDF(bbm,chosen,assigned,durations={},roster=slots){
 const objects=[],pages=[];
 function obj(s){objects.push(s);return objects.length}
 obj('<< /Type /Catalog /Pages 2 0 R >>');obj('');
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
 for(const day of chosen){
 const dt=new Date(day+'T12:00:00Z'),fmt=(options)=>dt.toLocaleDateString('pt-BR',{...options,timeZone:'UTC'});
 const selected=roster.filter(s=>s.bbm===bbm&&s.day===day);
 const names=[...new Set(selected.map(s=>s.unit))];
 for(let first=0;first<names.length;first+=5){
 let stream='',y=760;
 function label(str,x,w,baseline,size=10,bold=false){
 const parts=(Array.isArray(str)?str:[[String(str),bold]]).map(([v,b])=>[v.replace(/[–—]/g,'-').replace(/[^\x20-\xff]/g,'?'),b]);
 const width=parts.reduce((sum,[v,b])=>sum+[...v].reduce((total,c)=>total+(fontWidths[+b][c.charCodeAt(0)]||600),0)/1000,0);
 const f=Math.min(size,(w-4)/Math.max(width,0.1)).toFixed(2);
 stream+='BT '+(x+(w-width*f)/2).toFixed(2)+' '+baseline+' Td ';
 for(const [v,b] of parts)stream+='/F'+(b?2:1)+' '+f+' Tf ('+v.replace(/[()\\]/g,'\\$&')+') Tj ';
 stream+='ET\n';
 }
 function rect(x,y,w,h,fill=false){stream+=(fill?'0.85 g ':'')+x+' '+y+' '+w+' '+h+' re '+(fill?'B 0 g':'S')+'\n'}
 label((bbm?'PREVISÃO DE ESCALA DE ESTÁGIO NO '+bbm+'° BBM':'COBOM - ESCALA DE SERVIÇO')+' - CFP ABM - '+fmt({month:'long',year:'numeric'}).replace(' de ',' ').toUpperCase(),17,560,y,11,true);
 label('Data: '+fmt({day:'2-digit',month:'short',year:'2-digit'})+' ('+fmt({weekday:'long'})+')'+(bbm&&durations[day]?' - '+durations[day]+'h':''),17,560,y-22,11,true);y-=53;
 for(const unit of names.slice(first,first+5)){
 const rows=selected.filter(s=>s.unit===unit),xs=bbm?[17,80,121,188,407,577]:[17,95,162,407,577];
 rect(17,y-19,560,19,true);label(unit.toUpperCase(),17,560,y-13,10,true);y-=19;
 ;(bbm?['PLANTÃO','VT','GRAD','NOME COMPLETO','CPF / RG']:['FUNÇÃO','PELOTÃO','NOME COMPLETO','CPF / RG']).forEach((t,i)=>{rect(xs[i],y-18,xs[i+1]-xs[i],18);label(t,xs[i],xs[i+1]-xs[i],y-12,10,true)});y-=18;
 if(bbm)rect(17,y-20*rows.length,63,20*rows.length);if(bbm&&durations[day])label(durations[day]+'H',17,63,y-10*rows.length-3,10,true);
 rows.forEach(s=>{const p=assigned.get(s.key);let doc='';
 if(p){const masked=p.cpf.slice(0,3)+'.XXX.XXX-'+p.cpf.slice(-2);doc=masked+(sameDocument(p.rg,p.cpf)?'':' / '+p.rg)}
 const cells=bbm?[s.type,'Al. Sd. BM',p?nameParts(p.name,p.alias):'',doc]:['Serviço',s.team,p?nameParts(p.name,p.alias):'',doc];cells.forEach((t,j)=>{const i=j+(bbm?1:0);rect(xs[i],y-20,xs[i+1]-xs[i],20);label(t,xs[i],xs[i+1]-xs[i],y-14,10)});y-=20});y-=26;
 }
 const contents=obj('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
 pages.push(obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+contents+' 0 R >>'));
 }}
 objects[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map(n=>n+' 0 R').join(' ')+'] >>';
 let out='%PDF-1.4\n',offset=[0];objects.forEach((s,i)=>{offset.push(out.length);out+=(i+1)+' 0 obj\n'+s+'\nendobj\n'});
 const start=out.length;out+='xref\n0 '+offset.length+'\n0000000000 65535 f \n'+offset.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
 return Uint8Array.from(out,c=>c.charCodeAt(0));
}

const fontWidths=[[761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500], [761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556]];
