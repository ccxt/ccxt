//  ---------------------------------------------------------------------------

import { sha256 } from '@noble/hashes/sha2.js';
import deribitRest from '../deribit.js';
import { Precise } from '../base/Precise.js';
import { NotSupported, ExchangeError, ArgumentsRequired } from '../base/errors.js';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheByTimestamp } from '../base/ws/Cache.js';
import type { Int, Str, OrderBook, Order, Trade, Ticker, OHLCV, Balances, Dict, Dictionary, Strings, Tickers, Market, List, int, NullableList, ADLEvent } from '../base/types.js';
import Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class deribit extends deribitRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchBalance': true,
                'watchTicker': true,
                'watchTickers': true,
                'watchBidsAsks': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchBidsAsks': true,
                'watchTrades': true,
                'watchTradesForSymbols': true,
                'unWatchTrades': true,
                'unWatchTradesForSymbols': true,
                'watchMyTrades': true,
                'watchMyADLEvent': true,
                'watchMyADLEvents': true,
                'unWatchMyTrades': true,
                'watchOrders': true,
                'unWatchOrders': true,
                'watchOrderBook': true,
                'watchOrderBookForSymbols': true,
                'unWatchOrderBook': true,
                'unWatchOrderBookForSymbols': true,
                'watchOHLCV': true,
                'watchOHLCVForSymbols': true,
                'unWatchOHLCV': true,
                'unWatchOHLCVForSymbols': true,
            },
            'urls': {
                'test': {
                    'ws': 'wss://test.deribit.com/ws/api/v2',
                },
                'api': {
                    'ws': 'wss://www.deribit.com/ws/api/v2',
                },
            },
            'options': {
                'ws': {
                    'timeframes': {
                        '1m': '1',
                        '3m': '3',
                        '5m': '5',
                        '15m': '15',
                        '30m': '30',
                        '1h': '60',
                        '2h': '120',
                        '4h': '180',
                        '6h': '360',
                        '12h': '720',
                        '1d': '1D',
                    },
                    // watchTrades replacement
                    'watchTradesForSymbols': {
                        'interval': '100ms', // 100ms, agg2, raw
                    },
                    // watchOrderBook replacement
                    'watchOrderBookForSymbols': {
                        'interval': '100ms', // 100ms, agg2, raw
                        'useDepthEndpoint': false, // if true, it will use the {books.group.depth.interval} endpoint instead of the {books.interval} endpoint
                        'depth': '20', // 1, 10, 20
                        'group': 'none', // none, 1, 2, 5, 10, 25, 100, 250
                    },
                },
                'currencies': [ 'BTC', 'ETH', 'SOL', 'USDC' ],
            },
            'streaming': {
            },
            'exceptions': {
            },
        });
    }

    requestId (): int {
        const requestId = this.sum (this.safeInteger (this.options, 'requestId', 0), 1);
        this.options['requestId'] = requestId;
        return requestId;
    }

    /**
     * @method
     * @name deribit#watchBalance
     * @see https://docs.deribit.com/subscriptions/user/userportfoliocurrency
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        await this.authenticate (params);
        const messageHash = 'balance';
        const url = this.urls['api']['ws'];
        const currencies = this.safeList (this.options, 'currencies', []);
        const channels: List = [];
        for (let i = 0; i < currencies.length; i++) {
            const currencyCode = this.safeString (currencies, i, '');
            channels.push ('user.portfolio.' + currencyCode);
        }
        const subscribe: Dict = {
            'jsonrpc': '2.0',
            'method': 'private/subscribe',
            'params': {
                'channels': channels,
            },
            'id': this.requestId (),
        };
        const request = this.deepExtend (subscribe, params);
        return await this.watch (url, messageHash, request, messageHash, request);
    }

    handleBalance (client: Client, message: Dict): void {
        //
        // subscription
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "user.portfolio.btc",
        //             "data": {
        //                 "total_pl": 0,
        //                 "session_upl": 0,
        //                 "session_rpl": 0,
        //                 "projected_maintenance_margin": 0,
        //                 "projected_initial_margin": 0,
        //                 "projected_delta_total": 0,
        //                 "portfolio_margining_enabled": false,
        //                 "options_vega": 0,
        //                 "options_value": 0,
        //                 "options_theta": 0,
        //                 "options_session_upl": 0,
        //                 "options_session_rpl": 0,
        //                 "options_pl": 0,
        //                 "options_gamma": 0,
        //                 "options_delta": 0,
        //                 "margin_balance": 0.0015,
        //                 "maintenance_margin": 0,
        //                 "initial_margin": 0,
        //                 "futures_session_upl": 0,
        //                 "futures_session_rpl": 0,
        //                 "futures_pl": 0,
        //                 "fee_balance": 0,
        //                 "estimated_liquidation_ratio_map": {},
        //                 "estimated_liquidation_ratio": 0,
        //                 "equity": 0.0015,
        //                 "delta_total_map": {},
        //                 "delta_total": 0,
        //                 "currency": "BTC",
        //                 "balance": 0.0015,
        //                 "available_withdrawal_funds": 0.0015,
        //                 "available_funds": 0.0015
        //             }
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const data: Dict = this.safeDict (params, 'data', {});
        this.balance['info'] = data;
        const currencyId = this.safeString (data, 'currency');
        const currencyCode = this.safeCurrencyCode (currencyId);
        const balance = this.parseBalance (data);
        if (currencyCode !== undefined) {
            this.balance[currencyCode] = balance;
        }
        const messageHash = 'balance';
        client.resolve (this.balance, messageHash);
    }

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
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const url = this.urls['api']['ws'];
        const interval = this.safeString (params, 'interval', '100ms');
        const paramsOmitted: Dict = this.omit (params, 'interval');
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (interval === 'raw') {
            await this.authenticate ();
        }
        const marketId = this.safeString (market, 'id', '');
        const channel = 'ticker.' + marketId + '.' + interval;
        const message: Dict = {
            'jsonrpc': '2.0',
            'method': 'public/subscribe',
            'params': {
                'channels': [ 'ticker.' + marketId + '.' + interval ],
            },
            'id': this.requestId (),
        };
        const request = this.deepExtend (message, paramsOmitted);
        return await this.watch (url, channel, request, channel, request);
    }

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
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const url = this.urls['api']['ws'];
        const interval = this.safeString (params, 'interval', '100ms');
        const paramsOmitted: Dict = this.omit (params, 'interval');
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (interval === 'raw') {
            await this.authenticate ();
        }
        const channels: List = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const market = this.market (symbolsNormalized[i]);
            channels.push ('ticker.' + this.safeString (market, 'id', '') + '.' + interval);
        }
        const message: Dict = {
            'jsonrpc': '2.0',
            'method': 'public/subscribe',
            'params': {
                'channels': channels,
            },
            'id': this.requestId (),
        };
        const request = this.deepExtend (message, paramsOmitted);
        const newTickers = await this.watchMultiple (url, channels, request, channels, request);
        if (this.newUpdates) {
            const tickers: Dict = {};
            const newTickersSymbol = this.safeString (newTickers, 'symbol');
            if (newTickersSymbol !== undefined) {
                tickers[newTickersSymbol] = newTickers;
            }
            return tickers;
        }
        return this.filterByArray (this.tickers, 'symbol', symbolsNormalized);
    }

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
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<boolean> {
        return await this.unWatchTickers ([ symbol ], params);
    }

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
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<boolean> {
        const interval = this.safeString (params, 'interval', '100ms');
        const paramsOmitted: Dict = this.omit (params, 'interval');
        return await this.unsubscribeMultipleWrapper ('ticker', 'ticker', interval, symbols, paramsOmitted);
    }

    handleTicker (client: Client, message: Dict): void {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "ticker.BTC_USDC-PERPETUAL.raw",
        //             "data": {
        //                 "timestamp": 1655393725040,
        //                 "stats": [Object],
        //                 "state": "open",
        //                 "settlement_price": 21729.5891,
        //                 "open_interest": 164.501,
        //                 "min_price": 20792.9376,
        //                 "max_price": 21426.225,
        //                 "mark_price": 21109.555,
        //                 "last_price": 21132,
        //                 "instrument_name": "BTC_USDC-PERPETUAL",
        //                 "index_price": 21122.3937,
        //                 "funding_8h": -0.00022427,
        //                 "estimated_delivery_price": 21122.3937,
        //                 "current_funding": -0.00010782,
        //                 "best_bid_price": 21106,
        //                 "best_bid_amount": 1.143,
        //                 "best_ask_price": 21113,
        //                 "best_ask_amount": 0.327
        //             }
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const data: Dict = this.safeDict (params, 'data', {});
        const marketId = this.safeString (data, 'instrument_name');
        const symbol = this.safeSymbol (marketId);
        const ticker = this.parseTicker (data);
        const messageHash = this.safeString (params, 'channel');
        this.tickers[symbol] = ticker;
        client.resolve (ticker, messageHash);
    }

    /**
     * @method
     * @name deribit#watchBidsAsks
     * @see https://docs.deribit.com/subscriptions/market-data/quoteinstrument_name
     * @description watches best bid & ask for symbols
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const url = this.urls['api']['ws'];
        const channels: List = [];
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const market = this.market (symbolsNormalized[i]);
            channels.push ('quote.' + this.safeString (market, 'id', ''));
        }
        const message: Dict = {
            'jsonrpc': '2.0',
            'method': 'public/subscribe',
            'params': {
                'channels': channels,
            },
            'id': this.requestId (),
        };
        const request = this.deepExtend (message, params);
        const newTickers = await this.watchMultiple (url, channels, request, channels, request);
        if (this.newUpdates) {
            const tickers: Dict = {};
            const newTickersSymbol = this.safeString (newTickers, 'symbol');
            if (newTickersSymbol !== undefined) {
                tickers[newTickersSymbol] = newTickers;
            }
            return tickers;
        }
        return this.filterByArray (this.bidsasks, 'symbol', symbolsNormalized);
    }

    /**
     * @method
     * @name deribit#unWatchBidsAsks
     * @description unsubscribes from the best bid & ask channel for a list of symbols
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[]} symbols unified symbols of the markets to unsubscribe from
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    override async unWatchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<boolean> {
        return await this.unsubscribeMultipleWrapper ('bidsasks', 'quote', undefined, symbols, params);
    }

    handleBidAsk (client: Client, message: Dict): void {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "quote.BTC_USDT",
        //             "data": {
        //                 "best_bid_amount": 0.026,
        //                 "best_ask_amount": 0.026,
        //                 "best_bid_price": 63908,
        //                 "best_ask_price": 63940,
        //                 "instrument_name": "BTC_USDT",
        //                 "timestamp": 1727765131750
        //             }
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const data: Dict = this.safeDict (params, 'data', {});
        const ticker = this.parseWsBidAsk (data);
        const symbol = ticker['symbol'];
        this.bidsasks[symbol as string] = ticker;
        const messageHash = this.safeString (params, 'channel');
        client.resolve (ticker, messageHash);
    }

    parseWsBidAsk (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'instrument_name');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger (ticker, 'timestamp');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'ask': this.safeString (ticker, 'best_ask_price'),
            'askVolume': this.safeString (ticker, 'best_ask_amount'),
            'bid': this.safeString (ticker, 'best_bid_price'),
            'bidVolume': this.safeString (ticker, 'best_bid_amount'),
            'info': ticker,
        }, marketResolved);
    }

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
    override async watchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        params['callerMethodName'] = 'watchTrades';
        return await this.watchTradesForSymbols ([ symbol ], since, limit, params);
    }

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
    override async watchTradesForSymbols (symbols: string[], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const [ interval, paramsInterval ] = this.handleOptionStringAndParams (params, 'watchTradesForSymbols', 'interval', '100ms');
        if (interval === 'raw') {
            await this.authenticate ();
        }
        const trades: ArrayCache = await this.watchMultipleWrapper ('trades', interval, symbols, paramsInterval);
        const first = this.safeDict (trades, 0);
        const tradeSymbol = this.safeString (first, 'symbol');
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (tradeSymbol, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "trades.BTC_USDC-PERPETUAL.100ms",
        //             "data": [{
        //                 "trade_seq": 501899,
        //                 "trade_id": "USDC-2436803",
        //                 "timestamp": 1655397355998,
        //                 "tick_direction": 2,
        //                 "price": 21026,
        //                 "mark_price": 21019.9719,
        //                 "instrument_name": "BTC_USDC-PERPETUAL",
        //                 "index_price": 21031.7847,
        //                 "direction": "buy",
        //                 "amount": 0.049
        //             }]
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const channel = this.safeString (params, 'channel', '');
        const parts = channel.split ('.');
        const marketId = this.safeString (parts, 1);
        const symbol = this.safeSymbol (marketId);
        const market = this.safeMarket (marketId);
        const trades: Dict[] = this.safeList (params, 'data', []);
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[symbol] = new ArrayCache (limit);
        }
        const stored = this.trades[symbol];
        for (let i = 0; i < trades.length; i++) {
            const parsed = this.parseTrade (this.safeDict (trades, i, {}), market);
            stored.append (parsed);
        }
        const interval = this.safeString (parts, 2, '');
        const messageHash = 'trades|' + symbol + '|' + interval;
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name deribit#watchMyADLEvents
     * @description watch the authenticated account's ADL position transfer notifications, including transfers received as a counterparty; side is the account's resulting buy or sell position side, and isolated subaccounts are not included
     * @see https://docs.deribit.com/subscriptions/user/userliquidation
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events to return
     * @param {object} [params] extra parameters specific to the exchange API
     * @returns {object[]} a fresh batch of ADL execution and transfer notifications
     */
    override async watchMyADLEvents (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        await this.authenticate ();
        const symbolResolved = (symbol === undefined) ? undefined : this.symbol (symbol);
        const messageHash = (symbolResolved === undefined) ? 'myADLEvents' : 'myADLEvents:' + symbolResolved;
        const request: Dict = {
            'jsonrpc': '2.0',
            'method': 'private/subscribe',
            'params': { 'channels': [ 'user.liquidation' ] },
            'id': this.requestId (),
        };
        const message = this.deepExtend (request, params);
        const events = await this.watch (this.urls['api']['ws'], messageHash, message, 'user.liquidation', message) as ADLEvent[];
        return this.filterBySymbolSinceLimit (events, symbolResolved, since, limit, true);
    }

    handleMyADLEvent (client: Client, message: Dict): void {
        const params = this.safeDict (message, 'params', {});
        const entry = this.safeDict (params, 'data', {});
        const state = this.safeString (entry, 'state');
        if ((state !== 'adl_transfer') && (state !== 'adl_transfer_received')) {
            return;
        }
        const timestamp = this.safeInteger (entry, 'timestamp');
        const marketId = this.safeString (entry, 'instrument_name');
        const market = this.safeMarket (marketId);
        const price = this.safeString (entry, 'price');
        let amount = this.safeString (entry, 'amount');
        const inverse = this.safeBool (market, 'inverse', false);
        const option = this.safeBool (market, 'option', false);
        if (inverse && !option) {
            amount = Precise.stringDiv (amount, price);
        }
        const event: ADLEvent = {
            'info': entry,
            'id': undefined,
            'type': 'execution',
            'symbol': this.safeString (market, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'side': this.safeString (entry, 'direction'),
            'price': this.parseNumber (price),
            'amount': this.parseNumber (amount),
        };
        this.handleADLEvents (client, [ event ], true);
    }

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
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<boolean> {
        return await this.unWatchTradesForSymbols ([ symbol ], params);
    }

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
    override async unWatchTradesForSymbols (symbols: string[], params: Dict = {}): Promise<boolean> {
        const [ interval, paramsInterval ] = this.handleOptionStringAndParams (params, 'watchTradesForSymbols', 'interval', '100ms');
        return await this.unsubscribeMultipleWrapper ('trades', 'trades', interval, symbols, paramsInterval);
    }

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
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.authenticate (params);
        if (symbol !== undefined) {
            await this.loadMarkets ();
        }
        const symbolResolved = (symbol !== undefined) ? this.symbol (symbol) : undefined;
        const url = this.urls['api']['ws'];
        const interval = this.safeString (params, 'interval', 'raw');
        const paramsOmitted: Dict = this.omit (params, 'interval');
        const channel = 'user.trades.any.any.' + interval;
        const message: Dict = {
            'jsonrpc': '2.0',
            'method': 'private/subscribe',
            'params': {
                'channels': [ channel ],
            },
            'id': this.requestId (),
        };
        const request = this.deepExtend (message, paramsOmitted);
        const trades: ArrayCache = await this.watch (url, channel, request, channel, request);
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limit, true);
    }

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
    override async unWatchMyTrades (symbol: Str = undefined, params: Dict = {}): Promise<boolean> {
        const interval = this.safeString (params, 'interval', 'raw');
        const paramsOmitted: Dict = this.omit (params, 'interval');
        const channel = 'user.trades.any.any.' + interval;
        return await this.unsubscribePrivateChannel ('myTrades', channel, paramsOmitted);
    }

    handleMyTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "user.trades.any.any.raw",
        //             "data": [{
        //                 "trade_seq": 149546319,
        //                 "trade_id": "219381310",
        //                 "timestamp": 1655421193564,
        //                 "tick_direction": 0,
        //                 "state": "filled",
        //                 "self_trade": false,
        //                 "reduce_only": false,
        //                 "profit_loss": 0,
        //                 "price": 20236.5,
        //                 "post_only": false,
        //                 "order_type": "market",
        //                 "order_id": "46108941243",
        //                 "matching_id": null,
        //                 "mark_price": 20233.96,
        //                 "liquidity": "T",
        //                 "instrument_name": "BTC-PERPETUAL",
        //                 "index_price": 20253.31,
        //                 "fee_currency": "BTC",
        //                 "fee": 2.5e-7,
        //                 "direction": "buy",
        //                 "amount": 10
        //             }]
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const channel = this.safeString (params, 'channel', '');
        const trades = this.safeList (params, 'data', []);
        let cachedTrades = this.myTrades;
        if (cachedTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            cachedTrades = new ArrayCacheBySymbolById (limit);
        }
        const parsed = this.parseTrades (trades);
        const marketIds: Dict = {};
        for (let i = 0; i < parsed.length; i++) {
            const trade = parsed[i];
            cachedTrades.append (trade);
            const symbol = this.safeString (trade, 'symbol');
            marketIds[symbol as string] = true;
        }
        client.resolve (cachedTrades, channel);
    }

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
    override async watchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        params['callerMethodName'] = 'watchOrderBook';
        return await this.watchOrderBookForSymbols ([ symbol ], limit, params);
    }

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
    override async watchOrderBookForSymbols (symbols: string[], limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        const [ interval, paramsInterval ] = this.handleOptionStringAndParams (params, 'watchOrderBookForSymbols', 'interval', '100ms');
        if (interval === 'raw') {
            await this.authenticate ();
        }
        // for more info on useDepthEndpoint, see comment in .options
        const [ useDepthEndpoint, paramsUseDepthEndpoint ] = this.handleOptionBoolAndParams (paramsInterval, 'watchOrderBookForSymbols', 'useDepthEndpoint', false);
        const [ depth, paramsDepth ] = this.handleOptionStringAndParams (paramsUseDepthEndpoint, 'watchOrderBookForSymbols', 'depth', '20');
        const [ group, paramsGroup ] = this.handleOptionStringAndParams (paramsDepth, 'watchOrderBookForSymbols', 'group', 'none');
        if (useDepthEndpoint) {
            const depthDescriptor: string = group + '.' + depth + '.' + interval;
            const depthOrderbook: WsOrderBook = await this.watchMultipleWrapper ('book', depthDescriptor, symbols, paramsGroup);
            return depthOrderbook.limit ();
        }
        const orderbook: WsOrderBook = await this.watchMultipleWrapper ('book', interval, symbols, paramsUseDepthEndpoint);
        return orderbook.limit ();
    }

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
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<boolean> {
        return await this.unWatchOrderBookForSymbols ([ symbol ], params);
    }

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
    override async unWatchOrderBookForSymbols (symbols: string[], params: Dict = {}): Promise<boolean> {
        const [ interval, paramsInterval ] = this.handleOptionStringAndParams (params, 'watchOrderBookForSymbols', 'interval', '100ms');
        const [ useDepthEndpoint, paramsUseDepthEndpoint ] = this.handleOptionBoolAndParams (paramsInterval, 'watchOrderBookForSymbols', 'useDepthEndpoint', false);
        const [ depth, paramsDepth ] = this.handleOptionStringAndParams (paramsUseDepthEndpoint, 'watchOrderBookForSymbols', 'depth', '20');
        const [ group, paramsGroup ] = this.handleOptionStringAndParams (paramsDepth, 'watchOrderBookForSymbols', 'group', 'none');
        let descriptor = interval;
        if (useDepthEndpoint) {
            descriptor = group + '.' + depth + '.' + interval;
        }
        let paramsResolved: Dict = paramsUseDepthEndpoint;
        if (useDepthEndpoint) {
            paramsResolved = paramsGroup;
        }
        return await this.unsubscribeMultipleWrapper ('orderbook', 'book', descriptor, symbols, paramsResolved);
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        //  snapshot
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "book.BTC_USDC-PERPETUAL.raw",
        //             "data": {
        //                 "type": "snapshot",
        //                 "timestamp": 1655395057025,
        //                 "instrument_name": "BTC_USDC-PERPETUAL",
        //                 "change_id": 1550694837,
        //                 "bids": [
        //                     ["new", 20987, 0.487],
        //                     ["new", 20986, 0.238],
        //                 ],
        //                 "asks": [
        //                     ["new", 20999, 0.092],
        //                     ["new", 21000, 1.238],
        //                 ]
        //             }
        //         }
        //     }
        //
        //  change
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "book.BTC_USDC-PERPETUAL.raw",
        //             "data": {
        //                 "type": "change",
        //                 "timestamp": 1655395168086,
        //                 "prev_change_id": 1550724481,
        //                 "instrument_name": "BTC_USDC-PERPETUAL",
        //                 "change_id": 1550724483,
        //                 "bids": [
        //                     ["new", 20977, 0.109],
        //                     ["delete", 20975, 0]
        //                 ],
        //                 "asks": []
        //             }
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const data: Dict = this.safeDict (params, 'data', {});
        const channel = this.safeString (params, 'channel');
        const parts = (channel as string).split ('.');
        let descriptor = '';
        const partsLength = parts.length;
        const isDetailed = partsLength === 5;
        if (isDetailed) {
            const interval = this.safeString (parts, 4, '');
            descriptor = this.safeString (parts, 2, '') + '.' + this.safeString (parts, 3, '') + '.' + interval;
        } else {
            descriptor = this.safeString (parts, 2, '');
        }
        const marketId = this.safeString (data, 'instrument_name');
        const symbol = this.safeSymbol (marketId);
        const timestamp = this.safeInteger (data, 'timestamp');
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.countedOrderBook ();
        }
        const storedOrderBook = this.orderbooks[symbol];
        const asks = this.safeList (data, 'asks', []);
        const bids = this.safeList (data, 'bids', []);
        this.handleDeltas (storedOrderBook['asks'], asks);
        this.handleDeltas (storedOrderBook['bids'], bids);
        storedOrderBook['nonce'] = timestamp;
        storedOrderBook['timestamp'] = timestamp;
        storedOrderBook['datetime'] = this.iso8601 (timestamp);
        storedOrderBook['symbol'] = symbol;
        const messageHash = 'book|' + symbol + '|' + descriptor;
        client.resolve (storedOrderBook, messageHash);
    }

    cleanOrderBook (data: Dict): Dict {
        const bids = this.safeList (data, 'bids', []);
        const asks = this.safeList (data, 'asks', []);
        const cleanedBids: List = [];
        for (let i = 0; i < bids.length; i++) {
            const bid = this.safeList (bids, i, []);
            cleanedBids.push ([ bid[1], bid[2] ]);
        }
        const cleanedAsks: List = [];
        for (let i = 0; i < asks.length; i++) {
            const ask = this.safeList (asks, i, []);
            cleanedAsks.push ([ ask[1], ask[2] ]);
        }
        data['bids'] = cleanedBids;
        data['asks'] = cleanedAsks;
        return data;
    }

    override handleDelta (bookside: OrderBookSide, delta: List): void {
        const price = this.safeNumber (delta, 1);
        const amount = this.safeNumber (delta, 2);
        const action = this.safeString (delta, 0);
        if (action === 'new' || action === 'change') {
            bookside.storeArray ([ price, amount, 1 ]);
        } else if (action === 'delete') {
            bookside.storeArray ([ price, amount, 0 ]);
        }
    }

    override handleDeltas (bookside: OrderBookSide, deltas: List): void {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta (bookside, deltas[i]);
        }
    }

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
    override async watchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.authenticate (params);
        const symbolResolved = (symbol !== undefined) ? this.symbol (symbol) : undefined;
        const url = this.urls['api']['ws'];
        const currency = this.safeString (params, 'currency', 'any');
        const interval = this.safeString (params, 'interval', 'raw');
        const kind = this.safeString (params, 'kind', 'any');
        const paramsOmitted: Dict = this.omit (params, 'interval', 'currency', 'kind');
        const channel = 'user.orders.' + kind + '.' + currency + '.' + interval;
        const message: Dict = {
            'jsonrpc': '2.0',
            'method': 'private/subscribe',
            'params': {
                'channels': [ channel ],
            },
            'id': this.requestId (),
        };
        const request = this.deepExtend (message, paramsOmitted);
        const orders: ArrayCache = await this.watch (url, channel, request, channel, request);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limitResolved, true);
    }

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
    override async unWatchOrders (symbol: Str = undefined, params: Dict = {}): Promise<boolean> {
        const currency = this.safeString (params, 'currency', 'any');
        const interval = this.safeString (params, 'interval', 'raw');
        const kind = this.safeString (params, 'kind', 'any');
        const paramsOmitted: Dict = this.omit (params, 'interval', 'currency', 'kind');
        const channel = 'user.orders.' + kind + '.' + currency + '.' + interval;
        return await this.unsubscribePrivateChannel ('orders', channel, paramsOmitted);
    }

    handleOrders (client: Client, message: Dict): void {
        // Does not return a snapshot of current orders
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "user.orders.any.any.raw",
        //             "data": {
        //                 "web": true,
        //                 "time_in_force": "good_til_cancelled",
        //                 "replaced": false,
        //                 "reduce_only": false,
        //                 "profit_loss": 0,
        //                 "price": 50000,
        //                 "post_only": false,
        //                 "order_type": "limit",
        //                 "order_state": "open",
        //                 "order_id": "46094375191",
        //                 "max_show": 10,
        //                 "last_update_timestamp": 1655401625037,
        //                 "label": '',
        //                 "is_liquidation": false,
        //                 "instrument_name": "BTC-PERPETUAL",
        //                 "filled_amount": 0,
        //                 "direction": "sell",
        //                 "creation_timestamp": 1655401625037,
        //                 "commission": 0,
        //                 "average_price": 0,
        //                 "api": false,
        //                 "amount": 10
        //             }
        //         }
        //     }
        //
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheBySymbolById (limit);
        }
        const params: Dict = this.safeDict (message, 'params', {});
        const channel = this.safeString (params, 'channel', '');
        const dataList = this.safeList (params, 'data');
        let orders: Order[] = [];
        if (dataList !== undefined) {
            orders = this.parseOrders (dataList) as Order[];
        } else {
            const data = this.safeDict (params, 'data', {});
            const order = this.parseOrder (data);
            orders = [ order ] as Order[];
        }
        const cachedOrders = this.orders;
        for (let i = 0; i < orders.length; i++) {
            cachedOrders.append (orders[i]);
        }
        client.resolve (this.orders, channel);
    }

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
    override async watchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolValue: string = this.symbol (symbol);
        const ohlcvs = await this.watchOHLCVForSymbols ([ [ symbolValue, timeframe ] ], since, limit, params);
        const bySymbol: Dict = ohlcvs[symbolValue];
        return bySymbol[timeframe];
    }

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
    override async watchOHLCVForSymbols (symbolsAndTimeframes: string[][], since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Dictionary<Dictionary<OHLCV[]>>> {
        const symbolsLength = symbolsAndTimeframes.length;
        if (symbolsLength === 0 || !Array.isArray (symbolsAndTimeframes[0])) {
            throw new ArgumentsRequired (this.id + " watchOHLCVForSymbols() requires a an array of symbols and timeframes, like  [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]");
        }
        const [ symbol, timeframe, candles ] = await this.watchMultipleWrapper ('chart.trades', undefined, symbolsAndTimeframes, params);
        let limitResolved = limit;
        if (this.newUpdates) {
            limitResolved = candles.getLimit (symbol, limit);
        }
        const filtered = this.filterBySinceLimit (candles, since, limitResolved, 0, true);
        return this.createOHLCVObject (symbol, timeframe, filtered);
    }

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
    override async unWatchOHLCV (symbol: string, timeframe: string = '1m', params: Dict = {}): Promise<boolean> {
        return await this.unWatchOHLCVForSymbols ([ [ symbol, timeframe ] ], params);
    }

    /**
     * @method
     * @name deribit#unWatchOHLCVForSymbols
     * @description unsubscribes from the candlestick channel for a list of symbols and timeframes
     * @see https://docs.deribit.com/api-reference/subscription-management/public-unsubscribe
     * @param {string[][]} symbolsAndTimeframes array of arrays containing unified symbols and timeframes to unsubscribe from, example [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {boolean} status of the unwatch request
     */
    override async unWatchOHLCVForSymbols (symbolsAndTimeframes: string[][], params: Dict = {}): Promise<boolean> {
        const symbolsLength = symbolsAndTimeframes.length;
        if (symbolsLength === 0 || !Array.isArray (symbolsAndTimeframes[0])) {
            throw new ArgumentsRequired (this.id + " unWatchOHLCVForSymbols() requires a an array of symbols and timeframes, like  [['BTC/USDT', '1m'], ['LTC/USDT', '5m']]");
        }
        return await this.unsubscribeMultipleWrapper ('ohlcv', 'chart.trades', undefined, symbolsAndTimeframes, params);
    }

    handleOHLCV (client: Client, message: Dict): void {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "chart.trades.BTC_USDC-PERPETUAL.1",
        //             "data": {
        //                 "volume": 0,
        //                 "tick": 1655403420000,
        //                 "open": 20951,
        //                 "low": 20951,
        //                 "high": 20951,
        //                 "cost": 0,
        //                 "close": 20951
        //             }
        //         }
        //     }
        //
        const params: Dict = this.safeDict (message, 'params', {});
        const channel = this.safeString (params, 'channel', '');
        const parts = channel.split ('.');
        const marketId = this.safeString (parts, 2);
        const rawTimeframe = this.safeString (parts, 3);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const wsOptions: Dict = this.options['ws'];
        const timeframes: Dict = this.safeDict (wsOptions, 'timeframes', {});
        const unifiedTimeframe = this.findTimeframe (rawTimeframe, timeframes);
        this.ohlcvs[symbol] = this.safeDict (this.ohlcvs, symbol, {});
        if (!((unifiedTimeframe as string) in this.ohlcvs[symbol])) {
            const limit = this.safeInteger (this.options, 'OHLCVLimit', 1000);
            this.ohlcvs[symbol][unifiedTimeframe as string] = new ArrayCacheByTimestamp (limit);
        }
        const stored = this.ohlcvs[symbol][unifiedTimeframe as string];
        const ohlcv: Dict = this.safeDict (params, 'data', {});
        // data contains a single OHLCV candle
        const parsed = this.parseWsOHLCV (ohlcv, market);
        stored.append (parsed);
        const resolveData = [ symbol, unifiedTimeframe, stored ];
        const messageHash = 'chart.trades|' + symbol + '|' + this.safeString (parts, 3, '');
        client.resolve (resolveData, messageHash);
    }

    override parseWsOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //    {
        //        "c": "28909.0",
        //        "o": "28915.4",
        //        "h": "28915.4",
        //        "l": "28896.1",
        //        "v": "27.6919",
        //        "T": 1696687499999,
        //        "t": 1696687440000
        //    }
        //
        return [
            this.safeInteger (ohlcv, 'tick'),
            this.safeNumber (ohlcv, 'open'),
            this.safeNumber (ohlcv, 'high'),
            this.safeNumber (ohlcv, 'low'),
            this.safeNumber (ohlcv, 'close'),
            this.safeNumber (ohlcv, 'volume'),
        ];
    }

    async watchMultipleWrapper (name: 'trades', subscription: Str, symbolsArray: string[], params?: Dict): Promise<ArrayCache>;
    async watchMultipleWrapper (name: 'book', subscription: Str, symbolsArray: string[], params?: Dict): Promise<WsOrderBook>;
    async watchMultipleWrapper (name: 'chart.trades', subscription: Str, symbolsArray: string[][], params?: Dict): Promise<[string, string, ArrayCacheByTimestamp]>;
    async watchMultipleWrapper (name: string, subscription: Str, symbolsArray?: NullableList, params?: Dict): Promise<unknown>;
    async watchMultipleWrapper (channelName: string, channelDescriptor: Str, symbolsArray: NullableList = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const url = this.urls['api']['ws'];
        const rawSubscriptions: List = [];
        const messageHashes: List = [];
        if (symbolsArray === undefined) {
            throw new ArgumentsRequired (this.id + ' watchMultipleWrapper() symbolsArray is required');
        }
        const isOHLCV = (channelName === 'chart.trades');
        const symbols = isOHLCV ? this.getListFromArrayIndex (symbolsArray, 0) : symbolsArray;
        const marketSymbols = this.marketSymbols (symbols, undefined, false);
        for (let i = 0; i < marketSymbols.length; i++) {
            let market: Market = undefined;
            let currentDescriptor: string = '';
            if (isOHLCV) {
                const currentPair = this.safeList (symbolsArray, i, []);
                market = this.market (this.safeString (currentPair, 0));
                const unifiedTf = this.safeString (currentPair, 1);
                const exchangeTf = this.safeString (this.timeframes, unifiedTf, unifiedTf);
                if (exchangeTf !== undefined) {
                    currentDescriptor = exchangeTf;
                }
            } else {
                market = this.market (this.safeString (symbolsArray, i));
                if (channelDescriptor !== undefined) {
                    currentDescriptor = channelDescriptor;
                }
            }
            const message = channelName + '.' + this.safeString (market, 'id', '') + '.' + currentDescriptor;
            rawSubscriptions.push (message);
            messageHashes.push (channelName + '|' + market['symbol'] + '|' + currentDescriptor);
        }
        const request: Dict = {
            'jsonrpc': '2.0',
            'method': 'public/subscribe',
            'params': {
                'channels': rawSubscriptions,
            },
            'id': this.requestId (),
        };
        const extendedRequest = this.deepExtend (request, params);
        const maxMessageByteLimit = 32767; // 'Message Too Big: limit 32768B'
        const jsonedText = this.json (extendedRequest);
        if (jsonedText.length >= maxMessageByteLimit) {
            throw new ExchangeError (this.id + ' requested subscription length over limit, try to reduce symbols amount');
        }
        return await this.watchMultiple (url, messageHashes, extendedRequest, rawSubscriptions);
    }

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
    async unsubscribeMultipleWrapper (topic: string, channelName: string, channelDescriptor: Str, symbolsArray: NullableList, params: Dict = {}): Promise<boolean> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbolsArray === undefined) {
            throw new ArgumentsRequired (this.id + ' unsubscribeMultipleWrapper() requires a symbols argument');
        }
        const url = this.urls['api']['ws'];
        const isOHLCV = (topic === 'ohlcv');
        // ticker and quote futures are keyed by the raw channel name, the other ones by channel|symbol|descriptor
        const hashIsChannel = (topic === 'ticker') || (topic === 'bidsasks');
        const symbols = isOHLCV ? this.getListFromArrayIndex (symbolsArray, 0) : symbolsArray;
        const symbolsNormalized: string[] = this.marketSymbols (symbols, undefined, false);
        const entries: List = isOHLCV ? symbolsArray : symbolsNormalized;
        const entriesLength = entries.length;
        const wsOptions: Dict = this.safeDict (this.options, 'ws', {});
        const wsTimeframes: Dict = this.safeDict (wsOptions, 'timeframes', {});
        const symbolsAndTimeframes: List = [];
        const rawSubscriptions: string[] = [];
        const subMessageHashes: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < entriesLength; i++) {
            let market: Market = undefined;
            let currentDescriptor: Str = channelDescriptor;
            if (isOHLCV) {
                const currentPair = this.safeList (entries, i, []);
                market = this.market (this.safeString (currentPair, 0));
                const unifiedTimeframe = this.safeString (currentPair, 1);
                currentDescriptor = this.safeString (this.timeframes, unifiedTimeframe, unifiedTimeframe);
                // the candles are cached under the timeframe the message handler resolves from the raw resolution
                let cacheTimeframe = this.findTimeframe (currentDescriptor, wsTimeframes);
                if (cacheTimeframe === undefined) {
                    cacheTimeframe = unifiedTimeframe;
                }
                symbolsAndTimeframes.push ([ this.safeString (market, 'symbol', ''), cacheTimeframe ]);
            } else {
                market = this.market (this.safeString (entries, i));
            }
            const marketId = this.safeString (market, 'id', '');
            const symbol = this.safeString (market, 'symbol', '');
            let rawSubscription = channelName + '.' + marketId;
            let subMessageHash = channelName + '|' + symbol;
            if (currentDescriptor !== undefined) {
                rawSubscription = rawSubscription + '.' + currentDescriptor;
                subMessageHash = subMessageHash + '|' + currentDescriptor;
            }
            if (hashIsChannel) {
                subMessageHash = rawSubscription;
            }
            rawSubscriptions.push (rawSubscription);
            subMessageHashes.push (subMessageHash);
            messageHashes.push ('unsubscribe:' + subMessageHash);
        }
        const requestId = this.requestId ();
        const requestIdString = requestId.toString ();
        const channels: Dict = {
            'channels': rawSubscriptions,
        };
        const request: Dict = {
            'jsonrpc': '2.0',
            'method': 'public/unsubscribe',
            'params': channels,
            'id': requestId,
        };
        // the acknowledgement carries only the request id, so the pending unsubscription is stored under it
        const subscription: Dict = {
            'unsubscribe': true,
            'id': requestIdString,
            'topic': topic,
            'symbols': symbolsNormalized,
            'symbolsAndTimeframes': symbolsAndTimeframes,
            'messageHashes': messageHashes,
            'subMessageHashes': subMessageHashes,
            'subscribeHashes': rawSubscriptions,
        };
        const extendedRequest = this.deepExtend (request, params);
        return await this.watchMultiple (url, messageHashes, extendedRequest, [ requestIdString ], subscription);
    }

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
    async unsubscribePrivateChannel (topic: string, channel: string, params: Dict = {}): Promise<boolean> {
        await this.authenticate ();
        const url = this.urls['api']['ws'];
        const unsubHash = 'unsubscribe:' + channel;
        const requestId = this.requestId ();
        const requestIdString = requestId.toString ();
        const channelsList: string[] = [ channel ];
        const channels: Dict = {
            'channels': channelsList,
        };
        const request: Dict = {
            'jsonrpc': '2.0',
            'method': 'private/unsubscribe',
            'params': channels,
            'id': requestId,
        };
        const messageHashes: string[] = [ unsubHash ];
        const symbols: string[] = [];
        // the acknowledgement carries only the request id, so the pending unsubscription is stored under it
        const subscription: Dict = {
            'unsubscribe': true,
            'id': requestIdString,
            'topic': topic,
            'symbols': symbols,
            'messageHashes': messageHashes,
            'subMessageHashes': channelsList,
            'subscribeHashes': channelsList,
        };
        const extendedRequest = this.deepExtend (request, params);
        return await this.watch (url, unsubHash, extendedRequest, requestIdString, subscription);
    }

    handleUnSubscription (client: Client, subscription: Dict): void {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "id": 3,
        //         "result": ["trades.BTC_USDC-PERPETUAL.100ms"],
        //         "usIn": "1655393625889396",
        //         "usOut": "1655393625889518",
        //         "usDiff": 122,
        //         "testnet": false
        //     }
        //
        const messageHashes = this.safeList (subscription, 'messageHashes', []);
        const subMessageHashes = this.safeList (subscription, 'subMessageHashes', []);
        const subscribeHashes = this.safeList (subscription, 'subscribeHashes', []);
        for (let i = 0; i < messageHashes.length; i++) {
            const unsubHash = this.safeString (messageHashes, i);
            const subHash = this.safeString (subMessageHashes, i);
            const subscribeHash = this.safeString (subscribeHashes, i, '');
            // subscriptions are keyed by the raw channel name, which differs from the message hash
            if (subscribeHash in client.subscriptions) {
                delete client.subscriptions[subscribeHash];
            }
            this.cleanUnsubscription (client, subHash, unsubHash);
        }
        this.cleanCache (subscription);
        const requestId = this.safeString (subscription, 'id', '');
        if (requestId in client.subscriptions) {
            delete client.subscriptions[requestId];
        }
    }

    override handleMessage (client: Client, message: Dict): void {
        //
        // error
        //     {
        //         "jsonrpc": "2.0",
        //         "id": 1,
        //         "error": {
        //             "message": "Invalid params",
        //             "data": {
        //                 "reason": "invalid format",
        //                 "param": "nonce"
        //             },
        //             "code": -32602
        //         },
        //         "usIn": "1655391709417993",
        //         "usOut": "1655391709418049",
        //         "usDiff": 56,
        //         "testnet": false
        //     }
        //
        // subscribe
        //     {
        //         "jsonrpc": "2.0",
        //         "id": 2,
        //         "result": ["ticker.BTC_USDC-PERPETUAL.raw"],
        //         "usIn": "1655393625889396",
        //         "usOut": "1655393625889518",
        //         "usDiff": 122,
        //         "testnet": false
        //     }
        //
        // notification
        //     {
        //         "jsonrpc": "2.0",
        //         "method": "subscription",
        //         "params": {
        //             "channel": "ticker.BTC_USDC-PERPETUAL.raw",
        //             "data": {
        //                 "timestamp": 1655393724752,
        //                 "stats": [Object],
        //                 "state": "open",
        //                 "settlement_price": 21729.5891,
        //                 "open_interest": 164.501,
        //                 "min_price": 20792.9001,
        //                 "max_price": 21426.1864,
        //                 "mark_price": 21109.4757,
        //                 "last_price": 21132,
        //                 "instrument_name": "BTC_USDC-PERPETUAL",
        //                 "index_price": 21122.3937,
        //                 "funding_8h": -0.00022427,
        //                 "estimated_delivery_price": 21122.3937,
        //                 "current_funding": -0.00011158,
        //                 "best_bid_price": 21106,
        //                 "best_bid_amount": 1.143,
        //                 "best_ask_price": 21113,
        //                 "best_ask_amount": 0.402
        //             }
        //         }
        //     }
        //
        const error = this.safeDict (message, 'error');
        if (error !== undefined) {
            const exception = new ExchangeError (this.id + ' ' + this.json (error));
            // an error reply to an unsubscribe request rejects the pending unWatch call
            const errorId = this.safeString (message, 'id', '');
            const pending = this.safeDict (client.subscriptions, errorId);
            if ((pending !== undefined) && this.safeBool (pending, 'unsubscribe', false)) {
                const pendingHashes = this.safeList (pending, 'messageHashes', []);
                for (let i = 0; i < pendingHashes.length; i++) {
                    const pendingHash = this.safeString (pendingHashes, i, '');
                    client.reject (exception, pendingHash);
                }
                delete client.subscriptions[errorId];
                return;
            }
            const liquidationSubscription = this.safeDict (client.subscriptions, 'user.liquidation');
            const liquidationId = this.safeString (liquidationSubscription, 'id');
            if ((liquidationId !== undefined) && (errorId === liquidationId)) {
                const hashes = Object.keys (client.futures);
                for (let i = 0; i < hashes.length; i++) {
                    const hash = hashes[i];
                    if ((hash === 'myADLEvents') || (hash.indexOf ('myADLEvents:') === 0)) {
                        client.reject (exception, hash);
                    }
                }
                delete client.subscriptions['user.liquidation'];
                return;
            }
            throw exception;
        }
        const params = this.safeDict (message, 'params');
        const channel = this.safeString (params, 'channel');
        if (channel !== undefined) {
            const parts = channel.split ('.');
            const topic = this.safeString (parts, 0, '');
            const userChannel = (topic === 'user') ? this.safeString (parts, 1, '') : '';
            if (topic === 'ticker') {
                this.handleTicker (client, message);
            } else if (topic === 'quote') {
                this.handleBidAsk (client, message);
            } else if (topic === 'book') {
                this.handleOrderBook (client, message);
            } else if (topic === 'trades') {
                this.handleTrades (client, message);
            } else if (topic === 'chart') {
                this.handleOHLCV (client, message);
            } else if (userChannel === 'trades') {
                this.handleMyTrades (client, message);
            } else if (userChannel === 'liquidation') {
                this.handleMyADLEvent (client, message);
            } else if (userChannel === 'portfolio') {
                this.handleBalance (client, message);
            } else if (userChannel === 'orders') {
                this.handleOrders (client, message);
            } else {
                throw new NotSupported (this.id + ' no handler found for this message ' + this.json (message));
            }
            return;
        }
        const messageId = this.safeString (message, 'id');
        if ((messageId !== undefined) && (messageId in client.subscriptions)) {
            const subscription = this.safeDict (client.subscriptions, messageId);
            if ((subscription !== undefined) && this.safeBool (subscription, 'unsubscribe', false)) {
                this.handleUnSubscription (client, subscription);
                return;
            }
        }
        const result: Dict = this.safeDict (message, 'result', {});
        const accessToken = this.safeString (result, 'access_token');
        if (accessToken !== undefined) {
            this.handleAuthenticationMessage (client, message);
        }
    }

    handleAuthenticationMessage (client: Client, message: Dict): Dict {
        //
        //     {
        //         "jsonrpc": "2.0",
        //         "id": 1,
        //         "result": {
        //             "token_type": "bearer",
        //             "scope": "account:read_write block_trade:read_write connection custody:read_write mainaccount name:ccxt trade:read_write wallet:read_write",
        //             "refresh_token": "1686927372328.1EzFBRmt.logRQWXkPA1oE_Tk0gRsls9Hau7YN6a321XUBnxvR4x6cryhbkKcniUJU-czA8_zKXrqQGpQmfoDwhLIjIsWCvRuu6otbg-LKWlrtTX1GQqLcPaTTHAdZGTMV-HM8HiS03QBd9MIXWRfF53sKj2hdR9nZPZ6MH1XrkpAZPB_peuEEB9wlcc3elzWEZFtCmiy1fnQ8TPHwAJMt3nuUmEcMLt_-F554qrsg_-I66D9xMiifJj4dBemdPfV_PkGPRIwIoKlxDjyv2-xfCw-4eKyo6Hu1m2h6gT1DPOTxSXcBgfBQjpi-_uY3iAIj7U6xjC46PHthEdquhEuCTZl7UfCRZSAWwZA",
        //             "expires_in": 31536000,
        //             "access_token": "1686923272328.1CkwEx-u.qHradpIulmuoeboKMEi8PkQ1_4DF8yFE2zywBTtkD32sruVC53b1HwL5OWRuh2nYAndXff4xuXIMRkkEfMAFCeq24prihxxinoS8DDVkKBxedGx4CUPJFeXjmh7wuRGqQOLg1plXOpbF3fwF2KPEkAuETwcpcVY6K9HUVjutNRfxFe2TR7CvuS9x8TATvoPeu7H1ezYl-LkKSaRifdTXuwituXgp4oDbPRyQLniEBWuYF9rY7qbABxuOJlXI1VZ63u7Bh0mGWei-KeVeqHGNpy6OgrFRPXPxa9_U7vaxCyHW3zZ9959TQ1QUMLWtUX-NLBEv3BT5eCieW9HORYIOKfsgkpd3"
        //         },
        //         "usIn": "1655391872327712",
        //         "usOut": "1655391872328515",
        //         "usDiff": 803,
        //         "testnet": false
        //     }
        //
        const messageHash = 'authenticated';
        client.resolve (message, messageHash);
        return message;
    }

    async authenticate (params: Dict = {}): Promise<unknown> {
        const url = this.urls['api']['ws'];
        const client = this.client (url);
        const time = this.milliseconds ();
        const timeString = this.numberToString (time);
        const nonce = timeString;
        const messageHash = 'authenticated';
        if (!(messageHash in client.subscriptions)) {
            this.checkRequiredCredentials ();
            const requestId = this.requestId ();
            const lineBreak = "\n"; // eslint-disable-line quotes
            const signature = this.hmac (this.encode (timeString + lineBreak + nonce + lineBreak), this.encode (this.secret), sha256);
            const request: Dict = {
                'jsonrpc': '2.0',
                'id': requestId,
                'method': 'public/auth',
                'params': {
                    'grant_type': 'client_signature',
                    'client_id': this.apiKey,
                    'timestamp': time,
                    'signature': signature,
                    'nonce': nonce,
                    'data': '',
                },
            };
            const future = await this.watch (url, messageHash, this.extend (request, params), messageHash);
            client.subscriptions[messageHash] = future;
        }
        return client.subscriptions[messageHash];
    }
}
