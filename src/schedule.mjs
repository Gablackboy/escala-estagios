export const platoons=['Alfa','Bravo','Charlie','Delta','Echo'];
const units=[
[1,'Bairro Alto',2,'ABTR ABTR AA'],[1,'Boqueirão',3,'ABTR ABTR AA'],[1,'Centro',1,'ABTR ABTR AA'],[1,'CIC',2,'ABTR ABTR'],[1,'Pilarzinho',4,'ABTR ABTR'],[1,'Santa Felicidade',5,'ABTR ABTR AA'],
[6,'Afonso Pena',4,'ABTR AA AA'],[6,'Piên',0,'ABTR AA'],[6,'Araucária – Thomaz Coelho',1,'ABTR'],[6,'Araucária – Cachoeira',3,'AA'],[6,'Rio Negro',0,'ABTR AA'],[6,'Lapa',0,'ABTR AA'],[6,'Fazenda Rio Grande',1,'ABTR AA'],[6,'Pinhais',3,'ABTR AA'],[6,'Piraquara',5,'ABTR AA'],
[7,'São Gabriel',5,'AA'],[7,'Campina Grande do Sul',4,'AA'],[7,'Campo Largo',2,'AA'],[7,'Almirante Tamandaré',1,'AA']];
const interior='EEAB BAEC EABC EBAD AEBD ABCD CDEE BCDA DCEA BCDA DEAC DECB CDAB CDBA DECB'.split(' ');
const codes='ABCDE';
const cob='19,17,DEA 20,12,CDA 20,18,ABE 24,17,CEB 24,23,CDA 25,12,ABE 25,18,DEB 25,23,CDA 26,12,CEA 26,18,CDB 26,23,BDE 27,12,CDB 27,18,AEC 28,12,ABD 28,23,BEC 30,18,CDE 31,12,ACD 31,17,BCD 31,23,AEB 01,07,ADE 01,12,BEC 02,17,AEC 02,23,ABD 03,12,BEC 03,18,ABD'.split(' ');
export const days=['2026-12-12','2026-12-13',...Array.from({length:16},(_,i)=>new Date(Date.UTC(2026,11,19+i)).toISOString().slice(0,10))];
export const slots=[];
function add(day,board,bbm,unit,type,team,key){slots.push({day,board,bbm,unit,type,team,key:day+'_'+key})}
for(const day of days){
 const idx=days.indexOf(day)-2, offset=idx<0?1:(3+idx)%5;
 units.forEach(([bbm,unit,group,types],u)=>types.split(' ').forEach((type,i)=>{
 let team=group?platoons[(group-1-offset+10)%5]:'';
 const inside=['Rio Negro','Lapa'].includes(unit);
 if(inside&&interior[idx]) team=platoons[codes.indexOf(interior[idx][(unit==='Lapa'?2:0)+i])];
 if(inside&&!interior[idx])return;
 add(day,'Operacional',bbm,unit,type,team,'u'+u+'_'+i);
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
 add(day,'GOST',null,'08h às 08h do dia seguinte','Sobreaviso','Echo','gost_sob');
 for(const team of platoons.filter(p=>p!=='Echo')){
  for(const duty of ['Posto 1','Posto 2','Posto 3','Posto 4','Sobreaviso']){
   add(day,'ABMPR',null,'ABMPR · '+team+' · 07h15 às 07h15',duty,team,'abmpr_'+team+'_'+duty.replace(' ','_'));
  }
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
