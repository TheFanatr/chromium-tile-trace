// Sparse observations are not continuous video. No nearest-future midpoint switches.
export function selectScreenshot(shots,t,explicit=null){
 if(explicit&&shots.includes(explicit))return {kind:'explicit',shot:explicit};
 if(!Number.isFinite(t))return {kind:'missing',shot:null};
 let latest=-Infinity,matching=[];
 for(const s of shots){if(!Number.isFinite(s.ts)||s.ts>t)continue;if(s.ts>latest){latest=s.ts;matching=[s];}else if(s.ts===latest)matching.push(s);}
 return matching.length===1?{kind:'observed',shot:matching[0]}:matching.length>1?{kind:'ambiguous',shot:null}:{kind:'missing',shot:null};
}
