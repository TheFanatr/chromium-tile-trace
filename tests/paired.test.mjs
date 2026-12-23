import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,runInNewContext} from 'node:vm';
import {project} from '../scrubbers/paired/project-pair.mjs';
import {generated} from '../scrubbers/owner/generated.mjs';
const local=p=>new URL(p,import.meta.url);
test('generated paired fixture reconciles bytes and preserves release-return scope',()=>{
 const model=JSON.parse(readFileSync(local('../fixtures/pair-generated.json'),'utf8'));
 assert.equal(model.data.length,2);
 for(const a of model.data){
  assert.equal(a.rows.length,2);
  for(const r of a.rows)assert.equal(r.charged,Object.entries(r.bytes).filter(([k])=>k!=='unused').reduce((s,[,v])=>s+v,0));
  assert.equal(a.rows[0].busyDetail.rows[0].releaseMs,-100);assert.equal(a.rows[0].busyDetail.rows[0].returnMs,200);
  assert.equal(a.rows[1].busyDetail.rows[0].releaseMs,null);
  assert.equal(a.draw.length,1);
 }
 assert.equal(project(generated,{cap:64,pid:999,anchor:1000}).rows.length,0);
 assert.equal(project([...generated,{...generated[1],args:{...generated[1].args,bytes:999}}],{cap:64,pid:10,anchor:1000}).unverifiedCuts,1);
});
test('paired HTML renders two arms, updates scrubber, rejects malformed local model',async()=>{
 const page=readFileSync(local('../scrubbers/paired/index.html'),'utf8');
 const scripts=[...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]);assert.equal(scripts.length,2);
 const expected=JSON.parse(readFileSync(local('../fixtures/pair-generated.json'),'utf8'));assert.deepEqual(JSON.parse(scripts[0]),expected);
 class El{constructor(t){this.tag=t;this.children=[];this.style={};this.attrs={};this.textContent=''}append(x){this.children.push(x)}replaceChildren(){this.children=[]}setAttribute(k,v){this.attrs[k]=v}removeAttribute(k){delete this.attrs[k];delete this[k]}focus(){this.focused=true}click(){this.onclick?.()}get value(){return this._value??(this.tag==='select'?this.children[0]?.value:undefined)}set value(v){this._value=String(v)}get text(){return [this.textContent,...this.children.map(x=>x.text)].join(' ')}}
 const nodes=Object.fromEntries(['file','demo','status','legend','home','time','position','zero','arms','demo-data','shotfile','clearshot','shotstatus','shot'].map(k=>[k,new El(k)]));nodes['demo-data'].textContent=scripts[0];nodes.time.value=0;
 class LocalReader {readAsDataURL(){this.result='data:image/png;base64,AAAA';this.onload()}};runInNewContext(scripts[1],{FileReader:LocalReader,document:{getElementById:k=>nodes[k],createElement:t=>new El(t),createElementNS:(_,t)=>new El(t)}});
 assert.equal(nodes.arms.children.length,2);assert.equal(nodes.legend.children.length,5);assert(nodes.arms.text.includes('Charged backing'));assert(nodes.arms.text.includes('-100.0 → 200.0 ms'));
 const first=nodes.arms.text;nodes.time.value=1000;nodes.time.oninput();assert.notEqual(nodes.arms.text,first);
 await nodes.file.onchange({target:{files:[{size:10,text:async()=>'{"schema":999}'}]}});assert(nodes.status.textContent.includes('Expected a version 1'));assert.equal(nodes.arms.children.length,2);nodes.shotfile.onchange({target:{files:[{type:'image/png',size:4}]}});assert.equal(nodes.shot.style.display,'block');assert(nodes.shotstatus.textContent.includes('not a verified frame join'));nodes.shotfile.onchange({target:{files:[{type:'text/html',size:4}]}});assert(nodes.shotstatus.textContent.includes('Choose a PNG or JPEG'));nodes.clearshot.click();assert.equal(nodes.shot.style.display,'none');
});
test('standalone viewer scripts parse without remote loading',()=>{
 for(const rel of ['../scrubbers/tile-memory-scrub.html','../scrubbers/tile-memory-scrub-with-markers.html','../scrubbers/tile-memory-scrub-viz.html','../scrubbers/owner/tile-owner-scrub-private.html']){
  const html=readFileSync(local(rel),'utf8');assert(!/\b(fetch\(|XMLHttpRequest|WebSocket\(|<script\s+src=)/.test(html));
  for(const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new Script(m[1]);
 }
});
