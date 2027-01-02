import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanChartProps, cleanDrawing, computeIndicator, crossed, dragDrawing, drawingLines, drawingProblem, heikin, type Drawing } from '../src/shared/chart';

const d = (x: Partial<Drawing>) => cleanDrawing(x, 'draw_test', 'user');
const rows = (closes: number[]) => closes.map((c, i) => [i * 60_000, c, c + 1, c - 1, c, 10]);
const last = (kind: any, closes: number[], period?: number) => computeIndicator({ kind, period }, rows(closes)).map((l) => l.values.at(-1)!);

test('a drawing that makes no sense is refused with the reason', () => {
  assert.match(drawingProblem({ kind: 'trend', price: 1, price2: 2, time: 5, time2: 5 })!, /later time2/);
  assert.match(drawingProblem({ kind: 'plan', price: 100, stop: 110, target: 120 })!, /between/);
  assert.equal(drawingProblem({ kind: 'plan', price: 100, stop: 110, target: 80 }), undefined, 'a short');
  assert.match(drawingProblem({ kind: 'level', price: NaN })!, /number/);
  assert.deepEqual(d({ kind: 'level', price: 5, extra: '<script>' } as any), { id: 'draw_test', by: 'user', kind: 'level', price: 5 });
});
test('the prices a drawing stands for', () => {
  const prices = (x: Partial<Drawing>, t = 0) => Object.fromEntries(drawingLines(d(x), t).map((l) => [l.name, l.price]));
  assert.deepEqual(prices({ kind: 'trend', time: 0, price: 100, time2: 10, price2: 110 }, 30), { line: 130 });
  assert.deepEqual(prices({ kind: 'channel', time: 0, price: 100, time2: 10, price2: 110, offset: -20 }, 10), { top: 110, bottom: 90 });
  const fib = prices({ kind: 'fib', time: 0, price: 100, time2: 10, price2: 200 });
  assert.equal(fib['0.5'], 150);
  assert.ok(Math.abs(fib['0.618'] - 138.2) < 1e-9, 'counted back from the end of the move');
});
test('the price going through a sloped line is noticed in both directions, touching from outside once', () => {
  const line = d({ kind: 'trend', time: 0, price: 100, time2: 100, price2: 200 });
  assert.equal(crossed(line, { time: 0, price: 105 }, { time: 10, price: 109 })?.up, false, 'the line rose above a price that rose too');
  assert.equal(crossed(line, { time: 0, price: 95 }, { time: 10, price: 111 })?.up, true);
  assert.equal(crossed(line, { time: 0, price: 105 }, { time: 10, price: 115 }), undefined);
  const zone = d({ kind: 'zone', price: 90, price2: 80 });
  assert.equal(crossed(zone, { time: 0, price: 95 }, { time: 1, price: 85 })?.name, 'top');
  assert.equal(crossed(zone, { time: 0, price: 85 }, { time: 1, price: 87 }), undefined);
});
test('dragging', () => {
  const line = d({ kind: 'trend', time: 10, price: 100, time2: 20, price2: 110 });
  assert.deepEqual(dragDrawing(line, undefined, { time: 10, price: 100 }, { time: 15, price: 105 }), { ...line, time: 15, price: 105, time2: 25, price2: 115 });
  assert.deepEqual(dragDrawing(line, 'a', { time: 10, price: 100 }, { time: 30, price: 90 }), { ...line, time: 20, price: 110, time2: 30, price2: 90 }, 'pulled past the other end');
  const plan = d({ kind: 'plan', time: 1, price: 100, stop: 95, target: 110 });
  assert.equal(dragDrawing(plan, 'stop', { time: 1, price: 95 }, { time: 1, price: 105 }), plan, 'a stop on the wrong side is refused');
});
test('indicators', () => {
  const up = Array.from({ length: 60 }, (_, i) => 100 + i);
  assert.deepEqual(last('sma', up, 3), [158]);
  assert.ok(Math.abs(last('ema', up, 3)[0] - 158) < 1e-6);
  assert.equal(last('rsi', up)[0], 100);
  assert.equal(last('rsi', up.map(() => 5))[0], 50);
  // Wilder's published example, with his first value for 14 days.
  const wilder = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28];
  assert.ok(Math.abs(last('rsi', wilder)[0] - 70.46) < 0.1, String(last('rsi', wilder)));
  assert.ok(Math.abs(last('macd', up)[0] - 7) < 1e-6);
  assert.deepEqual(last('atr', up), [2]);
  const [mid, upper, lower] = last('bollinger', [1, 3, 1, 3], 4);
  assert.deepEqual([mid, upper, lower], [2, 4, 0]);
  assert.equal(computeIndicator({ kind: 'sma', period: 50 }, rows([1, 2])).every((l) => l.values.every((v) => v === undefined)), true);
  assert.deepEqual(heikin([[0, 1, 4, 0, 3, 1], [1, 3, 5, 2, 4, 1]])[1], [1, 2, 5, 2, 3.5, 1]);
});
test('chart settings from outside are checked', () => {
  assert.deepEqual(cleanChartProps({ style: 'evil', scale: 'log', indicators: [{ kind: 'rsi' }, { kind: 'rsi', period: 14 }, { kind: 'x' }, { kind: 'ema', period: 9999 }] }), { scale: 'log', indicators: [{ kind: 'rsi', period: 14 }, { kind: 'ema', period: 400 }] });
  assert.throws(() => cleanChartProps({ timeframe: '__proto__' }), /timeframe/);
});
