const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers});
function reject(message,status=400,code){throw Object.assign(new Error(message),{status,code});}
const denied=()=>reject('Você não tem permissão para esta operação.',403,'forbidden');
const stmt=(db,sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
const all=async(db,sql,...args)=>(await stmt(db,sql,...args).all()).results;
const one=(db,sql,...args)=>stmt(db,sql,...args).first();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const editor=a=>a.role==='admin'||a.role==='scheduler';
const overview=a=>a.role==='admin'||a.role==='auditor';
const editTeam=(a,t)=>a.role==='admin'||(a.role==='scheduler'&&a.scopes.includes(t));
const echoDesk=a=>overview(a)||(a.role==='scheduler'&&a.team==='Echo'&&a.scopes.includes('Echo'));
const editSlot=(a,s)=>editor(a)&&(s.board!=='GOST'||echoDesk(a))&&(a.role==='admin'||editTeam(a,s.team)||(!s.team&&s.unit==='Piên'));
// Only the owner-approved legacy registration can receive this one-time transition.
async function restoreConfirmedLink(db,email,personId){
 if(!personId)return;
 const candidate=await one(db,"SELECT id FROM people WHERE id=? AND email IS NULL AND version=0 AND active=1 AND access_enabled=1 AND platoon='Echo'",personId);
 if(!candidate)return;
 const eligible="NOT EXISTS(SELECT 1 FROM legacy_binding WHERE email=?) AND NOT EXISTS(SELECT 1 FROM people WHERE email=?) AND NOT EXISTS(SELECT 1 FROM access_requests WHERE email=? AND status='denied')";
 const guardActor={role:'admin',email:'Migração de vínculo confirmado pelo administrador',id:null,team:''};
 await mutate(db,guardActor,[stmt(db,"UPDATE people SET email=?,version=version+1 WHERE id=? AND email IS NULL AND version=0 AND active=1 AND access_enabled=1 AND platoon='Echo' AND "+eligible,email,personId,email,email,email),stmt(db,"INSERT INTO legacy_binding(email,person,team) SELECT email,id,'Echo' FROM people WHERE id=? AND email=? AND active=1 AND access_enabled=1 AND platoon='Echo' ON CONFLICT DO NOTHING",personId,email)],{},'Vínculo nominal confirmado na transição da versão 5.');
}
async function identify(req,db,owner,confirmedEchoId,confirmedEmail){
 const uid=clean(req.headers.get('oai-authenticated-user-id'));
 const email=clean(req.headers.get('oai-authenticated-user-email')).toLowerCase();
 if(!uid||!email)reject('Entre com a sua conta para consultar a escala.',401,'signin');
 const admin=await owner(email);
 if(!admin&&!official(email))reject('Entre com seu e-mail funcional @cbm.pr.gov.br. Conta usada: '+email+'. Se você é o administrador, confira se este e-mail é igual ao da variável CFP_OWNER_EMAIL na Vercel e faça um novo deploy.',403,'domain');
 let p=await one(db,'SELECT * FROM effective_profiles WHERE lower(email)=lower(?)',email);
 if(!p&&confirmedEchoId&&email===confirmedEmail){
  await restoreConfirmedLink(db,email,confirmedEchoId);p=await one(db,'SELECT * FROM effective_profiles WHERE lower(email)=lower(?)',email);
 }
 if(admin)return {uid,email,role:'admin',team:p?.platoon||'',id:p?.active&&p.access_enabled?p.id:null,scopes:TEAMS};
 const blocked=()=>reject('Seu cadastro ainda não foi liberado para este e-mail. Procure o administrador.',403,'unlinked');
 if(!p||!p.active||!p.access_enabled)blocked();
 let link=await one(db,'SELECT uid,email FROM identity_links WHERE person=?',p.id);
 if(!link){
  await stmt(db,'INSERT INTO identity_links(person,uid,email) SELECT id,?,email FROM people WHERE id=? AND email=? AND active=1 AND access_enabled=1 ON CONFLICT DO NOTHING',uid,p.id,email).run();
  link=await one(db,'SELECT uid,email FROM identity_links WHERE person=?',p.id);
 }
 if(link?.uid!==uid||link.email!==email)blocked();
 return {uid,email,role:p.platoon==='Coordenação'?'auditor':p.profile,team:p.platoon,id:p.id,scopes:JSON.parse(p.teams).filter(t=>TEAMS.includes(t))};
}
// D1 executes each batch as one transaction. The write context is inserted and removed in that same batch.
function setContext(db,a,s={},reason=''){
 const values=[s.key??null,s.baseTeam??s.team??null,s.board??null,s.unit??null,s.day??null,clean(reason).slice(0,350)];
 if(a.role==='admin')return stmt(db,"INSERT INTO change_context VALUES(1,?,'admin',?,?,?, ?,?,?,?,?,?)",a.email,a.id,a.team,JSON.stringify(TEAMS),...values);
 return stmt(db,'INSERT INTO change_context SELECT 1,?,CASE WHEN p.platoon=\'Coordenação\' THEN \'auditor\' ELSE p.profile END,p.id,p.platoon,p.teams,?,?,?,?,?,? FROM effective_profiles p JOIN identity_links l ON l.person=p.id WHERE p.id=? AND l.uid=? AND l.email=p.email AND p.email=? AND p.active=1 AND p.access_enabled=1',a.email,...values,a.id,a.uid,a.email);
}
const expect=(db,condition,...args)=>stmt(db,'INSERT INTO write_checks(ok) SELECT CASE WHEN ('+condition+') THEN 1 ELSE 0 END',...args);
async function mutate(db,a,ops,s={},reason=''){
 return db.batch([setContext(db,a,s,reason),expect(db,'EXISTS(SELECT 1 FROM change_context WHERE role=?)',a.role),...ops,stmt(db,'DELETE FROM write_checks'),stmt(db,'DELETE FROM change_context')]);
}
function dbError(err){
 if(err.status)return json({error:err.message,code:err.code},err.status);
 const m=String(err.message);
 if(/relation "?[\w.]*"? does not exist|schema "escala" does not exist|42P01/.test(m+(err.code||'')))return json({error:'O banco ainda não foi preparado: rode a migração supabase/migrations/20261214000000_escala_v13.sql no SQL Editor do Supabase.',code:'setup'},503);
 if(/password authentication|ECONNREFUSED|ENOTFOUND|CONNECT_TIMEOUT|Tenant or user not found/i.test(m+(err.code||'')))return json({error:'Não foi possível conectar ao banco. Confira a DATABASE_URL (pooler do Supabase) e a senha.',code:'setup'},503);
 if(/SCOPE_DENIED|USE_INACTIVATION|IMMUTABLE_HISTORY/.test(m))return json({error:'Operação fora da sua permissão.'},403);
 if(/INCOMPATIBLE_TEAM/.test(m))return json({error:'Há um militar de outro pelotão nesta vaga. Ajuste a escalação antes de mudar o pelotão.'},409);
 if(/UNIQUE|CHECK|constraint|write_checks|duplicate key|violates/i.test(m))return json({error:'Dados duplicados, inválidos ou alterados por outro usuário. Atualize a página e revise antes de salvar.'},409);
 console.error('Escala CFP: falha ao processar operação',err.name,err.code||'',m.slice(0,300));
 return json({error:'Falha ao processar a solicitação. Tente novamente.'},500);
}
async function rosterData(db){
 const overrides=new Map((await all(db,'SELECT slot,team FROM slot_teams')).map(x=>[x.slot,x.team]));
 const roster=slots.map(s=>({...s,baseTeam:s.team,team:overrides.get(s.key)??s.team}));
 const durations={...fixedHours,...Object.fromEntries((await all(db,'SELECT day,hours FROM duration')).map(x=>[x.day,x.hours]))};
 return {roster,durations};
}
const actualCPF=p=>p.masked_cpf||(/^\d{11}$/.test(p.cpf)?p.cpf:'');
const actualNum=p=>clean(p.num).startsWith('empty:')?'':clean(p.num);
function record(p){
 return {id:p.id,platoon:p.platoon,num:actualNum(p),name:p.name,alias:p.alias,cpf:actualCPF(p),rg:p.rg,email:p.email||'',
  active:!!p.active,accessEnabled:!!p.access_enabled,role:p.platoon==='Coordenação'?'auditor':p.profile,scopes:JSON.parse(p.teams||'[]'),linked:!!p.linked,version:p.version};
}
const directorySQL='SELECT p.*,e.profile,e.teams,EXISTS(SELECT 1 FROM identity_links l WHERE l.person=p.id) AS linked FROM people p JOIN effective_profiles e ON e.id=p.id';
async function directory(db){return (await all(db,directorySQL+' ORDER BY p.platoon,CASE WHEN p.num ~ \'^[0-9]+$\' THEN p.num::numeric ELSE 0 END,p.name')).map(record);}
function summaryPerson(p,a){
 return {id:p.id,platoon:p.platoon,num:p.num,name:p.name,alias:p.alias,active:p.active,missing:missingFields(p),version:p.version,
  ...(a.role==='admin'?{email:p.email,role:p.role,scopes:p.scopes,linked:p.linked,accessEnabled:p.accessEnabled}:{})};
}
function visiblePerson(a,p){return overview(a)||a.id===p.id||editTeam(a,p.platoon);}
function validText(v){return typeof v==='string'&&v.length<=350;}
