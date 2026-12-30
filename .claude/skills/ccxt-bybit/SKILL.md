---
name: ccxt-bybit
description: Bybit V5 (spot, linear and inverse perpetuals, futures, options) through CCXT. Covers API keys, the swap default market type, unified trading accounts, symbols, testnet and demo trading, supported unified methods, order features and Bybit-specific params. Use when the user trades, reads market data or debugs errors on Bybit through CCXT in any language.
---

# Bybit with CCXT

Bybit is one CCXT class, `bybit`, on the V5 API. Its default market type is **swap**, not spot, which is the most common source of surprises.

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.bybit({
  apiKey: process.env.BYBIT_API_KEY,
  secret: process.env.BYBIT_SECRET,
})
```

```python
import os
import ccxt

exchange = ccxt.bybit({
    'apiKey': os.environ['BYBIT_API_KEY'],
    'secret': os.environ['BYBIT_SECRET'],
})
```

Public data needs no keys.

## Symbols and market types

| Market | Symbol |
|---|---|
| Spot | `BTC/USDT` |
| Linear perpetual (USDT) | `BTC/USDT:USDT` |
| Linear perpetual (USDC) | `BTC/USDC:USDC` |
| Inverse perpetual | `BTC/USD:BTC` |

`options.defaultType` is `swap` and `options.defaultSubType` is `linear`. A call that takes a symbol routes by that symbol. A call **without** a symbol uses the default, so these return linear-swap data unless you say otherwise:

```python
tickers = exchange.fetch_tickers(params={'type': 'spot'})   # spot tickers, keyed 'BTC/USDT'
balance = exchange.fetch_balance({'type': 'spot'})
```

## Testnet and demo trading

- `setSandboxMode(true)` switches to the Bybit testnet, with testnet keys.
- `enableDemoTrading(true)` uses Bybit demo trading with demo keys. It cannot be combined with sandbox mode.

## Gotchas

- **`fetchOrders` is not supported.** Use `fetchOpenOrders` plus `fetchCanceledAndClosedOrders`.
- **`fetchClosedOrders` returns only fully filled orders.** Cancelled and partially-filled-then-cancelled orders come from `fetchCanceledOrders` or `fetchCanceledAndClosedOrders`.
- **`fetchOrder` needs an acknowledgement.** It can only see the account's last 500 orders, so it throws until you pass `params.acknowledged = true`; `fetchOpenOrder` and `fetchClosedOrder` are the alternatives.
- **`fetchTicker` has no `timestamp`.** The single-ticker result leaves `timestamp` and `datetime` undefined. Use the order book or trades when you need an exchange time.
- **Unified accounts.** CCXT detects the account type on first use (`isUnifiedEnabled`) and caches it in `options.enableUnifiedAccount`. On a unified account `setMarginMode` changes the margin mode of the whole account, not of one symbol.
- **Market buys by cost.** `createMarketBuyOrderWithCost` works on spot. Whether a plain market buy takes a base amount or a cost depends on `options.createMarketBuyOrderRequiresPrice`.
- **Raw `category` works but is not unified.** Prefer `params.type` and `params.subType`.

## How to use this skill

- This skill is about Bybit specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/bybit.ts` and `ts/src/pro/bybit.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `bybit` |
| Constructors | JS/TS `new ccxt.bybit()`, Python `ccxt.bybit()`, PHP `new \ccxt\bybit()`, Go `ccxt.NewBybit(config)`, Java `new Bybit()` |
| WebSocket class | `ccxt.pro.bybit` (Go: `ccxtpro.NewBybit`) |
| Credentials | `apiKey`, `secret` |
| Market types | spot, margin, swap, future, option |
| `options.defaultType` | `swap` (`defaultSubType`: `linear`) |
| Sandbox via `setSandboxMode(true)` | yes |
| Demo trading via `enableDemoTrading(true)` | yes |
| Built-in rate limit | one request per 20 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/bybit.md), [implicit API](https://docs.ccxt.com/docs/exchanges/bybit/implicit-api.md) |
| Exchange API docs | https://bybit-exchange.github.io/docs/inverse/, https://bybit-exchange.github.io/docs/linear/, https://github.com/bybit-exchange |

### Supported unified methods

`has` is `true` for 124 methods and `'emulated'` for 5.

**WebSocket (CCXT Pro):** `cancelOrderWs`, `createLimitOrderWs`, `createMarketOrderWs`, `createOrderWs`, `editOrderWs`, `unWatchBidsAsks`, `unWatchMyTrades`, `unWatchOHLCV`, `unWatchOHLCVForSymbols`, `unWatchOrderBook`, `unWatchOrderBookForSymbols`, `unWatchOrders`, `unWatchPositions`, `unWatchTicker`, `unWatchTickers`, `unWatchTrades`, `unWatchTradesForSymbols`, `watchBalance`, `watchBidsAsks`, `watchLiquidations`, `watchMyTrades`, `watchOHLCV`, `watchOHLCVForSymbols`, `watchOrderBook`, `watchOrderBookForSymbols`, `watchOrders`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`, `watchTradesForSymbols`

**Orders and trades:** `cancelAllOrders`, `cancelAllOrdersAfter`, `cancelOrder`, `cancelOrders`, `cancelOrdersForSymbols`, `createLimitOrder`, `createMarketBuyOrderWithCost`, `createMarketOrder`, `createMarketSellOrderWithCost`, `createOrder`, `createOrderWithTakeProfitAndStopLoss`, `createOrders`, `createPostOnlyOrder`, `createReduceOnlyOrder`, `createStopLimitOrder`, `createStopLossOrder`, `createStopMarketOrder`, `createStopOrder`, `createTakeProfitOrder`, `createTrailingAmountOrder`, `createTriggerOrder`, `editOrder`, `editOrders`, `fetchCanceledAndClosedOrders`, `fetchCanceledOrders`, `fetchClosedOrder`, `fetchClosedOrders`, `fetchMyTrades`, `fetchOpenOrder`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`, `fetchOrderTrades`

**Derivatives:** `fetchAllGreeks`, `fetchFundingHistory`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchGreeks`, `fetchIndexOHLCV`, `fetchLeverage`, `fetchLeverageTiers`, `fetchLongShortRatioHistory`, `fetchMarginMode`, `fetchMarkOHLCV`, `fetchMarketLeverageTiers`, `fetchMyLiquidations`, `fetchMySettlementHistory`, `fetchOpenInterest`, `fetchOpenInterestHistory`, `fetchOption`, `fetchOptionChain`, `fetchPosition`, `fetchPositionADLRank`, `fetchPositions`, `fetchPositionsADLRank`, `fetchPositionsHistory`, `fetchPremiumIndexOHLCV`, `fetchSettlementHistory`, `fetchVolatilityHistory`, `setLeverage`, `setMarginMode`, `setPositionMode`

**Margin and borrowing:** `borrowCrossMargin`, `fetchBorrowInterest`, `fetchBorrowRateHistory`, `fetchCrossBorrowRate`, `repayCrossMargin`

**Account and funds:** `createConvertTrade`, `fetchBalance`, `fetchConvertCurrencies`, `fetchConvertQuote`, `fetchConvertTrade`, `fetchConvertTradeHistory`, `fetchDepositAddress`, `fetchDepositAddressesByNetwork`, `fetchDepositWithdrawFees`, `fetchDeposits`, `fetchLedger`, `fetchTradingFee`, `fetchTradingFees`, `fetchTransfers`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchCurrencies`, `fetchL2OrderBook`, `fetchMarkets`, `fetchOHLCV`, `fetchStatus`, `fetchTicker`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchBidsAsks`, `fetchCurrenciesWs`, `fetchDepositWithdrawFee`, `fetchFundingRate`, `fetchPositionHistory`

**Not supported** (common methods that throw `NotSupported` here): `fetchOrders`

### Timeframes

`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `12h`, `1d`, `1w`, `1M`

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
| `marginMode` on the order | no | no |
| self-trade prevention | yes | yes |
| iceberg | no | no |
| market buy by cost | yes | yes |
| market buy needs a price | yes | no |
| batch orders, max per call | 10 | 10 |
| `fetchOHLCV` max candles | 1000 | 1000 |
| `fetchMyTrades` max rows | 100 | 100 |
| `fetchOpenOrders` max rows | 50 | 50 |
| `fetchClosedOrders` max rows | 50 | 50 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchTickers

- `subType` (string): *contract only* 'linear', 'inverse'
- `baseCoin` (string): *option only* base coin, default is 'BTC'

#### fetchTrades

- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']

#### fetchOHLCV

- `until` (int): the latest time in ms to fetch orders for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchFundingRateHistory

- `until` (int): timestamp in ms of the latest funding rate
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchBalance

- `type` (string): wallet type, ['spot', 'swap', 'funding']

#### createOrder

- `timeInForce` (string): "GTC", "IOC", "FOK"
- `postOnly` (bool): true or false whether the order is post-only
- `reduceOnly` (bool): true or false whether the order is reduce-only
- `positionIdx` (string): *contracts only* 0 for one-way mode, 1 buy side of hedged mode, 2 sell side of hedged mode
- `hedged` (bool): *contracts only* true for hedged mode, false for one way mode, default is false
- `isLeverage` (int): *unified spot only* false then spot trading true then margin trading
- `tpslMode` (string): *contract only* 'Full' or 'Partial'
- `mmp` (string): *option only* market maker protection
- `triggerDirection` (string): *contract only* the direction for trigger orders, 'ascending' or 'descending'
- `triggerPrice` (float): The price at which a trigger order is triggered at
- `stopLossPrice` (float): The price at which a stop loss order is triggered at
- `stopLossLimitPrice` (float): The limit price for a stoploss order (only when used in OCO with takeProfitPrice)
- `takeProfitPrice` (float): The price at which a take profit order is triggered at
- `takeProfitLimitPrice` (float): The limit price for a takeprofit order (only when used in OCO combination with stopLossPrice)
- `takeProfit` (object): *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered
- `takeProfit.triggerPrice` (float): take profit trigger price
- `stopLoss` (object): *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered
- `stopLoss.triggerPrice` (float): stop loss trigger price
- `trailingAmount` (string): the quote amount to trail away from the current market price
- `trailingTriggerPrice` (string): the price to trigger a trailing order, default uses the price argument
- `tradingStopEndpoint` (boolean): whether to enforce using the tradingStop (https://bybit-exchange.github.io/docs/v5/position/trading-stop) endpoint, makes difference when submitting single tp/sl order
- `rpiTakerAccess` (boolean): set to true to match a taker order against retail price improvement quotes (https://announcements.bybit.com/en/article/rpi-liquidity-now-available-to-api-taker-orders-bltb943887bfa4c4d17/), supported order combinations: (1) orderType=Market; (2) orderType=Limit with timeInForce=IOC or FOK

#### editOrder

- `clientOrderId` (string): unique client order id
- `triggerPrice` (float): The price that a trigger order is triggered at
- `stopLossPrice` (float): The price that a stop loss order is triggered at
- `takeProfitPrice` (float): The price that a take profit order is triggered at
- `takeProfit` (object): *takeProfit object in params* containing the triggerPrice that the attached take profit order will be triggered
- `takeProfit.triggerPrice` (float): take profit trigger price
- `stopLoss` (object): *stopLoss object in params* containing the triggerPrice that the attached stop loss order will be triggered
- `stopLoss.triggerPrice` (float): stop loss trigger price
- `triggerBy` (string): 'IndexPrice', 'MarkPrice' or 'LastPrice', default is 'LastPrice', required if no initial value for triggerPrice
- `slTriggerBy` (string): 'IndexPrice', 'MarkPrice' or 'LastPrice', default is 'LastPrice', required if no initial value for stopLoss
- `tpTriggerby` (string): 'IndexPrice', 'MarkPrice' or 'LastPrice', default is 'LastPrice', required if no initial value for takeProfit

#### cancelOrder

- `trigger` (boolean): *spot only* whether the order is a trigger order
- `stop` (boolean): alias for trigger
- `orderFilter` (string): *spot only* 'Order' or 'StopOrder' or 'tpslOrder'

#### cancelAllOrders

- `trigger` (boolean): true if trigger order
- `stop` (boolean): alias for trigger
- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `baseCoin` (string): Base coin. Supports linear, inverse & option
- `settleCoin` (string): Settle coin. Supports linear, inverse & option

#### fetchOrder

- `acknowledged` (object): to suppress the warning, set to true

#### fetchOpenOrders

- `trigger` (boolean): set to true for fetching open trigger orders
- `stop` (boolean): alias for trigger
- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `baseCoin` (string): Base coin. Supports linear, inverse & option
- `settleCoin` (string): Settle coin. Supports linear, inverse & option
- `orderFilter` (string): 'Order' or 'StopOrder' or 'tpslOrder'
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchClosedOrders

- `trigger` (boolean): set to true for fetching closed trigger orders
- `stop` (boolean): alias for trigger
- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `orderFilter` (string): 'Order' or 'StopOrder' or 'tpslOrder'
- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchCanceledOrders

- `trigger` (boolean): true if trigger order
- `stop` (boolean): alias for trigger
- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `orderFilter` (string): 'Order' or 'StopOrder' or 'tpslOrder'
- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchCanceledAndClosedOrders

- `trigger` (boolean): set to true for fetching trigger orders
- `stop` (boolean): alias for trigger
- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `orderFilter` (string): 'Order' or 'StopOrder' or 'tpslOrder'
- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchMyTrades

- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchPositions

- `type` (string): market type, ['swap', 'option', 'spot']
- `subType` (string): market subType, ['linear', 'inverse']
- `baseCoin` (string): Base coin. Supports linear, inverse & option
- `settleCoin` (string): Settle coin. Supports linear, inverse & option
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times

#### setLeverage

- `buyLeverage` (string): leverage for buy side
- `sellLeverage` (string): leverage for sell side

#### setMarginMode

- `leverage` (string): the rate of leverage, is required if setting trade mode (symbol)

#### transfer

- `transferId` (string): UUID, which is unique across the platform

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
- `accountType` (string): 'UTA', 'FUND', 'FUND,UTA', and 'SPOT (for classic accounts only)

#### fetchDeposits

- `until` (int): the latest time in ms to fetch deposits for, default = 30 days after since
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `cursor` (string): used for pagination

#### fetchWithdrawals

- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### watchMyTrades

- `unifiedMargin` (boolean): use unified margin account
- `executionFast` (boolean): use fast execution

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (447 here), for example `publicGetContractV3PublicCopytradingSymbolList`, `privatePostAssetV3PrivateTransferInterTransfer`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/bybit/implicit-api.md).

<!-- END GENERATED REFERENCE -->
