import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {pgScene,closeAll} from './pg-test-db.mjs';
import '../build.mjs';
const {createWorker}=await import('../lib/server.js');
test.after(closeAll);
const {slots}=await import('../src/schedule.mjs');
const origin='https://escala.example.test',domain='@cbm.pr.gov.br',owner='administrador@example.test';
const addr=n=>'teste.'+n+domain;
const teams=['Alfa','Bravo','Charlie','Delta','Echo'];
function cpf(digits){let s=digits.padStart(9,'0');for(let i=9;i<11;i++){let sum=0;for(let j=0;j<i;j++)sum+=Number(s[j])*(i+1-j);s+=(sum*10%11)%10;}return s;}
const blank=name=>({platoon:'Echo',num:'',name,alias:'',cpf:'',rg:'',email:''});
async function scene(options={}){
 const {DB,sqlite}=await pgScene(options.seed),env={DB,...options.env},fetcher=options.fetcher||fetch;
 const worker=createWorker({owner:async email=>email===owner,clock:()=>new Date('2026-12-10T15:00:00Z'),fetcher});
 async function req(route,who=owner,payload,extra={}){
  const headers={'oai-authenticated-user-id':'uid-'+who,'oai-authenticated-user-email':who,...extra};
  if(payload!==undefined){headers.origin=origin;headers['Content-Type']='application/json';}
  const path=route.startsWith('/')?route:'/api/'+route;
  const pending=[];const result=await worker.fetch(new Request(origin+path,{method:payload===undefined?'GET':'POST',headers,body:payload===undefined?undefined:JSON.stringify(payload)}),env,{waitUntil(p){pending.push(p);}});await Promise.all(pending);return result;
 }
 async function ok(route,who=owner,body){const r=await req(route,who,body);const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data;}
 let serial=100;
 async function person(platoon='Echo',role='viewer',extras={}){
  serial++;const email=addr(serial);const p={platoon,num:String(serial),name:'Pessoa de Teste '+serial,alias:'Teste '+serial,cpf:cpf(String(120000000+serial)),rg:'RG'+serial,email,...extras};
  await ok('people',owner,{rows:[p]});
  let r=await sqlite.prepare('SELECT * FROM people WHERE email=?').get(p.email);
  if(role!=='viewer'){await ok('access',owner,{id:r.id,version:r.version,op:'role',role,scopes:role==='scheduler'?[platoon]:[]});r=await sqlite.prepare('SELECT * FROM people WHERE id=?').get(r.id);}
  return {...p,id:r.id,version:r.version};
 }
 const reload=async id=>sqlite.prepare('SELECT * FROM people WHERE id=?').get(id);
 return {DB,sqlite,env,worker,ok,req,person,reload};
}
const target=(day,team,type='AA')=>slots.find(s=>s.day===day&&s.team===team&&s.type===type&&s.board==='Operacional'&&s.unit!=='Piên');
const placement=(s,p,old='',note='')=>({key:s.key,person:p?.id||'',old:old?.id||old,note,reason:'Teste isolado'});
const deny=async(res,status=403)=>assert.equal((await res).status,status);
test('01 / 14 · editar e completar mantém ID, vínculo, perfil, escalas, horas e auditoria',async()=>{
 const h=await scene(),p=await h.person('Echo','scheduler',{name:'',cpf:'',rg:''});
 const original=(await h.ok('state',p.email));assert.equal(original.role,'scheduler');assert.equal(original.own,p.id);
 await h.ok('assign',p.email,placement(target('2026-12-12','Echo'),p));
 await h.ok('hours',p.email,{day:'2026-11-28',type:'ABTR',person:p.id});
 const r=await h.ok('form?id='+p.id,p.email);assert.deepEqual(r.email,p.email);
 await h.ok('people',p.email,{rows:[{target:p.id,version:r.version,data:{...r,name:'Militar de Teste',cpf:'005.XXX.XXX-04',rg:'RGX'}}]});
 const s=await h.ok('state',p.email),mine=await h.ok('individual',p.email);
 assert.equal(s.role,'scheduler');assert.equal(s.own,p.id);assert.deepEqual(s.people[0].missing,[]);assert.equal(mine.totals.ABTR.done,24);assert.equal(mine.totals.AA.planned,24);assert.equal((await h.sqlite.prepare('SELECT count(*) AS n FROM identity_links WHERE person=?').get(p.id)).n,1);
 const change=(await h.ok('log')).rows.find(x=>x.kind==='edição'&&x.fields.includes('rg'));assert.ok(change.actor&&change.at);assert.ok(!JSON.stringify(change).includes('RGX'));
});
test('02 / 03 / 04 · inativação confirmada preserva dados e revoga acesso e agenda; escopos e leitura',async()=>{
 const h=await scene(),sc=await h.person('Echo','scheduler'),p=await h.person(),other=await h.person('Alfa'),audit=await h.person('Charlie','auditor');
 await h.ok('hours',sc.email,{day:'2026-12-05',type:'AA',person:p.id});await h.ok('assign',sc.email,placement(target('2026-12-13','Echo'),p));
 const url=(await h.ok('calendar',p.email,{op:'issue'})).url,remove=async x=>({id:x.id,version:(await h.reload(x.id)).version,active:false,confirm:true});
 for(const usr of [p,audit]){await deny(h.req('person/status',usr.email,(await remove(p))));await deny(h.req('people',usr.email,{rows:[{...p,name:'Inválido'}]}));}
 await deny(h.req('person/status',sc.email,(await remove(other))));await deny(h.req('form?id='+other.id,sc.email));
 await deny(h.req('people',sc.email,{rows:[{data:other,target:other.id,version:other.version}]}));
 await deny(h.req('person/status',sc.email,{...(await remove(p)),confirm:false}),400);
 await h.ok('person/status',sc.email,(await remove(p)));assert.equal((await h.reload(p.id)).active,0);
 await deny(h.req('state',p.email));await deny(h.req(new URL(url).pathname,''),404);
 const mine=await h.ok('individual?id='+p.id,audit.email);assert.equal(mine.totals.AA.done,24);assert.equal(mine.totals.AA.planned,24);
 assert.ok((await h.ok('log')).rows.some(x=>x.new_person===p.id&&x.fields.includes('active')));
});
test('05 · domínio, vínculo único autenticado, acesso não cadastrado, troca e revogação de e-mail',async()=>{
 const h=await scene(),p=await h.person('Echo','scheduler'),v=await h.person('Charlie');await deny(h.req('state',''),401);await deny(h.req('state','externo@example.test'));await deny(h.req('state',addr('desconhecido')));
 assert.equal((await h.ok('state',v.email)).role,'viewer');await deny(h.req('individual?id='+p.id,v.email));
 await h.ok('state',p.email);await deny(h.req('state',p.email,undefined,{'oai-authenticated-user-id':'outra-identidade'}));
 await deny(h.req('access',p.email,{id:p.id,op:'role',role:'auditor'}));
 await deny(h.req('access',owner,{id:p.id,version:(await h.reload(p.id)).version,op:'email',email:'exemplo@example.test'}),400);
 const newEmail=addr('novo');await h.ok('access',owner,{id:p.id,version:(await h.reload(p.id)).version,op:'email',email:newEmail});await deny(h.req('state',p.email));assert.equal((await h.ok('state',newEmail)).role,'scheduler');
 await h.ok('access',owner,{id:p.id,version:(await h.reload(p.id)).version,op:'disable'});await deny(h.req('state',newEmail));
 await h.ok('access',owner,{id:p.id,version:(await h.reload(p.id)).version,op:'enable'});assert.equal((await h.ok('state',newEmail)).own,p.id);
 await h.ok('access',owner,{id:p.id,version:(await h.reload(p.id)).version,op:'unlink'});await deny(h.req('state',newEmail));
});
test('06 / 07 / 08 / 11 · sugestões de nome e CPF, aceitar, recusar, editar, CPF vazio ou censurado',async()=>{
 const h=await scene(),n=cpf('012345678'),row=(name,cp,line)=>({line,data:{...blank(name),cpf:cp}});
 const rows=[row('ANA DOS santos',n.slice(1),2),row('nome de TESTE','',3),row('Militar da Silva','001.XXX.XXX-10',4),row('Álvaro de olivÉIra','11111111111',5)];
 const prev=await h.ok('import/preview',owner,{rows});assert.equal(prev.rows[0].issues.find(x=>x.code==='zero').suggestion.replace(/\D/g,''),n);
 assert.equal(prev.rows[0].issues.find(x=>x.code==='capitalization').suggestion,'Ana dos Santos');
 assert.equal(prev.rows[3].issues.find(x=>x.code==='capitalization').suggestion,'Álvaro de Olivéira');
 assert.equal(prev.rows[1].missing.includes('cpf'),true);assert.ok(prev.rows[3].issues.some(x=>x.code==='invalid-cpf'));
 rows[0].data.name='Ana dos Santos';rows[0].data.cpf=n;rows[0].decisions={name:'accepted',cpf:'accepted'};rows[1].decisions={name:'refused'};rows[3].data.name='Álvaro de Oliveira';rows[3].data.cpf='';rows[3].decisions={name:'edited',cpf:'edited'};
 const res=await h.ok('import/commit',owner,{rows});assert.equal(res.created,4);assert.equal(res.accepted,2);assert.equal(res.refused,1);assert.equal(res.incomplete,4);
 const names=(await h.sqlite.prepare('SELECT * FROM people').all());assert.ok(names.some(p=>p.cpf===n));assert.ok(names.some(p=>p.name==='nome de TESTE'));assert.ok(names.some(p=>p.masked_cpf==='001XXXXXX10'));
 const view=await h.ok('form?id='+names.find(p=>p.name==='nome de TESTE').id);assert.equal(view.cpf,'');
});
test('09 / 10 / 12 / 15 · identificadores únicos, homônimos permitidos e correspondência explícita',async()=>{
 const h=await scene(),p=await h.person('Echo','viewer',{rg:''});let base={...p};delete base.id;
 const rows=[{line:2,data:base},{line:3,data:{...base,num:'0'+base.num,email:base.email.toUpperCase()}}];
 let result=await h.ok('import/preview',owner,{rows});for(const r of result.rows)for(const k of ['num','cpf','email']){assert.ok(r.issues.some(x=>x.code==='existing-'+k));assert.ok(r.issues.some(x=>x.code==='batch-'+k));}
 rows[0].decisions={num:'refused',cpf:'refused',email:'refused'};assert.equal((await h.ok('import/commit',owner,{rows})).saved.length,0);
 await deny(h.req('people',owner,{rows:[{...base,platoon:'Alfa'}]}),409);
 const candidate=result.rows[0].candidates[0];assert.equal(candidate.id,p.id);assert.ok(candidate.incomplete);
 const imported={line:2,data:{...base,rg:'NOVO'},target:p.id,version:candidate.version};
 result=await h.ok('import/commit',owner,{rows:[imported]});assert.equal(result.updated,1);assert.equal((await h.reload(p.id)).rg,'NOVO');assert.equal((await h.ok('state',p.email)).own,p.id);
 const hom={...base,num:'',cpf:'',email:''};const hp=await h.ok('import/preview',owner,{rows:[{data:hom,line:7}]});const warn=hp.rows[0].issues.find(x=>x.code==='homonym');assert.ok(warn.blocking);assert.equal((await h.ok('import/commit',owner,{rows:[{data:hom,line:7,decisions:{[warn.key]:'refused'}}]})).created,1);
 const mask={...blank('Outro Militar'),cpf:'010.XXX.XXX-09'};await h.ok('people',owner,{rows:[mask,{...mask,name:'Militar Diferente'}]});
 assert.equal((await h.sqlite.prepare('SELECT COUNT(*) AS n FROM people WHERE masked_cpf=?').get('010XXXXXX09')).n,2);
});
test('13 / 18 · situação e contagem por pelotão, controle no servidor e políticas SQLite',async()=>{
 const h=await scene(),a=await h.person('Alfa','scheduler'),b=await h.person('Bravo','scheduler'),p=await h.person('Alfa','viewer',{alias:'',rg:''});const s=await h.ok('state',a.email);
 assert.deepEqual(s.people.map(x=>x.platoon),['Alfa','Alfa']);assert.equal(s.people.filter(x=>x.missing.length).length,1);assert.equal(s.people.filter(x=>!x.missing.length).length,1);
 assert.deepEqual((await h.ok('state',p.email)).people.map(x=>x.id),[p.id]);
 await deny(h.req('form?id='+b.id,p.email));await deny(h.req('log',a.email));await deny(h.req('report',a.email));
 await deny(h.req('people',a.email,{rows:[{data:{...p,email:addr('tomada')},target:p.id,version:p.version}]}));
 await assert.rejects(()=>h.sqlite.prepare('UPDATE people SET name=? WHERE id=?').run('Sem contexto',p.id),/SCOPE_DENIED/);
 await assert.rejects(()=>h.sqlite.prepare('DELETE FROM people WHERE id=?').run(p.id),/USE_INACTIVATION/);
 await assert.rejects(()=>h.sqlite.exec("UPDATE changes SET fields='alterado'"),/IMMUTABLE_HISTORY/);
 const insert=h.sqlite.prepare("INSERT INTO change_context(id,actor,role,team,scopes,reason) VALUES(1,'teste','scheduler','Alfa','[\"Alfa\"]','')");
 await insert.run();await assert.rejects(()=>h.sqlite.prepare('UPDATE people SET active=0 WHERE id=?').run(b.id),/SCOPE_DENIED/);await h.sqlite.exec('DELETE FROM change_context');
});
test('Contabilização de 28/11 em diante, quatro datas, histórico duplicado, realizado no dia e cancelamento',async()=>{
 const h=await scene(),p=await h.person('Echo','scheduler');
 for(const [day,type] of [['2026-11-28','ABTR'],['2026-11-29','AA'],['2026-12-05','AA'],['2026-12-06','ABTR']])await h.ok('hours',p.email,{person:p.id,day,type});
 await deny(h.req('hours',p.email,{person:p.id,day:'2026-11-27',type:'AA'}),400);
 await deny(h.req('hours',p.email,{person:p.id,day:'2026-11-29',type:'AA'}),409);
 const s=slots.find(x=>x.day==='2026-12-10'&&x.unit==='Portão'&&x.type==='AA');await h.ok('team',owner,{key:s.key,team:'Echo'});await h.ok('assign',p.email,placement(s,p));
 await h.ok('assign',p.email,placement(target('2026-12-12','Echo','ABTR'),p));
 let r=await h.ok('individual',p.email);assert.equal(r.totals.AA.done,46);assert.equal(r.totals.ABTR.done,36);assert.equal(r.totals.ABTR.planned,24);assert.equal(r.totals.AA.left,2);
 await h.ok('assign',p.email,placement(s,null,p));r=await h.ok('individual',p.email);assert.equal(r.totals.AA.done,36);
 await h.ok('hours',p.email,{person:p.id,day:'2026-11-29',type:'AA',op:'cancel'});assert.equal((await h.ok('individual',p.email)).totals.AA.done,24);
});
test('Metas reais dos cinco pelotões e filtros do auditor (Charlie 34, total 173)',async()=>{
 const h=await scene(),rows=[];for(const [i,n] of [35,35,34,35,34].entries())for(let j=0;j<n;j++)rows.push({...blank('Militar '+i+' '+j),platoon:teams[i],num:String(1000+i*100+j)});
 await h.ok('people',owner,{rows});
 const r=await h.ok('report');assert.deepEqual(r.groups.map(g=>g.count),[35,35,34,35,34]);assert.equal(r.total.count,173);assert.equal(r.total.AA.goal,8304);assert.equal(r.total.ABTR.goal,16608);assert.equal(r.groups[2].AA.goal,1632);assert.equal(r.groups[2].ABTR.goal,3264);assert.equal(r.groups[2].AA.below,34);
 const f=await h.ok('report?team=Charlie&types=AA');assert.equal(f.groups.length,1);assert.equal(f.total.ABTR,undefined);assert.equal(f.filters.from,'2026-11-28');assert.equal(f.filters.to,'2026-12-10');
});
test('Designações individuais e de unidade, Piên, múltiplos pelotões, auditoria de substituições e concorrência',async()=>{
 const h=await scene(),sc=await h.person('Alfa','scheduler'),p=await h.person('Alfa'),p2=await h.person('Alfa'),br=await h.person('Bravo'),echo=await h.person('Echo','scheduler');
 const s=slots.find(x=>x.day==='2026-12-18'&&x.unit==='Centro'&&x.type==='ABTR');await deny(h.req('assign',sc.email,placement(s,p)));
 await h.ok('team',owner,{key:s.key,team:'Alfa',unit:true});const roster=(await h.ok('state',sc.email)).slots;assert.equal(roster.filter(x=>x.day===s.day&&x.unit==='Centro').length,2);
 await h.ok('assign',sc.email,placement(s,p));await deny(h.req('team',owner,{key:s.key,team:'Bravo'}),409);await h.ok('assign',sc.email,placement(s,p2,p));
 await deny(h.req('assign',sc.email,placement(s,p,p)),409);
 const history=(await h.ok('log')).rows.find(x=>x.kind==='substituição');assert.equal(history.old_person,p.id);assert.equal(history.new_person,p2.id);assert.equal(history.old_team,'Alfa');assert.equal(history.new_team,'Alfa');assert.ok(history.actor&&history.at&&history.reason);
 const pien=slots.find(x=>x.unit==='Piên'&&x.day==='2026-12-12');await h.ok('assign',echo.email,placement(pien,echo));await deny(h.req('assign',sc.email,placement(pien,p,echo)));
 await h.ok('access',owner,{op:'role',id:sc.id,version:(await h.reload(sc.id)).version,role:'scheduler',scopes:['Alfa','Bravo','Echo']});assert.ok((await h.ok('state',sc.email)).people.some(x=>x.id===br.id));
});
test('GOST pessoal para Echo, quatro postos 08–08, separação AA/ABTR e proibição para os demais pelotões',async()=>{
 const h=await scene(),echo=await h.person('Echo','scheduler'),e2=await h.person(),a=await h.person('Delta','auditor'),g=slots.find(s=>s.board==='GOST'&&s.day==='2026-12-19');
 await h.ok('assign',echo.email,placement(g,e2));let r=await h.ok('individual',e2.email);assert.equal(r.totals.GOST.planned,24);assert.equal(r.totals.AA.planned,0);assert.equal(r.totals.ABTR.planned,0);assert.equal(r.events[0].start,'2026-12-19T11:00:00.000Z');assert.equal((await h.ok('state',e2.email)).slots.length,0);
 for(const who of [owner,echo.email,a.email])assert.equal((await h.ok('state',who)).slots.filter(s=>s.board==='GOST'&&s.day===g.day&&s.type!=='Sobreaviso').length,4);
 for(const t of teams.slice(0,4)){const v=await h.person(t,'scheduler');await h.ok('access',owner,{id:v.id,version:(await h.reload(v.id)).version,op:'role',role:'scheduler',scopes:[t,'Echo']});const s=await h.ok('state',v.email);assert.ok(!s.slots.some(x=>x.board==='GOST'));await deny(h.req('assign',v.email,placement(g,v,e2)));await deny(h.req('individual?id='+e2.id,v.email));assert.equal((await h.ok('individual',v.email)).totals.GOST,undefined);assert.ok(!(await (await h.req('calendar.ics',v.email)).text()).includes('GOST'));}
 assert.ok(!(await h.ok('individual',echo.email)).events.some(x=>x.key===g.key));
 await deny(h.req('pdf?bbm=1',e2.email));
});
test('PDFs reais por BBM, datas/período, negrito, CPF mascarado e COBOM com Serviço',async()=>{
 const h=await scene(),p=await h.person('Echo','viewer',{name:'Jeander Kauan Exemplo',alias:'J Kauan'}),s=target('2026-12-12','Echo');
 await h.ok('assign',owner,placement(s,p));
 const dir=process.env.ESCALA_TEST_PDFS||mkdtempSync(join(tmpdir(),'escala-pdf-'));mkdirSync(dir,{recursive:true});
 async function pdf(query,file){const res=await h.req('pdf?'+query);assert.equal(res.status,200);const bytes=Buffer.from(await res.arrayBuffer());writeFileSync(join(dir,file+'.pdf'),bytes);
  return {raw:bytes.toString('latin1'),text:execFileSync('pdftotext',['-layout',join(dir,file+'.pdf'),'-']).toString()};}
 for(const [date,hours] of [['10',10],['11',13],['12',24],['13',24],['14',10],['15',10],['16',10],['17',10],['18',13],['19',24]]){
  const out=await pdf('bbm=1&days=2026-12-'+date,'bbm1-'+date);assert.match(out.text,new RegExp(hours+'H'));assert.ok(out.text.includes('PLANTÃO'));
 }
 const e=await pdf('bbm='+s.bbm+'&days=2026-12-12','nomes');assert.ok(e.text.includes('Jeander Kauan Exemplo'));assert.match(e.raw,/\/F2 [0-9.]+ Tf \(J\) Tj/);assert.match(e.raw,/\/F2 [0-9.]+ Tf \(Kauan\) Tj/);assert.ok(e.text.includes('.XXX.XXX-'));assert.ok(!e.text.includes(p.cpf));
 for(const n of [1,6,7])assert.ok((await pdf('bbm='+n+'&from=2026-12-19&to=2026-12-20','periodo-'+n)).text.includes(n+'° BBM'));
 const co=slots.find(x=>x.board==='COBOM'&&x.type==='SOB'&&x.team==='Echo');await h.ok('assign',owner,placement(co,p));
 const cob=await pdf('bbm=cobom','cobom');assert.ok(cob.text.includes('Serviço'));assert.ok(!cob.text.includes('Sobreaviso'));assert.ok(cob.text.includes('Echo'));assert.ok(cob.text.includes('Jeander Kauan Exemplo'));
 const allPdf=await pdf('bbm=1','todas');assert.ok(!allPdf.text.includes('04 de jan.'));assert.ok(allPdf.text.includes('03 de jan.')||allPdf.text.includes('03 jan.')||allPdf.text.includes('03 de jan'));
 const e18=slots.find(x=>x.day==='2026-12-18'&&x.unit==='Centro'&&x.type==='AA');await h.ok('assign',owner,placement(e18,p));const event=(await h.ok('individual',p.email)).events.find(x=>x.key===e18.key);assert.equal(event.hours,13);assert.equal(event.start,'2026-12-18T22:00:00.000Z');assert.equal(event.end,'2026-12-19T11:00:00.000Z');
});
test('Agenda .ics, link único, atualização, substituição, privacidade, revogação e não duplicação',async()=>{
 const h=await scene(),p=await h.person(),q=await h.person(),s=target('2026-12-12','Echo');
 await h.ok('assign',owner,placement(s,p,'','Observação; reservada, com acento'));const feed=(await h.ok('calendar',p.email,{op:'issue'})).url;
 const path=new URL(feed).pathname;let response=await h.req(path,'');assert.equal(response.status,200);
 let txt=await response.text();assert.match(txt,/DTSTART:20261212T110000Z/);assert.match(txt,/DTEND:20261213T110000Z/);const uid=txt.match(/^UID:(.+)\r$/m)[1];assert.match(txt,/STATUS:CONFIRMED/);assert.equal((txt.match(/BEGIN:VEVENT/g)||[]).length,1);
 assert.ok(!txt.includes(p.email)&&!txt.includes(p.cpf)&&!txt.includes(p.rg));for(const line of txt.split('\r\n'))assert.ok(Buffer.byteLength(line)<=75);
 await h.ok('assign',owner,placement(s,p,p,'Horário confirmado'));txt=await(await h.req(path,'')).text();assert.ok(txt.includes(uid));assert.ok(txt.includes('Horário confirmado'));assert.equal((txt.match(/BEGIN:VEVENT/g)||[]).length,1);
 await h.ok('assign',owner,placement(s,q,p));txt=await(await h.req(path,'')).text();assert.ok(txt.includes(uid));assert.match(txt,/STATUS:CANCELLED/);assert.ok(!(await(await h.req('calendar.ics',p.email)).text()).includes('VEVENT'));assert.ok((await(await h.req('calendar.ics',q.email)).text()).includes('VEVENT'));
 await deny(h.req('calendar',q.email,{person:p.id,op:'revoke'}));const newPath=new URL((await h.ok('calendar',p.email,{op:'issue',rotate:true})).url).pathname;await deny(h.req(path,''),404);await h.ok('calendar',owner,{person:p.id,op:'revoke'});await deny(h.req(newPath,''),404);await deny(h.req('calendar',p.email,{op:'google'}),503);
});
test('Migração de instalação anterior: tabelas, grant anterior, escala e parâmetros preservados',async()=>{
 const s=target('2026-12-12','Echo');const h=await scene({seed:async db=>{
  await db.prepare('INSERT INTO access VALUES(?,?)').run(addr(77),'Echo');
  await db.prepare('INSERT INTO people(id,platoon,num,name,alias,cpf,rg,masked_cpf) VALUES(?,?,?,?,?,?,?,?)').run('original','Echo','077','Nome Original','Original','partial:original','RG77','005XXXXXX01');
  await db.prepare('INSERT INTO assignments(slot,person,day) VALUES(?,?,?)').run(s.key,'original',s.day);await db.prepare('INSERT INTO slot_teams VALUES(?,?)').run(s.key,'Echo');
 }});
 assert.equal((await h.ok('individual?id=original')).totals.AA.planned,24);await deny(h.req('state',addr(77)));
 await h.ok('access',owner,{op:'email',email:addr(77),id:'original',version:0});
 const s1=await h.ok('state',addr(77));assert.equal(s1.role,'scheduler');assert.equal(s1.own,'original');assert.deepEqual(s1.scopes,['Echo']);assert.equal((await h.reload('original')).cpf,'partial:original');
});

test('Google Agenda (serviço simulado): OAuth, conta correta, escopo mínimo, criação, atualização, substituição e revogação',async()=>{
 const env={GOOGLE_CALENDAR_CLIENT_ID:'client-de-teste',GOOGLE_CALENDAR_CLIENT_SECRET:'somente-teste',GOOGLE_CALENDAR_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64')};
 const remote=new Map(),counts={created:0,updated:0,deleted:0,revoked:0,calendars:0};let expected;
 const scope='https://www.googleapis.com/auth/calendar.app.created';
 const fetcher=async(url,init={})=>{
  const u=new URL(url),method=init.method||'GET';
  if(u.pathname==='/token')return Response.json({access_token:'somente-no-teste',refresh_token:'refresh-de-teste',scope:'openid email '+scope});
  if(u.pathname==='/v1/userinfo')return Response.json({email:expected,email_verified:true});
  if(u.pathname==='/revoke'){counts.revoked++;return Response.json({});}
  if(u.pathname.endsWith('/calendars')&&method==='POST'){counts.calendars++;return Response.json({id:'calendar-teste'});}
  if(u.pathname.endsWith('/events')&&method==='GET')return Response.json({items:[...remote.values()]});
  if(u.pathname.endsWith('/events')&&method==='POST'){const e=JSON.parse(init.body);if(remote.has(e.id))return Response.json({},{status:409});remote.set(e.id,e);counts.created++;return Response.json(e);}
  const id=u.pathname.split('/').pop();
  if(method==='PUT'){remote.set(id,{id,...JSON.parse(init.body)});counts.updated++;return Response.json({});}
  if(method==='DELETE'){remote.delete(id);counts.deleted++;return new Response(null,{status:204});}
  throw Error('Chamado inesperado no provedor de teste');
 };
 const h=await scene({env,fetcher}),p=await h.person(),q=await h.person(),slot=target('2026-12-13','Echo');
 await h.ok('assign',owner,placement(slot,p));
 const start=async()=>new URL((await h.ok('calendar',p.email,{op:'google'})).url);
 const callback=url=>'/agenda/google/retorno?code=simulado&state='+url.searchParams.get('state');
 let auth=await start();assert.equal(auth.origin,'https://accounts.google.com');assert.equal(auth.searchParams.get('scope'),'openid email '+scope);assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
 expected=q.email;await deny(h.req(callback(auth),p.email),403);expected=p.email;auth=await start();assert.equal((await h.req(callback(auth),p.email)).status,303);
 assert.equal(counts.created,1);assert.equal(counts.calendars,1);assert.equal(remote.size,1);assert.notEqual((await h.sqlite.prepare('SELECT secret FROM google_links').get()).secret,'refresh-de-teste');
 await deny(h.req(callback(auth),p.email));await h.ok('state',p.email);assert.equal(counts.created,1);
 await h.ok('assign',owner,placement(slot,p,p,'Observação alterada'));assert.equal(counts.updated,1);assert.equal(remote.size,1);
 await h.ok('assign',owner,placement(slot,q,p));assert.equal(counts.deleted,1);assert.equal(remote.size,0);
 await h.ok('assign',owner,placement(slot,p,q));assert.equal(remote.size,1);assert.equal(counts.created,2);
 await h.ok('calendar',p.email,{op:'revoke-google'});assert.equal(counts.revoked,1);await h.ok('assign',owner,placement(slot,null,p));assert.equal(counts.deleted,1);
});
test('Vínculo legado explicitamente autorizado é usado uma única vez, sem reabrir acesso revogado',async()=>{
 const address='legado.teste@cbm.pr.gov.br';
 const h=await scene({env:{CFP_CONFIRMED_ECHO_EMAIL:address,CFP_CONFIRMED_ECHO_PERSON:'id-legado-teste'},seed:async db=>db.prepare('INSERT INTO people(id,platoon,num,name,alias,cpf,rg) VALUES(?,?,?,?,?,?,?)').run('id-legado-teste','Echo','100','Militar de Teste','Teste','partial:id-legado-teste','')});
 const p=await h.ok('state',address);assert.equal(p.own,'id-legado-teste');assert.equal(p.role,'scheduler');
 await h.ok('access',owner,{op:'unlink',id:p.own,version:(await h.reload(p.own)).version});await deny(h.req('state',address));
});
test('Documento importado na coluna RG também sai mascarado quando o CPF está em branco',async()=>{
 const h=await scene(),doc=cpf('012345678'),p=await h.person('Echo','viewer',{cpf:'',rg:doc});
 const slot=target('2026-12-12','Echo');await h.ok('assign',owner,placement(slot,p));
 const pdf=await h.req('pdf?bbm='+slot.bbm+'&days='+slot.day);
 const raw=Buffer.from(await pdf.arrayBuffer()).toString('latin1');assert.equal(pdf.status,200);
 assert.ok(!raw.includes(doc));assert.ok(raw.includes(doc.slice(0,3)+'.XXX.XXX-'+doc.slice(-2)));
});

test('GOST: sobreaviso abaixo do plantão no PDF, excluído das horas e exclusivo do Echo',async()=>{
 const h=await scene(),p=await h.person(),q=await h.person('Alfa','scheduler');
 const standby=slots.find(s=>s.type==='Sobreaviso'&&s.day==='2026-12-01');
 const service=slots.find(s=>s.day==='2027-01-04'&&s.type==='Posto 1');
 await h.ok('assign',owner,placement(standby,p));
 await h.ok('assign',owner,placement(service,p));
 const r=await h.ok('individual',p.email);
 assert.equal(r.totals.GOST.done,0);assert.equal(r.totals.GOST.planned,24);
 const tl=await h.ok('timeline');assert.deepEqual(tl.entries,[{id:p.id,day:service.day,type:'GOST',hours:24}]);
 assert.deepEqual((await h.ok('timeline',q.email)).groups,['Alfa']);await deny(h.req('pdf?bbm=gost',q.email));await deny(h.req('pdf?bbm=gost',p.email));
 const res=await h.req('pdf?bbm=gost&days=2026-12-01,2027-01-04');
 assert.equal(res.status,200);
 const pdf=Buffer.from(await res.arrayBuffer());
 const txt=execFileSync('pdftotext',['-layout','-','-'],{input:pdf}).toString();
 const pages=txt.split('\f');
 assert.match(pages[0],/GOST - CFP - DEZEMBRO 2026/);assert.match(pages[1],/GOST - CFP - JANEIRO 2027/);
 for(const page of pages.slice(0,2)){
  assert.equal((page.match(/24h/g)||[]).length,4);
  assert.ok(page.lastIndexOf('24h')<page.indexOf('Sobreaviso'));assert.doesNotMatch(page,/Posto [1-4]/i);
 }
 assert.match(pages[0],/Sobreaviso.*Pessoa de Teste/);assert.match(pages[1],/24h.*Pessoa de Teste/);
});
test('Rodízio do interior no Operacional e corte da linha do tempo em dias consecutivos',async()=>{
 const h=await scene(),p=await h.person();
 for(const unit of ['Rio Negro','Lapa']){
  const list=slots.filter(s=>s.unit===unit);assert.equal(list.length,30);
  assert.ok(list.every(s=>s.board==='Operacional'&&s.bbm===6&&teams.includes(s.team)));
 }
 const context={};vm.createContext(context);vm.runInContext(readFileSync('src/panels.js','utf8').replace(/el\('signout'\)\.onclick=signOutEverywhere;\s*refresh\(\)\.catch\(signInScreen\);?/g,''),context);
 const entries=['2026-12-13','2026-12-15'].map(day=>({id:p.id,type:'AA',day,hours:24}));
 assert.equal(context.timelineHours(entries,'2026-12-14','2026-12-14').get(p.id).AA.done,24);
 const last=context.timelineHours(entries,'2026-12-16','2026-12-14').get(p.id).AA;
 assert.equal(last.done,24);assert.equal(last.planned,24);
});

test('Somente a barra de auditoria GOST usa o corte inclusivo de 19/12/2026',async()=>{
 const h=await scene(),p=await h.person('Echo');
 for(const day of ['2026-12-18','2026-12-19','2026-12-20']){
  const slot=slots.find(s=>s.day===day&&s.board==='GOST'&&s.type==='Posto 1');
  await h.ok('assign',owner,placement(slot,p));
 }
 for(const [day,type] of [['2026-12-12','ABTR'],['2026-12-13','AA']]){
  await h.ok('assign',owner,placement(target(day,'Echo',type),p));
 }
 await h.ok('hours',owner,{day:'2026-11-28',type:'ABTR',person:p.id});
 const {entries}=await h.ok('timeline');
 const dates=type=>entries.filter(e=>e.type===type).map(e=>[e.day,e.hours]).sort();
 assert.deepEqual(dates('GOST'),[['2026-12-19',24],['2026-12-20',24]]);
 assert.deepEqual(dates('ABTR'),[['2026-11-28',24],['2026-12-12',24]]);
 assert.deepEqual(dates('AA'),[['2026-12-13',24]]);
 assert.equal((await h.ok('individual',p.email)).events.filter(e=>e.kind==='GOST').length,3);
});

test('ABMPR, Coordenação, escopo de auditoria, PDF e abas de Excel',async()=>{
 const h=await scene(),sc=await h.person('Alfa','scheduler'),coord=await h.person('Coordenação'),p=await h.person('Alfa'),standby=await h.person('Alfa');
 const day='2026-12-01',posts=slots.filter(s=>s.board==='ABMPR'&&s.team==='Alfa'&&s.day===day);
 assert.equal(posts.length,5);
 await h.ok('assign',sc.email,placement(posts[0],p));
 await h.ok('assign',sc.email,placement(posts[4],standby));
 const state=await h.ok('state',coord.email);assert.equal(state.role,'auditor');
 await deny(h.req('assign',coord.email,placement(posts[1],p)));
 const tl=await h.ok('timeline',sc.email);assert.deepEqual(tl.groups,['Alfa']);assert.ok(tl.people.every(v=>v.platoon==='Alfa'));
 assert.deepEqual(tl.entries,[{id:p.id,day,type:'ABMPR',hours:24}]);
 const e=(await h.ok('individual',p.email)).events[0];assert.equal(e.start,'2026-12-01T10:15:00.000Z');assert.equal(e.end,'2026-12-02T10:15:00.000Z');
 const pdf=await h.req('pdf?bbm=abmpr&days='+day,sc.email);
 assert.equal(pdf.status,200);assert.match(pdf.headers.get('content-disposition'),/^inline/);
 const txt=execFileSync('pdftotext',['-layout','-','-'],{input:Buffer.from(await pdf.arrayBuffer())}).toString();
 assert.match(txt,/NA ABMPR/);assert.match(txt,/Pelotão Alfa/);assert.match(txt,/Sobreaviso/);assert.doesNotMatch(txt,/Posto|Bravo/);
 for(const [who,expected] of [[sc.email,['Alfa']],[coord.email,teams],[owner,teams]]){
  const res=await h.req('sheet.xlsx?from='+day+'&to=2026-12-02&team=Echo',who);assert.equal(res.status,200);
  const x=JSON.parse(execFileSync('python',['-c',`import sys,io,json,openpyxl
w=openpyxl.load_workbook(io.BytesIO(sys.stdin.buffer.read()))
s=w['Alfa']
print(json.dumps([w.sheetnames,str(s.merged_cells),s['B3'].value,[r[1] for r in list(s.values)[3:]]]))`],{input:Buffer.from(await res.arrayBuffer())}));
  assert.deepEqual(x[0],expected);assert.equal(x[1],'A1:C2');assert.equal(x[2],'01/12/2026');assert.ok(x[3].includes('SV')&&x[3].includes('SOB'));
 }
 const cob=slots.find(s=>s.board==='COBOM');await h.ok('team',owner,{key:cob.key,team:'Alfa'});
 assert.equal((await h.ok('state',sc.email)).slots.find(s=>s.key===cob.key).team,'Alfa');
});

test('Cabeçalho BBM por data e carga vigente na célula PLANTÃO',async()=>{
 const h=await scene();
 await h.ok('duration',owner,{day:'2026-12-13',hours:12});
 const res=await h.req('pdf?bbm=1');
 const txt=execFileSync('pdftotext',['-layout','-','-'],{input:Buffer.from(await res.arrayBuffer())}).toString();
 const pages=txt.split('\f').filter(p=>p.trim());
 for(const page of pages){
  const m=page.match(/Data: (\d{2}) (dez|jan)\. (26|27) \([^)]+\) - (\d\d:\d\d às \d\d:\d\d)/);
  assert.ok(m);const d=Number(m[1]);
  const night=m[2]==='dez'&&[10,11,14,15,16,17,18].includes(d),longNight=night&&[11,18].includes(d),shortDay=m[2]==='dez'&&d===13;
  assert.equal(m[4],night?(longNight?'19:00 às 08:00':'19:00 às 05:00'):(shortDay?'08:00 às 20:00':'08:00 às 08:00'));
  assert.ok(page.includes((night?(longNight?13:10):(shortDay?12:24))+'H'));
 }
 assert.ok(txt.includes('Data: 14 dez. 26 (segunda-feira) - 19:00 às 05:00'));
});
