import assert from 'node:assert/strict';
import {test} from 'node:test';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {appendFileSync, mkdirSync, readFileSync, writeFileSync, cpSync, mkdtempSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {zstdCompressSync} from 'node:zlib';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

const time = '2026-12-29T10:15:00';
const count = (input, output = 0) => ({
  input_tokens: input,
  cached_input_tokens: 0,
  output_tokens: output,
  reasoning_output_tokens: 0,
});
const record = (last, all, stamp = time) => ({
  timestamp: stamp,
  type: 'event_msg',
  payload: {type: 'token_count', info: {last_token_usage: last, total_token_usage: all}},
});
const log = (id, model, events, meta = {}) =>
  [
    {type: 'session_meta', timestamp: time, payload: {id, ...meta}},
    {type: 'turn_context', payload: {model}},
    ...events,
  ]
    .map((x) => JSON.stringify(x))
    .join('\n') + '\n';
function fixture(home) {
  for (const folder of ['sessions', 'archived_sessions']) mkdirSync(join(home, folder));
  const file = (name, text) => writeFileSync(join(home, 'sessions', name + '.jsonl'), text);
  const archive = (name, text) =>
    writeFileSync(join(home, 'archived_sessions', name + '.jsonl.zst'), zstdCompressSync(text));
  const original = log('p', 'gpt-6.3-astra', [
    record(
      {...count(100, 20), cached_input_tokens: 30, cache_write_input_tokens: 10, reasoning_output_tokens: 5},
      {...count(10100, 220), cached_input_tokens: 30, cache_write_input_tokens: 10, reasoning_output_tokens: 5}
    ),
    record(
      count(999),
      {...count(10140, 225), cached_input_tokens: 40, cache_write_input_tokens: 10, reasoning_output_tokens: 6},
      '2026-12-29T10:17:00'
    ),
  ]);
  file('parent', original);
  archive('copy', original);
  const guard = (id, parent) =>
    log(id, 'codex-auto-review', [record(count(10, 1))], {
      thread_source: 'guardian_review',
      parent_thread_id: parent,
    });
  file('review1', guard('r1', 'p'));
  archive('review1', guard('r1', 'p'));
  file('review2', guard('r2', 'p'));
  file('grandchild', guard('r3', 'r2'));
  file('orphan', guard('orphan', 'missing'));
  file('self', guard('self', 'self'));
  file('cycleA', guard('a', 'b'));
  file('cycleB', guard('b', 'a'));
  file('conflict', guard('conflict', 'p'));
  archive('conflict', guard('conflict', 'r2'));
  file('other', log('q', 'unknown', [record(count(2, 1), undefined, '2026-12-29T10:16:00')]));
  writeFileSync(
    join(home, 'session_index.jsonl'),
    ['p', 'q'].map((id) => JSON.stringify({id, thread_name: '同名任务'})).join('\n')
  );
}

test('isolated stdio MCP verifies manifests, handshake, resources and usage without opening the user home', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'meter-stdio-'));
  t.after(() => rmSync(work, {recursive: true, force: true}));
  const root = process.env.METER_PLUGIN ? resolve(process.env.METER_PLUGIN) : join(work, 'plugin');
  if (!process.env.METER_PLUGIN) {
    cpSync('marketplace/plugins/token-meter', root, {recursive: true});
    execFileSync(process.execPath, ['build.mjs', root]);
  }
  const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const current = json('plugin.json'),
    compat = json('.codex-plugin/plugin.json');
  assert.equal(current.version, '2.1.14');
  assert.equal(current.version, compat.version);
  assert.deepEqual(current.extensions['com.openai'].interface, compat.interface);
  const home = join(work, 'home');
  mkdirSync(home);
  fixture(home);
  const limit = (used,minutes)=>({used_percent:used,window_minutes:minutes,resets_at:1799000000});
  const sample = (timestamp,limit_id,primary,secondary)=>JSON.stringify({
    timestamp,type:'event_msg',payload:{type:'token_count',info:null,rate_limits:{limit_id,primary,secondary}}
  });
  writeFileSync(join(home,'sessions','limits.jsonl'),[
    sample(time,'codex',limit(100,300),limit(77,10080)),
    sample('2026-12-29T09:00:00','codex',limit(15,300)),
    sample('2026-12-29T12:00:00','premium',limit(1,300)),
    sample('2026-12-29T13:00:00','codex',limit(120,300))
  ].join('\n')+'\n');
  const client = new Client({name: 'meter-integration', version: '1.0.0'});
  const transport = new StdioClientTransport({
    command: '/bin/sh',
    args: [join(root, 'launch.sh')],
    cwd: root,
    env: {CODEX_HOME: home, PATH: process.env.PATH, HOME: home, ...(process.env.TZ ? {TZ: process.env.TZ} : {})},
    stderr: 'pipe',
  });
  t.after(async () => client.close());
  await client.connect(transport);
  assert.equal(client.getServerVersion().version, current.version);
  const {tools} = await client.listTools();
  assert.equal(tools.length, 6);
  const open = tools.find((x) => x.name === 'open_meter');
  assert.deepEqual(
    open._meta['openai/ui'].entrypoints.map((e) => e.type),
    ['global', 'thread']
  );
  assert.deepEqual(tools.find((x) => x.name === 'read_usage')._meta.ui.visibility, ['app']);
  assert.ok(tools.every((x) => x.annotations.readOnlyHint));
  const resource = (await client.listResources()).resources[0];
  assert.equal(open._meta.ui.resourceUri, resource.uri);
  const page = (await client.readResource({uri: resource.uri})).contents[0];
  assert.equal(page.text, readFileSync(join(root, 'dashboard.html'), 'utf8'));
  assert.ok(page.text.includes('content="' + resource._meta['token-meter/build'] + '"'));
  assert.ok(page.text.includes('name="panel-version" content="' + current.version + '"'));
  assert.deepEqual(page._meta['openai/ui'].availableDisplayModes, ['inline', 'fullscreen']);
  const call = (name, args = {}) => client.callTool({name, arguments: args});
  assert.match((await call('open_meter')).content[0].text, /已就绪/);
  const {usage, revision} = (await call('read_usage'))._meta;
  assert.deepEqual(usage.limits[300],{stamp:Date.parse(time),used:100,reset:1799000000000});
  assert.equal(usage.limits[10080].used,77);
  assert.equal((await call('read_usage', {revision}))._meta.usage, undefined);
  const reviews = usage.events.filter((e) => e[1] === 'p' && e[2] === 'codex-auto-review');
  assert.equal(reviews.length, 3);
  assert.ok(reviews.every((e) => e[0] === Date.parse(time)));
  assert.equal(usage.events.length, 11);
  for (const id of ['orphan', 'self', 'a', 'b', 'conflict']) assert.ok(usage.events.some((e) => e[1] === id));
  assert.deepEqual(
    usage.events.filter((e) => e[2] === 'gpt-6.3-astra').map((e) => e.slice(3)),
    [
      [100, 30, 10, 20, 5],
      [40, 10, 0, 5, 1],
    ]
  );
  const ask = async (name, args) => JSON.parse((await call(name, args)).content[0].text);
  const daily = await ask('get_daily_usage', {date: '2026-12-29'});
  assert.equal(daily.tokens, 256);
  assert.equal(daily.input, 222);
  assert.equal(daily.output, 34);
  assert.equal(daily.unpricedTokens, 3);
  assert.equal(daily.reasoning, 6);
  assert.equal(daily.cached, 40);
  assert.ok(
    Math.abs(daily.knownCostUSD - (90 * 8 + 40 * 0.4 + 10 * 10 + 25 * 40 + 8 * (10 * 0.2 + 1.2)) / 1e6) < 1e-12
  );
  const sessions = await ask('get_session_usage', {session: '同名'});
  assert.deepEqual(
    sessions.map((s) => s.tokens),
    [198, 3]
  );
  const models = await ask('get_model_usage', {start: time, end: '2026-12-29T10:16:00'});
  assert.deepEqual(
    models.map((s) => s.tokens),
    [120, 88]
  );
  assert.equal((await ask('get_cache_rate')).cacheHitPercent, (100 * 40) / 222);
  assert.equal((await ask('get_daily_usage', {date: '2026-12-25'})).cacheHitPercent, null);
  assert.deepEqual(await ask('get_session_usage', {session: '无此关键词'}), []);
  await assert.rejects(call('get_daily_usage', {date: '2026-02-29'}), /日期无效/);
  await assert.rejects(call('get_cache_rate', {start: time, end: time}), /时间范围无效/);
  await t.test('immediate panel refresh includes completed lines and skips unfinished writes', async () => {
    const path = join(home, 'sessions', 'other.jsonl');
    const line = JSON.stringify(record(count(6, 2), undefined, '2026-12-29T10:18:00'));
    appendFileSync(path, line.slice(0, 24));
    assert.equal((await call('read_usage', {revision}))._meta.usage, undefined);
    appendFileSync(path, line.slice(24) + '\n');
    const update = (await call('read_usage', {revision}))._meta;
    assert.notEqual(update.revision, revision);
    assert.equal(update.usage.events.length, 12);
    assert.equal(update.usage.skipped, 0);
    assert.equal((await ask('get_cache_rate')).tokens, 264);
    assert.equal((await call('read_usage', {revision: update.revision}))._meta.usage, undefined);
  });
});
