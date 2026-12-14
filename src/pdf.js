function sameDocument(rg,cpf){
 const value=rg.toUpperCase().replace(/[.\s-]/g,'');
 return value===cpf||(cpf.includes('X')&&/^\d{11}$/.test(value)&&value.slice(0,3)===cpf.slice(0,3)&&value.slice(-2)===cpf.slice(-2));
}
function pdfDocuments(p){
 const masked=maskCPF(p.cpf),rg=clean(p.rg);
 if(!rg||sameDocument(rg,cpfText(p.cpf)))return masked;
 const number=cpfText(rg);
 // Older sheets may place the CPF in the RG column, including when the CPF column is empty.
 const identification=validCPF(number)||/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(rg)?maskCPF(number):rg;
 return [...new Set([masked,identification].filter(Boolean))].join(' / ');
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
 const dutyBoard=['abmpr','gost'].includes(bbm)?bbm.toUpperCase():null;
 const objects=[],pages=[];
 function obj(s){objects.push(s);return objects.length}
 obj('<< /Type /Catalog /Pages 2 0 R >>');obj('');
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
 for(const day of chosen){
 const dt=new Date(day+'T12:00:00Z'),fmt=(options)=>dt.toLocaleDateString('pt-BR',{...options,timeZone:'UTC'});
 const selected=roster.filter(s=>(dutyBoard?s.board===dutyBoard:s.bbm===bbm)&&s.day===day);
 const names=[...new Set(selected.map(s=>s.unit))];
 for(let first=0;first<names.length;first+=(dutyBoard?1:5)){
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
 if(dutyBoard){
  const group=selected.filter(s=>s.unit===names[first]);
  label('PREVISÃO DE ESCALA DE SERVIÇO '+(dutyBoard==='GOST'?'NO GOST':'NA ABMPR')+' - CFP - '+fmt({month:'long',year:'numeric'}).replace(' de ',' ').toUpperCase(),17,560,y,12,true);
  label('Data: '+fmt({day:'2-digit',month:'2-digit',year:'numeric'}),17,560,y-24,11,true);y-=52;
  if(dutyBoard==='ABMPR'){label('Pelotão '+group[0].team+' · 07h15 às 07h15',17,560,y,11,true);y-=24;}
  const xs=[17,116,184,408,577];
  function gostRow(values,heading=false){
   values.forEach((v,i)=>{const w=xs[i+1]-xs[i];rect(xs[i],y-21,w,21,heading);label(v,xs[i],w,y-14,10,heading);});y-=21;
  }
  function gostPerson(s){const p=assigned.get(s.key);return [s.type==='Sobreaviso'?'Sobreaviso':'24h',p?'Al. Sd. BM':'',p?nameParts(p.name,p.alias):'',p?pdfDocuments(p):''];}
  gostRow(['PLANTÃO 24H','GRAD','NOME COMPLETO','CPF / RG'],true);
  for(const s of group.filter(s=>s.type!=='Sobreaviso'))gostRow(gostPerson(s));
  y-=12;for(const s of group.filter(s=>s.type==='Sobreaviso'))gostRow(gostPerson(s));
 }else{
 label((bbm?'PREVISÃO DE ESCALA DE ESTÁGIO NO '+bbm+'° BBM':'COBOM - ESCALA DE SERVIÇO')+' - CFP ABM - '+fmt({month:'long',year:'numeric'}).replace(' de ',' ').toUpperCase(),17,560,y,11,true);
 const shortDate=bbm?[day.slice(8),fmt({month:'short'}).replace(/\.?$/,'.'),day.slice(2,4)].join(' '):fmt({day:'2-digit',month:'short',year:'2-digit'});
 const period=bbm?' - '+slotTime(selected[0],durations).period:'';
 label('Data: '+shortDate+' ('+fmt({weekday:'long'})+')'+period,17,560,y-22,11,true);y-=53;
 for(const unit of names.slice(first,first+5)){
 const rows=selected.filter(s=>s.unit===unit),xs=bbm?[17,80,121,188,407,577]:[17,95,162,407,577];
 rect(17,y-19,560,19,true);label(unit.toUpperCase(),17,560,y-13,10,true);y-=19;
 ;(bbm?['PLANTÃO','VT','GRAD','NOME COMPLETO','CPF / RG']:['FUNÇÃO','PELOTÃO','NOME COMPLETO','CPF / RG']).forEach((t,i)=>{rect(xs[i],y-18,xs[i+1]-xs[i],18);label(t,xs[i],xs[i+1]-xs[i],y-12,10,true)});y-=18;
 if(bbm)rect(17,y-20*rows.length,63,20*rows.length);if(bbm&&durations[day])label(durations[day]+'H',17,63,y-10*rows.length-3,10,true);
 rows.forEach(s=>{const p=assigned.get(s.key);let doc='';
 if(p)doc=pdfDocuments(p);
 const cells=bbm?[s.type,'Al. Sd. BM',p?nameParts(p.name,p.alias):'',doc]:['Serviço',s.team,p?nameParts(p.name,p.alias):'',doc];cells.forEach((t,j)=>{const i=j+(bbm?1:0);rect(xs[i],y-20,xs[i+1]-xs[i],20);label(t,xs[i],xs[i+1]-xs[i],y-14,10)});y-=20});y-=26;
 }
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
