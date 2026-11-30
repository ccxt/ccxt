//  ---------------------------------------------------------------------------

import foxbitRest from '../foxbit.js';
import { ArrayCache, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import { BadRequest, BadSymbol, ExchangeError, RateLimitExceeded } from '../base/errors.js';
import type { Dict, Int, Market, MarketInterface, NullableDict, OHLCV, OrderBook, Str, Ticker, Trade } from '../base/types.js';
import Client from '../base/ws/Client.js';

//  ---------------------------------------------------------------------------

export default class foxbit extends foxbitRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': false,
                'watchMyTrades': false,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchOrders': false,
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
                },
                'tradesLimit': 1000,
                'OHLCVLimit': 1000,
                'watchOrderBook': {
                    'interval': 100,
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
                    'exact': {},
                    'broad': {
                        'Invalid market': BadSymbol,
                        'Invalid channel': BadRequest,
                        'Too many requests': RateLimitExceeded,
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
    async watchPublic (channel: string, market: MarketInterface, messageHash: string, extra: Dict = {}, subscription: NullableDict = undefined): Promise<any> {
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
        return await this.watchPublic ('ticker', market, messageHash, params);
    }

    handleTicker (client: Client, message: Dict) {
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
        const last = this.safeString (lastTraded, 'price');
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
            'change': this.safeString (rolling, 'price_change'),
            'percentage': this.safeString (rolling, 'price_change_percent'),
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
        const trades = await this.watchPublic ('trades', market, messageHash, params);
        let finalLimit = limit;
        if (this.newUpdates) {
            finalLimit = trades.getLimit (market['symbol'], limit);
        }
        return this.filterBySinceLimit (trades, since, finalLimit, 'timestamp', true);
    }

    handleTrades (client: Client, message: Dict) {
        const requestParams = this.safeDict (message, 'params', {});
        const marketId = this.safeString (requestParams, 'market_symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        let stored = this.safeValue (this.trades, symbol);
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            stored = new ArrayCache (limit);
            this.trades[symbol] = stored;
        }
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const trade = this.parseWsTrade (data[i], market);
            stored.append (trade);
        }
        client.resolve (stored, 'trades:' + symbol);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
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
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.foxbit.com.br/ws/v3/#tag/orderbook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] not used by foxbit watchOrderBook, the snapshot carries the top 300 levels of each side and the updates keep them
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
        const channel = 'orderbook-' + this.numberToString (interval);
        const messageHash = 'orderbook:' + market['symbol'];
        const client = this.safeValue (this.clients, this.urls['api']['ws']['public']);
        const subscriptions = (client === undefined) ? {} : client.subscriptions;
        const active = this.safeDict (subscriptions, messageHash);
        const activeChannel = this.safeString (active, 'channel');
        if ((activeChannel !== undefined) && (activeChannel !== channel)) {
            throw new BadRequest (this.id + ' watchOrderBook() is already subscribed to ' + activeChannel + ' for ' + market['symbol'] + ', one interval per market on a connection');
        }
        if ((active === undefined) && (market['symbol'] in this.orderbooks)) {
            const stored = this.orderbooks[market['symbol']];
            stored.reset ({});
            stored.cache = [];
        }
        const extra: Dict = this.extend (this.omit (params, 'interval'), {
            'snapshot': true,
        });
        const subscription: Dict = {
            'channel': channel,
        };
        const orderbook = await this.watchPublic (channel, market, messageHash, extra, subscription);
        return orderbook.limit ();
    }

    handleOrderBook (client: Client, message: Dict) {
        const requestParams = this.safeDict (message, 'params', {});
        const marketId = this.safeString (requestParams, 'market_symbol');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const messageHash = 'orderbook:' + symbol;
        const data = this.safeDict (message, 'data', {});
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({});
        }
        const orderbook = this.orderbooks[symbol];
        const event = this.safeString (message, 'event');
        if (event === 'snapshot') {
            const snapshot = this.parseOrderBook (data, symbol, undefined, 'bids', 'asks');
            snapshot['nonce'] = this.safeInteger (data, 'sequence_id');
            orderbook.reset (snapshot);
            const cached = orderbook.cache;
            const cachedLength = cached.length;
            let synced = true;
            for (let i = 0; i < cachedLength; i++) {
                if (synced) {
                    synced = this.handleOrderBookDelta (client, orderbook, cached[i], requestParams);
                }
            }
            orderbook.cache = [];
            if (synced) {
                client.resolve (orderbook, messageHash);
            }
            return;
        }
        if (orderbook['nonce'] === undefined) {
            orderbook.cache.push (data);
            return;
        }
        if (this.handleOrderBookDelta (client, orderbook, data, requestParams)) {
            client.resolve (orderbook, messageHash);
        }
    }

    handleOrderBookDelta (client: Client, orderbook: any, delta: Dict, requestParams: Dict): boolean {
        const nonce = orderbook['nonce'];
        const firstSequenceId = this.safeInteger (delta, 'first_sequence_id');
        const lastSequenceId = this.safeInteger (delta, 'last_sequence_id');
        const restarted = (firstSequenceId === 1) && (nonce > 1);
        if (!restarted && ((lastSequenceId === undefined) || (lastSequenceId <= nonce))) {
            return true;
        }
        if (restarted || ((firstSequenceId !== undefined) && (firstSequenceId > this.sum (nonce, 1)))) {
            orderbook.reset ({});
            this.spawn (this.resubscribeOrderBook, client, requestParams);
            return false;
        }
        this.handleDeltas (orderbook['asks'], this.safeList (delta, 'asks', []));
        this.handleDeltas (orderbook['bids'], this.safeList (delta, 'bids', []));
        orderbook['nonce'] = lastSequenceId;
        const timestamp = this.safeInteger (delta, 'ts');
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
        return true;
    }

    override handleDelta (bookside: any, delta: any) {
        const price = this.safeFloat (delta, 0);
        const amount = this.safeFloat (delta, 1);
        bookside.store (price, amount);
    }

    override handleDeltas (bookside: any, deltas: any[]) {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta (bookside, this.safeList (deltas, i));
        }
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
    async resubscribeOrderBook (client: Client, requestParams: Dict) {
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
        const ohlcv = await this.watchPublic ('candle-' + interval, market, messageHash, params);
        let finalLimit = limit;
        if (this.newUpdates) {
            finalLimit = ohlcv.getLimit (market['symbol'], limit);
        }
        return this.filterBySinceLimit (ohlcv, since, finalLimit, 0, true);
    }

    handleOHLCV (client: Client, message: Dict) {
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
        this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
        let stored = this.safeValue (this.ohlcvs[symbol], timeframe);
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            stored = new ArrayCacheByTimestamp (limit);
            this.ohlcvs[symbol][timeframe] = stored;
        }
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const candle = this.parseWsOHLCV (data[i], market);
            stored.append (candle);
        }
        client.resolve (stored, 'ohlcv:' + symbol + ':' + timeframe);
    }

    override parseWsOHLCV (ohlcv: any, market: Market = undefined): OHLCV {
        return [
            this.safeInteger (ohlcv, 0),
            this.safeNumber (ohlcv, 3),
            this.safeNumber (ohlcv, 1),
            this.safeNumber (ohlcv, 2),
            this.safeNumber (ohlcv, 4),
            this.safeNumber (ohlcv, 5),
        ];
    }

    override ping (client: Client) {
        const entry: Dict = {
            'channel': 'ping',
        };
        return {
            'type': 'message',
            'params': [ entry ],
        };
    }

    handlePong (client: Client, message: Dict) {
        client.lastPong = this.milliseconds ();
        return message;
    }

    handleSubscriptionStatus (client: Client, message: Dict) {
        return message;
    }

    handleErrorMessage (client: Client, message: Dict) {
        const data = this.safeDict (message, 'data', {});
        const errorMessage = this.safeString2 (message, 'message', 'details', this.safeString (data, 'message'));
        const feedback = this.id + ' ' + this.json (message);
        let exception = undefined;
        try {
            this.throwExactlyMatchedException (this.exceptions['ws']['exact'], errorMessage, feedback);
            this.throwBroadlyMatchedException (this.exceptions['ws']['broad'], errorMessage, feedback);
            exception = new ExchangeError (feedback);
        } catch (e) {
            exception = e;
        }
        const requestParams = this.safeDict (message, 'params', {});
        const messageHash = this.messageHashFromParams (requestParams);
        if (messageHash === undefined) {
            client.reject (exception);
            return;
        }
        client.reject (exception, messageHash);
        if (messageHash in client.subscriptions) {
            delete client.subscriptions[messageHash];
        }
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
        const parts = channel.split ('-');
        const name = this.safeString (parts, 0);
        const marketId = this.safeString (requestParams, 'market_symbol');
        if (marketId === undefined) {
            return undefined;
        }
        const symbol = this.safeSymbol (marketId);
        if (name === 'candle') {
            const options = this.safeDict (this.options, 'watchOHLCV', {});
            const timeframes = this.safeDict (options, 'timeframes', {});
            const timeframe = this.findTimeframe (this.safeString (parts, 1), timeframes);
            return 'ohlcv:' + symbol + ':' + timeframe;
        }
        return name + ':' + symbol;
    }

    override handleMessage (client: Client, message: Dict) {
        const event = this.safeString (message, 'event');
        if (event === 'error') {
            this.handleErrorMessage (client, message);
            return;
        }
        const requestParams = this.safeDict (message, 'params', {});
        const channel = this.safeString (requestParams, 'channel', '');
        if (channel === 'ping') {
            this.handlePong (client, message);
            return;
        }
        if (event === 'success') {
            this.handleSubscriptionStatus (client, message);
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
        const method = this.safeValue (methods, name);
        if (method !== undefined) {
            method.call (this, client, message);
        }
    }
}
