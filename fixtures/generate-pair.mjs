import { compare } from '../scrubbers/paired/project-pair.mjs';
import { generated } from '../scrubbers/owner/generated.mjs';
import { writeFile } from 'node:fs/promises';
function make(pid,factor) {
 const rows=generated.map(e=>({...e,ts:e.ts*1000,pid:e.pid===10?pid:e.pid+100,args:{...e.args,...(e.name==='TileLedger.Resource'?{resource_id:e.args.backing_id+100}:{}),...(typeof e.args.bytes==='number'?{bytes:e.args.bytes*factor}:{}),...(typeof e.args.charged_bytes==='number'?{charged_bytes:e.args.charged_bytes*factor}:{})}}));
 rows.push({pid,ts:900000,name:'TileLedger.Release',args:{pool_id:2,backing_id:6,resource_id:106,bytes:9*factor}},
 {pid,ts:1200000,name:'TileLedger.Return',args:{pool_id:2,backing_id:6,resource_id:106,bytes:9*factor}},
 {pid:pid+1000,ts:1490000,name:'TileLedger.VizQuad',args:{host_id:1,layer_id:3,kind:5}});
 return rows;
}
const a=make(10,1048576),b=make(20,2097152);
const projected=compare(a,{cap:64,pid:10,anchor:1500000,trace:'generated low-budget example'},b,{cap:512,pid:20,anchor:1500000,trace:'generated high-budget example'});
await writeFile(new URL('pair-generated.json',import.meta.url),JSON.stringify(projected,null,2)+'\n');
