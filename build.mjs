import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
const read=f=>readFile(f,'utf8');
await mkdir('api',{recursive:true});
// Cliente: auth.js + import.js + client.js em um único script (inclui o supabase-js, sem CDN).
const entry="import {token,signIn,signOut} from './auth.js';\n"+await read('src/import.js')+'\n'+await read('src/client.js');
const bundle=await build({stdin:{contents:entry,resolveDir:'src',sourcefile:'app.js',loader:'js'},bundle:true,write:false,format:'esm',target:'es2022',platform:'browser',minify:true,legalComments:'none'});
const script=bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=(await read('src/index.html')).replace('/*STYLE*/',()=>'').replace('/*APP*/',()=>script);
const css=await read('src/style.css');
const page=html.replace('<style></style>',()=>'<style>'+css+'</style>');
// A página vira um módulo normal; o servidor (src/server.js) importa schedule.mjs e este arquivo.
await writeFile('src/page.generated.js','export default '+JSON.stringify(page)+';\n');
await writeFile('api/index.js',"export {default} from '../src/server.js';\n");
console.log('src/page.generated.js',(page.length/1024).toFixed(0)+' KB');
