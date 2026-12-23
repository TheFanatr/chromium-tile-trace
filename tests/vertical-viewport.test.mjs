import {test,expect} from 'bun:test';
import {stableRows,observedAt,rowHeight,scaledScroll} from '../scrubbers/lifetime/vertical-viewport.mjs';
const g={lanes:[{id:1,segments:[{from:0,to:4}]},{id:2,segments:[{from:10,to:12}]},{id:3,segments:[{from:15,to:20}]}]};
test('time movement never compacts rows; dim signal remains accurate',()=>{
 expect(stableRows(g).map(x=>x.id)).toEqual([1,2,3]);
 expect(stableRows(g).map(l=>observedAt(l,2))).toEqual([true,false,false]);
 expect(stableRows(g).map(l=>observedAt(l,18))).toEqual([false,false,true]);
 expect(stableRows(g,'2').map(x=>x.id)).toEqual([2]);
});
test('vertical scale preserves top anchor even when viewport width differs',()=>{
 expect(rowHeight('44')).toBe(44);expect(rowHeight('invalid')).toBe(21);
 expect(scaledScroll(100,21,21,940)).toBe(100);
 const width=940,header=32*width/1000,top=header+(10.5*21*width/1000);
 expect(scaledScroll(top,21,32,width)).toBeCloseTo(header+10.5*32*width/1000,8);
 expect(scaledScroll(12,21,32,width)).toBe(12);
});
