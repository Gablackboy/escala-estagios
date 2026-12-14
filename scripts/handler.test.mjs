import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {pgScene,closeAll} from './pg-test-db.mjs';
import '../build.mjs';
const {createHandler,COOKIE}=await import('../lib/handler.js');
test.after(closeAll);

const {publicKey,privateKey}=await generateKeyPair('RS256');
const jwk={...await exportJWK(publicKey),kid:'k1',alg:'RS256',use:'sig'};
const server=http.createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({keys:[jwk]}));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const base='http://127.0.0.1:'+server.address().port;
const owner='dono@example.test',origin='https://escala.example.test';
const sign=async(claims={},{iss=base+'/auth/v1',aud='authenticated',exp='5m',key=privateKey}={})=>new SignJWT({email:owner,app_metadata:{provider:'google'},user_metadata:{email_verified:true},...claims}).setProtectedHeader({alg:'RS256',kid:'k1'}).setSubject(claims.sub||'uid-1').setIssuer(iss).setAudience(aud).setExpirationTime(exp).sign(key);
async function handler(){
 const {DB}=await pgScene();
 const env={DATABASE_URL:'x',SUPABASE_URL:base,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',CFP_OWNER_EMAIL:owner};
 return createHandler({env:()=>env,db:DB,clock:()=>new Date('2026-12-10T15:00:00Z')});
}
const call=(h,path,headers={},init={})=>h.fetch(new Request(origin+path,{headers,...init}),{waitUntil(){}});

test('página inicial entrega a configuração pública e nenhum segredo',async()=>{
 const h=await handler(),r=await call(h,'/'),html=await r.text();
 assert.equal(r.status,200);assert.ok(html.includes('"url":"'+base+'"'));assert.ok(html.includes('sb_publishable_test'));assert.ok(!html.includes('/*CONFIG*/'));
 assert.ok(!html.includes('DATABASE_URL'));
});
test('sem token: 401 mesmo com cabeçalhos de identidade forjados',async()=>{
 const h=await handler();
 for(const headers of [{},{'oai-authenticated-user-id':'x','oai-authenticated-user-email':owner}]){
  const r=await call(h,'/api/state',headers);assert.equal(r.status,401);assert.equal((await r.json()).code,'signin');
 }
});
test('token Google válido (Bearer ou cookie) autentica; dono vira administrador',async()=>{
 const h=await handler(),t=await sign();
 const a=await call(h,'/api/state',{authorization:'Bearer '+t});assert.equal(a.status,200);assert.equal((await a.json()).role,'admin');
 const b=await call(h,'/api/state',{cookie:COOKIE+'='+encodeURIComponent(t)});assert.equal(b.status,200);
 const c=await call(h,'/api/pdf?bbm=1',{cookie:COOKIE+'='+encodeURIComponent(t)});assert.equal(c.status,200);assert.match(c.headers.get('content-type'),/pdf/);
});
test('token inválido é recusado: outro emissor, outra audiência, expirado, chave estranha, e-mail sem Google, e-mail não verificado',async()=>{
 const h=await handler(),other=(await generateKeyPair('RS256')).privateKey;
 const bad=[await sign({},{iss:'https://evil.example/auth/v1'}),await sign({},{aud:'anon'}),await sign({},{exp:'-1m'}),await sign({},{key:other}),
  await sign({app_metadata:{provider:'email'}}),await sign({user_metadata:{email_verified:false}}),'lixo.lixo.lixo'];
 for(const t of bad)assert.equal((await call(h,'/api/state',{authorization:'Bearer '+t})).status,401,t.slice(0,20));
});
test('usuário Google sem cadastro entra, mas sem acesso às escalas',async()=>{
 const h=await handler(),t=await sign({email:'desconhecido@example.test',sub:'uid-9'});
 const r=await call(h,'/api/state',{authorization:'Bearer '+t});assert.ok([401,403].includes(r.status));
 const log=await call(h,'/api/log',{authorization:'Bearer '+t});assert.notEqual(log.status,200);
});
test('POST exige Origin e JSON; com token válido passa',async()=>{
 const h=await handler(),t=await sign(),hdr={authorization:'Bearer '+t};
 const no=await call(h,'/api/duration',hdr,{method:'POST',body:'{}'});assert.equal(no.status,403);
 const ok=await call(h,'/api/people/preview',{...hdr,origin,'content-type':'application/json'},{method:'POST',body:JSON.stringify({rows:[]})});assert.notEqual(ok.status,403);
});
test('sem variáveis de ambiente: mensagem clara, não erro genérico',async()=>{
 const h=createHandler({env:()=>({})});
 const p=await call(h,'/');assert.equal(p.status,503);assert.match(await p.text(),/DATABASE_URL/);
 const a=await call(h,'/api/state');assert.equal(a.status,503);assert.equal((await a.json()).code,'config');
});
