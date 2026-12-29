import test from 'node:test';
import assert from 'node:assert/strict';
import {recordsFor,summarizePeriod,hourlyPositions} from '../src/panel/period-analysis.js';
import {aggregate} from '../src/panel/aggregate.js';

const start=+new Date(2024,1,29,23,30),hour=3600000;
const data={threads:{x:'同名',y:'同名'},rates:{M:[2,1,3,4],review:[0,0,0,0]},events:[
 [start-hour,'y','prior',12,1,0,1,0],[start,'x','M',20,5,0,4,2],
 [start+hour/2,'x','review',40,0,0,0,0],[start+hour,'x','unknown',60,0,0,2,1],
 [start+hour,'y','M',15,2,0,0,0],[start+2*hour,'x','M',99,1,0,1,0]
]};
test('diagnostic ranks actual scoped records and sorts unknown after priced zero',()=>{
 const args=[data.events,data.rates,'x',start,start+2*hour];
 assert.deepEqual(recordsFor(...args,'cost').map(x=>x.event[2]),['M','review','unknown']);
 assert.deepEqual(recordsFor(...args,'n').map(x=>x.tokens),[62,40,24]);
 assert.equal(recordsFor(...args,'recent')[0].event[0],start+hour);
 assert.equal(recordsFor(data.events,data.rates,'x',start,start+hour/2,'n').length,1);
});
test('aligned hours and local days reconcile with summaries, models and remaining partial bins',()=>{
 const range=[start,start+1.5*hour];
 for(const hourly of [true,false]){
  const p=summarizePeriod(data,range,'x','',hourly);
  const agg=aggregate(data,'custom',...range,'x','');
  assert.equal(p.buckets.length,2);
  assert.equal(p.buckets[1].start,start+(hourly?hour:hour/2));
  assert.equal(p.buckets[1].end,range[1]);
  assert.equal(p.buckets.reduce((s,b)=>s+b.n,0),agg.input+agg.output);
  assert.equal(p.summary.n,126);assert.equal(p.summary.hit,5);assert.equal(p.summary.unknown,62);
  assert.equal(p.summary.cost,agg.cost);
  const prev=summarizePeriod(data,[start-hour,start],'','',hourly);
  const names=new Set([...p.models.keys(),...prev.models.keys()]);
  for(const key of ['n','cost']){
    let delta=0;
    for(const name of names)delta+=(p.models.get(name)?.[key]??0)-(prev.models.get(name)?.[key]??0);
    assert.equal(delta,p.summary[key]-prev.summary[key]);
  }
  assert.equal(prev.summary.unknown,13);
 }
});

test('today and previous day include only events before each clock cutoff',async()=>{
 const {previousPeriod}=await import('../src/panel/comparison.js');
 const day=+new Date(2026,11,2);
 for(const minutes of [15,840,875]){
  const end=day+minutes*60000;
  const ranges=[[day,end],previousPeriod('today',day,end)];
  const events=ranges.flatMap(([a,b])=>[a,b-1,b].map(t=>[t,'a','M',10,0,0,1,0])).sort((a,b)=>a[0]-b[0]);
  for(const range of ranges){
   const p=summarizePeriod({...data,events},range,'','',true);
   assert.equal(p.buckets.length,Math.ceil(minutes/60));
   assert.equal(p.buckets.at(-1).end,range[1]);
   assert.equal(p.summary.n,22);
   assert.equal(p.buckets.reduce((sum,b)=>sum+b.n,0),p.summary.n);
   assert.equal(p.buckets.reduce((sum,b)=>sum+b.cost,0),p.summary.cost);
  }
 }
});

test('full yesterday includes late usage beyond the same-time summary across month end',async()=>{
 const {timeRange}=await import('../src/panel/ranges.js');
 const start=+new Date(2024,2,1), end=start+14.5*hour;
 const [a,b]=timeRange('yesterday',end);
 const events=[a+hour,b-hour,start+hour,end].map((t,i)=>[t,'x','M',10*(i+1),0,0,0,0]);
 for(const [range,expected] of [[[a,b],30],[[a,a+14.5*hour],10],[[start,end],30],[[start,start],0]]){
   const p=summarizePeriod({...data,events},range,'','',true);
   assert.equal(p.summary.n,expected);assert.equal(p.buckets.reduce((sum,x)=>sum+x.n,0),expected);
 }
 const empty=summarizePeriod({...data,events:[]},[a,b],'','',true);
 assert.equal(empty.buckets.length,24);assert.equal(empty.buckets.at(-1).end,start);
 assert.ok(empty.buckets.every(b=>b.n===0&&b.cost===0));
});

test('midnight comparison anchors real hourly values at 00:00 and preserves cutoffs',()=>{
 const midnight=+new Date(2026,11,29);
 const usage={rates:{M:[1,0,0,0]},events:[[midnight,'x','M',123,0,0,0,0],[midnight+hour,'x','M',456,0,0,0,0]]};
 for(const [stop,expected] of [[0,[]],[.25,[0,.25]],[1,[0,1]],[1.5,[0,1,1.5]]]){
  const period=summarizePeriod(usage,[midnight,midnight+stop*hour],'','',true);
  const points=hourlyPositions(period,false);
  assert.deepEqual(points.map(p=>p.hour),expected);
  if(stop)assert.equal(points[0].bucket.n,123);
  if(stop>1)assert.equal(points[1].bucket.n,456);
 }
 const day=summarizePeriod(usage,[midnight,midnight+24*hour],'','',true);
 const line=hourlyPositions(day,true);
 assert.deepEqual(line.map(p=>p.hour),Array.from({length:25},(_,i)=>i));
 assert.equal(line.at(-1).bucket,day.buckets[23]);
 assert.equal(day.buckets.length,24);
 assert.equal(day.summary.n,579);
});
