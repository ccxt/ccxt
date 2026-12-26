
//  ---------------------------------------------------------------------------

import dydxRest from '../dydx.js';
import { ArrayCache, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { ADLEvent, Int, Str, Trade, Dict, Dictionary, List, OrderBook, OHLCV, Market } from '../base/types.js';
import Client from '../base/ws/Client.js';
import { ArgumentsRequired, ExchangeError } from '../base/errors.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class dydx extends dydxRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': false,
                'watchTicker': false,
                'watchTickers': false,
                'watchTrades': true,
                'watchADLEvent': true,
                'watchADLEvents': true,
                'watchMyADLEvent': true,
                'watchMyADLEvents': true,
                'watchOrderBook': true,
                'watchOHLCV': true,
            },
            'urls': {
                'test': {
                    'ws': 'wss://indexer.v4testnet.dydx.exchange/v4/ws',
                },
                'api': {
                    'ws': 'wss://indexer.dydx.trade/v4/ws',
                },
            },
            'options': {},
            'streaming': {},
            'exceptions': {},
        });
    }

    /**
     * @method
     * @name dydx#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.dydx.xyz/indexer-client/websockets#trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://github.com/ccxt/ccxt/wiki/Manual#public-trades}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url: string = this.urls['api']['ws'];
        const market = this.market (symbol);
        const messageHash = 'trade:' + market['symbol'];
        const request: Dict = {
            'type': 'subscribe',
            'channel': 'v4_trades',
            'id': market['id'],
        };
        const trades: ArrayCache = await this.watch (url, messageHash, this.extend (request, params), messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name dydx#unWatchTrades
     * @description unsubscribes from the trades channel
     * @see https://docs.dydx.xyz/indexer-client/websockets#trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url: string = this.urls['api']['ws'];
        const market = this.market (symbol);
        const messageHash = 'trade:' + market['symbol'];
        const request: Dict = {
            'type': 'unsubscribe',
            'channel': 'v4_trades',
            'id': market['id'],
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash);
    }

    /**
     * @method
     * @name dydx#watchADLEvents
     * @description watches public auto-deleveraging executions
     * @see https://docs.dydx.xyz/indexer-client/websockets#trades
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of ADL event structures
     */
    override async watchADLEvents (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const messageHash = 'adlEvents:' + market['symbol'];
        const request: Dict = {
            'type': 'subscribe',
            'channel': 'v4_trades',
            'id': market['id'],
        };
        const events = await this.watch (this.urls['api']['ws'], messageHash, this.extend (request, params), 'trade:' + market['symbol']) as ADLEvent[];
        return this.filterBySinceLimit (events, since, limit, 'timestamp', true);
    }

    /**
     * @method
     * @name dydx#watchMyADLEvents
     * @description watches subaccount auto-deleveraging executions on the public indexer
     * @see https://docs.dydx.xyz/indexer-client/websockets#subaccounts
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @param {string} [params.user] wallet address
     * @param {string} [params.address] wallet address, defaults to walletAddress
     * @param {string} [params.subAccountNumber] subaccount number, defaults to 0
     * @returns {object[]} a list of ADL event structures
     */
    override async watchMyADLEvents (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const [ address, paramsAddress ] = this.handlePublicAddress ('watchMyADLEvents', params);
        if (address === undefined) {
            throw new ArgumentsRequired (this.id + ' watchMyADLEvents() requires a user address');
        }
        const [ subAccountNumber, query ] = this.handleOptionStringAndParams (paramsAddress, 'watchMyADLEvents', 'subAccountNumber', '0');
        const symbolResolved = (symbol === undefined) ? undefined : this.symbol (symbol);
        const messageHash = (symbolResolved === undefined) ? 'myADLEvents' : 'myADLEvents:' + symbolResolved;
        const subscriptionHash = 'subaccount:' + address + '/' + subAccountNumber;
        const request: Dict = {
            'type': 'subscribe',
            'channel': 'v4_subaccounts',
            'id': address + '/' + subAccountNumber,
        };
        const events = await this.watch (this.urls['api']['ws'], messageHash, this.extend (request, query), subscriptionHash) as ADLEvent[];
        return this.filterBySymbolSinceLimit (events, symbolResolved, since, limit, true);
    }

    /**
     * @ignore
     * @method
     * @name dydx#handleADLFills
     * @description handles fresh deleveraged and offsetting subaccount fills
     * @param {object} client websocket client
     * @param {object} message raw indexer message
     * @returns {void}
     */
    handleADLFills (client: Client, message: Dict): void {
        if (this.safeString (message, 'type') === 'subscribed') {
            return;
        }
        const contents = this.safeDict (message, 'contents', {});
        const fills = this.safeList (contents, 'fills', []);
        const events: ADLEvent[] = [];
        for (let i = 0; i < fills.length; i++) {
            const raw = this.safeDict (fills, i, {});
            const fillType = this.safeString (raw, 'type');
            if ((fillType === 'DELEVERAGED') || (fillType === 'OFFSETTING')) {
                const timestamp = this.parse8601 (this.safeString (raw, 'createdAt'));
                events.push ({
                    'info': raw,
                    'id': this.safeString (raw, 'id'),
                    'type': 'execution',
                    'symbol': this.safeSymbol (this.safeString (raw, 'ticker')),
                    'timestamp': timestamp,
                    'datetime': this.iso8601 (timestamp),
                    'side': this.safeStringLower (raw, 'side'),
                    'price': this.safeNumber (raw, 'price'),
                    'amount': this.safeNumber (raw, 'size'),
                });
            }
        }
        this.handleADLEvents (client, events, true);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        // {
        //     "type": "subscribed",
        //     "connection_id": "9011edff-d8f7-47fc-bbc6-0c7b5ba7dfae",
        //     "message_id": 3,
        //     "channel": "v4_trades",
        //     "id": "BTC-USD",
        //     "contents": {
        //         "trades": [
        //             {
        //                 "id": "02b6148d0000000200000005",
        //                 "side": "BUY",
        //                 "size": "0.024",
        //                 "price": "114581",
        //                 "type": "LIMIT",
        //                 "createdAt": "2025-08-04T00:42:07.119Z",
        //                 "createdAtHeight": "45487245"
        //             }
        //         ]
        //     }
        // }
        //
        const marketId = this.safeString (message, 'id');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        const content = this.safeDict (message, 'contents');
        const rawTrades = this.safeList (content, 'trades', []);
        const tradesBySymbol: Dictionary<ArrayCache> = this.trades;
        let stored: ArrayCache | undefined = undefined;
        if (symbol in tradesBySymbol) {
            stored = tradesBySymbol[symbol];
        }
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            stored = new ArrayCache (limit);
            tradesBySymbol[symbol] = stored;
            this.trades = tradesBySymbol;
        }
        const parsedTrades = this.parseTrades (rawTrades, market);
        const events: ADLEvent[] = [];
        if (this.safeString (message, 'type') !== 'subscribed') {
            for (let i = 0; i < rawTrades.length; i++) {
                const raw = this.safeDict (rawTrades, i, {});
                if (this.safeString (raw, 'type') === 'DELEVERAGED') {
                    const timestamp = this.parse8601 (this.safeString (raw, 'createdAt'));
                    events.push ({
                        'info': raw,
                        'id': this.safeString (raw, 'id'),
                        'type': 'execution',
                        'symbol': symbol,
                        'timestamp': timestamp,
                        'datetime': this.iso8601 (timestamp),
                        'side': this.safeStringLower (raw, 'side'),
                        'price': this.safeNumber (raw, 'price'),
                        'amount': this.safeNumber (raw, 'size'),
                    });
                }
            }
        }
        this.handleADLEvents (client, events, false);
        for (let i = 0; i < parsedTrades.length; i++) {
            stored.append (parsedTrades[i]);
        }
        const messageHash = 'trade' + ':' + symbol;
        client.resolve (stored, messageHash);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // {
        //     "id": "02b6148d0000000200000003",
        //     "side": "BUY",
        //     "size": "0.024",
        //     "price": "114581",
        //     "type": "LIMIT",
        //     "createdAt": "2025-08-04T00:42:07.118Z",
        //     "createdAtHeight": "45487244"
        // }
        //
        const timestamp = this.parse8601 (this.safeString (trade, 'createdAt'));
        return this.safeTrade ({
            'id': this.safeString (trade, 'id'),
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeString (market, 'symbol'),
            'order': undefined,
            'type': this.safeStringLower (trade, 'type'),
            'side': this.safeStringLower (trade, 'side'),
            'takerOrMaker': undefined,
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString (trade, 'size'),
            'cost': undefined,
            'fee': undefined,
        }, market);
    }

    /**
     * @method
     * @name dydx#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.dydx.xyz/indexer-client/websockets#orders
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url: string = this.urls['api']['ws'];
        const market = this.market (symbol);
        const messageHash = 'orderbook:' + market['symbol'];
        const request: Dict = {
            'type': 'subscribe',
            'channel': 'v4_orderbook',
            'id': market['id'],
        };
        const orderbook: WsOrderBook = await this.watch (url, messageHash, this.extend (request, params), messageHash);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name dydx#unWatchOrderBook
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.dydx.xyz/indexer-client/websockets#orders
     * @param {string} symbol unified array of symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url: string = this.urls['api']['ws'];
        const market = this.market (symbol);
        const messageHash = 'orderbook:' + market['symbol'];
        const request: Dict = {
            'type': 'unsubscribe',
            'channel': 'v4_orderbook',
            'id': market['id'],
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // {
        //     "type": "subscribed",
        //     "connection_id": "7af140fb-b33d-4f0e-8f4c-30f16337b360",
        //     "message_id": 1,
        //     "channel": "v4_orderbook",
        //     "id": "BTC-USD",
        //     "contents": {
        //         "bids": [
        //             {
        //                 "price": "114623",
        //                 "size": "0.1112"
        //             }
        //         ],
        //         "asks": [
        //             {
        //                 "price": "114624",
        //                 "size": "0.0872"
        //             }
        //         ]
        //     }
        // }
        //
        const marketId = this.safeString (message, 'id');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        const content = this.safeDict (message, 'contents');
        const orderbooks: Dictionary<WsOrderBook> = this.orderbooks;
        let orderbook: WsOrderBook | undefined = undefined;
        if (symbol in orderbooks) {
            orderbook = orderbooks[symbol];
        }
        if (orderbook === undefined) {
            orderbook = this.orderBook ();
        }
        const orderbookDict: Dict = orderbook;
        orderbookDict['symbol'] = symbol;
        const asks = this.safeList (content, 'asks', []);
        const bids = this.safeList (content, 'bids', []);
        this.handleDeltas (orderbookDict['asks'], asks);
        this.handleDeltas (orderbookDict['bids'], bids);
        orderbookDict['nonce'] = this.safeInteger (message, 'message_id');
        const messageHash = 'orderbook:' + symbol;
        orderbooks[symbol] = orderbook;
        this.orderbooks = orderbooks;
        client.resolve (orderbook, messageHash);
    }

    override handleDelta (bookside: OrderBookSide, delta: Dict | List): void {
        if (Array.isArray (delta)) {
            const price = this.safeFloat (delta, 0);
            const amount = this.safeFloat (delta, 1);
            bookside.store (price, amount);
        } else {
            const bidAsk = this.parseOrderBookBidAsk (delta, 'price', 'size');
            bookside.storeArray (bidAsk);
        }
    }

    /**
     * @method
     * @name dydx#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.dydx.xyz/indexer-client/websockets#candles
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
        const url: string = this.urls['api']['ws'];
        const market = this.market (symbol);
        const messageHash = 'ohlcv:' + market['symbol'];
        const resolution = this.safeString (this.timeframes, timeframe, timeframe);
        const request: Dict = {
            'type': 'subscribe',
            'channel': 'v4_candles',
            'id': this.safeString (market, 'id', '') + '/' + resolution,
        };
        const ohlcv: ArrayCacheByTimestamp = await this.watch (url, messageHash, this.extend (request, params), messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbol, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    /**
     * @method
     * @name dydx#unWatchOHLCV
     * @description unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.dydx.xyz/indexer-client/websockets#candles
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {object} [params.timezone] if provided, kline intervals are interpreted in that timezone instead of UTC, example '+08:00'
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url: string = this.urls['api']['ws'];
        const market = this.market (symbol);
        const messageHash = 'ohlcv:' + market['symbol'];
        const resolution = this.safeString (this.timeframes, timeframe, timeframe);
        const request: Dict = {
            'type': 'unsubscribe',
            'channel': 'v4_candles',
            'id': this.safeString (market, 'id', '') + '/' + resolution,
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        // {
        //     "type": "subscribed",
        //     "connection_id": "e00b6e27-590c-4e91-a24d-b0645289434b",
        //     "message_id": 1,
        //     "channel": "v4_candles",
        //     "id": "BTC-USD/1MIN",
        //     "contents": {
        //         "candles": [
        //             {
        //                 "startedAt": "2025-08-05T03:40:00.000Z",
        //                 "ticker": "BTC-USD",
        //                 "resolution": "1MIN",
        //                 "low": "114249",
        //                 "high": "114256",
        //                 "open": "114256",
        //                 "close": "114249",
        //                 "baseTokenVolume": "0.4726",
        //                 "usdVolume": "53996.1818",
        //                 "trades": 7,
        //                 "startingOpenInterest": "501.7424",
        //                 "orderbookMidPriceOpen": "114255.5",
        //                 "orderbookMidPriceClose": "114255.5"
        //             }
        //         ]
        //     }
        // }
        // {
        //     "type": "channel_data",
        //     "connection_id": "e00b6e27-590c-4e91-a24d-b0645289434b",
        //     "message_id": 3,
        //     "id": "BTC-USD/1MIN",
        //     "channel": "v4_candles",
        //     "version": "1.0.0",
        //     "contents": {
        //         "startedAt": "2025-08-05T03:40:00.000Z",
        //         "ticker": "BTC-USD",
        //         "resolution": "1MIN",
        //         "low": "114249",
        //         "high": "114262",
        //         "open": "114256",
        //         "close": "114261",
        //         "baseTokenVolume": "0.4753",
        //         "usdVolume": "54304.6873",
        //         "trades": 9,
        //         "startingOpenInterest": "501.7424",
        //         "orderbookMidPriceOpen": "114255.5",
        //         "orderbookMidPriceClose": "114255.5"
        //     }
        // }
        //
        const id = this.safeString (message, 'id', '');
        const part = id.split ('/');
        const interval = this.safeString (part, 1);
        const timeframe = this.findTimeframe (interval);
        const marketId = this.safeString (part, 0);
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        const content = this.safeDict (message, 'contents', {});
        const candles = this.safeList (content, 'candles');
        const messageHash = 'ohlcv:' + symbol;
        const ohlcv = this.safeDict (candles, 0, content);
        const parsed = this.parseOHLCV (ohlcv, market);
        const ohlcvsBySymbol: Dictionary<Dictionary<ArrayCacheByTimestamp>> = this.ohlcvs;
        const symbolOhlcvs: Dictionary<ArrayCacheByTimestamp> = this.safeDict (ohlcvsBySymbol, symbol, {});
        let stored: ArrayCacheByTimestamp | undefined = undefined;
        if ((timeframe !== undefined) && (timeframe in symbolOhlcvs)) {
            stored = symbolOhlcvs[timeframe];
        }
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            stored = new ArrayCacheByTimestamp (limit);
            const updatedSymbolOhlcvs: Dictionary<ArrayCacheByTimestamp> = this.extend (symbolOhlcvs, {});
            updatedSymbolOhlcvs[(timeframe as string)] = stored;
            ohlcvsBySymbol[symbol] = updatedSymbolOhlcvs;
            this.ohlcvs = ohlcvsBySymbol;
        } else {
            ohlcvsBySymbol[symbol] = symbolOhlcvs;
            this.ohlcvs = ohlcvsBySymbol;
        }
        stored.append (parsed);
        client.resolve (stored, messageHash);
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        // {
        //     "type": "error",
        //     "message": "....",
        //     "connection_id": "9011edff-d8f7-47fc-bbc6-0c7b5ba7dfae",
        //     "message_id": 4
        // }
        //
        try {
            const msg = this.safeString (message, 'message', '');
            throw new ExchangeError (this.id + ' ' + msg);
        } catch (e) {
            client.reject (e);
        }
        return true;
    }

    override handleMessage (client: Client, message: Dict): void {
        const type = this.safeString (message, 'type');
        if (type === 'error') {
            this.handleErrorMessage (client, message);
            return;
        }
        if (type !== undefined) {
            const topic = this.safeString (message, 'channel');
            if (topic === 'v4_trades') {
                this.handleTrades (client, message);
            } else if (topic === 'v4_subaccounts') {
                this.handleADLFills (client, message);
            } else if (topic === 'v4_orderbook') {
                this.handleOrderBook (client, message);
            } else if (topic === 'v4_candles') {
                this.handleOHLCV (client, message);
            }
        }
    }
}
