
<a name="gate" id="gate"></a>

## gate{docsify-ignore}
**Kind**: global class  
**Extends**: <code>Exchange</code>  

* [loadUnifiedStatus](#loadunifiedstatus)
* [fetchTime](#fetchtime)
* [fetchMarkets](#fetchmarkets)
* [fetchCurrencies](#fetchcurrencies)
* [fetchFundingRate](#fetchfundingrate)
* [fetchFundingRates](#fetchfundingrates)
* [fetchDepositAddressesByNetwork](#fetchdepositaddressesbynetwork)
* [fetchDepositAddress](#fetchdepositaddress)
* [fetchTradingFee](#fetchtradingfee)
* [fetchTradingFees](#fetchtradingfees)
* [fetchTransactionFees](#fetchtransactionfees)
* [fetchDepositWithdrawFees](#fetchdepositwithdrawfees)
* [fetchFundingHistory](#fetchfundinghistory)
* [fetchOrderBook](#fetchorderbook)
* [fetchTicker](#fetchticker)
* [fetchTickers](#fetchtickers)
* [fetchBalance](#fetchbalance)
* [fetchOHLCV](#fetchohlcv)
* [fetchFundingRateHistory](#fetchfundingratehistory)
* [fetchTrades](#fetchtrades)
* [fetchOrderTrades](#fetchordertrades)
* [fetchMyTrades](#fetchmytrades)
* [fetchDeposits](#fetchdeposits)
* [fetchWithdrawals](#fetchwithdrawals)
* [withdraw](#withdraw)
* [createOrder](#createorder)
* [createOrders](#createorders)
* [createMarketBuyOrderWithCost](#createmarketbuyorderwithcost)
* [editOrder](#editorder)
* [editOrders](#editorders)
* [fetchOrder](#fetchorder)
* [fetchOpenOrders](#fetchopenorders)
* [fetchClosedOrders](#fetchclosedorders)
* [fetchCanceledAndClosedOrders](#fetchcanceledandclosedorders)
* [fetchCanceledOrders](#fetchcanceledorders)
* [cancelOrder](#cancelorder)
* [cancelOrders](#cancelorders)
* [cancelOrdersForSymbols](#cancelordersforsymbols)
* [cancelAllOrders](#cancelallorders)
* [transfer](#transfer)
* [setLeverage](#setleverage)
* [fetchPosition](#fetchposition)
* [fetchPositions](#fetchpositions)
* [fetchLeverageTiers](#fetchleveragetiers)
* [fetchMarketLeverageTiers](#fetchmarketleveragetiers)
* [repayIsolatedMargin](#repayisolatedmargin)
* [repayCrossMargin](#repaycrossmargin)
* [borrowIsolatedMargin](#borrowisolatedmargin)
* [borrowCrossMargin](#borrowcrossmargin)
* [fetchBorrowInterest](#fetchborrowinterest)
* [reduceMargin](#reducemargin)
* [addMargin](#addmargin)
* [fetchOpenInterestHistory](#fetchopeninteresthistory)
* [fetchSettlementHistory](#fetchsettlementhistory)
* [fetchMySettlementHistory](#fetchmysettlementhistory)
* [fetchLedger](#fetchledger)
* [setPositionMode](#setpositionmode)
* [fetchUnderlyingAssets](#fetchunderlyingassets)
* [fetchLiquidations](#fetchliquidations)
* [fetchMyLiquidations](#fetchmyliquidations)
* [fetchGreeks](#fetchgreeks)
* [closePosition](#closeposition)
* [fetchLeverage](#fetchleverage)
* [fetchLeverages](#fetchleverages)
* [fetchOption](#fetchoption)
* [fetchOptionChain](#fetchoptionchain)
* [fetchPositionsHistory](#fetchpositionshistory)

<a name="loadUnifiedStatus" id="loadunifiedstatus"></a>

### loadUnifiedStatus{docsify-ignore}
returns unifiedAccount so the user can check if the unified account is enabled

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>boolean</code> - true or false if the enabled unified account is enabled or not and sets the unifiedAccount option if it is undefined

**See**: https://www.gate.com/docs/developers/apiv4/#retrieve-user-account-information  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.loadUnifiedStatus (params?)
```


<a name="fetchTime" id="fetchtime"></a>

### fetchTime{docsify-ignore}
fetches the current integer timestamp in milliseconds from the exchange server

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>int</code> - the current integer timestamp in milliseconds from the exchange server

**See**: https://www.gate.com/docs/developers/apiv4/#get-server-current-time  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchTime (params?)
```


<a name="fetchMarkets" id="fetchmarkets"></a>

### fetchMarkets{docsify-ignore}
retrieves Gate markets, with exchange-qualified symbols such as AAPL.US/USD for native stocks

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - an array of objects representing market data

**See**

- https://www.gate.com/docs/developers/apiv4/en/stock/
- https://www.gate.com/docs/developers/apiv4/#query-all-supported-currency-pairs                                       // spot
- https://www.gate.com/docs/developers/apiv4/en/#list-all-supported-currency-pairs-supported-in-margin-trading         // margin
- https://www.gate.com/docs/developers/apiv4/en/#query-all-futures-contracts                                           // swap
- https://www.gate.com/docs/developers/apiv4/en/#query-all-futures-contracts-2                                         // future
- https://www.gate.com/docs/developers/apiv4/en/#list-all-contracts-for-specified-underlying-and-expiration-date       // option


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.stock | <code>boolean</code> | No | load only native stocks and ETFs, or include 'stock' in options.fetchMarkets.types for mixed markets |
| params.exchange | <code>string</code> | No | stock exchange code us, hk, jp or kr |
| params.symbols | <code>string</code> | No | comma-separated stock symbols |
| params.page | <code>int</code> | No | fetch a single stock page instead of all pages |
| params.page_size | <code>int</code> | No | stock page size, maximum 500 |


```javascript
gate.fetchMarkets (params?)
```


<a name="fetchCurrencies" id="fetchcurrencies"></a>

### fetchCurrencies{docsify-ignore}
fetches all available currencies on an exchange

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an associative dictionary of currencies

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-all-currency-information  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchCurrencies (params?)
```


<a name="fetchFundingRate" id="fetchfundingrate"></a>

### fetchFundingRate{docsify-ignore}
fetch the current funding rate

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [funding rate structure](https://docs.ccxt.com/?id=funding-rate-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-single-contract-information  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchFundingRate (symbol, params?)
```


<a name="fetchFundingRates" id="fetchfundingrates"></a>

### fetchFundingRates{docsify-ignore}
fetch the funding rate for multiple markets

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [funding rate structures](https://docs.ccxt.com/?id=funding-rates-structure), indexed by market symbols

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-all-futures-contracts  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchFundingRates (symbols, params?)
```


<a name="fetchDepositAddressesByNetwork" id="fetchdepositaddressesbynetwork"></a>

### fetchDepositAddressesByNetwork{docsify-ignore}
fetch a dictionary of addresses for a currency, indexed by network

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a dictionary of [address structures](https://docs.ccxt.com/?id=address-structure) indexed by the network

**See**: https://www.gate.com/docs/developers/apiv4/en/#generate-currency-deposit-address  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency for the deposit address |
| params | <code>object</code> | No | extra parameters specific to the api endpoint |


```javascript
gate.fetchDepositAddressesByNetwork (code, params?)
```


<a name="fetchDepositAddress" id="fetchdepositaddress"></a>

### fetchDepositAddress{docsify-ignore}
fetch the deposit address for a currency associated with this account

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an [address structure](https://docs.ccxt.com/?id=address-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#generate-currency-deposit-address  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.network | <code>string</code> | No | unified network code (not used directly by gate.com but used by ccxt to filter the response) |


```javascript
gate.fetchDepositAddress (code, params?)
```


<a name="fetchTradingFee" id="fetchtradingfee"></a>

### fetchTradingFee{docsify-ignore}
fetch the trading fees for a market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [fee structure](https://docs.ccxt.com/?id=fee-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-fees  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchTradingFee (symbol, params?)
```


<a name="fetchTradingFees" id="fetchtradingfees"></a>

### fetchTradingFees{docsify-ignore}
fetch the trading fees for multiple markets

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a dictionary of [fee structures](https://docs.ccxt.com/?id=fee-structure) indexed by market symbols

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-fees  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchTradingFees (params?)
```


<a name="fetchTransactionFees" id="fetchtransactionfees"></a>

### fetchTransactionFees{docsify-ignore}
`DEPRECATED`

please use fetchDepositWithdrawFees instead

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a list of [fee structures](https://docs.ccxt.com/?id=fee-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-withdrawal-status  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified currency codes |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchTransactionFees (codes, params?)
```


<a name="fetchDepositWithdrawFees" id="fetchdepositwithdrawfees"></a>

### fetchDepositWithdrawFees{docsify-ignore}
fetch deposit and withdraw fees

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a list of [fee structures](https://docs.ccxt.com/?id=fee-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-withdrawal-status  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified currency codes |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchDepositWithdrawFees (codes, params?)
```


<a name="fetchFundingHistory" id="fetchfundinghistory"></a>

### fetchFundingHistory{docsify-ignore}
fetch the history of funding payments paid and received on this account

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [funding history structure](https://docs.ccxt.com/?id=funding-history-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch funding history for |
| limit | <code>int</code> | No | the maximum number of funding history structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchFundingHistory (symbol, since?, limit?, params?)
```


<a name="fetchOrderBook" id="fetchorderbook"></a>

### fetchOrderBook{docsify-ignore}
fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an [order book structure](https://docs.ccxt.com/?id=order-book-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-market-depth-information
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-market-depth-information
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-market-depth-information-2
- https://www.gate.com/docs/developers/apiv4/en/#query-options-contract-order-book
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the order book for |
| limit | <code>int</code> | No | the maximum amount of order book entries to return |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchOrderBook (symbol, limit?, params?)
```


<a name="fetchTicker" id="fetchticker"></a>

### fetchTicker{docsify-ignore}
fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-currency-pair-ticker-information
- https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics
- https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics-2
- https://www.gate.com/docs/developers/apiv4/en/#query-options-market-ticker-information
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchTicker (symbol, params?)
```


<a name="fetchTickers" id="fetchtickers"></a>

### fetchTickers{docsify-ignore}
fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-currency-pair-ticker-information
- https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics
- https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics-2
- https://www.gate.com/docs/developers/apiv4/en/#query-options-market-ticker-information
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.stock | <code>boolean</code> | No | fetch stock quotes for the specified symbols |


```javascript
gate.fetchTickers (symbols, params?)
```


<a name="fetchBalance" id="fetchbalance"></a>

### fetchBalance{docsify-ignore}
**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-unified-account-information
- https://www.gate.com/docs/developers/apiv4/en/#list-spot-trading-accounts
- https://www.gate.com/docs/developers/apiv4/en/#margin-account-list
- https://www.gate.com/docs/developers/apiv4/en/#funding-account-list
- https://www.gate.com/docs/developers/apiv4/en/#get-futures-account
- https://www.gate.com/docs/developers/apiv4/en/#get-futures-account-2
- https://www.gate.com/docs/developers/apiv4/en/#query-account-information
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | exchange specific parameters |
| params.type | <code>string</code> | No | spot, margin, swap or future, if not provided this.options['defaultType'] is used |
| params.settle | <code>string</code> | No | 'btc' or 'usdt' - settle currency for perpetual swap and future - default="usdt" for swap and "btc" for future |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used |
| params.symbol | <code>string</code> | No | margin only - unified ccxt symbol |
| params.unifiedAccount | <code>boolean</code> | No | default false, set to true for fetching the unified account balance |
| params.stock | <code>boolean</code> | No | query the stock account |


```javascript
gate.fetchBalance (params?)
```


<a name="fetchOHLCV" id="fetchohlcv"></a>

### fetchOHLCV{docsify-ignore}
fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume (units in quote currency)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#market-k-line-chart                       // spot
- https://www.gate.com/docs/developers/apiv4/en/#futures-market-k-line-chart               // swap
- https://www.gate.com/docs/developers/apiv4/en/#futures-market-k-line-chart-2             // future
- https://www.gate.com/docs/developers/apiv4/en/#options-contract-market-candlestick-chart // option


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch OHLCV data for |
| timeframe | <code>string</code> | Yes | the length of time each candle represents |
| since | <code>int</code> | No | timestamp in ms of the earliest candle to fetch |
| limit | <code>int</code> | No | the maximum amount of candles to fetch, limit is conflicted with since and params["until"], If either since and params["until"] is specified, request will be rejected |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.price | <code>string</code> | No | "mark" or "index" for mark price and index price candles |
| params.until | <code>int</code> | No | timestamp in ms of the latest candle to fetch |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |


```javascript
gate.fetchOHLCV (symbol, timeframe, since?, limit?, params?)
```


<a name="fetchFundingRateHistory" id="fetchfundingratehistory"></a>

### fetchFundingRateHistory{docsify-ignore}
fetches historical funding rate prices

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [funding rate structures](https://docs.ccxt.com/?id=funding-rate-history-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the funding rate history for |
| since | <code>int</code> | No | timestamp in ms of the earliest funding rate to fetch |
| limit | <code>int</code> | No | the maximum amount of [funding rate structures](https://docs.ccxt.com/?id=funding-rate-history-structure) to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest funding rate to fetch |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |


```javascript
gate.fetchFundingRateHistory (symbol, since?, limit?, params?)
```


<a name="fetchTrades" id="fetchtrades"></a>

### fetchTrades{docsify-ignore}
get the list of most recent trades for a particular symbol

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=public-trades)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-market-transaction-records
- https://www.gate.com/docs/developers/apiv4/en/#futures-market-transaction-records
- https://www.gate.com/docs/developers/apiv4/en/#futures-market-transaction-records-2
- https://www.gate.com/docs/developers/apiv4/en/#market-trade-records


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch trades for |
| since | <code>int</code> | No | timestamp in ms of the earliest trade to fetch |
| limit | <code>int</code> | No | the maximum amount of trades to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest trade to fetch |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.timeUnit | <code>string</code> | No | set to 'microsecond' for additional futures trade timestamps in info.create_time_us |


```javascript
gate.fetchTrades (symbol, since?, limit?, params?)
```


<a name="fetchOrderTrades" id="fetchordertrades"></a>

### fetchOrderTrades{docsify-ignore}
fetch all the trades made from a single order

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records
- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-by-time-range
- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-3
- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-4
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchOrderTrades (id, symbol, since?, limit?, params?)
```


<a name="fetchMyTrades" id="fetchmytrades"></a>

### fetchMyTrades{docsify-ignore}
Fetch personal trading history

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records
- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-by-time-range
- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-3
- https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-4
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used |
| params.type | <code>string</code> | No | 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used |
| params.until | <code>int</code> | No | The latest timestamp, in ms, that fetched trades were made |
| params.page | <code>int</code> | No | *spot only* Page number |
| params.order_id | <code>string</code> | No | *spot only* Filter trades with specified order ID. symbol is also required if this field is present |
| params.order | <code>string</code> | No | *contract only* Futures order ID, return related data only if specified |
| params.offset | <code>int</code> | No | *contract only* list offset, starting from 0 |
| params.last_id | <code>string</code> | No | *contract only* specify list staring point using the id of last record in previous list-query results |
| params.count_total | <code>int</code> | No | *contract only* whether to return total number matched, default to 0(no return) |
| params.unifiedAccount | <code>bool</code> | No | set to true for fetching trades in a unified account |
| params.paginate | <code>bool</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.timeUnit | <code>string</code> | No | set to 'microsecond' for additional futures trade timestamps in info.create_time_us |


```javascript
gate.fetchMyTrades (symbol, since?, limit?, params?)
```


<a name="fetchDeposits" id="fetchdeposits"></a>

### fetchDeposits{docsify-ignore}
fetch all deposits made to an account

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#get-deposit-records  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch deposits for |
| limit | <code>int</code> | No | the maximum number of deposits structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | end time in ms |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |


```javascript
gate.fetchDeposits (code, since?, limit?, params?)
```


<a name="fetchWithdrawals" id="fetchwithdrawals"></a>

### fetchWithdrawals{docsify-ignore}
fetch all withdrawals made from an account

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#get-withdrawal-records  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch withdrawals for |
| limit | <code>int</code> | No | the maximum number of withdrawals structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | end time in ms |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |


```javascript
gate.fetchWithdrawals (code, since?, limit?, params?)
```


<a name="withdraw" id="withdraw"></a>

### withdraw{docsify-ignore}
make a withdrawal

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [transaction structure](https://docs.ccxt.com/?id=transaction-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#withdraw  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | the amount to withdraw |
| address | <code>string</code> | Yes | the address to withdraw to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.tag | <code>string</code> | No | memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies'] |


```javascript
gate.withdraw (code, amount, address, params?)
```


<a name="createOrder" id="createorder"></a>

### createOrder{docsify-ignore}
Create an order on the exchange

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> \| <code>undefined</code> - [An order structure](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#create-an-order
- https://www.gate.com/docs/developers/apiv4/en/#create-price-triggered-order
- https://www.gate.com/docs/developers/apiv4/en/#place-futures-order
- https://www.gate.com/docs/developers/apiv4/en/#create-price-triggered-order-2
- https://www.gate.com/docs/developers/apiv4/en/#place-futures-order-2
- https://www.gate.com/docs/developers/apiv4/en/#create-price-triggered-order-3
- https://www.gate.com/docs/developers/apiv4/en/#create-an-options-order
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | Unified CCXT market symbol |
| type | <code>string</code> | Yes | 'limit' or 'market' *"market" is contract only* |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | the amount of currency to trade, specified in shares for stock orders |
| price | <code>float</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.triggerPrice | <code>float</code> | No | The price at which a trigger order is triggered at |
| params.timeInForce | <code>string</code> | No | "GTC", "IOC", or "PO" |
| params.stopLossPrice | <code>float</code> | No | The price at which a stop loss order is triggered at |
| params.takeProfitPrice | <code>float</code> | No | The price at which a take profit order is triggered at |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used |
| params.iceberg | <code>int</code> | No | Amount to display for the iceberg order, Null or 0 for normal orders, Set to -1 to hide the order completely |
| params.text | <code>string</code> | No | User defined information |
| params.account | <code>string</code> | No | *spot and margin only* "spot", "margin" or "cross_margin" |
| params.auto_borrow | <code>bool</code> | No | *margin only* Used in margin or cross margin trading to allow automatic loan of insufficient amount if balance is not enough |
| params.settle | <code>string</code> | No | *contract only* Unified Currency Code for settle currency |
| params.reduceOnly | <code>bool</code> | No | *contract only* Indicates if this order is to reduce the size of a position |
| params.close | <code>bool</code> | No | *contract only* Set as true to close the position, with size set to 0 |
| params.auto_size | <code>bool</code> | No | *contract only* Set side to close dual-mode position, close_long closes the long side, while close_short the short one, size also needs to be set to 0 |
| params.price_type | <code>int</code> | No | *contract only* 0 latest deal price, 1 mark price, 2 index price |
| params.cost | <code>float</code> | No | *spot market buy only* the quote quantity that can be used as an alternative for the amount |
| params.unifiedAccount | <code>bool</code> | No | set to true for creating an order in the unified account |
| params.clientOrderId | <code>string</code> | No | the clientOrderId of the order |
| params.trigger | <code>bool</code> | No | require a trigger price for this order |


```javascript
gate.createOrder (symbol, type, side, amount, price?, params?)
```


<a name="createOrders" id="createorders"></a>

### createOrders{docsify-ignore}
create a list of trade orders

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#batch-place-orders
- https://www.gate.com/docs/developers/apiv4/en/#place-batch-futures-orders


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array</code> | Yes | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.createOrders (orders, params?)
```


<a name="createMarketBuyOrderWithCost" id="createmarketbuyorderwithcost"></a>

### createMarketBuyOrderWithCost{docsify-ignore}
create a market buy order by providing the symbol and cost

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#create-an-order  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| cost | <code>float</code> | Yes | how much you want to trade in units of the quote currency |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.unifiedAccount | <code>bool</code> | No | set to true for creating a unified account order |


```javascript
gate.createMarketBuyOrderWithCost (symbol, cost, params?)
```


<a name="editOrder" id="editorder"></a>

### editOrder{docsify-ignore}
edit a spot or perpetual order

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#amend-single-order
- https://www.gate.com/docs/developers/apiv4/en/#amend-single-order-2
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of the currency you want to trade in units of the base currency |
| price | <code>float</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | amend a pending perpetual take-profit or stop-loss order |
| params.triggerPrice | <code>float</code> | No | new trigger price for a perpetual trigger order |
| params.unifiedAccount | <code>bool</code> | No | set to true for editing an order in a unified account |


```javascript
gate.editOrder (id, symbol, type, side, amount, price?, params?)
```


<a name="editOrders" id="editorders"></a>

### editOrders{docsify-ignore}
amend up to five spot orders or ten perpetual orders with the same settlement currency

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/spot/
- https://www.gate.com/docs/developers/apiv4/en/futures/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array&lt;object&gt;</code> | Yes | orders with id, symbol, type, side, amount or price and optional params |
| params | <code>object</code> | No | extra parameters applied to each order |


```javascript
gate.editOrders (orders, params?)
```


<a name="fetchOrder" id="fetchorder"></a>

### fetchOrder{docsify-ignore}
Retrieves information on an order

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: An [order structure](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details
- https://www.gate.com/docs/developers/apiv4/en/#query-single-auto-order-details
- https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details-2
- https://www.gate.com/docs/developers/apiv4/en/#query-single-auto-order-details-2
- https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details-3
- https://www.gate.com/docs/developers/apiv4/en/#query-single-auto-order-details-3
- https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details-4
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | Order id |
| symbol | <code>string</code> | Yes | Unified market symbol, *required for spot and margin* |
| params | <code>object</code> | No | Parameters specified by the exchange api |
| params.trigger | <code>bool</code> | No | True if the order being fetched is a trigger order |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used |
| params.type | <code>string</code> | No | 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used |
| params.settle | <code>string</code> | No | 'btc' or 'usdt' - settle currency for perpetual swap and future - market settle currency is used if symbol !== undefined, default="usdt" for swap and "btc" for future |
| params.unifiedAccount | <code>bool</code> | No | set to true for fetching a unified account order |
| params.stock | <code>boolean</code> | No | select the stock account when no symbol is supplied |


```javascript
gate.fetchOrder (id, symbol, params?)
```


<a name="fetchOpenOrders" id="fetchopenorders"></a>

### fetchOpenOrders{docsify-ignore}
fetch all unfilled currently open orders

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;Order&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#list-all-open-orders
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch open orders for |
| limit | <code>int</code> | No | the maximum number of  open orders structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | true for fetching trigger orders |
| params.type | <code>string</code> | No | spot, margin, swap or future, if not provided this.options['defaultType'] is used |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' - marginMode for type='margin', if not provided this.options['defaultMarginMode'] is used |
| params.unifiedAccount | <code>bool</code> | No | set to true for fetching unified account orders |
| params.stock | <code>boolean</code> | No | query the stock account when no symbol is supplied |


```javascript
gate.fetchOpenOrders (symbol, since?, limit?, params?)
```


<a name="fetchClosedOrders" id="fetchclosedorders"></a>

### fetchClosedOrders{docsify-ignore}
fetch Gate's finished history, including canceled and partially filled orders

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;Order&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/en-eu/docs/developers/apiv4/#list-orders
- https://www.gate.com/en-eu/docs/developers/apiv4/#retrieve-running-auto-order-list
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-order-list
- https://www.gate.com/docs/developers/apiv4/en/#query-auto-order-list
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-order-list-2
- https://www.gate.com/docs/developers/apiv4/en/#query-auto-order-list-2
- https://www.gate.com/docs/developers/apiv4/en/#list-options-orders
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-order-list-by-time-range
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | true for fetching trigger orders |
| params.type | <code>string</code> | No | spot, swap or future, if not provided this.options['defaultType'] is used |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used |
| params.historical | <code>boolean</code> | No | *swap only* true for using historical endpoint |
| params.unifiedAccount | <code>bool</code> | No | set to true for fetching unified account orders |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.stock | <code>boolean</code> | No | query the stock account when no symbol is supplied |


```javascript
gate.fetchClosedOrders (symbol, since?, limit?, params?)
```


<a name="fetchCanceledAndClosedOrders" id="fetchcanceledandclosedorders"></a>

### fetchCanceledAndClosedOrders{docsify-ignore}
fetch filled and canceled orders together

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/spot/
- https://www.gate.com/docs/developers/apiv4/en/futures/
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol |
| since | <code>int</code> | No | earliest order timestamp in milliseconds |
| limit | <code>int</code> | No | maximum number of finished orders to search |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | fetch trigger orders |
| params.until | <code>int</code> | No | latest order timestamp in milliseconds |
| params.historical | <code>bool</code> | No | use perpetual order history by time range |
| params.paginate | <code>bool</code> | No | paginate results |
| params.stock | <code>boolean</code> | No | query the stock account when no symbol is supplied |


```javascript
gate.fetchCanceledAndClosedOrders (symbol?, since?, limit?, params?)
```


<a name="fetchCanceledOrders" id="fetchcanceledorders"></a>

### fetchCanceledOrders{docsify-ignore}
fetch canceled orders from Gate's finished order history

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/spot/
- https://www.gate.com/docs/developers/apiv4/en/futures/
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol |
| since | <code>int</code> | No | earliest order timestamp in milliseconds |
| limit | <code>int</code> | No | maximum number of finished orders to search |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | fetch trigger orders |
| params.until | <code>int</code> | No | latest order timestamp in milliseconds |
| params.historical | <code>bool</code> | No | use perpetual order history by time range |
| params.paginate | <code>bool</code> | No | paginate results |
| params.stock | <code>boolean</code> | No | query the stock account when no symbol is supplied |


```javascript
gate.fetchCanceledOrders (symbol?, since?, limit?, params?)
```


<a name="cancelOrder" id="cancelorder"></a>

### cancelOrder{docsify-ignore}
Cancels an open order

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: An [order structure](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order
- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-auto-order
- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order-2
- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-auto-order-2
- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order-3
- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-auto-order-3
- https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order-4
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | Order id |
| symbol | <code>string</code> | Yes | Unified market symbol |
| params | <code>object</code> | No | Parameters specified by the exchange api |
| params.trigger | <code>bool</code> | No | True if the order to be cancelled is a trigger order |
| params.unifiedAccount | <code>bool</code> | No | set to true for canceling unified account orders |
| params.stock | <code>boolean</code> | No | select the stock account when no symbol is supplied |


```javascript
gate.cancelOrder (id, symbol, params?)
```


<a name="cancelOrders" id="cancelorders"></a>

### cancelOrders{docsify-ignore}
cancel multiple orders

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#cancel-batch-orders-by-specified-id-list
- https://www.gate.com/docs/developers/apiv4/en/#cancel-batch-orders-by-specified-id-list-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| ids | <code>Array&lt;string&gt;</code> | Yes | order ids |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.unifiedAccount | <code>bool</code> | No | set to true for canceling unified account orders |


```javascript
gate.cancelOrders (ids, symbol, params?)
```


<a name="cancelOrdersForSymbols" id="cancelordersforsymbols"></a>

### cancelOrdersForSymbols{docsify-ignore}
cancel multiple orders for multiple symbols

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**: https://www.gate.com/en-eu/docs/developers/apiv4/#cancel-a-batch-of-orders-with-an-id-list  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array&lt;CancellationRequest&gt;</code> | Yes | list of order ids with symbol, example [{"id": "a", "symbol": "BTC/USDT"}, {"id": "b", "symbol": "ETH/USDT"}] |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.clientOrderIds | <code>Array&lt;string&gt;</code> | No | client order ids |
| params.unifiedAccount | <code>bool</code> | No | set to true for canceling unified account orders |


```javascript
gate.cancelOrdersForSymbols (orders, params?)
```


<a name="cancelAllOrders" id="cancelallorders"></a>

### cancelAllOrders{docsify-ignore}
cancel all open orders

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-open-orders-in-specified-currency-pair
- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-auto-orders
- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-orders-with-open-status
- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-auto-orders-2
- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-orders-with-open-status-2
- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-auto-orders-3
- https://www.gate.com/docs/developers/apiv4/en/#cancel-all-orders-with-open-status-3
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.unifiedAccount | <code>bool</code> | No | set to true for canceling unified account orders |
| params.stock | <code>boolean</code> | No | cancel all orders in the stock account when no symbol is supplied |


```javascript
gate.cancelAllOrders (symbol?, params?)
```


<a name="transfer" id="transfer"></a>

### transfer{docsify-ignore}
transfer currency internally between wallets on the same account

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: A [transfer structure](https://docs.ccxt.com/?id=transfer-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#transfer-between-trading-accounts  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code for currency being transferred |
| amount | <code>float</code> | Yes | the amount of currency to transfer |
| fromAccount | <code>string</code> | Yes | the account to transfer currency from |
| toAccount | <code>string</code> | Yes | the account to transfer currency to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.symbol | <code>string</code> | No | Unified market symbol *required for type == margin* |


```javascript
gate.transfer (code, amount, fromAccount, toAccount, params?)
```


<a name="setLeverage" id="setleverage"></a>

### setLeverage{docsify-ignore}
set the level of leverage for a market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - response from the exchange

**See**

- https://www.gate.com/docs/developers/apiv4/en/#update-position-leverage
- https://www.gate.com/docs/developers/apiv4/en/#update-position-leverage-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| leverage | <code>float</code> | Yes | the rate of leverage |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.setLeverage (leverage, symbol, params?)
```


<a name="fetchPosition" id="fetchposition"></a>

### fetchPosition{docsify-ignore}
fetch data on an open contract position

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [position structure](https://docs.ccxt.com/?id=position-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-single-position-information
- https://www.gate.com/docs/developers/apiv4/en/#get-single-position-information-2
- https://www.gate.com/docs/developers/apiv4/en/#get-specified-contract-position
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market the position is held in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchPosition (symbol, params?)
```


<a name="fetchPositions" id="fetchpositions"></a>

### fetchPositions{docsify-ignore}
fetch all open positions

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structure](https://docs.ccxt.com/?id=position-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-user-position-list
- https://www.gate.com/docs/developers/apiv4/en/#get-user-position-list-2
- https://www.gate.com/docs/developers/apiv4/en/#list-user-s-positions-of-specified-underlying
- https://www.gate.com/docs/developers/apiv4/en/stock/


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | Not used by gate, but parsed internally by CCXT |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.settle | <code>string</code> | No | 'btc' or 'usdt' - settle currency for perpetual swap and future - default="usdt" for swap and "btc" for future |
| params.type | <code>string</code> | No | swap, future or option, if not provided this.options['defaultType'] is used |
| params.stock | <code>boolean</code> | No | query the stock account |


```javascript
gate.fetchPositions (symbols, params?)
```


<a name="fetchLeverageTiers" id="fetchleveragetiers"></a>

### fetchLeverageTiers{docsify-ignore}
retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes, automatically paginating through all contracts

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a dictionary of [leverage tiers structures](https://docs.ccxt.com/?id=leverage-tiers-structure), indexed by market symbols

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers
- https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code> | No | 'swap' or 'future' |
| params.settle | <code>string</code> | No | settlement currency, default 'usdt' for swaps and 'btc' for futures |
| params.limit | <code>int</code> | No | number of contracts per request, between 1 and 100, default 100 |
| params.offset | <code>int</code> | No | starting contract offset, default 0 |
| params.contract | <code>string</code> | No | exchange-specific contract id to fetch tiers for a single contract |


```javascript
gate.fetchLeverageTiers (symbols?, params?)
```


<a name="fetchMarketLeverageTiers" id="fetchmarketleveragetiers"></a>

### fetchMarketLeverageTiers{docsify-ignore}
retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes for a single market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [leverage tiers structure](https://docs.ccxt.com/?id=leverage-tiers-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers
- https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchMarketLeverageTiers (symbol, params?)
```


<a name="repayIsolatedMargin" id="repayisolatedmargin"></a>

### repayIsolatedMargin{docsify-ignore}
repay borrowed margin and interest

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay-2  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| code | <code>string</code> | Yes | unified currency code of the currency to repay |
| amount | <code>float</code> | Yes | the amount to repay |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.mode | <code>string</code> | No | 'all' or 'partial' payment mode, extra parameter required for isolated margin |
| params.id | <code>string</code> | No | '34267567' loan id, extra parameter required for isolated margin |


```javascript
gate.repayIsolatedMargin (symbol, code, amount, params?)
```


<a name="repayCrossMargin" id="repaycrossmargin"></a>

### repayCrossMargin{docsify-ignore}
repay cross margin borrowed margin and interest

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency to repay |
| amount | <code>float</code> | Yes | the amount to repay |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.mode | <code>string</code> | No | 'all' or 'partial' payment mode, extra parameter required for isolated margin |
| params.id | <code>string</code> | No | '34267567' loan id, extra parameter required for isolated margin |
| params.unifiedAccount | <code>boolean</code> | No | set to true for repaying in the unified account |


```javascript
gate.repayCrossMargin (code, amount, params?)
```


<a name="borrowIsolatedMargin" id="borrowisolatedmargin"></a>

### borrowIsolatedMargin{docsify-ignore}
create a loan to borrow margin

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay-2  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, required for isolated margin |
| code | <code>string</code> | Yes | unified currency code of the currency to borrow |
| amount | <code>float</code> | Yes | the amount to borrow |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.rate | <code>string</code> | No | '0.0002' or '0.002' extra parameter required for isolated margin |


```javascript
gate.borrowIsolatedMargin (symbol, code, amount, params?)
```


<a name="borrowCrossMargin" id="borrowcrossmargin"></a>

### borrowCrossMargin{docsify-ignore}
create a loan to borrow margin

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency to borrow |
| amount | <code>float</code> | Yes | the amount to borrow |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.rate | <code>string</code> | No | '0.0002' or '0.002' extra parameter required for isolated margin |
| params.unifiedAccount | <code>boolean</code> | No | default true (set to false to use deprecated privateMarginPostCrossLoans method) |


```javascript
gate.borrowCrossMargin (code, amount, params?)
```


<a name="fetchBorrowInterest" id="fetchborrowinterest"></a>

### fetchBorrowInterest{docsify-ignore}
fetch the interest owed by the user for borrowing currency for margin trading

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [borrow interest structures](https://docs.ccxt.com/?id=borrow-interest-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-interest-deduction-records
- https://www.gate.com/docs/developers/apiv4/en/#query-interest-deduction-records-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| symbol | <code>string</code> | No | unified market symbol when fetching interest in isolated markets |
| since | <code>int</code> | No | the earliest time in ms to fetch borrow interest for |
| limit | <code>int</code> | No | the maximum number of structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.unifiedAccount | <code>boolean</code> | No | set to true for fetching borrow interest in the unified account |


```javascript
gate.fetchBorrowInterest (code?, symbol?, since?, limit?, params?)
```


<a name="reduceMargin" id="reducemargin"></a>

### reduceMargin{docsify-ignore}
remove margin from a position

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [margin structure](https://docs.ccxt.com/?id=margin-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#update-position-margin
- https://www.gate.com/docs/developers/apiv4/en/#update-position-margin-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| amount | <code>float</code> | Yes | the amount of margin to remove |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.reduceMargin (symbol, amount, params?)
```


<a name="addMargin" id="addmargin"></a>

### addMargin{docsify-ignore}
add margin

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [margin structure](https://docs.ccxt.com/?id=margin-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#update-position-margin
- https://www.gate.com/docs/developers/apiv4/en/#update-position-margin-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| amount | <code>float</code> | Yes | amount of margin to add |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.addMargin (symbol, amount, params?)
```


<a name="fetchOpenInterestHistory" id="fetchopeninteresthistory"></a>

### fetchOpenInterestHistory{docsify-ignore}
Retrieves the open interest history of a currency

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an open interest structure[https://docs.ccxt.com/?id=open-interest-structure](https://docs.ccxt.com/?id=open-interest-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#futures-statistics  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | Unified CCXT market symbol |
| timeframe | <code>string</code> | Yes | "5m", "15m", "30m", "1h", "4h", "1d" |
| since | <code>int</code> | No | the time(ms) of the earliest record to retrieve as a unix timestamp |
| limit | <code>int</code> | No | default 30 |
| params | <code>object</code> | No | exchange specific parameters |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |


```javascript
gate.fetchOpenInterestHistory (symbol, timeframe, since?, limit?, params?)
```


<a name="fetchSettlementHistory" id="fetchsettlementhistory"></a>

### fetchSettlementHistory{docsify-ignore}
fetches historical settlement records

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [settlement history objects](https://docs.ccxt.com/?id=settlement-history-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#list-settlement-history  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the settlement history, required on gate |
| since | <code>int</code> | No | timestamp in ms |
| limit | <code>int</code> | No | number of records |
| params | <code>object</code> | No | exchange specific params |


```javascript
gate.fetchSettlementHistory (symbol, since?, limit?, params?)
```


<a name="fetchMySettlementHistory" id="fetchmysettlementhistory"></a>

### fetchMySettlementHistory{docsify-ignore}
fetches historical settlement records of the user

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [settlement history objects]

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-personal-settlement-records
- https://www.gate.com/docs/developers/apiv4/en/#query-settlement-records


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the settlement history |
| since | <code>int</code> | No | timestamp in ms |
| limit | <code>int</code> | No | number of records |
| params | <code>object</code> | No | exchange specific params |


```javascript
gate.fetchMySettlementHistory (symbol, since?, limit?, params?)
```


<a name="fetchLedger" id="fetchledger"></a>

### fetchLedger{docsify-ignore}
fetch the history of changes, actions done by the user or operations that altered the balance of the user

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [ledger structure](https://docs.ccxt.com/?id=ledger-entry-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-spot-account-transaction-history
- https://www.gate.com/docs/developers/apiv4/en/#query-margin-account-balance-change-history
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history
- https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history-2
- https://www.gate.com/docs/developers/apiv4/en/#query-account-change-history


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| since | <code>int</code> | No | timestamp in ms of the earliest ledger entry |
| limit | <code>int</code> | No | max number of ledger entries to return |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | end time in ms |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |


```javascript
gate.fetchLedger (code?, since?, limit?, params?)
```


<a name="setPositionMode" id="setpositionmode"></a>

### setPositionMode{docsify-ignore}
set dual/hedged mode to true or false for a swap market, make sure all positions are closed and no orders are open before setting dual mode

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - response from the exchange

**See**: https://www.gate.com/docs/developers/apiv4/en/#set-position-mode  

| Param | Type | Description |
| --- | --- | --- |
| hedged | <code>bool</code> | set to true to enable dual mode |
| symbol | <code>string</code>, <code>undefined</code> | if passed, dual mode is set for all markets with the same settle currency |
| params | <code>object</code> | extra parameters specific to the exchange API endpoint |
| params.settle | <code>string</code> | settle currency |


```javascript
gate.setPositionMode (hedged, symbol, params)
```


<a name="fetchUnderlyingAssets" id="fetchunderlyingassets"></a>

### fetchUnderlyingAssets{docsify-ignore}
fetches the market ids of underlying assets for a specific contract market type

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [underlying assets](https://docs.ccxt.com/?id=underlying-assets-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#list-all-underlying-assets  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | exchange specific params |
| params.type | <code>string</code> | No | the contract market type, 'option', 'swap' or 'future', the default is 'option' |


```javascript
gate.fetchUnderlyingAssets (params?)
```


<a name="fetchLiquidations" id="fetchliquidations"></a>

### fetchLiquidations{docsify-ignore}
retrieves the public liquidations of a trading pair

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an array of [liquidation structures](https://docs.ccxt.com/?id=liquidation-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-liquidation-order-history  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified CCXT market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | exchange specific parameters for the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest liquidation |


```javascript
gate.fetchLiquidations (symbol, since?, limit?, params?)
```


<a name="fetchMyLiquidations" id="fetchmyliquidations"></a>

### fetchMyLiquidations{docsify-ignore}
retrieves the users liquidated positions

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an array of [liquidation structures](https://docs.ccxt.com/?id=liquidation-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#query-liquidation-history
- https://www.gate.com/docs/developers/apiv4/en/#query-liquidation-history-2
- https://www.gate.com/docs/developers/apiv4/en/#list-user-s-liquidation-history-of-specified-underlying


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified CCXT market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | exchange specific parameters for the exchange API endpoint |


```javascript
gate.fetchMyLiquidations (symbol, since?, limit?, params?)
```


<a name="fetchGreeks" id="fetchgreeks"></a>

### fetchGreeks{docsify-ignore}
fetches an option contracts greeks, financial metrics used to measure the factors that affect the price of an options contract

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [greeks structure](https://docs.ccxt.com/?id=greeks-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-options-market-ticker-information  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch greeks for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchGreeks (symbol, params?)
```


<a name="closePosition" id="closeposition"></a>

### closePosition{docsify-ignore}
closes open positions for a market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - [A list of position structures](https://docs.ccxt.com/?id=position-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#place-futures-order
- https://www.gate.com/docs/developers/apiv4/en/#place-futures-order-2
- https://www.gate.com/docs/developers/apiv4/en/#create-an-options-order


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | Unified CCXT market symbol |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.closePosition (symbol, side, params?)
```


<a name="fetchLeverage" id="fetchleverage"></a>

### fetchLeverage{docsify-ignore}
fetch the set leverage for a market

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a [leverage structure](https://docs.ccxt.com/?id=leverage-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/en/#get-unified-account-information
- https://www.gate.com/docs/developers/apiv4/en/#get-lending-market-details


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.unified | <code>boolean</code> | No | default false, set to true for fetching the unified accounts leverage |


```javascript
gate.fetchLeverage (symbol, params?)
```


<a name="fetchLeverages" id="fetchleverages"></a>

### fetchLeverages{docsify-ignore}
fetch the set leverage for all leverage markets, only spot margin is supported on gate

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a list of [leverage structures](https://docs.ccxt.com/?id=leverage-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#list-lending-markets  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | a list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.unified | <code>boolean</code> | No | default false, set to true for fetching unified account leverages |


```javascript
gate.fetchLeverages (symbols, params?)
```


<a name="fetchOption" id="fetchoption"></a>

### fetchOption{docsify-ignore}
fetches option data that is commonly found in an option chain

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - an [option chain structure](https://docs.ccxt.com/?id=option-chain-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#query-specified-contract-details  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
gate.fetchOption (symbol, params?)
```


<a name="fetchOptionChain" id="fetchoptionchain"></a>

### fetchOptionChain{docsify-ignore}
fetches data for an underlying asset that is commonly found in an option chain

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>object</code> - a list of [option chain structures](https://docs.ccxt.com/?id=option-chain-structure)

**See**: https://www.gate.com/docs/developers/apiv4/en/#list-all-contracts-for-specified-underlying-and-expiration-date  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | base currency to fetch an option chain for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.underlying | <code>string</code> | No | the underlying asset, can be obtained from fetchUnderlyingAssets () |
| params.expiration | <code>int</code> | No | unix timestamp of the expiration time |


```javascript
gate.fetchOptionChain (code, params?)
```


<a name="fetchPositionsHistory" id="fetchpositionshistory"></a>

### fetchPositionsHistory{docsify-ignore}
fetches historical positions

**Kind**: instance method of [<code>gate</code>](#gate)  
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structures](https://docs.ccxt.com/?id=position-structure)

**See**

- https://www.gate.com/docs/developers/apiv4/#query-position-close-history
- https://www.gate.com/docs/developers/apiv4/#query-position-close-history-2


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified conract symbols, must all have the same settle currency and the same market type |
| since | <code>int</code> | No | the earliest time in ms to fetch positions for |
| limit | <code>int</code> | No | the maximum amount of records to fetch, default=1000 |
| params | <code>object</code> | Yes | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch positions for EXCHANGE SPECIFIC PARAMETERS |
| params.offset | <code>int</code> | No | list offset, starting from 0 |
| params.side | <code>string</code> | No | long or short |
| params.pnl | <code>string</code> | No | query profit or loss |


```javascript
gate.fetchPositionsHistory (symbols, since?, limit?, params)
```

