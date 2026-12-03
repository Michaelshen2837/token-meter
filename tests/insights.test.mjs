import {timeRange} from '../src/panel/ranges.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregate} from '../src/panel/aggregate.js';
import {axisTicks,trendPoints} from '../src/panel/timeline.js';
import {historyIndex,heatBuckets,contributors} from '../src/panel/insights.js';

const start=+new Date(2026,11,31), now=+new Date(2027,0,2,12);
const usage={rates:{M:[3,1,4,6],'codex-auto-review':[0,0,0,0]},created:{a:start-3*86400000},events:[
 [start,'a','M',100,60,0,8,2],[now-100,'a','codex-auto-review',9,4,0,1,0],
 [now-20,'b','U',10,6,0,3,0]
]};
test('all-time origins follow creation of matching chats and use the first event as fallback',()=>{
 const h=historyIndex(usage);
 assert.equal(h.origin('','M'),usage.created.a);assert.equal(h.origin('a','M'),usage.created.a);
 assert.equal(h.origin('b','U'),now-20);assert.equal(h.origin('a','U'),null);
 assert.deepEqual([...h.latest].sort((a,b)=>b[1]-a[1]).map(([m])=>m),['U','codex-auto-review','M']);
});
test('local days, savings and cumulative endpoints reconcile with filtered totals',()=>{
 const r=aggregate(usage,'all',start,now,'','');
 assert.equal(r.savings,120/1e6);assert.equal(r.unknown,13);
 const days=heatBuckets(usage.events,...timeRange('weeks',now),false,'','');assert.equal(days.length,56);assert.equal(days.at(-1).tokens,23);
 assert.equal(days.reduce((n,d)=>n+d.tokens,0),r.input+r.output);
 assert.equal(heatBuckets(usage.events,...timeRange('weeks',now),false,'b','U').at(-1).tokens,13);
 for(const [metric,expected] of [['n',131],['cost',r.cost]])assert.equal(trendPoints(r.timeline,r.buckets,now,metric).at(-1).value,expected);
 const ticks=axisTicks(r.timeline,250);assert.match(ticks[0].label,/2026/);assert.match(ticks.at(-1).label,/2027/);
 const current=aggregate(usage,'month',+new Date(2027,0,1),now,'','');
 assert.equal(current.timeline.end,+new Date(2027,1,1));assert.equal(trendPoints(current.timeline,current.buckets,now,'n').at(-1).time,now);
});
test('rank signed changes by ID, with prior-only chats and remaining contributions',()=>{
 const current=new Map([['a',{cost:10}],['b',{cost:9}],['c',{cost:8}],['d',{cost:7}]]);
 const previous=new Map([['a',2],['e',6],['f',7],['g',8],['h',9]]);
 const {up,down,rest}=contributors(current,previous);
 assert.equal(up.length,3);assert.equal(down.length,3);assert.equal(down[0].key,'h');assert.equal(rest,1);
 assert.equal([...up,...down].reduce((sum,x)=>sum+x.delta,rest),34-32);
});

test('leap February and previous month both use complete calendar boundaries',async()=>{
 const {previousPeriod}=await import('../src/panel/comparison.js');
 const range=timeRange('lastMonth',+new Date(2024,2,12));
 assert.deepEqual(range,[+new Date(2024,1,1),+new Date(2024,2,1)]);
 assert.deepEqual(previousPeriod('lastMonth',...range),[+new Date(2024,0,1),range[0]]);
 assert.equal(heatBuckets([],...range,false,'','').length,29);
});
test('partial hourly buckets reconcile across midnight and exclude the end minute boundary',()=>{
 const [a,b]=timeRange('custom',now,{from:'2024-02-29T23:47',to:'2024-03-01T00:11'});
 const events=[a-1,a,a+13*60000,b-1,b].map(t=>[t,'a','M',3,0,0,2,0]);
 const buckets=heatBuckets(events,a,b,true,'a','M');
 assert.deepEqual(buckets.map(x=>x.tokens),[5,10]);
 assert.equal(buckets[0].start,a);assert.equal(buckets[1].end,b);
 const r=aggregate({...usage,events},'custom',a,b,'a','M');
 assert.equal(r.input+r.output,15);
});
