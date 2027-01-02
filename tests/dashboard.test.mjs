import test from 'node:test';
import assert from 'node:assert/strict';
import {now, known, expected} from './browser/fixtures.mjs';
import {aggregate, exportRecords} from '../src/panel/aggregate.js';
import {comparisonWindow} from '../src/panel/comparison.js';
import {timeRange} from '../src/panel/ranges.js';
import {
  compact,
  percentage,
  change,
  ranked,
  total,
  hitRate,
  bucketTotal,
  groupHit,
  amount,
} from '../src/panel/presentation.js';

test('known totals: hourly peak, full previous day, same-time deltas, shares and CSV', () => {
  const data = known();
  const range = timeRange('today', now);
  const {prev, curve} = comparisonWindow('today', ...range);
  const read = (span) => aggregate(data, 'today', ...span, '', '');
  const current = read(range),
    previous = read(prev);
  assert.equal(total(current), expected.tokens);
  assert.equal(total(previous), expected.previous);
  assert.equal(total(read(curve)), expected.yesterday);
  assert.equal(change(total(current), total(previous)), '↑ ' + expected.delta);
  for (const key of ['input', 'output', 'cache', 'reason', 'unknown']) assert.equal(current[key], expected[key]);
  assert.equal(current.written, 50000);
  assert.equal(percentage(hitRate(current)), expected.hit);
  assert.equal(current.cost.toFixed(2), expected.cost.toFixed(2));
  assert.equal(previous.cost.toFixed(2), expected.previousCost.toFixed(2));
  const peak = current.buckets.map(bucketTotal);
  assert.equal(Math.max(...peak), expected.peak);
  assert.equal(peak.indexOf(expected.peak), expected.peakHour);
  assert.equal(
    peak.reduce((a, b) => a + b),
    expected.tokens,
  );
  for (const key of ['groups', 'models']) {
    const list = ranked(current[key], 'n', previous[key]);
    assert.equal(list[0].n, expected.top);
    assert.equal(percentage((100 * list[0].n) / total(current)), expected.share);
    assert.equal(
      list.reduce((s, row) => s + row.n, 0),
      expected.tokens,
    );
    assert.equal(ranked(current[key], 'cost').at(-1).missing, expected.unknown);
  }
  assert.equal(ranked(current.groups, 'delta', previous.groups)[0].delta, 350000);
  assert.equal(groupHit(current.groups.get('a')), 75);
  const csv = exportRecords(current.matches, data);
  assert.equal(
    csv.reduce((n, row) => n + row[8], 0),
    expected.tokens,
  );
  assert.equal(csv.at(-1)[9], '');
  assert.equal(csv[1][9], 0);
});

test('compact counts truncate, axes keep a decimal, tiny changes and pricing remain distinct', () => {
  for (const [n, text] of [
    [1284, '1.28K'],
    [999999, '999.99K'],
    [12483291, '12.48M'],
    [1e9, '1B'],
    [900, '900'],
  ])
    assert.equal(compact(n), text);
  assert.equal(compact(2e6, true), '2.0M');
  assert.equal(compact(999999, true), '999.9K');
  assert.equal(percentage(0.003), '<0.1%');
  assert.equal(change(400, 1), '上期 1');
  assert.equal(change(95, 90, 'hit'), '↑ 5.0 个百分点');
  assert.equal(change(null, 40, 'hit'), '—');
  assert.equal(amount(0, 0, 12), '$0.00');
  assert.equal(amount(0, 12, 12), '待定价');
  assert.match(amount(1, 10, 12), /仅已定价/);
});

import {heatScale} from '../src/panel/insights.js';
import {intervals, plotTicks, tickLabel} from '../src/panel/plot.js';

test('heat scale keeps zero distinct and separates similar active days', () => {
  const sample = [0, 500, 500, 520, 555, 564, 575, 592, 601, 9000];
  const {level, max} = heatScale(sample.map((tokens) => ({tokens})));
  assert.equal(max, 9000);
  assert.equal(level(0), 0);
  assert.equal(new Set(sample.map(level)).size, 5);
  assert.deepEqual(sample.map(level), sample.map(level).sort());
});

test('chart labels and cumulative series agree with partial pricing and never draw the future', () => {
  const r = aggregate(known(), 'today', ...timeRange('today', now), '', '');
  for (const metric of ['n', 'cost']) {
    const points = intervals(r, metric, true);
    assert.equal(points.length, 19);
    assert.equal(points.at(-1).end, now);
    assert.equal(points.at(-1).partial, true);
    assert.ok(Math.abs(points.at(-1).value - (metric === 'n' ? expected.tokens : expected.cost)) < 1e-12);
  }
  assert.equal(intervals(r, 'cost')[15].value, null);
  assert.equal(intervals(r, 'cost')[8].value, 3.1);
  for (const expense of [true, false])
    for (const max of [0.0001, 0.08, 1, 12, 3774, 999999, 10000000, 42896541254]) {
      const ticks = plotTicks(max, expense);
      assert.ok(ticks.at(-1) >= max);
      assert.equal(ticks[0], 0);
      assert.equal(new Set(ticks.map((v) => tickLabel(v, expense))).size, ticks.length);
    }
});

import {heatWindow} from '../src/panel/ranges.js';
test('long heatmaps page by calendar days with no gaps, dropped partial hours or overlapping edges', () => {
  const start = +new Date(2024, 1, 29, 12),
    end = +new Date(2026, 11, 30, 18, 12);
  let stop = end,
    cells = 0;
  const {pages} = heatWindow(start, end);
  for (let i = 0; i < pages; i++) {
    const p = heatWindow(start, end, i);
    assert.equal(p.end, stop);
    stop = p.start;
    const count = heatWindow(p.start, p.end).pages;
    assert.equal(count, 1);
    cells++;
  }
  assert.equal(stop, start);
  assert.equal(cells, 10);
  assert.deepEqual(heatWindow(start, start + 1, 100), {start, end: start + 1, pages: 1, page: 0});
});

import {smoothPath, curveRows, curveStep} from '../src/panel/curve.js';
test('cubic paths interpolate samples without overshoot on peaks, flats or short final intervals', () => {
  const points = [
    [0, 0],
    [1, 3],
    [2, 3],
    [3, 10],
    [4, 0],
    [4.0001, 9],
    [4.01, 12],
  ];
  const segments = smoothPath(points).split('C').slice(1);
  assert.equal(segments.length, points.length - 1);
  for (const [i, segment] of segments.entries()) {
    const [, a, , b, x, y] = segment.split(',').map(Number);
    assert.deepEqual([x, y], points[i + 1]);
    const values = [points[i][1], a, b, y];
    assert.deepEqual(
      values,
      [...values].sort((a, b) => (y >= points[i][1] ? a - b : b - a)),
    );
  }
  assert.equal(smoothPath([[2, 3]]), 'M2,3');
});
test('fifteen minute samples count actual events and reconcile both cumulative endpoints', () => {
  const usage = known(),
    r = aggregate(usage, 'today', ...timeRange('today', now), '', '');
  const rows = curveRows(r, 'n', usage.rates, true);
  assert.equal(rows[32].value, 650000);
  assert.equal(rows[34].value, 650000);
  assert.equal(rows[35].value, 750000);
  assert.equal(rows.at(-1).end, now);
  assert.equal(rows.at(-1).value, total(r));
  assert.equal(curveRows(r, 'cost', usage.rates, true).at(-1).value, r.cost);
});

test('adaptive curves preserve totals, cutoff and independent hover intervals', () => {
  const usage = known();
  for (const [hours, minutes] of [[1, 1], [24, 15], [168, 240], [720, 720], [2160, 2880], [8760, 11520]]) {
    const data = aggregate(usage, 'custom', now - hours * 3600000, now, '', '');
    assert.equal(curveStep(data), minutes * 60000);
    const rows = curveRows(data, 'n', usage.rates);
    assert.ok(rows.length <= (hours <= 24 ? 97 : 64));
    assert.equal(rows.at(-1).end, now);
    assert.equal(rows.reduce((sum, r) => sum + r.value, 0), total(data));
    assert.equal(curveRows(data, 'cost', usage.rates, true).at(-1).value, data.cost);
    if (hours === 168) assert.equal(data.buckets.length, 8);
  }
});
