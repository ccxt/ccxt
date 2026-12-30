import { sha256 } from '@noble/hashes/sha2.js';
import Exchange from './abstract/bydfi.js';
import { BadRequest, InvalidNonce, BadSymbol, InvalidOrder, InvalidAddress, ExchangeError, ExchangeNotAvailable, RequestTimeout, ArgumentsRequired, NotSupported, InsufficientFunds, PermissionDenied, AuthenticationError, OrderNotFound, OnMaintenance, RateLimitExceeded } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import { Precise } from './base/Precise.js';
import type { Account, Balances, Bool, Currencies, Currency, CurrencyInterface, MarketInterface, DepositAddress, Dict, NullableDict, List, Fee, FeeString, FundingHistory, FundingRate, FundingRateHistory, IndexType, int, Int, Leverage, LeverageTier, LeverageTiers, MarginModification, Market, Num, OHLCV, Order, OrderBook, OrderRequest, OrderSide, OrderType, Position, Str, Strings, Ticker, Tickers, Trade, TradingFeeInterface, Transaction, TransferEntry, DepositWithdrawFees, Status, PositionModeInfo, Endpoint, DepositAddresses } from './base/types.js';

/**
 * @class bydfi
 * @augments Exchange
 */
export default class bydfi extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'bydfi',
            'name': 'BYDFi',
            'countries': [],
            'rateLimit': 50,
            'version': 'v3',
            'certified': false,
            'pro': true,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': true,
                'borrowCrossMargin': false,
                'borrowIsolatedMargin': false,
                'borrowMargin': false,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'cancelOrders': true,
                'closeAllPositions': true,
                'closePosition': false,
                'createDepositAddress': true,
                'createMarketBuyOrderWithCost': true,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': true,
                'createPostOnlyOrder': true,
                'createReduceOnlyOrder': true,
                'createStopLimitOrder': true,
                'createStopMarketOrder': true,
                'createStopOrder': true,
                'createTriggerOrder': true,
                'deposit': undefined,
                'editOrder': true,
                'fetchAccounts': true,
                'fetchBalance': true,
                'fetchBidsAsks': true,
                'fetchBorrowInterest': false,
                'fetchBorrowRate': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchBorrowRates': false,
                'fetchBorrowRatesPerSymbol': false,
                'fetchCanceledOrders': true,
                'fetchClosedOrder': undefined,
                'fetchClosedOrders': true,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': true,
                'fetchDeposit': undefined,
                'fetchDepositAddress': true,
                'fetchDepositAddresses': undefined,
                'fetchDepositAddressesByNetwork': true,
                'fetchDeposits': true,
                'fetchDepositWithdrawFee': 'emulated',
                'fetchDepositWithdrawFees': true,
                'fetchFundingHistory': true,
                'fetchFundingInterval': true,
                'fetchFundingIntervals': false,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': false,
                'fetchIndexOHLCV': true,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchIsolatedPositions': false,
                'fetchL2OrderBook': true,
                'fetchLedger': undefined,
                'fetchLedgerEntry': undefined,
                'fetchLeverage': true,
                'fetchLeverages': false,
                'fetchLeverageTiers': true,
                'fetchMarginAdjustmentHistory': false,
                'fetchMarginMode': false,
                'fetchMarketLeverageTiers': 'emulated',
                'fetchMarkets': true,
                'fetchMarkOHLCV': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': false,
                'fetchOpenInterestHistory': false,
                'fetchOpenOrder': undefined,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrderBooks': undefined,
                'fetchOrders': true,
                'fetchOrdersByIds': true,
                'fetchOrderTrades': true,
                'fetchPosition': 'emulated',
                'fetchPositionHistory': 'emulated',
                'fetchPositionMode': true,
                'fetchPositions': true,
                'fetchPositionsHistory': true,
                'fetchPositionsRisk': undefined,
                'fetchPremiumIndexOHLCV': false,
                'fetchStatus': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': false,
                'fetchTradingLimits': undefined,
                'fetchTransactionFee': 'emulated',
                'fetchTransactionFees': true,
                'fetchTransactions': undefined,
                'fetchTransfer': true,
                'fetchTransfers': true,
                'fetchWithdrawal': undefined,
                'fetchWithdrawals': true,
                'reduceMargin': true,
                'repayCrossMargin': false,
                'repayIsolatedMargin': false,
                'setLeverage': true,
                'setMarginMode': false,
                'setPositionMode': true,
                'signIn': undefined,
                'transfer': true,
                'withdraw': true,
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/5d07c09c-c383-4c75-89a5-25e0a9a459bc',
                'api': {
                    'spot': {
                        'public': 'https://api.bydfi.com',
                        'private': 'https://api.bydfi.com',
                    },
                    'contract': {
                        'public': 'https://api.bydfi.com/api/v1/contract',
                        'private': 'https://api.bydfi.com/api/v1/private',
                    },
                },
                'www': 'https://www.bydfi.com/',
                'doc': [
                    'https://www.bydfi.com/api-docs/spot-v3',
                    'https://www.bydfi.com/api-docs/futures/integration-guide',
                ],
            },
            'api': {
                'spot': {
                    'private': {
                        'get': {
                            'kyc/status': { 'cost': 1 } as Endpoint<Dict>,
                            'uid': { 'cost': 1 } as Endpoint<Dict>,
                            'selfSymbols': { 'cost': 1 } as Endpoint<Dict>,
                            'account': { 'cost': 10 } as Endpoint<Dict>,
                            'tradeFee': { 'cost': 20 } as Endpoint<Dict>,
                            'rebate/taxQuery': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/detail': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/detail/kickback': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/referCode': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/affiliate/commission': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/affiliate/withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/affiliate/commission/detail': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/affiliate/campaign': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/affiliate/referral': { 'cost': 1 } as Endpoint<Dict>,
                            'rebate/affiliate/subaffiliates': { 'cost': 1 } as Endpoint<Dict>,
                            'order': { 'cost': 2 } as Endpoint<Dict>,
                            'openOrders': { 'cost': 3 } as Endpoint<List>,
                            'allOrders': { 'cost': 10 } as Endpoint<List>,
                            'myTrades': { 'cost': 10 } as Endpoint<List>,
                            'capital/config/getall': { 'cost': 10 } as Endpoint<List>,
                            'capital/deposit/hisrec': { 'cost': 10 } as Endpoint<List>,
                            'capital/withdraw/history': { 'cost': 1 } as Endpoint<List>,
                            'capital/deposit/address': { 'cost': 10 } as Endpoint<List>,
                            'capital/withdraw/address': { 'cost': 10 } as Endpoint<Dict>,
                            'capital/transfer': { 'cost': 1 } as Endpoint<Dict>,
                            'capital/transfer/tranId': { 'cost': 1 } as Endpoint<Dict>,
                            'capital/convert/list': { 'cost': 1 } as Endpoint<Dict>,
                            'capital/convert': { 'cost': 1 } as Endpoint<Dict>,
                            'capital/transfer/internal': { 'cost': 1 } as Endpoint<Dict>,
                            'userDataStream': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'order/test': { 'cost': 1 } as Endpoint<Dict>,
                            'order': { 'cost': 2 } as Endpoint<Dict>,
                            'batchOrders': { 'cost': 2 } as Endpoint<List>,
                            'capital/withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'capital/deposit/address': { 'cost': 1 } as Endpoint<Dict>,
                            'capital/transfer': { 'cost': 50 } as Endpoint<Dict>,
                            'capital/convert': { 'cost': 10 } as Endpoint<Dict>,
                            'capital/transfer/internal': { 'cost': 1 } as Endpoint<Dict>,
                            'userDataStream': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'order': { 'cost': 2 } as Endpoint<Dict>,
                            'openOrders': { 'cost': 2 } as Endpoint<List>,
                            'capital/withdraw': { 'cost': 1 } as Endpoint<Dict>,
                            'userDataStream': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'put': {
                            'userDataStream': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'public': {
                        'get': {
                            'ping': { 'cost': 1 } as Endpoint<Dict>,
                            'time': { 'cost': 1 } as Endpoint<Dict>,
                            'defaultSymbols': { 'cost': 1 } as Endpoint<Dict>,
                            'symbol/offline': { 'cost': 10 } as Endpoint<Dict>,
                            'exchangeInfo': { 'cost': 25 } as Endpoint<Dict>,
                            'depth': { 'cost': 3 } as Endpoint<Dict>,
                            'trades': { 'cost': 5 } as Endpoint<List>,
                            'aggTrades': { 'cost': 1 } as Endpoint<List>,
                            'klines': { 'cost': 1 } as Endpoint<List>,
                            'avgPrice': { 'cost': 1 } as Endpoint<Dict>,
                            'ticker/24hr': { 'cost': 2, 'noSymbol': 25 } as Endpoint<Dict>,
                            'ticker/price': { 'cost': 10 } as Endpoint<Dict>,
                            'ticker/bookTicker': { 'cost': 10 } as Endpoint<Dict>,
                        },
                    },
                },
                'contract': {
                    'private': {
                        'get': {
                            'account/assets': { 'cost': 2 } as Endpoint<Dict>,
                            'account/asset/{currency}': { 'cost': 2 } as Endpoint<Dict>,
                            'account/transfer_record': { 'cost': 2 } as Endpoint<Dict>,
                            'account/profit_rate/{type}': { 'cost': 2 } as Endpoint<Dict>,
                            'account/config/contractFeeDiscountConfig': { 'cost': 2 } as Endpoint<Dict>,
                            'order/fee_details': { 'cost': 2 } as Endpoint<Dict>,
                            'account/discountType': { 'cost': 2 } as Endpoint<Dict>,
                            'account/asset_book/order_deal_fee/total': { 'cost': 2 } as Endpoint<Dict>,
                            'position/list/history_positions': { 'cost': 2 } as Endpoint<Dict>,
                            'position/open_positions': { 'cost': 2 } as Endpoint<Dict>,
                            'position/funding_records': { 'cost': 2 } as Endpoint<Dict>,
                            'account/risk_limit': { 'cost': 2 } as Endpoint<Dict>,
                            'account/tiered_fee_rate/v2': { 'cost': 2 } as Endpoint<Dict>,
                            'position/leverage': { 'cost': 2 } as Endpoint<Dict>,
                            'position/position_mode': { 'cost': 2 } as Endpoint<Dict>,
                            'order/open_order_total_count': { 'cost': 2 } as Endpoint<Dict>,
                            'order/external/{symbol}/{external_oid}': { 'cost': 2 } as Endpoint<Dict>,
                            'order/get/{orderId}': { 'cost': 2 } as Endpoint<Dict>,
                            'order/batch_query': { 'cost': 8 } as Endpoint<Dict>,
                            'order/list/open_orders': { 'cost': 2 } as Endpoint<Dict>,
                            'order/list/history_orders': { 'cost': 2 } as Endpoint<Dict>,
                            'order/list/order_deals/v3': { 'cost': 2 } as Endpoint<Dict>,
                            'order/deal_details/{orderId}': { 'cost': 2 } as Endpoint<Dict>,
                            'order/list/close_orders': { 'cost': 2 } as Endpoint<Dict>,
                            'planorder/list/orders': { 'cost': 2 } as Endpoint<Dict>,
                            'stoporder/list/orders': { 'cost': 2 } as Endpoint<Dict>,
                            'stoporder/open_orders': { 'cost': 2 } as Endpoint<Dict>,
                            'trackorder/list/orders': { 'cost': 2 } as Endpoint<Dict>,
                        },
                        'post': {
                            'position/change_margin': { 'cost': 2 } as Endpoint<Dict>,
                            'position/change_auto_add_im': { 'cost': 2 } as Endpoint<Dict>,
                            'position/change_leverage': { 'cost': 20 } as Endpoint<Dict>,
                            'position/change_position_mode': { 'cost': 2 } as Endpoint<Dict>,
                            'multiAssets/changeMultiAssetMode/{isMultiAssetMode}': { 'cost': 2 } as Endpoint<Dict>,
                            'order/create': { 'cost': 10 } as Endpoint<Dict>,
                            'order/submit_batch': { 'cost': 10 } as Endpoint<Dict>,
                            'order/chase_limit_order': { 'cost': 10 } as Endpoint<Dict>,
                            'order/change_limit_order': { 'cost': 10 } as Endpoint<Dict>,
                            'order/cancel': { 'cost': 2 } as Endpoint<Dict>,
                            'order/batch_cancel_with_external': { 'cost': 2 } as Endpoint<Dict>,
                            'order/cancel_with_external': { 'cost': 2 } as Endpoint<Dict>,
                            'order/cancel_all': { 'cost': 2 } as Endpoint<Dict>,
                            'position/reverse': { 'cost': 10 } as Endpoint<Dict>,
                            'position/close_all': { 'cost': 10 } as Endpoint<Dict>,
                            'order/batch_query_with_external': { 'cost': 2 } as Endpoint<Dict>,
                            'planorder/place/v2': { 'cost': 10 } as Endpoint<Dict>,
                            'planorder/change_price': { 'cost': 10 } as Endpoint<Dict>,
                            'planorder/cancel': { 'cost': 2 } as Endpoint<Dict>,
                            'planorder/cancel_all': { 'cost': 2 } as Endpoint<Dict>,
                            'stoporder/place': { 'cost': 8 } as Endpoint<Dict>,
                            'stoporder/cancel': { 'cost': 2 } as Endpoint<Dict>,
                            'stoporder/cancel_all': { 'cost': 2 } as Endpoint<Dict>,
                            'stoporder/change_price': { 'cost': 10 } as Endpoint<Dict>,
                            'stoporder/change_plan_price': { 'cost': 10 } as Endpoint<Dict>,
                            'planorder/change_stop_order': { 'cost': 10 } as Endpoint<Dict>,
                            'trackorder/place': { 'cost': 10 } as Endpoint<Dict>,
                            'trackorder/cancel': { 'cost': 2 } as Endpoint<Dict>,
                            'trackorder/change_order': { 'cost': 10 } as Endpoint<Dict>,
                        },
                    },
                    'public': {
                        'get': {
                            'ping': { 'cost': 2 } as Endpoint<Dict>,
                            'detail': { 'cost': 4 } as Endpoint<Dict>,
                            'support_currencies': { 'cost': 2 } as Endpoint<Dict>,
                            'depth/{symbol}': { 'cost': 4 } as Endpoint<Dict>,
                            'depth_commits/{symbol}/{limit}': { 'cost': 2 } as Endpoint<Dict>,
                            'index_price/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'fair_price/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'funding_rate/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'kline/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'kline/index_price/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'kline/fair_price/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'deals/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'ticker': { 'cost': 4 } as Endpoint<Dict>,
                            'risk_reverse/{symbol}': { 'cost': 2 } as Endpoint<Dict>,
                            'risk_reverse/history': { 'cost': 2 } as Endpoint<Dict>,
                            'funding_rate/history': { 'cost': 2 } as Endpoint<Dict>,
                        },
                    },
                },
            },
            'precisionMode': TICK_SIZE,
            'timeframes': {
                '1m': '1m',
                '5m': '5m',
                '15m': '15m',
                '30m': '30m',
                '1h': '1h',
                '4h': '4h',
                '8h': '8h',
                '1d': '1d',
                '1w': '1w',
                '1M': '1M',
            },
            'options': {
                'adjustForTimeDifference': false,
                'timeDifference': 0,
                'timeframes': {
                    'spot': {
                        '1m': '1m',
                        '5m': '5m',
                        '15m': '15m',
                        '30m': '30m',
                        '1h': '60m',
                        '4h': '4h',
                        '1d': '1d',
                        '1w': '1W',
                        '1M': '1M',
                    },
                    'swap': {
                        '1m': 'Min1',
                        '5m': 'Min5',
                        '15m': 'Min15',
                        '30m': 'Min30',
                        '1h': 'Min60',
                        '4h': 'Hour4',
                        '8h': 'Hour8',
                        '1d': 'Day1',
                        '1w': 'Week1',
                        '1M': 'Month1',
                    },
                },
                'defaultType': 'spot',
                'accountsByType': {
                    'spot': 'SPOT',
                    'swap': 'FUTURES',
                    'future': 'FUTURES',
                    'futures': 'FUTURES',
                    'contract': 'FUTURES',
                    'otc': 'OTC',
                },
                'recvWindow': 5 * 1000,
                'maxTimeTillEnd': 90 * 86400 * 1000 - 1,
                'fetchTradesWindow': 3600000, // spot aggTrades accepts at most one hour between startTime and endTime
                'fetchOrdersByStateLimit': 1000, // spot orders fetched before filtering them by state
                'hedged': undefined, // swap position mode, fetched from the account when not set
            },
            'features': {
                'default': {
                    'sandbox': false,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerDirection': false,
                        'triggerPriceType': {
                            'last': false,
                            'mark': false,
                            'index': false,
                        },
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
                        'trailing': false,
                        'leverage': false,
                        'marketBuyByCost': true,
                        'marketBuyRequiresPrice': false,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': {
                        'max': 20,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': 30,
                        'untilDays': undefined,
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
                        'limit': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOrders': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': 7,
                        'untilDays': 7,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': 7,
                        'daysBackCanceled': 7,
                        'untilDays': 7,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOHLCV': {
                        'limit': 1000,
                    },
                },
                'spot': {
                    'extends': 'default',
                    'fetchCurrencies': {
                        'private': true,
                    },
                },
                'forDerivs': {
                    'extends': 'default',
                    'createOrder': {
                        'marginMode': true,
                        'triggerPrice': true,
                        'triggerPriceType': {
                            'last': true,
                            'mark': true,
                            'index': true,
                        },
                        'triggerDirection': true,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'hedged': true,
                        'leverage': true,
                        'marketBuyByCost': false,
                    },
                    'createOrders': {
                        'max': 50,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': 90,
                        'untilDays': 90,
                    },
                    'fetchOrder': {
                        'marginMode': false,
                    },
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'trigger': true,
                        'trailing': false,
                    },
                    'fetchOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': 90,
                        'untilDays': 90,
                        'trigger': true,
                        'trailing': false,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 100,
                        'daysBack': 90,
                        'daysBackCanceled': undefined,
                        'untilDays': 90,
                        'trigger': true,
                        'trailing': false,
                    },
                    'fetchOHLCV': {
                        'limit': 2000,
                    },
                },
                'swap': {
                    'linear': {
                        'extends': 'forDerivs',
                    },
                    'inverse': {
                        'extends': 'forDerivs',
                    },
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
            'exceptions': {
                'exact': {
                    '26': PermissionDenied,
                    '400': BadRequest,
                    '401': AuthenticationError,
                    '402': AuthenticationError,
                    '403': PermissionDenied,
                    '406': PermissionDenied,
                    '429': RateLimitExceeded,
                    '500': ExchangeNotAvailable,
                    '501': ExchangeNotAvailable,
                    '503': ExchangeNotAvailable,
                    '504': RequestTimeout,
                    '510': RateLimitExceeded,
                    '511': PermissionDenied,
                    '600': BadRequest,
                    '601': BadRequest,
                    '602': AuthenticationError,
                    '603': BadRequest,
                    '604': OnMaintenance,
                    '701': PermissionDenied,
                    '702': PermissionDenied,
                    '703': PermissionDenied,
                    '704': PermissionDenied,
                    '801': OnMaintenance,
                    '1001': BadSymbol,
                    '1004': BadRequest,
                    '2001': InvalidOrder,
                    '2002': InvalidOrder,
                    '2003': InvalidOrder,
                    '2004': InvalidOrder,
                    '2005': InsufficientFunds,
                    '2006': BadRequest,
                    '2007': InvalidOrder,
                    '2008': InsufficientFunds,
                    '2009': InvalidOrder,
                    '2011': InvalidOrder,
                    '2013': InvalidOrder,
                    '2014': InvalidOrder,
                    '2015': InvalidOrder,
                    '2016': InvalidOrder,
                    '2018': InvalidOrder,
                    '2021': InvalidOrder,
                    '2022': InvalidOrder,
                    '2028': InvalidOrder,
                    '2029': InvalidOrder,
                    '2030': InvalidOrder,
                    '2032': InvalidOrder,
                    '2033': InvalidOrder,
                    '2034': InvalidOrder,
                    '2037': RateLimitExceeded,
                    '2040': OrderNotFound,
                    '2041': InvalidOrder,
                    '2042': InvalidOrder,
                    '2043': InvalidOrder,
                    '2044': InsufficientFunds,
                    '2051': InvalidOrder,
                    '2052': InvalidOrder,
                    '2053': InvalidOrder,
                    '2054': InvalidOrder, // the order cannot be modified yet, the exchange has not confirmed the replaced order
                    '2057': InvalidOrder,
                    '2065': InsufficientFunds,
                    '3001': InvalidOrder,
                    '3002': InvalidOrder,
                    '3003': InvalidOrder,
                    '3004': InvalidOrder,
                    '3006': InvalidOrder,
                    '5001': InvalidOrder,
                    '5002': OrderNotFound,
                    '5003': InvalidOrder,
                    '6001': PermissionDenied,
                    '6002': PermissionDenied,
                    '6003': BadRequest,
                    '6005': BadSymbol,
                    '7002': BadRequest,
                    '7008': InvalidOrder, // the order value is below the minimum order amount
                    '9066': InsufficientFunds,
                    '10007': BadSymbol,
                    '10072': AuthenticationError,
                    '10073': InvalidNonce,
                    '10095': BadRequest,
                    '10096': BadRequest,
                    '10097': BadRequest,
                    '10101': InsufficientFunds,
                    '10102': BadRequest,
                    '10211': PermissionDenied,
                    '10212': InvalidAddress,
                    '10216': InvalidAddress,
                    '30001': InvalidOrder,
                    '30002': InvalidOrder,
                    '30003': InvalidOrder,
                    '30004': InsufficientFunds,
                    '30005': InsufficientFunds,
                    '30010': InvalidOrder,
                    '30014': BadSymbol,
                    '30016': InvalidOrder,
                    '30018': InvalidOrder,
                    '30019': InvalidOrder,
                    '30020': PermissionDenied,
                    '30021': BadSymbol,
                    '30026': InvalidOrder,
                    '30029': InvalidOrder,
                    '30032': InvalidOrder,
                    '30041': InvalidOrder,
                    '33333': BadRequest,
                    '44444': BadRequest,
                    '700001': AuthenticationError,
                    '700002': AuthenticationError,
                    '700003': InvalidNonce,
                    '700004': BadRequest,
                    '700005': BadRequest,
                    '700006': PermissionDenied,
                    '700007': PermissionDenied,
                    '700008': BadRequest,
                    '700013': BadRequest,
                    '-2011': OrderNotFound,
                    '-2013': OrderNotFound,
                },
                'broad': {},
            },
        });
    }

    /**
     * @method
     * @name bydfi#fetchStatus
     * @description fetch the trading service status
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/test-connectivity // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-server-time // swap
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object} [status structure](https://docs.ccxt.com/#/?id=status-structure)
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchStatus', undefined, params);
        if (marketType === 'spot') {
            const response = await this.spotPublicGetPing (query);
            return {
                'status': 'ok',
                'updated': undefined,
                'url': undefined,
                'eta': undefined,
                'info': response,
            };
        }
        const result = await this.contractPublicGetPing (query);
        const updated = this.safeInteger (result, 'data');
        return {
            'status': 'ok',
            'updated': updated,
            'url': undefined,
            'eta': undefined,
            'info': result,
        };
    }

    /**
     * @method
     * @name bydfi#fetchTime
     * @description fetch the current server time
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/check-server-time // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-server-time // swap
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {int} timestamp in milliseconds
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchTime', undefined, params);
        if (marketType === 'spot') {
            const response = await this.spotPublicGetTime (query);
            return this.safeInteger (response, 'serverTime');
        } else if (marketType === 'swap') {
            const response = await this.contractPublicGetPing (query);
            return this.safeInteger (response, 'data');
        }
        throw new NotSupported (this.id + ' fetchTime() does not support ' + marketType + ' markets');
    }

    /**
     * @method
     * @name bydfi#fetchCurrencies
     * @description fetch currencies and networks, requires SPOT_WITHDRAW_READ permission
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/query-the-currency-information
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [currency structure](https://docs.ccxt.com/#/?id=currency-structure)
     */
    override async fetchCurrencies (params: Dict = {}): Promise<Currencies> {
        if (!this.checkRequiredCredentials (false)) {
            return {};
        }
        const response = await this.spotPrivateGetCapitalConfigGetall (params);
        return this.parseCurrencies (response);
    }

    override parseCurrency (rawCurrency: Dict): CurrencyInterface {
        const id = this.safeString (rawCurrency, 'coin');
        const code = this.safeCurrencyCode (id);
        const networks: Dict = {};
        const chains: Dict[] = this.safeList (rawCurrency, 'networkList', []);
        for (let j = 0; j < chains.length; j++) {
            const chain = chains[j];
            const networkId = this.safeString2 (chain, 'netWork', 'network');
            const network = this.networkIdToCode (networkId, code);
            if (network !== undefined) {
                networks[network] = {
                    'info': chain,
                    'id': networkId,
                    'network': network,
                    'active': undefined,
                    'deposit': this.safeBool (chain, 'depositEnable', false),
                    'withdraw': this.safeBool (chain, 'withdrawEnable', false),
                    'fee': this.safeNumber (chain, 'withdrawFee'),
                    'precision': undefined,
                    'limits': {
                        'withdraw': {
                            'min': this.safeNumber (chain, 'withdrawMin'),
                            'max': this.safeNumber (chain, 'withdrawMax'),
                        },
                    },
                    'contract': this.safeString (chain, 'contract'),
                };
            }
        }
        return this.safeCurrencyStructure ({
            'info': rawCurrency,
            'id': id,
            'code': code,
            'name': this.safeString (rawCurrency, 'name'),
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

    /**
     * @method
     * @name bydfi#fetchMarkets
     * @description fetch spot and swap markets with their trading precision
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/exchange-information // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-contract-info // swap
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [market structure](https://docs.ccxt.com/#/?id=market-structure) objects
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        if (this.safeBool (this.options, 'adjustForTimeDifference', false)) {
            await this.loadTimeDifference ();
        }
        const spotMarketPromise = this.fetchSpotMarkets (params);
        const swapMarketPromise = this.fetchSwapMarkets (params);
        const [ spotMarket, swapMarket ] = await Promise.all ([ spotMarketPromise, swapMarketPromise ]);
        return this.arrayConcat (spotMarket, swapMarket);
    }

    /**
     * @ignore
     */
    async fetchSpotMarkets (params: Dict = {}): Promise<Market[]> {
        const response = await this.spotPublicGetExchangeInfo (params);
        const data: Dict[] = this.safeList (response, 'symbols', []);
        const result: List = [];
        for (let i = 0; i < data.length; i++) {
            const market = data[i];
            const id = this.safeString (market, 'symbol');
            const baseId = this.safeString (market, 'baseAsset');
            const quoteId = this.safeString (market, 'quoteAsset');
            const base = this.safeCurrencyCode (baseId);
            const quote = this.safeCurrencyCode (quoteId);
            if ((base === undefined) || (quote === undefined)) {
                continue;
            }
            const status = this.safeString (market, 'status');
            const isSpotTradingAllowed = this.safeBool (market, 'isSpotTradingAllowed');
            let active = false;
            if ((status === '1') && (isSpotTradingAllowed === true)) {
                active = true;
            }
            const makerCommission = this.safeNumber (market, 'makerCommission');
            const takerCommission = this.safeNumber (market, 'takerCommission');
            const maxQuoteAmount = this.safeNumber (market, 'maxQuoteAmount');
            result.push ({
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
                'active': active,
                'contract': false,
                'linear': undefined,
                'inverse': undefined,
                'taker': takerCommission,
                'maker': makerCommission,
                'contractSize': undefined,
                'expiry': undefined,
                'expiryDatetime': undefined,
                'strike': undefined,
                'optionType': undefined,
                'precision': {
                    'amount': this.parseNumber (this.parsePrecision (this.safeString (market, 'baseAssetPrecision'))),
                    'price': this.parseNumber (this.parsePrecision (this.safeString (market, 'quoteAssetPrecision'))),
                },
                'limits': {
                    'leverage': {
                        'min': undefined,
                        'max': undefined,
                    },
                    'amount': {
                        'min': this.safeNumber (market, 'baseSizePrecision'),
                        'max': undefined,
                    },
                    'price': {
                        'min': undefined,
                        'max': undefined,
                    },
                    'cost': {
                        'min': this.safeNumber (market, 'quoteAmountPrecision'),
                        'max': maxQuoteAmount,
                    },
                },
                'created': undefined,
                'info': market,
            });
        }
        return result;
    }

    /**
     * @ignore
     */
    async fetchSwapMarkets (params: Dict = {}): Promise<Market[]> {
        const response = await this.contractPublicGetDetail (params);
        const data: Dict[] = this.safeList (response, 'data', []);
        const result: List = [];
        for (let i = 0; i < data.length; i++) {
            const market = data[i];
            if (this.safeInteger (market, 'futureType') !== 1) {
                continue;
            }
            const id = this.safeString (market, 'symbol');
            const baseId = this.safeString (market, 'baseCoin');
            const quoteId = this.safeString (market, 'quoteCoin');
            const settleId = this.safeString (market, 'settleCoin');
            const base = this.safeCurrencyCode (baseId);
            const quote = this.safeCurrencyCode (quoteId);
            const settle = this.safeCurrencyCode (settleId);
            if ((base === undefined) || (quote === undefined) || (settle === undefined)) {
                continue;
            }
            const state = this.safeString (market, 'state');
            const isLinear = quote === settle;
            result.push ({
                'id': id,
                'symbol': base + '/' + quote + ':' + settle,
                'base': base,
                'quote': quote,
                'settle': settle,
                'baseId': baseId,
                'quoteId': quoteId,
                'settleId': settleId,
                'type': 'swap',
                'spot': false,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'active': (state === '0') && this.safeBool (market, 'apiAllowed'),
                'contract': true,
                'linear': isLinear,
                'inverse': !isLinear,
                'taker': this.safeNumber (market, 'takerFeeRate'),
                'maker': this.safeNumber (market, 'makerFeeRate'),
                'contractSize': this.safeNumber (market, 'contractSize'),
                'expiry': undefined,
                'expiryDatetime': undefined,
                'strike': undefined,
                'optionType': undefined,
                'precision': {
                    'amount': this.safeNumber (market, 'volUnit'),
                    'price': this.safeNumber (market, 'priceUnit'),
                },
                'limits': {
                    'leverage': {
                        'min': this.safeNumber (market, 'minLeverage'),
                        'max': this.safeNumber (market, 'maxLeverage'),
                    },
                    'amount': {
                        'min': this.safeNumber (market, 'minVol'),
                        'max': this.safeNumber (market, 'maxVol'),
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
        return result;
    }

    /**
     * @method
     * @name bydfi#fetchOrderBook
     * @description fetch an order book snapshot and its sequence number
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/order-book // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-contract-order-book-depth // swap
     * @param {string} symbol unified market symbol
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [order-book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (this.safeBool (market, 'spot', false)) {
            const response = await this.spotPublicGetDepth (this.extend (request, params));
            const spotTimestamp = this.safeInteger (response, 'timestamp');
            const spotOrderbook = this.parseOrderBook (response, symbol, spotTimestamp);
            spotOrderbook['nonce'] = this.safeInteger (response, 'lastUpdateId');
            return spotOrderbook;
        } else if (this.safeBool (market, 'swap', false)) {
            const response = await this.contractPublicGetDepthSymbol (this.extend (request, params));
            const data = this.safeDict (response, 'data');
            const timestamp = this.safeInteger (data, 'timestamp');
            const swapOrderbook = this.parseOrderBook (data, symbol, timestamp);
            swapOrderbook['nonce'] = this.safeInteger (data, 'version');
            return swapOrderbook;
        }
        throw new NotSupported (this.id + ' fetchOrderBook() does not support ' + this.safeString (market, 'type', '') + ' markets');
    }

    override parseOrderBookBidAsk (bidask: any, priceKey: IndexType = 0, amountKey: IndexType = 1, countOrIdKey: IndexType = 2): Num[] { // eslint-disable-line ccxt-safe/no-untyped -- The PHP base method accepts mixed input.
        const countKey = 2;
        const price = this.safeNumber (bidask, priceKey);
        const amount = this.safeNumber (bidask, amountKey);
        const count = this.safeNumber (bidask, countKey);
        if (count !== undefined) {
            return [ price, amount, count ];
        }
        return [ price, amount ];
    }

    /**
     * @method
     * @name bydfi#fetchTrades
     * @description fetch public trades
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/recent-trades-list // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/compressedaggregate-trades-list // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-recent-trades // swap
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.method] spot trade endpoint, either spotPublicGetTrades or spotPublicGetAggTrades
     * @param {int} [params.endTime] latest timestamp in milliseconds
     * @returns {object[]} a list of [trade structure](https://docs.ccxt.com/#/?id=trade-structure) objects
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        let trades: List = [];
        if (this.safeBool (market, 'spot', false)) {
            const until = this.safeInteger2 (params, 'endTime', 'until');
            // the exchange needs both startTime and endTime, the missing one is filled in from the other
            const tradesWindow = this.safeInteger (this.options, 'fetchTradesWindow', 3600000);
            if (since !== undefined) {
                request['startTime'] = since;
                request['endTime'] = (until !== undefined) ? until : this.sum (since, tradesWindow);
            } else if (until !== undefined) {
                request['startTime'] = until - tradesWindow;
                request['endTime'] = until;
            }
            let method = this.safeString (this.options, 'fetchTradesMethod', 'spotPublicGetAggTrades');
            method = this.safeString (params, 'method', method);
            const paramsOmitted: Dict = this.omit (params, [ 'method', 'until', 'endTime' ]);
            if (method === 'spotPublicGetAggTrades') {
                const result = await this.spotPublicGetAggTrades (this.extend (request, paramsOmitted));
                trades = result;
            } else if (method === 'spotPublicGetTrades') {
                const result = await this.spotPublicGetTrades (this.extend (request, paramsOmitted));
                trades = result;
            } else {
                throw new NotSupported (this.id + ' fetchTrades() not support this method');
            }
        } else if (this.safeBool (market, 'swap', false)) {
            const response = await this.contractPublicGetDealsSymbol (this.extend (request, params));
            trades = this.safeList (response, 'data', []);
        }
        return this.parseTrades (trades, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        let id: Str = undefined;
        let timestamp: Int = undefined;
        let orderId: Str = undefined;
        let symbol: Str = undefined;
        let fee: FeeString = undefined;
        let side: Str = undefined;
        let takerOrMaker: Str = undefined;
        let priceString: Str = undefined;
        let amountString: Str = undefined;
        let costString: Str = undefined;
        let marketResolved: Market = undefined;
        const swapVolume = this.safeString (trade, 'v');
        if (swapVolume !== undefined) {
            timestamp = this.safeInteger (trade, 't');
            id = this.safeString (trade, 'i');
            marketResolved = this.safeMarket (undefined, market);
            symbol = this.safeString (marketResolved, 'symbol');
            priceString = this.safeString (trade, 'p');
            amountString = this.safeString (trade, 'v');
            side = this.parseOrderSide (this.safeString (trade, 'T'));
            takerOrMaker = 'taker';
        } else {
            const marketId = this.safeString (trade, 'symbol');
            marketResolved = this.safeMarket (marketId, market);
            symbol = this.safeString (marketResolved, 'symbol');
            id = this.safeString2 (trade, 'id', 'a');
            priceString = this.safeString2 (trade, 'price', 'p');
            orderId = this.safeString (trade, 'orderId');
            if (this.safeString (trade, 'vol') !== undefined) {
                timestamp = this.safeInteger (trade, 'timestamp');
                amountString = this.safeString (trade, 'vol');
                side = this.parseContractOrderSide (this.safeString (trade, 'side'));
                fee = {
                    'cost': this.safeString (trade, 'fee'),
                    'currency': this.safeCurrencyCode (this.safeString (trade, 'feeCurrency')),
                };
                const isTaker = this.safeBool2 (trade, 'isTaker', 'taker', false);
                takerOrMaker = isTaker ? 'taker' : 'maker';
            } else {
                timestamp = this.safeInteger2 (trade, 'time', 'T');
                amountString = this.safeString2 (trade, 'qty', 'q');
                costString = this.safeString (trade, 'quoteQty');
                const isBuyer = this.safeBool (trade, 'isBuyer');
                const isMaker = this.safeBool (trade, 'isMaker');
                const buyerMaker = this.safeBool2 (trade, 'isBuyerMaker', 'm');
                if (isMaker !== undefined) {
                    takerOrMaker = (isMaker) ? 'maker' : 'taker';
                }
                if (isBuyer !== undefined) {
                    side = (isBuyer) ? 'buy' : 'sell';
                }
                if (buyerMaker !== undefined) {
                    side = (buyerMaker) ? 'sell' : 'buy';
                    takerOrMaker = 'taker';
                }
                const feeAsset = this.safeString (trade, 'commissionAsset');
                if (feeAsset !== undefined) {
                    fee = {
                        'cost': this.safeString (trade, 'commission'),
                        'currency': this.safeCurrencyCode (feeAsset),
                    };
                }
            }
        }
        return this.safeTrade ({
            'id': id,
            'order': orderId,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': symbol,
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': priceString,
            'amount': amountString,
            'cost': costString,
            'fee': fee,
            'info': trade,
        }, marketResolved);
    }

    /**
     * @method
     * @name bydfi#fetchOHLCV
     * @description fetch OHLCV candles for the last, index or mark price
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/klinecandlestick-data // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-candlestick-data // swap
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-index-price-candles // swap
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-fair-price-candles // swap
     * @param {string} symbol unified market symbol
     * @param {string} [timeframe] length of each candle
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {int} [params.until] latest timestamp in milliseconds
     * @param {string} [params.price] use index or mark prices for swap candles
     * @returns {int[][]} timestamp, open, high, low, close and volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const maxLimit = (this.safeBool (market, 'spot', false)) ? 500 : 2000;
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchOHLCV', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic ('fetchOHLCV', symbol, since, limit, timeframe, paramsPaginate, maxLimit) as OHLCV[];
        }
        const options = this.safeDict (this.options, 'timeframes', {});
        const timeframes = this.safeDict (options, market['type'], {});
        const timeframeValue = this.safeString (timeframes, timeframe);
        if (timeframeValue === undefined) {
            throw new NotSupported (this.id + ' fetchOHLCV() does not support the ' + timeframe + ' timeframe for ' + this.safeString (market, 'type', '') + ' markets');
        }
        const duration = this.parseTimeframe (timeframe) * 1000;
        const request: Dict = {
            'symbol': market['id'],
            'interval': timeframeValue,
        };
        let candles: OHLCV[] = [];
        const until = this.safeInteger2 (paramsPaginate, 'until', 'endTime');
        const omitUntil = (until !== undefined) && (since === undefined);
        const paramsUntil: Dict = this.omit (paramsPaginate, [ 'until', 'endTime' ]);
        if (this.safeBool (market, 'spot', false)) {
            const spotPriceType = this.safeString (paramsUntil, 'price', 'default');
            if (spotPriceType !== 'default') {
                throw new NotSupported (this.id + ' fetchOHLCV() ' + spotPriceType + ' price klines are only available for swap markets');
            }
            if (since !== undefined) {
                request['startTime'] = since;
            }
            if ((since !== undefined) && (until === undefined)) {
                const spotWindow = 500 * duration;
                const now = this.milliseconds ();
                const latestStart = now - spotWindow;
                request['endTime'] = (since < latestStart) ? this.sum (since, spotWindow) : now;
            }
            if (omitUntil && (until !== undefined)) {
                if (limit !== undefined && limit !== null && limit !== 0) {
                    request['startTime'] = until - (limit * duration);
                } else {
                    const spotWindow = 500 * duration;
                    request['startTime'] = until - spotWindow;
                }
            }
            if (limit !== undefined) {
                request['limit'] = limit;
            }
            if (until !== undefined) {
                request['endTime'] = until;
            }
            const response = await this.spotPublicGetKlines (this.extend (request, paramsUntil));
            candles = this.toArray (response);
        } else if (this.safeBool (market, 'swap', false)) {
            if (since !== undefined) {
                request['start'] = this.parseToInt (since / 1000);
            }
            if (until !== undefined) {
                request['end'] = this.parseToInt (until / 1000);
                if (since === undefined) {
                    if (limit !== undefined && limit !== null && limit !== 0) {
                        request['start'] = this.parseToInt ((until - (limit * duration)) / 1000);
                    } else {
                        const swapWindow = 2000 * duration;
                        request['start'] = this.parseToInt ((until - swapWindow) / 1000);
                    }
                }
            }
            const priceType = this.safeString (paramsUntil, 'price', 'default');
            const paramsOmitted: Dict = this.omit (paramsUntil, 'price');
            let data: Dict = {};
            if (priceType === 'default') {
                const response = await this.contractPublicGetKlineSymbol (this.extend (request, paramsOmitted));
                data = this.safeDict (response, 'data', {});
            } else if (priceType === 'index') {
                const response = await this.contractPublicGetKlineIndexPriceSymbol (this.extend (request, paramsOmitted));
                data = this.safeDict (response, 'data', {});
            } else if (priceType === 'mark') {
                const response = await this.contractPublicGetKlineFairPriceSymbol (this.extend (request, paramsOmitted));
                data = this.safeDict (response, 'data', {});
            } else {
                throw new NotSupported (this.id + ' fetchOHLCV() not support this price type, [default, index, mark]');
            }
            candles = this.convertTradingViewToOHLCV (data, 'time', 'open', 'high', 'low', 'close', 'vol');
        }
        return this.parseOHLCVs (candles, market, timeframe, since, limit);
    }

    override parseOHLCV (ohlcv: any, market: Market = undefined): OHLCV { // eslint-disable-line ccxt-safe/no-untyped -- The PHP base method accepts mixed input.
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
     * @name bydfi#fetchTickers
     * @description fetch tickers for multiple symbols of the same market type
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/api-24hr-ticker-price-change-statistics // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-ticker-contract-market-data // swap
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object} [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        let isSingularMarket = false;
        if (symbols !== undefined) {
            // spot and swap tickers come from different endpoints, mixed symbols are rejected
            const sameTypeSymbols = this.marketSymbols (symbols, undefined, false, true);
            const length = sameTypeSymbols.length;
            isSingularMarket = length === 1;
            market = this.market (sameTypeSymbols[0]);
        }
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchTickers', market, params);
        if (isSingularMarket) {
            request['symbol'] = this.safeString (market, 'id');
        }
        if (marketType === 'spot') {
            const tickers = await this.spotPublicGetTicker24hr (this.extend (request, query));
            if (isSingularMarket) {
                return this.parseTickers ([ tickers ], symbols);
            }
            return this.parseTickers (tickers, symbols);
        }
        const response = await this.contractPublicGetTicker (this.extend (request, query));
        if (isSingularMarket) {
            return this.parseTickers ([ this.safeDict (response, 'data') ], symbols);
        }
        const data: Dict[] = this.safeList (response, 'data', []);
        const knownTickers: Dict[] = [];
        for (let i = 0; i < data.length; i++) {
            // the ticker endpoint also returns contracts that are not listed in the markets
            const marketId = this.safeString (data[i], 'symbol');
            if ((marketId !== undefined) && (this.safeList (this.markets_by_id, marketId) !== undefined)) {
                knownTickers.push (data[i]);
            }
        }
        return this.parseTickers (knownTickers, symbols);
    }

    /**
     * @method
     * @name bydfi#fetchTicker
     * @description fetch the 24-hour ticker for a symbol
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/api-24hr-ticker-price-change-statistics // spot
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-ticker-contract-market-data // swap
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchTicker', market, params);
        const request: Dict = {
            'symbol': market['id'],
        };
        if (marketType === 'spot') {
            const ticker = await this.spotPublicGetTicker24hr (this.extend (request, query));
            return this.parseTicker (ticker, market);
        }
        const response = await this.contractPublicGetTicker (this.extend (request, query));
        return this.parseTicker (this.safeDict (response, 'data', {}), market);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        let timestamp: Int = undefined;
        let bid: Str = undefined;
        let ask: Str = undefined;
        let bidVolume: Str = undefined;
        let askVolume: Str = undefined;
        let baseVolume: Str = undefined;
        let quoteVolume: Str = undefined;
        let open: Str = undefined;
        let high: Str = undefined;
        let low: Str = undefined;
        let changePcnt: Str = undefined;
        let changeValue: Str = undefined;
        let prevClose: Str = undefined;
        let markPrice: Str = undefined;
        let indexPrice: Str = undefined;
        const isSwap = this.safeBool (marketResolved, 'swap', false);
        if (isSwap || (this.safeString (ticker, 'timestamp') !== undefined)) {
            timestamp = this.safeInteger (ticker, 'timestamp');
            bid = this.safeString (ticker, 'bid1');
            ask = this.safeString (ticker, 'ask1');
            baseVolume = this.safeString (ticker, 'volume24');
            quoteVolume = this.safeString (ticker, 'amount24');
            const contractSize = this.safeString (marketResolved, 'contractSize');
            if (isSwap && (contractSize !== undefined)) {
                const contractVolume = Precise.stringMul (baseVolume, contractSize);
                if (this.safeBool (marketResolved, 'inverse', false)) {
                    baseVolume = quoteVolume;
                    quoteVolume = contractVolume;
                } else {
                    baseVolume = contractVolume;
                }
            }
            high = this.safeString (ticker, 'high24Price');
            low = this.safeString (ticker, 'lower24Price');
            changeValue = this.safeString (ticker, 'riseFallValue');
            changePcnt = this.safeString (ticker, 'riseFallRate');
            changePcnt = Precise.stringMul (changePcnt, '100');
            markPrice = this.safeString (ticker, 'fairPrice');
            indexPrice = this.safeString (ticker, 'indexPrice');
        } else {
            timestamp = this.safeInteger (ticker, 'closeTime');
            bid = this.safeString (ticker, 'bidPrice');
            ask = this.safeString (ticker, 'askPrice');
            bidVolume = this.safeString (ticker, 'bidQty');
            askVolume = this.safeString (ticker, 'askQty');
            if (Precise.stringEq (bidVolume, '0')) {
                bidVolume = undefined;
            }
            if (Precise.stringEq (askVolume, '0')) {
                askVolume = undefined;
            }
            baseVolume = this.safeString (ticker, 'volume');
            quoteVolume = this.safeString (ticker, 'quoteVolume');
            open = this.safeString (ticker, 'openPrice');
            high = this.safeString (ticker, 'highPrice');
            low = this.safeString (ticker, 'lowPrice');
            prevClose = this.safeString (ticker, 'prevClosePrice');
            changeValue = this.safeString (ticker, 'priceChange');
            changePcnt = this.safeString (ticker, 'priceChangePercent');
            changePcnt = Precise.stringMul (changePcnt, '100');
        }
        return this.safeTicker ({
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'open': open,
            'high': high,
            'low': low,
            'close': this.safeString (ticker, 'lastPrice'),
            'bid': bid,
            'bidVolume': bidVolume,
            'ask': ask,
            'askVolume': askVolume,
            'vwap': undefined,
            'previousClose': prevClose,
            'change': changeValue,
            'percentage': changePcnt,
            'average': undefined,
            'baseVolume': baseVolume,
            'quoteVolume': quoteVolume,
            'markPrice': markPrice,
            'indexPrice': indexPrice,
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name bydfi#fetchBidsAsks
     * @description fetch the best bid and ask prices for spot markets
     * @see https://www.bydfi.com/api-docs/spot-v3/market-data-endpoints/symbol-order-book-ticker
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    override async fetchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        let isSingularMarket = false;
        if (symbols !== undefined) {
            const length = symbols.length;
            isSingularMarket = length === 1;
            market = this.market (symbols[0]);
        }
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchBidsAsks', market, params);
        if (marketType !== 'spot') {
            throw new NotSupported (this.id + ' fetchBidsAsks() only supports spot');
        }
        const request: Dict = {};
        if (isSingularMarket) {
            request['symbol'] = this.safeString (market, 'id');
        }
        const tickers = await this.spotPublicGetTickerBookTicker (this.extend (request, query));
        if (isSingularMarket) {
            return this.parseTickers ([ tickers ], symbols);
        }
        return this.parseTickers (tickers, symbols);
    }

    /**
     * @method
     * @name bydfi#createMarketBuyOrderWithCost
     * @description place a spot market buy order by specifying the cost in the quote currency
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/new-order
     * @param {string} symbol unified market symbol
     * @param {float} cost amount to spend in the quote currency
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async createMarketBuyOrderWithCost (symbol: string, cost: number, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!this.safeBool (market, 'spot', false)) {
            throw new NotSupported (this.id + ' createMarketBuyOrderWithCost() supports spot orders only');
        }
        const req: Dict = {
            'cost': cost,
        };
        return await this.createOrder (symbol, 'market', 'buy', 0, undefined, this.extend (req, params));
    }

    /**
     * @method
     * @name bydfi#createOrder
     * @description place a spot order or a regular or trigger order for a swap
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/new-order // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/test-new-order // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/place-order // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/place-plan-order // swap
     * @param {string} symbol unified market symbol
     * @param {string} type order type, either limit or market
     * @param {string} side order side, either buy or sell
     * @param {float} amount order amount, in contracts for swaps
     * @param {float} [price] order price, also required for regular swap market orders
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {boolean} [params.test] use the test order endpoint for spot orders
     * @param {string} [params.clientOrderId] client order ID
     * @param {float} [params.cost] cost of a spot market buy order in the quote currency
     * @param {string} [params.timeInForce] time in force, such as IOC or FOK
     * @param {boolean} [params.postOnly] place a post-only order
     * @param {int} [params.leverage] leverage for a swap order, defaults to the current account leverage
     * @param {string} [params.marginMode] isolated or cross
     * @param {boolean} [params.hedged] true for hedge mode, false for one-way mode
     * @param {int} [params.positionMode] 1 for hedge mode, 2 for one-way mode
     * @param {boolean} [params.reduceOnly] use a close direction in hedge mode or a reduce-only buy/sell in one-way mode
     * @param {float} [params.triggerPrice] trigger price for a swap order
     * @param {string} [params.triggerDirection] trigger direction, either ascending or descending
     * @param {int} [params.triggerType] numeric trigger direction
     * @param {string} [params.triggerPriceType] trigger price source, either last, mark or index
     * @param {int} [params.executeCycle] validity period code for a trigger order
     * @returns {object} [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const test = this.safeBool (params, 'test', false);
        const query = this.omit (params, 'test');
        if (market['spot']) {
            const spotRequest = this.createSpotOrderRequest (market, type, side, amount, price, query);
            if (test) {
                const testOrder: Dict = await this.spotPrivatePostOrderTest (spotRequest);
                return this.parseOrder (testOrder, market);
            }
            const spotOrder: Dict = await this.spotPrivatePostOrder (spotRequest);
            return this.parseOrder (spotOrder, market);
        }
        if (test) {
            throw new NotSupported (this.id + ' createOrder() test is only available for spot');
        }
        let swapQuery = query;
        const reduceOnly = this.safeBool (query, 'reduceOnly', false);
        if (!reduceOnly && (this.safeInteger (query, 'leverage') === undefined)) {
            // isolated orders that open a position require leverage, cross orders use the account setting
            const [ marginMode, marginParams ] = this.handleMarginModeAndParams ('createOrder', query);
            const openType = this.safeInteger (marginParams, 'openType', 2);
            const isolated = (marginMode === 'isolated') || ((marginMode === undefined) && (openType === 1));
            if (isolated) {
                const leverageInfo = await this.fetchLeverage (symbol);
                const leverageKey = (side === 'buy') ? 'longLeverage' : 'shortLeverage';
                swapQuery = this.extend (query, { 'leverage': this.safeInteger (leverageInfo, leverageKey) });
            }
        }
        swapQuery = await this.swapPositionModeParams (swapQuery);
        const swapPrice = await this.swapMarketOrderPrice (market, type, price, swapQuery);
        const request = this.createSwapOrderRequest (market, type, side, amount, swapPrice, swapQuery);
        const trigger = this.safeString (request, 'triggerPrice');
        if (trigger !== undefined) {
            const planResponse = await this.contractPrivatePostPlanorderPlaceV2 (request);
            return this.safeOrder ({
                'info': planResponse,
                'id': this.safeString (planResponse, 'data'),
                'symbol': symbol,
                'type': type,
                'side': side,
                'amount': amount,
                'price': price,
                'triggerPrice': this.parseNumber (trigger),
            }, market);
        }
        const response = await this.contractPrivatePostOrderCreate (request);
        const data = this.safeDict (response, 'data');
        const timestamp = this.safeInteger (data, 'ts');
        // market orders carry a reference price that is not the execution price
        let orderPrice: Num = price;
        if (type !== 'market') {
            orderPrice = this.safeNumber (request, 'price');
        }
        return this.safeOrder ({
            'info': data,
            'id': this.safeString (data, 'orderId'),
            'clientOrderId': this.safeString (request, 'externalOid'),
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'type': type,
            'side': side,
            'price': orderPrice,
            'amount': this.safeNumber (request, 'vol'),
        }, market);
    }

    /**
     * @ignore
     */
    parseSwapHedged (response: Dict): boolean {
        const positionMode = this.safeInteger (response, 'data');
        if ((positionMode !== 1) && (positionMode !== 2)) {
            throw new ExchangeError (this.id + ' fetchPositionMode() returned an unknown position mode');
        }
        return positionMode === 1;
    }

    /**
     * @ignore
     * @description adds the account position mode to swap order params when the caller did not set it
     */
    async swapPositionModeParams (params: Dict = {}): Promise<Dict> {
        if ((this.safeBool (params, 'hedged') !== undefined) || (this.safeInteger (params, 'positionMode') !== undefined)) {
            return params;
        }
        let hedged = this.safeBool (this.options, 'hedged');
        if (hedged === undefined) {
            // The account mode can change outside this client, even without a private WS subscription.
            const response = await this.contractPrivateGetPositionPositionMode ();
            hedged = this.parseSwapHedged (response);
        }
        return this.extend (params, { 'hedged': hedged });
    }

    /**
     * @ignore
     * @description returns a reference price for swap market orders, the exchange requires a price on every regular order
     */
    async swapMarketOrderPrice (market: Market, type: Str, price: Num, params: Dict = {}): Promise<Num> {
        if ((type !== 'market') || (price !== undefined) || (this.safeNumber2 (params, 'triggerPrice', 'stopPrice') !== undefined)) {
            return price;
        }
        const ticker = await this.fetchTicker (this.safeString (market, 'symbol', ''));
        const last = this.safeNumber (ticker, 'last');
        if (last === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder() could not fetch a reference price, pass price for swap market orders');
        }
        return last;
    }

    createSpotOrderRequest (market: MarketInterface, type: Str, side: Str, amount: Num, price: Num = undefined, params: Dict = {}): Dict {
        const symbol = this.safeString (market, 'symbol', '');
        if (this.safeString2 (params, 'triggerPrice', 'stopPrice') !== undefined) {
            throw new NotSupported (this.id + ' createOrder() trigger orders are only available for swaps');
        }
        if ((type === undefined) || (side === undefined)) {
            throw new ArgumentsRequired (this.id + ' createOrder() requires a type and a side argument');
        }
        const orderSide = side.toUpperCase ();
        const request: Dict = {
            'symbol': market['id'],
            'side': orderSide,
            'type': type.toUpperCase (),
        };
        if ((type === 'market') && (side === 'buy')) {
            const cost = this.safeNumber2 (params, 'cost', 'quoteOrderQty');
            if (cost !== undefined) {
                request['quoteOrderQty'] = this.costToPrecision (symbol, cost);
            } else {
                if (price === undefined) {
                    request['quantity'] = this.amountToPrecision (symbol, amount);
                } else {
                    const amountString = this.numberToString (amount);
                    const priceString = this.numberToString (price);
                    const quoteAmount = Precise.stringMul (amountString, priceString);
                    request['quoteOrderQty'] = this.costToPrecision (symbol, quoteAmount);
                }
            }
        } else {
            request['quantity'] = this.amountToPrecision (symbol, amount);
        }
        if (type !== 'market') {
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price argument for ' + type + ' orders');
            }
            request['price'] = this.priceToPrecision (symbol, price);
        }
        const paramsWithoutCost = this.omit (params, [ 'cost', 'quoteOrderQty' ]);
        const clientOrderId = this.safeString (paramsWithoutCost, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['newClientOrderId'] = clientOrderId;
        }
        // the order type comes from the type argument, a type in params would override it
        const paramsWithoutClientOrderId: Dict = this.omit (paramsWithoutCost, [ 'type', 'clientOrderId' ]);
        const [ postOnly, paramsPostOnly ] = this.handlePostOnly (type === 'market', type === 'LIMIT_MAKER', paramsWithoutClientOrderId);
        if (postOnly) {
            request['type'] = 'LIMIT_MAKER';
        }
        const tif = this.safeStringUpper (paramsPostOnly, 'timeInForce');
        const paramsWithoutTif: Dict = (tif !== undefined) ? this.omit (paramsPostOnly, 'timeInForce') : paramsPostOnly;
        if (tif !== undefined) {
            if (tif === 'IOC') {
                request['type'] = 'IMMEDIATE_OR_CANCEL';
            } else if (tif === 'FOK') {
                request['type'] = 'FILL_OR_KILL';
            }
        }
        const orderTypes = this.safeList (market['info'], 'orderTypes');
        if ((orderTypes !== undefined) && !this.inArray (request['type'], orderTypes)) {
            throw new InvalidOrder (this.id + ' createOrder() unsupported order type for ' + symbol);
        }
        return this.extend (request, paramsWithoutTif);
    }

    createSwapOrderRequest (market: MarketInterface, type: Str, side: Str, amount: Num, price: Num, params: Dict): Dict {
        const [ marginMode, marginParams ] = this.handleMarginModeAndParams ('createOrder', params);
        const symbol = this.safeString (market, 'symbol', '');
        let openType = this.safeInteger (params, 'openType', 2);
        if (marginMode !== undefined) {
            if (marginMode === 'cross') {
                openType = 2;
            } else if (marginMode === 'isolated') {
                openType = 1;
            } else {
                throw new ArgumentsRequired (this.id + ' createSwapOrder() marginMode parameter should be either "cross" or "isolated"');
            }
        }
        const [ postOnly, query ] = this.handlePostOnly (type === 'market', false, marginParams);
        const tif = this.safeStringUpper (query, 'timeInForce');
        let orderType = 1;
        if (type === 'market') {
            orderType = 5;
        } else if (postOnly) {
            orderType = 2;
        } else if (tif === 'IOC') {
            orderType = 3;
        } else if (tif === 'FOK') {
            orderType = 4;
        } else if (type !== 'limit') {
            throw new InvalidOrder (this.id + ' createOrder() requires limit or market for swaps');
        }
        const hedged = this.safeBool (query, 'hedged', true);
        const defaultMode = hedged ? 1 : 2;
        const positionMode = this.safeInteger (query, 'positionMode', defaultMode);
        if ((positionMode !== 1) && (positionMode !== 2)) {
            throw new BadRequest (this.id + ' positionMode must be 1 (hedge) or 2 (one-way)');
        }
        const reduceOnly = this.safeBool (query, 'reduceOnly', false);
        const triggerPrice = this.safeNumber2 (query, 'triggerPrice', 'stopPrice');
        const request: Dict = {
            'symbol': market['id'],
            'vol': this.parseNumber (this.amountToPrecision (symbol, amount)),
            'openType': openType,
            'positionMode': positionMode,
        };
        // Only hedge mode encodes closing a position in the direction itself.
        const hedgeClose = (positionMode === 1) && reduceOnly;
        if (side === 'buy') {
            request['side'] = hedgeClose ? 2 : 1;
        } else {
            request['side'] = hedgeClose ? 4 : 3;
        }
        if (positionMode === 2) {
            request['reduceOnly'] = reduceOnly;
        }
        if ((type !== 'market') || (triggerPrice === undefined)) {
            const orderPrice = this.numberToString (price);
            if (orderPrice === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires price for regular swaps and limit trigger orders');
            }
            request['price'] = this.parseNumber (this.priceToPrecision (symbol, orderPrice));
        }
        if (triggerPrice === undefined) {
            request['type'] = orderType;
            const clientOrderId = this.safeString2 (query, 'clientOrderId', 'externalOid');
            if (clientOrderId !== undefined) {
                if (this.safeInteger (query, 'bboTypeNum', 0) !== 0) {
                    throw new InvalidOrder (this.id + ' createOrder() BBO does not support externalOid');
                }
                request['externalOid'] = clientOrderId;
            }
        } else {
            if (this.safeString2 (query, 'clientOrderId', 'externalOid') !== undefined) {
                throw new NotSupported (this.id + ' createOrder() trigger orders do not support clientOrderId');
            }
            request['orderType'] = orderType;
            request['triggerPrice'] = this.parseNumber (this.priceToPrecision (symbol, triggerPrice));
            const direction = this.safeString (query, 'triggerDirection');
            const rawTriggerType = this.safeString (query, 'triggerType');
            if ((direction !== undefined) && (direction !== 'ascending') && (direction !== 'descending')) {
                throw new BadRequest (this.id + ' createOrder() triggerDirection must be ascending or descending');
            }
            if ((rawTriggerType !== undefined) && (rawTriggerType !== '1') && (rawTriggerType !== '2')) {
                throw new BadRequest (this.id + ' createOrder() triggerType must be 1 (ascending) or 2 (descending)');
            }
            if ((rawTriggerType === undefined) && (direction === undefined)) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires triggerDirection (ascending or descending) or triggerType');
            }
            const ascending = (direction === 'ascending') || ((direction === undefined) && (rawTriggerType === '1'));
            if ((direction !== undefined) && (rawTriggerType !== undefined)) {
                const matches = (ascending && (rawTriggerType === '1')) || (!ascending && (rawTriggerType === '2'));
                if (!matches) {
                    throw new BadRequest (this.id + ' createOrder() triggerDirection and triggerType do not match');
                }
            }
            request['triggerType'] = ascending ? 1 : 2;
            request['executeCycle'] = this.safeInteger (query, 'executeCycle', 1);
            const trends: Dict = { 'last': 1, 'mark': 2, 'index': 3 };
            const triggerPriceType = this.safeString (query, 'triggerPriceType', 'last');
            const trend = this.safeInteger (trends, triggerPriceType);
            if (trend === undefined) {
                throw new BadRequest (this.id + ' createOrder() triggerPriceType must be last, mark or index');
            }
            request['trend'] = trend;
        }
        // openType is already resolved from marginMode or params
        const rest = this.omit (query, [ 'hedged', 'reduceOnly', 'timeInForce', 'clientOrderId', 'triggerPrice', 'stopPrice', 'triggerDirection', 'triggerType', 'triggerPriceType', 'openType' ]);
        return this.extend (request, rest);
    }

    /**
     * @method
     * @name bydfi#createOrders
     * @description place a batch of spot orders for one symbol or regular swap orders and return the result for each order
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/batch-orders // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/batch-place-order // swap
     * @param {object[]} orders list of orders with symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async createOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const ordersRequests: Dict[] = [];
        let batchHedged: Bool = undefined;
        let spot: boolean = false;
        let symbol: Str = undefined;
        const orderCount = orders.length;
        for (let i = 0; i < orderCount; i++) {
            const rawOrder = this.safeDict (orders, i);
            const marketId = this.safeString (rawOrder, 'symbol');
            const market = this.market (marketId);
            if (i === 0) {
                symbol = marketId;
                spot = this.safeBool (market, 'spot', false);
                const maxOrders = spot ? 20 : 50;
                if (orderCount > maxOrders) {
                    throw new InvalidOrder (this.id + ' createOrders() accepts up to ' + maxOrders.toString () + ' orders');
                }
            }
            if ((spot && (marketId !== symbol)) || (!spot && this.safeBool (market, 'spot', false))) {
                throw new BadRequest (this.id + ' createOrders() requires one spot symbol or all swaps');
            }
            const type = this.safeString (rawOrder, 'type');
            const side = this.safeString (rawOrder, 'side');
            const amount = this.safeNumber (rawOrder, 'amount');
            const price = this.safeNumber (rawOrder, 'price');
            const orderParams = this.extend (params, this.safeDict (rawOrder, 'params', {}));
            if (this.safeBool (orderParams, 'test', false) || (this.safeNumber2 (orderParams, 'triggerPrice', 'stopPrice') !== undefined)) {
                throw new NotSupported (this.id + ' createOrders() does not support test or trigger orders');
            }
            if (spot) {
                ordersRequests.push (this.createSpotOrderRequest (market, type, side, amount, price, orderParams));
            } else {
                let swapParams = orderParams;
                if ((this.safeBool (orderParams, 'hedged') === undefined) && (this.safeInteger (orderParams, 'positionMode') === undefined)) {
                    if (batchHedged === undefined) {
                        const mode = await this.swapPositionModeParams ();
                        batchHedged = this.safeBool (mode, 'hedged');
                    }
                    swapParams = this.extend (orderParams, { 'hedged': batchHedged });
                }
                const swapPrice = await this.swapMarketOrderPrice (market, type, price, swapParams);
                const orderRequest: Dict = this.createSwapOrderRequest (market, type, side, amount, swapPrice, swapParams);
                orderRequest['stpMode'] = this.safeInteger (orderParams, 'stpMode', 0);
                ordersRequests.push (orderRequest);
            }
        }
        // eslint-disable-next-line ccxt-safe/one-shape -- Both endpoints return the same order list after unwrapping the swap response.
        let results: List;
        if (spot) {
            const spotRequest: Dict = { 'batchOrders': this.json (ordersRequests) };
            results = await this.spotPrivatePostBatchOrders (spotRequest);
        } else {
            const response = await this.contractPrivatePostOrderSubmitBatch (ordersRequests);
            results = this.safeList (response, 'data', []);
        }
        const parsed: Order[] = [];
        for (let i = 0; i < results.length; i++) {
            const request = this.safeDict (ordersRequests, i);
            const market = this.market (this.safeString (request, 'symbol'));
            const order = this.safeDict (results, i, {});
            parsed.push (this.parseOrder (order, market));
        }
        return parsed;
    }

    /**
     * @method
     * @name bydfi#editOrder
     * @description change the price and number of contracts of a swap limit order
     * @see https://www.bydfi.com/api-docs/futures/trade/modify-order-price-quantity
     * @param {string} id order ID
     * @param {string} symbol unified market symbol
     * @param {string} type order type, either limit or market
     * @param {string} side order side, either buy or sell
     * @param {float} [amount] order amount, in contracts for swaps
     * @param {float} [price] new order price
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        if (market['spot'] || (type !== 'limit')) {
            throw new NotSupported (this.id + ' editOrder() only supports swap limit orders');
        }
        if ((amount === undefined) || (price === undefined)) {
            throw new ArgumentsRequired (this.id + ' editOrder() requires both amount and price arguments');
        }
        const request: Dict = {
            'orderId': id,
            'price': this.parseNumber (this.priceToPrecision (symbol, price)),
            'vol': this.parseNumber (this.amountToPrecision (symbol, amount)),
        };
        const response = await this.contractPrivatePostOrderChangeLimitOrder (this.extend (request, params));
        return this.safeOrder ({
            'info': response,
            'id': this.safeString (response, 'data'),
            'symbol': symbol,
            'type': type,
            'side': side,
            'amount': amount,
            'price': price,
        }, market);
    }

    /**
     * @method
     * @name bydfi#fetchOrder
     * @description fetch an order by its order ID or client order ID
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/query-order // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-order-by-external-id // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/get-order-information-by-order-id // swap
     * @param {string} id order ID
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.clientOrderId] client order ID
     * @returns {object} [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOrder() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const clientOrderId = this.safeString2 (params, 'clientOrderId', 'externalOid');
        const query = this.omit (params, [ 'clientOrderId', 'externalOid' ]);
        let data: Dict = {};
        if (market['spot']) {
            if (clientOrderId !== undefined) {
                request['origClientOrderId'] = clientOrderId;
            } else {
                request['orderId'] = id;
            }
            const spotOrder: Dict = await this.spotPrivateGetOrder (this.extend (request, query));
            return this.parseOrder (spotOrder, market);
        } else if (clientOrderId !== undefined) {
            request['external_oid'] = clientOrderId;
            const response = await this.contractPrivateGetOrderExternalSymbolExternalOid (this.extend (request, query));
            data = this.safeDict (response, 'data', {});
        } else {
            const response = await this.contractPrivateGetOrderGetOrderId (this.extend ({ 'orderId': id }, query));
            data = this.safeDict (response, 'data', {});
        }
        return this.parseOrder (data, market);
    }

    /**
     * @method
     * @name bydfi#fetchOrders
     * @description fetch order history or swap trigger orders
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/all-orders // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-all-historical-orders // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/get-plan-order-list // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {int} [params.until] latest timestamp in milliseconds
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async fetchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = this.safeString (market, 'id');
        }
        const until = this.safeInteger (params, 'until');
        const trigger = this.safeBool2 (params, 'trigger', 'stop', false);
        const paramsOmitted = this.omit (params, [ 'until', 'trigger', 'stop' ]);
        // trigger orders only exist for swaps
        const defaultType = trigger ? 'swap' : undefined;
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchOrders', market, paramsOmitted, defaultType);
        if ((marketType === 'spot') && trigger) {
            throw new NotSupported (this.id + ' fetchOrders() trigger orders are only available for swaps');
        }
        if ((symbol === undefined) && !trigger) {
            throw new ArgumentsRequired (this.id + ' fetchOrders() requires a symbol');
        }
        let orders: Dict[] = [];
        if (marketType === 'spot') {
            if (since !== undefined) {
                request['startTime'] = since;
            }
            if (until !== undefined) {
                request['endTime'] = until;
            }
            if (limit !== undefined) {
                request['limit'] = limit;
            }
            const rows = await this.spotPrivateGetAllOrders (this.extend (request, query));
            orders = rows;
        } else {
            request['page_num'] = 1;
            request['page_size'] = (limit === undefined) ? 20 : limit;
            if (since !== undefined) {
                request['start_time'] = since;
            }
            if (until !== undefined) {
                request['end_time'] = until;
            }
            if (trigger) {
                const end = this.safeInteger (query, 'end_time', this.safeInteger (request, 'end_time', this.milliseconds ()));
                request['end_time'] = end;
                if (since === undefined) {
                    request['start_time'] = end - this.safeInteger (this.options, 'maxTimeTillEnd', 0);
                }
                const response = await this.contractPrivateGetPlanorderListOrders (this.extend (request, query));
                orders = this.safeList (response, 'data', []);
            } else {
                request['states'] = '1,2,3,4,5';
                const response = await this.contractPrivateGetOrderListHistoryOrders (this.extend (request, query));
                orders = this.safeList (response, 'data', []);
            }
        }
        return this.parseOrders (orders, market, since, limit);
    }

    /**
     * @method
     * @name bydfi#fetchOrdersByIds
     * @description fetch swap orders by their IDs
     * @see https://www.bydfi.com/api-docs/futures/trade/batch-query-orders-by-order-id
     * @param {string[]} ids list of order IDs
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    async fetchOrdersByIds (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchOrdersByIds', market, params);
        if (marketType === 'spot') {
            throw new NotSupported (this.id + ' fetchOrdersByIds() is not supported for ' + marketType);
        } else {
            request['order_ids'] = ids.join (',');
            const response = await this.contractPrivateGetOrderBatchQuery (this.extend (request, query));
            return this.parseOrders (this.safeList (response, 'data', []), market);
        }
    }

    /**
     * @method
     * @name bydfi#fetchOpenOrders
     * @description fetch open orders, filtering swap orders by symbol after paginating account orders
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/current-open-orders // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-current-orders // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/get-plan-order-list // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const market = (symbol !== undefined) ? this.market (symbol) : undefined;
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchOpenOrders', market, params);
        const request: Dict = {};
        let orders: Dict[] = [];
        if (marketType === 'spot') {
            if (symbol !== undefined) {
                request['symbol'] = this.safeString (market, 'id');
            }
            const result = await this.spotPrivateGetOpenOrders (this.extend (request, query));
            orders = result;
        } else if (this.safeBool2 (query, 'trigger', 'stop', false)) {
            request['states'] = '1';
            return await this.fetchOrders (symbol, since, limit, this.extend (request, params));
        } else {
            if (symbol !== undefined) {
                request['symbol'] = this.safeString (market, 'id');
            }
            request['page_num'] = 1;
            request['page_size'] = (limit === undefined) ? 20 : limit;
            const response = await this.contractPrivateGetOrderListOpenOrders (this.extend (request, query));
            orders = this.safeList (response, 'data', []);
        }
        return this.parseOrders (orders, market, since, limit);
    }

    /**
     * @method
     * @name bydfi#fetchClosedOrders
     * @description fetch closed orders
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/all-orders // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-all-historical-orders // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/get-plan-order-list // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {int} [params.until] latest timestamp in milliseconds
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async fetchClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByState ('closed', symbol, since, limit, params);
    }

    /**
     * @method
     * @name bydfi#fetchCanceledOrders
     * @description fetch canceled orders
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/all-orders // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-all-historical-orders // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/get-plan-order-list // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {int} [params.until] latest timestamp in milliseconds
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async fetchCanceledOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByState ('canceled', symbol, since, limit, params);
    }

    /**
     * @ignore
     */
    async fetchOrdersByState (state: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ marketType ] = this.handleMarketTypeAndParams ('fetchOrdersByState', market, params);
        if (marketType === 'spot') {
            // the exchange cannot filter spot orders by status, fetch a full page and filter it locally
            const fetchLimit = this.safeInteger (this.options, 'fetchOrdersByStateLimit', 1000);
            const orders = await this.fetchOrders (symbol, since, fetchLimit, params);
            const filtered = this.filterBy (orders, 'status', state);
            return this.filterBySinceLimit (filtered, since, limit, 'timestamp', since === undefined) as Order[];
        }
        const trigger = this.safeBool2 (params, 'trigger', 'stop', false);
        const canceled = trigger ? '2' : '4';
        const states = (state === 'closed') ? '3' : canceled;
        return await this.fetchOrders (symbol, since, limit, this.extend (params, { 'states': states }));
    }

    /**
     * @method
     * @name bydfi#cancelOrder
     * @description cancel an order
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/cancel-order // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-orders // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-by-external-order-id // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-planned-orders // swap
     * @param {string} id order ID
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {string} [params.clientOrderId] client order ID
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object} [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = (symbol !== undefined) ? this.market (symbol) : undefined;
        const [ marketType, query ] = this.handleMarketTypeAndParams ('cancelOrder', market, params);
        const clientOrderId = this.safeString2 (query, 'clientOrderId', 'externalOid');
        if (marketType === 'spot') {
            if (symbol === undefined) {
                throw new ArgumentsRequired (this.id + ' cancelOrder() requires a spot symbol');
            }
            const request: Dict = { 'symbol': this.safeString (market, 'id') };
            if (clientOrderId !== undefined) {
                request['origClientOrderId'] = clientOrderId;
            } else {
                request['orderId'] = id;
            }
            const rest = this.omit (query, [ 'clientOrderId', 'externalOid' ]);
            const response: Dict = await this.spotPrivateDeleteOrder (this.extend (request, rest));
            // the response describes the order as it was before the cancellation, a successful response means it is canceled
            return this.parseOrder (this.extend (response, { 'status': 'CANCELED' }), market);
        }
        let data: Dict = {};
        if (clientOrderId !== undefined) {
            const request: Dict = { 'symbol': this.safeString (market, 'id'), 'externalOid': clientOrderId };
            const response = await this.contractPrivatePostOrderCancelWithExternal (request);
            data = this.safeDict (response, 'data', {});
        } else {
            const orders = await this.cancelOrders ([ id ], symbol, params);
            const order = this.safeDict (orders, 0);
            data = this.safeDict (order, 'info', {});
        }
        const error = this.safeString (data, 'errorCode', '0');
        if (error !== '0') {
            const feedback = this.id + ' ' + this.json (data);
            this.throwExactlyMatchedException (this.exceptions['exact'], error, feedback);
            throw new ExchangeError (feedback);
        }
        return this.safeOrder ({
            'info': data,
            'id': this.safeString (data, 'orderId', id),
            'clientOrderId': clientOrderId,
            'symbol': symbol,
            'status': 'canceled',
        }, market);
    }

    /**
     * @method
     * @name bydfi#cancelOrders
     * @description cancel multiple swap orders
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-orders // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-planned-orders // swap
     * @param {string[]} ids list of order IDs
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async cancelOrders (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = (symbol !== undefined) ? this.market (symbol) : undefined;
        const [ marketType ] = this.handleMarketTypeAndParams ('cancelOrders', market, params);
        if (marketType === 'spot') {
            throw new NotSupported (this.id + ' cancelOrders() is not supported for ' + marketType);
        } else {
            const trigger = this.safeBool2 (params, 'trigger', 'stop', false);
            let results: Dict[] = [];
            if (trigger) {
                if (symbol === undefined) {
                    throw new ArgumentsRequired (this.id + ' cancelOrders() requires a symbol for trigger orders');
                }
                for (let i = 0; i < ids.length; i++) {
                    results.push ({ 'symbol': this.safeString (market, 'id'), 'orderId': ids[i] });
                }
                const planResponse = await this.contractPrivatePostPlanorderCancel (results);
                // use the per-order results when the exchange returns them
                const planResults = this.safeList (planResponse, 'data');
                if (planResults !== undefined) {
                    results = planResults;
                }
            } else {
                const response = await this.contractPrivatePostOrderCancel (ids);
                results = this.safeList (response, 'data', []);
            }
            const orders: Order[] = [];
            for (let i = 0; i < results.length; i++) {
                const entry = results[i];
                const error = this.safeString (entry, 'errorCode', '0');
                const status = (error === '0') ? 'canceled' : undefined;
                orders.push (this.safeOrder ({
                    'info': entry,
                    'id': this.safeString (entry, 'orderId'),
                    'symbol': symbol,
                    'status': status,
                }, market));
            }
            return orders;
        }
    }

    /**
     * @method
     * @name bydfi#cancelAllOrders
     * @description cancel all orders matching the specified criteria
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/cancel-all-open-orders-on-a-symbol // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-all-orders-under-a-contract // swap
     * @see https://www.bydfi.com/api-docs/futures/trade/cancel-all-planned-orders // swap
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {boolean} [params.trigger] query or cancel swap trigger orders
     * @returns {object[]} a list of [order structure](https://docs.ccxt.com/#/?id=order-structure) objects
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const market = (symbol !== undefined) ? this.market (symbol) : undefined;
        const [ marketType, query ] = this.handleMarketTypeAndParams ('cancelAllOrders', market, params);
        const request: Dict = {};
        if (symbol !== undefined) {
            request['symbol'] = this.safeString (market, 'id');
        }
        if (marketType === 'spot') {
            if (symbol === undefined) {
                throw new ArgumentsRequired (this.id + ' cancelAllOrders() requires a spot symbol');
            }
            const orders: Dict[] = await this.spotPrivateDeleteOpenOrders (this.extend (request, query));
            const canceled: Dict[] = [];
            for (let i = 0; i < orders.length; i++) {
                // the exchange reports the status before the cancellation
                canceled.push (this.extend (orders[i], { 'status': 'CANCELED' }));
            }
            return this.parseOrders (canceled, market);
        }
        const trigger = this.safeBool2 (query, 'trigger', 'stop', false);
        const rest = this.omit (query, [ 'trigger', 'stop' ]);
        // the cancel-all endpoints only return a status, so the open orders are fetched first and returned as canceled
        const openParams: Dict = { 'type': 'swap' };
        if (trigger) {
            openParams['trigger'] = true;
        }
        const openOrders: Order[] = await this.fetchOpenOrders (symbol, undefined, 100, openParams);
        if (trigger) {
            await this.contractPrivatePostPlanorderCancelAll (this.extend (request, rest));
        } else {
            if (symbol === undefined) {
                request['symbol'] = '';
            }
            await this.contractPrivatePostOrderCancelAll (this.extend (request, rest));
        }
        const canceledOrders: Order[] = [];
        for (let i = 0; i < openOrders.length; i++) {
            const openOrder: Dict = this.safeDict (openOrders, i, {});
            canceledOrders.push (this.extend (openOrder, { 'status': 'canceled' }) as Order);
        }
        return canceledOrders;
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        const code = this.safeString2 (order, 'code', 'errorCode', '0');
        if ((code !== '0') && (this.safeString (order, 'state') === undefined)) {
            return this.safeOrder ({
                'info': order,
                'symbol': this.safeString (market, 'symbol'),
                'status': 'rejected',
                'clientOrderId': this.safeString2 (order, 'newClientOrderId', 'externalOid'),
            }, market);
        }
        const id = this.safeString2 (order, 'orderId', 'id');
        let timeInForce = this.parseOrderTimeInForce (this.safeString (order, 'timeInForce'));
        const typeRaw = this.safeString2 (order, 'type', 'orderType');
        if (timeInForce === undefined) {
            timeInForce = this.getTifFromRawOrderType (typeRaw);
        }
        const marketId = this.safeString (order, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const isContract: Bool = marketResolved['contract'];
        const sideRaw = this.safeString (order, 'side');
        const side = (isContract === true) ? this.parseContractOrderSide (sideRaw) : this.parseOrderSide (sideRaw);
        const timestamp = this.safeIntegerN (order, [ 'time', 'createTime', 'transactTime' ]);
        let fee: Fee = undefined;
        const feeCurrency = this.safeString (order, 'feeCurrency');
        if (feeCurrency !== undefined) {
            const takerFee = this.safeString (order, 'takerFee');
            const makerFee = this.safeString (order, 'makerFee');
            const feeSum = Precise.stringAdd (takerFee, makerFee);
            fee = {
                'currency': feeCurrency,
                'cost': this.parseNumber (feeSum),
            };
        }
        const state = this.safeString2 (order, 'status', 'state');
        let status = this.parseOrderStatus (state);
        if (this.safeString (order, 'triggerType') !== undefined) {
            const planStates: Dict = { '1': 'open', '2': 'canceled', '3': 'closed', '4': 'expired', '5': 'rejected' };
            status = this.safeString (planStates, state, state);
        }
        return this.safeOrder ({
            'id': id,
            'clientOrderId': this.safeString2 (order, 'clientOrderId', 'externalOid'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.safeInteger (order, 'updateTime'),
            'status': status,
            'reduceOnly': this.safeBool (order, 'reduceOnly'),
            'postOnly': timeInForce === 'PO',
            'symbol': marketResolved['symbol'],
            'type': this.parseOrderType (typeRaw),
            'timeInForce': timeInForce,
            'side': side,
            'price': this.safeNumber (order, 'price'),
            'triggerPrice': this.safeNumber2 (order, 'stopPrice', 'triggerPrice'),
            'average': this.safeNumber (order, 'dealAvgPrice'),
            'amount': this.safeNumber2 (order, 'origQty', 'vol'),
            'cost': this.safeNumber2 (order, 'cumulativeQuoteQty', 'cummulativeQuoteQty'),
            'filled': this.safeNumber2 (order, 'executedQty', 'dealVol'),
            'remaining': undefined,
            'fee': fee,
            'trades': undefined,
            'info': order,
        }, marketResolved);
    }

    parseOrderSide (status: Str): Str {
        const statuses: Dict = {
            'BUY': 'buy',
            'SELL': 'sell',
            '1': 'buy',
            '2': 'sell',
        };
        return this.safeString (statuses, status, status);
    }

    parseContractOrderSide (side: Str): Str {
        const sides: Dict = {
            '1': 'buy',
            '2': 'buy',
            '3': 'sell',
            '4': 'sell',
        };
        return this.safeString (sides, side, side);
    }

    parseOrderType (status: Str): Str {
        const statuses: Dict = {
            '1': 'limit',
            '2': 'limit',
            '3': 'limit',
            '4': 'limit',
            '5': 'market',
            'MARKET': 'market',
            'LIMIT': 'limit',
            'LIMIT_MAKER': 'limit',
            'IMMEDIATE_OR_CANCEL': 'limit',
            'FILL_OR_KILL': 'limit',
        };
        return this.safeString (statuses, status, status);
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'NEW': 'open',
            'FILLED': 'closed',
            'CANCELED': 'canceled',
            'PARTIALLY_FILLED': 'open',
            'PARTIALLY_CANCELED': 'canceled',
            '1': 'open',
            '2': 'open',
            '3': 'closed',
            '4': 'canceled',
            '5': 'rejected',
        };
        return this.safeString (statuses, (status as string), status);
    }

    parseOrderTimeInForce (status: Str): Str {
        const statuses: Dict = {
            'GTC': 'GTC',
            'FOK': 'FOK',
            'IOC': 'IOC',
        };
        return this.safeString (statuses, status, status);
    }

    getTifFromRawOrderType (orderType: Str = undefined): Str {
        const statuses: Dict = {
            '1': 'GTC',
            '2': 'PO',
            '3': 'IOC',
            '4': 'FOK',
            'LIMIT': 'GTC',
            'LIMIT_MAKER': 'PO',
            'IMMEDIATE_OR_CANCEL': 'IOC',
            'FILL_OR_KILL': 'FOK',
        };
        return this.safeString (statuses, orderType);
    }

    /**
     * @ignore
     */
    async fetchAccountHelper (type: Str, params: Dict): Promise<NullableDict> {
        if (type === 'spot') {
            return await this.spotPrivateGetAccount (params);
        } else if (type === 'swap') {
            const response = await this.contractPrivateGetAccountAssets (params);
            return {
                'balances': this.safeList (response, 'data', []),
            };
        }
        const typeName = this.safeString ({ 'type': type }, 'type', '');
        throw new NotSupported (this.id + ' does not support ' + typeName + ' accounts, use spot or swap');
    }

    /**
     * @method
     * @name bydfi#fetchAccounts
     * @description list accounts by currency
     * @see https://www.bydfi.com/api-docs/spot-v3/account/account-information // spot
     * @see https://www.bydfi.com/api-docs/futures/account/get-all-account-assets // swap
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object[]} a list of [account structure](https://docs.ccxt.com/#/?id=account-structure) objects
     */
    override async fetchAccounts (params: Dict = {}): Promise<Account[]> {
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchAccounts', undefined, params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.fetchAccountHelper (marketType, query);
        const data: Dict[] = this.safeList (response, 'balances', []);
        const result: Account[] = [];
        for (let i = 0; i < data.length; i++) {
            const account = data[i];
            const currencyId = this.safeString2 (account, 'asset', 'currency');
            const code = this.safeCurrencyCode (currencyId);
            result.push ({
                'id': this.safeString (account, 'id'),
                'type': marketType,
                'code': code,
                'info': account,
            });
        }
        return result;
    }

    /**
     * @method
     * @name bydfi#fetchTradingFee
     * @description fetch the trading fees for a spot symbol
     * @see https://www.bydfi.com/api-docs/spot-v3/account/query-symbol-commission
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} TradingFeeInterface
     */
    override async fetchTradingFee (symbol: string, params: Dict = {}): Promise<TradingFeeInterface> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!this.safeBool (market, 'spot', false)) {
            throw new NotSupported (this.id + ' fetchTradingFee() supports spot markets only');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.spotPrivateGetTradeFee (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        return {
            'info': data,
            'symbol': symbol,
            'maker': this.safeNumber (data, 'makerCommission'),
            'taker': this.safeNumber (data, 'takerCommission'),
            'percentage': undefined,
            'tierBased': undefined,
        };
    }

    /**
     * @method
     * @name bydfi#fetchBalance
     * @description fetch spot or swap account balances
     * @see https://www.bydfi.com/api-docs/spot-v3/account/account-information // spot
     * @see https://www.bydfi.com/api-docs/futures/account/get-all-account-assets // swap
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object} [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        await this.loadMarkets ();
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchBalance', undefined, params);
        const response = await this.fetchAccountHelper (marketType, query);
        const wallet = this.safeList (response, 'balances', []);
        const result: Dict = { 'info': response };
        for (let i = 0; i < wallet.length; i++) {
            const entry = wallet[i];
            const currencyId = this.safeString2 (entry, 'currency', 'asset');
            const code = this.safeCurrencyCode (currencyId);
            const account: Dict = this.account ();
            if (marketType === 'swap') {
                account['free'] = this.safeString (entry, 'availableBalance');
                account['total'] = this.safeString (entry, 'equity');
                account['debt'] = this.safeString (entry, 'debtAmount');
            } else {
                account['free'] = this.safeString (entry, 'free');
                account['used'] = this.safeString (entry, 'locked');
            }
            result[(code as string)] = account;
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name bydfi#fetchMyTrades
     * @description fetch trades for the current account
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/account-trade-list // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-historical-order-deal-details // swap
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {int} [params.until] latest timestamp in milliseconds
     * @returns {object[]} a list of [trade structure](https://docs.ccxt.com/#/?id=trade-structure) objects
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchMyTrades', market, params);
        const request: Dict = {
            'symbol': market['id'],
        };
        let trades: List = [];
        if (marketType === 'spot') {
            if (since !== undefined) {
                request['startTime'] = since;
            }
            if (limit !== undefined) {
                request['limit'] = limit;
            }
            const until = this.safeInteger (paramsMarketType, 'until');
            if (until !== undefined) {
                request['endTime'] = until;
            }
            const paramsUntil: Dict = (until !== undefined) ? this.omit (paramsMarketType, 'until') : paramsMarketType;
            const rows = await this.spotPrivateGetMyTrades (this.extend (request, paramsUntil));
            trades = rows;
        } else {
            if (since !== undefined) {
                request['start_time'] = since;
            }
            const until = this.safeInteger (paramsMarketType, 'until');
            if (until !== undefined) {
                request['end_time'] = until;
            }
            request['page_num'] = 1;
            request['page_size'] = (limit === undefined) ? 20 : limit;
            const query = this.omit (paramsMarketType, 'until');
            const response = await this.contractPrivateGetOrderListOrderDealsV3 (this.extend (request, query));
            const page = this.safeDict (response, 'data', {});
            trades = this.safeList (page, 'resultList', this.safeList (response, 'data', []));
        }
        return this.parseTrades (trades, market, since, limit);
    }

    /**
     * @method
     * @name bydfi#fetchOrderTrades
     * @description fetch trades for a specific order
     * @see https://www.bydfi.com/api-docs/spot-v3/trade/account-trade-list // spot
     * @see https://www.bydfi.com/api-docs/futures/trade/get-trade-records-by-order-id // swap
     * @param {string} id order ID
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [trade structure](https://docs.ccxt.com/#/?id=trade-structure) objects
     */
    override async fetchOrderTrades (id: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ marketType, query ] = this.handleMarketTypeAndParams ('fetchOrderTrades', market, params);
        let trades: List = [];
        if (marketType === 'spot') {
            if (symbol === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchOrderTrades() requires a symbol argument');
            }
            request['symbol'] = this.safeString (market, 'id');
            request['orderId'] = id;
            const result = await this.spotPrivateGetMyTrades (this.extend (request, query));
            trades = result;
        } else {
            request['orderId'] = id;
            const response = await this.contractPrivateGetOrderDealDetailsOrderId (this.extend (request, query));
            trades = this.safeList (response, 'data', []);
        }
        return this.parseTrades (trades, market, since, limit, query);
    }

    /**
     * @ignore
     */
    async modifyMarginHelper (symbol: string, amount: Num, addOrReduce: Str, params: Dict = {}): Promise<MarginModification> {
        const positionId = this.safeInteger (params, 'positionId');
        if (positionId === undefined) {
            throw new ArgumentsRequired (this.id + ' modifyMarginHelper() requires a positionId parameter');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {
            'positionId': positionId,
            'amount': amount,
            'type': addOrReduce,
        };
        const response = await this.contractPrivatePostPositionChangeMargin (this.extend (request, params));
        return response as MarginModification;
    }

    /**
     * @method
     * @name bydfi#reduceMargin
     * @description remove margin from a position
     * @see https://www.bydfi.com/api-docs/futures/account/modify-position-margin
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of the asset
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.positionId] position ID
     * @returns {object} MarginModification
     */
    override async reduceMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'SUB', params);
    }

    /**
     * @method
     * @name bydfi#addMargin
     * @description add margin to a position
     * @see https://www.bydfi.com/api-docs/futures/account/modify-position-margin
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of the asset
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.positionId] position ID
     * @returns {object} MarginModification
     */
    override async addMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'ADD', params);
    }

    /**
     * @method
     * @name bydfi#setLeverage
     * @description set leverage for a swap market
     * @see https://www.bydfi.com/api-docs/futures/account/modify-leverage
     * @param {int} leverage leverage multiplier
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.positionId] position ID
     * @param {int} [params.openType] margin mode, 1 for isolated or 2 for cross
     * @param {int} [params.positionType] position side, 1 for long or 2 for short
     * @returns {object} response from BYDFi
     */
    override async setLeverage (leverage: int, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {
            'leverage': leverage,
        };
        const positionId = this.safeInteger (params, 'positionId');
        if (positionId === undefined) {
            const openType = this.safeNumber (params, 'openType');
            const positionType = this.safeNumber (params, 'positionType');
            let market: Market = undefined;
            if (symbol !== undefined) {
                market = this.market (symbol);
                if (!this.safeBool (market, 'swap', false)) {
                    throw new BadSymbol (this.id + ' setLeverage() only supports swap markets');
                }
            }
            if ((openType === undefined) || (positionType === undefined) || (market === undefined)) {
                throw new ArgumentsRequired (this.id + ' setLeverage() requires a positionId parameter or a symbol argument with openType and positionType parameters, use openType 1 or 2 for isolated or cross margin respectively, use positionType 1 or 2 for long or short positions');
            } else {
                request['openType'] = openType;
                request['symbol'] = this.safeString (market, 'id');
                request['positionType'] = positionType;
            }
        } else {
            request['positionId'] = positionId;
        }
        return await this.contractPrivatePostPositionChangeLeverage (this.extend (request, params));
    }

    /**
     * @method
     * @name bydfi#fetchFundingHistory
     * @description fetch funding payments for the account
     * @see https://www.bydfi.com/api-docs/futures/account/get-funding-fee-details
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of FundingHistory objects
     */
    override async fetchFundingHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingHistory[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        const request: Dict = {
        };
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = this.safeString (market, 'id');
        }
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        const response = await this.contractPrivateGetPositionFundingRecords (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const resultList: Dict[] = this.safeList (data, 'resultList', []);
        const result: Dict[] = [];
        for (let i = 0; i < resultList.length; i++) {
            const entry = resultList[i];
            const timestamp = this.safeInteger (entry, 'settleTime');
            const entryMarket = this.safeMarket (this.safeString (entry, 'symbol'), market, undefined, 'swap');
            result.push ({
                'info': entry,
                'symbol': this.safeString (entryMarket, 'symbol'),
                'code': this.safeString (entryMarket, 'settle'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'id': this.safeString (entry, 'id'),
                'amount': this.safeNumber (entry, 'funding'),
            });
        }
        // the endpoint has no time filter, since is applied to the returned page
        const sorted = this.sortBy (result, 'timestamp');
        return this.filterBySinceLimit (sorted, since, limit, 'timestamp', true) as FundingHistory[];
    }

    override parseFundingRate (contract: NullableDict, market: Market = undefined): FundingRate {
        const nextFundingRate = this.safeNumber2 (contract, 'fundingRate', 'rate');
        const nextFundingTimestamp = this.safeInteger (contract, 'nextSettleTime');
        const marketId = this.safeString (contract, 'symbol');
        const symbol = this.safeSymbol (marketId, market, undefined, 'contract');
        const timestamp = this.safeInteger (contract, 'timestamp');
        const interval = this.safeString (contract, 'collectCycle');
        let intervalString: Str = undefined;
        if (interval !== undefined) {
            intervalString = interval + 'h';
        }
        return {
            'info': contract,
            'symbol': symbol,
            'markPrice': undefined,
            'indexPrice': undefined,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'fundingRate': nextFundingRate,
            'fundingTimestamp': nextFundingTimestamp,
            'fundingDatetime': this.iso8601 (nextFundingTimestamp),
            'nextFundingRate': undefined,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': intervalString,
        } as FundingRate;
    }

    /**
     * @method
     * @name bydfi#fetchFundingInterval
     * @description fetch funding intervals for swap markets
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-funding-rate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [funding-rate structure](https://docs.ccxt.com/#/?id=funding-rate-structure)
     */
    override async fetchFundingInterval (symbol: string, params: Dict = {}): Promise<FundingRate> {
        return await this.fetchFundingRate (symbol, params);
    }

    /**
     * @method
     * @name bydfi#fetchFundingRate
     * @description fetch funding rates for swap markets
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-funding-rate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [funding-rate structure](https://docs.ccxt.com/#/?id=funding-rate-structure)
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!this.safeBool (market, 'swap', false)) {
            throw new BadSymbol (this.id + ' fetchFundingRate() only supports swap markets');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.contractPublicGetFundingRateSymbol (this.extend (request, params));
        const result = this.safeDict (response, 'data', {});
        return this.parseFundingRate (result, market);
    }

    /**
     * @method
     * @name bydfi#fetchFundingRateHistory
     * @description fetch historical funding rates
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-funding-rate-history
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of FundingRateHistory objects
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
            'page_num': 1,
            'page_size': 20,
        };
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        const response = await this.contractPublicGetFundingRateHistory (this.extend (request, params));
        const data = this.safeDict (response, 'data');
        const result: Dict[] = this.safeList (data, 'resultList', []);
        const rates: FundingRateHistory[] = [];
        for (let i = 0; i < result.length; i++) {
            const entry = result[i];
            const marketId = this.safeString (entry, 'symbol');
            const symbolInner = this.safeSymbol (marketId);
            const timestamp = this.safeInteger (entry, 'settleTime');
            rates.push ({
                'info': entry,
                'symbol': symbolInner,
                'fundingRate': this.safeNumber (entry, 'fundingRate'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
            });
        }
        const sorted = this.sortBy (rates, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, this.safeString (market, 'symbol'), since, limit) as FundingRateHistory[];
    }

    /**
     * @method
     * @name bydfi#fetchLeverageTiers
     * @description fetch leverage tiers from contract details. For volume-based custom tiers the contract limit is in info.maxVol, not a quote notional.
     * @see https://www.bydfi.com/api-docs/futures/market-endpoints/get-contract-info
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} LeverageTiers
     */
    override async fetchLeverageTiers (symbols: Strings = undefined, params: Dict = {}): Promise<LeverageTiers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols, 'swap', true, true);
        const response = await this.contractPublicGetDetail (params);
        const contract = this.safeDict (response, 'data');
        const data = (contract === undefined) ? this.safeList (response, 'data', []) : [ contract ];
        return this.parseLeverageTiers (data, symbolsNormalized, 'symbol');
    }

    override parseMarketLeverageTiers (info: any, market: Market = undefined): LeverageTier[] { // eslint-disable-line ccxt-safe/no-untyped -- The PHP base method accepts mixed input.
        const marketId = this.safeString (info, 'symbol');
        let maintenanceMarginRate = this.safeString (info, 'maintenanceMarginRate');
        let initialMarginRate = this.safeString (info, 'initialMarginRate');
        const maxVol = this.safeString (info, 'maxVol');
        const riskIncrVol = this.safeString (info, 'riskIncrVol');
        const riskIncrMmr = this.safeString (info, 'riskIncrMmr');
        const riskIncrImr = this.safeString (info, 'riskIncrImr');
        let floor = '0';
        const tiers: LeverageTier[] = [];
        const quoteId = this.safeString (info, 'quoteCoin');
        if (this.safeString (info, 'riskLimitMode') === 'CUSTOM') {
            const custom = this.safeList (info, 'riskLimitCustom', []);
            const byValue = this.safeString (info, 'riskLimitType') === 'BY_VALUE';
            let lower: Num = byValue ? 0 : undefined;
            for (let i = 0; i < custom.length; i++) {
                const row = this.safeDict (custom, i);
                const upper = byValue ? this.safeNumber (row, 'maxVol') : undefined;
                tiers.push ({
                    'tier': this.safeInteger (row, 'level', i + 1),
                    'symbol': this.safeSymbol (marketId, market, undefined, 'contract'),
                    'currency': this.safeCurrencyCode (quoteId),
                    'minNotional': lower,
                    'maxNotional': upper,
                    'maintenanceMarginRate': this.safeNumber (row, 'mmr'),
                    'maxLeverage': this.safeNumber (row, 'maxLeverage'),
                    'info': row,
                });
                lower = upper;
            }
            return tiers;
        }
        if (riskIncrVol === '0') {
            return [
                {
                    'tier': 0,
                    'symbol': this.safeSymbol (marketId, market, undefined, 'contract'),
                    'currency': this.safeCurrencyCode (quoteId),
                    'minNotional': undefined,
                    'maxNotional': undefined,
                    'maintenanceMarginRate': undefined,
                    'maxLeverage': this.safeNumber (info, 'maxLeverage'),
                    'info': info,
                },
            ];
        }
        while (Precise.stringLt (floor, maxVol)) {
            const cap = Precise.stringAdd (floor, riskIncrVol);
            const maxLev = this.parseNumber (Precise.stringDiv ('1', initialMarginRate));
            tiers.push ({
                'tier': this.parseNumber (Precise.stringDiv (cap, riskIncrVol)),
                'symbol': this.safeSymbol (marketId, market, undefined, 'contract'),
                'currency': this.safeCurrencyCode (quoteId),
                'minNotional': this.parseNumber (floor),
                'maxNotional': this.parseNumber (cap),
                'maintenanceMarginRate': this.parseNumber (maintenanceMarginRate),
                'maxLeverage': maxLev,
                'info': info,
            });
            initialMarginRate = Precise.stringAdd (initialMarginRate, riskIncrImr);
            maintenanceMarginRate = Precise.stringAdd (maintenanceMarginRate, riskIncrMmr);
            floor = cap as string;
        }
        return tiers as LeverageTier[];
    }

    override parseDepositAddress (depositAddress: Dict, currency: Currency = undefined): DepositAddress {
        const address = this.safeString (depositAddress, 'address');
        const currencyId = this.safeString (depositAddress, 'coin');
        const code = this.safeCurrencyCode (currencyId, currency);
        const networkId = this.safeString2 (depositAddress, 'network', 'netWork');
        return {
            'info': depositAddress,
            'currency': code,
            'network': this.networkIdToCode (networkId, code),
            'address': address,
            'tag': this.safeString (depositAddress, 'memo'),
        } as DepositAddress;
    }

    /**
     * @method
     * @name bydfi#fetchDepositAddressesByNetwork
     * @description list deposit addresses by network
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/deposit-address-supporting-network
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.network] deposit or withdrawal network
     * @returns {object} DepositAddresses
     */
    override async fetchDepositAddressesByNetwork (code: string, params: Dict = {}): Promise<DepositAddresses> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'coin': currency['id'],
        };
        const networkCode = this.safeString (params, 'network');
        let networkId: Str = undefined;
        if (networkCode !== undefined) {
            const networkUnified = this.networkIdToCode (networkCode, code);
            const networks: Dict = this.safeDict (currency, 'networks', {});
            if ((networkUnified !== undefined) && (networkUnified in networks)) {
                const network = this.safeDict (networks, networkUnified, {});
                const networkInfo = this.safeDict (network, 'info', {});
                networkId = this.safeString2 (networkInfo, 'network', 'netWork');
            } else {
                networkId = this.networkCodeToId (networkCode, code);
            }
        }
        if (networkId !== undefined) {
            request['network'] = networkId;
        }
        const paramsOmitted: Dict = this.omit (params, 'network');
        const response = await this.spotPrivateGetCapitalDepositAddress (this.extend (request, paramsOmitted));
        const addressStructures = this.parseDepositAddresses (response, undefined, false);
        return this.indexBy (addressStructures, 'network') as DepositAddresses;
    }

    /**
     * @method
     * @name bydfi#createDepositAddress
     * @description create a deposit address for a currency
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/generate-deposit-address-supporting-network
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.network] deposit or withdrawal network
     * @returns {object} [address structure](https://docs.ccxt.com/#/?id=address-structure)
     */
    override async createDepositAddress (code: string, params: Dict = {}): Promise<DepositAddress> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'coin': currency['id'],
        };
        const networkCode = this.safeString (params, 'network');
        if (networkCode === undefined) {
            throw new ArgumentsRequired (this.id + ' createDepositAddress requires a `network` parameter');
        }
        let networkId: Str = undefined;
        const networkUnified = this.networkIdToCode (networkCode, code);
        const networks: Dict = this.safeDict (currency, 'networks', {});
        if ((networkUnified !== undefined) && (networkUnified in networks)) {
            const network = this.safeDict (networks, networkUnified, {});
            const networkInfo = this.safeDict (network, 'info', {});
            networkId = this.safeString2 (networkInfo, 'network', 'netWork');
        } else {
            networkId = this.networkCodeToId (networkCode, code);
        }
        if (networkId !== undefined) {
            request['network'] = networkId;
        }
        const paramsOmitted: Dict = this.omit (params, 'network');
        const response = await this.spotPrivatePostCapitalDepositAddress (this.extend (request, paramsOmitted));
        return this.parseDepositAddress (response, currency);
    }

    /**
     * @method
     * @name bydfi#fetchDepositAddress
     * @description fetch a deposit address for a network
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/deposit-address-supporting-network
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.network] deposit or withdrawal network
     * @returns {object} [address structure](https://docs.ccxt.com/#/?id=address-structure)
     */
    override async fetchDepositAddress (code: string, params: Dict = {}): Promise<DepositAddress> {
        const network = this.safeString (params, 'network');
        const addressStructures: Dict = await this.fetchDepositAddressesByNetwork (code, params);
        let key: Str = undefined;
        if (network !== undefined) {
            key = this.networkIdToCode (network, code);
        } else {
            const options = this.safeDict (this.options, 'defaultNetworks');
            const defaultNetworkForCurrency = this.safeString (options, code);
            if (defaultNetworkForCurrency !== undefined) {
                key = defaultNetworkForCurrency;
            } else {
                const keys = Object.keys (addressStructures);
                key = this.safeString (keys, 0);
            }
        }
        if ((key === undefined) || (this.safeDict (addressStructures, key) === undefined)) {
            throw new InvalidAddress (this.id + ' fetchDepositAddress() cannot find a deposit address for ' + code);
        }
        return this.safeDict (addressStructures, key) as DepositAddress;
    }

    /**
     * @method
     * @name bydfi#fetchDeposits
     * @description fetch deposit history
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/deposit-historysupporting-network
     * @param {string} [code] unified currency code
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {int} [params.until] latest timestamp in milliseconds
     * @returns {object[]} a list of [transaction structure](https://docs.ccxt.com/#/?id=transaction-structure) objects
     */
    override async fetchDeposits (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {
        };
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            const currencyId: string = this.safeString (currency, 'id', '');
            request['coin'] = currencyId;
        }
        if (since !== undefined) {
            request['startTime'] = since;
        }
        if (limit !== undefined) {
            if (limit > 1000) {
                throw new BadRequest (this.id + ' supports a maximum limit of 1000');
            }
            request['limit'] = limit;
        }
        const paramsOmitted = this.omit (params, 'until');
        const until = this.safeInteger (params, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        } else if (since !== undefined) {
            // the exchange rejects ranges longer than 7 days
            request['endTime'] = this.sum (since, 604800000);
        }
        const response = await this.spotPrivateGetCapitalDepositHisrec (this.extend (request, paramsOmitted));
        return this.parseTransactions (response, currency, since, limit);
    }

    /**
     * @method
     * @name bydfi#fetchWithdrawals
     * @description fetch withdrawal history
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/withdraw-history-supporting-network
     * @param {string} [code] unified currency code
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {int} [params.until] latest timestamp in milliseconds
     * @returns {object[]} a list of [transaction structure](https://docs.ccxt.com/#/?id=transaction-structure) objects
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {
        };
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            request['coin'] = currency['id'];
        }
        if (since !== undefined) {
            request['startTime'] = since;
        }
        if (limit !== undefined) {
            if (limit > 1000) {
                throw new BadRequest (this.id + ' supports a maximum limit of 1000');
            }
            request['limit'] = limit;
        }
        const until = this.safeInteger (params, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        } else if (since !== undefined) {
            // the exchange rejects ranges longer than 7 days
            request['endTime'] = this.sum (since, 604800000);
        }
        const query = this.omit (params, 'until');
        const response = await this.spotPrivateGetCapitalWithdrawHistory (this.extend (request, query));
        return this.parseTransactions (response, currency, since, limit);
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        const id = this.safeString2 (transaction, 'id', 'tranId');
        const type = (id === undefined) ? 'deposit' : 'withdrawal';
        const timestamp = this.safeInteger2 (transaction, 'insertTime', 'applyTime');
        const updated = this.safeInteger (transaction, 'updateTime');
        const currencyId = this.safeString2 (transaction, 'coin', 'asset');
        const code = this.safeCurrencyCode (currencyId, currency);
        let network: Str = undefined;
        const rawNetwork = this.safeString (transaction, 'network');
        if (rawNetwork !== undefined) {
            network = this.networkIdToCode (rawNetwork, code);
        }
        const status = this.parseTransactionStatusByType (this.safeString (transaction, 'status'), type);
        const amountString = this.safeString (transaction, 'amount');
        const address = this.safeString (transaction, 'address');
        const txid = this.safeString2 (transaction, 'transHash', 'txId');
        let fee: Fee = undefined;
        const feeCostString = this.safeString (transaction, 'transactionFee');
        if (feeCostString !== undefined) {
            fee = {
                'cost': this.parseNumber (feeCostString),
                'currency': code,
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
            'tag': this.safeString (transaction, 'memo'),
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': type,
            'amount': this.parseNumber (amountString),
            'currency': code,
            'status': status,
            'updated': updated,
            'comment': this.safeString (transaction, 'remark'),
            'internal': undefined,
            'fee': fee,
        } as Transaction;
    }

    parseTransactionStatusByType (status: Str, type: Str = undefined): Str {
        const statusesByType: Dict = {
            'deposit': {
                '1': 'failed',
                '2': 'pending',
                '3': 'pending',
                '4': 'pending',
                '5': 'ok',
                '6': 'pending',
                '7': 'failed',
                '8': 'canceled',
                '9': 'pending',
                '10': 'failed',
                '11': 'pending',
                '12': 'ok',
            },
            'withdrawal': {
                '1': 'pending',
                '2': 'pending',
                '3': 'pending',
                '4': 'pending',
                '5': 'pending',
                '6': 'pending',
                '7': 'ok',
                '8': 'failed',
                '9': 'canceled',
                '10': 'pending',
            },
        };
        const statuses = this.safeDict (statusesByType, type, {});
        return this.safeString (statuses, status, status);
    }

    /**
     * @method
     * @name bydfi#closeAllPositions
     * @description request to close all positions
     * @see https://www.bydfi.com/api-docs/futures/trade/close-all
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [position structure](https://docs.ccxt.com/#/?id=position-structure) objects
     */
    override async closeAllPositions (params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.contractPrivatePostPositionCloseAll (params);
        const data: Dict[] = this.safeList (response, 'data', []);
        return this.parsePositions (data);
    }

    /**
     * @method
     * @name bydfi#fetchPosition
     * @description fetch the first position for a symbol
     * @see https://www.bydfi.com/api-docs/futures/account/get-open-positions
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [position structure](https://docs.ccxt.com/#/?id=position-structure)
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.fetchPositions (undefined, this.extend (request, params));
        return this.safeDict (response, 0) as Position;
    }

    /**
     * @method
     * @name bydfi#fetchPositions
     * @description fetch open positions
     * @see https://www.bydfi.com/api-docs/futures/account/get-open-positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [position structure](https://docs.ccxt.com/#/?id=position-structure) objects
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.contractPrivateGetPositionOpenPositions (params);
        const data: Dict[] = this.safeList (response, 'data', []);
        return this.parsePositions (data, symbols);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        const marketResolved: Market = this.safeMarket (this.safeString (position, 'symbol'), market, undefined, 'swap');
        const symbol = this.safeString (marketResolved, 'symbol', '');
        const contracts = this.safeString (position, 'holdVol');
        const entryPrice = this.safeNumber (position, 'openAvgPrice');
        const initialMargin = this.omitZero (this.safeString (position, 'im'));
        const unrealizedPnl = this.safeString (position, 'unRealizedPnl');
        const rawSide = this.safeString (position, 'positionType');
        let side: Str = undefined;
        if (rawSide === '1') {
            side = 'long';
        } else if (rawSide === '2') {
            side = 'short';
        }
        const openType = this.safeString2 (position, 'openType', 'margin_mode');
        const marginType = (openType === '1') ? 'isolated' : 'cross';
        let collateralString: Str = undefined;
        let marginString: Str = undefined;
        if ((marginType === 'isolated') && (initialMargin !== undefined)) {
            collateralString = initialMargin;
            marginString = collateralString;
            if (unrealizedPnl !== undefined) {
                collateralString = Precise.stringAdd (collateralString, unrealizedPnl);
            }
        }
        const leverage = this.safeNumber (position, 'leverage');
        const liquidationPrice = this.parseNumber (this.omitZero (this.safeString (position, 'liquidatePrice')));
        const timestamp = this.safeInteger (position, 'updateTime');
        return this.safePosition ({
            'info': position,
            'id': this.safeString (position, 'positionId'),
            'symbol': symbol,
            'contracts': this.parseNumber (contracts),
            'contractSize': this.safeNumber (marketResolved, 'contractSize'),
            'entryPrice': entryPrice,
            'positionMargin': this.parseNumber (marginString),
            'collateral': this.parseNumber (collateralString),
            'side': side,
            'unrealizedPnl': this.parseNumber (unrealizedPnl),
            'realizedPnl': this.safeNumber (position, 'realised'),
            'leverage': this.parseNumber (leverage),
            'percentage': undefined,
            'marginMode': marginType,
            'notional': undefined,
            'markPrice': undefined,
            'lastPrice': undefined,
            'liquidationPrice': liquidationPrice,
            'initialMargin': this.parseNumber (initialMargin),
            'initialMarginPercentage': undefined,
            'maintenanceMargin': undefined,
            'maintenanceMarginPercentage': undefined,
            'marginRatio': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'hedged': undefined,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
            'lastUpdateTimestamp': undefined,
        });
    }

    /**
     * @method
     * @name bydfi#fetchTransfer
     * @description fetch a transfer by ID
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/query-user-universal-transfer-history-by-tranid
     * @param {string} id transfer ID
     * @param {string} [code] unified currency code
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @returns {object} [transfer structure](https://docs.ccxt.com/#/?id=transfer-structure)
     */
    override async fetchTransfer (id: string, code: Str = undefined, params: Dict = {}): Promise<TransferEntry> {
        const query = this.omit (params, 'type');
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.spotPrivateGetCapitalTransferTranId (this.extend ({ 'tranId': id }, query));
        return this.parseTransfer (response);
    }

    /**
     * @method
     * @name bydfi#fetchTransfers
     * @description fetch transfers between accounts or internal transfers
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/query-user-universal-transfer-history // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/query-internal-transfer-history // spot
     * @see https://www.bydfi.com/api-docs/futures/account/get-asset-transfer-records // swap
     * @param {string} [code] unified currency code
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {string} [params.type] market type, either spot or swap
     * @param {int} [params.until] latest timestamp in milliseconds
     * @param {boolean} [params.internal] use the internal transfer endpoint
     * @param {string} [params.fromAccountType] source account type
     * @param {string} [params.toAccountType] destination account type
     * @returns {object[]} a list of [transfer structure](https://docs.ccxt.com/#/?id=transfer-structure) objects
     */
    override async fetchTransfers (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<TransferEntry[]> {
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchTransfers', undefined, params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
        }
        if (marketType === 'swap') {
            if (currency !== undefined) {
                request['currency'] = currency['id'];
            }
            request['page_num'] = 1;
            request['page_size'] = (limit === undefined) ? 20 : limit;
            const swapResponse = await this.contractPrivateGetAccountTransferRecord (this.extend (request, paramsMarketType));
            const data = this.safeDict (swapResponse, 'data');
            return this.parseTransfers (this.safeList (data, 'resultList', []), currency, since, limit);
        }
        if (since !== undefined) {
            request['startTime'] = since;
        }
        const internal = this.safeBool (paramsMarketType, 'internal', false);
        const query = this.omit (paramsMarketType, [ 'internal', 'until' ]);
        const until = this.safeInteger (paramsMarketType, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        }
        if (internal) {
            if (limit !== undefined) {
                request['limit'] = limit;
            }
            const internalResponse = await this.spotPrivateGetCapitalTransferInternal (this.extend (request, query));
            return this.parseTransfers (this.safeList (internalResponse, 'data', []), currency, since, limit);
        }
        const accountTypes = this.safeDict (this.options, 'accountsByType');
        const [ fromAccountType, paramsFromAccountType ] = this.handleOptionStringAndParams (query, 'fetchTransfers', 'fromAccountType');
        if (fromAccountType !== undefined) {
            request['fromAccountType'] = this.safeString (accountTypes, fromAccountType, fromAccountType);
        } else {
            throw new ArgumentsRequired (this.id + ' fetchTransfers() requires a fromAccountType parameter, one of "SPOT", "FUTURES", "OTC"');
        }
        const [ toAccountType, paramsToAccountType ] = this.handleOptionStringAndParams (paramsFromAccountType, 'fetchTransfers', 'toAccountType');
        if (toAccountType !== undefined) {
            request['toAccountType'] = this.safeString (accountTypes, toAccountType, toAccountType);
        } else {
            throw new ArgumentsRequired (this.id + ' fetchTransfers() requires a toAccountType parameter, one of "SPOT", "FUTURES", "OTC"');
        }
        if (limit !== undefined) {
            request['size'] = limit;
        }
        const response = await this.spotPrivateGetCapitalTransfer (this.extend (request, paramsToAccountType));
        //
        //     {
        //         "rows": [
        //             {
        //                 "tranId": "edbfb26787f2439bb7df23f96353f47e",
        //                 "clientTranId": null,
        //                 "asset": "USDT",
        //                 "amount": "1",
        //                 "fromAccountType": "SPOT",
        //                 "toAccountType": "FUTURES",
        //                 "symbol": null,
        //                 "status": "SUCCESS",
        //                 "timestamp": 1797240065000
        //             }
        //         ],
        //         "total": 1
        //     }
        //
        return this.parseTransfers (this.safeList (response, 'rows', []), currency, since, limit);
    }

    /**
     * @method
     * @name bydfi#transfer
     * @description transfer assets between accounts
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/user-universal-transfer
     * @param {string} code unified currency code
     * @param {float} amount amount of the asset
     * @param {string} fromAccount source account
     * @param {string} toAccount destination account
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [transfer structure](https://docs.ccxt.com/#/?id=transfer-structure)
     */
    override async transfer (code: string, amount: number, fromAccount: string, toAccount: string, params: Dict = {}): Promise<TransferEntry> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const accounts = this.safeDict (this.options, 'accountsByType');
        const fromId = this.safeString (accounts, fromAccount, fromAccount);
        const toId = this.safeString (accounts, toAccount, toAccount);
        const request: Dict = {
            'asset': currency['id'],
            'amount': amount,
            'fromAccountType': fromId,
            'toAccountType': toId,
        };
        const response = await this.spotPrivatePostCapitalTransfer (this.extend (request, params));
        //
        //     {
        //         "tranId": "edbfb26787f2439bb7df23f96353f47e"
        //     }
        //
        const transaction = this.parseTransfer (response, currency);
        const responseCode = this.safeString (response, 'code');
        const status = (responseCode === '10200') ? 'pending' : transaction['status'];
        return this.extend (transaction, {
            'amount': amount,
            'fromAccount': fromAccount,
            'status': status,
            'toAccount': toAccount,
        });
    }

    override parseTransfer (transfer: Dict, currency: Currency = undefined): TransferEntry {
        const currencyId = this.safeString2 (transfer, 'currency', 'asset');
        const id = this.safeStringN (transfer, [ 'id', 'tranId' ]);
        const timestamp = this.safeInteger2 (transfer, 'createTime', 'timestamp');
        const datetime = (timestamp !== undefined) ? this.iso8601 (timestamp) : undefined;
        const direction = this.safeString (transfer, 'type');
        let accountFrom: Str = undefined;
        let accountTo: Str = undefined;
        const fromAccountType = this.safeString (transfer, 'fromAccountType');
        const toAccountType = this.safeString (transfer, 'toAccountType');
        if ((fromAccountType !== undefined) && (toAccountType !== undefined)) {
            accountFrom = fromAccountType;
            accountTo = toAccountType;
        } else if (direction !== undefined) {
            accountFrom = (direction === 'IN') ? 'MAIN' : 'CONTRACT';
            accountTo = (direction === 'IN') ? 'CONTRACT' : 'MAIN';
        } else {
            accountFrom = this.safeString (transfer, 'from');
            accountTo = this.safeString (transfer, 'to');
        }
        return {
            'info': transfer,
            'id': id,
            'timestamp': timestamp,
            'datetime': datetime,
            'currency': this.safeCurrencyCode (currencyId, currency),
            'amount': this.safeNumber (transfer, 'amount'),
            'fromAccount': this.parseAccountId (accountFrom),
            'toAccount': this.parseAccountId (accountTo),
            'status': this.parseTransferStatus (this.safeStringN (transfer, [ 'transact_state', 'state', 'status' ])),
        };
    }

    parseAccountId (status: Str): Str {
        const statuses: Dict = {
            'SPOT': 'spot',
            'FUTURES': 'swap',
            'FUTURE': 'swap',
            'OTC': 'otc',
            'MAIN': 'spot',
            'CONTRACT': 'swap',
        };
        return this.safeString (statuses, status, status);
    }

    parseTransferStatus (status: Str): Str {
        const statuses: Dict = {
            'SUCCESS': 'ok',
            'FAILED': 'failed',
            'WAIT': 'pending',
        };
        return this.safeString (statuses, (status as string), status);
    }

    /**
     * @method
     * @name bydfi#withdraw
     * @description request an on-chain withdrawal or an internal transfer
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/withdrawnew // spot
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/internal-transfer // spot
     * @param {string} code unified currency code
     * @param {float} amount amount of the asset
     * @param {string} address on-chain address or internal recipient
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @param {boolean} [params.internal] use the internal transfer endpoint
     * @param {string} [params.toAccountType] destination account type
     * @param {string} [params.network] deposit or withdrawal network
     * @param {string} [params.tag] address tag or memo
     * @returns {object} [transaction structure](https://docs.ccxt.com/#/?id=transaction-structure)
     */
    override async withdraw (code: string, amount: number, address: string, params: Dict = {}): Promise<Transaction> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const [ tagResolved, paramsWithdrawTag ] = this.handleParamString (params, 'tag');
        const internal = this.safeBool (paramsWithdrawTag, 'internal', false);
        if (internal) {
            const paramsInternal: Dict = this.omit (paramsWithdrawTag, 'internal');
            const requestForInternal: Dict = {
                'asset': currency['id'],
                'amount': amount,
                'toAccount': address,
            };
            const toAccountType = this.safeString (paramsInternal, 'toAccountType');
            if (toAccountType === undefined) {
                throw new ArgumentsRequired (this.id + ' withdraw() requires a toAccountType parameter for internal transfer to be of: EMAIL | UID | MOBILE');
            }
            const responseForInternal = await this.spotPrivatePostCapitalTransferInternal (this.extend (requestForInternal, paramsInternal));
            return this.parseTransaction (responseForInternal, currency);
        }
        const networks = this.safeDict (this.options, 'networks', {});
        const networkRaw = this.safeString2 (paramsWithdrawTag, 'network', 'netWork');
        const network = this.networkCodeToId (this.safeString (networks, networkRaw, networkRaw), this.safeString (currency, 'code'));
        this.checkAddress (address, code, tagResolved);
        const request: Dict = {
            'coin': currency['id'],
            'address': address,
            'amount': amount,
        };
        if (tagResolved !== undefined) {
            request['memo'] = tagResolved;
        }
        if (network !== undefined) {
            request['netWork'] = network;
        }
        const paramsOmitted: Dict = (network !== undefined) ? this.omit (paramsWithdrawTag, [ 'network', 'netWork' ]) : paramsWithdrawTag;
        const response = await this.spotPrivatePostCapitalWithdraw (this.extend (request, paramsOmitted));
        return this.parseTransaction (response, currency);
    }

    /**
     * @method
     * @name bydfi#setPositionMode
     * @description set the position mode for swaps
     * @see https://www.bydfi.com/api-docs/futures/account/modify-user-position-mode
     * @param {boolean} hedged true for hedge mode, false for one-way mode
     * @param {string} [symbol] ignored because position mode applies to the entire account
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} response from BYDFi
     */
    override async setPositionMode (hedged: boolean, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        const mode = hedged ? 1 : 2;
        const request: Dict = {
            'positionMode': mode,
        };
        const response = await this.contractPrivatePostPositionChangePositionMode (this.extend (request, params));
        if (this.safeBool (this.options, 'hedged') !== undefined) {
            this.options['hedged'] = hedged;
        }
        return response;
    }

    /**
     * @method
     * @name bydfi#fetchPositionMode
     * @description fetch the position mode for swaps
     * @see https://www.bydfi.com/api-docs/futures/account/get-user-position-mode
     * @param {string} [symbol] ignored because position mode applies to the entire account
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} PositionModeInfo
     */
    override async fetchPositionMode (symbol: Str = undefined, params: Dict = {}): Promise<PositionModeInfo> {
        const response = await this.contractPrivateGetPositionPositionMode (params);
        const hedged = this.parseSwapHedged (response);
        return {
            'info': response,
            'hedged': hedged,
        };
    }

    /**
     * @method
     * @name bydfi#fetchTransactionFees
     * @description fetch deposit and withdrawal fees for currencies
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/query-the-currency-information
     * @param {string[]} [codes] list of unified currency codes
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} response from BYDFi
     */
    override async fetchTransactionFees (codes: Strings = undefined, params: Dict = {}): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.spotPrivateGetCapitalConfigGetall (params);
        return this.parseTransactionFees (response, codes);
    }

    parseTransactionFees (response: Dict[], codes: Strings = undefined): Dict {
        const withdrawFees: Dict = {};
        for (let i = 0; i < response.length; i++) {
            const entry = response[i];
            const currencyId = this.safeString (entry, 'coin');
            const currency = this.safeCurrency (currencyId);
            const code = this.safeString (currency, 'code');
            if ((codes === undefined) || (this.inArray (code, codes))) {
                withdrawFees[(code as string)] = this.parseTransactionFee (entry, currency);
            }
        }
        return {
            'withdraw': withdrawFees,
            'deposit': {},
            'info': response,
        };
    }

    parseTransactionFee (transaction: Dict, currency: Currency = undefined): Dict {
        const networkList: Dict[] = this.safeList (transaction, 'networkList', []);
        const result: Dict = {};
        for (let j = 0; j < networkList.length; j++) {
            const networkEntry = this.safeDict (networkList, j);
            const networkId = this.safeString2 (networkEntry, 'network', 'netWork');
            const networkCode = this.networkIdToCode (networkId, this.safeString (currency, 'code'));
            const fee = this.safeNumber (networkEntry, 'withdrawFee');
            result[(networkCode as string)] = fee;
        }
        return result;
    }

    /**
     * @method
     * @name bydfi#fetchDepositWithdrawFees
     * @description fetch deposit and withdrawal fees by currency and network
     * @see https://www.bydfi.com/api-docs/spot-v3/wallet-endpoints/query-the-currency-information
     * @param {string[]} [codes] list of unified currency codes
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} DepositWithdrawFees
     */
    override async fetchDepositWithdrawFees (codes: Strings = undefined, params: Dict = {}): Promise<DepositWithdrawFees> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.spotPrivateGetCapitalConfigGetall (params);
        return this.parseDepositWithdrawFees (response, codes, 'coin');
    }

    override parseDepositWithdrawFee (fee: NullableDict, currency: Currency = undefined): Dict {
        const networkList: Dict[] = this.safeList (fee, 'networkList', []);
        const result: Dict = this.depositWithdrawFee (fee);
        const networks: Dict = {};
        for (let j = 0; j < networkList.length; j++) {
            const networkEntry = this.safeDict (networkList, j);
            const networkId = this.safeString2 (networkEntry, 'network', 'netWork');
            const networkCode = this.networkIdToCode (networkId, this.safeString (currency, 'code'));
            if (networkCode !== undefined) {
                networks[networkCode] = {
                    'withdraw': {
                        'fee': this.safeNumber (networkEntry, 'withdrawFee'),
                        'percentage': undefined,
                    },
                    'deposit': {
                        'fee': undefined,
                        'percentage': undefined,
                    },
                };
            }
        }
        result['networks'] = networks;
        return this.assignDefaultDepositWithdrawFees (result);
    }

    /**
     * @method
     * @name bydfi#fetchLeverage
     * @description fetch leverage for swap markets
     * @see https://www.bydfi.com/api-docs/futures/account/get-position-leverage-multipliers
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object} [leverage structure](https://docs.ccxt.com/#/?id=leverage-structure)
     */
    override async fetchLeverage (symbol: string, params: Dict = {}): Promise<Leverage> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.contractPrivateGetPositionLeverage (this.extend (request, params));
        const data: Dict[] = this.safeList (response, 'data', []);
        return this.parseLeverageList (data, market);
    }

    parseLeverageList (leverages: Dict[], market: Market = undefined): Leverage {
        let marginMode: Str = undefined;
        let longLeverage: Int = undefined;
        let shortLeverage: Int = undefined;
        const numLeverages = leverages.length;
        for (let i = 0; i < numLeverages; i++) {
            const entry = this.safeDict (leverages, i);
            const openType = this.safeInteger (entry, 'openType');
            const positionType = this.safeInteger (entry, 'positionType');
            if (positionType === 1) {
                longLeverage = this.safeInteger (entry, 'leverage');
            } else if (positionType === 2) {
                shortLeverage = this.safeInteger (entry, 'leverage');
            }
            marginMode = (openType === 1) ? 'isolated' : 'cross';
        }
        return {
            'info': leverages,
            'symbol': this.safeString (market, 'symbol'),
            'marginMode': marginMode,
            'longLeverage': longLeverage,
            'shortLeverage': shortLeverage,
        } as Leverage;
    }

    /**
     * @method
     * @name bydfi#fetchPositionsHistory
     * @description fetch position history
     * @see https://www.bydfi.com/api-docs/futures/account/get-historical-positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of results to return
     * @param {object} [params] extra parameters specific to the BYDFi API
     * @returns {object[]} a list of [position structure](https://docs.ccxt.com/#/?id=position-structure) objects
     */
    override async fetchPositionsHistory (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = { 'page_num': 1, 'page_size': 20 };
        if (symbols !== undefined) {
            const symbolsLength = symbols.length;
            if (symbolsLength === 1) {
                const market = this.market (symbols[0]);
                request['symbol'] = this.safeString (market, 'id');
            }
        }
        if (limit !== undefined) {
            request['page_size'] = limit;
        }
        const response = await this.contractPrivateGetPositionListHistoryPositions (this.extend (request, params));
        const data: Dict[] = this.safeList (response, 'data', []);
        const positions = this.parsePositions (data, symbols, params);
        return this.filterBySinceLimit (positions, since, limit);
    }

    override calculateRateLimiterCost (api: string[], method: string, path: string, params: Dict, config: Dict = {}): number {
        // some endpoints are much cheaper when they are called for a single symbol
        const noSymbolCost = this.safeNumber (config, 'noSymbol');
        if ((noSymbolCost !== undefined) && !('symbol' in params)) {
            return noSymbolCost;
        }
        return this.safeNumber (config, 'cost', 1) as number;
    }

    override nonce (): int {
        return this.milliseconds () - this.safeInteger (this.options, 'timeDifference', 0);
    }

    override sign (path: string, api: string[] = [], method: string = 'GET', params: Dict = {}): Dict {
        let requestHeaders: NullableDict = undefined;
        let requestBody: Str = undefined;
        const section = this.safeString (api, 0, 'spot');
        const access = this.safeString (api, 1, 'public');
        const pathValue = this.implodeParams (path, params);
        const paramsValue: Dict = this.omit (params, this.extractParams (path));
        const apiUrls = this.safeDict (this.urls, 'api');
        const urls = this.safeDict (apiUrls, section);
        const baseUrl = this.safeString (urls, access, '');
        let url = baseUrl + '/' + pathValue;
        if (section === 'spot') {
            const urlParams: Dict = this.extend (this.omit (paramsValue, 'signature'), {});
            url = baseUrl + '/api/' + this.version + '/' + pathValue;
            if (access === 'private') {
                this.checkRequiredCredentials ();
                urlParams['timestamp'] = this.nonce ();
                urlParams['recvWindow'] = this.safeInteger (params, 'recvWindow', this.safeInteger (this.options, 'recvWindow'));
            }
            let paramsEncoded = '';
            if (Object.keys (urlParams).length > 0) {
                paramsEncoded = this.urlencode (urlParams);
                url = url + '?' + paramsEncoded;
            }
            if (access === 'private') {
                const signature = this.hmac (this.encode (paramsEncoded), this.encode (this.secret), sha256);
                url = url + '&signature=' + signature;
                requestHeaders = {
                    'X-BYDFI-APIKEY': this.apiKey,
                };
            }
        } else {
            if (access === 'public') {
                if (Object.keys (paramsValue).length > 0) {
                    url += '?' + this.urlencode (paramsValue);
                }
            } else {
                this.checkRequiredCredentials ();
                const timestamp = this.nonce ().toString ();
                let payload = '';
                const isForm = path === 'multiAssets/changeMultiAssetMode/{isMultiAssetMode}';
                if ((method === 'POST') && !isForm) {
                    payload = this.json (paramsValue);
                    requestBody = payload;
                } else {
                    const query: Dict = {};
                    const queryParams: Dict = this.extend (paramsValue, {});
                    const keys = Object.keys (queryParams);
                    for (let i = 0; i < keys.length; i++) {
                        const key = keys[i];
                        const value = this.safeString (queryParams, key);
                        if (value !== undefined) {
                            query[key] = value;
                        }
                    }
                    const paramsSorted: Dict = this.keysort (query);
                    if (Object.keys (paramsSorted).length > 0) {
                        payload = this.urlencode (paramsSorted);
                        url += '?' + payload;
                    }
                }
                const auth = this.apiKey + timestamp + payload;
                const signature = this.hmac (this.encode (auth), this.encode (this.secret), sha256);
                const contentType = isForm ? 'application/x-www-form-urlencoded' : 'application/json';
                requestHeaders = {
                    'ApiKey': this.apiKey,
                    'Request-Time': timestamp,
                    'Content-Type': contentType,
                    'Signature': signature,
                };
            }
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: any, requestHeaders: NullableDict, requestBody: Str): Bool { // eslint-disable-line ccxt-safe/no-untyped -- The PHP base method accepts mixed input.
        if (response === undefined) {
            return undefined;
        }
        const success = this.safeBool (response, 'success');
        const responseCode = this.safeString (response, 'code');
        if ((success === false) || ((responseCode !== undefined) && (responseCode !== '200') && (responseCode !== '0'))) {
            if ((responseCode === '10200') && (method === 'POST') && (code >= 200) && (code < 300)) {
                // The transfer is still processing. Do not resubmit it.
                const path = this.safeString (url.split ('?'), 0, '');
                if (path.endsWith ('/api/v3/capital/transfer')) {
                    return undefined;
                }
            }
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], responseCode, feedback);
            throw new ExchangeError (feedback);
        }
        return undefined;
    }
}
