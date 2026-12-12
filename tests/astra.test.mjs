import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {aggregate} from '../src/panel/aggregate.js';
import {previousTotals} from '../src/panel/comparison.js';

test('GPT-6.3 Astra pricing agrees across MCP, filtered panel and mixed models',async()=>{
  const bundle=await build({entryPoints:['src/usage.ts'],bundle:true,platform:'node',format:'esm',write:false});
  const {rates,summarize}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const model='gpt-6.3-astra',start=Date.UTC(2026,11,12),end=start+3600000;
  const events=[[start,'a',model,6000,2000,3000,4000,500],
                [start,'b','gpt-6.2-sol',1000,0,0,0,0]];
  const usage={threads:{a:'A',b:'B'},rates,events};
  const filtered=aggregate(usage,'custom',start,end,'',model);
  assert.deepEqual(filtered.breakdown,[.008,.0008,.03,.16]);
  assert.equal(filtered.unknown,0);
  assert.deepEqual(previousTotals(usage,[start,end],'',model),{tokens:10000,cost:.1988,missing:0});
  const mixed=summarize(events);
  assert.equal(mixed.tokens,11000);
  assert.equal(mixed.unpricedTokens,0);
  assert.equal(mixed.knownCostUSD,.2008);
  assert.equal(aggregate(usage,'custom',start,end,'','').buckets[0].cost,mixed.knownCostUSD);
});
