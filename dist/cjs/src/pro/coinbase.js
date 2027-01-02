'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var sha2_js = require('@noble/hashes/sha2.js');
var coinbase$1 = require('../coinbase.js');
var errors = require('../base/errors.js');
var Cache = require('../base/ws/Cache.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
class coinbase extends coinbase$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'has': {
                'ws': true,
                'cancelAllOrdersWs': false,
                'cancelOrdersWs': false,
                'cancelOrderWs': false,
                'createOrderWs': false,
                'editOrderWs': false,
                'fetchBalanceWs': false,
                'fetchOpenOrdersWs': false,
                'fetchOrderWs': false,
                'fetchTradesWs': false,
                'watchBalance': false,
                'watchMyTrades': false,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'watchOrders': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchTrades': true,
                'unWatchOrders': true,
                'unWatchTradesForSymbols': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://advanced-trade-ws.coinbase.com',
                },
            },
            'options': {
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'myTradesLimit': 1000,
                'sides': {
                    'bid': 'bids',
                    'offer': 'asks',
                },
            },
        });
    }
    /**
     * @ignore
     * @method
     * @description subscribes to a websocket channel
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-overview#subscribe
     * @param {string} name the name of the channel
     * @param {boolean} isPrivate whether the channel is private or not
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} subscription to a websocket channel
     */
    async subscribe(name, isPrivate = false, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        let messageHash = name;
        let productIds = [];
        const authIds = [];
        if (symbol !== undefined) {
            market = this.market(symbol);
            messageHash = name + '::' + symbol;
            const marketId = this.safeString(market, 'id', '');
            productIds = [marketId];
            authIds.push(marketId);
        }
        const url = this.urls['api']['ws'];
        let subscribe = {
            'type': 'subscribe',
            'product_ids': productIds,
            'channel': name,
            // 'api_key': this.apiKey,
            // 'timestamp': timestamp,
            // 'signature': this.hmac (this.encode (auth), this.encode (this.secret), sha256),
        };
        if (isPrivate) {
            subscribe = this.extend(subscribe, this.createWSAuth(name, authIds.join(',')));
        }
        return await this.watch(url, messageHash, subscribe, messageHash);
    }
    /**
     * @ignore
     * @method
     * @description unSubscribes to a websocket channel
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-overview#subscribe
     * @param {string} topic unified topic
     * @param {string} name the name of the channel
     * @param {boolean} isPrivate whether the channel is private or not
     * @param {string} [symbol] unified market symbol
     * @returns {object} subscription to a websocket channel
     */
    async unSubscribe(topic, name, isPrivate = false, symbol = undefined) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        if (this.safeBool(this.options, 'unSubscriptionPending', false)) {
            throw new errors.ExchangeError(this.id + ' another unSubscription is pending, coinbase does not support concurrent unSubscriptions');
        }
        this.options['unSubscriptionPending'] = true;
        let market = undefined;
        let watchMessageHash = name;
        let unWatchMessageHash = 'unsubscribe:' + name;
        let productIds = [];
        const authIds = [];
        const subscriptionSymbols = [];
        if (symbol !== undefined) {
            market = this.market(symbol);
            watchMessageHash = name + '::' + symbol;
            unWatchMessageHash = 'unsubscribe:' + name + '::' + symbol;
            const marketId = this.safeString(market, 'id', '');
            productIds = [marketId];
            authIds.push(marketId);
            subscriptionSymbols.push(market['symbol']);
        }
        const url = this.urls['api']['ws'];
        // '{"type": "unsubscribe", "product_ids": ["BTC-USD", "ETH-USD"], "channel": "ticker"}'
        let message = {
            'type': 'unsubscribe',
            'product_ids': productIds,
            'channel': name,
        };
        const subscription = {
            'messageHashes': [unWatchMessageHash],
            'subMessageHashes': [watchMessageHash],
            'topic': topic,
            'unsubscribe': true,
            'symbols': subscriptionSymbols,
        };
        if (isPrivate) {
            message = this.extend(message, this.createWSAuth(name, authIds.join(',')));
        }
        this.options['unSubscription'] = subscription;
        const res = await this.watch(url, unWatchMessageHash, message, unWatchMessageHash, subscription);
        this.options['unSubscriptionPending'] = false;
        this.options['unSubscription'] = undefined;
        return res;
    }
    /**
     * @ignore
     * @method
     * @description subscribes to a websocket channel
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-overview#subscribe
     * @param {string} name the name of the channel
     * @param {boolean} isPrivate whether the channel is private or not
     * @param {string[]} [symbols] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} subscription to a websocket channel
     */
    async subscribeMultiple(name, isPrivate = false, symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const productIds = [];
        const authIds = [];
        const messageHashes = [];
        const symbolsNormalized = this.marketSymbols(symbols, undefined, false);
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            const market = this.market(symbol);
            const marketId = this.safeString(market, 'id', '');
            productIds.push(marketId);
            authIds.push(marketId);
            messageHashes.push(name + '::' + symbol);
        }
        const url = this.urls['api']['ws'];
        let subscribe = {
            'type': 'subscribe',
            'product_ids': productIds,
            'channel': name,
        };
        if (isPrivate) {
            subscribe = this.extend(subscribe, this.createWSAuth(name, authIds.join(',')));
        }
        return await this.watchMultiple(url, messageHashes, subscribe, messageHashes);
    }
    /**
     * @ignore
     * @method
     * @description unsubscribes to a websocket channel
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-overview#subscribe
     * @param {string} topic unified topic
     * @param {string} name the name of the channel
     * @param {boolean} isPrivate whether the channel is private or not
     * @param {string[]} [symbols] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} subscription to a websocket channel
     */
    async unSubscribeMultiple(topic, name, isPrivate = false, symbols = undefined, params = {}) {
        if (this.safeBool(this.options, 'unSubscriptionPending', false)) {
            throw new errors.ExchangeError(this.id + ' another unSubscription is pending, coinbase does not support concurrent unSubscriptions');
        }
        this.options['unSubscriptionPending'] = true;
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const productIds = [];
        const authIds = [];
        const watchMessageHashes = [];
        const unWatchMessageHashes = [];
        const symbolsNormalized = this.marketSymbols(symbols, undefined, false);
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            const market = this.market(symbol);
            const marketId = this.safeString(market, 'id', '');
            productIds.push(marketId);
            authIds.push(marketId);
            watchMessageHashes.push(name + '::' + symbol);
            unWatchMessageHashes.push('unsubscribe:' + name + '::' + symbol);
        }
        const url = this.urls['api']['ws'];
        let message = {
            'type': 'unsubscribe',
            'product_ids': productIds,
            'channel': name,
        };
        if (isPrivate) {
            message = this.extend(message, this.createWSAuth(name, authIds.join(',')));
        }
        const subscription = {
            'messageHashes': unWatchMessageHashes,
            'subMessageHashes': watchMessageHashes,
            'topic': topic,
            'unsubscribe': true,
            'symbols': symbolsNormalized,
        };
        this.options['unSubscription'] = subscription;
        const res = await this.watchMultiple(url, unWatchMessageHashes, message, unWatchMessageHashes, subscription);
        this.options['unSubscriptionPending'] = false;
        this.options['unSubscription'] = undefined;
        return res;
    }
    createWSAuth(name, productIdsJoined) {
        const subscribe = {};
        const timestamp = this.numberToString(this.seconds());
        this.checkRequiredCredentials();
        const isCloudAPiKey = (this.apiKey.indexOf('organizations/') >= 0) || (this.secret.startsWith('-----BEGIN'));
        const isV2CloudAPiKey = this.isEddsaApiKey();
        const auth = timestamp + name + productIdsJoined;
        if (!isCloudAPiKey && !isV2CloudAPiKey) {
            subscribe['api_key'] = this.apiKey;
            subscribe['timestamp'] = timestamp;
            subscribe['signature'] = this.hmac(this.encode(auth), this.encode(this.secret), sha2_js.sha256);
        }
        else {
            if (isCloudAPiKey && this.apiKey.startsWith('-----BEGIN')) {
                throw new errors.ArgumentsRequired(this.id + ' apiKey should contain the name (eg: organizations/3b910e93....) and not the public key');
            }
            const currentToken = this.safeString(this.options, 'wsToken');
            const tokenTimestamp = this.parseToInt(this.safeInteger(this.options, 'wsTokenTimestamp', 0));
            const seconds = this.seconds();
            const tokenExpiry = tokenTimestamp + 90;
            if (currentToken === undefined || tokenExpiry < seconds) {
                // we should generate new token
                const token = this.createAuthToken(seconds, '', undefined, this.isEddsaApiKey());
                this.options['wsToken'] = token;
                this.options['wsTokenTimestamp'] = seconds;
            }
            subscribe['jwt'] = this.safeString(this.options, 'wsToken');
        }
        return subscribe;
    }
    /**
     * @method
     * @name coinbase#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#ticker-channel
     * @param {string} [symbol] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async watchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'ticker';
        return await this.subscribe(name, false, symbol, params);
    }
    /**
     * @method
     * @name coinbase#unWatchTicker
     * @description stops watching a price ticker
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#ticker-channel
     * @param {string} [symbol] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async unWatchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'ticker';
        return await this.unSubscribe('ticker', name, false, symbol);
    }
    /**
     * @method
     * @name coinbase#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#ticker-batch-channel
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async watchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let symbolsResolved = this.marketSymbols(symbols);
        if (symbols === undefined) {
            symbolsResolved = this.marketSymbols(this.symbols);
        }
        const name = 'ticker_batch';
        const ticker = await this.subscribeMultiple(name, false, symbolsResolved, params);
        if (this.newUpdates) {
            const tickers = {};
            const symbol = this.safeString(ticker, 'symbol', '');
            tickers[symbol] = ticker;
            return tickers;
        }
        return this.tickers;
    }
    /**
     * @method
     * @name coinbase#unWatchTickers
     * @description stop watching
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#ticker-batch-channel
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async unWatchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        if (symbols === undefined) {
            return await this.unSubscribeMultiple('ticker', 'ticker_batch', false, this.symbols);
        }
        return await this.unSubscribeMultiple('ticker', 'ticker_batch', false, symbols);
    }
    handleTickers(client, message) {
        //
        //    {
        //        "channel": "ticker",
        //        "client_id": "",
        //        "timestamp": "2023-02-09T20:30:37.167359596Z",
        //        "sequence_num": 0,
        //        "events": [
        //            {
        //                "type": "snapshot",
        //                "tickers": [
        //                    {
        //                        "type": "ticker",
        //                        "product_id": "BTC-USD",
        //                        "price": "21932.98",
        //                        "volume_24_h": "16038.28770938",
        //                        "low_24_h": "21835.29",
        //                        "high_24_h": "23011.18",
        //                        "low_52_w": "15460",
        //                        "high_52_w": "48240",
        //                        "price_percent_chg_24_h": "-4.15775596190603"
        // new as of 2024-04-12
        //                        "best_bid":"21835.29",
        //                        "best_bid_quantity": "0.02000000",
        //                        "best_ask":"23011.18",
        //                        "best_ask_quantity": "0.01500000"
        //                    }
        //                ]
        //            }
        //        ]
        //    }
        //
        //    {
        //        "channel": "ticker_batch",
        //        "client_id": "",
        //        "timestamp": "2023-03-01T12:15:18.382173051Z",
        //        "sequence_num": 0,
        //        "events": [
        //            {
        //                "type": "snapshot",
        //                "tickers": [
        //                    {
        //                        "type": "ticker",
        //                        "product_id": "DOGE-USD",
        //                        "price": "0.08212",
        //                        "volume_24_h": "242556423.3",
        //                        "low_24_h": "0.07989",
        //                        "high_24_h": "0.08308",
        //                        "low_52_w": "0.04908",
        //                        "high_52_w": "0.1801",
        //                        "price_percent_chg_24_h": "0.50177456859626"
        // new as of 2024-04-12
        //                        "best_bid":"0.07989",
        //                        "best_bid_quantity": "500.0",
        //                        "best_ask":"0.08308",
        //                        "best_ask_quantity": "300.0"
        //                    }
        //                ]
        //            }
        //        ]
        //    }
        //
        // note! seems coinbase might also send empty data like:
        //
        //    {
        //        "channel": "ticker_batch",
        //        "client_id": "",
        //        "timestamp": "2024-05-24T18:22:24.546809523Z",
        //        "sequence_num": 1,
        //        "events": [
        //            {
        //                "type": "snapshot",
        //                "tickers": [
        //                    {
        //                        "type": "ticker",
        //                        "product_id": "",
        //                        "price": "",
        //                        "volume_24_h": "",
        //                        "low_24_h": "",
        //                        "high_24_h": "",
        //                        "low_52_w": "",
        //                        "high_52_w": "",
        //                        "price_percent_chg_24_h": ""
        //                    }
        //                ]
        //            }
        //        ]
        //    }
        //
        //
        const channel = this.safeString(message, 'channel');
        const events = this.safeList(message, 'events', []);
        const datetime = this.safeString(message, 'timestamp');
        const timestamp = this.parse8601(datetime);
        for (let i = 0; i < events.length; i++) {
            const tickersObj = this.safeDict(events, i);
            const tickers = this.safeList(tickersObj, 'tickers', []);
            for (let j = 0; j < tickers.length; j++) {
                const ticker = this.safeDict(tickers, j, {});
                const wsMarketId = this.safeString(ticker, 'product_id');
                if (wsMarketId === undefined) {
                    continue;
                }
                const result = this.parseWsTicker(ticker);
                result['timestamp'] = timestamp;
                result['datetime'] = datetime;
                const symbol = this.safeString(result, 'symbol', '');
                if (symbol !== undefined) {
                    this.tickers[symbol] = result;
                }
                if (channel !== undefined) {
                    const messageHash = channel + '::' + symbol;
                    client.resolve(result, messageHash);
                    this.tryResolveUsdc(client, messageHash, result);
                }
            }
        }
    }
    parseWsTicker(ticker, market = undefined) {
        //
        //     {
        //         "type": "ticker",
        //         "product_id": "DOGE-USD",
        //         "price": "0.08212",
        //         "volume_24_h": "242556423.3",
        //         "low_24_h": "0.07989",
        //         "high_24_h": "0.08308",
        //         "low_52_w": "0.04908",
        //         "high_52_w": "0.1801",
        //         "price_percent_chg_24_h": "0.50177456859626"
        // new as of 2024-04-12
        //         "best_bid":"0.07989",
        //         "best_bid_quantity": "500.0",
        //         "best_ask":"0.08308",
        //         "best_ask_quantity": "300.0"
        //     }
        //
        const marketId = this.safeString(ticker, 'product_id');
        const timestamp = undefined;
        const last = this.safeNumber(ticker, 'price');
        return this.safeTicker({
            'info': ticker,
            'symbol': this.safeSymbol(marketId, market, '-'),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'high': this.safeString(ticker, 'high_24_h'),
            'low': this.safeString(ticker, 'low_24_h'),
            'bid': this.safeString(ticker, 'best_bid'),
            'bidVolume': this.safeString(ticker, 'best_bid_quantity'),
            'ask': this.safeString(ticker, 'best_ask'),
            'askVolume': this.safeString(ticker, 'best_ask_quantity'),
            'vwap': undefined,
            'open': undefined,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': this.safeString(ticker, 'price_percent_chg_24_h'),
            'average': undefined,
            'baseVolume': this.safeString(ticker, 'volume_24_h'),
            'quoteVolume': undefined,
        });
    }
    /**
     * @method
     * @name coinbase#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, close price, and volume of a market
     * @see https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/websocket/websocket-channels#candles-channel
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents, only 5m is supported
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    async watchOHLCV(symbol, timeframe = '5m', since = undefined, limit = undefined, params = {}) {
        if (timeframe !== '5m') {
            throw new errors.NotSupported(this.id + ' watchOHLCV() only supports the 5m timeframe');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolValue = this.symbol(symbol);
        const name = 'candles';
        const ohlcv = await this.subscribe(name, false, symbolValue, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit(symbolValue, limit);
        }
        return this.filterBySinceLimit(ohlcv, since, limitResolved, 0, true);
    }
    handleOHLCV(client, message) {
        //
        //     {
        //         "channel": "candles",
        //         "timestamp": "2023-06-09T20:19:35.39625135Z",
        //         "sequence_num": 0,
        //         "events": [
        //             {
        //                 "type": "snapshot",
        //                 "candles": [
        //                     {
        //                         "start": "1688998200",
        //                         "high": "1867.72",
        //                         "low": "1865.63",
        //                         "open": "1867.38",
        //                         "close": "1866.81",
        //                         "volume": "0.20269406",
        //                         "product_id": "ETH-USD"
        //                     }
        //                 ]
        //             }
        //         ]
        //     }
        //
        const events = this.safeList(message, 'events', []);
        const timeframe = '5m';
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            const candles = this.safeList(event, 'candles', []);
            for (let j = 0; j < candles.length; j++) {
                const candle = candles[j];
                const marketId = this.safeString(candle, 'product_id');
                const market = this.safeMarket(marketId);
                const symbol = market['symbol'];
                const parsed = [
                    this.safeTimestamp(candle, 'start'),
                    this.safeNumber(candle, 'open'),
                    this.safeNumber(candle, 'high'),
                    this.safeNumber(candle, 'low'),
                    this.safeNumber(candle, 'close'),
                    this.safeNumber(candle, 'volume'),
                ];
                const symbolOhlcvs = this.safeDict(this.ohlcvs, symbol, {});
                if (!(timeframe in symbolOhlcvs)) {
                    const limit = this.safeInteger(this.options, 'OHLCVLimit', 1000);
                    this.ohlcvs[symbol] = this.safeDict(this.ohlcvs, symbol, {});
                    this.ohlcvs[symbol][timeframe] = new Cache.ArrayCacheByTimestamp(limit);
                }
                const stored = this.ohlcvs[symbol][timeframe];
                stored.append(parsed);
                const messageHash = 'candles::' + symbol;
                client.resolve(stored, messageHash);
                this.tryResolveUsdc(client, messageHash, stored);
            }
        }
    }
    /**
     * @method
     * @name coinbase#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#market-trades-channel
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async watchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolValue = this.symbol(symbol);
        const name = 'market_trades';
        const trades = await this.subscribe(name, false, symbolValue, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit(symbolValue, limit);
        }
        return this.filterBySinceLimit(trades, since, limitResolved, 'timestamp', true);
    }
    /**
     * @method
     * @name coinbase#unWatchTrades
     * @description stops watching the list of most recent trades for a particular symbol
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#market-trades-channel
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async unWatchTrades(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'market_trades';
        return await this.unSubscribe('trades', name, false, symbol);
    }
    /**
     * @method
     * @name coinbase#watchTradesForSymbols
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#market-trades-channel
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async watchTradesForSymbols(symbols, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'market_trades';
        const trades = await this.subscribeMultiple(name, false, symbols, params);
        const first = this.safeDict(trades, 0);
        const tradeSymbol = this.safeString(first, 'symbol');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit(tradeSymbol, limit);
        }
        return this.filterBySinceLimit(trades, since, limitResolved, 'timestamp', true);
    }
    /**
     * @method
     * @name coinbase#unWatchTradesForSymbols
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#market-trades-channel
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async unWatchTradesForSymbols(symbols, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'market_trades';
        return await this.unSubscribeMultiple('trades', name, false, symbols, params);
    }
    /**
     * @method
     * @name coinbase#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#user-channel
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async watchOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'user';
        const orders = await this.subscribe(name, true, symbol, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit(symbol, limit);
        }
        return this.filterBySinceLimit(orders, since, limitResolved, 'timestamp', true);
    }
    /**
     * @method
     * @name coinbase#unWatchOrders
     * @description stops watching information on multiple orders made by the user
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#user-channel
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async unWatchOrders(symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'user';
        return await this.unSubscribe('orders', name, true, this.symbol(symbol));
    }
    /**
     * @method
     * @name coinbase#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#level2-channel
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async watchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'level2';
        const market = this.market(symbol);
        const symbolValue = market['symbol'];
        const orderbook = await this.subscribe(name, false, symbolValue, params);
        return orderbook.limit();
    }
    /**
     * @method
     * @name coinbase#unWatchOrderBook
     * @description stops watching information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#level2-channel
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async unWatchOrderBook(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolValue = this.symbol(symbol);
        const name = 'level2';
        return await this.unSubscribe('orderbook', name, false, symbolValue);
    }
    /**
     * @method
     * @name coinbase#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.cloud.coinbase.com/advanced-trade-api/docs/ws-channels#level2-channel
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async watchOrderBookForSymbols(symbols, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'level2';
        const orderbook = await this.subscribeMultiple(name, false, symbols, params);
        return orderbook.limit();
    }
    handleTrade(client, message) {
        //
        //    {
        //        "channel": "market_trades",
        //        "client_id": "",
        //        "timestamp": "2023-02-09T20:19:35.39625135Z",
        //        "sequence_num": 0,
        //        "events": [
        //            {
        //                "type": "snapshot",
        //                "trades": [
        //                    {
        //                        "trade_id": "000000000",
        //                        "product_id": "ETH-USD",
        //                        "price": "1260.01",
        //                        "size": "0.3",
        //                        "side": "BUY",
        //                        "time": "2019-08-14T20:42:27.265Z",
        //                    }
        //                ]
        //            }
        //        ]
        //    }
        //
        const events = this.safeList(message, 'events');
        if (events === undefined) {
            return;
        }
        const event = this.safeDict(events, 0);
        const trades = this.safeList(event, 'trades');
        const trade = this.safeDict(trades, 0);
        const marketId = this.safeString(trade, 'product_id');
        const symbol = this.safeSymbol(marketId);
        const messageHash = 'market_trades::' + symbol;
        if (!(symbol in this.trades)) {
            const tradesLimit = this.safeInteger(this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new Cache.ArrayCacheBySymbolById(tradesLimit);
        }
        const tradesArray = this.trades[symbol];
        for (let i = 0; i < events.length; i++) {
            const currentEvent = this.safeDict(events, i);
            const currentTrades = this.safeList(currentEvent, 'trades');
            if (currentTrades === undefined) {
                continue;
            }
            // coinbase sends trades newest-first, append them in reverse so the cache stays sorted by ascending timestamp
            const tradesLength = currentTrades.length;
            for (let j = 0; j < tradesLength; j++) {
                tradesArray.append(this.parseTrade(this.safeDict(currentTrades, tradesLength - j - 1, {})));
            }
        }
        client.resolve(tradesArray, messageHash);
        this.tryResolveUsdc(client, messageHash, tradesArray);
    }
    handleOrder(client, message) {
        //
        //    {
        //        "channel": "user",
        //        "client_id": "",
        //        "timestamp": "2023-02-09T20:33:57.609931463Z",
        //        "sequence_num": 0,
        //        "events": [
        //            {
        //                "type": "snapshot",
        //                "orders": [
        //                    {
        //                        "order_id": "XXX",
        //                        "client_order_id": "YYY",
        //                        "cumulative_quantity": "0",
        //                        "leaves_quantity": "0.000994",
        //                        "avg_price": "0",
        //                        "total_fees": "0",
        //                        "status": "OPEN",
        //                        "product_id": "BTC-USD",
        //                        "creation_time": "2022-12-07T19:42:18.719312Z",
        //                        "order_side": "BUY",
        //                        "order_type": "Limit"
        //                    },
        //                ]
        //            }
        //        ]
        //    }
        //
        const events = this.safeList(message, 'events');
        if (events === undefined) {
            return;
        }
        const marketIds = [];
        const seenMarketIds = {};
        if (this.orders === undefined) {
            const limit = this.safeInteger(this.options, 'ordersLimit', 1000);
            this.orders = new Cache.ArrayCacheBySymbolById(limit);
        }
        for (let i = 0; i < events.length; i++) {
            const event = this.safeDict(events, i);
            const responseOrders = this.safeList(event, 'orders');
            if (responseOrders === undefined) {
                continue;
            }
            for (let j = 0; j < responseOrders.length; j++) {
                const responseOrder = responseOrders[j];
                const parsed = this.parseWsOrder(responseOrder);
                const cachedOrders = this.orders;
                const marketId = this.safeString(responseOrder, 'product_id');
                if (marketId !== undefined) {
                    if (!(marketId in seenMarketIds)) {
                        seenMarketIds[marketId] = true;
                        marketIds.push(marketId);
                    }
                }
                cachedOrders.append(parsed);
            }
        }
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            const symbol = this.safeSymbol(marketId);
            const messageHash = 'user::' + symbol;
            client.resolve(this.orders, messageHash);
            this.tryResolveUsdc(client, messageHash, this.orders);
        }
        client.resolve(this.orders, 'user');
    }
    parseWsOrder(order, market = undefined) {
        //
        //    {
        //        "order_id": "XXX",
        //        "client_order_id": "YYY",
        //        "cumulative_quantity": "0",
        //        "leaves_quantity": "0.000994",
        //        "avg_price": "0",
        //        "total_fees": "0",
        //        "status": "OPEN",
        //        "product_id": "BTC-USD",
        //        "creation_time": "2022-12-07T19:42:18.719312Z",
        //        "order_side": "BUY",
        //        "order_type": "Limit"
        //    }
        //
        const id = this.safeString(order, 'order_id');
        const clientOrderId = this.safeString(order, 'client_order_id');
        const marketId = this.safeString(order, 'product_id');
        const datetime = this.safeString2(order, 'time', 'creation_time');
        const marketResolved = this.safeMarket(marketId, market);
        const stopPrice = this.safeString(order, 'stop_price');
        return this.safeOrder({
            'info': order,
            'symbol': this.safeString(marketResolved, 'symbol'),
            'id': id,
            'clientOrderId': clientOrderId,
            'timestamp': this.parse8601(datetime),
            'datetime': datetime,
            'lastTradeTimestamp': undefined,
            'type': this.safeString(order, 'order_type'),
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': this.safeStringLower2(order, 'side', 'order_side'),
            'price': this.safeString(order, 'limit_price'),
            'stopPrice': stopPrice,
            'triggerPrice': stopPrice,
            'amount': this.safeString(order, 'cumulative_quantity'),
            'cost': this.omitZero(this.safeString(order, 'filled_value')),
            'average': this.safeString(order, 'avg_price'),
            'filled': this.safeString(order, 'cumulative_quantity'),
            'remaining': this.safeString(order, 'leaves_quantity'),
            'status': this.parseOrderStatus(this.safeString(order, 'status')),
            'fee': {
                'amount': this.safeString(order, 'total_fees'),
                'currency': this.safeString(marketResolved, 'quote'),
            },
            'trades': undefined,
        });
    }
    handleOrderBookHelper(orderbook, updates) {
        for (let i = 0; i < updates.length; i++) {
            const trade = this.safeDict(updates, i);
            const sideId = this.safeString(trade, 'side');
            const side = this.safeString(this.options['sides'], sideId);
            const price = this.safeNumber(trade, 'price_level');
            const amount = this.safeNumber(trade, 'new_quantity');
            if (side === 'asks') {
                const asks = orderbook['asks'];
                asks.store(price, amount);
            }
            else if (side === 'bids') {
                const bids = orderbook['bids'];
                bids.store(price, amount);
            }
            else {
                throw new errors.ExchangeError(this.id + ' invalid order book side');
            }
        }
    }
    handleOrderBook(client, message) {
        //
        //    {
        //        "channel": "l2_data",
        //        "client_id": "",
        //        "timestamp": "2023-02-09T20:32:50.714964855Z",
        //        "sequence_num": 0,
        //        "events": [
        //            {
        //                "type": "snapshot",
        //                "product_id": "BTC-USD",
        //                "updates": [
        //                    {
        //                        "side": "bid",
        //                        "event_time": "1970-01-01T00:00:00Z",
        //                        "price_level": "21921.74",
        //                        "new_quantity": "0.06317902"
        //                    },
        //                    {
        //                        "side": "bid",
        //                        "event_time": "1970-01-01T00:00:00Z",
        //                        "price_level": "21921.3",
        //                        "new_quantity": "0.02"
        //                    },
        //                ]
        //            }
        //        ]
        //    }
        //
        const events = this.safeList(message, 'events');
        if (events === undefined) {
            return;
        }
        const datetime = this.safeString(message, 'timestamp');
        const timestamp = this.parse8601(datetime);
        for (let i = 0; i < events.length; i++) {
            const event = this.safeDict(events, i);
            const updates = this.safeList(event, 'updates', []);
            const marketId = this.safeString(event, 'product_id');
            // sometimes we subscribe to BTC/USDC and coinbase returns BTC/USD, as they are aliases
            const market = this.safeMarket(marketId);
            const symbol = this.safeString(market, 'symbol', '');
            const messageHash = 'level2::' + symbol;
            const subscription = this.safeDict(client.subscriptions, messageHash, {});
            const limit = this.safeInteger(subscription, 'limit');
            const type = this.safeString(event, 'type');
            if (type === 'snapshot') {
                if (!(symbol in this.orderbooks)) {
                    this.orderbooks[symbol] = this.orderBook({}, limit);
                }
            }
            else if (!(symbol in this.orderbooks)) {
                // an update can arrive after unWatchOrderBook deleted the orderbook (or before any snapshot)
                continue;
            }
            const orderbook = this.orderbooks[symbol];
            if (type === 'snapshot') {
                const bids = [];
                const asks = [];
                for (let j = 0; j < updates.length; j++) {
                    const trade = this.safeDict(updates, j);
                    const sideId = this.safeString(trade, 'side');
                    const side = this.safeString(this.options['sides'], sideId);
                    const price = this.safeNumber(trade, 'price_level');
                    const amount = this.safeNumber(trade, 'new_quantity');
                    if (side === 'asks') {
                        if ((price !== undefined) && (amount !== undefined)) {
                            asks.push([price, amount]);
                        }
                    }
                    else if (side === 'bids') {
                        if ((price !== undefined) && (amount !== undefined)) {
                            bids.push([price, amount]);
                        }
                    }
                    else {
                        throw new errors.ExchangeError(this.id + ' invalid order book side');
                    }
                }
                const snapshot = {
                    'symbol': symbol,
                    'bids': this.sortBy(bids, 0, true),
                    'asks': this.sortBy(asks, 0),
                    'timestamp': timestamp,
                    'datetime': datetime,
                    'nonce': undefined,
                };
                // reset in place so consumers holding a reference keep receiving updates after a resync
                orderbook.reset(snapshot);
                orderbook['datetime'] = datetime;
            }
            else {
                this.handleOrderBookHelper(orderbook, updates);
                orderbook['timestamp'] = timestamp;
                orderbook['datetime'] = datetime;
                orderbook['symbol'] = symbol;
            }
            client.resolve(orderbook, messageHash);
            this.tryResolveUsdc(client, messageHash, orderbook);
        }
    }
    tryResolveUsdc(client, messageHash, result) {
        if (messageHash.endsWith('/USD') || messageHash.endsWith('-USD')) {
            client.resolve(result, messageHash + 'C'); // when subscribing to BTC/USDC and coinbase returns BTC/USD, so resolve USDC too
        }
    }
    handleSubscriptionStatus(client, message) {
        //
        //     {
        //         "type": "subscriptions",
        //         "channels": [
        //             {
        //                 "name": "level2",
        //                 "product_ids": [ "ETH-BTC" ]
        //             }
        //         ]
        //     }
        //
        //
        //      {
        //        channel: 'subscriptions',
        //        client_id: '',
        //        timestamp: '2025-09-15T17:02:49.90120868Z',
        //        sequence_num: 3,
        //        events: [ { subscriptions: {} } ]
        //      }
        //
        const events = this.safeList(message, 'events', []);
        const firstEvent = this.safeDict(events, 0, {});
        const isUnsub = ('subscriptions' in firstEvent);
        const subKeys = Object.keys(this.safeDict(firstEvent, 'subscriptions', {}));
        const subKeysLength = subKeys.length;
        if (isUnsub && subKeysLength === 0) {
            const unSubObject = this.safeDict(this.options, 'unSubscription', {});
            const messageHashes = this.safeStringList(unSubObject, ['messageHashes']);
            const subMessageHashes = this.safeList(unSubObject, 'subMessageHashes', []);
            if (messageHashes !== undefined) {
                for (let i = 0; i < messageHashes.length; i++) {
                    const messageHash = messageHashes[i];
                    const subHash = this.safeString(subMessageHashes, i);
                    this.cleanUnsubscription(client, subHash, messageHash);
                }
            }
            this.cleanCache(unSubObject);
        }
        return message;
    }
    handleHeartbeats(client, message) {
        // although the subscription takes a product_ids parameter (i.e. symbol),
        // there is no (clear) way of mapping the message back to the symbol.
        //
        //     {
        //         "channel": "heartbeats",
        //         "client_id": "",
        //         "timestamp": "2023-06-23T20:31:26.122969572Z",
        //         "sequence_num": 0,
        //         "events": [
        //           {
        //               "current_time": "2023-06-23 20:31:56.121961769 +0000 UTC m=+91717.525857105",
        //               "heartbeat_counter": "3049"
        //           }
        //         ]
        //     }
        //
        return message;
    }
    handleMessage(client, message) {
        const channel = this.safeString(message, 'channel');
        const methods = {
            'subscriptions': this.handleSubscriptionStatus,
            'ticker': this.handleTickers,
            'ticker_batch': this.handleTickers,
            'candles': this.handleOHLCV,
            'market_trades': this.handleTrade,
            'user': this.handleOrder,
            'l2_data': this.handleOrderBook,
            'heartbeats': this.handleHeartbeats,
        };
        const type = this.safeString(message, 'type');
        if (type === 'error') {
            const errorMessage = this.safeString(message, 'message');
            // ternary (not ||) so the ast-transpiler emits a value-typed conditional, not a boolean
            let errorMessageValue = 'unknown error';
            if (errorMessage !== undefined) {
                errorMessageValue = errorMessage;
            }
            throw new errors.ExchangeError(errorMessageValue);
        }
        if ((channel !== undefined) && (channel in methods)) {
            const method = methods[channel];
            method.call(this, client, message);
        }
    }
}

exports["default"] = coinbase;
