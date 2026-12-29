import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {threadLabels,coverageMessage,unpriced} from '../src/panel/presentation.js';
import {trendPoints} from '../src/panel/timeline.js';

test('only unknown spend is a gap, known zero and partial sums remain numeric',()=>{
 const buckets=[{cost:0,missing:10},{cost:0,missing:0},{cost:2,missing:0}].map(b=>({...b,命中输入:0,未命中输入:10,输出:0}));
 const points=trendPoints({edges:[0,1,2,3]},buckets,3,'cost');
 assert.deepEqual(points.map(p=>p.value),[0,null,0,2]);
 assert.equal(points.at(-1).missing,10);
 assert.equal(unpriced(10,10),true);
 assert.equal(unpriced(10,0),false);
 assert.equal(unpriced(30,10),false);
});
test('duplicate names use activity time with stable tie breaking',()=>{
 const threads={a:'讨论',b:'讨论',c:'讨论',d:'独立'};
 const labels=threadLabels(threads,{a:100,b:100,c:600000});
 assert.equal(labels.d,'独立');
 assert.equal(new Set(Object.values(labels)).size,4);
 assert.equal(threads.a,'讨论');
 assert.deepEqual(threadLabels({b:'讨论',a:'讨论',c:'讨论',d:'独立'},{a:100,b:100,c:600000}),labels);
});
test('coverage warning distinguishes permissions and parse failures',()=>{
 assert.equal(coverageMessage({}),'');
 assert.match(coverageMessage({unreadable:2,denied:true}),/2 个日志文件.*权限/);
 assert.doesNotMatch(coverageMessage({skipped:1}),/权限/);
});
test('damaged compressed logs fail closed, partial reads carry counts',async t=>{
 const home=mkdtempSync(join(tmpdir(),'meter-test-'));
 t.after(()=>rmSync(home,{recursive:true,force:true}));
 const dir=join(home,'sessions');mkdirSync(dir);
 const bundle=await build({entryPoints:['src/usage.ts'],bundle:true,platform:'node',format:'esm',write:false,define:{'process.env.CODEX_HOME':JSON.stringify(home)}});
 const {snapshot}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
 writeFileSync(join(dir,'broken.jsonl.zst'),'bad');
 assert.throws(snapshot,/无法读取日志/);
 writeFileSync(join(dir,'ok.jsonl'),'bad\n'+JSON.stringify({type:'session_meta',payload:{id:'a'}})+'\n'+JSON.stringify({type:'event_msg',timestamp:new Date().toISOString(),payload:{type:'token_count',info:{last_token_usage:{input_tokens:1}}}})+'\n');
 const {usage}=snapshot();
 assert.equal(usage.events.length,1);
 assert.equal(usage.unreadable,1);
 assert.equal(usage.skipped,1);
});

import {money,percentage,costTicks} from '../src/panel/presentation.js';
import {timeRange,wholeDay} from '../src/panel/ranges.js';

test('USD displays cents without losing the distinction between zero and sub-cent fees',()=>{
 assert.equal(money(0),'$0.00');
 assert.equal(money(2.5),'$2.50');
 assert.equal(money(.125),'$0.13');
 assert.equal(money(0.0000001),'<$0.01');
 assert.equal(money(-.001),'−<$0.01');
 for(const max of [0,.0001,.011,.25,15.684]){
  const ticks=costTicks(max);
  assert.ok(ticks.at(-1)>=max);
  assert.equal(new Set(ticks.map(money)).size,ticks.length);
 }
 assert.equal(percentage(15.89),'15.9%');
 assert.equal(percentage(20),'20.0%');
});
test('local date selection includes the last minute and excludes the next day',()=>{
 for(const day of ['2024-02-29','2026-12-31','2026-03-08','2026-11-01']){
  const [from,to]=wholeDay(day+'T16:25');
  assert.deepEqual([from,to],[day+'T00:00',day+'T23:59']);
  const [start,end]=timeRange('custom',Date.now(),{from,to});
  const tomorrow=new Date(start);
  tomorrow.setDate(tomorrow.getDate()+1);
  assert.equal(end,+tomorrow);
 }
});

import {compactRange} from '../src/panel/timeline.js';
test('compact period labels distinguish full days, midnight and year boundaries',()=>{
 const range=(a,b)=>compactRange(Date.parse(a),Date.parse(b));
 assert.equal(range('2026-12-29T00:00','2026-12-29T11:29:35'),'12/29 00:00 – 11:29');
 assert.equal(range('2026-12-29T00:00','2026-12-30T00:00'),'12/29 全天');
 assert.equal(range('2026-12-29T23:00','2026-12-30T00:00'),'12/29 23:00 – 24:00');
 assert.equal(range('2026-12-31T00:00','2027-01-02T00:00'),'2026/12/31 – 2027/1/1');
});
