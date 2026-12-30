// Exercise the built HTML through its real MCP resource and stdio transport.
// Only the desktop display boundary is simulated. All log writes go to a new test home.
import assert from 'node:assert/strict';
import {appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {launch, preview} from './host.mjs';
import {now} from './fixtures.mjs';

const root = resolve(process.argv[2]);
const out = resolve(process.argv[3]);
mkdirSync(out, {recursive: true});
const home = mkdtempSync(join(tmpdir(), 'token-analytics-bridge-'));
const client = new Client({name: 'token-analytics-panel-tests', version: '1.0.0'});
let browser;
try {
  for (const folder of ['sessions', 'archived_sessions']) mkdirSync(join(home, folder));
  const path = join(home, 'sessions', 'synthetic.jsonl');
  const write = (row) => appendFileSync(path, JSON.stringify(row) + '\n');
  write({type: 'session_meta', timestamp: new Date(now - 120000).toISOString(), payload: {id: 'fixture'}});
  write({type: 'turn_context', payload: {model: 'gpt-6.3-astra'}});
  function addUsage(n) {
    const count = (k) => ({
      input_tokens: 200 * k,
      output_tokens: 50 * k,
      cached_input_tokens: 150 * k,
      reasoning_output_tokens: 20 * k,
    });
    write({
      timestamp: new Date(now - 90000 + n * 10000).toISOString(),
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {last_token_usage: count(1), total_token_usage: count(n)},
      },
    });
  }
  addUsage(1);
  await client.connect(
    new StdioClientTransport({
      command: '/bin/sh',
      args: [join(root, 'launch.sh')],
      cwd: root,
      env: {CODEX_HOME: home, HOME: home, PATH: process.env.PATH},
      stderr: 'pipe',
    })
  );
  const version = client.getServerVersion().version;
  const tool = (await client.listTools()).tools.find((t) => t.name === 'open_meter');
  assert.ok(!(await client.callTool({name: tool.name, arguments: {}})).isError);
  const resource = (await client.readResource({uri: tool._meta.ui.resourceUri})).contents[0];
  const reads = [];
  const mcp = {
    html: resource.text,
    read: async (params) => {
      assert.equal(params.name, 'read_usage');
      const result = await client.callTool({name: 'read_usage', arguments: {revision: params.arguments.revision}});
      reads.push(result._meta.usage ? 'new' : 'unchanged');
      return result;
    },
  };
  browser = await launch();
  const {page, panel, errors, ready} = await preview(browser, {dir: root, mcp, data: null});
  const get = (q) => panel.locator(q);
  await get('#total').waitFor({timeout: 5000});
  assert.equal(await get('#total').innerText(), '250');
  assert.equal(await get('#hit').innerText(), '75.0%');
  assert.ok((await get('footer').innerText()).includes(version));
  await get('#mode-line').click();
  await get('#refresh').click();
  await ready();
  assert.equal(await get('#total').innerText(), '250');
  addUsage(2);
  await get('#refresh').click();
  await ready();
  assert.equal(await get('#total').innerText(), '500');
  assert.equal(await get('#mode-line').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(reads, ['new', 'unchanged', 'new']);
  const totals = JSON.parse(
    (await client.callTool({name: 'get_daily_usage', arguments: {date: '2026-12-29'}})).content[0].text
  );
  assert.equal(totals.tokens, 500);
  assert.equal(totals.reasoning, 40);
  await get('#full').click();
  await get('#full').waitFor({state: 'hidden'});
  await page.setViewportSize({width: 1440, height: 900});
  await get('.split-toggle').click();
  await get('.plot svg').nth(1).waitFor({timeout: 3000});
  assert.equal(await get('.plot svg').count(), 2);
  assert.deepEqual(errors, []);
  const result = {version, reads, totals: [250, 250, 500], charts: 2, host: 'test iframe + real stdio MCP'};
  console.log(result);
  writeFileSync(join(out, 'integration.json'), JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await client.close();
  rmSync(home, {recursive: true, force: true});
}
