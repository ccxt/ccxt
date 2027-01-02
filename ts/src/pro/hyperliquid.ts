//  ---------------------------------------------------------------------------

import hyperliquidRest from '../hyperliquid.js';
import { NotSupported, ExchangeError, ArgumentsRequired, RequestTimeout } from '../base/errors.js';
import Client from '../base/ws/Client.js';
import { Int, Str, Market, OrderBook, Trade, OHLCV, Order, Dict, Strings, Ticker, Tickers, type Num, OrderType, OrderSide, type OrderRequest, type BalanceAccount, Balances, Position, Liquidation, type NullableDict, type int } from '../base/types.js';
import { ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide } from '../base/ws/Cache.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

//  ---------------------------------------------------------------------------

export default class hyperliquid extends hyperliquidRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'cancelOrderWs': true,
                'cancelOrdersWs': true,
                'createOrderWs': true,
                'createOrdersWs': true,
                'editOrderWs': true,
                'watchBalance': true,
                'watchBidsAsks': true,
                'watchMyLiquidations': true,
                'watchMyLiquidationsForSymbols': true,
                'watchMyTrades': true,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchTrades': true,
                'watchTradesForSymbols': false,
                'watchPosition': false,
                'unWatchBalance': true,
                'unWatchBidsAsks': true,
                'watchPositions': true,
                'unWatchPositions': true,
                'unWatchOrderBook': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchTrades': true,
                'unWatchOHLCV': true,
                'unWatchMyTrades': true,
                'unWatchOrders': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'public': 'wss://api.hyperliquid.xyz/ws',
                    },
                },
                'test': {
                    'ws': {
                        'public': 'wss://api.hyperliquid-testnet.xyz/ws',
                    },
                },
            },
            'options': {
                'unsubscribeTimeout': 10000, // ms a watch waits for a pending unsubscribe ack
            },
            'streaming': {
                'ping': this.ping,
                'keepAlive': 20000,
            },
            'exceptions': {
                'ws': {
                    'exact': {
                    },
                },
            },
        });
    }

    /**
     * @method
     * @name hyperliquid#createOrdersWs
     * @description create a list of trade orders using WebSocket post request
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#place-an-order
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrdersWs (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url = this.urls['api']['ws']['public'];
        const unsignedRequest = this.ordersActionRequest (orders, params);
        const ordersRequest = await this.signL1Request (unsignedRequest);
        const wrapped = this.wrapAsPostAction (ordersRequest);
        const request = this.safeDict (wrapped, 'request', {});
        const requestId = this.safeString (wrapped, 'requestId');
        if (requestId === undefined) {
            throw new ExchangeError (this.id + ' missing WebSocket order request ID');
        }
        const postHash = 'post:' + requestId;
        const response = await this.watch (url, postHash, request, postHash);
        const responseOjb = this.safeDict (response, 'response', {});
        const data = this.safeDict (responseOjb, 'data', {});
        const statuses = this.safeList (data, 'statuses', []);
        return this.parseOrders (statuses, undefined);
    }

    /**
     * @method
     * @name hyperliquid#createOrderWs
     * @description create a trade order using WebSocket post request
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#place-an-order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'Gtc', 'Ioc', 'Alo'
     * @param {bool} [params.postOnly] true or false whether the order is post-only
     * @param {bool} [params.reduceOnly] true or false whether the order is reduce-only
     * @param {float} [params.triggerPrice] The price at which a trigger order is triggered at
     * @param {string} [params.clientOrderId] client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.slippage] the slippage for market order
     * @param {string} [params.vaultAddress] the vault address for order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrderWs (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ order, globalParams ] = this.parseCreateEditOrderArgs (undefined, symbol, type, side, amount, price, params);
        const orders: Order[] = await this.createOrdersWs ([ order as OrderRequest ], globalParams);
        const ordersLength = orders.length;
        if (ordersLength === 0) {
            // not sure why but it is happening sometimes
            return this.safeOrder ({});
        }
        const parsedOrder = orders[0];
        return parsedOrder;
    }

    /**
     * @method
     * @name hyperliquid#editOrderWs
     * @description edit a trade order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#modify-multiple-orders
     * @param {string} id cancel order id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'Gtc', 'Ioc', 'Alo'
     * @param {bool} [params.postOnly] true or false whether the order is post-only
     * @param {bool} [params.reduceOnly] true or false whether the order is reduce-only
     * @param {float} [params.triggerPrice] The price at which a trigger order is triggered at
     * @param {string} [params.clientOrderId] client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.vaultAddress] the vault address for order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrderWs (id: string, symbol: string, type: string, side: string, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const url = this.urls['api']['ws']['public'];
        const [ order, globalParams ] = this.parseCreateEditOrderArgs (id, symbol, type, side, (amount as number), price, params);
        const unsignedRequest = this.modifyActionRequest ([ order ], globalParams);
        const postRequest = await this.signL1Request (unsignedRequest);
        const wrapped = this.wrapAsPostAction (postRequest);
        const request = this.safeDict (wrapped, 'request', {});
        const requestId = this.safeString (wrapped, 'requestId');
        if (requestId === undefined) {
            throw new ExchangeError (this.id + ' missing WebSocket order request ID');
        }
        const postHash = 'post:' + requestId;
        const response = await this.watch (url, postHash, request, postHash);
        // response is the same as in this.editOrder
        const responseObject = this.safeDict (response, 'response', {});
        const dataObject = this.safeDict (responseObject, 'data', {});
        const statuses = this.safeList (dataObject, 'statuses', []);
        const first = this.safeDict (statuses, 0, {});
        const parsedOrder = this.parseOrder (first, market);
        return parsedOrder;
    }

    /**
     * @method
     * @name hyperliquid#cancelOrdersWs
     * @description cancel multiple orders using WebSocket post request
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/post-requests
     * @param {string[]} ids list of order ids to cancel
     * @param {string} symbol unified symbol of the market the orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.clientOrderId] list of client order ids to cancel instead of order ids
     * @param {string} [params.vaultAddress] the vault address for order cancellation
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrdersWs (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const unsignedRequest = this.cancelOrdersRequest (ids, symbol, params, false);
        const request = await this.signL1Request (unsignedRequest);
        const url = this.urls['api']['ws']['public'];
        const wrapped = this.wrapAsPostAction (request);
        const wsRequest = this.safeDict (wrapped, 'request', {});
        const requestId = this.safeString (wrapped, 'requestId');
        if (requestId === undefined) {
            throw new ExchangeError (this.id + ' missing WebSocket order request ID');
        }
        const postHash = 'post:' + requestId;
        const response = await this.watch (url, postHash, wsRequest, postHash);
        const responseObj = this.safeDict (response, 'response', {});
        const data = this.safeDict (responseObj, 'data', {});
        const statuses = this.safeList (data, 'statuses', []);
        const orders: Order[] = [];
        for (let i = 0; i < statuses.length; i++) {
            const statusDict = this.safeDict (statuses, i);
            if (statusDict !== undefined) {
                orders.push (this.safeOrder ({
                    'info': statusDict,
                    'status': statusDict,
                }));
            } else {
                const statusText = this.safeString (statuses, i);
                orders.push (this.safeOrder ({
                    'info': statusText,
                    'status': statusText,
                }));
            }
        }
        return orders as Order[];
    }

    /**
     * @method
     * @name hyperliquid#cancelOrderWs
     * @description cancel a single order using WebSocket post request
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/post-requests
     * @param {string} id order id to cancel
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] client order id to cancel instead of order id
     * @param {string} [params.vaultAddress] the vault address for order cancellation
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrderWs (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        const orders = await this.cancelOrdersWs ([ id ], symbol, params);
        return this.safeDict (orders, 0) as Order;
    }

    /**
     * @method
     * @name hyperliquid#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'orderbook:' + symbolValue;
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'l2Book',
                'coin': wireCoin,
            },
        };
        const message = this.extend (request, params);
        await this.waitForPendingUnsubscribe (url, messageHash);
        const orderbook: WsOrderBook = await this.watch (url, messageHash, message, messageHash);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name hyperliquid#unWatchOrderBook
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const subMessageHash = 'orderbook:' + symbolValue;
        const messageHash = 'unsubscribe:' + subMessageHash;
        const url = this.urls['api']['ws']['public'];
        const nonce = this.incrementingNonce ();
        const id = this.numberToString (nonce);
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'id': id,
            'method': 'unsubscribe',
            'subscription': {
                'type': 'l2Book',
                'coin': wireCoin,
            },
        };
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "channel": "l2Book",
        //         "data": {
        //             "coin": "BTC",
        //             "time": 1710131872708,
        //             "levels": [
        //                 [
        //                     {
        //                         "px": "68674.0",
        //                         "sz": "0.97139",
        //                         "n": 4
        //                     }
        //                 ],
        //                 [
        //                     {
        //                         "px": "68675.0",
        //                         "sz": "0.04396",
        //                         "n": 1
        //                     }
        //                 ]
        //             ]
        //         }
        //     }
        //
        const entry = this.safeDict (message, 'data', {});
        const coin = this.safeString (entry, 'coin');
        const marketId = this.coinToMarketId (coin);
        const market = this.market (marketId);
        const symbol: string = market['symbol'];
        const rawData = this.safeList (entry, 'levels', []);
        const data: Dict = {
            'bids': this.safeList (rawData, 0, []),
            'asks': this.safeList (rawData, 1, []),
        };
        const timestamp = this.safeInteger (entry, 'time');
        const snapshot = this.parseOrderBook (data, symbol, timestamp, 'bids', 'asks', 'px', 'sz');
        if (!(symbol in this.orderbooks)) {
            const ob = this.orderBook (snapshot);
            this.orderbooks[symbol] = ob;
        }
        const orderbook = this.orderbooks[symbol];
        orderbook.reset (snapshot);
        const messageHash = 'orderbook:' + symbol;
        client.resolve (orderbook, messageHash);
    }

    /**
     * @method
     * @name hyperliquid#watchBidsAsks
     * @description watches the best bid & ask of a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string[]} symbols a list with a single unified symbol, the stream is per market so the method must be called once for each symbol to watch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const bidAskSymbol = this.singleBidAskSymbol ('watchBidsAsks', symbols);
        const market = this.market (bidAskSymbol);
        const symbol: string = market['symbol'];
        const messageHash = 'bidask:' + symbol;
        const url = this.urls['api']['ws']['public'];
        const coin = (market['swap']) ? market['baseName'] : market['id'];
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'bbo',
                'coin': coin,
            },
        };
        const message = this.extend (request, params);
        await this.waitForPendingUnsubscribe (url, messageHash);
        const ticker = await this.watch (url, messageHash, message, messageHash);
        if (this.newUpdates) {
            const result: Dict = {};
            result[symbol] = ticker;
            return result;
        }
        return this.filterByArray (this.bidsasks, 'symbol', [ symbol ]);
    }

    /**
     * @method
     * @name hyperliquid#unWatchBidsAsks
     * @description unWatches the best bid & ask of a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string[]} symbols a list with a single unified symbol, the stream is per market so the method must be called once for each symbol to unwatch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the exchange response
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const bidAskSymbol = this.singleBidAskSymbol ('unWatchBidsAsks', symbols);
        const market = this.market (bidAskSymbol);
        const symbol: string = market['symbol'];
        const subMessageHash = 'bidask:' + symbol;
        const messageHash = 'unsubscribe:' + subMessageHash;
        const url = this.urls['api']['ws']['public'];
        const nonce = this.incrementingNonce ();
        const id = this.numberToString (nonce);
        const coin = (market['swap']) ? market['baseName'] : market['id'];
        const request: Dict = {
            'id': id,
            'method': 'unsubscribe',
            'subscription': {
                'type': 'bbo',
                'coin': coin,
            },
        };
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash);
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#singleBidAskSymbol
     * @description the bbo stream is subscribed per market, returns the only symbol of the list or throws
     * @param {string} methodName the name of the calling method
     * @param {string[]} symbols a list with a single unified symbol
     * @returns {string} the symbol
     */
    singleBidAskSymbol (methodName: string, symbols: Strings = undefined): string {
        let symbolsLength = 0;
        if (symbols !== undefined) {
            symbolsLength = symbols.length;
        }
        if (symbolsLength !== 1) {
            throw new ArgumentsRequired (this.id + ' ' + methodName + '() requires a symbols argument with a single symbol, the stream is per market, call the method once for each symbol');
        }
        return this.safeString (symbols, 0, '');
    }

    handleBidAsk (client: Client, message: Dict): void {
        //
        //     {
        //         "channel": "bbo",
        //         "data": {
        //             "coin": "BTC",
        //             "time": 1795692679488,
        //             "bbo": [
        //                 { "px": "60612.0", "sz": "12.46853", "n": 39 },
        //                 { "px": "60613.0", "sz": "1.43894", "n": 8 }
        //             ]
        //         }
        //     }
        //
        const entry = this.safeDict (message, 'data', {});
        const ticker = this.parseWsBidAsk (entry);
        const symbol = this.safeString (ticker, 'symbol', '');
        this.bidsasks[symbol] = ticker;
        const messageHash = 'bidask:' + symbol;
        client.resolve (ticker, messageHash);
    }

    parseWsBidAsk (ticker: Dict, market: Market = undefined): Ticker {
        const coin = this.safeString (ticker, 'coin');
        const marketId = this.coinToMarketId (coin);
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (ticker, 'time');
        // either side is null when the book has no orders on it
        const levels = this.safeList (ticker, 'bbo', []);
        const bid = this.safeDict (levels, 0, {});
        const ask = this.safeDict (levels, 1, {});
        return this.safeTicker ({
            'symbol': this.safeString (marketResolved, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'bid': this.safeString (bid, 'px'),
            'bidVolume': this.safeString (bid, 'sz'),
            'ask': this.safeString (ask, 'px'),
            'askVolume': this.safeString (ask, 'sz'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name hyperliquid#watchTicker
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        // the single-symbol path subscribes to the per-coin context channel, which hyperliquid
        // pushes at block cadence with full ticker fields (mark, oracle, funding, volume),
        // instead of the aggregate allMids broadcast that only carries mids and arrives at the
        // server's own batch cadence, see https://github.com/ccxt/ccxt/issues/27475
        const messageHash = 'ticker:' + symbolValue;
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                // 'activeSpotAssetCtx' is only a response channel; the subscription type is
                // always 'activeAssetCtx', the server routes spot coins to the spot channel,
                // see https://github.com/ccxt/ccxt/issues/27475
                'type': 'activeAssetCtx',
                'coin': wireCoin,
            },
        };
        await this.waitForPendingUnsubscribe (url, messageHash);
        return await this.watch (url, messageHash, this.extend (request, params), messageHash);
    }

    /**
     * @method
     * @name hyperliquid#unWatchTicker
     * @description unWatches the price ticker stream of a specific market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified symbol of the market to stop watching the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const subMessageHash = 'ticker:' + symbolValue;
        const messageHash = 'unsubscribe:' + subMessageHash;
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'activeAssetCtx',
                'coin': wireCoin,
            },
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash);
    }

    /**
     * @method
     * @name hyperliquid#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.dex] for hip3 tokens subscription, eg: 'xyz' or 'flx`, if symbols are provided we will infer it from the first symbol's market
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true);
        let messageHash = 'tickers';
        const url = this.urls['api']['ws']['public'];
        const subscription: Dict = {
            'type': 'allMids',
        };
        let defaultDex = this.safeString (params, 'dex');
        const firstSymbol = this.safeString (symbolsNormalized, 0);
        if (firstSymbol !== undefined) {
            const market = this.market (firstSymbol);
            const dexName = this.safeString (this.safeDict (market, 'info', {}), 'dex');
            if (dexName !== undefined) {
                defaultDex = dexName;
            }
        }
        const paramsOmitted: Dict = (defaultDex !== undefined) ? this.omit (params, 'dex') : params;
        if (defaultDex !== undefined) {
            messageHash = 'tickers:' + defaultDex;
            subscription['type'] = 'allMids';
            subscription['dex'] = defaultDex;
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': subscription,
        };
        // unWatchTickers always registers the bare 'unsubscribe:tickers' hash, dex-scoped or not
        await this.waitForPendingUnsubscribe (url, 'tickers');
        const tickers = await this.watch (url, messageHash, this.extend (request, paramsOmitted), messageHash);
        if (this.newUpdates) {
            return this.filterByArrayTickers (tickers, 'symbol', symbolsNormalized);
        }
        return this.tickers;
    }

    /**
     * @method
     * @name hyperliquid#unWatchTickers
     * @description unWatches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        this.marketSymbols (symbols, undefined, true);
        const subMessageHash = 'tickers';
        const messageHash = 'unsubscribe:' + subMessageHash;
        const url = this.urls['api']['ws']['public'];
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'allMids',
            },
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash);
    }

    /**
     * @method
     * @name hyperliquid#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('watchMyTrades', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'myTrades';
        const symbolResolved: Str = (symbol !== undefined) ? this.symbol (symbol) : symbol;
        if (symbolResolved !== undefined) {
            messageHash = 'myTrades:' + symbolResolved;
        }
        const url = this.urls['api']['ws']['public'];
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'userFills',
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue);
        if (userAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' watchMyTrades() requires a user address');
        }
        const subscribeHash = 'subscribe:userFills::' + userAddress.toLowerCase ();
        // unWatchMyTrades registers 'unsubscribe:myTrades', not the per-user dedup hash
        await this.waitForPendingUnsubscribe (url, 'myTrades');
        const trades: ArrayCache = await this.watch (url, messageHash, message, subscribeHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name hyperliquid#watchMyLiquidations
     * @description watch the private liquidations of a trading pair
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified CCXT market symbol
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
     */
    override async watchMyLiquidations (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        return await this.watchMyLiquidationsForSymbols ([ symbol ], since, limit, params);
    }

    /**
     * @method
     * @name hyperliquid#watchMyLiquidationsForSymbols
     * @description watch the private liquidations of a list of trading pairs
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string[]} symbols list of unified market symbols
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
     */
    override async watchMyLiquidationsForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('watchMyLiquidationsForSymbols', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, true, true);
        const messageHashes: string[] = [];
        if (this.isEmpty (symbolsNormalized)) {
            messageHashes.push ('myLiquidations');
        } else {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                messageHashes.push ('myLiquidations::' + symbolsNormalized[i]);
            }
        }
        const url = this.urls['api']['ws']['public'];
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'userFills',
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue);
        if (userAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' watchMyLiquidationsForSymbols() requires a user address');
        }
        // shares the userFills subscription with watchMyTrades
        const subscribeHash = 'subscribe:userFills::' + userAddress.toLowerCase ();
        await this.waitForPendingUnsubscribe (url, 'myTrades');
        const newLiquidations: Liquidation[] = await this.watchMultiple (url, messageHashes, message, [ subscribeHash ]);
        if (this.newUpdates) {
            return newLiquidations;
        }
        return this.filterBySymbolsSinceLimit (this.myLiquidations, symbolsNormalized, since, limit, true);
    }

    /**
     * @method
     * @name hyperliquid#unWatchMyTrades
     * @description unWatches information on multiple trades made by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async unWatchMyTrades (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol !== undefined) {
            throw new NotSupported (this.id + ' unWatchMyTrades does not support a symbol argument, unWatch from all markets only');
        }
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('unWatchMyTrades', params);
        const messageHash = 'unsubscribe:myTrades';
        const url = this.urls['api']['ws']['public'];
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'userFills',
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue);
        return await this.watch (url, messageHash, message, messageHash);
    }

    handleWsTickers (client: Client, message: Dict): boolean {
        // hip3 mids
        // {
        //     channel: 'allMids',
        //     data: {
        //         dex: 'flx',
        //         mids: {
        //         'flx:COIN': '270.075',
        //         'flx:CRCL': '78.8175',
        //         'flx:NVDA': '180.64',
        //         'flx:TSLA': '436.075'
        //         }
        //     }
        // }
        //
        // handle hip3 mids
        const data = this.safeDict (message, 'data', {});
        const mids = this.safeDict (data, 'mids', {});
        if (mids !== undefined) {
            const keys = Object.keys (mids);
            for (let i = 0; i < keys.length; i++) {
                const name = keys[i];
                const marketId = this.coinToMarketId (name);
                const market = this.safeMarket (marketId, undefined, undefined, 'swap');
                const symbol: string = this.safeString (market, 'symbol', '');
                const ticker = this.parseWsTicker ({
                    'price': this.safeNumber (mids, name),
                }, market);
                this.tickers[symbol] = ticker;
            }
            let messageHash = 'tickers';
            const dexMessage = this.safeString (data, 'dex');
            if (dexMessage !== undefined) {
                messageHash += ':' + dexMessage;
            }
            client.resolve (this.tickers, messageHash);
        }
        return true;
    }

    handleActiveAssetCtx (client: Client, message: Dict): boolean {
        //
        //     {
        //         "channel": "activeAssetCtx",
        //         "data": {
        //             "coin": "BTC",
        //             "ctx": {
        //                 "dayNtlVlm": "1169046.29406",
        //                 "prevDayPx": "15.322",
        //                 "markPx": "14.3161",
        //                 "midPx": "14.314",
        //                 "oraclePx": "14.32",
        //                 "funding": "0.0000125",
        //                 "openInterest": "688.11",
        //                 "premium": "0.00031774",
        //                 "impactPxs": [ "14.3047", "14.3444" ]
        //             }
        //         }
        //     }
        //
        // the spot variant arrives on the activeSpotAssetCtx channel and carries
        // "circulatingSupply" instead of the swap-only fields
        //
        const data = this.safeDict (message, 'data', {});
        const coin = this.safeString (data, 'coin');
        const marketId = this.coinToMarketId (coin);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const ctx = this.safeDict (data, 'ctx', {});
        const ticker = this.parseWsTicker (ctx, market);
        this.tickers[symbol] = ticker;
        const messageHash = 'ticker:' + symbol;
        client.resolve (ticker, messageHash);
        return true;
    }

    parseWsTicker (rawTicker: Dict, market: Market = undefined): Ticker {
        return this.parseTicker (rawTicker, market);
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "channel": "userFills",
        //         "data": {
        //             "isSnapshot": true,
        //             "user": "0x15f43d1f2dee81424afd891943262aa90f22cc2a",
        //             "fills": [
        //                 {
        //                     "coin": "BTC",
        //                     "px": "72528.0",
        //                     "sz": "0.11693",
        //                     "side": "A",
        //                     "time": 1710208712815,
        //                     "startPosition": "0.11693",
        //                     "dir": "Close Long",
        //                     "closedPnl": "-0.81851",
        //                     "hash": "0xc5adaf35f8402750c218040b0a7bc301130051521273b6f398b3caad3e1f3f5f",
        //                     "oid": 7484888874,
        //                     "crossed": true,
        //                     "fee": "2.968244",
        //                     "liquidationMarkPx": null,
        //                     "tid": 567547935839686,
        //                     "cloid": null
        //                 }
        //             ]
        //         }
        //     }
        //
        // an empty snapshot still seeds the liquidations cache
        this.handleMyLiquidations (client, message);
        const entry = this.safeDict (message, 'data', {});
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const trades = this.myTrades;
        const symbols: Dict = {};
        const data: Dict[] = this.safeList (entry, 'fills', []);
        const dataLength = data.length;
        if (dataLength === 0) {
            return;
        }
        for (let i = 0; i < data.length; i++) {
            const rawTrade = data[i];
            const parsed = this.parseWsTrade (rawTrade);
            const symbol: string = this.safeString (parsed, 'symbol', '');
            symbols[(symbol as string)] = true;
            trades.append (parsed);
        }
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            client.resolve (trades, 'myTrades:' + this.safeString (keys, i, ''));
        }
        // non-symbol specific
        const messageHash = 'myTrades';
        client.resolve (trades, messageHash);
    }

    handleMyLiquidations (client: Client, message: Dict): void {
        //
        // userFills message, see handleMyTrades, liquidation fills carry
        //
        //     "liquidation": {
        //         "liquidatedUser": "0x5c902b2eb0e1d9eb9a232014824ae6247df0a480",
        //         "markPx": "4.69112",
        //         "method": "market"
        //     }
        //
        const entry = this.safeDict (message, 'data', {});
        // every subscription starts with a snapshot, a resubscribe replays it
        const isSnapshot = this.safeBool (entry, 'isSnapshot', false);
        if (isSnapshot || (this.myLiquidations === undefined)) {
            const limit = this.safeInteger (this.options, 'myLiquidationsLimit', 1000);
            this.myLiquidations = new ArrayCache (limit);
        }
        const user = this.safeStringLower (entry, 'user');
        const fills: Dict[] = this.safeList (entry, 'fills', []);
        const newLiquidations: Liquidation[] = [];
        for (let i = 0; i < fills.length; i++) {
            const fill = fills[i];
            const liquidation = this.safeDict (fill, 'liquidation', {});
            // liquidator fills carry the liquidated counterparty here
            if (this.safeStringLower (liquidation, 'liquidatedUser') === user) {
                newLiquidations.push (this.parseLiquidation (fill));
            }
        }
        const newLiquidationsLength = newLiquidations.length;
        if (newLiquidationsLength === 0) {
            return;
        }
        const cache = this.myLiquidations;
        const symbols: Dict = {};
        for (let i = 0; i < newLiquidationsLength; i++) {
            cache.append (newLiquidations[i]);
            const liquidationSymbol = this.safeString (newLiquidations[i], 'symbol', '');
            symbols[liquidationSymbol] = true;
        }
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            const symbol = keys[i];
            const symbolLiquidations = this.filterBySymbol (newLiquidations, symbol);
            client.resolve (symbolLiquidations, 'myLiquidations::' + symbol);
        }
        client.resolve (newLiquidations, 'myLiquidations');
    }

    /**
     * @method
     * @name hyperliquid#watchTrades
     * @description watches information on multiple trades made in a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'trade:' + symbolValue;
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'trades',
                'coin': wireCoin,
            },
        };
        const message = this.extend (request, params);
        await this.waitForPendingUnsubscribe (url, messageHash);
        const trades: ArrayCache = await this.watch (url, messageHash, message, messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name hyperliquid#unWatchTrades
     * @description unWatches information on multiple trades made in a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const subMessageHash = 'trade:' + symbolValue;
        const messageHash = 'unsubscribe:' + subMessageHash;
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'trades',
                'coin': wireCoin,
            },
        };
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "channel": "trades",
        //         "data": [
        //             {
        //                 "coin": "BTC",
        //                 "side": "A",
        //                 "px": "68517.0",
        //                 "sz": "0.005",
        //                 "time": 1710125266669,
        //                 "hash": "0xc872699f116e012186620407fc08a802015e0097c5cce74710697f7272e6e959",
        //                 "tid": 981894269203506
        //             }
        //         ]
        //     }
        //
        const entry = this.safeList (message, 'data', []);
        const entryLength = entry.length;
        if (entryLength === 0) {
            return;
        }
        const first = this.safeDict (entry, 0, {});
        const coin = this.safeString (first, 'coin');
        const marketId = this.coinToMarketId (coin);
        const market = this.market (marketId);
        const symbol: string = market['symbol'];
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            const stored = new ArrayCache (limit);
            this.trades[symbol] = stored;
        }
        const trades = this.trades[symbol];
        for (let i = 0; i < entry.length; i++) {
            const data = this.safeDict (entry, i, {});
            const trade = this.parseWsTrade (data);
            trades.append (trade);
        }
        const messageHash = 'trade:' + symbol;
        client.resolve (trades, messageHash);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // fetchMyTrades
        //
        //     {
        //         "coin": "BTC",
        //         "px": "72528.0",
        //         "sz": "0.11693",
        //         "side": "A",
        //         "time": 1710208712815,
        //         "startPosition": "0.11693",
        //         "dir": "Close Long",
        //         "closedPnl": "-0.81851",
        //         "hash": "0xc5adaf35f8402750c218040b0a7bc301130051521273b6f398b3caad3e1f3f5f",
        //         "oid": 7484888874,
        //         "crossed": true,
        //         "fee": "2.968244",
        //         "liquidationMarkPx": null,
        //         "tid": 567547935839686,
        //         "cloid": null
        //     }
        //
        // fetchTrades
        //
        //     {
        //         "coin": "BTC",
        //         "side": "A",
        //         "px": "68517.0",
        //         "sz": "0.005",
        //         "time": 1710125266669,
        //         "hash": "0xc872699f116e012186620407fc08a802015e0097c5cce74710697f7272e6e959",
        //         "tid": 981894269203506
        //     }
        //
        const timestamp = this.safeInteger (trade, 'time');
        const price = this.safeString (trade, 'px');
        const amount = this.safeString (trade, 'sz');
        const coin = this.safeString (trade, 'coin');
        const marketId = this.coinToMarketId (coin);
        const marketResolved: Market = this.safeMarket (marketId);
        const symbol = this.safeString (marketResolved, 'symbol');
        const id = this.safeString (trade, 'tid');
        let side = this.safeString (trade, 'side');
        if (side !== undefined) {
            side = (side === 'A') ? 'sell' : 'buy';
        }
        const fee = this.safeString (trade, 'fee');
        return this.safeTrade ({
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': symbol,
            'id': id,
            'order': this.safeString (trade, 'oid'),
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': { 'cost': fee, 'currency': 'USDC' },
        }, marketResolved);
    }

    /**
     * @method
     * @name hyperliquid#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, close price, and the volume of a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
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
        const symbolValue: string = market['symbol'];
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'candle',
                'coin': wireCoin,
                'interval': timeframe,
            },
        };
        const messageHash = 'candles:' + timeframe + ':' + symbolValue;
        const message = this.extend (request, params);
        await this.waitForPendingUnsubscribe (url, messageHash);
        const ohlcv: ArrayCacheByTimestamp = await this.watch (url, messageHash, message, messageHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    /**
     * @method
     * @name hyperliquid#unWatchOHLCV
     * @description watches historical candlestick data containing the open, high, low, close price, and the volume of a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const url = this.urls['api']['ws']['public'];
        let wireCoin: string = this.safeString (market, 'id', '');
        if (market['swap']) {
            wireCoin = this.safeString (market, 'baseName', '');
        }
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'candle',
                'coin': wireCoin,
                'interval': timeframe,
            },
        };
        const subMessageHash = 'candles:' + timeframe + ':' + symbolValue;
        const messagehash = 'unsubscribe:' + subMessageHash;
        const message = this.extend (request, params);
        return await this.watch (url, messagehash, message, messagehash);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         channel: 'candle',
        //         data: {
        //             t: 1710146280000,
        //             T: 1710146339999,
        //             s: 'BTC',
        //             i: '1m',
        //             o: '71400.0',
        //             c: '71411.0',
        //             h: '71422.0',
        //             l: '71389.0',
        //             v: '1.20407',
        //             n: 20
        //         }
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const base = this.safeString (data, 's');
        const marketId = this.coinToMarketId (base);
        const symbol = this.safeSymbol (marketId);
        const timeframe = this.safeString (data, 'i', '');
        if (!(symbol in this.ohlcvs)) {
            this.ohlcvs[symbol] = {};
        }
        if (!((timeframe as string) in this.ohlcvs[symbol])) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            const stored = new ArrayCacheByTimestamp (limit);
            this.ohlcvs[symbol][(timeframe as string)] = stored;
        }
        const ohlcv = this.ohlcvs[symbol][(timeframe as string)];
        const parsed = this.parseOHLCV (data);
        ohlcv.append (parsed);
        const messageHash = 'candles:' + timeframe + ':' + symbol;
        client.resolve (ohlcv, messageHash);
    }

    handleWsPost (client: Client, message: Dict): void {
        //    {
        //         channel: "post",
        //         data: {
        //             id: <number>,
        //             response: {
        //                  type: "info" | "action" | "error",
        //                  payload: { ... }
        //         }
        //    }
        const data = this.safeDict (message, 'data');
        const id = this.safeString (data, 'id');
        const response = this.safeDict (data, 'response');
        const payload = this.safeDict (response, 'payload');
        if (id !== undefined) {
            client.resolve (payload, 'post:' + id);
        }
    }

    /**
     * @method
     * @name hyperliquid#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.dex] for hip3 tokens subscription, eg: 'xyz' or 'flx'
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('watchBalance', params);
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBalance', undefined, paramsValue);
        const unifiedResult = await this.isUnifiedEnabled ('watchBalance', userAddress, false, paramsMarketType);
        const isUnifiedEnabled = this.safeBool (unifiedResult, 0, false);
        const paramsValue2: Dict = this.safeDict (unifiedResult, 1, paramsMarketType);
        const dex = this.safeString (paramsValue2, 'dex');
        const isSpot = ((type === 'spot') || isUnifiedEnabled) && (dex === undefined);
        let topic: Str = 'clearinghouseState';
        if (isSpot) {
            topic = 'spotState';
        }
        const messageHash = topic + '::balance';
        const url = this.urls['api']['ws']['public'];
        const subscription: Dict = {
            'type': topic,
            'user': userAddress,
        };
        if (isSpot) {
            if (isUnifiedEnabled) {
                subscription['isPortfolioMargin'] = true;
            }
        } else {
            if (dex !== undefined) {
                subscription['dex'] = dex;
            }
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': subscription,
        };
        const message = this.extend (request, paramsValue2);
        // the swap topic 'clearinghouseState' is one server subscription shared
        // with watchPositions, so a pending unWatchPositions delays this watch
        // too - its ack tears the shared stream down and sweeps both futures
        await this.waitForPendingUnsubscribe (url, topic);
        return await this.watch (url, messageHash, message, topic);
    }

    /**
     * @method
     * @name hyperliquid#unWatchBalance
     * @description unWatches balance
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} status of the unwatch request
     */
    async unWatchBalance (params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url = this.urls['api']['ws']['public'];
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('unWatchBalance', params);
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('unWatchBalance', undefined, paramsValue);
        const unifiedResult = await this.isUnifiedEnabled ('unWatchBalance', userAddress, false, paramsMarketType);
        const isUnifiedEnabled = this.safeBool (unifiedResult, 0, false);
        const paramsValue2 = this.safeDict (unifiedResult, 1, paramsMarketType);
        const dex = this.safeString (paramsValue2, 'dex');
        const isSpot = ((type === 'spot') || isUnifiedEnabled) && (dex === undefined);
        let topic: Str = 'clearinghouseState';
        if (isSpot) {
            topic = 'spotState';
        }
        const messageHash = 'unsubscribe' + ':' + topic;
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': topic,
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue2);
        return await this.watch (url, messageHash, message, messageHash);
    }

    handleBalance (client: Client, message: Dict): void {
        //
        // spot
        // {
        //     "channel": "spotState",
        //     "data": {
        //         "user": "0xeeeeexxxxeeeee",
        //         "spotState": {
        //             "balances": [
        //                 {
        //                     "coin": "USDH",
        //                     "token": 360,
        //                     "total": "0.0",
        //                     "hold": "0.0",
        //                     "entryNtl": "0.0"
        //                 }
        //             ],
        //             "tokenToAvailableAfterMaintenance": [
        //                 [
        //                     0,
        //                     "56.1"
        //                 ]
        //             ]
        //         }
        //     }
        // }
        // swap
        // {
        //     "channel": "clearinghouseState",
        //     "data": {
        //         "dex": "",
        //         "user": "0xeeeeexxxxeeeee",
        //         "clearinghouseState": {
        //             "marginSummary": {
        //                 "accountValue": "0.0",
        //                 "totalNtlPos": "0.0",
        //                 "totalRawUsd": "0.0",
        //                 "totalMarginUsed": "0.0"
        //             },
        //             "crossMarginSummary": {
        //                 "accountValue": "0.0",
        //                 "totalNtlPos": "0.0",
        //                 "totalRawUsd": "0.0",
        //                 "totalMarginUsed": "0.0"
        //             },
        //             "crossMaintenanceMarginUsed": "0.0",
        //             "withdrawable": "0.0",
        //             "assetPositions": [],
        //             "time": 1776000003409
        //         }
        //     }
        // }
        //
        if (this.balance === undefined) {
            this.balance = {};
        }
        const topic = this.safeString (message, 'channel');
        let rawBalances: NullableDict[] = [];
        let clearinghouseState: NullableDict = undefined;
        let account: string = '';
        let timestamp: Int = undefined;
        const data = this.safeDict (message, 'data', {});
        if (topic === 'spotState') {
            const spotState = this.safeDict (data, 'spotState');
            rawBalances = this.safeList (spotState, 'balances', []);
            account = 'spot';
        }
        if (topic === 'clearinghouseState') {
            account = 'swap';
            clearinghouseState = this.safeDict (data, 'clearinghouseState');
            rawBalances.push (clearinghouseState);
            timestamp = this.safeInteger (clearinghouseState, 'time');
            this.handlePositions (client, message);
        }
        for (let i = 0; i < rawBalances.length; i++) {
            this.parseWsBalance (this.safeDict (rawBalances, i, {}), account);
        }
        if (!(account in this.balance)) {
            this.balance[(account as string)] = {};
        }
        const accountEntry: Dict = this.safeDict (this.balance, account, {});
        if (topic === 'spotState') {
            accountEntry['info'] = rawBalances;
        } else if (topic === 'clearinghouseState') {
            accountEntry['info'] = clearinghouseState;
        } else {
            accountEntry['info'] = undefined;
        }
        accountEntry['timestamp'] = timestamp;
        accountEntry['datetime'] = this.iso8601 (timestamp);
        this.balance[(account as string)] = this.safeBalance (accountEntry);
        if (topic !== undefined) {
            const messageHash = topic + '::balance';
            client.resolve (this.balance[(account as string)], messageHash);
        }
    }

    parseWsBalance (balance: Dict, accountType: Str = undefined): void {
        //
        // spot
        //     {
        //         "coin": "USDH",
        //         "token": 360,
        //         "total": "0.0",
        //         "hold": "0.0",
        //         "entryNtl": "0.0"
        //     }
        // swap
        //     {
        //         "marginSummary": {
        //             "accountValue": "0.0",
        //             "totalNtlPos": "0.0",
        //             "totalRawUsd": "0.0",
        //             "totalMarginUsed": "0.0"
        //         },
        //         "crossMarginSummary": {
        //             "accountValue": "0.0",
        //             "totalNtlPos": "0.0",
        //             "totalRawUsd": "0.0",
        //             "totalMarginUsed": "0.0"
        //         },
        //         "crossMaintenanceMarginUsed": "0.0",
        //         "withdrawable": "0.0",
        //         "assetPositions": [],
        //         "time": 1776000003409
        //     }
        //
        const account: BalanceAccount = this.account ();
        const currencyId = this.safeString (balance, 'coin');
        let code: Str = undefined;
        if (currencyId === undefined) {
            code = 'USDC';
            const marginSummary = this.safeDict (balance, 'marginSummary', {});
            account['free'] = this.safeString (balance, 'withdrawable');
            account['used'] = this.safeString (marginSummary, 'totalMarginUsed');
            account['total'] = this.safeString (marginSummary, 'accountValue');
        } else {
            code = this.safeCurrencyCode (currencyId);
            account['used'] = this.safeString (balance, 'hold');
            account['total'] = this.safeString (balance, 'total');
        }
        if (accountType !== undefined) {
            const accountBalance = this.safeDict (this.balance, accountType, {});
            if (code !== undefined) {
                accountBalance[code] = account;
            }
            this.balance[accountType] = accountBalance;
        } else {
            if (code !== undefined) {
                this.balance[code] = account;
            }
        }
    }

    /**
     * @method
     * @name hyperliquid#watchPositions
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @description watch all open positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.dex] for hip3 tokens subscription, eg: 'xyz' or 'flx`, if symbols are provided we will infer it from the first symbol's market
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('watchPositions', params);
        const topic = 'clearinghouseState';
        let messageHash = topic + '::positions';
        const hasSymbols = (symbols !== undefined) && !this.isEmpty (symbols);
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        if (hasSymbols && (symbolsNormalized !== undefined)) {
            const joinParts: string[] = [];
            for (let si = 0; si < symbolsNormalized.length; si++) {
                const symbolEntry: string = this.safeString (symbolsNormalized, si, '');
                joinParts.push (symbolEntry);
            }
            messageHash += '::' + joinParts.join (',');
        }
        const url = this.urls['api']['ws']['public'];
        const subscription: Dict = {
            'type': topic,
            'user': userAddress,
        };
        const dexName = this.getDexFromSymbols ('watchPositions', symbolsNormalized);
        if (dexName !== undefined) {
            subscription['dex'] = dexName;
        }
        const request: Dict = {
            'method': 'subscribe',
            'subscription': subscription,
        };
        const message = this.extend (request, paramsValue);
        // the topic 'clearinghouseState' is one server subscription shared with
        // the swap watchBalance, so a pending unWatchBalance delays this watch
        // too - its ack tears the shared stream down and sweeps both futures
        await this.waitForPendingUnsubscribe (url, topic);
        const client = this.client (url);
        this.setPositionsCache (client, symbolsNormalized);
        const cache = this.positions;
        const newPositions = await this.watch (url, messageHash, message, topic);
        if (this.newUpdates) {
            return newPositions;
        }
        return this.filterBySymbolsSinceLimit (cache, symbolsNormalized, since, limit, true);
    }

    setPositionsCache (client: Client, symbols: Strings = undefined): void {
        if (this.positions !== undefined) {
            return;
        }
        this.positions = new ArrayCacheBySymbolBySide ();
    }

    handlePositions (client: Client, message: Dict): void {
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const cache = this.positions;
        const data = this.safeDict (message, 'data', {});
        const clearinghouseState = this.safeDict (data, 'clearinghouseState', {});
        const newPositions: Position[] = [];
        const rawPositions: Dict[] = this.safeList (clearinghouseState, 'assetPositions', []);
        for (let i = 0; i < rawPositions.length; i++) {
            const rawPosition = rawPositions[i];
            const position = this.parsePosition (rawPosition);
            newPositions.push (position);
            cache.append (position);
        }
        const baseMessageHash = 'clearinghouseState::positions';
        const messageHashes: string[] = this.findMessageHashes (client, baseMessageHash);
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split ('::');
            const symbolsString = this.safeString (parts, 2);
            if (symbolsString === undefined) {
                continue;
            }
            const symbols = symbolsString.split (',');
            const positions = this.filterByArray (newPositions, 'symbol', symbols, false);
            if (!this.isEmpty (positions)) {
                client.resolve (positions, messageHash);
            }
        }
        client.resolve (newPositions, baseMessageHash);
    }

    /**
     * @method
     * @name hyperliquid#unWatchPositions
     * @description unWatches all open positions
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} status of the unwatch request
     */
    override async unWatchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if ((symbols !== undefined) && !this.isEmpty (symbols)) {
            throw new NotSupported (this.id + ' unWatchPositions() does not support a symbol parameter, you must unwatch all orders');
        }
        const messageHash = 'unsubscribe:clearinghouseState';
        const url = this.urls['api']['ws']['public'];
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('unWatchPositions', params);
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'clearinghouseState',
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue);
        return await this.watch (url, messageHash, message, messageHash);
    }

    /**
     * @method
     * @name hyperliquid#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('watchOrders', params);
        let market: Market = undefined;
        let messageHash = 'order';
        if (symbol !== undefined) {
            market = this.market (symbol);
            messageHash = 'order:' + market['symbol'];
        }
        const symbolResolved: Str = (market !== undefined) ? market['symbol'] : symbol;
        const url = this.urls['api']['ws']['public'];
        const request: Dict = {
            'method': 'subscribe',
            'subscription': {
                'type': 'orderUpdates',
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue);
        // dedup by (channel, user), not by messageHash: the server subscription is per-user,
        // so a second user must send its own subscribe (https://github.com/ccxt/ccxt/issues/28369),
        // and a second symbol-scoped call for the same user must NOT resend - hyperliquid answers
        // duplicates on the error channel ("Already subscribed"), which rejects every pending
        // future on the connection. address lowercased because the server is case-insensitive.
        // note: orderUpdates payloads carry no user, so resolution/data stays shared across users
        if (userAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' watchOrders() requires a user address');
        }
        const subscribeHash = 'subscribe:orderUpdates::' + userAddress.toLowerCase ();
        // unWatchOrders registers 'unsubscribe:order', not the per-user dedup hash
        await this.waitForPendingUnsubscribe (url, 'order');
        const orders: ArrayCache = await this.watch (url, messageHash, message, subscribeHash);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name hyperliquid#unWatchOrders
     * @description unWatches information on multiple orders made by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async unWatchOrders (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol !== undefined) {
            throw new NotSupported (this.id + ' unWatchOrders() does not support a symbol argument, unWatch from all markets only');
        }
        const messageHash = 'unsubscribe:order';
        const url = this.urls['api']['ws']['public'];
        const [ userAddress, paramsValue ] = this.handlePublicAddress ('unWatchOrders', params);
        const request: Dict = {
            'method': 'unsubscribe',
            'subscription': {
                'type': 'orderUpdates',
                'user': userAddress,
            },
        };
        const message = this.extend (request, paramsValue);
        return await this.watch (url, messageHash, message, messageHash);
    }

    handleOrder (client: Client, message: Dict): void {
        //
        //     {
        //         channel: 'orderUpdates',
        //         data: [
        //             {
        //                 order: {
        //                     coin: 'BTC',
        //                     side: 'B',
        //                     limitPx: '30000.0',
        //                     sz: '0.001',
        //                     oid: 7456484275,
        //                     timestamp: 1710163596492,
        //                     origSz: '0.001'
        //                 },
        //                 status: 'open',
        //                 statusTimestamp: 1710163596492
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.safeList (message, 'data', []);
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const dataLength = data.length;
        if (dataLength === 0) {
            return;
        }
        const stored = this.orders;
        const messageHash = 'order';
        const marketSymbols: Dict = {};
        for (let i = 0; i < data.length; i++) {
            const rawOrder = data[i];
            const order = this.parseOrder (rawOrder);
            stored.append (order);
            const symbol = order['symbol'];
            marketSymbols[(symbol as string)] = true;
        }
        const keys = Object.keys (marketSymbols);
        for (let i = 0; i < keys.length; i++) {
            const symbol = keys[i];
            const innerMessageHash = messageHash + ':' + symbol;
            client.resolve (stored, innerMessageHash);
        }
        client.resolve (stored, messageHash);
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //    {
        //      "channel": "post",
        //      "data": {
        //        "id": 1,
        //        "response": {
        //          "type": "action",
        //          "payload": {
        //            "status": "ok",
        //            "response": {
        //              "type": "order",
        //              "data": {
        //                "statuses": [
        //                  {
        //                    "error": "Order price cannot be more than 80% away from the reference price"
        //                  }
        //                ]
        //              }
        //            }
        //          }
        //        }
        //      }
        //    }
        //
        //    {
        //         "channel": "error",
        //         "data": "Error parsing JSON into valid websocket request: { \"type\": \"allMids\" }"
        //     }
        //
        const channel = this.safeString (message, 'channel', '');
        if (channel === 'error') {
            const ret_msg = this.safeString (message, 'data', '');
            if (ret_msg.indexOf ('Already subscribed') >= 0) {
                // a duplicate subscribe is harmless - the server-side subscription is intact
                // and data keeps flowing; rejecting all pending futures here would poison the
                // whole connection, see https://github.com/ccxt/ccxt/issues/28369
                return true;
            }
            if (ret_msg.indexOf ('Already unsubscribed') >= 0) {
                // the requested state is already reached, so the unWatch call resolves through the
                // regular unsubscription handler, the subscription is echoed only inside the text
                const subscriptionStart = ret_msg.indexOf ('{');
                const subscription = this.parseJson (ret_msg.slice (subscriptionStart));
                if (subscription !== undefined) {
                    this.handleUnsubscription (client, subscription);
                    return true;
                }
            }
            const error = new ExchangeError (this.id + ' ' + ret_msg);
            return this.rejectPostError (client, error, undefined, ret_msg);
        }
        const data = this.safeDict (message, 'data', {});
        let id = this.safeString (message, 'id');
        if (id === undefined) {
            id = this.safeString (data, 'id');
        }
        const messageHash = (id === undefined) ? undefined : 'post:' + id;
        const response = this.safeDict (data, 'response', {});
        const payload = this.safeDict (response, 'payload', {});
        const status = this.safeString (payload, 'status');
        if (status !== undefined && status !== 'ok') {
            const error = new ExchangeError (this.id + ' ' + this.json (payload));
            return this.rejectPostError (client, error, messageHash, this.json (payload));
        }
        const type = this.safeString (payload, 'type');
        if (type === 'error') {
            const error = new ExchangeError (this.id + ' ' + this.json (payload));
            return this.rejectPostError (client, error, messageHash, this.json (payload));
        }
        try {
            this.handleErrors (0, '', '', '', {}, this.json (payload), payload, {}, undefined);
        } catch (e) {
            return this.rejectPostError (client, e, messageHash, this.json (payload));
        }
        return false;
    }

    rejectPostError (client: Client, rejection: unknown, messageHash: Str, reason: string): boolean {
        if (messageHash !== undefined) {
            client.reject (rejection, messageHash);
            return true;
        }
        // an error without a request id is not proof that an in-flight order failed, so posts settle as unknown outcome
        const messageHashes: string[] = this.findMessageHashes (client, '');
        for (let i = 0; i < messageHashes.length; i++) {
            const pendingHash = messageHashes[i];
            if (pendingHash.indexOf ('post:') === 0) {
                client.reject (new RequestTimeout (this.id + ' order outcome unknown: ' + reason), pendingHash);
            } else {
                client.reject (rejection, pendingHash);
            }
        }
        return true;
    }

    /**
     * @method
     * @name hyperliquid#waitForPendingUnsubscribe
     * @ignore
     * @description waits for the acknowledgement of a still-pending unsubscribe request for the same subscription before subscribing again — a watch armed inside that window would never send a subscribe (deduplicated against the stale entry) and its future would be rejected by the pending ack, see https://github.com/ccxt/ccxt/issues/30419
     * @param {string} url the websocket endpoint the subscription lives on
     * @param {string} subHash the subscription hash the watch call is about to register
     * @returns {any} resolves once no unsubscribe request is pending for the subscription, or after options.unsubscribeTimeout ms
     */
    async waitForPendingUnsubscribe (url: string, subHash: string): Promise<void> {
        if (url in this.clients) {
            const client = this.client (url);
            const unsubHash = 'unsubscribe:' + subHash;
            if (unsubHash in client.subscriptions) {
                // share the unWatch caller's future; a lost ack is timed out so the watch cannot hang
                const timeout = this.safeInteger (this.options, 'unsubscribeTimeout', 10000);
                this.delay (timeout, this.expirePendingUnsubscribe, client, subHash, unsubHash);
                try {
                    await client.future (unsubHash);
                } catch (e) {
                    if (!(e instanceof RequestTimeout)) {
                        throw e;
                    }
                }
            }
        }
        return undefined;
    }

    async expirePendingUnsubscribe (client: Client, subHash: string, unsubHash: string): Promise<void> {
        if (unsubHash in client.subscriptions) {
            const error = new RequestTimeout (this.id + ' unsubscribe ' + subHash + ' was not acknowledged');
            client.reject (error, unsubHash);
            this.cleanUnsubscription (client, subHash, unsubHash);
        }
    }

    handleOrderBookUnsubscription (client: Client, subscription: Dict): void {
        //
        //        "subscription":{
        //           "type":"l2Book",
        //           "coin":"BTC",
        //           "nSigFigs":5,
        //           "mantissa":null
        //        }
        //
        const coin = this.safeString (subscription, 'coin');
        const marketId = this.coinToMarketId (coin);
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = 'orderbook:' + symbol;
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.orderbooks) {
            delete this.orderbooks[symbol];
        }
    }

    handleTradesUnsubscription (client: Client, subscription: Dict): void {
        //
        const coin = this.safeString (subscription, 'coin');
        const marketId = this.coinToMarketId (coin);
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = 'trade:' + symbol;
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.trades) {
            delete this.trades[symbol];
        }
    }

    handleTickersUnsubscription (client: Client, subscription: Dict): void {
        //
        const subMessageHash = 'tickers';
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        const tickers: Dict = this.extend ({}, this.tickers);
        const symbols = Object.keys (tickers);
        for (let i = 0; i < symbols.length; i++) {
            delete this.tickers[symbols[i]];
        }
    }

    handleBidAskUnsubscription (client: Client, subscription: Dict): void {
        //
        //        "subscription":{
        //           "type":"bbo",
        //           "coin":"BTC"
        //        }
        //
        const coin = this.safeString (subscription, 'coin');
        const marketId = this.coinToMarketId (coin);
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = 'bidask:' + symbol;
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.bidsasks) {
            delete this.bidsasks[symbol];
        }
    }

    handleTickerUnsubscription (client: Client, subscription: Dict): void {
        //
        const coin = this.safeString (subscription, 'coin');
        const marketId = this.coinToMarketId (coin);
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = 'ticker:' + symbol;
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.tickers) {
            delete this.tickers[symbol];
        }
    }

    handleOHLCVUnsubscription (client: Client, subscription: Dict): void {
        const coin = this.safeString (subscription, 'coin');
        const marketId = this.coinToMarketId (coin);
        const symbol = this.safeSymbol (marketId);
        const interval = this.safeString (subscription, 'interval', '');
        const timeframe = this.findTimeframe (interval);
        if ((timeframe === undefined) || (symbol === undefined)) {
            return;
        }
        const subMessageHash = 'candles:' + timeframe + ':' + symbol;
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.ohlcvs) {
            if ((timeframe as string) in this.ohlcvs[symbol]) {
                delete this.ohlcvs[symbol][(timeframe as string)];
            }
        }
    }

    handleOrderUnsubscription (client: Client, subscription: Dict): void {
        const subHash = 'order';
        const unSubHash = 'unsubscribe:' + subHash;
        this.cleanUnsubscription (client, subHash, unSubHash, true);
        // the prefix sweep above can't see the per-user dedup key (prefix-disjoint by design);
        // clear it for the user echoed in the ack so a later watch re-subscribes
        const user = this.safeStringLower (subscription, 'user');
        if (user !== undefined) {
            const subscribeHash = 'subscribe:orderUpdates::' + user;
            if (subscribeHash in client.subscriptions) {
                delete client.subscriptions[subscribeHash];
            }
        }
        const topicStructure = {
            'topic': 'orders',
        };
        this.cleanCache (topicStructure);
    }

    handleMyTradesUnsubscription (client: Client, subscription: Dict): void {
        const subHash = 'myTrades';
        const unSubHash = 'unsubscribe:' + subHash;
        this.cleanUnsubscription (client, subHash, unSubHash, true);
        // userFills also feeds watchMyLiquidations
        this.cleanUnsubscription (client, 'myLiquidations', unSubHash, true);
        this.myLiquidations = undefined;
        // the prefix sweep above can't see the per-user dedup key (prefix-disjoint by design);
        // clear it for the user echoed in the ack so a later watch re-subscribes
        const user = this.safeStringLower (subscription, 'user');
        if (user !== undefined) {
            const subscribeHash = 'subscribe:userFills::' + user;
            if (subscribeHash in client.subscriptions) {
                delete client.subscriptions[subscribeHash];
            }
        }
        const topicStructure = {
            'topic': 'myTrades',
        };
        this.cleanCache (topicStructure);
    }

    handlePositionsUnsubscription (client: Client, subscription: Dict): void {
        const subHash = 'clearinghouseState';
        const unSubHash = 'unsubscribe:' + subHash;
        this.cleanUnsubscription (client, subHash, unSubHash, true);
        const topicStructure = {
            'topic': 'positions',
        };
        this.cleanCache (topicStructure);
        // clean swap balance if it existed
        if ('swap' in this.balance) {
            delete this.balance['swap'];
        }
    }

    handleSpotBalanceUnsubscription (client: Client, subscription: Dict): void {
        const subHash = 'spotState';
        const unSubHash = 'unsubscribe:' + subHash;
        this.cleanUnsubscription (client, subHash, unSubHash, true);
        if ('spot' in this.balance) {
            delete this.balance['spot'];
        }
    }

    handleSubscriptionResponse (client: Client, message: Dict): void {
        // {
        //     "channel":"subscriptionResponse",
        //     "data":{
        //        "method":"unsubscribe",
        //        "subscription":{
        //           "type":"l2Book",
        //           "coin":"BTC",
        //           "nSigFigs":5,
        //           "mantissa":null
        //        }
        //     }
        // }
        //
        //  {
        //      "channel":"subscriptionResponse",
        //      "data":{
        //         "method":"unsubscribe",
        //         "subscription":{
        //            "type":"trades",
        //            "coin":"PURR/USDC"
        //         }
        //      }
        //  }
        //
        const data = this.safeDict (message, 'data', {});
        const method = this.safeString (data, 'method');
        if (method === 'unsubscribe') {
            const subscription = this.safeDict (data, 'subscription', {});
            this.handleUnsubscription (client, subscription);
        }
    }

    handleUnsubscription (client: Client, subscription: Dict): void {
        const type = this.safeString (subscription, 'type');
        if (type === 'l2Book') {
            this.handleOrderBookUnsubscription (client, subscription);
        } else if (type === 'bbo') {
            this.handleBidAskUnsubscription (client, subscription);
        } else if (type === 'trades') {
            this.handleTradesUnsubscription (client, subscription);
        } else if (type === 'candle') {
            this.handleOHLCVUnsubscription (client, subscription);
        } else if (type === 'orderUpdates') {
            this.handleOrderUnsubscription (client, subscription);
        } else if (type === 'userFills') {
            this.handleMyTradesUnsubscription (client, subscription);
        } else if (type === 'clearinghouseState') {
            this.handlePositionsUnsubscription (client, subscription);
        } else if (type === 'spotState') {
            this.handleSpotBalanceUnsubscription (client, subscription);
        } else if ((type === 'activeAssetCtx') || (type === 'activeSpotAssetCtx')) {
            this.handleTickerUnsubscription (client, subscription);
        } else if (type === 'allMids') {
            this.handleTickersUnsubscription (client, subscription);
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // {
        //     "channel":"subscriptionResponse",
        //     "data":{
        //        "method":"unsubscribe",
        //        "subscription":{
        //           "type":"l2Book",
        //           "coin":"BTC",
        //           "nSigFigs":5,
        //           "mantissa":null
        //        }
        //     }
        // }
        //
        if (this.handleErrorMessage (client, message) === true) {
            return;
        }
        const topic = this.safeString (message, 'channel', '');
        // Match exact and decorated channel names in priority order.
        if (topic.indexOf ('pong') >= 0) {
            this.handlePong (client, message);
        } else if (topic.indexOf ('trades') >= 0) {
            this.handleTrades (client, message);
        } else if (topic.indexOf ('l2Book') >= 0) {
            this.handleOrderBook (client, message);
        } else if (topic.indexOf ('bbo') >= 0) {
            this.handleBidAsk (client, message);
        } else if (topic.indexOf ('candle') >= 0) {
            this.handleOHLCV (client, message);
        } else if (topic.indexOf ('orderUpdates') >= 0) {
            this.handleOrder (client, message);
        } else if (topic.indexOf ('userFills') >= 0) {
            this.handleMyTrades (client, message);
        } else if (topic.indexOf ('allMids') >= 0) {
            this.handleWsTickers (client, message);
        } else if ((topic.indexOf ('activeAssetCtx') >= 0) || (topic.indexOf ('activeSpotAssetCtx') >= 0)) {
            this.handleActiveAssetCtx (client, message);
        } else if (topic.indexOf ('post') >= 0) {
            this.handleWsPost (client, message);
        } else if (topic.indexOf ('subscriptionResponse') >= 0) {
            this.handleSubscriptionResponse (client, message);
        } else if ((topic.indexOf ('clearinghouseState') >= 0) || (topic.indexOf ('spotState') >= 0)) {
            this.handleBalance (client, message);
        }
    }

    override ping (client: Client): Dict {
        return {
            'method': 'ping',
        };
    }

    handlePong (client: Client, message: Dict): Dict {
        //
        //   {
        //       "channel": "pong"
        //   }
        //
        client.lastPong = this.safeInteger (message, 'pong', this.milliseconds ());
        return message;
    }

    requestId (): int {
        const requestId = this.sum (this.safeInteger (this.options, 'requestId', 0), 1);
        this.options['requestId'] = requestId;
        return requestId;
    }

    wrapAsPostAction (request: Dict): Dict {
        const requestId = this.requestId ();
        return {
            'requestId': requestId,
            'request': {
                'method': 'post',
                'id': requestId,
                'request': {
                    'type': 'action',
                    'payload': request,
                },
            },
        };
    }
}
