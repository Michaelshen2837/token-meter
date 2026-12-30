import {setupIcons} from './visuals.js';
import {coverageMessage} from './presentation.js';
import {renderApp} from './app.tsx';

setupIcons();
const resume = window.meterResume;
delete window.meterResume;
let revision = resume?.revision || '',
  serial = resume?.serial || 0,
  parentOrigin = resume?.origin || '*';
const host = {
  version: document.querySelector('meta[name="panel-version"]').content,
  usage: resume?.usage,
  controls: resume?.controls,
  snapshotTime: resume?.snapshotTime ?? Date.now(),
  status: resume?.status ?? '正在连接…',
  failure: resume?.failure || '',
  modeError: '',
  generation: 0,
  connected: !!resume,
  busy: !resume,
  full: resume?.mode === 'fullscreen',
  refresh: refreshUsage,
  connect,
  expand,
  save: (controls) => {
    host.controls = controls;
  },
};
const paint = () => renderApp({...host});
const pending = new Map();
function rpc(method, params) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error('连接超时'));
    }, 20000);
    pending.set(id, {resolve, reject, timer});
    parent.postMessage({jsonrpc: '2.0', id, method, params}, parentOrigin);
  });
}
function context(info) {
  if (info?.displayMode) {
    host.full = info.displayMode === 'fullscreen';
    host.modeError = '';
  }
  if (['light', 'dark'].includes(info?.theme)) document.documentElement.dataset.theme = info.theme;
}
window.addEventListener('message', (e) => {
  if (e.source !== parent || (parentOrigin !== '*' && e.origin !== parentOrigin)) return;
  const m = e.data;
  if (m?.jsonrpc !== '2.0') return;
  const p = pending.get(m.id);
  if (p && ('result' in m || 'error' in m)) {
    if (e.origin !== 'null') parentOrigin = e.origin;
    clearTimeout(p.timer);
    pending.delete(m.id);
    m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
  }
  if (m.method === 'ui/notifications/host-context-changed') {
    context(m.params);
    paint();
  }
});
async function expand() {
  try {
    const r = await rpc('ui/request-display-mode', {mode: 'fullscreen'});
    if (r.mode !== 'fullscreen') throw Error();
    context({displayMode: r.mode});
  } catch {
    host.modeError = '当前无法进入全屏。已保留侧栏中的筛选。';
  }
  paint();
}
function refreshed(stale = false) {
  const date = new Date(host.snapshotTime);
  if (stale) return '上次成功刷新 · ' + date.toLocaleString('zh-CN', {hour12: false});
  return (
    '本机用量 · 更新于 ' + date.toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
  );
}
async function refreshUsage() {
  if (host.busy || !host.connected) return;
  host.busy = true;
  host.failure = '';
  host.status = host.usage ? '正在刷新…' : '正在读取用量…';
  paint();
  try {
    const r = await rpc('tools/call', {name: 'read_usage', arguments: {revision}});
    if (r?.isError) throw Error(r.content?.[0]?.text || '读取失败');
    if (!r?._meta?.revision || (!r._meta.usage && !host.usage)) throw Error('未收到用量数据');
    const incoming = r._meta.usage;
    if (incoming) {
      if (!Array.isArray(incoming.events) || !incoming.threads || !incoming.rates) throw Error('用量数据不完整');
      if (!incoming.events.length && coverageMessage(incoming)) throw Error(coverageMessage(incoming));
      host.usage = incoming;
    }
    revision = r._meta.revision;
    host.generation++;
    host.snapshotTime = Date.now();
    host.status = refreshed();
  } catch (e) {
    host.status = host.usage ? refreshed(true) : '暂无可用数据';
    const reason = /EACCES|EPERM/.test(e.message) ? '请检查本机日志读取权限' : String(e.message || '读取失败');
    host.failure = '刷新失败。' + (host.usage ? '仍显示上次数据。' : '') + reason.replace(/。$/, '') + '。';
  } finally {
    host.busy = false;
    paint();
  }
}

const build = document.querySelector('meta[name="panel-build"]').content;
let checking = false,
  checkTimer;
function scheduleCheck() {
  clearTimeout(checkTimer);
  if (!document.hidden) checkTimer = setTimeout(checkPanel, 15000);
}
let legacyCheckAt = 0,
  legacyUri = '';
async function readPanelUpdate(force = false) {
  // resources/list is supported by live servers from before UI hot updates existed.
  const list = await rpc('resources/list', {});
  const resource = list?.resources?.find(
    (item) => item.uri.startsWith('ui://token-meter/') && item.uri.endsWith('/dashboard.html')
  );
  if (!resource) return null;
  const advertised = resource._meta?.['token-meter/build'];
  if (advertised === build) return null;
  if (!advertised && !force && resource.uri === legacyUri && Date.now() - legacyCheckAt < 60000) return null;
  const reply = await rpc('resources/read', {uri: resource.uri});
  const html = reply?.contents?.find((item) => item.uri === resource.uri)?.text;
  const revision = html?.match(/<meta name="panel-build" content="([0-9a-f]{64})">/)?.[1];
  if (!revision) return null;
  legacyCheckAt = Date.now();
  legacyUri = resource.uri;
  return revision === build ? null : {revision, html};
}
async function checkPanel() {
  clearTimeout(checkTimer);
  if (checking || document.hidden) return;
  checking = true;
  try {
    const next = await readPanelUpdate();
    if (next?.html && next.revision !== build && !document.hidden && !host.busy && pending.size === 0) {
      window.meterResume = {
        serial,
        theme: document.documentElement.dataset.theme,
        origin: parentOrigin,
        mode: host.full ? 'fullscreen' : 'inline',
        controls: host.controls,
        usage: host.usage,
        revision,
        snapshotTime: host.snapshotTime,
        failure: host.failure,
        status: host.status,
      };
      document.open();
      document.write(next.html);
      document.close();
      return;
    }
  } catch {
    /* Keep the working view if the host is reconnecting. */
  } finally {
    checking = false;
  }
  scheduleCheck();
}

let reconnect;
async function connect() {
  clearTimeout(reconnect);
  host.busy = true;
  host.failure = '';
  host.status = '正在连接…';
  paint();
  try {
    const init = await rpc('ui/initialize', {
      appInfo: {name: 'token-meter', version: host.version},
      appCapabilities: {},
      protocolVersion: '2026-01-26',
    });
    context(init.hostContext);
    parent.postMessage({jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {}}, parentOrigin);
    host.connected = true;
    host.busy = false;
    await refreshUsage();
    watch();
  } catch (e) {
    host.busy = false;
    host.status = '连接失败';
    host.failure = e.message + '。5 秒后自动重试。';
    paint();
    reconnect = setTimeout(connect, 5000);
  }
}
function watch() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(checkTimer);
    else checkPanel();
  });
  scheduleCheck();
}
if (resume) {
  context({theme: resume.theme});
  if (host.usage) {
    if (!host.failure) host.status = refreshed();
    paint();
  } else refreshUsage();
  watch();
} else connect();
