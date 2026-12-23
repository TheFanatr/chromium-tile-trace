// Coalesce only cursor-driven redraws; explicit navigation stays synchronous.
export function createFrameQueue(draw,request,cancel){
 let pending=null;
 return {schedule(){if(pending!==null)return;pending=request(()=>{pending=null;draw()});},
 cancel(){if(pending!==null){cancel(pending);pending=null;}}};
}
// Models are replaced on mount. Validate image strings once per immutable group.
export function createScreenshotIndex(model){
 const cache=new WeakMap();
 return {get(group){
  if(!cache.has(group))cache.set(group,(model.screenshots??[]).filter(s=>Number.isFinite(s.ts)&&s.ts>=group.begin&&s.ts<=group.end&&typeof s.src==='string'&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s.src)));
  return cache.get(group);
 }};
}
