import http from 'node:http';
import '../build.mjs';
const {default:worker}=await import('../api/index.js');
const port=Number(process.env.PORT||5173);
http.createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const c of req)chunks.push(c);
  const body=chunks.length&&!['GET','HEAD'].includes(req.method)?Buffer.concat(chunks):undefined;
  const response=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body}),process.env);
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){console.error(e);res.writeHead(500);res.end('Falha no servidor local.')}
}).listen(port,()=>console.log('http://localhost:'+port));
