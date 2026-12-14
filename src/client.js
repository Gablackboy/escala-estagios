const el=id=>document.getElementById(id);
const app=el('app'),msg=el('msg'),dialog=el('dialog');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const opt=(v,label,selected=false)=>'<option value="'+esc(v)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
const dateLabel=d=>d?d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'';
const fmt=n=>Number(n??0).toLocaleString('pt-BR',{maximumFractionDigits:1});
const personLabel=p=>[p.num,p.alias||p.name,p.platoon].filter(Boolean).join(' · ');
const body=()=>el('body');
let state,view='',board='Operacional',day='',teamFilter='',epochs=0;
const allowedEdit=()=>['admin','scheduler'].includes(state.role);
const isGeneral=()=>['admin','auditor'].includes(state.role);
const teams=()=>state.isAdmin?TEAMS:state.scopes;
const canEditPerson=p=>state.isAdmin||(state.role==='scheduler'&&teams().includes(p.platoon));
function applyTheme(){const dark=document.documentElement.dataset.theme!=='light';el('theme').textContent=dark?'☀ Modo claro':'☾ Modo escuro';el('theme').setAttribute('aria-pressed',String(!dark));}
el('theme').onclick=()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;try{localStorage.setItem('escala-theme',next)}catch{}applyTheme();};applyTheme();
function tell(m){if(dialog.open){let notice=el('dialog-message');if(!notice){notice=document.createElement('p');notice.id='dialog-message';notice.setAttribute('role','status');dialog.append(notice);}notice.textContent=m;}msg.textContent=m;clearTimeout(tell.timer);tell.timer=setTimeout(()=>msg.textContent='',8500);}
async function api(path,data){
 await authReady;
 const auth=accessToken?{Authorization:'Bearer '+accessToken}:{};
 const response=await fetch('/api/'+path,data===undefined?{headers:auth}:{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(data)});
 const result=await response.json().catch(()=>{throw Error('Resposta inválida do servidor. Atualize a página e tente novamente.')});if(!response.ok)throw Object.assign(Error(result.error||'Falha ao consultar o sistema.'),{code:result.code,status:response.status});return result;
}
async function action(button,fn){if(button)button.disabled=true;try{await fn();}catch(e){tell(e.message);}finally{if(button)button.disabled=false;}}
function modal(title,content){
 if(dialog.open)dialog.close();dialog.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2><button id="close-dialog" type="button" aria-label="Fechar janela">Fechar</button></div>'+content;
 dialog.setAttribute('aria-labelledby','dialog-title');dialog.showModal();el('close-dialog').onclick=()=>dialog.close();
}
const navTitles={mine:'Minha escala',roster:'Quadro de escalas',directory:'Militares',hours:'Histórico de horas',sheet:'Exportar planilha',pdf:'Exportar PDFs',report:'Painel de auditoria',admin:'Painel administrativo',log:'Histórico de alterações'};
function navItems(){
 let v=[];if(state.isAdmin)v.push('admin');if(state.role==='auditor')v.push('report');
 if(allowedEdit())v.push('roster');if(state.role==='scheduler'&&TEAMS.includes(state.ownTeam))v.push('report');if(state.own||isGeneral())v.push('mine');
 if(isGeneral()||allowedEdit())v.push('directory','hours','pdf');
 if(isGeneral()){if(!v.includes('roster'))v.push('roster');if(!v.includes('report'))v.push('report');v.push('log');}
 if(isGeneral()||(state.role==='scheduler'&&TEAMS.includes(state.ownTeam)))v.push('sheet');return v;
}
async function refresh(){state=await api('state');if(!day)day=state.today;if(!navItems().includes(view))view=navItems()[0];await render();}
async function switchView(v){view=v;await render();}
async function render(){
 const token=++epochs;el('profile').textContent=ROLE_NAMES[state.role];el('profile').hidden=false;el('signout').hidden=false;
 app.innerHTML='<nav class="nav" aria-label="Navegação principal">'+navItems().map(v=>'<button data-view="'+v+'" '+(v===view?'class="on" aria-current="page"':'')+'>'+esc(v==='roster'&&allowedEdit()?'Escalas para preencher':navTitles[v])+'</button>').join('')+'</nav><div class="hero"><h1>'+navTitles[view]+'</h1></div><div id="body"></div>';
 app.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
 try{await ({roster:rosterUI,mine:personalUI,report:reportUI,admin:adminUI,log:logUI,sheet:sheetUI,pdf:pdfUI,directory:directoryUI,hours:hoursUI})[view](token);}
 catch(e){if(epochs===token)body().innerHTML='<p role="alert">'+esc(e.message)+'</p>';}
}
function teamPicker(s,unit=false){return '<label class="team-picker">'+(unit?'Atribuir toda a unidade':'Pelotão da vaga')+'<select data-team="'+esc(s.key)+'" data-unit="'+Number(unit)+'">'+(unit?'<option disabled selected>Escolher pelotão</option>':'')+opt('','Sem designação',!unit&&!s.team)+TEAMS.map(t=>opt(t,t,!unit&&s.team===t)).join('')+'</select></label>';}
function rosterUI(){
 const boards=[...new Set(state.slots.map(s=>s.board))];if(!boards.includes(board))board=boards[0];
 const available=[...new Set(state.slots.filter(s=>s.board===board).map(s=>s.day))].sort();if(!available.includes(day))day=available.find(d=>d>=state.today)||available[0]||'';
 const rows=state.slots.filter(s=>s.day===day&&s.board===board&&(!teamFilter||s.team===teamFilter||(!s.team&&s.unit==='Piên')));
 const assigned=new Map(state.assigned.map(a=>[a.slot,a]));
 body().innerHTML='<div class="controls"><div class="tabs">'+boards.map(b=>'<button data-board="'+b+'" class="'+(board===b?'on':'')+'">'+esc(b)+'</button>').join('')+'</div><div class="line"><label>Data<select id="day">'+available.map(d=>opt(d,dateLabel(d),day===d)).join('')+'</select></label><label>Pelotão<select id="filter">'+opt('','Todos')+(isGeneral()?TEAMS:teams()).map(t=>opt(t,t,teamFilter===t)).join('')+'</select></label></div></div><div class="summary"><h2>'+dateLabel(day)+'</h2><strong>'+rows.filter(s=>assigned.has(s.key)).length+' de '+rows.length+' vagas preenchidas</strong></div>'+
 [...new Set(rows.map(s=>s.unit))].map(u=>{const group=rows.filter(s=>s.unit===u),first=group[0];
  return '<section><h2>'+esc(u)+'</h2><small>'+(first.bbm?first.bbm+'º BBM · '+state.durations[day]+'h':esc(board))+'</small>'+(state.isAdmin&&(first.bbm||board==='COBOM')?teamPicker(first,true):'')+group.map(s=>{
   const a=assigned.get(s.key),editable=allowedEdit()&&!a?.occupied&&(!a||state.isAdmin||s.unit!=='Piên'||s.team||state.ownTeam===a.platoon)&&(state.isAdmin||teams().includes(s.team)||(!s.team&&s.unit==='Piên'));
   return '<div class="row"><b>'+esc(s.type)+'</b>'+(state.isAdmin&&(s.bbm||board==='COBOM')?teamPicker(s):'<span class="chip '+esc(s.team)+'">'+esc(s.team||(s.unit==='Piên'?'Aberta':'Sem designação'))+'</span>')+'<div class="line"><span>'+esc(a?.occupied?'Vaga ocupada':a?.alias||'Vaga em branco')+'</span>'+(editable?'<button data-slot="'+esc(s.key)+'">'+(a?'Editar':'Preencher')+'</button>':'')+'</div></div>';
  }).join('')+'</section>';}).join('')+(rows.length?'':'<p>Sem vagas autorizadas para esta seleção.</p>');
 body().querySelectorAll('[data-board]').forEach(b=>b.onclick=()=>{board=b.dataset.board;rosterUI();});
 el('day').onchange=e=>{day=e.target.value;rosterUI();};el('filter').onchange=e=>{teamFilter=e.target.value;rosterUI();};
 body().querySelectorAll('[data-team]').forEach(b=>b.onchange=()=>action(b,async()=>{try{await api('team',{key:b.dataset.team,unit:b.dataset.unit==='1',team:b.value});tell('Designação salva.');}finally{await refresh();}}));
 body().querySelectorAll('[data-slot]').forEach(b=>b.onclick=()=>{
  const s=rows.find(x=>x.key===b.dataset.slot),a=assigned.get(s.key);
  const list=state.people.filter(p=>TEAMS.includes(p.platoon)&&canEditPerson(p)&&(state.isAdmin||s.unit!=='Piên'||s.team||p.platoon===state.ownTeam)&&((p.active&&(!s.team||p.platoon===s.team))||p.id===a?.id));
  modal(s.unit+' · '+s.type,'<p>'+dateLabel(s.day)+'</p><form id="placement"><label>Militar<select name="person">'+opt('','Vaga em branco')+list.map(p=>opt(p.id,personLabel(p),p.id===a?.id)).join('')+'</select></label><label>Observação para o militar<input name="note" maxlength="350" value="'+esc(a?.note||'')+'"></label><label>Motivo da alteração (opcional)<input name="reason" maxlength="350"></label><button>Salvar escalação</button></form>');
  el('placement').onsubmit=e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.target));action(e.submitter,async()=>{await api('assign',{...data,key:s.key,old:a?.id||'',version:a?.version});dialog.close();await refresh();tell('Escala atualizada.');});};
 });
}
function pdfUI(){
 const gostAllowed=state.slots.some(s=>s.board==='GOST');
 body().innerHTML='<section><form id="export"><div class="grid"><label>Arquivo<select name="bbm">'+[1,6,7].map(n=>opt(n,n+'º BBM')).join('')+opt('cobom','COBOM')+(gostAllowed?opt('gost','GOST'):'')+(state.slots.some(s=>s.board==='ABMPR')?opt('abmpr','ABMPR'):'')+'</select></label><label>Datas<select name="mode">'+opt('all','Todos os dias')+opt('range','Período')+opt('pick','Dias específicos')+'</select></label></div><div id="period"></div><p>'+(!isGeneral()?'O arquivo inclui as vagas autorizadas ao seu perfil. ':'')+'Vagas abertas ficam com nome e documento em branco.</p><button>Abrir PDF em nova aba</button></form></section>';
 const f=el('export');f.elements.bbm.onchange=()=>f.elements.mode.onchange();f.elements.mode.onchange=()=>{const choices=[...new Set(state.slots.filter(s=>['gost','abmpr'].includes(f.elements.bbm.value)?s.board===f.elements.bbm.value.toUpperCase():f.elements.bbm.value==='cobom'?s.board==='COBOM':s.bbm===Number(f.elements.bbm.value)).map(s=>s.day))].sort();el('period').innerHTML=f.elements.mode.value==='range'?'<div class="line"><label>De<input required type="date" name="from" value="'+choices[0]+'"></label><label>Até<input required type="date" name="to" value="'+choices.at(-1)+'"></label></div>':f.elements.mode.value==='pick'?'<div class="dates">'+choices.map(d=>'<label><input type="checkbox" name="dates" value="'+d+'">'+dateLabel(d)+'</label>').join('')+'</div>':'';};
 f.onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{const data=new FormData(f),params=new URLSearchParams({bbm:data.get('bbm')});
  if(data.get('mode')==='range'){params.set('from',data.get('from'));params.set('to',data.get('to'));}
  if(data.get('mode')==='pick'){if(!data.getAll('dates').length)throw Error('Selecione as datas.');params.set('days',data.getAll('dates').join(','));}
  window.open('/api/pdf?'+params,'_blank','noopener,noreferrer');
 });};
}
function signInScreen(e){
 el('profile').hidden=el('signout').hidden=true;
 app.innerHTML='<section class="login"><h1>Escala CFP</h1><p>'+esc(e.message)+'</p>'+(e.code==='signin'?'<p>Entre com o Google usando seu e-mail @cbm.pr.gov.br. Para administrar o site, entre com a conta proprietária.</p><button class="action" id="google-in" type="button">Entrar com o Google</button>':e.code==='domain'||e.code==='unlinked'?'<button class="action" id="switch-account" type="button">Trocar conta</button>':'<button id="retry">Tentar novamente</button>')+'</section>';
 if(el('retry'))el('retry').onclick=()=>refresh().catch(signInScreen);
 if(el('google-in'))el('google-in').onclick=e=>action(e.currentTarget,signInWithGoogle);
 if(el('switch-account'))el('switch-account').onclick=signOutEverywhere;
}
