'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var ed25519_js = require('@noble/curves/ed25519.js');
var pacifica$1 = require('./abstract/pacifica.js');
var errors = require('./base/errors.js');
var Precise = require('./base/Precise.js');
var number = require('./base/functions/number.js');
var crypto = require('./base/functions/crypto.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
/**
 * @class pacifica
 * @augments Exchange
 */
class pacifica extends pacifica$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'id': 'pacifica',
            'name': 'Pacifica',
            'countries': [],
            'version': 'v1',
            'isSandboxModeEnabled': false, // is testnet api
            'rateLimit': 600, // 100 credits per minute without an API Config Key (300 with a key)
            'certified': false,
            'pro': true,
            'dex': true,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': false,
                'borrowCrossMargin': false,
                'borrowIsolatedMargin': false,
                'cancelAllOrders': true,
                'cancelAllOrdersAfter': false,
                'cancelOrder': true,
                'cancelOrders': true,
                'cancelOrdersForSymbols': undefined,
                'closeAllPositions': false,
                'closePosition': false,
                'createMarketBuyOrderWithCost': false,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': true,
                'createOrderWithTakeProfitAndStopLoss': true,
                'createReduceOnlyOrder': true,
                'createStopOrder': true,
                'editOrder': true,
                'editOrders': false,
                'fetchAccounts': false,
                'fetchBalance': true,
                'fetchBorrowInterest': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchCanceledAndClosedOrders': true,
                'fetchCanceledOrders': true,
                'fetchClosedOrders': true,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': false,
                'fetchDepositAddress': false,
                'fetchDepositAddresses': false,
                'fetchDeposits': true,
                'fetchDepositWithdrawFee': false,
                'fetchDepositWithdrawFees': false,
                'fetchFundingHistory': true,
                'fetchFundingRate': false,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': true,
                'fetchIndexOHLCV': false,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchLedger': true,
                'fetchLeverage': true,
                'fetchLeverageTiers': false,
                'fetchLiquidations': false,
                'fetchMarginMode': true,
                'fetchMarketLeverageTiers': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': false,
                'fetchMyLiquidations': false,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenInterestHistory': false,
                'fetchOpenInterests': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrders': true,
                'fetchOrderTrades': false,
                'fetchPosition': true,
                'fetchPositionMode': false,
                'fetchPositions': true,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchStatus': undefined,
                'fetchTicker': 'emulated',
                'fetchTickers': true,
                'fetchTime': undefined,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': true,
                'fetchTransfer': false,
                'fetchTransfers': false,
                'fetchWithdrawal': false,
                'fetchWithdrawals': true,
                'reduceMargin': false,
                'repayCrossMargin': false,
                'repayIsolatedMargin': false,
                'sandbox': true,
                'setLeverage': true,
                'setMarginMode': true,
                'setPositionMode': false,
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
                '8h': '8h',
                '12h': '12h',
                '1d': '1d',
                '1w': '1w',
                '1M': '1M',
            },
            'hostname': 'pacifica.fi',
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/03ed021f-cdec-43c8-acb4-941f1282f610',
                'api': {
                    'public': 'https://api.{hostname}',
                    'private': 'https://api.{hostname}',
                },
                'test': {
                    'public': 'https://test-api.{hostname}',
                    'private': 'https://test-api.{hostname}',
                },
                'www': 'https://www.pacifica.fi',
                'doc': 'https://docs.pacifica.fi/api-documentation/api/rest-api',
                'fees': 'https://docs.pacifica.fi/trading-on-pacifica/trading-fees',
                'referral': 'https://app.pacifica.fi?referral=ccxt',
            },
            'api': {
                'public': {
                    'get': {
                        // ~12 weight depends on the limit 3 max for api-key, but min without api-key
                        'info': { 'cost': 1 },
                        'info/fees': { 'cost': 1 },
                        'info/prices': { 'cost': 1 },
                        'kline': { 'cost': 12 },
                        'kline/mark': { 'cost': 12 },
                        'book': { 'cost': 1 },
                        'trades': { 'cost': 1 }, // Recent
                        'funding_rate/history': { 'cost': 1 },
                        'loan_pool': { 'cost': 1 },
                        'account': { 'cost': 1 },
                        'account/loan': { 'cost': 1 },
                        'account/settings': { 'cost': 1 },
                        'positions': { 'cost': 1 },
                        'trades/history': { 'cost': 12 },
                        'funding/history': { 'cost': 1 },
                        'portfolio': { 'cost': 1 },
                        'account/balance/history': { 'cost': 12 },
                        'account/spot_balance/history': { 'cost': 1 },
                        'account/spot_asset/deposit/history': { 'cost': 1 },
                        'account/spot_asset/withdraw/history': { 'cost': 1 },
                        'account/spot_asset/withdraw/pending': { 'cost': 1 },
                        'orders': { 'cost': 1 },
                        'orders/history': { 'cost': 12 },
                        'orders/history_by_id': { 'cost': 1 },
                        'orders/twap': { 'cost': 1 },
                        'orders/twap/history': { 'cost': 12 },
                        'orders/twap/history_by_id': { 'cost': 1 },
                        'spot_assets': { 'cost': 1 },
                        'spot_assets/bridge/info': { 'cost': 1 },
                        'spot_assets/bridge/parameters/{symbol}': { 'cost': 1 },
                        'lake/list': { 'cost': 1 },
                        'account/builder_codes/approvals': { 'cost': 1 },
                        'builder/overview': { 'cost': 1 },
                        'builder/trades': { 'cost': 1 },
                        'leaderboard/builder_code': { 'cost': 1 },
                    },
                },
                'private': {
                    'post': {
                        'account/leverage': { 'cost': 1 },
                        'account/margin': { 'cost': 1 },
                        'account/withdraw': { 'cost': 1 },
                        'account/settings/auto_lend_disabled': { 'cost': 1 },
                        'account/settings/spot': { 'cost': 1 },
                        'account/spot_asset/withdraw': { 'cost': 1 },
                        'account/subaccount/create': { 'cost': 1 },
                        'account/subaccount/list': { 'cost': 1 },
                        'account/subaccount/transfer': { 'cost': 1 },
                        'account/subaccount/spot_asset/transfer': { 'cost': 1 },
                        'positions/add_isolated_margin': { 'cost': 1 },
                        'orders/create': { 'cost': 1 },
                        'orders/create_market': { 'cost': 1 },
                        'orders/stop/create': { 'cost': 1 },
                        'positions/tpsl': { 'cost': 1 },
                        'orders/cancel': { 'cost': 0.5 },
                        'orders/cancel_all': { 'cost': 0.5 },
                        'orders/stop/cancel': { 'cost': 0.5 },
                        'orders/edit': { 'cost': 1 },
                        'orders/batch': { 'cost': 1 },
                        'orders/twap/create': { 'cost': 1 },
                        'orders/twap/cancel': { 'cost': 0.5 },
                        'account/builder_codes/approve': { 'cost': 1 },
                        'account/builder_codes/revoke': { 'cost': 1 },
                        'builder/update_fee_rate': { 'cost': 1 },
                        'referral/user/code/claim': { 'cost': 1 },
                        'agent/bind': { 'cost': 1 },
                        'agent/list': { 'cost': 1 },
                        'agent/revoke': { 'cost': 1 },
                        'agent/revoke_all': { 'cost': 1 },
                        'agent/ip_whitelist/list': { 'cost': 1 },
                        'agent/ip_whitelist/add': { 'cost': 1 },
                        'agent/ip_whitelist/remove': { 'cost': 1 },
                        'agent/ip_whitelist/toggle': { 'cost': 1 },
                        'account/api_keys/create': { 'cost': 1 },
                        'account/api_keys/revoke': { 'cost': 1 },
                        'account/api_keys': { 'cost': 1 },
                        'lake/add_blacklist': { 'cost': 1 },
                        'lake/add_max_leverage': { 'cost': 1 },
                        'lake/add_whitelist': { 'cost': 1 },
                        'lake/claim_manager': { 'cost': 1 },
                        'lake/claim_referral_code': { 'cost': 1 },
                        'lake/create': { 'cost': 1 },
                        'lake/deposit': { 'cost': 1 },
                        'lake/remove_blacklist': { 'cost': 1 },
                        'lake/remove_max_leverage': { 'cost': 1 },
                        'lake/remove_whitelist': { 'cost': 1 },
                        'lake/update_deposit_cap': { 'cost': 1 },
                        'lake/withdraw': { 'cost': 1 },
                    },
                },
            },
            'fees': {
                'swap': {
                    'taker': this.parseNumber('0.0004'),
                    'maker': this.parseNumber('0.00015'),
                },
                'spot': {
                    // https://docs.pacifica.fi/trading-on-pacifica/trading-fees
                    // one unified fee schedule for all product types
                    'taker': this.parseNumber('0.0004'),
                    'maker': this.parseNumber('0.00015'),
                },
            },
            //
            // Reminder:
            // If you're using an agent wallet, its private key must also be in the privateKey field in requiredCredentials.
            // However, walletAddress must ALWAYS be equal to the main address. For the agent wallet address, there's a field in options: agentAddress
            //
            'requiredCredentials': {
                'apiKey': false,
                'secret': false,
                'walletAddress': false, // agentAddress, apiKey only in options.
                'privateKey': true, // base58 solana private key
            },
            'exceptions': {
                'exact': {
                    '0': errors.ExchangeError, // INTERNAL
                    '1': errors.ExchangeError, // ACCOUNT_NOT_FOUND
                    '2': errors.ExchangeError, // ACCOUNT_ALREADY_EXISTS
                    '3': errors.ExchangeError, // BOOK_NOT_FOUND
                    '4': errors.InvalidOrder, // INVALID_TICK_LEVEL
                    '5': errors.InsufficientFunds, // INSUFFICIENT_BALANCE
                    '6': errors.OrderNotFound, // ORDER_NOT_FOUND
                    '7': errors.InvalidOrder, // ORDER_AMOUNT_TOO_LOW
                    '8': errors.InvalidOrder, // ORDER_AMOUNT_TOO_HIGH
                    '9': errors.InsufficientFunds, // OVER_WITHDRAWAL
                    '10': errors.InvalidOrder, // OPEN_ORDER_LIMIT_REACHED
                    '11': errors.ExchangeError, // INVALID_LEVERAGE
                    '12': errors.ExchangeError, // CANNOT_UPDATE_MARGIN
                    '13': errors.ExchangeError, // POSITION_NOT_FOUND
                    '14': errors.ExchangeError, // DATABASE_ERROR
                    '15': errors.BadRequest, // INVALID_DEPOSIT_NONCE
                    '16': errors.InvalidOrder, // INVALID_STOP_TICK
                    '17': errors.InvalidOrder, // INVALID_STOP_ORDER_SIDE
                    '18': errors.InvalidOrder, // INVALID_STOP_ORDER_AMOUNT
                    '19': errors.InvalidOrder, // INVALID_STOP_ORDER_REDUCE_ONLY
                    '20': errors.InvalidOrder, // INVALID_ORDER_TYPE
                    '21': errors.InvalidOrder, // INVALID_REDUCE_ONLY_ORDER_SIDE
                    '22': errors.InvalidOrder, // INVALID_REDUCE_ONLY_ORDER_AMOUNT
                    '23': errors.InvalidOrder, // NO_POSITION_FOR_REDUCE_ONLY_ORDER
                    '24': errors.ExchangeError, // INVALID_LIQUIDATION_SIDE
                    '25': errors.InvalidOrder, // NO_REASONABLE_PRICE
                    '26': errors.ExchangeError, // CHANNEL_CLOSED
                    '27': errors.ExchangeError, // RESPONSE_DROPPED
                    '28': errors.InvalidOrder, // IMMEDIATE_LIQUIDATION
                    '29': errors.InvalidOrder, // WITHDRAW_AMOUNT_TOO_LOW
                    '30': errors.InvalidOrder, // PRICE_TOO_FAR_FROM_MARK
                    '31': errors.PermissionDenied, // DAILY_WITHDRAW_LIMIT_EXCEEDED
                    '32': errors.PermissionDenied, // WITHDRAWAL_BLOCKED
                    '33': errors.BadRequest, // INVALID_TRANSFER_RELATIONSHIP
                    '34': errors.PermissionDenied, // SUBACCOUNT_WITHDRAWAL_NOT_ALLOWED
                    '35': errors.PermissionDenied, // SUBACCOUNT_CANNOT_CREATE_SUBACCOUNT
                    '36': errors.InvalidOrder, // DUPLICATE_CLIENT_ORDER_ID
                    '37': errors.InvalidOrder, // UNUSED_CLIENT_ORDER_ID
                    '38': errors.PermissionDenied, // TRADING_DISABLED
                    '39': errors.BadRequest, // INVALID_FEE_MODE
                    '40': errors.PermissionDenied, // NOT_MAIN_ACCOUNT
                    '41': errors.InvalidOrder, // OPEN_INTEREST_LIMIT_EXCEEDED
                    '42': errors.ExchangeError, // EXCHANGE_WITHDRAW_LIMIT_REACHED
                    '43': errors.InvalidOrder, // TWAP_DUPLICATE_CLIENT_ORDER_ID
                    '44': errors.InvalidOrder, // TWAP_UNUSED_CLIENT_ORDER_ID
                    '45': errors.InvalidOrder, // TWAP_ORDER_FAIL_TO_GET_SUB_ORDER_AMOUNT
                    '46': errors.InvalidOrder, // TWAP_ORDER_DURATION_TOO_SHORT
                    '47': errors.OrderNotFound, // TWAP_ORDER_NOT_FOUND
                    '48': errors.InvalidOrder, // TWAP_ORDER_COUNT_PER_SYMBOL_LIMIT_EXCEEDED
                    '49': errors.InvalidOrder, // POSITION_TPSL_LIMIT_EXCEEDED
                    '50': errors.BadRequest, // INVALID_BUILDER_CODE
                    '51': errors.NotSupported, // UNSUPPORTED_OPERATION
                    '52': errors.InvalidOrder, // INVALID_TICK_SIZE
                    '53': errors.InvalidOrder, // ORDER_BLOCKED_BY_LOAN_POOL_STRESS
                    '54': errors.ExchangeError, // ASSET_ALREADY_EXISTS
                    '55': errors.ExchangeError, // ASSET_NOT_FOUND
                    '56': errors.ExchangeError, // ASSET_NOT_ACTIVE
                    '59': errors.InvalidOrder, // INVALID_AMOUNT
                    '61': errors.InsufficientFunds, // SPOT_WITHDRAWAL_EXCEEDS_COLLATERAL
                    '62': errors.InsufficientFunds, // INSUFFICIENT_SPOT_BALANCE
                    '63': errors.ExchangeError, // MISSING_MARK_PRICE
                    '64': errors.BadRequest, // INVALID_FLOOR_PRICE_PCT
                    '65': errors.InsufficientFunds, // SPOT_EXCLUSION_BREACHES_COLLATERAL
                    '66': errors.ExchangeError, // LAKE_NOT_FOUND
                    '67': errors.ExchangeError, // LAKE_ADDRESS_COLLISION
                    '68': errors.InvalidOrder, // LAKE_MIN_DEPOSIT_AMOUNT
                    '69': errors.InvalidOrder, // LAKE_INVALID_SHARES
                    '70': errors.InsufficientFunds, // LAKE_OVER_WITHDRAWAL
                    '71': errors.ExchangeError, // LAKE_NICKNAME_ALREADY_EXISTS
                    '72': errors.PermissionDenied, // LAKE_WITHDRAWAL_NOT_ALLOWED
                    '73': errors.PermissionDenied, // LAKE_MANAGER_IS_SUBLAKE
                    '74': errors.PermissionDenied, // LAKE_NOT_CREATOR
                    '75': errors.InvalidOrder, // LAKE_DEPOSIT_CAP_EXCEEDED
                    '76': errors.PermissionDenied, // LAKE_WITHDRAW_TOO_EARLY
                    '77': errors.BadRequest, // LAKE_INVALID_REV_SHARE_CONFIG
                    '78': errors.InsufficientFunds, // LAKE_DEPOSITOR_OVER_WITHDRAWAL
                    '79': errors.ExchangeError, // LAKE_ALREADY_HAS_MANAGER
                    '80': errors.InvalidOrder, // LAKE_MANAGER_BALANCE_PORTION_TOO_LOW
                    '81': errors.BadRequest, // LAKE_INVALID_BALANCE_PORTION_CONFIG
                    '82': errors.InvalidOrder, // LAKE_LIQUIDATION_PORTION_ABOVE_MIN_PORTION
                    '83': errors.ExchangeNotAvailable, // LAKE_TRADING_HALTED
                    '84': errors.BadRequest, // INVALID_WITHDRAW_NONCE
                    '85': errors.BadRequest, // LAKE_INVALID_WITHDRAW_WINDOW_CONFIG
                    '86': errors.BadRequest, // LAKE_WITHDRAW_DURATION_ABOVE_WINDOW
                    '87': errors.PermissionDenied, // LAKE_WITHDRAW_WINDOW_CLOSED
                    '88': errors.BadRequest, // INVALID_SPOT_DEPOSIT_NONCE
                    '89': errors.BadRequest, // SPOT_DEPOSIT_NONCE_GAP
                    '90': errors.BadRequest, // INVALID_SPOT_WITHDRAW_NONCE
                    '91': errors.ExchangeError, // SPOT_BRIDGE_NOT_FOUND
                    '92': errors.ExchangeNotAvailable, // SPOT_BRIDGE_INACTIVE
                    '93': errors.BadRequest, // LAKE_SYMBOL_NOT_ALLOWED
                    '94': errors.InvalidOrder, // LAKE_MAX_LEVERAGE_EXCEEDED
                    '95': errors.ExchangeError, // GAME_CONFIG_NOT_FOUND
                    '96': errors.ExchangeError, // GAME_ACCOUNT_NOT_FOUND
                    '97': errors.ExchangeError, // GAME_ACCOUNT_ADDRESS_COLLISION
                    '99': errors.InvalidOrder, // GAME_DEPOSIT_CAP_EXCEEDED
                    '100': errors.PermissionDenied, // GAME_OPERATION_NOT_ALLOWED
                    '101': errors.ExchangeNotAvailable, // GAME_ALREADY_ENDED
                    '102': errors.BadRequest, // GAME_INVALID_CONFIG
                    '103': errors.PermissionDenied, // GAME_ACCOUNT_WITHDRAWAL_NOT_ALLOWED
                    '104': errors.InvalidOrder, // GAME_LEVERAGE_EXCEEDED
                    '105': errors.InvalidOrder, // GAME_DEPOSIT_BELOW_MINIMUM
                    '106': errors.NotSupported, // REDUCE_ONLY_NOT_SUPPORTED_FOR_SPOT
                    '107': errors.NotSupported, // TP_SL_NOT_SUPPORTED_FOR_SPOT
                    '108': errors.NotSupported, // BUILDER_CODE_NOT_SUPPORTED_FOR_SPOT
                    '109': errors.NotSupported, // MARGIN_SETTINGS_NOT_APPLICABLE_FOR_SPOT
                    '110': errors.BadRequest, // INVALID_BOOK_CONFIG
                    '111': errors.ExchangeNotAvailable, // TAP_GAME_NOT_ACTIVE
                    '112': errors.InvalidOrder, // TAP_GAME_INVALID_AMOUNT
                    '113': errors.ExchangeError, // TAP_GAME_ERROR
                    '114': errors.ExchangeError, // INVALID_COLLATERAL_LIMIT / LAKE_SELF_DEPOSIT_NOT_ALLOWED
                    '115': errors.ExchangeError, // SPOT_COLLATERAL_LIMIT_BREACHES_COLLATERAL / LAKE_DEPOSITOR_NOT_WHITELISTED
                    '116': errors.ExchangeError, // DAILY_SPOT_WITHDRAW_LIMIT_EXCEEDED / RFQ_SELF_QUOTE_NOT_ALLOWED
                    '117': errors.ExchangeError, // EXCHANGE_SPOT_WITHDRAW_LIMIT_REACHED / RFQ_NOT_SUPPORTED_FOR_SPOT
                    '118': errors.ExchangeError, // INVALID_SPOT_LIMIT / RFQ_MISSING_CLIENT_ORDER_ID
                    '119': errors.ExchangeNotAvailable, // ORACLE_NOT_AVAILABLE
                    '120': errors.PermissionDenied, // VAULT_WITHDRAWAL_NOT_ALLOWED
                    '121': errors.InvalidOrder, // RFQ_QUOTE_WORSE_THAN_BOOK
                    '400': errors.BadRequest, // Bad Request; INVALID_REQUEST_CODE
                    '401': errors.AuthenticationError, // INVALID_SIGNATURE_CODE
                    '402': errors.AuthenticationError, // INVALID_SIGNER_CODE
                    '403': errors.PermissionDenied, // Forbidden: restricted region; UNAUTHORIZED_REQUEST_CODE
                    '404': errors.BadRequest, // Not Found
                    '409': errors.ExchangeError, // Conflict
                    '420': errors.ExchangeError, // ENGINE_ERROR_CODE
                    '422': errors.ExchangeError, // Business Logic Error - See below
                    '429': errors.RateLimitExceeded, // Too Many Requests - Rate limit exceeded; RATE_LIMIT_EXCEEDED_CODE
                    '500': errors.ExchangeNotAvailable, // Internal Server Error; UNKNOWN_ERROR_CODE
                    '503': errors.ExchangeNotAvailable, // Service Unavailable
                    '504': errors.RequestTimeout, // Gateway Timeout
                    // error_id values, undocumented but present on live error responses
                    'signature_verification_failed': errors.AuthenticationError,
                    'invalid_amount': errors.InvalidOrder,
                },
                'broad': {
                    'Invalid signature': errors.AuthenticationError,
                    'Invalid public key': errors.AuthenticationError,
                    'Verification failed': errors.AuthenticationError,
                    'Invalid message': errors.BadRequest, // expired or malformed signed message
                    'UNKNOWN': errors.ExchangeError,
                    'ACCOUNT_NOT_FOUND': errors.ExchangeError,
                    'BOOK_NOT_FOUND': errors.ExchangeError,
                    'INVALID_TICK_LEVEL': errors.InvalidOrder,
                    'INSUFFICIENT_BALANCE': errors.InsufficientFunds,
                    'ORDER_NOT_FOUND': errors.OrderNotFound,
                    'OVER_WITHDRAWAL': errors.InsufficientFunds,
                    'INVALID_LEVERAGE': errors.ExchangeError,
                    'CANNOT_UPDATE_MARGIN': errors.ExchangeError,
                    'POSITION_NOT_FOUND': errors.ExchangeError,
                    'POSITION_TPSL_LIMIT_EXCEEDED': errors.InvalidOrder,
                },
            },
            'precisionMode': number.TICK_SIZE,
            'commonCurrencies': {},
            'options': {
                'agentAddress': undefined,
                'apiKey': undefined,
                'builderCode': 'CCXT', // case sensitive
                'feeRate': '0.01', // default rate for builder fee approval 0.01%
                'builderFee': true,
                'batchOrdersMax': 10,
                'defaultType': 'swap',
                'defaultSlippage': '0.5',
                'expiryWindow': 5000,
                'maxCostHugeWithApiKey': 4,
                'marketHelperProps': [],
                'defaultMarginMode': 'cross',
                'builderSupportOperations': {
                    'create_market_order': true,
                    'create_limit_order': true,
                    'create_stop_order': true,
                    'set_position_tpsl': true,
                },
            },
            'features': {
                'default': {
                    'sandbox': true,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': {
                            'triggerPriceType': {
                                'last': false,
                                'mark': false,
                                'index': false,
                            },
                            'triggerPrice': true,
                            'type': true,
                            'price': true,
                        },
                        'timeInForce': {
                            'IOC': true,
                            'FOK': false,
                            'PO': true,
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
                    'createOrders': {
                        'max': 10,
                    },
                    'editOrder': {
                        'side': false,
                        'type': false,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 100,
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
                        'limit': 100,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': undefined,
                        'daysBackCanceled': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOHLCV': {
                        'limit': 3950,
                    },
                    'fetchLedger': {
                        'code': false,
                    },
                },
                'forPerps': {
                    'extends': 'default',
                    'createOrder': {
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': undefined,
                    },
                },
                'spot': undefined,
                'swap': {
                    'linear': {
                        'extends': 'forPerps',
                    },
                    'inverse': {
                        'extends': 'forPerps',
                    },
                },
                'future': {
                    'linear': {
                        'extends': 'forPerps',
                    },
                    'inverse': {
                        'extends': 'forPerps',
                    },
                },
            },
        });
    }
    async initializeClient() {
        try {
            await this.handleBuilderFeeApproval();
        }
        catch (e) {
            return false;
        }
        return true;
    }
    async handleBuilderFeeApproval() {
        if (this.isSandboxModeEnabled) { // At this stage, building codes are mostly only on the mainnet.
            return false;
        }
        const buildFee = this.safeBool(this.options, 'builderFee', true);
        if (!buildFee) {
            return false; // skip if builder fee is not enabled
        }
        const approvedBuilderFee = this.safeBool(this.options, 'approvedBuilderFee', false);
        if (approvedBuilderFee) {
            return true; // skip if builder fee is already approved
        }
        try {
            const builder = this.safeString(this.options, 'builderCode', 'CCXT'); // case sensitive
            const maxFeeRate = this.safeString(this.options, 'feeRate', '0.01');
            await this.approveBuilderCode(builder, maxFeeRate);
            this.options['approvedBuilderFee'] = true;
        }
        catch (e) {
            this.options['builderFee'] = false; // disable builder fee if an error occurs
        }
        return true;
    }
    /**
     * @method
     * @name pacifica#fetchMarkets
     * @description retrieves data on all markets for pacifica
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-market-info
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of [market structures](https://docs.ccxt.com/#/?id=market-structure)
     */
    async fetchMarkets(params = {}) {
        const response = await this.publicGetInfo(params); // meta
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "symbol": "BTC",
        //       "tick_size": "1",
        //       "min_tick": "0",
        //       "max_tick": "1000000",
        //       "lot_size": "0.00001",
        //       "max_leverage": 50,
        //       "isolated_only": false,
        //       "min_order_size": "10",
        //       "max_order_size": "5000000",
        //       "funding_rate": "0.0000125",
        //       "next_funding_rate": "0.0000125",
        //       "created_at": 1748881333944,
        //       "instrument_type": "perpetual",
        //       "base_asset": "BTC"
        //     },
        //     {
        //       "symbol": "SOL-USDC",
        //       "tick_size": "0.01",
        //       "min_tick": "0",
        //       "max_tick": "1000000",
        //       "lot_size": "0.001",
        //       "max_leverage": 1,
        //       "isolated_only": false,
        //       "min_order_size": "10",
        //       "max_order_size": "1000000",
        //       "funding_rate": "0",
        //       "next_funding_rate": "0",
        //       "created_at": 1776615970246,
        //       "instrument_type": "spot",
        //       "base_asset": "SOL"
        //     },
        //   ],
        //   "error": null,
        //   "code": null
        // }
        const markets = this.safeList(response, 'data', []);
        return this.parseMarkets(markets);
    }
    /**
     * @method
     * @name pacifica#fetchSwapMarkets
     * @description retrieves data on all swap markets for pacifica
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-market-info
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchSwapMarkets(params = {}) {
        const markets = await this.fetchMarkets(params);
        return this.filterBy(markets, 'type', 'swap');
    }
    parseMarket(market) {
        //     {
        //       "symbol": "BTC",
        //       "tick_size": "1",
        //       "min_tick": "0",
        //       "max_tick": "1000000",
        //       "lot_size": "0.00001",
        //       "max_leverage": 50,
        //       "isolated_only": false,
        //       "min_order_size": "10",
        //       "max_order_size": "5000000",
        //       "funding_rate": "0.0000125",
        //       "next_funding_rate": "0.0000125",
        //       "created_at": 1748881333944,
        //       "instrument_type": "perpetual",
        //       "base_asset": "BTC"
        //     },
        //     {
        //       "symbol": "SOL-USDC",
        //       "tick_size": "0.01",
        //       "min_tick": "0",
        //       "max_tick": "1000000",
        //       "lot_size": "0.001",
        //       "max_leverage": 1,
        //       "isolated_only": false,
        //       "min_order_size": "10",
        //       "max_order_size": "1000000",
        //       "funding_rate": "0",
        //       "next_funding_rate": "0",
        //       "created_at": 1776615970246,
        //       "instrument_type": "spot",
        //       "base_asset": "SOL"
        //     },
        const id = this.safeString(market, 'symbol');
        const baseId = this.safeString(market, 'base_asset', id);
        const instrumentType = this.safeString(market, 'instrument_type');
        const isSpot = (instrumentType === 'spot');
        const isSwap = !isSpot;
        let quoteId = 'USDC';
        let settleId = undefined;
        let type = 'spot';
        let linear = undefined;
        let inverse = undefined;
        let contractSize = undefined;
        let minLeverage = undefined;
        let maxLeverage = undefined;
        let crossMargin = undefined;
        let isolatedMargin = undefined;
        if (id === undefined) {
            throw new errors.ExchangeError(this.id + ' parseMarket() missing id');
        }
        if (isSpot) {
            const idParts = id.split('-');
            quoteId = this.safeString(idParts, 1, quoteId);
        }
        const isolatedOnly = this.safeBool(market, 'isolated_only', false);
        if (isSwap) {
            settleId = quoteId;
            type = 'swap';
            linear = true;
            inverse = false;
            contractSize = this.parseNumber('1');
            minLeverage = 1;
            maxLeverage = this.safeInteger(market, 'max_leverage');
            crossMargin = !isolatedOnly;
            isolatedMargin = true;
        }
        const base = this.safeCurrencyCode(baseId);
        const quote = this.safeCurrencyCode(quoteId);
        if ((base === undefined) || (quote === undefined)) {
            return undefined;
        }
        const settle = this.safeCurrencyCode(settleId);
        let symbol = base + '/' + quote;
        if (isSwap) {
            symbol = base + '/' + quote + ':' + quote;
        }
        const fees = this.safeDict(this.fees, type, {});
        const taker = this.safeNumber(fees, 'taker');
        const maker = this.safeNumber(fees, 'maker');
        const amountPrecision = this.safeNumber(market, 'lot_size');
        const pricePrecision = this.safeNumber(market, 'tick_size');
        const active = true; // there is no non-active markets comes from endpoint market info
        return this.safeMarketStructure({
            'id': id,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': settleId,
            'type': type,
            'spot': isSpot,
            'margin': false,
            'swap': isSwap,
            'future': false,
            'option': false,
            'active': active,
            'contract': isSwap,
            'linear': linear,
            'inverse': inverse,
            'taker': taker,
            'maker': maker,
            'contractSize': contractSize,
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': amountPrecision,
                'price': pricePrecision,
            },
            'limits': {
                'leverage': {
                    'min': minLeverage,
                    'max': maxLeverage,
                },
                'amount': {
                    'min': undefined,
                    'max': undefined,
                },
                'price': {
                    'min': this.safeNumber(market, 'min_tick'),
                    'max': this.safeNumber(market, 'max_tick'),
                },
                'cost': {
                    'min': this.safeNumber(market, 'min_order_size'),
                    'max': this.safeNumber(market, 'max_order_size'),
                },
            },
            'created': this.safeInteger(market, 'created_at'),
            'marginModes': {
                'cross': crossMargin,
                'isolated': isolatedMargin,
            },
            'info': market,
        });
    }
    /**
     * @method
     * @name pacifica#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-info
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    async fetchBalance(params = {}) {
        const [userAccount, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchBalance', params);
        const request = {
            'account': userAccount,
        };
        const response = await this.publicGetAccount(this.extend(request, paramsOriginAndSingleAddress));
        // {
        //   "success": true,
        //   "data": {
        //     "balance": "4970.000323",           // USDC cash (perp collateral)
        //     "fee_level": 0,
        //     "maker_fee": "0.00015",
        //     "taker_fee": "0.0004",
        //     "account_equity": "5478.140323",     // balance + spot_market_value
        //     "cross_account_equity": "5376.512323",
        //     "spot_market_value": "508.14",
        //     "spot_collateral": "406.512",
        //     "available_to_spend": "5376.512323",
        //     "available_to_withdraw": "5376.512323",
        //     "pending_balance": "0",
        //     "pending_interest": "0",
        //     "total_margin_used": "0",
        //     "cross_mmr": "0",
        //     "positions_count": 0,
        //     "orders_count": 0,
        //     "stop_orders_count": 0,
        //     "spot_balances": [
        //       {
        //         "symbol": "SOL",
        //         "amount": "5",
        //         "available_to_withdraw": "5",
        //         "pending_balance": "0",
        //         "daily_withdraw_amount_usd": "0",
        //         "effective_daily_deposit_limit_usd": "50000",
        //         "effective_daily_withdraw_limit_usd": "250000"
        //       }
        //     ],
        //     "updated_at": 1789394568220
        //   },
        //   "error": null,
        //   "code": null
        // }
        const data = this.safeDict(response, 'data', {});
        const result = {
            'info': data,
        };
        const usdcAccount = this.account();
        usdcAccount['total'] = this.safeString(data, 'balance');
        usdcAccount['used'] = this.safeString(data, 'total_margin_used');
        result['USDC'] = usdcAccount;
        const spotBalances = this.safeList(data, 'spot_balances', []);
        for (let i = 0; i < spotBalances.length; i++) {
            const balance = this.safeDict(spotBalances, i);
            const currencyId = this.safeString(balance, 'symbol');
            const code = this.safeCurrencyCode(currencyId);
            const account = this.account();
            account['total'] = this.safeString(balance, 'amount');
            account['free'] = this.safeString(balance, 'available_to_withdraw');
            // skip a spot USDC entry so it can't clobber the perp-collateral account above
            if ((code !== undefined) && !(code in result)) {
                result[code] = account;
            }
        }
        const timestamp = this.safeInteger(data, 'updated_at');
        result['timestamp'] = timestamp;
        result['datetime'] = this.iso8601(timestamp);
        return this.safeBalance(result);
    }
    /**
     * @method
     * @name pacifica#fetchLeverage
     * @description fetch the set leverage for a market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-settings
     * @param {string} symbol  unified symbol of the market
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    async fetchLeverage(symbol, params = {}) {
        await this.loadAccountSettings();
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const [userAccount, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchLeverage', params);
        let settings = undefined;
        if (userAccount === this.walletAddress) {
            settings = this.handleOption('fetchLeverage', 'settings');
        }
        else {
            const request = {
                'account': userAccount,
            };
            settings = await this.fetchAccountSettings(this.extend(request, paramsOriginAndSingleAddress));
        }
        const setting = this.safeDict(settings, symbol);
        if (setting === undefined) {
            // NOTE: Upon account creation, all markets have margin settings default to cross margin and leverage default to max.
            // When querying this endpoint, all markets with default margin and leverage settings on this account will return blank.
            return this.parseLeverageFromMarket(market);
        }
        else {
            return this.parseLeverageFromSetting(symbol, setting);
        }
    }
    parseLeverageFromSetting(symbol, setting) {
        // {
        //   "WLFI/USDC:USDC": {
        //       "symbol": "WLFI",
        //       "isolated": false,
        //       "leverage": 5,
        //       "created_at": 1758085929703,
        //       "updated_at": 1758086074002
        //    },
        // }
        const isIsolated = this.safeBool(setting, 'isolated', false);
        const leverage = this.safeInteger(setting, 'leverage');
        let marginMode = 'cross';
        if (isIsolated) {
            marginMode = 'isolated';
        }
        return {
            'info': setting,
            'symbol': symbol,
            'marginMode': marginMode,
            'longLeverage': leverage,
            'shortLeverage': leverage,
        };
    }
    parseLeverageFromMarket(market) {
        const marketLimits = this.safeDict(market, 'limits', {});
        const leverageLimits = this.safeDict(marketLimits, 'leverage', {});
        return {
            'info': market,
            'symbol': this.safeString(market, 'symbol'),
            'marginMode': this.handleOption('fetchLeverage', 'defaultMarginMode', 'cross'),
            'longLeverage': this.safeInteger(leverageLimits, 'max'),
            'shortLeverage': this.safeInteger(leverageLimits, 'max'),
        };
    }
    /**
     * @method
     * @name pacifica#fetchAccountSettings
     * @description fetch account's market settings. Settings are cached for walletAddress. To refresh the cache, call loadAccountSettings with refresh=true
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-settings
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} Dict repacked from list by symbol key
     */
    async fetchAccountSettings(params = {}) {
        const [userAccount, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchAccountSettings', params);
        const request = {
            'account': userAccount,
        };
        const response = await this.publicGetAccountSettings(this.extend(request, paramsOriginAndSingleAddress));
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "symbol": "WLFI",
        //       "isolated": false,
        //       "leverage": 5,
        //       "created_at": 1758085929703,
        //       "updated_at": 1758086074002
        //     }
        //   ],
        //   "error": null,
        //   "code": null
        // }
        const settings = this.safeList(response, 'data', []);
        return this.parseAccountSettings(settings);
    }
    async loadAccountSettings(refresh = false, params = {}) {
        let settings = this.handleOption('loadAccountSettings', 'settings');
        if ((settings === undefined) || (refresh)) {
            this.options['settings'] = this.createSafeDictionary();
            settings = await this.fetchAccountSettings(params);
            this.options['settings'] = settings;
        }
    }
    parseAccountSettings(settings) {
        const settingsLen = settings.length;
        if (settingsLen === 0) {
            return {};
        }
        const settingsBySymbol = {};
        for (let i = 0; i < settingsLen; i++) {
            const setting = settings[i];
            const marketId = this.safeString(setting, 'symbol');
            const market = this.safeMarket(marketId);
            const symbol = this.safeString(market, 'symbol', '');
            settingsBySymbol[symbol] = setting;
        }
        return settingsBySymbol;
    }
    /**
     * @method
     * @name pacifica#fetchMarginMode
     * @description fetches the margin mode of the trading pair
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-settings
     * @param {string} symbol unified symbol of the market to fetch the margin mode for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} a [margin mode structure]{@link https://docs.ccxt.com/?id=margin-mode-structure}
     */
    async fetchMarginMode(symbol, params = {}) {
        await this.loadAccountSettings();
        const [userAccount, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchMarginMode', params);
        let settings = undefined;
        if (userAccount === this.walletAddress) {
            settings = this.handleOption('fetchMarginMode', 'settings');
        }
        else {
            const request = {
                'account': userAccount,
            };
            settings = await this.fetchAccountSettings(this.extend(request, paramsOriginAndSingleAddress));
        }
        // {
        //   "WLFI/USDC:USDC": {
        //       "symbol": "WLFI",
        //       "isolated": false,
        //       "leverage": 5,
        //       "created_at": 1758085929703,
        //       "updated_at": 1758086074002
        //    },
        // }
        const setting = this.safeDict(settings, symbol);
        if (setting === undefined) {
            // NOTE: Upon account creation, all markets have margin settings default to cross margin and leverage default to max.
            // When querying this endpoint, all markets with default margin and leverage settings on this account will return blank.
            return {
                'symbol': symbol,
                'marginMode': this.handleOption('fetchMarginMode', 'defaultMarginMode', 'cross'),
            };
        }
        else {
            return this.parseMarginModeFromSetting(symbol, setting);
        }
    }
    parseMarginModeFromSetting(symbol, setting) {
        // {
        //       "symbol": "WLFI",
        //       "isolated": false,
        //       "leverage": 5,
        //       "created_at": 1758085929703,
        //       "updated_at": 1758086074002
        //
        // }
        const isIsolated = this.safeBool(setting, 'isolated', false);
        let marginMode = 'cross';
        if (isIsolated) {
            marginMode = 'isolated';
        }
        return {
            'symbol': symbol,
            'marginMode': marginMode,
            'info': setting,
        };
    }
    /**
     * @method
     * @name pacifica#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-orderbook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.aggLevel] aggregation level for price grouping. Defaults to 1. Can be 1, 10, 100, 1000, 10000
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async fetchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const [aggLevel, paramsAggLevel] = this.handleOptionIntegerAndParams(params, 'fetchOrderBook', 'aggLevel', 1);
        const request = {
            'symbol': market['id'],
            'agg_level': aggLevel,
        };
        const response = await this.publicGetBook(this.extend(request, paramsAggLevel));
        // {
        //   "success": true,
        //   "data": {
        //     "s": "BTC",
        //     "l": [
        //       [
        //         {
        //           "p": "106504",
        //           "a": "0.26203",
        //           "n": 1
        //         },
        //         {
        //           "p": "106498",
        //           "a": "0.29281",
        //           "n": 1
        //         }
        //       ],
        //       [
        //         {
        //           "p": "106559",
        //           "a": "0.26802",
        //           "n": 1
        //         },
        //         {
        //           "p": "106564",
        //           "a": "0.3002",
        //           "n": 1
        //         },
        //       ]
        //     ],
        //     "t": 1751370536325
        //   },
        //   "error": null,
        //   "code": null
        // }
        const data = this.safeDict(response, 'data', {});
        const levels = this.safeList(data, 'l', []);
        const result = {
            'bids': this.safeList(levels, 0, []),
            'asks': this.safeList(levels, 1, []),
        };
        const timestamp = this.safeInteger(data, 't');
        return this.parseOrderBook(result, this.safeSymbol(undefined, market), timestamp, 'bids', 'asks', 'p', 'a');
    }
    /**
     * @method
     * @name pacifica#fetchFundingRates
     * @description retrieves data on all swap markets for pacifica
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-prices
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchFundingRates(symbols = undefined, params = {}) {
        const response = await this.publicGetInfoPrices(params);
        //
        //  {
        //     "success": true,
        //     "data": [
        //         {
        //         "funding": "0.00010529",
        //         "mark": "1.084819",
        //         "mid": "1.08615",
        //         "next_funding": "0.00011096",
        //         "open_interest": "3634796",
        //         "oracle": "1.084524",
        //         "symbol": "XPL",
        //         "timestamp": 1759222967974,
        //         "volume_24h": "20896698.0672",
        //         "yesterday_price": "1.3412"
        //         }
        //     ],
        //     "error": null,
        //     "code": null
        //   }
        //
        const result = this.safeList(response, 'data', []);
        return this.parseFundingRates(result, symbols);
    }
    parseFundingRate(info, market = undefined) {
        //
        //      {
        //         "funding": "0.00010529",
        //         "mark": "1.084819",
        //         "mid": "1.08615",
        //         "next_funding": "0.00011096",
        //         "open_interest": "3634796",
        //         "oracle": "1.084524",
        //         "symbol": "XPL",
        //         "timestamp": 1759222967974,
        //         "volume_24h": "20896698.0672",
        //         "yesterday_price": "1.3412"
        //       }
        //
        const marketId = this.safeString(info, 'symbol');
        const marketResolved = this.safeMarket(marketId, market);
        const symbol = this.safeString(marketResolved, 'symbol');
        const funding = this.safeNumber(info, 'funding');
        const markPx = this.safeNumber(info, 'mark');
        const oraclePx = this.safeNumber(info, 'oracle');
        const nextFundingRate = this.safeNumber(info, 'next_funding');
        const timestamp = this.safeInteger(info, 'timestamp');
        const currentHour = this.parseToInt(this.milliseconds() / 60 / 60 / 1000);
        const fundingTimestamp = (currentHour + 1) * 60 * 60 * 1000;
        return {
            'info': info,
            'symbol': symbol,
            'markPrice': markPx,
            'indexPrice': oraclePx,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'fundingRate': funding,
            'fundingTimestamp': fundingTimestamp,
            'fundingDatetime': this.iso8601(fundingTimestamp),
            'nextFundingRate': nextFundingRate,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': '1h',
        };
    }
    /**
     * @method
     * @name pacifica#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-candle-data
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents, support '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '8h', '12h', '1d', '1w', '1M'
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch. 'limit' is priority
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    async fetchOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        const defaultMaxLimit = 3950; // 4000 by docs, but in fact >~3960 returns error
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchOHLCV', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic('fetchOHLCV', symbol, since, limit, timeframe, paramsPaginate, defaultMaxLimit);
        }
        const limitValue = (limit === undefined) ? defaultMaxLimit : limit;
        const tf = this.safeString(this.timeframes, timeframe, timeframe);
        const nowMs = this.milliseconds();
        const duration = this.parseTimeframe(tf) * 1000;
        const request = {
            'symbol': market['id'],
            'interval': tf,
        };
        const [requestUntil, paramsUntil] = this.handleUntilOption('end_time', request, paramsPaginate);
        const untilEnd = this.safeInteger(requestUntil, 'end_time');
        let startTime = this.parseToInt(nowMs - limitValue * duration);
        if (untilEnd !== undefined) {
            startTime = this.parseToInt(untilEnd - limitValue * duration);
        }
        if (since !== undefined) {
            startTime = this.parseToInt(since);
        }
        if (untilEnd === undefined) {
            const windowEnd = this.parseToInt(this.sum(startTime - 1, limitValue * duration));
            const until = (windowEnd > nowMs) ? nowMs : windowEnd;
            requestUntil['end_time'] = until;
        }
        requestUntil['start_time'] = startTime;
        const response = await this.publicGetKline(this.extend(requestUntil, paramsUntil));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "t": 1748954160000,
        //       "T": 1748954220000,
        //       "s": "BTC",
        //       "i": "1m",
        //       "o": "105376",
        //       "c": "105376",
        //       "h": "105376",
        //       "l": "105376",
        //       "v": "0.00022",
        //       "n": 2
        //     }
        //   ],
        //   "error": null,
        //   "code": null
        // }
        //
        const candles = this.safeList(response, 'data', []);
        return this.parseOHLCVs(candles, market, timeframe, since, limit);
    }
    parseOHLCV(ohlcv, market = undefined) {
        //
        //     {
        //       "t": 1748954160000,
        //       "T": 1748954220000,
        //       "s": "BTC",
        //       "i": "1m",
        //       "o": "105376",
        //       "c": "105376",
        //       "h": "105376",
        //       "l": "105376",
        //       "v": "0.00022",
        //       "n": 2
        //     }
        //
        return [
            this.safeInteger(ohlcv, 't'),
            this.safeNumber(ohlcv, 'o'),
            this.safeNumber(ohlcv, 'h'),
            this.safeNumber(ohlcv, 'l'),
            this.safeNumber(ohlcv, 'c'),
            this.safeNumber(ohlcv, 'v'),
        ];
    }
    /**
     * @method
     * @name pacifica#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-recent-trades
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async fetchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'symbol': market['id'],
        };
        const response = await this.publicGetTrades(this.extend(request, params));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "event_type": "fulfill_taker",
        //       "price": "104721",
        //       "amount": "0.0001",
        //       "side": "close_long",
        //       "cause": "normal",
        //       "created_at": 1765006315306
        //     }
        //   ],
        //   "error": null,
        //   "code": null,
        //   "last_order_id": 1557404170
        // }
        //
        const recentTrades = this.safeList(response, 'data', []);
        return this.parseTrades(recentTrades, market, since, limit);
    }
    /**
     * @method
     * @name pacifica#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-trade-history
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest trade
     * @param {string} [params.account] will default to walletAddress if not provided
     * @param {string} [params.cursor] pagination cursor from prev request (manual use)
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async fetchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchMyTrades', 'paginate', false);
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchMyTrades', paramsPaginate);
        const defaultLimit = 100; // Default max limit
        if (paginate) {
            return await this.fetchPaginatedCallCursor('fetchMyTrades', symbol, since, limit, paramsOriginAndSingleAddress, 'next_cursor', 'cursor', undefined, defaultLimit);
        }
        const request = {};
        const [requestUntil, paramsUntil] = this.handleUntilOption('end_time', request, paramsOriginAndSingleAddress);
        requestUntil['account'] = userAddress;
        if (symbol !== undefined) {
            requestUntil['symbol'] = this.safeString(market, 'id');
        }
        if (limit !== undefined) {
            requestUntil['limit'] = limit;
        }
        if (since !== undefined) {
            requestUntil['start_time'] = since;
        }
        const response = await this.publicGetTradesHistory(this.extend(requestUntil, paramsUntil));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "history_id": 19329801,
        //       "order_id": 315293920,
        //       "client_order_id": "acf...",
        //       "symbol": "LDO",
        //       "amount": "0.1",
        //       "price": "1.1904",
        //       "entry_price": "1.176247",
        //       "fee": "0",
        //       "pnl": "-0.001415",
        //       "event_type": "fulfill_maker",
        //       "side": "close_short",
        //       "created_at": 1759215599188,
        //       "cause": "normal"
        //     },
        //     ...
        //   ],
        //   "next_cursor": "11111Z5RK", // not included to info!
        //   "has_more": true   // not included to info!
        // }
        //
        const data = this.addPaginationCursorToResult(response);
        return this.parseTrades(data, market, since, limit);
    }
    parseTrade(trade, market = undefined) {
        //
        // user trades:
        //     {
        //       "history_id": 19329801,
        //       "order_id": 315293920,
        //       "client_order_id": "acf...",
        //       "symbol": "LDO",
        //       "amount": "0.1",
        //       "price": "1.1904",
        //       "entry_price": "1.176247",
        //       "fee": "0",
        //       "pnl": "-0.001415",
        //       "event_type": "fulfill_maker",
        //       "side": "close_short",
        //       "created_at": 1759215599188,
        //       "cause": "normal"
        //     },
        // recent public trades:
        //     {
        //       "event_type": "fulfill_taker",
        //       "price": "104721",
        //       "amount": "0.0001",
        //       "side": "close_long",
        //       "cause": "normal",
        //       "created_at": 1765006315306
        //     }
        //
        const eventType = this.safeString(trade, 'event_type');
        const timestamp = this.safeInteger(trade, 'created_at');
        const price = this.safeString(trade, 'price');
        const amount = this.safeString(trade, 'amount');
        const marketId = this.safeString(trade, 'symbol');
        const marketResolved = this.safeMarket(marketId, market);
        const symbol = this.safeString(marketResolved, 'symbol');
        const id = this.safeString(trade, 'history_id');
        let side = this.safeString(trade, 'side');
        if (side === 'open_long') {
            side = 'buy';
        }
        else if (side === 'close_long') {
            side = 'sell';
        }
        else if (side === 'open_short') {
            side = 'sell';
        }
        else if (side === 'close_short') {
            side = 'buy';
        }
        const fee = this.safeString(trade, 'fee');
        const orderId = this.safeString(trade, 'order_id');
        let takerOrMaker = undefined;
        if (eventType !== undefined) {
            takerOrMaker = (eventType === 'fulfill_maker') ? 'maker' : 'taker';
        }
        // public trades have no orderId
        if (orderId === undefined) {
            takerOrMaker = undefined;
        }
        return this.safeTrade({
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'symbol': symbol,
            'id': id,
            'order': orderId,
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': {
                'cost': fee,
                'currency': 'USDC',
                'rate': undefined,
            },
        }, marketResolved);
    }
    /**
     * @method
     * @name pacifica#createOrder
     * @description create a trade order
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-limit-order
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-market-order
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-stop-order
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-position-tp-sl
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency. Not used for set tpsl order!
     * @param {float} [price] the price at which the order is to be fullfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.triggerPrice] The price a trigger order is triggered at
     * @param {float} [params.stopLossPrice] the price that a stop loss order is triggered at (optional provide stopLossCloid)
     * @param {float} [params.takeProfitPrice] the price that a take profit order is triggered at (optional provide takeProfitCloid)
     * @param {string} [params.timeInForce] "GTC", "IOC", or "PO" or "ALO" or "PO_TOB" (or "TOB" - PO by top of book)
     * @param {boolean} [params.reduceOnly] Ensures that the executed order does not flip the opened position.
     * @param {string} [params.slippage] the slippage for market orders in percent, defaults to options.defaultSlippage (0.5)
     * @param {string} [params.clientOrderId] client order id, (optional uuid v4 e.g.: f47ac10b-58cc-4372-a567-0e02b2c3d479)
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async createOrder(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        await this.initializeClient();
        const [request, operationType] = this.createOrderRequest(symbol, type, side, amount, price, params);
        const paramsOmitted = this.omit(params, [
            'reduceOnly', 'reduce_only', 'clientOrderId', 'stopLimitPrice', 'timeInForce', 'triggerPrice', 'stopLossCloid',
            'stopLossPrice', 'stopLossLimitPrice', 'takeProfitCloid', 'takeProfitPrice', 'takeProfitLimitPrice', 'expiryWindow',
            'slippage', 'slippage_percent',
        ]);
        let response = undefined;
        if (operationType === 'create_market_order') {
            response = await this.privatePostOrdersCreateMarket(this.extend(request, paramsOmitted));
        }
        else if (operationType === 'create_stop_order') {
            response = await this.privatePostOrdersStopCreate(this.extend(request, paramsOmitted));
        }
        else if (operationType === 'set_position_tpsl') {
            response = await this.privatePostPositionsTpsl(this.extend(request, paramsOmitted));
        }
        else { // create_order
            response = await this.privatePostOrdersCreate(this.extend(request, paramsOmitted));
        }
        //
        // {
        //   'success': true,
        //   'data': {
        //    "order_id": 12345
        //    },
        // }
        //
        const success = this.safeBool(response, 'success', false);
        let status = undefined;
        if (!success) {
            status = 'rejected';
        }
        else {
            status = 'open';
        }
        const order = this.safeDict(response, 'data', {});
        const orderId = this.safeString(order, 'order_id');
        return this.safeOrder({ 'id': orderId, 'status': status, 'info': response, 'symbol': symbol });
    }
    createOrderRequest(symbol, type, side, amount, price = undefined, params = {}) {
        if (type === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' requires a type argument');
        }
        if (side === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' requires a side argument');
        }
        /**
         * @method
         * @ignore
         * @name pacifica#createOrderRequest
         * @description create a trade order
         * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-limit-order
         * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-market-order
         * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-stop-order
         * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/create-position-tp-sl
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much of currency you want to trade in units of base currency
         * @param {float} [price] the price at which the order is to be fullfilled, in units of the quote currency, ignored in market orders, but can be used as limit_price of Trigger Order.
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {float} [params.triggerPrice] The price a trigger order is triggered at
         * @param {float} [params.stopLossPrice] the price that a stop loss order is triggered at (optional provide stopLossCloid)
         * @param {float} [params.takeProfitPrice] the price that a take profit order is triggered at (optional provide takeProfitCloid)
         * @param {string} [params.timeInForce] "GTC", "IOC", or "PO" or "ALO" or "PO_TOB" (or "TOB" - PO by top of book)
         * @param {boolean} [params.reduceOnly] Ensures that the executed order does not flip the opened position.
         * @param {string} [params.slippage] the slippage for market orders in percent, defaults to options.defaultSlippage (0.5)
         * @param {string} [params.clientOrderId] client order id, (optional uuid v4 e.g.: f47ac10b-58cc-4372-a567-0e02b2c3d479)
         * @param {int} [params.expiryWindow] time to live in milliseconds
         * @returns {object} an [order structure]
         */
        const market = this.market(symbol);
        const sigPayload = {
            'symbol': market['id'],
            'side': this.mapSide(side),
        };
        let operationType = 'create_order';
        const reduceOnly = this.safeBool2(params, 'reduceOnly', 'reduce_only', false);
        const orderType = type.toUpperCase();
        const triggerPrice = this.safeString(params, 'triggerPrice');
        const stopLossPrice = this.safeString(params, 'stopLossPrice');
        const takeProfitPrice = this.safeString(params, 'takeProfitPrice');
        const tifRaw = this.safeStringUpper(params, 'timeInForce');
        const isMarket = orderType === 'MARKET';
        const isTakeProfitOrder = (takeProfitPrice !== undefined);
        const isStopLossOrder = (stopLossPrice !== undefined);
        const isStopOrder = (triggerPrice !== undefined);
        const timeInForce = this.mapTimeInForce(tifRaw);
        if (isMarket) {
            operationType = 'create_market_order';
            sigPayload['reduce_only'] = reduceOnly;
            const defaultSlippage = this.handleOption('createOrder', 'defaultSlippage', '0.5');
            const slippage = this.safeString2(params, 'slippage', 'slippage_percent', defaultSlippage);
            sigPayload['slippage_percent'] = slippage;
        }
        else if ((isTakeProfitOrder || isStopLossOrder) && (price === undefined)) { // the tpsl endpoint does not accept a 'price' parameter
            operationType = 'set_position_tpsl';
        }
        else if (isStopOrder) {
            operationType = 'create_stop_order';
            sigPayload['reduce_only'] = reduceOnly;
            const stopClientOrderId = this.safeString(params, 'clientOrderId');
            const stopPayload = {
                'amount': this.amountToPrecision(symbol, amount),
                'stop_price': this.priceToPrecision(symbol, triggerPrice),
            };
            if (stopClientOrderId !== undefined) {
                stopPayload['client_order_id'] = stopClientOrderId;
            }
            if (price !== undefined) {
                stopPayload['limit_price'] = this.priceToPrecision(symbol, price);
            }
            sigPayload['stop_order'] = stopPayload;
        }
        else {
            operationType = 'create_order';
            sigPayload['reduce_only'] = reduceOnly;
            sigPayload['tif'] = timeInForce;
        }
        if (isTakeProfitOrder) {
            const tpPayload = {
                'stop_price': this.priceToPrecision(symbol, takeProfitPrice),
            };
            if (price !== undefined) {
                tpPayload['limit_price'] = this.priceToPrecision(symbol, price);
            }
            sigPayload['take_profit'] = tpPayload;
        }
        if (isStopLossOrder) {
            const slPayload = {
                'stop_price': this.priceToPrecision(symbol, stopLossPrice),
            };
            if (price !== undefined) {
                slPayload['limit_price'] = this.priceToPrecision(symbol, price);
            }
            sigPayload['stop_loss'] = slPayload;
        }
        if (price !== undefined && operationType === 'create_order') {
            sigPayload['price'] = this.priceToPrecision(symbol, price);
        }
        if (amount !== undefined && (operationType !== 'create_stop_order' && operationType !== 'set_position_tpsl')) {
            sigPayload['amount'] = this.amountToPrecision(symbol, amount);
        }
        const paramsClientOrderId = (operationType === 'create_stop_order') ? this.omit(params, ['clientOrderId']) : params;
        const clientOrderId = this.safeString(paramsClientOrderId, 'clientOrderId');
        if (clientOrderId !== undefined) {
            sigPayload['client_order_id'] = clientOrderId;
        }
        const request = this.postActionRequest(operationType, sigPayload, paramsClientOrderId);
        return [request, operationType];
    }
    batchOrdersRequest(actions) {
        //
        // [
        //     {
        //         "type":"Create",
        //         "data":{
        //             "account":"42trU9A5...",
        //             "signature":"5UpRZ14Q...",
        //             "timestamp":1749190500355,
        //             "expiry_window":5000,
        //             "symbol":"BTC",
        //             "price":"100000",
        //             "reduce_only":false,
        //             "amount":"0.1",
        //             "side":"bid",
        //             "tif":"GTC",
        //             "client_order_id":"57a5efb1-bb96-49a5-8bfd-f25d5f22bc7e"
        //         }
        //     },
        //     {
        //         "type":"Cancel",
        //         "data":{
        //             "account":"42trU9A5...",
        //             "signature":"4NDFHyTG...",
        //             "timestamp":1749190500355,
        //             "expiry_window":5000,
        //             "symbol":"BTC",
        //             "order_id":42069
        //         }
        //     }
        // ]
        //
        //  Create (Only Limit or Market, never stop order or tpsl order)
        //  Cancel (Only common (limit) orders)
        //
        const lenActions = actions.length;
        const maxLenOption = this.handleOption('batchOrdersRequest', 'batchOrdersMax');
        if (maxLenOption !== undefined) {
            const maxLen = this.parseToInt(maxLenOption);
            if (lenActions > maxLen) {
                throw new errors.ExchangeError(this.id + ' batchOrdersRequest() too many orders to create/cancel. Limit is ' + this.numberToString(maxLen));
            }
        }
        return {
            'actions': actions,
        };
    }
    createOrdersRequest(orders, params = {}) {
        const actions = [];
        const timestamp = this.milliseconds(); // unified sequence
        for (let i = 0; i < orders.length; i++) {
            const order = this.safeDict(orders, i);
            const symbol = this.safeString(order, 'symbol');
            const side = this.safeString(order, 'side');
            const price = this.safeString(order, 'price');
            const type = this.safeString(order, 'type', 'limit');
            const orderParams = this.extend(this.safeDict(order, 'params', {}), { 'timestamp': timestamp });
            const amount = this.safeString(order, 'amount');
            const amountNumber = this.parseNumber(amount);
            const priceNumber = this.parseNumber(price);
            if (type !== 'limit') {
                throw new errors.NotSupported(this.id + ' createOrders() supports only type = "limit"! Your value type=' + type);
            }
            const requestList = this.createOrderRequest(symbol, type, side, amountNumber, priceNumber, orderParams);
            const action = {
                'type': 'Create',
                'data': requestList[0],
            };
            actions.push(action);
        }
        return this.batchOrdersRequest(actions);
    }
    /**
     * @method
     * @name pacifica#createOrders
     * @description create a list of trade orders. It is supports only limit orders and have a random jitter ~100-300ms!
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/batch-order
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type (optional or 'limit'), side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async createOrders(orders, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        await this.initializeClient();
        const request = this.createOrdersRequest(orders);
        const response = await this.privatePostOrdersBatch(this.extend(request, params));
        // {
        //   "success": true,
        //   "data": {
        //     "results": [
        //       {
        //         "success": true,
        //         "order_id": 470506,
        //         "error": null
        //       },
        //       {
        //         "success": true,
        //       }
        //     ]
        //   },
        //     "error": null,
        //     "code": null
        // }
        //
        const data = this.safeDict(response, 'data', {});
        const results = this.safeList(data, 'results', []);
        const ordersToReturn = [];
        for (let i = 0; i < results.length; i++) {
            const order = results[i];
            const error = this.safeString(order, 'error');
            const success = this.safeBool(order, 'success', false);
            let status = undefined;
            if ((error !== undefined) || (!success)) {
                status = 'rejected';
            }
            else {
                status = 'open';
            }
            const orderId = this.safeString(order, 'order_id');
            ordersToReturn.push(this.safeOrder({ 'info': order, 'id': orderId, 'status': status }));
        }
        return ordersToReturn;
    }
    /**
     * @method
     * @name pacifica#cancelOrders
     * @description cancel multiple orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/batch-order
     * @param {string[]} ids order ids. An ids list is always required (can be empty). Both ids and clientOrderIds can be passed simultaneously.
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string|string[]} [params.clientOrderIds] client order ids, (optional uuid v4 e.g.: f47ac10b-58cc-4372-a567-0e02b2c3d479)
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrders(ids, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        await this.initializeClient();
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' cancelOrders() requires a "symbol" argument!');
        }
        const request = this.cancelOrdersRequest(ids, symbol, params);
        const paramsOmitted = this.omit(params, ['expiryWindow', 'clientOrderIds']);
        const response = await this.privatePostOrdersBatch(this.extend(request, paramsOmitted));
        //
        // {
        //   "success": true,
        //   "data": {
        //     "results": [
        //       {
        //         "success": true,
        //         "order_id": 470506,
        //         "error": null
        //       },
        //       {
        //         "success": true,
        //       }
        //     ]
        //   },
        //     "error": null,
        //     "code": null
        // }
        //
        const data = this.safeDict(response, 'data', {});
        const results = this.safeList(data, 'results', []);
        const ordersToReturn = [];
        for (let i = 0; i < results.length; i++) {
            const order = results[i];
            const error = this.safeString(order, 'error');
            const success = this.safeBool(order, 'success', false);
            let status = undefined;
            if ((error !== undefined) || (!success)) {
                status = 'closed';
            }
            else {
                status = 'canceled';
            }
            ordersToReturn.push(this.safeOrder({ 'info': order, 'status': status, 'symbol': symbol }));
        }
        return ordersToReturn;
    }
    cancelOrdersRequest(ids, symbol = undefined, params = {}) {
        const actions = [];
        for (let i = 0; i < ids.length; i++) {
            const id = this.safeString(ids, i);
            const request = this.cancelOrderRequest(id, symbol, params);
            const action = {
                'type': 'Cancel',
                'data': request,
            };
            actions.push(action);
        }
        const clientOrderIds = this.safeList(params, 'clientOrderIds', []);
        const paramsOmitted = this.omit(params, 'clientOrderIds');
        for (let i = 0; i < clientOrderIds.length; i++) {
            const cloid = clientOrderIds[i];
            const cloidParams = {
                'clientOrderId': cloid,
            };
            const request = this.cancelOrderRequest(cloid, symbol, this.extend(cloidParams, paramsOmitted));
            const action = {
                'type': 'Cancel',
                'data': request,
            };
            actions.push(action);
        }
        return this.batchOrdersRequest(actions);
    }
    /**
     * @method
     * @name pacifica#cancelAllOrders
     * @description cancel all open orders in a market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/cancel-all-orders
     * @param {string} [symbol] (optional) unified market symbol of the market to cancel orders in.
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.excludeReduceOnly] whether to exclude reduce-only orders
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelAllOrders(symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        await this.initializeClient();
        const request = this.cancelAllOrdersRequest(symbol, params);
        const paramsOmitted = this.omit(params, ['excludeReduceOnly', 'expiryWindow']);
        const response = await this.privatePostOrdersCancelAll(this.extend(request, paramsOmitted));
        //
        // {
        //   success: true,
        //   data: {
        //     "cancelled_count": 5,
        //   },
        //   code: null,
        //   error: null
        // }
        //
        return [
            this.safeOrder({
                'info': response,
            }),
        ];
    }
    cancelAllOrdersRequest(symbol, params = {}) {
        const operationType = 'cancel_all_orders';
        const sigPayload = {};
        const excludeReduceOnly = this.safeBool(params, 'excludeReduceOnly', false);
        sigPayload['exclude_reduce_only'] = excludeReduceOnly;
        if (symbol !== undefined) {
            const market = this.market(symbol);
            sigPayload['all_symbols'] = false;
            sigPayload['symbol'] = market['id'];
        }
        else {
            sigPayload['all_symbols'] = true;
        }
        const request = this.postActionRequest(operationType, sigPayload, params);
        return request;
    }
    /**
     * @method
     * @name pacifica#cancelOrder
     * @description cancels an open order
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/cancel-stop-order#response
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/cancel-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stop] necessary if this is to cancel a stop order.
     * @param {string} [params.clientOrderId] client order id, (optional uuid v4 e.g.: f47ac10b-58cc-4372-a567-0e02b2c3d479)
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrder(id, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        await this.initializeClient();
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' cancelOrder() requires a symbol argument');
        }
        const request = this.cancelOrderRequest(id, symbol, params);
        const isStopOrder = this.safeBool2(params, 'trigger', 'stop', false);
        const paramsOmitted = this.omit(params, ['expiryWindow', 'trigger', 'stop', 'clientOrderId']);
        let response = undefined;
        if (isStopOrder) {
            response = await this.privatePostOrdersStopCancel(this.extend(request, paramsOmitted));
        }
        else {
            response = await this.privatePostOrdersCancel(this.extend(request, paramsOmitted));
        }
        //
        // response:
        // {
        //   "success": true,
        //   "data": null
        // }
        //
        const success = this.safeBool(response, 'success', false);
        let status = 'closed';
        if (success) {
            status = 'canceled';
        }
        return this.safeOrder({ 'id': id, 'status': status, 'info': response, 'symbol': symbol });
    }
    cancelOrderRequest(id, symbol = undefined, params = {}) {
        const market = this.market(symbol);
        const isStopOrder = this.safeBool2(params, 'trigger', 'stop', false);
        let operationType = 'cancel_order';
        if (isStopOrder) {
            operationType = 'cancel_stop_order';
        }
        const clientOrderId = this.safeString(params, 'clientOrderId');
        const sigPayload = {
            'symbol': market['id'],
        };
        if (clientOrderId !== undefined) {
            sigPayload['client_order_id'] = clientOrderId;
        }
        else {
            sigPayload['order_id'] = this.parseToInt(id);
        }
        const request = this.postActionRequest(operationType, sigPayload, params);
        return request;
    }
    /**
     * @method
     * @name pacifica#editOrder
     * @description edit a trade order
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/edit-order
     * @param {string} id edit order id
     * @param {string} symbol unified symbol of the market to edit an order in
     * @param {string} type 'market' or 'limit' WARN is not usable!
     * @param {string} side 'buy' or 'sell' WARN is not usable!
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} price the price at which the order is to be fulfilled, in units of the quote currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] client order id, (optional uuid v4 e.g.: f47ac10b-58cc-4372-a567-0e02b2c3d479)
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async editOrder(id, symbol, type, side, amount = undefined, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        await this.initializeClient();
        const market = this.market(symbol);
        const request = this.editOrderRequest(id, symbol, type, side, amount, price, market, params);
        const paramsOmitted = this.omit(params, ['expiryWindow', 'clientOrderId']);
        const response = await this.privatePostOrdersEdit(this.extend(request, paramsOmitted));
        //
        // {
        //     'data': {
        //         "order_id": 123498765
        //     }
        // }
        //
        const data = this.safeDict(response, 'data', {});
        const orderId = this.safeString(data, 'order_id');
        return this.safeOrder({ 'id': orderId, 'info': response, 'symbol': symbol });
    }
    editOrderRequest(id, symbol, type, side, amount, price, market, params = {}) {
        if (side === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' requires a side argument');
        }
        if (amount === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' editOrder() requires an amount!');
        }
        if (price === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' editOrder() requires a price');
        }
        const operationType = 'edit_order';
        const clientOrderId = this.safeString(params, 'clientOrderId');
        const priceNormalized = this.priceToPrecision(symbol, price);
        const amountNormalized = this.amountToPrecision(symbol, amount);
        const sigPayload = {
            'symbol': this.safeString(market, 'id'),
            'price': priceNormalized,
            'amount': amountNormalized,
        };
        if ((clientOrderId === undefined) && (id === undefined)) {
            throw new errors.ArgumentsRequired('this.id' + 'editOrder() requires either "id" or "clientOrderId"');
        }
        if (clientOrderId !== undefined) {
            sigPayload['client_order_id'] = clientOrderId;
        }
        else {
            sigPayload['order_id'] = this.parseToInt(id);
        }
        const request = this.postActionRequest(operationType, sigPayload, params);
        return request;
    }
    /**
     * @method
     * @name pacifica#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-historical-funding
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure} to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.cursor] pagination cursor from prev request (manual use)
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    async fetchFundingRateHistory(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        const market = this.market(symbol);
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchFundingRateHistory', 'paginate', false);
        const defaultLimit = 100; // Default max limit
        if (paginate) {
            return await this.fetchPaginatedCallCursor('fetchFundingRateHistory', symbol, since, limit, paramsPaginate, 'next_cursor', 'cursor', undefined, defaultLimit);
        }
        const request = {
            'symbol': market['id'],
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.publicGetFundingRateHistory(this.extend(request, paramsPaginate));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "oracle_price": "117170.410304",
        //       "bid_impact_price": "117126",
        //       "ask_impact_price": "117142",
        //       "funding_rate": "0.0000125",
        //       "next_funding_rate": "0.0000125",
        //       "created_at": 1753806934249
        //     },
        //     ...
        //   ],
        //   "next_cursor": "11114Lz77",
        //   "has_more": true
        // }
        //
        const data = this.addPaginationCursorToResult(response);
        const result = [];
        for (let i = 0; i < data.length; i++) {
            const entry = data[i];
            const timestamp = this.safeInteger(entry, 'created_at');
            result.push({
                'info': entry,
                'symbol': market['symbol'],
                'fundingRate': this.safeNumber(entry, 'funding_rate'),
                'timestamp': timestamp,
                'datetime': this.iso8601(timestamp),
            });
        }
        const sorted = this.sortBy(result, 'timestamp');
        return this.filterBySinceLimit(sorted, since, limit, 'timestamp');
    }
    /**
     * @method
     * @name pacifica#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-prices
     * @param {string[]} [symbols] unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolsNormalized = this.marketSymbols(symbols);
        const response = await this.publicGetInfoPrices(params);
        //
        //  {
        //   "success": true,
        //   "data": [
        //     {
        //       "funding": "0.00010529",
        //       "mark": "1.084819",
        //       "mid": "1.08615",
        //       "next_funding": "0.00011096",
        //       "open_interest": "3634796",
        //       "oracle": "1.084524",
        //       "symbol": "XPL",
        //       "timestamp": 1759222967974,
        //       "volume_24h": "20896698.0672",
        //       "yesterday_price": "1.3412"
        //     }
        //   ],
        //   "error": null,
        //   "code": null
        // }
        //
        const data = this.safeList(response, 'data', []);
        const result = {};
        for (let i = 0; i < data.length; i++) {
            const info = data[i];
            const ticker = this.parseTicker(info);
            const symbol = this.safeString(ticker, 'symbol');
            if (symbol !== undefined) {
                result[symbol] = ticker;
            }
        }
        return this.filterByArrayTickers(result, 'symbol', symbolsNormalized);
    }
    parseTicker(ticker, market = undefined) {
        //
        //     {
        //       "funding": "0.00010529",
        //       "mark": "1.084819",
        //       "mid": "1.08615",
        //       "next_funding": "0.00011096",
        //       "open_interest": "3634796",
        //       "oracle": "1.084524",
        //       "symbol": "XPL",
        //       "timestamp": 1759222967974,
        //       "volume_24h": "20896698.0672",
        //       "yesterday_price": "1.3412"
        //     }
        //
        const marketId = this.safeString(ticker, 'symbol');
        const marketResolved = this.safeMarket(marketId, market);
        const symbol = this.safeString(marketResolved, 'symbol');
        const timestamp = this.safeInteger(ticker, 'timestamp');
        return this.safeTicker({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'previousClose': this.safeNumber(ticker, 'yesterday_price'),
            'close': this.safeNumber(ticker, 'mid'),
            'bid': undefined,
            'ask': undefined,
            'quoteVolume': this.safeNumber(ticker, 'volume_24h'),
            'info': ticker,
        }, marketResolved);
    }
    /**
     * @method
     * @name pacifica#fetchClosedOrders
     * @description fetch all unfilled currently closed orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/get-order-history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchClosedOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const orders = await this.fetchOrders(symbol, undefined, undefined, params); // don't filter here because we don't want to catch open orders
        const closedOrders = this.filterByArray(orders, 'status', ['closed'], false);
        return this.filterBySymbolSinceLimit(closedOrders, symbol, since, limit);
    }
    /**
     * @method
     * @name pacifica#fetchCanceledOrders
     * @description fetch all canceled orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/get-order-history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchCanceledOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const orders = await this.fetchOrders(symbol, undefined, undefined, params); // don't filter here because we don't want to catch open orders
        const closedOrders = this.filterByArray(orders, 'status', ['canceled'], false);
        return this.filterBySymbolSinceLimit(closedOrders, symbol, since, limit);
    }
    /**
     * @method
     * @name pacifica#fetchCanceledAndClosedOrders
     * @description fetch all closed and canceled orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/get-order-history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchCanceledAndClosedOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const orders = await this.fetchOrders(symbol, undefined, undefined, params); // don't filter here because we don't want to catch open orders
        const closedOrders = this.filterByArray(orders, 'status', ['canceled', 'closed', 'rejected'], false);
        return this.filterBySymbolSinceLimit(closedOrders, symbol, since, limit);
    }
    /**
     * @method
     * @name pacifica#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/get-open-orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOpenOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchOpenOrders', params);
        const request = {
            'account': userAddress,
        };
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const response = await this.publicGetOrders(this.extend(request, paramsOriginAndSingleAddress));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "order_id": 315979358,
        //       "client_order_id": "add9a4b5-c7f7-4124-b57f-86982d86d479",
        //       "symbol": "ASTER",
        //       "side": "ask",
        //       "price": "1.836",
        //       "initial_amount": "85.33",
        //       "filled_amount": "0",
        //       "cancelled_amount": "0",
        //       "stop_price": null,
        //       "order_type": "limit",
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "created_at": 1759224706737,
        //       "updated_at": 1759224706737
        //     }
        //   ],
        //   "error": null,
        //   "code": null,
        //   "last_order_id": 1557370337
        // }
        //
        const data = this.safeList(response, 'data', []);
        return this.parseOrders(data, market, since, limit);
    }
    /**
     * @method
     * @name pacifica#fetchOrders
     * @description fetch all orders
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/get-order-history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @param {string} [params.cursor] pagination cursor from prev request (manual use)
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchOrders', 'paginate', false);
        const defaultLimit = 100; // max default 100
        if (paginate) {
            return await this.fetchPaginatedCallCursor('fetchOrders', symbol, since, limit, paramsPaginate, 'next_cursor', 'cursor', undefined, defaultLimit);
        }
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchOrders', paramsPaginate);
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const request = {
            'account': userAddress,
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.publicGetOrdersHistory(this.extend(request, paramsOriginAndSingleAddress));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "order_id": 315992721,
        //       "client_order_id": "ade",
        //       "symbol": "XPL",
        //       "side": "ask",
        //       "initial_price": "1.0865",
        //       "average_filled_price": "0",
        //       "amount": "984",
        //       "filled_amount": "0",
        //       "order_status": "open",
        //       "order_type": "limit",
        //       "stop_price": null,
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "reason": null,
        //       "created_at": 1759224893638,
        //       "updated_at": 1759224893638
        //     },
        //     ...
        //   ],
        //   "next_cursor": "1111Hyd74",
        //   "has_more": true
        // }
        //
        const data = this.addPaginationCursorToResult(response);
        return this.parseOrders(data, market, since, limit);
    }
    addPaginationCursorToResult(response) {
        const data = this.safeList(response, 'data', []);
        const paginationCursor = this.safeString(response, 'next_cursor');
        const hasMore = this.safeBool(response, 'has_more', false);
        const dataLength = data.length;
        if (hasMore) {
            if ((paginationCursor !== undefined) && (dataLength > 0)) {
                data[0] = this.extend(data[0], { 'next_cursor': paginationCursor, 'has_more': hasMore });
            }
        }
        return data;
    }
    /**
     * @method
     * @name pacifica#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/orders/get-order-history-by-id
     * @param {string} id order id
     * @param {string} symbol (optional) unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOrder(id, symbol = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const request = {
            'order_id': id,
        };
        const response = await this.publicGetOrdersHistoryById(this.extend(request, params));
        //
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "history_id": 641452639,
        //       "order_id": 315992721,
        //       "client_order_id": "ade1aa6...",
        //       "symbol": "XPL",
        //       "side": "ask",
        //       "price": "1.0865",
        //       "initial_amount": "984",
        //       "filled_amount": "0",
        //       "cancelled_amount": "984",
        //       "event_type": "cancel",
        //       "order_type": "limit",
        //       "order_status": "cancelled",
        //       "stop_price": null,
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "created_at": 1759224895038
        //     },
        //     {
        //       "history_id": 641452513,
        //       "order_id": 315992721,
        //       "client_order_id": "ade1aa6...",
        //       "symbol": "XPL",
        //       "side": "ask",
        //       "price": "1.0865",
        //       "initial_amount": "984",
        //       "filled_amount": "0",
        //       "cancelled_amount": "0",
        //       "event_type": "make",
        //       "order_type": "limit",
        //       "order_status": "open",
        //       "stop_price": null,
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "created_at": 1759224893638
        //     }
        //   ],
        //   "error": null,
        //   "code": null
        // }
        //
        const data = this.safeList(response, 'data', []);
        // return last state, history_id is the per-event sequence, created_at can tie within a millisecond
        const sorted = this.sortBy(data, 'history_id', true);
        const lastIdx = sorted.length;
        if (lastIdx > 0) {
            return this.parseOrder(this.safeDict(sorted, 0, {}), market);
        }
        return this.parseOrder({}, market);
    }
    parseOrderStatus(status) {
        const statuses = {
            'open': 'open',
            'partially_filled': 'open',
            'filled': 'closed',
            'cancelled': 'canceled',
            'rejected': 'failed',
        };
        return this.safeString(statuses, status, status);
    }
    mapTimeInForce(tifRaw) {
        const tifMap = {
            'GTC': 'GTC',
            'IOC': 'IOC',
            'PO': 'ALO',
            'POST_ONLY': 'ALO',
            'PO_TOB': 'TOB',
            'TOB': 'TOB',
            'ALO': 'ALO',
        };
        if (tifRaw === undefined) {
            return 'GTC';
        }
        const tif = tifRaw.toUpperCase();
        return this.safeString(tifMap, tif, 'GTC');
    }
    mapSide(sideRaw) {
        const sideMap = {
            'sell': 'ask',
            'buy': 'bid',
        };
        return this.safeString(sideMap, sideRaw, sideRaw);
    }
    parseOrderType(status) {
        const statuses = {
            'stop_limit': 'limit',
            'stop_market': 'market',
            'take_profit_limit': 'limit',
            'stop_loss_limit': 'limit',
            'take_profit_market': 'market',
            'stop_loss_market': 'market',
        };
        return this.safeString(statuses, status, status);
    }
    parseOrder(order, market = undefined) {
        //
        // fetchOpenOrders
        //   [
        //     {
        //       "order_id": 315979358,
        //       "client_order_id": "add9a4b5-c7f7-4124-b57f-86982d86d479",
        //       "symbol": "ASTER",
        //       "side": "ask",
        //       "price": "1.836",
        //       "initial_amount": "85.33",
        //       "filled_amount": "0",
        //       "cancelled_amount": "0",
        //       "stop_price": null,
        //       "order_type": "limit",
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "created_at": 1759224706737,
        //       "updated_at": 1759224706737
        //     }
        //   ],
        //
        // fetchOrders
        //  [
        //     {
        //       "order_id": 315992721,
        //       "client_order_id": "ade",
        //       "symbol": "XPL",
        //       "side": "ask",
        //       "initial_price": "1.0865",
        //       "average_filled_price": "0",
        //       "amount": "984",
        //       "filled_amount": "0",
        //       "order_status": "open",
        //       "order_type": "limit",
        //       "stop_price": null,
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "reason": null,
        //       "created_at": 1759224893638,
        //       "updated_at": 1759224893638
        //     },
        //  ]
        //
        // fetchOrder
        //     {
        //       "history_id": 641452639,
        //       "order_id": 315992721,
        //       "client_order_id": "ade1aa6...",
        //       "symbol": "XPL",
        //       "side": "ask",
        //       "price": "1.0865",
        //       "initial_amount": "984",
        //       "filled_amount": "0",
        //       "cancelled_amount": "984",
        //       "event_type": "cancel",
        //       "order_type": "limit",
        //       "order_status": "cancelled",
        //       "stop_price": null,
        //       "stop_parent_order_id": null,
        //       "reduce_only": false,
        //       "created_at": 1759224895038
        //     }
        //
        // websocket watchOrders
        //     {
        //       "i": 1559665358,
        //       "I": null,
        //       "u": "BrZp5bidJ3WUvceSq7X78bhjTfZXeezzGvGEV4hAYKTa",
        //       "s": "BTC",
        //       "d": "bid",
        //       "p": "89501",
        //       "ip": "89501",
        //       "lp": "89501",
        //       "a": "0.00012",
        //       "f": "0.00012",
        //       "oe": "fulfill_limit",
        //       "os": "filled",
        //       "ot": "limit",
        //       "sp": null,
        //       "si": null,
        //       "r": false,
        //       "ct": 1765017049008,
        //       "ut": 1765017219639,
        //       "li": 1559696133
        //     }
        //
        const marketId = this.safeString2(order, 'symbol', 's');
        const marketResolved = this.safeMarket(marketId, market);
        const symbol = this.safeString(marketResolved, 'symbol');
        const timestamp = this.safeInteger2(order, 'created_at', 'ct');
        const status = this.safeString2(order, 'order_status', 'os', 'open'); // open if method is fetchOpenOrders
        let side = this.safeString(order, 'side', 'd');
        if (side !== undefined) {
            side = (side === 'bid') ? 'buy' : 'sell';
        }
        const totalAmount = this.safeString2(order, 'initial_amount', 'a');
        const filledAmount = this.safeString2(order, 'filled_amount', 'f');
        const remaining = Precise["default"].stringSub(totalAmount, filledAmount);
        let average = this.safeString2(order, 'average_filled_price', 'p');
        const eventType = this.safeString(order, 'event_type');
        const isFillEvent = this.inArray(eventType, ['fulfill_market', 'fulfill_limit']);
        if ((average === undefined) && isFillEvent) {
            average = this.safeString(order, 'price'); // on a matching event price is the fill price
        }
        return this.safeOrder({
            'info': order,
            'id': this.safeString2(order, 'order_id', 'i'),
            'clientOrderId': this.safeString2(order, 'client_order_id', 'I'),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.safeInteger2(order, 'updated_at', 'ut'),
            'symbol': symbol,
            'type': this.parseOrderType(this.safeStringLower2(order, 'order_type', 'ot')),
            'timeInForce': undefined,
            'postOnly': undefined,
            'reduceOnly': this.safeBool2(order, 'reduce_only', 'r'),
            'side': side,
            'price': this.safeString2(order, 'price', 'lp'),
            'triggerPrice': this.safeNumber2(order, 'stop_price', 'sp'),
            'amount': totalAmount,
            'cost': undefined,
            'average': average,
            'filled': filledAmount,
            'remaining': remaining,
            'status': this.parseOrderStatus(status),
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }
    /**
     * @method
     * @name pacifica#fetchPosition
     * @description fetch data on an open position
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-positions
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    async fetchPosition(symbol, params = {}) {
        const positions = await this.fetchPositions([symbol], params);
        return this.safeDict(positions, 0, {});
    }
    /**
     * @method
     * @name pacifica#fetchPositions
     * @description fetch all open positions
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    async fetchPositions(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchPositions', params);
        const symbolsNormalized = this.marketSymbols(symbols);
        const request = {
            'account': userAddress,
        };
        const response = await this.publicGetPositions(this.extend(request, paramsOriginAndSingleAddress));
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "symbol": "AAVE",
        //       "side": "ask",
        //       "amount": "223.72",
        //       "entry_price": "279.283134",
        //       "margin": "0", // only shown for isolated margin
        //       "funding": "13.159593",
        //       "isolated": false,
        //       "created_at": 1754928414996,
        //       "updated_at": 1759223365538
        //     }
        //   ],
        //   "error": null,
        //   "code": null,
        //   "last_order_id": 1557431179
        // }
        const data = this.safeList(response, 'data', []);
        const result = [];
        for (let i = 0; i < data.length; i++) {
            const parsedPosition = this.parsePosition(this.safeDict(data, i, {}), undefined);
            result.push(parsedPosition);
        }
        return this.filterByArrayPositions(result, 'symbol', symbolsNormalized);
    }
    parsePosition(position, market = undefined) {
        //
        //     {
        //       "symbol": "AAVE",
        //       "side": "ask",
        //       "amount": "223.72",
        //       "entry_price": "279.283134",
        //       "margin": "0", // only shown for isolated margin
        //       "funding": "13.159593",
        //       "isolated": false,
        //       "created_at": 1754928414996,
        //       "updated_at": 1759223365538
        //     }
        //
        const marketId = this.safeString(position, 'symbol');
        const marketResolved = this.safeMarket(marketId, market);
        const symbol = this.safeString(marketResolved, 'symbol');
        const margin = this.safeString(position, 'margin');
        const rawIsolated = this.safeBool(position, 'isolated');
        let isIsolated = (margin !== undefined) && (margin !== '0');
        if (rawIsolated !== undefined) {
            isIsolated = (rawIsolated === true);
        }
        const marginMode = isIsolated ? 'isolated' : 'cross';
        let side = this.safeString(position, 'side');
        if (side !== undefined) {
            side = (side === 'bid') ? 'long' : 'short';
        }
        const createdAt = this.safeInteger(position, 'created_at');
        return this.safePosition({
            'info': position,
            'id': undefined,
            'symbol': symbol,
            'timestamp': createdAt,
            'datetime': this.iso8601(createdAt),
            'isolated': isIsolated,
            'hedged': undefined,
            'side': side,
            'contracts': this.safeNumber(position, 'amount'),
            'contractSize': undefined,
            'entryPrice': this.safeNumber(position, 'entry_price'),
            'markPrice': undefined,
            'notional': undefined,
            'leverage': undefined,
            'collateral': this.safeNumber(position, 'margin'),
            'initialMargin': undefined,
            'maintenanceMargin': undefined,
            'initialMarginPercentage': undefined,
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': undefined,
            'liquidationPrice': this.safeNumber(position, 'liquidation_price'),
            'marginMode': marginMode,
            'percentage': undefined,
        });
    }
    /**
     * @method
     * @name pacifica#setMarginMode
     * @description set margin mode (symbol)
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/update-margin-mode
     * @param {string} marginMode margin mode must be either [isolated, cross]
     * @param {string} symbol unified market symbol of the market the position is held in, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} response from the exchange
     */
    async setMarginMode(marginMode, symbol = undefined, params = {}) {
        const operationType = 'update_margin_mode';
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' setMarginMode() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const isIsolated = (marginMode === 'isolated');
        const sigPayload = {
            'symbol': market['id'],
            'is_isolated': isIsolated,
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        const response = await this.privatePostAccountMargin(request);
        // {
        //     "success": true
        // }
        return response;
    }
    /**
     * @method
     * @name pacifica#setLeverage
     * @description set the level of leverage for a market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/update-leverage
     * @param {float} leverage the rate of leverage
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} response from the exchange
     */
    async setLeverage(leverage, symbol = undefined, params = {}) {
        const operationType = 'update_leverage';
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' setLeverage() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const sigPayload = {
            'symbol': market['id'],
            'leverage': leverage,
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        const response = await this.privatePostAccountLeverage(request);
        // {
        //     "success": true
        // }
        return response;
    }
    /**
     * @method
     * @name pacifica#withdraw
     * @description make a withdrawal (only support native USDC)
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/request-withdrawal
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address validated but not sent, funds go to the account wallet
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async withdraw(code, amount, address, params = {}) {
        const operationType = 'withdraw';
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkAddress(address);
        const sigPayload = {
            'amount': this.numberToString(amount),
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        const paramsOmitted = this.omit(params, ['expiryWindow']);
        const response = await this.privatePostAccountWithdraw(this.extend(request, paramsOmitted));
        return { 'info': response };
    }
    /**
     * @method
     * @name pacifica#fetchTradingFee
     * @description fetch the trading fees for a market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-info
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} a [fee structure]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    async fetchTradingFee(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchTradingFee', params);
        const market = this.market(symbol);
        const request = {
            'account': userAddress,
        };
        const response = await this.publicGetAccount(this.extend(request, paramsOriginAndSingleAddress));
        // {
        //   "success": true,
        //   "data": {
        //     "balance": "2000.000000",
        //     "fee_level": 0,
        //     "maker_fee": "0.00015",
        //     "taker_fee": "0.0004",
        //     "account_equity": "2150.250000",
        //     "available_to_spend": "1800.750000",
        //     "available_to_withdraw": "1500.850000",
        //     "pending_balance": "0.000000",
        //     "total_margin_used": "349.500000",
        //     "cross_mmr": "420.690000",
        //     "positions_count": 2,
        //     "orders_count": 3,
        //     "stop_orders_count": 1,
        //     "updated_at": 1716200000000,
        //     "use_ltp_for_stop_orders": false
        //   },
        //   "error": null,
        //   "code": null
        // }
        const data = this.safeDict(response, 'data', {});
        return this.parseTradingFee(data, market);
    }
    /**
     * @method
     * @name pacifica#fetchTradingFees
     * @description fetch the trading fees for multiple markets, the account fee level applies to every market
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-info
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure} indexed by market symbols
     */
    async fetchTradingFees(params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchTradingFees', params);
        const request = {
            'account': userAddress,
        };
        const response = await this.publicGetAccount(this.extend(request, paramsOriginAndSingleAddress));
        const data = this.safeDict(response, 'data', {});
        const result = {};
        const symbols = this.symbols;
        for (let i = 0; i < symbols.length; i++) {
            const symbol = symbols[i];
            result[symbol] = this.parseTradingFee(data, this.market(symbol));
        }
        return result;
    }
    parseTradingFee(fee, market = undefined) {
        //
        //   {
        //     "balance": "2000.000000",
        //     "fee_level": 0,
        //     "maker_fee": "0.00015",
        //     "taker_fee": "0.0004",
        //     "account_equity": "2150.250000",
        //     "available_to_spend": "1800.750000",
        //     "available_to_withdraw": "1500.850000",
        //     "pending_balance": "0.000000",
        //     "total_margin_used": "349.500000",
        //     "cross_mmr": "420.690000",
        //     "positions_count": 2,
        //     "orders_count": 3,
        //     "stop_orders_count": 1,
        //     "updated_at": 1716200000000,
        //     "use_ltp_for_stop_orders": false
        //   }
        //
        //
        const symbol = this.safeSymbol(undefined, market);
        return {
            'info': fee,
            'symbol': symbol,
            'maker': this.safeNumber(fee, 'maker_fee'),
            'taker': this.safeNumber(fee, 'taker_fee'),
            'percentage': undefined,
            'tierBased': undefined,
        };
    }
    /**
     * @method
     * @name pacifica#fetchOpenInterests
     * @description Retrieves the open interest for a list of symbols
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-prices
     * @param {string[]} [symbols] Unified CCXT market symbol
     * @param {object} [params] exchange specific parameters
     * @returns {object} an open interest structure{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    async fetchOpenInterests(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolsNormalized = this.marketSymbols(symbols);
        const response = await this.publicGetInfoPrices(params);
        const data = this.safeList(response, 'data', []);
        return this.parseOpenInterests(data, symbolsNormalized);
    }
    /**
     * @method
     * @name pacifica#fetchOpenInterest
     * @description retrieves the open interest of a contract trading pair
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/markets/get-prices
     * @param {string} symbol unified CCXT market symbol
     * @param {object} [params] exchange specific parameters
     * @returns {object} an [open interest structure]{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    async fetchOpenInterest(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolValue = this.symbol(symbol);
        const ois = await this.fetchOpenInterests([symbolValue], params);
        const oi = this.safeDict(ois, symbolValue);
        if (oi === undefined) {
            throw new errors.BadSymbol(this.id + ' fetchOpenInterest() could not find open interest for ' + symbolValue);
        }
        return oi;
    }
    parseOpenInterest(interest, market = undefined) {
        //
        //     {
        //       "funding": "0.00010529",
        //       "mark": "1.084819",
        //       "mid": "1.08615",
        //       "next_funding": "0.00011096",
        //       "open_interest": "3634796",
        //       "oracle": "1.084524",
        //       "symbol": "XPL",
        //       "timestamp": 1759222967974,
        //       "volume_24h": "20896698.0672",
        //       "yesterday_price": "1.3412"
        //     }
        //
        const marketId = this.safeString(interest, 'symbol');
        const marketResolved = (marketId !== undefined) ? this.safeMarket(marketId, market) : market;
        let symbol = undefined;
        if (marketId !== undefined) {
            symbol = this.safeString(marketResolved, 'symbol');
        }
        let interestValue = undefined;
        const markPrice = this.safeString(interest, 'mark');
        const openInterest = this.safeString(interest, 'open_interest');
        if ((openInterest !== undefined) && (markPrice !== undefined)) {
            interestValue = Precise["default"].stringMul(openInterest, markPrice);
        }
        const timestamp = this.safeInteger(interest, 'timestamp');
        return this.safeOpenInterest({
            'symbol': this.safeSymbol(symbol),
            'openInterestAmount': this.parseNumber(openInterest),
            'openInterestValue': this.parseNumber(interestValue),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'info': interest,
        }, marketResolved);
    }
    /**
     * @method
     * @name pacifica#fetchLedger
     * @description fetch the history of changes, actions done by the user or operations that altered the balance of the user
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-balance-history
     * @param {string} [code] unified currency code
     * @param {int} [since] timestamp in ms of the earliest ledger entry
     * @param {int} [limit] max number of ledger entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @param {string} [params.cursor] pagination cursor from prev request (manual use)
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object} a [ledger structure]{@link https://docs.ccxt.com/?id=ledger-entry-structure}
     */
    async fetchLedger(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchLedger', 'paginate', false);
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchLedger', paramsPaginate);
        const defaultLimit = 100; // Default max limit
        if (paginate) {
            return await this.fetchPaginatedCallCursor('fetchLedger', code, since, limit, paramsOriginAndSingleAddress, 'next_cursor', 'cursor', undefined, defaultLimit);
        }
        const request = {
            'account': userAddress,
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.publicGetAccountBalanceHistory(this.extend(request, paramsOriginAndSingleAddress));
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "amount": "100.000000",
        //       "balance": "1200.000000",
        //       "pending_balance": "0.000000",
        //       "event_type": "deposit",
        //       "created_at": 1716200000000
        //     }
        //     ...
        //   ],
        //   "next_cursor": "11114Lz77",
        //   "has_more": true
        // }
        const data = this.addPaginationCursorToResult(response);
        return this.parseLedger(data, undefined, since, limit);
    }
    parseLedgerEntry(item, currency = undefined) {
        //
        //     {
        //       "amount": "100.000000",
        //       "balance": "1200.000000",
        //       "pending_balance": "0.000000",
        //       "event_type": "deposit",
        //       "created_at": 1716200000000
        //     }
        //
        const timestamp = this.safeInteger(item, 'created_at');
        const type = this.safeString(item, 'event_type');
        const change = this.safeString(item, 'amount');
        const balance = this.safeString(item, 'balance');
        const currencyResolved = this.safeCurrency('USDC', currency);
        let direction = undefined;
        let amount = change;
        if (Precise["default"].stringLt(amount, '0')) {
            direction = 'out';
            amount = Precise["default"].stringAbs(amount);
        }
        else {
            direction = 'in';
        }
        return this.safeLedgerEntry({
            'info': item,
            'id': undefined,
            'direction': direction,
            'account': undefined,
            'referenceAccount': undefined,
            'referenceId': undefined,
            'type': this.parseLedgerEntryType(type),
            'currency': currencyResolved['code'],
            'amount': this.parseNumber(amount),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'before': this.parseNumber(Precise["default"].stringSub(balance, change)),
            'after': this.parseNumber(balance),
            'status': undefined,
            'fee': undefined,
        }, currencyResolved);
    }
    parseLedgerEntryType(type) {
        const ledgerType = {
            'subaccount_transfer': 'transfer',
            'deposit': 'transaction',
            'deposit_release': 'transaction',
            'withdraw': 'transaction',
            'trade': 'trade',
            'market_liquidation': 'trade',
            'backstop_liquidation': 'trade',
            'adl_liquidation': 'trade',
            'funding': 'funding',
            'fee': 'fee',
            'rebate': 'rebate',
            'cashback': 'cashback',
            'referral': 'referral',
            'airdrop': 'airdrop',
            'payout': 'payout',
        };
        return this.safeString(ledgerType, type, type);
    }
    /**
     * @method
     * @name pacifica#fetchDeposits
     * @description fetch all USDC deposits made to an account, spot asset deposits are not included
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-balance-history
     * @param {string} [code] unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async fetchDeposits(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [userAddress, paramsAddress] = this.handleOriginAndSingleAddress('fetchDeposits', params);
        const request = {
            'account': userAddress,
        };
        const response = await this.publicGetAccountBalanceHistory(this.extend(request, paramsAddress));
        const data = this.safeList(response, 'data', []);
        const transactions = this.parseTransactions(data, this.safeCurrency(code));
        const deposits = this.filterBy(transactions, 'type', 'deposit');
        return this.filterBySinceLimit(deposits, since, limit, 'timestamp');
    }
    /**
     * @method
     * @name pacifica#fetchWithdrawals
     * @description fetch all USDC withdrawals made from an account, spot asset withdrawals are not included
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-account-balance-history
     * @param {string} [code] unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async fetchWithdrawals(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [userAddress, paramsAddress] = this.handleOriginAndSingleAddress('fetchWithdrawals', params);
        const request = {
            'account': userAddress,
        };
        const response = await this.publicGetAccountBalanceHistory(this.extend(request, paramsAddress));
        const data = this.safeList(response, 'data', []);
        const transactions = this.parseTransactions(data, this.safeCurrency(code));
        const withdrawals = this.filterBy(transactions, 'type', 'withdrawal');
        return this.filterBySinceLimit(withdrawals, since, limit, 'timestamp');
    }
    parseTransaction(transaction, currency = undefined) {
        //
        //     {
        //         "amount": "5000",
        //         "balance": "5000",
        //         "pending_balance": "0",
        //         "event_type": "deposit",
        //         "created_at": 1789199771373
        //     }
        //
        const timestamp = this.safeInteger(transaction, 'created_at');
        const types = {
            'deposit': 'deposit',
            'withdraw': 'withdrawal',
        };
        const eventType = this.safeString(transaction, 'event_type');
        const amount = this.safeString(transaction, 'amount');
        const currencyCode = this.safeCurrencyCode('USDC', currency);
        return {
            'info': transaction,
            'id': undefined,
            'txid': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'network': undefined,
            'address': undefined,
            'addressTo': undefined,
            'addressFrom': undefined,
            'tag': undefined,
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': this.safeString(types, eventType),
            'amount': this.parseNumber(Precise["default"].stringAbs(amount)),
            'currency': currencyCode,
            'status': undefined,
            'updated': undefined,
            'comment': undefined,
            'internal': undefined,
            'fee': undefined,
        };
    }
    /**
     * @method
     * @name pacifica#fetchFundingHistory
     * @description fetch the history of funding payments paid and received on this account
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-funding-history
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch funding history for
     * @param {int} [limit] the maximum number of funding history structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.account] will default to walletAddress if not provided
     * @param {string} [params.cursor] pagination cursor from prev request
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object} a [funding history structure]{@link https://docs.ccxt.com/?id=funding-history-structure}
     */
    async fetchFundingHistory(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchFundingHistory', 'paginate', false);
        const [userAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('fetchFundingHistory', paramsPaginate);
        const request = {
            'account': userAddress,
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const defaultLimit = 100;
        if (paginate) {
            return await this.fetchPaginatedCallCursor('fetchFundingHistory', symbol, since, limit, paramsOriginAndSingleAddress, 'next_cursor', 'cursor', undefined, defaultLimit);
        }
        const response = await this.publicGetFundingHistory(this.extend(request, paramsOriginAndSingleAddress));
        // {
        //   "success": true,
        //   "data": [
        //     {
        //       "history_id": 2287920,
        //       "symbol": "PUMP",
        //       "side": "ask",
        //       "amount": "39033804",
        //       "payout": "2.617479",
        //       "rate": "0.0000125",
        //       "created_at": 1759222804122
        //     },
        //     ...
        //   ],
        //   "next_cursor": "11114Lz77",
        //   "has_more": true
        // }
        const data = this.addPaginationCursorToResult(response);
        return this.parseIncomes(data, market, since, limit);
    }
    parseIncome(income, market = undefined) {
        //
        //     {
        //       "history_id": 2287920,
        //       "symbol": "PUMP",
        //       "side": "ask",
        //       "amount": "39033804",
        //       "payout": "2.617479",
        //       "rate": "0.0000125",
        //       "created_at": 1759222804122
        //     }
        //
        const id = this.safeString(income, 'history_id');
        const timestamp = this.safeInteger(income, 'created_at');
        const marketId = this.safeString(income, 'symbol');
        const marketResolved = this.safeMarket(marketId, market);
        const symbol = this.safeString(marketResolved, 'symbol');
        const amount = this.safeString(income, 'payout');
        const code = this.safeCurrencyCode('USDC');
        const rate = this.safeNumber(income, 'rate');
        return {
            'info': income,
            'symbol': symbol,
            'code': code,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'id': id,
            'amount': this.parseNumber(amount),
            'rate': rate,
        };
    }
    /**
     * @method
     * @name pacifica#transfer
     * @description transfer currency internally between wallets on the same account
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/subaccounts/subaccount-fund-transfer
     * @param {string} code unified currency code
     * @param {float} amount amount to transfer
     * @param {string} fromAccount not used, funds are always sent from the account wallet, the origin address
     * @param {string} toAccount the address of the subaccount or main account to transfer to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    async transfer(code, amount, fromAccount, toAccount, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const currency = this.currency(code);
        const operationType = 'transfer_funds';
        const sigPayload = {
            'to_account': toAccount,
            'amount': this.numberToString(amount),
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        const paramsOmitted = this.omit(params, ['expiryWindow']);
        const response = await this.privatePostAccountSubaccountTransfer(this.extend(request, paramsOmitted));
        //
        // {
        //   "success": true,
        //   "data": {
        //     "success": true,
        //     "error": null
        //   },
        //   "error": null,
        //   "code": null
        // }
        //
        const data = this.safeDict(response, 'data', {});
        return this.extend(this.parseTransfer(data, currency), {
            'amount': amount,
            'fromAccount': this.safeString(request, 'account'),
            'toAccount': toAccount,
        });
    }
    parseTransfer(transfer, currency = undefined) {
        //
        // {
        //   "success": true,
        //   "data": {
        //     "success": true,
        //     "error": null
        //   },
        //   "error": null,
        //   "code": null
        // }
        //
        const success = this.safeBool(transfer, 'success');
        let status = undefined;
        if (success !== undefined) {
            status = (success) ? 'ok' : 'failed';
        }
        return {
            'info': transfer,
            'id': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'currency': this.safeCurrencyCode(undefined, currency),
            'amount': undefined,
            'fromAccount': undefined,
            'toAccount': undefined,
            'status': status,
        };
    }
    /**
     * @method
     * @name pacifica#createSubAccount
     * @description creates a sub-account under the main account, privateKey must be the main account key, the exchange rejects agent-signed requests (an agent_wallet header with a main-key signature is accepted)
     * @see https://docs.pacifica.fi/api-documentation/api/rest-api/subaccounts/create-subaccount
     * @param {string} name unused argument
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiryWindow] time to live in milliseconds
     * @param {string} [params.subAccountAddress] - The public key (address) of the sub-account to use for creation
     * @param {string} [params.subAccountPrivateKey] - The private key of the sub-account to use for creation
     * @returns {object} a response object
     */
    async createSubAccount(name, params = {}) {
        const finalHeaders = {};
        const [agentAddress, paramsAgentAddress] = this.handleOptionStringAndParams(params, 'createSubAccount', 'agentAddress');
        const [originAddress, paramsOriginAndSingleAddress] = this.handleOriginAndSingleAddress('createSubAccount', paramsAgentAddress);
        if (originAddress === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createSubAccount() requires "originAddress" in params or "walletAddress" in requiredCredentials');
        }
        if (agentAddress !== undefined) {
            finalHeaders['agent_wallet'] = agentAddress;
        }
        const [subAccountAddress, paramsSubAccountAddress] = this.handleOptionStringAndParams(paramsOriginAndSingleAddress, 'createSubAccount', 'subAccountAddress');
        const [subAccountPrivateKey, paramsSubAccountPrivateKey] = this.handleOptionStringAndParams(paramsSubAccountAddress, 'createSubAccount', 'subAccountPrivateKey');
        if (subAccountAddress === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createSubAccount() requires a "subAccountAddress"!');
        }
        if (subAccountPrivateKey === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createSubAccount() requires a "subAccountPrivateKey"!');
        }
        const timestamp = this.safeInteger(paramsSubAccountPrivateKey, 'timestamp', this.milliseconds());
        const paramsTimestamp = this.omit(paramsSubAccountPrivateKey, 'timestamp');
        const [expiryWindow, paramsExpiryWindow] = this.handleOptionIntegerAndParams2(paramsTimestamp, 'createSubAccount', 'expiryWindow', 'expiry_window', 5000);
        const subaccountSignatureHeader = {
            'timestamp': timestamp,
            'expiry_window': expiryWindow,
            'type': 'subaccount_initiate',
        };
        const subSigPayload = {
            'account': originAddress,
        };
        const subaccountSignature = this.signMessage(subaccountSignatureHeader, subSigPayload, subAccountPrivateKey);
        const mainSignatureHeader = {
            'timestamp': timestamp,
            'expiry_window': expiryWindow,
            'type': 'subaccount_confirm',
        };
        const mainSigPayload = {
            'signature': subaccountSignature,
        };
        const main_signature = this.signMessage(mainSignatureHeader, mainSigPayload, this.privateKey);
        finalHeaders['main_account'] = originAddress;
        finalHeaders['subaccount'] = subAccountAddress;
        finalHeaders['sub_signature'] = subaccountSignature;
        finalHeaders['main_signature'] = main_signature;
        finalHeaders['timestamp'] = timestamp;
        finalHeaders['expiry_window'] = expiryWindow;
        const request = finalHeaders;
        const response = await this.privatePostAccountSubaccountCreate(this.extend(request, paramsExpiryWindow));
        //
        // {
        //   "success": true,
        //   "data": null,
        //   "error": null,
        //   "code": null,
        // }
        //
        return response;
    }
    /**
     * @method
     * @name pacifica#bindAgentWallet
     * @description binds an agent wallet that can sign trading actions for the account
     * @see https://docs.pacifica.fi/api-documentation/api/signing/api-agent-keys
     * @param {string} agentAddress the public key of the agent wallet
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async bindAgentWallet(agentAddress, params = {}) {
        const operationType = 'bind_agent_wallet';
        const sigPayload = {
            'agent_wallet': agentAddress,
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        return await this.privatePostAgentBind(this.extend(request, params));
    }
    /**
     * @method
     * @name pacifica#createApiKey
     * @description creates an api key for the account
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async createApiKey(params = {}) {
        const operationType = 'create_api_key';
        const sigPayload = {};
        const request = this.postActionRequest(operationType, sigPayload, params);
        return await this.privatePostAccountApiKeysCreate(this.extend(request, params));
    }
    /**
     * @method
     * @name pacifica#revokeApiKey
     * @description revokes an api key of the account
     * @param {string} apiKey the api key to revoke
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async revokeApiKey(apiKey, params = {}) {
        const operationType = 'revoke_api_key';
        const sigPayload = {
            'api_key': apiKey,
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        return await this.privatePostAccountApiKeysRevoke(this.extend(request, params));
    }
    /**
     * @method
     * @name pacifica#fetchApiKeys
     * @description fetches the api keys of the account
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async fetchApiKeys(params = {}) {
        const operationType = 'list_api_keys';
        const sigPayload = {};
        const request = this.postActionRequest(operationType, sigPayload, params);
        return await this.privatePostAccountApiKeys(this.extend(request, params));
    }
    /**
     * @method
     * @name pacifica#approveBuilderCode
     * @description approves a builder code to charge fees on the account orders
     * @see https://docs.pacifica.fi/programs/builder-program
     * @param {string} builderCode the builder code to approve
     * @param {string} maxFeeRate the maximum fee rate the builder may charge
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async approveBuilderCode(builderCode, maxFeeRate, params = {}) {
        const operationType = 'approve_builder_code';
        const sigPayload = {
            'builder_code': builderCode,
            'max_fee_rate': maxFeeRate,
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        return await this.privatePostAccountBuilderCodesApprove(this.extend(request, params));
    }
    /**
     * @method
     * @name pacifica#fetchBuilderApprovals
     * @description fetches the builder codes approved by an account
     * @see https://docs.pacifica.fi/programs/builder-program
     * @param {string} address the account address
     * @returns {object[]} the api result
     */
    async fetchBuilderApprovals(address) {
        const request = {
            'account': address,
        };
        return await this.publicGetAccountBuilderCodesApprovals(this.extend(request));
    }
    /**
     * @method
     * @name pacifica#revokeBuilderCode
     * @description revokes a previously approved builder code
     * @see https://docs.pacifica.fi/programs/builder-program
     * @param {string} builderCode the builder code to revoke
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async revokeBuilderCode(builderCode, params = {}) {
        const operationType = 'revoke_builder_code';
        const sigPayload = {
            'builder_code': builderCode,
        };
        const request = this.postActionRequest(operationType, sigPayload, params);
        return await this.privatePostAccountBuilderCodesRevoke(this.extend(request, params));
    }
    handleOriginAndSingleAddress(methodName, params) {
        const [address, paramsAccount] = this.handleParamString2(params, 'account', 'address', undefined); // this is for get endpoints that accept account or address
        if (address !== undefined) {
            return [address, paramsAccount];
        }
        const address1 = this.walletAddress;
        if (address1 !== undefined) {
            return [address1, paramsAccount];
        }
        throw new errors.ArgumentsRequired(this.id + ' ' + methodName + '() requires address either as "exchange.walletAddress = ..." or as parameter or "address" in params');
    }
    handleErrors(code, reason, url, method, headers, body, response, requestHeaders, requestBody) {
        if (response === undefined) {
            return undefined; // fallback to default error handler
        }
        //
        //     {"success":false,"data":null,"error":"Beta access required. Signer must redeem a valid beta code.","code":403}
        //     {"success":false,"data":null,"error":"Agent not authorized for account","code":400}
        //     {"success":false,"data":null,"error":"Internal server error","code":500}
        //     {"success":false,"data":null,"error":"Verification failed: signature does not match signer and canonical payload.","code":400,"error_id":"signature_verification_failed"}
        //     {"success":false,"data":null,"error":"Order amount too low for <account>: 7.81140 < 10","code":0,"error_id":"invalid_amount"}
        //     {"success":false,"data":null,"error":"Invalid transfer relationship: <from> -> <to>","code":33,"error_id":"unspecified"}
        //
        // code carries a business code on 422 responses and an echo of the http status otherwise, it is undefined or 200 when all ok
        // the string form is required for the exceptions lookup, an integer key never matches the string-keyed map on the python, go and c# ports
        const errorCode = this.safeString(response, 'code');
        const errorId = this.safeString(response, 'error_id'); // undocumented, present on live errors and more specific than code
        const message = this.safeString(response, 'error');
        let error = undefined;
        if (errorCode === undefined || errorCode === '200') {
            error = false;
        }
        else {
            error = true;
        }
        const nonEmptyMessage = ((message !== undefined) && (message !== ''));
        if (error || nonEmptyMessage) {
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException(this.exceptions['exact'], errorId, feedback);
            this.throwBroadlyMatchedException(this.exceptions['broad'], message, feedback); // documented message prefixes are more specific than the http-status echo
            this.throwExactlyMatchedException(this.exceptions['exact'], errorCode, feedback);
            const statusCode = this.parseToInt(code);
            const codeAsString = code.toString();
            if ((statusCode < 400) || !(codeAsString in this.httpExceptions)) {
                throw new errors.ExchangeError(feedback); // unknown message
            }
        }
        return undefined;
    }
    sign(path, api = ['public'], method = 'GET', params = {}) {
        let requestBody = undefined;
        const isTestnet = this.isSandboxModeEnabled;
        let urlKey = 'api';
        if (isTestnet) {
            urlKey = 'test';
        }
        const apiName = api[0];
        const baseApiUrl = this.safeString(this.urls[urlKey], apiName);
        if (baseApiUrl === undefined) {
            throw new errors.ExchangeError(this.id + ' sign() has no API URL for this endpoint');
        }
        const host = this.implodeHostname(baseApiUrl);
        let url = host + '/api/' + this.version + '/' + this.implodeParams(path, params);
        const paramsOmitted = this.omit(params, this.extractParams(path));
        const headersValue = {
            'Content-Type': 'application/json',
        };
        if ((method === 'GET') && (Object.keys(paramsOmitted).length > 0)) {
            url += '?' + this.urlencode(paramsOmitted);
            headersValue['Accept'] = '*/*';
        }
        if (method === 'POST') {
            requestBody = this.json(paramsOmitted);
        }
        if (this.handleOption('sign', 'apiKey') !== undefined) {
            headersValue['PF-API-KEY'] = this.options['apiKey'];
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': headersValue };
    }
    calculateRateLimiterCost(api, method, path, params, config = {}) {
        const cost = this.safeString(config, 'cost', '1');
        const costNumber = this.parseNumber(cost);
        // 1 is normal POST/GET, 0.5 is cancels, 3-12 is heavy GET
        if (costNumber > 1) {
            if (this.handleOption(method, 'apiKey') !== undefined) {
                const costWithKey = this.handleOption(method, 'maxCostHugeWithApiKey', 3);
                return costWithKey;
            }
        }
        return costNumber;
    }
    sortJsonKeys(value) {
        if (this.isDictionary(value)) {
            const result = {};
            const valueCopy = this.extend({}, value);
            const keys = Object.keys(valueCopy);
            const sortedKeys = this.sort(keys);
            for (let i = 0; i < sortedKeys.length; i++) {
                const key = this.safeString(sortedKeys, i, '');
                result[key] = this.sortJsonKeys(valueCopy[key]);
            }
            return result;
        }
        else if (Array.isArray(value)) {
            const sortedList = [];
            for (let i = 0; i < value.length; i++) {
                sortedList.push(this.sortJsonKeys(value[i]));
            }
            return sortedList;
        }
        else {
            return value;
        }
    }
    prepareMessage(header, payload) {
        const headerType = this.safeString(header, 'type');
        const headerTimestamp = this.safeInteger(header, 'timestamp');
        const headerExpiryWindow = this.safeInteger(header, 'expiry_window');
        if (headerType === undefined || headerTimestamp === undefined || headerExpiryWindow === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' prepareMessage() requires type, timestamp, expiry_window in header');
        }
        const data = this.extend(header, { 'data': payload });
        const sorted = this.sortJsonKeys(data);
        return this.json(sorted);
    }
    signMessage(header, payload, privateKey) {
        const message = this.prepareMessage(header, payload);
        const messageBytes = this.encode(message);
        const secretBytes = this.base58ToBinary(privateKey);
        const seed = this.arraySlice(secretBytes, 0, 32);
        const signatureBase64 = crypto.eddsa(messageBytes, seed, ed25519_js.ed25519);
        const signatureBinary = this.base64ToBinary(signatureBase64);
        const signatureBase58 = this.binaryToBase58(signatureBinary);
        return signatureBase58;
    }
    postActionRequest(operationType, sigPayload, params) {
        this.checkRequiredCredentials(); // check credentials every post action
        if (operationType === 'undefined') {
            throw new errors.ArgumentsRequired(this.id + ' action: ' + operationType + ' postActionRequest() requires "operationType"');
        }
        if (!this.isSandboxModeEnabled) { // At this stage, building codes are mostly only on the mainnet.
            const useBuilder = this.handleOption('postActionRequest', 'builderFee', true);
            let builderCode = undefined;
            if (useBuilder === true) {
                builderCode = this.handleOption('postActionRequest', 'builderCode');
            }
            if (builderCode !== undefined) {
                const isOperationSupportBuilder = this.safeBool(this.options['builderSupportOperations'], operationType, false);
                if (isOperationSupportBuilder) {
                    sigPayload['builder_code'] = builderCode;
                }
            }
        }
        const [expiryWindow, paramsExpiryWindow] = this.handleOptionIntegerAndParams2(params, 'postActionRequest', 'expiryWindow', 'expiry_window', 5000);
        const timestamp = this.safeInteger(paramsExpiryWindow, 'timestamp', this.milliseconds());
        const signatureHeader = {
            'timestamp': timestamp,
            'expiry_window': expiryWindow,
            'type': operationType,
        };
        const signature = this.signMessage(signatureHeader, sigPayload, this.privateKey);
        const finalHeaders = {};
        const [agentAddress, paramsAgentAddress] = this.handleOptionStringAndParams(paramsExpiryWindow, 'postActionRequest', 'agentAddress');
        const [originAddress] = this.handleOriginAndSingleAddress('postActionRequest', paramsAgentAddress);
        if (originAddress === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' action: ' + operationType + ' postActionRequest() requires "originAddress" in params or "walletAddress" in requiredCredentials');
        }
        finalHeaders['account'] = originAddress;
        if (agentAddress !== undefined) {
            finalHeaders['agent_wallet'] = agentAddress;
        }
        finalHeaders['signature'] = signature;
        finalHeaders['timestamp'] = this.safeInteger(signatureHeader, 'timestamp');
        finalHeaders['expiry_window'] = this.safeInteger(signatureHeader, 'expiry_window');
        const request = this.extend(finalHeaders, sigPayload);
        return request;
    }
}

exports["default"] = pacifica;
