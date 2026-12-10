import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import '../build.mjs';
const {default:worker}=await import('../dist/server/index.js');
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync('drizzle/0000_schema.sql','utf8'));
sqlite.exec(readFileSync('drizzle/0001_requests.sql','utf8'));
sqlite.exec(readFileSync('drizzle/0002_slot_teams.sql','utf8'));
function prepare(sql,params=[]){const stmt=sqlite.prepare(sql);return {bind:(...p)=>prepare(sql,p),first:async()=>stmt.get(...params),all:async()=>({results:stmt.all(...params)}),run:async()=>({meta:stmt.run(...params)})}}
const DB={prepare,batch:async ops=>{sqlite.exec('BEGIN');try{for(const op of ops)await op.run();sqlite.exec('COMMIT')}catch(e){sqlite.exec('ROLLBACK');throw e}}};
http.createServer(async(req,res)=>{try{let data='';for await(const s of req)data+=s;const headers=new Headers(req.headers);
headers.set('oai-authenticated-user-id','preview');headers.set('oai-authenticated-user-email','admin@cbm.pr.gov.br');
const response=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body:data||undefined}),{DB});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}catch(e){res.writeHead(500);res.end('Falha na prévia.')}}).listen(+(process.argv[process.argv.indexOf('--port')+1] && process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port')+1] : process.env.PORT||5173),'0.0.0.0');
