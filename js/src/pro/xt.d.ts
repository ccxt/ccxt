import xtRest from '../xt.js';
import { ArrayCache, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import { Balances, Dict, NullableDict, FundingRate, Int, Market, OHLCV, Order, OrderBook, Position, Str, Strings, Ticker, Tickers, Trade, List } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
export default class xt extends xtRest {
    describe(): Dict;
    /**
     * @ignore
     * @method
     * @description required for private endpoints
     * @param {string} isContract true for contract trades
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/GetWsToken
     * @see https://doc.xt.com/docs/futures/UserWebsocket/General_WSS_information
     * @returns {string} listen key / access token
     */
    getListenKey(isContract: boolean): Promise<Str>;
    getCacheIndex(orderbook: NullableDict, cache: List): number;
    handleBookDelta(orderbook: WsOrderBook, delta: Dict | List): void;
    /**
     * @ignore
     * @method
     * @description Connects to a websocket channel
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/RequestMessageFormat
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/General_WSS_information
     * @param {string} name name of the channel
     * @param {string} access public or private
     * @param {string} methodName the name of the CCXT class method
     * @param {object} [market] CCXT market
     * @param {string[]} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the xt api
     * @returns {object} data from the websocket stream
     */
    subscribe(name: string, api: string, methodName: 'watchTicker', market?: Market, symbols?: Strings, params?: Dict): Promise<Ticker>;
    subscribe(name: string, api: string, methodName: 'watchTickers', market?: Market, symbols?: Strings, params?: Dict): Promise<Tickers>;
    subscribe(name: string, api: string, methodName: 'watchOHLCV', market?: Market, symbols?: Strings, params?: Dict): Promise<ArrayCacheByTimestamp>;
    subscribe(name: string, api: string, methodName: 'watchTrades' | 'watchOrders' | 'watchMyTrades', market?: Market, symbols?: Strings, params?: Dict): Promise<ArrayCache>;
    subscribe(name: string, api: string, methodName: 'watchOrderBook', market?: Market, symbols?: Strings, params?: Dict): Promise<WsOrderBook>;
    subscribe(name: string, api: string, methodName: 'watchBalance', market?: Market, symbols?: Strings, params?: Dict): Promise<Balances>;
    subscribe(name: string, api: string, methodName: 'watchPositions', market?: Market, symbols?: Strings, params?: Dict): Promise<Position[]>;
    subscribe(name: string, api: string, methodName: 'watchFundingRate', market?: Market, symbols?: Strings, params?: Dict): Promise<FundingRate>;
    subscribe(name: string, api: string, methodName: string, market?: Market, symbols?: Strings, params?: Dict): Promise<unknown>;
    /**
     * @ignore
     * @method
     * @description Connects to a websocket channel
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/RequestMessageFormat
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/General_WSS_information
     * @param {string} messageHash the message hash of the subscription
     * @param {string} name name of the channel
     * @param {string} access public or private
     * @param {string} methodName the name of the CCXT class method
     * @param {string} topic topic of the subscription
     * @param {object} [market] CCXT market
     * @param {string[]} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the xt api
     * @param {object} subscriptionParams extra parameters specific to the subscription
     * @returns {object} data from the websocket stream
     */
    unSubscribe(messageHash: string, name: string, access: string, methodName: string, topic: string, market?: Market, symbols?: Strings, params?: Dict, subscriptionParams?: Dict): Promise<unknown>;
    /**
     * @method
     * @name xt#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_ticker' (contract only) or 'ticker', default = 'ticker' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    watchTicker(symbol: string, params?: Dict): Promise<Ticker>;
    /**
     * @method
     * @name xt#unWatchTicker
     * @description stops watching a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_ticker' (contract only) or 'ticker', default = 'ticker' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    unWatchTicker(symbol: string, params?: Dict): Promise<unknown>;
    /**
     * @method
     * @name xt#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_tickers' (contract only) or 'tickers', default = 'tickers' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    watchTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    /**
     * @method
     * @name xt#unWatchTickers
     * @description stops watching a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Ticker
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/AggTicker
     * @param {string} [symbols] unified market symbols
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'agg_tickers' (contract only) or 'tickers', default = 'tickers' - the endpoint that will be streamed
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/en/latest/manual.html#ticker-structure}
     */
    unWatchTickers(symbols?: Strings, params?: Dict): Promise<unknown>;
    /**
     * @method
     * @name xt#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Kline
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/Kline
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 8h, 12h, 1d, 3d, 1w, or 1M
     * @param {int} [since] not used by xt watchOHLCV
     * @param {int} [limit] not used by xt watchOHLCV
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    watchOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    /**
     * @method
     * @name xt#unWatchOHLCV
     * @description stops watching historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/Kline
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/Kline
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 8h, 12h, 1d, 3d, 1w, or 1M
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    unWatchOHLCV(symbol: string, timeframe?: string, params?: Dict): Promise<unknown>;
    /**
     * @method
     * @name xt#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/TradeRecord
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/TradeRecord
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/en/latest/manual.html?#public-trades}
     */
    watchTrades(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    /**
     * @method
     * @name xt#unWatchTrades
     * @description stops watching the list of most recent trades for a particular symbol
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/TradeRecord
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/TradeRecord
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/en/latest/manual.html?#public-trades}
     */
    unWatchTrades(symbol: string, params?: Dict): Promise<unknown>;
    /**
     * @method
     * @name xt#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/LimitedDepth
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/IncrementalDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/LimitedDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/IncrementalDepth
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] not used by xt watchOrderBook
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {int} [params.levels] 5, 10, 20, or 50, every update is then a full book of that many levels, do not combine it with a subscription without levels for the same symbol
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    watchOrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
    /**
     * @method
     * @name xt#unWatchOrderBook
     * @description stops watching information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/LimitedDepth
     * @see https://doc.xt.com/docs/spot/WebSocket%20Public/IncrementalDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/LimitedDepth
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/IncrementalDepth
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {int} [params.levels] 5, 10, 20, or 50
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/en/latest/manual.html#order-book-structure} indexed by market symbols
     */
    unWatchOrderBook(symbol: string, params?: Dict): Promise<unknown>;
    /**
     * @method
     * @name xt#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/OrderChange
     * @see https://doc.xt.com/docs/futures/UserWebsocket/UserOrder
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] not used by xt watchOrders
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/en/latest/manual.html#order-structure}
     */
    watchOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    /**
     * @method
     * @name xt#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/OrderFilled
     * @see https://doc.xt.com/docs/futures/UserWebsocket/Transactions
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of  orde structures to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    watchMyTrades(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    /**
     * @method
     * @name xt#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://doc.xt.com/docs/spot/WebSocket%20Private/BalanceChange
     * @see https://doc.xt.com/docs/futures/UserWebsocket/BalanceChange
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [balance structures]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    watchBalance(params?: Dict): Promise<Balances>;
    /**
     * @method
     * @name xt#watchPositions
     * @see https://doc.xt.com/docs/futures/UserWebsocket/ChangePosition
     * @description watch all open positions
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {number} [since] since timestamp
     * @param {number} [limit] limit
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    watchPositions(symbols?: Strings, since?: Int, limit?: Int, params?: Dict): Promise<Position[]>;
    /**
     * @method
     * @name xt#watchFundingRate
     * @description watch the current funding rate
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/FundRate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/en/latest/manual.html#funding-rate-structure}
     */
    watchFundingRate(symbol: string, params?: Dict): Promise<FundingRate>;
    /**
     * @method
     * @name xt#unWatchFundingRate
     * @description stops watching the funding rate
     * @see https://doc.xt.com/docs/futures/WebsocKetV2/FundRate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/en/latest/manual.html#funding-rate-structure}
     */
    unWatchFundingRate(symbol: string, params?: Dict): Promise<unknown>;
    handleFundingRate(client: Client, message: Dict): Dict;
    setPositionsCache(client: Client): void;
    loadPositionsSnapshot(client: Client, messageHash: string): Promise<void>;
    handlePosition(client: Client, message: Dict): void;
    handleTicker(client: Client, message: Dict): Dict;
    handleTickers(client: Client, message: Dict): Dict;
    handleOHLCV(client: Client, message: Dict): Dict;
    handleTrade(client: Client, message: Dict): Dict;
    handleOrderBook(client: Client, message: Dict): void;
    parseWsOrderTrade(trade: Dict, market?: Market): Trade;
    parseWsOrder(order: Dict, market?: Market): Order;
    handleOrder(client: Client, message: Dict): Dict;
    handleBalance(client: Client, message: Dict): void;
    handleMyTrades(client: Client, message: Dict): void;
    handleTextMessage(client: Client, message: string): void;
    handleMessage(client: Client, message: Dict): void;
    ping(client: Client): string;
    handleSubscriptionStatus(client: Client, message: Dict): Dict;
    handleUnSubscription(client: Client, subscription: Dict): void;
    handleErrorMessage(client: Client, message: Dict): boolean;
}
