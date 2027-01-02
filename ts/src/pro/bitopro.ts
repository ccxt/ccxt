
// ----------------------------------------------------------------------------

import { sha384 } from '@noble/hashes/sha2.js';
import bitoproRest from '../bitopro.js';
import { ExchangeError } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById } from '../base/ws/Cache.js';
import type { Int, OrderBook, Trade, Ticker, Balances, Market, Str, Dict, FeeString } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

// ----------------------------------------------------------------------------

export default class bitopro extends bitoproRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'watchMyTrades': true,
                'watchOHLCV': false,
                'watchOrderBook': true,
                'watchOrders': false,
                'watchTicker': true,
                'watchTickers': false,
                'watchTrades': true,
                'watchTradesForSymbols': false,
            },
            'urls': {
                'ws': {
                    'public': 'wss://stream.bitopro.com:443/ws/v1/pub',
                    'private': 'wss://stream.bitopro.com:443/ws/v1/pub/auth',
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
                'login': true,
            },
            'options': {
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'ws': {
                    'options': {
                        // headers is required for the authentication
                        'headers': {},
                    },
                },
            },
        });
    }

    async watchPublic (path: string, messageHash: string, marketId: string): Promise<unknown> {
        const wsUrls: Dict = this.urls['ws'];
        const wsUrl: Str = wsUrls['public'];
        if (wsUrl === undefined) {
            throw new ExchangeError (this.id + ' watchPublic() has no public websocket url');
        }
        const url = wsUrl + '/' + path + '/' + marketId;
        return await this.watch (url, messageHash, undefined, messageHash);
    }

    /**
     * @method
     * @name bitopro#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://github.com/bitoex/bitopro-offical-api-docs/blob/master/ws/public/order_book_stream.md
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (limit !== undefined) {
            if ((limit !== 5) && (limit !== 10) && (limit !== 20) && (limit !== 50) && (limit !== 100) && (limit !== 500) && (limit !== 1000)) {
                throw new ExchangeError (this.id + ' watchOrderBook limit argument must be undefined, 5, 10, 20, 50, 100, 500 or 1000');
            }
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const messageHash = 'ORDER_BOOK' + ':' + symbolValue;
        const marketIdValue: string = this.safeString (market, 'id', '');
        let limitSuffix = '';
        if (limit !== undefined) {
            const limitString = this.numberToString (limit);
            if (limitString !== undefined) {
                limitSuffix = ':' + limitString;
            }
        }
        const endPart: string = marketIdValue + limitSuffix;
        const orderbook = await this.watchPublic ('order-books', messageHash, endPart) as WsOrderBook;
        return orderbook.limit ();
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "event": "ORDER_BOOK",
        //         "timestamp": 1650121915308,
        //         "datetime": "2022-04-16T15:11:55.308Z",
        //         "pair": "BTC_TWD",
        //         "limit": 5,
        //         "scale": 0,
        //         "bids": [
        //             { price: "1188178", amount: '0.0425', count: 1, total: "0.0425" },
        //         ],
        //         "asks": [
        //             {
        //                 "price": "1190740",
        //                 "amount": "0.40943964",
        //                 "count": 1,
        //                 "total": "0.40943964"
        //             },
        //         ]
        //     }
        //
        const marketId = this.safeString (message, 'pair');
        const market = this.safeMarket (marketId, undefined, '_');
        const symbol: string = this.safeString (market, 'symbol', '');
        const event = this.safeString (message, 'event');
        const orderbook = this.orderBook ({});
        const timestamp = this.safeInteger (message, 'timestamp');
        const snapshot = this.parseOrderBook (message, symbol, timestamp, 'bids', 'asks', 'price', 'amount');
        orderbook.reset (snapshot);
        if (event !== undefined) {
            const messageHash = event + ':' + symbol;
            client.resolve (orderbook, messageHash);
        }
    }

    /**
     * @method
     * @name bitopro#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://github.com/bitoex/bitopro-offical-api-docs/blob/master/ws/public/trade_stream.md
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
        const messageHash = 'TRADE' + ':' + symbolValue;
        const marketIdValue: string = this.safeString (market, 'id', '');
        const trades = await this.watchPublic ('trades', messageHash, marketIdValue) as ArrayCache;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleTrade (client: Client, message: Dict): void {
        //
        //     {
        //         "event": "TRADE",
        //         "timestamp": 1650116346665,
        //         "datetime": "2022-04-16T13:39:06.665Z",
        //         "pair": "BTC_TWD",
        //         "data": [
        //             {
        //                 "event": '',
        //                 "datetime": '',
        //                 "pair": '',
        //                 "timestamp": 1650116227,
        //                 "price": "1189429",
        //                 "amount": "0.0153127",
        //                 "isBuyer": true
        //             },
        //         ]
        //     }
        //
        const marketId = this.safeString (message, 'pair');
        const market = this.safeMarket (marketId, undefined, '_');
        const symbol: string = this.safeString (market, 'symbol', '');
        const event = this.safeString (message, 'event');
        const rawData = this.safeList (message, 'data', []);
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const tradesCache = this.trades[symbol];
        // the exchange sends the newest trade first, with several trades in the same second
        const rawDataLength = rawData.length;
        for (let i = 0; i < rawDataLength; i++) {
            const trade = this.safeDict (rawData, rawDataLength - i - 1, {});
            tradesCache.append (this.parseTrade (trade, market));
        }
        if (event !== undefined) {
            const messageHash = event + ':' + symbol;
            client.resolve (tradesCache, messageHash);
        }
    }

    /**
     * @method
     * @name bitopro#watchMyTrades
     * @description watches information on multiple trades made by the user
     * @see https://github.com/bitoex/bitopro-offical-api-docs/blob/master/ws/private/matches_stream.md
     * @param {string} symbol unified market symbol of the market trades were made in
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let messageHash = 'USER_TRADE';
        if (symbol !== undefined) {
            const market = this.market (symbol);
            const symbolValue: string = market['symbol'];
            messageHash = messageHash + ':' + symbolValue;
        }
        const wsUrls: Dict = this.urls['ws'];
        const wsUrl: Str = wsUrls['private'];
        if (wsUrl === undefined) {
            throw new ExchangeError (this.id + ' watchMyTrades() has no private websocket url');
        }
        const url = wsUrl + '/' + 'user-trades';
        this.authenticate (url);
        const trades: ArrayCache = await this.watch (url, messageHash, undefined, messageHash);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleMyTrade (client: Client, message: Dict): void {
        //
        //     {
        //         "event": "USER_TRADE",
        //         "timestamp": 1694667358782,
        //         "datetime": "2023-09-14T12:55:58.782Z",
        //         "data": {
        //             "base": "usdt",
        //             "quote": "twd",
        //             "side": "ask",
        //             "price": "32.039",
        //             "volume": "1",
        //             "fee": "6407800",
        //             "feeCurrency": "twd",
        //             "transactionTimestamp": 1694667358,
        //             "eventTimestamp": 1694667358,
        //             "orderID": 390733918,
        //             "orderType": "LIMIT",
        //             "matchID": "bd07673a-94b1-419e-b5ee-d7b723261a5d",
        //             "isMarket": false,
        //             "isMaker": false
        //         }
        //     }
        //
        const data = this.safeDict (message, 'data', {});
        const baseId = this.safeString (data, 'base');
        const quoteId = this.safeString (data, 'quote');
        const base = this.safeCurrencyCode (baseId);
        const quote = this.safeCurrencyCode (quoteId);
        if ((base === undefined) || (quote === undefined)) {
            return;
        }
        const marketSymbol = base + '/' + quote;
        const symbol = this.symbol (marketSymbol);
        const messageHash = this.safeString (message, 'event');
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheBySymbolById (limit);
        }
        const trades = this.myTrades;
        const parsed = this.parseWsTrade (data);
        trades.append (parsed);
        client.resolve (trades, messageHash);
        if (messageHash !== undefined) {
            client.resolve (trades, messageHash + ':' + symbol);
        }
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //     {
        //         "base": "usdt",
        //         "quote": "twd",
        //         "side": "ask",
        //         "price": "32.039",
        //         "volume": "1",
        //         "fee": "6407800",
        //         "feeCurrency": "twd",
        //         "transactionTimestamp": 1694667358,
        //         "eventTimestamp": 1694667358,
        //         "orderID": 390733918,
        //         "orderType": "LIMIT",
        //         "matchID": "bd07673a-94b1-419e-b5ee-d7b723261a5d",
        //         "isMarket": false,
        //         "isMaker": false
        //     }
        //
        const id = this.safeString (trade, 'matchID');
        const orderId = this.safeString (trade, 'orderID');
        const timestamp = this.safeTimestamp (trade, 'transactionTimestamp');
        const baseId = this.safeString (trade, 'base');
        const quoteId = this.safeString (trade, 'quote');
        const base = this.safeCurrencyCode (baseId);
        const quote = this.safeCurrencyCode (quoteId);
        let symbol: Str = undefined;
        if ((base !== undefined) && (quote !== undefined)) {
            const marketSymbol = base + '/' + quote;
            symbol = this.symbol (marketSymbol);
        }
        const marketResolved: Market = this.safeMarket (symbol, market);
        const price = this.safeString (trade, 'price');
        const type = this.safeStringLower (trade, 'orderType');
        let side = this.safeString (trade, 'side');
        if (side !== undefined) {
            if (side === 'ask') {
                side = 'sell';
            } else if (side === 'bid') {
                side = 'buy';
            }
        }
        const amount = this.safeString (trade, 'volume');
        let fee: FeeString = undefined;
        const feeAmount = this.safeString (trade, 'fee');
        const feeSymbol = this.safeCurrencyCode (this.safeString (trade, 'feeCurrency'));
        if (feeAmount !== undefined) {
            fee = {
                'cost': feeAmount,
                'currency': feeSymbol,
                'rate': undefined,
            };
        }
        const isMaker = this.safeBool (trade, 'isMaker');
        let takerOrMaker: Str = undefined;
        if (isMaker !== undefined) {
            if (isMaker) {
                takerOrMaker = 'maker';
            } else {
                takerOrMaker = 'taker';
            }
        }
        return this.safeTrade ({
            'id': id,
            'info': trade,
            'order': orderId,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': symbol,
            'takerOrMaker': takerOrMaker,
            'type': type,
            'side': side,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': fee,
        }, marketResolved);
    }

    /**
     * @method
     * @name bitopro#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://github.com/bitoex/bitopro-offical-api-docs/blob/master/ws/public/ticker_stream.md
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
        const messageHash = 'TICKER' + ':' + symbolValue;
        const marketIdValue: string = this.safeString (market, 'id', '');
        return await this.watchPublic ('tickers', messageHash, marketIdValue) as Ticker;
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //     {
        //         "event": "TICKER",
        //         "timestamp": 1650119165710,
        //         "datetime": "2022-04-16T14:26:05.710Z",
        //         "pair": "BTC_TWD",
        //         "lastPrice": "1189110",
        //         "lastPriceUSD": "40919.1328",
        //         "lastPriceTWD": "1189110",
        //         "isBuyer": true,
        //         "priceChange24hr": "1.23",
        //         "volume24hr": "7.2090",
        //         "volume24hrUSD": "294985.5375",
        //         "volume24hrTWD": "8572279",
        //         "high24hr": "1193656",
        //         "low24hr": "1179321"
        //     }
        //
        const marketId = this.safeStringLower (message, 'pair');
        if (marketId === undefined) {
            return; // some TICKER frames arrive without a pair - nothing to resolve them against
        }
        // market-ids are lowercase in REST API and uppercase in WS API
        const market = this.safeMarket (marketId, undefined, '_');
        const symbol: string = this.safeString (market, 'symbol', '');
        const event = this.safeString (message, 'event');
        const result = this.parseTicker (message, market);
        result['symbol'] = this.safeString (market, 'symbol'); // symbol returned from REST's parseTicker is distorted for WS, so re-set it from market object
        const timestamp = this.safeInteger (message, 'timestamp');
        result['timestamp'] = timestamp;
        result['datetime'] = this.iso8601 (timestamp); // we shouldn't set "datetime" string provided by server, as those values are obviously wrong offset from UTC
        this.tickers[symbol] = result;
        if (event !== undefined) {
            const messageHash = event + ':' + symbol;
            client.resolve (result, messageHash);
        }
    }

    authenticate (url: string): void {
        if ((this.clients !== undefined) && (url in this.clients)) {
            return;
        }
        this.checkRequiredCredentials ();
        const nonce = this.milliseconds ();
        const rawData = this.json ({
            'nonce': nonce,
            'identity': this.login,
        });
        const payload = this.stringToBase64 (rawData);
        const signature = this.hmac (this.encode (payload), this.encode (this.secret), sha384);
        const defaultOptions: Dict = {
            'ws': {
                'options': {
                    'headers': {},
                },
            },
        };
        // this.options = this.extend (defaultOptions, this.options);
        this.extendExchangeOptions (defaultOptions);
        const wsOptions: Dict = this.options['ws'];
        const wsInnerOptions: Dict = this.safeDict (wsOptions, 'options', {});
        const originalHeaders = this.safeDict (wsInnerOptions, 'headers');
        const headers: Dict = {
            'X-BITOPRO-API': 'ccxt',
            'X-BITOPRO-APIKEY': this.apiKey,
            'X-BITOPRO-PAYLOAD': payload,
            'X-BITOPRO-SIGNATURE': signature,
        };
        wsInnerOptions['headers'] = headers;
        // instantiate client
        this.client (url);
        wsInnerOptions['headers'] = originalHeaders;
    }

    /**
     * @method
     * @name bitopro#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://github.com/bitoex/bitopro-offical-api-docs/blob/master/ws/private/user_balance_stream.md
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const messageHash = 'ACCOUNT_BALANCE';
        const wsUrls: Dict = this.urls['ws'];
        const wsUrl: Str = wsUrls['private'];
        if (wsUrl === undefined) {
            throw new ExchangeError (this.id + ' watchBalance() has no private websocket url');
        }
        const url = wsUrl + '/' + 'account-balance';
        this.authenticate (url);
        return await this.watch (url, messageHash, undefined, messageHash);
    }

    handleBalance (client: Client, message: Dict): void {
        //
        //     {
        //         "event": "ACCOUNT_BALANCE",
        //         "timestamp": 1650450505715,
        //         "datetime": "2022-04-20T10:28:25.715Z",
        //         "data": {
        //           "ADA": {
        //             "currency": "ADA",
        //             "amount": "0",
        //             "available": "0",
        //             "stake": "0",
        //             "tradable": true
        //           },
        //         }
        //     }
        //
        const event = this.safeString (message, 'event');
        const data = this.safeDict (message, 'data', {});
        const timestamp = this.safeInteger (message, 'timestamp');
        const datetime = this.safeString (message, 'datetime');
        const currencies = Object.keys (data);
        // merge updates into the existing balance object instead of building a
        // fresh one: a consumer awakened by an earlier message holds a
        // reference to this.balance, and Client.resolve is a no-op while
        // nobody is awaiting, so a replaced object would make updates landing
        // in that window invisible to the consumer forever (same class as
        // issue #26773)
        if (this.balance === undefined) {
            this.balance = {};
        }
        this.balance['info'] = data;
        this.balance['timestamp'] = timestamp;
        this.balance['datetime'] = datetime;
        for (let i = 0; i < currencies.length; i++) {
            const currency = this.safeString (currencies, i);
            const balance = this.safeDict (data, currency, {});
            const currencyId = this.safeString (balance, 'currency');
            const code = this.safeCurrencyCode (currencyId);
            const account: Dict = this.account ();
            account['free'] = this.safeString (balance, 'available');
            account['total'] = this.safeString (balance, 'amount');
            if (code !== undefined) {
                this.balance[code] = account;
            }
        }
        this.balance = this.safeBalance (this.balance);
        client.resolve (this.balance, event);
    }

    override handleMessage (client: Client, message: Dict): void {
        const event = this.safeString (message, 'event');
        if (event === 'TRADE') {
            this.handleTrade (client, message);
        } else if (event === 'TICKER') {
            this.handleTicker (client, message);
        } else if (event === 'ORDER_BOOK') {
            this.handleOrderBook (client, message);
        } else if (event === 'ACCOUNT_BALANCE') {
            this.handleBalance (client, message);
        } else if (event === 'USER_TRADE') {
            this.handleMyTrade (client, message);
        }
    }
}
