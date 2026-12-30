import { ownerCuts } from '../owner/owner-ledger.mjs';
const args=e=>e?.args?.data??e?.args??{};
const int=Number.isSafeInteger;
const num=x=>typeof x==='number'&&Number.isFinite(x);
// Chromium trace timestamps can have fractional microseconds. Keep exact numerical
// identity; reject out-of-range values without accepting coercion or rounding.
const timestamp=x=>num(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER;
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
  if(e.name==='Screenshot'&&typeof a.snapshot==='string'&&a.snapshot.length<=4000000&&/^[A-Za-z0-9+/=]+$/.test(a.snapshot)&&screenshots.length<200){const mime=a.snapshot.startsWith('iVBOR')?'image/png':a.snapshot.startsWith('/9j/')?'image/jpeg':null;if(mime)screenshots.push({ts:e.ts,source:'Opt-in trace screenshot event timestamp; expected display time is an estimate, not a backing join',expectedDisplayTime:num(a.expected_display_time)?a.expected_display_time:null,frameSequence:int(a.frame_sequence)?a.frame_sequence:null,sourceId:int(a.source_id)?a.source_id:null,captureContext:captureContext(a),src:'data:'+mime+';base64,'+a.snapshot})};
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
 const owners=ownerGeometry(raw,samples);
 const groups=new Map();for(const s of samples.values()){
  const k=JSON.stringify([s.pid,s.pool]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s);
 }
 const out=[];
 for(const [g,seq] of groups){
  seq.sort((a,b)=>a.ts-b.ts||a.id-b.id);const [pid,pool]=JSON.parse(g),lanes=new Map();let last=null;
  const get=r=>{if(!lanes.has(r.id))lanes.set(r.id,{id:r.id,first:null,last:null,maxBytes:0,segments:[],events:(lifecycle.get(laneKey(pid,pool,r.id))??[]).sort((a,b)=>a.ts-b.ts),ownerObservations:owners.get(laneKey(pid,pool,r.id))??[]});return lanes.get(r.id)};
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
 return {schema:1,groups:out,screenshots:screenshots.sort((a,b)=>a.ts-b.ts),screenshotRegions:screenGeometry(raw),screenshotTileRegions:screenTileGeometry(raw)};
}

export function needEvidence(events){
 const out=[];
 for(const e of events){
  const a=args(e);
  const kind=e.name==='TileProvenance.BackingBudgetBreak'&&a.needed_now===true?'budget':e.name==='TileProvenance.AllowProgressWithoutTile'&&a.required_for_draw===true?'missing':e.name==='TileLedger.TileDrop'&&a.ready===true?'drop':null;
  if(!kind||!num(e.ts)||!int(e.pid))continue;
  if(kind==='drop'&&(!int(a.pool_id)||!int(a.backing_id)))continue;
  const layerRect=demandLayerRect(a);
  out.push({ts:e.ts,pid:e.pid,kind,layerRect,tile:int(a.tile_id)?a.tile_id:null,layer:int(a.layer_id)?a.layer_id:null,revision:int(a.content_revision??a.tree_revision)?(a.content_revision??a.tree_revision):null,...(kind==='drop'?{pool:a.pool_id,backing:a.backing_id}:{})});
 }
 return out.sort((a,b)=>a.ts-b.ts);
}

// Direct same-event layer-space geometry. It is not a screen-space or visibility witness.
export function demandLayerRect(a){
 const r=[a.demand_rect_x,a.demand_rect_y,a.demand_rect_w,a.demand_rect_h];
 if(a.demand_coordinate_space!=='layer'||!r.every(int)||r[2]<=0||r[3]<=0||
    !int(r[0]+r[2])||!int(r[1]+r[3]))return null;
 return r;
}

// Contract for future opt-in screenshot capture instrumentation. These events
// must be produced by the same captured-frame witness, not a time heuristic.
export function screenGeometry(events){
 const regions=[];
 for(const e of events){
  if(e.name!=='TileLedger.ScreenshotRegion')continue;
  const a=args(e),i=[a.capture_source_id,a.capture_frame_sequence,a.producer_pid,a.pool_id,a.backing_id,a.pixel_width,a.pixel_height,a.rect_x,a.rect_y,a.rect_w,a.rect_h];
  if(!i.every(int)||!timestamp(a.capture_ts)||a.coordinate_space!=='screenshot-pixels'||a.capture_frame_sequence<0||a.pixel_width<=0||a.pixel_height<=0||a.rect_x<0||a.rect_y<0||a.rect_w<=0||a.rect_h<=0||a.rect_w>a.pixel_width-a.rect_x||a.rect_h>a.pixel_height-a.rect_y)continue;
  regions.push({sourceId:a.capture_source_id,frameSequence:a.capture_frame_sequence,ts:a.capture_ts,pid:a.producer_pid,pool:a.pool_id,backing:a.backing_id,width:a.pixel_width,height:a.pixel_height,x:a.rect_x,y:a.rect_y,w:a.rect_w,h:a.rect_h});
  if(regions.length>=20000)break;
 }
 return regions;
}
export function regionsForScreenshot(model,shot,pid,pool,backing,width,height){
 if(!shot||!timestamp(shot.ts)||![shot.sourceId,shot.frameSequence,pid,pool,backing,width,height].every(int)||width<=0||height<=0)return [];
 const same=s=>s.sourceId===shot.sourceId&&s.frameSequence===shot.frameSequence&&s.ts===shot.ts;
 if((model.screenshots??[]).filter(same).length!==1)return [];
 const rows=(model.screenshotRegions??[]).filter(r=>same(r)&&r.pid===pid&&r.pool===pool&&r.backing===backing&&r.width===width&&r.height===height&&[r.x,r.y,r.w,r.h].every(int)&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.w<=width-r.x&&r.h<=height-r.y);
 // Multiple separate visible fragments may be present. Conflicting capture
 // dimensions are not silently reprojected to this bitmap.
 return rows.filter((r,i)=>rows.findIndex(x=>x.x===r.x&&x.y===r.y&&x.w===r.w&&x.h===r.h)===i);
}

// A missing tile need not have a backing ID. A future explicitly opted-in
// capture producer may witness an intended tile footprint on the exact image.
// This is not a claim the tile was drawn, blank, or caused that frame.
const demandKey=r=>JSON.stringify([r.pid,r.kind,r.decisionTs??r.ts,r.tile,r.layer,r.revision,r.kind==='drop'?r.pool:null,r.kind==='drop'?r.backing:null]);
const knownDemand=r=>r&&['budget','missing','drop'].includes(r.kind)&&timestamp(r.decisionTs??r.ts)&&[r.pid,r.tile,r.layer,r.revision].every(int)&&(r.kind!=='drop'||[r.pool,r.backing].every(int));
const validPixels=r=>[r.width,r.height,r.x,r.y,r.w,r.h].every(int)&&r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.w<=r.width-r.x&&r.h<=r.height-r.y;
export function screenTileGeometry(events){
 const regions=[];
 for(const e of events){
  if(e.name!=='TileProvenance.ScreenshotTileRegion')continue;
  const a=args(e);
  if(a.coordinate_space!=='screenshot-pixels'||a.region_semantics!=='intended-tile-footprint'||!timestamp(a.capture_ts)||![a.capture_source_id,a.capture_frame_sequence].every(int)||a.capture_frame_sequence<0)continue;
  const r={sourceId:a.capture_source_id,frameSequence:a.capture_frame_sequence,ts:a.capture_ts,pid:a.producer_pid,kind:a.decision_kind,decisionTs:a.decision_ts,tile:a.tile_id,layer:a.layer_id,revision:a.content_revision,pool:a.pool_id,backing:a.backing_id,width:a.pixel_width,height:a.pixel_height,x:a.rect_x,y:a.rect_y,w:a.rect_w,h:a.rect_h,semantics:a.region_semantics};
  if(!knownDemand(r)||!timestamp(r.decisionTs)||!validPixels(r))continue;
  regions.push(r);if(regions.length>=20000)break;
 }
 return regions;
}
export function demandRegionsForScreenshot(model,shot,group,event,width,height){
 if(!shot||!group||!knownDemand(event)||event.pid!==group.pid||(event.kind==='drop'&&event.pool!==group.pool)||!timestamp(shot.ts)||![shot.sourceId,shot.frameSequence,width,height].every(int)||width<=0||height<=0)return [];
 const same=s=>s.sourceId===shot.sourceId&&s.frameSequence===shot.frameSequence&&s.ts===shot.ts;
 if(!Array.isArray(model.screenshots)||!Array.isArray(group.needEvents)||model.screenshots.filter(same).length!==1)return [];
 const key=demandKey(event);
 // A duplicate decision is ambiguous even if all its other fields match.
 if((group.needEvents??[]).filter(e=>knownDemand(e)&&demandKey(e)===key).length!==1)return [];
 const matching=(Array.isArray(model.screenshotTileRegions)?model.screenshotTileRegions:[]).filter(r=>same(r)&&knownDemand(r)&&timestamp(r.decisionTs)&&demandKey(r)===key&&r.semantics==='intended-tile-footprint'&&r.width===width&&r.height===height&&validPixels(r));
 return matching.filter((r,i)=>matching.findIndex(x=>x.x===r.x&&x.y===r.y&&x.w===r.w&&x.h===r.h)===i);
}

// Layer-space owner geometry only. No projection into screenshot pixels is
// implied by an active visible rect or a particular backing census sample.
function ownerGeometry(raw,samples){
 const summaries=new Map(),records=new Map(),out=new Map();
 for(const e of raw){
  const a=args(e);if(!int(a.pool_id)||!int(a.sample_id))continue;
  const k=key(e,a);
  if(e.name==='TileLedger.SampleOwners'){const v=summaries.get(k)??[];v.push(a);summaries.set(k,v);}
  if(e.name==='TileLedger.SampleTileOwner'&&int(a.backing_id)){
   const id=JSON.stringify([k,a.backing_id]),v=records.get(id)??[];v.push({k,a});records.set(id,v);
  }
 }
 for(const v of records.values()){
  if(v.length!==1)continue;
  const {k,a}=v[0],s=samples.get(k),q=summaries.get(k);
  if(!s?.exact||q?.length!==1||q[0].truncated!==false||s.rows.get(a.backing_id)?.state!=='in-use')continue;
  if(![a.tile_id,a.layer_id,a.active_epoch,a.rect_x,a.rect_y,a.rect_w,a.rect_h,a.visible_x,a.visible_y,a.visible_w,a.visible_h].every(int)||a.rect_w<=0||a.rect_h<=0||a.visible_w<0||a.visible_h<0||typeof a.outside_visible_layer_rect!=='boolean'||!num(a.tile_scale)||a.tile_scale<=0||!num(a.active_high_res_scale)||a.active_high_res_scale<=0)continue;
  const id=laneKey(s.pid,s.pool,a.backing_id);if(!out.has(id))out.set(id,[]);
  out.get(id).push({ts:s.ts,sampleId:s.id,tile:a.tile_id,layer:a.layer_id,epoch:a.active_epoch,rect:[a.rect_x,a.rect_y,a.rect_w,a.rect_h],visible:[a.visible_x,a.visible_y,a.visible_w,a.visible_h],scale:a.tile_scale,activeScale:a.active_high_res_scale,outside:a.outside_visible_layer_rect});
 }
 for(const rows of out.values())rows.sort((a,b)=>a.ts-b.ts||a.sampleId-b.sampleId);
 return out;
}
export function layerObservationAt(group,backing,ts){
 const cut=group?.samples?.filter(s=>s.ts<=ts).at(-1);
 if(!cut?.exact||ts-cut.ts>250000)return null;
 const lane=group.lanes.find(l=>l.id===backing);
 const rows=(lane?.ownerObservations??[]).filter(o=>o.sampleId===cut.id&&o.ts===cut.ts);
 return rows.length===1?rows[0]:null;
}

// Descriptive metadata from the same existing DevTools Screenshot event.
// This is deliberately not a region or proof of captured-frame attribution.
export function captureContext(a){
 const v=[a.capture_bitmap_width,a.capture_bitmap_height,a.capture_visible_x,a.capture_visible_y,a.capture_source_version,a.capture_sub_version];
 if(!v.every(int)||v[0]<=0||v[1]<=0||v[2]<0||v[3]<0||v[4]<0||v[5]<0)return null;
 const n=a.capture_counter_known===true&&int(a.capture_counter)?a.capture_counter:null;
 const source=a.capture_source_size_known===true&&int(a.capture_source_width)&&a.capture_source_width>0&&int(a.capture_source_height)&&a.capture_source_height>0?[a.capture_source_width,a.capture_source_height]:null;
 return {bitmap:[v[0],v[1]],visibleOrigin:[v[2],v[3]],version:[v[4],v[5]],counter:n,sourceSize:source};
}
