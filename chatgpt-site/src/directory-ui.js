let directoryFilter={team:'',completeness:'all',status:'active',query:''},draftImport=null,importSummary='';
function emptyCell(v){return v===null||v===undefined?'':String(v);}
const sheetHeader=v=>fold(v).replace(/[^a-z0-9]/g,'');
function mappedRows(grid){
 if(!grid?.length)throw Error('Planilha vazia.');
 const head=grid[0].map(sheetHeader),alternatives=[['pelotao'],['numerodealuno','numeroaluno','naluno','numerodoaluno','nraluno'],['nomecompleto'],['nomedeguerra','nomeguerra'],['cpf'],['rg'],['emailfuncional','email']];
 const idx=alternatives.map(aliases=>head.findIndex(h=>aliases.includes(h)));
 if(idx.slice(0,6).includes(-1))throw Error('Inclua os seis cabeçalhos do modelo. E-mail funcional é opcional.');
 return grid.slice(1).map((row,i)=>({line:row.sheetRow||i+2,data:Object.fromEntries([...REQUIRED_FIELDS,'email'].map((k,j)=>[k,emptyCell(row[idx[j]])])),target:null,decisions:{}}))
  .filter(r=>Object.values(r.data).some(v=>clean(v)));
}
function directoryUI(){
 const f=directoryFilter,editable=allowedEdit();
 body().innerHTML=(editable?'<div class="line"><button id="create">Cadastrar militar</button><button id="upload-open">Importar planilha</button>'+(draftImport?'<button id="resume-import">Retomar prévia</button>':'')+'</div>':'')+
 '<section><div class="grid"><label>Buscar militar<input id="directory-search" type="search" value="'+esc(f.query)+'" placeholder="Nome ou número"></label><label>Pelotão<select id="directory-team">'+opt('','Todos')+(isGeneral()?REGISTRY_GROUPS:teams()).map(t=>opt(t,t,t===f.team)).join('')+'</select></label><label>Situação no efetivo<select id="directory-status">'+[['active','Ativos'],['inactive','Inativos'],['all','Todos']].map(([k,t])=>opt(k,t,f.status===k)).join('')+'</select></label></div><div id="complete-filter" class="tabs"></div><div id="directory-list"></div></section>'+(importSummary?'<section role="status">'+esc(importSummary)+'</section>':'');
 function list(){
  const q=fold(f.query),rows=state.people.filter(p=>(!f.team||p.platoon===f.team)&&(f.status==='all'||p.active===(f.status==='active'))&&fold([p.num,p.name,p.alias,p.platoon].join(' ')).includes(q));
  const complete=rows.filter(p=>!p.missing.length).length;
  el('complete-filter').innerHTML=[['all','Todos',rows.length],['complete','Completos',complete],['incomplete','Incompletos',rows.length-complete]].map(([k,t,n])=>'<button data-quality="'+k+'" class="'+(f.completeness===k?'on':'')+'">'+t+' ('+n+')</button>').join('');
  el('complete-filter').querySelectorAll('button').forEach(b=>b.onclick=()=>{f.completeness=b.dataset.quality;list();});
  const filtered=rows.filter(p=>f.completeness==='all'||(!p.missing.length)===(f.completeness==='complete'));
  el('directory-list').innerHTML=filtered.map(p=>'<article class="item person"><div><b>'+esc(personLabel(p))+'</b><div>'+esc(p.name||'Nome pendente')+'</div><small>'+ (p.missing.length?'Cadastro incompleto':'Cadastro completo')+(p.active?'':' · Inativo')+'</small></div><div class="line">'+(canEditPerson(p)?'<button data-edit="'+esc(p.id)+'">'+(p.missing.length?'Completar cadastro':'Editar')+'</button><button class="quiet" data-status="'+esc(p.id)+'">'+(p.active?'Retirar dos ativos':'Reativar')+'</button>':'')+(isGeneral()&&p.platoon!=='Coordenação'?'<button class="quiet" data-individual="'+esc(p.id)+'">Ver escala</button>':'')+'</div></article>').join('')||'<p>Nenhum militar nesta seleção.</p>';
  el('directory-list').querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>action(b,()=>personForm(b.dataset.edit)));
  el('directory-list').querySelectorAll('[data-individual]').forEach(b=>b.onclick=()=>{selectedPerson=b.dataset.individual;switchView('mine');});
  el('directory-list').querySelectorAll('[data-status]').forEach(b=>b.onclick=()=>{const p=state.people.find(x=>x.id===b.dataset.status);
   modal(p.active?'Retirar dos cadastros ativos':'Reativar militar','<p><strong>'+esc(personLabel(p))+'</strong></p><p>'+(p.active?'O histórico, as horas e as escalações permanecerão registrados. O acesso e as autorizações de agenda serão revogados.':'O militar poderá voltar a ser escalado. O acesso depende de um e-mail funcional habilitado. A agenda precisa ser vinculada novamente.')+'</p><label>Motivo (opcional)<input id="status-reason" maxlength="350"></label><button id="confirm-status">Confirmar '+(p.active?'retirada':'reativação')+'</button>');
   el('confirm-status').onclick=e=>action(e.target,async()=>{await api('person/status',{id:p.id,version:p.version,active:!p.active,confirm:true,reason:el('status-reason').value});dialog.close();await refresh();tell('Situação do militar atualizada.');});
  });
 }
 el('directory-search').oninput=e=>{f.query=e.target.value;list();};el('directory-team').onchange=e=>{f.team=e.target.value;list();};el('directory-status').onchange=e=>{f.status=e.target.value;list();};list();
 if(editable){el('create').onclick=()=>personForm();el('upload-open').onclick=uploadForm;if(el('resume-import'))el('resume-import').onclick=()=>importPreview();}
}
async function personForm(id){
 const person=id?await api('form?id='+encodeURIComponent(id)):{platoon:teams()[0],active:true};
 const missing=id?missingFields(person):[];
 const fields=['num','name','alias','cpf','rg','email'];
 modal(id?(missing.length?'Completar cadastro':'Editar militar'):'Cadastrar militar',
 '<form id="person-form"><div class="grid"><label>Pelotão<select name="platoon">'+(state.isAdmin?REGISTRY_GROUPS:teams()).map(t=>opt(t,t,t===person.platoon)).join('')+'</select></label>'+fields.map(k=>'<label class="'+(missing.includes(k)?'missing':'')+'">'+FIELD_NAMES[k]+(missing.includes(k)?' · pendente':'')+'<input type="'+(k==='email'?'email':'text')+'" name="'+k+'" value="'+esc(k==='cpf'?formatCPF(person.cpf):person[k])+'" maxlength="'+(k==='email'?254:150)+'" '+(k==='email'&&id&&!state.isAdmin?'readonly':'')+' '+(k==='num'?'inputmode="numeric"':'')+'></label>').join('')+'</div><p>Campos faltantes mantêm o cadastro incompleto. O e-mail funcional permite o acesso individual.</p><button>Salvar cadastro</button></form>');
 el('person-form').onsubmit=e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.target));action(e.submitter,async()=>{
  const raw=cpfText(data.cpf);
  if(/^\d{1,10}$/.test(raw)&&validCPF(raw.padStart(11,'0'))){
   const suggestion=formatCPF(raw.padStart(11,'0'));
   if(!confirm('CPF informado: '+data.cpf+'. Com zero(s) à esquerda: '+suggestion+'. Os dígitos verificadores são válidos. Aplicar a sugestão?'))return;
   data.cpf=suggestion;el('person-form').elements.cpf.value=suggestion;
  }
  const row={data,target:id,version:person.version,decisions:{}};
  const before=await api('people/preview',{rows:[row]});
  const duplicates=before.rows[0].issues.filter(x=>x.code==='homonym');
  if(duplicates.length){
   const labels=duplicates.flatMap(x=>x.records.map(r=>r.label)).join(', ');
   if(!confirm('Nome completo igual ao de '+labels+'. Confirmar que se trata de um cadastro distinto?'))return;
   for(const issue of duplicates)row.decisions[issue.key]='refused';
  }
  await api('people',{rows:[row]});dialog.close();await refresh();tell('Cadastro salvo.');
 });};
}
function uploadForm(){
 modal('Importar militares','<p>Use a primeira aba do XLSX ou um CSV. As seis colunas originais são aceitas. A sétima coluna pode conter o e-mail funcional.</p><p><a id="model" download="Modelo-militares.csv">Baixar modelo CSV</a></p><form id="upload"><label>Planilha<input id="sheet" type="file" required accept=".csv,.xlsx"></label><button>Conferir prévia</button></form>');
 el('model').href='data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeff'+columns.join(';')+'\r\n');
 el('upload').onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{const rows=mappedRows(await workbook(el('sheet').files[0]));if(!rows.length)throw Error('Nenhum militar na planilha.');draftImport=rows;await importPreview();});};
}
async function importPreview(){
 if(!draftImport)return;
 const result=await api('import/preview',{rows:draftImport});
 const rows=result.rows;const issues=rows.reduce((s,r)=>s+r.issues.length,0),ready=rows.filter(r=>r.ready).length;
 modal(issues?'Sugestões de correção':'Prévia da importação','<p>'+draftImport.length+' linhas · '+issues+' itens para conferência · '+ready+' prontas para gravar.</p><div id="review">'+rows.map((r,i)=>{
  const input=draftImport[i];
  return '<article class="review-item"><strong>Linha '+esc(r.line)+' · '+esc(input.data.name||input.data.alias||input.data.num||'Nome pendente')+'</strong><p>'+esc(input.data.platoon)+' · '+(r.skip?'Linha ignorada':r.target?'Atualizar registro selecionado':r.ready?'Novo cadastro':'Revisão pendente')+'</p><details><summary>Dados da linha</summary>'+Object.keys(FIELD_NAMES).map(k=>'<div>'+FIELD_NAMES[k]+' · '+esc(input.data[k]||'Em branco')+' <button class="compact" data-field="'+i+','+k+'">Editar</button></div>').join('')+'</details>'+
  (r.candidates.length?'<label>Correspondência<select data-match="'+i+'">'+opt('','Criar ou manter como novo',!r.target)+r.candidates.map(c=>opt(c.id,c.label+(c.incomplete?' · incompleto':''),c.id===r.target)).join('')+(r.target?opt(r.target,'Atualizar registro selecionado',true):'')+'</select></label>':'')+
  r.issues.map((s,j)=>'<div class="suggestion"><b>'+esc(FIELD_NAMES[s.field]||s.field)+'</b><p>'+esc(s.message)+'</p><div>Original · '+esc(s.original||'Em branco')+'</div>'+(s.suggestion?'<div>Sugestão · <strong>'+esc(s.suggestion)+'</strong></div>':'')+(s.records?'<div>Envolvidos · '+esc(s.records.map(x=>x.label).join(', '))+'</div>':'')+
   '<div class="line"><button data-decision="'+i+','+j+',accept">Aceitar</button><button class="quiet" data-decision="'+i+','+j+',refuse">Recusar</button><button class="quiet" data-decision="'+i+','+j+',edit">Editar manualmente</button></div></div>').join('')+
  '<div class="line">'+(r.target?'<button data-clear="'+i+'">Desfazer correspondência</button>':'')+'<button class="quiet" data-skip="'+i+'">'+(r.skip?'Reincluir linha':'Ignorar linha')+'</button></div></article>';
 }).join('')+'</div><div class="dialog-foot"><button id="commit-import" '+(ready?'':'disabled')+'>Gravar '+ready+' linha(s) válida(s)</button></div>');
 const edit=(i,k)=>{const row=draftImport[i];modal('Editar manualmente','<form id="edit-value"><p>Linha '+row.line+'</p><label>'+FIELD_NAMES[k]+'<input id="manual-value" value="'+esc(row.data[k])+'"></label><button>Aplicar e revisar</button></form>');el('edit-value').onsubmit=e=>{e.preventDefault();row.data[k]=el('manual-value').value;row.decisions[k]='edited';action(e.submitter,importPreview);};};
 dialog.querySelectorAll('[data-field]').forEach(b=>b.onclick=()=>{const [i,k]=b.dataset.field.split(',');edit(+i,k);});
 dialog.querySelectorAll('[data-match]').forEach(b=>b.onchange=()=>{const i=+b.dataset.match,row=draftImport[i],candidate=rows[i].candidates.find(x=>x.id===b.value);row.target=candidate?.id||null;row.version=candidate?.version;action(b,importPreview);});
 dialog.querySelectorAll('[data-clear]').forEach(b=>b.onclick=()=>{draftImport[+b.dataset.clear].target=null;action(b,importPreview);});
 dialog.querySelectorAll('[data-skip]').forEach(b=>b.onclick=()=>{const r=draftImport[+b.dataset.skip];r.skip=!r.skip;action(b,importPreview);});
 dialog.querySelectorAll('[data-decision]').forEach(b=>b.onclick=()=>{
  const [i,j,verb]=b.dataset.decision.split(','),row=draftImport[+i],issue=rows[+i].issues[+j],k=issue.field;
  if(verb==='edit'){edit(+i,k);return;}
  if(verb==='accept'&&issue.suggestion){row.data[k]=issue.suggestion;row.decisions[k]='accepted';}
  else if(verb==='refuse'){row.decisions[issue.code==='capitalization'?'name':issue.key]='refused';if(issue.blocking&&!['homonym','batch-homonym','capitalization'].includes(issue.code))tell('A linha continua pendente até a correção.');}
  else if(issue.code.startsWith('existing-')){tell('Selecione explicitamente o cadastro correspondente ou edite o identificador.');return;}
  else if(issue.code==='homonym'&&issue.records?.[0]?.id){tell('Se for o mesmo militar, escolha o registro em Correspondência. Para manter um homônimo distinto, use Recusar.');return;}
  else if(issue.code==='batch-homonym'||issue.code==='homonym'||!issue.blocking){row.decisions[issue.key]='accepted';}
  else{edit(+i,k);return;}action(b,importPreview);
 });
 el('commit-import').onclick=b=>action(b.target,async()=>{
  const res=await api('import/commit',{rows:draftImport});
  importSummary=res.created+' importados · '+res.updated+' atualizados · '+res.accepted+' correções aceitas · '+res.refused+' recusadas · '+res.incomplete+' cadastros gravados incompletos · '+res.pending.length+' linhas pendentes ('+res.pendingIssues+' inconsistências) · '+res.skipped.length+' ignoradas.';
  const pending=new Set(res.pending.map(r=>r.line));draftImport=draftImport.filter(r=>pending.has(r.line));if(!draftImport.length)draftImport=null;
  dialog.close();await refresh();tell(importSummary);
 });
}
