import {mkdirSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {launch, preview} from './host.mjs';
import {sample, extreme, known} from './fixtures.mjs';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const widths = [320, 375, 430, 519, 520, 521, 619, 620, 621, 768, 899, 900, 1024, 1280, 1440, 1920, 3440];
const browser = await launch();
const result = [],
  failures = [];
async function run(theme, name, data) {
  const {page, panel, shot, errors} = await preview(browser, {dir, theme, width: 375, data});
  if (name === 'zoom') await panel.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  if (name === 'extreme') {
    await panel.locator('#compareToggle').click();
    await panel.locator('.model-delta summary').click();
    await panel.locator('.cost-card>details>summary').click();
    await panel.locator('.diagnose-toggle').first().click();
  }
  for (const width of widths) {
    await page.setViewportSize({width, height: 900});
    await page.waitForTimeout(80);
    const checks = await panel.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      const bad = [];
      for (const el of document.querySelectorAll('body *:not(svg *)')) {
        if (
          !el.clientWidth ||
          getComputedStyle(el).clipPath !== 'none' ||
          el.matches(
            'svg,.scroll,.rank-label,.record-meta,.chat-name,.sr-only,.picker-toggle span span,textarea,input,select,.compact-popup,.options'
          ) ||
          el.closest('.scroll:not(.usage-table,.comparison-table)')
        )
          continue;
        if (el.scrollWidth - el.clientWidth > 2)
          bad.push(el.tagName + '.' + el.className + '#' + el.id + ' ' + el.scrollWidth + '/' + el.clientWidth);
      }
      const texts = [...document.querySelectorAll('.plot svg text')].map((el) => el.getBoundingClientRect());
      const collisions = texts.filter((a, i) =>
        texts.some(
          (b, j) => i !== j && a.left < b.right && a.right > b.left && a.bottom > b.top && a.top < b.bottom
        )
      ).length;
      const trigger = rect('.compact-trigger');
      return {
        width: innerWidth,
        overflow: document.documentElement.scrollWidth - innerWidth,
        filter: rect('.picker-toggle').height,
        trigger: trigger.height,
        chartBottom: rect('.trends').bottom,
        kpi: [...document.querySelectorAll('.cards article')].map((el) => el.offsetTop),
        bad: [...new Set(bad)].slice(0, 12),
        collisions,
        invalid: /NaN|Infinity|undefined/.test(document.body.innerText),
      };
    });
    const [a, b, c] = checks.kpi;
    const item = {name, theme, ...checks};
    if (
      checks.overflow ||
      checks.bad.length ||
      checks.collisions ||
      checks.invalid ||
      a > b ||
      b !== c ||
      (a === b) !== width > 620 ||
      (name === 'zoom' ? checks.filter < 54 : checks.filter !== 54) ||
      (name === 'normal' && checks.trigger !== 32)
    )
      failures.push(item);
    result.push(item);
    if (name === 'normal' || [320, 375, 621, 900, 1440].includes(width))
      await shot(out + '/' + name + '-' + width + '-' + theme + '.png', false);
  }
  console.log(name, theme, errors);
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  for (const theme of ['light', 'dark']) {
    await run(theme, 'normal', sample());
    await run(theme, 'zoom', known());
    await run(theme, 'extreme', extreme());
  }
  writeFileSync(out + '/layout.json', JSON.stringify({result, failures}, null, 2));
  console.log(result.length, 'checks;', failures.length, 'failures');
  console.log(
    failures.filter((i) => i.theme === 'light').map((i) => [i.name, i.width, i.overflow, i.collisions, i.bad])
  );
  if (failures.length) process.exitCode = 1;
} finally {
  await browser.close();
}
