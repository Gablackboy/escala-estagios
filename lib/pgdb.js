import postgres from 'postgres';

// Troca os marcadores ? (estilo D1/SQLite) por $1, $2... sem mexer em textos entre aspas.
export function toPg(sql){
 let n=0,out='',quote=null;
 for(let i=0;i<sql.length;i++){
  const c=sql[i];
  if(quote){out+=c;if(c===quote){if(sql[i+1]===quote)out+=sql[++i];else quote=null;}}
  else if(c==="'"||c==='"'){quote=c;out+=c;}
  else if(c==='?')out+='$'+(++n);
  else out+=c;
 }
 return out;
}

const SEARCH_PATH='set local search_path = escala, public';

// Cliente postgres.js pronto para função serverless (pooler do Supabase, sem prepared statements).
export function connect(url,options={}){
 const local=/@(localhost|127\.0\.0\.1)|host=\/|^postgres(ql)?:\/\/[^@]*@\/\w/.test(url);
 return postgres(url,{
  max:options.max??2,idle_timeout:20,connect_timeout:15,prepare:false,ssl:local?false:'require',onnotice:()=>{},
  types:{bigint:{to:20,from:[20],serialize:x=>String(x),parse:x=>Number(x)}},
  ...options.postgres
 });
}

// Interface compatível com o D1 que o servidor usa: prepare().bind().first()/all()/run() e batch().
// batch() roda tudo em uma única transação, como no D1.
export function createPgDB(sql){
 const tx=(statements)=>sql.begin(t=>[t.unsafe(SEARCH_PATH),...statements.map(s=>t.unsafe(toPg(s.sql),s.args))]);
 const meta=r=>({changes:r.count??0});
 const make=(text,args=[])=>({
  sql:text,args,
  bind:(...values)=>make(text,values),
  first:async()=>{const [,rows]=await tx([{sql:text,args}]);return rows[0]??null;},
  all:async()=>{const [,rows]=await tx([{sql:text,args}]);return {results:Array.from(rows)};},
  run:async()=>{const [,rows]=await tx([{sql:text,args}]);return {meta:meta(rows),results:Array.from(rows)};}
 });
 return {
  prepare:text=>make(text),
  async batch(ops){const res=await tx(ops);return res.slice(1).map(rows=>({meta:meta(rows),results:Array.from(rows)}));}
 };
}
