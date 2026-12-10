const platoons=['Alfa','Bravo','Charlie','Delta','Echo'];
const units=[
[1,'Bairro Alto',2,'ABTR ABTR AA'],[1,'Boqueirão',3,'ABTR ABTR AA'],[1,'Centro',1,'ABTR ABTR AA'],[1,'CIC',2,'ABTR ABTR'],[1,'Pilarzinho',4,'ABTR ABTR'],[1,'Santa Felicidade',5,'ABTR ABTR AA'],
[6,'Afonso Pena',4,'ABTR AA AA'],[6,'Piên',0,'ABTR AA'],[6,'Araucária – Thomaz Coelho',1,'ABTR'],[6,'Araucária – Cachoeira',3,'AA'],[6,'Rio Negro',0,'ABTR AA'],[6,'Lapa',0,'ABTR AA'],[6,'Fazenda Rio Grande',1,'ABTR AA'],[6,'Pinhais',3,'ABTR AA'],[6,'Piraquara',5,'ABTR AA'],
[7,'São Gabriel',5,'AA'],[7,'Campina Grande do Sul',4,'AA'],[7,'Campo Largo',2,'AA'],[7,'Almirante Tamandaré',1,'AA']];
const interior='EEDA CBEA DABC EDCA DBAC CBBD ABEE ACBD BDEC BDAC DCEB BECA ABCD DACB CEAD'.split(' ');
const codes='ABCDE';
const cob='19,17,DEA 20,12,CDA 20,18,ABE 24,17,CEB 24,23,CDA 25,12,ABE 25,18,DEB 25,23,CDA 26,12,CEA 26,18,CDB 26,23,BDE 27,12,CDB 27,18,AEC 28,12,ABD 28,23,BEC 30,18,CDE 31,12,ACD 31,17,BCD 31,23,AEB 01,07,ADE 01,12,BEC 02,17,AEC 02,23,ABD 03,12,BEC 03,18,ABD'.split(' ');
const days=['2026-12-12','2026-12-13',...Array.from({length:16},(_,i)=>new Date(Date.UTC(2026,11,19+i)).toISOString().slice(0,10))];
const slots=[];
function add(day,board,bbm,unit,type,team,key){slots.push({day,board,bbm,unit,type,team,key:day+'_'+key})}
for(const day of days){
 const idx=days.indexOf(day)-2, offset=idx<0?1:(3+idx)%5;
 units.forEach(([bbm,unit,group,types],u)=>types.split(' ').forEach((type,i)=>{
 let team=group?platoons[(group-1-offset+10)%5]:'';
 const inside=['Rio Negro','Lapa'].includes(unit);
 if(inside&&interior[idx]) team=platoons[codes.indexOf(interior[idx][(unit==='Lapa'?2:0)+i])];
 if(inside&&!interior[idx])return;
 add(day,inside?'Interior':'Operacional',bbm,unit,type,team,'u'+u+'_'+i);
 }));
}
for(const entry of cob){const [d,h,teams]=entry.split(','),day=(+d<10?'2027-01-':'2026-12-')+d;
 [...teams].forEach((t,i)=>add(day,'COBOM',0,h+'h–'+String((+h+6)%24).padStart(2,'0')+'h',i===2?'SOB':'SV',platoons[codes.indexOf(t)],'c'+h+'_'+i));}

// Período do quadro de serviço GOST do pelotão Echo.
for(let offset=0;offset<35;offset++){
 const day=new Date(Date.UTC(2026,11,1+offset)).toISOString().slice(0,10);
 for(let position=1;position<=4;position++){
  add(day,'GOST',null,'08h às 08h do dia seguinte','Posto '+position,'Echo','gost_'+position);
 }
}

const nightShifts={10:10,11:13,14:10,15:10,16:10,17:10,18:13};
const fixedHours=Object.fromEntries(days.map(d=>[d,24]));
const nightUnits=[[1,'Boqueirão'],[1,'Centro'],[1,'Portão'],[6,'Afonso Pena'],[6,'Piraquara']];
for(const [date,hours] of Object.entries(nightShifts)){
 const day='2026-12-'+date;
 days.push(day);
 fixedHours[day]=hours;
 for(const [bbm,unit] of nightUnits){
  for(const vehicle of ['ABTR','AA']){
   add(day,'Operacional',bbm,unit,vehicle,'','extra_'+unit+'_'+vehicle);
  }
 }
}
days.sort();

const HTML="<!doctype html><html lang=\"pt-BR\" data-theme=\"dark\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><script>try{if(localStorage.getItem(\"escala-theme\")===\"light\")document.documentElement.dataset.theme=\"light\"}catch{}</script><title>Escala CFP · Estágio operacional</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f6f7;color:#142938;font:16px/1.5 \"Inter\",Arial,sans-serif}header{background:#152b3a;color:white;border-bottom:4px solid #c94f37}.wrap{max-width:1180px;margin:auto;padding:0 24px}.mast{display:flex;align-items:center;justify-content:space-between;min-height:72px}.mast b{font-size:24px;letter-spacing:-1px}.mark{color:#ffbd9f;padding-right:8px}.mast span:not(.mark){font-size:14px;color:#d6e3e8}main{padding-bottom:60px!important}h1{font-size:clamp(32px,5vw,52px);letter-spacing:-.055em;line-height:1.05;margin:38px 0 10px}h2{font-size:22px;letter-spacing:-.035em;margin:0 0 16px}p{color:#536574}.meta,small{color:#566a76}.nav,.tabs,.controls,.line{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.nav{margin:26px 0;border-bottom:1px solid #bcc8ce}.nav button{background:none;color:#485b67;border-radius:0;padding:12px;border-bottom:3px solid transparent}.nav .on{border-color:#b14631;color:#902f23}.controls{justify-content:space-between;margin:18px 0}.tabs button{background:#e1e7ea;color:#233a47}.tabs .on{background:#16384a;color:white}button,.action{font:inherit;font-weight:600;border:0;border-radius:7px;background:#174558;color:white;padding:10px 15px;cursor:pointer;text-decoration:none}button:disabled{opacity:.5}input,select{font:inherit;color:inherit;border:1px solid #b8c6cc;border-radius:6px;background:white;padding:9px;max-width:100%}label{display:grid;gap:5px;font-weight:600}section,.panel{background:white;border:1px solid #cfdbdf;border-radius:12px;padding:20px;margin:14px 0}section h2{margin-bottom:5px}.row{display:grid;grid-template-columns:85px minmax(90px,1fr) minmax(150px,2fr);align-items:center;gap:10px;border-top:1px solid #dde4e8;padding:10px 0}.chip{width:fit-content;border-radius:5px;padding:3px 9px;font-size:14px;font-weight:bold}.Alfa{background:#f6cdca}.Bravo{background:#ffebb1}.Charlie{background:#d3e9cd}.Delta{background:#dde0e1}.Echo{background:#d5e5fb}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.grid+button,form button{margin-top:16px}.dates{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.dates label{display:flex;align-items:center;gap:5px;border:1px solid #ccd7dd;border-radius:5px;padding:5px 10px}#msg:not(:empty){position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#142e3e;color:white;padding:12px 20px;border-radius:8px;max-width:94%;width:max-content}.login{max-width:550px;margin:9vh auto}.login p{margin:18px 0 28px}.item{padding:9px 0;border-bottom:1px solid #dbe3e6}.item button{margin-left:8px}.numbers{color:#a23b29;font-weight:700}.eyebrow{color:#6d4236;letter-spacing:.12em;font-size:13px;font-weight:bold;text-transform:uppercase}.hero{margin-top:32px}.hero h1{margin-top:8px}.summary{display:flex;justify-content:space-between;align-items:center;gap:12px}@media(max-width:600px){.wrap{padding:0 14px}.mast span:not(.mark){max-width:140px;text-align:right}.nav{gap:0}.nav button{padding:9px}.row{grid-template-columns:68px 1fr}.row select,.row .assigned{grid-column:1/-1;width:100%}.controls{align-items:flex-start}section{padding:14px}.summary{align-items:flex-start}}\n#theme{background:transparent;color:#fff;border:1px solid #839ba7;font-size:14px;white-space:nowrap}.mast{gap:16px}.mast>span{margin-left:auto}.team-picker{font-size:14px;width:fit-content;max-width:100%;margin:6px 0}.team-picker select{width:100%;min-width:0}.row select{min-width:0}\nhtml[data-theme=dark]{color-scheme:dark;background:#0e1820}\n[data-theme=dark] body{background:#0e1820;color:#e7f0f3}\n[data-theme=dark] section,[data-theme=dark] .panel{background:#192933;border-color:#344b58}\n[data-theme=dark] input,[data-theme=dark] select{background:#101e27;color:#edf5f7;border-color:#516b79}\n[data-theme=dark] p,[data-theme=dark] small,[data-theme=dark] .meta,[data-theme=dark] .nav button{color:#b9cbd4}\n[data-theme=dark] .nav .on,[data-theme=dark] .numbers,[data-theme=dark] .eyebrow{color:#ffad91}\n[data-theme=dark] .row,[data-theme=dark] .item,[data-theme=dark] .nav{border-color:#39505b}\n[data-theme=dark] a{color:#8dd8fc}\n[data-theme=dark] .chip{color:#142938}[data-theme=dark] .chip:not(.Alfa,.Bravo,.Charlie,.Delta,.Echo){color:#d4e4ec}\n[data-theme=dark] .tabs button{color:#d3e2e9;background:#263b48}[data-theme=dark] .tabs .on{color:#08232f;background:#a2d8e5}\n@media(max-width:600px){.mast>span{display:none}.row .team-picker{width:100%}}\n</style><body><header><div class=\"wrap mast\"><b><span class=\"mark\">✚</span> Escala CFP</b><span>Corpo de Bombeiros Militar do Paraná</span><button id=\"theme\" type=\"button\">☀ Modo claro</button></div></header><main class=\"wrap\"><div id=\"app\"><h1>Escalas de estágio</h1><p>Verificando acesso…</p></div><div id=\"msg\" role=\"status\"></div></main><script type=\"module\">const columns=['Pelotão','Número de aluno','Nome completo','Nome de Guerra','CPF','RG'];\nconst normalize=s=>String(s||'').trim().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();\nfunction csv(text){\n const sep=text.split(/\\r?\\n/)[0].includes(';')?';':',',rows=[];let row=[],value='',quoted=false;\n for(let i=0;i<text.length;i++){const c=text[i];\n if(c==='\"'){if(quoted&&text[i+1]==='\"'){value+='\"';i++}else quoted=!quoted}\n else if(!quoted&&c===sep){row.push(value);value=''}\n else if(!quoted&&c==='\\n'){row.push(value.trimEnd());rows.push(row);row=[];value=''}else value+=c}\n if(quoted)throw Error('Aspas sem fechamento no CSV.');row.push(value.trimEnd());rows.push(row);return rows\n}\nasync function workbook(file){\n if(file.size>8e6)throw Error('Limite de 8 MB por planilha.');\n if(!/\\.xlsx$/i.test(file.name))return csv((await file.text()).replace(/^\\ufeff/,''));\n const buf=await file.arrayBuffer(),v=new DataView(buf),u=new Uint8Array(buf),dec=new TextDecoder();\n let end=u.length-22;while(end>=0&&v.getUint32(end,true)!==0x06054b50)end--;if(end<0)throw Error('Arquivo XLSX inválido.');\n const entries=new Map();let offset=v.getUint32(end+16,true);\n for(let i=0;i<v.getUint16(end+10,true);i++){let len=v.getUint16(offset+28,true);\n const name=dec.decode(u.subarray(offset+46,offset+46+len));entries.set(name,offset);offset+=46+len+v.getUint16(offset+30,true)+v.getUint16(offset+32,true)}\n async function xml(name){\n const p=entries.get(name);if(p===undefined)return null;\n if(v.getUint32(p+24,true)>15e6)throw Error('Planilha muito grande.');\n const local=v.getUint32(p+42,true),start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true),blob=new Blob([u.subarray(start,start+v.getUint32(p+20,true))]);\n const str=v.getUint16(p+10,true)===0?await blob.text():await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();\n return new DOMParser().parseFromString(str,'application/xml')}\n const sheetName=[...entries.keys()].find(k=>/^xl\\/worksheets\\/sheet\\d+\\.xml$/.test(k));\n const sheet=await xml(sheetName),strings=await xml('xl/sharedStrings.xml');if(!sheet)throw Error('A planilha não contém uma aba.');\n const shared=Array.from(strings?.getElementsByTagName('si')||[],n=>n.textContent);\n return Array.from(sheet.getElementsByTagName('row'),row=>{const a=[];for(const c of row.getElementsByTagName('c')){\n const letters=c.getAttribute('r').replace(/\\d/g,''),i=[...letters].reduce((s,x)=>s*26+x.charCodeAt(0)-64,0)-1;\n const value=c.getElementsByTagName('v')[0]?.textContent||'';a[i]=c.getAttribute('t')==='s'?shared[+value]:c.getAttribute('t')==='inlineStr'?c.textContent:value}return a})\n}\n\nconst themeButton=document.querySelector('#theme');\nfunction showTheme(){\n const dark=document.documentElement.dataset.theme!=='light';\n themeButton.textContent=dark?'☀ Modo claro':'☾ Modo escuro';\n}\nthemeButton.onclick=()=>{\n const theme=document.documentElement.dataset.theme==='light'?'dark':'light';\n document.documentElement.dataset.theme=theme;\n try{localStorage.setItem('escala-theme',theme)}catch{}\n showTheme();\n};\nshowTheme();\nconst app=document.querySelector('#app'),msg=document.querySelector('#msg');\nlet state,view='Escalas',board='Operacional',day='2026-12-10',filter='Todos',selection=new Set(),scopeDates='all';\nconst esc=v=>String(v??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c]);\nconst date=d=>d.slice(8)+'/'+d.slice(5,7);\nconst option=(v,t,on=false)=>'<option value=\"'+esc(v)+'\" '+(on?'selected':'')+'>'+esc(t)+'</option>';\nfunction tell(m){msg.textContent=m;clearTimeout(tell.timer);tell.timer=setTimeout(()=>msg.textContent='',6500)}\nasync function api(path,data){const r=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});const j=await r.json();if(!r.ok)throw Object.assign(Error(j.error||'Falha ao acessar os dados.'),{details:j});return j}\nasync function refresh(){state=await api('state');render()}\nconst teams=()=>state.isAdmin?state.platoons:[state.scope];\nfunction render(){\n const views=['Escalas','Militares','Exportar PDFs',...(state.isAdmin?['Acessos']:[])];\n app.innerHTML='<div class=\"hero\"><span class=\"eyebrow\">CFP · Estágio operacional</span><h1>'+({'Escalas':'Quadro de escalas','Militares':'Cadastro de militares','Exportar PDFs':'Exportar escalas','Acessos':'Acessos dos escalantes'})[view]+'</h1><span class=\"meta\">'+esc(state.email)+' · '+(state.isAdmin?'Administrador':'Pelotão '+state.scope)+'</span> · <a target=\"_top\" href=\"/signout-with-chatgpt?return_to=/\">Sair</a></div><nav class=\"nav\">'+views.map(v=>'<button data-view=\"'+v+'\" class=\"'+(view===v?'on':'')+'\">'+v+(v==='Acessos'&&state.pending.length?' ('+state.pending.length+')':'')+'</button>').join('')+'</nav><div id=\"body\"></div>';\n app.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render()});\n ({Escalas:roster,Militares:people,'Exportar PDFs':exportsUI,Acessos:access})[view]();\n}\nconst body=()=>app.querySelector('#body');\nfunction teamPicker(slot,unit=false){\n const label=unit?'Atribuir todas as vagas da unidade':'Pelotão da vaga '+slot.type;\n return '<label class=\"team-picker\">'+label+'<select data-team=\"'+esc(slot.key)+'\" data-unit=\"'+(unit?'1':'0')+'\">'+(unit?'<option selected disabled>Selecionar pelotão</option>':'')+option('','Sem pelotão designado',!unit&&!slot.team)+state.platoons.map(t=>option(t,t,!unit&&slot.team===t)).join('')+'</select></label>';\n}\nfunction roster(){\n const available=[...new Set(state.slots.filter(s=>s.board===board).map(s=>s.day))].sort();if(!available.includes(day))day=available[0];\n const rows=state.slots.filter(s=>s.day===day&&s.board===board&&(filter==='Todos'||s.team===filter));\n const shift=board==='Operacional'&&state.fixedHours[day]<24?(state.fixedHours[day]===10?' · 19h às 05h':' · 19h às 08h'):'';\n const assigned=new Map(state.assigned.map(a=>[a.slot,a]));\n body().innerHTML='<div class=\"controls\"><div class=\"tabs\">'+['Operacional','Interior','COBOM','GOST'].map(t=>'<button data-board=\"'+t+'\" class=\"'+(t===board?'on':'')+'\">'+(t==='Interior'?'Rio Negro e Lapa':t)+'</button>').join('')+'</div><div class=\"line\"><label>Data<select id=\"day\">'+available.map(d=>option(d,date(d),day===d)).join('')+'</select></label><label>Pelotão<select id=\"filter\">'+['Todos',...state.platoons].map(t=>option(t,t,t===filter)).join('')+'</select></label></div></div><div class=\"summary\"><h2>'+date(day)+' · '+(board==='Interior'?'Rio Negro e Lapa':board)+shift+'</h2><span class=\"numbers\">'+rows.filter(s=>assigned.has(s.key)).length+' de '+rows.length+' preenchidas</span></div>'+\n [...new Set(rows.map(s=>s.unit))].map(unit=>{let group=rows.filter(s=>s.unit===unit);\n return '<section><h2>'+esc(unit)+'</h2><small>'+(group[0].bbm?group[0].bbm+'º BBM':board==='GOST'?'Plantão GOST · 24 horas':'Turno COBOM')+'</small>'+(state.isAdmin&&group[0].bbm?teamPicker(group[0],true):'')+group.map(s=>{const a=assigned.get(s.key),allowed=state.isAdmin||(s.team===state.scope&&(!a||a.platoon===state.scope));\n return '<div class=\"row\"><b>'+s.type+'</b>'+(state.isAdmin&&s.bbm?teamPicker(s):'<span class=\"chip '+esc(s.team)+'\">'+esc(s.team||'Sem pelotão designado')+'</span>')+(allowed?'<select aria-label=\"'+esc(unit+' '+s.type+' '+s.team)+'\" data-slot=\"'+s.key+'\" data-old=\"'+esc(a?.id)+'\">'+option('','Vaga em branco')+state.people.filter(p=>!s.team||p.platoon===s.team).map(p=>option(p.id,p.num+' · '+p.alias,p.id===a?.id)).join('')+'</select>':'<span class=\"assigned\">'+esc(a?.alias||'Em branco')+'</span>')+'</div>'}).join('')+'</section>'}).join('')+(!rows.length?'<p>Nenhuma vaga para este filtro.</p>':'');\n body().querySelectorAll('[data-board]').forEach(b=>b.onclick=()=>{board=b.dataset.board;roster()});document.querySelector('#day').onchange=e=>{day=e.target.value;roster()};document.querySelector('#filter').onchange=e=>{filter=e.target.value;roster()};\n body().querySelectorAll('[data-team]').forEach(el=>el.onchange=async()=>{el.disabled=true;try{await api('team',{key:el.dataset.team,unit:el.dataset.unit==='1',team:el.value});tell('Pelotão atualizado.')}catch(e){tell(e.message)}await refresh()});\n body().querySelectorAll('[data-slot]').forEach(el=>el.onchange=async()=>{el.disabled=true;try{await api('assign',{key:el.dataset.slot,person:el.value,old:el.dataset.old});await refresh();tell('Escala salva.')}catch(e){tell(e.message);await refresh()}});\n}\nconst teamSelect='<label>Pelotão<select name=\"platoon\">';\nconst keys=['platoon','num','name','alias','cpf','rg'];\nfunction people(){\n body().innerHTML='<section><h2>Cadastrar militar</h2><form id=\"person\"><div class=\"grid\">'+teamSelect+teams().map(t=>option(t,t)).join('')+'</select></label>'+keys.slice(1).map((k,i)=>'<label>'+columns[i+1]+'<input required name=\"'+k+'\" maxlength=\"150\" '+(k==='num'?'inputmode=\"numeric\"':k==='cpf'?'placeholder=\"000.XXX.XXX-00 ou CPF completo\"':'')+'></label>').join('')+'</div><button>Cadastrar</button></form></section><section><h2>Importar planilha</h2><p>Use a primeira aba do XLSX ou um CSV com as seis colunas do modelo. Formate CPF e RG como texto para preservar os zeros iniciais.</p><div class=\"line\"><input type=\"file\" id=\"file\" accept=\".xlsx,.csv\"><button id=\"import\">Importar militares</button><a id=\"model\" download=\"Modelo-militares.csv\">Baixar modelo CSV</a></div></section><section><h2>Militares cadastrados · '+state.people.length+'</h2><input id=\"search\" placeholder=\"Buscar por número ou nome\"><div id=\"list\"></div></section>';\n const list=()=>{let q=normalize(document.querySelector('#search').value);document.querySelector('#list').innerHTML=state.people.filter(p=>normalize([p.num,p.name,p.alias,p.platoon].join(' ')).includes(q)).map(p=>'<div class=\"item\"><b>'+esc(p.num+' · '+p.alias)+'</b> · '+esc(p.platoon)+'<br>'+esc(p.name)+'</div>').join('')};list();document.querySelector('#search').oninput=list;\n document.querySelector('#model').href='data:text/csv;charset=utf-8,'+encodeURIComponent('\\ufeff'+columns.join(';')+'\\r\\n');\n document.querySelector('#person').onsubmit=async e=>{e.preventDefault();await action(e.submitter,async()=>{await api('people',{rows:[Object.fromEntries(new FormData(e.target))]});await refresh();tell('Militar cadastrado.')})};\n document.querySelector('#import').onclick=e=>action(e.target,async()=>{const file=document.querySelector('#file').files[0];if(!file)throw Error('Selecione a planilha.');const [head,...lines]=await workbook(file);const idx=columns.map(c=>head.map(normalize).indexOf(normalize(c)));if(idx.includes(-1))throw Error('Os cabeçalhos precisam corresponder ao modelo.');\n const rows=lines.filter(r=>r.some(v=>String(v).trim())).map(line=>{const r=Object.fromEntries(keys.map((k,i)=>[k,line[idx[i]]||'']));r.platoon=state.platoons.find(t=>normalize(t)===normalize(r.platoon))||r.platoon;return r});\n await api('people',{rows});await refresh();tell(rows.length+' militares cadastrados.')});\n}\nasync function action(b,f){b.disabled=true;try{await f()}catch(e){tell(e.message)}finally{b.disabled=false}}\nfunction exportsUI(){\n body().innerHTML='<section><h2>Período da escala</h2><div class=\"tabs\">'+['all','specific'].map((m,i)=>'<button data-mode=\"'+m+'\" class=\"'+(scopeDates===m?'on':'')+'\">'+['Todos os dias','Dias específicos'][i]+'</button>').join('')+'</div>'+(scopeDates==='specific'?'<div class=\"dates\">'+state.days.map(d=>'<label><input type=\"checkbox\" value=\"'+d+'\" '+(selection.has(d)?'checked':'')+'>'+date(d)+'</label>').join('')+'</div>':'')+'</section><section><h2>Arquivos por batalhão e COBOM</h2><p>As vagas em aberto saem com os campos de nome e documento em branco.</p><div class=\"line\">'+[1,6,7].map(n=>'<button data-bbm=\"'+n+'\">Baixar '+n+'º BBM</button>').join('')+'<button data-bbm=\"cobom\">Baixar COBOM</button></div></section>';\n if(state.isAdmin){body().insertAdjacentHTML('beforeend','<section><h2>Carga horária do estágio</h2><p>Informe a duração confirmada para constar no cabeçalho e na coluna Plantão do PDF.</p><form id=\"duration\"><div class=\"line\"><label>Data<select name=\"day\">'+state.days.map(d=>option(d,date(d),d===day)).join('')+'</select></label><label>Horas<input type=\"number\" min=\"1\" max=\"24\" required name=\"hours\"></label><button>Salvar duração</button></div></form></section>');const f=document.querySelector('#duration');const load=()=>{f.hours.value=state.durations[f.day.value]||'';f.hours.disabled=!!state.fixedHours[f.day.value];f.querySelector('button').disabled=f.hours.disabled};f.day.onchange=load;load();f.onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{const d=f.day.value,h=Number(f.hours.value);await api('duration',{day:d,hours:h});state.durations[d]=h;tell('Carga horária salva.')})}}\n body().querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{scopeDates=b.dataset.mode;exportsUI()});\n body().querySelectorAll('input[type=checkbox]').forEach(b=>b.onchange=()=>b.checked?selection.add(b.value):selection.delete(b.value));\n body().querySelectorAll('[data-bbm]').forEach(b=>b.onclick=()=>{let ds=scopeDates==='all'?state.days:[...selection];if(b.dataset.bbm==='cobom'){ds=ds.filter(d=>state.slots.some(s=>s.board==='COBOM'&&s.day===d));if(!ds.length)return tell('Nenhum turno do COBOM nas datas selecionadas.');}if(!ds.length)return tell('Selecione ao menos uma data.');if(b.dataset.bbm!=='cobom'){ds=ds.filter(d=>state.slots.some(s=>s.bbm===Number(b.dataset.bbm)&&s.day===d));if(!ds.length)return tell('Este batalhão não tem vagas nas datas selecionadas.');}location.href='/api/pdf?bbm='+b.dataset.bbm+'&days='+ds.join(',')});\n}\nfunction access(){\n body().innerHTML='<section><h2>Liberar escalante</h2><form><div class=\"grid\"><label>E-mail funcional<input required type=\"email\" name=\"email\" placeholder=\"nome@cbm.pr.gov.br\"></label>'+teamSelect+state.platoons.map(t=>option(t,t)).join('')+'</select></label></div><button>Liberar acesso</button></form></section><section><h2>Escalantes autorizados</h2>'+state.access.map(a=>'<div class=\"item\">'+esc(a.email)+' · '+esc(a.platoon)+' <button data-email=\"'+esc(a.email)+'\">Revogar</button></div>').join('')+'</section>';\n if(state.pending.length){body().insertAdjacentHTML('afterbegin','<section><h2>Pedidos aguardando aprovação</h2>'+state.pending.map(r=>'<div class=\"item\"><b>'+esc(r.email)+'</b> <button data-review=\"'+esc(r.email)+'\">Revisar pedido</button> <button data-email=\"'+esc(r.email)+'\">Negar</button></div>').join('')+'</section>');body().querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>{const f=body().querySelector('form');f.elements.email.value=b.dataset.review;f.elements.platoon.focus()})}\n body().querySelector('form').onsubmit=e=>{e.preventDefault();action(e.submitter,async()=>{await api('access',Object.fromEntries(new FormData(e.target)));await refresh();tell('Acesso liberado.')})};\n body().querySelectorAll('[data-email]').forEach(b=>b.onclick=()=>{if(confirm('Revogar acesso de '+b.dataset.email+'?'))action(b,async()=>{await api('access',{email:b.dataset.email,remove:true});await refresh()})});\n}\nrefresh().catch(e=>{\n const code=e.details?.code, pending=code==='pending';\n const notify=pending?'mailto:admin@cbm.pr.gov.br?subject='+encodeURIComponent('Pedido de acesso ao Escala CFP')+'&body='+encodeURIComponent('Solicito acesso para '+e.details.email+'. Meu pelotão: '):'';\n const login=code==='signin'?'<p>Escalantes: escolha Continuar com Google e use o e-mail funcional. Administrador: use a mesma conta desta conversa.</p><a class=\"action\" target=\"_top\" href=\"/signin-with-chatgpt?return_to=/\">Entrar</a>':'';\n app.innerHTML='<section class=\"login\"><span class=\"eyebrow\">Área dos escalantes</span><h1>'+ (pending?'Pedido registrado':'Escala CFP')+'</h1><p>'+esc(e.message)+'</p>'+login+(pending?'<p>Seu pedido já aparece em Acessos. Você também pode avisar o administrador por e-mail.</p><a class=\"action\" href=\"'+esc(notify)+'\">Avisar por e-mail</a> ':'')+(code&&code!=='signin'?'<a target=\"_top\" href=\"/signout-with-chatgpt?return_to=/\">Trocar conta</a>':'')+'</section>';\n});\n</script></body></html>\n";
const echoEmail='echo@cbm.pr.gov.br';
const ownerHash='bbd46dbe71615954920cde951a3834cc7ac48eb56545256bb122835313301504';
async function isOwner(email){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===ownerHash;
}
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
function json(data,status=200){return Response.json(data,{status,headers})}
const clean=v=>String(v??'').trim().normalize('NFC');
function fail(message){throw new Error(message)}
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname;
 if(path==='/')return new Response(HTML,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 const email=clean(req.headers.get('oai-authenticated-user-email')).toLowerCase(),uid=req.headers.get('oai-authenticated-user-id');
 if(!uid||!email)return json({error:'Entre para acessar as escalas.',code:'signin'},401);
 const db=env.DB,isAdmin=await isOwner(email);
 if(!isAdmin&&!email.endsWith('@cbm.pr.gov.br'))return json({error:'Entre com a sua conta funcional @cbm.pr.gov.br.',code:'domain'},403);
 let scope=isAdmin?'Todos':(await db.prepare('SELECT platoon FROM access WHERE email=?').bind(email).first())?.platoon;
 if(!scope){
  const request=await db.prepare('SELECT status FROM access_requests WHERE email=?').bind(email).first();
  if(email===echoEmail&&!request)scope='Echo';
  else{
   if(path==='/api/state'&&req.method==='GET'&&!request)await db.prepare('INSERT OR IGNORE INTO access_requests(email) VALUES (?)').bind(email).run();
   const denied=request?.status==='denied';
   return json({error:denied?'Acesso não autorizado.':'Seu pedido está aguardando a aprovação do administrador.',code:denied?'denied':'pending',email},403);
  }
 }
 const teamRows=(await db.prepare('SELECT slot,team FROM slot_teams').all()).results;
 const overrides=new Map(teamRows.map(r=>[r.slot,r.team]));
 const roster=slots.map(s=>overrides.has(s.key)?{...s,team:overrides.get(s.key)}:s);
 const can=t=>isAdmin||t===scope;
 if(path==='/api/state'&&req.method==='GET'){
 const people=(await (isAdmin?db.prepare('SELECT id,platoon,num,name,alias,COALESCE(masked_cpf,cpf) AS cpf,rg FROM people'):db.prepare('SELECT id,platoon,num,name,alias,COALESCE(masked_cpf,cpf) AS cpf,rg FROM people WHERE platoon=?').bind(scope)).all()).results;
 const assigned=(await db.prepare('SELECT a.slot,p.id,p.alias,p.platoon FROM assignments a JOIN people p ON p.id=a.person').all()).results;
 const durations=Object.fromEntries((await db.prepare('SELECT day,hours FROM duration').all()).results.map(r=>[r.day,r.hours]));
 Object.assign(durations,fixedHours);
 const pending=isAdmin?(await db.prepare("SELECT email,created FROM access_requests WHERE status='pending' ORDER BY created").all()).results:[];
 const granted=isAdmin?(await db.prepare('SELECT * FROM access ORDER BY email').all()).results:[];
 if(isAdmin&&!granted.some(a=>a.email===echoEmail)&&!await db.prepare('SELECT email FROM access_requests WHERE email=?').bind(echoEmail).first())granted.push({email:echoEmail,platoon:'Echo'});
 return json({pending,durations,email,isAdmin,scope,days,slots:roster,fixedHours,platoons,people,assigned,access:granted});
 }
 if(path==='/api/pdf'&&req.method==='GET'){
 const chosen=[...new Set((url.searchParams.get('days')||'').split(','))].sort(),bbm=url.searchParams.get('bbm')==='cobom'?0:Number(url.searchParams.get('bbm')||NaN);
 if(![0,1,6,7].includes(bbm)||!chosen.length||chosen.some(d=>!days.includes(d)||(!bbm&&!slots.some(s=>s.board==='COBOM'&&s.day===d))))return json({error:'Seleção inválida.'},400);
 const rows=(await db.prepare('SELECT a.slot,p.name,p.alias,COALESCE(p.masked_cpf,p.cpf) AS cpf,p.rg FROM assignments a JOIN people p ON p.id=a.person').all()).results;
 const durations=Object.fromEntries((await db.prepare('SELECT day,hours FROM duration').all()).results.map(r=>[r.day,r.hours]));
 const validDays=chosen.filter(d=>roster.some(s=>s.day===d&&s.bbm===bbm));
 if(!validDays.length)return json({error:'Sem vagas para o batalhão nas datas selecionadas.'},400);
 const bytes=generatePDF(bbm,validDays,new Map(rows.map(r=>[r.slot,r])),{...durations,...fixedHours},roster);
 return new Response(bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Escala-'+(bbm?bbm+'BBM':'COBOM')+'-'+chosen[0]+'-a-'+chosen.at(-1)+'.pdf"'}});
 }
 if(req.method!=='POST'||req.headers.get('origin')!==url.origin||!(req.headers.get('content-type')||'').startsWith('application/json'))return json({error:'Solicitação inválida.'},403);
 try{
 const body=await req.json();
 if(path==='/api/duration'&&isAdmin){
 if(fixedHours[body.day])fail('Carga horária já definida na escala.');
 if(!days.includes(body.day)||!Number.isInteger(body.hours)||body.hours<1||body.hours>24)fail('Informe uma duração de 1 a 24 horas.');
 await db.prepare('INSERT INTO duration VALUES (?,?) ON CONFLICT(day) DO UPDATE SET hours=excluded.hours').bind(body.day,body.hours).run();
 }else if(path==='/api/team'&&isAdmin){
 const slot=roster.find(s=>s.key===body.key);
 if(!slot||!slot.bbm||(body.team!==''&&!platoons.includes(body.team)))fail('Vaga ou pelotão inválido.');
 const targets=body.unit?roster.filter(s=>s.day===slot.day&&s.bbm===slot.bbm&&s.unit===slot.unit):[slot];
 await db.batch(targets.map(s=>db.prepare('INSERT INTO slot_teams(slot,team) VALUES (?,?) ON CONFLICT(slot) DO UPDATE SET team=excluded.team').bind(s.key,body.team)));
 }else if(path==='/api/access'&&isAdmin){
 const address=clean(body.email).toLowerCase();
 if(!/^[a-z0-9._+-]+@cbm\.pr\.gov\.br$/.test(address))fail('Informe outro e-mail funcional válido.');
 if(body.remove){
 await db.batch([db.prepare('DELETE FROM access WHERE email=?').bind(address),db.prepare("INSERT INTO access_requests(email,status) VALUES (?,'denied') ON CONFLICT(email) DO UPDATE SET status='denied'").bind(address)]);
 }else{
 if(!platoons.includes(body.platoon))fail('Selecione o pelotão.');
 await db.batch([db.prepare('INSERT INTO access VALUES (?,?) ON CONFLICT(email) DO UPDATE SET platoon=excluded.platoon').bind(address,body.platoon),db.prepare('DELETE FROM access_requests WHERE email=?').bind(address)]);
 }
 }else if(path==='/api/people'){
 if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>500)fail('Envie de 1 a 500 militares por importação.');
 const stmts=body.rows.map((r,i)=>{
 const [p,num,name,alias,raw,rg]=['platoon','num','name','alias','cpf','rg'].map(k=>clean(r[k]));
 const cpf=raw.toUpperCase().replace(/[.\s-]/g,'');
 const masked=/^\d{3}X{6}\d{2}$/.test(cpf);
 if(!can(p)||!platoons.includes(p)||!/^\d{1,8}$/.test(num)||!name||!alias||(!masked&&!/^\d{11}$/.test(cpf))||!rg||[name,alias,rg].some(v=>v.length>150))fail('Confira pelotão, número, nomes, CPF e RG no registro '+(i+1)+'.');
 const id=crypto.randomUUID();
 return db.prepare('INSERT INTO people(id,platoon,num,name,alias,cpf,rg,masked_cpf) VALUES (?,?,?,?,?,?,?,?)').bind(id,p,num,name,alias,masked?'partial:'+id:cpf,rg,masked?cpf:null);
 });await db.batch(stmts);
 }else if(path==='/api/assign'){
 const s=roster.find(x=>x.key===body.key);
 if(!s||!can(s.team))return json({error:'Esta vaga não está designada ao seu pelotão.'},403);
 const person=body.person?await db.prepare('SELECT id,platoon,num,name,alias,COALESCE(masked_cpf,cpf) AS cpf,rg FROM people WHERE id=?').bind(body.person).first():null;
 if(body.person&&(!person||!can(person.platoon)||(s.team&&person.platoon!==s.team)))fail('Militar indisponível para esta vaga.');
 const old=clean(body.old);
 // Recheck the effective team in the write in case the administrator changed it.
 const baseTeam=slots.find(slot=>slot.key===s.key).team;
 const eligibility='(?=1 OR COALESCE((SELECT team FROM slot_teams WHERE slot=?),?)=?)';
 const params=[+isAdmin,s.key,baseTeam,scope];
 let op;
 if(!old&&person)op=db.prepare('INSERT OR IGNORE INTO assignments SELECT ?,?,? WHERE '+eligibility).bind(s.key,person.id,s.day,...params);
 else if(old){
 const guard=' WHERE slot=? AND person=? AND EXISTS(SELECT 1 FROM people WHERE id=assignments.person AND (?=1 OR platoon=?)) AND '+eligibility;
 const args=[s.key,old,+isAdmin,scope,...params];
 op=person?db.prepare('UPDATE assignments SET person=?'+guard).bind(person.id,...args):db.prepare('DELETE FROM assignments'+guard).bind(...args);}
 if(op&&!(await op.run()).meta.changes)fail('A vaga foi alterada por outro escalante. Atualize a escala.');
 }else return json({error:'Operação indisponível.'},403);
 return json({ok:true});
 }catch(e){return json({error:/INCOMPATIBLE_TEAM/.test(e.message)?'Há um militar de outro pelotão nessa vaga. Retire a escalação antes de mudar o pelotão.':/constraint|D1_|SQLITE/i.test(e.message)?'Cadastro duplicado ou inválido. Confira CPF e número por pelotão. O lote foi cancelado.':e.message},400)}
}};
function sameDocument(rg,cpf){
 const value=rg.toUpperCase().replace(/[.\s-]/g,'');
 return value===cpf||(cpf.includes('X')&&/^\d{11}$/.test(value)&&value.slice(0,3)===cpf.slice(0,3)&&value.slice(-2)===cpf.slice(-2));
}
function nameParts(name,alias){
 const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const words=[...name.matchAll(/[\p{L}\p{N}]+/gu)];
 const tokens=fold(alias||'').match(/[\p{L}\p{N}]+/gu)||[];
 const runs=[];let w=0,end=0;
 for(const t of tokens){
  while(w<words.length){
   const word=words[w++],full=fold(word[0]);
   if(full!==t&&!(t.length===1&&full.startsWith(t)))continue;
   const start=word.index,part=t.length===1?word[0][0]:word[0];
   runs.push([name.slice(end,start),false],[part,true]);end=start+part.length;break;
  }
 }
 runs.push([name.slice(end),false]);return runs.filter(r=>r[0]);
}
function generatePDF(bbm,chosen,assigned,durations={},roster=slots){
 const objects=[],pages=[];
 function obj(s){objects.push(s);return objects.length}
 obj('<< /Type /Catalog /Pages 2 0 R >>');obj('');
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
 for(const day of chosen){
 const dt=new Date(day+'T12:00:00Z'),fmt=(options)=>dt.toLocaleDateString('pt-BR',{...options,timeZone:'UTC'});
 const selected=roster.filter(s=>s.bbm===bbm&&s.day===day);
 const names=[...new Set(selected.map(s=>s.unit))];
 for(let first=0;first<names.length;first+=5){
 let stream='',y=760;
 function label(str,x,w,baseline,size=10,bold=false){
 const parts=(Array.isArray(str)?str:[[String(str),bold]]).map(([v,b])=>[v.replace(/[–—]/g,'-').replace(/[^\x20-\xff]/g,'?'),b]);
 const width=parts.reduce((sum,[v,b])=>sum+[...v].reduce((total,c)=>total+(fontWidths[+b][c.charCodeAt(0)]||600),0)/1000,0);
 const f=Math.min(size,(w-4)/Math.max(width,0.1)).toFixed(2);
 stream+='BT '+(x+(w-width*f)/2).toFixed(2)+' '+baseline+' Td ';
 for(const [v,b] of parts)stream+='/F'+(b?2:1)+' '+f+' Tf ('+v.replace(/[()\\]/g,'\\$&')+') Tj ';
 stream+='ET\n';
 }
 function rect(x,y,w,h,fill=false){stream+=(fill?'0.85 g ':'')+x+' '+y+' '+w+' '+h+' re '+(fill?'B 0 g':'S')+'\n'}
 label((bbm?'PREVISÃO DE ESCALA DE ESTÁGIO NO '+bbm+'° BBM':'COBOM - ESCALA DE SERVIÇO')+' - CFP ABM - '+fmt({month:'long',year:'numeric'}).replace(' de ',' ').toUpperCase(),17,560,y,11,true);
 label('Data: '+fmt({day:'2-digit',month:'short',year:'2-digit'})+' ('+fmt({weekday:'long'})+')'+(bbm&&durations[day]?' - '+durations[day]+'h':''),17,560,y-22,11,true);y-=53;
 for(const unit of names.slice(first,first+5)){
 const rows=selected.filter(s=>s.unit===unit),xs=bbm?[17,80,121,188,407,577]:[17,95,162,407,577];
 rect(17,y-19,560,19,true);label(unit.toUpperCase(),17,560,y-13,10,true);y-=19;
 ;(bbm?['PLANTÃO','VT','GRAD','NOME COMPLETO','CPF / RG']:['FUNÇÃO','PELOTÃO','NOME COMPLETO','CPF / RG']).forEach((t,i)=>{rect(xs[i],y-18,xs[i+1]-xs[i],18);label(t,xs[i],xs[i+1]-xs[i],y-12,10,true)});y-=18;
 if(bbm)rect(17,y-20*rows.length,63,20*rows.length);if(bbm&&durations[day])label(durations[day]+'H',17,63,y-10*rows.length-3,10,true);
 rows.forEach(s=>{const p=assigned.get(s.key);let doc='';
 if(p){const masked=p.cpf.slice(0,3)+'.XXX.XXX-'+p.cpf.slice(-2);doc=masked+(sameDocument(p.rg,p.cpf)?'':' / '+p.rg)}
 const cells=bbm?[s.type,'Al. Sd. BM',p?nameParts(p.name,p.alias):'',doc]:['Serviço',s.team,p?nameParts(p.name,p.alias):'',doc];cells.forEach((t,j)=>{const i=j+(bbm?1:0);rect(xs[i],y-20,xs[i+1]-xs[i],20);label(t,xs[i],xs[i+1]-xs[i],y-14,10)});y-=20});y-=26;
 }
 const contents=obj('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
 pages.push(obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+contents+' 0 R >>'));
 }}
 objects[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map(n=>n+' 0 R').join(' ')+'] >>';
 let out='%PDF-1.4\n',offset=[0];objects.forEach((s,i)=>{offset.push(out.length);out+=(i+1)+' 0 obj\n'+s+'\nendobj\n'});
 const start=out.length;out+='xref\n0 '+offset.length+'\n0000000000 65535 f \n'+offset.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
 return Uint8Array.from(out,c=>c.charCodeAt(0));
}

const fontWidths=[[761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500], [761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556]];
