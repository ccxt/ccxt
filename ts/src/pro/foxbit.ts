//  ---------------------------------------------------------------------------

import { sha256 } from '@noble/hashes/sha2.js';
import foxbitRest from '../foxbit.js';
import { Precise } from '../base/Precise.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import { AuthenticationError, BadRequest, BadSymbol, ExchangeError, ExchangeNotAvailable, InvalidNonce, PermissionDenied, RateLimitExceeded } from '../base/errors.js';
import type { Balances, Dict, Dictionary, Int, List, Market, MarketInterface, NullableDict, OHLCV, Order, OrderBook, Str, Ticker, Trade } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class foxbit extends foxbitRest {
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
                'watchTickers': false,
                'watchTrades': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'public': 'wss://api.foxbit.com.br/ws/v3/public',
                        'private': 'wss://api.foxbit.com.br/ws/v3/private',
                    },
                },
            },
            'options': {
                'ws': {
                    'cost': 6,
                    'options': {
                        'headers': {
                            'X-FB-CLIENT': 'ccxt',
                            'X-FB-CLIENT-VERSION': this.getCcxtVersion (),
                        },
                    },
                },
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'myTradesLimit': 1000,
                'OHLCVLimit': 1000,
                'watchBalance': {
                    'fetchBalanceSnapshot': true,
                    'awaitBalanceSnapshot': true,
                },
                'watchOrderBook': {
                    'interval': 100,
                    'emptySnapshotRetries': 3,
                    'emptySnapshotRetryDelay': 1000,
                    'untrustedSnapshotRetries': 10,
                    'resyncRetries': 10,
                    'maxSequenceRegression': 1000,
                    'maxStaleUpdates': 10,
                    'maxBufferedUpdates': 1000,
                },
                'watchOHLCV': {
                    'timeframes': {
                        '1m': '60',
                        '5m': '300',
                        '15m': '900',
                        '30m': '1800',
                        '1h': '3600',
                        '2h': '7200',
                        '4h': '14400',
                        '6h': '21600',
                        '12h': '43200',
                        '1d': '86400',
                        '1w': '604800',
                        '2w': '1209600',
                    },
                },
            },
            'streaming': {
                'ping': this.ping,
                'keepAlive': 20000,
            },
            'exceptions': {
                'ws': {
                    'exact': {
                        'Invalid API key': AuthenticationError,
                        'Invalid secret key': AuthenticationError,
                        'Invalid timestamp': InvalidNonce,
                        'Unauthorized. You must login first.': AuthenticationError,
                        'MAX_SUBSCRIPTIONS_REACHED': RateLimitExceeded,
                        'MAX_SUBSCRIPTIONS_PER_MESSAGE': BadRequest,
                        'MAX_MESSAGES': RateLimitExceeded,
                        'MAX_SIMULTANEOUS_CONNECTIONS': RateLimitExceeded,
                        'MAX_INTERVALED_CONNECTIONS': RateLimitExceeded,
                        'RATE_LIMIT_UNAVAILABLE': ExchangeNotAvailable,
                    },
                    'broad': {
                        "isn't on the trusted list": PermissionDenied,
                        'Invalid market': BadSymbol,
                        'Invalid channel': BadRequest,
                        'Invalid interval': BadRequest,
                        'MAX_SUBSCRIPTIONS_PER_MESSAGE': BadRequest,
                        'MAX_MESSAGES': RateLimitExceeded,
                    },
                },
            },
        });
    }

    /**
     * @ignore
     * @method
     * @name foxbit#watchPublic
     * @description subscribes to a public channel of one market
     * @param {string} channel the channel name, with the interval suffix when the channel has one
     * @param {object} market the market of the subscription
     * @param {string} messageHash the message hash the subscription resolves
     * @param {object} [extra] extra fields of the channel entry, such as the orderbook snapshot flag
     * @param {object} [subscription] the subscription state kept on the client
     * @returns {object} the resolved value of the subscription
     */
    async watchPublic (channel: string, market: MarketInterface, messageHash: string, extra: Dict = {}, subscription: NullableDict = undefined): Promise<unknown> {
        const url = this.urls['api']['ws']['public'];
        const entry: Dict = this.extend (extra, {
            'channel': channel,
            'market_symbol': market['id'],
        });
        const request: Dict = {
            'type': 'subscribe',
            'params': [ entry ],
        };
        return await this.watch (url, messageHash, request, messageHash, subscription);
    }

    /**
     * @method
     * @name foxbit#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.foxbit.com.br/ws/v3/#tag/ticker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async watchTicker (symbol: string, params = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const messageHash = 'ticker:' + market['symbol'];
        return await this.watchPublic ('ticker', market, messageHash, params) as Ticker;
    }

    handleTicker (client: Client, message: Dict): void {
        const requestParams = this.safeDict (message, 'params', {});
        const marketId = this.safeString (requestParams, 'market_symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const data = this.safeDict (message, 'data', {});
        const ticker = this.parseWsTicker (data, market);
        this.tickers[symbol] = ticker;
        client.resolve (ticker, 'ticker:' + symbol);
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        const best = this.safeDict (ticker, 'best', {});
        const lastTraded = this.safeDict (ticker, 'last_traded', {});
        const rolling = this.safeDict (ticker, 'rolling_24h', {});
        const timestamp = this.safeInteger (ticker, 'ts');
        let last = this.safeString (lastTraded, 'price');
        let change = this.safeString (rolling, 'price_change');
        let percentage = this.safeString (rolling, 'price_change_percent');
        if ((last !== undefined) && Precise.stringEq (last, '0')) {
            last = undefined;
            change = undefined;
            percentage = undefined;
        }
        return this.safeTicker ({
            'symbol': this.safeString (market, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': this.safeString (rolling, 'high'),
            'low': this.safeString (rolling, 'low'),
            'bid': this.safeString (best, 'bid'),
            'bidVolume': undefined,
            'ask': this.safeString (best, 'ask'),
            'askVolume': undefined,
            'vwap': undefined,
            'open': this.safeString (rolling, 'open'),
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': change,
            'percentage': percentage,
            'average': undefined,
            'baseVolume': this.safeString (rolling, 'volume'),
            'quoteVolume': undefined,
            'info': ticker,
        }, market);
    }

    /**
     * @method
     * @name foxbit#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.foxbit.com.br/ws/v3/#tag/trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/#/?id=public-trades)
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const messageHash = 'trades:' + market['symbol'];
        const trades = await this.watchPublic ('trades', market, messageHash, params) as ArrayCache;
        let finalLimit = limit;
        if (this.newUpdates) {
            finalLimit = trades.getLimit (market['symbol'], limit);
        }
        return this.filterBySinceLimit (trades, since, finalLimit, 'timestamp', true);
    }

    handleTrades (client: Client, message: Dict): void {
        const requestParams = this.safeDict (message, 'params', {});
        const marketId = this.safeString (requestParams, 'market_symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const trade = this.parseWsTrade (data[i], market);
            stored.append (trade);
        }
        client.resolve (stored, 'trades:' + symbol);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        const order = this.safeDict (trade, 'order');
        if (order !== undefined) {
            const marketId = this.safeString (order, 'market_symbol');
            const tradeMarket = this.safeMarket (marketId, market);
            const tradeTimestamp = this.safeInteger2 (trade, 'created_at', 'ts');
            return this.safeTrade ({
                'id': this.safeString (trade, 'id'),
                'info': trade,
                'timestamp': tradeTimestamp,
                'datetime': this.iso8601 (tradeTimestamp),
                'symbol': tradeMarket['symbol'],
                'order': this.safeString (order, 'id'),
                'type': undefined,
                'side': this.safeStringLower (order, 'side'),
                'takerOrMaker': this.safeStringLower (trade, 'role'),
                'price': this.safeString (trade, 'price'),
                'amount': this.safeString (trade, 'quantity'),
                'cost': undefined,
                'fee': {
                    'cost': this.safeString (trade, 'fee'),
                    'currency': this.safeCurrencyCode (this.safeString (trade, 'fee_currency_symbol')),
                },
            }, tradeMarket);
        }
        const timestamp = this.safeInteger (trade, 'ts');
        return this.safeTrade ({
            'id': this.safeString (trade, 'id'),
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeString (market, 'symbol'),
            'order': undefined,
            'type': undefined,
            'side': this.safeStringLower (trade, 'taker_side'),
            'takerOrMaker': undefined,
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString (trade, 'quantity'),
            'cost': undefined,
            'fee': undefined,
        }, market);
    }

    /**
     * @method
     * @name foxbit#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data, a snapshot that is not ready is asked again options.watchOrderBook.emptySnapshotRetries times and then taken as an empty book, a snapshot the update stream does not back (after a restart of the sequence, or far ahead of the buffered updates) is asked again up to untrustedSnapshotRetries times, and a gap no snapshot fits is resynced up to resyncRetries times, before the watch rejects with InvalidNonce
     * @see https://docs.foxbit.com.br/ws/v3/#tag/orderbook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] not used by foxbit watchOrderBook, the book keeps the snapshot levels and the updates at any depth, so levels below the snapshot depth may be incomplete
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.interval] the update interval of the orderbook channel in milliseconds, one of 100, 250, 500 or 1000, default is 100
     * @returns {object} an [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const options = this.safeDict (this.options, 'watchOrderBook', {});
        const defaultInterval = this.safeInteger (options, 'interval', 100);
        const interval = this.safeInteger (params, 'interval', defaultInterval);
        if (!this.inArray (interval, [ 100, 250, 500, 1000 ])) {
            throw new BadRequest (this.id + ' watchOrderBook() interval must be one of 100, 250, 500 or 1000');
        }
        const channel = 'orderbook-' + this.numberToString (interval);
        const messageHash = 'orderbook:' + market['symbol'];
        const url: string = this.urls['api']['ws']['public'];
        let subscriptions: Dict = {};
        if (url in this.clients) {
            const client = this.client (url);
            subscriptions = client.subscriptions;
        }
        const active = this.safeDict (subscriptions, messageHash);
        const activeChannel = this.safeString (active, 'channel');
        if ((activeChannel !== undefined) && (activeChannel !== channel)) {
            throw new BadRequest (this.id + ' watchOrderBook() is already subscribed to ' + activeChannel + ' for ' + market['symbol'] + ', one interval per market on a connection');
        }
        if ((active === undefined) && (market['symbol'] in this.orderbooks)) {
            const stored: WsOrderBook = this.orderbooks[market['symbol']];
            stored.reset ({});
            stored['nonce'] = undefined;
            stored.cache = [];
        }
        const extra: Dict = this.extend (this.omit (params, 'interval'), {
            'snapshot': true,
        });
        const subscription: Dict = {
            'channel': channel,
        };
        const orderbook = await this.watchPublic (channel, market, messageHash, extra, subscription) as WsOrderBook;
        return orderbook.limit ();
    }

    handleOrderBook (client: Client, message: Dict): void {
        const requestParams = this.safeDict (message, 'params', {});
        const marketId = this.safeString (requestParams, 'market_symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const messageHash = 'orderbook:' + symbol;
        const data = this.safeDict (message, 'data', {});
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({});
        }
        const orderbook: WsOrderBook = this.orderbooks[symbol];
        const event = this.safeString (message, 'event');
        if (event === 'snapshot') {
            const buffered: List = orderbook.cache;
            const bufferedLength = buffered.length;
            const cached: List = [];
            for (let i = 0; i < bufferedLength; i++) {
                cached.push (this.safeDict (buffered, i, {}));
            }
            this.handleOrderBookSnapshot (client, orderbook, data, symbol, requestParams, cached);
            return;
        }
        if (this.safeInteger (orderbook, 'nonce') === undefined) {
            orderbook.cache.push (data);
            const bookOptions = this.safeDict (this.options, 'watchOrderBook', {});
            const maxBufferedUpdates = this.safeInteger (bookOptions, 'maxBufferedUpdates', 1000);
            const cache: List = orderbook.cache;
            const cacheLength = cache.length;
            if (cacheLength > maxBufferedUpdates) {
                const dropped = cacheLength - maxBufferedUpdates;
                const kept: List = [];
                for (let i = 0; i < cacheLength; i++) {
                    if (i >= dropped) {
                        kept.push (this.safeDict (cache, i, {}));
                    }
                }
                orderbook.cache = kept;
            }
            return;
        }
        if (this.handleOrderBookDelta (client, orderbook, data, requestParams)) {
            client.resolve (orderbook, messageHash);
        }
    }

    /**
     * @ignore
     * @method
     * @name foxbit#handleOrderBookSnapshot
     * @description applies an orderbook snapshot and the updates buffered before it, or asks again for a snapshot that is empty or that the buffered stream cannot back after an epoch reset
     * @param {object} client the public websocket client
     * @param {object} orderbook the stored orderbook
     * @param {object} data the snapshot
     * @param {string} symbol unified market symbol
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {object[]} cached the updates buffered before the snapshot, past options.watchOrderBook.maxBufferedUpdates the oldest ones are dropped and the gap they leave asks for a new snapshot
     */
    handleOrderBookSnapshot (client: Client, orderbook: WsOrderBook, data: Dict, symbol: string, requestParams: Dict, cached: List): void {
        const messageHash = 'orderbook:' + symbol;
        const subscription = this.safeDict (client.subscriptions, messageHash);
        const emptySnapshots = this.safeInteger (subscription, 'emptySnapshots', 0);
        const untrustedSnapshots = this.safeInteger (subscription, 'untrustedSnapshots', 0);
        let deadEpochNonce = this.safeInteger (subscription, 'deadEpochNonce');
        const sequenceId = this.safeInteger (data, 'sequence_id');
        const snapshotBids: List = this.safeList (data, 'bids', []);
        const snapshotAsks: List = this.safeList (data, 'asks', []);
        const bidsLength = snapshotBids.length;
        const asksLength = snapshotAsks.length;
        const notReady = (sequenceId === 0) && (bidsLength === 0) && (asksLength === 0);
        const bookOptions = this.safeDict (this.options, 'watchOrderBook', {});
        const emptyRetries = this.safeInteger (bookOptions, 'emptySnapshotRetries', 3);
        const untrustedRetries = this.safeInteger (bookOptions, 'untrustedSnapshotRetries', 10);
        const maxRegression = this.safeInteger (bookOptions, 'maxSequenceRegression', 1000);
        const pending: List = this.orderBookUpdatesSinceRestart (cached);
        const pendingLength = pending.length;
        let newestBuffered: Int = undefined;
        if (pendingLength > 0) {
            newestBuffered = this.safeInteger (this.safeDict (pending, pendingLength - 1, {}), 'last_sequence_id');
        }
        let aheadOfStream = false;
        if (!notReady && (sequenceId !== undefined) && (newestBuffered !== undefined)) {
            aheadOfStream = sequenceId > (newestBuffered + maxRegression);
        }
        if (aheadOfStream) {
            if (deadEpochNonce === undefined) {
                deadEpochNonce = sequenceId;
            } else if ((sequenceId !== undefined) && (sequenceId > deadEpochNonce)) {
                deadEpochNonce = sequenceId;
            }
        }
        const untrusted = aheadOfStream || (!notReady && !this.isOrderBookSnapshotTrusted (sequenceId, pending, deadEpochNonce));
        if ((subscription !== undefined) && untrusted && (untrustedSnapshots >= untrustedRetries)) {
            this.dropOrderBook (client, orderbook, messageHash, this.id + ' watchOrderBook() got ' + this.numberToString (untrustedRetries) + ' snapshots of ' + symbol + ' that the update stream does not back, the exchange may still be serving the book from before a restart of the sequence');
            return;
        }
        if ((subscription !== undefined) && ((notReady && (emptySnapshots < emptyRetries)) || untrusted)) {
            const retained: List = [];
            for (let i = 0; i < pendingLength; i++) {
                retained.push (this.safeDict (pending, i, {}));
            }
            orderbook.cache = retained;
            let attempt = this.sum (emptySnapshots, 1);
            if (untrusted) {
                attempt = this.sum (untrustedSnapshots, 1);
                subscription['untrustedSnapshots'] = attempt;
                subscription['deadEpochNonce'] = deadEpochNonce;
            } else {
                subscription['emptySnapshots'] = attempt;
            }
            this.scheduleOrderBookRetry (client, requestParams, subscription, messageHash, attempt);
            return;
        }
        if (subscription !== undefined) {
            subscription['emptySnapshots'] = 0;
            subscription['untrustedSnapshots'] = 0;
            subscription['retryId'] = undefined;
            subscription['deadEpochNonce'] = undefined;
            subscription['staleUpdates'] = 0;
            client.subscriptions[messageHash] = subscription;
        }
        const snapshot = this.parseOrderBook (data, symbol, undefined, 'bids', 'asks');
        snapshot['nonce'] = sequenceId;
        orderbook.reset (snapshot);
        orderbook.cache = [];
        const leftover: List = [];
        let resyncSeed: NullableDict = undefined;
        let synced = true;
        for (let i = 0; i < pendingLength; i++) {
            const update = this.safeDict (pending, i, {});
            if (synced) {
                const nonce = this.safeInteger (orderbook, 'nonce', 0);
                const firstSequenceId = this.safeInteger (update, 'first_sequence_id');
                const lastSequenceId = this.safeInteger (update, 'last_sequence_id');
                const covered = (lastSequenceId === undefined) || (lastSequenceId <= nonce);
                const inverted = (firstSequenceId !== undefined) && (lastSequenceId !== undefined) && (lastSequenceId < firstSequenceId);
                if (inverted) {
                    this.resyncOrderBook (client, orderbook, requestParams, undefined, true);
                    synced = false;
                } else if (covered) {
                    synced = true;
                } else if ((firstSequenceId !== undefined) && (firstSequenceId > (nonce + 1))) {
                    resyncSeed = update;
                    this.resyncOrderBook (client, orderbook, requestParams, update, false);
                    synced = false;
                } else {
                    this.applyOrderBookUpdate (orderbook, update);
                }
            } else {
                leftover.push (update);
            }
        }
        if (synced) {
            const syncedSubscription = this.safeDict (client.subscriptions, messageHash);
            if (syncedSubscription !== undefined) {
                syncedSubscription['resyncs'] = 0;
                client.subscriptions[messageHash] = syncedSubscription;
            }
            client.resolve (orderbook, messageHash);
            return;
        }
        const merged: List = [];
        if (resyncSeed !== undefined) {
            merged.push (resyncSeed);
        }
        const leftoverLength = leftover.length;
        for (let i = 0; i < leftoverLength; i++) {
            merged.push (this.safeDict (leftover, i, {}));
        }
        orderbook.cache = merged;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#orderBookUpdatesSinceRestart
     * @description copies the buffered updates from the last window of a new epoch on, which starts again from sequence 1, dropping the ones before it
     * @param {object[]} updates the buffered orderbook updates
     * @returns {object[]} a new list with the updates from the last epoch reset on
     */
    orderBookUpdatesSinceRestart (updates: List): List {
        const updatesLength = updates.length;
        let restartIndex = 0;
        for (let i = 0; i < updatesLength; i++) {
            if (this.safeInteger (this.safeDict (updates, i, {}), 'first_sequence_id') === 1) {
                restartIndex = i;
            }
        }
        const result: List = [];
        for (let i = 0; i < updatesLength; i++) {
            if (i >= restartIndex) {
                result.push (this.safeDict (updates, i, {}));
            }
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#isOrderBookSnapshotTrusted
     * @description after an epoch reset the exchange can still serve the book of the previous epoch, so a snapshot is only trusted when the buffered stream backs it
     * @param {int} sequenceId the sequence id of the snapshot
     * @param {object[]} pending the updates buffered since the epoch reset
     * @param {int} [deadEpochNonce] the highest sequence id of the previous epoch, set when a reset was detected
     * @returns {boolean} true if the snapshot can be applied
     */
    isOrderBookSnapshotTrusted (sequenceId: Int, pending: List, deadEpochNonce: Int): boolean {
        if ((deadEpochNonce === undefined) || (sequenceId === undefined)) {
            return true;
        }
        const pendingLength = pending.length;
        let newestBuffered = 0;
        if (pendingLength > 0) {
            newestBuffered = this.safeInteger (this.safeDict (pending, pendingLength - 1, {}), 'last_sequence_id', 0);
        }
        const bookOptions = this.safeDict (this.options, 'watchOrderBook', {});
        const maxRegression = this.safeInteger (bookOptions, 'maxSequenceRegression', 1000);
        const withinReach = sequenceId <= (newestBuffered + maxRegression);
        if (sequenceId <= newestBuffered) {
            return true;
        }
        return withinReach && ((sequenceId < deadEpochNonce) || (newestBuffered > deadEpochNonce));
    }

    /**
     * @ignore
     * @method
     * @name foxbit#scheduleOrderBookRetry
     * @description asks for a new orderbook snapshot after a backoff of attempt times options.watchOrderBook.emptySnapshotRetryDelay, capped at emptySnapshotRetries times it
     * @param {object} client the public websocket client
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {object} subscription the orderbook subscription
     * @param {string} messageHash the message hash of the orderbook
     * @param {int} attempt the number of the attempt, from 1
     */
    scheduleOrderBookRetry (client: Client, requestParams: Dict, subscription: Dict, messageHash: string, attempt: number): void {
        const bookOptions = this.safeDict (this.options, 'watchOrderBook', {});
        const retries = this.safeInteger (bookOptions, 'emptySnapshotRetries', 3);
        const retryDelay = this.safeInteger (bookOptions, 'emptySnapshotRetryDelay', 1000);
        let cap = retries;
        if (cap < 1) {
            cap = 1;
        }
        let step = attempt;
        if (step > cap) {
            step = cap;
        }
        const retryId = this.uuid ();
        subscription['retryId'] = retryId;
        client.subscriptions[messageHash] = subscription;
        const retryAfter = step * retryDelay;
        this.delay (retryAfter, this.retryOrderBookSnapshot, client.url, requestParams, retryId);
    }

    /**
     * @ignore
     * @method
     * @name foxbit#dropOrderBook
     * @description gives up on an orderbook that cannot be synced: rejects the watch, forgets the subscription and empties the book, so that the next watch subscribes again
     * @param {object} client the public websocket client
     * @param {object} orderbook the stored orderbook
     * @param {string} messageHash the message hash of the orderbook
     * @param {string} message the message of the InvalidNonce the watch rejects with
     */
    dropOrderBook (client: Client, orderbook: WsOrderBook, messageHash: string, message: string): void {
        this.forgetSubscription (client, messageHash);
        orderbook.reset ({});
        orderbook['nonce'] = undefined;
        orderbook.cache = [];
        client.reject (new InvalidNonce (message), messageHash);
    }

    /**
     * @ignore
     * @method
     * @name foxbit#resyncOrderBook
     * @description resets the orderbook and asks for a new snapshot on the same connection, at once the first time and then with the snapshot retry backoff until a snapshot is applied
     * @param {object} client the public websocket client
     * @param {object} orderbook the stored orderbook
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {object} [seed] the update that detected the problem, kept to be applied over the new snapshot
     * @param {boolean} epochReset true if the stream restarted or ran behind the book, so that a snapshot of the previous epoch is not accepted
     */
    resyncOrderBook (client: Client, orderbook: WsOrderBook, requestParams: Dict, seed: NullableDict, epochReset: boolean): void {
        const symbol = this.safeSymbol (this.safeString (requestParams, 'market_symbol'));
        const messageHash = 'orderbook:' + symbol;
        const subscription = this.safeDict (client.subscriptions, messageHash);
        let resyncs = 0;
        if (subscription !== undefined) {
            const nonce = this.safeInteger (orderbook, 'nonce');
            const deadEpochNonce = this.safeInteger (subscription, 'deadEpochNonce', 0);
            if (epochReset && (nonce !== undefined) && (nonce > deadEpochNonce)) {
                subscription['deadEpochNonce'] = nonce;
            }
            resyncs = this.safeInteger (subscription, 'resyncs', 0);
            const bookOptions = this.safeDict (this.options, 'watchOrderBook', {});
            const resyncRetries = this.safeInteger (bookOptions, 'resyncRetries', 10);
            if (resyncs >= resyncRetries) {
                this.dropOrderBook (client, orderbook, messageHash, this.id + ' watchOrderBook() resynced ' + this.numberToString (resyncRetries) + ' times without a snapshot of ' + symbol + ' that the update stream fits');
                return;
            }
            subscription['resyncs'] = this.sum (resyncs, 1);
            subscription['staleUpdates'] = 0;
            client.subscriptions[messageHash] = subscription;
        }
        orderbook.reset ({});
        orderbook['nonce'] = undefined;
        const seeded: List = [];
        if (seed !== undefined) {
            seeded.push (seed);
        }
        orderbook.cache = seeded;
        if ((subscription === undefined) || (resyncs === 0)) {
            this.spawn (this.resubscribeOrderBook, client, requestParams);
        } else {
            this.scheduleOrderBookRetry (client, requestParams, subscription, messageHash, resyncs);
        }
    }

    handleOrderBookDelta (client: Client, orderbook: WsOrderBook, delta: Dict, requestParams: Dict): boolean {
        const nonce = this.safeInteger (orderbook, 'nonce', 0);
        const firstSequenceId = this.safeInteger (delta, 'first_sequence_id');
        const lastSequenceId = this.safeInteger (delta, 'last_sequence_id');
        if (firstSequenceId === 1) {
            this.resyncOrderBook (client, orderbook, requestParams, delta, true);
            return false;
        }
        if ((firstSequenceId !== undefined) && (lastSequenceId !== undefined) && (lastSequenceId < firstSequenceId)) {
            this.resyncOrderBook (client, orderbook, requestParams, undefined, true);
            return false;
        }
        if (lastSequenceId === undefined) {
            return true;
        }
        const messageHash = 'orderbook:' + this.safeSymbol (this.safeString (requestParams, 'market_symbol'));
        const subscription = this.safeDict (client.subscriptions, messageHash);
        const staleUpdates = this.safeInteger (subscription, 'staleUpdates', 0);
        if (lastSequenceId <= nonce) {
            const bookOptions = this.safeDict (this.options, 'watchOrderBook', {});
            const maxRegression = this.safeInteger (bookOptions, 'maxSequenceRegression', 1000);
            const maxStaleUpdates = this.safeInteger (bookOptions, 'maxStaleUpdates', 10);
            if (nonce > (lastSequenceId + maxRegression)) {
                this.resyncOrderBook (client, orderbook, requestParams, delta, true);
                return false;
            }
            if ((staleUpdates + 1) >= maxStaleUpdates) {
                this.resyncOrderBook (client, orderbook, requestParams, undefined, true);
                return false;
            }
            if (subscription !== undefined) {
                subscription['staleUpdates'] = this.sum (staleUpdates, 1);
                client.subscriptions[messageHash] = subscription;
            }
            return true;
        }
        if ((firstSequenceId !== undefined) && (firstSequenceId > (nonce + 1))) {
            this.resyncOrderBook (client, orderbook, requestParams, delta, false);
            return false;
        }
        if ((subscription !== undefined) && (staleUpdates > 0)) {
            subscription['staleUpdates'] = 0;
            client.subscriptions[messageHash] = subscription;
        }
        this.applyOrderBookUpdate (orderbook, delta);
        return true;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#applyOrderBookUpdate
     * @description applies the levels of an orderbook update and moves the book to its last sequence id
     * @param {object} orderbook the stored orderbook
     * @param {object} delta the orderbook update
     */
    applyOrderBookUpdate (orderbook: WsOrderBook, delta: Dict): void {
        this.handleDeltas (orderbook['asks'], this.safeList (delta, 'asks', []));
        this.handleDeltas (orderbook['bids'], this.safeList (delta, 'bids', []));
        orderbook['nonce'] = this.safeInteger (delta, 'last_sequence_id');
        const timestamp = this.safeInteger (delta, 'ts');
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
    }

    override handleDelta (bookside: OrderBookSide, delta: List): void {
        const price = this.safeFloat (delta, 0);
        const amount = this.safeFloat (delta, 1);
        bookside.store (price, amount);
    }

    override handleDeltas (bookside: OrderBookSide, deltas: List): void {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta (bookside, this.safeList (deltas, i, []));
        }
    }

    /**
     * @ignore
     * @method
     * @name foxbit#retryOrderBookSnapshot
     * @description asks again for an orderbook snapshot after the backoff of an empty or untrusted snapshot or of a repeated resync, unless the book synced in the meantime
     * @param {string} url the url of the public websocket connection
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {string} retryId the id of this retry, stored on the subscription that scheduled it
     * @returns {boolean} true once a new snapshot arrived or the book was already synced, false if the subscription failed, the connection that scheduled the retry is gone or a newer retry replaced this one
     */
    async retryOrderBookSnapshot (url: string, requestParams: Dict, retryId: string): Promise<boolean> {
        if (!(url in this.clients)) {
            return false;
        }
        const client = this.client (url);
        const messageHash = this.messageHashFromParams (requestParams);
        const subscription = this.safeDict (client.subscriptions, messageHash);
        if (this.safeString (subscription, 'retryId') !== retryId) {
            return false;
        }
        const market = this.safeMarket (this.safeString (requestParams, 'market_symbol'));
        const symbol = market['symbol'];
        if (symbol in this.orderbooks) {
            const orderbook: WsOrderBook = this.orderbooks[symbol];
            if (this.safeInteger (orderbook, 'nonce') !== undefined) {
                return true;
            }
        }
        return await this.resubscribeOrderBook (client, requestParams);
    }

    /**
     * @ignore
     * @method
     * @name foxbit#resubscribeOrderBook
     * @description asks for a new orderbook snapshot on the same connection, through the rate limiter, after the sequence ids broke
     * @param {object} client the public websocket client
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @returns {boolean} true once the new snapshot arrived, false if the subscription failed
     */
    async resubscribeOrderBook (client: Client, requestParams: Dict): Promise<boolean> {
        const messageHash = this.messageHashFromParams (requestParams);
        if (messageHash === undefined) {
            return false;
        }
        const subscription = this.safeDict (client.subscriptions, messageHash);
        delete client.subscriptions[messageHash];
        const entry: Dict = this.extend (requestParams, {
            'snapshot': true,
        });
        const request: Dict = {
            'type': 'subscribe',
            'params': [ entry ],
        };
        try {
            await this.watch (client.url, messageHash, request, messageHash, subscription);
        } catch (e) {
            return false;
        }
        return true;
    }

    /**
     * @method
     * @name foxbit#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market, the channel only sends closed candles, right after each interval ends
     * @see https://docs.foxbit.com.br/ws/v3/#tag/candle
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe = '1m', since: Int = undefined, limit: Int = undefined, params = {}): Promise<OHLCV[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const options = this.safeDict (this.options, 'watchOHLCV', {});
        const timeframes = this.safeDict (options, 'timeframes', {});
        const interval = this.safeString (timeframes, timeframe);
        if (interval === undefined) {
            throw new BadRequest (this.id + ' watchOHLCV() does not support the ' + timeframe + ' timeframe');
        }
        const messageHash = 'ohlcv:' + market['symbol'] + ':' + timeframe;
        const ohlcv = await this.watchPublic ('candle-' + interval, market, messageHash, params) as ArrayCacheByTimestamp;
        let finalLimit = limit;
        if (this.newUpdates) {
            finalLimit = ohlcv.getLimit (market['symbol'], limit);
        }
        return this.filterBySinceLimit (ohlcv, since, finalLimit, 0, true);
    }

    handleOHLCV (client: Client, message: Dict): void {
        const requestParams = this.safeDict (message, 'params', {});
        const marketId = this.safeString (requestParams, 'market_symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const channel = this.safeString (requestParams, 'channel', '');
        const parts = channel.split ('-');
        const interval = this.safeString (parts, 1);
        const options = this.safeDict (this.options, 'watchOHLCV', {});
        const timeframes = this.safeDict (options, 'timeframes', {});
        const timeframe = this.findTimeframe (interval, timeframes);
        if (timeframe === undefined) {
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
        const stored: ArrayCacheByTimestamp = symbolOhlcvs[timeframe];
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const candle = this.parseWsOHLCV (data[i], market);
            stored.append (candle);
        }
        client.resolve (stored, 'ohlcv:' + symbol + ':' + timeframe);
    }

    override parseWsOHLCV (ohlcv: Dict | List, market: Market = undefined): OHLCV {
        return [
            this.safeInteger (ohlcv, 0),
            this.safeNumber (ohlcv, 3),
            this.safeNumber (ohlcv, 1),
            this.safeNumber (ohlcv, 2),
            this.safeNumber (ohlcv, 4),
            this.safeNumber (ohlcv, 5),
        ];
    }

    /**
     * @ignore
     * @method
     * @name foxbit#authenticate
     * @description logs in the private websocket connection with a signed message
     * @see https://docs.foxbit.com.br/ws/v3/#tag/authentication
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the login confirmation sent by the exchange
     */
    async authenticate (params: Dict = {}): Promise<Dict> {
        this.checkRequiredCredentials ();
        const url = this.urls['api']['ws']['private'];
        const client = this.client (url);
        const messageHash = 'authenticated';
        const future = client.reusableFuture (messageHash);
        if (this.safeBool (client.subscriptions, messageHash) === undefined) {
            const timestamp = this.milliseconds ();
            const signature = this.hmac (this.encode (this.numberToString (timestamp) + 'login'), this.encode (this.secret), sha256);
            const login: Dict = {
                'timestamp': timestamp,
                'api_key': this.apiKey,
                'signature': signature,
            };
            const request: Dict = {
                'type': 'login',
                'params': [ login ],
            };
            this.watch (url, messageHash, this.extend (params, request), messageHash);
        }
        return await future;
    }

    handleAuthenticate (client: Client, message: Dict): void {
        const messageHash = 'authenticated';
        const data = this.safeDict (message, 'data', {});
        const succeeded = (this.safeString (message, 'event') === 'success') && this.safeBool (data, 'authenticated', false);
        if (succeeded) {
            client.subscriptions['loggedIn'] = true;
            if (messageHash in client.futures) {
                const future = client.futures[messageHash];
                future.resolve (message);
            }
            return;
        }
        const errorMessage = this.safeString (data, 'message', 'login failed');
        const feedback = this.id + ' ' + errorMessage;
        let exception: unknown = undefined;
        try {
            this.throwExactlyMatchedException (this.exceptions['ws']['exact'], errorMessage, feedback);
            this.throwBroadlyMatchedException (this.exceptions['ws']['broad'], errorMessage, feedback);
            exception = new AuthenticationError (feedback);
        } catch (e) {
            exception = e;
        }
        client.reject (exception, messageHash);
        if (messageHash in client.subscriptions) {
            delete client.subscriptions[messageHash];
        }
    }

    /**
     * @ignore
     * @method
     * @name foxbit#watchPrivate
     * @description logs in and subscribes to one type of the accounts channel
     * @param {string} type one of BALANCE, ORDER or TRADE
     * @param {string} messageHash the message hash the subscription resolves
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the resolved value of the subscription
     */
    async watchPrivate (type: string, messageHash: string, params: Dict = {}): Promise<unknown> {
        await this.authenticate ();
        const url = this.urls['api']['ws']['private'];
        const entry: Dict = {
            'channel': 'accounts',
            'type': type,
        };
        const request: Dict = {
            'type': 'subscribe',
            'params': [ entry ],
        };
        return await this.watch (url, messageHash, this.extend (params, request), 'accounts:' + type);
    }

    /**
     * @method
     * @name foxbit#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders, each update carries one currency, so the first call returns the REST balance unless options.watchBalance.fetchBalanceSnapshot is false, or unless options.watchBalance.awaitBalanceSnapshot is false and an update arrives first, then holding only the currencies updated so far
     * @see https://docs.foxbit.com.br/ws/v3/#tag/accountEvents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override async watchBalance (params = {}): Promise<Balances> {
        await this.loadMarkets ();
        await this.authenticate ();
        const url = this.urls['api']['ws']['private'];
        const client = this.client (url);
        const options = this.safeDict (this.options, 'watchBalance', {});
        const fetchBalanceSnapshot = this.safeBool (options, 'fetchBalanceSnapshot', true);
        if (fetchBalanceSnapshot && !('accounts:BALANCE' in client.subscriptions)) {
            this.balance = {};
            this.options['balanceSnapshotId'] = this.sum (this.safeInteger (this.options, 'balanceSnapshotId', 0), 1);
            client.subscriptions['fetchBalanceSnapshot'] = false;
        }
        return await this.watchPrivate ('BALANCE', 'balance', params) as Balances;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#loadBalanceSnapshot
     * @description fetches the REST balance for the private connection and merges the updates received meanwhile over it
     * @param {object} client the private websocket client
     * @param {int} snapshotId the id of the balance subscription that asked for it, an answer of a previous one is discarded
     * @returns {boolean} true if the snapshot was applied, false if it failed or a newer balance subscription replaced it
     */
    async loadBalanceSnapshot (client: Client, snapshotId: Int): Promise<boolean> {
        try {
            const response = await this.fetchBalance ();
            if (this.safeInteger (this.options, 'balanceSnapshotId') !== snapshotId) {
                return false;
            }
            this.balance = this.safeBalance (this.extend (response, this.balance));
            delete client.subscriptions['fetchBalanceSnapshot'];
            client.resolve (this.balance, 'balance');
            return true;
        } catch (e) {
            if (this.safeInteger (this.options, 'balanceSnapshotId') !== snapshotId) {
                return false;
            }
            delete client.subscriptions['fetchBalanceSnapshot'];
            if ('accounts:BALANCE' in client.subscriptions) {
                delete client.subscriptions['accounts:BALANCE'];
            }
            if ('balance' in client.futures) {
                client.reject (e, 'balance');
            }
            return false;
        }
    }

    handleBalance (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        const code = this.safeCurrencyCode (this.safeString (data, 'currency_symbol'));
        if (code === undefined) {
            return;
        }
        const account: Dict = this.account ();
        account['free'] = this.safeString (data, 'available');
        account['used'] = this.safeString (data, 'hold');
        const timestamp = this.safeInteger (data, 'ts');
        this.balance['info'] = data;
        this.balance['timestamp'] = timestamp;
        this.balance['datetime'] = this.iso8601 (timestamp);
        this.balance[code] = account;
        this.balance = this.safeBalance (this.balance);
        const options = this.safeDict (this.options, 'watchBalance', {});
        const awaitBalanceSnapshot = this.safeBool (options, 'awaitBalanceSnapshot', true);
        if (awaitBalanceSnapshot && ('fetchBalanceSnapshot' in client.subscriptions)) {
            return;
        }
        client.resolve (this.balance, 'balance');
    }

    /**
     * @method
     * @name foxbit#watchOrders
     * @description watches information on multiple orders made by the user, an order rejected before it was saved carries no id and is not returned
     * @see https://docs.foxbit.com.br/ws/v3/#tag/accountEvents
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Order[]> {
        await this.loadMarkets ();
        let messageHash = 'orders';
        let unifiedSymbol: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            unifiedSymbol = market['symbol'];
            messageHash = messageHash + ':' + unifiedSymbol;
        }
        const orders = await this.watchPrivate ('ORDER', messageHash, params) as ArrayCacheBySymbolById;
        let finalLimit = limit;
        if (this.newUpdates) {
            finalLimit = orders.getLimit (unifiedSymbol, limit);
        }
        return this.filterBySymbolSinceLimit (orders, unifiedSymbol, since, finalLimit, true);
    }

    handleOrder (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        const order = this.parseWsOrder (data);
        const id = this.safeString (order, 'id');
        if (id === undefined) {
            return;
        }
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const cachedOrders = this.orders;
        const symbol = this.safeString (order, 'symbol', '');
        const ordersBySymbol = this.safeDict (cachedOrders.hashmap, symbol, {});
        const previous = this.safeDict (ordersBySymbol, id);
        if (previous !== undefined) {
            const previousFinal = this.isFinalOrderEvent (this.safeDict (previous, 'info', {}));
            const currentFinal = this.isFinalOrderEvent (data);
            if (previousFinal && !currentFinal) {
                return;
            }
            const previousUpdate = this.safeInteger (previous, 'lastUpdateTimestamp');
            const currentUpdate = this.safeInteger (order, 'lastUpdateTimestamp');
            if (!currentFinal && (previousUpdate !== undefined) && (currentUpdate !== undefined) && (currentUpdate < previousUpdate)) {
                return;
            }
            const previousFilled = this.safeString (previous, 'filled');
            const currentFilled = this.safeString (order, 'filled');
            if (!currentFinal && (previousFilled !== undefined) && (currentFilled !== undefined) && Precise.stringLt (currentFilled, previousFilled)) {
                return;
            }
            const previousState = this.safeString (this.safeDict (previous, 'info', {}), 'state');
            const currentState = this.safeString (data, 'state');
            const filledMore = (previousFilled !== undefined) && (currentFilled !== undefined) && Precise.stringGt (currentFilled, previousFilled);
            if (!currentFinal && (previousState === 'PENDING_CANCEL') && (currentState !== 'PENDING_CANCEL') && (currentUpdate === undefined) && !filledMore) {
                return;
            }
            const previousTimestamp = this.safeInteger (previous, 'timestamp');
            if (previousTimestamp !== undefined) {
                let timestamp: Str = this.numberToString (previousTimestamp);
                const createdAt = this.safeString (data, 'created_at');
                const previousCreatedAt = this.safeString (this.safeDict (previous, 'info', {}), 'created_at');
                if ((createdAt !== undefined) && (previousCreatedAt === undefined)) {
                    timestamp = createdAt;
                } else if (createdAt !== undefined) {
                    const sameSecond = Precise.stringEq (Precise.stringDiv (timestamp, '1000', 0), Precise.stringDiv (createdAt, '1000', 0));
                    if (sameSecond) {
                        timestamp = Precise.stringMax (timestamp, createdAt);
                    } else {
                        timestamp = Precise.stringMin (timestamp, createdAt);
                    }
                }
                order['timestamp'] = this.parseToInt (timestamp);
                order['datetime'] = this.iso8601 (order['timestamp']);
            }
            order['type'] = this.safeString (previous, 'type', order['type']);
            if ((currentUpdate === undefined) && (previousUpdate !== undefined)) {
                order['lastUpdateTimestamp'] = previousUpdate;
            }
        }
        cachedOrders.append (order);
        client.resolve (cachedOrders, 'orders');
        client.resolve (cachedOrders, 'orders:' + symbol);
    }

    /**
     * @ignore
     * @method
     * @name foxbit#isFinalOrderEvent
     * @description tells if an order event closes the order, a REJECTED state only does when the exchange rejected the order, since unknown states also arrive as REJECTED
     * @param {object} orderData the order event of the accounts channel
     * @returns {boolean} true if no later event can change the state of the order
     */
    isFinalOrderEvent (orderData: Dict): boolean {
        const state = this.safeString (orderData, 'state');
        if (state === 'REJECTED') {
            return this.safeString (orderData, 'change_reason') === 'REJECT';
        }
        return this.inArray (state, [ 'FILLED', 'CANCELED', 'PARTIALLY_CANCELED' ]);
    }

    parseWsOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'ACTIVE': 'open',
            'PARTIALLY_FILLED': 'open',
            'PENDING_SETTLEMENT': 'open',
            'FILLED': 'closed',
            'PENDING_CANCEL': 'canceled',
            'PARTIALLY_CANCELED': 'canceled',
            'CANCELED': 'canceled',
            'REJECTED': 'rejected',
        };
        return this.safeString (statuses, status, status);
    }

    parseWsOrderType (type: Str): Str {
        const types: Dict = {
            'LIMIT': 'limit',
            'MARKET': 'market',
            'INSTANT': 'market',
            'STOP_LIMIT': 'limit',
            'STOP_MARKET': 'market',
            'TRAILING_STOP_LIMIT': 'limit',
            'TRAILING_STOP_MARKET': 'market',
            'OCO': 'limit',
        };
        return this.safeStringLower (types, type, type);
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        const marketId = this.safeString (order, 'market_symbol');
        const orderMarket = this.safeMarket (marketId, market);
        const timestamp = this.safeIntegerN (order, [ 'created_at', 'updated_at', 'ts' ]);
        let average = this.safeString (order, 'avg_price');
        if ((average !== undefined) && Precise.stringEq (average, '0')) {
            average = undefined;
        }
        const state = this.safeString (order, 'state');
        let status = this.parseWsOrderStatus (state);
        if ((state === 'REJECTED') && !this.isFinalOrderEvent (order)) {
            status = undefined;
        }
        return this.safeOrder ({
            'id': this.safeString (order, 'id'),
            'clientOrderId': this.safeString (order, 'client_order_id'),
            'info': order,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.safeInteger (order, 'updated_at'),
            'status': status,
            'symbol': orderMarket['symbol'],
            'type': this.parseWsOrderType (this.safeString (order, 'type')),
            'timeInForce': undefined,
            'postOnly': undefined,
            'reduceOnly': undefined,
            'side': this.safeStringLower (order, 'side'),
            'price': this.safeString (order, 'price'),
            'triggerPrice': this.safeString (order, 'stop_price'),
            'takeProfitPrice': undefined,
            'stopLossPrice': undefined,
            'cost': undefined,
            'average': average,
            'amount': this.safeString (order, 'quantity'),
            'filled': this.safeString (order, 'quantity_executed'),
            'remaining': undefined,
            'trades': undefined,
            'fee': undefined,
        }, orderMarket);
    }

    /**
     * @method
     * @name foxbit#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://docs.foxbit.com.br/ws/v3/#tag/accountEvents
     * @param {string} [symbol] unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        let messageHash = 'myTrades';
        let unifiedSymbol: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            unifiedSymbol = market['symbol'];
            messageHash = messageHash + ':' + unifiedSymbol;
        }
        const trades = await this.watchPrivate ('TRADE', messageHash, params) as ArrayCacheBySymbolById;
        let finalLimit = limit;
        if (this.newUpdates) {
            finalLimit = trades.getLimit (unifiedSymbol, limit);
        }
        return this.filterBySymbolSinceLimit (trades, unifiedSymbol, since, finalLimit, true);
    }

    handleMyTrade (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'myTradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const cachedTrades = this.myTrades;
        const trade = this.parseWsTrade (data);
        cachedTrades.append (trade);
        client.resolve (cachedTrades, 'myTrades');
        client.resolve (cachedTrades, 'myTrades:' + this.safeString (trade, 'symbol', ''));
    }

    override ping (client: Client): Dict {
        const entry: Dict = {
            'channel': 'ping',
        };
        return {
            'type': 'message',
            'params': [ entry ],
        };
    }

    handlePong (client: Client, message: Dict): Dict {
        client.lastPong = this.milliseconds ();
        return message;
    }

    handleSubscriptionStatus (client: Client, message: Dict): Dict {
        const requestParams = this.safeDict (message, 'params', {});
        const messageHash = this.messageHashFromParams (requestParams);
        if (messageHash !== undefined) {
            const confirmed = this.safeDict (client.subscriptions, 'confirmed', {});
            confirmed[this.subscribeHashFromParams (requestParams, messageHash)] = true;
            client.subscriptions['confirmed'] = confirmed;
        }
        const isBalance = (this.safeString (requestParams, 'channel') === 'accounts') && (this.safeString (requestParams, 'type') === 'BALANCE');
        if (isBalance && (this.safeBool (client.subscriptions, 'fetchBalanceSnapshot', true) === false)) {
            client.subscriptions['fetchBalanceSnapshot'] = true;
            this.spawn (this.loadBalanceSnapshot, client, this.safeInteger (this.options, 'balanceSnapshotId'));
        }
        return message;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#errorFeedback
     * @description describes an error frame for an exception from its event, routing params, code and message, leaving out the frame the client sent, which the exchange echoes back in input
     * @param {object} message the error frame
     * @param {string} [errorMessage] the error message of the frame
     * @returns {string} the exception message
     */
    errorFeedback (message: Dict, errorMessage: Str): string {
        const requestParams = this.safeDict (message, 'params', {});
        const routing: Dict = {};
        const keys = [ 'channel', 'market_symbol', 'type' ];
        for (let i = 0; i < keys.length; i++) {
            const value = this.safeString (requestParams, keys[i]);
            if (value !== undefined) {
                routing[keys[i]] = value;
            }
        }
        const error = this.safeDict (message, 'error', {});
        const context: Dict = {
            'type': this.safeString (message, 'type'),
            'event': this.safeString (message, 'event'),
            'params': routing,
            'code': this.safeString (error, 'code'),
            'message': errorMessage,
        };
        return this.id + ' ' + this.json (context);
    }

    /**
     * @ignore
     * @method
     * @name foxbit#forgetSubscription
     * @description drops a subscription and its confirmation, so that the next watch subscribes again
     * @param {object} client the websocket client
     * @param {string} subscribeHash the subscribe hash of the subscription
     */
    forgetSubscription (client: Client, subscribeHash: string): void {
        if (subscribeHash in client.subscriptions) {
            delete client.subscriptions[subscribeHash];
        }
        const confirmed = this.safeDict (client.subscriptions, 'confirmed', {});
        if (subscribeHash in confirmed) {
            client.subscriptions['confirmed'] = this.omit (confirmed, subscribeHash);
        }
    }

    handleErrorMessage (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        const error = this.safeDict (message, 'error', {});
        const errorMessage = this.safeStringN (message, [ 'message', 'details' ], this.safeString2 (data, 'message', 'details', this.safeString (error, 'details')));
        const feedback = this.errorFeedback (message, errorMessage);
        let exception: unknown = undefined;
        try {
            this.throwExactlyMatchedException (this.exceptions['ws']['exact'], this.safeString (error, 'code'), feedback);
            this.throwExactlyMatchedException (this.exceptions['ws']['exact'], errorMessage, feedback);
            this.throwBroadlyMatchedException (this.exceptions['ws']['broad'], errorMessage, feedback);
            exception = new ExchangeError (feedback);
        } catch (e) {
            exception = e;
        }
        const requestParams = this.safeDict (message, 'params', {});
        const messageHash = this.messageHashFromParams (requestParams);
        if (messageHash === undefined) {
            if (exception instanceof BadSymbol) {
                exception = new ExchangeError (this.errorFeedback (message, errorMessage));
            }
            const confirmed = this.safeDict (client.subscriptions, 'confirmed', {});
            const waitingHashes = Object.keys (client.futures);
            for (let i = 0; i < waitingHashes.length; i++) {
                const waitingHash = waitingHashes[i];
                const isLogin = (waitingHash === 'authenticated');
                const waitingSubscribeHash = this.subscribeHashFromMessageHash (waitingHash);
                const skip = (isLogin && ('loggedIn' in client.subscriptions)) || (waitingSubscribeHash in confirmed);
                if (!skip) {
                    client.reject (exception, waitingHash);
                    this.forgetSubscription (client, waitingSubscribeHash);
                }
            }
            return;
        }
        if (messageHash in client.futures) {
            client.reject (exception, messageHash);
        }
        const scopedPrefix = messageHash + ':';
        const pendingHashes = Object.keys (client.futures);
        for (let i = 0; i < pendingHashes.length; i++) {
            const pendingHash = pendingHashes[i];
            if (pendingHash.startsWith (scopedPrefix)) {
                client.reject (exception, pendingHash);
            }
        }
        const subscribeHash = this.subscribeHashFromParams (requestParams, messageHash);
        this.forgetSubscription (client, subscribeHash);
        if ((subscribeHash === 'accounts:BALANCE') && ('fetchBalanceSnapshot' in client.subscriptions)) {
            delete client.subscriptions['fetchBalanceSnapshot'];
        }
    }

    /**
     * @ignore
     * @method
     * @name foxbit#subscribeHashFromParams
     * @description the key of the subscription on the client, shared by the account-wide and the symbol-scoped watches of a private type
     * @param {object} requestParams the params of an incoming message
     * @param {string} messageHash the message hash of the subscription
     * @returns {string} the subscribe hash of the subscription
     */
    subscribeHashFromParams (requestParams: Dict, messageHash: string): string {
        const channel = this.safeString (requestParams, 'channel');
        if (channel === 'accounts') {
            return 'accounts:' + this.safeStringUpper (requestParams, 'type', '');
        }
        return messageHash;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#subscribeHashFromMessageHash
     * @description the key of the subscription on the client that resolves a message hash
     * @param {string} messageHash the message hash of a watch
     * @returns {string} the subscribe hash of the subscription
     */
    subscribeHashFromMessageHash (messageHash: string): string {
        const parts = messageHash.split (':');
        const name = this.safeString (parts, 0);
        const types: Dict = {
            'balance': 'BALANCE',
            'orders': 'ORDER',
            'myTrades': 'TRADE',
        };
        const type = this.safeString (types, name);
        if (type !== undefined) {
            return 'accounts:' + type;
        }
        return messageHash;
    }

    /**
     * @ignore
     * @method
     * @name foxbit#messageHashFromParams
     * @description rebuilds the message hash of a subscription from the params the exchange echoes back
     * @param {object} requestParams the params of an incoming message
     * @returns {string|undefined} the message hash of the subscription
     */
    messageHashFromParams (requestParams: Dict): Str {
        const channel = this.safeString (requestParams, 'channel', '');
        if (channel === 'accounts') {
            const hashes: Dict = {
                'BALANCE': 'balance',
                'ORDER': 'orders',
                'TRADE': 'myTrades',
            };
            return this.safeString (hashes, this.safeStringUpper (requestParams, 'type'));
        }
        const parts = channel.split ('-');
        const name = this.safeString (parts, 0, '');
        const marketId = this.safeString (requestParams, 'market_symbol');
        if (marketId === undefined) {
            return undefined;
        }
        const symbol = this.safeSymbol (marketId);
        if (name === 'candle') {
            const options = this.safeDict (this.options, 'watchOHLCV', {});
            const timeframes = this.safeDict (options, 'timeframes', {});
            const timeframe = this.findTimeframe (this.safeString (parts, 1), timeframes);
            if (timeframe === undefined) {
                return undefined;
            }
            return 'ohlcv:' + symbol + ':' + timeframe;
        }
        return name + ':' + symbol;
    }

    override handleMessage (client: Client, message: Dict): void {
        const type = this.safeString (message, 'type');
        const event = this.safeString (message, 'event');
        const requestParams = this.safeDict (message, 'params', {});
        if (type === 'login') {
            this.handleAuthenticate (client, message);
            return;
        }
        if ((event === 'error') || (event === 'invalid-input')) {
            this.handleErrorMessage (client, message);
            return;
        }
        const channel = this.safeString (requestParams, 'channel', '');
        if (channel === 'ping') {
            this.handlePong (client, message);
            return;
        }
        if (event === 'success') {
            this.handleSubscriptionStatus (client, message);
            return;
        }
        if (channel === 'accounts') {
            const accountMethods: Dict = {
                'BALANCE': this.handleBalance,
                'ORDER': this.handleOrder,
                'TRADE': this.handleMyTrade,
            };
            const accountType = this.safeString (requestParams, 'type');
            if ((accountType !== undefined) && (accountType in accountMethods)) {
                const accountMethod = accountMethods[accountType];
                accountMethod.call (this, client, message);
            }
            return;
        }
        const parts = channel.split ('-');
        const name = this.safeString (parts, 0);
        const methods: Dict = {
            'ticker': this.handleTicker,
            'trades': this.handleTrades,
            'orderbook': this.handleOrderBook,
            'candle': this.handleOHLCV,
        };
        if ((name !== undefined) && (name in methods)) {
            const method = methods[name];
            method.call (this, client, message);
        }
    }
}
