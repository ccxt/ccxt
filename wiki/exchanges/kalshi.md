
<a name="kalshi" id="kalshi"></a>

## kalshi{docsify-ignore}
**Kind**: global class  
**Extends**: <code>Exchange</code>  

* [fetchMarkets](#fetchmarkets)
* [fetchTicker](#fetchticker)
* [fetchTickers](#fetchtickers)
* [fetchOrderBook](#fetchorderbook)
* [fetchTrades](#fetchtrades)
* [fetchFundingRate](#fetchfundingrate)
* [fetchFundingRateHistory](#fetchfundingratehistory)
* [fetchBalance](#fetchbalance)
* [fetchPositions](#fetchpositions)
* [createOrder](#createorder)
* [fetchOrder](#fetchorder)
* [cancelOrder](#cancelorder)

<a name="fetchMarkets" id="fetchmarkets"></a>

### fetchMarkets{docsify-ignore}
retrieves USD-settled perpetuals across crypto, stocks, ETFs, indices, FX and metals. Amounts are contracts.

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>Array&lt;object&gt;</code> - an array of market structures

**See**: https://docs.kalshi.com/margin-rest/market/get-markets  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchMarkets (params?)
```


<a name="fetchTicker" id="fetchticker"></a>

### fetchTicker{docsify-ignore}
fetches the ticker for a perpetual

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - a ticker structure

**See**: https://docs.kalshi.com/margin-rest/market/get-market  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchTicker (symbol, params?)
```


<a name="fetchTickers" id="fetchtickers"></a>

### fetchTickers{docsify-ignore}
fetches tickers for perpetuals

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - tickers indexed by symbol

**See**: https://docs.kalshi.com/margin-rest/market/get-markets  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchTickers (symbols?, params?)
```


<a name="fetchOrderBook" id="fetchorderbook"></a>

### fetchOrderBook{docsify-ignore}
fetches a two-sided perpetual order book

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - an order book structure

**See**: https://docs.kalshi.com/margin-rest/market/get-market-orderbook  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| limit | <code>int</code> | No | maximum levels per side |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchOrderBook (symbol, limit?, params?)
```


<a name="fetchTrades" id="fetchtrades"></a>

### fetchTrades{docsify-ignore}
fetches recent public trades

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>Array&lt;object&gt;</code> - an array of trade structures

**See**: https://docs.kalshi.com/margin-rest/market/get-trades  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | earliest timestamp in milliseconds |
| limit | <code>int</code> | No | maximum trades to return |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchTrades (symbol, since?, limit?, params?)
```


<a name="fetchFundingRate" id="fetchfundingrate"></a>

### fetchFundingRate{docsify-ignore}
fetches the provisional rate for the current funding window

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - a funding rate structure

**See**: https://docs.kalshi.com/margin-rest/funding/get-funding-rate-estimate  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchFundingRate (symbol, params?)
```


<a name="fetchFundingRateHistory" id="fetchfundingratehistory"></a>

### fetchFundingRateHistory{docsify-ignore}
fetches settled funding rates in chronological order

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>Array&lt;object&gt;</code> - an array of historical funding rates

**See**: https://docs.kalshi.com/margin-rest/funding/get-historical-funding-rates  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | earliest timestamp in milliseconds |
| limit | <code>int</code> | No | maximum number of rates |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchFundingRateHistory (symbol, since?, limit?, params?)
```


<a name="fetchBalance" id="fetchbalance"></a>

### fetchBalance{docsify-ignore}
fetches USD equity and available margin across accessible subaccounts

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - a balance structure

**See**: https://docs.kalshi.com/margin-rest/portfolio/get-balance  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchBalance (params?)
```


<a name="fetchPositions" id="fetchpositions"></a>

### fetchPositions{docsify-ignore}
fetches perpetual positions, preserving separate subaccounts

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>Array&lt;object&gt;</code> - an array of position structures

**See**: https://docs.kalshi.com/margin-rest/portfolio/get-positions  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subaccount | <code>int</code> | No | restrict results to one subaccount |


```javascript
kalshi.fetchPositions (symbols?, params?)
```


<a name="createOrder" id="createorder"></a>

### createOrder{docsify-ignore}
submits a limit order, with the price in USD per underlying asset

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - an order structure

**See**: https://docs.kalshi.com/margin-rest/orders/create-order  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| type | <code>string</code> | Yes | only limit orders are supported |
| side | <code>string</code> | Yes | buy or sell |
| amount | <code>float</code> | Yes | number of contracts |
| price | <code>float</code> | Yes | limit price |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.clientOrderId | <code>string</code> | No | unique client order identifier |
| params.timeInForce | <code>string</code> | No | GTC, IOC, FOK or PO |
| params.postOnly | <code>boolean</code> | No | only rest on the book |
| params.reduceOnly | <code>boolean</code> | No | only reduce a position, requires IOC or FOK |


```javascript
kalshi.createOrder (symbol, type, side, amount, price, params?)
```


<a name="fetchOrder" id="fetchorder"></a>

### fetchOrder{docsify-ignore}
fetches a perpetual order by exchange order ID, the endpoint does not return the original amount, so an order with fills and no cancel reason is reported as closed, including a partly filled order canceled by a market halt or an order group

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - an order structure

**See**: https://docs.kalshi.com/margin-rest/orders/get-order  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | exchange order ID |
| symbol | <code>string</code> | No | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.fetchOrder (id, symbol?, params?)
```


<a name="cancelOrder" id="cancelorder"></a>

### cancelOrder{docsify-ignore}
cancels a resting perpetual order

**Kind**: instance method of [<code>kalshi</code>](#kalshi)  
**Returns**: <code>object</code> - an order structure

**See**: https://docs.kalshi.com/margin-rest/orders/cancel-order  

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | exchange order ID |
| symbol | <code>string</code> | No | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |


```javascript
kalshi.cancelOrder (id, symbol?, params?)
```

