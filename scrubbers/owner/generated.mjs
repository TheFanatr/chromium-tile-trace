const E=(name,cut,rest={},pid=10,pool_id=2)=>({pid,ts:1000*cut,name:'TileLedger.'+name,args:{sample_id:cut,pool_id,...rest}});
const sample=(cut,counts,charged)=>E('Sample',cut,{charged_bytes:charged,in_use_count:counts[0],busy_count:counts[1],unused_count:counts[2]});
export const row=(cut,backing_id,state,bytes)=>E('Resource',cut,{backing_id,state,bytes});
const owner=(cut,backing_id,high=2,outside=true,pid=10,pool=2)=>E('SampleTileOwner',cut,{backing_id,active_epoch:5,tile_scale:high,active_high_res_scale:2,outside_visible_layer_rect:outside},pid,pool);
export const generated=[
 sample(1,[5,1,1],33),
 row(1,1,'in-use',2),row(1,1,'in-use',2),row(1,2,'in-use',3),row(1,3,'in-use',5),row(1,4,'in-use',7),row(1,5,'in-use',7),
 row(1,6,'busy',9),row(1,7,'unused',4),
 owner(1,1,1),owner(1,2),owner(1,3,2,false),owner(1,4,1),owner(1,4,1),owner(1,6,1),owner(1,5,1,true,11),
 owner(1,5,1,true,10,3),owner(2,5,1),E('SampleOwners',1,{truncated:false}),
 sample(2,[1,1,0],6),row(2,1,'in-use',4),row(2,2,'busy',2)
];


