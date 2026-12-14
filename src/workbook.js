// XLSX is an Open Packaging Convention ZIP. Store XML without compression.
function zipWorkbook(files){
 const encoder=new TextEncoder(),parts=[],directory=[];
 let offset=0;
 const header=size=>new DataView(new ArrayBuffer(size));
 for(const [path,xml] of Object.entries(files)){
  const name=encoder.encode(path),data=encoder.encode(xml);
  let crc=-1;
  for(const byte of data){crc^=byte;for(let n=0;n<8;n++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  crc=(crc^-1)>>>0;
  const h=header(30);h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(12,33,true);
  h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,name.length,true);
  const c=header(46);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);
  new Uint8Array(c.buffer).set(new Uint8Array(h.buffer,4,24),6);
  c.setUint32(42,offset,true);directory.push(c.buffer,name);
  parts.push(h.buffer,name,data);offset+=30+name.length+data.length;
 }
 const end=header(22),count=directory.length/2;end.setUint32(0,0x06054b50,true);end.setUint16(8,count,true);end.setUint16(10,count,true);
 end.setUint32(12,directory.reduce((s,p)=>s+p.byteLength,0),true);end.setUint32(16,offset,true);
 return new Blob([...parts,...directory,end.buffer]);
}
const xmlValue=value=>String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function columnName(n){let result='';while(n){n--;result=String.fromCharCode(65+n%26)+result;n=Math.floor(n/26);}return result;}
async function rosterWorkbook(db,groups,params){
 const from=params.get('from'),to=params.get('to');
 if(!isoDay(from)||!isoDay(to)||from>to)reject('Confira as datas inicial e final.');
 const count=(Date.parse(to)-Date.parse(from))/86400000+1;
 if(count>16383)reject('O período excede as colunas disponíveis no Excel.');
 const dates=Array.from({length:count},(_,i)=>new Date(Date.parse(from)+86400000*i).toISOString().slice(0,10));
 const people=await all(db,'SELECT id,num,alias,platoon,active FROM people ORDER BY platoon,num');
 const events=new Map();
 function mark(id,day,code){if(!events.has(id))events.set(id,new Map());const byDay=events.get(id);if(!byDay.has(day))byDay.set(day,new Set());byDay.get(day).add(code);}
 for(const a of await all(db,'SELECT slot,person FROM assignments WHERE cancelled=0 AND day BETWEEN ? AND ?',from,to)){
  const s=slotIndex.get(a.slot);if(!s)continue;
  const code=['SOB','Sobreaviso'].includes(s.type)?'SOB':s.board==='COBOM'?'COBOM':['GOST','ABMPR'].includes(s.board)?'SV':s.type;
  mark(a.person,s.day,code);
 }
 for(const h of await all(db,'SELECT day,person,type FROM hours_history WHERE active=1 AND day BETWEEN ? AND ?',from,to))mark(h.person,h.day,h.type);
 const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
 const files={},ids=groups.map((name,i)=>({name,id:i+1}));
 files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+ids.map(s=>'<Override PartName="/xl/worksheets/sheet'+s.id+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 const rel=(id,type,target)=>'<Relationship Id="rId'+id+'" Type="'+office+'/'+type+'" Target="'+target+'"/>';
 const rels=items=>'<Relationships xmlns="'+pkg+'">'+items+'</Relationships>';
 files['_rels/.rels']=rels(rel(1,'officeDocument','xl/workbook.xml'));
 files['xl/workbook.xml']='<workbook xmlns="'+sheetNS+'" xmlns:r="'+office+'"><sheets>'+ids.map(s=>'<sheet name="'+s.name+'" sheetId="'+s.id+'" r:id="rId'+s.id+'"/>').join('')+'</sheets></workbook>';
 files['xl/_rels/workbook.xml.rels']=rels(ids.map(s=>rel(s.id,'worksheet','worksheets/sheet'+s.id+'.xml')).join(''));
 const cell=(ref,v)=>'<c r="'+ref+'" t="inlineStr"><is><t>'+xmlValue(v)+'</t></is></c>';
 for(const s of ids){
  const rows=['<row r="1">'+cell('A1',s.name)+'</row>','<row r="3">'+cell('A3','Militar')+dates.map((d,i)=>cell(columnName(i+2)+'3',d.split('-').reverse().join('/'))).join('')+'</row>'];
  for(const p of people.filter(p=>p.platoon===s.name&&(p.active||events.has(p.id)))){
   const n=rows.length+2,cells=[cell('A'+n,[actualNum(p),p.alias].filter(Boolean).join(' · '))];
   for(const [day,codes] of [...(events.get(p.id)||[])].sort(([a],[b])=>a.localeCompare(b))){const i=(Date.parse(day)-Date.parse(from))/86400000;cells.push(cell(columnName(i+2)+n,[...codes].join(' / ')));}
   rows.push('<row r="'+n+'">'+cells.join('')+'</row>');
  }
  files['xl/worksheets/sheet'+s.id+'.xml']='<worksheet xmlns="'+sheetNS+'"><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="'+(count+1)+'" width="16" customWidth="1"/></cols><sheetData>'+rows.join('')+'</sheetData><mergeCells count="1"><mergeCell ref="A1:'+columnName(count+1)+'2"/></mergeCells></worksheet>';
 }
 return new Response(zipWorkbook(files),{headers:{...headers,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="Escala-'+from+'-a-'+to+'.xlsx"'}});
}
