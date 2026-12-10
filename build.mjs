import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
const read=(f)=>readFile(f,'utf8');
await mkdir('dist/server',{recursive:true});
let html=(await read('src/index.html')).replace('/*STYLE*/',await read('src/style.css')).replace('/*APP*/',(await read('src/import.js'))+'\n'+(await read('src/client.js')));
let server=(await read('src/schedule.mjs')).replaceAll('export const','const')+'\nconst HTML='+JSON.stringify(html)+';\n'+await read('src/server.js');
await writeFile('dist/server/index.js',server);
await cp('drizzle','dist/server/drizzle',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await cp('.openai/hosting.json','dist/.openai/hosting.json');
