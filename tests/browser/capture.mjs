import {launch, preview} from './host.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const browser = await launch();
try {
  console.log('Chrome', browser.version());
  for (const width of [375, 1440])
    for (const theme of ['light', 'dark']) {
      const {page, shot, errors} = await preview(browser, {
        dir,
        width,
        theme,
        scale: Number(process.env.SCALE || 1),
      });
      await shot(out + '/' + width + '-' + theme + '.png');
      assert.deepEqual(errors, []);
      console.log(width, theme, 'OK');
      await page.close();
    }
} finally {
  await browser.close();
}
