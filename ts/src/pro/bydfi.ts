import { Precise } from '../base/Precise.js';
import { sha256 } from '@noble/hashes/sha2.js';
import bydfiRest from '../bydfi.js';
import { BadRequest, BadSymbol, ArgumentsRequired, AuthenticationError, NotSupported, ExchangeError } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Int, List, OHLCV, Str, OrderBook, Order, Trade, Ticker, Balances, Dict, NullableDict, Tickers, Strings, FundingRate, Fee, Market, Position } from '../base/types.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import Client from '../base/ws/Client.js';

export default class bydfi extends bydfiRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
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
                'watchBalance': true,
                'watchFundingRate': true,
                'watchFundingRates': false,
                'watchMarkPrice': true,
                'watchIndexPrice': true,
                'watchPositions': true,
                'watchContractInfo': true,
                'watchEventContractInfo': true,
                'watchSwapEvent': true,
                'setPersonalFilters': true,
                'unWatchMarkPrice': true,
                'unWatchIndexPrice': true,
                'unWatchContractInfo': true,
                'unWatchEventContractInfo': true,
                'watchMyTrades': true,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchBidsAsks': true,
                'watchTrades': true,
                'watchTradesForSymbols': false,
                'unWatchFundingRate': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchBidsAsks': true,
                'unWatchOHLCV': true,
                'unWatchOrderBook': true,
                'unWatchTrades': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'spot': 'wss://wbs.bydfi.com/ws',
                        'swap': 'wss://futures.bydfi.com/edge',
                    },
                },
            },
            'options': {
                'listenKeyRefreshRate': 1200000,
                'decompressBinary': false,
                'swapProtobuf': false,
                'swapPrivate': { 'subscribe': true },
                'timeframes': {
                    '1m': 'Min1',
                    '5m': 'Min5',
                    '15m': 'Min15',
                    '30m': 'Min30',
                    '1h': 'Min60',
                    '4h': 'Hour4',
                    '8h': 'Hour8',
                    '1d': 'Day1',
                    '1w': 'Week1',
                    '1M': 'Month1',
                },
                'watchOrderBook': {
                    'snapshotMaxRetries': 3,
                },
                'listenKey': undefined,
            },
            'streaming': {
                'ping': this.ping,
                'keepAlive': 15000,
            },
            'exceptions': {
            },
        });
    }

    getWsUrl (type: string): string {
        const api = this.safeDict (this.urls, 'api');
        const urls = this.safeDict (api, 'ws');
        const url = this.safeString (urls, type, '');
        if ((type === 'swap') && this.safeBool (this.options, 'swapProtobuf', false)) {
            return url + '?Trans-Protocol=Protobuf';
        }
        return url;
    }

    getSpotQuoteChannel (method: string, market: Market, params: Dict): string {
        const id = this.safeString (market, 'id', '');
        const [ name, paramsName ] = this.handleOptionStringAndParams (params, method, 'name', 'bookTicker');
        if ((method === 'watchTicker') && (name === 'miniTicker')) {
            const [ timezone ] = this.handleOptionStringAndParams (paramsName, method, 'timezone', 'UTC+8');
            return 'spot@public.miniTicker.v3.api.pb@' + id + '@' + timezone;
        }
        if (name === 'bookTickerBatch') {
            return 'spot@public.bookTicker.batch.v3.api.pb@' + id;
        }
        const [ frequency ] = this.handleOptionStringAndParams (paramsName, method, 'frequency', '100ms');
        return 'spot@public.aggre.bookTicker.v3.api.pb@' + frequency + '@' + id;
    }

    // Each caller has its own waiter, even when two methods share a wire subscription.
    async subscribeSpotQuotes (prefix: string, channels: List, params: Dict): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Returns a single ticker or a symbol-indexed ticker map.
        const url = this.getWsUrl ('spot');
        const client = this.client (url);
        const subscriptions = Object.keys (client.subscriptions); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Inspect active consumers on this connection.
        const hashes: string[] = [];
        const topics: string[] = [];
        const hashPrefix = this.safeString ([ prefix ], 0, '');
        for (let i = 0; i < channels.length; i++) {
            const channel = this.safeString (channels, i, '');
            hashes.push (hashPrefix + channel);
            let active = false;
            for (let j = 0; j < subscriptions.length; j++) {
                const hash = this.safeString (subscriptions, j, '');
                if (hash.endsWith (':' + channel)) {
                    active = true;
                    break;
                }
            }
            if (!active) {
                topics.push (channel);
            }
        }
        let request: NullableDict = undefined;
        const topicsLength = topics.length;
        if (topicsLength > 0) {
            request = this.extend ({ 'method': 'SUBSCRIPTION', 'params': topics }, params);
        }
        const subscription: Dict = {};
        return await this.watchMultiple (url, hashes, request, hashes, subscription);
    }

    async unsubscribeSpotChannels (prefix: string, channels: List, params: Dict): Promise<void> {
        const client = this.client (this.getWsUrl ('spot'));
        const subscriptions = Object.keys (client.subscriptions); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Inspect active consumers on this connection.
        const topics: string[] = [];
        const hashPrefix = this.safeString ([ prefix ], 0, '');
        for (let i = 0; i < channels.length; i++) {
            const channel = this.safeString (channels, i, '');
            const key = hashPrefix + channel;
            let shared = false;
            for (let j = 0; j < subscriptions.length; j++) {
                const hash = this.safeString (subscriptions, j, '');
                if ((hash !== key) && hash.endsWith (':' + channel)) {
                    shared = true;
                    break;
                }
            }
            if (!shared) {
                topics.push (channel);
            }
        }
        const topicsLength = topics.length;
        if (topicsLength > 0) {
            const request: Dict = { 'method': 'UNSUBSCRIPTION', 'params': topics };
            await client.send (this.extend (request, params));
        }
        for (let i = 0; i < channels.length; i++) {
            const channel = this.safeString (channels, i, '');
            const key = hashPrefix + channel;
            const unsubscribe = 'unsubscribe:' + key;
            this.cleanUnsubscription (client, key, unsubscribe);
            if (hashPrefix === 'bidask:') {
                delete this.bidsasks[channel]; // eslint-disable-line ccxt-safe/no-write-through -- Clear only the requested stream.
            }
        }
    }

    getSpotTickersPrefix (symbols: Strings): string {
        if (symbols === undefined) {
            return 'tickers::';
        }
        // the same symbols in another order must map to the same subscription
        const sorted: string[] = this.sort (symbols);
        let key = '';
        for (let i = 0; i < sorted.length; i++) {
            if (i > 0) {
                key = key + ',';
            }
            key = key + this.safeString (sorted, i, '');
        }
        return 'tickers:' + key + ':';
    }

    /**
     * @method
     * @name bydfi#watchTicker
     * @description watch the best spot bid and ask or the swap ticker for one symbol
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streams // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/get-a-single-ticker // swap
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/miniticker // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streamsbatch-aggregation // spot
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.name] spot stream: bookTicker (default), bookTickerBatch or miniTicker
     * @param {string} [params.timezone] spot MiniTicker timezone, defaults to UTC+8
     * @param {string} [params.frequency] spot bookTicker interval, 100ms (default) or 10ms
     * @returns {object} [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'ticker:' + market['symbol'];
        if (this.safeBool (market, 'spot', false)) {
            const topic = this.getSpotQuoteChannel ('watchTicker', market, params);
            const query = this.omit (params, [ 'name', 'frequency', 'timezone' ]);
            return await this.subscribeSpotQuotes ('ticker:', [ topic ], query) as Ticker;
        } else {
            const channel = 'sub.ticker';
            const requestParams: Dict = {
                'symbol': market['id'],
            };
            return await this.watchSwapPublic (channel, messageHash, requestParams, params) as Ticker;
        }
    }

    handleSpotQuote (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel', '');
        const batch = this.safeDict (message, 'publicBookTickerBatch');
        let quote = message;
        if (batch !== undefined) {
            const items = this.safeList (batch, 'items', []);
            const size = items.length;
            if (size === 0) {
                return;
            }
            const last = this.safeDict (items, size - 1);
            quote = this.extend (message, { 'publicAggreBookTicker': last });
        }
        // keep every quote of the original batch in info
        const ticker: Ticker = this.extend (this.parseWsBidAsk (quote), { 'info': message });
        const bidAskHash = 'bidask:' + channel;
        if (bidAskHash in client.subscriptions) { // eslint-disable-line ccxt-safe/no-write-through -- Cache only subscribed bid/ask streams.
            this.bidsasks[channel] = ticker; // eslint-disable-line ccxt-safe/no-write-through -- The channel includes the frequency and market.
            client.resolve (ticker, bidAskHash);
        }
        const tickerHash = 'ticker:' + channel;
        if (!this.isSubscribed (client, tickerHash)) {
            return;
        }
        let result: Ticker = ticker;
        if (batch === undefined) {
            const data = this.safeDict (message, 'publicAggreBookTicker');
            result = this.extend (ticker, { 'info': data });
        }
        const symbol = this.safeString (result, 'symbol');
        if (symbol !== undefined) {
            this.tickers[symbol] = result; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        }
        client.resolve (result, tickerHash);
    }

    parseSpotMiniTicker (data: Dict, timestamp: Int): Ticker {
        const id = this.safeString (data, 'symbol');
        const market = this.safeMarket (id, undefined, undefined, 'spot');
        const rate = this.safeString2 (data, 'zonedRate', 'rate');
        return this.safeTicker ({
            'info': data,
            'symbol': this.safeString (market, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'last': this.safeString (data, 'price'),
            'high': this.safeString (data, 'high'),
            'low': this.safeString (data, 'low'),
            'baseVolume': this.safeString (data, 'quantity'),
            'quoteVolume': this.safeString (data, 'volume'),
            'percentage': Precise.stringMul (rate, '100'),
        }, market);
    }

    handleSpotMiniTickers (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel', '');
        const timestamp = this.safeInteger (message, 'sendTime');
        const single = this.safeDict (message, 'publicMiniTicker');
        if (single !== undefined) {
            const singleHash = 'ticker:' + channel;
            if (!this.isSubscribed (client, singleHash)) {
                return;
            }
            const singleTicker = this.extend ({}, this.parseSpotMiniTicker (single, timestamp));
            const singleSymbol = this.safeString (singleTicker, 'symbol');
            if (singleSymbol !== undefined) {
                this.tickers[singleSymbol] = singleTicker; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
            }
            client.resolve (singleTicker, singleHash);
            return;
        }
        const batch = this.safeDict (message, 'publicMiniTickers');
        const items = this.safeList (batch, 'items', []);
        const updates: Dict = {};
        for (let i = 0; i < items.length; i++) {
            const item = this.safeDict (items, i, {});
            const ticker = this.extend ({}, this.parseSpotMiniTicker (item, timestamp));
            const symbol = this.safeString (ticker, 'symbol', '');
            updates[symbol] = ticker;
        }
        const hashes = Object.keys (client.subscriptions); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Match the requested timezone and symbol list.
        for (let i = 0; i < hashes.length; i++) {
            const hash = this.safeString (hashes, i, '');
            if (hash.startsWith ('tickers:') && hash.endsWith (':' + channel)) {
                const subscription = this.safeDict (client.subscriptions, hash);
                const requested = this.safeString (hash.split (':'), 1, '');
                let selected: Dict = updates;
                if (requested !== '') {
                    selected = this.filterByArray (updates, 'symbol', requested.split (','));
                }
                const messageHash = 'tickers:' + requested + ':' + channel;
                if (!this.isEmpty (selected)) {
                    if (this.newUpdates) {
                        client.resolve (selected, messageHash);
                    } else {
                        const cached = this.safeDict (subscription, 'tickers', {});
                        const tickers = this.extend (cached, selected);
                        client.subscriptions[hash] = this.extend (subscription, { 'tickers': tickers }); // eslint-disable-line ccxt-safe/no-write-through -- Keep caches separate by timezone and symbol list.
                        client.resolve (tickers, messageHash);
                    }
                }
            }
        }
    }

    handleTicker (client: Client, message: Dict): void {
        const rawTicker = this.safeDictN (message, [ 'd', 'data', 'publicAggreBookTicker' ]);
        const marketId = this.safeString2 (message, 's', 'symbol');
        const timestamp = this.safeInteger2 (message, 't', 'sendTime');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        let ticker: Ticker;
        const messageHash = 'ticker:' + symbol;
        if (this.safeBool (market, 'spot', false)) {
            this.handleBidAsk (client, message);
            if (!this.isSubscribed (client, messageHash)) {
                // the spot book ticker channel also feeds watchBidsAsks, and one push can still arrive after unsubscribing
                return;
            }
            ticker = this.parseWsTicker (this.safeDictN (message, [ 'd', 'data', 'publicAggreBookTicker' ], {}), market);
            ticker['timestamp'] = timestamp; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
            ticker['datetime'] = this.iso8601 (timestamp); // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        } else if (rawTicker !== undefined) {
            ticker = this.parseTicker (this.extend ({}, rawTicker), market);
        } else {
            return;
        }
        this.tickers[symbol] = ticker; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        client.resolve (ticker, messageHash);
    }

    /**
     * @ignore
     * @description true while the client still has a subscription for the message hash, used to drop pushes that arrive after unsubscribing
     */
    isSubscribed (client: Client, messageHash: string): boolean {
        return (messageHash in client.subscriptions); // eslint-disable-line ccxt-safe/no-write-through -- Read the native client subscriptions.
    }

    /**
     * @method
     * @name bydfi#watchTickers
     * @description watch spot MiniTickers or swap tickers
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/tickers
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/minitickers // spot
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.timezone] spot MiniTickers timezone, defaults to UTC+8
     * @returns {object} [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined);
        const messageHashes: List = [];
        const firstSymbol = this.safeString (symbolsNormalized, 0);
        let market: Market = undefined;
        if (firstSymbol !== undefined) {
            market = this.market (firstSymbol);
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchTickers', market, params);
        const isSpot = (type === 'spot');
        const url = (isSpot) ? this.getWsUrl ('spot') : this.getWsUrl ('swap');
        const request: Dict = {};
        if (isSpot) {
            const [ timezone, query ] = this.handleOptionStringAndParams (paramsMarketType, 'watchTickers', 'timezone', 'UTC+8');
            const channel = 'spot@public.miniTickers.v3.api.pb@' + timezone;
            const prefix = this.getSpotTickersPrefix (symbolsNormalized);
            return await this.subscribeSpotQuotes (prefix, [ channel ], query) as Tickers;
        } else {
            request['method'] = 'sub.tickers';
            request['params'] = {};
            messageHashes.push ('ticker');
        }
        await this.watchMultiple (url, messageHashes, this.extend (request, paramsMarketType), messageHashes);
        return this.filterByArray (this.tickers, 'symbol', symbolsNormalized);
    }

    handleTickers (client: Client, message: Dict): void {
        const data: Dict[] = this.safeList2 (message, 'data', 'd', []);
        const channel = this.safeString (message, 'c', '');
        const marketId = this.safeString (message, 's');
        const market = this.safeMarket (marketId);
        const channelStartsWithSpot = channel.startsWith ('spot');
        const marketIdIsUndefined = marketId === undefined;
        const isSpot = marketIdIsUndefined ? channelStartsWithSpot : market['spot'];
        const spotPrefix = 'spot:';
        let messageHashPrefix: Str = '';
        if (isSpot === true) {
            messageHashPrefix = spotPrefix;
        }
        const topic = messageHashPrefix + 'ticker';
        const result: List = [];
        for (let i = 0; i < data.length; i++) {
            const entry = this.safeDict (data, i, {});
            let ticker: Ticker;
            if (isSpot === true) {
                ticker = this.parseWsTicker (entry, market);
            } else {
                ticker = this.parseTicker (this.safeDict (data, i, {}));
            }
            const symbol = this.safeString (ticker, 'symbol');
            if (symbol !== undefined) {
                this.tickers[symbol] = ticker; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
            }
            result.push (ticker);
            const messageHash = 'ticker:' + this.safeString (ticker, 'symbol', '');
            client.resolve (ticker, messageHash);
        }
        client.resolve (result, topic);
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 's');
        const timestamp = this.safeInteger (ticker, 't');
        const price = this.safeString (ticker, 'p');
        return this.safeTicker ({
            'info': ticker,
            'symbol': this.safeSymbol (marketId, market),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'open': undefined,
            'high': this.safeNumber (ticker, 'h'),
            'low': this.safeNumber (ticker, 'l'),
            'close': price,
            'last': price,
            'bid': this.safeNumber2 (ticker, 'b', 'bidPrice'),
            'bidVolume': this.safeNumber2 (ticker, 'B', 'bidQuantity'),
            'ask': this.safeNumber2 (ticker, 'a', 'askPrice'),
            'askVolume': this.safeNumber2 (ticker, 'A', 'askQuantity'),
            'vwap': undefined,
            'previousClose': undefined,
            'change': undefined,
            'percentage': this.safeNumber (ticker, 'tr'),
            'average': undefined,
            'baseVolume': this.safeNumber (ticker, 'v'),
            'quoteVolume': this.safeNumber (ticker, 'q'),
        }, market);
    }

    /**
     * @method
     * @name bydfi#watchBidsAsks
     * @description watch the best bids and asks for multiple spot symbols
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streams
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streamsbatch-aggregation // spot
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.name] spot stream: bookTicker (default) or bookTickerBatch
     * @param {string} [params.frequency] bookTicker interval, 100ms (default) or 10ms
     * @returns {object} [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true, false, true);
        if (symbolsNormalized === undefined) {
            throw new ArgumentsRequired (this.id + ' watchBidsAsks required symbols argument');
        }
        const symbolsLength = symbolsNormalized.length;
        if (symbolsLength > 30) {
            throw new BadRequest (this.id + ' watchBidsAsks() supports at most 30 spot subscriptions per connection');
        }
        let firstMarket: Market = undefined;
        if (symbolsLength > 0) {
            firstMarket = this.market (symbolsNormalized[0]);
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBidsAsks', firstMarket, params);
        const isSpot = marketType === 'spot';
        if (!isSpot) {
            throw new NotSupported (this.id + ' watchBidsAsks only support spot market');
        }
        const channels: string[] = [];
        for (let i = 0; i < symbolsLength; i++) {
            const market = this.market (symbolsNormalized[i]);
            channels.push (this.getSpotQuoteChannel ('watchBidsAsks', market, paramsMarketType));
        }
        const query = this.omit (paramsMarketType, [ 'name', 'frequency', 'timezone' ]);
        const ticker = await this.subscribeSpotQuotes ('bidask:', channels, query);
        if (this.newUpdates) {
            const tickers: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                tickers[tickerSymbol] = ticker;
            }
            return tickers;
        }
        const cached: Dict = {};
        for (let i = 0; i < symbolsLength; i++) {
            const channel = this.safeString (channels, i, '');
            if (channel in this.bidsasks) { // eslint-disable-line ccxt-safe/no-write-through -- Read only this frequency's quotes.
                const symbol = this.safeString (symbolsNormalized, i, '');
                cached[symbol] = this.bidsasks[channel]; // eslint-disable-line ccxt-safe/no-raw-index -- Preserve the native ticker type.
            }
        }
        return cached;
    }

    handleBidAsk (client: Client, message: Dict): void {
        const parsedTicker = this.parseWsBidAsk (message);
        const symbol = this.safeString (parsedTicker, 'symbol');
        if (symbol === undefined) {
            return;
        }
        const messageHash = 'bidask:' + symbol;
        if (!this.isSubscribed (client, messageHash)) {
            return;
        }
        this.bidsasks[symbol] = parsedTicker; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        client.resolve (parsedTicker, messageHash);
    }

    parseWsBidAsk (ticker: Dict, market: Market = undefined): Ticker {
        const data = this.safeDictN (ticker, [ 'd', 'data', 'publicAggreBookTicker' ]);
        const marketId = this.safeString2 (ticker, 's', 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger2 (ticker, 't', 'sendTime');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'ask': this.safeNumber2 (data, 'a', 'askPrice'),
            'askVolume': this.safeNumber2 (data, 'A', 'askQuantity'),
            'bid': this.safeNumber2 (data, 'b', 'bidPrice'),
            'bidVolume': this.safeNumber2 (data, 'B', 'bidQuantity'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @ignore
     */
    async watchSpotPublic (channel: string, messageHash: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- The channel determines the ticker, account or cache type.
        const unsubscribed = this.safeBool (params, 'unsubscribed', false);
        const paramsOmitted: Dict = this.omit (params, [ 'unsubscribed' ]);
        const url = this.getWsUrl ('spot');
        let method: Str = 'SUBSCRIPTION';
        if (unsubscribed) {
            method = 'UNSUBSCRIPTION';
        }
        const request: Dict = {
            'method': method,
            'params': [ channel ],
        };
        const subscription: Dict = {
            'channel': channel,
        };
        return await this.watch (url, messageHash, this.extend (request, paramsOmitted), messageHash, subscription);
    }

    /**
     * @ignore
     */
    async watchSpotPrivate (channel: string, messageHash: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- The channel determines the ticker, account or cache type.
        this.checkRequiredCredentials ();
        const listenKey = await this.authenticate (channel);
        const wsUrl = this.getWsUrl ('spot');
        if ((wsUrl === undefined) || (listenKey === undefined)) {
            throw new ExchangeError (this.id + ' watchSpotPrivate() requires a spot websocket url and a listen key');
        }
        const url = wsUrl + '?listenKey=' + listenKey;
        const request: Dict = {
            'method': 'SUBSCRIPTION',
            'params': [ channel ],
        };
        return await this.watch (url, messageHash, this.extend (request, params), channel);
    }

    /**
     * @ignore
     */
    async watchSwapPublic (channel: string, messageHash: string, requestParams: Dict, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- The channel determines the ticker, account or cache type.
        const url = this.getWsUrl ('swap');
        const request: Dict = {
            'method': channel,
            'param': requestParams,
        };
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash);
    }

    /**
     * @ignore
     */
    getSwapLoginRequest (subscribe: boolean, params: Dict): Dict {
        this.checkRequiredCredentials ();
        const timestamp = this.milliseconds ().toString ();
        const payload = this.apiKey + timestamp;
        const signature = this.hmac (this.encode (payload), this.encode (this.secret), sha256);
        const credentials: Dict = {
            'apiKey': this.apiKey,
            'signature': signature,
            'reqTime': timestamp,
        };
        if (subscribe === false) {
            credentials['subscribe'] = false;
        }
        return this.extend ({ 'method': 'login', 'param': credentials }, params);
    }

    async authenticateSwap (params: Dict): Promise<void> {
        const url = this.getWsUrl ('swap');
        const client = this.client (url);
        // A pending login subscription is not an authentication acknowledgement.
        if (!('swapAuthenticated' in client.subscriptions)) { // eslint-disable-line ccxt-safe/no-write-through -- Use the native connection's subscription lookup.
            const request = this.getSwapLoginRequest (false, params);
            await this.watch (url, 'swapLogin', request, 'login');
        }
    }

    /**
     * @method
     * @name bydfi#setPersonalFilters
     * @description Replace the futures connection's private filters. An empty list restores all pushes.
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/subscription-filtering
     * @param {object[]} filters filter names with optional rules containing contract IDs. Omit rules for asset and adl.level.
     * @returns {object} the configuration sent to the server
     */
    async setPersonalFilters (filters: List): Promise<Dict> {
        await this.authenticateSwap ({});
        const client = this.client (this.getWsUrl ('swap'));
        const config: Dict = { 'filters': filters };
        const request: Dict = { 'method': 'personal.filter', 'param': config };
        await client.send (request);
        // Reapply the last sent configuration once on a new connection.
        client.subscriptions['personal.filter'] = true; // eslint-disable-line ccxt-safe/no-write-through -- The current connection already has this subscription.
        this.options['swapPrivate'] = config; // eslint-disable-line ccxt-safe/no-write-through -- Retain the requested filters across reconnects.
        return config;
    }

    async watchSwapPrivate (messageHash: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- The channel determines the ticker, account or cache type.
        const url = this.getWsUrl ('swap');
        const config = this.safeDict (this.options, 'swapPrivate', {});
        const filters = this.safeList (config, 'filters');
        if (filters !== undefined) {
            await this.authenticateSwap (params);
            const request: Dict = {
                'method': 'personal.filter',
                'param': { 'filters': filters },
            };
            // All private consumers share one filter set. Register the waiter before sending.
            return await this.watch (url, messageHash, request, 'personal.filter');
        }
        const subscribe = this.safeBool (config, 'subscribe', true) === true;
        const login = this.getSwapLoginRequest (subscribe, params);
        return await this.watch (url, messageHash, login, 'login');
    }

    override async watchMarkPrice (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const marketId = this.safeString (market, 'id', '');
        const message = await this.watchSwapPublic ('sub.fair.price', 'fairPrice:' + marketId, { 'symbol': marketId }, params);
        return this.parseSwapPrice (message, market, 'markPrice');
    }

    getSwapIndexId (market: Market): string {
        if (this.safeBool (market, 'inverse', false)) {
            return this.safeString (market, 'baseId', '') + '_USDT';
        }
        return this.safeString (market, 'id', '');
    }

    async watchIndexPrice (symbol: string): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (this.safeString ([ symbol ], 0));
        const marketId = this.getSwapIndexId (market);
        const messageHash = 'indexPrice:' + marketId;
        const client = this.client (this.getWsUrl ('swap'));
        // Linear and inverse markets can share one index subscription.
        const key = messageHash + ':' + this.safeString (market, 'symbol', '');
        client.subscriptions[key] = true; // eslint-disable-line ccxt-safe/no-write-through -- Track each consumer on this connection.
        const message = await this.watchSwapPublic ('sub.index.price', messageHash, { 'symbol': marketId });
        return this.extend ({}, this.parseSwapPrice (message, market, 'indexPrice'));
    }

    parseSwapPrice (message: Dict, market: Market, priceKey: string): Ticker {
        const data = this.safeDict (message, 'data');
        const timestamp = this.safeInteger (message, 'ts');
        const ticker: Dict = {
            'symbol': this.safeString (market, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': data,
        };
        ticker[priceKey] = this.safeString (data, 'price');
        return this.safeTicker (ticker, market);
    }

    async watchContractInfo (params: Dict = {}): Promise<Dict> {
        const request = this.extend ({ 'method': 'sub.contract' }, params);
        return await this.watch (this.getWsUrl ('swap'), 'contract', request, 'contract');
    }

    async watchEventContractInfo (params: Dict = {}): Promise<Dict> {
        const request = this.extend ({ 'method': 'sub.event.contract' }, params);
        return await this.watch (this.getWsUrl ('swap'), 'event.contract', request, 'event.contract');
    }

    override async unWatchMarkPrice (symbol: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const marketId = this.safeString (market, 'id', '');
        const hash = 'unsubscribe:fairPrice:' + marketId;
        const request: Dict = {
            'method': 'unsub.fair.price',
            'param': { 'symbol': marketId },
        };
        const url = this.getWsUrl ('swap');
        const client = this.client (url);
        await client.send (this.extend (request, params));
        const subscription = 'fairPrice:' + marketId;
        this.cleanUnsubscription (client, subscription, hash);
        return undefined;
    }

    async unWatchIndexPrice (symbol: string): Promise<void> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (this.safeString ([ symbol ], 0));
        const marketId = this.getSwapIndexId (market);
        const client = this.client (this.getWsUrl ('swap'));
        const prefix = 'indexPrice:' + marketId + ':';
        const key = prefix + this.safeString (market, 'symbol', '');
        delete client.subscriptions[key]; // eslint-disable-line ccxt-safe/no-write-through -- Release only this market's index subscription.
        const subscriptions = Object.keys (client.subscriptions); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Inspect the live subscription keys.
        for (let i = 0; i < subscriptions.length; i++) {
            const subscription = this.safeString (subscriptions, i, '');
            if (subscription.indexOf (prefix) === 0) {
                return;
            }
        }
        const hash = 'unsubscribe:indexPrice:' + marketId;
        const request: Dict = {
            'method': 'unsub.index.price',
            'param': { 'symbol': marketId },
        };
        await client.send (request);
        const subscriptionHash = 'indexPrice:' + marketId;
        this.cleanUnsubscription (client, subscriptionHash, hash);
    }

    async unWatchContractInfo (params: Dict = {}): Promise<void> {
        const hash = 'unsubscribe:contract';
        const url = this.getWsUrl ('swap');
        const client = this.client (url);
        const request = this.extend ({ 'method': 'unsub.contract' }, params);
        await client.send (request);
        this.cleanUnsubscription (client, 'contract', hash);
    }

    async unWatchEventContractInfo (params: Dict = {}): Promise<void> {
        const hash = 'unsubscribe:event.contract';
        const url = this.getWsUrl ('swap');
        const client = this.client (url);
        const request = this.extend ({ 'method': 'unsub.event.contract' }, params);
        await client.send (request);
        this.cleanUnsubscription (client, 'event.contract', hash);
    }

    async unsubscribeSwapStepDepth (market: Market, params: Dict): Promise<void> {
        const step = this.safeString (params, 'step', '');
        const url = this.getWsUrl ('swap');
        const client = this.client (url);
        const marketId = this.safeString (market, 'id', '');
        const hash = 'depthStep:' + marketId;
        const subscription = this.safeDict (client.subscriptions, hash);
        const activeStep = this.safeString (subscription, 'step');
        if ((activeStep !== undefined) && (activeStep !== step)) {
            throw new BadRequest (this.id + ' unWatchOrderBook() step ' + step + ' does not match the subscribed step ' + activeStep);
        }
        if (activeStep === step) {
            const unsubscribe = 'unsubscribe:depthStep:' + marketId;
            const request: Dict = {
                'method': 'unsub.depth.step',
                'param': { 'symbol': marketId, 'step': step },
            };
            await client.send (this.extend (request, this.omit (params, 'step')));
            this.cleanUnsubscription (client, hash, unsubscribe);
        }
    }

    async subscribeSwapStepDepth (market: Market, limit: Int, params: Dict): Promise<WsOrderBook> {
        const step = this.safeString (params, 'step', '');
        // the exchange does not answer an invalid step, the subscription would never resolve
        const stepNumber = this.safeNumber (params, 'step');
        if ((stepNumber === undefined) || (stepNumber <= 0)) {
            throw new BadRequest (this.id + ' watchOrderBook() step must be a positive number');
        }
        const url = this.getWsUrl ('swap');
        const client = this.client (url);
        const marketId = this.safeString (market, 'id', '');
        const hash = 'depthStep:' + marketId;
        const previous = this.safeDict (client.subscriptions, hash);
        // The server replaces the previous step and does not echo it in snapshots.
        const previousStep = this.safeString (previous, 'step', '');
        if ((previousStep !== '') && (previousStep !== step)) {
            const unsubscribe = 'unsubscribe:' + hash;
            this.cleanUnsubscription (client, hash, unsubscribe);
        }
        const request: Dict = {
            'method': 'sub.depth.step',
            'param': {
                'symbol': marketId,
                'step': step,
            },
        };
        return await this.watch (url, hash, this.extend (request, this.omit (params, 'step')), hash, { 'step': step, 'limit': limit });
    }

    handleSwapStepDepth (client: Client, message: Dict): void {
        const marketId = this.safeString (message, 'symbol', '');
        const data = this.safeDict (message, 'data', {});
        const timestamp = this.safeInteger (message, 'ts', this.safeInteger (data, 'ct'));
        const subscription = this.safeDict (client.subscriptions, 'depthStep:' + marketId);
        const limit = this.safeInteger (subscription, 'limit', 25);
        const snapshot: Dict = { 'symbol': this.safeSymbol (marketId, undefined, undefined, 'swap') };
        const book: WsOrderBook = this.countedOrderBook (snapshot, limit);
        const delta: Dict = this.extend (data, { 'timestamp': timestamp });
        this.handleBookDelta (book, delta);
        client.resolve (book, 'depthStep:' + marketId);
    }

    /**
     * @method
     * @name bydfi#watchOHLCV
     * @description watch OHLCV updates
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/k-line-streams // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/k-line-data // swap
     * @param {string} symbol unified market symbol
     * @param {string} [timeframe] length of each candle
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {int[][]} timestamp, open, high, low, close and volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue = this.safeString (market, 'symbol', '');
        const timeframes = this.safeDict (this.options, 'timeframes', {});
        const timeframeId = this.safeString (timeframes, timeframe);
        if (timeframeId === undefined) {
            throw new NotSupported (this.id + ' watchOHLCV() does not support the ' + timeframe + ' timeframe');
        }
        const messageHash = 'candles:' + symbolValue + ':' + timeframe;
        // eslint-disable-next-line ccxt-safe/no-untyped, ccxt-safe/one-shape -- The transpiler infers the native cache from both subscriptions.
        let ohlcv: any = undefined;
        if (this.safeBool (market, 'spot', false)) {
            const spotTimeframeId: string = this.safeString (timeframes, timeframe, '');
            const spotChannel = 'spot@public.kline.v3.api.pb@' + this.safeString (market, 'id', '') + '@' + spotTimeframeId;
            ohlcv = await this.watchSpotPublic (spotChannel, messageHash, params);
        } else {
            const channel = 'sub.kline';
            const requestParams: Dict = {
                'symbol': market['id'],
                'interval': timeframeId,
            };
            ohlcv = await this.watchSwapPublic (channel, messageHash, requestParams, params);
        }
        ohlcv = this.requireValue (ohlcv, 'watchOHLCV() ohlcv is required');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    handleOHLCV (client: Client, message: Dict): void {
        let parsed: Dict;
        let market: Market = undefined;
        let timeframe: Str = undefined;
        const spotKline = this.safeDict (message, 'publicSpotKline');
        if (spotKline !== undefined) {
            market = this.safeMarket (this.symbol (this.safeString (message, 'symbol')));
            const data = spotKline;
            const timeframeId = this.safeString (data, 'interval');
            timeframe = this.findTimeframe (timeframeId, this.safeDict (this.options, 'timeframes'));
            parsed = this.parseWsOHLCV (data, market);
        } else {
            const d = this.safeDictN (message, [ 'd', 'data' ], {});
            const rawOhlcv = this.safeDict (d, 'k', d);
            const timeframeId = this.safeString2 (rawOhlcv, 'i', 'interval');
            const timeframes = this.safeDict (this.options, 'timeframes', {});
            timeframe = this.findTimeframe (timeframeId, timeframes);
            const marketId = this.safeString2 (message, 's', 'symbol');
            market = this.safeMarket (marketId);
            parsed = this.parseWsOHLCV (rawOhlcv, market);
        }
        if (timeframe === undefined) {
            return;
        }
        const symbol = this.safeString (market, 'symbol', '');
        const messageHash = 'candles:' + symbol + ':' + timeframe;
        if (!this.isSubscribed (client, messageHash)) {
            // one push can still arrive after unsubscribing, it must not recreate the cleaned cache
            return;
        }
        this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {}); // eslint-disable-line ccxt-safe/no-write-through -- Preserve the per-symbol cache type in Java.
        let stored = this.safeValue (this.safeDict (this.ohlcvs, symbol), timeframe); // eslint-disable-line ccxt-safe/no-safe-value -- Keep the native ArrayCacheByTimestamp instance.
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            stored = new ArrayCacheByTimestamp (limit);
            if (timeframe !== undefined) {
                this.ohlcvs[symbol][timeframe] = stored; // eslint-disable-line ccxt-safe/no-write-through, ccxt-safe/no-raw-index -- Let the transpiler handle nested caches directly.
            }
        }
        stored.append (parsed);
        client.resolve (stored, messageHash);
    }

    override parseWsOHLCV (ohlcv: any, market: Market = undefined): OHLCV { // eslint-disable-line ccxt-safe/no-untyped -- The PHP base method accepts mixed input.
        let volume = this.safeNumber2 (ohlcv, 'v', 'volume');
        if ((market !== undefined) && (!this.safeBool (market, 'spot', false)) && (volume === undefined)) {
            volume = this.safeNumber2 (ohlcv, 'q', 'v');
        }
        return [
            this.safeTimestamp2 (ohlcv, 't', 'windowStart'),
            this.safeNumber2 (ohlcv, 'o', 'openingPrice'),
            this.safeNumber2 (ohlcv, 'h', 'highestPrice'),
            this.safeNumber2 (ohlcv, 'l', 'lowestPrice'),
            this.safeNumber2 (ohlcv, 'c', 'closingPrice'),
            volume,
        ];
    }

    /**
     * @method
     * @name bydfi#watchOrderBook
     * @description maintain a local order book from a snapshot and sequential updates
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/diffdepth-stream // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/how-to-properly-maintain-a-local-copy-of-the-order-book // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/order-book-depth // swap
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/incremental-order-book-maintenance-mechanism // swap
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/partial-book-depth-streams // spot
     * @param {string} symbol unified market symbol
     * @param {int} [limit] reserved for the unified API, the exchange determines the snapshot depth
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.frequency] spot order book update interval, defaults to 100ms
     * @param {string} [params.step] step size for complete swap depth snapshots
     * @param {int} [params.levels] spot snapshot depth, 5, 10 or 20 instead of incremental updates
     * @returns {object} [order-book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'orderbook:' + this.safeString (market, 'symbol', '');
        if (this.safeBool (market, 'spot', false)) {
            const levels = this.safeString (params, 'levels');
            const paramsLevels = this.omit (params, 'levels');
            const [ frequency, paramsFrequency ] = this.handleOptionStringAndParams (paramsLevels, 'watchOrderBook', 'frequency', '100ms');
            if (levels !== undefined) {
                if ((levels !== '5') && (levels !== '10') && (levels !== '20')) {
                    throw new BadRequest (this.id + ' watchOrderBook() levels must be 5, 10 or 20');
                }
                const topic = 'spot@public.limit.depth.v3.api.pb@' + this.safeString (market, 'id', '') + '@' + levels;
                const snapshot: WsOrderBook = await this.watchSpotPublic (topic, 'levels:' + topic, paramsFrequency);
                return this.limitOrderBook (snapshot, limit);
            }
            if ((frequency !== '10ms') && (frequency !== '100ms')) {
                throw new BadRequest (this.id + ' watchOrderBook() frequency must be 10ms or 100ms');
            }
            const spotChannel = 'spot@public.aggre.depth.v3.api.pb@' + frequency + '@' + this.safeString (market, 'id', '');
            const spotOrderbook: WsOrderBook = await this.watchSpotPublic (spotChannel, messageHash, paramsFrequency);
            return this.limitOrderBook (spotOrderbook, limit);
        } else {
            const step = this.safeString (params, 'step');
            if (step !== undefined) {
                const snapshot: WsOrderBook = await this.subscribeSwapStepDepth (market, limit, params);
                return this.limitOrderBook (snapshot, limit);
            }
            const channel = 'sub.depth';
            const requestParams: Dict = {
                'symbol': market['id'],
            };
            const orderbook: WsOrderBook = await this.watchSwapPublic (channel, messageHash, requestParams, params);
            return this.limitOrderBook (orderbook, limit);
        }
    }

    /**
     * @ignore
     * @description whether another spot ticker stream of the market is still subscribed on the connection
     */
    isSpotTickerStillWatched (client: Client, marketId: string): boolean {
        const remaining = Object.keys (client.subscriptions); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Inspect active consumers on this connection.
        for (let i = 0; i < remaining.length; i++) {
            const hash = remaining[i];
            if (hash.startsWith ('ticker:') && (hash.endsWith ('@' + marketId) || (hash.indexOf ('@' + marketId + '@') >= 0))) {
                return true;
            }
        }
        return false;
    }

    /**
     * @ignore
     * @description the exchange streams a fixed depth, a requested limit is applied to the returned copy
     */
    limitOrderBook (orderbook: OrderBook, limit: Int = undefined): OrderBook {
        if (limit === undefined) {
            return orderbook;
        }
        // copy the levels into plain lists, an existing order book side keeps its own depth
        const sourceBids: List = this.safeList (orderbook, 'bids', []);
        const sourceAsks: List = this.safeList (orderbook, 'asks', []);
        const bids: List = [];
        const asks: List = [];
        for (let i = 0; i < sourceBids.length; i++) {
            if (i < limit) {
                bids.push (sourceBids[i]);
            }
        }
        for (let i = 0; i < sourceAsks.length; i++) {
            if (i < limit) {
                asks.push (sourceAsks[i]);
            }
        }
        const limited: WsOrderBook = this.orderBook ({
            'bids': bids,
            'asks': asks,
            'symbol': this.safeString (orderbook, 'symbol'),
            'timestamp': this.safeInteger (orderbook, 'timestamp'),
            'datetime': this.safeString (orderbook, 'datetime'),
            'nonce': this.safeInteger (orderbook, 'nonce'),
        }, limit);
        return limited;
    }

    handleSpotLimitDepth (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel', '');
        const data = this.safeDict (message, 'publicLimitDepths');
        const symbol = this.safeSymbol (this.safeString (message, 'symbol'), undefined, undefined, 'spot');
        const timestamp = this.safeInteger (message, 'sendTime');
        const snapshot = this.parseOrderBook (data, symbol, timestamp, 'bids', 'asks', 'price', 'quantity');
        snapshot['nonce'] = this.safeInteger (data, 'version'); // eslint-disable-line ccxt-safe/no-write-through -- The snapshot carries its own version.
        client.resolve (this.orderBook (snapshot), 'levels:' + channel);
    }

    handleOrderBookSubscription (client: Client, message: Dict): void {
        const msg = this.safeString (message, 'msg', '');
        const parts = msg.split ('@');
        const partsLength = parts.length;
        const marketId = this.safeString (parts, partsLength - 1);
        const symbol = this.safeSymbol (marketId);
        if (!this.isSubscribed (client, 'orderbook:' + symbol)) {
            // the exchange acknowledges an unsubscription with the same message, it must not recreate the cleaned order book
            return;
        }
        if (!(symbol in this.orderbooks)) { // eslint-disable-line ccxt-safe/no-write-through -- Preserve the native WsOrderBook type.
            this.orderbooks[symbol] = this.orderBook ({}); // eslint-disable-line ccxt-safe/no-write-through -- Update the native WsOrderBook cache.
        }
        const orderbook: WsOrderBook = this.orderbooks[symbol]; // eslint-disable-line ccxt-safe/no-raw-index -- Get the native WsOrderBook instance.
        orderbook['nonce'] = undefined; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        orderbook.cache = [];
    }

    override getCacheIndex (orderbook: NullableDict, cache: List): number {
        const nonce = this.safeInteger (orderbook, 'nonce');
        if (nonce === undefined) {
            return -1;
        }
        for (let i = 0; i < cache.length; i++) {
            const delta = this.safeDict (cache, i);
            let end = this.safeIntegerN (delta, [ 'toVersion', 'end', 'version' ], 0);
            if (end <= nonce) {
                continue;
            }
            const start = this.safeIntegerN (delta, [ 'fromVersion', 'begin', 'version' ], 0);
            if (start > nonce + 1) {
                return -1;
            }
            // The first update may overlap the snapshot. Subsequent ranges must be contiguous.
            const remaining: List = this.arraySlice (cache, i + 1);
            for (let j = 0; j < remaining.length; j++) {
                const next = this.safeDict (remaining, j);
                const nextStart = this.safeIntegerN (next, [ 'fromVersion', 'begin', 'version' ], 0);
                const nextEnd = this.safeIntegerN (next, [ 'toVersion', 'end', 'version' ], 0);
                if (nextEnd <= end) {
                    continue;
                }
                if (nextStart !== end + 1) {
                    return -1;
                }
                end = nextEnd;
            }
            return i;
        }
        return cache.length;
    }

    /**
     * @ignore
     */
    async recoverSwapOrderBook (client: Client, message: Dict): Promise<void> {
        const marketId = this.safeString2 (message, 's', 'symbol');
        const symbol = this.safeSymbol (marketId);
        const messageHash = 'orderbook:' + symbol;
        const book: WsOrderBook = this.orderbooks[symbol]; // eslint-disable-line ccxt-safe/no-raw-index -- Get the native WsOrderBook instance.
        const limit = this.parseToInt (1000);
        let recovered = false;
        try {
            const response = await this.contractPublicGetDepthCommitsSymbolLimit ({ 'symbol': marketId, 'limit': limit });
            const commits = this.sortBy (this.safeList (response, 'data', []), 'version');
            const index = this.parseToInt (this.getCacheIndex ({ 'nonce': this.safeInteger (book, 'nonce') }, commits));
            if (index >= 0) {
                const pendingCommits: List = this.arraySlice (commits, index);
                for (let i = 0; i < pendingCommits.length; i++) {
                    this.handleBookDelta (book, this.safeDict (pendingCommits, i, {}));
                }
                const buffered: List = this.arraySlice (book.cache, 0);
                const offset = this.parseToInt (this.getCacheIndex ({ 'nonce': this.safeInteger (book, 'nonce') }, buffered));
                if (offset >= 0) {
                    for (let j = 0; j < buffered.length; j++) {
                        if (j >= offset) {
                            this.handleBookDelta (book, this.safeDict (buffered, j, {}));
                        }
                    }
                    book.cache = [];
                    client.resolve (book, messageHash);
                    recovered = true;
                }
            }
        } catch (e) {
            recovered = false;
        }
        if (!recovered) {
            this.spawn (this.loadOrderBook, client, messageHash, symbol, limit, {});
        }
    }

    handleOrderBook (client: Client, message: Dict): void {
        const data = this.safeDictN (message, [ 'd', 'data', 'publicAggreDepths' ]);
        const marketId = this.safeString2 (message, 's', 'symbol');
        const symbol = this.safeSymbol (marketId);
        const messageHash = 'orderbook:' + symbol;
        if (!this.isSubscribed (client, messageHash)) {
            // one push can still arrive after unsubscribing, it must not recreate the cleaned order book
            return;
        }
        const spot = this.safeString (data, 'fromVersion') !== undefined;
        if (!(symbol in this.orderbooks)) { // eslint-disable-line ccxt-safe/no-write-through -- Preserve the native WsOrderBook type.
            if (spot) {
                this.orderbooks[symbol] = this.orderBook (); // eslint-disable-line ccxt-safe/no-write-through -- Spot levels contain price and amount.
            } else {
                this.orderbooks[symbol] = this.countedOrderBook (); // eslint-disable-line ccxt-safe/no-write-through -- Update the third column for each swap price level.
            }
        }
        const storedOrderBook: WsOrderBook = this.orderbooks[symbol]; // eslint-disable-line ccxt-safe/no-raw-index -- Get the native WsOrderBook instance.
        const nonce = this.safeInteger (storedOrderBook, 'nonce');
        const delta: Dict = this.extend ({}, data);
        delta['timestamp'] = this.safeInteger2 (message, 'ts', 'sendTime');
        const cache: List = storedOrderBook.cache;
        const cacheLength = cache.length;
        if (cacheLength > 0) {
            storedOrderBook.cache.push (delta);
            return;
        }
        const start = this.safeIntegerN (delta, [ 'fromVersion', 'begin', 'version' ], 0);
        const end = this.safeIntegerN (delta, [ 'toVersion', 'end', 'version' ], 0);
        if ((nonce !== undefined) && (end !== undefined) && (end <= nonce)) {
            return;
        }
        if ((nonce === undefined) || (start !== nonce + 1)) {
            storedOrderBook.cache.push (delta);
            if (spot || (nonce === undefined)) {
                const snapshotLimit = spot ? 5000 : 1000;
                const limit = this.parseToInt (snapshotLimit);
                this.spawn (this.loadOrderBook, client, messageHash, symbol, limit, {});
            } else {
                this.spawn (this.recoverSwapOrderBook, client, message);
            }
            return;
        }
        this.handleBookDelta (storedOrderBook, delta);
        client.resolve (storedOrderBook, messageHash);
    }

    override handleBookDeltas (orderbook: WsOrderBook, deltas: any[]): void { // eslint-disable-line ccxt-safe/no-untyped -- Match the native order book callback signature.
        for (let i = 0; i < deltas.length; i++) {
            this.handleBookDelta (orderbook, this.safeDict (deltas, i));
        }
    }

    handleBooksideDelta (bookside: OrderBookSide, bidasks: List): void {
        for (let i = 0; i < bidasks.length; i++) {
            const level = this.safeList (bidasks, i);
            if (level !== undefined) {
                bookside.storeArray (this.parseOrderBookBidAsk (level));
            } else {
                const bidask = this.safeDict (bidasks, i);
                const price = this.safeFloat2 (bidask, 'p', 'price');
                const volume = this.safeFloat (bidask, 'vol');
                if (volume !== undefined) {
                    const orderCount = this.safeFloat (bidask, 'count', 0);
                    bookside.storeArray ([ price, volume, orderCount ]);
                } else {
                    const amount = this.safeFloat2 (bidask, 'v', 'quantity');
                    bookside.store (price, amount);
                }
            }
        }
    }

    override handleBookDelta (orderbook: WsOrderBook, delta: any): void { // eslint-disable-line ccxt-safe/no-untyped -- The PHP base method accepts mixed input.
        const existingNonce = this.safeInteger (orderbook, 'nonce');
        const deltaNonce = this.safeIntegerN (delta, [ 'toVersion', 'end', 'version' ], 0);
        if ((deltaNonce !== undefined) && (existingNonce !== undefined) && (deltaNonce <= existingNonce)) {
            return;
        }
        orderbook['nonce'] = deltaNonce; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        const timestamp = this.safeInteger2 (delta, 'timestamp', 'cts');
        if (timestamp !== undefined) {
            // eslint-disable-next-line ccxt-safe/no-write-through -- Update the native order book in place.
            orderbook['timestamp'] = timestamp;
            // eslint-disable-next-line ccxt-safe/no-write-through -- Update the native order book in place.
            orderbook['datetime'] = this.iso8601 (timestamp);
        }
        const asks = this.safeList (delta, 'asks', []);
        const bids = this.safeList (delta, 'bids', []);
        const asksOrderSide = orderbook['asks']; // eslint-disable-line ccxt-safe/no-raw-index -- Read the native cache instance.
        const bidsOrderSide = orderbook['bids']; // eslint-disable-line ccxt-safe/no-raw-index -- Read the native cache instance.
        this.handleBooksideDelta (asksOrderSide, asks);
        this.handleBooksideDelta (bidsOrderSide, bids);
    }

    /**
     * @method
     * @name bydfi#watchTrades
     * @description watch public trades
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/trade-streams // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/deal // swap
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.frequency] spot interval, 100ms (default) or 10ms
     * @returns {object[]} a list of [trade structure](https://docs.ccxt.com/#/?id=trade-structure) objects
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue = this.safeString (market, 'symbol', '');
        const messageHash = 'trades:' + symbolValue;
        // eslint-disable-next-line ccxt-safe/no-untyped, ccxt-safe/one-shape -- The transpiler infers the native cache from both subscriptions.
        let trades: any = undefined;
        if (this.safeBool (market, 'spot', false)) {
            const [ frequency, query ] = this.handleOptionStringAndParams (params, 'watchTrades', 'frequency', '100ms');
            if ((frequency !== '10ms') && (frequency !== '100ms')) {
                throw new BadRequest (this.id + ' watchTrades() frequency must be 10ms or 100ms');
            }
            const spotChannel = 'spot@public.aggre.deals.v3.api.pb@' + frequency + '@' + this.safeString (market, 'id', '');
            trades = await this.watchSpotPublic (spotChannel, 'trades:' + spotChannel, query);
        } else {
            const channel = 'sub.deal';
            const requestParams: Dict = {
                'symbol': market['id'],
            };
            trades = await this.watchSwapPublic (channel, messageHash, requestParams, params);
        }
        trades = this.requireValue (trades, 'watchTrades() trades is required');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleTrades (client: Client, message: Dict): void {
        const marketId = this.safeString2 (message, 's', 'symbol');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        const channel = this.safeString (message, 'channel', '');
        const isSpot = this.safeBool (market, 'spot', false);
        const isSpotStream = isSpot && channel.startsWith ('spot@');
        let messageHash = 'trades:' + symbol;
        let cacheKey = symbol;
        if (isSpotStream) {
            messageHash = 'trades:' + channel;
            if (channel.indexOf ('@10ms@') >= 0) {
                cacheKey = channel;
            }
        }
        if (!this.isSubscribed (client, messageHash)) {
            // one push can still arrive after unsubscribing, it must not recreate the cleaned cache
            return;
        }
        if (!(cacheKey in this.trades)) { // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[cacheKey] = new ArrayCache (limit); // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        }
        const stored = this.trades[cacheKey]; // eslint-disable-line ccxt-safe/no-raw-index -- Read the native cache instance.
        const d = this.safeDictN (message, [ 'd', 'publicAggreDeals' ]);
        let dealsBox: Dict = { 'deals': this.safeList (message, 'data', []) };
        if (d !== undefined) {
            dealsBox = d;
        }
        const trades = this.safeList2 (dealsBox, 'deals', 'dealsList', [ dealsBox ]);
        for (let j = 0; j < trades.length; j++) {
            let parsedTrade: Trade;
            if (isSpot) {
                parsedTrade = this.parseWsTrade (this.safeDict (trades, j, {}), market);
            } else {
                parsedTrade = this.parseTrade (this.safeDict (trades, j, {}), market);
            }
            stored.append (parsedTrade);
        }
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name bydfi#watchMyTrades
     * @description watch trades for the current account
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-user-data-streams/spot-account-deals // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/fill-details // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object[]} a list of [trade structure](https://docs.ccxt.com/#/?id=trade-structure) objects
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'myTrades';
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const symbolResolved: Str = (market !== undefined) ? this.safeString (market, 'symbol') : undefined;
        if (symbol !== undefined) {
            messageHash = 'myTrades' + ':' + this.safeString (market, 'symbol', '');
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchMyTrades', market, params);
        // eslint-disable-next-line ccxt-safe/no-untyped, ccxt-safe/one-shape -- The transpiler infers the native cache from both subscriptions.
        let trades: any = undefined;
        if (type === 'spot') {
            const channel = 'spot@private.deals.v3.api.pb';
            trades = await this.watchSpotPrivate (channel, messageHash, paramsMarketType);
        } else {
            trades = await this.watchSwapPrivate (messageHash, paramsMarketType);
        }
        trades = this.requireValue (trades, 'watchMyTrades() trades is required');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limitResolved, true);
    }

    handleMyTrade (client: Client, message: Dict, subscription: Dict | undefined = undefined): void {
        const messageHash = 'myTrades';
        const data = this.safeDictN (message, [ 'd', 'data', 'privateDeals' ]);
        const futuresMarketId = this.safeString (data, 'symbol');
        const marketId = this.safeString2 (message, 's', 'symbol', futuresMarketId);
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        let trade: Trade;
        if (this.safeBool (market, 'spot', false)) {
            trade = this.parseWsTrade (data as Dict, market);
        } else if (data !== undefined) {
            trade = this.parseTrade (this.extend ({}, data), market);
        } else {
            return;
        }
        let trades = this.myTrades;
        if (trades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            trades = new ArrayCacheBySymbolById (limit);
            this.myTrades = trades;
        }
        trades.append (trade);
        client.resolve (trades, messageHash);
        const symbolSpecificMessageHash = messageHash + ':' + symbol;
        client.resolve (trades, symbolSpecificMessageHash);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        let timestamp = this.safeInteger2 (trade, 'T', 'time');
        let tradeId = this.safeString2 (trade, 't', 'tradeId');
        if (timestamp === undefined) {
            timestamp = this.safeInteger (trade, 't');
            tradeId = undefined;
        }
        const priceString = this.safeString2 (trade, 'p', 'price');
        const amountString = this.safeString2 (trade, 'v', 'quantity');
        const rawSide = this.safeString2 (trade, 'S', 'tradeType');
        let side: Str = 'sell';
        if (rawSide === '1') {
            side = 'buy';
        }
        const isMaker = this.safeBool (trade, 'isMaker', false);
        const feeAmount = this.safeString2 (trade, 'n', 'feeAmount');
        const feeCurrencyId = this.safeString2 (trade, 'N', 'feeCurrency');
        const takerOrMaker = isMaker ? 'maker' : 'taker';
        return this.safeTrade ({
            'info': trade,
            'id': tradeId,
            'order': this.safeString2 (trade, 'i', 'orderId'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeSymbol (undefined, market),
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': priceString,
            'amount': amountString,
            'cost': this.safeString (trade, 'amount'),
            'fee': {
                'cost': feeAmount,
                'currency': this.safeCurrencyCode (feeCurrencyId),
            },
        }, market);
    }

    /**
     * @param {string} channel full push.personal notification channel name
     * @returns {object} original channel, data and server timestamp
     */
    async watchSwapEvent (channel: string): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        return await this.watchSwapPrivate (channel);
    }

    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const normalized = this.marketSymbols (symbols);
        let hash = 'positions';
        if ((normalized !== undefined) && !this.isEmpty (normalized)) {
            hash += '::' + normalized.join (',');
        }
        const update = await this.watchSwapPrivate (hash, params);
        if (this.newUpdates) {
            return this.filterBySymbolsSinceLimit ([ update ], normalized, since, limit, true);
        }
        return this.filterBySymbolsSinceLimit (this.positions, normalized, since, limit, true);
    }

    handleSwapPosition (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 'symbol');
        const market = this.safeMarket (marketId, undefined, undefined, 'swap');
        const symbol = this.safeString (market, 'symbol', '');
        let raw = data;
        const risk = this.safeString (message, 'channel') === 'push.personal.liquidate.risk';
        const positions = this.positions;
        if (risk) {
            if (positions === undefined) {
                return;
            }
            const id = this.safeString (data, 'positionId');
            const matches = this.filterByValueSinceLimit (positions, 'id', id);
            const position = this.safeDict (matches, 0);
            if ((id === undefined) || (this.safeString (position, 'symbol') !== symbol)) {
                return;
            }
            raw = this.extend (this.safeDict (position, 'info'), data);
        }
        const normalized: Dict = this.extend (raw, { 'unRealizedPnl': this.safeString (raw, 'pnl') });
        if (this.safeInteger (raw, 'state') === 3) {
            normalized['holdVol'] = '0';
        }
        const parsed = this.parsePosition (normalized, market);
        const update = this.extend (parsed, { 'info': raw, 'marginRatio': this.safeNumber (raw, 'marginRatio') });
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const cache = this.positions;
        cache.append (update);
        const hashes: string[] = this.findMessageHashes (client, 'positions::');
        for (let i = 0; i < hashes.length; i++) {
            const hash = this.safeString (hashes, i, '');
            const requested = hash.replace ('positions::', '').split (',');
            if (this.inArray (symbol, requested)) {
                client.resolve (update, 'positions::' + requested.join (','));
            }
        }
        client.resolve (update, 'positions');
    }

    handleSwapTriggerOrder (client: Client, message: Dict, kind: string): void {
        const data = this.safeDict (message, 'data', {});
        const market = this.safeMarket (this.safeString (data, 'symbol'), undefined, undefined, 'swap');
        const symbol = this.safeString (market, 'symbol', '');
        const id = this.safeString (data, 'id');
        const parsed = this.parseOrder (this.extend ({}, this.omit (data, 'state')), market);
        const state = this.safeString (data, 'state', '0');
        const planStates: Dict = { '1': 'open', '2': 'canceled', '3': 'closed', '4': 'expired', '5': 'rejected' };
        const trackStates: Dict = { '0': 'open', '1': 'open', '2': 'closed', '3': 'rejected', '4': 'canceled' };
        const states = (kind === 'trailing') ? trackStates : planStates;
        // The linked orderId belongs to the executed order, not the trigger.
        const order = this.extend (parsed, {
            'id': id,
            'info': data,
            'status': this.safeString (states, state, state),
            'stopLossPrice': this.safeNumber (data, 'stopLossPrice'),
            'takeProfitPrice': this.safeNumber (data, 'takeProfitPrice'),
        });
        const hash = 'swapOrders:' + kind;
        if (!this.newUpdates) {
            const stored = this.safeList (this.options, hash, []);
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            const history: List = [];
            for (let i = 0; i < stored.length; i++) {
                const other = this.safeDict (stored, i, {});
                if ((this.safeString (other, 'id') !== id) || (this.safeString (other, 'symbol') !== symbol)) {
                    history.push (other);
                }
            }
            history.push (order);
            let result: List = history;
            const length = history.length;
            if (length > limit) {
                result = this.arraySlice (history, 1);
            }
            this.options[hash] = result; // eslint-disable-line ccxt-safe/no-write-through -- Keep each trigger family separate from regular orders.
        }
        client.resolve (order, hash);
        client.resolve (order, hash + ':' + symbol);
    }

    handleSwapStopOrder (client: Client, message: Dict): void {
        const orders = this.orders;
        if (orders === undefined) {
            return;
        }
        const data = this.safeDict (message, 'data');
        const symbol = this.safeSymbol (this.safeString (data, 'symbol'), undefined, undefined, 'swap');
        const cached = this.safeDict (orders.hashmap, symbol);
        const orderId = this.safeString (data, 'orderId', '');
        const order = this.safeDict (cached, orderId);
        if (order === undefined) {
            return;
        }
        const info = this.extend (this.safeDict (order, 'info'), data);
        const updated = this.extend (order, {
            'info': info,
            'stopLossPrice': this.safeNumber (info, 'stopLossPrice'),
            'takeProfitPrice': this.safeNumber (info, 'takeProfitPrice'),
        });
        orders.append (updated);
        client.resolve (orders, 'orders');
        client.resolve (orders, 'orders:' + symbol);
    }

    /**
     * @method
     * @name bydfi#watchOrders
     * @description watch regular order updates for the account
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-user-data-streams/spot-account-orders // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/order // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {string} [params.orderKind] swap trigger family: plan, tpsl or trailing
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'orders';
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const symbolResolved: Str = (market !== undefined) ? this.safeString (market, 'symbol') : undefined;
        if (symbol !== undefined) {
            messageHash = 'orders' + ':' + this.safeString (market, 'symbol', '');
        }
        const kind = this.safeString (params, 'orderKind');
        if (kind !== undefined) {
            let hash = 'swapOrders:' + kind;
            if (symbolResolved !== undefined) {
                hash += ':' + symbolResolved;
            }
            const update = await this.watchSwapPrivate (hash, this.omit (params, [ 'type', 'orderKind' ]));
            if (this.newUpdates) {
                return this.filterBySymbolSinceLimit ([ update ], symbolResolved, since, limit, true);
            }
            const history = this.safeList (this.options, 'swapOrders:' + kind, []);
            return this.filterBySymbolSinceLimit (history, symbolResolved, since, limit, true);
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchOrders', market, params);
        // eslint-disable-next-line ccxt-safe/no-untyped, ccxt-safe/one-shape -- The transpiler infers the native cache from both subscriptions.
        let orders: any = undefined;
        if (type === 'spot') {
            const channel = 'spot@private.orders.v3.api.pb';
            orders = await this.watchSpotPrivate (channel, messageHash, paramsMarketType);
        } else {
            orders = await this.watchSwapPrivate (messageHash, paramsMarketType);
        }
        orders = this.requireValue (orders, 'watchOrders() orders is required');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    handleOrder (client: Client, message: Dict): void {
        const messageHash = 'orders';
        const data = this.safeDictN (message, [ 'd', 'data', 'privateOrders' ]);
        const futuresMarketId = this.safeString (data, 'symbol');
        const marketId = this.safeString2 (message, 's', 'symbol', futuresMarketId);
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        let parsed: Order;
        if (this.safeBool (market, 'spot', false)) {
            parsed = this.parseWsOrder (data as Dict, market);
            const sendTime = this.safeInteger (message, 'sendTime');
            if (sendTime !== undefined) {
                parsed['lastTradeTimestamp'] = sendTime; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
            }
        } else if (data !== undefined) {
            parsed = this.parseOrder (this.extend ({}, data), market);
        } else {
            return;
        }
        let orders = this.orders;
        if (orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            orders = new ArrayCacheBySymbolById (limit);
            this.orders = orders;
        }
        orders.append (parsed);
        client.resolve (orders, messageHash);
        const symbolSpecificMessageHash = messageHash + ':' + symbol;
        client.resolve (orders, symbolSpecificMessageHash);
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        const timestamp = this.safeInteger (order, 'createTime');
        const side = this.safeString (order, 'tradeType');
        const status = this.safeString2 (order, 'status', 'state');
        const type = this.safeString (order, 'orderType');
        let fee: Fee = undefined;
        const feeCurrency = this.safeString (order, 'N');
        if (feeCurrency !== undefined) {
            fee = {
                'currency': feeCurrency,
                'cost': undefined,
            };
        }
        return this.safeOrder ({
            'id': this.safeString (order, 'id'),
            'clientOrderId': this.safeString (order, 'clientId'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'status': this.parseWsOrderStatus (status, market),
            'symbol': this.safeSymbol (undefined, market),
            'type': this.parseWsOrderType (type),
            'timeInForce': this.parseWsTimeInForce (type),
            'side': this.parseOrderSide (side),
            'price': this.safeString (order, 'price'),
            'stopPrice': this.safeString2 (order, 'triggerPrice', 'P'),
            'triggerPrice': this.safeString2 (order, 'triggerPrice', 'P'),
            'average': this.safeString (order, 'avgPrice'),
            'amount': this.safeString (order, 'quantity'),
            'cost': this.safeString (order, 'amount'),
            'filled': this.safeString (order, 'cumulativeQuantity'),
            'remaining': this.safeString (order, 'remainQuantity'),
            'fee': fee,
            'trades': undefined,
            'info': order,
        }, market);
    }

    parseWsOrderStatus (status: Str, market: Market = undefined): Str {
        const statuses: Dict = {
            '0': 'open',
            '1': 'open',
            '2': 'closed',
            '3': 'open',
            '4': 'canceled',
            '5': 'canceled',
            'NEW': 'open',
            'CANCELED': 'canceled',
            'EXECUTED': 'closed',
            'FAILED': 'rejected',
        };
        return this.safeString (statuses, status, status);
    }

    parseWsOrderType (type: Str): Str {
        const types: Dict = {
            '1': 'limit',
            '2': 'limit',
            '3': undefined,
            '4': undefined,
            '5': 'market',
            '100': 'limit',
            '101': 'limit',
            '102': 'limit',
        };
        return this.safeString (types, type);
    }

    parseWsTimeInForce (timeInForce: Str): Str {
        const timeInForceIds: Dict = {
            '1': 'GTC',
            '2': 'PO',
            '3': 'IOC',
            '4': 'FOK',
            '5': 'GTC',
            '100': 'GTC',
            '101': 'GTC',
            '102': 'GTC',
        };
        return this.safeString (timeInForceIds, timeInForce);
    }

    /**
     * @method
     * @name bydfi#watchBalance
     * @description watch account balance updates
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-user-data-streams/spot-account-update // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/assets // swap
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object} [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBalance', undefined, params);
        const messageHash = 'balance:' + type;
        if (type === 'spot') {
            const channel = 'spot@private.account.v3.api.pb';
            return await this.watchSpotPrivate (channel, messageHash, paramsMarketType) as Balances;
        } else {
            return await this.watchSwapPrivate (messageHash, paramsMarketType) as Balances;
        }
    }

    handleBalance (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel');
        let type: Str = 'swap';
        if (channel === 'spot@private.account.v3.api.pb') {
            type = 'spot';
        }
        const messageHash = 'balance:' + type;
        const data = this.safeDict (message, 'data', this.safeDict (message, 'privateAccount'));
        const futuresTimestamp = this.safeInteger2 (message, 'ts', 'createTime');
        const timestamp = this.safeInteger (data, 'time', futuresTimestamp);
        this.balance[type] = this.extend (this.safeDict (this.balance, type, {}), { 'info': data }); // eslint-disable-line ccxt-safe/no-write-through -- Preserve the account cache for each market type.
        const balance: Dict = this.safeDict (this.balance, type, {});
        balance['timestamp'] = timestamp;
        balance['datetime'] = this.iso8601 (timestamp);
        const currencyId = this.safeString2 (data, 'currency', 'vcoinName');
        const code = this.safeCurrencyCode (currencyId);
        const account: Dict = this.account ();
        account['free'] = this.safeString2 (data, 'balanceAmount', 'availableBalance');
        if (type === 'spot') {
            account['used'] = this.safeString (data, 'frozenAmount');
        } else {
            account['total'] = this.safeString (data, 'equity');
        }
        if (code !== undefined) {
            balance[code] = account;
        }
        this.balance[type] = this.safeBalance (balance); // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        client.resolve (this.balance[type], messageHash); // eslint-disable-line ccxt-safe/no-raw-index -- Read the native cache instance.
    }

    /**
     * @method
     * @name bydfi#watchFundingRate
     * @description watch the funding rate for a swap market
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/funding-rate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [funding-rate structure](https://docs.ccxt.com/#/?id=funding-rate-structure)
     */
    override async watchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new BadSymbol (this.id + ' watchFundingRate() only supports swap markets');
        }
        const messageHash = 'fundingRate:' + market['symbol'];
        const channel = 'sub.funding.rate';
        const requestParams: Dict = {
            'symbol': market['id'],
        };
        return await this.watchSwapPublic (channel, messageHash, requestParams, params);
    }

    /**
     * @method
     * @name bydfi#unWatchFundingRate
     * @description unsubscribe from swap funding rate updates
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/funding-rate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchFundingRate (symbol: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'unsubscribe:fundingRate:' + market['symbol'];
        const channel = 'unsub.funding.rate';
        const requestParams: Dict = {
            'symbol': market['id'],
        };
        const url = this.getWsUrl ('swap');
        this.spawn (this.watchSwapPublic, channel, messageHash, requestParams, params);
        const client = this.client (url);
        this.handleUnsubscriptions (client, [ messageHash ]);
        return undefined;
    }

    handleFundingRate (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        const fundingRate = this.parseFundingRate (data);
        const symbol = this.safeString (fundingRate, 'symbol');
        if (symbol !== undefined) {
            this.fundingRates[symbol] = fundingRate; // eslint-disable-line ccxt-safe/no-write-through -- Update the native cache directly to avoid modifying a copy after transpilation.
        }
        const messageHash = 'fundingRate:' + this.safeString (fundingRate, 'symbol', '');
        client.resolve (fundingRate, messageHash);
    }

    /**
     * @method
     * @name bydfi#unWatchTicker
     * @description unsubscribe from the best spot bid and ask or the swap ticker for one symbol
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streams // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/get-a-single-ticker // swap
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/miniticker // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streamsbatch-aggregation // spot
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.name] spot stream: bookTicker (default), bookTickerBatch or miniTicker
     * @param {string} [params.timezone] spot MiniTicker timezone, defaults to UTC+8
     * @param {string} [params.frequency] spot bookTicker interval, 100ms (default) or 10ms
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'unsubscribe:ticker:' + market['symbol'];
        let url: Str = undefined;
        let channel: Str = undefined;
        if (this.safeBool (market, 'spot', false)) {
            const topic = this.getSpotQuoteChannel ('watchTicker', market, params);
            const query = this.omit (params, [ 'name', 'frequency', 'timezone' ]);
            await this.unsubscribeSpotChannels ('ticker:', [ topic ], query);
            // drop the cached ticker unless another spot ticker stream of the same market is still watched
            const marketId = this.safeString (market, 'id', '');
            const spotUrl = this.getWsUrl ('spot');
            const stillWatched = this.isSpotTickerStillWatched (this.client (spotUrl), marketId);
            if (!stillWatched) {
                this.cleanCache ({ 'topic': 'ticker', 'symbols': [ market['symbol'] ] });
            }
            return undefined;
        } else {
            channel = 'unsub.ticker';
            const requestParams: Dict = {
                'symbol': market['id'],
            };
            url = this.getWsUrl ('swap');
            this.spawn (this.watchSwapPublic, channel, messageHash, requestParams, params);
        }
        const client = this.client (url);
        this.handleUnsubscriptions (client, [ messageHash ]);
        return undefined;
    }

    /**
     * @method
     * @name bydfi#unWatchTickers
     * @description unsubscribe from spot MiniTickers or swap tickers
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/tickers
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/minitickers // spot
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.timezone] spot MiniTickers timezone, defaults to UTC+8
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined);
        const messageHashes: List = [];
        const firstSymbol = this.safeString (symbolsNormalized, 0);
        let market: Market = undefined;
        if (firstSymbol !== undefined) {
            market = this.market (firstSymbol);
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchTickers', market, params);
        const isSpot = (type === 'spot');
        const url = (isSpot) ? this.getWsUrl ('spot') : this.getWsUrl ('swap');
        const request: Dict = {};
        if (isSpot) {
            const [ timezone, query ] = this.handleOptionStringAndParams (paramsMarketType, 'watchTickers', 'timezone', 'UTC+8');
            const channel = 'spot@public.miniTickers.v3.api.pb@' + timezone;
            const prefix = this.getSpotTickersPrefix (symbolsNormalized);
            await this.unsubscribeSpotChannels (prefix, [ channel ], query);
            return undefined;
        } else {
            request['method'] = 'unsub.tickers';
            request['params'] = {};
            messageHashes.push ('unsubscribe:ticker');
        }
        const client = this.client (url);
        this.watchMultiple (url, messageHashes, this.extend (request, paramsMarketType), messageHashes);
        this.handleUnsubscriptions (client, messageHashes);
        return undefined;
    }

    /**
     * @method
     * @name bydfi#unWatchBidsAsks
     * @description unsubscribe from the best bids and asks for multiple spot symbols
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streams
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/individual-symbol-book-ticker-streamsbatch-aggregation // spot
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.name] spot stream: bookTicker (default) or bookTickerBatch
     * @param {string} [params.frequency] bookTicker interval, 100ms (default) or 10ms
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true, false, true);
        if (symbolsNormalized === undefined) {
            throw new ArgumentsRequired (this.id + ' watchBidsAsks required symbols argument');
        }
        const symbolsLength = symbolsNormalized.length;
        let firstMarket: Market = undefined;
        if (symbolsLength > 0) {
            firstMarket = this.market (symbolsNormalized[0]);
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBidsAsks', firstMarket, params);
        const isSpot = marketType === 'spot';
        if (!isSpot) {
            throw new NotSupported (this.id + ' watchBidsAsks only support spot market');
        }
        const channels: string[] = [];
        for (let i = 0; i < symbolsLength; i++) {
            const market = this.market (symbolsNormalized[i]);
            channels.push (this.getSpotQuoteChannel ('watchBidsAsks', market, paramsMarketType));
        }
        const query = this.omit (paramsMarketType, [ 'name', 'frequency', 'timezone' ]);
        await this.unsubscribeSpotChannels ('bidask:', channels, query);
        return undefined;
    }

    /**
     * @method
     * @name bydfi#unWatchOHLCV
     * @description unsubscribe from OHLCV updates
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/k-line-streams // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/k-line-data // swap
     * @param {string} symbol unified market symbol
     * @param {string} [timeframe] length of each candle
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const timeframes = this.safeDict (this.options, 'timeframes', {});
        const timeframeId = this.safeString (timeframes, timeframe);
        const messageHash = 'unsubscribe:candles:' + this.safeString (market, 'symbol', '') + ':' + timeframe;
        let url: Str = undefined;
        if (this.safeBool (market, 'spot', false)) {
            url = this.getWsUrl ('spot');
            const spotTimeframeId: string = this.safeString (timeframes, timeframe, '');
            const channel = 'spot@public.kline.v3.api.pb@' + this.safeString (market, 'id', '') + '@' + spotTimeframeId;
            const unsubscribe = this.extend (params, { 'unsubscribed': true });
            this.spawn (this.watchSpotPublic, channel, messageHash, unsubscribe);
        } else {
            url = this.getWsUrl ('swap');
            const channel = 'unsub.kline';
            const requestParams: Dict = {
                'symbol': market['id'],
                'interval': timeframeId,
            };
            this.spawn (this.watchSwapPublic, channel, messageHash, requestParams, params);
        }
        const client = this.client (url);
        this.handleUnsubscriptions (client, [ messageHash ]);
        return undefined;
    }

    /**
     * @method
     * @name bydfi#unWatchOrderBook
     * @description unsubscribe from order book updates
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/diffdepth-stream // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/how-to-properly-maintain-a-local-copy-of-the-order-book // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/order-book-depth // swap
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/incremental-order-book-maintenance-mechanism // swap
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/partial-book-depth-streams // spot
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.frequency] spot order book update interval, defaults to 100ms
     * @param {string} [params.step] active swap depth step to unsubscribe
     * @param {int} [params.levels] spot snapshot depth, 5, 10 or 20 instead of incremental updates
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'unsubscribe:orderbook:' + this.safeString (market, 'symbol', '');
        let url: Str = undefined;
        if (this.safeBool (market, 'spot', false)) {
            url = this.getWsUrl ('spot');
            const levels = this.safeString (params, 'levels');
            const paramsLevels = this.omit (params, 'levels');
            const [ frequency, paramsFrequency ] = this.handleOptionStringAndParams (paramsLevels, 'watchOrderBook', 'frequency', '100ms');
            if (levels !== undefined) {
                const topic = 'spot@public.limit.depth.v3.api.pb@' + this.safeString (market, 'id', '') + '@' + levels;
                await this.unsubscribeSpotChannels ('levels:', [ topic ], paramsFrequency);
                return undefined;
            }
            const channel = 'spot@public.aggre.depth.v3.api.pb@' + frequency + '@' + this.safeString (market, 'id', '');
            const unsubscribe = this.extend (paramsFrequency, { 'unsubscribed': true });
            this.spawn (this.watchSpotPublic, channel, messageHash, unsubscribe);
        } else {
            url = this.getWsUrl ('swap');
            const step = this.safeString (params, 'step');
            if (step !== undefined) {
                await this.unsubscribeSwapStepDepth (market, params);
                return undefined;
            }
            const channel = 'unsub.depth';
            const requestParams: Dict = {
                'symbol': market['id'],
            };
            this.spawn (this.watchSwapPublic, channel, messageHash, requestParams, params);
        }
        const client = this.client (url);
        this.handleUnsubscriptions (client, [ messageHash ]);
        return undefined;
    }

    /**
     * @method
     * @name bydfi#unWatchTrades
     * @description unsubscribe from public trades
     * @see https://www.bydfi.com/api-docs/spot-v3/websocket-market-streams/trade-streams // spot
     * @see https://www.bydfi.com/api-docs/futures/websocket-api/deal // swap
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.frequency] spot interval, 100ms (default) or 10ms
     * @returns {void} resolves when unsubscribed
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<any> { // eslint-disable-line ccxt-safe/no-untyped -- Match the base unsubscribe return type across languages.
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'unsubscribe:trades:' + this.safeString (market, 'symbol', '');
        let url: Str = undefined;
        if (this.safeBool (market, 'spot', false)) {
            url = this.getWsUrl ('spot');
            const [ frequency, query ] = this.handleOptionStringAndParams (params, 'watchTrades', 'frequency', '100ms');
            const channel = 'spot@public.aggre.deals.v3.api.pb@' + frequency + '@' + this.safeString (market, 'id', '');
            await this.unsubscribeSpotChannels ('trades:', [ channel ], query);
            let cacheKey = this.safeString (market, 'symbol', '');
            if (frequency === '10ms') {
                cacheKey = channel;
            }
            this.cleanCache ({ 'topic': 'trades', 'symbols': [ cacheKey ] });
            return undefined;
        } else {
            url = this.getWsUrl ('swap');
            const channel = 'unsub.deal';
            const requestParams: Dict = {
                'symbol': market['id'],
            };
            this.spawn (this.watchSwapPublic, channel, messageHash, requestParams, params);
        }
        const client = this.client (url);
        this.handleUnsubscriptions (client, [ messageHash ]);
        return undefined;
    }

    handleUnsubscriptions (client: Client, messageHashes: string[]): void {
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = this.safeString (messageHashes, i, '');
            const subMessageHash = messageHash.replace ('unsubscribe:', '');
            this.cleanUnsubscription (client, subMessageHash, messageHash);
            if (messageHash.indexOf ('ticker') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:ticker:', '');
                if (symbol.indexOf ('unsubscribe') >= 0) {
                    // keep the tickers that are still watched one by one with watchTicker
                    const tickerSymbols = Object.keys (this.tickers); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Enumerate the native ticker cache, as hyperliquid does.
                    const unwatched: string[] = [];
                    for (let j = 0; j < tickerSymbols.length; j++) {
                        const tickerSymbol = tickerSymbols[j];
                        if (!this.isSubscribed (client, 'ticker:' + tickerSymbol)) {
                            unwatched.push (tickerSymbol);
                        }
                    }
                    const unwatchedLength = unwatched.length;
                    if (unwatchedLength > 0) {
                        this.cleanCache ({ 'topic': 'ticker', 'symbols': unwatched });
                    }
                } else {
                    this.cleanCache ({ 'topic': 'ticker', 'symbols': [ symbol ] });
                }
            } else if (messageHash.indexOf ('bidask') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:bidask:', '');
                this.cleanCache ({ 'topic': 'bidsasks', 'symbols': [ symbol ] });
            } else if (messageHash.indexOf ('candles') >= 0) {
                const splitHashes = messageHash.split (':');
                let candlesSymbol: string = this.safeString (splitHashes, 2, '');
                const splitHashesLength = splitHashes.length;
                if (splitHashesLength > 4) {
                    candlesSymbol += ':' + this.safeString (splitHashes, 3, '');
                }
                const timeframe = this.safeString (splitHashes, splitHashesLength - 1);
                this.cleanCache ({ 'topic': 'ohlcv', 'symbolsAndTimeframes': [ [ candlesSymbol, timeframe ] ] });
            } else if (messageHash.indexOf ('orderbook') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:orderbook:', '');
                this.cleanCache ({ 'topic': 'orderbook', 'symbols': [ symbol ] });
            } else if (messageHash.indexOf ('trades') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:trades:', '');
                this.cleanCache ({ 'topic': 'trades', 'symbols': [ symbol ] });
            } else if (messageHash.indexOf ('fundingRate') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:fundingRate:', '');
                this.fundingRates = this.omit (this.fundingRates, symbol);
            }
        }
    }

    /**
     * @ignore
     */
    async authenticate (subscriptionHash: Str, params: Dict = {}): Promise<Str> {
        let listenKey = this.safeString (this.options, 'listenKey');
        if (listenKey !== undefined) {
            return listenKey;
        }
        const spotUrl = this.getWsUrl ('spot');
        const client = this.client (spotUrl);
        const messageHash = 'authenticate:listenKey';
        const isFetching = this.safeBool (this.options, 'listenKeyFetching', false);
        if (isFetching) {
            await client.future (messageHash);
            return this.safeString (this.options, 'listenKey');
        }
        this.options['listenKeyFetching'] = true; // eslint-disable-line ccxt-safe/no-write-through -- Share authentication state across asynchronous calls.
        client.future (messageHash);
        try {
            const response = await this.spotPrivatePostUserDataStream (params);
            listenKey = this.safeString (response, 'listenKey');
        } catch (e) {
            this.options['listenKeyFetching'] = false; // eslint-disable-line ccxt-safe/no-write-through -- Share authentication state across asynchronous calls.
            client.reject (e, messageHash);
            throw e;
        }
        this.options['listenKeyFetching'] = false; // eslint-disable-line ccxt-safe/no-write-through -- Share authentication state across asynchronous calls.
        this.options['listenKey'] = listenKey; // eslint-disable-line ccxt-safe/no-write-through -- Update the shared authentication state directly.
        client.resolve (listenKey, messageHash);
        const listenKeyRefreshRate = this.safeInteger (this.options, 'listenKeyRefreshRate', 1200000);
        this.delay (listenKeyRefreshRate, this.keepAliveListenKey, listenKey, params);
        return listenKey;
    }

    /**
     * @ignore
     */
    async keepAliveListenKey (listenKey: Str, params: Dict = {}): Promise<void> {
        if (listenKey === undefined) {
            return;
        }
        const request: Dict = {
            'listenKey': listenKey,
        };
        try {
            await this.spotPrivatePutUserDataStream (this.extend (request, params));
            const listenKeyRefreshRate = this.safeInteger (this.options, 'listenKeyRefreshRate', 1200000);
            this.delay (listenKeyRefreshRate, this.keepAliveListenKey, listenKey, params);
        } catch (error) {
            const wsUrl = this.getWsUrl ('spot');
            if (wsUrl === undefined) {
                throw new ExchangeError (this.id + ' keepAliveListenKey() has no spot websocket url');
            }
            const url = wsUrl + '?listenKey=' + listenKey;
            const client = this.client (url);
            this.options['listenKey'] = undefined; // eslint-disable-line ccxt-safe/no-write-through -- Clear the expired authentication state.
            client.reject (error);
            delete this.clients[client.url]; // eslint-disable-line ccxt-safe/no-write-through -- Keep the native Client instances for other connections.
        }
    }

    handlePong (client: Client, message: Dict): Dict {
        client.lastPong = this.milliseconds ();
        return message;
    }

    handleSubscriptionStatus (client: Client, message: Dict): void {
        const msg = this.safeString (message, 'msg', '');
        if (msg === 'PONG') {
            this.handlePong (client, message);
        } else if (msg.indexOf ('Not Subscribed successfully') > -1) {
            const error = new ExchangeError (this.id + ' ' + msg);
            const subscriptionHashes = Object.keys (client.subscriptions); // eslint-disable-line ccxt-safe/no-untyped-enumeration -- Let the transpiler iterate over Client subscriptions directly.
            let rejected = false;
            for (let i = 0; i < subscriptionHashes.length; i++) {
                const subscriptionHash = subscriptionHashes[i];
                const channelStart = subscriptionHash.indexOf (':spot@');
                let subscribedChannel = this.safeString (client.subscriptions[subscriptionHash], 'channel'); // eslint-disable-line ccxt-safe/no-raw-index -- Read the native subscription entry from the Client.
                if (channelStart >= 0) {
                    subscribedChannel = subscriptionHash.slice (channelStart + 1);
                }
                if ((subscribedChannel !== undefined) && (msg.indexOf ('[' + subscribedChannel + ']') >= 0)) {
                    delete client.subscriptions[subscriptionHash]; // eslint-disable-line ccxt-safe/no-write-through -- Remove the rejected subscription from the client.
                    client.reject (error, subscriptionHash);
                    rejected = true;
                }
            }
            if (!rejected) {
                client.reject (error);
            }
        } else if (msg.indexOf ('@') > -1) {
            const parts = msg.split ('@');
            const channel = this.safeString (parts, 1);
            const methods: Dict = {
                'public.increase.depth.v3.api': this.handleOrderBookSubscription,
                'public.aggre.depth.v3.api.pb': this.handleOrderBookSubscription,
            };
            if ((channel !== undefined) && (channel in methods)) {
                const method = methods[channel];
                method.call (this, client, message);
            }
        }
    }

    handleProtobufMessage (client: Client, message: Dict): boolean {
        const channel = this.safeString (message, 'channel', '');
        const channelParts = channel.split ('@');
        const channelId = this.safeString (channelParts, 1);
        if (channelId === 'public.kline.v3.api.pb') {
            this.handleOHLCV (client, message);
        } else if (channelId === 'public.aggre.deals.v3.api.pb') {
            this.handleTrades (client, message);
        } else if ((channelId === 'public.aggre.bookTicker.v3.api.pb') || (channelId === 'public.bookTicker.batch.v3.api.pb')) {
            this.handleSpotQuote (client, message);
        } else if ((channelId === 'public.miniTicker.v3.api.pb') || (channelId === 'public.miniTickers.v3.api.pb')) {
            this.handleSpotMiniTickers (client, message);
        } else if (channelId === 'public.limit.depth.v3.api.pb') {
            this.handleSpotLimitDepth (client, message);
        } else if (channelId === 'public.aggre.depth.v3.api.pb') {
            this.handleOrderBook (client, message);
        } else if (channelId === 'private.account.v3.api.pb') {
            this.handleBalance (client, message);
        } else if (channelId === 'private.deals.v3.api.pb') {
            this.handleMyTrade (client, message);
        } else if (channelId === 'private.orders.v3.api.pb') {
            this.handleOrder (client, message);
        }
        return true;
    }

    override handleTextMessage (client: Client, message: string): void {
        if (message === 'Invalid listen key') {
            this.options['listenKey'] = undefined; // eslint-disable-line ccxt-safe/no-write-through -- Clear the expired authentication state.
            const error = new AuthenticationError (this.id + ' invalid listen key');
            client.reject (error);
        }
    }

    handleContractProtobufMessage (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel');
        const result: Dict = {
            'channel': channel,
            'symbol': this.safeString (message, 'symbol'),
            'ts': this.safeInteger (message, 'ts'),
        };
        if (channel === 'push.deal') {
            const batch = this.safeDict (message, 'deals');
            const deals = this.safeList (batch, 'deals', []);
            const single = this.safeDict (message, 'deal');
            if (single !== undefined) {
                deals.push (single);
            }
            const trades: List = [];
            for (let i = 0; i < deals.length; i++) {
                const deal = this.safeDict (deals, i, {});
                // The wire format uses t for the side and ts for the trade time.
                trades.push ({
                    'p': this.safeString (deal, 'p'),
                    'v': this.safeString (deal, 'v'),
                    'T': this.safeInteger (deal, 't'),
                    'O': this.safeInteger (deal, 'o'),
                    'M': this.safeInteger (deal, 'm'),
                    't': this.safeInteger (deal, 'ts'),
                    'i': this.safeString (deal, 'i'),
                });
            }
            result['data'] = trades;
        } else if (channel === 'push.depth') {
            const depth = this.safeDictN (message, [ 'depthMerge', 'depthInfo' ], {});
            result['data'] = {
                'begin': this.safeInteger2 (depth, 'beginVersion', 'version'),
                'end': this.safeInteger2 (depth, 'endVersion', 'version'),
                'asks': this.safeList (depth, 'asks', []),
                'bids': this.safeList (depth, 'bids', []),
                'cts': this.safeInteger (depth, 'cts'),
            };
        } else if (channel === 'push.tickers') {
            const tickerList = this.safeDict (message, 'tickerList');
            const tickers = this.safeList (tickerList, 'ticker', []);
            // maxBidPrice and minAskPrice are the price limits of the contract, not the best bid and ask
            result['data'] = tickers;
        } else if (channel === 'push.depth.step') {
            const snapshot = this.safeDict (message, 'depthStepInfo');
            result['data'] = snapshot;
        } else if (channel === 'push.personal.position.closeall.fail') {
            // This notification has no body in ContractWrapper.
            result['data'] = undefined;
        } else {
            const data = this.safeDictN (message, [
                'tickerDetail', 'wsKline', 'fundingRate', 'orderChange', 'assetChange', 'orderDealDetail',
                'indexPrice', 'fairPrice', 'contract', 'eventContract', 'positionChange', 'contractPlanOrder',
                'contractStopPlanOrder', 'contractTrackOrder', 'contractStopOrder', 'liquidateRiskChange',
                'contractUserRiskLimit', 'orderChase', 'leverageMode', 'positionModeResult', 'positionReverseChange',
                'bonusNotify', 'notifyGeneric', 'eventContractPositionChange',
            ]);
            if (data === undefined) {
                return;
            }
            result['symbol'] = this.safeString (data, 'symbol', this.safeString (message, 'symbol'));
            result['data'] = data;
        }
        if (channel === 'push.personal.order.deal') {
            // Call directly so the optional subscription argument keeps its default in C#.
            this.handleMyTrade (client, result);
            return;
        }
        this.handleMessage (client, result);
    }

    override handleBinaryMessage (client: Client, message: unknown): void {
        const url: string = client.url;
        if (url.indexOf ('?Trans-Protocol=Protobuf') >= 0) {
            const contract = this.decodeBydfiContract (message);
            this.handleContractProtobufMessage (client, contract);
            return;
        }
        const decodedMessage = this.decodeBydfiSpot (message);
        this.handleProtobufMessage (client, decodedMessage);
    }

    handleSwapChannel (client: Client, message: Dict): boolean {
        const channel = this.safeString (message, 'channel', '');
        if (channel === 'push.depth.step') {
            this.handleSwapStepDepth (client, message);
            return true;
        }
        if ((channel === 'push.index.price') || (channel === 'push.fair.price')) {
            const price = this.safeDict (message, 'data');
            const id = this.safeString (price, 'symbol', this.safeString (message, 'symbol', ''));
            if (channel === 'push.index.price') {
                client.resolve (message, 'indexPrice:' + id);
            } else {
                client.resolve (message, 'fairPrice:' + id);
            }
            return true;
        }
        if ((channel === 'push.contract') || (channel === 'push.event.contract')) {
            if (channel === 'push.contract') {
                client.resolve (this.safeDict (message, 'data'), 'contract');
            } else {
                client.resolve (this.safeDict (message, 'data'), 'event.contract');
            }
            return true;
        }
        if (channel.indexOf ('push.personal.') === 0) {
            // watchSwapEvent receives every personal channel, the dedicated methods are resolved below
            client.resolve ({
                'channel': channel,
                'data': this.safeDict (message, 'data'),
                'ts': this.safeInteger (message, 'ts'),
            }, channel);
            if (channel === 'push.personal.position') {
                this.handleSwapPosition (client, message);
                return true;
            }
            if (channel === 'push.personal.plan.order') {
                this.handleSwapTriggerOrder (client, message, 'plan');
                return true;
            }
            if (channel === 'push.personal.stop.planorder') {
                this.handleSwapTriggerOrder (client, message, 'tpsl');
                return true;
            }
            if (channel === 'push.personal.track.order') {
                this.handleSwapTriggerOrder (client, message, 'trailing');
                return true;
            }
            if (channel === 'push.personal.stop.order') {
                this.handleSwapStopOrder (client, message);
            } else if (channel === 'push.personal.liquidate.risk') {
                this.handleSwapPosition (client, message);
            }
        }
        return false;
    }

    override handleMessage (client: Client, message: Dict): void {
        const channelName = this.safeString (message, 'channel');
        if (channelName === 'rs.login') {
            if (this.safeString (message, 'data') === 'success') {
                client.subscriptions['swapAuthenticated'] = true; // eslint-disable-line ccxt-safe/no-write-through -- Authentication is scoped to this connection.
                client.resolve (true, 'swapLogin');
            }
            return;
        }
        if (channelName === 'rs.error') {
            if (!('swapAuthenticated' in client.subscriptions)) { // eslint-disable-line ccxt-safe/no-write-through -- Use the native connection's subscription lookup.
                delete client.subscriptions['login']; // eslint-disable-line ccxt-safe/no-write-through -- Permit another login after a rejected request.
            }
            const error = new ExchangeError (this.id + ' ' + this.json (message));
            client.reject (error);
            return;
        }
        if ('msg' in message) {
            this.handleSubscriptionStatus (client, message);
            return;
        }
        if (this.handleSwapChannel (client, message)) {
            return;
        }
        const c = this.safeString (message, 'c');
        let channel: Str = undefined;
        if (c === undefined) {
            channel = this.safeString (message, 'channel');
        } else {
            const parts = c.split ('@');
            channel = this.safeString (parts, 1, '');
        }
        const methods: Dict = {
            'public.deals.v3.api': this.handleTrades,
            'push.deal': this.handleTrades,
            'public.kline.v3.api': this.handleOHLCV,
            'push.kline': this.handleOHLCV,
            'public.bookTicker.v3.api': this.handleTicker,
            'public.miniTicker.v3.api': this.handleTicker,
            'public.miniTickers.v3.api': this.handleTickers,
            'push.ticker': this.handleTicker,
            'push.tickers': this.handleTickers,
            'public.increase.depth.v3.api': this.handleOrderBook,
            'push.depth': this.handleOrderBook,
            'private.orders.v3.api': this.handleOrder,
            'push.personal.order': this.handleOrder,
            'private.account.v3.api': this.handleBalance,
            'push.personal.asset': this.handleBalance,
            'private.deals.v3.api': this.handleMyTrade,
            'push.personal.order.deal': this.handleMyTrade,
            'pong': this.handlePong,
            'push.funding.rate': this.handleFundingRate,
        };
        if ((channel !== undefined) && (channel in methods)) {
            const method = methods[channel];
            method.call (this, client, message);
        }
    }

    override ping (client: Client): Dict {
        const url: string = client.url;
        const spotUrl = this.getWsUrl ('spot');
        if (url.indexOf (spotUrl) >= 0) {
            return { 'method': 'PING' };
        }
        return { 'method': 'ping' };
    }
}
