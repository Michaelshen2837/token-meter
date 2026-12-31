import {launch, preview} from './host.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const browser = await launch();
try {
  for (const width of [320, 375, 1440])
    for (const theme of ['light', 'dark']) {
      const {panel: p, page, errors} = await preview(browser, {dir, width, theme});
      const q = p.locator('.quota');
      const track = q.locator('.quota-track').first();
      assert.ok(await track.isVisible());
      await q.locator('summary').click();
      assert.equal(await track.isVisible(), false);
      await p.locator('#refresh').click();
      await p.locator('#refresh:not(:disabled)').waitFor();
      assert.equal(await track.isVisible(), false);
      await q.locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.equal(await q.locator('.checkpoint').count(), 1);
      assert.match(await q.locator('time').first().innerText(), /12\/29.*19:33/);
      assert.match(await q.locator('time').last().innerText(), /1\/4.*17:36/);
      await q.locator('summary').blur();
      const pos = await q.locator('.checkpoint').evaluate((el) => el.style.left);
      assert.match(pos, /71\.4/);
      const axis = q.locator('.quota-axis').last();
      await axis.hover();
      assert.match(await q.locator('.quota-tip').innerText(), /周期剩余 50/);
      await q.locator('.checkpoint').hover();
      assert.match(await q.locator('.quota-tip').innerText(), /12\/30.*17:36.*71\.4%/);
      await axis.focus();
      await page.keyboard.press('Home');
      assert.match(await q.locator('.quota-tip').innerText(), /1\/4.*17:36.* 0%/);
      await page.keyboard.press('Enter');
      await q.screenshot({path: out + '/' + width + '-' + theme + '.png'});
      await p.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      assert.ok(await q.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await q.locator('summary').click();
      assert.equal(await q.locator('.checkpoint').isVisible(), false);
      assert.deepEqual(errors, []);
      await page.close();
    }
} finally {
  await browser.close();
}
