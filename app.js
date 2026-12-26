'use strict';
/* =====================================================================
   1. REFERENCIAS, CONSTANTES Y ESTADO
   ===================================================================== */
const canvas = document.getElementById('lienzo');
const ctx    = canvas.getContext('2d');
const editor = document.getElementById('editor');
const statsEl= document.getElementById('stats');
const toastsEl=document.getElementById('toasts');
const fileIn = document.getElementById('fileInput');

const BG='#101012', NODE_BG='#1e1e24', NODE_STROKE='#33333b',
      NODE_STROKE_HOVER='#52525c', INK='#d9d9de', INK_ROOT='#f2f2f5',
      LINK_C='#3a3a42', LINK_HI='#70707c', ACCENT='#d3a557',
      NODE_FONT='"Space Grotesk","Segoe UI",sans-serif', FS=13.5,
      LS_KEY='mapa-mental:v1';

let W=0, H=0, dpr=1;                       // dimensiones lógicas y densidad
let nodes=[], links=[], ghosts=[];         // grafo + animaciones de salida
let selected=null, hoverNode=null, hoverBtn=null;
let linkDrag=null, linkDrop=null;          // arrastre del asa "+"
let editing=null, editPrev='', editIsNew=false;
let alpha=0, simWasActive=false;           // energía de la simulación
let idSeq=0, saveT=0;
const cam={x:0,y:0,k:1}, camT={x:0,y:0,k:1}; // cámara actual / objetivo (interpolada)
const ctxAnim=new Map();                   // animación de aparición de botones +/×

/* =====================================================================
   2. UTILIDADES
   ===================================================================== */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const uid=()=>'n'+(++idSeq).toString(36)+Math.random().toString(36).slice(2,6);
const easeOutCubic=t=>1-Math.pow(1-t,3);
const easeOutBack=t=>{const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(t-1,3)+c1*Math.pow(t-1,2);};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function toast(msg,type='ok'){
  const el=document.createElement('div'); el.className='toast';
  el.innerHTML=`<span class="dot ${type}"></span>${esc(msg)}`;
  toastsEl.appendChild(el);
  setTimeout(()=>{el.classList.add('out');setTimeout(()=>el.remove(),350);},2600);
}
function updateStats(){
  statsEl.textContent = nodes.length+(nodes.length===1?' nodo':' nodos')
    +' · '+links.length+(links.length===1?' enlace':' enlaces');
}
function heat(v){ alpha=Math.max(alpha,v); }

/* =====================================================================
   3. TEXTO: MEDICIÓN Y LAYOUT DE CÁPSULAS
   El ancho del nodo se ajusta dinámicamente al texto; si excede el
   máximo, el texto se parte en dos líneas (con elipsis si sobra).
   ===================================================================== */
function measure(s){ ctx.font=`500 ${FS}px ${NODE_FONT}`; return ctx.measureText(s).width; }

function truncateStr(s,maxW){
  if(measure(s)<=maxW) return s;
  while(s.length>1 && measure(s+'…')>maxW) s=s.slice(0,-1);
  return s+'…';
}
function wrapText(text,maxW){
  text=String(text||'').replace(/\s+/g,' ').trim();
  if(!text) return [''];
  const words=[];                          // partir palabras kilométricas
  for(const w of text.split(' ')){
    if(!w) continue;
    if(measure(w)<=maxW){words.push(w);continue;}
    let piece='';
    for(const ch of w){ if(piece&&measure(piece+ch)>maxW){words.push(piece);piece=ch;} else piece+=ch; }
    if(piece) words.push(piece);
  }
  const lines=[]; let cur='';
  for(const w of words){
    const t=cur?cur+' '+w:w;
    if(!cur||measure(t)<=maxW){cur=t;continue;}
    lines.push(cur); cur=w;
  }
  if(cur) lines.push(cur);
  if(lines.length>2) return [lines[0], truncateStr(lines.slice(1).join(' '),maxW)];
  return lines;
}
function layoutNode(n,maxW=210){
  n.lines=wrapText(n.text,maxW);
  let w=0; for(const l of n.lines) w=Math.max(w,measure(l));
  n.w=Math.max(58,Math.ceil(w)+38);
  n.h=n.lines.length>1?52:36;
}

/* =====================================================================
   4. FÁBRICAS DE NODOS Y ENLACES
   ===================================================================== */
function makeNode(text,x,y,animate){
  const n={id:uid(),text:String(text??''),x,y,vx:0,vy:0,_vx:0,_vy:0,
           born:animate?performance.now():0};
  layoutNode(n); nodes.push(n); return n;
}
function makeLink(s,t,animate){ return {s,t,born:animate?performance.now():0}; }
function centroid(){
  if(!nodes.length) return {x:0,y:0};
  let x=0,y=0; for(const n of nodes){x+=n.x;y+=n.y;}
  return {x:x/nodes.length,y:y/nodes.length};
}

/* =====================================================================
   5. FÍSICA (force-directed, paso fijo a 60 Hz)
   Resortes + repulsión con cutoff + gravedad suave + colisión elíptica.
   ===================================================================== */
function step(){
  if(alpha<=0.002 && !dragNode){
    if(simWasActive){ simWasActive=false; persist(); } // asentado → guardar
    return;
  }
  const A=Math.max(alpha, dragNode?0.5:0);

  // Resortes: longitud de reposo dependiente del ancho de ambas cápsulas
  for(const l of links){
    const dx=l.t.x-l.s.x, dy=l.t.y-l.s.y;
    const d=Math.hypot(dx,dy)||1e-4;
    const L=90+(l.s.w+l.t.w)/2;
    const f=(d-L)*0.028*Math.min(1,A*1.6);
    const fx=dx/d*f, fy=dy/d*f;
    if(l.s!==dragNode){l.s.vx+=fx;l.s.vy+=fy;}
    if(l.t!==dragNode){l.t.vx-=fx;l.t.vy-=fy;}
  }
  // Repulsión de pares (con cutoff de distancia)
  const REP=15000, CUT2=760*760;
  for(let i=0;i<nodes.length;i++){
    const p=nodes[i];
    for(let j=i+1;j<nodes.length;j++){
      const q=nodes[j];
      const dx=q.x-p.x, dy=q.y-p.y, d2=dx*dx+dy*dy;
      if(d2>CUT2) continue;
      const d=Math.sqrt(d2)||1e-4;
      let f=REP*A/d2; if(f>7)f=7;
      const fx=dx/d*f, fy=dy/d*f;
      if(q!==dragNode){q.vx+=fx;q.vy+=fy;}
      if(p!==dragNode){p.vx-=fx;p.vy-=fy;}
    }
  }
  // Gravedad suave hacia el origen (mantiene el grafo compacto)
  for(const n of nodes){ if(n===dragNode)continue; n.vx-=n.x*0.0022*A; n.vy-=n.y*0.0022*A; }
  // Integración con fricción y tope de velocidad
  for(const n of nodes){
    if(n===dragNode){n.vx=0;n.vy=0;continue;}
    n.vx*=0.6; n.vy*=0.6;
    const v=Math.hypot(n.vx,n.vy);
    if(v>11){n.vx*=11/v;n.vy*=11/v;}
    n.x+=n.vx; n.y+=n.vy;
  }
  // Colisión elíptica (2 relajaciones): evita solapados respetando proporciones
  for(let it=0;it<2;it++) collide();
  alpha*=0.988; if(alpha<0.002) alpha=0;
  simWasActive=true;
}
function collide(){
  const pad=16;
  for(let i=0;i<nodes.length;i++){
    const p=nodes[i];
    for(let j=i+1;j<nodes.length;j++){
      const q=nodes[j];
      const rx=(p.w+q.w)/2+pad, ry=(p.h+q.h)/2+pad;
      const dx=q.x-p.x, dy=q.y-p.y;
      if(Math.abs(dx)>rx||Math.abs(dy)>ry) continue;   // descarte rápido
      const e=Math.hypot(dx/rx,dy/ry);
      if(e>=1) continue;
      if(e<1e-4){ q.x+=(Math.random()-.5)*4; q.y+=(Math.random()-.5)*4; continue; }
      const s=(1-e)*0.5, mx=dx*s*0.5, my=dy*s*0.5;
      if(p===dragNode){ q.x+=dx*s; q.y+=dy*s; }
      else if(q===dragNode){ p.x-=dx*s; p.y-=dy*s; }
      else { p.x-=mx; p.y-=my; q.x+=mx; q.y+=my; }
    }
  }
}

/* =====================================================================
   6. CÁMARA (pan inmediato, zoom interpolado → suavidad tipo Figma)
   ===================================================================== */
function w2s(x,y){ return {x:(x-cam.x)*cam.k+W/2, y:(y-cam.y)*cam.k+H/2}; }
function s2w(x,y){ return {x:(x-W/2)/cam.k+cam.x, y:(y-H/2)/cam.k+cam.y}; }

function fitView(){
  if(!nodes.length){ camT.x=0;camT.y=0;camT.k=1; return; }
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const n of nodes){
    x0=Math.min(x0,n.x-n.w/2); x1=Math.max(x1,n.x+n.w/2);
    y0=Math.min(y0,n.y-n.h/2); y1=Math.max(y1,n.y+n.h/2);
  }
  const pad=90;
  camT.k=clamp(Math.min(W/(x1-x0+pad*2), H/(y1-y0+pad*2)), 0.15, 1.4);
  camT.x=(x0+x1)/2; camT.y=(y0+y1)/2;
  markDirty();
}

/* =====================================================================
   7. RENDER
   ===================================================================== */
function capsulePath(x,y,w,h,r){
  ctx.beginPath();
  if(ctx.roundRect){ ctx.roundRect(x,y,w,h,r); return; }
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);     ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
}

function drawGrid(){
  let s=44; while(s*cam.k<26) s*=2;             // nivel de detalle adaptativo
  const k=cam.k;
  const x0=Math.floor((cam.x-W/(2*k))/s)*s, x1=cam.x+W/(2*k);
  const y0=Math.floor((cam.y-H/(2*k))/s)*s, y1=cam.y+H/(2*k);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle='#1a1a1f';
  for(let x=x0;x<=x1;x+=s) for(let y=y0;y<=y1;y+=s){
    const sx=(x-cam.x)*k+W/2, sy=(y-cam.y)*k+H/2;
    ctx.fillRect(sx-0.6,sy-0.6,1.2,1.2);
  }
}

function drawGhosts(now){
  for(let i=ghosts.length-1;i>=0;i--){
    const g=ghosts[i], t=(now-g.t0)/260;
    if(t>=1){ ghosts.splice(i,1); continue; }
    ctx.globalAlpha=(1-t)*0.8;
    ctx.strokeStyle=LINK_C; ctx.lineWidth=1/cam.k;
    ctx.beginPath();
    for(const L of g.links){ ctx.moveTo(L.x1,L.y1); ctx.lineTo(L.x2,L.y2); }
    ctx.stroke();
    const sc=1-0.15*t;
    ctx.save(); ctx.translate(g.x,g.y); ctx.scale(sc,sc);
    capsulePath(-g.w/2,-g.h/2,g.w,g.h,g.h/2);
    ctx.fillStyle=NODE_BG; ctx.fill(); ctx.strokeStyle=NODE_STROKE; ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha=1;
}

function draw(now){
  const k=cam.k;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle=BG; ctx.fillRect(0,0,W,H);
  drawGrid();
  ctx.setTransform(dpr*k,0,0,dpr*k, dpr*(W/2-cam.x*k), dpr*(H/2-cam.y*k));

  /* --- Enlaces --- */
  const hi = linkDrag?linkDrag.source:(hoverNode||selected);
  ctx.lineWidth=1/k; ctx.lineCap='round';
  const anim=[], fresh=[];
  ctx.strokeStyle=LINK_C; ctx.beginPath();
  for(const l of links){
    if(l.born && now-l.born<320){ anim.push(l); continue; }
    if(l.s===hi||l.t===hi){ fresh.push(l); continue; }
    ctx.moveTo(l.s.x,l.s.y); ctx.lineTo(l.t.x,l.t.y);
  }
  ctx.stroke();
  ctx.strokeStyle=LINK_HI; ctx.beginPath();
  for(const l of fresh){ ctx.moveTo(l.s.x,l.s.y); ctx.lineTo(l.t.x,l.t.y); }
  ctx.stroke();
  for(const l of anim){
    ctx.globalAlpha=easeOutCubic((now-l.born)/320);
    ctx.strokeStyle=LINK_C; ctx.beginPath();
    ctx.moveTo(l.s.x,l.s.y); ctx.lineTo(l.t.x,l.t.y); ctx.stroke();
  }
  ctx.globalAlpha=1;

  drawGhosts(now);

  /* --- Nodos --- */
  for(const n of nodes){
    const sc=n.born?easeOutBack(Math.min(1,(now-n.born)/320)):1;
    ctx.save(); ctx.translate(n.x,n.y); if(sc!==1) ctx.scale(sc,sc);
    const hovered=n===hoverNode, sel=n===selected, drop=linkDrop===n;
    capsulePath(-n.w/2,-n.h/2,n.w,n.h,n.h/2);
    ctx.fillStyle=NODE_BG; ctx.fill();
    ctx.lineWidth=(sel?1.6:1.1)/k;
    ctx.strokeStyle = drop||sel ? ACCENT : hovered ? NODE_STROKE_HOVER
                     : n.isRoot ? '#42424c' : NODE_STROKE;
    ctx.stroke();
    if(sel){ // aro punteado giratorio: indica el nodo activo para Tab/Supr
      ctx.save();
      ctx.setLineDash([5/k,6/k]); ctx.lineDashOffset=-(now*0.022)/k;
      ctx.strokeStyle='rgba(211,165,87,.55)'; ctx.lineWidth=1.1/k;
      const R=7/k;
      capsulePath(-n.w/2-R,-n.h/2-R,n.w+2*R,n.h+2*R,(n.h+2*R)/2); ctx.stroke();
      ctx.restore();
    }
    if(editing!==n && FS*k>=4.5){ // declutter a zoom bajo
      ctx.fillStyle=n.isRoot?INK_ROOT:INK;
      ctx.font=`500 ${FS}px ${NODE_FONT}`;
      ctx.textAlign='center'; ctx.textBaseline='middle';
      if(n.lines.length===1) ctx.fillText(n.lines[0],0,0.5);
      else { ctx.fillText(n.lines[0],0,-9); ctx.fillText(n.lines[1],0,9); }
    }
    ctx.restore();
  }

  /* --- Línea elástica al arrastrar el asa "+" --- */
  if(linkDrag){
    const s=linkDrag.source;
    ctx.save();
    ctx.strokeStyle=ACCENT; ctx.globalAlpha=.85; ctx.lineWidth=1.4/k;
    ctx.setLineDash([6/k,5/k]);
    ctx.beginPath(); ctx.moveTo(s.x,s.y); ctx.lineTo(linkDrag.x,linkDrag.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(linkDrag.x,linkDrag.y,3.5/k,0,7);
    ctx.fillStyle=ACCENT; ctx.fill();
    ctx.restore();
  }

  drawCtxButtons(now);
}

/* --- Botones contextuales +/× (tamaño constante en pantalla) --- */
function ctxBtnPos(n,type){
  const k=cam.k, off=24/k;
  return type==='add'
    ? {x:n.x+n.w/2+off, y:n.y, r:10/k}
    : {x:n.x-n.w/2-off, y:n.y, r:10/k};
}
function drawBtn(n,type,now,seen){
  if(!n) return;
  const key=type+n.id; seen.add(key);
  let t0=ctxAnim.get(key); if(t0==null){ t0=now; ctxAnim.set(key,t0); }
  const t=Math.min(1,(now-t0)/230), p=easeOutBack(t);
  const {x,y,r}=ctxBtnPos(n,type);
  const active=hoverBtn&&hoverBtn.node===n&&hoverBtn.type===type;
  ctx.save(); ctx.translate(x,y); ctx.scale(p,p); ctx.globalAlpha=t;
  ctx.beginPath(); ctx.arc(0,0,r,0,7);
  ctx.fillStyle=active?'#2b2b33':'#232329'; ctx.fill();
  ctx.lineWidth=1.2/cam.k;
  ctx.strokeStyle = type==='add' ? (active?ACCENT:'rgba(211,165,87,.55)')
                                 : (active?'#8a8a94':'#3d3d46');
  ctx.stroke();
  ctx.strokeStyle = type==='add'?ACCENT:'#9a9aa4';
  ctx.lineWidth=1.6/cam.k; ctx.lineCap='round';
  const a=4.2/cam.k;
  ctx.beginPath(); ctx.moveTo(-a,0); ctx.lineTo(a,0);
  if(type==='add'){ ctx.moveTo(0,-a); ctx.lineTo(0,a); }
  ctx.stroke(); ctx.restore();
}
function drawCtxButtons(now){
  if(editing) { ctxAnim.clear(); return; }
  const seen=new Set();
  const plus = linkDrag?linkDrag.source:(hoverNode||selected);
  const del  = (selected&&!linkDrag)?selected:null;
  drawBtn(plus,'add',now,seen);
  drawBtn(del,'del',now,seen);
  for(const key of ctxAnim.keys()) if(!seen.has(key)) ctxAnim.delete(key);
}

/* =====================================================================
   8. HIT-TESTING
   ===================================================================== */
function pickNode(w,excl){
  for(let i=nodes.length-1;i>=0;i--){
    const n=nodes[i]; if(n===excl) continue;
    if(Math.abs(w.x-n.x)<=n.w/2+5 && Math.abs(w.y-n.y)<=n.h/2+5) return n;
  }
  return null;
}
function hitBtn(n,type,w){
  const b=ctxBtnPos(n,type);
  return Math.hypot(w.x-b.x,w.y-b.y)<=b.r*1.5;
}
function pick(sx,sy){
  if(!editing && !linkDrag){
    const plus=hoverNode||selected;
    const w=s2w(sx,sy);
    if(plus && hitBtn(plus,'add',w))   return {btn:'add',node:plus};
    if(selected && hitBtn(selected,'del',w)) return {btn:'del',node:selected};
  }
  const n=pickNode(s2w(sx,sy),null);
  return n?{node:n}:null;
}

/* =====================================================================
   9. MUTACIONES: crear, conectar, eliminar
   ===================================================================== */
function createChildAt(parent,x,y){
  const n=makeNode('',x,y,true);
  links.push(makeLink(parent,n,true));
  selected=n; heat(0.7); markDirty(); updateStats();
  openEditor(n,true);
}
function createChild(parent){
  const c=centroid();                                   // crecer hacia fuera
  const ang=Math.atan2(parent.y-c.y,parent.x-c.x)+(Math.random()*1.2-0.6);
  const d=150+parent.w*0.35;
  createChildAt(parent, parent.x+Math.cos(ang)*d, parent.y+Math.sin(ang)*d);
}
function deleteNode(n){
  if(!n) return;
  const inc=links.filter(l=>l.s===n||l.t===n);
  links=links.filter(l=>l.s!==n&&l.t!==n);
  nodes=nodes.filter(m=>m!==n);
  ghosts.push({x:n.x,y:n.y,w:n.w,h:n.h,t0:performance.now(),
               links:inc.map(l=>({x1:l.s.x,y1:l.s.y,x2:l.t.x,y2:l.t.y}))});
  if(selected===n) selected=null;
  if(hoverNode===n) hoverNode=null;
  heat(0.4); markDirty(); updateStats();
  if(!nodes.length) toast('Lienzo vacío — doble clic para crear un nodo','info');
}

/* =====================================================================
   10. EDITOR IN-LINE (el nodo crece en vivo mientras escribes)
   ===================================================================== */
function openEditor(n,isNew){
  editing=n; editPrev=n.text; editIsNew=isNew;
  if(isNew){ n.text=''; layoutNode(n,340); }
  editor.value=isNew?'':n.text;
  editor.placeholder=isNew?'Escribe una idea…':'';
  editor.style.display='block';
  if(camT.k<0.85){ camT.k=1; camT.x=n.x; camT.y=n.y; } // acercar si está lejos
  syncEditor();
  requestAnimationFrame(()=>{ editor.focus(); if(!isNew) editor.select(); });
}
function syncEditor(){
  const k=cam.k, s=w2s(editing.x,editing.y);
  const fs=Math.max(11,FS*k);
  const padY=Math.max(4,(editing.h*k-fs*1.25)/2);
  editor.style.left=s.x+'px';  editor.style.top=s.y+'px';
  editor.style.fontSize=fs+'px';
  editor.style.width=Math.max(64,editing.w*k)+'px';
  editor.style.padding=`${padY}px ${18*k}px`;
}
function closeEditor(){ editor.style.display='none'; editor.value=''; editing=null; }
function confirmEditor(){
  if(!editing) return;
  const n=editing, prev=editPrev, val=editor.value.trim();
  closeEditor();
  if(val) n.text=val;
  else if(prev) n.text=prev;
  else { deleteNode(n); return; }
  layoutNode(n); heat(0.35); markDirty();
}
function cancelEditor(){
  if(!editing) return;
  const n=editing, prev=editPrev, isNew=editIsNew;
  closeEditor();
  if(isNew && !prev){ deleteNode(n); return; }
  n.text=prev; layoutNode(n); markDirty();
}
editor.addEventListener('input',()=>{
  if(!editing) return;
  editing.text=editor.value;
  layoutNode(editing,340); // máx. amplio en vivo: el nodo crece con el texto
});
editor.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(e.key==='Enter'||e.key==='Tab'){ e.preventDefault(); confirmEditor(); }
  else if(e.key==='Escape'){ e.preventDefault(); cancelEditor(); }
});
editor.addEventListener('blur',()=>{ if(editing) confirmEditor(); });

/* =====================================================================
   11. INTERACCIÓN DE PUNTERO (pan / zoom / arrastre / pinch / asa +)
   ===================================================================== */
let mode=null, dragNode=null, dragMoved=false, dragOff={x:0,y:0};
let moved=false, lastPt={x:0,y:0}, downPos={x:0,y:0}, pinch=null;
const pointers=new Map();

function startPinch(){
  const [a,b]=[...pointers.values()];
  const w=s2w((a.x+b.x)/2,(a.y+b.y)/2);
  pinch={d:Math.max(20,Math.hypot(a.x-b.x,a.y-b.y)), k:cam.k, wx:w.x, wy:w.y};
  dragNode=null; linkDrag=null; linkDrop=null;
}
function updatePinch(){
  const [a,b]=[...pointers.values()];
  const cx=(a.x+b.x)/2, cy=(a.y+b.y)/2;
  const nk=clamp(pinch.k*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d, 0.12, 3.5);
  camT.k=nk; camT.x=pinch.wx-(cx-W/2)/nk; camT.y=pinch.wy-(cy-H/2)/nk;
  cam.x=camT.x; cam.y=camT.y; cam.k=camT.k; // respuesta inmediata
  markDirty();
}
function updateHover(sx,sy){
  const hit=pick(sx,sy);
  hoverBtn = hit&&hit.btn ? {node:hit.node,type:hit.btn} : null;
  hoverNode = hit ? (hit.node||hit.btnNode||(hit.btn?hit.node:null)) : null;
  if(hit&&hit.node) hoverNode=hit.node;
  else if(hit&&hit.btn) hoverNode=hit.node;
  else hoverNode=null;
  canvas.style.cursor=(hoverBtn||hoverNode)?'pointer':'grab';
}
function finishLinkDrag(sx,sy){
  const ld=linkDrag; linkDrag=null; linkDrop=null;
  canvas.style.cursor='grab';
  if(!ld) return;
  const w=s2w(sx,sy);
  if(!ld.moved){ createChild(ld.source); return; }          // clic simple → hijo
  const target=pickNode(w,ld.source);
  if(target){                                               // soltar sobre nodo → conectar
    const dup=links.some(l=>(l.s===ld.source&&l.t===target)||(l.s===target&&l.t===ld.source));
    if(!dup){ links.push(makeLink(ld.source,target,true)); heat(0.4); markDirty(); updateStats(); }
  } else createChildAt(ld.source,w.x,w.y);                  // soltar en vacío → hijo ahí
}

canvas.addEventListener('pointerdown',e=>{
  e.preventDefault();                       // evita robar el foco del editor
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(editing) confirmEditor();              // clic fuera del campo → confirmar

  if(pointers.size===2){ mode='pinch'; startPinch(); return; }
  if(pointers.size>2) return;

  const sx=e.clientX, sy=e.clientY;
  downPos={x:sx,y:sy}; lastPt={x:sx,y:sy}; moved=false;

  if(e.button===1||e.button===2){ mode='pan'; canvas.style.cursor='grabbing'; return; }
  if(e.button!==0) return;

  const hit=pick(sx,sy);
  if(hit&&hit.btn==='add'){                 // asa "+": clic = hijo, arrastre = conectar
    mode='link';
    const w=s2w(sx,sy);
    linkDrag={source:hit.node,x:w.x,y:w.y,moved:false};
    canvas.style.cursor='crosshair';
    return;
  }
  if(hit&&hit.btn==='del'){ deleteNode(hit.node); mode=null; return; }
  if(hit&&hit.node){
    mode='node'; dragNode=hit.node; dragMoved=false;
    const w=s2w(sx,sy); dragOff={x:w.x-dragNode.x,y:w.y-dragNode.y};
    dragNode._vx=0; dragNode._vy=0;
    heat(0.5);
    return;
  }
  mode='pan'; canvas.style.cursor='grabbing';
});

canvas.addEventListener('pointermove',e=>{
  const p=pointers.get(e.pointerId);
  if(p){ p.x=e.clientX; p.y=e.clientY; }
  const sx=e.clientX, sy=e.clientY;

  if(mode==='pinch'){ updatePinch(); return; }

  if(mode==='pan'){
    const dx=sx-lastPt.x, dy=sy-lastPt.y; lastPt={x:sx,y:sy};
    moved=moved||Math.hypot(sx-downPos.x,sy-downPos.y)>3;
    camT.x-=dx/cam.k; camT.y-=dy/cam.k;
    cam.x=camT.x; cam.y=camT.y;             // pan 1:1 sin retardo
  }
  else if(mode==='node'&&dragNode){
    const w=s2w(sx,sy);
    const nx=w.x-dragOff.x, ny=w.y-dragOff.y;
    if(!dragMoved&&Math.hypot(sx-downPos.x,sy-downPos.y)>3) dragMoved=true;
    // velocidad suavizada → inercia natural al soltar
    dragNode._vx=dragNode._vx*0.6+(nx-dragNode.x)*0.55;
    dragNode._vy=dragNode._vy*0.6+(ny-dragNode.y)*0.55;
    dragNode.x=nx; dragNode.y=ny;
    heat(0.5);
  }
  else if(mode==='link'&&linkDrag){
    const w=s2w(sx,sy);
    linkDrag.x=w.x; linkDrag.y=w.y;
    linkDrag.moved=linkDrag.moved||Math.hypot(sx-downPos.x,sy-downPos.y)>6;
    linkDrop=linkDrag.moved?pickNode(w,linkDrag.source):null;
    canvas.style.cursor=linkDrop?'pointer':'crosshair';
  }
  else updateHover(sx,sy);
});

function endPointer(e,cancelled){
  pointers.delete(e.pointerId);
  if(mode==='pinch'){
    if(pointers.size===1){ const r=[...pointers.values()][0];
      lastPt={x:r.x,y:r.y}; moved=true; mode='pan'; }
    else if(pointers.size===0) mode=null;
    return;
  }
  if(cancelled){ mode=null; dragNode=null; linkDrag=null; linkDrop=null;
    canvas.style.cursor='grab'; return; }
  if(mode==='node'&&dragNode){
    if(dragMoved){
      dragNode.vx=clamp(dragNode._vx,-12,12);
      dragNode.vy=clamp(dragNode._vy,-12,12);
      heat(0.45); markDirty();
    } else selected=dragNode;
    dragNode=null; mode=null;
    updateHover(e.clientX,e.clientY);
  }
  else if(mode==='link'){ finishLinkDrag(e.clientX,e.clientY); mode=null; }
  else if(mode==='pan'){
    if(!moved&&e.button===0) selected=null;  // clic simple en fondo → deseleccionar
    mode=null; canvas.style.cursor='grab'; markDirty();
  }
  else mode=null;
}
canvas.addEventListener('pointerup',e=>endPointer(e,false));
canvas.addEventListener('pointercancel',e=>endPointer(e,true));
canvas.addEventListener('pointerleave',()=>{
  if(!mode){ hoverNode=null; hoverBtn=null; canvas.style.cursor='grab'; }
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());

/* --- Zoom con rueda, anclado al cursor --- */
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  const dy=e.deltaMode===1?e.deltaY*18:e.deltaY;
  const nk=clamp(camT.k*Math.exp(-dy*0.0013), 0.12, 3.5);
  const wx=(e.clientX-W/2)/camT.k+camT.x;
  const wy=(e.clientY-H/2)/camT.k+camT.y;
  camT.k=nk;
  camT.x=wx-(e.clientX-W/2)/nk;
  camT.y=wy-(e.clientY-H/2)/nk;
  markDirty();
},{passive:false});

/* --- Doble clic: editar nodo / crear nodo libre en el fondo --- */
canvas.addEventListener('dblclick',e=>{
  if(editing) return;
  const hit=pick(e.clientX,e.clientY);
  if(hit&&hit.btn) return;
  if(hit&&hit.node){ openEditor(hit.node,false); return; }
  const w=s2w(e.clientX,e.clientY);
  const n=makeNode('',w.x,w.y,true);
  selected=n; heat(0.3); markDirty(); updateStats();
  openEditor(n,true);
});

/* =====================================================================
   12. TECLADO
   ===================================================================== */
window.addEventListener('keydown',e=>{
  const t=e.target;
  if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable)) return;
  const k=e.key;
  if(k==='Tab'||k==='Insert'){ if(selected){ e.preventDefault(); createChild(selected); } }
  else if(k==='Delete'||k==='Backspace'){ if(selected){ e.preventDefault(); deleteNode(selected); } }
  else if(k==='Enter'){ if(selected&&!editing) openEditor(selected,false); }
  else if(k==='Escape'){ selected=null; }
  else if(k==='f'||k==='F'){ fitView(); }
});

/* =====================================================================
   13. PERSISTENCIA (localStorage) + EXPORTAR / IMPORTAR JSON
   ===================================================================== */
function serialize(){
  return { v:1,
    nodes:nodes.map(n=>({id:n.id,text:n.text,x:+n.x.toFixed(1),y:+n.y.toFixed(1)})),
    links:links.map(l=>({s:l.s.id,t:l.t.id})),
    cam:{x:+camT.x.toFixed(1),y:+camT.y.toFixed(1),k:+camT.k.toFixed(3)} };
}
function persist(){ try{ localStorage.setItem(LS_KEY,JSON.stringify(serialize())); }catch(_){} }
function markDirty(){ clearTimeout(saveT); saveT=setTimeout(persist,700); }

/* Reconstruye el grafo desde datos JSON (acepta varios alias de claves) */
function buildGraph(d,animate){
  if(!d||!Array.isArray(d.nodes)||!d.nodes.length)
    throw new Error('el archivo no contiene nodos válidos');
  nodes=[]; links=[]; ghosts=[]; selected=null; hoverNode=null; linkDrag=null;
  const byId=new Map();
  const R=Math.max(160,40*Math.sqrt(d.nodes.length));
  d.nodes.forEach((o,i)=>{
    let x=o.x, y=o.y;
    if(typeof x!=='number'||typeof y!=='number'){ // sin posiciones → círculo
      const a=i/d.nodes.length*Math.PI*2; x=Math.cos(a)*R; y=Math.sin(a)*R;
    }
    const n=makeNode(String(o.text??o.title??o.name??''),x,y,animate);
    byId.set(o.id??n.id,n);
  });
  const rawLinks=d.links??d.connections??d.edges??[];
  for(const l of rawLinks){
    const s=byId.get(l.source??l.s??l.from), t=byId.get(l.target??l.t??l.to);
    if(s&&t&&s!==t) links.push(makeLink(s,t,animate));
  }
  updateStats();
}

function loadState(){
  try{
    const raw=localStorage.getItem(LS_KEY);
    if(!raw) return false;
    const d=JSON.parse(raw);
    buildGraph(d,false);
    if(d.cam&&typeof d.cam.k==='number'){
      cam.x=camT.x=d.cam.x; cam.y=camT.y=d.cam.y; cam.k=camT.k=d.cam.k;
    } else fitView();
    return nodes.length>0;
  }catch(_){ return false; }
}

function exportJSON(){
  if(editing) confirmEditor();
  const data={ app:'mapa-mental', version:1, exportado:new Date().toISOString(),
    nodes:nodes.map(n=>({id:n.id,text:n.text,x:Math.round(n.x),y:Math.round(n.y)})),
    links:links.map(l=>({source:l.s.id,target:l.t.id})) };
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='mapa-mental-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  toast(`Exportados ${nodes.length} nodos y ${links.length} enlaces`,'ok');
}

function importFile(file){
  if(editing) cancelEditor();
  const rd=new FileReader();
  rd.onload=()=>{
    try{
      const d=JSON.parse(rd.result);
      const hasPos=buildGraph(d,true);
      heat(hasPos?0.3:1);          // sin posiciones → auto-layout desde cero
      fitView(); persist();
      toast(`Importados ${nodes.length} nodos y ${links.length} enlaces`,'ok');
    }catch(err){ toast('No se pudo importar: '+err.message,'err'); }
  };
  rd.onerror=()=>toast('No se pudo leer el archivo','err');
  rd.readAsText(file);
}

document.getElementById('btnExport').addEventListener('click',exportJSON);
document.getElementById('btnImport').addEventListener('click',()=>fileIn.click());
document.getElementById('btnFit').addEventListener('click',fitView);
fileIn.addEventListener('change',()=>{
  if(fileIn.files&&fileIn.files[0]) importFile(fileIn.files[0]);
  fileIn.value='';
});

/* =====================================================================
   14. BUCLE PRINCIPAL (cámara interpolada + física a paso fijo)
   ===================================================================== */
function resize(){
  W=innerWidth; H=innerHeight;
  dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=W*dpr; canvas.height=H*dpr;
  canvas.style.width=W+'px'; canvas.style.height=H+'px';
}
window.addEventListener('resize',resize);

let last=performance.now(), acc=0;
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  const f=1-Math.exp(-dt*11);                 // interpolación exponencial de cámara
  cam.x+=(camT.x-cam.x)*f; cam.y+=(camT.y-cam.y)*f; cam.k+=(camT.k-cam.k)*f;
  if(Math.abs(camT.k-cam.k)<0.0005) cam.k=camT.k;
  acc+=dt; let steps=0;                       // física estable e independiente de fps
  while(acc>1/60&&steps<3){ step(); acc-=1/60; steps++; }
  if(acc>1/60) acc=0;
  draw(now);
  if(editing) syncEditor();                   // el editor persigue a su nodo
  requestAnimationFrame(frame);
}

/* =====================================================================
   15. ARRANQUE
   ===================================================================== */
function seed(){
  makeNode('Idea Central',0,0,false).isRoot=true;
  heat(0.6);
}
resize();
if(!loadState()){ seed(); fitView(); persist(); }
updateStats();
if(document.fonts&&document.fonts.ready)      // re-medir cuando cargue la tipografía
  document.fonts.ready.then(()=>{ for(const n of nodes) layoutNode(n); });
requestAnimationFrame(frame);
