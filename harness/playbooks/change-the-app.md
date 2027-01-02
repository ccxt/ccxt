# Change the app itself: themes, layouts, sidebar, top bar, shortcuts, and sharing them

CCXT Harness keeps its look and layout as plain files. Change a file and the app follows within two seconds. No restart, no build.

If you are an agent outside the app: this file is `AGENTS.md` in the folder you are in. Edit the files directly. After a change, wait three seconds and look for `PROBLEMS.txt` in this folder. If it is there, it says which file the app could not use and why. The app keeps the last version that worked, and removes `PROBLEMS.txt` when everything is right again.

If you are the AI inside the app: use `app_files` for `settings.json`, `keys.json`, `layouts/` and `themes/`, `layout_set` for the windows of a workspace, and `panel_save` for panels. You get the answer at once.

```
AGENTS.md             this guide. The app writes it again with each version
settings.json         which theme and layout are in use
keys.json             keyboard shortcuts
themes/<name>.json    colors, font and surface
layouts/<name>.json   sidebar, top bar and chat
workspaces/<name>.json  the windows of each workspace
panels/<name>.html    windows of your own, in HTML
shared/               files made with Share, to give to someone
```

File names use lowercase letters, digits and dashes, and start with a letter. To try something, copy a file under a new name and choose it in `settings.json`, so the old one stays.

Not here, on purpose: exchange keys, accounts and their limits, which websites panels may reach, and trading itself. Only the user changes those, in the app. Do not look for them elsewhere on the computer.

## settings.json

```json
{ "theme": "midnight", "layout": "main" }
```

`theme` is `dark`, `light`, `system`, or the name of a file in `themes`. `layout` is the name of a file in `layouts`.

## layouts

```json
{
  "name": "Trader",
  "sidebar": {
    "show": true, "side": "left", "width": 260,
    "items": [
      "workspaces",
      { "widget": "watchlist", "title": "Watchlist", "props": { "markets": [{ "exchange": "okx", "symbol": "BTC/USDT" }] } },
      { "widget": "portfolio", "title": "Accounts" },
      "space",
      "logo"
    ]
  },
  "top": { "items": ["totals", "space", "decisions", "alerts", "update", "journal", "settings", "halt"] },
  "chat": { "side": "right", "size": 372 }
}
```

- `sidebar`: `side` is `left` or `right`, `width` 150 to 460. `show: false` hides it.
- Items for the sidebar and the top bar: `workspaces` (a list, or tabs in the top bar), `totals` (value of all accounts), `decisions` (what waits for the user), `alerts`, `update`, `journal`, `settings`, `halt`, `chat` (shows and hides the chat), `logo`, `space` (pushes what follows to the end). Each once, `space` as often as you like.
- Only the sidebar takes windows: `{ "widget", "title", "props", "height" }`. Kinds: `book` {exchange, symbol}, `watchlist` {markets: [{exchange, symbol}]}, `arbitrage` {symbols, exchanges, sizeUsd}, `funding` {exchanges, symbols}, `portfolio`, `orders`, `equity`, `strategy` {id}, `metric` {strategy, keys}, `news` {query}, `prediction` {exchange, outcomes}, `watches`, `note` {markdown}, `panel` {id}. `book`, `equity`, `metric` and `panel` need a `height`. The others are as tall as what they hold: leave `height` out for them, unless a long list has to stay short and scroll. Below 230 wide, tables get cramped.
- `chat`: `side` is `left`, `right` or `bottom`. `size` is its width, or its height at the bottom, 200 to 720.
- `workspaces`, `decisions`, `settings` and `halt` always stay within reach. If a layout leaves one out, the app puts it in the top bar.

## themes

```json
{
  "name": "Midnight", "dark": true, "font": "standard", "corners": "round", "surface": "flat",
  "colors": { "back": "#0a0b1e", "bg": "#11132b", "raised": "#1c1f42", "line": "#2d3163", "text": "#e8e9ff", "muted": "#9a9fd1", "accent": "#9d8cff", "onAccent": "#0c0826", "up": "#4fd6b0", "down": "#ff7d92" }
}
```

- `font`: `standard`, `mono` or `pixel`. `corners`: `round` or `square`. `surface`: `flat`, `blocks` (pixel textures and beveled buttons) or `scanlines` (an old monitor).
- `back` is the window, the sidebar and inputs. `bg` is windows and chat. `raised` is buttons. `onAccent` is text on `accent`. `up` and `down` are gains and losses.
- Contrast is checked, so that prices and approvals stay readable: `text` needs 4.5 on `back`, `bg` and `raised`, `onAccent` 4.5 on `accent`, `muted` 3.5 on `back` and `bg`, and `accent`, `up` and `down` 3 on `bg`. `down` also needs 3 on `back`. `up` and `down` must be easy to tell apart.
- There is no CSS, by design: a theme from a stranger must not be able to hide a warning.

## keys.json

One line per action, such as `"journal": "mod+shift+j"`. `mod` is Command on a Mac and Ctrl elsewhere. Others are `ctrl`, `alt` and `shift`. `""` switches one off. Every shortcut needs `mod`, `ctrl` or `alt`, except F1 to F12, and no two may be the same. Copy, paste, undo, quit, close, reload and zoom belong to the system.

Actions: `new-workspace`, `next-workspace`, `previous-workspace`, `workspace-1` to `workspace-9`, `write` (to the chat box), `sidebar`, `chat`, `journal`, `settings`, `next-theme`, `next-layout`, `halt` (stops all trading, off at first). Approving an order and resuming after a halt have no shortcut.

## workspaces

One file for each workspace that has windows: `{ "name": "...", "widgets": [{ "id", "kind", "title", "props", "x", "y", "w", "h" }] }`, on a grid 12 columns wide, where a row is 40 pixels. About 22 rows fit in a window of 1560 by 960, and fewer in a smaller one.

- The app writes these files too, whenever a window is moved. Read one again right before you change it.
- Keep the `id` of a window that stays. Leave it out for a new one.
- A new file makes a new workspace. Deleting a file does not close a workspace, because its chat and strategies are not in the file. Close it in the app.
- Kinds: those of the sidebar, plus `chart` {exchange, symbol, timeframe}, `ticket` {exchange, symbol, account}, `compare` {markets, timeframe}, `feed` {server, tool, arguments}, `recordings` and `journal` {days}. Symbols are written as in CCXT, such as `BTC/USDT` or `BTC/USDT:USDT` for the perpetual.

## panels

An HTML fragment with its own `<style>` and `<script>`, shown in a sealed frame. It starts with its title, and with the websites it needs, if any:

```html
<!-- title: BTC price -->
<!-- sites: youtube.com -->
<div id="now" style="font-size:40px"></div>
<script>
  desk.ticker('okx', 'BTC/USDT', (t) => { document.getElementById('now').textContent = desk.number(t.last, 1); });
</script>
```

The name of the file is the id for `{ "kind": "panel", "props": { "id": "btc-price" } }`. Live data comes from the `desk` object: `desk.ticker(exchange, symbol, cb)` with `{ last, bid, ask, changePct, volumeUsd }`, `desk.book(exchange, symbol, cb)` with `{ bids, asks }`, `desk.candles(exchange, symbol, timeframe, cb)` with `[[time, open, high, low, close, volume]]`, `await desk.accounts()`, `await desk.orders()`, and `await desk.order({ account, symbol, side, type, amount, price })`, which the user approves in the app each time. Colors come from the theme: `var(--bg)`, `--raised`, `--line`, `--text`, `--muted`, `--accent`, `--up`, `--down`.

A panel has no internet access until the user allows a website in the app. Naming it here is needed but not enough. Write text that comes from outside with `textContent`, never `innerHTML`.

## Sharing

In the app: Settings, Look and layout, Share. It puts the theme, the layout, the shortcuts and the windows of a workspace into one file in `shared/`. Accounts, strategies, notes and connectors stay out. Taking over a file from someone else happens on the same page, where the user sees what is inside first.
