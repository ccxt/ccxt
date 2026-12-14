
//  ---------------------------------------------------------------------------

import interactivebrokersRest from '../interactivebrokers.js';
import { AuthenticationError, ExchangeError } from '../base/errors.js';
import { ArrayCacheBySymbolById, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Balances, Dict, Int, Num, OHLCV, Order, OrderBook, Str, Strings, Ticker, Tickers, Trade, List } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

//  ---------------------------------------------------------------------------

/**
 * @class interactivebrokers
 * @augments interactivebrokersRest
 */
export default class interactivebrokers extends interactivebrokersRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'watchBidsAsks': true,
                'watchMyTrades': true,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchPositions': false,
                'watchTickers': true,
                'watchTrades': false,
                'unWatchBalance': true,
                'unWatchBidsAsks': true,
                'unWatchMyTrades': true,
                'unWatchOHLCV': true,
                'unWatchOrderBook': true,
                'unWatchOrders': true,
                'unWatchTickers': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://api.ibkr.com/v1/api/ws',
                },
            },
            'options': {
                'ws': {
                    'options': {
                        // the session cookie from POST /tickle is set here when the connection is created
                        'headers': {},
                    },
                },
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'OHLCVLimit': 1000,
                'awaitAuthenticated': true, // wait for {"topic":"sts","args":{"authenticated":true}} before subscribing
                'tickleInterval': 240000, // POST /tickle and refresh the market data streams every 4 minutes (they expire after 15 minutes)
                'watchTickers': {
                    // 31 last, 55 symbol, 70 high, 71 low, 82 change, 83 change %, 84 bid, 85 ask size, 86 ask, 88 bid size,
                    // 7059 last size, 7295 open, 7635 mark, 7741 prior close, 7762 volume
                    'fields': [ '31', '55', '70', '71', '82', '83', '84', '85', '86', '88', '7059', '7295', '7635', '7741', '7762' ],
                },
                'watchOHLCV': {
                    'exchange': 'SMART',
                    'source': 'trades', // 'midpoint', 'trades', 'bid_ask', 'bid', 'ask'
                    'outsideRth': false,
                },
                'watchOrderBook': {
                    'skipFirstItem': true, // skip the first ladders that carry only the best bid and ask, the deeper sizes arrive a few seconds after subscribing
                    'skipFirstItemTimeout': 10000, // ms, the top-of-book-only ladder is emitted anyway after this time (e.g. illiquid markets)
                },
                'watchOrders': {
                    'warnIfWithoutSymbol': true, // throw when watchOrders is called with a symbol, the updates of the orders not created on this connection can not be matched to a symbol, set to false to acknowledge and proceed
                    'fetchOrdersSnapshot': true, // seed the full orders from GET /iserver/account/orders, the sor updates of the orders not created on this connection carry only the orderId and the status
                },
                'watchMyTrades': {
                    'realtimeUpdatesOnly': true, // return only the executions made after subscribing (filtered client-side, the server always gets false), false also returns the executions of the last options.watchMyTrades.days days
                    'days': 1,
                    'skipDuplicates': true, // an execution that is sent again unchanged (same id and same raw content as the cached one) is not emitted again
                },
                'watchBalance': {
                    'fetchBalanceSnapshot': true, // the ledger stream has cash only, the snapshot adds the crypto holdings and the locked amounts
                },
            },
            'streaming': {
                'keepAlive': 30000,
            },
        });
    }

    /**
     * @method
     * @name interactivebrokers#ibkrConnect
     * @description opens (or reuses) the authenticated websocket connection, the brokerage session cookie is obtained via POST /tickle
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/ws/connection-guide
     * @see https://www.interactivebrokers.com/docs/web-api/ws/auth-status
     * @returns {string} the url of the websocket client
     */
    async ibkrConnect (): Promise<string> {
        await this.authenticate ();
        const useGateway = this.safeBool (this.options, 'useGateway', false);
        let url: string = '';
        const wsUrl: string = this.safeString (this.urls['api'], 'ws', '');
        if (useGateway) {
            // wss://api.ibkr.com/v1/api/ws -> wss://localhost:5000/v1/api/ws
            const gatewayUrl = this.safeString (this.options, 'gatewayUrl') as string;
            const replacedUrl = wsUrl.replace ('wss://', 'https://');
            const restUrl = this.ibkrGatewayBaseUrl (replacedUrl, gatewayUrl);
            url = restUrl.replace ('https://', 'wss://');
            url = url.replace ('http://', 'ws://');
        } else {
            // this.apiKey (the oauth consumer key) is unset in gateway mode, concatenating it here would crash in python/php
            url = wsUrl + '?oauth_token=' + this.apiKey;
        }
        if (!(url in this.clients)) {
            const response = await this.webapiPostV1ApiTickle ();
            //
            //     { "session": "bb665d0f55b6289d70bc8a7f4fd2d3d0", "iserver": { "authStatus": { "authenticated": true, ... } }, ... }
            //
            const session = this.safeString (response, 'session');
            if (session === undefined) {
                throw new AuthenticationError (this.id + ' ibkrConnect() POST /tickle returned no session ' + this.json (response));
            }
            const defaultOptions: Dict = {
                'ws': {
                    'options': {
                        'headers': {},
                    },
                },
            };
            this.extendExchangeOptions (defaultOptions);
            const wsOptions: Dict = this.safeDict (this.options, 'ws', {});
            // with oauth the cookie carries the raw session id (not the {"session":"..."} json used by the
            // client portal gateway) and the upgrade is rejected with http 403 unless the user agent is ClientPortalGW
            const userAgent = this.safeString (this.options, 'wsUserAgent', 'ClientPortalGW/1');
            let cookie = 'api=' + session;
            if (useGateway) {
                cookie = 'api=' + this.json ({ 'session': session });
            }
            const headers: Dict = this.extend (this.safeDict (this.safeDict (wsOptions, 'options'), 'headers'), {
                'Cookie': cookie,
                'User-Agent': userAgent,
            });
            this.options['ws'] = this.extend (wsOptions, { 'options': this.extend (this.safeDict (wsOptions, 'options'), { 'headers': headers }) });
            // instantiate client
            const client = this.client (url);
            this.options['ws'] = wsOptions;
            // A replacement connection can reuse the same URL while an old timer is still pending.
            client.subscriptions['ibkrConnectionId'] = this.uuid ();
            const tickleInterval = this.safeInteger (this.options, 'tickleInterval', 240000);
            this.delay (tickleInterval, this.ibkrKeepAliveSession, client);
        }
        const activeClient = this.client (url);
        const awaitAuthenticated = this.safeBool (this.options, 'awaitAuthenticated', true);
        const isAuthenticated = this.safeBool (activeClient.subscriptions, 'ibkrAuthenticated', false);
        // watch () dials the connection, the raw sends (ibkrSubscribe, ibkrUnsubscribe) need it open
        if (awaitAuthenticated && !isAuthenticated) {
            // resolved by the sts message
            const messageHash = 'authenticated';
            await this.watch (url, messageHash, undefined, messageHash);
        } else if (!this.safeBool (activeClient.subscriptions, 'ibkrConnected', false)) {
            // resolved by the first system message, sent by IBKR right after the connection opens
            const messageHash = 'connected';
            await this.watch (url, messageHash, undefined, messageHash);
        }
        return url;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrKeepAliveSession
     * @description keeps the brokerage session alive with POST /tickle and refreshes the market data streams, which expire after 15 minutes
     * @ignore
     * @param {object} client the websocket client
     * @returns {undefined}
     */
    async ibkrKeepAliveSession (client: Client): Promise<undefined> {
        const url = client.url.toString ();
        if (!(url in this.clients)) {
            return undefined; // the connection was closed
        }
        const current = this.client (url);
        const connectionId = this.safeString (client.subscriptions, 'ibkrConnectionId');
        const currentId = this.safeString (current.subscriptions, 'ibkrConnectionId');
        if ((connectionId === undefined) || (currentId !== connectionId)) {
            return undefined; // the connection was replaced
        }
        try {
            await this.webapiPostV1ApiTickle ();
        } catch (e) {
            // a failing tickle is retried on the next interval
            if (this.verbose) {
                this.log ('ibkrKeepAliveSession tickle failed ' + this.exceptionMessage (e));
            }
        }
        // resubscribe the market data streams before they expire
        const sent: Dict = {};
        const subscriptionsByHash: Dict = client.subscriptions;
        const keys = Object.keys (subscriptionsByHash);
        for (let i = 0; i < keys.length; i++) {
            const request = this.safeString (subscriptionsByHash[keys[i]], 'request');
            if ((request !== undefined) && request.startsWith ('smd+') && !(request in sent)) {
                sent[request] = true;
                try {
                    await client.send (request);
                } catch (e) {
                    // the connection is gone, the client reconnects on the next watch call
                    if (this.verbose) {
                        this.log ('ibkrKeepAliveSession resubscribe failed ' + this.exceptionMessage (e));
                    }
                }
            }
        }
        const tickleInterval = this.safeInteger (this.options, 'tickleInterval', 240000);
        this.delay (tickleInterval, this.ibkrKeepAliveSession, client);
        return undefined;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrSubscribe
     * @description sends a raw subscription message once per subscribe hash, IBKR does not acknowledge subscriptions
     * @ignore
     * @param {object} client the websocket client
     * @param {string} subscribeHash the key of the subscription
     * @param {string} request the raw message, e.g. 'smd+265598+{"fields":["31"]}'
     * @param {object} [subscription] extra data stored with the subscription
     * @returns {undefined}
     */
    async ibkrSubscribe (client: Client, subscribeHash: string, request: string, subscription: Dict = {}): Promise<undefined> {
        if (subscribeHash in client.subscriptions) {
            return undefined;
        }
        client.subscriptions[subscribeHash] = this.extend (subscription, { 'request': request });
        try {
            await client.send (request);
        } catch (e) {
            delete client.subscriptions[subscribeHash];
            throw e;
        }
        return undefined;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrUnsubscribe
     * @description removes the subscriptions and rejects the pending futures of the given hashes, then sends the raw unsubscribe message, IBKR does not acknowledge unsubscriptions
     * @ignore
     * @param {object} client the websocket client
     * @param {string[]} subHashes the message hashes and subscribe hashes to clean
     * @param {string} request the raw unsubscribe message, e.g. 'umd+265598+{}', undefined to only clean
     * @param {object} [subscription] the cache to clean, see cleanCache
     * @returns {boolean} true
     */
    async ibkrUnsubscribe (client: Client, subHashes: string[], request: Str, subscription: Dict = {}): Promise<boolean> {
        for (let i = 0; i < subHashes.length; i++) {
            const subHash: string = this.safeString (subHashes, i, '');
            const unsubHash = 'unsubscribe::' + subHash;
            this.cleanUnsubscription (client, subHash, unsubHash);
        }
        this.cleanCache (subscription);
        if (request !== undefined) {
            // the connection is open, the callers get the client from ibkrConnect ()
            await client.send (request);
        }
        return true;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrUnsubscribeMarketData
     * @description sends umd for a conid when no ticker, bidask or ohlcv subscription of the market is left
     * @ignore
     * @param {object} client the websocket client
     * @param {string} marketId the conid
     * @returns {undefined}
     */
    async ibkrUnsubscribeMarketData (client: Client, marketId: Str): Promise<undefined> {
        if (marketId === undefined) {
            return undefined; // nothing to release without a conid
        }
        const subscriptionsByHash: Dict = client.subscriptions;
        const keys = Object.keys (subscriptionsByHash);
        for (let i = 0; i < keys.length; i++) {
            const request = this.safeString (subscriptionsByHash[keys[i]], 'request');
            if ((request !== undefined) && request.startsWith ('smd+')) {
                const conid = this.safeString (subscriptionsByHash[keys[i]], 'conid');
                if (conid === marketId) {
                    return undefined; // still in use
                }
            }
        }
        // the connection is open, the callers get the client from ibkrConnect ()
        const emptyArgs = '{}'; // a separate literal, the php transpiler turns '+{}' into '+array()'
        await client.send ('umd+' + marketId + '+' + emptyArgs);
        return undefined;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrMarketDataRequest
     * @description builds the smd subscription message of a market
     * @ignore
     * @param {string} marketId the conid
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.fields] the market data fields to stream
     * @returns {Array} the raw message and the params without fields
     */
    ibkrMarketDataRequest (marketId: string, params: Dict = {}): [ string, Dict ] {
        const options = this.safeDict (this.options, 'watchTickers', {});
        const defaultFields = this.safeList (options, 'fields', []);
        const fields = this.safeList (params, 'fields', defaultFields);
        const query: Dict = this.extend ({}, this.omit (params, 'fields'));
        const request: string = 'smd+' + marketId + '+' + this.json ({ 'fields': fields });
        return [ request, query ];
    }

    /**
     * @method
     * @name interactivebrokers#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://www.interactivebrokers.com/docs/web-api/ws/streaming-data
     * @param {string[]} symbols unified symbols of the markets to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.fields] the market data fields to stream, default options.watchTicker.fields
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        const ticker = await this.ibkrWatchMarketData ('ticker', symbols, params);
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol: string = this.safeString (ticker, 'symbol', '');
            result[tickerSymbol] = ticker;
            return result;
        }
        return this.filterByArray (this.tickers, 'symbol', symbols);
    }

    /**
     * @method
     * @name interactivebrokers#watchBidsAsks
     * @description watches best bid & ask for symbols
     * @see https://www.interactivebrokers.com/docs/web-api/ws/streaming-data
     * @param {string[]} symbols unified symbols of the markets to fetch the bids and asks for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        const ticker = await this.ibkrWatchMarketData ('bidask', symbols, params);
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol: string = this.safeString (ticker, 'symbol', '');
            result[tickerSymbol] = ticker;
            return result;
        }
        return this.filterByArray (this.bidsasks, 'symbol', symbols);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrWatchMarketData
     * @description subscribes to the smd streams of the markets
     * @ignore
     * @param {string} topic 'ticker' or 'bidask'
     * @param {string[]} symbols unified symbols of the markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the updated ticker
     */
    async ibkrWatchMarketData (topic: string, symbols: Strings = undefined, params: Dict = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const messageHashes: string[] = [];
        for (let i = 0; i < marketSymbols.length; i++) {
            messageHashes.push (topic + '::' + marketSymbols[i]);
        }
        // the futures are created before the raw sends, so no update can be missed in between,
        // reusableFuture (), not watchMultiple () - the connection is already open (ibkrConnect), and go's watch* yields a channel
        const futures = [];
        for (let i = 0; i < messageHashes.length; i++) {
            futures.push (client.reusableFuture (messageHashes[i]));
        }
        for (let i = 0; i < marketSymbols.length; i++) {
            const market = this.market (marketSymbols[i]);
            const [ request, query ] = this.ibkrMarketDataRequest (this.safeString (market, 'id', ''), params);
            const subscription: Dict = this.extend ({ 'conid': market['id'], 'symbol': market['symbol'] }, query);
            await this.ibkrSubscribe (client, this.safeString (messageHashes, i, ''), request, subscription);
        }
        const ticker = await this.watchMultiple (url, messageHashes);
        return ticker;
    }

    /**
     * @method
     * @name interactivebrokers#unWatchTickers
     * @description unWatches the price tickers of the markets
     * @see https://www.interactivebrokers.com/docs/web-api/ws/streaming-data
     * @param {string[]} symbols unified symbols of the markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<boolean> {
        return await this.ibkrUnWatchMarketData ('ticker', symbols, params);
    }

    /**
     * @method
     * @name interactivebrokers#unWatchBidsAsks
     * @description unWatches the best bids & asks of the markets
     * @see https://www.interactivebrokers.com/docs/web-api/ws/streaming-data
     * @param {string[]} symbols unified symbols of the markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<boolean> {
        return await this.ibkrUnWatchMarketData ('bidask', symbols, params);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrUnWatchMarketData
     * @description removes the ticker or bidask subscriptions, umd is sent when the market has no other subscription left
     * @ignore
     * @param {string} topic 'ticker' or 'bidask'
     * @param {string[]} symbols unified symbols of the markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    async ibkrUnWatchMarketData (topic: string, symbols: Strings = undefined, params: Dict = {}): Promise<boolean> {
        await this.loadMarkets ();
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const subHashes: string[] = [];
        for (let i = 0; i < marketSymbols.length; i++) {
            subHashes.push (topic + '::' + marketSymbols[i]);
        }
        const cacheTopic = (topic === 'bidask') ? 'bidsasks' : 'ticker';
        const subscription: Dict = {
            'topic': cacheTopic, // the cache names of cleanCache
            'symbols': marketSymbols,
        };
        await this.ibkrUnsubscribe (client, subHashes, undefined, subscription);
        for (let i = 0; i < marketSymbols.length; i++) {
            const market = this.market (marketSymbols[i]);
            await this.ibkrUnsubscribeMarketData (client, this.safeString (market, 'id'));
        }
        return true;
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //     {
        //         "server_id": "q0",
        //         "conidEx": "495759171",
        //         "conid": 495759171,
        //         "_updated": 1702334859712,
        //         "6119": "q0",
        //         "31": "2428.50",
        //         "84": "2428.25",
        //         "86": "2428.75",
        //         "topic": "smd+495759171"
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const parts = topic.split ('+');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        // the updates are deltas (only the changed fields are sent), they are merged into the previous raw ticker,
        // the bidsasks cache is the fallback in case the tickers cache was cleaned by unWatchTickers
        let previous = this.safeDict (this.tickers, symbol);
        if (previous === undefined) {
            previous = this.safeDict (this.bidsasks, symbol, {});
        }
        const previousInfo = this.safeDict (previous, 'info', {});
        const merged: Dict = this.extend (previousInfo, message);
        if (this.safeInteger (message, '_updated') === undefined) {
            merged['_updated'] = this.milliseconds ();
        }
        const ticker = this.parseTicker (merged, market);
        this.tickers[symbol] = ticker;
        client.resolve (ticker, 'ticker::' + symbol);
        // a delta without bid/ask fields (e.g. only the mark price 7635) does not change the best bid and ask,
        // and nothing is emitted to watchBidsAsks until a bid or an ask has been received
        const hasBidAsk = ('84' in message) || ('85' in message) || ('86' in message) || ('88' in message);
        const hasQuote = (this.safeString (ticker, 'bid') !== undefined) || (this.safeString (ticker, 'ask') !== undefined);
        if (hasBidAsk && hasQuote) {
            const bidAsk = this.safeTicker ({
                'symbol': symbol,
                'timestamp': ticker['timestamp'],
                'datetime': ticker['datetime'],
                'bid': this.safeString (ticker, 'bid'),
                'bidVolume': this.safeString (ticker, 'bidVolume'),
                'ask': this.safeString (ticker, 'ask'),
                'askVolume': this.safeString (ticker, 'askVolume'),
                'info': merged,
            }, market);
            this.bidsasks[symbol] = bidAsk;
            client.resolve (bidAsk, 'bidask::' + symbol);
        }
        this.ibkrUpdateOHLCVs (client, symbol, message);
    }

    /**
     * @method
     * @name interactivebrokers#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market, the history comes from smh, the last candles are built from the last price of the smd stream
     * @see https://www.interactivebrokers.com/docs/web-api/ws/historical-data
     * @see https://www.interactivebrokers.com/docs/web-api/ws/streaming-data
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.source] 'trades' (default), 'midpoint', 'bid_ask', 'bid' or 'ask'
     * @param {boolean} [params.outsideRth] include data outside regular trading hours
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const unifiedSymbol: string = this.safeString (market, 'symbol', '');
        const historyMarketId: string = this.safeString (market, 'id', '');
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const messageHash = 'ohlcv::' + unifiedSymbol + '::' + timeframe;
        // reusableFuture (), not watch () - the connection is already open (ibkrConnect), and go's watch () yields a channel
        const future = client.reusableFuture (messageHash);
        // the last price stream, it builds the current candles
        const [ marketDataRequest, query ] = this.ibkrMarketDataRequest (this.safeString (market, 'id', ''), params);
        await this.ibkrSubscribe (client, messageHash, marketDataRequest, { 'conid': market['id'], 'symbol': unifiedSymbol, 'timeframe': timeframe });
        // the history, it seeds the candles
        const historyHash = 'smh::' + historyMarketId + '::' + timeframe;
        if (!(historyHash in client.subscriptions)) {
            if (!(unifiedSymbol in this.ohlcvs)) {
                this.ohlcvs[unifiedSymbol] = {};
            }
            const ohlcvLimit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            if (!(timeframe in this.ohlcvs[unifiedSymbol])) {
                this.ohlcvs[unifiedSymbol][timeframe] = new ArrayCacheByTimestamp (ohlcvLimit);
            }
            const options = this.safeDict (this.options, 'watchOHLCV', {});
            const duration = this.parseTimeframe (timeframe);
            let historyLimit = 100;
            if (limit !== undefined) {
                historyLimit = this.parseToInt (limit);
            }
            const historyRequest: Dict = {
                'exchange': this.safeString (options, 'exchange', 'SMART'),
                'period': this.ibkrWsPeriod (duration, historyLimit),
                'bar': this.safeString (this.timeframes, timeframe, timeframe),
                'outsideRth': this.safeBool (options, 'outsideRth', false),
                'source': this.safeString (options, 'source', 'trades'),
                // no 'format', the bars carry the "t" timestamp only with the default format
            };
            // keysort: the dict key order is not preserved in every language (java HashMap), the raw frame must be identical
            const request = 'smh+' + historyMarketId + '+' + this.json (this.keysort (this.extend (historyRequest, query)));
            await this.ibkrSubscribe (client, historyHash, request, { 'conid': market['id'], 'symbol': unifiedSymbol, 'timeframe': timeframe, 'duration': duration });
        }
        const ohlcv = await future;
        let resultLimit = limit;
        if (this.newUpdates) {
            resultLimit = ohlcv.getLimit (unifiedSymbol, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, resultLimit, 0, true);
    }

    /**
     * @method
     * @name interactivebrokers#unWatchOHLCV
     * @description unWatches historical candlestick data
     * @see https://www.interactivebrokers.com/docs/web-api/ws/streaming-data
     * @param {string} symbol unified symbol of the market
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<boolean> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const unifiedSymbol: string = this.safeString (market, 'symbol', '');
        const historyMarketId: string = this.safeString (market, 'id', '');
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const candlesHash = 'ohlcv::' + unifiedSymbol + '::' + timeframe;
        const seedHash = 'smh::' + historyMarketId + '::' + timeframe;
        const subscription: Dict = {
            'topic': 'ohlcv',
            'symbolsAndTimeframes': [ [ unifiedSymbol, timeframe ] ],
        };
        await this.ibkrUnsubscribe (client, [ candlesHash, seedHash ], undefined, subscription);
        await this.ibkrUnsubscribeMarketData (client, historyMarketId);
        return true;
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         "serverId": "smh265598",
        //         "symbol": "AAPL",
        //         "barLength": 3600,
        //         "data": [
        //             { "o": 182.0, "c": 183.5, "h": 184.2, "l": 181.5, "v": 95000, "t": 1699801200 }
        //         ],
        //         "points": 1,
        //         "topic": "smh+265598"
        //     }
        //
        const topic = this.safeString (message, 'topic', '');
        const parts = topic.split ('+');
        const marketId: string = this.safeString (parts, 1, '');
        const serverId = this.safeString (message, 'serverId');
        if (serverId !== undefined) {
            // the history is sent once, the request must be cancelled to free one of the 5 concurrent slots
            this.spawn (this.ibkrCancelHistory, client, serverId);
        }
        const barLength = this.safeInteger (message, 'barLength');
        // several timeframes of a market share the topic, they are told apart by the bar length
        const subscriptionsByHash: Dict = client.subscriptions;
        const keys = Object.keys (subscriptionsByHash);
        let subscription: Dict | undefined = undefined;
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            // the base watch () stores internal futures (connected/authenticated) under an undefined
            // subscription hash, which is a None dict key in python, so it cannot be assumed a string
            if ((key !== undefined) && key.startsWith ('smh::' + marketId + '::')) {
                const candidate = client.subscriptions[key];
                const duration = this.safeInteger (candidate, 'duration');
                if ((subscription === undefined) || (duration === barLength)) {
                    subscription = candidate;
                }
            }
        }
        if (subscription === undefined) {
            return;
        }
        const symbol = this.safeString (subscription, 'symbol');
        const timeframe = this.safeString (subscription, 'timeframe');
        if ((symbol === undefined) || (timeframe === undefined)) {
            return;
        }
        const symbolOhlcvs: Dict = this.safeDict (this.ohlcvs, symbol, {});
        if (!(timeframe in symbolOhlcvs)) {
            return;
        }
        const liveCache = this.ohlcvs[symbol][timeframe];
        const market = this.safeMarket (marketId);
        const stored: List = this.toArray (liveCache);
        const data = this.safeList (message, 'data', []);
        const bars: OHLCV[] = [];
        let lastHistoryTimestamp: Int = undefined;
        for (let i = 0; i < data.length; i++) {
            let parsed = this.parseOHLCV (data[i], market);
            if (this.safeInteger (parsed, 0) === undefined) {
                continue;
            }
            let timestamp = this.safeInteger (parsed, 0, 0);
            if (timestamp < 100000000000) {
                timestamp = timestamp * 1000; // seconds
                parsed = [ timestamp, this.safeNumber (parsed, 1), this.safeNumber (parsed, 2), this.safeNumber (parsed, 3), this.safeNumber (parsed, 4), this.safeNumber (parsed, 5) ];
            }
            bars.push (parsed);
            if (lastHistoryTimestamp === undefined) {
                lastHistoryTimestamp = timestamp;
            } else if (timestamp > lastHistoryTimestamp) {
                lastHistoryTimestamp = timestamp;
            }
        }
        // the live candles built from smd before the history arrived are kept only when they are newer than the history
        for (let i = 0; i < stored.length; i++) {
            const candle = this.safeList (stored, i) as OHLCV;
            const candleTimestamp = this.safeInteger (candle, 0, 0);
            if ((lastHistoryTimestamp === undefined) || (candleTimestamp > lastHistoryTimestamp)) {
                bars.push (candle);
            }
        }
        const sorted = this.sortBy (bars, 0);
        const ohlcvLimit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
        const cache = new ArrayCacheByTimestamp (ohlcvLimit);
        this.ohlcvs[symbol][timeframe] = cache;
        for (let i = 0; i < sorted.length; i++) {
            cache.append (sorted[i]);
        }
        client.resolve (cache, 'ohlcv::' + symbol + '::' + timeframe);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrWsPeriod
     * @description builds the smh period, it accepts {1-30}min, {1-8}h, {1-1000}d, {1-792}w, {1-182}m and {1-15}y only, so the period is rounded up to the smallest fitting unit
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/ws/historical-data
     * @param {int} duration the length of one bar in seconds
     * @param {int} limit the number of bars
     * @returns {string} the period, e.g. '2h'
     */
    ibkrWsPeriod (duration: number, limit: number): string {
        const total = duration * limit;
        const minutes = this.parseToInt ((total + 59) / 60);
        if (minutes <= 30) {
            if (minutes < 1) {
                return '1min';
            }
            return this.numberToString (minutes) + 'min';
        }
        const hours = this.parseToInt ((total + 3599) / 3600);
        if (hours <= 8) {
            return this.numberToString (hours) + 'h';
        }
        const days = this.parseToInt ((total + 86399) / 86400);
        if (days <= 1000) {
            return this.numberToString (days) + 'd';
        }
        const weeks = this.parseToInt ((total + 604799) / 604800);
        if (weeks <= 792) {
            return this.numberToString (weeks) + 'w';
        }
        const months = this.parseToInt ((total + 2591999) / 2592000);
        if (months <= 182) {
            return this.numberToString (months) + 'm';
        }
        const years = this.parseToInt ((total + 31535999) / 31536000);
        if (years > 15) {
            return '15y'; // the documented maximum period
        }
        return this.numberToString (years) + 'y';
    }

    /**
     * @method
     * @name interactivebrokers#ibkrCancelHistory
     * @description cancels a historical data request with umh
     * @ignore
     * @param {object} client the websocket client
     * @param {string} serverId the serverId of the smh response
     * @returns {undefined}
     */
    async ibkrCancelHistory (client: Client, serverId: string): Promise<undefined> {
        await client.send ('umh+' + serverId);
        return undefined;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrUpdateOHLCVs
     * @description updates the current candles of the watched timeframes of a market with the last price of a market data delta
     * @ignore
     * @param {object} client the websocket client
     * @param {string} symbol unified market symbol
     * @param {object} delta the raw smd message
     */
    ibkrUpdateOHLCVs (client: Client, symbol: string, delta: Dict): void {
        const lastString = this.ibkrParseValue (this.safeString (delta, '31'));
        if (lastString === undefined) {
            return;
        }
        const ohlcvsBySymbol = this.safeDict (this.ohlcvs, symbol);
        if (ohlcvsBySymbol === undefined) {
            return;
        }
        const price = this.parseNumber (lastString);
        const sizeString = this.ibkrParseValue (this.safeString (delta, '7059'));
        let size = 0;
        if (sizeString !== undefined) {
            size = this.parseNumber (sizeString);
        }
        const timestamp = this.safeInteger (delta, '_updated', this.milliseconds ());
        const timeframes = Object.keys (ohlcvsBySymbol);
        for (let i = 0; i < timeframes.length; i++) {
            const timeframe = timeframes[i];
            const stored = this.ohlcvs[symbol][timeframe];
            const duration = this.parseTimeframe (timeframe) * 1000;
            const candleTimestamp = this.parseToInt (timestamp / duration) * duration;
            const candles: List = this.toArray (stored);
            const length = candles.length;
            if (length > 0) {
                const candle = this.safeList (candles, length - 1);
                const lastTimestamp = this.safeInteger (candle, 0, 0);
                if (lastTimestamp > candleTimestamp) {
                    continue;
                }
                if (lastTimestamp === candleTimestamp) {
                    let high: Num = price;
                    const prevHigh = this.safeNumber (candle, 2);
                    if ((prevHigh !== undefined) && (price !== undefined) && (prevHigh > price)) {
                        high = prevHigh;
                    }
                    let low: Num = price;
                    const prevLow = this.safeNumber (candle, 3);
                    if ((prevLow !== undefined) && (price !== undefined) && (price > prevLow)) {
                        low = prevLow;
                    }
                    const volume = this.sum (this.safeNumber (candle, 5), size);
                    stored.append ([ candleTimestamp, this.safeNumber (candle, 1), high, low, price, volume ]);
                    client.resolve (stored, 'ohlcv::' + symbol + '::' + timeframe);
                    continue;
                }
            }
            stored.append ([ candleTimestamp, price, price, price, price, size ]);
            client.resolve (stored, 'ohlcv::' + symbol + '::' + timeframe);
        }
    }

    /**
     * @method
     * @name interactivebrokers#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data, requires a level 2 market data subscription, one price ladder per account
     * @see https://www.interactivebrokers.com/docs/web-api/ws/booktrader
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @param {string} [params.exchange] the deep book exchange, all by default
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure} indexed by market symbols
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const unifiedSymbol: string = this.safeString (market, 'symbol', '');
        const [ accountId, query ] = await this.loadAccountId (params);
        const bookExchange = this.safeString (query, 'exchange');
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const messageHash = 'orderbook::' + unifiedSymbol;
        // reusableFuture (), not watch () - the connection is already open (ibkrConnect), and go's watch () yields a channel
        const future = client.reusableFuture (messageHash);
        const bookMarketId: string = this.safeString (market, 'id', '');
        let request = 'sbd+' + accountId + '+' + bookMarketId;
        if (bookExchange !== undefined) {
            request = request + '+' + bookExchange;
        }
        await this.ibkrSubscribe (client, messageHash, request, { 'conid': market['id'], 'symbol': unifiedSymbol, 'accountId': accountId });
        const orderbook: WsOrderBook = await future;
        return orderbook.limit ();
    }

    /**
     * @method
     * @name interactivebrokers#unWatchOrderBook
     * @description unWatches the order book of a market, ubd cancels the price ladder of the account
     * @see https://www.interactivebrokers.com/docs/web-api/ws/booktrader
     * @param {string} symbol unified symbol of the market
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {boolean} true
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<boolean> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const unifiedSymbol: string = this.safeString (market, 'symbol', '');
        const [ accountId, query ] = await this.loadAccountId (params);
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const subscription: Dict = this.extend ({
            'topic': 'orderbook',
            'symbols': [ unifiedSymbol ],
        }, query);
        return await this.ibkrUnsubscribe (client, [ 'orderbook::' + unifiedSymbol ], 'ubd+' + accountId, subscription);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // the price ladder is a list of rows, the first message after subscribing is an empty placeholder ladder,
        // then the full ladder is sent, then only the changed rows are sent, every row carries its full state
        // (a row without "bid" or "ask" has no size on that side), when the price moves out of the ladder all the rows are re-sent
        //
        //     {
        //         "topic": "sbd+U1234567+265598",
        //         "data": [
        //             { "row": 0, "focus": 0, "price": "182.45" },
        //             { "row": 1, "focus": 1, "price": "5 @ 182.50" },
        //             { "row": 2, "focus": 0, "price": "182.50", "bid": "200" },
        //             { "row": 3, "focus": 0, "price": "182.55", "ask": "150" }
        //         ]
        //     }
        //
        //     { "topic": "sbd+U1234567+265598", "data": [ { "row": 14, "focus": 0, "price": "182.40", "bid": "22.2274" } ] }
        //
        const topic = this.safeString (message, 'topic', '');
        const parts = topic.split ('+');
        const marketId = this.safeString (parts, 2);
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const messageHash = 'orderbook::' + symbol;
        let subscription = this.safeDict (client.subscriptions, messageHash);
        if (subscription === undefined) {
            return; // unsubscribed
        }
        // the ladder state, indexed by row, the 'r' prefix keeps the keys strings (php turns numeric string keys into
        // integer keys, which are renumbered when the dict is copied)
        const ladder = this.safeDict (subscription, 'ladder', {});
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const entry = data[i];
            const rowNumber = this.safeString (entry, 'row');
            if (rowNumber === undefined) {
                continue;
            }
            const rowId = 'r' + rowNumber;
            let price = this.safeString (entry, 'price');
            if (price === undefined) {
                const previousRow = this.safeDict (ladder, rowId, {});
                price = this.safeString (previousRow, 'price');
            }
            ladder[rowId] = {
                'price': price,
                'bid': this.safeString (entry, 'bid'),
                'ask': this.safeString (entry, 'ask'),
            };
        }
        subscription = this.extend (subscription, { 'ladder': ladder });
        // the order book is rebuilt from all the rows of the ladder
        const bids = [];
        const asks = [];
        const rowIds = Object.keys (ladder);
        for (let i = 0; i < rowIds.length; i++) {
            const row = ladder[rowIds[i]];
            let rawPrice = this.safeString (row, 'price');
            if (rawPrice === undefined) {
                continue;
            }
            if (rawPrice.indexOf ('@') >= 0) {
                // "size @ price" marks the last trade
                const priceParts = rawPrice.split ('@');
                const pricePart = priceParts[1];
                const priceWords = pricePart.split (' ');
                rawPrice = priceWords.join ('');
            }
            const price = this.ibkrParseValue (rawPrice);
            if (price === undefined) {
                continue;
            }
            const bid = this.ibkrParseValue (this.safeString (row, 'bid'));
            const ask = this.ibkrParseValue (this.safeString (row, 'ask'));
            if (bid !== undefined) {
                bids.push ([ price, bid ]);
            }
            if (ask !== undefined) {
                asks.push ([ price, ask ]);
            }
        }
        // the placeholder ladder sent right after subscribing has no sizes, it is not emitted
        const bidsLength = bids.length;
        const asksLength = asks.length;
        const isEmpty = (bidsLength === 0) && (asksLength === 0);
        const emitted = this.safeBool (subscription, 'emitted', false);
        if (isEmpty && !emitted) {
            client.subscriptions[messageHash] = subscription;
            return;
        }
        // the first filled ladders carry only the best bid and ask, the deeper sizes arrive a few seconds later,
        // the top-of-book-only ladders are skipped until a deeper level arrives or skipFirstItemTimeout elapses
        if (!emitted) {
            const options = this.safeDict (this.options, 'watchOrderBook', {});
            const skipFirstItem = this.safeBool (options, 'skipFirstItem', true);
            const isTopOfBookOnly = (bidsLength <= 1) && (asksLength <= 1);
            if (skipFirstItem && isTopOfBookOnly) {
                const now = this.milliseconds ();
                const firstFilled = this.safeInteger (subscription, 'firstFilled', now);
                subscription = this.extend (subscription, { 'firstFilled': firstFilled });
                client.subscriptions[messageHash] = subscription;
                const skipTimeout = this.safeInteger (options, 'skipFirstItemTimeout', 10000);
                if ((now - firstFilled) < skipTimeout) {
                    return;
                }
            }
        }
        subscription = this.extend (subscription, { 'emitted': true });
        client.subscriptions[messageHash] = subscription;
        const timestamp = this.milliseconds ();
        const snapshot = this.parseOrderBook ({ 'bids': bids, 'asks': asks }, symbol, timestamp);
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({});
        }
        const orderbook = this.orderbooks[symbol];
        orderbook.reset (snapshot);
        client.resolve (orderbook, messageHash);
    }

    /**
     * @method
     * @name interactivebrokers#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://www.interactivebrokers.com/docs/web-api/ws/order-updates
     * @param {string} [symbol] unified market symbol of the market the orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.filters] order status filters, e.g. [ 'Submitted', 'Filled' ]
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-live-orders
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        let messageHash = 'orders';
        let unifiedSymbol: Str = undefined;
        if (symbol !== undefined) {
            const watchOrdersOptions = this.safeDict (this.options, 'watchOrders', {});
            const warnIfWithoutSymbol = this.safeBool (watchOrdersOptions, 'warnIfWithoutSymbol', true);
            if (warnIfWithoutSymbol) {
                throw new ExchangeError (this.id + ' watchOrders() with a symbol argument can miss order updates: the orders from previous sessions are not fetched, and the sor updates of the orders not created on this connection carry only the orderId and the status (no conid), so they can not be matched to a symbol. It is recommended to call watchOrders() without the symbol argument and filter the results by symbol. To proceed with the symbol argument anyway and acknowledge this, set exchange.options["watchOrders"]["warnIfWithoutSymbol"] = false');
            }
            unifiedSymbol = this.symbol (symbol);
            messageHash = messageHash + '::' + unifiedSymbol;
        }
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        // the sor updates of the orders that were not created on this connection carry only the orderId and the status,
        // the full raw orders are seeded from the rest snapshot, the updates are merged into them by orderId
        const rawOrders: Dict = {};
        if (!('sor' in client.subscriptions)) {
            const options = this.safeDict (this.options, 'watchOrders', {});
            const fetchOrdersSnapshot = this.safeBool (options, 'fetchOrdersSnapshot', true);
            if (fetchOrdersSnapshot) {
                const snapshot: Dict[] = await this.fetchLiveOrdersRaw ();
                for (let i = 0; i < snapshot.length; i++) {
                    const rawOrder = snapshot[i];
                    const orderId = this.safeString (rawOrder, 'orderId');
                    if (orderId !== undefined) {
                        rawOrders[orderId] = rawOrder;
                    }
                }
            }
        }
        // reusableFuture (), not watch () - the connection is already open (ibkrConnect), and go's watch () yields a channel
        const future = client.reusableFuture (messageHash);
        const filters = this.safeList (params, 'filters');
        // an empty dict is json-encoded as [] in php, so the empty arguments are sent as a literal
        let requestArgs = '{}';
        if (filters !== undefined) {
            const requestParams: Dict = {
                'filters': filters,
            };
            requestArgs = this.json (requestParams);
        }
        await this.ibkrSubscribe (client, 'sor', 'sor+' + requestArgs, { 'rawOrders': rawOrders });
        const orders = await future;
        let resultLimit = limit;
        if (this.newUpdates) {
            resultLimit = orders.getLimit (unifiedSymbol, limit);
        }
        return this.filterBySymbolSinceLimit (orders, unifiedSymbol, since, resultLimit, true);
    }

    /**
     * @method
     * @name interactivebrokers#unWatchOrders
     * @description unWatches information on multiple orders made by the user
     * @see https://www.interactivebrokers.com/docs/web-api/ws/order-updates
     * @param {string} [symbol] not used by interactivebrokers.unWatchOrders, all the order streams are cancelled
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchOrders (symbol: Str = undefined, params: Dict = {}): Promise<boolean> {
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        this.cleanUnsubscription (client, 'orders', 'unsubscribe::orders', true);
        const emptyArgs = '{}'; // a separate literal, the php transpiler turns '+{}' into '+array()'
        return await this.ibkrUnsubscribe (client, [ 'sor' ], 'uor+' + emptyArgs, { 'topic': 'orders' });
    }

    handleOrders (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "sor",
        //         "args": [
        //             {
        //                 "acct": "U1234567",
        //                 "conid": 265598,
        //                 "orderId": 1234568790,
        //                 "orderType": "Limit",
        //                 "side": "BUY",
        //                 "price": "185.50",
        //                 "status": "Submitted",
        //                 "filledQuantity": 0.0,
        //                 "remainingQuantity": 5.0,
        //                 "totalSize": 5.0,
        //                 "timeInForce": "CLOSE",
        //                 "lastExecutionTime_r": 1702317649000,
        //                 "order_ref": "my-id"
        //             }
        //         ]
        //     }
        //
        const args = this.safeList (message, 'args', []);
        const argsLength = args.length;
        if (argsLength === 0) {
            return;
        }
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const orders = this.orders;
        // the updates are partial, e.g. { "acct": "U1234567", "orderId": 1911471157, "status": "Cancelled" } without the conid,
        // they are merged into the previous raw order of the same orderId
        const subscription = this.safeDict (client.subscriptions, 'sor');
        const rawOrders: Dict = this.safeDict (subscription, 'rawOrders', {});
        const symbols: Dict = {};
        for (let i = 0; i < args.length; i++) {
            const rawOrder = args[i];
            const orderId = this.safeString (rawOrder, 'orderId');
            let merged = rawOrder;
            if (orderId !== undefined) {
                const previous = this.safeDict (rawOrders, orderId, {});
                merged = this.extend (previous, rawOrder);
                rawOrders[orderId] = merged;
            }
            const parsed = this.parseOrder (this.extend ({}, merged));
            orders.append (parsed);
            const orderSymbol = this.safeString (parsed, 'symbol');
            if (orderSymbol !== undefined) {
                symbols[orderSymbol] = true;
            }
        }
        if (subscription !== undefined) {
            client.subscriptions['sor'] = this.extend (subscription, { 'rawOrders': rawOrders });
        }
        client.resolve (orders, 'orders');
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            client.resolve (orders, 'orders::' + keys[i]);
        }
    }

    /**
     * @method
     * @name interactivebrokers#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://www.interactivebrokers.com/docs/web-api/ws/trades
     * @param {string} [symbol] unified market symbol of the market the trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.realtimeUpdatesOnly] return only the executions made after subscribing, default true, false also returns the executions of the last params.days days, the filtering is done client-side
     * @param {int} [params.days] number of days of past executions requested on subscribing, default 1
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        let messageHash = 'myTrades';
        let unifiedSymbol: Str = undefined;
        if (symbol !== undefined) {
            unifiedSymbol = this.symbol (symbol);
            messageHash = messageHash + '::' + unifiedSymbol;
        }
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        // reusableFuture (), not watch () - the connection is already open (ibkrConnect), and go's watch () yields a channel
        const future = client.reusableFuture (messageHash);
        const options = this.safeDict (this.options, 'watchMyTrades', {});
        const realtimeUpdatesOnly = this.safeBool (params, 'realtimeUpdatesOnly', this.safeBool (options, 'realtimeUpdatesOnly', true));
        // the server handles realtimeUpdatesOnly=true unreliably, sometimes it replays the executions of the last days anyway,
        // sometimes it sends no executions at all (not even the new ones), so the stream is always requested with
        // realtimeUpdatesOnly=false and the executions older than the subscription are dropped on the client side instead
        const requestParams: Dict = {
            'realtimeUpdatesOnly': false,
            'days': this.safeInteger (params, 'days', this.safeInteger (options, 'days', 1)),
        };
        const subscription: Dict = {
            'realtimeUpdatesOnly': realtimeUpdatesOnly,
            'subscribedAt': this.milliseconds (),
        };
        await this.ibkrSubscribe (client, 'str', 'str+' + this.json (requestParams), subscription);
        const trades = await future;
        let resultLimit = limit;
        if (this.newUpdates) {
            resultLimit = trades.getLimit (unifiedSymbol, limit);
        }
        return this.filterBySymbolSinceLimit (trades, unifiedSymbol, since, resultLimit, true);
    }

    /**
     * @method
     * @name interactivebrokers#unWatchMyTrades
     * @description unWatches information on multiple trades made by the user
     * @see https://www.interactivebrokers.com/docs/web-api/ws/trades
     * @param {string} [symbol] not used by interactivebrokers.unWatchMyTrades, all the trade streams are cancelled
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    override async unWatchMyTrades (symbol: Str = undefined, params: Dict = {}): Promise<boolean> {
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        this.cleanUnsubscription (client, 'myTrades', 'unsubscribe::myTrades', true);
        return await this.ibkrUnsubscribe (client, [ 'str' ], 'utr', { 'topic': 'myTrades' });
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "topic": "str",
        //         "args": [
        //             {
        //                 "execution_id": "0000e0d5.6576fd38.01.01",
        //                 "symbol": "AAPL",
        //                 "side": "B",
        //                 "order_description": "Bot 5 @ 192.26 on ISLAND",
        //                 "trade_time_r": 1702319146000,
        //                 "size": 5,
        //                 "price": "192.26",
        //                 "order_ref": "my-id",
        //                 "exchange": "ISLAND",
        //                 "net_amount": 961.3,
        //                 "account": "U1234567",
        //                 "conid": 265598
        //             }
        //         ]
        //     }
        //
        const args = this.safeList (message, 'args', []);
        const argsLength = args.length;
        if (argsLength === 0) {
            return;
        }
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const trades = this.myTrades;
        // with realtimeUpdatesOnly the past executions replayed by the server are dropped, trade_time_r has a second precision
        const subscription = this.safeDict (client.subscriptions, 'str', {});
        const realtimeUpdatesOnly = this.safeBool (subscription, 'realtimeUpdatesOnly', false);
        let threshold: Int = undefined;
        if (realtimeUpdatesOnly) {
            const subscribedAt = this.safeInteger (subscription, 'subscribedAt');
            if (subscribedAt !== undefined) {
                threshold = this.parseToInt (subscribedAt / 1000) * 1000;
            }
        }
        // the same execution can be sent several times, first without the commission, then with it, then again unchanged,
        // an execution identical to the cached one with the same id is not emitted again
        const options = this.safeDict (this.options, 'watchMyTrades', {});
        const skipDuplicates = this.safeBool (options, 'skipDuplicates', true);
        const symbols: Dict = {};
        for (let i = 0; i < args.length; i++) {
            const rawTrade = args[i];
            const trade = this.parseTrade (this.safeDict (args, i, {}));
            const tradeTimestamp = this.safeInteger (trade, 'timestamp');
            if ((threshold !== undefined) && (tradeTimestamp !== undefined) && (tradeTimestamp < threshold)) {
                continue;
            }
            if (skipDuplicates) {
                const cachedBySymbol = this.safeDict (trades.hashmap, trade['symbol'], {});
                const cached = this.safeDict (cachedBySymbol, trade['id']);
                if (cached !== undefined) {
                    const cachedInfo = this.safeDict (cached, 'info', {});
                    if (this.json (cachedInfo) === this.json (rawTrade)) {
                        continue;
                    }
                }
            }
            trades.append (trade);
            const tradeSymbol = this.safeString (trade, 'symbol', '');
            symbols[tradeSymbol] = true;
        }
        const keys = Object.keys (symbols);
        const keysLength = keys.length;
        if (keysLength === 0) {
            return;
        }
        client.resolve (trades, 'myTrades');
        for (let i = 0; i < keys.length; i++) {
            client.resolve (trades, 'myTrades::' + keys[i]);
        }
    }

    /**
     * @method
     * @name interactivebrokers#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders, the cash comes from the account ledger stream, the first call takes a fetchBalance snapshot for the holdings and the locked amounts
     * @see https://www.interactivebrokers.com/docs/web-api/ws/account-ledger
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        await this.loadMarkets ();
        const [ accountId, query ] = await this.loadAccountId (params);
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        const messageHash = 'balance';
        const subscribeHash = 'sld::' + accountId;
        if (!(subscribeHash in client.subscriptions)) {
            const options = this.safeDict (this.options, 'watchBalance', {});
            const fetchBalanceSnapshot = this.safeBool (options, 'fetchBalanceSnapshot', true);
            if (fetchBalanceSnapshot) {
                const snapshotRequest: Dict = {
                    'accountId': accountId,
                };
                const snapshot = await this.fetchBalance (this.extend (query, snapshotRequest));
                // typed copy: the statically typed ports keep this.balance as a dictionary
                const emptyBalance: Dict = {};
                this.balance = this.extend (emptyBalance, snapshot);
            }
        }
        // reusableFuture (), not watch () - the connection is already open (ibkrConnect), and go's watch () yields a channel
        const future = client.reusableFuture (messageHash);
        const emptyArgs = '{}'; // a separate literal, the php transpiler turns '+{}' into '+array()'
        await this.ibkrSubscribe (client, subscribeHash, 'sld+' + accountId + '+' + emptyArgs, { 'accountId': accountId });
        const balance = await future;
        return balance;
    }

    /**
     * @method
     * @name interactivebrokers#unWatchBalance
     * @description unWatches the balance of the account
     * @see https://www.interactivebrokers.com/docs/web-api/ws/account-ledger
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {boolean} true
     */
    async unWatchBalance (params: Dict = {}): Promise<boolean> {
        const [ accountId, query ] = await this.loadAccountId (params);
        const url = await this.ibkrConnect ();
        const client = this.client (url);
        this.balance = {};
        const emptyArgs = '{}'; // a separate literal, the php transpiler turns '+{}' into '+array()'
        const ledgerHash = 'sld::' + accountId;
        return await this.ibkrUnsubscribe (client, [ 'balance', ledgerHash ], 'uld+' + accountId + '+' + emptyArgs, query);
    }

    handleBalance (client: Client, message: Dict): void {
        //
        //     {
        //         "result": [
        //             { "acctCode": "U1234567", "cashbalance": 2.0201311791131118E8, "key": "LedgerListBASE", "secondKey": "BASE", "settledCash": 2.02E8, "timestamp": 1700248325, ... },
        //             { "acctCode": "U1234567", "cashbalance": 1000.0, "key": "LedgerListUSD", "secondKey": "USD", "timestamp": 1700248325, ... },
        //             { "key": "LedgerListEUR", "timestamp": 1700248325 }
        //         ],
        //         "topic": "sld+U1234567"
        //     }
        //
        const result = this.safeList (message, 'result', []);
        let changed = false;
        let timestamp: Int = undefined;
        for (let i = 0; i < result.length; i++) {
            const entry = result[i];
            timestamp = this.safeTimestamp (entry, 'timestamp', timestamp);
            const cash = this.safeString (entry, 'cashbalance');
            if (cash === undefined) {
                continue; // unchanged since the previous message
            }
            const key = this.safeString (entry, 'key', '');
            const currencyId = this.safeString (entry, 'secondKey', key.replace ('LedgerList', ''));
            if (currencyId === 'BASE') {
                continue; // aggregated entry in the account base currency
            }
            const code = this.safeCurrencyCode (currencyId) as string;
            const account: Dict = this.safeDict (this.balance, code, this.account ());
            account['total'] = cash;
            account['free'] = undefined; // recomputed from total - used
            this.balance[code] = account;
            changed = true;
        }
        if (!changed && ('info' in this.balance)) {
            return;
        }
        this.balance['info'] = message;
        this.balance['timestamp'] = timestamp;
        this.balance['datetime'] = this.iso8601 (timestamp);
        this.balance = this.safeBalance (this.balance);
        client.resolve (this.balance, 'balance');
    }

    handleSessionStatus (client: Client, message: Dict): void {
        //
        //     { "topic": "sts", "args": { "authenticated": true, "competing": false, "message": "", "fail": "", "serverName": "...", "serverVersion": "..." } }
        //
        const args = this.safeDict (message, 'args', {});
        const authenticated = this.safeBool (args, 'authenticated');
        if (authenticated === undefined) {
            return;
        }
        if (authenticated) {
            client.subscriptions['ibkrAuthenticated'] = true;
            client.resolve (true, 'authenticated');
        } else {
            client.subscriptions['ibkrAuthenticated'] = false;
            if (this.safeBool (this.options, 'useGateway', false)) {
                // e.g. taken over by a login with the same username elsewhere, see options.autoRegainSession
                this.ibkrGatewayOnSessionLost ();
            }
            const error = new AuthenticationError (this.id + ' the brokerage session is not authenticated ' + this.json (message));
            client.reject (error);
        }
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     { "topic": "smd+123", "error": "..." }
        //
        const errorMessage = this.safeString (message, 'error');
        if (errorMessage === undefined) {
            return false;
        }
        const feedback = this.id + ' ' + this.json (message);
        try {
            this.throwBroadlyMatchedException (this.exceptions['broad'], errorMessage, feedback);
            throw new ExchangeError (feedback);
        } catch (error) {
            client.reject (error);
        }
        return true;
    }

    override ping (client: Client): string {
        // https://www.interactivebrokers.com/docs/web-api/ws/ping - "tic" keeps the websocket session alive, no response is sent
        return 'tic';
    }

    override handleTextMessage (client: Client, message: string): void {
        // plain text frames carry no data, but like every message they prove the connection is alive
        client.lastPong = this.milliseconds ();
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // every message (including the 10 second system heartbeats) proves the connection is alive
        //
        //     { "topic": "system", "success": "username" }
        //     { "topic": "system", "hb": 1702334859712 }
        //
        client.lastPong = this.milliseconds ();
        if (this.handleErrorMessage (client, message)) {
            return;
        }
        const topic = this.safeString (message, 'topic', '');
        if ((topic === 'system') && !this.safeBool (client.subscriptions, 'ibkrConnected', false)) {
            client.subscriptions['ibkrConnected'] = true;
            client.resolve (true, 'connected');
        }
        if (topic.startsWith ('smd+')) {
            this.handleTicker (client, message);
        } else if (topic.startsWith ('smh+')) {
            this.handleOHLCV (client, message);
        } else if (topic.startsWith ('sbd+')) {
            this.handleOrderBook (client, message);
        } else if (topic === 'sor') {
            this.handleOrders (client, message);
        } else if (topic === 'str') {
            this.handleMyTrades (client, message);
        } else if (topic.startsWith ('sld+')) {
            this.handleBalance (client, message);
        } else if (topic === 'sts') {
            this.handleSessionStatus (client, message);
        }
        // system only marks the connection as open, act, blt, ntf, spl and ssd are not used
    }
}
