# Format of custom panels: the HTML frame and the desk object

A panel is an HTML fragment (markup, `<style>`, `<script>`) in a sealed frame. There is no network, no external scripts, fonts or images, and no storage. Use it only for something the built-in widgets cannot show.

Styled already: `body`, `table`, `button`, `input`, `select`, `h1` to `h3`, `canvas`, and the classes `up`, `down`, `muted`. Colors: `var(--bg)`, `--raised`, `--line`, `--text`, `--muted`, `--accent`, `--up`, `--down`. They follow the app's light or dark theme, so do not write your own colors.

## The desk object

- `desk.ticker(exchange, symbol, cb)`, `desk.book(exchange, symbol, cb)`, `desk.candles(exchange, symbol, timeframe, cb)`: live. `cb` gets `{ last, bid, ask, changePct, volumeUsd }`, `{ bids: [[price, amount]], asks }`, or `[[time, open, high, low, close, volume]]`.
- `await desk.arbitrage({ symbols, exchanges, sizeUsd })`, `await desk.funding({ exchanges, symbols })`.
- `await desk.accounts()`, `await desk.orders()`, `await desk.strategies()`.
- `await desk.metricHistory(strategyId)` gives `[[time, { name: value }]]`; `desk.onMetric(strategyId, (values, time) => ...)` for new ones.
- `await desk.order({ account, symbol, side, type, amount, price })`: the user approves it in the app before it is sent. It throws if they say no.
- `desk.number(value, digits)`, and `desk.line(canvas, [{ points: [[x, y]], color }])` for a line chart. Give the canvas a height in CSS.

Write prices with `textContent`, not `innerHTML`: market titles come from strangers.

## Example

```html
<h2>BTC premium, Coinbase over OKX</h2>
<div id="now" style="font-size:26px">…</div>
<canvas id="chart" style="height:140px"></canvas>
<script>
  let a, b; const points = [];
  const draw = () => {
    if (!a || !b) return;
    const bps = (a / b - 1) * 10000;
    points.push([Date.now(), bps]); if (points.length > 600) points.shift();
    const el = document.getElementById('now');
    el.textContent = desk.number(bps, 1) + ' bps';
    el.className = bps >= 0 ? 'up' : 'down';
    desk.line(document.getElementById('chart'), [{ points }]);
  };
  desk.ticker('coinbase', 'BTC/USD', (t) => { a = t.last; draw(); });
  desk.ticker('okx', 'BTC/USDT', (t) => { b = t.last; draw(); });
</script>
```
