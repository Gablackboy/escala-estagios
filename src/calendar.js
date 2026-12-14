const randomSecret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const icalText=v=>String(v||'').replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const utcStamp=s=>s.replace(/[-:]/g,'').replace(/\.\d{3}/,'');
function folded(line){
 let count=0,result='';const enc=new TextEncoder();
 for(const c of line){const n=enc.encode(c).length;if(count+n>75){result+='\r\n ';count=1;}result+=c;count+=n;}return result;
}
function eventTitle(e){return e.kind==='ABMPR'?'ABMPR · '+e.type:e.kind==='GOST'?(e.type==='Sobreaviso'?'Sobreaviso GOST':'Plantão GOST · '+e.type):e.kind==='COBOM'?'COBOM · '+(e.type==='SOB'?'Sobreaviso':'Serviço'):'Estágio '+e.kind+' · '+e.unit;}
function eventPlace(e){return [e.bbm?e.bbm+'º BBM':'',e.local].filter(Boolean).join(' · ');}
function eventDescription(e){return [eventTitle(e),eventPlace(e),e.hours+'h · '+e.time,e.change,e.note].filter(Boolean).join('\n');}
async function calendarFile(db,p,base,origin,feed){
 const {events,removed}=await personalData(db,p,base);
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Escala CFP//Agenda individual//PT-BR','CALSCALE:GREGORIAN','X-WR-CALNAME:Escala CFP','X-WR-TIMEZONE:America/Sao_Paulo','REFRESH-INTERVAL;VALUE=DURATION:PT1H'];
 const host=new URL(origin).hostname;
 for(const e of [...events,...(feed?removed:[])].filter(e=>!e.historical)){
  const uid=(await digest(p.id+'|'+e.key))+'@'+host;
  lines.push('BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+utcStamp(e.updated),'LAST-MODIFIED:'+utcStamp(e.updated),'SEQUENCE:'+e.sequence,'DTSTART:'+utcStamp(e.start),'DTEND:'+utcStamp(e.end),'SUMMARY:'+icalText(eventTitle(e)),
   'LOCATION:'+icalText(eventPlace(e)),'DESCRIPTION:'+icalText(eventDescription(e)),'STATUS:'+(e.cancelled?'CANCELLED':'CONFIRMED'),'END:VEVENT');
 }
 lines.push('END:VCALENDAR');return new Response(lines.map(folded).join('\r\n')+'\r\n',{headers:{...headers,'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':(feed?'inline':'attachment')+'; filename="minha-escala.ics"'}});
}
async function publicFeed(db,path,origin){
 const token=path.match(/^\/agenda\/([a-f0-9]{64})\.ics$/)?.[1];
 const p=token&&await one(db,'SELECT p.* FROM calendar_feeds f JOIN people p ON p.id=f.person WHERE token_hash=? AND active=1 AND access_enabled=1 AND email IS NOT NULL',await digest(token));
 if(!p)reject('Assinatura indisponível.',404);
 return calendarFile(db,p,await rosterData(db),origin,true);
}
async function calendarAction(db,actor,body,origin,env,fetcher=fetch){
 const id=body.person||actor.id;if(!id||(id!==actor.id&&actor.role!=='admin'))denied();
 const p=await one(db,'SELECT * FROM people WHERE id=?',id);if(!p)denied();
 const audit=kind=>stmt(db,"INSERT INTO changes(actor,kind,new_person,fields) SELECT actor,?,?,'agenda' FROM change_context",kind,id);
 if(body.op==='revoke-google'){
  if(actor.role!=='admin'&&id!==actor.id)denied();
  const link=await one(db,'SELECT secret FROM google_links WHERE person=?',id);
  await mutate(db,actor,[stmt(db,'DELETE FROM google_states WHERE person=?',id),stmt(db,'DELETE FROM google_links WHERE person=?',id),audit('revogação Google Agenda')]);
  if(link&&googleReady(env))await revokeAtGoogle(env,link.secret,fetcher);
  return {ok:true};
 }
 if(body.op==='revoke'){
  await mutate(db,actor,[stmt(db,'DELETE FROM calendar_feeds WHERE person=?',id),audit('revogação da assinatura')]);return {ok:true};
 }
 if(id!==actor.id||!p.active||!p.access_enabled||!p.email)denied();
 if(body.op==='google')return beginGoogle(db,actor,env,origin);
 if(body.op!=='issue')reject('Operação de agenda inválida.');
 const token=randomSecret(),hash=await digest(token);
 const statement=body.rotate===true?'INSERT INTO calendar_feeds VALUES(?,?) ON CONFLICT(person) DO UPDATE SET token_hash=excluded.token_hash':'INSERT INTO calendar_feeds VALUES(?,?)';
 await mutate(db,actor,[stmt(db,statement,id,hash),audit('emissão da assinatura')]);
 return {url:origin+'/agenda/'+token+'.ics'};
}
