import {createRemoteJWKSet,jwtVerify} from 'jose';
import {waitUntil as vercelWaitUntil} from '@vercel/functions';
import {createWorker} from './server.js';
import {connect,createPgDB} from './pgdb.js';

export const COOKIE='cfp_access_token';
const REQUIRED=['DATABASE_URL','SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'];
const json=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const cache={users:new Map()};

function cookie(request,name){
 for(const part of (request.headers.get('cookie')||'').split(';')){
  const i=part.indexOf('=');
  if(i>0&&part.slice(0,i).trim()===name)return decodeURIComponent(part.slice(i+1).trim());
 }
 return '';
}
function accept(claims){
 const email=String(claims.email||'').trim().toLowerCase();
 const verified=claims.user_metadata?.email_verified!==false;
 return claims.sub&&email&&claims.app_metadata?.provider==='google'&&verified?{uid:claims.sub,email}:null;
}
// Valida o token do Supabase Auth: assinatura (JWKS), emissor e audiência; exige login Google.
// Se o projeto ainda usa a chave legada (sem JWKS), pergunta ao próprio Supabase Auth.
async function verifyToken(token,env,fetcher=fetch){
 if(!token)return null;
 const base=String(env.SUPABASE_URL||'').replace(/\/$/,'');
 try{
  cache.jwks??=createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL||base+'/auth/v1/.well-known/jwks.json'));
  const {payload}=await jwtVerify(token,cache.jwks,{issuer:base+'/auth/v1',audience:'authenticated'});
  return accept(payload);
 }catch(err){
  if(!['ERR_JWKS_NO_MATCHING_KEY','ERR_JWKS_TIMEOUT','ERR_JWKS_INVALID'].includes(err?.code)&&err?.name!=='JWKSNoMatchingKey')return null;
 }
 const hit=cache.users.get(token);
 if(hit&&hit.until>Date.now())return hit.user;
 try{
  const res=await fetcher(base+'/auth/v1/user',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+token}});
  if(!res.ok)return null;
  const u=await res.json();
  const user=accept({sub:u.id,email:u.email,app_metadata:u.app_metadata,user_metadata:{email_verified:u.email_confirmed_at||u.user_metadata?.email_verified!==false?true:false}});
  cache.users.set(token,{user,until:Date.now()+60000});
  return user;
 }catch{return null;}
}

// Monta o handler. Em produção usa process.env; nos testes recebe banco, relógio e fetch.
export function createHandler({env:getEnv=()=>process.env,db,clock,fetcher,verify}={}){
 const worker=createWorker({clock,fetcher});
 return {async fetch(request,context){
  const env=getEnv(),url=new URL(request.url,'https://'+(request.headers.get('host')||'localhost'));
  const path=url.pathname==='/api/index'?'/':url.pathname;
  try{
   const missing=REQUIRED.filter(k=>!env[k]);
   if(missing.length&&!db)return path==='/'||path==='/api/index'
    ?new Response('Escala CFP: faltam variáveis de ambiente ('+missing.join(', ')+'). Defina-as na Vercel e faça um novo deploy.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})
    :json({error:'Servidor sem configuração: defina '+missing.join(', ')+' nas variáveis de ambiente da Vercel e faça um novo deploy.',code:'config'},503);
   cache.db??=db||createPgDB(connect(env.DATABASE_URL));
   // Identidade vem só do token validado; cabeçalhos de identidade enviados pelo cliente são descartados.
   const headers=new Headers(request.headers);
   headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');
   if(path!=='/'&&!path.startsWith('/agenda/')||path==='/agenda/google/retorno'){
    const bearer=/^Bearer (.+)$/i.exec(request.headers.get('authorization')||'')?.[1];
    const who=await (verify||verifyToken)(bearer||cookie(request,COOKIE),env,fetcher);
    if(who){headers.set('oai-authenticated-user-id',who.uid);headers.set('oai-authenticated-user-email',who.email);}
   }
   const init=['GET','HEAD'].includes(request.method)?{headers}:{headers,body:await request.arrayBuffer(),method:request.method};
   const response=await worker.fetch(new Request(url,{method:request.method,...init}),{...env,DB:cache.db},{
    waitUntil:p=>{try{(context?.waitUntil?.bind(context)||vercelWaitUntil)(p);}catch{}}
   });
   if(path==='/'&&response.ok){
    const config=JSON.stringify({url:env.SUPABASE_URL,key:env.SUPABASE_PUBLISHABLE_KEY}).replace(/</g,'\\u003c');
    return new Response((await response.text()).replace('/*CONFIG*/{}',()=>config),{status:200,headers:response.headers});
   }
   return response;
  }catch(err){
   console.error('escala:',err);
   const m=String(err?.message||err);
   const db=/password authentication|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|CONNECT_TIMEOUT|Tenant or user not found|no pg_hba|SSL|self.signed/i.test(m+(err?.code||''));
   const missingSchema=/relation "?\w*"? does not exist|schema "escala" does not exist/i.test(m);
   const error=db?'Não foi possível conectar ao banco. Confira a DATABASE_URL (use a URL do pooler do Supabase).'
    :missingSchema?'O banco ainda não foi preparado: rode a migração em supabase/migrations no SQL Editor do Supabase.':'Erro interno do servidor.';
   return json({error:error+' ['+m.replace(/\s+/g,' ').slice(0,140)+']',code:'server'},db||missingSchema?503:500);
  }
 }};
}

export default createHandler();
