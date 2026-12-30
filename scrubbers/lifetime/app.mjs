import {lifetimes,regionsForScreenshot,demandRegionsForScreenshot,layerObservationAt} from './lifetimes.mjs';
import {describeBacking} from "./backing-detail.mjs";
import {createFrameQueue,createScreenshotIndex} from "./draw-scheduling.mjs";
import {stableRows,observedAt,rowHeight,scaledScroll} from "./vertical-viewport.mjs";
import {selectScreenshot} from "./screenshot-clock.mjs";
import {memoryPeak} from "./memory-peak.mjs";
const $=id=>document.getElementById(id),ns='http://www.w3.org/2000/svg';
const mm=n=>Number.isFinite(n)?(n/1048576).toFixed(2)+' MiB':'unknown',color={'in-use':'#60aee5',busy:'#ffae58',unused:'#708092'};
const sv=(parent,t,attrs,text)=>{const e=document.createElementNS(ns,t);for(const[k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=String(text);parent.append(e);return e};
const el=(parent,t,text)=>{const e=document.createElement(t);if(text!==undefined)e.textContent=String(text);parent.append(e);return e};
import {cursorRange,eventCursor,cursorTime,elapsedText} from './trace-cursor.mjs';
let exactCursor=null;
const me=g=>cursorTime(g,$('time').value,exactCursor);
const jump=(g,ts)=>{const c=eventCursor(g,ts);exactCursor=c.exact;$('time').value=c.range;};
let model=null,selected=null,shotPick=null,needPick=null;
let screenshotIndex=null,stripShots=null,stripButtons=[],priorRowHeight=21;
let geometry=null;
function demo(){const p=1,k=-7;const E=(name,t,id,rest)=>({name:'TileLedger.'+name,pid:p,ts:t,args:{pool_id:k,sample_id:id,...rest}});const e=[];
 for(let i=0;i<6;i++){const ts=i*100000;const ids=i<2?[1]:i<4?[1,2]:[2];e.push(E('Sample',ts,i,{charged_bytes:ids.length*1048576,in_use_count:ids.length,busy_count:0,unused_count:0,hard_bytes:4*1048576,soft_bytes:3*1048576}));for(const id of ids)e.push(E('Resource',ts,i,{backing_id:id,resource_id:100+id,content_id:id,state:'in-use',bytes:1048576}));}
 e.push(E('Destroy',350000,3,{backing_id:1,resource_id:101,bytes:1048576}));return lifetimes(e)}
function valid(m){if(m?.schema!==1||!Array.isArray(m.groups)||m.groups.length>200||!m.groups.every(g=>Number.isSafeInteger(g.pid)&&Number.isSafeInteger(g.pool)&&Number.isFinite(g.begin)&&Number.isFinite(g.end)&&g.end>=g.begin&&Array.isArray(g.samples)&&g.samples.length<=200000&&Array.isArray(g.lanes)&&g.lanes.length<=20000&&Array.isArray(g.markers)))throw Error('Invalid lifetime projection');return m}
function mount(m){model=valid(m);screenshotIndex=createScreenshotIndex(model);stripShots=null;stripButtons=[];$('pool').replaceChildren();let best=0;model.groups.forEach((g,i)=>{if(g.samples.length>model.groups[best].samples.length)best=i;let o=el($('pool'),'option',g.pid+' / '+g.pool+' · '+g.samples.length+' samples');o.value=i});$('pool').value=best;selectGroup()}
function selectGroup(){const g=model.groups[+$('pool').value];if(!g)return;selected=null;shotPick=null;needPick=null;$('time').max=cursorRange(g);const target=g.markers.find(x=>x.frame===47)?.ts??g.begin;jump(g,target);$('status').textContent=g.lanes.length+' backing IDs · '+g.samples.filter(x=>x.exact).length+'/'+g.samples.length+' exact cuts · producer '+g.pid+', pool '+g.pool;draw()}
function showImage(g,t){const all=screenshotIndex.get(g);if(stripShots!==all){$('strip').replaceChildren();stripShots=all;stripButtons=[];for(const s of all){const b=el($('strip'),'button');b.className='thumb';const pic=el(b,'img');pic.src=s.src;pic.alt=s.frame?'Frame '+s.frame:'Trace screenshot';el(b,'span',s.frame?'Frame '+s.frame:elapsedText(g,s.ts));b.setAttribute('aria-label',(s.frame?'Frame '+s.frame+' · ':'Recorded image · ')+elapsedText(g,s.ts));b.onclick=()=>{shotPick=s;jump(g,s.ts);draw()};stripButtons.push(b)}}$('shotoverlay').replaceChildren();$('shotgeometry').textContent='';$('shotcontext').textContent='';$('shot').onload=null;const picked=selectScreenshot(all,t,shotPick),closest=picked.shot;
 stripButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(all[i]===closest)));
 if(!closest){$('shot').style.display='none';$('shot').removeAttribute('src');$('shotinfo').textContent=picked.kind==='ambiguous'?'Multiple saved images at the same observed timestamp. Choose one from the strip.':all.length?'No image observed at or before this cursor. Choose a recorded image from the strip.':'No screenshots recorded for this pool window.';return}
 if($('shot').getAttribute('src')!==closest.src)$('shot').src=closest.src;$('shot').style.display='block';
 $('shotinfo').textContent=(picked.kind==='explicit'?'Selected recorded image · ':'Last recorded image at or before cursor · ')+(Number.isFinite(closest.frame)?'Frame '+closest.frame+' · ':'')+elapsedText(g,closest.ts)+' · '+closest.source+' · image offset from cursor '+elapsedText({begin:t},closest.ts)+' · Screen state between observations is unknown.';

 const drawRegions=()=>{const img=$('shot'),overlay=$('shotoverlay');overlay.replaceChildren();if(img.getAttribute('src')!==closest.src)return;
  if(closest.captureContext&&[closest.captureContext.bitmap,closest.captureContext.visibleOrigin].every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isSafeInteger))&&(closest.captureContext.sourceSize===null||Array.isArray(closest.captureContext.sourceSize)&&closest.captureContext.sourceSize.length===2&&closest.captureContext.sourceSize.every(Number.isSafeInteger))){const c=closest.captureContext;$('shotcontext').textContent='Capture bitmap '+c.bitmap.join(' × ')+' · source size '+(c.sourceSize?.join(' × ')??'unknown')+' · visible origin '+c.visibleOrigin.join(', ')+' · geometry metadata only, not a tile join.';}
  if(!needPick&&selected===null){$('shotgeometry').textContent='Select a backing or demand event to check exact screenshot geometry.';return}
  const messages=[];
  function paint(regions,kind){for(const r of regions){const box=el(overlay,'div');box.className='shot-region'+(kind==='tile'?' shot-tile-region':'');box.style.left=(100*r.x/r.width)+'%';box.style.top=(100*r.y/r.height)+'%';box.style.width=(100*r.w/r.width)+'%';box.style.height=(100*r.h/r.height)+'%';}}
  if(selected!==null){
   const regions=regionsForScreenshot(model,closest,g.pid,g.pool,selected,img.naturalWidth,img.naturalHeight);
   paint(regions,'backing');
   messages.push(regions.length?regions.length+' recorded backing regions for #'+selected:'No exact screenshot-coordinate witness for backing #'+selected+'; no overlay inferred.');
  }
  if(needPick){
   const regions=demandRegionsForScreenshot(model,closest,g,needPick,img.naturalWidth,img.naturalHeight);
   paint(regions,'tile');
   messages.push(regions.length?'Dashed gold: '+regions.length+' recorded intended footprint regions for tile '+needPick.tile+'; not proof it drew or caused blanking.':'No exact screenshot-coordinate witness for this demand event; no tile outline inferred.');
  }
  $('shotgeometry').textContent=messages.join(' ');
 };
 $('shot').onload=drawRegions; if($('shot').complete)drawRegions();
 }

const needTypes=[['missing','Required tile missing','#ff5d96'],['budget','Required now: budget blocked','#f0dd77'],['drop','Ready tile dropped','#b9a5ff']];
const needEvents=g=>(g.needEvents??[]).filter(e=>Number.isFinite(e.ts)&&e.pid===g.pid&&needTypes.some(x=>x[0]===e.kind)&&(e.kind!=='drop'||e.pool===g.pool));
function goNeed(e,g){if(needPick?.kind==='drop'&&$('search').value===String(needPick.backing))$('search').value='';needPick=e;selected=null;shotPick=null;jump(g,e.ts);if(e.kind==='drop'&&Number.isSafeInteger(e.backing)){selected=e.backing;$('search').value=String(e.backing);}draw();}
function drawNeed(g,t,left,right,x,cursor){
 const all=needEvents(g),inView=all.filter(e=>e.ts>=left&&e.ts<=right),svg=$('needtracks');svg.replaceChildren();
 for(let i=0;i<=4;i++){const at=left+(right-left)*i/4;sv(svg,'line',{x1:x(at),x2:x(at),y1:19,y2:114,stroke:'#354553'});sv(svg,'text',{x:x(at),y:12,class:'tick','text-anchor':'middle'},((at-g.begin)/1000).toFixed(0)+' ms')}
 needTypes.forEach(([k,label,c],i)=>{const y=33+i*30,cur=inView.filter(e=>e.kind===k),total=all.filter(e=>e.kind===k).length;
 sv(svg,'text',{x:5,y:y+3,class:'rowlabel'},label+' · '+total);sv(svg,'line',{x1:180,x2:980,y1:y,y2:y,stroke:'#354553'});
 for(const e of cur){const dot=sv(svg,'circle',{cx:x(e.ts),cy:y,r:needPick===e?5:2.8,fill:c,stroke:needPick===e?'white':'none','stroke-width':1.5});sv(dot,'title',{},label+' · tile '+e.tile+' · '+elapsedText(g,e.ts));dot.onclick=()=>goNeed(e,g)}
 });
 sv(svg,'line',{x1:cursor,x2:cursor,y1:18,y2:114,stroke:'#fff','pointer-events':'none'});
 $('needcount').textContent=inView.length+' events in window · '+all.length+' in producer/pool view';
 $('needdetail').textContent=needPick?needTypes.find(x=>x[0]===needPick.kind)[1]+' · tile '+needPick.tile+' · layer '+needPick.layer+' · revision '+needPick.revision+' · '+elapsedText(g,needPick.ts)+(needPick.kind==='drop'?' · exact backing #'+needPick.backing+' (ready at drop, not proved required)':' · producer-level evidence; no exact backing attribution'):'Select an event or use Previous/Next. The producer-level demand tracks are not a proof of backing eviction causality.';
 if(needPick){
  const r=needPick.layerRect;
  $('needdetail').textContent+=Array.isArray(r)&&r.length===4&&r.every(Number.isSafeInteger)&&r[2]>0&&r[3]>0?' · direct layer-space tile rect: x '+r[0]+', y '+r[1]+' · '+r[2]+' × '+r[3]+' (not screen pixels)':' · no direct tile rectangle recorded';
 }

}
function stepNeed(dir){const g=model.groups[+$('pool').value];if(!g)return;const k=$('eventkind').value,rows=needEvents(g).filter(e=>k==='all'||e.kind===k);if(!rows.length){$('needdetail').textContent='No matching events in this trace.';return;}const at=needPick&&rows.includes(needPick)?rows.indexOf(needPick):-1,t=me(g);let e=at>=0?rows[at+dir]:(dir>0?rows.find(e=>e.ts>t):rows.filter(e=>e.ts<t).at(-1));if(!e)e=dir>0?rows[0]:rows.at(-1);goNeed(e,g);}
$('eventprev').onclick=()=>stepNeed(-1);$('eventnext').onclick=()=>stepNeed(1);

function showLayerGeometry(g,t){
 const target=$('layergeometry');if(selected===null){target.textContent='Select a backing to inspect its same-census layer geometry.';return;}
 const v=layerObservationAt(g,selected,t);
 if(!v){target.textContent='No unique current-census owner geometry for backing #'+selected+'. No layer or screen region inferred.';return;}
 const rect=x=>'x '+x[0]+', y '+x[1]+' · '+x[2]+' × '+x[3];
 target.textContent='Backing #'+selected+' · tile '+v.tile+' · layer '+v.layer+' · observed at sample '+v.sampleId+' ('+((v.ts-g.begin)/1000).toFixed(1)+' ms)\nLayer-space tile: '+rect(v.rect)+'\nLayer-space visible rect: '+rect(v.visible)+'\nTile scale '+v.scale+' / active scale '+v.activeScale+' · '+(v.outside?'outside visible layer rect':'intersects visible layer rect; not proof of a draw')+'\nNot screenshot pixels; shown separately from exact captured-frame overlays.';
}
function drawScreenshotMarks(svg,g,left,right,x,y1,y2){for(const shot of screenshotIndex.get(g)){if(shot.ts<left||shot.ts>right)continue;const at=x(shot.ts);const line=sv(svg,'line',{x1:at,x2:at,y1,y2,stroke:'#5ee7ff','stroke-width':1.5,'stroke-dasharray':'4 3','pointer-events':'none'});sv(line,'title',{},'Recorded screenshot observation '+(shot.frame??'')+' · '+elapsedText(g,shot.ts));sv(svg,'circle',{cx:at,cy:y1+3,r:3,fill:'#5ee7ff','pointer-events':'none'});}}
function draw(){cursorQueue.cancel();const g=model.groups[+$('pool').value];if(!g)return;let t=me(g);const span=$('zoom').value==='full'?Math.max(1,g.end-g.begin):Number($('zoom').value)*1e6;let left=Math.max(g.begin,Math.min(t-span/2,g.end-span)),right=Math.max(left+1,Math.min(g.end,left+span));const x=n=>180+800*(n-left)/(right-left),cursor=x(Math.max(left,Math.min(right,t)));$('position').textContent=elapsedText(g,t);$('time').setAttribute('aria-valuetext',elapsedText(g,t));
 const filter=$('search').value.trim(),dim=$('liveonly').checked,rh=rowHeight($('rowscale').value),mem=$('memory'),svg=$('lanes');
 const reuse=!dim&&geometry?.g===g&&geometry.left===left&&geometry.right===right&&geometry.filter===filter&&geometry.rh===rh&&geometry.selected===selected&&geometry.memCursor.parentNode===mem&&geometry.laneCursor.parentNode===svg;
 let memCursor,laneCursor;
 if(!reuse){mem.replaceChildren();const samples=g.samples.filter(s=>s.ts>=left&&s.ts<=right);const peak=memoryPeak(samples);const y=b=>142-118*b/peak;
 const lines=[['hard','#f5e486'],['soft','#d3a3f5'],['charged','#71dfd6']];for(const [k,c] of lines){const v=samples.filter(s=>s.exact&&Number.isFinite(s[k]));for(let i=1;i<v.length;i++)if(v[i].ts-v[i-1].ts<=250000)sv(mem,'line',{x1:x(v[i-1].ts),y1:y(v[i-1][k]),x2:x(v[i].ts),y2:y(v[i][k]),stroke:c,'stroke-width':k==='charged'?2:1.5});}
 drawScreenshotMarks(mem,g,left,right,x,10,149);memCursor=sv(mem,'line',{x1:cursor,x2:cursor,y1:10,y2:149,stroke:'#fff'});for(const [i,n] of [0,1,2,3,4].entries()){const ts=left+(right-left)*i/4;sv(mem,'text',{x:x(ts),y:162,class:'tick','text-anchor':'middle'},((ts-g.begin)/1000).toFixed(0)+' ms')};sv(mem,'text',{x:12,y:18,class:'tick'},mm(peak));}const sample=g.samples.filter(s=>s.ts<=t).at(-1);$('metrics').textContent=sample?.exact?'Charged '+mm(sample.charged)+' · Hard '+mm(sample.hard)+' · Soft '+mm(sample.soft)+' · headroom '+(Number.isFinite(sample.hard)&&Number.isFinite(sample.charged)?mm(sample.hard-sample.charged):'unknown'):'No exact current sample';showImage(g,t);showLayerGeometry(g,t);drawNeed(g,t,left,right,x,cursor);
 const lanes=reuse?geometry.lanes:stableRows(g,filter);
 const observed=lanes.reduce((n,l)=>n+(observedAt(l,t)?1:0),0);
 $('count').textContent=lanes.length+' of '+g.lanes.length+' stable rows · '+observed+' observed at cursor';
 if(reuse){for(const line of [geometry.memCursor,geometry.laneCursor]){line.setAttribute('x1',String(cursor));line.setAttribute('x2',String(cursor));}}
 else{geometry=null;const box=$('lanebox'),beforeTop=box.scrollTop,beforeLeft=box.scrollLeft,width=svg.getBoundingClientRect().width;
 const targetTop=scaledScroll(beforeTop,priorRowHeight,rh,width);priorRowHeight=rh;
 const active=document.activeElement;const focused=active?.ownerSVGElement===svg?active.getAttribute('data-backing-id'):null;
 svg.replaceChildren();const height=Math.max(50,32+lanes.length*rh);svg.setAttribute('viewBox','0 0 1000 '+height);
 for(let i=0;i<=4;i++){const ts=left+(right-left)*i/4;sv(svg,'line',{x1:x(ts),x2:x(ts),y1:22,y2:height,stroke:'#354553'});sv(svg,'text',{x:x(ts),y:15,class:'tick','text-anchor':'middle'},((ts-g.begin)/1000).toFixed(0)+' ms')}
 for(const m of g.markers.filter(m=>m.ts>=left&&m.ts<=right&&m.frame%5===0)){sv(svg,'line',{x1:x(m.ts),x2:x(m.ts),y1:22,y2:height,stroke:'#708092','stroke-dasharray':'2 4'});sv(svg,'text',{x:x(m.ts),y:29,class:'tick'},'F'+m.frame)}
 lanes.forEach((l,i)=>{const y=32+rh*i;const row=sv(svg,'g',{opacity:dim&&!observedAt(l,t)&&selected!==l.id?0.32:1});if(i%2||selected===l.id)sv(row,'rect',{x:0,y,width:1000,height:rh,fill:selected===l.id?'#263849':'#141e28'});const label=sv(row,'text',{x:7,y:y+rh/2+4,class:'rowlabel',tabindex:0,role:'button','aria-label':'Backing '+l.id,'aria-pressed':String(selected===l.id),'data-backing-id':l.id},'#'+l.id+' · '+mm(l.maxBytes));const pick=()=>{needPick=null;selected=l.id;draw()};label.onclick=pick;label.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick()}};
 for(const s of l.segments){if(s.to<left||s.from>right)continue;const a=x(Math.max(s.from,left)),b=x(Math.min(s.to,right));const bar=sv(row,'rect',{x:a,y:y+rh*0.19,width:Math.max(1.5,b-a),height:rh*0.62,rx:1,fill:color[s.state]??'#9b89b2'});sv(bar,'title',{},'Backing '+l.id+' · '+s.state+' · '+mm(s.bytes)+' · resource '+s.resource+' · content '+s.content);bar.onclick=pick}
 for(const e of l.events){if(e.ts<left||e.ts>right)continue;const mark=sv(row,'line',{x1:x(e.ts),x2:x(e.ts),y1:y+rh*0.1,y2:y+rh*0.9,stroke:e.type==='Destroy'?'#f76e6e':e.type==='Return'?'#b4e8af':'#fdd888','stroke-width':2});sv(mark,'title',{},e.type+' · resource '+e.resource);mark.onclick=pick}});
 drawScreenshotMarks(svg,g,left,right,x,23,height);laneCursor=sv(svg,'line',{x1:cursor,x2:cursor,y1:23,y2:height,stroke:'#fff','stroke-width':1,'pointer-events':'none'});
 box.scrollTop=targetTop;box.scrollLeft=beforeLeft;
 if(focused!==null)[...svg.querySelectorAll('[data-backing-id]')].find(e=>e.getAttribute('data-backing-id')===focused)?.focus({preventScroll:true});
 if(!dim)geometry={g,left,right,filter,rh,selected,lanes,memCursor,laneCursor};}
 $('detail').textContent=describeBacking(g,selected,t,left,right);
}
const cursorQueue=createFrameQueue(draw,cb=>requestAnimationFrame(cb),id=>cancelAnimationFrame(id));
$('pool').onchange=selectGroup;$('time').oninput=()=>{exactCursor=null;shotPick=null;needPick=null;cursorQueue.schedule()};$('zoom').onchange=draw;$('search').oninput=()=>{needPick=null;selected=null;draw()};$('liveonly').onchange=draw;$('rowscale').onchange=draw;$('first').onclick=()=>{const g=model.groups[+$('pool').value];if(!g)return;jump(g,g.begin);shotPick=null;needPick=null;draw()};$('last').onclick=()=>{const g=model.groups[+$('pool').value];if(!g)return;jump(g,g.end);shotPick=null;needPick=null;draw()};$('demo').onclick=()=>mount(demo());
$('file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;let input;if(f.name.endsWith('.gz')){const stream=f.stream().pipeThrough(new DecompressionStream('gzip'));input=JSON.parse(await new Response(stream).text())}else input=JSON.parse(await f.text());mount(input?.schema===1&&input.groups?input:lifetimes(input))}catch(err){$('status').textContent=String(err.message??'Invalid local trace')}};
const preload=$('preload').textContent.trim();mount(preload==='null'||!preload?demo():JSON.parse(preload));
