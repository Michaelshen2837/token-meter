import {Quota} from "./quota.tsx";
import {useMemo, useState, useLayoutEffect, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {autoReviewRates} from '../pricing.js';
import {comparePriceModels, threadLabels, coverageMessage} from './presentation.js';
import {comparisonWindow} from './comparison.js';
import {aggregate} from './aggregate.js';
import {wholeDay, timeRange} from './ranges.js';
import {historyIndex} from './insights.js';
import {Icon, Filters, localDate} from './controls.tsx';
import {Overview} from './overview.tsx';
import {Trends} from './trends.tsx';
import {Breakdown} from './breakdown.tsx';
import {Heatmap, Tip, useTip} from './heatmap.tsx';
import {Pricing, Records} from './records.tsx';

function indexUsage(raw) {
  const activity = {...raw.activity};
  for (const [stamp, id] of raw.events) activity[id] = Math.max(activity[id] || 0, stamp);
  const usage = {
    ...raw,
    activity,
    rates: {...raw.rates, ...autoReviewRates},
    threads: threadLabels(raw.threads, activity),
  };
  const history = historyIndex(usage);
  const chatOptions = [
    ['', '全部对话'],
    ...Object.entries(usage.threads).sort(
      (a, b) => (activity[b[0]] || 0) - (activity[a[0]] || 0) || a[1].localeCompare(b[1], 'zh-CN')
    ),
  ];
  const modelOptions = [
    ['', '全部模型'],
    ...Array.from(history.latest.keys())
      .sort(comparePriceModels)
      .map((k) => [k, k]),
  ];
  return {usage, history, chatOptions, modelOptions};
}

function initialState(controls) {
  const [from, to] = wholeDay(localDate(Date.now()));
  return {
    range: 'today',
    from,
    to,
    chat: '',
    model: '',
    compare: false,
    metric: 'n',
    trendMetric: 'cost',
    dual: false,
    chartMode: 'bars',
    compareMetric: 'follow',
    chatSort: 'n',
    modelSort: 'n',
    tab: 'chats',
    rank: 'recent',
    modelRank: 'n',
    search: '',
    modelSearch: '',
    heatRange: 'follow',
    heatFrom: from,
    heatTo: to,
    drill: null,
    back: null,
    ...controls,
  };
}
const focus = (id, scroll = false) =>
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    el?.focus({preventScroll: true});
    if (scroll) el?.scrollIntoView({block: 'start'});
  });
function Header({host}) {
  return (
    <header>
      <div className="identity">
        <Icon name="brand" className="brand" />
        <h1>Token Analytics</h1>
      </div>
      <div
        id="status"
        role="status"
        title={host.usage ? new Date(host.snapshotTime).toLocaleString('zh-CN', {hour12: false}) : ''}
      >
        {host.status}
      </div>
      <div className="actions">
        <button
          type="button"
          className="icon-button"
          id="refresh"
          aria-label="刷新用量"
          data-tip="刷新用量"
          disabled={!host.connected || host.busy}
          aria-busy={host.busy}
          onClick={host.refresh}
        >
          <Icon name="refresh" />
        </button>
        <button
          type="button"
          className="icon-button"
          id="full"
          aria-label="全屏显示"
          data-tip="全屏显示"
          disabled={!host.connected}
          hidden={host.full}
          onClick={host.expand}
        >
          <Icon name="full" />
        </button>
      </div>
    </header>
  );
}
function Loading() {
  return (
    <div className="loading" aria-hidden="true">
      <div className="surface filter-loading" />
      <div className="cards">
        {[0, 1, 2].map((i) => (
          <article key={i} className={'placeholder ' + (!i ? 'total-card' : '')}>
            <span />
            <span />
            <span />
          </article>
        ))}
      </div>
      <div className="surface placeholder plot-loading">
        <span />
        <span />
      </div>
    </div>
  );
}

function Dashboard({raw, now, controls, save, generation}) {
  const {usage, history, chatOptions, modelOptions} = useMemo(() => indexUsage(raw), [raw]);
  const [values, patch] = useState(() => initialState(controls));
  const [slot, selectSlot] = useState(null);
  const [scoped, scope] = useState(false);
  const saved = useRef(null);
  const chat = Object.hasOwn(usage.threads, values.chat) ? values.chat : '';
  const model = history.latest.has(values.model) ? values.model : '';
  const state = {...values, chat, model};
  const {range, from, to, compare} = state;
  useLayoutEffect(() => {
    if (chat !== values.chat || model !== values.model) patch((v) => ({...v, chat, model, back: null}));
    save(state);
  }, [values, chat, model]);
  const origin = useMemo(
    () =>
      chat || model ? history.origin(chat, model) : (usage.events[0]?.[0] ?? new Date(now).setHours(0, 0, 0, 0)),
    [chat, model, history, usage, now]
  );
  const [start, end] = range === 'custom' && state.drill ? state.drill : timeRange(range, now, {from, to, origin});
  const data = useMemo(
    () => aggregate(usage, range, start, end, chat, model),
    [usage, range, start, end, chat, model]
  );
  const period = useMemo(() => comparisonWindow(range, start, end), [range, start, end]);
  const prev = useMemo(
    () => (period ? aggregate(usage, range, ...period.prev, chat, model) : null),
    [period, range, usage, chat, model]
  );
  const activeSlot = data.matches.length && slot != null && data.timeline?.edges[slot] < end ? slot : null;
  const warning = coverageMessage(usage);
  function onSelect(index) {
    selectSlot(index);
    if (index == null) {
      scope(false);
      if (saved.current) {
        const {rank, search} = saved.current;
        patch((v) => ({...v, rank, search}));
        saved.current = null;
      }
    }
  }
  useLayoutEffect(() => {
    if (slot !== null && activeSlot == null) onSelect(null);
  }, [activeSlot, slot]);
  function set(next) {
    // Keep comparison exploratory. Leaving it returns to the exact starting filters.
    if (next.compare === true) {
      const {
        range,
        from,
        to,
        chat,
        model,
        drill,
        back,
        metric,
        trendMetric,
        chartMode,
        dual,
        chatSort,
        modelSort,
        rank,
        modelRank,
        heatRange,
        heatFrom,
        heatTo,
      } = state;
      next.beforeCompare = {
        range,
        from,
        to,
        chat,
        model,
        drill,
        back,
        metric,
        trendMetric,
        chartMode,
        dual,
        chatSort,
        modelSort,
        rank: saved.current?.rank ?? rank,
        modelRank,
        heatRange,
        heatFrom,
        heatTo,
      };
    } else if (next.compare === false && state.beforeCompare) {
      next = {...state.beforeCompare, compare: false, beforeCompare: null};
    }
    const global = ['range', 'from', 'to', 'chat', 'model'].some((key) => key in next);
    if (global) {
      onSelect(null);
      next = {back: null, ...next};
      if ('range' in next || 'from' in next || 'to' in next) next = {drill: null, ...next};
    }
    if (scoped && next.metric) next.rank = next.metric;
    patch((v) => ({...v, ...next}));
  }
  function remember() {
    return state.back ?? {range, from, to, chat, model, drill: state.drill, scroll: window.scrollY};
  }
  function choose(key, val) {
    set({[key]: val, back: remember()});
    focus(key + 'Label');
    window.scrollTo(0, 0);
  }
  function drill(b) {
    set({
      range: 'custom',
      from: localDate(b.start),
      to: localDate(b.end - 1),
      drill: [b.start, b.end],
      back: remember(),
    });
    focus('rangeLabel');
    window.scrollTo(0, 0);
  }
  function goBack() {
    const {scroll, ...restore} = state.back;
    set(restore);
    requestAnimationFrame(() => {
      window.scrollTo(0, scroll);
      focus('rangeLabel');
    });
  }
  function view(tab, mode) {
    onSelect(null);
    set(tab === 'chats' ? {tab, rank: mode, search: ''} : {tab, modelRank: mode, modelSearch: ''});
    focus(tab === 'chats' ? 'chatTitle' : 'modelTitle', true);
  }
  function showBucket() {
    if (!scoped) saved.current = {rank: state.rank, search: state.search};
    scope(true);
    set({tab: 'chats', rank: state.metric, search: ''});
    focus('chatTitle', true);
  }
  function clear() {
    onSelect(null);
    focus('chatTitle');
  }
  const shared = {usage, data, prev, state, set, choose};
  return (
    <>
      {warning && (
        <div id="coverage" className="notice" role="status">
          统计可能不完整。{warning}
        </div>
      )}
      <Filters {...{state, set, chatOptions, modelOptions}} invalid={!data.valid} />
      {state.back && (
        <button id="returnFilter" className="link" onClick={goBack}>
          <Icon name="back" />
          返回原筛选
        </button>
      )}
      {!data.valid && range === 'custom' && (
        <p id="error" role="alert" className="notice error">
          请选择有效的起止时间。
        </p>
      )}
      <div id="analysis">
        {(data.matches.length > 0 || (prev?.matches.length > 0 && compare)) && (
          <Overview rates={usage.rates} data={data} prev={prev} baseline={period?.label} threads={usage.threads} />
        )}
        <Quota limits={raw.limits} />
        {(!data.valid ? range !== 'custom' : !data.matches.length) && (
          <div id="empty" className="surface empty" role="status">
            {warning ? '日志不完整，当前范围没有可用记录。' : '所选范围内没有用量记录'}
            <button className="link" onClick={() => document.getElementById('rangeLabel').click()}>
              更改时间范围
            </button>
          </div>
        )}
        {(data.matches.length > 0 || (compare && period && (range === 'today' || prev.matches.length > 0))) && (
          <Trends {...shared} period={period} slot={activeSlot} onSelect={onSelect} show={showBucket} />
        )}
      </div>
      {data.matches.length > 0 && <Breakdown {...shared} view={view} />}
      <Heatmap {...{usage, data, origin, now, state, set, drill}} />
      {data.matches.length > 0 && (
        <Records {...shared} generation={generation} scoped={scoped} clear={clear} slot={activeSlot} />
      )}
      <Pricing usage={usage} history={history} />
    </>
  );
}

function Tooltips() {
  const [tip, show] = useTip();
  useLayoutEffect(() => {
    function enter(e) {
      const anchor = e.target.closest?.('[data-tip]');
      if (anchor && e.type === 'focusin' && !anchor.matches(':focus-visible')) return;
      show(anchor ? {anchor, text: anchor.dataset.tip} : null);
    }
    function leave(e) {
      const anchor = e.target.closest?.('[data-tip]');
      if (anchor && !anchor.contains(e.relatedTarget)) show(null);
    }
    for (const ev of ['pointerover', 'focusin']) document.addEventListener(ev, enter);
    for (const ev of ['pointerout', 'focusout']) document.addEventListener(ev, leave);
    return () => {
      for (const ev of ['pointerover', 'focusin']) document.removeEventListener(ev, enter);
      for (const ev of ['pointerout', 'focusout']) document.removeEventListener(ev, leave);
    };
  }, []);
  return tip && tip.anchor.isConnected ? <Tip {...tip} id="numberTip" /> : null;
}

const root = createRoot(document.getElementById('app'));
export function renderApp(host) {
  root.render(
    <>
      <Header host={host} />
      {host.failure && (
        <div id="refreshError" role="alert" className="notice error top">
          <span>{host.failure}</span>
          <button className="link" disabled={host.busy} onClick={host.connected ? host.refresh : host.connect}>
            重试
          </button>
        </div>
      )}
      {host.modeError && (
        <p className="notice" role="alert">
          {host.modeError}
        </p>
      )}
      {host.usage ? (
        <Dashboard
          generation={host.generation}
          raw={host.usage}
          now={host.snapshotTime}
          controls={host.controls}
          save={host.save}
        />
      ) : (
        host.busy && <Loading />
      )}
      <footer>
        <span>本机 Codex 日志 · 费用为估算值</span>
        <span>Token Analytics {host.version}</span>
      </footer>
      <Tooltips />
    </>
  );
}
