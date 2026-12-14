function slotTime(s,durations){
 let minute='00',start=8,hours=24,kind=s.type;
 if(s.board==='COBOM'){start=Number(s.unit.split('h')[0]);hours=6;kind='COBOM';}
 else if(s.board==='GOST')kind='GOST';
 else if(s.board==='ABMPR'){kind='ABMPR';start=7;minute='15';}
 else {hours=Number(durations[s.day]||fixedHours[s.day]);start=nightShifts[Number(s.day.slice(-2))]&&s.day.startsWith('2026-12-')?19:8;}
 const startAt=new Date(s.day+'T'+String(start).padStart(2,'0') + ':'+minute+':00-03:00');
 const endAt=new Date(startAt.getTime()+hours*3600000);
 const clock=d=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
 const period=clock(startAt)+' às '+clock(endAt);
 return {kind,hours,period,start:startAt.toISOString(),end:endAt.toISOString(),time:period+(localDay(endAt)!==s.day?' do dia seguinte':'')};
}
function eventFor(s,a,durations){
 const t=slotTime(s,durations),unit=s.board==='COBOM'?'COBOM':s.board==='GOST'?'GOST':s.unit;
 return {key:s.key,day:s.day,board:s.board,bbm:s.bbm||null,unit,local:unit,vehicle:['AA','ABTR'].includes(s.type)?s.type:'',type:s.type,team:s.team,note:a?.note||'',...t};
}
const slotIndex=new Map(slots.map(s=>[s.key,s]));
function forPlatoon(s,p){return s.board!=='GOST'||p.platoon==='Echo';}
function hoursTotals(events,today){
 const totals={};
 for(const k of ['AA','ABTR','COBOM','GOST','ABMPR','Outros'])totals[k]={done:0,planned:0};
 for(const e of events){if(e.cancelled||e.day<START_DAY||(['GOST','ABMPR'].includes(e.board)&&e.type==='Sobreaviso'))continue;
  const section=totals[e.kind]||totals.Outros;section[e.historical||e.day<=today?'done':'planned']+=e.hours;}
 for(const [k,goal] of Object.entries(TARGETS)){
  const item=totals[k];Object.assign(item,{goal,left:Math.max(0,goal-item.done),percent:item.done*100/goal,status:item.done===goal?'Na meta':item.done>goal?'Acima da meta':'Abaixo da meta'});
 }
 return totals;
}
async function personalData(db,p,base,today=localDay()){
 const {roster,durations}=base,byKey=new Map(roster.map(s=>[s.key,s]));
 const assigned=await all(db,'SELECT * FROM assignments WHERE person=? AND cancelled=0',p.id);
 const log=await all(db,'SELECT id,at,kind,slot,day,board,old_person,new_person,reason,fields,detail FROM changes WHERE old_person=? OR new_person=? ORDER BY id DESC',p.id,p.id);
 const slotLog=log.filter(x=>x.slot&&(x.board!=='GOST'||p.platoon==='Echo'));
 const history=await all(db,'SELECT * FROM hours_history WHERE person=? AND active=1 ORDER BY day',p.id);
 const dayEdits=new Map();
 for(const row of await all(db,"SELECT day,MAX(id) AS id,MAX(at) AS at FROM changes WHERE kind='carga horária' GROUP BY day"))dayEdits.set(row.day,row);
 const live=new Set(),events=[];
 function personalEvent(s,a,cancelled=false){
  const entries=slotLog.filter(x=>x.slot===s.key),last=entries[0];
  const timing=['AA','ABTR'].includes(s.type)?dayEdits.get(s.day):null;
  const latest=timing&&(!last||timing.id>last.id)?timing:last;
  return {...eventFor(s,a,durations),cancelled,sequence:latest?.id||0,updated:latest?.at||'2026-11-28T00:00:00Z',
   incarnation:entries.find(x=>x.new_person===p.id&&x.old_person!==p.id)?.id||0,
   change:cancelled?'Escala cancelada ou substituída':last?.kind==='substituição'?'Incluído por substituição':last?.kind==='alteração'||timing?'Escala alterada':''};
 }
 for(const a of assigned){const s=byKey.get(a.slot);if(!s||!forPlatoon(s,p))continue;live.add(s.key);events.push(personalEvent(s,a));}
 const removed=[];
 for(const row of slotLog){
  if(live.has(row.slot))continue;live.add(row.slot);
  if(row.old_person===p.id&&row.new_person!==p.id){const s=byKey.get(row.slot);if(s)removed.push(personalEvent(s,null,true));}
 }
 for(const h of history)events.push({key:h.id,day:h.day,board:'Histórico',kind:h.type,type:h.type,vehicle:h.type,bbm:null,unit:'',local:'',time:'',hours:HISTORIC_DAYS[h.day],historical:true});
 events.sort((x,y)=>x.day.localeCompare(y.day)||(x.start||'').localeCompare(y.start||''));
 const changes=log.filter(x=>x.board&&(x.board!=='GOST'||p.platoon==='Echo')).map(x=>({
  id:x.id,at:x.at,day:x.day,kind:x.kind,unit:byKey.get(x.slot)?.unit||'',reason:x.reason,detail:x.detail||'',
  impact:x.old_person===p.id&&x.new_person!==p.id?'Retirado da vaga':x.new_person===p.id&&x.old_person!==p.id?'Incluído na vaga':'Atualizado'
 }));
 const totals=hoursTotals(events,today);if(p.platoon!=='Echo')delete totals.GOST;
 return {person:{id:p.id,name:p.name,alias:p.alias,num:actualNum(p),platoon:p.platoon},events,removed,changes,totals,today};
}
function reportFilters(search,today){
 const from=search.get('from')||START_DAY,to=search.get('to')||today;
 if(!isoDay(from)||!isoDay(to)||from<START_DAY||from>to)reject('Confira o período a partir de 28/11/2026.');
 const team=search.get('team')||'',person=search.get('person')||'',bbm=search.get('bbm')||'';
 const types=search.has('types')?search.get('types').split(',').filter(Boolean):['AA','ABTR'];
 if((team&&!TEAMS.includes(team))||(bbm&&!['1','6','7'].includes(bbm))||types.some(k=>!TARGETS[k]))reject('Filtros inválidos.');
 return {from,to,team,person,bbm,types};
}
async function auditReport(db,base,filters,today){
 const people=await all(db,'SELECT id,platoon,num,name,alias FROM people WHERE active=1 ORDER BY platoon,num');
 const selected=people.filter(p=>TEAMS.includes(p.platoon)&&(!filters.team||p.platoon===filters.team)&&(!filters.person||p.id===filters.person));
 const stats=new Map(selected.map(p=>[p.id,{id:p.id,name:p.name,alias:p.alias,num:actualNum(p),platoon:p.platoon,AA:{done:0,planned:0},ABTR:{done:0,planned:0}}]));
 function count(pid,day,type,hours,bbm,history=false){
  const p=stats.get(pid);if(!p||!filters.types.includes(type)||day<filters.from||day>filters.to||(filters.bbm&&String(bbm)!==filters.bbm))return;
  p[type][history||day<=today?'done':'planned']+=hours;
 }
 for(const a of await all(db,'SELECT slot,person FROM assignments WHERE cancelled=0 AND day BETWEEN ? AND ?',filters.from,filters.to)){
  const s=slotIndex.get(a.slot);if(s&&TARGETS[s.type])count(a.person,s.day,s.type,base.durations[s.day],s.bbm);
 }
 for(const h of await all(db,'SELECT person,day,type FROM hours_history WHERE active=1 AND day BETWEEN ? AND ?',filters.from,filters.to))count(h.person,h.day,h.type,HISTORIC_DAYS[h.day],null,true);
 const individuals=[...stats.values()];
 const build=(team,rows)=>{
  const group={team,count:rows.length};
  for(const k of filters.types){
   const sum=rows.reduce((v,p)=>v+p[k].done,0),goal=rows.length*TARGETS[k];
   group[k]={done:sum,planned:rows.reduce((v,p)=>v+p[k].planned,0),goal,percent:goal?100*sum/goal:0,
    left:Math.max(0,goal-sum),individualLeft:rows.reduce((n,p)=>n+Math.max(0,TARGETS[k]-p[k].done),0),average:rows.length?sum/rows.length:0,
    below:rows.filter(p=>p[k].done<TARGETS[k]).length,at:rows.filter(p=>p[k].done===TARGETS[k]).length,above:rows.filter(p=>p[k].done>TARGETS[k]).length};
  }
  return group;
 };
 return {filters,groups:TEAMS.filter(t=>!filters.team||filters.team===t).map(t=>build(t,individuals.filter(p=>p.platoon===t))),total:build('Total geral',individuals),individuals};
}

function reportTeams(a){
 if(overview(a))return TEAMS;
 if(a.role==='scheduler'&&TEAMS.includes(a.team))return [a.team];
 denied();
}
async function auditTimeline(db,base,groups){
 const people=await all(db,'SELECT id,platoon,num,name,alias FROM people WHERE active=1 ORDER BY platoon,num');
 const members=people.filter(p=>groups.includes(p.platoon));
 const byId=new Map(members.map(p=>[p.id,p]));
 const entries=[];
 for(const row of await all(db,'SELECT slot,person FROM assignments WHERE cancelled=0')){
  const s=slotIndex.get(row.slot),p=byId.get(row.person);
  if(!s||!p||s.day<START_DAY)continue;
  if(s.board==='GOST'){
   if(s.day>='2026-12-19'&&p.platoon==='Echo'&&s.type!=='Sobreaviso')entries.push({id:p.id,day:s.day,type:'GOST',hours:24});
  }else if(s.board==='ABMPR'&&s.type!=='Sobreaviso'&&p.platoon!=='Echo'){
   entries.push({id:p.id,day:s.day,type:'ABMPR',hours:24});
  }else if(TARGETS[s.type])entries.push({id:p.id,day:s.day,type:s.type,hours:base.durations[s.day]});
 }
 for(const h of await all(db,'SELECT person,day,type FROM hours_history WHERE active=1')){
  if(byId.has(h.person)&&HISTORIC_DAYS[h.day]&&TARGETS[h.type])entries.push({id:h.person,day:h.day,type:h.type,hours:HISTORIC_DAYS[h.day]});
 }
 return {groups,people:members.map(p=>({...p,num:actualNum(p)})),entries,lastDay:slots.reduce((last,s)=>s.day>last?s.day:last,START_DAY)};
}
