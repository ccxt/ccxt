//  ---------------------------------------------------------------------------

import etoroRest from '../etoro.js';
import { ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, ExchangeError, NotSupported, PermissionDenied, RateLimitExceeded } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById } from '../base/ws/Cache.js';
import { Precise } from '../base/Precise.js';
import type { Dict, Int, Market, NullableDict, Order, Position, Str, Strings, Ticker, Tickers, Trade } from '../base/types.js';
import Client from '../base/ws/Client.js';

//  ---------------------------------------------------------------------------

export default class etoro extends etoroRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'unWatchBidsAsks': true,
                'unWatchMyTrades': true,
                'unWatchOrders': true,
                'unWatchPositions': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'watchBalance': false,
                'watchBidsAsks': true,
                'watchMyTrades': true,
                'watchOHLCV': false,
                'watchOrderBook': false,
                'watchOrders': true,
                'watchPositions': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchTrades': false,
            },
            'urls': {
                'api': {
                    'ws': 'wss://ws.etoro.com/ws',
                },
                'test': {
                    'ws': 'wss://ws.etoro.com/ws',
                },
            },
            'options': {
                'ordersLimit': 1000,
                'tradesLimit': 1000,
                'positionsLimit': 1000,
                'watchPositions': {
                    'fetchPositionsSnapshot': true, // fetch the open positions with rest before the first update
                    'awaitPositionsSnapshot': true, // whether to return the snapshot on the first call
                },
            },
            'streaming': {},
            'exceptions': {
                'ws': {
                    'exact': {
                        'InvalidKey': AuthenticationError,
                        'Unauthorized': AuthenticationError,
                        'ApiKeyRequired': AuthenticationError,
                        'UserKeyRequired': AuthenticationError,
                        'SessionNotAuthenticated': AuthenticationError,
                        'Forbidden': PermissionDenied,
                        'TooManyRequests': RateLimitExceeded,
                        'DataRequired': BadRequest,
                        'InvalidTopicName': BadRequest,
                        'SubscribeFailed': BadSymbol, // {"success":false,"operation":"Subscribe","errorMessage":"Snapshot not found","errorCode":"SubscribeFailed"}
                        'UnhandledException': ExchangeError,
                    },
                },
            },
        });
    }

    getWsUrl (): string {
        const urls = this.safeDict (this.urls, 'api', {});
        return this.safeString (urls, 'ws', 'wss://ws.etoro.com/ws');
    }

    getPrivateTopic (): string {
        if (this.isSandboxModeEnabled) {
            return 'private:demo';
        }
        return 'private:real';
    }

    /**
     * @method
     * @name etoro#authenticate
     * @description authenticates the websocket connection, every topic requires an authenticated session
     * @ignore
     * @see https://api-portal.etoro.com/core/websocket/authentication.md
     * @param {string} url the websocket url
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the session is authenticated
     */
    async authenticate (url: string, params: Dict = {}): Promise<boolean> {
        this.checkRequiredCredentials ();
        const messageHash = 'authenticated';
        const client = this.client (url);
        const future = client.reusableFuture (messageHash);
        const subscriptions: Dict = client.subscriptions;
        const authenticated = this.safeBool (subscriptions, messageHash);
        if (authenticated === undefined) {
            const request: Dict = {
                'id': this.uuid (),
                'operation': 'Authenticate',
                'data': {
                    'userKey': this.secret,
                    'apiKey': this.apiKey,
                },
            };
            this.watch (url, messageHash, this.extend (request, params), messageHash);
        }
        return await future;
    }

    /**
     * @method
     * @name etoro#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure](https://docs.ccxt.com/?id=ticker-structure)
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const symbolValue: string = this.symbol (symbol);
        const tickers: Tickers = await this.watchTickers ([ symbolValue ], params);
        return this.safeDict (tickers, symbolValue) as Ticker;
    }

    /**
     * @method
     * @name etoro#watchTickers
     * @description watches price tickers for multiple markets, the spot and the cfd market of an instrument share the same price feed
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string[]} symbols unified symbols of the markets to fetch the ticker for, required
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        await this.loadMarkets ();
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' watchTickers() requires a symbols argument');
        }
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        const update: Dict = await this.subscribeInstruments (marketSymbols, 'ticker', params);
        const resultSymbols = this.getUpdatedTickerSymbols (update, marketSymbols);
        return this.filterByArray (this.tickers, 'symbol', resultSymbols);
    }

    getUpdatedTickerSymbols (update: Dict, marketSymbols: string[]): string[] {
        // with newUpdates only the watched symbols updated by the frame are returned, otherwise all watched symbols
        if (!this.newUpdates) {
            return marketSymbols;
        }
        const updatedSymbols = this.safeDict (update, 'symbols', {});
        const result: string[] = [];
        for (let i = 0; i < marketSymbols.length; i++) {
            const symbol = marketSymbols[i];
            if (symbol in updatedSymbols) {
                result.push (symbol);
            }
        }
        return result;
    }

    /**
     * @method
     * @name etoro#watchBidsAsks
     * @description watches best bid & ask for symbols, the spot and the cfd market of an instrument share the same price feed
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string[]} symbols unified symbols of the markets to fetch the bids and asks for, required
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures](https://docs.ccxt.com/?id=ticker-structure)
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        await this.loadMarkets ();
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' watchBidsAsks() requires a symbols argument');
        }
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        const update: Dict = await this.subscribeInstruments (marketSymbols, 'bidask', params);
        const resultSymbols = this.getUpdatedTickerSymbols (update, marketSymbols);
        return this.filterByArray (this.bidsasks, 'symbol', resultSymbols);
    }

    /**
     * @method
     * @name etoro#subscribeInstruments
     * @description subscribes to the rates of the instruments, shared by watchTickers and watchBidsAsks
     * @ignore
     * @param {string[]} marketSymbols unified market symbols
     * @param {string} prefix 'ticker' or 'bidask'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} { symbols: a dict keyed by the symbols updated by the instrument message }
     */
    async subscribeInstruments (marketSymbols: string[], prefix: string, params: Dict = {}): Promise<Dict> {
        const url = this.getWsUrl ();
        await this.authenticate (url);
        const client = this.client (url);
        const subscriptions: Dict = client.subscriptions;
        const topics: string[] = [];
        const missingTopics: string[] = [];
        const messageHashes: string[] = [];
        const markers: string[] = [];
        for (let i = 0; i < marketSymbols.length; i++) {
            const market = this.market (marketSymbols[i]);
            const topic = 'instrument:' + this.safeString (market, 'id', '');
            if (!this.inArray (topic, topics)) {
                topics.push (topic);
                // the server rejects the whole request if one of the topics is already subscribed
                if (!(topic in subscriptions)) {
                    missingTopics.push (topic);
                }
            }
            const messageHash = prefix + ':' + this.safeString (market, 'symbol', '');
            messageHashes.push (messageHash);
            // marks the symbol as watched, an instrument topic is unsubscribed when none of its symbols is watched
            // watchMultiple stores the marker in the client subscriptions
            const marker = 'sub:' + messageHash;
            markers.push (marker);
        }
        const requestId = this.uuid ();
        const subscription: Dict = {
            'id': requestId,
            'topics': missingTopics,
            'messageHashes': messageHashes,
            'markers': markers,
        };
        const subscribeHashes = this.arrayConcat (topics, markers);
        const numMissingTopics = missingTopics.length;
        if (numMissingTopics === 0) {
            // every topic is subscribed already, only the markers are registered
            return await this.watchMultiple (url, messageHashes, undefined, subscribeHashes, subscription);
        }
        const request: Dict = {
            'id': requestId,
            'operation': 'Subscribe',
            'data': {
                'topics': missingTopics,
                'snapshot': true,
            },
        };
        return await this.watchMultiple (url, messageHashes, this.extend (request, params), subscribeHashes, subscription);
    }

    /**
     * @method
     * @name etoro#unWatchTicker
     * @description unWatches a price ticker
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string} symbol unified symbol of the market to stop watching
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<unknown> {
        return await this.unWatchTickers ([ symbol ], params);
    }

    /**
     * @method
     * @name etoro#unWatchTickers
     * @description unWatches price tickers for multiple markets
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string[]} symbols unified symbols of the markets to stop watching, required
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        await this.loadMarkets ();
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchTickers() requires a symbols argument');
        }
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        return await this.unsubscribeInstruments (marketSymbols, 'ticker', params);
    }

    /**
     * @method
     * @name etoro#unWatchBidsAsks
     * @description unWatches best bid & ask for symbols
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string[]} symbols unified symbols of the markets to stop watching, required
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        await this.loadMarkets ();
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchBidsAsks() requires a symbols argument');
        }
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        return await this.unsubscribeInstruments (marketSymbols, 'bidask', params);
    }

    /**
     * @method
     * @name etoro#unsubscribeInstruments
     * @description stops watching the rates of the instruments, an instrument topic is unsubscribed only when no ticker or bid/ask stream of its markets is watched anymore
     * @ignore
     * @param {string[]} marketSymbols unified market symbols
     * @param {string} prefix 'ticker' or 'bidask'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    async unsubscribeInstruments (marketSymbols: string[], prefix: string, params: Dict = {}): Promise<boolean> {
        const url = this.getWsUrl ();
        await this.authenticate (url);
        const client = this.client (url);
        const marketIds: string[] = [];
        for (let i = 0; i < marketSymbols.length; i++) {
            const symbol = marketSymbols[i];
            const messageHash = prefix + ':' + symbol;
            const marker = 'sub:' + messageHash;
            // cleanUnsubscription removes the marker from the client subscriptions
            this.cleanUnsubscription (client, undefined, marker);
            this.cleanUnsubscription (client, messageHash, undefined);
            const marketId = this.safeString (this.market (symbol), 'id', '');
            if (!this.inArray (marketId, marketIds)) {
                marketIds.push (marketId);
            }
        }
        const cacheTopic = (prefix === 'ticker') ? 'ticker' : 'bidsasks';
        this.cleanCache ({ 'topic': cacheTopic, 'symbols': marketSymbols });
        const topics: string[] = [];
        const subscriptions: Dict = client.subscriptions;
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            // the spot and the cfd market of an instrument share the topic
            const marketsById = this.safeList (this.markets_by_id, marketId, []);
            let stillWatched = false;
            for (let j = 0; j < marketsById.length; j++) {
                const sharedSymbol = this.safeString (marketsById[j], 'symbol', '');
                const sharedTickerKey = 'sub:ticker:' + sharedSymbol;
                const sharedBidAskKey = 'sub:bidask:' + sharedSymbol;
                if ((sharedTickerKey in subscriptions) || (sharedBidAskKey in subscriptions)) {
                    stillWatched = true;
                    break;
                }
            }
            if (!stillWatched) {
                topics.push ('instrument:' + marketId);
            }
        }
        return await this.unsubscribeTopics (url, topics, params);
    }

    /**
     * @method
     * @name etoro#unsubscribeTopics
     * @description sends an unsubscribe request for the topics
     * @ignore
     * @param {string} url the websocket url
     * @param {string[]} topics the topics to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the server confirms the unsubscription
     */
    async unsubscribeTopics (url: string, topics: string[], params: Dict = {}): Promise<boolean> {
        const numTopics = topics.length;
        if (numTopics === 0) {
            return true;
        }
        const messageHashes: string[] = [];
        for (let i = 0; i < numTopics; i++) {
            messageHashes.push ('unsubscribe:' + topics[i]);
        }
        const requestId = this.uuid ();
        const request: Dict = {
            'id': requestId,
            'operation': 'Unsubscribe',
            'data': {
                'topics': topics,
            },
        };
        const subscription: Dict = {
            'id': requestId,
            'topics': topics,
            'messageHashes': messageHashes,
            'unsubscribe': true,
        };
        await this.watchMultiple (url, messageHashes, this.extend (request, params), messageHashes, subscription);
        return true;
    }

    handleTicker (client: Client, item: Dict, content: Dict): Dict {
        //
        // snapshot, the first message after subscribing
        //
        //     {
        //         "topic": "instrument:100000",
        //         "content": "{\"InstrumentID\":\"100000\",\"Ask\":\"60499.96\",\"Bid\":\"60499.95\",\"LastExecution\":\"60499.95\",\"Date\":\"2026-11-26T16:50:14.8003652Z\",\"PriceRateID\":\"166301248746\",\"IsMarketOpen\":\"true\",\"AllowBuy\":\"true\",\"AllowSell\":\"true\",\"IsExchangeOpen\":\"false\",...}",
        //         "id": "d77117c1-4e3e-4cd8-abf6-1b308117c258",
        //         "type": "Snapshot"
        //     }
        //
        // update, only the changed fields are sent
        //
        //     {
        //         "topic": "instrument:100000",
        //         "content": "{\"Ask\":\"60436.49\",\"Bid\":\"60436.48\",\"LastExecution\":\"60436.48\",\"Date\":\"2026-11-26T16:55:58.871447Z\",\"PriceRateID\":\"166301566340\",...}",
        //         "id": "f1992278-2c4a-4b8f-92d6-8b99f5e1cb00",
        //         "type": "Trading.Instrument.Rate"
        //     }
        //
        const topic = this.safeString (item, 'topic', '');
        const parts = topic.split (':');
        const marketId = this.safeString (parts, 1);
        const markets = this.safeList (this.markets_by_id, marketId, []);
        const subscriptions: Dict = client.subscriptions;
        // the spot and the cfd market of an instrument are updated by one message, the symbols are returned to
        // handleMessage, that resolves the watchers once per frame
        const tickerSymbols: string[] = [];
        const bidAskSymbols: string[] = [];
        for (let i = 0; i < markets.length; i++) {
            const market = this.safeDict (markets, i, {});
            const symbol: string = this.safeString (market, 'symbol', '');
            // merge the partial update into the previous state of the instrument
            // the info of the cached ticker, then of the cached bid/ask (a missing cache entry reads as an empty ticker in go)
            const previousTicker = this.safeDict (this.tickers, symbol, {});
            let previousInfo = this.safeDict (previousTicker, 'info');
            if (previousInfo === undefined) {
                const previousBidAsk = this.safeDict (this.bidsasks, symbol, {});
                previousInfo = this.safeDict (previousBidAsk, 'info', {});
            }
            const merged = this.extend (previousInfo, content);
            const ticker = this.parseWsTicker (merged, market as Market);
            const tickerKey = 'sub:ticker:' + symbol;
            const bidAskKey = 'sub:bidask:' + symbol;
            const tickerWatched = (tickerKey in subscriptions);
            const bidAskWatched = (bidAskKey in subscriptions);
            // the caches are written in place: a local alias is a copy in php (array) and go (SyncMap.ToMap), the write would be lost
            if (tickerWatched || !bidAskWatched) {
                this.tickers[symbol] = ticker;
                tickerSymbols.push (symbol);
            }
            if (bidAskWatched) {
                this.bidsasks[symbol] = ticker;
                bidAskSymbols.push (symbol);
            }
        }
        return {
            'ticker': tickerSymbols,
            'bidask': bidAskSymbols,
        };
    }

    resolveTickers (client: Client, prefix: string, symbols: string[]): void {
        // every watcher of the frame gets all of its updated symbols, so the result does not depend on which of the
        // raced futures settles first (threaded runtimes resolve them concurrently), they read the tickers from the caches
        // the updated symbols are the keys of a dict, a dict keeps its type through the typed ports (a string list does not in go)
        const updated: Dict = {};
        const numSymbols = symbols.length;
        for (let i = 0; i < numSymbols; i++) {
            updated[symbols[i]] = true;
        }
        const update: Dict = { 'symbols': updated };
        for (let i = 0; i < numSymbols; i++) {
            const symbol: string = symbols[i];
            client.resolve (update, prefix + ':' + symbol);
        }
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'InstrumentID');
        const marketResolved = this.safeEtoroMarket (marketId, undefined, market);
        const timestamp = this.parse8601 (this.safeString (ticker, 'Date'));
        const last = this.safeString (ticker, 'LastExecution');
        return this.safeTicker ({
            'symbol': this.safeString (marketResolved, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': this.safeString (ticker, 'Bid'),
            'bidVolume': undefined,
            'ask': this.safeString (ticker, 'Ask'),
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
            'markPrice': undefined,
            'indexPrice': undefined,
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name etoro#watchOrders
     * @description watches information on multiple orders made by the user, the demo account is used in sandbox mode
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/?id=order-structure)
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        let messageHash = 'orders';
        let marketSymbol: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            const resolvedSymbol = this.safeString (market, 'symbol', '');
            marketSymbol = resolvedSymbol;
            messageHash = messageHash + ':' + resolvedSymbol;
        }
        const orders: ArrayCache = await this.watchPrivate ([ messageHash ], 'orders', params);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (marketSymbol, limit);
        }
        return this.filterBySymbolSinceLimit (orders, marketSymbol, since, limitResolved, true);
    }

    /**
     * @method
     * @name etoro#unWatchOrders
     * @description unWatches information on multiple orders made by the user
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string} [symbol] not supported, all markets are unwatched at once
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    override async unWatchOrders (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (symbol !== undefined) {
            throw new NotSupported (this.id + ' unWatchOrders() does not support a symbol argument, unWatch from all markets only');
        }
        return await this.unWatchPrivate ('orders', params);
    }

    /**
     * @method
     * @name etoro#watchMyTrades
     * @description watches the fills of the orders made by the user, every opening or closing execution of a position is a trade, the demo account is used in sandbox mode
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string} [symbol] unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/?id=trade-structure)
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        let messageHash = 'myTrades';
        let marketSymbol: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            const resolvedSymbol = this.safeString (market, 'symbol', '');
            marketSymbol = resolvedSymbol;
            messageHash = messageHash + ':' + resolvedSymbol;
        }
        const trades: ArrayCache = await this.watchPrivate ([ messageHash ], 'myTrades', params);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (marketSymbol, limit);
        }
        return this.filterBySymbolSinceLimit (trades, marketSymbol, since, limitResolved, true);
    }

    /**
     * @method
     * @name etoro#unWatchMyTrades
     * @description unWatches the fills of the orders made by the user
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string} [symbol] not supported, all markets are unwatched at once
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    override async unWatchMyTrades (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (symbol !== undefined) {
            throw new NotSupported (this.id + ' unWatchMyTrades() does not support a symbol argument, unWatch from all markets only');
        }
        return await this.unWatchPrivate ('myTrades', params);
    }

    /**
     * @method
     * @name etoro#watchPositions
     * @description watches the open positions, the positions are fetched with rest first and updated by the executions of the orders, the demo account is used in sandbox mode
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string[]} [symbols] list of unified market symbols
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structures](https://docs.ccxt.com/?id=position-structure)
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        await this.loadMarkets ();
        const marketSymbols = this.marketSymbols (symbols);
        const url = this.getWsUrl ();
        await this.authenticate (url);
        const client = this.client (url);
        this.setPositionsCache (client);
        const watchPositionsOptions = this.safeDict (this.options, 'watchPositions', {});
        const fetchPositionsSnapshot = this.safeBool (watchPositionsOptions, 'fetchPositionsSnapshot', true);
        const awaitPositionsSnapshot = this.safeBool (watchPositionsOptions, 'awaitPositionsSnapshot', true);
        if (fetchPositionsSnapshot && awaitPositionsSnapshot && (this.positions === undefined)) {
            await client.future ('fetchPositionsSnapshot');
            // the snapshot future resolves with this.positions
            return this.filterBySymbolsSinceLimit (this.positions, marketSymbols, since, limit, true);
        }
        const messageHashes: string[] = [];
        if (marketSymbols === undefined) {
            messageHashes.push ('positions');
        } else {
            for (let i = 0; i < marketSymbols.length; i++) {
                messageHashes.push ('positions:' + marketSymbols[i]);
            }
        }
        const positions: ArrayCache = await this.watchPrivate (messageHashes, 'positions', params);
        if (this.newUpdates) {
            const newCount: Int = positions.getLimit (undefined, limit);
            return this.filterBySymbolsSinceLimit (positions, marketSymbols, since, newCount, true);
        }
        return this.filterBySymbolsSinceLimit (positions, marketSymbols, since, limit, true);
    }

    setPositionsCache (client: Client): void {
        if (this.positions !== undefined) {
            return;
        }
        const watchPositionsOptions = this.safeDict (this.options, 'watchPositions', {});
        const fetchPositionsSnapshot = this.safeBool (watchPositionsOptions, 'fetchPositionsSnapshot', true);
        if (fetchPositionsSnapshot) {
            const messageHash = 'fetchPositionsSnapshot';
            // the pending snapshot future marks a load in flight
            const pending: string[] = this.findMessageHashes (client, messageHash);
            const numPending = pending.length;
            if (numPending === 0) {
                client.future (messageHash);
                this.spawn (this.loadPositionsSnapshot, client, messageHash);
            }
        } else {
            const limit = this.safeInteger (this.options, 'positionsLimit', 1000);
            this.positions = new ArrayCacheBySymbolById (limit);
        }
    }

    async loadPositionsSnapshot (client: Client, messageHash: string): Promise<boolean> {
        const positions: Position[] = await this.fetchPositions ();
        const limit = this.safeInteger (this.options, 'positionsLimit', 1000);
        this.positions = new ArrayCacheBySymbolById (limit);
        const cache = this.positions;
        for (let i = 0; i < positions.length; i++) {
            cache.append (positions[i]);
        }
        // don't remove the future from the .futures cache, it is resolved in place (unwatchPositions removes it)
        const pending: string[] = this.findMessageHashes (client, messageHash);
        const numPending = pending.length;
        if (numPending > 0) {
            const future = client.reusableFuture (messageHash);
            future.resolve (cache);
            client.resolve (cache, 'positions');
        }
        return true;
    }

    /**
     * @method
     * @name etoro#unWatchPositions
     * @description unWatches the positions
     * @see https://api-portal.etoro.com/core/websocket/topics.md
     * @param {string[]} [symbols] not supported, all markets are unwatched at once
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    override async unWatchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        if (symbols !== undefined) {
            throw new NotSupported (this.id + ' unWatchPositions() does not support a symbols argument, unWatch from all markets only');
        }
        return await this.unWatchPrivate ('positions', params);
    }

    /**
     * @method
     * @name etoro#watchPrivate
     * @description subscribes to the private topic of the account, shared by watchOrders, watchMyTrades and watchPositions
     * @ignore
     * @param {string[]} messageHashes the message hashes to wait for
     * @param {string} kind 'orders', 'myTrades' or 'positions'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the updated cache
     */
    async watchPrivate (messageHashes: string[], kind: string, params: Dict = {}): Promise<ArrayCache> {
        const url = this.getWsUrl ();
        await this.authenticate (url);
        const client = this.client (url);
        // marks the stream as watched, the private topic is unsubscribed when none of the streams is watched
        // watchMultiple stores the marker in the client subscriptions
        const marker = 'sub:private:' + kind;
        const topic = this.getPrivateTopic ();
        const subscriptions: Dict = client.subscriptions;
        const topicSubscribed = (topic in subscriptions);
        const requestId = this.uuid ();
        const request: Dict = {
            'id': requestId,
            'operation': 'Subscribe',
            'data': {
                'topics': [ topic ],
                'snapshot': false,
            },
        };
        const subscription: Dict = {
            'id': requestId,
            'topics': [ topic ],
            'messageHashes': messageHashes,
            'markers': [ marker ],
        };
        const subscribeHashes = [ topic, marker ];
        if (topicSubscribed) {
            // the topic is subscribed already, only the marker is registered
            return await this.watchMultiple (url, messageHashes, undefined, subscribeHashes, subscription);
        }
        return await this.watchMultiple (url, messageHashes, this.extend (request, params), subscribeHashes, subscription);
    }

    /**
     * @method
     * @name etoro#unWatchPrivate
     * @description stops watching a stream of the private topic, the topic is unsubscribed when none of the private streams is watched anymore
     * @ignore
     * @param {string} kind 'orders', 'myTrades' or 'positions'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the subscription is removed
     */
    async unWatchPrivate (kind: string, params: Dict = {}): Promise<boolean> {
        await this.loadMarkets ();
        const url = this.getWsUrl ();
        await this.authenticate (url);
        const client = this.client (url);
        const marker = 'sub:private:' + kind;
        // cleanUnsubscription removes the marker from the client subscriptions
        this.cleanUnsubscription (client, undefined, marker);
        this.cleanUnsubscription (client, kind, undefined, true);
        this.cleanCache ({ 'topic': kind });
        const kinds = [ 'orders', 'myTrades', 'positions' ];
        const subscriptions: Dict = client.subscriptions;
        for (let i = 0; i < kinds.length; i++) {
            const subscriptionKey = 'sub:private:' + kinds[i];
            if (subscriptionKey in subscriptions) {
                return true;
            }
        }
        return await this.unsubscribeTopics (url, [ this.getPrivateTopic () ], params);
    }

    handleOrder (client: Client, item: Dict, content: Dict): void {
        //
        //     {
        //         "topic": "private:demo",
        //         "content": "{\"orderId\":396863001,\"accountId\":34374239,\"action\":\"open\",\"transaction\":\"buy\",\"orderType\":\"mkt\",\"eToroOrderType\":\"17\",\"requestType\":\"amount\",\"orderUpdateType\":\"created\",\"updateTime\":\"2026-11-26T16:51:00.3019409\",\"orderState\":\"waitingForMarket\",\"asset\":{\"instrumentId\":1001,\"symbol\":\"\",\"side\":\"long\",\"settlementType\":\"real\",\"leverage\":1,\"currency\":\"USD\"},...}",
        //         "id": "94baef8d-29c2-4148-a0c5-edc0a58854fb",
        //         "type": "OrderEvent"
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const orders = this.orders;
        // the settlement type is "na" in some updates (e.g. cancelation), keep the market of the earlier updates then
        const orderId = this.safeString (content, 'orderId');
        let market: Market = undefined;
        const cachedOrders: Dict[] = this.toArray (orders);
        for (let i = 0; i < cachedOrders.length; i++) {
            const cached = cachedOrders[i];
            const cachedSymbol = this.safeString (cached, 'symbol');
            if ((this.safeString (cached, 'id') === orderId) && (cachedSymbol !== undefined)) {
                market = this.safeDict (this.markets, cachedSymbol) as Market;
                if (market !== undefined) {
                    break;
                }
            }
        }
        const order = this.parseWsOrder (content, market);
        const symbol = this.safeString (order, 'symbol');
        if (symbol === undefined) {
            // a rejected order can come without an instrument ({"instrumentId":0,"settlementType":"na"}), the cache is keyed by symbol,
            // so it is skipped, the update of the same order that carries the instrument follows it
            return;
        }
        orders.append (order);
        client.resolve (orders, 'orders:' + symbol);
        client.resolve (orders, 'orders');
        const executions = this.safeList (content, 'positionsExecutions', []);
        const numExecutions = executions.length;
        if (numExecutions > 0) {
            this.handleMyTrades (client, content, order);
            this.handlePositions (client, content);
        }
    }

    handleMyTrades (client: Client, content: Dict, order: Order): void {
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const trades = this.myTrades;
        const executions = this.safeList (content, 'positionsExecutions', []);
        const tradeSymbols: string[] = [];
        for (let i = 0; i < executions.length; i++) {
            const rawExecution = this.safeDict (executions, i, {});
            const execution: Dict = this.extend (rawExecution, {
                'orderId': this.safeString (order, 'id'),
                'orderType': this.safeString (order, 'type'),
                'orderSide': this.safeString (order, 'side'),
            });
            const trade = this.extend (this.parseWsTrade (execution), {
                'info': rawExecution,
            }) as Trade;
            const tradeSymbol = this.safeString (trade, 'symbol');
            if ((tradeSymbol === undefined) || (this.safeString (trade, 'amount') === undefined)) {
                continue;
            }
            trades.append (trade);
            if (!this.inArray (tradeSymbol, tradeSymbols)) {
                tradeSymbols.push (tradeSymbol);
            }
        }
        const numSymbols = tradeSymbols.length;
        if (numSymbols === 0) {
            return;
        }
        for (let i = 0; i < numSymbols; i++) {
            client.resolve (trades, 'myTrades:' + tradeSymbols[i]);
        }
        client.resolve (trades, 'myTrades');
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // a position execution of an order event, extended with the orderId, the orderType and the orderSide of the order
        //
        //     {
        //         "positionId": 3650747611,
        //         "positionUpdateType": "open",
        //         "updateTime": "2026-11-26T14:21:24.857",
        //         "positionState": "open",
        //         "asset": { "instrumentId": 1202, "symbol": "", "side": "long", "settlementType": "real", "leverage": 1, "currency": "EUR" },
        //         "marginCurrency": "USD",
        //         "initialMargin": 14.98,
        //         "margin": 14.98,
        //         "openingData": { "orderId": 396858465, "executionTime": "2026-11-26T14:21:24.8669768", "units": 0.070703, "contracts": 0.070703, "avgPrice": 192.9, "fees": 1, "openTime": "2026-11-26T14:21:24.8669768" },
        //         "closingData": null,
        //         "remainingUnits": 0.070703,
        //         "remainingContracts": 0.070703
        //     }
        //
        const asset = this.safeDict (trade, 'asset', {});
        const marketId = this.safeString2 (asset, 'instrumentId', 'instrumentID');
        const marketResolved = this.safeEtoroMarket (marketId, this.safeString (asset, 'settlementType'), market);
        const openingData = this.safeDict (trade, 'openingData');
        const closingData = this.safeDict (trade, 'closingData');
        const isOpen = (openingData !== undefined);
        let data = this.safeDict (trade, 'openingData');
        if (data === undefined) {
            data = this.safeDict (trade, 'closingData', {});
        }
        const timestamp = this.parse8601 (this.safeString (data, 'executionTime'));
        let amount = this.safeString (data, 'units');
        if (this.safeBool (marketResolved, 'future', false)) {
            amount = this.safeString (data, 'contracts', amount);
        }
        let side = this.safeString (trade, 'orderSide');
        if (side === undefined) {
            const direction = this.safeString (asset, 'side');
            if (isOpen) {
                side = (direction === 'short') ? 'sell' : 'buy';
            } else if (closingData !== undefined) {
                side = (direction === 'short') ? 'buy' : 'sell';
            }
        }
        const feeCost = this.safeString (data, 'fees');
        let fee: NullableDict = undefined;
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
                'currency': this.safeString (trade, 'marginCurrency', 'USD'),
            };
        }
        const positionId = this.safeString (trade, 'positionId', '');
        const tradeSide = (isOpen) ? 'open' : 'close';
        return this.safeTrade ({
            'info': trade,
            'id': positionId + '-' + tradeSide,
            'order': this.safeString2 (data, 'orderId', 'orderID', this.safeString (trade, 'orderId')),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeString (marketResolved, 'symbol'),
            'type': this.safeString (trade, 'orderType', 'market'),
            'side': side,
            'takerOrMaker': 'taker',
            'price': this.safeString (data, 'avgPrice'),
            'amount': amount,
            'cost': undefined,
            'fee': fee,
        }, this.safeMarket (undefined, marketResolved));
    }

    handlePositions (client: Client, content: Dict): void {
        if (this.positions === undefined) {
            // the positions are not watched or the snapshot is still loading
            return;
        }
        const cache = this.positions;
        const executions = this.safeList (content, 'positionsExecutions', []);
        const newPositions: Position[] = [];
        for (let i = 0; i < executions.length; i++) {
            const execution = this.safeDict (executions, i, {});
            const positionId = this.safeString (execution, 'positionId', '');
            const previous = this.findCachedPosition (positionId);
            const position = this.parseWsPosition (execution, undefined, previous);
            const positionSymbol = this.safeString (position, 'symbol');
            if (positionSymbol === undefined) {
                continue;
            }
            cache.append (position);
            newPositions.push (position);
        }
        const numNewPositions = newPositions.length;
        if (numNewPositions === 0) {
            return;
        }
        // symbols of cfd markets contain a colon, so the symbols are collected from the positions instead of the message hashes
        const symbols: string[] = [];
        for (let i = 0; i < numNewPositions; i++) {
            const symbol = this.safeString (newPositions[i], 'symbol', '');
            if (!this.inArray (symbol, symbols)) {
                symbols.push (symbol);
            }
        }
        // the cache is resolved like the orders and the trades, watchPositions returns the updated positions through getLimit
        for (let i = 0; i < symbols.length; i++) {
            client.resolve (cache, 'positions:' + symbols[i]);
        }
        client.resolve (cache, 'positions');
    }

    findCachedPosition (positionId: string): NullableDict {
        // the cached position with the same id, its fields are kept by the partial position updates
        const positions = this.positions;
        const cached: Dict[] = this.toArray (positions);
        for (let i = 0; i < cached.length; i++) {
            const candidate = this.safeDict (cached, i, {});
            if (this.safeString (candidate, 'id') === positionId) {
                return candidate;
            }
        }
        return undefined;
    }

    parseWsPosition (position: Dict, market: Market = undefined, previous: NullableDict = undefined): Position {
        //
        // a position execution of an order event, see parseWsTrade
        //
        // the executions carry only the opening or the closing data, the rest is taken from the previous state of the position
        //
        const asset = this.safeDict (position, 'asset', {});
        const marketId = this.safeString2 (asset, 'instrumentId', 'instrumentID');
        const marketResolved = this.safeEtoroMarket (marketId, this.safeString (asset, 'settlementType'), market);
        // read through safeMarket like parseWsTrade, the go printer keeps marketResolved as the plain value safeEtoroMarket returns
        const resolvedMarket = this.safeMarket (undefined, marketResolved);
        const isFuture = this.safeBool (resolvedMarket, 'future', false);
        const marketSymbol = this.safeString (resolvedMarket, 'symbol');
        const contractSize = this.safeNumber (resolvedMarket, 'contractSize', this.parseNumber ('1'));
        const openingData = this.safeDict (position, 'openingData');
        const closingData = this.safeDict (position, 'closingData');
        let contracts = this.safeString (position, 'remainingUnits');
        if (isFuture) {
            contracts = this.safeString (position, 'remainingContracts', contracts);
        }
        let entryPrice = this.safeString (previous, 'entryPrice');
        let timestamp = this.safeInteger (previous, 'timestamp');
        if (openingData !== undefined) {
            entryPrice = this.safeString (openingData, 'avgPrice', entryPrice);
            timestamp = this.parse8601 (this.safeString2 (openingData, 'openTime', 'executionTime'));
        }
        let realizedPnl: Str = undefined;
        const markPrice = this.safeString (previous, 'markPrice');
        if (closingData !== undefined) {
            realizedPnl = this.safeString (closingData, 'acctCcyReturn');
        }
        const leverage = this.safeString (asset, 'leverage', this.safeString (previous, 'leverage'));
        let initialMarginPercentage: Str = undefined;
        if ((leverage !== undefined) && !Precise.stringEq (leverage, '0')) {
            initialMarginPercentage = Precise.stringDiv ('1', leverage);
        }
        const margin = this.safeString (position, 'margin', this.safeString (previous, 'initialMargin'));
        let notional: Str = undefined;
        const notionalPrice = (markPrice !== undefined) ? markPrice : entryPrice;
        if ((contracts !== undefined) && (notionalPrice !== undefined)) {
            notional = Precise.stringMul (contracts, notionalPrice);
        }
        let side = this.safeString (asset, 'side');
        if ((side !== 'long') && (side !== 'short')) {
            side = this.safeString (previous, 'side');
        }
        const lastUpdateTimestamp = this.parse8601 (this.safeString (position, 'updateTime'));
        if (timestamp === undefined) {
            timestamp = lastUpdateTimestamp;
        }
        return this.safePosition ({
            'info': position,
            'id': this.safeString (position, 'positionId'),
            'symbol': marketSymbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': lastUpdateTimestamp,
            'initialMargin': this.parseNumber (margin),
            'initialMarginPercentage': this.parseNumber (initialMarginPercentage),
            'maintenanceMargin': undefined,
            'maintenanceMarginPercentage': undefined,
            'entryPrice': this.parseNumber (entryPrice),
            'notional': this.parseNumber (notional),
            'leverage': this.parseNumber (leverage),
            'unrealizedPnl': undefined,
            'realizedPnl': this.parseNumber (realizedPnl),
            'contracts': this.parseNumber (contracts),
            'contractSize': contractSize,
            'marginRatio': undefined,
            'liquidationPrice': undefined,
            'markPrice': this.parseNumber (markPrice),
            'lastPrice': undefined,
            'collateral': this.parseNumber (margin),
            'marginMode': 'isolated',
            'side': side,
            'percentage': undefined,
            'hedged': true,
            'stopLossPrice': this.safeNumber (previous, 'stopLossPrice'),
            'takeProfitPrice': this.safeNumber (previous, 'takeProfitPrice'),
        });
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        //
        //     {
        //         "orderId": 396863001,
        //         "relatedOrderIds": null,
        //         "accountId": 34374239,
        //         "action": "open",
        //         "transaction": "buy",
        //         "orderType": "mkt",
        //         "eToroOrderType": "17",
        //         "openActionType": "0",
        //         "closeActionType": null,
        //         "requestType": "amount",
        //         "orderUpdateType": "canceled",
        //         "updateTime": "2026-11-26T16:51:00.3",
        //         "orderState": "canceled",
        //         "asset": { "instrumentId": 1001, "symbol": "", "side": "long", "settlementType": "na", "leverage": 1, "currency": "USD" },
        //         "accountCurrency": "USD",
        //         "requestedTriggerRate": null,
        //         "requestedUnits": 0.039381,
        //         "requestedContracts": 0,
        //         "requestedAmount": 14.0000,
        //         "requestTime": "2026-11-26T16:51:00.203",
        //         "openStopLossRate": null,
        //         "openTakeProfitRate": null,
        //         "requestedStopLossType": "fixed",
        //         "positionsExecutions": [],
        //         "cancelledUnits": null,
        //         "remainingUnits": null,
        //         "totalFees": null,
        //         "errorMessage": null,
        //         "errorCode": null
        //     }
        //
        const asset = this.safeDict (order, 'asset', {});
        const settlementType = this.safeStringLower (asset, 'settlementType');
        const knownSettlementTypes = [ 'real', 'cfd', 'realfutures' ];
        let normalizedAsset = asset;
        if ((market !== undefined) && !this.inArray (settlementType, knownSettlementTypes)) {
            const resolvedMarket = this.safeMarket (undefined, market);
            normalizedAsset = this.extend (asset, {
                'settlementType': this.getSettlementType (resolvedMarket),
            });
        }
        // map the websocket fields onto the rest order shape
        const normalized = this.extend (order, {
            'type': this.safeString (order, 'orderType'),
            'status': {
                'id': this.safeString (order, 'orderState'),
                'errorCode': this.safeString (order, 'errorCode'),
                'errorMessage': this.safeString (order, 'errorMessage'),
            },
            'lastUpdate': this.safeString (order, 'updateTime'),
            'positionExecutions': this.safeList (order, 'positionsExecutions', []),
            'asset': normalizedAsset,
        });
        const result = this.parseOrder (normalized, market);
        return this.extend (result, {
            'info': order,
        }) as Order;
    }

    subscriptionStrings (client: Client, requestId: Str, listKey: string): string[] {
        // the strings listed under listKey (topics, markers or messageHashes) of the subscription created with the request id,
        // the subscription itself is stored under its message hash, so it is found by the id it carries
        const result: string[] = [];
        if (requestId === undefined) {
            return result;
        }
        const subscriptions: Dict = client.subscriptions;
        const keys = Object.keys (subscriptions);
        for (let i = 0; i < keys.length; i++) {
            const subscription = this.safeDict (subscriptions, keys[i], {});
            if (this.safeString (subscription, 'id') === requestId) {
                const values = this.safeList (subscription, listKey, []);
                for (let j = 0; j < values.length; j++) {
                    result.push (this.safeString (values, j, ''));
                }
                return result;
            }
        }
        return result;
    }

    rejectWsError (client: Client, message: Dict, messageHashes: string[]): void {
        const errorCode = this.safeString (message, 'errorCode');
        const feedback = this.id + ' ' + this.json (message);
        try {
            // the go printer maps this exact read to the typed ExceptionsWsExact table, a safeDict copy is untyped there
            this.throwExactlyMatchedException (this.exceptions['ws']['exact'], errorCode, feedback);
            throw new ExchangeError (feedback);
        } catch (e) {
            const hashes = this.toArray (messageHashes);
            for (let i = 0; i < hashes.length; i++) {
                client.reject (e, this.safeString (hashes, i, ''));
            }
        }
    }

    removeSubscriptionKeys (client: Client, keys: string[]): void {
        // cleanUnsubscription deletes the key from the client subscriptions and resolves a pending future of the same name with true
        const keysArray = this.toArray (keys);
        for (let i = 0; i < keysArray.length; i++) {
            this.cleanUnsubscription (client, undefined, this.safeString (keysArray, i, ''));
        }
    }

    handleOperationResponse (client: Client, message: Dict): void {
        //
        //     {"id":"fe42443f-a218-4745-b7a2-acbde3cf6d61","success":true,"operation":"Authenticate"}
        //     {"success":false,"operation":"Authenticate","errorMessage":"Session is already authenticated","errorCode":"SessionAlreadyAuthenticated"}
        //     {"id":"1f6be205-9d0e-46cc-9303-86d0cc7cc926","success":false,"operation":"Subscribe","errorMessage":"Already subscribed to topic instrument:100000","errorCode":"TopicAlreadySubscribed"}
        //     {"id":"e0111049-1d79-449c-a65c-08bb26a0ad3e","success":false,"operation":"Unsubscribe","errorMessage":"Topic instrument:100000 is not subscribed","errorCode":"TopicNotSubscribed"}
        //
        const operation = this.safeString (message, 'operation');
        const success = this.safeBool (message, 'success', false);
        const errorCode = this.safeString (message, 'errorCode');
        if (operation === 'Authenticate') {
            const messageHash = 'authenticated';
            if (success || (errorCode === 'SessionAlreadyAuthenticated')) {
                // the resolved future is kept, so that later calls to authenticate () return immediately
                const pending: string[] = this.findMessageHashes (client, messageHash);
                const numPending = pending.length;
                if (numPending > 0) {
                    const future = client.reusableFuture (messageHash);
                    future.resolve (true);
                }
            } else {
                const authHashes: string[] = [];
                authHashes.push (messageHash);
                this.rejectWsError (client, message, authHashes);
                this.removeSubscriptionKeys (client, authHashes);
            }
            return;
        }
        const requestId = this.safeString (message, 'id');
        const messageHashes: string[] = this.subscriptionStrings (client, requestId, 'messageHashes');
        const numMessageHashes = messageHashes.length;
        if (numMessageHashes === 0) {
            // not a reply to a pending subscription
            return;
        }
        if (operation === 'Subscribe') {
            if (success || (errorCode === 'TopicAlreadySubscribed')) {
                return;
            }
            const topics: string[] = this.subscriptionStrings (client, requestId, 'topics');
            const markers: string[] = this.subscriptionStrings (client, requestId, 'markers');
            this.removeSubscriptionKeys (client, topics);
            this.removeSubscriptionKeys (client, markers);
            this.rejectWsError (client, message, messageHashes);
        } else if (operation === 'Unsubscribe') {
            const topics: string[] = this.subscriptionStrings (client, requestId, 'topics');
            if (success || (errorCode === 'TopicNotSubscribed')) {
                this.removeSubscriptionKeys (client, topics);
                this.removeSubscriptionKeys (client, messageHashes);
                return;
            }
            // reject first, removing the keys resolves the pending futures of the same name
            this.rejectWsError (client, message, messageHashes);
            this.removeSubscriptionKeys (client, messageHashes);
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // the server sends a binary frame with a single null byte as a heartbeat
        //
        if (!this.isDictionary (message)) {
            return;
        }
        if (this.safeString (message, 'operation') !== undefined) {
            this.handleOperationResponse (client, message);
            return;
        }
        //
        //     {
        //         "messages": [
        //             { "topic": "instrument:100000", "content": "{...}", "id": "...", "type": "Trading.Instrument.Rate" }
        //         ]
        //     }
        //
        const messages = this.safeList (message, 'messages', []);
        const tickerSymbols: string[] = [];
        const bidAskSymbols: string[] = [];
        for (let i = 0; i < messages.length; i++) {
            const item = this.safeDict (messages, i, {});
            const topic = this.safeString (item, 'topic', '');
            const messageType = this.safeString (item, 'type');
            const content = this.parseJson (this.safeString (item, 'content'));
            if (!this.isDictionary (content)) {
                continue;
            }
            if (topic.startsWith ('instrument:')) {
                const updated = this.handleTicker (client, item, content);
                const updatedTickers = this.safeList (updated, 'ticker', []);
                for (let j = 0; j < updatedTickers.length; j++) {
                    tickerSymbols.push (this.safeString (updatedTickers, j, ''));
                }
                const updatedBidsAsks = this.safeList (updated, 'bidask', []);
                for (let j = 0; j < updatedBidsAsks.length; j++) {
                    bidAskSymbols.push (this.safeString (updatedBidsAsks, j, ''));
                }
            } else if (topic.startsWith ('private') && (messageType === 'OrderEvent')) {
                // legacy order updates (Trading.OrderForOpen.Update, ...) duplicate the OrderEvent messages and are skipped
                this.handleOrder (client, item, content);
            }
        }
        this.resolveTickers (client, 'ticker', tickerSymbols);
        this.resolveTickers (client, 'bidask', bidAskSymbols);
    }
}
