//  ---------------------------------------------------------------------------

import toobitRest from '../toobit.js';
import { ArgumentsRequired, AuthenticationError, ExchangeError, NotSupported } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Int, Str, Bool, Ticker, OrderBook, Order, Trade, OHLCV, Dict, Dictionary, List, Market, Strings, Tickers, BalanceAccount, Balances, Position, Fee } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class toobit extends toobitRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'watchMyTrades': true,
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
                'unWatchOHLCV': true,
                'unWatchOHLCVForSymbols': true,
                'unWatchOrderBook': true,
                'unWatchOrderBookForSymbols': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchTrades': true,
                'unWatchTradesForSymbols': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'common': 'wss://stream.toobit.com',
                    },
                },
            },
            'options': {
                'ws': {
                    'timeframes': {
                        '1m': '1m',
                        '3m': '3m',
                        '5m': '5m',
                        '15m': '15m',
                        '30m': '30m',
                        '1h': '1h',
                        '2h': '2h',
                        '4h': '4h',
                        '6h': '6h',
                        '8h': '8h',
                        '12h': '12h',
                        '1d': '1d',
                        '1w': '1w',
                        '1M': '1M',
                    },
                    'watchOrderBookForSymbols': {
                        'channel': 'depth', // depth, diffDepth
                    },
                    'listenKeyRefreshRate': 1200000, // 20 mins
                },
            },
            'streaming': {
                'keepAlive': (60 - 1) * 5 * 1000, // every 5 minutes
                'ping': this.ping,
            },
            'exceptions': {
                'ws': {
                    'exact': {
                    },
                },
            },
        });
    }

    override ping (client: Client): Dict {
        return {
            'ping': this.milliseconds (),
        };
    }

    override handleListMessage (client: Client, message: List): void {
        for (let i = 0; i < message.length; i++) {
            // a non-object element reads as {}, which carries no event name and is ignored
            this.handleListItem (client, this.safeDict (message, i, {}));
        }
    }

    handleListItem (client: Client, item: Dict): void {
        // private streams
        const event = this.safeString (item, 'e');
        if (event !== undefined) {
            this.handleStreamMessage (client, item, event);
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // public
        //
        //     {
        //         topic: "trade",
        //         symbol: "DOGEUSDT",
        //         symbolName: "DOGEUSDT",
        //         params: {
        //             realtimeInterval: "24h",
        //             binary: "false",
        //         },
        //         data: [
        //             {
        //                 v: "4864732022868004630",
        //                 t: 1757243788405,
        //                 p: "0.21804",
        //                 q: "80",
        //                 m: true,
        //             },
        //         ],
        //         f: true,  // initial first snapshot or not
        //         sendTime: 1757244002117,
        //         shared: false,
        //     }
        //
        // private
        //
        //     [
        //       {
        //         e: 'outboundContractAccountInfo',
        //         E: '1758228398234',
        //         T: true,
        //         W: true,
        //         D: true,
        //         B: [ [Object] ]
        //       }
        //     ]
        //
        const topic = this.safeString (message, 'topic');
        if (this.handleErrorMessage (client, message) === true) {
            return;
        }
        //
        // handle ping-pong: { ping: 1758540450000 }
        //
        const pongTimestamp = this.safeInteger (message, 'pong');
        if (pongTimestamp !== undefined) {
            this.handleIncomingPong (client, pongTimestamp);
            return;
        }
        if (topic !== undefined) {
            this.handleStreamMessage (client, message, topic);
        }
    }

    handleStreamMessage (client: Client, message: Dict, topic: string): void {
        if (topic === 'trade') {
            this.handleTrades (client, message);
        } else if (topic === 'kline') {
            this.handleOHLCV (client, message);
        } else if (topic === 'realtimes') {
            this.handleTickers (client, message);
        } else if (topic === 'depth') {
            this.handleOrderBookPartialSnapshot (client, message);
        } else if (topic === 'diffDepth') {
            this.handleOrderBook (client, message);
        } else if ((topic === 'outboundAccountInfo') || (topic === 'outboundContractAccountInfo')) {
            this.handleBalance (client, message);
        } else if ((topic === 'executionReport') || (topic === 'contractExecutionReport')) {
            this.handleOrder (client, message);
        } else if (topic === 'ticketInfo') {
            this.handleMyTrade (client, message);
        } else if (topic === 'outboundContractPositionInfo') {
            this.handlePositions (client, message);
        }
    }

    handleIncomingPong (client: Client, pongTimestamp: Int): void {
        client.lastPong = pongTimestamp;
    }

    /**
     * @method
     * @name toobit#watchTrades
     * @description watches information on multiple trades made in a market
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#trade-streams
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        return await this.watchTradesForSymbols ([ symbol ], since, limit, params);
    }

    /**
     * @method
     * @name toobit#watchTradesForSymbols
     * @description get the list of most recent trades for a list of symbols
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#trade-streams
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.name] the name of the method to call, 'trade' or 'aggTrade', default is 'trade'
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const messageHashes: List = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push ('trade::' + symbol);
        }
        const marketIds = this.marketIds (symbolsNormalized);
        const request: Dict = {
            'symbol': marketIds.join (','),
            'topic': 'trade',
            'event': 'sub',
        };
        const trades: ArrayCache = await this.watchMultiple ((this.urls['api']['ws']['common'] as string) + '/quote/ws/v1', messageHashes, this.extend (request, params), messageHashes);
        const first = this.safeDict (trades, 0);
        const tradeSymbol = this.safeString (first, 'symbol');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (tradeSymbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name toobit#unWatchTrades
     * @description unsubscribes from the trades channel
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#trade-streams
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<boolean> {
        return await this.unWatchTradesForSymbols ([ symbol ], params);
    }

    /**
     * @method
     * @name toobit#unWatchTradesForSymbols
     * @description unsubscribes from the trades channel for a list of symbols
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#trade-streams
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchTradesForSymbols (symbols: string[], params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchTradesForSymbols() requires a symbols argument');
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const subHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            subHashes.push ('trade::' + symbolsNormalized[i]);
        }
        const marketIds = this.marketIds (symbolsNormalized);
        const subscription: Dict = {
            'topic': 'trades',
            'symbols': symbolsNormalized,
            'subHashes': subHashes,
        };
        return await this.unSubscribePublic ('trade', marketIds.join (','), subscription, params);
    }

    /**
     * @ignore
     * @method
     * @name toobit#unSubscribePublic
     * @description sends a single cancel request for the symbols of a public topic and drops the subscriptions and their cache
     * @param {string} rawTopic exchange topic name: trade, kline_1m, realtimes, depth or diffDepth
     * @param {string} symbolValue comma-separated market ids
     * @param {object} subscription watch hashes and cache keys to clean after sending
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true
     */
    async unSubscribePublic (rawTopic: string, symbolValue: string, subscription: Dict, params: Dict = {}): Promise<boolean> {
        const url = (this.urls['api']['ws']['common'] as string) + '/quote/ws/v1';
        const client = this.client (url);
        const subHashes: string[] = this.safeList (subscription, 'subHashes', []);
        let subscribed = false;
        for (let i = 0; i < subHashes.length; i++) {
            const subHash = this.safeString (subHashes, i, '');
            if (subHash in client.subscriptions) {
                subscribed = true;
                break;
            }
        }
        const request: Dict = {
            'symbol': symbolValue,
            'topic': rawTopic,
            'event': 'cancel',
        };
        const message = this.extend (request, params);
        if (subscribed) {
            // Queue behind the subscribe. Toobit sends no acknowledgement, so wait for the write.
            await this.sendWsMessage (url, message);
        } else {
            // A repeated cancel is harmless on an open socket. Do not connect just to cancel.
            try {
                await client.send (message);
            } catch (e) {
                return true;
            }
        }
        for (let i = 0; i < subHashes.length; i++) {
            const subHash = this.safeString (subHashes, i, '');
            const unsubHash = 'unsubscribe::' + subHash;
            this.cleanUnsubscription (client, subHash, unsubHash);
        }
        if ((rawTopic === 'depth') || (rawTopic === 'diffDepth')) {
            // Both book channels share the cache for a symbol.
            const otherChannel = (rawTopic === 'depth') ? 'diffDepth' : 'depth';
            const symbols: string[] = this.safeList (subscription, 'symbols', []);
            for (let i = 0; i < symbols.length; i++) {
                const symbol = this.safeString (symbols, i, '');
                const otherHash = 'orderBook::' + symbol + '::' + otherChannel;
                if (!(otherHash in client.subscriptions)) {
                    this.cleanCache ({ 'topic': 'orderbook', 'symbols': [ symbol ] });
                }
            }
        } else {
            this.cleanCache (subscription);
        }
        return true;
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         symbol: "DOGEUSDT",
        //         symbolName: "DOGEUSDT",
        //         topic: "trade",
        //         params: {
        //             realtimeInterval: "24h",
        //             binary: "false",
        //         },
        //         data: [
        //             {
        //                 v: "4864732022868004630",
        //                 t: 1757243788405,
        //                 p: "0.21804",
        //                 q: "80",
        //                 m: true,
        //             },
        //         ],
        //         f: true,  // initial first snapshot or not
        //         sendTime: 1757244002117,
        //         shared: false,
        //     }
        //
        const marketId = this.safeString (message, 'symbol');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        const messageHash = 'trade::' + symbol;
        if (!(messageHash in client.subscriptions)) {
            // a frame toobit pushed before it processed a cancel request, which it does not acknowledge
            return;
        }
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        const data = this.safeList (message, 'data', []);
        const parsedTrades = this.arrayConcat (this.parseWsTrades (data, market), []);
        for (let i = 0; i < parsedTrades.length; i++) {
            stored.append (parsedTrades[i]);
        }
        client.resolve (stored, messageHash);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        return this.parseTrade (this.extend ({}, trade), market);
    }

    /**
     * @method
     * @name toobit#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#kline-candlestick-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#kline-candlestick-streams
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
        const bySymbol: Dict = result[symbol];
        return bySymbol[timeframe];
    }

    /**
     * @method
     * @name toobit#watchOHLCVForSymbols
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#kline-candlestick-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#kline-candlestick-streams
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCVForSymbols (symbolsAndTimeframes: string[][], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Dictionary<Dictionary<OHLCV[]>>> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url = (this.urls['api']['ws']['common'] as string) + '/quote/ws/v1';
        const messageHashes: List = [];
        const timeframes = this.safeDict (this.options['ws'], 'timeframes', {});
        const marketIds: string[] = [];
        let selectedTimeframe: string = '';
        for (let i = 0; i < symbolsAndTimeframes.length; i++) {
            const data = this.safeList (symbolsAndTimeframes, i);
            const symbolStr = this.safeString (data, 0, '');
            const market = this.market (symbolStr);
            const marketId: string = this.safeString (market, 'id', '');
            const unfiedTimeframe: string = this.safeString (data, 1, '1m');
            const rawTimeframe: string = this.safeString (timeframes, unfiedTimeframe, unfiedTimeframe);
            if (selectedTimeframe !== '' && selectedTimeframe !== rawTimeframe) {
                throw new NotSupported (this.id + ' watchOHLCVForSymbols() only supports a single timeframe for all symbols');
            } else {
                selectedTimeframe = this.safeString (timeframes, unfiedTimeframe, unfiedTimeframe);
            }
            marketIds.push (marketId);
            messageHashes.push ('ohlcv::' + symbolStr + '::' + unfiedTimeframe);
        }
        const request: Dict = {
            'symbol': marketIds.join (','),
            'topic': 'kline_' + selectedTimeframe,
            'event': 'sub',
        };
        const [ symbol, timeframe, stored ] = await this.watchMultiple (url, messageHashes, this.extend (request, params), messageHashes);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = stored.getLimit (symbol, limit);
        }
        const filtered = this.filterBySinceLimit (stored, since, limitResolved, 0, true);
        return this.createOHLCVObject (symbol, timeframe, filtered);
    }

    /**
     * @method
     * @name toobit#unWatchOHLCV
     * @description unsubscribes from the candlestick channel
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#kline-candlestick-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#kline-candlestick-streams
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<boolean> {
        return await this.unWatchOHLCVForSymbols ([ [ symbol, timeframe ] ], params);
    }

    /**
     * @method
     * @name toobit#unWatchOHLCVForSymbols
     * @description unsubscribes from the candlestick channel for a list of symbols
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#kline-candlestick-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#kline-candlestick-streams
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to unsubscribe from, example [['BTC/USDT', '1m'], ['LTC/USDT', '1m']], a single timeframe for all symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchOHLCVForSymbols (symbolsAndTimeframes: string[][], params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const timeframes = this.safeDict (this.options['ws'], 'timeframes', {});
        const symbols: string[] = [];
        const subHashes: string[] = [];
        const cleanedPairs: string[][] = [];
        let selectedTimeframe: Str = undefined;
        for (let i = 0; i < symbolsAndTimeframes.length; i++) {
            const data = this.safeList (symbolsAndTimeframes, i);
            const symbolStr = this.safeString (data, 0, '');
            const market = this.market (symbolStr);
            const symbol = market['symbol'];
            const unifiedTimeframe = this.safeString (data, 1, '1m');
            const rawTimeframe = this.safeString (timeframes, unifiedTimeframe, unifiedTimeframe);
            if (selectedTimeframe !== undefined && selectedTimeframe !== rawTimeframe) {
                throw new NotSupported (this.id + ' unWatchOHLCVForSymbols() only supports a single timeframe for all symbols');
            } else {
                selectedTimeframe = rawTimeframe;
            }
            symbols.push (symbol);
            subHashes.push ('ohlcv::' + symbolStr + '::' + unifiedTimeframe);
            cleanedPairs.push ([ symbol, unifiedTimeframe ]);
        }
        if (selectedTimeframe === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchOHLCVForSymbols() requires at least one symbol and timeframe');
        }
        const marketIds = this.marketIds (symbols);
        const subscription: Dict = {
            'topic': 'ohlcv',
            'symbolsAndTimeframes': cleanedPairs,
            'subHashes': subHashes,
        };
        return await this.unSubscribePublic ('kline_' + selectedTimeframe, marketIds.join (','), subscription, params);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         symbol: 'DOGEUSDT',
        //         symbolName: 'DOGEUSDT',
        //         klineType: '1m',
        //         topic: 'kline',
        //         params: { realtimeInterval: '24h', klineType: '1m', binary: 'false' },
        //         data: [
        //             {
        //                 t: 1757251200000,
        //                 s: 'DOGEUSDT',
        //                 sn: 'DOGEUSDT',
        //                 c: '0.21889',
        //                 h: '0.21898',
        //                 l: '0.21889',
        //                 o: '0.21897',
        //                 v: '5247',
        //                 st: 0
        //             }
        //         ],
        //         f: true,
        //         sendTime: 1757251217643,
        //         shared: false
        //     }
        //
        const marketId = this.safeString (message, 'symbol');
        const market = this.market (marketId);
        const symbol = market['symbol'];
        const params = this.safeDict (message, 'params', {});
        const timeframeId = this.safeString (params, 'klineType');
        const timeframe = this.findTimeframe (timeframeId);
        if (timeframe === undefined) {
            return;
        }
        const messageHash = 'ohlcv::' + symbol + '::' + timeframe;
        if (!(messageHash in client.subscriptions)) {
            // a frame toobit pushed before it processed a cancel request, which it does not acknowledge
            return;
        }
        const symbolOhlcvs: Dict = this.safeDict (this.ohlcvs, symbol, {});
        if (!(timeframe in symbolOhlcvs)) {
            const limit = this.safeInteger (this.options['ws'], 'OHLCVLimit', 1000);
            this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
            this.ohlcvs[symbol][timeframe] = new ArrayCacheByTimestamp (limit);
        }
        const stored = this.ohlcvs[symbol][timeframe];
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const parsed = this.parseWsOHLCV (data[i], market);
            stored.append (parsed);
        }
        const resolveData = [ symbol, timeframe, stored ];
        client.resolve (resolveData, messageHash);
    }

    override parseWsOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //             {
        //                 t: 1757251200000,
        //                 o: '0.21897',
        //                 h: '0.21898',
        //                 l: '0.21889',
        //                 c: '0.21889',
        //                 v: '5247',
        //                 s: 'DOGEUSDT',
        //                 sn: 'DOGEUSDT',
        //                 st: 0
        //             }
        //
        const parsed = this.parseOHLCV (ohlcv, market);
        return parsed;
    }

    /**
     * @method
     * @name toobit#watchTicker
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#individual-symbol-ticker-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#individual-symbol-ticker-streams
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolValue: string = this.symbol (symbol);
        const tickers = await this.watchTickers ([ symbolValue ], params);
        return tickers[symbolValue];
    }

    /**
     * @method
     * @name toobit#watchTickers
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#individual-symbol-ticker-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#individual-symbol-ticker-streams
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, false);
        const messageHashes: List = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push ('ticker::' + symbol);
        }
        const marketIds = this.marketIds (symbolsNormalized);
        const request: Dict = {
            'symbol': marketIds.join (','),
            'topic': 'realtimes',
            'event': 'sub',
        };
        const ticker = await this.watchMultiple ((this.urls['api']['ws']['common'] as string) + '/quote/ws/v1', messageHashes, this.extend (request, params), messageHashes);
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                result[tickerSymbol] = ticker;
            }
            return result;
        }
        return this.filterByArray (this.tickers, 'symbol', symbolsNormalized);
    }

    /**
     * @method
     * @name toobit#unWatchTicker
     * @description unsubscribes from the ticker channel
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#individual-symbol-ticker-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#individual-symbol-ticker-streams
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<boolean> {
        return await this.unWatchTickers ([ symbol ], params);
    }

    /**
     * @method
     * @name toobit#unWatchTickers
     * @description unsubscribes from the ticker channel for a list of symbols
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#individual-symbol-ticker-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#individual-symbol-ticker-streams
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchTickers() requires a symbols argument');
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const subHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            subHashes.push ('ticker::' + symbolsNormalized[i]);
        }
        const marketIds = this.marketIds (symbolsNormalized);
        const subscription: Dict = {
            'topic': 'ticker',
            'symbols': symbolsNormalized,
            'subHashes': subHashes,
        };
        return await this.unSubscribePublic ('realtimes', marketIds.join (','), subscription, params);
    }

    handleTickers (client: Client, message: Dict): void {
        //
        //    {
        //        "symbol": "DOGEUSDT",
        //        "symbolName": "DOGEUSDT",
        //        "topic": "realtimes",
        //        "params": {
        //            "realtimeInterval": "24h"
        //        },
        //        "data": [
        //            {
        //                "t": 1757257643683,
        //                "s": "DOGEUSDT",
        //                "o": "0.21462",
        //                "h": "0.22518",
        //                "l": "0.21229",
        //                "c": "0.2232",
        //                "v": "283337017",
        //                "qv": "62063771.42702",
        //                "sn": "DOGEUSDT",
        //                "m": "0.04",
        //                "e": 301,
        //                "c24h": "0.2232",
        //                "h24h": "0.22518",
        //                "l24h": "0.21229",
        //                "o24h": "0.21462",
        //                "v24h": "283337017",
        //                "qv24h": "62063771.42702",
        //                "m24h": "0.04"
        //            }
        //        ],
        //        "f": false,
        //        "sendTime": 1757257643751,
        //        "shared": false
        //    }
        //
        const data = this.safeList (message, 'data');
        if (data === undefined) {
            return;
        }
        const newTickers: Dict = {};
        for (let i = 0; i < data.length; i++) {
            const ticker = this.safeDict (data, i, {});
            const parsed = this.parseWsTicker (ticker);
            const symbol = parsed['symbol'];
            const messageHash = 'ticker::' + this.safeString (parsed, 'symbol', '');
            if (!(messageHash in client.subscriptions)) {
                // a frame toobit pushed before it processed a cancel request, which it does not acknowledge
                continue;
            }
            if (symbol !== undefined) {
                this.tickers[symbol] = parsed;
            }
            if (symbol !== undefined) {
                newTickers[symbol] = parsed;
            }
            client.resolve (parsed, messageHash);
        }
        client.resolve (newTickers, 'tickers');
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        return this.parseTicker (ticker, market);
    }

    /**
     * @method
     * @name toobit#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#diff-depth-stream
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#diff-book-depth-streams
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return.
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        return await this.watchOrderBookForSymbols ([ symbol ], limit, params);
    }

    /**
     * @method
     * @name toobit#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#diff-depth-stream
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#diff-book-depth-streams
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the maximum amount of order book entries to return.
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const [ channel, paramsChannel ] = this.handleOptionStringAndParams (params, 'watchOrderBookForSymbols', 'channel', 'depth');
        const messageHashes: List = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push ('orderBook::' + symbol + '::' + channel);
        }
        const marketIds = this.marketIds (symbolsNormalized);
        const url = (this.urls['api']['ws']['common'] as string) + '/quote/ws/v1';
        const request: Dict = {
            'symbol': marketIds.join (','),
            'topic': channel,
            'event': 'sub',
        };
        const orderbook: WsOrderBook = await this.watchMultiple (url, messageHashes, this.extend (request, paramsChannel), messageHashes);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name toobit#unWatchOrderBook
     * @description unsubscribes from the order book channel
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#diff-depth-stream
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#diff-book-depth-streams
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.channel] the channel the subscription was opened with, 'depth' or 'diffDepth', default is 'depth'
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<boolean> {
        return await this.unWatchOrderBookForSymbols ([ symbol ], params);
    }

    /**
     * @method
     * @name toobit#unWatchOrderBookForSymbols
     * @description unsubscribes from the order book channel for a list of symbols
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#diff-depth-stream
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#partial-book-depth-streams
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-market-data.html#diff-book-depth-streams
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.channel] the channel the subscription was opened with, 'depth' or 'diffDepth', default is 'depth'
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    override async unWatchOrderBookForSymbols (symbols: string[], params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchOrderBookForSymbols() requires a symbols argument');
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const [ channel, paramsChannel ] = this.handleOptionStringAndParams (params, 'watchOrderBookForSymbols', 'channel', 'depth');
        const subHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            subHashes.push ('orderBook::' + symbolsNormalized[i] + '::' + channel);
        }
        const marketIds = this.marketIds (symbolsNormalized);
        const subscription: Dict = {
            'topic': 'orderbook',
            'symbols': symbolsNormalized,
            'subHashes': subHashes,
        };
        return await this.unSubscribePublic (channel, marketIds.join (','), subscription, paramsChannel);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         symbol: 'DOGEUSDT',
        //         symbolName: 'DOGEUSDT',
        //         topic: 'depth',
        //         params: { realtimeInterval: '24h' },
        //         data: [
        //             {
        //             e: 301,
        //             t: 1757304842860,
        //             v: '9814355_1E-18',
        //             b: [Array],
        //             a: [Array],
        //             o: 0
        //             }
        //         ],
        //         f: false,
        //         sendTime: 1757304843047,
        //         shared: false
        //     }
        //
        const isSnapshot = this.safeBool (message, 'f', false);
        if (isSnapshot) {
            this.setOrderBookSnapshot (client, message, 'diffDepth');
            return;
        }
        const marketId = this.safeString (message, 'symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const messageHash = 'orderBook::' + symbol + '::' + 'diffDepth';
        if (!(messageHash in client.subscriptions)) {
            // a frame toobit pushed before it processed a cancel request, which it does not acknowledge
            return;
        }
        const data: Dict[] = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const entry = this.safeDict (data, i);
            if (!(symbol in this.orderbooks)) {
                const limit = this.safeInteger (this.options['ws'], 'orderBookLimit', 1000);
                this.orderbooks[symbol] = this.orderBook ({}, limit);
            }
            const orderBook = this.orderbooks[symbol];
            const timestamp = this.safeInteger (entry, 't');
            const bids = this.safeList (entry, 'b', []);
            const asks = this.safeList (entry, 'a', []);
            this.handleDeltas (orderBook['asks'], asks);
            this.handleDeltas (orderBook['bids'], bids);
            orderBook['timestamp'] = timestamp;
            this.orderbooks[symbol] = orderBook;
            client.resolve (orderBook, messageHash);
        }
    }

    override handleDelta (bookside: OrderBookSide, delta: List): void {
        const bidAsk = this.parseOrderBookBidAsk (delta);
        bookside.storeArray (bidAsk);
    }

    handleOrderBookPartialSnapshot (client: Client, message: Dict): void {
        //
        //     {
        //         symbol: 'DOGEUSDT',
        //         symbolName: 'DOGEUSDT',
        //         topic: 'depth',
        //         params: { realtimeInterval: '24h' },
        //         data: [
        //             {
        //             e: 301,
        //             s: 'DOGEUSDT',
        //             t: 1757304842860,
        //             v: '9814355_1E-18',
        //             b: [Array],
        //             a: [Array],
        //             o: 0
        //             }
        //         ],
        //         f: false,
        //         sendTime: 1757304843047,
        //         shared: false
        //     }
        //
        this.setOrderBookSnapshot (client, message, 'depth');
    }

    setOrderBookSnapshot (client: Client, message: Dict, channel: string): void {
        const data: Dict[] = this.safeList (message, 'data', []);
        const length = data.length;
        if (length === 0) {
            return;
        }
        for (let i = 0; i < length; i++) {
            const entry = this.safeDict (data, i);
            const marketId = this.safeString (entry, 's');
            const symbol = this.safeSymbol (marketId);
            const messageHash = 'orderBook::' + symbol + '::' + channel;
            if (!(messageHash in client.subscriptions)) {
                // a frame toobit pushed before it processed a cancel request, which it does not acknowledge
                continue;
            }
            if (!(symbol in this.orderbooks)) {
                const limit = this.safeInteger (this.options['ws'], 'orderBookLimit', 1000);
                this.orderbooks[symbol] = this.orderBook ({}, limit);
            }
            const orderbook = this.orderbooks[symbol];
            const timestamp = this.safeInteger (entry, 't');
            const snapshot = this.parseOrderBook (entry, symbol, timestamp, 'b', 'a');
            orderbook.reset (snapshot);
            client.resolve (orderbook, messageHash);
        }
    }

    /**
     * @method
     * @name toobit#watchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://api-docs.toobit.com/api/spot-websocket-account.html#payload-account-update
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-account.html#event-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.authenticate ();
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBalance', undefined, params);
        const isSpot = (marketType === 'spot');
        let type: Str = 'contract';
        if (isSpot) {
            type = 'spot';
        }
        const spotSubHash = 'spot:balance';
        const swapSubHash = 'contract:private';
        const spotMessageHash = 'spot:balance';
        const swapMessageHash = 'contract:balance';
        let messageHash: Str = swapMessageHash;
        if (isSpot) {
            messageHash = spotMessageHash;
        }
        let subscriptionHash: Str = swapSubHash;
        if (isSpot) {
            subscriptionHash = spotSubHash;
        }
        const url = this.getUserStreamUrl ();
        const client = this.client (url);
        this.setBalanceCache (client, marketType, subscriptionHash, paramsMarketType);
        client.future (type + ':fetchBalanceSnapshot');
        return await this.watch (url, messageHash, paramsMarketType, subscriptionHash);
    }

    setBalanceCache (client: Client, marketType: Str, subscriptionHash: Str = undefined, params: Dict = {}): void {
        if ((subscriptionHash === undefined) || (subscriptionHash in client.subscriptions)) {
            return;
        }
        let type: Str = 'contract';
        if (marketType === 'spot') {
            type = 'spot';
        }
        const messageHash = type + ':fetchBalanceSnapshot';
        if (!(messageHash in client.futures)) {
            client.future (messageHash);
            this.spawn (this.loadBalanceSnapshot, client, messageHash, marketType);
        }
    }

    handleBalance (client: Client, message: Dict): void {
        //
        // spot
        //
        // [
        //     {
        //         e: 'outboundAccountInfo',
        //         E: '1758226989725',
        //         T: true,
        //         W: true,
        //         D: true,
        //         B: [
        //             {
        //               a: "USDT",
        //               f: "6.37242839",
        //               l: "0",
        //             },
        //         ]
        //     }
        // ]
        //
        // contract
        //
        // [
        //     {
        //         e: 'outboundContractAccountInfo',
        //         E: '1758226989742',
        //         T: true,
        //         W: true,
        //         D: true,
        //         B: [ [Object] ]
        //     }
        // ]
        //
        const channel = this.safeString (message, 'e');
        const data: Dict[] = this.safeList (message, 'B', []);
        const timestamp = this.safeInteger (message, 'E');
        let type: Str = 'spot';
        if (channel === 'outboundContractAccountInfo') {
            type = 'contract';
        }
        if (!(type in this.balance)) {
            this.balance[type] = {};
        }
        const typeBalance: Dict = this.safeDict (this.balance, type, {});
        typeBalance['info'] = this.safeList (message, 'B', []);
        typeBalance['timestamp'] = timestamp;
        typeBalance['datetime'] = this.iso8601 (timestamp);
        for (let i = 0; i < data.length; i++) {
            const balance = data[i];
            const currencyId = this.safeString (balance, 'a');
            const code = this.safeCurrencyCode (currencyId);
            const account: BalanceAccount = this.account ();
            account['info'] = balance;
            account['used'] = this.safeString (balance, 'l');
            account['free'] = this.safeString (balance, 'f');
            if (code !== undefined) {
                typeBalance[code] = account;
            }
        }
        this.balance[type] = this.safeBalance (typeBalance);
        client.resolve (this.balance[type], type + ':balance');
    }

    async loadBalanceSnapshot (client: Client, messageHash: string, marketType: Str): Promise<void> {
        const response = await this.fetchBalance ({ 'type': marketType });
        let type: Str = 'contract';
        if (marketType === 'spot') {
            type = 'spot';
        }
        this.balance[type] = this.extend (response, this.safeDict (this.balance, type, {}));
        // don't remove the future from the .futures cache
        if (messageHash in client.futures) {
            const future = client.futures[messageHash];
            future.resolve ();
            client.resolve (this.balance[type], type + ':fetchBalanceSnapshot');
            client.resolve (this.balance[type], type + ':balance'); // we should also resolve right away after snapshot, so user doesn't double-fetch balance
        }
    }

    /**
     * @method
     * @name toobit#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://api-docs.toobit.com/api/spot-websocket-account.html#payload-order-update
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-account.html#event-order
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
        await this.authenticate ();
        const market = this.marketOrNull (symbol);
        const symbolValue: Str = this.safeString (market, 'symbol', symbol);
        let messageHash = 'orders';
        if (symbolValue !== undefined) {
            messageHash = 'orders' + ':' + symbolValue;
        }
        const url = this.getUserStreamUrl ();
        const orders: ArrayCache = await this.watch (url, messageHash, params, messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolValue, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolValue, since, limitResolved, true);
    }

    handleOrder (client: Client, message: Dict): void {
        //
        //    {
        //        "e": "executionReport",
        //        "E": "1758311011844",
        //        "s": "DOGEUSDT",
        //        "c": "1758311011948",
        //        "S": "BUY",
        //        "o": "LIMIT",
        //        "f": "GTC",
        //        "q": "22",
        //        "p": "0.23",
        //        "pt": "INPUT",
        //        "X": "NEW",
        //        "i": "2043255292855185152",
        //        "l": "0", // Last executed quantity
        //        "z": "0", // Cumulative filled quantity
        //        "L": "0", // Last executed price
        //        "n": "0",
        //        "N": "",
        //        "u": true,
        //        "w": true,
        //        "m": false,
        //        "O": "1758311011833",
        //        "U": "1758311011841",
        //        "Z": "0",
        //        "C": false,
        //        "v": "0",
        //        "rp": "0",
        //        "td": "0"
        //    }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const orders = this.orders;
        const order = this.parseWsOrder (message);
        orders.append (order);
        let messageHash = 'orders';
        client.resolve (orders, messageHash);
        messageHash = 'orders:' + this.safeString (order, 'symbol', '');
        client.resolve (orders, messageHash);
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        const timestamp = this.safeInteger (order, 'O');
        const marketId = this.safeString (order, 's');
        const symbol = this.safeSymbol (marketId, market);
        const priceType = this.safeStringLower (order, 'pt');
        const rawOrderType = this.safeStringLower (order, 'o');
        let orderType: Str = undefined;
        if (priceType === 'market') {
            orderType = 'market';
        } else {
            orderType = rawOrderType;
        }
        const feeCost = this.safeNumber (order, 'n');
        let fee: Fee = undefined;
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
                'currency': undefined,
            };
        }
        return this.safeOrder ({
            'info': order,
            'id': this.safeString (order, 'i'),
            'clientOrderId': this.safeString (order, 'c'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': this.safeInteger2 (order, 'U', 'E'),
            'symbol': symbol,
            'type': orderType,
            'timeInForce': this.safeStringUpper (order, 'f'),
            'postOnly': undefined,
            'side': this.safeStringLower (order, 'S'),
            'price': this.safeString (order, 'L'),
            'stopPrice': undefined,
            'triggerPrice': undefined,
            'amount': this.safeString (order, 'q'),
            'cost': undefined,
            'average': this.safeString (order, 'p'),
            'filled': this.safeString (order, 'z'),
            'remaining': undefined,
            'status': this.parseOrderStatus (this.safeString (order, 'X')),
            'fee': fee,
            'trades': undefined,
        }, market);
    }

    /**
     * @method
     * @name toobit#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://api-docs.toobit.com/api/spot-websocket-account.html#payload-ticket-push
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-account.html#event-trade-update
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.unifiedMargin] use unified margin account
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.authenticate ();
        const market = this.marketOrNull (symbol);
        const symbolValue: Str = this.safeString (market, 'symbol', symbol);
        let messageHash = 'myTrades';
        if (symbolValue !== undefined) {
            messageHash = 'myTrades' + ':' + symbolValue;
        }
        const url = this.getUserStreamUrl ();
        const trades: ArrayCache = await this.watch (url, messageHash, params, messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleMyTrade (client: Client, message: Dict): void {
        //
        //    {
        //        "e": "ticketInfo",
        //        "E": "1758314657847",
        //        "s": "DOGEUSDT",
        //        "q": "22.0",
        //        "t": "1758314657842",
        //        "p": "0.26667",
        //        "T": "4864732022877055421",
        //        "o": "2043285877770284800",
        //        "c": "1758314657002",
        //        "a": "1783404067076253952",
        //        "m": false,
        //        "S": "BUY"
        //    }
        //
        let myTrades = this.myTrades;
        if (myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            myTrades = new ArrayCacheBySymbolById (limit);
        }
        const trade = this.parseMyTrade (message);
        myTrades.append (trade);
        let messageHash = 'myTrades:' + this.safeString (trade, 'symbol', '');
        client.resolve (myTrades, messageHash);
        messageHash = 'myTrades';
        client.resolve (myTrades, messageHash);
    }

    parseMyTrade (trade: Dict, market: Market = undefined): Trade {
        const marketId = this.safeString (trade, 's');
        const ts = this.safeString (trade, 't');
        const isMaker = this.safeBool (trade, 'm', false);
        let takerOrMaker: Str = 'taker';
        if (isMaker) {
            takerOrMaker = 'maker';
        }
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'T'),
            'timestamp': ts,
            'datetime': this.iso8601 (ts),
            'symbol': this.safeSymbol (marketId, market),
            'order': this.safeString (trade, 'o'),
            'type': undefined,
            'side': this.safeStringLower (trade, 'S'),
            'takerOrMaker': takerOrMaker,
            'price': this.safeString (trade, 'p'),
            'amount': this.safeString (trade, 'q'),
            'cost': undefined,
            'fee': undefined,
        }, market);
    }

    /**
     * @method
     * @name toobit#watchPositions
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-account.html#event-position-update
     * @description watch all open positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.authenticate ();
        const type = 'swap'; // the only account type that carries positions here
        let messageHash = '';
        let symbolsNormalized = symbols;
        if (!this.isEmpty (symbols)) {
            const marketSymbols = this.marketSymbols (symbols);
            if (marketSymbols === undefined) {
                throw new ArgumentsRequired (this.id + ' watchPositions() symbols is required');
            }
            symbolsNormalized = marketSymbols;
            messageHash = '::' + marketSymbols.join (',');
        }
        messageHash = type + ':positions' + messageHash;
        const url = this.getUserStreamUrl ();
        const client = this.client (url);
        this.setPositionsCache (client, type, symbolsNormalized);
        if (!(type in this.positionsByType)) {
            const snapshot = await client.future (type + ':fetchPositionsSnapshot');
            return this.filterBySymbolsSinceLimit (snapshot, symbolsNormalized, since, limit, true);
        }
        const cache = this.positionsByType[type];
        const newPositions = await this.watch (url, messageHash, undefined, messageHash);
        if (this.newUpdates) {
            return newPositions;
        }
        return this.filterBySymbolsSinceLimit (cache, symbolsNormalized, since, limit, true);
    }

    setPositionsCache (client: Client, type: string, symbols: Strings = undefined): void {
        if (type in this.positionsByType) {
            return;
        }
        const fetchPositionsSnapshot: Bool = this.handleOption ('watchPositions', 'fetchPositionsSnapshot', false);
        if (fetchPositionsSnapshot === true) {
            const messageHash = type + ':fetchPositionsSnapshot';
            if (!(messageHash in client.futures)) {
                client.future (messageHash);
                this.spawn (this.loadPositionsSnapshot, client, messageHash, type);
            }
        } else {
            this.positionsByType[type] = new ArrayCacheBySymbolBySide ();
        }
    }

    async loadPositionsSnapshot (client: Client, messageHash: string, type: string): Promise<void> {
        const params: Dict = {
            'type': type,
        };
        const positions: Position[] = await this.fetchPositions (undefined, params);
        this.positionsByType[type] = new ArrayCacheBySymbolBySide ();
        const cache = this.positionsByType[type];
        for (let i = 0; i < positions.length; i++) {
            const position = positions[i];
            cache.append (position);
        }
        // don't remove the future from the .futures cache
        if (messageHash in client.futures) {
            const future = client.futures[messageHash];
            future.resolve (cache);
            client.resolve (cache, type + ':positions');
        }
    }

    handlePositions (client: Client, message: Dict): void {
        //
        // [
        //     {
        //         e: 'outboundContractPositionInfo',
        //         E: '1758316454554',
        //         A: '1783404067076253954',
        //         s: 'DOGE-SWAP-USDT',
        //         S: 'LONG',
        //         p: '0',
        //         P: '0',
        //         a: '0',
        //         f: '0.1228',
        //         m: '0',
        //         r: '0',
        //         up: '0',
        //         pr: '0',
        //         pv: '0',
        //         v: '3.0',
        //         mt: 'CROSS',
        //         mm: '0',
        //         mp: '0.265410000000000000'
        //     }
        // ]
        //
        const accountType = 'swap';
        if (!(accountType in this.positionsByType)) {
            this.positionsByType[accountType] = new ArrayCacheBySymbolBySide ();
        }
        const cache = this.positionsByType[accountType];
        // handleMessage's fallback dispatches one item at a time
        const position = this.parseWsPosition (message);
        const newPositions: List = [ position ];
        cache.append (position);
        // no local may be named `positions` in this method: build/transpile.ts
        // appends `$` to every local name wherever it appears, string literals
        // included, so a local `positions` rewrites the hash prefix below to
        // ':$positions::' and find_message_hashes () matches nothing in PHP
        const messageHashes: string[] = this.findMessageHashes (client, accountType + ':positions::');
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split ('::');
            const symbolsString = parts[1];
            const symbols = symbolsString.split (',');
            const filtered = this.filterByArray (newPositions, 'symbol', symbols, false);
            if (!this.isEmpty (filtered)) {
                client.resolve (filtered, messageHash);
            }
        }
        client.resolve (newPositions, accountType + ':positions');
    }

    parseWsPosition (position: Dict, market: Market = undefined): Position {
        const marketId = this.safeString (position, 's');
        const timestamp = this.safeInteger (position, 'E');
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': this.safeSymbol (marketId),
            'notional': this.omitZero (this.safeString (position, 'pv')),
            'marginMode': this.safeStringLower (position, 'mt'),
            'liquidationPrice': this.safeString (position, 'f'),
            'entryPrice': this.safeString (position, 'p'),
            'unrealizedPnl': this.safeString (position, 'up'),
            'realizedPnl': this.safeNumber (position, 'r'),
            'percentage': undefined,
            'contracts': undefined,
            'contractSize': undefined,
            'markPrice': this.safeString (position, 'mp'),
            'side': this.safeStringLower (position, 'S'),
            'hedged': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'maintenanceMargin': this.safeString (position, 'mm'),
            'maintenanceMarginPercentage': undefined,
            'collateral': undefined,
            'initialMargin': this.omitZero (this.safeString (position, 'm')),
            'initialMarginPercentage': undefined,
            'leverage': this.safeString (position, 'v'),
            'marginRatio': undefined,
        });
    }

    async authenticate (params: Dict = {}): Promise<void> {
        const time = this.milliseconds ();
        const lastAuthenticatedTime = this.safeInteger (this.options['ws'], 'lastAuthenticatedTime', 0);
        const listenKeyRefreshRate = this.safeInteger (this.options['ws'], 'listenKeyRefreshRate', 1200000);
        const delay = listenKeyRefreshRate + 10000;
        if (time - lastAuthenticatedTime > delay) {
            this.checkRequiredCredentials ();
            // single-flight leader election on a never-dialed client, see
            // https://github.com/ccxt/ccxt/issues/29393: the user-stream url embeds the listenKey being minted,
            // so the flight must not live on that client or later callers would look at a different one.
            // client.futures is the registry: client.future () is the atomic check-and-insert and
            // client.resolve () / client.reject () settle and remove the entry under the same lock in every port
            const messageHash = 'authenticate';
            const client = this.client ('authenticationFlights');
            if (messageHash in client.futures) {
                // a flight is already in progress - wake when the leader
                // settles it: the listenKey is then in the bucket
                await client.future (messageHash);
                return;
            }
            // reusableFuture (), not future () - the two match in
            // js/py/php/cs/java, but go's Client.Future () yields a channel
            // that the trailing suspension point below would panic on
            const future = client.reusableFuture (messageHash);
            try {
                const response = await this.privatePostApiV1UserDataStream (params);
                const listenKey = this.safeString (response, 'listenKey');
                if (listenKey === undefined) {
                    // reject instead of caching an empty credential, so waiters
                    // retry rather than dial .../ws/undefined for 20 minutes
                    throw new AuthenticationError (this.id + ' authenticate() received an empty listenKey');
                }
                this.setWsOptions ({ 'listenKey': listenKey, 'lastAuthenticatedTime': time });
                this.delay (listenKeyRefreshRate, this.keepAliveListenKey, params);
                // settle the flight: client.resolve () removes the future from
                // client.futures and wakes every waiter
                client.resolve (listenKey, messageHash);
            } catch (e) {
                // reject the flight - waiters throw and the next caller re-leads.
                // no rethrow here, the trailing suspension point rethrows to this
                // caller AND attaches the handler an alone leader needs
                const err = new AuthenticationError (this.id + ' ' + this.exceptionMessage (e));
                client.reject (err, messageHash);
            }
            await future;
        }
    }

    setWsOptions (entry: Dict): void {
        this.options['ws'] = this.extend (this.safeDict (this.options, 'ws', {}), entry);
    }

    async keepAliveListenKey (params: Dict = {}): Promise<void> {
        const options = this.safeDict (this.options, 'ws', {});
        const listenKey = this.safeString (options, 'listenKey');
        if (listenKey === undefined) {
            // A network error happened: we can't renew a listen key that does not exist.
            return;
        }
        try {
            const response = await this.privatePostApiV1UserDataStream (params);
            this.setWsOptions ({ 'listenKey': this.safeString (response, 'listenKey'), 'lastAuthenticatedTime': this.milliseconds () });
        } catch (error) {
            const url = this.getUserStreamUrl ();
            const client = this.client (url);
            const messageHashes: string[] = this.findMessageHashes (client, '');
            for (let i = 0; i < messageHashes.length; i++) {
                const messageHash = messageHashes[i];
                client.reject (error, messageHash);
            }
            this.setWsOptions ({ 'listenKey': undefined, 'lastAuthenticatedTime': 0 });
            return;
        }
        // whether or not to schedule another listenKey keepAlive request
        const listenKeyRefreshRate = this.safeInteger (this.options['ws'], 'listenKeyRefreshRate', 1200000);
        this.delay (listenKeyRefreshRate, this.keepAliveListenKey, params);
    }

    getUserStreamUrl (): string {
        const wsBaseUrl: string = this.urls['api']['ws']['common'];
        const listenKey = this.safeString (this.options['ws'], 'listenKey', '');
        return wsBaseUrl + '/api/v1/ws/' + listenKey;
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //    {
        //        "code": '-100010',
        //        "desc": "Invalid Symbols!"
        //    }
        //
        const code = this.safeString (message, 'code');
        if (code !== undefined) {
            const desc = this.safeString (message, 'desc', '');
            const msg = this.id + ' code: ' + code + ' message: ' + desc;
            const exception = new ExchangeError (msg as string); // c# fix
            client.reject (exception);
            return true;
        }
        return false;
    }
}
