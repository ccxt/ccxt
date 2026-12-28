
//  ---------------------------------------------------------------------------

import { md5 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import Exchange from './abstract/lbank.js';
import { ExchangeError, InvalidAddress, DuplicateOrderId, InsufficientFunds, InvalidOrder, InvalidNonce, AuthenticationError, RateLimitExceeded, PermissionDenied, BadRequest, BadSymbol, ArgumentsRequired, NotSupported, NullResponse, OrderNotFound, ExchangeNotAvailable, OperationFailed, AccountSuspended } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import { Precise } from './base/Precise.js';
import { rsa } from './base/functions/rsa.js';
import type { BalanceAccount, Balances, Currency, Dictionary, List, Bool, Currencies, Dict, Int, Market, Num, OHLCV, Order, OrderBook, OrderSide, OrderType, Str, Strings, Ticker, Tickers, Trade, TradingFeeInterface, Transaction, int, DepositAddress, FundingRates, FundingRate, FundingRateHistory, NullableDict, DepositWithdrawFees, Endpoint, Position, Leverage, LeverageTier, MarginModification, TransferEntry } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class lbank
 * @augments Exchange
 */
export default class lbank extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'lbank',
            'name': 'LBank',
            'countries': [ 'CN' ],
            'version': 'v3',
            // 10 requests per second per IP / UID
            'rateLimit': 100,
            'pro': true,
            'has': {
                'CORS': false,
                'spot': true,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': true,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'cancelOrders': true,
                'createMarketBuyOrderWithCost': true,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createPostOnlyOrder': true,
                'createReduceOnlyOrder': true,
                'createStopLimitOrder': true,
                'createStopMarketOrder': true,
                'createStopOrder': true,
                'createTriggerOrder': true,
                'editOrder': true,
                'fetchBalance': true,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchCanceledAndClosedOrders': true,
                'fetchCanceledOrders': true,
                'fetchClosedOrders': true,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': true,
                'fetchDepositAddress': true,
                'fetchDepositAddresses': false,
                'fetchDepositAddressesByNetwork': false,
                'fetchDeposits': true,
                'fetchDepositWithdrawFee': 'emulated',
                'fetchDepositWithdrawFees': true,
                'fetchFundingHistory': false,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': true,
                'fetchIndexOHLCV': true,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchIsolatedPositions': false,
                'fetchLeverage': true,
                'fetchLeverageTiers': false,
                'fetchMarginMode': false,
                'fetchMarketLeverageTiers': true,
                'fetchMarkets': true,
                'fetchMarkOHLCV': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrders': false,
                'fetchPosition': true,
                'fetchPositionMode': false,
                'fetchPositions': true,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': false,
                'fetchTransactionFees': false,
                'fetchWithdrawals': true,
                'reduceMargin': true,
                'setLeverage': true,
                'setMarginMode': true,
                'setPositionMode': true,
                'transfer': true,
                'withdraw': true,
            },
            'timeframes': {
                '1m': '1m',
                '3m': '3m',
                '5m': '5m',
                '15m': '15m',
                '30m': '30m',
                '1h': '1h',
                '2h': '2h',
                '4h': '4h',
                '6h': '6h',
                '8h': '8h',
                '12h': '12h',
                '1d': '1d',
                '1w': '1w',
                '1M': '1o',
            },
            'urls': {
                'logo': 'https://user-images.githubusercontent.com/1294454/38063602-9605e28a-3302-11e8-81be-64b1e53c4cfb.jpg',
                'api': {
                    'v3': 'https://openapi.lbank.com',
                    'rest': 'https://api.lbank.info',
                    'contract': 'https://lbkperp.lbank.com',
                },
                'api2': 'https://api.lbkex.com',
                'www': 'https://www.lbank.com',
                'doc': 'https://www.lbank.com/apidocs/',
                'fees': 'https://support.lbank.site/hc/en-gb/articles/900000535703-Trading-Fees-From-14-00-on-April-7-2020-UTC-8-',
                'referral': 'https://www.lbank.com/login/?icode=7QCY',
            },
            'api': {
                'v3': {
                    'public': {
                        'get': {
                            'assetConfigs': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'market/time': { 'cost': 1 } as Endpoint<Dict>,
                            'market/symbols': { 'cost': 1 } as Endpoint<Dict>,
                            'market/tickers': { 'cost': 1 } as Endpoint<Dict>,
                            'market/tickers-full': { 'cost': 1 } as Endpoint<Dict>,
                            'market/depth': { 'cost': 1 } as Endpoint<Dict>,
                            'market/trades': { 'cost': 1 } as Endpoint<Dict>,
                            'market/kline': { 'cost': 1 } as Endpoint<Dict>,
                            'market/funding-history': { 'cost': 1 } as Endpoint<Dict>,
                            'market/risk-limit': { 'cost': 1 } as Endpoint<Dict>,
                            'getTradingStatus': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'private': {
                        'get': {
                            'account/wallet-balance': { 'cost': 1 } as Endpoint<Dict>,
                            'account/fee-rate': { 'cost': 1 } as Endpoint<Dict>,
                            'order/realtime': { 'cost': 1 } as Endpoint<Dict>,
                            'position/list': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            // trading
                            'order/create': { 'cost': 1 } as Endpoint<Dict>,
                            'order/pre-check': { 'cost': 1 } as Endpoint<Dict>,
                            'order/amend': { 'cost': 1 } as Endpoint<Dict>,
                            'order/cancel': { 'cost': 1 } as Endpoint<Dict>,
                            'order/cancel-batch': { 'cost': 1 } as Endpoint<Dict>,
                            'order/cancel-all': { 'cost': 1 } as Endpoint<Dict>,
                            // orders
                            'order/user/his/detail': { 'cost': 1 } as Endpoint<Dict>,
                            'order/user/history': { 'cost': 1 } as Endpoint<Dict>,
                            'order/user/trade-history': { 'cost': 1 } as Endpoint<Dict>,
                            'order/user/trans_log': { 'cost': 1 } as Endpoint<Dict>,
                            // positions
                            'position/set-leverage': { 'cost': 1 } as Endpoint<Dict>,
                            'position/switch-isolated': { 'cost': 1 } as Endpoint<Dict>,
                            'position/switch-mode': { 'cost': 1 } as Endpoint<Dict>,
                            'position/add-margin': { 'cost': 1 } as Endpoint<Dict>,
                            'position/trading-stop': { 'cost': 1 } as Endpoint<Dict>,
                            // assets
                            'asset/futures/transfer': { 'cost': 1 } as Endpoint<Dict>,
                            'asset/futures/transfer/query': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/wallet/withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/wallet/deposit_history': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/wallet/withdraws': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/get_deposit_address': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/add_deposit_address': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/asset_detail': { 'cost': 1 } as Endpoint<Dict>,
                            // broker
                            'broker/bind-user': { 'cost': 1 } as Endpoint<Dict>,
                            'broker/api-key/ips/query': { 'cost': 1 } as Endpoint<Dict>,
                            'broker/api-key/ips/update': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
                // the v2 api is retired by the exchange in january 2027
                // it is kept for fetchCurrencies and for the websocket subscribe keys
                'spot': {
                    'public': {
                        'get': {
                            'currencyPairs': { 'cost': 1 } as Endpoint<Dict>,
                            'accuracy': { 'cost': 1 } as Endpoint<Dict>,
                            'usdToCny': { 'cost': 1 } as Endpoint<Dict>,
                            'assetConfigs': { 'cost': 1 } as Endpoint<Dict>,
                            'withdrawConfigs': { 'cost': 1.5 } as Endpoint<Dict>, // frequently rate-limits, so increase this endpoint RL
                            'timestamp': { 'cost': 1 } as Endpoint<Dict>,
                            'ticker/24hr': { 'cost': 1 } as Endpoint<Dict>,
                            'ticker': { 'cost': 1 } as Endpoint<Dict>,
                            'depth': { 'cost': 1 } as Endpoint<Dict>,
                            'incrDepth': { 'cost': 1 } as Endpoint<Dict>,
                            'trades': { 'cost': 1 } as Endpoint<Dict>,
                            'kline': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/system_ping': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/incrDepth': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/trades': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/ticker/price': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/ticker/bookTicker': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'supplement/system_status': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'private': {
                        'post': {
                            'user_info': { 'cost': 1 } as Endpoint<Dict>,
                            'subscribe/get_key': { 'cost': 1 } as Endpoint<Dict>,
                            'subscribe/refresh_key': { 'cost': 1 } as Endpoint<Dict>,
                            'subscribe/destroy_key': { 'cost': 1 } as Endpoint<Dict>,
                            'get_deposit_address': { 'cost': 1 } as Endpoint<Dict>,
                            'deposit_history': { 'cost': 1 } as Endpoint<Dict>,
                            'create_order': { 'cost': 1 } as Endpoint<Dict>,
                            'batch_create_order': { 'cost': 1 } as Endpoint<Dict>,
                            'cancel_order': { 'cost': 1 } as Endpoint<Dict>,
                            'cancel_clientOrders': { 'cost': 1 } as Endpoint<Dict>,
                            'orders_info': { 'cost': 1 } as Endpoint<Dict>,
                            'orders_info_history': { 'cost': 1 } as Endpoint<Dict>,
                            'order_transaction_detail': { 'cost': 1 } as Endpoint<Dict>,
                            'transaction_history': { 'cost': 1 } as Endpoint<Dict>,
                            'orders_info_no_deal': { 'cost': 1 } as Endpoint<Dict>,
                            'withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'withdrawCancel': { 'cost': 1 } as Endpoint<Dict>,
                            'withdraws': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/user_info': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/deposit_history': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/withdraws': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/get_deposit_address': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/add_deposit_address': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/asset_detail': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/customer_trade_fee': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/api_Restrictions': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/system_ping': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/create_order_test': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/create_order': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/cancel_order': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/cancel_order_by_symbol': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/orders_info': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/orders_info_no_deal': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/orders_info_history': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/user_info_account': { 'cost': 1 } as Endpoint<Dict>,
                            'supplement/transaction_history': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/wallet/withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/wallet/deposit_history': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/wallet/withdraws': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/trade/orders_info': { 'cost': 1 } as Endpoint<Dict>,
                            'spot/trade/orders_info_history': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
                'contract': {
                    'public': {
                        'get': {
                            'cfd/openApi/v1/pub/getTime': { 'cost': 1 } as Endpoint<Dict>,
                            'cfd/openApi/v1/pub/instrument': { 'cost': 1 } as Endpoint<Dict>,
                            'cfd/openApi/v1/pub/marketData': { 'cost': 1 } as Endpoint<Dict>,
                            'cfd/openApi/v1/pub/marketOrder': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
            },
            'fees': {
                'trading': {
                    'maker': this.parseNumber ('0.001'),
                    'taker': this.parseNumber ('0.001'),
                },
                'funding': {
                    'withdraw': {},
                },
            },
            'commonCurrencies': {
                'XBT': 'XBT', // not BTC!
                'HIT': 'Hiver',
                'VET_ERC20': 'VEN',
                'PNT': 'Penta',
            },
            'precisionMode': TICK_SIZE,
            'exceptions': {
                'exact': {
                    // gateway
                    '1710001': ExchangeNotAvailable, // API not configured
                    '1710002': ExchangeNotAvailable, // API disabled
                    '1710003': AuthenticationError, // Invalid api key
                    '1710004': PermissionDenied, // Permission denied
                    '1710005': InvalidNonce, // Timestamp missing
                    '1710006': InvalidNonce, // Timestamp invalid
                    '1710007': InvalidNonce, // Timestamp expired
                    '1710008': AuthenticationError, // Invalid signature
                    '1710009': InvalidNonce, // Nonce missing
                    '1710010': InvalidNonce, // Nonce replay
                    '1710011': BadRequest, // Duplicate request
                    '1710012': RateLimitExceeded, // Too many requests
                    '1710013': AuthenticationError, // Api key expired
                    '1710014': PermissionDenied, // Ip not allowed
                    '1710015': PermissionDenied, // API key permission not enabled
                    '1710016': PermissionDenied, // API key IP not authorized
                    '1710017': PermissionDenied, // API key symbol permission not enabled
                    '1710018': PermissionDenied, // API key endpoint permission not enabled
                    '1710019': PermissionDenied, // API key category mismatch
                    '1710020': AuthenticationError, // Secret key non-existent
                    '1710021': AuthenticationError, // Account non-existent
                    '1710022': AuthenticationError, // Invalid signature
                    '1710023': PermissionDenied, // API Key permission denied, Invalid IP or permissions
                    '1710024': BadRequest, // broker information error
                    // trading
                    '2020001': BadRequest, // Invalid parameter
                    '2020002': ExchangeNotAvailable, // System busy, please try again later
                    '2020010': PermissionDenied, // permission denial
                    '2020011': BadRequest, // Invalid parameter
                    '2020019': BadRequest, // Invalid parameter
                    '2020020': RateLimitExceeded, // Too many visits. Exceeded the API Rate Limit.
                    '2020023': BadRequest, // already processed
                    '2020024': PermissionDenied, // trading banned can not create open order
                    '2020026': PermissionDenied, // Trade banned until upgrade process is completed
                    '2020027': PermissionDenied, // Trade banned
                    '2020029': OrderNotFound, // order not exists
                    '2020032': AccountSuspended, // User had been banned
                    '2021001': DuplicateOrderId, // OrderLinkedID is duplicate
                    '2021003': InvalidOrder, // QtyOutOfRange
                    '2021004': InvalidOrder, // The number of contracts exceeds maximum limit allowed
                    '2021008': InsufficientFunds, // ab is not enough
                    '2021011': InvalidOrder, // This contract only supports position reduction operation
                    '2021032': InsufficientFunds, // ab is not enough
                    '2021038': InsufficientFunds, // insufficient wallet balance
                    '2021039': OrderNotFound, // order already cancelled
                    '2021044': InsufficientFunds, // ab not enough for new leverage
                    '2021049': InsufficientFunds, // ab is not enough
                    '2021054': InvalidOrder, // number of active orders great than limit
                    '2021057': InvalidOrder, // order not modified
                    '2021064': BadSymbol, // symbol:{} not exists
                    '2021069': InvalidOrder, // position size is zero
                    '2021124': InvalidOrder, // Order does not meet minimum order value
                    '2021170': InvalidOrder, // Order price cannot be smaller than {}, the price limitation.
                    '2021171': InvalidOrder, // Order price cannot be higher than {}, the price limitation.
                    '2021250': InvalidOrder, // symbol is not in trading time
                    '2021252': InvalidOrder, // Price invalid
                    '2021253': InvalidOrder, // Qty invalid
                    '2022001': BadSymbol, // symbol not exists
                    '2022002': BadSymbol, // symbol is not supported {}
                    '2022006': InvalidOrder, // order amount great than max trade amount
                    '2022007': InvalidOrder, // order amount less than min trade amount
                    '2022008': InvalidOrder, // order amount precision too long
                    '2022009': InvalidOrder, // price over max value
                    '2022010': InvalidOrder, // order price precision too long
                    '2022011': InvalidOrder, // order qty great than max trade quantity
                    '2022012': InvalidOrder, // order qty less than min trade quantity
                    '2022013': InvalidOrder, // order qty precision too long
                    '2022014': InvalidOrder, // market order not allow now
                    '2022018': InvalidOrder, // stop limit order not allow now
                    '2022019': DuplicateOrderId, // order link id duplicate
                    '2022020': PermissionDenied, // openapi trade not allow
                    '2022021': InvalidOrder, // symbol not allow to trade
                    '2022023': InvalidOrder, // Order price cannot be higher than {} times the open price
                    '2022024': InvalidOrder, // Order price cannot be higher than {}, the price limitation.
                    '2022025': InvalidOrder, // Order price cannot be lower than {}, the price limitation
                    '2022030': InvalidOrder, // order has been rejected
                    '2022031': OrderNotFound, // order has been finished
                    '2022032': OrderNotFound, // order has been cancelled
                    '2022033': InvalidOrder, // order status invalid
                    '2022038': InsufficientFunds, // Insufficient account balance
                    '2022039': OrderNotFound, // order not exists or too late to cancel
                    '2022051': InvalidOrder, // working order num cannot greater than {}
                    '2022060': InvalidOrder, // The modified contract quantity cannot be less than the filled quantity.
                    '2022061': OperationFailed, // The order is processing and can not be operated, please try again later
                    '2022112': InvalidOrder, // Order price cannot be lower than {}, the price limitation.
                    '2022113': InvalidOrder, // Order price cannot be higher than {}, the price limitation
                    '2022118': InvalidOrder, // The order remains unchanged as the parameters entered match the existing ones.
                    '2023042': InsufficientFunds, // ab not enough
                    // assets
                    '10000': ExchangeError, // system error
                    '10001': ArgumentsRequired, // required parameter
                    '10002': BadRequest, // invalid account
                    '10003': BadRequest, // invalid parameter
                    '10006': AuthenticationError, // invalid user
                    '10008': BadSymbol, // no valid coin
                    '10016': InsufficientFunds, // Insufficient account balance
                    '10030': OperationFailed, // Processing or result not yet determined
                    '10701': BadSymbol, // invalid asset
                    '20068': InsufficientFunds, // Insufficient available account balance
                    '20162': BadSymbol, // Invalid asset code
                    '20350': ExchangeError, // Daily withdrawal limit exceeded
                    '20351': BadRequest, // Withdrawal amount is below the minimum
                    '21313': PermissionDenied, // Withdrawal address whitelist verification failed
                    '21315': ArgumentsRequired, // Chain name is required
                    '21388': PermissionDenied, // restricted region
                    '30001': ExchangeError, // transfer failed
                    '60016': InvalidAddress, // Invalid address or address length
                    '60020': InsufficientFunds, // Insufficient fee
                    '60045': InsufficientFunds, // Withdrawal failed due to insufficient withdrawable balance
                    '60056': ArgumentsRequired, // Memo is required
                    '60057': InvalidAddress, // Memo format is invalid
                    '6000070': InvalidAddress, // Recipient address is invalid
                    '6000076': InvalidAddress, // Address is invalid
                    '6000077': InvalidAddress, // Address format is invalid
                },
                'broad': {},
            },
            'options': {
                'cacheSecretAsPem': true,
                'createMarketBuyOrderRequiresPrice': true,
                'defaultType': 'spot', // 'spot' or 'swap'
                'defaultSettle': 'USDT',
                'accountsByType': {
                    'spot': 'SPOT',
                    'swap': 'FUTURE',
                    'future': 'FUTURE',
                    'contract': 'FUTURE',
                },
                'networks': {
                    'ERC20': 'erc20',
                    'TRC20': 'trc20',
                    'OMNI': 'omni',
                    'ASA': 'asa',
                    'BEP20': 'bep20(bsc)',
                    'HT': 'heco',
                    'BNB': 'bep2',
                    'BTC': 'btc',
                    'DOGE': 'dogecoin',
                    'MATIC': 'matic',
                    'POLYGON': 'matic',
                    'OEC': 'oec',
                    'BTCTRON': 'btctron',
                    'XRP': 'xrp',
                },
                'networksById': {
                    'erc20': 'ERC20',
                    'trc20': 'TRC20',
                    'TRX': 'TRC20',
                    'bep20(bsc)': 'BEP20',
                    'bep20': 'BEP20',
                },
                'defaultNetworks': {
                    'USDT': 'TRC20',
                },
            },
            'features': {
                'default': {
                    'sandbox': false,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': true,
                        'triggerPriceType': {
                            'last': true,
                            'mark': true,
                            'index': false,
                        },
                        'triggerDirection': true,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'IOC': true,
                            'FOK': true,
                            'PO': true,
                            'GTD': false,
                        },
                        'hedged': false,
                        'selfTradePrevention': false,
                        'trailing': false,
                        'leverage': false,
                        'marketBuyByCost': true,
                        'marketBuyRequiresPrice': true,
                        'iceberg': false,
                    },
                    'createOrders': undefined,
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': undefined,
                        'untilDays': 90,
                        'symbolRequired': true,
                    },
                    'fetchOrder': {
                        'marginMode': false,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'trigger': true,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': undefined,
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': undefined,
                        'daysBackCanceled': undefined,
                        'untilDays': 90,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOHLCV': {
                        'limit': 1000,
                    },
                },
                'spot': {
                    'extends': 'default',
                },
                'forDerivatives': {
                    'extends': 'default',
                    'createOrder': {
                        'attachedStopLossTakeProfit': {
                            'triggerPriceType': {
                                'last': true,
                                'mark': true,
                                'index': false,
                            },
                            'price': false,
                        },
                        'hedged': true,
                        'marketBuyByCost': false,
                        'marketBuyRequiresPrice': false,
                    },
                },
                'swap': {
                    'linear': {
                        'extends': 'forDerivatives',
                    },
                    'inverse': undefined,
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
        });
    }

    /**
     * @method
     * @name lbank#fetchTime
     * @description fetches the current integer timestamp in milliseconds from the exchange server
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-server-time
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current integer timestamp in milliseconds from the exchange server
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.v3PublicPostMarketTime (params);
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "serverTime": "1796374176335"
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        return this.safeInteger (data, 'serverTime');
    }

    /**
     * @method
     * @name lbank#fetchCurrencies
     * @description fetches all available currencies on an exchange
     * @param {dict} [params] extra parameters specific to the exchange API endpoint
     * @returns {dict} an associative dictionary of currencies
     */
    override async fetchCurrencies (params: Dict = {}): Promise<Currencies> {
        const response = await this.spotPublicGetWithdrawConfigs (params);
        //
        //    {
        //        "msg": "Success",
        //        "result": "true",
        //        "data": [
        //            {
        //                "amountScale": "4",
        //                "chain": "bep20(bsc)",
        //                "assetCode": "usdt",
        //                "min": "10",
        //                "transferAmtScale": "4",
        //                "canWithDraw": true,
        //                "fee": "0.0000",
        //                "minTransfer": "0.0001",
        //                "type": "1"
        //            },
        //            {
        //                "amountScale": "4",
        //                "chain": "trc20",
        //                "assetCode": "usdt",
        //                "min": "1",
        //                "transferAmtScale": "4",
        //                "canWithDraw": true,
        //                "fee": "1.0000",
        //                "minTransfer": "0.0001",
        //                "type": "1"
        //            },
        //            ...
        //        ],
        //        "error_code": "0",
        //        "ts": "1747973911431"
        //    }
        //
        const currenciesData = this.safeList (response, 'data', []);
        const grouped: Dictionary<Dict[]> = this.groupBy (currenciesData, 'assetCode');
        const keys = Object.keys (grouped);
        const result: Dict = {};
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const chains: Dict[] = grouped[key];
            const id = this.safeString (this.safeDict (chains, 0, {}), 'assetCode'); // first member is guaranteed
            const code = this.safeCurrencyCode (id);
            const networks: Dict = {};
            for (let j = 0; j < chains.length; j++) {
                const networkEntry = this.safeDict (chains, j);
                let networkId = this.safeString (networkEntry, 'chain');
                if (networkId === undefined) {
                    networkId = this.safeString (networkEntry, 'assetCode'); // use type as fallback if networkId is not present
                }
                const networkCode = this.networkIdToCode (networkId, code);
                if (networkCode !== undefined) {
                    networks[networkCode] = {
                        'id': networkId,
                        'network': networkCode,
                        'limits': {
                            'withdraw': {
                                'min': this.safeNumber (networkEntry, 'min'),
                                'max': undefined,
                            },
                            'deposit': {
                                'min': this.safeNumber (networkEntry, 'minTransfer'),
                                'max': undefined,
                            },
                        },
                        'active': undefined,
                        'deposit': undefined,
                        'withdraw': this.safeBool (networkEntry, 'canWithDraw'),
                        'fee': this.safeNumber (networkEntry, 'fee'),
                        'precision': this.parseNumber (this.parsePrecision (this.safeString (networkEntry, 'transferAmtScale'))),
                        'info': networkEntry,
                    };
                }
            }
            if (code !== undefined) {
                result[code] = this.safeCurrencyStructure ({
                    'id': id,
                    'code': code,
                    'precision': undefined,
                    'type': undefined,
                    'name': undefined,
                    'active': undefined,
                    'deposit': undefined,
                    'withdraw': undefined,
                    'fee': undefined,
                    'limits': {
                        'withdraw': {
                            'min': undefined,
                            'max': undefined,
                        },
                        'deposit': {
                            'min': undefined,
                            'max': undefined,
                        },
                    },
                    'networks': networks,
                    'info': chains,
                });
            }
        }
        return result as Currencies;
    }

    /**
     * @ignore
     * @method
     * @name lbank#handleCategoryAndParams
     * @description resolves the v3 product category (spot or linear) from the market or the type param
     * @param {string} methodName the name of the calling method
     * @param {object} [market] ccxt market structure
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Array} the category and the params without the type
     */
    handleCategoryAndParams (methodName: string, market: Market = undefined, params: Dict = {}): [string, Dict] {
        const [ marketType, paramsRest ] = this.handleMarketTypeAndParams (methodName, market, params);
        const category = (marketType === 'spot') ? 'spot' : 'linear';
        return [ category, paramsRest ];
    }

    /**
     * @method
     * @name lbank#fetchMarkets
     * @description retrieves data on all markets for lbank
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-instruments
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const promises = [
            this.v3PublicPostMarketSymbols (this.extend ({ 'category': 'spot' }, params)),
            this.v3PublicPostMarketSymbols (this.extend ({ 'category': 'linear' }, params)),
        ];
        const responses: Dict[] = await Promise.all (promises);
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "list": [
        //                 {
        //                     "symbol": "BTCUSDT",
        //                     "symbolName": "BTC",
        //                     "category": "linear",
        //                     "baseCoin": "BTC",
        //                     "quoteCoin": "USDT",
        //                     "buyLimitPriceRatio": "5",
        //                     "sellLimitPriceRatio": "5",
        //                     "minOrderQty": "0.0001",
        //                     "maxOrderQty": "150",
        //                     "minOrderAmount": "1",
        //                     "pricePrecision": "0.1",
        //                     "quantityPrecision": "0.0001",
        //                     "status": "online",
        //                     "makerFeeRate": "0.0002",
        //                     "takerFeeRate": "0.0006",
        //                     "state": 1,
        //                     "lastDateTime": "-1",
        //                     "maxOrderAmount": "999999999999999999.999999999999999999"
        //                 }
        //             ]
        //         },
        //         "extras": null
        //     }
        //
        let result: Market[] = [];
        for (let i = 0; i < responses.length; i++) {
            const data = this.safeDict (responses[i], 'data', {});
            const list = this.safeList (data, 'list', []);
            result = this.arrayConcat (result, this.parseMarkets (list));
        }
        return result;
    }

    override parseMarket (market: Dict): Market {
        const marketId = this.safeString (market, 'symbol');
        const category = this.safeString (market, 'category');
        const isSwap = (category === 'linear');
        const baseId = this.safeString (market, 'baseCoin');
        const quoteId = this.safeString (market, 'quoteCoin');
        const base = this.safeCurrencyCode (baseId) as string;
        const quote = this.safeCurrencyCode (quoteId) as string;
        let symbol = base + '/' + quote;
        let settle: Str = undefined;
        let settleId: Str = undefined;
        let marketType = 'spot';
        let linear: Bool = undefined;
        let inverse: Bool = undefined;
        let contractSize: Num = undefined;
        if (isSwap) {
            marketType = 'swap';
            linear = true;
            inverse = false;
            contractSize = this.parseNumber ('1');
            settle = quote;
            settleId = quoteId;
            symbol = symbol + ':' + quote;
        }
        const status = this.safeString (market, 'status');
        const state = this.safeString (market, 'state');
        return this.safeMarketStructure ({
            'id': marketId,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': settleId,
            'type': marketType,
            'spot': !isSwap,
            'margin': false,
            'swap': isSwap,
            'future': false,
            'option': false,
            'active': (status === 'online') && (state === '1'),
            'contract': isSwap,
            'linear': linear,
            'inverse': inverse,
            'taker': this.safeNumber (market, 'takerFeeRate'),
            'maker': this.safeNumber (market, 'makerFeeRate'),
            'contractSize': contractSize,
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': this.safeNumber (market, 'quantityPrecision'),
                'price': this.safeNumber (market, 'pricePrecision'),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': this.safeNumber (market, 'minOrderQty'),
                    'max': this.safeNumber (market, 'maxOrderQty'),
                },
                'price': {
                    'min': undefined,
                    'max': undefined,
                },
                'cost': {
                    'min': this.safeNumber (market, 'minOrderAmount'),
                    'max': this.safeNumber (market, 'maxOrderAmount'),
                },
            },
            'created': undefined,
            'info': market,
        });
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        // fetchTicker
        //
        //     {
        //         "symbol": "BTCUSDT",
        //         "indexPrice": "50624.7",
        //         "markPrice": "50600.1",
        //         "fundingRate": "0.00000885",
        //         "lastPrice": "50600.0",
        //         "highestPrice24": "56125.0",
        //         "lowestPrice24": "50080.0",
        //         "volume24": "9065.2754",
        //         "turnover24": "479159336.2299",
        //         "openPrice24": "56073.8",
        //         "openInterest": "2345.6022",
        //         "bid1Price": "50600.0",
        //         "bid1Size": "34.9932",
        //         "ask1Price": "50600.1",
        //         "ask1Size": "15.9622",
        //         "ts": "1796374331883",
        //         "fundingRateInterval": 8,
        //         "nextFundingRateTime": "1796400000000",
        //         "price24hPcnt": "-0.09761778"
        //     }
        //
        // fetchTickers
        //
        //     {
        //         "s": "BTCUSDT",
        //         "t": "1796374338932",
        //         "c": "50575.2",
        //         "o": "56073.8",
        //         "h": "56125.0",
        //         "l": "50080.0",
        //         "v": "9065.7963",
        //         "u": "479185692.0501",
        //         "p": "-0.09806006",
        //         "b": "50580.4",
        //         "bs": "7.9333",
        //         "a": "50580.5",
        //         "as": "11.4238",
        //         "i": "50605.1",
        //         "m": "50585.5",
        //         "f": "0.00000885",
        //         "fi": 8,
        //         "n": "1796400000000",
        //         "oi": "2346.5558"
        //     }
        //
        const marketId = this.safeString2 (ticker, 'symbol', 's');
        const marketOrUndefined = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger2 (ticker, 'ts', 't');
        const last = this.safeString2 (ticker, 'lastPrice', 'c');
        const percentage = this.safeString2 (ticker, 'price24hPcnt', 'p');
        return this.safeTicker ({
            'symbol': marketOrUndefined['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': this.safeString2 (ticker, 'highestPrice24', 'h'),
            'low': this.safeString2 (ticker, 'lowestPrice24', 'l'),
            'bid': this.safeString2 (ticker, 'bid1Price', 'b'),
            'bidVolume': this.safeString2 (ticker, 'bid1Size', 'bs'),
            'ask': this.safeString2 (ticker, 'ask1Price', 'a'),
            'askVolume': this.safeString2 (ticker, 'ask1Size', 'as'),
            'vwap': undefined,
            'open': this.safeString2 (ticker, 'openPrice24', 'o'),
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': Precise.stringMul (percentage, '100'),
            'average': undefined,
            'baseVolume': this.safeString2 (ticker, 'volume24', 'v'),
            'quoteVolume': this.safeString2 (ticker, 'turnover24', 'u'),
            'markPrice': this.safeString2 (ticker, 'markPrice', 'm'),
            'indexPrice': this.safeString2 (ticker, 'indexPrice', 'i'),
            'info': ticker,
        }, marketOrUndefined);
    }

    /**
     * @method
     * @name lbank#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-tickers
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbols': [ market['id'] ],
        };
        const response = await this.v3PublicPostMarketTickers (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        const first = this.safeDict (list, 0, {});
        return this.parseTicker (first, market);
    }

    /**
     * @method
     * @name lbank#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-all-tickers
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', default is 'spot'
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsUnified = this.marketSymbols (symbols, undefined, true, true);
        const market = this.getMarketFromSymbols (symbolsUnified);
        const [ category, paramsRest ] = this.handleCategoryAndParams ('fetchTickers', market, params);
        const request: Dict = {
            'category': category,
        };
        const response = await this.v3PublicPostMarketTickersFull (this.extend (request, paramsRest));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        return this.parseTickers (list, symbolsUnified);
    }

    /**
     * @method
     * @name lbank#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-order-book
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return, default is 5, maximum is 200
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure} indexed by market symbols
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
        };
        if (limit !== undefined) {
            request['depth'] = limit;
        }
        const response = await this.v3PublicPostMarketDepth (this.extend (request, params));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "symbol": "BTCUSDT",
        //             "snapshotTime": "1796374177776",
        //             "bids": [ { "price": "50594", "quantity": "11.7192" } ],
        //             "asks": [ { "price": "50594.1", "quantity": "7.1269" } ],
        //             "lastPrice": "50594"
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const timestamp = this.safeInteger (data, 'snapshotTime');
        return this.parseOrderBook (data, market['symbol'], timestamp, 'bids', 'asks', 'price', 'quantity');
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // fetchTrades
        //
        //     {
        //         "execId": "f05fb46b-91e6-4331-8cca-7bdf8bbd5cbb.0",
        //         "price": "50575.3",
        //         "size": "0.0002",
        //         "side": "BUY",
        //         "ts": "1796374336892",
        //         "isBuyerMaker": false
        //     }
        //
        // fetchMyTrades
        //
        //     {
        //         "symbol": "BTCUSDT",
        //         "symbolId": 10013,
        //         "orderId": "86f30462-0a11-490e-8b9a-5386daf9fc41",
        //         "side": "BUY",
        //         "execPrice": "1.3",
        //         "execQty": "25.13",
        //         "execFee": "0.0003",
        //         "execValue": "32.669",
        //         "execTime": "1793241426035",
        //         "execId": "bc068b15-d04e-4bcc-9dde-f47a2f64b57d",
        //         "settleCoin": "USDT",
        //         "liquidityRole": "Taker",
        //         "orderType": "LIMIT"
        //     }
        //
        const marketId = this.safeString (trade, 'symbol');
        const marketOrUndefined = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger2 (trade, 'ts', 'execTime');
        let fee: NullableDict = undefined;
        const feeCost = this.safeString (trade, 'execFee');
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
                'currency': this.safeCurrencyCode (this.safeString (trade, 'settleCoin')),
            };
        }
        return this.safeTrade ({
            'id': this.safeString (trade, 'execId'),
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketOrUndefined['symbol'],
            'order': this.safeString (trade, 'orderId'),
            'type': this.parseOrderType (this.safeString (trade, 'orderType')),
            'side': this.safeStringLower (trade, 'side'),
            'takerOrMaker': this.safeStringLower (trade, 'liquidityRole'),
            'price': this.safeString2 (trade, 'price', 'execPrice'),
            'amount': this.safeString2 (trade, 'size', 'execQty'),
            'cost': this.safeString (trade, 'execValue'),
            'fee': fee,
        }, marketOrUndefined);
    }

    /**
     * @method
     * @name lbank#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-recent-trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] not used by lbank.fetchTrades
     * @param {int} [limit] the maximum amount of trades to fetch, default is 100, maximum is 100
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
        };
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 100);
        }
        const response = await this.v3PublicPostMarketTrades (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        return this.parseTrades (list, market, since, limit);
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //     {
        //         "timestamp": "1796367600000",
        //         "open": "51448.2",
        //         "high": "51592.8",
        //         "low": "50145.1",
        //         "close": "50593.8",
        //         "qty": "386.7404",
        //         "amount": "19663380.65564"
        //     }
        //
        return [
            this.safeInteger (ohlcv, 'timestamp'),
            this.safeNumber (ohlcv, 'open'),
            this.safeNumber (ohlcv, 'high'),
            this.safeNumber (ohlcv, 'low'),
            this.safeNumber (ohlcv, 'close'),
            this.safeNumber (ohlcv, 'qty'),
        ];
    }

    /**
     * @method
     * @name lbank#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-klines
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch, maximum is 1000
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @param {string} [params.price] *swap only* 'mark' or 'index' for mark price and index price candles
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
            'interval': this.safeString (this.timeframes, timeframe, timeframe),
        };
        const until = this.safeInteger (params, 'until');
        const price = this.safeString (params, 'price');
        const paramsRest = this.omit (params, [ 'until', 'price' ]);
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000);
        }
        if (market['contract']) {
            // observed live on linear markets: the startTime is the upper bound, candles are returned backward from it,
            // and an endTime older than the latest 1000 candles returns nothing, so only the startTime is sent
            if (since !== undefined) {
                const duration = this.parseTimeframe (timeframe) * 1000;
                const count = (limit !== undefined) ? Math.min (limit, 1000) : 1000;
                let upperBound = this.sum (since, duration * (count - 1));
                if (until !== undefined) {
                    upperBound = Math.min (upperBound, until);
                }
                request['startTime'] = upperBound;
                request['limit'] = count;
            } else if (until !== undefined) {
                request['startTime'] = until;
            }
        } else {
            if (since !== undefined) {
                request['startTime'] = since;
            }
            if (until !== undefined) {
                request['endTime'] = until;
            }
        }
        if (price !== undefined) {
            request['type'] = price;
        }
        const response = await this.v3PublicPostMarketKline (this.extend (request, paramsRest));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        const candles = this.parseOHLCVs (list, market, timeframe, since, limit);
        if (until !== undefined) {
            // parseOHLCVs sorts candles by opening time.
            for (let i = 0; i < candles.length; i++) {
                const candleTimestamp = this.safeInteger (candles[i], 0, 0);
                if (candleTimestamp > until) {
                    return candles.slice (0, i);
                }
            }
        }
        return candles;
    }

    override parseFundingRate (ticker: NullableDict, market: Market = undefined): FundingRate {
        const marketId = this.safeString2 (ticker, 'symbol', 's');
        const marketOrUndefined = this.safeMarket (marketId, market, undefined, 'swap');
        const timestamp = this.safeInteger2 (ticker, 'ts', 't');
        const fundingTimestamp = this.safeInteger2 (ticker, 'nextFundingRateTime', 'n');
        const intervalHours = this.safeString2 (ticker, 'fundingRateInterval', 'fi');
        let interval: Str = undefined;
        if (intervalHours !== undefined) {
            interval = intervalHours + 'h';
        }
        return {
            'info': ticker,
            'symbol': marketOrUndefined['symbol'],
            'markPrice': this.safeNumber2 (ticker, 'markPrice', 'm'),
            'indexPrice': this.safeNumber2 (ticker, 'indexPrice', 'i'),
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'fundingRate': this.safeNumber2 (ticker, 'fundingRate', 'f'),
            'fundingTimestamp': fundingTimestamp,
            'fundingDatetime': this.iso8601 (fundingTimestamp),
            'nextFundingRate': undefined,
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
     * @name lbank#fetchFundingRate
     * @description fetch the current funding rate
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-tickers
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new BadSymbol (this.id + ' fetchFundingRate() supports swap markets only');
        }
        const request: Dict = {
            'category': 'linear',
            'symbols': [ market['id'] ],
        };
        const response = await this.v3PublicPostMarketTickers (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        const first = this.safeDict (list, 0, {});
        return this.parseFundingRate (first, market);
    }

    /**
     * @method
     * @name lbank#fetchFundingRates
     * @description fetch the funding rate for multiple markets
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-all-tickers
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rates-structure}, indexed by market symbols
     */
    override async fetchFundingRates (symbols: Strings = undefined, params: Dict = {}): Promise<FundingRates> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsUnified = this.marketSymbols (symbols);
        const request: Dict = {
            'category': 'linear',
        };
        const response = await this.v3PublicPostMarketTickersFull (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        return this.parseFundingRates (list, symbolsUnified);
    }

    /**
     * @method
     * @name lbank#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-funding-rate-history
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of funding rate structures to fetch, default is 20, maximum is 100
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest funding rate to fetch
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    override async fetchFundingRateHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingRateHistory[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const until = this.safeInteger (params, 'until');
        const paramsRest = this.omit (params, 'until');
        if (since !== undefined) {
            request['startTimeMs'] = since;
        }
        if (until !== undefined) {
            request['endTimeMs'] = until;
        }
        if (limit !== undefined) {
            request['size'] = Math.min (limit, 100);
        }
        const response = await this.v3PublicPostMarketFundingHistory (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "symbol": "BTCUSDT",
        //             "startTimeMs": "1788598334610",
        //             "endTimeMs": "1796374334610",
        //             "pageIndex": 1,
        //             "size": 2,
        //             "total": 106,
        //             "list": [
        //                 { "id": "332249", "symbol": "BTCUSDT", "capitalRate": "0.0000117200", "fdRtTime": "1796371200000" }
        //             ]
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        const rates = [];
        for (let i = 0; i < list.length; i++) {
            const entry = list[i];
            const timestamp = this.safeInteger (entry, 'fdRtTime');
            rates.push ({
                'info': entry,
                'symbol': market['symbol'],
                'fundingRate': this.safeNumber (entry, 'capitalRate'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
            });
        }
        const sorted = this.sortBy (rates, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, market['symbol'], since, limit) as FundingRateHistory[];
    }

    /**
     * @method
     * @name lbank#fetchMarketLeverageTiers
     * @description retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes for a single market
     * @see https://www.lbank.com/apidocs/api-reference/market-data/get-risk-limits
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [leverage tiers structure]{@link https://docs.ccxt.com/?id=leverage-tiers-structure}
     */
    override async fetchMarketLeverageTiers (symbol: string, params: Dict = {}): Promise<LeverageTier[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new BadSymbol (this.id + ' fetchMarketLeverageTiers() supports swap markets only');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.v3PublicPostMarketRiskLimit (this.extend (request, params));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "list": [
        //                 {
        //                     "id": "1",
        //                     "symbol": "BTCUSDT",
        //                     "riskLimitValue": "1079859000000000",
        //                     "maintenanceMargin": "0.0025",
        //                     "initialMargin": "0.005",
        //                     "maxLeverage": "200",
        //                     "mmDeduction": "0"
        //                 }
        //             ]
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        return this.parseMarketLeverageTiers (list, market);
    }

    override parseMarketLeverageTiers (info: Dict[], market: Market = undefined): LeverageTier[] {
        const tiers: LeverageTier[] = [];
        let minNotional: Num = this.parseNumber ('0');
        for (let i = 0; i < info.length; i++) {
            const tier = info[i];
            const marketId = this.safeString (tier, 'symbol');
            const maxNotional = this.safeNumber (tier, 'riskLimitValue');
            const settle = (market !== undefined) ? market['settle'] : undefined;
            tiers.push ({
                'tier': this.sum (i, 1),
                'symbol': this.safeSymbol (marketId, market, undefined, 'swap'),
                'currency': settle,
                'minNotional': minNotional,
                'maxNotional': maxNotional,
                'maintenanceMarginRate': this.safeNumber (tier, 'maintenanceMargin'),
                'maxLeverage': this.safeNumber (tier, 'maxLeverage'),
                'info': tier,
            });
            minNotional = maxNotional;
        }
        return tiers;
    }

    override parseBalance (response: Dict): Balances {
        //
        //     {
        //         "isMarginMode": true,
        //         "accountId": 123456,
        //         "currencyWalletList": [
        //             {
        //                 "currency": "USDT",
        //                 "equity": "1000",
        //                 "walletBalance": "1000",
        //                 "marginBalance": "1000",
        //                 "availableBalance": "900",
        //                 "assetFrozenAmount": "0"
        //             }
        //         ],
        //         "accountMode": "CROSS"
        //     }
        //
        const result: Dict = {
            'info': response,
            'timestamp': undefined,
            'datetime': undefined,
        };
        const data = this.safeDict (response, 'data', {});
        const wallets = this.safeList (data, 'currencyWalletList', []);
        for (let i = 0; i < wallets.length; i++) {
            const wallet = wallets[i];
            const code = this.safeCurrencyCode (this.safeString (wallet, 'currency')) as string;
            const account: BalanceAccount = this.account ();
            account['free'] = this.safeString (wallet, 'availableBalance');
            account['used'] = this.safeString (wallet, 'assetFrozenAmount');
            result[code] = account;
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name lbank#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://www.lbank.com/apidocs/api-reference/accounts/get-wallet-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', default is 'spot'
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ category, paramsRest ] = this.handleCategoryAndParams ('fetchBalance', undefined, params);
        const request: Dict = {
            'category': category,
        };
        const response = await this.v3PrivateGetAccountWalletBalance (this.extend (request, paramsRest));
        return this.parseBalance (response);
    }

    parseTradingFee (fee: Dict, market: Market = undefined): TradingFeeInterface {
        //
        //     {
        //         "category": "linear",
        //         "symbol": "BTCUSDT",
        //         "makerFeeRate": "0.0002",
        //         "takerFeeRate": "0.00055",
        //         "forceCloseRate": "0.0006"
        //     }
        //
        const marketId = this.safeString (fee, 'symbol');
        return {
            'info': fee,
            'symbol': this.safeSymbol (marketId, market),
            'maker': this.safeNumber (fee, 'makerFeeRate'),
            'taker': this.safeNumber (fee, 'takerFeeRate'),
            'percentage': true,
            'tierBased': undefined,
        };
    }

    /**
     * @method
     * @name lbank#fetchTradingFee
     * @description fetch the trading fees for a market
     * @see https://www.lbank.com/apidocs/api-reference/accounts/get-fee-rate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [fee structure]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchTradingFee (symbol: string, params: Dict = {}): Promise<TradingFeeInterface> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
        };
        const response = await this.v3PrivateGetAccountFeeRate (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        const first = this.safeDict (list, 0, {});
        return this.parseTradingFee (first, market);
    }

    /**
     * @method
     * @name lbank#createMarketBuyOrderWithCost
     * @description create a market buy order by providing the symbol and cost
     * @see https://www.lbank.com/apidocs/api-reference/trading/create-order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {float} cost how much you want to trade in units of the quote currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createMarketBuyOrderWithCost (symbol: string, cost: number, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['spot']) {
            throw new NotSupported (this.id + ' createMarketBuyOrderWithCost() supports spot orders only');
        }
        const request: Dict = {
            'createMarketBuyOrderRequiresPrice': false,
        };
        return await this.createOrder (symbol, 'market', 'buy', cost, undefined, this.extend (request, params));
    }

    /**
     * @ignore
     * @method
     * @name lbank#createOrderRequest
     * @description builds the request for creating an order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the request to be sent to the exchange
     */
    createOrderRequest (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Dict {
        const market = this.market (symbol);
        const isMarket = (type === 'market');
        const isBuy = (side === 'buy');
        const category = market['contract'] ? 'linear' : 'spot';
        const orderSide = isBuy ? 'BUY' : 'SELL';
        const orderType = isMarket ? 'Market' : 'Limit';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
            'side': orderSide,
            'orderType': orderType,
        };
        const [ requiresPrice, paramsPrice ] = this.handleOptionAndParams (params, 'createOrder', 'createMarketBuyOrderRequiresPrice', true);
        const cost = this.safeString (paramsPrice, 'cost');
        if (market['spot'] && isMarket && isBuy) {
            // spot market buy orders are sized in the quote currency
            if (cost !== undefined) {
                request['qty'] = this.costToPrecision (symbol, cost);
            } else if (requiresPrice) {
                if (price === undefined) {
                    throw new InvalidOrder (this.id + ' createOrder() requires the price argument for market buy orders to calculate the total cost to spend (amount * price), alternatively set the createMarketBuyOrderRequiresPrice option or param to false and pass the cost to spend in the amount argument');
                }
                const amountString = this.numberToString (amount);
                const priceString = this.numberToString (price);
                request['qty'] = this.costToPrecision (symbol, Precise.stringMul (amountString, priceString));
            } else {
                request['qty'] = this.costToPrecision (symbol, amount);
            }
        } else {
            request['qty'] = this.amountToPrecision (symbol, amount);
        }
        if (!isMarket) {
            request['price'] = this.priceToPrecision (symbol, price);
        }
        const timeInForce = this.safeStringUpper (paramsPrice, 'timeInForce');
        const [ postOnly, paramsPostOnly ] = this.handlePostOnly (isMarket, timeInForce === 'POSTONLY', paramsPrice);
        if (postOnly) {
            request['timeInForce'] = 'PostOnly';
        } else if ((timeInForce !== undefined) && (timeInForce !== 'PO')) {
            request['timeInForce'] = timeInForce;
        }
        const clientOrderId = this.safeString (paramsPostOnly, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['orderLinkId'] = clientOrderId;
        }
        const triggerPrice = this.safeString2 (paramsPostOnly, 'triggerPrice', 'stopPrice');
        let paramsTrigger = paramsPostOnly;
        if (triggerPrice !== undefined) {
            const [ triggerDirection, paramsDirection ] = this.handleTriggerDirectionAndParams (paramsPostOnly);
            paramsTrigger = paramsDirection;
            request['triggerPrice'] = this.priceToPrecision (symbol, triggerPrice);
            request['triggerDirection'] = (triggerDirection === 'ascending') ? 1 : 2;
        }
        const stopLoss = this.safeDict (paramsTrigger, 'stopLoss');
        if (stopLoss !== undefined) {
            request['stopLoss'] = this.priceToPrecision (symbol, this.safeString (stopLoss, 'triggerPrice'));
        }
        const takeProfit = this.safeDict (paramsTrigger, 'takeProfit');
        if (takeProfit !== undefined) {
            request['takeProfit'] = this.priceToPrecision (symbol, this.safeString (takeProfit, 'triggerPrice'));
        }
        if (market['contract']) {
            const reduceOnly = this.safeBool (paramsTrigger, 'reduceOnly', false);
            if (reduceOnly) {
                request['reduceOnly'] = true;
            }
            const hedged = this.safeBool (paramsTrigger, 'hedged', false);
            if (hedged) {
                // 1 is the long side and 2 is the short side of a two-way position
                const isLong = (isBuy && !reduceOnly) || (!isBuy && reduceOnly);
                request['positionIdx'] = isLong ? 1 : 2;
            }
        }
        const paramsRest = this.omit (paramsTrigger, [ 'cost', 'timeInForce', 'postOnly', 'clientOrderId', 'triggerPrice', 'stopPrice', 'stopLoss', 'takeProfit', 'reduceOnly', 'hedged' ]);
        return this.extend (request, paramsRest);
    }

    /**
     * @method
     * @name lbank#createOrder
     * @description create a trade order
     * @see https://www.lbank.com/apidocs/api-reference/trading/create-order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'GTC', 'IOC', 'FOK' or 'PO'
     * @param {bool} [params.postOnly] true to place a post-only order
     * @param {string} [params.clientOrderId] a custom order id, up to 36 characters
     * @param {float} [params.cost] *spot market buy only* the quote quantity to spend
     * @param {bool} [params.reduceOnly] *swap only* true if the order may only reduce a position
     * @param {bool} [params.hedged] *swap only* true when the account is in two-way position mode
     * @param {float} [params.triggerPrice] the price at which a conditional order is triggered
     * @param {string} [params.triggerDirection] 'ascending' or 'descending', required with triggerPrice
     * @param {string} [params.triggerBy] 'LastPrice' or 'MarkPrice', the price type the trigger is compared with
     * @param {object} [params.takeProfit] *swap only* takeProfit object attached to the order
     * @param {float} [params.takeProfit.triggerPrice] take profit trigger price
     * @param {object} [params.stopLoss] *swap only* stopLoss object attached to the order
     * @param {float} [params.stopLoss.triggerPrice] stop loss trigger price
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request = this.createOrderRequest (symbol, type, side, amount, price, params);
        const response = await this.v3PrivatePostOrderCreate (request);
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "orderId": "example_order_id",
        //             "orderLinkId": "b320fe1a-478c-4d2e-a219-000000000002"
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        return this.parseOrder (data, market);
    }

    /**
     * @method
     * @name lbank#editOrder
     * @description edit a trade order
     * @see https://www.lbank.com/apidocs/api-reference/trading/amend-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market to edit an order in
     * @param {string} type not used by lbank.editOrder
     * @param {string} side not used by lbank.editOrder
     * @param {float} [amount] the new total amount of the order, in units of base currency
     * @param {float} [price] the new price of the order
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] the custom order id, used instead of id
     * @param {float} [params.triggerPrice] the new trigger price of a conditional order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
        };
        const clientOrderId = this.safeString (params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['orderLinkId'] = clientOrderId;
        } else {
            request['orderId'] = id;
        }
        if (amount !== undefined) {
            request['qty'] = this.amountToPrecision (symbol, amount);
        }
        if (price !== undefined) {
            request['price'] = this.priceToPrecision (symbol, price);
        }
        const triggerPrice = this.safeString2 (params, 'triggerPrice', 'stopPrice');
        if (triggerPrice !== undefined) {
            request['triggerPrice'] = this.priceToPrecision (symbol, triggerPrice);
        }
        const paramsRest = this.omit (params, [ 'clientOrderId', 'triggerPrice', 'stopPrice' ]);
        const response = await this.v3PrivatePostOrderAmend (this.extend (request, paramsRest));
        const data = this.safeDict (response, 'data', {});
        return this.parseOrder (data, market);
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'NEW': 'open',
            'PARTIALLY_FILLED': 'open',
            'PARTIALLYFILLED': 'open',
            'UNTRIGGERED': 'open',
            'TRIGGERED': 'open',
            'FILLED': 'closed',
            'CANCELED': 'canceled',
            'CANCELLED': 'canceled',
            'PARTIALLYFILLEDCANCELED': 'canceled',
            'REJECTED': 'rejected',
            'DEACTIVATED': 'expired',
            '5': 'rejected',
            '7': 'canceled',
            '9': 'closed',
            '10': 'expired',
            '11': 'canceled',
        };
        return this.safeString (statuses, status, status);
    }

    parseOrderType (type: Str): Str {
        const types: Dict = {
            'LIMIT': 'limit',
            'MARKET': 'market',
            'PLAN_LIMIT': 'limit',
            'PLAN_MARKET': 'market',
            'STOP_LIMIT': 'limit',
            'TAKE_PROFIT_LIMIT': 'limit',
            'PROFITLOSS_LIMIT': 'limit',
            'PROFITLOSS_MARKET': 'market',
        };
        return this.safeString (types, type, type);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // createOrder, editOrder, cancelOrder
        //
        //     {
        //         "orderId": "example_order_id",
        //         "orderLinkId": "b320fe1a-478c-4d2e-a219-000000000002"
        //     }
        //
        // fetchOpenOrders
        //
        //     {
        //         "category": "linear",
        //         "orderId": "11111111-2222-4333-8444-555555555555",
        //         "orderStatus": "NEW",
        //         "side": "BUY",
        //         "symbol": "BTCUSDT",
        //         "orderType": "LIMIT",
        //         "stopOrderType": "",
        //         "price": "65000",
        //         "orderQty": "0.1",
        //         "timeInForce": "GTC",
        //         "orderLinkId": "example-limit-order-001",
        //         "leavesQty": "0.1",
        //         "averagePrice": "0",
        //         "orderPnl": "0",
        //         "createdTime": 1793160000000,
        //         "updatedTime": 1793160000000,
        //         "reduceOnly": false,
        //         "takeProfit": "0",
        //         "stopLoss": "0",
        //         "triggerPrice": "0",
        //         "executedAmount": "0",
        //         "leavesAmount": "6500",
        //         "quoteTokenName": "USDT",
        //         "positionIdx": 1,
        //         "businessOrderType": "LIMIT",
        //         "tpTriggerPrice": "",
        //         "slTriggerPrice": "",
        //         "orderAvgPrice": "0",
        //         "cumExecQty": "0"
        //     }
        //
        // fetchOrder, fetchCanceledAndClosedOrders
        //
        //     {
        //         "symbol": "BTCUSDT",
        //         "symbolId": 10013,
        //         "orderId": "86f30462-0a11-490e-8b9a-5386daf9fc41",
        //         "orderType": "LIMIT",
        //         "side": "SELL",
        //         "orderPrice": "25.13",
        //         "orderQty": "1.3",
        //         "orderStatus": "9",
        //         "createdTime": 1793160000000,
        //         "updatedTime": 1793160000000,
        //         "cumExecQty": "1.3",
        //         "cumExecFee": "0.01",
        //         "executedAmount": "32.669",
        //         "avgPrice": "25.13",
        //         "reduceOnly": 0,
        //         "triggerPrice": "",
        //         "settleCoin": "USDT",
        //         "businessOrderType": "LIMIT"
        //     }
        //
        const marketId = this.safeString (order, 'symbol');
        const marketOrUndefined = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (order, 'createdTime');
        const rawType = this.safeString2 (order, 'orderType', 'businessOrderType');
        // Order detail and history use numeric codes, while open orders use names.
        const timeInForces = {
            '1': 'GTC',
            '2': 'PO',
            '3': 'IOC',
            '4': 'FOK',
            'GOODTILLCANCEL': 'GTC',
            'POSTONLY': 'PO',
            'GTX': 'PO',
            'IMMEDIATEORCANCEL': 'IOC',
            'FILLORKILL': 'FOK',
        };
        const rawTimeInForce = this.safeStringUpper (order, 'timeInForce');
        const timeInForce = this.safeString (timeInForces, rawTimeInForce, rawTimeInForce);
        let fee: NullableDict = undefined;
        const feeCost = this.safeNumber (order, 'cumExecFee');
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
                'currency': this.safeCurrencyCode (this.safeString (order, 'settleCoin')),
            };
        }
        const reduceOnlyRaw = this.safeString (order, 'reduceOnly');
        let reduceOnly: Bool = undefined;
        if (reduceOnlyRaw !== undefined) {
            reduceOnly = (reduceOnlyRaw === 'true') || (reduceOnlyRaw === '1');
        }
        const postOnly = (timeInForce === undefined) ? undefined : (timeInForce === 'PO');
        return this.safeOrder ({
            'info': order,
            'id': this.safeString (order, 'orderId'),
            'clientOrderId': this.safeString (order, 'orderLinkId'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.safeInteger (order, 'updatedTime'),
            'symbol': marketOrUndefined['symbol'],
            'type': this.parseOrderType (rawType),
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'reduceOnly': reduceOnly,
            'side': this.safeStringLower (order, 'side'),
            'price': this.omitZero (this.safeString2 (order, 'price', 'orderPrice')),
            'triggerPrice': this.omitZero (this.safeString (order, 'triggerPrice')),
            'takeProfitPrice': this.omitZero (this.safeString2 (order, 'takeProfit', 'tpTriggerPrice')),
            'stopLossPrice': this.omitZero (this.safeString2 (order, 'stopLoss', 'slTriggerPrice')),
            'amount': this.safeString (order, 'orderQty'),
            'cost': this.safeString (order, 'executedAmount'),
            'average': this.omitZero (this.safeStringN (order, [ 'avgPrice', 'orderAvgPrice', 'averagePrice' ])),
            'filled': this.safeString (order, 'cumExecQty'),
            'remaining': this.safeString (order, 'leavesQty'),
            'status': this.parseOrderStatus (this.safeString (order, 'orderStatus')),
            'fee': fee,
            'trades': undefined,
        }, marketOrUndefined);
    }

    /**
     * @method
     * @name lbank#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://www.lbank.com/apidocs/api-reference/orders/get-user-order-detail
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] the custom order id, used instead of id
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOrder() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
        };
        const clientOrderId = this.safeString (params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['orderLinkId'] = clientOrderId;
        } else {
            request['orderId'] = id;
        }
        const paramsRest = this.omit (params, 'clientOrderId');
        const response = await this.v3PrivatePostOrderUserHisDetail (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "success",
        //         "data": {
        //             "item": { ... },
        //             "cursor": "",
        //             "sumCount": 0,
        //             "resultCode": 0,
        //             "resultMessage": ""
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const item = this.safeDict (data, 'item');
        if (item === undefined) {
            throw new OrderNotFound (this.id + ' fetchOrder() could not find order ' + id);
        }
        return this.parseOrder (item, market);
    }

    /**
     * @method
     * @name lbank#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://www.lbank.com/apidocs/api-reference/orders/get-current-orders
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open order structures to retrieve, default is 20, maximum is 100
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', used when no symbol is given, default is 'spot'
     * @param {bool} [params.trigger] true to fetch conditional orders only
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ category, paramsCategory ] = this.handleCategoryAndParams ('fetchOpenOrders', market, params);
        const request: Dict = {
            'category': category,
        };
        if (market !== undefined) {
            request['symbol'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 100);
        }
        const trigger = this.safeBool2 (paramsCategory, 'trigger', 'stop', false);
        const paramsRest = this.omit (paramsCategory, [ 'trigger', 'stop' ]);
        if (trigger) {
            request['orderFilter'] = 'PLAN_LIMIT,PLAN_MARKET';
        }
        const response = await this.v3PrivateGetOrderRealtime (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "orders": [ ... ],
        //             "sumCount": 1,
        //             "cursor": ""
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const orders = this.safeList (data, 'orders', []);
        return this.parseOrders (orders, market, since, limit);
    }

    /**
     * @ignore
     * @method
     * @name lbank#historyTimeRange
     * @description builds the mandatory time range of the history endpoints, which may span up to 90 days
     * @param {int} [since] timestamp in ms of the start of the range
     * @param {int} [until] timestamp in ms of the end of the range
     * @returns {object} a dictionary with startTime and endTime
     */
    historyTimeRange (since: Int = undefined, until: Int = undefined): Dict {
        const ninetyDays = 7776000000;
        const now = this.milliseconds ();
        let startTime = since;
        let endTime = until;
        if (startTime === undefined) {
            if (endTime === undefined) {
                endTime = now;
            }
            startTime = endTime - ninetyDays;
        } else if (endTime === undefined) {
            endTime = Math.min (now, this.sum (startTime, ninetyDays));
        }
        return {
            'startTime': startTime,
            'endTime': endTime,
        };
    }

    /**
     * @method
     * @name lbank#fetchCanceledAndClosedOrders
     * @description fetches information on multiple canceled and closed orders made by the user
     * @see https://www.lbank.com/apidocs/api-reference/orders/get-user-order-history
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for, the range may span up to 90 days
     * @param {int} [limit] the maximum number of order structures to retrieve, default is 20, maximum is 100
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', used when no symbol is given, default is 'spot'
     * @param {int} [params.until] the latest time in ms to fetch orders for
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchCanceledAndClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ category, paramsCategory ] = this.handleCategoryAndParams ('fetchCanceledAndClosedOrders', market, params);
        const until = this.safeInteger (paramsCategory, 'until');
        const paramsRest = this.omit (paramsCategory, 'until');
        const pageSize = (limit !== undefined) ? Math.min (limit, 100) : 100;
        const request: Dict = this.extend ({
            'category': category,
            'pageIndex': 1,
            'pageSize': pageSize,
        }, this.historyTimeRange (since, until));
        if (market !== undefined) {
            request['symbol'] = market['id'];
        }
        const response = await this.v3PrivatePostOrderUserHistory (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "success",
        //         "data": {
        //             "itemList": [ ... ],
        //             "cursor": "",
        //             "sumCount": 0,
        //             "resultCode": 0,
        //             "resultMessage": ""
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const orders = this.safeList (data, 'itemList', []);
        return this.parseOrders (orders, market, since, limit);
    }

    /**
     * @method
     * @name lbank#fetchClosedOrders
     * @description fetches information on multiple closed orders made by the user
     * @see https://www.lbank.com/apidocs/api-reference/orders/get-user-order-history
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for, the range may span up to 90 days
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch orders for
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        const orders = await this.fetchCanceledAndClosedOrders (symbol, since, limit, params);
        return this.filterBy (orders, 'status', 'closed') as Order[];
    }

    /**
     * @method
     * @name lbank#fetchCanceledOrders
     * @description fetches information on multiple canceled orders made by the user
     * @see https://www.lbank.com/apidocs/api-reference/orders/get-user-order-history
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for, the range may span up to 90 days
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch orders for
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchCanceledOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        const orders = await this.fetchCanceledAndClosedOrders (symbol, since, limit, params);
        return this.filterBy (orders, 'status', 'canceled') as Order[];
    }

    /**
     * @method
     * @name lbank#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://www.lbank.com/apidocs/api-reference/orders/get-user-trade-history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for, the range may span up to 90 days
     * @param {int} [limit] the maximum number of trade structures to retrieve, default is 20, maximum is 100
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch trades for
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const until = this.safeInteger (params, 'until');
        const paramsRest = this.omit (params, 'until');
        const category = market['contract'] ? 'linear' : 'spot';
        const pageSize = (limit !== undefined) ? Math.min (limit, 100) : 100;
        const request: Dict = this.extend ({
            'category': category,
            'symbol': market['id'],
            'pageIndex': 1,
            'pageSize': pageSize,
        }, this.historyTimeRange (since, until));
        const response = await this.v3PrivatePostOrderUserTradeHistory (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "success",
        //         "data": {
        //             "list": [ ... ],
        //             "cursor": "",
        //             "sumCount": 0,
        //             "resultCode": 0,
        //             "resultMessage": ""
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const trades = this.safeList (data, 'list', []);
        return this.parseTrades (trades, market, since, limit);
    }

    /**
     * @method
     * @name lbank#cancelOrder
     * @description cancels an open order
     * @see https://www.lbank.com/apidocs/api-reference/trading/cancel-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] the custom order id, used instead of id
     * @param {bool} [params.trigger] true to cancel a conditional order
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelOrder() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'symbol': market['id'],
        };
        const clientOrderId = this.safeString (params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['orderLinkId'] = clientOrderId;
        } else {
            request['orderId'] = id;
        }
        const trigger = this.safeBool2 (params, 'trigger', 'stop', false);
        if (trigger) {
            request['orderFilter'] = market['contract'] ? 'StopOrder' : 'tpslOrder';
        }
        const paramsRest = this.omit (params, [ 'clientOrderId', 'trigger', 'stop' ]);
        const response = await this.v3PrivatePostOrderCancel (this.extend (request, paramsRest));
        const data = this.safeDict (response, 'data', {});
        return this.parseOrder (data, market);
    }

    /**
     * @method
     * @name lbank#cancelOrders
     * @description cancel multiple orders
     * @see https://www.lbank.com/apidocs/api-reference/trading/cancel-batch-orders
     * @param {string[]} ids order ids
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrders (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelOrders() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const orders = [];
        for (let i = 0; i < ids.length; i++) {
            orders.push ({
                'symbol': market['id'],
                'orderId': ids[i],
            });
        }
        const category = market['contract'] ? 'linear' : 'spot';
        const request: Dict = {
            'category': category,
            'request': orders,
        };
        const response = await this.v3PrivatePostOrderCancelBatch (this.extend (request, params));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "list": [
        //                 {
        //                     "category": "linear",
        //                     "symbol": "BTCUSDT",
        //                     "orderId": "<existing_order_id_1>",
        //                     "orderLinkId": "b320fe1a-478c-4d2e-a219-000000000003",
        //                     "code": 200,
        //                     "message": "Success"
        //                 }
        //             ]
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        return this.parseOrders (list, market);
    }

    /**
     * @method
     * @name lbank#cancelAllOrders
     * @description cancel all open orders
     * @see https://www.lbank.com/apidocs/api-reference/trading/cancel-all-orders
     * @param {string} [symbol] unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', used when no symbol is given, default is 'spot'
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ category, paramsRest ] = this.handleCategoryAndParams ('cancelAllOrders', market, params);
        const request: Dict = {
            'category': category,
        };
        if (market !== undefined) {
            request['symbol'] = market['id'];
        } else if (category === 'linear') {
            request['settleCoin'] = this.safeString (this.options, 'defaultSettle', 'USDT');
        }
        const response = await this.v3PrivatePostOrderCancelAll (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "list": [
        //                 { "orderId": "<existing_order_id_1>", "orderLinkId": "b320fe1a-478c-4d2e-a219-000000000003" }
        //             ],
        //             "success": "1"
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const list = this.safeList (data, 'list', []);
        return this.parseOrders (list, market);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         "category": "linear",
        //         "symbol": "BTCUSDT",
        //         "side": "LONG",
        //         "isAvailable": true,
        //         "leverage": "10",
        //         "accountMode": "CROSS",
        //         "qty": "0.1",
        //         "positionStatus": "NORMAL",
        //         "adlRankIndicator": 1,
        //         "mmRate": "100",
        //         "updatedTime": 1793160000000,
        //         "positionBalance": "0",
        //         "tpslMode": "FULL",
        //         "takeProfit": "0",
        //         "stopLoss": "0",
        //         "markPrice": "66000",
        //         "liquidationPrice": "60000",
        //         "entryPrice": "65000",
        //         "value": "6600",
        //         "reduceOnly": false,
        //         "positionIm": "660",
        //         "positionMm": "66",
        //         "positionUpl": "100",
        //         "positionRpl": "0",
        //         "baseCoin": "BTC",
        //         "positionMode": 3
        //     }
        //
        const marketId = this.safeString (position, 'symbol');
        const marketOrUndefined = this.safeMarket (marketId, market, undefined, 'swap');
        const timestamp = this.safeInteger (position, 'updatedTime');
        const positionMode = this.safeString (position, 'positionMode');
        let hedged: Bool = undefined;
        if (positionMode !== undefined) {
            hedged = (positionMode === '3');
        }
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': marketOrUndefined['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': timestamp,
            'hedged': hedged,
            'side': this.safeStringLower (position, 'side'),
            'contracts': this.safeNumber (position, 'qty'),
            'contractSize': this.safeNumber (marketOrUndefined, 'contractSize'),
            'entryPrice': this.parseNumber (this.omitZero (this.safeString (position, 'entryPrice'))),
            'markPrice': this.parseNumber (this.omitZero (this.safeString (position, 'markPrice'))),
            'lastPrice': undefined,
            'notional': this.safeNumber (position, 'value'),
            'leverage': this.safeNumber (position, 'leverage'),
            'collateral': undefined,
            'initialMargin': this.safeNumber (position, 'positionIm'),
            'initialMarginPercentage': undefined,
            'maintenanceMargin': this.safeNumber (position, 'positionMm'),
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': this.safeNumber (position, 'positionUpl'),
            'realizedPnl': this.safeNumber (position, 'positionRpl'),
            'liquidationPrice': this.parseNumber (this.omitZero (this.safeString (position, 'liquidationPrice'))),
            'marginMode': this.safeStringLower (position, 'accountMode'),
            'marginRatio': undefined,
            'percentage': undefined,
            'stopLossPrice': this.parseNumber (this.omitZero (this.safeString (position, 'stopLoss'))),
            'takeProfitPrice': this.parseNumber (this.omitZero (this.safeString (position, 'takeProfit'))),
        });
    }

    /**
     * @method
     * @name lbank#fetchPositions
     * @description fetch all open positions
     * @see https://www.lbank.com/apidocs/api-reference/positions/get-positions
     * @param {string[]} [symbols] list of unified market symbols, a single symbol is sent to the exchange, more are filtered locally
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsUnified = this.marketSymbols (symbols);
        const request: Dict = {
            'category': 'linear',
            'limit': 100,
        };
        if (symbolsUnified !== undefined) {
            const symbolsLength = symbolsUnified.length;
            if (symbolsLength === 1) {
                const market = this.market (symbolsUnified[0]);
                request['symbol'] = market['id'];
            }
        }
        const response = await this.v3PrivateGetPositionList (this.extend (request, params));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "perpetualPositions": [ ... ],
        //             "sumCount": 1,
        //             "cursor": ""
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const positions = this.safeList (data, 'perpetualPositions', []);
        return this.parsePositions (positions, symbolsUnified);
    }

    /**
     * @method
     * @name lbank#fetchPosition
     * @description fetch data on a single open contract trade position
     * @see https://www.lbank.com/apidocs/api-reference/positions/get-positions
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        const positions = await this.fetchPositions ([ symbol ], params);
        return this.safeDict (positions, 0) as Position;
    }

    override parseLeverage (leverage: Dict, market: Market = undefined): Leverage {
        const marketId = this.safeString (leverage, 'symbol');
        const leverageValue = this.safeInteger (leverage, 'leverage');
        return {
            'info': leverage,
            'symbol': this.safeSymbol (marketId, market, undefined, 'swap'),
            'marginMode': this.safeStringLower (leverage, 'accountMode'),
            'longLeverage': leverageValue,
            'shortLeverage': leverageValue,
        } as Leverage;
    }

    /**
     * @method
     * @name lbank#fetchLeverage
     * @description fetch the set leverage for a market
     * @see https://www.lbank.com/apidocs/api-reference/positions/get-positions
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    override async fetchLeverage (symbol: string, params: Dict = {}): Promise<Leverage> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'category': 'linear',
            'symbol': market['id'],
        };
        const response = await this.v3PrivateGetPositionList (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const positions = this.safeList (data, 'perpetualPositions', []);
        const first = this.safeDict (positions, 0, {});
        return this.parseLeverage (first, market);
    }

    /**
     * @method
     * @name lbank#setLeverage
     * @description set the level of leverage for a market
     * @see https://www.lbank.com/apidocs/api-reference/positions/set-leverage
     * @param {int} leverage the rate of leverage
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    override async setLeverage (leverage: int, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' setLeverage() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const leverageString = this.numberToString (leverage);
        const request: Dict = {
            'category': 'linear',
            'symbol': market['id'],
            'buyLeverage': leverageString,
            'sellLeverage': leverageString,
        };
        return await this.v3PrivatePostPositionSetLeverage (this.extend (request, params));
    }

    /**
     * @method
     * @name lbank#setMarginMode
     * @description set margin mode to 'cross' or 'isolated'
     * @see https://www.lbank.com/apidocs/api-reference/positions/switch-margin-mode
     * @param {string} marginMode 'cross' or 'isolated'
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    override async setMarginMode (marginMode: string, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' setMarginMode() requires a symbol argument');
        }
        const mode = marginMode.toLowerCase ();
        if ((mode !== 'cross') && (mode !== 'isolated')) {
            throw new BadRequest (this.id + ' setMarginMode() marginMode argument should be isolated or cross');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'category': 'linear',
            'symbol': market['id'],
            'newIsolated': (mode === 'isolated'),
        };
        return await this.v3PrivatePostPositionSwitchIsolated (this.extend (request, params));
    }

    /**
     * @method
     * @name lbank#setPositionMode
     * @description set hedged to true or false for a market
     * @see https://www.lbank.com/apidocs/api-reference/positions/switch-position-mode
     * @param {bool} hedged set to true to use two-way positions
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    override async setPositionMode (hedged: boolean, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' setPositionMode() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const mode = hedged ? 3 : 0;
        const request: Dict = {
            'category': 'linear',
            'symbol': market['id'],
            'mode': mode,
        };
        return await this.v3PrivatePostPositionSwitchMode (this.extend (request, params));
    }

    async modifyMarginHelper (symbol: string, amount: number, marginType: string, params: Dict = {}): Promise<MarginModification> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        let margin: Str = this.numberToString (amount);
        if (marginType === 'reduce') {
            margin = Precise.stringNeg (margin);
        }
        const request: Dict = {
            'category': 'linear',
            'symbol': market['id'],
            'margin': margin,
        };
        const response = await this.v3PrivatePostPositionAddMargin (this.extend (request, params));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "category": "linear",
        //             "symbol": "BTCUSDT",
        //             "positionIdx": 0,
        //             "size": "0.010",
        //             "positionValue": "600.00000000",
        //             "avgPrice": "60000.00000000",
        //             "liqPrice": "44100.0"
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        return this.extend (this.parseMarginModification (data, market), {
            'amount': amount,
            'type': marginType,
        }) as MarginModification;
    }

    override parseMarginModification (data: Dict, market: Market = undefined): MarginModification {
        const marketId = this.safeString (data, 'symbol');
        const marketOrUndefined = this.safeMarket (marketId, market, undefined, 'swap');
        return {
            'info': data,
            'symbol': marketOrUndefined['symbol'],
            'type': undefined,
            'marginMode': 'isolated',
            'amount': undefined,
            'total': undefined,
            'code': marketOrUndefined['settle'],
            'status': 'ok',
            'timestamp': undefined,
            'datetime': undefined,
        };
    }

    /**
     * @method
     * @name lbank#addMargin
     * @description add margin
     * @see https://www.lbank.com/apidocs/api-reference/positions/adjust-margin
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of margin to add
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.positionIdx] 0 for one-way positions, 1 for the long side and 2 for the short side of a two-way position
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=margin-structure}
     */
    override async addMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'add', params);
    }

    /**
     * @method
     * @name lbank#reduceMargin
     * @description remove margin from a position
     * @see https://www.lbank.com/apidocs/api-reference/positions/adjust-margin
     * @param {string} symbol unified market symbol
     * @param {float} amount the amount of margin to remove
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.positionIdx] 0 for one-way positions, 1 for the long side and 2 for the short side of a two-way position
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=margin-structure}
     */
    override async reduceMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'reduce', params);
    }

    /**
     * @method
     * @name lbank#transfer
     * @description transfer currency internally between wallets on the same account
     * @see https://www.lbank.com/apidocs/api-reference/transfers/create-transfer
     * @param {string} code unified currency code
     * @param {float} amount amount to transfer
     * @param {string} fromAccount account to transfer from, 'spot' or 'swap'
     * @param {string} toAccount account to transfer to, 'spot' or 'swap'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] a custom transfer id used for idempotency, generated when omitted
     * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    override async transfer (code: string, amount: number, fromAccount: string, toAccount: string, params: Dict = {}): Promise<TransferEntry> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const accountsByType = this.safeDict (this.options, 'accountsByType', {});
        const fromId = this.safeString (accountsByType, fromAccount, fromAccount);
        const toId = this.safeString (accountsByType, toAccount, toAccount);
        if (fromId === toId) {
            throw new BadRequest (this.id + ' transfer() fromAccount and toAccount must be different, one of spot and swap');
        }
        const clientOrderId = this.safeString (params, 'clientOrderId', this.uuid ());
        const paramsRest = this.omit (params, 'clientOrderId');
        const request: Dict = {
            'type': fromId + '_' + toId,
            'asset': currency['id'],
            'amount': this.currencyToPrecision (code, amount),
            'custom_order_id': clientOrderId,
        };
        const response = await this.v3PrivatePostAssetFuturesTransfer (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 200,
        //         "message": "Success",
        //         "data": {
        //             "custom_order_id": "my_transfer_001",
        //             "transfer_id": "BIZ20260423195300001"
        //         }
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        return this.extend (this.parseTransfer (data, currency), {
            'amount': amount,
            'fromAccount': fromAccount,
            'toAccount': toAccount,
            'status': 'ok',
        }) as TransferEntry;
    }

    override parseTransfer (transfer: Dict, currency: Currency = undefined): TransferEntry {
        const timestamp = this.safeInteger (transfer, 'created_at');
        return {
            'info': transfer,
            'id': this.safeString (transfer, 'transfer_id'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'currency': this.safeCurrencyCode (this.safeString (transfer, 'asset'), currency),
            'amount': this.safeNumber (transfer, 'amount'),
            'fromAccount': undefined,
            'toAccount': undefined,
            'status': undefined,
        };
    }

    getNetworkCodeForCurrency (currencyCode: Str, params: Dict): Str {
        const defaultNetworks: Dict = this.options['defaultNetworks'];
        const defaultNetwork = this.safeStringUpper (defaultNetworks, currencyCode);
        const networks: Dict = this.options['networks'];
        const networkParam = this.safeStringUpper (params, 'network', defaultNetwork); // accepts unified codes and aliases
        const networkCode = (networkParam !== undefined) ? this.safeString (this.networkAliases, networkParam, networkParam) : undefined;
        return this.safeString (networks, networkCode, networkCode);
    }

    /**
     * @method
     * @name lbank#fetchDepositAddress
     * @description fetch the deposit address for a currency associated with this account
     * @see https://www.lbank.com/apidocs/api-reference/assets/get-deposit-address
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.network] the unified network code of the deposit address
     * @returns {object} an [address structure]{@link https://docs.ccxt.com/?id=address-structure}
     */
    override async fetchDepositAddress (code: string, params: Dict = {}): Promise<DepositAddress> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'coin': currency['id'],
        };
        const networkId = this.getNetworkCodeForCurrency (code, params);
        if (networkId !== undefined) {
            request['network_name'] = networkId;
        }
        const paramsRest = this.omit (params, 'network');
        const response = await this.v3PrivatePostSupplementGetDepositAddress (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 0,
        //         "message": "success",
        //         "data": {
        //             "coin": "usdt",
        //             "address": "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
        //             "memo": ""
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const address = this.safeString (data, 'address');
        const tag = this.safeString (data, 'memo');
        this.checkAddress (address, code, tag);
        const networksById = this.safeDict (this.options, 'networksById', {});
        return {
            'info': response,
            'currency': code,
            'network': this.safeString (networksById, networkId, networkId),
            'address': address,
            'tag': tag,
        } as DepositAddress;
    }

    /**
     * @method
     * @name lbank#withdraw
     * @description make a withdrawal
     * @see https://www.lbank.com/apidocs/api-reference/assets/withdraw
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address the address to withdraw to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag
     * @param {string} params.fee the withdrawal fee confirmed by the client, see fetchDepositWithdrawFees
     * @param {string} [params.network] the unified network code to withdraw on, required for multi-chain currencies
     * @param {string} [params.clientOrderId] a custom withdrawal id used for idempotency, generated when omitted
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async withdraw (code: string, amount: number, address: string, params: Dict = {}): Promise<Transaction> {
        const [ tagWithdrawTag, paramsWithdrawTag ] = this.handleParamString (params, 'tag');
        this.checkAddress (address, code, tagWithdrawTag);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const fee = this.safeString (paramsWithdrawTag, 'fee');
        this.checkRequiredArgument ('withdraw', fee, 'fee');
        const currency = this.currency (code);
        const clientOrderId = this.safeString (paramsWithdrawTag, 'clientOrderId', this.uuid ());
        const request: Dict = {
            'coin': currency['id'],
            'address': address,
            'amount': this.currencyToPrecision (code, amount),
            'fee': fee,
            'withdraw_order_id': clientOrderId,
        };
        if (tagWithdrawTag !== undefined) {
            request['memo'] = tagWithdrawTag;
        }
        let network = this.safeStringUpper (paramsWithdrawTag, 'network');
        if (network !== undefined) {
            network = this.safeString (this.networkAliases, network, network);
            const networks = this.safeDict (this.options, 'networks', {});
            request['network_name'] = this.safeString (networks, network, network);
        }
        const paramsRest = this.omit (paramsWithdrawTag, [ 'fee', 'network', 'clientOrderId' ]);
        const response = await this.v3PrivatePostSpotWalletWithdraw (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 0,
        //         "message": "success",
        //         "data": {
        //             "withdrawId": "1001",
        //             "fee": "1"
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        return {
            'info': data,
            'id': this.safeString (data, 'withdrawId'),
        } as Transaction;
    }

    parseTransactionStatus (status: Str, type: Str): Str {
        const statuses: Dict = {
            'deposit': {
                '1': 'pending',
                '2': 'ok',
                '3': 'failed',
                '4': 'canceled',
                '5': 'pending',
            },
            'withdrawal': {
                '1': 'pending',
                '2': 'canceled',
                '3': 'failed',
                '4': 'ok',
            },
        };
        const byType = this.safeDict (statuses, type, {});
        return this.safeString (byType, status, status);
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        //
        // fetchDeposits
        //
        //     {
        //         "insertTime": "1710000000000",
        //         "coin": "usdt",
        //         "amount": "10.5",
        //         "address": "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
        //         "networkName": "trc20",
        //         "status": "2",
        //         "txId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        //     }
        //
        // fetchWithdrawals
        //
        //     {
        //         "id": "1001",
        //         "applyTime": "1710000000000",
        //         "coid": "usdt",
        //         "address": "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
        //         "amount": "10.5",
        //         "status": "4",
        //         "fee": "1",
        //         "feeAssetCode": "usdt",
        //         "transferType": "数字资产提现",
        //         "networkName": "trc20",
        //         "withdrawOrderId": "client-20261026-001",
        //         "txId": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        //         "info": null
        //     }
        //
        const id = this.safeString (transaction, 'id');
        let type: Str = undefined;
        if (id !== undefined) {
            type = 'withdrawal';
        } else {
            type = 'deposit';
        }
        const txid = this.safeString (transaction, 'txId');
        const timestamp = this.safeInteger2 (transaction, 'insertTime', 'applyTime');
        const networksById = this.safeDict (this.options, 'networksById', {});
        const networkId = this.safeString (transaction, 'networkName');
        const network = this.safeString (networksById, networkId, networkId);
        const address = this.safeString (transaction, 'address');
        const currencyId = this.safeString2 (transaction, 'coin', 'coid');
        const code = this.safeCurrencyCode (currencyId, currency);
        const status = this.parseTransactionStatus (this.safeString (transaction, 'status'), type);
        let fee: NullableDict = undefined;
        const feeCost = this.safeNumber (transaction, 'fee');
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
                'currency': this.safeCurrencyCode (this.safeString (transaction, 'feeAssetCode'), currency),
            };
        }
        return {
            'info': transaction,
            'id': id,
            'txid': txid,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'network': network,
            'address': address,
            'addressTo': address,
            'addressFrom': undefined,
            'tag': undefined,
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': type,
            'amount': this.safeNumber (transaction, 'amount'),
            'currency': code,
            'status': status,
            'updated': undefined,
            'comment': undefined,
            'internal': undefined,
            'fee': fee,
        } as Transaction;
    }

    /**
     * @method
     * @name lbank#fetchDeposits
     * @description fetch all deposits made to an account
     * @see https://www.lbank.com/apidocs/api-reference/assets/get-deposits
     * @param {string} [code] unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for, default is 90 days ago
     * @param {int} [limit] the maximum number of deposit structures to retrieve, maximum is 1000
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch deposits for
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchDeposits (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const pageSize = (limit !== undefined) ? Math.min (limit, 1000) : 100;
        const request: Dict = {
            'page_no': 1,
            'page_size': pageSize,
        };
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            request['coin'] = currency['id'];
        }
        if (since !== undefined) {
            request['start_time'] = this.numberToString (since);
        }
        const until = this.safeString (params, 'until');
        if (until !== undefined) {
            request['end_time'] = until;
        }
        const paramsRest = this.omit (params, 'until');
        const response = await this.v3PrivatePostSpotWalletDepositHistory (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 0,
        //         "message": "success",
        //         "data": {
        //             "current_page": 1,
        //             "page_length": 10,
        //             "total": "1",
        //             "depositOrders": [ ... ]
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const deposits = this.safeList (data, 'depositOrders', []);
        return this.parseTransactions (deposits, currency, since, limit);
    }

    /**
     * @method
     * @name lbank#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://www.lbank.com/apidocs/api-reference/assets/get-withdrawals
     * @param {string} [code] unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for, default is 90 days ago
     * @param {int} [limit] the maximum number of withdrawal structures to retrieve, maximum is 100
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch withdrawals for
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const pageSize = (limit !== undefined) ? Math.min (limit, 100) : 100;
        const request: Dict = {
            'page_no': 1,
            'page_size': pageSize,
        };
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            request['coin'] = currency['id'];
        }
        if (since !== undefined) {
            request['start_time'] = this.numberToString (since);
        }
        const until = this.safeString (params, 'until');
        if (until !== undefined) {
            request['end_time'] = until;
        }
        const paramsRest = this.omit (params, 'until');
        const response = await this.v3PrivatePostSpotWalletWithdraws (this.extend (request, paramsRest));
        //
        //     {
        //         "code": 0,
        //         "message": "success",
        //         "data": {
        //             "current_page": 1,
        //             "page_length": 10,
        //             "total": "1",
        //             "withdraws": [ ... ]
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const withdraws = this.safeList (data, 'withdraws', []);
        return this.parseTransactions (withdraws, currency, since, limit);
    }

    /**
     * @method
     * @name lbank#fetchDepositWithdrawFees
     * @description fetch the withdrawal fee and the deposit and withdrawal status of currencies
     * @see https://www.lbank.com/apidocs/api-reference/assets/get-asset-detail
     * @param {string[]} [codes] list of unified currency codes
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchDepositWithdrawFees (codes: Strings = undefined, params: Dict = {}): Promise<DepositWithdrawFees> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        if (codes !== undefined) {
            const ids = [];
            for (let i = 0; i < codes.length; i++) {
                const currency = this.currency (codes[i]);
                ids.push (currency['id']);
            }
            request['coin'] = ids.join (',');
        }
        const response = await this.v3PrivatePostSupplementAssetDetail (this.extend (request, params));
        //
        //     {
        //         "code": 0,
        //         "message": "success",
        //         "data": {
        //             "details": {
        //                 "usdt": {
        //                     "withdrawStatus": true,
        //                     "depositStatus": true,
        //                     "stationDrawStatus": true,
        //                     "minWithdrawAmount": "1",
        //                     "withdrawFee": "1"
        //                 }
        //             }
        //         },
        //         "extras": null
        //     }
        //
        const data = this.safeDict (response, 'data', {});
        const details = this.safeDict (data, 'details', {});
        const result: Dict = {};
        const currencyIds = Object.keys (details);
        for (let i = 0; i < currencyIds.length; i++) {
            const currencyId = currencyIds[i];
            const code = this.safeCurrencyCode (currencyId) as string;
            if ((codes === undefined) || this.inArray (code, codes)) {
                result[code] = this.parseDepositWithdrawFee (details[currencyId]);
            }
        }
        return result;
    }

    override parseDepositWithdrawFee (fee: NullableDict, currency: Currency = undefined): Dict {
        return {
            'info': fee,
            'withdraw': {
                'fee': this.safeNumber (fee, 'withdrawFee'),
                'percentage': undefined,
            },
            'deposit': {
                'fee': undefined,
                'percentage': undefined,
            },
            'networks': {},
        };
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        if (api[0] === 'v3') {
            const endpoint = '/api/v3/' + path;
            const baseUrl: string = this.urls['api']['v3'];
            let v3Url = baseUrl + endpoint;
            // the timestamp is expressed in nanoseconds
            const nanoseconds = this.milliseconds ().toString () + '000000';
            const v3Headers: Dict = {
                'Content-Type': 'application/json',
                'ex-timestamp': nanoseconds,
            };
            let query = '';
            let v3Body: Str = undefined;
            if (method === 'GET') {
                if (Object.keys (params).length > 0) {
                    query = this.urlencode (this.keysort (params));
                    v3Url += '?' + query;
                }
            } else {
                v3Body = this.json (params);
            }
            if (api[1] === 'private') {
                this.checkRequiredCredentials ();
                const nonce = this.uuid16 () + this.uuid16 ();
                let bodyHash = '';
                if (v3Body !== undefined) {
                    bodyHash = this.hash (this.encode (v3Body), sha256);
                }
                const payload = method + "\n" + endpoint + "\n" + query + "\n" + bodyHash + "\n" + nanoseconds + "\n" + nonce; // eslint-disable-line quotes
                let signature: string = '';
                if (this.secret.length > 256) {
                    signature = rsa (payload, this.getSecretPem (), sha256);
                } else {
                    signature = this.hmac (this.encode (payload), this.encode (this.secret), sha256);
                }
                v3Headers['ex-api-key'] = this.apiKey;
                v3Headers['ex-nonce'] = nonce;
                v3Headers['ex-signature'] = signature;
                v3Headers['ex-client-type'] = 'API';
            }
            return { 'url': v3Url, 'method': method, 'body': v3Body, 'headers': v3Headers };
        }
        const paramsOmitted: Dict = this.omit (params, this.extractParams (path));
        const apiUrl: Str = this.urls['api']['rest'];
        if (apiUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
        }
        let url = apiUrl + '/v2/' + this.implodeParams (path, params);
        // Every spot endpoint ends with ".do"
        if (api[0] === 'spot') {
            url += '.do';
        } else {
            const contractUrl: Str = this.urls['api']['contract'];
            if (contractUrl === undefined) {
                throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
            }
            url = contractUrl + '/' + this.implodeParams (path, params);
        }
        if (api[1] === 'public') {
            if (Object.keys (paramsOmitted).length > 0) {
                url += '?' + this.urlencode (this.keysort (paramsOmitted));
            }
        } else {
            this.checkRequiredCredentials ();
            const timestamp = this.milliseconds ().toString ();
            const echostr = this.uuid22 () + this.uuid16 ();
            const signedQuery = this.extend ({
                'api_key': this.apiKey,
            }, paramsOmitted);
            let signatureMethod: Str = undefined;
            if (this.secret.length > 32) {
                signatureMethod = 'RSA';
            } else {
                signatureMethod = 'HmacSHA256';
            }
            const finalSig = signatureMethod; // java req
            const auth = this.rawencode (this.keysort (this.extend ({
                'echostr': echostr,
                'signature_method': finalSig,
                'timestamp': timestamp,
            }, signedQuery)));
            signedQuery['sign'] = this.signLbankParams (auth, signatureMethod === 'RSA');
            const bodySigned = this.urlencode (this.keysort (signedQuery));
            const headersSigned: NullableDict = {
                'Content-Type': 'application/x-www-form-urlencoded',
                'timestamp': timestamp,
                'signature_method': signatureMethod,
                'echostr': echostr,
            };
            return { 'url': url, 'method': method, 'body': bodySigned, 'headers': headersSigned };
        }
        return { 'url': url, 'method': method, 'body': undefined, 'headers': undefined };
    }

    /**
     * @ignore
     * @description signs the uppercase digest shared by legacy REST and V3 WebSocket login
     */
    signLbankParams (auth: string, useRsa: boolean): string {
        const uppercaseHash = this.hash (this.encode (auth), md5).toUpperCase ();
        if (useRsa) {
            return rsa (uppercaseHash, this.getSecretPem (), sha256);
        }
        return this.hmac (this.encode (uppercaseHash), this.encode (this.secret), sha256);
    }

    getSecretPem (): string {
        const cacheSecretAsPem = this.safeBool (this.options, 'cacheSecretAsPem', true);
        if (cacheSecretAsPem) {
            const cachedPem = this.safeString (this.options, 'pem');
            if (cachedPem !== undefined) {
                return cachedPem;
            }
            const pem = this.convertSecretToPem (this.secret);
            this.options['pem'] = pem;
            return pem;
        }
        return this.convertSecretToPem (this.secret);
    }

    convertSecretToPem (secret: string): string {
        const secretLength = secret.length - 0;
        const fullLines = this.parseToInt (secretLength / 64);
        let pem = "-----BEGIN PRIVATE KEY-----\n"; // eslint-disable-line
        for (let i = 0; i <= fullLines; i++) {
            const start = i * 64;
            const end = this.sum (start, 64);
            pem += secret.slice (start, end) + "\n"; // eslint-disable-line
        }
        return pem + '-----END PRIVATE KEY-----';
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            throw new NullResponse (this.id + ' returned an empty response');
        }
        const errorCode = this.safeString (response, 'code');
        if (errorCode !== undefined) {
            // v3 trading endpoints answer 200 and v3 asset endpoints answer 0 on success
            if ((errorCode === '200') || (errorCode === '0')) {
                return undefined;
            }
            const feedback = this.id + ' ' + body;
            const message = this.safeString (response, 'message', '');
            this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
            throw new ExchangeError (feedback);
        }
        // v2 endpoints
        const success = this.safeBool (response, 'result', false);
        if (!success && (this.safeString (response, 'result') !== 'true')) {
            const legacyCode = this.safeString (response, 'error_code');
            const feedback = this.id + ' ' + body;
            const legacyExceptions: Dict = {
                '10002': AuthenticationError,
                '10004': RateLimitExceeded,
                '10005': AuthenticationError,
                '10006': AuthenticationError,
                '10007': AuthenticationError,
                '10022': PermissionDenied,
                '10031': InvalidNonce,
            };
            this.throwExactlyMatchedException (legacyExceptions, legacyCode, feedback);
            throw new ExchangeError (feedback);
        }
        return undefined;
    }
}
