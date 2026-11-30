"use strict";
/* Faithbound — keeping it smooth on slow computers.
   The graphics chip is recognised at start (laptop chips begin at a lighter detail level, a browser drawing without
   the graphics card at the lightest), and while you play the frame rate is watched: when the screen cannot keep up even
   at reduced resolution, detail steps down a level; when there is plenty to spare for a while, it steps back up.
   Levels: 0 full · 1 no post effects, smaller shadows · 2 forests cast no shadows, simple shapes sooner, fewer trees
   · 3 no shadows · 4 lightest. */
const PERF={tier:0,base:0,gpu:'',soft:false,lodK:1,treeK:1,folkD:12,minScale:.6,bad:0,good:0,cool:0,shadowOff:false,said:false};
(function detectGpu(){try{const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info'),s=String(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));PERF.gpu=s;
  if(/swiftshader|basic render|llvmpipe|software|softpipe/i.test(s)){PERF.soft=true;PERF.base=3}
  else if(/intel|uhd|iris|hd graphics|radeon\(tm\)( [\w ]*)? graphics|radeon vega|vega \d+ graphics|mali|adreno|powervr|videocore/i.test(s)&&!/arc a\d/i.test(s))PERF.base=2}catch(e){}})();
function perfOn(){return settings.autoPerf!==false&&settings.power!=='max'}
function setShadowsLive(on){if(on===renderer.shadowMap.enabled)return;renderer.shadowMap.enabled=on;sunL.castShadow=on;scene.traverse(o=>{if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.needsUpdate=true)})}
function applyTier(t){t=Math.max(0,Math.min(4,t));PERF.tier=t;
  PERF.lodK=[1,.8,.6,.45,.35][t];PERF.treeK=[1,1,.8,.6,.45][t];PERF.folkD=[12,10,8,6,5][t];PERF.minScale=[.6,.6,.55,.5,.45][t];
  /* shadows: smaller maps from level 1, none from level 3 */
  if(settings.shadows){setShadowsLive(t<3);const want=t>=1?1024:null;if(want&&sunL.shadow.mapSize.x>want){if(sunL.shadow.map){sunL.shadow.map.dispose();sunL.shadow.map=null}sunL.shadow.mapSize.set(want,want)}
    else if(!want&&typeof applyGraphics==='function'&&sunL.shadow.mapSize.x<(settings.quality==='high'?2048:settings.quality==='medium'?2048:1024))applyGraphics()}
  /* forests stop casting shadows from level 2: thousands of trees drawn a second time for the sun */
  if(typeof KITS!=='undefined')for(const n in KITS){const K=KITS[n];if(K.cast0===undefined)K.cast0=K.mesh.castShadow;const tree=(typeof TREE_KITS!=='undefined'&&TREE_KITS.includes(n))||/^(lo|g)_/.test(n)||n==='townTree';K.mesh.castShadow=K.cast0&&!(tree&&t>=2)}
  /* simpler ground and water shading from level 2: no photo detail, meadow patterns, caustics or extra wave layers */
  if(typeof terrU!=='undefined')terrU.uLite.value=t>=2?1:0;if(typeof waterU!=='undefined')waterU.uLite.value=t>=2?1:0;
  if(typeof CULLK!=='undefined')CULLK.dirty=true;if(typeof treesDirty!=='undefined')treesDirty=true;if(typeof resize==='function')resize();
  if(typeof shadowForce!=='undefined')shadowForce=true}
/* post effects (outlines, focus blur, colour grading) are full-screen passes: the first thing a laptop chip gives up */
{const _pa=postActive;postActive=function(){return _pa()&&!(perfOn()&&PERF.tier>=(LK.pixel?3:1))}}
/* (the painted look draws at a reduced resolution, so its effects stay affordable a few levels longer) */
/* watch the frame rate */
setInterval(()=>{if(!perfOn()||typeof frameEMA==='undefined'||typeof playing==='undefined'||!playing||document.hidden)return;
  const cap=typeof fpsCap==='function'?fpsCap():60,want=1000/(cap||60),r=frameEMA/want,now=performance.now();if(now<PERF.cool)return;
  if(r>1.35&&dynScale<=PERF.minScale+.06){if(++PERF.bad>=3&&PERF.tier<4){PERF.bad=0;PERF.good=0;applyTier(PERF.tier+1);PERF.cool=now+6000}}else PERF.bad=0;
  if(r<.8&&dynScale>=.99){if(++PERF.good>=30&&PERF.tier>Math.max(0,PERF.base-1)){PERF.good=0;applyTier(PERF.tier-1);PERF.cool=now+15000}}else PERF.good=0},1000);
document.addEventListener('DOMContentLoaded',()=>{if(perfOn())applyTier(PERF.base);
  if(PERF.soft&&!PERF.said&&typeof say==='function'){PERF.said=true;setTimeout(()=>say('Your browser is drawing without the graphics card, so the game runs slowly. Turn on hardware acceleration in the browser settings.'),4000)}});
function perfNote(){const lv=['full','high','balanced','light','lightest'][PERF.tier];
  return `Detail is now <b>${lv}</b>${PERF.base>=2&&!PERF.soft?' (a laptop graphics chip was found, so the game starts lighter)':''}. ${PERF.soft?'<b>The browser is not using the graphics card: turn on hardware acceleration in its settings.</b> ':''}<span class="dim">${(PERF.gpu||'').replace(/[<>&]/g,'').slice(0,80)}</span>`}

/* ---------- ground and water in chunks: full detail near the camera, coarser further away ----------
   The chunks share the terrain's own vertices (heights, colours, normals) and only differ in which triangles they draw.
   Chunk borders always keep every vertex, and coarse cells along a border fan out to them, so neighbours of any
   detail meet without cracks. Only the nearby chunks cast shadows. */
function lodIndex(gw,u0,v0,nu,nv,s){const I=[],id=(u,v)=>(v0+v)*gw+(u0+u);
  if(s===1||nu%s||nv%s){for(let v=0;v<nv;v++)for(let u=0;u<nu;u++){const a=id(u,v),b=id(u+1,v),c=id(u,v+1),d=id(u+1,v+1);I.push(a,c,b,b,c,d)}return I}
  const cu=nu/s,cv=nv/s,h=s/2;
  for(let j=0;j<cv;j++)for(let i=0;i<cu;i++){const U=i*s,V=j*s;
    if(i>0&&j>0&&i<cu-1&&j<cv-1){const a=id(U,V),b=id(U+s,V),c=id(U,V+s),d=id(U+s,V+s);I.push(a,c,b,b,c,d);continue}
    const ring=[],side=(fine,f)=>{const n=fine?s:1;for(let q=0;q<n;q++)ring.push(f(q*(s/n)))};
    side(i===0,q=>id(U,V+q));side(j===cv-1,q=>id(U+q,V+s));side(i===cu-1,q=>id(U+s,V+s-q));side(j===0,q=>id(U+s-q,V));
    const m=id(U+h,V+h);for(let q=0;q<ring.length;q++)I.push(m,ring[q],ring[(q+1)%ring.length])}
  return I}
function makeLodGrid(src,gw,gh,C,shadow){const L={src,gw,gh,chunks:[],grp:new THREE.Group(),shadow,ver:-1};const g=src.geometry,P=g.attributes.position.array;
  for(let v0=0;v0<gh-1;v0+=C)for(let u0=0;u0<gw-1;u0+=C){const nu=Math.min(C,gw-1-u0),nv=Math.min(C,gh-1-v0),ch={u0,v0,nu,nv,m:[],lv:-1,c:new THREE.Vector3()};
    for(const s of [1,2,4,8]){if(s>1&&(nu%s||nv%s))continue;const geo=new THREE.BufferGeometry();for(const k in g.attributes)geo.setAttribute(k,g.attributes[k]);
      const I=lodIndex(gw,u0,v0,nu,nv,s);geo.setIndex(new THREE.BufferAttribute(new Uint32Array(I),1));geo.boundingSphere=new THREE.Sphere();
      const m=new THREE.Mesh(geo,src.material);m.receiveShadow=src.receiveShadow;m.renderOrder=src.renderOrder;m.castShadow=false;m.visible=false;m.userData.step=s;ch.m.push(m);L.grp.add(m)}
    L.chunks.push(ch)}
  src.visible=false;scene.add(L.grp);lodSpheres(L);return L}
function lodSpheres(L){const g=L.src.geometry,P=g.attributes.position.array;
  for(const ch of L.chunks){let y0=1e9,y1=-1e9;for(let v=0;v<=ch.nv;v+=2)for(let u=0;u<=ch.nu;u+=2){const k=((ch.v0+v)*L.gw+ch.u0+u)*3+1;if(P[k]<y0)y0=P[k];if(P[k]>y1)y1=P[k]}
    const a=(ch.v0*L.gw+ch.u0)*3,b=((ch.v0+ch.nv)*L.gw+ch.u0+ch.nu)*3,cx=(P[a]+P[b])/2,cz=(P[a+2]+P[b+2])/2,r=Math.hypot(P[b]-P[a],P[b+2]-P[a+2],y1-y0)/2+.3;
    ch.c.set(cx,(y0+y1)/2,cz);ch.coast=typeof waterY!=='undefined'&&y0<waterY+.1&&y1>waterY-.4;for(const m of ch.m){m.geometry.boundingSphere.center.copy(ch.c);m.geometry.boundingSphere.radius=r}}}
function lodTick(L){const g=L.src.geometry,m0=L.chunks[0]&&L.chunks[0].m[0];if(!m0)return;
  /* the terrain may have gained or swapped an attribute (normals are made on the first layout) */
  if(m0.geometry.attributes.normal!==g.attributes.normal||m0.geometry.attributes.position!==g.attributes.position)for(const ch of L.chunks)for(const m of ch.m)for(const k in g.attributes)m.geometry.setAttribute(k,g.attributes[k]);
  L.grp.position.copy(L.src.position);
  const k=typeof PERF!=='undefined'&&perfOn()?Math.max(.55,PERF.lodK):1,T0=9*k,T1=18*k,T2=34*k,cp=cam.position,gy=L.grp.position.y;
  for(const ch of L.chunks){const d=Math.hypot(ROUND?wrapWX(ch.c.x-cp.x):ch.c.x-cp.x,ch.c.y+gy-cp.y,ch.c.z-cp.z)-ch.m[0].geometry.boundingSphere.radius*.5;let lv=d<T0?0:d<T1?1:d<T2?2:3;if(ch.coast&&L.shadow)lv=Math.min(lv,1);lv=Math.min(lv,ch.m.length-1);/* coasts keep their detail: coarse triangles there pop the beach in and out */
    if(lv!==ch.lv){if(ch.lv>=0)ch.m[ch.lv].visible=false;ch.m[lv].visible=true;ch.lv=lv}
    ch.m[lv].castShadow=L.shadow&&lv<=1&&renderer.shadowMap.enabled}}
const TLOD={t:null,w:null,tv:-1};
function terrainLodTick(){if(settings.terrainLod===false){if(TLOD.t){TLOD.t.grp.visible=false;TLOD.t.src.visible=true}if(TLOD.w){TLOD.w.grp.visible=false;TLOD.w.src.visible=true}return}
  if(typeof terrainMesh==='undefined'||!terrainMesh||!terrainMesh.geometry.attributes.position)return;
  if(!TLOD.t||TLOD.t.src!==terrainMesh){if(TLOD.t){scene.remove(TLOD.t.grp);for(const ch of TLOD.t.chunks)for(const m of ch.m){m.geometry.setIndex(null);m.geometry.dispose()}}TLOD.t=makeLodGrid(terrainMesh,VW,VH,48,true);TLOD.tv=-1}
  if(waterMesh&&(!TLOD.w||TLOD.w.src!==waterMesh)){if(TLOD.w){scene.remove(TLOD.w.grp);for(const ch of TLOD.w.chunks)for(const m of ch.m){m.geometry.setIndex(null);m.geometry.dispose()}}TLOD.w=makeLodGrid(waterMesh,W*2+1,H*2+1,32,false)}
  TLOD.t.grp.visible=true;terrainMesh.visible=false;if(TLOD.w){TLOD.w.grp.visible=true;waterMesh.visible=false}
  if(TLOD.tv!==terrVer){TLOD.tv=terrVer;lodSpheres(TLOD.t);if(TLOD.w)lodSpheres(TLOD.w)}
  lodTick(TLOD.t);if(TLOD.w)lodTick(TLOD.w)}
{const _rf=renderFrame;renderFrame=function(){try{terrainLodTick()}catch(e){console.warn('terrain lod',e);settings.terrainLod=false}return _rf.apply(this,arguments)}}

/* ---------- send the graphics chip only what changed ----------
   Moving things (people, animals, vehicles, armies) rewrite their instance lists every frame. Left alone, the browser
   re-sends each whole buffer up to its maximum size, empty slots included: tens of megabytes a frame, which a laptop
   chip sharing memory with the processor cannot keep up with. Here each changed buffer is trimmed to the slots in use,
   and kinds of object with nothing to show are not drawn at all. */
const UPL={on:true};
function trimUploads(){if(!UPL.on||typeof KITS==='undefined')return;
  for(const n in KITS){const m=KITS[n].mesh,c=m.count;m.visible=c>0;if(!c)continue;
    const a=m.instanceMatrix;if(a.version!==a._lv){a._lv=a.version;if(a.updateRange.count===-1){a.updateRange.offset=0;a.updateRange.count=c*16}}
    const ic=m.instanceColor;if(ic&&ic.version!==ic._lv){ic._lv=ic.version;if(ic.updateRange.count===-1){ic.updateRange.offset=0;ic.updateRange.count=c*3}}
    const G=m.geometry.attributes;for(const k in G){const b=G[k];if(!b.isInstancedBufferAttribute||b.version===b._lv)continue;b._lv=b.version;if(b.updateRange.count===-1){b.updateRange.offset=0;b.updateRange.count=c*b.itemSize}}}}
{const _rf2=renderFrame;renderFrame=function(){try{trimUploads()}catch(e){UPL.on=false}return _rf2.apply(this,arguments)}}

/* ---------- on lighter detail levels, people, animals, carts and caravans move at half rate: they are slow, the eye does not notice, the processor does ---------- */
const HALF={n:0};
{const _rf3=renderFrame;renderFrame=function(){HALF.n++;return _rf3.apply(this,arguments)}}
document.addEventListener('DOMContentLoaded',()=>{for(const f of ['updateWalkers','updateCaravans','updateLife','updateLiving']){const o=window[f];if(typeof o!=='function')continue;let acc=0;
  window[f]=function(dt){if(perfOn()&&PERF.tier>=2&&(HALF.n&1)&&!(typeof camMoveT!=='undefined'&&performance.now()-camMoveT<200)){acc+=dt||0;return}const a=[...arguments];if(typeof a[0]==='number'){a[0]+=acc;acc=0}return o.apply(this,a)}}});

/* ---------- the performance test ----------
   Measures this computer, not a guess: with every frame cap lifted and the resolution held still, it times the frames with everything on,
   then switches one part of the picture off at a time, and ranks what each one costs. Nothing is changed for good: every part is put back. */
let PT=null;
function perfTest(){if(PT)return;closeModal();
  const isTree=n=>(typeof TREE_KITS!=='undefined'&&TREE_KITS.includes(n))||/^(lo|g)_/.test(n)||n==='townTree';
  const kits=f=>{const L=[];if(typeof KITS!=='undefined')for(const n in KITS){const K=KITS[n];if(K&&K.mesh&&f(n))L.push(K.mesh)}return L};
  const hide=list=>{const was=list.map(m=>m.visible);list.forEach(m=>m.visible=false);return ()=>list.forEach((m,i)=>m.visible=was[i])};
  const flag=k=>()=>{PT[k]=1;return ()=>{PT[k]=0}};
  const setting=k=>()=>{const was=settings[k];settings[k]=false;return ()=>{settings[k]=was}};
  const STEPS=[
    ['post','All look effects','Settings: Look effects',flag('post')],
    ['tilt','Miniature blur (tilt-shift)','Part of the look effects',flag('tilt')],
    ['ao','Contact shadows in corners (ambient occlusion)','Graphics quality Low turns it off',flag('ao')],
    ['bloom','Glow round bright light','Part of the look effects',flag('bloom')],
    ['shadows','Sun shadows','Settings: Shadows',()=>{const was=renderer.shadowMap.enabled;setShadowsLive(false);return ()=>setShadowsLive(was)},1800],
    ['res','Half the screen resolution','Power: Battery saver draws fewer pixels',()=>{const was=dynScale;dynScale=was*.5;resize();return ()=>{dynScale=was;resize()}},1200],
    ['ocean','Live ocean waves','Settings: Ocean waves',setting('ocean')],
    ['people','People walking around','Settings: People walking around',setting('people')],
    ['trees','Trees and forests','Settings: 3D models makes them simpler',()=>hide(kits(isTree))],
    ['town','Houses and buildings','Settings: 3D models makes them simpler',()=>hide(kits(n=>!isTree(n)))],
    ['clouds','Clouds','Settings: Clouds',setting('clouds')],
    ['sim','The world itself (paused)','Slower game speeds do less work',()=>{const was=speedIdx;speedIdx=0;return ()=>{speedIdx=was}}]];
  const bar=document.createElement('div');bar.id='ptBar';bar.style.cssText='position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9999;background:rgba(30,24,18,.92);color:#f4ead8;padding:10px 16px;border-radius:10px;font:14px/1.4 inherit;box-shadow:0 4px 18px rgba(0,0,0,.35);display:flex;gap:14px;align-items:center';
  bar.innerHTML='<span id="ptMsg">Testing performance…</span><button class="btn" id="ptStop">Stop</button>';document.body.appendChild(bar);
  let stop=false;bar.querySelector('#ptStop').onclick=()=>{stop=true};
  const say=t=>{const m=document.getElementById('ptMsg');if(m)m.textContent=t};
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  /* frames counted by their own clock: the average time between them, so a slow frame anywhere in the picture shows */
  /* the median time between frames: one long frame (a town rebuilding, the browser busy elsewhere) does not skew it, and while the game is
     not on screen (another tab or window in front) the browser stops drawing it, so the test waits and measures again once it is back */
  const visible=()=>new Promise(r=>{if(!document.hidden)return r();const f=()=>{if(!document.hidden){document.removeEventListener('visibilitychange',f);r()}};document.addEventListener('visibilitychange',f)});
  const measure=async ms=>{for(;;){await visible();const D=[];let last=0,t0=0,hid=false;
      await new Promise(res=>{const f=t=>{if(document.hidden){hid=true;return res()}if(!t0)t0=t;if(last)D.push(t-last);last=t;if((t-t0<ms||D.length<8)&&t-t0<ms*5&&!stop)requestAnimationFrame(f);else res()};requestAnimationFrame(f)});
      if(stop)return 0;if(hid||D.length<2){say('Waiting for the game to be on screen…');await wait(600);continue}D.sort((a,b)=>a-b);return D[D.length>>1]}};
  PT={};(async()=>{const out=[];let base=0;
    try{say('Getting ready… keep the view still');await wait(1500);
      /* everything on is measured again right before each step, so a game that slowly gets busier (or a computer that warms up) does not
         make the later steps look better or worse than they are */
      const bases=[];for(let i=0;i<STEPS.length&&!stop;i++){const [k,label,hint,apply,settle]=STEPS[i];
        say(`${i+1} of ${STEPS.length}: everything on`);const b=await measure(1500);if(stop)break;bases.push(b);
        say(`${i+1} of ${STEPS.length}: without ${label.toLowerCase()}`);const undo=apply();try{await wait(settle||700);out.push({k,label,hint,base:b,ms:await measure(1800)})}finally{undo()}await wait(400)}
      bases.sort((a,b)=>a-b);base=bases.length?bases[bases.length>>1]:0}
    finally{PT=null;bar.remove()}
    if(stop||!base)return;perfResults(base,out)})()}
function perfResults(base,out){const fps=ms=>ms>0?1000/ms:0,B=fps(base),F=v=>v<10?v.toFixed(1):Math.round(v),G=g=>g>=(B<10?.05:.5)?'+'+F(g):'±0';
  for(const r of out){r.fps=fps(r.ms)*B/fps(r.base);r.gain=r.fps-B}/* each step against the measurement made just before it, scaled to the overall rate */
  const rows=out.filter(r=>r.k!=='post').sort((a,b)=>b.gain-a.gain),post=out.find(r=>r.k==='post'),top=Math.max(1,...out.map(r=>r.gain));
  const line=r=>`<tr><td>${r.label}<div class="note" style="margin:0">${r.hint}</div></td><td style="text-align:right;white-space:nowrap">${F(r.fps)} fps</td>
    <td style="width:38%"><div style="height:10px;border-radius:5px;background:${r.gain>B*.08?'#c8742e':'#8a7a62'};width:${Math.max(2,Math.round(Math.max(0,r.gain)/top*100))}%"></div></td>
    <td style="text-align:right;white-space:nowrap">${G(r.gain)}</td></tr>`;
  const cap=settings.power==='max'?'':` In play, ${settings.power==='saver'?'Battery saver holds the game to 30 frames a second while you move and 15 when the view is still':(onBattery?'on battery Balanced holds a still view to 30 frames a second and allows 60 while you move it':'Balanced allows up to 60 frames a second')}; Power: Maximum lifts that.`;
  const vs=B>55?' This computer already reaches the screen’s own rate with everything on, so the gains below are small.':'';
  openModal(`<h2>What slows the game here</h2>
    <p>With everything on and no frame limit this computer draws <b>${F(B)} frames a second</b> (${base.toFixed(1)} ms a frame).${vs}${cap}</p>
    <p class="note">Each row is the frame rate with that one part switched off, and how much it gains. ${post?`All look effects together: ${F(post.fps)} fps (${G(post.gain)}).`:''}</p>
    <table style="width:100%;border-collapse:collapse;margin:8px 0">${rows.map(line).join('')}</table>
    <div class="row"><div class="flex"></div><button class="btn" data-p="perftest">Test again</button><button class="btn primary" data-p="back">Done</button></div>`)}
