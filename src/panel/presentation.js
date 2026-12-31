export const unpriced = (total, missing) => missing > 0 && total === missing;

export function coverageMessage(data) {
  const problems = [];
  if (data.unreadable) problems.push(data.unreadable + ' 个日志文件无法读取');
  if (data.unreadableFolders) problems.push(data.unreadableFolders + ' 个日志目录无法读取');
  if (data.skipped) problems.push('跳过 ' + data.skipped + ' 行异常记录');
  if (!problems.length) return '';
  return problems.join('，') + '。' + (data.denied ? '请检查日志读取权限后刷新。' : '请检查本机日志后刷新。');
}

export function threadLabels(threads, activity) {
  const counts = new Map(),
    used = new Set(),
    next = new Map();
  for (const title of Object.values(threads)) counts.set(title, (counts.get(title) || 0) + 1);
  const stamp = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23'});
  return Object.fromEntries(
    Object.entries(threads)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, title]) => {
        if (counts.get(title) === 1) return [id, title];
        const base = title + ' · ' + (activity[id] ? stamp.format(activity[id]) : '时间未知');
        let index = next.get(base) || 1;
        let label = index === 1 ? base : base + ' · ' + index;
        while (used.has(label) || counts.has(label)) label = base + ' · ' + ++index;
        next.set(base, index + 1);
        used.add(label);
        return [id, label];
      })
  );
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export function money(value) {
  if (value !== 0 && Math.abs(value) < 0.01) return (value < 0 ? '−' : '') + '<$0.01';
  return usd.format(value);
}

// Space currency ticks at least a cent apart so rounded labels remain distinct.
export function costTicks(max) {
  const step = Math.max(1, Math.ceil((max * 100) / 4));
  return Array.from({length: Math.max(1, Math.ceil((max * 100) / step)) + 1}, (_, i) => (i * step) / 100);
}
const decimal = new Intl.NumberFormat('zh-CN', {minimumFractionDigits: 1, maximumFractionDigits: 1});
export const percentage = (value) => {
  const n = Math.abs(value);
  if (n > 0 && n < 0.1) return (value < 0 ? '−' : '') + '<0.1%';
  if (n > 99.95 && n < 100) return (value < 0 ? '−' : '') + '>99.9%';
  return decimal.format(value) + '%';
};
export const percentagePoints = (value) => decimal.format(value) + ' 个百分点';

const counts = new Intl.NumberFormat('zh-CN');
export const fmt = (n) => counts.format(n);
const units = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];
export function compact(n, axis = false) {
  const [unit, suffix] = units.find(([size]) => Math.abs(n) >= size) ?? [];
  if (!unit) return fmt(n);
  const scale = axis ? 10 : 100;
  const value = Math.trunc((n * scale) / unit) / scale;
  return (axis ? value.toFixed(1) : String(value)) + suffix;
}
export const hitRate = (r) => (r.input ? (100 * r.cache) / r.input : null);
export function amount(cost, missing, tokens) {
  if (unpriced(tokens, missing)) return '待定价';
  return money(cost) + (missing ? ' · 仅已定价' : '');
}
export function change(current, previous, kind = 'n') {
  if (current == null || previous == null) return '—';
  const diff = current - previous;
  const arrow = diff > 0 ? '↑ ' : diff < 0 ? '↓ ' : '';
  if (kind === 'hit') {
    const points = Math.abs(diff);
    return arrow + (points > 0 && points < 0.1 ? '<0.1' : decimal.format(points)) + ' 个百分点';
  }
  const display = kind === 'cost' ? money : fmt;
  if (previous < (kind === 'cost' ? 0.01 : 5)) return '上期 ' + display(previous);
  if (current / previous >= 11) return compact(Math.floor(current / previous)) + '×';
  return arrow + percentage((100 * Math.abs(diff)) / previous);
}
export function signed(value, format = fmt) {
  if (Math.abs(value) < Number.EPSILON) return format(0);
  return (value < 0 ? '−' : '+') + format(Math.abs(value));
}
export const total = (r) => r.input + r.output;
export const bucketTotal = (b) => b.命中输入 + b.未命中输入 + b.输出;
export const groupHit = (g) => {
  const [hit, miss] = g.parts;
  return hit + miss ? (100 * hit) / (hit + miss) : null;
};
export function ranked(groups, mode, previous = new Map(), activity = {}) {
  const rows = Array.from(groups.values(), (g) => ({...g, delta: g.n - (previous.get(g.key)?.n ?? 0)}));
  return rows.sort((a, b) => {
    if (mode === 'cost') {
      const unknown = Number(unpriced(a.n, a.missing)) - Number(unpriced(b.n, b.missing));
      if (unknown) return unknown;
    }
    const score = (g) => (mode === 'recent' ? 0 : mode === 'hit' ? (groupHit(g) ?? -1) : g[mode]);
    return (
      score(b) - score(a) ||
      (activity[b.key] ?? b.latest) - (activity[a.key] ?? a.latest) ||
      a.key.localeCompare(b.key)
    );
  });
}

const modelFamilies = ['astra', 'sol', 'terra', 'luna'];
function priceRank(model) {
  const match = /^gpt-(\d+)(?:\.(\d+))?(?:-([^-]+))?/i.exec(model);
  if (!match) return [model === 'codex-auto-review' ? -2 : -1, 0, 0];
  const family = modelFamilies.indexOf(match[3]?.toLowerCase());
  return [Number(match[1]), Number(match[2] || 0), family < 0 ? modelFamilies.length : family];
}

export function comparePriceModels(a, b) {
  const x = priceRank(a), y = priceRank(b);
  return y[0] - x[0] || y[1] - x[1] || x[2] - y[2] || a.localeCompare(b, 'en', {numeric: true});
}
