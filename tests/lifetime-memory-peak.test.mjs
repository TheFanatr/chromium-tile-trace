import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {memoryPeak} from '../scrubbers/lifetime/memory-peak.mjs';
const old=s=>Math.max(1,...s.flatMap(x=>[x.charged??0,x.hard??0,x.soft??0]).filter(Number.isFinite));
test('scale preserves floor, finite-only values, and non-exact sample peaks',()=>{
 const items=[{}, {charged:null,hard:undefined,soft:NaN}, {charged:Infinity,hard:-Infinity,soft:-100},{charged:'999999',hard:4,soft:3},{charged:5,hard:2,soft:9,exact:false}];
 expect(memoryPeak([])).toBe(1);expect(memoryPeak(items.slice(0,3))).toBe(1);expect(memoryPeak(items)).toBe(old(items));expect(memoryPeak(items)).toBe(9);
});
const sampleSet=n=>Array.from({length:n},(_,i)=>({ts:i*1000,charged:i,hard:2*i,soft:i%3,exact:false}));
test('full admitted sample cap and narrow window retain exact maxima without dropping rows',()=>{
 for(const n of [50000,200000]){const s=sampleSet(n);expect(memoryPeak(s)).toBe(2*(n-1));const window=s.slice(1500,3501);expect(memoryPeak(window)).toBe(old(window));expect(s.length).toBe(n)}
});
test('shipped offline bundle mounts cap-sized generated projection and redraws narrow/full',async()=>{
 const html=readFileSync(new URL('../scrubbers/lifetime/index.html',import.meta.url),'utf8');
 const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 expect(scripts.length).toBe(2);expect(JSON.parse(scripts[0])).toBeNull();
 class El{constructor(tag){this.tag=tag;this.children=[];this.style={};this.attrs={};this.value='';this.textContent='';this.scrollTop=0;this.scrollLeft=0;}append(e){e.parentNode=this;this.children.push(e)}replaceChildren(){for(const e of this.children)e.parentNode=null;this.children=[]}setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}getBoundingClientRect(){return {width:1000}}querySelectorAll(){return []}}
 const nodes=new Map();const get=k=>{if(!nodes.has(k))nodes.set(k,new El(k));return nodes.get(k)};
 get('preload').textContent='null';get('zoom').value='full';get('rowscale').value='21';get('search').value='';
 runInNewContext(scripts[1],{document:{getElementById:get,createElement:t=>new El(t),createElementNS:(_,t)=>new El(t)},requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}});
 const n=200000,s=sampleSet(n);s[n-1].hard=64*1048576;s[1500].soft=8*1048576;
 const model={schema:1,groups:[{pid:1,pool:2,begin:0,end:(n-1)*1000,samples:s,markers:[],lanes:[]}]};
 await get('file').onchange({target:{files:[{name:'generated.json',text:async()=>JSON.stringify(model)}]}});
 expect(get('status').textContent).toContain('0/200000 exact cuts');
 const label=()=>get('memory').children.at(-1).textContent;
 expect(label()).toBe('64.00 MiB');
 const line=()=>get('memory').children.find(e=>e.attrs.stroke==='#fff');
 const original=line(),firstLane=get('lanes').children[0],x=original.attrs.x1;
 get('last').onclick();expect(line()).toBe(original);expect(get('lanes').children[0]).toBe(firstLane);expect(line().attrs.x1).not.toBe(x);
 get('first').onclick();expect(line()).toBe(original);expect(line().attrs.x1).toBe(x);
 get('liveonly').checked=true;get('liveonly').onchange();expect(line()).not.toBe(original);
 let old=line();get('last').onclick();expect(line()).not.toBe(old);
 get('liveonly').checked=false;get('liveonly').onchange();get('first').onclick();old=line();
 get('rowscale').value='44';get('rowscale').onchange();expect(line()).not.toBe(old);
 get('zoom').value='2';get('zoom').onchange();expect(label()).toBe('8.00 MiB');
 get('zoom').value='full';get('zoom').onchange();expect(label()).toBe('64.00 MiB');
});
