const START_DAY='2026-11-28';
const HISTORIC_DAYS={'2026-11-28':24,'2026-11-29':12,'2026-12-05':24,'2026-12-06':12};
const TEAMS=['Alfa','Bravo','Charlie','Delta','Echo'];
const REGISTRY_GROUPS=[...TEAMS,'Coordenação'];
const TARGETS={AA:48,ABTR:96};
const ROLE_NAMES={admin:'Administrador',scheduler:'Escalante',auditor:'Auditor',viewer:'Visualizador'};
const REQUIRED_FIELDS=['platoon','num','name','alias','cpf','rg'];
const FIELD_NAMES={platoon:'Pelotão',num:'Número de aluno',name:'Nome completo',alias:'Nome de guerra',cpf:'CPF',rg:'RG',email:'E-mail funcional'};
const clean=v=>String(v??'').trim().normalize('NFC');
const fold=v=>clean(v).normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
const official=v=>/^[a-z0-9][a-z0-9._+-]*@cbm\.pr\.gov\.br$/i.test(v);
const cpfText=v=>clean(v).toUpperCase().replace(/[.\s-]/g,'');
const maskedValue=v=>/^\d{3}X{6}\d{2}$/.test(v);
function validCPF(v){
 if(!/^\d{11}$/.test(v)||/^(\d)\1{10}$/.test(v))return false;
 for(let i=9;i<11;i++){
  let sum=0;for(let j=0;j<i;j++)sum+=Number(v[j])*(i+1-j);
  const digit=(sum*10%11)%10;if(digit!==Number(v[i]))return false;
 }
 return true;
}
function maskCPF(v){const s=cpfText(v);return /^(\d{3})(?:\d{6}|X{6})(\d{2})$/.test(s)?s.slice(0,3)+'.XXX.XXX-'+s.slice(-2):''}
function formatCPF(v){const s=cpfText(v);return s.replace(/^(\d{3})(\d{3}|X{3})(\d{3}|X{3})(\d{2})$/,'$1.$2.$3-$4')}
function titleName(v){return clean(v).toLocaleLowerCase('pt-BR').replace(/[\p{L}\p{M}]+/gu,w=>['de','da','do','das','dos','e'].includes(w)?w:w[0].toLocaleUpperCase('pt-BR')+w.slice(1));}
function canonicalNum(n){return /^\d{1,8}$/.test(n)?n.replace(/^0+(?=\d)/,''):n;}
function fieldErrors(p){
 const result={};
 if(!REGISTRY_GROUPS.includes(p.platoon))result.platoon='Selecione um grupo cadastral.';
 if(p.num&&!/^\d{1,8}$/.test(p.num))result.num='Use até oito algarismos.';
 for(const k of ['name','alias','rg'])if(p[k]?.length>150)result[k]='Use até 150 caracteres.';
 if(p.cpf&&!maskedValue(cpfText(p.cpf))&&!validCPF(cpfText(p.cpf)))result.cpf='Os dígitos verificadores do CPF são inválidos.';
 if(p.email&&(!official(p.email)||p.email.length>254))result.email='Use o domínio @cbm.pr.gov.br.';
 return result;
}
function missingFields(p){const bad=fieldErrors(p);return REQUIRED_FIELDS.filter(k=>!clean(p[k])||bad[k]);}
const localDay=(instant=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(instant);
const isoDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00Z'))&&new Date(d+'T12:00Z').toISOString().startsWith(d);
