'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var sha2_js = require('@noble/hashes/sha2.js');
var coinspot$1 = require('./abstract/coinspot.js');
var errors = require('./base/errors.js');
var number = require('./base/functions/number.js');
var Precise = require('./base/Precise.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
/**
 * @class coinspot
 * @augments Exchange
 */
class coinspot extends coinspot$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'id': 'coinspot',
            'name': 'CoinSpot',
            'countries': ['AU'], // Australia
            'rateLimit': 1000,
            'pro': false,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'addMargin': false,
                'borrowCrossMargin': false,
                'borrowIsolatedMargin': false,
                'borrowMargin': false,
                'cancelOrder': true,
                'closeAllPositions': false,
                'closePosition': false,
                'createMarketOrder': false,
                'createOrder': true,
                'createOrderWithTakeProfitAndStopLoss': false,
                'createOrderWithTakeProfitAndStopLossWs': false,
                'createPostOnlyOrder': false,
                'createReduceOnlyOrder': false,
                'createStopLimitOrder': false,
                'createStopMarketOrder': false,
                'createStopOrder': false,
                'fetchBalance': true,
                'fetchBorrowInterest': false,
                'fetchBorrowRate': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchBorrowRates': false,
                'fetchBorrowRatesPerSymbol': false,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchFundingHistory': false,
                'fetchFundingInterval': false,
                'fetchFundingIntervals': false,
                'fetchFundingRate': false,
                'fetchFundingRateHistory': false,
                'fetchFundingRates': false,
                'fetchGreeks': false,
                'fetchIndexOHLCV': false,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchIsolatedPositions': false,
                'fetchLeverage': false,
                'fetchLeverages': false,
                'fetchLeverageTiers': false,
                'fetchLiquidations': false,
                'fetchLongShortRatio': false,
                'fetchLongShortRatioHistory': false,
                'fetchMarginAdjustmentHistory': false,
                'fetchMarginMode': false,
                'fetchMarginModes': false,
                'fetchMarketLeverageTiers': false,
                'fetchMarkOHLCV': false,
                'fetchMarkPrices': false,
                'fetchMyLiquidations': false,
                'fetchMySettlementHistory': false,
                'fetchMyTrades': true,
                'fetchOpenInterest': false,
                'fetchOpenInterestHistory': false,
                'fetchOpenInterests': false,
                'fetchOption': false,
                'fetchOptionChain': false,
                'fetchOrderBook': true,
                'fetchPosition': false,
                'fetchPositionHistory': false,
                'fetchPositionMode': false,
                'fetchPositions': false,
                'fetchPositionsForSymbol': false,
                'fetchPositionsHistory': false,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchSettlementHistory': false,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTrades': true,
                'fetchTradingFee': false,
                'fetchTradingFees': false,
                'fetchVolatilityHistory': false,
                'reduceMargin': false,
                'repayCrossMargin': false,
                'repayIsolatedMargin': false,
                'repayMargin': false,
                'setLeverage': false,
                'setMargin': false,
                'setMarginMode': false,
                'setPositionMode': false,
                'ws': false,
            },
            'urls': {
                'logo': 'https://user-images.githubusercontent.com/1294454/28208429-3cacdf9a-6896-11e7-854e-4c79a772a30f.jpg',
                'api': {
                    'public': 'https://www.coinspot.com.au/pubapi',
                    'private': 'https://www.coinspot.com.au/api',
                },
                'www': 'https://www.coinspot.com.au',
                'doc': 'https://www.coinspot.com.au/api',
                'referral': 'https://www.coinspot.com.au/register?code=PJURCU',
            },
            'api': {
                'public': {
                    'get': {
                        'latest': { 'cost': 1 },
                    },
                },
                'private': {
                    'post': {
                        'orders': { 'cost': 1 },
                        'orders/history': { 'cost': 1 },
                        'my/coin/deposit': { 'cost': 1 },
                        'my/coin/send': { 'cost': 1 },
                        'quote/buy': { 'cost': 1 },
                        'quote/sell': { 'cost': 1 },
                        'my/balances': { 'cost': 1 },
                        'my/orders': { 'cost': 1 },
                        'my/buy': { 'cost': 1 },
                        'my/sell': { 'cost': 1 },
                        'my/buy/cancel': { 'cost': 1 },
                        'my/sell/cancel': { 'cost': 1 },
                        'ro/my/balances': { 'cost': 1 },
                        'ro/my/balances/{cointype}': { 'cost': 1 },
                        'ro/my/deposits': { 'cost': 1 },
                        'ro/my/withdrawals': { 'cost': 1 },
                        'ro/my/transactions': { 'cost': 1 },
                        'ro/my/transactions/{cointype}': { 'cost': 1 },
                        'ro/my/transactions/open': { 'cost': 1 },
                        'ro/my/transactions/{cointype}/open': { 'cost': 1 },
                        'ro/my/sendreceive': { 'cost': 1 },
                        'ro/my/affiliatepayments': { 'cost': 1 },
                        'ro/my/referralpayments': { 'cost': 1 },
                    },
                },
                'v2': {
                    'public': {
                        'get': {
                            'latest': { 'cost': 1 },
                            'latest/{cointype}': { 'cost': 1 },
                            'latest/{cointype}/{markettype}': { 'cost': 1 },
                            'buyprice/{cointype}': { 'cost': 1 },
                            'buyprice/{cointype}/{markettype}': { 'cost': 1 },
                            'sellprice/{cointype}': { 'cost': 1 },
                            'sellprice/{cointype}/{markettype}': { 'cost': 1 },
                            'orders/open/{cointype}': { 'cost': 1 },
                            'orders/open/{cointype}/{markettype}': { 'cost': 1 },
                            'orders/completed/{cointype}': { 'cost': 1 },
                            'orders/completed/{cointype}/{markettype}': { 'cost': 1 },
                            'orders/summary/completed/{cointype}': { 'cost': 1 },
                            'orders/summary/completed/{cointype}/{markettype}': { 'cost': 1 },
                        },
                    },
                    'private': {
                        'post': {
                            'status': { 'cost': 1 },
                            'my/coin/deposit': { 'cost': 1 },
                            'quote/buy/now': { 'cost': 1 },
                            'quote/sell/now': { 'cost': 1 },
                            'quote/swap/now': { 'cost': 1 },
                            'my/buy': { 'cost': 1 },
                            'my/buy/edit': { 'cost': 1 },
                            'my/sell': { 'cost': 1 },
                            'my/sell/edit': { 'cost': 1 },
                            'my/buy/now': { 'cost': 1 },
                            'my/buy/now/coinlist': { 'cost': 1 },
                            'my/sell/now': { 'cost': 1 },
                            'my/sell/now/coinlist': { 'cost': 1 },
                            'my/swap/now': { 'cost': 1 },
                            'my/buy/cancel': { 'cost': 1 },
                            'my/buy/cancel/all': { 'cost': 1 },
                            'my/sell/cancel': { 'cost': 1 },
                            'my/sell/cancel/all': { 'cost': 1 },
                            'my/coin/withdraw/senddetails': { 'cost': 1 },
                            'my/coin/withdraw/send': { 'cost': 1 },
                            'my/coin/withdraw/send/async': { 'cost': 1 },
                            'my/coin/withdraw/send/status': { 'cost': 1 },
                            'ro/status': { 'cost': 1 },
                            'ro/orders/market/open': { 'cost': 1 },
                            'ro/orders/market/completed': { 'cost': 1 },
                            'ro/my/balances': { 'cost': 1 },
                            'ro/my/balance/{cointype}': { 'cost': 1 },
                            'ro/my/orders/market/open': { 'cost': 1 },
                            'ro/my/orders/limit/open': { 'cost': 1 },
                            'ro/my/orders/completed': { 'cost': 1 },
                            'ro/my/orders/market/completed': { 'cost': 1 },
                            'ro/my/sendreceive': { 'cost': 1 },
                            'ro/my/deposits': { 'cost': 1 },
                            'ro/my/withdrawals': { 'cost': 1 },
                            'ro/my/affiliatepayments': { 'cost': 1 },
                            'ro/my/referralpayments': { 'cost': 1 },
                        },
                    },
                },
            },
            'markets': {
                'BTC/AUD': this.safeMarketStructure({ 'id': 'btc', 'symbol': 'BTC/AUD', 'base': 'BTC', 'quote': 'AUD', 'baseId': 'btc', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'BTC/USDT': this.safeMarketStructure({ 'id': 'btc', 'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT', 'baseId': 'btc', 'quoteId': 'usdt', 'type': 'spot', 'spot': true }),
                'USDT/AUD': this.safeMarketStructure({ 'id': 'usdt', 'symbol': 'USDT/AUD', 'base': 'USDT', 'quote': 'AUD', 'baseId': 'usdt', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'ETH/AUD': this.safeMarketStructure({ 'id': 'eth', 'symbol': 'ETH/AUD', 'base': 'ETH', 'quote': 'AUD', 'baseId': 'eth', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'ADA/AUD': this.safeMarketStructure({ 'id': 'ada', 'symbol': 'ADA/AUD', 'base': 'ADA', 'quote': 'AUD', 'baseId': 'ada', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'SOL/AUD': this.safeMarketStructure({ 'id': 'sol', 'symbol': 'SOL/AUD', 'base': 'SOL', 'quote': 'AUD', 'baseId': 'sol', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'XRP/AUD': this.safeMarketStructure({ 'id': 'xrp', 'symbol': 'XRP/AUD', 'base': 'XRP', 'quote': 'AUD', 'baseId': 'xrp', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'DOGE/AUD': this.safeMarketStructure({ 'id': 'doge', 'symbol': 'DOGE/AUD', 'base': 'DOGE', 'quote': 'AUD', 'baseId': 'doge', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'LTC/AUD': this.safeMarketStructure({ 'id': 'ltc', 'symbol': 'LTC/AUD', 'base': 'LTC', 'quote': 'AUD', 'baseId': 'ltc', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'XLM/AUD': this.safeMarketStructure({ 'id': 'xlm', 'symbol': 'XLM/AUD', 'base': 'XLM', 'quote': 'AUD', 'baseId': 'xlm', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'TRX/AUD': this.safeMarketStructure({ 'id': 'trx', 'symbol': 'TRX/AUD', 'base': 'TRX', 'quote': 'AUD', 'baseId': 'trx', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'EOS/AUD': this.safeMarketStructure({ 'id': 'eos', 'symbol': 'EOS/AUD', 'base': 'EOS', 'quote': 'AUD', 'baseId': 'eos', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'A/AUD': this.safeMarketStructure({ 'id': 'eos', 'symbol': 'A/AUD', 'base': 'A', 'quote': 'AUD', 'baseId': 'eos', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'NEO/AUD': this.safeMarketStructure({ 'id': 'neo', 'symbol': 'NEO/AUD', 'base': 'NEO', 'quote': 'AUD', 'baseId': 'ans', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'POWR/AUD': this.safeMarketStructure({ 'id': 'powr', 'symbol': 'POWR/AUD', 'base': 'POWR', 'quote': 'AUD', 'baseId': 'powr', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'GAS/AUD': this.safeMarketStructure({ 'id': 'gas', 'symbol': 'GAS/AUD', 'base': 'GAS', 'quote': 'AUD', 'baseId': 'gas', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
                'RHOC/AUD': this.safeMarketStructure({ 'id': 'rhoc', 'symbol': 'RHOC/AUD', 'base': 'RHOC', 'quote': 'AUD', 'baseId': 'rhoc', 'quoteId': 'aud', 'type': 'spot', 'spot': true }),
            },
            'commonCurrencies': {
                'DRK': 'DASH',
            },
            'options': {
                'fetchBalance': 'privatePostMyBalances',
            },
            'features': {
                'spot': {
                    'sandbox': false,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'IOC': false,
                            'FOK': false,
                            'PO': false,
                            'GTD': false,
                        },
                        'hedged': false,
                        'trailing': false,
                        'leverage': false,
                        'marketBuyByCost': false,
                        'marketBuyRequiresPrice': false,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': undefined,
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': undefined,
                        'daysBack': 100000,
                        'untilDays': 100000, // todo implement
                        'symbolRequired': false,
                    },
                    'fetchOrder': undefined,
                    'fetchOpenOrders': undefined, // todo implement
                    'fetchOrders': undefined,
                    'fetchClosedOrders': undefined, // todo implement
                    'fetchOHLCV': undefined,
                },
                'swap': {
                    'linear': undefined,
                    'inverse': undefined,
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
            'precisionMode': number.TICK_SIZE,
        });
    }
    parseBalance(response) {
        const result = { 'info': response };
        const rows = this.safeListN(response, ['balance', 'balances'], []);
        const numRows = rows.length;
        if (numRows > 0) {
            for (let i = 0; i < numRows; i++) {
                const currencies = this.safeDict(rows, i, {});
                const currencyIdsList = Object.keys(currencies);
                for (let j = 0; j < currencyIdsList.length; j++) {
                    const currencyId = currencyIdsList[j];
                    const balance = this.safeDict(currencies, currencyId);
                    const code = this.safeCurrencyCode(currencyId);
                    const account = this.account();
                    account['total'] = this.safeString(balance, 'balance');
                    if (code !== undefined) {
                        result[code] = account;
                    }
                }
            }
        }
        else {
            const balancesDict = this.safeDictN(response, ['balance', 'balances'], {});
            const currencyIdsMap = Object.keys(balancesDict);
            for (let i = 0; i < currencyIdsMap.length; i++) {
                const currencyId = currencyIdsMap[i];
                const code = this.safeCurrencyCode(currencyId);
                const account = this.account();
                account['total'] = this.safeString(balancesDict, currencyId);
                if (code !== undefined) {
                    result[code] = account;
                }
            }
        }
        return this.safeBalance(result);
    }
    /**
     * @method
     * @name coinspot#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://www.coinspot.com.au/api#listmybalance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    async fetchBalance(params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const method = this.safeString(this.options, 'fetchBalance', 'privatePostMyBalances');
        //
        // read-write api keys
        //
        //     ...
        //
        // read-only api keys
        //
        //     {
        //         "status":"ok",
        //         "balances":[
        //             {
        //                 "LTC":{"balance":0.1,"audbalance":16.59,"rate":165.95}
        //             }
        //         ]
        //     }
        //
        if ((method === 'private_post_ro_my_balances') || (method === 'privatePostRoMyBalances')) {
            const readOnly = await this.privatePostRoMyBalances(params);
            return this.parseBalance(readOnly);
        }
        const response = await this.privatePostMyBalances(params);
        return this.parseBalance(response);
    }
    /**
     * @method
     * @name coinspot#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://www.coinspot.com.au/api#listopenorders
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async fetchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'cointype': market['id'],
        };
        const orderbook = await this.privatePostOrders(this.extend(request, params));
        return this.parseOrderBook(orderbook, market['symbol'], undefined, 'buyorders', 'sellorders', 'rate', 'amount');
    }
    parseTicker(ticker, market = undefined) {
        //
        //     {
        //         "btc":{
        //             "bid":"51970",
        //             "ask":"53000",
        //             "last":"52806.47"
        //         }
        //     }
        //
        const symbol = this.safeSymbol(undefined, market);
        const last = this.safeString(ticker, 'last');
        return this.safeTicker({
            'symbol': symbol,
            'timestamp': undefined,
            'datetime': undefined,
            'high': undefined,
            'low': undefined,
            'bid': this.safeString(ticker, 'bid'),
            'bidVolume': undefined,
            'ask': this.safeString(ticker, 'ask'),
            'askVolume': undefined,
            'vwap': undefined,
            'open': undefined,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'info': ticker,
        }, market);
    }
    /**
     * @method
     * @name coinspot#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://www.coinspot.com.au/api#latestprices
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const response = await this.publicGetLatest(params);
        let id = this.safeString(market, 'id', '');
        id = id.toLowerCase();
        const prices = this.safeDict(response, 'prices', {});
        //
        //     {
        //         "status":"ok",
        //         "prices":{
        //             "btc":{
        //                 "bid":"52732.47000022",
        //                 "ask":"53268.0699976",
        //                 "last":"53284.03"
        //             }
        //         }
        //     }
        //
        const ticker = this.safeDict(prices, id, {});
        return this.parseTicker(ticker, market);
    }
    /**
     * @method
     * @name coinspot#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://www.coinspot.com.au/api#latestprices
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const response = await this.publicGetLatest(params);
        //
        //    {
        //        "status": "ok",
        //        "prices":   {
        //            "btc":   {
        //                "bid": "25050",
        //                "ask": "25370",
        //                "last": "25234"
        //            },
        //            "ltc":   {
        //                "bid": "79.39192993",
        //                "ask": "87.98",
        //                "last": "87.95"
        //            }
        //        }
        //    }
        //
        const result = {};
        const prices = this.safeDict(response, 'prices', {});
        const ids = Object.keys(prices);
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const market = this.safeMarket(id);
            if (market['spot']) {
                const symbol = this.safeString(market, 'symbol', '');
                result[symbol] = this.parseTicker(this.safeDict(prices, id, {}), market);
            }
        }
        return this.filterByArrayTickers(result, 'symbol', symbols);
    }
    /**
     * @method
     * @name coinspot#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://www.coinspot.com.au/api#orderhistory
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async fetchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'cointype': market['id'],
        };
        const response = await this.privatePostOrdersHistory(this.extend(request, params));
        //
        //     {
        //         "status":"ok",
        //         "orders":[
        //             {"amount":0.00102091,"rate":21549.09999991,"total":21.99969168,"coin":"BTC","solddate":1604890646143,"market":"BTC/AUD"},
        //         ],
        //     }
        //
        const trades = this.safeList(response, 'orders', []);
        return this.parseTrades(trades, market, since, limit);
    }
    /**
     * @method
     * @name coinspot#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://www.coinspot.com.au/api#rotransaction
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async fetchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const request = {};
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        if (since !== undefined) {
            request['startdate'] = this.yyyymmdd(since);
        }
        const response = await this.privatePostRoMyTransactions(this.extend(request, params));
        //  {
        //      "status": "ok",
        //      "buyorders": [
        //          {
        //              "otc": false,
        //              "market": "ALGO/AUD",
        //              "amount": 386.95197925,
        //              "created": "2022-10-20T09:56:44.502Z",
        //              "audfeeExGst": 1.80018002,
        //              "audGst": 0.180018,
        //              "audtotal": 200
        //          },
        //      ],
        //      "sellorders": [
        //          {
        //              "otc": false,
        //              "market": "SOLO/ALGO",
        //              "amount": 154.52345614,
        //              "total": 115.78858204658796,
        //              "created": "2022-04-16T09:36:43.698Z",
        //              "audfeeExGst": 1.08995731,
        //              "audGst": 0.10899573,
        //              "audtotal": 118.7
        //          },
        //      ]
        // }
        const buyTrades = this.safeList(response, 'buyorders', []);
        for (let i = 0; i < buyTrades.length; i++) {
            const buyTrade = buyTrades[i];
            buyTrade['side'] = 'buy';
            buyTrades[i] = buyTrade;
        }
        const sellTrades = this.safeList(response, 'sellorders', []);
        for (let i = 0; i < sellTrades.length; i++) {
            const sellTrade = sellTrades[i];
            sellTrade['side'] = 'sell';
            sellTrades[i] = sellTrade;
        }
        const trades = this.arrayConcat(buyTrades, sellTrades);
        return this.parseTrades(trades, market, since, limit);
    }
    parseTrade(trade, market = undefined) {
        //
        // public fetchTrades
        //
        //     {
        //         "amount":0.00102091,
        //         "rate":21549.09999991,
        //         "total":21.99969168,
        //         "coin":"BTC",
        //         "solddate":1604890646143,
        //         "market":"BTC/AUD"
        //     }
        //
        // private fetchMyTrades
        //     {
        //       "otc": false,
        //       "market": "ALGO/AUD",
        //       "amount": 386.95197925,
        //       "created": "2022-10-20T09:56:44.502Z",
        //       "audfeeExGst": 1.80018002,
        //       "audGst": 0.180018,
        //       "audtotal": 200,
        //       "total": 200,
        //       "side": "buy",
        //       "price": 0.5168600000125209
        //     }
        let timestamp = undefined;
        let priceString = undefined;
        let fee = undefined;
        const audTotal = this.safeString(trade, 'audtotal');
        const costString = this.safeString(trade, 'total', audTotal);
        const side = this.safeString(trade, 'side');
        const amountString = this.safeString(trade, 'amount');
        const marketId = this.safeString(trade, 'market');
        const symbol = this.safeSymbol(marketId, market, '/');
        const solddate = this.safeInteger(trade, 'solddate');
        if (solddate !== undefined) {
            priceString = this.safeString(trade, 'rate');
            timestamp = solddate;
        }
        else {
            priceString = Precise["default"].stringDiv(costString, amountString);
            const createdString = this.safeString(trade, 'created');
            timestamp = this.parse8601(createdString);
            const audfeeExGst = this.safeString(trade, 'audfeeExGst');
            const audGst = this.safeString(trade, 'audGst');
            // The transaction fee which consumers pay is inclusive of GST by default
            const feeCost = Precise["default"].stringAdd(audfeeExGst, audGst);
            const feeCurrencyId = 'AUD';
            fee = {
                'cost': this.parseNumber(feeCost),
                'currency': this.safeCurrencyCode(feeCurrencyId),
            };
        }
        return this.safeTrade({
            'info': trade,
            'id': undefined,
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'order': undefined,
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': this.parseNumber(priceString),
            'amount': this.parseNumber(amountString),
            'cost': this.parseNumber(costString),
            'fee': fee,
        }, market);
    }
    /**
     * @method
     * @name coinspot#createOrder
     * @description create a trade order
     * @see https://www.coinspot.com.au/api#placebuyorder
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type must be 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async createOrder(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkRequiredArgument('createOrder', side, 'side');
        const sideUpper = side.toUpperCase();
        if (type === 'market') {
            throw new errors.ExchangeError(this.id + ' createOrder() allows limit orders only');
        }
        const market = this.market(symbol);
        const request = {
            'cointype': market['id'],
            'amount': amount,
            'rate': price,
        };
        //
        // status - ok, error
        //
        if (sideUpper === 'BUY') {
            const buyResponse = await this.privatePostMyBuy(this.extend(request, params));
            return this.safeOrder({ 'info': buyResponse });
        }
        else if (sideUpper === 'SELL') {
            const sellResponse = await this.privatePostMySell(this.extend(request, params));
            return this.safeOrder({ 'info': sellResponse });
        }
        throw new errors.NotSupported(this.id + ' createOrder only support buy/sell side');
    }
    /**
     * @method
     * @name coinspot#cancelOrder
     * @description cancels an open order
     * @see https://www.coinspot.com.au/api#cancelbuyorder
     * @see https://www.coinspot.com.au/api#cancelsellorder
     * @param {string} id order id
     * @param {string} symbol not used by cancelOrder ()
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrder(id, symbol = undefined, params = {}) {
        const side = this.safeString(params, 'side');
        if (side !== 'buy' && side !== 'sell') {
            throw new errors.ArgumentsRequired(this.id + ' cancelOrder() requires a side parameter, "buy" or "sell"');
        }
        const paramsOmitted = this.omit(params, 'side');
        const request = {
            'id': id,
        };
        //
        // status - ok, error
        //
        if (side === 'buy') {
            const buyResponse = await this.privatePostMyBuyCancel(this.extend(request, paramsOmitted));
            return this.safeOrder({ 'info': buyResponse });
        }
        const sellResponse = await this.privatePostMySellCancel(this.extend(request, paramsOmitted));
        return this.safeOrder({ 'info': sellResponse });
    }
    handleErrors(code, reason, url, method, headers, body, response, requestHeaders, requestBody) {
        if (response === undefined) {
            return undefined; // fallback to default error handler
        }
        const status = this.safeString(response, 'status');
        if (status === 'error') {
            const feedback = this.id + ' ' + this.json(response);
            throw new errors.ExchangeError(feedback);
        }
        return undefined;
    }
    nonce() {
        // the venue accepts any strictly-increasing integer, so use milliseconds: with the second-resolution base nonce a burst of N calls would leave incrementingNonce N seconds ahead of the clock
        return this.milliseconds();
    }
    sign(path, api = ['public'], method = 'GET', params = {}) {
        let requestHeaders = undefined;
        let requestBody = undefined;
        const apiLength = api.length;
        const isVersionedApi = apiLength > 1;
        let accessType = api[0];
        if (isVersionedApi) {
            accessType = api[1];
        }
        const endpoint = '/' + this.implodeParams(path, params);
        let fullPath = endpoint;
        if (isVersionedApi) {
            fullPath = '/' + api[0] + endpoint;
        }
        const apiUrl = this.safeString(this.urls['api'], accessType);
        if (apiUrl === undefined) {
            throw new errors.ExchangeError(this.id + ' sign() has no API URL for this endpoint');
        }
        const url = apiUrl + fullPath;
        if (accessType === 'private') {
            this.checkRequiredCredentials();
            // coinspot requires an increasing nonce
            const nonce = this.incrementingNonce();
            requestBody = this.json(this.extend({ 'nonce': nonce }, params));
            requestHeaders = {
                'Content-Type': 'application/json',
                'key': this.apiKey,
                'sign': this.hmac(this.encode(requestBody), this.encode(this.secret), sha2_js.sha512),
            };
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }
}

exports["default"] = coinspot;
