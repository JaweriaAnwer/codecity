export const LIMITS={maxFiles:30,maxBytes:100000,concurrency:4};
export const LANGUAGES={ts:"TypeScript",tsx:"TypeScript",js:"JavaScript",jsx:"JavaScript",mjs:"JavaScript",cjs:"JavaScript",py:"Python",css:"CSS",scss:"CSS",html:"HTML",vue:"Vue",svelte:"Svelte",go:"Go",rs:"Rust",java:"Java",kt:"Kotlin",rb:"Ruby",php:"PHP",cs:"C#",c:"C",h:"C/C++",cpp:"C/C++",hpp:"C/C++",sql:"SQL",sh:"Shell"};
export const COLORS={"TypeScript":"#72a9ff","JavaScript":"#f2c96c","Python":"#55d5b6","CSS":"#c285ef","HTML":"#ed946b","Vue":"#50d9a6","Svelte":"#fa865f","Go":"#61d5e8","Rust":"#e9a57d","Java":"#f59b57","Ruby":"#ef6c87","C#":"#a99cff","SQL":"#86b3cc","Shell":"#9cdcaa"};
export const languageOf=path=>LANGUAGES[path.split(".").pop().toLowerCase()]||null;
export const basename=path=>path.split("/").pop();
export const dirname=path=>path.includes("/")?path.slice(0,path.lastIndexOf("/")):"(root)";
export function parseRepo(value){
  let url;
  try{url=new URL(value.trim().includes("://")?value.trim():"https://"+value.trim())}catch{throw Error("Enter a GitHub URL such as https://github.com/owner/repo.")}
  if(url.protocol!=="https:"||!["github.com","www.github.com"].includes(url.hostname)||url.username||url.password) throw Error("Only public github.com repository URLs are supported.");
  const parts=url.pathname.split("/").filter(Boolean),owner=parts[0],repo=parts[1]?.replace(/\.git$/,"");
  if(!owner||!repo||!/^[-\w.]+$/.test(owner)||!/^[-\w.]+$/.test(repo)||[".",".."].includes(owner)||[".",".."].includes(repo))throw Error("Enter a public GitHub repository URL with an owner and repo name.");
  return {owner,repo};
}
// Approximate lexical stripping of quoted strings and comments for branch signals.
// Deliberately not represented as AST/cyclomatic analysis.
export function analyzeSource(path,source){
  const lang=languageOf(path)||"Other";
  const loc=source.split(/\r?\n/).filter(l=>l.trim()).length;
  let clean=source.replace(/\/\*[\s\S]*?\*\//g," ").replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g," ").replace(/\/\/[^\n]*/g," ");
  if(["Python","Ruby","Shell"].includes(lang))clean=clean.replace(/#[^\n]*/g," ");
  const support=!["CSS","HTML","SQL"].includes(lang);
  const branches=support?(clean.match(/\b(?:if|elif|else\s+if|for|while|case|catch|except|switch|when)\b|&&|\|\||\?\?(?!\.)/g)||[]).length:0;
  const imports=new Set();
  if(["TypeScript","JavaScript","Vue","Svelte"].includes(lang)){
    for(const m of source.matchAll(/\b(?:import|export)\s+(?:[^;\n]*?\s+from\s*)?["']([^"']+)["']|\b(?:require|import)\s*\(\s*["']([^"']+)["']\s*\)/g)){imports.add(m[1]||m[2]);}
  }else if(lang==="Python"){
    for(const m of source.matchAll(/^\s*from\s+(\.+[\w.]*)\s+import\s+([^\n#]+)/gm)){
      const base=m[1]; if(/^\.+$/.test(base)){for(const name of m[2].split(","))imports.add("py:"+base+name.trim().split(/\s+/)[0]);}else imports.add("py:"+base);
    }
  }else if(lang==="CSS"){
    for(const m of source.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/g)){const v=m[1];if(!/^(?:[a-z]+:|\/|#)/i.test(v))imports.add(v.startsWith(".")?v:"./"+v);}
  }else if(lang==="HTML"){
    for(const m of source.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)){const v=m[1];if(!/^(?:[a-z]+:|\/|#)/i.test(v))imports.add(v.startsWith(".")?v:"./"+v);}
  }
  return {path,name:basename(path),folder:dirname(path),lang,loc,complexity:branches+1,imports:[...imports],source,dependencies:[],dependents:[]};
}
export function normalPath(path){const out=[];for(const p of path.split("/")){if(p===".." ){if(!out.length)return null;out.pop();}else if(p&&p!==".")out.push(p)}return out.join("/")}
export function resolveDependencies(files){
  const map=new Map(files.map(f=>[f.path,f]));
  const extensions=["",".ts",".tsx",".js",".jsx",".mjs",".cjs",".vue",".svelte",".css",".scss",".py","/index.ts","/index.tsx","/index.js","/index.jsx","/__init__.py"];
  for(const f of files){f.dependencies=[];f.dependents=[]}
  for(const f of files){
    for(const i of f.imports){
      let target=null;
      const dir=f.folder==="(root)"?"":f.folder;
      if(i.startsWith("py:")){
        const module=i.slice(3),dots=module.match(/^\.+/)?.[0].length||0;
        const base=dir.split("/").filter(Boolean);
        if(dots-1>base.length)continue;
        base.splice(Math.max(0,base.length-(dots-1)),dots-1);
        target=normalPath([...base,module.slice(dots).replaceAll(".","/")].join("/"));
      }else if(i.startsWith(".")){target=normalPath(dir+"/"+i.replace(/[?#].*$/,""));}
      if(target===null)continue;
      const candidates=[...extensions.map(ext=>target+ext),...extensions.map(ext=>target.replace(/\.js$/,"")+ext)];
      const dependency=candidates.find(candidate=>map.has(candidate)&&candidate!==f.path);
      if(dependency&&!f.dependencies.includes(dependency)){f.dependencies.push(dependency);map.get(dependency).dependents.push(f.path)}
    }
  }
  return files;
}
export const risk=f=>f.complexity>=20?"high":f.complexity>=9?"medium":"low";
export function summarize(files){
  const languages={};let loc=0,edges=0,hotspots=0;
  for(const f of files){loc+=f.loc;edges+=f.dependencies.length;hotspots+=risk(f)==="high"?1:0;languages[f.lang]=(languages[f.lang]||0)+1;}
  return {count:files.length,loc,edges,hotspots,languages,average:files.length?files.reduce((v,f)=>v+f.complexity,0)/files.length:0};
}
function joinRelative(path,target){
  const a=dirname(path)==="(root)"?[]:dirname(path).split("/"),b=target.split("/");
  while(a.length&&b.length&&a[0]===b[0]){a.shift();b.shift()}
  return (a.length?"../".repeat(a.length):"./")+b.join("/").replace(/\.tsx?$/,"");
}
export function makeDemo(){
  const layout=[
    ["src/components",["NoteEditor.tsx","Workspace.tsx","SearchPanel.tsx","NoteCard.tsx","Sidebar.tsx","TagPicker.tsx","Header.tsx","EmptyState.tsx"]],
    ["src/services",["syncEngine.ts","noteService.ts","authService.ts","searchIndex.ts","exportService.ts","notificationService.ts"]],
    ["src/hooks",["useNotes.ts","useSearch.ts","useSession.ts","useSync.ts","useTheme.ts"]],
    ["src/utils",["validation.ts","parser.ts","formatDate.ts","sanitize.ts","storage.ts"]],
    ["src/api",["client.ts","routes.ts","middleware.ts","errors.ts","types.ts"]],
    ["src/styles",["layout.css","editor.css","theme.css"]],
    ["tests",["sync.test.ts","notes.test.ts","validation.test.ts","search.test.ts"]],
  ];
  const all=layout.flatMap(([folder,names])=>names.map(n=>folder+"/"+n));
  const tier=[28,19,12,7,5,9,4,3,42,26,24,29,15,10,15,13,8,21,6,32,20,3,11,17,18,23,31,8,3,1,1,1,13,9,8,12];
  const files=all.map((path,index)=>{
    const count=tier[index]||7, lang=languageOf(path);
    if(lang==="CSS")return analyzeSource(path,Array.from({length:18+index%6},(_,i)=>`.orbit-${i} {\n  display: flex;\n  gap: ${4+i%12}px;\n  padding: ${6+i%8}px;\n  border-radius: 6px;\n}\n`).join("\n"));
    const targets=[all[(index+8)%all.length],all[(index+13)%all.length],...(index%3===0?[all[(index+21)%all.length]]:[])].filter(p=>p!==path&&languageOf(p)!=="CSS");
    let code=targets.map((target,i)=>`import * as dependency${i} from "${joinRelative(path,target)}";`).join("\n")+"\n\n";
    const func=basename(path).split(".")[0].replace(/[^a-z0-9]/gi,"");
    const groups=Math.max(1,Math.ceil(count/5));
    for(let i=0;i<groups;i++){
      code+=`// Normalize and validate ${func} data.\nexport function ${func}${i}(value: string, active: boolean) {\n  const normalized = value.trim();\n  const result: string[] = [];\n  const tokens = normalized.split(" ");\n`;
      for(let j=0;j<Math.min(5,count-i*5);j++)code+=`  if (tokens[${j}] !== undefined) {\n    result.push(tokens[${j}].toLowerCase());\n  }\n`;
      code+=`  return { value: result.join(" "), active, source: normalized };\n}\n\n`;
    }
    code+=Array.from({length:(index%5+1)*3},(_,i)=>`export const ${func}Option${i} = "${func.toLowerCase()}-${i}";`).join("\n");
    return analyzeSource(path,code);
  });
  return {name:"orbit-labs / orbit-notes",description:"Fictional full-stack TypeScript workspace",branch:"main",mode:"demo",files:resolveDependencies(files),totalSourceFiles:files.length,attempted:files.length,failed:0,treeTruncated:false,sourceUrl:null};
}
async function request(url, signal, fetcher=fetch){
  const res=await fetcher(url,{headers:{Accept:"application/vnd.github+json"},signal});
  if(!res.ok){let msg=res.status===404?"Repository or file not found. Make sure it is public.":res.status===403||res.status===429?"GitHub API limit or access restriction reached. Try again later.":`GitHub request failed (HTTP ${res.status}).`;throw Error(msg)}
  return res.json();
}
function spreadByFolder(tree){
  const groups=new Map();
  for(const f of tree.sort((a,b)=>a.path.localeCompare(b.path))){const folder=dirname(f.path);if(!groups.has(folder))groups.set(folder,[]);groups.get(folder).push(f)}
  const result=[]; const arrays=[...groups.values()];
  for(let round=0;result.length<tree.length;round++){for(const g of arrays)if(g[round])result.push(g[round]);}
  return result;
}
export async function analyzeGitHub(input,progress=()=>{},signal,fetcher=fetch){
  const {owner,repo}=parseRepo(input);
  const base="https://api.github.com/repos/"+encodeURIComponent(owner)+"/"+encodeURIComponent(repo);
  progress("Reading repository…");
  const meta=await request(base,signal,fetcher);
  if(meta.private)throw Error("Private repositories are not supported.");
  const branch=meta.default_branch;
  progress("Reading file tree…");
  const tree=await request(base+"/git/trees/"+encodeURIComponent(branch)+"?recursive=1",signal,fetcher);
  const sourceEntries=(tree.tree||[]).filter(f=>f.type==="blob"&&languageOf(f.path)&&!/(^|\/)(node_modules|dist|build|vendor|\.git|\.next|coverage|\.venv|__pycache__)(\/|$)/.test(f.path)&&!(/\.min\.(js|css)$/i.test(f.path)));
  const eligible=sourceEntries.filter(f=>f.size<=LIMITS.maxBytes);
  const chosen=spreadByFolder(eligible).slice(0,LIMITS.maxFiles);
  if(!chosen.length)throw Error("No supported source files under 100 KB were found.");
  const results=[];let done=0,failed=0,cursor=0,firstError="";
  const worker=async()=>{
    while(cursor<chosen.length){
      if(signal?.aborted)throw new DOMException("Cancelled","AbortError");
      const f=chosen[cursor++];
      try{
        const blob=await request(base+"/git/blobs/"+encodeURIComponent(f.sha),signal,fetcher);
        if(blob.encoding!=="base64")throw Error("Unsupported file encoding");
        const bytes=Uint8Array.from(atob(blob.content.replace(/\s/g,"")),c=>c.charCodeAt(0));
        const src=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
        if(src.includes("\0"))throw Error("Binary source");
        results.push(analyzeSource(f.path,src));
      }catch(e){if(e.name==="AbortError")throw e;failed++;firstError ||= e.message}
      progress(`Analyzing ${++done}/${chosen.length} files…`);
    }
  };
  await Promise.all(Array.from({length:Math.min(LIMITS.concurrency,chosen.length)},worker));
  if(!results.length)throw Error(firstError||"No source files could be read.");
  results.sort((a,b)=>a.path.localeCompare(b.path));
  return {name:meta.full_name,description:meta.description||"Public GitHub repository",branch,mode:"live",files:resolveDependencies(results),totalSourceFiles:sourceEntries.length,attempted:chosen.length,failed,treeTruncated:!!tree.truncated,sourceUrl:meta.html_url};
}
