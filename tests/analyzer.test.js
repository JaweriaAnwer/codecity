import test from "node:test";
import assert from "node:assert/strict";
import {parseRepo,analyzeSource,resolveDependencies,summarize,makeDemo,analyzeGitHub} from "../dist/analyzer.js";
import {createApp} from "../server/index.js";
test("valid public GitHub URLs",()=>{assert.deepEqual(parseRepo("github.com/owner/repo.git"),{owner:"owner",repo:"repo"});assert.throws(()=>parseRepo("https://example.com/a/b"));assert.throws(()=>parseRepo("https://github.com/a"));});
test("counts nonblank lines and branch signals, ignores quoted strings",()=>{const f=analyzeSource("a.ts",'\nconst text = "if while";\n// if loop\nif (true && false) {\n return 1;\n}\n');assert.equal(f.loc,5);assert.equal(f.complexity,3)});
test("resolves relative imports and reverse edges",()=>{const a=analyzeSource("src/a.ts",'import thing from "./b";\nimport x from "external";'),b=analyzeSource("src/b.ts","export const thing = 1;");const files=resolveDependencies([a,b]);assert.deepEqual(a.dependencies,["src/b.ts"]);assert.deepEqual(b.dependents,["src/a.ts"]);assert.equal(summarize(files).edges,1)});
test("Python relative import resolution",()=>{const a=analyzeSource("pkg/a.py","from . import b"),b=analyzeSource("pkg/b.py","x=1");resolveDependencies([a,b]);assert.deepEqual(a.dependencies,["pkg/b.py"])});
test("demo is coherent and has meaningful metrics",()=>{const demo=makeDemo(),stats=summarize(demo.files);assert.equal(stats.count,36);assert.ok(stats.loc>1000);assert.ok(stats.edges>20);assert.ok(stats.hotspots>0);assert.equal(demo.mode,"demo")});
test("live API analysis uses tree and blob content and discloses failed files",async()=>{
 const response=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{"Content-Type":"application/json"}});
 const fetcher=async url=>{
  if(url.endsWith("/repos/a/b"))return response({full_name:"a/b",default_branch:"main",description:"test",html_url:"https://github.com/a/b"});
  if(url.includes("/git/trees/"))return response({tree:[{type:"blob",path:"src/a.ts",sha:"aa",size:10},{type:"blob",path:"src/unread.ts",sha:"bb",size:10}],truncated:false});
  if(url.endsWith("/aa"))return response({encoding:"base64",content:btoa("if (true) {}")});
  return response({message:"forbidden"},403);
 };
 const result=await analyzeGitHub("https://github.com/a/b",()=>{},undefined,fetcher);
 assert.equal(result.files.length,1);assert.equal(result.failed,1);assert.equal(result.totalSourceFiles,2);assert.equal(result.files[0].complexity,2)
});
test("backend serves app, health and rejects invalid repo",async t=>{
 const server=createApp();await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));t.after(()=>server.close());const base="http://127.0.0.1:"+server.address().port;
 assert.equal((await (await fetch(base+"/api/health")).json()).ok,true);
 const result=await fetch(base+"/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:"https://example.com/a/b"})});
 assert.equal(result.status,400);assert.ok((await (await fetch(base)).text()).includes("window.CODECITY_BACKEND=true"));
});
test("resolves relative HTML and CSS assets",()=>{const a=analyzeSource("index.html",'<link rel="stylesheet" href="styles.css">'),b=analyzeSource("styles.css",'@import "theme.css";'),c=analyzeSource("theme.css","body {color: red}");resolveDependencies([a,b,c]);assert.deepEqual(a.dependencies,["styles.css"]);assert.deepEqual(b.dependencies,["theme.css"])});
