import {test,expect} from 'bun:test';
import {selectScreenshot} from '../scrubbers/lifetime/screenshot-clock.mjs';
const a={ts:1000},b={ts:9000};
test('sparse screenshots never switch at midpoints or show future images',()=>{
 expect(selectScreenshot([a,b],999).shot).toBe(null);
 expect(selectScreenshot([a,b],5001).shot).toBe(a);
 expect(selectScreenshot([a,b],8999).shot).toBe(a);
 expect(selectScreenshot([a,b],9000).shot).toBe(b);
 expect(selectScreenshot([a,b],19000).shot).toBe(b);
 expect(selectScreenshot([a,b],1000,b)).toEqual({kind:'explicit',shot:b});
});
test('duplicate latest observation is ambiguous unless explicitly selected',()=>{
 const c={ts:9000};expect(selectScreenshot([a,b,c],10000)).toEqual({kind:'ambiguous',shot:null});
 expect(selectScreenshot([a,b,c],10000,c).shot).toBe(c);
});
