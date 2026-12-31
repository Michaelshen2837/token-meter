import {execFileSync} from 'node:child_process';
import {cpSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

// Use one immutable build across all suites. No live sessions are opened in this runner.
const tmp = mkdtempSync(join(tmpdir(), 'token-meter-ui-'));
const root = process.env.METER_PLUGIN ? resolve(process.env.METER_PLUGIN) : join(tmp, 'plugin');
const out = resolve(process.argv[2] || 'outputs/browser');
const run = (...args) => execFileSync(process.execPath, args, {stdio: 'inherit'});
try {
  if (!process.env.METER_PLUGIN) {
    cpSync('marketplace/plugins/token-meter', root, {recursive: true});
    run('build.mjs', root);
  }
  for (const suite of [
    'capture',
    'quota',
    'layout',
    'interactions',
    'edge-cases',
    'accessibility',
    'performance',
    'connected',
  ]) {
    console.log('▶', suite);
    run('tests/browser/' + suite + '.mjs', root, join(out, suite === 'capture' ? 'after' : suite));
  }
} finally {
  rmSync(tmp, {recursive: true, force: true});
}
