
//  ---------------------------------------------------------------------------

import { sha256 } from '@noble/hashes/sha2.js';
import hollaexRest from '../hollaex.js';
import { AuthenticationError, BadSymbol, BadRequest } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById } from '../base/ws/Cache.js';
import type { Int, Str, OrderBook, Order, Trade, Balances, Dict } from '../base/types.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import Client from '../base/ws/Client.js';

//  ---------------------------------------------------------------------------

export default class hollaex extends hollaexRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'watchMyTrades': false,
                'watchOHLCV': false,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': false,
                'watchTickers': false, // for now
                'watchTrades': true,
                'unWatchTrades': true,
                'watchTradesForSymbols': false,
            },
            'urls': {
                'api': {
                    'ws': 'wss://api.hollaex.com/stream',
                },
                'test': {
                    'ws': 'wss://api.sandbox.hollaex.com/stream',
                },
            },
            'options': {
                'watchBalance': {
                    // 'api-expires': undefined,
                },
                'watchOrders': {
                    // 'api-expires': undefined,
                },
            },
            'streaming': {
                'ping': this.ping,
            },
            'exceptions': {
                'ws': {
                    'exact': {
                        'Bearer or HMAC authentication required': BadSymbol, // { error: 'Bearer or HMAC authentication required' }
                        'Error: wrong input': BadRequest, // { error: 'Error: wrong input' }
                    },
                },
            },
        });
    }

    /**
     * @method
     * @name hollaex#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://apidocs.hollaex.com/#sending-receiving-messages
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const marketId = this.safeString (market, 'id', '');
        const messageHash = 'orderbook' + ':' + marketId;
        const orderbook = await this.watchPublic (messageHash, params) as WsOrderBook;
        return orderbook.limit ();
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "topic":"orderbook",
        //         "action":"partial",
        //         "symbol":"ltc-usdt",
        //         "data":{
        //             "bids":[
        //                 [104.29, 5.2264],
        //                 [103.86,1.3629],
        //                 [101.82,0.5942]
        //             ],
        //             "asks":[
        //                 [104.81,9.5531],
        //                 [105.54,0.6416],
        //                 [106.18,1.4141],
        //             ],
        //             "timestamp":"2022-04-12T08:17:05.932Z"
        //         },
        //         "time":1649751425
        //     }
        //
        const marketId = this.safeString (message, 'symbol');
        const channel = this.safeString (message, 'topic');
        const market = this.safeMarket (marketId);
        const marketIdValue = this.safeString (market, 'id', '');
        const symbol = this.safeString (market, 'symbol');
        if (symbol !== undefined) {
            const data = this.safeDict (message, 'data');
            const timestamp = this.safeString (data, 'timestamp');
            const timestampMs = this.parse8601 (timestamp);
            const snapshot = this.parseOrderBook (data, symbol, timestampMs);
            let orderbook: WsOrderBook | undefined = undefined;
            if (!(symbol in this.orderbooks)) {
                orderbook = this.orderBook (snapshot);
                this.orderbooks[symbol] = orderbook;
            } else {
                orderbook = this.orderbooks[symbol];
                if (orderbook === undefined) {
                    return;
                }
                orderbook.reset (snapshot);
            }
            if (channel !== undefined) {
                const messageHash = channel + ':' + marketIdValue;
                client.resolve (orderbook, messageHash);
            }
        }
    }

    /**
     * @method
     * @name hollaex#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://apidocs.hollaex.com/#sending-receiving-messages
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
        const symbolValue: string = market['symbol'];
        const marketId = this.safeString (market, 'id', '');
        const messageHash = 'trade' + ':' + marketId;
        const trades = await this.watchPublic (messageHash, params) as ArrayCache;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name hollaex#unWatchTrades
     * @description unWatches the list of most recent trades for a particular symbol
     * @see https://apidocs.hollaex.com/#sending-receiving-messages
     * @see https://apidocs.hollaex.com/#public-events
     * @param {string} symbol unified symbol of the market to unwatch the trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} true once hollaex acknowledges the unsubscribe
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const marketId = this.safeString (market, 'id', '');
        const subMessageHash = 'trade' + ':' + marketId;
        const subscription: Dict = {
            'topic': 'trades',
            'symbols': [ market['symbol'] ],
        };
        return await this.unWatchPublic (subMessageHash, subscription, params);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "trade",
        //         "action": "partial",
        //         "symbol": "btc-usdt",
        //         "data": [
        //             {
        //                 "size": 0.05145,
        //                 "price": 41977.9,
        //                 "side": "buy",
        //                 "timestamp": "2022-04-11T09:40:10.881Z"
        //             },
        //         ]
        //     }
        //
        const channel = this.safeString (message, 'topic');
        const marketId = this.safeString (message, 'symbol');
        const market = this.safeMarket (marketId);
        const marketIdValue = this.safeString (market, 'id', '');
        const symbol = this.safeString (market, 'symbol', '');
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        const data = this.safeList (message, 'data', []);
        // the exchange sends the newest trade first, with several trades in the same millisecond
        const dataLength = data.length;
        for (let i = 0; i < dataLength; i++) {
            const trade = this.safeDict (data, dataLength - i - 1, {});
            stored.append (this.parseTrade (trade, market));
        }
        if (channel !== undefined) {
            const messageHash = channel + ':' + marketIdValue;
            client.resolve (stored, messageHash);
        }
        client.resolve (stored, channel);
    }

    /**
     * @method
     * @name hollaex#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://apidocs.hollaex.com/#sending-receiving-messages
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
        let messageHash = 'usertrade';
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            symbolResolved = market['symbol'];
            const marketId = this.safeString (market, 'id', '');
            messageHash = messageHash + ':' + marketId;
        }
        const trades = await this.watchPrivate (messageHash, params) as ArrayCache;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limitResolved, true);
    }

    handleMyTrades (client: Client, message: Dict, subscription: Dict | undefined = undefined): void {
        //
        // {
        //     "topic":"usertrade",
        //     "action":"insert",
        //     "user_id":"103",
        //     "symbol":"xht-usdt",
        //     "data":[
        //        {
        //           "size":1,
        //           "side":"buy",
        //           "price":0.24,
        //           "symbol":"xht-usdt",
        //           "timestamp":"2022-05-13T09:30:15.014Z",
        //           "order_id":"6065a66e-e9a4-44a3-9726-4f8fa54b6bb6",
        //           "fee":0.001,
        //           "fee_coin":"xht",
        //           "is_same":true
        //        }
        //     ],
        //     "time":1652434215
        // }
        //
        const channel = this.safeString (message, 'topic');
        const rawTrades: Dict[] = this.safeList (message, 'data', []);
        // usually the first message is an empty array
        // when the user does not have any trades yet
        const dataLength: number = rawTrades.length;
        if (dataLength === 0) {
            return;
        }
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCache (limit);
        }
        const stored = this.myTrades;
        const marketIds: Dict = {};
        for (let i = 0; i < rawTrades.length; i++) {
            const trade = rawTrades[i];
            const parsed = this.parseTrade (trade);
            stored.append (parsed);
            const symbol = this.safeString (trade, 'symbol');
            const market = this.market (symbol);
            const marketId = market['id'];
            if (marketId !== undefined) {
                marketIds[marketId] = true;
            }
        }
        // non-symbol specific
        client.resolve (this.myTrades, channel);
        const keys = Object.keys (marketIds);
        for (let i = 0; i < keys.length; i++) {
            const marketId = keys[i];
            if (channel !== undefined) {
                const messageHash = channel + ':' + marketId;
                client.resolve (this.myTrades, messageHash);
            }
        }
    }

    /**
     * @method
     * @name hollaex#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://apidocs.hollaex.com/#sending-receiving-messages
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
        let messageHash = 'order';
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            symbolResolved = market['symbol'];
            const marketId = this.safeString (market, 'id', '');
            messageHash = messageHash + ':' + marketId;
        }
        const orders = await this.watchPrivate (messageHash, params) as ArrayCacheBySymbolById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    handleOrder (client: Client, message: Dict, subscription: Dict | undefined = undefined): void {
        //
        //     {
        //         "topic": "order",
        //         "action": "insert",
        //         "user_id": 155328,
        //         "symbol": "ltc-usdt",
        //         "data": {
        //             "symbol": "ltc-usdt",
        //             "side": "buy",
        //             "size": 0.05,
        //             "type": "market",
        //             "price": 0,
        //             "fee_structure": { maker: 0.1, taker: 0.1 },
        //             "fee_coin": "ltc",
        //             "id": "ce38fd48-b336-400b-812b-60c636454231",
        //             "created_by": 155328,
        //             "filled": 0.05,
        //             "method": "market",
        //             "created_at": "2022-04-11T14:09:00.760Z",
        //             "updated_at": "2022-04-11T14:09:00.760Z",
        //             "status": "filled"
        //         },
        //         "time": 1649686140
        //     }
        //
        //    {
        //        "topic":"order",
        //        "action":"partial",
        //        "user_id":155328,
        //        "data":[
        //           {
        //              "created_at":"2022-05-13T08:19:07.694Z",
        //              "fee":0,
        //              "meta":{
        //
        //              },
        //              "symbol":"ltc-usdt",
        //              "side":"buy",
        //              "size":0.1,
        //              "type":"limit",
        //              "price":55,
        //              "fee_structure":{
        //                 "maker":0.1,
        //                 "taker":0.1
        //              },
        //              "fee_coin":"ltc",
        //              "id":"d5e77182-ad4c-4ac9-8ce4-a97f9b43e33c",
        //              "created_by":155328,
        //              "filled":0,
        //              "status":"new",
        //              "updated_at":"2022-05-13T08:19:07.694Z",
        //              "stop":null
        //           }
        //        ],
        //        "time":1652430035
        //       }
        //
        const channel = this.safeString (message, 'topic');
        const dataDict = this.safeDict (message, 'data');
        let rawOrders: Dict[] = this.safeList (message, 'data', []);
        if (dataDict !== undefined) {
            rawOrders = [ dataDict ];
        }
        // usually the first message is an empty array
        const rawOrdersLength = rawOrders.length;
        if (rawOrdersLength === 0) {
            return;
        }
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const stored = this.orders;
        const marketIds: Dict = {};
        for (let i = 0; i < rawOrders.length; i++) {
            const order = this.safeDict (rawOrders, i, {});
            const parsed = this.parseOrder (order);
            stored.append (parsed);
            const symbol = this.safeString (order, 'symbol');
            const market = this.market (symbol);
            const marketId = market['id'];
            if (marketId !== undefined) {
                marketIds[marketId] = true;
            }
        }
        // non-symbol specific
        client.resolve (this.orders, channel);
        const keys = Object.keys (marketIds);
        for (let i = 0; i < keys.length; i++) {
            const marketId = keys[i];
            if (channel !== undefined) {
                const messageHash = channel + ':' + marketId;
                client.resolve (this.orders, messageHash);
            }
        }
    }

    /**
     * @method
     * @name hollaex#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://apidocs.hollaex.com/#sending-receiving-messages
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        const messageHash = 'wallet';
        return await this.watchPrivate (messageHash, params) as Balances;
    }

    handleBalance (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "wallet",
        //         "action": "partial",
        //         "user_id": 155328,
        //         "data": {
        //             "eth_balance": 0,
        //             "eth_available": 0,
        //             "usdt_balance": 18.94344188,
        //             "usdt_available": 18.94344188,
        //             "ltc_balance": 0.00005,
        //             "ltc_available": 0.00005,
        //         },
        //         "time": 1649687396
        //     }
        //
        const messageHash = this.safeString (message, 'topic');
        const data = this.safeDict (message, 'data', {});
        const keys = Object.keys (data);
        const timestamp = this.safeTimestamp (message, 'time');
        this.balance['info'] = data;
        this.balance['timestamp'] = timestamp;
        this.balance['datetime'] = this.iso8601 (timestamp);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const parts = key.split ('_');
            const currencyId = this.safeString (parts, 0);
            const code = this.safeCurrencyCode (currencyId);
            const account: Dict = this.safeDict (this.balance, code, this.account ());
            const second = this.safeString (parts, 1);
            const freeOrTotal = (second === 'available') ? 'free' : 'total';
            account[freeOrTotal] = this.safeString (data, key);
            if (code !== undefined) {
                this.balance[code] = account;
            }
        }
        this.balance = this.safeBalance (this.balance);
        client.resolve (this.balance, messageHash);
    }

    async watchPublic (messageHash: string, params: Dict = {}): Promise<unknown> {
        const url: Str = this.urls['api']['ws'];
        const request: Dict = {
            'op': 'subscribe',
            'args': [ messageHash ],
        };
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash);
    }

    /**
     * @ignore
     * @method
     * @name hollaex#unWatchPublic
     * @description unsubscribes from a public channel, the pending unsubscription is stored under the channel because hollaex's answer names only the channel
     * @param {string} subMessageHash the channel the watch method subscribed with, like trade:btc-usdt
     * @param {object} subscription the topic and symbols of the caches to clean once the unsubscribe is acknowledged
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} true once hollaex acknowledges the unsubscribe
     */
    async unWatchPublic (subMessageHash: string, subscription: Dict, params: Dict = {}): Promise<unknown> {
        const url: Str = this.urls['api']['ws'];
        const messageHash = 'unsubscribe:' + subMessageHash;
        const request: Dict = {
            'op': 'unsubscribe',
            'args': [ subMessageHash ],
        };
        const unsubscription = this.extend (subscription, {
            'unsubscribe': true,
            'subMessageHash': subMessageHash,
            'messageHash': messageHash,
        });
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash, unsubscription);
    }

    handleUnSubscription (client: Client, message: Dict): void {
        //
        //     { "message": "Unsubscribed from channel trade:btc-usdt" }
        //
        // a channel not subscribed on the connection is answered with an error, the requested state is reached all the same
        //
        //     { "error": "Not subscribed to channel trade:btc-usdt" }
        //
        const text = this.safeString2 (message, 'message', 'error', '');
        const parts = text.split (' channel ');
        const subMessageHash = this.safeString (parts, 1, '');
        const messageHash = 'unsubscribe:' + subMessageHash;
        const subscription = this.safeDict (client.subscriptions, messageHash);
        if (subscription === undefined) {
            return;
        }
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        this.cleanCache (subscription);
    }

    async watchPrivate (messageHash: string, params: Dict = {}): Promise<unknown> {
        this.checkRequiredCredentials ();
        let expires: string = this.safeString (this.options, 'ws-expires', '');
        if (expires === '') {
            const timeoutMs = this.parseToInt (this.timeout);
            const timeout = this.parseToInt (timeoutMs / 1000);
            expires = this.numberToString (this.parseToInt (this.sum (this.seconds (), timeout)));
            // we need to memoize these values to avoid generating a new url on each method execution
            // that would trigger a new connection on each received message
            this.options['ws-expires'] = expires;
        }
        const url: string = this.urls['api']['ws'];
        const auth = 'CONNECT' + '/stream' + expires;
        const signature = this.hmac (this.encode (auth), this.encode (this.secret), sha256);
        const authParams: Dict = {
            'api-key': this.apiKey,
            'api-signature': signature,
            'api-expires': expires,
        };
        const signedUrl = url + '?' + this.urlencode (authParams);
        const request: Dict = {
            'op': 'subscribe',
            'args': [ messageHash ],
        };
        const message = this.extend (request, params);
        return await this.watch (signedUrl, messageHash, message, messageHash);
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     { error: "Bearer or HMAC authentication required" }
        //     { error: "Error: wrong input" }
        //
        const error = this.safeInteger (message, 'error');
        try {
            if (error !== undefined) {
                const feedback = this.id + ' ' + this.json (message);
                this.throwExactlyMatchedException (this.exceptions['ws']['exact'], this.safeString (message, 'error'), feedback);
            }
        } catch (e) {
            if (e instanceof AuthenticationError) {
                return false;
            }
        }
        return true;
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // pong
        //
        //     { message: "pong" }
        //
        // trade
        //
        //     {
        //         "topic": "trade",
        //         "action": "partial",
        //         "symbol": "btc-usdt",
        //         "data": [
        //             {
        //                 "size": 0.05145,
        //                 "price": 41977.9,
        //                 "side": "buy",
        //                 "timestamp": "2022-04-11T09:40:10.881Z"
        //             },
        //         ]
        //     }
        //
        // orderbook
        //
        //     {
        //         "topic": "orderbook",
        //         "action": "partial",
        //         "symbol": "ltc-usdt",
        //         "data": {
        //             "bids": [
        //                 [104.29, 5.2264],
        //                 [103.86,1.3629],
        //                 [101.82,0.5942]
        //             ],
        //             "asks": [
        //                 [104.81,9.5531],
        //                 [105.54,0.6416],
        //                 [106.18,1.4141],
        //             ],
        //             "timestamp": "2022-04-11T10:37:01.227Z"
        //         },
        //         "time": 1649673421
        //     }
        //
        // order
        //
        //     {
        //         "topic": "order",
        //         "action": "insert",
        //         "user_id": 155328,
        //         "symbol": "ltc-usdt",
        //         "data": {
        //             "symbol": "ltc-usdt",
        //             "side": "buy",
        //             "size": 0.05,
        //             "type": "market",
        //             "price": 0,
        //             "fee_structure": { maker: 0.1, taker: 0.1 },
        //             "fee_coin": "ltc",
        //             "id": "ce38fd48-b336-400b-812b-60c636454231",
        //             "created_by": 155328,
        //             "filled": 0.05,
        //             "method": "market",
        //             "created_at": "2022-04-11T14:09:00.760Z",
        //             "updated_at": "2022-04-11T14:09:00.760Z",
        //             "status": "filled"
        //         },
        //         "time": 1649686140
        //     }
        //
        // balance
        //
        //     {
        //         "topic": "wallet",
        //         "action": "partial",
        //         "user_id": 155328,
        //         "data": {
        //             "eth_balance": 0,
        //             "eth_available": 0,
        //             "usdt_balance": 18.94344188,
        //             "usdt_available": 18.94344188,
        //             "ltc_balance": 0.00005,
        //             "ltc_available": 0.00005,
        //         }
        //     }
        //
        if (this.handleErrorMessage (client, message) !== true) {
            return;
        }
        const content = this.safeString (message, 'message');
        if (content === 'pong') {
            this.handlePong (client, message);
            return;
        }
        // an unsubscribe is answered in plain text naming the channel, without a request id
        const text = this.safeString2 (message, 'message', 'error', '');
        if (text.startsWith ('Unsubscribed from channel ') || text.startsWith ('Not subscribed to channel ')) {
            this.handleUnSubscription (client, message);
            return;
        }
        const topic = this.safeString (message, 'topic');
        if (topic === 'trade') {
            this.handleTrades (client, message);
        } else if (topic === 'orderbook') {
            this.handleOrderBook (client, message);
        } else if (topic === 'order') {
            this.handleOrder (client, message);
        } else if (topic === 'wallet') {
            this.handleBalance (client, message);
        } else if (topic === 'usertrade') {
            this.handleMyTrades (client, message);
        }
    }

    override ping (client: Client): Dict {
        // hollaex does not support built-in ws protocol-level ping-pong
        return { 'op': 'ping' };
    }

    handlePong (client: Client, message: Dict): Dict {
        client.lastPong = this.milliseconds ();
        return message;
    }

    override onError (client: Client, error: unknown): void {
        this.options['ws-expires'] = undefined;
        super.onError (client, error);
    }

    override onClose (client: Client, error: unknown): void {
        this.options['ws-expires'] = undefined;
        super.onClose (client, error);
    }
}
