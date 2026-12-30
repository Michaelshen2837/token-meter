import {Menu, metrics} from './controls.tsx';
import {metricIcon, icons} from './visuals.js';
import {compactRange} from './timeline.js';
import {amount, compact, fmt, hitRate, money, percentage, signed, total, unpriced} from './presentation.js';

const stamp = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const periodAmount = (r) => amount(r.cost, r.unknown, total(r));
function modelAmount(g, expense) {
  return expense ? (g ? amount(g.cost, g.missing, g.n) : money(0)) : fmt(g?.n ?? 0);
}

const compareIcon = (v) => (v === 'follow' ? icons.compare : metricIcon(v));
export function PeriodView({data, prev, period, metric: trend, selection, set}) {
  const metric = selection === 'follow' ? trend : selection;
  const expense = metric === 'cost';
  const rows = Array.from(new Set([...data.models.keys(), ...prev.models.keys()]), (name) => {
    const a = data.models.get(name),
      b = prev.models.get(name);
    const pending = expense && [a, b].some((g) => g && unpriced(g.n, g.missing));
    return {name, a, b, pending, delta: (a?.[metric] ?? 0) - (b?.[metric] ?? 0)};
  }).sort(
    (x, y) =>
      Number(x.pending) - Number(y.pending) || Math.abs(y.delta) - Math.abs(x.delta) || x.name.localeCompare(y.name)
  );
  const missing = [data, prev].some((r) => unpriced(total(r), r.unknown));
  if (!rows.length)
    return (
      <p className="empty" id="comparison">
        本期与{period.label}均无匹配用量。
      </p>
    );
  return (
    <div className="period-view" id="comparison">
      <div className="period-pair">
        {[data, prev].map((p, i) => {
          const range = stamp.format(p.start) + ' – ' + stamp.format(p.end);
          return (
            <div key={i}>
              <details className="period-time">
                <summary title={range}>
                  {i ? period.label : '本期'} · {compactRange(p.start, p.end)}
                </summary>
                <small>{range}</small>
              </details>
              <div className="period-values">
                <strong>{fmt(total(p))} Token</strong>
                <span>{periodAmount(p)}</span>
                <span>命中率 {p.input ? percentage(hitRate(p)) : '—'}</span>
              </div>
              <div
                className="period-parts"
                data-tip={'输入 ' + fmt(p.input) + ' · 输出 ' + fmt(p.output) + ' Token'}
              >
                <span className={total(p) ? 'strip' : 'strip no-volume'} aria-hidden="true">
                  <i style={{width: (total(p) ? (100 * p.input) / total(p) : 0) + '%'}} />
                </span>
                <span>
                  输入 <b>{fmt(p.input)}</b>
                </span>
                <span>
                  输出 <b>{fmt(p.output)}</b>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="period-delta">
        <span>Token {signed(total(data) - total(prev))}</span>
        <span data-tip={'输入 ' + signed(data.input - prev.input) + ' Token'}>
          输入 {signed(data.input - prev.input, compact)}
        </span>
        <span data-tip={'输出 ' + signed(data.output - prev.output) + ' Token'}>
          输出 {signed(data.output - prev.output, compact)}
        </span>
        <span>
          {data.unknown || prev.unknown ? '已定价费用' : '估算费用'}{' '}
          {missing ? '—' : signed(data.cost - prev.cost, money)}
        </span>
        <span>
          命中率{' '}
          {data.input && prev.input
            ? signed(hitRate(data) - hitRate(prev), (v) => (v > 0 && v < 0.1 ? '<0.1' : v.toFixed(1)) + ' 个百分点')
            : '—'}
        </span>
      </div>
      <details className="model-delta">
        <summary>模型差额 · {expense ? '估算 USD' : 'Token'}</summary>
        <div className="top comparison-control">
          <small>{period.label}</small>
          <Menu
            id="compareMetric"
            name="差额指标"
            value={selection}
            iconFor={compareIcon}
            options={[['follow', '跟随趋势'], ...metrics]}
            onChange={(compareMetric) => set({compareMetric})}
          />
        </div>
        <div className="scroll comparison-table">
          <table aria-label="各模型同期差额">
            <thead>
              <tr>
                <th>模型</th>
                <th>本期</th>
                <th>{period.label}</th>
                <th>差额</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td data-label="本期">{modelAmount(r.a, expense)}</td>
                  <td data-label={period.label}>{modelAmount(r.b, expense)}</td>
                  <td data-label="差额">{r.pending ? '—' : signed(r.delta, expense ? money : fmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
