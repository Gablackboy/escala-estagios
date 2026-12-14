function visibleRoster(a,s){
 if(s.board==='GOST'&&!echoDesk(a))return false;
 return overview(a)||editSlot(a,s);
}
async function stateData(db,a,base,today,env){
 const own=a.role==='viewer'?await one(db,directorySQL+' WHERE p.id=?',a.id):null;
 const dir=a.role==='viewer'?(own?[record(own)]:[]):await directory(db),people=dir.filter(p=>visiblePerson(a,p)).map(p=>summaryPerson(p,a));
 const roster=base.roster.filter(s=>visibleRoster(a,s));
 const visible=new Set(roster.map(s=>s.key)),names=new Map(dir.map(p=>[p.id,p]));
 const assignments=visible.size?await all(db,'SELECT slot,person,note,version FROM assignments WHERE cancelled=0'):[];
 const assigned=assignments.filter(r=>visible.has(r.slot)).map(r=>{
  const p=names.get(r.person);
  if(!p||!visiblePerson(a,p))return {slot:r.slot,occupied:true};
  return {slot:r.slot,id:p.id,alias:p.alias||p.name,platoon:p.platoon,note:r.note,version:r.version};
 });
 const pending=a.role==='admin'?await all(db,"SELECT email,platoon FROM access WHERE NOT EXISTS(SELECT 1 FROM legacy_binding l WHERE lower(l.email)=lower(access.email)) ORDER BY platoon"):[];
 return {role:a.role,isAdmin:a.role==='admin',own:a.id,ownTeam:a.team,scopes:a.scopes,today,people,
  platoons:TEAMS,slots:roster.map(({baseTeam,...s})=>s),assigned,days:days.filter(d=>roster.some(s=>s.day===d&&s.board!=='GOST')),durations:base.durations,legacy:pending,
  googleEnabled:googleReady(env),histDays:HISTORIC_DAYS};
}
async function pdfResponse(db,a,base,params){
 if(a.role==='viewer')denied();
 const raw=params.get('bbm'),dutyBoard=['gost','abmpr'].includes(raw)?raw.toUpperCase():null,bbm=dutyBoard?raw:raw==='cobom'?0:Number(raw);
 if(!['1','6','7','cobom','gost','abmpr'].includes(raw))reject('Selecione o batalhão ou COBOM.');
 if(bbm==='gost'&&!echoDesk(a))denied();
 const roster=base.roster.filter(s=>(dutyBoard?s.board===dutyBoard:s.bbm===bbm)&&visibleRoster(a,s));
 const available=dutyBoard?[...new Set(roster.map(s=>s.day))].sort():days;
 let chosen=available;
 if(params.has('days')){chosen=[...new Set(params.get('days').split(','))].sort();if(chosen.some(d=>!available.includes(d)))reject('Datas inválidas.');}
 if(params.has('from')||params.has('to')){
  const from=params.get('from'),to=params.get('to');if(!isoDay(from)||!isoDay(to)||from>to)reject('Período inválido.');
  chosen=chosen.filter(d=>d>=from&&d<=to);
 }
 chosen=chosen.filter(d=>roster.some(s=>s.day===d));if(!chosen.length)reject('Sem vagas autorizadas nesse período.');
 const rows=await all(db,'SELECT a.slot,p.platoon,p.name,p.alias,p.cpf,p.masked_cpf,p.rg FROM assignments a JOIN people p ON p.id=a.person WHERE a.cancelled=0');
 const map=new Map(rows.filter(p=>overview(a)||editTeam(a,p.platoon)).map(p=>[p.slot,{...p,cpf:actualCPF(p),rg:a.role==='auditor'?'':p.rg}]));
 return new Response(generatePDF(bbm,chosen,map,base.durations,roster),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'inline; filename="Escala-'+(dutyBoard?dutyBoard:bbm?bbm+'BBM':'COBOM')+'-'+chosen[0]+'-a-'+chosen.at(-1)+'.pdf"'}});
}
async function assignSlot(db,a,b,base){
 const s=base.roster.find(x=>x.key===b.key);if(!s||!editSlot(a,s))denied();
 const old=await one(db,'SELECT a.*,p.platoon FROM assignments a JOIN people p ON p.id=a.person WHERE slot=?',s.key);
 const active=old&&!old.cancelled?old:null;
 if(active&&(!editTeam(a,active.platoon)||(s.unit==='Piên'&&!s.team&&!overview(a)&&a.team!==active.platoon)))denied();
 if(clean(b.old)!==(active?.person||'')||(b.version!==undefined&&active&&Number(b.version)!==active.version))reject('Esta vaga foi alterada. Atualize a escala.',409);
 const id=clean(b.person),note=clean(b.note===undefined?active?.note:b.note);if(!validText(note))reject('Observação muito longa.');
 if(!id&&!active)reject('A vaga já está em branco.',409);
 if(id){const p=await one(db,'SELECT active,platoon FROM people WHERE id=?',id);if(!p?.active||!TEAMS.includes(p.platoon)||(!s.team&&s.unit==='Piên'&&!overview(a)&&a.team!==p.platoon)||!editTeam(a,p.platoon)||(s.team&&s.team!==p.platoon))reject('Militar indisponível para esta vaga.',403);}
 const guard=old?expect(db,'EXISTS(SELECT 1 FROM assignments WHERE slot=? AND version=? AND person=? AND cancelled=?)',s.key,old.version,old.person,old.cancelled):expect(db,'NOT EXISTS(SELECT 1 FROM assignments WHERE slot=?)',s.key);
 const currentTeam=expect(db,'COALESCE((SELECT team FROM slot_teams WHERE slot=?),?)=?',s.key,s.baseTeam,s.team);
 const write=old?stmt(db,'UPDATE assignments SET person=?,cancelled=?,note=?,version=version+1 WHERE slot=?',id||old.person,Number(!id),note,s.key):
  stmt(db,'INSERT INTO assignments(slot,person,day,note) VALUES(?,?,?,?)',s.key,id,s.day,note);
 await mutate(db,a,[guard,currentTeam,write],s,b.reason);return {ok:true};
}
async function designate(db,a,b,base){
 if(a.role!=='admin')denied();
 const s=base.roster.find(x=>x.key===b.key);if(!s||(!s.bbm&&s.board!=='COBOM')||(b.team!==''&&!TEAMS.includes(b.team)))reject('Vaga ou pelotão inválido.');
 const targets=b.unit?base.roster.filter(x=>x.day===s.day&&x.bbm===s.bbm&&x.unit===s.unit):[s],ops=[];
 for(const t of targets){
  ops.push(expect(db,'COALESCE((SELECT team FROM slot_teams WHERE slot=?),?)=?',t.key,t.baseTeam,t.team),
   stmt(db,'UPDATE change_context SET slot=?,base_team=? WHERE id=1',t.key,t.baseTeam),
   stmt(db,'INSERT INTO slot_teams(slot,team) VALUES(?,?) ON CONFLICT(slot) DO UPDATE SET team=excluded.team',t.key,b.team));
 }
 await mutate(db,a,ops,s,b.reason);return {ok:true};
}
async function hoursWrite(db,a,b){
 if(!editor(a))denied();
 const p=await one(db,'SELECT id,active,platoon FROM people WHERE id=?',clean(b.person));
 if(!p||(!TEAMS.includes(p.platoon)&&b.op!=='cancel')||!editTeam(a,p.platoon))denied();
 if(!Object.hasOwn(HISTORIC_DAYS,b.day)||!TARGETS[b.type])reject('Data ou tipo inválido.');
 const old=await one(db,'SELECT * FROM hours_history WHERE person=? AND day=? AND type=?',p.id,b.day,b.type);
 const cancel=b.op==='cancel';
 if(cancel&&!old?.active)reject('Registro indisponível.',409);
 if(!cancel&&old?.active)reject('Já existe um lançamento para este militar, data e tipo.',409);
 const guard=expect(db,'COALESCE((SELECT active FROM hours_history WHERE person=? AND day=? AND type=?),-1)=?',p.id,b.day,b.type,old?.active??-1);
 const op=old?stmt(db,'UPDATE hours_history SET active=? WHERE id=?',Number(!cancel),old.id):stmt(db,'INSERT INTO hours_history(id,person,day,type) VALUES(?,?,?,?)',crypto.randomUUID(),p.id,b.day,b.type);
 await mutate(db,a,[guard,op],{},b.reason);return {ok:true};
}
async function getIndividual(db,a,base,pid,today){
 if(!pid||(!overview(a)&&pid!==a.id))denied();
 const p=await one(db,'SELECT id,name,num,alias,platoon,active,email,access_enabled FROM people WHERE id=?',pid);if(!p)reject('Militar não encontrado.',404);
 if(p.platoon==='Coordenação')reject('A Coordenação não possui escala individual.');
 const result=await personalData(db,p,base,today);
 delete result.removed;
 if(pid===a.id){
  result.feed=!!await one(db,'SELECT 1 AS ok FROM calendar_feeds WHERE person=?',pid);
  const link=await one(db,'SELECT synced,version,error FROM google_links WHERE person=?',pid);
  result.google=link?{linked:true,pending:link.synced!==link.version,error:link.error}:null;
 }
 return result;
}
export function createWorker({owner,clock=()=>new Date(),fetcher=fetch}={}){
 return {async fetch(req,env,ctx){
  const url=new URL(req.url),path=url.pathname,db=env.DB;
  try{
   if(path==='/'&&req.method==='GET')return new Response(HTML,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
   if(path.startsWith('/agenda/')&&path!=='/agenda/google/retorno'&&req.method==='GET')return await publicFeed(db,path,url.origin);
   const a=await identify(req,db,owner||(email=>!!env.CFP_OWNER_EMAIL&&email===clean(env.CFP_OWNER_EMAIL).replace(/^["']+|["']+$/g,'').trim().toLowerCase()),env.CFP_CONFIRMED_ECHO_PERSON,clean(env.CFP_CONFIRMED_ECHO_EMAIL).toLowerCase()),today=localDay(clock());
   const kick=()=>{if(googleReady(env)&&ctx?.waitUntil)ctx.waitUntil(syncPending(db,env,fetcher).catch(()=>{}));};
   if(req.method==='GET'){
    if(path==='/agenda/google/retorno'){const res=await finishGoogle(db,a,env,url,fetcher);kick();return res;}
    if(path==='/api/state'){kick();const base=a.role==='viewer'?{roster:[],durations:{}}:await rosterData(db);return json(await stateData(db,a,base,today,env));}
    if(path==='/api/individual')return json(await getIndividual(db,a,await rosterData(db),url.searchParams.get('id')||a.id,today));
    if(path==='/api/form'){
     if(!editor(a))denied();const row=await one(db,directorySQL+' WHERE p.id=?',url.searchParams.get('id')||'');
     if(!row||!editTeam(a,row.platoon))denied();return json(record(row));
    }
    if(path==='/api/sheet.xlsx')return await rosterWorkbook(db,reportTeams(a),url.searchParams);
    if(path==='/api/timeline'){const groups=reportTeams(a);return json(await auditTimeline(db,await rosterData(db),groups));}
    if(path==='/api/report'){if(!overview(a))denied();return json(await auditReport(db,await rosterData(db),reportFilters(url.searchParams,today),today));}
    if(path==='/api/log'){
     if(!overview(a))denied();
     const cursor=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER);if(!Number.isSafeInteger(cursor)||cursor<1)reject('Página inválida.');
     const rows=await all(db,'SELECT c.*,p.name AS old_name,n.name AS new_name FROM changes c LEFT JOIN people p ON p.id=c.old_person LEFT JOIN people n ON n.id=c.new_person WHERE c.id<? ORDER BY c.id DESC LIMIT 101',cursor);
     return json({rows:rows.slice(0,100),next:rows.length>100?rows[99].id:null});
    }
    if(path==='/api/hours'){
     if(!editor(a)&&!overview(a))denied();
     const rows=await all(db,'SELECT h.*,p.platoon,p.name,p.alias,p.num FROM hours_history h JOIN people p ON p.id=h.person WHERE h.active=1 ORDER BY day,num');
     return json({rows:rows.filter(r=>overview(a)||editTeam(a,r.platoon)).map(r=>({...r,num:actualNum(r),hours:HISTORIC_DAYS[r.day]}))});
    }
    if(path==='/api/pdf')return await pdfResponse(db,a,await rosterData(db),url.searchParams);
    if(path==='/api/calendar.ics'){
     if(!a.id)denied();const p=await one(db,'SELECT * FROM people WHERE id=? AND active=1 AND access_enabled=1',a.id);
     if(!p)denied();return await calendarFile(db,p,await rosterData(db),url.origin,false);
    }
    return json({error:'Página não encontrada.'},404);
   }
   if(req.method!=='POST'||req.headers.get('origin')!==url.origin||!(req.headers.get('content-type')||'').startsWith('application/json'))denied();
   const text=await req.text();if(text.length>2200000)reject('Arquivo muito grande.',413);
   let b;try{b=JSON.parse(text);}catch{reject('JSON inválido.');}if(!b||typeof b!=='object')reject('Dados inválidos.');
   let result;
   if(path==='/api/people'||path==='/api/people/preview'||path==='/api/import/preview'||path==='/api/import/commit'){
    result=await registryRequest(db,a,b,path==='/api/people'?'manual':path==='/api/people/preview'?'manual-preview':path.endsWith('preview')?'preview':'commit');
   }else if(path==='/api/person/status')result=await changeStatus(db,a,b);
   else if(path==='/api/access')result=await manageAccess(db,a,b);
   else if(path==='/api/assign')result=await assignSlot(db,a,b,await rosterData(db));
   else if(path==='/api/team')result=await designate(db,a,b,await rosterData(db));
   else if(path==='/api/hours')result=await hoursWrite(db,a,b);
   else if(path==='/api/calendar')result=await calendarAction(db,a,b,url.origin,env,fetcher);
   else if(path==='/api/duration'){
    if(a.role!=='admin')denied();
    if(!days.includes(b.day)||!Number.isInteger(b.hours)||b.hours<1||b.hours>24)reject('Informe uma duração de 1 a 24 horas.');
    await mutate(db,a,[stmt(db,'INSERT INTO duration(day,hours) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET hours=excluded.hours',b.day,b.hours)],{team:String(fixedHours[b.day]),day:b.day},b.reason);result={ok:true};
   }else return json({error:'Operação indisponível.'},404);
   kick();return json(result);
  }catch(err){return dbError(err);}
 }};
}
export default createWorker();
