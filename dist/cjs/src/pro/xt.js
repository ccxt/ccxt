'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var xt$1 = require('../xt.js');
var Cache = require('../base/ws/Cache.js');
var errors = require('../base/errors.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
class xt extends xt$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'has': {
                'ws': true,
                'watchOHLCV': true,
                'unWatchOHLCV': true,
                'watchOrderBook': true,
                'unWatchOrderBook': true,
                'watchTicker': true,
                'unWatchTicker': true,
                'watchTickers': true,
                'unWatchTickers': true,
                'watchTrades': true,
                'unWatchTrades': true,
                'watchTradesForSymbols': false,
                'watchBalance': true,
                'watchOrders': true,
                'watchMyTrades': true,
                'watchPositions': true,
                'watchFundingRate': true,
                'unWatchFundingRate': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'spot': 'wss://stream.xt.com',
                        'contract': 'wss://fstream.xt.com/ws',
                    },
                },
            },
            'options': {
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'OHLCVLimit': 1000,
                'watchTicker': {
                    'method': 'ticker', // agg_ticker (contract only)
                },
                'watchTickers': {
                    'method': 'tickers', // agg_tickers (contract only)
                },
                'watchPositions': {
                    'type': 'swap',
                    'fetchPositionsSnapshot': true,
                    'awaitPositionsSnapshot': true,
                },
            },
            'streaming': {
                'keepAlive': 20000,
                'ping': this.ping,
            },
            'token': undefined,
        });
    }
    /**
     * @ignore
     * @method
     * @description required for private endpoints
     * @param {string} isContract true for contract trades
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/GetWsToken
     * @see https://doc.xt.com/docs/futures/UserWebsocket/General_WSS_information
     * @returns {string} listen key / access token
     */
    async getListenKey(isContract) {
        this.checkRequiredCredentials();
        let tradeType = 'spot';
        if (isContract) {
            tradeType = 'contract';
        }
        let url = this.safeString(this.urls['api']['ws'], tradeType, '');
        if (!isContract) {
            url = url + '/private';
        }
        const client = this.client(url);
        const token = this.safeString(client.subscriptions, 'token');
        if (token === undefined) {
            // single-flight leader election, see https://github.com/ccxt/ccxt/issues/29393:
            // concurrent callers each minted their own token, last write won, and the losers
            // carried an orphaned token into name + '@' + listenKey so their streams went dead
            const messageHash = 'authenticate:' + tradeType;
            if (messageHash in client.futures) {
                // a flight is already in progress - wake when the leader
                // settles it: the token is then in the bucket
                await client.future(messageHash);
                return this.safeString(client.subscriptions, 'token');
            }
            // client.futures is the same registry Exchange.watch () dedupes on, so registering
            // the flight here, before any suspension point, makes concurrent callers wait
            const future = client.reusableFuture(messageHash);
            try {
                let listenKey = undefined;
                if (isContract) {
                    const response = await this.privateLinearGetFutureUserV1UserListenKey();
                    //
                    //    {
                    //        returnCode: '0',
                    //        msgInfo: 'success',
                    //        error: null,
                    //        result: '3BC1D71D6CF96DA3458FC35B05B633351684511731128'
                    //    }
                    //
                    listenKey = this.safeString(response, 'result');
                }
                else {
                    const response = await this.privateSpotPostWsToken();
                    //
                    //    {
                    //        "rc": 0,
                    //        "mc": "SUCCESS",
                    //        "ma": [],
                    //        "result": {
                    //            "accessToken": "eyJhbqGciOiJSUzI1NiJ9.eyJhY2NvdW50SWQiOiIyMTQ2Mjg1MzIyNTU5Iiwic3ViIjoibGh4dDRfMDAwMUBzbmFwbWFpbC5jYyIsInNjb3BlIjoiYXV0aCIsImlzcyI6Inh0LmNvbSIsImxhc3RBdXRoVGltZSI6MTY2MzgxMzY5MDk1NSwic2lnblR5cGUiOiJBSyIsInVzZXJOYW1lIjoibGh4dDRfMDAwMUBzbmFwbWFpbC5jYyIsImV4cCI6MTY2NjQwNTY5MCwiZGV2aWNlIjoidW5rbm93biIsInVzZXJJZCI6MjE0NjI4NTMyMjU1OX0.h3zJlJBQrK2x1HvUxsKivnn6PlSrSDXXXJ7WqHAYSrN2CG5XPTKc4zKnTVoYFbg6fTS0u1fT8wH7wXqcLWXX71vm0YuP8PCvdPAkUIq4-HyzltbPr5uDYd0UByx0FPQtq1exvsQGe7evXQuDXx3SEJXxEqUbq_DNlXPTq_JyScI",
                    //            "refreshToken": "eyJhbGciOiqJSUzI1NiJ9.eyJhY2NvdW50SWQiOiIyMTQ2Mjg1MzIyNTU5Iiwic3ViIjoibGh4dDRfMDAwMUBzbmFwbWFpbC5jYyIsInNjb3BlIjoicmVmcmVzaCIsImlzcyI6Inh0LmNvbSIsImxhc3RBdXRoVGltZSI6MTY2MzgxMzY5MDk1NSwic2lnblR5cGUiOiJBSyIsInVzZXJOYW1lIjoibGh4dDRfMDAwMUBzbmFwbWFpbC5jYyIsImV4cCI6MTY2NjQwNTY5MCwiZGV2aWNlIjoidW5rbm93biIsInVzZXJJZCI6MjE0NjI4NTMyMjU1OX0.Fs3YVm5YrEOzzYOSQYETSmt9iwxUHBovh2u73liv1hLUec683WGfktA_s28gMk4NCpZKFeQWFii623FvdfNoteXR0v1yZ2519uNvNndtuZICDdv3BQ4wzW1wIHZa1skxFfqvsDnGdXpjqu9UFSbtHwxprxeYfnxChNk4ssei430"
                    //        }
                    //    }
                    //
                    const result = this.safeDict(response, 'result');
                    listenKey = this.safeString(result, 'accessToken');
                }
                if (listenKey === undefined) {
                    // reject instead of caching an empty token, so waiters
                    // retry rather than subscribing with the literal
                    // string 'undefined' for the rest of the session
                    throw new errors.AuthenticationError(this.id + ' getListenKey() received an empty listen key');
                }
                client.subscriptions['token'] = listenKey;
                client.resolve(listenKey, messageHash);
            }
            catch (e) {
                // hand the failure to every waiter so the next caller re-leads instead of
                // deadlocking on a dead flight. no throw here: the trailing future rethrows
                // to this caller and keeps a waiterless rejection from crashing the process
                client.reject(e, messageHash);
            }
            await future;
        }
        return this.safeString(client.subscriptions, 'token');
    }
    getCacheIndex(orderbook, cache) {
        // return the first index of the cache that can be applied to the orderbook or -1 if not possible
        const nonce = this.safeInteger(orderbook, 'nonce');
        const firstDelta = this.safeDict(cache, 0);
        const firstDeltaNonce = this.safeInteger2(firstDelta, 'i', 'u');
        if ((nonce !== undefined) && (firstDeltaNonce !== undefined) && (nonce < firstDeltaNonce - 1)) {
            return -1;
        }
        for (let i = 0; i < cache.length; i++) {
            const delta = this.safeDict(cache, i);
            const deltaNonce = this.safeInteger2(delta, 'i', 'u');
            if ((deltaNonce !== undefined) && (nonce !== undefined) && (deltaNonce >= nonce)) {
                return i;
            }
        }
        return cache.length;
    }
    handleBookDelta(orderbook, delta) {
        orderbook['nonce'] = this.safeInteger2(delta, 'i', 'u');
        const obAsks = this.safeList(delta, 'a', []);
        const obBids = this.safeList(delta, 'b', []);
        const bids = orderbook['bids'];
        const asks = orderbook['asks'];
        for (let i = 0; i < obBids.length; i++) {
            const price = this.safeNumber(obBids[i], 0);
            const quantity = this.safeNumber(obBids[i], 1);
            bids.store(price, quantity);
        }
        for (let i = 0; i < obAsks.length; i++) {
            const price = this.safeNumber(obAsks[i], 0);
            const quantity = this.safeNumber(obAsks[i], 1);
            asks.store(price, quantity);
        }
        // this.handleBidAsks (storedBids, bids);
        // this.handleBidAsks (storedAsks, asks);
    }
    async subscribe(name, access, methodName, market = undefined, symbols = undefined, params = {}) {
        const privateAccess = access === 'private';
        const [type, paramsMarketType] = this.handleMarketTypeAndParams(methodName, market, params);
        const isContract = (type !== 'spot');
        const id = this.milliseconds().toString() + name; // call back ID
        const requestMethod = isContract ? 'SUBSCRIBE' : 'subscribe';
        const subscribe = {
            'method': requestMethod,
            'id': id,
        };
        if (privateAccess) {
            if (!isContract) {
                subscribe['params'] = [name];
                subscribe['listenKey'] = await this.getListenKey(isContract);
            }
            else {
                const listenKey = await this.getListenKey(isContract);
                if (listenKey === undefined) {
                    throw new errors.AuthenticationError(this.id + ' subscribe() requires a listen key');
                }
                const param = name + '@' + listenKey;
                subscribe['params'] = [param];
            }
        }
        else {
            subscribe['params'] = [name];
        }
        let tradeType = 'spot';
        if (isContract) {
            tradeType = 'contract';
        }
        let messageHash = name + '::' + tradeType;
        if (symbols !== undefined) {
            messageHash = messageHash + '::' + symbols.join(',');
        }
        const request = this.extend(subscribe, paramsMarketType);
        let tail = access;
        if (isContract) {
            tail = privateAccess ? 'user' : 'market';
        }
        const subscription = {
            'id': id,
        };
        const url = this.safeString(this.urls['api']['ws'], tradeType, '') + '/' + tail;
        return await this.watch(url, messageHash, request, messageHash, subscription);
    }
    /**
     * @ignore
     * @method
     * @description Connects to a websocket channel
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/RequestMessageFormat
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/General_WSS_information
     * @param {string} messageHash the message hash of the subscription
     * @param {string} name name of the channel
     * @param {string} access public or private
     * @param {string} methodName the name of the CCXT class method
     * @param {string} topic topic of the subscription
     * @param {object} [market] CCXT market
     * @param {string[]} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the xt api
     * @param {object} subscriptionParams extra parameters specific to the subscription
     * @returns {object} data from the websocket stream
     */
    async unSubscribe(messageHash, name, access, methodName, topic, market = undefined, symbols = undefined, params = {}, subscriptionParams = {}) {
        const privateAccess = access === 'private';
        const [type, paramsMarketType] = this.handleMarketTypeAndParams(methodName, market, params);
        const isContract = (type !== 'spot');
        const id = this.milliseconds().toString() + name; // call back ID
        const requestMethod = isContract ? 'UNSUBSCRIBE' : 'unsubscribe';
        const unsubscribe = {
            'method': requestMethod,
            'id': id,
        };
        if (privateAccess) {
            if (!isContract) {
                unsubscribe['params'] = [name];
                unsubscribe['listenKey'] = await this.getListenKey(isContract);
            }
            else {
                const listenKey = await this.getListenKey(isContract);
                if (listenKey === undefined) {
                    throw new errors.AuthenticationError(this.id + ' unSubscribe() requires a listen key');
                }
                const param = name + '@' + listenKey;
                unsubscribe['params'] = [param];
            }
        }
        else {
            unsubscribe['params'] = [name];
        }
        let tradeType = 'spot';
        if (isContract) {
            tradeType = 'contract';
        }
        const subMessageHash = name + '::' + tradeType;
        const request = this.extend(unsubscribe, paramsMarketType);
        let tail = access;
        if (isContract) {
            tail = privateAccess ? 'user' : 'market';
        }
        const url = this.safeString(this.urls['api']['ws'], tradeType, '') + '/' + tail;
        const subscription = {
            'unsubscribe': true,
            'id': id,
            'subMessageHashes': [subMessageHash],
            'messageHashes': [messageHash],
            'symbols': symbols,
            'topic': topic,
        };
        const symbolsAndTimeframes = this.safeList(subscriptionParams, 'symbolsAndTimeframes');
        if (symbolsAndTimeframes !== undefined) {
            subscription['symbolsAndTimeframes'] = symbolsAndTimeframes;
        }
        const subscriptionParamsOmitted = this.omit(subscriptionParams, 'symbolsAndTimeframes');
        return await this.watch(url, messageHash, this.extend(request, paramsMarketType), messageHash, this.extend(subscription, subscriptionParamsOmitted));
    }
    /**
     * @method
     * @name xt#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_ticker' (contract only) or 'ticker', default = 'ticker' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    async watchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const options = this.options['watchTicker'];
        const defaultMethod = this.safeString(options, 'method', 'ticker');
        const method = this.safeString(params, 'method', defaultMethod);
        return await this.subscribe(method + '@' + this.safeString(market, 'id', ''), 'public', 'watchTicker', market, undefined, params);
    }
    /**
     * @method
     * @name xt#unWatchTicker
     * @description stops watching a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_ticker' (contract only) or 'ticker', default = 'ticker' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    async unWatchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const options = this.safeDict(this.options, 'unWatchTicker');
        const defaultMethod = this.safeString(options, 'method', 'ticker');
        const method = this.safeString(params, 'method', defaultMethod);
        const name = method + '@' + this.safeString(market, 'id', '');
        const messageHash = 'unsubscribe::' + name;
        return await this.unSubscribe(messageHash, name, 'public', 'unWatchTicker', defaultMethod, market, undefined, params);
    }
    /**
     * @method
     * @name xt#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_tickers' (contract only) or 'tickers', default = 'tickers' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    async watchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const options = this.options['watchTickers'];
        const defaultMethod = this.safeString(options, 'method', 'tickers');
        const name = this.safeString(params, 'method', defaultMethod);
        if (name === undefined) {
            return this.filterByArray(this.tickers, 'symbol', symbols);
        }
        let market = undefined;
        if (symbols !== undefined) {
            market = this.market(this.safeString(symbols, 0));
        }
        if (name !== undefined) {
            const tickers = await this.subscribe(name, 'public', 'watchTickers', market, symbols, params);
            if (this.newUpdates) {
                return tickers;
            }
        }
        return this.filterByArray(this.tickers, 'symbol', symbols);
    }
    /**
     * @method
     * @name xt#unWatchTickers
     * @description stops watching a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_tickers' (contract only) or 'tickers', default = 'tickers' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    async unWatchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const options = this.safeDict(this.options, 'unWatchTickers');
        const defaultMethod = this.safeString(options, 'method', 'tickers');
        const name = this.safeString(params, 'method', defaultMethod);
        if (name === undefined) {
            return undefined;
        }
        if (symbols !== undefined) {
            throw new errors.NotSupported(this.id + ' unWatchTickers() does not support symbols argument, unsubscribtion is for all tickers at once only');
        }
        if (name !== undefined) {
            const messageHash = 'unsubscribe::' + name;
            return await this.unSubscribe(messageHash, name, 'public', 'unWatchTickers', 'ticker', undefined, symbols, params);
        }
        return undefined;
    }
    /**
     * @method
     * @name xt#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Kline
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/Kline
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 8h, 12h, 1d, 3d, 1w, or 1M
     * @param {int} [since] not used by xt watchOHLCV
     * @param {int} [limit] not used by xt watchOHLCV
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    async watchOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const ohlcv = await this.subscribe('kline@' + this.safeString(market, 'id', '') + ',' + timeframe, 'public', 'watchOHLCV', market, undefined, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit(symbol, limit);
        }
        return this.filterBySinceLimit(ohlcv, since, limitResolved, 0, true);
    }
    /**
     * @method
     * @name xt#unWatchOHLCV
     * @description stops watching historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Kline
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/Kline
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 8h, 12h, 1d, 3d, 1w, or 1M
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    async unWatchOHLCV(symbol, timeframe = '1m', params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const name = 'kline@' + this.safeString(market, 'id', '') + ',' + timeframe;
        const messageHash = 'unsubscribe::' + name;
        const symbolsAndTimeframes = [[market['symbol'], timeframe]];
        return await this.unSubscribe(messageHash, name, 'public', 'unWatchOHLCV', 'ohlcv', market, [symbol], params, { 'symbolsAndTimeframes': symbolsAndTimeframes });
    }
    /**
     * @method
     * @name xt#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/TradeRecord
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/TradeRecord
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/en/latest/manual.html?#public-trades}
     */
    async watchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const trades = await this.subscribe('trade@' + this.safeString(market, 'id', ''), 'public', 'watchTrades', market, undefined, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit(symbol, limit);
        }
        return this.filterBySinceLimit(trades, since, limitResolved, 'timestamp');
    }
    /**
     * @method
     * @name xt#unWatchTrades
     * @description stops watching the list of most recent trades for a particular symbol
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/TradeRecord
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/TradeRecord
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/en/latest/manual.html?#public-trades}
     */
    async unWatchTrades(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const name = 'trade@' + this.safeString(market, 'id', '');
        const messageHash = 'unsubscribe::' + name;
        return await this.unSubscribe(messageHash, name, 'public', 'unWatchTrades', 'trades', market, [symbol], params);
    }
    /**
     * @method
     * @name xt#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/LimitedDepth
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/IncrementalDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/LimitedDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/IncrementalDepth
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] not used by xt watchOrderBook
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {int} [params.levels] 5, 10, 20, or 50, every update is then a full book of that many levels, do not combine it with a subscription without levels for the same symbol
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async watchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const levels = this.safeString(params, 'levels');
        const paramsOmitted = this.omit(params, 'levels');
        const marketId = this.safeString(market, 'id', '');
        let name = 'depth_update@' + marketId;
        if (levels !== undefined) {
            name = 'depth@' + marketId + ',' + levels;
        }
        else {
            const tradeType = market['spot'] ? 'spot' : 'contract';
            const tail = market['spot'] ? 'public' : 'market';
            const url = this.safeString(this.urls['api']['ws'], tradeType, '') + '/' + tail;
            const messageHash = name + '::' + tradeType;
            const symbolValue = market['symbol'];
            let subscriptions = {};
            if (url in this.clients) {
                const client = this.client(url);
                subscriptions = client.subscriptions;
            }
            if ((symbolValue in this.orderbooks) && !(messageHash in subscriptions)) {
                // the updates sent while disconnected are lost, buffer the new ones until a fresh snapshot
                const stored = this.orderbooks[symbolValue];
                stored['nonce'] = undefined;
                stored.cache = [];
            }
        }
        const orderbook = await this.subscribe(name, 'public', 'watchOrderBook', market, undefined, paramsOmitted);
        return orderbook.limit();
    }
    /**
     * @method
     * @name xt#unWatchOrderBook
     * @description stops watching information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/LimitedDepth
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/IncrementalDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/LimitedDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/IncrementalDepth
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {int} [params.levels] 5, 10, 20, or 50
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/en/latest/manual.html#order-book-structure} indexed by market symbols
     */
    async unWatchOrderBook(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const levels = this.safeString(params, 'levels');
        const paramsOmitted = this.omit(params, 'levels');
        const marketId = this.safeString(market, 'id', '');
        let name = 'depth_update@' + marketId;
        if (levels !== undefined) {
            name = 'depth@' + marketId + ',' + levels;
        }
        const messageHash = 'unsubscribe::' + name;
        return await this.unSubscribe(messageHash, name, 'public', 'unWatchOrderBook', 'orderbook', market, [symbol], paramsOmitted);
    }
    /**
     * @method
     * @name xt#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/OrderChange
     * @see https://doc.xt.com/docs/futures/UserWebsocket/UserOrder
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] not used by xt watchOrders
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/en/latest/manual.html#order-structure}
     */
    async watchOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'order';
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const orders = await this.subscribe(name, 'private', 'watchOrders', market, undefined, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit(symbol, limit);
        }
        return this.filterBySinceLimit(orders, since, limitResolved, 'timestamp');
    }
    /**
     * @method
     * @name xt#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/OrderFilled
     * @see https://doc.xt.com/docs/futures/UserWebsocket/Transactions
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of  orde structures to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async watchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'trade';
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const trades = await this.subscribe(name, 'private', 'watchMyTrades', market, undefined, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit(symbol, limit);
        }
        return this.filterBySinceLimit(trades, since, limitResolved, 'timestamp');
    }
    /**
     * @method
     * @name xt#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/BalanceChange
     * @see https://doc.xt.com/docs/futures/UserWebsocket/BalanceChange
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [balance structures]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    async watchBalance(params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const name = 'balance';
        return await this.subscribe(name, 'private', 'watchBalance', undefined, undefined, params);
    }
    /**
     * @method
     * @name xt#watchPositions
     * @see https://doc.xt.com/docs/futures/UserWebsocket/ChangePosition
     * @description watch all open positions
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {number} [since] since timestamp
     * @param {number} [limit] limit
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    async watchPositions(symbols = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const url = this.urls['api']['ws']['contract'] + '/' + 'user';
        const client = this.client(url);
        this.setPositionsCache(client);
        const fetchPositionsSnapshot = this.handleOption('watchPositions', 'fetchPositionsSnapshot', true);
        const awaitPositionsSnapshot = this.handleOption('watchPositions', 'awaitPositionsSnapshot', true);
        const cache = this.positions;
        if ((fetchPositionsSnapshot === true) && (awaitPositionsSnapshot === true) && this.isEmpty(cache)) {
            const snapshot = await client.future('fetchPositionsSnapshot');
            return this.filterBySymbolsSinceLimit(snapshot, symbols, since, limit, true);
        }
        const name = 'position';
        const newPositions = await this.subscribe(name, 'private', 'watchPositions', undefined, undefined, params);
        if (this.newUpdates) {
            return newPositions;
        }
        return this.filterBySymbolsSinceLimit(cache, symbols, since, limit, true);
    }
    /**
     * @method
     * @name xt#watchFundingRate
     * @description watch the current funding rate
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/FundRate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/en/latest/manual.html#funding-rate-structure}
     */
    async watchFundingRate(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        if (!market['swap']) {
            throw new errors.NotSupported(this.id + ' watchFundingRate() supports swap contracts only');
        }
        return await this.subscribe('fund_rate@' + this.safeString(market, 'id', ''), 'public', 'watchFundingRate', market, undefined, params);
    }
    /**
     * @method
     * @name xt#unWatchFundingRate
     * @description stops watching the funding rate
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/FundRate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/en/latest/manual.html#funding-rate-structure}
     */
    async unWatchFundingRate(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        if (!market['swap']) {
            throw new errors.NotSupported(this.id + ' unWatchFundingRate() supports swap contracts only');
        }
        const name = 'fund_rate@' + this.safeString(market, 'id', '');
        const messageHash = 'unsubscribe::' + name;
        return await this.unSubscribe(messageHash, name, 'public', 'unWatchFundingRate', 'fund_rate', market, undefined, params);
    }
    handleFundingRate(client, message) {
        //
        //     {
        //         "topic": "fund_rate",
        //         "event": "fund_rate@btc_usdt",
        //         "data": {
        //             "s": "btc_usdt",  // symbol
        //             "r": "0.01",      // funding rate
        //             "t": 123124124    // timestamp
        //         }
        //     }
        //
        const data = this.safeDict(message, 'data');
        const marketId = this.safeString(data, 's');
        if (marketId !== undefined) {
            const raw = {
                'symbol': marketId,
                'fundingRate': this.safeString(data, 'r'),
            };
            const fundingRate = this.parseFundingRate(raw);
            const timestamp = this.safeInteger(data, 't');
            fundingRate['timestamp'] = timestamp;
            fundingRate['datetime'] = this.iso8601(timestamp);
            const symbol = this.safeString(fundingRate, 'symbol', '');
            this.fundingRates[symbol] = fundingRate;
            const event = this.safeString(message, 'event');
            if (event !== undefined) {
                const messageHash = event + '::contract';
                client.resolve(fundingRate, messageHash);
            }
        }
        return message;
    }
    setPositionsCache(client) {
        if (this.positions === undefined) {
            this.positions = new Cache.ArrayCacheBySymbolBySide();
        }
        const fetchPositionsSnapshot = this.handleOption('watchPositions', 'fetchPositionsSnapshot');
        if (fetchPositionsSnapshot === true) {
            const messageHash = 'fetchPositionsSnapshot';
            if (!(messageHash in client.futures)) {
                client.future(messageHash);
                this.spawn(this.loadPositionsSnapshot, client, messageHash);
            }
        }
    }
    async loadPositionsSnapshot(client, messageHash) {
        const positions = await this.fetchPositions();
        this.positions = new Cache.ArrayCacheBySymbolBySide();
        const cache = this.positions;
        for (let i = 0; i < positions.length; i++) {
            const position = positions[i];
            const contracts = this.safeNumber(position, 'contracts', 0);
            if ((contracts !== undefined) && (contracts > 0)) {
                cache.append(position);
            }
        }
        // don't remove the future from the .futures cache
        if (messageHash in client.futures) {
            const future = client.futures[messageHash];
            future.resolve(cache);
            client.resolve(cache, 'position::contract');
        }
    }
    handlePosition(client, message) {
        //
        //    {
        //      topic: 'position',
        //      event: 'position',
        //      data: {
        //        accountId: 245296,
        //        accountType: 0,
        //        symbol: 'eth_usdt',
        //        contractType: 'PERPETUAL',
        //        positionType: 'CROSSED',
        //        positionSide: 'LONG',
        //        positionSize: '1',
        //        closeOrderSize: '0',
        //        availableCloseSize: '1',
        //        realizedProfit: '-0.0121',
        //        entryPrice: '2637.87',
        //        openOrderSize: '1',
        //        isolatedMargin: '2.63787',
        //        openOrderMarginFrozen: '2.78832014',
        //        underlyingType: 'U_BASED',
        //        leverage: 10,
        //        welfareAccount: false,
        //        profitFixedLatest: {},
        //        closeProfit: '0.0000',
        //        totalFee: '-0.0158',
        //        totalFundFee: '0.0037',
        //        markPrice: '2690.96'
        //      }
        //    }
        //
        if (this.positions === undefined) {
            this.positions = new Cache.ArrayCacheBySymbolBySide();
        }
        const cache = this.positions;
        const data = this.safeDict(message, 'data', {});
        const position = this.parsePosition(data);
        cache.append(position);
        const messageHashes = this.findMessageHashes(client, 'position::contract');
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split('::');
            const symbolsString = parts[1];
            const symbols = symbolsString.split(',');
            const positions = this.filterByArray([position], 'symbol', symbols, false);
            if (!this.isEmpty(positions)) {
                client.resolve(positions, messageHash);
            }
        }
        client.resolve([position], 'position::contract');
    }
    handleTicker(client, message) {
        //
        // spot
        //
        //    {
        //        topic: 'ticker',
        //        event: 'ticker@btc_usdt',
        //        data: {
        //           s: 'btc_usdt',            // symbol
        //           t: 1683501935877,         // time(Last transaction time)
        //           cv: '-82.67',             // priceChangeValue(24 hour price change)
        //           cr: '-0.0028',            // priceChangeRate 24-hour price change (percentage)
        //           o: '28823.87',            // open price
        //           c: '28741.20',            // close price
        //           h: '29137.64',            // highest price
        //           l: '28660.93',            // lowest price
        //           q: '6372.601573',         // quantity
        //           v: '184086075.2772391'    // volume
        //        }
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "ticker",
        //        "event": "ticker@btc_usdt",
        //        "data": {
        //            "s": "btc_usdt",   // trading pair
        //            "o": "49000",      // opening price
        //            "c": "50000",      // closing price
        //            "h": "0.1",        // highest price
        //            "l": "0.1",        // lowest price
        //            "a": "0.1",        // volume
        //            "v": "0.1",        // turnover
        //            "r": "-0.0136",    // price change rate
        //            "t": 123124124     // timestamp
        //       }
        //    }
        //
        // agg_ticker (contract)
        //
        //    {
        //        "topic": "agg_ticker",
        //        "event": "agg_ticker@btc_usdt",
        //        "data": {
        //            "s": "btc_usdt",           // trading pair
        //            "o": "49000",              // opening price
        //            "c": "50000",              // closing price
        //            "h": "0.1",                // highest price
        //            "l": "0.1",                // lowest price
        //            "a": "0.1",                // volume
        //            "v": "0.1",                // turnover
        //            "r": "-0.0136",            // price change rate
        //            "i": "0.21" ,              // index price
        //            "m": "0.21",               // mark price
        //            "bp": "0.21",              // bid price
        //            "ap": "0.21" ,             // ask price
        //            "t": 123124124             // timestamp
        //       }
        //    }
        //
        const data = this.safeDict(message, 'data', {});
        const marketId = this.safeString(data, 's');
        if (marketId !== undefined) {
            const cv = this.safeString(data, 'cv');
            const isSpot = cv !== undefined;
            const ticker = this.parseTicker(data);
            const symbol = ticker['symbol'];
            if (symbol !== undefined) {
                this.tickers[symbol] = ticker;
            }
            const event = this.safeString(message, 'event');
            let messageHashTail = 'contract';
            if (isSpot) {
                messageHashTail = 'spot';
            }
            if (event !== undefined) {
                const messageHash = event + '::' + messageHashTail;
                client.resolve(ticker, messageHash);
            }
        }
        return message;
    }
    handleTickers(client, message) {
        //
        // spot
        //
        //    {
        //        topic: 'tickers',
        //        event: 'tickers',
        //        data: [
        //            {
        //                s: 'elon_usdt',
        //                t: 1683502958381,
        //                cv: '-0.0000000125',
        //                cr: '-0.0495',
        //                o: '0.0000002522',
        //                c: '0.0000002397',
        //                h: '0.0000002690',
        //                l: '0.0000002371',
        //                q: '3803783034.0000000000',
        //                v: '955.3260820022'
        //            },
        //            ...
        //        ]
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "tickers",
        //        "event": "tickers",
        //        "data": [
        //            {
        //                "s": "btc_usdt",   // trading pair
        //                "o": "49000",      // opening price
        //                "c": "50000",      // closing price
        //                "h": "0.1",        // highest price
        //                "l": "0.1",        // lowest price
        //                "a": "0.1",        // volume
        //                "v": "0.1",        // turnover
        //                "r": "-0.0136",    // price change rate
        //                "t": 123124124     // timestamp
        //            }
        //        ]
        //    }
        //
        // agg_ticker (contract)
        //
        //    {
        //        "topic": "agg_tickers",
        //        "event": "agg_tickers",
        //        "data": [
        //            {
        //                "s": "btc_usdt",           // trading pair
        //                "o": "49000",              // opening price
        //                "c": "50000",              // closing price
        //                "h": "0.1",                // highest price
        //                "l": "0.1",                // lowest price
        //                "a": "0.1",                // volume
        //                "v": "0.1",                // turnover
        //                "r": "-0.0136",            // price change rate
        //                "i": "0.21" ,              // index price
        //                "m": "0.21",               // mark price
        //                "bp": "0.21",              // bid price
        //                "ap": "0.21" ,             // ask price
        //                "t": 123124124             // timestamp
        //            }
        //        ]
        //    }
        //
        const data = this.safeList(message, 'data', []);
        const firstTicker = this.safeDict(data, 0);
        const spotTest = this.safeString2(firstTicker, 'cv', 'aq');
        let tradeType = 'contract';
        if (spotTest !== undefined) {
            tradeType = 'spot';
        }
        const newTickers = [];
        for (let i = 0; i < data.length; i++) {
            const tickerData = data[i];
            const ticker = this.parseTicker(tickerData);
            const symbol = ticker['symbol'];
            if (symbol !== undefined) {
                this.tickers[symbol] = ticker;
            }
            newTickers.push(ticker);
        }
        const messageHashStart = this.safeString(message, 'topic', '') + '::' + tradeType;
        const messageHashes = this.findMessageHashes(client, messageHashStart + '::');
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split('::');
            const symbolsString = parts[2];
            const symbols = symbolsString.split(',');
            const tickers = this.indexBy(this.filterByArray(newTickers, 'symbol', symbols, false), 'symbol');
            const tickersSymbols = Object.keys(tickers);
            const numTickers = tickersSymbols.length;
            if (numTickers > 0) {
                client.resolve(tickers, messageHash);
            }
        }
        client.resolve(this.tickers, messageHashStart);
        return message;
    }
    handleOHLCV(client, message) {
        //
        // spot
        //
        //    {
        //        "topic": "kline",
        //        "event": "kline@btc_usdt,5m",
        //        "data": {
        //            "s": "btc_usdt",        // symbol
        //            "t": 1656043200000,     // time
        //            "i": "5m",              // interval
        //            "o": "44000",           // open price
        //            "c": "50000",           // close price
        //            "h": "52000",           // highest price
        //            "l": "36000",           // lowest price
        //            "q": "34.2",            // qty(quantity)
        //            "v": "230000"           // volume
        //        }
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "kline",
        //        "event": "kline@btc_usdt,5m",
        //        "data": {
        //            "s": "btc_usdt",       // trading pair
        //            "o": "49000",          // opening price
        //            "c": "50000",          // closing price
        //            "h": "0.1",            // highest price
        //            "l": "0.1",            // lowest price
        //            "a": "0.1",            // volume
        //            "v": "0.1",            // turnover
        //            "i": "5m",             // interval
        //            "t": 123124124         // timestamp
        //        }
        //    }
        //
        const data = this.safeDict(message, 'data', {});
        const marketId = this.safeString(data, 's');
        if (marketId !== undefined) {
            const timeframe = this.safeString(data, 'i', '');
            let tradeType = 'contract';
            if ('q' in data) {
                tradeType = 'spot';
            }
            const market = this.safeMarket(marketId, undefined, undefined, tradeType);
            const symbol = this.safeString(market, 'symbol', '');
            const parsed = this.parseOHLCV(data, market);
            const symbolOhlcvs = this.safeDict(this.ohlcvs, symbol, {});
            if (!(timeframe in symbolOhlcvs)) {
                const limit = this.safeInteger(this.options, 'OHLCVLimit', 1000);
                this.ohlcvs[symbol] = this.safeDict(this.ohlcvs, symbol, {});
                this.ohlcvs[symbol][timeframe] = new Cache.ArrayCacheByTimestamp(limit);
            }
            const stored = this.ohlcvs[symbol][timeframe];
            stored.append(parsed);
            const event = this.safeString(message, 'event');
            if (event !== undefined) {
                const messageHash = event + '::' + tradeType;
                client.resolve(stored, messageHash);
            }
        }
        return message;
    }
    handleTrade(client, message) {
        //
        // spot
        //
        //    {
        //        topic: 'trade',
        //        event: 'trade@btc_usdt',
        //        data: {
        //            s: 'btc_usdt',
        //            i: '228825383103928709',
        //            t: 1684258222702,
        //            p: '27003.65',
        //            q: '0.000796',
        //            b: true
        //        }
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "trade",
        //        "event": "trade@btc_usdt",
        //        "data": {
        //            "s": "btc_usdt",   // trading pair
        //            "p": "50000",      // price
        //            "a": "0.1"         // Quantity
        //            "m": "BID"         // Deal side  BID:Buy ASK:Sell
        //            "t": 123124124     // timestamp
        //        }
        //    }
        //
        const data = this.safeDict(message, 'data', {});
        const marketId = this.safeStringLower(data, 's');
        if (marketId !== undefined) {
            const trade = this.parseTrade(data);
            const i = this.safeString(data, 'i');
            let tradeType = 'contract';
            if (i !== undefined) {
                tradeType = 'spot';
            }
            const market = this.safeMarket(marketId, undefined, undefined, tradeType);
            const symbol = this.safeString(market, 'symbol', '');
            const event = this.safeString(message, 'event');
            if (!(symbol in this.trades)) {
                const tradesLimit = this.safeInteger(this.options, 'tradesLimit', 1000);
                this.trades[symbol] = new Cache.ArrayCache(tradesLimit);
            }
            const tradesArray = this.trades[symbol];
            tradesArray.append(trade);
            if (event !== undefined) {
                const messageHash = event + '::' + tradeType;
                client.resolve(tradesArray, messageHash);
            }
        }
        return message;
    }
    handleOrderBook(client, message) {
        //
        // spot
        //
        //    {
        //        "topic": "depth",
        //        "event": "depth@btc_usdt,20",
        //        "data": {
        //            "s": "btc_usdt",        // symbol
        //            "fi": 1681433733351,    // firstUpdateId = previous lastUpdateId + 1
        //            "i": 1681433733371,     // updateId
        //            "a": [                  // asks(sell order)
        //                [                   // [0]price, [1]quantity
        //                    "34000",        // price
        //                    "1.2"           // quantity
        //                ],
        //                [
        //                    "34001",
        //                    "2.3"
        //                ]
        //            ],
        //            "b": [                   // bids(buy order)
        //                [
        //                    "32000",
        //                    "0.2"
        //                ],
        //                [
        //                    "31000",
        //                    "0.5"
        //                ]
        //            ]
        //        }
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "depth",
        //        "event": "depth@btc_usdt,20",
        //        "data": {
        //            s: "btc_usdt",
        //            pu: "548111455664",
        //            fu: "548111455665",
        //            u: "548111455667",
        //            a: [
        //                [
        //                    "26841.5",
        //                    "50210",
        //                ],
        //            ],
        //            b: [
        //                [
        //                    "26841",
        //                    "67075",
        //                ],
        //            ],
        //            t: 1684530667083,
        //        }
        //    }
        //
        const data = this.safeDict(message, 'data', {});
        const marketId = this.safeString(data, 's');
        if (marketId !== undefined) {
            const isLimitedDepth = this.safeString(message, 'topic') === 'depth';
            let event = this.safeString(message, 'event', '');
            if (!isLimitedDepth) {
                // contract updates have a suffix that is not in the subscription: depth_update@btc_usdt,100ms
                const splitEvent = event.split(',');
                event = this.safeString(splitEvent, 0, '');
            }
            const contractUrl = this.safeString(this.urls['api']['ws'], 'contract', '');
            let tradeType = 'spot';
            if (client.url.indexOf(contractUrl) >= 0) {
                tradeType = 'contract';
            }
            const market = this.safeMarket(marketId, undefined, undefined, tradeType);
            const symbol = this.safeString(market, 'symbol', '');
            const obAsks = this.safeList(data, 'a');
            const obBids = this.safeList(data, 'b');
            const messageHash = event + '::' + tradeType;
            if (!(symbol in this.orderbooks)) {
                const subscription = this.safeDict(client.subscriptions, messageHash, {});
                const limit = this.safeInteger(subscription, 'limit');
                this.orderbooks[symbol] = this.orderBook({}, limit);
            }
            const orderbook = this.orderbooks[symbol];
            if (isLimitedDepth) {
                // every frame of the limited depth stream is the whole book of the subscribed levels
                const snapshot = this.parseOrderBook(data, symbol, this.safeInteger(data, 't'), 'b', 'a');
                snapshot['nonce'] = this.safeIntegerN(data, ['i', 'u', 'id']);
                orderbook.reset(snapshot);
                client.resolve(orderbook, messageHash);
                return;
            }
            const nonce = this.safeInteger(orderbook, 'nonce');
            if (nonce === undefined) {
                const cache = orderbook.cache;
                const cacheLength = this.parseToInt(cache.length);
                const snapshotDelay = this.parseToInt(this.handleOption('watchOrderBook', 'snapshotDelay', 25));
                if (cacheLength === snapshotDelay) {
                    this.spawn(this.loadOrderBook, client, messageHash, symbol, undefined, {});
                }
                orderbook.cache.push(data);
                return;
            }
            if (obAsks !== undefined) {
                const asks = orderbook['asks'];
                for (let i = 0; i < obAsks.length; i++) {
                    const price = this.safeNumber(obAsks[i], 0);
                    const quantity = this.safeNumber(obAsks[i], 1);
                    asks.store(price, quantity);
                }
            }
            if (obBids !== undefined) {
                const bids = orderbook['bids'];
                for (let i = 0; i < obBids.length; i++) {
                    const price = this.safeNumber(obBids[i], 0);
                    const quantity = this.safeNumber(obBids[i], 1);
                    bids.store(price, quantity);
                }
            }
            const timestamp = this.safeInteger(data, 't');
            orderbook['nonce'] = this.safeInteger2(data, 'i', 'u');
            orderbook['timestamp'] = timestamp;
            orderbook['datetime'] = this.iso8601(timestamp);
            orderbook['symbol'] = symbol;
            client.resolve(orderbook, messageHash);
        }
    }
    parseWsOrderTrade(trade, market = undefined) {
        //
        //    {
        //        "s": "btc_usdt",                         // symbol
        //        "t": 1656043204763,                      // time happened time
        //        "i": "6216559590087220004",              // orderId,
        //        "ci": "test123",                         // clientOrderId
        //        "st": "PARTIALLY_FILLED",                // state
        //        "sd": "BUY",                             // side BUY/SELL
        //        "eq": "2",                               // executedQty executed quantity
        //        "ap": "30000",                           // avg price
        //        "f": "0.002"                             // fee
        //    }
        //
        // contract
        //
        //    {
        //        "symbol": "btc_usdt",                    // Trading pair
        //        "orderId": "1234",                       // Order Id
        //        "origQty": "34244",                      // Original Quantity
        //        "avgPrice": "123",                       // Quantity
        //        "price": "1111",                         // Average price
        //        "executedQty": "34244",                  // Volume (Cont)
        //        "orderSide": "BUY",                      // BUY, SELL
        //        "positionSide": "LONG",                  // LONG, SHORT
        //        "marginFrozen": "123",                   // Occupied margin
        //        "sourceType": "default",                 // DEFAULT:normal order,ENTRUST:plan commission,PROFIR:Take Profit and Stop Loss
        //        "sourceId" : "1231231",                  // Triggering conditions ID
        //        "state": "",                             // state:NEW：New order (unfilled);PARTIALLY_FILLED:Partial deal;PARTIALLY_CANCELED:Partial revocation;FILLED:Filled;CANCELED:Cancled;REJECTED:Order failed;EXPIRED：Expired
        //        "createTime": 1731231231,                // CreateTime
        //        "clientOrderId": "204788317630342726"
        //    }
        //
        const marketId = this.safeString(trade, 's');
        let tradeType = 'spot';
        if (this.safeString(trade, 'symbol') !== undefined) {
            tradeType = 'contract';
        }
        const marketResolved = this.safeMarket(marketId, market, undefined, tradeType);
        const timestamp = this.safeString(trade, 't');
        return this.safeTrade({
            'info': trade,
            'id': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'symbol': marketResolved['symbol'],
            'order': this.safeString(trade, 'i', 'orderId'),
            'type': this.parseOrderStatus(this.safeString(trade, 'st', 'state')),
            'side': this.safeStringLower(trade, 'sd', 'orderSide'),
            'takerOrMaker': undefined,
            'price': this.safeNumber(trade, 'price'),
            'amount': this.safeString(trade, 'origQty'),
            'cost': undefined,
            'fee': {
                'currency': undefined,
                'cost': this.safeNumber(trade, 'f'),
                'rate': undefined,
            },
        }, marketResolved);
    }
    parseWsOrder(order, market = undefined) {
        //
        // spot
        //
        //    {
        //        "s": "btc_usdt",                // symbol
        //        "bc": "btc",                    // base currency
        //        "qc": "usdt",                   // quotation currency
        //        "t": 1656043204763,             // happened time
        //        "ct": 1656043204663,            // create time
        //        "i": "6216559590087220004",     // order id,
        //        "ci": "test123",                // client order id
        //        "st": "PARTIALLY_FILLED",       // state NEW/PARTIALLY_FILLED/FILLED/CANCELED/REJECTED/EXPIRED
        //        "sd": "BUY",                    // side BUY/SELL
        //        "tp": "LIMIT",                  // type LIMIT/MARKET
        //        "oq":  "4"                      // original quantity
        //        "oqq":  48000,                  // original quotation quantity
        //        "eq": "2",                      // executed quantity
        //        "lq": "2",                      // remaining quantity
        //        "p": "4000",                    // price
        //        "ap": "30000",                  // avg price
        //        "f":"0.002"                     // fee
        //    }
        //
        // contract
        //
        //    {
        //        "symbol": "btc_usdt",                    // Trading pair
        //        "orderId": "1234",                       // Order Id
        //        "origQty": "34244",                      // Original Quantity
        //        "avgPrice": "123",                       // Quantity
        //        "price": "1111",                         // Average price
        //        "executedQty": "34244",                  // Volume (Cont)
        //        "orderSide": "BUY",                      // BUY, SELL
        //        "positionSide": "LONG",                  // LONG, SHORT
        //        "marginFrozen": "123",                   // Occupied margin
        //        "sourceType": "default",                 // DEFAULT:normal order,ENTRUST:plan commission,PROFIR:Take Profit and Stop Loss
        //        "sourceId" : "1231231",                  // Triggering conditions ID
        //        "state": "",                             // state:NEW：New order (unfilled);PARTIALLY_FILLED:Partial deal;PARTIALLY_CANCELED:Partial revocation;FILLED:Filled;CANCELED:Cancled;REJECTED:Order failed;EXPIRED：Expired
        //        "createTime": 1731231231,                // CreateTime
        //        "clientOrderId": "204788317630342726"
        //    }
        //
        const marketId = this.safeString2(order, 's', 'symbol');
        let tradeType = 'spot';
        if (this.safeString(order, 'symbol') !== undefined) {
            tradeType = 'contract';
        }
        const marketResolved = this.safeMarket(marketId, market, undefined, tradeType);
        const timestamp = this.safeInteger2(order, 'ct', 'createTime');
        return this.safeOrder({
            'info': order,
            'id': this.safeString2(order, 'i', 'orderId'),
            'clientOrderId': this.safeString2(order, 'ci', 'clientOrderId'),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'lastTradeTimestamp': undefined,
            'symbol': marketResolved['symbol'],
            'type': marketResolved['type'],
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': this.safeStringLower2(order, 'sd', 'orderSide'),
            'price': this.safeNumber2(order, 'p', 'price'),
            'stopPrice': undefined,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
            'amount': this.safeString2(order, 'oq', 'origQty'),
            'filled': this.safeString2(order, 'eq', 'executedQty'),
            'remaining': this.safeString(order, 'lq'),
            'cost': undefined,
            'average': this.safeString2(order, 'ap', 'avgPrice'),
            'status': this.parseOrderStatus(this.safeString(order, 'st', 'state')),
            'fee': {
                'currency': undefined,
                'cost': this.safeNumber(order, 'f'),
            },
            'trades': undefined,
        }, marketResolved);
    }
    handleOrder(client, message) {
        //
        // spot
        //
        //    {
        //        "topic": "order",
        //        "event": "order",
        //        "data": {
        //            "s": "btc_usdt",                // symbol
        //            "t": 1656043204763,             // time happened time
        //            "i": "6216559590087220004",     // orderId,
        //            "ci": "test123",                // clientOrderId
        //            "st": "PARTIALLY_FILLED",       // state
        //            "sd": "BUY",                    // side BUY/SELL
        //            "eq": "2",                      // executedQty executed quantity
        //            "ap": "30000",                  // avg price
        //            "f": "0.002"                    // fee
        //        }
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "order",
        //        "event": "order@123456",
        //        "data": {
        //             "symbol": "btc_usdt",                    // Trading pair
        //             "orderId": "1234",                       // Order Id
        //             "origQty": "34244",                      // Original Quantity
        //             "avgPrice": "123",                       // Quantity
        //             "price": "1111",                         // Average price
        //             "executedQty": "34244",                  // Volume (Cont)
        //             "orderSide": "BUY",                      // BUY, SELL
        //             "positionSide": "LONG",                  // LONG, SHORT
        //             "marginFrozen": "123",                   // Occupied margin
        //             "sourceType": "default",                 // DEFAULT:normal order,ENTRUST:plan commission,PROFIR:Take Profit and Stop Loss
        //             "sourceId" : "1231231",                  // Triggering conditions ID
        //             "state": "",                             // state:NEW：New order (unfilled);PARTIALLY_FILLED:Partial deal;PARTIALLY_CANCELED:Partial revocation;FILLED:Filled;CANCELED:Cancled;REJECTED:Order failed;EXPIRED：Expired
        //             "createTime": 1731231231,                // CreateTime
        //             "clientOrderId": "204788317630342726"
        //           }
        //    }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger(this.options, 'ordersLimit');
            this.orders = new Cache.ArrayCacheBySymbolById(limit);
        }
        const orders = this.orders;
        const order = this.safeDict(message, 'data', {});
        const marketId = this.safeString2(order, 's', 'symbol');
        if (marketId !== undefined) {
            let tradeType = 'spot';
            if ('symbol' in order) {
                tradeType = 'contract';
            }
            const market = this.safeMarket(marketId, undefined, undefined, tradeType);
            const parsed = this.parseWsOrder(order, market);
            orders.append(parsed);
            client.resolve(orders, 'order::' + tradeType);
        }
        return message;
    }
    handleBalance(client, message) {
        //
        // spot
        //
        //    {
        //        topic: 'balance',
        //        event: 'balance',
        //        data: {
        //            a: 3513677381884,
        //            t: 1684250056775,
        //            c: 'usdt',
        //            b: '7.71000000',
        //            f: '0.00000000',
        //            z: 'SPOT'
        //        }
        //    }
        //
        // contract
        //
        //    {
        //        "topic": "balance",
        //        "event": "balance@123456",
        //        "data": {
        //            "coin": "usdt",
        //            "underlyingType": 1,                          // 1:Coin-M,2:USDT-M
        //            "walletBalance": "123",                       // Balance
        //            "openOrderMarginFrozen": "123",               // Frozen order
        //            "isolatedMargin": "213",                      // Isolated Margin
        //            "crossedMargin": "0"                          // Crossed Margin
        //            "availableBalance": '2.256114450000000000',
        //            "coupon": '0',
        //            "bonus": '0'
        //        }
        //    }
        //
        const data = this.safeDict(message, 'data', {});
        const currencyId = this.safeString2(data, 'c', 'coin');
        const code = this.safeCurrencyCode(currencyId);
        const account = this.account();
        account['free'] = this.safeString(data, 'availableBalance');
        account['used'] = this.safeString(data, 'f');
        account['total'] = this.safeString2(data, 'b', 'walletBalance');
        if (code !== undefined) {
            this.balance[code] = account;
        }
        this.balance = this.safeBalance(this.balance);
        let tradeType = 'spot';
        if ('coin' in data) {
            tradeType = 'contract';
        }
        client.resolve(this.balance, 'balance::' + tradeType);
    }
    handleMyTrades(client, message) {
        //
        // spot
        //
        //    {
        //        "topic": "trade",
        //        "event": "trade",
        //        "data": {
        //            "s": "btc_usdt",                // symbol
        //            "t": 1656043204763,             // time
        //            "i": "6316559590087251233",     // tradeId
        //            "oi": "6216559590087220004",    // orderId
        //            "p": "30000",                   // trade price
        //            "q": "3",                       // qty quantity
        //            "v": "90000"                    // volume trade amount
        //        }
        //    }
        //
        // contract
        //
        //    {
        //       "topic": "trade",
        //       "event": "trade@123456",
        //       "data": {
        //            "symbol": 'btc_usdt',
        //            "orderSide": 'SELL',
        //            "positionSide": 'LONG',
        //            "orderId": '231485367663419328',
        //            "price": '27152.7',
        //            "quantity": '33',
        //            "marginUnfrozen": '2.85318000',
        //            "timestamp": 1684892412565
        //        }
        //    }
        //
        const data = this.safeDict(message, 'data', {});
        if (this.myTrades === undefined) {
            const limit = this.safeInteger(this.options, 'tradesLimit', 1000);
            this.myTrades = new Cache.ArrayCacheBySymbolById(limit);
        }
        const stored = this.myTrades;
        const parsedTrade = this.parseTrade(data);
        const tradeSymbol = parsedTrade['symbol'];
        if (tradeSymbol === undefined) {
            return;
        }
        const market = this.market(tradeSymbol);
        stored.append(parsedTrade);
        let tradeType = 'spot';
        if (market['contract']) {
            tradeType = 'contract';
        }
        client.resolve(stored, 'trade::' + tradeType);
    }
    handleTextMessage(client, message) {
        if (message === 'pong') {
            client.lastPong = this.milliseconds();
        }
    }
    handleMessage(client, message) {
        const event = this.safeString(message, 'event');
        if (event === 'pong') {
            client.onPong();
        }
        else if (event !== undefined) {
            const topic = this.safeString(message, 'topic');
            const methods = {
                'kline': this.handleOHLCV,
                'depth': this.handleOrderBook,
                'depth_update': this.handleOrderBook,
                'ticker': this.handleTicker,
                'agg_ticker': this.handleTicker,
                'tickers': this.handleTickers,
                'agg_tickers': this.handleTickers,
                'balance': this.handleBalance,
                'order': this.handleOrder,
                'position': this.handlePosition,
                'fund_rate': this.handleFundingRate,
            };
            if (topic === 'trade') {
                const data = this.safeDict(message, 'data');
                if ((data !== undefined) && (('oi' in data) || ('orderId' in data))) {
                    this.handleMyTrades(client, message);
                }
                else {
                    this.handleTrade(client, message);
                }
            }
            else if ((topic !== undefined) && (topic in methods)) {
                const method = methods[topic];
                method.call(this, client, message);
            }
        }
        else {
            this.handleSubscriptionStatus(client, message);
        }
    }
    ping(client) {
        client.lastPong = this.milliseconds();
        return 'ping';
    }
    handleSubscriptionStatus(client, message) {
        //
        //     {
        //         id: '1763045665228ticker@eth_usdt',
        //         code: 0,
        //         msg: 'SUCCESS',
        //         method: 'unsubscribe'
        //     }
        //
        //     {
        //         code: 0,
        //         msg: 'success',
        //         id: '1764032903806ticker@btc_usdt',
        //         sessionId: '5e1597fffeb08f50-00000001-06401597-943ec6d3c64310dd-9b247bee'
        //     }
        //
        const id = this.safeString(message, 'id');
        const subscriptionsById = this.indexBy(client.subscriptions, 'id');
        if (id !== undefined) {
            const subscription = this.safeDict(subscriptionsById, id, {});
            const unsubscribe = this.safeBool(subscription, 'unsubscribe', false);
            if (unsubscribe) {
                this.handleUnSubscription(client, subscription);
            }
        }
        return message;
    }
    handleUnSubscription(client, subscription) {
        const messageHashes = this.safeStringList(subscription, ['messageHashes']);
        const subMessageHashes = this.safeList(subscription, 'subMessageHashes', []);
        if (messageHashes !== undefined) {
            for (let j = 0; j < messageHashes.length; j++) {
                const unsubHash = messageHashes[j];
                const subHash = this.safeString(subMessageHashes, j);
                this.cleanUnsubscription(client, subHash, unsubHash);
            }
        }
        this.cleanCache(subscription);
    }
    handleErrorMessage(client, message) {
        //
        //    {
        //        "id": "123",
        //        "code": 401,
        //        "msg": "token expire"
        //    }
        //
        const msg = this.safeString(message, 'msg');
        if ((msg === 'invalid_listen_key') || (msg === 'token expire')) {
            if ('token' in client.subscriptions) {
                delete client.subscriptions['token'];
            }
            this.getListenKey(true);
            return false;
        }
        const error = new errors.ExchangeError(this.id + ' ' + this.json(message));
        client.reject(error);
        return false;
    }
}

exports["default"] = xt;
