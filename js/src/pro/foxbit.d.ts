import foxbitRest from '../foxbit.js';
import type { Balances, Dict, Int, List, Market, MarketInterface, NullableDict, OHLCV, Order, OrderBook, Str, Ticker, Trade } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';
export default class foxbit extends foxbitRest {
    describe(): Dict;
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
    watchPublic(channel: string, market: MarketInterface, messageHash: string, extra?: Dict, subscription?: NullableDict): Promise<unknown>;
    /**
     * @method
     * @name foxbit#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.foxbit.com.br/ws/v3/#tag/ticker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    watchTicker(symbol: string, params?: {}): Promise<Ticker>;
    handleTicker(client: Client, message: Dict): void;
    parseWsTicker(ticker: Dict, market?: Market): Ticker;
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
    watchTrades(symbol: string, since?: Int, limit?: Int, params?: {}): Promise<Trade[]>;
    handleTrades(client: Client, message: Dict): void;
    parseWsTrade(trade: Dict, market?: Market): Trade;
    /**
     * @method
     * @name foxbit#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data, a snapshot that is not ready is asked again options.watchOrderBook.emptySnapshotRetries times and then taken as an empty book, a snapshot the update stream does not back (after a restart of the sequence, or far ahead of the buffered updates) is asked again up to untrustedSnapshotRetries times, and a gap no snapshot fits is resynced up to resyncRetries times, before the watch rejects with InvalidNonce
     * @see https://docs.foxbit.com.br/ws/v3/#tag/orderbook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] not used by foxbit watchOrderBook, the book keeps the snapshot levels and the updates at any depth, so levels below the snapshot depth may be incomplete
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.interval] the update interval of the orderbook channel in milliseconds, one of 100, 250, 500 or 1000, default is 100
     * @returns {object} an [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    watchOrderBook(symbol: string, limit?: Int, params?: {}): Promise<OrderBook>;
    handleOrderBook(client: Client, message: Dict): void;
    /**
     * @ignore
     * @method
     * @name foxbit#handleOrderBookSnapshot
     * @description applies an orderbook snapshot and the updates buffered before it, or asks again for a snapshot that is empty or that the buffered stream cannot back after an epoch reset
     * @param {object} client the public websocket client
     * @param {object} orderbook the stored orderbook
     * @param {object} data the snapshot
     * @param {string} symbol unified market symbol
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {object[]} cached the updates buffered before the snapshot, past options.watchOrderBook.maxBufferedUpdates the oldest ones are dropped and the gap they leave asks for a new snapshot
     */
    handleOrderBookSnapshot(client: Client, orderbook: WsOrderBook, data: Dict, symbol: string, requestParams: Dict, cached: List): void;
    /**
     * @ignore
     * @method
     * @name foxbit#orderBookUpdatesSinceRestart
     * @description copies the buffered updates from the last window of a new epoch on, which starts again from sequence 1, dropping the ones before it
     * @param {object[]} updates the buffered orderbook updates
     * @returns {object[]} a new list with the updates from the last epoch reset on
     */
    orderBookUpdatesSinceRestart(updates: List): List;
    /**
     * @ignore
     * @method
     * @name foxbit#isOrderBookSnapshotTrusted
     * @description after an epoch reset the exchange can still serve the book of the previous epoch, so a snapshot is only trusted when the buffered stream backs it
     * @param {int} sequenceId the sequence id of the snapshot
     * @param {object[]} pending the updates buffered since the epoch reset
     * @param {int} [deadEpochNonce] the highest sequence id of the previous epoch, set when a reset was detected
     * @returns {boolean} true if the snapshot can be applied
     */
    isOrderBookSnapshotTrusted(sequenceId: Int, pending: List, deadEpochNonce: Int): boolean;
    /**
     * @ignore
     * @method
     * @name foxbit#scheduleOrderBookRetry
     * @description asks for a new orderbook snapshot after a backoff of attempt times options.watchOrderBook.emptySnapshotRetryDelay, capped at emptySnapshotRetries times it
     * @param {object} client the public websocket client
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {object} subscription the orderbook subscription
     * @param {string} messageHash the message hash of the orderbook
     * @param {int} attempt the number of the attempt, from 1
     */
    scheduleOrderBookRetry(client: Client, requestParams: Dict, subscription: Dict, messageHash: string, attempt: number): void;
    /**
     * @ignore
     * @method
     * @name foxbit#dropOrderBook
     * @description gives up on an orderbook that cannot be synced: rejects the watch, forgets the subscription and empties the book, so that the next watch subscribes again
     * @param {object} client the public websocket client
     * @param {object} orderbook the stored orderbook
     * @param {string} messageHash the message hash of the orderbook
     * @param {string} message the message of the InvalidNonce the watch rejects with
     */
    dropOrderBook(client: Client, orderbook: WsOrderBook, messageHash: string, message: string): void;
    /**
     * @ignore
     * @method
     * @name foxbit#resyncOrderBook
     * @description resets the orderbook and asks for a new snapshot on the same connection, at once the first time and then with the snapshot retry backoff until a snapshot is applied
     * @param {object} client the public websocket client
     * @param {object} orderbook the stored orderbook
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {object} [seed] the update that detected the problem, kept to be applied over the new snapshot
     * @param {boolean} epochReset true if the stream restarted or ran behind the book, so that a snapshot of the previous epoch is not accepted
     */
    resyncOrderBook(client: Client, orderbook: WsOrderBook, requestParams: Dict, seed: NullableDict, epochReset: boolean): void;
    handleOrderBookDelta(client: Client, orderbook: WsOrderBook, delta: Dict, requestParams: Dict): boolean;
    /**
     * @ignore
     * @method
     * @name foxbit#applyOrderBookUpdate
     * @description applies the levels of an orderbook update and moves the book to its last sequence id
     * @param {object} orderbook the stored orderbook
     * @param {object} delta the orderbook update
     */
    applyOrderBookUpdate(orderbook: WsOrderBook, delta: Dict): void;
    handleDelta(bookside: OrderBookSide, delta: List): void;
    handleDeltas(bookside: OrderBookSide, deltas: List): void;
    /**
     * @ignore
     * @method
     * @name foxbit#retryOrderBookSnapshot
     * @description asks again for an orderbook snapshot after the backoff of an empty or untrusted snapshot or of a repeated resync, unless the book synced in the meantime
     * @param {string} url the url of the public websocket connection
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @param {string} retryId the id of this retry, stored on the subscription that scheduled it
     * @returns {boolean} true once a new snapshot arrived or the book was already synced, false if the subscription failed, the connection that scheduled the retry is gone or a newer retry replaced this one
     */
    retryOrderBookSnapshot(url: string, requestParams: Dict, retryId: string): Promise<boolean>;
    /**
     * @ignore
     * @method
     * @name foxbit#resubscribeOrderBook
     * @description asks for a new orderbook snapshot on the same connection, through the rate limiter, after the sequence ids broke
     * @param {object} client the public websocket client
     * @param {object} requestParams the channel and the market of the orderbook subscription
     * @returns {boolean} true once the new snapshot arrived, false if the subscription failed
     */
    resubscribeOrderBook(client: Client, requestParams: Dict): Promise<boolean>;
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
    watchOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: {}): Promise<OHLCV[]>;
    handleOHLCV(client: Client, message: Dict): void;
    parseWsOHLCV(ohlcv: Dict | List, market?: Market): OHLCV;
    /**
     * @ignore
     * @method
     * @name foxbit#authenticate
     * @description logs in the private websocket connection with a signed message
     * @see https://docs.foxbit.com.br/ws/v3/#tag/authentication
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the login confirmation sent by the exchange
     */
    authenticate(params?: Dict): Promise<Dict>;
    handleAuthenticate(client: Client, message: Dict): void;
    /**
     * @ignore
     * @method
     * @name foxbit#watchPrivate
     * @description logs in and subscribes to one type of the accounts channel
     * @param {string} type one of BALANCE, ORDER or TRADE
     * @param {string} messageHash the message hash the subscription resolves
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the resolved value of the subscription
     */
    watchPrivate(type: string, messageHash: string, params?: Dict): Promise<unknown>;
    /**
     * @method
     * @name foxbit#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders, each update carries one currency, so the first call returns the REST balance unless options.watchBalance.fetchBalanceSnapshot is false, or unless options.watchBalance.awaitBalanceSnapshot is false and an update arrives first, then holding only the currencies updated so far
     * @see https://docs.foxbit.com.br/ws/v3/#tag/accountEvents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    watchBalance(params?: {}): Promise<Balances>;
    /**
     * @ignore
     * @method
     * @name foxbit#loadBalanceSnapshot
     * @description fetches the REST balance for the private connection and merges the updates received meanwhile over it
     * @param {object} client the private websocket client
     * @param {int} snapshotId the id of the balance subscription that asked for it, an answer of a previous one is discarded
     * @returns {boolean} true if the snapshot was applied, false if it failed or a newer balance subscription replaced it
     */
    loadBalanceSnapshot(client: Client, snapshotId: Int): Promise<boolean>;
    handleBalance(client: Client, message: Dict): void;
    /**
     * @method
     * @name foxbit#watchOrders
     * @description watches information on multiple orders made by the user, an order rejected before it was saved carries no id and is not returned
     * @see https://docs.foxbit.com.br/ws/v3/#tag/accountEvents
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    watchOrders(symbol?: Str, since?: Int, limit?: Int, params?: {}): Promise<Order[]>;
    handleOrder(client: Client, message: Dict): void;
    /**
     * @ignore
     * @method
     * @name foxbit#isFinalOrderEvent
     * @description tells if an order event closes the order, a REJECTED state only does when the exchange rejected the order, since unknown states also arrive as REJECTED
     * @param {object} orderData the order event of the accounts channel
     * @returns {boolean} true if no later event can change the state of the order
     */
    isFinalOrderEvent(orderData: Dict): boolean;
    parseWsOrderStatus(status: Str): Str;
    parseWsOrder(order: Dict, market?: Market): Order;
    /**
     * @method
     * @name foxbit#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://docs.foxbit.com.br/ws/v3/#tag/accountEvents
     * @param {string} [symbol] unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    watchMyTrades(symbol?: Str, since?: Int, limit?: Int, params?: {}): Promise<Trade[]>;
    handleMyTrade(client: Client, message: Dict): void;
    ping(client: Client): Dict;
    handlePong(client: Client, message: Dict): Dict;
    handleSubscriptionStatus(client: Client, message: Dict): Dict;
    /**
     * @ignore
     * @method
     * @name foxbit#errorFeedback
     * @description describes an error frame for an exception from its event, routing params, code and message, leaving out the frame the client sent, which the exchange echoes back in input
     * @param {object} message the error frame
     * @param {string} [errorMessage] the error message of the frame
     * @returns {string} the exception message
     */
    errorFeedback(message: Dict, errorMessage: Str): string;
    /**
     * @ignore
     * @method
     * @name foxbit#forgetSubscription
     * @description drops a subscription and its confirmation, so that the next watch subscribes again
     * @param {object} client the websocket client
     * @param {string} subscribeHash the subscribe hash of the subscription
     */
    forgetSubscription(client: Client, subscribeHash: string): void;
    handleErrorMessage(client: Client, message: Dict): void;
    /**
     * @ignore
     * @method
     * @name foxbit#subscribeHashFromParams
     * @description the key of the subscription on the client, shared by the account-wide and the symbol-scoped watches of a private type
     * @param {object} requestParams the params of an incoming message
     * @param {string} messageHash the message hash of the subscription
     * @returns {string} the subscribe hash of the subscription
     */
    subscribeHashFromParams(requestParams: Dict, messageHash: string): string;
    /**
     * @ignore
     * @method
     * @name foxbit#subscribeHashFromMessageHash
     * @description the key of the subscription on the client that resolves a message hash
     * @param {string} messageHash the message hash of a watch
     * @returns {string} the subscribe hash of the subscription
     */
    subscribeHashFromMessageHash(messageHash: string): string;
    /**
     * @ignore
     * @method
     * @name foxbit#messageHashFromParams
     * @description rebuilds the message hash of a subscription from the params the exchange echoes back
     * @param {object} requestParams the params of an incoming message
     * @returns {string|undefined} the message hash of the subscription
     */
    messageHashFromParams(requestParams: Dict): Str;
    handleMessage(client: Client, message: Dict): void;
}
