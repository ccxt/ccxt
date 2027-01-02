import deribitRest from '../deribit.js';
import { ArrayCache, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Int, Str, OrderBook, Order, Trade, Ticker, OHLCV, Balances, Dict, Dictionary, Strings, Tickers, Market, List, int, NullableList } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';
export default class deribit extends deribitRest {
    describe(): Dict;
    requestId(): int;
    /**
     * @method
     * @name deribit#watchBalance
     * @see https://docs.deribit.com/subscriptions/user/userportfoliocurrency
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    watchBalance(params?: Dict): Promise<Balances>;
    handleBalance(client: Client, message: Dict): void;
    /**
     * @method
     * @name deribit#watchTicker
     * @see https://docs.deribit.com/subscriptions/market-data/tickerinstrument_nameinterval
     * @description watches a price ticker, a statistical calculation with the information for a specific market.
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] specify aggregation and frequency of notifications. Possible values: 100ms, raw
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    watchTicker(symbol: string, params?: Dict): Promise<Ticker>;
    /**
     * @method
     * @name deribit#watchTickers
     * @see https://docs.deribit.com/subscriptions/market-data/tickerinstrument_nameinterval
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] specify aggregation and frequency of notifications. Possible values: 100ms, raw
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    watchTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    /**
     * @method
     * @name deribit#unWatchTicker
     * @description unsubscribes from the ticker channel
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] the interval the subscription was opened with. Possible values: 100ms, raw
     * @returns {boolean} status of the unwatch request
     */
    unWatchTicker(symbol: string, params?: Dict): Promise<boolean>;
    /**
     * @method
     * @name deribit#unWatchTickers
     * @description unsubscribes from the ticker channel for a list of symbols
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] the interval the subscription was opened with. Possible values: 100ms, raw
     * @returns {boolean} status of the unwatch request
     */
    unWatchTickers(symbols?: Strings, params?: Dict): Promise<boolean>;
    handleTicker(client: Client, message: Dict): void;
    /**
     * @method
     * @name deribit#watchBidsAsks
     * @see https://docs.deribit.com/subscriptions/market-data/quoteinstrument_name
     * @description watches best bid & ask for symbols
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    watchBidsAsks(symbols?: Strings, params?: Dict): Promise<Tickers>;
    /**
     * @method
     * @name deribit#unWatchBidsAsks
     * @description unsubscribes from the best bid & ask channel for a list of symbols
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    unWatchBidsAsks(symbols?: Strings, params?: Dict): Promise<boolean>;
    handleBidAsk(client: Client, message: Dict): void;
    parseWsBidAsk(ticker: Dict, market?: Market): Ticker;
    /**
     * @method
     * @name deribit#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.deribit.com/subscriptions/trades/tradesinstrument_nameinterval
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] specify aggregation and frequency of notifications. Possible values: 100ms, raw
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    watchTrades(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    /**
     * @method
     * @name deribit#watchTradesForSymbols
     * @description get the list of most recent trades for a list of symbols
     * @see https://docs.deribit.com/subscriptions/trades/tradesinstrument_nameinterval
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    watchTradesForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    handleTrades(client: Client, message: Dict): void;
    /**
     * @method
     * @name deribit#unWatchTrades
     * @description unsubscribes from the trades channel
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] the interval the subscription was opened with. Possible values: 100ms, raw
     * @returns {boolean} status of the unwatch request
     */
    unWatchTrades(symbol: string, params?: Dict): Promise<boolean>;
    /**
     * @method
     * @name deribit#unWatchTradesForSymbols
     * @description unsubscribes from the trades channel for a list of symbols
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] the interval the subscription was opened with. Possible values: 100ms, raw
     * @returns {boolean} status of the unwatch request
     */
    unWatchTradesForSymbols(symbols: string[], params?: Dict): Promise<boolean>;
    /**
     * @method
     * @name deribit#watchMyTrades
     * @description get the list of trades associated with the user
     * @see https://docs.deribit.com/subscriptions/user/usertradesinstrument_nameinterval
     * @param {string} symbol unified symbol of the market to fetch trades for. Use 'any' to watch all trades
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] specify aggregation and frequency of notifications. Possible values: 100ms, raw
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    watchMyTrades(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    /**
     * @method
     * @name deribit#unWatchMyTrades
     * @description unsubscribes from the user trades channel
     * @see https://docs.deribit.com/api-reference/subscription-management/private-unsubscribe
     * @param {string} [symbol] not used by deribit.unWatchMyTrades, the channel covers all markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] the interval the subscription was opened with. Possible values: raw, 100ms
     * @returns {boolean} status of the unwatch request
     */
    unWatchMyTrades(symbol?: Str, params?: Dict): Promise<boolean>;
    handleMyTrades(client: Client, message: Dict): void;
    /**
     * @method
     * @name deribit#watchOrderBook
     * @see https://docs.deribit.com/subscriptions/orderbook/bookinstrument_namegroupdepthinterval
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.interval] Frequency of notifications. Events will be aggregated over this interval. Possible values: 100ms, raw
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    watchOrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
    /**
     * @method
     * @name deribit#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.deribit.com/subscriptions/orderbook/bookinstrument_namegroupdepthinterval
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    watchOrderBookForSymbols(symbols: string[], limit?: Int, params?: Dict): Promise<OrderBook>;
    /**
     * @method
     * @name deribit#unWatchOrderBook
     * @description unsubscribes from the orderbook channel
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.interval] the interval the subscription was opened with. Possible values: 100ms, raw
     * @param {boolean} [params.useDepthEndpoint] true if the subscription was opened on the book.group.depth.interval channel
     * @param {string} [params.depth] the depth the subscription was opened with, used with useDepthEndpoint
     * @param {string} [params.group] the group the subscription was opened with, used with useDepthEndpoint
     * @returns {boolean} status of the unwatch request
     */
    unWatchOrderBook(symbol: string, params?: Dict): Promise<boolean>;
    /**
     * @method
     * @name deribit#unWatchOrderBookForSymbols
     * @description unsubscribes from the orderbook channel for a list of symbols
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.interval] the interval the subscription was opened with. Possible values: 100ms, raw
     * @param {boolean} [params.useDepthEndpoint] true if the subscription was opened on the book.group.depth.interval channel
     * @param {string} [params.depth] the depth the subscription was opened with, used with useDepthEndpoint
     * @param {string} [params.group] the group the subscription was opened with, used with useDepthEndpoint
     * @returns {boolean} status of the unwatch request
     */
    unWatchOrderBookForSymbols(symbols: string[], params?: Dict): Promise<boolean>;
    handleOrderBook(client: Client, message: Dict): void;
    cleanOrderBook(data: Dict): Dict;
    handleDelta(bookside: OrderBookSide, delta: List): void;
    handleDeltas(bookside: OrderBookSide, deltas: List): void;
    /**
     * @method
     * @name deribit#watchOrders
     * @see https://docs.deribit.com/subscriptions/user/userordersinstrument_nameraw
     * @description watches information on multiple orders made by the user
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    watchOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    /**
     * @method
     * @name deribit#unWatchOrders
     * @description unsubscribes from the user orders channel
     * @see https://docs.deribit.com/api-reference/subscription-management/private-unsubscribe
     * @param {string} [symbol] not used by deribit.unWatchOrders, the channel covers all markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {str} [params.interval] the interval the subscription was opened with. Possible values: raw, 100ms
     * @param {str} [params.currency] the currency the subscription was opened with, default is any
     * @param {str} [params.kind] the instrument kind the subscription was opened with, default is any
     * @returns {boolean} status of the unwatch request
     */
    unWatchOrders(symbol?: Str, params?: Dict): Promise<boolean>;
    handleOrders(client: Client, message: Dict): void;
    /**
     * @method
     * @name deribit#watchOHLCV
     * @see https://docs.deribit.com/subscriptions/market-data/charttradesinstrument_nameresolution
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    watchOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    /**
     * @method
     * @name deribit#watchOHLCVForSymbols
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.deribit.com/subscriptions/market-data/charttradesinstrument_nameresolution
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to fetch OHLCV data for, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    watchOHLCVForSymbols(symbolsAndTimeframes: string[][], since?: Int, limit?: Int, params?: Dict): Promise<Dictionary<Dictionary<OHLCV[]>>>;
    /**
     * @method
     * @name deribit#unWatchOHLCV
     * @description unsubscribes from the candlestick channel
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    unWatchOHLCV(symbol: string, timeframe?: string, params?: Dict): Promise<boolean>;
    /**
     * @method
     * @name deribit#unWatchOHLCVForSymbols
     * @description unsubscribes from the candlestick channel for a list of symbols and timeframes
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to unsubscribe from, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    unWatchOHLCVForSymbols(symbolsAndTimeframes: string[][], params?: Dict): Promise<boolean>;
    handleOHLCV(client: Client, message: Dict): void;
    parseWsOHLCV(ohlcv: Dict, market?: Market): OHLCV;
    watchMultipleWrapper(name: 'trades', subscription: Str, symbolsArray: string[], params?: Dict): Promise<ArrayCache>;
    watchMultipleWrapper(name: 'book', subscription: Str, symbolsArray: string[], params?: Dict): Promise<WsOrderBook>;
    watchMultipleWrapper(name: 'chart.trades', subscription: Str, symbolsArray: string[][], params?: Dict): Promise<[string, string, ArrayCacheByTimestamp]>;
    watchMultipleWrapper(name: string, subscription: Str, symbolsArray?: NullableList, params?: Dict): Promise<unknown>;
    /**
     * @ignore
     * @method
     * @name deribit#unsubscribeMultipleWrapper
     * @description sends a public/unsubscribe request for a list of symbols and registers the pending unsubscription under the request id
     * @param {string} topic unified cache topic: trades, orderbook, ticker, bidsasks, ohlcv
     * @param {string} channelName exchange channel name
     * @param {string} channelDescriptor exchange channel suffix, the interval the subscription was opened with, not used for bidsasks and ohlcv
     * @param {string[]|string[][]} symbolsArray unified symbols of the markets to unsubscribe from, for ohlcv an array of [symbol, timeframe] pairs
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    unsubscribeMultipleWrapper(topic: string, channelName: string, channelDescriptor: Str, symbolsArray: NullableList, params?: Dict): Promise<boolean>;
    /**
     * @ignore
     * @method
     * @name deribit#unsubscribePrivateChannel
     * @description sends a private/unsubscribe request for a single user channel and registers the pending unsubscription under the request id
     * @param {string} topic unified cache topic: orders, myTrades
     * @param {string} channel exchange channel name, also the message hash of the subscription
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    unsubscribePrivateChannel(topic: string, channel: string, params?: Dict): Promise<boolean>;
    handleUnSubscription(client: Client, subscription: Dict): void;
    handleMessage(client: Client, message: Dict): void;
    handleAuthenticationMessage(client: Client, message: Dict): Dict;
    authenticate(params?: Dict): Promise<unknown>;
}
