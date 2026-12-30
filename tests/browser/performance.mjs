import assert from 'node:assert/strict';
import {launch, preview} from './host.mjs';
import {now, sample} from './fixtures.mjs';
import {mkdirSync, writeFileSync} from 'node:fs';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const browser = await launch();
try {
  const rates = sample().rates;
  const models = Object.keys(rates);
  const data = {rates, threads: {}, events: []};
  for (let i = 0; i < 2000; i++) data.threads['t' + i] = '模拟对话项目 ' + (i + 1);
  for (let i = 100000; i > 0; i--)
    data.events.push([now - i * 60000, 't' + (i % 2000), models[i % models.length], 3000 + i, 2500, 200, 300, 100]);
  const {page, panel: p, errors} = await preview(browser, {dir, width: 1024, data});
  const metrics = await p.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const $ = (id) => document.getElementById(id);
    const elapsed = {};
    async function measure(key, fn) {
      const t = performance.now();
      await fn();
      await frame();
      elapsed[key] = Math.round(performance.now() - t);
    }
    await measure('allTime', async () => {
      $('rangeLabel').click();
      await frame();
      Array.from($('rangeList').children)
        .find((btn) => btn.textContent === '全部时间')
        .click();
    });
    await measure('openChats', () => $('chatLabel').click());
    await measure('filterChat', () => {
      const input = $('chatFind');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '项目 1999');
      input.dispatchEvent(new InputEvent('input', {bubbles: true}));
    });
    const hits = $('chatList').children.length;
    $('chatLabel').click();
    await frame();
    const before = document.querySelectorAll('*').length;
    for (let i = 0; i < 10; i++) {
      $('mode-line').click();
      await frame();
      $('mode-bars').click();
      await frame();
      $('compareToggle').click();
      await frame();
    }
    const after = document.querySelectorAll('*').length;
    return {
      elapsed,
      hits,
      before,
      after,
      visibleRows: $('rows').rows.length,
      heatCells: $('heatDays').children.length,
    };
  });
  assert.equal(metrics.hits, 1);
  assert.equal(metrics.visibleRows, 30);
  assert.ok(metrics.after <= metrics.before + 5);
  assert.deepEqual(errors, []);
  assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 1);
  const cdp = await page.context().newCDPSession(page);
  async function memory() {
    await cdp.send('HeapProfiler.collectGarbage');
    const {usedSize} = await cdp.send('Runtime.getHeapUsage');
    const {nodes, jsEventListeners} = await cdp.send('Memory.getDOMCounters');
    return {heapMiB: +(usedSize / 1048576).toFixed(2), nodes, jsEventListeners};
  }
  async function refresh() {
    await page.evaluate(() => mock.revision++);
    await p.locator('#refresh').click();
    await p.waitForFunction(() => !document.getElementById('refresh').disabled);
    assert.equal(await p.locator('#rows tr').count(), 30);
  }
  await refresh();
  await refresh();
  metrics.refreshBefore = await memory();
  for (let i = 0; i < 10; i++) await refresh();
  metrics.refreshAfter = await memory();
  await cdp.detach();
  assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 13);
  assert.deepEqual(errors, []);
  assert.ok(
    metrics.refreshAfter.heapMiB < metrics.refreshBefore.heapMiB * 1.25,
    'Repeated refresh retained snapshots'
  );
  assert.ok(
    metrics.refreshAfter.jsEventListeners <= metrics.refreshBefore.jsEventListeners + 10,
    'Listeners accumulated'
  );
  console.log(metrics);
  writeFileSync(out + '/performance.json', JSON.stringify(metrics, null, 2));
} finally {
  await browser.close();
}
