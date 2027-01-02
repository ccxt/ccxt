//  ---------------------------------------------------------------------------

import { sha256, sha512 } from '@noble/hashes/sha2.js';
import krakenfuturesRest from '../krakenfutures.js';
import { ArgumentsRequired, AuthenticationError, BadSymbol, ExchangeError, NotSupported } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide } from '../base/ws/Cache.js';
import { Precise } from '../base/Precise.js';
import type { Int, int, Str, Strings, OrderBook, Order, Trade, Ticker, Tickers, Position, BalanceAccount, Balances, Dict, NullableDict, Market, List } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class krakenfutures extends krakenfuturesRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'cancelAllOrdersWs': false,
                'cancelOrdersWs': false,
                'cancelOrderWs': false,
                'createOrderWs': false,
                'editOrderWs': false,
                'fetchBalanceWs': false,
                'fetchOpenOrdersWs': false,
                'fetchOrderWs': false,
                'fetchTradesWs': false,
                'watchOHLCV': false,
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchBidsAsks': true,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'watchBalance': true,
                // 'watchStatus': true, // https://docs.kraken.com/exchange/api-reference/futures-websocket/heartbeat
                'watchOrders': true,
                'watchMyTrades': true,
                'watchPositions': true,
            },
            'urls': {
                'api': {
                    'ws': {
                        'public': 'wss://uws.kraken.com/v2/public',
                        'private': 'wss://futures.kraken.com/ws/v1',
                    },
                },
                'test': {
                    'ws': {
                        'private': 'wss://demo-futures.kraken.com/ws/v1',
                    },
                },
            },
            'options': {
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'OHLCVLimit': 1000,
                'connectionLimit': 100, // https://docs.kraken.com/exchange/api-reference/futures-websocket
                'requestLimit': 100, // per second
                'fetchBalance': {
                    'type': undefined,
                },
            },
            'streaming': {
                'keepAlive': 30000,
            },
        });
    }

    /**
     * @ignore
     * @method
     * @description authenticates the user to access private web socket channels
     * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/challenge
     * @returns {object} response from exchange
     */
    async authenticate (params: Dict = {}): Promise<boolean> {
        this.checkRequiredCredentials ();
        // Hash the challenge with the SHA-256 algorithm
        // Base64-decode your api_secret
        // Use the result of step 2 to hash the result of step 1 with the HMAC-SHA-512 algorithm
        // Base64-encode the result of step 3
        const url = this.urls['api']['ws']['private'];
        const messageHash = 'challenge';
        const client = this.client (url);
        const future = client.reusableFuture (messageHash);
        const authenticated = this.safeBool (client.subscriptions, messageHash);
        if (authenticated === undefined) {
            const request: Dict = {
                'event': 'challenge',
                'api_key': this.apiKey,
            };
            const message = this.extend (request, params);
            this.watch (url, messageHash, message, messageHash);
        }
        return await future;
    }

    /**
     * @method
     * @name krakenfutures#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/book
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the number of order book levels, rounded up to 10, 25, 100, 500 or 1000 (default)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.depth] the exact depth to subscribe to, overrides limit
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        const depths = [ 10, 25, 100, 500, 1000 ];
        let depth = 1000;
        if (limit !== undefined) {
            for (let i = 0; i < depths.length; i++) {
                if (limit <= depths[i]) {
                    depth = depths[i];
                    break;
                }
            }
        }
        depth = this.safeInteger (params, 'depth', depth);
        const request: Dict = { 'depth': depth };
        const orderbook = await this.watchMultiHelper ('orderbook', 'book', symbols, { 'limit': depth }, this.extend (request, params)) as WsOrderBook;
        return orderbook.limit ();
    }

    /**
     * @ignore
     * @method
     * @description Connects to a websocket channel
     * @param {string} name name of the channel
     * @param {string} messageHash unique identifier for the message
     * @param {object} [params] extra parameters specific to the krakenfutures api
     * @returns {object} data from the websocket stream
     */
    async subscribePrivate (name: string, messageHash: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.authenticate ();
        const url = this.urls['api']['ws']['private'];
        const subscribe: Dict = {
            'event': 'subscribe',
            'feed': name,
            'api_key': this.apiKey,
            'original_challenge': this.options['challenge'],
            'signed_challenge': this.options['signedChallenge'],
        };
        const request = this.extend (subscribe, params);
        return await this.watch (url, messageHash, request, messageHash);
    }

    /**
     * @method
     * @name krakenfutures#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/ticker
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
     * @name krakenfutures#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/ticker
     * @param {string[]} symbols unified symbols of the markets to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, false);
        const ticker = await this.watchMultiHelper ('ticker', 'ticker', symbolsNormalized, {}, params);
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
     * @name krakenfutures#watchBidsAsks
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/ticker
     * @description watches best bid & ask for symbols
     * @param {string[]} symbols unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        const ticker = await this.watchMultiHelper ('bidask', 'ticker', symbols, {}, params);
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                result[tickerSymbol] = ticker;
            }
            return result;
        }
        return this.filterByArray (this.bidsasks, 'symbol', symbols);
    }

    /**
     * @method
     * @name krakenfutures#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/trade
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
     * @name krakenfutures#watchTradesForSymbols
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/trade
     * @description get the list of most recent trades for a list of symbols
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const trades = await this.watchMultiHelper ('trade', 'trade', symbols, {}, params) as ArrayCache;
        const first = this.safeDict (trades, 0);
        const tradeSymbol = this.safeString (first, 'symbol');
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (tradeSymbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name krakenfutures#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.kraken.com/exchange/api-reference/unified-ws/book
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the number of order book levels, rounded up to 10, 25, 100, 500 or 1000 (default)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.depth] the exact depth to subscribe to, overrides limit
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        return await this.watchOrderBookForSymbols ([ symbol ], limit, params);
    }

    /**
     * @method
     * @name krakenfutures#watchPositions
     * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/open_position
     * @description watch all open positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {int} [since] timestamp in ms of the earliest position to fetch
     * @param {int} [limit] the maximum number of positions to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/en/latest/manual.html#position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = '';
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        if ((symbolsNormalized !== undefined) && !this.isEmpty (symbolsNormalized)) {
            messageHash = '::' + symbolsNormalized.join (',');
        }
        messageHash = 'positions' + messageHash;
        const newPositions = await this.subscribePrivate ('open_positions', messageHash, params) as Position[];
        if (this.newUpdates) {
            return newPositions;
        }
        return this.filterBySymbolsSinceLimit (this.positions, symbolsNormalized, since, limit, true);
    }

    handlePositions (client: Client, message: Dict): void {
        //
        //    {
        //        feed: 'open_positions',
        //        account: '3b111acc-4fcc-45be-a622-57e611fe9f7f',
        //        positions: [
        //            {
        //                instrument: 'PF_LTCUSD',
        //                balance: 0.5,
        //                pnl: -0.8628305877699987,
        //                entry_price: 70.53,
        //                mark_price: 68.80433882446,
        //                index_price: 68.8091,
        //                liquidation_threshold: 0,
        //                effective_leverage: 0.007028866753648637,
        //                return_on_equity: -1.2233525985679834,
        //                unrealized_funding: 0.0000690610530935388,
        //                initial_margin: 0.7053,
        //                initial_margin_with_orders: 0.7053,
        //                maintenance_margin: 0.35265,
        //                pnl_currency: 'USD'
        //            }
        //        ],
        //        seq: 0,
        //        timestamp: 1698608414910
        //    }
        //
        if (this.positions === undefined) {
            // krakenfutures positions carry no id (parseWsPosition always sets
            // 'id': undefined), so key by symbol + side instead of by-id, see
            // https://github.com/ccxt/ccxt/issues/29709
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const cache = this.positions;
        const rawPositions = this.safeList (message, 'positions');
        if (rawPositions === undefined) {
            // an open_positions frame without the positions key is malformed;
            // do not resolve with a fabricated empty list (the caller cannot
            // distinguish it from a genuinely flat account)
            return;
        }
        const newPositions: Position[] = [];
        for (let i = 0; i < rawPositions.length; i++) {
            const rawPosition = rawPositions[i];
            const timestamp = this.safeInteger (message, 'timestamp');
            const position = this.parseWsPosition (rawPosition, undefined, timestamp);
            newPositions.push (position);
            cache.append (position);
        }
        const messageHashes: string[] = this.findMessageHashes (client, 'positions::');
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
        client.resolve (newPositions, 'positions');
    }

    parseWsPosition (position: Dict, market: Market = undefined, timestamp: Int = undefined): Position {
        //
        //        {
        //            instrument: 'PF_LTCUSD',
        //            balance: 0.5,
        //            pnl: -0.8628305877699987,
        //            entry_price: 70.53,
        //            mark_price: 68.80433882446,
        //            index_price: 68.8091,
        //            liquidation_threshold: 0,
        //            effective_leverage: 0.007028866753648637,
        //            return_on_equity: -1.2233525985679834,
        //            unrealized_funding: 0.0000690610530935388,
        //            initial_margin: 0.7053,
        //            initial_margin_with_orders: 0.7053,
        //            maintenance_margin: 0.35265,
        //            pnl_currency: 'USD'
        //        }
        //
        const marketId = this.safeString (position, 'instrument');
        const hedged = 'both';
        const balanceString = this.safeString (position, 'balance');
        let side: Str = undefined;
        if (Precise.stringGt (balanceString, '0')) {
            side = 'long';
        } else if (Precise.stringLt (balanceString, '0')) {
            side = 'short';
        }
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': this.safeSymbol (marketId),
            'notional': undefined,
            'marginMode': undefined,
            'liquidationPrice': this.safeNumber (position, 'liquidation_threshold'),
            'entryPrice': this.safeNumber (position, 'entry_price'),
            'unrealizedPnl': this.safeNumber (position, 'pnl'),
            'percentage': this.safeNumber (position, 'return_on_equity'),
            'contracts': this.parseNumber (Precise.stringAbs (balanceString)),
            'contractSize': undefined,
            'markPrice': this.safeNumber (position, 'mark_price'),
            'side': side,
            'hedged': hedged,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'maintenanceMargin': this.safeNumber (position, 'maintenance_margin'),
            'maintenanceMarginPercentage': undefined,
            'collateral': undefined,
            'initialMargin': this.safeNumber (position, 'initial_margin'),
            'initialMarginPercentage': undefined,
            'leverage': undefined,
            'marginRatio': undefined,
        });
    }

    /**
     * @method
     * @name krakenfutures#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/open_orders
     * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/open_orders_verbose
     * @param {string} symbol not used by krakenfutures watchOrders
     * @param {int} [since] not used by krakenfutures watchOrders
     * @param {int} [limit] not used by krakenfutures watchOrders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.verbose] whether to subscribe to the open_orders_verbose feed
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ verbose, paramsVerbose ] = this.handleOptionBoolAndParams (params, 'watchOrders', 'verbose', false);
        let name = 'open_orders';
        let messageHash = 'orders';
        if (verbose) {
            name = 'open_orders_verbose';
            messageHash = 'orders:verbose';
        }
        const feed = this.safeString (paramsVerbose, 'feed');
        if (feed !== undefined) {
            name = feed;
            messageHash = 'orders';
            if (feed === 'open_orders_verbose') {
                messageHash = 'orders:verbose';
            }
        }
        if (symbol !== undefined) {
            const market = this.market (symbol);
            messageHash += ':' + market['symbol'];
        }
        const orders = await this.subscribePrivate (name, messageHash, paramsVerbose) as ArrayCacheBySymbolById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbol, limit);
        }
        return this.filterBySinceLimit (orders, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name krakenfutures#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/fills
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const name = 'fills';
        let messageHash = 'myTrades';
        if (symbol !== undefined) {
            const market = this.market (symbol);
            messageHash = 'myTrades' + ':' + market['symbol'];
        }
        const trades = await this.subscribePrivate (name, messageHash, params) as ArrayCacheBySymbolById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name krakenfutures#watchBalance
     * @description watches information on the user's account balance
     * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/balances
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] can be either 'futures' or 'flex_futures'
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure} of the account type the message updated ('cash', 'futures' margin, or 'flex_futures')
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const name = 'balances';
        let messageHash: string = name;
        const [ account, paramsAccount ] = this.handleOptionStringAndParams (params, 'watchBalance', 'account');
        if (account !== undefined) {
            if (account !== 'futures' && account !== 'flex_futures') {
                throw new ArgumentsRequired (this.id + ' watchBalance account must be either \'futures\' or \'flex_futures\'');
            }
            messageHash += ':' + account;
        }
        return await this.subscribePrivate (name, messageHash, paramsAccount) as Balances;
    }

    handleTrade (client: Client, message: Dict): void {
        //
        //    {
        //        "channel": "trade",
        //        "type": "update",
        //        "data": [
        //            {
        //                "symbol": "PF_ETHUSD",
        //                "side": "sell",
        //                "price": 1606.7,
        //                "qty": 0.059,
        //                "ord_type": "market",
        //                "trade_id": 80025828,
        //                "timestamp": "2027-01-01T14:51:33.443408093Z"
        //            }
        //        ]
        //    }
        //
        const data = this.safeList (message, 'data', []);
        const symbols: Dict = {};
        for (let i = 0; i < data.length; i++) {
            const trade = this.parseWsTrade (this.safeDict (data, i, {}));
            const symbol = this.safeString (trade, 'symbol', '');
            if (!(symbol in this.trades)) {
                const tradesLimit = this.safeInteger (this.options, 'tradesLimit', 1000);
                this.trades[symbol] = new ArrayCache (tradesLimit);
            }
            const tradesArray = this.trades[symbol];
            tradesArray.append (trade);
            symbols[symbol] = true;
        }
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            const symbol = keys[i];
            client.resolve (this.trades[symbol], this.getMessageHash ('trade', undefined, symbol));
        }
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // public trade
        //
        //    {
        //        "symbol": "PF_ETHUSD",
        //        "side": "sell",
        //        "price": 1606.7,
        //        "qty": 0.059,
        //        "ord_type": "market",
        //        "trade_id": 80025828,
        //        "timestamp": "2027-01-01T14:51:33.443408093Z"
        //    }
        //
        // order update
        //     {
        //         "instrument": "PF_DOGEUSD",
        //         "time": 1778610421471,
        //         "last_update_time": 1778610444402,
        //         "qty": 0,
        //         "filled": 10,
        //         "limit_price": 0.10912,
        //         "stop_price": 0,
        //         "type": "limit",
        //         "order_id": "a1c3803c-8f3d-4317-a085-8d06e11b1d36",
        //         "direction": 0,
        //         "reduce_only": false
        //     }
        //
        const marketId = this.safeString (trade, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (trade, 'time', this.parse8601 (this.safeString (trade, 'timestamp')));
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'trade_id'),
            'symbol': this.safeString (marketResolved, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'order': undefined,
            'type': this.safeString2 (trade, 'ord_type', 'type'),
            'side': this.safeString (trade, 'side'),
            'takerOrMaker': 'taker',
            'price': this.safeString2 (trade, 'price', 'limit_price'),
            'amount': this.safeString2 (trade, 'filled', 'qty'),
            'cost': undefined,
            'fee': {
                'rate': undefined,
                'cost': undefined,
                'currency': undefined,
            },
        }, marketResolved);
    }

    override parseWsOrderTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //    {
        //        "symbol": "BTC_USDT",
        //        "type": "LIMIT",
        //        "quantity": "1",
        //        "orderId": "32471407854219264",
        //        "tradeFee": "0",
        //        "clientOrderId": "",
        //        "accountType": "SPOT",
        //        "feeCurrency": "",
        //        "eventType": "place",
        //        "source": "API",
        //        "side": "BUY",
        //        "filledQuantity": "0",
        //        "filledAmount": "0",
        //        "matchRole": "MAKER",
        //        "state": "NEW",
        //        "tradeTime": 0,
        //        "tradeAmount": "0",
        //        "orderAmount": "0",
        //        "createTime": 1648708186922,
        //        "price": "47112.1",
        //        "tradeQty": "0",
        //        "tradePrice": "0",
        //        "tradeId": "0",
        //        "ts": 1648708187469
        //    }
        //
        const timestamp = this.safeInteger (trade, 'tradeTime');
        const marketId = this.safeString (trade, 'symbol');
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'tradeId'),
            'symbol': this.safeSymbol (marketId, market),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'order': this.safeString (trade, 'orderId'),
            'type': this.safeStringLower (trade, 'type'),
            'side': this.safeString (trade, 'side'),
            'takerOrMaker': this.safeString (trade, 'matchRole'),
            'price': this.safeString2 (trade, 'price', 'limit_price'),
            'amount': this.safeString (trade, 'tradeAmount'), // ? tradeQty?
            'cost': undefined,
            'fee': {
                'rate': undefined,
                'cost': this.safeString (trade, 'tradeFee'),
                'currency': this.safeString (trade, 'feeCurrency'),
            },
        }, market);
    }

    handleOrder (client: Client, message: Dict): Dict {
        //
        //  update (verbose)
        //
        //    {
        //        "feed": "open_orders_verbose",
        //        "order": {
        //            "instrument": "PI_XBTUSD",
        //            "time": 1567597581495,
        //            "last_update_time": 1567597581495,
        //            "qty": 102.0,
        //            "filled": 0.0,
        //            "limit_price": 10601.0,
        //            "stop_price": 0.0,
        //            "type": "limit",
        //            "order_id": "fa9806c9-cba9-4661-9f31-8c5fd045a95d",
        //            "direction": 0,
        //            "reduce_only": false
        //        },
        //        "is_cancel": true,
        //        "reason": "post_order_failed_because_it_would_be_filled"
        //    }
        //
        // update
        //
        //    {
        //        "feed": "open_orders",
        //        "order": {
        //          "instrument": "PI_XBTUSD",
        //          "time": 1567702877410,
        //          "last_update_time": 1567702877410,
        //          "qty": 304.0,
        //          "filled": 0.0,
        //          "limit_price": 10640.0,
        //          "stop_price": 0.0,
        //          "type": "limit",
        //          "order_id": "59302619-41d2-4f0b-941f-7e7914760ad3",
        //          "direction": 1,
        //          "reduce_only": true
        //        },
        //        "is_cancel": false,
        //        "reason": "new_placed_order_by_user"
        //    }
        //    {
        //        "feed": "open_orders",
        //        "order_id": "ea8a7144-37db-449b-bb4a-b53c814a0f43",
        //        "is_cancel": true,
        //        "reason": "cancelled_by_user"
        //    }
        //
        //     {
        //         "feed": 'open_orders',
        //         "order": {
        //         "instrument": 'PF_XBTUSD',
        //         "time": 1698159920097,
        //         "last_update_time": 1699835622988,
        //         "qty": 1.1,
        //         "filled": 0,
        //         "limit_price": 20000,
        //         "stop_price": 0,
        //         "type": 'limit',
        //         "order_id": '0eaf02b0-855d-4451-a3b7-e2b3070c1fa4',
        //         "direction": 0,
        //         "reduce_only": false
        //         },
        //         "is_cancel": false,
        //         "reason": 'edited_by_user'
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit');
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const orders = this.orders;
        const orderRows: List = this.orders;
        const order = this.safeDict (message, 'order');
        if (order !== undefined) {
            const marketId = this.safeString (order, 'instrument');
            const feed = this.safeString (message, 'feed');
            let messageHash = 'orders';
            if (feed === 'open_orders_verbose') {
                messageHash = 'orders:verbose';
            }
            const symbol = this.safeSymbol (marketId);
            const orderId = this.safeString (order, 'order_id');
            const previousOrders = this.safeDict (orders.hashmap, symbol, {});
            const previousOrder = this.safeDict (previousOrders, orderId);
            const reason = this.safeString (message, 'reason');
            if ((previousOrder === undefined) || (reason === 'edited_by_user')) {
                const parsed = this.parseWsOrder (order);
                orders.append (parsed);
                client.resolve (orders, messageHash);
                client.resolve (orders, messageHash + ':' + symbol);
            } else {
                const trade = this.parseWsTrade (order);
                previousOrder['trades'] = this.safeList (previousOrder, 'trades', []);
                previousOrder['trades'].push (trade);
                previousOrder['lastTradeTimestamp'] = this.safeInteger (trade, 'timestamp');
                let totalCost: Str = '0';
                let totalAmount: Str = '0';
                const trades: Dict[] = this.safeList (previousOrder, 'trades', []);
                for (let i = 0; i < trades.length; i++) {
                    const currentTrade: Dict = trades[i];
                    totalCost = Precise.stringAdd (totalCost, this.numberToString (currentTrade['cost']));
                    totalAmount = Precise.stringAdd (totalAmount, this.numberToString (currentTrade['amount']));
                }
                if (Precise.stringGt (totalAmount, '0')) {
                    previousOrder['average'] = Precise.stringDiv (totalCost, totalAmount);
                }
                previousOrder['cost'] = totalCost;
                const stringOrderFilled = this.safeString (previousOrder, 'filled', '0');
                const totalFilled = this.safeString (order, 'filled', stringOrderFilled);
                previousOrder['filled'] = totalFilled;
                const prevAmountString = this.safeString (previousOrder, 'amount');
                const remaining = Precise.stringSub (prevAmountString, totalFilled);
                previousOrder['remaining'] = remaining;
                previousOrder['fee'] = this.safeDict (previousOrder, 'fee', {
                    'rate': undefined,
                    'cost': '0',
                    'currency': this.numberToString (this.safeString (trade['fee'], 'currency')),
                });
                const previousFee: Dict = this.safeDict (previousOrder, 'fee', {});
                if ((this.safeString (previousFee, 'cost') !== undefined) && (this.safeNumber (trade['fee'], 'cost') !== undefined)) {
                    const stringOrderCost = this.numberToString (previousFee['cost']);
                    const stringTradeCost = this.numberToString (this.safeNumber (trade['fee'], 'cost'));
                    previousFee['cost'] = Precise.stringAdd (stringOrderCost, stringTradeCost);
                    previousOrder['fee'] = previousFee;
                }
                // update the newUpdates count
                orders.append (this.safeOrder (previousOrder));
                client.resolve (orders, messageHash + ':' + symbol);
                client.resolve (orders, messageHash);
            }
        } else {
            const isCancel = this.safeBool (message, 'is_cancel', false);
            if (isCancel) {
                // Kraken documents is_cancel as "fully filled, cancelled, or
                // rejected". Derive unified status from `reason` instead of
                // mapping every removal to canceled. Preserve reason on info
                // so consumers can tell a user cancel from liquidation, etc.
                const reason = this.safeString (message, 'reason');
                let status = 'canceled';
                if (reason === 'full_fill') {
                    status = 'closed';
                }
                const feed = this.safeString (message, 'feed');
                let messageHash = 'orders';
                if (feed === 'open_orders_verbose') {
                    messageHash = 'orders:verbose';
                }
                // get order without symbol
                const cancelledOrderId = this.safeString (message, 'order_id');
                for (let i = 0; i < orderRows.length; i++) {
                    const currentOrder = orderRows[i];
                    const currentOrderId = this.safeString (currentOrder, 'id');
                    if (currentOrderId === cancelledOrderId) {
                        const info = this.extend (this.safeDict (currentOrder, 'info', {}), {
                            'reason': reason,
                        });
                        orders.append (this.extend (currentOrder, {
                            'status': status,
                            'info': info,
                        }));
                        client.resolve (orders, messageHash);
                        client.resolve (orders, messageHash + ':' + this.safeString (currentOrder, 'symbol', ''));
                        break;
                    }
                }
            }
        }
        return message;
    }

    handleOrderSnapshot (client: Client, message: Dict): void {
        //
        // verbose
        //
        //    {
        //        "feed": "open_orders_verbose_snapshot",
        //        "account": "0f9c23b8-63e2-40e4-9592-6d5aa57c12ba",
        //        "orders": [
        //            {
        //                "instrument": "PI_XBTUSD",
        //                "time": 1567428848005,
        //                "last_update_time": 1567428848005,
        //                "qty": 100.0,
        //                "filled": 0.0,
        //                "limit_price": 8500.0,
        //                "stop_price": 0.0,
        //                "type": "limit",
        //                "order_id": "566942c8-a3b5-4184-a451-622b09493129",
        //                "direction": 0,
        //                "reduce_only": false
        //            },
        //            ...
        //        ]
        //    }
        //
        // regular
        //
        //    {
        //        "feed": "open_orders_snapshot",
        //        "account": "e258dba9-4dd4-4da5-bfef-75beb91c098e",
        //        "orders": [
        //            {
        //                "instrument": "PI_XBTUSD",
        //                "time": 1612275024153,
        //                "last_update_time": 1612275024153,
        //                "qty": 1000,
        //                "filled": 0,
        //                "limit_price": 34900,
        //                "stop_price": 13789,
        //                "type": "stop",
        //                "order_id": "723ba95f-13b7-418b-8fcf-ab7ba6620555",
        //                "direction": 1,
        //                "reduce_only": false,
        //                "triggerSignal": "last"
        //            },
        //            ...
        //        ]
        //    }
        const orders: Dict[] = this.safeList (message, 'orders', []);
        // reuse the existing cache: replacing it would orphan consumers holding
        // a reference to the old one across a reconnect snapshot
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit');
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const feed = this.safeString (message, 'feed');
        let messageHash = 'orders';
        if (feed === 'open_orders_verbose_snapshot') {
            messageHash = 'orders:verbose';
        }
        const symbols: Dict = {};
        const cachedOrders = this.orders;
        const snapshotIds: Dict = {};
        for (let i = 0; i < orders.length; i++) {
            const order = orders[i];
            const parsed = this.parseWsOrder (order);
            const symbol = parsed['symbol'];
            if (symbol !== undefined) {
                symbols[symbol] = true;
            }
            const parsedId = parsed['id'];
            if (parsedId !== undefined) {
                snapshotIds[parsedId] = true;
            }
            cachedOrders.append (parsed);
        }
        // reconcile the reused cache with the snapshot: the snapshot lists every
        // currently open order, so an order cached as open but missing from it is
        // no longer open on the venue - it filled or was cancelled while we were
        // disconnected. the snapshot does not say which, so mark it canceled
        // instead of leaving it open in the cache forever
        const cachedHashmap: Dict = cachedOrders.hashmap;
        const cachedSymbols = Object.keys (cachedHashmap);
        for (let i = 0; i < cachedSymbols.length; i++) {
            const cachedSymbol = cachedSymbols[i];
            const ordersById = this.safeDict (cachedOrders.hashmap, cachedSymbol, {});
            const cachedIds = Object.keys (ordersById);
            for (let j = 0; j < cachedIds.length; j++) {
                const cachedId = cachedIds[j];
                if (!(cachedId in snapshotIds)) {
                    const cachedOrder: Dict = this.safeDict (ordersById, cachedId, {});
                    const cachedStatus = this.safeString (cachedOrder, 'status');
                    // parseWsOrder leaves status undefined for snapshot and
                    // non-cancel updates, so undefined means open here
                    if ((cachedStatus === undefined) || (cachedStatus === 'open')) {
                        cachedOrder['status'] = 'canceled';
                        // write the updated order back through append: the cache
                        // rows are copies in the value-type runtimes (php), and
                        // append also feeds the newUpdates accounting
                        cachedOrders.append (cachedOrder);
                        symbols[cachedSymbol] = true;
                    }
                }
            }
        }
        const orderRows: List = this.orders;
        const length = orderRows.length;
        if (length > 0) {
            client.resolve (this.orders, messageHash);
            const keys = Object.keys (symbols);
            for (let i = 0; i < keys.length; i++) {
                const symbol = keys[i];
                const symbolMessageHash = messageHash + ':' + symbol;
                client.resolve (this.orders, symbolMessageHash);
            }
        }
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        //
        // update
        //
        //    {
        //        "feed": "open_orders_verbose",
        //        "order": {
        //            "instrument": "PI_XBTUSD",
        //            "time": 1567597581495,
        //            "last_update_time": 1567597581495,
        //            "qty": 102.0,
        //            "filled": 0.0,
        //            "limit_price": 10601.0,
        //            "stop_price": 0.0,
        //            "type": "limit",
        //            "order_id": "fa9806c9-cba9-4661-9f31-8c5fd045a95d",
        //            "direction": 0,
        //            "reduce_only": false
        //        },
        //        "is_cancel": true,
        //        "reason": "post_order_failed_because_it_would_be_filled"
        //    }
        //
        // snapshot
        //
        //    {
        //        "instrument": "PI_XBTUSD",
        //        "time": 1567597581495,
        //        "last_update_time": 1567597581495,
        //        "qty": 102.0,
        //        "filled": 0.0,
        //        "limit_price": 10601.0,
        //        "stop_price": 0.0,
        //        "type": "limit",
        //        "order_id": "fa9806c9-cba9-4661-9f31-8c5fd045a95d",
        //        "direction": 0,
        //        "reduce_only": false
        //    }
        //
        const isCancelled = this.safeBool (order, 'is_cancel');
        let unparsedOrder: NullableDict = order;
        let status: Str = undefined;
        if (isCancelled !== undefined) {
            unparsedOrder = this.safeDict (order, 'order');
            if (isCancelled) {
                status = 'cancelled';
            }
        }
        const marketId = this.safeString (unparsedOrder, 'instrument');
        const timestamp = this.safeString (unparsedOrder, 'time');
        const direction = this.safeInteger (unparsedOrder, 'direction');
        const side = (direction === 0) ? 'buy' : 'sell';
        return this.safeOrder ({
            'info': order,
            'symbol': this.safeSymbol (marketId, market),
            'id': this.safeString (unparsedOrder, 'order_id'),
            'clientOrderId': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'type': this.safeString (unparsedOrder, 'type'),
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': side,
            'price': this.safeString (unparsedOrder, 'limit_price'),
            'stopPrice': this.safeString (unparsedOrder, 'stop_price'),
            'triggerPrice': this.safeString (unparsedOrder, 'stop_price'),
            'amount': undefined,
            'cost': undefined,
            'average': undefined,
            'filled': this.safeString (unparsedOrder, 'filled'),
            'remaining': this.safeString (unparsedOrder, 'qty'),
            'status': status,
            'fee': {
                'rate': undefined,
                'cost': undefined,
                'currency': undefined,
            },
            'trades': undefined,
        });
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //    {
        //        "channel": "ticker",
        //        "type": "snapshot",
        //        "data": [
        //            {
        //                "symbol": "PF_XBTUSD",
        //                "timestamp": "2027-01-01T14:51:31.000037988Z",
        //                "volume": 6439.5742,
        //                "volume_quote": 318362087.5545,
        //                "suspended": false,
        //                "bid": 48876,
        //                "ask": 48877,
        //                "last": 48877,
        //                "low": 48472,
        //                "high": 50755,
        //                "open": 50556,
        //                "mark": 48871.19068300118,
        //                "premium": 0.000184,
        //                "bid_qty": 0.1241,
        //                "ask_qty": 0.0464,
        //                "vwap": 49438.37553024857,
        //                "change": -1679,
        //                "change_pct": -3.3200,
        //                "open_interest": 2417.8582,
        //                "funding_rate": 0.058554039300566843,
        //                "funding_rate_prediction": -0.073729097988,
        //                "relative_funding_rate": 0.000001183608333333,
        //                "relative_funding_rate_prediction": -0.000001508325,
        //                "trades": 131034,
        //                "next_funding_rate_time": "2027-01-01T15:00:00.000000000Z"
        //            }
        //        ]
        //    }
        //
        // the exchange has one ticker channel, it feeds watchTickers and watchBidsAsks
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const ticker = this.parseWsTicker (this.safeDict (data, i, {}));
            const symbol = this.safeString (ticker, 'symbol', '');
            this.tickers[symbol] = ticker;
            this.bidsasks[symbol] = ticker;
            client.resolve (ticker, this.getMessageHash ('ticker', undefined, symbol));
            client.resolve (ticker, this.getMessageHash ('bidask', undefined, symbol));
        }
    }

    parseWsTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //    {
        //        "symbol": "PF_XBTUSD",
        //        "timestamp": "2027-01-01T14:51:31.000037988Z",
        //        "volume": 6439.5742,
        //        "volume_quote": 318362087.5545,
        //        "suspended": false,
        //        "bid": 48876,
        //        "ask": 48877,
        //        "last": 48877,
        //        "low": 48472,
        //        "high": 50755,
        //        "open": 50556,
        //        "mark": 48871.19068300118,
        //        "premium": 0.000184,
        //        "bid_qty": 0.1241,
        //        "ask_qty": 0.0464,
        //        "vwap": 49438.37553024857,
        //        "change": -1679,
        //        "change_pct": -3.3200,
        //        "open_interest": 2417.8582,
        //        "funding_rate": 0.058554039300566843,
        //        "funding_rate_prediction": -0.073729097988,
        //        "relative_funding_rate": 0.000001183608333333,
        //        "relative_funding_rate_prediction": -0.000001508325,
        //        "trades": 131034,
        //        "next_funding_rate_time": "2027-01-01T15:00:00.000000000Z"
        //    }
        //
        // bid and ask are omitted when that side of the book is empty
        //
        const marketId = this.safeString (ticker, 'symbol');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = marketResolved['symbol'];
        const timestamp = this.parse8601 (this.safeString (ticker, 'timestamp'));
        const last = this.safeString (ticker, 'last');
        return this.safeTicker ({
            'info': ticker,
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': this.safeString (ticker, 'high'),
            'low': this.safeString (ticker, 'low'),
            'bid': this.safeString (ticker, 'bid'),
            'bidVolume': this.safeString (ticker, 'bid_qty'),
            'ask': this.safeString (ticker, 'ask'),
            'askVolume': this.safeString (ticker, 'ask_qty'),
            'vwap': this.safeString (ticker, 'vwap'),
            'open': this.safeString (ticker, 'open'),
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': this.safeString (ticker, 'change'),
            'percentage': this.safeString (ticker, 'change_pct'),
            'average': undefined,
            'baseVolume': this.safeString (ticker, 'volume'),
            'quoteVolume': this.safeString (ticker, 'volume_quote'),
            'markPrice': this.safeString (ticker, 'mark'),
            'indexPrice': undefined,
        });
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // snapshot
        //
        //    {
        //        "channel": "book",
        //        "type": "snapshot",
        //        "data": [
        //            {
        //                "symbol": "PF_SOLUSD",
        //                "bids": [ { "price": 60.47, "qty": 123.07 }, ... ],
        //                "asks": [ { "price": 60.48, "qty": 435.50 }, ... ],
        //                "checksum": 2132972360,
        //                "timestamp": "2027-01-01T14:51:32.013128466Z"
        //            }
        //        ]
        //    }
        //
        // update, a qty of 0 removes the level
        //
        //    {
        //        "channel": "book",
        //        "type": "update",
        //        "data": [
        //            {
        //                "symbol": "PF_SOLUSD",
        //                "checksum": 1499460989,
        //                "timestamp": "2027-01-01T14:51:32.395368093Z",
        //                "bids": [ { "price": 60.47, "qty": 33.07 } ],
        //                "asks": []
        //            }
        //        ]
        //    }
        //
        const type = this.safeString (message, 'type');
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const entry = this.safeDict (data, i, {});
            const symbol = this.safeSymbol (this.safeString (entry, 'symbol'));
            const messageHash = this.getMessageHash ('orderbook', undefined, symbol);
            const timestamp = this.parse8601 (this.safeString (entry, 'timestamp'));
            if (type === 'snapshot') {
                const subscription = this.safeDict (client.subscriptions, messageHash, {});
                const limit = this.safeInteger (subscription, 'limit');
                const depths = this.safeDict (this.options, 'wsOrderBookDepths', {});
                const storedDepth = this.safeInteger (depths, symbol);
                if (!(symbol in this.orderbooks) || (storedDepth !== limit)) {
                    // the depth is fixed when a book is built, a re-subscription with another one needs a new book
                    this.orderbooks[symbol] = this.orderBook ({}, limit);
                    depths[symbol] = limit;
                    this.options['wsOrderBookDepths'] = depths;
                }
                const snapshot = this.parseOrderBook (entry, symbol, timestamp, 'bids', 'asks', 'price', 'qty');
                const book = this.orderbooks[symbol];
                book.reset (snapshot);
                client.resolve (book, messageHash);
            } else if (symbol in this.orderbooks) {
                const orderbook = this.orderbooks[symbol];
                this.customHandleDeltas (orderbook['bids'], this.safeList (entry, 'bids', []));
                this.customHandleDeltas (orderbook['asks'], this.safeList (entry, 'asks', []));
                // levels pushed out of the subscribed depth get no further updates
                orderbook.limit ();
                orderbook['timestamp'] = timestamp;
                orderbook['datetime'] = this.iso8601 (timestamp);
                client.resolve (orderbook, messageHash);
            }
        }
    }

    customHandleDeltas (bookside: OrderBookSide, deltas: List): void {
        for (let i = 0; i < deltas.length; i++) {
            const delta = this.safeDict (deltas, i);
            bookside.store (this.safeNumber (delta, 'price'), this.safeNumber (delta, 'qty'));
        }
    }

    handleBalance (client: Client, message: Dict): void {
        //
        // snapshot
        //
        //    {
        //        "feed": "balances_snapshot",
        //        "account": "4a012c31-df95-484a-9473-d51e4a0c4ae7",
        //        "holding": {
        //            "USDT": 4997.5012493753,
        //            "XBT": 0.1285407184,
        //            ...
        //        },
        //        "futures": {
        //            "F-ETH:EUR": {
        //                "name": "F-ETH:EUR",
        //                "pair": "ETH/EUR",
        //                "unit": "EUR",
        //                "portfolio_value": 0.0,
        //                "balance": 0.0,
        //                "maintenance_margin": 0.0,
        //                "initial_margin": 0.0,
        //                "available": 0.0,
        //                "unrealized_funding": 0.0,
        //                "pnl": 0.0
        //            },
        //            ...
        //        },
        //        "flex_futures": {
        //            "currencies": {
        //                "USDT": {
        //                    "quantity": 0.0,
        //                    "value": 0.0,
        //                    "collateral_value": 0.0,
        //                    "available": 0.0,
        //                    "haircut": 0.0,
        //                    "conversion_spread": 0.0
        //                },
        //                ...
        //            },
        //            "balance_value":0.0,
        //            "portfolio_value":0.0,
        //            "collateral_value":0.0,
        //            "initial_margin":0.0,
        //            "initial_margin_without_orders":0.0,
        //            "maintenance_margin":0.0,
        //            "pnl":0.0,
        //            "unrealized_funding":0.0,
        //            "total_unrealized":0.0,
        //            "total_unrealized_as_margin":0.0,
        //            "margin_equity":0.0,
        //            "available_margin":0.0
        //            "isolated":{
        //            },
        //            "cross":{
        //                "balance_value":9963.66,
        //                "portfolio_value":9963.66,
        //                "collateral_value":9963.66,
        //                "initial_margin":0.0,
        //                "initial_margin_without_orders":0.0,
        //                "maintenance_margin":0.0,
        //                "pnl":0.0,
        //                "unrealized_funding":0.0,
        //                "total_unrealized":0.0,
        //                "total_unrealized_as_margin":0.0,
        //                "margin_equity":9963.66,
        //                "available_margin":9963.66,
        //                "effective_leverage":0.0
        //            },
        //        },
        //        "timestamp":1640995200000,
        //        "seq":0
        //    }
        //
        // update
        //
        //    Holding Wallet
        //
        //    {
        //        "feed": "balances",
        //        "account": "7a641082-55c7-4411-a85f-930ec2e09617",
        //        "holding": {
        //            "USD": 5000.0
        //        },
        //        "futures": {},
        //        "timestamp": 1640995200000,
        //        "seq": 83
        //    }
        //
        //    Multi-Collateral
        //
        //    {
        //        "feed": "balances"
        //        "account": "7a641082-55c7-4411-a85f-930ec2e09617"
        //        "flex_futures": {
        //            "currencies": {
        //                "USDT": {
        //                    "quantity": 0.0,
        //                    "value": 0.0,
        //                    "collateral_value": 0.0,
        //                    "available": 0.0,
        //                    "haircut": 0.0,
        //                    "conversion_spread": 0.0
        //                },
        //                ...
        //            },
        //            "balance_value": 5000.0,
        //            "portfolio_value": 5000.0,
        //            "collateral_value": 5000.0,
        //            "initial_margin": 0.0,
        //            "initial_margin_without_orders": 0.0,
        //            "maintenance_margin": 0.0,
        //            "pnl": 0.0,
        //            "unrealized_funding": 0.0,
        //            "total_unrealized": 0.0,
        //            "total_unrealized_as_margin": 0.0,
        //            "margin_equity": 5000.0,
        //            "available_margin": 5000.0
        //        },
        //        "timestamp": 1640995200000,
        //        "seq": 1
        //    }
        //
        //    Sample Single-Collateral Balance Delta
        //
        //    {
        //        "feed": "balances",
        //        "account": "7a641082-55c7-4411-a85f-930ec2e09617",
        //        "holding": {},
        //        "futures": {
        //            "F-XBT:USD": {
        //                "name": "F-XBT:USD",
        //                "pair": "XBT/USD",
        //                "unit": "XBT",
        //                "portfolio_value": 0.1219368845,
        //                "balance": 0.1219368845,
        //                "maintenance_margin": 0.0,
        //                "initial_margin": 0.0,
        //                "available": 0.1219368845,
        //                "unrealized_funding": 0.0,
        //                "pnl": 0.0
        //            }
        //        },
        //        "timestamp": 1640995200000,
        //        "seq": 2
        //    }
        //
        // merge updates into the existing per-account balance objects instead of
        // building fresh ones: a consumer awakened by an earlier message holds a
        // reference to this.balance['cash'/'margin'/'flex'], and Client.resolve
        // is a no-op while nobody is awaiting, so a replaced object would make
        // updates landing in that window invisible to the consumer forever
        // (same class of bug as kraken issue #26773)
        const holding = this.safeDict (message, 'holding');
        const futures = this.safeDict (message, 'futures');
        const flexFutures = this.safeDict (message, 'flex_futures');
        const messageHash = 'balances';
        const timestamp = this.safeInteger (message, 'timestamp');
        if (this.balance === undefined) {
            this.balance = {};
        }
        if (holding !== undefined) {
            const holdingKeys = Object.keys (holding);                  // cashAccount
            this.balance['cash'] = this.safeDict (this.balance, 'cash', {});
            const cashBalance: Dict = this.safeDict (this.balance, 'cash', {});
            cashBalance['info'] = message;
            cashBalance['timestamp'] = timestamp;
            cashBalance['datetime'] = this.iso8601 (timestamp);
            const holdingCodes: Dict = {};
            for (let i = 0; i < holdingKeys.length; i++) {
                const key = holdingKeys[i];
                const code = this.safeCurrencyCode (key);
                const newAccount: BalanceAccount = this.account ();
                newAccount['total'] = this.safeString (holding, key);
                if (code !== undefined) {
                    holdingCodes[code] = true;
                    cashBalance[code] = newAccount;
                }
            }
            this.balance['cash'] = this.safeBalance (this.pruneStaleBalanceKeys (cashBalance, holdingCodes));
        }
        if (futures !== undefined) {
            const futuresKeys = Object.keys (futures);                  // marginAccount
            this.balance['margin'] = this.safeDict (this.balance, 'margin', {});
            const marginBalance: Dict = this.safeDict (this.balance, 'margin', {});
            marginBalance['info'] = message;
            marginBalance['timestamp'] = timestamp;
            marginBalance['datetime'] = this.iso8601 (timestamp);
            const futuresSymbols: Dict = {};
            for (let i = 0; i < futuresKeys.length; i++) {
                const key = futuresKeys[i];
                const symbol = this.safeSymbol (key);
                const newAccount: BalanceAccount = this.account ();
                const future = this.safeDict (futures, key);
                const currencyId = this.safeString (future, 'unit');
                const code = this.safeCurrencyCode (currencyId);
                newAccount['free'] = this.safeString (future, 'available');
                newAccount['used'] = this.safeString (future, 'initial_margin');
                newAccount['total'] = this.safeString (future, 'balance');
                const symbolAccounts: Dict = {};
                if ((symbol !== undefined) && (code !== undefined)) {
                    futuresSymbols[symbol] = true;
                    symbolAccounts[code] = newAccount;
                }
                marginBalance[symbol] = symbolAccounts;
            }
            this.balance['margin'] = this.safeBalance (this.pruneStaleBalanceKeys (marginBalance, futuresSymbols));
            client.resolve (this.balance['margin'], messageHash + ':futures');
        }
        if (flexFutures !== undefined) {
            const flexFutureCurrencies = this.safeDict (flexFutures, 'currencies', {});
            const flexFuturesKeys = Object.keys (flexFutureCurrencies); // multi-collateral margin account
            this.balance['flex'] = this.safeDict (this.balance, 'flex', {});
            const flexBalance: Dict = this.safeDict (this.balance, 'flex', {});
            flexBalance['info'] = message;
            flexBalance['timestamp'] = timestamp;
            flexBalance['datetime'] = this.iso8601 (timestamp);
            const flexCodes: Dict = {};
            for (let i = 0; i < flexFuturesKeys.length; i++) {
                const key = flexFuturesKeys[i];
                const flexFuture = this.safeDict (flexFutureCurrencies, key);
                const code = this.safeCurrencyCode (key);
                const newAccount: BalanceAccount = this.account ();
                newAccount['free'] = this.safeString (flexFuture, 'available');
                newAccount['used'] = this.safeString (flexFuture, 'collateral_value');
                newAccount['total'] = this.safeString (flexFuture, 'quantity');
                if (code !== undefined) {
                    flexCodes[code] = true;
                    flexBalance[code] = newAccount;
                }
            }
            this.balance['flex'] = this.safeBalance (this.pruneStaleBalanceKeys (flexBalance, flexCodes));
            client.resolve (this.balance['flex'], messageHash + ':flex_futures');
        }
        // resolve the plain hash exactly once per message, with the unified
        // balance of the account the message updated (cash first, matching the
        // legacy behaviour): a second resolve on the same hash is not portable
        // (the rust client hands the consumer the LAST resolved value)
        if (holding !== undefined) {
            client.resolve (this.balance['cash'], messageHash);
        } else if (futures !== undefined) {
            client.resolve (this.balance['margin'], messageHash);
        } else if (flexFutures !== undefined) {
            client.resolve (this.balance['flex'], messageHash);
        }
    }

    /**
     * @ignore
     * @method
     * @description removes currency/symbol keys that disappeared from a full-state balance message, keeping the cached object itself alive for consumers holding a reference to it
     * @param {object} balanceObject the cached per-account balance object, mutated in place
     * @param {object} seenKeys the currency codes / symbols present in the current message
     * @returns {object} the pruned balance object (assign it back: php passes arrays by value)
     */
    pruneStaleBalanceKeys (balanceObject: Dict, seenKeys: Dict): Dict {
        const reserved = [ 'info', 'timestamp', 'datetime', 'free', 'used', 'total', 'debt' ];
        const keys = Object.keys (balanceObject);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (!(key in seenKeys) && !this.inArray (key, reserved)) {
                delete balanceObject[key];
            }
        }
        return balanceObject;
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        //    {
        //        "feed": "fills_snapshot",
        //        "account": "DemoUser",
        //        "fills": [
        //            {
        //                "instrument": "FI_XBTUSD_200925",
        //                "time": 1600256910739,
        //                "price": 10937.5,
        //                "seq": 36,
        //                "buy": true,
        //                "qty": 5000.0,
        //                "order_id": "9e30258b-5a98-4002-968a-5b0e149bcfbf",
        //                "cli_ord_id": "8b58d9da-fcaf-4f60-91bc-9973a3eba48d", // only on update, not on snapshot
        //                "fill_id": "cad76f07-814e-4dc6-8478-7867407b6bff",
        //                "fill_type": "maker",
        //                "fee_paid": -0.00009142857,
        //                "fee_currency": "BTC",
        //                "taker_order_type": "ioc",
        //                "order_type": "limit"
        //            },
        //            ...
        //        ]
        //    }
        //
        const trades: Dict[] = this.safeList (message, 'fills', []);
        let stored = this.myTrades;
        if (stored === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            stored = new ArrayCacheBySymbolById (limit);
            this.myTrades = stored;
        }
        const tradeSymbols: Dict = {};
        for (let i = 0; i < trades.length; i++) {
            const trade = trades[i];
            const parsedTrade = this.parseWsMyTrade (trade);
            const tradeSymbol = parsedTrade['symbol'];
            if (tradeSymbol !== undefined) {
                tradeSymbols[tradeSymbol] = true;
            }
            stored.append (parsedTrade);
        }
        const tradeSymbolKeys = Object.keys (tradeSymbols);
        for (let i = 0; i < tradeSymbolKeys.length; i++) {
            const symbol = tradeSymbolKeys[i];
            const messageHash = 'myTrades:' + symbol;
            client.resolve (stored, messageHash);
        }
        client.resolve (stored, 'myTrades');
    }

    parseWsMyTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //    {
        //        "instrument": "FI_XBTUSD_200925",
        //        "time": 1600256910739,
        //        "price": 10937.5,
        //        "seq": 36,
        //        "buy": true,
        //        "qty": 5000.0,
        //        "order_id": "9e30258b-5a98-4002-968a-5b0e149bcfbf",
        //        "cli_ord_id": "8b58d9da-fcaf-4f60-91bc-9973a3eba48d", // only on update, not on snapshot
        //        "fill_id": "cad76f07-814e-4dc6-8478-7867407b6bff",
        //        "fill_type": "maker",
        //        "fee_paid": -0.00009142857,
        //        "fee_currency": "BTC",
        //        "taker_order_type": "ioc",
        //        "order_type": "limit"
        //    }
        //
        const timestamp = this.safeInteger (trade, 'time');
        const marketId = this.safeString (trade, 'instrument');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const isBuy = this.safeBool (trade, 'buy', false);
        const feeCurrencyId = this.safeString (trade, 'fee_currency');
        const side = isBuy ? 'buy' : 'sell';
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'fill_id'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeString (marketResolved, 'symbol'),
            'order': this.safeString (trade, 'order_id'),
            'type': this.safeString (trade, 'type'),
            'side': side,
            'takerOrMaker': this.safeString (trade, 'fill_type'),
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString (trade, 'qty'),
            'cost': undefined,
            'fee': {
                'currency': this.safeCurrencyCode (feeCurrencyId),
                'cost': this.safeString (trade, 'fee_paid'),
                'rate': undefined,
            },
        });
    }

    async watchMultiHelper (unifiedName: string, channelName: string, symbols: Strings, subscriptionArgs: Dict, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url = this.safeString (this.urls['api']['ws'], 'public');
        if (url === undefined) {
            throw new NotSupported (this.id + ' public websocket streams are not available in sandbox mode');
        }
        // symbols are required
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false, true, false);
        // a second subscription to a channel is rejected, so watchBidsAsks shares the one of watchTickers
        const subscriptionName = (unifiedName === 'bidask') ? 'ticker' : unifiedName;
        const messageHashes: string[] = [];
        const subscribeHashes: string[] = [];
        const rawSubs: Str[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const market = this.market (symbolsNormalized[i]);
            const subscribeHash = this.getMessageHash (subscriptionName, undefined, market['symbol']);
            messageHashes.push (this.getMessageHash (unifiedName, undefined, market['symbol']));
            subscribeHashes.push (subscribeHash);
            if (!this.subscriptionExistsForHash (url, subscribeHash)) {
                rawSubs.push (market['id']);
            }
        }
        const requestId = this.requestId ();
        const request: Dict = {
            'method': 'subscribe',
            'params': this.extend ({
                'channel': channelName,
                'asset_class': 'derivatives',
                'symbol': rawSubs,
            }, params),
            'req_id': requestId,
        };
        const subscription = this.extend ({ 'id': requestId }, subscriptionArgs);
        return await this.watchMultiple (url, messageHashes, request, subscribeHashes, subscription);
    }

    requestId (): int {
        this.lockId ();
        const reqid = this.sum (this.safeInteger (this.options, 'reqid', 0), 1);
        this.options['reqid'] = reqid;
        this.unlockId ();
        return reqid;
    }

    subscriptionExistsForHash (url: string, hash: string): boolean {
        const client = this.client (url);
        return (hash in client.subscriptions);
    }

    getMessageHash (unifiedElementName: string, subChannelName: Str = undefined, symbol: Str = undefined): string {
        // unifiedElementName can be : orderbook, trade, ticker, bidask ...
        // subChannelName only applies to channel that needs specific variation (i.e. depth_50, depth_100..) to be selected
        const withSymbol = symbol !== undefined;
        let messageHash = unifiedElementName;
        if (!withSymbol) {
            messageHash += 's';
        } else {
            messageHash += ':' + symbol;
        }
        if (subChannelName !== undefined) {
            messageHash += '#' + subChannelName;
        }
        return messageHash;
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //    {
        //        event: 'alert',
        //        message: 'Failed to subscribe to authenticated feed'
        //    }
        //    {
        //        event: 'alert',
        //        message: 'Already subscribed to feed, re-requesting'
        //    }
        //
        const errMsg = this.safeString (message, 'message', '');
        // Benign "already subscribed" notice: the original subscription is still
        // active and delivering data on this socket. The generic client.reject
        // below rejects every pending future on the connection, so a stray
        // re-subscribe warning would kill unrelated in-flight watch* calls —
        // mirrors the bitmart 90008 fix.
        if (errMsg.indexOf ('Already subscribed') >= 0) {
            return false;
        }
        try {
            throw new ExchangeError (this.id + ' ' + errMsg);
        } catch (error) {
            client.reject (error);
            return false;
        }
    }

    handleSubscribe (client: Client, message: Dict): void {
        //
        //    {
        //        "error": "Unknown symbol: PF_NOPE",
        //        "method": "subscribe",
        //        "req_id": 1,
        //        "result": { "channel": "ticker", "symbol": "PF_NOPE" },
        //        "success": false,
        //        "time_in": "2027-01-01T14:51:31.731731Z",
        //        "time_out": "2027-01-01T14:51:31.731833Z"
        //    }
        //
        // an invalid parameter fails the whole request, the response has no symbol then
        //
        //    {
        //        "error": "Unknown 'params' key: foo",
        //        "method": "subscribe",
        //        "req_id": 1,
        //        "success": false,
        //        "time_in": "2027-01-01T14:51:31.731917Z",
        //        "time_out": "2027-01-01T14:51:31.731926Z"
        //    }
        //
        const errorMessage = this.safeString (message, 'error');
        if ((errorMessage === undefined) || (errorMessage.indexOf ('Already subscribed') >= 0)) {
            return;
        }
        const result = this.safeDict (message, 'result', {});
        const marketId = this.safeString (result, 'symbol');
        const requestId = this.safeInteger (message, 'req_id');
        const subscribeHashes = Object.keys (client.subscriptions);
        for (let i = 0; i < subscribeHashes.length; i++) {
            const subscribeHash = subscribeHashes[i];
            const subscription = this.safeDict (client.subscriptions, subscribeHash, {});
            const sameRequest = this.safeInteger (subscription, 'id') === requestId;
            const sameSymbol = (marketId === undefined) || subscribeHash.endsWith (':' + this.safeSymbol (marketId));
            if (sameRequest && sameSymbol) {
                delete client.subscriptions[subscribeHash];
                const messageHashes = [ subscribeHash, subscribeHash.replace ('ticker:', 'bidask:') ];
                for (let j = 0; j < messageHashes.length; j++) {
                    const messageHash = messageHashes[j];
                    if (messageHash in client.futures) {
                        if (errorMessage.indexOf ('Unknown symbol') >= 0) {
                            client.reject (new BadSymbol (this.id + ' ' + errorMessage), messageHash);
                        } else {
                            client.reject (new ExchangeError (this.id + ' ' + errorMessage), messageHash);
                        }
                    }
                }
            }
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        const channel = this.safeString (message, 'channel');
        if (channel === 'ticker') {
            this.handleTicker (client, message);
            return;
        } else if (channel === 'trade') {
            this.handleTrade (client, message);
            return;
        } else if (channel === 'book') {
            this.handleOrderBook (client, message);
            return;
        }
        if (this.safeString (message, 'method') === 'subscribe') {
            this.handleSubscribe (client, message);
            return;
        }
        const event = this.safeString (message, 'event');
        if (event === 'challenge') {
            this.handleAuthenticate (client, message);
        } else if (event === 'alert') {
            this.handleErrorMessage (client, message);
        } else if (event === 'pong') {
            client.lastPong = this.milliseconds ();
        } else if (event === undefined) {
            const feed = this.safeString (message, 'feed');
            const methods: Dict = {
                // 'heartbeat': this.handleStatus,
                'open_orders_verbose': this.handleOrder,
                'open_orders_verbose_snapshot': this.handleOrderSnapshot,
                'fills': this.handleMyTrades,
                'fills_snapshot': this.handleMyTrades,
                'open_orders': this.handleOrder,
                'open_orders_snapshot': this.handleOrderSnapshot,
                'balances': this.handleBalance,
                'balances_snapshot': this.handleBalance,
                'open_positions': this.handlePositions,
            };
            if ((feed !== undefined) && (feed in methods)) {
                const method = methods[feed];
                method.call (this, client, message);
            }
        }
    }

    handleAuthenticate (client: Client, message: Dict): void {
        /**
         * @ignore
         * @method
         * @see https://docs.kraken.com/exchange/api-reference/futures-websocket/challenge
         */
        //
        //    {
        //        "event": "challenge",
        //        "message": "226aee50-88fc-4618-a42a-34f7709570b2"
        //    }
        //
        const event = this.safeString (message, 'event');
        const messageHash = 'challenge';
        if (event !== 'error') {
            const challenge = this.safeString (message, 'message', '');
            const hashedChallenge = this.hash (this.encode (challenge), sha256, 'binary');
            const base64Secret = this.base64ToBinary (this.secret);
            const signature = this.hmac (hashedChallenge, base64Secret, sha512, 'base64');
            this.options['challenge'] = challenge;
            this.options['signedChallenge'] = signature;
            if (messageHash in client.futures) {
                const future = client.futures[messageHash];
                future.resolve (true);
            }
        } else {
            const error = new AuthenticationError (this.id + ' ' + this.json (message));
            client.reject (error, messageHash);
            if (this.safeBool (client.subscriptions, messageHash) !== undefined) {
                delete client.subscriptions[messageHash];
            }
        }
    }
}
