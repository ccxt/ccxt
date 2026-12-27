//  ---------------------------------------------------------------------------

import Exchange from './abstract/zeta.js';
import { ArgumentsRequired, AuthenticationError, AccountSuspended, BadRequest, BadSymbol, ExchangeError, ExchangeNotAvailable, InsufficientFunds, InvalidOrder, MarketClosed, NotSupported, OrderNotFound, PermissionDenied, RateLimitExceeded, RequestTimeout } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import type { Account, Balances, Bool, Dict, Int, Leverage, List, Market, NullableDict, Num, OHLCV, Order, OrderSide, OrderType, Position, Str, Strings, Ticker, Tickers, Trade, int } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class zeta
 * @augments Exchange
 * @description MetaTrader 4 and MetaTrader 5 accounts at any broker, through the Zeta API.
 * Every MetaTrader instrument is a margin contract without expiry, so markets are swap markets
 * (EUR/USD:USD, XAU/USD:USD, US30/USD:USD). The amount of an order is in lots and contractSize
 * is the size of one lot. The account to trade is the uid credential (or options['accountId']);
 * a key with exactly one account needs neither.
 * The settle currency of a market is its profit currency (EUR/JPY:JPY), while MetaTrader books
 * profit, margin and the balance in the deposit currency of the account, which fetchBalance reports.
 */
export default class zeta extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'zeta',
            'name': 'Zeta API',
            'countries': [ 'US' ],
            'version': 'v1',
            'rateLimit': 50, // 1200 requests per minute
            'timeout': 60000, // the first order after an account connects can take 10 seconds
            'certified': false,
            'pro': false,
            'has': {
                'CORS': undefined,
                'spot': false,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': false,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'closeAllPositions': true,
                'closePosition': true,
                'createOrder': true,
                'createOrderWithTakeProfitAndStopLoss': true,
                'createStopOrder': true,
                'createTriggerOrder': true,
                'editOrder': true,
                'fetchAccounts': true,
                'fetchBalance': true,
                'fetchBidsAsks': true,
                'fetchClosedOrders': false,
                'fetchCurrencies': false,
                'fetchDepositAddress': false,
                'fetchDeposits': false,
                'fetchFundingHistory': false,
                'fetchFundingRate': false,
                'fetchFundingRateHistory': false,
                'fetchFundingRates': false,
                'fetchLeverage': true,
                'fetchMarkets': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': false,
                'fetchOrders': false,
                'fetchPosition': true,
                'fetchPositions': true,
                'fetchPositionsForSymbol': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': false,
                'fetchTrades': false,
                'fetchTradingFee': false,
                'fetchTradingFees': false,
                'fetchWithdrawals': false,
                'setLeverage': false,
                'setMarginMode': false,
                'transfer': false,
                'withdraw': false,
            },
            'timeframes': {
                '1m': 'M1',
                '5m': 'M5',
                '15m': 'M15',
                '30m': 'M30',
                '1h': 'H1',
                '4h': 'H4',
                '1d': 'D1',
                '1w': 'W1',
                '1M': 'MN1',
            },
            'urls': {
                'logo': 'https://zetaapi.cloud/favicon.svg',
                'api': {
                    'public': 'https://zetaapi.cloud',
                    'private': 'https://zetaapi.cloud',
                },
                'www': 'https://zetaapi.cloud',
                'doc': [
                    'https://zetaapi.cloud/docs',
                    'https://zetaapi.cloud/v1/openapi.json',
                ],
                'fees': 'https://zetaapi.cloud/pricing',
            },
            'api': {
                'public': {
                    'get': [
                        'v1/brokers',
                        'v1/openapi.json',
                    ],
                },
                'private': {
                    'get': [
                        'v1/me',
                        'v1/accounts',
                        'v1/accounts/{id}',
                        'v1/accounts/{id}/info',
                        'v1/accounts/{id}/positions',
                        'v1/accounts/{id}/orders',
                        'v1/accounts/{id}/orders/{orderId}',
                        'v1/accounts/{id}/quotes',
                        'v1/accounts/{id}/candles',
                        'v1/accounts/{id}/symbols',
                        'v1/accounts/{id}/history/deals',
                        'v1/accounts/{id}/stats',
                    ],
                    'post': [
                        'v1/accounts',
                        'v1/accounts/{id}/orders',
                        'v1/accounts/{id}/positions/{ticket}/close',
                        'v1/accounts/{id}/sleep',
                    ],
                    'patch': [
                        'v1/accounts/{id}/positions/{ticket}',
                        'v1/accounts/{id}/orders/{ticket}',
                        'v1/accounts/{id}/credentials',
                    ],
                    'delete': [
                        'v1/accounts/{id}',
                        'v1/accounts/{id}/orders/{ticket}',
                    ],
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': false,
                'uid': false,
            },
            'precisionMode': TICK_SIZE,
            'options': {
                'accountId': undefined, // the Zeta account to trade, the uid credential works too
                'defaultType': 'swap',
                'quotesPerRequest': 20,
            },
            'exceptions': {
                'exact': {
                    'unauthorized': AuthenticationError,
                    'read_only_key': PermissionDenied,
                    'read_only_account': PermissionDenied,
                    'live_trading_not_allowed': PermissionDenied,
                    'risk_limit_breached': PermissionDenied,
                    'email_not_verified': PermissionDenied,
                    'account_suspended': AccountSuspended,
                    'volume_limit_exceeded': InvalidOrder,
                    'validation_failed': BadRequest,
                    'idempotency_key_required': BadRequest,
                    'invalid_idempotency_key': BadRequest,
                    'idempotency_key_reused': BadRequest,
                    'not_found': BadRequest,
                    'symbol_not_found': BadSymbol,
                    'position_not_found': OrderNotFound,
                    'order_not_found': OrderNotFound,
                    'invalid_ticket': OrderNotFound,
                    'insufficient_margin': InsufficientFunds,
                    'no_money': InsufficientFunds,
                    'market_closed': MarketClosed,
                    'invalid_volume': InvalidOrder,
                    'invalid_price': InvalidOrder,
                    'invalid_stops': InvalidOrder,
                    'invalid_expiration': InvalidOrder,
                    'invalid_request': InvalidOrder,
                    'trading_disabled': InvalidOrder,
                    'close_only': InvalidOrder,
                    'long_only': InvalidOrder,
                    'short_only': InvalidOrder,
                    'fifo_rule': InvalidOrder,
                    'no_changes': InvalidOrder,
                    'price_moved': InvalidOrder,
                    'rejected_by_broker': InvalidOrder,
                    'rate_limited': RateLimitExceeded,
                    'busy': ExchangeNotAvailable,
                    'too_many_requests': ExchangeNotAvailable,
                    'account_not_connected': ExchangeNotAvailable,
                    'snapshot_pending': ExchangeNotAvailable,
                    'broker_error': ExchangeNotAvailable,
                    'unavailable': ExchangeNotAvailable,
                    'broker_timeout': RequestTimeout,
                },
            },
        });
    }

    /**
     * @method
     * @name zeta#getAccountId
     * @description the Zeta account in use: params.accountId, options['accountId'] or the uid credential. A key with exactly one account needs none of them
     * @param {object} [params] extra parameters
     * @param {string} [params.accountId] the Zeta account id
     * @returns {string} the account id
     */
    async getAccountId (params: Dict = {}): Promise<string> {
        let accountId: Str = this.safeString (params, 'accountId');
        if (accountId === undefined) {
            accountId = this.safeString (this.options, 'accountId');
        }
        if (accountId === undefined) {
            accountId = this.uid;
        }
        if (accountId !== undefined) {
            return accountId;
        }
        const response = await this.privateGetV1Accounts ();
        const accounts: List = this.safeList (response, 'data', []);
        const accountsLength = accounts.length;
        if (accountsLength !== 1) {
            throw new ArgumentsRequired (this.id + ' this key has ' + accountsLength.toString () + ' accounts, set the uid credential (or options["accountId"]) to the account to use, fetchAccounts() lists them');
        }
        const onlyAccountId = this.safeString (accounts[0], 'id') as string;
        this.options['accountId'] = onlyAccountId;
        return onlyAccountId;
    }

    /**
     * @method
     * @name zeta#fetchAccounts
     * @description fetch all the MetaTrader accounts of the API key
     * @see https://zetaapi.cloud/docs/api#accounts
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [account structures]{@link https://docs.ccxt.com/#/?id=account-structure} indexed by the account type
     */
    override async fetchAccounts (params: Dict = {}): Promise<Account[]> {
        const response = await this.privateGetV1Accounts (params);
        //
        //     {
        //         "data": [
        //             {
        //                 "id": "9631d97f-39e9-4cdb-8869-bd93666f23d3",
        //                 "externalRef": null,
        //                 "platform": "mt5",
        //                 "server": "Exness-MT5Trial10",
        //                 "status": "connected",
        //                 "statusReason": null,
        //                 "isDemo": true,
        //                 "readOnly": false,
        //                 "createdAt": "2026-12-27T00:13:35.492Z",
        //                 "updatedAt": "2026-12-27T00:14:00.728Z"
        //             }
        //         ]
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        const result: Account[] = [];
        for (let i = 0; i < data.length; i++) {
            const account: Dict = data[i];
            result.push ({
                'id': this.safeString (account, 'id'),
                'type': this.safeString (account, 'platform'),
                'code': undefined,
                'info': account,
            });
        }
        return result;
    }

    /**
     * @method
     * @name zeta#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in positions
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/#/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
        };
        const response = await this.privateGetV1AccountsIdInfo (this.extend (request, this.omit (params, 'accountId')));
        //
        //     {
        //         "asOf": "2026-12-27T00:14:02.766Z",
        //         "stale": false,
        //         "data": {
        //             "balance": 492.64,
        //             "equity": 492.64,
        //             "margin": 0,
        //             "freeMargin": 492.64,
        //             "marginLevel": 0,
        //             "profit": 0,
        //             "leverage": 2000,
        //             "currency": "USD",
        //             "isDemo": true
        //         }
        //     }
        //
        const data: Dict = this.safeDict (response, 'data', {});
        const code = this.safeCurrencyCode (this.safeString (data, 'currency')) as string;
        const timestamp = this.parse8601 (this.safeString (response, 'asOf'));
        const result: Dict = {
            'info': response,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        };
        const account: Dict = this.account ();
        account['free'] = this.safeString (data, 'freeMargin');
        account['used'] = this.safeString (data, 'margin');
        account['total'] = this.safeString (data, 'equity');
        result[code] = account;
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name zeta#fetchLeverage
     * @description fetch the set leverage of the account, MetaTrader has one leverage for the whole account
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/#/?id=leverage-structure}
     */
    override async fetchLeverage (symbol: string, params: Dict = {}): Promise<Leverage> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
        };
        const response = await this.privateGetV1AccountsIdInfo (this.extend (request, this.omit (params, 'accountId')));
        const data: Dict = this.safeDict (response, 'data', {});
        const leverage = this.safeInteger (data, 'leverage');
        return {
            'info': response,
            'symbol': market['symbol'],
            'marginMode': 'cross',
            'longLeverage': leverage,
            'shortLeverage': leverage,
        } as Leverage;
    }

    /**
     * @method
     * @name zeta#fetchMarkets
     * @description retrieves data on all markets of the account's broker
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
        };
        const response = await this.privateGetV1AccountsIdSymbols (this.extend (request, this.omit (params, 'accountId')));
        //
        //     {
        //         "data": [
        //             {
        //                 "symbol": "EURUSD",
        //                 "brokerSymbol": "EURUSDm",
        //                 "description": "Euro vs US Dollar",
        //                 "digits": 5,
        //                 "point": 0.00001,
        //                 "contractSize": 100000,
        //                 "volumeMin": 0.01,
        //                 "volumeMax": 200,
        //                 "volumeStep": 0.01,
        //                 "stopsLevel": 0,
        //                 "tradable": true,
        //                 "currencyBase": "EUR",
        //                 "currencyProfit": "USD"
        //             }
        //         ]
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        return this.parseMarkets (data);
    }

    override parseMarket (market: Dict): Market {
        const id = this.safeString (market, 'symbol') as string;
        const baseId = this.safeString (market, 'currencyBase');
        const quoteId = this.safeString (market, 'currencyProfit');
        // EURUSD is the pair EUR/USD, an index or a share (US30, AAPL) is named by the instrument
        let base = id;
        let marketBaseId = id;
        if ((baseId !== undefined) && (quoteId !== undefined)) {
            const pair = baseId + quoteId;
            if (id.toUpperCase () === pair.toUpperCase ()) {
                base = this.safeCurrencyCode (baseId) as string;
                marketBaseId = baseId;
            }
        }
        const quote = this.safeCurrencyCode (quoteId) as string;
        return this.safeMarketStructure ({
            'id': id,
            'symbol': base + '/' + quote + ':' + quote,
            'base': base,
            'quote': quote,
            'settle': quote,
            'baseId': marketBaseId,
            'quoteId': quoteId,
            'settleId': quoteId,
            'type': 'swap',
            'spot': false,
            'margin': false,
            'swap': true,
            'future': false,
            'option': false,
            'active': this.safeBool (market, 'tradable'),
            'contract': true,
            'linear': true,
            'inverse': false,
            'contractSize': this.safeNumber (market, 'contractSize'),
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': this.safeNumber (market, 'volumeStep'),
                'price': this.safeNumber (market, 'point'),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': this.safeNumber (market, 'volumeMin'),
                    'max': this.safeNumber (market, 'volumeMax'),
                },
                'price': {
                    'min': undefined,
                    'max': undefined,
                },
                'cost': {
                    'min': undefined,
                    'max': undefined,
                },
            },
            'created': undefined,
            'info': market,
        });
    }

    /**
     * @method
     * @name zeta#fetchTicker
     * @description fetches the current bid and ask of a market
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/#/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
            'symbols': market['id'],
        };
        const response = await this.privateGetV1AccountsIdQuotes (this.extend (request, this.omit (params, 'accountId')));
        //
        //     {
        //         "data": [
        //             {
        //                 "symbol": "EURUSD",
        //                 "brokerSymbol": "EURUSDm",
        //                 "bid": 1.0702,
        //                 "ask": 1.0707,
        //                 "spread": 50,
        //                 "time": "2026-12-24T21:58:58.126Z"
        //             }
        //         ]
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        const first: Dict = this.safeDict (data, 0, {});
        return this.parseTicker (first, market);
    }

    /**
     * @method
     * @name zeta#fetchTickers
     * @description fetches the current bid and ask of several markets, MetaTrader has no price list of everything so symbols is required
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string[]} symbols unified symbols of the markets to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/#/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTickers() requires a symbols argument');
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const ids: string[] = this.marketIds (symbolsNormalized) as string[];
        const idsLength = ids.length;
        if (idsLength === 0) {
            throw new ArgumentsRequired (this.id + ' fetchTickers() requires a symbols argument');
        }
        const accountId = await this.getAccountId (params);
        const query: Dict = this.omit (params, 'accountId');
        const size = this.safeInteger (this.options, 'quotesPerRequest', 20);
        let tickers: List = [];
        let chunk: string[] = [];
        for (let i = 0; i < idsLength; i++) {
            chunk.push (ids[i]);
            const chunkLength = chunk.length;
            if ((chunkLength === size) || (i === idsLength - 1)) {
                const request: Dict = {
                    'id': accountId,
                    'symbols': chunk.join (','),
                };
                const response = await this.privateGetV1AccountsIdQuotes (this.extend (request, query));
                const data: List = this.safeList (response, 'data', []);
                tickers = this.arrayConcat (tickers, data);
                chunk = [];
            }
        }
        return this.parseTickers (tickers, symbolsNormalized);
    }

    /**
     * @method
     * @name zeta#fetchBidsAsks
     * @description fetches the bid and ask price and volume for multiple markets
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string[]} symbols unified symbols of the markets to fetch the bids and asks for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/#/?id=ticker-structure}
     */
    override async fetchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        return await this.fetchTickers (symbols, params);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.parse8601 (this.safeString (ticker, 'time'));
        return this.safeTicker ({
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': this.safeString (ticker, 'bid'),
            'bidVolume': undefined,
            'ask': this.safeString (ticker, 'ask'),
            'askVolume': undefined,
            'vwap': undefined,
            'open': undefined,
            'close': undefined,
            'last': undefined,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name zeta#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch, 1000 at most
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @param {string} [params.accountId] the Zeta account id
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const accountId = await this.getAccountId (params);
        let until = this.safeInteger (params, 'until');
        const query: Dict = this.omit (params, [ 'accountId', 'until' ]);
        const request: Dict = {
            'id': accountId,
            'symbol': market['id'],
            'timeframe': this.safeString (this.timeframes, timeframe, timeframe),
        };
        let count = 500;
        if (limit !== undefined) {
            count = Math.min (limit, 1000);
            request['limit'] = count;
        }
        if (since !== undefined) {
            request['from'] = this.iso8601 (since);
            if (until === undefined) {
                // the first candles from since, the API returns the latest ones of a range
                const duration = this.parseTimeframe (timeframe) * 1000;
                until = (this.sum (since, count * duration) as number) - 1;
            }
        }
        if (until !== undefined) {
            request['to'] = this.iso8601 (until);
        }
        const response = await this.privateGetV1AccountsIdCandles (this.extend (request, query));
        //
        //     {
        //         "symbol": "BTCUSD",
        //         "brokerSymbol": "BTCUSDm",
        //         "timeframe": "M5",
        //         "truncated": false,
        //         "data": [
        //             {
        //                 "time": "2026-12-27T00:00:00.000Z",
        //                 "open": 49304.03,
        //                 "high": 49329.41,
        //                 "low": 49260.97,
        //                 "close": 49260.97,
        //                 "tickVolume": 395,
        //                 "spread": 640,
        //                 "volume": 0
        //             }
        //         ]
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        return this.parseOHLCVs (data, market, timeframe, since, limit);
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        // brokers report traded volume for exchange instruments only, the tick count otherwise
        let volume = this.safeNumber (ohlcv, 'volume');
        if ((volume === undefined) || (volume === 0)) {
            volume = this.safeNumber (ohlcv, 'tickVolume');
        }
        return [
            this.parse8601 (this.safeString (ohlcv, 'time')),
            this.safeNumber (ohlcv, 'open'),
            this.safeNumber (ohlcv, 'high'),
            this.safeNumber (ohlcv, 'low'),
            this.safeNumber (ohlcv, 'close'),
            volume,
        ];
    }

    /**
     * @method
     * @name zeta#createOrder
     * @description create a trade order, the amount is in lots
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit', a market order with a triggerPrice is a stop order
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how many lots to trade
     * @param {float} [price] the price of a limit order
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.triggerPrice] the price at which a stop order becomes a market order
     * @param {object} [params.stopLoss] *stopLoss object in params* containing the triggerPrice of the stop loss attached to the position
     * @param {object} [params.takeProfit] *takeProfit object in params* containing the triggerPrice of the take profit attached to the position
     * @param {string} [params.clientOrderId] your own label, kept by Zeta and returned with the order
     * @param {string} [params.comment] the MetaTrader order comment, at most 31 characters
     * @param {int} [params.deviation] the largest slippage of a market order in points
     * @param {string} [params.idempotencyKey] send an interrupted order again with the same key and it never trades twice
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const accountId = await this.getAccountId (params);
        const triggerPrice = this.safeNumber2 (params, 'triggerPrice', 'stopPrice');
        const stopLoss = this.safeDict (params, 'stopLoss');
        const takeProfit = this.safeDict (params, 'takeProfit');
        const clientOrderId = this.safeString (params, 'clientOrderId');
        const idempotencyKey = this.safeString (params, 'idempotencyKey', this.uuid ());
        const query: Dict = this.omit (params, [ 'accountId', 'triggerPrice', 'stopPrice', 'stopLoss', 'takeProfit', 'clientOrderId', 'idempotencyKey' ]);
        const request: Dict = {
            'id': accountId,
            'idempotencyKey': idempotencyKey,
            'symbol': market['id'],
            'side': side,
            'type': type,
            'volume': this.parseToNumeric (this.amountToPrecision (market['symbol'], amount)),
        };
        if ((type === 'market') && (triggerPrice !== undefined)) {
            request['type'] = 'stop';
            request['price'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], triggerPrice));
        } else if (type === 'limit') {
            if (triggerPrice !== undefined) {
                throw new NotSupported (this.id + ' createOrder() does not support stop-limit orders, use a market order with a triggerPrice for a stop order');
            }
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price argument for a limit order');
            }
            request['price'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], price));
        } else if (type !== 'market') {
            throw new InvalidOrder (this.id + ' createOrder() supports market and limit orders and market orders with a triggerPrice');
        }
        if (stopLoss !== undefined) {
            const stopLossPrice = this.safeNumber2 (stopLoss, 'triggerPrice', 'price');
            request['sl'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], stopLossPrice));
        }
        if (takeProfit !== undefined) {
            const takeProfitPrice = this.safeNumber2 (takeProfit, 'triggerPrice', 'price');
            request['tp'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], takeProfitPrice));
        }
        if (clientOrderId !== undefined) {
            request['clientRef'] = clientOrderId;
        }
        const response = await this.privatePostV1AccountsIdOrders (this.extend (request, query));
        //
        //     {
        //         "id": "0b6f5f0e-6d0f-4d0c-a4c5-3f3a5f0f7a11",
        //         "action": "place",
        //         "status": "filled",
        //         "symbol": "EURUSD",
        //         "brokerSymbol": "EURUSDm",
        //         "side": "buy",
        //         "type": "market",
        //         "volume": 0.01,
        //         "position": 123456789,
        //         "order": 123456789,
        //         "deal": 98765432,
        //         "fillPrice": 1.10566,
        //         "filledVolume": 0.01,
        //         "sl": 1.095,
        //         "tp": 1.115,
        //         "retcode": 10009,
        //         "error": null,
        //         "clientRef": "my-signal-42",
        //         "comment": "IB 12345",
        //         "magic": "4987253541738926626",
        //         "createdAt": "2026-12-27T00:32:20.120Z",
        //         "updatedAt": "2026-12-27T00:32:20.611Z"
        //     }
        //
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name zeta#editOrder
     * @description change the price, stop loss or take profit of a pending order, MetaTrader cannot change its size
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order is in
     * @param {string} [type] not used
     * @param {string} [side] not used
     * @param {float} [amount] not used
     * @param {float} [price] the new price of the order
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.triggerPrice] the new price of a stop order
     * @param {object} [params.stopLoss] *stopLoss object in params* containing the new triggerPrice
     * @param {object} [params.takeProfit] *takeProfit object in params* containing the new triggerPrice
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const accountId = await this.getAccountId (params);
        const triggerPrice = this.safeNumber2 (params, 'triggerPrice', 'stopPrice');
        const stopLoss = this.safeDict (params, 'stopLoss');
        const takeProfit = this.safeDict (params, 'takeProfit');
        const query: Dict = this.omit (params, [ 'accountId', 'triggerPrice', 'stopPrice', 'stopLoss', 'takeProfit' ]);
        const request: Dict = {
            'id': accountId,
            'ticket': id,
        };
        let newPrice = price;
        if (triggerPrice !== undefined) {
            newPrice = triggerPrice;
        }
        if (newPrice !== undefined) {
            request['price'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], newPrice));
        }
        if (stopLoss !== undefined) {
            const stopLossPrice = this.safeNumber2 (stopLoss, 'triggerPrice', 'price');
            request['sl'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], stopLossPrice));
        }
        if (takeProfit !== undefined) {
            const takeProfitPrice = this.safeNumber2 (takeProfit, 'triggerPrice', 'price');
            request['tp'] = this.parseToNumeric (this.priceToPrecision (market['symbol'], takeProfitPrice));
        }
        const response = await this.privatePatchV1AccountsIdOrdersTicket (this.extend (request, query));
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name zeta#cancelOrder
     * @description cancels a pending order
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {string} id order id
     * @param {string} [symbol] unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
            'ticket': id,
        };
        const response = await this.privateDeleteV1AccountsIdOrdersTicket (this.extend (request, this.omit (params, 'accountId')));
        //
        //     {
        //         "id": "5f0c6f2a-7a43-4a55-9b53-0a8f1c1d2e3f",
        //         "action": "cancel",
        //         "status": "done",
        //         "symbol": "BTCUSD",
        //         "order": 706620208,
        //         "retcode": 10009,
        //         "error": null
        //     }
        //
        const order = this.parseOrder (this.extend ({ 'order': id }, response), market);
        order['status'] = 'canceled';
        return order;
    }

    /**
     * @method
     * @name zeta#cancelAllOrders
     * @description cancel all pending orders
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {string} [symbol] unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        const orders = await this.fetchOpenOrders (symbol, undefined, undefined, params);
        const result: Order[] = [];
        for (let i = 0; i < orders.length; i++) {
            const order: Dict = orders[i];
            const cancelled = await this.cancelOrder (this.safeString (order, 'id') as string, this.safeString (order, 'symbol'), params);
            result.push (cancelled);
        }
        return result;
    }

    /**
     * @method
     * @name zeta#fetchOpenOrders
     * @description fetch all pending orders
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
        };
        const response = await this.privateGetV1AccountsIdOrders (this.extend (request, this.omit (params, 'accountId')));
        //
        //     {
        //         "asOf": "2026-12-27T00:14:15.856Z",
        //         "stale": false,
        //         "data": [
        //             {
        //                 "ticket": 706620208,
        //                 "symbol": "BTCUSD",
        //                 "brokerSymbol": "BTCUSDm",
        //                 "type": "buy_limit",
        //                 "volume": 0.01,
        //                 "price": 39512.62,
        //                 "sl": 34573.54,
        //                 "tp": null,
        //                 "createdAt": "2026-12-27T00:36:11.000Z",
        //                 "expiration": null,
        //                 "comment": "",
        //                 "magic": "5611857469292781570"
        //             }
        //         ]
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        return this.parseOrders (data, market, since, limit);
    }

    /**
     * @method
     * @name zeta#fetchOrder
     * @description fetches information on an order by the id createOrder returned, or by the id of Zeta's own record (order['info']['id'])
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {string} id the order id
     * @param {string} [symbol] unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (id.indexOf ('-') >= 0) {
            // Zeta's record of a trading action
            const accountId = await this.getAccountId (params);
            const request: Dict = {
                'id': accountId,
                'orderId': id,
            };
            const response = await this.privateGetV1AccountsIdOrdersOrderId (this.extend (request, this.omit (params, 'accountId')));
            return this.parseOrder (response, market);
        }
        const openOrders = await this.fetchOpenOrders (symbol, undefined, undefined, params);
        for (let i = 0; i < openOrders.length; i++) {
            const openOrder = openOrders[i];
            if (this.safeString (openOrder, 'id') === id) {
                return openOrder;
            }
        }
        const trades = await this.fetchMyTrades (symbol, undefined, undefined, params);
        const orderTrades: Trade[] = [];
        const deals: List = [];
        for (let i = 0; i < trades.length; i++) {
            const trade = trades[i];
            if (this.safeString (trade, 'order') === id) {
                orderTrades.push (trade);
                deals.push (this.safeDict (trade, 'info'));
            }
        }
        const orderTradesLength = orderTrades.length;
        if (orderTradesLength === 0) {
            throw new OrderNotFound (this.id + ' fetchOrder() found no order ' + id);
        }
        const first: Dict = orderTrades[0];
        const firstSymbol = this.safeString (first, 'symbol') as string;
        return this.safeOrder ({
            'info': deals,
            'id': id,
            'symbol': firstSymbol,
            'side': this.safeString (first, 'side'),
            'status': 'closed',
            'timestamp': this.safeInteger (first, 'timestamp'),
            'datetime': this.safeString (first, 'datetime'),
            'trades': orderTrades,
        }, this.market (firstSymbol));
    }

    parseOrderStatus (status: Str): Str {
        // 'unknown' and 'sent' mean the broker has not answered yet, fetchOrder finds out
        const statuses: Dict = {
            'filled': 'closed',
            'partially_filled': 'open',
            'placed': 'open',
            'done': 'closed',
            'rejected': 'rejected',
            'cancelled': 'canceled',
            'canceled': 'canceled',
        };
        return this.safeString (statuses, status);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // a trading action (createOrder, editOrder, cancelOrder, closePosition, fetchOrder)
        //
        //     {
        //         "id": "0b6f5f0e-6d0f-4d0c-a4c5-3f3a5f0f7a11",
        //         "action": "place",
        //         "status": "filled",
        //         "symbol": "EURUSD",
        //         "side": "buy",
        //         "type": "market",
        //         "volume": 0.01,
        //         "position": 123456789,
        //         "order": 123456789,
        //         "fillPrice": 1.10566,
        //         "filledVolume": 0.01,
        //         "sl": 1.095,
        //         "tp": 1.115,
        //         "clientRef": "my-signal-42",
        //         "createdAt": "2026-12-27T00:32:20.120Z",
        //         "updatedAt": "2026-12-27T00:32:20.611Z"
        //     }
        //
        // a pending order (fetchOpenOrders)
        //
        //     {
        //         "ticket": 706620208,
        //         "symbol": "BTCUSD",
        //         "type": "buy_limit",
        //         "volume": 0.01,
        //         "price": 39512.62,
        //         "sl": 34573.54,
        //         "tp": null,
        //         "createdAt": "2026-12-27T00:36:11.000Z",
        //         "expiration": null
        //     }
        //
        const marketId = this.safeString (order, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const ticket = this.safeString (order, 'ticket');
        const rawType = this.safeString (order, 'type', '');
        let side = this.safeString (order, 'side');
        let type: Str = rawType;
        let price = this.safeString (order, 'price');
        let triggerPrice: Str = undefined;
        let status: Str = undefined;
        let id: Str = undefined;
        let filled: Str = undefined;
        let timeInForce: Str = undefined;
        if (ticket !== undefined) {
            // buy_limit, sell_limit, buy_stop, sell_stop, buy_stop_limit, sell_stop_limit
            const parts = rawType.split ('_');
            side = this.safeString (parts, 0);
            const last = this.safeString (parts, parts.length - 1);
            type = (last === 'limit') ? 'limit' : 'market';
            if (rawType.indexOf ('stop') >= 0) {
                triggerPrice = price;
                if (type === 'market') {
                    price = undefined;
                }
            }
            status = 'open';
            id = ticket;
            filled = '0';
            timeInForce = 'GTC';
        } else {
            if (rawType === 'stop') {
                type = 'market';
                triggerPrice = price;
                price = undefined;
            }
            status = this.parseOrderStatus (this.safeString (order, 'status'));
            // the MetaTrader ticket when there is one, the number open orders and trades carry
            id = this.safeStringN (order, [ 'order', 'position', 'id' ]);
            filled = this.safeString (order, 'filledVolume');
        }
        if (type === '') {
            type = undefined;
        }
        const timestamp = this.parse8601 (this.safeString (order, 'createdAt'));
        return this.safeOrder ({
            'info': order,
            'id': id,
            'clientOrderId': this.safeString (order, 'clientRef'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.parse8601 (this.safeString (order, 'updatedAt')),
            'symbol': marketResolved['symbol'],
            'type': type,
            'timeInForce': timeInForce,
            'postOnly': undefined,
            'reduceOnly': undefined,
            'side': side,
            'price': price,
            'triggerPrice': triggerPrice,
            'stopLossPrice': this.safeString (order, 'sl'),
            'takeProfitPrice': this.safeString (order, 'tp'),
            'amount': this.safeString (order, 'volume'),
            'filled': filled,
            'remaining': undefined,
            'average': this.safeString (order, 'fillPrice'),
            'cost': undefined,
            'status': status,
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }

    /**
     * @method
     * @name zeta#fetchMyTrades
     * @description fetch all executed deals of the account, deposits and other balance rows are left out
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve, 1000 at most
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch trades for
     * @param {string} [params.accountId] the Zeta account id
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/#/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const accountId = await this.getAccountId (params);
        const until = this.safeInteger (params, 'until');
        const query: Dict = this.omit (params, [ 'accountId', 'until' ]);
        const request: Dict = {
            'id': accountId,
        };
        if (since !== undefined) {
            request['from'] = this.iso8601 (since);
        }
        if (until !== undefined) {
            request['to'] = this.iso8601 (until);
        }
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000);
        }
        const response = await this.privateGetV1AccountsIdHistoryDeals (this.extend (request, query));
        //
        //     {
        //         "data": [
        //             {
        //                 "ticket": 632120431,
        //                 "order": 706584431,
        //                 "positionId": 706582636,
        //                 "symbol": "BTCUSD",
        //                 "brokerSymbol": "BTCUSDm",
        //                 "type": "sell",
        //                 "entry": "out",
        //                 "volume": 0.01,
        //                 "price": 49285,
        //                 "profit": 0.08,
        //                 "commission": 0,
        //                 "swap": 0,
        //                 "fee": 0,
        //                 "sl": null,
        //                 "tp": null,
        //                 "reason": "expert",
        //                 "time": "2026-12-26T23:03:38.417Z",
        //                 "comment": "z94380e74ddc7494d96a3bd48",
        //                 "magic": "5279204919140448589"
        //             }
        //         ],
        //         "truncated": false
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        const deals: List = [];
        for (let i = 0; i < data.length; i++) {
            const dealType = this.safeString (data[i], 'type');
            if ((dealType === 'buy') || (dealType === 'sell')) {
                deals.push (data[i]);
            }
        }
        return this.parseTrades (deals, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        const marketId = this.safeString (trade, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.parse8601 (this.safeString (trade, 'time'));
        // the commission and the fee of a deal are in the account currency
        const commission = this.safeNumber (trade, 'commission', 0);
        const fee = this.safeNumber (trade, 'fee', 0);
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'ticket'),
            'order': this.safeString (trade, 'order'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'type': undefined,
            'side': this.safeString (trade, 'type'),
            'takerOrMaker': undefined,
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString (trade, 'volume'),
            'cost': undefined,
            'fee': {
                'cost': Math.abs (this.sum (commission, fee)),
                'currency': undefined,
            },
        }, marketResolved);
    }

    /**
     * @method
     * @name zeta#fetchPositions
     * @description fetch all open positions
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/#/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const accountId = await this.getAccountId (params);
        const request: Dict = {
            'id': accountId,
        };
        const response = await this.privateGetV1AccountsIdPositions (this.extend (request, this.omit (params, 'accountId')));
        //
        //     {
        //         "asOf": "2026-12-27T00:32:22.766Z",
        //         "stale": false,
        //         "data": [
        //             {
        //                 "ticket": 706619107,
        //                 "symbol": "BTCUSD",
        //                 "brokerSymbol": "BTCUSDm",
        //                 "side": "buy",
        //                 "volume": 0.01,
        //                 "openPrice": 49396.96,
        //                 "currentPrice": 49389.92,
        //                 "sl": null,
        //                 "tp": null,
        //                 "profit": -0.07,
        //                 "swap": 0,
        //                 "openTime": "2026-12-27T00:32:20.000Z",
        //                 "comment": "",
        //                 "magic": "5611857469292781570"
        //             }
        //         ]
        //     }
        //
        const data: List = this.safeList (response, 'data', []);
        const result: List = [];
        for (let i = 0; i < data.length; i++) {
            result.push (this.parsePosition (data[i]));
        }
        return this.filterByArrayPositions (result, 'symbol', symbolsNormalized);
    }

    /**
     * @method
     * @name zeta#fetchPositionsForSymbol
     * @description fetch the open positions of a market, a hedging account can hold several on one symbol
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/#/?id=position-structure}
     */
    override async fetchPositionsForSymbol (symbol: string, params: Dict = {}): Promise<Position[]> {
        return await this.fetchPositions ([ symbol ], params);
    }

    /**
     * @method
     * @name zeta#fetchPosition
     * @description fetch the position of a market
     * @see https://zetaapi.cloud/docs/api#account-data
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.ticket] the position to pick when a hedging account holds several on the symbol
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/#/?id=position-structure}
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        const ticket = this.safeString (params, 'ticket');
        const positions = await this.fetchPositions ([ symbol ], this.omit (params, 'ticket'));
        const found: Position[] = [];
        for (let i = 0; i < positions.length; i++) {
            const position = positions[i];
            if ((ticket === undefined) || (this.safeString (position, 'id') === ticket)) {
                found.push (position);
            }
        }
        const foundLength = found.length;
        if (foundLength > 1) {
            throw new ArgumentsRequired (this.id + ' fetchPosition() found ' + foundLength.toString () + ' positions on ' + symbol + ', set params["ticket"] or use fetchPositions()');
        }
        if (foundLength === 1) {
            const onlyPosition = this.safeDict (found, 0);
            return onlyPosition as Position;
        }
        const market: Market = this.market (symbol);
        return this.safePosition ({
            'info': {},
            'symbol': market['symbol'],
            'contracts': 0,
        });
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        const marketId = this.safeString (position, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.parse8601 (this.safeString (position, 'openTime'));
        const rawSide = this.safeString (position, 'side');
        const side = (rawSide === 'buy') ? 'long' : 'short';
        return this.safePosition ({
            'info': position,
            'id': this.safeString (position, 'ticket'),
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': undefined,
            'hedged': undefined,
            'side': side,
            'contracts': this.safeNumber (position, 'volume'),
            'contractSize': this.safeNumber (marketResolved, 'contractSize'),
            'entryPrice': this.safeNumber (position, 'openPrice'),
            'markPrice': this.safeNumber (position, 'currentPrice'),
            'notional': undefined,
            'leverage': undefined,
            'collateral': undefined,
            'initialMargin': undefined,
            'maintenanceMargin': undefined,
            'initialMarginPercentage': undefined,
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': this.safeNumber (position, 'profit'),
            'liquidationPrice': undefined,
            'marginMode': 'cross',
            'marginRatio': undefined,
            'percentage': undefined,
            'stopLossPrice': this.safeNumber (position, 'sl'),
            'takeProfitPrice': this.safeNumber (position, 'tp'),
        });
    }

    /**
     * @method
     * @name zeta#closePosition
     * @description closes an open position, or a part of it
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {string} symbol unified CCXT market symbol
     * @param {string} [side] 'long' or 'short', to pick the position of that side
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.ticket] the position to close when a hedging account holds several on the symbol
     * @param {float} [params.amount] how many lots to close, the whole position by default
     * @param {string} [params.idempotencyKey] send an interrupted close again with the same key and it never trades twice
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async closePosition (symbol: string, side: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const accountId = await this.getAccountId (params);
        let ticket = this.safeString (params, 'ticket');
        const amount = this.safeNumber (params, 'amount');
        const idempotencyKey = this.safeString (params, 'idempotencyKey', this.uuid ());
        const query: Dict = this.omit (params, [ 'accountId', 'ticket', 'amount', 'idempotencyKey' ]);
        let positionSide: Str = side;
        if (ticket === undefined) {
            const positions = await this.fetchPositions ([ market['symbol'] ], { 'accountId': accountId });
            const found: Position[] = [];
            for (let i = 0; i < positions.length; i++) {
                const position = positions[i];
                if ((side === undefined) || (this.safeString (position, 'side') === side)) {
                    found.push (position);
                }
            }
            const foundLength = found.length;
            if (foundLength === 0) {
                throw new OrderNotFound (this.id + ' closePosition() found no open position on ' + symbol);
            }
            if (foundLength > 1) {
                throw new ArgumentsRequired (this.id + ' closePosition() found ' + foundLength.toString () + ' positions on ' + symbol + ', set params["ticket"] or use closeAllPositions()');
            }
            ticket = this.safeString (found[0], 'id');
            positionSide = this.safeString (found[0], 'side');
        }
        const request: Dict = {
            'id': accountId,
            'ticket': ticket,
            'idempotencyKey': idempotencyKey,
        };
        if (amount !== undefined) {
            request['volume'] = this.parseToNumeric (this.amountToPrecision (market['symbol'], amount));
        }
        const response = await this.privatePostV1AccountsIdPositionsTicketClose (this.extend (request, query));
        //
        //     {
        //         "id": "8d1b0f6e-2f2b-4c0e-9d0e-6c5e3b2a1f00",
        //         "action": "close",
        //         "status": "filled",
        //         "symbol": "BTCUSD",
        //         "volume": 0.01,
        //         "position": 706620108,
        //         "order": 706620154,
        //         "fillPrice": 49389.9,
        //         "filledVolume": 0.01,
        //         "retcode": 10009,
        //         "error": null
        //     }
        //
        const order = this.parseOrder (response, market);
        if ((order['side'] === undefined) && (positionSide !== undefined)) {
            // closing a long position sells
            order['side'] = (positionSide === 'long') ? 'sell' : 'buy';
        }
        return order;
    }

    /**
     * @method
     * @name zeta#closeAllPositions
     * @description closes all open positions
     * @see https://zetaapi.cloud/docs/api#trading
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.symbol] close the positions of this unified market symbol only
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/#/?id=order-structure}
     */
    override async closeAllPositions (params: Dict = {}): Promise<Order[]> {
        const symbol = this.safeString (params, 'symbol');
        const query: Dict = this.omit (params, 'symbol');
        let symbols: Strings = undefined;
        if (symbol !== undefined) {
            symbols = [ symbol ];
        }
        const positions = await this.fetchPositions (symbols, query);
        const result: Order[] = [];
        for (let i = 0; i < positions.length; i++) {
            const position: Dict = positions[i];
            const request: Dict = {
                'ticket': this.safeString (position, 'id'),
            };
            const order = await this.closePosition (this.safeString (position, 'symbol') as string, this.safeString (position, 'side'), this.extend (request, query));
            result.push (order);
        }
        return result;
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const access = api[0];
        const baseUrl: string = this.urls['api'][access];
        let url = baseUrl + '/' + this.implodeParams (path, params);
        const idempotencyKey = this.safeString (params, 'idempotencyKey');
        const query: Dict = this.omit (params, this.arrayConcat (this.extractParams (path), [ 'idempotencyKey' ]));
        const headersValue: NullableDict = {};
        if (access === 'private') {
            this.checkRequiredCredentials ();
            headersValue['Authorization'] = 'Bearer ' + this.apiKey;
        }
        if (idempotencyKey !== undefined) {
            headersValue['Idempotency-Key'] = idempotencyKey;
        }
        let bodyJson: Str = undefined;
        if ((method === 'GET') || (method === 'DELETE')) {
            if (Object.keys (query).length > 0) {
                url += '?' + this.urlencode (query);
            }
        } else {
            // an empty object, not an empty list (php encodes an empty array as [])
            bodyJson = '{}';
            if (Object.keys (query).length > 0) {
                bodyJson = this.json (query);
            }
            headersValue['Content-Type'] = 'application/json';
        }
        return { 'url': url, 'method': method, 'body': bodyJson, 'headers': headersValue };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined; // default error handler
        }
        //
        //     { "error": { "code": "symbol_not_found", "message": "Unknown symbol: NOPE123", "requestId": "451e6410-4f47-4814-accd-605278a19f4a" } }
        //
        const error = this.safeDict (response, 'error');
        if (error === undefined) {
            return undefined;
        }
        const errorCode = this.safeString (error, 'code');
        const feedback = this.id + ' ' + body;
        if (errorCode !== undefined) {
            this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
        }
        if (code === 422) {
            throw new InvalidOrder (feedback); // the broker refused the trade
        }
        if (code >= 500) {
            throw new ExchangeNotAvailable (feedback);
        }
        throw new ExchangeError (feedback);
    }
}
