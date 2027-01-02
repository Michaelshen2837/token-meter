import {estimateCost} from '../pricing.js';

// Shape-preserving cubic Hermite interpolation. Tangents vanish at local extrema.
// Limit each tangent to keep the Bezier control polygon within the sample range.
export function smoothPath(points) {
  if (!points.length) return '';
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    if (!i) return slope[0];
    if (i === slope.length) return slope[i - 1];
    const a = slope[i - 1],
      b = slope[i];
    if (a * b <= 0) return 0;
    const h = points[i][0] - points[i - 1][0],
      k = points[i + 1][0] - points[i][0];
    const harmonic = (3 * (h + k)) / ((h + 2 * k) / a + (2 * h + k) / b);
    return Math.sign(a) * Math.min(Math.abs(harmonic), 1.5 * Math.abs(a), 1.5 * Math.abs(b));
  });
  let path = 'M' + points[0].join(',');
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [u, v] = points[i],
      dx = (u - x) / 3;
    path += 'C' + [x + dx, y + dx * tangent[i - 1], u - dx, v - dx * tangent[i], u, v].join(',');
  }
  return path;
}

const minute = 60000;
const day = 1440 * minute;
const intervals = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 480, 720];

// Keep short ranges detailed. Prefer half-day boundaries over drifting
// 16-hour samples for month-long ranges, independent of hover buckets.
export function curveStep(data) {
  if (data?.timeline?.calendarDay) return 15 * minute;
  const span = data.end - data.start;
  const target = span / (span <= day ? 96 : 48);
  if (target > day / 2 && span <= 32 * day) return day / 2;
  const minutes = intervals.find((n) => n * minute >= target);
  return minutes ? minutes * minute : Math.ceil(target / day) * day;
}

export function curveRows(data, metric, rates, cumulative = false, step = data && curveStep(data)) {
  if (!data?.timeline) return [];
  const {edges} = data.timeline;
  const rows = [];
  let cursor = 0,
    tokens = 0,
    missing = 0,
    cost = 0,
    i = 0;
  function position(t) {
    while (i + 2 < edges.length && t >= edges[i + 1]) i++;
    return i + (t - edges[i]) / (edges[i + 1] - edges[i]);
  }
  for (let start = data.start; start < data.end; ) {
    let next = start + step;
    if (step >= day) {
      const local = new Date(start);
      next = local.setDate(local.getDate() + step / day);
    }
    const end = Math.min(next, data.end);
    if (!cumulative) tokens = missing = cost = 0;
    while (cursor < data.matches.length && data.matches[cursor][0] < end) {
      const [, , model, input, hit, write, out] = data.matches[cursor++];
      tokens += input + out;
      if (metric === 'cost') {
        const price = estimateCost(rates[model], input, hit, write, out);
        if (price === null) missing += input + out;
        else cost += price;
      }
    }
    const value = metric === 'n' ? tokens : missing && tokens === missing ? null : cost;
    rows.push({start, end, value, missing, index: position(start), position: position(end)});
    start = end;
  }
  return rows;
}
