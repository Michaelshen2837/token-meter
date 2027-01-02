import {useMemo, useSyncExternalStore} from 'react';
import {Plot} from '../charts.tsx';
import {Icon, Menu} from './controls.tsx';
import {PeriodView} from './period-view.tsx';
import {aggregate} from './aggregate.js';
import {compactRange} from './timeline.js';
import {bucketTotal, fmt, amount, percentage, ranked, unpriced} from './presentation.js';

const wide = matchMedia('(min-width: 900px)');
const subscribe = (callback) => {
  wide.addEventListener('change', callback);
  return () => wide.removeEventListener('change', callback);
};
function Bucket({data, slot, metric, threads, onSelect, show}) {
  const bucket = data.buckets[slot];
  if (!bucket) return null;
  const token = metric === 'n',
    edges = data.timeline.edges;
  const total = token ? bucketTotal(bucket) : bucket.cost;
  const rows = ranked(bucket.groups, metric);
  const models = ranked(bucket.models, metric);
  return (
    <div id="bucketDetail">
      <div className="top">
        <strong id="bucketTime">{compactRange(edges[slot], Math.min(data.end, edges[slot + 1]))}</strong>
        <button
          className="link"
          id="clearBucket"
          onClick={() => {
            onSelect(null);
            (document.getElementById('bars') ?? document.getElementById('line'))?.focus();
          }}
        >
          清除
          <Icon name="close" />
        </button>
      </div>
      <ol id="leaders">
        {rows.slice(0, 5).map((g) => {
          const share = total && (token || !unpriced(g.n, g.missing)) ? percentage((100 * g[metric]) / total) : '—';
          return (
            <li key={g.key}>
              <span>{threads[g.key]}</span>
              <span>
                {fmt(g.n)} Token{!token && ' · ' + amount(g.cost, g.missing, g.n)}
              </span>
              <b>{share}</b>
            </li>
          );
        })}
      </ol>
      <p id="bucketModels">
        {models.length
          ? '模型贡献 · ' +
            models
              .map((g) => g.key + ' ' + (token ? fmt(g.n) + ' Token' : amount(g.cost, g.missing, g.n)))
              .join('，')
          : '此时段没有用量'}
      </p>
      {rows.length > 0 && (
        <button className="link" id="showBucket" onClick={show}>
          查看该时段全部对话
          <Icon name="right" />
        </button>
      )}
    </div>
  );
}
export function Trends({data, prev, period, usage, state, set, slot, onSelect, show}) {
  const {compare, chartMode, metric, trendMetric, dual, chat, model, range} = state;
  const canSplit = useSyncExternalStore(subscribe, () => wide.matches);
  const split = dual && canSplit;
  const previous = useMemo(() => {
    if (!compare || !period) return null;
    if (range === 'today') return aggregate(usage, 'yesterday', ...period.curve, chat, model);
    return prev;
  }, [compare, period, range, prev, chat, model, usage]);
  const common = {data, previous, onSelect, period, invalid: !data.valid};
  const modes = split ? ['bars', 'line'] : [chartMode];
  const activeMetric = split && chartMode === 'line' ? trendMetric : metric;
  const hasPlot = data.matches.length > 0 || previous?.matches.length > 0;
  return (
    <section className="trends">
      <div className="top trend-header">
        <div className="inline trend-title">
          <h2>消耗趋势</h2>
          <button
            className="pill"
            id="compareToggle"
            aria-expanded={compare}
            aria-controls="analysis"
            data-tip={compare ? '关闭对比，恢复进入前的筛选和图表' : '查看同期变化'}
            onClick={() => set({compare: !compare})}
          >
            <Icon name="compare" />
            对比
          </button>
        </div>
        {hasPlot && <div className="inline">
          {canSplit && (
            <button
              className="pill split-toggle"
              aria-pressed={split}
              title="同时查看分时与累计"
              onClick={() => set({dual: !dual})}
            >
              <Icon name="split" />
              双图
            </button>
          )}
          {!split && (
            <>
              <div className="segmented" role="group" aria-label="趋势类型">
                <button id="mode-bars" aria-pressed={chartMode === 'bars'} onClick={() => set({chartMode: 'bars'})}>
                  分时
                </button>
                <button id="mode-line" aria-pressed={chartMode === 'line'} onClick={() => set({chartMode: 'line'})}>
                  累计
                </button>
              </div>
              <Menu id="metric" name="趋势指标" value={metric} onChange={(metric) => set({metric})} />
            </>
          )}
        </div>}
      </div>
      {compare && !period && (
        <p className="notice" id="comparison">
          {range === 'all' ? '请选择有限的时间范围以开始对比。' : '当前范围无法对比，请检查起止时间。'}
        </p>
      )}
      {hasPlot && <div className={'plots' + (split ? ' dual' : '')}>
        {modes.map((mode) => {
          const second = split && mode === 'line';
          return (
            <div key={mode} className="plot-pane">
              {split && (
                <div className="top">
                  <h3>{second ? '累计消耗' : '分时消耗'}</h3>
                  <Menu
                    id={second ? 'trendMetric' : 'metric'}
                    name={second ? '累计指标' : '分时指标'}
                    value={second ? trendMetric : metric}
                    onChange={(val) => set(second ? {trendMetric: val} : {metric: val})}
                  />
                </div>
              )}
              <Plot
                rates={usage.rates}
                {...common}
                mode={mode}
                selected={mode === 'bars' ? slot : null}
                metric={second ? trendMetric : metric}
              />
            </div>
          );
        })}
      </div>}
      {hasPlot && slot != null && <Bucket {...{data, slot, metric, onSelect, show}} threads={usage.threads} />}
      {hasPlot && compare && period && (
        <PeriodView {...{data, prev, period}} metric={activeMetric} selection={state.compareMetric} set={set} />
      )}
    </section>
  );
}
