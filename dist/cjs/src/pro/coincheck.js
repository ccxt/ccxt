'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var coincheck$1 = require('../coincheck.js');
var errors = require('../base/errors.js');
var Cache = require('../base/ws/Cache.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
class coincheck extends coincheck$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'has': {
                'ws': true,
                'watchOrderBook': true,
                'watchOrders': false,
                'watchTrades': true,
                'watchTradesForSymbols': false,
                'watchOHLCV': false,
                'watchTicker': false,
                'watchTickers': false,
            },
            'urls': {
                'api': {
                    'ws': 'wss://ws-api.coincheck.com/',
                },
            },
            'options': {
                'expiresIn': '',
                'userId': '',
                'wsSessionToken': '',
                'watchOrderBook': {
                    'snapshotDelay': 6,
                    'snapshotMaxRetries': 3,
                },
                'tradesLimit': 1000,
                'OHLCVLimit': 1000,
            },
            'exceptions': {
                'exact': {
                    '4009': errors.AuthenticationError,
                },
            },
        });
    }
    /**
     * @method
     * @name coincheck#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://coincheck.com/documents/exchange/api#websocket-order-book
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async watchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const messageHash = 'orderbook:' + market['symbol'];
        const url = this.urls['api']['ws'];
        // Let watch create a new client so it applies the reconnect backoff.
        let subscribed = false;
        if (url in this.clients) {
            const client = this.client(url);
            subscribed = (messageHash in client.subscriptions);
        }
        if (!subscribed) {
            if (!(market['symbol'] in this.orderbooks)) {
                this.orderbooks[market['symbol']] = this.orderBook();
            }
            const storedOrderBook = this.orderbooks[market['symbol']];
            storedOrderBook['nonce'] = undefined;
            storedOrderBook.cache = [];
        }
        const request = {
            'type': 'subscribe',
            'channel': this.safeString(market, 'id', '') + '-orderbook',
        };
        const message = this.extend(request, params);
        const orderbook = await this.watch(url, messageHash, message, messageHash);
        return orderbook.limit();
    }
    handleOrderBook(client, message) {
        //
        // initial snapshot is fetched with fetchOrderBook, the feed sends only the deltas
        //
        //     [
        //         "btc_jpy",
        //         {
        //             "bids": [
        //                 [
        //                     "6288279.0",
        //                     "0"
        //                 ]
        //             ],
        //             "asks": [
        //                 [
        //                     "6290314.0",
        //                     "0"
        //                 ]
        //             ],
        //             "last_update_at": "1705396097"
        //         }
        //     ]
        //
        const symbol = this.safeString(this.market(this.safeString(message, 0)), 'symbol', '');
        if (!(symbol in this.orderbooks)) {
            return;
        }
        const storedOrderBook = this.orderbooks[symbol];
        const nonce = this.safeInteger(storedOrderBook, 'nonce');
        const delta = this.safeDict(message, 1, {});
        const messageHash = 'orderbook:' + symbol;
        if (nonce === undefined) {
            const cache = storedOrderBook.cache;
            const cacheLength = this.parseToInt(cache.length);
            const snapshotDelay = this.parseToInt(this.handleOption('watchOrderBook', 'snapshotDelay', 6));
            if (cacheLength === snapshotDelay) {
                this.spawn(this.fetchOrderBookSnapshot, client, messageHash, { 'symbol': symbol });
            }
            storedOrderBook.cache.push(delta);
            return;
        }
        this.handleBookDelta(storedOrderBook, delta);
        client.resolve(storedOrderBook, messageHash);
    }
    async fetchOrderBookSnapshot(client, messageHash, subscription) {
        const symbol = this.safeString(subscription, 'symbol', '');
        try {
            const snapshot = await this.fetchRestOrderBookSafe(symbol);
            // Disconnect rejects the pending watch. Its late snapshot must not reset a reconnected book.
            if (!(messageHash in client.futures)) {
                return;
            }
            if (!(symbol in this.orderbooks)) {
                // if the orderbook is dropped before the snapshot is received
                return;
            }
            const orderbook = this.orderbooks[symbol];
            orderbook.reset(snapshot);
            // the deltas and the rest snapshot have no sequence numbers, replay the whole cache
            const messages = orderbook.cache;
            orderbook.cache = [];
            for (let i = 0; i < messages.length; i++) {
                const messageItem = this.safeDict(messages, i, {});
                this.handleBookDelta(orderbook, messageItem);
            }
            this.orderbooks[symbol] = orderbook;
            client.resolve(orderbook, messageHash);
        }
        catch (e) {
            delete client.subscriptions[messageHash];
            client.reject(e, messageHash);
        }
    }
    handleBookDelta(orderbook, delta) {
        const timestamp = this.safeTimestamp(delta, 'last_update_at');
        const book = orderbook;
        book['timestamp'] = timestamp;
        book['datetime'] = this.iso8601(timestamp);
        book['nonce'] = this.safeInteger(delta, 'last_update_at');
        this.handleDeltas(orderbook['asks'], this.safeList(delta, 'asks', []));
        this.handleDeltas(orderbook['bids'], this.safeList(delta, 'bids', []));
    }
    handleDelta(bookside, delta) {
        const bidAsk = this.parseOrderBookBidAsk(delta, 0, 1);
        bookside.storeArray(bidAsk);
    }
    /**
     * @method
     * @name coincheck#watchTrades
     * @description watches information on multiple trades made in a market
     * @see https://coincheck.com/documents/exchange/api#websocket-trades
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async watchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const messageHash = 'trade:' + market['symbol'];
        const url = this.urls['api']['ws'];
        const request = {
            'type': 'subscribe',
            'channel': this.safeString(market, 'id', '') + '-trades',
        };
        const message = this.extend(request, params);
        const trades = await this.watch(url, messageHash, message, messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit(market['symbol'], limit);
        }
        return this.filterBySinceLimit(trades, since, limitResolved, 'timestamp', true);
    }
    handleTrades(client, message) {
        //
        //     [
        //         [
        //             "1663318663", // transaction timestamp (unix time)
        //             "2357062", // transaction ID
        //             "btc_jpy", // pair
        //             "2820896.0", // transaction rate
        //             "5.0", // transaction amount
        //             "sell", // order side
        //             "1193401", // ID of the Taker
        //             "2078767" // ID of the Maker
        //         ]
        //     ]
        //
        const first = this.safeList(message, 0, []);
        const symbol = this.safeString(this.market(this.safeString(first, 2)), 'symbol', '');
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger(this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new Cache.ArrayCache(limit);
        }
        const stored = this.trades[symbol];
        for (let i = 0; i < message.length; i++) {
            const data = this.safeList(message, i, []);
            const trade = this.parseWsTrade(data);
            stored.append(trade);
        }
        const messageHash = 'trade:' + symbol;
        client.resolve(stored, messageHash);
    }
    parseWsTrade(trade, market = undefined) {
        //
        //     [
        //         "1663318663", // transaction timestamp (unix time)
        //         "2357062", // transaction ID
        //         "btc_jpy", // pair
        //         "2820896.0", // transaction rate
        //         "5.0", // transaction amount
        //         "sell", // order side
        //         "1193401", // ID of the Taker
        //         "2078767" // ID of the Maker
        //     ]
        //
        const symbol = this.symbol(this.safeString(trade, 2));
        const timestamp = this.safeTimestamp(trade, 0);
        const side = this.safeString(trade, 5);
        const priceString = this.safeString(trade, 3);
        const amountString = this.safeString(trade, 4);
        return this.safeTrade({
            'id': this.safeString(trade, 1),
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'order': undefined,
            'symbol': symbol,
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': priceString,
            'amount': amountString,
            'cost': undefined,
            'fee': undefined,
        }, market);
    }
    handleListMessage(client, message) {
        const data = this.safeList(message, 0);
        if (data === undefined) {
            this.handleOrderBook(client, message);
        }
        else {
            this.handleTrades(client, message);
        }
    }
}

exports["default"] = coincheck;
