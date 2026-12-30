import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {icons, metricIcon} from './visuals.js';
import {compactMenu} from './compact-menu.js';
import {revealItem} from './navigation.js';
import {wholeDay} from './ranges.js';

export const ranges = [
  ['today', '今天'],
  ['yesterday', '昨天'],
  ['24', '近 24 小时'],
  ['168', '近 7 天'],
  ['720', '近 30 天'],
  ['month', '本月'],
  ['lastMonth', '上月'],
  ['all', '全部时间'],
  ['custom', '自定义'],
];
export const metrics = [
  ['n', 'Token'],
  ['cost', '费用 USD'],
];
export function Icon({name, className = ''}) {
  return (
    <svg className={'icon ' + className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}
export function Menu({id, name, value, options = metrics, onChange, iconFor = metricIcon}) {
  const select = useRef(null),
    sync = useRef(null);
  const keys = options.map(([key]) => key).join(',');
  useLayoutEffect(() => {
    sync.current = compactMenu(select.current, iconFor);
    return () => sync.current.dispose();
  }, [keys, id, name, iconFor]);
  useLayoutEffect(() => sync.current());
  return (
    <span className="menu-host">
      <select
        ref={select}
        hidden
        id={id}
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </span>
  );
}
export const sortIcon = () => icons.sort;
export const heatIcon = () => icons.heat;

function usePopup(anchor, panel, open, close) {
  useLayoutEffect(() => {
    if (!open) return;
    const box = panel.current;
    const button = anchor.current;
    function place() {
      const p = button.getBoundingClientRect();
      const gap = 6;
      const {width, height} = box.getBoundingClientRect();
      const left =
        innerWidth <= 520 ? (innerWidth - width) / 2 : Math.max(gap, Math.min(p.left, innerWidth - gap - width));
      const offset = p.bottom + gap + height <= innerHeight - gap ? p.bottom + gap : p.top - height - gap;
      box.style.left = left + 'px';
      box.style.top = Math.max(gap, Math.min(offset, innerHeight - gap - height)) + 'px';
    }
    box.showPopover({source: button});
    const observer = new ResizeObserver(place);
    observer.observe(box);
    place();
    const toggle = (e) => {
      if (e.newState === 'closed') close();
    };
    box.addEventListener('toggle', toggle);
    document.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      box.removeEventListener('toggle', toggle);
      observer.disconnect();
      document.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      if (box.matches(':popover-open')) box.hidePopover();
    };
  }, [open]);
}

function Picker({id, name, value, options, icon, onChange}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState('');
  const trigger = useRef(null),
    popup = useRef(null),
    input = useRef(null),
    list = useRef(null);
  const selected = options.find(([key]) => key === value)?.[1] ?? options[0][1];
  const filtered = useMemo(
    () => (open ? options.filter(([, label]) => label.toLowerCase().includes(query.trim().toLowerCase())) : []),
    [query, options, open]
  );
  function close() {
    setOpen(false);
    trigger.current.focus({preventScroll: true});
  }
  usePopup(trigger, popup, open, () => setOpen(false));
  useLayoutEffect(() => {
    if (open) {
      input.current.focus({preventScroll: true});
      const active = list.current.querySelector('[aria-pressed=true]');
      if (active) revealItem(list.current, active);
    }
  }, [open]);
  function show() {
    setQuery('');
    setOpen(true);
  }
  function choose(key) {
    close();
    onChange(key);
  }
  function keyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (!filtered.length) return;
    const index = Number(e.target.dataset.index ?? -1);
    if (e.key === 'Enter' && index < 0) {
      e.preventDefault();
      choose(filtered[0][0]);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next =
      index === -1 && step < 0 ? filtered.length - 1 : (index + step + filtered.length) % filtered.length;
    const item = list.current.children[next];
    item.focus({preventScroll: true});
    revealItem(list.current, item);
  }
  return (
    <div className="picker" id={id + 'Picker'}>
      <button
        className="picker-toggle"
        id={id + 'Label'}
        ref={trigger}
        title={selected}
        aria-expanded={open}
        aria-controls={id + 'Panel'}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            show();
          }
        }}
      >
        <Icon name={icon} />
        <span>
          <small>{name}</small>
          <span id={id + 'Value'}>{selected}</span>
        </span>
      </button>
      <div
        className="panel"
        ref={popup}
        id={id + 'Panel'}
        popover="auto"
        role="dialog"
        aria-label={name}
        onKeyDown={keyDown}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== trigger.current)
            setOpen(false);
        }}
      >
        {open && (
          <>
            <label className="search-field">
              <Icon name="search" />
              <input
                id={id + 'Find'}
                ref={input}
                aria-label={'搜索' + name}
                placeholder={'搜索' + name}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  list.current.scrollTop = 0;
                }}
              />
            </label>
            <div id={id + 'List'} ref={list} className="options">
              {filtered.map(([key, label], index) => (
                <button
                  key={key}
                  data-index={index}
                  title={label}
                  aria-pressed={value === key}
                  onClick={() => choose(key)}
                >
                  <span>{label}</span>
                  <Icon name="check" />
                </button>
              ))}
              {!filtered.length && <p className="empty">没有匹配项</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export function Filters({state, set, chatOptions, modelOptions, invalid}) {
  const {range, chat, model, compare} = state;
  return (
    <>
      <div className="filters">
        <Picker
          id="range"
          icon="calendar"
          name="时间"
          value={range}
          options={ranges}
          onChange={(range) => set({range})}
        />
        <Picker
          id="chat"
          icon="chat"
          name="对话"
          value={chat}
          options={chatOptions}
          onChange={(chat) => set({chat})}
        />
        <Picker
          id="model"
          icon="models"
          name="模型"
          value={model}
          options={modelOptions}
          onChange={(model) => set({model})}
        />
        <button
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
      {range === 'custom' && (
        <DateFields from={state.from} to={state.to} invalid={invalid} onChange={(from, to) => set({from, to})} />
      )}
    </>
  );
}

export function DateFields({from, to, invalid, onChange, heat = false}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null),
    panel = useRef(null);
  usePopup(anchor, panel, open, () => setOpen(false));
  function close() {
    setOpen(false);
    anchor.current.focus({preventScroll: true});
  }
  function input(value) {
    const day = value.split('T')[0];
    if (day && day !== from.split('T')[0]) onChange(...wholeDay(day));
    else onChange(value, to);
  }
  return (
    <div className="filter-extra">
      <label>
        开始时间
        <input
          id={heat ? 'heatFrom' : 'from'}
          type="datetime-local"
          value={from}
          aria-invalid={invalid}
          onChange={(e) => input(e.target.value)}
        />
      </label>
      <label>
        结束时间（含该分钟）
        <input
          id={heat ? 'heatTo' : 'to'}
          type="datetime-local"
          value={to}
          aria-invalid={invalid}
          onChange={(e) => onChange(from, e.target.value)}
        />
      </label>
      <button
        className="pill"
        ref={anchor}
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Icon name="calendar" />
        选择日期
      </button>
      <div
        ref={panel}
        className="panel calendar"
        role="dialog"
        aria-label="选择日期范围"
        popover="auto"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
      >
        {open && (
          <Calendar
            from={from}
            to={to}
            cancel={close}
            apply={(a, b) => {
              close();
              onChange(a + 'T00:00', b + 'T23:59');
            }}
          />
        )}
      </div>
    </div>
  );
}

export function localDate(ms) {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const dateString = (d) => localDate(+d).slice(0, 10);
function Calendar({from, to, apply, cancel}) {
  const today = dateString(new Date());
  const [first, setFirst] = useState(from.slice(0, 10) || today),
    [last, setLast] = useState(to.slice(0, 10));
  const [hover, setHover] = useState('');
  const [focus, setFocus] = useState(first);
  const grid = useRef(null);
  const day = new Date(focus + 'T12:00'),
    year = day.getFullYear(),
    month = day.getMonth();
  const shift = (d, m = 0) => dateString(new Date(year, month + m, d, 12));
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const edge = last || hover;
  useLayoutEffect(() => {
    grid.current.querySelector('[tabindex="0"]')?.focus({preventScroll: true});
  }, [focus]);
  function choose(d) {
    if (last || d < first) {
      setFirst(d);
      setLast('');
      setHover(d);
    } else setLast(d);
    setFocus(d);
  }
  return (
    <>
      <div className="top">
        <button aria-label="上个月" className="icon-button" onClick={() => setFocus(shift(1, -1))}>
          <Icon name="right" className="reverse" />
        </button>
        <strong>
          {year} 年 {month + 1} 月
        </strong>
        <button aria-label="下个月" className="icon-button" onClick={() => setFocus(shift(1, 1))}>
          <Icon name="right" />
        </button>
      </div>
      <div
        className="calendar-grid"
        ref={grid}
        onKeyDown={(e) => {
          const delta = {ArrowDown: 7, ArrowUp: -7, ArrowLeft: -1, ArrowRight: 1}[e.key];
          if (delta) {
            e.preventDefault();
            setFocus(shift(day.getDate() + delta));
          }
        }}
      >
        {Array.from('一二三四五六日', (d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({length: 42}, (_, i) => {
          const d = shift(i + 1 - offset);
          return (
            <button
              key={d}
              className={d > first && d < edge ? 'band' : ''}
              tabIndex={d === focus ? 0 : -1}
              data-faint={d.slice(0, 7) !== focus.slice(0, 7)}
              aria-current={d === today ? 'date' : undefined}
              aria-label={d}
              aria-pressed={d === first || d === last}
              onFocus={() => setHover(d)}
              onMouseEnter={() => setHover(d)}
              onClick={() => choose(d)}
            >
              {Number(d.slice(-2))}
            </button>
          );
        })}
      </div>
      <small>
        {first} – {last || '选择结束日期'}
      </small>
      <div className="actions">
        <button className="pill" onClick={cancel}>
          取消
        </button>
        <button className="pill primary" onClick={() => apply(first, last >= first ? last : first)}>
          应用全天
        </button>
      </div>
    </>
  );
}
