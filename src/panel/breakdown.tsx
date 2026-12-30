import {useMemo} from 'react';
import {Icon, Menu, sortIcon} from './controls.tsx';
import {metricIcon, icons} from './visuals.js';
import {fmt, compact, percentage, ranked, groupHit, amount, signed, total, unpriced} from './presentation.js';

export const chatSort = [
  ['n', 'Token 最多'],
  ['cost', '费用最高'],
  ['recent', '最近活跃'],
];
export const deltaSort = ['delta', '增量最大'];
const modelSort = [
  ['n', 'Token'],
  ['cost', '费用 USD'],
  ['hit', '命中率'],
];
const modelIcon = (v) => (v === 'hit' ? icons.cache : metricIcon(v));

function Leaderboard({models = false, data, prev, usage, state, set, choose, view}) {
  const id = models ? 'model' : 'chat',
    key = models ? 'models' : 'groups';
  const options = models ? modelSort : state.compare && prev ? [...chatSort, deltaSort] : chatSort;
  const control = id + 'Sort';
  const mode = options.some(([v]) => v === state[control]) ? state[control] : 'n';
  const rows = useMemo(
    () => ranked(data[key], mode, prev?.[key], models ? {} : usage.activity),
    [data, prev, mode, models, usage.activity]
  );
  const cost = mode === 'cost',
    delta = mode === 'delta',
    hit = mode === 'hit';
  const denominator = cost ? data.cost : total(data);
  const pending = cost && data.unknown > 0;
  return (
    <section className="leaderboard" id={id + 'Ranking'}>
      <div className="top">
        <h2>{models ? '模型分布' : '对话排行'}</h2>
        <Menu
          id={control}
          name={models ? '模型排行指标' : '对话排行排序'}
          options={options}
          value={mode}
          iconFor={models ? modelIcon : sortIcon}
          onChange={(value) => set({[control]: value})}
        />
      </div>
      {pending && (
        <small className="warning">
          {unpriced(total(data), data.unknown) ? '全部待定价' : '费用占比仅含已定价部分'}
        </small>
      )}
      {delta && <small>按 Token 增量排序 · 占比为本期用量</small>}
      <ol>
        {rows.slice(0, 5).map((g, i) => {
          const label = models ? g.key : usage.threads[g.key];
          const missing = cost && unpriced(g.n, g.missing);
          const share = hit
            ? groupHit(g)
            : missing || !denominator
              ? null
              : (100 * (cost ? g.cost : g.n)) / denominator;
          const number = delta
            ? signed(g.delta, compact)
            : cost
              ? amount(g.cost, g.missing, g.n)
              : hit
                ? fmt(g.parts[0])
                : compact(g.n);
          const exact = delta
            ? signed(g.delta) + ' Token'
            : cost
              ? number
              : hit
                ? fmt(g.parts[0]) + ' / ' + fmt(g.parts[0] + g.parts[1])
                : fmt(g.n) + ' Token';
          const caption = share == null ? '—' : percentage(share);
          const tooltip = label + ' · ' + exact + ' · ' + caption;
          const change = state.compare && prev && !hit && !delta && models;
          const prior = prev?.models.get(g.key);
          const diff =
            cost && ((prior && unpriced(prior.n, prior.missing)) || missing)
              ? '—'
              : signed(
                  (cost ? g.cost : g.n) - (prior?.[cost ? 'cost' : 'n'] ?? 0),
                  cost ? (v) => amount(v, 0, 0) : compact
                );
          return (
            <li key={g.key}>
              <button data-tip={tooltip} aria-label={tooltip} onClick={() => choose(id, g.key)}>
                <span className="rank-index">{String(i + 1).padStart(2, '0')}</span>
                <span className="rank-label">{label}</span>
                <b>{hit ? '命中 ' + compact(g.parts[0]) : number}</b>
                <span className="share">{caption}</span>
                {change && (
                  <small className="rank-diff">
                    较{state.range === 'today' ? '昨日同期' : '上期'} {diff}
                  </small>
                )}
                <span className={'rank-track' + (cost ? ' expense' : '')} aria-hidden="true">
                  <i style={{width: Math.min(share ?? 0, 100) + '%'}} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {rows.length ? (
        <div className="top rank-foot">
          <small>
            共 {rows.length} {models ? '个模型' : '个对话'}
          </small>
          <button className="link" onClick={() => view(models ? 'models' : 'chats', mode)}>
            查看全部
            <Icon name="right" />
          </button>
        </div>
      ) : (
        <p className="empty">暂无{models ? '模型' : '对话'}记录</p>
      )}
    </section>
  );
}
export function Breakdown(props) {
  return (
    <div className="breakdowns">
      <Leaderboard {...props} />
      <Leaderboard models {...props} />
    </div>
  );
}
