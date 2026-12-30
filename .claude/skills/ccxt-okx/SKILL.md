---
name: ccxt-okx
description: OKX V5 (spot, margin, perpetual swaps, futures, options) through CCXT. Covers API key, secret and passphrase, demo trading through sandbox mode, symbols and contract sizes, margin and position modes, supported unified methods, order features and OKX-specific params. Use when the user trades, reads market data or debugs errors on OKX through CCXT in any language.
---

# OKX with CCXT

OKX is one CCXT class, `okx`, on the V5 API. Regional accounts use `okxus` or `myokx`, which are the same adapter on a different host.

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.okx({
  apiKey: process.env.OKX_API_KEY,
  secret: process.env.OKX_SECRET,
  password: process.env.OKX_PASSPHRASE,
})
```

```python
import os
import ccxt

exchange = ccxt.okx({
    'apiKey': os.environ['OKX_API_KEY'],
    'secret': os.environ['OKX_SECRET'],
    'password': os.environ['OKX_PASSPHRASE'],
})
```

- **`password` is the API passphrase** you chose when creating the key, not the account password.
- Public data needs no keys.

## Symbols and market types

| Market | Symbol |
|---|---|
| Spot | `BTC/USDT` |
| Linear perpetual | `BTC/USDT:USDT` |
| Inverse perpetual | `BTC/USD:BTC` |
| Dated future, option | read the exact symbol from `exchange.markets` |

`options.defaultType` is `spot`. Calls without a symbol use it, so pass `{ type: 'swap' }` for derivatives.

**Contract amounts are in contracts.** For swaps and futures the `amount` you send and receive counts contracts; multiply by `market['contractSize']` to get the base quantity.

## Demo trading

`setSandboxMode(true)` turns on OKX demo trading: CCXT sends the `x-simulated-trading` header and you must use API keys created in the demo environment. Do not call `enableDemoTrading(true)` on OKX. It does not throw, but OKX has no demo URLs for it to switch to, so it leaves the instance without API URLs and every later request fails.

## Gotchas

- **`fetchOrders` is not supported.** Combine `fetchOpenOrders`, `fetchClosedOrders` and `fetchCanceledOrders`.
- **Margin mode goes on the order.** Pass `params.marginMode` (`cross` or `isolated`; raw key `tdMode`) for margin and derivative orders.
- **Hedged mode needs a side.** In long/short mode pass `params.hedged = true` (or a raw `posSide`) so CCXT sets the position side.
- **No minimum order value in the market limits.** `market['limits']['cost']['min']` and the price limits are undefined; only the minimum amount is published.
- **Batch orders can partly fail.** `createOrders` returns the rejected rows alongside the accepted ones, and raises only when every order fails.

## How to use this skill

- This skill is about OKX specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/okx.ts` and `ts/src/pro/okx.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `okx` |
| Constructors | JS/TS `new ccxt.okx()`, Python `ccxt.okx()`, PHP `new \ccxt\okx()`, Go `ccxt.NewOkx(config)`, Java `new Okx()` |
| WebSocket class | `ccxt.pro.okx` (Go: `ccxtpro.NewOkx`) |
| Credentials | `apiKey`, `secret`, `password` |
| Market types | spot, margin, swap, future, option |
| `options.defaultType` | `spot` |
| Sandbox via `setSandboxMode(true)` | yes |
| Demo trading via `enableDemoTrading(true)` | no (do not call it: it does not throw, it leaves the instance without API URLs) |
| Built-in rate limit | one request per 110 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/okx.md), [implicit API](https://docs.ccxt.com/docs/exchanges/okx/implicit-api.md) |
| Exchange API docs | https://www.okx.com/docs-v5/en/ |

### Supported unified methods

`has` is `true` for 135 methods and `'emulated'` for 5.

**WebSocket (CCXT Pro):** `cancelAllOrdersWs`, `cancelOrderWs`, `cancelOrdersWs`, `createLimitOrderWs`, `createMarketOrderWs`, `createOrderWs`, `editOrderWs`, `unWatchMarkPrice`, `unWatchMarkPrices`, `unWatchOHLCV`, `unWatchOHLCVForSymbols`, `unWatchOrderBook`, `unWatchOrderBookForSymbols`, `unWatchTicker`, `unWatchTickers`, `unWatchTrades`, `unWatchTradesForSymbols`, `watchBalance`, `watchBidsAsks`, `watchFundingRate`, `watchFundingRates`, `watchLiquidationsForSymbols`, `watchMarkPrice`, `watchMarkPrices`, `watchMyLiquidationsForSymbols`, `watchMyTrades`, `watchOHLCV`, `watchOHLCVForSymbols`, `watchOrderBook`, `watchOrderBookForSymbols`, `watchOrders`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`, `watchTradesForSymbols`

**Orders and trades:** `cancelAllOrdersAfter`, `cancelOrder`, `cancelOrders`, `cancelOrdersForSymbols`, `createLimitOrder`, `createMarketBuyOrderWithCost`, `createMarketOrder`, `createMarketSellOrderWithCost`, `createOrder`, `createOrderWithTakeProfitAndStopLoss`, `createOrders`, `createPostOnlyOrder`, `createReduceOnlyOrder`, `createStopLimitOrder`, `createStopLossOrder`, `createStopMarketOrder`, `createStopOrder`, `createTakeProfitOrder`, `createTrailingPercentOrder`, `createTriggerOrder`, `editOrder`, `editOrders`, `fetchCanceledOrders`, `fetchClosedOrders`, `fetchMyTrades`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`, `fetchOrderTrades`

**Derivatives:** `addMargin`, `closePosition`, `fetchAllGreeks`, `fetchFundingHistory`, `fetchFundingInterval`, `fetchFundingRate`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchGreeks`, `fetchIndexOHLCV`, `fetchLeverage`, `fetchLongShortRatioHistory`, `fetchMarkOHLCV`, `fetchMarkPrice`, `fetchMarkPrices`, `fetchMarketLeverageTiers`, `fetchMySettlementHistory`, `fetchOpenInterest`, `fetchOpenInterestHistory`, `fetchOpenInterests`, `fetchOption`, `fetchOptionChain`, `fetchPosition`, `fetchPositionMode`, `fetchPositions`, `fetchPositionsForSymbol`, `fetchPositionsHistory`, `fetchSettlementHistory`, `fetchUnderlyingAssets`, `reduceMargin`, `setLeverage`, `setMarginMode`, `setPositionMode`

**Margin and borrowing:** `borrowCrossMargin`, `fetchBorrowInterest`, `fetchBorrowRateHistories`, `fetchBorrowRateHistory`, `fetchCrossBorrowRate`, `fetchCrossBorrowRates`, `fetchMarginAdjustmentHistory`, `repayCrossMargin`

**Account and funds:** `createConvertTrade`, `fetchAccounts`, `fetchBalance`, `fetchConvertCurrencies`, `fetchConvertQuote`, `fetchConvertTrade`, `fetchConvertTradeHistory`, `fetchDeposit`, `fetchDepositAddress`, `fetchDepositAddressesByNetwork`, `fetchDepositWithdrawFees`, `fetchDeposits`, `fetchLedger`, `fetchTradingFee`, `fetchTransfer`, `fetchTransfers`, `fetchWithdrawal`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchCurrencies`, `fetchL2OrderBook`, `fetchMarkets`, `fetchOHLCV`, `fetchStatus`, `fetchTicker`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchCurrenciesWs`, `fetchDepositWithdrawFee`, `fetchPositionHistory`, `watchLiquidations`, `watchMyLiquidations`

**Not supported** (common methods that throw `NotSupported` here): `fetchOrders`, `cancelAllOrders`, `fetchTradingFees`

### Timeframes

`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `12h`, `1d`, `1w`, `1M`, `3M`

### Order features

From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.

| | spot | linear swap, inverse swap, linear future, inverse future |
|---|---|---|
| trigger orders (`triggerPrice`) | yes | yes |
| `stopLossPrice` / `takeProfitPrice` | yes / yes | yes / yes |
| attached `stopLoss` / `takeProfit` | price | price |
| `timeInForce` | IOC, FOK, PO, GTC | IOC, FOK, PO, GTC |
| trailing orders | yes | yes |
| hedged mode (`hedged`) | no | yes |
| `marginMode` on the order | yes | yes |
| self-trade prevention | EXPIRE_MAKER, EXPIRE_TAKER, EXPIRE_BOTH | EXPIRE_MAKER, EXPIRE_TAKER, EXPIRE_BOTH |
| iceberg | yes | yes |
| market buy by cost | yes | yes |
| market buy needs a price | no | no |
| batch orders, max per call | 20 | 20 |
| `fetchOHLCV` max candles | 300 | 300 |
| `fetchMyTrades` max rows | 100 | 100 |
| `fetchOpenOrders` max rows | 100 | 100 |
| `fetchClosedOrders` max rows | 100 | 100 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchOrderBook

- `method` (string): 'publicGetMarketBooksFull' or 'publicGetMarketBooks' default is 'publicGetMarketBooks'
- `rpi` (bool): set to true to use the RPI order book, which consolidates organic and retail-price-improvement liquidity, capped at 400 entries

#### fetchTrades

- `method` (string): 'publicGetMarketTrades' or 'publicGetMarketHistoryTrades' default is 'publicGetMarketTrades'
- `paginate` (boolean): *only applies to publicGetMarketHistoryTrades* default false, when true will automatically paginate by calling this endpoint multiple times

#### fetchOHLCV

- `price` (string): "mark" or "index" for mark price and index price candles
- `until` (int): timestamp in ms of the latest candle to fetch
- `type` (string): "Candles" or "HistoryCandles", default is "Candles" for recent candles, "HistoryCandles" for older candles
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchFundingRateHistory

- `until` (int): timestamp in ms of the latest funding rate
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchBalance

- `type` (string): wallet type, ['funding' or 'trading'] default is 'trading'

#### createOrder

- `reduceOnly` (bool): a mark to reduce the position size for margin, swap and future orders
- `postOnly` (bool): true to place a post only order
- `takeProfit` (object): *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered (perpetual swap markets only)
- `takeProfit.triggerPrice` (float): take profit trigger price
- `takeProfit.price` (float): used for take profit limit orders, not used for take profit market price orders
- `takeProfit.type` (string): 'market' or 'limit' used to specify the take profit price type
- `stopLoss` (object): *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered (perpetual swap markets only)
- `stopLoss.triggerPrice` (float): stop loss trigger price
- `stopLoss.price` (float): used for stop loss limit orders, not used for stop loss market price orders
- `stopLoss.type` (string): 'market' or 'limit' used to specify the stop loss price type
- `positionSide` (string): if position mode is one-way: set to 'net', if position mode is hedge-mode: set to 'long' or 'short'
- `trailingPercent` (string): the percent to trail away from the current market price
- `tpOrdKind` (string): 'condition' or 'limit', the default is 'condition'
- `hedged` (bool): *swap and future only* true for hedged mode, false for one way mode
- `marginMode` (string): 'cross' or 'isolated', the default is 'cross'
- `rpiTakerAccess` (bool): true to let a taker order match against retail price improvement liquidity
- `rpiPxRound` (bool): *rpi orders only* true to round the price outward to the nearest placeable non-crossing level
- `selfTradePrevention` (string): set unified value for stp, EXPIRE_MAKER, EXPIRE_TAKER or EXPIRE_BOTH, other values are forwarded as-is, NONE is not supported, not supported for algo orders, and EXPIRE_BOTH is not supported for fok orders

#### editOrder

- `clientOrderId` (string): client order id, uses id if not passed
- `stopLossPrice` (float): stop loss trigger price
- `newSlOrdPx` (float): the stop loss order price, set to stopLossPrice if the type is market
- `newSlTriggerPxType` (string): 'last', 'index' or 'mark' used to specify the stop loss trigger price type, default is 'last'
- `takeProfitPrice` (float): take profit trigger price
- `newTpOrdPx` (float): the take profit order price, set to takeProfitPrice if the type is market
- `newTpTriggerPxType` (string): 'last', 'index' or 'mark' used to specify the take profit trigger price type, default is 'last'
- `stopLoss` (object): *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered
- `stopLoss.triggerPrice` (float): stop loss trigger price
- `stopLoss.price` (float): used for stop loss limit orders, not used for stop loss market price orders
- `stopLoss.type` (string): 'market' or 'limit' used to specify the stop loss price type
- `takeProfit` (object): *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered
- `takeProfit.triggerPrice` (float): take profit trigger price
- `takeProfit.price` (float): used for take profit limit orders, not used for take profit market price orders
- `takeProfit.type` (string): 'market' or 'limit' used to specify the take profit price type
- `newTpOrdKind` (string): 'condition' or 'limit', the default is 'condition'

#### cancelOrder

- `trigger` (boolean): true if trigger orders
- `trailing` (boolean): set to true if you want to cancel a trailing order

#### fetchOrder

- `trigger` (boolean): true if fetching trigger orders

#### fetchOpenOrders

- `trigger` (bool): True if fetching trigger or conditional orders
- `ordType` (string): market, limit, post_only, fok, ioc and stop orders: conditional, oco, trigger, move_order_stop, iceberg, or twap
- `algoId` (string): Algo ID "'433845797218942976'"
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `trailing` (boolean): set to true if you want to fetch trailing orders

#### fetchClosedOrders

- `trigger` (bool): True if fetching trigger or conditional orders
- `ordType` (string): "conditional", "oco", "trigger", "move_order_stop", "iceberg", or "twap"
- `algoId` (string): Algo ID "'433845797218942976'"
- `until` (int): timestamp in ms to fetch orders for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `method` (string): method to be used, either 'privateGetTradeOrdersHistory', 'privateGetTradeOrdersHistoryArchive' or 'privateGetTradeOrdersAlgoHistory' default is 'privateGetTradeOrdersHistory'
- `trailing` (boolean): set to true if you want to fetch trailing orders

#### fetchCanceledOrders

- `trigger` (bool): True if fetching trigger or conditional orders
- `ordType` (string): "conditional", "oco", "trigger", "move_order_stop", "iceberg", or "twap"
- `algoId` (string): Algo ID "'433845797218942976'"
- `until` (int): timestamp in ms to fetch orders for
- `trailing` (boolean): set to true if you want to fetch trailing orders

#### fetchMyTrades

- `until` (int): Timestamp in ms of the latest time to retrieve trades for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchPositions

- `instType` (string): MARGIN, SWAP, FUTURES, OPTION

#### fetchPosition

- `instType` (string): MARGIN, SWAP, FUTURES, OPTION

#### setLeverage

- `marginMode` (string): 'cross' or 'isolated'
- `posSide` (string): 'long' or 'short' or 'net' for isolated margin long/short mode on futures and swap markets, default is 'net'

#### setMarginMode

- `leverage` (int): leverage

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']

#### fetchDeposits

- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchWithdrawals

- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### watchTicker

- `channel` (string): the channel to subscribe to, tickers by default. Can be tickers, sprd-tickers, index-tickers, block-tickers

#### watchTickers

- `channel` (string): the channel to subscribe to, tickers by default. Can be tickers, sprd-tickers, index-tickers, block-tickers

#### watchOrderBook

- `depth` (string): okx order book depth, can be books, books5, books-rpi, books-l2-tbt, books50-l2-tbt, bbo-tbt

#### watchOrders

- `trigger` (bool): true if fetching trigger or conditional orders
- `type` (string): 'spot', 'swap', 'future', 'option', 'ANY', 'SPOT', 'MARGIN', 'SWAP', 'FUTURES' or 'OPTION'
- `marginMode` (string): 'cross' or 'isolated', for automatically setting the type to spot margin

#### watchMyTrades

- `trigger` (bool): true if fetching trigger or conditional trades
- `type` (string): 'spot', 'swap', 'future', 'option', 'ANY', 'SPOT', 'MARGIN', 'SWAP', 'FUTURES' or 'OPTION'
- `marginMode` (string): 'cross' or 'isolated', for automatically setting the type to spot margin

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (474 here), for example `publicGetAssetExchangeList`, `privatePostAccountAccountLevelSwitchPreset`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/okx/implicit-api.md).

<!-- END GENERATED REFERENCE -->
