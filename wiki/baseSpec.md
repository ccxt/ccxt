
<a name="addMargin" id="addmargin"></a>

## addMargin
add margin

**Kind**: instance   
**Returns**: <code>object</code> - a [margin structure](https://docs.ccxt.com/?id=add-margin-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| amount | <code>float</code> | Yes | amount of margin to add |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#addmargin)
[binance](/exchanges/binance.md#addmargin)
[bingx](/exchanges/bingx.md#addmargin)
[bitget](/exchanges/bitget.md#addmargin)
[delta](/exchanges/delta.md#addmargin)
[digifinex](/exchanges/digifinex.md#addmargin)
[gate](/exchanges/gate.md#addmargin)
[hashkey](/exchanges/hashkey.md#addmargin)
[hitbtc](/exchanges/hitbtc.md#addmargin)
[hyperliquid](/exchanges/hyperliquid.md#addmargin)
[kucoin](/exchanges/kucoin.md#addmargin)
[lighter](/exchanges/lighter.md#addmargin)
[mexc](/exchanges/mexc.md#addmargin)
[mudrex](/exchanges/mudrex.md#addmargin)
[okx](/exchanges/okx.md#addmargin)
[poloniex](/exchanges/poloniex.md#addmargin)
[polymarket](/exchanges/polymarket.md#addmargin)
[weex](/exchanges/weex.md#addmargin)
[woo](/exchanges/woo.md#addmargin)
[woofipro](/exchanges/woofipro.md#addmargin)
[xt](/exchanges/xt.md#addmargin)
[zebpay](/exchanges/zebpay.md#addmargin)

---

<a name="approveAgent" id="approveagent"></a>

## approveAgent
approves an API wallet (agent) that can trade on behalf of the account but can not withdraw, the request must be signed with the private key of the main wallet, not with the one of an API wallet

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| agentAddress | <code>string</code> | Yes | the address of the API wallet to approve |
| agentName | <code>string</code> | No | the name of the API wallet, an account has a single unnamed API wallet, which is replaced when another unnamed one is approved, and up to 3 named ones, append ' valid_until <timestamp in ms>' to the name to set an expiration of at most 180 days |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#approveagent)

---

<a name="approveBuilderCode" id="approvebuildercode"></a>

## approveBuilderCode
approves a builder code to charge fees on the account orders

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| builderCode | <code>string</code> | Yes | the builder code to approve |
| maxFeeRate | <code>string</code> | Yes | the maximum fee rate the builder may charge |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#approvebuildercode)

---

<a name="bindAgentWallet" id="bindagentwallet"></a>

## bindAgentWallet
binds an agent wallet that can sign trading actions for the account

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| agentAddress | <code>string</code> | Yes | the public key of the agent wallet |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#bindagentwallet)

---

<a name="borrowCrossMargin" id="borrowcrossmargin"></a>

## borrowCrossMargin
create a loan to borrow margin

**Kind**: instance   
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency to borrow |
| amount | <code>float</code> | Yes | the amount to borrow |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to borrow margin in a portfolio margin account |

**Supported exchanges:**
[binance](/exchanges/binance.md#borrowcrossmargin)
[bitget](/exchanges/bitget.md#borrowcrossmargin)
[bybit](/exchanges/bybit.md#borrowcrossmargin)
[gate](/exchanges/gate.md#borrowcrossmargin)
[htx](/exchanges/htx.md#borrowcrossmargin)
[kucoin](/exchanges/kucoin.md#borrowcrossmargin)
[okx](/exchanges/okx.md#borrowcrossmargin)

---

<a name="borrowIsolatedMargin" id="borrowisolatedmargin"></a>

## borrowIsolatedMargin
create a loan to borrow margin

**Kind**: instance   
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, required for isolated margin |
| code | <code>string</code> | Yes | unified currency code of the currency to borrow |
| amount | <code>float</code> | Yes | the amount to borrow |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#borrowisolatedmargin)
[bitget](/exchanges/bitget.md#borrowisolatedmargin)
[gate](/exchanges/gate.md#borrowisolatedmargin)
[htx](/exchanges/htx.md#borrowisolatedmargin)
[kucoin](/exchanges/kucoin.md#borrowisolatedmargin)

---

<a name="calculateFee" id="calculatefee"></a>

## calculateFee
calculates the presumptive fee that would be charged for an order

**Kind**: instance   
**Returns**: <code>object</code> - contains the rate, the percentage multiplied to the order amount to obtain the fee amount, and cost, the total value of the fee in units of the quote currency, for the order


| Param | Type | Description |
| --- | --- | --- |
| symbol | <code>string</code> | unified market symbol |
| type | <code>string</code> | not used by btcmarkets.calculateFee |
| side | <code>string</code> | not used by btcmarkets.calculateFee |
| amount | <code>float</code> | how much you want to trade, in units of the base currency on most exchanges, or number of contracts |
| price | <code>float</code> | the price for the order to be filled at, in units of the quote currency |
| takerOrMaker | <code>string</code> | 'taker' or 'maker' |
| params | <code>object</code> |  |

**Supported exchanges:**
[btcmarkets](/exchanges/btcmarkets.md#calculatefee)

---

<a name="calculatePricePrecision" id="calculatepriceprecision"></a>

## calculatePricePrecision
Helper function to calculate the Hyperliquid DECIMAL_PLACES price precision

**Kind**: instance   
**Returns**: <code>int</code> - The calculated price precision


| Param | Type | Description |
| --- | --- | --- |
| price | <code>float</code> | the price to use in the calculation |
| amountPrecision | <code>int</code> | the amountPrecision to use in the calculation |
| maxDecimals | <code>int</code> | the maxDecimals to use in the calculation |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#calculatepriceprecision)

---

<a name="cancelAllContractOrders" id="cancelallcontractorders"></a>

## cancelAllContractOrders
helper method for cancelling all contract orders

**Kind**: instance   
**Returns**: Response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>object</code> | No | When true, all the trigger orders will be cancelled |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#cancelallcontractorders)

---

<a name="cancelAllOrders" id="cancelallorders"></a>

## cancelAllOrders
cancel all open orders in a market

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | alpaca cancelAllOrders cannot setting symbol, it will cancel all open orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#cancelallorders)
[apex](/exchanges/apex.md#cancelallorders)
[aster](/exchanges/aster.md#cancelallorders)
[backpack](/exchanges/backpack.md#cancelallorders)
[bigone](/exchanges/bigone.md#cancelallorders)
[binance](/exchanges/binance.md#cancelallorders)
[bingx](/exchanges/bingx.md#cancelallorders)
[bitfinex](/exchanges/bitfinex.md#cancelallorders)
[bitget](/exchanges/bitget.md#cancelallorders)
[bitopro](/exchanges/bitopro.md#cancelallorders)
[bitrue](/exchanges/bitrue.md#cancelallorders)
[bitso](/exchanges/bitso.md#cancelallorders)
[bitstamp](/exchanges/bitstamp.md#cancelallorders)
[bitteam](/exchanges/bitteam.md#cancelallorders)
[bittrade](/exchanges/bittrade.md#cancelallorders)
[bitvavo](/exchanges/bitvavo.md#cancelallorders)
[blockchaincom](/exchanges/blockchaincom.md#cancelallorders)
[btse](/exchanges/btse.md#cancelallorders)
[bullish](/exchanges/bullish.md#cancelallorders)
[bybit](/exchanges/bybit.md#cancelallorders)
[cex](/exchanges/cex.md#cancelallorders)
[coinbaseexchange](/exchanges/coinbaseexchange.md#cancelallorders)
[coinbaseinternational](/exchanges/coinbaseinternational.md#cancelallorders)
[coinsph](/exchanges/coinsph.md#cancelallorders)
[cryptocom](/exchanges/cryptocom.md#cancelallorders)
[deepcoin](/exchanges/deepcoin.md#cancelallorders)
[delta](/exchanges/delta.md#cancelallorders)
[deribit](/exchanges/deribit.md#cancelallorders)
[derive](/exchanges/derive.md#cancelallorders)
[extended](/exchanges/extended.md#cancelallorders)
[foxbit](/exchanges/foxbit.md#cancelallorders)
[gate](/exchanges/gate.md#cancelallorders)
[grvt](/exchanges/grvt.md#cancelallorders)
[hashkey](/exchanges/hashkey.md#cancelallorders)
[hibachi](/exchanges/hibachi.md#cancelallorders)
[hitbtc](/exchanges/hitbtc.md#cancelallorders)
[hollaex](/exchanges/hollaex.md#cancelallorders)
[htx](/exchanges/htx.md#cancelallorders)
[kraken](/exchanges/kraken.md#cancelallorders)
[krakenfutures](/exchanges/krakenfutures.md#cancelallorders)
[kucoin](/exchanges/kucoin.md#cancelallorders)
[latoken](/exchanges/latoken.md#cancelallorders)
[lbank](/exchanges/lbank.md#cancelallorders)
[lighter](/exchanges/lighter.md#cancelallorders)
[mexc](/exchanges/mexc.md#cancelallorders)
[modetrade](/exchanges/modetrade.md#cancelallorders)
[nado](/exchanges/nado.md#cancelallorders)
[ndax](/exchanges/ndax.md#cancelallorders)
[onetrading](/exchanges/onetrading.md#cancelallorders)
[pacifica](/exchanges/pacifica.md#cancelallorders)
[paradex](/exchanges/paradex.md#cancelallorders)
[phemex](/exchanges/phemex.md#cancelallorders)
[poloniex](/exchanges/poloniex.md#cancelallorders)
[polymarket](/exchanges/polymarket.md#cancelallorders)
[revolutx](/exchanges/revolutx.md#cancelallorders)
[toobit](/exchanges/toobit.md#cancelallorders)
[weex](/exchanges/weex.md#cancelallorders)
[whitebit](/exchanges/whitebit.md#cancelallorders)
[woo](/exchanges/woo.md#cancelallorders)
[woofipro](/exchanges/woofipro.md#cancelallorders)
[xt](/exchanges/xt.md#cancelallorders)
[zebpay](/exchanges/zebpay.md#cancelallorders)

---

<a name="cancelAllOrdersAfter" id="cancelallordersafter"></a>

## cancelAllOrdersAfter
dead man's switch, cancel all orders after the given timeout

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| timeout | <code>number</code> | Yes | time in milliseconds, 0 represents cancel the timer |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code> | No | spot or swap market |
| params.subType | <code>string</code> | No | 'linear' or 'inverse' (default is 'linear'), 'inverse' is not supported |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#cancelallordersafter)
[bitvavo](/exchanges/bitvavo.md#cancelallordersafter)
[btse](/exchanges/btse.md#cancelallordersafter)
[bybit](/exchanges/bybit.md#cancelallordersafter)
[extended](/exchanges/extended.md#cancelallordersafter)
[htx](/exchanges/htx.md#cancelallordersafter)
[hyperliquid](/exchanges/hyperliquid.md#cancelallordersafter)
[kraken](/exchanges/kraken.md#cancelallordersafter)
[krakenfutures](/exchanges/krakenfutures.md#cancelallordersafter)
[lighter](/exchanges/lighter.md#cancelallordersafter)
[okx](/exchanges/okx.md#cancelallordersafter)
[polymarket](/exchanges/polymarket.md#cancelallordersafter)
[whitebit](/exchanges/whitebit.md#cancelallordersafter)
[woo](/exchanges/woo.md#cancelallordersafter)

---

<a name="cancelAllOrdersWs" id="cancelallordersws"></a>

## cancelAllOrdersWs
cancel all open orders in a market

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol of the market to cancel orders in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#cancelallordersws)
[bit2me](/exchanges/bit2me.md#cancelallordersws)
[bitvavo](/exchanges/bitvavo.md#cancelallordersws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#cancelallordersws)
[cryptocom](/exchanges/cryptocom.md#cancelallordersws)
[lighter](/exchanges/lighter.md#cancelallordersws)
[nado](/exchanges/nado.md#cancelallordersws)
[okx](/exchanges/okx.md#cancelallordersws)
[pacifica](/exchanges/pacifica.md#cancelallordersws)

---

<a name="cancelAllSpotOrders" id="cancelallspotorders"></a>

## cancelAllSpotOrders
helper method for cancelling all spot orders

**Kind**: instance   
**Returns**: Response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | *invalid for isolated margin* true if cancelling all stop orders |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' |
| params.orderIds | <code>string</code> | No | *stop orders only* Comma separated order IDs |
| params.hf | <code>bool</code> | No | false, // true for hf order |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#cancelallspotorders)

---

<a name="cancelAllUtaOrders" id="cancelallutaorders"></a>

## cancelAllUtaOrders
helper method for cancelling all uta orders

**Kind**: instance   
**Returns**: Response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | true if cancelling all stop orders |
| params.marginMode | <code>string</code> | No | 'CROSS' or 'ISOLATED' |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#cancelallutaorders)

---

<a name="cancelContractOrder" id="cancelcontractorder"></a>

## cancelContractOrder
helper method for cancelling contract orders

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.clientOrderId | <code>string</code> | No | cancel order by client order id |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#cancelcontractorder)

---

<a name="cancelOrder" id="cancelorder"></a>

## cancelOrder
cancels an open order

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#cancelorder)
[apex](/exchanges/apex.md#cancelorder)
[aster](/exchanges/aster.md#cancelorder)
[backpack](/exchanges/backpack.md#cancelorder)
[bigone](/exchanges/bigone.md#cancelorder)
[binance](/exchanges/binance.md#cancelorder)
[bingx](/exchanges/bingx.md#cancelorder)
[bit2c](/exchanges/bit2c.md#cancelorder)
[bit2me](/exchanges/bit2me.md#cancelorder)
[bitbank](/exchanges/bitbank.md#cancelorder)
[bitbns](/exchanges/bitbns.md#cancelorder)
[bitfinex](/exchanges/bitfinex.md#cancelorder)
[bitflyer](/exchanges/bitflyer.md#cancelorder)
[bitget](/exchanges/bitget.md#cancelorder)
[bithumb](/exchanges/bithumb.md#cancelorder)
[bitopro](/exchanges/bitopro.md#cancelorder)
[bitrue](/exchanges/bitrue.md#cancelorder)
[bitso](/exchanges/bitso.md#cancelorder)
[bitstamp](/exchanges/bitstamp.md#cancelorder)
[bitteam](/exchanges/bitteam.md#cancelorder)
[bittrade](/exchanges/bittrade.md#cancelorder)
[bitvavo](/exchanges/bitvavo.md#cancelorder)
[blockchaincom](/exchanges/blockchaincom.md#cancelorder)
[blofin](/exchanges/blofin.md#cancelorder)
[btcbox](/exchanges/btcbox.md#cancelorder)
[btcmarkets](/exchanges/btcmarkets.md#cancelorder)
[btcturk](/exchanges/btcturk.md#cancelorder)
[btse](/exchanges/btse.md#cancelorder)
[bullish](/exchanges/bullish.md#cancelorder)
[bybit](/exchanges/bybit.md#cancelorder)
[cex](/exchanges/cex.md#cancelorder)
[coinbase](/exchanges/coinbase.md#cancelorder)
[coinbaseexchange](/exchanges/coinbaseexchange.md#cancelorder)
[coinbaseinternational](/exchanges/coinbaseinternational.md#cancelorder)
[coincheck](/exchanges/coincheck.md#cancelorder)
[coinmate](/exchanges/coinmate.md#cancelorder)
[coinone](/exchanges/coinone.md#cancelorder)
[coinsph](/exchanges/coinsph.md#cancelorder)
[coinspot](/exchanges/coinspot.md#cancelorder)
[cryptocom](/exchanges/cryptocom.md#cancelorder)
[cryptomus](/exchanges/cryptomus.md#cancelorder)
[deepcoin](/exchanges/deepcoin.md#cancelorder)
[delta](/exchanges/delta.md#cancelorder)
[deribit](/exchanges/deribit.md#cancelorder)
[derive](/exchanges/derive.md#cancelorder)
[digifinex](/exchanges/digifinex.md#cancelorder)
[dydx](/exchanges/dydx.md#cancelorder)
[extended](/exchanges/extended.md#cancelorder)
[foxbit](/exchanges/foxbit.md#cancelorder)
[gate](/exchanges/gate.md#cancelorder)
[gemini](/exchanges/gemini.md#cancelorder)
[grvt](/exchanges/grvt.md#cancelorder)
[hashkey](/exchanges/hashkey.md#cancelorder)
[hibachi](/exchanges/hibachi.md#cancelorder)
[hitbtc](/exchanges/hitbtc.md#cancelorder)
[hollaex](/exchanges/hollaex.md#cancelorder)
[htx](/exchanges/htx.md#cancelorder)
[hyperliquid](/exchanges/hyperliquid.md#cancelorder)
[independentreserve](/exchanges/independentreserve.md#cancelorder)
[indodax](/exchanges/indodax.md#cancelorder)
[interactivebrokers](/exchanges/interactivebrokers.md#cancelorder)
[kalshi](/exchanges/kalshi.md#cancelorder)
[kraken](/exchanges/kraken.md#cancelorder)
[krakenfutures](/exchanges/krakenfutures.md#cancelorder)
[kucoin](/exchanges/kucoin.md#cancelorder)
[latoken](/exchanges/latoken.md#cancelorder)
[lbank](/exchanges/lbank.md#cancelorder)
[lighter](/exchanges/lighter.md#cancelorder)
[luno](/exchanges/luno.md#cancelorder)
[mercado](/exchanges/mercado.md#cancelorder)
[mexc](/exchanges/mexc.md#cancelorder)
[modetrade](/exchanges/modetrade.md#cancelorder)
[mudrex](/exchanges/mudrex.md#cancelorder)
[nado](/exchanges/nado.md#cancelorder)
[ndax](/exchanges/ndax.md#cancelorder)
[okx](/exchanges/okx.md#cancelorder)
[onetrading](/exchanges/onetrading.md#cancelorder)
[p2b](/exchanges/p2b.md#cancelorder)
[pacifica](/exchanges/pacifica.md#cancelorder)
[paradex](/exchanges/paradex.md#cancelorder)
[paymium](/exchanges/paymium.md#cancelorder)
[phemex](/exchanges/phemex.md#cancelorder)
[polymarket](/exchanges/polymarket.md#cancelorder)
[revolutx](/exchanges/revolutx.md#cancelorder)
[tokocrypto](/exchanges/tokocrypto.md#cancelorder)
[toobit](/exchanges/toobit.md#cancelorder)
[upbit](/exchanges/upbit.md#cancelorder)
[weex](/exchanges/weex.md#cancelorder)
[whitebit](/exchanges/whitebit.md#cancelorder)
[woo](/exchanges/woo.md#cancelorder)
[woofipro](/exchanges/woofipro.md#cancelorder)
[xt](/exchanges/xt.md#cancelorder)
[zaif](/exchanges/zaif.md#cancelorder)
[zebpay](/exchanges/zebpay.md#cancelorder)

---

<a name="cancelOrderWs" id="cancelorderws"></a>

## cancelOrderWs
cancel multiple orders

**Kind**: instance   
**Returns**: <code>object</code> - an list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | No | unified market symbol, default is undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.cancelRestrictions | <code>string</code>, <code>undefined</code> | No | Supported values: ONLY_NEW - Cancel will succeed if the order status is NEW. ONLY_PARTIALLY_FILLED - Cancel will succeed if order status is PARTIALLY_FILLED. |
| params.trigger | <code>boolean</code> | No | set to true if you would like to cancel a conditional order |

**Supported exchanges:**
[binance](/exchanges/binance.md#cancelorderws)
[bit2me](/exchanges/bit2me.md#cancelorderws)
[bitvavo](/exchanges/bitvavo.md#cancelorderws)
[bybit](/exchanges/bybit.md#cancelorderws)
[cex](/exchanges/cex.md#cancelorderws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#cancelorderws)
[cryptocom](/exchanges/cryptocom.md#cancelorderws)
[hyperliquid](/exchanges/hyperliquid.md#cancelorderws)
[lighter](/exchanges/lighter.md#cancelorderws)
[nado](/exchanges/nado.md#cancelorderws)
[okx](/exchanges/okx.md#cancelorderws)
[pacifica](/exchanges/pacifica.md#cancelorderws)

---

<a name="cancelOrders" id="cancelorders"></a>

## cancelOrders
cancel multiple orders

**Kind**: instance   
**Returns**: <code>object</code> - an list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| ids | <code>Array&lt;string&gt;</code> | Yes | order ids |
| symbol | <code>string</code> | No | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint EXCHANGE SPECIFIC PARAMETERS |
| params.origClientOrderIdList | <code>Array&lt;string&gt;</code> | No | max length 10 e.g. ["my_id_1","my_id_2"], encode the double quotes. No space after comma |
| params.recvWindow | <code>Array&lt;int&gt;</code> | No |  |

**Supported exchanges:**
[aster](/exchanges/aster.md#cancelorders)
[binance](/exchanges/binance.md#cancelorders)
[bingx](/exchanges/bingx.md#cancelorders)
[bitfinex](/exchanges/bitfinex.md#cancelorders)
[bitget](/exchanges/bitget.md#cancelorders)
[bithumb](/exchanges/bithumb.md#cancelorders)
[bitopro](/exchanges/bitopro.md#cancelorders)
[bitso](/exchanges/bitso.md#cancelorders)
[bittrade](/exchanges/bittrade.md#cancelorders)
[blofin](/exchanges/blofin.md#cancelorders)
[btcmarkets](/exchanges/btcmarkets.md#cancelorders)
[bybit](/exchanges/bybit.md#cancelorders)
[coinbase](/exchanges/coinbase.md#cancelorders)
[cryptocom](/exchanges/cryptocom.md#cancelorders)
[deepcoin](/exchanges/deepcoin.md#cancelorders)
[digifinex](/exchanges/digifinex.md#cancelorders)
[dydx](/exchanges/dydx.md#cancelorders)
[extended](/exchanges/extended.md#cancelorders)
[gate](/exchanges/gate.md#cancelorders)
[hashkey](/exchanges/hashkey.md#cancelorders)
[hibachi](/exchanges/hibachi.md#cancelorders)
[htx](/exchanges/htx.md#cancelorders)
[hyperliquid](/exchanges/hyperliquid.md#cancelorders)
[kraken](/exchanges/kraken.md#cancelorders)
[krakenfutures](/exchanges/krakenfutures.md#cancelorders)
[kucoin](/exchanges/kucoin.md#cancelorders)
[mexc](/exchanges/mexc.md#cancelorders)
[modetrade](/exchanges/modetrade.md#cancelorders)
[nado](/exchanges/nado.md#cancelorders)
[okx](/exchanges/okx.md#cancelorders)
[onetrading](/exchanges/onetrading.md#cancelorders)
[pacifica](/exchanges/pacifica.md#cancelorders)
[paradex](/exchanges/paradex.md#cancelorders)
[poloniex](/exchanges/poloniex.md#cancelorders)
[polymarket](/exchanges/polymarket.md#cancelorders)
[toobit](/exchanges/toobit.md#cancelorders)
[weex](/exchanges/weex.md#cancelorders)
[woofipro](/exchanges/woofipro.md#cancelorders)
[xt](/exchanges/xt.md#cancelorders)

---

<a name="cancelOrdersForSymbols" id="cancelordersforsymbols"></a>

## cancelOrdersForSymbols
cancel multiple orders for multiple symbols

**Kind**: instance   
**Returns**: <code>object</code> - an list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array&lt;CancellationRequest&gt;</code> | Yes | list of order ids with symbol, example [{"id": "a", "symbol": "BTC/USDT"}, {"id": "b", "symbol": "ETH/USDT"}] |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#cancelordersforsymbols)
[cryptocom](/exchanges/cryptocom.md#cancelordersforsymbols)
[digifinex](/exchanges/digifinex.md#cancelordersforsymbols)
[gate](/exchanges/gate.md#cancelordersforsymbols)
[hyperliquid](/exchanges/hyperliquid.md#cancelordersforsymbols)
[okx](/exchanges/okx.md#cancelordersforsymbols)

---

<a name="cancelOrdersRequest" id="cancelordersrequest"></a>

## cancelOrdersRequest
build the request payload for cancelling multiple orders

**Kind**: instance   
**Returns**: <code>object</code> - the raw request object to be sent to the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| ids | <code>Array&lt;string&gt;</code> | Yes | order ids |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No |  |
| params.fast | <code>boolean</code> | No | whether to send the cancel with the fast flag, rejected for trigger orders, (default is false) |
| signLocally | <code>boolean</code> | No | set to false for an unsigned request |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#cancelordersrequest)

---

<a name="cancelOrdersWs" id="cancelordersws"></a>

## cancelOrdersWs
cancels multiple orders over the websocket, up to 20 at a time

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/#/?id=order-structure), orders the exchange refused to cancel keep an undefined status and carry the reason in info


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| ids | <code>Array&lt;string&gt;</code> | Yes | order ids |
| symbol | <code>string</code> | No | not used by bit2me.cancelOrdersWs |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bit2me](/exchanges/bit2me.md#cancelordersws)
[cex](/exchanges/cex.md#cancelordersws)
[hyperliquid](/exchanges/hyperliquid.md#cancelordersws)
[nado](/exchanges/nado.md#cancelordersws)
[okx](/exchanges/okx.md#cancelordersws)
[pacifica](/exchanges/pacifica.md#cancelordersws)

---

<a name="cancelSpotOrder" id="cancelspotorder"></a>

## cancelSpotOrder
helper method for cancelling spot orders

**Kind**: instance   
**Returns**: Response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>bool</code> | No | True if cancelling a stop order |
| params.hf | <code>bool</code> | No | false, // true for hf order |
| params.sync | <code>bool</code> | No | false, // true to use the hf sync call |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#cancelspotorder)

---

<a name="cancelTwapOrder" id="canceltwaporder"></a>

## cancelTwapOrder
cancels a running twap order

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.expiresAfter | <code>int</code> | No | timestamp in ms after which the request is rejected by the exchange |
| params.vaultAddress | <code>string</code> | No | the vault address for order |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#canceltwaporder)

---

<a name="cancelUtaOrder" id="cancelutaorder"></a>

## cancelUtaOrder
helper method for cancelling uta orders

**Kind**: instance   
**Returns**: Response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.accountMode | <code>string</code> | No | 'unified' or 'classic' (default is 'unified') |
| params.clientOrderId | <code>string</code> | No | client order id, required if id is not provided |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', required if fetching a margin order (unified accountMode supports only cross margin) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#cancelutaorder)

---

<a name="claimRewards" id="claimrewards"></a>

## claimRewards
claims the rewards earned by the account

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#claimrewards)

---

<a name="closeAllPositions" id="closeallpositions"></a>

## closeAllPositions
closes open positions for a market

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - [a list of position structures](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.recvWindow | <code>string</code> | No | request valid time window value |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#closeallpositions)
[bitget](/exchanges/bitget.md#closeallpositions)
[delta](/exchanges/delta.md#closeallpositions)
[mexc](/exchanges/mexc.md#closeallpositions)
[weex](/exchanges/weex.md#closeallpositions)

---

<a name="closePosition" id="closeposition"></a>

## closePosition
closes open positions for a market

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | Unified CCXT market symbol |
| side | <code>string</code> | No | not used by bingx |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.positionId | <code>string</code>, <code>undefined</code> | No | the id of the position you would like to close, only supported for linear swap |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#closeposition)
[bitget](/exchanges/bitget.md#closeposition)
[blofin](/exchanges/blofin.md#closeposition)
[btse](/exchanges/btse.md#closeposition)
[coinbase](/exchanges/coinbase.md#closeposition)
[cryptocom](/exchanges/cryptocom.md#closeposition)
[deepcoin](/exchanges/deepcoin.md#closeposition)
[gate](/exchanges/gate.md#closeposition)
[hitbtc](/exchanges/hitbtc.md#closeposition)
[htx](/exchanges/htx.md#closeposition)
[kucoin](/exchanges/kucoin.md#closeposition)
[mudrex](/exchanges/mudrex.md#closeposition)
[okx](/exchanges/okx.md#closeposition)
[weex](/exchanges/weex.md#closeposition)
[zebpay](/exchanges/zebpay.md#closeposition)

---

<a name="createApiKey" id="createapikey"></a>

## createApiKey
creates an api key for the account

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#createapikey)

---

<a name="createContractOrder" id="createcontractorder"></a>

## createContractOrder
create a trade order on contract market

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market', 'limit', 'OCO', 'PEG', 'TWAP' or 'TRAILING' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of you want to trade in units of the base currency |
| price | <code>float</code> | No | the price that the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.clientOrderId | <code>string</code> | No | a unique id for the order |
| params.postOnly | <code>bool</code> | No | if true, the order will only be posted to the order book and not executed immediately, default is false |
| params.reduceOnly | <code>bool</code> | No | if true, the order will only reduce a current position, not increase it, default is false |
| params.timeInForce | <code>string</code> | No | 'GTC', 'IOC', 'FOK', 'PO', 'HALFSEC', 'HALFMIN', 'FIVEMIN', 'HOUR', 'TWELVEHOUR', 'DAY', 'WEEK' or 'MONTH' |
| params.hedged | <code>bool</code> | No | true for hedged mode, false for one way mode, default is false |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', default is 'cross' - the exchange does not have cross/isolated margin modes but instead has 'ONE_WAY', 'HEDGE' and 'ISOLATED' position modes, so this param will be converted to the appropriate position mode |
| params.positionMode | <code>string</code> | No | 'ONE_WAY', 'HEDGE' or 'ISOLATED' - if not provided, it will be derived from the marginMode and hedged params |
| params.triggerPrice | <code>float</code> | No | the price that a trigger order is triggered at, same as takeProfitPrice |
| params.stopLossPrice | <code>float</code> | No | the price that a stop loss order is triggered at |
| params.takeProfitPrice | <code>float</code> | No | the price that a take profit order is triggered at |
| params.triggerPriceType | <code>string</code> | No | 'last', 'mark' or 'index', default is 'mark' |
| params.trailingAmount | <code>float</code> | No | the quote amount to trail away from the current market price |
| params.trailingPercent | <code>float</code> | No | the percent to trail away from the current market price |
| params.takeProfit | <code>object</code> | No | *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered |
| params.takeProfit.triggerPrice | <code>float</code> | No | take profit trigger price |
| params.takeProfit.priceType | <code>string</code> | No | 'last', 'mark' or 'index', default is 'mark' |
| params.stopLoss | <code>object</code> | No | *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered |
| params.stopLoss.triggerPrice | <code>float</code> | No | stop loss trigger price |
| params.stopLoss.priceType | <code>string</code> | No | 'last', 'mark' or 'index', default is 'mark' |
| params.deviation | <code>float</code> | No | *PEG orders only* the offset applied to the pegged reference price |
| params.stealth | <code>float</code> | No | *PEG orders only* the portion of the order size displayed on the book |
| params.stopPrice | <code>float</code> | No | *NB - It is NOT the stopLossPrice!!! OCO orders only* the limit price of the stop loss leg |

**Supported exchanges:**
[btse](/exchanges/btse.md#createcontractorder)
[kucoin](/exchanges/kucoin.md#createcontractorder)
[weex](/exchanges/weex.md#createcontractorder)

---

<a name="createContractOrders" id="createcontractorders"></a>

## createContractOrders
helper method for creating contract orders in batch

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array</code> | Yes | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#createcontractorders)

---

<a name="createConvertTrade" id="createconverttrade"></a>

## createConvertTrade
converts between a tokenized stock and its quote currency through a bounded RFQ

**Kind**: instance   
**Returns**: <code>object</code> - conversion result; RFQ submission may remain open and is not necessarily a fill


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | RFQ identifier when accepting a quote, or a numeric client identifier for a new RFQ |
| fromCode | <code>string</code> | Yes | the currency to convert from |
| toCode | <code>string</code> | Yes | the currency to convert to |
| amount | <code>float</code> | No | amount in units of the from currency |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.quoteId | <code>string</code> | No | accept this quote for RFQ id supplied as id |
| params.price | <code>float</code> | No | price bound from fetchConvertQuote; required when buying stock |
| params.baseAmount | <code>float</code> | No | stock quantity when converting quote currency to stock |
| params.clientOrderId | <code>int</code> | No | requester client identifier for a newly submitted RFQ |

**Supported exchanges:**
[backpack](/exchanges/backpack.md#createconverttrade)
[binance](/exchanges/binance.md#createconverttrade)
[bitget](/exchanges/bitget.md#createconverttrade)
[bybit](/exchanges/bybit.md#createconverttrade)
[coinbase](/exchanges/coinbase.md#createconverttrade)
[okx](/exchanges/okx.md#createconverttrade)
[phemex](/exchanges/phemex.md#createconverttrade)
[whitebit](/exchanges/whitebit.md#createconverttrade)
[woo](/exchanges/woo.md#createconverttrade)

---

<a name="createDepositAddress" id="createdepositaddress"></a>

## createDepositAddress
create a currency deposit address

**Kind**: instance   
**Returns**: <code>object</code> - an [address structure](https://docs.ccxt.com/?id=address-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency for the deposit address |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitfinex](/exchanges/bitfinex.md#createdepositaddress)
[bithumb](/exchanges/bithumb.md#createdepositaddress)
[coinbase](/exchanges/coinbase.md#createdepositaddress)
[coinbaseexchange](/exchanges/coinbaseexchange.md#createdepositaddress)
[deribit](/exchanges/deribit.md#createdepositaddress)
[gemini](/exchanges/gemini.md#createdepositaddress)
[hitbtc](/exchanges/hitbtc.md#createdepositaddress)
[kraken](/exchanges/kraken.md#createdepositaddress)
[kucoin](/exchanges/kucoin.md#createdepositaddress)
[luno](/exchanges/luno.md#createdepositaddress)
[mexc](/exchanges/mexc.md#createdepositaddress)
[ndax](/exchanges/ndax.md#createdepositaddress)
[paymium](/exchanges/paymium.md#createdepositaddress)
[poloniex](/exchanges/poloniex.md#createdepositaddress)
[upbit](/exchanges/upbit.md#createdepositaddress)
[whitebit](/exchanges/whitebit.md#createdepositaddress)

---

<a name="createGiftCode" id="creategiftcode"></a>

## createGiftCode
create gift code

**Kind**: instance   
**Returns**: <code>object</code> - The gift code id, code, currency and amount


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | gift code |
| amount | <code>float</code> | Yes | amount of currency for the gift |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#creategiftcode)

---

<a name="createMarketBuyOrderWithCost" id="createmarketbuyorderwithcost"></a>

## createMarketBuyOrderWithCost
create a market buy order by providing the symbol and cost

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| cost | <code>float</code> | Yes | how much you want to trade in units of the quote currency |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#createmarketbuyorderwithcost)
[bigone](/exchanges/bigone.md#createmarketbuyorderwithcost)
[binance](/exchanges/binance.md#createmarketbuyorderwithcost)
[bingx](/exchanges/bingx.md#createmarketbuyorderwithcost)
[bit2me](/exchanges/bit2me.md#createmarketbuyorderwithcost)
[bitget](/exchanges/bitget.md#createmarketbuyorderwithcost)
[bithumb](/exchanges/bithumb.md#createmarketbuyorderwithcost)
[bitrue](/exchanges/bitrue.md#createmarketbuyorderwithcost)
[bittrade](/exchanges/bittrade.md#createmarketbuyorderwithcost)
[bybit](/exchanges/bybit.md#createmarketbuyorderwithcost)
[coinbase](/exchanges/coinbase.md#createmarketbuyorderwithcost)
[deepcoin](/exchanges/deepcoin.md#createmarketbuyorderwithcost)
[digifinex](/exchanges/digifinex.md#createmarketbuyorderwithcost)
[gate](/exchanges/gate.md#createmarketbuyorderwithcost)
[hashkey](/exchanges/hashkey.md#createmarketbuyorderwithcost)
[htx](/exchanges/htx.md#createmarketbuyorderwithcost)
[kraken](/exchanges/kraken.md#createmarketbuyorderwithcost)
[kucoin](/exchanges/kucoin.md#createmarketbuyorderwithcost)
[lbank](/exchanges/lbank.md#createmarketbuyorderwithcost)
[mexc](/exchanges/mexc.md#createmarketbuyorderwithcost)
[okx](/exchanges/okx.md#createmarketbuyorderwithcost)
[whitebit](/exchanges/whitebit.md#createmarketbuyorderwithcost)
[woo](/exchanges/woo.md#createmarketbuyorderwithcost)
[xt](/exchanges/xt.md#createmarketbuyorderwithcost)

---

<a name="createMarketOrderWithCost" id="createmarketorderwithcost"></a>

## createMarketOrderWithCost
create a market order by providing the symbol, side and cost

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| cost | <code>float</code> | Yes | how much you want to trade in units of the quote currency |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#createmarketorderwithcost)
[binance](/exchanges/binance.md#createmarketorderwithcost)
[bingx](/exchanges/bingx.md#createmarketorderwithcost)
[deepcoin](/exchanges/deepcoin.md#createmarketorderwithcost)
[kraken](/exchanges/kraken.md#createmarketorderwithcost)
[kucoin](/exchanges/kucoin.md#createmarketorderwithcost)
[whitebit](/exchanges/whitebit.md#createmarketorderwithcost)

---

<a name="createMarketSellOrderWithCost" id="createmarketsellorderwithcost"></a>

## createMarketSellOrderWithCost
create a market sell order by providing the symbol and cost

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| cost | <code>float</code> | Yes | how much you want to trade in units of the quote currency |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#createmarketsellorderwithcost)
[binance](/exchanges/binance.md#createmarketsellorderwithcost)
[bingx](/exchanges/bingx.md#createmarketsellorderwithcost)
[bit2me](/exchanges/bit2me.md#createmarketsellorderwithcost)
[bybit](/exchanges/bybit.md#createmarketsellorderwithcost)
[deepcoin](/exchanges/deepcoin.md#createmarketsellorderwithcost)
[kucoin](/exchanges/kucoin.md#createmarketsellorderwithcost)
[mexc](/exchanges/mexc.md#createmarketsellorderwithcost)
[okx](/exchanges/okx.md#createmarketsellorderwithcost)
[woo](/exchanges/woo.md#createmarketsellorderwithcost)

---

<a name="createOrder" id="createorder"></a>

## createOrder
create a trade order

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market', 'limit' or 'stop_limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of currency you want to trade in units of base currency |
| price | <code>float</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.triggerPrice | <code>float</code> | No | The price at which a trigger order is triggered at |
| params.timeInForce | <code>string</code> | No | 'GTC' or 'IOC', the venue supports only these two for crypto orders, defaults to 'GTC' |
| params.cost | <code>float</code> | No | *market orders only* the cost of the order in units of the quote currency |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#createorder)
[apex](/exchanges/apex.md#createorder)
[aster](/exchanges/aster.md#createorder)
[backpack](/exchanges/backpack.md#createorder)
[bigone](/exchanges/bigone.md#createorder)
[binance](/exchanges/binance.md#createorder)
[bingx](/exchanges/bingx.md#createorder)
[bit2c](/exchanges/bit2c.md#createorder)
[bit2me](/exchanges/bit2me.md#createorder)
[bitbank](/exchanges/bitbank.md#createorder)
[bitbns](/exchanges/bitbns.md#createorder)
[bitfinex](/exchanges/bitfinex.md#createorder)
[bitflyer](/exchanges/bitflyer.md#createorder)
[bitget](/exchanges/bitget.md#createorder)
[bithumb](/exchanges/bithumb.md#createorder)
[bitopro](/exchanges/bitopro.md#createorder)
[bitrue](/exchanges/bitrue.md#createorder)
[bitso](/exchanges/bitso.md#createorder)
[bitstamp](/exchanges/bitstamp.md#createorder)
[bitteam](/exchanges/bitteam.md#createorder)
[bittrade](/exchanges/bittrade.md#createorder)
[bitvavo](/exchanges/bitvavo.md#createorder)
[blockchaincom](/exchanges/blockchaincom.md#createorder)
[blofin](/exchanges/blofin.md#createorder)
[btcbox](/exchanges/btcbox.md#createorder)
[btcmarkets](/exchanges/btcmarkets.md#createorder)
[btcturk](/exchanges/btcturk.md#createorder)
[btse](/exchanges/btse.md#createorder)
[bullish](/exchanges/bullish.md#createorder)
[bybit](/exchanges/bybit.md#createorder)
[cex](/exchanges/cex.md#createorder)
[coinbase](/exchanges/coinbase.md#createorder)
[coinbaseexchange](/exchanges/coinbaseexchange.md#createorder)
[coinbaseinternational](/exchanges/coinbaseinternational.md#createorder)
[coincheck](/exchanges/coincheck.md#createorder)
[coinmate](/exchanges/coinmate.md#createorder)
[coinone](/exchanges/coinone.md#createorder)
[coinsph](/exchanges/coinsph.md#createorder)
[coinspot](/exchanges/coinspot.md#createorder)
[cryptocom](/exchanges/cryptocom.md#createorder)
[cryptomus](/exchanges/cryptomus.md#createorder)
[deepcoin](/exchanges/deepcoin.md#createorder)
[delta](/exchanges/delta.md#createorder)
[deribit](/exchanges/deribit.md#createorder)
[derive](/exchanges/derive.md#createorder)
[digifinex](/exchanges/digifinex.md#createorder)
[dydx](/exchanges/dydx.md#createorder)
[extended](/exchanges/extended.md#createorder)
[foxbit](/exchanges/foxbit.md#createorder)
[gate](/exchanges/gate.md#createorder)
[gemini](/exchanges/gemini.md#createorder)
[grvt](/exchanges/grvt.md#createorder)
[hashkey](/exchanges/hashkey.md#createorder)
[hibachi](/exchanges/hibachi.md#createorder)
[hitbtc](/exchanges/hitbtc.md#createorder)
[hollaex](/exchanges/hollaex.md#createorder)
[htx](/exchanges/htx.md#createorder)
[hyperliquid](/exchanges/hyperliquid.md#createorder)
[independentreserve](/exchanges/independentreserve.md#createorder)
[indodax](/exchanges/indodax.md#createorder)
[interactivebrokers](/exchanges/interactivebrokers.md#createorder)
[kalshi](/exchanges/kalshi.md#createorder)
[kraken](/exchanges/kraken.md#createorder)
[krakenfutures](/exchanges/krakenfutures.md#createorder)
[kucoin](/exchanges/kucoin.md#createorder)
[latoken](/exchanges/latoken.md#createorder)
[lbank](/exchanges/lbank.md#createorder)
[lighter](/exchanges/lighter.md#createorder)
[luno](/exchanges/luno.md#createorder)
[mercado](/exchanges/mercado.md#createorder)
[mexc](/exchanges/mexc.md#createorder)
[modetrade](/exchanges/modetrade.md#createorder)
[mudrex](/exchanges/mudrex.md#createorder)
[nado](/exchanges/nado.md#createorder)
[ndax](/exchanges/ndax.md#createorder)
[okx](/exchanges/okx.md#createorder)
[onetrading](/exchanges/onetrading.md#createorder)
[p2b](/exchanges/p2b.md#createorder)
[pacifica](/exchanges/pacifica.md#createorder)
[paradex](/exchanges/paradex.md#createorder)
[paymium](/exchanges/paymium.md#createorder)
[phemex](/exchanges/phemex.md#createorder)
[poloniex](/exchanges/poloniex.md#createorder)
[polymarket](/exchanges/polymarket.md#createorder)
[revolutx](/exchanges/revolutx.md#createorder)
[tokocrypto](/exchanges/tokocrypto.md#createorder)
[toobit](/exchanges/toobit.md#createorder)
[upbit](/exchanges/upbit.md#createorder)
[weex](/exchanges/weex.md#createorder)
[whitebit](/exchanges/whitebit.md#createorder)
[woo](/exchanges/woo.md#createorder)
[woofipro](/exchanges/woofipro.md#createorder)
[xt](/exchanges/xt.md#createorder)
[zaif](/exchanges/zaif.md#createorder)
[zebpay](/exchanges/zebpay.md#createorder)

---

<a name="createOrderWs" id="createorderws"></a>

## createOrderWs
create a trade order

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of currency you want to trade in units of base currency |
| price | <code>float</code>, <code>undefined</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.test | <code>boolean</code> | Yes | test order, default false |
| params.returnRateLimits | <code>boolean</code> | Yes | set to true to return rate limit information, default false |

**Supported exchanges:**
[binance](/exchanges/binance.md#createorderws)
[bit2me](/exchanges/bit2me.md#createorderws)
[bitvavo](/exchanges/bitvavo.md#createorderws)
[bybit](/exchanges/bybit.md#createorderws)
[cex](/exchanges/cex.md#createorderws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#createorderws)
[cryptocom](/exchanges/cryptocom.md#createorderws)
[hyperliquid](/exchanges/hyperliquid.md#createorderws)
[lighter](/exchanges/lighter.md#createorderws)
[nado](/exchanges/nado.md#createorderws)
[okx](/exchanges/okx.md#createorderws)
[pacifica](/exchanges/pacifica.md#createorderws)

---

<a name="createOrders" id="createorders"></a>

## createOrders
create a list of trade orders

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array</code> | Yes | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#createorders)
[backpack](/exchanges/backpack.md#createorders)
[binance](/exchanges/binance.md#createorders)
[bingx](/exchanges/bingx.md#createorders)
[bitfinex](/exchanges/bitfinex.md#createorders)
[bitget](/exchanges/bitget.md#createorders)
[bithumb](/exchanges/bithumb.md#createorders)
[blofin](/exchanges/blofin.md#createorders)
[bybit](/exchanges/bybit.md#createorders)
[cryptocom](/exchanges/cryptocom.md#createorders)
[digifinex](/exchanges/digifinex.md#createorders)
[foxbit](/exchanges/foxbit.md#createorders)
[gate](/exchanges/gate.md#createorders)
[hashkey](/exchanges/hashkey.md#createorders)
[hibachi](/exchanges/hibachi.md#createorders)
[htx](/exchanges/htx.md#createorders)
[hyperliquid](/exchanges/hyperliquid.md#createorders)
[kraken](/exchanges/kraken.md#createorders)
[krakenfutures](/exchanges/krakenfutures.md#createorders)
[kucoin](/exchanges/kucoin.md#createorders)
[mexc](/exchanges/mexc.md#createorders)
[modetrade](/exchanges/modetrade.md#createorders)
[okx](/exchanges/okx.md#createorders)
[pacifica](/exchanges/pacifica.md#createorders)
[paradex](/exchanges/paradex.md#createorders)
[poloniex](/exchanges/poloniex.md#createorders)
[polymarket](/exchanges/polymarket.md#createorders)
[woofipro](/exchanges/woofipro.md#createorders)

---

<a name="createOrdersRequest" id="createordersrequest"></a>

## createOrdersRequest
build the request payload signed locally with the privateKey, see ordersActionRequest for the unsigned payload

**Kind**: instance   
**Returns**: <code>object</code> - the raw request object to be sent to the exchange

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#createordersrequest)

---

<a name="createOrdersWs" id="createordersws"></a>

## createOrdersWs
create a list of trade orders using WebSocket post request

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array</code> | Yes | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#createordersws)

---

<a name="createProxyCredentials" id="createproxycredentials"></a>

## createProxyCredentials
provisions fresh trading session credentials - generates a proxy keypair, registers it with an EIP-712 CreateProxy message signed by the wallet key and caches the returned secret, the venue keeps the session valid for the requested lifetime

**Kind**: instance   
**Returns**: <code>object</code> - the session credentials, holding the proxy address, the proxy private key, the secret and the expiry timestamp


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[polymarket](/exchanges/polymarket.md#createproxycredentials)

---

<a name="createSpotOrder" id="createspotorder"></a>

## createSpotOrder
create a trade order on spot market

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market', 'limit', 'OCO', 'PEG', 'TWAP' or 'TRAILING' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of you want to trade in units of the base currency |
| price | <code>float</code> | No | the price that the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.clientOrderId | <code>string</code> | No | a unique id for the order |
| params.postOnly | <code>bool</code> | No | if true, the order will only be posted to the order book and not executed immediately, default is false |
| params.timeInForce | <code>string</code> | No | 'GTC', 'IOC' or 'FOK' |
| params.cost | <code>float</code> | No | *market buy and trailing buy orders only* the quote quantity that can be used as an alternative for the amount |
| params.triggerPrice | <code>float</code> | No | the price that a trigger order is triggered at, same as takeProfitPrice |
| params.stopLossPrice | <code>float</code> | No | the price that a stop loss order is triggered at |
| params.takeProfitPrice | <code>float</code> | No | the price that a take profit order is triggered at |
| params.triggerPriceType | <code>string</code> | No | 'last', 'mark' or 'index', default is 'last' |
| params.trailingAmount | <code>float</code> | No | the quote amount to trail away from the current market price |
| params.trailingPercent | <code>float</code> | No | the percent to trail away from the current market price |
| params.deviation | <code>float</code> | No | *PEG orders only* how much should the order price deviate from the pegged price, in percent from -10 to 10 |
| params.stealth | <code>float</code> | No | *PEG orders only* how many percent of the order is to be displayed on the orderbook, from 1 to 100 |
| params.stopPrice | <code>float</code> | No | *NB - It is NOT stopLossPrice or triggerPrice!!! OCO orders only* the limit price of the stop loss leg |

**Supported exchanges:**
[btse](/exchanges/btse.md#createspotorder)
[hashkey](/exchanges/hashkey.md#createspotorder)
[kucoin](/exchanges/kucoin.md#createspotorder)
[weex](/exchanges/weex.md#createspotorder)

---

<a name="createSpotOrders" id="createspotorders"></a>

## createSpotOrders
helper method for creating spot orders in batch

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array</code> | Yes | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.hf | <code>bool</code> | No | false, // true for hf orders |
| params.sync | <code>bool</code> | No | false, // true to use the hf sync call |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#createspotorders)

---

<a name="createSubAccount" id="createsubaccount"></a>

## createSubAccount
creates a sub-account under the main account

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| name | <code>string</code> | Yes | the name of the sub-account |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.expiresAfter | <code>int</code> | No | time in ms after which the sub-account will expire |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#createsubaccount)
[pacifica](/exchanges/pacifica.md#createsubaccount)

---

<a name="createSwapOrder" id="createswaporder"></a>

## createSwapOrder
create a trade order on swap market

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' or 'STOP' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of you want to trade in units of the base currency |
| price | <code>float</code> | No | the price that the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.postOnly | <code>bool</code> | No | if true, the order will only be posted to the order book and not executed immediately |
| params.reduceOnly | <code>bool</code> | No | true or false whether the order is reduce only |
| params.triggerPrice | <code>float</code> | No | The price at which a trigger order is triggered at |
| params.timeInForce | <code>string</code> | No | 'GTC', 'FOK', 'IOC', 'LIMIT_MAKER' or 'PO' |
| params.clientOrderId | <code>string</code> | No | a unique id for the order |

**Supported exchanges:**
[hashkey](/exchanges/hashkey.md#createswaporder)

---

<a name="createTrailingAmountOrder" id="createtrailingamountorder"></a>

## createTrailingAmountOrder
create a trailing order by providing the symbol, type, side, amount, price and trailingAmount

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much you want to trade in units of the base currency, or number of contracts |
| price | <code>float</code> | No | the price for the order to be filled at, in units of the quote currency, ignored in market orders |
| trailingAmount | <code>float</code> | Yes | the quote amount to trail away from the current market price |
| trailingTriggerPrice | <code>float</code> | Yes | the price to activate a trailing order, default uses the price argument |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[woo](/exchanges/woo.md#createtrailingamountorder)

---

<a name="createTrailingPercentOrder" id="createtrailingpercentorder"></a>

## createTrailingPercentOrder
create a trailing order by providing the symbol, type, side, amount, price and trailingPercent

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much you want to trade in units of the base currency, or number of contracts |
| price | <code>float</code> | No | the price for the order to be filled at, in units of the quote currency, ignored in market orders |
| trailingPercent | <code>float</code> | Yes | the percent to trail away from the current market price |
| trailingTriggerPrice | <code>float</code> | Yes | the price to activate a trailing order, default uses the price argument |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[htx](/exchanges/htx.md#createtrailingpercentorder)
[woo](/exchanges/woo.md#createtrailingpercentorder)

---

<a name="createTwapOrder" id="createtwaporder"></a>

## createTwapOrder
create a trade order that is executed as a TWAP order over a specified duration.

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of currency you want to trade in units of base currency, only required for sale |
| duration | <code>int</code> | Yes | the duration of the TWAP order in milliseconds |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.frequency | <code>string</code> | Yes | required order interval in seconds, 15, 20, 30, 60 or 120 |
| params.price | <code>string</code> | No | order price, required for purchase |
| params.generation | <code>int</code> | No | *only generation 2 is supported* if you want to use the API generation 1 or 2, default is 2 |

**Supported exchanges:**
[bithumb](/exchanges/bithumb.md#createtwaporder)
[hyperliquid](/exchanges/hyperliquid.md#createtwaporder)

---

<a name="createUtaOrder" id="createutaorder"></a>

## createUtaOrder
helper method for creating uta orders

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | Unified CCXT market symbol |
| type | <code>string</code> | Yes | 'limit' or 'market' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | the amount of currency to trade |
| price | <code>float</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.clientOrderId | <code>string</code> | No | client order id, defaults to uuid if not passed |
| params.cost | <code>float</code> | No | the cost of the order in units of quote currency |
| params.timeInForce | <code>string</code> | No | GTC, GTD, IOC, FOK or PO |
| params.postOnly | <code>bool</code> | No | Post only flag, invalid when timeInForce is IOC or FOK (default is false) |
| params.reduceOnly | <code>bool</code> | No | *contract markets only* A mark to reduce the position size only. Set to false by default |
| params.triggerPrice | <code>float</code> | No | The price a trigger order is triggered at |
| params.triggerDirection | <code>string</code> | No | 'ascending' or 'descending', the direction the triggerPrice is triggered from, requires triggerPrice |
| params.triggerPriceType | <code>string</code> | No | *contract markets only* "last", "mark", "index" - defaults to "mark" |
| params.stopLossPrice | <code>float</code> | No | price to trigger stop-loss orders |
| params.takeProfitPrice | <code>float</code> | No | price to trigger take-profit orders |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', (default is 'cross' for margin orders, default is 'isolated' for contract orders) Exchange-specific parameters ------------------------------------------------- |
| params.accountMode | <code>string</code> | No | 'unified' or 'classic', default is 'unified' |
| params.stp | <code>string</code> | No | '', // self trade prevention, CN, CO, CB or DC |
| params.cancelAfter | <code>int</code> | No | Cancel After N Seconds (Calculated from the time of entering the matching engine), only effective when timeInForce is GTD |
| params.sizeUnit | <code>string</code> | No | *contracts only* 'BASECCY' (amount of base currency) or 'UNIT' (number of contracts), default is 'UNIT' Classic account parameters |
| params.autoBorrow | <code>bool</code> | No | *classic margin orders only* |
| params.autoRepay | <code>bool</code> | No | *classic margin orders only* |
| params.hedged | <code>string</code> | No | *classic contract orders only* true for hedged mode, false for one way mode, default is false |
| params.leverage | <code>int</code> | No | *classic contract orders with isolated marginMode only* Leverage size of the order |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#createutaorder)

---

<a name="createVault" id="createvault"></a>

## createVault
creates a value

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| name | <code>string</code> | Yes | The name of the vault |
| description | <code>string</code> | Yes | The description of the vault |
| initialUsd | <code>number</code> | Yes | The initialUsd of the vault |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#createvault)

---

<a name="deposit" id="deposit"></a>

## deposit
make a deposit

**Kind**: instance   
**Returns**: <code>object</code> - a [transaction structure](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | the amount to deposit |
| id | <code>string</code> | Yes | the payment method id to be used for the deposit, can be retrieved from v2PrivateGetPaymentMethods |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.accountId | <code>string</code> | No | the id of the account to deposit into |

**Supported exchanges:**
[coinbase](/exchanges/coinbase.md#deposit)

---

<a name="editContractOrder" id="editcontractorder"></a>

## editContractOrder
edit a trade order

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | cancel order id |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of currency you want to trade in units of base currency |
| price | <code>float</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to edit an order in a portfolio margin account |

**Supported exchanges:**
[binance](/exchanges/binance.md#editcontractorder)

---

<a name="editOrder" id="editorder"></a>

## editOrder
edit a trade order

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | No | unified symbol of the market to create an order in |
| type | <code>string</code> | No | 'market', 'limit' or 'stop_limit' |
| side | <code>string</code> | No | 'buy' or 'sell' |
| amount | <code>float</code> | No | how much of the currency you want to trade in units of the base currency |
| price | <code>float</code> | No | the price for the order, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.triggerPrice | <code>string</code> | No | the price to trigger a stop order |
| params.timeInForce | <code>string</code> | No | 'GTC' or 'IOC', the venue supports only these two for crypto orders, defaults to 'GTC' |
| params.clientOrderId | <code>string</code> | No | a unique identifier for the order, automatically generated if not sent |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#editorder)
[binance](/exchanges/binance.md#editorder)
[bingx](/exchanges/bingx.md#editorder)
[bitfinex](/exchanges/bitfinex.md#editorder)
[bitget](/exchanges/bitget.md#editorder)
[bitstamp](/exchanges/bitstamp.md#editorder)
[bitvavo](/exchanges/bitvavo.md#editorder)
[blofin](/exchanges/blofin.md#editorder)
[btse](/exchanges/btse.md#editorder)
[bullish](/exchanges/bullish.md#editorder)
[bybit](/exchanges/bybit.md#editorder)
[coinbase](/exchanges/coinbase.md#editorder)
[coinbaseinternational](/exchanges/coinbaseinternational.md#editorder)
[cryptocom](/exchanges/cryptocom.md#editorder)
[deepcoin](/exchanges/deepcoin.md#editorder)
[delta](/exchanges/delta.md#editorder)
[deribit](/exchanges/deribit.md#editorder)
[derive](/exchanges/derive.md#editorder)
[extended](/exchanges/extended.md#editorder)
[foxbit](/exchanges/foxbit.md#editorder)
[gate](/exchanges/gate.md#editorder)
[hibachi](/exchanges/hibachi.md#editorder)
[hyperliquid](/exchanges/hyperliquid.md#editorder)
[interactivebrokers](/exchanges/interactivebrokers.md#editorder)
[kraken](/exchanges/kraken.md#editorder)
[krakenfutures](/exchanges/krakenfutures.md#editorder)
[kucoin](/exchanges/kucoin.md#editorder)
[lighter](/exchanges/lighter.md#editorder)
[modetrade](/exchanges/modetrade.md#editorder)
[mudrex](/exchanges/mudrex.md#editorder)
[nado](/exchanges/nado.md#editorder)
[ndax](/exchanges/ndax.md#editorder)
[okx](/exchanges/okx.md#editorder)
[pacifica](/exchanges/pacifica.md#editorder)
[paradex](/exchanges/paradex.md#editorder)
[phemex](/exchanges/phemex.md#editorder)
[poloniex](/exchanges/poloniex.md#editorder)
[polymarket](/exchanges/polymarket.md#editorder)
[revolutx](/exchanges/revolutx.md#editorder)
[upbit](/exchanges/upbit.md#editorder)
[whitebit](/exchanges/whitebit.md#editorder)
[woo](/exchanges/woo.md#editorder)
[woofipro](/exchanges/woofipro.md#editorder)
[xt](/exchanges/xt.md#editorder)

---

<a name="editOrderWs" id="editorderws"></a>

## editOrderWs
edit a trade order

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market to create an order in |
| type | <code>string</code> | Yes | 'market' or 'limit' |
| side | <code>string</code> | Yes | 'buy' or 'sell' |
| amount | <code>float</code> | Yes | how much of the currency you want to trade in units of the base currency |
| price | <code>float</code>, <code>undefined</code> | No | the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#editorderws)
[bitvavo](/exchanges/bitvavo.md#editorderws)
[bybit](/exchanges/bybit.md#editorderws)
[cex](/exchanges/cex.md#editorderws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#editorderws)
[cryptocom](/exchanges/cryptocom.md#editorderws)
[hyperliquid](/exchanges/hyperliquid.md#editorderws)
[nado](/exchanges/nado.md#editorderws)
[okx](/exchanges/okx.md#editorderws)
[pacifica](/exchanges/pacifica.md#editorderws)

---

<a name="editOrders" id="editorders"></a>

## editOrders
edit a list of trade orders

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| orders | <code>Array</code> | Yes | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#editorders)
[bybit](/exchanges/bybit.md#editorders)
[gate](/exchanges/gate.md#editorders)
[hibachi](/exchanges/hibachi.md#editorders)
[hyperliquid](/exchanges/hyperliquid.md#editorders)
[okx](/exchanges/okx.md#editorders)

---

<a name="editOrdersRequest" id="editordersrequest"></a>

## editOrdersRequest
build the request payload signed locally with the privateKey, see modifyActionRequest for the unsigned payload

**Kind**: instance   
**Returns**: <code>object</code> - the raw request object to be sent to the exchange

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#editordersrequest)

---

<a name="enableDemoTrading" id="enabledemotrading"></a>

## enableDemoTrading
enables or disables demo trading mode

**Kind**: instance   

| Param | Type | Required | Description |
| --- | --- | --- | --- |
| enable | <code>boolean</code> | No | true if demo trading should be enabled, false otherwise |

**Supported exchanges:**
[binance](/exchanges/binance.md#enabledemotrading)
[bitget](/exchanges/bitget.md#enabledemotrading)
[bybit](/exchanges/bybit.md#enabledemotrading)

---

<a name="enableUserDexAbstraction" id="enableuserdexabstraction"></a>

## enableUserDexAbstraction
If set, actions on HIP-3 perps will automatically transfer collateral from validator-operated USDC perps balance for HIP-3 DEXs where USDC is the collateral token, and spot otherwise

**Kind**: instance   
**Returns**: dictionary response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| enabled | <code>boolean</code> | Yes | whether to enable user dex abstraction |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code> | No | 'userDexAbstraction' or 'agentEnableDexAbstraction' default is 'userDexAbstraction' |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#enableuserdexabstraction)

---

<a name="fetchADLRank" id="fetchadlrank"></a>

## fetchADLRank
fetches the auto deleveraging rank and risk percentage for a symbol

**Kind**: instance   
**Returns**: <code>object</code> - an [auto de leverage structure](https://docs.ccxt.com/?id=auto-de-leverage-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the auto deleveraging rank for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchadlrank)

---

<a name="fetchAccount" id="fetchaccount"></a>

## fetchAccount
query for balance and get the amount of funds available for trading or funds locked in orders

**Kind**: instance   
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchaccount)
[extended](/exchanges/extended.md#fetchaccount)

---

<a name="fetchAccountIdByType" id="fetchaccountidbytype"></a>

## fetchAccountIdByType
fetch all the accounts by a type and marginModeassociated with a profile

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [account structures](https://docs.ccxt.com/?id=account-structure) indexed by the account type


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| type | <code>string</code> | Yes | 'spot', 'swap' or 'future |
| marginMode | <code>string</code> | No | 'cross' or 'isolated' |
| symbol | <code>string</code> | No | unified ccxt market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[htx](/exchanges/htx.md#fetchaccountidbytype)

---

<a name="fetchAccountSettings" id="fetchaccountsettings"></a>

## fetchAccountSettings
fetch account's market settings. Settings are cached for walletAddress. To refresh the cache, call loadAccountSettings with refresh=true

**Kind**: instance   
**Returns**: <code>object</code> - Dict repacked from list by symbol key


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.account | <code>string</code> | No | will default to walletAddress if not provided |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#fetchaccountsettings)

---

<a name="fetchAccounts" id="fetchaccounts"></a>

## fetchAccounts
fetch all the accounts associated with a profile

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [account structures](https://docs.ccxt.com/?id=account-structure) indexed by the account type


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bittrade](/exchanges/bittrade.md#fetchaccounts)
[bitvavo](/exchanges/bitvavo.md#fetchaccounts)
[bullish](/exchanges/bullish.md#fetchaccounts)
[coinbase](/exchanges/coinbase.md#fetchaccounts)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchaccounts)
[cryptocom](/exchanges/cryptocom.md#fetchaccounts)
[deribit](/exchanges/deribit.md#fetchaccounts)
[derive](/exchanges/derive.md#fetchaccounts)
[dydx](/exchanges/dydx.md#fetchaccounts)
[extended](/exchanges/extended.md#fetchaccounts)
[hashkey](/exchanges/hashkey.md#fetchaccounts)
[htx](/exchanges/htx.md#fetchaccounts)
[hyperliquid](/exchanges/hyperliquid.md#fetchaccounts)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchaccounts)
[kucoin](/exchanges/kucoin.md#fetchaccounts)
[lighter](/exchanges/lighter.md#fetchaccounts)
[luno](/exchanges/luno.md#fetchaccounts)
[mexc](/exchanges/mexc.md#fetchaccounts)
[ndax](/exchanges/ndax.md#fetchaccounts)
[okx](/exchanges/okx.md#fetchaccounts)
[whitebit](/exchanges/whitebit.md#fetchaccounts)
[woo](/exchanges/woo.md#fetchaccounts)

---

<a name="fetchAllGreeks" id="fetchallgreeks"></a>

## fetchAllGreeks
fetches all option contracts greeks, financial metrics used to measure the factors that affect the price of an options contract

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [greeks structures](https://docs.ccxt.com/?id=greeks-structure) indexed by market symbol


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified symbols of the markets to fetch greeks for, all markets are returned if not assigned |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchallgreeks)
[bybit](/exchanges/bybit.md#fetchallgreeks)
[okx](/exchanges/okx.md#fetchallgreeks)
[paradex](/exchanges/paradex.md#fetchallgreeks)

---

<a name="fetchApiKeys" id="fetchapikeys"></a>

## fetchApiKeys
fetches the api keys of the account

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#fetchapikeys)

---

<a name="fetchApprovedBuilders" id="fetchapprovedbuilders"></a>

## fetchApprovedBuilders
fetch the addresses of the builders the user approved a builder fee for

**Kind**: instance   
**Returns**: <code>Array&lt;string&gt;</code> - a list of builder addresses


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.user | <code>string</code> | No | user address, will default to this.walletAddress if not provided |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchapprovedbuilders)

---

<a name="fetchBalance" id="fetchbalance"></a>

## fetchBalance
query for balance and get the amount of funds available for trading or funds locked in orders

**Kind**: instance   
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure). note that `info` is
the composite `{ account, positions }` wrapper of both raw venue payloads, not the bare account payload it was
before crypto positions were included — read `info['account']['cash']` where `info['cash']` used to be read


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchbalance)
[apex](/exchanges/apex.md#fetchbalance)
[aster](/exchanges/aster.md#fetchbalance)
[backpack](/exchanges/backpack.md#fetchbalance)
[bigone](/exchanges/bigone.md#fetchbalance)
[binance](/exchanges/binance.md#fetchbalance)
[bingx](/exchanges/bingx.md#fetchbalance)
[bit2c](/exchanges/bit2c.md#fetchbalance)
[bit2me](/exchanges/bit2me.md#fetchbalance)
[bitbank](/exchanges/bitbank.md#fetchbalance)
[bitbns](/exchanges/bitbns.md#fetchbalance)
[bitfinex](/exchanges/bitfinex.md#fetchbalance)
[bitflyer](/exchanges/bitflyer.md#fetchbalance)
[bitget](/exchanges/bitget.md#fetchbalance)
[bithumb](/exchanges/bithumb.md#fetchbalance)
[bitopro](/exchanges/bitopro.md#fetchbalance)
[bitrue](/exchanges/bitrue.md#fetchbalance)
[bitso](/exchanges/bitso.md#fetchbalance)
[bitstamp](/exchanges/bitstamp.md#fetchbalance)
[bitteam](/exchanges/bitteam.md#fetchbalance)
[bittrade](/exchanges/bittrade.md#fetchbalance)
[bitvavo](/exchanges/bitvavo.md#fetchbalance)
[blockchaincom](/exchanges/blockchaincom.md#fetchbalance)
[blofin](/exchanges/blofin.md#fetchbalance)
[btcbox](/exchanges/btcbox.md#fetchbalance)
[btcmarkets](/exchanges/btcmarkets.md#fetchbalance)
[btcturk](/exchanges/btcturk.md#fetchbalance)
[btse](/exchanges/btse.md#fetchbalance)
[bullish](/exchanges/bullish.md#fetchbalance)
[bybit](/exchanges/bybit.md#fetchbalance)
[cex](/exchanges/cex.md#fetchbalance)
[coinbase](/exchanges/coinbase.md#fetchbalance)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchbalance)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchbalance)
[coincheck](/exchanges/coincheck.md#fetchbalance)
[coinmate](/exchanges/coinmate.md#fetchbalance)
[coinone](/exchanges/coinone.md#fetchbalance)
[coinsph](/exchanges/coinsph.md#fetchbalance)
[coinspot](/exchanges/coinspot.md#fetchbalance)
[cryptocom](/exchanges/cryptocom.md#fetchbalance)
[cryptomus](/exchanges/cryptomus.md#fetchbalance)
[deepcoin](/exchanges/deepcoin.md#fetchbalance)
[delta](/exchanges/delta.md#fetchbalance)
[deribit](/exchanges/deribit.md#fetchbalance)
[derive](/exchanges/derive.md#fetchbalance)
[digifinex](/exchanges/digifinex.md#fetchbalance)
[dydx](/exchanges/dydx.md#fetchbalance)
[extended](/exchanges/extended.md#fetchbalance)
[foxbit](/exchanges/foxbit.md#fetchbalance)
[gate](/exchanges/gate.md#fetchbalance)
[gemini](/exchanges/gemini.md#fetchbalance)
[grvt](/exchanges/grvt.md#fetchbalance)
[hashkey](/exchanges/hashkey.md#fetchbalance)
[hibachi](/exchanges/hibachi.md#fetchbalance)
[hitbtc](/exchanges/hitbtc.md#fetchbalance)
[hollaex](/exchanges/hollaex.md#fetchbalance)
[htx](/exchanges/htx.md#fetchbalance)
[hyperliquid](/exchanges/hyperliquid.md#fetchbalance)
[independentreserve](/exchanges/independentreserve.md#fetchbalance)
[indodax](/exchanges/indodax.md#fetchbalance)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchbalance)
[kalshi](/exchanges/kalshi.md#fetchbalance)
[kraken](/exchanges/kraken.md#fetchbalance)
[krakenfutures](/exchanges/krakenfutures.md#fetchbalance)
[kucoin](/exchanges/kucoin.md#fetchbalance)
[latoken](/exchanges/latoken.md#fetchbalance)
[lbank](/exchanges/lbank.md#fetchbalance)
[lighter](/exchanges/lighter.md#fetchbalance)
[luno](/exchanges/luno.md#fetchbalance)
[mercado](/exchanges/mercado.md#fetchbalance)
[mexc](/exchanges/mexc.md#fetchbalance)
[modetrade](/exchanges/modetrade.md#fetchbalance)
[mudrex](/exchanges/mudrex.md#fetchbalance)
[nado](/exchanges/nado.md#fetchbalance)
[ndax](/exchanges/ndax.md#fetchbalance)
[okx](/exchanges/okx.md#fetchbalance)
[onetrading](/exchanges/onetrading.md#fetchbalance)
[p2b](/exchanges/p2b.md#fetchbalance)
[pacifica](/exchanges/pacifica.md#fetchbalance)
[paradex](/exchanges/paradex.md#fetchbalance)
[paymium](/exchanges/paymium.md#fetchbalance)
[phemex](/exchanges/phemex.md#fetchbalance)
[poloniex](/exchanges/poloniex.md#fetchbalance)
[polymarket](/exchanges/polymarket.md#fetchbalance)
[revolutx](/exchanges/revolutx.md#fetchbalance)
[tokocrypto](/exchanges/tokocrypto.md#fetchbalance)
[toobit](/exchanges/toobit.md#fetchbalance)
[upbit](/exchanges/upbit.md#fetchbalance)
[weex](/exchanges/weex.md#fetchbalance)
[whitebit](/exchanges/whitebit.md#fetchbalance)
[woo](/exchanges/woo.md#fetchbalance)
[woofipro](/exchanges/woofipro.md#fetchbalance)
[xt](/exchanges/xt.md#fetchbalance)
[zaif](/exchanges/zaif.md#fetchbalance)
[zebpay](/exchanges/zebpay.md#fetchbalance)

---

<a name="fetchBalanceWs" id="fetchbalancews"></a>

## fetchBalanceWs
fetch balance and get the amount of funds available for trading or funds locked in orders

**Kind**: instance   
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code>, <code>undefined</code> | No | 'spot', 'margin', 'swap', 'future', 'savings' or 'funding', use params.subType 'inverse' for COIN-M |
| params.marginMode | <code>string</code>, <code>undefined</code> | No | 'cross' or 'isolated', for margin trading, uses this.options.defaultMarginMode if not passed, defaults to undefined/None/null |
| params.symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | No | unified market symbols, only used in isolated margin mode |
| params.method | <code>string</code>, <code>undefined</code> | No | method to use. Can be account.balance, account.status, v2/account.balance or v2/account.status |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchbalancews)
[bitvavo](/exchanges/bitvavo.md#fetchbalancews)
[cex](/exchanges/cex.md#fetchbalancews)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchbalancews)

---

<a name="fetchBidsAsks" id="fetchbidsasks"></a>

## fetchBidsAsks
fetches the bid and ask price and volume for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | unified symbols of the markets to fetch the bids and asks for, all markets are returned if not assigned |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchbidsasks)
[binance](/exchanges/binance.md#fetchbidsasks)
[bingx](/exchanges/bingx.md#fetchbidsasks)
[bitrue](/exchanges/bitrue.md#fetchbidsasks)
[bybit](/exchanges/bybit.md#fetchbidsasks)
[coinbase](/exchanges/coinbase.md#fetchbidsasks)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchbidsasks)
[kucoinfutures](/exchanges/kucoinfutures.md#fetchbidsasks)
[mexc](/exchanges/mexc.md#fetchbidsasks)
[polymarket](/exchanges/polymarket.md#fetchbidsasks)
[tokocrypto](/exchanges/tokocrypto.md#fetchbidsasks)
[toobit](/exchanges/toobit.md#fetchbidsasks)
[weex](/exchanges/weex.md#fetchbidsasks)
[xt](/exchanges/xt.md#fetchbidsasks)

---

<a name="fetchBorrowInterest" id="fetchborrowinterest"></a>

## fetchBorrowInterest
fetch the interest owed by the user for borrowing currency for margin trading

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [borrow interest structures](https://docs.ccxt.com/?id=borrow-interest-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| symbol | <code>string</code> | No | unified market symbol when fetch interest in isolated markets |
| since | <code>int</code> | No | the earliest time in ms to fetch borrrow interest for |
| limit | <code>int</code> | No | the maximum number of structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to fetch the borrow interest in a portfolio margin account |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchborrowinterest)
[bitget](/exchanges/bitget.md#fetchborrowinterest)
[bybit](/exchanges/bybit.md#fetchborrowinterest)
[derive](/exchanges/derive.md#fetchborrowinterest)
[gate](/exchanges/gate.md#fetchborrowinterest)
[htx](/exchanges/htx.md#fetchborrowinterest)
[hyperliquid](/exchanges/hyperliquid.md#fetchborrowinterest)
[kucoin](/exchanges/kucoin.md#fetchborrowinterest)
[okx](/exchanges/okx.md#fetchborrowinterest)
[whitebit](/exchanges/whitebit.md#fetchborrowinterest)

---

<a name="fetchBorrowRateHistories" id="fetchborrowratehistories"></a>

## fetchBorrowRateHistories
retrieves a history of a multiple currencies borrow interest rate at specific time slots, returns all currencies if no symbols passed, default is undefined

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [borrow rate structures](https://docs.ccxt.com/?id=borrow-rate-structure) indexed by the market symbol


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified currency codes, default is undefined |
| since | <code>int</code> | No | timestamp in ms of the earliest borrowRate, default is undefined |
| limit | <code>int</code> | No | max number of borrow rate prices to return, default is undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated' default is 'cross' |
| params.until | <code>int</code> | No | the latest time in ms to fetch entries for |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchborrowratehistories)
[okx](/exchanges/okx.md#fetchborrowratehistories)

---

<a name="fetchBorrowRateHistory" id="fetchborrowratehistory"></a>

## fetchBorrowRateHistory
retrieves a history of a currencies borrow interest rate at specific time slots

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of [borrow rate structures](https://docs.ccxt.com/?id=borrow-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | timestamp for the earliest borrow rate |
| limit | <code>int</code> | No | the maximum number of [borrow rate structures](https://docs.ccxt.com/?id=borrow-rate-structure) to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchborrowratehistory)
[bullish](/exchanges/bullish.md#fetchborrowratehistory)
[bybit](/exchanges/bybit.md#fetchborrowratehistory)
[derive](/exchanges/derive.md#fetchborrowratehistory)
[kucoin](/exchanges/kucoin.md#fetchborrowratehistory)
[okx](/exchanges/okx.md#fetchborrowratehistory)

---

<a name="fetchBuilderApprovals" id="fetchbuilderapprovals"></a>

## fetchBuilderApprovals
fetches the builder codes approved by an account

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - the api result


| Param | Type | Description |
| --- | --- | --- |
| address | <code>string</code> | the account address |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#fetchbuilderapprovals)

---

<a name="fetchCanceledAndClosedOrders" id="fetchcanceledandclosedorders"></a>

## fetchCanceledAndClosedOrders
fetches information on multiple canceled orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol of the market the orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to fetch orders in a portfolio margin account |
| params.trigger | <code>boolean</code> | No | set to true if you would like to fetch portfolio margin account trigger or conditional orders |
| params.stock | <code>boolean</code> | No | set to true if you would like to fetch tokenized stock orders |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchcanceledandclosedorders)
[bingx](/exchanges/bingx.md#fetchcanceledandclosedorders)
[bit2me](/exchanges/bit2me.md#fetchcanceledandclosedorders)
[bitget](/exchanges/bitget.md#fetchcanceledandclosedorders)
[bullish](/exchanges/bullish.md#fetchcanceledandclosedorders)
[bybit](/exchanges/bybit.md#fetchcanceledandclosedorders)
[deepcoin](/exchanges/deepcoin.md#fetchcanceledandclosedorders)
[derive](/exchanges/derive.md#fetchcanceledandclosedorders)
[gate](/exchanges/gate.md#fetchcanceledandclosedorders)
[hashkey](/exchanges/hashkey.md#fetchcanceledandclosedorders)
[hyperliquid](/exchanges/hyperliquid.md#fetchcanceledandclosedorders)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchcanceledandclosedorders)
[nado](/exchanges/nado.md#fetchcanceledandclosedorders)
[pacifica](/exchanges/pacifica.md#fetchcanceledandclosedorders)
[weex](/exchanges/weex.md#fetchcanceledandclosedorders)

---

<a name="fetchCanceledOrders" id="fetchcanceledorders"></a>

## fetchCanceledOrders
fetches information on multiple canceled orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol of the market the orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to fetch orders in a portfolio margin account |
| params.trigger | <code>boolean</code> | No | set to true if you would like to fetch portfolio margin account trigger or conditional orders |
| params.stock | <code>boolean</code> | No | set to true if you would like to fetch tokenized stock orders |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchcanceledorders)
[bingx](/exchanges/bingx.md#fetchcanceledorders)
[bit2me](/exchanges/bit2me.md#fetchcanceledorders)
[bitget](/exchanges/bitget.md#fetchcanceledorders)
[bithumb](/exchanges/bithumb.md#fetchcanceledorders)
[bitteam](/exchanges/bitteam.md#fetchcanceledorders)
[blockchaincom](/exchanges/blockchaincom.md#fetchcanceledorders)
[bullish](/exchanges/bullish.md#fetchcanceledorders)
[bybit](/exchanges/bybit.md#fetchcanceledorders)
[coinbase](/exchanges/coinbase.md#fetchcanceledorders)
[deepcoin](/exchanges/deepcoin.md#fetchcanceledorders)
[derive](/exchanges/derive.md#fetchcanceledorders)
[extended](/exchanges/extended.md#fetchcanceledorders)
[foxbit](/exchanges/foxbit.md#fetchcanceledorders)
[gate](/exchanges/gate.md#fetchcanceledorders)
[hibachi](/exchanges/hibachi.md#fetchcanceledorders)
[htx](/exchanges/htx.md#fetchcanceledorders)
[hyperliquid](/exchanges/hyperliquid.md#fetchcanceledorders)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchcanceledorders)
[krakenfutures](/exchanges/krakenfutures.md#fetchcanceledorders)
[mexc](/exchanges/mexc.md#fetchcanceledorders)
[nado](/exchanges/nado.md#fetchcanceledorders)
[okx](/exchanges/okx.md#fetchcanceledorders)
[pacifica](/exchanges/pacifica.md#fetchcanceledorders)
[upbit](/exchanges/upbit.md#fetchcanceledorders)
[weex](/exchanges/weex.md#fetchcanceledorders)
[xt](/exchanges/xt.md#fetchcanceledorders)

---

<a name="fetchClosedOrder" id="fetchclosedorder"></a>

## fetchClosedOrder
fetch an open order by it's id

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified market symbol, default is undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitfinex](/exchanges/bitfinex.md#fetchclosedorder)
[bybit](/exchanges/bybit.md#fetchclosedorder)
[cex](/exchanges/cex.md#fetchclosedorder)
[deepcoin](/exchanges/deepcoin.md#fetchclosedorder)

---

<a name="fetchClosedOrders" id="fetchclosedorders"></a>

## fetchClosedOrders
fetches information on multiple closed orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;Order&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch orders for |
| params.direction | <code>string</code> | No | the ordering of the results, 'asc' or 'desc', defaults to 'asc' when since is set |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchclosedorders)
[bigone](/exchanges/bigone.md#fetchclosedorders)
[binance](/exchanges/binance.md#fetchclosedorders)
[bingx](/exchanges/bingx.md#fetchclosedorders)
[bit2me](/exchanges/bit2me.md#fetchclosedorders)
[bitfinex](/exchanges/bitfinex.md#fetchclosedorders)
[bitflyer](/exchanges/bitflyer.md#fetchclosedorders)
[bitget](/exchanges/bitget.md#fetchclosedorders)
[bithumb](/exchanges/bithumb.md#fetchclosedorders)
[bitopro](/exchanges/bitopro.md#fetchclosedorders)
[bitrue](/exchanges/bitrue.md#fetchclosedorders)
[bitteam](/exchanges/bitteam.md#fetchclosedorders)
[bittrade](/exchanges/bittrade.md#fetchclosedorders)
[blockchaincom](/exchanges/blockchaincom.md#fetchclosedorders)
[blofin](/exchanges/blofin.md#fetchclosedorders)
[btcmarkets](/exchanges/btcmarkets.md#fetchclosedorders)
[bullish](/exchanges/bullish.md#fetchclosedorders)
[bybit](/exchanges/bybit.md#fetchclosedorders)
[cex](/exchanges/cex.md#fetchclosedorders)
[coinbase](/exchanges/coinbase.md#fetchclosedorders)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchclosedorders)
[coinsph](/exchanges/coinsph.md#fetchclosedorders)
[deepcoin](/exchanges/deepcoin.md#fetchclosedorders)
[delta](/exchanges/delta.md#fetchclosedorders)
[deribit](/exchanges/deribit.md#fetchclosedorders)
[derive](/exchanges/derive.md#fetchclosedorders)
[dydx](/exchanges/dydx.md#fetchclosedorders)
[extended](/exchanges/extended.md#fetchclosedorders)
[foxbit](/exchanges/foxbit.md#fetchclosedorders)
[gate](/exchanges/gate.md#fetchclosedorders)
[hibachi](/exchanges/hibachi.md#fetchclosedorders)
[hitbtc](/exchanges/hitbtc.md#fetchclosedorders)
[hollaex](/exchanges/hollaex.md#fetchclosedorders)
[htx](/exchanges/htx.md#fetchclosedorders)
[hyperliquid](/exchanges/hyperliquid.md#fetchclosedorders)
[independentreserve](/exchanges/independentreserve.md#fetchclosedorders)
[indodax](/exchanges/indodax.md#fetchclosedorders)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchclosedorders)
[kraken](/exchanges/kraken.md#fetchclosedorders)
[krakenfutures](/exchanges/krakenfutures.md#fetchclosedorders)
[kucoin](/exchanges/kucoin.md#fetchclosedorders)
[lighter](/exchanges/lighter.md#fetchclosedorders)
[luno](/exchanges/luno.md#fetchclosedorders)
[mexc](/exchanges/mexc.md#fetchclosedorders)
[modetrade](/exchanges/modetrade.md#fetchclosedorders)
[mudrex](/exchanges/mudrex.md#fetchclosedorders)
[nado](/exchanges/nado.md#fetchclosedorders)
[okx](/exchanges/okx.md#fetchclosedorders)
[onetrading](/exchanges/onetrading.md#fetchclosedorders)
[p2b](/exchanges/p2b.md#fetchclosedorders)
[pacifica](/exchanges/pacifica.md#fetchclosedorders)
[phemex](/exchanges/phemex.md#fetchclosedorders)
[poloniex](/exchanges/poloniex.md#fetchclosedorders)
[revolutx](/exchanges/revolutx.md#fetchclosedorders)
[tokocrypto](/exchanges/tokocrypto.md#fetchclosedorders)
[toobit](/exchanges/toobit.md#fetchclosedorders)
[upbit](/exchanges/upbit.md#fetchclosedorders)
[weex](/exchanges/weex.md#fetchclosedorders)
[whitebit](/exchanges/whitebit.md#fetchclosedorders)
[woo](/exchanges/woo.md#fetchclosedorders)
[woofipro](/exchanges/woofipro.md#fetchclosedorders)
[xt](/exchanges/xt.md#fetchclosedorders)
[zaif](/exchanges/zaif.md#fetchclosedorders)

---

<a name="fetchClosedOrdersWs" id="fetchclosedordersws"></a>

## fetchClosedOrdersWs
fetch closed orders

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch open orders for |
| limit | <code>int</code> | No | the maximum number of open orders structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchclosedordersws)

---

<a name="fetchContractBalance" id="fetchcontractbalance"></a>

## fetchContractBalance
query for balance and get the amount of funds available for trading or funds locked in orders

**Kind**: instance   
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.code | <code>object</code> | No | the unified currency code to fetch the balance for, if not provided, the default .options['fetchBalance']['code'] will be used |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchcontractbalance)

---

<a name="fetchContractDepositAddress" id="fetchcontractdepositaddress"></a>

## fetchContractDepositAddress
fetch the deposit address for a currency associated with this account

**Kind**: instance   
**Returns**: <code>object</code> - an [address structure](https://docs.ccxt.com/?id=address-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchcontractdepositaddress)

---

<a name="fetchContractDeposits" id="fetchcontractdeposits"></a>

## fetchContractDeposits
helper method for fetching deposits for futures accounts

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch deposits for |
| limit | <code>int</code> | No | the maximum number of deposits structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchcontractdeposits)

---

<a name="fetchContractOrder" id="fetchcontractorder"></a>

## fetchContractOrder
fetc contract order

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchcontractorder)

---

<a name="fetchContractOrdersByStatus" id="fetchcontractordersbystatus"></a>

## fetchContractOrdersByStatus
fetches a list of contract orders placed on the exchange

**Kind**: instance   
**Returns**: An [array of order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| status | <code>string</code> | Yes | 'active' or 'closed', only 'active' is valid for stop orders |
| symbol | <code>string</code> | Yes | unified symbol for the market to retrieve orders from |
| since | <code>int</code> | No | timestamp in ms of the earliest order to retrieve |
| limit | <code>int</code> | No | The maximum number of orders to retrieve |
| params | <code>object</code> | No | exchange specific parameters |
| params.trigger | <code>bool</code> | No | set to true to retrieve untriggered stop orders |
| params.until | <code>int</code> | No | End time in ms |
| params.side | <code>string</code> | No | buy or sell |
| params.type | <code>string</code> | No | limit or market |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchcontractordersbystatus)

---

<a name="fetchContractWithdrawals" id="fetchcontractwithdrawals"></a>

## fetchContractWithdrawals
helper method for fetching withdrawals for futures accounts

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch withdrawals for |
| limit | <code>int</code> | No | the maximum number of withdrawals structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchcontractwithdrawals)

---

<a name="fetchConvertCurrencies" id="fetchconvertcurrencies"></a>

## fetchConvertCurrencies
fetches all available currencies that can be converted

**Kind**: instance   
**Returns**: <code>object</code> - an associative dictionary of currencies


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchconvertcurrencies)
[bitget](/exchanges/bitget.md#fetchconvertcurrencies)
[bybit](/exchanges/bybit.md#fetchconvertcurrencies)
[okx](/exchanges/okx.md#fetchconvertcurrencies)
[woo](/exchanges/woo.md#fetchconvertcurrencies)

---

<a name="fetchConvertQuote" id="fetchconvertquote"></a>

## fetchConvertQuote
fetches an indicative quote for converting between a tokenized stock and its quote currency

**Kind**: instance   
**Returns**: <code>object</code> - indicative conversion estimate; the price is a bound and is not guaranteed


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| fromCode | <code>string</code> | Yes | the currency to convert from |
| toCode | <code>string</code> | Yes | the currency to convert to |
| amount | <code>float</code> | Yes | amount in units of the from currency |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.price | <code>float</code> | No | optional limit price when converting quote currency to stock |

**Supported exchanges:**
[backpack](/exchanges/backpack.md#fetchconvertquote)
[binance](/exchanges/binance.md#fetchconvertquote)
[bitget](/exchanges/bitget.md#fetchconvertquote)
[bybit](/exchanges/bybit.md#fetchconvertquote)
[coinbase](/exchanges/coinbase.md#fetchconvertquote)
[hollaex](/exchanges/hollaex.md#fetchconvertquote)
[okx](/exchanges/okx.md#fetchconvertquote)
[phemex](/exchanges/phemex.md#fetchconvertquote)
[whitebit](/exchanges/whitebit.md#fetchconvertquote)
[woo](/exchanges/woo.md#fetchconvertquote)

---

<a name="fetchConvertTrade" id="fetchconverttrade"></a>

## fetchConvertTrade
fetch the data for a conversion trade

**Kind**: instance   
**Returns**: <code>object</code> - a [conversion structure](https://docs.ccxt.com/?id=conversion-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | the id of the trade that you want to fetch |
| code | <code>string</code> | No | the unified currency code of the conversion trade |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchconverttrade)
[bybit](/exchanges/bybit.md#fetchconverttrade)
[coinbase](/exchanges/coinbase.md#fetchconverttrade)
[okx](/exchanges/okx.md#fetchconverttrade)
[woo](/exchanges/woo.md#fetchconverttrade)

---

<a name="fetchConvertTradeHistory" id="fetchconverttradehistory"></a>

## fetchConvertTradeHistory
fetch the users history of conversion trades

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [conversion structures](https://docs.ccxt.com/?id=conversion-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | the unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch conversions for |
| limit | <code>int</code> | No | the maximum number of conversion structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest conversion to fetch |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchconverttradehistory)
[bitget](/exchanges/bitget.md#fetchconverttradehistory)
[bybit](/exchanges/bybit.md#fetchconverttradehistory)
[okx](/exchanges/okx.md#fetchconverttradehistory)
[phemex](/exchanges/phemex.md#fetchconverttradehistory)
[whitebit](/exchanges/whitebit.md#fetchconverttradehistory)
[woo](/exchanges/woo.md#fetchconverttradehistory)

---

<a name="fetchCrossBorrowRate" id="fetchcrossborrowrate"></a>

## fetchCrossBorrowRate
fetch the rate of interest to borrow a currency for margin trading

**Kind**: instance   
**Returns**: <code>object</code> - a [borrow rate structure](https://docs.ccxt.com/?id=borrow-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchcrossborrowrate)
[bitget](/exchanges/bitget.md#fetchcrossborrowrate)
[bybit](/exchanges/bybit.md#fetchcrossborrowrate)
[digifinex](/exchanges/digifinex.md#fetchcrossborrowrate)
[hyperliquid](/exchanges/hyperliquid.md#fetchcrossborrowrate)
[kucoin](/exchanges/kucoin.md#fetchcrossborrowrate)
[okx](/exchanges/okx.md#fetchcrossborrowrate)

---

<a name="fetchCrossBorrowRates" id="fetchcrossborrowrates"></a>

## fetchCrossBorrowRates
fetch the borrow interest rates of all currencies

**Kind**: instance   
**Returns**: <code>object</code> - a list of [borrow rate structures](https://docs.ccxt.com/?id=borrow-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[digifinex](/exchanges/digifinex.md#fetchcrossborrowrates)
[hyperliquid](/exchanges/hyperliquid.md#fetchcrossborrowrates)
[okx](/exchanges/okx.md#fetchcrossborrowrates)

---

<a name="fetchCurrencies" id="fetchcurrencies"></a>

## fetchCurrencies
fetches all available currencies on an exchange

**Kind**: instance   
**Returns**: <code>object</code> - an associative dictionary of currencies


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchcurrencies)
[aster](/exchanges/aster.md#fetchcurrencies)
[backpack](/exchanges/backpack.md#fetchcurrencies)
[bigone](/exchanges/bigone.md#fetchcurrencies)
[binance](/exchanges/binance.md#fetchcurrencies)
[bingx](/exchanges/bingx.md#fetchcurrencies)
[bit2me](/exchanges/bit2me.md#fetchcurrencies)
[bitfinex](/exchanges/bitfinex.md#fetchcurrencies)
[bitget](/exchanges/bitget.md#fetchcurrencies)
[bitopro](/exchanges/bitopro.md#fetchcurrencies)
[bitrue](/exchanges/bitrue.md#fetchcurrencies)
[bitso](/exchanges/bitso.md#fetchcurrencies)
[bitstamp](/exchanges/bitstamp.md#fetchcurrencies)
[bitteam](/exchanges/bitteam.md#fetchcurrencies)
[bittrade](/exchanges/bittrade.md#fetchcurrencies)
[bitvavo](/exchanges/bitvavo.md#fetchcurrencies)
[blofin](/exchanges/blofin.md#fetchcurrencies)
[bullish](/exchanges/bullish.md#fetchcurrencies)
[bybit](/exchanges/bybit.md#fetchcurrencies)
[cex](/exchanges/cex.md#fetchcurrencies)
[coinbase](/exchanges/coinbase.md#fetchcurrencies)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchcurrencies)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchcurrencies)
[coinone](/exchanges/coinone.md#fetchcurrencies)
[coinsph](/exchanges/coinsph.md#fetchcurrencies)
[cryptocom](/exchanges/cryptocom.md#fetchcurrencies)
[cryptomus](/exchanges/cryptomus.md#fetchcurrencies)
[delta](/exchanges/delta.md#fetchcurrencies)
[deribit](/exchanges/deribit.md#fetchcurrencies)
[derive](/exchanges/derive.md#fetchcurrencies)
[digifinex](/exchanges/digifinex.md#fetchcurrencies)
[extended](/exchanges/extended.md#fetchcurrencies)
[gate](/exchanges/gate.md#fetchcurrencies)
[gemini](/exchanges/gemini.md#fetchcurrencies)
[grvt](/exchanges/grvt.md#fetchcurrencies)
[hashkey](/exchanges/hashkey.md#fetchcurrencies)
[hitbtc](/exchanges/hitbtc.md#fetchcurrencies)
[hollaex](/exchanges/hollaex.md#fetchcurrencies)
[htx](/exchanges/htx.md#fetchcurrencies)
[hyperliquid](/exchanges/hyperliquid.md#fetchcurrencies)
[kraken](/exchanges/kraken.md#fetchcurrencies)
[kucoin](/exchanges/kucoin.md#fetchcurrencies)
[latoken](/exchanges/latoken.md#fetchcurrencies)
[lbank](/exchanges/lbank.md#fetchcurrencies)
[lighter](/exchanges/lighter.md#fetchcurrencies)
[luno](/exchanges/luno.md#fetchcurrencies)
[mexc](/exchanges/mexc.md#fetchcurrencies)
[modetrade](/exchanges/modetrade.md#fetchcurrencies)
[nado](/exchanges/nado.md#fetchcurrencies)
[ndax](/exchanges/ndax.md#fetchcurrencies)
[okx](/exchanges/okx.md#fetchcurrencies)
[onetrading](/exchanges/onetrading.md#fetchcurrencies)
[phemex](/exchanges/phemex.md#fetchcurrencies)
[poloniex](/exchanges/poloniex.md#fetchcurrencies)
[polymarket](/exchanges/polymarket.md#fetchcurrencies)
[revolutx](/exchanges/revolutx.md#fetchcurrencies)
[toobit](/exchanges/toobit.md#fetchcurrencies)
[weex](/exchanges/weex.md#fetchcurrencies)
[whitebit](/exchanges/whitebit.md#fetchcurrencies)
[woo](/exchanges/woo.md#fetchcurrencies)
[woofipro](/exchanges/woofipro.md#fetchcurrencies)
[xt](/exchanges/xt.md#fetchcurrencies)
[zebpay](/exchanges/zebpay.md#fetchcurrencies)

---

<a name="fetchCurrenciesWs" id="fetchcurrenciesws"></a>

## fetchCurrenciesWs
fetches all available currencies on an exchange

**Kind**: instance   
**Returns**: <code>object</code> - an associative dictionary of currencies


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#fetchcurrenciesws)

---

<a name="fetchDeposit" id="fetchdeposit"></a>

## fetchDeposit
fetch data on a currency deposit via the deposit id, looks back 30 days for uta accounts and 90 days otherwise

**Kind**: instance   
**Returns**: <code>object</code> - a [transaction structure](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | deposit id |
| code | <code>string</code> | No | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.uta | <code>boolean</code> | No | set to true for the unified trading account (uta), defaults to false |

**Supported exchanges:**
[bitget](/exchanges/bitget.md#fetchdeposit)
[bithumb](/exchanges/bithumb.md#fetchdeposit)
[bitso](/exchanges/bitso.md#fetchdeposit)
[blockchaincom](/exchanges/blockchaincom.md#fetchdeposit)
[blofin](/exchanges/blofin.md#fetchdeposit)
[coinbase](/exchanges/coinbase.md#fetchdeposit)
[okx](/exchanges/okx.md#fetchdeposit)
[upbit](/exchanges/upbit.md#fetchdeposit)
[whitebit](/exchanges/whitebit.md#fetchdeposit)

---

<a name="fetchDepositAddress" id="fetchdepositaddress"></a>

## fetchDepositAddress
fetch the deposit address for a currency associated with this account

**Kind**: instance   
**Returns**: <code>object</code> - an [address structure](https://docs.ccxt.com/?id=address-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchdepositaddress)
[backpack](/exchanges/backpack.md#fetchdepositaddress)
[bigone](/exchanges/bigone.md#fetchdepositaddress)
[binance](/exchanges/binance.md#fetchdepositaddress)
[bingx](/exchanges/bingx.md#fetchdepositaddress)
[bit2c](/exchanges/bit2c.md#fetchdepositaddress)
[bitbank](/exchanges/bitbank.md#fetchdepositaddress)
[bitbns](/exchanges/bitbns.md#fetchdepositaddress)
[bitfinex](/exchanges/bitfinex.md#fetchdepositaddress)
[bitget](/exchanges/bitget.md#fetchdepositaddress)
[bithumb](/exchanges/bithumb.md#fetchdepositaddress)
[bitso](/exchanges/bitso.md#fetchdepositaddress)
[bitstamp](/exchanges/bitstamp.md#fetchdepositaddress)
[bitvavo](/exchanges/bitvavo.md#fetchdepositaddress)
[blockchaincom](/exchanges/blockchaincom.md#fetchdepositaddress)
[blofin](/exchanges/blofin.md#fetchdepositaddress)
[bullish](/exchanges/bullish.md#fetchdepositaddress)
[bybit](/exchanges/bybit.md#fetchdepositaddress)
[cex](/exchanges/cex.md#fetchdepositaddress)
[coinbase](/exchanges/coinbase.md#fetchdepositaddress)
[coinsph](/exchanges/coinsph.md#fetchdepositaddress)
[cryptocom](/exchanges/cryptocom.md#fetchdepositaddress)
[deepcoin](/exchanges/deepcoin.md#fetchdepositaddress)
[delta](/exchanges/delta.md#fetchdepositaddress)
[deribit](/exchanges/deribit.md#fetchdepositaddress)
[digifinex](/exchanges/digifinex.md#fetchdepositaddress)
[foxbit](/exchanges/foxbit.md#fetchdepositaddress)
[gate](/exchanges/gate.md#fetchdepositaddress)
[gemini](/exchanges/gemini.md#fetchdepositaddress)
[hashkey](/exchanges/hashkey.md#fetchdepositaddress)
[hibachi](/exchanges/hibachi.md#fetchdepositaddress)
[hitbtc](/exchanges/hitbtc.md#fetchdepositaddress)
[htx](/exchanges/htx.md#fetchdepositaddress)
[independentreserve](/exchanges/independentreserve.md#fetchdepositaddress)
[kraken](/exchanges/kraken.md#fetchdepositaddress)
[kucoin](/exchanges/kucoin.md#fetchdepositaddress)
[lbank](/exchanges/lbank.md#fetchdepositaddress)
[luno](/exchanges/luno.md#fetchdepositaddress)
[mexc](/exchanges/mexc.md#fetchdepositaddress)
[ndax](/exchanges/ndax.md#fetchdepositaddress)
[okx](/exchanges/okx.md#fetchdepositaddress)
[paymium](/exchanges/paymium.md#fetchdepositaddress)
[phemex](/exchanges/phemex.md#fetchdepositaddress)
[poloniex](/exchanges/poloniex.md#fetchdepositaddress)
[tokocrypto](/exchanges/tokocrypto.md#fetchdepositaddress)
[toobit](/exchanges/toobit.md#fetchdepositaddress)
[upbit](/exchanges/upbit.md#fetchdepositaddress)
[whitebit](/exchanges/whitebit.md#fetchdepositaddress)
[woo](/exchanges/woo.md#fetchdepositaddress)
[xt](/exchanges/xt.md#fetchdepositaddress)

---

<a name="fetchDepositAddresses" id="fetchdepositaddresses"></a>

## fetchDepositAddresses
fetch deposit addresses for multiple currencies (when available)

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [address structures](https://docs.ccxt.com/?id=address-structure) indexed by currency code


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code> | No | list of unified currency codes, default is undefined (all currencies) |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.generation | <code>int</code> | No | *only generation 2 is supported* if you want to use the API generation 1 or 2, default is 2 |

**Supported exchanges:**
[bithumb](/exchanges/bithumb.md#fetchdepositaddresses)
[coinbase](/exchanges/coinbase.md#fetchdepositaddresses)
[coinone](/exchanges/coinone.md#fetchdepositaddresses)
[deepcoin](/exchanges/deepcoin.md#fetchdepositaddresses)
[hollaex](/exchanges/hollaex.md#fetchdepositaddresses)
[indodax](/exchanges/indodax.md#fetchdepositaddresses)
[paymium](/exchanges/paymium.md#fetchdepositaddresses)
[upbit](/exchanges/upbit.md#fetchdepositaddresses)

---

<a name="fetchDepositAddressesByNetwork" id="fetchdepositaddressesbynetwork"></a>

## fetchDepositAddressesByNetwork
fetch the deposit addresses for a currency associated with this account

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary [address structures](https://docs.ccxt.com/?id=address-structure), indexed by the network


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#fetchdepositaddressesbynetwork)
[bybit](/exchanges/bybit.md#fetchdepositaddressesbynetwork)
[cryptocom](/exchanges/cryptocom.md#fetchdepositaddressesbynetwork)
[gate](/exchanges/gate.md#fetchdepositaddressesbynetwork)
[gemini](/exchanges/gemini.md#fetchdepositaddressesbynetwork)
[htx](/exchanges/htx.md#fetchdepositaddressesbynetwork)
[kucoin](/exchanges/kucoin.md#fetchdepositaddressesbynetwork)
[mexc](/exchanges/mexc.md#fetchdepositaddressesbynetwork)
[okx](/exchanges/okx.md#fetchdepositaddressesbynetwork)

---

<a name="fetchDepositMethodId" id="fetchdepositmethodid"></a>

## fetchDepositMethodId
fetch the deposit id for a fiat currency associated with this account

**Kind**: instance   
**Returns**: <code>object</code> - a [deposit id structure](https://docs.ccxt.com/?id=deposit-id-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | the deposit payment method id |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[coinbase](/exchanges/coinbase.md#fetchdepositmethodid)

---

<a name="fetchDepositMethodIds" id="fetchdepositmethodids"></a>

## fetchDepositMethodIds
fetch the deposit id for a fiat currency associated with this account

**Kind**: instance   
**Returns**: <code>object</code> - an array of [deposit id structures](https://docs.ccxt.com/?id=deposit-id-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[coinbase](/exchanges/coinbase.md#fetchdepositmethodids)

---

<a name="fetchDepositMethods" id="fetchdepositmethods"></a>

## fetchDepositMethods
fetch deposit methods for a currency associated with this account

**Kind**: instance   
**Returns**: <code>object</code> - of deposit methods


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kraken](/exchanges/kraken.md#fetchdepositmethods)

---

<a name="fetchDepositWithdrawFee" id="fetchdepositwithdrawfee"></a>

## fetchDepositWithdrawFee
fetch the withdrawal fee for a currency; indodax charges no crypto deposit fees, see https://github.com/ccxt/ccxt/issues/25800

**Kind**: instance   
**Returns**: <code>object</code> - a [fee structure](https://docs.ccxt.com/?id=fee-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[indodax](/exchanges/indodax.md#fetchdepositwithdrawfee)
[kucoin](/exchanges/kucoin.md#fetchdepositwithdrawfee)
[luno](/exchanges/luno.md#fetchdepositwithdrawfee)

---

<a name="fetchDepositWithdrawFees" id="fetchdepositwithdrawfees"></a>

## fetchDepositWithdrawFees
fetch deposit and withdraw fees

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [fee structures](https://docs.ccxt.com/?id=fee-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | not used by fetchDepositWithdrawFees () |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchdepositwithdrawfees)
[bingx](/exchanges/bingx.md#fetchdepositwithdrawfees)
[bitget](/exchanges/bitget.md#fetchdepositwithdrawfees)
[bitopro](/exchanges/bitopro.md#fetchdepositwithdrawfees)
[bitrue](/exchanges/bitrue.md#fetchdepositwithdrawfees)
[bitso](/exchanges/bitso.md#fetchdepositwithdrawfees)
[bitstamp](/exchanges/bitstamp.md#fetchdepositwithdrawfees)
[bitvavo](/exchanges/bitvavo.md#fetchdepositwithdrawfees)
[blofin](/exchanges/blofin.md#fetchdepositwithdrawfees)
[bybit](/exchanges/bybit.md#fetchdepositwithdrawfees)
[cryptocom](/exchanges/cryptocom.md#fetchdepositwithdrawfees)
[deribit](/exchanges/deribit.md#fetchdepositwithdrawfees)
[digifinex](/exchanges/digifinex.md#fetchdepositwithdrawfees)
[gate](/exchanges/gate.md#fetchdepositwithdrawfees)
[hitbtc](/exchanges/hitbtc.md#fetchdepositwithdrawfees)
[hollaex](/exchanges/hollaex.md#fetchdepositwithdrawfees)
[htx](/exchanges/htx.md#fetchdepositwithdrawfees)
[kucoin](/exchanges/kucoin.md#fetchdepositwithdrawfees)
[lbank](/exchanges/lbank.md#fetchdepositwithdrawfees)
[mexc](/exchanges/mexc.md#fetchdepositwithdrawfees)
[okx](/exchanges/okx.md#fetchdepositwithdrawfees)
[poloniex](/exchanges/poloniex.md#fetchdepositwithdrawfees)
[whitebit](/exchanges/whitebit.md#fetchdepositwithdrawfees)

---

<a name="fetchDeposits" id="fetchdeposits"></a>

## fetchDeposits
fetch all deposits made to an account

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch deposits for |
| limit | <code>int</code> | No | the maximum number of deposit structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchdeposits)
[backpack](/exchanges/backpack.md#fetchdeposits)
[bigone](/exchanges/bigone.md#fetchdeposits)
[binance](/exchanges/binance.md#fetchdeposits)
[bingx](/exchanges/bingx.md#fetchdeposits)
[bitbns](/exchanges/bitbns.md#fetchdeposits)
[bitflyer](/exchanges/bitflyer.md#fetchdeposits)
[bitget](/exchanges/bitget.md#fetchdeposits)
[bithumb](/exchanges/bithumb.md#fetchdeposits)
[bitopro](/exchanges/bitopro.md#fetchdeposits)
[bitrue](/exchanges/bitrue.md#fetchdeposits)
[bitso](/exchanges/bitso.md#fetchdeposits)
[bittrade](/exchanges/bittrade.md#fetchdeposits)
[bitvavo](/exchanges/bitvavo.md#fetchdeposits)
[blockchaincom](/exchanges/blockchaincom.md#fetchdeposits)
[blofin](/exchanges/blofin.md#fetchdeposits)
[btcmarkets](/exchanges/btcmarkets.md#fetchdeposits)
[btse](/exchanges/btse.md#fetchdeposits)
[bybit](/exchanges/bybit.md#fetchdeposits)
[coinbase](/exchanges/coinbase.md#fetchdeposits)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchdeposits)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchdeposits)
[coincheck](/exchanges/coincheck.md#fetchdeposits)
[coinsph](/exchanges/coinsph.md#fetchdeposits)
[cryptocom](/exchanges/cryptocom.md#fetchdeposits)
[deepcoin](/exchanges/deepcoin.md#fetchdeposits)
[deribit](/exchanges/deribit.md#fetchdeposits)
[derive](/exchanges/derive.md#fetchdeposits)
[digifinex](/exchanges/digifinex.md#fetchdeposits)
[dydx](/exchanges/dydx.md#fetchdeposits)
[extended](/exchanges/extended.md#fetchdeposits)
[foxbit](/exchanges/foxbit.md#fetchdeposits)
[gate](/exchanges/gate.md#fetchdeposits)
[grvt](/exchanges/grvt.md#fetchdeposits)
[hashkey](/exchanges/hashkey.md#fetchdeposits)
[hibachi](/exchanges/hibachi.md#fetchdeposits)
[hitbtc](/exchanges/hitbtc.md#fetchdeposits)
[hollaex](/exchanges/hollaex.md#fetchdeposits)
[htx](/exchanges/htx.md#fetchdeposits)
[hyperliquid](/exchanges/hyperliquid.md#fetchdeposits)
[kraken](/exchanges/kraken.md#fetchdeposits)
[kucoin](/exchanges/kucoin.md#fetchdeposits)
[lbank](/exchanges/lbank.md#fetchdeposits)
[lighter](/exchanges/lighter.md#fetchdeposits)
[mexc](/exchanges/mexc.md#fetchdeposits)
[modetrade](/exchanges/modetrade.md#fetchdeposits)
[nado](/exchanges/nado.md#fetchdeposits)
[ndax](/exchanges/ndax.md#fetchdeposits)
[okx](/exchanges/okx.md#fetchdeposits)
[pacifica](/exchanges/pacifica.md#fetchdeposits)
[paradex](/exchanges/paradex.md#fetchdeposits)
[phemex](/exchanges/phemex.md#fetchdeposits)
[poloniex](/exchanges/poloniex.md#fetchdeposits)
[polymarket](/exchanges/polymarket.md#fetchdeposits)
[tokocrypto](/exchanges/tokocrypto.md#fetchdeposits)
[toobit](/exchanges/toobit.md#fetchdeposits)
[upbit](/exchanges/upbit.md#fetchdeposits)
[whitebit](/exchanges/whitebit.md#fetchdeposits)
[woo](/exchanges/woo.md#fetchdeposits)
[woofipro](/exchanges/woofipro.md#fetchdeposits)
[xt](/exchanges/xt.md#fetchdeposits)

---

<a name="fetchDepositsWithdrawals" id="fetchdepositswithdrawals"></a>

## fetchDepositsWithdrawals
fetch history of deposits and withdrawals

**Kind**: instance   
**Returns**: <code>object</code> - a list of [transaction structure](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code for the currency of the deposit/withdrawals, default is undefined |
| since | <code>int</code> | No | timestamp in ms of the earliest deposit/withdrawal, default is undefined |
| limit | <code>int</code> | No | max number of deposit/withdrawals to return, default is undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchdepositswithdrawals)
[bitfinex](/exchanges/bitfinex.md#fetchdepositswithdrawals)
[bitstamp](/exchanges/bitstamp.md#fetchdepositswithdrawals)
[bitteam](/exchanges/bitteam.md#fetchdepositswithdrawals)
[btcmarkets](/exchanges/btcmarkets.md#fetchdepositswithdrawals)
[btse](/exchanges/btse.md#fetchdepositswithdrawals)
[bullish](/exchanges/bullish.md#fetchdepositswithdrawals)
[cex](/exchanges/cex.md#fetchdepositswithdrawals)
[coinbase](/exchanges/coinbase.md#fetchdepositswithdrawals)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchdepositswithdrawals)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchdepositswithdrawals)
[coinmate](/exchanges/coinmate.md#fetchdepositswithdrawals)
[dydx](/exchanges/dydx.md#fetchdepositswithdrawals)
[gemini](/exchanges/gemini.md#fetchdepositswithdrawals)
[hibachi](/exchanges/hibachi.md#fetchdepositswithdrawals)
[hitbtc](/exchanges/hitbtc.md#fetchdepositswithdrawals)
[indodax](/exchanges/indodax.md#fetchdepositswithdrawals)
[modetrade](/exchanges/modetrade.md#fetchdepositswithdrawals)
[poloniex](/exchanges/poloniex.md#fetchdepositswithdrawals)
[whitebit](/exchanges/whitebit.md#fetchdepositswithdrawals)
[woo](/exchanges/woo.md#fetchdepositswithdrawals)
[woofipro](/exchanges/woofipro.md#fetchdepositswithdrawals)

---

<a name="fetchDepositsWs" id="fetchdepositsws"></a>

## fetchDepositsWs
fetch all deposits made to an account

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch deposits for |
| limit | <code>int</code> | No | the maximum number of deposits structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#fetchdepositsws)

---

<a name="fetchFundingHistory" id="fetchfundinghistory"></a>

## fetchFundingHistory
fetches information on multiple orders made by the user *classic accounts only*

**Kind**: instance   
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=funding-history-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve, default 100 |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>object</code> | No | end time, ms |
| params.side | <code>boolean</code> | No | BUY or SELL |
| params.page | <code>boolean</code> | No | Page numbers start from 0 |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchfundinghistory)
[aster](/exchanges/aster.md#fetchfundinghistory)
[backpack](/exchanges/backpack.md#fetchfundinghistory)
[binance](/exchanges/binance.md#fetchfundinghistory)
[bingx](/exchanges/bingx.md#fetchfundinghistory)
[bitget](/exchanges/bitget.md#fetchfundinghistory)
[bybit](/exchanges/bybit.md#fetchfundinghistory)
[derive](/exchanges/derive.md#fetchfundinghistory)
[digifinex](/exchanges/digifinex.md#fetchfundinghistory)
[extended](/exchanges/extended.md#fetchfundinghistory)
[gate](/exchanges/gate.md#fetchfundinghistory)
[grvt](/exchanges/grvt.md#fetchfundinghistory)
[htx](/exchanges/htx.md#fetchfundinghistory)
[hyperliquid](/exchanges/hyperliquid.md#fetchfundinghistory)
[krakenfutures](/exchanges/krakenfutures.md#fetchfundinghistory)
[kucoin](/exchanges/kucoin.md#fetchfundinghistory)
[mexc](/exchanges/mexc.md#fetchfundinghistory)
[modetrade](/exchanges/modetrade.md#fetchfundinghistory)
[nado](/exchanges/nado.md#fetchfundinghistory)
[okx](/exchanges/okx.md#fetchfundinghistory)
[pacifica](/exchanges/pacifica.md#fetchfundinghistory)
[paradex](/exchanges/paradex.md#fetchfundinghistory)
[phemex](/exchanges/phemex.md#fetchfundinghistory)
[polymarket](/exchanges/polymarket.md#fetchfundinghistory)
[weex](/exchanges/weex.md#fetchfundinghistory)
[whitebit](/exchanges/whitebit.md#fetchfundinghistory)
[woo](/exchanges/woo.md#fetchfundinghistory)
[woofipro](/exchanges/woofipro.md#fetchfundinghistory)
[xt](/exchanges/xt.md#fetchfundinghistory)

---

<a name="fetchFundingInterval" id="fetchfundinginterval"></a>

## fetchFundingInterval
fetch the current funding rate interval

**Kind**: instance   
**Returns**: <code>object</code> - a [funding rate structure](https://docs.ccxt.com/?id=funding-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.uta | <code>boolean</code> | No | set to true for the unified trading account (uta), defaults to false |

**Supported exchanges:**
[bitget](/exchanges/bitget.md#fetchfundinginterval)
[digifinex](/exchanges/digifinex.md#fetchfundinginterval)
[kucoin](/exchanges/kucoin.md#fetchfundinginterval)
[mexc](/exchanges/mexc.md#fetchfundinginterval)
[modetrade](/exchanges/modetrade.md#fetchfundinginterval)
[okx](/exchanges/okx.md#fetchfundinginterval)
[woo](/exchanges/woo.md#fetchfundinginterval)
[woofipro](/exchanges/woofipro.md#fetchfundinginterval)
[xt](/exchanges/xt.md#fetchfundinginterval)

---

<a name="fetchFundingIntervals" id="fetchfundingintervals"></a>

## fetchFundingIntervals
fetch the funding rate interval for multiple markets

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [funding rate structures](https://docs.ccxt.com/?id=funding-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchfundingintervals)
[binance](/exchanges/binance.md#fetchfundingintervals)
[bitget](/exchanges/bitget.md#fetchfundingintervals)

---

<a name="fetchFundingLimits" id="fetchfundinglimits"></a>

## fetchFundingLimits
fetch the deposit and withdrawal limits for a currency

**Kind**: instance   
**Returns**: <code>object</code> - a [funding limits structure](https://docs.ccxt.com/?id=funding-limits-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | unified currency codes |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[whitebit](/exchanges/whitebit.md#fetchfundinglimits)

---

<a name="fetchFundingRate" id="fetchfundingrate"></a>

## fetchFundingRate
fetches the current funding rate for a market

**Kind**: instance   
**Returns**: <code>object</code> - a [funding rate structure](https://docs.ccxt.com/?id=funding-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the funding rate for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchfundingrate)
[aster](/exchanges/aster.md#fetchfundingrate)
[backpack](/exchanges/backpack.md#fetchfundingrate)
[binance](/exchanges/binance.md#fetchfundingrate)
[bingx](/exchanges/bingx.md#fetchfundingrate)
[bitflyer](/exchanges/bitflyer.md#fetchfundingrate)
[bitget](/exchanges/bitget.md#fetchfundingrate)
[bitstamp](/exchanges/bitstamp.md#fetchfundingrate)
[blofin](/exchanges/blofin.md#fetchfundingrate)
[btse](/exchanges/btse.md#fetchfundingrate)
[cryptocom](/exchanges/cryptocom.md#fetchfundingrate)
[deepcoin](/exchanges/deepcoin.md#fetchfundingrate)
[delta](/exchanges/delta.md#fetchfundingrate)
[deribit](/exchanges/deribit.md#fetchfundingrate)
[derive](/exchanges/derive.md#fetchfundingrate)
[digifinex](/exchanges/digifinex.md#fetchfundingrate)
[gate](/exchanges/gate.md#fetchfundingrate)
[hashkey](/exchanges/hashkey.md#fetchfundingrate)
[hibachi](/exchanges/hibachi.md#fetchfundingrate)
[hitbtc](/exchanges/hitbtc.md#fetchfundingrate)
[htx](/exchanges/htx.md#fetchfundingrate)
[hyperliquid](/exchanges/hyperliquid.md#fetchfundingrate)
[kalshi](/exchanges/kalshi.md#fetchfundingrate)
[kucoin](/exchanges/kucoin.md#fetchfundingrate)
[lbank](/exchanges/lbank.md#fetchfundingrate)
[mexc](/exchanges/mexc.md#fetchfundingrate)
[modetrade](/exchanges/modetrade.md#fetchfundingrate)
[nado](/exchanges/nado.md#fetchfundingrate)
[okx](/exchanges/okx.md#fetchfundingrate)
[paradex](/exchanges/paradex.md#fetchfundingrate)
[phemex](/exchanges/phemex.md#fetchfundingrate)
[poloniex](/exchanges/poloniex.md#fetchfundingrate)
[polymarket](/exchanges/polymarket.md#fetchfundingrate)
[whitebit](/exchanges/whitebit.md#fetchfundingrate)
[woo](/exchanges/woo.md#fetchfundingrate)
[woofipro](/exchanges/woofipro.md#fetchfundingrate)
[xt](/exchanges/xt.md#fetchfundingrate)

---

<a name="fetchFundingRateHistory" id="fetchfundingratehistory"></a>

## fetchFundingRateHistory
fetches historical funding rate prices

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [funding rate structures](https://docs.ccxt.com/?id=funding-rate-history-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the funding rate history for |
| since | <code>int</code> | No | timestamp in ms of the earliest funding rate to fetch |
| limit | <code>int</code> | No | the maximum amount of [funding rate structures](https://docs.ccxt.com/?id=funding-rate-history-structure) to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | exclusive upper timestamp in ms |
| params.page | <code>int</code> | No | zero-based page number for a single server page |
| params.paginate | <code>boolean</code> | No | whether to explicitly enable pagination and apply paginationCalls, default false |
| params.paginationCalls | <code>int</code> | No | maximum pages when paginate is true, default 10 |
| params.maxEntriesPerRequest | <code>int</code> | No | page size for multiple requests, default 100 |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchfundingratehistory)
[aster](/exchanges/aster.md#fetchfundingratehistory)
[backpack](/exchanges/backpack.md#fetchfundingratehistory)
[binance](/exchanges/binance.md#fetchfundingratehistory)
[bingx](/exchanges/bingx.md#fetchfundingratehistory)
[bitfinex](/exchanges/bitfinex.md#fetchfundingratehistory)
[bitget](/exchanges/bitget.md#fetchfundingratehistory)
[bitstamp](/exchanges/bitstamp.md#fetchfundingratehistory)
[blofin](/exchanges/blofin.md#fetchfundingratehistory)
[btse](/exchanges/btse.md#fetchfundingratehistory)
[bullish](/exchanges/bullish.md#fetchfundingratehistory)
[bybit](/exchanges/bybit.md#fetchfundingratehistory)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchfundingratehistory)
[cryptocom](/exchanges/cryptocom.md#fetchfundingratehistory)
[deepcoin](/exchanges/deepcoin.md#fetchfundingratehistory)
[deribit](/exchanges/deribit.md#fetchfundingratehistory)
[derive](/exchanges/derive.md#fetchfundingratehistory)
[digifinex](/exchanges/digifinex.md#fetchfundingratehistory)
[dydx](/exchanges/dydx.md#fetchfundingratehistory)
[extended](/exchanges/extended.md#fetchfundingratehistory)
[gate](/exchanges/gate.md#fetchfundingratehistory)
[grvt](/exchanges/grvt.md#fetchfundingratehistory)
[hashkey](/exchanges/hashkey.md#fetchfundingratehistory)
[hibachi](/exchanges/hibachi.md#fetchfundingratehistory)
[hitbtc](/exchanges/hitbtc.md#fetchfundingratehistory)
[htx](/exchanges/htx.md#fetchfundingratehistory)
[hyperliquid](/exchanges/hyperliquid.md#fetchfundingratehistory)
[kalshi](/exchanges/kalshi.md#fetchfundingratehistory)
[krakenfutures](/exchanges/krakenfutures.md#fetchfundingratehistory)
[kucoin](/exchanges/kucoin.md#fetchfundingratehistory)
[mexc](/exchanges/mexc.md#fetchfundingratehistory)
[modetrade](/exchanges/modetrade.md#fetchfundingratehistory)
[okx](/exchanges/okx.md#fetchfundingratehistory)
[pacifica](/exchanges/pacifica.md#fetchfundingratehistory)
[paradex](/exchanges/paradex.md#fetchfundingratehistory)
[phemex](/exchanges/phemex.md#fetchfundingratehistory)
[poloniex](/exchanges/poloniex.md#fetchfundingratehistory)
[polymarket](/exchanges/polymarket.md#fetchfundingratehistory)
[toobit](/exchanges/toobit.md#fetchfundingratehistory)
[weex](/exchanges/weex.md#fetchfundingratehistory)
[whitebit](/exchanges/whitebit.md#fetchfundingratehistory)
[woo](/exchanges/woo.md#fetchfundingratehistory)
[woofipro](/exchanges/woofipro.md#fetchfundingratehistory)
[xt](/exchanges/xt.md#fetchfundingratehistory)

---

<a name="fetchFundingRates" id="fetchfundingrates"></a>

## fetchFundingRates
fetches the current funding rates for multiple markets

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a dictionary of [funding rate structures](https://docs.ccxt.com/?id=funding-rate-structure), indexed by market symbol


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified symbols of the markets to fetch the funding rates for, all markets are returned when not assigned |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchfundingrates)
[aster](/exchanges/aster.md#fetchfundingrates)
[binance](/exchanges/binance.md#fetchfundingrates)
[bingx](/exchanges/bingx.md#fetchfundingrates)
[bitfinex](/exchanges/bitfinex.md#fetchfundingrates)
[bitget](/exchanges/bitget.md#fetchfundingrates)
[btse](/exchanges/btse.md#fetchfundingrates)
[bybit](/exchanges/bybit.md#fetchfundingrates)
[deepcoin](/exchanges/deepcoin.md#fetchfundingrates)
[delta](/exchanges/delta.md#fetchfundingrates)
[gate](/exchanges/gate.md#fetchfundingrates)
[hashkey](/exchanges/hashkey.md#fetchfundingrates)
[hitbtc](/exchanges/hitbtc.md#fetchfundingrates)
[htx](/exchanges/htx.md#fetchfundingrates)
[hyperliquid](/exchanges/hyperliquid.md#fetchfundingrates)
[krakenfutures](/exchanges/krakenfutures.md#fetchfundingrates)
[kucoin](/exchanges/kucoin.md#fetchfundingrates)
[lbank](/exchanges/lbank.md#fetchfundingrates)
[lighter](/exchanges/lighter.md#fetchfundingrates)
[mexc](/exchanges/mexc.md#fetchfundingrates)
[modetrade](/exchanges/modetrade.md#fetchfundingrates)
[nado](/exchanges/nado.md#fetchfundingrates)
[okx](/exchanges/okx.md#fetchfundingrates)
[pacifica](/exchanges/pacifica.md#fetchfundingrates)
[paradex](/exchanges/paradex.md#fetchfundingrates)
[polymarket](/exchanges/polymarket.md#fetchfundingrates)
[toobit](/exchanges/toobit.md#fetchfundingrates)
[weex](/exchanges/weex.md#fetchfundingrates)
[whitebit](/exchanges/whitebit.md#fetchfundingrates)
[woo](/exchanges/woo.md#fetchfundingrates)
[woofipro](/exchanges/woofipro.md#fetchfundingrates)

---

<a name="fetchGreeks" id="fetchgreeks"></a>

## fetchGreeks
fetches an option contracts greeks, financial metrics used to measure the factors that affect the price of an options contract

**Kind**: instance   
**Returns**: <code>object</code> - a [greeks structure](https://docs.ccxt.com/?id=greeks-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch greeks for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchgreeks)
[bybit](/exchanges/bybit.md#fetchgreeks)
[delta](/exchanges/delta.md#fetchgreeks)
[deribit](/exchanges/deribit.md#fetchgreeks)
[derive](/exchanges/derive.md#fetchgreeks)
[gate](/exchanges/gate.md#fetchgreeks)
[okx](/exchanges/okx.md#fetchgreeks)
[paradex](/exchanges/paradex.md#fetchgreeks)

---

<a name="fetchHip3Markets" id="fetchhip3markets"></a>

## fetchHip3Markets
retrieves data on all hip3 markets for hyperliquid

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of objects representing market data


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchhip3markets)

---

<a name="fetchIsolatedBorrowRate" id="fetchisolatedborrowrate"></a>

## fetchIsolatedBorrowRate
fetch the rate of interest to borrow a currency for margin trading

**Kind**: instance   
**Returns**: <code>object</code> - an [isolated borrow rate structure](https://docs.ccxt.com/?id=isolated-borrow-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint EXCHANGE SPECIFIC PARAMETERS |
| params.vipLevel | <code>object</code> | No | user's current specific margin data will be returned if viplevel is omitted |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchisolatedborrowrate)
[bitget](/exchanges/bitget.md#fetchisolatedborrowrate)

---

<a name="fetchIsolatedBorrowRates" id="fetchisolatedborrowrates"></a>

## fetchIsolatedBorrowRates
fetch the borrow interest rates of all currencies

**Kind**: instance   
**Returns**: <code>object</code> - a [borrow rate structure](https://docs.ccxt.com/?id=borrow-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.symbol | <code>object</code> | No | unified market symbol EXCHANGE SPECIFIC PARAMETERS |
| params.vipLevel | <code>object</code> | No | user's current specific margin data will be returned if viplevel is omitted |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchisolatedborrowrates)
[htx](/exchanges/htx.md#fetchisolatedborrowrates)

---

<a name="fetchL3OrderBook" id="fetchl3orderbook"></a>

## fetchL3OrderBook
fetches level 3 information on open orders with bid (buy) and ask (sell) prices, volumes and other data

**Kind**: instance   
**Returns**: <code>object</code> - an [order book structure](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| limit | <code>int</code> | No | max number of orders to return, default is undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitfinex](/exchanges/bitfinex.md#fetchl3orderbook)
[blockchaincom](/exchanges/blockchaincom.md#fetchl3orderbook)
[kraken](/exchanges/kraken.md#fetchl3orderbook)

---

<a name="fetchLastPrices" id="fetchlastprices"></a>

## fetchLastPrices
fetches the last price for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of lastprices structures


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | unified symbols of the markets to fetch the last prices |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchlastprices)
[binance](/exchanges/binance.md#fetchlastprices)
[hashkey](/exchanges/hashkey.md#fetchlastprices)
[htx](/exchanges/htx.md#fetchlastprices)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchlastprices)
[toobit](/exchanges/toobit.md#fetchlastprices)
[weex](/exchanges/weex.md#fetchlastprices)

---

<a name="fetchLedger" id="fetchledger"></a>

## fetchLedger
fetch the history of changes, actions done by the user or operations that altered the balance of the user

**Kind**: instance   
**Returns**: <code>object</code> - a [ledger structure](https://docs.ccxt.com/?id=ledger)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| since | <code>int</code> | No | timestamp in ms of the earliest ledger entry |
| limit | <code>int</code> | No | max number of ledger entries to return |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest ledger entry |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchledger)
[binance](/exchanges/binance.md#fetchledger)
[bitfinex](/exchanges/bitfinex.md#fetchledger)
[bitget](/exchanges/bitget.md#fetchledger)
[bitso](/exchanges/bitso.md#fetchledger)
[bitstamp](/exchanges/bitstamp.md#fetchledger)
[bitvavo](/exchanges/bitvavo.md#fetchledger)
[blofin](/exchanges/blofin.md#fetchledger)
[btse](/exchanges/btse.md#fetchledger)
[bybit](/exchanges/bybit.md#fetchledger)
[cex](/exchanges/cex.md#fetchledger)
[coinbase](/exchanges/coinbase.md#fetchledger)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchledger)
[cryptocom](/exchanges/cryptocom.md#fetchledger)
[deepcoin](/exchanges/deepcoin.md#fetchledger)
[delta](/exchanges/delta.md#fetchledger)
[digifinex](/exchanges/digifinex.md#fetchledger)
[dydx](/exchanges/dydx.md#fetchledger)
[extended](/exchanges/extended.md#fetchledger)
[foxbit](/exchanges/foxbit.md#fetchledger)
[gate](/exchanges/gate.md#fetchledger)
[hashkey](/exchanges/hashkey.md#fetchledger)
[hibachi](/exchanges/hibachi.md#fetchledger)
[htx](/exchanges/htx.md#fetchledger)
[hyperliquid](/exchanges/hyperliquid.md#fetchledger)
[kraken](/exchanges/kraken.md#fetchledger)
[krakenfutures](/exchanges/krakenfutures.md#fetchledger)
[kucoin](/exchanges/kucoin.md#fetchledger)
[luno](/exchanges/luno.md#fetchledger)
[modetrade](/exchanges/modetrade.md#fetchledger)
[ndax](/exchanges/ndax.md#fetchledger)
[okx](/exchanges/okx.md#fetchledger)
[pacifica](/exchanges/pacifica.md#fetchledger)
[toobit](/exchanges/toobit.md#fetchledger)
[weex](/exchanges/weex.md#fetchledger)
[woo](/exchanges/woo.md#fetchledger)
[woofipro](/exchanges/woofipro.md#fetchledger)
[xt](/exchanges/xt.md#fetchledger)

---

<a name="fetchLedgerEntry" id="fetchledgerentry"></a>

## fetchLedgerEntry
fetch the history of changes, actions done by the user or operations that altered the balance of the user

**Kind**: instance   
**Returns**: <code>object</code> - a [ledger structure](https://docs.ccxt.com/?id=ledger-entry-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | the identification number of the ledger entry |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchledgerentry)

---

<a name="fetchLeverage" id="fetchleverage"></a>

## fetchLeverage
fetch the set leverage for a market

**Kind**: instance   
**Returns**: <code>object</code> - a [leverage structure](https://docs.ccxt.com/?id=leverage-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#fetchleverage)
[bitget](/exchanges/bitget.md#fetchleverage)
[blofin](/exchanges/blofin.md#fetchleverage)
[btse](/exchanges/btse.md#fetchleverage)
[bybit](/exchanges/bybit.md#fetchleverage)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchleverage)
[delta](/exchanges/delta.md#fetchleverage)
[extended](/exchanges/extended.md#fetchleverage)
[gate](/exchanges/gate.md#fetchleverage)
[hashkey](/exchanges/hashkey.md#fetchleverage)
[hitbtc](/exchanges/hitbtc.md#fetchleverage)
[hyperliquid](/exchanges/hyperliquid.md#fetchleverage)
[krakenfutures](/exchanges/krakenfutures.md#fetchleverage)
[kucoin](/exchanges/kucoin.md#fetchleverage)
[mexc](/exchanges/mexc.md#fetchleverage)
[modetrade](/exchanges/modetrade.md#fetchleverage)
[mudrex](/exchanges/mudrex.md#fetchleverage)
[okx](/exchanges/okx.md#fetchleverage)
[pacifica](/exchanges/pacifica.md#fetchleverage)
[paradex](/exchanges/paradex.md#fetchleverage)
[poloniex](/exchanges/poloniex.md#fetchleverage)
[polymarket](/exchanges/polymarket.md#fetchleverage)
[toobit](/exchanges/toobit.md#fetchleverage)
[weex](/exchanges/weex.md#fetchleverage)
[woo](/exchanges/woo.md#fetchleverage)
[woofipro](/exchanges/woofipro.md#fetchleverage)
[zebpay](/exchanges/zebpay.md#fetchleverage)

---

<a name="fetchLeverageTiers" id="fetchleveragetiers"></a>

## fetchLeverageTiers
retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [leverage tiers structures](https://docs.ccxt.com/?id=leverage-tiers-structure), indexed by market symbols


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to fetch the leverage tiers for a portfolio margin account |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchleveragetiers)
[btse](/exchanges/btse.md#fetchleveragetiers)
[bybit](/exchanges/bybit.md#fetchleveragetiers)
[digifinex](/exchanges/digifinex.md#fetchleveragetiers)
[gate](/exchanges/gate.md#fetchleveragetiers)
[hashkey](/exchanges/hashkey.md#fetchleveragetiers)
[htx](/exchanges/htx.md#fetchleveragetiers)
[hyperliquid](/exchanges/hyperliquid.md#fetchleveragetiers)
[krakenfutures](/exchanges/krakenfutures.md#fetchleveragetiers)
[kucoin](/exchanges/kucoin.md#fetchleveragetiers)
[mexc](/exchanges/mexc.md#fetchleveragetiers)
[phemex](/exchanges/phemex.md#fetchleveragetiers)
[xt](/exchanges/xt.md#fetchleveragetiers)

---

<a name="fetchLeverages" id="fetchleverages"></a>

## fetchLeverages
fetch the set leverage for all markets

**Kind**: instance   
**Returns**: <code>object</code> - a list of [leverage structures](https://docs.ccxt.com/?id=leverage-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | a list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchleverages)
[binance](/exchanges/binance.md#fetchleverages)
[blofin](/exchanges/blofin.md#fetchleverages)
[gate](/exchanges/gate.md#fetchleverages)
[grvt](/exchanges/grvt.md#fetchleverages)
[krakenfutures](/exchanges/krakenfutures.md#fetchleverages)
[weex](/exchanges/weex.md#fetchleverages)
[zebpay](/exchanges/zebpay.md#fetchleverages)

---

<a name="fetchLiquidations" id="fetchliquidations"></a>

## fetchLiquidations
retrieves the public liquidations of a trading pair

**Kind**: instance   
**Returns**: <code>object</code> - an array of [liquidation structures](https://docs.ccxt.com/?id=liquidation-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified CCXT market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | exchange specific parameters |
| params.until | <code>int</code> | No | timestamp in ms of the latest liquidation |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[bitfinex](/exchanges/bitfinex.md#fetchliquidations)
[deribit](/exchanges/deribit.md#fetchliquidations)
[gate](/exchanges/gate.md#fetchliquidations)
[htx](/exchanges/htx.md#fetchliquidations)

---

<a name="fetchLongShortRatioHistory" id="fetchlongshortratiohistory"></a>

## fetchLongShortRatioHistory
fetches the long short ratio history for a unified market symbol

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of [long short ratio structures](https://docs.ccxt.com/?id=long-short-ratio-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the long short ratio for |
| timeframe | <code>string</code> | No | the period for the ratio, default is 24 hours |
| since | <code>int</code> | No | the earliest time in ms to fetch ratios for |
| limit | <code>int</code> | No | the maximum number of long short ratio structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest ratio to fetch |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchlongshortratiohistory)
[bitget](/exchanges/bitget.md#fetchlongshortratiohistory)
[bybit](/exchanges/bybit.md#fetchlongshortratiohistory)
[okx](/exchanges/okx.md#fetchlongshortratiohistory)

---

<a name="fetchMarginAdjustmentHistory" id="fetchmarginadjustmenthistory"></a>

## fetchMarginAdjustmentHistory
fetches the history of margin added or reduced from contract isolated positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [margin structures](https://docs.ccxt.com/?id=margin-loan-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| type | <code>string</code> | No | "add" or "reduce" |
| since | <code>int</code> | No | timestamp in ms of the earliest change to fetch |
| limit | <code>int</code> | No | the maximum amount of changes to fetch |
| params | <code>object</code> | Yes | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest change to fetch |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchmarginadjustmenthistory)
[binance](/exchanges/binance.md#fetchmarginadjustmenthistory)
[okx](/exchanges/okx.md#fetchmarginadjustmenthistory)

---

<a name="fetchMarginMode" id="fetchmarginmode"></a>

## fetchMarginMode
fetches the margin mode of a specific symbol

**Kind**: instance   
**Returns**: <code>object</code> - a [margin mode structure](https://docs.ccxt.com/?id=margin-mode-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmarginmode)
[bingx](/exchanges/bingx.md#fetchmarginmode)
[bitget](/exchanges/bitget.md#fetchmarginmode)
[blofin](/exchanges/blofin.md#fetchmarginmode)
[btse](/exchanges/btse.md#fetchmarginmode)
[bybit](/exchanges/bybit.md#fetchmarginmode)
[delta](/exchanges/delta.md#fetchmarginmode)
[kucoin](/exchanges/kucoin.md#fetchmarginmode)
[pacifica](/exchanges/pacifica.md#fetchmarginmode)
[paradex](/exchanges/paradex.md#fetchmarginmode)
[polymarket](/exchanges/polymarket.md#fetchmarginmode)
[weex](/exchanges/weex.md#fetchmarginmode)
[woofipro](/exchanges/woofipro.md#fetchmarginmode)

---

<a name="fetchMarginModes" id="fetchmarginmodes"></a>

## fetchMarginModes
fetches margin mode of the user

**Kind**: instance   
**Returns**: <code>object</code> - a list of [margin mode structures](https://docs.ccxt.com/?id=margin-mode-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchmarginmodes)
[binance](/exchanges/binance.md#fetchmarginmodes)
[grvt](/exchanges/grvt.md#fetchmarginmodes)
[hitbtc](/exchanges/hitbtc.md#fetchmarginmodes)
[weex](/exchanges/weex.md#fetchmarginmodes)
[woofipro](/exchanges/woofipro.md#fetchmarginmodes)

---

<a name="fetchMarkOHLCV" id="fetchmarkohlcv"></a>

## fetchMarkOHLCV
fetches historical mark price candlestick data containing the open, high, low, and close price of a market

**Kind**: instance   
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch OHLCV data for |
| timeframe | <code>string</code> | Yes | the length of time each candle represents |
| since | <code>int</code> | No | timestamp in ms of the earliest candle to fetch |
| limit | <code>int</code> | No | the maximum amount of candles to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[mudrex](/exchanges/mudrex.md#fetchmarkohlcv)

---

<a name="fetchMarkPrice" id="fetchmarkprice"></a>

## fetchMarkPrice
fetches mark price for the market

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmarkprice)
[bingx](/exchanges/bingx.md#fetchmarkprice)
[bitget](/exchanges/bitget.md#fetchmarkprice)
[blofin](/exchanges/blofin.md#fetchmarkprice)
[kucoin](/exchanges/kucoin.md#fetchmarkprice)
[okx](/exchanges/okx.md#fetchmarkprice)
[weex](/exchanges/weex.md#fetchmarkprice)

---

<a name="fetchMarkPrices" id="fetchmarkprices"></a>

## fetchMarkPrices
fetches mark prices for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmarkprices)
[bingx](/exchanges/bingx.md#fetchmarkprices)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchmarkprices)
[kucoin](/exchanges/kucoin.md#fetchmarkprices)
[okx](/exchanges/okx.md#fetchmarkprices)
[weex](/exchanges/weex.md#fetchmarkprices)

---

<a name="fetchMarketLeverageTiers" id="fetchmarketleveragetiers"></a>

## fetchMarketLeverageTiers
retrieve information on the maximum leverage, for different trade sizes for a single market

**Kind**: instance   
**Returns**: <code>object</code> - a [leverage tiers structure](https://docs.ccxt.com/?id=leverage-tiers-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, inverse (Coin-M) markets are not supported |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#fetchmarketleveragetiers)
[bitget](/exchanges/bitget.md#fetchmarketleveragetiers)
[blofin](/exchanges/blofin.md#fetchmarketleveragetiers)
[btse](/exchanges/btse.md#fetchmarketleveragetiers)
[bybit](/exchanges/bybit.md#fetchmarketleveragetiers)
[digifinex](/exchanges/digifinex.md#fetchmarketleveragetiers)
[gate](/exchanges/gate.md#fetchmarketleveragetiers)
[kucoin](/exchanges/kucoin.md#fetchmarketleveragetiers)
[okx](/exchanges/okx.md#fetchmarketleveragetiers)
[xt](/exchanges/xt.md#fetchmarketleveragetiers)

---

<a name="fetchMarkets" id="fetchmarkets"></a>

## fetchMarkets
retrieves data on all markets for alpaca

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of objects representing market data


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchmarkets)
[apex](/exchanges/apex.md#fetchmarkets)
[aster](/exchanges/aster.md#fetchmarkets)
[backpack](/exchanges/backpack.md#fetchmarkets)
[bigone](/exchanges/bigone.md#fetchmarkets)
[binance](/exchanges/binance.md#fetchmarkets)
[bingx](/exchanges/bingx.md#fetchmarkets)
[bit2me](/exchanges/bit2me.md#fetchmarkets)
[bitbank](/exchanges/bitbank.md#fetchmarkets)
[bitbns](/exchanges/bitbns.md#fetchmarkets)
[bitfinex](/exchanges/bitfinex.md#fetchmarkets)
[bitflyer](/exchanges/bitflyer.md#fetchmarkets)
[bitget](/exchanges/bitget.md#fetchmarkets)
[bithumb](/exchanges/bithumb.md#fetchmarkets)
[bitopro](/exchanges/bitopro.md#fetchmarkets)
[bitrue](/exchanges/bitrue.md#fetchmarkets)
[bitso](/exchanges/bitso.md#fetchmarkets)
[bitstamp](/exchanges/bitstamp.md#fetchmarkets)
[bitteam](/exchanges/bitteam.md#fetchmarkets)
[bittrade](/exchanges/bittrade.md#fetchmarkets)
[bitvavo](/exchanges/bitvavo.md#fetchmarkets)
[blockchaincom](/exchanges/blockchaincom.md#fetchmarkets)
[blofin](/exchanges/blofin.md#fetchmarkets)
[btcbox](/exchanges/btcbox.md#fetchmarkets)
[btcmarkets](/exchanges/btcmarkets.md#fetchmarkets)
[btcturk](/exchanges/btcturk.md#fetchmarkets)
[btse](/exchanges/btse.md#fetchmarkets)
[bullish](/exchanges/bullish.md#fetchmarkets)
[bybit](/exchanges/bybit.md#fetchmarkets)
[cex](/exchanges/cex.md#fetchmarkets)
[coinbase](/exchanges/coinbase.md#fetchmarkets)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchmarkets)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchmarkets)
[coincheck](/exchanges/coincheck.md#fetchmarkets)
[coinmate](/exchanges/coinmate.md#fetchmarkets)
[coinone](/exchanges/coinone.md#fetchmarkets)
[coinsph](/exchanges/coinsph.md#fetchmarkets)
[cryptocom](/exchanges/cryptocom.md#fetchmarkets)
[cryptomus](/exchanges/cryptomus.md#fetchmarkets)
[deepcoin](/exchanges/deepcoin.md#fetchmarkets)
[delta](/exchanges/delta.md#fetchmarkets)
[deribit](/exchanges/deribit.md#fetchmarkets)
[derive](/exchanges/derive.md#fetchmarkets)
[digifinex](/exchanges/digifinex.md#fetchmarkets)
[dydx](/exchanges/dydx.md#fetchmarkets)
[extended](/exchanges/extended.md#fetchmarkets)
[foxbit](/exchanges/foxbit.md#fetchmarkets)
[gate](/exchanges/gate.md#fetchmarkets)
[gemini](/exchanges/gemini.md#fetchmarkets)
[grvt](/exchanges/grvt.md#fetchmarkets)
[hashkey](/exchanges/hashkey.md#fetchmarkets)
[hibachi](/exchanges/hibachi.md#fetchmarkets)
[hitbtc](/exchanges/hitbtc.md#fetchmarkets)
[hollaex](/exchanges/hollaex.md#fetchmarkets)
[htx](/exchanges/htx.md#fetchmarkets)
[hyperliquid](/exchanges/hyperliquid.md#fetchmarkets)
[independentreserve](/exchanges/independentreserve.md#fetchmarkets)
[indodax](/exchanges/indodax.md#fetchmarkets)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchmarkets)
[kalshi](/exchanges/kalshi.md#fetchmarkets)
[kraken](/exchanges/kraken.md#fetchmarkets)
[krakenfutures](/exchanges/krakenfutures.md#fetchmarkets)
[kucoin](/exchanges/kucoin.md#fetchmarkets)
[latoken](/exchanges/latoken.md#fetchmarkets)
[lbank](/exchanges/lbank.md#fetchmarkets)
[lighter](/exchanges/lighter.md#fetchmarkets)
[luno](/exchanges/luno.md#fetchmarkets)
[mercado](/exchanges/mercado.md#fetchmarkets)
[mexc](/exchanges/mexc.md#fetchmarkets)
[modetrade](/exchanges/modetrade.md#fetchmarkets)
[mudrex](/exchanges/mudrex.md#fetchmarkets)
[nado](/exchanges/nado.md#fetchmarkets)
[ndax](/exchanges/ndax.md#fetchmarkets)
[okx](/exchanges/okx.md#fetchmarkets)
[onetrading](/exchanges/onetrading.md#fetchmarkets)
[p2b](/exchanges/p2b.md#fetchmarkets)
[pacifica](/exchanges/pacifica.md#fetchmarkets)
[paradex](/exchanges/paradex.md#fetchmarkets)
[phemex](/exchanges/phemex.md#fetchmarkets)
[poloniex](/exchanges/poloniex.md#fetchmarkets)
[polymarket](/exchanges/polymarket.md#fetchmarkets)
[revolutx](/exchanges/revolutx.md#fetchmarkets)
[tokocrypto](/exchanges/tokocrypto.md#fetchmarkets)
[toobit](/exchanges/toobit.md#fetchmarkets)
[upbit](/exchanges/upbit.md#fetchmarkets)
[weex](/exchanges/weex.md#fetchmarkets)
[whitebit](/exchanges/whitebit.md#fetchmarkets)
[woo](/exchanges/woo.md#fetchmarkets)
[woofipro](/exchanges/woofipro.md#fetchmarkets)
[xt](/exchanges/xt.md#fetchmarkets)
[zaif](/exchanges/zaif.md#fetchmarkets)
[zebpay](/exchanges/zebpay.md#fetchmarkets)

---

<a name="fetchMarketsWs" id="fetchmarketsws"></a>

## fetchMarketsWs
retrieves data on all markets for bitvavo

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of objects representing market data


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#fetchmarketsws)

---

<a name="fetchMyContractTrades" id="fetchmycontracttrades"></a>

## fetchMyContractTrades
fetch all contract trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | End time in ms |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchmycontracttrades)

---

<a name="fetchMyDustTrades" id="fetchmydusttrades"></a>

## fetchMyDustTrades
fetch all dust trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | not used by fetchMyDustTrades () |
| since | <code>int</code> | No | the earliest time in ms to fetch my dust trades for |
| limit | <code>int</code> | No | the maximum number of dust trades to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code> | No | 'spot' or 'margin', default spot |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmydusttrades)

---

<a name="fetchMyLiquidations" id="fetchmyliquidations"></a>

## fetchMyLiquidations
retrieves the users liquidated positions

**Kind**: instance   
**Returns**: <code>object</code> - an array of [liquidation structures](https://docs.ccxt.com/?id=liquidation-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified CCXT market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | exchange specific parameters for the binance api endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest liquidation |
| params.paginate | <code>boolean</code> | No | *spot only* default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to fetch liquidations in a portfolio margin account |
| params.type | <code>string</code> | No | "spot" |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmyliquidations)
[bingx](/exchanges/bingx.md#fetchmyliquidations)
[bitget](/exchanges/bitget.md#fetchmyliquidations)
[bybit](/exchanges/bybit.md#fetchmyliquidations)
[deribit](/exchanges/deribit.md#fetchmyliquidations)
[gate](/exchanges/gate.md#fetchmyliquidations)
[hyperliquid](/exchanges/hyperliquid.md#fetchmyliquidations)
[paradex](/exchanges/paradex.md#fetchmyliquidations)

---

<a name="fetchMySettlementHistory" id="fetchmysettlementhistory"></a>

## fetchMySettlementHistory
fetches historical settlement records of the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [settlement history objects]


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the settlement history |
| since | <code>int</code> | No | timestamp in ms |
| limit | <code>int</code> | No | number of records |
| params | <code>object</code> | No | exchange specific params |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmysettlementhistory)
[bybit](/exchanges/bybit.md#fetchmysettlementhistory)
[derive](/exchanges/derive.md#fetchmysettlementhistory)
[gate](/exchanges/gate.md#fetchmysettlementhistory)
[hibachi](/exchanges/hibachi.md#fetchmysettlementhistory)
[okx](/exchanges/okx.md#fetchmysettlementhistory)

---

<a name="fetchMySpotTrades" id="fetchmyspottrades"></a>

## fetchMySpotTrades
fetch all spot trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch entries for |
| params.hf | <code>bool</code> | No | false, // true for hf order |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', only for margin trades |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchmyspottrades)

---

<a name="fetchMyTrades" id="fetchmytrades"></a>

## fetchMyTrades
fetch all trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trade structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch trades for |
| params.page_token | <code>string</code> | No | page_token - used for paging |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchmytrades)
[apex](/exchanges/apex.md#fetchmytrades)
[aster](/exchanges/aster.md#fetchmytrades)
[backpack](/exchanges/backpack.md#fetchmytrades)
[bigone](/exchanges/bigone.md#fetchmytrades)
[binance](/exchanges/binance.md#fetchmytrades)
[bingx](/exchanges/bingx.md#fetchmytrades)
[bit2c](/exchanges/bit2c.md#fetchmytrades)
[bit2me](/exchanges/bit2me.md#fetchmytrades)
[bitbank](/exchanges/bitbank.md#fetchmytrades)
[bitbns](/exchanges/bitbns.md#fetchmytrades)
[bitfinex](/exchanges/bitfinex.md#fetchmytrades)
[bitflyer](/exchanges/bitflyer.md#fetchmytrades)
[bitget](/exchanges/bitget.md#fetchmytrades)
[bitopro](/exchanges/bitopro.md#fetchmytrades)
[bitrue](/exchanges/bitrue.md#fetchmytrades)
[bitso](/exchanges/bitso.md#fetchmytrades)
[bitstamp](/exchanges/bitstamp.md#fetchmytrades)
[bitteam](/exchanges/bitteam.md#fetchmytrades)
[bittrade](/exchanges/bittrade.md#fetchmytrades)
[bitvavo](/exchanges/bitvavo.md#fetchmytrades)
[blockchaincom](/exchanges/blockchaincom.md#fetchmytrades)
[blofin](/exchanges/blofin.md#fetchmytrades)
[btcmarkets](/exchanges/btcmarkets.md#fetchmytrades)
[btcturk](/exchanges/btcturk.md#fetchmytrades)
[btse](/exchanges/btse.md#fetchmytrades)
[bullish](/exchanges/bullish.md#fetchmytrades)
[bybit](/exchanges/bybit.md#fetchmytrades)
[coinbase](/exchanges/coinbase.md#fetchmytrades)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchmytrades)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchmytrades)
[coincheck](/exchanges/coincheck.md#fetchmytrades)
[coinmate](/exchanges/coinmate.md#fetchmytrades)
[coinone](/exchanges/coinone.md#fetchmytrades)
[coinsph](/exchanges/coinsph.md#fetchmytrades)
[coinspot](/exchanges/coinspot.md#fetchmytrades)
[cryptocom](/exchanges/cryptocom.md#fetchmytrades)
[deepcoin](/exchanges/deepcoin.md#fetchmytrades)
[delta](/exchanges/delta.md#fetchmytrades)
[deribit](/exchanges/deribit.md#fetchmytrades)
[derive](/exchanges/derive.md#fetchmytrades)
[digifinex](/exchanges/digifinex.md#fetchmytrades)
[extended](/exchanges/extended.md#fetchmytrades)
[foxbit](/exchanges/foxbit.md#fetchmytrades)
[gate](/exchanges/gate.md#fetchmytrades)
[gemini](/exchanges/gemini.md#fetchmytrades)
[grvt](/exchanges/grvt.md#fetchmytrades)
[hashkey](/exchanges/hashkey.md#fetchmytrades)
[hibachi](/exchanges/hibachi.md#fetchmytrades)
[hitbtc](/exchanges/hitbtc.md#fetchmytrades)
[hollaex](/exchanges/hollaex.md#fetchmytrades)
[htx](/exchanges/htx.md#fetchmytrades)
[hyperliquid](/exchanges/hyperliquid.md#fetchmytrades)
[independentreserve](/exchanges/independentreserve.md#fetchmytrades)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchmytrades)
[kraken](/exchanges/kraken.md#fetchmytrades)
[krakenfutures](/exchanges/krakenfutures.md#fetchmytrades)
[kucoin](/exchanges/kucoin.md#fetchmytrades)
[latoken](/exchanges/latoken.md#fetchmytrades)
[lbank](/exchanges/lbank.md#fetchmytrades)
[lighter](/exchanges/lighter.md#fetchmytrades)
[luno](/exchanges/luno.md#fetchmytrades)
[mercado](/exchanges/mercado.md#fetchmytrades)
[mexc](/exchanges/mexc.md#fetchmytrades)
[modetrade](/exchanges/modetrade.md#fetchmytrades)
[mudrex](/exchanges/mudrex.md#fetchmytrades)
[nado](/exchanges/nado.md#fetchmytrades)
[ndax](/exchanges/ndax.md#fetchmytrades)
[okx](/exchanges/okx.md#fetchmytrades)
[onetrading](/exchanges/onetrading.md#fetchmytrades)
[p2b](/exchanges/p2b.md#fetchmytrades)
[pacifica](/exchanges/pacifica.md#fetchmytrades)
[paradex](/exchanges/paradex.md#fetchmytrades)
[phemex](/exchanges/phemex.md#fetchmytrades)
[poloniex](/exchanges/poloniex.md#fetchmytrades)
[polymarket](/exchanges/polymarket.md#fetchmytrades)
[revolutx](/exchanges/revolutx.md#fetchmytrades)
[tokocrypto](/exchanges/tokocrypto.md#fetchmytrades)
[toobit](/exchanges/toobit.md#fetchmytrades)
[weex](/exchanges/weex.md#fetchmytrades)
[whitebit](/exchanges/whitebit.md#fetchmytrades)
[woo](/exchanges/woo.md#fetchmytrades)
[woofipro](/exchanges/woofipro.md#fetchmytrades)
[xt](/exchanges/xt.md#fetchmytrades)
[zebpay](/exchanges/zebpay.md#fetchmytrades)

---

<a name="fetchMyTradesWs" id="fetchmytradesws"></a>

## fetchMyTradesWs
fetch all trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code>, <code>undefined</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code>, <code>undefined</code> | No | the maximum number of trades structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.endTime | <code>int</code> | No | the latest time in ms to fetch trades for |
| params.fromId | <code>int</code> | No | first trade Id to fetch |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchmytradesws)
[bitvavo](/exchanges/bitvavo.md#fetchmytradesws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchmytradesws)

---

<a name="fetchMyUtaTrades" id="fetchmyutatrades"></a>

## fetchMyUtaTrades
fetch all trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades structures to retrieve (default is 50, max is 200) |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch entries for |
| params.accountMode | <code>string</code> | No | 'unified' or 'classic', defaults to 'unified' |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', only for margin trades (unified accountMode support only cross margin) |
| params.side | <code>string</code> | No | 'BUY' or 'SELL' (both if not provided) |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchmyutatrades)

---

<a name="fetchOHLCV" id="fetchohlcv"></a>

## fetchOHLCV
fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance   
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch OHLCV data for |
| timeframe | <code>string</code> | Yes | the length of time each candle represents |
| since | <code>int</code> | No | timestamp in ms of the earliest candle to fetch |
| limit | <code>int</code> | No | the maximum amount of candles to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | inclusive timestamp in ms of the latest candle to fetch |
| params.page_token | <code>string</code> | No | Alpaca cursor for the first historical bars request |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.paginationCalls | <code>int</code> | No | the maximum number of requests while following next_page_token, default 10 — when the cap is reached the result is silently truncated to the pages already fetched, so raise it for long ranges, 10 requests cover roughly 30 days of 1h candles |
| params.loc | <code>string</code> | No | crypto location, default: us |
| params.method | <code>string</code> | No | method, default: marketPublicGetV1beta3CryptoLocBars |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchohlcv)
[apex](/exchanges/apex.md#fetchohlcv)
[aster](/exchanges/aster.md#fetchohlcv)
[backpack](/exchanges/backpack.md#fetchohlcv)
[bigone](/exchanges/bigone.md#fetchohlcv)
[binance](/exchanges/binance.md#fetchohlcv)
[bingx](/exchanges/bingx.md#fetchohlcv)
[bit2me](/exchanges/bit2me.md#fetchohlcv)
[bitbank](/exchanges/bitbank.md#fetchohlcv)
[bitfinex](/exchanges/bitfinex.md#fetchohlcv)
[bitget](/exchanges/bitget.md#fetchohlcv)
[bithumb](/exchanges/bithumb.md#fetchohlcv)
[bitopro](/exchanges/bitopro.md#fetchohlcv)
[bitrue](/exchanges/bitrue.md#fetchohlcv)
[bitso](/exchanges/bitso.md#fetchohlcv)
[bitstamp](/exchanges/bitstamp.md#fetchohlcv)
[bitteam](/exchanges/bitteam.md#fetchohlcv)
[bittrade](/exchanges/bittrade.md#fetchohlcv)
[bitvavo](/exchanges/bitvavo.md#fetchohlcv)
[blofin](/exchanges/blofin.md#fetchohlcv)
[btcmarkets](/exchanges/btcmarkets.md#fetchohlcv)
[btcturk](/exchanges/btcturk.md#fetchohlcv)
[btse](/exchanges/btse.md#fetchohlcv)
[bullish](/exchanges/bullish.md#fetchohlcv)
[bybit](/exchanges/bybit.md#fetchohlcv)
[cex](/exchanges/cex.md#fetchohlcv)
[coinbase](/exchanges/coinbase.md#fetchohlcv)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchohlcv)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchohlcv)
[coinsph](/exchanges/coinsph.md#fetchohlcv)
[cryptocom](/exchanges/cryptocom.md#fetchohlcv)
[deepcoin](/exchanges/deepcoin.md#fetchohlcv)
[delta](/exchanges/delta.md#fetchohlcv)
[deribit](/exchanges/deribit.md#fetchohlcv)
[derive](/exchanges/derive.md#fetchohlcv)
[digifinex](/exchanges/digifinex.md#fetchohlcv)
[dydx](/exchanges/dydx.md#fetchohlcv)
[extended](/exchanges/extended.md#fetchohlcv)
[foxbit](/exchanges/foxbit.md#fetchohlcv)
[gate](/exchanges/gate.md#fetchohlcv)
[gemini](/exchanges/gemini.md#fetchohlcv)
[grvt](/exchanges/grvt.md#fetchohlcv)
[hashkey](/exchanges/hashkey.md#fetchohlcv)
[hibachi](/exchanges/hibachi.md#fetchohlcv)
[hitbtc](/exchanges/hitbtc.md#fetchohlcv)
[hollaex](/exchanges/hollaex.md#fetchohlcv)
[htx](/exchanges/htx.md#fetchohlcv)
[hyperliquid](/exchanges/hyperliquid.md#fetchohlcv)
[indodax](/exchanges/indodax.md#fetchohlcv)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchohlcv)
[kraken](/exchanges/kraken.md#fetchohlcv)
[krakenfutures](/exchanges/krakenfutures.md#fetchohlcv)
[kucoin](/exchanges/kucoin.md#fetchohlcv)
[lbank](/exchanges/lbank.md#fetchohlcv)
[lighter](/exchanges/lighter.md#fetchohlcv)
[luno](/exchanges/luno.md#fetchohlcv)
[mercado](/exchanges/mercado.md#fetchohlcv)
[mexc](/exchanges/mexc.md#fetchohlcv)
[modetrade](/exchanges/modetrade.md#fetchohlcv)
[mudrex](/exchanges/mudrex.md#fetchohlcv)
[nado](/exchanges/nado.md#fetchohlcv)
[ndax](/exchanges/ndax.md#fetchohlcv)
[okx](/exchanges/okx.md#fetchohlcv)
[onetrading](/exchanges/onetrading.md#fetchohlcv)
[p2b](/exchanges/p2b.md#fetchohlcv)
[pacifica](/exchanges/pacifica.md#fetchohlcv)
[paradex](/exchanges/paradex.md#fetchohlcv)
[phemex](/exchanges/phemex.md#fetchohlcv)
[poloniex](/exchanges/poloniex.md#fetchohlcv)
[polymarket](/exchanges/polymarket.md#fetchohlcv)
[revolutx](/exchanges/revolutx.md#fetchohlcv)
[tokocrypto](/exchanges/tokocrypto.md#fetchohlcv)
[toobit](/exchanges/toobit.md#fetchohlcv)
[upbit](/exchanges/upbit.md#fetchohlcv)
[weex](/exchanges/weex.md#fetchohlcv)
[whitebit](/exchanges/whitebit.md#fetchohlcv)
[woo](/exchanges/woo.md#fetchohlcv)
[woofipro](/exchanges/woofipro.md#fetchohlcv)
[xt](/exchanges/xt.md#fetchohlcv)
[zebpay](/exchanges/zebpay.md#fetchohlcv)

---

<a name="fetchOHLCVWs" id="fetchohlcvws"></a>

## fetchOHLCVWs
query historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance   
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Description |
| --- | --- | --- |
| symbol | <code>string</code> | unified symbol of the market to query OHLCV data for |
| timeframe | <code>string</code> | the length of time each candle represents |
| since | <code>int</code> | timestamp in ms of the earliest candle to fetch |
| limit | <code>int</code> | the maximum amount of candles to fetch |
| params | <code>object</code> | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | timestamp in ms of the earliest candle to fetch EXCHANGE SPECIFIC PARAMETERS |
| params.timeZone | <code>string</code> | default=0 (UTC) |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchohlcvws)
[bitvavo](/exchanges/bitvavo.md#fetchohlcvws)

---

<a name="fetchOpenInterest" id="fetchopeninterest"></a>

## fetchOpenInterest
retrieves the open interest of a contract trading pair

**Kind**: instance   
**Returns**: <code>object</code> - an open interest structure[https://docs.ccxt.com/?id=open-interest-structure](https://docs.ccxt.com/?id=open-interest-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified CCXT market symbol |
| params | <code>object</code> | No | exchange specific parameters |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchopeninterest)
[backpack](/exchanges/backpack.md#fetchopeninterest)
[binance](/exchanges/binance.md#fetchopeninterest)
[bingx](/exchanges/bingx.md#fetchopeninterest)
[bitfinex](/exchanges/bitfinex.md#fetchopeninterest)
[bitget](/exchanges/bitget.md#fetchopeninterest)
[btse](/exchanges/btse.md#fetchopeninterest)
[bullish](/exchanges/bullish.md#fetchopeninterest)
[bybit](/exchanges/bybit.md#fetchopeninterest)
[delta](/exchanges/delta.md#fetchopeninterest)
[deribit](/exchanges/deribit.md#fetchopeninterest)
[derive](/exchanges/derive.md#fetchopeninterest)
[gemini](/exchanges/gemini.md#fetchopeninterest)
[hibachi](/exchanges/hibachi.md#fetchopeninterest)
[hitbtc](/exchanges/hitbtc.md#fetchopeninterest)
[htx](/exchanges/htx.md#fetchopeninterest)
[hyperliquid](/exchanges/hyperliquid.md#fetchopeninterest)
[modetrade](/exchanges/modetrade.md#fetchopeninterest)
[nado](/exchanges/nado.md#fetchopeninterest)
[okx](/exchanges/okx.md#fetchopeninterest)
[pacifica](/exchanges/pacifica.md#fetchopeninterest)
[paradex](/exchanges/paradex.md#fetchopeninterest)
[phemex](/exchanges/phemex.md#fetchopeninterest)
[poloniex](/exchanges/poloniex.md#fetchopeninterest)
[polymarket](/exchanges/polymarket.md#fetchopeninterest)
[weex](/exchanges/weex.md#fetchopeninterest)
[woofipro](/exchanges/woofipro.md#fetchopeninterest)
[xt](/exchanges/xt.md#fetchopeninterest)

---

<a name="fetchOpenInterestHistory" id="fetchopeninteresthistory"></a>

## fetchOpenInterestHistory
Retrieves the open interest history of a currency

**Kind**: instance   
**Returns**: <code>object</code> - an array of [open interest structure](https://docs.ccxt.com/?id=open-interest-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | Unified CCXT market symbol |
| timeframe | <code>string</code> | Yes | "5m","15m","30m","1h","2h","4h","6h","12h", or "1d" |
| since | <code>int</code> | No | the time(ms) of the earliest record to retrieve as a unix timestamp |
| limit | <code>int</code> | No | default 30, max 500 |
| params | <code>object</code> | No | exchange specific parameters |
| params.until | <code>int</code> | No | the time(ms) of the latest record to retrieve as a unix timestamp |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchopeninteresthistory)
[bitfinex](/exchanges/bitfinex.md#fetchopeninteresthistory)
[bybit](/exchanges/bybit.md#fetchopeninteresthistory)
[extended](/exchanges/extended.md#fetchopeninteresthistory)
[gate](/exchanges/gate.md#fetchopeninteresthistory)
[htx](/exchanges/htx.md#fetchopeninteresthistory)
[kucoin](/exchanges/kucoin.md#fetchopeninteresthistory)
[okx](/exchanges/okx.md#fetchopeninteresthistory)

---

<a name="fetchOpenInterests" id="fetchopeninterests"></a>

## fetchOpenInterests
Retrieves the open interest for a list of symbols

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [open interest structures](https://docs.ccxt.com/?id=open-interest-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | a list of unified CCXT market symbols |
| params | <code>object</code> | No | exchange specific parameters |

**Supported exchanges:**
[bitfinex](/exchanges/bitfinex.md#fetchopeninterests)
[btse](/exchanges/btse.md#fetchopeninterests)
[hitbtc](/exchanges/hitbtc.md#fetchopeninterests)
[htx](/exchanges/htx.md#fetchopeninterests)
[hyperliquid](/exchanges/hyperliquid.md#fetchopeninterests)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchopeninterests)
[kucoin](/exchanges/kucoin.md#fetchopeninterests)
[modetrade](/exchanges/modetrade.md#fetchopeninterests)
[nado](/exchanges/nado.md#fetchopeninterests)
[okx](/exchanges/okx.md#fetchopeninterests)
[pacifica](/exchanges/pacifica.md#fetchopeninterests)
[polymarket](/exchanges/polymarket.md#fetchopeninterests)
[woofipro](/exchanges/woofipro.md#fetchopeninterests)

---

<a name="fetchOpenOrder" id="fetchopenorder"></a>

## fetchOpenOrder
fetch an open order by the id

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchopenorder)
[backpack](/exchanges/backpack.md#fetchopenorder)
[binance](/exchanges/binance.md#fetchopenorder)
[bitfinex](/exchanges/bitfinex.md#fetchopenorder)
[btse](/exchanges/btse.md#fetchopenorder)
[bybit](/exchanges/bybit.md#fetchopenorder)
[cex](/exchanges/cex.md#fetchopenorder)
[deepcoin](/exchanges/deepcoin.md#fetchopenorder)
[hitbtc](/exchanges/hitbtc.md#fetchopenorder)
[hollaex](/exchanges/hollaex.md#fetchopenorder)

---

<a name="fetchOpenOrders" id="fetchopenorders"></a>

## fetchOpenOrders
fetch all unfilled currently open orders

**Kind**: instance   
**Returns**: <code>Array&lt;Order&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch orders for |
| params.direction | <code>string</code> | No | the ordering of the results, 'asc' or 'desc', defaults to 'asc' when since is set |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchopenorders)
[apex](/exchanges/apex.md#fetchopenorders)
[aster](/exchanges/aster.md#fetchopenorders)
[backpack](/exchanges/backpack.md#fetchopenorders)
[bigone](/exchanges/bigone.md#fetchopenorders)
[binance](/exchanges/binance.md#fetchopenorders)
[bingx](/exchanges/bingx.md#fetchopenorders)
[bit2c](/exchanges/bit2c.md#fetchopenorders)
[bit2me](/exchanges/bit2me.md#fetchopenorders)
[bitbank](/exchanges/bitbank.md#fetchopenorders)
[bitbns](/exchanges/bitbns.md#fetchopenorders)
[bitfinex](/exchanges/bitfinex.md#fetchopenorders)
[bitflyer](/exchanges/bitflyer.md#fetchopenorders)
[bitget](/exchanges/bitget.md#fetchopenorders)
[bithumb](/exchanges/bithumb.md#fetchopenorders)
[bitopro](/exchanges/bitopro.md#fetchopenorders)
[bitrue](/exchanges/bitrue.md#fetchopenorders)
[bitso](/exchanges/bitso.md#fetchopenorders)
[bitstamp](/exchanges/bitstamp.md#fetchopenorders)
[bitteam](/exchanges/bitteam.md#fetchopenorders)
[bittrade](/exchanges/bittrade.md#fetchopenorders)
[bitvavo](/exchanges/bitvavo.md#fetchopenorders)
[blockchaincom](/exchanges/blockchaincom.md#fetchopenorders)
[blofin](/exchanges/blofin.md#fetchopenorders)
[btcbox](/exchanges/btcbox.md#fetchopenorders)
[btcmarkets](/exchanges/btcmarkets.md#fetchopenorders)
[btcturk](/exchanges/btcturk.md#fetchopenorders)
[btse](/exchanges/btse.md#fetchopenorders)
[bullish](/exchanges/bullish.md#fetchopenorders)
[bybit](/exchanges/bybit.md#fetchopenorders)
[cex](/exchanges/cex.md#fetchopenorders)
[coinbase](/exchanges/coinbase.md#fetchopenorders)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchopenorders)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchopenorders)
[coincheck](/exchanges/coincheck.md#fetchopenorders)
[coinmate](/exchanges/coinmate.md#fetchopenorders)
[coinone](/exchanges/coinone.md#fetchopenorders)
[coinsph](/exchanges/coinsph.md#fetchopenorders)
[cryptocom](/exchanges/cryptocom.md#fetchopenorders)
[cryptomus](/exchanges/cryptomus.md#fetchopenorders)
[deepcoin](/exchanges/deepcoin.md#fetchopenorders)
[delta](/exchanges/delta.md#fetchopenorders)
[deribit](/exchanges/deribit.md#fetchopenorders)
[derive](/exchanges/derive.md#fetchopenorders)
[digifinex](/exchanges/digifinex.md#fetchopenorders)
[dydx](/exchanges/dydx.md#fetchopenorders)
[extended](/exchanges/extended.md#fetchopenorders)
[foxbit](/exchanges/foxbit.md#fetchopenorders)
[gate](/exchanges/gate.md#fetchopenorders)
[gemini](/exchanges/gemini.md#fetchopenorders)
[grvt](/exchanges/grvt.md#fetchopenorders)
[hashkey](/exchanges/hashkey.md#fetchopenorders)
[hibachi](/exchanges/hibachi.md#fetchopenorders)
[hitbtc](/exchanges/hitbtc.md#fetchopenorders)
[hollaex](/exchanges/hollaex.md#fetchopenorders)
[htx](/exchanges/htx.md#fetchopenorders)
[hyperliquid](/exchanges/hyperliquid.md#fetchopenorders)
[independentreserve](/exchanges/independentreserve.md#fetchopenorders)
[indodax](/exchanges/indodax.md#fetchopenorders)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchopenorders)
[kraken](/exchanges/kraken.md#fetchopenorders)
[krakenfutures](/exchanges/krakenfutures.md#fetchopenorders)
[kucoin](/exchanges/kucoin.md#fetchopenorders)
[latoken](/exchanges/latoken.md#fetchopenorders)
[lbank](/exchanges/lbank.md#fetchopenorders)
[lighter](/exchanges/lighter.md#fetchopenorders)
[luno](/exchanges/luno.md#fetchopenorders)
[mercado](/exchanges/mercado.md#fetchopenorders)
[mexc](/exchanges/mexc.md#fetchopenorders)
[modetrade](/exchanges/modetrade.md#fetchopenorders)
[mudrex](/exchanges/mudrex.md#fetchopenorders)
[nado](/exchanges/nado.md#fetchopenorders)
[ndax](/exchanges/ndax.md#fetchopenorders)
[okx](/exchanges/okx.md#fetchopenorders)
[onetrading](/exchanges/onetrading.md#fetchopenorders)
[p2b](/exchanges/p2b.md#fetchopenorders)
[pacifica](/exchanges/pacifica.md#fetchopenorders)
[paradex](/exchanges/paradex.md#fetchopenorders)
[phemex](/exchanges/phemex.md#fetchopenorders)
[poloniex](/exchanges/poloniex.md#fetchopenorders)
[polymarket](/exchanges/polymarket.md#fetchopenorders)
[revolutx](/exchanges/revolutx.md#fetchopenorders)
[tokocrypto](/exchanges/tokocrypto.md#fetchopenorders)
[toobit](/exchanges/toobit.md#fetchopenorders)
[upbit](/exchanges/upbit.md#fetchopenorders)
[weex](/exchanges/weex.md#fetchopenorders)
[whitebit](/exchanges/whitebit.md#fetchopenorders)
[woo](/exchanges/woo.md#fetchopenorders)
[woofipro](/exchanges/woofipro.md#fetchopenorders)
[xt](/exchanges/xt.md#fetchopenorders)
[zaif](/exchanges/zaif.md#fetchopenorders)
[zebpay](/exchanges/zebpay.md#fetchopenorders)

---

<a name="fetchOpenOrdersWs" id="fetchopenordersws"></a>

## fetchOpenOrdersWs
fetch all unfilled currently open orders

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code>, <code>undefined</code> | No | the earliest time in ms to fetch open orders for |
| limit | <code>int</code>, <code>undefined</code> | No | the maximum number of open orders structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchopenordersws)
[bitvavo](/exchanges/bitvavo.md#fetchopenordersws)
[cex](/exchanges/cex.md#fetchopenordersws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchopenordersws)

---

<a name="fetchOption" id="fetchoption"></a>

## fetchOption
fetches option data that is commonly found in an option chain

**Kind**: instance   
**Returns**: <code>object</code> - an [option chain structure](https://docs.ccxt.com/?id=option-chain-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchoption)
[bybit](/exchanges/bybit.md#fetchoption)
[delta](/exchanges/delta.md#fetchoption)
[deribit](/exchanges/deribit.md#fetchoption)
[derive](/exchanges/derive.md#fetchoption)
[gate](/exchanges/gate.md#fetchoption)
[okx](/exchanges/okx.md#fetchoption)
[paradex](/exchanges/paradex.md#fetchoption)

---

<a name="fetchOptionChain" id="fetchoptionchain"></a>

## fetchOptionChain
fetches data for an underlying asset that is commonly found in an option chain

**Kind**: instance   
**Returns**: <code>object</code> - a list of [option chain structures](https://docs.ccxt.com/?id=option-chain-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | base currency to fetch an option chain for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#fetchoptionchain)
[deribit](/exchanges/deribit.md#fetchoptionchain)
[gate](/exchanges/gate.md#fetchoptionchain)
[okx](/exchanges/okx.md#fetchoptionchain)
[paradex](/exchanges/paradex.md#fetchoptionchain)

---

<a name="fetchOptionPositions" id="fetchoptionpositions"></a>

## fetchOptionPositions
fetch data on open options positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structures](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchoptionpositions)

---

<a name="fetchOrder" id="fetchorder"></a>

## fetchOrder
fetches information on an order made by the user

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | the order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchorder)
[apex](/exchanges/apex.md#fetchorder)
[aster](/exchanges/aster.md#fetchorder)
[backpack](/exchanges/backpack.md#fetchorder)
[bigone](/exchanges/bigone.md#fetchorder)
[binance](/exchanges/binance.md#fetchorder)
[bingx](/exchanges/bingx.md#fetchorder)
[bit2c](/exchanges/bit2c.md#fetchorder)
[bit2me](/exchanges/bit2me.md#fetchorder)
[bitbank](/exchanges/bitbank.md#fetchorder)
[bitbns](/exchanges/bitbns.md#fetchorder)
[bitfinex](/exchanges/bitfinex.md#fetchorder)
[bitflyer](/exchanges/bitflyer.md#fetchorder)
[bitget](/exchanges/bitget.md#fetchorder)
[bithumb](/exchanges/bithumb.md#fetchorder)
[bitopro](/exchanges/bitopro.md#fetchorder)
[bitrue](/exchanges/bitrue.md#fetchorder)
[bitso](/exchanges/bitso.md#fetchorder)
[bitstamp](/exchanges/bitstamp.md#fetchorder)
[bitteam](/exchanges/bitteam.md#fetchorder)
[bittrade](/exchanges/bittrade.md#fetchorder)
[bitvavo](/exchanges/bitvavo.md#fetchorder)
[blockchaincom](/exchanges/blockchaincom.md#fetchorder)
[blofin](/exchanges/blofin.md#fetchorder)
[btcbox](/exchanges/btcbox.md#fetchorder)
[btcmarkets](/exchanges/btcmarkets.md#fetchorder)
[bullish](/exchanges/bullish.md#fetchorder)
[bybit](/exchanges/bybit.md#fetchorder)
[coinbase](/exchanges/coinbase.md#fetchorder)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchorder)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchorder)
[coinmate](/exchanges/coinmate.md#fetchorder)
[coinone](/exchanges/coinone.md#fetchorder)
[coinsph](/exchanges/coinsph.md#fetchorder)
[cryptocom](/exchanges/cryptocom.md#fetchorder)
[delta](/exchanges/delta.md#fetchorder)
[deribit](/exchanges/deribit.md#fetchorder)
[derive](/exchanges/derive.md#fetchorder)
[digifinex](/exchanges/digifinex.md#fetchorder)
[dydx](/exchanges/dydx.md#fetchorder)
[extended](/exchanges/extended.md#fetchorder)
[foxbit](/exchanges/foxbit.md#fetchorder)
[gate](/exchanges/gate.md#fetchorder)
[gemini](/exchanges/gemini.md#fetchorder)
[grvt](/exchanges/grvt.md#fetchorder)
[hashkey](/exchanges/hashkey.md#fetchorder)
[hibachi](/exchanges/hibachi.md#fetchorder)
[hitbtc](/exchanges/hitbtc.md#fetchorder)
[hollaex](/exchanges/hollaex.md#fetchorder)
[htx](/exchanges/htx.md#fetchorder)
[hyperliquid](/exchanges/hyperliquid.md#fetchorder)
[independentreserve](/exchanges/independentreserve.md#fetchorder)
[indodax](/exchanges/indodax.md#fetchorder)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchorder)
[kalshi](/exchanges/kalshi.md#fetchorder)
[kraken](/exchanges/kraken.md#fetchorder)
[krakenfutures](/exchanges/krakenfutures.md#fetchorder)
[kucoin](/exchanges/kucoin.md#fetchorder)
[latoken](/exchanges/latoken.md#fetchorder)
[lbank](/exchanges/lbank.md#fetchorder)
[luno](/exchanges/luno.md#fetchorder)
[mercado](/exchanges/mercado.md#fetchorder)
[mexc](/exchanges/mexc.md#fetchorder)
[modetrade](/exchanges/modetrade.md#fetchorder)
[mudrex](/exchanges/mudrex.md#fetchorder)
[nado](/exchanges/nado.md#fetchorder)
[ndax](/exchanges/ndax.md#fetchorder)
[okx](/exchanges/okx.md#fetchorder)
[onetrading](/exchanges/onetrading.md#fetchorder)
[pacifica](/exchanges/pacifica.md#fetchorder)
[paradex](/exchanges/paradex.md#fetchorder)
[phemex](/exchanges/phemex.md#fetchorder)
[poloniex](/exchanges/poloniex.md#fetchorder)
[polymarket](/exchanges/polymarket.md#fetchorder)
[revolutx](/exchanges/revolutx.md#fetchorder)
[tokocrypto](/exchanges/tokocrypto.md#fetchorder)
[toobit](/exchanges/toobit.md#fetchorder)
[upbit](/exchanges/upbit.md#fetchorder)
[weex](/exchanges/weex.md#fetchorder)
[whitebit](/exchanges/whitebit.md#fetchorder)
[woo](/exchanges/woo.md#fetchorder)
[woofipro](/exchanges/woofipro.md#fetchorder)
[xt](/exchanges/xt.md#fetchorder)
[zebpay](/exchanges/zebpay.md#fetchorder)

---

<a name="fetchOrderBook" id="fetchorderbook"></a>

## fetchOrderBook
fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data

**Kind**: instance   
**Returns**: <code>object</code> - an [order book structure](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the order book for |
| limit | <code>int</code> | No | the maximum amount of order book entries to return |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.loc | <code>string</code> | No | crypto location, default: us |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchorderbook)
[apex](/exchanges/apex.md#fetchorderbook)
[aster](/exchanges/aster.md#fetchorderbook)
[backpack](/exchanges/backpack.md#fetchorderbook)
[bigone](/exchanges/bigone.md#fetchorderbook)
[binance](/exchanges/binance.md#fetchorderbook)
[bingx](/exchanges/bingx.md#fetchorderbook)
[bit2c](/exchanges/bit2c.md#fetchorderbook)
[bit2me](/exchanges/bit2me.md#fetchorderbook)
[bitbank](/exchanges/bitbank.md#fetchorderbook)
[bitbns](/exchanges/bitbns.md#fetchorderbook)
[bitfinex](/exchanges/bitfinex.md#fetchorderbook)
[bitflyer](/exchanges/bitflyer.md#fetchorderbook)
[bitget](/exchanges/bitget.md#fetchorderbook)
[bithumb](/exchanges/bithumb.md#fetchorderbook)
[bitopro](/exchanges/bitopro.md#fetchorderbook)
[bitrue](/exchanges/bitrue.md#fetchorderbook)
[bitso](/exchanges/bitso.md#fetchorderbook)
[bitstamp](/exchanges/bitstamp.md#fetchorderbook)
[bitteam](/exchanges/bitteam.md#fetchorderbook)
[bittrade](/exchanges/bittrade.md#fetchorderbook)
[bitvavo](/exchanges/bitvavo.md#fetchorderbook)
[blockchaincom](/exchanges/blockchaincom.md#fetchorderbook)
[blofin](/exchanges/blofin.md#fetchorderbook)
[btcbox](/exchanges/btcbox.md#fetchorderbook)
[btcmarkets](/exchanges/btcmarkets.md#fetchorderbook)
[btcturk](/exchanges/btcturk.md#fetchorderbook)
[btse](/exchanges/btse.md#fetchorderbook)
[bullish](/exchanges/bullish.md#fetchorderbook)
[bybit](/exchanges/bybit.md#fetchorderbook)
[cex](/exchanges/cex.md#fetchorderbook)
[coinbase](/exchanges/coinbase.md#fetchorderbook)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchorderbook)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchorderbook)
[coincheck](/exchanges/coincheck.md#fetchorderbook)
[coinmate](/exchanges/coinmate.md#fetchorderbook)
[coinone](/exchanges/coinone.md#fetchorderbook)
[coinsph](/exchanges/coinsph.md#fetchorderbook)
[coinspot](/exchanges/coinspot.md#fetchorderbook)
[cryptocom](/exchanges/cryptocom.md#fetchorderbook)
[cryptomus](/exchanges/cryptomus.md#fetchorderbook)
[deepcoin](/exchanges/deepcoin.md#fetchorderbook)
[delta](/exchanges/delta.md#fetchorderbook)
[deribit](/exchanges/deribit.md#fetchorderbook)
[digifinex](/exchanges/digifinex.md#fetchorderbook)
[dydx](/exchanges/dydx.md#fetchorderbook)
[extended](/exchanges/extended.md#fetchorderbook)
[foxbit](/exchanges/foxbit.md#fetchorderbook)
[gate](/exchanges/gate.md#fetchorderbook)
[gemini](/exchanges/gemini.md#fetchorderbook)
[grvt](/exchanges/grvt.md#fetchorderbook)
[hashkey](/exchanges/hashkey.md#fetchorderbook)
[hibachi](/exchanges/hibachi.md#fetchorderbook)
[hitbtc](/exchanges/hitbtc.md#fetchorderbook)
[hollaex](/exchanges/hollaex.md#fetchorderbook)
[htx](/exchanges/htx.md#fetchorderbook)
[hyperliquid](/exchanges/hyperliquid.md#fetchorderbook)
[independentreserve](/exchanges/independentreserve.md#fetchorderbook)
[indodax](/exchanges/indodax.md#fetchorderbook)
[kalshi](/exchanges/kalshi.md#fetchorderbook)
[kraken](/exchanges/kraken.md#fetchorderbook)
[krakenfutures](/exchanges/krakenfutures.md#fetchorderbook)
[kucoin](/exchanges/kucoin.md#fetchorderbook)
[latoken](/exchanges/latoken.md#fetchorderbook)
[lbank](/exchanges/lbank.md#fetchorderbook)
[lighter](/exchanges/lighter.md#fetchorderbook)
[luno](/exchanges/luno.md#fetchorderbook)
[mercado](/exchanges/mercado.md#fetchorderbook)
[mexc](/exchanges/mexc.md#fetchorderbook)
[modetrade](/exchanges/modetrade.md#fetchorderbook)
[nado](/exchanges/nado.md#fetchorderbook)
[ndax](/exchanges/ndax.md#fetchorderbook)
[okx](/exchanges/okx.md#fetchorderbook)
[onetrading](/exchanges/onetrading.md#fetchorderbook)
[p2b](/exchanges/p2b.md#fetchorderbook)
[pacifica](/exchanges/pacifica.md#fetchorderbook)
[paradex](/exchanges/paradex.md#fetchorderbook)
[paymium](/exchanges/paymium.md#fetchorderbook)
[phemex](/exchanges/phemex.md#fetchorderbook)
[poloniex](/exchanges/poloniex.md#fetchorderbook)
[polymarket](/exchanges/polymarket.md#fetchorderbook)
[revolutx](/exchanges/revolutx.md#fetchorderbook)
[tokocrypto](/exchanges/tokocrypto.md#fetchorderbook)
[toobit](/exchanges/toobit.md#fetchorderbook)
[upbit](/exchanges/upbit.md#fetchorderbook)
[weex](/exchanges/weex.md#fetchorderbook)
[whitebit](/exchanges/whitebit.md#fetchorderbook)
[woo](/exchanges/woo.md#fetchorderbook)
[woofipro](/exchanges/woofipro.md#fetchorderbook)
[xt](/exchanges/xt.md#fetchorderbook)
[zaif](/exchanges/zaif.md#fetchorderbook)
[zebpay](/exchanges/zebpay.md#fetchorderbook)

---

<a name="fetchOrderBookWs" id="fetchorderbookws"></a>

## fetchOrderBookWs
fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data

**Kind**: instance   
**Returns**: <code>object</code> - A dictionary of [order book structures](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the order book for |
| limit | <code>int</code> | No | the maximum amount of order book entries to return |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchorderbookws)

---

<a name="fetchOrderBooks" id="fetchorderbooks"></a>

## fetchOrderBooks
fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [order book structures](https://docs.ccxt.com/?id=order-book-structure) indexed by market symbol


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols, all symbols fetched if undefined, default is undefined |
| limit | <code>int</code> | No | max number of entries per orderbook to return, default is undefined |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hitbtc](/exchanges/hitbtc.md#fetchorderbooks)
[hollaex](/exchanges/hollaex.md#fetchorderbooks)
[upbit](/exchanges/upbit.md#fetchorderbooks)

---

<a name="fetchOrderClassic" id="fetchorderclassic"></a>

## fetchOrderClassic
fetches information on an order made by the user *classic accounts only*

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | the order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#fetchorderclassic)

---

<a name="fetchOrderTrades" id="fetchordertrades"></a>

## fetchOrderTrades
fetch all the trades made from a single order

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchordertrades)
[binance](/exchanges/binance.md#fetchordertrades)
[bit2me](/exchanges/bit2me.md#fetchordertrades)
[bitfinex](/exchanges/bitfinex.md#fetchordertrades)
[bitso](/exchanges/bitso.md#fetchordertrades)
[bittrade](/exchanges/bittrade.md#fetchordertrades)
[btse](/exchanges/btse.md#fetchordertrades)
[bullish](/exchanges/bullish.md#fetchordertrades)
[bybit](/exchanges/bybit.md#fetchordertrades)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchordertrades)
[coinsph](/exchanges/coinsph.md#fetchordertrades)
[deepcoin](/exchanges/deepcoin.md#fetchordertrades)
[deribit](/exchanges/deribit.md#fetchordertrades)
[derive](/exchanges/derive.md#fetchordertrades)
[gate](/exchanges/gate.md#fetchordertrades)
[hitbtc](/exchanges/hitbtc.md#fetchordertrades)
[htx](/exchanges/htx.md#fetchordertrades)
[kraken](/exchanges/kraken.md#fetchordertrades)
[kucoin](/exchanges/kucoin.md#fetchordertrades)
[mexc](/exchanges/mexc.md#fetchordertrades)
[modetrade](/exchanges/modetrade.md#fetchordertrades)
[ndax](/exchanges/ndax.md#fetchordertrades)
[okx](/exchanges/okx.md#fetchordertrades)
[onetrading](/exchanges/onetrading.md#fetchordertrades)
[p2b](/exchanges/p2b.md#fetchordertrades)
[poloniex](/exchanges/poloniex.md#fetchordertrades)
[weex](/exchanges/weex.md#fetchordertrades)
[whitebit](/exchanges/whitebit.md#fetchordertrades)
[woo](/exchanges/woo.md#fetchordertrades)
[woofipro](/exchanges/woofipro.md#fetchordertrades)
[zebpay](/exchanges/zebpay.md#fetchordertrades)

---

<a name="fetchOrderWs" id="fetchorderws"></a>

## fetchOrderWs
fetches information on an order made by the user

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | No | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchorderws)
[bitvavo](/exchanges/bitvavo.md#fetchorderws)
[cex](/exchanges/cex.md#fetchorderws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchorderws)

---

<a name="fetchOrders" id="fetchorders"></a>

## fetchOrders
fetches information on multiple orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;Order&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch orders for |
| params.direction | <code>string</code> | No | the ordering of the results, 'asc' or 'desc', defaults to 'asc' when since is set |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchorders)
[apex](/exchanges/apex.md#fetchorders)
[aster](/exchanges/aster.md#fetchorders)
[backpack](/exchanges/backpack.md#fetchorders)
[bigone](/exchanges/bigone.md#fetchorders)
[binance](/exchanges/binance.md#fetchorders)
[bingx](/exchanges/bingx.md#fetchorders)
[bit2me](/exchanges/bit2me.md#fetchorders)
[bitflyer](/exchanges/bitflyer.md#fetchorders)
[bithumb](/exchanges/bithumb.md#fetchorders)
[bitopro](/exchanges/bitopro.md#fetchorders)
[bitteam](/exchanges/bitteam.md#fetchorders)
[bittrade](/exchanges/bittrade.md#fetchorders)
[bitvavo](/exchanges/bitvavo.md#fetchorders)
[blockchaincom](/exchanges/blockchaincom.md#fetchorders)
[btcbox](/exchanges/btcbox.md#fetchorders)
[btcmarkets](/exchanges/btcmarkets.md#fetchorders)
[btcturk](/exchanges/btcturk.md#fetchorders)
[bullish](/exchanges/bullish.md#fetchorders)
[cex](/exchanges/cex.md#fetchorders)
[coinbase](/exchanges/coinbase.md#fetchorders)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchorders)
[coinmate](/exchanges/coinmate.md#fetchorders)
[cryptocom](/exchanges/cryptocom.md#fetchorders)
[cryptomus](/exchanges/cryptomus.md#fetchorders)
[digifinex](/exchanges/digifinex.md#fetchorders)
[dydx](/exchanges/dydx.md#fetchorders)
[extended](/exchanges/extended.md#fetchorders)
[foxbit](/exchanges/foxbit.md#fetchorders)
[gemini](/exchanges/gemini.md#fetchorders)
[grvt](/exchanges/grvt.md#fetchorders)
[hollaex](/exchanges/hollaex.md#fetchorders)
[htx](/exchanges/htx.md#fetchorders)
[hyperliquid](/exchanges/hyperliquid.md#fetchorders)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchorders)
[krakenfutures](/exchanges/krakenfutures.md#fetchorders)
[latoken](/exchanges/latoken.md#fetchorders)
[lbank](/exchanges/lbank.md#fetchorders)
[luno](/exchanges/luno.md#fetchorders)
[mercado](/exchanges/mercado.md#fetchorders)
[mexc](/exchanges/mexc.md#fetchorders)
[modetrade](/exchanges/modetrade.md#fetchorders)
[mudrex](/exchanges/mudrex.md#fetchorders)
[nado](/exchanges/nado.md#fetchorders)
[ndax](/exchanges/ndax.md#fetchorders)
[pacifica](/exchanges/pacifica.md#fetchorders)
[paradex](/exchanges/paradex.md#fetchorders)
[phemex](/exchanges/phemex.md#fetchorders)
[polymarket](/exchanges/polymarket.md#fetchorders)
[revolutx](/exchanges/revolutx.md#fetchorders)
[tokocrypto](/exchanges/tokocrypto.md#fetchorders)
[toobit](/exchanges/toobit.md#fetchorders)
[weex](/exchanges/weex.md#fetchorders)
[whitebit](/exchanges/whitebit.md#fetchorders)
[woo](/exchanges/woo.md#fetchorders)
[woofipro](/exchanges/woofipro.md#fetchorders)
[xt](/exchanges/xt.md#fetchorders)

---

<a name="fetchOrdersByIds" id="fetchordersbyids"></a>

## fetchOrdersByIds
fetch orders by the list of order id

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| ids | <code>Array&lt;string&gt;</code> | No | list of order id |
| symbol | <code>string</code> | No | unified ccxt market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kraken](/exchanges/kraken.md#fetchordersbyids)

---

<a name="fetchOrdersByStatus" id="fetchordersbystatus"></a>

## fetchOrdersByStatus
fetches a list of orders placed on the exchange

**Kind**: instance   
**Returns**: An [array of order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| status | <code>string</code> | Yes | 'active' or 'closed', only 'active' is valid for stop orders |
| symbol | <code>string</code> | Yes | unified symbol for the market to retrieve orders from |
| since | <code>int</code> | No | timestamp in ms of the earliest order to retrieve |
| limit | <code>int</code> | No | The maximum number of orders to retrieve |
| params | <code>object</code> | No | exchange specific parameters |
| params.uta | <code>boolean</code> | No | true for fetch orders with uta endpoint (default is false) Check fetchSpotOrdersByStatus(), fetchContractOrdersByStatus() and fetchUtaOrdersByStatus() for more details on the extra parameters that can be used in params |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchordersbystatus)

---

<a name="fetchOrdersClassic" id="fetchordersclassic"></a>

## fetchOrdersClassic
fetches information on multiple orders made by the user *classic accounts only*

**Kind**: instance   
**Returns**: <code>Array&lt;Order&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>boolean</code> | No | true if trigger order |
| params.stop | <code>boolean</code> | No | alias for trigger |
| params.type | <code>string</code> | No | market type, ['swap', 'option', 'spot'] |
| params.subType | <code>string</code> | No | market subType, ['linear', 'inverse'] |
| params.orderFilter | <code>string</code> | No | 'Order' or 'StopOrder' or 'tpslOrder' |
| params.until | <code>int</code> | No | the latest time in ms to fetch entries for |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#fetchordersclassic)

---

<a name="fetchOrdersWs" id="fetchordersws"></a>

## fetchOrdersWs
fetches information on multiple orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code>, <code>undefined</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code>, <code>undefined</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.orderId | <code>int</code> | No | order id to begin at |
| params.startTime | <code>int</code> | No | earliest time in ms to retrieve orders for |
| params.endTime | <code>int</code> | No | latest time in ms to retrieve orders for |
| params.limit | <code>int</code> | No | the maximum number of order structures to retrieve |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchordersws)
[bitvavo](/exchanges/bitvavo.md#fetchordersws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchordersws)

---

<a name="fetchPortfolioDetails" id="fetchportfoliodetails"></a>

## fetchPortfolioDetails
Fetch details for a specific portfolio by UUID

**Kind**: instance   
**Returns**: <code>Array&lt;any&gt;</code> - An account structure <https://docs.ccxt.com/?id=account-structure>


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| portfolioUuid | <code>string</code> | Yes | The unique identifier of the portfolio to fetch |
| params | <code>Dict</code> | No | Extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[coinbase](/exchanges/coinbase.md#fetchportfoliodetails)

---

<a name="fetchPortfolios" id="fetchportfolios"></a>

## fetchPortfolios
fetch all the portfolios

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [account structures](https://docs.ccxt.com/?id=account-structure) indexed by the account type


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[coinbase](/exchanges/coinbase.md#fetchportfolios)

---

<a name="fetchPosition" id="fetchposition"></a>

## fetchPosition
fetch data on an open position

**Kind**: instance   
**Returns**: <code>object</code> - a [position structure](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market the position is held in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchposition)
[bingx](/exchanges/bingx.md#fetchposition)
[bitget](/exchanges/bitget.md#fetchposition)
[blofin](/exchanges/blofin.md#fetchposition)
[bybit](/exchanges/bybit.md#fetchposition)
[coinbase](/exchanges/coinbase.md#fetchposition)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchposition)
[cryptocom](/exchanges/cryptocom.md#fetchposition)
[delta](/exchanges/delta.md#fetchposition)
[deribit](/exchanges/deribit.md#fetchposition)
[digifinex](/exchanges/digifinex.md#fetchposition)
[dydx](/exchanges/dydx.md#fetchposition)
[extended](/exchanges/extended.md#fetchposition)
[gate](/exchanges/gate.md#fetchposition)
[hitbtc](/exchanges/hitbtc.md#fetchposition)
[htx](/exchanges/htx.md#fetchposition)
[hyperliquid](/exchanges/hyperliquid.md#fetchposition)
[kucoin](/exchanges/kucoin.md#fetchposition)
[lighter](/exchanges/lighter.md#fetchposition)
[mexc](/exchanges/mexc.md#fetchposition)
[modetrade](/exchanges/modetrade.md#fetchposition)
[okx](/exchanges/okx.md#fetchposition)
[pacifica](/exchanges/pacifica.md#fetchposition)
[paradex](/exchanges/paradex.md#fetchposition)
[polymarket](/exchanges/polymarket.md#fetchposition)
[weex](/exchanges/weex.md#fetchposition)
[whitebit](/exchanges/whitebit.md#fetchposition)
[woo](/exchanges/woo.md#fetchposition)
[woofipro](/exchanges/woofipro.md#fetchposition)
[xt](/exchanges/xt.md#fetchposition)

---

<a name="fetchPositionHistory" id="fetchpositionhistory"></a>

## fetchPositionHistory
fetches historical positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structures](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified contract symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch positions for |
| limit | <code>int</code> | No | the maximum amount of records to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch positions for |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#fetchpositionhistory)
[phemex](/exchanges/phemex.md#fetchpositionhistory)
[whitebit](/exchanges/whitebit.md#fetchpositionhistory)

---

<a name="fetchPositionMode" id="fetchpositionmode"></a>

## fetchPositionMode
fetchs the position mode, hedged or one way, hedged for aster is set identically for all linear markets or all inverse markets

**Kind**: instance   
**Returns**: <code>object</code> - an object detailing whether the market is in hedged or one-way mode


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the order book for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchpositionmode)
[binance](/exchanges/binance.md#fetchpositionmode)
[bingx](/exchanges/bingx.md#fetchpositionmode)
[blofin](/exchanges/blofin.md#fetchpositionmode)
[btse](/exchanges/btse.md#fetchpositionmode)
[kucoin](/exchanges/kucoin.md#fetchpositionmode)
[mexc](/exchanges/mexc.md#fetchpositionmode)
[okx](/exchanges/okx.md#fetchpositionmode)
[poloniex](/exchanges/poloniex.md#fetchpositionmode)
[weex](/exchanges/weex.md#fetchpositionmode)

---

<a name="fetchPositionWs" id="fetchpositionws"></a>

## fetchPositionWs
fetch data on an open position

**Kind**: instance   
**Returns**: <code>object</code> - a [position structure](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market the position is held in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchpositionws)

---

<a name="fetchPositions" id="fetchpositions"></a>

## fetchPositions
fetch all open positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structure](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#fetchpositions)
[aster](/exchanges/aster.md#fetchpositions)
[backpack](/exchanges/backpack.md#fetchpositions)
[binance](/exchanges/binance.md#fetchpositions)
[bingx](/exchanges/bingx.md#fetchpositions)
[bitfinex](/exchanges/bitfinex.md#fetchpositions)
[bitflyer](/exchanges/bitflyer.md#fetchpositions)
[bitget](/exchanges/bitget.md#fetchpositions)
[blofin](/exchanges/blofin.md#fetchpositions)
[btse](/exchanges/btse.md#fetchpositions)
[bullish](/exchanges/bullish.md#fetchpositions)
[bybit](/exchanges/bybit.md#fetchpositions)
[coinbase](/exchanges/coinbase.md#fetchpositions)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchpositions)
[cryptocom](/exchanges/cryptocom.md#fetchpositions)
[deepcoin](/exchanges/deepcoin.md#fetchpositions)
[delta](/exchanges/delta.md#fetchpositions)
[deribit](/exchanges/deribit.md#fetchpositions)
[derive](/exchanges/derive.md#fetchpositions)
[digifinex](/exchanges/digifinex.md#fetchpositions)
[dydx](/exchanges/dydx.md#fetchpositions)
[extended](/exchanges/extended.md#fetchpositions)
[gate](/exchanges/gate.md#fetchpositions)
[grvt](/exchanges/grvt.md#fetchpositions)
[hashkey](/exchanges/hashkey.md#fetchpositions)
[hibachi](/exchanges/hibachi.md#fetchpositions)
[hitbtc](/exchanges/hitbtc.md#fetchpositions)
[htx](/exchanges/htx.md#fetchpositions)
[hyperliquid](/exchanges/hyperliquid.md#fetchpositions)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchpositions)
[kalshi](/exchanges/kalshi.md#fetchpositions)
[kraken](/exchanges/kraken.md#fetchpositions)
[krakenfutures](/exchanges/krakenfutures.md#fetchpositions)
[kucoin](/exchanges/kucoin.md#fetchpositions)
[lighter](/exchanges/lighter.md#fetchpositions)
[mexc](/exchanges/mexc.md#fetchpositions)
[modetrade](/exchanges/modetrade.md#fetchpositions)
[mudrex](/exchanges/mudrex.md#fetchpositions)
[nado](/exchanges/nado.md#fetchpositions)
[okx](/exchanges/okx.md#fetchpositions)
[pacifica](/exchanges/pacifica.md#fetchpositions)
[paradex](/exchanges/paradex.md#fetchpositions)
[phemex](/exchanges/phemex.md#fetchpositions)
[poloniex](/exchanges/poloniex.md#fetchpositions)
[polymarket](/exchanges/polymarket.md#fetchpositions)
[toobit](/exchanges/toobit.md#fetchpositions)
[weex](/exchanges/weex.md#fetchpositions)
[whitebit](/exchanges/whitebit.md#fetchpositions)
[woo](/exchanges/woo.md#fetchpositions)
[woofipro](/exchanges/woofipro.md#fetchpositions)
[xt](/exchanges/xt.md#fetchpositions)
[zebpay](/exchanges/zebpay.md#fetchpositions)

---

<a name="fetchPositionsADLRank" id="fetchpositionsadlrank"></a>

## fetchPositionsADLRank
fetches the auto deleveraging rank and risk percentage for a list of symbols that have open positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of [auto de leverage structure](https://docs.ccxt.com/?id=auto-de-leverage-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.portfolioMargin | <code>boolean</code> | No | set to true for the portfolio margin account |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchpositionsadlrank)
[blofin](/exchanges/blofin.md#fetchpositionsadlrank)
[bybit](/exchanges/bybit.md#fetchpositionsadlrank)
[delta](/exchanges/delta.md#fetchpositionsadlrank)
[htx](/exchanges/htx.md#fetchpositionsadlrank)
[kucoin](/exchanges/kucoin.md#fetchpositionsadlrank)
[phemex](/exchanges/phemex.md#fetchpositionsadlrank)
[woo](/exchanges/woo.md#fetchpositionsadlrank)

---

<a name="fetchPositionsForSymbol" id="fetchpositionsforsymbol"></a>

## fetchPositionsForSymbol
fetch all open positions for specific symbol

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structure](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[btse](/exchanges/btse.md#fetchpositionsforsymbol)
[deepcoin](/exchanges/deepcoin.md#fetchpositionsforsymbol)
[hashkey](/exchanges/hashkey.md#fetchpositionsforsymbol)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchpositionsforsymbol)
[okx](/exchanges/okx.md#fetchpositionsforsymbol)
[weex](/exchanges/weex.md#fetchpositionsforsymbol)

---

<a name="fetchPositionsHistory" id="fetchpositionshistory"></a>

## fetchPositionsHistory
fetches historical positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structures](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified contract symbols |
| since | <code>int</code> | No | timestamp in ms of the earliest position to fetch, default=3 months ago, max range for params["until"] - since is 3 months |
| limit | <code>int</code> | No | the maximum amount of records to fetch, default=20, max=100 |
| params | <code>object</code> | Yes | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | timestamp in ms of the latest position to fetch, max range for params["until"] - since is 3 months |
| params.productType | <code>string</code> | No | USDT-FUTURES (default), COIN-FUTURES, USDC-FUTURES, SUSDT-FUTURES, SCOIN-FUTURES, or SUSDC-FUTURES |
| params.uta | <code>boolean</code> | No | set to true for the unified trading account (uta), defaults to false |

**Supported exchanges:**
[bitget](/exchanges/bitget.md#fetchpositionshistory)
[blofin](/exchanges/blofin.md#fetchpositionshistory)
[bybit](/exchanges/bybit.md#fetchpositionshistory)
[extended](/exchanges/extended.md#fetchpositionshistory)
[gate](/exchanges/gate.md#fetchpositionshistory)
[krakenfutures](/exchanges/krakenfutures.md#fetchpositionshistory)
[kucoin](/exchanges/kucoin.md#fetchpositionshistory)
[mexc](/exchanges/mexc.md#fetchpositionshistory)
[mudrex](/exchanges/mudrex.md#fetchpositionshistory)
[okx](/exchanges/okx.md#fetchpositionshistory)
[xt](/exchanges/xt.md#fetchpositionshistory)

---

<a name="fetchPositionsRisk" id="fetchpositionsrisk"></a>

## fetchPositionsRisk
fetch positions risk

**Kind**: instance   
**Returns**: <code>object</code> - data on the positions risk


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchpositionsrisk)

---

<a name="fetchPositionsWs" id="fetchpositionsws"></a>

## fetchPositionsWs
fetch all open positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structure](https://docs.ccxt.com/?id=position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.returnRateLimits | <code>boolean</code> | No | set to true to return rate limit informations, defaults to false. |
| params.method | <code>string</code>, <code>undefined</code> | No | method to use. Can be account.position or v2/account.position |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchpositionsws)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchpositionsws)

---

<a name="fetchSettlementHistory" id="fetchsettlementhistory"></a>

## fetchSettlementHistory
fetches historical settlement records

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [settlement history objects](https://docs.ccxt.com/?id=settlement-history-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the settlement history |
| since | <code>int</code> | No | timestamp in ms |
| limit | <code>int</code> | No | number of records, default 100, max 100 |
| params | <code>object</code> | No | exchange specific params |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchsettlementhistory)
[bybit](/exchanges/bybit.md#fetchsettlementhistory)
[cryptocom](/exchanges/cryptocom.md#fetchsettlementhistory)
[delta](/exchanges/delta.md#fetchsettlementhistory)
[derive](/exchanges/derive.md#fetchsettlementhistory)
[gate](/exchanges/gate.md#fetchsettlementhistory)
[htx](/exchanges/htx.md#fetchsettlementhistory)
[okx](/exchanges/okx.md#fetchsettlementhistory)

---

<a name="fetchSpotMarkets" id="fetchspotmarkets"></a>

## fetchSpotMarkets
retrieves data on all spot markets for hyperliquid

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of objects representing market data


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchspotmarkets)

---

<a name="fetchSpotOrder" id="fetchspotorder"></a>

## fetchSpotOrder
fetch a spot order

**Kind**: instance   
**Returns**: An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | Order id |
| symbol | <code>string</code> | Yes | not sent to exchange except for trigger orders with clientOid, but used internally by CCXT to filter |
| params | <code>object</code> | No | exchange specific parameters |
| params.trigger | <code>bool</code> | No | true if fetching a trigger order |
| params.hf | <code>bool</code> | No | false, // true for hf order |
| params.clientOid | <code>bool</code> | No | unique order id created by users to identify their orders |
| params.marginMode | <code>object</code> | No | 'cross' or 'isolated' |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchspotorder)

---

<a name="fetchSpotOrdersByStatus" id="fetchspotordersbystatus"></a>

## fetchSpotOrdersByStatus
fetch a list of spot orders

**Kind**: instance   
**Returns**: An [array of order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| status | <code>string</code> | Yes | *not used for stop orders* 'open' or 'closed' |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | timestamp in ms of the earliest order |
| limit | <code>int</code> | No | max number of orders to return |
| params | <code>object</code> | No | exchange specific params |
| params.until | <code>int</code> | No | end time in ms |
| params.side | <code>string</code> | No | buy or sell |
| params.type | <code>string</code> | No | limit, market, limit_stop or market_stop |
| params.tradeType | <code>string</code> | No | TRADE for spot trading, MARGIN_TRADE or MARGIN_ISOLATED_TRADE for Margin Trading |
| params.currentPage | <code>int</code> | No | *trigger orders only* current page |
| params.orderIds | <code>string</code> | No | *trigger orders only* comma separated order ID list |
| params.trigger | <code>bool</code> | No | True if fetching a trigger order |
| params.hf | <code>bool</code> | No | false, // true for hf order |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', only for margin orders |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchspotordersbystatus)

---

<a name="fetchStakingDelegations" id="fetchstakingdelegations"></a>

## fetchStakingDelegations
fetch the amounts of HYPE the user delegated to each validator

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of delegations as returned by the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.user | <code>string</code> | No | user address, will default to this.walletAddress if not provided |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchstakingdelegations)

---

<a name="fetchStakingHistory" id="fetchstakinghistory"></a>

## fetchStakingHistory
fetch the history of the staking deposits, withdrawals, delegations and undelegations of the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of staking events as returned by the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.user | <code>string</code> | No | user address, will default to this.walletAddress if not provided |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchstakinghistory)

---

<a name="fetchStakingRewards" id="fetchstakingrewards"></a>

## fetchStakingRewards
fetch the staking rewards earned by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of staking rewards as returned by the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.user | <code>string</code> | No | user address, will default to this.walletAddress if not provided |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchstakingrewards)

---

<a name="fetchStakingSummary" id="fetchstakingsummary"></a>

## fetchStakingSummary
fetch the staking balances of the user, the undelegated amount is the one priority fees are paid from

**Kind**: instance   
**Returns**: <code>object</code> - the staking summary as returned by the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.user | <code>string</code> | No | user address, will default to this.walletAddress if not provided |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchstakingsummary)

---

<a name="fetchStatus" id="fetchstatus"></a>

## fetchStatus
the latest known information on the availability of the exchange API

**Kind**: instance   
**Returns**: <code>object</code> - a [status structure](https://docs.ccxt.com/?id=exchange-status-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[backpack](/exchanges/backpack.md#fetchstatus)
[binance](/exchanges/binance.md#fetchstatus)
[bitbns](/exchanges/bitbns.md#fetchstatus)
[bitfinex](/exchanges/bitfinex.md#fetchstatus)
[bitrue](/exchanges/bitrue.md#fetchstatus)
[bybit](/exchanges/bybit.md#fetchstatus)
[coincheck](/exchanges/coincheck.md#fetchstatus)
[coinsph](/exchanges/coinsph.md#fetchstatus)
[delta](/exchanges/delta.md#fetchstatus)
[deribit](/exchanges/deribit.md#fetchstatus)
[digifinex](/exchanges/digifinex.md#fetchstatus)
[foxbit](/exchanges/foxbit.md#fetchstatus)
[hashkey](/exchanges/hashkey.md#fetchstatus)
[hollaex](/exchanges/hollaex.md#fetchstatus)
[htx](/exchanges/htx.md#fetchstatus)
[hyperliquid](/exchanges/hyperliquid.md#fetchstatus)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchstatus)
[kraken](/exchanges/kraken.md#fetchstatus)
[kucoin](/exchanges/kucoin.md#fetchstatus)
[lighter](/exchanges/lighter.md#fetchstatus)
[mexc](/exchanges/mexc.md#fetchstatus)
[modetrade](/exchanges/modetrade.md#fetchstatus)
[nado](/exchanges/nado.md#fetchstatus)
[ndax](/exchanges/ndax.md#fetchstatus)
[okx](/exchanges/okx.md#fetchstatus)
[paradex](/exchanges/paradex.md#fetchstatus)
[polymarket](/exchanges/polymarket.md#fetchstatus)
[toobit](/exchanges/toobit.md#fetchstatus)
[weex](/exchanges/weex.md#fetchstatus)
[whitebit](/exchanges/whitebit.md#fetchstatus)
[woo](/exchanges/woo.md#fetchstatus)
[woofipro](/exchanges/woofipro.md#fetchstatus)
[zebpay](/exchanges/zebpay.md#fetchstatus)

---

<a name="fetchSwapMarkets" id="fetchswapmarkets"></a>

## fetchSwapMarkets
retrieves data on all swap markets for hyperliquid

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - an array of objects representing market data


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchswapmarkets)
[pacifica](/exchanges/pacifica.md#fetchswapmarkets)

---

<a name="fetchTicker" id="fetchticker"></a>

## fetchTicker
fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.loc | <code>string</code> | No | crypto location, default: us |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchticker)
[apex](/exchanges/apex.md#fetchticker)
[aster](/exchanges/aster.md#fetchticker)
[backpack](/exchanges/backpack.md#fetchticker)
[bigone](/exchanges/bigone.md#fetchticker)
[binance](/exchanges/binance.md#fetchticker)
[bingx](/exchanges/bingx.md#fetchticker)
[bit2c](/exchanges/bit2c.md#fetchticker)
[bit2me](/exchanges/bit2me.md#fetchticker)
[bitbank](/exchanges/bitbank.md#fetchticker)
[bitfinex](/exchanges/bitfinex.md#fetchticker)
[bitflyer](/exchanges/bitflyer.md#fetchticker)
[bitget](/exchanges/bitget.md#fetchticker)
[bithumb](/exchanges/bithumb.md#fetchticker)
[bitopro](/exchanges/bitopro.md#fetchticker)
[bitrue](/exchanges/bitrue.md#fetchticker)
[bitso](/exchanges/bitso.md#fetchticker)
[bitstamp](/exchanges/bitstamp.md#fetchticker)
[bitteam](/exchanges/bitteam.md#fetchticker)
[bittrade](/exchanges/bittrade.md#fetchticker)
[bitvavo](/exchanges/bitvavo.md#fetchticker)
[blockchaincom](/exchanges/blockchaincom.md#fetchticker)
[blofin](/exchanges/blofin.md#fetchticker)
[btcbox](/exchanges/btcbox.md#fetchticker)
[btcmarkets](/exchanges/btcmarkets.md#fetchticker)
[btcturk](/exchanges/btcturk.md#fetchticker)
[btse](/exchanges/btse.md#fetchticker)
[bullish](/exchanges/bullish.md#fetchticker)
[bybit](/exchanges/bybit.md#fetchticker)
[cex](/exchanges/cex.md#fetchticker)
[coinbase](/exchanges/coinbase.md#fetchticker)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchticker)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchticker)
[coincheck](/exchanges/coincheck.md#fetchticker)
[coinmate](/exchanges/coinmate.md#fetchticker)
[coinone](/exchanges/coinone.md#fetchticker)
[coinsph](/exchanges/coinsph.md#fetchticker)
[coinspot](/exchanges/coinspot.md#fetchticker)
[cryptocom](/exchanges/cryptocom.md#fetchticker)
[cryptomus](/exchanges/cryptomus.md#fetchticker)
[delta](/exchanges/delta.md#fetchticker)
[deribit](/exchanges/deribit.md#fetchticker)
[derive](/exchanges/derive.md#fetchticker)
[digifinex](/exchanges/digifinex.md#fetchticker)
[extended](/exchanges/extended.md#fetchticker)
[foxbit](/exchanges/foxbit.md#fetchticker)
[gate](/exchanges/gate.md#fetchticker)
[gemini](/exchanges/gemini.md#fetchticker)
[grvt](/exchanges/grvt.md#fetchticker)
[hashkey](/exchanges/hashkey.md#fetchticker)
[hibachi](/exchanges/hibachi.md#fetchticker)
[hitbtc](/exchanges/hitbtc.md#fetchticker)
[hollaex](/exchanges/hollaex.md#fetchticker)
[htx](/exchanges/htx.md#fetchticker)
[independentreserve](/exchanges/independentreserve.md#fetchticker)
[indodax](/exchanges/indodax.md#fetchticker)
[kalshi](/exchanges/kalshi.md#fetchticker)
[kraken](/exchanges/kraken.md#fetchticker)
[krakenfutures](/exchanges/krakenfutures.md#fetchticker)
[kucoin](/exchanges/kucoin.md#fetchticker)
[latoken](/exchanges/latoken.md#fetchticker)
[lbank](/exchanges/lbank.md#fetchticker)
[lighter](/exchanges/lighter.md#fetchticker)
[luno](/exchanges/luno.md#fetchticker)
[mercado](/exchanges/mercado.md#fetchticker)
[mexc](/exchanges/mexc.md#fetchticker)
[modetrade](/exchanges/modetrade.md#fetchticker)
[mudrex](/exchanges/mudrex.md#fetchticker)
[nado](/exchanges/nado.md#fetchticker)
[ndax](/exchanges/ndax.md#fetchticker)
[okx](/exchanges/okx.md#fetchticker)
[onetrading](/exchanges/onetrading.md#fetchticker)
[p2b](/exchanges/p2b.md#fetchticker)
[paradex](/exchanges/paradex.md#fetchticker)
[paymium](/exchanges/paymium.md#fetchticker)
[phemex](/exchanges/phemex.md#fetchticker)
[poloniex](/exchanges/poloniex.md#fetchticker)
[polymarket](/exchanges/polymarket.md#fetchticker)
[revolutx](/exchanges/revolutx.md#fetchticker)
[tokocrypto](/exchanges/tokocrypto.md#fetchticker)
[upbit](/exchanges/upbit.md#fetchticker)
[whitebit](/exchanges/whitebit.md#fetchticker)
[woo](/exchanges/woo.md#fetchticker)
[woofipro](/exchanges/woofipro.md#fetchticker)
[xt](/exchanges/xt.md#fetchticker)
[zaif](/exchanges/zaif.md#fetchticker)
[zebpay](/exchanges/zebpay.md#fetchticker)

---

<a name="fetchTickerWs" id="fetchtickerws"></a>

## fetchTickerWs
fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.method | <code>string</code> | No | method to use can be ticker.price or ticker.book |
| params.returnRateLimits | <code>boolean</code> | No | return the rate limits for the exchange |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchtickerws)
[cex](/exchanges/cex.md#fetchtickerws)

---

<a name="fetchTickers" id="fetchtickers"></a>

## fetchTickers
fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified symbols of the markets to fetch tickers for, defaults to all markets |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.loc | <code>string</code> | No | crypto location, default: us |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchtickers)
[apex](/exchanges/apex.md#fetchtickers)
[aster](/exchanges/aster.md#fetchtickers)
[backpack](/exchanges/backpack.md#fetchtickers)
[bigone](/exchanges/bigone.md#fetchtickers)
[binance](/exchanges/binance.md#fetchtickers)
[bingx](/exchanges/bingx.md#fetchtickers)
[bit2me](/exchanges/bit2me.md#fetchtickers)
[bitbns](/exchanges/bitbns.md#fetchtickers)
[bitfinex](/exchanges/bitfinex.md#fetchtickers)
[bitget](/exchanges/bitget.md#fetchtickers)
[bithumb](/exchanges/bithumb.md#fetchtickers)
[bitopro](/exchanges/bitopro.md#fetchtickers)
[bitrue](/exchanges/bitrue.md#fetchtickers)
[bitstamp](/exchanges/bitstamp.md#fetchtickers)
[bitteam](/exchanges/bitteam.md#fetchtickers)
[bittrade](/exchanges/bittrade.md#fetchtickers)
[bitvavo](/exchanges/bitvavo.md#fetchtickers)
[blockchaincom](/exchanges/blockchaincom.md#fetchtickers)
[blofin](/exchanges/blofin.md#fetchtickers)
[btcbox](/exchanges/btcbox.md#fetchtickers)
[btcturk](/exchanges/btcturk.md#fetchtickers)
[btse](/exchanges/btse.md#fetchtickers)
[bybit](/exchanges/bybit.md#fetchtickers)
[cex](/exchanges/cex.md#fetchtickers)
[coinbase](/exchanges/coinbase.md#fetchtickers)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchtickers)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchtickers)
[coinmate](/exchanges/coinmate.md#fetchtickers)
[coinone](/exchanges/coinone.md#fetchtickers)
[coinsph](/exchanges/coinsph.md#fetchtickers)
[coinspot](/exchanges/coinspot.md#fetchtickers)
[cryptocom](/exchanges/cryptocom.md#fetchtickers)
[deepcoin](/exchanges/deepcoin.md#fetchtickers)
[delta](/exchanges/delta.md#fetchtickers)
[deribit](/exchanges/deribit.md#fetchtickers)
[digifinex](/exchanges/digifinex.md#fetchtickers)
[extended](/exchanges/extended.md#fetchtickers)
[foxbit](/exchanges/foxbit.md#fetchtickers)
[gate](/exchanges/gate.md#fetchtickers)
[gemini](/exchanges/gemini.md#fetchtickers)
[hashkey](/exchanges/hashkey.md#fetchtickers)
[hitbtc](/exchanges/hitbtc.md#fetchtickers)
[hollaex](/exchanges/hollaex.md#fetchtickers)
[htx](/exchanges/htx.md#fetchtickers)
[hyperliquid](/exchanges/hyperliquid.md#fetchtickers)
[indodax](/exchanges/indodax.md#fetchtickers)
[interactivebrokers](/exchanges/interactivebrokers.md#fetchtickers)
[kalshi](/exchanges/kalshi.md#fetchtickers)
[kraken](/exchanges/kraken.md#fetchtickers)
[krakenfutures](/exchanges/krakenfutures.md#fetchtickers)
[kucoin](/exchanges/kucoin.md#fetchtickers)
[latoken](/exchanges/latoken.md#fetchtickers)
[lbank](/exchanges/lbank.md#fetchtickers)
[lighter](/exchanges/lighter.md#fetchtickers)
[luno](/exchanges/luno.md#fetchtickers)
[mexc](/exchanges/mexc.md#fetchtickers)
[modetrade](/exchanges/modetrade.md#fetchtickers)
[mudrex](/exchanges/mudrex.md#fetchtickers)
[nado](/exchanges/nado.md#fetchtickers)
[ndax](/exchanges/ndax.md#fetchtickers)
[okx](/exchanges/okx.md#fetchtickers)
[onetrading](/exchanges/onetrading.md#fetchtickers)
[p2b](/exchanges/p2b.md#fetchtickers)
[pacifica](/exchanges/pacifica.md#fetchtickers)
[paradex](/exchanges/paradex.md#fetchtickers)
[phemex](/exchanges/phemex.md#fetchtickers)
[poloniex](/exchanges/poloniex.md#fetchtickers)
[polymarket](/exchanges/polymarket.md#fetchtickers)
[revolutx](/exchanges/revolutx.md#fetchtickers)
[tokocrypto](/exchanges/tokocrypto.md#fetchtickers)
[toobit](/exchanges/toobit.md#fetchtickers)
[upbit](/exchanges/upbit.md#fetchtickers)
[weex](/exchanges/weex.md#fetchtickers)
[whitebit](/exchanges/whitebit.md#fetchtickers)
[woo](/exchanges/woo.md#fetchtickers)
[woofipro](/exchanges/woofipro.md#fetchtickers)
[xt](/exchanges/xt.md#fetchtickers)
[zebpay](/exchanges/zebpay.md#fetchtickers)

---

<a name="fetchTime" id="fetchtime"></a>

## fetchTime
fetches the current integer timestamp in milliseconds from the exchange server

**Kind**: instance   
**Returns**: <code>int</code> - the current integer timestamp in milliseconds from the exchange server


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchtime)
[apex](/exchanges/apex.md#fetchtime)
[aster](/exchanges/aster.md#fetchtime)
[backpack](/exchanges/backpack.md#fetchtime)
[bigone](/exchanges/bigone.md#fetchtime)
[binance](/exchanges/binance.md#fetchtime)
[bingx](/exchanges/bingx.md#fetchtime)
[bitget](/exchanges/bitget.md#fetchtime)
[bitrue](/exchanges/bitrue.md#fetchtime)
[bittrade](/exchanges/bittrade.md#fetchtime)
[bitvavo](/exchanges/bitvavo.md#fetchtime)
[btcmarkets](/exchanges/btcmarkets.md#fetchtime)
[btse](/exchanges/btse.md#fetchtime)
[bullish](/exchanges/bullish.md#fetchtime)
[bybit](/exchanges/bybit.md#fetchtime)
[cex](/exchanges/cex.md#fetchtime)
[coinbase](/exchanges/coinbase.md#fetchtime)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchtime)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchtime)
[coinmate](/exchanges/coinmate.md#fetchtime)
[coinsph](/exchanges/coinsph.md#fetchtime)
[delta](/exchanges/delta.md#fetchtime)
[deribit](/exchanges/deribit.md#fetchtime)
[derive](/exchanges/derive.md#fetchtime)
[digifinex](/exchanges/digifinex.md#fetchtime)
[dydx](/exchanges/dydx.md#fetchtime)
[gate](/exchanges/gate.md#fetchtime)
[hashkey](/exchanges/hashkey.md#fetchtime)
[hibachi](/exchanges/hibachi.md#fetchtime)
[htx](/exchanges/htx.md#fetchtime)
[hyperliquid](/exchanges/hyperliquid.md#fetchtime)
[indodax](/exchanges/indodax.md#fetchtime)
[kraken](/exchanges/kraken.md#fetchtime)
[kucoin](/exchanges/kucoin.md#fetchtime)
[latoken](/exchanges/latoken.md#fetchtime)
[lbank](/exchanges/lbank.md#fetchtime)
[lighter](/exchanges/lighter.md#fetchtime)
[mexc](/exchanges/mexc.md#fetchtime)
[modetrade](/exchanges/modetrade.md#fetchtime)
[nado](/exchanges/nado.md#fetchtime)
[okx](/exchanges/okx.md#fetchtime)
[onetrading](/exchanges/onetrading.md#fetchtime)
[paradex](/exchanges/paradex.md#fetchtime)
[poloniex](/exchanges/poloniex.md#fetchtime)
[polymarket](/exchanges/polymarket.md#fetchtime)
[tokocrypto](/exchanges/tokocrypto.md#fetchtime)
[toobit](/exchanges/toobit.md#fetchtime)
[weex](/exchanges/weex.md#fetchtime)
[whitebit](/exchanges/whitebit.md#fetchtime)
[woo](/exchanges/woo.md#fetchtime)
[woofipro](/exchanges/woofipro.md#fetchtime)
[xt](/exchanges/xt.md#fetchtime)
[zebpay](/exchanges/zebpay.md#fetchtime)

---

<a name="fetchTrades" id="fetchtrades"></a>

## fetchTrades
get the list of most recent trades for a particular symbol

**Kind**: instance   
**Returns**: <code>Array&lt;Trade&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=public-trades)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch trades for |
| since | <code>int</code> | No | timestamp in ms of the earliest trade to fetch |
| limit | <code>int</code> | No | the maximum amount of trades to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.loc | <code>string</code> | No | crypto location, default: us |
| params.method | <code>string</code> | No | method, default: marketPublicGetV1beta3CryptoLocTrades |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchtrades)
[apex](/exchanges/apex.md#fetchtrades)
[aster](/exchanges/aster.md#fetchtrades)
[backpack](/exchanges/backpack.md#fetchtrades)
[bigone](/exchanges/bigone.md#fetchtrades)
[binance](/exchanges/binance.md#fetchtrades)
[bingx](/exchanges/bingx.md#fetchtrades)
[bit2c](/exchanges/bit2c.md#fetchtrades)
[bit2me](/exchanges/bit2me.md#fetchtrades)
[bitbank](/exchanges/bitbank.md#fetchtrades)
[bitbns](/exchanges/bitbns.md#fetchtrades)
[bitfinex](/exchanges/bitfinex.md#fetchtrades)
[bitflyer](/exchanges/bitflyer.md#fetchtrades)
[bitget](/exchanges/bitget.md#fetchtrades)
[bithumb](/exchanges/bithumb.md#fetchtrades)
[bitopro](/exchanges/bitopro.md#fetchtrades)
[bitrue](/exchanges/bitrue.md#fetchtrades)
[bitso](/exchanges/bitso.md#fetchtrades)
[bitstamp](/exchanges/bitstamp.md#fetchtrades)
[bitteam](/exchanges/bitteam.md#fetchtrades)
[bittrade](/exchanges/bittrade.md#fetchtrades)
[bitvavo](/exchanges/bitvavo.md#fetchtrades)
[blofin](/exchanges/blofin.md#fetchtrades)
[btcbox](/exchanges/btcbox.md#fetchtrades)
[btcmarkets](/exchanges/btcmarkets.md#fetchtrades)
[btcturk](/exchanges/btcturk.md#fetchtrades)
[btse](/exchanges/btse.md#fetchtrades)
[bullish](/exchanges/bullish.md#fetchtrades)
[bybit](/exchanges/bybit.md#fetchtrades)
[cex](/exchanges/cex.md#fetchtrades)
[coinbase](/exchanges/coinbase.md#fetchtrades)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchtrades)
[coincheck](/exchanges/coincheck.md#fetchtrades)
[coinmate](/exchanges/coinmate.md#fetchtrades)
[coinone](/exchanges/coinone.md#fetchtrades)
[coinsph](/exchanges/coinsph.md#fetchtrades)
[coinspot](/exchanges/coinspot.md#fetchtrades)
[cryptocom](/exchanges/cryptocom.md#fetchtrades)
[cryptomus](/exchanges/cryptomus.md#fetchtrades)
[deepcoin](/exchanges/deepcoin.md#fetchtrades)
[delta](/exchanges/delta.md#fetchtrades)
[deribit](/exchanges/deribit.md#fetchtrades)
[derive](/exchanges/derive.md#fetchtrades)
[digifinex](/exchanges/digifinex.md#fetchtrades)
[dydx](/exchanges/dydx.md#fetchtrades)
[extended](/exchanges/extended.md#fetchtrades)
[foxbit](/exchanges/foxbit.md#fetchtrades)
[gate](/exchanges/gate.md#fetchtrades)
[gemini](/exchanges/gemini.md#fetchtrades)
[grvt](/exchanges/grvt.md#fetchtrades)
[hashkey](/exchanges/hashkey.md#fetchtrades)
[hibachi](/exchanges/hibachi.md#fetchtrades)
[hitbtc](/exchanges/hitbtc.md#fetchtrades)
[hollaex](/exchanges/hollaex.md#fetchtrades)
[htx](/exchanges/htx.md#fetchtrades)
[hyperliquid](/exchanges/hyperliquid.md#fetchtrades)
[independentreserve](/exchanges/independentreserve.md#fetchtrades)
[indodax](/exchanges/indodax.md#fetchtrades)
[kalshi](/exchanges/kalshi.md#fetchtrades)
[kraken](/exchanges/kraken.md#fetchtrades)
[krakenfutures](/exchanges/krakenfutures.md#fetchtrades)
[kucoin](/exchanges/kucoin.md#fetchtrades)
[latoken](/exchanges/latoken.md#fetchtrades)
[lbank](/exchanges/lbank.md#fetchtrades)
[lighter](/exchanges/lighter.md#fetchtrades)
[luno](/exchanges/luno.md#fetchtrades)
[mercado](/exchanges/mercado.md#fetchtrades)
[mexc](/exchanges/mexc.md#fetchtrades)
[modetrade](/exchanges/modetrade.md#fetchtrades)
[nado](/exchanges/nado.md#fetchtrades)
[ndax](/exchanges/ndax.md#fetchtrades)
[okx](/exchanges/okx.md#fetchtrades)
[p2b](/exchanges/p2b.md#fetchtrades)
[pacifica](/exchanges/pacifica.md#fetchtrades)
[paradex](/exchanges/paradex.md#fetchtrades)
[paymium](/exchanges/paymium.md#fetchtrades)
[phemex](/exchanges/phemex.md#fetchtrades)
[poloniex](/exchanges/poloniex.md#fetchtrades)
[polymarket](/exchanges/polymarket.md#fetchtrades)
[revolutx](/exchanges/revolutx.md#fetchtrades)
[tokocrypto](/exchanges/tokocrypto.md#fetchtrades)
[toobit](/exchanges/toobit.md#fetchtrades)
[upbit](/exchanges/upbit.md#fetchtrades)
[weex](/exchanges/weex.md#fetchtrades)
[whitebit](/exchanges/whitebit.md#fetchtrades)
[woo](/exchanges/woo.md#fetchtrades)
[woofipro](/exchanges/woofipro.md#fetchtrades)
[xt](/exchanges/xt.md#fetchtrades)
[zaif](/exchanges/zaif.md#fetchtrades)
[zebpay](/exchanges/zebpay.md#fetchtrades)

---

<a name="fetchTradesWs" id="fetchtradesws"></a>

## fetchTradesWs
fetch all trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trades structures to retrieve, default=500, max=1000 |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint EXCHANGE SPECIFIC PARAMETERS |
| params.fromId | <code>int</code> | No | trade ID to begin at |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchtradesws)

---

<a name="fetchTradingFee" id="fetchtradingfee"></a>

## fetchTradingFee
fetch the trading fees for a market

**Kind**: instance   
**Returns**: <code>object</code> - a [fee structure](https://docs.ccxt.com/?id=fee-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#fetchtradingfee)
[binance](/exchanges/binance.md#fetchtradingfee)
[bingx](/exchanges/bingx.md#fetchtradingfee)
[bitflyer](/exchanges/bitflyer.md#fetchtradingfee)
[bitget](/exchanges/bitget.md#fetchtradingfee)
[bitstamp](/exchanges/bitstamp.md#fetchtradingfee)
[bitvavo](/exchanges/bitvavo.md#fetchtradingfee)
[btse](/exchanges/btse.md#fetchtradingfee)
[bybit](/exchanges/bybit.md#fetchtradingfee)
[coinmate](/exchanges/coinmate.md#fetchtradingfee)
[coinsph](/exchanges/coinsph.md#fetchtradingfee)
[cryptocom](/exchanges/cryptocom.md#fetchtradingfee)
[digifinex](/exchanges/digifinex.md#fetchtradingfee)
[extended](/exchanges/extended.md#fetchtradingfee)
[gate](/exchanges/gate.md#fetchtradingfee)
[hashkey](/exchanges/hashkey.md#fetchtradingfee)
[hitbtc](/exchanges/hitbtc.md#fetchtradingfee)
[htx](/exchanges/htx.md#fetchtradingfee)
[hyperliquid](/exchanges/hyperliquid.md#fetchtradingfee)
[kraken](/exchanges/kraken.md#fetchtradingfee)
[kucoin](/exchanges/kucoin.md#fetchtradingfee)
[latoken](/exchanges/latoken.md#fetchtradingfee)
[lbank](/exchanges/lbank.md#fetchtradingfee)
[luno](/exchanges/luno.md#fetchtradingfee)
[mexc](/exchanges/mexc.md#fetchtradingfee)
[okx](/exchanges/okx.md#fetchtradingfee)
[pacifica](/exchanges/pacifica.md#fetchtradingfee)
[paradex](/exchanges/paradex.md#fetchtradingfee)
[upbit](/exchanges/upbit.md#fetchtradingfee)
[weex](/exchanges/weex.md#fetchtradingfee)
[woo](/exchanges/woo.md#fetchtradingfee)
[xt](/exchanges/xt.md#fetchtradingfee)
[zebpay](/exchanges/zebpay.md#fetchtradingfee)

---

<a name="fetchTradingFees" id="fetchtradingfees"></a>

## fetchTradingFees
fetch the trading fees for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [fee structures](https://docs.ccxt.com/?id=fee-structure) indexed by market symbols


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.subType | <code>string</code> | No | "linear" or "inverse" |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchtradingfees)
[bit2c](/exchanges/bit2c.md#fetchtradingfees)
[bitbank](/exchanges/bitbank.md#fetchtradingfees)
[bitfinex](/exchanges/bitfinex.md#fetchtradingfees)
[bitget](/exchanges/bitget.md#fetchtradingfees)
[bitopro](/exchanges/bitopro.md#fetchtradingfees)
[bitso](/exchanges/bitso.md#fetchtradingfees)
[bitstamp](/exchanges/bitstamp.md#fetchtradingfees)
[bitvavo](/exchanges/bitvavo.md#fetchtradingfees)
[blockchaincom](/exchanges/blockchaincom.md#fetchtradingfees)
[btse](/exchanges/btse.md#fetchtradingfees)
[bybit](/exchanges/bybit.md#fetchtradingfees)
[cex](/exchanges/cex.md#fetchtradingfees)
[coinbase](/exchanges/coinbase.md#fetchtradingfees)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchtradingfees)
[coincheck](/exchanges/coincheck.md#fetchtradingfees)
[coinsph](/exchanges/coinsph.md#fetchtradingfees)
[cryptocom](/exchanges/cryptocom.md#fetchtradingfees)
[cryptomus](/exchanges/cryptomus.md#fetchtradingfees)
[deribit](/exchanges/deribit.md#fetchtradingfees)
[extended](/exchanges/extended.md#fetchtradingfees)
[foxbit](/exchanges/foxbit.md#fetchtradingfees)
[gate](/exchanges/gate.md#fetchtradingfees)
[gemini](/exchanges/gemini.md#fetchtradingfees)
[hashkey](/exchanges/hashkey.md#fetchtradingfees)
[hibachi](/exchanges/hibachi.md#fetchtradingfees)
[hitbtc](/exchanges/hitbtc.md#fetchtradingfees)
[hollaex](/exchanges/hollaex.md#fetchtradingfees)
[independentreserve](/exchanges/independentreserve.md#fetchtradingfees)
[krakenfutures](/exchanges/krakenfutures.md#fetchtradingfees)
[lbank](/exchanges/lbank.md#fetchtradingfees)
[modetrade](/exchanges/modetrade.md#fetchtradingfees)
[onetrading](/exchanges/onetrading.md#fetchtradingfees)
[pacifica](/exchanges/pacifica.md#fetchtradingfees)
[paradex](/exchanges/paradex.md#fetchtradingfees)
[poloniex](/exchanges/poloniex.md#fetchtradingfees)
[polymarket](/exchanges/polymarket.md#fetchtradingfees)
[toobit](/exchanges/toobit.md#fetchtradingfees)
[upbit](/exchanges/upbit.md#fetchtradingfees)
[whitebit](/exchanges/whitebit.md#fetchtradingfees)
[woo](/exchanges/woo.md#fetchtradingfees)
[woofipro](/exchanges/woofipro.md#fetchtradingfees)
[xt](/exchanges/xt.md#fetchtradingfees)
[zebpay](/exchanges/zebpay.md#fetchtradingfees)

---

<a name="fetchTradingFeesWs" id="fetchtradingfeesws"></a>

## fetchTradingFeesWs
fetch the trading fees for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [fee structures](https://docs.ccxt.com/?id=fee-structure) indexed by market symbols


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#fetchtradingfeesws)

---

<a name="fetchTradingLimits" id="fetchtradinglimits"></a>

## fetchTradingLimits
fetch the trading limits for a market

**Kind**: instance   
**Returns**: <code>object</code> - a [trading limits structure](https://docs.ccxt.com/?id=trading-limits-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[whitebit](/exchanges/whitebit.md#fetchtradinglimits)

---

<a name="fetchTransactionFee" id="fetchtransactionfee"></a>

## fetchTransactionFee
fetch the fee for a transaction

**Kind**: instance   
**Returns**: <code>object</code> - a [fee structure](https://docs.ccxt.com/?id=fee-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[indodax](/exchanges/indodax.md#fetchtransactionfee)
[kucoin](/exchanges/kucoin.md#fetchtransactionfee)

---

<a name="fetchTransactionFees" id="fetchtransactionfees"></a>

## fetchTransactionFees
please use fetchDepositWithdrawFees instead

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [fee structures](https://docs.ccxt.com/?id=fee-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| codes | <code>Array&lt;string&gt;</code>, <code>undefined</code> | Yes | not used by fetchTransactionFees () |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchtransactionfees)
[bitso](/exchanges/bitso.md#fetchtransactionfees)
[bitstamp](/exchanges/bitstamp.md#fetchtransactionfees)
[gate](/exchanges/gate.md#fetchtransactionfees)
[lbank](/exchanges/lbank.md#fetchtransactionfees)
[mexc](/exchanges/mexc.md#fetchtransactionfees)
[whitebit](/exchanges/whitebit.md#fetchtransactionfees)

---

<a name="fetchTransactions" id="fetchtransactions"></a>

## fetchTransactions
fetch history of deposits, withdrawals, and transfers

**Kind**: instance   
**Returns**: <code>Array&lt;Transaction&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch transactions for |
| limit | <code>int</code> | No | the maximum number of transaction structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[extended](/exchanges/extended.md#fetchtransactions)
[foxbit](/exchanges/foxbit.md#fetchtransactions)
[latoken](/exchanges/latoken.md#fetchtransactions)
[whitebit](/exchanges/whitebit.md#fetchtransactions)

---

<a name="fetchTransfer" id="fetchtransfer"></a>

## fetchTransfer
fetches a transfer

**Kind**: instance   
**Returns**: <code>object</code> - a [transfer structure](https://docs.ccxt.com/?id=transfer-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | transfer id |
| code | <code>string</code> | No | unified currency code of the currency transferred |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#fetchtransfer)
[mexc](/exchanges/mexc.md#fetchtransfer)
[okx](/exchanges/okx.md#fetchtransfer)
[poloniex](/exchanges/poloniex.md#fetchtransfer)

---

<a name="fetchTransfers" id="fetchtransfers"></a>

## fetchTransfers
fetch a history of internal transfers made on an account

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transfer structures](https://docs.ccxt.com/?id=transfer-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency transferred |
| since | <code>int</code> | No | the earliest time in ms to fetch transfers for |
| limit | <code>int</code> | No | the maximum number of transfers structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.until | <code>int</code> | No | the latest time in ms to fetch transfers for |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |
| params.internal | <code>boolean</code> | No | default false, when true will fetch pay trade history |

**Supported exchanges:**
[binance](/exchanges/binance.md#fetchtransfers)
[bingx](/exchanges/bingx.md#fetchtransfers)
[bit2me](/exchanges/bit2me.md#fetchtransfers)
[bitget](/exchanges/bitget.md#fetchtransfers)
[bitrue](/exchanges/bitrue.md#fetchtransfers)
[bitvavo](/exchanges/bitvavo.md#fetchtransfers)
[bullish](/exchanges/bullish.md#fetchtransfers)
[bybit](/exchanges/bybit.md#fetchtransfers)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchtransfers)
[deribit](/exchanges/deribit.md#fetchtransfers)
[derive](/exchanges/derive.md#fetchtransfers)
[digifinex](/exchanges/digifinex.md#fetchtransfers)
[dydx](/exchanges/dydx.md#fetchtransfers)
[extended](/exchanges/extended.md#fetchtransfers)
[grvt](/exchanges/grvt.md#fetchtransfers)
[htx](/exchanges/htx.md#fetchtransfers)
[kucoin](/exchanges/kucoin.md#fetchtransfers)
[latoken](/exchanges/latoken.md#fetchtransfers)
[lighter](/exchanges/lighter.md#fetchtransfers)
[mexc](/exchanges/mexc.md#fetchtransfers)
[okx](/exchanges/okx.md#fetchtransfers)
[paradex](/exchanges/paradex.md#fetchtransfers)
[phemex](/exchanges/phemex.md#fetchtransfers)
[poloniex](/exchanges/poloniex.md#fetchtransfers)
[weex](/exchanges/weex.md#fetchtransfers)
[woo](/exchanges/woo.md#fetchtransfers)

---

<a name="fetchUnderlyingAssets" id="fetchunderlyingassets"></a>

## fetchUnderlyingAssets
fetches the market ids of underlying assets for a specific contract market type

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [underlying assets](https://docs.ccxt.com/?id=underlying-assets-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | exchange specific params |
| params.type | <code>string</code> | No | the contract market type, 'option', 'swap' or 'future', the default is 'option' |

**Supported exchanges:**
[gate](/exchanges/gate.md#fetchunderlyingassets)
[okx](/exchanges/okx.md#fetchunderlyingassets)

---

<a name="fetchUtaBalance" id="fetchutabalance"></a>

## fetchUtaBalance
helper method for fetching balance with unified trading account (uta) endpoint

**Kind**: instance   
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code> | No | 'unified', 'spot', 'funding', 'cross', 'isolated' or 'swap' (default is 'unified') |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', margin type for fetching margin balance, only applicable if type is margin (default is cross) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchutabalance)

---

<a name="fetchUtaOrder" id="fetchutaorder"></a>

## fetchUtaOrder
fetch uta order

**Kind**: instance   
**Returns**: <code>object</code> - An [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | order id |
| symbol | <code>string</code> | Yes | unified symbol of the market the order was made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.accountMode | <code>string</code> | No | 'unified' or 'classic' (default is 'unified') |
| params.clientOrderId | <code>string</code> | No | client order id, required if id is not provided |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', required if fetching a margin order (unified accountMode supports only cross margin) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchutaorder)

---

<a name="fetchUtaOrdersByStatus" id="fetchutaordersbystatus"></a>

## fetchUtaOrdersByStatus
helper method for fetching orders by status with uta endpoint

**Kind**: instance   
**Returns**: An [array of order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| status | <code>string</code> | Yes | 'active' or 'closed', only 'active' is valid for stop orders |
| symbol | <code>string</code> | Yes | unified symbol for the market to retrieve orders from |
| since | <code>int</code> | No | timestamp in ms of the earliest order to retrieve |
| limit | <code>int</code> | No | The maximum number of orders to retrieve |
| params | <code>object</code> | No | exchange specific parameters |
| params.until | <code>int</code> | No | End time in ms |
| params.side | <code>string</code> | No | *closed orders only* 'BUY' or 'SELL' |
| params.accountMode | <code>string</code> | No | 'unified' or 'classic' (default is unified) |
| params.marginMode | <code>string</code> | No | 'cross' or 'isolated', only for margin orders (unified accountMode supports only cross margin) |
| params.paginate | <code>boolean</code> | No | default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#fetchutaordersbystatus)

---

<a name="fetchVaultDetails" id="fetchvaultdetails"></a>

## fetchVaultDetails
fetch the details of a vault, its leader, description, portfolio history, apr and followers

**Kind**: instance   
**Returns**: <code>object</code> - the vault details as returned by the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| vaultAddress | <code>string</code> | Yes | the address of the vault |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.user | <code>string</code> | No | a user address, when provided the response includes the state of that user as a follower of the vault |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#fetchvaultdetails)

---

<a name="fetchVolatilityHistory" id="fetchvolatilityhistory"></a>

## fetchVolatilityHistory
fetch the historical volatility of an option market based on an underlying asset

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [volatility history objects](https://docs.ccxt.com/?id=volatility-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.period | <code>int</code> | No | the period in days to fetch the volatility for: 7,14,21,30,60,90,180,270 |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#fetchvolatilityhistory)
[deribit](/exchanges/deribit.md#fetchvolatilityhistory)

---

<a name="fetchWithdrawal" id="fetchwithdrawal"></a>

## fetchWithdrawal
fetch data on a currency withdrawal via the withdrawal id, looks back 30 days for uta accounts and 90 days otherwise

**Kind**: instance   
**Returns**: <code>object</code> - a [transaction structure](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | withdrawal id |
| code | <code>string</code> | No | unified currency code |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.uta | <code>boolean</code> | No | set to true for the unified trading account (uta), defaults to false |

**Supported exchanges:**
[bitget](/exchanges/bitget.md#fetchwithdrawal)
[bithumb](/exchanges/bithumb.md#fetchwithdrawal)
[bitopro](/exchanges/bitopro.md#fetchwithdrawal)
[blockchaincom](/exchanges/blockchaincom.md#fetchwithdrawal)
[blofin](/exchanges/blofin.md#fetchwithdrawal)
[hollaex](/exchanges/hollaex.md#fetchwithdrawal)
[okx](/exchanges/okx.md#fetchwithdrawal)
[upbit](/exchanges/upbit.md#fetchwithdrawal)

---

<a name="fetchWithdrawalWhitelist" id="fetchwithdrawalwhitelist"></a>

## fetchWithdrawalWhitelist
fetch a list of allowed withdrawal addresses

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.generation | <code>int</code> | No | *only generation 2 is supported* if you want to use the API generation 1 or 2, default is 2 |

**Supported exchanges:**
[bithumb](/exchanges/bithumb.md#fetchwithdrawalwhitelist)

---

<a name="fetchWithdrawals" id="fetchwithdrawals"></a>

## fetchWithdrawals
fetch all withdrawals made from an account

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | No | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch withdrawals for |
| limit | <code>int</code> | No | the maximum number of withdrawal structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#fetchwithdrawals)
[backpack](/exchanges/backpack.md#fetchwithdrawals)
[bigone](/exchanges/bigone.md#fetchwithdrawals)
[binance](/exchanges/binance.md#fetchwithdrawals)
[bingx](/exchanges/bingx.md#fetchwithdrawals)
[bitbns](/exchanges/bitbns.md#fetchwithdrawals)
[bitflyer](/exchanges/bitflyer.md#fetchwithdrawals)
[bitget](/exchanges/bitget.md#fetchwithdrawals)
[bithumb](/exchanges/bithumb.md#fetchwithdrawals)
[bitopro](/exchanges/bitopro.md#fetchwithdrawals)
[bitrue](/exchanges/bitrue.md#fetchwithdrawals)
[bitstamp](/exchanges/bitstamp.md#fetchwithdrawals)
[bittrade](/exchanges/bittrade.md#fetchwithdrawals)
[bitvavo](/exchanges/bitvavo.md#fetchwithdrawals)
[blockchaincom](/exchanges/blockchaincom.md#fetchwithdrawals)
[blofin](/exchanges/blofin.md#fetchwithdrawals)
[btcmarkets](/exchanges/btcmarkets.md#fetchwithdrawals)
[btse](/exchanges/btse.md#fetchwithdrawals)
[bybit](/exchanges/bybit.md#fetchwithdrawals)
[coinbase](/exchanges/coinbase.md#fetchwithdrawals)
[coinbaseexchange](/exchanges/coinbaseexchange.md#fetchwithdrawals)
[coinbaseinternational](/exchanges/coinbaseinternational.md#fetchwithdrawals)
[coincheck](/exchanges/coincheck.md#fetchwithdrawals)
[coinsph](/exchanges/coinsph.md#fetchwithdrawals)
[cryptocom](/exchanges/cryptocom.md#fetchwithdrawals)
[deepcoin](/exchanges/deepcoin.md#fetchwithdrawals)
[deribit](/exchanges/deribit.md#fetchwithdrawals)
[derive](/exchanges/derive.md#fetchwithdrawals)
[digifinex](/exchanges/digifinex.md#fetchwithdrawals)
[dydx](/exchanges/dydx.md#fetchwithdrawals)
[extended](/exchanges/extended.md#fetchwithdrawals)
[foxbit](/exchanges/foxbit.md#fetchwithdrawals)
[gate](/exchanges/gate.md#fetchwithdrawals)
[grvt](/exchanges/grvt.md#fetchwithdrawals)
[hashkey](/exchanges/hashkey.md#fetchwithdrawals)
[hibachi](/exchanges/hibachi.md#fetchwithdrawals)
[hitbtc](/exchanges/hitbtc.md#fetchwithdrawals)
[hollaex](/exchanges/hollaex.md#fetchwithdrawals)
[htx](/exchanges/htx.md#fetchwithdrawals)
[hyperliquid](/exchanges/hyperliquid.md#fetchwithdrawals)
[kraken](/exchanges/kraken.md#fetchwithdrawals)
[kucoin](/exchanges/kucoin.md#fetchwithdrawals)
[lbank](/exchanges/lbank.md#fetchwithdrawals)
[lighter](/exchanges/lighter.md#fetchwithdrawals)
[mexc](/exchanges/mexc.md#fetchwithdrawals)
[modetrade](/exchanges/modetrade.md#fetchwithdrawals)
[nado](/exchanges/nado.md#fetchwithdrawals)
[ndax](/exchanges/ndax.md#fetchwithdrawals)
[okx](/exchanges/okx.md#fetchwithdrawals)
[pacifica](/exchanges/pacifica.md#fetchwithdrawals)
[paradex](/exchanges/paradex.md#fetchwithdrawals)
[phemex](/exchanges/phemex.md#fetchwithdrawals)
[poloniex](/exchanges/poloniex.md#fetchwithdrawals)
[polymarket](/exchanges/polymarket.md#fetchwithdrawals)
[tokocrypto](/exchanges/tokocrypto.md#fetchwithdrawals)
[toobit](/exchanges/toobit.md#fetchwithdrawals)
[upbit](/exchanges/upbit.md#fetchwithdrawals)
[whitebit](/exchanges/whitebit.md#fetchwithdrawals)
[woo](/exchanges/woo.md#fetchwithdrawals)
[woofipro](/exchanges/woofipro.md#fetchwithdrawals)
[xt](/exchanges/xt.md#fetchwithdrawals)

---

<a name="fetchWithdrawalsWs" id="fetchwithdrawalsws"></a>

## fetchWithdrawalsWs
fetch all withdrawals made from an account

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [transaction structures](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| since | <code>int</code> | No | the earliest time in ms to fetch withdrawals for |
| limit | <code>int</code> | No | the maximum number of withdrawals structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#fetchwithdrawalsws)

---

<a name="isUTAEnabled" id="isutaenabled"></a>

## isUTAEnabled
returns true or false so the user can check if unified account is enabled

**Kind**: instance   
**Returns**: <code>boolean</code> - true if unified account is enabled, false otherwise


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#isutaenabled)

---

<a name="isUnifiedEnabled" id="isunifiedenabled"></a>

## isUnifiedEnabled
returns [enableUnifiedMargin, enableUnifiedAccount] so the user can check if unified account is enabled

**Kind**: instance   
**Returns**: <code>any</code> - [enableUnifiedMargin, enableUnifiedAccount]


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#isunifiedenabled)
[hyperliquid](/exchanges/hyperliquid.md#isunifiedenabled)

---

<a name="l1ActionTypedData" id="l1actiontypeddata"></a>

## l1ActionTypedData
builds the EIP-712 typed data (eth_signTypedData_v4 format) that has to be signed for an L1 action

**Kind**: instance   
**Returns**: <code>object</code> - a JSON-serialisable dictionary with domain, types, primaryType and message


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| action | <code>object</code> | Yes | the action to sign |
| nonce | <code>int</code> | Yes | the nonce of the request |
| vaultAddress | <code>string</code> | No | the vault or subaccount address, without the 0x prefix |
| expiresAfter | <code>int</code> | No | the expiration timestamp of the action |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#l1actiontypeddata)

---

<a name="loadMigrationStatus" id="loadmigrationstatus"></a>

## loadMigrationStatus
loads the migration status for the account (hf or not)

**Kind**: instance   
**Returns**: <code>any</code> - ignore


| Param | Type | Description |
| --- | --- | --- |
| force | <code>boolean</code> | load account state for non hf |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#loadmigrationstatus)

---

<a name="loadUnifiedStatus" id="loadunifiedstatus"></a>

## loadUnifiedStatus
returns unifiedAccount so the user can check if the unified account is enabled

**Kind**: instance   
**Returns**: <code>boolean</code> - true or false if the enabled unified account is enabled or not and sets the unifiedAccount option if it is undefined


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[gate](/exchanges/gate.md#loadunifiedstatus)

---

<a name="noop" id="noop"></a>

## noop
sends an action that does nothing but marks the nonce as used, which invalidates a pending request sent with the same nonce, it can be a more effective way to cancel in-flight orders than a cancel

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| nonce | <code>int</code> | No | the nonce to mark as used, a new one is generated when omitted |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.vaultAddress | <code>string</code> | No | the vault or sub-account address to send the action for |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#noop)

---

<a name="ordersActionRequest" id="ordersactionrequest"></a>

## ordersActionRequest
build the unsigned request payload for creating a list of trade orders

**Kind**: instance   
**Returns**: <code>object</code> - an [order structure](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Description |
| --- | --- | --- |
| orders | <code>Array</code> | list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#ordersactionrequest)

---

<a name="parseEthSignature" id="parseethsignature"></a>

## parseEthSignature
converts a 65-byte hex signature returned by eth_signTypedData_v4 into { r, s, v }

**Kind**: instance   
**Returns**: <code>object</code> - the signature as { r, s, v } with v normalised to 27 or 28


| Param | Type | Description |
| --- | --- | --- |
| signature | <code>string</code> | 0x-prefixed hex string of r (32 bytes), s (32 bytes) and v (1 byte) |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#parseethsignature)

---

<a name="parseMarket" id="parsemarket"></a>

## parseMarket
parses a classic or uta instrument into a unified market

**Kind**: instance   
**Returns**: <code>object</code> - a [market structure](https://docs.ccxt.com/?id=market-structure)


| Param | Type | Description |
| --- | --- | --- |
| market | <code>object</code> | the exchange instrument |

**Supported exchanges:**
[bitget](/exchanges/bitget.md#parsemarket)

---

<a name="preLoadLighterLibrary" id="preloadlighterlibrary"></a>

## preLoadLighterLibrary
if the required credentials are available in options, it will pre-load the lighter Signer to avoid delaying sensitive calls like createOrder the first time they're executed

**Kind**: instance   
**Returns**: <code>boolean</code> - true if the signer was loaded, false otherwise


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[lighter](/exchanges/lighter.md#preloadlighterlibrary)

---

<a name="redeemGiftCode" id="redeemgiftcode"></a>

## redeemGiftCode
redeem gift code

**Kind**: instance   
**Returns**: <code>object</code> - response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| giftcardCode | <code>string</code> | Yes |  |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#redeemgiftcode)

---

<a name="reduceMargin" id="reducemargin"></a>

## reduceMargin
remove margin from a position

**Kind**: instance   
**Returns**: <code>object</code> - a [margin structure](https://docs.ccxt.com/?id=reduce-margin-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| amount | <code>float</code> | Yes | the amount of margin to remove |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#reducemargin)
[binance](/exchanges/binance.md#reducemargin)
[bingx](/exchanges/bingx.md#reducemargin)
[bitget](/exchanges/bitget.md#reducemargin)
[delta](/exchanges/delta.md#reducemargin)
[digifinex](/exchanges/digifinex.md#reducemargin)
[gate](/exchanges/gate.md#reducemargin)
[hashkey](/exchanges/hashkey.md#reducemargin)
[hitbtc](/exchanges/hitbtc.md#reducemargin)
[hyperliquid](/exchanges/hyperliquid.md#reducemargin)
[kucoin](/exchanges/kucoin.md#reducemargin)
[lighter](/exchanges/lighter.md#reducemargin)
[mexc](/exchanges/mexc.md#reducemargin)
[mudrex](/exchanges/mudrex.md#reducemargin)
[okx](/exchanges/okx.md#reducemargin)
[poloniex](/exchanges/poloniex.md#reducemargin)
[polymarket](/exchanges/polymarket.md#reducemargin)
[weex](/exchanges/weex.md#reducemargin)
[woo](/exchanges/woo.md#reducemargin)
[woofipro](/exchanges/woofipro.md#reducemargin)
[xt](/exchanges/xt.md#reducemargin)
[zebpay](/exchanges/zebpay.md#reducemargin)

---

<a name="repayCrossMargin" id="repaycrossmargin"></a>

## repayCrossMargin
repay borrowed margin and interest

**Kind**: instance   
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency to repay |
| amount | <code>float</code> | Yes | the amount to repay |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.portfolioMargin | <code>boolean</code> | No | set to true if you would like to repay margin in a portfolio margin account |
| params.repayCrossMarginMethod | <code>string</code> | No | *portfolio margin only* 'papiPostRepayLoan' (default), 'papiPostMarginRepayDebt' (alternative) |
| params.specifyRepayAssets | <code>string</code> | No | *portfolio margin papiPostMarginRepayDebt only* specific asset list to repay debt |

**Supported exchanges:**
[binance](/exchanges/binance.md#repaycrossmargin)
[bitget](/exchanges/bitget.md#repaycrossmargin)
[bybit](/exchanges/bybit.md#repaycrossmargin)
[gate](/exchanges/gate.md#repaycrossmargin)
[htx](/exchanges/htx.md#repaycrossmargin)
[kucoin](/exchanges/kucoin.md#repaycrossmargin)
[okx](/exchanges/okx.md#repaycrossmargin)

---

<a name="repayIsolatedMargin" id="repayisolatedmargin"></a>

## repayIsolatedMargin
repay borrowed margin and interest

**Kind**: instance   
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol, required for isolated margin |
| code | <code>string</code> | Yes | unified currency code of the currency to repay |
| amount | <code>float</code> | Yes | the amount to repay |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#repayisolatedmargin)
[bitget](/exchanges/bitget.md#repayisolatedmargin)
[gate](/exchanges/gate.md#repayisolatedmargin)
[htx](/exchanges/htx.md#repayisolatedmargin)
[kucoin](/exchanges/kucoin.md#repayisolatedmargin)

---

<a name="repayMargin" id="repaymargin"></a>

## repayMargin
repay borrowed margin and interest

**Kind**: instance   
**Returns**: <code>object</code> - a [margin loan structure](https://docs.ccxt.com/?id=margin-loan-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the currency to repay |
| amount | <code>float</code> | Yes | the amount to repay |
| symbol | <code>string</code> | Yes | not used by woo.repayMargin () |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[woo](/exchanges/woo.md#repaymargin)

---

<a name="reserveRequestWeight" id="reserverequestweight"></a>

## reserveRequestWeight
Instead of trading to increase the address based rate limits, this action allows reserving additional actions for 0.0005 USDC per request. The cost is paid from the Perps balance.

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| weight | <code>number</code> | Yes | the weight to reserve, 1 weight = 1 action, 0.0005 USDC per action |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#reserverequestweight)

---

<a name="revokeApiKey" id="revokeapikey"></a>

## revokeApiKey
revokes an api key of the account

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| apiKey | <code>string</code> | Yes | the api key to revoke |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#revokeapikey)

---

<a name="revokeBuilderCode" id="revokebuildercode"></a>

## revokeBuilderCode
revokes a previously approved builder code

**Kind**: instance   
**Returns**: <code>object</code> - the api result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| builderCode | <code>string</code> | Yes | the builder code to revoke |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[pacifica](/exchanges/pacifica.md#revokebuildercode)

---

<a name="setAgentAbstraction" id="setagentabstraction"></a>

## setAgentAbstraction
set agent abstraction mode

**Kind**: instance   
**Returns**: dictionary response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| abstraction | <code>string</code> | Yes | one of the strings ["i", "u", "p"] where "i" is "disabled", "u" is "unifiedAccount", and "p" is "portfolioMargin" |
| params | <code>object</code> | No |  |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#setagentabstraction)

---

<a name="setContractLeverage" id="setcontractleverage"></a>

## setContractLeverage
set the level of leverage for a market

**Kind**: instance   
**Returns**: <code>object</code> - response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| leverage | <code>float</code> | Yes | the rate of leverage |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.uta | <code>boolean</code> | No | set to true for the unified trading account (uta) |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#setcontractleverage)

---

<a name="setFundingPremiumFormulas" id="setfundingpremiumformulas"></a>

## setFundingPremiumFormulas
sets the funding premium formula of one or more assets of a HIP-3 perp dex, the request must be signed by the deployer of the dex or by one of its sub-deployers

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| formulas | <code>object</code> | Yes | a dictionary with the unified symbol or the exchange-specific asset name (eg: 'xyz:AAPL') as key and the formula as value, either 'impactMid' (or 'm', the default of the exchange) or 'impactSpread' (or 's') |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#setfundingpremiumformulas)

---

<a name="setLeverage" id="setleverage"></a>

## setLeverage
set the level of leverage for a market

**Kind**: instance   
**Returns**: <code>object</code> - response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| leverage | <code>float</code> | Yes | the rate of leverage |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#setleverage)
[aster](/exchanges/aster.md#setleverage)
[binance](/exchanges/binance.md#setleverage)
[bingx](/exchanges/bingx.md#setleverage)
[bitget](/exchanges/bitget.md#setleverage)
[bitrue](/exchanges/bitrue.md#setleverage)
[blofin](/exchanges/blofin.md#setleverage)
[btse](/exchanges/btse.md#setleverage)
[bybit](/exchanges/bybit.md#setleverage)
[coinbaseinternational](/exchanges/coinbaseinternational.md#setleverage)
[deepcoin](/exchanges/deepcoin.md#setleverage)
[delta](/exchanges/delta.md#setleverage)
[digifinex](/exchanges/digifinex.md#setleverage)
[extended](/exchanges/extended.md#setleverage)
[gate](/exchanges/gate.md#setleverage)
[grvt](/exchanges/grvt.md#setleverage)
[hashkey](/exchanges/hashkey.md#setleverage)
[hitbtc](/exchanges/hitbtc.md#setleverage)
[htx](/exchanges/htx.md#setleverage)
[hyperliquid](/exchanges/hyperliquid.md#setleverage)
[krakenfutures](/exchanges/krakenfutures.md#setleverage)
[kucoin](/exchanges/kucoin.md#setleverage)
[lighter](/exchanges/lighter.md#setleverage)
[mexc](/exchanges/mexc.md#setleverage)
[modetrade](/exchanges/modetrade.md#setleverage)
[mudrex](/exchanges/mudrex.md#setleverage)
[okx](/exchanges/okx.md#setleverage)
[pacifica](/exchanges/pacifica.md#setleverage)
[paradex](/exchanges/paradex.md#setleverage)
[phemex](/exchanges/phemex.md#setleverage)
[poloniex](/exchanges/poloniex.md#setleverage)
[polymarket](/exchanges/polymarket.md#setleverage)
[toobit](/exchanges/toobit.md#setleverage)
[weex](/exchanges/weex.md#setleverage)
[whitebit](/exchanges/whitebit.md#setleverage)
[woo](/exchanges/woo.md#setleverage)
[woofipro](/exchanges/woofipro.md#setleverage)
[xt](/exchanges/xt.md#setleverage)
[zebpay](/exchanges/zebpay.md#setleverage)

---

<a name="setMargin" id="setmargin"></a>

## setMargin
Either adds or reduces margin in an isolated position in order to set the margin to a specific value

**Kind**: instance   
**Returns**: <code>object</code> - A [margin structure](https://docs.ccxt.com/?id=margin-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market to set margin in |
| amount | <code>float</code> | Yes | the amount to set the margin to |
| params | <code>object</code> | No | parameters specific to the exchange API endpoint |
| params.positionSide | <code>string</code> | No | "LONG" or "SHORT", required for Coin-M |

**Supported exchanges:**
[bingx](/exchanges/bingx.md#setmargin)
[bitfinex](/exchanges/bitfinex.md#setmargin)
[bitrue](/exchanges/bitrue.md#setmargin)
[lighter](/exchanges/lighter.md#setmargin)
[phemex](/exchanges/phemex.md#setmargin)

---

<a name="setMarginMode" id="setmarginmode"></a>

## setMarginMode
set margin mode to 'cross' or 'isolated'

**Kind**: instance   
**Returns**: <code>object</code> - response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| marginMode | <code>string</code> | Yes | 'cross' or 'isolated' |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#setmarginmode)
[binance](/exchanges/binance.md#setmarginmode)
[bingx](/exchanges/bingx.md#setmarginmode)
[bitget](/exchanges/bitget.md#setmarginmode)
[blofin](/exchanges/blofin.md#setmarginmode)
[btse](/exchanges/btse.md#setmarginmode)
[bybit](/exchanges/bybit.md#setmarginmode)
[delta](/exchanges/delta.md#setmarginmode)
[digifinex](/exchanges/digifinex.md#setmarginmode)
[hashkey](/exchanges/hashkey.md#setmarginmode)
[hyperliquid](/exchanges/hyperliquid.md#setmarginmode)
[kucoin](/exchanges/kucoin.md#setmarginmode)
[lighter](/exchanges/lighter.md#setmarginmode)
[mexc](/exchanges/mexc.md#setmarginmode)
[okx](/exchanges/okx.md#setmarginmode)
[pacifica](/exchanges/pacifica.md#setmarginmode)
[paradex](/exchanges/paradex.md#setmarginmode)
[phemex](/exchanges/phemex.md#setmarginmode)
[polymarket](/exchanges/polymarket.md#setmarginmode)
[toobit](/exchanges/toobit.md#setmarginmode)
[weex](/exchanges/weex.md#setmarginmode)
[woofipro](/exchanges/woofipro.md#setmarginmode)
[xt](/exchanges/xt.md#setmarginmode)

---

<a name="setPositionMode" id="setpositionmode"></a>

## setPositionMode
set hedged to true or false for a market

**Kind**: instance   
**Returns**: <code>object</code> - response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| hedged | <code>bool</code> | Yes | set to true to use dualSidePosition |
| symbol | <code>string</code> | Yes | not used by setPositionMode () |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#setpositionmode)
[binance](/exchanges/binance.md#setpositionmode)
[bingx](/exchanges/bingx.md#setpositionmode)
[bitget](/exchanges/bitget.md#setpositionmode)
[blofin](/exchanges/blofin.md#setpositionmode)
[btse](/exchanges/btse.md#setpositionmode)
[bybit](/exchanges/bybit.md#setpositionmode)
[gate](/exchanges/gate.md#setpositionmode)
[htx](/exchanges/htx.md#setpositionmode)
[kucoin](/exchanges/kucoin.md#setpositionmode)
[mexc](/exchanges/mexc.md#setpositionmode)
[okx](/exchanges/okx.md#setpositionmode)
[phemex](/exchanges/phemex.md#setpositionmode)
[poloniex](/exchanges/poloniex.md#setpositionmode)
[weex](/exchanges/weex.md#setpositionmode)
[woo](/exchanges/woo.md#setpositionmode)

---

<a name="setSandboxMode" id="setsandboxmode"></a>

## setSandboxMode
enables or disables demo trading mode, if enabled will send PAPTRADING=1 in headers

**Kind**: instance   

| Param |
| --- |
| enabled |

**Supported exchanges:**
[bitget](/exchanges/bitget.md#setsandboxmode)

---

<a name="setUserAbstraction" id="setuserabstraction"></a>

## setUserAbstraction
set user abstraction mode

**Kind**: instance   
**Returns**: dictionary response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| abstraction | <code>string</code> | Yes | one of the strings ["disabled", "unifiedAccount", "portfolioMargin"], |
| params | <code>object</code> | No |  |
| params.type | <code>string</code> | No | 'userSetAbstraction' or 'agentSetAbstraction' default is 'userSetAbstraction' |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#setuserabstraction)

---

<a name="signIn" id="signin"></a>

## signIn
sign in, must be called prior to using other authenticated methods

**Kind**: instance   
**Returns**: response from exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#signin)
[bullish](/exchanges/bullish.md#signin)
[grvt](/exchanges/grvt.md#signin)
[interactivebrokers](/exchanges/interactivebrokers.md#signin)
[ndax](/exchanges/ndax.md#signin)

---

<a name="signTypedData" id="signtypeddata"></a>

## signTypedData
produces every signature ccxt sends to hyperliquid; override this method to sign outside of ccxt (browser wallet, hardware wallet, remote signer)

**Kind**: instance   
**Returns**: <code>object</code> - the signature as { 'r': '0x..', 's': '0x..', 'v': 27|28 }, see parseEthSignature for wallet hex output; without a local key set exchange.requiredCredentials['privateKey'] = false


| Param | Type | Description |
| --- | --- | --- |
| typedData | <code>object</code> | { domain, types, primaryType, message } as accepted by eth_signTypedData_v4 |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#signtypeddata)

---

<a name="signTypedDataWithPrivateKey" id="signtypeddatawithprivatekey"></a>

## signTypedDataWithPrivateKey
signs EIP-712 typed data locally with the privateKey credential

**Kind**: instance   
**Returns**: <code>object</code> - the signature as { r, s, v }


| Param | Type | Description |
| --- | --- | --- |
| typedData | <code>object</code> | the typed data as returned by l1ActionTypedData or userSignedActionTypedData |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#signtypeddatawithprivatekey)

---

<a name="spotSend" id="spotsend"></a>

## spotSend
sends a spot asset to another address on hyperliquid, it does not go through the EVM bridge, the request must be signed with the private key of the main wallet

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code of the asset to send |
| amount | <code>float</code> | Yes | the amount to send |
| address | <code>string</code> | Yes | the address to send to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#spotsend)

---

<a name="stakingDeposit" id="stakingdeposit"></a>

## stakingDeposit
moves HYPE from the spot balance into the staking balance, where it can be delegated to validators or used to pay priority fees, the request must be signed with the private key of the main wallet

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| amount | <code>float</code> | Yes | the amount of HYPE to move into staking |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#stakingdeposit)

---

<a name="stakingWithdraw" id="stakingwithdraw"></a>

## stakingWithdraw
moves HYPE from the staking balance back to the spot balance, the amount goes through a 7 day unstaking queue, the request must be signed with the private key of the main wallet

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| amount | <code>float</code> | Yes | the amount of HYPE to move out of staking |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#stakingwithdraw)

---

<a name="tokenDelegate" id="tokendelegate"></a>

## tokenDelegate
delegates HYPE of the staking balance to a validator, or undelegates it, a delegation is locked for 1 day, the request must be signed with the private key of the main wallet

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| validator | <code>string</code> | Yes | the address of the validator |
| amount | <code>float</code> | Yes | the amount of HYPE to delegate or undelegate |
| isUndelegate | <code>boolean</code> | No | true to undelegate, false (default) to delegate |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#tokendelegate)

---

<a name="transfer" id="transfer"></a>

## transfer
transfer currency internally between wallets on the same account

**Kind**: instance   
**Returns**: <code>object</code> - a [transfer structure](https://docs.ccxt.com/?id=transfer-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | amount to transfer |
| fromAccount | <code>string</code> | Yes | account to transfer from |
| toAccount | <code>string</code> | Yes | account to transfer to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.transferId | <code>string</code> | No | UUID, which is unique across the platform |

**Supported exchanges:**
[apex](/exchanges/apex.md#transfer)
[aster](/exchanges/aster.md#transfer)
[bigone](/exchanges/bigone.md#transfer)
[binance](/exchanges/binance.md#transfer)
[bingx](/exchanges/bingx.md#transfer)
[bit2me](/exchanges/bit2me.md#transfer)
[bitfinex](/exchanges/bitfinex.md#transfer)
[bitget](/exchanges/bitget.md#transfer)
[bitrue](/exchanges/bitrue.md#transfer)
[bitstamp](/exchanges/bitstamp.md#transfer)
[bitvavo](/exchanges/bitvavo.md#transfer)
[blofin](/exchanges/blofin.md#transfer)
[bullish](/exchanges/bullish.md#transfer)
[bybit](/exchanges/bybit.md#transfer)
[cex](/exchanges/cex.md#transfer)
[coinbase](/exchanges/coinbase.md#transfer)
[deepcoin](/exchanges/deepcoin.md#transfer)
[deribit](/exchanges/deribit.md#transfer)
[derive](/exchanges/derive.md#transfer)
[digifinex](/exchanges/digifinex.md#transfer)
[dydx](/exchanges/dydx.md#transfer)
[extended](/exchanges/extended.md#transfer)
[gate](/exchanges/gate.md#transfer)
[grvt](/exchanges/grvt.md#transfer)
[hashkey](/exchanges/hashkey.md#transfer)
[hitbtc](/exchanges/hitbtc.md#transfer)
[htx](/exchanges/htx.md#transfer)
[hyperliquid](/exchanges/hyperliquid.md#transfer)
[kraken](/exchanges/kraken.md#transfer)
[krakenfutures](/exchanges/krakenfutures.md#transfer)
[kucoin](/exchanges/kucoin.md#transfer)
[kucoinfutures](/exchanges/kucoinfutures.md#transfer)
[latoken](/exchanges/latoken.md#transfer)
[lighter](/exchanges/lighter.md#transfer)
[mexc](/exchanges/mexc.md#transfer)
[mudrex](/exchanges/mudrex.md#transfer)
[okx](/exchanges/okx.md#transfer)
[pacifica](/exchanges/pacifica.md#transfer)
[paymium](/exchanges/paymium.md#transfer)
[phemex](/exchanges/phemex.md#transfer)
[poloniex](/exchanges/poloniex.md#transfer)
[toobit](/exchanges/toobit.md#transfer)
[whitebit](/exchanges/whitebit.md#transfer)
[woo](/exchanges/woo.md#transfer)
[xt](/exchanges/xt.md#transfer)

---

<a name="transferClassic" id="transferclassic"></a>

## transferClassic
transfer currency internally between wallets on the same account with classic endpoints

**Kind**: instance   
**Returns**: <code>object</code> - a [transfer structure](https://docs.ccxt.com/?id=transfer-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | amount to transfer |
| fromAccount | <code>string</code> | Yes | account to transfer from |
| toAccount | <code>string</code> | Yes | account to transfer to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.transferType | <code>string</code> | No | INTERNAL, PARENT_TO_SUB, SUB_TO_PARENT (default is INTERNAL) |
| params.fromUserId | <code>string</code> | No | required if transferType is SUB_TO_PARENT |
| params.toUserId | <code>string</code> | No | required if transferType is PARENT_TO_SUB |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#transferclassic)

---

<a name="transferOut" id="transferout"></a>

## transferOut
transfer from spot wallet to futures wallet

**Kind**: instance   
**Returns**: a [transfer structure](https://docs.ccxt.com/?id=transfer-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>str</code> | Yes | Unified currency code |
| amount | <code>float</code> | Yes | Size of the transfer |
| params | <code>dict</code> | No | Exchange specific parameters |

**Supported exchanges:**
[kraken](/exchanges/kraken.md#transferout)
[krakenfutures](/exchanges/krakenfutures.md#transferout)

---

<a name="transferUta" id="transferuta"></a>

## transferUta
transfer currency internally between wallets on the same account with uta endpoint

**Kind**: instance   
**Returns**: <code>object</code> - a [transfer structure](https://docs.ccxt.com/?id=transfer-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | amount to transfer |
| fromAccount | <code>string</code> | Yes | account to transfer from |
| toAccount | <code>string</code> | Yes | account to transfer to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.transferType | <code>string</code> | No | INTERNAL, PARENT_TO_SUB, SUB_TO_PARENT, SUB_TO_SUB (default is INTERNAL) |
| params.fromUserId | <code>string</code> | No | required if transferType is SUB_TO_PARENT or SUB_TO_SUB |
| params.toUserId | <code>string</code> | No | required if transferType is PARENT_TO_SUB or SUB_TO_SUB |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#transferuta)

---

<a name="unWatchBalance" id="unwatchbalance"></a>

## unWatchBalance
unsubscribes from all capital-account asset updates

**Kind**: instance   
**Returns**: <code>object</code> - unsubscription result


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra exchange-specific parameters |
| params.stock | <code>boolean</code> | No | accepts the tokenized stock view selector; explicit because this method has no symbol |

**Supported exchanges:**
[backpack](/exchanges/backpack.md#unwatchbalance)
[hyperliquid](/exchanges/hyperliquid.md#unwatchbalance)

---

<a name="unWatchBidsAsks" id="unwatchbidsasks"></a>

## unWatchBidsAsks
unWatches best bid & ask for symbols

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchbidsasks)
[backpack](/exchanges/backpack.md#unwatchbidsasks)
[binance](/exchanges/binance.md#unwatchbidsasks)
[bybit](/exchanges/bybit.md#unwatchbidsasks)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchbidsasks)
[deribit](/exchanges/deribit.md#unwatchbidsasks)
[hyperliquid](/exchanges/hyperliquid.md#unwatchbidsasks)
[mexc](/exchanges/mexc.md#unwatchbidsasks)
[nado](/exchanges/nado.md#unwatchbidsasks)
[weex](/exchanges/weex.md#unwatchbidsasks)
[woo](/exchanges/woo.md#unwatchbidsasks)

---

<a name="unWatchFundingRate" id="unwatchfundingrate"></a>

## unWatchFundingRate
stops watching the funding rate for a symbol

**Kind**: instance   
**Returns**: <code>object</code> - the exchange response


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.route | <code>string</code> | No | auto (default), deribit, or coinbase; overrides options.route |

**Supported exchanges:**
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchfundingrate)
[kucoin](/exchanges/kucoin.md#unwatchfundingrate)
[mexc](/exchanges/mexc.md#unwatchfundingrate)

---

<a name="unWatchFundingRates" id="unwatchfundingrates"></a>

## unWatchFundingRates
stops watching funding rates for multiple symbols

**Kind**: instance   
**Returns**: <code>object</code> - the exchange response


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.route | <code>string</code> | No | auto (default), deribit, or coinbase; overrides options.route |

**Supported exchanges:**
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchfundingrates)

---

<a name="unWatchMarkPrice" id="unwatchmarkprice"></a>

## unWatchMarkPrice
unWatches a mark price for a specific market

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.use1sFreq | <code>boolean</code> | No | *default is true* if set to true, the mark price will be updated every second, otherwise every 3 seconds |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchmarkprice)
[binance](/exchanges/binance.md#unwatchmarkprice)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchmarkprice)
[kucoin](/exchanges/kucoin.md#unwatchmarkprice)
[lighter](/exchanges/lighter.md#unwatchmarkprice)
[okx](/exchanges/okx.md#unwatchmarkprice)

---

<a name="unWatchMarkPrices" id="unwatchmarkprices"></a>

## unWatchMarkPrices
watches the mark price for all markets

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.use1sFreq | <code>boolean</code> | No | *default is true* if set to true, the mark price will be updated every second, otherwise every 3 seconds |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchmarkprices)
[binance](/exchanges/binance.md#unwatchmarkprices)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchmarkprices)
[lighter](/exchanges/lighter.md#unwatchmarkprices)
[okx](/exchanges/okx.md#unwatchmarkprices)

---

<a name="unWatchMyTrades" id="unwatchmytrades"></a>

## unWatchMyTrades
unsubscribes from the user trades channel, the subscription is account-wide so all symbols are unsubscribed

**Kind**: instance   
**Returns**: <code>any</code> - status of the unwatch request


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | not used by bullish unWatchMyTrades |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.tradingAccountId | <code>string</code> | No | the trading account id the subscription was opened with |

**Supported exchanges:**
[bullish](/exchanges/bullish.md#unwatchmytrades)
[bybit](/exchanges/bybit.md#unwatchmytrades)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchmytrades)
[deribit](/exchanges/deribit.md#unwatchmytrades)
[derive](/exchanges/derive.md#unwatchmytrades)
[hyperliquid](/exchanges/hyperliquid.md#unwatchmytrades)
[lighter](/exchanges/lighter.md#unwatchmytrades)
[nado](/exchanges/nado.md#unwatchmytrades)
[pacifica](/exchanges/pacifica.md#unwatchmytrades)
[weex](/exchanges/weex.md#unwatchmytrades)

---

<a name="unWatchOHLCV" id="unwatchohlcv"></a>

## unWatchOHLCV
unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance   
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch OHLCV data for |
| timeframe | <code>string</code> | Yes | the length of time each candle represents |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchohlcv)
[backpack](/exchanges/backpack.md#unwatchohlcv)
[binance](/exchanges/binance.md#unwatchohlcv)
[bingx](/exchanges/bingx.md#unwatchohlcv)
[bitfinex](/exchanges/bitfinex.md#unwatchohlcv)
[bitget](/exchanges/bitget.md#unwatchohlcv)
[bitvavo](/exchanges/bitvavo.md#unwatchohlcv)
[blofin](/exchanges/blofin.md#unwatchohlcv)
[bybit](/exchanges/bybit.md#unwatchohlcv)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchohlcv)
[cryptocom](/exchanges/cryptocom.md#unwatchohlcv)
[deepcoin](/exchanges/deepcoin.md#unwatchohlcv)
[deribit](/exchanges/deribit.md#unwatchohlcv)
[dydx](/exchanges/dydx.md#unwatchohlcv)
[hashkey](/exchanges/hashkey.md#unwatchohlcv)
[htx](/exchanges/htx.md#unwatchohlcv)
[hyperliquid](/exchanges/hyperliquid.md#unwatchohlcv)
[kucoin](/exchanges/kucoin.md#unwatchohlcv)
[mexc](/exchanges/mexc.md#unwatchohlcv)
[nado](/exchanges/nado.md#unwatchohlcv)
[okx](/exchanges/okx.md#unwatchohlcv)
[pacifica](/exchanges/pacifica.md#unwatchohlcv)
[phemex](/exchanges/phemex.md#unwatchohlcv)
[toobit](/exchanges/toobit.md#unwatchohlcv)
[weex](/exchanges/weex.md#unwatchohlcv)
[woo](/exchanges/woo.md#unwatchohlcv)

---

<a name="unWatchOHLCVForSymbols" id="unwatchohlcvforsymbols"></a>

## unWatchOHLCVForSymbols
unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance   
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbolsAndTimeframes | <code>Array&lt;Array&lt;string&gt;&gt;</code> | Yes | array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']] |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchohlcvforsymbols)
[backpack](/exchanges/backpack.md#unwatchohlcvforsymbols)
[binance](/exchanges/binance.md#unwatchohlcvforsymbols)
[bitvavo](/exchanges/bitvavo.md#unwatchohlcvforsymbols)
[blofin](/exchanges/blofin.md#unwatchohlcvforsymbols)
[bybit](/exchanges/bybit.md#unwatchohlcvforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchohlcvforsymbols)
[deribit](/exchanges/deribit.md#unwatchohlcvforsymbols)
[nado](/exchanges/nado.md#unwatchohlcvforsymbols)
[okx](/exchanges/okx.md#unwatchohlcvforsymbols)
[toobit](/exchanges/toobit.md#unwatchohlcvforsymbols)
[weex](/exchanges/weex.md#unwatchohlcvforsymbols)

---

<a name="unWatchOrderBook" id="unwatchorderbook"></a>

## unWatchOrderBook
unsubscribe from the orderbook channel

**Kind**: instance   
**Returns**: <code>object</code> - A dictionary of [order book structures](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | symbol of the market to unwatch the trades for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.limit | <code>int</code> | No | orderbook limit, default is undefined |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchorderbook)
[backpack](/exchanges/backpack.md#unwatchorderbook)
[binance](/exchanges/binance.md#unwatchorderbook)
[bingx](/exchanges/bingx.md#unwatchorderbook)
[bitget](/exchanges/bitget.md#unwatchorderbook)
[bitvavo](/exchanges/bitvavo.md#unwatchorderbook)
[bullish](/exchanges/bullish.md#unwatchorderbook)
[bybit](/exchanges/bybit.md#unwatchorderbook)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchorderbook)
[cryptocom](/exchanges/cryptocom.md#unwatchorderbook)
[deepcoin](/exchanges/deepcoin.md#unwatchorderbook)
[deribit](/exchanges/deribit.md#unwatchorderbook)
[derive](/exchanges/derive.md#unwatchorderbook)
[dydx](/exchanges/dydx.md#unwatchorderbook)
[hashkey](/exchanges/hashkey.md#unwatchorderbook)
[htx](/exchanges/htx.md#unwatchorderbook)
[hyperliquid](/exchanges/hyperliquid.md#unwatchorderbook)
[kucoin](/exchanges/kucoin.md#unwatchorderbook)
[lighter](/exchanges/lighter.md#unwatchorderbook)
[mexc](/exchanges/mexc.md#unwatchorderbook)
[nado](/exchanges/nado.md#unwatchorderbook)
[okx](/exchanges/okx.md#unwatchorderbook)
[pacifica](/exchanges/pacifica.md#unwatchorderbook)
[toobit](/exchanges/toobit.md#unwatchorderbook)
[weex](/exchanges/weex.md#unwatchorderbook)
[woo](/exchanges/woo.md#unwatchorderbook)

---

<a name="unWatchOrderBookForSymbols" id="unwatchorderbookforsymbols"></a>

## unWatchOrderBookForSymbols
unsubscribe from the orderbook channel

**Kind**: instance   
**Returns**: <code>object</code> - A dictionary of [order book structures](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to unwatch the trades for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.limit | <code>int</code> | No | orderbook limit, default is undefined |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchorderbookforsymbols)
[backpack](/exchanges/backpack.md#unwatchorderbookforsymbols)
[binance](/exchanges/binance.md#unwatchorderbookforsymbols)
[bitvavo](/exchanges/bitvavo.md#unwatchorderbookforsymbols)
[bybit](/exchanges/bybit.md#unwatchorderbookforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchorderbookforsymbols)
[cryptocom](/exchanges/cryptocom.md#unwatchorderbookforsymbols)
[deribit](/exchanges/deribit.md#unwatchorderbookforsymbols)
[kucoin](/exchanges/kucoin.md#unwatchorderbookforsymbols)
[nado](/exchanges/nado.md#unwatchorderbookforsymbols)
[okx](/exchanges/okx.md#unwatchorderbookforsymbols)
[toobit](/exchanges/toobit.md#unwatchorderbookforsymbols)
[weex](/exchanges/weex.md#unwatchorderbookforsymbols)

---

<a name="unWatchOrders" id="unwatchorders"></a>

## unWatchOrders
unWatches information on multiple orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | No | unified market symbol of the market orders were made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.stock | <code>boolean</code> | No | selects tokenized stock order subscriptions |

**Supported exchanges:**
[backpack](/exchanges/backpack.md#unwatchorders)
[bullish](/exchanges/bullish.md#unwatchorders)
[bybit](/exchanges/bybit.md#unwatchorders)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchorders)
[deribit](/exchanges/deribit.md#unwatchorders)
[derive](/exchanges/derive.md#unwatchorders)
[hyperliquid](/exchanges/hyperliquid.md#unwatchorders)
[lighter](/exchanges/lighter.md#unwatchorders)
[nado](/exchanges/nado.md#unwatchorders)
[pacifica](/exchanges/pacifica.md#unwatchorders)
[weex](/exchanges/weex.md#unwatchorders)

---

<a name="unWatchPositions" id="unwatchpositions"></a>

## unWatchPositions
unWatches from the stream channel

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structure](https://docs.ccxt.com/en/latest/manual.html#position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols to watch positions for |
| params | <code>object</code> | Yes | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[backpack](/exchanges/backpack.md#unwatchpositions)
[bullish](/exchanges/bullish.md#unwatchpositions)
[bybit](/exchanges/bybit.md#unwatchpositions)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchpositions)
[hyperliquid](/exchanges/hyperliquid.md#unwatchpositions)
[nado](/exchanges/nado.md#unwatchpositions)
[weex](/exchanges/weex.md#unwatchpositions)

---

<a name="unWatchTicker" id="unwatchticker"></a>

## unWatchTicker
unWatches a price ticker

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchticker)
[backpack](/exchanges/backpack.md#unwatchticker)
[binance](/exchanges/binance.md#unwatchticker)
[bingx](/exchanges/bingx.md#unwatchticker)
[bitfinex](/exchanges/bitfinex.md#unwatchticker)
[bitget](/exchanges/bitget.md#unwatchticker)
[bybit](/exchanges/bybit.md#unwatchticker)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchticker)
[cryptocom](/exchanges/cryptocom.md#unwatchticker)
[deepcoin](/exchanges/deepcoin.md#unwatchticker)
[deribit](/exchanges/deribit.md#unwatchticker)
[derive](/exchanges/derive.md#unwatchticker)
[hashkey](/exchanges/hashkey.md#unwatchticker)
[htx](/exchanges/htx.md#unwatchticker)
[hyperliquid](/exchanges/hyperliquid.md#unwatchticker)
[kucoin](/exchanges/kucoin.md#unwatchticker)
[lighter](/exchanges/lighter.md#unwatchticker)
[mexc](/exchanges/mexc.md#unwatchticker)
[nado](/exchanges/nado.md#unwatchticker)
[okx](/exchanges/okx.md#unwatchticker)
[toobit](/exchanges/toobit.md#unwatchticker)
[weex](/exchanges/weex.md#unwatchticker)
[woo](/exchanges/woo.md#unwatchticker)

---

<a name="unWatchTickers" id="unwatchtickers"></a>

## unWatchTickers
unWatches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchtickers)
[backpack](/exchanges/backpack.md#unwatchtickers)
[binance](/exchanges/binance.md#unwatchtickers)
[bybit](/exchanges/bybit.md#unwatchtickers)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchtickers)
[cryptocom](/exchanges/cryptocom.md#unwatchtickers)
[deribit](/exchanges/deribit.md#unwatchtickers)
[hyperliquid](/exchanges/hyperliquid.md#unwatchtickers)
[lighter](/exchanges/lighter.md#unwatchtickers)
[mexc](/exchanges/mexc.md#unwatchtickers)
[nado](/exchanges/nado.md#unwatchtickers)
[okx](/exchanges/okx.md#unwatchtickers)
[pacifica](/exchanges/pacifica.md#unwatchtickers)
[toobit](/exchanges/toobit.md#unwatchtickers)
[weex](/exchanges/weex.md#unwatchtickers)
[woo](/exchanges/woo.md#unwatchtickers)

---

<a name="unWatchTrades" id="unwatchtrades"></a>

## unWatchTrades
unsubscribe from the trades channel

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market trades were made in |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchtrades)
[backpack](/exchanges/backpack.md#unwatchtrades)
[binance](/exchanges/binance.md#unwatchtrades)
[bingx](/exchanges/bingx.md#unwatchtrades)
[bitfinex](/exchanges/bitfinex.md#unwatchtrades)
[bitget](/exchanges/bitget.md#unwatchtrades)
[bitvavo](/exchanges/bitvavo.md#unwatchtrades)
[blofin](/exchanges/blofin.md#unwatchtrades)
[bullish](/exchanges/bullish.md#unwatchtrades)
[bybit](/exchanges/bybit.md#unwatchtrades)
[cex](/exchanges/cex.md#unwatchtrades)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchtrades)
[cryptocom](/exchanges/cryptocom.md#unwatchtrades)
[deepcoin](/exchanges/deepcoin.md#unwatchtrades)
[deribit](/exchanges/deribit.md#unwatchtrades)
[derive](/exchanges/derive.md#unwatchtrades)
[dydx](/exchanges/dydx.md#unwatchtrades)
[hashkey](/exchanges/hashkey.md#unwatchtrades)
[hollaex](/exchanges/hollaex.md#unwatchtrades)
[htx](/exchanges/htx.md#unwatchtrades)
[hyperliquid](/exchanges/hyperliquid.md#unwatchtrades)
[kucoin](/exchanges/kucoin.md#unwatchtrades)
[lighter](/exchanges/lighter.md#unwatchtrades)
[mexc](/exchanges/mexc.md#unwatchtrades)
[nado](/exchanges/nado.md#unwatchtrades)
[okx](/exchanges/okx.md#unwatchtrades)
[pacifica](/exchanges/pacifica.md#unwatchtrades)
[phemex](/exchanges/phemex.md#unwatchtrades)
[toobit](/exchanges/toobit.md#unwatchtrades)
[weex](/exchanges/weex.md#unwatchtrades)
[woo](/exchanges/woo.md#unwatchtrades)

---

<a name="unWatchTradesForSymbols" id="unwatchtradesforsymbols"></a>

## unWatchTradesForSymbols
unsubscribe from the trades channel

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=public-trades)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch trades for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#unwatchtradesforsymbols)
[backpack](/exchanges/backpack.md#unwatchtradesforsymbols)
[binance](/exchanges/binance.md#unwatchtradesforsymbols)
[bitvavo](/exchanges/bitvavo.md#unwatchtradesforsymbols)
[blofin](/exchanges/blofin.md#unwatchtradesforsymbols)
[bybit](/exchanges/bybit.md#unwatchtradesforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#unwatchtradesforsymbols)
[cryptocom](/exchanges/cryptocom.md#unwatchtradesforsymbols)
[deribit](/exchanges/deribit.md#unwatchtradesforsymbols)
[kucoin](/exchanges/kucoin.md#unwatchtradesforsymbols)
[nado](/exchanges/nado.md#unwatchtradesforsymbols)
[okx](/exchanges/okx.md#unwatchtradesforsymbols)
[toobit](/exchanges/toobit.md#unwatchtradesforsymbols)
[weex](/exchanges/weex.md#unwatchtradesforsymbols)

---

<a name="upgradeUnifiedTradeAccount" id="upgradeunifiedtradeaccount"></a>

## upgradeUnifiedTradeAccount
upgrades the account to unified trade account *warning* this is irreversible

**Kind**: instance   
**Returns**: <code>any</code> - nothing


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[bybit](/exchanges/bybit.md#upgradeunifiedtradeaccount)

---

<a name="usdSend" id="usdsend"></a>

## usdSend
sends USDC from the perp balance to another address on hyperliquid, it does not go through the EVM bridge, the request must be signed with the private key of the main wallet

**Kind**: instance   
**Returns**: <code>object</code> - a response object


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| amount | <code>float</code> | Yes | the amount of USDC to send |
| address | <code>string</code> | Yes | the address to send to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#usdsend)

---

<a name="userSignedActionTypedData" id="usersignedactiontypeddata"></a>

## userSignedActionTypedData
builds the EIP-712 typed data (eth_signTypedData_v4 format) that has to be signed for a user-signed action

**Kind**: instance   
**Returns**: <code>object</code> - a JSON-serialisable dictionary with domain, types, primaryType and message


| Param | Type | Description |
| --- | --- | --- |
| messageTypes | <code>object</code> | a dictionary with the single primary type and its fields |
| message | <code>object</code> | the action fields to sign |

**Supported exchanges:**
[hyperliquid](/exchanges/hyperliquid.md#usersignedactiontypeddata)

---

<a name="verifyGiftCode" id="verifygiftcode"></a>

## verifyGiftCode
verify gift code

**Kind**: instance   
**Returns**: <code>object</code> - response from the exchange


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| id | <code>string</code> | Yes | reference number id |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#verifygiftcode)

---

<a name="watchBalance" id="watchbalance"></a>

## watchBalance
query for balance and get the amount of funds available for trading or funds locked in orders

**Kind**: instance   
**Returns**: <code>object</code> - a [balance structure](https://docs.ccxt.com/?id=balance-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.type | <code>string</code> | No | 'spot' or 'swap', default is 'spot' |

**Supported exchanges:**
[aster](/exchanges/aster.md#watchbalance)
[backpack](/exchanges/backpack.md#watchbalance)
[binance](/exchanges/binance.md#watchbalance)
[bingx](/exchanges/bingx.md#watchbalance)
[bit2me](/exchanges/bit2me.md#watchbalance)
[bitfinex](/exchanges/bitfinex.md#watchbalance)
[bitget](/exchanges/bitget.md#watchbalance)
[bithumb](/exchanges/bithumb.md#watchbalance)
[bitopro](/exchanges/bitopro.md#watchbalance)
[blockchaincom](/exchanges/blockchaincom.md#watchbalance)
[blofin](/exchanges/blofin.md#watchbalance)
[bullish](/exchanges/bullish.md#watchbalance)
[bybit](/exchanges/bybit.md#watchbalance)
[cex](/exchanges/cex.md#watchbalance)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchbalance)
[cryptocom](/exchanges/cryptocom.md#watchbalance)
[deribit](/exchanges/deribit.md#watchbalance)
[derive](/exchanges/derive.md#watchbalance)
[extended](/exchanges/extended.md#watchbalance)
[foxbit](/exchanges/foxbit.md#watchbalance)
[hashkey](/exchanges/hashkey.md#watchbalance)
[hollaex](/exchanges/hollaex.md#watchbalance)
[htx](/exchanges/htx.md#watchbalance)
[hyperliquid](/exchanges/hyperliquid.md#watchbalance)
[kucoin](/exchanges/kucoin.md#watchbalance)
[lighter](/exchanges/lighter.md#watchbalance)
[mexc](/exchanges/mexc.md#watchbalance)
[modetrade](/exchanges/modetrade.md#watchbalance)
[okx](/exchanges/okx.md#watchbalance)
[onetrading](/exchanges/onetrading.md#watchbalance)
[phemex](/exchanges/phemex.md#watchbalance)
[toobit](/exchanges/toobit.md#watchbalance)
[upbit](/exchanges/upbit.md#watchbalance)
[weex](/exchanges/weex.md#watchbalance)
[whitebit](/exchanges/whitebit.md#watchbalance)
[woo](/exchanges/woo.md#watchbalance)
[woofipro](/exchanges/woofipro.md#watchbalance)

---

<a name="watchBidsAsks" id="watchbidsasks"></a>

## watchBidsAsks
watches best bid & ask for symbols

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[aster](/exchanges/aster.md#watchbidsasks)
[backpack](/exchanges/backpack.md#watchbidsasks)
[binance](/exchanges/binance.md#watchbidsasks)
[bitget](/exchanges/bitget.md#watchbidsasks)
[bitvavo](/exchanges/bitvavo.md#watchbidsasks)
[blofin](/exchanges/blofin.md#watchbidsasks)
[bybit](/exchanges/bybit.md#watchbidsasks)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchbidsasks)
[cryptocom](/exchanges/cryptocom.md#watchbidsasks)
[deribit](/exchanges/deribit.md#watchbidsasks)
[derive](/exchanges/derive.md#watchbidsasks)
[gemini](/exchanges/gemini.md#watchbidsasks)
[hyperliquid](/exchanges/hyperliquid.md#watchbidsasks)
[kucoin](/exchanges/kucoin.md#watchbidsasks)
[mexc](/exchanges/mexc.md#watchbidsasks)
[modetrade](/exchanges/modetrade.md#watchbidsasks)
[nado](/exchanges/nado.md#watchbidsasks)
[okx](/exchanges/okx.md#watchbidsasks)
[weex](/exchanges/weex.md#watchbidsasks)
[woo](/exchanges/woo.md#watchbidsasks)
[woofipro](/exchanges/woofipro.md#watchbidsasks)

---

<a name="watchFundingRate" id="watchfundingrate"></a>

## watchFundingRate
watch the current funding rate

**Kind**: instance   
**Returns**: <code>object</code> - a [funding rate structure](https://docs.ccxt.com/?id=funding-rate-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[blofin](/exchanges/blofin.md#watchfundingrate)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchfundingrate)
[extended](/exchanges/extended.md#watchfundingrate)
[kucoin](/exchanges/kucoin.md#watchfundingrate)
[mexc](/exchanges/mexc.md#watchfundingrate)
[okx](/exchanges/okx.md#watchfundingrate)
[woo](/exchanges/woo.md#watchfundingrate)

---

<a name="watchFundingRates" id="watchfundingrates"></a>

## watchFundingRates
watch the funding rate for multiple markets

**Kind**: instance   
**Returns**: <code>object</code> - a dictionary of [funding rates structures](https://docs.ccxt.com/?id=funding-rates-structure), indexe by market symbols


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | a list of unified market symbols |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.route | <code>string</code> | No | auto (default), deribit, or coinbase; overrides options.route |

**Supported exchanges:**
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchfundingrates)
[okx](/exchanges/okx.md#watchfundingrates)

---

<a name="watchLiquidations" id="watchliquidations"></a>

## watchLiquidations
watch the public liquidations of a trading pair

**Kind**: instance   
**Returns**: <code>object</code> - an array of [liquidation structures](https://github.com/ccxt/ccxt/wiki/Manual#liquidation-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified CCXT market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#watchliquidations)
[bybit](/exchanges/bybit.md#watchliquidations)
[lighter](/exchanges/lighter.md#watchliquidations)

---

<a name="watchLiquidationsForSymbols" id="watchliquidationsforsymbols"></a>

## watchLiquidationsForSymbols
watch the public liquidations of a trading pair

**Kind**: instance   
**Returns**: <code>object</code> - an array of [liquidation structures](https://github.com/ccxt/ccxt/wiki/Manual#liquidation-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | list of unified market symbols |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#watchliquidationsforsymbols)
[okx](/exchanges/okx.md#watchliquidationsforsymbols)

---

<a name="watchMarkPrice" id="watchmarkprice"></a>

## watchMarkPrice
watches a mark price for a specific market

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.use1sFreq | <code>boolean</code> | No | *default is true* if set to true, the mark price will be updated every second, otherwise every 3 seconds |

**Supported exchanges:**
[aster](/exchanges/aster.md#watchmarkprice)
[binance](/exchanges/binance.md#watchmarkprice)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchmarkprice)
[extended](/exchanges/extended.md#watchmarkprice)
[kucoin](/exchanges/kucoin.md#watchmarkprice)
[lighter](/exchanges/lighter.md#watchmarkprice)
[okx](/exchanges/okx.md#watchmarkprice)

---

<a name="watchMarkPrices" id="watchmarkprices"></a>

## watchMarkPrices
watches the mark price for all markets

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.use1sFreq | <code>boolean</code> | No | *default is true* if set to true, the mark price will be updated every second, otherwise every 3 seconds |

**Supported exchanges:**
[aster](/exchanges/aster.md#watchmarkprices)
[binance](/exchanges/binance.md#watchmarkprices)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchmarkprices)
[lighter](/exchanges/lighter.md#watchmarkprices)
[okx](/exchanges/okx.md#watchmarkprices)

---

<a name="watchMyLiquidations" id="watchmyliquidations"></a>

## watchMyLiquidations
watch the private liquidations of a trading pair

**Kind**: instance   
**Returns**: <code>object</code> - an array of [liquidation structures](https://github.com/ccxt/ccxt/wiki/Manual#liquidation-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified CCXT market symbol |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#watchmyliquidations)
[hyperliquid](/exchanges/hyperliquid.md#watchmyliquidations)

---

<a name="watchMyLiquidationsForSymbols" id="watchmyliquidationsforsymbols"></a>

## watchMyLiquidationsForSymbols
watch the private liquidations of a trading pair

**Kind**: instance   
**Returns**: <code>object</code> - an array of [liquidation structures](https://github.com/ccxt/ccxt/wiki/Manual#liquidation-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | list of unified market symbols |
| since | <code>int</code> | No | the earliest time in ms to fetch liquidations for |
| limit | <code>int</code> | No | the maximum number of liquidation structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[binance](/exchanges/binance.md#watchmyliquidationsforsymbols)
[hyperliquid](/exchanges/hyperliquid.md#watchmyliquidationsforsymbols)
[okx](/exchanges/okx.md#watchmyliquidationsforsymbols)

---

<a name="watchMyTrades" id="watchmytrades"></a>

## watchMyTrades
watches information on multiple trades made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market trades were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch trades for |
| limit | <code>int</code> | No | the maximum number of trade structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#watchmytrades)
[apex](/exchanges/apex.md#watchmytrades)
[aster](/exchanges/aster.md#watchmytrades)
[binance](/exchanges/binance.md#watchmytrades)
[bingx](/exchanges/bingx.md#watchmytrades)
[bit2me](/exchanges/bit2me.md#watchmytrades)
[bitfinex](/exchanges/bitfinex.md#watchmytrades)
[bitget](/exchanges/bitget.md#watchmytrades)
[bitopro](/exchanges/bitopro.md#watchmytrades)
[bitvavo](/exchanges/bitvavo.md#watchmytrades)
[bullish](/exchanges/bullish.md#watchmytrades)
[bybit](/exchanges/bybit.md#watchmytrades)
[cex](/exchanges/cex.md#watchmytrades)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchmytrades)
[cryptocom](/exchanges/cryptocom.md#watchmytrades)
[deepcoin](/exchanges/deepcoin.md#watchmytrades)
[deribit](/exchanges/deribit.md#watchmytrades)
[derive](/exchanges/derive.md#watchmytrades)
[extended](/exchanges/extended.md#watchmytrades)
[foxbit](/exchanges/foxbit.md#watchmytrades)
[grvt](/exchanges/grvt.md#watchmytrades)
[hashkey](/exchanges/hashkey.md#watchmytrades)
[hollaex](/exchanges/hollaex.md#watchmytrades)
[htx](/exchanges/htx.md#watchmytrades)
[hyperliquid](/exchanges/hyperliquid.md#watchmytrades)
[kucoin](/exchanges/kucoin.md#watchmytrades)
[lighter](/exchanges/lighter.md#watchmytrades)
[mexc](/exchanges/mexc.md#watchmytrades)
[modetrade](/exchanges/modetrade.md#watchmytrades)
[nado](/exchanges/nado.md#watchmytrades)
[okx](/exchanges/okx.md#watchmytrades)
[onetrading](/exchanges/onetrading.md#watchmytrades)
[pacifica](/exchanges/pacifica.md#watchmytrades)
[phemex](/exchanges/phemex.md#watchmytrades)
[toobit](/exchanges/toobit.md#watchmytrades)
[upbit](/exchanges/upbit.md#watchmytrades)
[weex](/exchanges/weex.md#watchmytrades)
[whitebit](/exchanges/whitebit.md#watchmytrades)
[woo](/exchanges/woo.md#watchmytrades)
[woofipro](/exchanges/woofipro.md#watchmytrades)

---

<a name="watchOHLCV" id="watchohlcv"></a>

## watchOHLCV
watches historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance   
**Returns**: <code>Array&lt;Array&lt;int&gt;&gt;</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch OHLCV data for |
| timeframe | <code>string</code> | Yes | the length of time each candle represents |
| since | <code>int</code> | No | timestamp in ms of the earliest candle to fetch |
| limit | <code>int</code> | No | the maximum amount of candles to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#watchohlcv)
[apex](/exchanges/apex.md#watchohlcv)
[aster](/exchanges/aster.md#watchohlcv)
[backpack](/exchanges/backpack.md#watchohlcv)
[binance](/exchanges/binance.md#watchohlcv)
[bingx](/exchanges/bingx.md#watchohlcv)
[bitfinex](/exchanges/bitfinex.md#watchohlcv)
[bitget](/exchanges/bitget.md#watchohlcv)
[bittrade](/exchanges/bittrade.md#watchohlcv)
[bitvavo](/exchanges/bitvavo.md#watchohlcv)
[blockchaincom](/exchanges/blockchaincom.md#watchohlcv)
[blofin](/exchanges/blofin.md#watchohlcv)
[bybit](/exchanges/bybit.md#watchohlcv)
[cex](/exchanges/cex.md#watchohlcv)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchohlcv)
[cryptocom](/exchanges/cryptocom.md#watchohlcv)
[deepcoin](/exchanges/deepcoin.md#watchohlcv)
[deribit](/exchanges/deribit.md#watchohlcv)
[dydx](/exchanges/dydx.md#watchohlcv)
[extended](/exchanges/extended.md#watchohlcv)
[foxbit](/exchanges/foxbit.md#watchohlcv)
[gemini](/exchanges/gemini.md#watchohlcv)
[grvt](/exchanges/grvt.md#watchohlcv)
[hashkey](/exchanges/hashkey.md#watchohlcv)
[htx](/exchanges/htx.md#watchohlcv)
[hyperliquid](/exchanges/hyperliquid.md#watchohlcv)
[kucoin](/exchanges/kucoin.md#watchohlcv)
[mexc](/exchanges/mexc.md#watchohlcv)
[modetrade](/exchanges/modetrade.md#watchohlcv)
[nado](/exchanges/nado.md#watchohlcv)
[ndax](/exchanges/ndax.md#watchohlcv)
[okx](/exchanges/okx.md#watchohlcv)
[onetrading](/exchanges/onetrading.md#watchohlcv)
[pacifica](/exchanges/pacifica.md#watchohlcv)
[phemex](/exchanges/phemex.md#watchohlcv)
[toobit](/exchanges/toobit.md#watchohlcv)
[upbit](/exchanges/upbit.md#watchohlcv)
[weex](/exchanges/weex.md#watchohlcv)
[whitebit](/exchanges/whitebit.md#watchohlcv)
[woo](/exchanges/woo.md#watchohlcv)
[woofipro](/exchanges/woofipro.md#watchohlcv)

---

<a name="watchOHLCVForSymbols" id="watchohlcvforsymbols"></a>

## watchOHLCVForSymbols
watches historical candlestick data containing the open, high, low, and close price, and the volume of a market

**Kind**: instance   
**Returns**: <code>object</code> - A list of candles ordered as timestamp, open, high, low, close, volume


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbolsAndTimeframes | <code>Array&lt;Array&lt;string&gt;&gt;</code> | Yes | array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']] |
| since | <code>int</code> | No | timestamp in ms of the earliest candle to fetch |
| limit | <code>int</code> | No | the maximum amount of candles to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#watchohlcvforsymbols)
[aster](/exchanges/aster.md#watchohlcvforsymbols)
[backpack](/exchanges/backpack.md#watchohlcvforsymbols)
[binance](/exchanges/binance.md#watchohlcvforsymbols)
[bitvavo](/exchanges/bitvavo.md#watchohlcvforsymbols)
[blofin](/exchanges/blofin.md#watchohlcvforsymbols)
[bybit](/exchanges/bybit.md#watchohlcvforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchohlcvforsymbols)
[deribit](/exchanges/deribit.md#watchohlcvforsymbols)
[grvt](/exchanges/grvt.md#watchohlcvforsymbols)
[nado](/exchanges/nado.md#watchohlcvforsymbols)
[okx](/exchanges/okx.md#watchohlcvforsymbols)
[toobit](/exchanges/toobit.md#watchohlcvforsymbols)
[weex](/exchanges/weex.md#watchohlcvforsymbols)

---

<a name="watchOrderBook" id="watchorderbook"></a>

## watchOrderBook
watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data

**Kind**: instance   
**Returns**: <code>object</code> - an [order book structure](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the order book for |
| limit | <code>int</code> | No | the maximum amount of order book entries to return. |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#watchorderbook)
[apex](/exchanges/apex.md#watchorderbook)
[aster](/exchanges/aster.md#watchorderbook)
[backpack](/exchanges/backpack.md#watchorderbook)
[binance](/exchanges/binance.md#watchorderbook)
[bingx](/exchanges/bingx.md#watchorderbook)
[bit2me](/exchanges/bit2me.md#watchorderbook)
[bitfinex](/exchanges/bitfinex.md#watchorderbook)
[bitget](/exchanges/bitget.md#watchorderbook)
[bithumb](/exchanges/bithumb.md#watchorderbook)
[bitopro](/exchanges/bitopro.md#watchorderbook)
[bittrade](/exchanges/bittrade.md#watchorderbook)
[bitvavo](/exchanges/bitvavo.md#watchorderbook)
[blockchaincom](/exchanges/blockchaincom.md#watchorderbook)
[blofin](/exchanges/blofin.md#watchorderbook)
[bullish](/exchanges/bullish.md#watchorderbook)
[bybit](/exchanges/bybit.md#watchorderbook)
[cex](/exchanges/cex.md#watchorderbook)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchorderbook)
[coincheck](/exchanges/coincheck.md#watchorderbook)
[coinone](/exchanges/coinone.md#watchorderbook)
[cryptocom](/exchanges/cryptocom.md#watchorderbook)
[deepcoin](/exchanges/deepcoin.md#watchorderbook)
[deribit](/exchanges/deribit.md#watchorderbook)
[derive](/exchanges/derive.md#watchorderbook)
[dydx](/exchanges/dydx.md#watchorderbook)
[extended](/exchanges/extended.md#watchorderbook)
[foxbit](/exchanges/foxbit.md#watchorderbook)
[gemini](/exchanges/gemini.md#watchorderbook)
[grvt](/exchanges/grvt.md#watchorderbook)
[hashkey](/exchanges/hashkey.md#watchorderbook)
[hollaex](/exchanges/hollaex.md#watchorderbook)
[htx](/exchanges/htx.md#watchorderbook)
[hyperliquid](/exchanges/hyperliquid.md#watchorderbook)
[independentreserve](/exchanges/independentreserve.md#watchorderbook)
[kucoin](/exchanges/kucoin.md#watchorderbook)
[lighter](/exchanges/lighter.md#watchorderbook)
[luno](/exchanges/luno.md#watchorderbook)
[mexc](/exchanges/mexc.md#watchorderbook)
[modetrade](/exchanges/modetrade.md#watchorderbook)
[nado](/exchanges/nado.md#watchorderbook)
[ndax](/exchanges/ndax.md#watchorderbook)
[okx](/exchanges/okx.md#watchorderbook)
[onetrading](/exchanges/onetrading.md#watchorderbook)
[pacifica](/exchanges/pacifica.md#watchorderbook)
[phemex](/exchanges/phemex.md#watchorderbook)
[toobit](/exchanges/toobit.md#watchorderbook)
[upbit](/exchanges/upbit.md#watchorderbook)
[weex](/exchanges/weex.md#watchorderbook)
[whitebit](/exchanges/whitebit.md#watchorderbook)
[woo](/exchanges/woo.md#watchorderbook)
[woofipro](/exchanges/woofipro.md#watchorderbook)

---

<a name="watchOrderBookForSymbols" id="watchorderbookforsymbols"></a>

## watchOrderBookForSymbols
watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data

**Kind**: instance   
**Returns**: <code>object</code> - an [order book structure](https://docs.ccxt.com/?id=order-book-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified array of symbols |
| limit | <code>int</code> | No | the maximum amount of order book entries to return. |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#watchorderbookforsymbols)
[aster](/exchanges/aster.md#watchorderbookforsymbols)
[backpack](/exchanges/backpack.md#watchorderbookforsymbols)
[binance](/exchanges/binance.md#watchorderbookforsymbols)
[bitget](/exchanges/bitget.md#watchorderbookforsymbols)
[bitvavo](/exchanges/bitvavo.md#watchorderbookforsymbols)
[blofin](/exchanges/blofin.md#watchorderbookforsymbols)
[bybit](/exchanges/bybit.md#watchorderbookforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchorderbookforsymbols)
[cryptocom](/exchanges/cryptocom.md#watchorderbookforsymbols)
[deribit](/exchanges/deribit.md#watchorderbookforsymbols)
[gemini](/exchanges/gemini.md#watchorderbookforsymbols)
[grvt](/exchanges/grvt.md#watchorderbookforsymbols)
[kucoin](/exchanges/kucoin.md#watchorderbookforsymbols)
[nado](/exchanges/nado.md#watchorderbookforsymbols)
[okx](/exchanges/okx.md#watchorderbookforsymbols)
[toobit](/exchanges/toobit.md#watchorderbookforsymbols)
[weex](/exchanges/weex.md#watchorderbookforsymbols)

---

<a name="watchOrders" id="watchorders"></a>

## watchOrders
watches information on multiple orders made by the user

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures](https://docs.ccxt.com/?id=order-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market orders were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#watchorders)
[apex](/exchanges/apex.md#watchorders)
[aster](/exchanges/aster.md#watchorders)
[backpack](/exchanges/backpack.md#watchorders)
[binance](/exchanges/binance.md#watchorders)
[bingx](/exchanges/bingx.md#watchorders)
[bit2me](/exchanges/bit2me.md#watchorders)
[bitfinex](/exchanges/bitfinex.md#watchorders)
[bitget](/exchanges/bitget.md#watchorders)
[bithumb](/exchanges/bithumb.md#watchorders)
[bitvavo](/exchanges/bitvavo.md#watchorders)
[blofin](/exchanges/blofin.md#watchorders)
[bullish](/exchanges/bullish.md#watchorders)
[bybit](/exchanges/bybit.md#watchorders)
[cex](/exchanges/cex.md#watchorders)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchorders)
[cryptocom](/exchanges/cryptocom.md#watchorders)
[deepcoin](/exchanges/deepcoin.md#watchorders)
[deribit](/exchanges/deribit.md#watchorders)
[derive](/exchanges/derive.md#watchorders)
[extended](/exchanges/extended.md#watchorders)
[foxbit](/exchanges/foxbit.md#watchorders)
[grvt](/exchanges/grvt.md#watchorders)
[hashkey](/exchanges/hashkey.md#watchorders)
[hollaex](/exchanges/hollaex.md#watchorders)
[htx](/exchanges/htx.md#watchorders)
[hyperliquid](/exchanges/hyperliquid.md#watchorders)
[kucoin](/exchanges/kucoin.md#watchorders)
[mexc](/exchanges/mexc.md#watchorders)
[modetrade](/exchanges/modetrade.md#watchorders)
[nado](/exchanges/nado.md#watchorders)
[okx](/exchanges/okx.md#watchorders)
[onetrading](/exchanges/onetrading.md#watchorders)
[pacifica](/exchanges/pacifica.md#watchorders)
[phemex](/exchanges/phemex.md#watchorders)
[toobit](/exchanges/toobit.md#watchorders)
[upbit](/exchanges/upbit.md#watchorders)
[weex](/exchanges/weex.md#watchorders)
[whitebit](/exchanges/whitebit.md#watchorders)
[woo](/exchanges/woo.md#watchorders)
[woofipro](/exchanges/woofipro.md#watchorders)

---

<a name="watchOrdersForSymbols" id="watchordersforsymbols"></a>

## watchOrdersForSymbols
watches information on multiple orders made by the user across multiple symbols

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes |  |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of order structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.trigger | <code>boolean</code> | No | set to true for trigger orders |

**Supported exchanges:**
[blofin](/exchanges/blofin.md#watchordersforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchordersforsymbols)

---

<a name="watchPosition" id="watchposition"></a>

## watchPosition
watch open positions for a specific symbol

**Kind**: instance   
**Returns**: <code>object</code> - a [position structure](https://docs.ccxt.com/en/latest/manual.html#position-structure)


| Param | Type | Description |
| --- | --- | --- |
| symbol | <code>string</code>, <code>undefined</code> | unified market symbol |
| params | <code>object</code> | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[kucoin](/exchanges/kucoin.md#watchposition)

---

<a name="watchPositions" id="watchpositions"></a>

## watchPositions
watch all open positions

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [position structure](https://docs.ccxt.com/en/latest/manual.html#position-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | No | list of unified market symbols |
| since | <code>int</code> | No | the earliest time in ms to fetch positions for |
| limit | <code>int</code> | No | the maximum number of positions to retrieve |
| params | <code>object</code> | Yes | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#watchpositions)
[aster](/exchanges/aster.md#watchpositions)
[backpack](/exchanges/backpack.md#watchpositions)
[binance](/exchanges/binance.md#watchpositions)
[bingx](/exchanges/bingx.md#watchpositions)
[bitget](/exchanges/bitget.md#watchpositions)
[blofin](/exchanges/blofin.md#watchpositions)
[bullish](/exchanges/bullish.md#watchpositions)
[bybit](/exchanges/bybit.md#watchpositions)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchpositions)
[cryptocom](/exchanges/cryptocom.md#watchpositions)
[deepcoin](/exchanges/deepcoin.md#watchpositions)
[derive](/exchanges/derive.md#watchpositions)
[extended](/exchanges/extended.md#watchpositions)
[grvt](/exchanges/grvt.md#watchpositions)
[hashkey](/exchanges/hashkey.md#watchpositions)
[htx](/exchanges/htx.md#watchpositions)
[hyperliquid](/exchanges/hyperliquid.md#watchpositions)
[kucoin](/exchanges/kucoin.md#watchpositions)
[modetrade](/exchanges/modetrade.md#watchpositions)
[nado](/exchanges/nado.md#watchpositions)
[okx](/exchanges/okx.md#watchpositions)
[toobit](/exchanges/toobit.md#watchpositions)
[weex](/exchanges/weex.md#watchpositions)
[woo](/exchanges/woo.md#watchpositions)
[woofipro](/exchanges/woofipro.md#watchpositions)

---

<a name="watchTicker" id="watchticker"></a>

## watchTicker
watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#watchticker)
[apex](/exchanges/apex.md#watchticker)
[aster](/exchanges/aster.md#watchticker)
[backpack](/exchanges/backpack.md#watchticker)
[binance](/exchanges/binance.md#watchticker)
[bingx](/exchanges/bingx.md#watchticker)
[bitfinex](/exchanges/bitfinex.md#watchticker)
[bitget](/exchanges/bitget.md#watchticker)
[bithumb](/exchanges/bithumb.md#watchticker)
[bitopro](/exchanges/bitopro.md#watchticker)
[bittrade](/exchanges/bittrade.md#watchticker)
[bitvavo](/exchanges/bitvavo.md#watchticker)
[blockchaincom](/exchanges/blockchaincom.md#watchticker)
[blofin](/exchanges/blofin.md#watchticker)
[bullish](/exchanges/bullish.md#watchticker)
[bybit](/exchanges/bybit.md#watchticker)
[cex](/exchanges/cex.md#watchticker)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchticker)
[coinone](/exchanges/coinone.md#watchticker)
[cryptocom](/exchanges/cryptocom.md#watchticker)
[deepcoin](/exchanges/deepcoin.md#watchticker)
[deribit](/exchanges/deribit.md#watchticker)
[derive](/exchanges/derive.md#watchticker)
[foxbit](/exchanges/foxbit.md#watchticker)
[grvt](/exchanges/grvt.md#watchticker)
[hashkey](/exchanges/hashkey.md#watchticker)
[htx](/exchanges/htx.md#watchticker)
[hyperliquid](/exchanges/hyperliquid.md#watchticker)
[kucoin](/exchanges/kucoin.md#watchticker)
[lighter](/exchanges/lighter.md#watchticker)
[mexc](/exchanges/mexc.md#watchticker)
[modetrade](/exchanges/modetrade.md#watchticker)
[nado](/exchanges/nado.md#watchticker)
[ndax](/exchanges/ndax.md#watchticker)
[okx](/exchanges/okx.md#watchticker)
[onetrading](/exchanges/onetrading.md#watchticker)
[pacifica](/exchanges/pacifica.md#watchticker)
[phemex](/exchanges/phemex.md#watchticker)
[toobit](/exchanges/toobit.md#watchticker)
[upbit](/exchanges/upbit.md#watchticker)
[weex](/exchanges/weex.md#watchticker)
[whitebit](/exchanges/whitebit.md#watchticker)
[woo](/exchanges/woo.md#watchticker)
[woofipro](/exchanges/woofipro.md#watchticker)

---

<a name="watchTickers" id="watchtickers"></a>

## watchTickers
watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list

**Kind**: instance   
**Returns**: <code>object</code> - a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch the ticker for |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#watchtickers)
[aster](/exchanges/aster.md#watchtickers)
[backpack](/exchanges/backpack.md#watchtickers)
[binance](/exchanges/binance.md#watchtickers)
[bitget](/exchanges/bitget.md#watchtickers)
[bithumb](/exchanges/bithumb.md#watchtickers)
[bitvavo](/exchanges/bitvavo.md#watchtickers)
[blofin](/exchanges/blofin.md#watchtickers)
[bybit](/exchanges/bybit.md#watchtickers)
[cex](/exchanges/cex.md#watchtickers)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchtickers)
[cryptocom](/exchanges/cryptocom.md#watchtickers)
[deribit](/exchanges/deribit.md#watchtickers)
[grvt](/exchanges/grvt.md#watchtickers)
[hyperliquid](/exchanges/hyperliquid.md#watchtickers)
[kucoin](/exchanges/kucoin.md#watchtickers)
[lighter](/exchanges/lighter.md#watchtickers)
[mexc](/exchanges/mexc.md#watchtickers)
[modetrade](/exchanges/modetrade.md#watchtickers)
[nado](/exchanges/nado.md#watchtickers)
[okx](/exchanges/okx.md#watchtickers)
[onetrading](/exchanges/onetrading.md#watchtickers)
[pacifica](/exchanges/pacifica.md#watchtickers)
[phemex](/exchanges/phemex.md#watchtickers)
[toobit](/exchanges/toobit.md#watchtickers)
[upbit](/exchanges/upbit.md#watchtickers)
[weex](/exchanges/weex.md#watchtickers)
[whitebit](/exchanges/whitebit.md#watchtickers)
[woo](/exchanges/woo.md#watchtickers)
[woofipro](/exchanges/woofipro.md#watchtickers)

---

<a name="watchTrades" id="watchtrades"></a>

## watchTrades
watches information on multiple trades made in a market

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbol | <code>string</code> | Yes | unified market symbol of the market trades were made in |
| since | <code>int</code> | No | the earliest time in ms to fetch orders for |
| limit | <code>int</code> | No | the maximum number of trade structures to retrieve |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#watchtrades)
[apex](/exchanges/apex.md#watchtrades)
[aster](/exchanges/aster.md#watchtrades)
[backpack](/exchanges/backpack.md#watchtrades)
[binance](/exchanges/binance.md#watchtrades)
[bingx](/exchanges/bingx.md#watchtrades)
[bit2me](/exchanges/bit2me.md#watchtrades)
[bitfinex](/exchanges/bitfinex.md#watchtrades)
[bitget](/exchanges/bitget.md#watchtrades)
[bithumb](/exchanges/bithumb.md#watchtrades)
[bitopro](/exchanges/bitopro.md#watchtrades)
[bittrade](/exchanges/bittrade.md#watchtrades)
[bitvavo](/exchanges/bitvavo.md#watchtrades)
[blockchaincom](/exchanges/blockchaincom.md#watchtrades)
[blofin](/exchanges/blofin.md#watchtrades)
[bullish](/exchanges/bullish.md#watchtrades)
[bybit](/exchanges/bybit.md#watchtrades)
[cex](/exchanges/cex.md#watchtrades)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchtrades)
[coincheck](/exchanges/coincheck.md#watchtrades)
[coinone](/exchanges/coinone.md#watchtrades)
[cryptocom](/exchanges/cryptocom.md#watchtrades)
[deepcoin](/exchanges/deepcoin.md#watchtrades)
[deribit](/exchanges/deribit.md#watchtrades)
[derive](/exchanges/derive.md#watchtrades)
[dydx](/exchanges/dydx.md#watchtrades)
[extended](/exchanges/extended.md#watchtrades)
[foxbit](/exchanges/foxbit.md#watchtrades)
[gemini](/exchanges/gemini.md#watchtrades)
[grvt](/exchanges/grvt.md#watchtrades)
[hashkey](/exchanges/hashkey.md#watchtrades)
[hollaex](/exchanges/hollaex.md#watchtrades)
[htx](/exchanges/htx.md#watchtrades)
[hyperliquid](/exchanges/hyperliquid.md#watchtrades)
[independentreserve](/exchanges/independentreserve.md#watchtrades)
[kucoin](/exchanges/kucoin.md#watchtrades)
[lighter](/exchanges/lighter.md#watchtrades)
[luno](/exchanges/luno.md#watchtrades)
[mexc](/exchanges/mexc.md#watchtrades)
[modetrade](/exchanges/modetrade.md#watchtrades)
[nado](/exchanges/nado.md#watchtrades)
[ndax](/exchanges/ndax.md#watchtrades)
[okx](/exchanges/okx.md#watchtrades)
[pacifica](/exchanges/pacifica.md#watchtrades)
[phemex](/exchanges/phemex.md#watchtrades)
[toobit](/exchanges/toobit.md#watchtrades)
[upbit](/exchanges/upbit.md#watchtrades)
[weex](/exchanges/weex.md#watchtrades)
[whitebit](/exchanges/whitebit.md#watchtrades)
[woo](/exchanges/woo.md#watchtrades)
[woofipro](/exchanges/woofipro.md#watchtrades)

---

<a name="watchTradesForSymbols" id="watchtradesforsymbols"></a>

## watchTradesForSymbols
get the list of most recent trades for a list of symbols

**Kind**: instance   
**Returns**: <code>Array&lt;object&gt;</code> - a list of [trade structures](https://docs.ccxt.com/?id=public-trades)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| symbols | <code>Array&lt;string&gt;</code> | Yes | unified symbol of the market to fetch trades for |
| since | <code>int</code> | No | timestamp in ms of the earliest trade to fetch |
| limit | <code>int</code> | No | the maximum amount of trades to fetch |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |

**Supported exchanges:**
[apex](/exchanges/apex.md#watchtradesforsymbols)
[aster](/exchanges/aster.md#watchtradesforsymbols)
[backpack](/exchanges/backpack.md#watchtradesforsymbols)
[binance](/exchanges/binance.md#watchtradesforsymbols)
[bitget](/exchanges/bitget.md#watchtradesforsymbols)
[bitvavo](/exchanges/bitvavo.md#watchtradesforsymbols)
[blofin](/exchanges/blofin.md#watchtradesforsymbols)
[bybit](/exchanges/bybit.md#watchtradesforsymbols)
[coinbaseinternational](/exchanges/coinbaseinternational.md#watchtradesforsymbols)
[cryptocom](/exchanges/cryptocom.md#watchtradesforsymbols)
[deribit](/exchanges/deribit.md#watchtradesforsymbols)
[gemini](/exchanges/gemini.md#watchtradesforsymbols)
[grvt](/exchanges/grvt.md#watchtradesforsymbols)
[kucoin](/exchanges/kucoin.md#watchtradesforsymbols)
[nado](/exchanges/nado.md#watchtradesforsymbols)
[okx](/exchanges/okx.md#watchtradesforsymbols)
[toobit](/exchanges/toobit.md#watchtradesforsymbols)
[upbit](/exchanges/upbit.md#watchtradesforsymbols)
[weex](/exchanges/weex.md#watchtradesforsymbols)

---

<a name="withdraw" id="withdraw"></a>

## withdraw
make a withdrawal

**Kind**: instance   
**Returns**: <code>object</code> - a [transaction structure](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | the amount to withdraw |
| address | <code>string</code> | Yes | the address to withdraw to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.tag | <code>string</code> | No | memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies'] |

**Supported exchanges:**
[alpaca](/exchanges/alpaca.md#withdraw)
[aster](/exchanges/aster.md#withdraw)
[backpack](/exchanges/backpack.md#withdraw)
[bigone](/exchanges/bigone.md#withdraw)
[binance](/exchanges/binance.md#withdraw)
[bingx](/exchanges/bingx.md#withdraw)
[bitbank](/exchanges/bitbank.md#withdraw)
[bitfinex](/exchanges/bitfinex.md#withdraw)
[bitflyer](/exchanges/bitflyer.md#withdraw)
[bitget](/exchanges/bitget.md#withdraw)
[bithumb](/exchanges/bithumb.md#withdraw)
[bitopro](/exchanges/bitopro.md#withdraw)
[bitrue](/exchanges/bitrue.md#withdraw)
[bitso](/exchanges/bitso.md#withdraw)
[bitstamp](/exchanges/bitstamp.md#withdraw)
[bittrade](/exchanges/bittrade.md#withdraw)
[bitvavo](/exchanges/bitvavo.md#withdraw)
[blockchaincom](/exchanges/blockchaincom.md#withdraw)
[blofin](/exchanges/blofin.md#withdraw)
[btcmarkets](/exchanges/btcmarkets.md#withdraw)
[bullish](/exchanges/bullish.md#withdraw)
[bybit](/exchanges/bybit.md#withdraw)
[coinbase](/exchanges/coinbase.md#withdraw)
[coinbaseexchange](/exchanges/coinbaseexchange.md#withdraw)
[coinmate](/exchanges/coinmate.md#withdraw)
[coinsph](/exchanges/coinsph.md#withdraw)
[cryptocom](/exchanges/cryptocom.md#withdraw)
[deribit](/exchanges/deribit.md#withdraw)
[derive](/exchanges/derive.md#withdraw)
[digifinex](/exchanges/digifinex.md#withdraw)
[dydx](/exchanges/dydx.md#withdraw)
[extended](/exchanges/extended.md#withdraw)
[foxbit](/exchanges/foxbit.md#withdraw)
[gate](/exchanges/gate.md#withdraw)
[gemini](/exchanges/gemini.md#withdraw)
[grvt](/exchanges/grvt.md#withdraw)
[hashkey](/exchanges/hashkey.md#withdraw)
[hibachi](/exchanges/hibachi.md#withdraw)
[hitbtc](/exchanges/hitbtc.md#withdraw)
[hollaex](/exchanges/hollaex.md#withdraw)
[htx](/exchanges/htx.md#withdraw)
[hyperliquid](/exchanges/hyperliquid.md#withdraw)
[independentreserve](/exchanges/independentreserve.md#withdraw)
[indodax](/exchanges/indodax.md#withdraw)
[kraken](/exchanges/kraken.md#withdraw)
[kucoin](/exchanges/kucoin.md#withdraw)
[lbank](/exchanges/lbank.md#withdraw)
[lighter](/exchanges/lighter.md#withdraw)
[mercado](/exchanges/mercado.md#withdraw)
[mexc](/exchanges/mexc.md#withdraw)
[modetrade](/exchanges/modetrade.md#withdraw)
[ndax](/exchanges/ndax.md#withdraw)
[okx](/exchanges/okx.md#withdraw)
[pacifica](/exchanges/pacifica.md#withdraw)
[phemex](/exchanges/phemex.md#withdraw)
[poloniex](/exchanges/poloniex.md#withdraw)
[polymarket](/exchanges/polymarket.md#withdraw)
[tokocrypto](/exchanges/tokocrypto.md#withdraw)
[toobit](/exchanges/toobit.md#withdraw)
[upbit](/exchanges/upbit.md#withdraw)
[whitebit](/exchanges/whitebit.md#withdraw)
[woo](/exchanges/woo.md#withdraw)
[woofipro](/exchanges/woofipro.md#withdraw)
[xt](/exchanges/xt.md#withdraw)
[zaif](/exchanges/zaif.md#withdraw)

---

<a name="withdrawWs" id="withdrawws"></a>

## withdrawWs
make a withdrawal

**Kind**: instance   
**Returns**: <code>object</code> - a [transaction structure](https://docs.ccxt.com/?id=transaction-structure)


| Param | Type | Required | Description |
| --- | --- | --- | --- |
| code | <code>string</code> | Yes | unified currency code |
| amount | <code>float</code> | Yes | the amount to withdraw |
| address | <code>string</code> | Yes | the address to withdraw to |
| params | <code>object</code> | No | extra parameters specific to the exchange API endpoint |
| params.tag | <code>string</code> | No | memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies'] |

**Supported exchanges:**
[bitvavo](/exchanges/bitvavo.md#withdrawws)
