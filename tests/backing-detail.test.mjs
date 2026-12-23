import {test,expect} from 'bun:test';
import {describeBacking} from '../scrubbers/lifetime/backing-detail.mjs';
const g={pid:10,pool:-7,begin:0,lanes:[{id:1,first:10,last:80,segments:[{from:10,to:20,state:'in-use',bytes:1048576,resource:5,content:6},{from:50,to:80,state:'busy',bytes:1048576,resource:5,content:6}],events:[{type:'Release',ts:45}]}]};
test('same identity reflects cursor changes and gaps',()=>{
 expect(describeBacking(g,1,15,0,100)).toContain('in-use');
 expect(describeBacking(g,1,65,0,100)).toContain('busy');
 expect(describeBacking(g,1,30,0,100)).toContain('not proof the backing was unallocated');
 expect(describeBacking(g,1,30,0,20)).toContain('none recorded');
 expect(describeBacking(g,1,30,0,100)).toContain('Release');
});
test('selection resets and other pool does not reuse stale row',()=>{
 expect(describeBacking(g,null,15,0,100)).toBe('Select a backing row.');
 expect(describeBacking({...g,pool:8,lanes:[]},1,15,0,100)).toContain('pool 8\nNo backing census recorded');
});
