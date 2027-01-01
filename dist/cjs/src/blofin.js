'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var sha2_js = require('@noble/hashes/sha2.js');
var blofin$1 = require('./abstract/blofin.js');
var errors = require('./base/errors.js');
var Precise = require('./base/Precise.js');
var number = require('./base/functions/number.js');

// ----------------------------------------------------------------------------
//  ---------------------------------------------------------------------------
/**
 * @class blofin
 * @augments Exchange
 */
class blofin extends blofin$1["default"] {
    describe() {
        return this.deepExtend(super.describe(), {
            'id': 'blofin',
            'name': 'BloFin',
            'countries': ['MH'], // Marshall Islands
            'version': 'v1',
            'rateLimit': 200, // 1500 requests per 5 minutes per IP is the binding budget => 200ms per request (500/min allows 120ms, but 1500/5min does not)
            'pro': true,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': false,
                'borrowMargin': false,
                'cancelAllOrders': false,
                'cancelOrder': true,
                'cancelOrders': true,
                'closeAllPositions': false,
                'closePosition': true,
                'createDepositAddress': false,
                'createMarketBuyOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': true,
                'createOrderWithTakeProfitAndStopLoss': true,
                'createPostOnlyOrder': false,
                'createReduceOnlyOrder': false,
                'createStopLimitOrder': false,
                'createStopLossOrder': true,
                'createStopMarketOrder': false,
                'createStopOrder': false,
                'createTakeProfitOrder': true,
                'createTriggerOrder': true,
                'editOrder': true,
                'fetchAccounts': false,
                'fetchBalance': true,
                'fetchBidsAsks': undefined,
                'fetchBorrowInterest': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchCanceledOrders': false,
                'fetchClosedOrder': false,
                'fetchClosedOrders': true,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': true,
                'fetchDeposit': true,
                'fetchDepositAddress': true,
                'fetchDepositAddresses': false,
                'fetchDepositAddressesByNetwork': false,
                'fetchDeposits': true,
                'fetchDepositsWithdrawals': false,
                'fetchDepositWithdrawFee': 'emulated',
                'fetchDepositWithdrawFees': true,
                'fetchFundingHistory': true,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': false,
                'fetchGreeks': false,
                'fetchIndexOHLCV': true,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchL3OrderBook': false,
                'fetchLedger': true,
                'fetchLedgerEntry': undefined,
                'fetchLeverage': true,
                'fetchLeverages': true,
                'fetchLeverageTiers': false,
                'fetchMarginMode': true,
                'fetchMarginModes': false,
                'fetchMarketLeverageTiers': true,
                'fetchMarkets': true,
                'fetchMarkOHLCV': true,
                'fetchMySettlementHistory': false,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': false,
                'fetchOpenInterestHistory': false,
                'fetchOpenOrder': undefined,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrderBooks': false,
                'fetchOrders': false,
                'fetchOrderTrades': true,
                'fetchPosition': true,
                'fetchPositionADLRank': true,
                'fetchPositionMode': true,
                'fetchPositions': true,
                'fetchPositionsADLRank': true,
                'fetchPositionsForSymbol': false,
                'fetchPositionsHistory': true,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchSettlementHistory': false,
                'fetchStatus': false,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': false,
                'fetchTrades': true,
                'fetchTradingFee': false,
                'fetchTradingFees': false,
                'fetchTradingLimits': false,
                'fetchTransactionFee': false,
                'fetchTransactionFees': false,
                'fetchTransactions': false,
                'fetchTransfer': false,
                'fetchTransfers': false,
                'fetchUnderlyingAssets': false,
                'fetchVolatilityHistory': false,
                'fetchWithdrawal': true,
                'fetchWithdrawals': true,
                'fetchWithdrawalWhitelist': false,
                'reduceMargin': false,
                'repayCrossMargin': false,
                'setLeverage': true,
                'setMargin': false,
                'setMarginMode': true,
                'setPositionMode': true,
                'signIn': false,
                'transfer': true,
                'withdraw': true,
            },
            'timeframes': {
                '1m': '1m',
                '3m': '3m',
                '5m': '5m',
                '15m': '15m',
                '30m': '30m',
                '1h': '1H',
                '2h': '2H',
                '4h': '4H',
                '6h': '6H',
                '8h': '8H',
                '12h': '12H',
                '1d': '1D',
                '3d': '3D',
                '1w': '1W',
                '1M': '1M',
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/67edf117-6217-4cb8-95e7-9b03f314b1b1',
                'api': {
                    'rest': 'https://openapi.blofin.com',
                },
                'test': {
                    'rest': 'https://demo-trading-openapi.blofin.com',
                },
                'referral': {
                    'url': 'https://blofin.com/register?referral_code=f79EsS',
                    'discount': 0.05,
                },
                'www': 'https://www.blofin.com',
                'doc': 'https://blofin.com/docs',
            },
            'api': {
                'public': {
                    'get': {
                        'market/instruments': { 'cost': 1 },
                        'market/instruments-history': { 'cost': 1 },
                        'market/tickers': { 'cost': 1 },
                        'market/books': { 'cost': 1 },
                        'market/trades': { 'cost': 1 },
                        'market/mark-price': { 'cost': 1 },
                        'market/funding-rate': { 'cost': 1 },
                        'market/funding-rate-history': { 'cost': 1 },
                        'market/candles': { 'cost': 1 },
                        'market/index-candles': { 'cost': 1 },
                        'market/mark-price-candles': { 'cost': 1 },
                        'market/position-tiers': { 'cost': 1 },
                        // spot
                        'spot/market/instruments': { 'cost': 1 },
                        'spot/market/tickers': { 'cost': 1 },
                        'spot/market/books': { 'cost': 1 },
                        'spot/market/trades': { 'cost': 1 },
                        'spot/market/candles': { 'cost': 1 },
                    },
                },
                'private': {
                    'get': {
                        // account
                        'asset/balances': { 'cost': 1 },
                        'asset/bills': { 'cost': 1 },
                        'asset/withdrawal-history': { 'cost': 1 },
                        'asset/deposit-history': { 'cost': 1 },
                        'asset/deposit-address': { 'cost': 1 },
                        'account/config': { 'cost': 1 },
                        'asset/currencies': { 'cost': 1 },
                        // trading
                        'account/balance': { 'cost': 1 },
                        'account/positions': { 'cost': 1 },
                        'account/positions-history': { 'cost': 1 },
                        'account/funding-fees': { 'cost': 1 },
                        'account/margin-mode': { 'cost': 1 },
                        'account/position-mode': { 'cost': 1 },
                        'account/leverage-info': { 'cost': 1 },
                        'account/batch-leverage-info': { 'cost': 1 },
                        'trade/orders-pending': { 'cost': 1.67 },
                        'trade/order-detail': { 'cost': 1.67 },
                        'trade/orders-tpsl-pending': { 'cost': 1.67 },
                        'trade/order-tpsl-detail': { 'cost': 1.67 },
                        'trade/orders-algo-pending': { 'cost': 1.67 },
                        'trade/orders-history': { 'cost': 1.67 },
                        'trade/orders-tpsl-history': { 'cost': 1.67 },
                        'trade/orders-algo-history': { 'cost': 1.67 }, // todo new
                        'trade/fills-history': { 'cost': 1.67 },
                        'trade/order/price-range': { 'cost': 1.67 },
                        // affiliate
                        'affiliate/basic': { 'cost': 1 },
                        'affiliate/referral-code': { 'cost': 1 },
                        'affiliate/invitees': { 'cost': 1 },
                        'affiliate/sub-invitees': { 'cost': 1 },
                        'affiliate/sub-affiliates': { 'cost': 1 },
                        'affiliate/invitees/daily/info': { 'cost': 1 },
                        // copy trading
                        'copytrading/instruments': { 'cost': 1 },
                        'copytrading/config': { 'cost': 1 },
                        'copytrading/account/balance': { 'cost': 1 },
                        'copytrading/account/positions-by-order': { 'cost': 1 },
                        'copytrading/account/positions-details-by-order': { 'cost': 1 },
                        'copytrading/account/positions-by-contract': { 'cost': 1 },
                        'copytrading/account/position-mode': { 'cost': 1 },
                        'copytrading/account/leverage-info': { 'cost': 1 },
                        'copytrading/trade/orders-pending': { 'cost': 1.67 },
                        'copytrading/trade/pending-tpsl-by-contract': { 'cost': 1.67 },
                        'copytrading/trade/position-history-by-order': { 'cost': 1.67 },
                        'copytrading/trade/orders-history': { 'cost': 1.67 },
                        'copytrading/trade/pending-tpsl-by-order': { 'cost': 1.67 },
                        // user
                        'user/query-apikey': { 'cost': 1 },
                        // tax
                        'spot/trade/fills-history': { 'cost': 1 },
                        // spot
                        'spot/trade/orders-pending': { 'cost': 1.67 },
                        'spot/trade/order-detail': { 'cost': 1.67 },
                        'spot/trade/orders-algo-pending': { 'cost': 1.67 },
                        'spot/trade/orders-history': { 'cost': 1.67 },
                        'spot/trade/orders-algo-history': { 'cost': 1.67 },
                        'spot/trade/order/price-range': { 'cost': 1.67 },
                    },
                    'post': {
                        // account
                        'asset/transfer': { 'cost': 1 },
                        'asset/demo-apply-money': { 'cost': 1 },
                        'asset/withdrawal-apply': { 'cost': 1 },
                        // trading
                        'account/set-margin-mode': { 'cost': 1.67 },
                        'account/set-position-mode': { 'cost': 1.67 },
                        'account/set-leverage': { 'cost': 1.67 },
                        'trade/order': { 'cost': 1.67 },
                        'trade/batch-orders': { 'cost': 1.67 },
                        'trade/order-tpsl': { 'cost': 1.67 },
                        'trade/order-algo': { 'cost': 1.67 },
                        'trade/cancel-order': { 'cost': 1.67 },
                        'trade/cancel-batch-orders': { 'cost': 1.67 },
                        'trade/cancel-tpsl': { 'cost': 1.67 },
                        'trade/cancel-algo': { 'cost': 1.67 },
                        'trade/amend-order': { 'cost': 1.67 },
                        'trade/amend-batch-orders': { 'cost': 1.67 },
                        'trade/amend-tpsl': { 'cost': 1.67 },
                        'trade/amend-algo': { 'cost': 1.67 },
                        'trade/close-position': { 'cost': 1.67 },
                        // spot
                        'spot/trade/order': { 'cost': 1.67 },
                        'spot/trade/batch-orders': { 'cost': 1.67 },
                        'spot/trade/order-algo': { 'cost': 1.67 },
                        'spot/trade/cancel-order': { 'cost': 1.67 },
                        'spot/trade/cancel-batch-orders': { 'cost': 1.67 },
                        'spot/trade/cancel-algo': { 'cost': 1.67 },
                        // copy trading
                        'copytrading/account/set-position-mode': { 'cost': 1.67 },
                        'copytrading/account/set-leverage': { 'cost': 1.67 },
                        'copytrading/trade/place-order': { 'cost': 1.67 },
                        'copytrading/trade/cancel-order': { 'cost': 1.67 },
                        'copytrading/trade/place-tpsl-by-contract': { 'cost': 1.67 },
                        'copytrading/trade/cancel-tpsl-by-contract': { 'cost': 1.67 },
                        'copytrading/trade/place-tpsl-by-order': { 'cost': 1.67 },
                        'copytrading/trade/cancel-tpsl-by-order': { 'cost': 1.67 },
                        'copytrading/trade/close-position-by-order': { 'cost': 1.67 },
                        'copytrading/trade/close-position-by-contract': { 'cost': 1.67 },
                    },
                },
            },
            'fees': {
                'spot': {
                    // regular tier, https://blofin.com/en/academy/guides/blofin-vip/what-is-blofin-vip
                    // (high-risk spot symbols are charged double, with no per-market flag in the instruments payload)
                    'taker': this.parseNumber('0.00100'),
                    'maker': this.parseNumber('0.00100'),
                },
                'swap': {
                    'taker': this.parseNumber('0.00060'),
                    'maker': this.parseNumber('0.00020'),
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
                'password': true,
            },
            'features': {
                'default': {
                    'sandbox': false,
                    'createOrder': {
                        'timeInForce': {
                            'IOC': true,
                            'FOK': true,
                            'PO': true,
                            'GTD': false,
                        },
                        'leverage': false,
                        'marketBuyRequiresPrice': false,
                        'marketBuyByCost': false,
                        'selfTradePrevention': false,
                        'trailing': false,
                        'iceberg': false,
                    },
                    'createOrders': {
                        'max': 10,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': 100000,
                        'untilDays': 100000,
                        'symbolRequired': false,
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
                        'limit': 1000,
                        'daysBack': 100000,
                        'daysBackCanceled': 1,
                        'untilDays': 100000,
                        'trigger': true,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOHLCV': {
                        'limit': 1440,
                    },
                },
                'spot': {
                    'extends': 'default',
                    'fetchCurrencies': {
                        'private': true,
                    },
                    // private spot trading (spot/trade/*) is not implemented yet, only public spot data, fetchBalance and fetchMyTrades,
                    // private spot methods throw NotSupported, the structures below only declare the unsupported shape
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': undefined,
                        'hedged': false,
                    },
                    'createOrders': {
                        'max': 0,
                    },
                    'fetchOrder': {
                        'marginMode': false,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': 0,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 0,
                        'daysBack': 0,
                        'daysBackCanceled': 0,
                        'untilDays': 0,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                },
                'forDerivatives': {
                    'extends': 'default',
                    'createOrder': {
                        'marginMode': true,
                        'triggerPrice': false, // todo
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': {
                            'triggerPriceType': undefined,
                            'price': true,
                        },
                        'hedged': true,
                    },
                },
                'swap': {
                    'linear': {
                        'extends': 'forDerivatives',
                    },
                    'inverse': {
                        'extends': 'forDerivatives',
                    },
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
            'exceptions': {
                'exact': {
                    '400': errors.BadRequest, // Body can not be empty
                    '401': errors.AuthenticationError, // Invalid signature
                    '500': errors.ExchangeError, // Internal Server Error
                    '404': errors.BadRequest, // not found
                    '405': errors.BadRequest, // Method Not Allowed
                    '406': errors.BadRequest, // Not Acceptable
                    '429': errors.RateLimitExceeded, // Too Many Requests
                    '152001': errors.BadRequest, // Parameter {} cannot be empty - verified live 2026-09-14 (withdrawal-apply without addrType)
                    '152002': errors.BadRequest, // Parameter {} error - verified live 2026-09-14 (short-form chain id in withdrawal-apply; NOTE the live message omits the field name)
                    '152003': errors.BadRequest, // Either parameter {} or {} is required
                    '152004': errors.BadRequest, // JSON syntax error
                    '152005': errors.BadRequest, // Parameter error: wrong or empty
                    '152006': errors.InvalidOrder, // Batch orders can be placed for up to 20 at once
                    '152007': errors.InvalidOrder, // Batch orders can only be placed with the same instId and marginMode
                    '152008': errors.InvalidOrder, // Only the same field is allowed for bulk cancellation of orders, orderId is preferred
                    '152009': errors.InvalidOrder, // {} must be a combination of numbers, letters, or underscores, and the maximum length of characters is 32
                    '150003': errors.InvalidOrder, // clientId already exist
                    '150004': errors.InvalidOrder, // Insufficient balance. please adjust the amount and try again
                    '542': errors.InvalidOrder, // Exceeded the maximum order size limit
                    '102002': errors.InvalidOrder, // Duplicate customized order ID
                    '102005': errors.InvalidOrder, // Position had been closed
                    '102014': errors.InvalidOrder, // Limit order exceeds maximum order size limit
                    '102015': errors.InvalidOrder, // Market order exceeds maximum order size limit
                    '102022': errors.InvalidOrder, // Failed to place order. You don’t have any positions of this contract. Turn off Reduce-only to continue.
                    '102037': errors.InvalidOrder, // TP trigger price should be higher than the latest trading price
                    '102038': errors.InvalidOrder, // SL trigger price should be lower than the latest trading price
                    '102039': errors.InvalidOrder, // TP trigger price should be lower than the latest trading price
                    '102040': errors.InvalidOrder, // SL trigger price should be higher than the latest trading price
                    '102047': errors.InvalidOrder, // Stop loss trigger price should be higher than the order price
                    '102048': errors.InvalidOrder, // stop loss trigger price must be higher than the best bid price
                    '102049': errors.InvalidOrder, // Take profit trigger price should be lower than the order price
                    '102050': errors.InvalidOrder, // stop loss trigger price must be lower than the best ask price
                    '102051': errors.InvalidOrder, // stop loss trigger price should be lower than the order price
                    '102052': errors.InvalidOrder, // take profit trigger price should be higher than the order price
                    '102053': errors.InvalidOrder, // take profit trigger price should be lower than the best bid price
                    '102054': errors.InvalidOrder, // take profit trigger price should be higher than the best ask price
                    '102055': errors.InvalidOrder, // stop loss trigger price should be lower than the best ask price
                    '102064': errors.BadRequest, // Buy price is not within the price limit (Minimum: 310.40; Maximum:1,629.40)
                    '102065': errors.BadRequest, // Sell price is not within the price limit
                    '102068': errors.BadRequest, // Cancel failed as the order has been filled, triggered, canceled or does not exist
                    '103013': errors.ExchangeError, // Internal error; unable to process your request. Please try again.
                    '102067': errors.OrderNotFound, // Order modification failed as the order has been filled, triggered, canceled or does not exist.
                    '102089': errors.BadRequest, // Position mode mismatch
                    '102148': errors.DuplicateOrderId, // Duplicate requestId, request ignored.
                    '103003': errors.InsufficientFunds, // Order failed. Insufficient USDT margin in account
                    '110006': errors.InvalidOrder, // You have pending cross orders. Please cancel them before adjusting your leverage.
                    '110019': errors.InvalidOrder, // Setting failed. Cancel any open orders, and close positions first.
                    '148082': errors.BadRequest, // Callback percentage range 0.1% - 100%
                    '148083': errors.BadRequest, // Callback constant range
                    '152011': errors.PermissionDenied, // Transaction API Key does not support brokerId
                    '152012': errors.BadRequest, // BrokerId is required
                    '152013': errors.PermissionDenied, // Unmatched brokerId, please check your API key's bound broker
                    '152014': errors.BadRequest, // Instrument ID does not exist
                    '152015': errors.BadRequest, // Number of instId values exceeds the maximum limit of 20
                    '152020': errors.InvalidAddress, // Address binding not found.
                    '152022': errors.BadRequest, // Current network is not available.
                    '152023': errors.PermissionDenied, // This address is still within the 24-hour withdrawal lock period.
                    '152024': errors.PermissionDenied, // Your account now can only withdraw to whitelist addresses.
                    '152025': errors.PermissionDenied, // Deposits not supported yet, contact customer support for details.
                    '152026': errors.BadRequest, // Amount precision error.
                    '152027': errors.BadRequest, // The withdrawal must exceed the minimum limit.
                    '152028': errors.InsufficientFunds, // Insufficient balance.
                    '152029': errors.PermissionDenied, // The maximum daily withdrawal amount has been reached.
                    '152030': errors.DuplicateOrderId, // Duplicated clientId.
                    '152031': errors.InvalidAddress, // This address is not marked as verification-free. - verified live 2026-09-14 (account-policy rejection, address must carry the verification-free flag for api withdrawals)
                    '152032': errors.PermissionDenied, // Quick withdrawal daily limit exceeded. Please complete 2FA verification.
                    '152401': errors.AuthenticationError, // Access key does not exist
                    '152402': errors.AuthenticationError, // Access key has expired
                    '152404': errors.PermissionDenied, // This operation is not supported, Please check the requestPath or API key permissions. - verified live 2026-09-14 (api key without the withdrawal permission)
                    '152405': errors.InvalidNonce, // Timestamp in header or signature has expired, need to be within 60s
                    '152406': errors.PermissionDenied, // Your IP is not included in your API key's IP whitelist
                    '152407': errors.InvalidNonce, // Repeated nonce, Reusing within 60 seconds is not allowed.
                    '152408': errors.AuthenticationError, // Passphrase error
                    '152409': errors.AuthenticationError, // Signature verification failed
                    '152410': errors.InvalidNonce, // The value of ACCESS-TIMESTAMP needs to be a millisecond timestamp
                    '152420': errors.DuplicateOrderId, // Duplicate order in batch request
                    '152421': errors.DuplicateOrderId, // requestId already exists, please try again later
                    '152422': errors.BadRequest, // Exactly one of callbackRatio and callbackSpread must be provided
                    '152423': errors.InvalidOrder, // New size cannot be less than filled size
                    '152428': errors.BadRequest, // Invalid trigger price type
                    '152429': errors.BadRequest, // Request expired, ttl exceeded
                    'Order failed. Insufficient USDT margin in account': errors.InsufficientFunds, // Insufficient USDT margin in account
                },
                'broad': {
                    'Internal Server Error': errors.ExchangeNotAvailable, // {"code":500,"data":{},"detailMsg":"","error_code":"500","error_message":"Internal Server Error","msg":"Internal Server Error"}
                    'server error': errors.ExchangeNotAvailable, // {"code":500,"data":{},"detailMsg":"","error_code":"500","error_message":"server error 1236805249","msg":"server error 1236805249"}
                },
            },
            'httpExceptions': {
                '429': errors.ExchangeNotAvailable, // https://github.com/ccxt/ccxt/issues/9612
            },
            'precisionMode': number.TICK_SIZE,
            'options': {
                'accountsByType': {
                    'swap': 'futures',
                    'funding': 'funding',
                    'future': 'futures',
                    'copy_trading': 'copy_trading',
                    'earn': 'earn',
                    'spot': 'spot',
                },
                'accountsById': {
                    'funding': 'funding',
                    'futures': 'swap',
                    'copy_trading': 'copy_trading',
                    'earn': 'earn',
                    'spot': 'spot',
                },
                'defaultNetwork': 'ERC20',
                'defaultNetworks': {
                    'ETH': 'ERC20',
                    'BTC': 'BTC',
                    'USDT': 'TRC20',
                },
                'networks': {
                    // code -> the live withdrawal-apply chain identifier where
                    // it carries no parenthesized suffix; the suffix family
                    // ('Tron (TRC20)' and friends) is constructed at runtime
                    // in networkCodeToChainId from networkPrefixes, because a
                    // space before a paren inside a source literal is not
                    // transpiler-safe
                    'BTC': 'Bitcoin',
                    'SOL': 'Solana',
                    'MATIC': 'Polygon POS',
                    'AVAXC': 'AVAX C-Chain',
                    'ARBITRUM': 'Arbitrum One',
                    'OPTIMISM': 'Optimism',
                    'KAIA': 'KAIA',
                    'PLASMA': 'Plasma',
                },
                'networkCodeAliases': {
                    // legacy codes accepted on input, resolved to the unified code
                    'OP': 'OPTIMISM',
                },
                'networkPrefixes': {
                    // code -> the display-name prefix; the venue id is
                    // prefix + space + parenthesized suffix, where the suffix
                    // defaults to the unified code itself
                    'TRC20': 'Tron',
                    'ERC20': 'Ethereum',
                    'BEP20': 'BNB Smart Chain',
                    'APT': 'APT',
                    'TON': 'TON',
                },
                'networkSuffixes': {
                    // only where the parenthesized suffix differs from the code
                    'TON': 'Toncoin',
                },
                'networkCodesBySuffix': {
                    // reverse of networkSuffixes for parsing venue ids
                    'Toncoin': 'TON',
                },
                'networksById': {
                    // paren-free venue ids and legacy short forms -> unified;
                    // ids with a parenthesized suffix are parsed at runtime in
                    // chainIdToNetworkCode
                    'Bitcoin': 'BTC',
                    'Solana': 'SOL',
                    'Polygon POS': 'MATIC',
                    'AVAX C-Chain': 'AVAXC',
                    'Arbitrum One': 'ARBITRUM',
                    'Optimism': 'OPTIMISM',
                    'BSC': 'BEP20',
                    'Plasma': 'PLASMA',
                },
                'fetchOpenInterestHistory': {
                    'timeframes': {
                        '5m': '5m',
                        '1h': '1H',
                        '8h': '8H',
                        '1d': '1D',
                        '5M': '5m',
                        '1H': '1H',
                        '8H': '8H',
                        '1D': '1D',
                    },
                },
                'defaultType': 'swap',
                'brokerId': 'ec6dd3a7dd982d0b',
                'fetchOpenOrders': {
                    'method': 'privateGetTradeOrdersPending',
                },
                'cancelOrders': {
                    'method': 'privatePostTradeCancelBatchOrders',
                },
                'fetchClosedOrders': {
                    'method': 'privateGetTradeOrdersHistory', // privateGetTradeOrdersTpslHistory
                },
                'withdraw': {
                    // a funding password credential is required by the exchange for the
                    // withdraw call (not to be confused with the api password credential)
                    'password': undefined,
                    'pwd': undefined, // password or pwd both work
                },
                'exchangeType': {
                    'spot': 'SPOT',
                    'swap': 'SWAP',
                    'SPOT': 'SPOT',
                    'SWAP': 'SWAP',
                },
            },
        });
    }
    /**
     * @ignore
     * @method
     * @name blofin#checkSpotMarket
     * @description throws if the market is a spot market, for methods that only support swap markets
     * @param {object} market market structure
     * @param {string} methodName name of the calling method
     */
    checkSpotMarket(market, methodName) {
        if ((market !== undefined) && this.safeBool(market, 'spot', false)) {
            throw new errors.NotSupported(this.id + ' ' + methodName + '() is not supported for spot markets yet');
        }
    }
    /**
     * @ignore
     * @method
     * @name blofin#checkSpotParams
     * @description throws if params request the spot market type, for methods that only support swap markets
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} methodName name of the calling method
     */
    checkSpotParams(params, methodName) {
        const type = this.safeString2(params, 'type', 'defaultType');
        if (type === 'spot') {
            throw new errors.NotSupported(this.id + ' ' + methodName + '() is not supported for spot markets yet');
        }
    }
    /**
     * @method
     * @name blofin#fetchMarkets
     * @description retrieves data on all markets for blofin
     * @see https://blofin.com/docs#get-instruments
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchMarkets(params = {}) {
        const paramsOmitted = this.omit(params, ['type', 'defaultType']);
        const swapResponse = await this.publicGetMarketInstruments(paramsOmitted);
        const swapData = this.safeList(swapResponse, 'data', []);
        // spot instruments live under a separate endpoint family and require instType,
        // spot and swap share instIds (e.g. BTC-USDT is both BTC/USDT and BTC/USDT:USDT),
        // so every parse path below passes the market explicitly instead of resolving by raw id
        const spotRequest = {
            'instType': 'SPOT',
        };
        const spotResponse = await this.publicGetSpotMarketInstruments(this.extend(paramsOmitted, spotRequest));
        const spotData = this.safeList(spotResponse, 'data', []);
        const data = this.arrayConcat(swapData, spotData);
        return this.parseMarkets(data);
    }
    parseMarket(market) {
        const id = this.safeString(market, 'instId');
        const type = this.safeStringLower(market, 'instType');
        const spot = (type === 'spot');
        const future = (type === 'future');
        const swap = (type === 'swap');
        const option = (type === 'option');
        const contract = swap || future;
        const baseId = this.safeString(market, 'baseCurrency');
        const quoteId = this.safeString(market, 'quoteCurrency');
        let settleId = this.safeString(market, 'settleCurrency', quoteId);
        if (spot) {
            settleId = undefined;
        }
        const settle = this.safeCurrencyCode(settleId);
        const base = this.safeCurrencyCode(baseId);
        const quote = this.safeCurrencyCode(quoteId);
        if ((base === undefined) || (quote === undefined)) {
            return undefined;
        }
        let symbol = base + '/' + quote;
        if (swap && (settle !== undefined)) {
            symbol = base + '/' + quote + ':' + settle;
        }
        const tickSize = this.safeString(market, 'tickSize');
        const fees = this.safeDict2(this.fees, type, 'trading', {});
        const taker = this.safeNumber(fees, 'taker');
        const maker = this.safeNumber(fees, 'maker');
        let defaultMaxLeverage = '100';
        if (spot) {
            defaultMaxLeverage = '1';
        }
        let maxLeverage = this.safeString(market, 'maxLeverage', defaultMaxLeverage);
        maxLeverage = Precise["default"].stringMax(maxLeverage, '1');
        const isActive = (this.safeString(market, 'state') === 'live');
        const contractType = this.safeString(market, 'contractType');
        const maxLimitAmount = this.safeNumber(market, 'maxLimitSize');
        const maxSpotCost = this.safeNumber(market, 'maxMarketSize'); // for spot, market-buy size is denominated in the quote currency, i.e. cost
        const costLimits = {
            'min': undefined,
            'max': maxSpotCost,
        };
        if (contract) {
            costLimits['max'] = undefined;
        }
        const margin = spot && Precise["default"].stringGt(maxLeverage, '1');
        const linear = contract ? (contractType === 'linear') : undefined;
        const inverse = contract ? (contractType === 'inverse') : undefined;
        const contractSize = contract ? this.safeNumber(market, 'contractValue') : undefined;
        return this.safeMarketStructure({
            'id': id,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'baseId': baseId,
            'quoteId': quoteId,
            'settle': settle,
            'settleId': settleId,
            'type': type,
            'spot': spot,
            'option': option,
            'margin': margin,
            'swap': swap,
            'future': future,
            'active': isActive,
            'taker': taker,
            'maker': maker,
            'contract': contract,
            'linear': linear,
            'inverse': inverse,
            'contractSize': contractSize,
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'created': this.safeInteger(market, 'listTime'),
            'precision': {
                'amount': this.safeNumber(market, 'lotSize'),
                'price': this.parseNumber(tickSize),
            },
            'limits': {
                'leverage': {
                    'min': this.parseNumber('1'),
                    'max': this.parseNumber(maxLeverage),
                },
                'amount': {
                    'min': this.safeNumber(market, 'minSize'),
                    'max': maxLimitAmount,
                },
                'price': {
                    'min': undefined,
                    'max': undefined,
                },
                'cost': costLimits,
            },
            'info': market,
        });
    }
    /**
     * @method
     * @name blofin#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://blofin.com/docs#get-order-book
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    async fetchOrderBook(symbol, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'instId': market['id'],
        };
        const isSpot = this.safeBool(market, 'spot', false);
        if (isSpot) {
            request['instType'] = 'SPOT';
        }
        const limitValue = (limit === undefined) ? 50 : limit;
        request['size'] = limitValue; // max 100
        const response = (isSpot) ? await this.publicGetSpotMarketBooks(this.extend(request, params)) : await this.publicGetMarketBooks(this.extend(request, params));
        //
        //     {
        //         "code": "0",
        //         "msg": "",
        //         "data": [
        //             {
        //                 "asks": [
        //                     ["0.07228","4.211619","0","2"], // price, amount, liquidated orders, total open orders
        //                     ["0.0723","299.880364","0","2"],
        //                     ["0.07231","3.72832","0","1"],
        //                 ],
        //                 "bids": [
        //                     ["0.07221","18.5","0","1"],
        //                     ["0.0722","18.5","0","1"],
        //                     ["0.07219","0.505407","0","1"],
        //                 ],
        //                 "ts": "1621438475342"
        //             }
        //         ]
        //     }
        //
        const data = this.safeList(response, 'data', []);
        const first = this.safeDict(data, 0, {});
        const timestamp = this.safeInteger(first, 'ts');
        return this.parseOrderBook(first, symbol, timestamp);
    }
    parseTicker(ticker, market = undefined) {
        //
        // response similar for REST & WS
        //
        //     {
        //         instId: "ADA-USDT",
        //         ts: "1707736811486",
        //         last: "0.5315",
        //         lastSize: "4",
        //         askPrice: "0.5318",
        //         askSize: "248",
        //         bidPrice: "0.5315",
        //         bidSize: "63",
        //         open24h: "0.5555",
        //         high24h: "0.5563",
        //         low24h: "0.5315",
        //         volCurrency24h: "198560100",
        //         vol24h: "1985601",
        //     }
        //
        const timestamp = this.safeInteger(ticker, 'ts');
        const marketId = this.safeString(ticker, 'instId');
        // spot and swap share instIds, so without an explicit market this resolves as swap (the historical default)
        const marketType = (market !== undefined) ? this.safeString(market, 'type') : 'swap';
        const marketResolved = this.safeMarket(marketId, market, '-', marketType);
        const symbol = this.safeString(marketResolved, 'symbol');
        const last = this.safeString(ticker, 'last');
        const open = this.safeString(ticker, 'open24h');
        const spot = marketResolved['spot'];
        const linear = this.safeBool(marketResolved, 'linear', false);
        // vol24h is in contracts for swaps (null for spot), volCurrency24h is in base currency for both spot and linear swaps
        const baseVolume = (spot || linear) ? this.safeString(ticker, 'volCurrency24h') : this.safeString(ticker, 'vol24h');
        const high = this.safeString(ticker, 'high24h');
        const low = this.safeString(ticker, 'low24h');
        return this.safeTicker({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'high': high,
            'low': low,
            'bid': this.safeString(ticker, 'bidPrice'),
            'bidVolume': this.safeString(ticker, 'bidSize'),
            'ask': this.safeString(ticker, 'askPrice'),
            'askVolume': this.safeString(ticker, 'askSize'),
            'vwap': undefined,
            'open': open,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': baseVolume,
            'quoteVolume': undefined,
            'indexPrice': this.safeString(ticker, 'indexPrice'),
            'markPrice': this.safeString(ticker, 'markPrice'),
            'info': ticker,
        }, marketResolved);
    }
    /**
     * @method
     * @name blofin#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://blofin.com/docs#get-tickers
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTicker(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const request = {
            'instId': market['id'],
        };
        const isSpot = this.safeBool(market, 'spot', false);
        if (isSpot) {
            request['instType'] = 'SPOT';
        }
        const response = (isSpot) ? await this.publicGetSpotMarketTickers(this.extend(request, params)) : await this.publicGetMarketTickers(this.extend(request, params));
        const data = this.safeList(response, 'data', []);
        const first = this.safeDict(data, 0, {});
        return this.parseTicker(first, market);
    }
    /**
     * @method
     * @name blofin#fetchMarkPrice
     * @description fetches mark price for the market
     * @see https://docs.blofin.com/index.html#get-mark-price
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.subType] "linear" or "inverse"
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchMarkPrice(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        if (this.safeBool(market, 'spot', false)) {
            // there is no spot mark price endpoint, the spot ticker last price is the closest equivalent
            return await this.fetchTicker(symbol, params);
        }
        const request = {
            'instId': market['id'],
        };
        const response = await this.publicGetMarketMarkPrice(this.extend(request, params));
        const data = this.safeList(response, 'data', []);
        const first = this.safeDict(data, 0, {});
        return this.parseTicker(first, market);
    }
    /**
     * @method
     * @name blofin#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://blofin.com/docs#get-tickers
     * @param {string[]} [symbols] unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', defaults to the type of the first symbol, spot and swap tickers are merged when no symbols and no type are assigned
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    async fetchTickers(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const symbolsNormalized = this.marketSymbols(symbols);
        const typeParam = this.safeString(params, 'type');
        const defaultTypeParam = this.safeString(params, 'defaultType');
        if ((symbolsNormalized === undefined) && (typeParam === undefined) && (defaultTypeParam === undefined)) {
            // no symbols and no explicit type, return tickers for all markets, spot and swap combined
            const spotParams = this.extend(params, { 'type': 'spot' });
            const swapParams = this.extend(params, { 'type': 'swap' });
            const spotTickers = await this.fetchTickers(undefined, spotParams);
            const swapTickers = await this.fetchTickers(undefined, swapParams);
            return this.extend(spotTickers, swapTickers);
        }
        const firstMarket = this.getMarketFromSymbols(symbolsNormalized);
        const [type, query] = this.handleMarketTypeAndParams('fetchTickers', firstMarket, params);
        if ((type !== 'spot') && (type !== 'swap')) {
            throw new errors.NotSupported(this.id + ' fetchTickers() does not support ' + type + ' markets');
        }
        if (symbolsNormalized !== undefined) {
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const symbolMarket = this.market(symbolsNormalized[i]);
                if (this.safeString(symbolMarket, 'type') !== type) {
                    throw new errors.NotSupported(this.id + ' fetchTickers() requires symbols of a single market type, fetch spot and swap tickers separately');
                }
            }
        }
        const request = {};
        if (type === 'spot') {
            request['instType'] = 'SPOT';
        }
        const response = (type === 'spot') ? await this.publicGetSpotMarketTickers(this.extend(request, query)) : await this.publicGetMarketTickers(query);
        const tickers = this.safeList(response, 'data', []);
        // spot and swap share instIds and the spot tickers endpoint returns more rows than there are spot instruments,
        // so resolve each row against markets of the requested type only and skip unknown ids
        const marketsById = {};
        const markets = this.markets;
        const marketSymbolsList = Object.keys(markets);
        for (let i = 0; i < marketSymbolsList.length; i++) {
            const currentMarket = this.safeDict(markets, marketSymbolsList[i], {});
            if (this.safeString(currentMarket, 'type') === type) {
                marketsById[this.safeString(currentMarket, 'id', '')] = currentMarket;
            }
        }
        const result = {};
        for (let i = 0; i < tickers.length; i++) {
            const ticker = this.safeDict(tickers, i, {});
            const marketId = this.safeString(ticker, 'instId');
            const tickerMarket = this.safeDict(marketsById, marketId);
            if (tickerMarket === undefined) {
                continue;
            }
            const tickerSymbol = this.safeString(tickerMarket, 'symbol', '');
            if ((symbolsNormalized === undefined) || this.inArray(tickerSymbol, symbolsNormalized)) {
                result[tickerSymbol] = this.parseTicker(ticker, tickerMarket);
            }
        }
        return result;
    }
    parseTrade(trade, market = undefined) {
        //
        // fetch trades (response similar for REST & WS)
        //
        //   {
        //       "tradeId": "3263934920",
        //       "instId": "LTC-USDT",
        //       "price": "67.87",
        //       "size": "1",
        //       "side": "buy",
        //       "ts": "1707232020854"
        //   }
        //
        // my trades
        //   {
        //       "instId": "LTC-USDT",
        //       "tradeId": "1440847",
        //       "orderId": "2075705202",
        //       "fillPrice": "67.850000000000000000",
        //       "fillSize": "1.000000000000000000",
        //       "fillPnl": "0.000000000000000000",
        //       "side": "buy",
        //       "positionSide": "net",
        //       "fee": "0.040710000000000000",
        //       "ts": "1707224678878",
        //       "brokerId": ""
        //   }
        //
        // fetchMyTrades spot
        //     {
        //         "instId": "DOGE-USDT",
        //         "tradeId": "6000001623870",
        //         "orderId": "6000011777113",
        //         "fillPrice": "0.091480000000000000",
        //         "fillSize": "30.000000000000000000",
        //         "fillPnl": null,
        //         "side": "buy",
        //         "fee": "0.030000000000000000",
        //         "ts": "1775213753407",
        //         "brokerId": null,
        //         "feeCurrency": "base_currency"
        //     }
        //
        const id = this.safeString(trade, 'tradeId');
        const marketId = this.safeString(trade, 'instId');
        // spot and swap share instIds: an explicit market wins, spot my-trades are marked by feeCurrency, otherwise swap
        const feeCurrencyRaw = this.safeString(trade, 'feeCurrency');
        let marketType = 'swap';
        if (market !== undefined) {
            marketType = this.safeString(market, 'type');
        }
        else if (feeCurrencyRaw !== undefined) {
            marketType = 'spot';
        }
        const marketResolved = this.safeMarket(marketId, market, '-', marketType);
        const symbol = this.safeString(marketResolved, 'symbol');
        const timestamp = this.safeInteger(trade, 'ts');
        const price = this.safeString2(trade, 'price', 'fillPrice');
        const amount = this.safeString2(trade, 'size', 'fillSize');
        const side = this.safeString(trade, 'side');
        const orderId = this.safeString(trade, 'orderId');
        const feeCost = this.safeString(trade, 'fee');
        let fee = undefined;
        let feeCurrency = this.safeString(trade, 'feeCurrency');
        const isSpot = feeCurrency !== undefined;
        if (feeCurrency === undefined) {
            feeCurrency = this.safeString(marketResolved, 'settle');
        }
        else if (feeCurrency === 'base_currency') {
            feeCurrency = this.safeString(marketResolved, 'base');
        }
        else if (feeCurrency === 'quote_currency') {
            feeCurrency = this.safeString(marketResolved, 'quote');
        }
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
                'currency': feeCurrency,
            };
        }
        if (isSpot) {
            const spotBase = this.safeString(marketResolved, 'base', '');
            const spotQuote = this.safeString(marketResolved, 'quote', '');
            const spotSymbol = spotBase + '/' + spotQuote;
            const cost = this.parseNumber(Precise["default"].stringMul(price, amount));
            const result = {
                'info': trade,
                'timestamp': timestamp,
                'datetime': this.iso8601(timestamp),
                'symbol': spotSymbol,
                'id': id,
                'order': orderId,
                'type': undefined,
                'takerOrMaker': undefined,
                'side': side,
                'price': this.parseNumber(price),
                'amount': this.parseNumber(amount),
                'cost': cost,
                'fee': {
                    'cost': this.parseNumber(feeCost),
                    'currency': feeCurrency,
                },
            };
            return result;
        }
        else {
            return this.safeTrade({
                'info': trade,
                'timestamp': timestamp,
                'datetime': this.iso8601(timestamp),
                'symbol': symbol,
                'id': id,
                'order': orderId,
                'type': undefined,
                'takerOrMaker': undefined,
                'side': side,
                'price': price,
                'amount': amount,
                'cost': undefined,
                'fee': fee,
            }, marketResolved);
        }
    }
    /**
     * @method
     * @name blofin#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://blofin.com/docs#get-trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    async fetchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        // the endpoint returns the latest trades only and ignores 'after' / 'before', so there is no cursor to paginate with
        const paramsNoPaginate = this.omit(params, 'paginate');
        const market = this.market(symbol);
        const request = {
            'instId': market['id'],
        };
        if (limit !== undefined) {
            request['limit'] = limit; // default 100
        }
        const [method, paramsMethod] = this.handleOptionStringAndParams(paramsNoPaginate, 'fetchTrades', 'method', 'publicGetMarketTrades');
        const isSpot = this.safeBool(market, 'spot', false);
        if (isSpot) {
            request['instType'] = 'SPOT';
        }
        else if (method !== 'publicGetMarketTrades') {
            return this.parseTrades([], market, since, limit);
        }
        const response = (isSpot) ? await this.publicGetSpotMarketTrades(this.extend(request, paramsMethod)) : await this.publicGetMarketTrades(this.extend(request, paramsMethod));
        const data = this.safeList(response, 'data', []);
        return this.parseTrades(data, market, since, limit);
    }
    parseOHLCV(ohlcv, market = undefined) {
        //
        //     [
        //         "1678928760000", // timestamp
        //         "24341.4", // open
        //         "24344", // high
        //         "24313.2", // low
        //         "24323", // close
        //         "628", // contract volume
        //         "2.5819", // base volume
        //         "62800", // quote volume
        //         "0" // candlestick state
        //     ]
        //
        return [
            this.safeInteger(ohlcv, 0),
            this.safeNumber(ohlcv, 1),
            this.safeNumber(ohlcv, 2),
            this.safeNumber(ohlcv, 3),
            this.safeNumber(ohlcv, 4),
            this.safeNumber(ohlcv, 6),
        ];
    }
    /**
     * @method
     * @name blofin#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://blofin.com/docs#get-candlesticks
     * @see https://docs.blofin.com/index.html#get-mark-price-candlesticks
     * @see https://docs.blofin.com/index.html#get-index-candlesticks
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @param {string} [params.price] "mark" or "index" for mark price and index price candles
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    async fetchOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        const [paginate, query] = this.handleOptionBoolAndParams(params, 'fetchOHLCV', 'paginate', false);
        const isSpot = this.safeBool(market, 'spot', false);
        const price = this.safeString(query, 'price');
        if (isSpot && (price !== undefined)) {
            throw new errors.NotSupported(this.id + ' fetchOHLCV() does not support mark or index candles for spot markets');
        }
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic('fetchOHLCV', symbol, since, limit, timeframe, query, 100);
        }
        const limitResolved = (limit === undefined) ? 100 : limit; // default 100, max 100
        const request = {
            'instId': market['id'],
            'bar': this.safeString(this.timeframes, timeframe, timeframe),
            'limit': limitResolved,
        };
        if (since !== undefined) {
            const durationInMilliseconds = this.parseTimeframe(timeframe) * 1000;
            request['before'] = Math.max(since - 1, 0);
            request['after'] = this.sum(since, durationInMilliseconds * limitResolved);
        }
        const until = this.safeInteger(query, 'until');
        if (until !== undefined) {
            request['after'] = until;
        }
        if (isSpot) {
            request['instType'] = 'SPOT';
        }
        const requestParams = this.extend(request, this.omit(query, ['until', 'price']));
        let data = [];
        if (isSpot) {
            const spotResponse = await this.publicGetSpotMarketCandles(requestParams);
            data = this.safeList(spotResponse, 'data', []);
        }
        else if (price === 'mark') {
            const markResponse = await this.publicGetMarketMarkPriceCandles(requestParams);
            data = this.safeList(markResponse, 'data', []);
        }
        else if (price === 'index') {
            const indexResponse = await this.publicGetMarketIndexCandles(requestParams);
            data = this.safeList(indexResponse, 'data', []);
        }
        else {
            const response = await this.publicGetMarketCandles(requestParams);
            data = this.safeList(response, 'data', []);
        }
        return this.parseOHLCVs(data, market, timeframe, since, limitResolved);
    }
    /**
     * @method
     * @name blofin#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://blofin.com/docs#get-funding-rate-history
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure} to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @param {int} [params.until] timestamp in ms of the latest funding rate to fetch
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    async fetchFundingRateHistory(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchFundingRateHistory');
        let paginate = false;
        let query = {};
        [paginate, query] = this.handleOptionBoolAndParams(params, 'fetchFundingRateHistory', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchFundingRateHistory', symbol, since, limit, query, 100);
        }
        const request = {
            'instId': market['id'],
        };
        if (since !== undefined) {
            request['before'] = Math.max(since - 1, 0);
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const until = this.safeInteger(query, 'until');
        if (until !== undefined) {
            request['after'] = until;
            query = this.omit(query, 'until');
        }
        const response = await this.publicGetMarketFundingRateHistory(this.extend(request, query));
        const rates = [];
        const data = this.safeList(response, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const rate = this.safeDict(data, i, {});
            const timestamp = this.safeInteger(rate, 'fundingTime');
            rates.push({
                'info': rate,
                'symbol': market['symbol'],
                'fundingRate': this.safeNumber(rate, 'fundingRate'),
                'timestamp': timestamp,
                'datetime': this.iso8601(timestamp),
            });
        }
        const sorted = this.sortBy(rates, 'timestamp');
        return this.filterBySymbolSinceLimit(sorted, market['symbol'], since, limit);
    }
    parseFundingRate(contract, market = undefined) {
        //
        //    {
        //        "fundingRate": "0.00027815",
        //        "fundingTime": "1634256000000",
        //        "instId": "BTC-USD-SWAP",
        //    }
        //
        const marketId = this.safeString(contract, 'instId');
        const symbol = this.safeSymbol(marketId, market, undefined, 'swap');
        const fundingTime = this.safeInteger(contract, 'fundingTime');
        const fundingInterval = this.safeString(contract, 'fundingInterval');
        const intervalUnits = {
            'hour': 'h',
            'minute': 'm',
        };
        const intervalUnit = this.safeString(intervalUnits, this.safeString(contract, 'fundingIntervalUnit'));
        let intervalString = undefined;
        if ((fundingInterval !== undefined) && (intervalUnit !== undefined)) {
            intervalString = fundingInterval + intervalUnit;
        }
        // > The current interest is 0.
        return {
            'info': contract,
            'symbol': symbol,
            'markPrice': undefined,
            'indexPrice': undefined,
            'interestRate': this.parseNumber('0'),
            'estimatedSettlePrice': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'fundingRate': this.safeNumber(contract, 'fundingRate'),
            'fundingTimestamp': fundingTime,
            'fundingDatetime': this.iso8601(fundingTime),
            'nextFundingRate': undefined,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': intervalString,
        };
    }
    /**
     * @method
     * @name blofin#fetchFundingRate
     * @description fetch the current funding rate
     * @see https://blofin.com/docs#get-funding-rate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    async fetchFundingRate(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchFundingRate');
        if (!market['swap']) {
            throw new errors.ExchangeError(this.id + ' fetchFundingRate() is only valid for swap markets');
        }
        const request = {
            'instId': market['id'],
        };
        const response = await this.publicGetMarketFundingRate(this.extend(request, params));
        //
        //    {
        //        "code": "0",
        //        "data": [
        //            {
        //                "fundingRate": "0.00027815",
        //                "fundingTime": "1634256000000",
        //                "instId": "BTC-USD-SWAP",
        //            }
        //        ],
        //        "msg": ""
        //    }
        //
        const data = this.safeList(response, 'data', []);
        const entry = this.safeDict(data, 0, {});
        return this.parseFundingRate(entry, market);
    }
    parseBalanceByType(response) {
        const data = this.safeList(response, 'data');
        if (data !== undefined) {
            return this.parseFundingBalance(response);
        }
        else {
            return this.parseBalance(response);
        }
    }
    parseBalance(response) {
        //
        // "data" similar for REST & WS
        //
        // {
        //     "code": "0",
        //     "msg": "success",
        //     "data": {
        //         "ts": "1697021343571",
        //         "totalEquity": "10011254.077985990315787910",
        //         "isolatedEquity": "861.763132108800000000",
        //         "details": [
        //             {
        //                 "currency": "USDT",
        //                 "equity": "10014042.988958415234430699548",
        //                 "balance": "10013119.885958415234430699",
        //                 "ts": "1697021343571",
        //                 "isolatedEquity": "862.003200000000000000048",
        //                 "available": "9996399.4708691159703362725",
        //                 "availableEquity": "9996399.4708691159703362725",
        //                 "frozen": "15805.149672632597427761",
        //                 "orderFrozen": "14920.994472632597427761",
        //                 "equityUsd": "10011254.077985990315787910",
        //                 "isolatedUnrealizedPnl": "-22.151999999999999999952",
        //                 "bonus": "0" // present only in REST
        //                 "unrealizedPnl": "0" // present only in WS
        //             }
        //         ]
        //     }
        // }
        //
        const result = { 'info': response };
        const data = this.safeDict(response, 'data', {});
        const timestamp = this.safeInteger(data, 'ts');
        const details = this.safeList(data, 'details', []);
        for (let i = 0; i < details.length; i++) {
            const balance = this.safeDict(details, i);
            const code = this.safeCurrencyCode(this.safeString(balance, 'currency'));
            const account = this.account();
            // it may be incorrect to use total, free and used for swap accounts
            const eq = this.safeString(balance, 'equity');
            const availEq = this.safeString(balance, 'available');
            if ((eq === undefined) || (availEq === undefined)) {
                account['free'] = this.safeString(balance, 'availableEquity');
                account['used'] = this.safeString(balance, 'frozen');
            }
            else {
                account['total'] = eq;
                account['free'] = availEq;
            }
            result[code] = account;
        }
        result['timestamp'] = timestamp;
        result['datetime'] = this.iso8601(timestamp);
        return this.safeBalance(result);
    }
    parseFundingBalance(response) {
        //
        //  {
        //      "code": "0",
        //      "msg": "success",
        //      "data": [
        //          {
        //              "currency": "USDT",
        //              "balance": "10012514.919418081548717298",
        //              "available": "9872132.414278782284622898",
        //              "frozen": "138556.471805965930761067",
        //              "bonus": "0"
        //          }
        //      ]
        //  }
        //
        const result = { 'info': response };
        const data = this.safeList(response, 'data', []);
        for (let i = 0; i < data.length; i++) {
            const balance = this.safeDict(data, i);
            const code = this.safeCurrencyCode(this.safeString(balance, 'currency'));
            const account = this.account();
            // it may be incorrect to use total, free and used for swap accounts
            account['total'] = this.safeString(balance, 'balance');
            account['free'] = this.safeString(balance, 'available');
            account['used'] = this.safeString(balance, 'frozen');
            result[code] = account;
        }
        return this.safeBalance(result);
    }
    parseTradingFee(fee, market = undefined) {
        return {
            'info': fee,
            'symbol': this.safeSymbol(undefined, market),
            // blofin returns the fees as negative values opposed to other exchanges, so the sign needs to be flipped
            'maker': this.parseNumber(Precise["default"].stringNeg(this.safeString2(fee, 'maker', 'makerU'))),
            'taker': this.parseNumber(Precise["default"].stringNeg(this.safeString2(fee, 'taker', 'takerU'))),
            'percentage': undefined,
            'tierBased': undefined,
        };
    }
    /**
     * @method
     * @name blofin#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://blofin.com/docs#get-balance
     * @see https://blofin.com/docs#get-futures-account-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountType] the type of account to fetch the balance for, either 'funding' or 'futures'  or 'copy_trading' or 'earn'
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    async fetchBalance(params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [accountType, paramsAccountType] = this.handleOptionStringAndParams2(params, 'fetchBalance', 'accountType', 'type');
        const request = {};
        if (accountType !== undefined && accountType !== 'swap') {
            const parsedAccountType = this.safeString(this.options['accountsByType'], accountType, accountType);
            request['accountType'] = parsedAccountType;
            const assets = await this.privateGetAssetBalances(this.extend(request, paramsAccountType));
            return this.parseBalanceByType(assets);
        }
        const response = await this.privateGetAccountBalance(this.extend(request, paramsAccountType));
        return this.parseBalanceByType(response);
    }
    createOrderRequest(symbol, type, side, amount, price = undefined, params = {}) {
        if (type === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' requires a type argument');
        }
        if (side === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' requires a side argument');
        }
        const market = this.market(symbol);
        const request = {
            'instId': market['id'],
            'side': side,
            'orderType': type,
            'size': this.amountToPrecision(symbol, amount),
            'brokerId': this.safeString(this.options, 'brokerId', 'ec6dd3a7dd982d0b'),
        };
        let marginMode = undefined;
        let query = {};
        [marginMode, query] = this.handleMarginModeAndParams('createOrder', params, 'cross');
        request['marginMode'] = marginMode;
        const triggerPriceAny = this.safeStringN(query, ['triggerPrice', 'stopLossPrice', 'takeProfitPrice']);
        const triggerPriceSlTp = this.safeString2(query, 'stopLossPrice', 'takeProfitPrice');
        const timeInForce = this.safeString(query, 'timeInForce', 'GTC');
        const isHedged = this.safeBool(query, 'hedged', false);
        if (isHedged) {
            request['positionSide'] = (side === 'buy') ? 'long' : 'short';
        }
        const isMarketOrder = type === 'market';
        query = this.omit(query, ['timeInForce']);
        const ioc = (timeInForce === 'IOC') || (type === 'ioc');
        const fok = (timeInForce === 'FOK') || (type === 'fok');
        const marketIOC = (isMarketOrder && ioc);
        if (isMarketOrder || marketIOC) {
            request['orderType'] = 'market';
        }
        else {
            let key = 'price';
            if (triggerPriceAny !== undefined) {
                key = 'orderPrice';
            }
            request[key] = this.priceToPrecision(symbol, price);
        }
        let postOnly = false;
        [postOnly, query] = this.handlePostOnly(isMarketOrder, type === 'post_only', query);
        if (postOnly) {
            request['orderType'] = 'post_only';
        }
        else if (ioc && !marketIOC) {
            request['orderType'] = 'ioc';
        }
        else if (fok && !isMarketOrder) {
            request['orderType'] = 'fok';
        }
        const stopLoss = this.safeDict(query, 'stopLoss');
        const takeProfit = this.safeDict(query, 'takeProfit');
        query = this.omit(query, ['stopLoss', 'takeProfit', 'hedged']);
        const hasStopLoss = stopLoss !== undefined;
        const hasTakeProfit = takeProfit !== undefined;
        if (hasStopLoss || hasTakeProfit) {
            if (hasStopLoss) {
                const slTriggerPrice = this.safeString2(stopLoss, 'triggerPrice', 'stopPrice');
                request['slTriggerPrice'] = this.priceToPrecision(symbol, slTriggerPrice);
                const slOrderPrice = this.safeString(stopLoss, 'price', '-1');
                request['slOrderPrice'] = this.priceToPrecision(symbol, slOrderPrice);
            }
            if (hasTakeProfit) {
                const tpTriggerPrice = this.safeString2(takeProfit, 'triggerPrice', 'stopPrice');
                request['tpTriggerPrice'] = this.priceToPrecision(symbol, tpTriggerPrice);
                const tpPrice = this.safeString(takeProfit, 'price', '-1');
                request['tpOrderPrice'] = this.priceToPrecision(symbol, tpPrice);
            }
        }
        else if (triggerPriceAny !== undefined) {
            request['orderType'] = 'trigger';
            request['triggerPrice'] = this.priceToPrecision(symbol, triggerPriceAny);
            if (isMarketOrder) {
                request['orderPrice'] = '-1';
            }
            if (triggerPriceSlTp !== undefined) {
                request['reduceOnly'] = true;
            }
            query = this.omit(query, ['stopLossPrice', 'takeProfitPrice', 'triggerPrice']);
        }
        return this.extend(request, query);
    }
    parseOrderStatus(status) {
        const statuses = {
            'canceled': 'canceled',
            'order_failed': 'canceled',
            'live': 'open',
            'partially_filled': 'open',
            'filled': 'closed',
            'effective': 'closed',
        };
        return this.safeString(statuses, status, status);
    }
    parseOrder(order, market = undefined) {
        //
        // response similar for REST & WS
        //
        // {
        //     "orderId": "2075628533",
        //     "clientOrderId": "",
        //     "instId": "LTC-USDT",
        //     "marginMode": "cross",
        //     "positionSide": "net",
        //     "side": "buy",
        //     "orderType": "market",
        //     "price": "0.000000000000000000",
        //     "size": "1.000000000000000000",
        //     "reduceOnly": "true",
        //     "leverage": "3",
        //     "state": "filled",
        //     "filledSize": "1.000000000000000000",
        //     "pnl": "-0.050000000000000000",
        //     "averagePrice": "68.110000000000000000",
        //     "fee": "0.040866000000000000",
        //     "createTime": "1706891359010",
        //     "updateTime": "1706891359098",
        //     "orderCategory": "normal",
        //     "tpTriggerPrice": null,
        //     "tpOrderPrice": null,
        //     "slTriggerPrice": null,
        //     "slOrderPrice": null,
        //     "cancelSource": "not_canceled",
        //     "cancelSourceReason": null,
        //     "brokerId": "ec6dd3a7dd982d0b"
        //     "filled_amount": "1.000000000000000000", // filledAmount in "ws" watchOrders
        //     "cancelSource": "", // only in WS
        //     "instType": "SWAP", // only in WS
        // }
        //
        const id = this.safeStringN(order, ['tpslId', 'orderId', 'algoId']);
        const timestamp = this.safeInteger(order, 'createTime');
        const lastUpdateTimestamp = this.safeInteger(order, 'updateTime');
        const lastTradeTimestamp = this.safeInteger(order, 'fillTime');
        const side = this.safeString(order, 'side');
        let type = this.safeString(order, 'orderType');
        let postOnly = undefined;
        let timeInForce = undefined;
        if (type === 'post_only') {
            postOnly = true;
            type = 'limit';
        }
        else if (type === 'fok') {
            timeInForce = 'FOK';
            type = 'limit';
        }
        else if (type === 'ioc') {
            timeInForce = 'IOC';
            type = 'limit';
        }
        else if (type === 'conditional') {
            type = 'trigger';
        }
        const marketId = this.safeString(order, 'instId');
        // spot and swap share instIds: an explicit market wins, then the instType field when present, otherwise swap
        let marketType = this.safeStringLower(order, 'instType');
        if (market !== undefined) {
            marketType = this.safeString(market, 'type');
        }
        else if (marketType === undefined) {
            marketType = 'swap';
        }
        const marketResolved = this.safeMarket(marketId, market, undefined, marketType);
        const symbol = this.safeSymbol(marketId, marketResolved, '-');
        const filled = this.safeString(order, 'filledSize');
        let price = this.safeStringN(order, ['px', 'price', 'orderPrice']);
        if (price === '-1') {
            price = undefined; // trigger orders send orderPrice -1 for market execution
        }
        const average = this.safeString(order, 'averagePrice');
        const status = this.parseOrderStatus(this.safeString(order, 'state'));
        const feeCostString = this.safeString(order, 'fee');
        const amount = this.safeString(order, 'size');
        const baseAmount = Precise["default"].stringMul(this.safeString(marketResolved, 'contractSize'), filled);
        let cost = undefined;
        if (average !== undefined) {
            cost = Precise["default"].stringMul(average, baseAmount);
        }
        // spot market buy: "sz" can refer either to base currency units or to quote currency units
        let fee = undefined;
        if (feeCostString !== undefined) {
            const feeCostSigned = Precise["default"].stringAbs(feeCostString);
            let feeCurrencyCode = this.safeCurrencyCode(this.safeString(order, 'feeCcy'));
            if (feeCurrencyCode === undefined) {
                feeCurrencyCode = this.safeString(marketResolved, 'settle');
            }
            fee = {
                'cost': this.parseNumber(feeCostSigned),
                'currency': feeCurrencyCode,
            };
        }
        let clientOrderId = this.safeString(order, 'clientOrderId');
        if ((clientOrderId !== undefined) && (clientOrderId.length < 1)) {
            clientOrderId = undefined; // fix empty clientOrderId string
        }
        // unified stopLossPrice/takeProfitPrice are the trigger prices (createOrder sends them as sl/tpTriggerPrice)
        const stopLossPrice = this.safeNumber(order, 'slTriggerPrice');
        const takeProfitPrice = this.safeNumber(order, 'tpTriggerPrice');
        const reduceOnlyRaw = this.safeString(order, 'reduceOnly');
        const reduceOnly = (reduceOnlyRaw === 'true');
        return this.safeOrder({
            'info': order,
            'id': id,
            'clientOrderId': clientOrderId,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'lastTradeTimestamp': lastTradeTimestamp,
            'lastUpdateTimestamp': lastUpdateTimestamp,
            'symbol': symbol,
            'type': type,
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'side': side,
            'price': price,
            'triggerPrice': this.safeNumber(order, 'triggerPrice'),
            'stopLossPrice': stopLossPrice,
            'takeProfitPrice': takeProfitPrice,
            'average': average,
            'cost': cost,
            'amount': amount,
            'filled': filled,
            'remaining': undefined,
            'status': status,
            'fee': fee,
            'trades': undefined,
            'reduceOnly': reduceOnly,
        }, marketResolved);
    }
    /**
     * @method
     * @name blofin#createOrder
     * @description create a trade order
     * @see https://blofin.com/docs#place-order
     * @see https://blofin.com/docs#place-tpsl-order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit' or 'post_only' or 'ioc' or 'fok'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.triggerPrice] the trigger price for a trigger order
     * @param {bool} [params.reduceOnly] a mark to reduce the position size for margin, swap and future orders
     * @param {bool} [params.postOnly] true to place a post only order
     * @param {string} [params.marginMode] 'cross' or 'isolated', default is 'cross'
     * @param {float} [params.stopLossPrice] stop loss trigger price (will use privatePostTradeOrderTpsl)
     * @param {float} [params.takeProfitPrice] take profit trigger price (will use privatePostTradeOrderTpsl)
     * @param {string} [params.positionSide] *stopLossPrice/takeProfitPrice orders only* 'long' or 'short' or 'net' default is 'net'
     * @param {boolean} [params.hedged] if true, the positionSide will be set to long/short instead of net, default is false
     * @param {string} [params.clientOrderId] a unique id for the order
     * @param {object} [params.takeProfit] *takeProfit object in params* containing the triggerPrice at which the attached take profit order will be triggered
     * @param {float} [params.takeProfit.triggerPrice] take profit trigger price
     * @param {float} [params.takeProfit.price] take profit order price (if not provided the order will be a market order)
     * @param {object} [params.stopLoss] *stopLoss object in params* containing the triggerPrice at which the attached stop loss order will be triggered
     * @param {float} [params.stopLoss.triggerPrice] stop loss trigger price
     * @param {float} [params.stopLoss.price] stop loss order price (if not provided the order will be a market order)
     * @param {float} [params.tpsl] whether to force to send the order to the combined TPSL oco order endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async createOrder(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'createOrder');
        const isStopLossPriceDefined = this.safeString(params, 'stopLossPrice') !== undefined;
        const isTakeProfitPriceDefined = this.safeString(params, 'takeProfitPrice') !== undefined;
        const isTriggerOrder = this.safeString(params, 'triggerPrice') !== undefined;
        const [isTpslEndpoint, paramsTpsl] = this.handleOptionBoolAndParams(params, 'createOrder', 'tpsl', false);
        const isCombinedSlTp = (isStopLossPriceDefined && isTakeProfitPriceDefined) || isTpslEndpoint;
        const isSlOrTp = isStopLossPriceDefined || isTakeProfitPriceDefined;
        const reduceOnly = this.safeBool(paramsTpsl, 'reduceOnly');
        if (reduceOnly !== undefined) {
            paramsTpsl['reduceOnly'] = reduceOnly ? 'true' : 'false';
        }
        if (isCombinedSlTp) {
            const tpslRequest = this.createTpslOrderRequest(symbol, type, side, amount, price, paramsTpsl);
            const tpslResponse = await this.privatePostTradeOrderTpsl(tpslRequest);
            const tpslData = this.safeDict(tpslResponse, 'data', {});
            return this.parseOrder(this.extend({}, tpslData), market);
        }
        const request = this.createOrderRequest(symbol, type, side, amount, price, paramsTpsl);
        if (isTriggerOrder || isSlOrTp) {
            const algoResponse = await this.privatePostTradeOrderAlgo(request);
            const algoData = this.safeDict(algoResponse, 'data', {});
            return this.parseOrder(this.extend({}, algoData), market);
        }
        const response = await this.privatePostTradeOrder(request);
        const data = this.safeList(response, 'data', []);
        const first = this.safeDict(data, 0);
        const order = this.parseOrder(this.extend({}, first), market);
        order['type'] = type;
        order['side'] = side;
        return order;
    }
    createTpslOrderRequest(symbol, type, side, amount = undefined, price = undefined, params = {}) {
        const market = this.market(symbol);
        const hedged = this.safeBool(params, 'hedged', false);
        let positionSide = 'net';
        if (hedged) {
            positionSide = (side === 'buy') ? 'short' : 'long';
        }
        const request = {
            'instId': market['id'],
            'side': side,
            'positionSide': positionSide,
            'brokerId': this.safeString(this.options, 'brokerId', 'ec6dd3a7dd982d0b'),
            'reduceOnly': this.safeBool(params, 'reduceOnly', true), // this is TP &  SL protective order, so it should be reduceOnly by default
        };
        if (amount !== undefined) {
            request['size'] = this.amountToPrecision(symbol, amount);
        }
        const marginMode = this.safeString(params, 'marginMode', 'cross'); // cross or isolated
        if (marginMode !== 'cross' && marginMode !== 'isolated') {
            throw new errors.BadRequest(this.id + ' createTpslOrder() requires a marginMode parameter that must be either cross or isolated');
        }
        const stopLossPrice = this.safeString(params, 'stopLossPrice');
        const takeProfitPrice = this.safeString(params, 'takeProfitPrice');
        if (stopLossPrice !== undefined) {
            request['slTriggerPrice'] = this.priceToPrecision(symbol, stopLossPrice);
            if (type === 'market') {
                request['slOrderPrice'] = '-1';
            }
            else {
                const slLimitPrice = this.safeString(params, 'stopLossLimitPrice');
                if (slLimitPrice === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' createTpslOrder() requires a "stopLossLimitPrice" parameter (instead of "price" argument) for stop loss orders when the order type is not market');
                }
                request['slOrderPrice'] = this.priceToPrecision(symbol, slLimitPrice);
            }
        }
        if (takeProfitPrice !== undefined) {
            request['tpTriggerPrice'] = this.priceToPrecision(symbol, takeProfitPrice);
            if (type === 'market') {
                request['tpOrderPrice'] = '-1';
            }
            else {
                const tpLimitPrice = this.safeString(params, 'takeProfitLimitPrice');
                if (tpLimitPrice === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' createTpslOrder() requires a "takeProfitLimitPrice" parameter (instead of "price" argument) for take profit orders when the order type is not market');
                }
                request['tpOrderPrice'] = this.priceToPrecision(symbol, tpLimitPrice);
            }
        }
        request['marginMode'] = marginMode;
        // the limit prices are consumed only when the order type is not market
        const consumedKeys = ['stopLossPrice', 'takeProfitPrice', 'reduceOnly', 'hedged'];
        if ((stopLossPrice !== undefined) && (type !== 'market')) {
            consumedKeys.push('stopLossLimitPrice');
        }
        if ((takeProfitPrice !== undefined) && (type !== 'market')) {
            consumedKeys.push('takeProfitLimitPrice');
        }
        return this.extend(request, this.omit(params, consumedKeys));
    }
    /**
     * @method
     * @name blofin#cancelOrder
     * @description cancels an open order
     * @see https://blofin.com/docs#cancel-order
     * @see https://blofin.com/docs#cancel-tpsl-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.trigger] True if cancelling a trigger/conditional
     * @param {boolean} [params.tpsl] True if cancelling a tpsl order
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrder(id, symbol = undefined, params = {}) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' cancelOrder() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'cancelOrder');
        const request = {
            'instId': market['id'],
        };
        const isTrigger = this.safeBool(params, 'trigger', false);
        const isTpsl = this.safeBool2(params, 'tpsl', 'TPSL', false);
        const clientOrderId = this.safeString(params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['clientOrderId'] = clientOrderId;
        }
        else {
            if ((!isTrigger) && (!isTpsl)) {
                request['orderId'] = this.numberToString(id);
            }
            else if (isTpsl) {
                request['tpslId'] = this.numberToString(id);
            }
            else if (isTrigger) {
                request['algoId'] = this.numberToString(id);
            }
        }
        const query = this.omit(params, ['orderId', 'clientOrderId', 'stop', 'trigger', 'tpsl']);
        if (isTpsl) {
            const tpslResponse = await this.cancelOrders([id], symbol, params);
            const first = this.safeDict(tpslResponse, 0);
            return first;
        }
        else if (isTrigger) {
            const triggerResponse = await this.privatePostTradeCancelAlgo(this.extend(request, query));
            const triggerData = this.safeDict(triggerResponse, 'data');
            return this.parseOrder(this.extend({}, triggerData), market);
        }
        const response = await this.privatePostTradeCancelOrder(this.extend(request, query));
        const data = this.safeList(response, 'data', []);
        const order = this.safeDict(data, 0);
        return this.parseOrder(this.extend({}, order), market);
    }
    /**
     * @method
     * @name blofin#createOrders
     * @description create a list of trade orders
     * @see https://blofin.com/docs#place-multiple-orders
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async createOrders(orders, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const ordersRequests = [];
        for (let i = 0; i < orders.length; i++) {
            const rawOrder = this.safeDict(orders, i);
            const marketId = this.safeString(rawOrder, 'symbol');
            const type = this.safeString(rawOrder, 'type');
            const side = this.safeString(rawOrder, 'side');
            const amount = this.safeNumber(rawOrder, 'amount');
            const price = this.safeNumber(rawOrder, 'price');
            this.checkSpotMarket(this.market(marketId), 'createOrders');
            const orderParams = this.safeDict(rawOrder, 'params', {});
            const extendedParams = this.extend(orderParams, params); // the request does not accept extra params since it's a list, so we're extending each order with the common params
            const orderRequest = this.createOrderRequest(marketId, type, side, amount, price, extendedParams);
            ordersRequests.push(orderRequest);
        }
        const response = await this.privatePostTradeBatchOrders(ordersRequests);
        const data = this.safeList(response, 'data', []);
        return this.parseOrders(data);
    }
    /**
     * @method
     * @name blofin#editOrder
     * @description edit a trade order
     * @see https://docs.blofin.com/index.html#amend-order
     * @see https://docs.blofin.com/index.html#amend-algo-order
     * @see https://docs.blofin.com/index.html#amend-tp%2Fsl-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} [amount] how much of the currency you want to trade in units of the base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] client order id, used instead of the id argument
     * @param {boolean} [params.trigger] True if editing a trigger order
     * @param {boolean} [params.tpsl] True if editing a tpsl order
     * @param {float} [params.triggerPrice] the new trigger price of a trigger order
     * @param {float} [params.stopLossPrice] the new stop loss trigger price of a tpsl order
     * @param {float} [params.takeProfitPrice] the new take profit trigger price of a tpsl order
     * @param {float} [params.stopLossLimitPrice] the new stop loss order price of a tpsl order, when the type is not market
     * @param {float} [params.takeProfitLimitPrice] the new take profit order price of a tpsl order, when the type is not market
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async editOrder(id, symbol, type, side, amount = undefined, price = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'editOrder');
        const request = {
            'instId': market['id'],
        };
        const isTrigger = this.safeBool(params, 'trigger', false);
        const isTpsl = this.safeBool2(params, 'tpsl', 'TPSL', false);
        const clientOrderId = this.safeString(params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['clientOrderId'] = clientOrderId;
        }
        else if (isTpsl) {
            request['tpslId'] = id;
        }
        else if (isTrigger) {
            request['algoId'] = id;
        }
        else {
            request['orderId'] = id;
        }
        if (amount !== undefined) {
            request['newSize'] = this.amountToPrecision(symbol, amount);
        }
        const query = this.omit(params, ['clientOrderId', 'trigger', 'tpsl', 'TPSL', 'triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'stopLossLimitPrice', 'takeProfitLimitPrice']);
        //
        //     {
        //         "code": "0",
        //         "msg": "Order modified",
        //         "data": {
        //             "orderId": "6000004088576",
        //             "clientOrderId": "",
        //             "requestId": "",
        //             "msg": "Order modified",
        //             "code": "0",
        //             "ts": "1795184228537"
        //         }
        //     }
        //
        if (isTpsl) {
            const stopLossPrice = this.safeString(params, 'stopLossPrice');
            if (stopLossPrice !== undefined) {
                request['newSlTriggerPrice'] = this.priceToPrecision(symbol, stopLossPrice);
                const slLimitPrice = this.safeString(params, 'stopLossLimitPrice');
                if (type === 'market') {
                    request['newSlOrderPrice'] = '-1';
                }
                else if (slLimitPrice !== undefined) {
                    request['newSlOrderPrice'] = this.priceToPrecision(symbol, slLimitPrice);
                }
            }
            const takeProfitPrice = this.safeString(params, 'takeProfitPrice');
            if (takeProfitPrice !== undefined) {
                request['newTpTriggerPrice'] = this.priceToPrecision(symbol, takeProfitPrice);
                const tpLimitPrice = this.safeString(params, 'takeProfitLimitPrice');
                if (type === 'market') {
                    request['newTpOrderPrice'] = '-1';
                }
                else if (tpLimitPrice !== undefined) {
                    request['newTpOrderPrice'] = this.priceToPrecision(symbol, tpLimitPrice);
                }
            }
            const tpslResponse = await this.privatePostTradeAmendTpsl(this.extend(request, query));
            return this.parseOrder(this.safeDict(tpslResponse, 'data', {}), market);
        }
        else if (isTrigger) {
            const triggerPrice = this.safeString(params, 'triggerPrice');
            if (triggerPrice !== undefined) {
                request['newTriggerPrice'] = this.priceToPrecision(symbol, triggerPrice);
            }
            if (type === 'market') {
                request['newOrderPrice'] = '-1';
            }
            else if (price !== undefined) {
                request['newOrderPrice'] = this.priceToPrecision(symbol, price);
            }
            const algoResponse = await this.privatePostTradeAmendAlgo(this.extend(request, query));
            return this.parseOrder(this.safeDict(algoResponse, 'data', {}), market);
        }
        else {
            if (price !== undefined) {
                request['newPrice'] = this.priceToPrecision(symbol, price);
            }
            const response = await this.privatePostTradeAmendOrder(this.extend(request, query));
            return this.parseOrder(this.safeDict(response, 'data', {}), market);
        }
    }
    /**
     * @method
     * @name blofin#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://docs.blofin.com/index.html#get-order-detail
     * @see https://docs.blofin.com/index.html#get-tpsl-order-detail
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] client order id, used instead of the id argument
     * @param {boolean} [params.tpsl] True if fetching a tpsl order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOrder(id, symbol = undefined, params = {}) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' fetchOrder() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchOrder');
        const response = await this.requestOrderDetail(id, market['id'], params);
        const data = this.safeDict(response, 'data');
        if (data === undefined) {
            throw new errors.OrderNotFound(this.id + ' fetchOrder() could not find order ' + id);
        }
        return this.parseOrder(data, market);
    }
    async requestOrderDetail(id, marketId, params = {}) {
        const request = {
            'instId': marketId,
        };
        const isTpsl = this.safeBool2(params, 'tpsl', 'TPSL', false);
        const clientOrderId = this.safeString(params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['clientOrderId'] = clientOrderId;
        }
        else if (isTpsl) {
            request['tpslId'] = id;
        }
        else {
            request['orderId'] = id;
        }
        const query = this.omit(params, ['clientOrderId', 'tpsl', 'TPSL']);
        if (isTpsl) {
            return await this.privateGetTradeOrderTpslDetail(this.extend(request, query));
        }
        return await this.privateGetTradeOrderDetail(this.extend(request, query));
    }
    /**
     * @method
     * @name blofin#fetchOpenOrders
     * @description Fetch orders that are still open
     * @see https://blofin.com/docs#get-active-orders
     * @see https://blofin.com/docs#get-active-tpsl-orders
     * @see https://docs.blofin.com/index.html#get-active-algo-orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of  open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] True if fetching trigger or conditional orders
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOpenOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkSpotParams(params, 'fetchOpenOrders');
        if (symbol !== undefined) {
            this.checkSpotMarket(this.market(symbol), 'fetchOpenOrders');
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchOpenOrders', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchOpenOrders', symbol, since, limit, paramsPaginate);
        }
        const request = {};
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
            request['instId'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = limit; // default 100, max 100
        }
        const isTrigger = this.safeBoolN(paramsPaginate, ['stop', 'trigger'], false);
        const isTpSl = this.safeBool2(paramsPaginate, 'tpsl', 'TPSL', false);
        const [method, paramsMethod] = this.handleOptionStringAndParams(paramsPaginate, 'fetchOpenOrders', 'method', 'privateGetTradeOrdersPending');
        const query = this.omit(paramsMethod, ['method', 'stop', 'trigger', 'tpsl', 'TPSL']);
        if ((isTpSl) || (method === 'privateGetTradeOrdersTpslPending')) {
            const tpslResponse = await this.privateGetTradeOrdersTpslPending(this.extend(request, query));
            return this.parseOrders(this.safeList(tpslResponse, 'data', []), market, since, limit);
        }
        else if ((isTrigger) || (method === 'privateGetTradeOrdersAlgoPending')) {
            request['orderType'] = 'trigger';
            const algoResponse = await this.privateGetTradeOrdersAlgoPending(this.extend(request, query));
            return this.parseOrders(this.safeList(algoResponse, 'data', []), market, since, limit);
        }
        const response = await this.privateGetTradeOrdersPending(this.extend(request, query));
        return this.parseOrders(this.safeList(response, 'data', []), market, since, limit);
    }
    /**
     * @method
     * @name blofin#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://blofin.com/docs#get-trade-history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] Timestamp in ms of the latest time to retrieve trades for
     * @param {string} [params.type] 'swap' or 'spot' (defaults to 'swap'), required to fetch spot trade history
     * @param {string} [params.instId] *spot markets only* the market id of the spot market to fetch the trade history for (e.g. 'BTC-USDT')
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async fetchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchMyTrades', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchMyTrades', symbol, since, limit, paramsPaginate);
        }
        const request = {};
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
            request['instId'] = market['id'];
        }
        if (since !== undefined) {
            request['begin'] = since;
        }
        const [requestUntil, paramsUntil] = this.handleUntilOption('end', request, paramsPaginate);
        if (limit !== undefined) {
            requestUntil['limit'] = limit; // default 100, max 100
        }
        const type = 'swap';
        const [typeMarketType, paramsMarketType] = this.handleMarketTypeAndParams('fetchMyTrades', market, paramsUntil, type);
        if (typeMarketType === 'spot') {
            requestUntil['instType'] = 'SPOT';
            //
            //     {
            //         "code": "0",
            //         "msg": "success",
            //         "data": [
            //             {
            //                 "instId": "DOGE-USDT",
            //                 "tradeId": "6000001623870",
            //                 "orderId": "6000011777113",
            //                 "fillPrice": "0.091480000000000000",
            //                 "fillSize": "30.000000000000000000",
            //                 "fillPnl": null,
            //                 "side": "buy",
            //                 "fee": "0.030000000000000000",
            //                 "ts": "1775213753407",
            //                 "brokerId": null,
            //                 "feeCurrency": "base_currency"
            //             }
            //         ]
            //     }
            //
            const spotResponse = await this.privateGetSpotTradeFillsHistory(this.extend(requestUntil, paramsMarketType));
            return this.parseTrades(this.safeList(spotResponse, 'data', []), market, since, limit);
        }
        const response = await this.privateGetTradeFillsHistory(this.extend(requestUntil, paramsMarketType));
        const data = this.safeList(response, 'data', []);
        return this.parseTrades(data, market, since, limit);
    }
    /**
     * @method
     * @name blofin#fetchDeposits
     * @description fetch all deposits made to an account
     * @see https://blofin.com/docs#get-deposite-history
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async fetchDeposits(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchDeposits', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchDeposits', code, since, limit, paramsPaginate);
        }
        const request = {};
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
            request['currency'] = currency['id'];
        }
        if (since !== undefined) {
            request['before'] = Math.max(since - 1, 0);
        }
        if (limit !== undefined) {
            request['limit'] = limit; // default 100, max 100
        }
        const [requestUntil, paramsUntil] = this.handleUntilOption('after', request, paramsPaginate);
        const response = await this.privateGetAssetDepositHistory(this.extend(requestUntil, paramsUntil));
        const data = this.safeList(response, 'data', []);
        return this.parseTransactions(data, currency, since, limit, paramsUntil);
    }
    /**
     * @method
     * @name blofin#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://blofin.com/docs#get-withdraw-history
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    async fetchWithdrawals(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchWithdrawals', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchWithdrawals', code, since, limit, paramsPaginate);
        }
        const request = {};
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
            request['currency'] = currency['id'];
        }
        if (since !== undefined) {
            request['before'] = Math.max(since - 1, 0);
        }
        if (limit !== undefined) {
            request['limit'] = limit; // default 100, max 100
        }
        const [requestUntil, paramsUntil] = this.handleUntilOption('after', request, paramsPaginate);
        const response = await this.privateGetAssetWithdrawalHistory(this.extend(requestUntil, paramsUntil));
        const data = this.safeList(response, 'data', []);
        return this.parseTransactions(data, currency, since, limit, paramsUntil);
    }
    networkCodeToChainId(networkCode, currency = undefined) {
        const aliasedCode = this.safeString(this.options['networkCodeAliases'], networkCode, networkCode);
        const unifiedCode = this.safeString(this.networkAliases, aliasedCode, aliasedCode);
        // prefer the exact chain id from the currencies registry when it is
        // loaded, since some ids are currency-specific (USDT on Optimism)
        if (currency !== undefined) {
            const currencyNetworks = this.safeDict(currency, 'networks', {});
            const currencyNetwork = this.safeDict(currencyNetworks, unifiedCode);
            const currencyNetworkId = this.safeString(currencyNetwork, 'id');
            if (currencyNetworkId !== undefined) {
                return currencyNetworkId;
            }
        }
        // the live venue identifies chains by display names; the suffix
        // family is built here as prefix + space + parenthesized suffix
        // because such literals are not transpiler-safe in source
        const direct = this.safeString(this.options['networks'], unifiedCode);
        if (direct !== undefined) {
            return direct;
        }
        const prefix = this.safeString(this.options['networkPrefixes'], unifiedCode);
        if (prefix !== undefined) {
            const suffix = this.safeString(this.options['networkSuffixes'], unifiedCode, unifiedCode);
            return prefix + ' ' + '(' + suffix + ')';
        }
        return unifiedCode;
    }
    chainIdToNetworkCode(chainId) {
        // live history rows and the currencies registry carry display-name
        // chain ids like Tron with a parenthesized TRC20 suffix (verified
        // live 2026-09-15), while the doc examples still show short forms -
        // parse the suffix when present, fall back to the id maps otherwise
        if (chainId === undefined) {
            return undefined;
        }
        if (chainId.indexOf('(') > -1) {
            // php-safe suffix extraction: split instead of index arithmetic,
            // because a stored strpos result and a two-argument slice do not
            // survive the php conversion (false-vs-int compare; length arg)
            const parts = chainId.split('(');
            const tail = this.safeString(parts, 1, '');
            const tailParts = tail.split(')');
            const suffix = this.safeString(tailParts, 0);
            const suffixCode = this.safeString(this.options['networkCodesBySuffix'], suffix);
            if (suffixCode !== undefined) {
                return suffixCode;
            }
            const prefixes = this.options['networkPrefixes'];
            if ((suffix !== undefined) && (suffix in prefixes)) {
                return suffix;
            }
            // the suffix is not always a chain: 'Optimism (USDT0)' carries
            // the token name (verified live 2026-09-30), resolve by prefix
            const head = this.safeString(parts, 0, '');
            return this.networkIdToCode(head.trim());
        }
        // delegate the paren-free branch to the base resolver so the
        // currency-scoped networks and the deprecated-network-code aliases
        // keep applying alongside options['networksById']
        return this.networkIdToCode(chainId);
    }
    /**
     * @method
     * @name blofin#fetchCurrencies
     * @description fetches all available currencies on an exchange
     * @see https://docs.blofin.com/index.html#get-currencies
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an associative dictionary of currencies
     */
    async fetchCurrencies(params = {}) {
        // GET /asset/currencies is a private endpoint, while fetchCurrencies
        // is invoked from loadMarkets - skip it when no credentials are set
        // and on the demo host, which has no funding account
        if (!this.checkRequiredCredentials(false) || this.isSandboxModeEnabled) {
            return {};
        }
        const response = await this.privateGetAssetCurrencies(params);
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": [
        //             {
        //                 "currency": "USDT",
        //                 "chain": "TRC20",
        //                 "depositMinAmount": "1",
        //                 "depositUnsafeConfirmation": 1,
        //                 "depositConfirmation": 20,
        //                 "withdrawMinAmount": "10",
        //                 "withdrawFee": "1",
        //                 "withdrawPrecision": 8,
        //                 "supportMemo": 0,
        //                 "isDepositAvailable": 1,
        //                 "isWithdrawAvailable": 1,
        //                 "recoveryEtaDeposit": 0,
        //                 "recoveryEtaWithdraw": 0,
        //                 "logo": "https://example.com/usdt.png"
        //             }
        //         ]
        //     }
        //
        // one row per currency + chain pair, group them per currency
        const data = this.safeList(response, 'data', []);
        const dataByCurrencyId = this.groupBy(data, 'currency');
        const keys = Object.keys(dataByCurrencyId);
        const result = {};
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const chains = dataByCurrencyId[key];
            const currencyId = this.safeString(this.safeDict(chains, 0, {}), 'currency');
            const code = this.safeCurrencyCode(currencyId);
            const networks = {};
            const chainsLength = chains.length;
            for (let j = 0; j < chainsLength; j++) {
                const chain = this.safeDict(chains, j);
                const networkId = this.safeString(chain, 'chain');
                const networkCode = this.chainIdToNetworkCode(networkId);
                if (networkCode === undefined) {
                    continue;
                }
                networks[networkCode] = {
                    'id': networkId,
                    'network': networkCode,
                    'active': undefined,
                    'deposit': this.safeInteger(chain, 'isDepositAvailable') === 1,
                    'withdraw': this.safeInteger(chain, 'isWithdrawAvailable') === 1,
                    'fee': this.safeNumber(chain, 'withdrawFee'),
                    'precision': this.parseNumber(this.parsePrecision(this.safeString(chain, 'withdrawPrecision'))),
                    'limits': {
                        'deposit': {
                            'min': this.safeNumber(chain, 'depositMinAmount'),
                            'max': undefined,
                        },
                        'withdraw': {
                            'min': this.safeNumber(chain, 'withdrawMinAmount'),
                            'max': undefined,
                        },
                    },
                    'info': chain,
                };
            }
            if (code !== undefined) {
                result[code] = this.safeCurrencyStructure({
                    'info': chains,
                    'code': code,
                    'id': currencyId,
                    'name': undefined,
                    'active': undefined,
                    'deposit': undefined,
                    'withdraw': undefined,
                    'fee': undefined,
                    'precision': undefined,
                    'limits': {
                        'amount': {
                            'min': undefined,
                            'max': undefined,
                        },
                    },
                    'type': 'crypto',
                    'networks': networks,
                });
            }
        }
        return result;
    }
    /**
     * @method
     * @name blofin#fetchDepositAddress
     * @description fetch the deposit address for a currency associated with this account
     * @see https://docs.blofin.com/index.html#get-deposit-address
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.network] unified network code, required unless the currency has a single network or a default in options['defaultNetworks']
     * @param {string} [params.chain] the exchange-specific chain id, takes precedence over params.network
     * @returns {object} an [address structure]{@link https://docs.ccxt.com/#/?id=address-structure}
     */
    async fetchDepositAddress(code, params = {}) {
        await this.loadMarkets();
        const currency = this.currency(code);
        const request = {
            'currency': currency['id'],
        };
        // same reads as handleNetworkCodeAndParams, kept as typed locals
        let networkCode = this.safeString2(params, 'networkCode', 'network');
        const query = this.omit(params, ['networkCode', 'network']);
        const chain = this.safeString(query, 'chain');
        if (chain === undefined) {
            if (networkCode === undefined) {
                const networks = this.safeDict(currency, 'networks', {});
                const networkKeys = Object.keys(networks);
                const networkKeysLength = networkKeys.length;
                if (networkKeysLength === 1) {
                    networkCode = this.safeString(networkKeys, 0);
                }
                else {
                    networkCode = this.safeString(this.options['defaultNetworks'], currency['code']);
                }
            }
            if (networkCode === undefined) {
                throw new errors.ArgumentsRequired(this.id + ' fetchDepositAddress() requires a params["network"] or params["chain"] for ' + code);
            }
            // the same display-name chain ids that withdrawal-apply and the currencies registry use
            request['chain'] = this.networkCodeToChainId(networkCode, currency);
        }
        const response = await this.privateGetAssetDepositAddress(this.extend(request, query));
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": [
        //             {
        //                 "currency": "USDT",
        //                 "chain": "TRC20",
        //                 "address": "THmWeEJKyb976L76MvrTjeYMyNgiS9aKTu",
        //                 "tag": ""
        //             }
        //         ]
        //     }
        //
        const data = this.safeList(response, 'data', []);
        const first = this.safeDict(data, 0, {});
        const numAddresses = data.length;
        if (numAddresses === 0) {
            const chainId = (chain !== undefined) ? chain : this.safeString(request, 'chain', '');
            throw new errors.InvalidAddress(this.id + ' fetchDepositAddress() returned no address for ' + code + ' on ' + chainId);
        }
        return this.parseDepositAddress(first, currency);
    }
    parseDepositAddress(depositAddress, currency = undefined) {
        const address = this.safeString(depositAddress, 'address');
        const currencyId = this.safeString(depositAddress, 'currency');
        const networkId = this.safeString(depositAddress, 'chain');
        let tag = this.safeString(depositAddress, 'tag');
        if (tag === '') {
            tag = undefined;
        }
        this.checkAddress(address);
        return {
            'info': depositAddress,
            'currency': this.safeCurrencyCode(currencyId, currency),
            'network': this.chainIdToNetworkCode(networkId),
            'address': address,
            'tag': tag,
        };
    }
    /**
     * @method
     * @name blofin#fetchDepositWithdrawFees
     * @description fetch deposit and withdraw fees
     * @see https://docs.blofin.com/index.html#get-currencies
     * @param {string[]} [codes] list of unified currency codes
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [fee structures]{@link https://docs.ccxt.com/#/?id=fee-structure}
     */
    async fetchDepositWithdrawFees(codes = undefined, params = {}) {
        await this.loadMarkets();
        const response = await this.privateGetAssetCurrencies(params);
        const data = this.safeList(response, 'data', []);
        const dataByCurrencyId = this.groupBy(data, 'currency');
        const codesValue = this.marketCodes(codes);
        const keys = Object.keys(dataByCurrencyId);
        const depositWithdrawFees = {};
        for (let i = 0; i < keys.length; i++) {
            const currencyId = keys[i];
            const currency = this.safeCurrency(currencyId);
            const code = this.safeString(currency, 'code');
            if ((codesValue === undefined) || (this.inArray(code, codesValue))) {
                const chains = dataByCurrencyId[currencyId];
                const chainsLength = chains.length;
                const networkFees = {};
                for (let j = 0; j < chainsLength; j++) {
                    const chain = this.safeDict(chains, j);
                    const networkCode = this.chainIdToNetworkCode(this.safeString(chain, 'chain'));
                    if (networkCode === undefined) {
                        continue;
                    }
                    networkFees[networkCode] = {
                        'withdraw': {
                            'fee': this.safeNumber(chain, 'withdrawFee'),
                            'percentage': false,
                        },
                        'deposit': {
                            'fee': undefined,
                            'percentage': undefined,
                        },
                    };
                }
                const feeResult = this.depositWithdrawFee(chains);
                feeResult['networks'] = networkFees;
                if (chainsLength === 1) {
                    // a single network means the currency-level fee is unambiguous
                    const networks = this.safeDict(feeResult, 'networks', {});
                    const networkKeys = Object.keys(networks);
                    const onlyNetwork = this.safeString(networkKeys, 0);
                    if (onlyNetwork !== undefined) {
                        const networkResolved = this.safeDict(networks, onlyNetwork, {});
                        feeResult['withdraw'] = networkResolved['withdraw'];
                    }
                }
                depositWithdrawFees[code] = feeResult;
            }
        }
        return depositWithdrawFees;
    }
    /**
     * @method
     * @name blofin#fetchDeposit
     * @description fetch information on a deposit
     * @see https://docs.blofin.com/index.html#get-deposit-history
     * @param {string} id deposit id
     * @param {string} [code] unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/#/?id=transaction-structure}
     */
    async fetchDeposit(id, code = undefined, params = {}) {
        await this.loadMarkets();
        const request = {
            'depositId': id,
        };
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
            request['currency'] = currency['id'];
        }
        const depositId = this.safeString(request, 'depositId', '');
        const response = await this.privateGetAssetDepositHistory(this.extend(request, params));
        const data = this.safeList(response, 'data', []);
        // only accept a row that matches the requested id, in case the
        // venue ignores the filter and returns the latest records instead
        const dataLength = data.length;
        for (let i = 0; i < dataLength; i++) {
            const entry = this.safeDict(data, i, {});
            if (this.safeString(entry, 'depositId') === depositId) {
                return this.parseTransaction(entry, currency);
            }
        }
        throw new errors.ExchangeError(this.id + ' fetchDeposit() could not find deposit ' + depositId);
    }
    /**
     * @method
     * @name blofin#fetchWithdrawal
     * @description fetch data on a currency withdrawal via the withdrawal id
     * @see https://docs.blofin.com/index.html#get-withdraw-history
     * @param {string} id withdrawal id
     * @param {string} [code] unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientId] look up by the client-supplied id instead, with id set to undefined or ''
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/#/?id=transaction-structure}
     */
    async fetchWithdrawal(id, code = undefined, params = {}) {
        const clientId = this.safeString(params, 'clientId');
        // an undefined or empty id looks the withdrawal up by params['clientId']
        const hasId = (id !== undefined) && (id !== '');
        if (!hasId && (clientId === undefined)) {
            throw new errors.ArgumentsRequired(this.id + ' fetchWithdrawal() requires an id argument or a params["clientId"]');
        }
        await this.loadMarkets();
        let request = {};
        if (hasId) {
            request = {
                'withdrawId': id,
            };
        }
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
            request['currency'] = currency['id'];
        }
        const withdrawId = this.safeString(request, 'withdrawId', '');
        const response = await this.privateGetAssetWithdrawalHistory(this.extend(request, params));
        const data = this.safeList(response, 'data', []);
        // only accept a row that matches the requested id (or clientId), in
        // case the venue ignores the filter and returns the latest records
        const dataLength = data.length;
        for (let i = 0; i < dataLength; i++) {
            const entry = this.safeDict(data, i, {});
            let matches = false;
            if (hasId) {
                matches = (this.safeString(entry, 'withdrawId') === withdrawId);
            }
            else {
                matches = (this.safeString(entry, 'clientId') === clientId);
            }
            if (matches) {
                return this.parseTransaction(entry, currency);
            }
        }
        let reference = withdrawId;
        if (!hasId) {
            reference = this.safeString(params, 'clientId', '');
        }
        throw new errors.ExchangeError(this.id + ' fetchWithdrawal() could not find withdrawal ' + reference);
    }
    /**
     * @method
     * @name blofin#withdraw
     * @description make a withdrawal
     * @see https://docs.blofin.com/index.html#withdrawal
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw, the withdrawal fee is not included and must be reserved on top
     * @param {string} address the address to withdraw to, or a UID / email / phone number for an internal transfer
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
     * @param {string} [params.network] the unified network code for on-chain withdrawals, mapped to the exchange's chain name
     * @param {string} [params.dest] 'onchain' (default) or 'internal' for an internal transfer
     * @param {string} [params.addrType] address type, 1: wallet address, 2: UID, 3: email, 4: mobile phone
     * @param {string} [params.areaCode] area code for the phone number, required when address is a phone number
     * @param {string} [params.clientId] a client-supplied id of up to 32 case-sensitive alphanumerics
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/#/?id=transaction-structure}
     */
    async withdraw(code, amount, address, params = {}) {
        // LIVE API vs DOCS quirks, verified against the venue 2026-09-14:
        // - addrType is documented optional but the live venue rejects
        //   on-chain withdrawals without it: 152001 "Parameter addrType
        //   cannot be empty" - defaulted to 1 below
        // - the chain identifiers accepted here are the DISPLAY NAMES from
        //   GET /asset/currencies ("Tron (TRC20)", "Ethereum (ERC20)", ...);
        //   the short forms shown in the doc examples ("TRC20") are rejected
        //   with 152002 "Invalid parameter" - see options["networks"]
        // - 152002 responses omit the offending field name even though the
        //   error table documents the message as "Parameter {} error"
        let tagValue = undefined;
        let query = {};
        [tagValue, query] = this.handleParamString(params, 'tag');
        await this.loadMarkets();
        const currency = this.currency(code);
        const request = {
            'currency': currency['id'],
            'address': address,
            'amount': this.numberToString(amount),
        };
        const dest = this.safeString(query, 'dest', 'onchain');
        request['dest'] = dest;
        query = this.omit(query, 'dest');
        if (dest === 'onchain') {
            this.checkAddress(address, code, tagValue);
            // the doc's Request Parameters table marks addrType "Required:
            // No", but the live venue rejects on-chain withdrawals without
            // it (152001 "Parameter addrType cannot be empty") - default to
            // 1 = wallet address, callers can override for other kinds
            request['addrType'] = this.safeString(query, 'addrType', '1');
            query = this.omit(query, 'addrType');
        }
        if (tagValue !== undefined) {
            request['tag'] = tagValue;
        }
        // consume the unified network key unconditionally so it never leaks
        // onto the wire; an explicit raw params['chain'] takes precedence
        let networkCode = undefined;
        [networkCode, query] = this.handleNetworkCodeAndParams(query);
        const chain = this.safeString(query, 'chain');
        if (chain === undefined) {
            if (networkCode !== undefined) {
                request['chain'] = this.networkCodeToChainId(networkCode, currency);
            }
            else if (dest === 'onchain') {
                // required for on-chain withdrawals, optional for internal transfers
                throw new errors.ArgumentsRequired(this.id + ' withdraw() requires a params["network"] or params["chain"] for on-chain withdrawals');
            }
        }
        const response = await this.privatePostAssetWithdrawalApply(this.extend(request, query));
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": {
        //             "withdrawId": "a1b2c3d4e5",
        //             "clientId": "broker-20260706-0001"
        //         }
        //     }
        //
        const data = this.safeDict(response, 'data', {});
        // the response carries only withdrawId + clientId, and this class's
        // parseTransaction reads every field from the payload - seed the
        // parsed structure from the request so the unified transaction
        // reflects what was actually submitted
        return this.parseTransaction(this.extend(request, data), currency);
    }
    /**
     * @method
     * @name blofin#fetchLedger
     * @description fetch the history of changes, actions done by the user or operations that altered the balance of the user
     * @see https://blofin.com/docs#get-funds-transfer-history
     * @param {string} [code] unified currency code, default is undefined
     * @param {int} [since] timestamp in ms of the earliest ledger entry, default is undefined
     * @param {int} [limit] max number of ledger entries to return, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated'
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object} a [ledger structure]{@link https://docs.ccxt.com/?id=ledger-entry-structure}
     */
    async fetchLedger(code = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchLedger', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchLedger', code, since, limit, paramsPaginate);
        }
        const request = {};
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        let currency = undefined;
        if (code !== undefined) {
            currency = this.currency(code);
            request['currency'] = currency['id'];
        }
        const [requestUntil, paramsUntil] = this.handleUntilOption('end', request, paramsPaginate);
        const response = await this.privateGetAssetBills(this.extend(requestUntil, paramsUntil));
        const data = this.safeList(response, 'data', []);
        return this.parseLedger(data, currency, since, limit);
    }
    parseTransaction(transaction, currency = undefined) {
        //
        //
        // fetchDeposits
        //
        //     {
        //         "currency": "USDT",
        //         "chain": "TRC20",
        //         "address": "TGfJLtnsh3B9EqekFEBZ1nR14QanBUf5Be",
        //         "txId": "892f4e0c32268b29b2e541ef30d32a30bbf10f902adcc4b1428319ed7c3758fd",
        //         "type": "0",
        //         "amount": "86.975843",
        //         "state": "1",
        //         "ts": "1703163304153",
        //         "tag": null,
        //         "confirm": "16",
        //         "depositId": "36c8e2a7ea184a219de72215a696acaf"
        //     }
        // fetchWithdrawals
        //    {
        //       "currency": "USDT",
        //        "chain": "TRC20",
        //        "address": "TYgB3sVXHPEDQUu288EG1uMFh9Pk2swLgW",
        //        "txId": "1fd5ac52df414d7ea66194cadd9a5b4d2422c2b9720037f66d98207f9858fd96",
        //        "type": "0",
        //        "amount": "9",
        //        "fee": "1",
        //        "feeCurrency": "USDT",
        //        "state": "3",
        //        "clientId": null,
        //        "ts": "1707217439351",
        //        "tag": null,
        //        "memo": null,
        //        "withdrawId": "e0768698cfdf4aee8e54654c3775914b"
        //    }
        //
        let type = undefined;
        let id = undefined;
        let status = undefined;
        const withdrawalId = this.safeString(transaction, 'withdrawId');
        const depositId = this.safeString(transaction, 'depositId');
        const addressTo = this.safeString(transaction, 'address');
        const address = addressTo;
        const tagTo = this.safeString(transaction, 'tag');
        if (withdrawalId !== undefined) {
            type = 'withdrawal';
            id = withdrawalId;
            status = this.parseTransactionWithdrawalStatus(this.safeString(transaction, 'state'));
        }
        else {
            id = depositId;
            type = 'deposit';
            status = this.parseTransactionDepositStatus(this.safeString(transaction, 'state'));
        }
        const currencyId = this.safeString(transaction, 'currency');
        const code = this.safeCurrencyCode(currencyId);
        const amount = this.safeNumber(transaction, 'amount');
        // live history rows carry the DISPLAY-NAME chain identifiers
        // ('Tron (TRC20)', verified live 2026-09-15) even though the doc
        // examples show short forms ('TRC20') - chainIdToNetworkCode parses
        // the parenthesized suffix for the display-name family, and the
        // paren-free ids resolve through the base networkIdToCode with
        // options['networksById']. note the history
        // amount is NET of the fee: a 30 USDT withdrawal-apply lands as
        // amount 29 + fee 1
        const networkId = this.safeString(transaction, 'chain');
        const networkCode = this.chainIdToNetworkCode(networkId);
        const txid = this.safeString(transaction, 'txId');
        const timestamp = this.safeInteger(transaction, 'ts');
        const feeCurrencyId = this.safeString(transaction, 'feeCurrency');
        const feeCode = this.safeCurrencyCode(feeCurrencyId);
        const feeCost = this.safeNumber(transaction, 'fee');
        return {
            'info': transaction,
            'id': id,
            'currency': code,
            'amount': amount,
            'network': networkCode,
            'addressFrom': undefined,
            'addressTo': addressTo,
            'address': address,
            'tagFrom': undefined,
            'tagTo': tagTo,
            'tag': tagTo,
            'status': status,
            'type': type,
            'updated': undefined,
            'txid': txid,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'internal': undefined,
            'comment': undefined,
            'fee': {
                'currency': feeCode,
                'cost': feeCost,
            },
        };
    }
    parseTransactionWithdrawalStatus(status) {
        const statuses = {
            '0': 'pending',
            '2': 'failed',
            '3': 'ok',
            '4': 'failed',
            '6': 'pending',
            '7': 'pending',
        };
        return this.safeString(statuses, status, status);
    }
    parseTransactionDepositStatus(status) {
        const statuses = {
            '0': 'pending',
            '1': 'ok',
            '2': 'failed',
            '3': 'pending',
        };
        return this.safeString(statuses, status, status);
    }
    parseLedgerEntryType(type) {
        const types = {
            '1': 'transfer', // transfer
            '2': 'trade', // trade
            '3': 'trade', // delivery
            '4': 'rebate', // auto token conversion
            '5': 'trade', // liquidation
            '6': 'transfer', // margin transfer
            '7': 'trade', // interest deduction
            '8': 'fee', // funding rate
            '9': 'trade', // adl
            '10': 'trade', // clawback
            '11': 'trade', // system token conversion
        };
        return this.safeString(types, type, type);
    }
    parseLedgerEntry(item, currency = undefined) {
        const currencyId = this.safeString(item, 'currency');
        const code = this.safeCurrencyCode(currencyId, currency);
        const currencyResolved = this.safeCurrency(currencyId, currency);
        const timestamp = this.safeInteger(item, 'ts');
        return this.safeLedgerEntry({
            'info': item,
            'id': this.safeString(item, 'transferId'),
            'direction': undefined,
            'account': undefined,
            'referenceId': this.safeString(item, 'clientId'),
            'referenceAccount': undefined,
            'type': this.parseLedgerEntryType(this.safeString(item, 'type')),
            'currency': code,
            'amount': this.safeNumber(item, 'amount'),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'before': undefined,
            'after': undefined,
            'status': 'ok',
            'fee': undefined,
        }, currencyResolved);
    }
    parseIds(ids) {
        /**
         * @ignore
         * @method
         * @name blofin#parseIds
         * @param {string[]|string} ids order ids
         * @returns {string[]} list of order ids
         */
        if (typeof ids === 'string') {
            return ids.split(',');
        }
        else {
            return this.safeStringList([ids], [0]);
        }
    }
    /**
     * @method
     * @name blofin#cancelOrders
     * @description cancel multiple orders
     * @see https://blofin.com/docs#cancel-multiple-orders
     * @param {string[]} ids order ids
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.trigger] whether the order is a stop/trigger order
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrders(ids, symbol = undefined, params = {}) {
        // TODO : the original endpoint signature differs, according to that you can skip individual symbol and assign ids in batch. At this moment, `params` is not being used too.
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' cancelOrders() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'cancelOrders');
        const request = [];
        let method = this.handleOption('cancelOrders', 'method', 'privatePostTradeCancelBatchOrders');
        const clientOrderId = this.safeString(params, 'clientOrderId');
        const tpslId = this.safeString(params, 'tpslId');
        const clientOrderIds = (clientOrderId === undefined) ? this.safeList(params, 'clientOrderId') : this.parseIds(clientOrderId);
        const tpslIds = (tpslId === undefined) ? this.safeList(params, 'tpslId') : this.parseIds(tpslId);
        const trigger = this.safeBoolN(params, ['stop', 'trigger', 'tpsl']);
        if (trigger === true) {
            method = 'privatePostTradeCancelTpsl';
        }
        if (clientOrderIds === undefined) {
            if (tpslIds !== undefined) {
                for (let i = 0; i < tpslIds.length; i++) {
                    request.push({
                        'tpslId': this.safeString(tpslIds, i),
                        'instId': market['id'],
                    });
                }
            }
            for (let i = 0; i < ids.length; i++) {
                if (trigger === true) {
                    request.push({
                        'tpslId': this.safeString(ids, i),
                        'instId': market['id'],
                    });
                }
                else {
                    request.push({
                        'orderId': this.safeString(ids, i),
                        'instId': market['id'],
                    });
                }
            }
        }
        else {
            for (let i = 0; i < clientOrderIds.length; i++) {
                request.push({
                    'instId': market['id'],
                    'clientOrderId': this.safeString(clientOrderIds, i),
                });
            }
        }
        // Do not extend request with params, otherwise the array will be turned into an object.
        if (method === 'privatePostTradeCancelTpsl') {
            const tpslResponse = await this.privatePostTradeCancelTpsl(request);
            return this.parseOrders(this.safeList(tpslResponse, 'data', []), market, undefined, undefined, params);
        }
        const response = await this.privatePostTradeCancelBatchOrders(request);
        return this.parseOrders(this.safeList(response, 'data', []), market, undefined, undefined, params);
    }
    /**
     * @method
     * @name blofin#transfer
     * @description transfer currency internally between wallets on the same account
     * @see https://blofin.com/docs#funds-transfer
     * @param {string} code unified currency code
     * @param {float} amount amount to transfer
     * @param {string} fromAccount account to transfer from (funding, swap, copy_trading, earn)
     * @param {string} toAccount account to transfer to (funding, swap, copy_trading, earn)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    async transfer(code, amount, fromAccount, toAccount, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const currency = this.currency(code);
        const fromId = this.safeString(this.options['accountsByType'], fromAccount, fromAccount);
        const toId = this.safeString(this.options['accountsByType'], toAccount, toAccount);
        const request = {
            'currency': currency['id'],
            'amount': this.currencyToPrecision(code, amount),
            'fromAccount': fromId,
            'toAccount': toId,
        };
        const response = await this.privatePostAssetTransfer(this.extend(request, params));
        const data = this.safeDict(response, 'data', {});
        return this.parseTransfer(data, currency);
    }
    parseTransfer(transfer, currency = undefined) {
        const id = this.safeString(transfer, 'transferId');
        return {
            'info': transfer,
            'id': id,
            'timestamp': undefined,
            'datetime': undefined,
            'currency': undefined,
            'amount': undefined,
            'fromAccount': undefined,
            'toAccount': undefined,
            'status': undefined,
        };
    }
    /**
     * @method
     * @name blofin#fetchPosition
     * @description fetch data on a single open contract trade position
     * @see https://blofin.com/docs#get-positions
     * @param {string} symbol unified market symbol of the market the position is held in, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.instType] MARGIN, SWAP, FUTURES, OPTION
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    async fetchPosition(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchPosition');
        const request = {
            'instId': market['id'],
        };
        const response = await this.privateGetAccountPositions(this.extend(request, params));
        const data = this.safeList(response, 'data', []);
        const position = this.safeDict(data, 0, {});
        const numPositions = data.length;
        if (numPositions === 0) {
            throw new errors.NullResponse(this.id + ' fetchPosition() returned empty position');
        }
        return this.parsePosition(position, market);
    }
    /**
     * @method
     * @name blofin#fetchPositions
     * @description fetch data on a single open contract trade position
     * @see https://blofin.com/docs#get-positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.instType] MARGIN, SWAP, FUTURES, OPTION
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    async fetchPositions(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkSpotParams(params, 'fetchPositions');
        if (symbols !== undefined) {
            for (let i = 0; i < symbols.length; i++) {
                this.checkSpotMarket(this.market(symbols[i]), 'fetchPositions');
            }
        }
        const symbolsNormalized = this.marketSymbols(symbols);
        const response = await this.privateGetAccountPositions(params);
        const data = this.safeList(response, 'data', []);
        const result = this.parsePositions(data);
        return this.filterByArrayPositions(result, 'symbol', symbolsNormalized);
    }
    /**
     * @method
     * @name blofin#fetchPositionsHistory
     * @description fetches historical positions
     * @see https://docs.blofin.com/index.html#get-positions-history
     * @param {string[]} [symbols] unified contract symbols
     * @param {int} [since] timestamp in ms of the earliest position to fetch, default=3 months ago, max range for params["until"] - since is 3 months
     * @param {int} [limit] the maximum amount of records to fetch, default=20, max=100
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest position to fetch, max range for params["until"] - since is 3 months
     * @param {string} [params.productType] USDT-FUTURES (default), COIN-FUTURES, USDC-FUTURES, SUSDT-FUTURES, SCOIN-FUTURES, or SUSDC-FUTURES
     * @param {boolean} [params.uta] set to true for the unified trading account (uta), defaults to false
     * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
     */
    async fetchPositionsHistory(symbols = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkSpotParams(params, 'fetchPositionsHistory');
        const request = {};
        let market = undefined;
        if (symbols !== undefined) {
            for (let i = 0; i < symbols.length; i++) {
                this.checkSpotMarket(this.market(symbols[i]), 'fetchPositionsHistory');
            }
            const symbolsLength = symbols.length;
            if (symbolsLength > 0) {
                market = this.market(symbols[0]);
                request['instId'] = market['id'];
            }
        }
        if (limit !== undefined) {
            request['limit'] = Math.min(limit, 100);
        }
        if (since !== undefined) {
            request['begin'] = since;
        }
        const [requestUntil, paramsUntil] = this.handleUntilOption('end', request, params);
        const response = await this.privateGetAccountPositionsHistory(this.extend(requestUntil, paramsUntil));
        //
        //    {
        //        "code": "0",
        //        "msg": "success",
        //        "data": [
        //            {
        //                "historyId": "110307402",
        //                "positionId": "1000000722711",
        //                "instId": "BTC-USDT",
        //                "instType": "SWAP",
        //                "marginMode": "cross",
        //                "positionSide": "net",
        //                "closePositions": "0.0006",
        //                "maxPositions": "0.0006",
        //                "liquidationPositions": "0",
        //                "openAveragePrice": "81550.1",
        //                "closeAveragePrice": "81550",
        //                "createTime": "1777995583329",
        //                "updateTime": "1777995588333",
        //                "leverage": "50",
        //                "realizedPnl": "-0.058776036",
        //                "realizedPnlRatio": "-0.060061275216094155",
        //                "fee": "-0.058716036"
        //            },
        //        ]
        //    }
        //
        const data = this.safeList(response, 'data', []);
        const positions = this.parsePositions(data, symbols, paramsUntil);
        return this.filterBySinceLimit(positions, since, limit);
    }
    parsePosition(position, market = undefined) {
        //
        // response similar for REST & WS
        //
        //     {
        //         instType: 'SWAP',
        //         instId: 'LTC-USDT',
        //         marginMode: 'cross',
        //         positionId: '644159',
        //         positionSide: 'net',
        //         positions: '1',
        //         availablePositions: '1',
        //         averagePrice: '68.16',
        //         unrealizedPnl: '0.80631223',
        //         unrealizedPnlRatio: '0.03548909463028169',
        //         leverage: '3',
        //         liquidationPrice: '10.116655172370356435',
        //         markPrice: '68.96',
        //         initialMargin: '22.988770743333333333',
        //         margin: '', // this field might not exist in rest response
        //         marginRatio: '152.523509620342499273',
        //         maintenanceMargin: '0.34483156115',
        //         adl: '4',
        //         createTime: '1707235776528',
        //         updateTime: '1707235776528'
        //     }
        //
        //
        //    positions-history
        //
        //            {
        //                "positionId": "1000000722711",
        //                "instId": "BTC-USDT",
        //                "instType": "SWAP",
        //                "marginMode": "cross",
        //                "positionSide": "net",
        //                "createTime": "1777995583329",
        //                "updateTime": "1777995588333",
        //                "leverage": "50",
        //                "realizedPnl": "-0.058776036",
        //                "realizedPnlRatio": "-0.060061275216094155",
        //                "fee": "-0.058716036"
        //                "historyId": "110307402",
        //                "closePositions": "0.0006",
        //                "maxPositions": "0.0006",
        //                "liquidationPositions": "0",
        //                "openAveragePrice": "81550.1",
        //                "closeAveragePrice": "81550",
        //            },
        //
        const marketId = this.safeString(position, 'instId');
        let marketType = this.safeStringLower(position, 'instType');
        if (market !== undefined) {
            marketType = this.safeString(market, 'type');
        }
        else if (marketType === undefined) {
            marketType = 'swap';
        }
        const marketResolved = this.safeMarket(marketId, market, undefined, marketType);
        const symbol = this.safeString(marketResolved, 'symbol', '');
        const pos = this.safeString(position, 'positions');
        const contractsAbs = Precise["default"].stringAbs(pos);
        let side = this.safeString(position, 'positionSide');
        const hedged = side !== 'net';
        const contracts = this.parseNumber(contractsAbs);
        if (pos !== undefined) {
            if (side === 'net') {
                if (Precise["default"].stringGt(pos, '0')) {
                    side = 'long';
                }
                else if (Precise["default"].stringLt(pos, '0')) {
                    side = 'short';
                }
                else {
                    side = undefined;
                }
            }
        }
        const contractSize = this.safeNumber(marketResolved, 'contractSize');
        const contractSizeString = this.numberToString(contractSize);
        const markPriceString = this.safeString(position, 'markPrice');
        let notionalString = this.safeString(position, 'notionalUsd');
        if (marketResolved['inverse']) {
            notionalString = Precise["default"].stringDiv(Precise["default"].stringMul(contractsAbs, contractSizeString), markPriceString);
        }
        else if (notionalString === undefined) {
            notionalString = Precise["default"].stringMul(Precise["default"].stringMul(contractsAbs, contractSizeString), markPriceString);
        }
        const notional = this.parseNumber(notionalString);
        const marginMode = this.safeString(position, 'marginMode');
        let initialMarginString = undefined;
        const entryPriceString = this.safeString2(position, 'averagePrice', 'openAveragePrice');
        const unrealizedPnlString = this.safeString(position, 'unrealizedPnl');
        const leverageString = this.safeString(position, 'leverage');
        let initialMarginPercentageString = undefined;
        let collateralString = undefined;
        let marginString = undefined;
        if (marginMode === 'cross') {
            initialMarginString = this.safeString(position, 'initialMargin');
            collateralString = (unrealizedPnlString !== undefined) ? Precise["default"].stringAdd(initialMarginString, unrealizedPnlString) : initialMarginString;
        }
        else if (marginMode === 'isolated') {
            initialMarginPercentageString = Precise["default"].stringDiv('1', leverageString);
            const isolatedMarginString = this.omitZero(this.safeString2(position, 'margin', 'initialMargin'));
            if (isolatedMarginString !== undefined) {
                initialMarginString = isolatedMarginString;
                marginString = isolatedMarginString;
                collateralString = (unrealizedPnlString !== undefined) ? Precise["default"].stringAdd(isolatedMarginString, unrealizedPnlString) : isolatedMarginString;
            }
        }
        const maintenanceMarginString = this.safeString(position, 'maintenanceMargin');
        const maintenanceMargin = this.parseNumber(maintenanceMarginString);
        const maintenanceMarginPercentageString = Precise["default"].stringDiv(maintenanceMarginString, notionalString);
        if (initialMarginPercentageString === undefined) {
            initialMarginPercentageString = Precise["default"].stringDiv(initialMarginString, notionalString, 4);
        }
        else if (initialMarginString === undefined) {
            initialMarginString = Precise["default"].stringMul(initialMarginPercentageString, notionalString);
        }
        const rounder = '0.00005'; // round to closest 0.01%
        const maintenanceMarginPercentage = (maintenanceMarginPercentageString !== undefined) ? this.parseNumber(Precise["default"].stringDiv(Precise["default"].stringAdd(maintenanceMarginPercentageString, rounder), '1', 4)) : undefined;
        let liquidationPriceString = this.omitZero(this.safeString(position, 'liquidationPrice'));
        if ((liquidationPriceString === undefined) && (marginMode === 'isolated') && (initialMarginString !== undefined) && (entryPriceString !== undefined) && (contractsAbs !== undefined) && Precise["default"].stringGt(contractsAbs, '0') && (contractSizeString !== undefined) && (maintenanceMarginPercentage !== undefined)) {
            const takerFeeRate = this.safeString(marketResolved, 'taker', '0.0006');
            const mmpWithFee = Precise["default"].stringAdd(this.numberToString(maintenanceMarginPercentage), takerFeeRate);
            const totalSize = Precise["default"].stringMul(contractsAbs, contractSizeString);
            const marginPerUnit = Precise["default"].stringDiv(initialMarginString, totalSize);
            const num = (side === 'long') ? Precise["default"].stringSub(entryPriceString, marginPerUnit) : Precise["default"].stringAdd(entryPriceString, marginPerUnit);
            const denom = (side === 'long') ? Precise["default"].stringSub('1', mmpWithFee) : Precise["default"].stringAdd('1', mmpWithFee);
            if ((denom !== undefined) && Precise["default"].stringGt(denom, '0')) {
                liquidationPriceString = Precise["default"].stringDiv(num, denom);
            }
        }
        const liquidationPrice = ((liquidationPriceString !== undefined) && Precise["default"].stringGt(liquidationPriceString, '0')) ? this.parseNumber(liquidationPriceString) : undefined;
        const percentageString = this.safeString(position, 'unrealizedPnlRatio');
        const percentage = this.parseNumber(Precise["default"].stringMul(percentageString, '100'));
        const timestamp = this.safeInteger(position, 'updateTime');
        const marginRatio = this.parseNumber(Precise["default"].stringDiv(maintenanceMarginString, collateralString, 4));
        return this.safePosition({
            'info': position,
            'id': undefined,
            'symbol': symbol,
            'notional': notional,
            'marginMode': marginMode,
            'liquidationPrice': liquidationPrice,
            'entryPrice': this.parseNumber(entryPriceString),
            'exitPrice': this.safeNumber(position, 'closeAveragePrice'),
            'unrealizedPnl': this.parseNumber(unrealizedPnlString),
            'realizedPnl': this.safeNumber(position, 'realizedPnl'),
            'percentage': percentage,
            'contracts': contracts,
            'contractSize': contractSize,
            'markPrice': this.parseNumber(markPriceString),
            'lastPrice': undefined,
            'side': side,
            'hedged': hedged,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'lastUpdateTimestamp': undefined,
            'maintenanceMargin': maintenanceMargin,
            'maintenanceMarginPercentage': maintenanceMarginPercentage,
            'positionMargin': this.parseNumber(marginString),
            'collateral': this.parseNumber(collateralString),
            'initialMargin': this.parseNumber(initialMarginString),
            'initialMarginPercentage': this.parseNumber(initialMarginPercentageString),
            'leverage': this.parseNumber(leverageString),
            'marginRatio': marginRatio,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
        });
    }
    /**
     * @method
     * @name blofin#fetchMarketLeverageTiers
     * @description retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes for a single market
     * @see https://docs.blofin.com/index.html#get-position-tiers
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated', default is 'cross'
     * @returns {object} a [leverage tiers structure]{@link https://docs.ccxt.com/?id=leverage-tiers-structure}
     */
    async fetchMarketLeverageTiers(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchMarketLeverageTiers');
        const [marginMode, query] = this.handleMarginModeAndParams('fetchMarketLeverageTiers', params, 'cross');
        const request = {
            'instId': market['id'],
            'marginMode': marginMode,
        };
        const response = await this.publicGetMarketPositionTiers(this.extend(request, query));
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": [
        //             {
        //                 "symbol": "LTC-USDT",
        //                 "marginMode": "cross",
        //                 "minSize": "0",
        //                 "maxSize": "500",
        //                 "maintenanceMarginRate": "0.0065",
        //                 "maxLeverage": "50"
        //             }
        //         ]
        //     }
        //
        const data = this.safeList(response, 'data', []);
        return this.parseMarketLeverageTiers(data, market);
    }
    parseMarketLeverageTiers(info, market = undefined) {
        const tiers = [];
        for (let i = 0; i < info.length; i++) {
            const tier = this.safeDict(info, i);
            const marketId = this.safeString(tier, 'symbol');
            tiers.push({
                'tier': this.sum(i, 1),
                'symbol': this.safeSymbol(marketId, market, undefined, 'swap'),
                'currency': this.safeString(market, 'quote'),
                'minNotional': this.safeNumber(tier, 'minSize'),
                'maxNotional': this.safeNumber(tier, 'maxSize'),
                'maintenanceMarginRate': this.safeNumber(tier, 'maintenanceMarginRate'),
                'maxLeverage': this.safeNumber(tier, 'maxLeverage'),
                'info': tier,
            });
        }
        return tiers;
    }
    /**
     * @method
     * @name blofin#fetchLeverages
     * @description fetch the set leverage for all contract markets
     * @see https://docs.blofin.com/index.html#get-multiple-leverage
     * @param {string[]} symbols a list of unified market symbols, required on blofin
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated'
     * @returns {object} a list of [leverage structures]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    async fetchLeverages(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        if (symbols === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' fetchLeverages() requires a symbols argument');
        }
        const [marginMode, query] = this.handleMarginModeAndParams('fetchLeverages', params, 'cross');
        if ((marginMode !== 'cross') && (marginMode !== 'isolated')) {
            throw new errors.BadRequest(this.id + ' fetchLeverages() requires a marginMode parameter that must be either cross or isolated');
        }
        for (let i = 0; i < symbols.length; i++) {
            this.checkSpotMarket(this.market(symbols[i]), 'fetchLeverages');
        }
        const symbolsNormalized = this.marketSymbols(symbols);
        const marketIds = this.marketIds(symbolsNormalized);
        const request = {
            'instId': marketIds.join(','),
            'marginMode': marginMode,
        };
        const response = await this.privateGetAccountBatchLeverageInfo(this.extend(request, query));
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": [
        //             {
        //                 "leverage": "3",
        //                 "marginMode": "cross",
        //                 "instId": "BTC-USDT"
        //             },
        //         ]
        //     }
        //
        const leverages = this.safeList(response, 'data', []);
        return this.parseLeverages(leverages, symbolsNormalized, 'instId');
    }
    /**
     * @method
     * @name blofin#fetchLeverage
     * @description fetch the set leverage for a market
     * @see https://docs.blofin.com/index.html#get-leverage
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated'
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    async fetchLeverage(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const [marginMode, query] = this.handleMarginModeAndParams('fetchLeverage', params, 'cross');
        if ((marginMode !== 'cross') && (marginMode !== 'isolated')) {
            throw new errors.BadRequest(this.id + ' fetchLeverage() requires a marginMode parameter that must be either cross or isolated');
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchLeverage');
        const request = {
            'instId': market['id'],
            'marginMode': marginMode,
        };
        const response = await this.privateGetAccountLeverageInfo(this.extend(request, query));
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": {
        //             "leverage": "3",
        //             "marginMode": "cross",
        //             "instId": "BTC-USDT"
        //         }
        //     }
        //
        const data = this.safeDict(response, 'data', {});
        return this.parseLeverage(data, market);
    }
    parseLeverage(leverage, market = undefined) {
        const marketId = this.safeString(leverage, 'instId');
        const leverageValue = this.safeInteger(leverage, 'leverage');
        return {
            'info': leverage,
            'symbol': this.safeSymbol(marketId, market, undefined, 'swap'),
            'marginMode': this.safeStringLower(leverage, 'marginMode'),
            'longLeverage': leverageValue,
            'shortLeverage': leverageValue,
        };
    }
    /**
     * @method
     * @name blofin#setLeverage
     * @description set the level of leverage for a market
     * @see https://blofin.com/docs#set-leverage
     * @param {int} leverage the rate of leverage
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated'
     * @param {string} [params.positionSide] 'long' or 'short' - required for hedged mode in isolated margin
     * @returns {object} response from the exchange
     */
    async setLeverage(leverage, symbol = undefined, params = {}) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' setLeverage() requires a symbol argument');
        }
        // WARNING: THIS WILL INCREASE LIQUIDATION PRICE FOR OPEN ISOLATED LONG POSITIONS
        // AND DECREASE LIQUIDATION PRICE FOR OPEN ISOLATED SHORT POSITIONS
        if ((leverage < 1) || (leverage > 125)) {
            throw new errors.BadRequest(this.id + ' setLeverage() leverage should be between 1 and 125');
        }
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'setLeverage');
        const [marginMode, paramsMarginMode] = this.handleMarginModeAndParams('setLeverage', params, 'cross');
        if ((marginMode !== 'cross') && (marginMode !== 'isolated')) {
            throw new errors.BadRequest(this.id + ' setLeverage() requires a marginMode parameter that must be either cross or isolated');
        }
        const request = {
            'leverage': leverage,
            'marginMode': marginMode,
            'instId': market['id'],
        };
        const response = await this.privatePostAccountSetLeverage(this.extend(request, paramsMarginMode));
        return response;
    }
    /**
     * @method
     * @name blofin#closePosition
     * @description closes open positions for a market
     * @see https://blofin.com/docs#close-positions
     * @param {string} symbol Unified CCXT market symbol
     * @param {string} [side] 'buy' or 'sell', leave as undefined in net mode
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] a unique identifier for the order
     * @param {string} [params.marginMode] 'cross' or 'isolated', default is 'cross;
     * @param {string} [params.code] *required in the case of closing cross MARGIN position for Single-currency margin* margin currency
     *
     * EXCHANGE SPECIFIC PARAMETERS
     * @param {boolean} [params.autoCxl] whether any pending orders for closing out needs to be automatically canceled when close position via a market order. false or true, the default is false
     * @param {string} [params.tag] order tag a combination of case-sensitive alphanumerics, all numbers, or all letters of up to 16 characters
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async closePosition(symbol, side = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'closePosition');
        const clientOrderId = this.safeString(params, 'clientOrderId');
        const [marginMode, paramsMarginMode] = this.handleMarginModeAndParams('closePosition', params, 'cross');
        const request = {
            'instId': market['id'],
            'marginMode': marginMode,
            'brokerId': this.safeString(this.options, 'brokerId', 'ec6dd3a7dd982d0b'),
        };
        if (clientOrderId !== undefined) {
            request['clientOrderId'] = clientOrderId;
        }
        const response = await this.privatePostTradeClosePosition(this.extend(request, paramsMarginMode));
        const data = this.safeDict(response, 'data', {});
        return this.parseOrder(data, market);
    }
    /**
     * @method
     * @name blofin#fetchClosedOrders
     * @description fetches information on multiple closed orders made by the user
     * @see https://blofin.com/docs#get-order-history
     * @see https://blofin.com/docs#get-tpsl-order-history
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of  orde structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] True if fetching trigger or conditional orders
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchClosedOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkSpotParams(params, 'fetchClosedOrders');
        if (symbol !== undefined) {
            this.checkSpotMarket(this.market(symbol), 'fetchClosedOrders');
        }
        const [paginate, paramsPaginate] = this.handleOptionBoolAndParams(params, 'fetchClosedOrders', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic('fetchClosedOrders', symbol, since, limit, paramsPaginate);
        }
        const request = {};
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
            request['instId'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = limit; // default 100, max 100
        }
        if (since !== undefined) {
            request['begin'] = since;
        }
        const isTrigger = this.safeBoolN(paramsPaginate, ['stop', 'trigger', 'tpsl', 'TPSL'], false);
        const [method, paramsMethod] = this.handleOptionStringAndParams(paramsPaginate, 'fetchClosedOrders', 'method', 'privateGetTradeOrdersHistory');
        const query = this.omit(paramsMethod, ['method', 'stop', 'trigger', 'tpsl', 'TPSL']);
        if ((isTrigger) || (method === 'privateGetTradeOrdersTpslHistory')) {
            const tpslResponse = await this.privateGetTradeOrdersTpslHistory(this.extend(request, query));
            return this.parseOrders(this.safeList(tpslResponse, 'data', []), market, since, limit);
        }
        const response = await this.privateGetTradeOrdersHistory(this.extend(request, query));
        return this.parseOrders(this.safeList(response, 'data', []), market, since, limit);
    }
    /**
     * @method
     * @name blofin#fetchMarginMode
     * @description fetches the margin mode of a trading pair
     * @see https://docs.blofin.com/index.html#get-margin-mode
     * @param {string} symbol unified symbol of the market to fetch the margin mode for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [margin mode structure]{@link https://docs.ccxt.com/?id=margin-mode-structure}
     */
    async fetchMarginMode(symbol, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        const market = this.market(symbol);
        this.checkSpotMarket(market, 'fetchMarginMode');
        const response = await this.privateGetAccountMarginMode(params);
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": {
        //             "marginMode": "cross"
        //         }
        //     }
        //
        const data = this.safeDict(response, 'data', {});
        return this.parseMarginMode(data, market);
    }
    parseMarginMode(marginMode, market = undefined) {
        return {
            'info': marginMode,
            'symbol': this.safeString(market, 'symbol'),
            'marginMode': this.safeString(marginMode, 'marginMode'),
        };
    }
    /**
     * @method
     * @name blofin#setMarginMode
     * @description set margin mode to 'cross' or 'isolated'
     * @see https://docs.blofin.com/index.html#set-margin-mode
     * @param {string} marginMode 'cross' or 'isolated'
     * @param {string} [symbol] unified market symbol (not used in blofin setMarginMode)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    async setMarginMode(marginMode, symbol = undefined, params = {}) {
        this.checkRequiredArgument('setMarginMode', marginMode, 'marginMode', ['cross', 'isolated']);
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        let market = undefined;
        if (symbol !== undefined) {
            market = this.market(symbol);
            this.checkSpotMarket(market, 'setMarginMode');
        }
        const request = {
            'marginMode': marginMode,
        };
        const response = await this.privatePostAccountSetMarginMode(this.extend(request, params));
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": {
        //             "marginMode": "isolated"
        //         }
        //     }
        //
        const data = this.safeDict(response, 'data', {});
        return this.parseMarginMode(data, market); // Dict, not MarginMode: this override has no explicit return annotation, so the Go/C#/Java wrappers infer it — MarginMode would emit MarginMode instead of the map[string]any required by IExchange.SetMarginMode
    }
    /**
     * @method
     * @name blofin#fetchPositionMode
     * @description fetchs the position mode, hedged or one way
     * @see https://docs.blofin.com/index.html#get-position-mode
     * @param {string} [symbol] unified symbol of the market to fetch the position mode for (not used in blofin fetchPositionMode)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an object detailing whether the market is in hedged or one-way mode
     */
    async fetchPositionMode(symbol = undefined, params = {}) {
        if (symbol !== undefined) {
            if (this.markets === undefined) {
                await this.loadMarkets();
            }
            this.checkSpotMarket(this.market(symbol), 'fetchPositionMode');
        }
        const response = await this.privateGetAccountPositionMode(params);
        const data = this.safeDict(response, 'data', {});
        const positionMode = this.safeString(data, 'positionMode');
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": {
        //             "positionMode": "long_short_mode"
        //         }
        //     }
        //
        return {
            'info': data,
            'hedged': positionMode === 'long_short_mode',
        };
    }
    /**
     * @method
     * @name blofin#setPositionMode
     * @description set hedged to true or false for a market
     * @see https://docs.blofin.com/index.html#set-position-mode
     * @param {bool} hedged set to true to use hedged mode, false for one-way mode
     * @param {string} [symbol] not used by setPositionMode ()
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    async setPositionMode(hedged, symbol = undefined, params = {}) {
        if (symbol !== undefined) {
            if (this.markets === undefined) {
                await this.loadMarkets();
            }
            this.checkSpotMarket(this.market(symbol), 'setPositionMode');
        }
        const positionMode = hedged ? 'long_short_mode' : 'net_mode';
        const request = {
            'positionMode': positionMode,
        };
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": {
        //             "positionMode": "net_mode"
        //         }
        //     }
        //
        return await this.privatePostAccountSetPositionMode(this.extend(request, params));
    }
    /**
     * @method
     * @name blofin#fetchPositionsADLRank
     * @description fetches the auto deleveraging rank and risk percentage for a list of symbols
     * @see https://docs.blofin.com/index.html#get-positions
     * @param {string[]} [symbols] a list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of [auto de leverage structures]{@link https://docs.ccxt.com/?id=auto-de-leverage-structure}
     */
    async fetchPositionsADLRank(symbols = undefined, params = {}) {
        if (this.markets === undefined) {
            await this.loadMarkets();
        }
        this.checkSpotParams(params, 'fetchPositionsADLRank');
        if (symbols !== undefined) {
            for (let i = 0; i < symbols.length; i++) {
                this.checkSpotMarket(this.market(symbols[i]), 'fetchPositionsADLRank');
            }
        }
        const symbolsNormalized = this.marketSymbols(symbols, undefined, true, true, true);
        const response = await this.privateGetAccountPositions(params);
        //
        //     {
        //         "code": "0",
        //         "msg": "success",
        //         "data": [
        //             {
        //                 "positionId": "756786",
        //                 "instId": "BTC-USDT",
        //                 "instType": "SWAP",
        //                 "marginMode": "cross",
        //                 "positionSide": "net",
        //                 "adl": "1",
        //                 "positions": "0.1",
        //                 "availablePositions": "0.1",
        //                 "averagePrice": "88564.9",
        //                 "markPrice": "88546.3696492756",
        //                 "marginRatio": "822.305183525552961566",
        //                 "liquidationPrice": "",
        //                 "unrealizedPnl": "-0.00185303507244",
        //                 "unrealizedPnlRatio": "-0.000627687178252332",
        //                 "initialMargin": "2.951545654975853333",
        //                 "maintenanceMargin": "0.02656391089478268",
        //                 "createTime": "1767169876207",
        //                 "updateTime": "1767169876207",
        //                 "leverage": "3"
        //             }
        //         ]
        //     }
        //
        const data = this.safeList(response, 'data', []);
        return this.parseADLRanks(data, symbolsNormalized);
    }
    parseADLRank(info, market = undefined) {
        //
        // fetchPositionsADLRank
        //
        //     {
        //         "positionId": "756786",
        //         "instId": "BTC-USDT",
        //         "instType": "SWAP",
        //         "marginMode": "cross",
        //         "positionSide": "net",
        //         "adl": "1",
        //         "positions": "0.1",
        //         "availablePositions": "0.1",
        //         "averagePrice": "88564.9",
        //         "markPrice": "88546.3696492756",
        //         "marginRatio": "822.305183525552961566",
        //         "liquidationPrice": "",
        //         "unrealizedPnl": "-0.00185303507244",
        //         "unrealizedPnlRatio": "-0.000627687178252332",
        //         "initialMargin": "2.951545654975853333",
        //         "maintenanceMargin": "0.02656391089478268",
        //         "createTime": "1767169876207",
        //         "updateTime": "1767169876207",
        //         "leverage": "3"
        //     }
        //
        const marketId = this.safeString(info, 'instId');
        const timestamp = this.safeIntegerOmitZero(info, 'createTime');
        return {
            'info': info,
            'symbol': this.safeSymbol(marketId, market, undefined, 'contract'),
            'rank': this.safeInteger(info, 'adl'),
            'rating': undefined,
            'percentage': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
        };
    }
    handleErrors(code, reason, url, method, headers, body, response, requestHeaders, requestBody) {
        if (response === undefined) {
            return undefined; // fallback to default error handler
        }
        //
        // {"code":"152002","msg":"Parameter bar error."}
        //
        const codeError = this.safeString(response, 'code');
        const message = this.safeString(response, 'msg');
        const feedback = this.id + ' ' + body;
        if (codeError !== undefined && codeError !== '0') {
            this.throwExactlyMatchedException(this.exceptions['exact'], message, feedback);
            this.throwExactlyMatchedException(this.exceptions['exact'], codeError, feedback);
            this.throwBroadlyMatchedException(this.exceptions['broad'], message, feedback);
            throw new errors.ExchangeError(feedback); // unknown message
        }
        //
        //  {
        //      orderId: null,
        //      clientOrderId: '',
        //      msg: 'Order failed. Insufficient USDT margin in account',
        //      code: '103003'
        //  }
        //
        const data = this.safeList(response, 'data');
        const first = this.safeDict(data, 0);
        const insideMsg = this.safeString(first, 'msg');
        const insideCode = this.safeString(first, 'code');
        if (insideCode !== undefined && insideCode !== '0') {
            this.throwExactlyMatchedException(this.exceptions['exact'], insideCode, feedback);
            this.throwExactlyMatchedException(this.exceptions['exact'], insideMsg, feedback);
            this.throwBroadlyMatchedException(this.exceptions['broad'], insideMsg, feedback);
        }
        return undefined;
    }
    sign(path, api = ['public'], method = 'GET', params = {}) {
        const apiName = api[0];
        let request = '/api/' + this.version + '/' + this.implodeParams(path, params);
        const query = this.omit(params, this.extractParams(path));
        const apiUrl = this.urls['api']['rest'];
        if (apiUrl === undefined) {
            throw new errors.ExchangeError(this.id + ' sign() has no API URL for this endpoint');
        }
        let url = apiUrl + request;
        // const type = this.getPathAuthenticationType (path);
        if (apiName === 'public') {
            if (!this.isEmpty(query)) {
                url += '?' + this.urlencode(query);
            }
        }
        else if (apiName === 'private') {
            this.checkRequiredCredentials();
            const timestamp = this.milliseconds().toString();
            const nonce = this.uuid();
            const signedHeaders = {
                'ACCESS-KEY': this.apiKey,
                'ACCESS-PASSPHRASE': this.password,
                'ACCESS-TIMESTAMP': timestamp,
                'ACCESS-NONCE': nonce,
            };
            let sign_body = '';
            let signedBody = undefined;
            if (method === 'GET') {
                if (!this.isEmpty(query)) {
                    const urlencodedQuery = '?' + this.urlencode(query);
                    url += urlencodedQuery;
                    request += urlencodedQuery;
                }
            }
            else {
                if (!this.isEmpty(query)) {
                    sign_body = this.json(query);
                    signedBody = sign_body;
                }
                signedHeaders['Content-Type'] = 'application/json';
            }
            const auth = request + method + timestamp + nonce + sign_body;
            const signature = this.stringToBase64(this.hmac(this.encode(auth), this.encode(this.secret), sha2_js.sha256));
            signedHeaders['ACCESS-SIGN'] = signature;
            const bodyResolved = signedBody;
            return { 'url': url, 'method': method, 'body': bodyResolved, 'headers': signedHeaders };
        }
        return { 'url': url, 'method': method, 'body': undefined, 'headers': undefined };
    }
}

exports["default"] = blofin;
