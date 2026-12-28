import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {analyzeGitHub,parseRepo} from "../dist/analyzer.js";

const root=fileURLToPath(new URL("../dist/",import.meta.url));
const PORT=Number(process.env.PORT)||3000;
const contentTypes={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".zip":"application/zip",".json":"application/json"};
const cache=new Map(),pending=new Map();
const MAX_CACHE=20,TTL=5*60*1000,MAX_IN_FLIGHT=2;
const response=(res,status,data)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(JSON.stringify(data))};
async function readBody(req){let text="",size=0;for await(const chunk of req){size+=chunk.length;if(size>2048)throw new Error("Request exceeds 2 KB.");text+=chunk}return JSON.parse(text)}
async function githubFetch(url,init){
 const headers={...init.headers,"User-Agent":"CodeCity-Studio/1.0"};
 if(process.env.GITHUB_TOKEN)headers.Authorization="Bearer "+process.env.GITHUB_TOKEN;
 return fetch(url,{...init,headers,redirect:"error"});
}
async function analyze(input){
 const {owner,repo}=parseRepo(input);
 const key=(owner+"/"+repo).toLowerCase();
 const prior=cache.get(key);
 if(prior&&Date.now()-prior.time<TTL)return prior.data;
 if(pending.has(key))return pending.get(key);
 if(pending.size>=MAX_IN_FLIGHT)throw Error("Analysis server is busy. Please try again shortly.");
 const task=(async()=>{
  const signal=AbortSignal.timeout(45_000);
  const data=await analyzeGitHub("https://github.com/"+owner+"/"+repo,()=>{},signal,githubFetch);
  if(!data.failed){if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value);cache.set(key,{time:Date.now(),data})}
  return data;
 })();
 pending.set(key,task);
 try{return await task}finally{pending.delete(key)}
}
export function createApp(){
 return createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,"http://localhost");
   if(url.pathname==="/api/health"){if(req.method!=="GET")return response(res,405,{error:"Method not allowed."});return response(res,200,{ok:true,service:"codecity-studio"})}
   if(url.pathname==="/api/analyze"){
    if(req.method!=="POST")return response(res,405,{error:"Use POST."});
    if(!(req.headers["content-type"]||"").startsWith("application/json"))return response(res,415,{error:"Expected application/json."});
    let body;try{body=await readBody(req)}catch{return response(res,400,{error:"Invalid or oversized JSON body."})}
    if(typeof body?.url!=="string")return response(res,400,{error:"Provide a repository URL in the url field."});
    try{parseRepo(body.url)}catch(e){return response(res,400,{error:e.message})}
    try{return response(res,200,await analyze(body.url))}
    catch(e){return response(res,e.message.includes("busy")?503:e.message.includes("API limit")?429:502,{error:e.name==="TimeoutError"?"GitHub analysis timed out. Try again.":e.message})}
   }
   if(req.method!=="GET"&&req.method!=="HEAD")return response(res,405,{error:"Method not allowed."});
   const path=url.pathname==="/"?"index.html":decodeURIComponent(url.pathname).replace(/^\/+/, "");
   const target=resolve(root,path);
   if(!target.startsWith(resolve(root)+sep))return response(res,403,{error:"Forbidden"});
   let info;try{info=await stat(target)}catch{return response(res,404,{error:"Not found"})}
   if(!info.isFile())return response(res,404,{error:"Not found"});
   let file=await readFile(target);
   if(path==="index.html")file=Buffer.from(file.toString().replace('<script type="module" src="app.js">','<script>window.CODECITY_BACKEND=true;</script><script type="module" src="app.js">'));
   res.writeHead(200,{"Content-Type":contentTypes[extname(path)]||"application/octet-stream","Content-Length":file.length,"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"});
   res.end(req.method==="HEAD"?undefined:file);
  }catch{response(res,500,{error:"Unexpected server error."})}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 createApp().listen(PORT,()=>console.log("CodeCity listening at http://localhost:"+PORT));
}
