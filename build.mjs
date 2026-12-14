// Gera lib/server.js (servidor) e embute a página (cliente empacotado com esbuild) nele.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
const read=file=>readFile(file,'utf8');
const join=async files=>(await Promise.all(files.map(f=>read('src/'+f)))).join('\n');
const clientSource=await join(['auth.js','rules.js','import.js','client.js','directory-ui.js','panels.js']);
const bundled=await build({stdin:{contents:clientSource,resolveDir:process.cwd(),sourcefile:'client.js'},bundle:true,write:false,format:'esm',minify:true,target:'es2022',legalComments:'none'});
const script=bundled.outputFiles[0].text.replaceAll('</script','<\\/script');
const styles=await read('src/style.css');
const html=(await read('src/index.html')).replace('/*STYLE*/',()=>styles).replace('<script type="module">/*APP*/</script>',()=>'<script type="module">'+script+'</script>');
const server=await join(['rules.js','database.js','registry.js','report.js','calendar.js','google.js','pdf.js','workbook.js','server.js']);
const schedule=(await read('src/schedule.mjs')).replaceAll('export const','const');
await mkdir('lib',{recursive:true});
await writeFile('lib/server.js',schedule+'\nconst HTML='+JSON.stringify(html)+';\n'+server);
console.log('lib/server.js gerado ('+Math.round(html.length/1024)+' KB de página)');
