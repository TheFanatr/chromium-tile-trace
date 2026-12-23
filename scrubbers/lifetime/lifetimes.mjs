import { ownerCuts } from '../owner/owner-ledger.mjs';
const args=e=>e?.args?.data??e?.args??{};
const int=Number.isSafeInteger;
const num=x=>typeof x==='number'&&Number.isFinite(x);
const key=(e,a)=>JSON.stringify([e.pid,a.pool_id,a.sample_id]);
const laneKey=(pid,pool,backing)=>JSON.stringify([pid,pool,backing]);
const states=new Set(['in-use','busy','unused']);
export function lifetimes(input){
 const events=Array.isArray(input)?input:input?.traceEvents;
 if(!Array.isArray(events))throw Error('Expected a Chromium trace event array.');
 const raw=events.filter(e=>e&&typeof e.name==='string'&&num(e.ts)&&int(e.pid));
 const cuts=new Map(ownerCuts(raw).map(c=>[c.key,c]));
 const samples=new Map(), lifecycle=new Map(), markers=[], screenshots=[];
 for(const e of raw){
  const a=args(e);
  if(e.name==='Screenshot'&&typeof a.snapshot==='string'&&a.snapshot.length<=4000000&&/^[A-Za-z0-9+/=]+$/.test(a.snapshot)&&screenshots.length<200){const mime=a.snapshot.startsWith('iVBOR')?'image/png':a.snapshot.startsWith('/9j/')?'image/jpeg':null;if(mime)screenshots.push({ts:e.ts,source:'Opt-in trace screenshot event timestamp; expected display time is an estimate, not a backing join',expectedDisplayTime:num(a.expected_display_time)?a.expected_display_time:null,frameSequence:int(a.frame_sequence)?a.frame_sequence:null,sourceId:int(a.source_id)?a.source_id:null,src:'data:'+mime+';base64,'+a.snapshot})};
  if(e.name==='TimeStamp'&&/^fixture-frame:\d+$/.test(a.message??''))markers.push({pid:e.pid,ts:e.ts,frame:Number(a.message.split(':')[1])});
  if(e.name==='TileLedger.Sample'&&int(a.pool_id)&&int(a.sample_id)){
   const k=key(e,a);if(!samples.has(k))samples.set(k,{k,pid:e.pid,pool:a.pool_id,ts:e.ts,id:a.sample_id,hard:num(a.hard_bytes)?a.hard_bytes:null,soft:num(a.soft_bytes)?a.soft_bytes:null,charged:a.charged_bytes,exact:cuts.get(k)?.exact===true,rows:new Map()});
  }
  if(['TileLedger.Release','TileLedger.Return','TileLedger.Destroy'].includes(e.name)&&int(a.pool_id)&&int(a.backing_id)){
   const k=laneKey(e.pid,a.pool_id,a.backing_id);if(!lifecycle.has(k))lifecycle.set(k,[]);
   lifecycle.get(k).push({ts:e.ts,type:e.name.split('.')[1],resource:int(a.resource_id)?a.resource_id:null,bytes:num(a.bytes)?a.bytes:null});
  }
 }
 for(const e of raw)if(e.name==='TileLedger.Resource'){
  const a=args(e),s=samples.get(key(e,a));if(!s||!int(a.backing_id)||!int(a.bytes)||a.bytes<0||!states.has(a.state))continue;
  if(!s.rows.has(a.backing_id))s.rows.set(a.backing_id,{id:a.backing_id,bytes:a.bytes,state:a.state,resource:int(a.resource_id)?a.resource_id:null,content:int(a.content_id)?a.content_id:null});
 }
 const needEvents=needEvidence(raw);
 const groups=new Map();for(const s of samples.values()){
  const k=JSON.stringify([s.pid,s.pool]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s);
 }
 const out=[];
 for(const [g,seq] of groups){
  seq.sort((a,b)=>a.ts-b.ts||a.id-b.id);const [pid,pool]=JSON.parse(g),lanes=new Map();let last=null;
  const get=r=>{if(!lanes.has(r.id))lanes.set(r.id,{id:r.id,first:null,last:null,maxBytes:0,segments:[],events:(lifecycle.get(laneKey(pid,pool,r.id))??[]).sort((a,b)=>a.ts-b.ts)});return lanes.get(r.id)};
  for(const s of seq){
   if(!s.exact){last=null;continue}
   for(const r of s.rows.values()){
    const l=get(r);l.first=l.first===null?s.ts:Math.min(l.first,s.ts);l.last=s.ts;l.maxBytes=Math.max(l.maxBytes,r.bytes);
    const before=last?.rows.get(r.id);
    const gap=before&&l.events.some(e=>e.type==='Destroy'&&e.ts>last.ts&&e.ts<=s.ts);
    // Two consecutive exact samples support an observed census span only. A
    // missing/invalid sample or Destroy breaks continuity; resource/content
    // changes remain visible in the row title and split state segments.
    if(before&&!gap&&s.ts-last.ts<=250000&&before.bytes===r.bytes){
     const previous=l.segments.at(-1);
     const segment={from:last.ts,to:s.ts,state:before.state,bytes:before.bytes,resource:before.resource,content:before.content,observed:true};
     if(previous&&previous.to===segment.from&&previous.state===segment.state&&previous.bytes===segment.bytes&&previous.resource===segment.resource&&previous.content===segment.content)previous.to=segment.to;
     else l.segments.push(segment);
    }else l.segments.push({from:s.ts,to:s.ts,state:r.state,bytes:r.bytes,resource:r.resource,content:r.content,observed:true});
   }
   last=s;
  }
  const begin=seq[0].ts,end=seq.at(-1).ts;
  out.push({pid,pool,begin,end,samples:seq.map(({ts,id,exact,charged,hard,soft})=>({ts,id,exact,charged,hard,soft})),lanes:[...lanes.values()].sort((a,b)=>a.first-b.first||a.id-b.id),markers:markers.filter(m=>m.pid===pid&&m.ts>=begin&&m.ts<=end),needEvents:needEvents.filter(e=>e.pid===pid&&e.ts>=begin&&e.ts<=end&&(e.kind!=="drop"||e.pool===pool))});
 }
 return {schema:1,groups:out,screenshots:screenshots.sort((a,b)=>a.ts-b.ts),screenshotRegions:screenGeometry(raw)};
}

export function needEvidence(events){
 const out=[];
 for(const e of events){
  const a=args(e);
  const kind=e.name==='TileProvenance.BackingBudgetBreak'&&a.needed_now===true?'budget':e.name==='TileProvenance.AllowProgressWithoutTile'&&a.required_for_draw===true?'missing':e.name==='TileLedger.TileDrop'&&a.ready===true?'drop':null;
  if(!kind||!num(e.ts)||!int(e.pid))continue;
  if(kind==='drop'&&(!int(a.pool_id)||!int(a.backing_id)))continue;
  out.push({ts:e.ts,pid:e.pid,kind,tile:int(a.tile_id)?a.tile_id:null,layer:int(a.layer_id)?a.layer_id:null,revision:int(a.content_revision??a.tree_revision)?(a.content_revision??a.tree_revision):null,...(kind==='drop'?{pool:a.pool_id,backing:a.backing_id}:{})});
 }
 return out.sort((a,b)=>a.ts-b.ts);
}

// Contract for future opt-in screenshot capture instrumentation. These events
// must be produced by the same captured-frame witness, not a time heuristic.
export function screenGeometry(events){
 const regions=[];
 for(const e of events){
  if(e.name!=='TileLedger.ScreenshotRegion')continue;
  const a=args(e),i=[a.capture_source_id,a.capture_frame_sequence,a.capture_ts,a.producer_pid,a.pool_id,a.backing_id,a.pixel_width,a.pixel_height,a.rect_x,a.rect_y,a.rect_w,a.rect_h];
  if(!i.every(int)||a.coordinate_space!=='screenshot-pixels'||a.capture_frame_sequence<0||a.pixel_width<=0||a.pixel_height<=0||a.rect_x<0||a.rect_y<0||a.rect_w<=0||a.rect_h<=0||a.rect_w>a.pixel_width-a.rect_x||a.rect_h>a.pixel_height-a.rect_y)continue;
  regions.push({sourceId:a.capture_source_id,frameSequence:a.capture_frame_sequence,ts:a.capture_ts,pid:a.producer_pid,pool:a.pool_id,backing:a.backing_id,width:a.pixel_width,height:a.pixel_height,x:a.rect_x,y:a.rect_y,w:a.rect_w,h:a.rect_h});
  if(regions.length>=20000)break;
 }
 return regions;
}
export function regionsForScreenshot(model,shot,pid,pool,backing,width,height){
 if(!shot||![shot.sourceId,shot.frameSequence,shot.ts,pid,pool,backing,width,height].every(int)||width<=0||height<=0)return [];
 const same=s=>s.sourceId===shot.sourceId&&s.frameSequence===shot.frameSequence&&s.ts===shot.ts;
 if((model.screenshots??[]).filter(same).length!==1)return [];
 const rows=(model.screenshotRegions??[]).filter(r=>same(r)&&r.pid===pid&&r.pool===pool&&r.backing===backing&&r.width===width&&r.height===height&&[r.x,r.y,r.w,r.h].every(int)&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.w<=width-r.x&&r.h<=height-r.y);
 // Multiple separate visible fragments may be present. Conflicting capture
 // dimensions are not silently reprojected to this bitmap.
 return rows.filter((r,i)=>rows.findIndex(x=>x.x===r.x&&x.y===r.y&&x.w===r.w&&x.h===r.h)===i);
}
