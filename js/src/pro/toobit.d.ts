import toobitRest from '../toobit.js';
import type { Int, Str, Ticker, OrderBook, Order, Trade, OHLCV, Dict, Dictionary, List, Market, Strings, Tickers, Balances, Position } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';
export default class toobit extends toobitRest {
    describe(): Dict;
    ping(client: Client): Dict;
    handleListMessage(client: Client, message: List): void;
    handleListItem(client: Client, item: Dict): void;
    handleMessage(client: Client, message: Dict): void;
    handleStreamMessage(client: Client, message: Dict, topic: string): void;
    handleIncomingPong(client: Client, pongTimestamp: Int): void;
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
    watchTrades(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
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
    watchTradesForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    /**
     * @method
     * @name toobit#unWatchTrades
     * @description unsubscribes from the trades channel
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#trade-streams
     * @param {string} symbol unified symbol of the market to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    unWatchTrades(symbol: string, params?: Dict): Promise<boolean>;
    /**
     * @method
     * @name toobit#unWatchTradesForSymbols
     * @description unsubscribes from the trades channel for a list of symbols
     * @see https://api-docs.toobit.com/api/spot-websocket-market-data.html#trade-streams
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} true after sending the cancel request or if there is no connection and nothing to cancel
     */
    unWatchTradesForSymbols(symbols: string[], params?: Dict): Promise<boolean>;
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
    unSubscribePublic(rawTopic: string, symbolValue: string, subscription: Dict, params?: Dict): Promise<boolean>;
    handleTrades(client: Client, message: Dict): void;
    parseWsTrade(trade: Dict, market?: Market): Trade;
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
    watchOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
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
    watchOHLCVForSymbols(symbolsAndTimeframes: string[][], since?: Int, limit?: Int, params?: Dict): Promise<Dictionary<Dictionary<OHLCV[]>>>;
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
    unWatchOHLCV(symbol: string, timeframe?: string, params?: Dict): Promise<boolean>;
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
    unWatchOHLCVForSymbols(symbolsAndTimeframes: string[][], params?: Dict): Promise<boolean>;
    handleOHLCV(client: Client, message: Dict): void;
    parseWsOHLCV(ohlcv: Dict, market?: Market): OHLCV;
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
    watchTicker(symbol: string, params?: Dict): Promise<Ticker>;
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
    watchTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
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
    unWatchTicker(symbol: string, params?: Dict): Promise<boolean>;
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
    unWatchTickers(symbols?: Strings, params?: Dict): Promise<boolean>;
    handleTickers(client: Client, message: Dict): void;
    parseWsTicker(ticker: Dict, market?: Market): Ticker;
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
    watchOrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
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
    watchOrderBookForSymbols(symbols: string[], limit?: Int, params?: Dict): Promise<OrderBook>;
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
    unWatchOrderBook(symbol: string, params?: Dict): Promise<boolean>;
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
    unWatchOrderBookForSymbols(symbols: string[], params?: Dict): Promise<boolean>;
    handleOrderBook(client: Client, message: Dict): void;
    handleDelta(bookside: OrderBookSide, delta: List): void;
    handleOrderBookPartialSnapshot(client: Client, message: Dict): void;
    setOrderBookSnapshot(client: Client, message: Dict, channel: string): void;
    /**
     * @method
     * @name toobit#watchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://api-docs.toobit.com/api/spot-websocket-account.html#payload-account-update
     * @see https://api-docs.toobit.com/api/usdt-m-websocket-account.html#event-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    watchBalance(params?: Dict): Promise<Balances>;
    setBalanceCache(client: Client, marketType: Str, subscriptionHash?: Str, params?: Dict): void;
    handleBalance(client: Client, message: Dict): void;
    loadBalanceSnapshot(client: Client, messageHash: string, marketType: Str): Promise<void>;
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
    watchOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    handleOrder(client: Client, message: Dict): void;
    parseWsOrder(order: Dict, market?: Market): Order;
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
    watchMyTrades(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    handleMyTrade(client: Client, message: Dict): void;
    parseMyTrade(trade: Dict, market?: Market): Trade;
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
    watchPositions(symbols?: Strings, since?: Int, limit?: Int, params?: Dict): Promise<Position[]>;
    setPositionsCache(client: Client, type: string, symbols?: Strings): void;
    loadPositionsSnapshot(client: Client, messageHash: string, type: string): Promise<void>;
    handlePositions(client: Client, message: Dict): void;
    parseWsPosition(position: Dict, market?: Market): Position;
    authenticate(params?: Dict): Promise<void>;
    setWsOptions(entry: Dict): void;
    keepAliveListenKey(params?: Dict): Promise<void>;
    getUserStreamUrl(): string;
    handleErrorMessage(client: Client, message: Dict): boolean;
}
