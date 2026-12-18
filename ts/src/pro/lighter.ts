//  ---------------------------------------------------------------------------

import Precise from '../base/Precise.js';
import { ExchangeError, NotSupported, UnsubscribeError } from '../base/errors.js';
import type { ADLEvent, Balances, Dict, FeeString, Int, Liquidation, Order, OrderBook, Str, Strings, Ticker, Tickers, Trade, Market, OrderType, OrderSide, Num, int, BalanceAccount } from '../base/types.js';
import { ArrayCache, ArrayCacheBySymbolById } from '../base/ws/Cache.js';
import Client from '../base/ws/Client.js';
import lighterRest from '../lighter.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderBookSide } from '../base/ws/OrderBookSide.js';

//  ---------------------------------------------------------------------------

export default class lighter extends lighterRest {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'has': {
                'ws': true,
                'watchTicker': true,
                'watchMarkPrice': true,
                'watchMarkPrices': true,
                'watchTickers': true,
                'watchBidsAsks': false,
                'watchOrderBook': true,
                'watchTrades': true,
                'watchADLEvent': true,
                'watchADLEvents': true,
                'watchMyADLEvent': true,
                'watchMyADLEvents': true,
                'watchTradesForSymbols': false,
                'watchOrderBookForSymbols': false,
                'watchBalance': true,
                'watchLiquidations': true,
                'watchLiquidationsForSymbols': false,
                'watchMyLiquidations': false,
                'watchMyLiquidationsForSymbols': false,
                'watchOHLCV': false,
                'watchOHLCVForSymbols': false,
                'watchOrders': true,
                'watchMyTrades': true,
                'watchPositions': false,
                'watchFundingRate': false,
                'watchFundingRates': false,
                'unWatchOrderBook': true,
                'unWatchTicker': true,
                'unWatchTickers': true,
                'unWatchTrades': true,
                'unWatchMyTrades': true,
                'unWatchMarkPrice': true,
                'unWatchMarkPrices': true,
                'unWatchOrders': true,
                'createOrderWs': true,
                'cancelOrderWs': true,
                'cancelAllOrdersWs': true,
            },
            'urls': {
                'api': {
                    'ws': 'wss://mainnet.zklighter.elliot.ai/stream',
                },
                'test': {
                    'ws': 'wss://testnet.zklighter.elliot.ai/stream',
                },
            },
            'options': {
                'requestId': this.createSafeDictionary (),
            },
        });
    }

    getMessageHash (unifiedChannel: string, symbol: Str = undefined, extra: Str = undefined): string {
        let hash = unifiedChannel;
        if (symbol !== undefined) {
            hash += '::' + symbol;
        } else {
            hash += 's'; // tickers, orderbooks, ohlcvs ...
        }
        if (extra !== undefined) {
            hash += '::' + extra;
        }
        return hash;
    }

    async subscribePublic (messageHash: string, params: Dict = {}): Promise<unknown> {
        const url = this.urls['api']['ws'];
        const request: Dict = {
            'type': 'subscribe',
        };
        const subscription: Dict = {
            'messageHash': messageHash,
            'params': params,
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
    }

    async subscribePublicMultiple (messageHashes: string[], params: Dict = {}): Promise<Ticker> {
        const url = this.urls['api']['ws'];
        const request: Dict = {
            'type': 'subscribe',
        };
        const subscription: Dict = {
            'messageHashes': messageHashes,
            'params': params,
        };
        return await this.watchMultiple (url, messageHashes, this.extend (request, params), messageHashes, subscription);
    }

    async unsubscribe (messageHash: string, params: Dict = {}): Promise<unknown> {
        const url = this.urls['api']['ws'];
        const request: Dict = {
            'type': 'unsubscribe',
        };
        const subscription: Dict = {
            'messageHash': messageHash,
            'params': params,
        };
        return await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
    }

    async subscribePrivate (messageHash: string, params: Dict = {}): Promise<unknown> {
        await this.preLoadLighterLibrary ();
        const request: Dict = this.extend (params, { 'auth': this.createAuth (params) });
        return await this.subscribePublic (messageHash, request);
    }

    override handleDelta (bookside: OrderBookSide, delta: Dict): void {
        const price = this.safeFloat (delta, 'price');
        const amount = this.safeFloat (delta, 'size');
        bookside.store (price, amount);
    }

    override handleDeltas (bookside: OrderBookSide, deltas: Dict[]): void {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta (bookside, deltas[i]);
        }
    }

    handleOrderBookMessage (client: Client, message: Dict, orderbook: WsOrderBook): WsOrderBook {
        const data = this.safeDict (message, 'order_book', {});
        this.handleDeltas (orderbook['asks'], this.safeList (data, 'asks', []));
        this.handleDeltas (orderbook['bids'], this.safeList (data, 'bids', []));
        orderbook['nonce'] = this.safeInteger (data, 'offset');
        const timestamp = this.safeInteger (message, 'timestamp');
        orderbook['timestamp'] = timestamp;
        orderbook['datetime'] = this.iso8601 (timestamp);
        return orderbook;
    }

    handleOrderBook (client: Client, message: Dict): void {
        //
        // {
        //     "channel": "order_book:0",
        //     "offset": 11413309,
        //     "order_book": {
        //         "code": 0,
        //         "asks": [
        //             {
        //                 "price": "2979.64",
        //                 "size": "61.9487"
        //             }
        //         ],
        //         "bids": [
        //             {
        //                 "price": "2979.36",
        //                 "size": "0.0000"
        //             }
        //         ],
        //         "offset": 11413309,
        //         "nonce": 3107818665
        //     },
        //     "timestamp": 1763448665923,
        //     "type": "update/order_book"
        // }
        //
        const data = this.safeDict (message, 'order_book', {});
        const channel = this.safeString (message, 'channel', '');
        const parts = channel.split (':');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        const timestamp = this.safeInteger (message, 'timestamp');
        if (!(symbol in this.orderbooks)) {
            this.orderbooks[symbol] = this.orderBook ();
        }
        const orderbook = this.orderbooks[symbol];
        const type = this.safeString (message, 'type', '');
        if (type === 'subscribed/order_book') {
            const parsed = this.parseOrderBook (data, symbol, timestamp, 'bids', 'asks', 'price', 'size');
            parsed['nonce'] = this.safeInteger (data, 'offset');
            orderbook.reset (parsed);
        } else if (type === 'update/order_book') {
            this.handleOrderBookMessage (client, message, orderbook);
        }
        const messageHash = this.getMessageHash ('orderbook', symbol);
        client.resolve (orderbook, messageHash);
    }

    /**
     * @method
     * @name lighter#watchOrderBook
     * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#order-book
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
        const request: Dict = {
            'channel': 'order_book/' + this.safeString (market, 'id', ''),
        };
        const messageHash = this.getMessageHash ('orderbook', symbolValue);
        const orderbook = await this.subscribePublic (messageHash, this.extend (request, params)) as WsOrderBook;
        return orderbook.limit ();
    }

    /**
     * @method
     * @name lighter#unWatchOrderBook
     * @description unWatches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#order-book
     * @param {string} symbol unified symbol of the market
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async unWatchOrderBook (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        const request: Dict = {
            'channel': 'order_book/' + this.safeString (market, 'id', ''),
        };
        const subMessageHash = this.getMessageHash ('orderbook', symbolValue);
        const messageHash = 'unsubscribe:' + subMessageHash;
        return await this.unsubscribe (messageHash, this.extend (request, params));
    }

    handleTicker (client: Client, message: Dict): void {
        //
        // watchTicker
        //     {
        //         "channel": "market_stats:0",
        //         "market_stats": {
        //             "market_id": 0,
        //             "index_price": "3015.56",
        //             "mark_price": "3013.91",
        //             "open_interest": "122736286.659423",
        //             "open_interest_limit": "72057594037927936.000000",
        //             "funding_clamp_small": "0.0500",
        //             "funding_clamp_big": "4.0000",
        //             "last_trade_price": "3013.13",
        //             "current_funding_rate": "0.0012",
        //             "funding_rate": "0.0012",
        //             "funding_timestamp": 1763532000004,
        //             "daily_base_token_volume": 643235.2763,
        //             "daily_quote_token_volume": 1983505435.673896,
        //             "daily_price_low": 2977.42,
        //             "daily_price_high": 3170.81,
        //             "daily_price_change": -0.3061987051035322
        //         },
        //         "type": "update/market_stats"
        //     }
        //
        // watchTickers
        // {
        //     "channel": "market_stats:all",
        //     "market_stats": {
        //         "96": {
        //             "market_id": 96,
        //             "index_price": "1.15901",
        //             "mark_price": "1.15954",
        //             "open_interest": "19392952.260530",
        //             "open_interest_limit": "50000000000000.000000",
        //             "funding_clamp_small": "0.0500",
        //             "funding_clamp_big": "4.0000",
        //             "last_trade_price": "1.15955",
        //             "current_funding_rate": "0.0000",
        //             "funding_rate": "0.0000",
        //             "funding_timestamp": 1763532000004,
        //             "daily_base_token_volume": 117634224.1,
        //             "daily_quote_token_volume": 136339744.383989,
        //             "daily_price_low": 1.15774,
        //             "daily_price_high": 1.16105,
        //             "daily_price_change": -0.004311757299805109
        //         }
        //     },
        //     "type": "update/market_stats"
        // }
        //
        const data = this.safeDict (message, 'market_stats', {});
        const channel = this.safeString (message, 'channel');
        if (channel === 'market_stats:all') {
            const marketIds = Object.keys (data);
            for (let i = 0; i < marketIds.length; i++) {
                const marketId = marketIds[i];
                const market = this.safeMarket (marketId);
                const symbol = market['symbol'];
                const ticker = this.parseTicker (this.safeDict (data, marketId, {}), market);
                this.tickers[symbol] = ticker;
                client.resolve (ticker, this.getMessageHash ('ticker', symbol));
                client.resolve (ticker, this.getMessageHash ('ticker'));
            }
        } else {
            const marketId = this.safeString (data, 'market_id');
            const market = this.safeMarket (marketId);
            const symbol = market['symbol'];
            const ticker = this.parseTicker (data, market);
            this.tickers[symbol] = ticker;
            client.resolve (ticker, this.getMessageHash ('ticker', symbol));
        }
    }

    /**
     * @method
     * @name lighter#watchTicker
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @param {string} symbol unified symbol of the market to fetch the ticker for, swap markets only, the market_stats channel does not serve spot markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        if (!market['swap']) {
            throw new NotSupported (this.id + ' watchTicker() is only supported for swap markets');
        }
        const request: Dict = {
            'channel': 'market_stats/' + this.safeString (market, 'id', ''),
        };
        const messageHash = this.getMessageHash ('ticker', symbolValue);
        return await this.subscribePublic (messageHash, this.extend (request, params)) as Ticker;
    }

    /**
     * @method
     * @name lighter#unWatchTicker
     * @description unWatches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @param {string} symbol unified symbol of the market to fetch the ticker for, swap markets only, the market_stats channel does not serve spot markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchTicker (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const symbolValue: string = market['symbol'];
        if (!market['swap']) {
            throw new NotSupported (this.id + ' unWatchTicker() is only supported for swap markets');
        }
        const request: Dict = {
            'channel': 'market_stats/' + this.safeString (market, 'id', ''),
        };
        const subMessageHash = this.getMessageHash ('ticker', symbolValue);
        const messageHash = 'unsubscribe:' + subMessageHash;
        return await this.unsubscribe (messageHash, this.extend (request, params));
    }

    /**
     * @method
     * @name lighter#watchTickers
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @description watches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @param {string[]} [symbols] unified symbols of the markets to fetch the ticker for, swap markets only, the market_stats channel does not serve spot markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true, true);
        const firstMarket = this.getMarketFromSymbols (symbolsNormalized);
        if ((firstMarket !== undefined) && (!this.safeBool (firstMarket, 'swap', false))) {
            throw new NotSupported (this.id + ' watchTickers() is only supported for swap markets');
        }
        const request: Dict = {
            'channel': 'market_stats/all',
        };
        const messageHashes: string[] = [];
        let symbolsLength = 0;
        if (symbolsNormalized !== undefined) {
            symbolsLength = symbolsNormalized.length;
        }
        if ((symbolsNormalized === undefined) || (symbolsLength === 0)) {
            messageHashes.push (this.getMessageHash ('ticker'));
        } else {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const symbol = symbolsNormalized[i];
                messageHashes.push (this.getMessageHash ('ticker', symbol));
            }
        }
        const newTicker = await this.subscribePublicMultiple (messageHashes, this.extend (request, params));
        if (this.newUpdates) {
            const result: Dict = {};
            const newTickerSymbol = this.safeString (newTicker, 'symbol');
            if (newTickerSymbol !== undefined) {
                result[newTickerSymbol] = newTicker;
            }
            return result;
        }
        return this.filterByArray (this.tickers, 'symbol', symbolsNormalized);
    }

    /**
     * @method
     * @name lighter#unWatchTickers
     * @description unWatches a price ticker, a statistical calculation with the information calculated over the past 24 hours for all markets of a specific list
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @param {string[]} [symbols] unified symbols of the markets to fetch the ticker for, swap markets only, the market_stats channel does not serve spot markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true, true);
        const firstMarket = this.getMarketFromSymbols (symbolsNormalized);
        if ((firstMarket !== undefined) && (!this.safeBool (firstMarket, 'swap', false))) {
            throw new NotSupported (this.id + ' unWatchTickers() is only supported for swap markets');
        }
        const request: Dict = {
            'channel': 'market_stats/all',
        };
        const subMessageHash = this.getMessageHash ('ticker');
        const messageHash = 'unsubscribe:' + subMessageHash;
        return await this.unsubscribe (messageHash, this.extend (request, params));
    }

    /**
     * @method
     * @name lighter#watchMarkPrice
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @description watches a mark price
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchMarkPrice (symbol: string, params: Dict = {}): Promise<Ticker> {
        return await this.watchTicker (symbol, params);
    }

    /**
     * @method
     * @name lighter#watchMarkPrices
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @description watches mark prices
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async watchMarkPrices (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        return await this.watchTickers (symbols, params);
    }

    /**
     * @method
     * @name lighter#unWatchMarkPrice
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @description unWatches a mark price
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchMarkPrice (symbol: string, params: Dict = {}): Promise<unknown> {
        return await this.unWatchTicker (symbol, params);
    }

    /**
     * @method
     * @name lighter#unWatchMarkPrices
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#market-stats
     * @description unWatches mark prices
     * @param {string[]} [symbols] unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async unWatchMarkPrices (symbols: Strings = undefined, params: Dict = {}): Promise<unknown> {
        return await this.unWatchTickers (symbols, params);
    }

    override parseWsTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //     {
        //         "trade_id": 526801155,
        //         "tx_hash": "1998d9df580acb7540aa141cc369d6ef926d003b3062196d2007bca15f978ab208e0caae4ac5872b",
        //         "type": "trade",
        //         "market_id": 0,
        //         "size": "0.0346",
        //         "price": "3028.85",
        //         "usd_amount": "104.798210",
        //         "ask_id": 281475673670566,
        //         "bid_id": 562949291740362,
        //         "ask_client_id": 76303170,
        //         "bid_client_id": 27601,
        //         "ask_account_id": 99349,
        //         "bid_account_id": 243008,
        //         "is_maker_ask": false,
        //         "block_height": 102322769,
        //         "timestamp": 1763623734215,
        //         "taker_position_size_before": "0.0346",
        //         "taker_entry_quote_before": "104.359926",
        //         "taker_initial_margin_fraction_before": 500,
        //         "taker_position_sign_changed": true,
        //         "maker_fee": 20,
        //         "maker_position_size_before": "2.1277",
        //         "maker_entry_quote_before": "6444.179555",
        //         "maker_initial_margin_fraction_before": 200
        //     }
        //
        const timestamp = this.safeInteger (trade, 'timestamp');
        const tradeId = this.safeString (trade, 'trade_id');
        const priceString = this.safeString (trade, 'price');
        const amountString = this.safeString (trade, 'size');
        const isMakerAsk = this.safeBool (trade, 'is_maker_ask', false);
        let side: Str = 'sell';
        if (isMakerAsk) {
            side = 'buy';
        }
        return this.safeTrade ({
            'info': trade,
            'id': tradeId,
            'order': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeSymbol (undefined, market),
            'type': undefined,
            'side': side,
            'takerOrMaker': 'taker',
            'price': priceString,
            'amount': amountString,
            'cost': this.safeString (trade, 'usd_amount'),
            'fee': undefined,
        }, market);
    }

    handleTrades (client: Client, message: Dict): void {
        //
        //     {
        //         "channel": "trade:0",
        //         "liquidation_trades": [],
        //         "nonce": 3159738569,
        //         "trades": [
        //             {
        //                 "trade_id": 526801155,
        //                 "tx_hash": "1998d9df580acb7540aa141cc369d6ef926d003b3062196d2007bca15f978ab208e0caae4ac5872b",
        //                 "type": "trade",
        //                 "market_id": 0,
        //                 "size": "0.0346",
        //                 "price": "3028.85",
        //                 "usd_amount": "104.798210",
        //                 "ask_id": 281475673670566,
        //                 "bid_id": 562949291740362,
        //                 "ask_client_id": 76303170,
        //                 "bid_client_id": 27601,
        //                 "ask_account_id": 99349,
        //                 "bid_account_id": 243008,
        //                 "is_maker_ask": false,
        //                 "block_height": 102322769,
        //                 "timestamp": 1763623734215,
        //                 "taker_position_size_before": "0.0346",
        //                 "taker_entry_quote_before": "104.359926",
        //                 "taker_initial_margin_fraction_before": 500,
        //                 "taker_position_sign_changed": true,
        //                 "maker_fee": 20,
        //                 "maker_position_size_before": "2.1277",
        //                 "maker_entry_quote_before": "6444.179555",
        //                 "maker_initial_margin_fraction_before": 200
        //             }
        //         ],
        //         "type": "subscribed/trade"
        //     }
        //
        const liquidationData = this.safeList (message, 'liquidation_trades', []);
        const liquidationDataLength = liquidationData.length;
        if (liquidationDataLength > 0) {
            this.handleLiquidation (client, message);
        }
        const data: Dict[] = this.safeList (message, 'trades', []);
        const channel = this.safeString (message, 'channel', '');
        const parts = channel.split (':');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const symbol: string = this.safeString (market, 'symbol', '');
        if (!(symbol in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            // keyed by trade id so a trade resent by the exchange (e.g. in the
            // subscribed/trade snapshot after a resubscribe) is not stored twice
            this.trades[symbol] = new ArrayCacheBySymbolById (limit);
        }
        const stored = this.trades[symbol];
        const dataLength = data.length;
        const events: ADLEvent[] = [];
        for (let i = 0; i < dataLength; i++) {
            const iReversed = this.parseToInt (dataLength - 1 - i);
            const raw = this.safeDict (data, iReversed, {});
            const trade = this.parseWsTrade (raw, market);
            if ((this.safeString (raw, 'type') === 'deleverage') && (this.safeString (message, 'type') !== 'subscribed/trade')) {
                events.push (this.parseADLTrade (trade));
            }
            stored.append (trade);
        }
        if (this.safeString (message, 'type') !== 'subscribed/trade') {
            for (let i = 0; i < liquidationDataLength; i++) {
                const raw = this.safeDict (liquidationData, i, {});
                if (this.safeString (raw, 'type') === 'deleverage') {
                    events.push (this.parseADLTrade (this.parseWsTrade (raw, market)));
                }
            }
        }
        this.handleADLEvents (client, events, false);
        const messageHash = this.getMessageHash ('trade', symbol);
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name lighter#watchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#trade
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
        const request: Dict = {
            'channel': 'trade/' + this.safeString (market, 'id', ''),
        };
        const messageHash = this.getMessageHash ('trade', symbolValue);
        const trades = await this.subscribePublic (messageHash, this.extend (request, params)) as ArrayCacheBySymbolById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolValue, limit);
        }
        return this.filterBySinceLimit (trades, since, limitResolved, 'timestamp', true);
    }

    /**
     * @method
     * @name lighter#unWatchTrades
     * @description unsubscribe from the trades channel
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#trade
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async unWatchTrades (symbol: string, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'channel': 'trade/' + this.safeString (market, 'id', ''),
        };
        const subMessageHash = this.getMessageHash ('trade', market['symbol']);
        const messageHash = 'unsubscribe:' + subMessageHash;
        return await this.unsubscribe (messageHash, this.extend (request, params));
    }

    override parseWsOrderTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //     {
        //         "trade_id": 526801155,
        //         "tx_hash": "1998d9df580acb7540aa141cc369d6ef926d003b3062196d2007bca15f978ab208e0caae4ac5872b",
        //         "type": "trade",
        //         "market_id": 0,
        //         "size": "0.0346",
        //         "price": "3028.85",
        //         "usd_amount": "104.798210",
        //         "ask_id": 281475673670566,
        //         "bid_id": 562949291740362,
        //         "ask_client_id": 76303170,
        //         "bid_client_id": 27601,
        //         "ask_account_id": 99349,
        //         "bid_account_id": 243008,
        //         "is_maker_ask": false,
        //         "block_height": 102322769,
        //         "timestamp": 1763623734215,
        //         "taker_position_size_before": "0.0346",
        //         "taker_entry_quote_before": "104.359926",
        //         "taker_initial_margin_fraction_before": 500,
        //         "taker_position_sign_changed": true,
        //         "maker_fee": 20,
        //         "maker_position_size_before": "2.1277",
        //         "maker_entry_quote_before": "6444.179555",
        //         "maker_initial_margin_fraction_before": 200
        //     }
        //
        const timestamp = this.safeInteger (trade, 'timestamp');
        const tradeId = this.safeString (trade, 'trade_id');
        const priceString = this.safeString (trade, 'price');
        const amountString = this.safeString (trade, 'size');
        const costString = this.safeString (trade, 'usd_amount');
        const isMakerAsk = this.safeBool (trade, 'is_maker_ask', false);
        const accountIndex = this.safeInteger (trade, 'accountIndex');
        const bidAccountId = this.safeInteger (trade, 'bid_account_id');
        const askAccountId = this.safeInteger (trade, 'ask_account_id');
        let side: Str = undefined;
        let order: Str = undefined;
        let takerOrMaker: Str = undefined;
        if (accountIndex !== undefined) {
            if (bidAccountId === accountIndex) {
                // Own trades should use the account's order side
                side = 'buy';
                order = this.safeString (trade, 'bid_id');
                takerOrMaker = isMakerAsk ? 'taker' : 'maker';
            } else if (askAccountId === accountIndex) {
                side = 'sell';
                order = this.safeString (trade, 'ask_id');
                takerOrMaker = isMakerAsk ? 'maker' : 'taker';
            }
        }
        // public trades use Lighter's taker-side convention
        if (side === undefined) {
            side = isMakerAsk ? 'buy' : 'sell';
        }
        let fee: FeeString = undefined;
        if (takerOrMaker !== undefined) {
            let feeRateRaw: Str = undefined;
            if (takerOrMaker === 'maker') {
                feeRateRaw = this.safeString (trade, 'maker_fee');
            } else {
                feeRateRaw = this.safeString (trade, 'taker_fee');
            }
            const feeRate = (feeRateRaw !== undefined) ? Precise.stringDiv (feeRateRaw, '1000000') : '0';
            const feeAmount = Precise.stringMul (costString, feeRate);
            fee = {
                'cost': feeAmount,
                'currency': 'USDC',
                'rate': feeRate,
            };
        }
        return this.safeTrade ({
            'info': trade,
            'id': tradeId,
            'order': order,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeSymbol (undefined, market),
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': priceString,
            'amount': amountString,
            'cost': costString,
            'fee': fee,
        }, market);
    }

    /**
     * @ignore
     * @method
     * @name lighter#parseADLTrade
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

    /**
     * @method
     * @name lighter#watchADLEvents
     * @description watches public auto-deleveraging executions
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#trade
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of ADL event structures
     */
    override async watchADLEvents (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const marketId = this.safeString (market, 'id', '');
        const request: Dict = { 'type': 'subscribe', 'channel': 'trade/' + marketId };
        const subscriptionHash = this.getMessageHash ('trade', market['symbol']);
        const events = await this.watch (this.urls['api']['ws'], 'adlEvents:' + market['symbol'], this.extend (request, params), subscriptionHash, {
            'params': this.omit (request, 'type'),
            'messageHash': subscriptionHash,
            'adlMessageHash': 'adlEvents:' + market['symbol'],
        }) as ADLEvent[];
        return this.filterBySinceLimit (events, since, limit, 'timestamp', true);
    }

    /**
     * @method
     * @name lighter#watchMyADLEvents
     * @description watches account auto-deleveraging executions
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#account-all-trades
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest event timestamp in milliseconds
     * @param {int} [limit] maximum number of events
     * @param {object} [params] extra exchange-specific parameters
     * @param {int} [params.accountIndex] account index
     * @returns {object[]} a list of ADL event structures
     */
    override async watchMyADLEvents (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<ADLEvent[]> {
        await this.loadMarkets ();
        const [ accountIndex, query ] = await this.handleAccountIndex (params, 'watchMyADLEvents', 'accountIndex', 'account_index');
        const symbolResolved = (symbol === undefined) ? undefined : this.symbol (symbol);
        const messageHash = (symbolResolved === undefined) ? 'myADLEvents' : 'myADLEvents:' + symbolResolved;
        const request: Dict = { 'type': 'subscribe', 'channel': 'account_all_trades/' + this.numberToString (accountIndex) };
        const subscriptionHash = this.getMessageHash ('myTrades', symbolResolved);
        const events = await this.watch (this.urls['api']['ws'], messageHash, this.extend (request, query), subscriptionHash, {
            'params': this.omit (request, 'type'),
            'messageHash': subscriptionHash,
            'adlMessageHash': messageHash,
        }) as ADLEvent[];
        return this.filterBySymbolSinceLimit (events, symbolResolved, since, limit, true);
    }

    handleMyTrades (client: Client, message: Dict): boolean {
        //
        //     {
        //         "channel": "account_all_trades:723310",
        //         "trades": {
        //              13: [{
        //                  "trade_id": 526801155,
        //                  "tx_hash": "1998d9df580acb7540aa141cc369d6ef926d003b3062196d2007bca15f978ab208e0caae4ac5872b",
        //                  "type": "trade",
        //                  "market_id": 0,
        //                  "size": "0.0346",
        //                  "price": "3028.85",
        //                  "usd_amount": "104.798210",
        //                  "ask_id": 281475673670566,
        //                  "bid_id": 562949291740362,
        //                  "ask_client_id": 76303170,
        //                  "bid_client_id": 27601,
        //                  "ask_account_id": 99349,
        //                  "bid_account_id": 243008,
        //                  "is_maker_ask": false,
        //                  "block_height": 102322769,
        //                  "timestamp": 1763623734215,
        //                  "taker_position_size_before": "0.0346",
        //                  "taker_entry_quote_before": "104.359926",
        //                  "taker_initial_margin_fraction_before": 500,
        //                  "taker_position_sign_changed": true,
        //                  "maker_fee": 20,
        //                  "maker_position_size_before": "2.1277",
        //                  "maker_entry_quote_before": "6444.179555",
        //                  "maker_initial_margin_fraction_before": 200
        //              }]
        //         },
        //         "type": "update/account_all_trades"
        //     }
        //
        const channel = this.safeString (message, 'channel', '');
        const parts = channel.split (':');
        const accountIndex = this.safeString (parts, 1);
        // PHP decodes a market-id-keyed object as a list when its keys start at zero.
        const data: Dict = this.safeValue (message, 'trades', {}); // eslint-disable-line ccxt-safe/no-safe-value
        const marketIds = Object.keys (data);
        const idsLength = marketIds.length;
        if (idsLength === 0) {
            return false; // nothing to process
        }
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCache (limit);
        }
        const stored = this.myTrades;
        const messageHash = this.getMessageHash ('myTrades');
        const events: ADLEvent[] = [];
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            const market = this.safeMarket (marketId);
            const trades: Dict[] = this.safeList (data, marketId, []);
            const tradesLength = trades.length;
            for (let j = 0; j < tradesLength; j++) {
                const jReversed: int = tradesLength - 1 - j;
                const tradeRaw: Dict = this.safeDict (trades, jReversed, {});
                if ((this.safeString (tradeRaw, 'type') === 'deleverage') && (this.safeString (message, 'type') !== 'subscribed/account_all_trades')) {
                    const adlTrade = this.parseWsOrderTrade (this.extend (tradeRaw, { 'accountIndex': this.parseToInt (accountIndex) }), market);
                    const event = this.parseADLTrade (adlTrade);
                    event['info'] = this.extend (tradeRaw);
                    events.push (event);
                }
                tradeRaw['accountIndex'] = accountIndex;
                const trade = this.parseWsOrderTrade (tradeRaw, market);
                stored.append (trade);
                const symbol = trade['symbol'];
                if (symbol !== undefined) {
                    const symbolSpecificMessageHash = this.getMessageHash ('myTrades', symbol);
                    client.resolve (stored, symbolSpecificMessageHash);
                }
            }
        }
        this.handleADLEvents (client, events, true);
        client.resolve (stored, messageHash);
        return true;
    }

    /**
     * @method
     * @name lighter#watchMyTrades
     * @description subscribe to recent trades of an account.
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#account-all-trades
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ accountIndex, paramsAccountIndex ] = await this.handleAccountIndex (params, 'watchMyTrades', 'accountIndex', 'account_index');
        let messageHash = this.getMessageHash ('myTrades');
        let symbolResolved: Str = undefined;
        if (symbol !== undefined) {
            const market = this.market (symbol);
            symbolResolved = market['symbol'];
            messageHash = this.getMessageHash ('myTrades', symbolResolved);
        }
        const request: Dict = {
            'channel': 'account_all_trades/' + this.numberToString (accountIndex),
        };
        const trades = await this.subscribePublic (messageHash, this.extend (request, paramsAccountIndex)) as ArrayCache;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (symbolResolved, limit);
        }
        return this.filterBySymbolSinceLimit (trades, symbolResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name lighter#unWatchMyTrades
     * @description unsubscribe from the account trades channel
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#account-all-trades
     * @param {string} [symbol] not supported by lighter.unWatchMyTrades, the account trades channel covers every market
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountIndex] account index
     * @returns {any} status of the unwatch request
     */
    override async unWatchMyTrades (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (symbol !== undefined) {
            throw new NotSupported (this.id + ' unWatchMyTrades() does not support a symbol argument, the account trades channel covers every market, unWatch from all markets only');
        }
        const [ accountIndex, paramsAccountIndex ] = await this.handleAccountIndex (params, 'unWatchMyTrades', 'accountIndex', 'account_index');
        const subMessageHash = this.getMessageHash ('myTrades');
        const messageHash = 'unsubscribe:' + subMessageHash;
        const request: Dict = {
            'channel': 'account_all_trades/' + this.numberToString (accountIndex),
        };
        return await this.unsubscribe (messageHash, this.extend (request, paramsAccountIndex));
    }

    parseWsLiquidation (liquidation: Dict, market: Market = undefined): Liquidation | undefined {
        //
        //     {
        //         "trade_id": 526801155,
        //         "tx_hash": "1998d9df580acb7540aa141cc369d6ef926d003b3062196d2007bca15f978ab208e0caae4ac5872b",
        //         "type": "liquidation",
        //         "market_id": 0,
        //         "size": "0.0346",
        //         "price": "3028.85",
        //         "usd_amount": "104.798210",
        //         "ask_id": 281475673670566,
        //         "bid_id": 562949291740362,
        //         "ask_client_id": 76303170,
        //         "bid_client_id": 27601,
        //         "ask_account_id": 99349,
        //         "bid_account_id": 243008,
        //         "is_maker_ask": false,
        //         "block_height": 102322769,
        //         "timestamp": 1763623734215,
        //         "taker_position_size_before": "0.0346",
        //         "taker_entry_quote_before": "104.359926",
        //         "taker_initial_margin_fraction_before": 500,
        //         "taker_position_sign_changed": true,
        //         "maker_fee": 20,
        //         "maker_position_size_before": "2.1277",
        //         "maker_entry_quote_before": "6444.179555",
        //         "maker_initial_margin_fraction_before": 200
        //     }
        //
        const timestamp = this.safeInteger (liquidation, 'timestamp');
        const isMakerAsk = this.safeBool (liquidation, 'is_maker_ask', false);
        let side: Str = 'sell';
        if (isMakerAsk) {
            side = 'buy';
        }
        const contracts = this.safeString (liquidation, 'size');
        const contractSize = this.safeString (market, 'contractSize');
        const price = this.safeString (liquidation, 'price');
        const baseValue = Precise.stringMul (contracts, contractSize);
        const quoteValue = Precise.stringMul (baseValue, price);
        if (market === undefined) {
            return undefined;
        }
        return this.safeLiquidation ({
            'info': liquidation,
            'symbol': market['symbol'],
            'contracts': contracts,
            'contractSize': contractSize,
            'price': price,
            'side': side,
            'baseValue': baseValue,
            'quoteValue': quoteValue,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        });
    }

    handleLiquidation (client: Client, message: Dict): void {
        //
        //     {
        //         "channel": "trade:0",
        //         "liquidation_trades": [],
        //         "nonce": 3159738569,
        //         "trades": [
        //             {
        //                 "trade_id": 526801155,
        //                 "tx_hash": "1998d9df580acb7540aa141cc369d6ef926d003b3062196d2007bca15f978ab208e0caae4ac5872b",
        //                 "type": "trade",
        //                 "market_id": 0,
        //                 "size": "0.0346",
        //                 "price": "3028.85",
        //                 "usd_amount": "104.798210",
        //                 "ask_id": 281475673670566,
        //                 "bid_id": 562949291740362,
        //                 "ask_client_id": 76303170,
        //                 "bid_client_id": 27601,
        //                 "ask_account_id": 99349,
        //                 "bid_account_id": 243008,
        //                 "is_maker_ask": false,
        //                 "block_height": 102322769,
        //                 "timestamp": 1763623734215,
        //                 "taker_position_size_before": "0.0346",
        //                 "taker_entry_quote_before": "104.359926",
        //                 "taker_initial_margin_fraction_before": 500,
        //                 "taker_position_sign_changed": true,
        //                 "maker_fee": 20,
        //                 "maker_position_size_before": "2.1277",
        //                 "maker_entry_quote_before": "6444.179555",
        //                 "maker_initial_margin_fraction_before": 200
        //             }
        //         ],
        //         "type": "subscribed/trade"
        //     }
        //
        const data: Dict[] = this.safeList (message, 'liquidation_trades', []);
        const channel = this.safeString (message, 'channel', '');
        const parts = channel.split (':');
        const marketId = this.safeString (parts, 1);
        const market = this.safeMarket (marketId);
        const symbol = this.safeString (market, 'symbol');
        // watchLiquidations returns the batch directly, without filtering other symbols.
        const limit = this.safeInteger (this.options, 'liquidationsLimit', 1000);
        this.liquidations = new ArrayCache (limit);
        const stored = this.liquidations;
        const dataLength = data.length;
        for (let i = 0; i < dataLength; i++) {
            const iReversed = this.parseToInt (dataLength - 1 - i);
            const raw = this.safeDict (data, iReversed, {});
            const liquidation = this.parseWsLiquidation (raw, market) as Liquidation;
            stored.append (liquidation);
        }
        const messageHash = this.getMessageHash ('liquidations', symbol);
        client.resolve (stored, messageHash);
    }

    /**
     * @method
     * @name lighter#watchLiquidations
     * @description watch the public liquidations of a trading pair
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#trade
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async watchLiquidations (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'channel': 'trade/' + this.safeString (market, 'id', ''),
        };
        const messageHash = this.getMessageHash ('liquidations', symbol);
        return await this.subscribePublic (messageHash, this.extend (request, params)) as Liquidation[];
    }

    /**
     * @method
     * @name lighter#watchBalance
     * @description watch balance and get the amount of funds available for trading or funds locked in orders
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#account-all-assets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', default is 'swap'
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async watchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const defaultType = this.safeString2 (this.options, 'watchBalance', 'defaultType', 'spot');
        const [ type, paramsType ] = this.handleParamString (params, 'type', defaultType);
        const [ accountIndex, paramsAccountIndex ] = await this.handleAccountIndex (paramsType, 'watchBalance', 'accountIndex', 'account_index');
        const messageHash = this.getMessageHash ('balances', undefined, type);
        const request: Dict = {};
        if (type === 'spot') {
            request['channel'] = 'account_all_assets/' + this.numberToString (accountIndex);
            return await this.subscribePrivate (messageHash, this.extend (request, paramsAccountIndex)) as Balances;
        } else {
            request['channel'] = 'user_stats/' + this.numberToString (accountIndex);
            return await this.subscribePublic (messageHash, this.extend (request, paramsAccountIndex)) as Balances;
        }
    }

    handleBalance (client: Client, message: Dict): boolean {
        //
        //    spot balance
        //    {
        //        "assets": {
        //              "1": {
        //                    "symbol": "ETH",
        //                    "asset_id": 1,
        //                    "balance": "7.1072",
        //                    "locked_balance": "0.0000"
        //              },
        //              "3": {
        //                    "symbol": "USDC",
        //                    "asset_id": 3,
        //                    "balance": "6343.581906",
        //                    "locked_balance": "297.000000"
        //              }
        //        },
        //        "channel": "account_all_assets:1234",
        //        "timestamp": 1773158679717,
        //        "type": "update/account_all_assets"
        //    }
        //
        //    swap balance
        //    {
        //        "channel": "user_stats:10",
        //        "stats": {
        //            "collateral": "5000.00",
        //            "portfolio_value": "15000.00",
        //            "leverage": "3.0",
        //            "available_balance": "2000.00",
        //            "margin_usage": "0.80",
        //            "buying_power": "4000.00",
        //            "account_trading_mode": 1,
        //            "cross_stats":{
        //               "collateral":"0.000000",
        //               "portfolio_value":"0.000000",
        //               "leverage":"0.00",
        //               "available_balance":"0.000000",
        //               "margin_usage":"0.00",
        //               "buying_power":"0"
        //            },
        //            "total_stats":{
        //               "collateral":"0.000000",
        //               "portfolio_value":"0.000000",
        //               "leverage":"0.00",
        //               "available_balance":"0.000000",
        //               "margin_usage":"0.00",
        //               "buying_power":"0"
        //            }
        //        },
        //        "timestamp": 1773158679717,
        //        "type": "update/user_stats"
        //    }
        //
        const channel = this.safeString (message, 'channel', '');
        let type = 'spot';
        if (channel.indexOf ('user_stats:') >= 0) {
            type = 'swap';
        }
        const balance = this.safeDict (this.balance, type, {});
        if (type === 'spot') {
            const assets = this.safeDict (message, 'assets', {});
            const assetIds = Object.keys (assets);
            for (let i = 0; i < assetIds.length; i++) {
                const assetId = assetIds[i];
                const asset = this.safeDict (assets, assetId, {});
                const codeId = this.safeString (asset, 'symbol');
                const code = this.safeCurrencyCode (codeId);
                const account: BalanceAccount = this.account ();
                account['used'] = this.safeString (asset, 'locked_balance');
                account['total'] = this.safeString (asset, 'balance');
                if (code !== undefined) {
                    balance[code] = account;
                }
            }
        } else {
            const stats = this.safeDict (message, 'stats', {});
            const account: BalanceAccount = this.account ();
            account['free'] = this.safeString (stats, 'available_balance');
            account['total'] = this.safeString (stats, 'collateral');
            account['info'] = stats;
            balance['USDC'] = account;
        }
        const timestamp = this.safeInteger (message, 'timestamp');
        balance['timestamp'] = timestamp;
        balance['datetime'] = this.iso8601 (timestamp);
        this.balance[type] = this.safeBalance (balance);
        const messageHash = this.getMessageHash ('balances', undefined, type);
        client.resolve (this.balance[type], messageHash);
        return true;
    }

    /**
     * @name lighter#watchOrders
     * @description watches information on multiple orders made by the user
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#account-all-orders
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
        const [ accountIndex, paramsAccountIndex ] = await this.handleAccountIndex (params, 'watchOrders', 'accountIndex', 'account_index');
        let messageHash: Str = undefined;
        const request: Dict = {};
        if (symbol !== undefined) {
            const market = this.market (symbol);
            messageHash = this.getMessageHash ('orders', market['symbol']);
            request['channel'] = 'account_orders/' + this.safeString (market, 'id', '') + '/' + this.numberToString (accountIndex);
        } else {
            messageHash = this.getMessageHash ('orders');
            request['channel'] = 'account_all_orders/' + this.numberToString (accountIndex);
        }
        const orders = await this.subscribePrivate (messageHash, this.extend (request, paramsAccountIndex)) as ArrayCache;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (symbol, limit);
        }
        return this.filterBySymbolSinceLimit (orders, symbol, since, limitResolved, true);
    }

    /**
     * @method
     * @name lighter#unWatchOrders
     * @description unWatches information on multiple orders made by the user
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#account-all-orders
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async unWatchOrders (symbol: Str = undefined, params: Dict = {}): Promise<unknown> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ accountIndex, paramsAccountIndex ] = await this.handleAccountIndex (params, 'unWatchOrders', 'accountIndex', 'account_index');
        let subMessageHash: Str = undefined;
        const request: Dict = {};
        if (symbol !== undefined) {
            const market = this.market (symbol);
            subMessageHash = this.getMessageHash ('orders', market['symbol']);
            request['channel'] = 'account_orders/' + this.safeString (market, 'id', '') + '/' + this.numberToString (accountIndex);
        } else {
            subMessageHash = this.getMessageHash ('orders');
            request['channel'] = 'account_all_orders/' + this.numberToString (accountIndex);
        }
        const messageHash = 'unsubscribe:' + subMessageHash;
        return await this.unsubscribe (messageHash, this.extend (request, paramsAccountIndex));
    }

    requestId (url: string): int {
        const options: Dict = this.safeDict (this.options, 'requestId', {});
        const previousValue = this.safeInteger (options, url, 0);
        const newValue: int = this.sum (previousValue, 1);
        options[url] = newValue;
        this.options['requestId'] = options;
        return newValue;
    }

    /**
     * @method
     * @name lighter#createOrderWs
     * @description create a trade order
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#send-tx
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float|undefined} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'GTT' or 'IOC', default is 'GTT'
     * @param {int} [params.clientOrderId] client order id, should be unique for each order, default is a random number
     * @param {string} [params.triggerPrice] trigger price for stop loss or take profit orders, in units of the quote currency
     * @param {boolean} [params.reduceOnly] whether the order is reduce only, default false
     * @param {int} [params.nonce] nonce for the account
     * @param {int} [params.apiKeyIndex] apiKeyIndex
     * @param {int} [params.accountIndex] accountIndex
     * @param {int} [params.orderExpiry] orderExpiry
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrderWs (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        const url = this.urls['api']['ws'];
        const nextId: int = this.requestId (url);
        // the venue takes a string request id
        const requestId: string = nextId.toString ();
        const messageHash = 'jsonapi/sendtx:' + requestId;
        const [ txType, txInfo, order ] = await this.signAndCreateOrder ('createOrderWs', symbol, type, side, amount, price, params);
        const market = this.market (symbol);
        const parsedTx: Dict = this.parseJson (txInfo);
        const message: Dict = {
            'type': 'jsonapi/sendtx',
            'data': {
                'id': requestId,
                'tx_type': txType,
                'tx_info': parsedTx,
            },
        };
        const subscription: Dict = {
            'id': requestId,
        };
        const rawMessage = await this.watch (url, messageHash, message, messageHash, subscription);
        return this.parseOrder (this.extend ({}, this.deepExtend (rawMessage, order)), market);
    }

    /**
     * @method
     * @name lighter#cancelOrderWs
     * @description cancel multiple orders
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#send-tx
     * @param {string} id order id
     * @param {string} [symbol] unified market symbol, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountIndex] account index
     * @param {string} [params.apiKeyIndex] api key index
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrderWs (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        const url = this.urls['api']['ws'];
        const nextId: int = this.requestId (url);
        // the venue takes a string request id
        const requestId: string = nextId.toString ();
        const messageHash = 'jsonapi/sendtx:' + requestId;
        const [ txType, txInfo ] = await this.signAndCancelOrder ('cancelOrderWs', id, symbol, params);
        const market = this.market (symbol);
        const parsedTx: Dict = this.parseJson (txInfo);
        const message: Dict = {
            'type': 'jsonapi/sendtx',
            'data': {
                'id': requestId,
                'tx_type': txType,
                'tx_info': parsedTx,
            },
        };
        const subscription: Dict = {
            'id': requestId,
        };
        const rawMessage = await this.watch (url, messageHash, message, messageHash, subscription);
        return this.parseOrder (this.extend ({}, rawMessage), market);
    }

    /**
     * @method
     * @name lighter#cancelAllOrdersWs
     * @description cancel all open orders in a market
     * @see https://apidocs.lighter.xyz/docs/websocket-reference#send-tx
     * @param {string} [symbol] unified market symbol of the market to cancel orders in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountIndex] account index
     * @param {string} [params.apiKeyIndex] api key index
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrdersWs (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        const url = this.urls['api']['ws'];
        const nextId: int = this.requestId (url);
        // the venue takes a string request id
        const requestId: string = nextId.toString ();
        const messageHash = 'jsonapi/sendtx:' + requestId;
        const [ txType, txInfo ] = await this.signAndCancelAllOrders ('cancelAllOrdersWs', symbol, params);
        const parsedTx: Dict = this.parseJson (txInfo);
        const message: Dict = {
            'type': 'jsonapi/sendtx',
            'data': {
                'id': requestId,
                'tx_type': txType,
                'tx_info': parsedTx,
            },
        };
        const subscription: Dict = {
            'id': requestId,
        };
        const rawMessage = await this.watch (url, messageHash, message, messageHash, subscription);
        return this.parseOrders ([ rawMessage ]);
    }

    handleWsSendtxApi (client: Client, message: Dict): void {
        //
        //     {"code":200,"id":"1786459718284","predicted_execution_time_ms":1786459719662,"tx_hash":"9959d3feb30d0a89fcfd4532f071ac99a98ee1202aa2a7f2c1299932b1e540b6ecdabd2b92616a14","type":"jsonapi/sendtx"}
        //
        const id = this.safeString (message, 'id', '');
        client.resolve (message, 'jsonapi/sendtx:' + id);
    }

    handleOrders (client: Client, message: Dict): boolean {
        //
        //    {
        //        "account": {ACCOUNT_INDEX},
        //        "channel": "account_orders:{MARKET_INDEX}",
        //        "nonce": INTEGER,
        //        "orders": {
        //            "{MARKET_INDEX}": [Order] // the only present market index will be the one provided
        //        },
        //        "type": "update/account_orders"
        //    }
        //
        //    {
        //        "channel": "account_all_orders:{ACCOUNT_ID}",
        //        "orders": {
        //            "{MARKET_INDEX}": [Order]
        //        },
        //        "type": "update/account_all_orders"
        //    }
        //
        const data = this.safeDict (message, 'orders', {});
        const marketIds = Object.keys (data);
        const idsLength = marketIds.length;
        if (idsLength === 0) {
            return false; // nothing to process
        }
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCache (limit);
        }
        const stored = this.orders;
        const messageHash = this.getMessageHash ('orders');
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            const market = this.safeMarket (marketId);
            const orders: Dict[] = this.safeList (data, marketId, []);
            for (let j = 0; j < orders.length; j++) {
                const order = this.parseOrder (this.safeDict (orders, j, {}), market);
                stored.append (order);
                const symbol = order['symbol'];
                if (symbol !== undefined) {
                    const symbolSpecificMessageHash = this.getMessageHash ('orders', symbol);
                    client.resolve (stored, symbolSpecificMessageHash);
                }
            }
        }
        client.resolve (stored, messageHash);
        return true;
    }

    handleErrorMessage (client: Client, message: Dict): boolean {
        //
        //     {
        //         "error": {
        //             "code": 30005,
        //             "message": "Invalid Channel:  (marketId)"
        //         }
        //     }
        //
        //
        //     {
        //         "error": {
        //             "code": 30003,
        //             "message": "Already Subscribed to : market_stats:all"
        //         }
        //     }
        //
        //     {
        //         "error": {
        //             "code": 30002,
        //             "message": "Not Subscribed to : order_book:0"
        //         }
        //     }
        //
        const error = this.safeDict (message, 'error');
        const errorCode = this.safeString (error, 'code');
        if (errorCode === '30003') {
            // a duplicate subscribe is harmless - the server-side subscription is intact and
            // data keeps flowing, while the generic reject below would hit every pending
            // future on the connection because the venue echoes no request id,
            // same handling for the same notice on hyperliquid, apex and krakenfutures
            return true;
        }
        if (errorCode === '30002') {
            // the requested state is already reached, so the unWatch call resolves and only
            // its own channel gets cleaned up. The channel is available solely inside the
            // message text, a changed text format falls through to the generic reject below
            const notSubscribedMessage = this.safeString (error, 'message', '');
            const messageParts = notSubscribedMessage.split (' : ');
            const notSubscribedChannel = this.safeString (messageParts, 1);
            if (notSubscribedChannel !== undefined) {
                const unsubscribed: Dict = {
                    'channel': notSubscribedChannel,
                };
                this.handleUnSubscription (client, unsubscribed);
                return true;
            }
        }
        try {
            if (error !== undefined) {
                const code = this.safeString (error, 'code');
                const errorMessage = this.safeString (error, 'message');
                const feedback = this.id + ' ' + this.json (message);
                this.throwExactlyMatchedException (this.exceptions['exact'], code, feedback);
                this.throwBroadlyMatchedException (this.exceptions['broad'], errorMessage, feedback);
                // the rest handler ends with the same unconditional throw. without it an
                // unmapped code raises nothing and is dropped by the routing below,
                // leaving the request that caused it awaiting a response that never comes
                throw new ExchangeError (feedback);
            }
        } catch (e) {
            const id = this.safeString (message, 'id');
            let handled = false;
            if (id !== undefined) {
                const subscriptionsByHash: Dict = client.subscriptions;
                const subscriptionKeys = Object.keys (subscriptionsByHash);
                for (let i = 0; i < subscriptionKeys.length; i++) {
                    const subscriptionHash = subscriptionKeys[i];
                    const subscriptionId = this.safeString (client.subscriptions[subscriptionHash], 'id');
                    const subscription = this.safeString (client.subscriptions[subscriptionHash], 'subscription');
                    if (id === subscriptionId) {
                        client.reject (e, subscriptionHash);
                        if (subscriptionHash.indexOf ('trade::') === 0) {
                            client.reject (e, 'adlEvents:' + subscriptionHash.replace ('trade::', ''));
                        } else if (subscriptionHash.indexOf ('myTrades::') === 0) {
                            client.reject (e, 'myADLEvents:' + subscriptionHash.replace ('myTrades::', ''));
                        } else if (subscriptionHash === this.getMessageHash ('myTrades')) {
                            client.reject (e, 'myADLEvents');
                        }
                        handled = true;
                        if (subscription !== undefined) {
                            delete client.subscriptions[subscription];
                        }
                    }
                }
            }
            if (!handled) {
                client.reject (e);
            }
        }
        return true;
    }

    override handleMessage (client: Client, message: Dict): void {
        if (!this.handleErrorMessage (client, message)) {
            return;
        }
        const type = this.safeString (message, 'type', '');
        if (type === 'ping') {
            this.handlePing (client, message);
            return;
        }
        if (type === 'jsonapi/sendtx') {
            this.handleWsSendtxApi (client, message);
            return;
        }
        if (type === 'unsubscribed') {
            this.handleUnSubscription (client, message);
            return;
        }
        const channel = this.safeString (message, 'channel', '');
        if (channel.indexOf ('order_book:') >= 0) {
            this.handleOrderBook (client, message);
            return;
        }
        if (channel.indexOf ('market_stats:') >= 0) {
            this.handleTicker (client, message);
            return;
        }
        if (channel.indexOf ('trade:') >= 0) {
            this.handleTrades (client, message);
            return;
        }
        if (channel.indexOf ('account_all_trades:') >= 0) {
            this.handleMyTrades (client, message);
            return;
        }
        if (channel.indexOf ('account_all_assets:') >= 0) {
            this.handleBalance (client, message);
            return;
        }
        if (channel.indexOf ('user_stats:') >= 0) {
            this.handleBalance (client, message);
            return;
        }
        if (channel.indexOf ('account_orders:') >= 0) {
            this.handleOrders (client, message);
            return;
        }
        if (channel.indexOf ('account_all_orders:') >= 0) {
            this.handleOrders (client, message);
            return;
        }
        if (channel === '') {
            this.handleSubscriptionStatus (client, message);
        }
    }

    handleSubscriptionStatus (client: Client, message: Dict): Dict {
        //
        //     {
        //         "session_id": "8d354239-80e0-4b77-8763-87b6fef2f768",
        //         "type": "connected"
        //     }
        //
        return message;
    }

    handleUnSubscription (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "unsubscribed",
        //         "channel": "order_book:0"
        //     }
        //
        // the venue keys every ack by the channel name plus one id segment, whatever the
        // subscribe arity was: "account_orders/{marketId}/{accountIndex}" acks and errors as
        // "account_orders:{marketId}", so parts[1] is the market id on every family below
        //
        const channel = this.safeString (message, 'channel', '');
        const parts = channel.split (':');
        const name = this.safeString (parts, 0, '');
        const channelId = this.safeString (parts, 1);
        if (name === 'order_book') {
            this.handleOrderBookUnSubscription (client, channelId);
        } else if (name === 'market_stats') {
            this.handleTickerUnSubscription (client, channelId);
        } else if (name === 'trade') {
            this.handleTradesUnSubscription (client, channelId);
        } else if (name === 'account_all_trades') {
            this.handleMyTradesUnSubscription (client);
        } else if (name === 'account_orders') {
            this.handleOrdersUnSubscription (client, channelId);
        } else if (name === 'account_all_orders') {
            this.handleAllOrdersUnSubscription (client);
        }
    }

    handleOrderBookUnSubscription (client: Client, marketId: Str): void {
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = this.getMessageHash ('orderbook', symbol);
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.orderbooks) {
            delete this.orderbooks[symbol];
        }
    }

    handleTickerUnSubscription (client: Client, marketId: Str): void {
        if (marketId === 'all') {
            // a ticker hash is served by the one wire channel that created its subscription
            // record, so sweep by owner instead of by name prefix: a ticker::<symbol> hash
            // owned by a live market_stats/<marketId> channel must survive this ack. deleting
            // it here would make the next watchTicker re-subscribe a channel the venue still
            // considers subscribed, and its "30003 Already Subscribed" frame carries no id,
            // so handleErrorMessage rejects every future on the socket
            const subscriptionsByHash: Dict = client.subscriptions;
            const subscriptionHashes = Object.keys (subscriptionsByHash);
            for (let i = 0; i < subscriptionHashes.length; i++) {
                const subscriptionHash = subscriptionHashes[i];
                if (subscriptionHash.startsWith ('ticker')) {
                    const subscription = this.safeDict (client.subscriptions, subscriptionHash, {});
                    const subscriptionParams = this.safeDict (subscription, 'params', {});
                    const subscribedChannel = this.safeString (subscriptionParams, 'channel');
                    if (subscribedChannel === 'market_stats/all') {
                        delete client.subscriptions[subscriptionHash];
                        if (subscriptionHash in client.futures) {
                            const error = new UnsubscribeError (this.id + ' ' + subscriptionHash);
                            client.reject (error, subscriptionHash);
                        }
                    }
                }
            }
            const allMessageHash = 'unsubscribe:' + this.getMessageHash ('ticker');
            if (allMessageHash in client.subscriptions) {
                delete client.subscriptions[allMessageHash];
            }
            client.resolve (true, allMessageHash);
            const tickersStructure: Dict = {
                'topic': 'ticker',
            };
            this.cleanCache (tickersStructure);
            return;
        }
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = this.getMessageHash ('ticker', symbol);
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        if (symbol in this.tickers) {
            delete this.tickers[symbol];
        }
    }

    handleTradesUnSubscription (client: Client, marketId: Str): void {
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = this.getMessageHash ('trade', symbol);
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        client.reject (new UnsubscribeError (this.id + ' ' + subMessageHash), 'adlEvents:' + symbol);
        if (symbol in this.trades) {
            delete this.trades[symbol];
        }
    }

    handleMyTradesUnSubscription (client: Client): void {
        // one account-wide channel feeds the plural hash and every per-symbol hash
        const messageHash = 'unsubscribe:' + this.getMessageHash ('myTrades');
        this.cleanUnsubscription (client, 'myTrades', messageHash, true);
        const futures = Object.keys (client.futures);
        for (let i = 0; i < futures.length; i++) {
            const hash = futures[i];
            if (hash.indexOf ('myADLEvents') === 0) {
                client.reject (new UnsubscribeError (this.id + ' ' + messageHash), hash);
            }
        }
        const myTradesStructure: Dict = {
            'topic': 'myTrades',
        };
        this.cleanCache (myTradesStructure);
    }

    handleOrdersUnSubscription (client: Client, marketId: Str): void {
        const symbol = this.safeSymbol (marketId);
        const subMessageHash = this.getMessageHash ('orders', symbol);
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
    }

    handleAllOrdersUnSubscription (client: Client): void {
        // only the plural hash is awaited on this channel, per-symbol order hashes
        // belong to the account_orders/<marketId> channels and stay untouched here
        const subMessageHash = this.getMessageHash ('orders');
        const messageHash = 'unsubscribe:' + subMessageHash;
        this.cleanUnsubscription (client, subMessageHash, messageHash);
        const ordersStructure: Dict = {
            'topic': 'orders',
        };
        this.cleanCache (ordersStructure);
    }

    handlePing (client: Client, message: Dict): void {
        //
        //     { "type": "ping" }
        //
        this.spawn (this.pong, client, message);
    }

    async pong (client: Client, message: Dict): Promise<void> {
        const request: Dict = {
            'type': 'pong',
        };
        await client.send (request);
    }
}
