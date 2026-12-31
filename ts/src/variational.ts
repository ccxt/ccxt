//  ---------------------------------------------------------------------------

import { ed25519 } from '@noble/curves/ed25519.js';
import Exchange from './abstract/variational.js';
import { AccountNotEnabled, ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, DuplicateOrderId, ExchangeError, ExchangeNotAvailable, InvalidNonce, InvalidOrder, MarketClosed, NotSupported, OperationFailed, OrderNotFound, PermissionDenied, RateLimitExceeded, RequestTimeout } from './base/errors.js';
import { Precise } from './base/Precise.js';
import { TICK_SIZE, ROUND, DECIMAL_PLACES, SIGNIFICANT_DIGITS } from './base/functions/number.js';
import { eddsa } from './base/functions/crypto.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { Balances, Dict, Endpoint, FundingRate, FundingRates, Int, Market, Num, NullableDict, OpenInterest, OpenInterests, Order, OrderSide, OrderType, Position, Status, Str, Strings, Ticker, Tickers, Trade, int } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class variational
 * @augments Exchange
 */
export default class variational extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'variational',
            'name': 'Variational',
            'countries': [ ],
            'version': 'v1',
            'rateLimit': 1000, // 60 request weight per rolling minute, most endpoints cost 1-5 weight
            'certified': false,
            'pro': false,
            'dex': true,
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
                'cancelOrders': false,
                'closeAllPositions': false,
                'closePosition': false,
                'createMarketBuyOrderWithCost': false,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': false,
                'createOrderWithTakeProfitAndStopLoss': true,
                'createReduceOnlyOrder': true,
                'createStopLossOrder': true,
                'createStopOrder': false,
                'createTakeProfitOrder': true,
                'createTriggerOrder': false,
                'editOrder': false,
                'fetchAccounts': false,
                'fetchBalance': true,
                'fetchCanceledOrders': true,
                'fetchClosedOrders': true,
                'fetchCurrencies': false,
                'fetchDepositAddress': false,
                'fetchDeposits': false,
                'fetchFundingHistory': false,
                'fetchFundingInterval': false,
                'fetchFundingRate': 'emulated',
                'fetchFundingRateHistory': false,
                'fetchFundingRates': true,
                'fetchIndexOHLCV': false,
                'fetchLedger': false,
                'fetchLeverage': false,
                'fetchLeverageTiers': false,
                'fetchLiquidations': false,
                'fetchMarginMode': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': false,
                'fetchMyLiquidations': false,
                'fetchMyTrades': true,
                'fetchOHLCV': false,
                'fetchOpenInterest': 'emulated',
                'fetchOpenInterestHistory': false,
                'fetchOpenInterests': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': false,
                'fetchOrders': true,
                'fetchOrderTrades': false,
                'fetchPosition': true,
                'fetchPositionMode': false,
                'fetchPositions': true,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchStatus': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': false,
                'fetchTrades': false,
                'fetchTradingFee': false,
                'fetchTradingFees': false,
                'fetchTransfers': false,
                'fetchWithdrawals': false,
                'reduceMargin': false,
                'sandbox': true,
                'setLeverage': false,
                'setMarginMode': false,
                'setPositionMode': false,
                'transfer': false,
                'withdraw': false,
            },
            'urls': {
                'logo': undefined,
                'api': {
                    // the public api is the legacy read-only endpoint, mainnet only
                    'public': 'https://omni-client-api.prod.ap-northeast-1.variational.io',
                    'private': 'https://api.omni.variational.io',
                },
                'test': {
                    // no testnet host exists for the legacy read-only api
                    'public': 'https://omni-client-api.prod.ap-northeast-1.variational.io',
                    'private': 'https://api.omni.testnet.variational.io',
                },
                'www': 'https://variational.io',
                'doc': [
                    'https://docs.variational.io/api-documentation/overview',
                    'https://docs.variational.io/api-specification/api-information',
                ],
                'fees': 'https://docs.variational.io/omni/trading/fees',
            },
            'api': {
                'public': {
                    'get': {
                        'metadata/stats': { 'cost': 1 } as Endpoint<Dict>, // legacy v1, deprecated
                        'metadata/v2/stats': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'get': {
                        'v1/status': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/openapi.json': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/instruments': { 'cost': 5 } as Endpoint<Dict>,
                        'v1/instruments/{symbol}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/tickers': { 'cost': 5 } as Endpoint<Dict>,
                        'v1/tickers/{symbol}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/account': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/positions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/positions/{symbol}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders/history': { 'cost': 5 } as Endpoint<Dict>,
                        'v1/orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/fills': { 'cost': 5 } as Endpoint<Dict>,
                    },
                    'post': {
                        'v1/orders': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'v1/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders/batch': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': false,
                'privateKey': true,
                'walletAddress': false,
            },
            'fees': {
                'trading': {
                    'tierBased': false,
                    'percentage': true,
                    'maker': this.parseNumber ('0'), // omni is a zero-fee venue
                    'taker': this.parseNumber ('0'),
                },
            },
            'precisionMode': TICK_SIZE,
            'options': {
                'defaultSlippage': '0.01', // required by the exchange on market orders, 1%
                'triggerBy': 'mark', // 'mark' or 'quote'
            },
            'exceptions': {
                'exact': {
                    'not_found': BadRequest,
                    'method_not_allowed': BadRequest,
                    'request_timeout': RequestTimeout,
                    'outcome_unknown': OperationFailed,
                    'invalid_query': BadRequest,
                    'invalid_path': BadRequest,
                    'invalid_body': BadRequest,
                    'validation_failed': BadRequest,
                    'invalid_cursor': BadRequest,
                    'body_too_large': BadRequest,
                    'unknown_symbol': BadSymbol,
                    'missing_credentials': AuthenticationError,
                    'malformed_credentials': AuthenticationError,
                    'timestamp_out_of_window': InvalidNonce,
                    'unknown_key': AuthenticationError,
                    'invalid_signature': AuthenticationError,
                    'key_revoked': AuthenticationError,
                    'key_expired': AuthenticationError,
                    'insufficient_scope': PermissionDenied,
                    'replayed_request': InvalidNonce,
                    'rate_limited': RateLimitExceeded,
                    'overloaded': ExchangeNotAvailable,
                    'account_not_found': AccountNotEnabled,
                    'account_pending': AccountNotEnabled,
                    'invalid_price_increment': InvalidOrder,
                    'market_not_trading': MarketClosed,
                    'market_status_unavailable': ExchangeNotAvailable,
                    'instrument_not_permitted': PermissionDenied,
                    'instrument_not_supported': BadSymbol,
                    'reduce_only_required': InvalidOrder,
                    'no_position_to_reduce': InvalidOrder,
                    'reduce_only_wrong_side': InvalidOrder,
                    'reduce_only_exceeds_position': InvalidOrder,
                    'invalid_trigger_price': InvalidOrder,
                    'conflicting_order': InvalidOrder,
                    'too_many_orders': InvalidOrder,
                    'too_many_resting_orders': InvalidOrder,
                    'below_min_notional': InvalidOrder,
                    'above_max_notional': InvalidOrder,
                    'invalid_size_increment': InvalidOrder,
                    'market_limit_exceeded': InvalidOrder,
                    'risk_check_unavailable': ExchangeNotAvailable,
                    'size_exceeds_liquidity': InvalidOrder,
                    'quote_unavailable': ExchangeNotAvailable,
                    'duplicate_client_order_id': DuplicateOrderId,
                    'order_not_found': OrderNotFound,
                    'order_filled': InvalidOrder,
                    'order_rejected': InvalidOrder,
                    'order_queued': OperationFailed,
                    'service_unavailable': ExchangeNotAvailable,
                    'internal_error': ExchangeError,
                },
                'broad': {
                },
            },
            'features': {
                'default': {
                    'sandbox': true,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': {
                            'last': false,
                            'mark': true,
                            'index': false,
                        },
                        'triggerDirection': false,
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': {
                            'triggerPriceType': {
                                'last': false,
                                'mark': true,
                                'index': false,
                            },
                            'triggerPrice': true,
                            'type': false,
                            'price': false,
                        },
                        'timeInForce': {
                            'IOC': false,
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
                    'fetchOrders': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': undefined,
                        'daysBackCanceled': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOHLCV': undefined,
                },
                'spot': undefined,
                'swap': {
                    'linear': {
                        'extends': 'default',
                    },
                    'inverse': undefined,
                },
            },
        });
    }

    /**
     * @method
     * @name variational#fetchStatus
     * @description the latest known information on the availability of the exchange API
     * @see https://docs.variational.io/api-specification/api-information
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure](https://docs.ccxt.com/#/?id=exchange-status-structure)
     */
    override async fetchStatus (params = {}): Promise<Status> {
        const response = await this.privateGetV1Status (params);
        //
        //     {
        //         "status": "ok"
        //     }
        //
        const statusRaw = this.safeString (response, 'status');
        let status = 'maintenance';
        if (statusRaw === 'ok') {
            status = 'ok';
        }
        return {
            'status': status,
            'updated': undefined,
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name variational#fetchMarkets
     * @description retrieves data on all markets for variational
     * @see https://docs.variational.io/api-specification/instruments
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of [market structures](https://docs.ccxt.com/#/?id=market-structure)
     */
    override async fetchMarkets (params = {}): Promise<Market[]> {
        const response = await this.privateGetV1Instruments (params);
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-PERP",
        //                 "underlying": "BTC",
        //                 "settlement_asset": "USDC",
        //                 "contract_multiplier": 1,
        //                 "price_precision": {
        //                     "min_decimal_figures": 2,
        //                     "max_decimal_only_figures": 4,
        //                     "max_significant_figures": 6
        //                 },
        //                 "size_step": "0.000001",
        //                 "min_notional": "0.1",
        //                 "status": "open",
        //                 "next_open_at": null,
        //                 "next_close_at": null,
        //                 "close_only": false,
        //                 "scheduled_delist_at": null,
        //                 "margin_modes": [ "cross", "isolated" ]
        //             }
        //         ]
        //     }
        //
        const results = this.safeList (response, 'results', []);
        return this.parseMarkets (results);
    }

    override parseMarket (market: Dict): Market {
        //
        //     {
        //         "symbol": "BTC-PERP",
        //         "underlying": "BTC",
        //         "settlement_asset": "USDC",
        //         "contract_multiplier": 1,
        //         "price_precision": { "min_decimal_figures": 2, "max_decimal_only_figures": 4, "max_significant_figures": 6 },
        //         "size_step": "0.000001",
        //         "min_notional": "0.1",
        //         "status": "open",
        //         "next_open_at": null,
        //         "next_close_at": null,
        //         "close_only": false,
        //         "scheduled_delist_at": null,
        //         "margin_modes": [ "cross", "isolated" ]
        //     }
        //
        const id = this.safeString (market, 'symbol');
        const baseId = this.safeString (market, 'underlying');
        const quoteId = this.safeString (market, 'settlement_asset', 'USDC');
        const base = this.safeCurrencyCode (baseId);
        const quote = this.safeCurrencyCode (quoteId);
        const symbol = base + '/' + quote + ':' + quote;
        const marketStatus = this.safeString (market, 'status');
        const closeOnly = this.safeBool (market, 'close_only', false);
        let active = true;
        if (closeOnly || (marketStatus === 'halted')) {
            active = false;
        }
        const pricePrecision = this.safeDict (market, 'price_precision', {});
        const minDecimalFigures = this.safeString (pricePrecision, 'min_decimal_figures');
        const marginModes = this.safeList (market, 'margin_modes', []);
        return this.safeMarketStructure ({
            'id': id,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': quote,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': quoteId,
            'type': 'swap',
            'spot': false,
            'margin': false,
            'swap': true,
            'future': false,
            'option': false,
            'active': active,
            'contract': true,
            'linear': true,
            'inverse': false,
            'contractSize': this.parseNumber ('1'),
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'marginModes': {
                'cross': this.inArray ('cross', marginModes),
                'isolated': this.inArray ('isolated', marginModes),
            },
            'precision': {
                'amount': this.safeNumber (market, 'size_step'),
                'price': this.parseNumber (this.parsePrecision (minDecimalFigures)),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': this.safeNumber (market, 'size_step'),
                    'max': undefined,
                },
                'price': {
                    'min': undefined,
                    'max': undefined,
                },
                'cost': {
                    'min': this.safeNumber (market, 'min_notional'),
                    'max': undefined,
                },
            },
            'created': undefined,
            'info': market,
        });
    }

    /**
     * @method
     * @name variational#fetchTickers
     * @description fetches the latest mark and index prices for all markets
     * @see https://docs.variational.io/api-specification/ticker
     * @param {string[]} [symbols] unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async fetchTickers (symbols: Strings = undefined, params = {}): Promise<Tickers> {
        await this.loadMarkets ();
        const symbolsResolved = this.marketSymbols (symbols);
        const response = await this.privateGetV1Tickers (params);
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-PERP",
        //                 "mark_price": "44616.72",
        //                 "index_price": "44653.15",
        //                 "updated_at": 1796452524390
        //             }
        //         ]
        //     }
        //
        const results = this.safeList (response, 'results', []);
        return this.parseTickers (results, symbolsResolved);
    }

    /**
     * @method
     * @name variational#fetchTicker
     * @description fetches the latest mark and index price for a market
     * @see https://docs.variational.io/api-specification/ticker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async fetchTicker (symbol: string, params = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.privateGetV1TickersSymbol (this.extend (request, params));
        //
        //     {
        //         "symbol": "BTC-PERP",
        //         "mark_price": "44861.97",
        //         "index_price": "44899.6",
        //         "updated_at": 1796451922800
        //     }
        //
        return this.parseTicker (response, market);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         "symbol": "BTC-PERP",
        //         "mark_price": "44861.97",
        //         "index_price": "44899.6",
        //         "updated_at": 1796451922800
        //     }
        //
        const marketId = this.safeString (ticker, 'symbol');
        const marketResolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (ticker, 'updated_at');
        return this.safeTicker ({
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': undefined,
            'bidVolume': undefined,
            'ask': undefined,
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
            'markPrice': this.safeString (ticker, 'mark_price'),
            'indexPrice': this.safeString (ticker, 'index_price'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name variational#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in positions
     * @see https://docs.variational.io/api-specification/account
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override async fetchBalance (params = {}): Promise<Balances> {
        await this.loadMarkets ();
        const response = await this.privateGetV1Account (params);
        //
        //     {
        //         "equity": "7999.9",
        //         "unrealized_pnl": "0",
        //         "initial_margin": "0",
        //         "maintenance_margin": "0",
        //         "cross": {
        //             "balance": "7999.9",
        //             "initial_margin": "0",
        //             "maintenance_margin": "0",
        //             "available": "7999.9"
        //         },
        //         "isolated": []
        //     }
        //
        return this.parseBalance (response);
    }

    override parseBalance (response: Dict): Balances {
        //
        //     {
        //         "equity": "7999.9",
        //         "unrealized_pnl": "0",
        //         "initial_margin": "0",
        //         "maintenance_margin": "0",
        //         "cross": {
        //             "balance": "7999.9",
        //             "initial_margin": "0",
        //             "maintenance_margin": "0",
        //             "available": "7999.9"
        //         },
        //         "isolated": []
        //     }
        //
        const result: Dict = {
            'info': response,
        };
        const cross = this.safeDict (response, 'cross', {});
        const account = this.account ();
        account['free'] = this.safeString (cross, 'available');
        account['used'] = this.safeString (response, 'initial_margin');
        account['total'] = this.safeString (response, 'equity');
        result['USDC'] = account;
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name variational#fetchPositions
     * @description fetch all open positions
     * @see https://docs.variational.io/api-specification/account
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structures](https://docs.ccxt.com/#/?id=position-structure)
     */
    override async fetchPositions (symbols: Strings = undefined, params = {}): Promise<Position[]> {
        await this.loadMarkets ();
        const symbolsResolved = this.marketSymbols (symbols);
        const response = await this.privateGetV1Positions (params);
        //
        //     {
        //         "results": []
        //     }
        //
        const results = this.safeList (response, 'results', []);
        return this.parsePositions (results, symbolsResolved);
    }

    /**
     * @method
     * @name variational#fetchPosition
     * @description fetch data on a single open contract trade position
     * @see https://docs.variational.io/api-specification/account
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [position structure](https://docs.ccxt.com/#/?id=position-structure)
     */
    override async fetchPosition (symbol: string, params = {}): Promise<Position> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.privateGetV1PositionsSymbol (this.extend (request, params));
        //
        //     {
        //         "symbol": "BTC-PERP",
        //         "size": "0.000003",
        //         "entry_price": "44992.72",
        //         "mark_price": "44945.78",
        //         "unrealized_pnl": "-0.00014082",
        //         "realized_pnl": "0",
        //         "cum_funding": "0",
        //         "initial_margin": "0.002697",
        //         "maintenance_margin": "0.001348",
        //         "liquidation_price": null,
        //         "margin_mode": "cross",
        //         "isolated_margin": null,
        //         "leverage": "50",
        //         "opened_at": 1796453728626,
        //         "updated_at": 1796453728626
        //     }
        //
        return this.parsePosition (response, market);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         "symbol": "BTC-PERP",
        //         "size": "0.000003",
        //         "entry_price": "44992.72",
        //         "mark_price": "44945.78",
        //         "unrealized_pnl": "-0.00014082",
        //         "realized_pnl": "0",
        //         "cum_funding": "0",
        //         "initial_margin": "0.002697",
        //         "maintenance_margin": "0.001348",
        //         "liquidation_price": null,
        //         "margin_mode": "cross",
        //         "isolated_margin": null,
        //         "leverage": "50",
        //         "opened_at": 1796453728626,
        //         "updated_at": 1796453728626
        //     }
        //
        const marketId = this.safeString (position, 'symbol');
        const marketResolved = this.safeMarket (marketId, market);
        const size = this.safeString (position, 'size');
        let side: Str = undefined;
        let contracts: Str = undefined;
        if (size !== undefined) {
            side = Precise.stringLt (size, '0') ? 'short' : 'long';
            contracts = Precise.stringAbs (size);
        }
        const markPrice = this.safeString (position, 'mark_price');
        let notional: Str = undefined;
        if ((contracts !== undefined) && (markPrice !== undefined)) {
            notional = Precise.stringMul (contracts, markPrice);
        }
        const timestamp = this.safeInteger (position, 'opened_at');
        const marginMode = this.safeString (position, 'margin_mode');
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': this.safeInteger (position, 'updated_at'),
            'isolated': (marginMode === 'isolated'),
            'hedged': false,
            'side': side,
            'contracts': this.parseNumber (contracts),
            'contractSize': this.parseNumber ('1'),
            'entryPrice': this.safeNumber (position, 'entry_price'),
            'markPrice': this.parseNumber (markPrice),
            'notional': this.parseNumber (notional),
            'leverage': this.safeNumber (position, 'leverage'),
            'collateral': this.safeNumber (position, 'isolated_margin'),
            'initialMargin': this.safeNumber (position, 'initial_margin'),
            'maintenanceMargin': this.safeNumber (position, 'maintenance_margin'),
            'initialMarginPercentage': undefined,
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': this.safeNumber (position, 'unrealized_pnl'),
            'realizedPnl': this.safeNumber (position, 'realized_pnl'),
            'liquidationPrice': this.safeNumber (position, 'liquidation_price'),
            'marginMode': marginMode,
            'marginRatio': undefined,
            'percentage': undefined,
        });
    }

    /**
     * @method
     * @name variational#createOrder
     * @description create a trade order
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] a unique identifier for the order, up to 36 letters, digits, '_', ':' or '-', never reused on the account
     * @param {bool} [params.reduceOnly] true or false, whether the order may only reduce an existing position
     * @param {string} [params.maxSlippage] how far the fill price may be from the mark price, as a fraction of the mark price, e.g. '0.01' for 1%, required by the exchange on market orders, defaults to this.options['defaultSlippage']
     * @param {string} [params.triggerBy] 'mark' or 'quote', the price that triggers the order, defaults to 'mark'
     * @param {float} [params.takeProfitPrice] the price at which a standalone take-profit order is triggered, always reduce-only
     * @param {float} [params.stopLossPrice] the price at which a standalone stop-loss order is triggered, always reduce-only
     * @param {object} [params.takeProfit] a take-profit order to attach, with triggerPrice, and optional triggerBy and maxSlippage
     * @param {object} [params.stopLoss] a stop-loss order to attach, with triggerPrice, and optional triggerBy and maxSlippage
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
            'side': side,
            'size': this.amountToPrecision (symbol, amount),
        };
        const clientOrderId = this.safeString2 (params, 'clientOrderId', 'client_order_id');
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        }
        const defaultTriggerBy = this.safeString (this.options, 'triggerBy', 'mark');
        const triggerBy = this.safeString2 (params, 'triggerBy', 'trigger_by', defaultTriggerBy);
        const maxSlippage = this.safeString2 (params, 'maxSlippage', 'max_slippage');
        const triggerPrice = this.safeString2 (params, 'triggerPrice', 'trigger_price');
        const takeProfitPrice = this.safeString (params, 'takeProfitPrice');
        const stopLossPrice = this.safeString (params, 'stopLossPrice');
        const takeProfit = this.safeDict (params, 'takeProfit');
        const stopLoss = this.safeDict (params, 'stopLoss');
        const reduceOnly = this.safeBool2 (params, 'reduceOnly', 'reduce_only');
        const maxSlippageOrNull = (maxSlippage !== undefined) ? maxSlippage : null;
        const paramsOmitted = this.omit (params, [ 'clientOrderId', 'client_order_id', 'triggerBy', 'trigger_by', 'maxSlippage', 'max_slippage', 'triggerPrice', 'trigger_price', 'takeProfitPrice', 'stopLossPrice', 'takeProfit', 'stopLoss', 'reduceOnly', 'reduce_only' ]);
        if (triggerPrice !== undefined) {
            throw new InvalidOrder (this.id + ' createOrder() does not support a generic triggerPrice, use params["takeProfitPrice"] or params["stopLossPrice"] instead');
        }
        const isTakeProfitTrigger = (takeProfitPrice !== undefined);
        const isStopLossTrigger = (stopLossPrice !== undefined);
        if (isTakeProfitTrigger || isStopLossTrigger) {
            // standalone trigger orders are always reduce-only and do not accept the reduce_only field
            request['trigger_by'] = triggerBy;
            request['max_slippage'] = maxSlippageOrNull;
            if (isTakeProfitTrigger) {
                request['type'] = 'take_profit';
                request['trigger_price'] = this.priceToPrecision (symbol, takeProfitPrice);
            } else {
                request['type'] = 'stop_loss';
                request['trigger_price'] = this.priceToPrecision (symbol, stopLossPrice);
            }
        } else if (type === 'limit') {
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price argument for limit orders');
            }
            request['type'] = 'limit';
            request['price'] = this.priceToPrecision (symbol, price);
            request['trigger_by'] = triggerBy;
            request['max_slippage'] = maxSlippageOrNull;
            if (reduceOnly !== undefined) {
                request['reduce_only'] = reduceOnly;
            }
            if (takeProfit !== undefined) {
                request['take_profit'] = this.childOrderRequest (symbol, takeProfit, defaultTriggerBy);
            }
            if (stopLoss !== undefined) {
                request['stop_loss'] = this.childOrderRequest (symbol, stopLoss, defaultTriggerBy);
            }
        } else if (type === 'market') {
            request['type'] = 'market';
            let slippage = maxSlippage;
            if (slippage === undefined) {
                slippage = this.safeString (this.options, 'defaultSlippage', '0.01');
            }
            request['max_slippage'] = slippage;
            if (reduceOnly !== undefined) {
                request['reduce_only'] = reduceOnly;
            }
            if (takeProfit !== undefined) {
                request['take_profit'] = this.childOrderRequest (symbol, takeProfit, defaultTriggerBy);
            }
            if (stopLoss !== undefined) {
                request['stop_loss'] = this.childOrderRequest (symbol, stopLoss, defaultTriggerBy);
            }
        } else {
            throw new NotSupported (this.id + ' createOrder() does not support order type ' + type);
        }
        const response = await this.privatePostV1Orders (this.extend (request, paramsOmitted));
        //
        //     {
        //         "placed": [
        //             {
        //                 "order_id": "58cef667-339f-4ffb-9015-060fec4cbe44",
        //                 "client_order_id": null,
        //                 "parent_order_id": null,
        //                 "symbol": "BTC-PERP",
        //                 "side": "sell",
        //                 "type": "limit",
        //                 "price": "100000",
        //                 "trigger_by": "mark",
        //                 "size": "0.000003",
        //                 "reduce_only": false,
        //                 "max_slippage": null,
        //                 "status": "open",
        //                 "created_at": 1796452425183
        //             }
        //         ]
        //     }
        //
        //     {
        //         "placed": [
        //             {
        //                 "order_id": "65d3ee55-6182-4d8d-8568-a85b96cb6427",
        //                 "client_order_id": null,
        //                 "parent_order_id": null,
        //                 "symbol": "BTC-PERP",
        //                 "side": "sell",
        //                 "type": "market",
        //                 "size": "0.000003",
        //                 "reduce_only": true,
        //                 "max_slippage": "0.01",
        //                 "status": "queued",
        //                 "created_at": 1796453787630
        //             }
        //         ]
        //     }
        //
        const placed = this.safeList (response, 'placed', []);
        const first = this.safeDict (placed, 0, {});
        return this.parseOrder (first, market);
    }

    /**
     * @ignore
     * @method
     * @name variational#childOrderRequest
     * @description builds the request body for an attached take-profit or stop-loss order
     * @param {string} symbol unified market symbol
     * @param {object} child the takeProfit or stopLoss object from the params
     * @param {string} defaultTriggerBy the default trigger price type
     * @returns {object} the request body for the attached order
     */
    childOrderRequest (symbol: string, child: Dict, defaultTriggerBy: string): Dict {
        const childTriggerPrice = this.safeString2 (child, 'triggerPrice', 'trigger_price');
        if (childTriggerPrice === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder() requires a triggerPrice in the takeProfit and stopLoss params');
        }
        const childTriggerBy = this.safeString2 (child, 'triggerBy', 'trigger_by', defaultTriggerBy);
        const childSlippage = this.safeString2 (child, 'maxSlippage', 'max_slippage');
        const childSlippageOrNull = (childSlippage !== undefined) ? childSlippage : null;
        const result: Dict = {
            'trigger_price': this.priceToPrecision (symbol, childTriggerPrice),
            'trigger_by': childTriggerBy,
            'max_slippage': childSlippageOrNull,
        };
        return result;
    }

    /**
     * @method
     * @name variational#cancelOrder
     * @description cancels an open order
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} id order id
     * @param {string} [symbol] not used by variational cancelOrder ()
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] cancel the order by its client order id instead of the order id
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params = {}): Promise<Order> {
        await this.loadMarkets ();
        const request: Dict = {};
        const clientOrderId = this.safeString2 (params, 'clientOrderId', 'client_order_id');
        const paramsOmitted = this.omit (params, [ 'clientOrderId', 'client_order_id' ]);
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        } else {
            request['order_id'] = id;
        }
        const response = await this.privateDeleteV1Orders (this.extend (request, paramsOmitted));
        //
        //     {
        //         "order_id": "58cef667-339f-4ffb-9015-060fec4cbe44",
        //         "client_order_id": null,
        //         "parent_order_id": null,
        //         "symbol": "BTC-PERP",
        //         "side": "sell",
        //         "type": "limit",
        //         "price": "100000",
        //         "trigger_by": "mark",
        //         "size": "0.000003",
        //         "reduce_only": false,
        //         "max_slippage": null,
        //         "status": "canceled",
        //         "reason": "user_canceled",
        //         "created_at": 1796452425183
        //     }
        //
        return this.parseOrder (response);
    }

    /**
     * @method
     * @name variational#cancelAllOrders
     * @description cancel all open orders, optionally for a single market
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} [symbol] unified market symbol, only cancel orders in the market of this symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async cancelAllOrders (symbol: Str = undefined, params = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        } else {
            request['all'] = true;
        }
        const response = await this.privateDeleteV1OrdersBatch (this.extend (request, params));
        //
        //     { "canceled": [] }
        //
        const canceled = this.safeList (response, 'canceled', []);
        return this.parseOrders (canceled, market);
    }

    /**
     * @method
     * @name variational#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} id order id
     * @param {string} [symbol] not used by variational fetchOrder ()
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] fetch the order by its client order id instead of the order id
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params = {}): Promise<Order> {
        await this.loadMarkets ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const clientOrderId = this.safeString2 (params, 'clientOrderId', 'client_order_id');
        const paramsOmitted = this.omit (params, [ 'clientOrderId', 'client_order_id' ]);
        if (clientOrderId !== undefined) {
            const request: Dict = {
                'client_order_id': clientOrderId,
            };
            const response = await this.privateGetV1Orders (this.extend (request, paramsOmitted));
            const results = this.safeList (response, 'results', []);
            const first = this.safeDict (results, 0);
            if (first === undefined) {
                throw new OrderNotFound (this.id + ' fetchOrder() could not find an order with clientOrderId ' + clientOrderId);
            }
            return this.parseOrder (first, market);
        }
        const requestById: Dict = {
            'order_id': id,
        };
        const responseById = await this.privateGetV1OrdersOrderId (this.extend (requestById, paramsOmitted));
        //
        //     {
        //         "order_id": "58cef667-339f-4ffb-9015-060fec4cbe44",
        //         "client_order_id": null,
        //         "parent_order_id": null,
        //         "symbol": "BTC-PERP",
        //         "side": "sell",
        //         "type": "limit",
        //         "price": "100000",
        //         "trigger_by": "mark",
        //         "size": "0.000003",
        //         "reduce_only": false,
        //         "max_slippage": null,
        //         "status": "canceled",
        //         "reason": "user_canceled",
        //         "created_at": 1796452425183
        //     }
        //
        //     {
        //         "order_id": "65d3ee55-6182-4d8d-8568-a85b96cb6427",
        //         "client_order_id": null,
        //         "parent_order_id": null,
        //         "symbol": "BTC-PERP",
        //         "side": "sell",
        //         "type": "market",
        //         "size": "0.000003",
        //         "reduce_only": true,
        //         "max_slippage": "0.01",
        //         "status": "filled",
        //         "fill_price": "44915.26",
        //         "created_at": 1796453787630
        //     }
        //
        return this.parseOrder (responseById, market);
    }

    /**
     * @method
     * @name variational#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        const response = await this.privateGetV1Orders (this.extend (request, params));
        //
        //     { "results": [] }
        //
        const results = this.safeList (response, 'results', []);
        return this.parseOrders (results, market, since, limit);
    }

    /**
     * @method
     * @name variational#fetchOrders
     * @description fetches information on multiple orders made by the user, newest first
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch orders for
     * @param {string} [params.cursor] pagination cursor from a previous response
     * @returns {Order[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Order[]> {
        await this.loadMarkets ();
        let request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        if (since !== undefined) {
            request['start'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        let paramsResolved = params;
        [ request, paramsResolved ] = this.handleUntilOption ('end', request, paramsResolved);
        const response = await this.privateGetV1OrdersHistory (this.extend (request, paramsResolved));
        //
        //     { "results": [] }
        //
        const results = this.safeList (response, 'results', []);
        return this.parseOrders (results, market, since, limit);
    }

    /**
     * @method
     * @name variational#fetchClosedOrders
     * @description fetches information on multiple closed orders made by the user
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch orders for
     * @returns {Order[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Order[]> {
        const orders = await this.fetchOrders (symbol, since, limit, params);
        //
        //     []
        //
        return this.filterBy (orders, 'status', 'closed') as Order[];
    }

    /**
     * @method
     * @name variational#fetchCanceledOrders
     * @description fetches information on multiple canceled orders made by the user
     * @see https://docs.variational.io/api-specification/orders
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch orders for
     * @returns {Order[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchCanceledOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Order[]> {
        const orders = await this.fetchOrders (symbol, since, limit, params);
        //
        //     []
        //
        return this.filterBy (orders, 'status', 'canceled') as Order[];
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'queued': 'open',
            'open': 'open',
            'untriggered': 'open',
            'filled': 'closed',
            'rejected': 'rejected',
            'canceled': 'canceled',
        };
        return this.safeString (statuses, status, status);
    }

    parseOrderType (type: Str): Str {
        const types: Dict = {
            'market': 'market',
            'limit': 'limit',
            'stop_limit': 'limit',
            'take_profit': 'market',
            'stop_loss': 'market',
        };
        return this.safeString (types, type, type);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        //     {
        //         "order_id": "58cef667-339f-4ffb-9015-060fec4cbe44",
        //         "client_order_id": null,
        //         "parent_order_id": null,
        //         "symbol": "BTC-PERP",
        //         "side": "sell",
        //         "type": "limit",
        //         "price": "100000",
        //         "trigger_by": "mark",
        //         "size": "0.000003",
        //         "reduce_only": false,
        //         "max_slippage": null,
        //         "status": "canceled",
        //         "reason": "user_canceled",
        //         "created_at": 1796452425183
        //     }
        //
        //     {
        //         "order_id": "65d3ee55-6182-4d8d-8568-a85b96cb6427",
        //         "client_order_id": null,
        //         "parent_order_id": null,
        //         "symbol": "BTC-PERP",
        //         "side": "sell",
        //         "type": "market",
        //         "size": "0.000003",
        //         "reduce_only": true,
        //         "max_slippage": "0.01",
        //         "status": "filled",
        //         "fill_price": "44915.26",
        //         "created_at": 1796453787630
        //     }
        //
        const marketId = this.safeString (order, 'symbol');
        const marketResolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (order, 'created_at');
        const rawType = this.safeString (order, 'type');
        const triggerPrice = this.safeString (order, 'trigger_price');
        let takeProfitPrice: Str = undefined;
        let stopLossPrice: Str = undefined;
        if (rawType === 'take_profit') {
            takeProfitPrice = triggerPrice;
        } else if (rawType === 'stop_loss') {
            stopLossPrice = triggerPrice;
        }
        return this.safeOrder ({
            'id': this.safeString (order, 'order_id'),
            'clientOrderId': this.safeString (order, 'client_order_id'),
            'info': order,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': undefined,
            'symbol': marketResolved['symbol'],
            'type': this.parseOrderType (rawType),
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': this.safeString (order, 'side'),
            'price': this.safeString (order, 'price'),
            'triggerPrice': triggerPrice,
            'takeProfitPrice': takeProfitPrice,
            'stopLossPrice': stopLossPrice,
            'amount': this.safeString (order, 'size'),
            'cost': undefined,
            'average': this.safeString (order, 'fill_price'),
            'filled': undefined,
            'remaining': undefined,
            'status': this.parseOrderStatus (this.safeString (order, 'status')),
            'reduceOnly': this.safeBool (order, 'reduce_only'),
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }

    /**
     * @method
     * @name variational#fetchMyTrades
     * @description fetch all fills made by the user, newest first
     * @see https://docs.variational.io/api-specification/fills
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trade structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch trades for
     * @param {string} [params.cursor] pagination cursor from a previous response
     * @returns {Trade[]} a list of [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        let request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        if (since !== undefined) {
            request['start'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        let paramsResolved = params;
        [ request, paramsResolved ] = this.handleUntilOption ('end', request, paramsResolved);
        const response = await this.privateGetV1Fills (this.extend (request, paramsResolved));
        //
        //     { "results": [] }
        //
        const results = this.safeList (response, 'results', []);
        return this.parseTrades (results, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        const marketId = this.safeString (trade, 'symbol');
        const marketResolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (trade, 'created_at');
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'trade_id'),
            'order': this.safeString (trade, 'order_id'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'type': undefined,
            'side': this.safeString (trade, 'side'),
            'takerOrMaker': undefined,
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString (trade, 'size'),
            'cost': undefined,
            'fee': undefined,
        }, marketResolved);
    }

    /**
     * @method
     * @name variational#fetchFundingRates
     * @description fetch the current funding rates for all perpetual markets, using the public legacy read-only api which reports mainnet data
     * @see https://docs.variational.io/technical-documentation/api
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [funding rate structures](https://docs.ccxt.com/#/?id=funding-rates-structure), indexed by market symbols
     */
    override async fetchFundingRates (symbols: Strings = undefined, params = {}): Promise<FundingRates> {
        await this.loadMarkets ();
        const symbolsResolved = this.marketSymbols (symbols);
        const response = await this.publicGetMetadataV2Stats (params);
        //
        //     {
        //         "listings": [
        //             {
        //                 "ticker": "BTC-PERP",
        //                 "contract_type": "perpetual",
        //                 "name": "Bitcoin",
        //                 "mark_price": "44736.64764358433",
        //                 "volume_24h": "846651342.048179",
        //                 "open_interest": {
        //                     "long_open_interest": "47898352.405134980192147132000",
        //                     "short_open_interest": "22642858.886639539559107492000"
        //                 },
        //                 "funding": {
        //                     "last": { "annualized_rate": "0.02716", "interval_rate": "0.00002480" },
        //                     "next": { "annualized_rate": "0.02716", "interval_rate": "0.00002480" },
        //                     "interval_seconds": 28800,
        //                     "next_timestamp": 1796457600
        //                 },
        //                 "base_spread_bps": "1.0841223595115619106575490000",
        //                 "quotes": { "updated_at": "2026-12-05T06:35:13.036341546Z", ... }
        //             }
        //         ]
        //     }
        //
        const listings = this.safeList (response, 'listings', []);
        const rows = [];
        for (let i = 0; i < listings.length; i++) {
            const listing = this.safeDict (listings, i, {});
            const listingMarketId = this.safeString (listing, 'ticker');
            // the stats endpoint also reports index/swap listings that are not tradeable markets
            if ((listingMarketId !== undefined) && (this.markets_by_id !== undefined) && (listingMarketId in this.markets_by_id)) {
                rows.push (listing);
            }
        }
        return this.parseFundingRates (rows, symbolsResolved);
    }

    override parseFundingRate (contract: NullableDict, market: Market = undefined): FundingRate {
        //
        //     {
        //         "ticker": "BTC-PERP",
        //         "mark_price": "44736.64764358433",
        //         "funding": {
        //             "last": { "interval_rate": "0.00002480" },
        //             "next": { "interval_rate": "0.00002480" },
        //             "interval_seconds": 28800,
        //             "next_timestamp": 1796457600
        //         }
        //     }
        //
        const marketId = this.safeString (contract, 'ticker');
        const marketResolved = this.safeMarket (marketId, market);
        const funding = this.safeDict (contract, 'funding', {});
        const lastRate = this.safeDict (funding, 'last', {});
        const nextRate = this.safeDict (funding, 'next', {});
        const intervalSeconds = this.safeInteger (funding, 'interval_seconds');
        let interval: Str = undefined;
        if (intervalSeconds !== undefined) {
            const hours = this.parseToInt (intervalSeconds / 3600);
            interval = this.numberToString (hours) + 'h';
        }
        return {
            'info': contract,
            'symbol': marketResolved['symbol'],
            'markPrice': this.safeNumber (contract, 'mark_price'),
            'indexPrice': undefined,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'fundingRate': this.safeNumber (lastRate, 'interval_rate'),
            'fundingTimestamp': this.safeTimestamp (funding, 'next_timestamp'),
            'fundingDatetime': this.iso8601 (this.safeTimestamp (funding, 'next_timestamp')),
            'nextFundingRate': this.safeNumber (nextRate, 'interval_rate'),
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': interval,
        } as FundingRate;
    }

    /**
     * @method
     * @name variational#fetchOpenInterests
     * @description fetch the open interest of all markets, using the public legacy read-only api which reports mainnet data
     * @see https://docs.variational.io/technical-documentation/api
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [open interest structures](https://docs.ccxt.com/#/?id=open-interest-structure), indexed by market symbols
     */
    override async fetchOpenInterests (symbols: Strings = undefined, params = {}): Promise<OpenInterests> {
        await this.loadMarkets ();
        const symbolsResolved = this.marketSymbols (symbols);
        const response = await this.publicGetMetadataV2Stats (params);
        //
        //     {
        //         "listings": [
        //             {
        //                 "ticker": "BTC-PERP",
        //                 "mark_price": "44632.39516084741",
        //                 "open_interest": {
        //                     "long_open_interest": "46964138.060518439282627853000",
        //                     "short_open_interest": "23100744.767319952664510043000"
        //                 },
        //                 "quotes": { "updated_at": "2026-12-05T06:36:08.074709869Z", ... }
        //             }
        //         ]
        //     }
        //
        const listings = this.safeList (response, 'listings', []);
        const rows = [];
        for (let i = 0; i < listings.length; i++) {
            const listing = this.safeDict (listings, i, {});
            const listingMarketId = this.safeString (listing, 'ticker');
            // the stats endpoint also reports index/swap listings that are not tradeable markets
            if ((listingMarketId !== undefined) && (this.markets_by_id !== undefined) && (listingMarketId in this.markets_by_id)) {
                rows.push (listing);
            }
        }
        return this.parseOpenInterests (rows, symbolsResolved) as OpenInterests;
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        //
        //     {
        //         "ticker": "BTC-PERP",
        //         "contract_type": "perpetual",
        //         "mark_price": "44632.39516084741",
        //         "open_interest": {
        //             "long_open_interest": "46964138.060518439282627853000",
        //             "short_open_interest": "23100744.767319952664510043000"
        //         },
        //         "quotes": { "updated_at": "2026-12-05T06:36:08.074709869Z", ... }
        //     }
        //
        const marketId = this.safeString (interest, 'ticker');
        const marketResolved = this.safeMarket (marketId, market);
        const openInterest = this.safeDict (interest, 'open_interest', {});
        const longOpenInterest = this.safeString (openInterest, 'long_open_interest');
        const shortOpenInterest = this.safeString (openInterest, 'short_open_interest');
        let value: Str = undefined;
        if ((longOpenInterest !== undefined) && (shortOpenInterest !== undefined)) {
            value = Precise.stringAdd (longOpenInterest, shortOpenInterest);
        }
        const quotes = this.safeDict (interest, 'quotes', {});
        const timestamp = this.parse8601 (this.safeString (quotes, 'updated_at'));
        return this.safeOpenInterest ({
            'info': interest,
            'symbol': marketResolved['symbol'],
            'openInterestAmount': undefined,
            'openInterestValue': this.parseNumber (value),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        }, marketResolved);
    }

    override priceToPrecision (symbol: Str, price: any): Str {
        //
        // prices use significant-figure precision rules rather than a fixed tick size:
        // - prices of 1 or more always allow min_decimal_figures decimal places,
        //   or up to max_significant_figures significant digits
        // - prices below 1 allow max_decimal_only_figures significant digits
        //
        const market = this.market (symbol);
        const info = this.safeDict (market, 'info', {});
        const pricePrecision = this.safeDict (info, 'price_precision');
        if (pricePrecision === undefined) {
            return this.decimalToPrecision (price, ROUND, this.safeNumber (market['precision'], 'price'), this.precisionMode, this.paddingMode);
        }
        const minDecimalFigures = this.safeInteger (pricePrecision, 'min_decimal_figures', 2);
        const maxDecimalOnlyFigures = this.safeInteger (pricePrecision, 'max_decimal_only_figures', 4);
        const maxSignificantFigures = this.safeInteger (pricePrecision, 'max_significant_figures', 6);
        const priceString = this.numberToString (price);
        if (Precise.stringLt (priceString, '1')) {
            return this.decimalToPrecision (price, ROUND, maxDecimalOnlyFigures, SIGNIFICANT_DIGITS, this.paddingMode);
        }
        const significant = this.decimalToPrecision (price, ROUND, maxSignificantFigures, SIGNIFICANT_DIGITS, this.paddingMode);
        const decimalPlaces = this.decimalToPrecision (price, ROUND, minDecimalFigures, DECIMAL_PLACES, this.paddingMode);
        const diffSignificant = Precise.stringAbs (Precise.stringSub (priceString, significant));
        const diffDecimal = Precise.stringAbs (Precise.stringSub (priceString, decimalPlaces));
        if (Precise.stringLe (diffSignificant, diffDecimal)) {
            return significant;
        }
        return decimalPlaces;
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        const baseUrl = this.safeString (this.urls['api'], apiName);
        if (baseUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
        }
        let endpoint = '/' + this.implodeParams (path, params);
        const query = this.omit (params, this.extractParams (path));
        let body: Str = undefined;
        let headers: NullableDict = undefined;
        if (apiName === 'public') {
            if (Object.keys (query).length > 0) {
                endpoint += '?' + this.urlencode (query);
            }
            const publicUrl = baseUrl + endpoint;
            return { 'url': publicUrl, 'method': method, 'body': body, 'headers': headers };
        }
        this.checkRequiredCredentials ();
        if (method === 'POST') {
            body = this.json (query);
        } else if (Object.keys (query).length > 0) {
            endpoint += '?' + this.urlencode (query);
        }
        let bodyPayload = '';
        if (body !== undefined) {
            bodyPayload = body;
        }
        const bodyHash = this.hash (this.encode (bodyPayload), sha256, 'hex');
        let environment = 'mainnet';
        if (baseUrl.indexOf ('testnet') >= 0) {
            environment = 'testnet';
        }
        const timestamp = this.numberToString (this.milliseconds ());
        const auth = 'variational-omni-api/v1' + "\n" + environment + "\n" + this.apiKey + "\n" + timestamp + "\n" + method + "\n" + endpoint + "\n" + bodyHash; // eslint-disable-line quotes
        let privateKeyHex = this.privateKey;
        if (privateKeyHex.indexOf ('0x') === 0) {
            privateKeyHex = privateKeyHex.slice (2);
        }
        const seed = this.base16ToBinary (privateKeyHex);
        const signature = eddsa (this.encode (auth), seed, ed25519);
        const signatureBinary = this.base64ToBinary (signature);
        const signatureHex = this.binaryToBase16 (signatureBinary);
        headers = {
            'x-variational-key': this.apiKey,
            'x-request-timestamp-ms': timestamp,
            'x-variational-signature': '0x' + signatureHex,
        };
        if (body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }
        const url = baseUrl + endpoint;
        return { 'url': url, 'method': method, 'body': body, 'headers': headers };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: any, requestHeaders: NullableDict, requestBody: Str) {
        if (response === undefined) {
            return undefined;
        }
        //
        //     {
        //         "error_code": "rate_limited",
        //         "error_message": "rate limit exceeded",
        //         "retry_after_ms": 1500,
        //         "request_id": "..."
        //     }
        //
        const errorCode = this.safeString (response, 'error_code');
        if (errorCode === undefined) {
            return undefined;
        }
        const feedback = this.id + ' ' + body;
        this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
        const message = this.safeString (response, 'error_message', '');
        this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
        throw new ExchangeError (feedback);
    }
}
