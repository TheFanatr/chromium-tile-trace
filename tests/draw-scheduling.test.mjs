import {test,expect} from 'bun:test';
import {createFrameQueue,createScreenshotIndex} from '../scrubbers/lifetime/draw-scheduling.mjs';
test('cursor burst coalesces; explicit draw cancels old scheduled callback',()=>{
 let drawn=0,next=0;const callbacks=new Map();
 const q=createFrameQueue(()=>drawn++,f=>{callbacks.set(++next,f);return next},id=>callbacks.delete(id));
 for(let i=0;i<100;i++)q.schedule();
 expect(callbacks.size).toBe(1);expect(drawn).toBe(0);
 const [id,fn]=[...callbacks.entries()][0];callbacks.delete(id);fn();
 expect(drawn).toBe(1);
 q.schedule();q.cancel();expect(callbacks.size).toBe(0);expect(drawn).toBe(1);
 q.schedule();expect(callbacks.size).toBe(1);
});
test('validated screenshots retained per group, reset for replacement model',()=>{
 const g={begin:1,end:10},g2={begin:11,end:20},shot={ts:5,src:'data:image/png;base64,AAAA'};
 const model={screenshots:[shot,{ts:15,src:'data:image/jpeg;base64,BBBB'},{ts:6,src:'https://example.invalid/'}]};
 const idx=createScreenshotIndex(model);
 expect(idx.get(g)).toEqual([shot]);expect(idx.get(g)).toBe(idx.get(g));
 expect(idx.get(g2).length).toBe(1);expect(createScreenshotIndex({screenshots:[]}).get(g)).toEqual([]);
});
