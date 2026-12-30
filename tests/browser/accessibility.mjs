import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {launch, preview} from './host.mjs';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const [dir, out, lib] = process.argv.slice(2);
const axe = lib || require.resolve('axe-core/axe.min.js');
mkdirSync(out, {recursive: true});
const browser = await launch();
const results = [],
  violations = [];
async function scan(theme, width) {
  const {page, panel: p, shot, errors} = await preview(browser, {dir, width, theme});
  const cdp = await page.context().newCDPSession(page);
  const el = (q) => p.locator(q).first();
  const click = (q) => el(q).click();
  page.setDefaultTimeout(3000);
  await p.addScriptTag({path: axe});
  const tree = await p.locator('main').ariaSnapshot();
  for (const name of ['刷新用量', '全屏显示', '消耗趋势', '对话排行', '模型分布', '用量热力图', '导出 CSV']) {
    assert.ok(tree.includes(name), 'Missing accessible name: ' + name);
  }
  writeFileSync(join(out, 'tree-' + width + '-' + theme + '.txt'), tree);
  async function run(state) {
    const result = await p.evaluate(async () => {
      const r = await window.axe.run(document, {
        runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']},
        resultTypes: ['violations'],
      });
      const nodes = (items) =>
        items.map((v) => ({
          id: v.id,
          impact: v.impact,
          n: v.nodes.length,
          sample: v.nodes.slice(0, 4).map((x) => [x.target, x.failureSummary]),
        }));
      return {passes: r.passes.length, violations: nodes(r.violations), manual: nodes(r.incomplete)};
    });
    // axe marks single-character SVG labels and collapsed popovers for manual verification.
    const checked = await p.evaluate(() => {
      const missing = [...document.querySelectorAll('[aria-controls]')]
        .filter((n) => !document.getElementById(n.getAttribute('aria-controls')))
        .map((n) => n.id);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      function luminance(css) {
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
          .map((n) => n / 255)
          .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
        return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
      }
      function ratio(fg, bg) {
        const values = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
        return (values[1] + 0.05) / (values[0] + 0.05);
      }
      const card = getComputedStyle(document.querySelector('.trends')).backgroundColor;
      const axis = getComputedStyle(document.querySelector('.plot svg text')).fill;
      const textRatios = Array.from(
        document.querySelectorAll('.short-change > span[aria-hidden],.calendar > .top > strong')
      )
        .filter((el) => el.getClientRects().length)
        .map((el) =>
          ratio(getComputedStyle(el).color, getComputedStyle(el.closest('article,.panel')).backgroundColor)
        );
      const heat = Array.from(document.querySelectorAll('#heatDays button')).map((button) => {
        const css = getComputedStyle(button);
        return ratio(css.color, css.backgroundColor);
      });
      const marks = Array.from(
        document.querySelectorAll('.plot .column g rect[fill]:not([fill="none"],[fill^="url"])')
      ).map((r) => ratio(getComputedStyle(r).fill, card));
      return {
        missing,
        secondary: textRatios.length ? Math.min(...textRatios) : null,
        axis: ratio(axis, card),
        heat: Math.min(...heat),
        marks: marks.length ? Math.min(...marks) : null,
      };
    });
    assert.deepEqual(checked.missing, []);
    assert.ok(
      checked.axis >= 4.5 &&
        checked.heat >= 4.5 &&
        (checked.secondary === null || checked.secondary >= 4.5) &&
        (checked.marks === null || checked.marks >= 3),
      JSON.stringify(checked)
    );
    results.push({theme, width, state, ...result, checked});
    for (const item of result.violations) violations.push({theme, width, state, ...item});
  }
  await run('default');
  await click('#compareToggle');
  await click('.model-delta>summary');
  await click('.diagnose-toggle');
  await click('.cost-card>details>summary');
  await click('#drivers>summary');
  await run('comparison');
  await click('#chatLabel');
  await run('picker');
  await page.keyboard.press('Escape');
  await click('[aria-controls="heatRange-menu"]');
  await run('compact-menu');
  await page.keyboard.press('Escape');
  await click('#compareToggle');
  await click('.cost-card>details>summary');
  await click('#rangeLabel');
  await p.getByRole('button', {name: '自定义', exact: true}).click();
  await click('.filter-extra .pill');
  await run('calendar');
  await page.keyboard.press('Escape');
  await click('#rangeLabel');
  await p.getByRole('button', {name: '今天', exact: true}).click();
  await el('#bars').focus();
  await page.keyboard.press('Home');
  for (let n = 0; n < 14; n++) await page.keyboard.press('ArrowRight');
  await run('tooltip');
  await page.keyboard.press('Escape');
  await p.evaluate(() => scrollTo(0, 0));
  await page.emulateMedia({contrast: 'more'});
  await shot(out + '/high-' + width + '-' + theme + '.png', false);
  await page.emulateMedia({forcedColors: 'active'});
  await shot(out + '/forced-' + width + '-' + theme + '.png', false);
  await page.emulateMedia({forcedColors: 'none', contrast: 'no-preference'});
  for (const type of ['deuteranopia', 'protanopia', 'tritanopia', 'achromatopsia']) {
    await cdp.send('Emulation.setEmulatedVisionDeficiency', {type});
    await shot(out + '/' + type + '-' + width + '-' + theme + '.png', false);
  }
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  for (const width of [375, 1440]) for (const theme of ['light', 'dark']) await scan(theme, width);
  writeFileSync(out + '/axe.json', JSON.stringify({results, violations}, null, 2));
  console.log('Automated axe checks:', results.length, 'states;', violations.length, 'violations');
  console.log([...new Set(violations.map((v) => v.id))]);
  if (violations.length) process.exitCode = 1;
} finally {
  await browser.close();
}
