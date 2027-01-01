---
name: ccxt-bitget
description: Bitget (spot, margin, USDT and coin-margined futures) through CCXT. Covers API key, secret and passphrase, demo trading, classic and unified (UTA) accounts, symbols, position modes, supported unified methods, order features and Bitget-specific params. Use when the user trades, reads market data or debugs errors on Bitget through CCXT in any language.
---

# Bitget with CCXT

Bitget is one CCXT class, `bitget`, covering spot, margin and futures on both the classic and the unified (UTA) account APIs.

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.bitget({
  apiKey: process.env.BITGET_API_KEY,
  secret: process.env.BITGET_SECRET,
  password: process.env.BITGET_PASSPHRASE,
})
```

```python
import os
import ccxt

exchange = ccxt.bitget({
    'apiKey': os.environ['BITGET_API_KEY'],
    'secret': os.environ['BITGET_SECRET'],
    'password': os.environ['BITGET_PASSPHRASE'],
})
```

- **`password` is the API passphrase** set when the key was created.
- Public data needs no keys.

## Symbols and market types

| Market | Symbol |
|---|---|
| Spot | `BTC/USDT` |
| Linear perpetual (USDT) | `BTC/USDT:USDT` |
| Inverse perpetual | `BTC/USD:BTC` |
| Dated future | read the exact symbol from `exchange.markets` |

`options.defaultType` is `spot` and `options.defaultSubType` is `linear`. Calls without a symbol use them, so pass `{ type: 'swap' }` for futures.

## Demo trading

`setSandboxMode(true)` and `enableDemoTrading(true)` do the same thing on Bitget: CCXT sends the `PAPTRADING: 1` header, and you must use API keys created for demo trading. There is no separate testnet host.

## Gotchas

- **Classic versus unified account.** Many methods accept `params.uta = true` to use the unified trading account endpoints; the default is the classic API. `options.uta` sets it for the whole instance.
- **Position mode affects orders.** In one-way mode pass `params.oneWayMode = true`; in hedge mode pass `params.hedged = true`. Change the mode with `setPositionMode`.
- **Market buys on spot take a cost.** Use `createMarketBuyOrderWithCost`, or pass a price so CCXT can compute the cost (see the order features below).
- **`fetchOrders` is not supported.** Use `fetchOpenOrders` plus `fetchCanceledAndClosedOrders`.

## How to use this skill

- This skill is about Bitget specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/bitget.ts` and `ts/src/pro/bitget.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `bitget` |
| Constructors | JS/TS `new ccxt.bitget()`, Python `ccxt.bitget()`, PHP `new \ccxt\bitget()`, Go `ccxt.NewBitget(config)`, Java `new Bitget()` |
| WebSocket class | `ccxt.pro.bitget` (Go: `ccxtpro.NewBitget`) |
| Credentials | `apiKey`, `secret`, `password` |
| Market types | spot, margin, swap, future |
| `options.defaultType` | `spot` (`defaultSubType`: `linear`) |
| Sandbox via `setSandboxMode(true)` | yes |
| Demo trading via `enableDemoTrading(true)` | yes |
| Built-in rate limit | one request per 50 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/bitget.md), [implicit API](https://docs.ccxt.com/docs/exchanges/bitget/implicit-api.md) |
| Exchange API docs | https://www.bitget.com/docs/uta/Introduction, https://www.bitget.com/docs/classic/Introduction |

### Supported unified methods

`has` is `true` for 96 methods and `'emulated'` for 3.

**WebSocket (CCXT Pro):** `unWatchOHLCV`, `unWatchTrades`, `watchBalance`, `watchBidsAsks`, `watchMyTrades`, `watchOHLCV`, `watchOrderBook`, `watchOrderBookForSymbols`, `watchOrders`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`, `watchTradesForSymbols`

**Orders and trades:** `cancelAllOrders`, `cancelOrder`, `cancelOrders`, `createLimitOrder`, `createMarketBuyOrderWithCost`, `createMarketOrder`, `createOrder`, `createOrderWithTakeProfitAndStopLoss`, `createOrders`, `createPostOnlyOrder`, `createStopLimitOrder`, `createStopLossOrder`, `createStopMarketOrder`, `createStopOrder`, `createTakeProfitOrder`, `createTrailingPercentOrder`, `createTriggerOrder`, `editOrder`, `fetchCanceledAndClosedOrders`, `fetchCanceledOrders`, `fetchClosedOrders`, `fetchMyTrades`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`

**Derivatives:** `addMargin`, `closeAllPositions`, `closePosition`, `fetchFundingHistory`, `fetchFundingInterval`, `fetchFundingIntervals`, `fetchFundingRate`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchIndexOHLCV`, `fetchLeverage`, `fetchLongShortRatioHistory`, `fetchMarginMode`, `fetchMarkOHLCV`, `fetchMarkPrice`, `fetchMarketLeverageTiers`, `fetchMyLiquidations`, `fetchOpenInterest`, `fetchPosition`, `fetchPositions`, `fetchPositionsHistory`, `reduceMargin`, `setLeverage`, `setMarginMode`, `setPositionMode`

**Margin and borrowing:** `borrowCrossMargin`, `borrowIsolatedMargin`, `fetchBorrowInterest`, `fetchCrossBorrowRate`, `fetchIsolatedBorrowRate`, `repayCrossMargin`, `repayIsolatedMargin`

**Account and funds:** `createConvertTrade`, `fetchBalance`, `fetchConvertCurrencies`, `fetchConvertQuote`, `fetchConvertTradeHistory`, `fetchDeposit`, `fetchDepositAddress`, `fetchDepositWithdrawFees`, `fetchDeposits`, `fetchLedger`, `fetchTradingFee`, `fetchTradingFees`, `fetchTransfers`, `fetchWithdrawal`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchCurrencies`, `fetchL2OrderBook`, `fetchMarkets`, `fetchOHLCV`, `fetchTicker`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchCurrenciesWs`, `fetchDepositWithdrawFee`, `fetchPositionHistory`

**Not supported** (common methods that throw `NotSupported` here): `fetchOrders`

### Timeframes

`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `12h`, `1d`, `3d`, `1w`, `1M`

### Order features

From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.

| | spot | linear swap, inverse swap, linear future, inverse future |
|---|---|---|
| trigger orders (`triggerPrice`) | yes | yes |
| `stopLossPrice` / `takeProfitPrice` | yes / yes | yes / yes |
| attached `stopLoss` / `takeProfit` | price | yes |
| `timeInForce` | IOC, FOK, PO, GTC | IOC, FOK, PO, GTC |
| trailing orders | no | yes |
| hedged mode (`hedged`) | no | yes |
| `marginMode` on the order | yes | yes |
| self-trade prevention | no | no |
| iceberg | no | no |
| market buy by cost | yes | no |
| market buy needs a price | yes | no |
| batch orders, max per call | 50 | 50 |
| `fetchOHLCV` max candles | 200 | 200 |
| `fetchMyTrades` max rows | 100 | 100 |
| `fetchOpenOrders` max rows | 100 | 100 |
| `fetchClosedOrders` max rows | 100 | 100 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchTicker

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchTickers

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `stock` (boolean): set to true if you would like to fetch tokenized stock tickers
- `subType` (string): *contract only* 'linear', 'inverse'
- `productType` (string): *contract only* 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES'

#### fetchOrderBook

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchTrades

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `until` (int): *only applies to publicSpotGetV2SpotMarketFillsHistory and publicMixGetV2MixMarketFillsHistory* the latest time in ms to fetch trades for
- `paginate` (boolean): *only applies to publicSpotGetV2SpotMarketFillsHistory and publicMixGetV2MixMarketFillsHistory* default false, when true will automatically paginate by calling this endpoint multiple times

#### fetchOHLCV

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `until` (int): timestamp in ms of the latest candle to fetch
- `useHistoryEndpoint` (boolean): whether to force to use historical endpoint (it has max limit of 200, 100 for uta)
- `useHistoryEndpointForPagination` (boolean): whether to force to use historical endpoint for pagination (default true)
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `price` (string): *swap only* "mark" (to fetch mark price candles) or "index" (to fetch index price candles)

#### fetchFundingRate

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `method` (string): either (default) 'publicMixGetV2MixMarketCurrentFundRate' or 'publicMixGetV2MixMarketFundingTime'

#### fetchFundingRates

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `subType` (string): *contract only* 'linear', 'inverse'
- `productType` (string): *contract only* 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES'
- `method` (string): either (default) 'publicMixGetV2MixMarketTickers' or 'publicMixGetV2MixMarketCurrentFundRate'

#### fetchFundingRateHistory

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchBalance

- `productType` (string): *contract only* 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES'
- `uta` (string): set to true for the unified trading account (uta), defaults to false
- `type` (string): 'funding' to fetch the uta funding-account assets (uta only, classic accounts route funding through 'spot')
- `stock` (boolean): set to true if you would like to fetch tokenized stock account balances

#### createOrder

- `cost` (float): *spot only* how much you want to trade in units of the quote currency, for market buy orders only
- `triggerPrice` (float): *swap only* The price at which a trigger order is triggered at
- `stopLossPrice` (float): *swap only* The price at which a stop loss order is triggered at
- `takeProfitPrice` (float): *swap only* The price at which a take profit order is triggered at
- `takeProfit` (object): *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered (perpetual swap markets only)
- `takeProfit.triggerPrice` (float): *swap only* take profit trigger price
- `stopLoss` (object): *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered (perpetual swap markets only)
- `stopLoss.triggerPrice` (float): *swap only* stop loss trigger price
- `timeInForce` (string): "GTC", "IOC", "FOK", or "PO"
- `marginMode` (string): 'isolated' or 'cross' for spot margin trading
- `loanType` (string): *spot margin only* 'normal', 'autoLoan', 'autoRepay', or 'autoLoanAndRepay' default is 'normal'
- `holdSide` (string): *contract stopLossPrice, takeProfitPrice only* Two-way position: ('long' or 'short'), one-way position: ('buy' or 'sell')
- `stopLoss.price` (float): *swap only* the execution price for a stop loss attached to a trigger order
- `takeProfit.price` (float): *swap only* the execution price for a take profit attached to a trigger order
- `stopLoss.type` (string): *swap only* the type for a stop loss attached to a trigger order, 'fill_price', 'index_price' or 'mark_price', default is 'mark_price'
- `takeProfit.type` (string): *swap only* the type for a take profit attached to a trigger order, 'fill_price', 'index_price' or 'mark_price', default is 'mark_price'
- `trailingPercent` (string): *swap and future only* the percent to trail away from the current market price, rate can not be greater than 10
- `trailingTriggerPrice` (string): *swap and future only* the price to trigger a trailing stop order, default uses the price argument
- `triggerType` (string): *swap and future only* 'fill_price', 'mark_price' or 'index_price'
- `oneWayMode` (boolean): *swap and future only* required to set this to true in one_way_mode and you can leave this as undefined in hedge_mode, can adjust the mode using the setPositionMode() method
- `hedged` (bool): *swap and future only* true for hedged mode, false for one way mode, default is false
- `reduceOnly` (bool): true or false whether the order is reduce-only
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `posSide` (string): *uta only* hedged two-way position side, long or short

#### createOrders

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### editOrder

- `triggerPrice` (float): the price that a trigger order is triggered at
- `stopLossPrice` (float): *swap only* The price at which a stop loss order is triggered at
- `takeProfitPrice` (float): *swap only* The price at which a take profit order is triggered at
- `takeProfit` (object): *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered (perpetual swap markets only)
- `takeProfit.triggerPrice` (float): *swap only* take profit trigger price
- `stopLoss` (object): *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered (perpetual swap markets only)
- `stopLoss.triggerPrice` (float): *swap only* stop loss trigger price
- `stopLoss.price` (float): *swap only* the execution price for a stop loss attached to a trigger order
- `takeProfit.price` (float): *swap only* the execution price for a take profit attached to a trigger order
- `stopLoss.type` (string): *swap only* the type for a stop loss attached to a trigger order, 'fill_price', 'index_price' or 'mark_price', default is 'mark_price'
- `takeProfit.type` (string): *swap only* the type for a take profit attached to a trigger order, 'fill_price', 'index_price' or 'mark_price', default is 'mark_price'
- `trailingPercent` (string): *swap and future only* the percent to trail away from the current market price, rate can not be greater than 10
- `trailingTriggerPrice` (string): *swap and future only* the price to trigger a trailing stop order, default uses the price argument
- `newTriggerType` (string): *swap and future only* 'fill_price', 'mark_price' or 'index_price'
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### cancelOrder

- `marginMode` (string): 'isolated' or 'cross' for spot margin trading
- `trigger` (boolean): set to true for canceling trigger orders
- `planType` (string): *swap only* either profit_plan, loss_plan, normal_plan, pos_profit, pos_loss, moving_plan or track_plan
- `trailing` (boolean): set to true if you want to cancel a trailing order
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `clientOrderId` (string): the clientOrderId of the order, id does not need to be provided if clientOrderId is provided

#### cancelAllOrders

- `marginMode` (string): 'isolated' or 'cross' for spot margin trading
- `trigger` (boolean): *contract only* set to true for canceling trigger orders
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchOrder

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `clientOrderId` (string): the clientOrderId of the order, id does not need to be provided if clientOrderId is provided

#### fetchOpenOrders

- `until` (int): the latest time in ms to fetch orders for
- `planType` (string): *contract stop only* 'normal_plan': average trigger order, 'profit_loss': opened tp/sl orders, 'track_plan': trailing stop order, default is 'normal_plan'
- `trigger` (boolean): set to true for fetching trigger orders
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `isPlan` (string): *swap only* 'plan' for stop orders and 'profit_loss' for tp/sl orders, default is 'plan'
- `trailing` (boolean): set to true if you want to fetch trailing orders
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchClosedOrders

- `until` (int): the latest time in ms to fetch orders for
- `planType` (string): *contract stop only* 'normal_plan': average trigger order, 'profit_loss': opened tp/sl orders, 'track_plan': trailing stop order, default is 'normal_plan'
- `trigger` (boolean): set to true for fetching trigger orders
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `isPlan` (string): *swap only* 'plan' for stop orders and 'profit_loss' for tp/sl orders, default is 'plan'
- `trailing` (boolean): set to true if you want to fetch trailing orders

#### fetchCanceledOrders

- `until` (int): the latest time in ms to fetch orders for
- `planType` (string): *contract stop only* 'normal_plan': average trigger order, 'profit_loss': opened tp/sl orders, 'track_plan': trailing stop order, default is 'normal_plan'
- `trigger` (boolean): set to true for fetching trigger orders
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `isPlan` (string): *swap only* 'plan' for stop orders and 'profit_loss' for tp/sl orders, default is 'plan'
- `trailing` (boolean): set to true if you want to fetch trailing orders

#### fetchCanceledAndClosedOrders

- `until` (int): the latest time in ms to fetch orders for
- `planType` (string): *contract stop only* 'normal_plan': average trigger order, 'profit_loss': opened tp/sl orders, 'track_plan': trailing stop order, default is 'normal_plan'
- `trigger` (boolean): set to true for fetching trigger orders
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `isPlan` (string): *swap only* 'plan' for stop orders and 'profit_loss' for tp/sl orders, default is 'plan'
- `trailing` (boolean): set to true if you want to fetch trailing orders
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchMyTrades

- `until` (int): the latest time in ms to fetch trades for
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchPositions

- `marginCoin` (string): the settle currency of the positions, needs to match the productType
- `productType` (string): 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES'
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `useHistoryEndpoint` (boolean): default false, when true will use the historic endpoint to fetch positions
- `method` (string): either (default) 'privateMixGetV2MixPositionAllPosition', 'privateMixGetV2MixPositionHistoryPosition', or 'privateUtaGetV3PositionCurrentPosition'
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchPosition

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### setLeverage

- `holdSide` (string): *isolated only* position direction, 'long' or 'short'
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `posSide` (boolean): required for uta isolated margin, long or short

#### setPositionMode

- `productType` (string): required if not uta and symbol is undefined: 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES'
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### transfer

- `uta` (boolean): set to true to transfer via the unified trading account v3 endpoint
- `symbol` (string): unified CCXT market symbol, required when transferring to or from an account type that is a leveraged position-by-position account
- `clientOid` (string): custom id

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
- `chain` (string): the blockchain network the withdrawal is taking place on
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchDeposits

- `until` (int): end time in milliseconds
- `idLessThan` (string): *non-uta only* return records with id less than the provided value
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchWithdrawals

- `until` (int): end time in milliseconds
- `idLessThan` (string): *non-uta only* return records with id less than the provided value
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchTicker

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchTickers

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchOrderBook

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchTrades

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchOHLCV

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchBalance

- `type` (str): spot or contract if not provided this.options['defaultType'] is used
- `instType` (string): one of 'SPOT', 'MARGIN', 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES'
- `marginMode` (string): 'isolated' or 'cross' for watching spot margin balances
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `stock` (boolean): set to true for tokenized stock balances, defaults to false

#### watchOrders

- `trigger` (boolean): *contract only* set to true for watching trigger orders
- `marginMode` (string): 'isolated' or 'cross' for watching spot margin orders]
- `type` (string): 'spot', 'swap'
- `subType` (string): 'linear', 'inverse'
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchMyTrades

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### watchPositions

- `instType` (string): one of 'USDT-FUTURES', 'USDC-FUTURES', 'COIN-FUTURES', 'SUSDT-FUTURES', 'SUSDC-FUTURES' or 'SCOIN-FUTURES', default is 'USDT-FUTURES'
- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (802 here), for example `publicCommonGetV2PublicAnnoucements`, `privateBrokerPostBrokerV1AccountSubAddress`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/bitget/implicit-api.md).

<!-- END GENERATED REFERENCE -->
