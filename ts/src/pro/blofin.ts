
//  ---------------------------------------------------------------------------

import { sha256 } from '@noble/hashes/sha2.js';
import blofinRest from '../blofin.js';
import { NotSupported, ArgumentsRequired, ExchangeError } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheByTimestamp, ArrayCacheBySymbolBySide } from '../base/ws/Cache.js';
import type { Dictionary, Int, Market, Trade, OrderBook, Strings, Ticker, Tickers, OHLCV, Balances, Str, Order, Position, FundingRate, List, Dict, NullableList, ADL } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

//  ---------------------------------------------------------------------------

export default class blofin extends blofinRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchFundingRate': true,
                'watchFundingRates': false,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchBidsAsks': true,
                'watchOHLCV': true,
                'watchOHLCVForSymbols': true,
                'watchOrders': true,
                'watchOrdersForSymbols': true,
                'watchPositions': true,
                'watchPositionADLRank': true,
                'watchPositionsADLRank': true,
                'unWatchTrades': true,
                'unWatchTradesForSymbols': true,
                'unWatchOHLCV': true,
                'unWatchOHLCVForSymbols': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'swap': {
                            'public': 'wss://openapi.blofin.com/ws/public',
                            'private': 'wss://openapi.blofin.com/ws/private',
                        },
                    },
                },
                'test': {
                    'ws': {
                        'swap': {
                            'public': 'wss://demo-trading-openapi.blofin.com/ws/public',
                            'private': 'wss://demo-trading-openapi.blofin.com/ws/private',
                        },
                    },
                },
            },
            'options': {
                'defaultType': 'swap',
                'tradesLimit': 1000,
                'watchPositionADLRank': { 'requirePositionId': true },
                // orderbook channel can be one from:
                //  - "books": 200 depth levels will be pushed in the initial full snapshot. Incremental data will be pushed every 100 ms for the changes in the order book during that period of time.
                //  - "books5": 5 depth levels snapshot will be pushed every time. Snapshot data will be pushed every 100 ms when there are changes in the 5 depth levels snapshot.
                'watchOrderBook': {
                    'channel': 'books',
                },
                'watchOrderBookForSymbols': {
                    'channel': 'books',
                },
            },
            'streaming': {
                'ping': this.ping,
                'keepAlive': 25000, // 30 seconds max
            },
        });
    }

    override ping (client: Client): string {
        return 'ping';
    }

    /**
     * @method
     * @name blofin#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.blofin.com/index.html#ws-trades-channel
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        params['callerMethodName'] = 'watchTrades';
        return await this.watchTradesForSymbols ([ symbol ], since, limit, params);
    }

    /**
     * @method
     * @name blofin#watchTradesForSymbols
     * @description get the list of most recent trades for a list of symbols
     * @see https://docs.blofin.com/index.html#ws-trades-channel
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const trades = await this.watchMultipleWrapper (true, 'trades', 'watchTradesForSymbols', symbols, params) as ArrayCache;
        const firstMarket = this.safeDict (trades, 0);
        const firstSymbol = this.safeString (firstMarket, 'symbol');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (firstSymbol, limit);
        }
        const result = this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
        return this.sortBy (result, 'timestamp'); // needed bcz of https://github.com/ccxt/ccxt/actions/runs/20755599430/job/59597237029?pr=27624#step:11:611
    }

    /**
     * @method
     * @name blofin#unWatchTrades
     * @description unWatches the list of most recent trades for a particular symbol
     * @see https://docs.blofin.com/index.html#ws-trades-channel
     * @param {string} symbol unified symbol of the market to unwatch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        params['callerMethodName'] = 'unWatchTrades';
        return await this.unWatchTradesForSymbols ([ symbol ], params);
    }

    /**
     * @method
     * @name blofin#unWatchTradesForSymbols
     * @description unWatches the list of most recent trades for a list of symbols
     * @see https://docs.blofin.com/index.html#ws-trades-channel
     * @param {string[]} symbols unified symbols of the markets to unwatch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchTradesForSymbols (symbols: string[], params: Dict = {}): Promise<unknown> {
        return await this.unsubscribeMultipleWrapper ('trades', 'unWatchTradesForSymbols', symbols, params);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //       arg: {
        //         channel: "trades",
        //         instId: "DOGE-USDT",
        //       },
        //       data : [
        //         <same object as shown in REST example>,
        //         ...
        //       ]
        //     }
        //
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel');
        const data: NullableList = this.safeList (message, 'data');
        if (data === undefined) {
            return;
        }
        for (let i = 0; i < data.length; i++) {
            const rawTrade = this.safeDict (data, i, {});
            const trade = this.parseWsTrade (rawTrade);
            const symbol = this.safeString (trade, 'symbol', '');
            if (!(symbol in this.trades)) {
                const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
                this.trades[symbol] = new ArrayCache (limit);
            }
            const stored = this.trades[symbol];
            stored.append (trade);
            if (channelName !== undefined) {
                const messageHash = channelName + ':' + symbol;
                client.resolve (stored, messageHash);
            }
        }
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        return this.parseTrade (this.extend ({}, trade), market);
    }

    /**
     * @method
     * @name blofin#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.blofin.com/index.html#ws-order-book-channel
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        params['callerMethodName'] = 'watchOrderBook';
        return await this.watchOrderBookForSymbols ([ symbol ], limit, params);
    }

    /**
     * @method
     * @name blofin#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.blofin.com/index.html#ws-order-book-channel
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.depth] the type of order book to subscribe to, default is 'depth/increase100', also accepts 'depth5' or 'depth20' or depth50
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ callerMethodName, paramsCallerMethodName ] = this.handleParamString (params, 'callerMethodName', 'watchOrderBookForSymbols');
        const [ channelName, paramsChannel ] = this.handleOptionStringAndParams (paramsCallerMethodName, callerMethodName, 'channel', 'books');
        // due to some problem, temporarily disable other channels
        if (channelName !== 'books') {
            throw new NotSupported (this.id + ' ' + callerMethodName + '() at this moment ' + channelName + ' is not supported, coming soon');
        }
        const orderbook = await this.watchMultipleWrapper (true, channelName, callerMethodName, symbols, paramsChannel) as WsOrderBook;
        return orderbook.limit ();
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //   {
        //     arg: {
        //         channel: "books",
        //         instId: "DOGE-USDT",
        //     },
        //     action: "snapshot", // can be 'snapshot' or 'update'
        //     data: {
        //         asks: [   [ 0.08096, 1 ], [ 0.08097, 123 ], ...   ],
        //         bids: [   [ 0.08095, 4 ], [ 0.08094, 237 ], ...   ],
        //         ts: "1707491587909",
        //         prevSeqId: "0", // in case of 'update' there will be some value, less then seqId
        //         seqId: "3374250786",
        //     },
        // }
        //
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel');
        const data = this.safeDict (message, 'data');
        const marketId = this.safeString (arg, 'instId');
        const market = this.safeMarket (marketId, undefined, undefined, 'swap');
        const symbol = market['symbol'];
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ();
        }
        const orderbook = this.orderbooks[symbol];
        const timestamp = this.safeInteger (data, 'ts');
        const action = this.safeString (message, 'action');
        if (action === 'snapshot') {
            const orderBookSnapshot: Dict = this.parseOrderBook (data, symbol, timestamp);
            orderBookSnapshot['nonce'] = this.safeInteger (data, 'seqId');
            orderbook.reset (orderBookSnapshot);
        } else {
            const asks = this.safeList (data, 'asks', []);
            const bids = this.safeList (data, 'bids', []);
            this.handleDeltasWithKeys (orderbook['asks'], asks);
            this.handleDeltasWithKeys (orderbook['bids'], bids);
            orderbook['timestamp'] = timestamp;
            orderbook['datetime'] = this.iso8601 (timestamp);
        }
        this.orderbooks[symbol] = orderbook;
        if (channelName !== undefined) {
            const messageHash = channelName + ':' + symbol;
            client.resolve (orderbook, messageHash);
        }
    }

    /**
     * @method
     * @name blofin#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.blofin.com/index.html#ws-tickers-channel
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        params['callerMethodName'] = 'watchTicker';
        const market = this.market (symbol);
        const symbolValue = market['symbol'];
        const result = await this.watchTickers ([ symbolValue ], params);
        return this.safeDict (result, symbolValue) as Ticker;
    }

    /**
     * @method
     * @name blofin#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://docs.blofin.com/index.html#ws-tickers-channel
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' watchTickers() requires a list of symbols');
        }
        const ticker = await this.watchMultipleWrapper (true, 'tickers', 'watchTickers', symbols, params);
        if (this.newUpdates) {
            const tickers: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                tickers[tickerSymbol] = ticker;
            }
            return tickers;
        }
        const tickerSymbols: string[] = this.marketSymbols (symbols, undefined, true, true);
        return this.filterByArray (this.tickers, 'symbol', tickerSymbols);
    }

    handleTicker (client: Client, message: Dict): void {
        //
        // message
        //
        //     {
        //         arg: {
        //             channel: "tickers",
        //             instId: "DOGE-USDT",
        //         },
        //         data: [
        //             <same object as shown in REST example>
        //         ],
        //     }
        //
        this.handleBidAsk (client, message);
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel');
        const data: List = this.safeList (message, 'data') as List;
        for (let i = 0; i < data.length; i++) {
            const ticker = this.parseTicker (this.safeDict (data, i, {}));
            const symbol = this.safeString (ticker, 'symbol', '');
            this.tickers[(symbol as string)] = ticker;
            if (channelName !== undefined) {
                const messageHash = channelName + ':' + symbol;
                client.resolve (this.tickers[(symbol as string)], messageHash);
            }
        }
    }

    /**
     * @method
     * @name blofin#watchBidsAsks
     * @description watches best bid & ask for symbols
     * @see https://docs.blofin.com/index.html#ws-tickers-channel
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsList: string[] = this.marketSymbols (symbols, undefined, false, true);
        const firstMarket = this.market (symbolsList[0]);
        const channel = 'tickers';
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBidsAsks', firstMarket, params);
        if ((marketType !== 'swap') || firstMarket['spot']) {
            throw new NotSupported (this.id + ' watchBidsAsks() only supports swap markets');
        }
        const typeUrls: Dict = this.safeDict (this.urls['api']['ws'], marketType, {});
        const url = this.safeString (typeUrls, 'public');
        const messageHashes: List = [];
        const args: List = [];
        for (let i = 0; i < symbolsList.length; i++) {
            const market = this.market (symbolsList[i]);
            messageHashes.push ('bidask:' + market['symbol']);
            args.push ({
                'channel': channel,
                'instId': market['id'],
            });
        }
        const request = this.getSubscriptionRequest (args);
        const ticker = await this.watchMultiple (url, messageHashes, this.deepExtend (request, paramsMarketType), messageHashes);
        if (this.newUpdates) {
            const tickers: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                tickers[tickerSymbol] = ticker;
            }
            return tickers;
        }
        return this.filterByArray (this.bidsasks, 'symbol', symbolsList);
    }

    handleBidAsk (client: Client, message: Dict): void {
        const data: List = this.safeList (message, 'data') as List;
        for (let i = 0; i < data.length; i++) {
            const ticker = this.parseWsBidAsk (this.safeDict (data, i, {}));
            const symbol = this.safeString (ticker, 'symbol', '');
            const messageHash = 'bidask:' + symbol;
            this.bidsasks[(symbol as string)] = ticker;
            client.resolve (ticker, messageHash);
        }
    }

    parseWsBidAsk (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'instId');
        const marketResolved: Market = this.safeMarket (marketId, market, '-', 'swap');
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger (ticker, 'ts');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'ask': this.safeString (ticker, 'askPrice'),
            'askVolume': this.safeString (ticker, 'askSize'),
            'bid': this.safeString (ticker, 'bidPrice'),
            'bidVolume': this.safeString (ticker, 'bidSize'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name blofin#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        params['callerMethodName'] = 'watchOHLCV';
        const result = await this.watchOHLCVForSymbols ([ [ symbol, timeframe ] ], since, limit, params);
        const symbolResult: Dict = this.safeDict (result, symbol, {});
        return this.safeList (symbolResult, timeframe, []);
    }

    /**
     * @method
     * @name blofin#watchOHLCVForSymbols
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.blofin.com/index.html#ws-candlesticks-channel
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCVForSymbols (symbolsAndTimeframes: string[][], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Dictionary<Dictionary<OHLCV[]>>> {
        const symbolsLength = symbolsAndTimeframes.length;
        if (symbolsLength === 0 || this.safeList (symbolsAndTimeframes, 0) === undefined) {
            throw new ArgumentsRequired (this.id + " watchOHLCVForSymbols() requires a an array of symbols and timeframes, like  [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]");
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ symbol, timeframe, candles ] = await this.watchMultipleWrapper (true, 'candle', 'watchOHLCVForSymbols', symbolsAndTimeframes, params) as List;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = candles.getLimit (symbol, limit);
        }
        const filtered = this.filterBySinceLimit (candles, since, limitResolved, 0, true);
        return this.createOHLCVObject (symbol, timeframe, filtered);
    }

    /**
     * @method
     * @name blofin#unWatchOHLCV
     * @description unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.blofin.com/index.html#ws-candlesticks-channel
     * @param {string} symbol unified symbol of the market to unwatch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<unknown> {
        params['callerMethodName'] = 'unWatchOHLCV';
        return await this.unWatchOHLCVForSymbols ([ [ symbol, timeframe ] ], params);
    }

    /**
     * @method
     * @name blofin#unWatchOHLCVForSymbols
     * @description unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.blofin.com/index.html#ws-candlesticks-channel
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to unwatch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchOHLCVForSymbols (symbolsAndTimeframes: string[][], params: Dict = {}): Promise<unknown> {
        const symbolsLength = symbolsAndTimeframes.length;
        if (symbolsLength === 0 || !Array.isArray (symbolsAndTimeframes[0])) {
            throw new ArgumentsRequired (this.id + " unWatchOHLCVForSymbols() requires a an array of symbols and timeframes, like  [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]");
        }
        return await this.unsubscribeMultipleWrapper ('candle', 'unWatchOHLCVForSymbols', symbolsAndTimeframes, params);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        // message
        //
        //     {
        //         arg: {
        //             channel: "candle1m",
        //             instId: "DOGE-USDT",
        //         },
        //         data: [
        //             [ same object as shown in REST example ]
        //         ],
        //     }
        //
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel');
        const data: List = this.safeList (message, 'data') as List;
        const marketId = this.safeString (arg, 'instId');
        const market = this.safeMarket (marketId, undefined, undefined, 'swap');
        const symbol: string = this.safeString (market, 'symbol', '');
        const interval = (channelName as string).replace ('candle', '');
        const unifiedTimeframe = this.findTimeframe (interval);
        if (unifiedTimeframe === undefined) {
            return;
        }
        const symbolOhlcvs: Dict = this.safeDict (this.ohlcvs, symbol, {});
        if (!(unifiedTimeframe in symbolOhlcvs)) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
            this.ohlcvs[symbol][unifiedTimeframe] = new ArrayCacheByTimestamp (limit);
        }
        const stored = this.ohlcvs[symbol][unifiedTimeframe];
        for (let i = 0; i < data.length; i++) {
            const candle = this.safeList (data, i, []);
            const parsed = this.parseOHLCV (candle, market);
            stored.append (parsed);
        }
        const resolveData = [ symbol, unifiedTimeframe, stored ];
        const messageHash = 'candle' + interval + ':' + symbol;
        client.resolve (resolveData, messageHash);
    }

    /**
     * @method
     * @name blofin#watchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://docs.blofin.com/index.html#ws-account-channel
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.authenticate ();
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBalance', undefined, params);
        if (marketType === 'spot') {
            throw new NotSupported (this.id + ' watchBalance() is not supported for spot markets yet');
        }
        const messageHash = marketType + ':balance';
        const sub: Dict = {
            'channel': 'account',
        };
        const request = this.getSubscriptionRequest ([ sub ]);
        const typeUrls: Dict = this.safeDict (this.urls['api']['ws'], marketType, {});
        const url = this.safeString (typeUrls, 'private');
        return await this.watch (url, messageHash, this.deepExtend (request, paramsMarketType), messageHash);
    }

    handleBalance (client: Client, message: Dict): void {
        //
        //     {
        //         arg: {
        //           channel: "account",
        //         },
        //         data: <same object as shown in REST example>,
        //     }
        //
        const marketType = 'swap'; // for now
        // merge the parsed update into the existing balance object instead of
        // replacing it: a consumer awakened by an earlier message holds a
        // reference to this.balance[marketType], and Client.resolve is a no-op
        // while nobody is awaiting, so a replaced object would make updates
        // landing in that window invisible to the consumer forever (same class
        // as issue #26773); the free/used/total aggregates are rebuilt from
        // the merged currencies by safeBalance
        this.balance[marketType] = this.safeDict (this.balance, marketType, {});
        const parsed: Dict = this.parseWsBalance (message);
        const marketBalance: Dict = this.safeDict (this.balance, marketType, {});
        const reserved = [ 'free', 'used', 'total' ];
        const keys = Object.keys (parsed);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (this.inArray (key, reserved)) {
                continue;
            }
            marketBalance[key] = parsed[key];
        }
        this.balance[marketType] = marketBalance;
        this.balance[marketType] = this.safeBalance (marketBalance);
        const messageHash = marketType + ':balance';
        client.resolve (this.balance[marketType], messageHash);
    }

    parseWsBalance (message: Dict): Balances {
        return this.parseBalance (message);
    }

    /**
     * @method
     * @name blofin#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://docs.blofin.com/index.html#ws-order-channel
     * @see https://docs.blofin.com/index.html#ws-algo-orders-channel
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.trigger] set to true for trigger orders
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        params['callerMethodName'] = 'watchOrders';
        if (symbol !== undefined) {
            await this.loadMarkets ();
            return await this.watchOrdersForSymbols ([ this.symbol (symbol) ], since, limit, params);
        }
        return await this.watchOrdersForSymbols ([], since, limit, params);
    }

    /**
     * @method
     * @name blofin#watchOrdersForSymbols
     * @description watches information on multiple orders made by the user across multiple symbols
     * @see https://docs.blofin.com/index.html#ws-order-channel
     * @see https://docs.blofin.com/index.html#ws-algo-orders-channel
     * @param {string[]} symbols
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.trigger] set to true for trigger orders
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure
     */
    override async watchOrdersForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const trigger = this.safeBool2 (params, 'stop', 'trigger');
        const paramsOmitted: Dict = this.omit (params, [ 'stop', 'trigger' ]);
        let channel: Str = 'orders';
        if (trigger === true) {
            channel = 'orders-algo';
        }
        const orders = await this.watchMultipleWrapper (false, channel, 'watchOrdersForSymbols', symbols, paramsOmitted) as ArrayCacheBySymbolById;
        // every symbol shares one orders cache, so filter by the requested symbols and count
        // per symbol only when exactly one is requested
        let requestedSymbols: Strings = undefined;
        let countSymbol: Str = undefined;
        const unifiedSymbols = this.marketSymbols (symbols, undefined, true);
        if (unifiedSymbols !== undefined) {
            const symbolsLength = unifiedSymbols.length;
            if (symbolsLength > 0) {
                requestedSymbols = unifiedSymbols;
            }
            if (symbolsLength === 1) {
                countSymbol = unifiedSymbols[0];
            }
        }
        let limitResolved = limit;
        if (this.newUpdates) {
            if (countSymbol !== undefined) {
                limitResolved = orders.getLimit (countSymbol, limit);
            } else {
                // updated orders move to the end of the shared cache, so the newest entries across all
                // symbols are exactly this read's updates; take them before filtering by symbol
                const newCount: Int = orders.getLimit (undefined, undefined);
                if (newCount === 0) {
                    // another watcher already took the count, and a limit of 0 would return the whole cache
                    return [];
                }
                const newest = this.filterBySinceLimit (orders, undefined, newCount, 'timestamp', true);
                return this.filterBySymbolsSinceLimit (newest, requestedSymbols, since, limit, true);
            }
        }
        return this.filterBySymbolsSinceLimit (orders, requestedSymbols, since, limitResolved, true);
    }

    handleOrders (client: Client, message: Dict): void {
        //
        //     {
        //         action: 'update',
        //         arg: { channel: 'orders' },
        //         data: [
        //           <same object as shown in REST example>
        //         ]
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const orders = this.orders;
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel');
        const data: List = this.safeList (message, 'data') as List;
        const symbols: string[] = [];
        for (let i = 0; i < data.length; i++) {
            const order = this.parseWsOrder (this.safeDict (data, i, {}));
            orders.append (order);
            symbols.push (this.safeString (order, 'symbol', ''));
        }
        // resolve only after the whole frame is stored, so a consumer that runs concurrently (go) never sees it half applied
        for (let i = 0; i < symbols.length; i++) {
            if (channelName !== undefined) {
                client.resolve (orders, channelName + ':' + this.safeString (symbols, i, ''));
            }
            client.resolve (orders, channelName);
        }
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        return this.parseOrder (this.extend ({}, order), market);
    }

    /**
     * @method
     * @name blofin#watchPositions
     * @see https://docs.blofin.com/index.html#ws-positions-channel
     * @description watch all open positions
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const newPositions = await this.watchMultipleWrapper (false, 'positions', 'watchPositions', symbols, params) as Position[];
        if (this.newUpdates) {
            return newPositions;
        }
        return this.filterBySymbolsSinceLimit (this.positions, symbols, since, limit);
    }

    /**
     * @method
     * @name blofin#watchPositionsADLRank
     * @see https://docs.blofin.com/index.html#ws-positions-channel
     * @description watch private position auto deleveraging ranks
     * @param {string[]} [symbols] unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API
     * @returns {object[]} a list of auto deleveraging rank structures
     */
    override async watchPositionsADLRank (symbols: Strings = undefined, params: Dict = {}): Promise<ADL[]> {
        await this.authenticate ();
        await this.loadMarkets ();
        while (true) {
            const positions = await this.watchMultipleWrapper (false, 'positions', 'watchPositions', symbols, params) as List;
            const ranks: ADL[] = this.parsePositionADLRanks (positions);
            const ranksLength = ranks.length;
            if (ranksLength > 0) {
                return ranks;
            }
        }
    }

    handlePositions (client: Client, message: Dict): void {
        //
        //     {
        //         arg: { channel: 'positions' },
        //         data: [
        //           <same object as shown in REST example>
        //         ]
        //     }
        //
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const cache = this.positions;
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel', '');
        const data: List = this.safeList (message, 'data') as List;
        const newPositions: List = [];
        for (let i = 0; i < data.length; i++) {
            const position = this.parsePosition (this.safeDict (data, i, {}));
            newPositions.push (this.extend ({}, position));
            cache.append (position);
        }
        const symbols: Dict = {};
        for (let i = 0; i < newPositions.length; i++) {
            const symbol = this.safeString (newPositions[i], 'symbol');
            if (symbol !== undefined) {
                symbols[symbol] = true;
            }
        }
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            const symbol = keys[i];
            const positions = this.filterByArray (newPositions, 'symbol', [ symbol ], false);
            client.resolve (positions, channelName + ':' + symbol);
        }
        if (channelName !== undefined) {
            client.resolve (newPositions, channelName);
        }
    }

    /**
     * @method
     * @name blofin#watchFundingRate
     * @description watch the current funding rate
     * @see https://docs.blofin.com/index.html#ws-funding-rate-channel
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async watchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchFundingRate', market, params);
        if ((marketType !== 'swap') || market['spot']) {
            throw new NotSupported (this.id + ' watchFundingRate() only supports swap markets');
        }
        const messageHash = 'fundingRate:' + market['symbol'];
        const requestParams: Dict = {
            'channel': 'funding-rate',
            'instId': market['id'],
        };
        const request = this.getSubscriptionRequest ([ requestParams ]);
        const typeUrls: Dict = this.safeDict (this.urls['api']['ws'], marketType, {});
        const url = this.safeString (typeUrls, 'public');
        return await this.watch (url, messageHash, this.deepExtend (request, paramsMarketType), messageHash);
    }

    handleFundingRate (client: Client, message: Dict): void {
        //
        //     {
        //         "arg": {
        //             "channel": "funding-rate",
        //             "instId": "BTC-USDT"
        //         },
        //         "data": [
        //             {
        //                 "instId": "BTC-USDT",
        //                 "fundingRate": "0.00007873240488719234",
        //                 "fundingTime": "1771430400000"
        //             }
        //         ]
        //     }
        //
        const data = this.safeList (message, 'data', []);
        const first = this.safeDict (data, 0, {});
        const fundingRate = this.parseFundingRate (first);
        const symbol = this.safeString (fundingRate, 'symbol', '');
        this.fundingRates[(symbol as string)] = fundingRate;
        const messageHash = 'fundingRate:' + symbol;
        client.resolve (fundingRate, messageHash);
    }

    async watchMultipleWrapper (isPublic: boolean, channelName: string, callerMethodName: string, symbolsArray: NullableList = undefined, params: Dict = {}): Promise<unknown> {
        // underlier method for all watch-multiple symbols
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ callerMethodNameOption, paramsCallerMethodName ] = this.handleParamString (params, 'callerMethodName', callerMethodName);
        // if OHLCV method are being called, then symbols would be symbolsAndTimeframes (multi-dimensional) array
        const isOHLCV = (channelName === 'candle');
        const symbolsRaw = (isOHLCV && (symbolsArray !== undefined)) ? this.getListFromArrayIndex (symbolsArray, 0) : symbolsArray;
        const symbols = this.marketSymbols (symbolsRaw, undefined, true, true);
        let firstMarket: Market = undefined;
        const firstSymbol = this.safeString (symbols, 0);
        if (firstSymbol !== undefined) {
            firstMarket = this.market (firstSymbol);
            this.checkSpotMarket (firstMarket, callerMethodNameOption);
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams (callerMethodNameOption, firstMarket, paramsCallerMethodName);
        if (marketType === undefined) {
            throw new NotSupported (this.id + ' ' + callerMethodNameOption + '() could not resolve the market type');
        }
        if (marketType !== 'swap') {
            throw new NotSupported (this.id + ' ' + callerMethodNameOption + '() does not support ' + marketType + ' markets yet');
        }
        let rawSubscriptions: List = [];
        const messageHashes: List = [];
        const symbolsLength = (symbols === undefined) ? 0 : symbols.length;
        if ((symbols !== undefined) && (symbolsLength > 0)) {
            for (let i = 0; i < symbols.length; i++) {
                const current = symbols[i];
                let market: Market = undefined;
                let interval: string = '';
                if (isOHLCV) {
                    market = this.market (current);
                    const tf: string = this.safeString (this.safeList (symbolsArray, i), 1, '');
                    interval = this.safeString (this.timeframes, tf, tf);
                } else {
                    market = this.market (current);
                }
                const channel: string = '' + channelName + interval;
                const topic: Dict = {
                    'channel': channel,
                    'instId': market['id'],
                };
                rawSubscriptions.push (topic);
                messageHashes.push (channel + ':' + market['symbol']);
            }
        } else {
            rawSubscriptions.push ({ 'channel': channelName });
            messageHashes.push (channelName);
        }
        // private channel are difference, they only need plural channel name for multiple symbols
        if (this.inArray (channelName, [ 'orders', 'orders-algo', 'positions' ])) {
            rawSubscriptions = [ { 'channel': channelName } ];
        }
        const request = this.getSubscriptionRequest (rawSubscriptions);
        let privateOrPublic: Str = 'private';
        if (isPublic === true) {
            privateOrPublic = 'public';
        }
        const typeUrls: Dict = this.safeDict (this.urls['api']['ws'], marketType, {});
        const url = this.safeString (typeUrls, privateOrPublic);
        const subscriptionHashes = (channelName === 'positions') ? [ 'positions-channel' ] : messageHashes;
        return await this.watchMultiple (url, messageHashes, this.deepExtend (request, paramsMarketType), subscriptionHashes);
    }

    async unsubscribeMultipleWrapper (channelName: string, callerMethodName: string, symbolsArray: List, params: Dict = {}): Promise<unknown> {
        // underlier method for the public unWatch* methods, sends the same topics as watchMultipleWrapper
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ callerMethodNameOption, paramsCallerMethodName ] = this.handleParamString (params, 'callerMethodName', callerMethodName);
        const isOHLCV = (channelName === 'candle');
        let symbols: string[] = [];
        if (isOHLCV) {
            symbols = this.marketSymbols (this.getListFromArrayIndex (symbolsArray, 0), undefined, false, true);
        } else {
            symbols = this.marketSymbols (symbolsArray, undefined, false, true);
        }
        const firstMarket = this.market (this.safeString (symbols, 0));
        this.checkSpotMarket (firstMarket, callerMethodNameOption);
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams (callerMethodNameOption, firstMarket, paramsCallerMethodName);
        if (marketType !== 'swap') {
            throw new NotSupported (this.id + ' ' + callerMethodNameOption + '() does not support ' + marketType + ' markets yet');
        }
        const topics: List = [];
        const messageHashes: List = [];
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market (this.safeString (symbols, i));
            let interval: string = '';
            if (isOHLCV) {
                const tf: string = this.safeString (this.safeList (symbolsArray, i), 1, '');
                interval = this.safeString (this.timeframes, tf, tf);
            }
            const channel: string = channelName + interval;
            const topic: Dict = {
                'channel': channel,
                'instId': market['id'],
            };
            topics.push (topic);
            messageHashes.push ('unsubscribe:' + channel + ':' + market['symbol']);
        }
        const request: Dict = {
            'op': 'unsubscribe',
            'args': topics,
        };
        const url: string = this.urls['api']['ws']['swap']['public'];
        return await this.watchMultiple (url, messageHashes, this.deepExtend (request, paramsMarketType), messageHashes);
    }

    handleUnsubscription (client: Client, message: Dict): void {
        //
        //     {
        //         "event": "unsubscribe",
        //         "arg": {
        //             "channel": "candle1m",
        //             "instId": "BTC-USDT"
        //         }
        //     }
        //
        const arg = this.safeDict (message, 'arg', {});
        const channel = this.safeString (arg, 'channel', '');
        const marketId = this.safeString (arg, 'instId');
        const market = this.safeMarket (marketId, undefined, undefined, 'swap');
        const symbol = market['symbol'];
        const subMessageHash = channel + ':' + symbol;
        if (channel === 'trades') {
            this.cleanCache ({ 'topic': 'trades', 'symbols': [ symbol ] });
            const unsubHash = 'unsubscribe:' + subMessageHash;
            this.cleanUnsubscription (client, subMessageHash, unsubHash);
        } else if (channel.startsWith ('candle')) {
            const interval = channel.replace ('candle', '');
            const timeframe = this.findTimeframe (interval);
            if (timeframe !== undefined) {
                this.cleanCache ({ 'topic': 'ohlcv', 'symbolsAndTimeframes': [ [ symbol, timeframe ] ] });
            }
            const unsubHash = 'unsubscribe:' + subMessageHash;
            this.cleanUnsubscription (client, subMessageHash, unsubHash);
        }
    }

    getSubscriptionRequest (args: List): Dict {
        return {
            'op': 'subscribe',
            'args': args,
        };
    }

    override handleTextMessage (client: Client, message: string): void {
        if (message === 'pong') {
            client.lastPong = this.milliseconds ();
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // message examples
        //
        // {
        //   arg: {
        //     channel: "trades",
        //     instId: "DOGE-USDT",
        //   },
        //   event: "subscribe"
        // }
        //
        // incoming data updates' examples can be seen under each handler method
        //
        const methods: Dict = {
            // public
            'trades': this.handleTrades,
            'books': this.handleOrderBook,
            'tickers': this.handleTicker,
            'candle': this.handleOHLCV, // candle1m, candle5m, etc
            // private
            'account': this.handleBalance,
            'orders': this.handleOrders,
            'orders-algo': this.handleOrders,
            'positions': this.handlePositions,
            'funding-rate': this.handleFundingRate,
        };
        const event = this.safeString (message, 'event');
        if (event === 'subscribe') {
            return;
        } else if (event === 'unsubscribe') {
            this.handleUnsubscription (client, message);
            return;
        } else if (event === 'login') {
            if ('authenticate_hash' in client.futures) {
                const future = client.futures['authenticate_hash'];
                future.resolve (true);
            }
            return;
        } else if (event === 'error') {
            throw new ExchangeError (this.id + ' error: ' + this.json (message));
        }
        const arg = this.safeDict (message, 'arg');
        const channelName = this.safeString (arg, 'channel');
        if (channelName === undefined) {
            return;
        }
        if (channelName in methods) {
            const method = methods[channelName];
            method.call (this, client, message);
        } else if (channelName.indexOf ('candle') >= 0) {
            this.handleOHLCV (client, message);
        }
    }

    async authenticate (params: Dict = {}): Promise<boolean> {
        this.checkRequiredCredentials ();
        const messageHash = 'authenticate_hash';
        const marketType = 'swap'; // for now
        const typeUrls: Dict = this.safeDict (this.urls['api']['ws'], marketType, {});
        const url = this.safeString (typeUrls, 'private');
        const client = this.client (url);
        const future = client.reusableFuture (messageHash);
        const authenticated = this.safeBool (client.subscriptions, messageHash);
        if (authenticated === undefined) {
            const milliseconds = this.milliseconds ();
            const timestamp = milliseconds.toString ();
            const nonce = this.uuid ();
            const auth = '/users/self/verify' + 'GET' + timestamp + nonce;
            const signature = this.stringToBase64 (this.hmac (this.encode (auth), this.encode (this.secret), sha256));
            const request: Dict = {
                'op': 'login',
                'args': [
                    {
                        'apiKey': this.apiKey,
                        'passphrase': this.password,
                        'timestamp': timestamp,
                        'nonce': nonce,
                        'sign': signature,
                    },
                ],
            };
            this.watch (url, messageHash, this.deepExtend (request, params), messageHash);
        }
        return await future;
    }
}
