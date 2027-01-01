---
name: ccxt-hyperliquid
description: Hyperliquid (perpetuals and spot on a decentralized exchange) through CCXT. Covers wallet address and private key, API (agent) wallets, reading any address without keys, USDC-settled symbols, HIP-3 markets, testnet, market-order slippage, builder fee, vaults and sub-accounts, supported unified methods, order features and Hyperliquid-specific params. Use when the user trades, reads market data or debugs errors on Hyperliquid through CCXT in any language.
---

# Hyperliquid with CCXT

Hyperliquid is a decentralized exchange, so there are no API keys: requests are signed with a wallet. It is one CCXT class, `hyperliquid`, and its default market type is **swap**.

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.hyperliquid({
  walletAddress: process.env.HYPERLIQUID_WALLET_ADDRESS,
  privateKey: process.env.HYPERLIQUID_PRIVATE_KEY,
})
```

```python
import os
import ccxt

exchange = ccxt.hyperliquid({
    'walletAddress': os.environ['HYPERLIQUID_WALLET_ADDRESS'],
    'privateKey': os.environ['HYPERLIQUID_PRIVATE_KEY'],
})
```

- **`walletAddress`** is the address of the account that holds the funds and positions.
- **`privateKey`** signs orders. It can be the key of an API (agent) wallet approved for that account, in which case `walletAddress` stays the main account's address, not the agent's.
- **Reading needs no private key.** Market data is public, and account reads (`fetchBalance`, `fetchPositions`, `fetchOpenOrders`, `fetchMyTrades`) work for any address: set `walletAddress`, or pass `params.user = '0x...'`.

## Symbols and market types

| Market | Symbol |
|---|---|
| Perpetual | `BTC/USDC:USDC` |
| Spot | `<BASE>/USDC`, for example `PURR/USDC` |

Everything settles in USDC, so `BTC/USDT:USDT` does not exist here. Bridged spot assets are renamed to their common code (`UBTC` becomes `BTC`, `UETH` becomes `ETH`), so read symbols from `exchange.markets`.

`loadMarkets()` loads spot, perpetuals and HIP-3 (builder-deployed) markets by default; narrow it with `options.fetchMarkets.types`, for example `['swap']`.

## Testnet

`setSandboxMode(true)` switches to the Hyperliquid testnet. Use a wallet funded on testnet.

## Gotchas

- **`last` is the mid price.** The ticker has no last-trade field, so `last` and `close` carry the mid, and `timestamp` is undefined. Use `markPrice`, or `fetchTrades`, when the distinction matters.
- **Market orders need a price.** Hyperliquid has no true market order: CCXT sends an aggressive limit at `price` plus or minus the slippage, so pass the current price. Slippage defaults to 5% (`options.defaultSlippage`, or `params.slippage` per order).
- **An IOC order that matches nothing raises `InvalidOrder`** instead of returning a cancelled order.
- **Builder fee.** CCXT attaches its builder to orders, with `options.builderFee` on by default. Set `options.builderFee = false` to keep the attribution at a 0% fee.
- **Funding is hourly.** `fetchFundingRate` reports `interval: '1h'`; annualize accordingly when comparing with eight-hour venues.
- **Vaults and sub-accounts.** Pass `params.vaultAddress` or `params.subAccountAddress` to act for them.
- **`cancelOrders` returns no ids.** Keep the ids you sent.

## How to use this skill

- This skill is about Hyperliquid specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/hyperliquid.ts` and `ts/src/pro/hyperliquid.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `hyperliquid` |
| Constructors | JS/TS `new ccxt.hyperliquid()`, Python `ccxt.hyperliquid()`, PHP `new \ccxt\hyperliquid()`, Go `ccxt.NewHyperliquid(config)`, Java `new Hyperliquid()` |
| WebSocket class | `ccxt.pro.hyperliquid` (Go: `ccxtpro.NewHyperliquid`) |
| Credentials | `privateKey`, `walletAddress` |
| Market types | spot, swap |
| `options.defaultType` | `swap` |
| Sandbox via `setSandboxMode(true)` | yes |
| Demo trading via `enableDemoTrading(true)` | no (do not call it: it does not throw, it leaves the instance without API URLs) |
| Built-in rate limit | one request per 50 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/hyperliquid.md), [implicit API](https://docs.ccxt.com/docs/exchanges/hyperliquid/implicit-api.md) |
| Exchange API docs | https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api |

### Supported unified methods

`has` is `true` for 85 methods and `'emulated'` for 4.

**WebSocket (CCXT Pro):** `cancelOrderWs`, `cancelOrdersWs`, `createLimitOrderWs`, `createMarketOrderWs`, `createOrderWs`, `createOrdersWs`, `editOrderWs`, `unWatchBalance`, `unWatchBidsAsks`, `unWatchMyTrades`, `unWatchOHLCV`, `unWatchOrderBook`, `unWatchOrders`, `unWatchPositions`, `unWatchTicker`, `unWatchTickers`, `unWatchTrades`, `watchBalance`, `watchBidsAsks`, `watchMyLiquidations`, `watchMyLiquidationsForSymbols`, `watchMyTrades`, `watchOHLCV`, `watchOrderBook`, `watchOrders`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`

**Orders and trades:** `cancelAllOrdersAfter`, `cancelOrder`, `cancelOrders`, `cancelOrdersForSymbols`, `createLimitOrder`, `createMarketOrder`, `createOrder`, `createOrderWithTakeProfitAndStopLoss`, `createOrders`, `createReduceOnlyOrder`, `createStopOrder`, `createTriggerOrder`, `editOrder`, `editOrders`, `fetchCanceledAndClosedOrders`, `fetchCanceledOrders`, `fetchClosedOrders`, `fetchMyTrades`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`, `fetchOrders`

**Derivatives:** `addMargin`, `fetchFundingHistory`, `fetchFundingRate`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchLeverage`, `fetchLeverageTiers`, `fetchMyLiquidations`, `fetchOpenInterest`, `fetchOpenInterests`, `fetchPosition`, `fetchPositions`, `reduceMargin`, `setLeverage`, `setMarginMode`

**Margin and borrowing:** `fetchBorrowInterest`, `fetchCrossBorrowRate`, `fetchCrossBorrowRates`

**Account and funds:** `fetchAccounts`, `fetchBalance`, `fetchDeposits`, `fetchLedger`, `fetchTradingFee`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchCurrencies`, `fetchL2OrderBook`, `fetchMarkets`, `fetchOHLCV`, `fetchStatus`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchCurrenciesWs`, `fetchDepositWithdrawFee`, `fetchMarketLeverageTiers`, `fetchTicker`

**Not supported** (common methods that throw `NotSupported` here): `cancelAllOrders`, `createMarketBuyOrderWithCost`, `setPositionMode`, `fetchTradingFees`, `fetchDepositAddress`, `watchOrderBookForSymbols`, `watchTradesForSymbols`

### Timeframes

`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `8h`, `12h`, `1d`, `3d`, `1w`, `1M`

### Order features

From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.

| | spot | linear swap, inverse swap |
|---|---|---|
| trigger orders (`triggerPrice`) | no | no |
| `stopLossPrice` / `takeProfitPrice` | no / no | yes / yes |
| attached `stopLoss` / `takeProfit` | triggerPrice, type, price | no |
| `timeInForce` | IOC, PO, GTC | IOC, PO, GTC |
| trailing orders | no | yes |
| hedged mode (`hedged`) | no | no |
| `marginMode` on the order | no | no |
| self-trade prevention | no | no |
| iceberg | no | no |
| market buy by cost | no | no |
| market buy needs a price | yes | yes |
| batch orders, max per call | 1000 | 1000 |
| `fetchOHLCV` max candles | 5000 | 5000 |
| `fetchMyTrades` max rows | 2000 | 2000 |
| `fetchOpenOrders` max rows | 2000 | 2000 |
| `fetchClosedOrders` max rows | 2000 | 2000 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchTickers

- `type` (string): 'spot' or 'swap', by default fetches both
- `hip3` (boolean): set to true to fetch hip3 markets only

#### fetchTrades

- `until` (int): timestamp in ms of the latest trade, user trades only
- `address` (string): wallet address that made trades
- `user` (string): wallet address that made trades
- `subAccountAddress` (string): sub account user address
- `method` (string): 'userFills' (the default with a user address) or 'recentTrades' (the default without one), recentTrades returns the market's last trades of all users, since and limit are applied to them on the client side

#### fetchOHLCV

- `until` (int): timestamp in ms of the latest candle to fetch

#### fetchFundingRates

- `dex` (string): perp dex name for hip3 markets, eg: 'xyz', inferred from the symbols if not provided
- `method` (string): 'metaAndAssetCtxs' (default) for the current funding rates, or 'predictedFundings' for the predicted rate and time of the next funding, only available for the main dex, the predictions for other venues are in info

#### fetchFundingRateHistory

- `until` (int): timestamp in ms of the latest funding rate

#### fetchBalance

- `user` (string): user address, will default to this.walletAddress if not provided
- `type` (string): wallet type, ['spot', 'swap'], defaults to swap
- `marginMode` (string): 'cross' or 'isolated', for margin trading, uses this.options.defaultMarginMode if not passed, defaults to undefined/None/null
- `dex` (string): for hip3 markets, the dex name, eg: 'xyz'
- `subAccountAddress` (string): sub account user address
- `enableUnifiedMargin` (boolean): enable unified margin, CCXT tries to auto-detects this value but you can override it

#### createOrder

- `timeInForce` (string): 'Gtc', 'Ioc', 'Alo'
- `postOnly` (bool): true or false whether the order is post-only
- `reduceOnly` (bool): true or false whether the order is reduce-only
- `triggerPrice` (float): The price at which a trigger order is triggered at
- `clientOrderId` (string): client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
- `slippage` (string): the slippage for market order
- `vaultAddress` (string): the vault address for order
- `subAccountAddress` (string): sub account user address
- `priorityFee` (int): the order priority fee rate in units of 1e-8 (10000 = 1 bp), only for IOC orders (market orders included) or post-only orders that are not reduce-only, paid in HYPE from the undelegated staking balance
- `trailingPercent` (float): *swap only* the percent to trail away from the best mark price, the order is sent as a native trailing stop that executes as a market order
- `trailingAmount` (float): *swap only* the quote amount to trail away from the best mark price, the order is sent as a native trailing stop that executes as a market order
- `trailingTriggerPrice` (float): *swap only* the mark price at which a trailing order starts tracking, tracking starts immediately if omitted
- `expiresAfter` (int): timestamp in ms after which the request is rejected by the exchange

#### createOrders

- `priorityFee` (int): the order priority fee rate in units of 1e-8 (10000 = 1 bp) applied to the whole request, only when every order is IOC (market orders included) or every order is post-only and not reduce-only, paid in HYPE from the undelegated staking balance
- `expiresAfter` (int): timestamp in ms after which the request is rejected by the exchange

#### editOrder

- `timeInForce` (string): 'Gtc', 'Ioc', 'Alo'
- `postOnly` (bool): true or false whether the order is post-only
- `reduceOnly` (bool): true or false whether the order is reduce-only
- `triggerPrice` (float): The price at which a trigger order is triggered at
- `clientOrderId` (string): client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
- `vaultAddress` (string): the vault address for order
- `subAccountAddress` (string): sub account user address
- `expiresAfter` (int): timestamp in ms after which the request is rejected by the exchange

#### cancelOrder

- `clientOrderId` (string): client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
- `vaultAddress` (string): the vault address for order
- `subAccountAddress` (string): sub account user address
- `twap` (boolean): whether the order to cancel is a twap order, (default is false)
- `fast` (boolean): whether to send the cancel with the fast flag, rejected for trigger orders, prioritized in the mempool in a future network upgrade, (default is false)
- `expiresAfter` (int): timestamp in ms after which the request is rejected by the exchange

#### fetchOrder

- `clientOrderId` (string): client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
- `user` (string): user address, will default to this.walletAddress if not provided
- `subAccountAddress` (string): sub account user address

#### fetchOpenOrders

- `user` (string): user address, will default to this.walletAddress if not provided
- `method` (string): 'openOrders' or 'frontendOpenOrders' default is 'frontendOpenOrders'
- `subAccountAddress` (string): sub account user address
- `dex` (string): perp dex name. default is null

#### fetchClosedOrders

- `user` (string): user address, will default to this.walletAddress if not provided

#### fetchCanceledOrders

- `user` (string): user address, will default to this.walletAddress if not provided

#### fetchCanceledAndClosedOrders

- `user` (string): user address, will default to this.walletAddress if not provided

#### fetchOrders

- `user` (string): user address, will default to this.walletAddress if not provided
- `subAccountAddress` (string): sub account user address
- `dex` (string): perp dex name. default is null

#### fetchMyTrades

- `until` (int): timestamp in ms of the latest trade
- `subAccountAddress` (string): sub account user address
- `twap` (boolean): set to true to fetch the fills of twap orders instead, the exchange returns the 2000 most recent ones and ignores since and until

#### fetchPositions

- `user` (string): user address, will default to this.walletAddress if not provided
- `subAccountAddress` (string): sub account user address
- `dex` (string): perp dex name, eg: XYZ

#### fetchPosition

- `user` (string): user address, will default to this.walletAddress if not provided

#### setLeverage

- `marginMode` (string): margin mode must be either [isolated, cross], default is cross
- `expiresAfter` (int): timestamp in ms after which the request is rejected by the exchange

#### setMarginMode

- `leverage` (string): the rate of leverage, is required if setting trade mode (symbol)
- `vaultAddress` (string): the vault address
- `subAccountAddress` (string): sub account user address
- `expiresAfter` (int): timestamp in ms after which the request is rejected by the exchange

#### transfer

- `vaultAddress` (string): spot <> swap only, moves the balance inside this vault or sub-account instead of the main account
- `type` (string): main <> sub-account only, 'spot' moves the spot ledger instead of the perp ledger
- `method` (string): main <> sub-account only, 'sendAsset' forces the unified-account route, 'subAccountTransfer' forces the legacy sub-account actions; defaults to sendAsset when the account abstraction is unifiedAccount
- `enableUnifiedMargin` (boolean): main <> sub-account only, skips the abstraction lookup and states whether the account is unified
- `sourceDex` (string): sendAsset only, perp dex to move from, '' for the default USDC perp dex or 'spot', defaults to 'spot'
- `destinationDex` (string): sendAsset only, perp dex to move to, '' for the default USDC perp dex or 'spot', defaults to 'spot'
- `user` (string): sendAsset only, the master wallet address, defaults to walletAddress

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
- `vaultAddress` (string): vault address withdraw from

#### fetchDeposits

- `until` (int): the latest time in ms to fetch withdrawals for
- `subAccountAddress` (string): sub account user address
- `vaultAddress` (string): vault address

#### fetchWithdrawals

- `until` (int): the latest time in ms to fetch withdrawals for
- `subAccountAddress` (string): sub account user address
- `vaultAddress` (string): vault address

#### watchTickers

- `dex` (string): for hip3 tokens subscription, eg: 'xyz' or 'flx`, if symbols are provided we will infer it from the first symbol's market

#### watchBalance

- `dex` (string): for hip3 tokens subscription, eg: 'xyz' or 'flx'

#### watchOrders

- `user` (string): user address, will default to this.walletAddress if not provided

#### watchMyTrades

- `user` (string): user address, will default to this.walletAddress if not provided

#### watchPositions

- `dex` (string): for hip3 tokens subscription, eg: 'xyz' or 'flx`, if symbols are provided we will infer it from the first symbol's market

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (2 here), for example `privatePostExchange`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/hyperliquid/implicit-api.md).

<!-- END GENERATED REFERENCE -->
