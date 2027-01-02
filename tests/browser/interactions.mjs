import {launch, preview} from './host.mjs';
import {now, known, expected, sample} from './fixtures.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const browser = await launch();
let failures = 0,
  passed = 0;
async function test(name, width, theme, options, run) {
  const {page, panel: p, ready, shot, errors} = await preview(browser, {dir, width, theme, ...options});
  page.setDefaultTimeout(3000);
  const el = (q) => p.locator(q),
    click = (q) => el(q).first().click(),
    read = (q) => el(q).first().innerText(),
    press = (key) => page.keyboard.press(key);
  const active = () =>
    p.evaluate(() => document.activeElement.id || document.activeElement.getAttribute('aria-controls'));
  async function capture(key, selector) {
    const file = out + '/' + name + '-' + key + '.png';
    if (selector) return el(selector).first().screenshot({path: file});
    return shot(file, false);
  }
  const pick = async (id, text) => {
    await click('#' + id + 'Label');
    await p
      .locator('#' + id + 'List')
      .getByRole('button', {name: text, exact: true})
      .click();
  };
  const menu = async (id, text) => {
    await click('[aria-controls="' + id + '-menu"]');
    await p
      .locator('#' + id + '-menu')
      .getByRole('menuitemradio', {name: text, exact: true})
      .click();
  };
  try {
    await run({page, p, ready, el, click, read, press, active, capture, pick, menu});
    assert.deepEqual(errors, []);
    console.log('PASS', name);
    passed++;
  } catch (e) {
    console.log(
      'FAIL',
      name,
      e.message,
      e.stack
        .split('\n')
        .filter((l) => l.includes('.mjs:'))
        .slice(-3),
      errors,
    );
    await capture('failed').catch(() => {});
    failures++;
  } finally {
    await page.close();
  }
}
async function overview({page, p, el, click, read, press, active, capture, pick, menu}) {
  assert.equal(await read('#total'), '1.1M');
  assert.equal(await read('#cost'), '$5.94');
  assert.equal(await read('#hit'), expected.hit);
  assert.ok((await read('#tokenDelta')).includes(expected.delta));
  assert.equal(await el('#chatRanking li b').first().innerText(), '900K');
  assert.equal(await el('#chatRanking li .share').first().innerText(), expected.share);
  assert.equal(await el('#modelRanking li .share').first().innerText(), expected.share);
  assert.equal(await el('#rows tr').count(), 3);
  assert.equal(
    await el('#rows .chat-name')
      .allInnerTexts()
      .then((list) => new Set(list).size),
    3,
  );
  const bars = await el('#bars .column').evaluateAll((cols) => cols.map((c) => Number(c.dataset.tokens)));
  assert.equal(
    bars.reduce((s, n) => s + n),
    expected.tokens,
  );
  assert.equal(bars.indexOf(Math.max(...bars)), expected.peakHour);
  assert.equal(Math.max(...bars), expected.peak);
  const heat = await el('#heatDays button').evaluateAll((b) =>
    b.map((el) => Number(el.ariaLabel.split('\n')[1].split(' ')[0].replaceAll(',', ''))),
  );
  assert.equal(
    heat.reduce((s, v) => s + v),
    expected.tokens,
  );
  const height = await el('.total-card').evaluate((e) => e.offsetHeight);
  await click('.cost-card>details>summary');
  await click('#drivers summary');
  assert.equal(await el('.total-card').evaluate((e) => e.offsetHeight), height);
  await capture('details', '.cards');
  await click('.cost-card>details>summary');
  assert.equal(await el('.filters #compareToggle').count(), 0);
  assert.equal(await el('.trend-header #compareToggle').count(), 1);
  const rankings = await read('.breakdowns');
  await click('#compareToggle');
  await el('.current').waitFor();
  assert.equal(await read('.breakdowns'), rankings);
  assert.equal(await el('#chatSort option[value=delta]').count(), 0);
  assert.doesNotMatch(await read('.plot-meta'), /采样|按小时查看/);
  const samples = async (selector) => (await el(selector).first().getAttribute('d')).split('C').length - 1;
  assert.equal(await samples('.current path'), 75);
  assert.equal(await samples('.previous path'), 96);
  assert.equal(await samples('.total-card .spark path'), 74);
  await el('#bars').focus();
  await press('Home');
  for (let i = 0; i < 8; i++) await press('ArrowRight');
  assert.match(await read('.bucket-tip'), /08:00 – 09:00/);
  assert.match(await read('.bucket-tip'), /750,000 Token/);
  await press('Escape');
  assert.equal(+(await el('.current').getAttribute('data-end')), now);
  assert.equal(+(await el('.previous').getAttribute('data-end')), +new Date(2026, 11, 29));
  assert.match(await read('.period-pair'), /800,000 Token/);
  assert.match(await read('.period-parts'), /输入\s*1,000,000\s*输出\s*100,000/);
  assert.match(await read('.period-delta'), /输入\s*\+250K\s*输出\s*\+50K/);
  await click('.model-delta summary');
  await capture('comparison', '.trends');
  await menu('compareMetric', '费用 USD');
  assert.match(await read('.comparison-table'), /待定价/);
  await menu('compareMetric', '跟随趋势');
  await click('#mode-line');
  await el('#line .current').waitFor();
  assert.equal(await samples('#line .current path'), 75);
  await el('#line').focus();
  await press('Home');
  assert.match(await read('.bucket-tip'), /截至 12\/29 01:00/);
  await press('Escape');
  await menu('metric', '费用 USD');
  assert.match(await read('.comparison-table'), /待定价/);
  await el('#line').focus();
  await press('End');
  assert.match(await read('.bucket-tip'), /昨天|昨日/);
  assert.match(await read('.bucket-tip'), /截至 12\/28 24:00/);
  await press('Escape');
  await pick('range', '近 7 天');
  await pick('model', 'free');
  await click('#compareToggle');
  assert.equal(await read('#rangeValue'), '今天');
  assert.equal(await read('#modelValue'), '全部模型');
  assert.equal(await el('#metric').inputValue(), 'n');
  assert.equal(await el('#mode-bars').getAttribute('aria-pressed'), 'true');
  await click('#mode-bars');
  await menu('metric', 'Token');
  await click('#chatLabel');
  assert.equal(await active(), 'chatFind');
  await el('#chatFind').fill('复习');
  assert.equal(await el('#chatList button').count(), 2);
  await press('ArrowDown');
  await capture('picker');
  await press('Escape');
  assert.equal(await active(), 'chatLabel');
  await pick('model', 'unknown');
  assert.equal(await read('#cost'), '待定价');
  await menu('metric', '费用 USD');
  assert.match(await read('.chart-empty'), /待定价/);
  await pick('model', 'free');
  assert.equal(await read('#cost'), '$0.00');
  await pick('model', '全部模型');
  await click('#csv');
  await click('#csvFallback summary');
  const csv = await el('#csvText').inputValue();
  assert.equal(csv.split('\r\n').length === 1 ? csv.split('\n').length : csv.split('\r\n').length, 5);
  assert.match(csv, /时间 UTC/);
  await pick('range', '昨天');
  assert.equal(await el('#csvFallback').count(), 0);
  assert.equal(await read('#total'), '1.7M');
  assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 1);
}
async function navigation({page, p, el, click, read, press, active, capture, pick, menu}) {
  await click('#rangeLabel');
  await press('ArrowUp');
  await capture('ranges');
  await press('Enter');
  assert.equal(await read('#rangeValue'), '自定义');
  await click('.filter-extra .pill');
  await el('.calendar-grid [aria-label="2026-12-20"]').click();
  await el('.calendar-grid [aria-label="2026-12-25"]').hover();
  await capture('calendar');
  await click('.calendar-grid [aria-label="2026-12-25"]');
  await click('.calendar .primary');
  assert.equal(await el('#from').inputValue(), '2026-12-20T00:00');
  assert.equal(await el('#to').inputValue(), '2026-12-25T23:59');
  await el('#to').fill('2026-12-18T00:00');
  await el('#error').waitFor();
  assert.equal(await el('#total').count(), 0);
  assert.equal(await el('#csv').count(), 0);
  await capture('invalid');
  await el('#from').fill('2026-12-14T08:56');
  assert.equal(await el('#from').inputValue(), '2026-12-14T00:00');
  assert.equal(await el('#to').inputValue(), '2026-12-14T23:59');
  await pick('range', '今天');
  await click('[aria-controls="metric-menu"]');
  await press('End');
  await press('Escape');
  assert.equal(await active(), 'metric-menu');
  await menu('metric', '费用 USD');
  await capture('cost', '.trends');
  await menu('metric', 'Token');
  await el('#bars').focus();
  await press('Home');
  for (let i = 0; i < 14; i++) await press('ArrowRight');
  await el('#bucketDetail').waitFor();
  assert.match(await read('#bucketTime'), /14:00/);
  await capture('bucket', '.trends');
  await el('#search').fill('物理');
  await click('#showBucket');
  assert.equal(await el('#search').inputValue(), '');
  assert.match(await read('#tableScope'), /14:00/);
  assert.equal(await el('#rank').inputValue(), 'n');
  await click('#allBuckets');
  assert.equal(await el('#search').inputValue(), '物理');
  assert.equal(await el('#rank').inputValue(), 'recent');
  await el('#search').fill('不存在');
  await click('#empty button');
  await click('.diagnose-toggle[data-key=design]');
  assert.equal(await el('.diagnostic details').count(), 5);
  await menu('recordOrder', 'Token 最多');
  await click('.diagnostic summary');
  await capture('records', '.diagnostic');
  await el('.diagnostic').getByRole('button', {name: '再显示 20 笔'}).click();
  assert.equal(await el('.diagnostic details').count(), 25);
  await click('.diagnose-toggle[data-key=design]');
  await click('#modelTitle');
  assert.equal(await el('#models tr').count(), 5);
  await menu('rank', '命中率');
  await capture('models', '#details');
  await menu('heatRange', '近 8 周');
  assert.equal(await el('#heatDays button').count(), 56);
  assert.equal(await el('#heatDays [tabindex="0"]').count(), 1);
  await el('#heatDays button').first().focus();
  await press('End');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.index), '55');
  await press('ArrowUp');
  assert.ok(+(await p.evaluate(() => document.activeElement.dataset.index)) < 55);
  await capture('heat');
  await press('Escape');
  assert.equal(await el('#heatTip:popover-open').count(), 0);
  await press('Enter');
  assert.equal(await read('#rangeValue'), '自定义');
  await click('#returnFilter');
  assert.equal(await read('#rangeValue'), '今天');
  await click('#heatReset');
  assert.equal(await active(), 'heatRange-menu');
  assert.equal(await el('#heatRange').inputValue(), 'follow');
  await click('#chatRanking li button');
  assert.notEqual(await read('#chatValue'), '全部对话');
  await click('#returnFilter');
  await menu('chatSort', '费用最高');
  await click('#chatRanking .link');
  assert.equal(await el('#rank').inputValue(), 'cost');
  await click('#modelRanking li button');
  assert.notEqual(await read('#modelValue'), '全部模型');
  await click('#returnFilter');
  assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 1);
}
async function recovery({page, p, el, click, read, press, active, capture, pick, menu}) {
  const calls = await page.evaluate(() => mock.calls);
  assert.equal(calls[0].method, 'ui/initialize');
  assert.equal(calls[0].params.appInfo.version, '2.2.0');
  assert.equal(calls[1].method, 'ui/notifications/initialized');
  assert.equal(calls[2].params.name, 'read_usage');
  await pick('range', '近 7 天');
  await pick('model', 'gpt-6-luna');
  await click('#compareToggle');
  await menu('metric', '费用 USD');
  const old = await read('#total');
  await page.evaluate(() => {
    mock.denyFull = true;
    mock.error = 'EACCES';
    mock.delay = 160;
  });
  await click('#full');
  await p.getByText(/当前无法进入全屏/).waitFor();
  await click('#refresh');
  assert.ok(await el('#refresh').isDisabled());
  await el('#refreshError').waitFor();
  assert.ok((await read('#status')).includes('上次成功刷新'));
  assert.match(await read('#refreshError'), /权限/);
  assert.equal(await read('#total'), old);
  await capture('failure');
  await page.evaluate(() => {
    mock.error = '';
    mock.delay = 0;
    mock.denyFull = false;
  });
  await click('#refreshError .link');
  await el('#refreshError').waitFor({state: 'hidden'});
  assert.equal(await read('#rangeValue'), '近 7 天');
  assert.equal(await read('#modelValue'), 'gpt-6-luna');
  await click('#full');
  await el('#full').waitFor({state: 'hidden'});
  await page.evaluate(() =>
    document.querySelector('iframe').contentWindow.postMessage(
      {
        jsonrpc: '2.0',
        method: 'ui/notifications/host-context-changed',
        params: {displayMode: 'inline', theme: 'dark'},
      },
      '*',
    ),
  );
  await el('#full').waitFor();
  assert.equal(await el('html').getAttribute('data-theme'), 'dark');
  await page.evaluate(() => {
    mock.revision++;
    mock.data.unreadable = 2;
    mock.data.events = mock.data.events.filter((row) => row[2] !== 'gpt-6-luna');
  });
  await click('#refresh');
  await el('#coverage').waitFor();
  assert.equal(await read('#modelValue'), '全部模型');
  await capture('partial');
  await page.evaluate(() => {
    mock.revision++;
    mock.data.events = [];
    mock.data.threads = {};
    mock.data.unreadable = 0;
  });
  await click('#refresh');
  await el('#empty').waitFor();
  assert.equal(await el('#total').count(), 0);
  await capture('empty');
}
try {
  for (const [width, theme] of [
    [375, 'light'],
    [1440, 'dark'],
  ]) {
    await test('overview-' + width, width, theme, {data: known()}, overview);
    await test('navigation-' + width, width, theme, {}, navigation);
    await test('recovery-' + width, width, theme, {}, recovery);
  }
  await test('loading', 375, 'dark', {delay: 800}, async ({el, ready, capture}) => {
    await el('.loading').waitFor();
    await capture('skeleton');
    await ready();
    await el('.loading').waitFor({state: 'hidden'});
  });
  await test('dual', 1280, 'light', {motion: 'no-preference'}, async ({el, click, menu, read, capture, page}) => {
    await click('.split-toggle');
    await el('#line svg').waitFor();
    await menu('trendMetric', 'Token');
    await menu('metric', '费用 USD');
    assert.equal(await el('#trendMetric').inputValue(), 'n');
    await page.waitForTimeout(300);
    await capture('split', '.trends');
    await page.setViewportSize({width: 375, height: 800});
    await el('#line svg').waitFor({state: 'hidden'});
    await page.setViewportSize({width: 1280, height: 800});
    await el('#line svg').waitFor();
    assert.equal(await el('#metric').inputValue(), 'cost');
    await click('#compareToggle');
    await page.waitForTimeout(320);
    await capture('compare', '.trends');
  });
} finally {
  await browser.close();
}
console.log({passed, failures});
if (failures) process.exitCode = 1;
