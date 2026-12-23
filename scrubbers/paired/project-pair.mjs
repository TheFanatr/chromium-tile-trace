import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { ownerCuts } from '../owner/owner-ledger.mjs';
const keys=['releasedBusy','differentScale','currentOutside','unknown','unused'];
const cfg=[['releasedBusy','Released, still compositor-busy','#ee965b'],['differentScale','In use at another scale','#a49afa'],['currentOutside','Current scale, outside visible rect','#54c7cc'],['unknown','Other in use; ownership or draw status unproven','#9db0c5'],['unused','Idle pool (not charged)','#415369']];
const args=e=>e.args?.data??e.args??{};
export function project(input,{cap,pid,anchor,trace='local trace'}) {
 const events=Array.isArray(input)?input:input?.traceEvents;
 if(!Array.isArray(events)||!Number.isSafeInteger(pid)||!Number.isFinite(anchor)||!Number.isFinite(cap)||cap<=0)throw Error('Specify a real PID, explicit trace timestamp in microseconds and positive budget.');
 const samples=ownerCuts(events.filter(e=>e.pid===pid)).filter(c=>Math.abs(c.ts-anchor)<=2e6);
 const exact=samples.filter(c=>c.exact);
 const counts=new Map(), samplesByKey=new Map(), lifecycle=new Map();
 for(const e of events) {
  if(e.pid!==pid||!Number.isFinite(e.ts))continue;
  const a=args(e);
  if(e.name==='TileLedger.Resource'&&a.state==='busy'&&[a.pool_id,a.sample_id,a.backing_id,a.resource_id].every(Number.isSafeInteger)) {
   const k=JSON.stringify([e.pid,a.pool_id,a.sample_id]);if(!samplesByKey.has(k))samplesByKey.set(k,new Map());
   const rs=samplesByKey.get(k);if(!rs.has(a.backing_id))rs.set(a.backing_id,a);
  }
  if(['TileLedger.Release','TileLedger.Return','TileLedger.Destroy'].includes(e.name)&&[a.pool_id,a.backing_id,a.resource_id].every(Number.isSafeInteger)&&a.resource_id>0) {
   const k=JSON.stringify([pid,a.pool_id,a.backing_id,a.resource_id]);if(!lifecycle.has(k))lifecycle.set(k,[]);
   lifecycle.get(k).push({name:e.name,ts:e.ts,bytes:a.bytes});
  }
 }
 for(const list of lifecycle.values())list.sort((a,b)=>a.ts-b.ts);
 function detail(c,pool) {
  const backing=[...(samplesByKey.get(c.key)?.values()??[])].sort((a,b)=>b.bytes-a.bytes);
  const details=backing.slice(0,32).map(r=>{
   const list=lifecycle.get(JSON.stringify([pid,pool,r.backing_id,r.resource_id]))??[];
   const before=list.filter(e=>e.ts<=c.ts).at(-1),after=list.find(e=>e.ts>c.ts);
   const matched=before?.name==='TileLedger.Release'&&after?.name==='TileLedger.Return'&&before.bytes===r.bytes&&after.bytes===r.bytes;
   return {id:r.backing_id,resource:r.resource_id,bytes:r.bytes,releaseMs:matched?(before.ts-c.ts)/1000:null,returnMs:matched?(after.ts-c.ts)/1000:null};
  });
  return {count:backing.length,omitted:Math.max(0,backing.length-details.length),rows:details};
 }
 const rows=exact.map(c=>{const [,pool,id]=JSON.parse(c.key);counts.set(pool,(counts.get(pool)??0)+1);return {ms:(c.ts-anchor)/1000,id,pool,charged:c.charged,bytes:Object.fromEntries(keys.map(k=>[k,c.bytes[k]])),intersects:c.visibleRectIntersectionsWithoutProof,busyDetail:detail(c,pool)}});
 const metrics={};for(const e of events)if(Math.abs(e.ts-anchor)<=2e6&&/^Tile(Ledger|Provenance)\./.test(e.name??''))metrics[e.name]=(metrics[e.name]??0)+1;
 const draw=new Map();for(const e of events)if(e.name==='TileLedger.VizQuad'&&Math.abs(e.ts-anchor)<=100000){const a=args(e);const k=JSON.stringify([e.pid,a.host_id??null,a.layer_id??null,a.kind??null]);draw.set(k,(draw.get(k)??0)+1)}
 return {cap,pid,anchor,pools:[...counts.entries()],rows,frame:null,focus:'explicit marker',metrics,trace,draw:[...draw].map(([k,count])=>({scope:JSON.parse(k),count})),unverifiedCuts:samples.length-exact.length};
}
export function compare(inputA,paramsA,inputB,paramsB){return {schema:1,cfg,data:[project(inputA,paramsA),project(inputB,paramsB)]}}
async function load(p){const raw=await readFile(p);return {events:JSON.parse((p.endsWith('.gz')?gunzipSync(raw):raw).toString('utf8')),trace:createHash('sha256').update(raw).digest('hex')}}
if(import.meta.main){
 const [a,capA,pidA,anchorA,b,capB,pidB,anchorB,out]=process.argv.slice(2);
 if(!out)throw Error('Usage: bun project-pair.mjs traceA capA pidA anchorA-us traceB capB pidB anchorB-us output.json');
 const x=await load(a),y=await load(b);
 const model=compare(x.events,{cap:Number(capA),pid:Number(pidA),anchor:Number(anchorA),trace:x.trace},y.events,{cap:Number(capB),pid:Number(pidB),anchor:Number(anchorB),trace:y.trace});
 await writeFile(out,JSON.stringify(model,null,2),{flag:'wx'});
}
