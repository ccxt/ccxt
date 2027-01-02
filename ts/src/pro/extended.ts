// ----------------------------------------------------------------------------

import extendedRest from '../extended.js';
import { ExchangeError, InvalidNonce } from '../base/errors.js';
import type { ADLEvent, BalanceAccount, Balances, Dict, FundingRate, Int, Market, NullableDict, OHLCV, Order, OrderBook, Position, Str, Strings, Ticker, Trade } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide, ArrayCacheByTimestamp } from '../base/ws/Cache.js';

// ----------------------------------------------------------------------------

export default class extended extends extendedRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchFundingRate': true,
                'watchOHLCV': true,
                'watchOrderBook': true,
                'watchIndexPrice': true,
                'watchMarkPrice': true,
                'watchTrades': true,
                'watchADLEvent': true,
                'watchADLEvents': true,
                'watchMyADLEvent': true,
                'watchMyADLEvents': true,
                'watchBalance': true,
                'watchMyTrades': true,
                'watchOrders': true,
                'watchPositions': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://api.starknet.extended.exchange/stream.extended.exchange/v1',
                },
                'test': {
                    'ws': 'wss://api.starknet.sepolia.extended.exchange/stream.extended.exchange/v1',
                },
            },
            'options': {
                'ws': {
                    'options': {
                        'headers': {
                            'User-Agent': this.userAgents['chrome'],
                        },
                    },
                },
            },
        });
    }

    /**
     * @method
     * @name extended#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://api.docs.extended.exchange/#order-book-stream
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.depth] set to '1' to receive best bid and ask snapshots only
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'orderbook:' + symbolValue;
        const query = this.urlencode (params);
        let url = (this.urls['api']['ws'] as string) + '/orderbooks/' + this.safeString (market, 'id', '');
        if (query.length > 0) {
            url += '?' + query;
        }
        const orderbook = await this.watch (url, messageHash, undefined, messageHash, {
            'symbol': symbolValue,
            'limit': limit,
        });
        return orderbook.limit ();
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "ts": 1701563440000,
        //         "type": "SNAPSHOT",
        //         "data": {
        //             "m": "BTC-USD",
        //             "b": [
        //                 { "p": "25670", "q": "0.1" }
        //             ],
        //             "a": [
        //                 { "p": "25770", "q": "0.1" }
        //             ]
        //         },
        //         "seq": 1
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 'm');
        const market = this.safeMarket (marketId);
        const symbol = market['symbol'];
        const messageHash = 'orderbook:' + symbol;
        const timestamp = this.safeInteger (message, 'ts');
        const nonce = this.safeInteger (message, 'seq');
        const type = this.safeString (message, 'type', this.safeString (data, 't'));
        if (!(symbol in this.orderbooks)) {
            const defaultLimit = this.safeInteger (this.options, 'watchOrderBookLimit', 1000);
            const subscription = this.safeDict (client.subscriptions, messageHash, {});
            const limit = this.safeInteger (subscription, 'limit', defaultLimit);
            this.orderbooks[symbol] = this.orderBook ({}, limit);
        }
        const orderbook: Dict = this.orderbooks[symbol];
        if (type === 'SNAPSHOT') {
            const snapshot = this.parseOrderBook (data, symbol, timestamp, 'b', 'a', 'p', 'q');
            snapshot['nonce'] = nonce;
            (orderbook as WsOrderBook).reset (snapshot);
            client.resolve (orderbook, messageHash);
            return;
        }
        const previousNonce = this.safeInteger (orderbook, 'nonce');
        if ((previousNonce !== undefined) && (nonce !== previousNonce + 1)) {
            delete client.subscriptions[messageHash];
            delete this.orderbooks[symbol];
            const error = new InvalidNonce (this.id + ' watchOrderBook received invalid nonce');
            client.reject (error, messageHash);
            return;
        }
        this.handleDeltas (orderbook['bids'], this.safeList (data, 'b', []));
        this.handleDeltas (orderbook['asks'], this.safeList (data, 'a', []));
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
        orderbook['nonce'] = nonce;
        client.resolve (orderbook, messageHash);
    }

    override handleDelta (bookside: OrderBookSide, delta: Dict): void {
        const price = this.safeFloat (delta, 'p');
        const amount = this.safeFloat2 (delta, 'c', 'q');
        bookside.store (price, amount);
    }

    override handleDeltas (bookside: OrderBookSide, deltas: Dict[]): void {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta (bookside, deltas[i]);
        }
    }

    async watchPrivate (messageHash: string, subscription: NullableDict = undefined): Promise<unknown> {
        this.checkRequiredCredentials ();
        const url = (this.urls['api']['ws'] as string) + '/account';
        if ((this.clients === undefined) || !(url in this.clients)) {
            const defaultOptions = {
                'ws': {
                    'options': {
                        'headers': {},
                    },
                },
            };
            this.extendExchangeOptions (defaultOptions);
            const originalOptions = this.safeDict (this.options['ws'], 'options');
            const originalHeaders = this.safeDict (originalOptions, 'headers', {});
            this.options['ws'] = this.extend (this.safeDict (this.options, 'ws', {}), {
                'options': this.extend (this.extend ({}, originalOptions), {
                    'headers': this.extend (this.extend ({
                        'User-Agent': this.userAgents['chrome'],
                    }, originalHeaders), {
                        'X-Api-Key': this.apiKey,
                    }),
                }),
            });
            this.client (url);
            this.options['ws'] = this.extend (this.safeDict (this.options, 'ws', {}), {
                'options': originalOptions,
            });
        }
        return await this.watch (url, messageHash, undefined, messageHash, subscription);
    }

    /**
     * @method
     * @name extended#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://api.docs.extended.exchange/#account-updates-stream
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'orders';
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            symbolResolved = market['symbol'];
            messageHash = 'orders:' + market['symbol'];
        }
        const orders = await this.watchPrivate (messageHash, {
            'symbol': symbolResolved,
            'limit': limit,
        }) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name extended#watchBalance
     * @description watches balance updates
     * @see https://api.docs.extended.exchange/#account-updates-stream
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        return await this.watchPrivate ('balance', params) as Balances;
    }

    handleBalance (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "BALANCE",
        //         "data": {
        //             "balance": {
        //                 "collateralName": "BTC",
        //                 "balance": "100.000000",
        //                 "equity": "20.000000",
        //                 "availableForTrade": "3.000000",
        //                 "availableForWithdrawal": "4.000000",
        //                 "updatedTime": 1699976104901
        //             },
        //             "spotBalances": [
        //                 {
        //                     "asset": "BTC",
        //                     "balance": "0.5",
        //                     "availableToWithdraw": "0.5",
        //                     "updatedAt": 1701563440
        //                 }
        //             ]
        //         },
        //         "ts": 1715885952304,
        //         "seq": 1
        //     }
        //
        // merge updates into the existing balance object instead of building a
        // fresh one: a consumer awakened by an earlier message holds a reference
        // to this.balance, and Client.resolve is a no-op while nobody is
        // awaiting, so a replaced object would make updates landing in that
        // window invisible to the consumer forever (issue #26773)
        if (this.balance === undefined) {
            this.balance = {};
        }
        const data = this.safeDict (message, 'data', {});
        this.balance['info'] = data;
        const balance = this.safeDict (data, 'balance');
        if (balance !== undefined) {
            const currencyId = this.safeString (balance, 'collateralName');
            const code = this.safeCurrencyCode (currencyId);
            if (code !== undefined) {
                const account: BalanceAccount = this.account ();
                account['free'] = this.safeString (balance, 'availableForWithdrawal');
                account['total'] = this.safeString (balance, 'balance');
                this.balance[code] = account;
            }
        }
        const spotBalances = this.safeList (data, 'spotBalances', []);
        for (let i = 0; i < spotBalances.length; i++) {
            const spotBalance = this.safeDict (spotBalances, i, {});
            const currencyId = this.safeString (spotBalance, 'asset');
            const code = this.safeCurrencyCode (currencyId);
            if (code !== undefined) {
                const account: BalanceAccount = this.account ();
                account['free'] = this.safeString (spotBalance, 'availableToWithdraw');
                account['total'] = this.safeString (spotBalance, 'balance');
                this.balance[code] = account;
            }
        }
        const timestamp = this.safeInteger (message, 'ts');
        this.balance['timestamp'] = timestamp;
        this.balance['datetime'] = this.iso8601 (timestamp);
        this.balance = this.safeBalance (this.balance);
        client.resolve (this.balance, 'balance');
    }

    /**
     * @method
     * @name extended#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://api.docs.extended.exchange/#account-updates-stream
     * @param {string} [symbol] unified market symbol of the trades
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'myTrades';
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            symbolResolved = market['symbol'];
            messageHash = 'myTrades:' + market['symbol'];
        }
        const trades = await this.watchPrivate (messageHash, {
            'symbol': symbolResolved,
            'limit': limit,
        }) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name extended#watchMyADLEvents
     * @description watches account auto-deleveraging executions
     * @see https://api.docs.extended.exchange/#account-updates-stream
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of ADL event structures
     */
    override async watchMyADLEvents (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const symbolResolved = (symbol === undefined) ? undefined : this.symbol (symbol);
        const messageHash = (symbolResolved === undefined) ? 'myADLEvents' : 'myADLEvents:' + symbolResolved;
        const events = await this.watchPrivate (messageHash, this.extend (params, { 'symbol': symbolResolved })) as ADLEvent[];
        return this.filterBySymbolSinceLimit (events, symbolResolved, since, limit, true);
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "TRADE",
        //         "data": {
        //             "trades": [
        //                 {
        //                     "id": 1784963886257016832,
        //                     "accountId": 3017,
        //                     "market": "BTC-USD",
        //                     "orderId": 9223372036854775808,
        //                     "externalOrderId": "ext-1",
        //                     "side": "BUY",
        //                     "price": "58853.4000000000000000",
        //                     "qty": "0.0900000000000000",
        //                     "value": "5296.8060000000000000",
        //                     "fee": "0.0000000000000000",
        //                     "tradeType": "DELEVERAGE",
        //                     "createdTime": 1701563440000,
        //                     "isTaker": true
        //                 }
        //             ]
        //         },
        //         "ts": 1715886400000,
        //         "seq": 1
        //     }
        //
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const stored = this.myTrades;
        const data = this.safeDict (message, 'data', {});
        const rawTrades = this.safeList (data, 'trades', []);
        const symbols: Dict = {};
        const first = this.safeDict (rawTrades, 0);
        if (first === undefined) {
            return;
        }
        const events: ADLEvent[] = [];
        for (let i = 0; i < rawTrades.length; i++) {
            const raw = this.safeDict (rawTrades, i, {});
            const trade = this.parseTrade (raw);
            if (this.safeString (raw, 'tradeType') === 'DELEVERAGE') {
                events.push (this.parseADLTrade (trade));
            }
            const symbol = trade['symbol'];
            symbols[symbol as string] = true;
            stored.append (trade);
        }
        this.handleADLEvents (client, events, true);
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const messageHash = 'myTrades:' + key;
            client.resolve (stored, messageHash);
        }
        client.resolve (stored, 'myTrades');
        const subscriptionsByHash: Dict = client.subscriptions;
        const subscriptions = Object.keys (subscriptionsByHash);
        for (let i = 0; i < subscriptions.length; i++) {
            const messageHash = subscriptions[i];
            if (messageHash.indexOf ('myTrades:') === 0) {
                client.resolve (stored, messageHash);
            }
        }
    }

    /**
     * @method
     * @name extended#watchPositions
     * @description watches information on multiple positions
     * @see https://api.docs.extended.exchange/#account-updates-stream
     * @param {string[]} [symbols] unified market symbols
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum number of position structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async watchPositions (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        let messageHash = 'positions';
        if (symbolsNormalized !== undefined) {
            messageHash += '::' + symbolsNormalized.join (',');
        }
        const positions = await this.watchPrivate (messageHash, {
            'symbols': symbolsNormalized,
            'limit': limit,
        }) as Position[];
        if (this.newUpdates) {
            return positions;
        }
        return this.filterBySymbolsSinceLimit (this.positions, symbolsNormalized, since, limit, true);
    }

    handlePositions (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "POSITION",
        //         "data": {
        //             "positions": [
        //                 {
        //                     "id": 1,
        //                     "accountId": 1,
        //                     "market": "BTC-USD",
        //                     "side": "LONG",
        //                     "leverage": "10",
        //                     "size": "0.1",
        //                     "value": "4000",
        //                     "openPrice": "39000",
        //                     "markPrice": "40000",
        //                     "updatedAt": 1701563440000
        //                 }
        //             ]
        //         },
        //         "ts": 1715886400000,
        //         "seq": 1
        //     }
        //
        if (this.positions === undefined) {
            this.positions = new ArrayCacheBySymbolBySide ();
        }
        const stored = this.positions;
        const data = this.safeDict (message, 'data', {});
        const rawPositions: Dict[] = this.safeList (data, 'positions', []);
        const newPositions: Position[] = [];
        const first = this.safeDict (rawPositions, 0);
        if (first === undefined) {
            return;
        }
        for (let i = 0; i < rawPositions.length; i++) {
            const marketId = this.safeString (rawPositions[i], 'market');
            if (marketId === undefined) {
                continue;
            }
            const position = this.parsePosition (this.safeDict (rawPositions, i, {}));
            newPositions.push (position);
            stored.append (position);
        }
        const messageHashes: string[] = this.findMessageHashes (client, 'positions::');
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            const parts = messageHash.split ('::');
            const symbolsString = parts[1];
            const symbols = symbolsString.split (',');
            const filtered = this.filterByArray (newPositions, 'symbol', symbols, false);
            if (!this.isEmpty (filtered)) {
                client.resolve (filtered, messageHash);
            }
        }
        client.resolve (newPositions, 'positions');
    }

    handleOrders (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "ORDER",
        //         "data": {
        //             "orders": [
        //                 {
        //                     "id": 1791181340771614723,
        //                     "accountId": 1791181340771614721,
        //                     "externalId": "-1771812132822291885",
        //                     "market": "BTC-USD",
        //                     "type": "LIMIT",
        //                     "side": "BUY",
        //                     "status": "NEW",
        //                     "price": "12400.000000",
        //                     "averagePrice": "13140.000000",
        //                     "qty": "10.000000",
        //                     "filledQty": "3.513000",
        //                     "payedFee": "0.513000",
        //                     "reduceOnly": true,
        //                     "postOnly": false,
        //                     "createdTime": 1715885888571,
        //                     "updatedTime": 1715885888571,
        //                     "expireTime": 1715885888571
        //                 }
        //             ]
        //         },
        //         "ts": 1715885884837,
        //         "seq": 1
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const orders = this.orders;
        const data = this.safeDict (message, 'data', {});
        const rawOrders = this.safeList (data, 'orders', []);
        const symbols: Dict = {};
        const first = this.safeDict (rawOrders, 0);
        if (first === undefined) {
            return;
        }
        for (let i = 0; i < rawOrders.length; i++) {
            const order = this.parseOrder (this.safeDict (rawOrders, i, {}));
            const symbol = order['symbol'];
            symbols[symbol as string] = true;
            orders.append (order);
        }
        const keys = Object.keys (symbols);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const messageHash = 'orders:' + key;
            client.resolve (orders, messageHash);
        }
        client.resolve (orders, 'orders');
        const subscriptionsByHash: Dict = client.subscriptions;
        const subscriptions = Object.keys (subscriptionsByHash);
        for (let i = 0; i < subscriptions.length; i++) {
            const messageHash = subscriptions[i];
            if (messageHash.indexOf ('orders:') === 0) {
                client.resolve (orders, messageHash);
            }
        }
    }

    /**
     * @method
     * @name extended#watchFundingRate
     * @description watch the current funding rate
     * @see https://api.docs.extended.exchange/#funding-rates-stream
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async watchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'fundingRate:' + symbolValue;
        const query = this.urlencode (params);
        let url = (this.urls['api']['ws'] as string) + '/funding/' + this.safeString (market, 'id', '');
        if (query.length > 0) {
            url += '?' + query;
        }
        return await this.watch (url, messageHash, undefined, messageHash, {
            'symbol': symbolValue,
            'messageHash': messageHash,
        });
    }

    handleFundingRate (client: Client, message: Dict): void {
        //
        //     {
        //         "ts": 1701563440000,
        //         "data": {
        //             "m": "BTC-USD",
        //             "T": 1701563440000,
        //             "f": "0.001"
        //         },
        //         "seq": 2
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const fundingRate = this.parseWsFundingRate (data, undefined, message);
        const symbol = this.safeString (fundingRate, 'symbol', '');
        this.fundingRates[symbol] = fundingRate;
        const messageHash = 'fundingRate:' + symbol;
        client.resolve (fundingRate, messageHash);
    }

    parseWsFundingRate (fundingRate: Dict, market: Market = undefined, message: NullableDict = undefined): FundingRate {
        const marketId = this.safeString (fundingRate, 'm');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (message, 'ts');
        const fundingTimestamp = this.safeInteger (fundingRate, 'T');
        return {
            'info': fundingRate,
            'symbol': marketResolved['symbol'],
            'markPrice': undefined,
            'indexPrice': undefined,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'fundingRate': this.safeNumber (fundingRate, 'f'),
            'fundingTimestamp': fundingTimestamp,
            'fundingDatetime': this.iso8601 (fundingTimestamp),
            'nextFundingRate': undefined,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': undefined,
        } as FundingRate;
    }

    /**
     * @method
     * @name extended#watchMarkPrice
     * @description watches a mark price for a specific market
     * @see https://api.docs.extended.exchange/#mark-price-stream
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchMarkPrice (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'markPrice:' + symbolValue;
        const query = this.urlencode (params);
        let url = (this.urls['api']['ws'] as string) + '/prices/mark/' + this.safeString (market, 'id', '');
        if (query.length > 0) {
            url += '?' + query;
        }
        return await this.watch (url, messageHash, undefined, messageHash, {
            'name': 'markPrice',
            'symbol': symbolValue,
            'messageHash': messageHash,
        });
    }

    handleMarkPrice (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "MP",
        //         "data": {
        //             "m": "BTC-USD",
        //             "p": "80988.400408625006",
        //             "ts": 0
        //         },
        //         "ts": 1778641421485,
        //         "seq": 1
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 'm');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        let timestamp = this.safeInteger (data, 'ts');
        if ((timestamp === undefined) || (timestamp === 0)) {
            timestamp = this.safeInteger (message, 'ts');
        }
        const ticker = this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'markPrice': this.safeString (data, 'p'),
            'info': message,
        }, market);
        this.tickers[symbol] = ticker;
        const messageHash = 'markPrice:' + symbol;
        client.resolve (ticker, messageHash);
    }

    /**
     * @method
     * @name extended#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://api.docs.extended.exchange/#trades-stream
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
        const symbolValue: string = market['symbol'];
        const messageHash = 'trades:' + symbolValue;
        const query = this.urlencode (params);
        let url = (this.urls['api']['ws'] as string) + '/publicTrades/' + this.safeString (market, 'id', '');
        if (query.length > 0) {
            url += '?' + query;
        }
        const trades: ArrayCache = await this.watch (url, messageHash, undefined, messageHash, {
            'symbol': symbolValue,
            'limit': limit,
        });
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name extended#watchADLEvents
     * @description watches public auto-deleveraging executions
     * @see https://api.docs.extended.exchange/#trades-stream
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of ADL event structures
     */
    override async watchADLEvents (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const query = this.urlencode (params);
        const marketId = this.safeString (market, 'id', '');
        let url = (this.urls['api']['ws'] as string) + '/publicTrades/' + marketId;
        if (query.length > 0) {
            url += '?' + query;
        }
        const events = await this.watch (url, 'adlEvents:' + market['symbol'], undefined, 'trades:' + market['symbol'], {
            'symbol': market['symbol'],
            'limit': limit,
        }) as ADLEvent[];
        //
        //     {
        //         "data": [
        //             {
        //                 "i": "2139108915177066496",
        //                 "m": "CRV-USD",
        //                 "S": "SELL",
        //                 "tT": "DELEVERAGE",
        //                 "T": 1798838282757,
        //                 "p": "0.12271",
        //                 "q": "23131"
        //             }
        //         ],
        //         "ts": 1798877236452,
        //         "seq": 1
        //     }
        //
        return this.filterBySinceLimit (events, since, limit, 'timestamp', true);
    }

    /**
     * @ignore
     * @method
     * @name extended#parseADLTrade
     * @description converts a verified deleveraging trade to an ADL execution
     * @param {object} trade parsed trade
     * @returns {object} ADL event structure
     */
    parseADLTrade (trade: Trade): ADLEvent {
        return {
            'info': trade['info'],
            'id': trade['id'],
            'type': 'execution',
            'symbol': trade['symbol'],
            'timestamp': trade['timestamp'],
            'datetime': trade['datetime'],
            'side': trade['side'],
            'price': trade['price'],
            'amount': trade['amount'],
        };
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "ts": 1701563440000,
        //         "data": [
        //             {
        //                 "m": "BTC-USD",
        //                 "S": "BUY",
        //                 "tT": "TRADE",
        //                 "T": 1701563440000,
        //                 "p": "25670",
        //                 "q": "0.1",
        //                 "i": 25124
        //             }
        //         ],
        //         "seq": 2
        //     }
        //
        const data = this.safeList (message, 'data', []);
        const first = this.safeDict (data, 0);
        if (first === undefined) {
            return;
        }
        const marketId = this.safeString (first, 'm');
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol', '');
        const messageHash = 'trades:' + symbol;
        const subscription = this.safeDict (client.subscriptions, messageHash, {});
        if (!(symbol in this.trades)) {
            const defaultLimit = this.safeInteger (this.options, 'tradesLimit', 1000);
            const limit = this.safeInteger (subscription, 'limit', defaultLimit);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        const previousNonce = this.safeInteger (subscription, 'nonce');
        const nonce = this.safeInteger (message, 'seq');
        if ((previousNonce !== undefined) && (nonce !== undefined) && (nonce <= previousNonce)) {
            return;
        }
        if (this.safeString (subscription, 'symbol') !== undefined) {
            const nonceUpdate: Dict = {};
            nonceUpdate['nonce'] = nonce;
            client.subscriptions[messageHash] = this.extend (subscription, nonceUpdate);
        }
        const events: ADLEvent[] = [];
        for (let i = 0; i < data.length; i++) {
            const raw = this.safeDict (data, i, {});
            const trade = this.parseTrade (raw, market);
            if (this.safeString (raw, 'tT') === 'DELEVERAGE') {
                events.push (this.parseADLTrade (trade));
            }
            stored.append (trade);
        }
        this.handleADLEvents (client, events, false);
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name extended#watchOHLCV
     * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://api.docs.extended.exchange/#candles-stream
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.candleType] candle type: 'trades' (default), 'mark-prices', or 'index-prices'
     * @param {string} [params.price] *ignored if params.candleType is set* 'mark' or 'index' for mark price and index price candles
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const price = this.safeString (params, 'price');
        let candleType = this.safeString (params, 'candleType');
        if (candleType === undefined) {
            if (price === 'mark') {
                candleType = 'mark-prices';
            } else if (price === 'index') {
                candleType = 'index-prices';
            } else {
                candleType = 'trades';
            }
        }
        const paramsOmitted: Dict = this.omit (params, [ 'candleType', 'price' ]);
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const messageHash = 'ohlcv:' + symbolValue + ':' + timeframe + ':' + candleType;
        const query = this.urlencode (this.extend ({ 'interval': interval }, paramsOmitted));
        const url = (this.urls['api']['ws'] as string) + '/candles/' + this.safeString (market, 'id', '') + '/' + candleType + '?' + query;
        const ohlcv: ArrayCacheByTimestamp = await this.watch (url, messageHash, undefined, messageHash, {
            'name': 'ohlcv',
            'symbol': symbolValue,
            'timeframe': timeframe,
            'candleType': candleType,
            'limit': limit,
            'messageHash': messageHash,
        });
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = ohlcv.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (ohlcv, since, limitResolved, 0, true);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         "ts": 1695738675123,
        //         "data": [
        //             {
        //                 "T": 1695738674000,
        //                 "o": "1000.0000",
        //                 "l": "800.0000",
        //                 "h": "2400.0000",
        //                 "c": "2100.0000",
        //                 "v": "10.0000"
        //             }
        //         ],
        //         "seq": 1
        //     }
        //
        const subscription = this.findSubscription (client, 'ohlcv');
        if (subscription === undefined) {
            return;
        }
        const symbol = this.safeString (subscription, 'symbol');
        if (symbol === undefined) {
            return;
        }
        const timeframe: string = this.safeString (subscription, 'timeframe', '');
        const candleType: string = this.safeString (subscription, 'candleType', '');
        let cacheKey: string = timeframe;
        if (candleType !== 'trades') {
            cacheKey = cacheKey + ':' + candleType;
        }
        const messageHash = this.safeString (subscription, 'messageHash');
        const symbolOhlcvs: Dict = this.safeDict (this.ohlcvs, symbol, {});
        if (!(cacheKey in symbolOhlcvs)) {
            const defaultLimit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            const limit = this.safeInteger (subscription, 'limit', defaultLimit);
            this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
            this.ohlcvs[symbol][cacheKey] = new ArrayCacheByTimestamp (limit);
        }
        const stored = this.ohlcvs[symbol][cacheKey];
        const previousNonce = this.safeInteger (subscription, 'nonce');
        const nonce = this.safeInteger (message, 'seq');
        if ((previousNonce !== undefined) && (nonce !== undefined) && (nonce <= previousNonce)) {
            return;
        }
        if (messageHash !== undefined) {
            const candleNonceUpdate: Dict = {};
            candleNonceUpdate['nonce'] = nonce;
            client.subscriptions[messageHash] = this.extend (subscription, candleNonceUpdate);
        }
        const data = this.safeList (message, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const parsed = this.parseOHLCV (data[i]);
            stored.append (parsed);
        }
        client.resolve (stored, messageHash);
    }

    findSubscription (client: Client, name: string): NullableDict {
        const subscriptionsByHash: Dict = client.subscriptions;
        const keys = Object.keys (subscriptionsByHash);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const subscription = this.safeDict (client.subscriptions, key);
            const subscriptionName = this.safeString (subscription, 'name');
            if (subscriptionName === name) {
                return subscription;
            }
        }
        return undefined;
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     { "status": "ERROR", "error": { "code": 1001, "message": "Market not found." } }
        //
        const error = this.safeDict (message, 'error');
        if (error === undefined) {
            return false;
        }
        const feedback = this.id + ' ' + this.json (message);
        const errorCode = this.safeString (error, 'code');
        this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
        const errorMessage = this.safeString (error, 'message');
        this.throwBroadlyMatchedException (this.exceptions['broad'], errorMessage, feedback);
        throw new ExchangeError (feedback);
    }

    override handleMessage (client: Client, message: Dict): void {
        if (this.handleErrorMessage (client, message) === true) {
            return;
        }
        const type = this.safeString (message, 'type');
        const dataList = this.safeList (message, 'data');
        const data = this.safeDict (message, 'data');
        if (dataList !== undefined) {
            const first = this.safeDict (dataList, 0, {});
            const side = this.safeString (first, 'S');
            if (side !== undefined) {
                this.handleTrades (client, message);
            } else {
                this.handleOHLCV (client, message);
            }
        } else if (data !== undefined) {
            // an account frame may carry several sections at once, so these are
            // not mutually exclusive and must not fall through to the order book
            let isAccountUpdate = false;
            if ((type === 'ORDER') || ('orders' in data)) {
                this.handleOrders (client, message);
                isAccountUpdate = true;
            }
            if ((type === 'TRADE') || ('trades' in data)) {
                this.handleMyTrades (client, message);
                isAccountUpdate = true;
            }
            if ((type === 'POSITION') || ('positions' in data)) {
                this.handlePositions (client, message);
                isAccountUpdate = true;
            }
            if ((type === 'BALANCE') || ('balance' in data) || ('spotBalances' in data)) {
                this.handleBalance (client, message);
                isAccountUpdate = true;
            }
            if (type === 'MP') {
                this.handleMarkPrice (client, message);
            } else if ('f' in data) {
                this.handleFundingRate (client, message);
            } else if (!isAccountUpdate) {
                this.handleOrderBook (client, message);
            }
        }
    }
}
