const themeButton=document.querySelector('#theme');
function showTheme(){
 const dark=document.documentElement.dataset.theme!=='light';
 themeButton.textContent=dark?'☀ Modo claro':'☾ Modo escuro';
}
themeButton.onclick=()=>{
 const theme=document.documentElement.dataset.theme==='light'?'dark':'light';
 document.documentElement.dataset.theme=theme;
 try{localStorage.setItem('escala-theme',theme)}catch{}
 showTheme();
};
showTheme();
const app=document.querySelector('#app'),msg=document.querySelector('#msg');
let state,view='Escalas',board='Operacional',day='2026-12-10',filter='Todos',selection=new Set(),scopeDates='all';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const date=d=>d.slice(8)+'/'+d.slice(5,7);
const option=(v,t,on=false)=>'<option value="'+esc(v)+'" '+(on?'selected':'')+'>'+esc(t)+'</option>';
function tell(m){msg.textContent=m;clearTimeout(tell.timer);tell.timer=setTimeout(()=>msg.textContent='',6500)}
async function authHeaders(json){const t=await token();return {...(t?{Authorization:'Bearer '+t}:{}),...(json?{'Content-Type':'application/json'}:{})}}
async function api(path,data){const r=await fetch('/api/'+path,{...(data?{method:'POST',body:JSON.stringify(data)}:{}),headers:await authHeaders(!!data)});const j=await r.json().catch(()=>null);if(!j)throw Error('Resposta inválida do servidor (HTTP '+r.status+'). Recarregue a página.');if(!r.ok)throw Object.assign(Error(j.error||'Falha ao acessar os dados.'),{details:j});return j}
async function refresh(){state=await api('state');render()}
const teams=()=>state.isAdmin?state.platoons:[state.scope];
function render(){
 const views=['Escalas','Militares','Exportar PDFs',...(state.isAdmin?['Acessos']:[])];
 app.innerHTML='<div class="hero"><span class="eyebrow">CFP · Estágio operacional</span><h1>'+({'Escalas':'Quadro de escalas','Militares':'Cadastro de militares','Exportar PDFs':'Exportar escalas','Acessos':'Acessos dos escalantes'})[view]+'</h1><span class="meta">'+esc(state.email)+' · '+(state.isAdmin?'Administrador':'Pelotão '+state.scope)+'</span> · <a href="#" id="signout">Sair</a></div><nav class="nav">'+views.map(v=>'<button data-view="'+v+'" class="'+(view===v?'on':'')+'">'+v+(v==='Acessos'&&state.pending.length?' ('+state.pending.length+')':'')+'</button>').join('')+'</nav><div id="body"></div>';
 app.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render()});
 app.querySelector('#signout').onclick=e=>{e.preventDefault();signOut()};
 ({Escalas:roster,Militares:people,'Exportar PDFs':exportsUI,Acessos:access})[view]();
}
const body=()=>app.querySelector('#body');
function teamPicker(slot,unit=false){
 const label=unit?'Atribuir todas as vagas da unidade':'Pelotão da vaga '+slot.type;
 return '<label class="team-picker">'+label+'<select data-team="'+esc(slot.key)+'" data-unit="'+(unit?'1':'0')+'">'+(unit?'<option selected disabled>Selecionar pelotão</option>':'')+option('','Sem pelotão designado',!unit&&!slot.team)+state.platoons.map(t=>option(t,t,!unit&&slot.team===t)).join('')+'</select></label>';
}
function roster(){
 const available=[...new Set(state.slots.filter(s=>s.board===board).map(s=>s.day))].sort();if(!available.includes(day))day=available[0];
 const rows=state.slots.filter(s=>s.day===day&&s.board===board&&(filter==='Todos'||s.team===filter));
 const shift=board==='Operacional'&&state.fixedHours[day]<24?(state.fixedHours[day]===10?' · 19h às 05h':' · 19h às 08h'):'';
 const assigned=new Map(state.assigned.map(a=>[a.slot,a]));
 body().innerHTML='<div class="controls"><div class="tabs">'+['Operacional','Interior','COBOM','GOST'].map(t=>'<button data-board="'+t+'" class="'+(t===board?'on':'')+'">'+(t==='Interior'?'Rio Negro e Lapa':t)+'</button>').join('')+'</div><div class="line"><label>Data<select id="day">'+available.map(d=>option(d,date(d),day===d)).join('')+'</select></label><label>Pelotão<select id="filter">'+['Todos',...state.platoons].map(t=>option(t,t,t===filter)).join('')+'</select></label></div></div><div class="summary"><h2>'+date(day)+' · '+(board==='Interior'?'Rio Negro e Lapa':board)+shift+'</h2><span class="numbers">'+rows.filter(s=>assigned.has(s.key)).length+' de '+rows.length+' preenchidas</span></div>'+
 [...new Set(rows.map(s=>s.unit))].map(unit=>{let group=rows.filter(s=>s.unit===unit);
 return '<section><h2>'+esc(unit)+'</h2><small>'+(group[0].bbm?group[0].bbm+'º BBM':board==='GOST'?'Plantão GOST · 24 horas':'Turno COBOM')+'</small>'+(state.isAdmin&&group[0].bbm?teamPicker(group[0],true):'')+group.map(s=>{const a=assigned.get(s.key),allowed=state.isAdmin||(s.team===state.scope&&(!a||a.platoon===state.scope));
 return '<div class="row"><b>'+s.type+'</b>'+(state.isAdmin&&s.bbm?teamPicker(s):'<span class="chip '+esc(s.team)+'">'+esc(s.team||'Sem pelotão designado')+'</span>')+(allowed?'<select aria-label="'+esc(unit+' '+s.type+' '+s.team)+'" data-slot="'+s.key+'" data-old="'+esc(a?.id)+'">'+option('','Vaga em branco')+state.people.filter(p=>!s.team||p.platoon===s.team).map(p=>option(p.id,p.num+' · '+p.alias,p.id===a?.id)).join('')+'</select>':'<span class="assigned">'+esc(a?.alias||'Em branco')+'</span>')+'</div>'}).join('')+'</section>'}).join('')+(!rows.length?'<p>Nenhuma vaga para este filtro.</p>':'');
 body().querySelectorAll('[data-board]').forEach(b=>b.onclick=()=>{board=b.dataset.board;roster()});document.querySelector('#day').onchange=e=>{day=e.target.value;roster()};document.querySelector('#filter').onchange=e=>{filter=e.target.value;roster()};
 body().querySelectorAll('[data-team]').forEach(el=>el.onchange=async()=>{el.disabled=true;try{await api('team',{key:el.dataset.team,unit:el.dataset.unit==='1',team:el.value});tell('Pelotão atualizado.')}catch(e){tell(e.message)}await refresh()});
 body().querySelectorAll('[data-slot]').forEach(el=>el.onchange=async()=>{el.disabled=true;try{await api('assign',{key:el.dataset.slot,person:el.value,old:el.dataset.old});await refresh();tell('Escala salva.')}catch(e){tell(e.message);await refresh()}});
}
const teamSelect='<label>Pelotão<select name="platoon">';
const keys=['platoon','num','name','alias','cpf','rg'];
function people(){
 body().innerHTML='<section><h2>Cadastrar militar</h2><form id="person"><div class="grid">'+teamSelect+teams().map(t=>option(t,t)).join('')+'</select></label>'+keys.slice(1).map((k,i)=>'<label>'+columns[i+1]+'<input required name="'+k+'" maxlength="150" '+(k==='num'?'inputmode="numeric"':k==='cpf'?'placeholder="000.XXX.XXX-00 ou CPF completo"':'')+'></label>').join('')+'</div><button>Cadastrar</button></form></section><section><h2>Importar planilha</h2><p>Use a primeira aba do XLSX ou um CSV com as seis colunas do modelo. Formate CPF e RG como texto para preservar os zeros iniciais.</p><div class="line"><input type="file" id="file" accept=".xlsx,.csv"><button id="import">Importar militares</button><a id="model" download="Modelo-militares.csv">Baixar modelo CSV</a></div></section><section><h2>Militares cadastrados · '+state.people.length+'</h2><input id="search" placeholder="Buscar por número ou nome"><div id="list"></div></section>';
 const list=()=>{let q=normalize(document.querySelector('#search').value);document.querySelector('#list').innerHTML=state.people.filter(p=>normalize([p.num,p.name,p.alias,p.platoon].join(' ')).includes(q)).map(p=>'<div class="item"><b>'+esc(p.num+' · '+p.alias)+'</b> · '+esc(p.platoon)+'<br>'+esc(p.name)+'</div>').join('')};list();document.querySelector('#search').oninput=list;
 document.querySelector('#model').href='data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeff'+columns.join(';')+'\r\n');
 document.querySelector('#person').onsubmit=async e=>{e.preventDefault();await action(e.submitter,async()=>{await api('people',{rows:[Object.fromEntries(new FormData(e.target))]});await refresh();tell('Militar cadastrado.')})};
 document.querySelector('#import').onclick=e=>action(e.target,async()=>{const file=document.querySelector('#file').files[0];if(!file)throw Error('Selecione a planilha.');const [head,...lines]=await workbook(file);const idx=columns.map(c=>head.map(normalize).indexOf(normalize(c)));if(idx.includes(-1))throw Error('Os cabeçalhos precisam corresponder ao modelo.');
 const rows=lines.filter(r=>r.some(v=>String(v).trim())).map(line=>{const r=Object.fromEntries(keys.map((k,i)=>[k,line[idx[i]]||'']));r.platoon=state.platoons.find(t=>normalize(t)===normalize(r.platoon))||r.platoon;return r});
 await api('people',{rows});await refresh();tell(rows.length+' militares cadastrados.')});
}
async function download(url,button){
 button.disabled=true;
 try{
  const r=await fetch(url,{headers:await authHeaders(false)});
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Falha ao gerar o PDF.');
  const name=/filename="([^"]+)"/.exec(r.headers.get('content-disposition')||'')?.[1]||'escala.pdf';
  const link=document.createElement('a');link.href=URL.createObjectURL(await r.blob());link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),1e4);
 }catch(e){tell(e.message)}finally{button.disabled=false}
}
async function action(b,f){b.disabled=true;try{await f()}catch(e){tell(e.message)}finally{b.disabled=false}}
function exportsUI(){
 body().innerHTML='<section><h2>Período da escala</h2><div class="tabs">'+['all','specific'].map((m,i)=>'<button data-mode="'+m+'" class="'+(scopeDates===m?'on':'')+'">'+['Todos os dias','Dias específicos'][i]+'</button>').join('')+'</div>'+(scopeDates==='specific'?'<div class="dates">'+state.days.map(d=>'<label><input type="checkbox" value="'+d+'" '+(selection.has(d)?'checked':'')+'>'+date(d)+'</label>').join('')+'</div>':'')+'</section><section><h2>Arquivos por batalhão e COBOM</h2><p>As vagas em aberto saem com os campos de nome e documento em branco.</p><div class="line">'+[1,6,7].map(n=>'<button data-bbm="'+n+'">Baixar '+n+'º BBM</button>').join('')+'<button data-bbm="cobom">Baixar COBOM</button></div></section>';
 if(state.isAdmin){body().insertAdjacentHTML('beforeend','<section><h2>Carga horária do estágio</h2><p>Informe a duração confirmada para constar no cabeçalho e na coluna Plantão do PDF.</p><form id="duration"><div class="line"><label>Data<select name="day">'+state.days.map(d=>option(d,date(d),d===day)).join('')+'</select></label><label>Horas<input type="number" min="1" max="24" required name="hours"></label><button>Salvar duração</button></div></form></section>');const f=document.querySelector('#duration');const load=()=>{f.hours.value=state.durations[f.day.value]||'';f.hours.disabled=!!state.fixedHours[f.day.value];f.querySelector('button').disabled=f.hours.disabled};f.day.onchange=load;load();f.onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{const d=f.day.value,h=Number(f.hours.value);await api('duration',{day:d,hours:h});state.durations[d]=h;tell('Carga horária salva.')})}}
 body().querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{scopeDates=b.dataset.mode;exportsUI()});
 body().querySelectorAll('input[type=checkbox]').forEach(b=>b.onchange=()=>b.checked?selection.add(b.value):selection.delete(b.value));
 body().querySelectorAll('[data-bbm]').forEach(b=>b.onclick=()=>{let ds=scopeDates==='all'?state.days:[...selection];if(b.dataset.bbm==='cobom'){ds=ds.filter(d=>state.slots.some(s=>s.board==='COBOM'&&s.day===d));if(!ds.length)return tell('Nenhum turno do COBOM nas datas selecionadas.');}if(!ds.length)return tell('Selecione ao menos uma data.');if(b.dataset.bbm!=='cobom'){ds=ds.filter(d=>state.slots.some(s=>s.bbm===Number(b.dataset.bbm)&&s.day===d));if(!ds.length)return tell('Este batalhão não tem vagas nas datas selecionadas.');}download('/api/pdf?bbm='+b.dataset.bbm+'&days='+ds.join(','),b)});
}
function access(){
 body().innerHTML='<section><h2>Liberar escalante</h2><form><div class="grid"><label>E-mail funcional<input required type="email" name="email" placeholder="nome@cbm.pr.gov.br"></label>'+teamSelect+state.platoons.map(t=>option(t,t)).join('')+'</select></label></div><button>Liberar acesso</button></form></section><section><h2>Escalantes autorizados</h2>'+state.access.map(a=>'<div class="item">'+esc(a.email)+' · '+esc(a.platoon)+' <button data-email="'+esc(a.email)+'">Revogar</button></div>').join('')+'</section>';
 if(state.pending.length){body().insertAdjacentHTML('afterbegin','<section><h2>Pedidos aguardando aprovação</h2>'+state.pending.map(r=>'<div class="item"><b>'+esc(r.email)+'</b> <button data-review="'+esc(r.email)+'">Revisar pedido</button> <button data-email="'+esc(r.email)+'">Negar</button></div>').join('')+'</section>');body().querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>{const f=body().querySelector('form');f.elements.email.value=b.dataset.review;f.elements.platoon.focus()})}
 body().querySelector('form').onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{await api('access',Object.fromEntries(new FormData(e.target)));await refresh();tell('Acesso liberado.')})};
 body().querySelectorAll('[data-email]').forEach(b=>b.onclick=()=>{if(confirm('Revogar acesso de '+b.dataset.email+'?'))action(b,async()=>{await api('access',{email:b.dataset.email,remove:true});await refresh()})});
}
refresh().catch(e=>{
 const code=e.details?.code, pending=code==='pending';
 const notify=pending?'mailto:admin@cbm.pr.gov.br?subject='+encodeURIComponent('Pedido de acesso ao Escala CFP')+'&body='+encodeURIComponent('Solicito acesso para '+e.details.email+'. Meu pelotão: '):'';
 const login=code==='signin'?'<p>Entre com a conta Google do seu e-mail funcional @cbm.pr.gov.br.</p><button class="action" id="login">Continuar com Google</button>':'';
 app.innerHTML='<section class="login"><span class="eyebrow">Área dos escalantes</span><h1>'+ (pending?'Pedido registrado':'Escala CFP')+'</h1><p>'+esc(e.message)+'</p>'+login+(pending?'<p>Seu pedido já aparece em Acessos. Você também pode avisar o administrador por e-mail.</p><a class="action" href="'+esc(notify)+'">Avisar por e-mail</a> ':'')+(code&&code!=='signin'?'<a href="#" id="signout">Trocar conta</a>':'')+'</section>';
 app.querySelector('#login')?.addEventListener('click',e=>action(e.target,signIn));
 app.querySelector('#signout')?.addEventListener('click',e=>{e.preventDefault();signOut()});
});
