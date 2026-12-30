import {test,expect} from 'bun:test';
import {eventCursor,cursorRange,cursorTime,elapsedText} from '../scrubbers/lifetime/trace-cursor.mjs';
import {selectScreenshot} from '../scrubbers/lifetime/screenshot-clock.mjs';
test('fractional recorded event uses exact timestamp rather than range quantization',()=>{
 const g={begin:100.25,end:2100.75},ts=1550.625,c=eventCursor(g,ts);
 expect(cursorRange(g)).toBe(3);expect(c.range).toBe(1);
 expect(cursorTime(g,c.range,c.exact)).toBe(ts);
 expect(cursorTime(g,c.range)).toBe(1100.25);
 expect(elapsedText(g,ts)).toBe('1.450375 ms');
 const shots=[{ts:1550.5},{ts:ts},{ts:1550.7}];
 expect(selectScreenshot(shots,cursorTime(g,c.range,c.exact)).shot).toBe(shots[1]);
});
test('explicit boundaries stay exact and manual range remains bounded',()=>{
 const g={begin:9.5,end:9.75};
 expect(cursorRange(g)).toBe(1);expect(cursorTime(g,1)).toBe(9.75);
 expect(cursorTime(g,0)).toBe(9.5);expect(eventCursor(g,100).exact).toBe(9.75);
 expect(eventCursor(g,-1).exact).toBe(9.5);
 expect(elapsedText(g,9.5)).toBe('0 ms');
 expect(cursorRange({begin:7,end:7})).toBe(0);
});
