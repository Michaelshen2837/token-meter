import {launch, preview} from './host.mjs';
import {known, now, sample, extreme} from './fixtures.mjs';
import {mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const browser = await launch();
let failures = 0,
  passed = 0;
async function scenario(name, config, run) {
  const {page, panel: p, errors, shot} = await preview(browser, {dir, ...config});
  page.setDefaultTimeout(2600);
  const l = (q) => p.locator(q).first(),
    click = (q) => l(q).click(),
    text = (q) => l(q).innerText();
  async function capture(key, full = false) {
    await shot(out + '/' + name + '-' + key + '.png', full);
  }
  async function pick(val) {
    await click('#rangeLabel');
    await p.locator('#rangeList').getByRole('button', {name: val, exact: true}).click();
  }
  try {
    await run({l, page, p, click, pick, text, capture});
    assert.deepEqual(errors, []);
    console.log(name, 'OK');
    passed++;
  } catch (e) {
    console.log(
      'FAIL',
      name,
      e.message,
      e.stack
        .split('\n')
        .filter((l) => l.includes('.mjs:'))
        .slice(0, 2),
      errors
    );
    await capture('failed').catch(() => {});
    failures++;
  } finally {
    await page.close();
  }
}
function detect() {
  const collisions = [];
  for (const svg of document.querySelectorAll('.plot svg')) {
    const items = [...svg.querySelectorAll('text')].map((el) => [el.textContent, el.getBoundingClientRect()]);
    for (const [i, [label, a]] of items.entries())
      for (const [other, b] of items.slice(i + 1)) {
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
          collisions.push(label + ' vs ' + other);
      }
  }
  if (document.documentElement.scrollWidth > innerWidth) collisions.push('page overflow');
  return collisions;
}
try {
  for (const width of [320, 375, 621, 1280]) {
    await scenario('ranges-' + width, {width}, async ({p, l, click, text, capture, pick, page}) => {
      const issues = [];
      for (const range of [
        '今天',
        '昨天',
        '近 24 小时',
        '近 7 天',
        '近 30 天',
        '本月',
        '上月',
        '全部时间',
        '自定义',
      ]) {
        await pick(range);
        if (range === '自定义') {
          await l('#from').fill('2025-12-24T00:00');
          await l('#to').fill('2026-12-25T23:59');
        }
        for (const compare of [false, true]) {
          if (compare) await click('#compareToggle');
          await l('.plot svg').waitFor();
          const problems = await p.evaluate(detect);
          if (problems.length) issues.push([range, compare, problems]);
          if (width === 375 && ['近 24 小时', '上月', '自定义'].includes(range)) await capture(range + compare);
          if (compare) await click('#compareToggle');
        }
      }
      assert.deepEqual(issues, []);
      assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 1);
    });
  }
  await scenario('multi-page', {width: 375}, async ({p, page, l, click, pick, text, capture}) => {
    await pick('自定义');
    await l('#from').fill('2024-03-01T00:00');
    await l('#to').fill('2026-12-29T23:59');
    assert.equal(await p.locator('#heatDays button').count(), 112);
    await l('#heatDays button').focus();
    await page.keyboard.press('Home');
    await p.waitForFunction(() => document.activeElement.ariaLabel?.includes('2024/03/01'));
    await page.keyboard.press('End');
    await p.waitForFunction(() => document.activeElement.ariaLabel?.includes('2026/12/29'));
    await click('.heat-pagination button');
    await capture('earlier');
    await click('.heat-pagination button:last-child');
    await l('#heatDays button').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await p.evaluate(() => document.activeElement.dataset.index), '111');
    await page.keyboard.press('ArrowRight');
    assert.equal(await p.evaluate(() => document.activeElement.dataset.index), '0');
  });
  await scenario('connection', {initError: '连接中断'}, async ({click, page, l, text, capture}) => {
    await l('#refreshError').waitFor();
    assert.equal(await text('#status'), '连接失败');
    assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 0);
    await capture('offline');
    await page.evaluate(() => (mock.initError = ''));
    await click('#refreshError button');
    await l('#total').waitFor();
    assert.match(await text('#status'), /更新于/);
  });
  await scenario(
    'missing',
    {data: {...known(), events: [], denied: true, unreadable: 2}},
    async ({l, text, capture}) => {
      assert.match(await text('#refreshError'), /权限/);
      assert.equal(await l('#total').count(), 0);
      await capture('all');
    }
  );
  await scenario(
    'zero',
    {data: {...known(), events: [[now - 1, 'a', 'free', 0, 0, 0, 5, 1]]}},
    async ({l, text, capture}) => {
      assert.equal(await text('#hit'), '—');
      assert.equal(await text('#cost'), '$0.00');
      assert.equal(await l('.spark').count(), 0);
      await capture('output');
    }
  );
  await scenario(
    'cached',
    {data: {...known(), events: [[now - 1, 'a', 'gpt-6-luna', 1000000, 1000000, 0, 0, 0]]}},
    async ({l, text, click, capture}) => {
      assert.equal(await text('#hit'), '100.0%');
      assert.equal(await text('#cost'), '$0.01');
      assert.match(await text('#saving'), /\$0.09/);
      await click('.hit-card summary');
      await capture('complete');
    }
  );
  await scenario('csv', {data: known(), acceptDownloads: true}, async ({page, l, click, p, text}) => {
    await l('#search').fill('复习');
    const [file] = await Promise.all([page.waitForEvent('download'), click('#csv')]);
    assert.equal(file.suggestedFilename(), 'Codex-Token.csv');
    const csv = readFileSync(await file.path(), 'utf8');
    assert.ok(csv.startsWith('\ufeff"时间 UTC"'));
    const rows = csv
      .split('\r\n')
      .slice(1)
      .map((row) => row.slice(1, -1).split('","'));
    assert.equal(rows.length, 4);
    assert.equal(
      rows.reduce((s, r) => s + Number(r[8]), 0),
      1100000
    );
    assert.equal(rows[0][0], new Date(known().events[3][0]).toISOString());
    assert.equal(rows[1][9], '0');
    assert.equal(rows[3][9], '');
    assert.equal(Number(rows.reduce((s, r) => s + Number(r[9]), 0).toFixed(2)), 5.94);
    await file.delete();
    await p.evaluate(() => {
      URL.createObjectURL = () => {
        throw Error('下载受限');
      };
    });
    await click('#csv');
    await click('#csvFallback summary');
    assert.equal(await l('#csvText').inputValue(), csv.slice(1).replaceAll('\r\n', '\n'));
    assert.match(await text('#csvScope'), /全部对话.*4 笔/);
  });
  await scenario(
    'small',
    {data: {...known(), events: [[now - 1, 'a', 'gpt-6-luna', 10000, 1, 0, 1, 1]]}},
    async ({text, capture}) => {
      assert.equal(await text('#hit'), '<0.1%');
      assert.equal(await text('#cost'), '<$0.01');
      await capture('minimal');
    }
  );
  await scenario('huge', {data: extreme()}, async ({click, capture, p, l, page}) => {
    await capture('numbers', true);
    await click('#chatLabel');
    await l('#chatFind').fill('开发');
    await page.keyboard.press('Escape');
    await click('#modelLabel');
    await page.keyboard.press('ArrowDown');
    await capture('options');
    await page.keyboard.press('Escape');
    await click('#compareToggle');
    await click('.model-delta summary');
    await capture('comparison', true);
    assert.deepEqual(await p.evaluate(detect), []);
  });
  await scenario('tooltip', {data: sample(), width: 375}, async ({page, p, l, click, capture}) => {
    const rect = await l('#bars .column[data-index="14"] rect:not(clipPath rect)').boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, rect.y + 2);
    await l('.bucket-tip').waitFor();
    const tip = await l('.bucket-tip').boundingBox();
    assert.ok(
      tip.y + tip.height < rect.y ||
        tip.y > rect.y + rect.height ||
        tip.x > rect.x + rect.width ||
        tip.x + tip.width < rect.x
    );
    await capture('scrub');
    await page.mouse.click(rect.x + rect.width / 2, rect.y + 2);
    await l('#bucketTime').waitFor();
    await p.evaluate(() => scrollBy(0, 80));
    await l('.bucket-tip').waitFor({state: 'hidden'});
  });
  await scenario(
    'small-height',
    {width: 320, height: 365, motion: 'no-preference'},
    async ({page, p, l, click, capture}) => {
      for (const name of ['range', 'chat', 'model']) {
        await click('#' + name + 'Label');
        await page.keyboard.press('ArrowUp');
        await page.waitForTimeout(200);
        assert.ok(
          await p.evaluate(() => {
            const r = document.activeElement.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight;
          })
        );
        await capture(name);
        await page.keyboard.press('Escape');
      }
      await click('[aria-controls="heatRange-menu"]');
      await page.keyboard.press('End');
      await page.waitForTimeout(200);
      await capture('menu');
      assert.ok(await p.evaluate(() => document.activeElement.getBoundingClientRect().bottom <= innerHeight));
    }
  );
  await scenario('filter-back', {width: 375}, async ({page, p, l, click, capture}) => {
    await click('#chatRanking li button');
    const before = await l('#chatValue').innerText();
    await click('#modelRanking li button');
    await click('#returnFilter');
    assert.equal(await l('#chatValue').innerText(), '全部对话');
    assert.equal(await l('#modelValue').innerText(), '全部模型');
    assert.notEqual(before, '全部对话');
  });
  await scenario('refresh-count', {width: 900}, async ({page, p, l, click, capture}) => {
    await click('#csv');
    await click('#refresh');
    await l('#csvFallback').waitFor({state: 'hidden'});
    await click('#mode-line');
    await click('#compareToggle');
    await click('#modelTitle');
    await click('#refresh');
    assert.equal(await l('#modelTitle').getAttribute('aria-pressed'), 'true');
    assert.equal(await l('#mode-line').getAttribute('aria-pressed'), 'true');
    assert.equal(await l('#compareToggle').getAttribute('aria-expanded'), 'true');
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => mock.calls.some((c) => c.method === 'resources/list'));
    assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 3);
  });
  await scenario('hot-update', {width: 375}, async ({page, p, l, click, pick}) => {
    const update = readFileSync(join(dir, 'dashboard.html'), 'utf8').replace(
      /(<meta name="panel-build" content=")[a-f0-9]{64}/,
      '$1' + 'a'.repeat(64)
    );
    await pick('近 7 天');
    await click('#mode-line');
    await page.evaluate((html) => (mock.html = html), update);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(() => document.querySelector('[name="panel-build"]').content === 'a'.repeat(64));
    await l('#line').waitFor();
    assert.equal(await l('#rangeValue').innerText(), '近 7 天');
    assert.equal(await page.evaluate(() => mock.calls.filter((c) => c.method === 'tools/call').length), 1);
  });
} finally {
  await browser.close();
}
console.log({passed, failures});
if (failures) process.exitCode = 1;
