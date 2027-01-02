
import lbankRest from '../lbank.js';
import { AuthenticationError, ExchangeError, NotSupported } from '../base/errors.js';
import { ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById } from '../base/ws/Cache.js';
import type { BalanceAccount, Balances, Dict, Int, List, Market, OHLCV, Order, OrderBook, Str, Ticker, Trade, int } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

//  ---------------------------------------------------------------------------

export default class lbank extends lbankRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'fetchOHLCVWs': true,
                'fetchOrderBookWs': true,
                'fetchTickerWs': true,
                'fetchTradesWs': true,
                'watchBalance': true,
                'watchTicker': true,
                'watchTickers': false,
                'watchTrades': true,
                'watchTradesForSymbols': false,
                'watchMyTrades': false,
                'watchOrders': true,
                'watchOrderBook': true,
                'watchOHLCV': true,
                'unWatchOHLCV': true,
                'unWatchTrades': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://www.lbkex.net/ws/V2/',
                    'publicV3': 'wss://openapi.lbank.com/wss/openapi/public',
                    'privateV3': 'wss://openapi.lbank.com/wss/openapi/user/private',
                },
            },
            'options': {
                'watchOHLCV': {
                    'timeframes': {
                        '1m': '1min',
                        '5m': '5min',
                        '15m': '15min',
                        '30m': '30min',
                        '1h': '1hr',
                        '4h': '4hr',
                        '1d': 'day',
                        '1w': 'week',
                        '1M': 'month',
                        '1y': 'year',
                    },
                },
            },
            'streaming': {
            },
            'exceptions': {
            },
        });
    }

    requestId (): int {
        this.lockId ();
        const previousValue = this.safeInteger (this.options, 'requestId', 0);
        const newValue = this.sum (previousValue, 1);
        this.options['requestId'] = newValue;
        this.unlockId ();
        return newValue;
    }

    checkContractMarket (market: Market, methodName: string): void {
        // Only the legacy one-shot fetch methods use the spot-only V2 socket.
        if ((market !== undefined) && (this.safeBool (market, 'contract', false))) {
            const marketType = this.safeString (market, 'type', '');
            throw new NotSupported (this.id + ' ' + methodName + '() does not support ' + marketType + ' markets yet');
        }
    }

    /**
     * @ignore
     * @description builds a V3 subscription or unsubscription for one topic
     */
    wsRequest (operation: string, messageHash: string, channel: string, topic: string, payload: Dict): Dict {
        return {
            'op': operation,
            'tid': messageHash,
            'ts': this.milliseconds (),
            'tps': [ { 'ch': channel, 't': topic, 'p': payload } ],
        };
    }

    /**
     * @ignore
     * @description builds a subscription for a public spot or linear stream
     */
    publicRequestV3 (market: Dict, topic: string, messageHash: string, params: Dict): Dict {
        const channel = this.safeBool (market, 'spot', false) ? 'spot' : 'linear';
        const payload = this.extend (params, { 'pairs': [ market['id'] ] });
        return this.wsRequest ('sub', messageHash, channel, topic, payload);
    }

    /**
     * @ignore
     * @description unsubscribes with the original topic parameters and clears the local cache
     */
    async unSubscribe (subHash: string, subscription: Dict): Promise<boolean> {
        const url = this.urls['api']['publicV3'];
        const client = this.client (url);
        const original = this.safeDict (client.subscriptions, subHash);
        if (original === undefined) {
            return true;
        }
        const messageHash = 'unsubscribe:' + subHash;
        const request = this.extend (original, { 'op': 'unsub', 'tid': messageHash, 'ts': this.milliseconds () });
        // V3 stops the stream without sending an unsubscribe acknowledgement.
        await client.send (request);
        this.cleanCache (subscription);
        this.cleanUnsubscription (client, subHash, messageHash);
        return true;
    }

    /**
     * @method
     * @name lbank#fetchOHLCVWs
     * @see https://www.lbank.com/en-US/docs/index.html#request-amp-subscription-instruction
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCVWs (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        this.checkContractMarket (market, 'fetchOHLCVWs');
        const url = this.urls['api']['ws'];
        const watchOHLCVOptions: Dict = this.options['watchOHLCV'];
        const timeframes = this.safeDict (watchOHLCVOptions, 'timeframes', {});
        const timeframeId = this.safeString (timeframes, timeframe, timeframe);
        const messageHash = 'fetchOHLCV:' + market['symbol'] + ':' + timeframeId;
        const message: Dict = {
            'action': 'request',
            'request': 'kbar',
            'kbar': timeframeId,
            'pair': market['id'],
        };
        if (since !== undefined) {
            const sinceInt = this.parseToInt (since);
            message['start'] = this.parseToInt (sinceInt / 1000);
        }
        if (limit !== undefined) {
            message['size'] = limit;
        }
        const request = this.deepExtend (message, params);
        const requestId = this.requestId ();
        return await this.watch (url, messageHash, request, requestId, request);
    }

    /**
     * @method
     * @name lbank#watchOHLCV
     * @see https://www.lbank.com/apidocs/websocket/public/kline/
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const payload = this.extend (params, { 'pd': timeframe });
        const messageHash = 'kline:' + market['symbol'] + ':' + timeframe;
        const request = this.publicRequestV3 (market, 'kline', messageHash, payload);
        const ohlcv: ArrayCacheByTimestamp = await this.watch (this.urls['api']['publicV3'], messageHash, request, messageHash, request);
        const limitResolved = this.newUpdates ? ohlcv.getLimit (market['symbol'], limit) : limit;
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    /**
     * @method
     * @name lbank#unWatchOHLCV
     * @see https://www.lbank.com/apidocs/websocket/subscription/
     * @description unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to unwatch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the unsubscribe request has been sent (lbank does not acknowledge it)
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const subscription = {
            'topic': 'ohlcv',
            'symbolsAndTimeframes': [ [ market['symbol'], timeframe ] ],
        };
        return await this.unSubscribe ('kline:' + market['symbol'] + ':' + timeframe, subscription);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        // request
        //    {
        //        "records":[
        //           [
        //              1705364400,
        //              42614,
        //              42624.57,
        //              42532.15,
        //              42537.43,
        //              13.2615,
        //              564568.931565,
        //              433
        //           ]
        //        ],
        //        "columns":[
        //           "timestamp",
        //           "open",
        //           "high",
        //           "low",
        //           "close",
        //           "volume",
        //           "turnover",
        //           "count"
        //        ],
        //        "SERVER":"V2",
        //        "count":1,
        //        "kbar":"5min",
        //        "type":"kbar",
        //        "pair":"btc_usdt",
        //        "TS":"2024-01-16T08:29:41.718"
        //    }
        // subscribe
        //      {
        //          SERVER: 'V2',
        //          kbar: {
        //              a: 26415.891476,
        //              c: 19315.51,
        //              t: '2022-10-02T12:44:00.000',
        //              v: 1.3676,
        //              h: 19316.66,
        //              slot: '1min',
        //              l: 19315.51,
        //              n: 1,
        //              o: 19316.66
        //          },
        //          type: 'kbar',
        //          pair: 'btc_usdt',
        //          TS: '2022-10-02T12:44:15.865'
        //      }
        //
        const marketId = this.safeString (message, 'pair');
        const symbol = this.safeSymbol (marketId, undefined, '_');
        const watchOHLCVOptions: Dict = this.options['watchOHLCV'];
        const timeframes = this.safeDict (watchOHLCVOptions, 'timeframes', {});
        const records = this.safeList (message, 'records');
        let timeframeId = '';
        let messageHash = '';
        if (records !== undefined) {
            timeframeId = this.safeString (message, 'kbar', '');
            messageHash = 'fetchOHLCV:' + symbol + ':' + timeframeId;
        } else {  // from subscription
            timeframeId = this.safeString (this.safeDict (message, 'kbar', {}), 'slot', '');
            messageHash = 'ohlcv:' + symbol + ':' + timeframeId;
            if (!(messageHash in client.subscriptions)) {
                // a candle lbank pushed before it processed an unWatchOHLCV, which it does not acknowledge
                return;
            }
        }
        const timeframe = this.findTimeframe (timeframeId, timeframes) as string;
        const symbolOhlcvs: Dict = this.safeDict (this.ohlcvs, symbol, {});
        if (!(timeframe in symbolOhlcvs)) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
            this.ohlcvs[symbol][timeframe] = new ArrayCacheByTimestamp (limit);
        }
        const stored = this.ohlcvs[symbol][timeframe];
        if (records !== undefined) {
            const rawOHLCV = this.safeList (records, 0, []);
            const parsed = [
                this.safeInteger (rawOHLCV, 0),
                this.safeNumber (rawOHLCV, 1),
                this.safeNumber (rawOHLCV, 2),
                this.safeNumber (rawOHLCV, 3),
                this.safeNumber (rawOHLCV, 4),
                this.safeNumber (rawOHLCV, 5),
            ];
            stored.append (parsed);
        } else {
            const rawOHLCV = this.safeDict (message, 'kbar', {});
            const datetime = this.safeString (rawOHLCV, 't');
            const parsed = [
                this.parse8601 (datetime),
                this.safeNumber (rawOHLCV, 'o'),
                this.safeNumber (rawOHLCV, 'h'),
                this.safeNumber (rawOHLCV, 'l'),
                this.safeNumber (rawOHLCV, 'c'),
                this.safeNumber (rawOHLCV, 'v'),
            ];
            stored.append (parsed);
        }
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name lbank#fetchTickerWs
     * @see https://www.lbank.com/en-US/docs/index.html#request-amp-subscription-instruction
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickerWs (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        this.checkContractMarket (market, 'fetchTickerWs');
        const url = this.urls['api']['ws'];
        const messageHash = 'fetchTicker:' + market['symbol'];
        const message: Dict = {
            'action': 'request',
            'request': 'tick',
            'pair': market['id'],
        };
        const request = this.deepExtend (message, params);
        const requestId = this.requestId ();
        return await this.watch (url, messageHash, request, requestId, request);
    }

    /**
     * @method
     * @name lbank#watchTicker
     * @see https://www.lbank.com/apidocs/websocket/public/ticker/
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = 'tick:' + market['symbol'];
        const request = this.publicRequestV3 (market, 'tick', messageHash, params);
        return await this.watch (this.urls['api']['publicV3'], messageHash, request, messageHash, request);
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //     {
        //         "tick":{
        //             "to_cny":76643.5,
        //             "high":0.02719761,
        //             "vol":497529.7686,
        //             "low":0.02603071,
        //             "change":2.54,
        //             "usd":299.12,
        //             "to_usd":11083.66,
        //             "dir":"sell",
        //             "turnover":13224.0186,
        //             "latest":0.02698749,
        //             "cny":2068.41
        //         },
        //         "type":"tick",
        //         "pair":"eth_btc",
        //         "SERVER":"V2",
        //         "TS":"2019-07-01T11:33:55.188"
        //     }
        //
        const marketId = this.safeString (message, 'pair');
        const symbol = this.safeSymbol (marketId);
        const market = this.safeMarket (marketId);
        const parsedTicker = this.parseWsTicker (message, market);
        this.tickers[symbol] = parsedTicker;
        let messageHash = 'ticker:' + symbol;
        client.resolve (parsedTicker, messageHash);
        messageHash = 'fetchTicker:' + symbol;
        client.resolve (parsedTicker, messageHash);
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         "tick":{
        //             "to_cny":76643.5,
        //             "high":0.02719761,
        //             "vol":497529.7686,
        //             "low":0.02603071,
        //             "change":2.54,
        //             "usd":299.12,
        //             "to_usd":11083.66,
        //             "dir":"sell",
        //             "turnover":13224.0186,
        //             "latest":0.02698749,
        //             "cny":2068.41
        //         },
        //         "type":"tick",
        //         "pair":"eth_btc",
        //         "SERVER":"V2",
        //         "TS":"2019-07-01T11:33:55.188"
        //     }
        //
        const marketId = this.safeString (ticker, 'pair');
        const symbol = this.safeSymbol (marketId, market);
        const datetime = this.safeString (ticker, 'TS');
        const tickerData = this.safeDict (ticker, 'tick');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': this.parse8601 (datetime),
            'datetime': datetime,
            'high': this.safeString (tickerData, 'high'),
            'low': this.safeString (tickerData, 'low'),
            'bid': undefined,
            'bidVolume': undefined,
            'ask': undefined,
            'askVolume': undefined,
            'vwap': undefined,
            'open': undefined,
            'close': undefined,
            'last': this.safeString (tickerData, 'latest'),
            'previousClose': undefined,
            'change': undefined,
            'percentage': this.safeString (tickerData, 'change'),
            'average': undefined,
            'baseVolume': this.safeString (tickerData, 'vol'),
            'quoteVolume': this.safeString (tickerData, 'turnover'),
            'info': ticker,
        }, market);
    }

    /**
     * @method
     * @name lbank#fetchTradesWs
     * @description get the list of most recent trades for a particular symbol
     * @see https://www.lbank.com/en-US/docs/index.html#request-amp-subscription-instruction
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchTradesWs (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        this.checkContractMarket (market, 'fetchTradesWs');
        const url = this.urls['api']['ws'];
        const messageHash = 'fetchTrades:' + market['symbol'];
        const limitResolved: Int = (limit === undefined) ? 10 : limit;
        const message: Dict = {
            'action': 'request',
            'request': 'trade',
            'pair': market['id'],
            'size': limitResolved,
        };
        const request = this.deepExtend (message, params);
        const requestId = this.requestId ();
        return await this.watch (url, messageHash, request, requestId, request);
    }

    /**
     * @method
     * @name lbank#watchTrades
     * @see https://www.lbank.com/apidocs/websocket/public/recent-trades/
     * @description get the list of most recent trades for a particular symbol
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
        const messageHash = 'trade:' + market['symbol'];
        const request = this.publicRequestV3 (market, 'trade', messageHash, params);
        const trades = await this.watch (this.urls['api']['publicV3'], messageHash, request, messageHash, request);
        const limitResolved = this.newUpdates ? trades.getLimit (market['symbol'], limit) : limit;
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name lbank#unWatchTrades
     * @see https://www.lbank.com/apidocs/websocket/subscription/
     * @description unWatches the list of most recent trades for a particular symbol
     * @param {string} symbol unified symbol of the market to unwatch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true once the unsubscribe request has been sent (lbank does not acknowledge it)
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const subscription = { 'topic': 'trades', 'symbols': [ market['symbol'] ] };
        return await this.unSubscribe ('trade:' + market['symbol'], subscription);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        // request
        //     {
        //         columns: [ 'timestamp', 'price', 'volume', 'direction' ],
        //         SERVER: 'V2',
        //         count: 100,
        //         trades: [],
        //         type: 'trade',
        //         pair: 'btc_usdt',
        //         TS: '2024-01-16T08:48:24.470'
        //     }
        // subscribe
        //     {
        //         "trade":{
        //             "volume":6.3607,
        //             "amount":77148.9303,
        //             "price":12129,
        //             "direction":"sell", // buy, sell, buy_market, sell_market, buy_maker, sell_maker, buy_ioc, sell_ioc, buy_fok, sell_fok
        //             "TS":"2019-06-28T19:55:49.460"
        //         },
        //         "type":"trade",
        //         "pair":"btc_usdt",
        //         "SERVER":"V2",
        //         "TS":"2019-06-28T19:55:49.466"
        //     }
        //
        const marketId = this.safeString (message, 'pair');
        const symbol = this.safeSymbol (marketId);
        const market = this.safeMarket (marketId);
        const rawTrade = this.safeDict (message, 'trade');
        const subHash = 'trades:' + symbol;
        if ((rawTrade !== undefined) && !(subHash in client.subscriptions)) {
            // a trade lbank pushed before it processed an unWatchTrades, which it does not acknowledge
            return;
        }
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        const rawTrades: Dict[] = this.safeList (message, 'trades', [ rawTrade ]);
        for (let i = 0; i < rawTrades.length; i++) {
            const trade = this.parseWsTrade (rawTrades[i], market);
            trade['symbol'] = symbol;
            stored.append (trade);
        }
        let messageHash = 'trades:' + symbol;
        client.resolve (stored, messageHash);
        messageHash = 'fetchTrades:' + symbol;
        client.resolve (stored, messageHash);
    }

    override parseWsTrade (trade: Dict | List, market: Market = undefined): Trade {
        //
        // request
        //    [ 'timestamp', 'price', 'volume', 'direction' ]
        // subscribe
        //    {
        //        "volume":6.3607,
        //        "amount":77148.9303,
        //        "price":12129,
        //        "direction":"sell", // buy, sell, buy_market, sell_market, buy_maker, sell_maker, buy_ioc, sell_ioc, buy_fok, sell_fok
        //        "TS":"2019-06-28T19:55:49.460"
        //    }
        //
        let timestamp = this.safeInteger (trade, 0);
        let datetime: Str = undefined;
        if (timestamp !== undefined) {
            datetime = (this.iso8601 (timestamp));
        } else {
            datetime = (this.safeString (trade, 'TS'));
        }
        if (timestamp === undefined) {
            timestamp = this.parse8601 (datetime);
        }
        const rawSide = this.safeString2 (trade, 'direction', 3);
        const parts = (rawSide as string).split ('_');
        const firstPart = this.safeString (parts, 0);
        const secondPart = this.safeString (parts, 1);
        let side = firstPart;
        // reverse if it was 'maker'
        if (secondPart !== undefined && secondPart === 'maker') {
            side = (side === 'buy') ? 'sell' : 'buy';
        }
        return this.safeTrade ({
            'timestamp': timestamp,
            'datetime': datetime,
            'symbol': undefined,
            'id': undefined,
            'order': undefined,
            'type': undefined,
            'takerOrMaker': undefined,
            'side': side,
            'price': this.safeString2 (trade, 'price', 1),
            'amount': this.safeString2 (trade, 'volume', 2),
            'cost': this.safeString (trade, 'amount'),
            'fee': undefined,
            'info': trade,
        }, market);
    }

    /**
     * @method
     * @name lbank#watchOrders
     * @see https://www.lbank.com/apidocs/websocket/private/orders/
     * @description watches order updates for the selected account
     * @param {string} [symbol] unified symbol of the market to fetch orders for
     * @param {int} [since] timestamp in ms of the earliest order to fetch
     * @param {int} [limit] the maximum amount of orders to fetch
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap' when no symbol is specified
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = (symbol === undefined) ? undefined : this.market (symbol);
        const [ marketType ] = this.handleMarketTypeAndParams ('watchOrders', market, params);
        const topic = (marketType === 'spot') ? 'spotTradingOrders' : 'futureTradingOrders';
        const symbolResolved = (symbol === undefined) ? undefined : this.symbol (symbol);
        const messageHash = (symbolResolved === undefined) ? topic : (topic + ':' + symbolResolved);
        const orders = await this.watchPrivateV3 (topic, messageHash) as ArrayCacheBySymbolById;
        const limitResolved = this.newUpdates ? orders.getLimit (symbolResolved, limit) : limit;
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name lbank#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://www.lbank.com/apidocs/websocket/private/wallet/
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap' when no symbol is specified
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ marketType ] = this.handleMarketTypeAndParams ('watchBalance', undefined, params);
        const topic = (marketType === 'spot') ? 'spotTradingWallets' : 'futureTradingWallets';
        return await this.watchPrivateV3 (topic, topic) as Balances;
    }

    /**
     * @method
     * @name lbank#fetchOrderBookWs
     * @see https://www.lbank.com/en-US/docs/index.html#request-amp-subscription-instruction
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int|undefined} limit the maximum amount of order book entries to return
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/en/latest/manual.html#order-book-structure} indexed by market symbols
     */
    override async fetchOrderBookWs (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        this.checkContractMarket (market, 'fetchOrderBookWs');
        const url = this.urls['api']['ws'];
        const messageHash = 'fetchOrderbook:' + market['symbol'];
        const limitResolved: Int = (limit === undefined) ? 100 : limit;
        const subscribe: Dict = {
            'action': 'request',
            'request': 'depth',
            'depth': limitResolved,
            'pair': market['id'],
        };
        const request = this.deepExtend (subscribe, params);
        const orderbook: WsOrderBook = await this.watch (url, messageHash, request, messageHash);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name lbank#watchOrderBook
     * @see https://www.lbank.com/apidocs/websocket/public/order-book/
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int|undefined} limit the maximum amount of order book entries to return
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const payload = this.extend (this.omit (params, 'aggregation'), { 'l': 25 });
        const messageHash = 'depth:' + market['symbol'];
        const request = this.publicRequestV3 (market, 'depth', messageHash, payload);
        const subscription = this.extend (request, { 'limit': limit });
        const book: WsOrderBook = await this.watch (this.urls['api']['publicV3'], messageHash, request, messageHash, subscription);
        return book.limit ();
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // request
        //    {
        //        "SERVER":"V2",
        //        "asks":[
        //           [
        //              42585.84,
        //              1.4422
        //           ],
        //           ...
        //        ],
        //        "bids":[
        //           [
        //              42585.83,
        //              1.8054
        //           ],
        //          ,,,
        //        ],
        //        "count":100,
        //        "type":"depth",
        //        "pair":"btc_usdt",
        //        "TS":"2024-01-16T08:26:00.413"
        //    }
        // subscribe
        //     {
        //         "depth": {
        //             "asks": [
        //                 [
        //                     0.0252,
        //                     0.5833
        //                 ],
        //                 [
        //                     0.025215,
        //                     4.377
        //                 ],
        //                 ...
        //             ],
        //             "bids": [
        //                 [
        //                     0.025135,
        //                     3.962
        //                 ],
        //                 [
        //                     0.025134,
        //                     3.46
        //                 ],
        //                 ...
        //             ]
        //         },
        //         "count": 100,
        //         "type": "depth",
        //         "pair": "eth_btc",
        //         "SERVER": "V2",
        //         "TS": "2019-06-28T17:49:22.722"
        //     }
        //
        const marketId = this.safeString (message, 'pair');
        const symbol = this.safeSymbol (marketId);
        const orderBook: Dict = this.safeDict (message, 'depth', message);
        const datetime = this.safeString (message, 'TS');
        const timestamp = this.parse8601 (datetime);
        // let orderbook = this.safeValue (this.orderbooks, symbol);
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({});
        }
        const orderbook = this.orderbooks[symbol];
        const snapshot = this.parseOrderBook (orderBook, symbol, timestamp, 'bids', 'asks');
        orderbook.reset (snapshot);
        let messageHash = 'orderbook:' + symbol;
        client.resolve (orderbook, messageHash);
        messageHash = 'fetchOrderbook:' + symbol;
        client.resolve (orderbook, messageHash);
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //    {
        //        SERVER: 'V2',
        //        message: "Missing parameter ['kbar']",
        //        status: 'error',
        //        TS: '2024-01-16T08:09:43.314'
        //    }
        //
        const errMsg = this.safeString (message, 'message', '');
        const error = new ExchangeError (this.id + ' ' + errMsg);
        client.reject (error);
        return false;
    }

    async handlePing (client: Client, message: Dict): Promise<void> {
        //
        //  { ping: 'a13a939c-5f25-4e06-9981-93cb3b890707', action: 'ping' }
        //
        // lbank closes the socket if this app-level ping is unanswered within a minute, but does not
        // reliably answer RFC 6455 ping frames; treat the inbound ping as a pong so keepAlive doesn't tear down a healthy socket
        client.lastPong = this.milliseconds ();
        const pingId = this.safeString (message, 'ping');
        try {
            await client.send ({
                'action': 'pong',
                'pong': pingId,
            });
        } catch (e) {
            this.onError (client, e);
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        if (client.url !== this.safeString (this.urls['api'], 'ws')) {
            this.handleMessageV3 (client, message);
            return;
        }
        const status = this.safeString (message, 'status');
        if (status === 'error') {
            this.handleErrorMessage (client, message);
            return;
        }
        const type = this.safeString2 (message, 'type', 'action');
        if (type === 'ping') {
            this.spawn (this.handlePing, client, message);
            return;
        }
        const handlers: Dict = {
            'kbar': this.handleOHLCV,
            'depth': this.handleOrderBook,
            'trade': this.handleTrades,
            'tick': this.handleTicker,
        };
        if ((type !== undefined) && (type in handlers)) {
            const handler = handlers[type];
            handler.call (this, client, message);
        }
    }

    /**
     * @ignore
     * @description signs the V3 login once per private connection
     */
    async authenticate (): Promise<Str> {
        this.checkRequiredCredentials ();
        const url = this.urls['api']['privateV3'];
        const client = this.client (url);
        if ('loggedIn' in client.subscriptions) {
            return this.safeString (client.subscriptions, 'loggedIn');
        }
        const timestamp = this.milliseconds ();
        const payload: Dict = { 'api_key': this.apiKey, 'timestamp': timestamp };
        const auth = this.urlencode (this.keysort (payload));
        payload['sign'] = this.signLbankParams (auth, this.secret.length > 256);
        const request = {
            'op': 'login',
            'isPrivate': true,
            'ts': timestamp,
            'tid': 'authenticated',
            'tps': [ { 'p': payload } ],
        };
        return await this.watch (url, 'authenticated', request, 'authenticated');
    }

    /**
     * @ignore
     * @description shares one subscription per account topic across symbol watchers
     */
    async watchPrivateV3 (topic: string, messageHash: string): Promise<ArrayCacheBySymbolById | Balances> {
        await this.authenticate ();
        const request = this.wsRequest ('sub', topic, 'tradingMaker', topic, {});
        return await this.watch (this.urls['api']['privateV3'], messageHash, request, topic, {});
    }

    /**
     * @ignore
     * @description handles private account updates independently for spot and futures
     */
    handlePrivateV3 (client: Client, message: Dict, topic: string): void {
        const rows = this.safeList (message, 'data', [ this.safeDict (message, 'data', {}) ]);
        const subscription = this.safeDict (client.subscriptions, topic, {});
        if ((topic === 'spotTradingOrders') || (topic === 'futureTradingOrders')) {
            if (!('orders' in subscription)) {
                const cacheLimit = this.safeInteger (this.options, 'ordersLimit', 1000);
                subscription['orders'] = new ArrayCacheBySymbolById (cacheLimit);
            }
            const orders = subscription['orders'];
            for (let i = 0; i < rows.length; i++) {
                const order = this.parseOrder (rows[i]);
                orders.append (order);
                client.resolve (orders, topic + ':' + this.safeString (order, 'symbol', ''));
                client.resolve (orders, topic);
            }
        } else {
            const accountType = (topic === 'spotTradingWallets') ? 'spot' : 'swap';
            for (let i = 0; i < rows.length; i++) {
                const data = rows[i];
                const wallets = this.safeList (data, 'currencyWalletList', []);
                const balance: Dict = this.safeDict (this.balance, accountType, {});
                balance['info'] = data;
                for (let j = 0; j < wallets.length; j++) {
                    const wallet = wallets[j];
                    const code = this.safeCurrencyCode (this.safeString (wallet, 'currency')) as string;
                    const account: BalanceAccount = this.account ();
                    account['free'] = this.safeString (wallet, 'availableBalance');
                    account['used'] = this.safeString (wallet, 'assetFrozenAmount');
                    balance[code] = account;
                }
                this.balance[accountType] = this.safeBalance (balance);
                client.resolve (this.balance[accountType], topic);
            }
        }
    }

    /**
     * @ignore
     * @description parses public V3 snapshots and trade batches
     */
    handlePublicV3 (client: Client, data: Dict, topic: string): void {
        const marketId = this.safeString (data, 's');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const timeframe = this.safeString (data, 'pd', '');
        let messageHash = topic + ':' + symbol;
        if (topic === 'kline') {
            messageHash += ':' + timeframe;
        }
        if (!(messageHash in client.subscriptions)) {
            return;
        }
        const timestamp = this.safeInteger (data, 't', 0);
        if (topic === 'depth') {
            const snapshot = this.parseOrderBook (data, symbol, timestamp, 'b', 'a');
            snapshot['nonce'] = this.safeInteger (data, 'q');
            if (!(symbol in this.orderbooks)) {
                const subscription = this.safeDict (client.subscriptions, messageHash);
                const depth = this.safeInteger (subscription, 'limit', 25);
                this.orderbooks[symbol] = this.orderBook ({}, depth);
            }
            const book = this.orderbooks[symbol];
            book.reset (snapshot);
            client.resolve (book, messageHash);
        } else if (topic === 'tick') {
            const ticker = this.safeTicker ({
                'symbol': symbol,
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'high': this.safeString (data, 'h'),
                'low': this.safeString (data, 'l'),
                'bid': this.safeString (data, 'bp1'),
                'bidVolume': this.safeString (data, 'bz1'),
                'ask': this.safeString (data, 'ap1'),
                'askVolume': this.safeString (data, 'az1'),
                'open': this.safeString (data, 'o'),
                'last': this.safeString (data, 'p'),
                'baseVolume': this.safeString (data, 'v'),
                'quoteVolume': this.safeString (data, 'tv'),
                'info': data,
            }, market);
            this.tickers[symbol] = ticker;
            client.resolve (ticker, messageHash);
        } else if (topic === 'trade') {
            if (!(symbol in this.trades)) {
                const cacheLimit = this.safeInteger (this.options, 'tradesLimit', 1000);
                this.trades[symbol] = new ArrayCache (cacheLimit);
            }
            const trades = this.trades[symbol];
            const rows = this.safeList (data, 'x', []);
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i];
                const tradeTime = this.safeInteger (row, 't');
                const side = (this.safeString (row, 'd') === 'b') ? 'buy' : 'sell';
                const trade = this.safeTrade ({
                    'id': this.safeString (row, 'i'),
                    'symbol': symbol,
                    'timestamp': tradeTime,
                    'datetime': this.iso8601 (tradeTime),
                    'side': side,
                    'price': this.safeString (row, 'p'),
                    'amount': this.safeString (row, 'z'),
                    'cost': this.safeString (row, 'v'),
                    'info': row,
                }, market);
                trades.append (trade);
            }
            client.resolve (trades, messageHash);
        } else if (topic === 'kline') {
            if (!(symbol in this.ohlcvs)) {
                this.ohlcvs[symbol] = {};
            }
            if (!(timeframe in this.ohlcvs[symbol])) {
                const cacheLimit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
                this.ohlcvs[symbol][timeframe] = new ArrayCacheByTimestamp (cacheLimit);
            }
            const candles = this.ohlcvs[symbol][timeframe];
            // Spot timestamps refer to the latest tick within the candle.
            const duration = this.parseTimeframe (timeframe) * 1000;
            candles.append ([
                timestamp - (timestamp % duration),
                this.safeNumber (data, 'o'),
                this.safeNumber (data, 'h'),
                this.safeNumber (data, 'l'),
                this.safeNumber (data, 'c'),
                this.safeNumber (data, 'v'),
            ]);
            client.resolve (candles, messageHash);
        }
    }

    override ping (client: Client): Dict | undefined {
        if (client.url === this.safeString (this.urls['api'], 'ws')) {
            return undefined;
        }
        return { 'op': 'ping', 'ts': this.milliseconds () };
    }

    /**
     * @ignore
     * @description routes acknowledgements, failures and data on the V3 sockets
     */
    handleMessageV3 (client: Client, message: Dict): void {
        const data = this.safeDict (message, 'data', {});
        const operation = this.safeString (message, 'op', this.safeString (data, 'op'));
        const messageHash = this.safeString (message, 'tid');
        const code = this.safeInteger (data, 'code');
        if (operation === 'pong') {
            client.lastPong = this.milliseconds ();
        } else if (operation === 'login') {
            if (code === 200) {
                client.subscriptions['loggedIn'] = 'authenticated';
                client.resolve ('authenticated', 'authenticated');
            } else {
                delete client.subscriptions['authenticated'];
                client.reject (new AuthenticationError (this.id + ' ' + this.safeString (data, 'message', 'login failed')), 'authenticated');
            }
        } else if (code !== undefined) {
            if (code !== 200) {
                const error = new ExchangeError (this.id + ' ' + this.safeString (data, 'message', 'subscription failed'));
                if (messageHash !== undefined) {
                    delete client.subscriptions[messageHash];
                    const hashes = Object.keys (client.futures);
                    for (let i = 0; i < hashes.length; i++) {
                        const hash = hashes[i];
                        if ((hash === messageHash) || (hash.indexOf (messageHash + ':') === 0)) {
                            client.reject (error, hash);
                        }
                    }
                }
            }
        } else {
            const descriptor = this.safeDict (message, 'tps', {});
            const topic = this.safeString (descriptor, 't', '');
            if (this.safeString (descriptor, 'ch') === 'tradingMaker') {
                this.handlePrivateV3 (client, message, topic);
            } else {
                this.handlePublicV3 (client, data, topic);
            }
        }
    }
}
