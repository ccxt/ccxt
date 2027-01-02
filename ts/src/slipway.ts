//  ---------------------------------------------------------------------------

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import Exchange from './abstract/slipway.js';
import { ExchangeError, ArgumentsRequired, InvalidOrder, OrderNotFound, InsufficientFunds, PermissionDenied, AuthenticationError, ExchangeNotAvailable, NotSupported, BadRequest, RateLimitExceeded } from './base/errors.js';
import { Precise } from './base/Precise.js';
import { TICK_SIZE, DECIMAL_PLACES, TRUNCATE } from './base/functions/number.js';
import { ecdsa } from './base/functions/crypto.js';
import type { BalanceAccount, Balances, Bool, Currencies, Dict, Int, List, Market, NullableDict, Num, OHLCV, OHLCVC, Order, OrderBook, OrderSide, OrderType, Str, Strings, Ticker, Tickers, Trade, TradingFees, Endpoint, int } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class slipway
 * @augments Exchange
 * @description Slipway is a Cosmos SDK chain with a spot exchange that trades every market once per block (about every 2 seconds) in a uniform-price batch auction. Orders are signed with a bot key (an authz grantee limited to placing and canceling orders) and sent through the bot API
 */
export default class slipway extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'slipway',
            'name': 'Slipway',
            'countries': [ 'US' ],
            'version': 'v1',
            'rateLimit': 50,
            'certified': false,
            'pro': false,
            'dex': true,
            'has': {
                'CORS': true,
                'spot': true,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'cancelAllOrders': false,
                'cancelOrder': true,
                'cancelOrders': false,
                'createMarketOrder': true,
                'createOrder': true,
                'createPostOnlyOrder': false,
                'createReduceOnlyOrder': false,
                'createStopOrder': false,
                'createTriggerOrder': false,
                'editOrder': false,
                'fetchBalance': true,
                'fetchClosedOrders': false,
                'fetchCurrencies': true,
                'fetchDepositAddress': false,
                'fetchMarkets': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrders': false,
                'fetchOrderTrades': true,
                'fetchStatus': false,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': false,
                'fetchTrades': true,
                'fetchTradingFees': true,
                'sandbox': true,
                'setLeverage': false,
                'transfer': false,
                'withdraw': false,
            },
            'timeframes': {
                '1m': '1m',
                '5m': '5m',
                '15m': '15m',
                '30m': '30m',
                '1h': '1h',
                '4h': '4h',
                '1d': '1d',
            },
            'urls': {
                'logo': 'https://slipway.exchange/slipway-logo.png',
                'api': {
                    'public': 'https://api.slipway.exchange',
                    'private': 'https://api.slipway.exchange',
                },
                'test': {
                    'public': 'https://tradermarketcap.com/practice',
                    'private': 'https://tradermarketcap.com/practice',
                },
                'www': 'https://slipway.exchange',
                'doc': 'https://slipway.exchange/bots/',
                'fees': 'https://slipway.exchange/faq/',
            },
            'api': {
                'public': {
                    'get': {
                        'v1/info': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/book': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/trades': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/fees': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/order': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/fills': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/balances': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/account': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'post': {
                        'v1/broadcast': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'fees': {
                'trading': {
                    'tierBased': true,
                    'percentage': true,
                    'taker': this.parseNumber ('0.0004'),
                    'maker': this.parseNumber ('0.00015'),
                },
            },
            'features': {
                'spot': {
                    'sandbox': true,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'IOC': true,
                            'FOK': false,
                            'PO': false,
                            'GTD': false,
                        },
                        'hedged': false,
                        'trailing': false,
                        'leverage': false,
                        'marketBuyByCost': false,
                        'marketBuyRequiresPrice': false,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': undefined,
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'symbolRequired': false,
                    },
                    'fetchOrder': {
                        'marginMode': false,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': undefined,
                    'fetchClosedOrders': undefined,
                    'fetchOHLCV': {
                        'limit': 200,
                    },
                },
                'swap': {
                    'linear': undefined,
                    'inverse': undefined,
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
            'precisionMode': TICK_SIZE,
            'requiredCredentials': {
                'apiKey': false, // the practice exchange access code (sandbox only), same as options.accessCode
                'secret': false,
                'walletAddress': true, // the slip1 address whose coins are traded: the key's own address, or the owner a bot key trades for
                'privateKey': true, // secp256k1, hex
            },
            'options': {
                'batchAuction': true, // orders trade in the next block's auction, never inside createOrder
                'marketSlippage': '0.05', // market orders are immediate orders at last price +/- 5% (a bot key may go 10%)
                'baseUnit': '1000000', // every token on Slipway has 6 decimals
                'quoteDenom': 'uusdc',
                'chainInfo': undefined, // { chain_id, fee: { denom, amount, gas_limit } }, cached from GET v1/info
                'signerAccount': undefined, // { address, account_number, sequence }, read from GET v1/account before each transaction
                'signerAddress': undefined, // a bot key's own slip1 address, when it trades for the owner in walletAddress (the order is wrapped in MsgExec)
                'accessCode': undefined, // the practice exchange (sandbox) access code, sent as a bearer token; apiKey works too
            },
            'exceptions': {
                'exact': {},
                'broad': {
                    'insufficient funds': InsufficientFunds,
                    'is smaller than': InsufficientFunds,
                    'no order': OrderNotFound,
                    'unknown order': OrderNotFound,
                    'bot keys can\'t': InvalidOrder,
                    'orders must be worth at least': InvalidOrder,
                    'orders open in this market': InvalidOrder,
                    'price must be': InvalidOrder,
                    'quantity must be': InvalidOrder,
                    'side must be': InvalidOrder,
                    'no market': InvalidOrder,
                    'can\'t trade': InvalidOrder,
                    'bot key is off': PermissionDenied,
                    'only the order\'s owner': PermissionDenied,
                    'no account on the chain yet': AuthenticationError,
                    'access code': AuthenticationError,
                    'opens to Founding Bots': AuthenticationError,
                    'too many requests': RateLimitExceeded,
                    'chain not reachable': ExchangeNotAvailable,
                    'give ?': BadRequest,
                    'out of gas': ExchangeError,
                },
            },
        });
    }

    /**
     * @method
     * @name slipway#fetchMarkets
     * @description retrieves data on all markets for slipway
     * @see https://slipway.exchange/bots/
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params = {}): Promise<Market[]> {
        const response = await this.publicGetV1Markets (params);
        //
        //     { "markets": [ { "id": 1, "symbol": "ATOM", "base_denom": "uatom", "last_price": "1.243000000000000000", "category": "crypto", "status": "open" } ] }
        //
        const markets = this.safeList (response, 'markets', []);
        return this.parseMarkets (markets);
    }

    override parseMarket (market: Dict): Market {
        const id = this.safeString (market, 'id');
        const baseId = this.safeString (market, 'base_denom');
        const quoteId = this.safeString (this.options, 'quoteDenom', 'uusdc');
        const base = this.safeCurrencyCode (this.safeString (market, 'symbol')) as string;
        const quote = 'USDC';
        const status = this.safeString (market, 'status');
        return this.safeMarketStructure ({
            'id': id,
            'symbol': base + '/' + quote,
            'base': base,
            'quote': quote,
            'settle': undefined,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': undefined,
            'type': 'spot',
            'spot': true,
            'margin': false,
            'swap': false,
            'future': false,
            'option': false,
            'active': (status !== 'halted'), // a closed market takes orders that wait for the open
            'contract': false,
            'linear': undefined,
            'inverse': undefined,
            'taker': this.parseNumber ('0.0004'),
            'maker': this.parseNumber ('0.00015'),
            'contractSize': undefined,
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': this.parseNumber ('0.000001'),
                'price': this.parseNumber ('0.000001'),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': this.parseNumber ('0.000001'),
                    'max': undefined,
                },
                'price': {
                    'min': this.parseNumber ('0.000001'),
                    'max': undefined,
                },
                'cost': {
                    'min': this.parseNumber ('1'),
                    'max': undefined,
                },
            },
            'created': undefined,
            'info': market,
        });
    }

    /**
     * @method
     * @name slipway#fetchCurrencies
     * @description fetches all available currencies: USDC and the base token of every market (all with 6 decimals)
     * @see https://slipway.exchange/bots/
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an associative dictionary of currencies
     */
    override async fetchCurrencies (params = {}): Promise<Currencies> {
        const response = await this.publicGetV1Markets (params);
        //
        //     { "markets": [ { "id": 1, "symbol": "ATOM", "base_denom": "uatom", "last_price": "1.243000000000000000", "category": "crypto", "status": "open" } ] }
        //
        const markets: Dict[] = this.safeList (response, 'markets', []);
        const rows: Dict[] = [
            {
                'symbol': 'USDC',
                'base_denom': this.safeString (this.options, 'quoteDenom', 'uusdc'),
            },
        ];
        for (let i = 0; i < markets.length; i++) {
            rows.push (this.safeDict (markets, i, {}));
        }
        const result: Dict = {};
        for (let i = 0; i < rows.length; i++) {
            const row = this.safeDict (rows, i, {});
            const code = this.safeCurrencyCode (this.safeString (row, 'symbol', '')) as string;
            result[code] = this.safeCurrencyStructure ({
                'id': this.safeString (row, 'base_denom'),
                'name': code,
                'code': code,
                'precision': this.parseNumber ('0.000001'),
                'info': row,
                'active': undefined,
                'deposit': undefined,
                'withdraw': undefined,
                'networks': {},
                'fee': undefined,
                'type': 'crypto',
                'limits': {
                    'amount': {
                        'min': undefined,
                        'max': undefined,
                    },
                    'withdraw': {
                        'min': undefined,
                        'max': undefined,
                    },
                },
            });
        }
        return result;
    }

    /**
     * @method
     * @name slipway#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://slipway.exchange/bots/
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/#/?id=order-book-structure} indexed by market symbols
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        const response = await this.publicGetV1Book (this.extend (request, params));
        //
        //     { "market": 1, "bids": [ { "price": "1.240000000000000000", "quantity": "120000000", "orders": 3 } ], "asks": [ ... ] }
        //
        const book: Dict = {
            'bids': this.parseSlipwayLevels (this.safeList (response, 'bids', [])),
            'asks': this.parseSlipwayLevels (this.safeList (response, 'asks', [])),
        };
        const orderbook = this.parseOrderBook (book, market['symbol'], undefined, 'bids', 'asks', 0, 1);
        if (limit !== undefined) {
            orderbook['bids'] = this.arraySlice (orderbook['bids'], 0, limit);
            orderbook['asks'] = this.arraySlice (orderbook['asks'], 0, limit);
        }
        return orderbook;
    }

    parseSlipwayLevels (levels: Dict[]): List {
        const result: List = [];
        for (let i = 0; i < levels.length; i++) {
            const level = this.safeDict (levels, i, {});
            result.push ([ this.safeString (level, 'price'), this.fromBaseUnits (this.safeString (level, 'quantity')) ]);
        }
        return result;
    }

    fromBaseUnits (amount: Str): Str {
        if (amount === undefined) {
            return undefined;
        }
        return Precise.stringDiv (amount, this.safeString (this.options, 'baseUnit', '1000000'));
    }

    slipwayCeil (value: Str): Str {
        const truncated = this.decimalToPrecision (value, TRUNCATE, 0, DECIMAL_PLACES) as string;
        if (Precise.stringGt (value, truncated)) {
            return Precise.stringAdd (truncated, '1');
        }
        return truncated;
    }

    toBaseUnits (amount: Str): Str {
        const scaled = Precise.stringMul (amount, this.safeString (this.options, 'baseUnit', '1000000'));
        return this.decimalToPrecision (scaled, TRUNCATE, 0, DECIMAL_PLACES) as string; // whole base units
    }

    /**
     * @method
     * @name slipway#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://slipway.exchange/bots/
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/#/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const markets = await this.publicGetV1Markets ();
        const rows = this.safeList (markets, 'markets', []);
        const row = this.slipwayRowById (rows, market['id']);
        const book = await this.publicGetV1Book (this.extend ({ 'market': market['id'] }, params));
        return this.parseTicker (this.slipwayTickerRow (row, book), market);
    }

    /**
     * @method
     * @name slipway#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://slipway.exchange/bots/
     * @param {string[]|undefined} [symbols] unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/#/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params = {}): Promise<Tickers> {
        await this.loadMarkets ();
        const marketSymbols = this.marketSymbols (symbols);
        const markets = await this.publicGetV1Markets ();
        const rows = this.safeList (markets, 'markets', []);
        const result: Dict = {};
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const market = this.safeMarket (this.safeString (row, 'id'));
            const marketSymbol = market['symbol'];
            if ((marketSymbols === undefined) || (this.inArray (marketSymbol, marketSymbols))) {
                const book = await this.publicGetV1Book (this.extend ({ 'market': market['id'] }, params));
                result[marketSymbol] = this.parseTicker (this.slipwayTickerRow (row, book), market);
            }
        }
        return this.filterByArrayTickers (result, 'symbol', marketSymbols);
    }

    slipwayRowById (rows: Dict[], marketId: Str): Dict {
        for (let i = 0; i < rows.length; i++) {
            const row = this.safeDict (rows, i, {});
            if (this.safeString (row, 'id') === marketId) {
                return row;
            }
        }
        return {};
    }

    slipwayTickerRow (row: Dict, book: Dict): Dict {
        // book: GET v1/book, best levels first
        const bids = this.safeList (book, 'bids', []);
        const asks = this.safeList (book, 'asks', []);
        const bestBid = this.safeDict (bids, 0, {});
        const bestAsk = this.safeDict (asks, 0, {});
        return this.extend (row, {
            'best_bid': this.safeString (bestBid, 'price'),
            'best_bid_size': this.fromBaseUnits (this.safeString (bestBid, 'quantity')),
            'best_ask': this.safeString (bestAsk, 'price'),
            'best_ask_size': this.fromBaseUnits (this.safeString (bestAsk, 'quantity')),
        });
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        // a market from GET v1/markets with the top of its book added
        //
        //     { "id": 1, "symbol": "ATOM", "base_denom": "uatom", "last_price": "1.243", "status": "open", "best_bid": "1.24", "best_bid_size": "30", "best_ask": "1.25", "best_ask_size": "25" }
        //
        const marketId = this.safeString (ticker, 'id');
        const tickerMarket = this.safeMarket (marketId, market);
        const last = this.safeString (ticker, 'last_price');
        return this.safeTicker ({
            'symbol': tickerMarket['symbol'],
            'timestamp': undefined,
            'datetime': undefined,
            'high': undefined,
            'low': undefined,
            'bid': this.safeString (ticker, 'best_bid'),
            'bidVolume': this.safeString (ticker, 'best_bid_size'),
            'ask': this.safeString (ticker, 'best_ask'),
            'askVolume': this.safeString (ticker, 'best_ask_size'),
            'vwap': undefined,
            'open': undefined,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'info': ticker,
        }, tickerMarket);
    }

    /**
     * @method
     * @name slipway#fetchTrades
     * @description get the list of most recent trades for a particular symbol, one per block: every order in a batch trades at the same price, so trades have no side
     * @see https://slipway.exchange/bots/
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/#/?id=public-trades}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        const response = await this.publicGetV1Trades (this.extend (request, params));
        //
        //     { "market": 1, "trades": [ { "height": 9003, "time": "2026-11-26T07:56:44.854123456Z", "market": 1, "price": "1.243000000000000000", "volume": "3000000" } ] }
        //
        const trades = this.safeList (response, 'trades', []);
        return this.parseTrades (trades, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // public trade (one per block)
        //
        //     { "height": 9003, "time": "2026-11-26T07:56:44.854Z", "market": 1, "price": "1.243000000000000000", "volume": "3000000" }
        //
        // fill (fetchMyTrades)
        //
        //     { "order": "50", "market": 1, "owner": "slip1...", "side": "buy", "quantity": "2000000", "price": "1.25", "fee": "809", "maker": true, "height": 101, "time": "..." }
        //
        const marketId = this.safeString (trade, 'market');
        const tradeMarket = this.safeMarket (marketId, market);
        const timestamp = this.parse8601 (this.safeString (trade, 'time'));
        const height = this.safeString (trade, 'height');
        const orderId = this.safeString (trade, 'order');
        let amount = this.safeString (trade, 'volume');
        let id = height;
        let takerOrMaker: Str = undefined;
        let fee: NullableDict = undefined;
        if (orderId !== undefined) {
            amount = this.safeString (trade, 'quantity');
            id = this.safeString (trade, 'height', '') + '-' + orderId;
            const maker = this.safeBool (trade, 'maker');
            if (maker !== undefined) {
                takerOrMaker = (maker) ? 'maker' : 'taker';
            }
            const feeSlip = this.safeString (trade, 'fee_slip');
            if (feeSlip !== undefined) {
                fee = {
                    'cost': this.fromBaseUnits (feeSlip),
                    'currency': 'SLIP',
                };
            } else {
                fee = {
                    'cost': this.fromBaseUnits (this.safeString (trade, 'fee')),
                    'currency': 'USDC',
                };
            }
        }
        return this.safeTrade ({
            'id': id,
            'order': orderId,
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': tradeMarket['symbol'],
            'type': undefined,
            'side': this.safeString (trade, 'side'),
            'takerOrMaker': takerOrMaker,
            'price': this.safeString (trade, 'price'),
            'amount': this.fromBaseUnits (amount),
            'cost': undefined,
            'fee': fee,
        }, tradeMarket);
    }

    /**
     * @method
     * @name slipway#fetchOHLCV
     * @description fetches candles built from the market's recent trades (the bot API keeps the last 200 per market): a period with no trade has no candle
     * @see https://slipway.exchange/bots/
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params = {}): Promise<OHLCV[]> {
        await this.loadMarkets ();
        const trades = await this.fetchTrades (symbol, undefined, undefined, params);
        let start = 0;
        if (since !== undefined) {
            start = since;
        }
        const candles: OHLCVC[] = this.buildOHLCVC (trades, timeframe, start, 2147483647);
        const result: OHLCV[] = [];
        for (let i = 0; i < candles.length; i++) {
            const candle = this.safeList (candles, i, []);
            result.push ([
                this.safeInteger (candle, 0),
                this.safeNumber (candle, 1),
                this.safeNumber (candle, 2),
                this.safeNumber (candle, 3),
                this.safeNumber (candle, 4),
                this.safeNumber (candle, 5),
            ]);
        }
        const tail = (since === undefined); // without since, the newest candles
        return this.filterBySinceLimit (result, since, limit, 0, tail) as OHLCV[];
    }

    /**
     * @method
     * @name slipway#fetchTradingFees
     * @description fetch the trading fees for multiple markets, from the account's 14-day volume tier
     * @see https://slipway.exchange/bots/
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/#/?id=fee-structure} indexed by market symbols
     */
    override async fetchTradingFees (params = {}): Promise<TradingFees> {
        await this.loadMarkets ();
        const owner = await this.slipwayOwner ();
        const request: Dict = {
            'address': owner,
        };
        const response = await this.publicGetV1Fees (this.extend (request, params));
        //
        //     { "tiers": [ ... ], "yours": { "address": "slip1...", "tier": 1, "taker": "0.035%", "maker": "0.01%", "market_maker": false } }
        //
        const yours = this.safeDict (response, 'yours', {});
        const taker = this.slipwayPercent (this.safeString (yours, 'taker'), '0.0004');
        const maker = this.slipwayPercent (this.safeString (yours, 'maker'), '0.00015');
        const result: Dict = {};
        const symbols: string[] = this.symbols;
        for (let i = 0; i < symbols.length; i++) {
            const symbol = this.safeString (symbols, i, '') as string;
            result[symbol] = {
                'info': response,
                'symbol': symbol,
                'maker': this.parseNumber (maker),
                'taker': this.parseNumber (taker),
                'percentage': true,
                'tierBased': true,
            };
        }
        return result;
    }

    slipwayPercent (value: Str, defaultValue: string): Str {
        if (value === undefined) {
            return defaultValue;
        }
        const numberPart = value.replace ('%', '');
        return Precise.stringDiv (numberPart, '100');
    }

    /**
     * @method
     * @name slipway#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://slipway.exchange/bots/
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/#/?id=balance-structure}
     */
    override async fetchBalance (params = {}): Promise<Balances> {
        await this.loadMarkets ();
        const owner = await this.slipwayOwner ();
        const request: Dict = {
            'address': owner,
        };
        const balances = await this.publicGetV1Balances (this.extend (request, params));
        //
        //     { "address": "slip1...", "balances": { "uusdc": "500000000", "uatom": "40000000" } }
        //
        const orders = await this.publicGetV1Orders ({ 'owner': owner });
        //
        //     { "owner": "slip1...", "orders": [ { "id": 11, "market": 1, "side": "buy", "price": "0.95", "quantity": "10000000", "placed_height": 8000 } ] }
        //
        return this.parseBalance ({
            'balances': balances,
            'orders': orders,
        });
    }

    override parseBalance (response: Dict): Balances {
        //
        //     { "balances": GET v1/balances, "orders": GET v1/orders } (open orders hold funds outside the wallet)
        //
        const balances = this.safeDict (response, 'balances', {});
        const orders = this.safeDict (response, 'orders', {});
        const result: Dict = {
            'info': response,
        };
        const coins = this.safeDict (balances, 'balances', {});
        const denoms = Object.keys (coins);
        const used: Dict = {};
        // funds held by open orders have left the wallet (the exchange holds them): buys hold price * quantity plus the 0.04% top fee, sells hold the tokens
        const openOrders = this.safeList (orders, 'orders', []);
        for (let i = 0; i < openOrders.length; i++) {
            const order = openOrders[i];
            const market = this.safeMarket (this.safeString (order, 'market'));
            const quantity = this.safeString (order, 'quantity');
            let code = market['base'];
            let held = this.fromBaseUnits (quantity);
            if (this.safeString (order, 'side') === 'buy') {
                code = 'USDC';
                const cost = Precise.stringMul (this.safeString (order, 'price'), quantity);
                const costUnits = this.slipwayCeil (cost); // rounded up, as the chain does
                const feeUnits = this.slipwayCeil (Precise.stringMul (costUnits, '0.0004'));
                held = this.fromBaseUnits (Precise.stringAdd (costUnits, feeUnits));
            }
            used[code] = Precise.stringAdd (this.safeString (used, code, '0'), held);
        }
        for (let i = 0; i < denoms.length; i++) {
            const denom = denoms[i];
            const code = this.slipwayCodeOfDenom (denom) as string;
            const account: BalanceAccount = this.account ();
            account['free'] = this.fromBaseUnits (this.safeString (coins, denom));
            account['used'] = this.safeString (used, code, '0');
            result[code] = account;
        }
        const usedCodes = Object.keys (used);
        for (let i = 0; i < usedCodes.length; i++) {
            const code = usedCodes[i];
            if (!(code in result)) {
                const account: BalanceAccount = this.account ();
                account['free'] = '0';
                account['used'] = this.safeString (used, code);
                result[code] = account;
            }
        }
        return this.safeBalance (result);
    }

    slipwayCodeOfDenom (denom: string): Str {
        if (denom === this.safeString (this.options, 'quoteDenom', 'uusdc')) {
            return 'USDC';
        }
        const symbols: string[] = this.symbols;
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market (this.safeString (symbols, i, '') as string);
            if (market['baseId'] === denom) {
                return market['base'];
            }
        }
        return this.safeCurrencyCode (denom);
    }

    /**
     * @method
     * @name slipway#createOrder
     * @description create a trade order. Slipway trades once per block in a batch auction, so the returned order is always open with nothing filled; its fills show up through fetchOrder and fetchMyTrades from the block it lands in
     * @see https://slipway.exchange/bots/
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'limit' or 'market' (an immediate order with a worst price, see params.price)
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of the base currency to trade
     * @param {float} [price] the limit price; for a market order, the worst price accepted (default: last price +/- options.marketSlippage)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'GTC' (default) or 'IOC' (trade in this block only, the rest is returned)
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const postOnly = this.safeBool (params, 'postOnly', false);
        let timeInForce = this.safeStringUpper (params, 'timeInForce', 'GTC');
        if (postOnly || (timeInForce === 'PO')) {
            throw new NotSupported (this.id + ' createOrder() has no post-only orders: an order is a maker when it waited at least one block');
        }
        if (timeInForce === 'FOK') {
            throw new NotSupported (this.id + ' createOrder() has no fill-or-kill orders, use IOC');
        }
        const triggerPrice = this.safeStringN (params, [ 'triggerPrice', 'stopPrice', 'stopLossPrice', 'takeProfitPrice' ]);
        if (triggerPrice !== undefined) {
            throw new NotSupported (this.id + ' createOrder() has no stop or trigger orders');
        }
        if (this.safeBool (params, 'reduceOnly', false)) {
            throw new NotSupported (this.id + ' createOrder() is spot only, no reduce-only orders');
        }
        const query = this.omit (params, [ 'postOnly', 'timeInForce', 'reduceOnly' ]);
        let immediate = (timeInForce === 'IOC');
        let priceString = this.numberToString (price);
        if (type === 'market') {
            immediate = true;
            timeInForce = 'IOC';
            if (priceString === undefined) {
                const last = this.safeString (market['info'], 'last_price');
                if (last === undefined) {
                    throw new ArgumentsRequired (this.id + ' createOrder() needs a price (the worst accepted) for a market order in a market with no last price');
                }
                const slippage = this.safeString (this.options, 'marketSlippage', '0.05');
                if (side === 'buy') {
                    priceString = Precise.stringMul (last, Precise.stringAdd ('1', slippage));
                } else {
                    priceString = Precise.stringMul (last, Precise.stringSub ('1', slippage));
                }
            }
        } else if (type !== 'limit') {
            throw new NotSupported (this.id + ' createOrder() supports limit and market orders only');
        }
        if (priceString === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder() requires a price for a limit order');
        }
        const amountString = this.amountToPrecision (symbol, amount);
        const quantity = this.toBaseUnits (amountString);
        const limitPrice = this.priceToPrecision (symbol, priceString);
        const signer = await this.slipwaySigner ();
        const owner = this.safeString (signer, 'owner');
        const sideCode = (side === 'sell') ? 2 : 1;
        const immediateCode = (immediate) ? 1 : 0;
        const placeOrder = this.encodeSlipwayAny ('/slipway.exchange.v1.MsgPlaceOrder', this.encodeSlipwayString (1, owner) + this.encodeSlipwayUint (2, this.parseToInt (market['id'])) + this.encodeSlipwayUint (3, sideCode) + this.encodeSlipwayString (4, limitPrice) + this.encodeSlipwayString (5, quantity) + this.encodeSlipwayUint (6, immediateCode));
        const response = await this.broadcastSlipwayTx (signer, placeOrder, query);
        //
        //     { "ok": true, "hash": "6A1F...", "height": 1201, "gas_wanted": "160000", "gas_used": "91234", "order_ids": [ 57 ] }
        //
        const orderIds = this.safeList (response, 'order_ids', []);
        return this.safeOrder ({
            'id': this.safeString (orderIds, 0),
            'clientOrderId': undefined,
            'info': response,
            'timestamp': undefined,
            'datetime': undefined,
            'lastTradeTimestamp': undefined,
            'status': 'open',
            'symbol': symbol,
            'type': type,
            'timeInForce': timeInForce,
            'postOnly': false,
            'reduceOnly': false,
            'side': side,
            'price': limitPrice,
            'triggerPrice': undefined,
            'amount': amountString,
            'filled': '0',
            'remaining': amountString,
            'cost': '0',
            'average': undefined,
            'fee': undefined,
            'trades': undefined,
        }, market);
    }

    /**
     * @method
     * @name slipway#cancelOrder
     * @description cancels an open order
     * @see https://slipway.exchange/bots/
     * @param {string} id order id
     * @param {string} [symbol] unified symbol of the market the order was made in, not used by slipway.cancelOrder
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params = {}): Promise<Order> {
        await this.loadMarkets ();
        const signer = await this.slipwaySigner ();
        const owner = this.safeString (signer, 'owner');
        const cancel = this.encodeSlipwayAny ('/slipway.exchange.v1.MsgCancelOrder', this.encodeSlipwayString (1, owner) + this.encodeSlipwayUint (2, this.parseToInt (id)));
        const response = await this.broadcastSlipwayTx (signer, cancel, params);
        //
        //     { "ok": true, "hash": "9B2C...", "height": 1203, "gas_wanted": "160000", "gas_used": "71021" }
        //
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        return this.safeOrder ({
            'id': id,
            'info': response,
            'status': 'canceled',
        }, market);
    }

    /**
     * @method
     * @name slipway#fetchOrder
     * @description fetches information on an order made by the user: open, closed (filled), canceled, or canceled after an immediate order's unfilled rest was returned
     * @see https://slipway.exchange/bots/
     * @param {string} id the order id
     * @param {string} [symbol] unified symbol of the market the order was made in, not used by slipway.fetchOrder
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params = {}): Promise<Order> {
        await this.loadMarkets ();
        const request: Dict = {
            'id': id,
        };
        const response = await this.publicGetV1Order (this.extend (request, params));
        //
        //     {
        //         "order": { "id": 57, "market": 1, "owner": "slip1...", "side": "sell", "price": "1.243000000000000000", "amount": "3000000", "status": "filled", "placed_height": 1201, "placed_time": "...", "closed_height": 1202 },
        //         "filled": "3000000",
        //         "remaining": "0"
        //     }
        //
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const order = this.safeDict (response, 'order', {});
        const extended = this.extend (order, {
            'filled': this.safeString (response, 'filled'),
            'remaining': this.safeString (response, 'remaining'),
        });
        return this.parseOrder (extended, market);
    }

    /**
     * @method
     * @name slipway#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://slipway.exchange/bots/
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const owner = await this.slipwayOwner ();
        let market: Market = undefined;
        const request: Dict = {
            'owner': owner,
        };
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['market'] = market['id'];
        }
        const response = await this.publicGetV1Orders (this.extend (request, params));
        //
        //     { "owner": "slip1...", "orders": [ { "id": 11, "market": 1, "side": "buy", "price": "0.950000000000000000", "quantity": "10000000", "placed_height": 8000 } ] }
        //
        const orders = this.safeList (response, 'orders', []);
        const result = [];
        for (let i = 0; i < orders.length; i++) {
            const order = orders[i];
            const extended = this.extend (order, {
                'status': 'open',
                'remaining': this.safeString (order, 'quantity'),
            });
            result.push (extended);
        }
        return this.parseOrders (result, market, since, limit);
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'open': 'open',
            'filled': 'closed',
            'canceled': 'canceled',
            'expired': 'canceled', // an immediate order's unfilled rest was returned after its block
        };
        return this.safeString (statuses, status, status);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // fetchOrder
        //
        //     { "id": 57, "market": 1, "owner": "slip1...", "side": "sell", "price": "1.243", "amount": "3000000", "status": "filled", "placed_height": 1201, "placed_time": "2026-12-01T15:00:01.5Z", "closed_height": 1202, "filled": "3000000", "remaining": "0" }
        //
        // fetchOpenOrders
        //
        //     { "id": 11, "market": 1, "side": "buy", "price": "0.95", "quantity": "10000000", "placed_height": 8000, "status": "open", "remaining": "10000000" }
        //
        const marketId = this.safeString (order, 'market');
        const orderMarket = this.safeMarket (marketId, market);
        const timestamp = this.parse8601 (this.safeString (order, 'placed_time'));
        const status = this.parseOrderStatus (this.safeString (order, 'status'));
        const amount = this.fromBaseUnits (this.safeString (order, 'amount'));
        const filled = this.fromBaseUnits (this.safeString (order, 'filled'));
        let remaining = this.fromBaseUnits (this.safeString (order, 'remaining'));
        if ((status === 'canceled') && (amount !== undefined) && (filled !== undefined)) {
            remaining = Precise.stringSub (amount, filled); // what never traded
        }
        return this.safeOrder ({
            'id': this.safeString (order, 'id'),
            'clientOrderId': undefined,
            'info': order,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'status': status,
            'symbol': orderMarket['symbol'],
            'type': 'limit',
            'timeInForce': undefined,
            'postOnly': false,
            'reduceOnly': false,
            'side': this.safeString (order, 'side'),
            'price': this.safeString (order, 'price'),
            'triggerPrice': undefined,
            'amount': amount,
            'filled': filled,
            'remaining': remaining,
            'cost': undefined,
            'average': undefined,
            'fee': undefined,
            'trades': undefined,
        }, orderMarket);
    }

    /**
     * @method
     * @name slipway#fetchMyTrades
     * @description fetch all trades (fills) made by the user
     * @see https://slipway.exchange/bots/
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.order] only the fills of this order id
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/#/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const owner = await this.slipwayOwner ();
        let market: Market = undefined;
        const request: Dict = {
            'owner': owner,
        };
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['market'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.publicGetV1Fills (this.extend (request, params));
        //
        //     { "owner": "slip1...", "fills": [ { "order": "57", "market": 1, "owner": "slip1...", "side": "sell", "quantity": "3000000", "price": "1.243", "fee": "450", "maker": true, "height": 1202, "time": "..." } ], "history_from_height": 300 }
        //
        const fills = this.safeList (response, 'fills', []);
        return this.parseTrades (fills, market, since, limit);
    }

    /**
     * @method
     * @name slipway#fetchOrderTrades
     * @description fetch all the trades (fills) made from a single order
     * @see https://slipway.exchange/bots/
     * @param {string} id order id
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/#/?id=trade-structure}
     */
    override async fetchOrderTrades (id: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Trade[]> {
        const request: Dict = {
            'order': id,
        };
        return await this.fetchMyTrades (symbol, since, limit, this.extend (request, params));
    }

    // ---- signing: a Cosmos SDK transaction, protobuf written out as hex ----

    /**
     * @method
     * @ignore
     * @name slipway#slipwayOwner
     * @description the address whose coins are traded (walletAddress)
     * @returns {string} a slip1 address
     */
    async slipwayOwner (): Promise<Str> {
        this.checkRequiredCredentials ();
        return this.walletAddress;
    }

    /**
     * @method
     * @ignore
     * @name slipway#slipwaySigner
     * @description the key's public key, address, account number and sequence, and the owner it trades for
     * @returns {object} signer details
     */
    async slipwaySigner (): Promise<Dict> {
        this.checkRequiredCredentials ();
        const credentials = this.retrieveDydxCredentials (this.privateKey); // a secp256k1 key pair, as Cosmos SDK chains use
        const keyPair: Dict = this.extend ({}, credentials);
        const publicKey = this.binaryToBase16 (keyPair['publicKey']);
        const owner = this.walletAddress;
        const signerAddress = this.safeString (this.options, 'signerAddress', owner); // a bot key's own address, or the owner's when the key is the owner's
        let account = this.safeDict (this.options, 'signerAccount');
        if (account === undefined) {
            const request: Dict = {
                'address': signerAddress,
            };
            account = await this.publicGetV1Account (request);
            //
            //     { "address": "slip1...", "account_number": "42", "sequence": "7" }
            //
        }
        return {
            'publicKey': publicKey,
            'address': this.safeString (account, 'address', signerAddress),
            'owner': owner,
            'accountNumber': this.safeString (account, 'account_number'), // can be larger than 2^53, kept as a string
            'sequence': this.safeString (account, 'sequence'),
        };
    }

    /**
     * @method
     * @ignore
     * @name slipway#slipwayChainInfo
     * @description chain id and network fee for one message, read once from GET v1/info
     * @returns {object} chain info
     */
    async slipwayChainInfo (): Promise<Dict> {
        let info = this.safeDict (this.options, 'chainInfo');
        if (info === undefined) {
            info = await this.publicGetV1Info ();
            //
            //     { "chain_id": "slipway-1", "fee": { "denom": "uusdc", "amount": "800", "gas_limit": "160000" }, "gas": { ... }, "decimals": 6, "block_seconds": 2 }
            //
            this.options['chainInfo'] = info;
        }
        return info;
    }

    /**
     * @method
     * @ignore
     * @name slipway#broadcastSlipwayTx
     * @description signs one message (inside MsgExec when the bot key trades for an owner) and sends it through the bot API
     * @param {object} signer from slipwaySigner
     * @param {string} message an encoded Any, hex
     * @param {object} [params] extra parameters for the request
     * @returns {object} the bot API's reply
     */
    async broadcastSlipwayTx (signer: Dict, message: string, params: Dict = {}): Promise<Dict> {
        const info = await this.slipwayChainInfo ();
        const fee = this.safeDict (info, 'fee', {});
        const address = this.safeString (signer, 'address');
        const owner = this.safeString (signer, 'owner');
        const forOwner = (owner !== address);
        let txMessage = message;
        if (forOwner) {
            txMessage = this.encodeSlipwayAny ('/cosmos.authz.v1beta1.MsgExec', this.encodeSlipwayString (1, address) + this.encodeSlipwayBytes (2, message));
        }
        const body = this.encodeSlipwayBytes (1, txMessage);
        const publicKey = this.encodeSlipwayAny ('/cosmos.crypto.secp256k1.PubKey', this.encodeSlipwayBytes (1, this.safeString (signer, 'publicKey') as string));
        const signMode = this.encodeSlipwayBytes (1, this.encodeSlipwayUint (1, 1)); // SIGN_MODE_DIRECT
        const signerInfo = this.encodeSlipwayBytes (1, publicKey) + this.encodeSlipwayBytes (2, signMode) + this.encodeSlipwayUintString (3, this.safeString (signer, 'sequence'));
        const coin = this.encodeSlipwayString (1, this.safeString (fee, 'denom', 'uusdc')) + this.encodeSlipwayString (2, this.safeString (fee, 'amount'));
        let feeField = this.encodeSlipwayBytes (1, coin) + this.encodeSlipwayUint (2, this.safeInteger (fee, 'gas_limit'));
        if (forOwner) {
            feeField = feeField + this.encodeSlipwayString (4, owner); // the owner's fee allowance pays
        }
        const authInfo = this.encodeSlipwayBytes (1, signerInfo) + this.encodeSlipwayBytes (2, feeField);
        const signDoc = this.encodeSlipwayBytes (1, body) + this.encodeSlipwayBytes (2, authInfo) + this.encodeSlipwayString (3, this.safeString (info, 'chain_id')) + this.encodeSlipwayUintString (4, this.safeString (signer, 'accountNumber'));
        const privateKey = this.remove0xPrefix (this.privateKey);
        const digest = this.hash (this.base16ToBinary (signDoc), sha256, 'hex'); // sha256 over the sign doc bytes
        const signature = ecdsa (digest, privateKey, secp256k1, undefined);
        const sigR = this.safeString (signature, 'r', '') as string;
        const sigS = this.safeString (signature, 's', '') as string;
        const rPadded = sigR.padStart (64, '0');
        const sPadded = sigS.padStart (64, '0');
        const txRaw = this.encodeSlipwayBytes (1, body) + this.encodeSlipwayBytes (2, authInfo) + this.encodeSlipwayBytes (3, rPadded + sPadded);
        const request: Dict = {
            'tx_bytes': this.binaryToBase64 (this.base16ToBinary (txRaw)),
        };
        const response = await this.privatePostV1Broadcast (this.extend (request, params));
        const ok = this.safeBool (response, 'ok', true);
        if (!ok) {
            const message2 = this.safeString (response, 'error', '');
            const feedback = this.id + ' ' + this.json (response);
            this.throwBroadlyMatchedException (this.exceptions['broad'], message2, feedback);
            throw new ExchangeError (feedback);
        }
        return response;
    }

    /**
     * @method
     * @ignore
     * @name slipway#encodeSlipwayVarint
     * @description a protobuf varint, as hex
     * @param {int} value a non-negative integer
     * @returns {string} hex
     */
    encodeSlipwayVarint (value: int): string {
        let n = value;
        let result = '';
        while (n > 127) {
            const low = (n % 128) + 128;
            result = result + this.encodeSlipwayByte (low);
            n = this.parseToInt (n / 128);
        }
        return result + this.encodeSlipwayByte (n);
    }

    /**
     * @method
     * @ignore
     * @name slipway#encodeSlipwayVarintString
     * @description a protobuf varint of a whole number given as a string (account numbers can be larger than 2^53)
     * @param {string} value a non-negative whole number
     * @returns {string} hex
     */
    encodeSlipwayVarintString (value: string): string {
        let n = value;
        let result = '';
        while (Precise.stringGt (n, '127')) {
            const low = this.parseToInt (Precise.stringMod (n, '128'));
            result = result + this.encodeSlipwayByte (low + 128);
            n = Precise.stringDiv (Precise.stringSub (n, this.numberToString (low)), '128') as string;
        }
        return result + this.encodeSlipwayByte (this.parseToInt (n));
    }

    encodeSlipwayUintString (field: int, value: Str): string {
        if ((value === undefined) || (value === '') || (value === '0')) {
            return '';
        }
        return this.encodeSlipwayVarint (field * 8) + this.encodeSlipwayVarintString (value);
    }

    encodeSlipwayByte (value: int): string {
        const hexByte = this.intToBase16 (value);
        return hexByte.padStart (2, '0');
    }

    encodeSlipwayBytes (field: int, hex: string): string {
        const length = this.parseToInt (hex.length / 2);
        return this.encodeSlipwayVarint (field * 8 + 2) + this.encodeSlipwayVarint (length) + hex;
    }

    encodeSlipwayString (field: int, value: Str): string {
        if ((value === undefined) || (value === '')) {
            return '';
        }
        return this.encodeSlipwayBytes (field, this.binaryToBase16 (this.encode (value)));
    }

    encodeSlipwayUint (field: int, value: Int): string {
        if ((value === undefined) || (value === 0)) {
            return '';
        }
        return this.encodeSlipwayVarint (field * 8) + this.encodeSlipwayVarint (value);
    }

    encodeSlipwayAny (typeUrl: string, valueHex: string): string {
        return this.encodeSlipwayString (1, typeUrl) + this.encodeSlipwayBytes (2, valueHex);
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        const apiUrl = this.safeString (this.urls['api'], apiName);
        if (apiUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
        }
        const url = apiUrl + '/' + path;
        let requestUrl = url;
        let requestHeaders: NullableDict = undefined;
        let requestBody: Str = undefined;
        if (method === 'POST') {
            requestHeaders = {
                'Content-Type': 'application/json',
            };
            requestBody = this.json (params);
        } else if (Object.keys (params).length) {
            requestUrl = url + '?' + this.urlencode (params);
        }
        let accessCode = this.safeString (this.options, 'accessCode');
        if ((accessCode === undefined) || (accessCode === '')) {
            accessCode = this.apiKey;
        }
        if ((accessCode !== undefined) && (accessCode !== '')) {
            // the practice exchange (sandbox) takes an access code with every call; mainnet needs none
            if (requestHeaders === undefined) {
                requestHeaders = {};
            }
            requestHeaders['Authorization'] = 'Bearer ' + accessCode;
        }
        return { 'url': requestUrl, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | string | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined;
        }
        //
        //     { "error": "give ?market=ID" }
        //     { "ok": false, "hash": "AB12...", "error": "spendable balance 0uusdc is smaller than 999uusdc" }
        //
        const message = this.safeString (response, 'error');
        if (message !== undefined) {
            const feedback = this.id + ' ' + body;
            this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
            throw new ExchangeError (feedback);
        }
        return undefined;
    }
}
