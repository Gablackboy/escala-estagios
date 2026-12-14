let selectedPerson='',adminId='',reportSelection=null;
const selfLink=()=>'<a class="action" href="/api/calendar.ics" download="minha-escala.ics">Baixar arquivo .ics</a>';
function individualOptions(list,id){return list.map(p=>opt(p.id,personLabel(p),p.id===id)).join('');}
function eventRow(e){return '<article class="item"><strong>'+dateLabel(e.day)+' · '+esc(e.historical?e.kind+' · histórico':e.kind==='ABMPR'?'ABMPR · '+e.type:e.kind==='GOST'?(e.type==='Sobreaviso'?'Sobreaviso GOST':'Plantão GOST · '+e.type):e.kind==='COBOM'?'COBOM · '+(e.type==='SOB'?'Sobreaviso':'Serviço'):e.kind)+'</strong><div>'+esc([e.time,e.bbm?e.bbm+'º BBM':'',e.unit,e.hours+'h'].filter(Boolean).join(' · '))+'</div>'+(e.change||e.note?'<small>'+esc([e.change,e.note].filter(Boolean).join(' · '))+'</small>':'')+'</article>';}
async function personalUI(token){
 const list=state.people.filter(p=>p.platoon!=='Coordenação'),canPick=isGeneral(),id=canPick?(list.find(p=>p.id===(selectedPerson||state.own))?.id||list[0]?.id):state.own;
 body().innerHTML=(canPick?'<label>Consultar militar<select id="choose-person">'+individualOptions(list,id)+'</select></label>':'')+'<div id="personal-content"></div>';
 if(canPick)el('choose-person').onchange=e=>{selectedPerson=e.target.value;render();};
 if(!id){el('personal-content').textContent='Nenhum militar disponível para consulta.';return;}
 const r=await api('individual?id='+encodeURIComponent(id));if(token!==epochs)return;
 const current=r.events.filter(e=>!e.historical&&new Date(e.end).getTime()>Date.now());
 const next=current[0],past=r.events.filter(e=>e.historical||e.day<=r.today).slice().reverse(),future=r.events.filter(e=>e.day>r.today);
 el('personal-content').innerHTML='<section class="highlight"><h2>Próximo serviço</h2>'+(next?eventRow(next):'<p>Nenhum serviço programado.</p>')+'</section><div class="metric-grid">'+['AA','ABTR'].map(k=>{const m=r.totals[k];return '<section><h2>'+k+'</h2><strong class="metric">'+fmt(m.done)+'h</strong> de '+m.goal+'h<progress value="'+Math.min(100,m.percent)+'" max="100"></progress><p>'+fmt(m.left)+'h restantes · '+fmt(m.planned)+'h previstas</p><small>'+fmt(m.percent)+'% · '+m.status+'</small></section>';}).join('')+'</div>'+
 (r.person.id===state.own?'<button id="open-calendar">Adicionar minha escala à agenda</button>':'')+
 '<section><h2>Serviços futuros</h2>'+(future.map(eventRow).join('')||'<p>Nenhum serviço futuro.</p>')+'</section><section><h2>Serviços realizados</h2>'+(past.map(eventRow).join('')||'<p>Nenhum serviço registrado desde 28/11/2026.</p>')+'</section>';
 if(el('open-calendar'))el('open-calendar').onclick=()=>calendarDialog(r);
}
function calendarDialog(r){
 modal('Adicionar minha escala à agenda','<section><h3>Assinatura por link para iPhone</h3><p>O aplicativo consulta as mudanças periodicamente. O link dá acesso à sua escala a quem o possuir.</p><button id="feed-link">'+(r.feed?'Gerar novo link de assinatura':'Assinar minha agenda')+'</button> '+(r.feed?'<button id="drop-feed" class="quiet">Revogar assinatura</button>':'')+'<div id="feed-result"></div></section><section><h3>Arquivo para importar Android</h3><p>O arquivo contém uma cópia da escala atual.</p>'+selfLink()+'</section>');
 el('feed-link').onclick=e=>action(e.target,async()=>{
  if(r.feed&&!confirm('Substituir o link? Os aparelhos com o link anterior perderão o acesso.'))return;
  const result=await api('calendar',{op:'issue',rotate:!!r.feed});r.feed=true;calendarDialog(r);
  const url=result.url;el('feed-result').innerHTML='<label>Link pessoal<input readonly id="feed-url" value="'+esc(url)+'"></label><div class="line"><a class="action" href="'+esc(url.replace(/^https?:/,'webcal:'))+'">Abrir no calendário do iPhone</a><button id="copy-url">Copiar link</button></div>';
  el('copy-url').onclick=async()=>{try{await navigator.clipboard.writeText(url);tell('Link copiado.');}catch{el('feed-url').select();}};
 });
 if(el('drop-feed'))el('drop-feed').onclick=e=>action(e.target,async()=>{if(!confirm('Revogar o link pessoal?'))return;await api('calendar',{op:'revoke'});r.feed=false;calendarDialog(r);});

}
async function hoursUI(token){
 const result=await api('hours');if(epochs!==token)return;
 body().innerHTML=(allowedEdit()?'<section><h2>Lançar estágio realizado</h2><form id="hist-form"><div class="grid"><label>Data<select name="day">'+Object.entries(state.histDays).map(([d,h])=>opt(d,dateLabel(d)+' · '+h+'h')).join('')+'</select></label><label>Pelotão<select name="team">'+teams().map(t=>opt(t,t)).join('')+'</select></label><label>Militar<select name="person" required></select></label><label>Tipo<select name="type">'+opt('AA','AA')+opt('ABTR','ABTR')+'</select></label></div><button>Registrar horas</button></form></section>':'')+'<section><h2>Lançamentos realizados</h2>'+(result.rows.map(r=>'<div class="item person"><div><b>'+esc(dateLabel(r.day)+' · '+r.type+' · '+r.hours+'h')+'</b><div>'+esc([r.num,r.alias||r.name,r.platoon].filter(Boolean).join(' · '))+'</div></div>'+(allowedEdit()?'<button data-hist="'+esc(r.id)+'">Cancelar lançamento</button>':'')+'</div>').join('')||'<p>Ainda não há lançamentos históricos.</p>')+'</section>';
 const f=el('hist-form');if(f){
  const pick=()=>{f.elements.person.innerHTML=individualOptions(state.people.filter(p=>p.active&&p.platoon===f.elements.team.value),'');};pick();f.elements.team.onchange=pick;
  f.onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{await api('hours',Object.fromEntries(new FormData(f)));await refresh();tell('Horas históricas registradas.');});};
 }
 body().querySelectorAll('[data-hist]').forEach(b=>b.onclick=()=>action(b,async()=>{if(!confirm('Cancelar este lançamento de horas? A alteração ficará no histórico.'))return;const x=result.rows.find(r=>r.id===b.dataset.hist);await api('hours',{...x,op:'cancel'});await refresh();}));
}
function timelineHours(entries,day,today){
 const totals=new Map();
 for(const entry of entries){
  if(entry.day>day)continue;
  if(!totals.has(entry.id))totals.set(entry.id,{});
  const row=totals.get(entry.id);
  const value=row[entry.type]??={done:0,planned:0};
  value[entry.day<=today?'done':'planned']+=entry.hours;
 }
 return totals;
}
async function reportUI(token){
 const data=await api('timeline');if(epochs!==token)return;
 const dayMs=86400000,start=Date.parse(START_DAY+'T00:00:00Z');
 const offset=day=>Math.round((Date.parse(day+'T00:00:00Z')-start)/dayMs);
 const limit=offset(data.lastDay);
 const selection=reportSelection??={team:data.groups[0],offset:Math.max(0,Math.min(limit,offset(state.today)))};
 body().innerHTML='<section class="audit-panel"><label for="audit-day">Horas acumuladas até</label><div class="audit-track"><output id="cutoff" for="audit-day"></output><input id="audit-day" type="range" min="0" max="'+limit+'" step="1" value="'+selection.offset+'"></div><div class="tabs audit-teams" role="group" aria-label="Pelotão">'+data.groups.map(t=>'<button type="button" data-platoon="'+t+'">'+t+'</button>').join('')+'</div><div id="audit-list"></div></section>';
 if(!data.groups.includes(selection.team))selection.team=data.groups[0];
 const slider=el('audit-day'),date=el('cutoff'),container=el('audit-list');
 const allHours=timelineHours(data.entries,data.lastDay,state.today);
 function draw(){
  const day=new Date(start+selection.offset*dayMs).toISOString().slice(0,10);
  date.textContent=dateLabel(day);
  date.parentElement.style.setProperty('--fraction',selection.offset/Math.max(1,limit));
  slider.setAttribute('aria-valuetext',dateLabel(day));
  body().querySelectorAll('[data-platoon]').forEach(b=>{
   const chosen=b.dataset.platoon===selection.team;b.classList.toggle('on',chosen);b.setAttribute('aria-pressed',String(chosen));
  });
  const totals=timelineHours(data.entries,day,state.today);
  const people=data.people.filter(p=>p.platoon===selection.team);
  const kinds=selection.team==='Echo'?['ABTR','AA','GOST']:['ABTR','AA','ABMPR'];
  const maximum=Math.max(24,...people.flatMap(p=>kinds.map(k=>{const v=allHours.get(p.id)?.[k];return v?v.done+v.planned:0;})));
  function bar(p,k){
   const {done,planned}=totals.get(p.id)?.[k]||{done:0,planned:0};
   const legend=fmt(done)+'h cumpridas'+(planned?' + '+fmt(planned)+'h previstas':'');
   return '<div class="audit-bar '+k+'"><b>'+k+'</b><span class="audit-values">'+legend+'</span><div class="audit-rail" aria-hidden="true"><i style="width:'+100*done/maximum+'%"></i><i class="forecast" style="width:'+100*planned/maximum+'%"></i></div></div>';
  }
  container.innerHTML=people.map(p=>'<article class="audit-person"><strong>'+esc([p.num,p.name||p.alias].filter(Boolean).join(' · '))+'</strong><div>'+kinds.map(k=>bar(p,k)).join('')+'</div></article>').join('')||'<p>Nenhum militar ativo neste pelotão.</p>';
 }
 slider.oninput=()=>{selection.offset=Number(slider.value);draw();};
 body().querySelectorAll('[data-platoon]').forEach(b=>b.onclick=()=>{selection.team=b.dataset.platoon;draw();});
 draw();
}
function adminUI(){
 const people=state.people;if(!people.some(p=>p.id===adminId))adminId=people[0]?.id||'';
 const p=people.find(x=>x.id===adminId);
 body().innerHTML='<section><h2>Acessos e vínculos</h2>'+(p?'<label>Militar<select id="admin-person">'+individualOptions(people,adminId)+'</select></label><div class="admin-details"><span>'+esc(ROLE_NAMES[p.role])+'</span> · '+(p.accessEnabled?'Acesso habilitado':'Acesso revogado')+' · '+(p.linked?'Conta vinculada':p.email?'Aguardando primeiro acesso':'E-mail pendente')+'</div><form id="mail"><label>E-mail funcional<input type="email" name="email" value="'+esc(p.email)+'" placeholder="nome@cbm.pr.gov.br"></label><button>Salvar e-mail</button></form><form id="role-form"><label>Perfil<select name="role">'+['viewer','scheduler','auditor'].map(k=>opt(k,ROLE_NAMES[k],p.role===k)).join('')+'</select></label><div id="scopes" class="dates">'+TEAMS.map(t=>'<label><input type="checkbox" name="team" value="'+t+'" '+(p.scopes.includes(t)?'checked':'')+'>'+t+'</label>').join('')+'</div><button>Salvar permissões</button></form><div class="line"><button class="quiet" data-account="'+(p.accessEnabled?'disable':'enable')+'">'+(p.accessEnabled?'Revogar acesso':'Habilitar acesso')+'</button><button class="quiet" data-account="unlink">Desvincular e-mail</button><button class="quiet" data-calendar="revoke">Revogar link da agenda</button><button class="quiet" data-calendar="revoke-google">Revogar Google Agenda</button></div>':'<p>Cadastre um militar para vincular o acesso.</p>')+'</section>'+
 (state.legacy.length?'<section><h2>Permissões anteriores com vínculo pendente</h2><p>Selecione o militar correspondente em Acessos e vínculos e informe o endereço confirmado.</p>'+state.legacy.map(x=>'<div class="item">'+esc(x.email+' · '+x.platoon)+'</div>').join('')+'</section>':'')+
 '<section><h2>Carga horária do estágio</h2><form id="duration"><div class="line"><label>Data<select name="day">'+state.days.map(d=>opt(d,dateLabel(d))).join('')+'</select></label><label>Horas<input required type="number" name="hours" min="1" max="24"></label><button>Salvar horas</button></div></form></section>';
 if(p){
  el('admin-person').onchange=e=>{adminId=e.target.value;adminUI();};
  const change=(b,op,extra={})=>action(b,async()=>{await api('access',{id:p.id,version:p.version,op,...extra});await refresh();tell('Acesso atualizado.');});
  el('mail').onsubmit=e=>{e.preventDefault();const email=e.target.elements.email.value.trim();if(p.email&&p.email!==email&&!confirm('Trocar ou remover o e-mail encerra o vínculo e revoga as agendas. Continuar?'))return;change(e.submitter,'email',{email});};
  const form=el('role-form');form.hidden=p.platoon==='Coordenação';function showScopes(){el('scopes').hidden=form.elements.role.value!=='scheduler';}form.elements.role.onchange=showScopes;showScopes();
  form.onsubmit=e=>{e.preventDefault();const v=new FormData(form);change(e.submitter,'role',{role:v.get('role'),scopes:v.getAll('team')});};
  body().querySelectorAll('[data-account]').forEach(b=>b.onclick=()=>{if(confirm('Confirmar a alteração de acesso deste militar?'))change(b,b.dataset.account);});
  body().querySelectorAll('[data-calendar]').forEach(b=>b.onclick=()=>action(b,async()=>{if(!confirm('Revogar a autorização desta agenda?'))return;await api('calendar',{person:p.id,op:b.dataset.calendar});tell('Autorização revogada.');}));
 }
 const f=el('duration'),load=()=>f.elements.hours.value=state.durations[f.elements.day.value]||'';f.elements.day.onchange=load;load();
 f.onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{await api('duration',{day:f.elements.day.value,hours:Number(f.elements.hours.value)});await refresh();tell('Carga horária atualizada.');});};
}
async function logUI(token){
 body().innerHTML='<section><h2>Registros de auditoria</h2><div id="entries"></div><button id="more">Carregar registros</button></section>';
 let cursor='';async function page(){const r=await api('log'+(cursor?'?before='+cursor:''));if(epochs!==token)return;
 el('entries').insertAdjacentHTML('beforeend',r.rows.map(x=>'<article class="item"><b>'+esc(x.kind)+'</b> · '+esc(new Date(x.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+'<div>'+esc(x.actor)+'</div><div>'+esc([x.day?dateLabel(x.day):'',x.slot||'',x.old_name?'Anterior: '+x.old_name:'',x.new_name?'Atual: '+x.new_name:'',x.old_team,x.new_team,x.fields,x.detail,x.reason].filter(Boolean).join(' · '))+'</div></article>').join('')||'<p>Nenhuma alteração registrada.</p>');cursor=r.next;el('more').hidden=!cursor;}
 el('more').onclick=e=>action(e.target,page);await page();
}
el('signout').onclick=signOutEverywhere;
refresh().catch(signInScreen);

function sheetUI(){
 body().innerHTML='<section><form method="get" action="/api/sheet.xlsx"><div class="grid"><label>Data inicial<input type="date" name="from" required value="'+START_DAY+'"></label><label>Data final<input type="date" name="to" required value="'+state.today+'"></label></div><button>Baixar planilha Excel</button></form></section>';
}
