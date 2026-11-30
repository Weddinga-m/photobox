// Local test: runs worker.js against an in-memory R2 stand-in. Run: node test/mock.mjs
import http from 'node:http';import w from '../worker/worker.js';
const store=new Map();
const env={UPLOAD_KEY:'UK',COUPLE_TOKEN:'CT',EDITOR_TOKEN:'ET',SISTER_TOKEN:'ST',BUCKET:{
 async get(k){if(!store.has(k))return null;const v=store.get(k);return{httpMetadata:v.o.httpMetadata,body:v.b,async json(){return JSON.parse(Buffer.from(v.b).toString())}}},
async delete(k){store.delete(k)},
 async put(k,b,o){if(o&&o.onlyIf&&o.onlyIf.etagDoesNotMatch==='*'&&store.has(k))return null;store.set(k,{b:typeof b==='string'?Buffer.from(b):Buffer.from(b),o:o||{}});return{}},
 async list({prefix}){return{objects:[...store.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false}}}};
http.createServer(async(rq,rs)=>{const ch=[];for await(const c of rq)ch.push(c);const body=Buffer.concat(ch);
 const r=new Request('http://x'+rq.url,{method:rq.method,headers:rq.headers,body:['GET','HEAD','OPTIONS'].includes(rq.method)?undefined:body});
 const o=await w.fetch(r,env);rs.writeHead(o.status,Object.fromEntries(o.headers));rs.end(Buffer.from(await o.arrayBuffer()))}).listen(8799);
const serve=http.createServer((rq,rs)=>{import('node:fs').then(fs=>{let p=rq.url.split('?')[0];p=p=='/'?'/index.html':p;try{const d=fs.readFileSync('.'+p);rs.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'text/html'});rs.end(d)}catch{rs.writeHead(404);rs.end()}})}).listen(8798);
