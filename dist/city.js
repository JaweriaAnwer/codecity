import {COLORS,risk} from './analyzer.js';
export const PALETTE={low:"#48cbb6",medium:"#9d8df7",high:"#f46a88",amber:"#f4ad67"};
export function colorFor(file,metric){
  if(metric==="language")return COLORS[file.lang]||"#9ea9c6";
  if(metric==="complexity")return file.complexity>=20?PALETTE.high:file.complexity>=9?PALETTE.amber:PALETTE.low;
  if(metric==="coupling"){const v=file.dependencies.length+file.dependents.length;return v>=7?PALETTE.high:v>=4?PALETTE.amber:PALETTE.low}
  return file.loc>=200?"#b4a0ff":file.loc>=80?"#779bff":"#52c3d6";
}
function rgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function tone(hex,f,alpha=1){const c=rgb(hex).map(n=>Math.round(Math.min(255,n*f)));return `rgba(${c.join(",")},${alpha})`}
function poly(ctx,points,fill,stroke,width=1){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function inside(p,v){let yes=false;for(let i=0,j=v.length-1;i<v.length;j=i++){const a=v[i],b=v[j];if(((a.y>p.y)!==(b.y>p.y))&&(p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x))yes=!yes}return yes}
export class CityRenderer{
  constructor(canvas,onPick,onHover){
    this.canvas=canvas;this.ctx=canvas.getContext("2d");this.onPick=onPick;this.onHover=onHover;this.yaw=.72;this.pitch=.56;this.zoom=1;this.metric="complexity";this.edges=true;this.files=[];this.visible=new Set();this.selected=null;this.hovered=null;this.blocks=[];this.buildings=[];this.hit=[];this.size={w:0,h:0};this.drag=null;
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas.parentElement);
    canvas.addEventListener("pointerdown",e=>{canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY};canvas.classList.add("dragging")});
    canvas.addEventListener("pointermove",e=>{
      if(this.drag){const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;this.drag.x=e.clientX;this.drag.y=e.clientY;this.yaw+=dx*.009;if(this.pitch<1.5)this.pitch=Math.max(.22,Math.min(1.4,this.pitch+dy*.004));this.onHover(null,e);this.draw();}
      else{const file=this.pick(e);const old=this.hovered;this.hovered=file?.path||null;this.onHover(file,e);canvas.style.cursor=file?"pointer":"grab";if(old!==this.hovered)this.draw();}
    });
    canvas.addEventListener("pointerup",e=>{if(this.drag&&Math.hypot(e.clientX-this.drag.startX,e.clientY-this.drag.startY)<5){const file=this.pick(e);if(file)this.onPick(file.path)}this.drag=null;canvas.classList.remove("dragging")});
    canvas.addEventListener("pointercancel",()=>{this.drag=null;canvas.classList.remove("dragging")});
    canvas.addEventListener("pointerleave",()=>{this.hovered=null;this.onHover(null);this.draw()});
    canvas.addEventListener("wheel",e=>{e.preventDefault();this.changeZoom(e.deltaY<0?1.13:.89)},{passive:false});
  }
  resize(){const r=this.canvas.parentElement.getBoundingClientRect();if(!r.width||!r.height)return;let d=Math.min(devicePixelRatio||1,2);this.canvas.width=Math.round(r.width*d);this.canvas.height=Math.round(r.height*d);this.canvas.style.width=r.width+"px";this.canvas.style.height=r.height+"px";this.size={w:r.width,h:r.height,d};this.draw()}
  setFiles(files){this.files=files;const groups=new Map();for(const f of files){if(!groups.has(f.folder))groups.set(f.folder,[]);groups.get(f.folder).push(f)}
    const entries=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]));const cols=Math.max(1,Math.ceil(Math.sqrt(entries.length)));const rows=Math.max(1,Math.ceil(entries.length/cols));const largest=Math.max(1,...entries.map(e=>e[1].length));const innerCols=Math.max(2,Math.ceil(Math.sqrt(largest)));const innerRows=Math.max(2,Math.ceil(largest/innerCols));const bw=innerCols*26+13,bd=innerRows*26+11;const sx=bw+19,sz=bd+19;
    this.blocks=[];this.buildings=[];entries.forEach(([folder,fs],index)=>{const cx=(index%cols-(cols-1)/2)*sx,cz=(Math.floor(index/cols)-(rows-1)/2)*sz;this.blocks.push({folder,cx,cz,w:bw,d:bd});fs.sort((a,b)=>a.name.localeCompare(b.name)).forEach((file,i)=>{const x=cx-bw/2+20+(i%innerCols)*26,z=cz-bd/2+18+Math.floor(i/innerCols)*26;this.buildings.push({file,x,z,w:Math.max(12,Math.min(20,11+Math.log2(file.loc+1))),d:Math.max(12,Math.min(19,10+Math.log2(file.loc+1))),h:Math.min(120,Math.max(7,Math.sqrt(file.loc)*5.4))})})});
    this.extent={x:cols*sx/2+15,z:rows*sz/2+15};this.draw()
  }
  update({visible,metric,edges,selected}){this.visible=new Set(visible);this.metric=metric;this.edges=edges;this.selected=selected;this.draw()}
  changeZoom(factor){this.zoom=Math.max(.45,Math.min(2.8,this.zoom*factor));this.draw()}
  reset(){this.yaw=.72;this.pitch=.56;this.zoom=1;this.draw()}
  top(){this.pitch=Math.PI/2;this.yaw=0;this.zoom=.92;this.draw()}
  orbit(){this.yaw+=Math.PI/4;this.draw()}
  project(x,y,z){return{x:this.ox+(x*this.c-z*this.s)*this.scale,y:this.oy+((x*this.s+z*this.c)*this.sp-y*this.cp)*this.scale}}
  groundRect(x,z,w,d,y=0){return [[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]].map(p=>this.project(...p))}
  draw(){
    if(!this.size.w||!this.extent)return;const {w,h,d}=this.size,ctx=this.ctx;ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
    let bg=ctx.createRadialGradient(w*.48,h*.46,0,w*.5,h*.5,Math.max(w,h)*.76);bg.addColorStop(0,"#17273c");bg.addColorStop(.63,"#0d1727");bg.addColorStop(1,"#080d17");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    this.c=Math.cos(this.yaw);this.s=Math.sin(this.yaw);this.sp=Math.sin(this.pitch);this.cp=Math.cos(this.pitch);
    const ex=this.extent.x,ez=this.extent.z;
    const horizontal=(Math.abs(this.c)*ex+Math.abs(this.s)*ez)*2;
    const vertical=(Math.abs(this.s)*ex+Math.abs(this.c)*ez)*2*this.sp+85*this.cp;
    this.scale=Math.min((w-62)/horizontal,(h-45)/vertical)*this.zoom;this.ox=w/2;this.oy=h*.53+Math.min(30,60*this.cp*this.scale);
    // Subtle world grid and dark block foundations.
    const gx=ex+130,gz=ez+130;ctx.lineWidth=.7;
    for(let x=-gx;x<=gx;x+=20){const a=this.project(x,0,-gz),b=this.project(x,0,gz);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle="#33445d32";ctx.stroke()}
    for(let z=-gz;z<=gz;z+=20){const a=this.project(-gx,0,z),b=this.project(gx,0,z);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle="#33445d32";ctx.stroke()}
    const p=this.groundRect(0,0,ex*2-10,ez*2-10,-2);poly(ctx,p,"#101b2bdd","#354a6477");
    for(const b of this.blocks){const occupied=this.buildings.some(v=>v.file.folder===b.folder&&this.visible.has(v.file.path));poly(ctx,this.groundRect(b.cx,b.cz,b.w+4,b.d+4,-1),"#090f1a","#2b3a4a");poly(ctx,this.groundRect(b.cx,b.cz,b.w,b.d,0),occupied?"#202e43":"#121e2d","#3e556c",.8);const inner=this.groundRect(b.cx,b.cz,b.w-6,b.d-6,.1);poly(ctx,inner,null,"#40577655",.6)}
    const byPath=new Map(this.buildings.map(b=>[b.file.path,b]));
    if(this.edges){
      for(const b of this.buildings){if(!this.visible.has(b.file.path))continue;for(const dest of b.file.dependencies){const t=byPath.get(dest);if(!t||!this.visible.has(dest))continue;const active=b.file.path===this.selected||dest===this.selected;
        const points=[[b.x,.8,b.z],[b.x,.8,(b.z+t.z)*.5],[t.x,.8,(b.z+t.z)*.5],[t.x,.8,t.z]].map(a=>this.project(...a));ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);points.slice(1).forEach(a=>ctx.lineTo(a.x,a.y));ctx.strokeStyle=active?"#b8a5ffcb":"#6c9fe543";ctx.lineWidth=active?2:1;ctx.stroke();
      }}
    }
    // Directory text as projected screen labels, with a translucent backing.
    for(const b of this.blocks){const label=b.folder.length>22?"…"+b.folder.slice(-20):b.folder;const a=this.project(b.cx,1,b.cz+b.d/2+4);ctx.font="10px ui-monospace,monospace";const tw=ctx.measureText(label).width+11;ctx.fillStyle="#111c2dbb";ctx.fillRect(a.x-tw/2,a.y-5,tw,14);ctx.fillStyle="#a7bad6";ctx.textAlign="center";ctx.fillText(label,a.x,a.y+5)}
    const sorted=this.buildings.filter(b=>this.visible.has(b.file.path)).sort((a,b)=>(a.x*this.s+a.z*this.c)-(b.x*this.s+b.z*this.c));this.hit=[];
    for(const b of sorted)this.building(b);
    if(!sorted.length){ctx.fillStyle="#b6c3d5";ctx.font="14px system-ui";ctx.textAlign="center";ctx.fillText("No files match your filters.",w/2,h/2)}
  }
  building(b){
    const ctx=this.ctx,f=b.file,selected=f.path===this.selected,hover=f.path===this.hovered,c=colorFor(f,this.metric);
    const x1=b.x-b.w/2,x2=b.x+b.w/2,z1=b.z-b.d/2,z2=b.z+b.d/2,y=b.h,p=(x,y,z)=>this.project(x,y,z);
    const top=[p(x1,y,z1),p(x2,y,z1),p(x2,y,z2),p(x1,y,z2)];
    const xface=this.s>=0?x2:x1,zface=this.c>=0?z2:z1;
    const fa=[p(xface,0,z1),p(xface,0,z2),p(xface,y,z2),p(xface,y,z1)],fb=[p(x1,0,zface),p(x2,0,zface),p(x2,y,zface),p(x1,y,zface)];
    poly(ctx,this.groundRect(b.x+3,b.z+4,b.w+5,b.d+5,.2),"#080d18b0");
    if(selected||hover){ctx.save();ctx.shadowColor=c;ctx.shadowBlur=15;poly(ctx,this.groundRect(b.x,b.z,b.w+5,b.d+5,1),tone(c,.7,.5),c,1.5);ctx.restore()}
    const edge=selected?"#e9e3ff":hover?"#e1dfff":tone(c,.95,.73);
    poly(ctx,fa,tone(c,.42),edge,selected?1.6:.65);poly(ctx,fb,tone(c,.66),edge,selected?1.6:.65);
    const floors=Math.min(11,Math.floor(y/9));if(this.pitch<1.4&&this.scale>.48){
      for(let i=1;i<=floors;i++){
        let yy=y*i/(floors+1);const a=p(xface,yy,z1+2),k=p(xface,yy,z2-2),m=p(x1+2,yy,zface),n=p(x2-2,yy,zface);
        for(const [v1,v2] of [[a,k],[m,n]]){ctx.beginPath();ctx.moveTo(v1.x,v1.y);ctx.lineTo(v2.x,v2.y);ctx.strokeStyle=tone(c,1.18,i%3===0?.44:.23);ctx.lineWidth=.75;ctx.stroke()}
      }
    }
    poly(ctx,top,tone(c,1.13),edge,selected?1.6:.9);
    if(this.scale>.65){const roof=this.groundRect(b.x,b.z,b.w*.63,b.d*.63,y+.1);poly(ctx,roof,tone(c,.95,.55),tone("#ffffff",1,.26),.5)}
    if(selected){ctx.save();ctx.shadowColor=c;ctx.shadowBlur=10;poly(ctx,top,null,"#f5eeff",2);ctx.restore();const a=p(b.x,y+8,b.z);ctx.fillStyle="#e5dcff";ctx.beginPath();ctx.arc(a.x,a.y,3,0,Math.PI*2);ctx.fill();ctx.font="bold 10px ui-monospace,monospace";const label=f.name.length>23?f.name.slice(0,20)+"…":f.name;const width=ctx.measureText(label).width+14;ctx.fillStyle="#292244e8";ctx.fillRect(a.x-width/2,a.y-24,width,18);ctx.strokeStyle="#a99afc";ctx.lineWidth=.7;ctx.strokeRect(a.x-width/2,a.y-24,width,18);ctx.fillStyle="#f2edff";ctx.textAlign="center";ctx.fillText(label,a.x,a.y-12)}
    this.hit.push({file:f,polys:[top,fa,fb]});
  }
  pick(event){const r=this.canvas.getBoundingClientRect(),pt={x:event.clientX-r.left,y:event.clientY-r.top};for(let i=this.hit.length-1;i>=0;i--){if(this.hit[i].polys.some(p=>inside(pt,p)))return this.hit[i].file}return null}
}
