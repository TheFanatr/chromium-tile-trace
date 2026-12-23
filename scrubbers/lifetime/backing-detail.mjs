// Read-only description of the selected backing at the current trace cursor.
const mib=n=>Number.isFinite(n)?(n/1048576).toFixed(2)+' MiB':'unknown';
export function describeBacking(g,id,t,left,right){
 if(id===null)return 'Select a backing row.';
 const identity='Backing '+id+' · producer '+g.pid+', pool '+g.pool;
 const lane=g.lanes.find(l=>l.id===id);
 if(!lane)return identity+'\nNo backing census recorded for this selection in the current pool.';
 const ms=n=>((n-g.begin)/1000).toFixed(1)+' ms';
 const observations=lane.segments.filter(s=>s.from<=t&&s.to>=t);
 const state=observations.length?observations.map(s=>s.state+' · '+mib(s.bytes)+' · resource '+s.resource+' · content '+s.content).join('\n'):'No verified observation spanning this cursor; not proof the backing was unallocated.';
 const events=lane.events.filter(e=>e.ts>=left&&e.ts<=right);
 return identity+' · cursor '+ms(t)+'\nFirst observed '+ms(lane.first)+' · last observed '+ms(lane.last)+'\n'+state+'\nLifecycle events in window: '+(events.length?events.map(e=>e.type+' at '+ms(e.ts)).join(', '):'none recorded');
}
