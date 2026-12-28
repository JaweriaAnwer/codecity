import {makeDemo,analyzeGitHub,summarize,risk,COLORS} from './analyzer.js';
import {CityRenderer,colorFor} from './city.js';
const $=id=>document.getElementById(id);
const number=n=>new Intl.NumberFormat().format(n);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
let repository=makeDemo(),selected=null,metric="complexity",currentTab="city",expanded=new Set(),sortKey="complexity",descending=true,controller=null,requestID=0;
const tooltip=$("tooltip");
const city=new CityRenderer($("cityCanvas"),path=>select(path,false),(file,event)=>{
  if(!file||!event){tooltip.hidden=true;return}
  tooltip.hidden=false;tooltip.innerHTML=`<b>${esc(file.name)}</b><span>${number(file.loc)} lines · complexity ${file.complexity}</span>`;
  const rect=$("canvasWrap").getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
  tooltip.style.left=Math.max(5,Math.min(x+13,rect.width-215))+"px";tooltip.style.top=Math.max(5,Math.min(y-54,rect.height-65))+"px";
});
function findFile(path){return repository.files.find(f=>f.path===path)}
function getVisible(){
 const q=$("search").value.trim().toLowerCase(),lang=$("languageFilter").value,hot=$("hotspotFilter").checked;
 return repository.files.filter(f=>(!q||f.path.toLowerCase().includes(q))&&(!lang||f.lang===lang)&&(!hot||risk(f)==="high"));
}
function stats(){
 const s=summarize(repository.files);const partial=repository.mode==="live"&&(repository.files.length<repository.totalSourceFiles||repository.treeTruncated);
 $("repoName").textContent=repository.name.replace(/\s*\/\s*/," / ");
 $("repoDesc").textContent=repository.description;
 $("repoMode").textContent=repository.mode==="demo"?"DEMO DATA":partial?"SAMPLED ANALYSIS":"LIVE ANALYSIS";
 $("branchName").textContent=repository.branch;
 $("coverage").textContent=repository.mode==="demo"?"Fictional repository":`${repository.files.length}/${repository.totalSourceFiles}${repository.treeTruncated?"+":""} files analyzed`;
 const items=[
  ["Source files",number(s.count),"◫",repository.mode==="live"?`of ${number(repository.totalSourceFiles)} candidates`:"Analyzed demo files"],
  ["Lines of code",number(s.loc),"≡","Non-blank lines"],
  ["Avg. complexity",s.average.toFixed(1),"⌁","Heuristic branch score"],
  ["Local dependencies",number(s.edges),"⤫","Resolved file links"],
  ["Complexity hotspots",number(s.hotspots),"⚠","Branch score ≥ 20","hot"]
 ];
 $("kpis").innerHTML=items.map(([label,value,icon,desc,cls])=>`<article class="kpi ${cls||""}"><span class="icon">${icon}</span><span class="k-label">${label}</span><strong>${value}</strong><small>${desc}</small></article>`).join("");
 const lang=$("languageFilter");const old=lang.value;lang.innerHTML='<option value="">All languages</option>'+Object.keys(s.languages).sort().map(l=>`<option value="${esc(l)}">${esc(l)} (${s.languages[l]})</option>`).join("");if(Object.keys(s.languages).includes(old))lang.value=old;
}
function legend(){
 let title,entries;
 if(metric==="complexity"){title="Complexity";entries=[["Low · 1–8","#48cbb6"],["Moderate · 9–19","#f4ad67"],["High · 20+","#f46a88"]]}
 else if(metric==="size"){title="Lines of code";entries=[["Under 80","#52c3d6"],["80–199","#779bff"],["200+","#b4a0ff"]]}
 else if(metric==="coupling"){title="Connected files";entries=[["0–3 links","#48cbb6"],["4–6 links","#f4ad67"],["7+ links","#f46a88"]]}
 else{title="Language";entries=Object.keys(summarize(repository.files).languages).sort().map(l=>[l,COLORS[l]||"#9ea9c6"])}
 $("legend").innerHTML=`<span class="legend-title">${title}</span>`+entries.map(([t,c])=>`<span class="legend-item"><i style="background:${c}"></i>${esc(t)}</span>`).join("");
}
function renderTree(visible){
 const groups=new Map();for(const f of visible){if(!groups.has(f.folder))groups.set(f.folder,[]);groups.get(f.folder).push(f)}
 $("folderCount").textContent=new Set(repository.files.map(f=>f.folder)).size+" AREAS";
 $("visibleCount").textContent=visible.length+" files";
 $("tree").innerHTML=groups.size?[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([folder,files])=>{
  const isOpen=expanded.has(folder)||!!$("search").value.trim();
  return `<div class="folder"><button class="folder-title" data-folder="${esc(folder)}" aria-expanded="${isOpen}"><span>${isOpen?"▾":"▸"}</span><span class="folder-icon">▱</span><span class="dirname" title="${esc(folder)}">${esc(folder)}</span><span class="count">${files.length}</span></button>${isOpen?files.map(f=>`<button class="tree-file ${f.path===selected?"selected":""}" data-file="${esc(f.path)}"><i class="dot" style="background:${colorFor(f,metric)}"></i><span>${esc(f.name)}</span></button>`).join(""):""}</div>`;
 }).join(""):'<p class="muted">No matching files.</p>';
}
function renderInspector(){
 const f=findFile(selected);
 if(!f){$("selectedTag").textContent="NO FILE";$("inspectorBody").innerHTML='<div class="empty">Select a building or a file to inspect its source and dependencies.</div>';return}
 $("selectedTag").textContent=f.lang.toUpperCase();
 const rating=risk(f),riskLabel=rating==="high"?"High complexity":rating==="medium"?"Moderate complexity":"Low complexity";
 const item=(path,arrow)=>`<button class="dep-item" data-file="${esc(path)}"><span>${esc(findFile(path)?.name||path)}</span><b>${arrow}</b></button>`;
 const sourceUrl=repository.sourceUrl&&repository.sourceUrl.startsWith("https://github.com/")?repository.sourceUrl+"/blob/"+encodeURIComponent(repository.branch)+"/"+f.path.split("/").map(encodeURIComponent).join("/"):"";
 const numLines=f.source.split(/\r?\n/).length;
 $("inspectorBody").innerHTML=`<div class="inspect-content">
  <div><div class="file-icon">${esc(f.name.split(".").pop().toUpperCase().slice(0,4))}</div><h3>${esc(f.name)}</h3><div class="path">${esc(f.path)}</div>
  <span class="risk ${rating==="medium"?"med":rating}"><i class="dot" style="background:${colorFor(f,"complexity")}"></i>${riskLabel}</span>
  <div class="metric-grid"><div class="mini"><span>Lines of code</span><b>${number(f.loc)}</b></div><div class="mini"><span>Complexity</span><b>${f.complexity}</b></div><div class="mini"><span>Imports</span><b>${f.dependencies.length}</b></div><div class="mini"><span>Imported by</span><b>${f.dependents.length}</b></div></div></div>
  <div class="inspect-section"><h4>Outgoing dependencies <span class="muted">${f.dependencies.length}</span></h4>${f.dependencies.length?f.dependencies.map(p=>item(p,"↗")).join(""):"<p>No resolved local imports in the analyzed files.</p>"}</div>
  <div class="inspect-section"><h4>Incoming dependencies <span class="muted">${f.dependents.length}</span></h4>${f.dependents.length?f.dependents.map(p=>item(p,"↙")).join(""):"<p>No analyzed files import this file.</p>"}</div>
  <div class="inspect-section"><h4>Source preview <span class="muted">${numLines} lines</span></h4><pre class="source-preview">${esc(f.source.split(/\r?\n/).slice(0,18).join("\n"))}</pre>${sourceUrl?`<a class="file-link" target="_blank" rel="noreferrer" href="${esc(sourceUrl)}">View on GitHub</a>`:`<button class="file-link" style="width:100%" id="copySource">Copy example source</button>`}</div>
  <div class="inspect-section"><p>${rating==="high"?"Review branch-heavy functions and consider splitting responsibilities.":rating==="medium"?"Review branching and test important execution paths.":"Low branch count is not proof of correctness."} This is an approximate signal, not a defect.</p></div>
 </div>`;
}
function renderCity(){
 const visible=getVisible();
 if(selected&&!visible.some(f=>f.path===selected))selected=visible[0]?.path||null;
 if(!selected&&visible.length)selected=visible[0].path;
 renderTree(visible);renderInspector();legend();
 $("cityLabel").textContent=`${visible.length} BUILDINGS · ${new Set(visible.map(f=>f.folder)).size} DISTRICTS`;
 const paths=new Set(visible.map(f=>f.path));
 const edges=visible.reduce((a,f)=>a+f.dependencies.filter(p=>paths.has(p)).length,0);
 $("edgeCount").textContent=edges+" local connections";
 city.update({visible:paths,metric,edges:$("edgeToggle").checked,selected});
}
function select(path,goCity=true){
 const f=findFile(path);if(!f)return;
 if(goCity||!getVisible().some(file=>file.path===path)){
  $("search").value="";$("languageFilter").value="";$("hotspotFilter").checked=false;setTab("city");
 }
 selected=path;expanded.add(f.folder);renderCity();
}
function report(){
 const summary=summarize(repository.files);
 return {project:"CodeCity Studio",generatedAt:new Date().toISOString(),repository:repository.name,branch:repository.branch,source:repository.mode,coverage:{analyzed:repository.files.length,candidates:repository.totalSourceFiles,attempted:repository.attempted,failed:repository.failed,truncatedTree:repository.treeTruncated},methodology:{loc:"Non-blank lines, comments included",complexity:"Heuristic branch score; not formal cyclomatic complexity",dependencies:"Local imports resolved among analyzed files",sampling:"Maximum 30 supported source files, under 100 KB per file; directory-spread ordering"},summary,files:repository.files.map(({source,imports,...file})=>file)};
}
function exportReport(){
 const blob=new Blob([JSON.stringify(report(),null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="codecity-"+repository.name.replace(/[^a-z0-9]+/gi,"-").toLowerCase()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderInsights(){
 const s=summarize(repository.files),top=[...repository.files].sort((a,b)=>b.complexity-a.complexity).slice(0,5),coupled=[...repository.files].sort((a,b)=>(b.dependencies.length+b.dependents.length)-(a.dependencies.length+a.dependents.length)).slice(0,5),lang=Object.entries(s.languages).sort((a,b)=>b[1]-a[1]);const groups={};for(const f of repository.files)groups[f.folder]=(groups[f.folder]||0)+f.loc;
 const size=Object.entries(groups).sort((a,b)=>b[1]-a[1]).slice(0,8);
 const rows=(entries,max,format=number)=>entries.map(([label,value])=>`<div class="bar-row"><span title="${esc(label)}">${esc(label)}</span><div class="bar-bg"><div class="bar-fill" style="width:${value/max*100}%"></div></div><span class="muted">${format(value)}</span></div>`).join("");
 const entry=(f,n,cls)=>`<button class="insight-item" data-file="${esc(f.path)}"><span><strong>${esc(f.name)}</strong><small>${esc(f.folder)}</small></span><span class="score ${cls}">${n}</span></button>`;
 $("insightsView").innerHTML=`<div class="page-head"><div><h2>Repository insights</h2><p>Identify files worth reviewing and understand code distribution.</p></div><button class="outline" data-export>Export JSON report</button></div><div class="insight-grid">
 <div class="insight-box"><h3>Highest branch scores</h3><p>Review candidates — not a ranking of software quality.</p><div class="insight-list">${top.map(f=>entry(f,f.complexity,"")).join("")}</div></div>
 <div class="insight-box"><h3>Most connected files</h3><p>Incoming and outgoing resolved file links.</p><div class="insight-list">${coupled.map(f=>entry(f,f.dependencies.length+f.dependents.length,"neutral")).join("")}</div></div>
 <div class="insight-box"><h3>Source language distribution</h3><p>Number of analyzed files per language.</p>${rows(lang,Math.max(1,...lang.map(x=>x[1])))}</div>
 <div class="insight-box"><h3>Largest directories</h3><p>Non-blank lines across analyzed files.</p>${rows(size,Math.max(1,...size.map(x=>x[1])))}</div>
 </div><p class="page-note">${esc(repository.mode==="demo"?"Example data is fictional.":`Coverage: ${repository.files.length} of ${repository.totalSourceFiles} detected eligible-language source files.`)} Complexity and dependency extraction are approximate.</p>`;
}
function renderFiles(query=""){
 const view=$("filesView");const prev=view.querySelector("#tableSearch");if(!prev){view.innerHTML='<div class="page-head"><div><h2>Analyzed source files</h2><p>Sort and inspect the files included in the current report.</p></div><input id="tableSearch" class="filetable-search" placeholder="Search file paths" aria-label="Search file paths"></div><div class="table-wrap"><table><thead id="tableHead"></thead><tbody id="tableBody"></tbody></table></div><p class="page-note" id="tableNote"></p>';view.querySelector("#tableSearch").addEventListener("input",e=>renderFiles(e.target.value));}
 else if(query===""&&prev.value)query=prev.value;
 const sortVal=f=>sortKey==="coupling"?f.dependencies.length+f.dependents.length:f[sortKey];
 const files=repository.files.filter(f=>f.path.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>{let av=sortVal(a),bv=sortVal(b);let cmp=typeof av==="string"?av.localeCompare(bv):av-bv;return descending?-cmp:cmp});
 const columns=[["path","File path"],["lang","Language"],["loc","Lines"],["complexity","Complexity"],["coupling","Coupling"]];
 $("tableHead").innerHTML="<tr>"+columns.map(([key,label])=>`<th><button data-sort="${key}">${label}${sortKey===key?(descending?" ↓":" ↑"):""}</button></th>`).join("")+"</tr>";
 $("tableBody").innerHTML=files.map(f=>`<tr><td><button class="table-link" data-file="${esc(f.path)}">${esc(f.path)}</button></td><td>${esc(f.lang)}</td><td>${number(f.loc)}</td><td><span class="table-score ${risk(f)}">${f.complexity}</span></td><td>${f.dependencies.length+f.dependents.length}</td></tr>`).join("")||'<tr><td colspan="5">No matching analyzed files.</td></tr>';
 $("tableNote").textContent=`${files.length} of ${repository.files.length} analyzed files. Select a file to open it in the city.`;
}
function setTab(tab){
 currentTab=tab;document.querySelectorAll(".nav").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
 $("cityView").style.display=tab==="city"?"":"none";$("insightsView").hidden=tab!=="insights";$("filesView").hidden=tab!=="files";
 if(tab==="city"){renderCity();requestAnimationFrame(()=>city.resize())}if(tab==="insights")renderInsights();if(tab==="files")renderFiles();
}
function load(data){
 repository=data;selected=[...data.files].sort((a,b)=>b.complexity-a.complexity)[0]?.path||null;expanded=new Set(selected?[findFile(selected).folder]:[]);
 $("search").value="";$("languageFilter").value="";$("hotspotFilter").checked=false;$("edgeToggle").checked=true;
 stats();city.setFiles(repository.files);city.reset();renderCity();$("isoBtn").classList.add("selected");$("topBtn").classList.remove("selected");if(currentTab!=="city")setTab(currentTab);
}
async function runAnalysis(url,progress,signal){
 // The static hosted edition uses the public GitHub API directly.
 // The standalone Node edition injects its same-origin API configuration.
 if(window.CODECITY_BACKEND){
  progress("Analyzing with server…");
  const response=await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url}),signal});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||"Analysis failed.");
  return data;
 }
 return analyzeGitHub(url,progress,signal);
}
$("repoForm").addEventListener("submit",async e=>{
 e.preventDefault();controller?.abort();controller=new AbortController();const id=++requestID;const btn=$("analyzeBtn"),status=$("loadStatus");btn.disabled=true;btn.textContent="Analyzing…";status.classList.remove("error");
 try{const data=await runAnalysis($("repoUrl").value,message=>{if(id===requestID)status.textContent=message},controller.signal);if(id!==requestID)return;load(data);setTab("city");status.textContent=data.failed?`Loaded ${data.files.length} files · ${data.failed} failed`:`Loaded ${data.files.length} files`;}
 catch(e){if(id===requestID&&e.name!=="AbortError"){status.textContent=e instanceof TypeError?"Network request failed. Check your internet connection.":e.message;status.classList.add("error")}}
 finally{if(id===requestID){btn.disabled=false;btn.textContent="Analyze repo";controller=null}}
});
$("demoBtn").addEventListener("click",()=>{controller?.abort();requestID++;controller=null;$("analyzeBtn").disabled=false;$("analyzeBtn").textContent="Analyze repo";$("repoUrl").value="";$("loadStatus").textContent="Example loaded";$("loadStatus").classList.remove("error");load(makeDemo());setTab("city")});
$("search").addEventListener("input",renderCity);$("languageFilter").addEventListener("change",renderCity);$("hotspotFilter").addEventListener("change",renderCity);$("edgeToggle").addEventListener("change",renderCity);
$("resetFilters").addEventListener("click",()=>{$("search").value="";$("languageFilter").value="";$("hotspotFilter").checked=false;$("edgeToggle").checked=true;renderCity()});
$("exportBtn").addEventListener("click",exportReport);$("helpBtn").addEventListener("click",()=>$("guide").showModal());$("methodBtn").addEventListener("click",()=>$("guide").showModal());
$("isoBtn").addEventListener("click",()=>{city.reset();$("isoBtn").classList.add("selected");$("topBtn").classList.remove("selected")});$("topBtn").addEventListener("click",()=>{city.top();$("topBtn").classList.add("selected");$("isoBtn").classList.remove("selected")});$("zoomIn").addEventListener("click",()=>city.changeZoom(1.15));$("zoomOut").addEventListener("click",()=>city.changeZoom(.87));$("rotateBtn").addEventListener("click",()=>city.orbit());$("resetView").addEventListener("click",()=>{$("isoBtn").click()});
document.addEventListener("click",async e=>{
 const btn=e.target.closest("button");if(!btn)return;
 if(btn.dataset.tab)setTab(btn.dataset.tab);
 if(btn.dataset.metric){metric=btn.dataset.metric;document.querySelectorAll("[data-metric]").forEach(b=>b.classList.toggle("selected",b===btn));renderCity()}
 if(btn.dataset.folder){const name=btn.dataset.folder;if(expanded.has(name))expanded.delete(name);else expanded.add(name);renderTree(getVisible())}
 if(btn.dataset.file)select(btn.dataset.file,currentTab!=="city");
 if(btn.dataset.sort){if(sortKey===btn.dataset.sort)descending=!descending;else {sortKey=btn.dataset.sort;descending=!["path","lang"].includes(sortKey)}renderFiles($("tableSearch").value)}
 if(btn.hasAttribute("data-export"))exportReport();
 if(btn.id==="copySource"){try{await navigator.clipboard.writeText(findFile(selected).source);btn.textContent="Copied"}catch{btn.textContent="Unable to copy"}}
});
document.addEventListener("keydown",e=>{if(e.key==="/"&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)&&!$("guide").open){e.preventDefault();setTab("city");$("search").focus()}});
load(repository);
