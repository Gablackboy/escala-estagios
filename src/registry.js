const directoryKeys=[...REQUIRED_FIELDS,'email'];
function cleanRow(data={}){
 const p=Object.fromEntries(directoryKeys.map(k=>[k,clean(data[k])]));
 p.platoon=REGISTRY_GROUPS.find(t=>fold(t)===fold(p.platoon))||p.platoon;
 p.email=p.email.toLowerCase();p.cpf=cpfText(p.cpf);
 return p;
}
function uniqueKeys(p){
 return {num:canonicalNum(p.num),cpf:/^\d{11}$/.test(p.cpf)?p.cpf:'',email:p.email};
}
const sameId=(a,b,k)=>!!a[k]&&a[k]===b[k];
function reference(p,actor){
 if(!visiblePerson(actor,p))return {label:'Cadastro de outro pelotão',hidden:true};
 return {id:p.id,label:[p.num,p.alias||p.name,p.platoon].filter(Boolean).join(' · '),version:p.version,incomplete:missingFields(p).length>0};
}
function previewRows(actor,current,input,{manual=false}={}){
 if(!editor(actor))denied();
 if(!Array.isArray(input)||!input.length||input.length>500)reject('Envie entre 1 e 500 linhas.');
 const entries=input.map((item,i)=>{
  const data=cleanRow(item.data||item);const target=clean(item.target)||null;
  const previous=target?current.find(p=>p.id===target):null;
  const number=Number.isSafeInteger(item.line)&&item.line>0?item.line:i+2;
  const issues=[],candidates=new Map();
  const issue=(code,field,message,extra={})=>issues.push({code,field,message,original:clean((item.data||item)[field]),...extra});
  if(target&&(!previous||!editTeam(actor,previous.platoon)))denied();
  if(previous&&Number(item.version)!==previous.version)issue('stale','num','O cadastro foi alterado. Reabra o registro.',{blocking:true});
  if(previous&&!manual)for(const k of directoryKeys)if(!data[k])data[k]=previous[k];
  if(!editTeam(actor,data.platoon))issue('scope','platoon','Pelotão fora da sua autorização.',{blocking:true});
  if(previous&&actor.role!=='admin'&&previous.email!==data.email)issue('mail-owner','email','Somente o administrador pode trocar o e-mail de um cadastro existente.',{blocking:true});
  if(!data.name&&!data.num&&!data.email&&!data.cpf)issue('identity','name','Informe um nome, número, CPF ou e-mail para identificar o cadastro.',{blocking:true});
  for(const [k,m] of Object.entries(fieldErrors(data))){
   // Previously stored values remain editable independently; an invalid legacy CPF stays flagged as incomplete.
   if(previous?.[k]===data[k])continue;
   if(k==='cpf'&&/^\d{1,10}$/.test(data.cpf)&&validCPF(data.cpf.padStart(11,'0'))&&!manual){
    issue('zero','cpf','O CPF com zeros à esquerda passou na validação dos dígitos.',{suggestion:formatCPF(data.cpf.padStart(11,'0')),blocking:true});continue;
   }
   const padded=k==='cpf'&&/^\d{1,10}$/.test(data.cpf)?formatCPF(data.cpf.padStart(11,'0')):'';
   issue('invalid-'+k,k,padded?m+' Com zeros à esquerda ('+padded+'), o resultado também é inválido.':m,{blocking:true});
  }
  if(!manual&&data.name&&titleName(data.name)!==data.name&&!['refused','edited'].includes(item.decisions?.name)){
   issue('capitalization','name','Padronização sugerida, preservando os acentos.',{suggestion:titleName(data.name),blocking:true});
  }
  const ids=uniqueKeys(data);
  for(const p of current){
   if(p.id===target)continue;
   const other=uniqueKeys(p);
   for(const k of ['num','cpf','email'])if(sameId(ids,other,k)){
    const ref=reference(p,actor);if(!ref.hidden)candidates.set(p.id,ref);
    issue('existing-'+k,k,'Identificador já presente no cadastro.',{records:[ref],blocking:true});
   }
   if(data.name&&fold(data.name)===fold(p.name)){
    const ref=reference(p,actor);if(!ref.hidden)candidates.set(p.id,ref);
    issue('homonym','name','Mesmo nome completo. Confira se são homônimos.',{records:[ref],blocking:false});
   }
  }
  if(!manual&&previous&&!previous.active)issue('inactive','num','O registro está inativo. A complementação preservará essa situação.',{blocking:false});
  return {line:number,data,previous,target,skip:!!item.skip,decisions:item.decisions||{},issues,candidates:[...candidates.values()],ids};
 });
 for(let i=0;i<entries.length;i++){
  const e=entries[i];if(e.skip)continue;
  for(let j=i+1;j<entries.length;j++){
   const f=entries[j];if(f.skip)continue;
   const pair=(field,code,message,blocking)=>{for(const [x,y] of [[e,f],[f,e]])x.issues.push({code,field,message,original:x.data[field]||'',records:[{label:'Linha '+y.line}],blocking});};
   for(const k of ['num','cpf','email'])if(sameId(e.ids,f.ids,k))pair(k,'batch-'+k,'Identificador repetido nesta planilha.',true);
   if(e.target&&e.target===f.target)pair('num','same-target','Duas linhas tentam atualizar o mesmo cadastro.',true);
   if(e.data.name&&fold(e.data.name)===fold(f.data.name))pair('name','batch-homonym','Nomes iguais na planilha. Podem ser homônimos.',false);
  }
 }
 for(const e of entries){
  e.issues=e.issues.map((issue,index)=>{
   const related=(issue.records||[]).map(r=>r.id||r.label).join('|');
   const key=issue.code+'|'+issue.field+'|'+related+'|'+fold(issue.original);
   const decision=e.decisions[key];
   const ambiguous=issue.code==='homonym'||issue.code==='batch-homonym';
   return {...issue,key,choice:decision||null,blocking:ambiguous?!decision:issue.blocking};
  });
 }
 return entries;
}
const publicPreview=e=>({line:e.line,issues:e.issues,candidates:e.candidates,missing:missingFields(e.data),ready:!e.skip&&!e.issues.some(x=>x.blocking),skip:e.skip,target:e.target});
function registryWrite(db,e){
 const p=e.data,id=e.target||crypto.randomUUID(),c=cpfText(p.cpf),partial=maskedValue(c),previous=e.previous;
 // v1's non-null unique keys are retained. Empty document values have no digits and read back as empty.
 const cpf=partial?'partial:'+id:c||'empty:'+id,num=p.num||'empty:'+id;
 if(previous)return stmt(db,'UPDATE people SET platoon=?,num=?,name=?,alias=?,cpf=?,rg=?,masked_cpf=?,email=?,version=version+1 WHERE id=? AND version=?',p.platoon,num,p.name,p.alias,cpf,p.rg,partial?c:null,p.email||null,id,previous.version);
 return stmt(db,'INSERT INTO people(id,platoon,num,name,alias,cpf,rg,masked_cpf,email) VALUES (?,?,?,?,?,?,?,?,?)',id,p.platoon,num,p.name,p.alias,cpf,p.rg,partial?c:null,p.email||null);
}
async function registryRequest(db,actor,body,mode){
 if(!editor(actor))denied();
 const current=await directory(db),manual=mode==='manual'||mode==='manual-preview';
 const entries=previewRows(actor,current,body.rows,{manual});
 if(mode==='preview'||mode==='manual-preview')return {rows:entries.map(publicPreview)};
 const ready=entries.filter(e=>publicPreview(e).ready);
 if(manual&&ready.length!==entries.length){
  const errors=entries.flatMap(e=>e.issues.filter(i=>i.blocking));
  if(errors.some(e=>e.code==='scope'||e.code==='mail-owner'))denied();
  reject(errors[0]?.message||'Revise o cadastro.',errors.some(i=>i.code.includes('existing')||i.code==='stale')?409:400);
 }
 const ops=[];
 for(const e of ready){
  if(e.previous){
   ops.push(expect(db,'EXISTS(SELECT 1 FROM people WHERE id=? AND version=?)',e.target,e.previous.version));
   if(e.previous.platoon!==e.data.platoon){
    const {roster}=await rosterData(db);
    const incompatible=roster.filter(s=>s.day>=localDay()&&(e.data.platoon==='Coordenação'||(s.team&&s.team!==e.data.platoon))).map(s=>s.key);
    ops.push(expect(db,'NOT EXISTS(SELECT 1 FROM assignments WHERE person=? AND cancelled=0 AND slot IN (SELECT jsonb_array_elements_text(?::jsonb)))',e.target,JSON.stringify(incompatible)));
   }
  }
  ops.push(registryWrite(db,e));
 }
 if(ops.length)await mutate(db,actor,ops,{},body.reason);
 return {created:ready.filter(x=>!x.target).length,updated:ready.filter(x=>x.target).length,incomplete:ready.filter(x=>missingFields(x.data).length).length,
  accepted:entries.reduce((n,e)=>n+Object.values(e.decisions).filter(d=>d==='accepted').length,0),
  refused:entries.reduce((n,e)=>n+Object.values(e.decisions).filter(d=>d==='refused').length,0),
  pendingIssues:entries.filter(e=>!e.skip).reduce((count,e)=>count+e.issues.filter(i=>i.blocking).length,0),
  saved:ready.map(e=>e.line),pending:entries.filter(e=>!e.skip&&!publicPreview(e).ready).map(publicPreview),skipped:entries.filter(e=>e.skip).map(e=>e.line)};
}
async function changeStatus(db,actor,body){
 if(!editor(actor))denied();
 const p=await one(db,'SELECT * FROM people WHERE id=?',clean(body.id));
 if(!p||!editTeam(actor,p.platoon))denied();
 if(typeof body.active!=='boolean'||body.confirm!==true)reject('Confirme a alteração da situação do militar.');
 const guard=expect(db,'EXISTS(SELECT 1 FROM people WHERE id=? AND version=?)',p.id,Number(body.version));
 await mutate(db,actor,[guard,stmt(db,'UPDATE people SET active=?,version=version+1 WHERE id=?',Number(body.active),p.id)],{},body.reason);
 return {ok:true};
}
async function manageAccess(db,actor,body){
 if(actor.role!=='admin')denied();
 const p=await one(db,'SELECT * FROM people WHERE id=?',clean(body.id));if(!p)reject('Cadastro não encontrado.',404);
 const guard=expect(db,'EXISTS(SELECT 1 FROM people WHERE id=? AND version=?)',p.id,Number(body.version));
 const ops=[guard];const op=body.op;
 if(op==='role'){
  if(p.platoon==='Coordenação')reject('A Coordenação recebe automaticamente o perfil Auditor.');
  if(!['viewer','scheduler','auditor'].includes(body.role))reject('Perfil inválido.');
  const scopes=body.role==='scheduler'?[...new Set(body.scopes||[])]:[];
  if(body.role==='scheduler'&&(!scopes.length||scopes.some(t=>!TEAMS.includes(t))))reject('Selecione os pelotões do escalante.');
  ops.push(stmt(db,'UPDATE people SET role=?,scopes=?,version=version+1 WHERE id=?',body.role,JSON.stringify(scopes),p.id));
 }else if(op==='email'||op==='unlink'){
  const email=op==='unlink'?'':clean(body.email).toLowerCase();
  if(email&&!official(email))reject('Informe um e-mail funcional válido.');
  ops.push(stmt(db,'UPDATE people SET email=?,version=version+1 WHERE id=?',email||null,p.id));
 }else if(op==='enable'||op==='disable'){
  ops.push(stmt(db,'UPDATE people SET access_enabled=?,version=version+1 WHERE id=?',Number(op==='enable'),p.id));
 }else reject('Operação de acesso inválida.');
 await mutate(db,actor,ops,{},body.reason);
 return {ok:true};
}
