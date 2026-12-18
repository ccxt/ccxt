//  ---------------------------------------------------------------------------

import { ed25519 } from '@noble/curves/ed25519.js';
import backpackRest from '../backpack.js';
import { ArgumentsRequired, BadRequest, BadSymbol, ExchangeError, NotSupported } from '../base/errors.js';
import type { ADLEvent, Balances, Bool, Dict, Dictionary, NullableDict, Fee, Int, Market, OHLCV, Order, OrderBook, Position, Str, Strings, Ticker, Tickers, Trade, List } from '../base/types.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import Client from '../base/ws/Client.js';
import { eddsa } from '../base/functions/crypto.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class backpack extends backpackRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'unWatchBalance': true,
                'watchBidsAsks': true,
                'watchMyTrades': false,
                'watchMyADLEvent': true,
                'watchMyADLEvents': true,
                'watchOHLCV': true,
                'watchOHLCVForSymbols': true,
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'watchOrders': true,
                'watchPositions': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'unwatchBidsAsks': true,
                'unwatchOHLCV': true,
                'unwatchOHLCVForSymbols': true,
                'unwatchOrderBook': true,
                'unwatchOrderBookForSymbols': true,
                'unwatchTicker': true,
                'unwatchTickers': true,
                'unWatchTrades': true,
                'unWatchTradesForSymbols': true,
                'unWatchOrders': true,
                'unWatchPositions': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'public': 'wss://ws.backpack.exchange',
                        'private': 'wss://ws.backpack.exchange',
                    },
                },
            },
            'options': {
                'timeframes': {
                },
            },
            'streaming': {
                'ping': this.ping,
                'keepAlive': 119000,
            },
        });
    }

    /**
     * @ignore
     * @method
     * @name backpack#prepareWsStockParams
     * @description validates the stock selector before market loading and preserves it locally
     * @param {string} methodName calling method
     * @param {object} params exchange-specific parameters
     * @returns {object} local parameters with the validated stock selector
     */
    async prepareWsStockParams (methodName: string, params: Dict): Promise<Dict> {
        const [ stock, query ] = this.handleOptionBoolAndParams (params, methodName, 'stock');
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (stock === undefined) {
            return query;
        }
        return this.extend (query, { 'stock': stock });
    }

    /**
     * @ignore
     * @method
     * @name backpack#wsVenueMarketId
     * @description rejects undocumented provider and RFQ venue streams
     * @param {string} methodName calling method
     * @param {object} market resolved market
     * @param {object} params local parameters
     * @returns {string} venue market id
     */
    wsVenueMarketId (methodName: string, market: Market, params: Dict): Str {
        if (market === undefined) {
            throw new BadSymbol (this.id + ' ' + methodName + '() requires a market');
        }
        this.handleStockParams (methodName, params, market);
        const source = this.safeString (params, 'source', 'Venue');
        if ((source === 'External') || (this.safeString (market, 'executionModel') === 'rfq') || (this.safeString (market['info'], 'marketType') === 'RFQ')) {
            throw new NotSupported (this.id + ' ' + methodName + '() requires a venue order-book market; provider and RFQ streams are not documented for this method');
        }
        if (source !== 'Venue') {
            throw new BadRequest (this.id + ' ' + methodName + '() source must be Venue');
        }
        return market['id'];
    }

    /**
     * @ignore
     * @method
     * @name backpack#subscribeWsTickers
     * @description subscribes to venue statistics or stock provider streams with explicit symbol routing
     * @param {string} methodName calling method
     * @param {string[]} [symbols] unified symbols
     * @param {object} [params] local parameters
     * @param {boolean} [bidAsk] whether bid and ask data is requested
     * @param {boolean} [unwatch] whether to unsubscribe
     * @returns {object} unified tickers
     */
    async subscribeWsTickers (methodName: string, symbols: Strings = undefined, params: Dict = {}, bidAsk: boolean = false, unwatch: boolean = false): Promise<Tickers> {
        const query = await this.prepareWsStockParams (methodName, params);
        const stock = this.safeBool (query, 'stock', false);
        const explicitSource = this.safeString (query, 'source');
        const channel = this.safeString (query, 'channel');
        const normalized = this.marketSymbols (symbols, undefined, false);
        const symbolsResolved: string[] = [];
        const topics: string[] = [];
        const topicNames: string[] = [];
        const messageHashes: string[] = [];
        const url: string = this.urls['api']['ws']['public'];
        const client = this.client (url);
        const kind = (bidAsk) ? 'bidask' : 'ticker';
        for (let i = 0; i < normalized.length; i++) {
            const market = this.market (normalized[i]);
            if ((symbols === undefined) && (stock || (explicitSource === 'External') || (channel !== undefined)) && (market['stock'] !== true)) {
                continue;
            }
            const [ marketStock, marketParams ] = this.handleStockParams (methodName, query, market);
            const isRfq = this.safeString (market['info'], 'marketType') === 'RFQ';
            let source = explicitSource;
            if (source === undefined) {
                source = (isRfq && !bidAsk) ? 'External' : 'Venue';
            }
            const requestParams: Dict = this.extend (marketParams, { 'stock': marketStock, 'source': source });
            const request = this.stockDataRequest (methodName, requestParams, market);
            const tickerSymbol = this.safeString (request, 'symbol', '');
            let topic = 'ticker.' + tickerSymbol;
            if (channel !== undefined) {
                if ((channel !== 'stockPrice') && (channel !== 'stockIndicativeQuote')) {
                    throw new BadRequest (this.id + ' ' + methodName + '() channel must be stockPrice or stockIndicativeQuote');
                }
                if (market['stock'] !== true) {
                    throw new BadSymbol (this.id + ' ' + methodName + '() stock quote channels require a stock market');
                }
                const baseId = this.safeString (market, 'baseId', '');
                const ticker = baseId.replace ('.US', '');
                topic = channel + '.' + ticker;
            } else if (bidAsk) {
                if ((source === 'External') || (this.safeString (market, 'executionModel') === 'rfq') || isRfq) {
                    if (market['stock'] !== true) {
                        throw new NotSupported (this.id + ' ' + methodName + '() RFQ quote streams require a stock market');
                    }
                    const baseId = this.safeString (market, 'baseId', '');
                    const ticker = baseId.replace ('.US', '');
                    const quoteChannel = (source === 'External') ? 'stockPrice' : 'stockIndicativeQuote';
                    topic = quoteChannel + '.' + ticker;
                } else {
                    this.wsVenueMarketId (methodName, market, query);
                    topic = 'bookTicker.' + this.safeString (market, 'id', '');
                }
            } else if (source === 'External') {
                const externalBaseId = this.safeString (market, 'baseId', '');
                topic = 'externalTicker.' + externalBaseId + '_USDC';
            } else if ((this.safeString (market, 'executionModel') === 'rfq') && (market['stock'] !== true)) {
                throw new NotSupported (this.id + ' ' + methodName + '() RFQ venue tickers are only mapped for stock data');
            }
            const symbol: string = market['symbol'];
            const messageHash = kind + ':' + symbol + '@' + topic;
            const subscriptionKey = 'marketData:' + topic;
            let subscriptions = this.safeDict (client.subscriptions, subscriptionKey, {});
            if (unwatch) {
                subscriptions = this.omit (subscriptions, messageHash);
                const unsubHash = 'unsubscribe:' + messageHash;
                this.cleanUnsubscription (client, messageHash, unsubHash);
                if (bidAsk) {
                    delete this.bidsasks[symbol];
                } else {
                    delete this.tickers[symbol];
                }
            } else {
                const added: Dict = {};
                added[messageHash] = { 'symbol': symbol, 'bidAsk': bidAsk };
                subscriptions = this.extend (subscriptions, added);
                messageHashes.push (messageHash);
            }
            client.subscriptions[subscriptionKey] = subscriptions;
            const remaining: Dict = this.extend ({}, subscriptions);
            const subscriptionHashes = Object.keys (remaining);
            const subscriptionsLength = subscriptionHashes.length;
            if (!unwatch || (subscriptionsLength === 0)) {
                if (!this.inArray (topic, topics)) {
                    topicNames.push (topic);
                    topics.push (topic);
                }
            }
            symbolsResolved.push (symbol);
        }
        const symbolsResolvedLength = symbolsResolved.length;
        if (symbolsResolvedLength === 0) {
            throw new ArgumentsRequired (this.id + ' ' + methodName + '() requires at least one matching market');
        }
        const payload = this.omit (query, [ 'stock', 'source', 'interval', 'channel' ]);
        if (unwatch) {
            const topicsLength = topics.length;
            if (topicsLength > 0) {
                const request: Dict = this.extend ({ 'method': 'UNSUBSCRIBE', 'params': topics }, payload);
                const messageHash = 'unsubscribe:marketData:' + topicNames.join (',');
                this.watchMultiple (url, [ messageHash ], request);
                client.resolve (true, messageHash);
            }
        } else {
            await this.watchPublic (topics, messageHashes, payload);
        }
        if (bidAsk) {
            return this.filterByArray (this.bidsasks, 'symbol', symbolsResolved);
        }
        return this.filterByArray (this.tickers, 'symbol', symbolsResolved);
    }

    async watchPublic (topics: string[], messageHashes: string[], params: Dict = {}, unwatch: boolean = false): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url: string = this.urls['api']['ws']['public'];
        let method: Str = 'SUBSCRIBE';
        if (unwatch) {
            method = 'UNSUBSCRIBE';
        }
        const request: Dict = {
            'method': method,
            'params': topics,
        };
        const message = this.deepExtend (request, params);
        if (unwatch) {
            this.handleUnsubscriptions (url, messageHashes, message);
            return undefined;
        }
        return await this.watchMultiple (url, messageHashes, message, messageHashes);
    }

    async watchPrivate (topics: string[], messageHashes: string[], params: Dict = {}, unwatch: boolean = false, subscriptionHashes: Strings = undefined): Promise<unknown> {
        this.checkRequiredCredentials ();
        const url: string = this.urls['api']['ws']['private'];
        const instruction = 'subscribe';
        const ts = this.numberToString (this.nonce ());
        let method: Str = 'SUBSCRIBE';
        if (unwatch) {
            method = 'UNSUBSCRIBE';
        }
        const recvWindow = this.safeString2 (this.options, 'recvWindow', 'X-Window', '5000');
        const payload = 'instruction=' + instruction + '&' + 'timestamp=' + ts + '&window=' + recvWindow;
        const secretBytes = this.base64ToBinary (this.secret);
        const seed = this.arraySlice (secretBytes, 0, 32);
        const signature = eddsa (this.encode (payload), seed, ed25519);
        const request: Dict = {
            'method': method,
            'params': topics,
            'signature': [ this.apiKey, signature, ts, recvWindow ],
        };
        const message = this.deepExtend (request, params);
        if (unwatch) {
            this.handleUnsubscriptions (url, messageHashes, message);
            return undefined;
        }
        const hashes = (subscriptionHashes === undefined) ? messageHashes : subscriptionHashes;
        return await this.watchMultiple (url, messageHashes, message, hashes);
    }

    handleUnsubscriptions (url: string, messageHashes: string[], message: Dict): void {
        const client = this.client (url);
        this.watchMultiple (url, messageHashes, message, messageHashes);
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = this.safeString (messageHashes, i, '');
            const subMessageHash = messageHash.replace ('unsubscribe:', '');
            this.cleanUnsubscription (client, subMessageHash, messageHash);
            if (messageHash.indexOf ('ticker') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:ticker:', '');
                if (symbol in this.tickers) {
                    delete this.tickers[symbol];
                }
            } else if (messageHash.indexOf ('bidask') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:bidask:', '');
                if (symbol in this.bidsasks) {
                    delete this.bidsasks[symbol];
                }
            } else if (messageHash.indexOf ('candles') >= 0) {
                const splitHashes = messageHash.split (':');
                const symbol = this.safeString (splitHashes, 2);
                const timeframe = this.safeString (splitHashes, 3);
                if ((symbol !== undefined) && (timeframe !== undefined) && (symbol in this.ohlcvs)) {
                    if (timeframe in this.ohlcvs[symbol]) {
                        delete this.ohlcvs[symbol][timeframe];
                    }
                }
            } else if (messageHash.indexOf ('orderbook') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:orderbook:', '');
                if (symbol in this.orderbooks) {
                    delete this.orderbooks[symbol];
                }
            } else if (messageHash.indexOf ('trades') >= 0) {
                const symbol = messageHash.replace ('unsubscribe:trades:', '');
                if (symbol in this.trades) {
                    delete this.trades[symbol];
                }
            } else if (messageHash.indexOf ('orders') >= 0) {
                if (messageHash === 'unsubscribe:orders') {
                    // the orders cache is one ArrayCacheBySymbolById: dropping it forgets every symbol
                    this.orders = undefined;
                }
            } else if (messageHash.indexOf ('positions') >= 0) {
                // the positions cache is one ArrayCacheBySymbolById: dropping it forgets every symbol
                if (messageHash === 'unsubscribe:positions') {
                    this.positions = undefined;
                }
            }
        }
    }

    /**
     * @method
     * @name backpack#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Ticker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock data; inferred from symbol when omitted
     * @param {string} [params.source] Venue or External; RFQ ticker symbols default to External
     * @param {string} [params.interval] External ticker interval, must be 1d
     * @param {string} [params.channel] stockPrice or stockIndicativeQuote for quotes instead of statistics
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        const tickers: Dictionary<Ticker> = await this.subscribeWsTickers ('watchTicker', [ symbol ], params);
        return tickers[this.symbol (symbol)];
    }

    /**
     * @method
     * @name backpack#unWatchTicker
     * @description unWatches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Ticker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock data; inferred from symbol when omitted
     * @param {string} [params.source] Venue or External, matching the subscription
     * @param {string} [params.interval] External ticker interval, must be 1d
     * @param {string} [params.channel] stockPrice or stockIndicativeQuote, matching the subscription
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<unknown> {
        await this.subscribeWsTickers ('watchTicker', [ symbol ], params, false, true);
        return undefined;
    }

    /**
     * @method
     * @name backpack#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Ticker
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock markets only; inferred from symbols when omitted
     * @param {string} [params.source] Venue or External; RFQ ticker symbols default to External
     * @param {string} [params.interval] External ticker interval, must be 1d
     * @param {string} [params.channel] stockPrice or stockIndicativeQuote for quotes instead of statistics
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        return await this.subscribeWsTickers ('watchTickers', symbols, params);
    }

    /**
     * @method
     * @name backpack#unWatchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Ticker
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock markets only; inferred from symbols when omitted
     * @param {string} [params.source] Venue or External, matching the subscription
     * @param {string} [params.interval] External ticker interval, must be 1d
     * @param {string} [params.channel] stockPrice or stockIndicativeQuote, matching the subscription
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        await this.subscribeWsTickers ('watchTickers', symbols, params, false, true);
        return undefined;
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //     {
        //         data: {
        //             E: '1754176123312507',
        //             V: '19419526.742584',
        //             c: '3398.57',
        //             e: 'ticker',
        //             h: '3536.65',
        //             l: '3371.8',
        //             n: 17152,
        //             o: '3475.45',
        //             s: 'ETH_USDC',
        //             v: '5573.5827'
        //         },
        //         stream: 'bookTicker.ETH_USDC'
        //     }
        //
        const ticker = this.safeDict (message, 'data', {});
        const stream = this.safeString (message, 'stream', '');
        const subscriptions: Dict = this.extend ({}, this.safeDict (client.subscriptions, 'marketData:' + stream, {}));
        const hashes = Object.keys (subscriptions);
        const hashesLength = hashes.length;
        for (let i = 0; i < hashesLength; i++) {
            const messageHash = hashes[i];
            const subscription = this.safeDict (subscriptions, messageHash, {});
            const symbol = this.safeString (subscription, 'symbol');
            if (symbol === undefined) {
                continue;
            }
            const market = this.market (symbol);
            const mappedTicker: Dict = this.extend (ticker, { 's': market['id'] });
            const parsedTicker = this.parseWsTicker (mappedTicker, market);
            parsedTicker['info'] = ticker;
            this.tickers[symbol] = parsedTicker;
            client.resolve (parsedTicker, messageHash);
        }
        if (hashesLength > 0) {
            return;
        }
        const marketId = this.safeString (ticker, 's');
        const fallbackMarket = this.safeMarket (marketId);
        const fallbackSymbol = this.safeSymbol (marketId, fallbackMarket);
        const fallbackTicker = this.parseWsTicker (ticker, fallbackMarket);
        const fallbackHash = 'ticker' + ':' + fallbackSymbol;
        this.tickers[fallbackSymbol] = fallbackTicker;
        client.resolve (fallbackTicker, fallbackHash);
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         E: '1754178406415232',
        //         V: '19303818.6923',
        //         c: '3407.54',
        //         e: 'ticker',
        //         h: '3536.65',
        //         l: '3369.18',
        //         n: 17272,
        //         o: '3481.71',
        //         s: 'ETH_USDC',
        //         v: '5542.3911'
        //     }
        //
        const microseconds = this.safeInteger (ticker, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        const marketId = this.safeString (ticker, 's');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeSymbol (marketId, marketResolved);
        const last = this.safeString (ticker, 'c');
        const open = this.safeString (ticker, 'o');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': this.safeNumber (ticker, 'h'),
            'low': this.safeNumber (ticker, 'l'),
            'bid': undefined,
            'bidVolume': undefined,
            'ask': undefined,
            'askVolume': undefined,
            'vwap': undefined,
            'open': open,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': this.safeString (ticker, 'v'),
            'quoteVolume': this.safeString (ticker, 'V'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @ignore
     * @method
     * @name backpack#handleStockTicker
     * @description routes provider and indicative stock quotes without treating mid prices as trades
     * @param {object} client websocket client
     * @param {object} message stream envelope
     * @returns {boolean} whether a subscription was updated
     */
    handleStockTicker (client: Client, message: Dict): boolean {
        const data = this.safeDict (message, 'data', {});
        const stream = this.safeString (message, 'stream', '');
        const subscriptions: Dict = this.extend ({}, this.safeDict (client.subscriptions, 'marketData:' + stream, {}));
        const hashes = Object.keys (subscriptions);
        const hashesLength = hashes.length;
        for (let i = 0; i < hashesLength; i++) {
            const messageHash = hashes[i];
            const subscription = this.safeDict (subscriptions, messageHash, {});
            const symbol = this.safeString (subscription, 'symbol');
            if (symbol === undefined) {
                continue;
            }
            const market = this.market (symbol);
            const timestamp = this.safeInteger (data, 'timestamp');
            const parsed = this.safeTicker ({
                'symbol': symbol,
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'bid': this.safeString (data, 'bid'),
                'ask': this.safeString (data, 'ask'),
                'info': data,
            }, market);
            if (this.safeBool (subscription, 'bidAsk', false)) {
                this.bidsasks[symbol] = parsed;
            } else {
                this.tickers[symbol] = parsed;
            }
            client.resolve (parsed, messageHash);
        }
        return hashesLength > 0;
    }

    /**
     * @method
     * @name backpack#watchBidsAsks
     * @description watches best bid & ask for symbols
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Book-ticker
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock quotes; inferred from symbols when omitted
     * @param {string} [params.source] Venue or External; RFQ quotes default to indicative quotes
     * @param {string} [params.interval] External data interval, must be 1d
     * @param {string} [params.channel] stockPrice or stockIndicativeQuote, unavailable prices remain undefined
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        return await this.subscribeWsTickers ('watchBidsAsks', symbols, params, true);
    }

    /**
     * @method
     * @name backpack#unWatchBidsAsks
     * @description unWatches best bid & ask for symbols
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock markets only; inferred from symbols when omitted
     * @param {string} [params.source] Venue or External, matching the subscription
     * @param {string} [params.interval] External data interval, must be 1d
     * @param {string} [params.channel] stockPrice or stockIndicativeQuote, matching the subscription
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        await this.subscribeWsTickers ('watchBidsAsks', symbols, params, true, true);
        return undefined;
    }

    handleBidAsk (client: Client, message: Dict): void {
        //
        //     {
        //         data: {
        //             A: '0.4087',
        //             B: '0.0020',
        //             E: '1754517402450016',
        //             T: '1754517402449064',
        //             a: '3667.50',
        //             b: '3667.49',
        //             e: 'bookTicker',
        //             s: 'ETH_USDC',
        //             u: 1328288557
        //         },
        //         stream: 'bookTicker.ETH_USDC'
        //     }
        const data = this.safeDict (message, 'data', {});
        const stream = this.safeString (message, 'stream', '');
        const subscriptions: Dict = this.extend ({}, this.safeDict (client.subscriptions, 'marketData:' + stream, {}));
        const hashes = Object.keys (subscriptions);
        const hashesLength = hashes.length;
        for (let i = 0; i < hashesLength; i++) {
            const messageHash = hashes[i];
            const subscription = this.safeDict (subscriptions, messageHash, {});
            const symbol = this.safeString (subscription, 'symbol');
            if (symbol === undefined) {
                continue;
            }
            const market = this.market (symbol);
            const parsedBidAsk = this.parseWsBidAsk (data, market);
            this.bidsasks[symbol] = parsedBidAsk;
            client.resolve (parsedBidAsk, messageHash);
        }
        if (hashesLength > 0) {
            return;
        }
        const marketId = this.safeString (data, 's');
        const fallbackMarket = this.safeMarket (marketId);
        const fallbackSymbol = this.safeSymbol (marketId, fallbackMarket);
        const fallbackBidAsk = this.parseWsBidAsk (data, fallbackMarket);
        const fallbackHash = 'bidask' + ':' + fallbackSymbol;
        this.bidsasks[fallbackSymbol] = fallbackBidAsk;
        client.resolve (fallbackBidAsk, fallbackHash);
    }

    parseWsBidAsk (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         A: '0.4087',
        //         B: '0.0020',
        //         E: '1754517402450016',
        //         T: '1754517402449064',
        //         a: '3667.50',
        //         b: '3667.49',
        //         e: 'bookTicker',
        //         s: 'ETH_USDC',
        //         u: 1328288557
        //     }
        //
        const marketId = this.safeString (ticker, 's');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const microseconds = this.safeInteger (ticker, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        const ask = this.safeString (ticker, 'a');
        const askVolume = this.safeString (ticker, 'A');
        const bid = this.safeString (ticker, 'b');
        const bidVolume = this.safeString (ticker, 'B');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'ask': ask,
            'askVolume': askVolume,
            'bid': bid,
            'bidVolume': bidVolume,
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name backpack#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, close price, and the volume of a market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/K-Line
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects stock spot order-book candles, RFQ candles are unsupported
     * @param {string} [params.source] Venue only
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        const query = await this.prepareWsStockParams ('watchOHLCV', params);
        const result: Dict = await this.watchOHLCVForSymbols ([ [ symbol, timeframe ] ], since, limit, query);
        const bySymbol: Dict = result[symbol];
        return bySymbol[timeframe];
    }

    /**
     * @method
     * @name backpack#unWatchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/K-Line
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects stock spot order-book candles
     * @param {string} [params.source] Venue only
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchOHLCV', params);
        return await this.unWatchOHLCVForSymbols ([ [ symbol, timeframe ] ], query);
    }

    /**
     * @method
     * @name backpack#watchOHLCVForSymbols
     * @description watches historical candlestick data containing the open, high, low, close price, and the volume of a market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/K-Line
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires stock spot order-book markets, not RFQ markets
     * @param {string} [params.source] Venue only
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCVForSymbols (symbolsAndTimeframes: string[][], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Dictionary<Dictionary<OHLCV[]>>> {
        const query = await this.prepareWsStockParams ('watchOHLCVForSymbols', params);
        const symbolsLength = symbolsAndTimeframes.length;
        if (symbolsLength === 0 || !Array.isArray (symbolsAndTimeframes[0])) {
            throw new ArgumentsRequired (this.id + " watchOHLCVForSymbols() requires a an array of symbols and timeframes, like  ['ETH/USDC', '1m']");
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const topics: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsLength; i++) {
            const marketId = this.safeString (this.safeList (symbolsAndTimeframes, i), 0);
            const market = this.market (marketId);
            const tf = this.safeString (this.safeList (symbolsAndTimeframes, i), 1, '');
            const interval = this.safeString (this.timeframes, tf, tf);
            this.wsVenueMarketId ('watchOHLCVForSymbols', market, query);
            topics.push ('kline.' + interval + '.' + this.safeString (market, 'id', ''));
            messageHashes.push ('candles:' + market['symbol'] + ':' + interval);
        }
        const [ symbol, timeframe, candles ] = await this.watchPublic (topics, messageHashes, this.omit (query, [ 'stock', 'source' ])) as [string, string, ArrayCacheByTimestamp];
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = candles.getLimit (symbol, limit);
        }
        const filtered = this.filterBySinceLimit (candles, since, limitResolved, 0, true);
        return this.createOHLCVObject (symbol, timeframe, filtered);
    }

    /**
     * @method
     * @name backpack#unWatchOHLCVForSymbols
     * @description unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/K-Line
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires stock spot order-book markets
     * @param {string} [params.source] Venue only
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async unWatchOHLCVForSymbols (symbolsAndTimeframes: string[][], params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchOHLCVForSymbols', params);
        const symbolsLength = symbolsAndTimeframes.length;
        if (symbolsLength === 0 || !Array.isArray (symbolsAndTimeframes[0])) {
            throw new ArgumentsRequired (this.id + " unWatchOHLCVForSymbols() requires a an array of symbols and timeframes, like  ['ETH/USDC', '1m']");
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const topics: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsLength; i++) {
            const marketId = this.safeString (this.safeList (symbolsAndTimeframes, i), 0);
            const market = this.market (marketId);
            const tf = this.safeString (this.safeList (symbolsAndTimeframes, i), 1, '');
            const interval = this.safeString (this.timeframes, tf, tf);
            this.wsVenueMarketId ('watchOHLCVForSymbols', market, query);
            topics.push ('kline.' + interval + '.' + this.safeString (market, 'id', ''));
            messageHashes.push ('unsubscribe:candles:' + market['symbol'] + ':' + interval);
        }
        return await this.watchPublic (topics, messageHashes, this.omit (query, [ 'stock', 'source' ]), true);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         data: {
        //             E: '1754519557526056',
        //             T: '2025-08-07T00:00:00',
        //             X: false,
        //             c: '3680.520000000',
        //             e: 'kline',
        //             h: '3681.370000000',
        //             l: '3667.650000000',
        //             n: 255,
        //             o: '3670.150000000',
        //             s: 'ETH_USDC',
        //             t: '2025-08-06T22:00:00',
        //             v: '62.2621000'
        //         },
        //         stream: 'kline.2h.ETH_USDC'
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 's');
        const market = this.market (marketId);
        const symbol: string = market['symbol'];
        const stream = this.safeString (message, 'stream', '');
        const parts = stream.split ('.');
        const timeframe = this.safeString (parts, 1, '');
        const ohlcvsBySymbol: Dictionary<Dictionary<ArrayCacheByTimestamp>> = this.ohlcvs;
        const symbolOhlcvs: Dictionary<ArrayCacheByTimestamp> = this.safeDict (ohlcvsBySymbol, symbol, {});
        if (!(timeframe in symbolOhlcvs)) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            symbolOhlcvs[timeframe] = new ArrayCacheByTimestamp (limit);
            ohlcvsBySymbol[symbol] = symbolOhlcvs;
            this.ohlcvs = ohlcvsBySymbol;
        }
        const ohlcv: ArrayCacheByTimestamp = symbolOhlcvs[timeframe];
        const parsed = this.parseWsOHLCV (data);
        ohlcv.append (parsed);
        const messageHash = 'candles:' + symbol + ':' + timeframe;
        client.resolve ([ symbol, timeframe, ohlcv ], messageHash);
    }

    override parseWsOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //     {
        //         E: '1754519557526056',
        //         T: '2025-08-07T00:00:00',
        //         X: false,
        //         c: '3680.520000000',
        //         e: 'kline',
        //         h: '3681.370000000',
        //         l: '3667.650000000',
        //         n: 255,
        //         o: '3670.150000000',
        //         s: 'ETH_USDC',
        //         t: '2025-08-06T22:00:00',
        //         v: '62.2621000'
        //     },
        //
        return [
            this.parse8601 (this.safeString (ohlcv, 't')),
            this.safeNumber (ohlcv, 'o'),
            this.safeNumber (ohlcv, 'h'),
            this.safeNumber (ohlcv, 'l'),
            this.safeNumber (ohlcv, 'c'),
            this.safeNumber (ohlcv, 'v'),
        ];
    }

    /**
     * @method
     * @name backpack#watchTrades
     * @description watches information on multiple trades made in a market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Trade
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires a stock spot order-book market, RFQ public trades are unsupported
     * @param {string} [params.source] Venue only
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const query = await this.prepareWsStockParams ('watchTrades', params);
        return await this.watchTradesForSymbols ([ symbol ], since, limit, query);
    }

    /**
     * @method
     * @name backpack#unWatchTrades
     * @description unWatches from the stream channel
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Trade
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires a stock spot order-book market
     * @param {string} [params.source] Venue only
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchTrades', params);
        return await this.unWatchTradesForSymbols ([ symbol ], query);
    }

    /**
     * @method
     * @name backpack#watchTradesForSymbols
     * @description watches information on multiple trades made in a market
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Trade
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires stock spot order-book markets, not RFQ markets
     * @param {string} [params.source] Venue only
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const query = await this.prepareWsStockParams ('watchTradesForSymbols', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const symbolsLength = symbolsNormalized.length;
        if (symbolsLength === 0) {
            throw new ArgumentsRequired (this.id + ' watchTradesForSymbols() requires a non-empty array of symbols');
        }
        const topics: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            const market = this.market (symbol);
            this.wsVenueMarketId ('watchTradesForSymbols', market, query);
            topics.push ('trade.' + this.safeString (market, 'id', ''));
            messageHashes.push ('trades:' + symbol);
        }
        const trades = await this.watchPublic (topics, messageHashes, this.omit (query, [ 'stock', 'source' ])) as ArrayCache;
        const first = this.safeDict (trades, 0);
        const tradeSymbol = this.safeString (first, 'symbol');
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (tradeSymbol, limit);
        }
        const result = this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
        return this.sortBy (result, 'timestamp'); // needed bcz of https://github.com/ccxt/ccxt/actions/runs/20755599389/job/59597208008?pr=27624#step:10:537
    }

    /**
     * @method
     * @name backpack#unWatchTradesForSymbols
     * @description unWatches from the stream channel
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Trade
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires stock spot order-book markets
     * @param {string} [params.source] Venue only
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async unWatchTradesForSymbols (symbols: string[], params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchTradesForSymbols', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const symbolsLength = symbolsNormalized.length;
        if (symbolsLength === 0) {
            throw new ArgumentsRequired (this.id + ' unWatchTradesForSymbols() requires a non-empty array of symbols');
        }
        const topics: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            const market = this.market (symbol);
            this.wsVenueMarketId ('watchTradesForSymbols', market, query);
            topics.push ('trade.' + this.safeString (market, 'id', ''));
            messageHashes.push ('unsubscribe:trades:' + symbol);
        }
        return await this.watchPublic (topics, messageHashes, this.omit (query, [ 'stock', 'source' ]), true);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         data: {
        //             E: '1754601477746429',
        //             T: '1754601477744000',
        //             a: '5121860761',
        //             b: '5121861755',
        //             e: 'trade',
        //             m: false,
        //             p: '3870.25',
        //             q: '0.0008',
        //             s: 'ETH_USDC_PERP',
        //             t: 10782547
        //         },
        //         stream: 'trade.ETH_USDC_PERP'
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 's');
        const market = this.market (marketId);
        const symbol: string = market['symbol'];
        const tradesBySymbol: Dictionary<ArrayCache> = this.trades;
        if (!(symbol in tradesBySymbol)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            tradesBySymbol[symbol] = new ArrayCache (limit);
            this.trades = tradesBySymbol;
        }
        const cache: ArrayCache = tradesBySymbol[symbol];
        const trade = this.parseWsTrade (data, market);
        cache.append (trade);
        const messageHash = 'trades:' + symbol;
        client.resolve (cache, messageHash);
        client.resolve (cache, 'trades');
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //     {
        //         E: '1754601477746429',
        //         T: '1754601477744000',
        //         a: '5121860761',
        //         b: '5121861755',
        //         e: 'trade',
        //         m: false,
        //         p: '3870.25',
        //         q: '0.0008',
        //         s: 'ETH_USDC_PERP',
        //         t: 10782547
        //     }
        //
        const microseconds = this.safeInteger (trade, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        const id = this.safeString (trade, 't');
        const marketId = this.safeString (trade, 's');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const isBuyerMaker = this.safeBool (trade, 'm');
        let side: Str = undefined;
        let takerOrMaker: Str = undefined;
        if (isBuyerMaker !== undefined) {
            takerOrMaker = 'taker';
            if (isBuyerMaker) {
                side = 'sell';
            } else {
                side = 'buy';
            }
        }
        const price = this.safeString (trade, 'p');
        const amount = this.safeString (trade, 'q');
        let orderId: Str = undefined;
        if (side === 'buy') {
            orderId = this.safeString (trade, 'b');
        } else {
            orderId = this.safeString (trade, 'a');
        }
        return this.safeTrade ({
            'info': trade,
            'id': id,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'order': orderId,
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': {
                'currency': undefined,
                'cost': undefined,
            },
        }, marketResolved);
    }

    /**
     * @method
     * @name backpack#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Depth
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires a stock spot order-book market, not an RFQ market
     * @param {string} [params.source] Venue only
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        const query = await this.prepareWsStockParams ('watchOrderBook', params);
        return await this.watchOrderBookForSymbols ([ symbol ], limit, query);
    }

    /**
     * @method
     * @name backpack#watchOrderBookForSymbols
     * @see https://docs.backpack.exchange/#tag/Streams/Public/Depth
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires stock spot order-book markets, not RFQ markets
     * @param {string} [params.source] Venue only
     * @param {string} [params.method] either '/market/level2' or '/spotMarket/level2Depth5' or '/spotMarket/level2Depth50' default is '/market/level2'
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        const query = await this.prepareWsStockParams ('watchOrderBookForSymbols', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const messageHashes: string[] = [];
        const topics: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push ('orderbook:' + symbol);
            const market = this.market (symbol);
            this.wsVenueMarketId ('watchOrderBookForSymbols', market, query);
            topics.push ('depth.' + this.safeString (market, 'id', ''));
            if (!(symbol in this.orderbooks)) {
                this.orderbooks[symbol] = this.orderBook ({}, limit);
            }
        }
        const orderbook = await this.watchPublic (topics, messageHashes, this.omit (query, [ 'stock', 'source' ])) as WsOrderBook;
        return orderbook.limit ();
    }

    /**
     * @method
     * @name backpack#unWatchOrderBook
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified array of symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires a stock spot order-book market
     * @param {string} [params.source] Venue only
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchOrderBook', params);
        return await this.unWatchOrderBookForSymbols ([ symbol ], query);
    }

    /**
     * @method
     * @name backpack#unWatchOrderBookForSymbols
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string[]} symbols unified array of symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] requires stock spot order-book markets
     * @param {string} [params.source] Venue only
     * @param {string} [params.method] either '/market/level2' or '/spotMarket/level2Depth5' or '/spotMarket/level2Depth50' default is '/market/level2'
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async unWatchOrderBookForSymbols (symbols: string[], params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchOrderBookForSymbols', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const messageHashes: string[] = [];
        const topics: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push ('unsubscribe:orderbook:' + symbol);
            const market = this.market (symbol);
            this.wsVenueMarketId ('watchOrderBookForSymbols', market, query);
            topics.push ('depth.' + this.safeString (market, 'id', ''));
        }
        return await this.watchPublic (topics, messageHashes, this.omit (query, [ 'stock', 'source' ]), true);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // initial snapshot is fetched with ccxt's fetchOrderBook
        // the feed does not include a snapshot, just the deltas
        //
        //     {
        //         "data": {
        //             "E": "1754903057555305",
        //             "T": "1754903057554352",
        //             "U": 1345937436,
        //             "a": [],
        //             "b": [],
        //             "e": "depth",
        //             "s": "ETH_USDC",
        //             "u": 1345937436
        //         },
        //         "stream": "depth.ETH_USDC"
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 's');
        const symbol = this.safeSymbol (marketId);
        const orderbooks: Dictionary<WsOrderBook> = this.orderbooks;
        if (!(symbol in orderbooks)) {
            orderbooks[symbol] = this.orderBook ();
            this.orderbooks = orderbooks;
        }
        const storedOrderBook: WsOrderBook = orderbooks[symbol];
        const nonce = this.safeInteger (storedOrderBook, 'nonce');
        const deltaNonce = this.safeInteger (data, 'u');
        const messageHash = 'orderbook:' + symbol;
        if (nonce === undefined) {
            const cache: List = storedOrderBook.cache;
            const cacheSize = cache.length;
            const cacheLength = this.parseToInt (cacheSize);
            // cache the triggering delta before a synchronous snapshot can inspect the cache
            storedOrderBook.cache.push (data);
            // stock streams can be quiet, so do not wait for more deltas to fetch their snapshot
            const market = this.market (symbol);
            const isStockMarket = (market['stock'] === true) || ((marketId !== undefined) && ((marketId.indexOf ('.US_') >= 0) || (marketId.indexOf ('.HK_') >= 0)));
            const defaultSnapshotDelay = isStockMarket ? 0 : 10;
            const snapshotDelay = this.parseToInt (this.handleOption ('watchOrderBook', 'snapshotDelay', defaultSnapshotDelay));
            if (cacheLength === snapshotDelay) {
                this.spawn (this.loadOrderBook, client, messageHash, symbol, undefined, {});
            }
            return;
        } else if ((deltaNonce !== undefined) && (nonce > deltaNonce)) {
            return;
        }
        this.handleBookDelta (storedOrderBook, data);
        client.resolve (storedOrderBook, messageHash);
    }

    override handleBookDelta (orderbook: WsOrderBook, delta: Dict | List): void {
        const microseconds = this.safeInteger (delta, 'T', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
        orderbook['nonce'] = this.safeInteger (delta, 'u');
        const bids = this.safeList (delta, 'b', []);
        const asks = this.safeList (delta, 'a', []);
        const book: Dict = orderbook;
        this.handleBidAsks (book['bids'], bids);
        this.handleBidAsks (book['asks'], asks);
    }

    handleBidAsks (bookSide: OrderBookSide, bidAsks: List): void {
        for (let i = 0; i < bidAsks.length; i++) {
            const bidAsk = this.parseOrderBookBidAsk (bidAsks[i]);
            bookSide.storeArray (bidAsk);
        }
    }

    override getCacheIndex (orderbook: NullableDict, cache: List): number {
        //
        // {"E":"1759338824897386","T":"1759338824895616","U":1662976171,"a":[],"b":[["117357.0","0.00000"]],"e":"depth","s":"BTC_USDC_PERP","u":1662976171}
        const firstDelta = this.safeDict (cache, 0);
        const nonce = this.safeInteger (orderbook, 'nonce');
        const firstDeltaStart = this.safeInteger (firstDelta, 'U');
        const cacheLength = cache.length;
        if (nonce === undefined) {
            return cacheLength;
        }
        if (firstDeltaStart === undefined) {
            return -1;
        }
        if (nonce < firstDeltaStart - 1) {
            return -1;
        }
        for (let i = 0; i < cacheLength; i++) {
            const delta = this.safeDict (cache, i);
            const deltaStart = this.safeInteger (delta, 'U');
            const deltaEnd = this.safeInteger (delta, 'u');
            if ((deltaStart === undefined) || (deltaEnd === undefined)) {
                return cacheLength;
            }
            if ((nonce >= deltaStart - 1) && (nonce < deltaEnd)) {
                return i;
            }
        }
        return cacheLength;
    }

    /**
     * @method
     * @name backpack#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Order-update
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock orders, RFQ markets use account.rfqUpdate
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        const query = await this.prepareWsStockParams ('watchOrders', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            this.handleStockParams ('watchOrders', query, market);
        }
        const symbolResolved: Str = (market !== undefined) ? market['symbol'] : symbol;
        let topic = 'account.orderUpdate';
        let messageHash = 'orders';
        if (market !== undefined) {
            topic = 'account.orderUpdate.' + this.safeString (market, 'id', '');
            if (this.safeString (market, 'executionModel') === 'rfq') {
                topic = 'account.rfqUpdate.' + this.safeString (market, 'id', '');
            }
            messageHash = 'orders:' + market['symbol'];
        }
        const topics = [ topic ];
        if (market === undefined) {
            topics.push ('account.rfqUpdate');
        }
        const orders = await this.watchPrivate (topics, [ messageHash ], this.omit (query, 'stock')) as ArrayCacheBySymbolById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        const filtered = this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
        if (this.safeBool (query, 'stock', false)) {
            return this.filterStockStructures (filtered) as Order[];
        }
        return filtered;
    }

    /**
     * @method
     * @name backpack#unWatchOrders
     * @description unWatches information on multiple orders made by the user
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Order-update
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock order subscriptions
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async unWatchOrders (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchOrders', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            this.handleStockParams ('watchOrders', query, market);
        }
        let topic = 'account.orderUpdate';
        let messageHash = 'unsubscribe:orders';
        if (market !== undefined) {
            topic = 'account.orderUpdate.' + this.safeString (market, 'id', '');
            if (this.safeString (market, 'executionModel') === 'rfq') {
                topic = 'account.rfqUpdate.' + this.safeString (market, 'id', '');
            }
            messageHash = 'unsubscribe:orders:' + market['symbol'];
        }
        const topics = [ topic ];
        if (market === undefined) {
            topics.push ('account.rfqUpdate');
        }
        return await this.watchPrivate (topics, [ messageHash ], this.omit (query, 'stock'), true);
    }

    /**
     * @method
     * @name backpack#watchMyADLEvents
     * @description watches account auto-deleveraging fills
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Order-update
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of ADL event structures
     */
    override async watchMyADLEvents (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const market = (symbol === undefined) ? undefined : this.market (symbol);
        if ((market !== undefined) && !this.safeBool (market, 'swap')) {
            throw new NotSupported (this.id + ' watchMyADLEvents() supports swap markets only');
        }
        const symbolResolved = (market === undefined) ? undefined : this.safeString (market, 'symbol');
        const topic = (market === undefined) ? 'account.orderUpdate' : 'account.orderUpdate.' + this.safeString (market, 'id', '');
        const messageHash = (symbolResolved === undefined) ? 'myADLEvents' : 'myADLEvents:' + symbolResolved;
        const subscriptionHash = (symbolResolved === undefined) ? 'orders' : 'orders:' + symbolResolved;
        const events = await this.watchPrivate ([ topic ], [ messageHash ], params, false, [ subscriptionHash ]) as ADLEvent[];
        return this.filterBySymbolSinceLimit (events, symbolResolved, since, limit, true);
    }

    handleOrder (client: Client, message: Dict): void {
        //
        //     {
        //         data: {
        //             E: '1754939110175843',
        //             O: 'USER',
        //             Q: '4.30',
        //             S: 'Bid',
        //             T: '1754939110174703',
        //             V: 'RejectTaker',
        //             X: 'New',
        //             Z: '0',
        //             e: 'orderAccepted',
        //             f: 'GTC',
        //             i: '5406825793',
        //             o: 'MARKET',
        //             q: '0.0010',
        //             r: false,
        //             s: 'ETH_USDC',
        //             t: null,
        //             z: '0'
        //         },
        //         stream: 'account.orderUpdate.ETH_USDC'
        //     }
        //
        const messageHash = 'orders';
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 's');
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const event = this.safeString (data, 'e', '');
        const fillAmount = this.safeNumber (data, 'l', 0);
        if ((event === 'orderFill') && (this.safeString (data, 'O') === 'ADL_AUTOCLOSE') && (fillAmount !== undefined) && (fillAmount > 0)) {
            const timestamp = this.parseToInt (this.safeInteger2 (data, 'T', 'E', 0) / 1000);
            this.handleADLEvents (client, [ {
                'info': data,
                'id': this.safeString (data, 't'),
                'type': 'execution',
                'symbol': symbol,
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'side': this.parseWsOrderSide (this.safeString (data, 'S')),
                'price': this.safeNumber (data, 'L'),
                'amount': fillAmount,
            } ], true);
        }
        let parsed: Order;
        if ((event.indexOf ('rfq') === 0) || (event.indexOf ('quote') === 0)) {
            parsed = this.parseWsRfqOrder (data, market);
        } else {
            parsed = this.parseWsOrder (data, market);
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

    /**
     * @ignore
     * @method
     * @name backpack#parseWsRfqOrder
     * @description maps documented RFQ lifecycle fields to the REST order parser without inventing fills or fees
     * @param {object} data RFQ update payload
     * @param {object} [market] resolved RFQ market
     * @returns {object} unified order
     */
    parseWsRfqOrder (data: Dict, market: Market = undefined): Order {
        const event = this.safeString (data, 'e', '');
        const quoteEvent = event.indexOf ('quote') === 0;
        const microseconds = this.safeInteger (data, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        const request: Dict = {
            'rfqId': this.safeString (data, 'R'),
            'clientId': this.safeString (data, 'C'),
            'symbol': this.safeString (data, 's'),
            'side': this.safeString (data, 'S'),
            'quantity': this.safeString (data, 'q'),
            'quoteQuantity': this.safeString (data, 'Q'),
            'price': this.safeString (data, 'p'),
            'status': this.safeString (data, 'X'),
            'createdAt': timestamp,
            'submissionTime': this.safeInteger (data, 'w'),
            'expiryTime': this.safeInteger (data, 'W'),
            'systemOrderType': this.safeString (data, 'o'),
        };
        if (quoteEvent) {
            request['id'] = this.safeString (data, 'u');
        }
        const marketResolved = this.safeMarket (this.safeString (data, 's'), market);
        const parsed = this.parseOrder (request, marketResolved);
        parsed['info'] = data;
        if (event === 'rfqFilled') {
            const tradeMicroseconds = this.safeInteger (data, 'T', 0);
            parsed['lastTradeTimestamp'] = this.parseToInt (tradeMicroseconds / 1000);
        }
        return parsed;
    }

    /**
     * @method
     * @name backpack#watchBalance
     * @description watches absolute capital-account asset updates accumulated since subscription, without an initial snapshot
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Balance-update
     * @param {object} [params] extra exchange-specific parameters
     * @param {boolean} [params.stock] return tokenized stock assets only; explicit because this method has no symbol
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        const query = await this.prepareWsStockParams ('watchBalance', params);
        const stock = this.safeBool (query, 'stock', false);
        if (stock && (this.safeList (this.options, 'securities') === undefined)) {
            await this.fetchSecurities ();
        }
        const response = await this.watchPrivate ([ 'account.balanceUpdate' ], [ 'balance' ], this.omit (query, 'stock'));
        const balances: Dict = this.safeDict ({ 'balances': response }, 'balances', {});
        if (stock) {
            const securities = this.safeList (this.options, 'securities', []);
            const result: Dict = { 'timestamp': this.safeInteger (balances, 'timestamp'), 'datetime': this.safeString (balances, 'datetime'), 'info': this.safeDict (balances, 'info') };
            for (let i = 0; i < securities.length; i++) {
                const security = this.safeDict (securities, i, {});
                const code = this.safeCurrencyCode (this.safeString (security, 'asset'));
                if (code === undefined) {
                    continue;
                }
                const account = this.safeDict (balances, code);
                if (account !== undefined) {
                    result[code] = account;
                }
            }
            return this.safeBalance (result);
        }
        return this.safeBalance (balances);
    }

    /**
     * @method
     * @name backpack#unWatchBalance
     * @description unsubscribes from all capital-account asset updates
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Balance-update
     * @param {object} [params] extra exchange-specific parameters
     * @param {boolean} [params.stock] accepts the tokenized stock view selector; explicit because this method has no symbol
     * @returns {object} unsubscription result
     */
    async unWatchBalance (params: Dict = {}): Promise<unknown> {
        const query = await this.prepareWsStockParams ('watchBalance', params);
        return await this.watchPrivate ([ 'account.balanceUpdate' ], [ 'unsubscribe:balance' ], this.omit (query, 'stock'), true);
    }

    /**
     * @ignore
     * @method
     * @name backpack#handleBalance
     * @description merges absolute asset balances using the REST capital parser
     * @param {object} client websocket client
     * @param {object} message stream envelope
     * @returns {boolean} whether a balance was updated
     */
    handleBalance (client: Client, message: Dict): boolean {
        const data = this.safeDict (message, 'data', {});
        const assetId = this.safeString (data, 'a');
        if (assetId === undefined) {
            return false;
        }
        const assets = this.safeDict (this.options, 'wsBalanceAssets', {});
        assets[assetId] = { 'available': this.safeString (data, 'A'), 'locked': this.safeString (data, 'L'), 'staked': this.safeString (data, 'S') };
        this.options['wsBalanceAssets'] = assets;
        const response = this.parseBalance (assets);
        const parsed: Dict = this.safeDict ({ 'balances': response }, 'balances', {});
        const microseconds = this.safeInteger (data, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        parsed['timestamp'] = timestamp;
        parsed['datetime'] = this.iso8601 (timestamp);
        parsed['info'] = assets;
        this.balance = parsed;
        client.resolve (parsed, 'balance');
        return true;
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        //
        //     {
        //         E: '1754939110175879',
        //         L: '4299.16',
        //         N: 'ETH',
        //         O: 'USER',
        //         Q: '4.30',
        //         S: 'Bid',
        //         T: '1754939110174705',
        //         V: 'RejectTaker',
        //         X: 'Filled',
        //         Z: '4.299160',
        //         e: 'orderFill',
        //         f: 'GTC',
        //         i: '5406825793',
        //         l: '0.0010',
        //         m: false,
        //         n: '0.000001',
        //         o: 'MARKET',
        //         q: '0.0010',
        //         r: false,
        //         s: 'ETH_USDC',
        //         t: 2888471,
        //         z: '0.0010'
        //     },
        //
        const id = this.safeString (order, 'i');
        const clientOrderId = this.safeString (order, 'c');
        const microseconds = this.safeInteger (order, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        const status = this.parseWsOrderStatus (this.safeString (order, 'X'), market);
        const marketId = this.safeString (order, 's');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const type = this.safeStringLower (order, 'o');
        const timeInForce = this.safeString (order, 'f');
        const side = this.parseWsOrderSide (this.safeString (order, 'S'));
        const price = this.safeString (order, 'p');
        const triggerPrice = this.safeNumber (order, 'P');
        const amount = this.safeString (order, 'q');
        const cost = this.safeString (order, 'Z');
        const filled = this.safeString (order, 'l');
        let fee: Fee = undefined;
        const feeCurrency = this.safeString (order, 'N');
        if (feeCurrency !== undefined) {
            fee = {
                'currency': feeCurrency,
                'cost': undefined,
            };
        }
        return this.safeOrder ({
            'id': id,
            'clientOrderId': clientOrderId,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'status': status,
            'symbol': symbol,
            'type': type,
            'timeInForce': timeInForce,
            'side': side,
            'price': price,
            'stopPrice': undefined,
            'triggerPrice': triggerPrice,
            'average': undefined,
            'amount': amount,
            'cost': cost,
            'filled': filled,
            'remaining': undefined,
            'fee': fee,
            'trades': undefined,
            'info': order,
        }, marketResolved);
    }

    parseWsOrderStatus (status: Str, market: Market = undefined): Str {
        const statuses: Dict = {
            'New': 'open',
            'Filled': 'closed',
            'Cancelled': 'canceled',
            'Expired': 'canceled',
            'PartiallyFilled': 'open',
            'TriggerPending': 'open',
            'TriggerFailed': 'rejected',
        };
        return this.safeString (statuses, status, status);
    }

    parseWsOrderSide (side: Str): Str {
        const sides: Dict = {
            'Bid': 'buy',
            'Ask': 'sell',
        };
        return this.safeString (sides, side, side);
    }

    /**
     * @method
     * @name backpack#watchPositions
     * @description watch all open positions
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Position-update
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
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const messageHashes: string[] = [];
        const topics: string[] = [];
        if (symbolsNormalized !== undefined) {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const symbol = symbolsNormalized[i];
                messageHashes.push ('positions' + ':' + symbol);
                const marketId: string = this.safeString (this.market (symbol), 'id', '');
                topics.push ('account.positionUpdate.' + marketId);
            }
        } else {
            messageHashes.push ('positions');
            topics.push ('account.positionUpdate');
        }
        const positions = await this.watchPrivate (topics, messageHashes, params) as Position[];
        if (this.newUpdates) {
            return positions;
        }
        return this.filterBySymbolsSinceLimit (this.positions, symbolsNormalized, since, limit, true);
    }

    /**
     * @method
     * @name backpack#unWatchPositions
     * @description unWatches from the stream channel
     * @see https://docs.backpack.exchange/#tag/Streams/Private/Position-update
     * @param {string[]} [symbols] list of unified market symbols to watch positions for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async unWatchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const messageHashes: string[] = [];
        const topics: string[] = [];
        if (symbolsNormalized !== undefined) {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const symbol = symbolsNormalized[i];
                messageHashes.push ('unsubscribe:positions' + ':' + symbol);
                const marketId: string = this.safeString (this.market (symbol), 'id', '');
                topics.push ('account.positionUpdate.' + marketId);
            }
        } else {
            messageHashes.push ('unsubscribe:positions');
            topics.push ('account.positionUpdate');
        }
        return await this.watchPrivate (topics, messageHashes, params, true);
    }

    handlePositions (client: Client, message: Dict): void {
        //
        //     {
        //         data: {
        //             B: '4236.36',
        //             E: '1754943862040486',
        //             M: '4235.88650933',
        //             P: '-0.000473',
        //             Q: '0.0010',
        //             T: '1754943862040487',
        //             b: '4238.479',
        //             e: 'positionOpened',
        //             f: '0.02',
        //             i: 5411399049,
        //             l: '0',
        //             m: '0.0125',
        //             n: '4.23588650933',
        //             p: '0',
        //             q: '0.0010',
        //             s: 'ETH_USDC_PERP'
        //         },
        //         stream: 'account.positionUpdate'
        //     }
        //
        const messageHash = 'positions';
        const data = this.safeDict (message, 'data', {});
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolById ();
        }
        const cache = this.positions;
        const parsedPosition = this.parseWsPosition (data);
        const microseconds = this.safeInteger (data, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        parsedPosition['timestamp'] = timestamp;
        parsedPosition['datetime'] = this.iso8601 (timestamp);
        cache.append (parsedPosition);
        const symbolSpecificMessageHash = messageHash + ':' + this.safeString (parsedPosition, 'symbol', '');
        client.resolve ([ parsedPosition ], messageHash);
        client.resolve ([ parsedPosition ], symbolSpecificMessageHash);
    }

    parseWsPosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         B: '4236.36',
        //         E: '1754943862040486',
        //         M: '4235.88650933',
        //         P: '-0.000473',
        //         Q: '0.0010',
        //         T: '1754943862040487',
        //         b: '4238.479',
        //         e: 'positionOpened',
        //         f: '0.02',
        //         i: 5411399049,
        //         l: '0',
        //         m: '0.0125',
        //         n: '4.23588650933',
        //         p: '0',
        //         q: '0.0010',
        //         s: 'ETH_USDC_PERP'
        //     }
        //
        const id = this.safeString (position, 'i');
        const marketId = this.safeString (position, 's');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol: string = this.safeString (marketResolved, 'symbol', '');
        const notional = this.safeString (position, 'n');
        const liquidationPrice = this.safeString (position, 'l');
        const entryPrice = this.safeString (position, 'b');
        const realizedPnl = this.safeString (position, 'p');
        const unrealisedPnl = this.safeString (position, 'P');
        const contracts = this.safeString (position, 'Q');
        const markPrice = this.safeString (position, 'M');
        const netQuantity = this.safeNumber (position, 'q');
        let hedged: Bool = false;
        let side: Str = undefined;
        if (netQuantity !== undefined) {
            side = 'long';
            if (0 > netQuantity) {
                side = 'short';
            }
        } else {
            hedged = undefined;
        }
        const microseconds = this.safeInteger (position, 'E', 0);
        const timestamp = this.parseToInt (microseconds / 1000);
        const maintenanceMarginPercentage = this.safeNumber (position, 'm');
        const initialMarginPercentage = this.safeNumber (position, 'f');
        return this.safePosition ({
            'info': position,
            'id': id,
            'symbol': symbol,
            'notional': notional,
            'marginMode': undefined,
            'liquidationPrice': liquidationPrice,
            'entryPrice': entryPrice,
            'realizedPnl': realizedPnl,
            'unrealizedPnl': unrealisedPnl,
            'percentage': undefined,
            'contracts': contracts,
            'contractSize': undefined,
            'markPrice': markPrice,
            'side': side,
            'hedged': hedged,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'maintenanceMargin': undefined,
            'maintenanceMarginPercentage': maintenanceMarginPercentage,
            'collateral': undefined,
            'initialMargin': undefined,
            'initialMarginPercentage': initialMarginPercentage,
            'leverage': undefined,
            'marginRatio': undefined,
        });
    }

    override handleMessage (client: Client, message: Dict): void {
        if (this.handleErrorMessage (client, message) !== true) {
            return;
        }
        const data = this.safeDict (message, 'data');
        const event = this.safeString (data, 'e');
        if ((event === 'stockPrice') || (event === 'stockIndicativeQuote')) {
            this.handleStockTicker (client, message);
        } else if (event === 'balanceUpdate') {
            this.handleBalance (client, message);
        } else if ((event === 'rfqAccepted') || (event === 'rfqCandidate') || (event === 'rfqAcceptedBinding') || (event === 'rfqFilled') || (event === 'rfqCancelled') || (event === 'quoteAccepted') || (event === 'quoteCancelled')) {
            this.handleOrder (client, message);
        } else if ((event === 'ticker') || (event === 'externalTicker')) {
            this.handleTicker (client, message);
        } else if (event === 'bookTicker') {
            this.handleBidAsk (client, message);
        } else if (event === 'kline') {
            this.handleOHLCV (client, message);
        } else if (event === 'trade') {
            this.handleTrades (client, message);
        } else if (event === 'depth') {
            this.handleOrderBook (client, message);
        } else if (event === 'orderAccepted' || event === 'orderUpdate' || event === 'orderFill' || event === 'orderCancelled' || event === 'orderExpired' || event === 'orderModified' || event === 'triggerPlaced' || event === 'triggerFailed') {
            this.handleOrder (client, message);
        } else if (event === 'positionAdjusted' || event === 'positionOpened' || event === 'positionClosed' || event === 'positionUpdated') {
            this.handlePositions (client, message);
        }
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     {
        //         id: null,
        //         error: {
        //             code: 4006,
        //             message: 'Invalid stream'
        //         }
        //     }
        //
        const error = this.safeDict (message, 'error', {});
        const code = this.safeInteger (error, 'code');
        try {
            if (code !== undefined) {
                const msg = this.safeString (error, 'message', '');
                throw new ExchangeError (this.id + ' ' + msg);
            }
            return true;
        } catch (e) {
            client.reject (e);
        }
        return true;
    }
}
