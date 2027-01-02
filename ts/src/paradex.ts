
//  ---------------------------------------------------------------------------

import { keccak_256 as keccak } from '@noble/hashes/sha3.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { Precise } from './base/Precise.js';
import Exchange from './abstract/paradex.js';
import { ExchangeError, PermissionDenied, AuthenticationError, BadRequest, ArgumentsRequired, BadSymbol, OperationRejected, InvalidOrder, OrderNotFound, DuplicateOrderId, ExchangeNotAvailable, AccountNotEnabled, AccountSuspended, OnMaintenance, RateLimitExceeded, NotSupported } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import type { BalanceAccount, NullableDict, Str, Num, Dict, Int, Market, OrderType, OrderSide, Order, OrderBook, Strings, Ticker, Tickers, Trade, Balances, Currency, Transaction, OHLCV, Position, int, MarginMode, Leverage, Greeks, FundingRate, FundingRates, FundingRateHistory, FundingHistory, Liquidation, TradingFeeInterface, TradingFees, TransferEntry, OrderRequest, Bool, List, Status, Endpoint, AllGreeks, OpenInterest, MarketInterface, Option, OptionChain } from './base/types.js';
import { ecdsa } from './base/functions/crypto.js';
//  ---------------------------------------------------------------------------

/**
 * @class paradex
 * @description Paradex is a decentralized exchange built on the StarkWare layer 2 scaling solution. To access private methods you can either use the ETH public key and private key by setting (exchange.privateKey and exchange.walletAddress)
 * or alternatively you can provide the startknet private key and public key by setting exchange.options['paradexAccount'] with  add {"privateKey": A, "publicKey": B, "address": C}
 * @augments Exchange
 */
export default class paradex extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'paradex',
            'name': 'Paradex',
            'countries': [],
            'version': 'v1',
            // public calls are limited to 1500 per minute per ip, which also caps every private call from the
            // same ip, so 25 per second is the base rate, see https://docs.paradex.trade/api/general-information/rate-limits/api
            'rateLimit': 40,
            'certified': false,
            'pro': true,
            'dex': true,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': false,
                'swap': true,
                'future': false,
                'option': true,
                'addMargin': false,
                'borrowCrossMargin': false,
                'borrowIsolatedMargin': false,
                'cancelAllOrders': true,
                'cancelAllOrdersAfter': false,
                'cancelOrder': true,
                'cancelOrders': true,
                'cancelOrdersForSymbols': false,
                'closeAllPositions': false,
                'closePosition': false,
                'createMarketBuyOrderWithCost': false,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': true,
                'createReduceOnlyOrder': false,
                'createStopOrder': true,
                'createTriggerOrder': true,
                'editOrder': true,
                'fetchAccounts': false,
                'fetchAllGreeks': true,
                'fetchBalance': true,
                'fetchBorrowInterest': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchCanceledOrders': false,
                'fetchClosedOrders': false,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': false,
                'fetchDepositAddress': false,
                'fetchDepositAddresses': false,
                'fetchDeposits': true,
                'fetchDepositWithdrawFee': false,
                'fetchDepositWithdrawFees': false,
                'fetchFundingHistory': true,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': true,
                'fetchGreeks': true,
                'fetchIndexOHLCV': true,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchLedger': false,
                'fetchLeverage': true,
                'fetchLeverageTiers': false,
                'fetchLiquidations': false,
                'fetchMarginMode': true,
                'fetchMarketLeverageTiers': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': true,
                'fetchMyLiquidations': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenInterestHistory': false,
                'fetchOpenOrders': true,
                'fetchOption': true,
                'fetchOptionChain': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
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
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': true,
                'fetchTransfer': false,
                'fetchTransfers': true,
                'fetchWithdrawal': false,
                'fetchWithdrawals': true,
                'reduceMargin': false,
                'repayCrossMargin': false,
                'repayIsolatedMargin': false,
                'sandbox': true,
                'setLeverage': true,
                'setMarginMode': true,
                'setPositionMode': false,
                'transfer': false,
                'withdraw': false,
            },
            'timeframes': {
                '1m': 1,
                '3m': 3,
                '5m': 5,
                '15m': 15,
                '30m': 30,
                '1h': 60,
            },
            'hostname': 'paradex.trade',
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/84628770-784e-4ec4-a759-ec2fbb2244ea',
                'api': {
                    'v1': 'https://api.prod.{hostname}/v1',
                    'v2': 'https://api.prod.{hostname}/v2',
                },
                'test': {
                    'v1': 'https://api.testnet.{hostname}/v1',
                    'v2': 'https://api.testnet.{hostname}/v2',
                },
                'www': 'https://www.paradex.trade/',
                'doc': 'https://docs.api.testnet.paradex.trade/',
                'fees': 'https://docs.paradex.trade/getting-started/trading-fees',
                'referral': 'https://app.paradex.trade/r/ccxt24',
            },
            'api': {
                'public': {
                    'get': {
                        'bbo/{market}': { 'cost': 1 } as Endpoint<Dict>,
                        'bbo/{market}/interactive': { 'cost': 1 } as Endpoint<Dict>,
                        'funding/data': { 'cost': 1 } as Endpoint<Dict>,
                        'markets': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/history': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/klines': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/settlement-price': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/summary': { 'cost': 1 } as Endpoint<Dict>,
                        'orderbook/{market}': { 'cost': 1 } as Endpoint<Dict>,
                        'orderbook/{market}/impact-price': { 'cost': 1 } as Endpoint<Dict>,
                        'orderbook/{market}/interactive': { 'cost': 1 } as Endpoint<Dict>,
                        'insurance': { 'cost': 1 } as Endpoint<Dict>,
                        'jwks.json': { 'cost': 1 } as Endpoint<Dict>,
                        'onboarding': { 'cost': 1 } as Endpoint<Dict>,
                        'referrals/config': { 'cost': 1 } as Endpoint<Dict>,
                        'staking/balance/history/global': { 'cost': 1 } as Endpoint<Dict>,
                        'staking/config': { 'cost': 1 } as Endpoint<Dict>,
                        'system/announcements': { 'cost': 1 } as Endpoint<Dict>,
                        'system/config': { 'cost': 1 } as Endpoint<Dict>,
                        'system/portfolio-margin-config': { 'cost': 1 } as Endpoint<Dict>,
                        'system/state': { 'cost': 1 } as Endpoint<Dict>,
                        'system/time': { 'cost': 1 } as Endpoint<Dict>,
                        'system/volume-tiers': { 'cost': 1 } as Endpoint<Dict>,
                        'trades': { 'cost': 1 } as Endpoint<Dict>,
                        'v2/markets': { 'cost': 1 } as Endpoint<Dict>,
                        'v2/markets/summary': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/analytics': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/balance': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/config': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/history': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/positions': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/summary': { 'cost': 1 } as Endpoint<Dict>,
                        'vaults/transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'xp/fee-config': { 'cost': 1 } as Endpoint<Dict>,
                        'xp/public-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'xp/transfer/{transfer_id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'get': {
                        'account': { 'cost': 2.5 } as Endpoint<List>,
                        'account/compliance': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/history': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/info': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/margin': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/profile': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/settings': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/subaccounts': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/summary': { 'cost': 2.5 } as Endpoint<Dict>,
                        'balance': { 'cost': 2.5 } as Endpoint<Dict>,
                        'fills': { 'cost': 2.5 } as Endpoint<Dict>,
                        'funding/payments': { 'cost': 2.5 } as Endpoint<Dict>,
                        'positions': { 'cost': 2.5 } as Endpoint<Dict>,
                        'tradebusts': { 'cost': 2.5 } as Endpoint<Dict>,
                        'transactions': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/keys/subkeys': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/keys/subkeys/{public_key}': { 'cost': 2.5 } as Endpoint<Dict>,
                        'account/tokens': { 'cost': 2.5 } as Endpoint<Dict>,
                        'algo/orders': { 'cost': 2.5 } as Endpoint<Dict>,
                        'algo/orders-history': { 'cost': 2.5 } as Endpoint<Dict>,
                        'algo/orders/{algo_id}': { 'cost': 2.5 } as Endpoint<Dict>,
                        'block-trades': { 'cost': 2.5 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}': { 'cost': 2.5 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}/offers': { 'cost': 2.5 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}/offers/{offer_id}': { 'cost': 2.5 } as Endpoint<Dict>,
                        'liquidations': { 'cost': 2.5 } as Endpoint<Dict>,
                        'orders': { 'cost': 2.5 } as Endpoint<Dict>,
                        'orders-history': { 'cost': 2.5 } as Endpoint<Dict>,
                        'orders/by_client_id/{client_id}': { 'cost': 2.5 } as Endpoint<Dict>,
                        'orders/{order_id}': { 'cost': 2.5 } as Endpoint<Dict>,
                        'referrals/qr-code': { 'cost': 2.5 } as Endpoint<Dict>,
                        'referrals/summary': { 'cost': 2.5 } as Endpoint<Dict>,
                        'rfqs': { 'cost': 2.5 } as Endpoint<Dict>,
                        'rfqs/drafts': { 'cost': 2.5 } as Endpoint<Dict>,
                        'rfqs/markets': { 'cost': 2.5 } as Endpoint<Dict>,
                        'rfqs/{rfq_id}/bbo': { 'cost': 2.5 } as Endpoint<Dict>,
                        'staking/balance/history': { 'cost': 2.5 } as Endpoint<Dict>,
                        'staking/history': { 'cost': 2.5 } as Endpoint<Dict>,
                        'staking/summary': { 'cost': 2.5 } as Endpoint<Dict>,
                        'transfers': { 'cost': 2.5 } as Endpoint<Dict>,
                        'vaults/account-summary': { 'cost': 2.5 } as Endpoint<Dict>,
                        'vaults/mine': { 'cost': 2.5 } as Endpoint<Dict>,
                        'xp/account-balance': { 'cost': 2.5 } as Endpoint<Dict>,
                        'xp/transfers': { 'cost': 2.5 } as Endpoint<Dict>,
                        // 'points_data/{market}/{program}': 1,
                    },
                    'post': {
                        'account/compliance': { 'cost': 1 } as Endpoint<Dict>,
                        'account/margin/{market}': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/market_max_slippage/{market}': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/notifications': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/notifications/last_seen': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/referral_code': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/refresh_inventory': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/size_currency_display': { 'cost': 1 } as Endpoint<Dict>,
                        'account/profile/username': { 'cost': 1 } as Endpoint<Dict>,
                        'account/referrer': { 'cost': 1 } as Endpoint<Dict>,
                        'account/settings/trading_value_display': { 'cost': 1 } as Endpoint<Dict>,
                        'account/paradigm/enable': { 'cost': 1 } as Endpoint<Dict>,
                        'account/terminal-token': { 'cost': 1 } as Endpoint<Dict>,
                        'account/keys/subkeys/activate': { 'cost': 1 } as Endpoint<Dict>,
                        'account/keys/subkeys': { 'cost': 1 } as Endpoint<Dict>,
                        'account/tokens': { 'cost': 1 } as Endpoint<Dict>,
                        'algo/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'auth': { 'cost': 2.5 } as Endpoint<Dict>,
                        'block-trades': { 'cost': 1 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}/execute': { 'cost': 1 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}/offers': { 'cost': 1 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}/offers/{offer_id}/execute': { 'cost': 1 } as Endpoint<Dict>,
                        'onboarding': { 'cost': 2.5 } as Endpoint<Dict>,
                        'orders': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/batch': { 'cost': 1 } as Endpoint<Dict>,
                        'rfqs': { 'cost': 1 } as Endpoint<Dict>,
                        'rfqs/drafts': { 'cost': 1 } as Endpoint<Dict>,
                        'rfqs/{rfq_id}/execute': { 'cost': 1 } as Endpoint<Dict>,
                        'v2/auth': { 'cost': 2.5 } as Endpoint<Dict>,
                        'v2/onboarding': { 'cost': 2.5 } as Endpoint<Dict>,
                        'vaults': { 'cost': 1 } as Endpoint<Dict>,
                        'xp/transfer': { 'cost': 1 } as Endpoint<Dict>,
                        // 'account/profile/max_slippage': 1,
                    },
                    'put': {
                        'account/profile': { 'cost': 1 } as Endpoint<Dict>,
                        'account/keys/subkeys/{public_key}': { 'cost': 1 } as Endpoint<Dict>,
                        'account/keys/subkeys/{public_key}/allowed-cidrs': { 'cost': 1 } as Endpoint<Dict>,
                        'account/tokens/{lookup_id}/allowed-cidrs': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'account/keys/subkeys/{public_key}': { 'cost': 1 } as Endpoint<Dict>,
                        'account/tokens/{lookup_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'algo/orders/{algo_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'block-trades/{block_trade_id}/offers/{offer_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'orders': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/batch': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/by_client_id/{client_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'rfqs/drafts/{draft_id}': { 'cost': 1 } as Endpoint<Dict>,
                        'rfqs/{rfq_id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            // the defaults of the api fee schedule, every market carries its own in fee_config
            'fees': {
                'swap': {
                    'taker': this.parseNumber ('0.0002'),
                    'maker': this.parseNumber ('0'),
                },
                'spot': {
                    'taker': this.parseNumber ('0.0002'),
                    'maker': this.parseNumber ('0'),
                },
                'option': {
                    'taker': this.parseNumber ('0.0001'),
                    'maker': this.parseNumber ('0.0001'),
                },
            },
            'requiredCredentials': {
                'apiKey': false,
                'secret': false,
                'walletAddress': true,
                'privateKey': true,
            },
            'exceptions': {
                'exact': {
                    'VALIDATION_ERROR': BadRequest,
                    'BINDING_ERROR': BadRequest,
                    'INTERNAL_ERROR': ExchangeError,
                    'NOT_FOUND': BadRequest,
                    'SERVICE_UNAVAILABLE': ExchangeNotAvailable,
                    'INVALID_REQUEST_PARAMETER': BadRequest,
                    'ORDER_ID_NOT_FOUND': OrderNotFound,
                    'ORDER_IS_CLOSED': InvalidOrder,
                    'ORDER_IS_NOT_OPEN': InvalidOrder,
                    'INVALID_PRICE_PRECISION': InvalidOrder,
                    'INVALID_ORDER_SIZE': InvalidOrder,
                    'CLIENT_ORDER_ID_NOT_FOUND': OrderNotFound,
                    'ALGO_ID_NOT_FOUND': OrderNotFound,
                    'DUPLICATED_CLIENT_ID': DuplicateOrderId,
                    'INVALID_SYMBOL': BadSymbol,
                    'INVALID_TOKEN': AuthenticationError,
                    'INVALID_TOKEN_SCOPE': PermissionDenied,
                    'INVALID_ETHEREUM_ADDRESS': OperationRejected,
                    'INVALID_ETHEREUM_SIGNATURE': AuthenticationError,
                    'INVALID_EVM_SIGNATURE': AuthenticationError,
                    'INVALID_STARKNET_ADDRESS': OperationRejected,
                    'INVALID_STARKNET_SIGNATURE': AuthenticationError,
                    'STARKNET_SIGNATURE_VERIFICATION_FAILED': AuthenticationError,
                    'EVM_SIGNATURE_VERIFICATION_FAILED': AuthenticationError,
                    'INVALID_SUBKEY': AuthenticationError,
                    'SUBKEY_REVOKED': AuthenticationError,
                    'BAD_STARKNET_REQUEST': BadRequest,
                    'ETHEREUM_SIGNER_MISMATCH': BadRequest,
                    'ETHEREUM_HASH_MISMATCH': BadRequest,
                    'NOT_ONBOARDED': AccountNotEnabled,
                    'INVALID_TIMESTAMP': BadRequest,
                    'INVALID_BLOCK_EXPIRATION': AuthenticationError,
                    'ACCOUNT_NOT_FOUND': AuthenticationError,
                    'INVALID_ORDER_SIGNATURE': AuthenticationError,
                    'PUBLIC_KEY_INVALID': BadRequest,
                    'UNAUTHORIZED_ETHEREUM_ADDRESS': BadRequest,
                    'UNAUTHORIZED_ERROR': PermissionDenied,
                    'NO_ACCESS_TO_MARKET': PermissionDenied,
                    'IP_NOT_ALLOWED': PermissionDenied,
                    'RPI_ACCOUNT_NOT_WHITELISTED': PermissionDenied,
                    'ETHEREUM_ADDRESS_ALREADY_ONBOARDED': BadRequest,
                    'MARKET_NOT_FOUND': BadSymbol,
                    'ALLOWLIST_ENTRY_NOT_FOUND': BadRequest,
                    'USERNAME_IN_USE': AuthenticationError,
                    'GEO_IP_BLOCK': PermissionDenied,
                    'ETHEREUM_ADDRESS_BLOCKED': AccountSuspended,
                    'PROGRAM_NOT_FOUND': BadRequest,
                    'INVALID_DASHBOARD': OperationRejected,
                    'MARKET_NOT_OPEN': BadRequest,
                    'SYSTEM_STATUS_CANCEL_ONLY': OnMaintenance,
                    'SYSTEM_STATUS_POST_ONLY': OperationRejected,
                    'MMP_CONFIG_INVALID': OperationRejected,
                    'MMP_NOT_ENABLED': OperationRejected,
                    'MMP_NOT_CONFIGURED': OperationRejected,
                    'MMP_MIN_FREEZE_NOT_ELAPSED': OperationRejected,
                    'ONBOARDING_RATE_LIMITED': RateLimitExceeded,
                    'RFQ_CREATE_BUDGET_EXCEEDED': RateLimitExceeded,
                    'INVALID_REFERRAL_CODE': OperationRejected,
                    'PARENT_ADDRESS_ALREADY_ONBOARDED': BadRequest,
                    'INVALID_PARENT_ACCOUNT': OperationRejected,
                    'INVALID_VAULT_OPERATOR_CHAIN': OperationRejected,
                    'VAULT_OPERATOR_ALREADY_ONBOARDED': OperationRejected,
                    'VAULT_NAME_IN_USE': OperationRejected,
                    'BATCH_SIZE_OUT_OF_RANGE': OperationRejected,
                    'ISOLATED_MARKET_ACCOUNT_MISMATCH': OperationRejected,
                    'POINTS_SUMMARY_NOT_FOUND': OperationRejected,
                    '-32700': BadRequest, // Parse error
                    '-32600': BadRequest, // Invalid request
                    '-32601': BadRequest, // Method not found
                    '-32602': BadRequest, // Invalid parameterss
                    '-32603': ExchangeError, // Internal error
                    '100': BadRequest, // Method error
                    '40110': AuthenticationError, // Malformed Bearer Token
                    '40111': AuthenticationError, // Invalid Bearer Token
                    '40112': PermissionDenied, // Geo IP blocked
                    '40300': PermissionDenied, // Permission denied
                    '40301': NotSupported, // SBE encoding required
                    '42900': OperationRejected, // Max subscriptions per connection, a retry does not help until a channel is unsubscribed
                    '42901': RateLimitExceeded, // Rate limited
                },
                'broad': {
                    // INVALID_REQUEST_PARAMETER is shared by every validation failure, its message tells them apart
                    'must be a multiple of': InvalidOrder,
                    'market not found': BadSymbol,
                    'missing or malformed jwt': AuthenticationError,
                },
            },
            'precisionMode': TICK_SIZE,
            'commonCurrencies': {
            },
            'options': {
                'paradexAccount': undefined, // add {"privateKey": "copy Paradex Private Key from UI", "publicKey": "used when onboard (optional)", "address": "copy Paradex Address from UI"}
                'broker': 'CCXT',
                'fetchMarkets': {
                    // the venue lists thousands of dated options, drop 'option' to load perpetuals and spot only
                    'types': [ 'swap', 'spot', 'option' ],
                },
            },
            'features': {
                'spot': {
                    'extends': 'forSwap',
                    'createOrder': {
                        // spot takes limit and market orders only, no trigger, stop loss or take profit types
                        'triggerPrice': false,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                    },
                },
                'forSwap': {
                    'sandbox': true,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': true,
                        // a stop order fires on the side of the trigger price, there is no direction to choose
                        'triggerDirection': false,
                        'triggerPriceType': undefined,
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': undefined,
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
                        // the venue takes EXPIRE_MAKER, EXPIRE_TAKER or EXPIRE_BOTH as the raw stp param, the unified param is not mapped
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': {
                        'max': 10, // https://docs.paradex.trade/api/prod/orders/batch
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 5000,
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
                        'limit': 5000,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchClosedOrders': undefined,
                    'fetchOHLCV': {
                        'limit': 1000,
                    },
                },
                'swap': {
                    'linear': {
                        'extends': 'forSwap',
                    },
                    'inverse': undefined,
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
                'option': {
                    // dated options settle in USDC and take the same order types as perpetuals
                    'linear': {
                        'extends': 'forSwap',
                    },
                    'inverse': undefined,
                },
            },
        });
    }

    /**
     * @method
     * @name paradex#fetchTime
     * @description fetches the current integer timestamp in milliseconds from the exchange server
     * @see https://docs.paradex.trade/api/prod/system/get-time-unix-milliseconds
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current integer timestamp in milliseconds from the exchange server
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.publicGetSystemTime (params);
        //
        //     {
        //         "server_time": "1681493415023"
        //     }
        //
        return this.safeInteger (response, 'server_time');
    }

    /**
     * @method
     * @name paradex#fetchStatus
     * @description the latest known information on the availability of the exchange API
     * @see https://docs.paradex.trade/api/prod/system/get-state
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure]{@link https://docs.ccxt.com/?id=exchange-status-structure}
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const response = await this.publicGetSystemState (params);
        //
        //     {
        //         "status": "ok"
        //     }
        //
        const status = this.safeString (response, 'status');
        const statusValue = (status === 'ok') ? 'ok' : 'maintenance';
        return {
            'status': statusValue,
            'updated': undefined,
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name paradex#fetchMarkets
     * @description retrieves data on all markets for paradex
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-v-2
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]|string} [params.types] the market types to load, any of 'swap', 'spot' and 'option' as a list or a comma separated string, default is options.fetchMarkets.types, which loads all of them
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const fetchMarketsOptions: Dict = this.options['fetchMarkets'];
        // the types come from params or the option, as a list or a comma separated string such as 'swap,spot'
        const typesSource = ('types' in params) ? params : fetchMarketsOptions;
        let types: string[] = [ 'swap', 'spot', 'option' ];
        const typesString = this.safeString (typesSource, 'types');
        if (typesString !== undefined) {
            types = typesString.split (',');
        } else {
            const typesList = this.safeStringList (typesSource, [ 'types' ]);
            if (typesList !== undefined) {
                types = typesList;
            }
        }
        // the asset kinds of the wanted types
        const assetKinds: Dict = {};
        for (let i = 0; i < types.length; i++) {
            const marketType: string = this.safeString (types, i, '');
            if (marketType === 'swap') {
                assetKinds['PERP'] = true;
            } else if (marketType === 'spot') {
                assetKinds['SPOT'] = true;
            } else if (marketType === 'option') {
                assetKinds['OPTION'] = true;
                assetKinds['PERP_OPTION'] = true;
            } else {
                throw new BadRequest (this.id + ' fetchMarkets() types must be any of swap, spot and option, got ' + marketType);
            }
        }
        const assetKindsList: string[] = this.sort (Object.keys (assetKinds));
        const assetKindsLength = assetKindsList.length;
        const request: Dict = {};
        // every type is the one listing all clients share, a subset of the types is asked for by asset kind
        if (assetKindsLength < 4) {
            request['asset_kind'] = assetKindsList.join (',');
        }
        const response = await this.publicGetV2Markets (this.extend (request, this.omit (params, 'types')));
        //
        //     {
        //         "configs": [
        //             {
        //                 "asset_kind": "PERP",
        //                 "base_currency": "BTC",
        //                 "base_currency_name": "Bitcoin",
        //                 "clamp_rate": "0.0005",
        //                 "delta1_cross_margin_params": {
        //                     "imf_base": "0.02",
        //                     "imf_shift": "0",
        //                     "imf_factor": "0",
        //                     "mmf_factor": "0.5"
        //                 },
        //                 "fee_config": {
        //                     "api_fee": {
        //                         "maker_fee": { "fee": "0" },
        //                         "taker_fee": { "fee": "0.0002" }
        //                     }
        //                 },
        //                 "funding_period_hours": 8,
        //                 "interest_rate": "0.0001",
        //                 "market_kind": "cross",
        //                 "max_funding_rate": "0.05",
        //                 "max_funding_rate_change": "0.0005",
        //                 "max_open_orders": 150,
        //                 "max_order_size": "100",
        //                 "max_tob_spread": "0.02",
        //                 "min_notional": "10",
        //                 "oracle_ewma_factor": "0.043647610787352464",
        //                 "order_size_increment": "0.00001",
        //                 "position_limit": "60",
        //                 "price_bands_width": "0.05",
        //                 "price_feed_id": "",
        //                 "price_tick_size": "0.1",
        //                 "settlement_currency": "USDC"
        //             }
        //         ],
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-PERP",
        //                 "asset_kind": "PERP",
        //                 "base_currency": "BTC",
        //                 "quote_currency": "USD",
        //                 "open_at": 1784170158921,
        //                 "tags": [ "LAYER-1" ],
        //                 "trading_mode": "STANDARD"
        //             }
        //         ]
        //     }
        //
        const data = this.marketsV2Results (response);
        // a kind the types do not name, as a future, is dropped before the costly parse
        const wanted: List = [];
        for (let i = 0; i < data.length; i++) {
            const assetKind = this.safeString (data[i], 'asset_kind');
            if (this.safeBool (assetKinds, assetKind, false)) {
                wanted.push (data[i]);
            }
        }
        return this.parseMarkets (wanted);
    }

    /**
     * @method
     * @ignore
     * @name paradex#marketsV2Results
     * @description rebuilds each market of a v2 markets response in full: a row carries the market's own fields, the config of its asset kind and base currency the fields its markets share, and the row's overrides the shared fields where the market differs, an override with no value leaves the field out
     * @param {object} response the v2 markets response
     * @returns {object[]} the markets, each with every field of the v1 markets response
     */
    marketsV2Results (response: Dict): Dict[] {
        const configs: Dict[] = this.safeList (response, 'configs', []);
        const configsByGroup: Dict = {};
        for (let i = 0; i < configs.length; i++) {
            const config: Dict = configs[i];
            const configGroup = this.safeString (config, 'asset_kind', '') + ':' + this.safeString (config, 'base_currency', '');
            configsByGroup[configGroup] = config;
        }
        const rows: Dict[] = this.safeList (response, 'results', []);
        const result: Dict[] = [];
        for (let i = 0; i < rows.length; i++) {
            const row: Dict = rows[i];
            const rowGroup = this.safeString (row, 'asset_kind', '') + ':' + this.safeString (row, 'base_currency', '');
            const config: Dict = this.safeDict (configsByGroup, rowGroup, {});
            const overrides: Dict = this.safeDict (row, 'overrides', {});
            let market: Dict = this.extend (config, this.omit (row, 'overrides'));
            const overrideKeys = Object.keys (overrides);
            const omitted: string[] = [];
            for (let j = 0; j < overrideKeys.length; j++) {
                const key = overrideKeys[j];
                const value = overrides[key];
                if ((value === undefined) || (value === null)) {
                    omitted.push (key);
                } else {
                    market[key] = value;
                }
            }
            const omittedLength = omitted.length;
            if (omittedLength > 0) {
                market = this.omit (market, omitted);
            }
            result.push (market);
        }
        return result;
    }

    override parseMarket (market: Dict): Market {
        //
        //     {
        //         "symbol": "BODEN-USD-PERP",
        //         "base_currency": "BODEN",
        //         "quote_currency": "USD",
        //         "settlement_currency": "USDC",
        //         "order_size_increment": "1",
        //         "price_tick_size": "0.00001",
        //         "min_notional": "200",
        //         "open_at": 1717065600000,
        //         "expiry_at": 0,
        //         "asset_kind": "PERP",
        //         "position_limit": "2000000",
        //         "price_bands_width": "0.2",
        //         "max_open_orders": 50,
        //         "max_funding_rate": "0.05",
        //         "delta1_cross_margin_params": {
        //             "imf_base": "0.2",
        //             "imf_shift": "180000",
        //             "imf_factor": "0.00071",
        //             "mmf_factor": "0.5"
        //         },
        //         "price_feed_id": "9LScEHse1ioZt2rUuhwiN6bmYnqpMqvZkQJDNUpxVHN5",
        //         "oracle_ewma_factor": "0.14999987905913592",
        //         "max_order_size": "520000",
        //         "max_funding_rate_change": "0.0005",
        //         "max_tob_spread": "0.2"
        //     }
        //
        // {
        //     "symbol":"BTC-USD-96000-C",
        //     "base_currency":"BTC",
        //     "quote_currency":"USD",
        //     "settlement_currency":"USDC",
        //     "order_size_increment":"0.001",
        //     "price_tick_size":"0.01",
        //     "min_notional":"100",
        //     "open_at":"1736764200000",
        //     "expiry_at":"0",
        //     "asset_kind":"PERP_OPTION",
        //     "market_kind":"cross",
        //     "position_limit":"10",
        //     "price_bands_width":"0.05",
        //     "iv_bands_width":"0.05",
        //     "max_open_orders":"100",
        //     "max_funding_rate":"0.02",
        //     "option_cross_margin_params":{
        //        "imf":{
        //           "long_itm":"0.2",
        //           "short_itm":"0.15",
        //           "short_otm":"0.1",
        //           "short_put_cap":"0.5",
        //           "premium_multiplier":"1"
        //        },
        //        "mmf":{
        //           "long_itm":"0.1",
        //           "short_itm":"0.075",
        //           "short_otm":"0.05",
        //           "short_put_cap":"0.5",
        //           "premium_multiplier":"0.5"
        //        }
        //     },
        //     "price_feed_id":"GVXRSBjFk6e6J3NbVPXohDJetcTjaeeuykUpbQF8UoMU",
        //     "oracle_ewma_factor":"0.20000046249626113",
        //     "max_order_size":"2",
        //     "max_funding_rate_change":"0.02",
        //     "max_tob_spread":"0.2",
        //     "interest_rate":"0.0001",
        //     "clamp_rate":"0.02",
        //     "option_type":"CALL",
        //     "strike_price":"96000",
        //     "funding_period_hours":"24",
        //     "tags":[
        //     ]
        //  }
        //
        // spot
        //
        //     {
        //         "symbol": "ETH-USD",
        //         "base_currency": "ETH",
        //         "quote_currency": "USD",
        //         "settlement_currency": "USDC",
        //         "order_size_increment": "0.0001",
        //         "price_tick_size": "0.01",
        //         "min_notional": "10",
        //         "asset_kind": "SPOT",
        //         "market_kind": "cross",
        //         ...
        //     }
        //
        const assetKind = this.safeString (market, 'asset_kind');
        const isSpot = (assetKind === 'SPOT');
        const isOptionPerpetual = (assetKind === 'PERP_OPTION');
        const isOptionDelivery = (assetKind === 'OPTION');
        const isOption = isOptionPerpetual || isOptionDelivery;
        let type: Str = 'swap';
        if (isSpot) {
            type = 'spot';
        } else if (isOption) {
            type = 'option';
        }
        const isSwap = (type === 'swap');
        const marketId = this.safeString (market, 'symbol');
        let quoteId = this.safeString (market, 'quote_currency');
        const baseId = this.safeString (market, 'base_currency');
        let settleId = this.safeString (market, 'settlement_currency');
        if (isSpot) {
            // spot is quoted in "USD" but paid and received in the settlement token (USDC),
            // a spot market has no settle, so the token it trades against is the quote
            quoteId = settleId;
            settleId = undefined;
        }
        const quote = this.safeCurrencyCode (quoteId);
        const base = this.safeCurrencyCode (baseId);
        if ((base === undefined) || (quote === undefined)) {
            return undefined;
        }
        const settle = this.safeCurrencyCode (settleId);
        let symbol: string = base + '/' + quote;
        if (!isSpot && (settle !== undefined)) {
            symbol = symbol + ':' + settle;
        }
        // a market that does not expire leaves expiry_at out
        let expiry: Int = this.safeInteger (market, 'expiry_at', 0);
        const optionType = this.safeString (market, 'option_type');
        const strikePrice = this.safeString (market, 'strike_price');
        if (isOption) {
            const optionTypeSuffix = (optionType === 'CALL') ? 'C' : 'P';
            let deliveryValue = '';
            if (expiry !== 0) {
                deliveryValue = this.yymmdd (expiry) + '-';
            }
            if (strikePrice !== undefined) {
                symbol = symbol + '-' + deliveryValue + strikePrice + '-' + optionTypeSuffix;
            }
        } else {
            expiry = undefined;
        }
        const expireDatetime = (expiry === 0) ? undefined : this.iso8601 (expiry);
        // the fee an api order pays, the market falls back to the default schedule of its type
        const apiFee = this.safeDict (this.safeDict (market, 'fee_config', {}), 'api_fee', {});
        const defaultFees = this.safeDict (this.fees, type, {});
        const makerFee = this.safeNumber (this.safeDict (apiFee, 'maker_fee', {}), 'fee', this.safeNumber (defaultFees, 'maker'));
        const takerFee = this.safeNumber (this.safeDict (apiFee, 'taker_fee', {}), 'fee', this.safeNumber (defaultFees, 'taker'));
        // an rfq only market takes block trades and rejects orders on the book
        const openAt = this.safeInteger (market, 'open_at');
        const tradingMode = this.safeString (market, 'trading_mode');
        let active: Bool = undefined;
        if ((tradingMode !== undefined) || (openAt !== undefined)) {
            const now = this.milliseconds ();
            const isOpen = (openAt === undefined) || (openAt <= now);
            const isLive = (expiry === undefined) || (expiry === 0) || (expiry > now);
            active = (tradingMode !== 'RFQ_ONLY') && isOpen && isLive;
        }
        const linear = (isSpot) ? undefined : true;
        const inverse = (isSpot) ? undefined : false;
        const contractSize = (isSpot) ? undefined : this.parseNumber ('1');
        return this.safeMarketStructure ({
            'id': marketId,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': settleId,
            'type': type,
            'spot': isSpot,
            'margin': undefined,
            'swap': isSwap,
            'future': false,
            'option': isOption,
            'active': active,
            'contract': !isSpot,
            'linear': linear,
            'inverse': inverse,
            'taker': takerFee,
            'maker': makerFee,
            'contractSize': contractSize,
            'expiry': expiry,
            'expiryDatetime': expireDatetime,
            'strike': this.parseNumber (strikePrice),
            'optionType': this.safeStringLower (market, 'option_type'),
            'precision': {
                'amount': this.safeNumber (market, 'order_size_increment'),
                'price': this.safeNumber (market, 'price_tick_size'),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': undefined,
                    'max': this.safeNumber (market, 'max_order_size'),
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
            'created': openAt,
            'info': market,
        });
    }

    override createExpiredOptionMarket (symbol: string): MarketInterface {
        //
        // an option leaves the market list once it expires, while fills, orders and positions still name it
        //
        //     id      NEAR-USD-30OCT26-5_6-C
        //     symbol  NEAR/USD:USDC-261030-5.6-C
        //
        const parts = symbol.split ('-');
        const partsLength = parts.length;
        let base = '';
        let quote = '';
        let settle: Str = undefined;
        let expiryDate: Str = undefined;
        let strike = '';
        let optionType = '';
        if (symbol.indexOf ('/') > -1) {
            if (partsLength !== 4) {
                throw new BadSymbol (this.id + ' does not have market symbol ' + symbol);
            }
            const pair = parts[0];
            const pairParts = pair.split ('/');
            base = this.safeString (pairParts, 0, '');
            const quoteAndSettle = this.safeString (pairParts, 1, '');
            const quoteParts = quoteAndSettle.split (':');
            quote = this.safeString (quoteParts, 0, '');
            settle = this.safeString (quoteParts, 1, quote);
            expiryDate = this.safeString (parts, 1);
            strike = this.safeString (parts, 2, '');
            optionType = this.safeString (parts, 3, '');
        } else {
            if (partsLength !== 5) {
                throw new BadSymbol (this.id + ' does not have market symbol ' + symbol);
            }
            base = this.safeString (parts, 0, '');
            quote = this.safeString (parts, 1, '');
            settle = 'USDC'; // every option on the venue settles in USDC
            expiryDate = this.convertMarketIdExpireDate (this.safeString (parts, 2));
            const strikeId = parts[3];
            strike = strikeId.replace ('_', '.');
            optionType = this.safeString (parts, 4, '');
        }
        if (expiryDate === undefined) {
            throw new BadSymbol (this.id + ' does not have market symbol ' + symbol);
        }
        // the id carries the day without a leading zero, 6NOV26
        let idDate = this.convertExpireDateToMarketIdDate (expiryDate) as string;
        if (idDate.startsWith ('0')) {
            idDate = idDate.slice (1);
        }
        // the id names the expiry day only, the hour depends on the underlying
        const datetime = this.convertExpireDate (expiryDate);
        const timestamp = this.parse8601 (datetime);
        let active: Bool = undefined;
        if (timestamp !== undefined) {
            const nextDay = this.parseToInt (this.sum (timestamp, 86400000));
            if (nextDay <= this.milliseconds ()) {
                active = false;
            }
        }
        const strikeInId = strike.replace ('.', '_');
        const idTail: string = '-' + strikeInId + '-' + optionType;
        const symbolTail: string = '-' + strike + '-' + optionType;
        const optionTypeValue = (optionType === 'C') ? 'call' : 'put';
        return {
            'id': base + '-' + quote + '-' + idDate + idTail,
            'symbol': base + '/' + quote + ':' + settle + '-' + expiryDate + symbolTail,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': base,
            'quoteId': quote,
            'settleId': settle,
            'active': active,
            'type': 'option',
            'subType': 'linear',
            'linear': true,
            'inverse': false,
            'spot': false,
            'swap': false,
            'future': false,
            'option': true,
            'margin': false,
            'contract': true,
            'contractSize': this.parseNumber ('1'),
            'expiry': timestamp,
            'expiryDatetime': datetime,
            'optionType': optionTypeValue,
            'strike': this.parseNumber (strike),
            'precision': {
                'amount': undefined,
                'price': undefined,
            },
            'limits': {
                'amount': {
                    'min': undefined,
                    'max': undefined,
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
            'info': undefined,
        } as MarketInterface;
    }

    override safeMarket (marketId: Str = undefined, market: Market = undefined, delimiter: Str = undefined, marketType: Str = undefined): MarketInterface {
        // a dated option id has five parts, BTC-USD-29MAY26-80000-C
        if ((marketId !== undefined) && (marketId.indexOf ('/') < 0) && (marketId.endsWith ('-C') || marketId.endsWith ('-P'))) {
            const isKnown = (this.markets_by_id !== undefined) && (marketId in this.markets_by_id);
            if (!isKnown) {
                const marketIdParts = marketId.split ('-');
                const marketIdPartsLength = marketIdParts.length;
                if (marketIdPartsLength === 5) {
                    return this.createExpiredOptionMarket (marketId);
                }
            }
        }
        return super.safeMarket (marketId, market, delimiter, marketType);
    }

    parseTradingFee (fee: Dict, market: Market = undefined): TradingFeeInterface {
        //
        //     {
        //         "symbol": "BTC-USD-PERP",
        //         "fee_config": {
        //             "api_fee": {
        //                 "maker_fee": {
        //                     "fee": "0.000075",
        //                     "fee_cap": "0.125",
        //                     "fee_floor": "-0.125"
        //                 },
        //                 "taker_fee": {
        //                     "fee": "0.000125",
        //                     "fee_cap": "0.125",
        //                     "fee_floor": "-0.125"
        //                 }
        //             }
        //         }
        //     }
        //
        const marketId = this.safeString (fee, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const feeConfig: Dict = this.safeDict (fee, 'fee_config', {});
        const apiFee: Dict = this.safeDict (feeConfig, 'api_fee', {});
        const makerFee: Dict = this.safeDict (apiFee, 'maker_fee', {});
        const takerFee: Dict = this.safeDict (apiFee, 'taker_fee', {});
        return {
            'info': fee,
            'symbol': marketResolved['symbol'],
            'maker': this.safeNumber (makerFee, 'fee', this.safeNumber (marketResolved, 'maker')),
            'taker': this.safeNumber (takerFee, 'fee', this.safeNumber (marketResolved, 'taker')),
            'percentage': true,
            'tierBased': false,
        };
    }

    /**
     * @method
     * @name paradex#fetchTradingFee
     * @description fetch the trading fees for a market
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-v-2
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [fee structure]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchTradingFee (symbol: string, params: Dict = {}): Promise<TradingFeeInterface> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTradingFee() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetV2Markets (this.extend (request, params));
        //
        //     {
        //         "configs": [
        //             {
        //                 "asset_kind": "PERP",
        //                 "base_currency": "BTC",
        //                 "fee_config": {
        //                     "api_fee": {
        //                         "maker_fee": {
        //                             "fee": "0.000075"
        //                         },
        //                         "taker_fee": {
        //                             "fee": "0.000125"
        //                         }
        //                     }
        //                 },
        //                 ...
        //             }
        //         ],
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-PERP",
        //                 "asset_kind": "PERP",
        //                 "base_currency": "BTC",
        //                 ...
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.marketsV2Results (response);
        const first = this.safeDict (data, 0);
        if (first === undefined) {
            throw new BadSymbol (this.id + ' fetchTradingFee() could not find a trading fee for ' + symbol);
        }
        return this.parseTradingFee (first, market);
    }

    /**
     * @method
     * @name paradex#fetchTradingFees
     * @description fetch the trading fees for multiple markets
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-v-2
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure} indexed by market symbols
     */
    override async fetchTradingFees (params: Dict = {}): Promise<TradingFees> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.publicGetV2Markets (params);
        //
        //     {
        //         "configs": [
        //             {
        //                 "asset_kind": "PERP",
        //                 "base_currency": "BTC",
        //                 "fee_config": {
        //                     "api_fee": {
        //                         "maker_fee": {
        //                             "fee": "0.000075"
        //                         },
        //                         "taker_fee": {
        //                             "fee": "0.000125"
        //                         }
        //                     }
        //                 },
        //                 ...
        //             }
        //         ],
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-PERP",
        //                 "asset_kind": "PERP",
        //                 "base_currency": "BTC",
        //                 ...
        //             }
        //         ]
        //     }
        //
        const fees: Dict[] = this.marketsV2Results (response);
        // markets left out by options.fetchMarkets.types are skipped
        const loadedFees: Dict[] = this.filterLoadedSummaries (fees);
        const result: Dict = {};
        for (let i = 0; i < loadedFees.length; i++) {
            const fee = this.parseTradingFee (this.extend ({}, loadedFees[i]));
            const symbol = this.safeString (fee, 'symbol');
            result[(symbol as string)] = fee;
        }
        return result as TradingFees;
    }

    /**
     * @method
     * @name paradex#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://docs.paradex.trade/api/prod/markets/klines
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @param {string} [params.price] "last", "mark", "index" (sent as "underlying"), default is "last"
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const maxLimit = 1000; // exchange has undocumented limit slightly above, but this is reliable limit
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchOHLCV', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic ('fetchOHLCV', symbol, since, limit, timeframe, paramsPaginate, maxLimit) as OHLCV[];
        }
        const market = this.market (symbol);
        const request: Dict = {
            'resolution': this.safeString (this.timeframes, timeframe, timeframe),
            'symbol': market['id'],
        };
        const duration = this.parseTimeframe (timeframe);
        const price = this.safeString (paramsPaginate, 'price');
        if (price !== undefined) {
            // the exchange names the index price "underlying" and rejects "index"
            request['price_kind'] = (price === 'index') ? 'underlying' : price;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        const hasEnd = (this.safeInteger (requestUntil, 'end_at') !== undefined);
        const paramsOmitted: Dict = this.omit (paramsUntil, [ 'price' ]);
        // exchange has undocumented limit slightly above, but 1000 is reliable limit
        const limitResolved = ((limit === undefined) || (limit > 1000)) ? 1000 : limit;
        const windowLength = this.parseToInt (duration * (this.parseToInt (limitResolved) + 1) * 1000);
        if (since !== undefined) {
            requestUntil['start_at'] = since;
            // the venue rejects a range wider than its bar cap, so an until past the window is clamped to it
            const barWindowEnd = this.parseToInt (this.sum (since, windowLength - 1));
            const clampedEndAt = this.safeInteger (requestUntil, 'end_at', barWindowEnd);
            if (!hasEnd || (clampedEndAt > barWindowEnd)) {
                requestUntil['end_at'] = barWindowEnd;
            }
        } else {
            const endAtRaw = this.safeInteger (requestUntil, 'end_at', this.milliseconds ());
            const endAt = this.parseToInt (endAtRaw);
            const startAt: number = endAt - (windowLength - 1);
            requestUntil['end_at'] = endAt;
            requestUntil['start_at'] = startAt;
        }
        const response = await this.publicGetMarketsKlines (this.extend (requestUntil, paramsOmitted));
        //
        //     {
        //         "results": [
        //             [
        //                 1720071900000,
        //                 58961.3,
        //                 58961.3,
        //                 58961.3,
        //                 58961.3,
        //                 1591
        //             ]
        //         ]
        //     }
        //
        const data = this.safeList (response, 'results', []) as List;
        return this.parseOHLCVs (data, market, timeframe, since, limit);
    }

    override parseOHLCV (ohlcv: List, market: Market = undefined): OHLCV {
        //
        //     [
        //         1720071900000,
        //         58961.3,
        //         58961.3,
        //         58961.3,
        //         58961.3,
        //         1591
        //     ]
        //
        return [
            this.safeInteger (ohlcv, 0),
            this.safeNumber (ohlcv, 1),
            this.safeNumber (ohlcv, 2),
            this.safeNumber (ohlcv, 3),
            this.safeNumber (ohlcv, 4),
            this.safeNumber (ohlcv, 5),
        ];
    }

    /**
     * @method
     * @name paradex#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const request: NullableDict = this.summariesV2Request (this.summariesV2Markets (symbolsNormalized), symbolsNormalized !== undefined);
        if (request === undefined) {
            return this.parseTickers ([], symbolsNormalized);
        }
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        //
        //     {
        //         "underlyings": [],
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-PERP",
        //                 "oracle_price": "68465.17449906",
        //                 "mark_price": "68465.17449906",
        //                 "last_traded_price": "68495.1",
        //                 "bid": "68477.6",
        //                 "ask": "69578.2",
        //                 "volume_24h": "5815541.397939004",
        //                 "total_volume": "584031465.525259686",
        //                 "created_at": 1718170156580,
        //                 "underlying_price": "67367.37268422",
        //                 "open_interest": "162.272",
        //                 "funding_rate": "0.01629574927887",
        //                 "price_change_rate_24h": "0.009032"
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.summariesV2Results (response);
        if (symbolsNormalized === undefined) {
            return this.parseTickers (this.filterLoadedSummaries (data), symbolsNormalized);
        }
        return this.parseTickers (data, symbolsNormalized);
    }

    /**
     * @method
     * @ignore
     * @name paradex#summariesV2Markets
     * @description the markets a markets/summary request is for, the markets of the symbols, or without symbols every loaded market of the type
     * @param {string[]|undefined} symbols unified market symbols
     * @param {string} [marketType] without symbols, the loaded markets of this type only
     * @returns {object[]} the markets
     */
    summariesV2Markets (symbols: Strings = undefined, marketType: Str = undefined): Market[] {
        const result: Market[] = [];
        const symbolsList: string[] = (symbols === undefined) ? this.symbols : symbols;
        for (let i = 0; i < symbolsList.length; i++) {
            const market = this.market (symbolsList[i]);
            if ((symbols !== undefined) || (marketType === undefined) || (this.safeString (market, 'type') === marketType)) {
                result.push (market);
            }
        }
        return result;
    }

    /**
     * @method
     * @ignore
     * @name paradex#summariesV2Request
     * @description the filter of a markets/summary request for markets, up to a hundred named markets are asked for by symbol, more of them or every loaded market by asset kind, and also by base currency when they include dated options, which the endpoint requires
     * @param {object[]} markets the markets to ask for
     * @param {boolean} bySymbol whether the markets were named, and are asked for by symbol when there are few enough
     * @returns {object|undefined} the request filter, undefined without a market to ask for
     */
    summariesV2Request (markets: Market[], bySymbol: boolean): NullableDict {
        const marketsLength = markets.length;
        if (marketsLength === 0) {
            return undefined;
        }
        if (bySymbol && (marketsLength <= 100)) {
            const marketIds: string[] = [];
            for (let i = 0; i < marketsLength; i++) {
                const marketId: string = this.safeString (markets[i], 'id', '');
                marketIds.push (marketId);
            }
            return {
                'symbol': marketIds.join (','),
            };
        }
        const assetKinds: Dict = {};
        const baseIds: Dict = {};
        for (let i = 0; i < marketsLength; i++) {
            const market = markets[i];
            assetKinds[this.marketAssetKind (market)] = true;
            baseIds[this.safeString (market, 'baseId', '')] = true;
        }
        const assetKindsList: string[] = this.sort (Object.keys (assetKinds));
        const request: Dict = {
            'asset_kind': assetKindsList.join (','),
        };
        if ('OPTION' in assetKinds) {
            const baseIdsList: string[] = this.sort (Object.keys (baseIds));
            request['base_asset'] = baseIdsList.join (',');
        }
        return request;
    }

    /**
     * @method
     * @ignore
     * @name paradex#marketAssetKind
     * @description the asset kind of a market, PERP, PERP_OPTION, OPTION or SPOT
     * @param {object} market a unified market structure
     * @returns {string} the asset kind
     */
    marketAssetKind (market: Market): string {
        const assetKind = this.safeString (this.safeDict (market, 'info', {}), 'asset_kind');
        if (assetKind !== undefined) {
            return assetKind;
        }
        // an expired option rebuilt from its id has no info
        if (this.safeBool (market, 'option', false)) {
            return 'OPTION';
        }
        if (this.safeBool (market, 'spot', false)) {
            return 'SPOT';
        }
        return 'PERP';
    }

    /**
     * @method
     * @ignore
     * @name paradex#summariesV2Results
     * @description the rows of a markets/summary response, a dated option row takes the underlying price, risk free rate and future funding rate its base asset shares, which the response sends once per base in underlyings
     * @param {object} response the markets/summary response
     * @returns {object[]} the rows
     */
    summariesV2Results (response: Dict): Dict[] {
        const rows: Dict[] = this.safeList (response, 'results', []);
        const underlyings: Dict[] = this.safeList (response, 'underlyings', []);
        const underlyingsLength = underlyings.length;
        if (underlyingsLength === 0) {
            return rows;
        }
        const underlyingsByBase: Dict = {};
        for (let i = 0; i < underlyingsLength; i++) {
            const underlying: Dict = underlyings[i];
            underlyingsByBase[this.safeString (underlying, 'base_asset', '')] = underlying;
        }
        const result: Dict[] = [];
        for (let i = 0; i < rows.length; i++) {
            const row: Dict = rows[i];
            const marketId = this.safeString (row, 'symbol', '');
            const marketIdParts = marketId.split ('-');
            const underlying: NullableDict = this.safeDict (underlyingsByBase, this.safeString (marketIdParts, 0, ''));
            if ((underlying !== undefined) && !('underlying_price' in row)) {
                // the volume and open interest of the base are not the option's own
                const shared: Dict = {
                    'underlying_price': this.safeString (underlying, 'underlying_price'),
                    'risk_free_rate': this.safeString (underlying, 'risk_free_rate'),
                };
                const futureFundingRate = this.safeString (underlying, 'future_funding_rate');
                if (futureFundingRate !== undefined) {
                    shared['future_funding_rate'] = futureFundingRate;
                }
                result.push (this.extend (shared, row));
            } else {
                result.push (row);
            }
        }
        return result;
    }

    /**
     * @method
     * @ignore
     * @name paradex#filterLoadedSummaries
     * @description keeps the markets or markets/summary rows of loaded markets, the endpoints also answer for the USDC collateral and for market types left out by options.fetchMarkets.types
     * @param {object[]} summaries the results of markets or markets/summary
     * @param {string} [marketType] keep this market type only
     * @returns {object[]} the rows of loaded markets
     */
    filterLoadedSummaries (summaries: Dict[], marketType: Str = undefined): Dict[] {
        const result: Dict[] = [];
        const marketsById: NullableDict = this.markets_by_id;
        if (marketsById === undefined) {
            return result;
        }
        for (let i = 0; i < summaries.length; i++) {
            const summary = summaries[i];
            const marketId = this.safeString (summary, 'symbol');
            if ((marketId !== undefined) && (marketId in marketsById)) {
                if (marketType === undefined) {
                    result.push (summary);
                } else {
                    const market = this.safeMarket (marketId);
                    if (this.safeString (market, 'type') === marketType) {
                        result.push (summary);
                    }
                }
            }
        }
        return result;
    }

    /**
     * @method
     * @name paradex#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-PERP",
        //                 "oracle_price": "68465.17449906",
        //                 "mark_price": "68465.17449906",
        //                 "last_traded_price": "68495.1",
        //                 "bid": "68477.6",
        //                 "ask": "69578.2",
        //                 "volume_24h": "5815541.397939004",
        //                 "total_volume": "584031465.525259686",
        //                 "created_at": 1718170156580,
        //                 "underlying_price": "67367.37268422",
        //                 "open_interest": "162.272",
        //                 "funding_rate": "0.01629574927887",
        //                 "price_change_rate_24h": "0.009032"
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.summariesV2Results (response);
        const ticker = this.safeDict (data, 0);
        if (ticker === undefined) {
            throw new BadSymbol (this.id + ' fetchTicker() could not find a ticker for ' + symbol);
        }
        return this.parseTicker (ticker, market);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         "symbol": "BTC-USD-PERP",
        //         "oracle_price": "68465.17449906",
        //         "mark_price": "68465.17449906",
        //         "last_traded_price": "68495.1",
        //         "bid": "68477.6",
        //         "ask": "69578.2",
        //         "volume_24h": "5815541.397939004",
        //         "total_volume": "584031465.525259686",
        //         "created_at": 1718170156581,
        //         "underlying_price": "67367.37268422",
        //         "open_interest": "162.272",
        //         "funding_rate": "0.01629574927887",
        //         "price_change_rate_24h": "0.009032"
        //     }
        //
        let percentage = this.safeString (ticker, 'price_change_rate_24h');
        if (percentage !== undefined) {
            percentage = Precise.stringMul (percentage, '100');
        }
        const last = this.safeString (ticker, 'last_traded_price');
        const marketId = this.safeString (ticker, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger (ticker, 'created_at');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': this.safeString (ticker, 'bid'),
            'bidVolume': this.safeString (ticker, 'bid_size'),
            'ask': this.safeString (ticker, 'ask'),
            'askVolume': this.safeString (ticker, 'ask_size'),
            'vwap': undefined,
            'open': undefined,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': percentage,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': this.safeString (ticker, 'volume_24h'),
            'markPrice': this.safeString (ticker, 'mark_price'),
            'indexPrice': this.safeString (ticker, 'underlying_price'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name paradex#fetchFundingRates
     * @description fetches the current funding rate for multiple markets
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string[]} [symbols] unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async fetchFundingRates (symbols: Strings = undefined, params: Dict = {}): Promise<FundingRates> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        // only a perpetual funds, without symbols the loaded perpetuals are asked for
        const request: NullableDict = this.summariesV2Request (this.summariesV2Markets (symbolsNormalized, 'swap'), symbolsNormalized !== undefined);
        if (request === undefined) {
            return this.parseFundingRates ([], symbolsNormalized);
        }
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        const data: Dict[] = this.summariesV2Results (response);
        if (symbolsNormalized === undefined) {
            return this.parseFundingRates (this.filterLoadedSummaries (data, 'swap'), symbolsNormalized);
        }
        return this.parseFundingRates (data, symbolsNormalized);
    }

    /**
     * @method
     * @name paradex#fetchFundingRate
     * @description fetches the current funding rate
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const marketSymbol: string = market['symbol'];
        const rates = await this.fetchFundingRates ([ marketSymbol ], params);
        const rate = this.safeDict (rates, marketSymbol);
        if (rate === undefined) {
            throw new BadSymbol (this.id + ' fetchFundingRate() could not find a funding rate for ' + symbol);
        }
        return rate as FundingRate;
    }

    override parseFundingRate (contract: NullableDict, market: Market = undefined): FundingRate {
        //
        //     {
        //         "symbol": "BTC-USD-PERP",
        //         "oracle_price": "68465.17449906",
        //         "mark_price": "68465.17449906",
        //         "last_traded_price": "68495.1",
        //         "bid": "68477.6",
        //         "ask": "69578.2",
        //         "volume_24h": "5815541.397939004",
        //         "total_volume": "584031465.525259686",
        //         "created_at": 1718170156580,
        //         "underlying_price": "67367.37268422",
        //         "open_interest": "162.272",
        //         "funding_rate": "0.01629574927887",
        //         "price_change_rate_24h": "0.009032"
        //     }
        //
        const marketId = this.safeString (contract, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market, undefined, 'swap');
        const timestamp = this.safeInteger (contract, 'created_at');
        // the summary answers for every product, and only a perpetual funds: an
        // option row carries an empty funding_rate and a period of zero. left
        // without a symbol, parseFundingRates drops the row
        const rate = this.safeString (contract, 'funding_rate');
        const funds = (marketResolved['swap'] === true) && (rate !== undefined) && (rate !== '');
        // the funding period belongs to the market and is not always eight hours:
        // fetchMarkets documents one on twenty four. funding accrues each second
        // against an index, and this rate is the amount for a whole period
        const hours = this.safeString (this.safeDict (marketResolved, 'info', {}), 'funding_period_hours');
        // zero hours is not an interval, and a caller annualising a rate divides by it
        let interval: Str = undefined;
        if ((hours !== undefined) && Precise.stringGt (hours, '0')) {
            interval = hours + 'h';
        }
        const symbol = funds ? marketResolved['symbol'] : undefined;
        return {
            'info': contract,
            'symbol': symbol,
            'markPrice': this.safeNumber (contract, 'mark_price'),
            'indexPrice': this.safeNumber (contract, 'underlying_price'),
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'fundingRate': this.safeNumber (contract, 'funding_rate'),
            'fundingTimestamp': undefined,
            'fundingDatetime': undefined,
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
     * @name paradex#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.paradex.trade/api/prod/markets/get-orderbook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return, up to 100 per side, default is 20
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.price_tick] aggregate the levels to this price increment, one of the values the market allows
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = { 'market': market['id'] };
        if (limit !== undefined) {
            request['depth'] = Math.min (limit, 100);
        }
        const response = await this.publicGetOrderbookMarket (this.extend (request, params));
        //
        //     {
        //         "market": "BTC-USD-PERP",
        //         "seq_no": 14115975,
        //         "last_updated_at": 1718172538340,
        //         "asks": [
        //             [
        //                 "69578.2",
        //                 "3.019"
        //             ]
        //         ],
        //         "bids": [
        //             [
        //                 "68477.6",
        //                 "0.1"
        //             ]
        //         ]
        //     }
        //
        const timestamp = this.safeInteger (response, 'last_updated_at');
        const orderbook = this.parseOrderBook (response, market['symbol'], timestamp);
        orderbook['nonce'] = this.safeInteger (response, 'seq_no');
        return orderbook;
    }

    /**
     * @method
     * @name paradex#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.paradex.trade/api/prod/trades/trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch trades for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchTrades', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallCursor ('fetchTrades', symbol, since, limit, paramsPaginate, 'next', 'cursor', undefined, 100) as Trade[];
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        if (limit !== undefined) {
            request['page_size'] = Math.min (limit, 1000);
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        const response = await this.publicGetTrades (this.extend (requestUntil, paramsUntil));
        //
        //     {
        //         "next": "...",
        //         "prev": "...",
        //         "results": [
        //             {
        //                 "id": "1718154353750201703989430001",
        //                 "market": "BTC-USD-PERP",
        //                 "side": "BUY",
        //                 "size": "0.026",
        //                 "price": "69578.2",
        //                 "created_at": 1718154353750,
        //                 "trade_type": "FILL"
        //             }
        //         ]
        //     }
        //
        const trades = this.safeList (response, 'results', []);
        const tagged: List = [];
        for (let i = 0; i < trades.length; i++) {
            tagged.push (this.extend (trades[i], { 'next': this.safeString (response, 'next') }));
        }
        return this.parseTrades (tagged, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // fetchTrades (public)
        //
        //     {
        //         "id": "1718154353750201703989430001",
        //         "market": "BTC-USD-PERP",
        //         "side": "BUY",
        //         "size": "0.026",
        //         "price": "69578.2",
        //         "created_at": 1718154353750,
        //         "trade_type": "FILL"
        //     }
        //
        // fetchMyTrades (private)
        //
        //     {
        //         "id": "1718947571560201703986670001",
        //         "side": "BUY",
        //         "liquidity": "TAKER",
        //         "market": "BTC-USD-PERP",
        //         "order_id": "1718947571540201703992340000",
        //         "price": "64852.9",
        //         "size": "0.01",
        //         "fee": "0.1945587",
        //         "fee_currency": "USDC",
        //         "created_at": 1718947571569,
        //         "remaining_size": "0",
        //         "client_id": "",
        //         "fill_type": "FILL"
        //     }
        //
        const marketId = this.safeString (trade, 'market');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const id = this.safeString (trade, 'id');
        const timestamp = this.safeInteger (trade, 'created_at');
        const priceString = this.safeString (trade, 'price');
        const amountString = this.safeString (trade, 'size');
        const side = this.safeStringLower (trade, 'side');
        const liability = this.safeStringLower (trade, 'liquidity', 'taker');
        const isTaker = liability === 'taker';
        let takerOrMaker: Str = 'maker';
        if (isTaker) {
            takerOrMaker = 'taker';
        }
        const currencyId = this.safeString (trade, 'fee_currency');
        const code = this.safeCurrencyCode (currencyId);
        return this.safeTrade ({
            'info': trade,
            'id': id,
            'order': this.safeString (trade, 'order_id'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'type': undefined,
            'takerOrMaker': takerOrMaker,
            'side': side,
            'price': priceString,
            'amount': amountString,
            'cost': undefined,
            'fee': {
                'cost': this.safeString (trade, 'fee'),
                'currency': code,
                'rate': undefined,
            },
        }, marketResolved);
    }

    /**
     * @method
     * @name paradex#fetchOpenInterest
     * @description retrieves the open interest of a contract trading pair
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string} symbol unified CCXT market symbol
     * @param {object} [params] exchange specific parameters
     * @returns {object} an open interest structure{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterest (symbol: string, params: Dict = {}): Promise<OpenInterest> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['contract']) {
            throw new BadRequest (this.id + ' fetchOpenInterest() supports contract markets only');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-PERP",
        //                 "oracle_price": "68465.17449906",
        //                 "mark_price": "68465.17449906",
        //                 "last_traded_price": "68495.1",
        //                 "bid": "68477.6",
        //                 "ask": "69578.2",
        //                 "volume_24h": "5815541.397939004",
        //                 "total_volume": "584031465.525259686",
        //                 "created_at": 1718170156580,
        //                 "underlying_price": "67367.37268422",
        //                 "open_interest": "162.272",
        //                 "funding_rate": "0.01629574927887",
        //                 "price_change_rate_24h": "0.009032"
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.summariesV2Results (response);
        const interest = this.safeDict (data, 0);
        if (interest === undefined) {
            throw new BadSymbol (this.id + ' fetchOpenInterest() could not find the open interest for ' + symbol);
        }
        return this.parseOpenInterest (interest, market);
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        //
        //     {
        //         "symbol": "BTC-USD-PERP",
        //         "oracle_price": "68465.17449904",
        //         "mark_price": "68465.17449906",
        //         "last_traded_price": "68495.1",
        //         "bid": "68477.6",
        //         "ask": "69578.2",
        //         "volume_24h": "5815541.397939004",
        //         "total_volume": "584031465.525259686",
        //         "created_at": 1718170156580,
        //         "underlying_price": "67367.37268422",
        //         "open_interest": "162.272",
        //         "funding_rate": "0.01629574927887",
        //         "price_change_rate_24h": "0.009032"
        //     }
        //
        const timestamp = this.safeInteger (interest, 'created_at');
        const marketId = this.safeString (interest, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        return this.safeOpenInterest ({
            'symbol': symbol,
            'openInterestAmount': this.safeString (interest, 'open_interest'),
            'openInterestValue': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': interest,
        }, marketResolved);
    }

    hashMessage (message: string | Uint8Array): string {
        const hashed: string = this.hash (message, keccak, 'hex');
        return '0x' + hashed;
    }

    signHash (hash: string, privateKey: string): string {
        const signature: Dict = ecdsa (hash.slice (-64), privateKey.slice (-64), secp256k1, undefined);
        const r = this.safeString (signature, 'r', '');
        const s = this.safeString (signature, 's', '');
        const v = this.intToBase16 (this.sum (27, signature['v']));
        return '0x' + r.padStart (64, '0') + s.padStart (64, '0') + v;
    }

    signMessage (message: string | Uint8Array, privateKey: string): string {
        return this.signHash (this.hashMessage (message), privateKey.slice (-64));
    }

    async getSystemConfig (): Promise<Dict> {
        if (this.safeDict (this.options, 'systemConfig') === undefined) {
            const response = await this.publicGetSystemConfig ();
            this.options['systemConfig'] = response;
        }
        return this.safeDict (this.options, 'systemConfig', {});
    }

    async prepareParadexDomain (l1: boolean = false): Promise<Dict> {
        const systemConfig = await this.getSystemConfig ();
        if (l1) {
            const l1D = {
                'name': 'Paradex',
                'chainId': this.safeString (systemConfig, 'l1_chain_id'),
                'version': '1',
            };
            return l1D;
        }
        const domain = {
            'name': 'Paradex',
            'chainId': this.safeString (systemConfig, 'starknet_chain_id'),
            'version': 1,
        };
        return domain;
    }

    async retrieveAccount (): Promise<Dict> {
        if (this.safeDict (this.options, 'paradexAccount') === undefined) {
            this.checkRequiredCredentials ();
            const systemConfig = await this.getSystemConfig ();
            const domain = await this.prepareParadexDomain (true);
            const messageTypes = {
                'Constant': [
                    { 'name': 'action', 'type': 'string' },
                ],
            };
            const message = {
                'action': 'STARK Key',
            };
            const msg = this.ethEncodeStructuredData (domain, messageTypes, message);
            const signature = this.signMessage (msg, this.privateKey);
            const account = this.retrieveStarkAccount (
                signature,
                this.safeString (systemConfig, 'paraclear_account_hash'),
                this.safeString (systemConfig, 'paraclear_account_proxy_hash')
            );
            this.options['paradexAccount'] = account;
        }
        return this.safeDict (this.options, 'paradexAccount', {});
    }

    async onboarding (params: Dict = {}): Promise<Dict> {
        const account = await this.retrieveAccount ();
        const req = {
            'action': 'Onboarding',
        };
        const domain = await this.prepareParadexDomain ();
        const messageTypes = {
            'Constant': [
                { 'name': 'action', 'type': 'felt' },
            ],
        };
        const msg = this.starknetEncodeStructuredData (domain, messageTypes, req, this.safeString (account, 'address'));
        const signature = this.starknetSign (msg, account['privateKey']);
        const request: Dict = {
            'signature': signature,
            'account': this.safeString (account, 'address'),
            'public_key': this.safeString (account, 'publicKey'),
        };
        const response = await this.privatePostOnboarding (this.extend (params, request));
        return response;
    }

    async authenticateRest (params: Dict = {}): Promise<Str> {
        const cachedToken = this.safeString (this.options, 'authToken');
        const now = this.parseToInt (this.nonce ());
        if (cachedToken !== undefined) {
            const cachedExpires = this.safeInteger (this.options, 'expires');
            if (cachedExpires === undefined) {
                throw new ExchangeError (this.id + ' authenticateRest() missing cachedExpires');
            }
            if (now < cachedExpires) {
                return cachedToken;
            }
        }
        const account = await this.retrieveAccount ();
        // https://docs.paradex.trade/api-reference/general-information/authentication
        const expires = now + 180;
        const req = {
            'method': 'POST',
            'path': '/v1/auth',
            'body': '',
            'timestamp': now,
            'expiration': expires,
        };
        const domain = await this.prepareParadexDomain ();
        const messageTypes = {
            'Request': [
                { 'name': 'method', 'type': 'felt' },
                { 'name': 'path', 'type': 'felt' },
                { 'name': 'body', 'type': 'felt' },
                { 'name': 'timestamp', 'type': 'felt' },
                { 'name': 'expiration', 'type': 'felt' },
            ],
        };
        const msg = this.starknetEncodeStructuredData (domain, messageTypes, req, this.safeString (account, 'address'));
        const signature = this.starknetSign (msg, account['privateKey']);
        const request: Dict = {
            'signature': signature,
            'account': this.safeString (account, 'address'),
            'timestamp': now,
            'expiration': expires,
        };
        const response = await this.privatePostAuth (this.extend (params, request));
        //
        // {
        //     jwt_token: "ooooccxtooootoooootheoooomoonooooo"
        // }
        //
        const token = this.safeString (response, 'jwt_token');
        this.options['authToken'] = token;
        this.options['expires'] = expires;
        return token;
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // {
        //     "account": "0x4638e3041366aa71720be63e32e53e1223316c7f0d56f7aa617542ed1e7512x",
        //     "avg_fill_price": "26000",
        //     "client_id": "x1234",
        //     "cancel_reason": "NOT_ENOUGH_MARGIN",
        //     "created_at": 1681493746016,
        //     "flags": [
        //         "REDUCE_ONLY"
        //     ],
        //     "id": "123456",
        //     "instruction": "GTC",
        //     "last_updated_at": 1681493746016,
        //     "market": "BTC-USD-PERP",
        //     "price": "26000",
        //     "published_at": 1681493746016,
        //     "received_at": 1681493746016,
        //     "remaining_size": "0",
        //     "seq_no": 1681471234972000000,
        //     "side": "BUY",
        //     "size": "0.05",
        //     "status": "NEW",
        //     "stp": "EXPIRE_MAKER",
        //     "timestamp": 1681493746016,
        //     "trigger_price": "26000",
        //     "type": "MARKET"
        // }
        //
        const timestamp = this.safeInteger (order, 'created_at');
        const orderId = this.safeString (order, 'id');
        // a client id is free text, omitZero would drop every non-numeric one in php
        let clientOrderId = this.safeString (order, 'client_id');
        if (clientOrderId === '') {
            clientOrderId = undefined;
        }
        const marketId = this.safeString (order, 'market');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const price = this.safeString (order, 'price');
        const amount = this.safeString (order, 'size');
        const orderType = this.safeString (order, 'type');
        const cancelReason = this.safeString (order, 'cancel_reason');
        let status = this.safeString (order, 'status');
        if (cancelReason !== undefined) {
            if (cancelReason === 'NOT_ENOUGH_MARGIN' || cancelReason === 'ORDER_EXCEEDS_POSITION_LIMIT') {
                status = 'rejected';
            } else {
                status = 'canceled';
            }
        }
        const side = this.safeStringLower (order, 'side');
        const average = this.omitZero (this.safeString (order, 'avg_fill_price'));
        const remaining = this.omitZero (this.safeString (order, 'remaining_size'));
        const triggerPrice = this.omitZero (this.safeString (order, 'trigger_price'));
        let stopLossPrice: Str = undefined;
        let takeProfitPrice: Str = undefined;
        if (orderType !== undefined) {
            if (orderType.indexOf ('STOP_LOSS') >= 0) {
                stopLossPrice = triggerPrice;
            } else if (orderType.indexOf ('TAKE_PROFIT') >= 0) {
                takeProfitPrice = triggerPrice;
            }
        }
        const timeInForce = this.parseTimeInForce (this.safeString (order, 'instruction'));
        let postOnly: Bool = undefined;
        if (timeInForce !== undefined) {
            postOnly = (timeInForce === 'PO');
        }
        const lastUpdateTimestamp = this.safeInteger (order, 'last_updated_at');
        const flags = this.safeList (order, 'flags');
        let reduceOnly: Bool = undefined;
        if (flags !== undefined) {
            reduceOnly = this.inArray ('REDUCE_ONLY', flags);
        }
        return this.safeOrder ({
            'id': orderId,
            'clientOrderId': clientOrderId,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': lastUpdateTimestamp,
            'status': this.parseOrderStatus (status),
            'symbol': symbol,
            'type': this.parseOrderType (orderType),
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'reduceOnly': reduceOnly,
            'side': side,
            'price': price,
            'triggerPrice': triggerPrice,
            'takeProfitPrice': takeProfitPrice,
            'stopLossPrice': stopLossPrice,
            'average': average,
            'amount': amount,
            'filled': undefined,
            'remaining': remaining,
            'cost': undefined,
            'trades': undefined,
            'fee': {
                'cost': undefined,
                'currency': undefined,
            },
            'info': order,
        }, marketResolved);
    }

    parseTimeInForce (timeInForce: Str): Str {
        const timeInForces: Dict = {
            'IOC': 'IOC',
            'GTC': 'GTC',
            'POST_ONLY': 'PO',
            'RPI': 'PO', // retail price improvement orders only rest on the book, the raw instruction stays in info
        };
        return this.safeString (timeInForces, (timeInForce as string));
    }

    parseOrderStatus (status: Str): Str {
        if (status !== undefined) {
            const statuses: Dict = {
                'NEW': 'open',
                'UNTRIGGERED': 'open',
                'OPEN': 'open',
                'CLOSED': 'closed',
            };
            return this.safeString (statuses, status, status);
        }
        return undefined;
    }

    parseOrderType (type: Str): Str {
        const types: Dict = {
            'LIMIT': 'limit',
            'MARKET': 'market',
            'STOP_LIMIT': 'limit',
            'STOP_MARKET': 'market',
            'STOP_LOSS_LIMIT': 'limit',
            'STOP_LOSS_MARKET': 'market',
            'TAKE_PROFIT_LIMIT': 'limit',
            'TAKE_PROFIT_MARKET': 'market',
        };
        return this.safeStringLower (types, type, type);
    }

    scaleNumber (num: Str): Str {
        return Precise.stringMul (num, '100000000');
    }

    encodeTimeInForce (timeInForce: string): Str {
        const timeInForces: Dict = {
            'GTC': 'GTC',
            'IOC': 'IOC',
            'PO': 'POST_ONLY',
            'POST_ONLY': 'POST_ONLY',
            'RPI': 'RPI',
        };
        const instruction = this.safeString (timeInForces, timeInForce);
        if (instruction === undefined) {
            throw new NotSupported (this.id + ' createOrder() does not support timeInForce ' + timeInForce + ', supported values are GTC, IOC, PO and RPI');
        }
        return instruction;
    }

    createOrderRequest (symbol: Str, type: Str, side: Str, amount: Num, price: Num = undefined, params: Dict = {}): Dict {
        if (type === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a type argument');
        }
        if (side === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a side argument');
        }
        const market = this.market (symbol);
        const reduceOnlyParam = this.safeBool2 (params, 'reduceOnly', 'reduce_only');
        let reduceOnly: boolean = (reduceOnlyParam === true);
        const orderType = type.toUpperCase ();
        const orderSide = side.toUpperCase ();
        const request: Dict = {
            'market': market['id'],
            'side': orderSide,
            'type': orderType, // LIMIT/MARKET/STOP_LIMIT/STOP_MARKET,STOP_LOSS_MARKET,STOP_LOSS_LIMIT,TAKE_PROFIT_MARKET,TAKE_PROFIT_LIMIT
        };
        const triggerPrice = this.safeString2 (params, 'triggerPrice', 'stopPrice');
        const stopLossPrice = this.safeString (params, 'stopLossPrice');
        const takeProfitPrice = this.safeString (params, 'takeProfitPrice');
        const isMarket = orderType === 'MARKET';
        const isTakeProfitOrder = (takeProfitPrice !== undefined);
        const isStopLossOrder = (stopLossPrice !== undefined);
        const isStopOrder = (triggerPrice !== undefined) || isTakeProfitOrder || isStopLossOrder;
        const timeInForce = this.safeStringUpper (params, 'timeInForce');
        const postOnly = this.isPostOnly (isMarket, false, params);
        let instruction: Str = 'GTC';
        if (timeInForce !== undefined) {
            instruction = this.encodeTimeInForce (timeInForce);
        }
        if (postOnly && (instruction !== 'RPI')) {
            instruction = 'POST_ONLY';
        }
        if ((instruction === 'POST_ONLY') || (instruction === 'RPI')) {
            // both instructions only rest on the book, the exchange rejects them on market and trigger orders
            if (isMarket) {
                throw new InvalidOrder (this.id + ' createOrder() market orders cannot be post only or RPI');
            }
            if (isStopOrder) {
                throw new InvalidOrder (this.id + ' createOrder() trigger, stop loss and take profit orders cannot be post only or RPI');
            }
        }
        request['instruction'] = instruction;
        // the exchange requires the price to be omitted for every market order type
        if ((price !== undefined) && !isMarket) {
            request['price'] = this.priceToPrecision (symbol, price);
        }
        const clientOrderId = this.safeStringN (params, [ 'clOrdID', 'clientOrderId', 'client_order_id' ]);
        if (clientOrderId !== undefined) {
            request['client_id'] = clientOrderId;
        }
        const [ recvWindow, paramsRecvWindow ] = this.handleOptionAndParams2 (params, 'createOrder', 'recvWindow', 'recv_window');
        if (recvWindow !== undefined) {
            request['recv_window'] = this.parseToInt (recvWindow);
        }
        const isTakeProfitOrStopLoss = isStopLossOrder || isTakeProfitOrder;
        let sizeString: Str = '0';
        // a stop loss or take profit order with a size of 0 closes the whole position when triggered
        const amountStr = this.numberToString (amount);
        if (!isTakeProfitOrStopLoss || ((amountStr !== undefined) && Precise.stringGt (amountStr, '0'))) {
            sizeString = this.amountToPrecision (symbol, amount);
        }
        let stopPrice: Str = undefined;
        if (isStopOrder) {
            if (isTakeProfitOrStopLoss) {
                // flags: Reduce_Only must be provided for TPSL orders.
                reduceOnly = true;
            }
            if (isStopLossOrder) {
                stopPrice = this.priceToPrecision (symbol, stopLossPrice);
                request['type'] = (isMarket) ? 'STOP_LOSS_MARKET' : 'STOP_LOSS_LIMIT';
            } else if (isTakeProfitOrder) {
                stopPrice = this.priceToPrecision (symbol, takeProfitPrice);
                request['type'] = (isMarket) ? 'TAKE_PROFIT_MARKET' : 'TAKE_PROFIT_LIMIT';
            } else {
                stopPrice = this.priceToPrecision (symbol, triggerPrice);
                request['type'] = (isMarket) ? 'STOP_MARKET' : 'STOP_LIMIT';
            }
        }
        if (stopPrice !== undefined) {
            request['trigger_price'] = stopPrice;
        }
        request['size'] = sizeString;
        if (reduceOnly === true) {
            request['flags'] = [
                'REDUCE_ONLY',
            ];
        }
        const paramsOmitted: Dict = this.omit (paramsRecvWindow, [ 'reduceOnly', 'reduce_only', 'clOrdID', 'clientOrderId', 'client_order_id', 'postOnly', 'post_only', 'timeInForce', 'stopPrice', 'triggerPrice', 'stopLossPrice', 'takeProfitPrice' ]);
        return this.extend (request, paramsOmitted);
    }

    async signOrderRequest (request: Dict, modify: boolean = false): Promise<Dict> {
        const account = await this.retrieveAccount ();
        const now = this.milliseconds ();
        const orderType = this.safeString (request, 'type');
        if (orderType === undefined) {
            throw new ExchangeError (this.id + ' signOrderRequest() missing orderType');
        }
        const isMarket = (orderType.indexOf ('MARKET') >= 0);
        let orderPrice: Str = '0';
        if (!isMarket) {
            orderPrice = this.scaleNumber (this.safeString (request, 'price'));
        }
        const encodedMarket = this.stringToBase16 (this.safeString (request, 'market'));
        const side = (this.safeString (request, 'side') === 'BUY') ? '1' : '2';
        const orderReq: Dict = {
            'timestamp': now,
            'market': encodedMarket,
            'side': side,
            'orderType': this.stringToBase16 (this.safeString (request, 'type')),
            'size': this.scaleNumber (this.safeString (request, 'size')),
            'price': orderPrice,
        };
        const orderFields = [
            { 'name': 'timestamp', 'type': 'felt' },
            { 'name': 'market', 'type': 'felt' },
            { 'name': 'side', 'type': 'felt' },
            { 'name': 'orderType', 'type': 'felt' },
            { 'name': 'size', 'type': 'felt' },
            { 'name': 'price', 'type': 'felt' },
        ];
        let messageTypes = {};
        if (modify) {
            orderReq['id'] = this.safeString (request, 'id');
            orderFields.push ({ 'name': 'id', 'type': 'felt' });
            messageTypes = {
                'ModifyOrder': orderFields,
            };
        } else {
            messageTypes = {
                'Order': orderFields,
            };
        }
        const domain = await this.prepareParadexDomain ();
        const msg = this.starknetEncodeStructuredData (domain, messageTypes, orderReq, this.safeString (account, 'address'));
        const signature = this.starknetSign (msg, account['privateKey']);
        const signedRequest: Dict = this.extend (request, {
            'signature': signature,
            'signature_timestamp': orderReq['timestamp'],
        });
        return signedRequest;
    }

    /**
     * @method
     * @name paradex#createOrder
     * @description create a trade order
     * @see https://docs.paradex.trade/api/prod/orders/new
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fullfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.stopPrice] alias for triggerPrice
     * @param {float} [params.triggerPrice] The price a trigger order is triggered at
     * @param {float} [params.stopLossPrice] the price that a stop loss order is triggered at, an amount of 0 closes the whole position
     * @param {float} [params.takeProfitPrice] the price that a take profit order is triggered at, an amount of 0 closes the whole position
     * @param {string} [params.timeInForce] "GTC", "IOC", "PO" or "RPI" (retail price improvement), "FOK" and "GTD" are not supported
     * @param {bool} [params.postOnly] true or false
     * @param {bool} [params.reduceOnly] Ensures that the executed order does not flip the opened position.
     * @param {string} [params.clientOrderId] a unique id for the order
     * @param {int} [params.recvWindow] the number of milliseconds after the signature timestamp the order is accepted for, the exchange applies its own default when omitted
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        let request = this.createOrderRequest (symbol, type, side, amount, price, params);
        request = await this.signOrderRequest (request);
        const response = await this.privatePostOrders (request);
        //
        // {
        //     "account": "0x4638e3041366aa71720be63e32e53e1223316c7f0d56f7aa617542ed1e7512x",
        //     "avg_fill_price": "26000",
        //     "cancel_reason": "NOT_ENOUGH_MARGIN",
        //     "client_id": "x1234",
        //     "created_at": 1681493746016,
        //     "flags": [
        //       "REDUCE_ONLY"
        //     ],
        //     "id": "123456",
        //     "instruction": "GTC",
        //     "last_updated_at": 1681493746016,
        //     "market": "BTC-USD-PERP",
        //     "price": "26000",
        //     "published_at": 1681493746016,
        //     "received_at": 1681493746016,
        //     "remaining_size": "0",
        //     "seq_no": 1681471234972000000,
        //     "side": "BUY",
        //     "size": "0.05",
        //     "status": "NEW",
        //     "stp": "EXPIRE_MAKER",
        //     "timestamp": 1681493746016,
        //     "trigger_price": "26000",
        //     "type": "MARKET"
        // }
        //
        const order = this.parseOrder (response, market);
        return order;
    }

    /**
     * @method
     * @name paradex#editOrder
     * @description edit an open limit order or TPSL order
     * @see https://docs.paradex.trade/api/prod/orders/modify
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market to edit an order in
     * @param {string} type 'limit' or a TPSL order type
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of the currency you want to trade in units of the base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, required for limit orders and ignored for market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.stopPrice] alias for triggerPrice
     * @param {float} [params.triggerPrice] The price a trigger order is triggered at
     * @param {float} [params.stopLossPrice] the price a stop loss order is triggered at
     * @param {float} [params.takeProfitPrice] the price a take profit order is triggered at
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (amount === undefined) {
            throw new ArgumentsRequired (this.id + ' editOrder() requires an amount argument');
        }
        const isMarket = (type !== undefined) && ((type as string).toUpperCase () === 'MARKET');
        if ((price === undefined) && !isMarket) {
            throw new ArgumentsRequired (this.id + ' editOrder() requires a price argument for limit orders');
        }
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        let request = this.createOrderRequest (symbol, type, side, amount, price, params);
        request = this.omit (request, [ 'instruction', 'client_id', 'flags', 'recv_window' ]);
        const editRequest: Dict = this.extend (request, { 'order_id': id, 'id': id });
        request = await this.signOrderRequest (editRequest, true);
        const response = await this.privatePutOrdersOrderId (request);
        //
        //     {
        //         "account": "0x4638e3041366aa71720be63e32e53e1223316c7f0d56f7aa617542ed1e7512x",
        //         "avg_fill_price": "26000",
        //         "cancel_reason": "NOT_ENOUGH_MARGIN",
        //         "client_id": "x1234",
        //         "created_at": 1681493746016,
        //         "flags": [
        //             "REDUCE_ONLY"
        //         ],
        //         "id": "123456",
        //         "instruction": "GTC",
        //         "last_updated_at": 1681493746016,
        //         "market": "BTC-USD-PERP",
        //         "price": "26000",
        //         "published_at": 1681493746016,
        //         "received_at": 1681493746016,
        //         "remaining_size": "0",
        //         "request_info": {
        //             "id": "string",
        //             "message": "string",
        //             "request_type": "string",
        //             "status": "string"
        //         },
        //         "seq_no": 1681471234972000000,
        //         "side": "BUY",
        //         "size": "0.05",
        //         "status": "NEW",
        //         "stp": "EXPIRE_MAKER",
        //         "timestamp": 1681493746016,
        //         "trigger_price": "26000",
        //         "type": "MARKET"
        //     }
        //
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name paradex#createOrders
     * @description create a list of trade orders
     * @see https://docs.paradex.trade/api/prod/orders/batch
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const ordersRequests: List = [];
        for (let i = 0; i < orders.length; i++) {
            const rawOrder = this.safeDict (orders, i);
            const symbol = this.safeString (rawOrder, 'symbol');
            const type = this.safeString (rawOrder, 'type');
            const side = this.safeString (rawOrder, 'side');
            const amount = this.safeNumber (rawOrder, 'amount');
            const price = this.safeNumber (rawOrder, 'price');
            const orderParams: Dict = this.safeDict (rawOrder, 'params', {});
            const extendedParams: Dict = this.extend (params, orderParams);
            let orderRequest = this.createOrderRequest (symbol, type, side, amount, price, extendedParams);
            orderRequest = await this.signOrderRequest (orderRequest);
            ordersRequests.push (orderRequest);
        }
        const response = await this.privatePostOrdersBatch (ordersRequests);
        //
        // orders and errors are index-aligned with the request, null where the other array has the entry
        //
        //     {
        //         "errors": [
        //             null,
        //             {
        //                 "error": "DUPLICATED_CLIENT_ID",
        //                 "message": "duplicated client order id"
        //             }
        //         ],
        //         "orders": [
        //             {
        //                 "id": "123456",
        //                 "market": "BTC-USD-PERP",
        //                 "side": "BUY",
        //                 "type": "LIMIT",
        //                 "price": "26000",
        //                 "size": "0.05",
        //                 "status": "NEW"
        //             },
        //             null
        //         ]
        //     }
        //
        const responseOrders = this.safeList (response, 'orders', []) as List;
        const errors = this.safeList (response, 'errors', []) as List;
        const result: Order[] = [];
        for (let i = 0; i < orders.length; i++) {
            const responseOrder = this.safeDict (responseOrders, i);
            if (responseOrder !== undefined) {
                result.push (this.parseOrder (this.extend ({}, responseOrder)));
            } else {
                const error = this.safeDict (errors, i);
                result.push (this.safeOrder ({
                    'info': error,
                    'status': 'rejected',
                }));
            }
        }
        return result;
    }

    /**
     * @method
     * @name paradex#cancelOrder
     * @description cancels an open order
     * @see https://docs.paradex.trade/api/prod/orders/cancel
     * @see https://docs.paradex.trade/api/prod/orders/cancel-by-client-id
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] a unique id for the order
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        const clientOrderId = this.safeStringN (params, [ 'clOrdID', 'clientOrderId', 'client_order_id' ]);
        if (clientOrderId !== undefined) {
            request['client_id'] = clientOrderId;
            const canceled: Dict = await this.privateDeleteOrdersByClientIdClientId (this.extend (request, params));
            return this.parseOrder (canceled);
        }
        request['order_id'] = id;
        const response: Dict = await this.privateDeleteOrdersOrderId (this.extend (request, params));
        //
        // if success, no response...
        //
        return this.parseOrder (response);
    }

    /**
     * @method
     * @name paradex#cancelOrders
     * @description cancel multiple orders
     * @see https://docs.paradex.trade/api/prod/orders/cancel-batch
     * @param {string[]} ids order ids
     * @param {string} [symbol] unified market symbol, not used by cancelOrders()
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.clientOrderIds] client order ids
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrders (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const clientOrderIds = this.safeListN (params, [ 'clOrdIDs', 'clientOrderIds', 'client_order_ids' ]);
        const paramsOmitted: Dict = this.omit (params, [ 'clOrdIDs', 'clientOrderIds', 'client_order_ids' ]);
        const hasOrderIds = (ids !== undefined);
        const hasClientOrderIds = (clientOrderIds !== undefined);
        if (!hasOrderIds && !hasClientOrderIds) {
            throw new ArgumentsRequired (this.id + ' cancelOrders() requires a non-empty ids argument or a non-empty clientOrderIds parameter');
        }
        const request: Dict = {};
        if (hasOrderIds) {
            request['order_ids'] = ids;
        }
        if (hasClientOrderIds) {
            request['client_order_ids'] = clientOrderIds;
        }
        const response = await this.privateDeleteOrdersBatch (this.extend (request, paramsOmitted));
        //
        // {
        //     "results": [
        //         {
        //             "id": "order-id-1",
        //             "client_id": "client-id-X",
        //             "account": "account-1",
        //             "market": "BTC-USD-PERP",
        //             "status": "QUEUED_FOR_CANCELLATION"
        //         },
        //         {
        //             "id": "order-id-2",
        //             "client_id": "client-id-Y",
        //             "account": "account-1",
        //             "market": "ETH-USD-PERP",
        //             "status": "ALREADY_CLOSED"
        //         },
        //         {
        //             "client_id": "client-id-2",
        //             "status": "NOT_FOUND"
        //         }
        //     ]
        // }
        //
        const results: Dict[] = this.safeList (response, 'results', []) as List;
        const orders: List = [];
        for (let i = 0; i < results.length; i++) {
            const result = results[i];
            const marketId = this.safeString (result, 'market');
            const market = this.safeMarket (marketId);
            const status = this.safeString (result, 'status');
            let orderStatus: Str = undefined;
            if (status === 'QUEUED_FOR_CANCELLATION') {
                orderStatus = 'canceled';
            } else if (status === 'ALREADY_CLOSED') {
                orderStatus = 'closed';
            } else if (status === 'NOT_FOUND') {
                orderStatus = 'rejected';
            }
            orders.push (this.safeOrder ({
                'info': result,
                'id': this.safeString (result, 'id'),
                'clientOrderId': this.safeString (result, 'client_id'),
                'status': orderStatus,
                'symbol': market['symbol'],
            }, market));
        }
        return orders as Order[];
    }

    /**
     * @method
     * @name paradex#cancelAllOrders
     * @description cancel all open orders in a market
     * @see https://docs.paradex.trade/api/prod/orders/cancel-all
     * @param {string} symbol unified market symbol of the market to cancel orders in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelAllOrders() requires a symbol argument');
        }
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        const response = await this.privateDeleteOrders (this.extend (request, params));
        //
        // if success, no response...
        //
        return [ this.safeOrder ({ 'info': response }) ];
    }

    /**
     * @method
     * @name paradex#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://docs.paradex.trade/api/prod/orders/get
     * @see https://docs.paradex.trade/api/prod/orders/get-by-client-id
     * @param {string} id the order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] a unique id for the order
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        const clientOrderId = this.safeStringN (params, [ 'clOrdID', 'clientOrderId', 'client_order_id' ]);
        const paramsOmitted: Dict = this.omit (params, [ 'clOrdID', 'clientOrderId', 'client_order_id' ]);
        if (clientOrderId !== undefined) {
            request['client_id'] = clientOrderId;
            const order: Dict = await this.privateGetOrdersByClientIdClientId (this.extend (request, paramsOmitted));
            return this.parseOrder (order);
        }
        request['order_id'] = id;
        const response: Dict = await this.privateGetOrdersOrderId (this.extend (request, paramsOmitted));
        //
        //     {
        //         "id": "1718941725080201704028870000",
        //         "account": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3",
        //         "market": "BTC-USD-PERP",
        //         "side": "SELL",
        //         "type": "LIMIT",
        //         "size": "10.153",
        //         "remaining_size": "10.153",
        //         "price": "70784.5",
        //         "status": "CLOSED",
        //         "created_at": 1718941725082,
        //         "last_updated_at": 1718958002991,
        //         "timestamp": 1718941724678,
        //         "cancel_reason": "USER_CANCELED",
        //         "client_id": "",
        //         "seq_no": 1718958002991595738,
        //         "instruction": "GTC",
        //         "avg_fill_price": "",
        //         "stp": "EXPIRE_TAKER",
        //         "received_at": 1718958510959,
        //         "published_at": 1718958510960,
        //         "flags": [],
        //         "trigger_price": "0"
        //     }
        //
        return this.parseOrder (response);
    }

    /**
     * @method
     * @name paradex#fetchOrders
     * @description fetches information on multiple orders made by the user
     * @see https://docs.paradex.trade/api/prod/orders/get-orders
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.side] 'buy' or 'sell'
     * @param {boolean} [params.paginate] set to true if you want to fetch orders with pagination
     * @param {int} params.until timestamp in ms of the latest order to fetch
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchOrders', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallCursor ('fetchOrders', symbol, since, limit, paramsPaginate, 'next', 'cursor', undefined, 50) as Order[];
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['market'] = market['id'];
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        const response = await this.privateGetOrdersHistory (this.extend (requestUntil, paramsUntil));
        //
        // {
        //     "next": "eyJmaWx0ZXIiMsIm1hcmtlciI6eyJtYXJrZXIiOiIxNjc1NjUwMDE3NDMxMTAxNjk5N=",
        //     "prev": "eyJmaWx0ZXIiOnsiTGltaXQiOjkwfSwidGltZSI6MTY4MTY3OTgzNzk3MTMwOTk1MywibWFya2VyIjp7Im1zMjExMD==",
        //     "results": [
        //       {
        //         "account": "0x4638e3041366aa71720be63e32e53e1223316c7f0d56f7aa617542ed1e7512x",
        //         "avg_fill_price": "26000",
        //         "cancel_reason": "NOT_ENOUGH_MARGIN",
        //         "client_id": "x1234",
        //         "created_at": 1681493746016,
        //         "flags": [
        //           "REDUCE_ONLY"
        //         ],
        //         "id": "123456",
        //         "instruction": "GTC",
        //         "last_updated_at": 1681493746016,
        //         "market": "BTC-USD-PERP",
        //         "price": "26000",
        //         "published_at": 1681493746016,
        //         "received_at": 1681493746016,
        //         "remaining_size": "0",
        //         "seq_no": 1681471234972000000,
        //         "side": "BUY",
        //         "size": "0.05",
        //         "status": "NEW",
        //         "stp": "EXPIRE_MAKER",
        //         "timestamp": 1681493746016,
        //         "trigger_price": "26000",
        //         "type": "MARKET"
        //       }
        //     ]
        //   }
        //
        const orders: Dict[] = this.safeList (response, 'results', []);
        const paginationCursor = this.safeString (response, 'next');
        const ordersLength = orders.length;
        if ((paginationCursor !== undefined) && (ordersLength > 0)) {
            const first: Dict = this.extend (orders[0], { 'next': paginationCursor });
            orders[0] = first;
        }
        return this.parseOrders (orders, market, since, limit);
    }

    /**
     * @method
     * @name paradex#fetchOpenOrders
     * @description fetches information on multiple orders made by the user
     * @see https://docs.paradex.trade/api/prod/orders/get-open-orders
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['market'] = market['id'];
        }
        const response = await this.privateGetOrders (this.extend (request, params));
        //
        //  {
        //     "results": [
        //       {
        //         "account": "0x4638e3041366aa71720be63e32e53e1223316c7f0d56f7aa617542ed1e7512x",
        //         "avg_fill_price": "26000",
        //         "client_id": "x1234",
        //         "cancel_reason": "NOT_ENOUGH_MARGIN",
        //         "created_at": 1681493746016,
        //         "flags": [
        //           "REDUCE_ONLY"
        //         ],
        //         "id": "123456",
        //         "instruction": "GTC",
        //         "last_updated_at": 1681493746016,
        //         "market": "BTC-USD-PERP",
        //         "price": "26000",
        //         "published_at": 1681493746016,
        //         "received_at": 1681493746016,
        //         "remaining_size": "0",
        //         "seq_no": 1681471234972000000,
        //         "side": "BUY",
        //         "size": "0.05",
        //         "status": "NEW",
        //         "stp": "EXPIRE_MAKER",
        //         "timestamp": 1681493746016,
        //         "trigger_price": "26000",
        //         "type": "MARKET"
        //       }
        //     ]
        //   }
        //
        const orders = this.safeList (response, 'results', []) as List;
        return this.parseOrders (orders, market, since, limit);
    }

    /**
     * @method
     * @name paradex#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://docs.paradex.trade/api/prod/account/get-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.privateGetBalance ();
        //
        //     {
        //         "results": [
        //             {
        //                 "token": "USDC",
        //                 "size": "99980.2382266290601",
        //                 "last_updated_at": 1718529757240
        //             }
        //         ]
        //     }
        //
        const data = this.safeList (response, 'results', []);
        return this.parseBalanceList (data);
    }

    parseBalanceList (response: Dict[]): Balances {
        const result: Dict = { 'info': response };
        for (let i = 0; i < response.length; i++) {
            const balance: Dict = this.safeDict (response, i, {});
            const currencyId = this.safeString (balance, 'token');
            const code = this.safeCurrencyCode (currencyId);
            const account: BalanceAccount = this.account ();
            account['total'] = this.safeString (balance, 'size');
            if (code !== undefined) {
                result[code] = account;
            }
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name paradex#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://docs.paradex.trade/api/prod/account/list-fills
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchMyTrades', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallCursor ('fetchMyTrades', symbol, since, limit, paramsPaginate, 'next', 'cursor', undefined, 100) as Trade[];
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['market'] = market['id'];
        }
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        const response = await this.privateGetFills (this.extend (requestUntil, paramsUntil));
        //
        //     {
        //         "next": null,
        //         "prev": null,
        //         "results": [
        //             {
        //                 "id": "1718947571560201703986670002",
        //                 "side": "BUY",
        //                 "liquidity": "TAKER",
        //                 "market": "BTC-USD-PERP",
        //                 "order_id": "1718947571540201703992340000",
        //                 "price": "64852.9",
        //                 "size": "0.01",
        //                 "fee": "0.1945587",
        //                 "fee_currency": "USDC",
        //                 "created_at": 1718947571569,
        //                 "remaining_size": "0",
        //                 "client_id": "",
        //                 "fill_type": "FILL"
        //             }
        //         ]
        //     }
        //
        const trades = this.safeList (response, 'results', []);
        const tagged: List = [];
        for (let i = 0; i < trades.length; i++) {
            tagged.push (this.extend (trades[i], { 'next': this.safeString (response, 'next') }));
        }
        return this.parseTrades (tagged, market, since, limit);
    }

    /**
     * @method
     * @name paradex#fetchPosition
     * @description fetch data on a single position, a closed one included
     * @see https://docs.paradex.trade/api/prod/account/get-positions
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const response = await this.privateGetPositions (params);
        const data = this.safeList (response, 'results', []);
        // unlike fetchPositions, a closed or flat position is kept so the market still gets a structured position
        const matching: List = [];
        const marketId: string = this.safeString (market, 'id', '');
        for (let i = 0; i < data.length; i++) {
            const rowMarketId: string = this.safeString (data[i], 'market', '');
            if (rowMarketId === marketId) {
                matching.push (data[i]);
            }
        }
        const positions = this.parsePositions (matching, [ market['symbol'] ]);
        return this.safeDict (positions, 0, {}) as Position;
    }

    /**
     * @method
     * @name paradex#fetchPositions
     * @description fetch all open positions
     * @see https://docs.paradex.trade/api/prod/account/get-positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const response = await this.privateGetPositions (params);
        //
        //     {
        //         "results": [
        //             {
        //                 "id": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3-BTC-USD-PERP",
        //                 "market": "BTC-USD-PERP",
        //                 "status": "OPEN",
        //                 "side": "LONG",
        //                 "size": "0.01",
        //                 "average_entry_price": "64839.96053748",
        //                 "average_entry_price_usd": "64852.9",
        //                 "realized_pnl": "0",
        //                 "unrealized_pnl": "-2.39677214",
        //                 "unrealized_funding_pnl": "-0.11214013",
        //                 "leverage": "5",
        //                 "cost": "648.39960537",
        //                 "cost_usd": "648.529",
        //                 "cached_funding_index": "35202.1002351",
        //                 "created_at": 1718947571560,
        //                 "last_updated_at": 1718950074249,
        //                 "last_fill_id": "1718947571560201703986670001",
        //                 "seq_no": 1718950074249176253,
        //                 "liquidation_price": ""
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.safeList (response, 'results', []) as List;
        // the endpoint keeps returning a market's position after it is closed, with a size of 0
        const openPositions: List = [];
        for (let i = 0; i < data.length; i++) {
            const position = data[i];
            const status = this.safeString (position, 'status');
            const size = this.safeString (position, 'size');
            if ((status !== 'CLOSED') && !Precise.stringEq (size, '0')) {
                openPositions.push (position);
            }
        }
        return this.parsePositions (openPositions, symbolsNormalized);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         "id": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3-BTC-USD-PERP",
        //         "market": "BTC-USD-PERP",
        //         "status": "OPEN",
        //         "side": "LONG",
        //         "size": "0.01",
        //         "average_entry_price": "64839.96053748",
        //         "average_entry_price_usd": "64852.9",
        //         "realized_pnl": "0",
        //         "unrealized_pnl": "-2.39677214",
        //         "unrealized_funding_pnl": "-0.11214013",
        //         "leverage": "5",
        //         "cost": "648.39960537",
        //         "cost_usd": "648.529",
        //         "cached_funding_index": "35202.1002351",
        //         "created_at": 1718947571560,
        //         "last_updated_at": 1718950074249,
        //         "last_fill_id": "1718947571560201703986670001",
        //         "seq_no": 1718950074249176253,
        //         "liquidation_price": ""
        //     }
        //
        const marketId = this.safeString (position, 'market');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const side = this.safeStringLower (position, 'side');
        // side carries the direction, the unified contracts is a magnitude whether or not size is signed
        const quantity = Precise.stringAbs (this.safeString (position, 'size'));
        const timestamp = this.safeInteger (position, 'created_at');
        const liquidationPrice = this.parseNumber (this.omitZero (this.safeString (position, 'liquidation_price')));
        // cost_usd is signed by side, the unified notional is a magnitude
        const notionalString = Precise.stringAbs (this.safeString (position, 'cost_usd'));
        return this.safePosition ({
            'info': position,
            'id': this.safeString (position, 'id'),
            'symbol': symbol,
            'entryPrice': this.safeNumber (position, 'average_entry_price'),
            'markPrice': undefined,
            'notional': this.parseNumber (notionalString),
            'collateral': undefined, // cross margin is held at the account level, the position payload only carries its cost
            'unrealizedPnl': this.safeNumber (position, 'unrealized_pnl'),
            'realizedPnl': this.safeNumber (position, 'realized_pnl'),
            'side': side,
            'contracts': this.parseNumber (quantity),
            'contractSize': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': this.safeInteger (position, 'last_updated_at'),
            'hedged': undefined,
            'maintenanceMargin': undefined,
            'maintenanceMarginPercentage': undefined,
            'initialMargin': undefined,
            'initialMarginPercentage': undefined,
            'leverage': this.safeNumber (position, 'leverage'),
            'liquidationPrice': liquidationPrice,
            'marginRatio': undefined,
            'marginMode': 'cross', // isolated margin positions live on their own sub-account
            'percentage': undefined,
        });
    }

    /**
     * @method
     * @name paradex#fetchMyLiquidations
     * @description retrieves the users liquidated positions
     * @see https://docs.paradex.trade/api/prod/liquidations/get-liquidations
     * @param {string} [symbol] unified CCXT market symbol
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] exchange specific parameters
     * @param {int} [params.until] timestamp in ms of the latest liquidation
     * @returns {object} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
     */
    override async fetchMyLiquidations (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        if (since !== undefined) {
            request['from'] = since;
        } else {
            request['from'] = 1;
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('to', request, params);
        const response = await this.privateGetLiquidations (this.extend (requestUntil, paramsUntil));
        //
        //     {
        //         "results": [
        //             {
        //                 "created_at": 1697213130097,
        //                 "id": "0x123456789"
        //             }
        //         ]
        //     }
        //
        const data = this.safeList (response, 'results', []) as List;
        return this.parseLiquidations (data, market, since, limit);
    }

    override parseLiquidation (liquidation: Dict | List, market: Market = undefined): Liquidation {
        //
        //     {
        //         "created_at": 1697213130097,
        //         "id": "0x123456789"
        //     }
        //
        const timestamp = this.safeInteger (liquidation, 'created_at');
        return this.safeLiquidation ({
            'info': liquidation,
            'symbol': this.safeString (market, 'symbol'),
            'contracts': undefined,
            'contractSize': undefined,
            'price': undefined,
            'side': undefined,
            'baseValue': undefined,
            'quoteValue': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        });
    }

    /**
     * @method
     * @name paradex#fetchDeposits
     * @description fetch all deposits made to an account
     * @see https://docs.paradex.trade/api/prod/transfers/get
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchDeposits (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchDeposits', 'paginate', false);
        if (paginate) {
            // a page can hold no deposit at all, which would end the pagination early, so every row is paginated and filtered afterwards
            const transactions = await this.fetchPaginatedCallCursor ('fetchDeposits', code, since, undefined, this.extend (paramsPaginate, { 'allKinds': true }), 'next', 'cursor', undefined, 100);
            const transactionsOfKind = this.filterTransactionsByKind (transactions, 'DEPOSIT');
            return this.filterBySinceLimit (transactionsOfKind, since, limit) as Transaction[];
        }
        const allKinds = this.safeBool (paramsPaginate, 'allKinds', false);
        const paramsKinds = this.omit (paramsPaginate, 'allKinds');
        const request: Dict = {};
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsKinds);
        const response = await this.privateGetTransfers (this.extend (requestUntil, paramsUntil));
        //
        //     {
        //         "next": null,
        //         "prev": null,
        //         "results": [
        //             {
        //                 "id": "1718940471200201703989430000",
        //                 "account": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3",
        //                 "kind": "DEPOSIT",
        //                 "status": "COMPLETED",
        //                 "amount": "100000",
        //                 "token": "USDC",
        //                 "created_at": 1718940471208,
        //                 "last_updated_at": 1718941455546,
        //                 "txn_hash": "0x73a415ca558a97bbdcd1c43e52b45f1e0486a0a84b3bb4958035ad6c59cb866",
        //                 "external_txn_hash": "",
        //                 "socialized_loss_factor": ""
        //             }
        //         ]
        //     }
        //
        const rows: Dict[] = this.safeList (response, 'results', []) as List;
        // the cursor pagination reads the next page cursor from the parsed entries
        const next = this.safeString (response, 'next');
        const deposits: List = [];
        for (let i = 0; i < rows.length; i++) {
            if (allKinds || (this.safeString (rows[i], 'kind') === 'DEPOSIT')) {
                const withCursor: Dict = this.extend (rows[i], { 'next': next });
                deposits.push (withCursor);
            }
        }
        return this.parseTransactions (deposits, undefined, since, limit);
    }

    /**
     * @method
     * @name paradex#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://docs.paradex.trade/api/prod/transfers/get
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch withdrawals for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchWithdrawals', 'paginate', false);
        if (paginate) {
            // a page can hold no withdrawal at all, which would end the pagination early, so every row is paginated and filtered afterwards
            const transactions = await this.fetchPaginatedCallCursor ('fetchWithdrawals', code, since, undefined, this.extend (paramsPaginate, { 'allKinds': true }), 'next', 'cursor', undefined, 100);
            const transactionsOfKind = this.filterTransactionsByKind (transactions, 'WITHDRAWAL');
            return this.filterBySinceLimit (transactionsOfKind, since, limit) as Transaction[];
        }
        const allKinds = this.safeBool (paramsPaginate, 'allKinds', false);
        const paramsKinds = this.omit (paramsPaginate, 'allKinds');
        const request: Dict = {};
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsKinds);
        const response = await this.privateGetTransfers (this.extend (requestUntil, paramsUntil));
        //
        //     {
        //         "next": null,
        //         "prev": null,
        //         "results": [
        //             {
        //                 "id": "1718940471200201703989430000",
        //                 "account": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3",
        //                 "kind": "DEPOSIT",
        //                 "status": "COMPLETED",
        //                 "amount": "100000",
        //                 "token": "USDC",
        //                 "created_at": 1718940471208,
        //                 "last_updated_at": 1718941455546,
        //                 "txn_hash": "0x73a415ca558a97bbdcd1c43e52b45f1e0486a0a84b3bb4958035ad6c59cb866",
        //                 "external_txn_hash": "",
        //                 "socialized_loss_factor": ""
        //             }
        //         ]
        //     }
        //
        const rows: Dict[] = this.safeList (response, 'results', []) as List;
        // the cursor pagination reads the next page cursor from the parsed entries
        const next = this.safeString (response, 'next');
        const deposits: List = [];
        for (let i = 0; i < rows.length; i++) {
            if (allKinds || (this.safeString (rows[i], 'kind') === 'WITHDRAWAL')) {
                const withCursor: Dict = this.extend (rows[i], { 'next': next });
                deposits.push (withCursor);
            }
        }
        return this.parseTransactions (deposits, undefined, since, limit);
    }

    /**
     * @method
     * @name paradex#fetchTransfers
     * @description fetch a history of transfers made on an account
     * @see https://docs.paradex.trade/api/prod/transfers/get
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch transfers for
     * @param {int} [limit] the maximum number of transfer structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transfer structures]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    override async fetchTransfers (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<TransferEntry[]> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchTransfers', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallCursor ('fetchTransfers', code, since, limit, paramsPaginate, 'next', 'cursor', undefined, 100) as TransferEntry[];
        }
        const request: Dict = {};
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.safeCurrency (code);
        }
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        const response = await this.privateGetTransfers (this.extend (requestUntil, paramsUntil));
        //
        //     {
        //         "next": null,
        //         "prev": null,
        //         "results": [
        //             {
        //                 "id": "1718940471200201703989430000",
        //                 "account": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3",
        //                 "kind": "DEPOSIT",
        //                 "status": "COMPLETED",
        //                 "amount": "100000",
        //                 "token": "USDC",
        //                 "created_at": 1718940471208,
        //                 "last_updated_at": 1718941455546,
        //                 "txn_hash": "0x73a415ca558a97bbdcd1c43e52b45f1e0486a0a84b3bb4958035ad6c59cb866",
        //                 "external_txn_hash": "",
        //                 "socialized_loss_factor": ""
        //             }
        //         ]
        //     }
        //
        const rows = this.safeList (response, 'results', []);
        // the cursor pagination reads the next page cursor from the parsed entries
        const next = this.safeString (response, 'next');
        const tagged: List = [];
        for (let i = 0; i < rows.length; i++) {
            tagged.push (this.extend (rows[i], { 'next': next }));
        }
        return this.parseTransfers (tagged, currency, since, limit);
    }

    override parseTransfer (transfer: Dict, currency: Currency = undefined): TransferEntry {
        //
        //     {
        //         "id": "1718940471200201703989430000",
        //         "account": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3",
        //         "kind": "DEPOSIT",
        //         "status": "COMPLETED",
        //         "amount": "100000",
        //         "token": "USDC",
        //         "created_at": 1718940471208,
        //         "last_updated_at": 1718941455546,
        //         "txn_hash": "0x73a415ca558a97bbdcd1c43e52b45f1e0486a0a84b3bb4958035ad6c59cb866",
        //         "external_txn_hash": "",
        //         "socialized_loss_factor": ""
        //     }
        //
        const currencyId = this.safeString (transfer, 'token');
        const code = this.safeCurrencyCode (currencyId, currency);
        const timestamp = this.safeInteger (transfer, 'created_at');
        const kind = this.safeString (transfer, 'kind');
        let fromAccount: Str = undefined;
        let toAccount: Str = undefined;
        if (kind === 'DEPOSIT') {
            fromAccount = 'external';
            toAccount = 'account';
        } else if (kind === 'WITHDRAWAL') {
            fromAccount = 'account';
            toAccount = 'external';
        }
        return {
            'info': transfer,
            'id': this.safeString (transfer, 'id'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'currency': code,
            'amount': this.safeNumber (transfer, 'amount'),
            'fromAccount': fromAccount,
            'toAccount': toAccount,
            'status': this.parseTransactionStatus (this.safeString (transfer, 'status')),
        };
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        //
        // fetchDeposits & fetchWithdrawals
        //
        //     {
        //         "id": "1718940471200201703989430000",
        //         "account": "0x49ddd7a564c978f6e4089ff8355b56a42b7e2d48ba282cb5aad60f04bea0ec3",
        //         "kind": "DEPOSIT",
        //         "status": "COMPLETED",
        //         "amount": "100000",
        //         "token": "USDC",
        //         "created_at": 1718940471208,
        //         "last_updated_at": 1718941455546,
        //         "txn_hash": "0x73a415ca558a97bbdcd1c43e52b45f1e0486a0a84b3bb4958035ad6c59cb866",
        //         "external_txn_hash": "",
        //         "socialized_loss_factor": ""
        //     }
        //
        const id = this.safeString (transaction, 'id');
        const address = this.safeString (transaction, 'account');
        const txid = this.safeString (transaction, 'txn_hash');
        const currencyId = this.safeString (transaction, 'token');
        const code = this.safeCurrencyCode (currencyId, currency);
        const timestamp = this.safeInteger (transaction, 'created_at');
        const updated = this.safeInteger (transaction, 'last_updated_at');
        let type = this.safeString (transaction, 'kind');
        type = (type === 'DEPOSIT') ? 'deposit' : 'withdrawal';
        const status = this.parseTransactionStatus (this.safeString (transaction, 'status'));
        const amount = this.safeNumber (transaction, 'amount');
        return {
            'info': transaction,
            'id': id,
            'txid': txid,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'network': undefined,
            'address': address,
            'addressTo': address,
            'addressFrom': undefined,
            'tag': undefined,
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': type,
            'amount': amount,
            'currency': code,
            'status': status,
            'updated': updated,
            'internal': undefined,
            'comment': undefined,
            'fee': undefined,
        };
    }

    filterTransactionsByKind (transactions: Transaction[], kind: string): Transaction[] {
        const result: Transaction[] = [];
        for (let i = 0; i < transactions.length; i++) {
            const info = this.safeDict (transactions[i], 'info');
            if (this.safeString (info, 'kind') === kind) {
                result.push (transactions[i]);
            }
        }
        return result;
    }

    parseTransactionStatus (status: Str): Str {
        const statuses: Dict = {
            'PENDING': 'pending',
            'AVAILABLE': 'pending',
            'COMPLETED': 'ok',
            'FAILED': 'failed',
        };
        return this.safeString (statuses, (status as string), status);
    }

    /**
     * @method
     * @name paradex#fetchMarginMode
     * @description fetches the margin mode of a specific symbol
     * @see https://docs.paradex.trade/api/prod/account/get-account-margin
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [margin mode structure]{@link https://docs.ccxt.com/?id=margin-mode-structure}
     */
    override async fetchMarginMode (symbol: string, params: Dict = {}): Promise<MarginMode> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        const response = await this.privateGetAccountMargin (this.extend (request, params));
        //
        // {
        //     "account": "0x6343248026a845b39a8a73fbe9c7ef0a841db31ed5c61ec1446aa9d25e54dbc",
        //     "configs": [
        //         {
        //             "market": "SOL-USD-PERP",
        //             "leverage": 50,
        //             "margin_type": "CROSS"
        //         }
        //     ]
        // }
        //
        const configs = this.safeList (response, 'configs');
        return this.parseMarginMode (this.safeDict (configs, 0, {}), market);
    }

    override parseMarginMode (rawMarginMode: Dict, market: Market = undefined): MarginMode {
        const marketId = this.safeString (rawMarginMode, 'market');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const marginMode = this.safeStringLower (rawMarginMode, 'margin_type');
        return {
            'info': rawMarginMode,
            'symbol': this.safeString (marketResolved, 'symbol'),
            'marginMode': marginMode,
        } as MarginMode;
    }

    /**
     * @method
     * @name paradex#setMarginMode
     * @description set margin mode to 'cross' or 'isolated'
     * @see https://docs.paradex.trade/api/prod/account/upsert-account-margin
     * @param {string} marginMode 'cross' or 'isolated'
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.leverage] the rate of leverage, the current leverage of the market is kept when omitted
     * @returns {object} response from the exchange
     */
    override async setMarginMode (marginMode: string, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        this.checkRequiredArgument ('setMarginMode', symbol, 'symbol');
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const [ leverageOption, paramsLeverage ] = this.handleOptionAndParams (params, 'setMarginMode', 'leverage');
        let leverage = leverageOption;
        if (leverage === undefined) {
            // the endpoint always sets the leverage too, keep the current one instead of resetting it
            const leverageSymbol: string = market['symbol'];
            const currentLeverage = await this.fetchLeverage (leverageSymbol);
            leverage = this.safeInteger (currentLeverage, 'longLeverage');
            if (leverage === undefined) {
                throw new ArgumentsRequired (this.id + ' setMarginMode() requires a params.leverage argument, the current leverage of ' + market['symbol'] + ' could not be fetched');
            }
        }
        const request: Dict = {
            'market': market['id'],
            'leverage': leverage,
            'margin_type': this.encodeMarginMode (marginMode),
        };
        return await this.privatePostAccountMarginMarket (this.extend (request, paramsLeverage));
    }

    /**
     * @method
     * @name paradex#fetchLeverage
     * @description fetch the set leverage for a market
     * @see https://docs.paradex.trade/api/prod/account/get-account-margin
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    override async fetchLeverage (symbol: string, params: Dict = {}): Promise<Leverage> {
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        const response = await this.privateGetAccountMargin (this.extend (request, params));
        //
        // {
        //     "account": "0x6343248026a845b39a8a73fbe9c7ef0a841db31ed5c61ec1446aa9d25e54dbc",
        //     "configs": [
        //         {
        //             "market": "SOL-USD-PERP",
        //             "leverage": 50,
        //             "margin_type": "CROSS"
        //         }
        //     ]
        // }
        //
        const configs = this.safeList (response, 'configs');
        return this.parseLeverage (this.safeDict (configs, 0, {}), market);
    }

    override parseLeverage (leverage: Dict, market: Market = undefined): Leverage {
        const marketId = this.safeString (leverage, 'market');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const marginMode = this.safeStringLower (leverage, 'margin_type');
        return {
            'info': leverage,
            'symbol': this.safeSymbol (marketId, marketResolved),
            'marginMode': marginMode,
            'longLeverage': this.safeInteger (leverage, 'leverage'),
            'shortLeverage': this.safeInteger (leverage, 'leverage'),
        } as Leverage;
    }

    encodeMarginMode (mode: Str): Str {
        const modes = {
            'cross': 'CROSS',
            'isolated': 'ISOLATED',
        };
        return this.safeString (modes, mode, mode);
    }

    /**
     * @method
     * @name paradex#setLeverage
     * @description set the level of leverage for a market
     * @see https://docs.paradex.trade/api/prod/account/upsert-account-margin
     * @param {float} leverage the rate of leverage
     * @param {string} [symbol] unified market symbol (is mandatory for swap markets)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated'
     * @returns {object} response from the exchange
     */
    override async setLeverage (leverage: int, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        this.checkRequiredArgument ('setLeverage', symbol, 'symbol');
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market: Market = this.market (symbol);
        const [ marginMode, paramsMarginMode ] = this.handleMarginModeAndParams ('setLeverage', params, 'cross');
        const request: Dict = {
            'market': market['id'],
            'leverage': leverage,
            'margin_type': this.encodeMarginMode (marginMode),
        };
        return await this.privatePostAccountMarginMarket (this.extend (request, paramsMarginMode));
    }

    /**
     * @method
     * @name paradex#fetchGreeks
     * @description fetches an option contracts greeks, financial metrics used to measure the factors that affect the price of an options contract
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string} symbol unified symbol of the market to fetch greeks for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [greeks structure]{@link https://docs.ccxt.com/?id=greeks-structure}
     */
    override async fetchGreeks (symbol: string, params: Dict = {}): Promise<Greeks> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-114000-P",
        //                 "mark_price": "10835.66892602",
        //                 "mark_iv": "0.71781855",
        //                 "delta": "-0.98726024",
        //                 "greeks": {
        //                     "delta": "-0.9872602390817709",
        //                     "gamma": "0.000004560958862297231",
        //                     "vega": "227.11344863639806",
        //                     "rho": "-302.0617972461581",
        //                     "vanna": "0.06609830491614832",
        //                     "volga": "925.9501532805552"
        //                 },
        //                 "last_traded_price": "10551.5",
        //                 "bid": "10794.9",
        //                 "bid_iv": "0.05",
        //                 "ask": "10887.3",
        //                 "ask_iv": "0.8783283",
        //                 "last_iv": "0.05",
        //                 "volume_24h": "0",
        //                 "total_volume": "195240.72672261014",
        //                 "created_at": 1747644009995,
        //                 "underlying_price": "103164.79162649",
        //                 "open_interest": "0",
        //                 "funding_rate": "0.000004464241170536191",
        //                 "price_change_rate_24h": "0.074915",
        //                 "future_funding_rate": "0.0001"
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.summariesV2Results (response);
        const greeks = this.safeDict (data, 0);
        if (greeks === undefined) {
            throw new BadSymbol (this.id + ' fetchGreeks() could not find the greeks for ' + symbol);
        }
        return this.parseGreeks (greeks, market);
    }

    /**
     * @method
     * @name paradex#fetchAllGreeks
     * @description fetches all option contracts greeks, financial metrics used to measure the factors that affect the price of an options contract
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string[]} [symbols] unified symbols of the option markets to fetch greeks for, all options are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [greeks structures]{@link https://docs.ccxt.com/?id=greeks-structure} indexed by market symbol
     */
    override async fetchAllGreeks (symbols: Strings = undefined, params: Dict = {}): Promise<AllGreeks> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true, true, true);
        const request: NullableDict = this.summariesV2Request (this.summariesV2Markets (symbolsNormalized, 'option'), symbolsNormalized !== undefined);
        if (request === undefined) {
            return this.parseAllGreeks ([], symbolsNormalized);
        }
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-114000-P",
        //                 "mark_price": "10835.66892602",
        //                 "mark_iv": "0.71781855",
        //                 "delta": "-0.98726024",
        //                 "greeks": {
        //                     "delta": "-0.9872602390817709",
        //                     "gamma": "0.000004560958862297231",
        //                     "vega": "227.11344863639806",
        //                     "rho": "-302.0617972461581",
        //                     "vanna": "0.06609830491614832",
        //                     "volga": "925.9501532805552"
        //                 },
        //                 "last_traded_price": "10551.5",
        //                 "bid": "10794.9",
        //                 "bid_iv": "0.05",
        //                 "ask": "10887.3",
        //                 "ask_iv": "0.8783283",
        //                 "last_iv": "0.05",
        //                 "volume_24h": "0",
        //                 "total_volume": "195240.72672261014",
        //                 "created_at": 1747644009995,
        //                 "underlying_price": "103164.79162649",
        //                 "open_interest": "0",
        //                 "funding_rate": "0.000004464241170536191",
        //                 "price_change_rate_24h": "0.074915",
        //                 "future_funding_rate": "0.0001"
        //             }
        //         ]
        //     }
        //
        const results: Dict[] = this.summariesV2Results (response);
        // without symbols the loaded options are kept, as fetchTickers does
        if (symbolsNormalized === undefined) {
            return this.parseAllGreeks (this.filterLoadedSummaries (results, 'option'), symbolsNormalized);
        }
        return this.parseAllGreeks (results, symbolsNormalized);
    }

    override parseGreeks (greeks: Dict, market: Market = undefined): Greeks {
        //
        //     {
        //         "symbol": "BTC-USD-114000-P",
        //         "mark_price": "10835.66892602",
        //         "mark_iv": "0.71781855",
        //         "delta": "-0.98726024",
        //         "greeks": {
        //             "delta": "-0.9872602390817709",
        //             "gamma": "0.000004560958862297231",
        //             "vega": "227.11344863639806",
        //             "rho": "-302.0617972461581",
        //             "vanna": "0.06609830491614832",
        //             "volga": "925.9501532805552"
        //         },
        //         "last_traded_price": "10551.5",
        //         "bid": "10794.9",
        //         "bid_iv": "0.05",
        //         "ask": "10887.3",
        //         "ask_iv": "0.8783283",
        //         "last_iv": "0.05",
        //         "volume_24h": "0",
        //         "total_volume": "195240.72672261014",
        //         "created_at": 1747644009995,
        //         "underlying_price": "103164.79162649",
        //         "open_interest": "0",
        //         "funding_rate": "0.000004464241170536191",
        //         "price_change_rate_24h": "0.074915",
        //         "future_funding_rate": "0.0001"
        //     }
        //
        const marketId = this.safeString (greeks, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market, undefined, 'option');
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger (greeks, 'created_at');
        const greeksData: Dict = this.safeDict (greeks, 'greeks', {});
        return {
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'delta': this.safeNumber (greeksData, 'delta'),
            'gamma': this.safeNumber (greeksData, 'gamma'),
            'theta': this.safeNumber (greeksData, 'theta'),
            'vega': this.safeNumber (greeksData, 'vega'),
            'rho': this.safeNumber (greeksData, 'rho'),
            'vanna': this.safeNumber (greeksData, 'vanna'),
            'volga': this.safeNumber (greeksData, 'volga'),
            'bidSize': this.safeNumber (greeks, 'bid_size'),
            'askSize': this.safeNumber (greeks, 'ask_size'),
            'bidImpliedVolatility': this.safeNumber (greeks, 'bid_iv'),
            'askImpliedVolatility': this.safeNumber (greeks, 'ask_iv'),
            'markImpliedVolatility': this.safeNumber (greeks, 'mark_iv'),
            'bidPrice': this.safeNumber (greeks, 'bid'),
            'askPrice': this.safeNumber (greeks, 'ask'),
            'markPrice': this.safeNumber (greeks, 'mark_price'),
            'lastPrice': this.safeNumber (greeks, 'last_traded_price'),
            'underlyingPrice': this.safeNumber (greeks, 'underlying_price'),
            'info': greeks,
        };
    }

    /**
     * @method
     * @name paradex#fetchOption
     * @description fetches option data that is commonly found in an option chain
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [option chain structure]{@link https://docs.ccxt.com/?id=option-chain-structure}
     */
    override async fetchOption (symbol: string, params: Dict = {}): Promise<Option> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (market['option'] !== true) {
            throw new BadSymbol (this.id + ' fetchOption() supports option markets only');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        //
        //     {
        //         "results": [
        //             {
        //                 "symbol": "BTC-USD-25JUN27-86000-C",
        //                 "mark_price": "10200.41688775",
        //                 "mark_iv": "0.38613775",
        //                 "delta": "0.56444713",
        //                 "greeks": { "delta": "0.5644471336358705", "gamma": "0.000015727298531837943", "vega": "278.58404031445025", "theta": "-28.10779287090323", "rho": "-70.27668935000763", "vanna": "-0.0018540944752723594", "volga": "-0.1676414184328563" },
        //                 "last_traded_price": "",
        //                 "bid": "9724.82",
        //                 "bid_size": "1",
        //                 "bid_iv": "0.36986",
        //                 "ask": "10717.12",
        //                 "ask_size": "1",
        //                 "ask_iv": "0.4054928",
        //                 "volume_24h": "0",
        //                 "total_volume": "0",
        //                 "created_at": 1792183389215,
        //                 "underlying_price": "81598.69900987",
        //                 "open_interest": "0",
        //                 "funding_rate": "",
        //                 "price_change_rate_24h": "-0.047715",
        //                 "future_funding_rate": "0.00009503",
        //                 "forward_rate": "0.05324806",
        //                 "risk_free_rate": "0"
        //             }
        //         ]
        //     }
        //
        const data: Dict[] = this.summariesV2Results (response);
        const chain = this.safeDict (data, 0);
        if (chain === undefined) {
            throw new BadSymbol (this.id + ' fetchOption() could not find an option for ' + symbol);
        }
        return this.parseOption (chain, undefined, market);
    }

    /**
     * @method
     * @name paradex#fetchOptionChain
     * @description fetches data for an underlying asset that is commonly found in an option chain
     * @see https://docs.paradex.trade/api/prod/markets-v-2/get-markets-summary-v-2
     * @param {string} code base currency to fetch an option chain for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [option chain structures]{@link https://docs.ccxt.com/?id=option-chain-structure}
     */
    override async fetchOptionChain (code: string, params: Dict = {}): Promise<OptionChain> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        // v2 needs a base_asset when dated options are asked for, so the request covers one currency's chain
        const request: Dict = {
            'asset_kind': 'OPTION,PERP_OPTION',
            'base_asset': code,
        };
        const response = await this.publicGetV2MarketsSummary (this.extend (request, params));
        const data: Dict[] = this.summariesV2Results (response);
        const result: Dict = {};
        const prefix = code + '-';
        for (let i = 0; i < data.length; i++) {
            const marketId = this.safeString (data[i], 'symbol', '');
            // the id starts with the base, so the other underlyings are skipped before the market is resolved
            if (marketId.startsWith (prefix)) {
                // options left out by options.fetchMarkets.types are rebuilt from their id
                const market = this.safeMarket (marketId);
                if (market['option'] === true) {
                    const optionSymbol: string = this.safeString (market, 'symbol', '');
                    result[optionSymbol] = this.parseOption (this.safeDict (data, i, {}), undefined, market);
                }
            }
        }
        return result as OptionChain;
    }

    override parseOption (chain: Dict, currency: Currency = undefined, market: Market = undefined): Option {
        //
        //     {
        //         "symbol": "BTC-USD-25JUN27-86000-C",
        //         "mark_price": "10200.41688775",
        //         "mark_iv": "0.38613775",
        //         "last_traded_price": "",
        //         "bid": "9724.82",
        //         "bid_size": "1",
        //         "bid_iv": "0.36986",
        //         "ask": "10717.12",
        //         "ask_size": "1",
        //         "ask_iv": "0.4054928",
        //         "volume_24h": "0",
        //         "created_at": 1792183389215,
        //         "underlying_price": "81598.69900987",
        //         "open_interest": "0",
        //         "price_change_rate_24h": "-0.047715"
        //     }
        //
        const marketId = this.safeString (chain, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market, undefined, 'option');
        const timestamp = this.safeInteger (chain, 'created_at');
        const bid = this.safeString (chain, 'bid');
        const ask = this.safeString (chain, 'ask');
        let mid: Str = undefined;
        if ((bid !== undefined) && (ask !== undefined)) {
            mid = Precise.stringDiv (Precise.stringAdd (bid, ask), '2');
        }
        let percentage = this.safeString (chain, 'price_change_rate_24h');
        if (percentage !== undefined) {
            percentage = Precise.stringMul (percentage, '100');
        }
        return {
            'info': chain,
            'currency': marketResolved['base'],
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'impliedVolatility': this.safeNumber (chain, 'mark_iv'),
            'openInterest': this.safeNumber (chain, 'open_interest'),
            'bidPrice': this.parseNumber (bid),
            'askPrice': this.parseNumber (ask),
            'midPrice': this.parseNumber (mid),
            'markPrice': this.safeNumber (chain, 'mark_price'),
            'lastPrice': this.safeNumber (chain, 'last_traded_price'),
            'underlyingPrice': this.safeNumber (chain, 'underlying_price'),
            'change': undefined,
            'percentage': this.parseNumber (percentage),
            'baseVolume': undefined,
            'quoteVolume': this.safeNumber (chain, 'volume_24h'),
        };
    }

    /**
     * @method
     * @name paradex#fetchFundingHistory
     * @description fetch the history of funding payments paid and received on this account
     * @see https://docs.paradex.trade/api/prod/account/get-funding
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch funding history for
     * @param {int} [limit] the maximum number of funding history structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.cursor] returns the next paginated page
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [funding history structures]{@link https://docs.ccxt.com/?id=funding-history-structure}
     */
    override async fetchFundingHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingHistory[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchFundingHistory() requires a symbol argument');
        }
        await this.authenticateRest ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchFundingHistory', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallCursor ('fetchFundingHistory', symbol, since, limit, paramsPaginate, 'next', 'cursor', undefined, 100) as FundingHistory[];
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        if (limit !== undefined) {
            request['page_size'] = Math.min (limit, 5000);
        } else {
            request['page_size'] = 100;
        }
        if (since !== undefined) {
            request['start_at'] = since;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        const response = await this.privateGetFundingPayments (this.extend (requestUntil, paramsUntil));
        //
        // {
        //     "next": "eyJmaWx0ZXIiMsIm1hcmtlciI6eyJtYXJrZXIiOiIxNjc1NjUwMDE3NDMxMTAxNjk5N=",
        //     "prev": "eyJmaWx0ZXIiOnsiTGltaXQiOjkwfSwidGltZSI6MTY4MTY3OTgzNzk3MTMwOTk1MywibWFya2VyIjp7Im1zMjExMD==",
        //     "results": [
        //         {
        //             "account": "string",
        //             "created_at": 1681375481000,
        //             "fill_id": "8615262148007718462",
        //             "id": "1681375578221101699352320000",
        //             "index": "-2819.53434361",
        //             "market": "BTC-USD-PERP",
        //             "payment": "34.4490622"
        //         }
        //     ]
        // }
        //
        const results: Dict[] = this.safeList (response, 'results', []);
        // the cursor pagination reads the next page cursor from the parsed entries
        const next = this.safeString (response, 'next');
        const tagged: List = [];
        for (let i = 0; i < results.length; i++) {
            tagged.push (this.extend (results[i], { 'next': next }));
        }
        return this.parseIncomes (tagged, market, since, limit);
    }

    override parseIncome (income: Dict, market: Market = undefined): object {
        //
        //     {
        //         "account": "string",
        //         "created_at": 1681375481000,
        //         "fill_id": "8615262148007718462",
        //         "id": "1681375578221101699352320000",
        //         "index": "-2819.53434361",
        //         "market": "BTC-USD-PERP",
        //         "payment": "34.4490622"
        //     }
        //
        const marketId = this.safeString (income, 'market');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (income, 'created_at');
        return {
            'info': income,
            'symbol': marketResolved['symbol'],
            'code': marketResolved['settle'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'id': this.safeString (income, 'id'),
            'amount': this.safeNumber (income, 'payment'),
        };
    }

    /**
     * @method
     * @name paradex#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://docs.paradex.trade/api/prod/markets/get-funding-data
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of funding rate structures
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest funding rate to fetch
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times, back from until (default now) to since, which is required. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    override async fetchFundingRateHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingRateHistory[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchFundingRateHistory', 'paginate', false);
        const rowSpacing = 5000; // the venue records a funding rate observation every five seconds
        if (paginate) {
            if (since === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchFundingRateHistory() requires a since argument when paginate is true');
            }
            // the pages run newest first from end_at and the cursor keeps the start_at filter, so they stop at since,
            // end_at is set to as many full pages from since as the calls allow, so the rows begin at since
            const [ paginationCalls, paramsCalls ] = this.handleOptionIntegerAndParams (paramsPaginate, 'fetchFundingRateHistory', 'paginationCalls', 10);
            const until = this.safeInteger (paramsCalls, 'until');
            const pageSpan: number = this.parseToInt (paginationCalls * 25000000); // 5000 rows per page * 5000ms rowSpacing
            const sinceEnd: number = this.sum (since, pageSpan);
            let endAt: number = this.milliseconds ();
            if (sinceEnd < endAt) {
                endAt = sinceEnd;
            }
            if (until !== undefined) {
                endAt = until;
            }
            const paramsEndAt = this.extend (this.omit (paramsPaginate, 'until'), { 'end_at': endAt });
            // the cursor helper returns the newest rows first, the limit is applied once they are oldest first
            const pages = await this.fetchPaginatedCallCursor ('fetchFundingRateHistory', symbol, since, undefined, paramsEndAt, 'next', 'cursor', undefined, 5000);
            const sortedPages = this.sortBy (pages, 'timestamp');
            return this.filterBySinceLimit (sortedPages, since, limit) as FundingRateHistory[];
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
        };
        let pageSize = 1000;
        if (limit !== undefined) {
            pageSize = Math.min (limit, 5000); // api maximum 5000
        }
        request['page_size'] = pageSize;
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('end_at', request, paramsPaginate);
        if (since !== undefined) {
            requestUntil['start_at'] = since;
            // a page holds the newest rows of its range, so a range wider than one page would return the latest
            // rows and skip since, the range is cut to one page of rows from since
            const pageWindowEnd = this.parseToInt (this.sum (since, pageSize * rowSpacing));
            const pageEndAt = this.safeInteger (requestUntil, 'end_at', pageWindowEnd);
            if ((this.safeInteger (requestUntil, 'end_at') === undefined) || (pageEndAt > pageWindowEnd)) {
                requestUntil['end_at'] = pageWindowEnd;
            }
        }
        const response = await this.publicGetFundingData (this.extend (requestUntil, paramsUntil));
        //
        // {
        //     "next": "eyJmaWx0ZXIiMsIm1hcmtlciI6eyJtYXJrZXIiOiIxNjc1NjUwMDE3NDMxMTAxNjk5N=",
        //     "prev": "eyJmaWx0ZXIiOnsiTGltaXQiOjkwfSwidGltZSI6MTY4MTY3OTgzNzk3MTMwOTk1MywibWFya2VyIjp7Im1zMjExMD==",
        //     "results": [
        //          {
        //              "market":"BTC-USD-PERP",
        //              "funding_index":"20511.93608234044552",
        //              "funding_premium":"-6.04646651485986656",
        //              "funding_rate":"-0.00006992598926",
        //              "funding_rate_8h":"",
        //              "funding_period_hours":0,
        //              "created_at":1764160327843
        //          }
        //     ]
        // }
        //
        // every row is one observation of a rate quoted for a whole funding period,
        // not a settled payment: paradex accrues it into funding_index each second
        // and records an observation every five seconds, so the series cannot be summed
        const results: Dict[] = this.safeList (response, 'results', []) as List;
        const next = this.safeString (response, 'next');
        const rates: List = [];
        for (let i = 0; i < results.length; i++) {
            const rate: Dict = this.extend ({}, results[i]);
            if (next !== undefined) {
                rate['next'] = next; // the cursor helper reads it from info, the last page has none
            }
            const timestamp = this.safeInteger (rate, 'created_at');
            const datetime = this.iso8601 (timestamp);
            rates.push ({
                'info': rate,
                'symbol': market['symbol'],
                'fundingRate': this.safeNumber (rate, 'funding_rate'),
                'timestamp': timestamp,
                'datetime': datetime,
            });
        }
        const sorted = this.sortBy (rates, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, market['symbol'], since, limit) as FundingRateHistory[];
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        let version = this.version;
        let pathValue: string = path;
        if (path.indexOf ('v2/') === 0) {
            pathValue = path.replace ('v2/', '');
        }
        if (path.indexOf ('v2/') === 0) {
            version = 'v2';
        }
        const baseApiUrl = this.safeString (this.urls['api'], version);
        if (baseApiUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
        }
        let url = this.implodeHostname (baseApiUrl) + '/' + this.implodeParams (pathValue, params);
        const query: Dict = this.omit (params, this.extractParams (pathValue));
        if (apiName === 'public') {
            if (Object.keys (query).length > 0) {
                url += '?' + this.urlencode (query);
            }
            if (version === 'v2') {
                // the v2 markets endpoints answer gzip only, and refuse a request that does not accept it
                const publicHeaders: Dict = {
                    'Accept-Encoding': 'gzip',
                };
                return { 'url': url, 'method': method, 'body': undefined, 'headers': publicHeaders };
            }
        } else if (apiName === 'private') {
            const privateHeaders: Dict = {
                'Accept': 'application/json',
                'PARADEX-PARTNER': this.safeString (this.options, 'broker', 'CCXT'),
            };
            let privateBody: Str = undefined;
            // TODO: optimize
            if (pathValue === 'auth') {
                privateHeaders['PARADEX-STARKNET-ACCOUNT'] = this.safeString (query, 'account');
                privateHeaders['PARADEX-STARKNET-SIGNATURE'] = this.safeString (query, 'signature');
                privateHeaders['PARADEX-TIMESTAMP'] = this.safeString (query, 'timestamp');
                privateHeaders['PARADEX-SIGNATURE-EXPIRATION'] = this.safeString (query, 'expiration');
            } else if (pathValue === 'onboarding') {
                privateHeaders['PARADEX-ETHEREUM-ACCOUNT'] = this.walletAddress;
                privateHeaders['PARADEX-STARKNET-ACCOUNT'] = this.safeString (query, 'account');
                privateHeaders['PARADEX-STARKNET-SIGNATURE'] = this.safeString (query, 'signature');
                privateHeaders['PARADEX-TIMESTAMP'] = this.numberToString (this.nonce ());
                privateHeaders['Content-Type'] = 'application/json';
                privateBody = this.json ({
                    'public_key': this.safeString (query, 'public_key'),
                });
            } else {
                const token = this.safeString (this.options, 'authToken');
                if (token === undefined) {
                    throw new AuthenticationError (this.id + ' sign() requires an authToken, call authenticateRest() first');
                }
                privateHeaders['Authorization'] = 'Bearer ' + token;
                if ((method === 'POST') || (method === 'PUT') || ((method === 'DELETE') && (pathValue === 'orders/batch'))) {
                    privateHeaders['Content-Type'] = 'application/json';
                    privateBody = this.json (query);
                } else {
                    url = url + '?' + this.urlencode (query);
                }
            }
            // headers = {
            //     'Accept': 'application/json',
            //     'Authorization': 'Bearer ' + this.apiKey,
            // };
            // if (method === 'POST') {
            //     body = this.json (query);
            //     headers['Content-Type'] = 'application/json';
            // } else {
            //     if (Object.keys (query).length) {
            //         url += '?' + this.urlencode (query);
            //     }
            // }
            const bodyResolved: Str = privateBody;
            return { 'url': url, 'method': method, 'body': bodyResolved, 'headers': privateHeaders };
        }
        return { 'url': url, 'method': method, 'body': undefined, 'headers': undefined };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined; // fallback to default error handler
        }
        //
        //     {
        //         "data": null,
        //         "error": "NOT_ONBOARDED",
        //         "message": "User has never called /onboarding endpoint"
        //     }
        //
        //     {
        //         "error": "INVALID_REQUEST_PARAMETER",
        //         "message": "market: FOO-USD-PERP does not exist.",
        //         "data": { "market": "FOO-USD-PERP does not exist." }
        //     }
        //
        //     {
        //         "message": "missing or malformed jwt"
        //     }
        //
        let errorCode = this.safeString (response, 'error');
        let message = this.safeString (response, 'message');
        if ((errorCode === undefined) && (code === 400)) {
            //
            // a batch where every order was rejected, errors are index-aligned with the request
            //
            //     {
            //         "errors": [ { "error": "DUPLICATED_CLIENT_ID", "message": "..." } ],
            //         "orders": [ null ]
            //     }
            //
            const batchErrors = this.safeList (response, 'errors', []);
            for (let i = 0; i < batchErrors.length; i++) {
                const batchErrorCode = this.safeString (batchErrors[i], 'error');
                if (batchErrorCode !== undefined) {
                    errorCode = batchErrorCode;
                    message = this.safeString (batchErrors[i], 'message');
                    break;
                }
            }
        }
        const feedback = this.id + ' ' + body;
        if (errorCode === undefined) {
            if ((code >= 400) && (message !== undefined)) {
                this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
            }
            return undefined; // fallback to default error handler
        }
        // the broad patterns read the message of a validation failure only, other codes carry free text that could match them by accident
        if ((errorCode === 'INVALID_REQUEST_PARAMETER') && (message !== undefined)) {
            // an unknown market fails the validation of the market field, "market: FOO-USD-PERP does not exist."
            if (message.startsWith ('market') && (message.indexOf ('does not exist') >= 0)) {
                throw new BadSymbol (feedback);
            }
            this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
        }
        this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
        throw new ExchangeError (feedback); // unknown message
    }
}
