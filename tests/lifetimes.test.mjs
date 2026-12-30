import test from 'node:test';
import assert from 'node:assert/strict';
import {lifetimes,needEvidence,regionsForScreenshot,demandRegionsForScreenshot,layerObservationAt,captureContext} from '../scrubbers/lifetime/lifetimes.mjs';
import {project} from '../scrubbers/paired/project-pair.mjs';
const E=(name,t,id,a={},pid=10,pool=-5)=>({name:'TileLedger.'+name,pid,ts:t,args:{pool_id:pool,sample_id:id,...a}});
function sample(t,id,backings,pid=10,pool=-5){
 const rows=backings.map(([backing_id,state,bytes])=>E('Resource',t,id,{backing_id,state,bytes,resource_id:backing_id+100,content_id:42},pid,pool));
 return [E('Sample',t,id,{charged_bytes:rows.filter(x=>x.args.state!=='unused').reduce((n,x)=>n+x.args.bytes,0),in_use_count:rows.filter(x=>x.args.state==='in-use').length,busy_count:rows.filter(x=>x.args.state==='busy').length,unused_count:rows.filter(x=>x.args.state==='unused').length,hard_bytes:100,soft_bytes:80},pid,pool),...rows]
}
test('stable signed pool IDs, same backing spans, state changes and known destruction',()=>{
 const events=[...sample(0,1,[[7,'in-use',4]]),...sample(100000,2,[[7,'in-use',4]]),...sample(200000,3,[[7,'busy',4]]),
 E('Release',150000,0,{backing_id:7,resource_id:107,bytes:4}),E('Destroy',250000,0,{backing_id:7,resource_id:107,bytes:4}),
 ...sample(300000,4,[[7,'busy',4]]),...sample(400000,5,[[7,'busy',4]]),...sample(400000,1,[[7,'in-use',8]],12,-5)];
 const m=lifetimes(events),g=m.groups.find(g=>g.pid===10);
 assert.equal(g.pool,-5);assert.equal(g.lanes.length,1);assert(g.lanes[0].segments.some(s=>s.from===0&&s.to===200000&&s.state==='in-use'));
 assert(!g.lanes[0].segments.some(s=>s.from<250000&&s.to>250000));assert.equal(g.lanes[0].events.length,2);
 assert.equal(m.groups.find(g=>g.pid===12).lanes[0].maxBytes,8);
 assert(project(events,{cap:64,pid:10,anchor:200000}).pools.some(p=>p[0]===-5));
});
test('invalid sample, omission and long gap never create a continuous rectangle',()=>{
 const e=[...sample(0,1,[[3,'in-use',8]]),...sample(100000,2,[[3,'in-use',8]]),E('Sample',150000,3,{charged_bytes:100,in_use_count:1,busy_count:0,unused_count:0}),...sample(200000,4,[[3,'in-use',8]]),...sample(700000,5,[[3,'in-use',8]])];
 const g=lifetimes(e).groups[0];assert.equal(g.samples.filter(x=>!x.exact).length,1);assert(!g.lanes[0].segments.some(s=>s.from<150000&&s.to>150000));assert(!g.lanes[0].segments.some(s=>s.from===200000&&s.to===700000));
});
test('opt-in screenshot event timestamp retained locally; no bogus MIME inferred',()=>{
 const e=[...sample(0,1,[[1,'in-use',8]]),{name:'Screenshot',pid:1,ts:30000,args:{snapshot:'iVBORw0KGgo=',frame_sequence:9,expected_display_time:123}},{name:'Screenshot',pid:1,ts:30001,args:{snapshot:'not-a-png'}}];
 const m=lifetimes(e);assert.equal(m.screenshots.length,1);assert.equal(m.screenshots[0].ts,30000);assert.equal(m.screenshots[0].expectedDisplayTime,123);assert.equal(m.screenshots[0].frameSequence,9);assert(m.screenshots[0].source.includes('estimate'));
});

test('demand stays producer-level; drops stay exact pool/backing observations',()=>{
 const D=(name,t,args,pid=10)=>({name,pid,ts:t,args});
 const events=[...sample(0,1,[[7,'in-use',4]]),...sample(100000,2,[[7,'in-use',4]]),
 D('TileProvenance.BackingBudgetBreak',20000,{needed_now:true,tile_id:9,layer_id:2,content_revision:5}),
 D('TileProvenance.BackingBudgetBreak',21000,{needed_now:false,tile_id:99}),
 D('TileProvenance.AllowProgressWithoutTile',30000,{required_for_draw:true,tile_id:9}),
 D('TileProvenance.AllowProgressWithoutTile',31000,{required_for_draw:false,tile_id:99}),
 D('TileLedger.TileDrop',40000,{ready:true,pool_id:-5,backing_id:7,tile_id:9}),
 D('TileLedger.TileDrop',41000,{ready:true,pool_id:8,backing_id:7,tile_id:99}),
 D('TileLedger.TileDrop',42000,{ready:true,pool_id:-5}),
 D('TileProvenance.BackingBudgetBreak',50000,{needed_now:true,tile_id:99},12)];
 const ev=needEvidence(events),g=lifetimes(events).groups[0];
 assert.equal(ev.length,5);
 assert.deepEqual(g.needEvents.map(e=>e.kind),['budget','missing','drop']);
 assert.equal(g.needEvents[0].backing,undefined);
 assert.equal(g.needEvents[1].pool,undefined);
 assert.equal(g.needEvents[2].backing,7);assert.equal(g.needEvents[2].pool,-5);
});

test('screenshot geometry is explicit pixel evidence, never inferred from nearest time or a layer rectangle',()=>{
 const S={name:'Screenshot',pid:1,ts:10000,args:{snapshot:'iVBORw0KGgo=',source_id:7,frame_sequence:9}};
 const geometry={name:'TileLedger.ScreenshotRegion',pid:1,ts:10100,args:{capture_source_id:7,capture_frame_sequence:9,capture_ts:10000,producer_pid:10,pool_id:-5,backing_id:7,pixel_width:100,pixel_height:80,rect_x:5,rect_y:6,rect_w:20,rect_h:15,coordinate_space:'screenshot-pixels'}};
 const events=[...sample(0,1,[[7,'in-use',4]]),S,geometry,{...geometry,args:{...geometry.args,coordinate_space:'layer'}},{...geometry,args:{...geometry.args,rect_x:95}}];
 const m=lifetimes(events),shot=m.screenshots[0];assert.equal(m.screenshotRegions.length,1);
 assert.equal(regionsForScreenshot(m,shot,10,-5,7,100,80).length,1);
 assert.equal(regionsForScreenshot(m,shot,10,-5,7,200,80).length,0);
 assert.equal(regionsForScreenshot(m,{...shot,ts:10001},10,-5,7,100,80).length,0);
 assert.equal(regionsForScreenshot(m,shot,12,-5,7,100,80).length,0);
 assert.equal(regionsForScreenshot({...m,screenshots:[shot,shot]},shot,10,-5,7,100,80).length,0);
});

test('owner geometry requires one exact untruncated same-cut in-use owner',()=>{
 const owner=(t,id,a={})=>E('SampleTileOwner',t,id,{backing_id:7,tile_id:20,layer_id:11,active_epoch:2,rect_x:10,rect_y:20,rect_w:32,rect_h:64,visible_x:0,visible_y:0,visible_w:100,visible_h:80,tile_scale:1,active_high_res_scale:1,outside_visible_layer_rect:false,...a});
 const summary=(t,id,truncated=false)=>E('SampleOwners',t,id,{truncated});
 const events=[...sample(0,1,[[7,'in-use',4]]),summary(0,1),owner(0,1),
 ...sample(100000,2,[[7,'in-use',4]]),summary(100000,2),owner(100000,2),owner(100000,2,{tile_id:21}),
 ...sample(200000,3,[[7,'busy',4]]),summary(200000,3),owner(200000,3),
 ...sample(300000,4,[[7,'in-use',4]]),summary(300000,4,true),owner(300000,4)];
 const g=lifetimes(events).groups[0];assert.deepEqual(layerObservationAt(g,7,50000).rect,[10,20,32,64]);assert.equal(layerObservationAt(g,7,100000),null);assert.equal(layerObservationAt(g,7,200000),null);assert.equal(layerObservationAt(g,7,300000),null);
});

test('experimental capture metadata remains descriptive without a region witness',()=>{
 const a={capture_bitmap_width:320,capture_bitmap_height:180,capture_visible_x:0,capture_visible_y:0,capture_source_version:1,capture_sub_version:0,capture_source_size_known:true,capture_source_width:640,capture_source_height:360,capture_counter_known:true,capture_counter:5};
 const context=captureContext(a);assert.deepEqual(context.sourceSize,[640,360]);assert.deepEqual(context.bitmap,[320,180]);assert.equal(captureContext({...a,capture_source_size_known:false}).sourceSize,null);assert.equal(captureContext({...a,capture_bitmap_width:0}),null);
 const shot={name:'Screenshot',pid:1,ts:10,args:{...a,source_id:7,frame_sequence:9,snapshot:'iVBORw0KGgo='}};
 const m=lifetimes([shot]);assert.equal(m.screenshots[0].captureContext.counter,5);assert.deepEqual(regionsForScreenshot(m,m.screenshots[0],10,-5,7,320,180),[]);
});

test('direct demand geometry survives when the tile has no backing, never becomes screenshot pixels',()=>{
 const a={needed_now:true,tile_id:11,layer_id:9,content_revision:3,demand_coordinate_space:'layer',demand_rect_x:-10,demand_rect_y:20,demand_rect_w:128,demand_rect_h:64};
 const d={name:'TileProvenance.BackingBudgetBreak',pid:10,ts:30000,args:a};
 const events=[...sample(0,1,[]),...sample(100000,2,[]),d,{...d,ts:40000,args:{...a,demand_coordinate_space:'screenshot-pixels'}},{...d,ts:50000,args:{...a,demand_rect_w:0}}];
 const m=lifetimes(events),g=m.groups[0];assert.deepEqual(g.needEvents[0].layerRect,[-10,20,128,64]);assert.equal(g.needEvents[0].backing,undefined);assert.equal(g.needEvents[1].layerRect,null);assert.equal(g.needEvents[2].layerRect,null);assert.deepEqual(m.screenshotRegions,[]);
});

test('exact captured-frame demand tile footprints work for unbacked tiles, not inferred from time or layer',()=>{
 const D={name:'TileProvenance.AllowProgressWithoutTile',pid:10,ts:30000,args:{required_for_draw:true,tile_id:9,layer_id:2,content_revision:5}};
 const S={name:'Screenshot',pid:1,ts:40000,args:{snapshot:'iVBORw0KGgo=',source_id:7,frame_sequence:9}};
 const R={name:'TileProvenance.ScreenshotTileRegion',pid:1,ts:41000,args:{capture_source_id:7,capture_frame_sequence:9,capture_ts:40000,producer_pid:10,decision_kind:'missing',decision_ts:30000,tile_id:9,layer_id:2,content_revision:5,pixel_width:100,pixel_height:80,rect_x:20,rect_y:5,rect_w:30,rect_h:15,coordinate_space:'screenshot-pixels',region_semantics:'intended-tile-footprint'}};
 const raw=[...sample(0,1,[]),...sample(100000,2,[]),D,S,R],m=lifetimes(raw),g=m.groups[0],event=g.needEvents[0],shot=m.screenshots[0];
 assert.equal(event.backing,undefined);assert.equal(demandRegionsForScreenshot(m,shot,g,event,100,80).length,1);
 assert.equal(demandRegionsForScreenshot(m,shot,g,{...event,revision:6},100,80).length,0);
 assert.equal(demandRegionsForScreenshot(m,{...shot,ts:40001},g,event,100,80).length,0);
 assert.equal(demandRegionsForScreenshot(m,shot,g,event,101,80).length,0);
 assert.equal(demandRegionsForScreenshot(m,shot,{...g,needEvents:[event,event]},event,100,80).length,0);
 assert.equal(demandRegionsForScreenshot({...m,screenshots:[shot,shot]},shot,g,event,100,80).length,0);
 assert.equal(lifetimes([...raw.slice(0,-1),{...R,args:{...R.args,coordinate_space:'layer'}}]).screenshotTileRegions.length,0);
 assert.equal(lifetimes([...raw.slice(0,-1),{...R,args:{...R.args,decision_ts:null}}]).screenshotTileRegions.length,0);
 assert.equal(lifetimes([...raw.slice(0,-1),{...R,args:{...R.args,rect_x:90}}]).screenshotTileRegions.length,0);
 assert.equal(lifetimes(raw.slice(0,-1)).screenshotTileRegions.length,0);
});

test('exact fractional capture and decision timestamps survive projection and matching, not rounded joins',()=>{
 const capture=1550.625,decision=1500.25;
 const S={name:'Screenshot',pid:1,ts:capture,args:{snapshot:'iVBORw0KGgo=',source_id:7,frame_sequence:9}};
 const D={name:'TileProvenance.AllowProgressWithoutTile',pid:10,ts:decision,args:{required_for_draw:true,tile_id:9,layer_id:2,content_revision:5}};
 const P={capture_source_id:7,capture_frame_sequence:9,capture_ts:capture,producer_pid:10,pixel_width:100,pixel_height:80,rect_x:5,rect_y:6,rect_w:20,rect_h:15,coordinate_space:'screenshot-pixels'};
 const B={name:'TileLedger.ScreenshotRegion',pid:1,ts:2100,args:{...P,pool_id:-5,backing_id:7}};
 const T={name:'TileProvenance.ScreenshotTileRegion',pid:1,ts:2100,args:{...P,decision_kind:'missing',decision_ts:decision,tile_id:9,layer_id:2,content_revision:5,region_semantics:'intended-tile-footprint'}};
 const prefix=[...sample(0,1,[[7,'in-use',4]]),...sample(3000,2,[[7,'in-use',4]]),S,D];
 const m=lifetimes([...prefix,B,T]),shot=m.screenshots[0],g=m.groups[0],event=g.needEvents[0];
 assert.equal(m.screenshotRegions.length,1);assert.equal(m.screenshotTileRegions.length,1);
 assert.equal(regionsForScreenshot(m,shot,10,-5,7,100,80).length,1);assert.equal(demandRegionsForScreenshot(m,shot,g,event,100,80).length,1);
 assert.equal(m.screenshotRegions[0].ts,capture);assert.equal(m.screenshotTileRegions[0].decisionTs,decision);
 for(const wrong of [capture-.125,capture+.125,Math.round(capture)]){
  const q=lifetimes([...prefix,{...B,args:{...B.args,capture_ts:wrong}},{...T,args:{...T.args,capture_ts:wrong}}]);
  assert.equal(q.screenshotRegions.length,1);assert.equal(q.screenshotTileRegions.length,1);
  assert.equal(regionsForScreenshot(q,shot,10,-5,7,100,80).length,0);
  assert.equal(demandRegionsForScreenshot(q,shot,g,event,100,80).length,0);
 }
 for(const wrong of [decision-.125,decision+.125,Math.round(decision)]){
  const q=lifetimes([...prefix,B,{...T,args:{...T.args,decision_ts:wrong}}]);
  assert.equal(q.screenshotTileRegions.length,1);assert.equal(demandRegionsForScreenshot(q,shot,g,event,100,80).length,0);
 }
 for(const invalid of [null,undefined,String(capture),NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
  const q=lifetimes([...prefix,{...B,args:{...B.args,capture_ts:invalid}},{...T,args:{...T.args,decision_ts:invalid}}]);
  assert.equal(q.screenshotRegions.length,0);assert.equal(q.screenshotTileRegions.length,0);
 }
 for(const wrong of [{rect_x:5.25},{rect_w:20.5},{capture_frame_sequence:9.5},{producer_pid:10.25},{pixel_width:100.5}]){
  const q=lifetimes([...prefix,{...B,args:{...B.args,...wrong}},{...T,args:{...T.args,...wrong}}]);
  assert.equal(q.screenshotRegions.length,0);assert.equal(q.screenshotTileRegions.length,0);
 }
 assert.equal(regionsForScreenshot({...m,screenshots:[shot,shot]},shot,10,-5,7,100,80).length,0);
 assert.equal(demandRegionsForScreenshot({...m,screenshots:[shot,shot]},shot,g,event,100,80).length,0);
 assert.equal(demandRegionsForScreenshot(m,shot,{...g,needEvents:[event,event]},event,100,80).length,0);
});
