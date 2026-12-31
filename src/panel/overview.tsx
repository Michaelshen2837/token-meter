import {smoothPath, curveRows} from './curve.js';
import {memo, useMemo} from 'react';
import {Icon} from './controls.tsx';
import {fmt, compact, hitRate, change, money, percentage, signed, total, unpriced} from './presentation.js';
import {contributors} from './insights.js';
import {compactRange} from './timeline.js';

const Sparkline = memo(function Sparkline({data, rates, expense = false}) {
  const rows = curveRows(data, expense ? 'cost' : 'n', rates);
  const values = rows.map((r) => r.value);
  if (values.filter((n) => n > 0).length < 2 || values.length < 3) return null;
  const high = values.reduce((a, b) => Math.max(a, b ?? 0), 0),
    parts = [];
  values.forEach((n, i) => {
    if (n == null) return;
    if (!i || values[i - 1] == null) parts.push([]);
    parts
      .at(-1)
      .push([2 + (96 * (rows[i].start - data.start)) / (rows.at(-1).start - data.start), 33 - (29 * n) / high]);
  });
  return (
    <svg className="spark" viewBox="0 0 100 36" aria-hidden="true" preserveAspectRatio="none">
      {parts.map((part, i) => {
        const d = smoothPath(part);
        return (
          <g key={i}>
            <path d={d + 'V35H' + part[0][0] + 'Z'} opacity=".09" fill="currentColor" />
            <path
              d={d}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {part.length === 1 && <circle cx={part[0][0]} cy={part[0][1]} r="1.8" fill="currentColor" />}
          </g>
        );
      })}
    </svg>
  );
});
function Breakdown({rows}) {
  return (
    <dl>
      {rows.map(([key, val]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{val}</dd>
        </div>
      ))}
    </dl>
  );
}
function Drivers({data, prev, threads}) {
  const result = useMemo(
    () => contributors(data.groups, new Map(Array.from(prev.groups, ([k, g]) => [k, g.cost]))),
    [data, prev],
  );
  const {up, down, rest} = result;
  const rows = [...up, ...down].map(({key, delta}) => [threads[key], signed(delta, money)]);
  if (rest !== null) rows.push(['其他对话', signed(rest, money)]);
  return (
    <details id="drivers">
      <summary>费用变化明细</summary>
      {data.unknown + prev.unknown > 0 && <small>仅含已定价部分</small>}
      {rows.length ? <Breakdown rows={rows} /> : <p className="subtle">已定价费用无变化</p>}
    </details>
  );
}
function Delta({id, value, previous, kind = 'n', baseline, prev}) {
  if (!prev || !baseline || value == null || previous == null)
    return (
      <small className="delta" id={id}>
        {!prev ? '' : kind === 'cost' && previous == null && value != null ? '上期待定价' : '—'}
      </small>
    );
  const text = change(value, previous, kind);
  const diff = kind === 'hit' ? text : signed(value - previous, kind === 'cost' ? money : fmt);
  return (
    <small id={id} className="delta" data-tip={compactRange(prev.start, prev.end) + ' · ' + diff}>
      <span className={kind === 'hit' ? 'long-change' : ''}>{text}</span>
      {kind === 'hit' && (
        <span className="short-change">
          <span aria-hidden="true">{text.replace(' 个百分点', ' pp')}</span>
          <span className="sr-only">{text}</span>
        </span>
      )}
      {!text.startsWith('上期') && <span>{baseline}</span>}
    </small>
  );
}
function Card({id, name, icon, value, exact, delta, spark, foot, children}) {
  return (
    <article className={id + '-card'}>
      <details>
        <summary data-tip={exact}>
          <span className="card-name">
            <Icon name={icon} />
            {name}
          </span>
          <span className="card-main">
            <b id={id} aria-hidden="true">
              {value}
            </b>
            <span className="sr-only">{exact}</span>
            {spark}
          </span>
          {delta}
          <span className="card-foot">{foot}</span>
        </summary>
        <div className="card-more">{children}</div>
      </details>
    </article>
  );
}
function Strip({width, cache = false, tip}) {
  return (
    <span data-tip={tip} className={'strip' + (cache ? ' cache' : '')} aria-hidden="true">
      <i style={{width: width + '%'}} />
    </span>
  );
}
export function Overview({data, rates, prev, baseline, threads}) {
  const {input, cache, output, written, reason, unknown, cost, savings, breakdown} = data;
  const n = total(data),
    valid = data.matches.length > 0;
  const full = valid && unpriced(n, unknown),
    partial = !full && unknown > 0;
  const prevUnpriced = prev && unpriced(total(prev), prev.unknown);
  const hit = hitRate(data);
  const saving = full ? '待定价' : money(savings);
  const parts = full ? [] : breakdown.map((v, i) => [['普通输入', '缓存读取', '缓存写入', '输出'][i], money(v)]);
  if (unknown) parts.push(['未定价', fmt(unknown) + ' Token']);
  const inputCost = breakdown[0] + breakdown[1] + breakdown[2];
  const outputCost = breakdown[3];
  const costSum = inputCost + outputCost;
  const costSplit = valid && !full && costSum > 0
    ? [inputCost, outputCost].map((v, i) =>
        (i ? '输出 ' : '输入 ') + money(v) + '（' + percentage(100 * v / costSum) + '）'
      ).join(' · ') + (partial ? ' · 仅已定价' : '')
    : null;
  const common = {prev, baseline};
  return (
    <div className="cards">
      <Card
        id="total"
        name="总 Token"
        icon="tokens"
        value={valid ? compact(n) : '—'}
        exact={valid ? fmt(n) + ' Token' : '无记录'}
        spark={<Sparkline rates={rates} data={data} />}
        delta={<Delta {...common} id="tokenDelta" value={valid ? n : null} previous={prev && total(prev)} />}
        foot={
          valid && (
            <>
              <Strip width={n ? (input / n) * 100 : 0} />
              <span className="pair">
                <span>
                  输入 <b>{compact(input)}</b>
                </span>
                <span>
                  输出 <b>{compact(output)}</b>
                </span>
              </span>
            </>
          )
        }
      >
        {valid ? (
          <Breakdown
            rows={[
              ['总 Token', fmt(n)],
              ['输入', fmt(input)],
              ['命中输入', fmt(cache)],
              ['未命中输入', fmt(input - cache)],
              ['其中缓存写入', fmt(written)],
              ['输出', fmt(output)],
              ['其中推理', fmt(reason)],
              ...(prev ? [['较' + baseline, signed(n - total(prev))]] : []),
            ]}
          />
        ) : (
          <small>暂无记录</small>
        )}
      </Card>
      <Card
        id="cost"
        name="估算费用 · USD"
        icon="cost"
        value={!valid ? '—' : full ? '待定价' : money(cost)}
        exact={valid ? (full ? '待定价' : money(cost) + (partial ? ' · 仅已定价' : '')) : '无记录'}
        spark={<Sparkline rates={rates} data={data} expense />}
        delta={
          <Delta
            {...common}
            id="costDelta"
            kind="cost"
            value={valid && !full ? cost : null}
            previous={prev && !prevUnpriced ? prev.cost : null}
          />
        }
        foot={
          valid && (
            <>
              {costSplit && (
                <>
                  <Strip width={100 * inputCost / costSum} tip={costSplit} />
                  <span className="sr-only">{costSplit}</span>
                </>
              )}
              {unknown || prev?.unknown ? (
                <span className="warning">
                  {full
                    ? compact(unknown) + ' Token 未定价'
                    : partial
                      ? '仅已定价 · ' + compact(unknown) + ' 待定价'
                      : '上期含未定价'}
                </span>
              ) : (
                <span id="saving">
                  预计节省 <b>{saving}</b>
                </span>
              )}
            </>
          )
        }
      >
        {valid ? (
          <>
            <div id="costParts">
              <Breakdown
                rows={[
                  ...parts,
                  ...(!full ? [['预计缓存节省', saving]] : []),
                  ...(prev && !prevUnpriced && !full ? [['较' + baseline, signed(cost - prev.cost, money)]] : []),
                ]}
              />
            </div>
            {prev && !prevUnpriced && !full && <Drivers data={data} prev={prev} threads={threads} />}
          </>
        ) : (
          <small>暂无记录</small>
        )}
      </Card>
      <Card
        id="hit"
        name="缓存命中率"
        icon="cache"
        value={hit == null ? '—' : percentage(hit)}
        exact={hit == null ? '无输入' : percentage(hit) + ' · ' + fmt(cache) + ' / ' + fmt(input)}
        delta={<Delta {...common} id="hitDelta" kind="hit" value={hit} previous={prev && hitRate(prev)} />}
        foot={
          hit != null && (
            <>
              <Strip width={hit} cache />
              <span>
                命中 <b>{compact(cache)}</b>
              </span>
            </>
          )
        }
      >
        {valid ? (
          <Breakdown
            rows={[
              ['输入', fmt(input)],
              ['命中输入', fmt(cache)],
              ['未命中输入', fmt(input - cache)],
              ['预计节省', saving],
              ['估算范围', unknown ? '仅已定价' : '全部输入'],
            ]}
          />
        ) : (
          <small>暂无记录</small>
        )}
      </Card>
    </div>
  );
}
