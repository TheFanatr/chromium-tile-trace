import {ownerCuts} from './owner-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {generated,row} from './generated.mjs';
test('exact same-cut owner matching; resource dedup, ambiguous owners unknown; old shape never invents owned geometry',()=>{
 const [a,b]=ownerCuts(generated);
 assert.deepEqual(a.bytes,{differentScale:2,currentOutside:3,currentVisible:0,unknown:19,releasedBusy:9,unused:4});
 assert.equal(a.charged,33);assert.equal(a.exact,true);assert.equal(a.dedup,1);assert.equal(a.ambiguousOwners,1);
 assert.equal(a.visibleRectIntersectionsWithoutProof,5);assert.equal(b.exact,true);
 assert.equal(b.ownerCoverage,'owner info absent or incomplete');assert.equal(b.bytes.unknown,4);assert.equal(b.bytes.releasedBusy,2);
 const [bad]=ownerCuts([...generated,row(1,1,'in-use',999)]);
 assert.equal(bad.exact,false);assert.equal(bad.ambiguousResources,1);assert.equal(bad.charged,31);
});


