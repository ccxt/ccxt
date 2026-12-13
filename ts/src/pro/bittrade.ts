
// ----------------------------------------------------------------------------

import bittradeRest from '../bittrade.js';
import { ExchangeError } from '../base/errors.js';
import { ArrayCache, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Int, OrderBook, Trade, Ticker, OHLCV, Dict, Dictionary, int, List } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

// ----------------------------------------------------------------------------

export default class bittrade extends bittradeRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchOrderBook': true,
                'watchTickers': false, // for now
                'watchTicker': true,
                'watchTrades': true,
                'watchTradesForSymbols': false,
                'watchBalance': false, // for now
                'watchOHLCV': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'api': {
                            'public': 'wss://{hostname}/ws',
                            'private': 'wss://{hostname}/ws/v2',
                        },
                    },
                },
            },
            'options': {
                'tradesLimit': 1000,
                'OHLCVLimit': 1000,
                'api': 'api', // or api-aws for clients hosted on AWS
                'ws': {
                    'gunzip': true,
                },
            },
        });
    }

    requestId (): int {
        this.lockId ();
        const requestId: number = this.sum (this.safeInteger (this.options, 'requestId', 0), 1);
        this.options['requestId'] = requestId;
        this.unlockId ();
        return requestId;
    }

    /**
     * @method
     * @name bittrade#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        // only supports a limit of 150 at this time
        const marketId = this.safeString (market, 'id', '');
        const messageHash = 'market.' + marketId + '.detail';
        const api = this.safeString (this.options, 'api', 'api');
        const apiUrls = this.safeDict (this.urls, 'api', {});
        const wsUrls = this.safeDict (apiUrls, 'ws', {});
        const apiWsUrls = this.safeDict (wsUrls, api, {});
        const hostname: Dict = { 'hostname': this.hostname };
        const url = this.implodeParams (apiWsUrls['public'], hostname);
        const requestId: int = this.requestId ();
        const request: Dict = {
            'sub': messageHash,
            'id': requestId.toString (),
        };
        const subscription: Dict = {
            'id': requestId.toString (),
            'messageHash': messageHash,
            'symbol': market['symbol'],
            'params': params,
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
    }

    handleTicker (client: Client, message: Dict): Dict {
        //
        //     {
        //         "ch": "market.btcusdt.detail",
        //         "ts": 1583494163784,
        //         "tick": {
        //             "id": 209988464418,
        //             "low": 8988,
        //             "high": 9155.41,
        //             "open": 9078.91,
        //             "close": 9136.46,
        //             "vol": 237813910.5928412,
        //             "amount": 26184.202558551195,
        //             "version": 209988464418,
        //             "count": 265673
        //         }
        //     }
        //
        const tick = this.safeDict (message, 'tick', {});
        const ch = this.safeString (message, 'ch');
        if (ch === undefined) {
            return message;
        }
        const parts = ch.split ('.');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const ticker = this.parseTicker (tick, market);
        const timestamp = this.safeInteger (message, 'ts');
        ticker['timestamp'] = timestamp;
        ticker['datetime'] = this.iso8601 (timestamp);
        const symbol = this.safeString (ticker, 'symbol');
        this.tickers[(symbol as string)] = ticker;
        client.resolve (ticker, ch);
        return message;
    }

    /**
     * @method
     * @name bittrade#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = this.safeString (market, 'symbol', '');
        // only supports a limit of 150 at this time
        const marketId = this.safeString (market, 'id', '');
        const messageHash = 'market.' + marketId + '.trade.detail';
        const api = this.safeString (this.options, 'api', 'api');
        const apiUrls = this.safeDict (this.urls, 'api', {});
        const wsUrls = this.safeDict (apiUrls, 'ws', {});
        const apiWsUrls = this.safeDict (wsUrls, api, {});
        const hostname: Dict = { 'hostname': this.hostname };
        const url = this.implodeParams (apiWsUrls['public'], hostname);
        const requestId: int = this.requestId ();
        const request: Dict = {
            'sub': messageHash,
            'id': requestId.toString (),
        };
        const subscription: Dict = {
            'id': requestId.toString (),
            'messageHash': messageHash,
            'symbol': symbolValue,
            'params': params,
        };
        const trades: ArrayCache = await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleTrades (client: Client, message: Dict): Dict {
        //
        //     {
        //         "ch": "market.btcusdt.trade.detail",
        //         "ts": 1583495834011,
        //         "tick": {
        //             "id": 105004645372,
        //             "ts": 1583495833751,
        //             "data": [
        //                 {
        //                     "id": 1.050046453727319e+22,
        //                     "ts": 1583495833751,
        //                     "tradeId": 102090727790,
        //                     "amount": 0.003893,
        //                     "price": 9150.01,
        //                     "direction": "sell"
        //                 }
        //             ]
        //         }
        //     }
        //
        const tick = this.safeDict (message, 'tick', {});
        const data: Dict[] = this.safeList (tick, 'data', []);
        const ch = this.safeString (message, 'ch');
        if (ch === undefined) {
            return message;
        }
        const parts = ch.split ('.');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const tradesBySymbol: Dictionary<ArrayCache> = this.trades;
        let tradesCache = (symbol in tradesBySymbol) ? tradesBySymbol[symbol] : undefined;
        if (tradesCache === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            tradesCache = new ArrayCache (limit);
            this.trades[symbol] = tradesCache;
        }
        for (let i = 0; i < data.length; i++) {
            const trade = this.parseTrade (this.safeDict (data, i, {}), market);
            tradesCache.append (trade);
        }
        client.resolve (tradesCache, ch);
        return message;
    }

    /**
     * @method
     * @name bittrade#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = this.safeString (market, 'symbol', '');
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const marketId = this.safeString (market, 'id', '');
        const messageHash = 'market.' + marketId + '.kline.' + interval;
        const api = this.safeString (this.options, 'api', 'api');
        const apiUrls = this.safeDict (this.urls, 'api', {});
        const wsUrls = this.safeDict (apiUrls, 'ws', {});
        const apiWsUrls = this.safeDict (wsUrls, api, {});
        const hostname: Dict = { 'hostname': this.hostname };
        const url = this.implodeParams (apiWsUrls['public'], hostname);
        const requestId: int = this.requestId ();
        const request: Dict = {
            'sub': messageHash,
            'id': requestId.toString (),
        };
        const subscription: Dict = {
            'id': requestId.toString (),
            'messageHash': messageHash,
            'symbol': symbolValue,
            'timeframe': timeframe,
            'params': params,
        };
        const ohlcv: ArrayCacheByTimestamp = await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    handleOHLCV (client: Client, message: Dict) {
        //
        //     {
        //         "ch": "market.btcusdt.kline.1min",
        //         "ts": 1583501786794,
        //         "tick": {
        //             "id": 1583501760,
        //             "open": 9094.5,
        //             "close": 9094.51,
        //             "low": 9094.5,
        //             "high": 9094.51,
        //             "amount": 0.44639786263800907,
        //             "vol": 4059.76919054,
        //             "count": 16
        //         }
        //     }
        //
        const ch = this.safeString (message, 'ch');
        if (ch === undefined) {
            return;
        }
        const parts = ch.split ('.');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const interval = this.safeString (parts, 3);
        const timeframe = this.findTimeframe (interval);
        const symbolOhlcvs: Dictionary<ArrayCacheByTimestamp> = this.safeDict (this.ohlcvs, symbol, {});
        let stored = ((timeframe !== undefined) && (timeframe in symbolOhlcvs)) ? symbolOhlcvs[timeframe] : undefined;
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            stored = new ArrayCacheByTimestamp (limit);
            symbolOhlcvs[timeframe as string] = stored;
            this.ohlcvs[symbol] = symbolOhlcvs;
        }
        const tick = this.safeDict (message, 'tick');
        const parsed = this.parseOHLCV (tick, market);
        stored.append (parsed);
        client.resolve (stored, ch);
    }

    /**
     * @method
     * @name bittrade#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if ((limit !== undefined) && (limit !== 150)) {
            throw new ExchangeError (this.id + ' watchOrderBook accepts limit = 150 only');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = this.safeString (market, 'symbol', '');
        // only supports a limit of 150 at this time
        const limitValue: Int = 150;
        const marketId = this.safeString (market, 'id', '');
        const messageHash = 'market.' + marketId + '.mbp.150';
        const api = this.safeString (this.options, 'api', 'api');
        const apiUrls = this.safeDict (this.urls, 'api', {});
        const wsUrls = this.safeDict (apiUrls, 'ws', {});
        const apiWsUrls = this.safeDict (wsUrls, api, {});
        const hostname: Dict = { 'hostname': this.hostname };
        const url = this.implodeParams (apiWsUrls['public'], hostname);
        const requestId: int = this.requestId ();
        const request: Dict = {
            'sub': messageHash,
            'id': requestId.toString (),
        };
        const subscription: Dict = {
            'id': requestId.toString (),
            'messageHash': messageHash,
            'symbol': symbolValue,
            'limit': limitValue,
            'params': params,
            'method': 'handleOrderBookSubscription',
        };
        const orderbook: WsOrderBook = await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
        return orderbook.limit ();
    }

    handleOrderBookSnapshot (client: Client, message: Dict, subscription: Dict) {
        //
        //     {
        //         "id": 1583473663565,
        //         "rep": "market.btcusdt.mbp.150",
        //         "ts": 1774979531056,
        //         "status": "ok",
        //         "data": {
        //             "seqNum": 104999417756,
        //             "bids": [
        //                 [9058.27, 0],
        //                 [9058.43, 0],
        //                 [9058.99, 0],
        //             ],
        //             "asks": [
        //                 [9084.27, 0.2],
        //                 [9085.69, 0],
        //                 [9085.81, 0],
        //             ]
        //         }
        //     }
        //
        const symbol = this.safeString (subscription, 'symbol');
        const messageHash = this.safeString (subscription, 'messageHash');
        const timestamp = this.safeInteger (message, 'ts');
        const orderbooks: Dictionary<WsOrderBook> = this.orderbooks;
        if ((symbol === undefined) || !(symbol in orderbooks)) {
            // the book was removed (unwatch/cleanCache) before the snapshot arrived
            return;
        }
        const orderbook = orderbooks[symbol];
        const data = this.safeDict (message, 'data');
        const snapshot = this.parseOrderBook (data, symbol);
        snapshot['nonce'] = this.safeInteger (data, 'seqNum');
        snapshot['timestamp'] = timestamp;
        snapshot['datetime'] = this.iso8601 (timestamp);
        orderbook.reset (snapshot);
        // unroll the accumulated deltas
        const messages: List = orderbook.cache;
        for (let i = 0; i < messages.length; i++) {
            const messageItem = this.safeDict (messages, i, {});
            this.handleOrderBookMessage (client, messageItem, orderbook);
        }
        this.orderbooks[symbol] = orderbook;
        client.resolve (orderbook, messageHash);
    }

    async watchOrderBookSnapshot (client: Client, message: Dict, subscription: Dict) {
        const messageHash = this.safeString (subscription, 'messageHash');
        try {
            const symbol = this.safeString (subscription, 'symbol');
            const limit = this.safeInteger (subscription, 'limit');
            const params = this.safeDict (subscription, 'params');
            const api = this.safeString (this.options, 'api', 'api');
            const apiUrls = this.safeDict (this.urls, 'api', {});
            const wsUrls = this.safeDict (apiUrls, 'ws', {});
            const apiWsUrls = this.safeDict (wsUrls, api, {});
            const hostname: Dict = { 'hostname': this.hostname };
            const url = this.implodeParams (apiWsUrls['public'], hostname);
            const requestId: int = this.requestId ();
            const request: Dict = {
                'req': messageHash,
                'id': requestId.toString (),
            };
            // this is a temporary subscription by a specific requestId
            // it has a very short lifetime until the snapshot is received over ws
            const snapshotSubscription: Dict = {
                'id': requestId.toString (),
                'messageHash': messageHash,
                'symbol': symbol,
                'limit': limit,
                'params': params,
                'method': 'handleOrderBookSnapshot',
            };
            const orderbook: WsOrderBook = await this.watch (url, requestId.toString (), request, requestId.toString (), snapshotSubscription);
            return orderbook.limit ();
        } catch (e) {
            delete client.subscriptions[(messageHash as string)];
            client.reject (e, messageHash);
        }
        return undefined;
    }

    override handleDelta (bookside: any, delta: any) {
        const price = this.safeFloat (delta, 0);
        const amount = this.safeFloat (delta, 1);
        bookside.store (price, amount);
    }

    handleOrderBookMessage (client: Client, message: Dict, orderbook: WsOrderBook) {
        //
        //     {
        //         "ch": "market.btcusdt.mbp.150",
        //         "ts": 1583472025885,
        //         "tick": {
        //             "seqNum": 104998984994,
        //             "prevSeqNum": 104998984977,
        //             "bids": [
        //                 [9058.27, 0],
        //                 [9058.43, 0],
        //                 [9058.99, 0],
        //             ],
        //             "asks": [
        //                 [9084.27, 0.2],
        //                 [9085.69, 0],
        //                 [9085.81, 0],
        //             ]
        //         }
        //     }
        //
        const tick = this.safeDict (message, 'tick', {});
        const seqNum = this.safeInteger (tick, 'seqNum');
        const prevSeqNum = this.safeInteger (tick, 'prevSeqNum');
        if ((prevSeqNum === undefined) || (seqNum === undefined)) {
            return orderbook;
        }
        const nonce = this.safeInteger (orderbook, 'nonce');
        if ((nonce !== undefined) && (prevSeqNum <= nonce) && (seqNum > nonce)) {
            const asks = this.safeList (tick, 'asks', []);
            const bids = this.safeList (tick, 'bids', []);
            this.handleDeltas (orderbook['asks'], asks);
            this.handleDeltas (orderbook['bids'], bids);
            orderbook['nonce'] = seqNum;
            const timestamp = this.safeInteger (message, 'ts');
            orderbook['timestamp'] = timestamp;
            orderbook['datetime'] = this.iso8601 (timestamp);
        }
        return orderbook;
    }

    handleOrderBook (client: Client, message: Dict) {
        //
        // deltas
        //
        //     {
        //         "ch": "market.btcusdt.mbp.150",
        //         "ts": 1583472025885,
        //         "tick": {
        //             "seqNum": 104998984994,
        //             "prevSeqNum": 104998984977,
        //             "bids": [
        //                 [9058.27, 0],
        //                 [9058.43, 0],
        //                 [9058.99, 0],
        //             ],
        //             "asks": [
        //                 [9084.27, 0.2],
        //                 [9085.69, 0],
        //                 [9085.81, 0],
        //             ]
        //         }
        //     }
        //
        const messageHash = this.safeString (message, 'ch');
        const ch = this.safeString (message, 'ch');
        if (ch === undefined) {
            return;
        }
        const parts = ch.split ('.');
        const marketId = this.safeString (parts, 1);
        const symbol = this.safeSymbol (marketId);
        const orderbooks: Dictionary<WsOrderBook> = this.orderbooks;
        if (!(symbol in orderbooks)) {
            // no active subscription holds a book for this symbol, drop the delta
            return;
        }
        const orderbook = orderbooks[symbol];
        if (this.safeInteger (orderbook, 'nonce') === undefined) {
            orderbook.cache.push (message);
        } else {
            this.handleOrderBookMessage (client, message, orderbook);
            client.resolve (orderbook, messageHash);
        }
    }

    handleOrderBookSubscription (client: Client, message: Dict, subscription: Dict) {
        const symbol = this.safeString (subscription, 'symbol');
        if (symbol === undefined) {
            return;
        }
        const limit = this.safeInteger (subscription, 'limit');
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({}, limit);
        }
        const orderbook = this.orderbooks[symbol];
        orderbook['nonce'] = undefined;
        orderbook.cache = [];
        // watch the snapshot in a separate async call
        this.spawn (this.watchOrderBookSnapshot, client, message, subscription);
    }

    handleSubscriptionStatus (client: Client, message: Dict) {
        //
        //     {
        //         "id": 1583414227,
        //         "status": "ok",
        //         "subbed": "market.btcusdt.mbp.150",
        //         "ts": 1583414229143
        //     }
        //
        const id = this.safeString (message, 'id');
        if (id === undefined) {
            return;
        }
        const subscriptionsById = this.indexBy (client.subscriptions, 'id');
        const subscription = this.safeDict (subscriptionsById, id);
        if (subscription !== undefined) {
            const method = this.safeString (subscription, 'method');
            if (method === 'handleOrderBookSnapshot') {
                this.handleOrderBookSnapshot (client, message, subscription);
                return;
            } else if (method === 'handleOrderBookSubscription') {
                this.handleOrderBookSubscription (client, message, subscription);
                return;
            }
            // clean up
            if (id in client.subscriptions) {
                delete client.subscriptions[id];
            }
        }
    }

    handleSystemStatus (client: Client, message: Dict): Dict {
        //
        // todo: answer the question whether handleSystemStatus should be renamed
        // and unified as handleStatus for any usage pattern that
        // involves system status and maintenance updates
        //
        //     {
        //         "id": "1578090234088", // connectId
        //         "type": "welcome",
        //     }
        //
        return message;
    }

    handleSubject (client: Client, message: Dict) {
        //
        //     {
        //         "ch": "market.btcusdt.mbp.150",
        //         "ts": 1583472025885,
        //         "tick": {
        //             "seqNum": 104998984994,
        //             "prevSeqNum": 104998984977,
        //             "bids": [
        //                 [9058.27, 0],
        //                 [9058.43, 0],
        //                 [9058.99, 0],
        //             ],
        //             "asks": [
        //                 [9084.27, 0.2],
        //                 [9085.69, 0],
        //                 [9085.81, 0],
        //             ]
        //         }
        //     }
        //
        const ch = this.safeString (message, 'ch');
        if (ch === undefined) {
            return;
        }
        const parts = ch.split ('.');
        const type = this.safeString (parts, 0);
        if (type === 'market') {
            const methodName = this.safeString (parts, 2);
            const methods: Dict = {
                'mbp': this.handleOrderBook,
                'detail': this.handleTicker,
                'trade': this.handleTrades,
                'kline': this.handleOHLCV,
                // ...
            };
            if ((methodName !== undefined) && (methodName in methods)) {
                const method = methods[methodName];
                method.call (this, client, message);
            }
        }
    }

    async pong (client: Client, message: Dict) {
        //
        //     { ping: 1583491673714 }
        //
        await client.send ({ 'pong': this.safeInteger (message, 'ping') });
    }

    handlePing (client: Client, message: Dict) {
        this.spawn (this.pong, client, message);
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     {
        //         "ts": 1586323747018,
        //         "status": "error",
        //         'err-code': "bad-request",
        //         'err-msg': "invalid mbp.150.symbol linkusdt",
        //         "id": "2"
        //     }
        //
        const status = this.safeString (message, 'status');
        if (status === 'error') {
            const id = this.safeString (message, 'id');
            if (id === undefined) {
                return false;
            }
            const subscriptionsById = this.indexBy (client.subscriptions, 'id');
            const subscription = this.safeDict (subscriptionsById, id);
            if (subscription !== undefined) {
                const errorCode = this.safeString (message, 'err-code');
                const errorMessage = this.safeString (message, 'err-msg');
                const feedback = this.id + ' ' + this.json (message);
                try {
                    this.throwBroadlyMatchedException (this.exceptions['broad'], errorMessage, feedback);
                    this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
                    throw new ExchangeError (feedback);
                } catch (e) {
                    const messageHash = this.safeString (subscription, 'messageHash');
                    client.reject (e, messageHash);
                    client.reject (e, id);
                    if (id in client.subscriptions) {
                        delete client.subscriptions[id];
                    }
                }
            }
            return false;
        }
        return true;
    }

    override handleMessage (client: Client, message: Dict) {
        if (this.handleErrorMessage (client, message) === true) {
            //
            //     {"id":1583414227,"status":"ok","subbed":"market.btcusdt.mbp.150","ts":1583414229143}
            //
            //           ________________________
            //
            // sometimes bittrade responds with half of a JSON response like
            //
            //     " {"ch":"market.ethbtc.m "
            //
            // this is passed to handleMessage as a string since it failed to be decoded as JSON
            //
            if (this.safeString (message, 'id') !== undefined) {
                this.handleSubscriptionStatus (client, message);
            } else if (this.safeString (message, 'ch') !== undefined) {
                // route by channel aka topic aka subject
                this.handleSubject (client, message);
            } else if (this.safeString (message, 'ping') !== undefined) {
                this.handlePing (client, message);
            }
        }
    }
}

