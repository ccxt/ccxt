
//  ---------------------------------------------------------------------------

import hashkeyRest from '../hashkey.js';
import { AuthenticationError, ExchangeError, NetworkError } from '../base/errors.js';
import type { List, BalanceAccount, Balances, Dict, Dictionary, Int, Market, OHLCV, Order, OrderBook, Position, Str, Strings, Ticker, Trade, MarketInterface, NullableDict, NullableList } from '../base/types.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

//  ---------------------------------------------------------------------------

export default class hashkey extends hashkeyRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'watchMyTrades': true,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': true,
                'watchTrades': true,
                'watchTradesForSymbols': false,
                'watchPositions': false,
                'unWatchOHLCV': true,
                'unWatchOrderBook': true,
                'unWatchTicker': true,
                'unWatchTrades': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'public': 'wss://stream-glb.hashkey.com/quote/ws/v1',
                        'private': 'wss://stream-glb.hashkey.com/api/v1/ws',
                    },
                    'test': {
                        'ws': {
                            'public': 'wss://stream-glb.sim.hashkeydev.com/quote/ws/v1',
                            'private': 'wss://stream-glb.sim.hashkeydev.com/api/v1/ws',
                        },
                    },
                },
            },
            'options': {
                'listenKeyRefreshRate': 3600000,
                'listenKey': undefined,
                'watchBalance': {
                    'fetchBalanceSnapshot': true, // or false
                    'awaitBalanceSnapshot': false, // whether to wait for the balance snapshot before providing updates
                },
            },
            'streaming': {
                'keepAlive': 10000,
            },
        });
    }

    wathPublic (market: MarketInterface, subscriptionTopic: 'realtimes', messageHash: string, params?: Dict): Promise<Ticker>;
    wathPublic (market: MarketInterface, subscriptionTopic: 'trade', messageHash: string, params?: Dict): Promise<ArrayCache>;
    wathPublic (market: MarketInterface, subscriptionTopic: 'depth', messageHash: string, params?: Dict): Promise<WsOrderBook>;
    wathPublic (market: MarketInterface, subscriptionTopic: `kline_${string}`, messageHash: string, params?: Dict): Promise<ArrayCacheByTimestamp>;
    wathPublic (market: MarketInterface, subscriptionTopic: string, messageHash: string, params?: Dict): Promise<ArrayCacheByTimestamp | Ticker | ArrayCache | WsOrderBook>;
    async wathPublic (market: MarketInterface, topic: string, messageHash: string, params: Dict = {}): Promise<ArrayCacheByTimestamp | Ticker | ArrayCache | WsOrderBook> {
        const request: Dict = {
            'symbol': market['id'],
            'topic': topic,
            'event': 'sub',
        };
        const url: string = this.urls['api']['ws']['public'];
        return await this.watch (url, messageHash, this.deepExtend (request, params), messageHash);
    }

    /**
     * @ignore
     * @method
     * @name hashkey#unSubscribePublic
     * @description sends a cancel request for a public topic and drops the subscription and its cache
     * @param {object} market the market to unsubscribe from
     * @param {string} topic exchange topic name the subscription was opened with
     * @param {string} subHash the messageHash the watch method subscribed with
     * @param {object} subscription the cache to clean, see cleanCache
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    async unSubscribePublic (market: MarketInterface, topic: string, subHash: string, subscription: Dict, params: Dict = {}): Promise<boolean> {
        const url: string = this.urls['api']['ws']['public'];
        const client = this.client (url);
        const isSubscribed = (subHash in client.subscriptions);
        const request: Dict = {
            'symbol': market['id'],
            'topic': topic,
            'event': 'cancel',
        };
        const message: Dict = this.deepExtend (request, params);
        try {
            if (isSubscribed) {
                // Queue behind any subscribe still waiting for the connection or throttle.
                await this.sendWsMessage (url, message);
            } else {
                // Best effort only: do not open a new connection just to cancel.
                await client.send (message);
            }
        } catch (e) {
            if (isSubscribed) {
                throw new NetworkError (this.id + ' could not unsubscribe ' + subHash);
            }
        }
        // HashKey does not acknowledge cancels. Clean up after the write, but do not
        // remove a new watch started during a best-effort cancel.
        if (isSubscribed || !(subHash in client.subscriptions)) {
            this.cleanCache (subscription);
            const unsubHash = 'unsubscribe:' + subHash;
            this.cleanUnsubscription (client, subHash, unsubHash);
        }
        return true;
    }

    async watchPrivate (messageHash: string): Promise<ArrayCache> {
        const listenKey = await this.authenticate ();
        const url = this.getPrivateUrl (listenKey);
        return await this.watch (url, messageHash, undefined, messageHash);
    }

    getPrivateUrl (listenKey: Str): string {
        const wsUrl: Str = this.urls['api']['ws']['private'];
        if ((wsUrl === undefined) || (listenKey === undefined)) {
            throw new ExchangeError (this.id + ' getPrivateUrl() requires a private websocket url and a listen key');
        }
        return wsUrl + '/' + listenKey;
    }

    /**
     * @method
     * @name hashkey#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.binary] true or false - default false
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const topic: `kline_${string}` = `kline_${interval}`;
        const messageHash = 'ohlcv:' + symbolValue + ':' + timeframe;
        const ohlcv: ArrayCacheByTimestamp = await this.wathPublic (market, topic, messageHash, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    /**
     * @method
     * @name hashkey#unWatchOHLCV
     * @description stops watching candlesticks for a market and timeframe
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified symbol of the market to unwatch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const topic = 'kline_' + interval;
        const subHash = 'ohlcv:' + symbolValue + ':' + timeframe;
        const subscription: Dict = {
            'topic': 'ohlcv',
            'symbolsAndTimeframes': [ [ symbolValue, timeframe ] ],
        };
        return await this.unSubscribePublic (market, topic, subHash, subscription, params);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         "symbol": "DOGEUSDT",
        //         "symbolName": "DOGEUSDT",
        //         "topic": "kline",
        //         "params": {
        //             "realtimeInterval": "24h",
        //             "klineType": "1m"
        //         },
        //         "data": [
        //             {
        //                 "t": 1722861660000,
        //                 "s": "DOGEUSDT",
        //                 "sn": "DOGEUSDT",
        //                 "c": "0.08389",
        //                 "h": "0.08389",
        //                 "l": "0.08389",
        //                 "o": "0.08389",
        //                 "v": "0"
        //             }
        //         ],
        //         "f": true,
        //         "sendTime": 1722861664258,
        //         "shared": false
        //     }
        //
        const marketId = this.safeString (message, 'symbol');
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const params = this.safeDict (message, 'params');
        const klineType = this.safeString (params, 'klineType');
        const timeframe = this.findTimeframe (klineType);
        if (timeframe === undefined) {
            return;
        }
        const messageHash = 'ohlcv:' + symbol + ':' + timeframe;
        if (!(messageHash in client.subscriptions)) {
            // Ignore candles still in flight after cancellation.
            return;
        }
        const ohlcvsBySymbol: Dictionary<Dictionary<ArrayCacheByTimestamp>> = this.ohlcvs;
        const symbolOhlcvs: Dictionary<ArrayCacheByTimestamp> = this.safeDict (ohlcvsBySymbol, symbol, {});
        if (!(timeframe in symbolOhlcvs)) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            symbolOhlcvs[timeframe] = new ArrayCacheByTimestamp (limit);
            ohlcvsBySymbol[symbol] = symbolOhlcvs;
            this.ohlcvs = ohlcvsBySymbol;
        }
        const data = this.safeList (message, 'data', []);
        const stored: ArrayCacheByTimestamp = symbolOhlcvs[timeframe];
        for (let i = 0; i < data.length; i++) {
            const candle = this.safeDict (data, i, {});
            const parsed = this.parseWsOHLCV (candle, market);
            stored.append (parsed);
        }
        client.resolve (stored, messageHash);
    }

    override parseWsOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //     {
        //         "t": 1722861660000,
        //         "s": "DOGEUSDT",
        //         "sn": "DOGEUSDT",
        //         "c": "0.08389",
        //         "h": "0.08389",
        //         "l": "0.08389",
        //         "o": "0.08389",
        //         "v": "0"
        //     }
        //
        return [
            this.safeInteger (ohlcv, 't'),
            this.safeNumber (ohlcv, 'o'),
            this.safeNumber (ohlcv, 'h'),
            this.safeNumber (ohlcv, 'l'),
            this.safeNumber (ohlcv, 'c'),
            this.safeNumber (ohlcv, 'v'),
        ];
    }

    /**
     * @method
     * @name hashkey#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.binary] true or false - default false
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const topic = 'realtimes';
        const messageHash = 'ticker:' + symbolValue;
        return await this.wathPublic (market, topic, messageHash, params);
    }

    /**
     * @method
     * @name hashkey#unWatchTicker
     * @description stops watching the ticker for a market
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified symbol of the market to unwatch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const subHash = 'ticker:' + symbolValue;
        const subscription: Dict = {
            'topic': 'ticker',
            'symbols': [ symbolValue ],
        };
        return await this.unSubscribePublic (market, 'realtimes', subHash, subscription, params);
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //     {
        //         "symbol": "ETHUSDT",
        //         "symbolName": "ETHUSDT",
        //         "topic": "realtimes",
        //         "params": {
        //             "realtimeInterval": "24h"
        //         },
        //         "data": [
        //             {
        //                 "t": 1722864411064,
        //                 "s": "ETHUSDT",
        //                 "sn": "ETHUSDT",
        //                 "c": "2195",
        //                 "h": "2918.85",
        //                 "l": "2135.5",
        //                 "o": "2915.78",
        //                 "v": "666.5019",
        //                 "qv": "1586902.757079",
        //                 "m": "-0.2472",
        //                 "e": 301
        //             }
        //         ],
        //         "f": false,
        //         "sendTime": 1722864411086,
        //         "shared": false
        //     }
        //
        const data = this.safeList (message, 'data', []);
        const ticker = this.parseTicker (this.safeDict (data, 0, {}));
        const symbol = this.safeString (ticker, 'symbol', '');
        const messageHash = 'ticker:' + symbol;
        if (!(messageHash in client.subscriptions)) {
            // a ticker hashkey pushed before it processed an unWatchTicker, which it does not acknowledge
            return;
        }
        this.tickers[(symbol as string)] = ticker;
        client.resolve (ticker, messageHash);
    }

    /**
     * @method
     * @name hashkey#watchTrades
     * @description watches information on multiple trades made in a market
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.binary] true or false - default false
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const topic = 'trade';
        const messageHash = 'trades:' + symbolValue;
        const trades: ArrayCache = await this.wathPublic (market, topic, messageHash, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name hashkey#unWatchTrades
     * @description stops watching trades for a market
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const subHash = 'trades:' + symbolValue;
        const subscription: Dict = {
            'topic': 'trades',
            'symbols': [ symbolValue ],
        };
        return await this.unSubscribePublic (market, 'trade', subHash, subscription, params);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "symbol": "ETHUSDT",
        //         "symbolName": "ETHUSDT",
        //         "topic": "trade",
        //         "params": {
        //             "realtimeInterval": "24h"
        //         },
        //         "data": [
        //             {
        //                 "v": "1745922896272048129",
        //                 "t": 1722866228075,
        //                 "p": "2340.41",
        //                 "q": "0.0132",
        //                 "m": true
        //             },
        //             ...
        //         ],
        //         "f": true,
        //         "sendTime": 1722869464248,
        //         "channelId": "668498fffeba4108-00000001-00113184-562e27d215e43f9c-c188b319",
        //         "shared": false
        //     }
        //
        const marketId = this.safeString (message, 'symbol');
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const messageHash = 'trades:' + symbol;
        if (!(messageHash in client.subscriptions)) {
            // Ignore trades still in flight after cancellation.
            return;
        }
        const tradesBySymbol: Dictionary<ArrayCache> = this.trades;
        if (!(symbol in tradesBySymbol)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            tradesBySymbol[symbol] = new ArrayCache (limit);
            this.trades = tradesBySymbol;
        }
        const stored: ArrayCache = tradesBySymbol[symbol];
        let data: NullableList = this.safeList (message, 'data');
        if (data !== undefined) {
            data = this.sortBy (data, 't');
            for (let i = 0; i < data.length; i++) {
                const trade = this.safeDict (data, i);
                const parsed = this.parseWsTrade (trade, market);
                stored.append (parsed);
            }
        }
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name hashkey#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return.
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const topic = 'depth';
        const messageHash = 'orderbook:' + symbolValue;
        const orderbook: WsOrderBook = await this.wathPublic (market, topic, messageHash, params);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name hashkey#unWatchOrderBook
     * @description stops watching the order book for a market
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#public-stream
     * @param {string} symbol unified symbol of the market to unwatch the order book for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const subHash = 'orderbook:' + symbolValue;
        const subscription: Dict = {
            'topic': 'orderbook',
            'symbols': [ symbolValue ],
        };
        return await this.unSubscribePublic (market, 'depth', subHash, subscription, params);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "symbol": "ETHUSDT",
        //         "symbolName": "ETHUSDT",
        //         "topic": "depth",
        //         "params": { "realtimeInterval": "24h" },
        //         "data": [
        //             {
        //                 "e": 301,
        //                 "s": "ETHUSDT",
        //                 "t": 1722873144371,
        //                 "v": "84661262_18",
        //                 "b": [
        //                     [ "1650", "0.0864" ],
        //                     ...
        //                 ],
        //                 "a": [
        //                     ["4085", "0.0074" ],
        //                     ...
        //                 ],
        //                 "o": 0
        //             }
        //         ],
        //         "f": false,
        //         "sendTime": 1722873144589,
        //         "channelId": "2265aafffe68b588-00000001-0011510c-9e9ca710b1500854-551830bd",
        //         "shared": false
        //     }
        //
        const marketId = this.safeString (message, 'symbol');
        const symbol = this.safeSymbol (marketId);
        const messageHash = 'orderbook:' + symbol;
        if (!(messageHash in client.subscriptions)) {
            // Ignore snapshots still in flight after cancellation.
            return;
        }
        const orderbooks: Dictionary<WsOrderBook> = this.orderbooks;
        if (!(symbol in orderbooks)) {
            orderbooks[symbol] = this.orderBook ({});
            this.orderbooks = orderbooks;
        }
        const orderbook: WsOrderBook = orderbooks[symbol];
        const data = this.safeList (message, 'data', []);
        const dataEntry = this.safeDict (data, 0);
        const timestamp = this.safeInteger (dataEntry, 't');
        const snapshot = this.parseOrderBook (dataEntry, symbol, timestamp, 'b', 'a');
        orderbook.reset (snapshot);
        orderbook['nonce'] = this.safeInteger (message, 'id');
        this.orderbooks[symbol] = orderbook;
        client.resolve (orderbook, messageHash);
    }

    /**
     * @method
     * @name hashkey#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#private-stream
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'orders';
        const symbolResolved = (symbol !== undefined) ? this.symbol (symbol) : symbol;
        if (symbol !== undefined) {
            messageHash = 'orders' + ':' + this.symbol (symbol);
        }
        const orders: ArrayCache = await this.watchPrivate (messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    handleOrder (client: Client, message: Dict): void {
        //
        // swap
        //     {
        //         "e": "contractExecutionReport",
        //         "E": "1723037391181",
        //         "s": "ETHUSDT-PERPETUAL",
        //         "c": "1723037389677",
        //         "S": "BUY_OPEN",
        //         "o": "LIMIT",
        //         "f": "IOC",
        //         "q": "1",
        //         "p": "2561.75",
        //         "X": "FILLED",
        //         "i": "1747358716129257216",
        //         "l": "1",
        //         "z": "1",
        //         "L": "2463.36",
        //         "n": "0.001478016",
        //         "N": "USDT",
        //         "u": true,
        //         "w": true,
        //         "m": false,
        //         "O": "1723037391140",
        //         "Z": "2463.36",
        //         "C": false,
        //         "v": "5",
        //         "reqAmt": "0",
        //         "d": "1747358716255075840",
        //         "r": "0",
        //         "V": "2463.36",
        //         "P": "0",
        //         "lo": false,
        //         "lt": ""
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const parsed = this.parseWsOrder (message);
        const orders = this.orders;
        orders.append (parsed);
        const messageHash = 'orders';
        client.resolve (orders, messageHash);
        const symbol = this.safeString (parsed, 'symbol', '');
        const symbolSpecificMessageHash = messageHash + ':' + symbol;
        client.resolve (orders, symbolSpecificMessageHash);
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        const marketId = this.safeString (order, 's');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (order, 'O');
        const rawSide = this.safeStringLower (order, 'S');
        const side = this.parseOrderSideValue (rawSide);
        const rawType = this.safeString (order, 'o');
        const rawTimeInForce = this.safeString (order, 'f');
        const timeInForce = this.parseOrderTimeInForceValue (rawType, rawTimeInForce);
        let type: Str = this.parseOrderType (rawType);
        if (marketResolved['contract']) { // swap orders are always have type 'LIMIT', thus we can not define the correct type
            type = undefined;
        }
        return this.safeOrder ({
            'id': this.safeString (order, 'i'),
            'clientOrderId': this.safeString (order, 'c'),
            'datetime': this.iso8601 (timestamp),
            'timestamp': timestamp,
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': undefined,
            'status': this.parseOrderStatus (this.safeString (order, 'X')),
            'symbol': marketResolved['symbol'],
            'type': type,
            'timeInForce': timeInForce,
            'side': side,
            'price': this.safeString (order, 'p'),
            'average': this.safeString (order, 'V'),
            'amount': this.omitZero ((this.safeString (order, 'q') as string)),
            'filled': this.safeString (order, 'z'),
            'remaining': this.safeString (order, 'r'),
            'stopPrice': undefined,
            'triggerPrice': undefined,
            'takeProfitPrice': undefined,
            'stopLossPrice': undefined,
            'cost': this.omitZero ((this.safeString (order, 'Z') as string)),
            'trades': undefined,
            'fee': {
                'currency': this.safeCurrencyCode (this.safeString (order, 'N')),
                'amount': this.omitZero ((this.safeString (order, 'n') as string)),
            },
            'reduceOnly': this.parseOrderReduceOnlyValue (rawSide),
            'postOnly': this.parseOrderPostOnlyValue (rawType, rawTimeInForce),
            'info': order,
        }, marketResolved);
    }

    /**
     * @method
     * @name hashkey#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#private-stream
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'myTrades';
        const symbolResolved = (symbol !== undefined) ? this.symbol (symbol) : symbol;
        if (symbol !== undefined) {
            messageHash = 'myTrades' + ':' + this.symbol (symbol);
        }
        const trades: ArrayCache = await this.watchPrivate (messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleMyTrade (client: Client, message: Dict, subscription: Dict = {}): void {
        //
        //     {
        //         "e": "ticketInfo",
        //         "E": "1723037391156",
        //         "s": "ETHUSDT-PERPETUAL",
        //         "q": "1.00",
        //         "t": "1723037391147",
        //         "p": "2463.36",
        //         "T": "1747358716187197441",
        //         "o": "1747358716129257216",
        //         "c": "1723037389677",
        //         "a": "1735619524953226496",
        //         "m": false,
        //         "S": "BUY"
        //     }
        //
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const tradesArray = this.myTrades;
        const parsed = this.parseWsTrade (message);
        tradesArray.append (parsed);
        this.myTrades = tradesArray;
        const messageHash = 'myTrades';
        client.resolve (tradesArray, messageHash);
        const symbol = this.safeString (parsed, 'symbol', '');
        const symbolSpecificMessageHash = messageHash + ':' + symbol;
        client.resolve (tradesArray, symbolSpecificMessageHash);
    }

    override parseWsTrade (trade: NullableDict, market: Market = undefined): Trade {
        //
        // watchTrades
        //     {
        //         "v": "1745922896272048129",
        //         "t": 1722866228075,
        //         "p": "2340.41",
        //         "q": "0.0132",
        //         "m": true
        //     }
        //
        // watchMyTrades
        //     {
        //         "e": "ticketInfo",
        //         "E": "1723037391156",
        //         "s": "ETHUSDT-PERPETUAL",
        //         "q": "1.00",
        //         "t": "1723037391147",
        //         "p": "2463.36",
        //         "T": "1747358716187197441",
        //         "o": "1747358716129257216",
        //         "c": "1723037389677",
        //         "a": "1735619524953226496",
        //         "m": false,
        //         "S": "BUY"
        //     }
        //
        const marketId = this.safeString (trade, 's');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (trade, 't');
        const isBuyerMaker = this.safeBool (trade, 'm');
        const isPublicTrade = this.safeString (trade, 'e') === undefined;
        let side: Str = undefined;
        let takerOrMaker: Str = undefined;
        if (isBuyerMaker !== undefined) {
            if (isPublicTrade) {
                takerOrMaker = 'taker';
                side = isBuyerMaker ? 'sell' : 'buy';
            } else {
                takerOrMaker = isBuyerMaker ? 'maker' : 'taker';
                side = this.safeStringLower (trade, 'S');
            }
        }
        return this.safeTrade ({
            'id': this.safeString2 (trade, 'v', 'T'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'side': side,
            'price': this.safeString (trade, 'p'),
            'amount': this.safeString (trade, 'q'),
            'cost': undefined,
            'takerOrMaker': takerOrMaker,
            'type': undefined,
            'order': this.safeString (trade, 'o'),
            'fee': undefined,
            'info': trade,
        }, marketResolved);
    }

    /**
     * @method
     * @name hashkey#watchPositions
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#private-stream
     * @description watch all open positions
     * @param {string[]} [symbols] list of unified market symbols to watch positions for
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const listenKey = await this.authenticate ();
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const messageHash = 'positions';
        const messageHashes: string[] = [];
        if (symbolsNormalized === undefined) {
            messageHashes.push (messageHash);
        } else {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const symbol = symbolsNormalized[i];
                messageHashes.push (messageHash + ':' + symbol);
            }
        }
        const url = this.getPrivateUrl (listenKey);
        const positions = await this.watchMultiple (url, messageHashes, undefined, messageHashes);
        if (this.newUpdates) {
            return positions;
        }
        return this.filterBySymbolsSinceLimit (this.positions, symbolsNormalized, since, limit, true);
    }

    handlePosition (client: Client, message: Dict): void {
        //
        //     {
        //         "e": "outboundContractPositionInfo",
        //         "E": "1723084699801",
        //         "A": "1735619524953226496",
        //         "s": "ETHUSDT-PERPETUAL",
        //         "S": "LONG",
        //         "p": "2429.6",
        //         "P": "2",
        //         "a": "2",
        //         "f": "10760.14",
        //         "m": "1.0085",
        //         "r": "-0.0029",
        //         "up": "0.0478",
        //         "pr": "0.0492",
        //         "pv": "4.8592",
        //         "v": "5.00",
        //         "mt": "CROSS",
        //         "mm": "0.0367"
        //     }
        //
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const positions = this.positions;
        const parsed = this.parseWsPosition (message);
        positions.append (parsed);
        const messageHash = 'positions';
        client.resolve (parsed, messageHash);
        const symbol = this.safeString (parsed, 'symbol', '');
        client.resolve (parsed, messageHash + ':' + symbol);
    }

    parseWsPosition (position: Dict, market: Market = undefined): Position {
        const marketId = this.safeString (position, 's');
        const marketResolved: Market = this.safeMarket (marketId);
        const timestamp = this.safeInteger (position, 'E');
        return this.safePosition ({
            'symbol': marketResolved['symbol'],
            'id': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'contracts': this.safeNumber (position, 'P'),
            'contractSize': undefined,
            'side': this.safeStringLower (position, 'S'),
            'notional': this.safeNumber (position, 'pv'),
            'leverage': this.safeInteger (position, 'v'),
            'unrealizedPnl': this.safeNumber (position, 'up'),
            'realizedPnl': this.safeNumber (position, 'r'),
            'collateral': undefined,
            'entryPrice': this.safeNumber (position, 'p'),
            'markPrice': undefined,
            'liquidationPrice': this.safeNumber (position, 'f'),
            'marginMode': this.safeStringLower (position, 'mt'),
            'hedged': true,
            'maintenanceMargin': this.safeNumber (position, 'mm'),
            'maintenanceMarginPercentage': undefined,
            'initialMargin': this.safeNumber (position, 'm'), // todo check
            'initialMarginPercentage': undefined,
            'marginRatio': undefined,
            'lastUpdateTimestamp': undefined,
            'lastPrice': undefined,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
            'percentage': undefined,
            'info': position,
        });
    }

    /**
     * @method
     * @name hashkey#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://hashkeyglobal-apidoc.readme.io/reference/websocket-api#private-stream
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap' - the type of the market to watch balance for (default 'spot')
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        const listenKey = await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const type = 'spot';
        const typeMarketType = this.handleMarketTypeAndParams ('watchBalance', undefined, params, type)[0];
        const messageHash = 'balance:' + typeMarketType;
        const url = this.getPrivateUrl (listenKey);
        const client = this.client (url);
        this.setBalanceCache (client, typeMarketType, messageHash);
        const [ fetchBalanceSnapshot ] = this.handleOptionBoolAndParams (this.options, 'watchBalance', 'fetchBalanceSnapshot', true);
        const [ awaitBalanceSnapshot ] = this.handleOptionBoolAndParams (this.options, 'watchBalance', 'awaitBalanceSnapshot', false);
        if (fetchBalanceSnapshot && awaitBalanceSnapshot) {
            await client.future (typeMarketType + ':fetchBalanceSnapshot');
        }
        return await this.watch (url, messageHash, undefined, messageHash);
    }

    setBalanceCache (client: Client, type: string, subscribeHash: string): void {
        if (subscribeHash in client.subscriptions) {
            return;
        }
        const options: Dict = this.options['watchBalance'];
        const snapshot = this.safeBool (options, 'fetchBalanceSnapshot', true);
        if (snapshot) {
            const messageHash = type + ':fetchBalanceSnapshot';
            if (!(messageHash in client.futures)) {
                client.future (messageHash);
                this.spawn (this.loadBalanceSnapshot, client, messageHash, type);
            }
        }
        this.balance[type] = {};
        // without this comment, transpilation breaks for some reason...
    }

    async loadBalanceSnapshot (client: Client, messageHash: string, type: string): Promise<void> {
        const response = await this.fetchBalance ({ 'type': type });
        const balance = this.extend (response, this.safeDict (this.balance, type, {}));
        this.balance[type] = balance;
        if (messageHash in client.futures) {
            // Rust stores a handle that must be settled by hash. Keep native futures cached after resolving them.
            const handle = this.safeDict (client.futures, messageHash);
            if ((handle !== undefined) && !('resolve' in handle)) {
                client.resolve (undefined, messageHash);
            } else {
                const future = client.reusableFuture (messageHash);
                future.resolve (undefined);
            }
            client.resolve (balance, 'balance:' + type);
        }
    }

    handleBalance (client: Client, message: Dict): void {
        //
        //     {
        //         "e": "outboundContractAccountInfo",        // event type
        //                                                    // outboundContractAccountInfo
        //         "E": "1714717314118",                      // event time
        //         "T": true,                                 // can trade
        //         "W": true,                                 // can withdraw
        //         "D": true,                                 // can deposit
        //         "B": [                                     // balances changed
        //             {
        //                 "a": "USDT",                       // asset
        //                 "f": "474960.65",                  // free amount
        //                 "l": "24835.178056020383226869",   // locked amount
        //                 "r": ""                            // to be released
        //             }
        //         ]
        //     }
        //
        const event = this.safeString (message, 'e');
        const data = this.safeList (message, 'B', []);
        const balanceUpdate = this.safeDict (data, 0);
        const isSpot = event === 'outboundAccountInfo';
        let type: Str = 'swap';
        if (isSpot) {
            type = 'spot';
        }
        const balance: Dict = this.safeDict (this.balance, type, {});
        balance['info'] = message;
        const currencyId = this.safeString (balanceUpdate, 'a');
        const code = this.safeCurrencyCode (currencyId);
        const account: BalanceAccount = this.account ();
        account['free'] = this.safeString (balanceUpdate, 'f');
        account['used'] = this.safeString (balanceUpdate, 'l');
        if (code !== undefined) {
            balance[code] = account;
        }
        const updatedBalance = this.safeBalance (balance);
        this.balance[type] = updatedBalance;
        const messageHash = 'balance:' + type;
        client.resolve (updatedBalance, messageHash);
    }

    async authenticate (params: Dict = {}): Promise<Str> {
        let listenKey = this.safeString (this.options, 'listenKey');
        if (listenKey !== undefined) {
            return listenKey;
        }
        // single-flight leader election on a never-dialed client, see
        // https://github.com/ccxt/ccxt/issues/29393: racing cold callers each
        // mint their own listenKey and each schedules its own
        // keepAliveListenKey timer, and the key rides the private url built by
        // getPrivateUrl (), so every loser dials .../ws/<orphaned-key> and its
        // subscriptions never deliver. the flight is registered in
        // client.futures and settled through client.resolve () /
        // client.reject (), so every mutation of the futures map goes through
        // the client's own accessors
        const messageHash = 'authenticateFlight';
        const client = this.client ('authenticationFlights');
        if (messageHash in client.futures) {
            // a flight is already in progress - wake when the leader
            // settles it: the listenKey is then in the bucket
            await client.future (messageHash);
            return this.safeString (this.options, 'listenKey');
        }
        // register the flight BEFORE the first await, so a caller arriving
        // during the fetch below finds it and waits instead of re-leading
        const future = client.reusableFuture (messageHash);
        try {
            const response = await this.privatePostApiV1UserDataStream (params);
            //
            //    {
            //        "listenKey": "atbNEcWnBqnmgkfmYQeTuxKTpTStlZzgoPLJsZhzAOZTbAlxbHqGNWiYaUQzMtDz"
            //    }
            //
            listenKey = this.safeString (response, 'listenKey');
            if (listenKey === undefined) {
                // reject instead of caching an empty credential, so waiters
                // retry rather than dial .../ws/undefined for an hour
                throw new AuthenticationError (this.id + ' authenticate() received an empty listenKey');
            }
            this.options['listenKey'] = listenKey;
            const listenKeyRefreshRate = this.safeInteger (this.options, 'listenKeyRefreshRate', 3600000);
            this.delay (listenKeyRefreshRate, this.keepAliveListenKey, listenKey, params);
            // settle the flight: client.resolve () wakes every waiter and
            // drops the future from the map
            client.resolve (listenKey, messageHash);
        } catch (e) {
            // reject the flight - all waiters throw and the next caller
            // re-leads instead of deadlocking on a dead flight
            client.reject (e, messageHash);
        }
        // rethrows the failure to the leader and attaches the handler that
        // keeps an alone-leader rejection from crashing the process
        await future;
        return listenKey;
    }

    async keepAliveListenKey (listenKey: Str, params: Dict = {}): Promise<void> {
        if (listenKey === undefined) {
            return;
        }
        const request: Dict = {
            'listenKey': listenKey,
        };
        try {
            await this.privatePutApiV1UserDataStream (this.extend (request, params));
            const listenKeyRefreshRate = this.safeInteger (this.options, 'listenKeyRefreshRate', 1200000);
            this.delay (listenKeyRefreshRate, this.keepAliveListenKey, listenKey, params);
        } catch (error) {
            const url = this.getPrivateUrl (listenKey);
            const client = this.client (url);
            this.options['listenKey'] = undefined;
            client.reject (error);
            delete this.clients[client.url];
        }
    }

    override handleListMessage (client: Client, message: List): void {
        this.handleStreamMessage (client, this.safeDict (message, 0, {}));
    }

    override handleMessage (client: Client, message: Dict): void {
        this.handleStreamMessage (client, message);
    }

    handleStreamMessage (client: Client, message: Dict): void {
        const topic = this.safeString2 (message, 'topic', 'e');
        if (topic === 'kline') {
            this.handleOHLCV (client, message);
        } else if (topic === 'realtimes') {
            this.handleTicker (client, message);
        } else if (topic === 'trade') {
            this.handleTrades (client, message);
        } else if (topic === 'depth') {
            this.handleOrderBook (client, message);
        } else if ((topic === 'contractExecutionReport') || (topic === 'executionReport')) {
            this.handleOrder (client, message);
        } else if (topic === 'ticketInfo') {
            this.handleMyTrade (client, message);
        } else if (topic === 'outboundContractPositionInfo') {
            this.handlePosition (client, message);
        } else if ((topic === 'outboundAccountInfo') || (topic === 'outboundContractAccountInfo')) {
            this.handleBalance (client, message);
        }
    }
}
