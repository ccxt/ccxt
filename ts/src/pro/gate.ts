
//  ---------------------------------------------------------------------------

import { sha512 } from '@noble/hashes/sha2.js';
import gateRest from '../gate.js';
import { AuthenticationError, BadRequest, ArgumentsRequired, ChecksumError, ExchangeError, NotSupported } from '../base/errors.js';
import { ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide } from '../base/ws/Cache.js';
import type { Int, Str, Strings, OrderBook, Order, Trade, Ticker, Tickers, OHLCV, Position, Balances, Dict, Liquidation, List, OrderType, OrderSide, Num, Market, OrderRequest, Bool, NullableDict, int, ADL, ADLEvent } from '../base/types.js';
import Client from '../base/ws/Client.js';
import { Precise } from '../base/Precise.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class gate extends gateRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), this.describeData ());
    }

    describeData (): Dict {
        return {
            'has': {
                'ws': true,
                'cancelAllOrdersWs': true,
                'cancelOrderWs': true,
                'createMarketBuyOrderWithCostWs': true,
                'createMarketOrderWs': true,
                'createMarketOrderWithCostWs': false,
                'createMarketSellOrderWithCostWs': false,
                'createOrderWs': true,
                'createOrdersWs': true,
                'createPostOnlyOrderWs': true,
                'createReduceOnlyOrderWs': true,
                'createStopLimitOrderWs': true,
                'createStopLossOrderWs': true,
                'createStopMarketOrderWs': false,
                'createStopOrderWs': true,
                'createTakeProfitOrderWs': true,
                'createTriggerOrderWs': true,
                'editOrderWs': true,
                'fetchOrderWs': true,
                'fetchOrdersWs': false,
                'fetchOpenOrdersWs': true,
                'fetchClosedOrdersWs': true,
                'watchOrderBook': true,
                'watchBidsAsks': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'watchMyTrades': true,
                'watchOHLCV': true,
                'watchBalance': true,
                'watchOrders': true,
                'watchLiquidations': false,
                'watchLiquidationsForSymbols': false,
                'watchMyLiquidations': true,
                'watchMyLiquidationsForSymbols': true,
                'watchPositions': true,
                'watchADLRank': true,
                'watchADLEvent': true,
                'watchADLEvents': true,
                'watchMyADLEvent': true,
                'watchMyADLEvents': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchBidsAsks': true,
                'unWatchOHLCV': true,
                'unWatchOHLCVForSymbols': false,
                'unWatchOrderBook': true,
                'unWatchOrderBookForSymbols': false,
                'unWatchTrades': true,
                'unWatchTradesForSymbols': true,
                'unWatchMyTrades': false,
                'unWatchOrders': false,
                'unWatchPositions': false,
                'unWatchMarkPrices': false,
                'unWatchMarkPrice': false,
            },
            'urls': {
                'api': {
                    'ws': 'wss://ws.gate.io/v4',
                    'stockWs': 'wss://api.gateio.ws/ws/crossex/public',
                    'spot': 'wss://api.gateio.ws/ws/v4/',
                    'swap': {
                        'usdt': 'wss://fx-ws.gateio.ws/v4/ws/usdt',
                        'btc': 'wss://fx-ws.gateio.ws/v4/ws/btc',
                    },
                    'future': {
                        'usdt': 'wss://fx-ws.gateio.ws/v4/ws/delivery/usdt',
                        'btc': 'wss://fx-ws.gateio.ws/v4/ws/delivery/btc',
                    },
                    'option': {
                        'usdt': 'wss://op-ws.gateio.live/v4/ws/usdt',
                        'btc': 'wss://op-ws.gateio.live/v4/ws/btc',
                    },
                },
                'test': {
                    'swap': {
                        'usdt': 'wss://ws-testnet.gate.com/v4/ws/futures/usdt',
                        'btc': 'wss://fx-ws-testnet.gateio.ws/v4/ws/btc',
                    },
                    'future': {
                        'usdt': 'wss://fx-ws-testnet.gateio.ws/v4/ws/delivery/usdt',
                        'btc': 'wss://fx-ws-testnet.gateio.ws/v4/ws/delivery/btc',
                    },
                    'option': {
                        'usdt': 'wss://ws-testnet.gate.com/v4/ws/options/usdt',
                        'btc': 'wss://ws-testnet.gate.com/v4/ws/options/btc',
                    },
                },
            },
            'options': {
                'ws': {
                    'options': {
                        'headers': {
                            'X-Gate-Size-Decimal': '1', // contract sizes are pushed as decimal strings instead of rounded-down integers
                        },
                    },
                },
                'tradesLimit': 1000,
                'OHLCVLimit': 1000,
                'watchTradesSubscriptions': {},
                'watchTickerSubscriptions': {},
                'watchOrderBookSubscriptions': {},
                'watchTicker': {
                    'name': 'tickers', // or book_ticker
                },
                'watchOrderBook': {
                    'snapshotDelay': 10, // how many deltas to cache before fetching a snapshot
                    'snapshotMaxRetries': 3,
                    'checksum': true,
                },
                'watchBalance': {
                    'settle': 'usdt', // or btc
                    'spot': 'spot.balances', // spot.margin_balances, spot.funding_balances or spot.cross_balances
                },
                'watchPositions': {
                    'fetchPositionsSnapshot': true, // or false
                    'awaitPositionsSnapshot': true, // whether to wait for the positions snapshot before providing updates
                },
            },
            'exceptions': {
                'ws': {
                    'exact': {
                        '1': BadRequest,
                        '2': BadRequest,
                        '4': AuthenticationError,
                        '6': AuthenticationError,
                        '11': AuthenticationError,
                    },
                    'broad': {},
                },
            },
        };
    }

    /**
     * @method
     * @name gate#createOrderWs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#order-place
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-place
     * @description Create an order on the exchange
     * @param {string} symbol Unified CCXT market symbol
     * @param {string} type 'limit' or 'market' *"market" is contract only*
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount the amount of currency to trade
     * @param {float} [price] *ignored in "market" orders* the price at which the order is to be fulfilled at in units of the quote currency
     * @param {object} [params]  extra parameters specific to the exchange API endpoint
     * @param {float} [params.stopPrice] The price at which a trigger order is triggered at
     * @param {string} [params.timeInForce] "GTC", "IOC", or "PO"
     * @param {float} [params.stopLossPrice] The price at which a stop loss order is triggered at
     * @param {float} [params.takeProfitPrice] The price at which a take profit order is triggered at
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {int} [params.iceberg] Amount to display for the iceberg order, Null or 0 for normal orders, Set to -1 to hide the order completely
     * @param {string} [params.text] User defined information
     * @param {string} [params.account] *spot and margin only* "spot", "margin" or "cross_margin"
     * @param {bool} [params.auto_borrow] *margin only* Used in margin or cross margin trading to allow automatic loan of insufficient amount if balance is not enough
     * @param {string} [params.settle] *contract only* Unified Currency Code for settle currency
     * @param {bool} [params.reduceOnly] *contract only* Indicates if this order is to reduce the size of a position
     * @param {bool} [params.close] *contract only* Set as true to close the position, with size set to 0
     * @param {bool} [params.auto_size] *contract only* Set side to close dual-mode position, close_long closes the long side, while close_short the short one, size also needs to be set to 0
     * @param {int} [params.price_type] *contract only* 0 latest deal price, 1 mark price, 2 index price
     * @param {float} [params.cost] *spot market buy only* the quote quantity that can be used as an alternative for the amount
     * @returns {object|undefined} [An order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrderWs (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_place';
        const url = this.getUrlByMarket (market);
        params['textIsRequired'] = true;
        const request = this.createOrderRequest (symbolValue, type, side, amount, price, params);
        await this.authenticate (url, messageType);
        const rawOrder = await this.requestPrivate (url, request, channel);
        const order = this.parseOrder (this.extend ({}, rawOrder), market);
        return order;
    }

    /**
     * @method
     * @name gate#createOrdersWs
     * @description create a list of trade orders
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-batch-place
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrdersWs (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request = this.createOrdersRequest (orders, params);
        let symbol: Str = undefined;
        for (let i = 0; i < orders.length; i++) {
            if (i === 0) {
                symbol = this.safeString (orders[i], 'symbol');
            }
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new NotSupported (this.id + ' createOrdersWs is not supported for swap markets');
        }
        // todo add swap support
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_batch_place';
        const url = this.getUrlByMarket (market);
        await this.authenticate (url, messageType);
        const rawOrders = await this.requestPrivate (url, request, channel);
        return this.parseOrders (rawOrders as List, market);
    }

    /**
     * @method
     * @name gate#cancelAllOrdersWs
     * @description cancel all open orders
     * @see https://www.gate.com/docs/developers/futures/ws/en/#cancel-matched-open-orders
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#order-cancel-all-with-specified-currency-pair
     * @param {string} symbol unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.channel] the channel to use, defaults to spot.order_cancel_cp or futures.order_cancel_cp
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrdersWs (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelAllOrdersWs() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const trigger = this.safeBool2 (params, 'stop', 'trigger');
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_cancel_cp';
        const [ channelOption, paramsChannel ] = this.handleOptionStringAndParams (params, 'cancelAllOrdersWs', 'channel', channel);
        const url = this.getUrlByMarket (market);
        const paramsOmitted: Dict = this.omit (paramsChannel, [ 'stop', 'trigger' ]);
        const [ type, query ] = this.handleMarketTypeAndParams ('cancelAllOrders', market, paramsOmitted);
        const [ request, requestParams ] = (type === 'spot') ? this.multiOrderSpotPrepareRequest (market, trigger, query) : this.prepareRequest (market, type, query);
        await this.authenticate (url, messageType);
        const rawOrders = await this.requestPrivate (url, this.extend (request, requestParams), channelOption);
        return this.parseOrders (rawOrders as List, market);
    }

    /**
     * @method
     * @name gate#cancelOrderWs
     * @description Cancels an open order
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#order-cancel
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-cancel
     * @param {string} id Order id
     * @param {string} symbol Unified market symbol
     * @param {object} [params] Parameters specified by the exchange api
     * @param {bool} [params.trigger] True if the order to be cancelled is a trigger order
     * @returns An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrderWs (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol === undefined) {
            market = undefined;
        } else {
            market = this.market (symbol);
        }
        const trigger = this.safeBoolN (params, [ 'is_stop_order', 'stop', 'trigger' ], false);
        const paramsOmitted: Dict = this.omit (params, [ 'is_stop_order', 'stop', 'trigger' ]);
        const [ type, query ] = this.handleMarketTypeAndParams ('cancelOrder', market, paramsOmitted);
        const [ request, requestParams ] = (type === 'spot' || type === 'margin') ? this.spotOrderPrepareRequest (market, trigger, query) : this.prepareRequest (market, type, query);
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_cancel';
        const url = this.getUrlByMarket (market);
        await this.authenticate (url, messageType);
        const orderRequest = this.extend (request, { 'order_id': id.toString () });
        const res = await this.requestPrivate (url, this.extend (orderRequest, requestParams), channel);
        return this.parseOrder (this.extend ({}, res), market);
    }

    /**
     * @method
     * @name gate#editOrderWs
     * @description edit a trade order, gate currently only supports the modification of the price or amount fields
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#order-amend
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-amend
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of the currency you want to trade in units of the base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrderWs (id: string, symbol: string, type:OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const extendedRequest = this.editOrderRequest (id, symbol, type, side, amount, price, params);
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_amend';
        const url = this.getUrlByMarket (market);
        await this.authenticate (url, messageType);
        const rawOrder = await this.requestPrivate (url, extendedRequest, channel);
        return this.parseOrder (this.extend ({}, rawOrder), market);
    }

    /**
     * @method
     * @name gate#fetchOrderWs
     * @description Retrieves information on an order
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#order-status
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-status
     * @param {string} id Order id
     * @param {string} symbol Unified market symbol, *required for spot and margin*
     * @param {object} [params] Parameters specified by the exchange api
     * @param {bool} [params.trigger] True if the order being fetched is a trigger order
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {string} [params.type] 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used
     * @param {string} [params.settle] 'btc' or 'usdt' - settle currency for perpetual swap and future - market settle currency is used if symbol !== undefined, default="usdt" for swap and "btc" for future
     * @returns An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrderWs (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol === undefined) {
            market = undefined;
        } else {
            market = this.market (symbol);
        }
        const [ request, requestParams ] = this.fetchOrderRequest (id, symbol, params);
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_status';
        const url = this.getUrlByMarket (market);
        await this.authenticate (url, messageType);
        const rawOrder = await this.requestPrivate (url, this.extend (request, requestParams), channel);
        return this.parseOrder (this.extend ({}, rawOrder), market);
    }

    /**
     * @method
     * @name gate#fetchOpenOrdersWs
     * @description fetch all unfilled currently open orders
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-list
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of  open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrdersWs (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByStatusWs ('open', symbol, since, limit, params);
    }

    /**
     * @method
     * @name gate#fetchClosedOrdersWs
     * @description fetches information on multiple closed orders made by the user
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-list
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchClosedOrdersWs (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByStatusWs ('finished', symbol, since, limit, params);
    }

    /**
     * @method
     * @name gate#fetchOrdersWs
     * @see https://www.gate.io/docs/developers/futures/ws/en/#order-list
     * @description fetches information on multiple orders made by the user by status
     * @param {string} status requested order status
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int|undefined} [since] the earliest time in ms to fetch orders for
     * @param {int|undefined} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.orderId] order id to begin at
     * @param {int} [params.limit] the maximum number of order structures to retrieve
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrdersByStatusWs (status: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            symbolResolved = market['symbol'];
            if (!market['swap']) {
                throw new NotSupported (this.id + ' fetchOrdersByStatusWs is only supported by swap markets. Use rest API for other markets');
            }
        }
        const [ request, requestParams ] = this.prepareOrdersByStatusRequest (status, symbolResolved, since, limit, params);
        const newRequest = this.omit (request, [ 'settle' ]);
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.order_list';
        const url = this.getUrlByMarket (market);
        await this.authenticate (url, messageType);
        const rawOrders = await this.requestPrivate (url, this.extend (newRequest, requestParams), channel);
        const orders = this.parseOrders (rawOrders as List, market);
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limit);
    }

    /**
     * @method
     * @name gate#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#order-book-channel
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#order-book-v2-api
     * @see https://www.gate.com/docs/developers/futures/ws/en/#order-book-api
     * @see https://www.gate.com/docs/developers/futures/ws/en/#order-book-v2-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#order-book-api
     * @see https://www.gate.com/docs/developers/options/ws/en/#order-book-channel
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
        const marketId = this.safeString (market, 'id', '');
        const url = this.getUrlByMarket (market);
        const isEuUrl = url.indexOf ('gateeu') >= 0;
        const isNonEuSpot = (market['spot'] === true) && !isEuUrl;
        let intervalDefault: Str = '100ms';
        if (isNonEuSpot) {
            intervalDefault = '50';
        }
        const [ interval, query ] = this.handleOptionStringAndParams (params, 'watchOrderBook', 'interval', intervalDefault);
        const messageType = this.getTypeByMarket (market);
        const messageHash = 'orderbook' + ':' + symbolValue;
        // max 100 atm, max 50 for options
        let limitResolved = this.parseToInt (100);
        if ((market['spot']) || (messageType === 'options')) {
            limitResolved = this.parseToInt (50);
        }
        if (limit !== undefined) {
            limitResolved = this.parseToInt (limit);
        }
        if (market['spot']) {
            // the subscription limit seeds the rest snapshot, gateeu returns an empty book above 100
            const maxSpotLimit = this.parseToInt (this.handleOption ('fetchOrderBook', 'maxSpotLimit', 1000));
            limitResolved = this.parseToInt (Math.min (limitResolved, maxSpotLimit));
        }
        let payload: List = [];
        let channel = '';
        if (isEuUrl) {
            channel = 'spot.order_book_update';
            payload = [ marketId, interval ];
        } else if (market['spot']) {
            channel = 'spot.obu';
            let finalInterval = interval;
            if (limitResolved === 400) {
                finalInterval = '400';
            }
            payload = [ 'ob.' + marketId + '.' + finalInterval ];
        } else {
            channel = messageType + '.order_book_update';
            payload = [ marketId, interval ];
            const stringLimit = limitResolved.toString ();
            payload.push (stringLimit);
        }
        const subscription: Dict = {
            'symbol': symbolValue,
            'limit': limitResolved,
        };
        const orderbook = await this.subscribePublic (url, messageHash, payload, channel, query, subscription) as WsOrderBook;
        return orderbook.limit ();
    }

    /**
     * @method
     * @name gate#unWatchOrderBook
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const url = this.getUrlByMarket (market);
        const symbolValue: string = market['symbol'];
        const marketId = this.safeString (market, 'id', '');
        const isEuUrl = url.indexOf ('gateeu') >= 0;
        const isNonEuSpot = (market['spot'] === true) && !isEuUrl;
        let intervalDefault: Str = '100ms';
        if (isNonEuSpot) {
            intervalDefault = '50';
        }
        const interval = intervalDefault;
        const [ intervalOption, paramsInterval ] = this.handleOptionStringAndParams (params, 'watchOrderBook', 'interval', interval);
        const messageType = this.getTypeByMarket (market);
        const limitParam = this.safeInteger (paramsInterval, 'limit');
        const defaultLimit = (market['spot']) ? 50 : 100;
        let limit = this.parseToInt (defaultLimit); // max 100 atm
        if (messageType === 'options') {
            limit = this.parseToInt (50); // max 50 for options
        }
        if (limitParam !== undefined) {
            limit = this.parseToInt (limitParam);
        }
        let payload: List = [];
        let channel = '';
        if (isEuUrl) {
            channel = 'spot.order_book_update';
            payload = [ marketId, intervalOption ];
        } else if (market['spot']) {
            channel = 'spot.obu';
            let finalInterval = intervalOption;
            if (limit === 400) {
                finalInterval = '400';
            }
            payload = [ 'ob.' + marketId + '.' + finalInterval ];
        } else {
            channel = messageType + '.order_book_update';
            payload = [ marketId, intervalOption ];
            const stringLimit = limit.toString ();
            payload.push (stringLimit);
        }
        const subMessageHash = 'orderbook' + ':' + symbolValue;
        const messageHash = 'unsubscribe:orderbook' + ':' + symbolValue;
        return await this.unSubscribePublicMultiple (url, 'orderbook', [ symbolValue ], [ messageHash ], [ subMessageHash ], payload, channel, paramsInterval);
    }

    handleOrderBookSubscription (client: Client, message: Dict, subscription: Dict | undefined = undefined): void {
        const symbol = this.safeString (subscription, 'symbol');
        const limit = this.safeInteger (subscription, 'limit');
        if (symbol !== undefined) {
            if (!(symbol in this.orderbooks)) {
                this.orderbooks[symbol] = this.orderBook ({}, limit);
            }
            const orderbook = this.orderbooks[symbol];
            orderbook['nonce'] = undefined;
            orderbook.cache = [];
        }
    }

    handleNewSpotOrderBook (client: Client, message: Dict): void {
        //
        //   {
        //      "channel":"spot.obu",
        //      "result":{
        //         "t":1777275365213,
        //         "full":true,
        //         "s":"ob.XRP_USDT.50",
        //         "u":9649549324,
        //         "b":[
        //            [
        //               "1.414",
        //               "1397.899"
        //            ]
        //         ],
        //         "a":[
        //            [
        //               "1.415",
        //               "17344.926"
        //            ]
        //         ]
        //      },
        //      "time_ms":1777275365214,
        //      "event":"update"
        //   }
        const result = this.safeDict (message, 'result', {});
        const full = this.safeBool (result, 'full', false);
        const marketIdWithPrefix = this.safeString (result, 's');
        if (marketIdWithPrefix === undefined) {
            return;
        }
        const marketIdParts = marketIdWithPrefix.split ('.');
        const marketId = this.safeString (marketIdParts, 1);
        const symbol = this.safeSymbol (marketId, undefined, '_', 'spot');
        const messageHash = 'orderbook:' + symbol;
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({}, 1000);
        }
        const orderbook = this.orderbooks[symbol];
        if (full) {
            const snapshot: Dict = this.parseOrderBook (result, symbol, undefined, 'b', 'a');
            snapshot['nonce'] = this.safeInteger (result, 'u');
            snapshot['timestamp'] = this.safeInteger (result, 't');
            orderbook.reset (snapshot);
        } else {
            const nonce = this.safeInteger (orderbook, 'nonce');
            const deltaStart = this.safeInteger (result, 'u');
            if ((nonce === undefined) || ((deltaStart !== undefined) && (nonce >= deltaStart))) {
                return;
            }
            this.handleBookDelta (orderbook, result);
        }
        client.resolve (orderbook, messageHash);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // spot
        //
        //     {
        //         "time": 1650189272,
        //         "channel": "spot.order_book_update",
        //         "event": "update",
        //         "result": {
        //             "t": 1650189272515,
        //             "e": "depthUpdate",
        //             "E": 1650189272,
        //             "s": "GMT_USDT",
        //             "U": 140595902,
        //             "u": 140595902,
        //             "b": [
        //                 [ '2.51518', "228.119" ],
        //                 [ '2.50587', "1510.11" ],
        //                 [ '2.49944', "67.6" ],
        //             ],
        //             "a": [
        //                 [ '2.5182', "4.199" ],
        //                 [ "2.51926", "1874" ],
        //                 [ '2.53528', "96.529" ],
        //             ]
        //         }
        //     }
        //
        // swap
        //
        //     {
        //         "id": null,
        //         "time": 1650188898,
        //         "channel": "futures.order_book_update",
        //         "event": "update",
        //         "error": null,
        //         "result": {
        //             "t": 1650188898938,
        //             "s": "GMT_USDT",
        //             "U": 1577718307,
        //             "u": 1577719254,
        //             "b": [
        //                 { p: "2.5178", s: 0 },
        //                 { p: "2.5179", s: 0 },
        //                 { p: "2.518", s: 0 },
        //             ],
        //             "a": [
        //                 { p: "2.52", s: 0 },
        //                 { p: "2.5201", s: 0 },
        //                 { p: "2.5203", s: 0 },
        //             ]
        //         }
        //     }
        //
        const channel = this.safeString (message, 'channel') as string;
        if (channel === 'spot.obu') {
            this.handleNewSpotOrderBook (client, message);
            return;
        }
        const channelParts = channel.split ('.');
        const rawMarketType = this.safeString (channelParts, 0);
        const isSpot = rawMarketType === 'spot';
        let marketType: Str = 'contract';
        if (isSpot) {
            marketType = 'spot';
        }
        const delta = this.safeDict (message, 'result');
        const deltaStart = this.safeInteger (delta, 'U');
        const deltaEnd = this.safeInteger (delta, 'u');
        const marketId = this.safeString (delta, 's');
        const symbol = this.safeSymbol (marketId, undefined, '_', marketType);
        const messageHash = 'orderbook:' + symbol;
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ({});
        }
        const storedOrderBook = this.orderbooks[symbol];
        const nonce = this.safeInteger (storedOrderBook, 'nonce');
        if (nonce === undefined) {
            const cache: List = storedOrderBook.cache;
            const storedCacheLength = cache.length;
            const cacheLength = this.parseToInt (storedCacheLength);
            const snapshotDelay = this.parseToInt (this.handleOption ('watchOrderBook', 'snapshotDelay', 10));
            let waitAmount = 0;
            if (isSpot) {
                waitAmount = snapshotDelay;
            }
            if (cacheLength === waitAmount) {
                // max limit is 100
                const subscription = this.safeDict (client.subscriptions, messageHash);
                const limit = this.safeInteger (subscription, 'limit');
                this.spawn (this.loadOrderBook, client, messageHash, symbol, limit, {}); // needed for c#, number of args needs to match
            }
            storedOrderBook.cache.push (delta);
            return;
        } else if ((deltaEnd !== undefined) && (nonce >= deltaEnd)) {
            return;
        } else if ((deltaStart !== undefined) && (nonce !== undefined) && (nonce >= deltaStart - 1)) {
            this.handleBookDelta (storedOrderBook, delta);
        } else {
            delete client.subscriptions[messageHash];
            storedOrderBook['nonce'] = undefined;
            storedOrderBook.cache = [];
            const checksum: Bool = this.handleOption ('watchOrderBook', 'checksum', true);
            if (checksum === true) {
                const error = new ChecksumError (this.id + ' ' + this.orderbookChecksumMessage (symbol));
                client.reject (error, messageHash);
            }
        }
        client.resolve (storedOrderBook, messageHash);
    }

    override getCacheIndex (orderBook: NullableDict, cache: List): number {
        const nonce = this.safeInteger (orderBook, 'nonce');
        const firstDelta = this.safeDict (cache, 0);
        const firstDeltaStart = this.safeInteger (firstDelta, 'U');
        if ((nonce !== undefined) && (firstDeltaStart !== undefined) && (nonce < firstDeltaStart)) {
            return -1;
        }
        for (let i = 0; i < cache.length; i++) {
            const delta = this.safeDict (cache, i);
            const deltaStart = this.safeInteger (delta, 'U');
            const deltaEnd = this.safeInteger (delta, 'u');
            if ((nonce !== undefined) && (deltaStart !== undefined) && (deltaEnd !== undefined) && (nonce >= deltaStart - 1) && (nonce < deltaEnd)) {
                return i;
            }
        }
        return cache.length;
    }

    handleBidAsks (bookSide: OrderBookSide, bidAsks: List): void {
        for (let i = 0; i < bidAsks.length; i++) {
            const bidAsk = bidAsks[i];
            if (Array.isArray (bidAsk)) {
                bookSide.storeArray (this.parseOrderBookBidAsk (bidAsk));
            } else {
                const price = this.safeNumber (bidAsk, 'p');
                const amount = this.safeNumber (bidAsk, 's');
                bookSide.store (price, amount);
            }
        }
    }

    override handleBookDelta (orderbook: WsOrderBook, delta: Dict | List | undefined): void {
        const timestamp = this.safeInteger (delta, 't');
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
        orderbook['nonce'] = this.safeInteger (delta, 'u');
        const bids = this.safeList (delta, 'b', []);
        const asks = this.safeList (delta, 'a', []);
        const sides: Dict = orderbook;
        const storedBids = sides['bids'];
        const storedAsks = sides['asks'];
        this.handleBidAsks (storedBids, bids);
        this.handleBidAsks (storedAsks, asks);
    }

    /**
     * @method
     * @name gate#watchTicker
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#tickers-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#tickers-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#tickers-api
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
        params['callerMethodName'] = 'watchTicker';
        const result = await this.watchTickers ([ symbolValue ], params);
        return this.safeDict (result, symbolValue) as Ticker;
    }

    /**
     * @method
     * @name gate#watchTickers
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#tickers-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#tickers-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#tickers-api
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        return this.subscribeWatchTickersAndBidsAsks (symbols, 'watchTickers', this.extend ({ 'method': 'tickers' }, params));
    }

    /**
     * @method
     * @name gate#unWatchTicker
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#tickers-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#tickers-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#tickers-api
     * @description unWatches a price ticker
     * @param {string} symbol unified symbol of the market to unwatch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<unknown> {
        return await this.unWatchTickers ([ symbol ], params);
    }

    /**
     * @method
     * @name gate#unWatchTickers
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#tickers-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#tickers-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#tickers-api
     * @description unWatches the price tickers of a list of markets
     * @param {string[]} symbols unified symbols of the markets to unwatch the tickers for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        return await this.unSubscribeTickersAndBidsAsks (symbols, 'watchTickers', 'ticker', 'ticker', this.extend ({ 'method': 'tickers' }, params));
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //    {
        //        "time": 1649326221,
        //        "channel": "spot.tickers",
        //        "event": "update",
        //        "result": {
        //          "currency_pair": "BTC_USDT",
        //          "last": "43444.82",
        //          "lowest_ask": "43444.82",
        //          "highest_bid": "43444.81",
        //          "change_percentage": "-4.0036",
        //          "base_volume": "5182.5412425462",
        //          "quote_volume": "227267634.93123952",
        //          "high_24h": "47698",
        //          "low_24h": "42721.03"
        //        }
        //    }
        //
        this.handleTickerAndBidAsk ('ticker', client, message);
    }

    /**
     * @method
     * @name gate#watchBidsAsks
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#best-bid-or-ask-price
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#order-book-channel
     * @see https://www.gate.com/docs/developers/options/ws/en/#best-bid-or-ask-price
     * @description watches best bid & ask for symbols
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        return await this.subscribeWatchTickersAndBidsAsks (symbols, 'watchBidsAsks', this.extend ({ 'method': 'book_ticker' }, params));
    }

    /**
     * @method
     * @name gate#unWatchBidsAsks
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.io/docs/developers/apiv4/ws/en/#best-bid-or-ask-price
     * @see https://www.gate.com/docs/developers/options/ws/en/#best-bid-or-ask-price
     * @description unWatches best bid & ask for symbols
     * @param {string[]} symbols unified symbols of the markets to unwatch the best bid & ask for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unwatch request
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        return await this.unSubscribeTickersAndBidsAsks (symbols, 'watchBidsAsks', 'bidask', 'bidsasks', this.extend ({ 'method': 'book_ticker' }, params));
    }

    handleBidAsk (client: Client, message: Dict): void {
        //
        //    {
        //        "time": 1671363004,
        //        "time_ms": 1671363004235,
        //        "channel": "spot.book_ticker",
        //        "event": "update",
        //        "result": {
        //          "t": 1671363004228,
        //          "u": 9793320464,
        //          "s": "BTC_USDT",
        //          "b": "16716.8",
        //          "B": "0.0134",
        //          "a": "16716.9",
        //          "A": "0.0353"
        //        }
        //    }
        //
        this.handleTickerAndBidAsk ('bidask', client, message);
    }

    async subscribeWatchTickersAndBidsAsks (symbols: Strings = undefined, callerMethodName: Str = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ callerMethodNameOption, paramsCallerMethodName ] = this.handleParamString (params, 'callerMethodName', callerMethodName);
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, false);
        const market = this.market (symbolsNormalized[0]);
        const stock = this.isGateStock (market);
        const marketIds = this.wsMarketIds (symbolsNormalized, stock);
        const [ channelName, paramsMethod ] = this.handleOptionStringAndParams (paramsCallerMethodName, callerMethodNameOption, 'method', '');
        const url = this.getUrlByMarket (market);
        const stockChannel = (channelName === 'book_ticker') ? 'order_book_1' : 'ticker';
        const channel = (stock) ? stockChannel : (this.getTypeByMarket (market) + '.' + channelName);
        if (callerMethodNameOption === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a callerMethodName argument');
        }
        const isWatchTickers = callerMethodNameOption.indexOf ('watchTicker') >= 0;
        let prefix: Str = 'bidask';
        if (isWatchTickers) {
            prefix = 'ticker';
        }
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push (prefix + ':' + symbol);
        }
        const tickerOrBidAsk = await this.subscribePublicMultiple (url, messageHashes, marketIds, channel, paramsMethod);
        if (this.newUpdates) {
            const items: Dict = {};
            const tickerOrBidAskSymbol = this.safeString (tickerOrBidAsk, 'symbol');
            if (tickerOrBidAskSymbol !== undefined) {
                items[tickerOrBidAskSymbol] = tickerOrBidAsk;
            }
            return items;
        }
        if (isWatchTickers) {
            return this.filterByArray (this.tickers, 'symbol', symbolsNormalized, true);
        }
        return this.filterByArray (this.bidsasks, 'symbol', symbolsNormalized, true);
    }

    /**
     * @ignore
     * @method
     * @name gate#unSubscribeTickersAndBidsAsks
     * @description unsubscribes from the tickers or book_ticker channel of a list of markets, the cache of each symbol is cleared when gate acknowledges it
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {string} callerMethodName the watch method whose options hold the channel name
     * @param {string} prefix the message hash prefix of the subscription, 'ticker' or 'bidask'
     * @param {string} topic the cache to clear, 'ticker' or 'bidsasks'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] the channel name, 'tickers' or 'book_ticker'
     * @returns {any} status of the unwatch request
     */
    async unSubscribeTickersAndBidsAsks (symbols: Strings, callerMethodName: string, prefix: string, topic: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, false);
        const market = this.market (symbolsNormalized[0]);
        const stock = this.isGateStock (market);
        const marketIds = this.wsMarketIds (symbolsNormalized, stock);
        const [ channelName, paramsMethod ] = this.handleOptionStringAndParams (params, callerMethodName, 'method', '');
        const url = this.getUrlByMarket (market);
        const stockChannel = (channelName === 'book_ticker') ? 'order_book_1' : 'ticker';
        const channel = (stock) ? stockChannel : (this.getTypeByMarket (market) + '.' + channelName);
        const subMessageHashes: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            subMessageHashes.push (prefix + ':' + symbol);
            messageHashes.push ('unsubscribe:' + prefix + ':' + symbol);
        }
        return await this.unSubscribePublicMultiple (url, topic, symbolsNormalized, messageHashes, subMessageHashes, marketIds, channel, paramsMethod);
    }

    handleTickerAndBidAsk (objectName: string, client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel') as string;
        const parts = channel.split ('.');
        const rawMarketType = this.safeString (parts, 0);
        let marketType: Str = 'spot';
        if (rawMarketType === 'futures') {
            marketType = 'contract';
        }
        const resultList = this.safeList (message, 'result');
        let results: Dict[] = [];
        if (resultList !== undefined) {
            results = resultList;
        } else {
            const rawTicker = this.safeDict (message, 'result', {});
            results = [ rawTicker ];
        }
        const isTicker = (objectName === 'ticker'); // whether ticker or bid-ask
        for (let i = 0; i < results.length; i++) {
            const marketId = this.safeString (results[i], 's');
            const market = this.safeMarket (marketId, undefined, '_', marketType);
            const parsedItem = this.parseTicker (this.safeDict (results, i, {}), market);
            const symbol = parsedItem['symbol'];
            if (symbol !== undefined) {
                if (isTicker) {
                    this.tickers[symbol] = parsedItem;
                } else {
                    this.bidsasks[symbol] = parsedItem;
                }
                const messageHash = objectName + ':' + symbol;
                client.resolve (parsedItem, messageHash);
            }
        }
    }

    /**
     * @method
     * @name gate#watchTrades
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#public-trades-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#trades-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#trades-api
     * @see https://www.gate.com/docs/developers/options/ws/en/#public-contract-trades-channel
     * @description get the list of most recent trades for a particular symbol
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        return await this.watchTradesForSymbols ([ symbol ], since, limit, params);
    }

    /**
     * @method
     * @name gate#watchTradesForSymbols
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#public-trades-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#trades-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#trades-api
     * @see https://www.gate.com/docs/developers/options/ws/en/#public-contract-trades-channel
     * @description get the list of most recent trades for a particular symbol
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
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const marketIds = this.wsMarketIds (symbolsNormalized, false);
        const market = this.market (symbolsNormalized[0]);
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.trades';
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            messageHashes.push ('trades:' + symbol);
        }
        const url = this.getUrlByMarket (market);
        const trades = await this.subscribePublicMultiple (url, messageHashes, marketIds, channel, params) as ArrayCache;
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
     * @name gate#unWatchTradesForSymbols
     * @description get the list of most recent trades for a particular symbol
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async unWatchTradesForSymbols (symbols: string[], params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const marketIds = this.wsMarketIds (symbolsNormalized, false);
        const market = this.market (symbolsNormalized[0]);
        const messageType = this.getTypeByMarket (market);
        const channel = messageType + '.trades';
        const subMessageHashes: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            subMessageHashes.push ('trades:' + symbol);
            messageHashes.push ('unsubscribe:trades:' + symbol);
        }
        const url = this.getUrlByMarket (market);
        return await this.unSubscribePublicMultiple (url, 'trades', symbolsNormalized, messageHashes, subMessageHashes, marketIds, channel, params);
    }

    /**
     * @method
     * @name gate#unWatchTrades
     * @description get the list of most recent trades for a particular symbol
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        return await this.unWatchTradesForSymbols ([ symbol ], params);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        // {
        //     "time": 1648725035,
        //     "channel": "spot.trades",
        //     "event": "update",
        //     "result": [{
        //       "id": 3130257995,
        //       "create_time": 1648725035,
        //       "create_time_ms": "1648725035923.0",
        //       "side": "sell",
        //       "currency_pair": "LTC_USDT",
        //       "amount": "0.0116",
        //       "price": "130.11"
        //     }]
        // }
        //
        const rows = this.safeList (message, 'result');
        let result: Dict[] = [];
        if (rows !== undefined) {
            result = rows;
        } else {
            const row = this.safeDict (message, 'result');
            if (row === undefined) {
                return;
            }
            result = [ row ];
        }
        const parsedTrades = this.parseTrades (result);
        for (let i = 0; i < parsedTrades.length; i++) {
            const trade = parsedTrades[i];
            const symbol = this.safeString (trade, 'symbol', '');
            const hash = 'trades:' + symbol;
            if (!(symbol in this.trades)) {
                const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
                const trades = new ArrayCache (limit);
                if (symbol === '') {
                    trades.append (trade);
                    client.resolve (trades, hash);
                    continue;
                }
                this.trades[symbol] = trades;
            }
            const cachedTrades = this.trades[symbol];
            cachedTrades.append (trade);
            client.resolve (cachedTrades, hash);
        }
    }

    /**
     * @method
     * @name gate#watchOHLCV
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#candlesticks-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#candlesticks-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#candlesticks-api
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
        // todo add options support
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const marketId: string = this.safeString (market, 'id', '');
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const stock = this.isGateStock (market);
        if (stock && !this.inArray (interval, [ '1m', '5m', '15m', '30m', '1h', '4h', '1d' ])) {
            throw new NotSupported (this.id + ' unsupported stock timeframe ' + timeframe);
        }
        const channel = (stock) ? ('kline_' + interval) : (this.getTypeByMarket (market) + '.candlesticks');
        const payload = (stock) ? [ this.stockWsId (market) ] : [ interval, marketId ];
        const messageHash = 'candles:' + interval + ':' + market['symbol'];
        const url = this.getUrlByMarket (market);
        const ohlcv = await this.subscribePublic (url, messageHash, payload, channel, params) as ArrayCacheByTimestamp;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    /**
     * @method
     * @name gate#unWatchOHLCV
     * @see https://www.gate.com/docs/developers/crossex/ws/en/ // stocks and ETFs
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#candlesticks-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#candlesticks-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#candlesticks-api
     * @description unWatches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} status of the unsubscription request
     */
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const marketId: string = this.safeString (market, 'id', '');
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const stock = this.isGateStock (market);
        if (stock && !this.inArray (interval, [ '1m', '5m', '15m', '30m', '1h', '4h', '1d' ])) {
            throw new NotSupported (this.id + ' unsupported stock timeframe ' + timeframe);
        }
        const channel = (stock) ? ('kline_' + interval) : (this.getTypeByMarket (market) + '.candlesticks');
        const payload = (stock) ? [ this.stockWsId (market) ] : [ interval, marketId ];
        const subMessageHash = 'candles:' + interval + ':' + symbolValue;
        const messageHash = 'unsubscribe:candles:' + interval + ':' + symbolValue;
        const url = this.getUrlByMarket (market);
        const requestId = this.requestId ();
        const request: Dict = {
            'id': requestId,
            'time': this.seconds (),
            'channel': channel,
            'event': 'unsubscribe',
            'payload': payload,
        };
        // mirrors the subscription shape base cleanCache() expects for ohlcv
        // (same pattern as binance unWatchOHLCVForSymbols), so the ohlcvs
        // cache entry is dropped when the unsubscribe is acknowledged;
        // handleOHLCV keys the cache by findTimeframe (interval), so the
        // exchange interval id is mapped back to the cache key here -
        // this matters for aliased timeframes such as gate's '1w': '7d';
        // an unsupported timeframe falls back to the caller's key, matching
        // the previous no-op cleanup instead of an undefined cache key
        const cacheTimeframe = this.findTimeframe (interval);
        const resolvedTimeframe = (cacheTimeframe !== undefined) ? cacheTimeframe : timeframe;
        const subscription: Dict = {
            'id': requestId.toString (),
            'topic': 'ohlcv',
            'unsubscribe': true,
            'symbols': [ symbolValue ],
            'symbolsAndTimeframes': [ [ symbolValue, resolvedTimeframe ] ],
            'messageHashes': [ messageHash ],
            'subMessageHashes': [ subMessageHash ],
        };
        const message = this.extend (request, params);
        return await this.watchMultiple (url, [ messageHash ], message, [ messageHash ], subscription);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        // {
        //     "time": 1606292600,
        //     "channel": "spot.candlesticks",
        //     "event": "update",
        //     "result": {
        //       "t": "1606292580", // timestamp
        //       "v": "2362.32035", // volume in the quote currency
        //       "c": "19128.1", // close
        //       "h": "19128.1", // high
        //       "l": "19128.1", // low
        //       "o": "19128.1", // open
        //       "n": "1m_BTC_USDT", // sub
        //       "a": "0.12349", // volume in the base currency
        //       "w": false // window closed
        //     }
        //   }
        //
        const channel = this.safeString (message, 'channel') as string;
        const channelParts = channel.split ('.');
        const rawMarketType = this.safeString (channelParts, 0);
        let marketType: Str = 'contract';
        if (rawMarketType === 'spot') {
            marketType = 'spot';
        }
        const rows = this.safeList (message, 'result');
        let result: Dict[] = [];
        if (rows !== undefined) {
            result = rows;
        } else {
            const row = this.safeDict (message, 'result');
            if (row === undefined) {
                return;
            }
            result = [ row ];
        }
        const marketIds: Dict = {};
        for (let i = 0; i < result.length; i++) {
            const ohlcv = result[i];
            const subscription = this.safeString (ohlcv, 'n', '');
            const parts = subscription.split ('_');
            const timeframeId = this.safeString (parts, 0);
            const timeframe = this.findTimeframe (timeframeId);
            let prefix: string = '';
            if (timeframe !== undefined) {
                prefix = timeframe + '_';
            }
            const marketId = subscription.replace (prefix, '');
            const symbol = this.safeSymbol (marketId, undefined, '_', marketType);
            let parsed = this.parseOHLCV (ohlcv);
            if (marketType === 'spot') {
                // spot's "v" is the volume in the quote currency, "a" in the base currency, which fetchOHLCV returns
                parsed = [
                    this.safeTimestamp (ohlcv, 't'),
                    this.safeNumber (ohlcv, 'o'),
                    this.safeNumber (ohlcv, 'h'),
                    this.safeNumber (ohlcv, 'l'),
                    this.safeNumber (ohlcv, 'c'),
                    this.safeNumber (ohlcv, 'a'),
                ];
            }
            marketIds[symbol] = timeframe;
            if (timeframe === undefined) {
                continue;
            }
            const symbolOhlcvs: Dict = this.safeDict (this.ohlcvs, symbol, {});
            if (!(timeframe in symbolOhlcvs)) {
                const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
                this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
                this.ohlcvs[symbol][timeframe] = new ArrayCacheByTimestamp (limit);
            }
            const stored = this.ohlcvs[symbol][timeframe];
            stored.append (parsed);
        }
        const keys = Object.keys (marketIds);
        for (let i = 0; i < keys.length; i++) {
            const symbol = keys[i];
            const timeframe = this.safeString (marketIds, symbol);
            const interval = this.findTimeframe (timeframe);
            if (interval !== undefined) {
                const hash = 'candles' + ':' + interval + ':' + symbol;
                const byTimeframe: Dict = this.safeDict (this.ohlcvs, symbol, {});
                if (interval in byTimeframe) {
                    const symbolOhlcv = this.ohlcvs[symbol][interval];
                    client.resolve (symbolOhlcv, hash);
                } else {
                    client.resolve (undefined, hash);
                }
            }
        }
    }

    /**
     * @method
     * @name gate#watchMyTrades
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#user-trades-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#user-trades-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#user-trades-api
     * @see https://www.gate.com/docs/developers/options/ws/en/#user-trades-channel
     * @description watches information on multiple trades made by the user
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let marketId: string = '!' + 'all';
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            marketId = this.safeString (market, 'id', '');
        }
        if (this.isGateStock (market) || this.safeBool (params, 'stock', false)) {
            throw new NotSupported (this.id + ' watchMyTrades does not support native stocks');
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchMyTrades', market, params);
        const [ subType, paramsSubType ] = this.handleSubTypeAndParams ('watchMyTrades', market, paramsMarketType);
        const messageType: string = this.getSupportedMapping (type, {
            'spot': 'spot',
            'margin': 'spot',
            'future': 'futures',
            'swap': 'futures',
            'option': 'options',
        });
        const channel = messageType + '.usertrades';
        let messageHash = 'myTrades';
        if (symbol !== undefined) {
            messageHash += ':' + symbol;
        }
        const isInverse = (subType === 'inverse');
        const url = this.getUrlByMarketType (type, isInverse);
        const payload = [ marketId ];
        // uid required for non spot markets
        const requiresUid = (type !== 'spot');
        const trades = await this.subscribePrivate (url, messageHash, payload, channel, paramsSubType, requiresUid) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbol, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbol, since, limitResolved, true);
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        // {
        //     "time": 1543205083,
        //     "channel": "futures.usertrades",
        //     "event": "update",
        //     "error": null,
        //     "result": [
        //       {
        //         "id": "3335259",
        //         "create_time": 1628736848,
        //         "create_time_ms": 1628736848321,
        //         "contract": "BTC_USD",
        //         "order_id": "4872460",
        //         "size": 1,
        //         "price": "40000.4",
        //         "role": "maker"
        //       }
        //     ]
        // }
        //
        const result = this.safeList (message, 'result', []);
        const tradesLength = result.length;
        if (tradesLength === 0) {
            return;
        }
        let cachedTrades = this.myTrades;
        if (cachedTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            cachedTrades = new ArrayCacheBySymbolById (limit);
            this.myTrades = cachedTrades;
        }
        const parsed = this.parseTrades (result);
        const marketIds: Dict = {};
        for (let i = 0; i < parsed.length; i++) {
            const trade = parsed[i];
            cachedTrades.append (trade);
            const symbol = this.safeString (trade, 'symbol');
            if (symbol !== undefined) {
                marketIds[symbol] = true;
            }
        }
        const keys = Object.keys (marketIds);
        for (let i = 0; i < keys.length; i++) {
            const market = keys[i];
            const hash = 'myTrades:' + market;
            client.resolve (cachedTrades, hash);
        }
        client.resolve (cachedTrades, 'myTrades');
    }

    /**
     * @method
     * @name gate#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#spot-balance-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#balances-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#balances-api
     * @see https://www.gate.com/docs/developers/options/ws/en/#balances-channel
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (this.safeBool (params, 'stock', false)) {
            throw new NotSupported (this.id + ' watchBalance does not support native stocks');
        }
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('watchBalance', undefined, params);
        const [ subType, paramsSubType ] = this.handleSubTypeAndParams ('watchBalance', undefined, paramsMarketType);
        const isInverse = (subType === 'inverse');
        const url = this.getUrlByMarketType (type, isInverse);
        const requiresUid = (type !== 'spot');
        const channelType: string = this.getSupportedMapping (type, {
            'spot': 'spot',
            'margin': 'spot',
            'future': 'futures',
            'swap': 'futures',
            'option': 'options',
        });
        // todo: add correct margin support
        const channel = channelType + '.balances';
        const messageHash = type + '.balance';
        return await this.subscribePrivate (url, messageHash, undefined, channel, paramsSubType, requiresUid) as Balances;
    }

    handleBalance (client: Client, message: Dict): void {
        //
        // spot order fill
        //     {
        //         "time": 1653664351,
        //         "time_ms": 1605248616763,
        //         "channel": "spot.balances",
        //         "event": "update",
        //         "result": [
        //             {
        //                 "timestamp": "1667556323",
        //                 "timestamp_ms": "1667556323730",
        //                 "user": "1000001",
        //                 "currency": "USDT",
        //                 "change": "0",
        //                 "total": "222244.3827652",
        //                 "available": "222244.3827",
        //                 "freeze": "5",
        //                 "freeze_change": "5.000000",
        //                 "change_type": "order-create"
        //             }
        //         ]
        //     }
        //
        // account transfer
        //
        //    {
        //        "id": null,
        //        "time": 1653665088,
        //        "channel": "futures.balances",
        //        "event": "update",
        //        "error": null,
        //        "result": [
        //          {
        //            "balance": 25.035008537,
        //            "change": 25,
        //            "text": "-",
        //            "time": 1653665088,
        //            "time_ms": 1653665088286,
        //            "type": "dnw",
        //            "user": "10406147"
        //          }
        //        ]
        //   }
        //
        // swap order fill
        //   {
        //       "id": null,
        //       "time": 1653665311,
        //       "channel": "futures.balances",
        //       "event": "update",
        //       "error": null,
        //       "result": [
        //         {
        //           "balance": 20.031873037,
        //           "change": -0.0031355,
        //           "text": "LTC_USDT:165551103273",
        //           "time": 1653665311,
        //           "time_ms": 1653665311437,
        //           "type": "fee",
        //           "user": "10406147"
        //         }
        //       ]
        //   }
        //
        const result: Dict[] = this.safeList (message, 'result', []);
        this.balance['info'] = result;
        const rows = this.safeList (message, 'result', []);
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const rawBalance = this.safeDict (rows, i);
            const account: Dict = this.account ();
            const currencyId = this.safeString (rawBalance, 'currency', 'USDT'); // when not present it is USDT
            const code = this.safeCurrencyCode (currencyId);
            const timestamp = this.safeInteger2 (rawBalance, 'time_ms', 'timestamp_ms');
            this.balance['timestamp'] = timestamp;
            this.balance['datetime'] = this.iso8601 (timestamp);
            account['used'] = this.safeString (rawBalance, 'freeze');
            account['free'] = this.safeString (rawBalance, 'available');
            account['total'] = this.safeString2 (rawBalance, 'total', 'balance');
            if (code !== undefined) {
                this.balance[code] = account;
            }
        }
        const channel = this.safeString (message, 'channel') as string;
        const parts = channel.split ('.');
        const rawType = this.safeString (parts, 0);
        const channelType: string = this.getSupportedMapping (rawType, {
            'spot': 'spot',
            'futures': 'swap',
            'options': 'option',
        });
        const messageHash = channelType + '.balance';
        this.balance = this.safeBalance (this.balance);
        client.resolve (this.balance, messageHash);
    }

    /**
     * @method
     * @name gate#watchPositions
     * @see https://www.gate.io/docs/developers/futures/ws/en/#positions-subscription
     * @see https://www.gate.io/docs/developers/delivery/ws/en/#positions-subscription
     * @see https://www.gate.io/docs/developers/options/ws/en/#positions-channel
     * @description watch all open positions
     * @param {string[]} [symbols] list of unified market symbols to watch positions for
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of positions to retrieve
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const payload = [ '!' + 'all' ];
        if (!this.isEmpty (symbolsNormalized)) {
            market = this.getMarketFromSymbols (symbolsNormalized);
        }
        if (this.isGateStock (market) || this.safeBool (params, 'stock', false)) {
            throw new NotSupported (this.id + ' watchPositions does not support native stocks');
        }
        const [ marketType, marketQuery ] = this.handleMarketTypeAndParams ('watchPositions', market, params);
        let query: NullableDict = marketQuery;
        let type: Str = marketType;
        let messageHash: string = 'swap:positions';
        if ((marketType !== undefined) && (marketType !== 'spot')) {
            messageHash = marketType + ':positions';
        }
        if (marketType === 'spot') {
            type = 'swap';
        }
        const typeId: string = this.getSupportedMapping (type, {
            'future': 'futures',
            'swap': 'futures',
            'option': 'options',
        });
        if (!this.isEmpty (symbolsNormalized)) {
            if (symbolsNormalized === undefined) {
                throw new ArgumentsRequired (this.id + ' watchPositions() symbols is required');
            }
            messageHash += '::' + symbolsNormalized.join (',');
        }
        const channel = typeId + '.positions';
        let subType: Str = undefined;
        [ subType, query ] = this.handleSubTypeAndParams ('watchPositions', market, query);
        const isInverse = (subType === 'inverse');
        const url = this.getUrlByMarketType (type, isInverse);
        const client = this.client (url);
        this.setPositionsCache (client, type, symbolsNormalized);
        const fetchPositionsSnapshot: Bool = this.handleOption ('watchPositions', 'fetchPositionsSnapshot', true);
        const awaitPositionsSnapshot: Bool = this.handleOption ('watchPositions', 'awaitPositionsSnapshot', true);
        if ((fetchPositionsSnapshot === true) && (awaitPositionsSnapshot === true) && !(type in this.positionsByType)) {
            const snapshot = await client.future (type + ':fetchPositionsSnapshot');
            return this.filterBySymbolsSinceLimit (snapshot, symbolsNormalized, since, limit, true);
        }
        const newPositions = await this.subscribePrivate (url, messageHash, payload, channel, query, true);
        // One socket read can carry several pushes, but only the first resolves the future.
        const cache = (type in this.positionsByType) ? this.positionsByType[type] : undefined;
        if (this.newUpdates) {
            if ((cache === undefined) || this.isEmpty (newPositions)) {
                // An empty push leaves the previous update count in the cache.
                return newPositions as Position[];
            }
            // The update count spans every symbol, so take the new rows before the symbol filter.
            const newRowsCount = cache.getLimit (undefined, undefined);
            const newRows = this.filterBySinceLimit (cache, undefined, newRowsCount, 'timestamp', true);
            if (this.isEmpty (symbolsNormalized)) {
                return this.filterBySinceLimit (newRows, since, limit, 'timestamp', true);
            }
            const symbolRows = this.filterByArray (newRows, 'symbol', symbolsNormalized, false);
            return this.filterBySinceLimit (symbolRows, since, limit, 'timestamp', true);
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
        const positions: Position[] = await this.fetchPositions (undefined, { 'type': type });
        const cache = new ArrayCacheBySymbolBySide ();
        this.positionsByType[type] = cache;
        for (let i = 0; i < positions.length; i++) {
            const position = positions[i];
            const contracts = this.safeNumber (position, 'contracts', 0);
            if ((contracts !== undefined) && (contracts > 0)) {
                cache.append (position);
            }
        }
        if (this.newUpdates) {
            // Count only subsequent pushes, even when the caller did not await the snapshot.
            cache.getLimit (undefined, undefined);
        }
        // don't remove the future from the .futures cache
        if (messageHash in client.futures) {
            const future = client.futures[messageHash];
            future.resolve (cache);
            client.resolve (cache, type + ':position');
        }
    }

    handlePositions (client: Client, message: Dict): void {
        //
        //    {
        //        time: 1693158497,
        //        time_ms: 1693158497204,
        //        channel: 'futures.positions',
        //        event: 'update',
        //        result: [{
        //            contract: 'XRP_USDT',
        //            cross_leverage_limit: 0,
        //            entry_price: 0.5253,
        //            history_pnl: 0,
        //            history_point: 0,
        //            last_close_pnl: 0,
        //            leverage: 0,
        //            leverage_max: 50,
        //            liq_price: 0.0361,
        //            maintenance_rate: 0.01,
        //            margin: 4.89609962852,
        //            mode: 'single',
        //            realised_pnl: -0.0026265,
        //            realised_point: 0,
        //            risk_limit: 500000,
        //            size: 1,
        //            time: 1693158497,
        //            time_ms: 1693158497195,
        //            update_id: 1,
        //            user: '10444586'
        //        }]
        //    }
        //
        const type = this.getMarketTypeByUrl (client.url);
        const data: Dict[] = this.safeList (message, 'result', []);
        const cache = this.positionsByType[type];
        const newPositions: Position[] = [];
        for (let i = 0; i < data.length; i++) {
            const rawPosition = data[i];
            const position: Dict = this.parsePosition (rawPosition);
            const symbol = this.safeString (position, 'symbol');
            const side = this.safeString (position, 'side');
            // Control when position is closed no side is returned
            if (side === undefined) {
                if (symbol === undefined) {
                    continue;
                }
                const prevLongPosition = this.safeDict (cache, symbol + 'long');
                if (prevLongPosition !== undefined) {
                    position['side'] = prevLongPosition['side'];
                    newPositions.push (position as Position);
                    cache.append (position);
                }
                const prevShortPosition = this.safeDict (cache, symbol + 'short');
                if (prevShortPosition !== undefined) {
                    position['side'] = prevShortPosition['side'];
                    newPositions.push (position as Position);
                    cache.append (position);
                }
                // if no prev position is found, default to long
                if (prevLongPosition === undefined && prevShortPosition === undefined) {
                    position['side'] = 'long';
                    newPositions.push (position as Position);
                    cache.append (position);
                }
            } else {
                newPositions.push (position as Position);
                cache.append (position);
            }
        }
        const messageHashes: string[] = this.findMessageHashes (client, type + ':positions::');
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split ('::');
            const symbolsString = parts[1];
            const symbols = symbolsString.split (',');
            const positions = this.filterByArray (newPositions, 'symbol', symbols, false);
            if (!this.isEmpty (positions)) {
                client.resolve (positions, messageHash);
            }
        }
        client.resolve (newPositions, type + ':positions');
    }

    /**
     * @method
     * @name gate#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://www.gate.com/docs/developers/apiv4/ws/en/#orders-channel
     * @see https://www.gate.com/docs/developers/futures/ws/en/#orders-api
     * @see https://www.gate.com/docs/developers/delivery/ws/en/#orders-api
     * @see https://www.gate.com/docs/developers/options/ws/en/#orders-channel
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] spot, margin, swap, future, or option. Required if listening to all symbols.
     * @param {boolean} [params.isInverse] if future, listen to inverse or linear contracts
     * @param {boolean} [params.trigger] set to true to watch trigger orders, spot.priceorders and futures.autoorders channels, see https://github.com/ccxt/ccxt/issues/27202
     * @param {boolean} [params.stop] alias of params.trigger
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            const marketResolved = this.market (symbol);
            market = marketResolved;
            symbolResolved = this.safeString (market, 'symbol');
        }
        let type: Str = undefined;
        let query: NullableDict = undefined;
        if (this.isGateStock (market) || this.safeBool (params, 'stock', false)) {
            throw new NotSupported (this.id + ' watchOrders does not support native stocks');
        }
        [ type, query ] = this.handleMarketTypeAndParams ('watchOrders', market, params);
        const typeId: string = this.getSupportedMapping (type, {
            'spot': 'spot',
            'margin': 'spot',
            'future': 'futures',
            'swap': 'futures',
            'option': 'options',
        });
        let isTrigger: Bool = false;
        [ isTrigger, query ] = this.handleParamBool2 (query, 'trigger', 'stop', false);
        if ((isTrigger === true) && (typeId === 'options')) {
            throw new NotSupported (this.id + ' watchOrders() does not support trigger orders for options, see https://github.com/ccxt/ccxt/issues/27202');
        }
        // gate pushes trigger orders on dedicated channels, spot.priceorders and futures.autoorders,
        // see https://github.com/ccxt/ccxt/issues/27202
        let suffix = '.orders';
        if (isTrigger === true) {
            suffix = (typeId === 'spot') ? '.priceorders' : '.autoorders';
        }
        const channel = typeId + suffix;
        let messageHash: Str = 'orders';
        if (isTrigger === true) {
            messageHash = 'triggerOrders';
        }
        let payload = [ '!' + 'all' ];
        if (market !== undefined) {
            const mid = this.safeString (market, 'id');
            if (mid !== undefined) {
                messageHash += ':' + mid;
                payload = [ mid ];
            }
        }
        let subType: Str = undefined;
        [ subType, query ] = this.handleSubTypeAndParams ('watchOrders', market, query);
        const isInverse = (subType === 'inverse');
        const url = this.getUrlByMarketType (type, isInverse);
        // uid required for non spot markets
        const requiresUid = (type !== 'spot');
        const orders = await this.subscribePrivate (url, messageHash, payload, channel, query, requiresUid) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySinceLimit (orders, since, limitResolved, 'timestamp', true);
    }

    handleOrder (client: Client, message: Dict): void {
        //
        //     {
        //         "time": 1774613210,
        //         "time_ms": 1774613210392,
        //         "channel": "spot.orders",
        //         "event": "update",
        //         "result": [
        //             {
        //                 "id": "1036717689726",
        //                 "text": "apiv4",
        //                 "create_time": "1774613210",
        //                 "update_time": "1774613210",
        //                 "currency_pair": "BTC_USDT",
        //                 "type": "limit",
        //                 "account": "unified",
        //                 "side": "buy",
        //                 "amount": "0.1",
        //                 "price": "200",
        //                 "time_in_force": "gtc",
        //                 "left": "0.1",
        //                 "filled_amount": "0",
        //                 "filled_total": "0",
        //                 "avg_deal_price": "0",
        //                 "fee": "0",
        //                 "fee_currency": "BTC",
        //                 "point_fee": "0",
        //                 "gt_fee": "0",
        //                 "rebated_fee": "0",
        //                 "rebated_fee_currency": "BTC",
        //                 "create_time_ms": "1774613210391",
        //                 "update_time_ms": "1774613210391",
        //                 "user": 10406147,
        //                 "event": "put",
        //                 "stp_id": 0,
        //                 "stp_act": "-",
        //                 "finish_as": "open",
        //                 "biz_info": "ch:ccxt",
        //                 "amend_text": "-"
        //             }
        //         ]
        //     }
        //
        const orders = this.safeList (message, 'result', []);
        const channel = this.safeString (message, 'channel', '');
        const isTrigger = (channel.indexOf ('autoorders') >= 0) || (channel.indexOf ('priceorders') >= 0);
        let hashPrefix: Str = 'orders';
        if (isTrigger) {
            hashPrefix = 'triggerOrders';
        }
        const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
        if (this.orders === undefined) {
            this.orders = new ArrayCacheBySymbolById (limit);
            this.triggerOrders = new ArrayCacheBySymbolById (limit);
        }
        const stored = isTrigger ? this.triggerOrders : this.orders;
        const marketIds: Dict = {};
        const parsedOrders = this.parseOrders (orders);
        for (let i = 0; i < parsedOrders.length; i++) {
            // inject order status
            const info = this.safeDict (parsedOrders[i], 'info');
            const event = this.safeString (info, 'event');
            const statusUpdate: Dict = {};
            if (event === 'put' || event === 'update') {
                statusUpdate['status'] = 'open';
            } else if (event === 'finish') {
                const status = this.safeString (parsedOrders[i], 'status');
                if (status === undefined) {
                    const left = this.safeString (info, 'left');
                    statusUpdate['status'] = Precise.stringEquals (left, '0') ? 'closed' : 'canceled';
                }
            }
            const parsed = this.extend (parsedOrders[i], statusUpdate);
            stored.append (parsed);
            const symbol = this.safeString (parsed, 'symbol');
            const market = this.market (symbol);
            const marketId = market['id'];
            if (marketId !== undefined) {
                marketIds[marketId] = true;
            }
        }
        const keys = Object.keys (marketIds);
        for (let i = 0; i < keys.length; i++) {
            const messageHash = hashPrefix + ':' + keys[i];
            client.resolve (stored, messageHash);
        }
        client.resolve (stored, hashPrefix);
    }

    /**
     * @method
     * @name gate#watchMyLiquidations
     * @description watch the public liquidations of a trading pair
     * @see https://www.gate.io/docs/developers/futures/ws/en/#liquidates-api
     * @see https://www.gate.io/docs/developers/delivery/ws/en/#liquidates-api
     * @see https://www.gate.io/docs/developers/options/ws/en/#liquidates-channel
     * @param {string} symbol unified CCXT market symbol
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] exchange specific parameters for the bitmex api endpoint
     * @returns {object} an array of [liquidation structures]{@link https://github.com/ccxt/ccxt/wiki/Manual#liquidation-structure}
     */
    override async watchMyLiquidations (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        return await this.watchMyLiquidationsForSymbols ([ symbol ], since, limit, params);
    }

    /**
     * @method
     * @name gate#watchMyLiquidationsForSymbols
     * @description watch the private liquidations of a trading pair
     * @see https://www.gate.io/docs/developers/futures/ws/en/#liquidates-api
     * @see https://www.gate.io/docs/developers/delivery/ws/en/#liquidates-api
     * @see https://www.gate.io/docs/developers/options/ws/en/#liquidates-channel
     * @param {string[]} symbols unified CCXT market symbols
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] exchange specific parameters for the gate api endpoint
     * @returns {object} an array of [liquidation structures]{@link https://github.com/ccxt/ccxt/wiki/Manual#liquidation-structure}
     */
    override async watchMyLiquidationsForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, true, true);
        const market = this.getMarketFromSymbols (symbolsNormalized);
        let type: Str = undefined;
        let query: NullableDict = undefined;
        if (this.isGateStock (market) || this.safeBool (params, 'stock', false)) {
            throw new NotSupported (this.id + ' watchMyLiquidationsForSymbols does not support native stocks');
        }
        [ type, query ] = this.handleMarketTypeAndParams ('watchMyLiquidationsForSymbols', market, params);
        const typeId: string = this.getSupportedMapping (type, {
            'future': 'futures',
            'swap': 'futures',
            'option': 'options',
        });
        let subType: Str = undefined;
        [ subType, query ] = this.handleSubTypeAndParams ('watchMyLiquidationsForSymbols', market, query);
        const isInverse = (subType === 'inverse');
        const url = this.getUrlByMarketType (type, isInverse);
        const payload: Str[] = [];
        let messageHash = '';
        if (this.isEmpty (symbolsNormalized)) {
            if (typeId !== 'futures' && !isInverse) {
                throw new BadRequest (this.id + ' watchMyLiquidationsForSymbols() does not support listening to all symbols, you must call watchMyLiquidations() instead for each symbol you wish to watch.');
            }
            messageHash = 'myLiquidations';
            payload.push ('!all');
        } else {
            const symbolsLength = symbolsNormalized.length;
            if (symbolsLength !== 1) {
                throw new BadRequest (this.id + ' watchMyLiquidationsForSymbols() only allows one symbol at a time. To listen to several symbols call watchMyLiquidationsForSymbols() several times.');
            }
            messageHash = 'myLiquidations::' + symbolsNormalized[0];
            payload.push (this.safeString (market, 'id'));
        }
        const channel = typeId + '.liquidates';
        const newLiquidations = await this.subscribePrivate (url, messageHash, payload, channel, query, true);
        if (this.newUpdates) {
            return newLiquidations as Liquidation[];
        }
        return this.filterBySymbolsSinceLimit (this.liquidations, symbolsNormalized, since, limit, true);
    }

    handleLiquidation (client: Client, message: Dict): void {
        //
        // future / delivery
        //     {
        //         "channel":"futures.liquidates",
        //         "event":"update",
        //         "time":1541505434,
        //         "time_ms":1541505434123,
        //         "result":[
        //            {
        //               "entry_price":209,
        //               "fill_price":215.1,
        //               "left":0,
        //               "leverage":0.0,
        //               "liq_price":213,
        //               "margin":0.007816722941,
        //               "mark_price":213,
        //               "order_id":4093362,
        //               "order_price":215.1,
        //               "size":-124,
        //               "time":1541486601,
        //               "time_ms":1541486601123,
        //               "contract":"BTC_USD",
        //               "user":"1040xxxx"
        //            }
        //         ]
        //     }
        // option
        //    {
        //        "channel":"options.liquidates",
        //        "event":"update",
        //        "time":1630654851,
        //        "result":[
        //           {
        //              "user":"1xxxx",
        //              "init_margin":1190,
        //              "maint_margin":1042.5,
        //              "order_margin":0,
        //              "time":1639051907,
        //              "time_ms":1639051907000
        //           }
        //        ]
        //    }
        //
        const rawLiquidations: Dict[] = this.safeList (message, 'result', []);
        const newLiquidations: Liquidation[] = [];
        if (this.liquidations === undefined) {
            const limit = this.safeInteger (this.options, 'liquidationsLimit', 1000);
            this.liquidations = new ArrayCache (limit);
        }
        const cache: ArrayCache = this.liquidations;
        const liquidationsBySymbol: Dict = {};
        for (let i = 0; i < rawLiquidations.length; i++) {
            const rawLiquidation = rawLiquidations[i];
            const liquidation = this.parseWsLiquidation (rawLiquidation);
            cache.append (liquidation);
            newLiquidations.push (liquidation);
            const symbol = this.safeString (liquidation, 'symbol');
            if (symbol !== undefined) {
                const symbolLiquidations = this.safeList (liquidationsBySymbol, symbol, []);
                symbolLiquidations.push (liquidation);
                liquidationsBySymbol[symbol] = symbolLiquidations;
            }
        }
        const symbols = Object.keys (liquidationsBySymbol);
        for (let i = 0; i < symbols.length; i++) {
            const symbol = symbols[i];
            client.resolve (liquidationsBySymbol[symbol], 'myLiquidations::' + symbol);
        }
        const numNewLiquidations = newLiquidations.length;
        if (numNewLiquidations > 0) {
            client.resolve (newLiquidations, 'myLiquidations');
        }
    }

    parseWsLiquidation (liquidation: Dict, market: Market = undefined): Liquidation {
        //
        // future / delivery
        //    {
        //        "entry_price": 209,
        //        "fill_price": 215.1,
        //        "left": 0,
        //        "leverage": 0.0,
        //        "liq_price": 213,
        //        "margin": 0.007816722941,
        //        "mark_price": 213,
        //        "order_id": 4093362,
        //        "order_price": 215.1,
        //        "size": -124,
        //        "time": 1541486601,
        //        "time_ms": 1541486601123,
        //        "contract": "BTC_USD",
        //        "user": "1040xxxx"
        //    }
        // option
        //    {
        //        "user": "1xxxx",
        //        "init_margin": 1190,
        //        "maint_margin": 1042.5,
        //        "order_margin": 0,
        //        "time": 1639051907,
        //        "time_ms": 1639051907000
        //    }
        //
        const marketId = this.safeString (liquidation, 'contract');
        // liquidations only arrive on contract channels, and gate's swap ids collide with spot ids (BTC_USDT)
        const marketResolved: Market = this.safeMarket (marketId, market, '_', 'contract');
        const timestamp = this.safeInteger (liquidation, 'time_ms');
        const originalSize = this.safeString (liquidation, 'size');
        const left = this.safeString (liquidation, 'left');
        const amount = Precise.stringAbs (Precise.stringSub (originalSize, left));
        return this.safeLiquidation ({
            'info': liquidation,
            'symbol': this.safeSymbol (marketId, marketResolved),
            'contracts': this.parseNumber (amount),
            'contractSize': this.safeNumber (marketResolved, 'contractSize'),
            'price': this.safeNumber (liquidation, 'fill_price'),
            'baseValue': undefined,
            'quoteValue': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        }, marketResolved);
    }

    /**
     * @method
     * @name gate#watchADLRank
     * @description watch public swap market ADL risk states, without inferring normal risk from silence
     * @see https://www.gate.com/docs/developers/futures/ws/en/#adl-risk-warning-api
     * @param {string} symbol unified swap market symbol
     * @param {object} [params] extra parameters specific to the exchange API
     * @returns {object} an ADL structure with native normal, warning or adl_risk rating
     */
    override async watchADLRank (symbol: string, params: Dict = {}): Promise<ADL> {
        const events = await this.watchADLEvents (symbol, undefined, undefined, params);
        const event = events[0];
        return {
            'info': this.safeDict (event, 'info'),
            'symbol': this.safeString (event, 'symbol'),
            'rating': this.safeString (event, 'rating'),
            'timestamp': this.safeInteger (event, 'timestamp'),
            'datetime': this.safeString (event, 'datetime'),
        };
    }

    /**
     * @method
     * @name gate#watchADLEvents
     * @description watch fresh public swap ADL warning batches, including recovery to normal
     * @see https://www.gate.com/docs/developers/futures/ws/en/#adl-risk-warning-api
     * @param {string} symbol unified swap market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events to return
     * @param {object} [params] extra parameters specific to the exchange API
     * @returns {object[]} ADL warning events, not executed deleverages
     */
    override async watchADLEvents (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new NotSupported (this.id + ' watchADLEvents() supports swap markets only');
        }
        const url = this.getUrlByMarket (market);
        const messageHash = 'adlEvents:' + market['symbol'];
        const events = await this.subscribePublic (url, messageHash, [ market['id'] ], 'futures.adl_warning', params, {}) as ADLEvent[];
        return this.filterBySinceLimit (events, since, limit);
    }

    /**
     * @method
     * @name gate#watchMyADLEvents
     * @description watch fresh account swap auto deleveraging executions
     * @see https://www.gate.com/docs/developers/futures/ws/en/#auto-deleverages-api
     * @param {string} [symbol] unified swap market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events to return
     * @param {object} [params] extra parameters specific to the exchange API
     * @param {string} [params.type] market type, swap
     * @param {string} [params.subType] linear or inverse for symbol-less subscriptions
     * @returns {object[]} ADL execution events with base amount, when convertible
     */
    override async watchMyADLEvents (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const market = (symbol === undefined) ? undefined : this.market (symbol);
        let type: Str = undefined;
        let query: Dict = {};
        [ type, query ] = this.handleMarketTypeAndParams ('watchMyADLEvents', market, params, 'swap');
        if (type !== 'swap') {
            throw new NotSupported (this.id + ' watchMyADLEvents() supports swap markets only');
        }
        let subType: Str = undefined;
        [ subType, query ] = this.handleSubTypeAndParams ('watchMyADLEvents', market, query, 'linear');
        const url = this.getUrlByMarketType (type, subType === 'inverse');
        const marketId = this.safeString (market, 'id', '!all');
        const symbolResolved = this.safeString (market, 'symbol');
        const messageHash = (symbolResolved === undefined) ? 'myADLEvents' : 'myADLEvents:' + symbolResolved;
        const events = await this.subscribePrivate (url, messageHash, [ marketId ], 'futures.auto_deleverages', query, true) as ADLEvent[];
        return this.filterBySinceLimit (events, since, limit);
    }

    handleADLWarning (client: Client, message: Dict): void {
        const rows = this.safeList (message, 'result', []);
        const events: ADLEvent[] = [];
        for (let i = 0; i < rows.length; i++) {
            const row = this.safeDict (rows, i, {});
            const marketId = this.safeString (row, 'contract');
            const timestamp = this.safeInteger (row, 'update_time');
            events.push ({
                'info': row,
                'id': undefined,
                'type': 'warning',
                'symbol': this.safeSymbol (marketId, undefined, '_', 'swap'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'rating': this.safeString (row, 'state'),
            });
        }
        this.handleADLEvents (client, events, false);
    }

    handleAutoDeleverages (client: Client, message: Dict): void {
        const rows = this.safeList (message, 'result', []);
        const events: ADLEvent[] = [];
        for (let i = 0; i < rows.length; i++) {
            const row = this.safeDict (rows, i, {});
            const marketId = this.safeString (row, 'contract');
            const market = this.safeMarket (marketId, undefined, '_', 'swap');
            const timestamp = this.safeInteger (row, 'time_ms', this.safeTimestamp (row, 'time'));
            const contracts = this.safeString (row, 'trade_size');
            const price = this.safeString (row, 'fill_price');
            let amount: Str = undefined;
            if (contracts !== undefined) {
                amount = Precise.stringMul (Precise.stringAbs (contracts), this.safeString (market, 'contractSize'));
                if (market['inverse']) {
                    amount = Precise.stringDiv (amount, price);
                }
            }
            events.push ({
                'info': row,
                'id': undefined,
                'type': 'execution',
                'symbol': market['symbol'],
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'price': this.parseNumber (price),
                'amount': this.parseNumber (amount),
            });
        }
        this.handleADLEvents (client, events, true);
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //    {
        //        "time": 1647274664,
        //        "channel": "futures.orders",
        //        "event": "subscribe",
        //        "error": { code: 2, message: "unknown contract BTC_USDT_20220318" },
        //    }
        //    {
        //      "time": 1647276473,
        //      "channel": "futures.orders",
        //      "event": "subscribe",
        //      "error": {
        //        "code": 4,
        //        "message": "{"label":"INVALID_KEY","message":"Invalid key provided"}\n"
        //      },
        //      "result": null
        //    }
        //    {
        //       header: {
        //         response_time: '1718551891329',
        //         status: '400',
        //         channel: 'spot.order_place',
        //         event: 'api',
        //         client_id: '81.34.68.6-0xc16375e2c0',
        //         conn_id: '9539116e0e09678f'
        //       },
        //       data: { errs: { label: 'AUTHENTICATION_FAILED', message: 'Not login' } },
        //       request_id: '10406147'
        //     }
        //     {
        //         "time": 1739853211,
        //         "time_ms": 1739853211201,
        //         "id": 1,
        //         "conn_id": "62f2c1dabbe186d7",
        //         "trace_id": "cdb02a8c0b61086b2fe6f8fad2f98c54",
        //         "channel": "spot.trades",
        //         "event": "subscribe",
        //         "payload": [
        //             "LUNARLENS_USDT",
        //             "ETH_USDT"
        //         ],
        //         "error": {
        //             "code": 2,
        //             "message": "unknown currency pair: LUNARLENS_USDT"
        //         },
        //         "result": {
        //             "status": "fail"
        //         },
        //         "requestId": "cdb02a8c0b61086b2fe6f8fad2f98c54"
        //     }
        //
        const data = this.safeDict (message, 'data');
        const errs = this.safeDict (data, 'errs');
        const error = this.safeDict (message, 'error', errs);
        const code = this.safeString2 (error, 'code', 'label');
        const id = this.safeStringN (message, [ 'id', 'requestId', 'request_id' ]);
        if (error !== undefined) {
            const messageHash = this.safeString (client.subscriptions, id);
            try {
                this.throwExactlyMatchedException (this.exceptions['ws']['exact'], code, this.json (message));
                this.throwExactlyMatchedException (this.exceptions['exact'], code, this.json (errs));
                const errorMessage = this.safeString (error, 'message', this.safeString (errs, 'message'));
                this.throwBroadlyMatchedException (this.exceptions['ws']['broad'], errorMessage, this.json (message));
                throw new ExchangeError (this.json (message));
            } catch (e) {
                client.reject (e, messageHash);
                if ((messageHash !== undefined) && (messageHash in client.subscriptions)) {
                    delete client.subscriptions[messageHash];
                }
                // remove subscriptions for watchSymbols
                const channel = this.safeString (message, 'channel') as string;
                if ((channel !== undefined) && (channel.indexOf ('.') > 0)) {
                    const parsedChannel = channel.split ('.');
                    const payload = this.safeList (message, 'payload', []);
                    for (let i = 0; i < payload.length; i++) {
                        let marketType: Str = undefined;
                        if (parsedChannel[0] === 'futures') {
                            marketType = 'swap';
                        } else {
                            marketType = parsedChannel[0];
                        }
                        const symbol: string = this.safeSymbol (payload[i], undefined, '_', marketType);
                        const channelName: string = this.safeString (parsedChannel, 1, '');
                        const messageHashSymbol: string = channelName + ':' + symbol;
                        if ((messageHashSymbol !== undefined) && (messageHashSymbol in client.subscriptions)) {
                            delete client.subscriptions[messageHashSymbol];
                        }
                    }
                }
            }
            if ((id !== undefined) && (id in client.subscriptions)) {
                delete client.subscriptions[id];
            }
            return true;
        }
        return false;
    }

    handleBalanceSubscription (client: Client, message: Dict, subscription: Dict | undefined = undefined): void {
        this.balance = {};
    }

    handleSubscriptionStatus (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel') as string;
        const methods: Dict = {
            'balance': this.handleBalanceSubscription,
            'spot.order_book_update': this.handleOrderBookSubscription,
            'futures.order_book_update': this.handleOrderBookSubscription,
            'options.order_book_update': this.handleOrderBookSubscription,
        };
        const id = this.safeString (message, 'id');
        if (id === undefined) {
            return;
        }
        if (channel in methods) {
            const subscriptionHash = this.safeString (client.subscriptions, id);
            const subscription = this.safeDict (client.subscriptions, subscriptionHash);
            const method = methods[channel];
            method.call (this, client, message, subscription);
        }
        if (this.safeString (client.subscriptions, id) !== undefined) {
            delete client.subscriptions[id];
        }
    }

    handleUnSubscribe (client: Client, message: Dict): void {
        //
        // {
        //     "time":1725534679,
        //     "time_ms":1725534679786,
        //     "id":2,
        //     "conn_id":"fac539b443fd7002",
        //     "trace_id":"efe1d282b630b4aa266b84bee177791a",
        //     "channel":"spot.trades",
        //     "event":"unsubscribe",
        //     "payload":[
        //        "LTC_USDT"
        //     ],
        //     "result":{
        //        "status":"success"
        //     },
        //     "requestId":"efe1d282b630b4aa266b84bee177791a"
        // }
        //
        const id = this.safeString (message, 'id');
        const subscriptionsByHash: Dict = client.subscriptions;
        const keys = Object.keys (subscriptionsByHash);
        for (let i = 0; i < keys.length; i++) {
            const messageHash = keys[i];
            if (!(messageHash in client.subscriptions)) {
                continue;
                // the previous iteration can have deleted the messageHash from the subscriptions
            }
            if (messageHash.startsWith ('unsubscribe')) {
                const subscription = this.safeDict (client.subscriptions, messageHash);
                const subId = this.safeString (subscription, 'id');
                if (id !== subId) {
                    continue;
                }
                const messageHashes: Strings = this.safeStringList (subscription, [ 'messageHashes' ]);
                const subMessageHashes: string[] = this.safeList (subscription, 'subMessageHashes', []);
                if (messageHashes !== undefined) {
                    for (let j = 0; j < messageHashes.length; j++) {
                        const unsubHash = messageHashes[j];
                        const subHash = this.safeString (subMessageHashes, j);
                        this.cleanUnsubscription (client, subHash, unsubHash);
                    }
                }
                this.cleanCache (subscription);
            }
        }
    }

    /**
     * @ignore
     * @description route public CrossEx updates and acknowledgments by the full stock identifier
     * @see https://www.gate.com/docs/developers/crossex/ws/en/
     */
    handleStockMessage (client: Client, message: Dict): void {
        const event = this.safeString (message, 'event');
        const channel = this.safeString (message, 'channel', '');
        const candle = channel.startsWith ('kline_');
        const interval = this.safeString (channel.split ('_'), 1, '');
        const result = this.safeDict (message, 'result', {});
        const failed = (this.safeDict (message, 'error') !== undefined) || (this.safeString (result, 'status') === 'fail');
        const marketId = this.safeString (result, 's', '');
        const ids = this.safeList (message, 'payload', [ marketId ]);
        // CrossEx echoes the payload instead of the request id on unsubscribe.
        for (let i = 0; i < ids.length; i++) {
            const stockId = this.safeString (ids, i, '');
            const ticker = this.safeString (stockId.split ('_'), 2);
            const market = this.safeMarket (ticker, undefined, undefined, 'spot');
            if (!this.isGateStock (market) || (this.stockWsId (market) !== stockId)) {
                continue;
            }
            const symbol: string = market['symbol'];
            const bidAsk = channel === 'order_book_1';
            let prefix = (bidAsk) ? 'bidask' : 'ticker';
            if (candle) {
                prefix = 'candles:' + interval;
            }
            const hash = prefix + ':' + symbol;
            if (failed) {
                // CrossEx refusals have no request id. Only reject the named subscription.
                const failedHash = (event === 'unsubscribe') ? ('unsubscribe:' + hash) : hash;
                if (!(failedHash in client.subscriptions) && !(failedHash in client.futures)) {
                    continue;
                }
                if (failedHash in client.subscriptions) {
                    delete client.subscriptions[failedHash];
                }
                client.reject (new ExchangeError (this.json (message)), failedHash);
                continue;
            }
            if (event === 'unsubscribe') {
                const unsubHash = 'unsubscribe:' + hash;
                const subscription = this.safeDict (client.subscriptions, unsubHash);
                this.cleanUnsubscription (client, hash, unsubHash);
                this.cleanCache (subscription);
            } else if (event === 'update') {
                if (candle) {
                    const byTimeframe = this.safeDict (this.ohlcvs, symbol, {});
                    if (!(interval in byTimeframe)) {
                        const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
                        this.ohlcvs[symbol] = byTimeframe;
                        this.ohlcvs[symbol][interval] = new ArrayCacheByTimestamp (limit);
                    }
                    const cache = this.ohlcvs[symbol][interval];
                    cache.append ([
                        this.safeInteger (result, 't'),
                        this.safeNumber (result, 'o'),
                        this.safeNumber (result, 'h'),
                        this.safeNumber (result, 'l'),
                        this.safeNumber (result, 'c'),
                        this.safeNumber (result, 'v'),
                    ]);
                    client.resolve (cache, hash);
                } else {
                    const timestamp = this.safeInteger (result, 'ts');
                    const bids = this.safeList (result, 'b', []);
                    const asks = this.safeList (result, 'a', []);
                    const bid = this.safeList (bids, 0, []);
                    const ask = this.safeList (asks, 0, []);
                    const parsed = this.safeTicker ({
                        'symbol': symbol,
                        'timestamp': timestamp,
                        'datetime': this.iso8601 (timestamp),
                        'open': this.safeString (result, 'o'),
                        'high': this.safeString (result, 'h'),
                        'low': this.safeString (result, 'l'),
                        'last': this.safeString (result, 'lp'),
                        'bid': this.safeString (bid, 0, this.safeString (result, 'bp')),
                        'ask': this.safeString (ask, 0, this.safeString (result, 'ap')),
                        'info': result,
                    }, market);
                    if (bidAsk) {
                        this.bidsasks[symbol] = parsed;
                    } else {
                        this.tickers[symbol] = parsed;
                    }
                    client.resolve (parsed, hash);
                }
            }
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // subscribe
        //    {
        //        "time": 1649062304,
        //        "id": 1649062303,
        //        "channel": "spot.candlesticks",
        //        "event": "subscribe",
        //        "result": { status: "success" }
        //    }
        //
        // candlestick
        //    {
        //        "time": 1649063328,
        //        "channel": "spot.candlesticks",
        //        "event": "update",
        //        "result": {
        //          "t": "1649063280",
        //          "v": "58932.23174896",
        //          "c": "45966.47",
        //          "h": "45997.24",
        //          "l": "45966.47",
        //          "o": "45975.18",
        //          "n": "1m_BTC_USDT",
        //          "a": "1.281699"
        //        }
        //     }
        //
        //  orders
        //   {
        //       "time": 1630654851,
        //       "channel": "options.orders", or futures.orders or spot.orders
        //       "event": "update",
        //       "result": [
        //          {
        //             "contract": "BTC_USDT-20211130-65000-C",
        //             "create_time": 1637897000,
        //               (...)
        //       ]
        //   }
        // orderbook
        //   {
        //       "time": 1649770525,
        //       "channel": "spot.order_book_update",
        //       "event": "update",
        //       "result": {
        //         "t": 1649770525653,
        //         "e": "depthUpdate",
        //         "E": 1649770525,
        //         "s": "LTC_USDT",
        //         "U": 2622525645,
        //         "u": 2622525665,
        //         "b": [
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array]
        //         ],
        //         "a": [
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array], [Array],
        //           [Array]
        //         ]
        //       }
        //     }
        //
        // balance update
        //
        //    {
        //        "time": 1653664351,
        //        "channel": "spot.balances",
        //        "event": "update",
        //        "result": [
        //          {
        //            "timestamp": "1653664351",
        //            "timestamp_ms": "1653664351017",
        //            "user": "10406147",
        //            "currency": "LTC",
        //            "change": "-0.0002000000000000",
        //            "total": "0.09986000000000000000",
        //            "available": "0.09986000000000000000"
        //          }
        //        ]
        //    }
        //
        if (client.url === this.safeString (this.urls['api'], 'stockWs')) {
            this.handleStockMessage (client, message);
            return;
        }
        if (this.handleErrorMessage (client, message) === true) {
            return;
        }
        const event = this.safeString (message, 'event');
        if (event === 'subscribe') {
            this.handleSubscriptionStatus (client, message);
            return;
        }
        if (event === 'unsubscribe') {
            this.handleUnSubscribe (client, message);
            return;
        }
        const channel = this.safeString (message, 'channel', '');
        // after supporting more method we can create a mapping for this
        if (channel === 'spot.obu') {
            this.handleOrderBook (client, message);
            return;
        }
        const channelParts = channel.split ('.');
        const channelType = this.safeString (channelParts, 1);
        const v4Methods: Dict = {
            'usertrades': this.handleMyTrades,
            'candlesticks': this.handleOHLCV,
            'orders': this.handleOrder,
            'autoorders': this.handleOrder, // futures trigger orders, see https://github.com/ccxt/ccxt/issues/27202
            'priceorders': this.handleOrder, // spot trigger orders
            'positions': this.handlePositions,
            'tickers': this.handleTicker,
            'book_ticker': this.handleBidAsk,
            'trades': this.handleTrades,
            'order_book_update': this.handleOrderBook,
            'balances': this.handleBalance,
            'liquidates': this.handleLiquidation,
            'adl_warning': this.handleADLWarning,
            'auto_deleverages': this.handleAutoDeleverages,
        };
        if ((channelType !== undefined) && (channelType in v4Methods)) {
            const method = v4Methods[channelType];
            method.call (this, client, message);
        }
        const requestId = this.safeString (message, 'request_id');
        if (requestId === 'authenticated') {
            this.handleAuthenticationMessage (client, message);
            return;
        }
        if (requestId !== undefined) {
            const ack = this.safeBool (message, 'ack', false);
            if (!ack) {
                const data = this.safeDict (message, 'data');
                const rows = this.safeList (data, 'result');
                if (rows !== undefined) {
                    client.resolve (rows, requestId);
                } else {
                    client.resolve (this.safeDict (data, 'result'), requestId);
                }
            }
        }
    }

    /**
     * @ignore
     * @description CrossEx uses the USDT suffix even when prices are in the native listing currency
     */
    stockWsId (market: Market): string {
        const info = this.safeDict (market, 'info', {});
        const exchangeCode = this.safeStringUpper (info, 'exchange', '');
        if (!this.inArray (exchangeCode, [ 'US', 'HK', 'KR', 'JP' ])) {
            throw new NotSupported (this.id + ' CrossEx does not support ' + exchangeCode);
        }
        const product = this.safeStringUpper (market, 'product', 'STOCK');
        const marketId = this.safeString (market, 'id', '');
        return exchangeCode + '_' + product + '_' + marketId + '_USDT';
    }

    /**
     * @ignore
     * @description a single subscription cannot span the spot and CrossEx sockets
     */
    wsMarketIds (symbols: string[], stock: boolean): string[] {
        const ids: string[] = [];
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market (symbols[i]);
            if (this.isGateStock (market) !== stock) {
                throw new NotSupported (this.id + ' use a separate stock ticker, bid/ask or OHLCV subscription');
            }
            const marketId = (stock) ? this.stockWsId (market) : this.safeString (market, 'id', '');
            ids.push (marketId);
        }
        return ids;
    }

    getUrlByMarket (market: Market): string {
        if (this.isGateStock (market)) {
            const url = this.safeString (this.urls['api'], 'stockWs');
            if (url === undefined) {
                throw new NotSupported (this.id + ' stock streams are unavailable in sandbox mode');
            }
            return url;
        }
        const marketType = this.safeString (market, 'type');
        if (this.safeBool (market, 'contract', false)) {
            const settleKey = (this.safeBool (market, 'linear', false)) ? 'usdt' : 'btc';
            const contractUrl: string = this.safeString (this.safeDict (this.urls['api'], marketType), settleKey, '');
            return contractUrl;
        }
        const spotUrl: string = this.safeString (this.urls['api'], marketType, '');
        return spotUrl;
    }

    getTypeByMarket (market: Market): string {
        if (this.isGateStock (market)) {
            throw new NotSupported (this.id + ' only ticker, bid/ask and OHLCV streams support native stocks');
        }
        if (this.safeBool (market, 'spot', false)) {
            return 'spot';
        } else if (this.safeBool (market, 'option', false)) {
            return 'options';
        } else {
            return 'futures';
        }
    }

    getUrlByMarketType (type: Str, isInverse: Bool = false): Str {
        if ((type === 'swap') || (type === 'future')) {
            const settleKey = isInverse ? 'btc' : 'usdt';
            return this.safeString (this.safeDict (this.urls['api'], type), settleKey);
        } else {
            return this.safeString (this.urls['api'], type);
        }
    }

    getMarketTypeByUrl (url: string): string {
        // same order as the url table: delivery urls also contain 'fx'
        if (url.indexOf ('op-') >= 0) {
            return 'option';
        }
        if (url.indexOf ('/ws/options/') >= 0) {
            return 'option';
        }
        if (url.indexOf ('delivery') >= 0) {
            return 'future';
        }
        if (url.indexOf ('fx') >= 0) {
            return 'swap';
        }
        if (url.indexOf ('/ws/futures/') >= 0) {
            return 'swap';
        }
        return 'spot';
    }

    requestId (): int {
        // their support said that reqid must be an int32, not documented
        this.lockId ();
        const reqid = this.sum (this.safeInteger (this.options, 'reqid', 0), 1);
        this.options['reqid'] = reqid;
        this.unlockId ();
        return reqid;
    }

    async subscribePublic (url: Str, messageHash: string, payload: List, channel: Str, params: Dict = {}, subscription: Dict | undefined = undefined): Promise<WsOrderBook | ArrayCacheByTimestamp | ADLEvent[] | undefined> {
        const requestId = this.requestId ();
        const time = this.seconds ();
        const request: Dict = {
            'id': requestId,
            'time': time,
            'channel': channel,
            'event': 'subscribe',
            'payload': payload,
        };
        if (subscription !== undefined) {
            const client = this.client (url);
            if (!(messageHash in client.subscriptions)) {
                const tempSubscriptionHash = requestId.toString ();
                client.subscriptions[tempSubscriptionHash] = messageHash;
            }
        }
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash, subscription);
    }

    async subscribePublicMultiple (url: Str, messageHashes: string[], payload: List, channel: Str, params: Dict = {}): Promise<Ticker | ArrayCache> {
        const requestId = this.requestId ();
        const time = this.seconds ();
        const request: Dict = {
            'id': requestId,
            'time': time,
            'channel': channel,
            'event': 'subscribe',
            'payload': payload,
        };
        const message = this.extend (request, params);
        return await this.watchMultiple (url, messageHashes, message, messageHashes);
    }

    async unSubscribePublicMultiple (url: Str, topic: string, symbols: string[], messageHashes: string[], subMessageHashes: string[], payload: List, channel: Str, params: Dict = {}): Promise<unknown> {
        const requestId = this.requestId ();
        const time = this.seconds ();
        const request: Dict = {
            'id': requestId,
            'time': time,
            'channel': channel,
            'event': 'unsubscribe',
            'payload': payload,
        };
        const sub = {
            'id': requestId.toString (),
            'topic': topic,
            'unsubscribe': true,
            'messageHashes': messageHashes,
            'subMessageHashes': subMessageHashes,
            'symbols': symbols,
        };
        const message = this.extend (request, params);
        return await this.watchMultiple (url, messageHashes, message, messageHashes, sub);
    }

    async authenticate (url: Str, messageType: string): Promise<unknown> {
        const channel = messageType + '.login';
        const client = this.client (url);
        const messageHash = 'authenticated';
        const future = client.reusableFuture (messageHash);
        const authenticated = this.safeString (client.subscriptions, messageHash);
        if (authenticated === undefined) {
            return await this.requestPrivate (url, {}, channel, messageHash);
        }
        return future;
    }

    handleAuthenticationMessage (client: Client, message: Dict): void {
        const messageHash = 'authenticated';
        if (messageHash in client.futures) {
            const future = client.futures[messageHash];
            future.resolve (true);
        }
    }

    async requestPrivate (url: Str, reqParams: Dict, channel: Str, requestId: Str = undefined): Promise<Dict | List | boolean | undefined> {
        this.checkRequiredCredentials ();
        // uid is required for some subscriptions only so it's not a part of required credentials
        const event = 'api';
        const requestIdResolved: Str = (requestId === undefined) ? this.requestId ().toString () : requestId;
        const messageHash = requestIdResolved;
        const time = this.seconds ();
        // unfortunately, PHP demands double quotes for the escaped newline symbol
        const channelString: string = this.safeString ([ channel ], 0, '');
        const signatureParts: string[] = [ event, channelString, this.json (reqParams), time.toString () ];
        const signatureString = signatureParts.join ("\n"); // eslint-disable-line quotes
        const signature = this.hmac (this.encode (signatureString), this.encode (this.secret), sha512, 'hex');
        const payload: Dict = {
            'req_id': requestIdResolved,
            'timestamp': time.toString (),
            'api_key': this.apiKey,
            'signature': signature,
            'req_param': reqParams,
        };
        if ((channel === 'spot.order_place') || (channel === 'futures.order_place')) {
            payload['req_header'] = {
                'X-Gate-Channel-Id': 'ccxt',
            };
        }
        const request: Dict = {
            'id': requestIdResolved,
            'time': time,
            'channel': channel,
            'event': event,
            'payload': payload,
        };
        return await this.watch (url, messageHash, request, messageHash, requestIdResolved);
    }

    async subscribePrivate (url: Str, messageHash: string, payload: List | undefined, channel: string, params: Dict, requiresUid: Bool = false): Promise<ArrayCacheBySymbolById | Balances | Position[] | Liquidation[] | ADLEvent[]> {
        this.checkRequiredCredentials ();
        // uid is required for some subscriptions only so it's not a part of required credentials
        if (requiresUid) {
            if (this.uid === undefined || this.uid === '') {
                throw new ArgumentsRequired (this.id + ' requires uid to subscribe');
            }
        }
        const idArray = [ this.uid ];
        const noPayload = (payload === undefined);
        const payloadWithUid = noPayload ? idArray : this.arrayConcat (idArray, payload);
        const time = this.seconds ();
        const event = 'subscribe';
        const signaturePayload = 'channel=' + channel + '&' + 'event=' + event + '&' + 'time=' + time.toString ();
        const signature = this.hmac (this.encode (signaturePayload), this.encode (this.secret), sha512, 'hex');
        const auth: Dict = {
            'method': 'api_key',
            'KEY': this.apiKey,
            'SIGN': signature,
        };
        const requestId = this.requestId ();
        const request: Dict = {
            'id': requestId,
            'time': time,
            'channel': channel,
            'event': event,
            'auth': auth,
        };
        if (requiresUid) {
            request['payload'] = payloadWithUid;
        } else if (!noPayload) {
            request['payload'] = payload;
        }
        const client = this.client (url);
        if (!(messageHash in client.subscriptions)) {
            const tempSubscriptionHash = requestId.toString ();
            // in case of authenticationError we will throw
            client.subscriptions[tempSubscriptionHash] = messageHash;
        }
        const message = this.extend (request, params);
        return await this.watch (url, messageHash, message, messageHash, messageHash);
    }
}
