//  ---------------------------------------------------------------------------

import { sha384 } from '@noble/hashes/sha2.js';
import btseRest from '../btse.js';
import { AuthenticationError, BadRequest, BadSymbol, ExchangeError, InvalidNonce, RateLimitExceeded } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide } from '../base/ws/Cache.js';
import { Precise } from '../base/Precise.js';
import type { Dict, Int, List, Market, MarketInterface, Order, OrderBook, Position, Str, Strings, Ticker, Tickers, Trade } from '../base/types.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import Client from '../base/ws/Client.js';

//  ---------------------------------------------------------------------------

export default class btse extends btseRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': false,
                'watchBidsAsks': true,
                'watchMyTrades': true,
                'watchOHLCV': false,
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'watchOrders': true,
                'watchPositions': true,
                'watchTicker': false,
                'watchTickers': false,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'unWatchBidsAsks': true,
                'unWatchOrderBook': true,
                'unWatchOrderBookForSymbols': true,
                'unWatchTrades': true,
                'unWatchTradesForSymbols': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'spot': 'wss://ws.btse.com/ws/spot',
                        'contract': 'wss://ws.btse.com/ws/futures',
                        'spotOrderBook': 'wss://ws.btse.com/ws/oss/spot',
                        'contractOrderBook': 'wss://ws.btse.com/ws/oss/futures',
                    },
                },
                'test': {
                    'ws': {
                        'spot': 'wss://testws.btse.io/ws/spot',
                        'contract': 'wss://testws.btse.io/ws/futures',
                        'spotOrderBook': 'wss://testws.btse.io/ws/oss/spot',
                        'contractOrderBook': 'wss://testws.btse.io/ws/oss/futures',
                    },
                },
            },
            'options': {
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'myTradesLimit': 1000,
            },
            'streaming': {
                'keepAlive': 20000,
            },
            'exceptions': {
                'ws': {
                    'exact': {
                        '1000': BadSymbol, // Market pair provided is currently not supported.
                        '1001': BadRequest, // Operation provided is currently not supported.
                        '1002': BadRequest, // Invalid request. Please check again your request and provide all information required.
                        '1005': BadRequest, // Topic provided does not exist.
                        '1007': RateLimitExceeded, // User message buffer is full.
                        '1008': RateLimitExceeded, // Reached maximum failed attempts, closing the session.
                        '1009': BadRequest, // Price grouping is not supported for Level 1 data. Please subscribe without grouping suffix.
                    },
                },
            },
        });
    }

    override ping (client: Client): string {
        return 'ping';
    }

    handlePong (client: Client, message: string): void {
        client.lastPong = this.milliseconds ();
    }

    /**
     * @ignore
     * @method
     * @name btse#getWsUrl
     * @description returns the url of the spot or the contract server
     * @param {string} marketType the unified market type
     * @param {boolean} [isOrderBook] true for the servers of the order book and the best bid and ask topics
     * @returns {string} the websocket url
     */
    getWsUrl (marketType: Str, isOrderBook: boolean = false): string {
        let key = (marketType === 'spot') ? 'spot' : 'contract';
        if (isOrderBook) {
            key = key + 'OrderBook';
        }
        const urls = this.safeDict (this.urls['api'], 'ws', {});
        return this.safeString (urls, key, '');
    }

    /**
     * @ignore
     * @method
     * @name btse#getWsTopic
     * @description builds the topic of a public channel
     * @param {string} channel one of 'trades', 'orderbook' or 'bidsasks'
     * @param {object} market the market of the topic
     * @returns {string} the topic
     */
    getWsTopic (channel: string, market: MarketInterface): string {
        const isSpot = market['spot'];
        const marketId = isSpot ? this.safeString (market, 'id', '') : this.futuresRequestId (market) as string;
        if (channel === 'orderbook') {
            return 'update:' + marketId + '_0';
        } else if (channel === 'bidsasks') {
            return 'snapshotL1:' + marketId;
        }
        const prefix = isSpot ? 'tradeHistoryApi' : 'tradeHistoryApiV3';
        return prefix + ':' + marketId;
    }

    /**
     * @ignore
     * @method
     * @name btse#watchPublic
     * @description subscribes to a public channel of several markets of the same type
     * @param {string} channel one of 'trades', 'orderbook' or 'bidsasks'
     * @param {string[]} symbols unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the resolved value of the first topic that gets an update
     */
    async watchPublic (channel: string, symbols: string[], params: Dict = {}): Promise<unknown> {
        const firstMarket = this.market (symbols[0]);
        const url = this.getWsUrl (firstMarket['type'], channel !== 'trades');
        const client = this.client (url);
        const topics: string[] = [];
        const newTopics: string[] = [];
        const symbolsByTopic: Dict = {};
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market (symbols[i]);
            const topic = this.getWsTopic (channel, market);
            topics.push (topic);
            symbolsByTopic[topic] = market['symbol'];
            // subscribing twice makes the exchange send the recent trades again
            if (!(topic in client.subscriptions)) {
                newTopics.push (topic);
            }
        }
        const request: Dict = {
            'op': 'subscribe',
            'args': newTopics,
        };
        const subscription: Dict = {
            'symbolsByTopic': symbolsByTopic,
        };
        return await this.watchMultiple (url, topics, this.extend (request, params), topics, subscription);
    }

    /**
     * @ignore
     * @method
     * @name btse#unWatchPublic
     * @description unsubscribes from a public channel of several markets of the same type
     * @param {string} channel one of 'trades', 'orderbook' or 'bidsasks'
     * @param {string[]} symbols unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the exchange confirms it
     */
    async unWatchPublic (channel: string, symbols: string[], params: Dict = {}): Promise<unknown> {
        const firstMarket = this.market (symbols[0]);
        const url = this.getWsUrl (firstMarket['type'], channel !== 'trades');
        const topics: string[] = [];
        const messageHashes: string[] = [];
        const symbolsByTopic: Dict = {};
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market (symbols[i]);
            const topic = this.getWsTopic (channel, market);
            topics.push (topic);
            messageHashes.push ('unsubscribe:' + topic);
            symbolsByTopic[topic] = market['symbol'];
        }
        const request: Dict = {
            'op': 'unsubscribe',
            'args': topics,
        };
        const subscription: Dict = {
            'channel': channel,
            'symbolsByTopic': symbolsByTopic,
        };
        return await this.watchMultiple (url, messageHashes, this.extend (request, params), messageHashes, subscription);
    }

    /**
     * @ignore
     * @method
     * @name btse#getSymbolByTopic
     * @description finds the symbol a topic was subscribed for, contract topics carry a shortened market id
     * @param {object} client the websocket client
     * @param {string} subscribeHash the key of the subscription
     * @param {string} topic the topic
     * @returns {string|undefined} the unified symbol, undefined when the topic is not subscribed
     */
    getSymbolByTopic (client: Client, subscribeHash: string, topic: string): Str {
        const subscription = this.safeDict (client.subscriptions, subscribeHash, {});
        const symbolsByTopic = this.safeDict (subscription, 'symbolsByTopic', {});
        return this.safeString (symbolsByTopic, topic);
    }

    /**
     * @method
     * @name btse#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://btsecom.github.io/docs/spotV3_3/en/#public-trade-fills // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#public-trade-fills // swap and future
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/#/?id=public-trades)
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        return await this.watchTradesForSymbols ([ symbol ], since, limit, params);
    }

    /**
     * @method
     * @name btse#watchTradesForSymbols
     * @description get the list of most recent trades for a list of symbols
     * @see https://btsecom.github.io/docs/spotV3_3/en/#public-trade-fills // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#public-trade-fills // swap and future
     * @param {string[]} symbols unified symbols of the markets to fetch trades for, 50 at most
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/#/?id=public-trades)
     */
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true);
        this.checkTradesSymbolsLength ('watchTradesForSymbols', symbolsNormalized);
        const trades = await this.watchPublic ('trades', symbolsNormalized, params) as ArrayCache;
        let limitResolved = limit;
        if (this.newUpdates) {
            const first = this.safeDict (trades, 0);
            const tradeSymbol = this.safeString (first, 'symbol');
            limitResolved = trades.getLimit (tradeSymbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    checkTradesSymbolsLength (methodName: string, symbols: string[]): void {
        // the server closes the connection when a message is longer than 2048 bytes
        const symbolsLength = symbols.length;
        if (symbolsLength > 50) {
            throw new BadRequest (this.id + ' ' + methodName + '() accepts 50 symbols at most. To use more symbols call ' + methodName + '() multiple times');
        }
    }

    /**
     * @method
     * @name btse#unWatchTrades
     * @description unWatches the list of most recent trades for a particular symbol
     * @see https://btsecom.github.io/docs/spotV3_3/en/#public-trade-fills // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#public-trade-fills // swap and future
     * @param {string} symbol unified symbol of the market to stop watching the trades of
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the exchange confirms it
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        return await this.unWatchTradesForSymbols ([ symbol ], params);
    }

    /**
     * @method
     * @name btse#unWatchTradesForSymbols
     * @description unWatches the list of most recent trades for a list of symbols
     * @see https://btsecom.github.io/docs/spotV3_3/en/#public-trade-fills // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#public-trade-fills // swap and future
     * @param {string[]} symbols unified symbols of the markets to stop watching the trades of, 50 at most
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the exchange confirms it
     */
    override async unWatchTradesForSymbols (symbols: string[], params: Dict = {}): Promise<unknown> {
        await this.loadMarkets ();
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true);
        this.checkTradesSymbolsLength ('unWatchTradesForSymbols', symbolsNormalized);
        return await this.unWatchPublic ('trades', symbolsNormalized, params);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "tradeHistoryApiV3:BTC-PERP",
        //         "data": [
        //             {
        //                 "price": 48270.5,
        //                 "size": 34726,
        //                 "side": "BUY",
        //                 "symbol": "BTC-PERP",
        //                 "tradeId": 20800068,
        //                 "timestamp": 1798554304343
        //             }
        //         ]
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const symbol = this.getSymbolByTopic (client, topic, topic);
        if (symbol === undefined) {
            return;
        }
        const market = this.market (symbol);
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        const data: List = this.safeList (message, 'data', []);
        const dataLength = data.length;
        // the newest trade comes first
        for (let i = 0; i < dataLength; i++) {
            const index = dataLength - i - 1;
            const trade = this.parseWsTrade (this.safeDict (data, index, {}), market);
            stored.append (trade);
        }
        client.resolve (stored, topic);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // watchTrades
        //
        //     {
        //         "price": 48270.5,
        //         "size": 34726,
        //         "side": "BUY",
        //         "symbol": "BTC-PERP",
        //         "tradeId": 20800068,
        //         "timestamp": 1798554304343
        //     }
        //
        // watchMyTrades
        //
        //     {
        //         "orderId": "6aa36da1-0ed8-46c1-9327-c9d6313b3d12",
        //         "serialId": 189349157,
        //         "clOrderId": "_W_ekxogc1711427518228",
        //         "type": "77",
        //         "symbol": "BTC-PERP",
        //         "side": "BUY",
        //         "price": "69704.4",
        //         "size": "1.0",
        //         "feeAmount": "0.0348522",
        //         "feeCurrency": "USDT",
        //         "base": "BTC-PERP",
        //         "quote": "USDT",
        //         "maker": false,
        //         "timestamp": 1711427518338,
        //         "contractSize": 0.0001,
        //         "tradeId": "e094117f-9f84-4c82-b55d-d3d2a54d0dca"
        //     }
        //
        const parsed = this.parseTrade (trade, market);
        const maker = this.safeBool (trade, 'maker');
        if (maker !== undefined) {
            parsed['takerOrMaker'] = maker ? 'maker' : 'taker';
        }
        return parsed;
    }

    /**
     * @method
     * @name btse#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://btsecom.github.io/docs/spotV3_3/en/#orderbook-incremental-updates // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#orderbook-incremental-updates // swap and future
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] not used by btse.watchOrderBook, the exchange always sends 50 levels
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        return await this.watchOrderBookForSymbols ([ symbol ], limit, params);
    }

    /**
     * @method
     * @name btse#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data for a list of symbols
     * @see https://btsecom.github.io/docs/spotV3_3/en/#orderbook-incremental-updates // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#orderbook-incremental-updates // swap and future
     * @param {string[]} symbols unified symbols of the markets to fetch the order book for
     * @param {int} [limit] not used by btse.watchOrderBookForSymbols, the exchange always sends 50 levels
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true);
        const orderbook = await this.watchPublic ('orderbook', symbolsNormalized, params) as WsOrderBook;
        return orderbook.limit ();
    }

    /**
     * @method
     * @name btse#unWatchOrderBook
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://btsecom.github.io/docs/spotV3_3/en/#orderbook-incremental-updates // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#orderbook-incremental-updates // swap and future
     * @param {string} symbol unified symbol of the market to stop watching the order book of
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the exchange confirms it
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<unknown> {
        return await this.unWatchOrderBookForSymbols ([ symbol ], params);
    }

    /**
     * @method
     * @name btse#unWatchOrderBookForSymbols
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data for a list of symbols
     * @see https://btsecom.github.io/docs/spotV3_3/en/#orderbook-incremental-updates // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#orderbook-incremental-updates // swap and future
     * @param {string[]} symbols unified symbols of the markets to stop watching the order book of
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the exchange confirms it
     */
    override async unWatchOrderBookForSymbols (symbols: string[], params: Dict = {}): Promise<unknown> {
        await this.loadMarkets ();
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true);
        return await this.unWatchPublic ('orderbook', symbolsNormalized, params);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "update:BTC-PERP_0",
        //         "data": {
        //             "bids": [],
        //             "asks": [ [ "48287.0", "8750" ], [ "48288.3", "0" ] ],
        //             "seqNum": 6120966,
        //             "prevSeqNum": 6120965,
        //             "type": "delta", // the first message has the type snapshot
        //             "symbol": "BTC-PERP",
        //             "timestamp": 1798554354249
        //         }
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const symbol = this.getSymbolByTopic (client, topic, topic);
        if (symbol === undefined) {
            return;
        }
        const data = this.safeDict (message, 'data', {});
        const type = this.safeString (data, 'type');
        const timestamp = this.safeInteger (data, 'timestamp');
        const nonce = this.safeInteger (data, 'seqNum', 0);
        if (type === 'snapshot') {
            if (!(symbol in this.orderbooks)) {
                this.orderbooks[symbol] = this.orderBook ({});
            }
            const snapshot = this.parseOrderBook (data, symbol, timestamp);
            snapshot['nonce'] = nonce;
            const newOrderbook = this.orderbooks[symbol];
            newOrderbook.reset (snapshot);
            client.resolve (newOrderbook, topic);
            return;
        }
        if (!(symbol in this.orderbooks)) {
            return;
        }
        const orderbook = this.orderbooks[symbol];
        const previousNonce = this.safeInteger (data, 'prevSeqNum');
        const currentNonce = this.safeInteger (orderbook, 'nonce');
        if (currentNonce === undefined) {
            // waiting for a new snapshot
            return;
        }
        if (nonce <= currentNonce) {
            // the snapshot can be followed by an update that it already contains
            return;
        }
        if (previousNonce !== currentNonce) {
            orderbook['nonce'] = undefined;
            this.spawn (this.dropOrderBook, client, topic, this.id + ' watchOrderBook() missed an update of ' + symbol);
            return;
        }
        const storedBids = orderbook['bids'];
        const storedAsks = orderbook['asks'];
        this.handleDeltasWithKeys (storedBids, this.safeList (data, 'bids', []));
        this.handleDeltasWithKeys (storedAsks, this.safeList (data, 'asks', []));
        const bestBid = this.safeString (this.safeList (storedBids, 0, []), 0);
        const bestAsk = this.safeString (this.safeList (storedAsks, 0, []), 0);
        if ((bestBid !== undefined) && (bestAsk !== undefined) && Precise.stringGe (bestBid, bestAsk)) {
            orderbook['nonce'] = undefined;
            this.spawn (this.dropOrderBook, client, topic, this.id + ' watchOrderBook() got a crossed orderbook of ' + symbol);
            return;
        }
        orderbook['nonce'] = nonce;
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
        client.resolve (orderbook, topic);
    }

    /**
     * @ignore
     * @method
     * @name btse#dropOrderBook
     * @description unsubscribes from a broken orderbook, the next call subscribes again and gets a new snapshot
     * @param {object} client the websocket client
     * @param {string} topic the topic of the orderbook
     * @param {string} message the message of the InvalidNonce the watch rejects with
     * @returns {boolean} true once the request is sent
     */
    async dropOrderBook (client: Client, topic: string, message: string): Promise<boolean> {
        const request: Dict = {
            'op': 'unsubscribe',
            'args': [ topic ],
        };
        let sent = true;
        try {
            await client.send (request);
        } catch (e) {
            sent = false;
        }
        // only after the request, so that a new subscribe can not go out before it
        if (topic in client.subscriptions) {
            delete client.subscriptions[topic];
        }
        client.reject (new InvalidNonce (message), topic);
        return sent;
    }

    /**
     * @method
     * @name btse#watchBidsAsks
     * @description watches best bid & ask for symbols
     * @see https://btsecom.github.io/docs/spotV3_3/en/#oss-l1-snapshot // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#orderbook-best-bid-best-ask-bbo-snapshot // swap and future
     * @param {string[]} symbols unified symbols of the markets to fetch the best bid and ask for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        await this.loadMarkets ();
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true);
        const ticker = await this.watchPublic ('bidsasks', symbolsNormalized, params) as Ticker;
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol', '');
            result[tickerSymbol] = ticker;
            return result;
        }
        return this.filterByArray (this.bidsasks, 'symbol', symbolsNormalized);
    }

    /**
     * @method
     * @name btse#unWatchBidsAsks
     * @description unWatches best bid & ask for symbols
     * @see https://btsecom.github.io/docs/spotV3_3/en/#oss-l1-snapshot // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#orderbook-best-bid-best-ask-bbo-snapshot // swap and future
     * @param {string[]} symbols unified symbols of the markets to stop watching the best bid and ask of
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the exchange confirms it
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        await this.loadMarkets ();
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true);
        return await this.unWatchPublic ('bidsasks', symbolsNormalized, params);
    }

    handleBidAsk (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "snapshotL1:BTC-PERP",
        //         "data": {
        //             "bids": [ [ "48221.6", "7500" ] ],
        //             "asks": [ [ "48230.9", "12300" ] ],
        //             "type": "snapshotL1",
        //             "symbol": "BTC-PERP",
        //             "timestamp": 1798555297012
        //         }
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const symbol = this.getSymbolByTopic (client, topic, topic);
        if (symbol === undefined) {
            return;
        }
        const data = this.safeDict (message, 'data', {});
        const ticker = this.parseWsBidAsk (data, this.market (symbol));
        this.bidsasks[symbol] = ticker;
        client.resolve (ticker, topic);
    }

    parseWsBidAsk (ticker: Dict, market: Market = undefined): Ticker {
        const bids: List = this.safeList (ticker, 'bids', []);
        const asks: List = this.safeList (ticker, 'asks', []);
        const bestBid: List = this.safeList (bids, 0, []);
        const bestAsk: List = this.safeList (asks, 0, []);
        const timestamp = this.safeInteger (ticker, 'timestamp');
        return this.safeTicker ({
            'symbol': this.safeString (market, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'bid': this.safeString (bestBid, 0),
            'bidVolume': this.safeString (bestBid, 1),
            'ask': this.safeString (bestAsk, 0),
            'askVolume': this.safeString (bestAsk, 1),
            'info': ticker,
        }, market);
    }

    /**
     * @ignore
     * @method
     * @name btse#authenticate
     * @description logs in to the spot or the contract server
     * @see https://btsecom.github.io/docs/spotV3_3/en/#authentication-2 // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#authentication-2 // swap and future
     * @param {string} marketType the unified market type
     * @returns {boolean} true once the exchange confirms the login
     */
    async authenticate (marketType: Str): Promise<boolean> {
        this.checkRequiredCredentials ();
        const url = this.getWsUrl (marketType);
        const client = this.client (url);
        const messageHash = 'authenticated';
        const future = client.reusableFuture (messageHash);
        const authenticated = this.safeBool (client.subscriptions, messageHash);
        if (authenticated === undefined) {
            const nonce = this.numberToString (this.nonce ()) as string;
            const path = (marketType === 'spot') ? '/ws/spot' : '/ws/futures';
            const signature = this.hmac (this.encode (path + nonce), this.encode (this.secret), sha384);
            const request: Dict = {
                'op': 'authKeyExpires',
                'args': [ this.apiKey, nonce, signature ],
            };
            this.watch (url, messageHash, request, messageHash);
        }
        return await future;
    }

    handleAuthenticate (client: Client, message: Dict): void {
        //
        //     { "event": "login", "success": false }
        //
        const messageHash = 'authenticated';
        const success = this.safeBool (message, 'success', false);
        if (success) {
            if (messageHash in client.futures) {
                client.reusableFuture (messageHash).resolve (true);
            }
            return;
        }
        if (messageHash in client.subscriptions) {
            delete client.subscriptions[messageHash];
        }
        const error = new AuthenticationError (this.id + ' ' + this.json (message));
        client.reject (error, messageHash);
    }

    /**
     * @ignore
     * @method
     * @name btse#watchPrivate
     * @description logs in and subscribes to a private topic
     * @param {string} marketType the unified market type
     * @param {string} topic the private topic
     * @param {string[]} messageHashes the message hashes to wait for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the resolved value of the first message hash that gets an update
     */
    async watchPrivate (marketType: Str, topic: string, messageHashes: string[], params: Dict = {}): Promise<unknown> {
        await this.authenticate (marketType);
        const url = this.getWsUrl (marketType);
        const request: Dict = {
            'op': 'subscribe',
            'args': [ topic ],
        };
        return await this.watchMultiple (url, messageHashes, this.extend (request, params), [ topic ]);
    }

    /**
     * @method
     * @name btse#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://btsecom.github.io/docs/spotV3_3/en/#notifications // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#notifications // swap and future
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot', 'swap' or 'future', used when the symbol is not given
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        let market: Market = undefined;
        let symbolResolved: Str = undefined;
        let messageHash = 'orders';
        if (symbol !== undefined) {
            market = this.market (symbol);
            symbolResolved = market['symbol'];
            messageHash = messageHash + ':' + symbolResolved;
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchOrders', market, params);
        const topic = (marketType === 'spot') ? 'notificationApiV3' : 'notificationApiV4';
        const orders = await this.watchPrivate (marketType, topic, [ messageHash ], paramsMarketType) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    handleOrders (client: Client, message: Dict): void {
        //
        // spot sends a single order in data, contracts send a list
        //
        //     {
        //         "topic": "notificationApiV4",
        //         "data": [
        //             {
        //                 "symbol": "BTC-PERP",
        //                 "orderID": "45e8bb8d-d708-4a90-a428-c61583f90efe",
        //                 "side": "BUY",
        //                 "orderType": 77,
        //                 "type": 0,
        //                 "price": 111085.1,
        //                 "triggerPrice": 0,
        //                 "pegPriceDeviation": 1,
        //                 "stealth": 1,
        //                 "status": 4,
        //                 "timestamp": 1752147101805,
        //                 "avgFilledPrice": 111085.1,
        //                 "clOrderID": "",
        //                 "postOnly": false,
        //                 "maker": false,
        //                 "positionId": "BTC-PERP-USDT",
        //                 "orderDetailType": null,
        //                 "orderUserInitiated": true,
        //                 "originalOrderSize": 900,
        //                 "currentOrderSize": 900,
        //                 "filledSize": 900,
        //                 "totalFilledSize": 900,
        //                 "remainingSize": 0,
        //                 "time_in_force": "GTC"
        //             }
        //         ]
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const rawOrders = this.getWsRows (message);
        // spot and contracts have their own connection and topic, so each keeps its own cache
        // positionsByType holds the order and fill caches here, one per topic
        if (!(topic in this.positionsByType)) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.positionsByType[topic] = new ArrayCacheBySymbolById (limit);
        }
        const stored = this.positionsByType[topic];
        const symbols: Dict = {};
        for (let i = 0; i < rawOrders.length; i++) {
            const rawOrder = this.safeDict (rawOrders, i, {});
            // the topic also carries account notices without an order, such as transfers
            const orderId = this.safeString (rawOrder, 'orderID');
            if (orderId !== undefined) {
                const order = this.parseWsOrder (rawOrder);
                stored.append (order);
                const orderSymbol = this.safeString (order, 'symbol', '');
                symbols[orderSymbol] = true;
            }
        }
        const symbolKeys = Object.keys (symbols);
        const symbolKeysLength = symbolKeys.length;
        for (let i = 0; i < symbolKeysLength; i++) {
            client.resolve (stored, 'orders:' + symbolKeys[i]);
        }
        if (symbolKeysLength > 0) {
            client.resolve (stored, 'orders');
        }
    }

    getWsRows (message: Dict): List {
        const rows = this.safeList (message, 'data');
        if (rows !== undefined) {
            return rows;
        }
        return [ this.safeDict (message, 'data', {}) ];
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        //
        // contract, see handleOrders
        //
        // spot
        //
        //     {
        //         "symbol": "BTC-USDT",
        //         "orderID": "789b05fa-dd43-43e8-8626-e229ae216ead",
        //         "side": "MODE_BUY",
        //         "orderType": 77,
        //         "txType": 0,
        //         "price": 111131,
        //         "triggerPrice": 0,
        //         "pegPriceDeviation": 1,
        //         "stealth": 1,
        //         "status": 5,
        //         "timestamp": 1752147703368,
        //         "avgFilledPrice": 111131,
        //         "clOrderID": "_W_bjvf1752147703280",
        //         "maker": false,
        //         "postOnly": false,
        //         "orderUserInitiated": true,
        //         "originalOrderBaseSize": 0,
        //         "originalOrderQuoteSize": 1000,
        //         "currentOrderBaseSize": 0,
        //         "currentOrderQuoteSize": 1000,
        //         "filledBaseSize": 0.00899,
        //         "totalFilledBaseSize": 0.00899,
        //         "remainingBaseSize": 0,
        //         "remainingQuoteSize": 0.93231,
        //         "orderCurrency": "USDT",
        //         "time_in_force": "GTC"
        //     }
        //
        const side = this.safeString (order, 'side', '');
        const normalized: Dict = this.extend (order, {
            'symbol': this.parseWsMarketId (order, 'symbol'),
            'side': side.replace ('MODE_', ''),
        });
        const baseSize = this.safeString (order, 'currentOrderBaseSize');
        if (baseSize !== undefined) {
            // the base sizes are zero when the order size is set in the quote currency
            const hasBaseSize = this.omitZero (baseSize) !== undefined;
            normalized['currentOrderBaseSize'] = hasBaseSize ? baseSize : undefined;
            normalized['remainingOrderBaseSize'] = hasBaseSize ? this.safeString2 (order, 'remainingOrderBaseSize', 'remainingBaseSize') : undefined;
        }
        const parsed = this.parseOrder (normalized, market);
        parsed['info'] = order;
        return parsed;
    }

    /**
     * @ignore
     * @method
     * @name btse#parseWsMarketId
     * @description returns the full market id, contract rows carry it in the position id, before the pipe of the isolated positions
     * @param {object} row an order or a position
     * @param {string} key the key of the market id of the rows without a position id
     * @returns {string|undefined} the market id
     */
    parseWsMarketId (row: Dict, key: string): Str {
        const positionId = this.safeString (row, 'positionId');
        if (positionId === undefined) {
            return this.safeString (row, key);
        }
        const parts = positionId.split ('|');
        return this.safeString (parts, 0);
    }

    /**
     * @method
     * @name btse#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://btsecom.github.io/docs/spotV3_3/en/#user-trade-fills // spot
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#user-trade-fills // swap and future
     * @param {string} [symbol] unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot', 'swap' or 'future', used when the symbol is not given
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        let market: Market = undefined;
        let symbolResolved: Str = undefined;
        let messageHash = 'myTrades';
        if (symbol !== undefined) {
            market = this.market (symbol);
            symbolResolved = market['symbol'];
            messageHash = messageHash + ':' + symbolResolved;
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchMyTrades', market, params);
        const topic = (marketType === 'spot') ? 'fills' : 'fillsV2';
        const trades = await this.watchPrivate (marketType, topic, [ messageHash ], paramsMarketType) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limitResolved, true);
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "fillsV2",
        //         "id": "",
        //         "data": [
        //             {
        //                 "orderId": "6aa36da1-0ed8-46c1-9327-c9d6313b3d12",
        //                 "serialId": 189349157,
        //                 "clOrderId": "_W_ekxogc1711427518228",
        //                 "type": "77",
        //                 "symbol": "BTC-PERP",
        //                 "side": "BUY",
        //                 "price": "69704.4",
        //                 "size": "1.0",
        //                 "feeAmount": "0.0348522",
        //                 "feeCurrency": "USDT",
        //                 "base": "BTC-PERP",
        //                 "quote": "USDT",
        //                 "maker": false,
        //                 "timestamp": 1711427518338,
        //                 "contractSize": 0.0001,
        //                 "tradeId": "e094117f-9f84-4c82-b55d-d3d2a54d0dca"
        //             }
        //         ]
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const rawTrades = this.getWsRows (message);
        if (!(topic in this.positionsByType)) {
            const limit = this.safeInteger (this.options, 'myTradesLimit', 1000);
            this.positionsByType[topic] = new ArrayCacheBySymbolById (limit);
        }
        const stored = this.positionsByType[topic];
        const symbols: Dict = {};
        for (let i = 0; i < rawTrades.length; i++) {
            const rawTrade = this.safeDict (rawTrades, i, {});
            let marketId = this.safeString (rawTrade, 'symbol', '');
            if (topic === 'fillsV2') {
                marketId = marketId + '-' + this.safeString (rawTrade, 'quote', '');
            }
            const trade = this.parseWsTrade (rawTrade, this.safeMarket (marketId));
            stored.append (trade);
            const tradeSymbol = this.safeString (trade, 'symbol', '');
            symbols[tradeSymbol] = true;
        }
        const symbolKeys = Object.keys (symbols);
        const symbolKeysLength = symbolKeys.length;
        for (let i = 0; i < symbolKeysLength; i++) {
            client.resolve (stored, 'myTrades:' + symbolKeys[i]);
        }
        if (symbolKeysLength > 0) {
            client.resolve (stored, 'myTrades');
        }
    }

    /**
     * @method
     * @name btse#watchPositions
     * @description watch all open positions, the exchange sends a position when it changes
     * @see https://btsecom.github.io/docs/futuresV2_3/en/#positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structures](https://docs.ccxt.com/#/?id=position-structure)
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        await this.loadMarkets ();
        const symbolsNormalized = this.marketSymbols (symbols);
        let messageHash = 'positions';
        if ((symbolsNormalized !== undefined) && !this.isEmpty (symbolsNormalized)) {
            messageHash = 'positions::' + symbolsNormalized.join (',');
        }
        const newPositions = await this.watchPrivate ('swap', 'positionsV3', [ messageHash ], params) as Position[];
        if (this.newUpdates) {
            return newPositions;
        }
        return this.filterBySymbolsSinceLimit (this.positions, symbolsNormalized, since, limit, true);
    }

    handlePositions (client: Client, message: Dict): void {
        //
        // see parseWsPosition
        //
        const rawPositions = this.getWsRows (message);
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const cache = this.positions;
        const newPositions: List = [];
        for (let i = 0; i < rawPositions.length; i++) {
            const position = this.parseWsPosition (this.safeDict (rawPositions, i, {}));
            if (position['side'] === undefined) {
                // a closed position comes without a side
                position['side'] = this.findPositionSide (cache, position);
            }
            newPositions.push (position);
            // the side stays unknown when the position was opened before the subscription
            if (position['side'] !== undefined) {
                cache.append (position);
            }
        }
        const messageHashes: string[] = this.findMessageHashes (client, 'positions::');
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split ('::');
            const symbolsString = parts[1];
            const symbols = symbolsString.split (',');
            const positions = this.filterByArray (newPositions, 'symbol', symbols, false);
            if (!this.isEmpty (positions)) {
                client.resolve (positions, messageHash);
            }
        }
        const newPositionsLength = newPositions.length;
        if (newPositionsLength > 0) {
            client.resolve (newPositions, 'positions');
        }
    }

    findPositionSide (cache: ArrayCacheBySymbolBySide, position: Position): Str {
        const id = this.safeString (position, 'id');
        const rows: Dict[] = this.toArray (cache);
        let side: Str = undefined;
        // the last updated position comes last
        for (let i = 0; i < rows.length; i++) {
            const rowId = this.safeString (rows[i], 'id');
            if (rowId === id) {
                side = this.safeString (rows[i], 'side');
            }
        }
        return side;
    }

    parseWsPosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         "requestId": 0,
        //         "username": "demonleader",
        //         "marketName": "BTC-PERP-USDT",
        //         "orderType": 90,
        //         "orderMode": 66,
        //         "status": 65,
        //         "originalAmount": 0.01,
        //         "liquidationInProgress": false,
        //         "marginType": 91,
        //         "entryPrice": 1500,
        //         "liquidationPrice": 0,
        //         "markedPrice": 1500,
        //         "unrealizedProfitLoss": 0,
        //         "totalMaintenanceMargin": 56.4435,
        //         "totalContracts": 666,
        //         "isolatedLeverage": 0,
        //         "totalValue": 9990,
        //         "orderTypeName": "TYPE_FUTURES_POSITION",
        //         "orderModeName": "MODE_BUY",
        //         "marginTypeName": "FUTURES_MARGIN_CROSS",
        //         "currentLeverage": 0.0999085912,
        //         "contractSize": 0.01,
        //         "takeProfitOrder": null,
        //         "stopLossOrder": null,
        //         "positionId": "BTC-PERP-USDT",
        //         "activeWalletName": "CROSS@",
        //         "positionMode": "ONE_WAY",
        //         "positionDirection": "LONG", // null once closed
        //         "settleWithNonUSDAsset": "USDT"
        //     }
        //
        const mode = this.safeString (position, 'orderModeName');
        const side = (mode === undefined) ? undefined : mode.replace ('MODE_', '');
        const normalized: Dict = this.extend (position, {
            'positionId': this.safeString2 (position, 'positionId', 'marketName'),
            'side': side,
            'size': this.safeString (position, 'totalContracts'),
            'markPrice': this.safeString (position, 'markedPrice'),
            'orderValue': this.safeString (position, 'totalValue'),
            // zero once closed
            'marginType': this.omitZero (this.safeString (position, 'marginType')),
            'contractSize': this.omitZero (this.safeString (position, 'contractSize')),
        });
        const parsed = this.parsePosition (normalized, market);
        parsed['info'] = position;
        return parsed;
    }

    handleSubscriptionStatus (client: Client, message: Dict): void {
        //
        //     { "event": "unsubscribe", "channel": [ "update:BTC-PERP_0" ] }
        //
        const event = this.safeString (message, 'event');
        if (event !== 'unsubscribe') {
            return;
        }
        const topics: List = this.safeList (message, 'channel', []);
        for (let i = 0; i < topics.length; i++) {
            const topic = this.safeString (topics, i, '');
            const unsubscribeHash = 'unsubscribe:' + topic;
            const symbol = this.getSymbolByTopic (client, unsubscribeHash, topic);
            if (symbol !== undefined) {
                const subscription = this.safeDict (client.subscriptions, unsubscribeHash, {});
                const channel = this.safeString (subscription, 'channel');
                this.cleanCache ({
                    'topic': channel,
                    'symbols': [ symbol ],
                });
                this.cleanUnsubscription (client, topic, unsubscribeHash);
            }
        }
    }

    handleErrorMessage (client: Client, message: Dict): void {
        //
        //     {
        //         "severity": "ERROR",
        //         "errors": [
        //             {
        //                 "arg": "update:NOPE-PERP_0",
        //                 "error": {
        //                     "code": 1000,
        //                     "message": "Market pair provided is currently not supported."
        //                 }
        //             }
        //         ]
        //     }
        //
        const errors: List = this.safeList (message, 'errors', []);
        for (let i = 0; i < errors.length; i++) {
            const entry = this.safeDict (errors, i, {});
            const topic = this.safeString (entry, 'arg');
            const details = this.safeDict (entry, 'error', {});
            const code = this.safeString (details, 'code');
            const feedback = this.id + ' ' + this.json (entry);
            try {
                this.throwExactlyMatchedException (this.exceptions['ws']['exact'], code, feedback);
                throw new ExchangeError (feedback);
            } catch (e) {
                this.rejectTopic (client, topic, e);
            }
        }
    }

    /**
     * @ignore
     * @method
     * @name btse#rejectTopic
     * @description rejects the calls that wait for a refused topic
     * @param {object} client the websocket client
     * @param {string} topic the refused topic
     * @param {object} error the error to reject with
     */
    rejectTopic (client: Client, topic: Str, error: unknown): void {
        if (topic === undefined) {
            client.reject (error);
            return;
        }
        const unsubscribeHash = 'unsubscribe:' + topic;
        if (unsubscribeHash in client.subscriptions) {
            // the topic itself is still subscribed
            delete client.subscriptions[unsubscribeHash];
            client.reject (error, unsubscribeHash);
            return;
        }
        if (topic in client.subscriptions) {
            delete client.subscriptions[topic];
        }
        const privateHashes: Dict = {
            'notificationApiV3': 'orders',
            'notificationApiV4': 'orders',
            'fills': 'myTrades',
            'fillsV2': 'myTrades',
            'positionsV3': 'positions',
        };
        const prefix = this.safeString (privateHashes, topic);
        if (prefix === undefined) {
            client.reject (error, topic);
            return;
        }
        const messageHashes = Object.keys (client.futures);
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            if ((messageHash === prefix) || messageHash.startsWith (prefix + ':')) {
                client.reject (error, messageHash);
            }
        }
    }

    override handleTextMessage (client: Client, message: string): void {
        if (message === 'pong') {
            this.handlePong (client, message);
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        const errors = this.safeList (message, 'errors');
        if (errors !== undefined) {
            this.handleErrorMessage (client, message);
            return;
        }
        const event = this.safeString (message, 'event');
        if (event === 'login') {
            this.handleAuthenticate (client, message);
            return;
        }
        if (event !== undefined) {
            this.handleSubscriptionStatus (client, message);
            return;
        }
        const topic = this.safeString (message, 'topic', '');
        const parts = topic.split (':');
        const channel = this.safeString (parts, 0);
        if (channel === 'update') {
            this.handleOrderBook (client, message);
        } else if (channel === 'snapshotL1') {
            this.handleBidAsk (client, message);
        } else if ((channel === 'tradeHistoryApi') || (channel === 'tradeHistoryApiV3')) {
            this.handleTrades (client, message);
        } else if ((channel === 'notificationApiV3') || (channel === 'notificationApiV4')) {
            this.handleOrders (client, message);
        } else if ((channel === 'fills') || (channel === 'fillsV2')) {
            this.handleMyTrades (client, message);
        } else if (channel === 'positionsV3') {
            this.handlePositions (client, message);
        }
    }
}
