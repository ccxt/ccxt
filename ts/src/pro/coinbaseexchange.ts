
//  ---------------------------------------------------------------------------

import { sha256 } from '@noble/hashes/sha2.js';
import coinbaseexchangeRest from '../coinbaseexchange.js';
import { AuthenticationError, ExchangeError, BadSymbol, BadRequest, ArgumentsRequired } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById } from '../base/ws/Cache.js';
import type { Tickers, Int, Ticker, Str, Strings, OrderBook, Trade, Order, Dict, List, Market } from '../base/types.js';
import Client from '../base/ws/Client.js';
import Precise from '../base/Precise.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class coinbaseexchange extends coinbaseexchangeRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchOHLCV': false, // missing on the exchange side
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'watchMyTradesForSymbols': true,
                'watchBalance': false,
                'watchStatus': false, // for now
                'watchOrders': true,
                'watchOrdersForSymbols': true,
                'watchMyTrades': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://ws-feed.exchange.coinbase.com',
                },
                'test': {
                    'ws': 'wss://ws-feed-public.sandbox.exchange.coinbase.com',
                },
            },
            'options': {
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'myTradesLimit': 1000,
            },
        });
    }

    authenticate (): Dict {
        this.checkRequiredCredentials ();
        const path = '/users/self/verify';
        const nonce = this.nonce ();
        const payload = nonce.toString () + 'GET' + path;
        const signature = this.hmac (this.encode (payload), this.base64ToBinary (this.secret), sha256, 'base64');
        return {
            'timestamp': nonce,
            'key': this.apiKey,
            'signature': signature,
            'passphrase': this.password,
        };
    }

    async subscribe (name: string, symbol: Str = undefined, messageHashStart: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (messageHashStart === undefined) {
            throw new ArgumentsRequired (this.id + ' ' + name + ' subscription requires a messageHashStart argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        let messageHashEnd = '';
        const productIds: Str[] = [];
        if (symbol !== undefined) {
            market = this.market (symbol);
            const marketId = this.safeString (market, 'id', '');
            messageHashEnd = ':' + marketId;
            productIds.push (marketId);
        }
        const messageHash = messageHashStart + messageHashEnd;
        let url = this.safeString (this.urls['api'], 'ws');
        if (url === undefined) {
            throw new ExchangeError (this.id + ' urls.api.ws is not set');
        }
        if ('signature' in params) {
            // need to distinguish between public trades and user trades
            url = url + '?';
        }
        const subscribe: Dict = {
            'type': 'subscribe',
            'product_ids': productIds,
            'channels': [
                name,
            ],
        };
        const request = this.extend (subscribe, params);
        return await this.watch (url, messageHash, request, messageHash);
    }

    async subscribeMultiple (name: string, symbols: string[] = [], messageHashStart: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (messageHashStart === undefined) {
            throw new ArgumentsRequired (this.id + ' ' + name + ' subscription requires a messageHashStart argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const messageHashes: string[] = [];
        const productIds: Str[] = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const symbol = symbolsNormalized[i];
            market = this.market (symbol);
            const marketId = this.safeString (market, 'id', '');
            productIds.push (marketId);
            messageHashes.push (messageHashStart + ':' + this.safeString (market, 'symbol', ''));
        }
        let url = this.safeString (this.urls['api'], 'ws');
        if (url === undefined) {
            throw new ExchangeError (this.id + ' urls.api.ws is not set');
        }
        if ('signature' in params) {
            // need to distinguish between public trades and user trades
            url = url + '?';
        }
        const subscribe: Dict = {
            'type': 'subscribe',
            'product_ids': productIds,
            'channels': [
                name,
            ],
        };
        const request = this.extend (subscribe, params);
        return await this.watchMultiple (url, messageHashes, request, messageHashes);
    }

    /**
     * @method
     * @name coinbaseexchange#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        const name = 'ticker';
        return await this.subscribe (name, symbol, name, params) as Ticker;
    }

    /**
     * @method
     * @name coinbaseexchange#watchTickers
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.channel] the channel to subscribe to, tickers by default. Can be tickers, sprd-tickers, index-tickers, block-tickers
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' watchTickers() symbols is required');
        }
        const symbolsLength = symbols.length;
        if (symbolsLength === 0) {
            throw new BadSymbol (this.id + ' watchTickers requires a non-empty symbols array');
        }
        const channel = 'ticker';
        const messageHash = 'ticker';
        const ticker = await this.subscribeMultiple (channel, symbols, messageHash, params) as Ticker;
        if (this.newUpdates) {
            const result: Dict = {};
            const tickerSymbol = this.safeString (ticker, 'symbol');
            if (tickerSymbol !== undefined) {
                result[tickerSymbol] = ticker;
            }
            return result;
        }
        return this.filterByArray (this.tickers, 'symbol', symbols);
    }

    /**
     * @method
     * @name coinbaseexchange#watchTrades
     * @description get the list of most recent trades for a particular symbol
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
        const symbolValue: string = this.symbol (symbol);
        const name = 'matches';
        const trades = await this.subscribe (name, symbolValue, name, params) as ArrayCache;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name coinbaseexchange#watchTradesForSymbols
     * @description get the list of most recent trades for a particular symbol
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const symbolsLength = symbols.length;
        if (symbolsLength === 0) {
            throw new BadRequest (this.id + ' watchTradesForSymbols() requires a non-empty array of symbols');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const name = 'matches';
        const trades = await this.subscribeMultiple (name, symbolsNormalized, name, params) as ArrayCache;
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
     * @name coinbaseexchange#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' watchMyTrades() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolValue: Str = this.symbol (symbol);
        const name = 'user';
        const messageHash = 'myTrades';
        const trades = await this.subscribe (name, symbolValue, messageHash, this.extend (params, this.authenticate ())) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name coinbaseexchange#watchMyTradesForSymbols
     * @description watches information on multiple trades made by the user
     * @param {string[]} symbols unified symbol of the market to fetch trades for
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const name = 'user';
        const messageHash = 'myTrades';
        const trades = await this.subscribeMultiple (name, symbolsNormalized, messageHash, this.extend (params, this.authenticate ())) as ArrayCacheBySymbolById;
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
     * @name coinbaseexchange#watchOrdersForSymbols
     * @description watches information on multiple orders made by the user
     * @param {string[]} symbols unified symbol of the market to fetch orders for
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrdersForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const name = 'user';
        const messageHash = 'orders';
        const orders = await this.subscribeMultiple (name, symbolsNormalized, messageHash, this.extend (params, this.authenticate ())) as ArrayCacheBySymbolById;
        const first = this.safeDict (orders, 0);
        const tradeSymbol = this.safeString (first, 'symbol');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (tradeSymbol, limit);
        }
        return this.filterBySinceLimit (orders, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name coinbaseexchange#watchOrders
     * @description watches information on multiple orders made by the user
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (symbol === undefined) {
            throw new BadSymbol (this.id + ' watchMyTrades requires a symbol');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolValue: Str = this.symbol (symbol);
        const name = 'user';
        const messageHash = 'orders';
        const orders = await this.subscribe (name, symbolValue, messageHash, this.extend (params, this.authenticate ())) as ArrayCacheBySymbolById;
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (orders, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name coinbaseexchange#watchOrderBookForSymbols
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string[]} symbols unified array of symbols
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        const symbolsLength = symbols.length;
        if (symbolsLength === 0) {
            throw new BadRequest (this.id + ' watchOrderBookForSymbols() requires a non-empty array of symbols');
        }
        const name = 'level2';
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols);
        const marketIds = this.marketIds (symbolsNormalized);
        const messageHashes: string[] = [];
        for (let i = 0; i < symbolsLength; i++) {
            messageHashes.push (name + ':' + this.safeString (marketIds, i, ''));
        }
        const url = this.safeString (this.urls['api'], 'ws', '');
        const subscribe: Dict = {
            'type': 'subscribe',
            'product_ids': marketIds,
            'channels': [
                name,
            ],
        };
        const request = this.extend (subscribe, params);
        const subscription: Dict = {
            'messageHash': name,
            'symbols': symbolsNormalized,
            'marketIds': marketIds,
            'limit': limit,
        };
        const orderbook: WsOrderBook = await this.watchMultiple (url, messageHashes, this.extend (request, this.authenticate ()), messageHashes, subscription);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name coinbaseexchange#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        const name = 'level2';
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const messageHash = name + ':' + this.safeString (market, 'id', '');
        const url = this.safeString (this.urls['api'], 'ws', '');
        const subscribe: Dict = {
            'type': 'subscribe',
            'product_ids': [
                market['id'],
            ],
            'channels': [
                name,
            ],
        };
        const request = this.extend (subscribe, params);
        const subscription: Dict = {
            'messageHash': messageHash,
            'symbol': this.safeString (market, 'symbol'),
            'marketId': market['id'],
            'limit': limit,
        };
        const orderbook: WsOrderBook = await this.watch (url, messageHash, this.extend (request, this.authenticate ()), messageHash, subscription);
        return orderbook.limit ();
    }

    handleTrade (client: Client, message: Dict): Dict {
        //
        //     {
        //         "type": "match",
        //         "trade_id": 82047307,
        //         "maker_order_id": "0f358725-2134-435e-be11-753912a326e0",
        //         "taker_order_id": "252b7002-87a3-425c-ac73-f5b9e23f3caf",
        //         "side": "sell",
        //         "size": "0.00513192",
        //         "price": "9314.78",
        //         "product_id": "BTC-USD",
        //         "sequence": 12038915443,
        //         "time": "2020-01-31T20:03:41.158814Z"
        //     }
        //
        const marketId = this.safeString (message, 'product_id');
        if (marketId !== undefined) {
            const trade = this.parseWsTrade (message);
            const symbol = this.safeString (trade, 'symbol', '');
            // the exchange sends type = 'match'
            // but requires 'matches' upon subscribing
            // therefore we resolve 'matches' here instead of 'match'
            const type = 'matches';
            const messageHash = type + ':' + marketId;
            if (!(symbol in this.trades)) {
                const tradesLimit = this.safeInteger (this.options, 'tradesLimit', 1000);
                const cache = new ArrayCache (tradesLimit);
                if (symbol === '') {
                    cache.append (trade);
                    client.resolve (cache, messageHash);
                    return message;
                }
                this.trades[symbol] = cache;
            }
            const tradesArray = this.trades[symbol];
            tradesArray.append (trade);
            client.resolve (tradesArray, messageHash);
        }
        return message;
    }

    handleMyTrade (client: Client, message: Dict): Dict {
        const marketId = this.safeString (message, 'product_id');
        if (marketId !== undefined) {
            const trade = this.parseWsTrade (message);
            const type = 'myTrades';
            const messageHash = type + ':' + marketId;
            if (this.myTrades === undefined) {
                const limit = this.safeInteger (this.options, 'myTradesLimit', 1000);
                this.myTrades = new ArrayCacheBySymbolById (limit);
            }
            const tradesArray = this.myTrades;
            tradesArray.append (trade);
            client.resolve (tradesArray, messageHash);
        }
        return message;
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // private trades
        // {
        //     "type": "match",
        //     "trade_id": 10,
        //     "sequence": 50,
        //     "maker_order_id": "ac928c66-ca53-498f-9c13-a110027a60e8",
        //     "taker_order_id": "132fb6ae-456b-4654-b4e0-d681ac05cea1",
        //     "time": "2014-11-07T08:19:27.028459Z",
        //     "product_id": "BTC-USD",
        //     "size": "5.23512",
        //     "price": "400.23",
        //     "side": "sell",
        //     "taker_user_id: "5844eceecf7e803e259d0365",
        //     "user_id": "5844eceecf7e803e259d0365",
        //     "taker_profile_id": "765d1549-9660-4be2-97d4-fa2d65fa3352",
        //     "profile_id": "765d1549-9660-4be2-97d4-fa2d65fa3352",
        //     "taker_fee_rate": "0.005"
        // }
        //
        // {
        //     "type": "match",
        //     "trade_id": 10,
        //     "sequence": 50,
        //     "maker_order_id": "ac928c66-ca53-498f-9c13-a110027a60e8",
        //     "taker_order_id": "132fb6ae-456b-4654-b4e0-d681ac05cea1",
        //     "time": "2014-11-07T08:19:27.028459Z",
        //     "product_id": "BTC-USD",
        //     "size": "5.23512",
        //     "price": "400.23",
        //     "side": "sell",
        //     "maker_user_id: "5844eceecf7e803e259d0365",
        //     "maker_id": "5844eceecf7e803e259d0365",
        //     "maker_profile_id": "765d1549-9660-4be2-97d4-fa2d65fa3352",
        //     "profile_id": "765d1549-9660-4be2-97d4-fa2d65fa3352",
        //     "maker_fee_rate": "0.001"
        // }
        //
        // public trades
        // {
        //     "type": "received",
        //     "time": "2014-11-07T08:19:27.028459Z",
        //     "product_id": "BTC-USD",
        //     "sequence": 10,
        //     "order_id": "d50ec984-77a8-460a-b958-66f114b0de9b",
        //     "size": "1.34",
        //     "price": "502.1",
        //     "side": "buy",
        //     "order_type": "limit"
        // }
        const parsed = super.parseTrade (trade);
        let feeRate: Str = undefined;
        let isMaker = false;
        const makerFeeRate = this.safeString (trade, 'maker_fee_rate');
        if (makerFeeRate !== undefined) {
            isMaker = true;
            parsed['takerOrMaker'] = 'maker';
            feeRate = makerFeeRate;
        } else {
            parsed['takerOrMaker'] = 'taker';
            feeRate = this.safeString (trade, 'taker_fee_rate');
            // side always represents the maker side of the trade
            // so if we're taker, we invert it
            const currentSide = this.safeString (parsed, 'side');
            parsed['side'] = this.safeString ({
                'buy': 'sell',
                'sell': 'buy',
            }, currentSide, currentSide);
        }
        let idKey: Str = 'taker_order_id';
        if (isMaker) {
            idKey = 'maker_order_id';
        }
        parsed['order'] = this.safeString (trade, idKey);
        const parsedSymbol = this.safeString (parsed, 'symbol', '');
        const marketResolved: Market = this.market (parsedSymbol);
        const feeCurrency = marketResolved['quote'];
        let feeCost: Str = undefined;
        const cost = this.safeString (parsed, 'cost');
        if ((cost !== undefined) && (feeRate !== undefined)) {
            feeCost = Precise.stringMul (cost, feeRate);
        }
        parsed['fee'] = {
            'rate': this.parseNumber (feeRate),
            'cost': this.parseNumber (feeCost),
            'currency': feeCurrency,
        };
        return parsed;
    }

    parseWsOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'filled': 'closed',
            'canceled': 'canceled',
        };
        return this.safeString (statuses, status, 'open');
    }

    handleOrder (client: Client, message: Dict): void {
        //
        // Order is created
        //
        //     {
        //         "type": "received",
        //         "side": "sell",
        //         "product_id": "BTC-USDC",
        //         "time": "2021-03-05T16:42:21.878177Z",
        //         "sequence": 5641953814,
        //         "profile_id": "774ee0ce-fdda-405f-aa8d-47189a14ba0a",
        //         "user_id": "54fc141576dcf32596000133",
        //         "order_id": "11838707-bf9c-4d65-8cec-b57c9a7cab42",
        //         "order_type": "limit",
        //         "size": "0.0001",
        //         "price": "50000",
        //         "client_oid": "a317abb9-2b30-4370-ebfe-0deecb300180"
        //     }
        //
        //     {
        //         "type": "received",
        //         "time": "2014-11-09T08:19:27.028459Z",
        //         "product_id": "BTC-USD",
        //         "sequence": 12,
        //         "order_id": "dddec984-77a8-460a-b958-66f114b0de9b",
        //         "funds": "3000.234",
        //         "side": "buy",
        //         "order_type": "market"
        //     }
        //
        // Order is on the order book
        //
        //     {
        //         "type": "open",
        //         "side": "sell",
        //         "product_id": "BTC-USDC",
        //         "time": "2021-03-05T16:42:21.878177Z",
        //         "sequence": 5641953815,
        //         "profile_id": "774ee0ce-fdda-405f-aa8d-47189a14ba0a",
        //         "user_id": "54fc141576dcf32596000133",
        //         "price": "50000",
        //         "order_id": "11838707-bf9c-4d65-8cec-b57c9a7cab42",
        //         "remaining_size": "0.0001"
        //     }
        //
        // Order is partially or completely filled
        //
        //     {
        //         "type": "match",
        //         "side": "sell",
        //         "product_id": "BTC-USDC",
        //         "time": "2021-03-05T16:37:13.396107Z",
        //         "sequence": 5641897876,
        //         "profile_id": "774ee0ce-fdda-405f-aa8d-47189a14ba0a",
        //         "user_id": "54fc141576dcf32596000133",
        //         "trade_id": 5455505,
        //         "maker_order_id": "e5f5754d-70a3-4346-95a6-209bcb503629",
        //         "taker_order_id": "88bf7086-7b15-40ff-8b19-ab4e08516d69",
        //         "size": "0.00021019",
        //         "price": "47338.46",
        //         "taker_profile_id": "774ee0ce-fdda-405f-aa8d-47189a14ba0a",
        //         "taker_user_id": "54fc141576dcf32596000133",
        //         "taker_fee_rate": "0.005"
        //     }
        //
        // Order is canceled / closed
        //
        //     {
        //         "type": "done",
        //         "side": "buy",
        //         "product_id": "BTC-USDC",
        //         "time": "2021-03-05T16:37:13.396107Z",
        //         "sequence": 5641897877,
        //         "profile_id": "774ee0ce-fdda-405f-aa8d-47189a14ba0a",
        //         "user_id": "54fc141576dcf32596000133",
        //         "order_id": "88bf7086-7b15-40ff-8b19-ab4e08516d69",
        //         "reason": "filled"
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const type = this.safeString (message, 'type');
        const marketId = this.safeString (message, 'product_id');
        if (marketId !== undefined) {
            const messageHash = 'orders:' + marketId;
            const symbol = this.safeSymbol (marketId);
            const orderId = this.safeString (message, 'order_id');
            const makerOrderId = this.safeString (message, 'maker_order_id');
            const takerOrderId = this.safeString (message, 'taker_order_id');
            if (this.orders === undefined) {
                return;
            }
            const orders = this.orders;
            const previousOrders = this.safeDict (orders.hashmap, symbol, {});
            let previousOrder = this.safeDict (previousOrders, orderId);
            if (previousOrder === undefined) {
                previousOrder = this.safeDictN (previousOrders, [ makerOrderId, takerOrderId ]);
            }
            if (previousOrder === undefined) {
                const parsed = this.parseWsOrder (message);
                orders.append (parsed);
                client.resolve (orders, messageHash);
            } else {
                const sequence = this.safeInteger (message, 'sequence');
                if (sequence === undefined) {
                    return;
                }
                const previousInfo = this.safeDict (previousOrder, 'info', {});
                const previousSequence = this.safeInteger (previousInfo, 'sequence');
                if ((previousSequence === undefined) || (sequence > previousSequence)) {
                    if (type === 'match') {
                        const trade = this.parseWsTrade (message);
                        const previousTrades = this.arrayConcat (this.safeList (previousOrder, 'trades', []), [ trade ]);
                        previousOrder['trades'] = previousTrades;
                        previousOrder['lastTradeTimestamp'] = this.safeInteger (trade, 'timestamp');
                        let totalCost: Str = '0';
                        let totalAmount: Str = '0';
                        for (let i = 0; i < previousTrades.length; i++) {
                            const tradeEntry = this.safeDict (previousTrades, i);
                            totalCost = Precise.stringAdd (totalCost, this.safeString (tradeEntry, 'cost', '0'));
                            totalAmount = Precise.stringAdd (totalAmount, this.safeString (tradeEntry, 'amount', '0'));
                        }
                        if (!Precise.stringEq (totalAmount, '0')) {
                            previousOrder['average'] = this.parseNumber (Precise.stringDiv (totalCost, totalAmount));
                        }
                        previousOrder['cost'] = this.parseNumber (totalCost);
                        const previousOrderFilled = this.safeString (previousOrder, 'filled');
                        if (previousOrderFilled !== undefined) {
                            previousOrder['filled'] = this.parseNumber (Precise.stringAdd (previousOrderFilled, this.safeString (trade, 'amount')));
                            if (this.safeString (previousOrder, 'amount') !== undefined) {
                                previousOrder['remaining'] = this.parseNumber (Precise.stringSub (this.safeString (previousOrder, 'amount'), this.safeString (previousOrder, 'filled')));
                            }
                        }
                        if (this.safeDict (previousOrder, 'fee') === undefined) {
                            const newFee: Dict = {
                                'cost': 0,
                                'currency': this.safeString (trade['fee'], 'currency'),
                            };
                            previousOrder['fee'] = newFee;
                        }
                        const previousOrderFee: Dict = this.safeDict (previousOrder, 'fee', {});
                        if ((this.safeNumber (previousOrderFee, 'cost') !== undefined) && (this.safeNumber (trade['fee'], 'cost') !== undefined)) {
                            previousOrderFee['cost'] = this.parseNumber (Precise.stringAdd (this.safeString (previousOrderFee, 'cost'), this.safeString (trade['fee'], 'cost')));
                            previousOrder['fee'] = previousOrderFee;
                        }
                        // update the newUpdates count
                        orders.append (previousOrder);
                        client.resolve (orders, messageHash);
                    } else if ((type === 'received') || (type === 'done')) {
                        const info = this.extend (previousInfo, message);
                        const order: Dict = this.parseWsOrder (info);
                        const keys = Object.keys (order);
                        // update the reference
                        const orderUpdates: Dict = {};
                        for (let i = 0; i < keys.length; i++) {
                            const key = keys[i];
                            if (order[key] !== undefined) {
                                orderUpdates[key] = order[key];
                            }
                        }
                        // update the newUpdates count
                        if (this.orders === undefined) {
                            return;
                        }
                        const updatedOrder = this.extend (previousOrder, orderUpdates);
                        orders.append (updatedOrder);
                        client.resolve (orders, messageHash);
                    }
                }
            }
        }
    }

    override parseWsOrder (order: Dict, market: Market = undefined): Order {
        const id = this.safeString (order, 'order_id');
        const clientOrderId = this.safeString (order, 'client_oid');
        const marketId = this.safeString (order, 'product_id');
        const symbol = this.safeSymbol (marketId);
        const side = this.safeString (order, 'side');
        const price = this.safeNumber (order, 'price');
        const amount = this.safeString2 (order, 'size', 'funds');
        const time = this.safeString (order, 'time');
        const timestamp = this.parse8601 (time);
        const reason = this.safeString (order, 'reason');
        const status = this.parseWsOrderStatus (reason);
        const orderType = this.safeString (order, 'order_type');
        let remaining = this.safeString (order, 'remaining_size');
        const type = this.safeString (order, 'type');
        let filled: Str = undefined;
        if ((amount !== undefined) && (remaining !== undefined)) {
            filled = Precise.stringSub (amount, remaining);
        } else if (type === 'received') {
            filled = '0';
            if (amount !== undefined) {
                remaining = Precise.stringSub (amount, filled);
            }
        }
        return this.safeOrder ({
            'info': order,
            'symbol': symbol,
            'id': id,
            'clientOrderId': clientOrderId,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'type': orderType,
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': side,
            'price': price,
            'stopPrice': undefined,
            'triggerPrice': undefined,
            'amount': this.parseNumber (amount),
            'cost': undefined,
            'average': undefined,
            'filled': this.parseNumber (filled),
            'remaining': this.parseNumber (remaining),
            'status': status,
            'fee': undefined,
            'trades': undefined,
        });
    }

    handleTicker (client: Client, message: Dict): Dict {
        //
        //     {
        //         "type": "ticker",
        //         "sequence": 12042642428,
        //         "product_id": "BTC-USD",
        //         "price": "9380.55",
        //         "open_24h": "9450.81000000",
        //         "volume_24h": "9611.79166047",
        //         "low_24h": "9195.49000000",
        //         "high_24h": "9475.19000000",
        //         "volume_30d": "327812.00311873",
        //         "best_bid": "9380.54",
        //         "best_ask": "9380.55",
        //         "side": "buy",
        //         "time": "2020-02-01T01:40:16.253563Z",
        //         "trade_id": 82062566,
        //         "last_size": "0.41969131"
        //     }
        //
        const marketId = this.safeString (message, 'product_id');
        if (marketId !== undefined) {
            const ticker = this.parseTicker (message);
            const symbol = this.safeString (ticker, 'symbol');
            if (symbol !== undefined) {
                this.tickers[symbol] = ticker;
            }
            const messageHash = 'ticker:' + this.safeString (ticker, 'symbol', '');
            const idMessageHash = 'ticker:' + marketId;
            client.resolve (ticker, messageHash);
            client.resolve (ticker, idMessageHash);
        }
        return message;
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         "type": "ticker",
        //         "sequence": 7388547310,
        //         "product_id": "BTC-USDT",
        //         "price": "22345.67",
        //         "open_24h": "22308.13",
        //         "volume_24h": "470.21123644",
        //         "low_24h": "22150",
        //         "high_24h": "22495.15",
        //         "volume_30d": "25713.98401605",
        //         "best_bid": "22345.67",
        //         "best_bid_size": "0.10647825",
        //         "best_ask": "22349.68",
        //         "best_ask_size": "0.03131702",
        //         "side": "sell",
        //         "time": "2023-03-04T03:37:20.799258Z",
        //         "trade_id": 11586478,
        //         "last_size": "0.00352175"
        //     }
        //
        const type = this.safeString (ticker, 'type');
        if (type === undefined) {
            return super.parseTicker (ticker, market);
        }
        const marketId = this.safeString (ticker, 'product_id');
        const symbol = this.safeSymbol (marketId, market, '-');
        const timestamp = this.parse8601 (this.safeString (ticker, 'time'));
        const last = this.safeString (ticker, 'price');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': this.safeString (ticker, 'high_24h'),
            'low': this.safeString (ticker, 'low_24h'),
            'bid': this.safeString (ticker, 'best_bid'),
            'bidVolume': this.safeString (ticker, 'best_bid_size'),
            'ask': this.safeString (ticker, 'best_ask'),
            'askVolume': this.safeString (ticker, 'best_ask_size'),
            'vwap': undefined,
            'open': this.safeString (ticker, 'open_24h'),
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': this.safeString (ticker, 'volume_24h'),
            'quoteVolume': undefined,
            'info': ticker,
        });
    }

    override handleDelta (bookside: OrderBookSide, delta: List): void {
        const price = this.safeNumber (delta, 0);
        const amount = this.safeNumber (delta, 1);
        bookside.store (price, amount);
    }

    override handleDeltas (bookside: OrderBookSide, deltas: List): void {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta (bookside, deltas[i]);
        }
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // first message (snapshot)
        //
        //     {
        //         "type": "snapshot",
        //         "product_id": "BTC-USD",
        //         "bids": [
        //             ["10101.10", "0.45054140"]
        //         ],
        //         "asks": [
        //             ["10102.55", "0.57753524"]
        //         ]
        //     }
        //
        // subsequent updates
        //
        //     {
        //         "type": "l2update",
        //         "product_id": "BTC-USD",
        //         "time": "2019-08-14T20:42:27.265Z",
        //         "changes": [
        //             [ "buy", "10101.80000000", "0.162567" ]
        //         ]
        //     }
        //
        const type = this.safeString (message, 'type');
        const marketId = this.safeString (message, 'product_id');
        const market = this.safeMarket (marketId, undefined, '-');
        const symbol = this.safeString (market, 'symbol', '');
        const name = 'level2';
        const messageHash = name + ':' + this.safeString (market, 'id', '');
        const subscription = this.safeDict (client.subscriptions, messageHash, {});
        const limit = this.safeInteger (subscription, 'limit');
        if (!(symbol in this.orderbooks)) {
            if (type !== 'snapshot') {
                return;
            }
            this.orderbooks[symbol] = this.orderBook ({}, limit);
        }
        const orderbook = this.orderbooks[symbol];
        if (type === 'snapshot') {
            const snapshot = this.parseOrderBook (message, symbol);
            orderbook.reset (snapshot);
            client.resolve (orderbook, messageHash);
        } else if (type === 'l2update') {
            const timestamp = this.parse8601 (this.safeString (message, 'time'));
            const changes = this.safeList (message, 'changes', []);
            for (let i = 0; i < changes.length; i++) {
                const change = this.safeList (changes, i);
                const side = this.safeString (change, 0);
                const price = this.safeNumber (change, 1);
                const amount = this.safeNumber (change, 2);
                if (side === 'sell') {
                    const asks = orderbook['asks'];
                    asks.store (price, amount);
                } else if (side === 'buy') {
                    const bids = orderbook['bids'];
                    bids.store (price, amount);
                } else {
                    throw new ExchangeError (this.id + ' invalid order book side');
                }
            }
            orderbook['timestamp'] = timestamp;
            orderbook['datetime'] = this.iso8601 (timestamp);
            client.resolve (orderbook, messageHash);
        }
    }

    handleSubscriptionStatus (client: Client, message: Dict): Dict {
        //
        //     {
        //         "type": "subscriptions",
        //         "channels": [
        //             {
        //                 "name": "level2",
        //                 "product_ids": [ "ETH-BTC" ]
        //             }
        //         ]
        //     }
        //
        return message;
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     {
        //         "type": "error",
        //         "message": "error message",
        //         /* ... */
        //     }
        //
        // auth error
        //
        //     {
        //         "type": "error",
        //         "message": "Authentication Failed",
        //         "reason": "{"message":"Invalid API Key"}"
        //     }
        //
        const errMsg = this.safeString (message, 'message');
        const reason = this.safeString (message, 'reason', '');
        try {
            if (errMsg === 'Authentication Failed') {
                throw new AuthenticationError ('Authentication failed: ' + reason);
            } else {
                throw new ExchangeError (this.id + ' ' + reason);
            }
        } catch (error) {
            client.reject (error);
            return true;
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        const type = this.safeString (message, 'type');
        const methods: Dict = {
            'snapshot': this.handleOrderBook,
            'l2update': this.handleOrderBook,
            'subscribe': this.handleSubscriptionStatus,
            'ticker': this.handleTicker,
            'received': this.handleOrder,
            'open': this.handleOrder,
            'change': this.handleOrder,
            'done': this.handleOrder,
            'error': this.handleErrorMessage,
        };
        const authenticated = client.url.endsWith ('?');
        if ((type !== undefined) && (type in methods)) {
            const method = methods[type];
            method.call (this, client, message);
        } else if (type === 'match') {
            if (authenticated) {
                this.handleMyTrade (client, message);
                this.handleOrder (client, message);
            } else {
                this.handleTrade (client, message);
            }
        }
    }
}

