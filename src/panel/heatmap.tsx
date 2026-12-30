import {useMemo, useRef, useState, useLayoutEffect} from 'react';
import {heatIndex} from './navigation.js';
import {heatBuckets, heatScale} from './insights.js';
import {hourlyRange, timeRange, heatWindow} from './ranges.js';
import {clock, compactRange} from './timeline.js';
import {fmt, compact} from './presentation.js';
import {Menu, heatIcon, ranges, DateFields} from './controls.tsx';

const stamp = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function Tip({anchor, text, id = 'heatTip'}) {
  const tip = useRef(null);
  useLayoutEffect(() => {
    const target = tip.current;
    if (!target || !anchor) return;
    target.showPopover();
    const cell = anchor.getBoundingClientRect(),
      rect = target.getBoundingClientRect();
    target.style.left =
      Math.max(4, Math.min(cell.left + (cell.width - rect.width) / 2, innerWidth - rect.width - 4)) + 'px';
    target.style.top =
      Math.max(
        4,
        cell.top > rect.height + 6
          ? cell.top - rect.height - 6
          : Math.min(innerHeight - rect.height - 4, cell.bottom + 5)
      ) + 'px';
    return () => {
      if (target.matches(':popover-open')) target.hidePopover();
    };
  }, [anchor, text]);
  return (
    <div id={id} role="tooltip" popover="manual" ref={tip} className="number-tip">
      {text}
    </div>
  );
}
export function useTip() {
  const [tip, show] = useState(null);
  useLayoutEffect(() => {
    const hide = () => show(null),
      key = (e) => {
        if (e.key === 'Escape') hide();
      };
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      document.removeEventListener('keydown', key);
    };
  }, []);
  return [tip, show];
}
export function Heatmap({usage, data, origin, now, state, set, drill}) {
  const {range, heatRange, heatFrom, heatTo, chat, model} = state;
  const follow = heatRange === 'follow',
    choice = follow ? range : heatRange;
  const options = [
    ['follow', '跟随顶部 · ' + ranges.find(([v]) => v === range)[1]],
    ...ranges,
    ['weeks', '近 8 周'],
  ];
  const [rangeStart, rangeEnd] = follow
    ? [data.start, data.end]
    : timeRange(choice, now, {origin, from: heatFrom, to: heatTo});
  const [windowIndex, setWindow] = useState(0);
  const {start, end, page, pages} = heatWindow(rangeStart, rangeEnd, windowIndex);
  const hourly = hourlyRange(choice, rangeStart, rangeEnd);
  const pendingFocus = useRef(null);
  useLayoutEffect(() => setWindow(0), [choice, chat, model, heatFrom, heatTo, state.from, state.to]);
  const grid = useRef(null),
    [active, setActive] = useState(null);
  const [tip, show] = useTip();
  const valid = Number.isFinite(start) && Number.isFinite(end) && end > start;
  const buckets = useMemo(
    () => (valid ? heatBuckets(usage.events, start, end, hourly, chat, model) : []),
    [usage, start, end, hourly, chat, model, valid]
  );
  const scale = useMemo(() => heatScale(buckets), [buckets]);
  const {max} = scale;
  const uncertain = !!(usage.unreadable || usage.skipped || usage.unreadableFolders);
  const scaleText = scale.bounds
    .map((span, i) =>
      !span
        ? null
        : (i ? '色阶 ' + i : '空格') +
          ' · ' +
          (i === 0 && uncertain
            ? '记录不完整'
            : span
                .map(fmt)
                .filter((v, j, a) => !j || a[j - 1] !== v)
                .join(' – ') + ' Token')
    )
    .filter(Boolean)
    .join('\n');
  const future = [];
  if (choice === 'today' && buckets.length) {
    const endOfDay = new Date(start).setHours(24, 0, 0, 0);
    for (let t = buckets.at(-1).start + 3600000; t < endOfDay; t += 3600000) future.push(t);
  }
  const current = Math.max(
    0,
    buckets.findIndex((b) => b.start === active)
  );
  const selected = state.drill?.[0];
  useLayoutEffect(() => {
    show(null);
  }, [buckets]);
  function movePage(number, index) {
    pendingFocus.current = index;
    setWindow(number);
  }
  useLayoutEffect(() => {
    if (pendingFocus.current == null) return;
    const buttons = grid.current.querySelectorAll('button');
    const index = pendingFocus.current;
    pendingFocus.current = null;
    const target = buttons[Math.min(buttons.length - 1, Math.max(0, index < 0 ? buttons.length + index : index))];
    target?.focus({preventScroll: true});
    target?.scrollIntoView({block: 'nearest'});
  }, [page]);
  function keyDown(event) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const columns = Number(getComputedStyle(grid.current).getPropertyValue('--heat-columns'));
    const index = Number(event.target.dataset.index);
    const next = heatIndex(index, event.key, buckets.length, columns);
    if (next === null || !buckets.length) return;
    event.preventDefault();
    if (event.key === 'Home' && page !== pages - 1) return movePage(pages - 1, 0);
    if (event.key === 'End' && page !== 0) return movePage(0, -1);
    const offset = {ArrowUp: -columns, ArrowDown: columns, ArrowRight: 1, ArrowLeft: -1}[event.key];
    if (index + offset < 0 && page < pages - 1) return movePage(page + 1, index + offset);
    if (index + offset >= buckets.length && page > 0) return movePage(page - 1, index + offset - buckets.length);
    const target = grid.current.children[next];
    target.scrollIntoView({block: 'nearest', inline: 'nearest'});
    target.focus({preventScroll: true});
  }
  return (
    <section className="heat-section">
      <div className="top">
        <h2>用量热力图</h2>
        <div className="inline">
          <Menu
            id="heatRange"
            name="热力图时间"
            iconFor={heatIcon}
            value={heatRange}
            options={options}
            onChange={(heatRange) => set({heatRange})}
          />
          {!follow && (
            <button
              id="heatReset"
              className="link"
              onClick={() => {
                set({heatRange: 'follow'});
                document.querySelector('[aria-controls="heatRange-menu"]').focus();
              }}
            >
              恢复默认
            </button>
          )}
        </div>
      </div>
      {heatRange === 'custom' && (
        <DateFields
          heat
          from={heatFrom}
          to={heatTo}
          invalid={!valid}
          onChange={(heatFrom, heatTo) => set({heatFrom, heatTo})}
        />
      )}
      {valid && (
        <div className="top heat-info">
          <small id="heatDate">
            {compactRange(start, end)}
            {pages > 1 ? ' · 当前页色阶' : ''}
          </small>
          {max > 0 && (
            <small className="heat-scale" role="img" data-tip={scaleText} tabIndex={0} aria-label={scaleText}>
              {uncertain ? '缺失' : '0'}{' '}
              {[0, 1, 2, 3, 4].map((n) => (
                <i key={n} data-level={n} />
              ))}{' '}
              {compact(max)} Token
            </small>
          )}
        </div>
      )}
      <div
        id="heatDays"
        ref={grid}
        role="group"
        aria-label="分时段 Token 用量，方向键移动，Home 和 End 跳到首尾，回车查看时段"
        className={hourly ? 'hours' : 'days'}
        onKeyDown={keyDown}
      >
        {buckets.map((b, i) => {
          const date = new Date(b.start),
            month = !i || date.getMonth() !== new Date(buckets[i - 1].start).getMonth();
          const day = month ? date.getMonth() + 1 + '/' + date.getDate() : date.getDate();
          const level = scale.level(b.tokens);
          const text =
            stamp.format(b.start) +
            ' – ' +
            stamp.format(b.end) +
            '\n' +
            (uncertain && !b.tokens ? '记录可能缺失' : fmt(b.tokens) + ' Token');
          return (
            <button
              key={b.start}
              tabIndex={i === current ? 0 : -1}
              aria-label={text}
              data-index={i}
              data-level={level}
              data-incomplete={uncertain && !b.tokens}
              data-start={b.start}
              aria-pressed={b.start === selected}
              onClick={() => {
                show(null);
                drill(b);
              }}
              onPointerEnter={(e) => show({anchor: e.currentTarget, text})}
              onFocus={(e) => {
                setActive(b.start);
                show({anchor: e.currentTarget, text});
              }}
              onPointerLeave={() => show(null)}
              onBlur={() => show(null)}
            >
              {hourly ? clock(b.start) : day}
            </button>
          );
        })}
        {future.map((t) => (
          <span key={t} className="future" title={clock(t) + ' 尚未发生'}>
            {clock(t)}
          </span>
        ))}
      </div>
      {pages > 1 && (
        <div className="top heat-pagination">
          <button className="link" disabled={page === pages - 1} onClick={() => setWindow(page + 1)}>
            较早日期
          </button>
          <small>
            {pages - page} / {pages}
          </small>
          <button className="link" disabled={page === 0} onClick={() => setWindow(page - 1)}>
            较近日期
          </button>
        </div>
      )}
      {!valid && !follow && <p className="empty">请选择有效的起止时间。</p>}
      {valid && !max && !follow && (
        <p className="empty">{uncertain ? '日志不完整，无法确认用量。' : '所选时段没有用量记录'}</p>
      )}
      {tip && <Tip {...tip} />}
    </section>
  );
}
