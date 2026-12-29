---
name: ccxt-binance
description: Binance (spot, margin, USD-M and COIN-M futures, options) through CCXT. Covers API keys including RSA and Ed25519, the binanceusdm and binancecoinm classes, symbols per market type, demo trading (spot and futures) and the spot testnet, portfolio margin, supported unified methods, order features and Binance-specific params. Use when the user trades, reads market data or debugs errors on Binance through CCXT in any language.
---

# Binance with CCXT

Binance is one CCXT class, `binance`, covering spot, margin, USD-M futures, COIN-M futures and options. Two subclasses preset the market type: `binanceusdm` (linear swaps and futures) and `binancecoinm` (inverse).

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.binance({
  apiKey: process.env.BINANCE_API_KEY,
  secret: process.env.BINANCE_SECRET,
})
const futures = new ccxt.binanceusdm({
  apiKey: process.env.BINANCE_API_KEY,
  secret: process.env.BINANCE_SECRET,
})
```

```python
import os
import ccxt

exchange = ccxt.binance({
    'apiKey': os.environ['BINANCE_API_KEY'],
    'secret': os.environ['BINANCE_SECRET'],
})
```

- **HMAC keys:** `secret` is the API secret.
- **RSA and Ed25519 keys:** put the private key in PEM form in `secret`. CCXT detects `PRIVATE KEY` in it and signs with RSA or Ed25519 accordingly.
- **Public data** needs no keys.

## Symbols and market types

| Market | Symbol | How to reach it |
|---|---|---|
| Spot | `BTC/USDT` | default (`options.defaultType` is `spot`) |
| USD-M perpetual | `BTC/USDT:USDT` | the symbol itself, or `binanceusdm` |
| COIN-M perpetual | `BTC/USD:BTC` | the symbol itself, or `binancecoinm` |
| Dated future | `BTC/USDT:USDT-<YYMMDD>` | read the exact symbol from `exchange.markets` |

A call that takes a symbol routes by that symbol's market. A call without a symbol (`fetchBalance`, `fetchPositions`, `fetchTickers`, `fetchOpenOrders`) uses `options.defaultType`, so on the plain `binance` class pass `{ type: 'swap' }` (plus `subType: 'inverse'` for COIN-M) or use `binanceusdm` / `binancecoinm`.

## Demo trading and testnet

**Binance supports demo trading**, and it is the recommended way to test: one switch covers spot, USD-M futures and COIN-M futures with simulated funds.

```typescript
const exchange = new ccxt.binance({
  apiKey: process.env.BINANCE_DEMO_API_KEY,
  secret: process.env.BINANCE_DEMO_SECRET,
})
exchange.enableDemoTrading(true)
```

```python
exchange = ccxt.binance({
    'apiKey': os.environ['BINANCE_DEMO_API_KEY'],
    'secret': os.environ['BINANCE_DEMO_SECRET'],
})
exchange.enable_demo_trading(True)
```

- **Keys:** create them in the demo environment (https://demo.binance.com/en/my/settings/api-management). Live keys do not work there, and demo keys do not work on the live API.
- **Call it right after constructing the exchange,** before `loadMarkets()` or any request. It also works on `binanceusdm` and `binancecoinm`, and on the `ccxt.pro` classes.
- **Coverage:** the spot, USD-M (`fapi`) and COIN-M (`dapi`) APIs have demo hosts. Endpoints outside them (the `sapi` wallet and margin endpoints, options) have none.
- **Not with sandbox mode:** calling `enableDemoTrading(true)` while sandbox mode is on throws `NotSupported`.

The older testnet is still there for spot only:

- `setSandboxMode(true)` switches to the **spot** testnet, with spot testnet keys.
- The **futures** testnet is no longer supported: a private futures call in sandbox mode throws `NotSupported`. Use demo trading for futures.

## Gotchas

- **`fetchFundingRate` has no `interval`.** The premium-index response does not carry it. Call `fetchFundingInterval` when you need the settlement interval.
- **Trade ids differ between REST and WebSocket.** `fetchTrades` defaults to aggregate trades, so `id` is the aggregate id; `watchTrades` defaults to the `trade` stream with individual ids. Align them with `params.fetchTradesMethod = 'publicGetTrades'` on REST, or `options.watchTrades.name = 'aggTrade'` on WebSocket.
- **Portfolio margin** accounts need `params.portfolioMargin = true` (alias `papi`) on the calls that support it; see the params below.
- **Timestamp errors** (`-1021`): `options.recvWindow` defaults to 10 seconds. Set `options.adjustForTimeDifference = true` to let CCXT correct for clock drift when it loads markets.
- **Editing a spot order** is a cancel-and-replace on Binance, so it can cancel without replacing if the new order is rejected.

## How to use this skill

- This skill is about Binance specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/binance.ts` and `ts/src/pro/binance.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `binance` |
| Constructors | JS/TS `new ccxt.binance()`, Python `ccxt.binance()`, PHP `new \ccxt\binance()`, Go `ccxt.NewBinance(config)`, Java `new Binance()` |
| WebSocket class | `ccxt.pro.binance` (Go: `ccxtpro.NewBinance`) |
| Credentials | `apiKey`, `secret` |
| Market types | spot, margin, swap, future, option |
| `options.defaultType` | `spot` |
| Sandbox via `setSandboxMode(true)` | yes |
| Demo trading via `enableDemoTrading(true)` | yes |
| Built-in rate limit | one request per 50 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/binance.md), [implicit API](https://docs.ccxt.com/docs/exchanges/binance/implicit-api.md) |
| Exchange API docs | https://developers.binance.com/en |

### Supported unified methods

`has` is `true` for 153 methods and `'emulated'` for 11.

**WebSocket (CCXT Pro):** `cancelAllOrdersWs`, `cancelOrderWs`, `createLimitOrderWs`, `createMarketOrderWs`, `createOrderWs`, `editOrderWs`, `fetchBalanceWs`, `fetchMyTradesWs`, `fetchOHLCVWs`, `fetchOpenOrdersWs`, `fetchOrderBookWs`, `fetchOrderWs`, `fetchOrdersWs`, `fetchPositionForSymbolWs`, `fetchPositionWs`, `fetchPositionsWs`, `fetchTickerWs`, `fetchTradesWs`, `unWatchBidsAsks`, `unWatchMarkPrice`, `unWatchMarkPrices`, `unWatchOHLCV`, `unWatchOHLCVForSymbols`, `unWatchOrderBook`, `unWatchOrderBookForSymbols`, `unWatchTicker`, `unWatchTickers`, `unWatchTrades`, `unWatchTradesForSymbols`, `watchBalance`, `watchBidsAsks`, `watchLiquidations`, `watchLiquidationsForSymbols`, `watchMarkPrice`, `watchMarkPrices`, `watchMyLiquidations`, `watchMyLiquidationsForSymbols`, `watchMyTrades`, `watchOHLCV`, `watchOHLCVForSymbols`, `watchOrderBook`, `watchOrderBookForSymbols`, `watchOrders`, `watchOrdersForSymbols`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`, `watchTradesForSymbols`

**Orders and trades:** `cancelAllOrders`, `cancelOrder`, `cancelOrders`, `createLimitBuyOrder`, `createLimitOrder`, `createLimitSellOrder`, `createMarketBuyOrder`, `createMarketBuyOrderWithCost`, `createMarketOrder`, `createMarketOrderWithCost`, `createMarketSellOrder`, `createMarketSellOrderWithCost`, `createOrder`, `createOrders`, `createPostOnlyOrder`, `createReduceOnlyOrder`, `createStopLimitOrder`, `createStopLossOrder`, `createStopOrder`, `createTakeProfitOrder`, `createTrailingPercentOrder`, `createTriggerOrder`, `editOrder`, `editOrders`, `fetchMyTrades`, `fetchOpenOrder`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`, `fetchOrderTrades`, `fetchOrders`

**Derivatives:** `addMargin`, `fetchADLRank`, `fetchAllGreeks`, `fetchFundingHistory`, `fetchFundingIntervals`, `fetchFundingRate`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchGreeks`, `fetchIndexOHLCV`, `fetchLeverageTiers`, `fetchLeverages`, `fetchLongShortRatioHistory`, `fetchMarginMode`, `fetchMarginModes`, `fetchMarkOHLCV`, `fetchMarkPrice`, `fetchMarkPrices`, `fetchMyLiquidations`, `fetchMySettlementHistory`, `fetchOpenInterest`, `fetchOpenInterestHistory`, `fetchOption`, `fetchPosition`, `fetchPositionADLRank`, `fetchPositionMode`, `fetchPositions`, `fetchPositionsADLRank`, `fetchPositionsRisk`, `fetchPremiumIndexOHLCV`, `fetchSettlementHistory`, `reduceMargin`, `setLeverage`, `setMarginMode`, `setPositionMode`

**Margin and borrowing:** `borrowCrossMargin`, `borrowIsolatedMargin`, `fetchBorrowInterest`, `fetchBorrowRateHistory`, `fetchCrossBorrowRate`, `fetchIsolatedBorrowRates`, `fetchMarginAdjustmentHistory`, `repayCrossMargin`, `repayIsolatedMargin`

**Account and funds:** `createConvertTrade`, `fetchBalance`, `fetchConvertCurrencies`, `fetchConvertQuote`, `fetchConvertTrade`, `fetchConvertTradeHistory`, `fetchDepositAddress`, `fetchDepositWithdrawFees`, `fetchDeposits`, `fetchLedger`, `fetchLedgerEntry`, `fetchTradingFee`, `fetchTradingFees`, `fetchTransactionFees`, `fetchTransfers`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchBidsAsks`, `fetchCurrencies`, `fetchL2OrderBook`, `fetchLastPrices`, `fetchMarkets`, `fetchOHLCV`, `fetchStatus`, `fetchTicker`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchCanceledAndClosedOrders`, `fetchCanceledOrders`, `fetchClosedOrders`, `fetchCurrenciesWs`, `fetchDepositWithdrawFee`, `fetchFundingInterval`, `fetchIsolatedBorrowRate`, `fetchLeverage`, `fetchMarketLeverageTiers`, `fetchTradingLimits`, `fetchTransactionFee`

### Timeframes

`1s`, `1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `8h`, `12h`, `1d`, `3d`, `1w`, `1M`

### Order features

From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.

| | spot | linear swap, linear future | inverse swap, inverse future |
|---|---|---|---|
| trigger orders (`triggerPrice`) | yes | yes | yes |
| `stopLossPrice` / `takeProfitPrice` | yes / yes | yes / yes | yes / yes |
| attached `stopLoss` / `takeProfit` | no | no | no |
| `timeInForce` | IOC, FOK, PO, GTC | IOC, FOK, PO, GTD, GTC | IOC, FOK, PO, GTD, GTC |
| trailing orders | no | yes | yes |
| hedged mode (`hedged`) | no | yes | yes |
| `marginMode` on the order | yes | no | no |
| self-trade prevention | EXPIRE_MAKER, EXPIRE_TAKER, EXPIRE_BOTH, NONE | yes | yes |
| iceberg | yes | no | no |
| market buy by cost | yes | yes | yes |
| market buy needs a price | no | no | no |
| batch orders, max per call | no | 5 | 5 |
| `fetchOHLCV` max candles | 1000 | 500 | 500 |
| `fetchMyTrades` max rows | 1000 | 1000 | 1000 |
| `fetchOpenOrders` max rows | - | 500 | 500 |
| `fetchClosedOrders` max rows | 1000 | 1000 | 1000 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchTicker

- `rolling` (boolean): (spot only) default false, if true, uses the rolling 24 hour ticker endpoint /api/v3/ticker

#### fetchTickers

- `subType` (string): "linear" or "inverse"
- `type` (string): 'spot', 'option', use params["subType"] for swap and future markets

#### fetchOrderBook

- `rpi` (boolean): *future only* set to true to use the RPI endpoint

#### fetchTrades

- `until` (int): only used when fetchTradesMethod is 'publicGetAggTrades', 'fapiPublicGetAggTrades', or 'dapiPublicGetAggTrades'
- `fetchTradesMethod` (int): 'publicGetAggTrades' (spot default), 'fapiPublicGetAggTrades' (swap default), 'dapiPublicGetAggTrades' (future default), 'eapiPublicGetTrades' (option default), 'publicGetTrades', 'fapiPublicGetTrades', 'dapiPublicGetTrades', 'publicGetHistoricalTrades', 'fapiPublicGetHistoricalTrades', 'dapiPublicGetHistoricalTrades'
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `fromId` (int): trade id to fetch from, default gets most recent trades, not used when fetchTradesMethod is 'publicGetTrades', 'fapiPublicGetTrades', 'dapiPublicGetTrades', or 'eapiPublicGetTrades'

#### fetchOHLCV

- `price` (string): "mark" or "index" for mark price and index price candles
- `until` (int): timestamp in ms of the latest candle to fetch
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchFundingRates

- `subType` (string): "linear" or "inverse"

#### fetchFundingRateHistory

- `until` (int): timestamp in ms of the latest funding rate
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `subType` (string): "linear" or "inverse"

#### fetchBalance

- `type` (string): 'spot', 'margin', 'swap', 'future', 'option', 'savings', 'funding' or 'papi', use params.subType 'inverse' for COIN-M
- `marginMode` (string): 'cross' or 'isolated', for margin trading, uses this.options.defaultMarginMode if not passed, defaults to undefined/None/null
- `symbols` (string[]): unified market symbols, only used in isolated margin mode
- `portfolioMargin` (boolean): set to true if you would like to fetch the balance for a portfolio margin account
- `subType` (string): 'linear' or 'inverse'

#### createOrder

- `reduceOnly` (string): for swap and future reduceOnly is a string 'true' or 'false' that cant be sent with close position set to true or in hedge mode. For spot margin and option reduceOnly is a boolean.
- `marginMode` (string): 'cross' or 'isolated', for spot margin trading
- `sor` (boolean): *spot only* whether to use SOR (Smart Order Routing) or not, default is false
- `test` (boolean): *spot only* whether to use the test endpoint or not, default is false
- `trailingPercent` (float): the percent to trail away from the current market price
- `trailingTriggerPrice` (float): the price to trigger a trailing order, default uses the price argument
- `triggerPrice` (float): the price that a trigger order is triggered at
- `stopLossPrice` (float): the price that a stop loss order is triggered at
- `takeProfitPrice` (float): the price that a take profit order is triggered at
- `portfolioMargin` (boolean): set to true if you would like to create an order in a portfolio margin account
- `selfTradePrevention` (string): set unified value for stp, one of NONE, EXPIRE_MAKER, EXPIRE_TAKER or EXPIRE_BOTH
- `icebergAmount` (float): set iceberg amount for limit orders
- `stopLossOrTakeProfit` (string): 'stopLoss' or 'takeProfit', required for spot trailing orders
- `positionSide` (string): *swap and portfolio margin only* "BOTH" for one-way mode, "LONG" for buy side of hedged mode, "SHORT" for sell side of hedged mode
- `hedged` (bool): *swap and portfolio margin only* true for hedged mode, false for one way mode, default is false
- `clientOrderId` (string): the clientOrderId of the order
- `tradingSession` (string): *stock only* required for limit orders, RTH, EXTENDED or 24H, default is 24H

#### cancelOrder

- `portfolioMargin` (boolean): set to true if you would like to cancel an order in a portfolio margin account
- `trigger` (boolean): set to true if you would like to cancel a portfolio margin account conditional order
- `stock` (boolean): set to true if you would like to cancel a tokenized stock order

#### cancelAllOrders

- `marginMode` (string): 'cross' or 'isolated', for spot margin trading
- `portfolioMargin` (boolean): set to true if you would like to cancel orders in a portfolio margin account
- `trigger` (boolean): set to true if you would like to cancel portfolio margin account conditional orders
- `stock` (boolean): set to true if you would like to cancel tokenized stock orders

#### fetchOrder

- `marginMode` (string): 'cross' or 'isolated', for spot margin trading
- `portfolioMargin` (boolean): set to true if you would like to fetch an order in a portfolio margin account
- `trigger` (boolean): set to true if you would like to fetch a trigger or conditional order
- `stock` (boolean): set to true if you would like to fetch tokenized stock orders

#### fetchOpenOrders

- `marginMode` (string): 'cross' or 'isolated', for spot margin trading
- `portfolioMargin` (boolean): set to true if you would like to fetch open orders in the portfolio margin account
- `trigger` (boolean): set to true if you would like to fetch portfolio margin account conditional orders
- `stock` (boolean): set to true if you would like to fetch tokenized stock orders
- `subType` (string): "linear" or "inverse"
- `warnWithoutSymbol` (boolean): whether to warn if symbol is not provided

#### fetchClosedOrders

- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `portfolioMargin` (boolean): set to true if you would like to fetch orders in a portfolio margin account
- `trigger` (boolean): set to true if you would like to fetch portfolio margin account trigger or conditional orders
- `stock` (boolean): set to true if you would like to fetch tokenized stock orders

#### fetchCanceledOrders

- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `portfolioMargin` (boolean): set to true if you would like to fetch orders in a portfolio margin account
- `trigger` (boolean): set to true if you would like to fetch portfolio margin account trigger or conditional orders
- `stock` (boolean): set to true if you would like to fetch tokenized stock orders

#### fetchCanceledAndClosedOrders

- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `portfolioMargin` (boolean): set to true if you would like to fetch orders in a portfolio margin account
- `trigger` (boolean): set to true if you would like to fetch portfolio margin account trigger or conditional orders
- `stock` (boolean): set to true if you would like to fetch tokenized stock orders

#### fetchOrders

- `marginMode` (string): 'cross' or 'isolated', for spot margin trading
- `until` (int): the latest time in ms to fetch orders for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `portfolioMargin` (boolean): set to true if you would like to fetch orders in a portfolio margin account
- `trigger` (boolean): set to true if you would like to fetch portfolio margin account trigger or conditional orders
- `stock` (boolean): set to true if you would like to fetch tokenized stock orders

#### fetchMyTrades

- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `until` (int): the latest time in ms to fetch entries for
- `portfolioMargin` (boolean): set to true if you would like to fetch trades for a portfolio margin account
- `stock` (boolean): set to true if you would like to fetch tokenized stock trades

#### fetchPositions

- `params` (object): extra parameters specific to the exchange API endpoint
- `method` (string): method name to call, "positionRisk", "account" or "option", default is "positionRisk"
- `useV2` (bool): set to true if you want to use the obsolete endpoint, where some more additional fields were provided

#### setLeverage

- `portfolioMargin` (boolean): set to true if you would like to set the leverage for a trading pair in a portfolio margin account

#### setPositionMode

- `portfolioMargin` (boolean): set to true if you would like to set the position mode for a portfolio margin account
- `subType` (string): "linear" or "inverse"

#### transfer

- `type` (string): exchange specific transfer type
- `symbol` (string): the unified symbol, required for isolated margin transfers

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']

#### fetchDeposits

- `fiat` (bool): if true, only fiat deposits will be returned
- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchWithdrawals

- `fiat` (bool): if true, only fiat withdrawals will be returned
- `until` (int): the latest time in ms to fetch withdrawals for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### watchTicker

- `stock` (boolean): set to true to use the stocks aggregated price stream
- `name` (string): stream to use can be ticker or miniTicker

#### watchTickers

- `stock` (boolean): set to true to use the stocks price stream

#### watchOrderBook

- `watchOrderBookRate` (string): the update speed in milliseconds, default is '100', on futures '100', '250' and '500' are available ('250' is the default futures stream, subscribed without a speed suffix), an empty string subscribes to the default stream of the market type

#### watchTrades

- `name` (string): the name of the method to call, 'trade' or 'aggTrade', default is 'trade'

#### watchOHLCV

- `stock` (boolean): set to true to use stocks market streams
- `timezone` (object): if provided, kline intervals are interpreted in that timezone instead of UTC, example '+08:00'

#### watchBalance

- `portfolioMargin` (boolean): set to true if you would like to watch the balance of a portfolio margin account

#### watchOrders

- `stock` (boolean): set to true to use stocks user data streams
- `marginMode` (string): 'cross' or 'isolated', for spot margin
- `portfolioMargin` (boolean): set to true if you would like to watch portfolio margin account orders

#### watchMyTrades

- `portfolioMargin` (boolean): set to true if you would like to watch trades in a portfolio margin account

#### watchPositions

- `portfolioMargin` (boolean): set to true if you would like to watch positions in a portfolio margin account

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (830 here), for example `publicGetAggTrades`, `privatePostOrder`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/binance/implicit-api.md).

<!-- END GENERATED REFERENCE -->
