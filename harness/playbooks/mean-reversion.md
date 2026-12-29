# Buying dips and selling rallies inside a range

**Edge.** Short-lived overreactions snap back. It wins often and gives back a lot when a real trend starts.

**Rules for the code**
- `candles` input, 5m to 1h.
- Entry: close below the lower band of `bollinger(closes, 20, 2)` with `rsi(closes, 14)` under 30. Exit at the middle band.
- Only trade when the market is flat: skip when `Math.abs(ema(c, 50) / ema(c, 200) - 1)` is above 2%.
- Always have a stop, 1.5 to 2 ATR below entry, and a time limit (24 candles). Never add to a losing position.
- Metrics: `rsi`, `bandPosition`, `regime`.

**Check.** A win rate above 70% with a profit factor near 1 means rare large losses are hiding. Report both.
