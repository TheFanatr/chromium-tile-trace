const args=e=>e.args?.data??e.args??{};
const key=(e,a)=>JSON.stringify([e.pid,a.pool_id,a.sample_id]);
const categories=['differentScale','currentOutside','currentVisible','unknown','releasedBusy','unused'];
export {categories};
export function ownerCuts(input){
 const events=Array.isArray(input)?input:input?.traceEvents;
 if(!Array.isArray(events))throw Error('Expected Chromium trace events for one run');
 const cuts=new Map();
 for(const e of events){
  const className={'TileLedger.Sample':'sample','TileLedger.Resource':'row','TileLedger.SampleTileOwner':'owner','TileLedger.SampleOwners':'summary'}[e.name];
  if(!className)continue;
  const a=args(e);
  if(![e.pid,a.pool_id,a.sample_id].every(Number.isSafeInteger))continue;
  const k=key(e,a);
  if(!cuts.has(k))cuts.set(k,{key:k,rows:new Map(),owners:new Map(),sample:null,duplicateSample:false,summaries:[]});
  const c=cuts.get(k);
  if(className==='sample'){if(c.sample)c.duplicateSample=true;else c.sample=e;continue}
  if(className==='summary'){c.summaries.push(a);continue}
  if(!Number.isSafeInteger(a.backing_id))continue;
  const bag=className==='row'?c.rows:c.owners;
  if(!bag.has(a.backing_id))bag.set(a.backing_id,[]);
  bag.get(a.backing_id).push(a);
 }
 return [...cuts.values()].filter(c=>c.sample).map(c=>{
  const a=args(c.sample),bytes=Object.fromEntries(categories.map(k=>[k,0]));
  const ownerCoverage=c.summaries.length===1
   ?(c.summaries[0].truncated===true?'owner scan bounded/truncated':'owner scan recorded')
   :c.summaries.length>1?'owner summaries ambiguous':'owner info absent or incomplete';
  let dedup=0,ambiguousResources=0,ambiguousOwners=0,visibleRectIntersectionsWithoutProof=0,resCount=0;
  for(const [id,records] of c.rows){
   const r=records[0];
   if(!['in-use','busy','unused'].includes(r.state)||!Number.isSafeInteger(r.bytes)||r.bytes<0||
     records.some(x=>x.state!==r.state||x.bytes!==r.bytes||x.resource_id!==r.resource_id||
          x.exported_resource_id!==r.exported_resource_id||x.content_id!==r.content_id||x.width!==r.width||x.height!==r.height)){ambiguousResources++;continue}
   dedup+=records.length-1;resCount++;
   if(r.state==='busy'){bytes.releasedBusy+=r.bytes;continue}
   if(r.state==='unused'){bytes.unused+=r.bytes;continue}
   const owners=c.owners.get(id)??[];
   const o=owners[0];
   let label='unknown';
   if(owners.length>1)ambiguousOwners++;
   if(c.summaries.length===1&&owners.length===1&&Number.isSafeInteger(o.active_epoch)&&
      Number.isFinite(o.tile_scale)&&o.tile_scale>0&&Number.isFinite(o.active_high_res_scale)&&o.active_high_res_scale>0){
    if(o.tile_scale!==o.active_high_res_scale)label='differentScale';
    else if(o.outside_visible_layer_rect===true)label='currentOutside';
    else if(o.outside_visible_layer_rect===false)visibleRectIntersectionsWithoutProof+=r.bytes;
   }
   bytes[label]+=r.bytes;
  }
  const charged=Object.entries(bytes).filter(([x])=>x!=='unused').reduce((sum,[,v])=>sum+v,0);
  return {key:c.key,ts:c.sample.ts,bytes,charged,reported:a.charged_bytes,ownerCoverage,dedup,ambiguousOwners,ambiguousResources,
   visibleRectIntersectionsWithoutProof,
   exact:!c.duplicateSample&&!a.rows_truncated&&!a.truncated&&!ambiguousResources&&charged===a.charged_bytes&&
         resCount===a.in_use_count+a.busy_count+a.unused_count};
 }).sort((x,y)=>x.ts-y.ts);
}

