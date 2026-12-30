// Match the visible-sample scale of the old finite-only Math.max reduction,
// without spreading up to 600,000 arguments at the admitted sample cap.
const memoryKeys=['charged','hard','soft'];
export function memoryPeak(samples){
 let peak=1;
 for(const sample of samples)
  for(const key of memoryKeys){
   const value=sample[key];
   if(Number.isFinite(value)&&value>peak)peak=value;
  }
 return peak;
}
