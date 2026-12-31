import {useEffect, useState} from 'react';
import {Icon} from './controls.tsx';

const date = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
function remaining(ms) {
  const m = Math.ceil(ms / 60000);
  if (m >= 1440) return Math.floor(m / 1440) + '天 ' + Math.floor((m % 1440) / 60) + '小时';
  return (m >= 60 ? Math.floor(m / 60) + '小时 ' : '') + (m % 60) + '分';
}

export function Quota({limits}) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const update = () => tick(Date.now());
    update();
    const timer = setInterval(update, 10000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [limits]);
  if (!limits?.[300] && !limits?.[10080]) return null;
  const value = (minutes) => {
    const q = limits[minutes];
    return q?.reset > now ? Number((100 - q.used).toFixed(2)) + '%' : '—';
  };
  return (
    <details className="surface quota" open>
      <summary>
        <strong>剩余额度</strong>
        <span>
          5 小时 <b>{value(300)}</b>
        </span>
        <span>
          每周 <b>{value(10080)}</b>
        </span>
      </summary>
      {[300, 10080].map((minutes) => {
        const q = limits[minutes],
          label = minutes === 300 ? '5 小时额度' : '每周额度';
        const active = q && q.reset > now;
        const left = active ? Number((100 - q.used).toFixed(2)) : null;
        const time = active ? Math.min(100, (q.reset - now) / (minutes * 600)) : 0;
        const checkpoint = active && minutes === 10080 ? nextClock(now, q.reset) : null;
        const info = active
          ? '记录于 ' +
            date.format(q.stamp) +
            ' · ' +
            date.format(q.reset) +
            ' 重置。竖线表示周期剩余时间 ' +
            Math.round(time) +
            '%。' +
            (checkpoint ? '虚线对应 ' + date.format(checkpoint) + '。' : '')
          : '';
        return (
          <div
            key={minutes}
            className="quota-row"
            tabIndex={active ? 0 : undefined}
            aria-label={active ? label + '剩余 ' + left + '%。' + info : undefined}
            role="group"
          >
            <div className="quota-label" data-tip={info || undefined}>
              <span>{label}</span>
              <div>
                <b>{active ? left + '%' : '—'}</b>{' '}
                {active && (
                  <>
                    剩余{' '}
                    <svg aria-hidden="true" viewBox="0 0 20 16">
                      <path d="M2 13 8 7l4 4 6-8M12 3h6v6" />
                    </svg>
                  </>
                )}
              </div>
            </div>
            {active ? (
              <div>
                <Track {...{left, time, minutes, checkpoint, label}} reset={q.reset} />
                <div className="quota-key">
                  <span>当前</span>
                  {checkpoint != null && <span>{date.format(checkpoint)}</span>}
                  <span>
                    <Icon name="refresh" />
                    <time dateTime={new Date(q.reset).toISOString()}>{date.format(q.reset)} 重置</time>
                    <small>· 还剩 {remaining(q.reset - now)}</small>
                  </span>
                </div>
              </div>
            ) : (
              <small>{q ? '已到重置时间，等待新记录' : '暂无额度记录'}</small>
            )}
          </div>
        );
      })}
    </details>
  );
}

function nextClock(now, reset) {
  const target = new Date(now),
    end = new Date(reset);
  target.setHours(end.getHours(), end.getMinutes(), end.getSeconds(), end.getMilliseconds());
  if (+target <= now) target.setDate(target.getDate() + 1);
  return Math.min(reset, +target);
}

function Track({left, time, minutes, checkpoint, label, reset}) {
  const [hover, setHover] = useState(null);
  const scale = minutes * 600;
  const mark = checkpoint == null ? null : (reset - checkpoint) / scale;
  const clamp = (n) => Math.max(0, Math.min(100, n));
  const pos = (n) => ({left: 'clamp(2px, ' + n + '%, calc(100% - 2px))'});
  const value = hover === 'now' || hover == null ? time : hover === 'mark' ? mark : hover;
  const describe = (n) => date.format(Math.round(reset - n * scale)) + ' · 周期剩余 ' + Number(n.toFixed(1)) + '%';
  function move(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const n = clamp((100 * (e.clientX - box.left)) / box.width);
    const a = Math.abs(time - n),
      b = mark == null ? Infinity : Math.abs(mark - n);
    setHover(Math.min(a, b) * box.width <= 500 ? (a < b ? 'now' : 'mark') : n);
  }
  function key(e) {
    const actions = {
      ArrowLeft: clamp(value - 1),
      ArrowRight: clamp(value + 1),
      Home: 0,
      End: 100,
      Escape: null,
      Enter: mark == null || hover === 'mark' ? 'now' : 'mark',
    };
    if (Object.hasOwn(actions, e.key)) {
      e.preventDefault();
      setHover(actions[e.key]);
    }
  }
  return (
    <div
      className="quota-axis"
      role="slider"
      aria-label={label + '周期剩余时间'}
      aria-valuenow={Number(value.toFixed(2))}
      aria-valuetext={describe(value)}
      tabIndex={0}
      onPointerMove={move}
      onPointerDown={move}
      onPointerLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={key}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible')) setHover('now');
      }}
    >
      <div className="quota-track">
        <i style={{width: left + '%'}} />
        <em style={pos(time)} />
        {mark != null && <em className="checkpoint" style={pos(mark)} />}
        {hover != null && <em className="quota-cursor" style={pos(value)} />}
      </div>
      {hover != null && (
        <div
          role="tooltip"
          className="quota-tip"
          style={{left: 'clamp(var(--half), ' + value + '%, 100% - var(--half))'}}
        >
          {describe(value)}
        </div>
      )}
    </div>
  );
}
