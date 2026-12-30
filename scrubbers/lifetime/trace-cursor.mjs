// Chrome timestamps are microseconds, potentially fractional. The millisecond
// range is just a navigation control; explicit recorded events retain their
// original exact value until a person moves the slider.
export function cursorRange(group){return Math.max(0,Math.ceil((group.end-group.begin)/1000));}
export function eventCursor(group,ts){
 const exact=Math.max(group.begin,Math.min(group.end,ts));
 return {exact,range:Math.min(cursorRange(group),Math.max(0,Math.round((exact-group.begin)/1000)))};
}
export function cursorTime(group,range,exact=null){
 return eventCursor(group,Number.isFinite(exact)?exact:group.begin+Number(range)*1000).exact;
}
export function elapsedText(group,ts){
 const ms=(ts-group.begin)/1000;
 return ms.toFixed(6).replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1')+' ms';
}
