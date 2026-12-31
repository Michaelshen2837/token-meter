import {useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {series} from './panel/visuals.js';
import {smoothPath, curveRows} from './panel/curve.js';
import {clock, compactRange, date} from './panel/timeline.js';
import {unpriced, fmt, money, amount, total} from './panel/presentation.js';
import {intervals, plotTicks, timeTicks, tickLabel} from './panel/plot.js';

export function Legend() {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.name} style={{'--swatch': s.color}}>
          {s.name}
        </span>
      ))}
    </div>
  );
}
function TooltipRow({row, expense, cumulative, label, parts = false}) {
  if (!row) return null;
  const {bucket, start, end, value} = row;
  const boundary =
    new Date(end).setHours(0, 0, 0, 0) === end ? date(end - 1) + ' 24:00' : date(end) + ' ' + clock(end);
  return (
    <div className="tip-row">
      <div className="tip-time">
        {label} {cumulative ? '截至 ' + boundary : compactRange(start, end)}
      </div>
      <strong>
        {expense
          ? value === null
            ? '待定价'
            : money(value) + (row.missing ? ' · 仅已定价' : '')
          : fmt(value) + ' Token'}
      </strong>
      {parts && !cumulative && (
        <>
          {series.map(({name, color}) => (
            <div key={name} className="tip-part">
              <i style={{background: color}} />
              {name}
              <b>{fmt(bucket[name])}</b>
            </div>
          ))}
          {!expense && (
            <div className="tip-part">
              估算费用<b>{amount(bucket.cost, bucket.missing, row.tokens)}</b>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ChartTip({children, plot, position, width}) {
  const tip = useRef(null);
  useLayoutEffect(() => {
    const card = tip.current;
    const box = plot.current.getBoundingClientRect();
    const {height, width: w} = card.getBoundingClientRect();
    const gap = 12;
    const fitsLeft = position >= w + gap,
      fitsRight = position + w + gap <= width;
    const beside = fitsLeft || fitsRight;
    const left = beside
      ? (fitsLeft && position > width / 2) || !fitsRight
        ? position - w - gap
        : position + gap
      : Math.min(Math.max(0, width - w), Math.max(0, position - w / 2));
    const above = box.top > height + gap;
    const below = innerHeight - box.bottom > height + gap;
    const preferred = beside ? 8 : above ? -height - gap : below ? box.height + gap : 0;
    card.style.left = left + 'px';
    card.style.top = Math.max(4 - box.top, Math.min(innerHeight - height - 4 - box.top, preferred)) + 'px';
  });
  return (
    <div ref={tip} className="bucket-tip" role="tooltip">
      {children}
    </div>
  );
}

function Curve({rows, cumulative, color, x, y, base, previous = false, gradient}) {
  const parts = [];
  if (cumulative && rows.length) parts.push([[x(0), y(0)]]);
  for (const [i, r] of rows.entries()) {
    if (r.value === null) continue;
    if (!parts.length || rows[i - 1]?.value === null) parts.push([]);
    const part = parts.at(-1);
    part.push([x(cumulative ? r.position : r.index), y(r.value)]);
    if (!cumulative && (i === rows.length - 1 || rows[i + 1]?.value === null))
      part.push([x(r.position), y(r.value)]);
  }
  return (
    <g className={previous ? 'previous' : 'current'} data-end={rows.at(-1)?.end}>
      {parts.map((points, index) => {
        const line = smoothPath(points);
        const [end, height] = points.at(-1);
        return (
          <g key={index}>
            {gradient && (
              <path
                className="area"
                d={line + 'V' + base + 'H' + points[0][0] + 'Z'}
                fill={'url(#' + gradient + ')'}
              />
            )}
            <path
              fill="none"
              d={line}
              stroke={color}
              strokeWidth={previous ? 1.75 : 2.3}
              strokeDasharray={previous ? '5 5' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx={end}
              cy={height}
              r={previous ? 2.4 : 3.5}
              fill={color}
              stroke="var(--card)"
              strokeWidth="1.2"
            />
          </g>
        );
      })}
    </g>
  );
}

function Columns({rows, expense, x, y, step, selected, focus, uid}) {
  const width = Math.min(50, step * 0.69);
  return rows.map(({bucket, index, value, tokens, partial}) => {
    const left = x(index) + (step - width) / 2;
    const radius = Math.min(5, width * 0.32);
    const top = y(value ?? 0),
      height = y(0) - top;
    const parts = expense
      ? [{color: 'var(--line)', value}]
      : series.map(({name, color}) => ({color, value: bucket[name]}));
    let sum = 0;
    const id = uid + '-bar-' + index;
    return (
      <g
        key={index}
        className="column"
        data-index={index}
        data-tokens={tokens}
        data-cost={bucket.cost}
        data-missing={bucket.missing}
        opacity={(focus ?? selected) != null && (focus ?? selected) !== index ? 0.58 : 1}
      >
        {selected === index && (
          <rect
            className="selected-column"
            x={x(index) + 1}
            y={4}
            width={Math.max(step - 2, 1)}
            height={y(0) - 4}
            rx={Math.min(7, step / 4)}
            fill="var(--wash)"
            stroke="var(--accent)"
            strokeWidth="1.3"
          />
        )}
        {value === null ? (
          <path
            d={'M' + left + ' ' + (y(0) - 3) + 'h' + width}
            stroke="var(--warning)"
            strokeWidth="2"
            strokeDasharray="2 2"
          />
        ) : (
          value > 0 && (
            <>
              <clipPath id={id}>
                <rect x={left} y={top} width={width} height={height + radius} rx={Math.min(radius, height)} />
              </clipPath>
              <g clipPath={'url(#' + id + ')'}>
                {parts.map(({color, value}, i) => {
                  const bottom = y(sum);
                  sum += value;
                  const h = Math.max(0, bottom - y(sum));
                  return (
                    <g key={i}>
                      <rect x={left} y={y(sum)} fill={color} width={width} height={h} />
                      {i === 1 && (
                        <rect x={left} y={y(sum)} fill={'url(#' + uid + '-hatch)'} width={width} height={h} />
                      )}
                    </g>
                  );
                })}
                {partial && (
                  <rect
                    x={left}
                    y={top}
                    width={width}
                    height={height}
                    fill="none"
                    stroke="var(--ink)"
                    strokeDasharray="3 3"
                  />
                )}
              </g>
            </>
          )
        )}
      </g>
    );
  });
}

export function Plot({data, previous, rates, mode, metric, selected, onSelect, period, invalid = false}) {
  const uid = useId(),
    ref = useRef(null);
  const [width, setWidth] = useState(0),
    [active, setActive] = useState(null),
    [scale, setScale] = useState(1);
  const cumulative = mode === 'line',
    expense = metric === 'cost',
    compare = !!previous;
  const color = expense ? 'var(--line)' : 'var(--accent)';
  const bars = !cumulative && !compare;
  const rows = useMemo(() => intervals(data, metric, cumulative), [data, metric, cumulative]);
  const prior = useMemo(() => intervals(previous, metric, cumulative), [previous, metric, cumulative]);
  const seriesRows = useMemo(
    () => (bars ? rows : curveRows(data, metric, rates, cumulative)),
    [bars, rows, data, metric, rates, cumulative],
  );
  const seriesPrior = useMemo(
    () => curveRows(previous, metric, rates, cumulative),
    [previous, metric, rates, cumulative],
  );
  const empty = !data.matches.length && !previous?.matches.length;
  const unavailable =
    expense &&
    (!total(data) || unpriced(total(data), data.unknown)) &&
    (!previous || !total(previous) || unpriced(total(previous), previous.unknown));
  const count = compare ? Math.max(rows.length, prior.length) : data.buckets.length;
  const max = useMemo(
    () =>
      [seriesRows, seriesPrior].reduce((peak, list) => list.reduce((n, r) => Math.max(n, r.value ?? 0), peak), 0),
    [seriesRows, seriesPrior],
  );
  const ticks = plotTicks(max, expense),
    peak = ticks.at(-1);
  const left = Math.max(34, ...ticks.map((t) => tickLabel(t, expense).length * 7.2 * scale + 9));
  const height = (width < 550 ? 193 : 245) + Math.ceil(60 * (scale - 1)),
    base = height - 28 * scale,
    top = 11 * scale;
  const plotWidth = Math.max(1, width - left - 5),
    step = plotWidth / Math.max(1, count);
  const x = (pos) => left + step * pos,
    y = (v) => base - ((base - top) * v) / peak;
  const n = Math.max(rows.length, prior.length);
  const focus = active != null && active < n ? active : null;
  const label = period?.curveLabel || '上期';
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width));
      setScale(Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [empty, unavailable, invalid]);
  useLayoutEffect(() => setActive(null), [data, mode, metric, previous]);
  useLayoutEffect(() => {
    const hide = () => setActive(null);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);
  if (invalid || empty || unavailable)
    return (
      <p className="chart-empty">
        {invalid
          ? '请选择有效的起止时间。'
          : empty
            ? '所选范围内没有用量记录'
            : '费用待定价 · ' + fmt(total(data) + (previous ? total(previous) : 0)) + ' Token'}
      </p>
    );
  const today = compare && data.timeline.calendarDay && data.timeline.choice === 'today';
  function point(e) {
    const local = e.clientX - e.currentTarget.getBoundingClientRect().left - left;
    if (local < 0 || local > plotWidth) return null;
    const i = Math.min(count - 1, Math.floor(local / step));
    return i < n ? i : null;
  }
  function key(e) {
    if (e.key === 'Escape') {
      setActive(null);
      if (!cumulative) onSelect(null);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!cumulative && focus != null && rows[focus]) onSelect(focus);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? n - 1
          : focus == null
            ? e.key === 'ArrowLeft'
              ? n - 1
              : 0
            : Math.min(n - 1, Math.max(0, focus + (e.key === 'ArrowLeft' ? -1 : 1)));
    setActive(i);
    if (bars) onSelect(i);
  }
  const focusPosition =
    focus == null ? 0 : x(cumulative ? (rows[focus] ?? prior[focus]).position : focus + (bars ? 0.5 : 0));
  const currentLabel = today ? '今天' : '本期';
  const timeline = data.timeline;
  return (
    <>
      <div className="plot-meta">
        {bars && !expense ? (
          <Legend />
        ) : (
          <div className="legend curves" style={{'--primary': color}}>
            <span>
              {compare ? currentLabel + ' ' + date(data.start) : expense ? '估算费用 · USD' : '累计 Token'}
            </span>
            {compare && (
              <span className="past">
                {label} {date(previous.start)}
              </span>
            )}
          </div>
        )}
        {!bars && !timeline.daily && timeline.edges[1] - timeline.edges[0] === 3600000 && (
          <small>15 分钟采样 · 按小时查看</small>
        )}
        {expense && (data.unknown > 0 || previous?.unknown > 0) && (
          <small className="warning">仅已定价 · 缺价时段留空</small>
        )}
      </div>
      <div
        className="plot"
        id={mode}
        ref={ref}
        style={{height}}
        tabIndex={0}
        role="group"
        aria-label={
          (cumulative ? '累计' : '分时') +
          (expense ? '估算费用' : 'Token') +
          (compare ? '对比' : '') +
          '，左右键查看' +
          (cumulative ? '' : '，回车选择，Esc 清除')
        }
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) setActive(selected ?? 0);
        }}
        onKeyDown={key}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        {width > 0 && (
          <svg
            width="100%"
            height={height}
            viewBox={'0 0 ' + width + ' ' + height}
            aria-hidden="true"
            onPointerMove={(e) => setActive(point(e))}
            onClick={(e) => {
              const i = point(e);
              setActive(i);
              if (!cumulative && i != null && rows[i]) onSelect(i);
            }}
          >
            <defs>
              <pattern id={uid + '-hatch'} width="5" height="5" patternUnits="userSpaceOnUse">
                <path d="M-1 1 1 -1M0 5 5 0M4 6 6 4" stroke="var(--ink)" opacity=".19" strokeWidth="1" />
              </pattern>
              <linearGradient id={uid} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity=".16" />
                <stop offset="100%" stopColor={color} stopOpacity=".01" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={left}
                  x2={x(count)}
                  y1={y(t)}
                  y2={y(t)}
                  stroke="var(--edge)"
                  strokeDasharray={t ? '3 4' : undefined}
                />
                <text x={left - 9} y={y(t) + 4} textAnchor="end">
                  {tickLabel(t, expense)}
                </text>
              </g>
            ))}
            {timeTicks(timeline, plotWidth / scale, count, compare).map(({position, label}) => (
              <text
                key={position}
                x={x(position * count)}
                y={height - 5}
                textAnchor={position === 1 ? 'end' : position === 0 ? 'start' : 'middle'}
              >
                {label}
              </text>
            ))}
            {bars ? (
              <Columns {...{rows, expense, x, y, step, selected, focus, uid}} />
            ) : (
              <>
                {compare && (
                  <Curve
                    rows={seriesPrior}
                    previous
                    cumulative={cumulative}
                    x={x}
                    y={y}
                    color="var(--previous-text)"
                    base={base}
                  />
                )}
                <Curve rows={seriesRows} {...{cumulative, x, y, color, base}} gradient={compare ? null : uid} />
              </>
            )}
            {focus != null && (
              <g pointerEvents="none">
                {!bars && !cumulative && (
                  <rect x={x(focus)} y={top} width={step} height={base - top} fill="var(--accent)" opacity=".09" />
                )}
                <line
                  x1={focusPosition}
                  x2={focusPosition}
                  y1={top}
                  y2={base}
                  stroke="var(--muted)"
                  strokeDasharray="3 3"
                />
                {cumulative &&
                  [rows, prior].map((list, i) => {
                    const r = list[focus];
                    if (r?.value == null) return null;
                    return (
                      <circle
                        key={i}
                        cx={x(cumulative ? r.position : r.index)}
                        cy={y(r.value)}
                        r="4.5"
                        fill={i ? 'var(--previous-text)' : color}
                        stroke="var(--card)"
                        strokeWidth="2"
                      />
                    );
                  })}
              </g>
            )}
          </svg>
        )}
        <div className="sr-only" aria-live="polite">
          {focus != null &&
            [rows, prior]
              .map((list, i) => {
                const r = list[focus];
                return r
                  ? (i ? label : currentLabel) +
                      ' ' +
                      compactRange(r.start, r.end) +
                      ' ' +
                      (expense ? (r.value == null ? '待定价' : money(r.value)) : fmt(r.value) + ' Token')
                  : '';
              })
              .join(' ')}
        </div>
        {focus != null && (
          <ChartTip plot={ref} position={focusPosition} width={width}>
            <TooltipRow
              row={rows[focus]}
              {...{expense, cumulative}}
              label={compare ? currentLabel : ''}
              parts={!compare}
            />
            {compare && <TooltipRow row={prior[focus]} {...{expense, cumulative, label}} />}
          </ChartTip>
        )}
      </div>
    </>
  );
}
