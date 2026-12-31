---
name: ccxt-kucoin
description: KuCoin (spot, margin and futures) through CCXT. Covers API key, secret and passphrase, the missing sandbox, account types, high-frequency accounts, symbols and contract sizes, supported unified methods, order features and KuCoin-specific params. Use when the user trades, reads market data or debugs errors on KuCoin through CCXT in any language.
---

# KuCoin with CCXT

KuCoin is one CCXT class, `kucoin`, covering spot, margin and futures. `kucoinfutures` is a subclass kept for code that targets futures only.

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.kucoin({
  apiKey: process.env.KUCOIN_API_KEY,
  secret: process.env.KUCOIN_SECRET,
  password: process.env.KUCOIN_PASSPHRASE,
})
```

```python
import os
import ccxt

exchange = ccxt.kucoin({
    'apiKey': os.environ['KUCOIN_API_KEY'],
    'secret': os.environ['KUCOIN_SECRET'],
    'password': os.environ['KUCOIN_PASSPHRASE'],
})
```

- **`password` is the API passphrase** set when the key was created.
- CCXT always signs as API key version 2 (`KC-API-KEY-VERSION: 2`).
- Public data needs no keys.

## Symbols and market types

| Market | Symbol |
|---|---|
| Spot | `BTC/USDT` |
| Linear perpetual | `BTC/USDT:USDT` |
| Inverse perpetual | `BTC/USD:BTC` |

**Futures amounts are in contracts.** Multiply by `market['contractSize']` to get the base quantity.

`fetchBalance` reads one account at a time, chosen with `params.type`:

| `params.type` | KuCoin account |
|---|---|
| `spot` (default) | trade |
| `main` or `funding` | main (funding) |
| `margin`, `isolated` | margin, isolated margin |
| `swap` or `future` | futures (contract) |

## No sandbox

KuCoin has no testnet in CCXT (`features.spot.sandbox` is false). Do not call `setSandboxMode(true)`: it does not throw, but it leaves the instance without API URLs, so later requests fail. To validate an order without placing it, pass `params.test = true` to `createOrder`.

## Gotchas

- **`createOrder` returns only the id.** The response has no status or fill, so `status` and `filled` are undefined. Call `fetchOrder` to read them.
- **High-frequency accounts.** CCXT checks whether the account is migrated to HF and stores it in `options.hf`; pass `params.hf` to force either path on the calls that accept it.

## How to use this skill

- This skill is about KuCoin specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/kucoin.ts` and `ts/src/pro/kucoin.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `kucoin` |
| Constructors | JS/TS `new ccxt.kucoin()`, Python `ccxt.kucoin()`, PHP `new \ccxt\kucoin()`, Go `ccxt.NewKucoin(config)`, Java `new Kucoin()` |
| WebSocket class | `ccxt.pro.kucoin` (Go: `ccxtpro.NewKucoin`) |
| Credentials | `apiKey`, `secret`, `password` |
| Market types | spot, margin, swap, future |
| `options.defaultType` | not set |
| Sandbox via `setSandboxMode(true)` | no (`features.<type>.sandbox` is false) |
| Demo trading via `enableDemoTrading(true)` | no (do not call it: it does not throw, it leaves the instance without API URLs) |
| Built-in rate limit | one request per 7.5 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/kucoin.md), [implicit API](https://docs.ccxt.com/docs/exchanges/kucoin/implicit-api.md) |
| Exchange API docs | https://docs.kucoin.com |

### Supported unified methods

`has` is `true` for 111 methods and `'emulated'` for 1.

**WebSocket (CCXT Pro):** `unWatchFundingRate`, `unWatchMarkPrice`, `unWatchOHLCV`, `unWatchOrderBook`, `unWatchTicker`, `unWatchTrades`, `unWatchTradesForSymbols`, `watchBalance`, `watchBidsAsks`, `watchFundingRate`, `watchMarkPrice`, `watchMyTrades`, `watchOHLCV`, `watchOrderBook`, `watchOrderBookForSymbols`, `watchOrders`, `watchPosition`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`, `watchTradesForSymbols`

**Orders and trades:** `cancelAllOrders`, `cancelOrder`, `cancelOrders`, `createLimitOrder`, `createMarketBuyOrderWithCost`, `createMarketOrder`, `createMarketOrderWithCost`, `createMarketSellOrderWithCost`, `createOrder`, `createOrderWithTakeProfitAndStopLoss`, `createOrders`, `createPostOnlyOrder`, `createStopLimitOrder`, `createStopLossOrder`, `createStopMarketOrder`, `createStopOrder`, `createTakeProfitOrder`, `createTriggerOrder`, `editOrder`, `fetchClosedOrders`, `fetchMyTrades`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`, `fetchOrderTrades`, `fetchOrdersByStatus`

**Derivatives:** `addMargin`, `closePosition`, `fetchFundingHistory`, `fetchFundingInterval`, `fetchFundingRate`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchIndexOHLCV`, `fetchLeverage`, `fetchLeverageTiers`, `fetchMarginMode`, `fetchMarkOHLCV`, `fetchMarkPrice`, `fetchMarkPrices`, `fetchMarketLeverageTiers`, `fetchOpenInterest`, `fetchOpenInterestHistory`, `fetchOpenInterests`, `fetchPosition`, `fetchPositionADLRank`, `fetchPositionHistory`, `fetchPositionMode`, `fetchPositions`, `fetchPositionsADLRank`, `fetchPositionsHistory`, `fetchPremiumIndexOHLCV`, `reduceMargin`, `setLeverage`, `setMarginMode`, `setPositionMode`

**Margin and borrowing:** `borrowCrossMargin`, `borrowIsolatedMargin`, `fetchBorrowInterest`, `fetchBorrowRateHistories`, `fetchBorrowRateHistory`, `fetchCrossBorrowRate`, `repayCrossMargin`, `repayIsolatedMargin`

**Account and funds:** `createDepositAddress`, `fetchAccounts`, `fetchBalance`, `fetchDepositAddress`, `fetchDepositAddressesByNetwork`, `fetchDepositWithdrawFee`, `fetchDepositWithdrawFees`, `fetchDeposits`, `fetchLedger`, `fetchTradingFee`, `fetchTransactionFee`, `fetchTransfers`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchCurrencies`, `fetchL2OrderBook`, `fetchL3OrderBook`, `fetchMarkets`, `fetchOHLCV`, `fetchStatus`, `fetchTicker`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchCurrenciesWs`

**Not supported** (common methods that throw `NotSupported` here): `fetchOrders`, `fetchCanceledOrders`, `fetchTradingFees`

### Timeframes

`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `8h`, `12h`, `1d`, `1w`, `1M`

### Order features

From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.

| | spot | linear swap, inverse swap, linear future, inverse future |
|---|---|---|
| trigger orders (`triggerPrice`) | yes | yes |
| `stopLossPrice` / `takeProfitPrice` | yes / yes | yes / yes |
| attached `stopLoss` / `takeProfit` | no | price |
| `timeInForce` | IOC, FOK, PO, GTD, GTC | IOC, PO, GTC |
| trailing orders | no | no |
| hedged mode (`hedged`) | no | no |
| `marginMode` on the order | yes | yes |
| self-trade prevention | yes | yes |
| iceberg | yes | yes |
| market buy by cost | yes | yes |
| market buy needs a price | no | no |
| batch orders, max per call | 5 | 20 |
| `fetchOHLCV` max candles | 1500 | 500 |
| `fetchMyTrades` max rows | - | 1000 |
| `fetchOpenOrders` max rows | 500 | 1000 |
| `fetchClosedOrders` max rows | 500 | 1000 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchTicker

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchTickers

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `type` (string): spot or swap (default is spot)
- `method` (string): *swap only* the method to use, futuresPublicGetContractsActive or futuresPublicGetAllTickers (default is futuresPublicGetContractsActive)

#### fetchOrderBook

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false, the uta orderbook endpoint is public

#### fetchTrades

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false

#### fetchOHLCV

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchFundingRate

- `uta` (boolean): set to true for the unified trading account (uta)

#### fetchFundingRates

- `productType` (string): filter by USDT-FUTURES, USDC-FUTURES or COIN-FUTURES
- `symbol` (string): exchange-specific contract id (e.g. XBTUSDTM), overrides productType when provided

#### fetchFundingRateHistory

- `until` (int): end time in ms
- `uta` (boolean): set to true for the unified trading account (uta), defaults to true

#### fetchBalance

- `marginMode` (object): 'cross' or 'isolated', margin type for fetching margin balance
- `type` (object): extra parameters specific to the exchange API endpoint
- `hf` (object): *default if false* if true, the result includes the balance of the high frequency account
- `uta` (boolean): set to true for the unified trading account (uta) endpoint, defaults to false

#### createOrder

- `uta` (boolean): set to true for the unified trading account (uta) endpoint, defaults to false

#### editOrder

- `clientOrderId` (string): client order id, defaults to id if not passed

#### cancelOrder

- `type` (string): 'spot' or 'swap', used if symbol is not provided (default is 'spot')
- `marginMode` (string): *spot only* 'cross' or 'isolated'
- `uta` (boolean): true for cancelling order with unified account endpoint (default is false)

#### cancelAllOrders

- `type` (string): 'spot' or 'swap', used if symbol is not provided (default is 'spot')
- `marginMode` (string): *spot only* 'cross' or 'isolated'
- `uta` (boolean): true for cancelling orders with unified account endpoint (default is false)

#### fetchOrder

- `type` (string): 'spot' or 'swap', used if symbol is not provided (default is 'spot')
- `uta` (bool): true if fetching an order with uta endpoint (default is false)

#### fetchOpenOrders

- `until` (int): end time in ms
- `trigger` (bool): true if fetching trigger orders
- `side` (string): buy or sell
- `type` (string): limit, market, limit_stop or market_stop
- `tradeType` (string): TRADE for spot trading, MARGIN_TRADE for Margin Trading
- `currentPage` (int): *trigger orders only* current page
- `orderIds` (string): *trigger orders only* comma separated order ID list
- `hf` (bool): false, // true for hf order
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchClosedOrders

- `until` (int): end time in ms
- `side` (string): buy or sell
- `type` (string): limit, market, limit_stop or market_stop
- `tradeType` (string): TRADE for spot trading, MARGIN_TRADE for Margin Trading
- `trigger` (bool): True if fetching a trigger order
- `hf` (bool): false, // true for hf order
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchMyTrades

- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `type` (string): 'spot' or 'swap', used if symbol is not provided (default is 'spot')

#### fetchPositions

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `pageSize` (integer): *uta only* page size for the uta endpoint (default 50, max 200)
- `pageNumber` (integer): *uta only* page number for the uta endpoint (default 1)

#### fetchPosition

- `uta` (boolean): set to true for the unified trading account (uta), defaults to false
- `pageSize` (integer): *uta only* page size for the uta endpoint (default 50, max 200)
- `pageNumber` (integer): *uta only* page number for the uta endpoint (default 1)

#### setLeverage

- `uta` (boolean): set to true for the unified trading account (uta)
- `marginMode` (string): *spot non-uta only* 'cross' or 'isolated' default is 'cross'
- `code` (string): *uta margin only* the unified currency code for the margin to set the leverage for

#### transfer

- `uta` (boolean): set to true for the unified trading account (uta) endpoint, defaults to false

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']

#### fetchDeposits

- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): *main account only* default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `accountType` (string): 'main' or 'contract' (default is 'main')

#### fetchWithdrawals

- `until` (int): the latest time in ms to fetch entries for
- `paginate` (boolean): *main account only* default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `accountType` (string): 'main' or 'contract' (default is 'main')

#### watchTicker

- `uta` (boolean): set to true for the unified trading account (uta), default is false

#### watchTickers

- `method` (string): *spot markets only* either '/market/snapshot' or '/market/ticker' default is '/market/ticker'
- `uta` (boolean): set to true for the unified trading account (uta), default is false

#### watchOrderBook

- `uta` (boolean): set to true for the unified trading account (uta), default is false
- `method` (string): either '/market/level2' or '/spotMarket/level2Depth5' or '/spotMarket/level2Depth50' default is '/market/level2'

#### watchTrades

- `uta` (boolean): set to true for the unified trading account (uta), default is false

#### watchOHLCV

- `uta` (boolean): set to true for the unified trading account (uta), default is false

#### watchBalance

- `uta` (boolean): set to true for the unified trading account (uta)
- `type` (string): *classic (non-uta) account only* 'spot' or 'swap' (default is 'spot')

#### watchOrders

- `uta` (boolean): set to true for the unified trading account (uta)
- `trigger` (boolean): trigger orders are watched if true
- `type` (string): 'spot' or 'swap' (default is 'spot' if symbol is not provided)

#### watchMyTrades

- `uta` (boolean): set to true for the unified trading account (uta)
- `method` (string): *classic (non-uta) account only* '/spotMarket/tradeOrders' or '/spot/tradeFills' or '/contractMarket/tradeOrders', default is '/spotMarket/tradeOrders'

#### watchPositions

- `uta` (boolean): set to true for the unified trading account (uta)

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (362 here), for example `publicGetAnnouncements`, `privatePostAccountsInnerTransfer`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/kucoin/implicit-api.md).

<!-- END GENERATED REFERENCE -->
