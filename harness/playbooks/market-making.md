# Quoting both sides of the book to earn the spread

**Edge.** Buy at your bid, sell at your ask, keep the spread minus maker fees. You lose when better-informed traders pick off your old quotes.

This app reacts in about a second. That is too slow for BTC on a major exchange. It can be reasonable on quieter markets with a spread well above twice the maker fee, and on prediction markets. Say this first.

**Rules for the code**
- `book` input, `everySeconds` 1 to 3, `postOnly: true` on every quote.
- Fair price: the mid weighted by the size on each side, `(bid * askSize + ask * bidSize) / (bidSize + askSize)`.
- Skew against inventory: with too much coin, move both quotes down.
- Requote only when fair price moved more than `requoteBps`, to stay within the account's orders-a-minute limit.
- Stop quoting one side at `maxInventoryUsd`, and both when the price moves more than `pausePct` in a minute.
- Metrics: `spreadBps`, `inventoryUsd`, `quotes`.
