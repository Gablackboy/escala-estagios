import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function localDB(beforeMigration){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(s=>s.endsWith('.sql')).sort()){
  if(f.startsWith('0003'))beforeMigration?.(sqlite);
  sqlite.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
 }
 const prepare=(sql,args=[])=>{
  const s=sqlite.prepare(sql);
  return {bind:(...values)=>prepare(sql,values),first:async()=>s.get(...args),all:async()=>({results:s.all(...args)}),run:async()=>({meta:s.run(...args)})};
 };
 return {sqlite,DB:{prepare,async batch(ops){sqlite.exec('BEGIN');try{const results=[];for(const p of ops)results.push(await p.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}}};
}
