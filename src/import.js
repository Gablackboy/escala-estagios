const columns=['Pelotão','Número de aluno','Nome completo','Nome de Guerra','CPF','RG','E-mail funcional'];
const normalize=s=>String(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function csv(text){
 const sep=text.split(/\r?\n/)[0].includes(';')?';':',',rows=[];let row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];
 if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted}
 else if(!quoted&&c===sep){row.push(value);value=''}
 else if(!quoted&&c==='\n'){row.push(value.trimEnd());rows.push(row);row=[];value=''}else value+=c}
 if(quoted)throw Error('Aspas sem fechamento no CSV.');row.push(value.trimEnd());rows.push(row);return rows
}
async function workbook(file){
 if(file.size>8e6)throw Error('Limite de 8 MB por planilha.');
 if(!/\.xlsx$/i.test(file.name))return csv((await file.text()).replace(/^\ufeff/,''));
 const buf=await file.arrayBuffer(),v=new DataView(buf),u=new Uint8Array(buf),dec=new TextDecoder();
 let end=u.length-22;while(end>=0&&v.getUint32(end,true)!==0x06054b50)end--;if(end<0)throw Error('Arquivo XLSX inválido.');
 const entries=new Map();let offset=v.getUint32(end+16,true);
 for(let i=0;i<v.getUint16(end+10,true);i++){let len=v.getUint16(offset+28,true);
 const name=dec.decode(u.subarray(offset+46,offset+46+len));entries.set(name,offset);offset+=46+len+v.getUint16(offset+30,true)+v.getUint16(offset+32,true)}
 async function xml(name){
 const p=entries.get(name);if(p===undefined)return null;
 if(v.getUint32(p+24,true)>15e6)throw Error('Planilha muito grande.');
 const local=v.getUint32(p+42,true),start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true),blob=new Blob([u.subarray(start,start+v.getUint32(p+20,true))]);
 const str=v.getUint16(p+10,true)===0?await blob.text():await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
 return new DOMParser().parseFromString(str,'application/xml')}
 const sheetName=[...entries.keys()].find(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k));
 const sheet=await xml(sheetName),strings=await xml('xl/sharedStrings.xml');if(!sheet)throw Error('A planilha não contém uma aba.');
 const shared=Array.from(strings?.getElementsByTagName('si')||[],n=>n.textContent);
 return Array.from(sheet.getElementsByTagName('row'),row=>{const a=[];a.sheetRow=Number(row.getAttribute('r'))||undefined;for(const c of row.getElementsByTagName('c')){
 const letters=c.getAttribute('r').replace(/\d/g,''),i=[...letters].reduce((s,x)=>s*26+x.charCodeAt(0)-64,0)-1;
 const value=c.getElementsByTagName('v')[0]?.textContent||'';a[i]=c.getAttribute('t')==='s'?shared[+value]:c.getAttribute('t')==='inlineStr'?c.textContent:value}return a})
}
