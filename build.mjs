import {build} from 'esbuild';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const dest = process.argv[2] || 'marketplace/plugins/token-meter';
const source = fs.readFileSync('src/dashboard.html', 'utf8');
const version = source.match(/<meta name="panel-version" content="(\d+\.\d+\.\d+)">/)?.[1];
if (!version || !fs.readFileSync('src/server.ts', 'utf8').includes("version:'" + version + "'"))
  throw Error('面板与 MCP 服务版本不一致');
for (const path of ['/plugin.json', '/.codex-plugin/plugin.json']) {
  if (JSON.parse(fs.readFileSync(dest + path, 'utf8')).version !== version)
    throw Error('请先将插件清单版本同步到 ' + version + ' · ' + dest + path);
}
await build({
  entryPoints: ['src/server.ts'],
  outfile: dest + '/server.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  minify: true,
});
const [chart, styles] = await Promise.all(
  ['src/panel/dashboard.js', 'src/panel/dashboard.css'].map((entry) =>
    build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      minify: true,
      jsx: 'automatic',
      define: {'process.env.NODE_ENV': '"production"'},
    })
  )
);
const html = source
  .replace('/* panel styles */', () => styles.outputFiles[0].text)
  .replace(
    '<!--panel-->',
    () => '<script>' + chart.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>'
  );
const revision = createHash('sha256').update(html).digest('hex');
const file = dest + '/dashboard.html';
fs.writeFileSync(file + '.tmp', html.replace('__PANEL_BUILD__', revision));
fs.renameSync(file + '.tmp', file);
