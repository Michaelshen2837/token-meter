import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregate} from '../src/panel/aggregate.js';
import {previousPeriod,previousTotals} from '../src/panel/comparison.js';
const stamp=(y,m,d,h=0)=>+new Date(y,m-1,d,h);

test('month comparison clamps short months, including leap February',()=>{
  for(const [year,length] of [[2024,29],[2026,28]]){
    const start=stamp(year,3,1);
    assert.deepEqual(previousPeriod('month',start,stamp(year,3,31,17)),[stamp(year,2,1),start]);
    assert.deepEqual(previousPeriod('month',start,stamp(year,3,length,17)),[stamp(year,2,1),stamp(year,2,length,17)]);
  }
});
test('previous windows preserve local time and adjacent custom durations',()=>{
  const start=stamp(2026,1,1),end=stamp(2026,1,1,13);
  assert.deepEqual(previousPeriod('today',start,end),[stamp(2025,12,31),stamp(2025,12,31,13)]);
  for(const choice of ['custom','24','168','720','yesterday'])assert.deepEqual(previousPeriod(choice,start,end),[2*start-end,start]);
  assert.equal(previousPeriod('all',start,end),null);
});
test('bucket attribution, partial pricing, boundaries and filters agree',()=>{
  const start=stamp(2026,3,1),end=start+3600000;
  const usage={threads:{a:'同名',b:'同名'},rates:{M:[2,1,3,4]},events:[
    [start-1,'a','M',1,0,0,0,0],[start,'a','M',100,25,10,8,2],
    [start,'b','未知',2,1,0,1,0],[end,'a','M',999,0,0,0,0]
  ]};
  const r=aggregate(usage,'custom',start,end,'',''),b=r.buckets[0];
  assert.equal(b.groups.size,2);assert.equal(b.models.size,2);
  assert.equal(b.groups.get('a').n,108);assert.equal(b.groups.get('b').n,3);
  assert.equal(b.命中输入+b.未命中输入+b.输出,111);
  assert.deepEqual(r.breakdown,[130,25,30,32].map(n=>n/1e6));
  assert.ok(Math.abs(r.breakdown.reduce((a,b)=>a+b)-b.cost)<1e-12);
  assert.equal(b.missing,3);assert.equal(r.unknown,3);
  assert.deepEqual(previousTotals(usage,[start,end],'a','M'),{tokens:108,cost:217/1e6,missing:0});
  assert.equal(previousTotals(usage,[start,end],'b','').missing,3);
});
