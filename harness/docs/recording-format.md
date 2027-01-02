# CCXT recording format, version 1

One file holds one market for one UTC hour, in the order things arrived. The app writes these files, and any other source that writes the same format can be replayed by it.

- **File**: gzip of UTF-8 JSON lines. Several gzip members in a row are allowed. Name: `<hour>.jsonl.gz`, such as `2026-12-29T23.jsonl.gz`. The app keeps them in `recordings/<exchange>/<symbol, URL-encoded>/`.
- **Names**: CCXT exchange ids and unified symbols (`BTC/USDT`, `BTC/USDT:USDT`).
- **Times**: milliseconds since 1970 in UTC. Decimals are allowed for finer clocks.
- **Prices and amounts**: JSON numbers with the digits the exchange sent. Amounts are what CCXT returns: base units for spot, contracts for derivatives. `contractSize` converts them.

## First line: the header

```json
{"format":"ccxt-recording","version":1,"exchange":"okx","symbol":"BTC/USDT:USDT","hour":"2026-12-29T23","depth":20,"channels":["book","trades","funding"],"market":{"type":"swap","base":"BTC","quote":"USDT","settle":"USDT","contract":true,"inverse":false,"contractSize":0.01,"taker":0.0005,"maker":0.0002},"source":"ccxt-harness"}
```

`channels` says what was subscribed, so that "no trades" and "trades not recorded" differ. `taker` and `maker` are the standard fees at the time of recording. Readers ignore fields they do not know.

## Every other line: one row, an array

`t` is when the recorder received it, by the recorder's clock. `te` is the exchange's own time, or `null`.

| Row | Meaning |
|---|---|
| `["s", t, te, seq, bids, asks]` | Snapshot. The whole recorded book, best price first, as `[price, amount]`. Replaces everything known before. |
| `["d", t, te, seq, bids, asks]` | Change. Only the levels that changed since the previous row, with their new amount. Amount `0` removes a level. |
| `["t", t, te, id, price, amount, side]` | Public trade. `side` is the taker's: `"b"`, `"s"` or `null`. |
| `["f", t, te, rate, next, mark, hours]` | Funding rate as a fraction, when it is paid, mark price, and hours between payments. `next`, `mark` and `hours` can be `null`. |
| `["g", t, reason]` | Gap. From `t` the market is unknown until the next `s`. |
| `["h", t]` | Nothing changed, and the feed is alive. |

## Rules

1. Rows are in file order with `t` never going down. Order in the file decides ties.
2. `depth` limits each side. Changes are between two views of the best `depth` levels, so a level that drops out of view is removed with amount `0`, and one that comes into view is added.
3. The first book row of a file is an `s`, so every file can be read alone.
4. Write a row at least every 60 seconds. Readers treat more than 90 seconds of silence, or a missing file, as a gap.
5. A dropped connection, a failed checksum or a crossed book is a `g`, followed by an `s` once the book is sound again. Never fill a gap with invented or interpolated rows.
6. Trades sent on connecting that happened before the subscription are left out.
7. Changes less than 100 ms apart may be merged into one, with the `t` of the last. A book row must not be moved past a trade.
8. A finished hour never changes.
