// Banco Postgres de teste: um banco novo por cenário, clonado de um modelo já migrado.
import {readFileSync} from 'node:fs';
import postgres from 'postgres';
import {connect,createPgDB,toPg} from '../lib/pgdb.js';

const admin=process.env.TEST_PG_ADMIN||'postgres://postgres@127.0.0.1:55432/postgres';
const withDb=name=>admin.replace(/\/[^/?]*(\?|$)/,'/'+name+'$1');
const opts={ssl:false,onnotice:()=>{}};
const root=postgres(admin,{...opts,max:1,idle_timeout:1});
const template='escala_test_template_'+process.pid;
let ready,serial=0;

async function prepareTemplate(){
 await root.unsafe('DROP DATABASE IF EXISTS '+template);
 await root.unsafe('CREATE DATABASE '+template);
 const t=postgres(withDb(template),{...opts,max:1});
 await t.unsafe(readFileSync(new URL('../supabase/migrations/20261214000000_escala_v13.sql',import.meta.url),'utf8'));
 await t.end();
}
export async function pgScene(seed){
 ready??=prepareTemplate();await ready;
 const name='escala_t_'+process.pid+'_'+(++serial);
 await root.unsafe('CREATE DATABASE '+name+' TEMPLATE '+template);
 const url=withDb(name);
 if(seed){
  const s=postgres(url,{...opts,max:1,connection:{search_path:'escala,public'}});
  await s.unsafe('SET session_replication_role = replica');
  await seed({prepare:text=>({run:(...a)=>s.unsafe(toPg(text),a)})});
  await s.end();
 }
 const sql=postgres(url,{...opts,max:2,idle_timeout:1,prepare:false,connection:{search_path:'escala,public'},types:{bigint:{to:20,from:[20],serialize:x=>String(x),parse:x=>Number(x)}}});
 const DB=createPgDB(sql);
 const shape=text=>({get:async(...a)=>(await sql.unsafe(toPg(text),a))[0],all:async(...a)=>Array.from(await sql.unsafe(toPg(text),a)),run:async(...a)=>sql.unsafe(toPg(text),a)});
 return {DB,sqlite:{prepare:shape,exec:text=>sql.unsafe(text)},sql};
}
export async function closeAll(){
 try{await root.unsafe('DROP DATABASE IF EXISTS '+template+' WITH (FORCE)');}catch{}
 await root.end();
}
