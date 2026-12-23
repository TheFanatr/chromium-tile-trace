// Row membership is independent of playhead/window. Filtering is explicit.
export const stableRows=(group,filter='')=>group.lanes.filter(l=>String(l.id).includes(filter));
export const observedAt=(lane,t)=>lane.segments.some(s=>s.from<=t&&s.to>=t);
export function rowHeight(value){const n=Number(value);return [16,21,32,44].includes(n)?n:21;}
export function scaledScroll(top,oldHeight,newHeight,svgCssWidth){
 if(!Number.isFinite(top)||top<0)return 0;
 if(oldHeight===newHeight||!Number.isFinite(svgCssWidth)||svgCssWidth<=0)return top;
 const header=32*svgCssWidth/1000;
 return top<=header?top:header+(top-header)*newHeight/oldHeight;
}
