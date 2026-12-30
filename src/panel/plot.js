import {bucketTotal, unpriced, compact, money} from './presentation.js';
import {trendPoints, axisTicks, clock} from './timeline.js';

export function intervals(data, metric, cumulative = false) {
  if (!data?.timeline) return [];
  const {timeline, buckets, end} = data;
  const expense = metric === 'cost';
  const points = cumulative ? trendPoints(timeline, buckets, end, metric) : null;
  const rows = [];
  for (const [index, bucket] of buckets.entries()) {
    const start = timeline.edges[index],
      next = timeline.edges[index + 1];
    if (start >= end) break;
    const stop = Math.min(end, next);
    const tokens = bucketTotal(bucket),
      pending = unpriced(tokens, bucket.missing);
    const value = cumulative ? points[index + 1].value : expense ? (pending ? null : bucket.cost) : tokens;
    rows.push({
      index,
      bucket,
      start,
      end: stop,
      tokens,
      value,
      missing: cumulative ? points[index + 1].missing : bucket.missing,
      position: index + (stop - start) / (next - start),
      partial: stop < next,
    });
  }
  return rows;
}
export function plotTicks(max, expense = false) {
  if (!(max > 0)) return [0, expense ? 0.01 : 1];
  const raw = max / 4,
    power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 4, 5, 10].map((factor) => factor * power).find((value) => value >= raw);
  const unit = expense ? Math.max(1, Math.ceil(step * 100)) / 100 : Math.ceil(step);
  return Array.from({length: Math.ceil(max / unit) + 1}, (_, i) => Number((unit * i).toPrecision(13)));
}
export const tickLabel = (n, expense) =>
  expense ? (n >= 1000 ? '$' + compact(n, true) : money(n)) : compact(n, true);
export function timeTicks(timeline, width, count, compare) {
  if (compare && !timeline.calendarDay) {
    const steps = Math.min(count, Math.max(1, Math.floor(width / 105)), 6);
    const grouped = timeline.edges.some((t, i) => i > 0 && t - timeline.edges[i - 1] > 25 * 3600000);
    const unit = grouped ? '段' : timeline.daily ? '天' : '小时';
    return Array.from({length: steps + 1}, (_, i) => {
      const pos = Math.round((i * count) / steps);
      return {
        position: pos / count,
        label: pos === 0 ? '开始' : pos === count ? '结束' : '第 ' + (pos + 1) + ' ' + unit,
      };
    });
  }
  if (timeline.calendarDay) {
    if (count !== 24) {
      const steps = Math.max(1, Math.min(6, Math.floor(width / 85)));
      return Array.from({length: steps + 1}, (_, i) => {
        const pos = Math.round((count * i) / steps);
        return {position: pos / count, label: pos === count ? '24:00' : clock(timeline.edges[pos])};
      });
    }
    const step = width < 125 ? 24 : width < 200 ? 12 : width < 300 ? 8 : width < 430 ? 6 : width < 700 ? 4 : 3;
    return Array.from({length: 24 / step + 1}, (_, i) => ({
      position: (i * step) / 24,
      label: String(i * step).padStart(2, '0') + ':00',
    }));
  }
  // Year-crossing labels can include year, date and local time.
  const long = new Date(timeline.start).getFullYear() !== new Date(timeline.end - 1).getFullYear();
  return axisTicks(timeline, long ? width * 0.64 : width);
}
