# Format of custom panels: the HTML frame and the desk object

A panel is an HTML fragment (markup, `<style>`, `<script>`) in a sealed frame. It has no network and no storage, unless it uses websites (see below). Use it only for something the built-in widgets cannot show.

Styled already: `body`, `table`, `button`, `input`, `select`, `h1` to `h3`, `canvas`, and the classes `up`, `down`, `muted`. Colors: `var(--bg)`, `--raised`, `--line`, `--text`, `--muted`, `--accent`, `--up`, `--down`. They follow the theme the user has chosen, so use them for everything by default. When the user asks for a look of its own, such as an old green screen or a pink newspaper, write your own colors for that panel: set the background on `body`, and give every text on it enough contrast. If they want the whole app to look like that, use `look_set` instead, and keep the variables in the panel.


Save a new panel without an `id`. `panel_save` returns the id. Use that one, exactly, in `layout_set` as `{"kind": "panel", "props": {"id": "..."}, ...}`, and in `panel_save` when you change the panel later.

A panel is as high as its window: a row is 40 pixels, and the title bar takes about 30. Make the content fit, or let one list inside it scroll. Then check it with `screen_look`.

## The desk object

- `desk.ticker(exchange, symbol, cb)`, `desk.book(exchange, symbol, cb)`, `desk.candles(exchange, symbol, timeframe, cb)`: live. `cb` gets `{ last, bid, ask, changePct, volumeUsd }`, `{ bids: [[price, amount]], asks }`, or `[[time, open, high, low, close, volume]]`.
- `await desk.arbitrage({ symbols, exchanges, sizeUsd })`, `await desk.funding({ exchanges, symbols })`.
- `await desk.accounts()`, `await desk.orders()`, `await desk.strategies()`.
- `await desk.metricHistory(strategyId)` gives `[[time, { name: value }]]`; `desk.onMetric(strategyId, (values, time) => ...)` for new ones.
- `await desk.order({ account, symbol, side, type, amount, price })`: the user approves it in the app before it is sent. It throws if they say no.
- `desk.number(value, digits)`, and `desk.line(canvas, [{ points: [[x, y]], color }])` for a line chart. Give the canvas a height in CSS.

Write prices with `textContent`, not `innerHTML`: market titles come from strangers.

## Websites, video and livestreams

Name every website the panel itself loads from in `sites` of `panel_save`, for example `["youtube.com"]`. If one is new, the app asks the user, and the panel is saved only after a yes. Do not ask in the chat as well. Ask for as few sites as possible, and never put account data into an address or a message to a site.

- Only https and wss. This computer and the home network are never reachable.
- An embedded page loads its own parts by itself. A YouTube player needs only `youtube.com`.
- Many news sites, exchanges and Twitch refuse to be embedded. Then the frame stays empty or shows an error, and no permission changes that. `fetch` works only where the site allows other pages to read it (CORS). News text is better read through an MCP feed window.
- You cannot see whether a video plays. Say what you added and ask the user to tell you if it stays empty.
- YouTube: `<iframe src="https://www.youtube.com/embed/VIDEO_ID?autoplay=1&mute=1" allow="autoplay; encrypted-media" style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>`. For whatever a channel is streaming now: `https://www.youtube.com/embed/live_stream?channel=CHANNEL_ID&autoplay=1&mute=1`. It shows an error while the channel is not live. News channels: Bloomberg `UCIALMKvObZNtJ6AmdCLP7Lg`, Yahoo Finance `UCEAZeUIeJs0IjQiqTCdVSIg`, CNBC `UCrp_UI8XtuYfpiqluWLD7Lw`.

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
