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
 * a key with exactly one account needs neither. One instance holds the markets of one account,
 * use an instance per account when the accounts are at different brokers.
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
        // a broker can list one instrument several times (EURUSD, EURUSDm, EURUSD.pro) and Zeta names
        // them all EURUSD; it trades the tradable one with the usual suffix of the account, so that
        // row is the market
        const suffixCounts: Dict = {};
        for (let i = 0; i < data.length; i++) {
            const row: Dict = data[i];
            if (this.safeBool (row, 'tradable', false)) {
                const suffix = this.symbolSuffix (row);
                suffixCounts[suffix] = this.sum (this.safeInteger (suffixCounts, suffix, 0), 1);
            }
        }
        let preferredSuffix = '';
        let preferredCount = 0;
        const suffixes = Object.keys (suffixCounts);
        for (let i = 0; i < suffixes.length; i++) {
            const suffixCount = this.safeInteger (suffixCounts, suffixes[i], 0) as number;
            if (suffixCount > preferredCount) {
                preferredCount = suffixCount;
                preferredSuffix = suffixes[i];
            }
        }
        const chosen: Dict = {};
        const ids: string[] = [];
        for (let i = 0; i < data.length; i++) {
            const row: Dict = data[i];
            const rowId = this.safeString (row, 'symbol');
            const profitCurrency = this.safeString (row, 'currencyProfit', '');
            if ((rowId === undefined) || (profitCurrency === '')) {
                continue;
            }
            const existing = this.safeDict (chosen, rowId);
            if (existing === undefined) {
                chosen[rowId] = row;
                ids.push (rowId);
            } else if (this.symbolRank (row, preferredSuffix) < this.symbolRank (existing, preferredSuffix)) {
                chosen[rowId] = row;
            }
        }
        const result: Market[] = [];
        const seen: Dict = {};
        for (let i = 0; i < ids.length; i++) {
            const row: Dict = chosen[ids[i]];
            let parsed: Dict = this.parseMarketNamed (row, false) as Dict;
            if (this.safeBool (seen, parsed['symbol'], false)) {
                // two instruments would share a unified symbol, the later one keeps its MetaTrader name
                parsed = this.parseMarketNamed (row, true) as Dict;
            }
            if (this.safeBool (seen, parsed['symbol'], false)) {
                // and when that name is taken too, the name the broker gives it
                parsed = this.parseMarketNamed (row, true, this.safeString (row, 'brokerSymbol')) as Dict;
            }
            if (this.safeBool (seen, parsed['symbol'], false)) {
                continue;
            }
            seen[parsed['symbol']] = true;
            result.push (parsed as Market);
        }
        return result;
    }

    symbolSuffix (row: Dict): string {
        const name: string = this.safeString (row, 'symbol', '') as string;
        const brokerName: string = this.safeString (row, 'brokerSymbol', name) as string;
        const nameLength = name.length;
        if (brokerName.slice (0, nameLength) === name) {
            return brokerName.slice (nameLength);
        }
        return '';
    }

    symbolRank (row: Dict, preferredSuffix: string): number {
        const brokerName: string = this.safeString (row, 'brokerSymbol', '') as string;
        let rank: number = brokerName.length;
        if (!this.safeBool (row, 'tradable', false)) {
            rank = this.sum (rank, 10000) as number;
        }
        if (this.symbolSuffix (row) !== preferredSuffix) {
            rank = this.sum (rank, 1000) as number;
        }
        return rank;
    }

    override parseMarket (market: Dict): Market {
        return this.parseMarketNamed (market, false);
    }

    parseMarketNamed (market: Dict, plainName: boolean = false, baseName: Str = undefined): Market {
        const id: string = this.safeString (market, 'symbol') as string;
        const baseId: string = this.safeString (market, 'currencyBase', '') as string;
        const quoteId: string = this.safeString (market, 'currencyProfit', '') as string;
        // EURUSD is the pair EUR/USD and DOGEUSD the pair DOGE/USD, an index or a share (US30, AAPL)
        // is named by the instrument
        let base = id;
        let marketBaseId = id;
        if (baseName !== undefined) {
            base = baseName;
        }
        if (!plainName) {
            const upperId = id.toUpperCase ();
            const upperQuote = quoteId.toUpperCase ();
            const pair = baseId + quoteId;
            const cut = id.length - quoteId.length;
            if ((baseId !== '') && (upperId === pair.toUpperCase ())) {
                base = this.safeCurrencyCode (baseId) as string;
                marketBaseId = baseId;
            } else if ((cut >= 2) && (upperQuote !== '') && (upperId.slice (cut) === upperQuote)) {
                marketBaseId = id.slice (0, cut);
                base = this.safeCurrencyCode (marketBaseId) as string;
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
        const until = this.safeInteger (params, 'until');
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
        if (since === undefined) {
            if (until !== undefined) {
                request['to'] = this.iso8601 (until);
            }
            const latest = await this.privateGetV1AccountsIdCandles (this.extend (request, query));
            const latestData: List = this.safeList (latest, 'data', []);
            return this.parseOHLCVs (latestData, market, timeframe, since, limit);
        }
        // the API answers the latest candles of a range, so the first candles from since are asked
        // for as a range of that many candles
        const duration = this.parseTimeframe (timeframe) * 1000;
        const span = count * duration;
        let cap = this.milliseconds ();
        if (until !== undefined) {
            cap = until;
        }
        let rangeEnd = Math.min (cap, (this.sum (since, span) as number) - 1);
        request['from'] = this.iso8601 (since);
        request['to'] = this.iso8601 (rangeEnd);
        request['limit'] = count;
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
        let data: List = this.safeList (response, 'data', []);
        // a market that was closed in that range (a weekend, a night) answers fewer candles than
        // exist after since: look further ahead
        let dataLength = data.length;
        let multiplier = 2;
        let shortest = 21600000; // six hours, then three days, twelve days, forty-eight days
        let tries = 0;
        while ((dataLength < count) && (rangeEnd < cap) && (tries < 6)) {
            tries = tries + 1;
            const width = Math.max (span * multiplier, shortest);
            const widerEnd = Math.min (cap, (this.sum (since, width) as number) - 1);
            // a wider range answers its latest 1000 candles: page back to since
            let collected: List = [];
            let pageEnd = widerEnd;
            let complete = false;
            let pages = 0;
            while (!complete && (pages < 8)) {
                pages = pages + 1;
                request['to'] = this.iso8601 (pageEnd);
                request['limit'] = 1000;
                const wider = await this.privateGetV1AccountsIdCandles (this.extend (request, query));
                const rows: List = this.safeList (wider, 'data', []);
                collected = this.arrayConcat (rows, collected);
                const earliest = this.parse8601 (this.safeString (this.safeDict (rows, 0, {}), 'time'));
                if (!this.safeBool (wider, 'truncated', false) || (earliest === undefined)) {
                    complete = true;
                } else {
                    pageEnd = (this.sum (earliest, -1) as number);
                }
            }
            if (!complete) {
                // more candles than eight pages hold: the answer so far stands
                break;
            }
            data = collected;
            dataLength = data.length;
            rangeEnd = widerEnd;
            multiplier = multiplier * 2;
            shortest = shortest * ((tries === 1) ? 12 : 4);
        }
        return this.parseOHLCVs (data, market, timeframe, since, count);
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
     * @param {string} [params.idempotencyKey] 8 characters or more; after a timeout send the order again with the same key and it never trades twice. Without it every call gets a new key, so set it when you retry yourself
     * @param {string} [params.accountId] the Zeta account id
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/#/?id=order-structure}; status 'open' with the Zeta id as id means the broker has not answered yet, fetchOrder (id) tells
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
        // the answer is the record of the change, the order itself is still pending
        const order = this.parseOrder (this.extend ({ 'order': id }, response), market);
        order['status'] = 'open';
        return order;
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
     * @param {int} [params.since] how far back to look for a filled order, 89 days by default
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
        // the deals of the last 90 days, the longest range of one request
        let since = this.safeInteger (params, 'since');
        if (since === undefined) {
            since = this.milliseconds () - 7689600000; // 89 days
        }
        const trades = await this.fetchMyTrades (symbol, since, undefined, this.omit (params, 'since'));
        let hasEntry = false;
        for (let i = 0; i < trades.length; i++) {
            const trade = trades[i];
            const info = this.safeDict (trade, 'info', {});
            if ((this.safeString (trade, 'order') === id) && (this.safeString (info, 'entry') === 'in')) {
                hasEntry = true;
            }
        }
        // on MetaTrader 4 the opening and the closing row of a trade carry the same ticket,
        // the order is the opening one
        const orderTrades: Trade[] = [];
        const deals: List = [];
        for (let i = 0; i < trades.length; i++) {
            const trade = trades[i];
            const info = this.safeDict (trade, 'info', {});
            const isEntry = (this.safeString (info, 'entry') === 'in');
            if ((this.safeString (trade, 'order') === id) && (!hasEntry || isEntry)) {
                orderTrades.push (trade);
                deals.push (info);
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

    parseOrderStatus (status: Str, action: Str = undefined): Str {
        if ((status === 'done') && (action !== undefined)) {
            // 'done' is the outcome of a change or of a cancel, not of a fill
            if (action.indexOf ('cancel') >= 0) {
                return 'canceled';
            }
            if (action.indexOf ('modify') >= 0) {
                return 'open';
            }
        }
        // 'pending', 'sent' and 'unknown' mean the broker has not answered yet: the order may exist,
        // fetchOrder with the same id finds out. A partial fill of a market order leaves no resting rest.
        const statuses: Dict = {
            'filled': 'closed',
            'partially_filled': 'closed',
            'placed': 'open',
            'pending': 'open',
            'sent': 'open',
            'unknown': 'open',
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
            if (this.safeString (order, 'expiration') !== undefined) {
                timeInForce = 'GTD';
            }
        } else {
            if (rawType === 'stop') {
                type = 'market';
                triggerPrice = price;
                price = undefined;
            }
            status = this.parseOrderStatus (this.safeString (order, 'status'), this.safeString (order, 'action'));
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
     * @param {int} [since] the earliest time in ms to fetch trades for, the last 7 days without it; 90 days from since at most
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
        // the API cuts a range to its newest rows before any filter, so the most rows are asked for
        // and symbol, since and limit are applied here
        const request: Dict = {
            'id': accountId,
            'limit': 1000,
        };
        let rangeEnd = until;
        if (since !== undefined) {
            request['from'] = this.iso8601 (since);
            // one request covers 90 days at most
            const longestEnd = (this.sum (since, 7776000000) as number) - 60000;
            if ((rangeEnd === undefined) && (longestEnd < this.milliseconds ())) {
                rangeEnd = longestEnd;
            }
        }
        if (rangeEnd !== undefined) {
            request['to'] = this.iso8601 (rangeEnd);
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
        let data: List = this.safeList (response, 'data', []);
        // a range with more rows answers its newest ones: page back to since
        let truncated = this.safeBool (response, 'truncated', false);
        let pages = 0;
        while (truncated && (since !== undefined) && (pages < 20)) {
            pages = pages + 1;
            const earliest = this.parse8601 (this.safeString (this.safeDict (data, 0, {}), 'time'));
            if (earliest === undefined) {
                break;
            }
            request['to'] = this.iso8601 ((this.sum (earliest, -1) as number));
            const older = await this.privateGetV1AccountsIdHistoryDeals (this.extend (request, query));
            const olderData: List = this.safeList (older, 'data', []);
            data = this.arrayConcat (olderData, data);
            truncated = this.safeBool (older, 'truncated', false);
        }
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
        // MetaTrader books a charge as a negative number, a fee cost is positive and a rebate negative
        const commission = this.safeNumber (trade, 'commission', 0);
        const fee = this.safeNumber (trade, 'fee', 0);
        const charged = this.sum (commission, fee) as number;
        let feeCost = 0;
        if (charged !== 0) {
            feeCost = 0 - charged;
        }
        // on MetaTrader 4 the closing row of a trade carries the ticket of the opening one
        let id = this.safeString (trade, 'ticket');
        if ((id !== undefined) && (this.safeString (trade, 'entry') === 'out') && (id === this.safeString (trade, 'positionId'))) {
            id = id + '-out';
        }
        return this.safeTrade ({
            'info': trade,
            'id': id,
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
                'cost': feeCost,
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
     * @param {string} [side] 'long' or 'short' ('buy' or 'sell' mean the same), to pick the position of that side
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
        if (side === 'buy') {
            positionSide = 'long';
        } else if (side === 'sell') {
            positionSide = 'short';
        }
        const wantedSide: Str = positionSide;
        if (ticket === undefined) {
            const positions = await this.fetchPositions ([ market['symbol'] ], { 'accountId': accountId });
            const found: Position[] = [];
            for (let i = 0; i < positions.length; i++) {
                const position = positions[i];
                if ((wantedSide === undefined) || (this.safeString (position, 'side') === wantedSide)) {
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
        } else if (positionSide === undefined) {
            // the side of the position tells the side of the closing order
            const held = await this.fetchPositions ([ market['symbol'] ], { 'accountId': accountId });
            for (let i = 0; i < held.length; i++) {
                if (this.safeString (held[i], 'id') === ticket) {
                    positionSide = this.safeString (held[i], 'side');
                }
            }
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
        // every close is its own order: one idempotency key or one amount cannot serve them all
        const query: Dict = this.omit (params, [ 'symbol', 'idempotencyKey', 'amount' ]);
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
