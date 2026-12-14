import http from 'node:http';
import {localDB} from './local-db.mjs';
import '../build.mjs';
import {createWorker} from '../dist/server/index.js';
const {DB}=localDB();
const owner='preview-owner@example.test',origin='http://localhost';
const identities={admin:owner,viewer:'visualizacao.teste@cbm.pr.gov.br',scheduler:'escala.teste@cbm.pr.gov.br',auditor:'auditoria.teste@cbm.pr.gov.br'};
const worker=createWorker({owner:async e=>e===owner});
const identityHeaders=role=>({'oai-authenticated-user-id':'preview-'+role,'oai-authenticated-user-email':identities[role]});
async function post(path,body){
 const res=await worker.fetch(new Request(origin+'/api/'+path,{method:'POST',headers:{...identityHeaders('admin'),origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),{DB});
 if(!res.ok)throw Error((await res.json()).error);
}
for(const [i,role] of ['viewer','scheduler','auditor'].entries()){
 await post('people',{rows:[{platoon:i?'Echo':'Charlie',num:String(9001+i),name:'Cadastro de Teste '+(i+1),alias:'Teste '+(i+1),cpf:'',rg:'',email:identities[role]}]});
 const p=await DB.prepare('SELECT id,version FROM people WHERE email=?').bind(identities[role]).first();
 if(i)await post('access',{...p,op:'role',role,scopes:['Echo']});
}
const portArg=process.argv.indexOf('--port');
http.createServer(async(req,res)=>{
 try{
  const incoming=new URL(req.url,'http://'+req.headers.host);
  if(incoming.pathname==='/__qa/layout'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><html lang="pt-BR"><title>Conferência de telas</title><body>'+[375,768,1280].map(w=>'<h2>'+w+' px</h2><iframe title="Tela '+w+'" width="'+w+'" height="590" src="/"></iframe>').join('')+'</body></html>');
  }
  if(incoming.pathname==='/signin-with-chatgpt'||incoming.pathname==='/signout-with-chatgpt'){
   res.writeHead(303,{Location:'/', 'Set-Cookie':'preview_role='+(incoming.pathname.startsWith('/signout')?'guest':'admin')+'; Path=/; SameSite=Lax'});return res.end();
  }
  let role=req.headers.cookie?.match(/(?:^|;\s*)preview_role=([a-z]+)/)?.[1]||'admin';
  const choice=incoming.searchParams.get('preview_role');
  if(choice&&[...Object.keys(identities),'guest'].includes(choice)){res.writeHead(303,{Location:'/', 'Set-Cookie':'preview_role='+choice+'; Path=/; SameSite=Lax'});return res.end();}
  if(!Object.hasOwn(identities,role))role='guest';
  const headers=new Headers(req.headers);headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');
  if(role!=='guest')for(const [k,v] of Object.entries(identityHeaders(role)))headers.set(k,v);
  const requestOrigin=headers.get('origin');const url=(requestOrigin||origin)+incoming.pathname+incoming.search;
  const chunks=[];for await(const s of req)chunks.push(s);
  const response=await worker.fetch(new Request(url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined}),{DB});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Falha na prévia local.');}
}).listen(Number(portArg>=0?process.argv[portArg+1]:process.env.PORT||5173),'0.0.0.0');
