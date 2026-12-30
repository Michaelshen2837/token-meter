import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {now, sample} from './fixtures.mjs';
export const launch = () =>
  chromium.launch({
    ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}),
    headless: true,
  });
export async function preview(
  browser,
  {
    dir,
    width = 375,
    height = 852,
    theme = 'light',
    scale = 1,
    data = sample(),
    error = '',
    delay = 0,
    context = {},
    initError = '',
    motion = 'reduce',
    acceptDownloads = false,
    mcp,
  } = {}
) {
  const html = mcp ? mcp.html : readFileSync(join(dir, 'dashboard.html'), 'utf8');
  const page = await browser.newPage({
    viewport: {width, height},
    deviceScaleFactor: scale,
    colorScheme: theme,
    reducedMotion: motion,
    locale: 'zh-CN',
    acceptDownloads,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  if (mcp) await page.exposeFunction('readFromMcp', mcp.read);
  await page.clock.setFixedTime(now);
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === 'https://meter.test/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:none}</style><iframe title="Token" src="/panel"></iframe>',
      });
    if (url === 'https://meter.test/panel') return route.fulfill({contentType: 'text/html', body: html});
    return route.abort();
  });
  await page.addInitScript(
    ({data, error, delay, context, initError}) => {
      if (parent !== window) return;
      window.mock = {calls: [], data, error, delay, context, initError, revision: 1};
      addEventListener('message', async (event) => {
        const {id, method, params} = event.data;
        if (!method) return;
        mock.calls.push({method, params});
        let result = {};
        if (method === 'ui/initialize' && mock.initError) {
          event.source.postMessage({jsonrpc: '2.0', id, error: {message: mock.initError}}, event.origin);
          return;
        }
        if (method === 'ui/initialize') result = {hostContext: {displayMode: 'inline', ...mock.context}};
        if (method === 'ui/request-display-mode') result = {mode: mock.denyFull ? 'inline' : 'fullscreen'};
        const uri = 'ui://token-meter/dashboard.html';
        if (method === 'resources/list') result = {resources: mock.html ? [{uri}] : []};
        if (method === 'resources/read') result = {contents: [{uri, text: mock.html}]};
        if (method === 'tools/call') {
          if (mock.delay) await new Promise((resolve) => setTimeout(resolve, mock.delay));
          const revision = String(mock.revision);
          result = window.readFromMcp
            ? await window.readFromMcp(params)
            : mock.error
              ? {isError: true, content: [{text: mock.error}]}
              : {_meta: {revision, ...(params.arguments.revision !== revision ? {usage: mock.data} : {})}};
        }
        if (id) event.source.postMessage({jsonrpc: '2.0', id, result}, event.origin);
      });
    },
    {data, error, delay, context, initError}
  );
  await page.goto('https://meter.test/');
  const panel = page.frames()[1];
  const ready = async () => {
    await panel.waitForFunction(() => document.querySelector('#refresh:enabled'), null, {timeout: 5000});
    await panel.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(110);
  };
  if (!delay && !initError) await ready();
  async function shot(path, full = true) {
    if (!full) return page.screenshot({path});
    // Capture the whole panel at its original width, with no viewport scrollbars.
    const viewport = page.viewportSize();
    const total = await panel.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({...viewport, height: Math.max(total, viewport.height)});
    await page.waitForTimeout(70);
    await page.screenshot({path});
    await page.setViewportSize(viewport);
  }
  return {page, panel, ready, shot, errors};
}
