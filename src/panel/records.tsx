import {useLayoutEffect, useMemo, useRef, useState, Fragment} from 'react';
import {Legend} from '../charts.tsx';
import {Icon, Menu, sortIcon, localDate} from './controls.tsx';
import {chatSort, deltaSort} from './breakdown.tsx';
import {series} from './visuals.js';
import {diagnostic} from './diagnostic.js';
import {compactRange} from './timeline.js';
import {comparePriceModels, fmt, amount, groupHit, percentage, ranked, signed} from './presentation.js';
import {exportRecords} from './aggregate.js';

const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  month: 'numeric',
  day: 'numeric',
});
const modelSort = [...chatSort, ['hit', '命中率']];
function Track({g}) {
  const text = g.parts.map((v, i) => series[i].name + ' ' + fmt(v)).join(' · ');
  return (
    <span className="usage-track" role="img" title={text} aria-label={text}>
      {g.parts.map((v, i) => (
        <i key={i} style={{backgroundColor: series[i].color, width: (g.n ? (100 * v) / g.n : 0) + '%'}} />
      ))}
    </span>
  );
}
function Diagnostics({state, events, rates, start, end}) {
  const cell = useRef(null);
  useLayoutEffect(() => {
    const root = cell.current;
    const dispose = diagnostic(root, state, events, rates, start, end);
    return () => {
      dispose();
      root.replaceChildren();
    };
  }, [state, events, rates, start, end]);
  return <div ref={cell} />;
}

function Export({data, usage, state}) {
  const [file, setFile] = useState(null);
  useLayoutEffect(() => setFile(null), [data]);
  function download() {
    const safe = (value) => {
      let text = String(value);
      if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const rows = [
      ['时间 UTC', '对话名称', '模型', '输入', '缓存读取', '缓存写入', '输出', '推理', '总 Token', '估算 USD'],
      ...exportRecords(data.matches, usage),
    ];
    const csv = rows.map((row) => row.map(safe).join(',')).join('\r\n');
    const scope = [
      localDate(data.start).replace('T', ' ') + ' 至 ' + localDate(data.end - 1).replace('T', ' '),
      usage.threads[state.chat] || '全部对话',
      state.model || '全部模型',
      fmt(data.matches.length) + ' 笔',
    ];
    setFile({scope: scope.join(' · '), csv});
    try {
      const url = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Codex-Token.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      /* The copyable text stays available in hosts without downloads. */
    }
  }
  return (
    <>
      <button
        id="csv"
        className="pill"
        disabled={!data.matches.length}
        onClick={download}
        title="导出顶部筛选范围内的全部记录，时间使用 UTC"
      >
        <Icon name="download" />
        导出 CSV
      </button>
      {file && (
        <details id="csvFallback">
          <summary>复制 CSV 内容</summary>
          <p id="csvScope">顶部筛选（本地时间） · {file.scope}。CSV 使用 UTC 时间。</p>
          <textarea
            aria-labelledby="csvScope"
            id="csvText"
            readOnly
            value={file.csv}
            rows={5}
            onFocus={(e) => e.target.select()}
          />
        </details>
      )}
    </>
  );
}

export function Records({data, prev, usage, state, set, choose, scoped, clear, slot, generation}) {
  const chats = state.tab === 'chats';
  const [expanded, expand] = useState(null);
  const [openModel, showModel] = useState(null);
  const [limit, limitTo] = useState(30);
  const bucket = slot == null ? null : data.buckets[slot];
  const local = scoped && chats && bucket;
  const list = local ? bucket.groups : chats ? data.groups : data.models;
  const start = local ? data.timeline.edges[slot] : data.start;
  const end = local ? Math.min(data.end, data.timeline.edges[slot + 1]) : data.end;
  const search = chats ? state.search : state.modelSearch;
  const prior = chats ? prev?.groups : prev?.models;
  const showDelta = state.compare && !!prev && !local;
  const modes = chats ? [chatSort[2], chatSort[0], chatSort[1]] : modelSort;
  if (showDelta && chats) modes.push(deltaSort);
  const rank = chats ? state.rank : state.modelRank;
  const mode = modes.some(([v]) => v === rank) ? rank : 'n';
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return ranked(list, mode, prior, chats ? usage.activity : {}).filter((g) =>
      (chats ? usage.threads[g.key] : g.key).toLowerCase().includes(query)
    );
  }, [list, mode, prior, chats, usage, search]);
  useLayoutEffect(
    () => limitTo(30),
    [mode, search, chats, state.range, state.chat, state.model, local ? slot : null]
  );
  const switchTab = (tab) => set({tab});
  const updateSearch = (v) => set(chats ? {search: v} : {modelSearch: v});
  return (
    <section id="details" aria-label="详细记录">
      <div className="top records-top">
        <div className="segmented" role="group" aria-label="明细类型">
          <button id="chatTitle" aria-pressed={chats} onClick={() => switchTab('chats')}>
            对话明细
          </button>
          <button id="modelTitle" aria-pressed={!chats} onClick={() => switchTab('models')}>
            模型明细
          </button>
        </div>
        <Export key={generation} {...{data, usage, state}} />
      </div>
      <div className="top chat-toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            id="search"
            type="search"
            aria-label={chats ? '搜索对话名称' : '搜索模型'}
            placeholder={chats ? '搜索对话名称' : '搜索模型'}
            value={search}
            onChange={(e) => updateSearch(e.target.value)}
          />
        </label>
        <Menu
          id="rank"
          name={chats ? '对话排序' : '模型排序'}
          iconFor={sortIcon}
          options={modes}
          value={mode}
          onChange={(val) => set(chats ? {rank: val} : {modelRank: val})}
        />
        <Legend />
      </div>
      {local && (
        <div className="top" id="tableScope">
          <small id="tableRange">当前时段 · {compactRange(start, end)}</small>
          <button className="link" id="allBuckets" onClick={clear}>
            <Icon name="back" />
            返回全部时段
          </button>
        </div>
      )}
      <div className="scroll usage-table">
        <table>
          <thead>
            <tr>
              <th>{chats ? '对话名称' : '模型'}</th>
              <th>Token</th>
              <th>估算 USD</th>
              <th className="extra">输入</th>
              <th className="extra">输出</th>
              <th className="extra">命中率</th>
              {showDelta && <th>Token 差额</th>}
              <th>Token 构成</th>
            </tr>
          </thead>
          <tbody id={chats ? 'rows' : 'models'}>
            {rows.slice(0, limit).map((g) => {
              const title = chats ? usage.threads[g.key] : g.key;
              const open = chats ? expanded?.id === g.key : openModel === g.key;
              const hit = groupHit(g);
              return (
                <Fragment key={g.key}>
                  <tr className={open ? 'expanded' : ''}>
                    <td>
                      <div className="record-heading">
                        {!chats && (
                          <button
                            className="diagnose-toggle model-toggle"
                            aria-expanded={open}
                            aria-label={(open ? '收起' : '展开') + '模型指标 · ' + title}
                            onClick={() => showModel(open ? null : g.key)}
                          />
                        )}
                        {chats && (
                          <button
                            className="diagnose-toggle"
                            data-key={g.key}
                            aria-expanded={open}
                            aria-label={(open ? '收起' : '展开') + '用量记录 · ' + title}
                            onClick={() => expand(open ? null : {id: g.key, limit: 5, order: 'recent'})}
                          />
                        )}
                        <button
                          className="chat-name"
                          data-tip={title}
                          onClick={() => choose(chats ? 'chat' : 'model', g.key)}
                        >
                          {title}
                        </button>
                      </div>
                      {!chats && mode === 'hit' && (
                        <small className="mobile-hit">命中率 {hit == null ? '—' : percentage(hit)}</small>
                      )}
                      {chats && (
                        <small className="record-meta">
                          {clock.format(g.latest)} · {g.model ?? '多个模型'}
                        </small>
                      )}
                    </td>
                    <td data-label="Token">{fmt(g.n)}</td>
                    <td data-label="估算 USD">{amount(g.cost, g.missing, g.n)}</td>
                    <td data-label="输入" className="extra">
                      {fmt(g.parts[0] + g.parts[1])}
                    </td>
                    <td data-label="输出" className="extra">
                      {fmt(g.parts[2])}
                    </td>
                    <td data-label="命中率" className="extra">
                      {hit == null ? '—' : percentage(hit)}
                    </td>
                    {showDelta && (
                      <td data-label="Token 差额" className="delta-cell">
                        {signed(g.delta)}
                      </td>
                    )}
                    <td>
                      <Track g={g} />
                    </td>
                  </tr>
                  {open && chats && (
                    <tr>
                      <td className="diagnostic" colSpan={showDelta ? 8 : 7}>
                        <Diagnostics
                          state={expanded}
                          events={data.matches}
                          rates={usage.rates}
                          start={start}
                          end={end}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p id="empty" className="empty">
          {!data.valid
            ? '请选择有效的起止时间。'
            : search
              ? chats
                ? '没有匹配的对话'
                : '没有匹配的模型'
              : '所选范围内没有用量记录'}
          {search && (
            <button className="link" onClick={() => updateSearch('')}>
              清空搜索
            </button>
          )}
        </p>
      )}
      {limit < rows.length && (
        <div className="top more-rows">
          <small>
            已显示 {limit} / {rows.length}
          </small>
          <button className="link" onClick={() => limitTo(limit + 50)}>
            显示更多
          </button>
        </div>
      )}
    </section>
  );
}
export function Pricing({usage, history}) {
  return (
    <details className="pricing">
      <summary>估价口径与模型单价</summary>
      <p>
        按标准短上下文 API 单价折算美元。缓存写入按 30
        分钟档，推理已计入输出。订阅账单、工具费、长上下文和速度档位差价未计入。
      </p>
      <p>美元／百万 Token · codex-auto-review 按 GPT-5.6 Luna 单价估算。</p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>模型</th>
              <th>输入</th>
              <th>缓存读取</th>
              <th>缓存写入</th>
              <th>输出</th>
            </tr>
          </thead>
          <tbody id="prices">
            {Array.from(history.latest.keys())
              .sort(comparePriceModels)
              .map((m) => (
                <tr key={m}>
                  <td>{m}</td>
                  {(usage.rates[m] || ['待定价', '—', '—', '—']).map((n, i) => (
                    <td key={i}>{n}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
