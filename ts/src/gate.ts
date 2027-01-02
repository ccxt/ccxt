//  ---------------------------------------------------------------------------

import { sha512 } from '@noble/hashes/sha2.js';
import Exchange from './abstract/gate.js';
import { Precise } from './base/Precise.js';
import { TICK_SIZE } from './base/functions/number.js';
import { ExchangeError, BadRequest, ArgumentsRequired, AuthenticationError, PermissionDenied, AccountSuspended, InsufficientFunds, RateLimitExceeded, ExchangeNotAvailable, BadSymbol, InvalidOrder, OrderNotFound, NotSupported, AccountNotEnabled, OrderImmediatelyFillable, NullResponse } from './base/errors.js';
import type { Int, OrderSide, OrderType, OHLCV, Trade, FundingRateHistory, OpenInterest, Order, BalanceAccount, Balances, DepositWithdrawFee, OrderRequest, FundingHistory, Str, Transaction, Ticker, OrderBook, Tickers, Greeks, Strings, Market, Currency, MarketInterface, TransferEntry, Leverage, Leverages, Num, NullableDict, List, NullableList, OptionChain, Option, MarginModification, TradingFeeInterface, Currencies, TradingFees, Position, Dict, LeverageTier, LeverageTiers, int, CancellationRequest, LedgerEntry, FundingRate, FundingRates, DepositAddress, Bool, BorrowInterest, IndexType, CurrencyInterface, DepositWithdrawFees, MarginLoan, Endpoint, DepositAddresses, Liquidation, MarketType } from './base/types.js';

/**
 * @class gate
 * @augments Exchange
 */
export default class gate extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'gate',
            'name': 'Gate',
            'countries': [ 'KR' ],
            'rateLimit': 50, // 200 requests per 10 second or 50ms
            'version': 'v4',
            'certified': true,
            'pro': true,
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/b4fd9d41-eaed-46fe-8a7b-b2677edface0',
                'doc': 'https://www.gate.com/docs/developers/apiv4/en',
                'www': 'https://gate.com',
                'api': {
                    'public': {
                        'stock': 'https://api.gateio.ws/api/v4',
                        'crossex': 'https://api.gateio.ws/api/v4',
                        'wallet': 'https://api.gateio.ws/api/v4',
                        'futures': 'https://api.gateio.ws/api/v4',
                        'margin': 'https://api.gateio.ws/api/v4',
                        'delivery': 'https://api.gateio.ws/api/v4',
                        'spot': 'https://api.gateio.ws/api/v4',
                        'options': 'https://api.gateio.ws/api/v4',
                        'sub_accounts': 'https://api.gateio.ws/api/v4',
                        'earn': 'https://api.gateio.ws/api/v4',
                    },
                    'private': {
                        'withdrawals': 'https://api.gateio.ws/api/v4',
                        'stock': 'https://api.gateio.ws/api/v4',
                        'crossex': 'https://api.gateio.ws/api/v4',
                        'wallet': 'https://api.gateio.ws/api/v4',
                        'futures': 'https://api.gateio.ws/api/v4',
                        'margin': 'https://api.gateio.ws/api/v4',
                        'delivery': 'https://api.gateio.ws/api/v4',
                        'spot': 'https://api.gateio.ws/api/v4',
                        'options': 'https://api.gateio.ws/api/v4',
                        'subAccounts': 'https://api.gateio.ws/api/v4',
                        'unified': 'https://api.gateio.ws/api/v4',
                        'rebate': 'https://api.gateio.ws/api/v4',
                        'earn': 'https://api.gateio.ws/api/v4',
                        'account': 'https://api.gateio.ws/api/v4',
                        'loan': 'https://api.gateio.ws/api/v4',
                        'otc': 'https://api.gateio.ws/api/v4',
                    },
                },
                'test': {
                    'public': {
                        'futures': 'https://api-testnet.gateapi.io/api/v4',
                        'delivery': 'https://api-testnet.gateapi.io/api/v4',
                        'options': 'https://api-testnet.gateapi.io/api/v4',
                        'spot': 'https://api-testnet.gateapi.io/api/v4',
                        'wallet': 'https://api-testnet.gateapi.io/api/v4',
                        'margin': 'https://api-testnet.gateapi.io/api/v4',
                        'sub_accounts': 'https://api-testnet.gateapi.io/api/v4',
                        'account': 'https://api-testnet.gateapi.io/api/v4',
                    },
                    'private': {
                        'futures': 'https://api-testnet.gateapi.io/api/v4',
                        'delivery': 'https://api-testnet.gateapi.io/api/v4',
                        'options': 'https://api-testnet.gateapi.io/api/v4',
                        'spot': 'https://api-testnet.gateapi.io/api/v4',
                        'wallet': 'https://api-testnet.gateapi.io/api/v4',
                        'margin': 'https://api-testnet.gateapi.io/api/v4',
                        'sub_accounts': 'https://api-testnet.gateapi.io/api/v4',
                        'account': 'https://api-testnet.gateapi.io/api/v4',
                    },
                },
                'referral': {
                    'url': 'https://www.gate.com/share/CCXTGATE',
                    'discount': 0.2,
                },
            },
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': true,
                'swap': true,
                'future': true,
                'option': true,
                'addMargin': true,
                'borrowCrossMargin': true,
                'borrowIsolatedMargin': true,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'cancelOrders': true,
                'cancelOrdersForSymbols': true,
                'closePosition': true,
                'createMarketBuyOrderWithCost': true,
                'createMarketOrder': true,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': true,
                'createPostOnlyOrder': true,
                'createReduceOnlyOrder': true,
                'createStopLimitOrder': true,
                'createStopLossOrder': true,
                'createStopMarketOrder': false,
                'createStopOrder': true,
                'createTakeProfitOrder': true,
                'createTriggerOrder': true,
                'editOrder': true,
                'editOrders': true,
                'fetchBalance': true,
                'fetchBorrowInterest': true,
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
                'fetchDepositAddressesByNetwork': true,
                'fetchDeposits': true,
                'fetchDepositWithdrawFee': 'emulated',
                'fetchDepositWithdrawFees': true,
                'fetchFundingHistory': true,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': true,
                'fetchGreeks': true,
                'fetchIndexOHLCV': true,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchLedger': true,
                'fetchLeverage': true,
                'fetchLeverages': true,
                'fetchLeverageTiers': true,
                'fetchLiquidations': true,
                'fetchMarginAdjustmentHistory': false,
                'fetchMarginMode': false,
                'fetchMarketLeverageTiers': true,
                'fetchMarkets': true,
                'fetchMarkOHLCV': true,
                'fetchMyLiquidations': true,
                'fetchMySettlementHistory': true,
                'fetchMyTrades': true,
                'fetchNetworkDepositAddress': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': false,
                'fetchOpenInterestHistory': true,
                'fetchOpenOrders': true,
                'fetchOption': true,
                'fetchOptionChain': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrdersByStatus': true,
                'fetchOrderTrades': true,
                'fetchPosition': true,
                'fetchPositionHistory': 'emulated',
                'fetchPositionMode': false,
                'fetchPositions': true,
                'fetchPositionsHistory': true,
                'fetchPremiumIndexOHLCV': false,
                'fetchSettlementHistory': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': true,
                'fetchTransactionFees': true,
                'fetchUnderlyingAssets': true,
                'fetchVolatilityHistory': false,
                'fetchWithdrawals': true,
                'reduceMargin': true,
                'repayCrossMargin': true,
                'repayIsolatedMargin': true,
                'sandbox': true,
                'setLeverage': true,
                'setMarginMode': false,
                'setPositionMode': true,
                'signIn': false,
                'transfer': true,
                'withdraw': true,
            },
            'api': {
                'public': {
                    // all public endpoints 200r/10s per endpoint
                    'stock': {
                        'get': {
                            'symbols': { 'cost': 4 } as Endpoint<Dict>,
                            'symbols/detail': { 'cost': 4 } as Endpoint<Dict>,
                            'market/{symbol}/orderbook': { 'cost': 4 } as Endpoint<Dict>,
                            'exchanges': { 'cost': 4 } as Endpoint<Dict>,
                            'fee-rate': { 'cost': 4 } as Endpoint<Dict>,
                        },
                    },
                    'crossex': {
                        'get': {
                            'rule/symbols': { 'cost': 1 } as Endpoint<List>,
                            'rule/open_capacity': { 'cost': 1 } as Endpoint<List>,
                            'rule/risk_limits': { 'cost': 1 } as Endpoint<List>,
                            'transfers/coin': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'wallet': {
                        'get': {
                            'currency_chains': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'unified': {
                        'get': {
                            'currencies': { 'cost': 1 } as Endpoint<List>,
                            'history_loan_rate': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'spot': {
                        'get': {
                            'currencies': { 'cost': 1 } as Endpoint<List>,
                            'currencies/{currency}': { 'cost': 1 } as Endpoint<Dict>,
                            'currency_pairs': { 'cost': 1 } as Endpoint<List>,
                            'currency_pairs/{currency_pair}': { 'cost': 1 } as Endpoint<Dict>,
                            'tickers': { 'cost': 1 } as Endpoint<List>,
                            'order_book': { 'cost': 1 } as Endpoint<Dict>,
                            'trades': { 'cost': 1 } as Endpoint<List>,
                            'candlesticks': { 'cost': 1 } as Endpoint<List>,
                            'time': { 'cost': 1 } as Endpoint<Dict>,
                            'insurance_history': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'margin': {
                        'get': {
                            'uni/currency_pairs': { 'cost': 1 } as Endpoint<List>,
                            'uni/currency_pairs/{currency_pair}': { 'cost': 1 } as Endpoint<Dict>,
                            'loan_margin_tiers': { 'cost': 1 } as Endpoint<List>,
                            'currency_pairs': { 'cost': 1 } as Endpoint<List>, // deprecated
                            'currency_pairs/{currency_pair}': { 'cost': 1 } as Endpoint<Dict>, // deprecated
                            'funding_book': { 'cost': 1 } as Endpoint<List>, // deprecated
                            'cross/currencies': { 'cost': 1 } as Endpoint<List>, // deprecated
                            'cross/currencies/{currency}': { 'cost': 1 } as Endpoint<Dict>, // deprecated
                        },
                    },
                    'flash_swap': {
                        'get': {
                            'currency_pairs': { 'cost': 1 } as Endpoint<List>,
                            'currencies': { 'cost': 1 } as Endpoint<List>, // deprecated
                        },
                    },
                    'futures': {
                        'get': {
                            '{settle}/contracts': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/contracts/{contract}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/order_book': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/trades': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/candlesticks': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/premium_index': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/tickers': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/funding_rate': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/insurance': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/contract_stats': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/index_constituents/{index}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/liq_orders': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/risk_limit_tiers': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/adl_risk_states': { 'cost': 1 } as Endpoint<List>,
                        },
                        'post': {
                            '{settle}/funding_rates': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'delivery': {
                        'get': {
                            '{settle}/contracts': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/contracts/{contract}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/order_book': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/trades': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/candlesticks': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/tickers': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/insurance': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/risk_limit_tiers': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'options': {
                        'get': {
                            'underlyings': { 'cost': 1 } as Endpoint<List>,
                            'expirations': { 'cost': 1 } as Endpoint<List>,
                            'contracts': { 'cost': 1 } as Endpoint<List>,
                            'contracts/{contract}': { 'cost': 1 } as Endpoint<Dict>,
                            'settlements': { 'cost': 1 } as Endpoint<List>,
                            'settlements/{contract}': { 'cost': 1 } as Endpoint<Dict>,
                            'order_book': { 'cost': 1 } as Endpoint<Dict>,
                            'tickers': { 'cost': 1 } as Endpoint<List>,
                            'underlying/tickers/{underlying}': { 'cost': 1 } as Endpoint<Dict>,
                            'candlesticks': { 'cost': 1 } as Endpoint<List>,
                            'underlying/candlesticks': { 'cost': 1 } as Endpoint<List>,
                            'trades': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'earn': {
                        'get': {
                            'uni/currencies': { 'cost': 1 } as Endpoint<List>,
                            'uni/currencies/{currency}': { 'cost': 1 } as Endpoint<Dict>,
                            'dual/investment_plan': { 'cost': 1 } as Endpoint<List>,
                            'structured/products': { 'cost': 1 } as Endpoint<List>,
                            'dual/project-recommend': { 'cost': 1 } as Endpoint<List>,
                            'fixed-term/product': { 'cost': 1 } as Endpoint<List>,
                            'fixed-term/product/{asset}/list': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                    'loan': {
                        'get': {
                            'collateral/currencies': { 'cost': 1 } as Endpoint<List>,
                            'multi_collateral/currencies': { 'cost': 1 } as Endpoint<Dict>,
                            'multi_collateral/ltv': { 'cost': 1 } as Endpoint<Dict>,
                            'multi_collateral/fixed_rate': { 'cost': 1 } as Endpoint<List>,
                            'multi_collateral/current_rate': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                },
                'private': {
                    // private endpoints default is 150r/10s per endpoint
                    'stock': {
                        'get': {
                            'users/assets': { 'cost': 4 } as Endpoint<Dict>,
                            'orders': { 'cost': 4 } as Endpoint<Dict>,
                            'orders/history': { 'cost': 4 } as Endpoint<Dict>,
                            'orders/deals': { 'cost': 4 } as Endpoint<Dict>,
                            'positions': { 'cost': 4 } as Endpoint<Dict>,
                            'transactions': { 'cost': 4 } as Endpoint<Dict>,
                            'users/balance-records': { 'cost': 4 } as Endpoint<Dict>,
                        },
                        'post': {
                            'orders': { 'cost': 4 } as Endpoint<Dict>,
                            'positions/close': { 'cost': 4 } as Endpoint<Dict>,
                            'transactions': { 'cost': 4 } as Endpoint<Dict>,
                        },
                        'put': {
                            'users/margin-feature': { 'cost': 4 } as Endpoint<Dict>,
                            'orders/{order_id}': { 'cost': 4 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'orders': { 'cost': 4 } as Endpoint<Dict>,
                            'orders/{order_id}': { 'cost': 4 } as Endpoint<Dict>,
                        },
                    },
                    'crossex': {
                        'get': {
                            'transfers': { 'cost': 1 } as Endpoint<List>,
                            'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'accounts': { 'cost': 1 } as Endpoint<Dict>,
                            'positions/leverage': { 'cost': 1 } as Endpoint<Dict>,
                            'margin_positions/leverage': { 'cost': 1 } as Endpoint<Dict>,
                            'positions/margin_mode': { 'cost': 1 } as Endpoint<Dict>,
                            'interest_rate': { 'cost': 1 } as Endpoint<List>,
                            'fee': { 'cost': 1 } as Endpoint<List>,
                            'positions': { 'cost': 1 } as Endpoint<List>,
                            'security_positions': { 'cost': 1 } as Endpoint<List>,
                            'margin_positions': { 'cost': 1 } as Endpoint<List>,
                            'adl_rank': { 'cost': 1 } as Endpoint<List>,
                            'open_orders': { 'cost': 1 } as Endpoint<List>,
                            'history_orders': { 'cost': 1 } as Endpoint<List>,
                            'history_positions': { 'cost': 1 } as Endpoint<List>,
                            'history_margin_positions': { 'cost': 1 } as Endpoint<List>,
                            'history_margin_interests': { 'cost': 1 } as Endpoint<List>,
                            'history_trades': { 'cost': 1 } as Endpoint<List>,
                            'account_book': { 'cost': 1 } as Endpoint<List>,
                            'coin_discount_rate': { 'cost': 1 } as Endpoint<List>,
                            'market/tickers': { 'cost': 20 } as Endpoint<List>,
                            'market/funding_info': { 'cost': 20 } as Endpoint<List>,
                            'prediction/rule/symbols': { 'cost': 1 } as Endpoint<Dict | List>,
                            'fund_accounts': { 'cost': 1 } as Endpoint<Dict | List>,
                            'fund_account_book': { 'cost': 1 } as Endpoint<Dict | List>,
                            'prediction/orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'prediction/open_orders': { 'cost': 1 } as Endpoint<Dict | List>,
                            'prediction/history_orders': { 'cost': 1 } as Endpoint<Dict | List>,
                            'prediction/history_trades': { 'cost': 1 } as Endpoint<Dict | List>,
                            'prediction/positions': { 'cost': 1 } as Endpoint<Dict | List>,
                            'prediction/history_positions': { 'cost': 1 } as Endpoint<Dict | List>,
                        },
                        'post': {
                            'transfers': { 'cost': 20 } as Endpoint<Dict>,
                            'orders': { 'cost': 2 } as Endpoint<Dict>,
                            'batch_cancel_orders': { 'cost': 2 } as Endpoint<List>,
                            'convert/quote': { 'cost': 20 } as Endpoint<Dict>,
                            'convert/orders': { 'cost': 20 } as Endpoint<Dict>,
                            'positions/leverage': { 'cost': 2 } as Endpoint<Dict>,
                            'margin_positions/leverage': { 'cost': 2 } as Endpoint<Dict>,
                            'position': { 'cost': 20 } as Endpoint<Dict>,
                            'positions/margin_mode': { 'cost': 2 } as Endpoint<Dict>,
                            'positions/margin': { 'cost': 2 } as Endpoint<Dict>,
                            'prediction/orders': { 'cost': 2 } as Endpoint<Dict>,
                        },
                        'put': {
                            'orders/{order_id}': { 'cost': 2 } as Endpoint<Dict>,
                            'accounts': { 'cost': 12 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'orders/{order_id}': { 'cost': 2 } as Endpoint<Dict>,
                            'prediction/orders/{order_id}': { 'cost': 2 } as Endpoint<Dict>,
                        },
                    },
                    'withdrawals': {
                        'post': {
                            'withdrawals': { 'cost': 20 } as Endpoint<Dict>, // 1r/s cost = 20 / 1 = 20
                            'push': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'withdrawals/{withdrawal_id}': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'wallet': {
                        'get': {
                            'deposit_address': { 'cost': 1 } as Endpoint<Dict>,
                            'withdrawals': { 'cost': 1 } as Endpoint<List>,
                            'deposits': { 'cost': 1 } as Endpoint<List>,
                            'sub_account_transfers': { 'cost': 1 } as Endpoint<List>,
                            'order_status': { 'cost': 1 } as Endpoint<Dict>,
                            'withdraw_status': { 'cost': 1 } as Endpoint<List>,
                            'sub_account_balances': { 'cost': 2.5 } as Endpoint<List>,
                            'sub_account_margin_balances': { 'cost': 2.5 } as Endpoint<List>,
                            'sub_account_futures_balances': { 'cost': 2.5 } as Endpoint<List>,
                            'sub_account_cross_margin_balances': { 'cost': 2.5 } as Endpoint<List>,
                            'saved_address': { 'cost': 1 } as Endpoint<List>,
                            'fee': { 'cost': 1 } as Endpoint<Dict>,
                            'total_balance': { 'cost': 2.5 } as Endpoint<Dict>,
                            'small_balance': { 'cost': 1 } as Endpoint<List>,
                            'small_balance_history': { 'cost': 1 } as Endpoint<List>,
                            'push': { 'cost': 1 } as Endpoint<List>,
                            'getLowCapExchangeList': { 'cost': 1 } as Endpoint<List>,
                            'transfers': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'transfers': { 'cost': 2.5 } as Endpoint<Dict>, // 8r/s cost = 20 / 8 = 2.5
                            'sub_account_transfers': { 'cost': 2.5 } as Endpoint<Dict>,
                            'sub_account_to_sub_account': { 'cost': 2.5 } as Endpoint<Dict>,
                            'small_balance': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'subAccounts': {
                        'get': {
                            'sub_accounts': { 'cost': 2.5 } as Endpoint<List>,
                            'sub_accounts/{user_id}': { 'cost': 2.5 } as Endpoint<Dict>,
                            'sub_accounts/{user_id}/keys': { 'cost': 2.5 } as Endpoint<List>,
                            'sub_accounts/{user_id}/keys/{key}': { 'cost': 2.5 } as Endpoint<Dict>,
                        },
                        'post': {
                            'sub_accounts': { 'cost': 2.5 } as Endpoint<Dict>,
                            'sub_accounts/{user_id}/keys': { 'cost': 2.5 } as Endpoint<Dict>,
                            'sub_accounts/{user_id}/lock': { 'cost': 2.5 } as Endpoint<Dict>,
                            'sub_accounts/{user_id}/unlock': { 'cost': 2.5 } as Endpoint<Dict>,
                        },
                        'put': {
                            'sub_accounts/{user_id}/keys/{key}': { 'cost': 2.5 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'sub_accounts/{user_id}/keys/{key}': { 'cost': 2.5 } as Endpoint<Dict>,
                        },
                    },
                    'unified': {
                        'get': {
                            'accounts': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'borrowable': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'transferable': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'transferables': { 'cost': 20 / 15 } as Endpoint<List>,
                            'batch_borrowable': { 'cost': 20 / 15 } as Endpoint<List>,
                            'loans': { 'cost': 20 / 15 } as Endpoint<List>,
                            'loan_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'interest_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'risk_units': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'unified_mode': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'estimate_rate': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'currency_discount_tiers': { 'cost': 20 / 15 } as Endpoint<List>,
                            'loan_margin_tiers': { 'cost': 20 / 15 } as Endpoint<List>,
                            'leverage/user_currency_config': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'leverage/user_currency_setting': { 'cost': 20 / 15 } as Endpoint<List>,
                            'delta_neutral': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'estimated_quick_repayment': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'account_mode': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                        'post': {
                            'loans': { 'cost': 200 / 15 } as Endpoint<Dict>, // 15r/10s cost = 20 / 1.5 = 13.33
                            'portfolio_calculator': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'leverage/user_currency_setting': { 'cost': 20 / 15 } as Endpoint<List>,
                            'collateral_currencies': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'delta_neutral': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'leverage/user_setting': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'quick_repayment': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'account_mode': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                        'put': {
                            'unified_mode': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                    },
                    'spot': {
                        // default is 200r/10s
                        'get': {
                            'fee': { 'cost': 1 } as Endpoint<Dict>,
                            'batch_fee': { 'cost': 1 } as Endpoint<Dict>,
                            'accounts': { 'cost': 1 } as Endpoint<List>,
                            'account_book': { 'cost': 1 } as Endpoint<List>,
                            'open_orders': { 'cost': 1 } as Endpoint<List>,
                            'orders': { 'cost': 1 } as Endpoint<List>,
                            'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'my_trades': { 'cost': 1 } as Endpoint<List>,
                            'price_orders': { 'cost': 1 } as Endpoint<List>,
                            'price_orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'pov_orders': { 'cost': 1 } as Endpoint<List>,
                            'pov_orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'batch_orders': { 'cost': 0.4 } as Endpoint<List>,
                            'cross_liquidate_orders': { 'cost': 1 } as Endpoint<Dict>,
                            'orders': { 'cost': 0.4 } as Endpoint<Dict>,
                            'cancel_batch_orders': { 'cost': 20 / 75 } as Endpoint<List>,
                            'countdown_cancel_all': { 'cost': 20 / 75 } as Endpoint<Dict>,
                            'amend_batch_orders': { 'cost': 0.4 } as Endpoint<List>,
                            'price_orders': { 'cost': 0.4 } as Endpoint<Dict>,
                            'pov_orders': { 'cost': 0.4 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'orders': { 'cost': 20 / 75 } as Endpoint<List>,
                            'orders/{order_id}': { 'cost': 20 / 75 } as Endpoint<Dict>,
                            'price_orders': { 'cost': 20 / 75 } as Endpoint<List>,
                            'price_orders/{order_id}': { 'cost': 20 / 75 } as Endpoint<Dict>,
                            'pov_orders': { 'cost': 20 / 75 } as Endpoint<List>,
                            'pov_orders/{order_id}': { 'cost': 20 / 75 } as Endpoint<Dict>,
                        },
                        'patch': {
                            'orders/{order_id}': { 'cost': 0.4 } as Endpoint<Dict>,
                        },
                    },
                    'margin': {
                        'get': {
                            'accounts': { 'cost': 20 / 15 } as Endpoint<List>,
                            'account_book': { 'cost': 20 / 15 } as Endpoint<List>,
                            'funding_accounts': { 'cost': 20 / 15 } as Endpoint<List>,
                            'auto_repay': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'transferable': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'uni/estimate_rate': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'uni/loans': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/loan_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/interest_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/borrowable': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'user/loan_margin_tiers': { 'cost': 20 / 15 } as Endpoint<List>,
                            'user/account': { 'cost': 20 / 15 } as Endpoint<List>,
                            'loans': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'loans/{loan_id}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'loans/{loan_id}/repayment': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'loan_records': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'loan_records/{loan_record_id}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'borrowable': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/accounts': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/account_book': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'cross/loans': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'cross/loans/{loan_id}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/repayments': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'cross/interest_records': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'cross/transferable': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/estimate_rate': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/borrowable': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                        'post': {
                            'auto_repay': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'uni/loans': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'leverage/user_market_setting': { 'cost': 20 / 15 } as Endpoint<List>,
                            'loans': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'merged_loans': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'loans/{loan_id}/repayment': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/loans': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'cross/repayments': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                        },
                        'patch': {
                            'loans/{loan_id}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'loan_records/{loan_record_id}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                        'delete': {
                            'loans/{loan_id}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                    },
                    'flash_swap': {
                        'get': {
                            'orders': { 'cost': 1 } as Endpoint<List>,
                            'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'orders': { 'cost': 1 } as Endpoint<Dict>,
                            'orders/preview': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'futures': {
                        'get': {
                            '{settle}/accounts': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/account_book': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/positions': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/positions/{contract}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/get_leverage/{contract}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/dual_comp/positions/{contract}': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/orders': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/orders_timerange': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/my_trades': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/my_trades_timerange': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/position_close': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/liquidates': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/auto_deleverages': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/fee': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/risk_limit_table': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/price_orders': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/price_orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/trail/list': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/autoorder/v1/trail/detail': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/trail/change_log': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/autoorder/v1/chase/list': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/autoorder/v1/chase/detail': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            '{settle}/positions/{contract}/margin': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/positions/{contract}/leverage': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/positions/{contract}/set_leverage': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/positions/{contract}/risk_limit': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/positions/cross_mode': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/dual_comp/positions/cross_mode': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/dual_mode': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/set_position_mode': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/dual_comp/positions/{contract}/margin': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/dual_comp/positions/{contract}/leverage': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/dual_comp/positions/{contract}/risk_limit': { 'cost': 1 } as Endpoint<List>,
                            '{settle}/orders': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/batch_orders': { 'cost': 0.4 } as Endpoint<List>,
                            '{settle}/countdown_cancel_all': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/batch_cancel_orders': { 'cost': 0.4 } as Endpoint<List>,
                            '{settle}/batch_amend_orders': { 'cost': 0.4 } as Endpoint<List>,
                            '{settle}/bbo_orders': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/price_orders': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/trail/create': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/trail/stop': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/trail/stop_all': { 'cost': 0.4 } as Endpoint<List>,
                            '{settle}/autoorder/v1/trail/update': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/chase/create': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/chase/stop': { 'cost': 0.4 } as Endpoint<Dict>,
                            '{settle}/autoorder/v1/chase/stop_all': { 'cost': 0.4 } as Endpoint<List>,
                        },
                        'put': {
                            '{settle}/orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                            '{settle}/price_orders/amend/{order_id}': { 'cost': 1 } as Endpoint<Dict | string>,
                            '{settle}/price_orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'delete': {
                            '{settle}/orders': { 'cost': 20 / 75 } as Endpoint<List>,
                            '{settle}/orders/{order_id}': { 'cost': 20 / 75 } as Endpoint<Dict>,
                            '{settle}/price_orders': { 'cost': 20 / 75 } as Endpoint<List>,
                            '{settle}/price_orders/{order_id}': { 'cost': 20 / 75 } as Endpoint<Dict>,
                        },
                    },
                    'delivery': {
                        'get': {
                            '{settle}/accounts': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/account_book': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/positions': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/positions/{contract}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/my_trades': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/position_close': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/liquidates': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/settlements': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/price_orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/price_orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'post': {
                            '{settle}/positions/{contract}/margin': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/positions/{contract}/leverage': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/positions/{contract}/risk_limit': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/orders': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/price_orders': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'delete': {
                            '{settle}/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            '{settle}/price_orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            '{settle}/price_orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                    },
                    'options': {
                        'get': {
                            'my_settlements': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'accounts': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'account_book': { 'cost': 20 / 15 } as Endpoint<List>,
                            'positions': { 'cost': 20 / 15 } as Endpoint<List>,
                            'positions/{contract}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'position_close': { 'cost': 20 / 15 } as Endpoint<List>,
                            'orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'my_trades': { 'cost': 20 / 15 } as Endpoint<List>,
                            'mmp': { 'cost': 20 / 15 } as Endpoint<List>,
                        },
                        'post': {
                            'orders': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'countdown_cancel_all': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'mmp': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'mmp/reset': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'put': {
                            'orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                    },
                    'earn': {
                        'get': {
                            'uni/lends': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/lend_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/interests/{currency}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'uni/interest_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/interest_status/{currency}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'uni/chart': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/rate': { 'cost': 20 / 15 } as Endpoint<List>,
                            'staking/eth2/rate_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'dual/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'dual/balance': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'structured/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'staking/coins': { 'cost': 20 / 15 } as Endpoint<List>,
                            'staking/order_list': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'staking/award_list': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'staking/assets': { 'cost': 20 / 15 } as Endpoint<List>,
                            'dual/order-refund-preview': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'fixed-term/user/lend': { 'cost': 20 / 15 } as Endpoint<List>,
                            'fixed-term/user/history': { 'cost': 20 / 15 } as Endpoint<List>,
                            'autoinvest/coins': { 'cost': 20 / 15 } as Endpoint<List>,
                            'autoinvest/config': { 'cost': 20 / 15 } as Endpoint<List>,
                            'autoinvest/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'autoinvest/plans/detail': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'autoinvest/plans/list_info': { 'cost': 20 / 15 } as Endpoint<List>,
                            'autoinvest/plans/records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'uni/currencies': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'uni/currencies/{currency}': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                        'post': {
                            'uni/lends': { 'cost': 20 / 15 } as Endpoint<List>,
                            'staking/eth2/swap': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'dual/orders': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'structured/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'staking/swap': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'dual/order-refund': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'dual/modify-order-reinvest': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'fixed-term/user/lend': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'fixed-term/user/pre-redeem': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'autoinvest/min_invest_amount': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'autoinvest/plans/add_position': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'autoinvest/plans/create': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'autoinvest/plans/stop': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'autoinvest/plans/update': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'put': {
                            'uni/interest_reinvest': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                        },
                        'patch': {
                            'uni/lends': { 'cost': 20 / 15 } as Endpoint<List>,
                        },
                    },
                    'loan': {
                        'get': {
                            'collateral/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'collateral/orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'collateral/repay_records': { 'cost': 20 / 15 } as Endpoint<List>,
                            'collateral/collaterals': { 'cost': 20 / 15 } as Endpoint<List>,
                            'collateral/total_amount': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'collateral/ltv': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'multi_collateral/orders': { 'cost': 20 / 15 } as Endpoint<List>,
                            'multi_collateral/orders/{order_id}': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'multi_collateral/repay': { 'cost': 20 / 15 } as Endpoint<List>,
                            'multi_collateral/mortgage': { 'cost': 20 / 15 } as Endpoint<List>,
                            'multi_collateral/currency_quota': { 'cost': 20 / 15 } as Endpoint<List>,
                            'collateral/currencies': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'multi_collateral/currencies': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'multi_collateral/ltv': { 'cost': 20 / 15 } as Endpoint<Dict>, // deprecated
                            'multi_collateral/fixed_rate': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                            'multi_collateral/current_rate': { 'cost': 20 / 15 } as Endpoint<List>, // deprecated
                        },
                        'post': {
                            'collateral/orders': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'collateral/repay': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'collateral/collaterals': { 'cost': 20 / 15 } as Endpoint<List>,
                            'multi_collateral/orders': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'multi_collateral/repay': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'multi_collateral/mortgage': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                    },
                    'account': {
                        'get': {
                            'detail': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'main_keys': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'rate_limit': { 'cost': 20 / 15 } as Endpoint<List>,
                            'stp_groups': { 'cost': 20 / 15 } as Endpoint<List>,
                            'stp_groups/{stp_id}/users': { 'cost': 20 / 15 } as Endpoint<List>,
                            'stp_groups/debit_fee': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'debit_fee': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'post': {
                            'stp_groups': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'stp_groups/{stp_id}/users': { 'cost': 20 / 15 } as Endpoint<List>,
                            'debit_fee': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'stp_groups/{stp_id}/users': { 'cost': 20 / 15 } as Endpoint<List>,
                        },
                    },
                    'rebate': {
                        'get': {
                            'agency/transaction_history': { 'cost': 20 / 15 } as Endpoint<List>,
                            'agency/commission_history': { 'cost': 20 / 15 } as Endpoint<List>,
                            'partner/transaction_history': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'partner/commission_history': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'partner/sub_list': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'broker/commission_history': { 'cost': 20 / 15 } as Endpoint<List>,
                            'broker/transaction_history': { 'cost': 20 / 15 } as Endpoint<List>,
                            'user/info': { 'cost': 20 / 15 } as Endpoint<List>,
                            'user/sub_relation': { 'cost': 20 / 15 } as Endpoint<Dict>,
                            'partner/data/aggregated': { 'cost': 20 / 15 } as Endpoint<Dict>,
                        },
                    },
                    'otc': {
                        'get': {
                            'get_user_def_bank': { 'cost': 1 } as Endpoint<Dict>,
                            'order/list': { 'cost': 1 } as Endpoint<Dict>,
                            'stable_coin/order/detail': { 'cost': 1 } as Endpoint<Dict>,
                            'stable_coin/order/list': { 'cost': 1 } as Endpoint<Dict>,
                            'order/detail': { 'cost': 1 } as Endpoint<Dict>,
                            'bank/list': { 'cost': 1 } as Endpoint<List>,
                            'bank/bank_supplement_checklist': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'quote': { 'cost': 1 } as Endpoint<Dict>,
                            'order/create': { 'cost': 1 } as Endpoint<Dict>,
                            'stable_coin/order/create': { 'cost': 1 } as Endpoint<Dict>,
                            'order/paid': { 'cost': 1 } as Endpoint<Dict>,
                            'order/cancel': { 'cost': 1 } as Endpoint<Dict>,
                            'bank/create': { 'cost': 1 } as Endpoint<Dict>,
                            'bank/delete': { 'cost': 1 } as Endpoint<Dict>,
                            'bank/set_default': { 'cost': 1 } as Endpoint<Dict>,
                            'bank/personal/bank_supplement': { 'cost': 1 } as Endpoint<Dict>,
                            'bank/enterprise/bank_supplement': { 'cost': 1 } as Endpoint<Dict>,
                            'upload/pre_upload': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
            },
            'timeframes': {
                '10s': '10s',
                '1m': '1m',
                '5m': '5m',
                '15m': '15m',
                '30m': '30m',
                '1h': '1h',
                '2h': '2h',
                '4h': '4h',
                '8h': '8h',
                '1d': '1d',
                '7d': '7d',
                '1w': '7d',
            },
            // copied from gatev2
            'commonCurrencies': {
                'ORT': 'XREATORS',
                'ASS': 'ASSF',
                '88MPH': 'MPH',
                'AXIS': 'AXISDEFI',
                'BIFI': 'BITCOINFILE',
                'BOX': 'DEFIBOX',
                'BYN': 'BEYONDFI',
                'EGG': 'GOOSEFINANCE',
                'GTC': 'GAMECOM', // conflict with Gitcoin and Gastrocoin
                'GTC_HT': 'GAMECOM_HT',
                'GTC_BSC': 'GAMECOM_BSC',
                'HIT': 'HITCHAIN',
                'MM': 'MILLION', // conflict with MilliMeter
                'MPH': 'MORPHER', // conflict with 88MPH
                'NANO': 'XNO',
                'XNO': 'XNOETH', // Gate's disabled ETH-chain row, so that XNO always resolves to NANO (Nano)
                'POINT': 'GATEPOINT',
                'RAI': 'RAIREFLEXINDEX', // conflict with RAI Finance
                'SBTC': 'SUPERBITCOIN',
                'TNC': 'TRINITYNETWORKCREDIT',
                'VAI': 'VAIOT',
                'TRAC': 'TRACO', // conflict with OriginTrail (TRAC)
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
            },
            'headers': {
                'X-Gate-Channel-Id': 'ccxt',
            },
            'options': {
                'timeDifference': 0, // the difference between system clock and exchange clock
                'adjustForTimeDifference': false, // controls the adjustment logic upon instantiation
                'sandboxMode': false,
                'unifiedAccount': undefined,
                'createOrder': {
                    'expiration': 86400, // for conditional orders
                },
                'fetchOrderBook': {
                    'maxSpotLimit': 1000, // the spot depth cap accepted by the venue, overriden in gateeu
                },
                'createMarketBuyOrderRequiresPrice': true,
                'networks': {
                    'BTC': 'BTC',
                    'BRC20': 'BTCBRC', // for eg: ORDI, RATS, ...
                    'ERC20': 'ETH',
                    'TRC20': 'TRX',
                    'HECO': 'HT',
                    'HRC20': 'HT',
                    'BEP20': 'BSC',
                    'SOL': 'SOL',
                    'MATIC': 'MATIC',
                    'OPTIMISM': 'OPETH',
                    'ADA': 'ADA', // CARDANO
                    'AVAXC': 'AVAX_C',
                    'NEAR': 'NEAR',
                    'ARBITRUM': 'ARBEVM',
                    'ARBITRUM_NOVA': 'ARBNOVA',
                    'BASE': 'BASEEVM',
                    'SUI': 'SUI',
                    'CRC20': 'CRO',
                    'CRO': 'CRO',
                    'APT': 'APT',
                    'SCROLL': 'SCROLLETH',
                    'TAIKO': 'TAIKOETH',
                    'HYPE': 'HYPE',
                    'ALGO': 'ALGO',
                    // KAVA: ['KAVA', 'KAVAEVM']
                    // SEI: ['SEI', 'SEIEVM']
                    'LINEA': 'LINEAETH',
                    'BLAST': 'BLASTETH',
                    'XLM': 'XLM',
                    'RSK': 'RBTC',
                    'TON': 'TON',
                    'MNT': 'MNT',
                    // 'RUNE': 'BTCRUNES', probably, cant verify atm
                    'CELO': 'CELO',
                    'HBAR': 'HBAR',
                    // 'FTM': SONIC REBRAND, todo
                    'ZKSYNC': 'ZKSERA', // unified code is ZKSYNC, raw chain id is ZKSERA, see https://github.com/ccxt/ccxt/issues/23989
                    'KLAY': 'KLAY',
                    'EOS': 'EOS',
                    'ACA': 'ACA',
                    // TLOS: ['TLOS', 'TLOSEVM']
                    // ASTR: ['ASTR', 'ASTREVM']
                    // CFX: ['CFX', 'CFXEVM']
                    'XTZ': 'XTZ',
                    'EGLD': 'EGLD',
                    'GLMR': 'GLMR',
                    'AURORA': 'AURORAEVM',
                    // others
                    'KON': 'KONET',
                    'GATECHAIN': 'GTEVM',
                    'KUSAMA': 'KSMSM',
                    'OKC': 'OKT',
                    'POLKADOT': 'DOTSM', // todo: DOT for main DOT
                    'LUNA': 'LUNC',
                },
                'networksById': {
                    'OPETH': 'OP',
                    'ETH': 'ERC20', // for GOlang
                    'ERC20': 'ERC20',
                    'TRX': 'TRC20',
                    'TRC20': 'TRC20',
                    'HT': 'HRC20',
                    'HECO': 'HRC20',
                    'BSC': 'BEP20',
                    'BEP20': 'BEP20',
                    'POLYGON': 'MATIC',
                    'POL': 'MATIC',
                },
                'timeInForce': {
                    'GTC': 'gtc',
                    'IOC': 'ioc',
                    'PO': 'poc',
                    'POC': 'poc',
                    'FOK': 'fok',
                },
                'accountsByType': {
                    'funding': 'spot',
                    'spot': 'spot',
                    'margin': 'margin',
                    'cross_margin': 'cross_margin',
                    'cross': 'cross_margin',
                    'isolated': 'margin',
                    'swap': 'futures',
                    'future': 'delivery',
                    'futures': 'futures',
                    'delivery': 'delivery',
                    'option': 'options',
                    'options': 'options',
                },
                'fetchMarkets': {
                    'types': [ 'spot', 'swap', 'future', 'option' ],
                },
                'swap': {
                    'fetchMarkets': {
                        'settlementCurrencies': [ 'usdt', 'btc' ],
                    },
                },
                'future': {
                    'fetchMarkets': {
                        'settlementCurrencies': [ 'usdt' ],
                    },
                },
            },
            'features': {
                'default': {
                    'sandbox': true,
                    'createOrder': {
                        'marginMode': true,
                        'triggerPrice': true,
                        'triggerDirection': true, // todo: implementation edit needed
                        'triggerPriceType': undefined,
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'IOC': true,
                            'FOK': true,
                            'PO': true,
                            'GTD': false,
                        },
                        'hedged': false,
                        'trailing': false,
                        'iceberg': true, // todo implement
                        'selfTradePrevention': true, // todo implement
                        'leverage': false,
                        'marketBuyByCost': true,
                        'marketBuyRequiresPrice': true,
                    },
                    'createOrders': {
                        'max': 40, // NOTE! max 10 per symbol
                    },
                    'fetchMyTrades': {
                        'marginMode': true,
                        'limit': 1000,
                        'daysBack': undefined,
                        'untilDays': 30,
                        'symbolRequired': false,
                    },
                    'fetchOrder': {
                        'marginMode': false,
                        'trigger': true,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOpenOrders': {
                        'marginMode': true,
                        'trigger': true,
                        'trailing': false,
                        'limit': 100,
                        'symbolRequired': false,
                    },
                    'fetchOrders': undefined,
                    'fetchClosedOrders': {
                        'marginMode': true,
                        'trigger': true,
                        'trailing': false,
                        'limit': 100,
                        'untilDays': 30,
                        'daysBack': undefined,
                        'daysBackCanceled': undefined,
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
                    'extends': 'spot',
                    'createOrder': {
                        'marginMode': false,
                        'triggerPriceType': {
                            'last': true,
                            'mark': true,
                            'index': true,
                        },
                    },
                    'createOrders': {
                        'max': 10,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'untilDays': undefined,
                    },
                    'fetchOpenOrders': {
                        'marginMode': false,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'untilDays': undefined,
                        'limit': 1000,
                    },
                    'fetchOHLCV': {
                        'limit': 1999,
                    },
                },
                'swap': {
                    'linear': {
                        'extends': 'forDerivatives',
                        'fetchOHLCV': {
                            'volume': 'contracts',
                        },
                    },
                    'inverse': {
                        'extends': 'forDerivatives',
                    },
                },
                'future': {
                    'linear': {
                        'extends': 'forDerivatives',
                    },
                    'inverse': {
                        'extends': 'forDerivatives',
                    },
                },
            },
            'precisionMode': TICK_SIZE,
            'fees': {
                'trading': {
                    'tierBased': true,
                    'feeSide': 'get',
                    'percentage': true,
                    'maker': this.parseNumber ('0.002'),
                    'taker': this.parseNumber ('0.002'),
                    'tiers': {
                        // volume is in BTC
                        'maker': [
                            [ this.parseNumber ('0'), this.parseNumber ('0.002') ],
                            [ this.parseNumber ('1.5'), this.parseNumber ('0.00185') ],
                            [ this.parseNumber ('3'), this.parseNumber ('0.00175') ],
                            [ this.parseNumber ('6'), this.parseNumber ('0.00165') ],
                            [ this.parseNumber ('12.5'), this.parseNumber ('0.00155') ],
                            [ this.parseNumber ('25'), this.parseNumber ('0.00145') ],
                            [ this.parseNumber ('75'), this.parseNumber ('0.00135') ],
                            [ this.parseNumber ('200'), this.parseNumber ('0.00125') ],
                            [ this.parseNumber ('500'), this.parseNumber ('0.00115') ],
                            [ this.parseNumber ('1250'), this.parseNumber ('0.00105') ],
                            [ this.parseNumber ('2500'), this.parseNumber ('0.00095') ],
                            [ this.parseNumber ('3000'), this.parseNumber ('0.00085') ],
                            [ this.parseNumber ('6000'), this.parseNumber ('0.00075') ],
                            [ this.parseNumber ('11000'), this.parseNumber ('0.00065') ],
                            [ this.parseNumber ('20000'), this.parseNumber ('0.00055') ],
                            [ this.parseNumber ('40000'), this.parseNumber ('0.00055') ],
                            [ this.parseNumber ('75000'), this.parseNumber ('0.00055') ],
                        ],
                        'taker': [
                            [ this.parseNumber ('0'), this.parseNumber ('0.002') ],
                            [ this.parseNumber ('1.5'), this.parseNumber ('0.00195') ],
                            [ this.parseNumber ('3'), this.parseNumber ('0.00185') ],
                            [ this.parseNumber ('6'), this.parseNumber ('0.00175') ],
                            [ this.parseNumber ('12.5'), this.parseNumber ('0.00165') ],
                            [ this.parseNumber ('25'), this.parseNumber ('0.00155') ],
                            [ this.parseNumber ('75'), this.parseNumber ('0.00145') ],
                            [ this.parseNumber ('200'), this.parseNumber ('0.00135') ],
                            [ this.parseNumber ('500'), this.parseNumber ('0.00125') ],
                            [ this.parseNumber ('1250'), this.parseNumber ('0.00115') ],
                            [ this.parseNumber ('2500'), this.parseNumber ('0.00105') ],
                            [ this.parseNumber ('3000'), this.parseNumber ('0.00095') ],
                            [ this.parseNumber ('6000'), this.parseNumber ('0.00085') ],
                            [ this.parseNumber ('11000'), this.parseNumber ('0.00075') ],
                            [ this.parseNumber ('20000'), this.parseNumber ('0.00065') ],
                            [ this.parseNumber ('40000'), this.parseNumber ('0.00065') ],
                            [ this.parseNumber ('75000'), this.parseNumber ('0.00065') ],
                        ],
                    },
                },
                'swap': {
                    'tierBased': true,
                    'feeSide': 'base',
                    'percentage': true,
                    'maker': this.parseNumber ('0.0'),
                    'taker': this.parseNumber ('0.0005'),
                    'tiers': {
                        'maker': [
                            [ this.parseNumber ('0'), this.parseNumber ('0.0000') ],
                            [ this.parseNumber ('1.5'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('3'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('6'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('12.5'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('25'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('75'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('200'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('500'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('1250'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('2500'), this.parseNumber ('-0.00005') ],
                            [ this.parseNumber ('3000'), this.parseNumber ('-0.00008') ],
                            [ this.parseNumber ('6000'), this.parseNumber ('-0.01000') ],
                            [ this.parseNumber ('11000'), this.parseNumber ('-0.01002') ],
                            [ this.parseNumber ('20000'), this.parseNumber ('-0.01005') ],
                            [ this.parseNumber ('40000'), this.parseNumber ('-0.02000') ],
                            [ this.parseNumber ('75000'), this.parseNumber ('-0.02005') ],
                        ],
                        'taker': [
                            [ this.parseNumber ('0'), this.parseNumber ('0.00050') ],
                            [ this.parseNumber ('1.5'), this.parseNumber ('0.00048') ],
                            [ this.parseNumber ('3'), this.parseNumber ('0.00046') ],
                            [ this.parseNumber ('6'), this.parseNumber ('0.00044') ],
                            [ this.parseNumber ('12.5'), this.parseNumber ('0.00042') ],
                            [ this.parseNumber ('25'), this.parseNumber ('0.00040') ],
                            [ this.parseNumber ('75'), this.parseNumber ('0.00038') ],
                            [ this.parseNumber ('200'), this.parseNumber ('0.00036') ],
                            [ this.parseNumber ('500'), this.parseNumber ('0.00034') ],
                            [ this.parseNumber ('1250'), this.parseNumber ('0.00032') ],
                            [ this.parseNumber ('2500'), this.parseNumber ('0.00030') ],
                            [ this.parseNumber ('3000'), this.parseNumber ('0.00030') ],
                            [ this.parseNumber ('6000'), this.parseNumber ('0.00030') ],
                            [ this.parseNumber ('11000'), this.parseNumber ('0.00030') ],
                            [ this.parseNumber ('20000'), this.parseNumber ('0.00030') ],
                            [ this.parseNumber ('40000'), this.parseNumber ('0.00030') ],
                            [ this.parseNumber ('75000'), this.parseNumber ('0.00030') ],
                        ],
                    },
                },
            },
            // https://www.gate.com/docs/developers/apiv4/en/#label-list
            'exceptions': {
                'exact': {
                    'INVALID_PARAM_VALUE': BadRequest, // {"label":"INVALID_PARAM_VALUE","message":"Your order size 0.003749448 USDT is too small. The minimum is 3 USDT"} or {"label":"INVALID_PARAM_VALUE","message":"Candlestick too long ago. Maximum 10000 points ago are allowed"}
                    'INVALID_PROTOCOL': BadRequest,
                    'INVALID_ARGUMENT': BadRequest,
                    'INVALID_REQUEST_BODY': BadRequest,
                    'MISSING_REQUIRED_PARAM': ArgumentsRequired,
                    'BAD_REQUEST': BadRequest,
                    'INVALID_CONTENT_TYPE': BadRequest,
                    'NOT_ACCEPTABLE': BadRequest,
                    'METHOD_NOT_ALLOWED': BadRequest,
                    'NOT_FOUND': ExchangeError,
                    'AUTHENTICATION_FAILED': AuthenticationError,
                    'INVALID_CREDENTIALS': AuthenticationError,
                    'INVALID_KEY': AuthenticationError,
                    'IP_FORBIDDEN': AuthenticationError,
                    'READ_ONLY': PermissionDenied,
                    'INVALID_SIGNATURE': AuthenticationError,
                    'MISSING_REQUIRED_HEADER': AuthenticationError,
                    'REQUEST_EXPIRED': AuthenticationError,
                    'ACCOUNT_LOCKED': AccountSuspended,
                    'FORBIDDEN': PermissionDenied,
                    'SUB_ACCOUNT_NOT_FOUND': ExchangeError,
                    'SUB_ACCOUNT_LOCKED': AccountSuspended,
                    'MARGIN_BALANCE_EXCEPTION': ExchangeError,
                    'MARGIN_TRANSFER_FAILED': ExchangeError,
                    'TOO_MUCH_FUTURES_AVAILABLE': ExchangeError,
                    'FUTURES_BALANCE_NOT_ENOUGH': InsufficientFunds,
                    'ACCOUNT_EXCEPTION': ExchangeError,
                    'SUB_ACCOUNT_TRANSFER_FAILED': ExchangeError,
                    'ADDRESS_NOT_USED': ExchangeError,
                    'TOO_FAST': RateLimitExceeded,
                    'WITHDRAWAL_OVER_LIMIT': ExchangeError,
                    'API_WITHDRAW_DISABLED': ExchangeNotAvailable,
                    'INVALID_WITHDRAW_ID': ExchangeError,
                    'INVALID_WITHDRAW_CANCEL_STATUS': ExchangeError,
                    'INVALID_PRECISION': InvalidOrder,
                    'INVALID_CURRENCY': BadSymbol,
                    'INVALID_CURRENCY_PAIR': BadSymbol,
                    'POC_FILL_IMMEDIATELY': OrderImmediatelyFillable, // {"label":"POC_FILL_IMMEDIATELY","message":"Order would match and take immediately so its cancelled"}
                    'ORDER_NOT_FOUND': OrderNotFound,
                    'CLIENT_ID_NOT_FOUND': OrderNotFound,
                    'ORDER_CLOSED': InvalidOrder,
                    'ORDER_CANCELLED': InvalidOrder,
                    'QUANTITY_NOT_ENOUGH': InvalidOrder,
                    'BALANCE_NOT_ENOUGH': InsufficientFunds,
                    'MARGIN_NOT_SUPPORTED': InvalidOrder,
                    'MARGIN_BALANCE_NOT_ENOUGH': InsufficientFunds,
                    'AMOUNT_TOO_LITTLE': InvalidOrder,
                    'AMOUNT_TOO_MUCH': InvalidOrder,
                    'REPEATED_CREATION': InvalidOrder,
                    'LOAN_NOT_FOUND': OrderNotFound,
                    'LOAN_RECORD_NOT_FOUND': OrderNotFound,
                    'NO_MATCHED_LOAN': ExchangeError,
                    'NOT_MERGEABLE': ExchangeError,
                    'REPAY_TOO_MUCH': ExchangeError,
                    'TOO_MANY_CURRENCY_PAIRS': InvalidOrder,
                    'TOO_MANY_ORDERS': InvalidOrder,
                    'TOO_MANY_REQUESTS': RateLimitExceeded,
                    'MIXED_ACCOUNT_TYPE': InvalidOrder,
                    'AUTO_BORROW_TOO_MUCH': ExchangeError,
                    'TRADE_RESTRICTED': InsufficientFunds,
                    'USER_NOT_FOUND': AccountNotEnabled,
                    'CONTRACT_NO_COUNTER': ExchangeError,
                    'CONTRACT_NOT_FOUND': BadSymbol,
                    'RISK_LIMIT_EXCEEDED': ExchangeError,
                    'INSUFFICIENT_AVAILABLE': InsufficientFunds,
                    'LIQUIDATE_IMMEDIATELY': InvalidOrder,
                    'LEVERAGE_TOO_HIGH': InvalidOrder,
                    'LEVERAGE_TOO_LOW': InvalidOrder,
                    'ORDER_NOT_OWNED': ExchangeError,
                    'ORDER_FINISHED': ExchangeError,
                    'POSITION_CROSS_MARGIN': ExchangeError,
                    'POSITION_IN_LIQUIDATION': ExchangeError,
                    'POSITION_IN_CLOSE': ExchangeError,
                    'POSITION_EMPTY': InvalidOrder,
                    'REMOVE_TOO_MUCH': ExchangeError,
                    'RISK_LIMIT_NOT_MULTIPLE': ExchangeError,
                    'RISK_LIMIT_TOO_HIGH': ExchangeError,
                    'RISK_LIMIT_TOO_lOW': ExchangeError,
                    'PRICE_TOO_DEVIATED': InvalidOrder,
                    'SIZE_TOO_LARGE': InvalidOrder,
                    'SIZE_TOO_SMALL': InvalidOrder,
                    'PRICE_OVER_LIQUIDATION': InvalidOrder,
                    'PRICE_OVER_BANKRUPT': InvalidOrder,
                    'ORDER_POC_IMMEDIATE': OrderImmediatelyFillable, // {"label":"ORDER_POC_IMMEDIATE","detail":"order price 1700 while counter price 1793.55"}
                    'INCREASE_POSITION': InvalidOrder,
                    'CONTRACT_IN_DELISTING': ExchangeError,
                    'INTERNAL': ExchangeNotAvailable,
                    'SERVER_ERROR': ExchangeNotAvailable,
                    'TOO_BUSY': ExchangeNotAvailable,
                    'CROSS_ACCOUNT_NOT_FOUND': ExchangeError,
                    'RISK_LIMIT_TOO_LOW': BadRequest, // {"label":"RISK_LIMIT_TOO_LOW","detail":"limit 1000000"}
                    'APIOrderNotSupportUpdateTouchOrder': NotSupported,
                    'AUTO_TRIGGER_PRICE_LESS_LAST': InvalidOrder,  // {"label":"AUTO_TRIGGER_PRICE_LESS_LAST","message":"invalid argument: Trigger.Price must < last_price"}
                    'AUTO_TRIGGER_PRICE_GREATE_LAST': InvalidOrder, // {"label":"AUTO_TRIGGER_PRICE_GREATE_LAST","message":"invalid argument: Trigger.Price must > last_price"}
                    'POSITION_HOLDING': BadRequest,
                    'USER_LOAN_EXCEEDED': BadRequest, // {"label":"USER_LOAN_EXCEEDED","message":"Max loan amount per user would be exceeded"}
                    'NO_CHANGE': InvalidOrder, // {"label":"NO_CHANGE","message":"No change is made"}
                    'PRICE_THRESHOLD_EXCEEDED': InvalidOrder, // {"label":"PRICE_THRESHOLD_EXCEEDED","message":": 0.45288"}
                },
                'broad': {
                    'Your order size': InvalidOrder, // {"label":"INVALID_PARAM_VALUE","message":"Your order size 0.003749448 USDT is too small. The minimum is 3 USDT"}
                },
            },
            'rollingWindowSize': 5000.0,
        });
    }

    override setSandboxMode (enable: boolean): void {
        super.setSandboxMode (enable);
        this.options['sandboxMode'] = enable;
    }

    /**
     * @method
     * @name gate#loadUnifiedStatus
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @description returns unifiedAccount so the user can check if the unified account is enabled
     * @see https://www.gate.com/docs/developers/apiv4/#retrieve-user-account-information
     * @returns {boolean} true or false if the enabled unified account is enabled or not and sets the unifiedAccount option if it is undefined
     */
    async loadUnifiedStatus (params: Dict = {}): Promise<boolean> {
        const unifiedAccount = this.safeBool (this.options, 'unifiedAccount');
        if (unifiedAccount === undefined) {
            try {
                //
                //     {
                //         "user_id": 10406147,
                //         "ip_whitelist": [],
                //         "currency_pairs": [],
                //         "key": {
                //             "mode": 1
                //         },
                //         "tier": 0,
                //         "tier_expire_time": "0001-01-01T00:00:00Z",
                //         "copy_trading_role": 0
                //     }
                //
                const response = await this.privateAccountGetDetail (params);
                const result = this.safeDict (response, 'key', {});
                this.options['unifiedAccount'] = this.safeInteger (result, 'mode') === 2;
            } catch (e) {
                // if the request fails, the unifiedAccount is disabled
                this.options['unifiedAccount'] = false;
            }
        }
        const unified = this.safeBool (this.options, 'unifiedAccount') === true;
        return unified;
    }

    async upgradeUnifiedTradeAccount (params: Dict = {}): Promise<Dict> {
        return await this.privateUnifiedPutUnifiedMode (params);
    }

    /**
     * @method
     * @name gate#fetchTime
     * @description fetches the current integer timestamp in milliseconds from the exchange server
     * @see https://www.gate.com/docs/developers/apiv4/#get-server-current-time
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current integer timestamp in milliseconds from the exchange server
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.publicSpotGetTime (params);
        //
        //     {
        //         "server_time": 1731447921098
        //     }
        //
        return this.safeInteger (response, 'server_time');
    }

    override createExpiredOptionMarket (symbol: string): MarketInterface {
        // support expired option contracts
        const quote = 'USDT';
        const settle = quote;
        const optionParts = symbol.split ('-');
        const symbolBase = symbol.split ('/');
        const marketIdBase = symbol.split ('_');
        let base: Str = this.safeString (symbolBase, 0, '');
        let expiry: Str = this.safeString (optionParts, 1, '');
        if (symbol.indexOf ('/') === -1) {
            base = this.safeString (marketIdBase, 0, '');
            expiry = (expiry as string).slice (2, 8); // convert 20230728 to 230728
        }
        const strike = this.safeString (optionParts, 2, '');
        const optionType = this.safeString (optionParts, 3, '');
        const datetime = this.convertExpireDate (expiry);
        const timestamp = this.parse8601 (datetime);
        const optionTypeValue = (optionType === 'C') ? 'call' : 'put';
        return {
            'id': base + '_' + quote + '-' + '20' + expiry + '-' + strike + '-' + optionType,
            'symbol': base + '/' + quote + ':' + settle + '-' + expiry + '-' + strike + '-' + optionType,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': base,
            'quoteId': quote,
            'settleId': settle,
            'active': false,
            'type': 'option',
            'linear': undefined,
            'inverse': undefined,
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
                'amount': this.parseNumber ('1'),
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
        const isOption = (marketId !== undefined) && ((marketId.indexOf ('-C') > -1) || (marketId.indexOf ('-P') > -1));
        if ((marketId !== undefined) && isOption && ((this.markets_by_id === undefined) || !(marketId in this.markets_by_id))) {
            // handle expired option contracts
            return this.createExpiredOptionMarket (marketId);
        }
        return super.safeMarket (marketId, market, delimiter, marketType);
    }

    /**
     * @method
     * @name gate#fetchMarkets
     * @description retrieves Gate markets, with exchange-qualified symbols such as AAPL.US/USD for native stocks
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @see https://www.gate.com/docs/developers/apiv4/#query-all-supported-currency-pairs                                       // spot
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-all-supported-currency-pairs-supported-in-margin-trading         // margin
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-all-futures-contracts                                           // swap
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-all-futures-contracts-2                                         // future
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-all-contracts-for-specified-underlying-and-expiration-date       // option
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] load only native stocks and ETFs, or include 'stock' in options.fetchMarkets.types for mixed markets
     * @param {string} [params.exchange] stock exchange code us, hk, jp or kr
     * @param {string} [params.symbols] comma-separated stock symbols
     * @param {int} [params.page] fetch a single stock page instead of all pages
     * @param {int} [params.page_size] stock page size, maximum 500
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        if (this.safeBool (this.options, 'adjustForTimeDifference', false)) {
            await this.loadTimeDifference ();
        }
        const [ stock, query ] = this.handleOptionBoolAndParams (params, 'fetchMarkets', 'stock', false);
        if (stock) {
            return await this.fetchStockMarkets (query);
        }
        if (this.checkRequiredCredentials (false)) {
            await this.loadUnifiedStatus ();
        }
        const rawPromises: Promise<Dict>[] = [];
        const fetchMarketsOptions: Dict = this.options['fetchMarkets'];
        const types = this.safeList (fetchMarketsOptions, 'types', [ 'spot', 'swap', 'future', 'option' ]);
        for (let i = 0; i < types.length; i++) {
            const marketType = this.safeString (types, i);
            if (marketType === 'spot') {
                rawPromises.push (this.fetchSpotMarkets (query));
            } else if (marketType === 'swap') {
                rawPromises.push (this.fetchSwapMarkets (query));
            } else if (marketType === 'future') {
                rawPromises.push (this.fetchFutureMarkets (query));
            } else if (marketType === 'option') {
                rawPromises.push (this.fetchOptionMarkets (query));
            }
        }
        const results = await Promise.all (rawPromises);
        const markets = this.arraysConcat (results);
        if (this.inArray ('stock', types)) {
            const stockMarkets = await this.fetchStockMarkets (query);
            return this.arrayConcat (markets, stockMarkets);
        }
        return markets;
    }

    /**
     * @ignore
     * @description load stock and ETF listings with share increments and order limits
     */
    async fetchStockMarkets (params: Dict = {}): Promise<Market[]> {
        const requestedPage = this.safeInteger (params, 'page');
        let page = this.safeInteger (params, 'page', 1);
        const result: Market[] = [];
        while (true) {
            const request: Dict = { 'page_size': 500, 'page': page };
            const response = await this.publicStockGetSymbolsDetail (this.extend (request, params));
            const data = this.safeDict (response, 'data', {});
            const rows = this.safeList (data, 'list', []);
            for (let i = 0; i < rows.length; i++) {
                const item = this.safeDict (rows, i, {});
                const marketId = this.safeString (item, 'symbol');
                const base = this.gateStockBase (item);
                const quote = this.safeString (item, 'quote_currency');
                if ((base === undefined) || (quote === undefined)) {
                    continue;
                }
                const mode = this.safeInteger (item, 'trade_mode');
                const active = (mode === 1) || (mode === 2) || (mode === 4);
                const step = this.safeString (item, 'step_order_volume', this.parsePrecision (this.safeString (item, 'volume_precision')));
                const marginMode = this.safeInteger (item, 'margin_mode', 0);
                result.push (this.safeMarketStructure ({
                    'id': marketId,
                    'symbol': base + '/' + quote,
                    'base': base,
                    'baseId': base, // Keep stock tickers out of the crypto currency id lookup.
                    'quote': quote,
                    'quoteId': quote,
                    'type': 'spot',
                    'spot': true,
                    'stock': true,
                    'tokenized': false,
                    'product': this.safeStringLower (item, 'asset_type', 'stock'),
                    'margin': marginMode !== 0,
                    'active': active,
                    'precision': {
                        'price': this.parseNumber (this.parsePrecision (this.safeString (item, 'price_precision'))),
                        'amount': this.parseNumber (step),
                    },
                    'limits': {
                        'amount': { 'min': this.safeNumber (item, 'min_order_volume'), 'max': this.safeNumber (item, 'max_order_volume') },
                        'cost': { 'min': this.safeNumber (item, 'min_order_amount'), 'max': undefined },
                        'price': { 'min': undefined, 'max': undefined },
                        'leverage': { 'min': undefined, 'max': undefined },
                    },
                    'info': item,
                }));
            }
            const totalPages = this.safeInteger (data, 'total_page', 1);
            const count = rows.length;
            if ((requestedPage !== undefined) || (page >= totalPages) || (count === 0)) {
                break;
            }
            page++;
        }
        return result;
    }

    /**
     * @ignore
     * @description qualify stock tickers by exchange to keep BTC.US/USD distinct from BTC/USD
     */
    gateStockBase (item: Dict): Str {
        const ticker = this.safeString (item, 'symbol');
        const exchangeCode = this.safeStringUpper (item, 'exchange');
        if ((ticker === undefined) || (exchangeCode === undefined)) {
            return undefined;
        }
        return ticker + '.' + exchangeCode;
    }

    /**
     * @ignore
     * @description only native shares use the stock API, tokens and perpetuals keep their own endpoints
     */
    isGateStock (market: Market): boolean {
        return this.safeBool (market, 'stock', false) && this.safeBool (market, 'spot', false) && !this.safeBool (market, 'tokenized', false);
    }

    async fetchSpotMarkets (params: Dict = {}): Promise<Market[]> {
        const marginPromise = this.publicMarginGetCurrencyPairs (params);
        const spotMarketsPromise = this.publicSpotGetCurrencyPairs (params);
        const responses: List = await Promise.all ([ marginPromise, spotMarketsPromise ]);
        const marginResponse = this.safeList (responses, 0, []);
        const spotMarkets = this.safeList (responses, 1, []);
        const marginMarkets = this.indexBy (marginResponse, 'id');
        //
        //  Spot
        //
        //     [
        //         {
        //             "id": "ETH_USDT",
        //             "base": "ETH",
        //             "base_name": "Ethereum",
        //             "quote": "USDT",
        //             "quote_name": "Tether",
        //             "trade_quotes": [],
        //             "fee": "0.2",
        //             "min_base_amount": "0.001",
        //             "min_quote_amount": "3",
        //             "max_base_amount": "1000",
        //             "max_quote_amount": "5000000",
        //             "amount_precision": 4,
        //             "precision": 2,
        //             "trade_status": "tradable",
        //             "sell_start": 0,
        //             "buy_start": 0,
        //             "type": "normal",
        //             "trade_url": "https://www.gate.com/trade/ETH_USDT",
        //             "st_tag": false,
        //             "up_rate": "0.08",
        //             "down_rate": "0.08",
        //             "slippage": "0.03",
        //             "market_order_max_stock": "2059",
        //             "market_order_max_money": "5000000"
        //         },
        //     ]
        //
        //  Margin
        //
        //     [
        //         {
        //             "id":"HOODON_USDT",
        //             "base":"HOODON",
        //             "quote":"USDT",
        //             "leverage":10,
        //             "min_base_amount":"0.01",
        //             "min_quote_amount":"1",
        //             "max_quote_amount":"5000",
        //             "status":1
        //         }
        //     ]
        //
        const currencies = this.safeDict (this.options, 'cachedCurrencies', {});
        const result: List = [];
        for (let i = 0; i < spotMarkets.length; i++) {
            const spotMarket = this.safeDict (spotMarkets, i, {});
            const id = this.safeString (spotMarket, 'id');
            const marginMarket = this.safeDict (marginMarkets, id);
            const market = this.deepExtend (marginMarket, spotMarket);
            const idParts = (id as string).split ('_');
            const baseId = this.safeString (idParts, 0);
            const quoteId = this.safeString (idParts, 1);
            const base = this.safeCurrencyCode (baseId);
            const quote = this.safeCurrencyCode (quoteId);
            if ((base === undefined) || (quote === undefined)) {
                continue;
            }
            const currency = this.safeDict (currencies, base, {});
            const currencyInfo = this.safeDict (currency, 'info', {});
            const tokenized = this.safeDict (currencyInfo, 'tokenized_security_info') !== undefined;
            const takerPercent = this.safeString (market, 'fee');
            const makerPercent = this.safeString (market, 'maker_fee_rate', takerPercent);
            const amountPrecision = this.parseNumber (this.parsePrecision (this.safeString (market, 'amount_precision')));
            const tradeStatus = this.safeString (market, 'trade_status');
            const marginStatus = this.safeInteger (market, 'status', 1); // 0 disabled, 1 enabled
            const leverage = this.safeNumber (market, 'leverage');
            const margin = leverage !== undefined;
            const buyStart = this.safeIntegerProduct (spotMarket, 'buy_start', 1000); // buy_start is the trading start time, while sell_start is offline orders start time
            const createdTs = (buyStart !== 0) ? buyStart : undefined;
            const active = (tradeStatus === 'tradable') || (margin && (marginStatus === 1));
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
                'stock': tokenized,
                'tokenized': tokenized,
                'spot': true,
                'margin': margin,
                'swap': false,
                'future': false,
                'option': false,
                'active': active,
                'contract': false,
                'linear': undefined,
                'inverse': undefined,
                // fee is in %, so divide by 100
                'taker': this.parseNumber (Precise.stringDiv (takerPercent, '100')),
                'maker': this.parseNumber (Precise.stringDiv (makerPercent, '100')),
                'contractSize': undefined,
                'expiry': undefined,
                'expiryDatetime': undefined,
                'strike': undefined,
                'optionType': undefined,
                'precision': {
                    'amount': amountPrecision,
                    'price': this.parseNumber (this.parsePrecision (this.safeString (market, 'precision'))),
                },
                'limits': {
                    'leverage': {
                        'min': this.parseNumber ('1'),
                        'max': this.safeNumber (market, 'leverage', 1),
                    },
                    'amount': {
                        'min': this.safeNumber (spotMarket, 'min_base_amount', amountPrecision),
                        'max': this.safeNumber (market, 'max_base_amount'),
                    },
                    'price': {
                        'min': undefined,
                        'max': undefined,
                    },
                    'cost': {
                        'min': this.safeNumber (market, 'min_quote_amount'),
                        'max': this.safeNumber (market, 'max_quote_amount'),
                    },
                },
                'created': createdTs,
                'info': market,
            });
        }
        return result;
    }

    async fetchSwapMarkets (params: Dict = {}): Promise<Market[]> {
        const result: List = [];
        let swapSettlementCurrencies: string[] = this.getSettlementCurrencies ('swap', 'fetchMarkets');
        if (this.safeBool (this.options, 'sandboxMode', false)) {
            swapSettlementCurrencies = [ 'usdt' ]; // gate sandbox only has usdt-margined swaps
        }
        for (let c = 0; c < swapSettlementCurrencies.length; c++) {
            const settleId = this.safeString (swapSettlementCurrencies, c);
            const request: Dict = {
                'settle': settleId,
            };
            const response: List = await this.publicFuturesGetSettleContracts (this.extend (request, params));
            for (let i = 0; i < response.length; i++) {
                const contract = this.safeDict (response, i, {});
                const parsedMarket = this.parseContractMarket (contract, settleId);
                if (parsedMarket !== undefined) {
                    result.push (parsedMarket);
                }
            }
        }
        return result;
    }

    async fetchFutureMarkets (params: Dict = {}): Promise<Market[]> {
        if (this.safeBool (this.options, 'sandboxMode', false)) {
            return []; // right now sandbox does not have inverse swaps
        }
        const result: List = [];
        const futureSettlementCurrencies: string[] = this.getSettlementCurrencies ('future', 'fetchMarkets');
        for (let c = 0; c < futureSettlementCurrencies.length; c++) {
            const settleId = this.safeString (futureSettlementCurrencies, c);
            const request: Dict = {
                'settle': settleId,
            };
            const response: List = await this.publicDeliveryGetSettleContracts (this.extend (request, params));
            for (let i = 0; i < response.length; i++) {
                const contract = this.safeDict (response, i, {});
                const parsedMarket = this.parseContractMarket (contract, settleId);
                if (parsedMarket !== undefined) {
                    result.push (parsedMarket);
                }
            }
        }
        return result;
    }

    parseContractMarket (market: Dict, settleId: Str): Market {
        //
        //  Perpetual swap
        //
        //     {
        //         "funding_rate_indicative":"-0.003216",
        //         "mark_price_round":"0.0001",
        //         "funding_offset":0,
        //         "in_delisting":false,
        //         "risk_limit_base":"5000",
        //         "interest_rate":"0.0003",
        //         "index_price":"0.2077",
        //         "order_price_round":"0.0001",
        //         "order_size_min":1,
        //         "enable_decimal":false,
        //         "ref_rebate_rate":"0.2",
        //         "name":"0G_USDT",
        //         "ref_discount_rate":"0",
        //         "order_price_deviate":"0.15",
        //         "maintenance_rate":"0.01",
        //         "mark_type":"index",
        //         "funding_interval":28800,
        //         "type":"direct",
        //         "risk_limit_step":"2495000",
        //         "enable_bonus":true,
        //         "enable_credit":true,
        //         "leverage_min":"1",
        //         "funding_rate":"-0.003216",
        //         "last_price":"0.2048",
        //         "mark_price":"0.2048",
        //         "order_size_max":450000,
        //         "funding_next_apply":1784131200,
        //         "short_users":157,
        //         "config_change_time":1782119113,
        //         "create_time":1758124392,
        //         "trade_size":767606392,
        //         "position_size":783779,
        //         "long_users":191,
        //         "quanto_multiplier":"1",
        //         "funding_impact_value":"7000",
        //         "leverage_max":"50",
        //         "cross_leverage_default":"10",
        //         "risk_limit_max":"2500000",
        //         "maker_fee_rate":"-0.0001", // not actual value for regular users
        //         "taker_fee_rate":"0.00075", // not actual value for regular users
        //         "orders_limit":100,
        //         "trade_id":10376084,
        //         "orderbook_id":1203922859,
        //         "funding_cap_ratio":"1",
        //         "voucher_leverage":"0",
        //         "is_pre_market":false,
        //         "status":"trading", // or "suspend"
        //         "launch_time":1758124392,
        //         "enable_circuit_breaker":false,
        //         "funding_rate_limit":"0.02",
        //         "market_order_slip_ratio":"0.04",
        //         "market_order_size_max":"300000",
        //         "contract_type":""
        //    }
        //
        //  Delivery Futures
        //
        //    {
        //        "name": "BTC_USDT_20200814",
        //        "underlying": "BTC_USDT",
        //        "cycle": "WEEKLY",
        //        "type": "direct",
        //        "quanto_multiplier": "0.0001",
        //        "mark_type": "index",
        //        "last_price": "9017",
        //        "mark_price": "9019",
        //        "index_price": "9005.3",
        //        "basis_rate": "0.185095",
        //        "basis_value": "13.7",
        //        "basis_impact_value": "100000",
        //        "settle_price": "0",
        //        "settle_price_interval": 60,
        //        "settle_price_duration": 1800,
        //        "settle_fee_rate": "0.0015",
        //        "expire_time": 1593763200,
        //        "order_price_round": "0.1",
        //        "mark_price_round": "0.1",
        //        "leverage_min": "1",
        //        "leverage_max": "100",
        //        "maintenance_rate": "1000000",
        //        "risk_limit_base": "140.726652109199",
        //        "risk_limit_step": "1000000",
        //        "risk_limit_max": "8000000",
        //        "maker_fee_rate": "-0.00025", // not actual value for regular users
        //        "taker_fee_rate": "0.00075", // not actual value for regular users
        //        "ref_discount_rate": "0",
        //        "ref_rebate_rate": "0.2",
        //        "order_price_deviate": "0.5",
        //        "order_size_min": 1,
        //        "order_size_max": 1000000,
        //        "orders_limit": 50,
        //        "orderbook_id": 63,
        //        "trade_id": 26,
        //        "trade_size": 435,
        //        "position_size": 130,
        //        "config_change_time": 1593158867,
        //        "in_delisting": false
        //    }
        //
        const id = this.safeString (market, 'name');
        const parts = (id as string).split ('_');
        const baseId = this.safeString (parts, 0);
        const quoteId = this.safeString (parts, 1);
        const date = this.safeString (parts, 2);
        const base = this.safeCurrencyCode (baseId);
        const quote = this.safeCurrencyCode (quoteId);
        const settle = this.safeCurrencyCode (settleId);
        if ((base === undefined) || (quote === undefined) || (settle === undefined)) {
            return undefined;
        }
        const expiry = this.safeTimestamp (market, 'expire_time');
        let symbol: string = '';
        let marketType: MarketType = 'swap';
        if (date !== undefined) {
            symbol = base + '/' + quote + ':' + settle + '-' + this.yymmdd (expiry, '');
            marketType = 'future';
        } else {
            symbol = base + '/' + quote + ':' + settle;
        }
        const priceDeviate = this.safeString (market, 'order_price_deviate');
        const markPrice = this.safeString (market, 'mark_price');
        const minMultiplier = Precise.stringSub ('1', priceDeviate);
        const maxMultiplier = Precise.stringAdd ('1', priceDeviate);
        const minPrice = Precise.stringMul (minMultiplier, markPrice);
        const maxPrice = Precise.stringMul (maxMultiplier, markPrice);
        const isLinear = quote === settle;
        let contractSize = this.safeString (market, 'quanto_multiplier');
        // exception only for one market: https://api.gateio.ws/api/v4/futures/btc/contracts
        if (contractSize === '0') {
            contractSize = '1'; // 1 USD in WEB: https://i.imgur.com/MBBUI04.png
        }
        const status = this.safeString (market, 'status', 'trading'); // or "suspend"
        let amountPrecision = this.parseNumber ('1');
        const enableDecimal = this.safeBool (market, 'enable_decimal', false);
        const orderSizeMin = this.safeString (market, 'order_size_min');
        const swap = marketType === 'swap';
        const minAmount = this.parseNumber (orderSizeMin);
        if (swap && enableDecimal && (orderSizeMin !== undefined) && (minAmount !== undefined) && Precise.stringGt (orderSizeMin, '0')) {
            amountPrecision = minAmount;
        }
        const active = (status === 'trading');
        return {
            'id': id,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': settleId,
            'type': marketType,
            'stock': this.safeString (market, 'contract_type') === 'stocks',
            'spot': false,
            'margin': false,
            'swap': swap,
            'future': (marketType === 'future'),
            'option': false,
            'active': active,
            'contract': true,
            'linear': isLinear,
            'inverse': !isLinear,
            'taker': this.parseNumber ('0.0005'), // 0.05% vip0
            'maker': this.parseNumber ('0.0002'), // 0.02% vip0
            'contractSize': this.parseNumber (contractSize),
            'expiry': expiry,
            'expiryDatetime': this.iso8601 (expiry),
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': amountPrecision,
                'price': this.safeNumber (market, 'order_price_round'),
            },
            'limits': {
                'leverage': {
                    'min': this.safeNumber (market, 'leverage_min'),
                    'max': this.safeNumber (market, 'leverage_max'),
                },
                'amount': {
                    'min': minAmount,
                    'max': this.safeNumber (market, 'order_size_max'),
                },
                'price': {
                    'min': this.parseNumber (minPrice),
                    'max': this.parseNumber (maxPrice),
                },
                'cost': {
                    'min': undefined,
                    'max': undefined,
                },
            },
            'created': this.safeIntegerProduct (market, 'create_time', 1000),
            'info': market,
        };
    }

    async fetchOptionMarkets (params: Dict = {}): Promise<Market[]> {
        const result: List = [];
        const underlyings = await this.fetchOptionUnderlyings ();
        for (let i = 0; i < underlyings.length; i++) {
            const underlying = this.safeString (underlyings, i, '');
            const query: Dict = this.extend ({}, params);
            query['underlying'] = underlying;
            const response: List = await this.publicOptionsGetContracts (query);
            //
            //    [
            //        {
            //            "orders_limit": "50",
            //            "order_size_max": "100000",
            //            "mark_price_round": "0.1",
            //            "order_size_min": "1",
            //            "position_limit": "1000000",
            //            "orderbook_id": "575967",
            //            "order_price_deviate": "0.9",
            //            "is_call": true, // true means Call false means Put
            //            "last_price": "93.9",
            //            "bid1_size": "0",
            //            "bid1_price": "0",
            //            "taker_fee_rate": "0.0004",
            //            "underlying": "BTC_USDT",
            //            "create_time": "1646381188",
            //            "price_limit_fee_rate": "0.1",
            //            "maker_fee_rate": "0.0004",
            //            "trade_id": "727",
            //            "order_price_round": "0.1",
            //            "settle_fee_rate": "0.0001",
            //            "trade_size": "1982",
            //            "ref_rebate_rate": "0",
            //            "name": "BTC_USDT-20220311-44000-C",
            //            "underlying_price": "39194.26",
            //            "strike_price": "44000",
            //            "multiplier": "0.0001",
            //            "ask1_price": "0",
            //            "ref_discount_rate": "0",
            //            "expiration_time": "1646985600",
            //            "mark_price": "12.15",
            //            "position_size": "4",
            //            "ask1_size": "0",
            //            "tag": "WEEK"
            //        }
            //    ]
            //
            for (let j = 0; j < response.length; j++) {
                const market = this.safeDict (response, j, {});
                const id = this.safeString (market, 'name');
                const parts = (underlying as string).split ('_');
                const baseId = this.safeString (parts, 0);
                const quoteId = this.safeString (parts, 1);
                const base = this.safeCurrencyCode (baseId);
                const quote = this.safeCurrencyCode (quoteId);
                if ((base === undefined) || (quote === undefined)) {
                    continue;
                }
                const expiry = this.safeTimestamp (market, 'expiration_time');
                const strike = this.safeString (market, 'strike_price', '');
                const isCall = this.safeBool (market, 'is_call', false);
                let optionLetter: Str = 'P';
                if (isCall) {
                    optionLetter = 'C';
                }
                let optionType: Str = 'put';
                if (isCall) {
                    optionType = 'call';
                }
                const symbol = base + '/' + quote + ':' + quote + '-' + this.yymmdd (expiry) + '-' + strike + '-' + optionLetter;
                const priceDeviate = this.safeString (market, 'order_price_deviate');
                const markPrice = this.safeString (market, 'mark_price');
                const minMultiplier = Precise.stringSub ('1', priceDeviate);
                const maxMultiplier = Precise.stringAdd ('1', priceDeviate);
                const minPrice = Precise.stringMul (minMultiplier, markPrice);
                const maxPrice = Precise.stringMul (maxMultiplier, markPrice);
                let createdTs = this.safeTimestamp (market, 'create_time');
                if (createdTs === 0) {
                    createdTs = undefined;
                }
                result.push ({
                    'id': id,
                    'symbol': symbol,
                    'base': base,
                    'quote': quote,
                    'settle': quote,
                    'baseId': baseId,
                    'quoteId': quoteId,
                    'settleId': quoteId,
                    'type': 'option',
                    'spot': false,
                    'margin': false,
                    'swap': false,
                    'future': false,
                    'option': true,
                    'active': true,
                    'contract': true,
                    'linear': true,
                    'inverse': false,
                    'taker': this.parseNumber ('0.0003'), // assume 0.03% for maker/taker vip0 btc/eth options
                    'maker': this.parseNumber ('0.0003'),
                    'contractSize': this.parseNumber ('1'),
                    'expiry': expiry,
                    'expiryDatetime': this.iso8601 (expiry),
                    'strike': this.parseNumber (strike),
                    'optionType': optionType,
                    'precision': {
                        'amount': this.parseNumber ('1'), // all options have this step size
                        'price': this.safeNumber (market, 'order_price_round'),
                    },
                    'limits': {
                        'leverage': {
                            'min': undefined,
                            'max': undefined,
                        },
                        'amount': {
                            'min': this.safeNumber (market, 'order_size_min'),
                            'max': this.safeNumber (market, 'order_size_max'),
                        },
                        'price': {
                            'min': this.parseNumber (minPrice),
                            'max': this.parseNumber (maxPrice),
                        },
                        'cost': {
                            'min': undefined,
                            'max': undefined,
                        },
                    },
                    'created': createdTs,
                    'info': market,
                });
            }
        }
        return result;
    }

    async fetchOptionUnderlyings (): Promise<string[]> {
        const underlyingsResponse: List = await this.publicOptionsGetUnderlyings ();
        //
        //    [
        //        {
        //            "index_time": "1646915796",
        //            "name": "BTC_USDT",
        //            "index_price": "39142.73"
        //        }
        //    ]
        //
        const underlyings: string[] = [];
        for (let i = 0; i < underlyingsResponse.length; i++) {
            const name = this.safeString (this.safeDict (underlyingsResponse, i, {}), 'name');
            if (name !== undefined) {
                underlyings.push (name);
            }
        }
        return underlyings;
    }

    prepareRequest (market: Market = undefined, type: Str = undefined, params: Dict = {}): [Dict, Dict] {
        /**
         * @ignore
         * @method
         * @name gate#prepareRequest
         * @description Fills request params contract, settle, currency_pair, market and account where applicable
         * @param {object} market CCXT market, required when type is undefined
         * @param {string} type 'spot', 'swap', or 'future', required when market is undefined
         * @param {object} [params] request parameters
         * @returns the api request object, and the new params object with non-needed parameters removed
         */
        // * Do not call for multi spot order methods like cancelAllOrders and fetchOpenOrders. Use multiOrderSpotPrepareRequest instead
        const request: Dict = {};
        if (market !== undefined) {
            if (market['contract']) {
                request['contract'] = market['id'];
                if (!market['option']) {
                    request['settle'] = market['settleId'];
                }
            } else {
                request['currency_pair'] = market['id'];
            }
        } else {
            const swap = type === 'swap';
            const future = type === 'future';
            if (swap || future) {
                let defaultSettle: Str = 'btc';
                if (swap) {
                    defaultSettle = 'usdt';
                }
                const settle = this.safeStringLower (params, 'settle', defaultSettle);
                request['settle'] = settle;
                return [ request, this.omit (params, 'settle') ];
            }
        }
        return [ request, params ];
    }

    spotOrderPrepareRequest (market: Market = undefined, trigger: Bool = false, params: Dict = {}): [Dict, Dict] {
        /**
         * @ignore
         * @method
         * @name gate#multiOrderSpotPrepareRequest
         * @description Fills request params currency_pair, market and account where applicable for spot order methods like fetchOpenOrders, cancelAllOrders
         * @param {object} market CCXT market
         * @param {bool} trigger true if for a trigger order
         * @param {object} [params] request parameters
         * @returns the api request object, and the new params object with non-needed parameters removed
         */
        const [ marginMode, query ] = this.getMarginMode (trigger, params);
        const request: Dict = {};
        if (!trigger) {
            if (market === undefined) {
                throw new ArgumentsRequired (this.id + ' spotOrderPrepareRequest() requires a market argument for non-trigger orders');
            }
            request['account'] = marginMode;
            request['currency_pair'] = market['id']; // Should always be set for non-trigger
        }
        return [ request, query ];
    }

    multiOrderSpotPrepareRequest (market: Market = undefined, trigger: Bool = false, params: Dict = {}): [Dict, Dict] {
        /**
         * @ignore
         * @method
         * @name gate#multiOrderSpotPrepareRequest
         * @description Fills request params currency_pair, market and account where applicable for spot order methods like fetchOpenOrders, cancelAllOrders
         * @param {object} market CCXT market
         * @param {bool} trigger true if for a trigger order
         * @param {object} [params] request parameters
         * @returns the api request object, and the new params object with non-needed parameters removed
         */
        const [ marginMode, query ] = this.getMarginMode (trigger, params);
        const request: Dict = {
            'account': marginMode,
        };
        if (market !== undefined) {
            if (trigger) {
                // gate spot and margin trigger orders use the term market instead of currency_pair, and normal instead of spot. Neither parameter is used when fetching/cancelling a single order. They are used for creating a single trigger order, but createOrder does not call this method
                request['market'] = market['id'];
            } else {
                request['currency_pair'] = market['id'];
            }
        }
        return [ request, query ];
    }

    getMarginMode (trigger: Bool, params: Dict): [Str, Dict] {
        /**
         * @ignore
         * @method
         * @name gate#getMarginMode
         * @description Gets the margin type for this api call
         * @param {bool} trigger True if for a trigger order
         * @param {object} [params] Request params
         * @returns The marginMode and the updated request params with marginMode removed, marginMode value is the value that can be read by the "account" property specified in gates api docs
         */
        const defaultMarginMode = this.safeStringLower2 (this.options, 'defaultMarginMode', 'marginMode', 'spot'); // 'margin' is isolated margin on gate's api
        let marginMode: Str = this.safeStringLower2 (params, 'marginMode', 'account', defaultMarginMode);
        const paramsOmitted: Dict = this.omit (params, [ 'marginMode', 'account' ]);
        if (marginMode === 'cross') {
            marginMode = 'cross_margin';
        } else if (marginMode === 'isolated') {
            marginMode = 'margin';
        } else if (marginMode === '') {
            marginMode = 'spot';
        }
        if (trigger === true) {
            if (marginMode === 'spot') {
                // gate spot trigger orders use the term normal instead of spot
                marginMode = 'normal';
            }
            if (marginMode === 'cross_margin') {
                throw new BadRequest (this.id + ' getMarginMode() does not support trigger orders for cross margin');
            }
        }
        const [ isUnifiedAccount, paramsUnifiedAccount ] = this.handleOptionBoolAndParams (paramsOmitted, 'getMarginMode', 'unifiedAccount', false);
        if (isUnifiedAccount) {
            marginMode = 'unified';
        }
        return [ marginMode, paramsUnifiedAccount ];
    }

    getSettlementCurrencies (type: Str, method: Str): string[] {
        const options = this.safeDict (this.options, type, {}); // [ 'BTC', 'USDT' ] unified codes
        const fetchMarketsContractOptions = this.safeDict (options, method, {});
        const defaultSettle = (type === 'swap') ? [ 'usdt' ] : [ 'btc' ];
        return this.safeList (fetchMarketsContractOptions, 'settlementCurrencies', defaultSettle);
    }

    /**
     * @method
     * @name gate#fetchCurrencies
     * @description fetches all available currencies on an exchange
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-all-currency-information
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an associative dictionary of currencies
     */
    override async fetchCurrencies (params: Dict = {}): Promise<Currencies> {
        // sandbox/testnet only supports future markets
        const apiBackup = this.safeDict (this.urls, 'apiBackup');
        if (apiBackup !== undefined) {
            return {};
        }
        const response = await this.publicSpotGetCurrencies (params);
        //
        //    [
        //      {
        //         "currency": "USDT",
        //         "name": "Tether",
        //         "delisted": false,
        //         "withdraw_disabled": false,
        //         "withdraw_delayed": false,
        //         "deposit_disabled": false,
        //         "trade_disabled": false,
        //         "fixed_rate": "",
        //         "chain": "ETH",
        //         "chains": [
        //           {
        //             "name": "ETH",
        //             "addr": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
        //             "withdraw_disabled": false,
        //             "withdraw_delayed": false,
        //             "deposit_disabled": false
        //           },
        //           {
        //             "name": "ARBEVM",
        //             "addr": "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
        //             "withdraw_disabled": false,
        //             "withdraw_delayed": false,
        //             "deposit_disabled": false
        //           },
        //           {
        //             "name": "BSC",
        //             "addr": "0x55d398326f99059fF775485246999027B3197955",
        //             "withdraw_disabled": false,
        //             "withdraw_delayed": false,
        //             "deposit_disabled": false
        //           },
        //         ]
        //       },
        //    ]
        //
        return this.parseCurrencies (response);
    }

    override parseCurrency (rawCurrency: Dict): CurrencyInterface {
        const currencyId = this.safeString (rawCurrency, 'currency');
        const code = this.safeCurrencyCode (currencyId);
        // check leveraged tokens (e.g. BTC3S, ETH5L)
        let type: Str = 'crypto';
        const leveragedId: string = this.safeString (rawCurrency, 'currency', '');
        if (this.isLeveragedCurrency (leveragedId)) {
            type = 'leveraged';
        }
        const chains: Dict[] = this.safeList (rawCurrency, 'chains', []);
        const networks: Dict = {};
        for (let j = 0; j < chains.length; j++) {
            const chain = chains[j];
            const networkId = this.safeString (chain, 'name');
            const networkCode = this.networkIdToCode (networkId, code);
            if (networkCode !== undefined) {
                networks[networkCode] = {
                    'info': chain,
                    'id': networkId,
                    'network': networkCode,
                    'active': undefined,
                    'deposit': !this.safeBool (chain, 'deposit_disabled', false),
                    'withdraw': !this.safeBool (chain, 'withdraw_disabled', false),
                    'fee': undefined,
                    'precision': this.parseNumber ('0.0001'), // temporary safe default, because no value provided from API,
                    'limits': {
                        'deposit': {
                            'min': undefined,
                            'max': undefined,
                        },
                        'withdraw': {
                            'min': undefined,
                            'max': undefined,
                        },
                    },
                };
            }
        }
        return this.safeCurrencyStructure ({
            'id': currencyId,
            'code': code,
            'name': this.safeString (rawCurrency, 'name'),
            'type': type,
            'active': !this.safeBool (rawCurrency, 'delisted', false),
            'deposit': !this.safeBool (rawCurrency, 'deposit_disabled', false),
            'withdraw': !this.safeBool (rawCurrency, 'withdraw_disabled', false),
            'fee': undefined,
            'networks': networks,
            'precision': this.parseNumber ('0.0001'),
            'info': rawCurrency,
        });
    }

    /**
     * @method
     * @name gate#fetchFundingRate
     * @description fetch the current funding rate
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-contract-information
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
            throw new BadSymbol (this.id + ' fetchFundingRate() supports swap contracts only');
        }
        const [ request, query ] = this.prepareRequest (market, undefined, params);
        const response = await this.publicFuturesGetSettleContractsContract (this.extend (request, query));
        //
        //    [
        //        {
        //            "name": "BTC_USDT",
        //            "type": "direct",
        //            "quanto_multiplier": "0.0001",
        //            "ref_discount_rate": "0",
        //            "order_price_deviate": "0.5",
        //            "maintenance_rate": "0.005",
        //            "mark_type": "index",
        //            "last_price": "38026",
        //            "mark_price": "37985.6",
        //            "index_price": "37954.92",
        //            "funding_rate_indicative": "0.000219",
        //            "mark_price_round": "0.01",
        //            "funding_offset": 0,
        //            "in_delisting": false,
        //            "risk_limit_base": "1000000",
        //            "interest_rate": "0.0003",
        //            "order_price_round": "0.1",
        //            "order_size_min": 1,
        //            "ref_rebate_rate": "0.2",
        //            "funding_interval": 28800,
        //            "risk_limit_step": "1000000",
        //            "leverage_min": "1",
        //            "leverage_max": "100",
        //            "risk_limit_max": "8000000",
        //            "maker_fee_rate": "-0.00025",
        //            "taker_fee_rate": "0.00075",
        //            "funding_rate": "0.002053",
        //            "order_size_max": 1000000,
        //            "funding_next_apply": 1610035200,
        //            "short_users": 977,
        //            "config_change_time": 1609899548,
        //            "trade_size": 28530850594,
        //            "position_size": 5223816,
        //            "long_users": 455,
        //            "funding_impact_value": "60000",
        //            "orders_limit": 50,
        //            "trade_id": 10851092,
        //            "orderbook_id": 2129638396
        //        }
        //    ]
        //
        return this.parseFundingRate (response);
    }

    /**
     * @method
     * @name gate#fetchFundingRates
     * @description fetch the funding rate for multiple markets
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-all-futures-contracts
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rates-structure}, indexed by market symbols
     */
    override async fetchFundingRates (symbols: Strings = undefined, params: Dict = {}): Promise<FundingRates> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        let market: Market = undefined;
        if (symbolsNormalized !== undefined) {
            const firstSymbol = this.safeString (symbolsNormalized, 0);
            market = this.market (firstSymbol);
        }
        const [ request, query ] = this.prepareRequest (market, 'swap', params);
        const response = await this.publicFuturesGetSettleContracts (this.extend (request, query));
        //
        //    [
        //        {
        //            "name": "BTC_USDT",
        //            "type": "direct",
        //            "quanto_multiplier": "0.0001",
        //            "ref_discount_rate": "0",
        //            "order_price_deviate": "0.5",
        //            "maintenance_rate": "0.005",
        //            "mark_type": "index",
        //            "last_price": "38026",
        //            "mark_price": "37985.6",
        //            "index_price": "37954.92",
        //            "funding_rate_indicative": "0.000219",
        //            "mark_price_round": "0.01",
        //            "funding_offset": 0,
        //            "in_delisting": false,
        //            "risk_limit_base": "1000000",
        //            "interest_rate": "0.0003",
        //            "order_price_round": "0.1",
        //            "order_size_min": 1,
        //            "ref_rebate_rate": "0.2",
        //            "funding_interval": 28800,
        //            "risk_limit_step": "1000000",
        //            "leverage_min": "1",
        //            "leverage_max": "100",
        //            "risk_limit_max": "8000000",
        //            "maker_fee_rate": "-0.00025",
        //            "taker_fee_rate": "0.00075",
        //            "funding_rate": "0.002053",
        //            "order_size_max": 1000000,
        //            "funding_next_apply": 1610035200,
        //            "short_users": 977,
        //            "config_change_time": 1609899548,
        //            "trade_size": 28530850594,
        //            "position_size": 5223816,
        //            "long_users": 455,
        //            "funding_impact_value": "60000",
        //            "orders_limit": 50,
        //            "trade_id": 10851092,
        //            "orderbook_id": 2129638396
        //        }
        //    ]
        //
        return this.parseFundingRates (response, symbolsNormalized);
    }

    override parseFundingRate (contract: NullableDict, market: Market = undefined): FundingRate {
        //
        //    {
        //        "name": "BTC_USDT",
        //        "type": "direct",
        //        "quanto_multiplier": "0.0001",
        //        "ref_discount_rate": "0",
        //        "order_price_deviate": "0.5",
        //        "maintenance_rate": "0.005",
        //        "mark_type": "index",
        //        "last_price": "38026",
        //        "mark_price": "37985.6",
        //        "index_price": "37954.92",
        //        "funding_rate_indicative": "0.000219",
        //        "mark_price_round": "0.01",
        //        "funding_offset": 0,
        //        "in_delisting": false,
        //        "risk_limit_base": "1000000",
        //        "interest_rate": "0.0003",
        //        "order_price_round": "0.1",
        //        "order_size_min": 1,
        //        "ref_rebate_rate": "0.2",
        //        "funding_interval": 28800,
        //        "risk_limit_step": "1000000",
        //        "leverage_min": "1",
        //        "leverage_max": "100",
        //        "risk_limit_max": "8000000",
        //        "maker_fee_rate": "-0.00025",
        //        "taker_fee_rate": "0.00075",
        //        "funding_rate": "0.002053",
        //        "order_size_max": 1000000,
        //        "funding_next_apply": 1610035200,
        //        "short_users": 977,
        //        "config_change_time": 1609899548,
        //        "trade_size": 28530850594,
        //        "position_size": 5223816,
        //        "long_users": 455,
        //        "funding_impact_value": "60000",
        //        "orders_limit": 50,
        //        "trade_id": 10851092,
        //        "orderbook_id": 2129638396
        //    }
        //
        const marketId = this.safeString (contract, 'name');
        const symbol = this.safeSymbol (marketId, market, '_', 'swap');
        const markPrice = this.safeNumber (contract, 'mark_price');
        const indexPrice = this.safeNumber (contract, 'index_price');
        const interestRate = this.safeNumber (contract, 'interest_rate');
        const fundingRate = this.safeNumber (contract, 'funding_rate');
        const fundingTime = this.safeTimestamp (contract, 'funding_next_apply');
        const fundingRateIndicative = this.safeNumber (contract, 'funding_rate_indicative');
        const fundingInterval = Precise.stringMul ('1000', this.safeString (contract, 'funding_interval'));
        return {
            'info': contract,
            'symbol': symbol,
            'markPrice': markPrice,
            'indexPrice': indexPrice,
            'interestRate': interestRate,
            'estimatedSettlePrice': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'fundingRate': fundingRate,
            'fundingTimestamp': fundingTime,
            'fundingDatetime': this.iso8601 (fundingTime),
            'nextFundingRate': fundingRateIndicative,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': this.parseFundingInterval (fundingInterval),
        } as FundingRate;
    }

    parseFundingInterval (interval: Str): Str {
        const intervals: Dict = {
            '3600000': '1h',
            '7200000': '2h',
            '14400000': '4h',
            '28800000': '8h',
            '57600000': '16h',
            '86400000': '24h',
        };
        return this.safeString (intervals, interval, interval);
    }

    async fetchNetworkDepositAddress (code: string, params: Dict = {}): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'currency': currency['id'], // todo: currencies have network-junctions
        };
        const response = await this.privateWalletGetDepositAddress (this.extend (request, params));
        const addresses: Dict[] = this.safeList (response, 'multichain_addresses', []);
        const currencyId = this.safeString (response, 'currency');
        const codeValue: string = this.safeCurrencyCode (currencyId) as string;
        const result: Dict = {};
        for (let i = 0; i < addresses.length; i++) {
            const entry = addresses[i];
            //
            //    {
            //        "chain": "ETH",
            //        "address": "0x359a697945E79C7e17b634675BD73B33324E9408",
            //        "payment_id": "",
            //        "payment_name": "",
            //        "obtain_failed": "0"
            //    }
            //
            const obtainFailed = this.safeInteger (entry, 'obtain_failed');
            if ((obtainFailed !== undefined) && (obtainFailed !== 0)) {
                continue;
            }
            const network = this.safeString (entry, 'chain');
            const address = this.safeString (entry, 'address');
            const tag = this.safeString (entry, 'payment_id');
            result[network as string] = {
                'info': entry,
                'code': codeValue, // kept here for backward-compatibility, but will be removed soon
                'currency': codeValue,
                'address': address,
                'tag': tag,
            };
        }
        return result;
    }

    /**
     * @method
     * @name gate#fetchDepositAddressesByNetwork
     * @description fetch a dictionary of addresses for a currency, indexed by network
     * @see https://www.gate.com/docs/developers/apiv4/en/#generate-currency-deposit-address
     * @param {string} code unified currency code of the currency for the deposit address
     * @param {object} [params] extra parameters specific to the api endpoint
     * @returns {object} a dictionary of [address structures]{@link https://docs.ccxt.com/?id=address-structure} indexed by the network
     */
    override async fetchDepositAddressesByNetwork (code: string, params: Dict = {}): Promise<DepositAddresses> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let currency = this.currency (code);
        const request: Dict = {
            'currency': currency['id'],
        };
        const response = await this.privateWalletGetDepositAddress (this.extend (request, params));
        const chains: Dict[] = this.safeList (response, 'multichain_addresses', []);
        const currencyId = this.safeString (response, 'currency');
        currency = this.safeCurrency (currencyId, currency);
        const parsed = this.parseDepositAddresses (chains, undefined, false);
        return this.indexBy (parsed, 'network') as DepositAddresses;
    }

    /**
     * @method
     * @name gate#fetchDepositAddress
     * @description fetch the deposit address for a currency associated with this account
     * @see https://www.gate.com/docs/developers/apiv4/en/#generate-currency-deposit-address
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.network] unified network code (not used directly by gate.com but used by ccxt to filter the response)
     * @returns {object} an [address structure]{@link https://docs.ccxt.com/?id=address-structure}
     */
    override async fetchDepositAddress (code: string, params: Dict = {}): Promise<DepositAddress> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ networkCode, paramsNetworkCode ] = this.handleNetworkCodeAndParams (params);
        const chainsIndexedByIdRaw = await this.fetchDepositAddressesByNetwork (code, paramsNetworkCode);
        const selectedNetworkIdOrCode = this.selectNetworkKeyFromNetworks (code, networkCode, chainsIndexedByIdRaw, true);
        return this.safeDict (chainsIndexedByIdRaw, selectedNetworkIdOrCode) as DepositAddress;
    }

    override parseDepositAddress (depositAddress: Dict, currency: Currency = undefined): DepositAddress {
        //
        //     {
        //         chain: "BTC",
        //         address: "1Nxu.......Ys",
        //         payment_id: "",
        //         payment_name: "",
        //         obtain_failed: "0",
        //     }
        //
        const address = this.safeString (depositAddress, 'address');
        this.checkAddress (address);
        const code = this.safeString (currency, 'code');
        return {
            'info': depositAddress,
            'currency': code as string,
            'address': address as string,
            'tag': this.safeString (depositAddress, 'payment_id'),
            'network': this.networkIdToCode (this.safeString (depositAddress, 'chain'), code),
        };
    }

    /**
     * @method
     * @name gate#fetchTradingFee
     * @description fetch the trading fees for a market
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-fees
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [fee structure]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchTradingFee (symbol: string, params: Dict = {}): Promise<TradingFeeInterface> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'currency_pair': market['id'],
        };
        const response = await this.privateWalletGetFee (this.extend (request, params));
        //
        //    {
        //        "user_id": 1486602,
        //        "taker_fee": "0.002",
        //        "maker_fee": "0.002",
        //        "gt_discount": true,
        //        "gt_taker_fee": "0.0015",
        //        "gt_maker_fee": "0.0015",
        //        "loan_fee": "0.18",
        //        "point_type": "0",
        //        "futures_taker_fee": "0.0005",
        //        "futures_maker_fee": "0"
        //    }
        //
        return this.parseTradingFee (response, market);
    }

    /**
     * @method
     * @name gate#fetchTradingFees
     * @description fetch the trading fees for multiple markets
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-fees
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure} indexed by market symbols
     */
    override async fetchTradingFees (params: Dict = {}): Promise<TradingFees> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.privateWalletGetFee (params);
        //
        //    {
        //        "user_id": 1486602,
        //        "taker_fee": "0.002",
        //        "maker_fee": "0.002",
        //        "gt_discount": true,
        //        "gt_taker_fee": "0.0015",
        //        "gt_maker_fee": "0.0015",
        //        "loan_fee": "0.18",
        //        "point_type": "0",
        //        "futures_taker_fee": "0.0005",
        //        "futures_maker_fee": "0"
        //    }
        //
        return this.parseTradingFees (response);
    }

    parseTradingFees (response: Dict): TradingFees {
        const result: Dict = {};
        const symbols = this.symbols;
        for (let i = 0; i < symbols.length; i++) {
            const symbol = symbols[i];
            const market = this.market (symbol);
            result[symbol] = this.parseTradingFee (response, market);
        }
        return result;
    }

    parseTradingFee (info: Dict, market: Market = undefined): TradingFeeInterface {
        //
        //    {
        //        "user_id": 1486602,
        //        "taker_fee": "0.002",
        //        "maker_fee": "0.002",
        //        "gt_discount": true,
        //        "gt_taker_fee": "0.0015",
        //        "gt_maker_fee": "0.0015",
        //        "loan_fee": "0.18",
        //        "point_type": "0",
        //        "futures_taker_fee": "0.0005",
        //        "futures_maker_fee": "0"
        //    }
        //
        const gtDiscount = this.safeBool (info, 'gt_discount', false);
        let taker: Str = 'taker_fee';
        if (gtDiscount) {
            taker = 'gt_taker_fee';
        }
        let maker: Str = 'maker_fee';
        if (gtDiscount) {
            maker = 'gt_maker_fee';
        }
        const contract = this.safeBool (market, 'contract', false);
        let takerKey: Str = taker;
        if (contract) {
            takerKey = 'futures_taker_fee';
        }
        let makerKey: Str = maker;
        if (contract) {
            makerKey = 'futures_maker_fee';
        }
        return {
            'info': info,
            'symbol': this.safeString (market, 'symbol'),
            'maker': this.safeNumber (info, makerKey),
            'taker': this.safeNumber (info, takerKey),
            'percentage': undefined,
            'tierBased': undefined,
        };
    }

    /**
     * @method
     * @name gate#fetchTransactionFees
     * @deprecated
     * @description please use fetchDepositWithdrawFees instead
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-withdrawal-status
     * @param {string[]|undefined} codes list of unified currency codes
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchTransactionFees (codes: Strings = undefined, params: Dict = {}): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response: List = await this.privateWalletGetWithdrawStatus (params);
        //
        //    {
        //        "currency": "MTN",
        //        "name": "Medicalchain",
        //        "name_cn": "Medicalchain",
        //        "deposit": "0",
        //        "withdraw_percent": "0%",
        //        "withdraw_fix": "900",
        //        "withdraw_day_limit": "500000",
        //        "withdraw_day_limit_remain": "500000",
        //        "withdraw_amount_mini": "900.1",
        //        "withdraw_eachtime_limit": "90000000000",
        //        "withdraw_fix_on_chains": {
        //            "ETH": "900"
        //        }
        //    }
        //
        const result: Dict = {};
        let withdrawFees: Num | Dict = {};
        for (let i = 0; i < response.length; i++) {
            withdrawFees = {};
            const entry = this.safeDict (response, i, {});
            const code = this.safeCurrencyCode (this.safeString (entry, 'currency'));
            if ((codes !== undefined) && !this.inArray (code, codes)) {
                continue;
            }
            const withdrawFixOnChains = this.safeDict (entry, 'withdraw_fix_on_chains');
            if (withdrawFixOnChains === undefined) {
                withdrawFees = this.safeNumber (entry, 'withdraw_fix');
            } else {
                const networkFees: Dict = {};
                const networkIds = Object.keys (withdrawFixOnChains);
                for (let j = 0; j < networkIds.length; j++) {
                    const networkId = networkIds[j];
                    const networkCode = this.networkIdToCode (networkId, code);
                    if (networkCode !== undefined) {
                        networkFees[networkCode] = this.safeNumber (withdrawFixOnChains, networkId);
                    }
                }
                withdrawFees = networkFees;
            }
            result[code as string] = {
                'withdraw': withdrawFees,
                'deposit': undefined,
                'info': entry,
            };
        }
        return result;
    }

    /**
     * @method
     * @name gate#fetchDepositWithdrawFees
     * @description fetch deposit and withdraw fees
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-withdrawal-status
     * @param {string[]|undefined} codes list of unified currency codes
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchDepositWithdrawFees (codes: Strings = undefined, params: Dict = {}): Promise<DepositWithdrawFees> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.privateWalletGetWithdrawStatus (params);
        //
        //    [
        //        {
        //            "currency": "MTN",
        //            "name": "Medicalchain",
        //            "name_cn": "Medicalchain",
        //            "deposit": "0",
        //            "withdraw_percent": "0%",
        //            "withdraw_fix": "900",
        //            "withdraw_day_limit": "500000",
        //            "withdraw_day_limit_remain": "500000",
        //            "withdraw_amount_mini": "900.1",
        //            "withdraw_eachtime_limit": "90000000000",
        //            "withdraw_fix_on_chains": {
        //                "ETH": "900"
        //            }
        //        }
        //    ]
        //
        return this.parseDepositWithdrawFees (response, codes, 'currency');
    }

    override parseDepositWithdrawFee (fee: NullableDict, currency: Currency = undefined): DepositWithdrawFee {
        //
        //    {
        //        "currency": "MTN",
        //        "name": "Medicalchain",
        //        "name_cn": "Medicalchain",
        //        "deposit": "0",
        //        "withdraw_percent": "0%",
        //        "withdraw_fix": "900",
        //        "withdraw_day_limit": "500000",
        //        "withdraw_day_limit_remain": "500000",
        //        "withdraw_amount_mini": "900.1",
        //        "withdraw_eachtime_limit": "90000000000",
        //        "withdraw_fix_on_chains": {
        //            "ETH": "900"
        //        }
        //    }
        //
        const withdrawFixOnChains = this.safeDict (fee, 'withdraw_fix_on_chains');
        const result: DepositWithdrawFee = {
            'info': fee,
            'withdraw': {
                'fee': this.safeNumber (fee, 'withdraw_fix'),
                'percentage': false,
            },
            'deposit': {
                'fee': this.safeNumber (fee, 'deposit'),
                'percentage': false,
            },
            'networks': {},
        };
        const networkFees: Dict = {};
        if (withdrawFixOnChains !== undefined) {
            const chainKeys = Object.keys (withdrawFixOnChains);
            for (let i = 0; i < chainKeys.length; i++) {
                const chainKey = chainKeys[i];
                const currencyId = this.safeString (fee, 'currency');
                const code = this.safeCurrencyCode (currencyId, currency);
                const networkCode = this.networkIdToCode (chainKey, code);
                if (networkCode !== undefined) {
                    networkFees[networkCode] = {
                        'withdraw': {
                            'fee': this.parseNumber (withdrawFixOnChains[chainKey]),
                            'percentage': false,
                        },
                        'deposit': {
                            'fee': undefined,
                            'percentage': undefined,
                        },
                    };
                }
            }
        }
        result['networks'] = networkFees;
        return result;
    }

    /**
     * @method
     * @name gate#fetchFundingHistory
     * @description fetch the history of funding payments paid and received on this account
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history-2
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch funding history for
     * @param {int} [limit] the maximum number of funding history structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding history structure]{@link https://docs.ccxt.com/?id=funding-history-structure}
     */
    override async fetchFundingHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingHistory[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        // let defaultType = 'future';
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const symbolResolved: Str = (market !== undefined) ? market['symbol'] : undefined;
        const [ type, query ] = this.handleMarketTypeAndParams ('fetchFundingHistory', market, params);
        const [ request, requestParams ] = this.prepareRequest (market, type, query);
        request['type'] = 'fund';  // 'dnw' 'pnl' 'fee' 'refr' 'fund' 'point_dnw' 'point_fee' 'point_refr'
        if (since !== undefined) {
            // from should be integer
            request['from'] = this.parseToInt (since / 1000);
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        //
        //    [
        //        {
        //            "time": 1646899200,
        //            "change": "-0.027722",
        //            "balance": "11.653120591841",
        //            "text": "XRP_USDT",
        //            "type": "fund"
        //        },
        //        ...
        //    ]
        //
        if (type === 'swap') {
            const swapHistory: List = await this.privateFuturesGetSettleAccountBook (this.extend (request, requestParams));
            return this.parseFundingHistories (swapHistory, symbolResolved, since, limit);
        } else if (type === 'future') {
            const futureHistory: List = await this.privateDeliveryGetSettleAccountBook (this.extend (request, requestParams));
            return this.parseFundingHistories (futureHistory, symbolResolved, since, limit);
        }
        throw new NotSupported (this.id + ' fetchFundingHistory() only support swap & future market type');
    }

    parseFundingHistories (response: List, symbol: Str, since: Int, limit: Int): FundingHistory[] {
        const result: FundingHistory[] = [];
        for (let i = 0; i < response.length; i++) {
            const entry = this.safeDict (response, i);
            const funding = this.parseFundingHistory (entry);
            result.push (funding);
        }
        const sorted = this.sortBy (result, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, symbol, since, limit);
    }

    parseFundingHistory (info: NullableDict, market: Market = undefined): FundingHistory {
        //
        //    {
        //        "time": 1646899200,
        //        "change": "-0.027722",
        //        "balance": "11.653120591841",
        //        "text": "XRP_USDT",
        //        "type": "fund"
        //    }
        //
        const timestamp = this.safeTimestamp (info, 'time');
        const marketId = this.safeString (info, 'text');
        const marketResolved: Market = this.safeMarket (marketId, market, '_', 'swap');
        return {
            'info': info,
            'symbol': this.safeString (marketResolved, 'symbol'),
            'code': this.safeString (marketResolved, 'settle'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'id': undefined,
            'amount': this.safeNumber (info, 'change'),
        };
    }

    /**
     * @method
     * @name gate#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-market-depth-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-market-depth-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-market-depth-information-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-options-contract-order-book
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        //
        //     const request: Dict = {
        //         'currency_pair': market['id'],
        //         'interval': '0', // depth, 0 means no aggregation is applied, default to 0
        //         'limit': limit, // maximum number of order depth data in asks or bids
        //         'with_id': true, // return order book ID
        //     };
        //
        if (this.isGateStock (market)) {
            throw new NotSupported (this.id + ' stock quotes have no sizes, use fetchTicker() for bid and ask prices');
        }
        const [ request, query ] = this.prepareRequest (market, market['type'], params);
        if (limit !== undefined) {
            // gateeu returns an empty book for a spot limit above 100
            const maxSpotLimit = this.parseToInt (this.handleOption ('fetchOrderBook', 'maxSpotLimit', 1000));
            const maxLimit = (market['spot']) ? maxSpotLimit : 300;
            request['limit'] = Math.min (limit, maxLimit);
        }
        request['with_id'] = true;
        const response: Dict = await this.requestOrderBook (market, this.extend (request, query));
        //
        // spot
        //
        //     {
        //         "id": 6358770031
        //         "current": 1634345973275,
        //         "update": 1634345973271,
        //         "asks": [
        //             ["2.2241","12449.827"],
        //             ["2.2242","200"],
        //             ["2.2244","826.931"],
        //             ["2.2248","3876.107"],
        //             ["2.225","2377.252"],
        //             ["2.22509","439.484"],
        //             ["2.2251","1489.313"],
        //             ["2.2253","714.582"],
        //             ["2.2254","1349.784"],
        //             ["2.2256","234.701"]],
        //          "bids": [
        //             ["2.2236","32.465"],
        //             ["2.2232","243.983"],
        //             ["2.2231","32.207"],
        //             ["2.223","449.827"],
        //             ["2.2228","7.918"],
        //             ["2.2227","12703.482"],
        //             ["2.2226","143.033"],
        //             ["2.2225","143.027"],
        //             ["2.2224","1369.352"],
        //             ["2.2223","756.063"]
        //         ]
        //     }
        //
        // swap, future and option
        //
        //     {
        //         "id": 6358770031
        //         "current": 1634350208.745,
        //         "asks": [
        //             {"s": 24909, "p": "61264.8"},
        //             {"s": 81, "p": "61266.6"},
        //             {"s": 2000, "p": "61267.6"},
        //             {"s": 490, "p": "61270.2"},
        //             {"s": 12, "p": "61270.4"},
        //             {"s": 11782, "p": "61273.2"},
        //             {"s": 14666, "p": "61273.3"},
        //             {"s": 22541, "p": "61273.4"},
        //             {"s": 33, "p": "61273.6"},
        //             {"s": 11980, "p": "61274.5"}
        //         ],
        //         "bids": [
        //             {"s": 41844, "p": "61264.7"},
        //             {"s": 13783, "p": "61263.3"},
        //             {"s": 1143, "p": "61259.8"},
        //             {"s": 81, "p": "61258.7"},
        //             {"s": 2471, "p": "61257.8"},
        //             {"s": 2471, "p": "61257.7"},
        //             {"s": 2471, "p": "61256.5"},
        //             {"s": 3, "p": "61254.2"},
        //             {"s": 114, "p": "61252.4"},
        //             {"s": 14372, "p": "61248.6"}
        //         ],
        //         "update": 1634350208.724
        //     }
        //
        const current = this.safeInteger (response, 'current');
        if (current === undefined) {
            throw new ExchangeError (this.id + ' method() missing timestamp');
        }
        let timestamp: Int = current;
        if (!market['spot']) {
            timestamp = current * 1000;
        }
        const priceKey = (market['spot']) ? 0 : 'p';
        const amountKey = (market['spot']) ? 1 : 's';
        const nonce = this.safeInteger (response, 'id');
        const result = this.parseOrderBook (response, symbol, timestamp, 'bids', 'asks', priceKey, amountKey);
        result['nonce'] = nonce;
        return result;
    }

    async requestOrderBook (market: Market, request: Dict): Promise<Dict> {
        if ((this.safeBool (market, 'spot', false)) || (this.safeBool (market, 'margin', false))) {
            return await this.publicSpotGetOrderBook (request);
        } else if (this.safeBool (market, 'swap', false)) {
            return await this.publicFuturesGetSettleOrderBook (request);
        } else if (this.safeBool (market, 'future', false)) {
            return await this.publicDeliveryGetSettleOrderBook (request);
        } else if (this.safeBool (market, 'option', false)) {
            return await this.publicOptionsGetOrderBook (request);
        }
        throw new NotSupported (this.id + ' fetchOrderBook() not support this market type');
    }

    /**
     * @method
     * @name gate#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-currency-pair-ticker-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-options-market-ticker-information
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            const stockResponse = await this.publicStockGetMarketSymbolOrderbook (this.extend (this.omit (params, 'stock'), { 'symbol': market['id'] }));
            const data = this.safeDict (stockResponse, 'data', {});
            const bid = this.safeDict (this.safeList (data, 'bids', []), 0);
            const ask = this.safeDict (this.safeList (data, 'asks', []), 0);
            const timestamp = this.safeInteger (stockResponse, 'timestamp');
            return this.safeTicker ({
                'symbol': symbol,
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'bid': this.safeNumber (bid, 'p'),
                'ask': this.safeNumber (ask, 'p'),
                'info': data,
            }, market);
        }
        const [ request, query ] = this.prepareRequest (market, undefined, params);
        const response: List = await this.requestTickers (market, request, query);
        let ticker: NullableDict = undefined;
        if (market['option']) {
            const optionMarketId = market['id'];
            for (let i = 0; i < response.length; i++) {
                const entry = this.safeDict (response, i);
                const entryName = this.safeString (entry, 'name');
                if (entryName === optionMarketId) {
                    ticker = entry;
                    break;
                }
            }
        } else {
            ticker = this.safeDict (response, 0);
        }
        if (ticker === undefined) {
            throw new NullResponse (this.id + ' fetchTicker() returned empty response');
        }
        return this.parseTicker (this.extend ({}, ticker), market);
    }

    async requestTickers (market: Market, request: Dict, query: Dict): Promise<List> {
        if ((this.safeBool (market, 'spot', false)) || (this.safeBool (market, 'margin', false))) {
            return await this.publicSpotGetTickers (this.extend (request, query));
        } else if (this.safeBool (market, 'swap', false)) {
            return await this.publicFuturesGetSettleTickers (this.extend (request, query));
        } else if (this.safeBool (market, 'future', false)) {
            return await this.publicDeliveryGetSettleTickers (this.extend (request, query));
        } else if (this.safeBool (market, 'option', false)) {
            const marketId: string = this.safeString (market, 'id', '');
            const optionParts = marketId.split ('-');
            request['underlying'] = this.safeString (optionParts, 0);
            return await this.publicOptionsGetTickers (this.extend (request, query));
        }
        throw new NotSupported (this.id + ' fetchTicker() not support this market type');
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        // SPOT
        //
        //     {
        //         "currency_pair": "KFC_USDT",
        //         "last": "7.255",
        //         "lowest_ask": "7.298",
        //         "highest_bid": "7.218",
        //         "change_percentage": "-1.18",
        //         "base_volume": "1219.053687865",
        //         "quote_volume": "8807.40299875455",
        //         "high_24h": "7.262",
        //         "low_24h": "7.095"
        //     }
        //
        // LINEAR/DELIVERY
        //
        //     {
        //         "contract": "BTC_USDT",
        //         "last": "6432",
        //         "low_24h": "6278",
        //         "high_24h": "6790",
        //         "change_percentage": "4.43",
        //         "total_size": "32323904",
        //         "volume_24h": "184040233284",
        //         "volume_24h_btc": "28613220",
        //         "volume_24h_usd": "184040233284",
        //         "volume_24h_base": "28613220",
        //         "volume_24h_quote": "184040233284",
        //         "volume_24h_settle": "28613220",
        //         "mark_price": "6534",
        //         "funding_rate": "0.0001",
        //         "funding_rate_indicative": "0.0001",
        //         "index_price": "6531"
        //     }
        //
        // bookTicker
        //    {
        //        "t": 1671363004228,
        //        "u": 9793320464,
        //        "s": "BTC_USDT",
        //        "b": "16716.8", // best bid price
        //        "B": "0.0134", // best bid size
        //        "a": "16716.9", // best ask price
        //        "A": "0.0353" // best ask size
        //     }
        //
        // option
        //
        //     {
        //         "vega": "0.00002",
        //         "leverage": "12.277188268663",
        //         "ask_iv": "0",
        //         "delta": "-0.99999",
        //         "last_price": "0",
        //         "theta": "-0.00661",
        //         "bid1_price": "1096",
        //         "mark_iv": "0.7799",
        //         "name": "BTC_USDT-20230608-28500-P",
        //         "bid_iv": "0",
        //         "ask1_price": "2935",
        //         "mark_price": "2147.3",
        //         "position_size": 0,
        //         "bid1_size": 12,
        //         "ask1_size": -14,
        //         "gamma": "0"
        //     }
        //
        const marketId = this.safeStringN (ticker, [ 'currency_pair', 'contract', 'name' ]);
        let marketType: Str = 'spot';
        if (this.safeString (ticker, 'mark_price') !== undefined) {
            marketType = 'contract';
        }
        const symbol = this.safeSymbol (marketId, market, '_', marketType);
        const last = this.safeString2 (ticker, 'last', 'last_price');
        const ask = this.safeStringN (ticker, [ 'lowest_ask', 'a', 'ask1_price' ]);
        const bid = this.safeStringN (ticker, [ 'highest_bid', 'b', 'bid1_price' ]);
        const high = this.safeString (ticker, 'high_24h');
        const low = this.safeString (ticker, 'low_24h');
        const bidVolume = this.safeString2 (ticker, 'B', 'bid1_size');
        const askVolume = this.safeString2 (ticker, 'A', 'ask1_size');
        const timestamp = this.safeInteger (ticker, 't');
        let baseVolume = this.safeString2 (ticker, 'base_volume', 'volume_24h_base');
        if (baseVolume === 'nan') {
            baseVolume = '0';
        }
        let quoteVolume = this.safeString2 (ticker, 'quote_volume', 'volume_24h_quote');
        if (quoteVolume === 'nan') {
            quoteVolume = '0';
        }
        const percentage = this.safeString (ticker, 'change_percentage');
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': high,
            'low': low,
            'bid': bid,
            'bidVolume': bidVolume,
            'ask': ask,
            'askVolume': askVolume,
            'vwap': undefined,
            'open': undefined,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': percentage,
            'average': undefined,
            'baseVolume': baseVolume,
            'quoteVolume': quoteVolume,
            'markPrice': this.safeString (ticker, 'mark_price'),
            'indexPrice': this.safeString (ticker, 'index_price'),
            'info': ticker,
        }, market);
    }

    /**
     * @method
     * @name gate#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-currency-pair-ticker-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-options-market-ticker-information
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] fetch stock quotes for the specified symbols
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const first = this.safeString (symbolsNormalized, 0);
        let market: Market = undefined;
        if (first !== undefined) {
            market = this.market (first);
        }
        if (this.isGateStock (market) || this.safeBool (params, 'stock', false)) {
            if (symbolsNormalized === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchTickers() requires symbols for stock markets');
            }
            const tickers: Tickers = {};
            for (let i = 0; i < symbolsNormalized.length; i++) {
                const stockSymbol = this.safeString (symbolsNormalized, i) as string;
                tickers[stockSymbol] = await this.fetchTicker (stockSymbol, this.omit (params, 'stock'));
            }
            return tickers;
        }
        const [ type, query ] = this.handleMarketTypeAndParams ('fetchTickers', market, params);
        const [ request, requestParams ] = this.prepareRequest (undefined, type, query);
        request['timezone'] = 'utc0'; // default to utc
        if (type === 'spot' || type === 'margin') {
            return this.parseTickers (await this.publicSpotGetTickers (this.extend (request, requestParams)), symbolsNormalized);
        } else if (type === 'swap') {
            return this.parseTickers (await this.publicFuturesGetSettleTickers (this.extend (request, requestParams)), symbolsNormalized);
        } else if (type === 'future') {
            return this.parseTickers (await this.publicDeliveryGetSettleTickers (this.extend (request, requestParams)), symbolsNormalized);
        } else if (type === 'option') {
            if (symbolsNormalized === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchTickers() requires a symbols argument');
            }
            const marketId = this.safeString (market, 'id');
            const optionParts = (marketId as string).split ('-');
            request['underlying'] = this.safeString (optionParts, 0);
            return this.parseTickers (await this.publicOptionsGetTickers (this.extend (request, requestParams)), symbolsNormalized);
        }
        throw new NotSupported (this.id + ' fetchTickers() not support this market type, provide symbols or set params["defaultType"] to one from spot/margin/swap/future/option');
    }

    parseBalanceHelper (entry: Dict): Dict {
        const account: BalanceAccount = this.account ();
        account['used'] = this.safeString2 (entry, 'freeze', 'locked');
        account['free'] = this.safeString (entry, 'available');
        account['total'] = this.safeString (entry, 'total');
        const borrowed = this.safeString (entry, 'borrowed');
        if (borrowed !== undefined) {
            account['debt'] = borrowed;
        }
        return account;
    }

    /**
     * @method
     * @name gate#fetchBalance
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-unified-account-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-spot-trading-accounts
     * @see https://www.gate.com/docs/developers/apiv4/en/#margin-account-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#funding-account-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-futures-account
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-futures-account-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-account-information
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {object} [params] exchange specific parameters
     * @param {string} [params.type] spot, margin, swap or future, if not provided this.options['defaultType'] is used
     * @param {string} [params.settle] 'btc' or 'usdt' - settle currency for perpetual swap and future - default="usdt" for swap and "btc" for future
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {string} [params.symbol] margin only - unified ccxt symbol
     * @param {boolean} [params.unifiedAccount] default false, set to true for fetching the unified account balance
     * @param {boolean} [params.stock] query the stock account
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ stock, stockParams ] = this.handleOptionBoolAndParams (params, 'fetchBalance', 'stock', false);
        if (stock) {
            const assets = await this.privateStockGetUsersAssets (stockParams);
            const stockData = this.safeDict (assets, 'data', {});
            const stockBalance: Dict = {
                'info': assets,
                'timestamp': this.safeInteger (assets, 'timestamp'),
                'USDT': {
                    'total': this.safeString (stockData, 'balance'),
                    'free': this.safeString (stockData, 'available'),
                    'debt': this.safeString (stockData, 'loan_amount'),
                },
            };
            return this.safeBalance (stockBalance);
        }
        await this.loadUnifiedStatus ();
        const symbol = this.safeString (params, 'symbol');
        const paramsOmitted: Dict = this.omit (params, 'symbol');
        const [ isUnifiedAccount, paramsUnifiedAccount ] = this.handleOptionBoolAndParams (paramsOmitted, 'fetchBalance', 'unifiedAccount', false);
        const [ type, query ] = this.handleMarketTypeAndParams ('fetchBalance', undefined, paramsUnifiedAccount);
        const [ request, requestParams ] = this.prepareRequest (undefined, type, query);
        const [ marginMode, requestQuery ] = this.getMarginMode (false, requestParams);
        if (symbol !== undefined) {
            const market = this.market (symbol);
            request['currency_pair'] = market['id'];
        }
        const isolated = marginMode === 'margin' && type === 'spot';
        const infoBox: Dict = {};
        let data: List = [];
        if (isUnifiedAccount) {
            infoBox['dict'] = await this.privateUnifiedGetAccounts (this.extend (request, paramsUnifiedAccount));
        } else if (type === 'spot') {
            if (marginMode === 'spot') {
                const accounts: List = await this.privateSpotGetAccounts (this.extend (request, requestQuery));
                data = accounts;
            } else if (marginMode === 'margin') {
                const marginAccounts: List = await this.privateMarginGetAccounts (this.extend (request, requestQuery));
                data = marginAccounts;
            } else if (marginMode === 'cross_margin') {
                infoBox['dict'] = await this.privateMarginGetCrossAccounts (this.extend (request, requestQuery));
            } else {
                throw new NotSupported (this.id + ' fetchBalance() not support this marginMode');
            }
        } else if (type === 'funding') {
            const fundingAccounts: List = await this.privateMarginGetFundingAccounts (this.extend (request, requestQuery));
            data = fundingAccounts;
        } else if (type === 'swap') {
            const swapAccount: Dict = await this.privateFuturesGetSettleAccounts (this.extend (request, requestQuery));
            data = [ swapAccount ];
        } else if (type === 'future') {
            const futureAccount: Dict = await this.privateDeliveryGetSettleAccounts (this.extend (request, requestQuery));
            data = [ futureAccount ];
        } else if (type === 'option') {
            const optionAccount: Dict = await this.privateOptionsGetAccounts (this.extend (request, requestQuery));
            data = [ optionAccount ];
        } else {
            throw new NotSupported (this.id + ' fetchBalance() not support this market type');
        }
        //
        // Spot / margin funding
        //
        //     [
        //         {
        //             "currency": "DBC",
        //             "available": "0",
        //             "locked": "0"
        //             "lent": "0", // margin funding only
        //             "total_lent": "0" // margin funding only
        //         },
        //         ...
        //     ]
        //
        //  Margin
        //
        //    [
        //        {
        //            "currency_pair": "DOGE_USDT",
        //            "locked": false,
        //            "risk": "9999.99",
        //            "base": {
        //                "currency": "DOGE",
        //                "available": "0",
        //                "locked": "0",
        //                "borrowed": "0",
        //                "interest": "0"
        //            },
        //            "quote": {
        //                "currency": "USDT",
        //                "available": "0.73402",
        //                "locked": "0",
        //                "borrowed": "0",
        //                "interest": "0"
        //            }
        //        },
        //        ...
        //    ]
        //
        // Cross margin
        //
        //    {
        //        "user_id": 10406147,
        //        "locked": false,
        //        "balances": {
        //            "USDT": {
        //                "available": "1",
        //                "freeze": "0",
        //                "borrowed": "0",
        //                "interest": "0"
        //            }
        //        },
        //        "total": "1",
        //        "borrowed": "0",
        //        "interest": "0",
        //        "risk": "9999.99"
        //    }
        //
        //  Perpetual Swap
        //
        //    {
        //        "order_margin": "0",
        //        "point": "0",
        //        "bonus": "0",
        //        "history": {
        //            "dnw": "2.1321",
        //            "pnl": "11.5351",
        //            "refr": "0",
        //            "point_fee": "0",
        //            "fund": "-0.32340576684",
        //            "bonus_dnw": "0",
        //            "point_refr": "0",
        //            "bonus_offset": "0",
        //            "fee": "-0.20132775",
        //            "point_dnw": "0",
        //        },
        //        "unrealised_pnl": "13.315100000006",
        //        "total": "12.51345151332",
        //        "available": "0",
        //        "in_dual_mode": false,
        //        "currency": "USDT",
        //        "position_margin": "12.51345151332",
        //        "user": "6333333",
        //    }
        //
        // Delivery Future
        //
        //    {
        //        "order_margin": "0",
        //        "point": "0",
        //        "history": {
        //            "dnw": "1",
        //            "pnl": "0",
        //            "refr": "0",
        //            "point_fee": "0",
        //            "point_dnw": "0",
        //            "settle": "0",
        //            "settle_fee": "0",
        //            "point_refr": "0",
        //            "fee": "0",
        //        },
        //        "unrealised_pnl": "0",
        //        "total": "1",
        //        "available": "1",
        //        "currency": "USDT",
        //        "position_margin": "0",
        //        "user": "6333333",
        //    }
        //
        // option
        //
        //     {
        //         "order_margin": "0",
        //         "bid_order_margin": "0",
        //         "init_margin": "0",
        //         "history": {
        //             "dnw": "32",
        //             "set": "0",
        //             "point_fee": "0",
        //             "point_dnw": "0",
        //             "prem": "0",
        //             "point_refr": "0",
        //             "insur": "0",
        //             "fee": "0",
        //             "refr": "0"
        //         },
        //         "total": "32",
        //         "available": "32",
        //         "liq_triggered": false,
        //         "maint_margin": "0",
        //         "ask_order_margin": "0",
        //         "point": "0",
        //         "position_notional_limit": "2000000",
        //         "unrealised_pnl": "0",
        //         "equity": "32",
        //         "user": 5691076,
        //         "currency": "USDT",
        //         "short_enabled": false,
        //         "orders_limit": 10
        //     }
        //
        // unified
        //
        //     {
        //         "user_id": 10001,
        //         "locked": false,
        //         "balances": {
        //             "ETH": {
        //                 "available": "0",
        //                 "freeze": "0",
        //                 "borrowed": "0.075393666654",
        //                 "negative_liab": "0",
        //                 "futures_pos_liab": "0",
        //                 "equity": "1016.1",
        //                 "total_freeze": "0",
        //                 "total_liab": "0"
        //             },
        //             "POINT": {
        //                 "available": "9999999999.017023138734",
        //                 "freeze": "0",
        //                 "borrowed": "0",
        //                 "negative_liab": "0",
        //                 "futures_pos_liab": "0",
        //                 "equity": "12016.1",
        //                 "total_freeze": "0",
        //                 "total_liab": "0"
        //             },
        //             "USDT": {
        //                 "available": "0.00000062023",
        //                 "freeze": "0",
        //                 "borrowed": "0",
        //                 "negative_liab": "0",
        //                 "futures_pos_liab": "0",
        //                 "equity": "16.1",
        //                 "total_freeze": "0",
        //                 "total_liab": "0"
        //             }
        //         },
        //         "total": "230.94621713",
        //         "borrowed": "161.66395521",
        //         "total_initial_margin": "1025.0524665088",
        //         "total_margin_balance": "3382495.944473949183",
        //         "total_maintenance_margin": "205.01049330176",
        //         "total_initial_margin_rate": "3299.827135672679",
        //         "total_maintenance_margin_rate": "16499.135678363399",
        //         "total_available_margin": "3381470.892007440383",
        //         "unified_account_total": "3381470.892007440383",
        //         "unified_account_total_liab": "0",
        //         "unified_account_total_equity": "100016.1",
        //         "leverage": "2"
        //     }
        //
        const dictInfo = this.safeDict (infoBox, 'dict');
        if (dictInfo !== undefined) {
            const balances = this.safeDict (dictInfo, 'balances');
            const flatBalances: Dict[] = [];
            if (balances !== undefined) { // True for cross_margin and unified
                // inject currency and create an artificial balance object
                // so it can follow the existent flow
                const keys = Object.keys (balances);
                for (let i = 0; i < keys.length; i++) {
                    const currencyId = keys[i];
                    const content: Dict = this.extend ({}, this.safeDict (balances, currencyId, {}));
                    content['currency'] = currencyId;
                    flatBalances.push (content);
                }
            }
            data = flatBalances;
        }
        let result: Dict = {
            'info': data,
        };
        if (dictInfo !== undefined) {
            result['info'] = dictInfo;
        }
        for (let i = 0; i < data.length; i++) {
            const entry: Dict = this.extend ({}, this.safeDict (data, i));
            if (isolated) {
                const base = this.safeDict (entry, 'base', {});
                const quote = this.safeDict (entry, 'quote', {});
                const baseCode = this.safeCurrencyCode (this.safeString (base, 'currency'));
                const quoteCode = this.safeCurrencyCode (this.safeString (quote, 'currency'));
                result = this.mergeBalanceAccount (result, baseCode as string, this.parseBalanceHelper (base));
                result = this.mergeBalanceAccount (result, quoteCode as string, this.parseBalanceHelper (quote));
            } else {
                const code = this.safeCurrencyCode (this.safeString (entry, 'currency'));
                result[code as string] = this.parseBalanceHelper (entry);
            }
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name gate#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://www.gate.com/docs/developers/apiv4/en/#market-k-line-chart                       // spot
     * @see https://www.gate.com/docs/developers/apiv4/en/#futures-market-k-line-chart               // swap
     * @see https://www.gate.com/docs/developers/apiv4/en/#futures-market-k-line-chart-2             // future
     * @see https://www.gate.com/docs/developers/apiv4/en/#options-contract-market-candlestick-chart // option
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch, limit is conflicted with since and params["until"], If either since and params["until"] is specified, request will be rejected
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.price] "mark" or "index" for mark price and index price candles
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume (units in quote currency)
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            throw new NotSupported (this.id + ' fetchOHLCV() is not supported for stock markets');
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchOHLCV', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic ('fetchOHLCV', symbol, since, limit, timeframe, paramsPaginate, 1000) as OHLCV[];
        }
        if (market['option']) {
            return await this.fetchOptionOHLCV (symbol, timeframe, since, limit, paramsPaginate);
        }
        const price: string = this.safeString (paramsPaginate, 'price', '');
        const [ request, paramsRequest ] = this.prepareRequest (market, undefined, paramsPaginate);
        request['interval'] = this.safeString (this.timeframes, timeframe, timeframe);
        const maxLimit = (market['contract']) ? 1999 : 1000;
        const limitValue: Int = (limit === undefined) ? maxLimit : Math.min (limit, maxLimit);
        const untilMs = this.safeInteger (paramsRequest, 'until');
        const paramsOmitted = this.omit (paramsRequest, 'until');
        if (since !== undefined) {
            const duration = this.parseTimeframe (timeframe);
            const fromTimestamp = this.parseToInt (since / 1000);
            request['from'] = fromTimestamp;
            const distance = (limitValue - 1) * duration;
            const toTimestamp = this.sum (fromTimestamp, distance);
            const currentTimestamp = this.seconds ();
            const to = Math.min (toTimestamp, currentTimestamp);
            if (untilMs !== undefined) {
                const untilSeconds: number = this.parseToInt (untilMs / 1000);
                let toValue: number = to;
                if (untilSeconds < to) {
                    toValue = untilSeconds;
                }
                request['to'] = toValue;
            } else {
                request['to'] = to;
            }
        } else {
            if (untilMs !== undefined) {
                request['to'] = this.parseToInt (untilMs / 1000);
            }
            request['limit'] = limitValue;
        }
        if (market['contract']) {
            const isMark = (price === 'mark');
            const isIndex = (price === 'index');
            if (isMark || isIndex) {
                const marketId: string = this.safeString (market, 'id', '');
                const contractId: string = price + '_' + marketId;
                request['contract'] = contractId;
            }
            let paramsContract = paramsOmitted;
            if (isMark || isIndex) {
                paramsContract = this.omit (paramsOmitted, 'price');
            }
            if (market['future']) {
                const futureCandles: List = await this.publicDeliveryGetSettleCandlesticks (this.extend (request, paramsContract));
                return this.parseOHLCVs (this.toArray (futureCandles), market, timeframe, since, limitValue);
            } else if (market['swap']) {
                const swapCandles: List = await this.publicFuturesGetSettleCandlesticks (this.extend (request, paramsContract));
                return this.parseOHLCVs (this.toArray (swapCandles), market, timeframe, since, limitValue);
            }
            return this.parseOHLCVs ([], market, timeframe, since, limitValue);
        }
        const spotCandles: List = await this.publicSpotGetCandlesticks (this.extend (request, paramsOmitted));
        return this.parseOHLCVs (this.toArray (spotCandles), market, timeframe, since, limitValue);
    }

    async fetchOptionOHLCV (symbol: string, timeframe: Str = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        // separated option logic because the from, to and limit parameters weren't functioning
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ request, paramsValue ] = this.prepareRequest (market, undefined, params);
        request['interval'] = this.safeString (this.timeframes, timeframe, timeframe);
        const response = await this.publicOptionsGetCandlesticks (this.extend (request, paramsValue));
        return this.parseOHLCVs (this.toArray (response), market, timeframe, since, limit);
    }

    /**
     * @method
     * @name gate#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-all-futures-trading-statistics
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure} to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest funding rate to fetch
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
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
        if (paginate) {
            return await this.fetchPaginatedCallDynamic ('fetchFundingRateHistory', symbol, since, limit, paramsPaginate, 1000) as FundingRateHistory[];
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new BadSymbol (this.id + ' fetchFundingRateHistory() supports swap contracts only');
        }
        const [ request, paramsRequest ] = this.prepareRequest (market, undefined, paramsPaginate);
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (since !== undefined) {
            request['from'] = this.parseToInt (since / 1000);
        }
        const until = this.safeInteger (paramsRequest, 'until');
        if (until !== undefined) {
            request['to'] = this.parseToInt (until / 1000);
        }
        const response: List = await this.publicFuturesGetSettleFundingRate (this.extend (request, this.omit (paramsRequest, 'until')));
        //
        //     {
        //         "r": "0.00063521",
        //         "t": "1621267200000",
        //     }
        //
        const rates: object[] = [];
        for (let i = 0; i < response.length; i++) {
            const entry = this.safeDict (response, i, {});
            const timestamp = this.safeTimestamp (entry, 't');
            rates.push ({
                'info': entry,
                'symbol': symbol,
                'fundingRate': this.safeNumber (entry, 'r'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
            });
        }
        const sorted = this.sortBy (rates, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, market['symbol'], since, limit) as FundingRateHistory[];
    }

    override parseOHLCV (ohlcv: Dict | List, market: Market = undefined): OHLCV {
        //
        // Spot market candles
        //
        //    [
        //        "1660957920", // timestamp
        //        "6227.070147198573", // quote volume
        //        "0.0000133485", // close
        //        "0.0000133615", // high
        //        "0.0000133347", // low
        //        "0.0000133468", // open
        //        "466641934.99" // base volume
        //    ]
        //
        //
        // Swap, Future, Option, Mark and Index price candles
        //
        //     {
        //          "t":1632873600,         // Unix timestamp in seconds
        //          "o": "41025",           // Open price
        //          "h": "41882.17",        // Highest price
        //          "c": "41776.92",        // Close price
        //          "l": "40783.94"         // Lowest price
        //     }
        //
        if (Array.isArray (ohlcv)) {
            return [
                this.safeTimestamp (ohlcv, 0),   // unix timestamp in seconds
                this.safeNumber (ohlcv, 5),      // open price
                this.safeNumber (ohlcv, 3),      // highest price
                this.safeNumber (ohlcv, 4),      // lowest price
                this.safeNumber (ohlcv, 2),      // close price
                this.safeNumber (ohlcv, 6),      // trading volume
            ];
        } else {
            // Swap, Future, Option, Mark and Index price candles
            return [
                this.safeTimestamp (ohlcv, 't'), // unix timestamp in seconds
                this.safeNumber (ohlcv, 'o'),    // open price
                this.safeNumber (ohlcv, 'h'),    // highest price
                this.safeNumber (ohlcv, 'l'),    // lowest price
                this.safeNumber (ohlcv, 'c'),    // close price
                this.safeNumber (ohlcv, 'v'),    // trading volume, undefined for mark or index price
            ];
        }
    }

    /**
     * @method
     * @name gate#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-market-transaction-records
     * @see https://www.gate.com/docs/developers/apiv4/en/#futures-market-transaction-records
     * @see https://www.gate.com/docs/developers/apiv4/en/#futures-market-transaction-records-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#market-trade-records
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest trade to fetch
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @param {string} [params.timeUnit] set to 'microsecond' for additional futures trade timestamps in info.create_time_us
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchTrades', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic ('fetchTrades', symbol, since, limit, paramsPaginate) as Trade[];
        }
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            throw new NotSupported (this.id + ' fetchTrades() is not supported for stock markets');
        }
        //
        // spot
        //
        //     const request: Dict = {
        //         'currency_pair': market['id'],
        //         'limit': limit, // maximum number of records to be returned in a single list
        //         'last_id': 'id', // specify list staring point using the id of last record in previous list-query results
        //         'reverse': false, // true to retrieve records where id is smaller than the specified last_id, false to retrieve records where id is larger than the specified last_id
        //     };
        //
        // swap, future
        //
        //     const request: Dict = {
        //         'settle': market['settleId'],
        //         'contract': market['id'],
        //         'limit': limit, // maximum number of records to be returned in a single list
        //         'last_id': 'id', // specify list staring point using the id of last record in previous list-query results
        //         'from': since / 1000), // starting time in seconds, if not specified, to and limit will be used to limit response items
        //         'to': this.seconds (), // end time in seconds, default to current time
        //     };
        //
        const [ request, query ] = this.prepareRequest (market, undefined, paramsPaginate);
        const until = this.safeInteger2 (paramsPaginate, 'to', 'until');
        if (until !== undefined) {
            request['to'] = this.parseToInt (until / 1000);
        }
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000); // default 100, max 1000
        }
        if (since !== undefined && (market['contract'])) {
            request['from'] = this.parseToInt (since / 1000);
        }
        //
        // spot
        //
        //     [
        //         {
        //             "id": "1852958144",
        //             "create_time": "1634673259",
        //             "create_time_ms": "1634673259378.105000",
        //             "currency_pair": "ADA_USDT",
        //             "side": "sell",
        //             "amount": "307.078",
        //             "price": "2.104",
        //         }
        //     ]
        //
        // perpetual swap
        //
        //     [
        //         {
        //              "size": "2",
        //              "id": "2522911",
        //              "create_time_ms": "1634673380.182",
        //              "create_time": "1634673380.182",
        //              "contract": "ADA_USDT",
        //              "price": "2.10486",
        //         }
        //     ]
        //
        // option
        //
        //     [
        //         {
        //             "size": -5,
        //             "id": 25,
        //             "create_time": 1682378573,
        //             "contract": "ETH_USDT-20230526-2000-P",
        //             "price": "209.1"
        //         }
        //     ]
        //
        if (market['type'] === 'spot' || market['type'] === 'margin') {
            return this.parseTrades (await this.publicSpotGetTrades (this.extend (request, query)), market, since, limit);
        } else if (market['swap']) {
            return this.parseTrades (await this.publicFuturesGetSettleTrades (this.extend (request, query)), market, since, limit);
        } else if (market['future']) {
            return this.parseTrades (await this.publicDeliveryGetSettleTrades (this.extend (request, query)), market, since, limit);
        } else if (market['type'] === 'option') {
            return this.parseTrades (await this.publicOptionsGetTrades (this.extend (request, query)), market, since, limit);
        }
        throw new NotSupported (this.id + ' fetchTrades() not support this market type.');
    }

    /**
     * @method
     * @name gate#fetchOrderTrades
     * @description fetch all the trades made from a single order
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-by-time-range
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-4
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} id order id
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchOrderTrades (id: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOrderTrades() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        //
        //      [
        //          {
        //              "id":"3711449544",
        //              "create_time":"1655486040",
        //              "create_time_ms":"1655486040177.599900",
        //              "currency_pair":"SHIB_USDT",
        //              "side":"buy",
        //              "role":"taker",
        //              "amount":"1360039",
        //              "price":"0.0000081084",
        //              "order_id":"169717399644",
        //              "fee":"2720.078",
        //              "fee_currency":"SHIB",
        //              "point_fee":"0",
        //              "gt_fee":"0"
        //          }
        //      ]
        //
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            if (since !== undefined) {
                throw new NotSupported (this.id + ' stock fills have no timestamps, use params.page instead of since');
            }
            const request: Dict = { 'order_id': id };
            if (limit !== undefined) {
                request['page_size'] = Math.min (limit, 100);
            }
            const response = await this.privateStockGetOrdersDeals (this.extend (this.omit (params, 'stock'), request));
            const data = this.safeDict (response, 'data', {});
            const rows = this.safeList (data, 'list', []);
            const result: Trade[] = [];
            for (let i = 0; i < rows.length; i++) {
                const deal = this.safeDict (rows, i, {});
                const side = this.safeInteger (deal, 'side');
                const tradeSide = (side === 2) ? 'buy' : 'sell';
                const trade = this.safeTrade ({
                    'id': this.safeString2 (deal, 'deal_id', 'id'),
                    'order': this.safeString (deal, 'order_id', id),
                    'symbol': symbol,
                    'side': tradeSide,
                    'takerOrMaker': this.safeString (deal, 'role'),
                    'price': this.safeString (deal, 'price'),
                    'amount': this.safeString (deal, 'quantity'),
                    'cost': this.safeString (deal, 'value'),
                    'fee': { 'currency': market['quote'], 'cost': this.safeNumber (deal, 'fee') },
                    'info': deal,
                }, market);
                result.push (trade);
            }
            return result;
        }
        return await this.fetchMyTrades (symbol, since, limit, { 'order_id': id });
    }

    /**
     * @method
     * @name gate#fetchMyTrades
     * @description Fetch personal trading history
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-by-time-range
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-trading-records-4
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {string} [params.type] 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used
     * @param {int} [params.until] The latest timestamp, in ms, that fetched trades were made
     * @param {int} [params.page] *spot only* Page number
     * @param {string} [params.order_id] *spot only* Filter trades with specified order ID. symbol is also required if this field is present
     * @param {string} [params.order] *contract only* Futures order ID, return related data only if specified
     * @param {int} [params.offset] *contract only* list offset, starting from 0
     * @param {string} [params.last_id] *contract only* specify list staring point using the id of last record in previous list-query results
     * @param {int} [params.count_total] *contract only* whether to return total number matched, default to 0(no return)
     * @param {bool} [params.unifiedAccount] set to true for fetching trades in a unified account
     * @param {bool} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @param {string} [params.timeUnit] set to 'microsecond' for additional futures trade timestamps in info.create_time_us
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        if ((symbol === undefined) && this.safeBool (params, 'stock', false)) {
            throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires a symbol and order_id for stocks');
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchMyTrades', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic ('fetchMyTrades', symbol, since, limit, paramsPaginate) as Trade[];
        }
        let marginMode: Str = undefined;
        let request: Dict = {};
        let query: Dict;
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (this.isGateStock (market)) {
            const orderId = this.safeString2 (paramsPaginate, 'order_id', 'order');
            if (orderId === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires params.order_id for stocks');
            }
            return await this.fetchOrderTrades (orderId, symbol, since, limit, this.omit (paramsPaginate, [ 'order_id', 'order' ]));
        }
        const until = this.safeInteger (paramsPaginate, 'until');
        const paramsOmitted = this.omit (paramsPaginate, [ 'until' ]);
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchMyTrades', market, paramsOmitted);
        const contract = (type === 'swap') || (type === 'future') || (type === 'option');
        if (contract) {
            let contractQuery: Dict;
            [ request, contractQuery ] = this.prepareRequest (market, type, paramsMarketType);
            query = (type === 'option') ? this.omit (contractQuery, 'order_id') : contractQuery;
        } else {
            if (market !== undefined) {
                request['currency_pair'] = market['id']; // Should always be set for non-trigger
            }
            [ marginMode, query ] = this.getMarginMode (false, paramsMarketType);
            request['account'] = marginMode;
        }
        if (limit !== undefined) {
            request['limit'] = limit; // default 100, max 1000
        }
        if (since !== undefined) {
            request['from'] = this.parseToInt (since / 1000);
        }
        if (until !== undefined) {
            request['to'] = this.parseToInt (until / 1000);
        }
        //
        // spot
        //
        //     [
        //         {
        //             "id": "2876130500",
        //             "create_time": "1645464610",
        //             "create_time_ms": "1645464610777.399200",
        //             "currency_pair": "DOGE_USDT",
        //             "side": "sell",
        //             "role": "taker",
        //             "amount": "10.97",
        //             "price": "0.137384",
        //             "order_id": "125924049993",
        //             "fee": "0.00301420496",
        //             "fee_currency": "USDT",
        //             "point_fee": "0",
        //             "gt_fee": "0"
        //         }
        //     ]
        //
        // perpetual swap
        //
        //     [
        //         {
        //             "size": -5,
        //             "order_id": "130264979823",
        //             "id": 26884791,
        //             "role": "taker",
        //             "create_time": 1645465199.5472,
        //             "contract": "DOGE_USDT",
        //             "price": "0.136888"
        //         }
        //     ]
        //
        // future
        //
        //     [
        //         {
        //             "id": 121234231,
        //             "create_time": 1514764800.123,
        //             "contract": "BTC_USDT",
        //             "order_id": "21893289839",
        //             "size": 100,
        //             "price": "100.123",
        //             "role": "taker"
        //         }
        //     ]
        //
        // option
        //
        //     [
        //         {
        //             "underlying_price": "26817.84",
        //             "size": -1,
        //             "contract": "BTC_USDT-20230602-26500-C",
        //             "id": 16,
        //             "role": "taker",
        //             "create_time": 1685594770,
        //             "order_id": 2611026125,
        //             "price": "333"
        //         }
        //     ]
        //
        if (type === 'spot' || type === 'margin') {
            return this.parseTrades (await this.privateSpotGetMyTrades (this.extend (request, query)), market, since, limit);
        } else if (type === 'swap') {
            return this.parseTrades (await this.privateFuturesGetSettleMyTradesTimerange (this.extend (request, query)), market, since, limit);
        } else if (type === 'future') {
            return this.parseTrades (await this.privateDeliveryGetSettleMyTrades (this.extend (request, query)), market, since, limit);
        } else if (type === 'option') {
            return this.parseTrades (await this.privateOptionsGetMyTrades (this.extend (request, query)), market, since, limit);
        }
        throw new NotSupported (this.id + ' fetchMyTrades() not support this market type.');
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // public
        //
        //  spot:
        //     {
        //         "id": "1334253759",
        //         "create_time": "1626342738",
        //         "create_time_ms": "1626342738331.497000",
        //         "currency_pair": "BTC_USDT",
        //         "side": "sell",
        //         "amount": "0.0022",
        //         "price": "32452.16"
        //     }
        //
        //  swap:
        //
        //    {
        //        "id": "442288327",
        //        "contract": "BTC_USDT",
        //        "create_time": "1739814676.707",
        //        "create_time_ms": "1739814676.707",
        //        "size": "-105",
        //        "price": "95594.8"
        //    }
        //
        //
        // public ws
        //
        //     {
        //         "id": 221994511,
        //         "time": 1580311438.618647,
        //         "price": "9309",
        //         "amount": "0.0019",
        //         "type": "sell"
        //     }
        //
        // spot rest
        //
        //     {
        //         "id": "2876130500",
        //         "create_time": "1645464610",
        //         "create_time_ms": "1645464610777.399200",
        //         "currency_pair": "DOGE_USDT",
        //         "side": "sell",
        //         "role": "taker",
        //         "amount": "10.97",
        //         "price": "0.137384",
        //         "order_id": "125924049993",
        //         "fee": "0.00301420496",
        //         "fee_currency": "USDT",
        //         "point_fee": "1.1",
        //         "gt_fee":"2.2"
        //     }
        //
        // perpetual swap rest
        //
        //     {
        //         "size": -5,
        //         "order_id": "130264979823",
        //         "id": 26884791,
        //         "role": "taker",
        //         "create_time": 1645465199.5472,
        //         "contract": "DOGE_USDT",
        //         "price": "0.136888"
        //     }
        //
        // future rest
        //
        //     {
        //         "id": 121234231,
        //         "create_time": 1514764800.123,
        //         "contract": "BTC_USDT",
        //         "order_id": "21893289839",
        //         "size": 100,
        //         "price": "100.123",
        //         "role": "taker"
        //     }
        //
        // fetchTrades: option
        //
        //     {
        //         "size": -5,
        //         "id": 25,
        //         "create_time": 1682378573,
        //         "contract": "ETH_USDT-20230526-2000-P",
        //         "price": "209.1"
        //     }
        //
        // fetchMyTrades: option
        //
        //     {
        //         "underlying_price": "26817.84",
        //         "size": -1,
        //         "contract": "BTC_USDT-20230602-26500-C",
        //         "id": 16,
        //         "role": "taker",
        //         "create_time": 1685594770,
        //         "order_id": 2611026125,
        //         "price": "333"
        //     }
        //
        const id = this.safeString2 (trade, 'id', 'trade_id');
        let timestamp: Int = undefined;
        let msString = this.safeString (trade, 'create_time_ms');
        if (msString !== undefined) {
            msString = Precise.stringMul (msString, '1000');
            msString = (msString as string).slice (0, 13);
            timestamp = this.parseToInt (msString);
        } else {
            timestamp = this.safeTimestamp2 (trade, 'time', 'create_time');
        }
        const marketId = this.safeString2 (trade, 'currency_pair', 'contract');
        let marketType: Str = 'spot';
        if (this.safeString (trade, 'contract') !== undefined) {
            marketType = 'contract';
        }
        const marketResolved: Market = this.safeMarket (marketId, market, '_', marketType);
        let amountString = this.safeString2 (trade, 'amount', 'size');
        const priceString = this.safeString (trade, 'price');
        let contractSide: Str = 'buy';
        if (Precise.stringLt (amountString, '0')) {
            contractSide = 'sell';
        }
        amountString = Precise.stringAbs (amountString);
        const side = this.safeString2 (trade, 'side', 'type', contractSide);
        const orderId = this.safeString (trade, 'order_id');
        const feeAmount = this.safeString (trade, 'fee');
        const gtFee = this.omitZero (this.safeString (trade, 'gt_fee'));
        const pointFee = this.omitZero (this.safeString (trade, 'point_fee'));
        const fees: Dict[] = [];
        if (feeAmount !== undefined) {
            const feeCurrencyId = this.safeString (trade, 'fee_currency');
            let feeCurrencyCode = this.safeCurrencyCode (feeCurrencyId);
            if (feeCurrencyCode === undefined) {
                feeCurrencyCode = this.safeString (marketResolved, 'settle');
            }
            fees.push ({
                'cost': feeAmount,
                'currency': feeCurrencyCode,
            });
        }
        if (gtFee !== undefined) {
            fees.push ({
                'cost': gtFee,
                'currency': 'GT',
            });
        }
        if (pointFee !== undefined) {
            fees.push ({
                'cost': pointFee,
                'currency': 'GATEPOINT',
            });
        }
        const takerOrMaker = this.safeString (trade, 'role');
        return this.safeTrade ({
            'info': trade,
            'id': id,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'order': orderId,
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': priceString,
            'amount': amountString,
            'cost': undefined,
            'fee': undefined,
            'fees': fees,
        }, marketResolved);
    }

    /**
     * @method
     * @name gate#fetchDeposits
     * @description fetch all deposits made to an account
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-deposit-records
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] end time in ms
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchDeposits (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchDeposits', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic ('fetchDeposits', code, since, limit, paramsPaginate);
        }
        const request: Dict = {};
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            request['currency'] = currency['id']; // todo: currencies have network-junctions
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (since !== undefined) {
            const start = this.parseToInt (since / 1000);
            request['from'] = start;
            request['to'] = this.sum (start, 30 * 24 * 60 * 60);
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('to', request, paramsPaginate, 0.001);
        const response = await this.privateWalletGetDeposits (this.extend (requestUntil, paramsUntil));
        return this.parseTransactions (response, currency);
    }

    /**
     * @method
     * @name gate#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-withdrawal-records
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] end time in ms
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchWithdrawals', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic ('fetchWithdrawals', code, since, limit, paramsPaginate);
        }
        const request: Dict = {};
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            request['currency'] = currency['id']; // todo: currencies have network-junctions
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (since !== undefined) {
            const start = this.parseToInt (since / 1000);
            request['from'] = start;
            request['to'] = this.sum (start, 30 * 24 * 60 * 60);
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('to', request, paramsPaginate, 0.001);
        const response = await this.privateWalletGetWithdrawals (this.extend (requestUntil, paramsUntil));
        return this.parseTransactions (response, currency);
    }

    /**
     * @method
     * @name gate#withdraw
     * @description make a withdrawal
     * @see https://www.gate.com/docs/developers/apiv4/en/#withdraw
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address the address to withdraw to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async withdraw (code: string, amount: number, address: string, params: Dict = {}): Promise<Transaction> {
        const [ tagWithdrawTag, paramsWithdrawTag ] = this.handleParamString (params, 'tag');
        this.checkAddress (address, code, tagWithdrawTag);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'currency': currency['id'], // todo: currencies have network-junctions
            'address': address,
            'amount': this.currencyToPrecision (code, amount),
        };
        if (tagWithdrawTag !== undefined) {
            request['memo'] = tagWithdrawTag;
        }
        const [ networkCode, paramsNetworkCode ] = this.handleNetworkCodeAndParams (paramsWithdrawTag);
        if (networkCode !== undefined) {
            request['chain'] = this.networkCodeToId (networkCode, code);
        }
        const response = await this.privateWithdrawalsPostWithdrawals (this.extend (request, paramsNetworkCode));
        //
        //    {
        //        "id": "w13389675",
        //        "currency": "USDT",
        //        "amount": "50",
        //        "address": "TUu2rLFrmzUodiWfYki7QCNtv1akL682p1",
        //        "memo": null
        //    }
        //
        return this.parseTransaction (response, currency);
    }

    parseTransactionStatus (status: Str): Str {
        const statuses: Dict = {
            'PEND': 'pending',
            'REQUEST': 'pending',
            'DMOVE': 'pending',
            'MANUAL': 'pending',
            'VERIFY': 'pending',
            'PROCES': 'pending',
            'EXTPEND': 'pending',
            'SPLITPEND': 'pending',
            'CANCEL': 'canceled',
            'FAIL': 'failed',
            'INVALID': 'failed',
            'DONE': 'ok',
            'BCODE': 'ok', // GateCode withdrawal
        };
        return this.safeString (statuses, status as IndexType, status as string);
    }

    parseTransactionType (type: Str): Str {
        const types: Dict = {
            'd': 'deposit',
            'w': 'withdrawal',
        };
        return this.safeString (types, (type as string), type);
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        //
        // fetchDeposits
        //
        //     {
        //         "id": "d33361395",
        //         "currency": "USDT_TRX",
        //         "address": "TErdnxenuLtXfnMafLbfappYdHtnXQ5U4z",
        //         "amount": "100",
        //         "txid": "ae9374de34e558562fe18cbb1bf9ab4d9eb8aa7669d65541c9fa2a532c1474a0",
        //         "timestamp": "1626345819",
        //         "status": "DONE",
        //         "memo": ""
        //     }
        //
        // withdraw
        //
        //     {
        //         "id":"w64413318",
        //         "currency":"usdt",
        //         "amount":"10150",
        //         "address":"0x0ab891497116f7f5532a4c2f4f7b1784488628e1",
        //         "memo":null,
        //         "status":"REQUEST",
        //         "chain":"eth",
        //         "withdraw_order_id":"",
        //         "fee_amount":"4.15000000"
        //     }
        //
        // fetchWithdrawals
        //
        //     {
        //         "id": "210496",
        //         "timestamp": "1542000000",
        //         "withdraw_order_id": "order_123456",
        //         "currency": "USDT",
        //         "address": "1HkxtBAMrA3tP5ENnYY2CZortjZvFDH5Cs",
        //         "txid": "128988928203223323290",
        //         "block_number": "41575382",
        //         "amount": "222.61",
        //         "fee": "0.01",
        //         "memo": "",
        //         "status": "DONE",
        //         "chain": "TRX"
        //     }
        //
        //     {
        //         "id": "w13389675",
        //         "currency": "USDT",
        //         "amount": "50",
        //         "address": "TUu2rLFrmzUodiWfYki7QCNtv1akL682p1",
        //         "memo": null
        //     }
        //
        //     {
        //         "currency":"usdt",
        //         "address":"0x01c0A9b7b4CdE774AF0f3E47CB4f1c2CCdBa0806",
        //         "amount":"1880",
        //         "chain":"eth"
        //     }
        //
        const id = this.safeString (transaction, 'id');
        let type: Str = undefined;
        let amountString = this.safeString (transaction, 'amount');
        if (id !== undefined) {
            if (id.startsWith ('b')) {
                // GateCode handling
                type = Precise.stringGt (amountString, '0') ? 'deposit' : 'withdrawal';
                amountString = Precise.stringAbs (amountString);
            } else {
                const idPrefix: Str = id.slice (0, 1);
                type = this.parseTransactionType (idPrefix);
            }
        }
        const feeCostString = this.safeString2 (transaction, 'fee', 'fee_amount');
        if (type === 'withdrawal') {
            amountString = Precise.stringSub (amountString, feeCostString);
        }
        const networkId = this.safeStringUpper (transaction, 'chain');
        const currencyId = this.safeString (transaction, 'currency');
        const code = this.safeCurrencyCode (currencyId);
        const txid = this.safeString (transaction, 'txid');
        const rawStatus = this.safeString (transaction, 'status');
        const status = this.parseTransactionStatus (rawStatus);
        const address = this.safeString (transaction, 'address');
        const tag = this.safeString (transaction, 'memo');
        const timestamp = this.safeTimestamp (transaction, 'timestamp');
        return {
            'info': transaction,
            'id': id,
            'txid': txid,
            'currency': code,
            'amount': this.parseNumber (amountString),
            'network': this.networkIdToCode (networkId, code),
            'address': address,
            'addressTo': undefined,
            'addressFrom': undefined,
            'tag': tag,
            'tagTo': undefined,
            'tagFrom': undefined,
            'status': status,
            'type': type,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'updated': undefined,
            'internal': undefined,
            'comment': undefined,
            'fee': {
                'currency': code,
                'cost': this.parseNumber (feeCostString),
            },
        } as Transaction;
    }

    /**
     * @method
     * @name gate#createOrder
     * @description Create an order on the exchange
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-an-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-price-triggered-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#place-futures-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-price-triggered-order-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#place-futures-order-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-price-triggered-order-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-an-options-order
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol Unified CCXT market symbol
     * @param {string} type 'limit' or 'market' *"market" is contract only*
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount the amount of currency to trade, specified in shares for stock orders
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params]  extra parameters specific to the exchange API endpoint
     * @param {float} [params.triggerPrice] The price at which a trigger order is triggered at
     * @param {string} [params.timeInForce] "GTC", "IOC", or "PO"
     * @param {float} [params.stopLossPrice] The price at which a stop loss order is triggered at
     * @param {float} [params.takeProfitPrice] The price at which a take profit order is triggered at
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {int} [params.iceberg] Amount to display for the iceberg order, Null or 0 for normal orders, Set to -1 to hide the order completely
     * @param {string} [params.text] User defined information
     * @param {string} [params.account] *spot and margin only* "spot", "margin" or "cross_margin"
     * @param {bool} [params.auto_borrow] *margin only* Used in margin or cross margin trading to allow automatic loan of insufficient amount if balance is not enough
     * @param {string} [params.settle] *contract only* Unified Currency Code for settle currency
     * @param {bool} [params.reduceOnly] *contract only* Indicates if this order is to reduce the size of a position
     * @param {bool} [params.close] *contract only* Set as true to close the position, with size set to 0
     * @param {bool} [params.auto_size] *contract only* Set side to close dual-mode position, close_long closes the long side, while close_short the short one, size also needs to be set to 0
     * @param {int} [params.price_type] *contract only* 0 latest deal price, 1 mark price, 2 index price
     * @param {float} [params.cost] *spot market buy only* the quote quantity that can be used as an alternative for the amount
     * @param {bool} [params.unifiedAccount] set to true for creating an order in the unified account
     * @param {string} [params.clientOrderId] the clientOrderId of the order
     * @param {bool} [params.trigger] require a trigger price for this order
     * @returns {object|undefined} [An order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            const request = this.stockOrderRequest (symbol, type, side, amount, price, params);
            const response = await this.privateStockPostOrders (request);
            const data = this.safeDict (response, 'data', {});
            return this.parseStockOrder (this.extend (request, data), market);
        }
        const orderRequest = this.createOrderRequest (symbol, type, side, amount, price, params);
        const nonTriggerOrder = !('trigger' in orderRequest);
        // const response = await this[method] (this.deepExtend (request, params));
        //
        // spot
        //
        //     {
        //         "id": "95282841887",
        //         "text": "apiv4",
        //         "create_time": "1637383156",
        //         "update_time": "1637383156",
        //         "create_time_ms": 1637383156017,
        //         "update_time_ms": 1637383156017,
        //         "status": "open",
        //         "currency_pair": "ETH_USDT",
        //         "type": "limit",
        //         "account": "spot",
        //         "side": "buy",
        //         "amount": "0.01",
        //         "price": "3500",
        //         "time_in_force": "gtc",
        //         "iceberg": "0",
        //         "left": "0.01",
        //         "fill_price": "0",
        //         "filled_total": "0",
        //         "fee": "0",
        //         "fee_currency": "ETH",
        //         "point_fee": "0",
        //         "gt_fee": "0",
        //         "gt_discount": false,
        //         "rebated_fee": "0",
        //         "rebated_fee_currency": "USDT"
        //     }
        //
        // spot conditional
        //
        //     {"id": 5891843}
        //
        // futures, perpetual swaps and options
        //
        //     {
        //         "id": 95938572327,
        //         "contract": "ETH_USDT",
        //         "mkfr": "0",
        //         "tkfr": "0.0005",
        //         "tif": "gtc",
        //         "is_reduce_only": false,
        //         "create_time": 1637384600.08,
        //         "price": "3000",
        //         "size": 1,
        //         "refr": "0",
        //         "left": 1,
        //         "text": "api",
        //         "fill_price": "0",
        //         "user": 2436035,
        //         "status": "open",
        //         "is_liq": false,
        //         "refu": 0,
        //         "is_close": false,
        //         "iceberg": 0
        //     }
        //
        // futures and perpetual swaps conditionals
        //
        //     {"id": 7615567}
        //
        if ((market['spot']) || (market['margin'])) {
            if (nonTriggerOrder) {
                const spotOrder: Dict = await this.privateSpotPostOrders (orderRequest);
                return this.parseOrder (spotOrder, market);
            }
            const spotTrigger: Dict = await this.privateSpotPostPriceOrders (orderRequest);
            return this.parseOrder (spotTrigger, market);
        } else if (market['swap']) {
            if (nonTriggerOrder) {
                const swapOrder: Dict = await this.privateFuturesPostSettleOrders (orderRequest);
                return this.parseOrder (swapOrder, market);
            }
            const swapTrigger: Dict = await this.privateFuturesPostSettlePriceOrders (orderRequest);
            return this.parseOrder (swapTrigger, market);
        } else if (market['future']) {
            if (nonTriggerOrder) {
                const futureOrder: Dict = await this.privateDeliveryPostSettleOrders (orderRequest);
                return this.parseOrder (futureOrder, market);
            }
            const futureTrigger: Dict = await this.privateDeliveryPostSettlePriceOrders (orderRequest);
            return this.parseOrder (futureTrigger, market);
        }
        const optionOrder: Dict = await this.privateOptionsPostOrders (orderRequest);
        return this.parseOrder (optionOrder, market);
    }

    /**
     * @ignore
     * @description build a day order in shares for the Gate stock account
     */
    stockOrderRequest (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num, orderParams: Dict): Dict {
        if (('cost' in orderParams) || ('quoteOrderQty' in orderParams)) {
            throw new NotSupported (this.id + ' stock orders require a share quantity');
        }
        if (('stopLoss' in orderParams) || ('takeProfit' in orderParams) || ('trailing' in orderParams)) {
            throw new NotSupported (this.id + ' stock orders do not support attached or trailing orders');
        }
        const trigger = this.safeBool2 (orderParams, 'trigger', 'stop', false);
        const triggerPrice = this.safeStringN (orderParams, [ 'triggerPrice', 'stopPrice', 'stopLossPrice', 'takeProfitPrice', 'trailingPercent', 'trailingAmount' ]);
        if (trigger || (triggerPrice !== undefined) || this.safeBool (orderParams, 'postOnly', false) || this.safeBool (orderParams, 'reduceOnly', false)) {
            throw new NotSupported (this.id + ' stock orders do not support trigger, post-only or reduce-only instructions');
        }
        const tif = this.safeStringLower2 (orderParams, 'timeInForce', 'time_in_force', 'day');
        if ((tif !== 'day') || ((type !== 'market') && (type !== 'limit'))) {
            throw new InvalidOrder (this.id + ' stocks support only day market or limit orders');
        }
        if ((side !== 'buy') && (side !== 'sell')) {
            throw new InvalidOrder (this.id + ' stock orders require a buy or sell side');
        }
        const orderSide = (side === 'buy') ? 2 : 1;
        const session = (type === 'limit') ? 'all' : 'regular';
        const request: Dict = {
            'symbol': this.marketId (symbol),
            'volume': this.amountToPrecision (symbol, amount),
            'side': orderSide,
            'price_type': type,
            'trading_session': session,
            'time_in_force': 'day',
        };
        if (type === 'limit') {
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price for stock limit orders');
            }
            request['price'] = this.priceToPrecision (symbol, price);
        }
        const clientOrderId = this.safeString2 (orderParams, 'clientOrderId', 'client_order_id');
        if (clientOrderId !== undefined) {
            request['client_order_id'] = clientOrderId;
        }
        return request;
    }

    /**
     * @ignore
     * @description normalize Gate stock acknowledgements and orders
     */
    parseStockOrder (order: Dict, market: Market): Order {
        const statuses: Dict = { '1': 'open', '2': 'open', '3': 'closed', '4': 'canceled', '5': 'rejected', '6': 'open', '7': 'open', '8': 'open' };
        const sides: Dict = { '1': 'sell', '2': 'buy' };
        const timestamp = this.safeTimestamp (order, 'time_setup');
        const base = this.gateStockBase (order);
        const quote = this.safeString (order, 'quote_currency');
        let symbol = this.safeString (market, 'symbol');
        if ((base !== undefined) && (quote !== undefined)) {
            symbol = base + '/' + quote;
        }
        const commission = this.safeNumber (order, 'commission');
        let fee: NullableDict = undefined;
        if (commission !== undefined) {
            fee = { 'cost': commission, 'currency': quote };
        }
        return this.safeOrder ({
            'id': this.safeString2 (order, 'order_id', 'id'),
            'clientOrderId': this.safeString (order, 'client_order_id'),
            'symbol': symbol,
            'side': this.safeString (sides, this.safeString (order, 'side')),
            'status': this.safeString (statuses, this.safeString (order, 'status')),
            'type': this.safeString (order, 'price_type'),
            'timeInForce': this.safeStringUpper (order, 'time_in_force'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': this.safeTimestamp2 (order, 'time_update', 'time_done'),
            'price': this.safeString (order, 'price'),
            'average': this.safeString (order, 'avg_fill_price'),
            'amount': this.safeString (order, 'volume'),
            'filled': this.safeString (order, 'fill_volume'),
            'fee': fee,
            'info': order,
        }, market);
    }

    /**
     * @ignore
     * @description fetch open or historical orders for the stock account
     */
    async fetchStockOrders (market: Market, openOnly: boolean, since: Int, limit: Int, orderParams: Dict): Promise<Order[]> {
        const request: Dict = {};
        const symbol = this.safeString (market, 'symbol');
        if (market !== undefined) {
            request['symbol'] = market['id'];
        }
        if (!openOnly) {
            if (since !== undefined) {
                request['begin_time'] = this.parseToInt (since / 1000);
            }
            const until = this.safeInteger (orderParams, 'until');
            if (until !== undefined) {
                request['end_time'] = this.parseToInt (until / 1000);
            }
            if (limit !== undefined) {
                request['page_size'] = Math.min (limit, 500);
            }
        }
        const query = this.omit (orderParams, [ 'stock', 'until', 'type' ]);
        const extendedRequest = this.extend (request, query);
        const response = openOnly ? await this.privateStockGetOrders (extendedRequest) : await this.privateStockGetOrdersHistory (extendedRequest);
        const data = this.safeDict (response, 'data', {});
        const rows = this.safeList (data, 'list', []);
        const orders: Order[] = [];
        for (let i = 0; i < rows.length; i++) {
            orders.push (this.parseStockOrder (this.safeDict (rows, i, {}), market));
        }
        return this.filterBySymbolSinceLimit (this.sortBy (orders, 'timestamp'), symbol, since, limit) as Order[];
    }

    createOrdersRequest (orders: OrderRequest[], params: Dict = {}): Dict[] {
        const ordersRequests: Dict[] = [];
        const orderSymbols: string[] = [];
        const ordersLength = orders.length;
        if (ordersLength === 0) {
            throw new BadRequest (this.id + ' createOrders() requires at least one order');
        }
        if (ordersLength > 10) {
            throw new BadRequest (this.id + ' createOrders() accepts a maximum of 10 orders at a time');
        }
        for (let i = 0; i < orders.length; i++) {
            const rawOrder = this.safeDict (orders, i);
            const marketId = this.safeString (rawOrder, 'symbol');
            if (this.isGateStock (this.market (marketId))) {
                throw new NotSupported (this.id + ' createOrders() is not supported for stock markets');
            }
            orderSymbols.push (marketId as string);
            const type = this.safeString (rawOrder, 'type');
            const side = this.safeString (rawOrder, 'side');
            const amount = this.safeNumber (rawOrder, 'amount');
            const price = this.safeNumber (rawOrder, 'price');
            const orderParams = this.safeDict (rawOrder, 'params', {});
            const extendedParams: Dict = this.extend (orderParams, params); // the request does not accept extra params since it's a list, so we're extending each order with the common params
            const triggerValue = this.safeStringN (extendedParams, [ 'triggerPrice', 'stopPrice', 'takeProfitPrice', 'stopLossPrice' ]);
            if ((triggerValue !== undefined) || this.safeBool (extendedParams, 'trigger', false)) {
                throw new NotSupported (this.id + ' createOrders() does not support advanced order properties (stopPrice, takeProfitPrice, stopLossPrice)');
            }
            extendedParams['textIsRequired'] = true; // the exchange requires a text parameter for each order here
            const orderRequest = this.createOrderRequest (marketId, type, side, amount, price, extendedParams);
            ordersRequests.push (orderRequest);
        }
        const symbols = this.marketSymbols (orderSymbols, undefined, false, true, true);
        const market = this.market (symbols[0]);
        if ((market['future']) || (market['option'])) {
            throw new NotSupported (this.id + ' createOrders() does not support futures or options markets');
        }
        return ordersRequests;
    }

    /**
     * @method
     * @name gate#createOrders
     * @description create a list of trade orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#batch-place-orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#place-batch-futures-orders
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const ordersRequests: Dict[] = this.createOrdersRequest (orders, params);
        let symbol: Str = undefined;
        for (let i = 0; i < orders.length; i++) {
            if (i === 0) {
                symbol = this.safeString (orders[i], 'symbol');
            }
        }
        const market = this.market (symbol);
        if (market['spot']) {
            return this.parseOrders (await this.privateSpotPostBatchOrders (ordersRequests));
        } else if (market['swap']) {
            return this.parseOrders (await this.privateFuturesPostSettleBatchOrders (ordersRequests));
        }
        return [];
    }

    isGateFuturesContractWithDecimalSize (market: Market): boolean {
        const info = this.safeDict (market, 'info', {});
        const isSwap = this.safeBool (market, 'swap', false);
        const enableDecimal = this.safeBool (info, 'enable_decimal', false);
        return isSwap && enableDecimal;
    }

    getGateFuturesSignedAmount (symbol: Str, side: Str, amount: Num): Str {
        const amountString = this.amountToPrecision (symbol, amount);
        if (side === 'sell') {
            return Precise.stringNeg (amountString);
        }
        return amountString;
    }

    createOrderRequest (symbol: Str, type: Str, side: Str, amount: Num, price: Num = undefined, params: Dict = {}): Dict {
        if (type === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a type argument');
        }
        if (side === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a side argument');
        }
        const market = this.market (symbol);
        const contract = market['contract'];
        const trigger = this.safeBool (params, 'trigger', false);
        const triggerPrice = this.safeNumber2 (params, 'triggerPrice', 'stopPrice');
        const stopLossPrice = this.safeNumber (params, 'stopLossPrice', triggerPrice);
        const takeProfitPrice = this.safeNumber (params, 'takeProfitPrice');
        const isStopLossOrder = stopLossPrice !== undefined;
        const isTakeProfitOrder = takeProfitPrice !== undefined;
        const isTpsl = isStopLossOrder || isTakeProfitOrder;
        if (isStopLossOrder && isTakeProfitOrder) {
            throw new ExchangeError (this.id + ' createOrder() stopLossPrice and takeProfitPrice cannot both be defined');
        }
        const reduceOnly = this.safeBool (params, 'reduceOnly');
        const exchangeSpecificTimeInForce = this.safeStringLowerN (params, [ 'timeInForce', 'tif', 'time_in_force' ]);
        const [ postOnly, paramsPostOnly ] = this.handlePostOnly (type === 'market', exchangeSpecificTimeInForce === 'poc', params);
        let timeInForce = this.handleTimeInForce (paramsPostOnly);
        if (postOnly) {
            timeInForce = 'poc';
        }
        // we only omit the unified params here
        // this is because the other params will get extended into the request
        const clientOrderIdRaw: Str = this.safeString2 (paramsPostOnly, 'text', 'clientOrderId');
        let clientOrderId: Str = clientOrderIdRaw;
        if (clientOrderIdRaw !== undefined) {
            clientOrderId = this.gateClientOrderId (clientOrderIdRaw);
        }
        let query: Dict = this.omit (paramsPostOnly, [ 'stopPrice', 'triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'reduceOnly', 'timeInForce', 'postOnly', 'clientOrderId', 'text', 'trigger', 'textIsRequired' ]);
        if (trigger && !isTpsl) {
            throw new ArgumentsRequired (this.id + ' createOrder() requires triggerPrice, stopLossPrice or takeProfitPrice for trigger orders');
        }
        const isLimitOrder = (type === 'limit');
        const isMarketOrder = (type === 'market');
        if (isLimitOrder && price === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder () requires a price argument for ' + type + ' orders');
        }
        if (isMarketOrder) {
            if ((timeInForce === 'poc') || (timeInForce === 'gtc')) {
                throw new ExchangeError (this.id + ' createOrder () timeInForce for market order can only be "FOK" or "IOC"');
            } else {
                if (timeInForce === undefined) {
                    const defaultTif = this.safeString (this.options, 'defaultTimeInForce', 'IOC');
                    const exchangeSpecificTif = this.safeString (this.options['timeInForce'], defaultTif, 'ioc');
                    timeInForce = exchangeSpecificTif;
                }
            }
        }
        const priceIsUndefined: boolean = (price === undefined);
        let priceResolved: Num = price;
        const zeroPrice: boolean = isMarketOrder && (contract === true);
        if (zeroPrice) {
            priceResolved = 0;
        }
        let contractAmount: Num = 0;
        let signedAmount: Str = undefined;
        let useGateFuturesDecimalSize = false;
        if (contract === true) {
            const isClose = this.safeBool (query, 'close', false);
            if (!isClose) {
                signedAmount = this.getGateFuturesSignedAmount (symbol, side, amount);
                useGateFuturesDecimalSize = this.isGateFuturesContractWithDecimalSize (market);
                if (!useGateFuturesDecimalSize) {
                    contractAmount = parseInt (signedAmount as string);
                }
            }
        }
        const amountResolved: Num = (contract === true) ? contractAmount : amount;
        let sizeRequest: Num | Str = amountResolved;
        if (useGateFuturesDecimalSize) {
            sizeRequest = signedAmount;
        }
        let request: Dict = {};
        if (!isTpsl) {
            if (contract === true) {
                // contract order
                request = {
                    'contract': market['id'], // filled in prepareRequest above
                    'size': sizeRequest, // int64 (decimal string on enable_decimal markets), positive = bid, negative = ask
                    // 'iceberg': 0, // int64, display size for iceberg order, 0 for non-iceberg, note that you will have to pay the taker fee for the hidden size
                    // 'close': false, // true to close the position, with size set to 0
                    // 'reduce_only': false, // St as true to be reduce-only order
                    // 'tif': 'gtc', // gtc, ioc, poc PendingOrCancelled == postOnly order
                    // 'text': clientOrderId, // 't-abcdef1234567890',
                    // 'auto_size': '', // close_long, close_short, note size also needs to be set to 0
                };
                if (!market['option']) {
                    request['settle'] = market['settleId']; // filled in prepareRequest above
                }
                if (isMarketOrder) {
                    request['price'] = '0'; // set to 0 for market orders
                } else {
                    request['price'] = zeroPrice ? '0' : this.priceToPrecision (symbol, priceResolved);
                }
                if (reduceOnly !== undefined) {
                    request['reduce_only'] = reduceOnly;
                }
                if (timeInForce !== undefined) {
                    request['tif'] = timeInForce;
                }
            } else {
                let marginMode: Str = undefined;
                [ marginMode, query ] = this.getMarginMode (false, query);
                // spot order
                request = {
                    // 'text': clientOrderId, // 't-abcdef1234567890',
                    'currency_pair': market['id'], // filled in prepareRequest above
                    'type': type,
                    'account': marginMode, // spot, margin, cross_margin, unified
                    'side': side,
                    // 'time_in_force': 'gtc', // gtc, ioc, poc PendingOrCancelled == postOnly order
                    // 'iceberg': 0, // amount to display for the iceberg order, null or 0 for normal orders, set to -1 to hide the order completely
                    // 'auto_borrow': false, // used in margin or cross margin trading to allow automatic loan of insufficient amount if balance is not enough
                    // 'auto_repay': false, // automatic repayment for automatic borrow loan generated by cross margin order, disabled by default
                };
                if (isMarketOrder && (side === 'buy')) {
                    let quoteAmount: Str = undefined;
                    let createMarketBuyOrderRequiresPrice = true;
                    [ createMarketBuyOrderRequiresPrice, query ] = this.handleOptionBoolAndParams (query, 'createOrder', 'createMarketBuyOrderRequiresPrice', true);
                    const cost = this.safeNumber (query, 'cost');
                    query = this.omit (query, 'cost');
                    if (cost !== undefined) {
                        quoteAmount = this.costToPrecision (symbol, cost);
                    } else if (createMarketBuyOrderRequiresPrice) {
                        if (priceIsUndefined) {
                            throw new InvalidOrder (this.id + ' createOrder() requires the price argument for market buy orders to calculate the total cost to spend (amount * price), alternatively set the createMarketBuyOrderRequiresPrice option or param to false and pass the cost to spend (quote quantity) in the amount argument');
                        } else {
                            const amountString = this.numberToString (amountResolved);
                            const priceString = this.numberToString (priceResolved);
                            const costRequest = Precise.stringMul (amountString, priceString);
                            quoteAmount = this.costToPrecision (symbol, costRequest);
                        }
                    } else {
                        quoteAmount = this.costToPrecision (symbol, amountResolved);
                    }
                    request['amount'] = quoteAmount;
                } else {
                    request['amount'] = this.amountToPrecision (symbol, amountResolved);
                }
                if (isLimitOrder) {
                    request['price'] = this.priceToPrecision (symbol, priceResolved);
                }
                if (timeInForce !== undefined) {
                    request['time_in_force'] = timeInForce;
                }
            }
            if (clientOrderId !== undefined) {
                request['text'] = clientOrderId;
            } else if (this.safeBool (paramsPostOnly, 'textIsRequired', false)) {
                request['text'] = 't-' + this.uuid16 ();
            }
        } else {
            if (market['option']) {
                throw new NotSupported (this.id + ' createOrder() conditional option orders are not supported');
            }
            if (contract === true) {
                // contract conditional order
                const initial: Dict = {
                    'contract': market['id'],
                    // positive = buy, negative = sell, set to 0 to close the position
                    // 'price': (price === 0) ? '0' : this.priceToPrecision (symbol, price), // set to 0 to use market price
                    // 'close': false, // set to true if trying to close the position
                    // 'tif': 'gtc', // gtc, ioc, if using market price, only ioc is supported
                    // 'text': clientOrderId, // web, api, app
                    // 'reduce_only': false,
                };
                if (useGateFuturesDecimalSize) {
                    initial['amount'] = signedAmount; // FuturesInitialOrder.amount takes precedence over size
                } else {
                    initial['size'] = amountResolved;
                }
                if (type === 'market') {
                    initial['price'] = '0';
                } else {
                    initial['price'] = zeroPrice ? '0' : this.priceToPrecision (symbol, priceResolved);
                }
                if (reduceOnly !== undefined) {
                    initial['reduce_only'] = reduceOnly;
                }
                if (timeInForce !== undefined) {
                    initial['tif'] = timeInForce;
                }
                if (clientOrderId !== undefined) {
                    initial['text'] = clientOrderId;
                }
                request = {
                    'initial': initial,
                    'settle': market['settleId'],
                };
                let rule: Int = undefined;
                let triggerOrderPrice: Str = undefined;
                if (isStopLossOrder) {
                    // we let trigger orders be aliases for stopLoss orders because
                    // gateio doesn't accept conventional trigger orders for spot markets
                    rule = (side === 'buy') ? 1 : 2;
                    triggerOrderPrice = this.priceToPrecision (symbol, stopLossPrice);
                } else if (isTakeProfitOrder) {
                    rule = (side === 'buy') ? 2 : 1;
                    triggerOrderPrice = this.priceToPrecision (symbol, takeProfitPrice);
                }
                const priceType = this.safeInteger (query, 'price_type', 0);
                if (priceType < 0 || priceType > 2) {
                    throw new BadRequest (this.id + ' createOrder () price_type should be 0 latest deal price, 1 mark price, 2 index price');
                }
                query = this.omit (query, [ 'price_type' ]);
                request['trigger'] = {
                    // 'strategy_type': 0, // 0 = by price, 1 = by price gap, only 0 is supported currently
                    'price_type': priceType, // 0 latest deal price, 1 mark price, 2 index price
                    'price': this.priceToPrecision (symbol, triggerOrderPrice), // price or gap
                    'rule': rule, // 1 means price_type >= price, 2 means price_type <= price
                    // 'expiration': expiration, how many seconds to wait for the condition to be triggered before cancelling the order
                };
            } else {
                // spot conditional order
                const options: Dict = this.options['createOrder'];
                let marginMode: Str = undefined;
                [ marginMode, query ] = this.getMarginMode (true, query);
                if (timeInForce === undefined) {
                    timeInForce = 'gtc';
                }
                request = {
                    'put': {
                        'type': type,
                        'side': side,
                        'price': this.priceToPrecision (symbol, priceResolved),
                        'amount': this.amountToPrecision (symbol, amountResolved),
                        'account': marginMode,
                        'time_in_force': timeInForce, // gtc, ioc (ioc is for taker only, so shouldn't be in conditional order)
                    },
                    'market': market['id'],
                };
                const defaultExpiration = this.safeInteger (options, 'expiration');
                const expiration = this.safeInteger (query, 'expiration', defaultExpiration);
                let rule: Str = undefined;
                let triggerOrderPrice: Str = undefined;
                if (isStopLossOrder) {
                    // we let trigger orders be aliases for stopLoss orders because
                    // gateio doesn't accept conventional trigger orders for spot markets
                    rule = (side === 'buy') ? '>=' : '<=';
                    triggerOrderPrice = this.priceToPrecision (symbol, stopLossPrice);
                } else if (isTakeProfitOrder) {
                    rule = (side === 'buy') ? '<=' : '>=';
                    triggerOrderPrice = this.priceToPrecision (symbol, takeProfitPrice);
                }
                const triggerRequest: Dict = {
                    'price': this.priceToPrecision (symbol, triggerOrderPrice),
                    'rule': rule, // >= triggered when market price larger than or equal to price field, <= triggered when market price less than or equal to price field
                    'expiration': expiration, // required, how long (in seconds) to wait for the condition to be triggered before cancelling the order
                };
                if (clientOrderId !== undefined) {
                    triggerRequest['text'] = clientOrderId;
                }
                request['trigger'] = triggerRequest;
            }
        }
        return this.extend (request, query);
    }

    /**
     * @method
     * @name gate#createMarketBuyOrderWithCost
     * @description create a market buy order by providing the symbol and cost
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-an-order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {float} cost how much you want to trade in units of the quote currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.unifiedAccount] set to true for creating a unified account order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createMarketBuyOrderWithCost (symbol: string, cost: number, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            throw new NotSupported (this.id + ' stock market buys require a share quantity');
        }
        if (!market['spot']) {
            throw new NotSupported (this.id + ' createMarketBuyOrderWithCost() supports spot orders only');
        }
        const paramsExtended: Dict = this.extend (params, { 'createMarketBuyOrderRequiresPrice': false });
        return await this.createOrder (symbol, 'market', 'buy', cost, undefined, paramsExtended);
    }

    editOrderRequest (id: string, symbol: Str, type:OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Dict {
        const market = this.market (symbol);
        if (!market['spot'] && !market['swap']) {
            throw new NotSupported (this.id + ' editOrder() only supports spot and swap markets');
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('editOrder', market, params);
        let accountParsed: Str = undefined;
        if (marketType !== undefined) {
            accountParsed = this.convertTypeToAccount (marketType);
        }
        const [ isUnifiedAccount, paramsUnifiedAccount ] = this.handleOptionBoolAndParams (paramsMarketType, 'editOrder', 'unifiedAccount', false);
        const account: Str = isUnifiedAccount ? 'unified' : accountParsed;
        const isLimitOrder = (type === 'limit');
        if (account === 'spot') {
            if (!isLimitOrder) {
                // exchange doesn't have market orders for spot
                throw new InvalidOrder (this.id + ' editOrder() does not support ' + type + ' orders for spot markets');
            }
        }
        const request: Dict = {
            'order_id': id.toString (),
            'currency_pair': market['id'],
            'account': account,
        };
        if (amount !== undefined) {
            if (market['spot']) {
                request['amount'] = this.amountToPrecision (symbol, amount);
            } else {
                const signedAmount = this.getGateFuturesSignedAmount (symbol, side, amount);
                if (this.isGateFuturesContractWithDecimalSize (market)) {
                    request['size'] = signedAmount;
                } else {
                    request['size'] = this.parseToNumeric (signedAmount);
                }
            }
        }
        if (price !== undefined) {
            request['price'] = this.priceToPrecision (symbol, price);
        }
        if (!market['spot']) {
            request['settle'] = market['settleId'];
        }
        return this.extend (request, paramsUnifiedAccount);
    }

    /**
     * @method
     * @name gate#editOrder
     * @description edit a spot or perpetual order
     * @see https://www.gate.com/docs/developers/apiv4/en/#amend-single-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#amend-single-order-2
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of the currency you want to trade in units of the base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] amend a pending perpetual take-profit or stop-loss order
     * @param {float} [params.triggerPrice] new trigger price for a perpetual trigger order
     * @param {bool} [params.unifiedAccount] set to true for editing an order in a unified account
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type:OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            if ((type !== 'limit') || (amount === undefined) || (price === undefined)) {
                throw new ArgumentsRequired (this.id + ' editOrder() requires a limit order, amount and price for stocks');
            }
            const request = this.stockOrderRequest (symbol, type, side, amount, price, params);
            const update: Dict = {
                'order_id': id,
                'volume': request['volume'],
                'price': request['price'],
            };
            const response = await this.privateStockPutOrdersOrderId (update);
            const data = this.safeDict (response, 'data', {});
            return this.parseStockOrder (this.extend (request, data), market);
        }
        const triggerPrice = this.safeNumber2 (params, 'triggerPrice', 'trigger_price');
        const trigger = this.safeBool2 (params, 'trigger', 'stop', false);
        const query = this.omit (params, [ 'trigger', 'stop', 'triggerPrice', 'trigger_price' ]);
        const extendedRequest = this.editOrderRequest (id, symbol, type, side, amount, price, query);
        if (trigger || (triggerPrice !== undefined)) {
            if (!market['swap']) {
                throw new NotSupported (this.id + ' editOrder() only supports trigger orders on swap markets');
            }
            let triggerRequest = this.omit (extendedRequest, [ 'currency_pair', 'account' ]);
            if (triggerPrice !== undefined) {
                triggerRequest['trigger_price'] = this.priceToPrecision (symbol, triggerPrice);
            }
            if (this.isGateFuturesContractWithDecimalSize (market) && (amount !== undefined)) {
                triggerRequest['amount'] = this.safeString (triggerRequest, 'size');
                triggerRequest = this.omit (triggerRequest, 'size');
            }
            const response = await this.privateFuturesPutSettlePriceOrdersAmendOrderId (triggerRequest);
            // Gate also returns the trigger order id directly on testnet.
            const triggerOrder = this.safeDict ([ response ], 0, { 'id': response });
            return this.parseOrder (triggerOrder, market);
        }
        //
        //     {
        //         "id": "243233276443",
        //         "text": "apiv4",
        //         "create_time": "1670908873",
        //         "update_time": "1670914102",
        //         "create_time_ms": 1670908873077,
        //         "update_time_ms": 1670914102241,
        //         "status": "open",
        //         "currency_pair": "ADA_USDT",
        //         "type": "limit",
        //         "account": "spot",
        //         "side": "sell",
        //         "amount": "10",
        //         "price": "0.6",
        //         "time_in_force": "gtc",
        //         "iceberg": "0",
        //         "left": "10",
        //         "fill_price": "0",
        //         "filled_total": "0",
        //         "fee": "0",
        //         "fee_currency": "USDT",
        //         "point_fee": "0",
        //         "gt_fee": "0",
        //         "gt_maker_fee": "0",
        //         "gt_taker_fee": "0",
        //         "gt_discount": false,
        //         "rebated_fee": "0",
        //         "rebated_fee_currency": "ADA"
        //     }
        //
        if (market['spot']) {
            const spotOrder: Dict = await this.privateSpotPatchOrdersOrderId (extendedRequest);
            return this.parseOrder (spotOrder, market);
        }
        const swapOrder: Dict = await this.privateFuturesPutSettleOrdersOrderId (extendedRequest);
        return this.parseOrder (swapOrder, market);
    }

    /**
     * @method
     * @name gate#editOrders
     * @description amend up to five spot orders or ten perpetual orders with the same settlement currency
     * @see https://www.gate.com/docs/developers/apiv4/en/spot/
     * @see https://www.gate.com/docs/developers/apiv4/en/futures/
     * @param {object[]} orders orders with id, symbol, type, side, amount or price and optional params
     * @param {object} [params] extra parameters applied to each order
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/?id=order-structure)
     */
    override async editOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        const ordersLength = orders.length;
        if (ordersLength === 0) {
            throw new ArgumentsRequired (this.id + ' editOrders() requires at least one order');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const firstMarket = this.market (this.safeString (orders[0], 'symbol'));
        const spot = this.safeBool (firstMarket, 'spot');
        const settle = this.safeString (firstMarket, 'settleId');
        const maxOrders = spot ? 5 : 10;
        if (ordersLength > maxOrders) {
            throw new BadRequest (this.id + ' editOrders() accepts at most ' + maxOrders.toString () + ' orders');
        }
        const requests: Dict[] = [];
        if (!spot) {
            requests.push ({ 'settle': settle });
        }
        for (let i = 0; i < orders.length; i++) {
            const order = this.safeDict (orders, i);
            const symbol = this.safeString (order, 'symbol');
            const market = this.market (symbol);
            if (this.isGateStock (market)) {
                throw new NotSupported (this.id + ' editOrders() is not supported for stock markets');
            }
            if ((this.safeBool (market, 'spot') !== spot) || (this.safeString (market, 'settleId') !== settle)) {
                throw new BadRequest (this.id + ' editOrders() requires the same market type and settlement currency');
            }
            const id = this.safeString (order, 'id');
            if (id === undefined) {
                throw new ArgumentsRequired (this.id + ' editOrders() requires an id for each order');
            }
            const orderParams: Dict = this.extend (params, this.safeDict (order, 'params', {}));
            const trigger = this.safeBool2 (orderParams, 'trigger', 'stop', false);
            if (trigger || (this.safeString2 (orderParams, 'triggerPrice', 'trigger_price') !== undefined)) {
                throw new NotSupported (this.id + ' editOrders() does not support trigger orders');
            }
            const amount = this.safeNumber (order, 'amount');
            const price = this.safeNumber (order, 'price');
            if (spot && (amount !== undefined) && (price !== undefined)) {
                throw new BadRequest (this.id + ' editOrders() can only change one of amount or price per spot order');
            }
            const orderType = this.safeString (order, 'type') as OrderType;
            const side = this.safeString (order, 'side') as OrderSide;
            const request = this.editOrderRequest (id, symbol, orderType, side, amount, price, this.omit (orderParams, [ 'trigger', 'stop' ]));
            if (spot) {
                requests.push (request);
            } else {
                const item = this.omit (request, [ 'settle', 'currency_pair', 'account' ]);
                if (amount !== undefined) {
                    item['size'] = this.safeString (request, 'size');
                }
                requests.push (item);
            }
        }
        const response = spot ? await this.privateSpotPostAmendBatchOrders (requests) : await this.privateFuturesPostSettleBatchAmendOrders (requests);
        return this.parseGateBatchOrders (response, false);
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'open': 'open',
            '_new': 'open',
            'filled': 'closed',
            'cancelled': 'canceled',
            'liquidated': 'canceled',
            'liquidate_cancelled': 'canceled',
            'depth_not_enough': 'canceled',
            'trader_not_enough': 'canceled',
            'price_protect_cancelled': 'canceled',
            'small': 'rejected',
            'poc': 'rejected',
            'fok': 'canceled',
            'stp': 'canceled',
            'auto_deleveraged': 'closed',
            'reduce_only': 'canceled',
            'position_closed': 'canceled',
            'reduce_out': 'canceled',
            'ioc': 'canceled',
            'failed': 'canceled',
            'expired': 'canceled',
            'finished': 'closed',
            'finish': 'closed',
            'succeeded': 'closed',
        };
        return this.safeString (statuses, status as IndexType, status as string);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        if (this.isGateStock (market)) {
            return this.parseStockOrder (order, market);
        }
        //
        // SPOT
        // createOrder/cancelOrder/fetchOrder/editOrder
        //
        //    {
        //        "id": "62364648575",
        //        "text": "apiv4",
        //        "create_time": "1626354834",
        //        "update_time": "1626354834",
        //        "create_time_ms": "1626354833544",
        //        "update_time_ms": "1626354833544",
        //        "status": "open",
        //        "currency_pair": "BTC_USDT",
        //        "type": "limit",
        //        "account": "spot",
        //        "side": "buy",
        //        "amount": "0.0001",
        //        "price": "30000",
        //        "time_in_force": "gtc",
        //        "iceberg": "0",
        //        "left": "0.0001",
        //        "fill_price": "0",
        //        "filled_total": "0",
        //        "fee": "0",
        //        "fee_currency": "BTC",
        //        "point_fee": "0",
        //        "gt_fee": "0",
        //        "gt_discount": true,
        //        "rebated_fee": "0",
        //        "rebated_fee_currency": "USDT"
        //     }
        //
        // SPOT TRIGGER ORDERS
        // createOrder
        //
        //    {
        //        "id": 12604556
        //    }
        //
        // fetchOrder/cancelOrder
        //
        //    {
        //        "market": "ADA_USDT",
        //        "user": 6392049,
        //        "trigger": {
        //            "price": "1.08", // stopPrice
        //            "rule": "\u003e=",
        //            "expiration": 86400
        //        },
        //        "put": {
        //            "type": "limit",
        //            "side": "buy",
        //            "price": "1.08", // order price
        //            "amount": "1.00000000000000000000",
        //            "account": "normal",
        //            "time_in_force": "gtc"
        //        },
        //        "id": 71639298,
        //        "ctime": 1643945985,
        //        "status": "open"
        //    }
        //
        // FUTURE, SWAP AND OPTION
        // createOrder/cancelOrder/fetchOrder
        //
        //    {
        //        "id": 123028481731,
        //        "contract": "ADA_USDT",
        //        "mkfr": "-0.00005",
        //        "tkfr": "0.00048",
        //        "tif": "ioc",
        //        "is_reduce_only": false,
        //        "create_time": 1643950262.68,
        //        "finish_time": 1643950262.68,
        //        "price": "0",
        //        "size": 1,
        //        "refr": "0",
        //        "left":0,
        //        "text": "api",
        //        "fill_price": "1.05273",
        //        "user":6329238,
        //        "finish_as": "filled",
        //        "status": "finished",
        //        "is_liq": false,
        //        "refu":0,
        //        "is_close": false,
        //        "iceberg": 0
        //    }
        //
        // TRIGGER ORDERS (FUTURE AND SWAP)
        // createOrder
        //
        //    {
        //        "id": 12604556
        //    }
        //
        // fetchOrder/cancelOrder
        //
        //    {
        //        "user": 6320300,
        //        "trigger": {
        //            "strategy_type": 0,
        //            "price_type": 0,
        //            "price": "1.03", // stopPrice
        //            "rule": 2,
        //            "expiration": 0
        //        },
        //        "initial": {
        //            "contract": "ADA_USDT",
        //            "size": -1,
        //            "price": "1.02",
        //            "tif": "gtc",
        //            "text": "",
        //            "iceberg": 0,
        //            "is_close": false,
        //            "is_reduce_only": false,
        //            "auto_size": ""
        //        },
        //        "id": 126393906,
        //        "trade_id": 0,
        //        "status": "open",
        //        "reason": "",
        //        "create_time": 1643953482,
        //        "finish_time": 1643953482,
        //        "is_stop_order": false,
        //        "stop_trigger": {
        //            "rule": 0,
        //            "trigger_price": "",
        //            "order_price": ""
        //        },
        //        "me_order_id": 0,
        //        "order_type": ""
        //    }
        //
        //    {
        //        "text": "t-d18baf9ac44d82e2",
        //        "succeeded": false,
        //        "label": "BALANCE_NOT_ENOUGH",
        //        "message": "Not enough balance"
        //    }
        //
        //  {"user_id":10406147,"id":"id","succeeded":false,"message":"INVALID_PROTOCOL","label":"INVALID_PROTOCOL"}
        //
        // cancel trigger order returns timestamps in ms
        //   id: '2007047737421336576',
        //   id_string: '2007047737421336576',
        //   trigger_time: '0',
        //   trade_id: '0',
        //   trade_id_string: '',
        //   status: 'finished',
        //   finish_as: 'cancelled',
        //   reason: '',
        //   create_time: '1767352444402496'
        //   finish_time: '1767352509535790',
        //   is_stop_order: false,
        //   stop_trigger: { rule: '0', trigger_price: '', order_price: '' },
        //   me_order_id: '0',
        //   me_order_id_string: '',
        //   order_type: '',
        //   in_dual_mode: false,
        //   parent_id: '0',
        //
        // unified spot: watchOrders
        //
        //     {
        //         "id": "1036717689726",
        //         "text": "apiv4",
        //         "create_time": "1774613210",
        //         "update_time": "1774613210",
        //         "currency_pair": "BTC_USDT",
        //         "type": "limit",
        //         "account": "unified",
        //         "side": "buy",
        //         "amount": "0.1",
        //         "price": "200",
        //         "time_in_force": "gtc",
        //         "left": "0.1",
        //         "filled_amount": "0",
        //         "filled_total": "0",
        //         "avg_deal_price": "0",
        //         "fee": "0",
        //         "fee_currency": "BTC",
        //         "point_fee": "0",
        //         "gt_fee": "0",
        //         "rebated_fee": "0",
        //         "rebated_fee_currency": "BTC",
        //         "create_time_ms": "1774613210391",
        //         "update_time_ms": "1774613210391",
        //         "user": 10406147,
        //         "event": "put",
        //         "stp_id": 0,
        //         "stp_act": "-",
        //         "finish_as": "open",
        //         "biz_info": "ch:ccxt",
        //         "amend_text": "-"
        //     }
        //
        const succeeded = this.safeBool (order, 'succeeded', true);
        if (!succeeded) {
            // cancelOrders response
            return this.safeOrder ({
                'clientOrderId': this.safeString (order, 'text'),
                'info': order,
                'status': 'rejected',
                'id': this.safeString (order, 'id'),
            });
        }
        const put = this.safeDict2 (order, 'put', 'initial', {});
        const trigger = this.safeDict (order, 'trigger', {});
        let contract = this.safeString (put, 'contract');
        let type = this.safeString (put, 'type');
        let timeInForce = this.safeStringUpper2 (put, 'time_in_force', 'tif');
        let amount = this.safeString2 (put, 'amount', 'size');
        let side = this.safeString (put, 'side');
        let price = this.safeString (put, 'price');
        contract = this.safeString (order, 'contract', contract);
        type = this.safeString (order, 'type', type);
        timeInForce = this.safeStringUpper2 (order, 'time_in_force', 'tif', timeInForce);
        if (timeInForce === 'POC') {
            timeInForce = 'PO';
        }
        const postOnly = (timeInForce === 'PO');
        amount = this.safeString2 (order, 'amount', 'size', amount);
        side = this.safeString (order, 'side', side);
        price = this.safeString (order, 'price', price);
        let remainingString = this.safeString (order, 'left');
        let cost = this.safeString (order, 'filled_total');
        const triggerPrice = this.safeNumber (trigger, 'price');
        let average = this.safeNumber2 (order, 'avg_deal_price', 'fill_price');
        if ((triggerPrice !== undefined) && (triggerPrice !== 0)) {
            remainingString = amount;
            cost = '0';
        }
        if ((contract !== undefined) && (contract !== '')) {
            const isMarketOrder = Precise.stringEquals (price, '0') && (timeInForce === 'IOC');
            type = isMarketOrder ? 'market' : 'limit';
            side = Precise.stringGt (amount, '0') ? 'buy' : 'sell';
        }
        const finishAs = this.safeString (order, 'finish_as');
        const rawStatus = ((finishAs === undefined) || (finishAs === 'unknown') || (finishAs === '')) ? this.safeString (order, 'status') : finishAs;
        let timestampStr: Str = this.safeString (order, 'create_time_ms');
        if (timestampStr === undefined) {
            timestampStr = this.safeString2 (order, 'create_time', 'ctime');
            if (timestampStr !== undefined) {
                if (timestampStr.length === 10 || timestampStr.indexOf ('.') >= 0) {
                    // ts in seconds, multiply to ms
                    timestampStr = Precise.stringMul (timestampStr, '1000');
                } else if (timestampStr.length === 16) {
                    // ts in microseconds, divide to ms
                    timestampStr = Precise.stringDiv (timestampStr, '1000');
                }
            }
        }
        let lastTradeTimestampStr: Str = this.safeString (order, 'update_time_ms');
        if (lastTradeTimestampStr === undefined) {
            lastTradeTimestampStr = this.safeString2 (order, 'update_time', 'finish_time');
            if (lastTradeTimestampStr !== undefined) {
                if (lastTradeTimestampStr.length === 10 || lastTradeTimestampStr.indexOf ('.') >= 0) {
                    // ts in seconds, multiply to ms
                    lastTradeTimestampStr = Precise.stringMul (lastTradeTimestampStr, '1000');
                } else if (lastTradeTimestampStr.length === 16) {
                    // ts in microseconds, divide to ms
                    lastTradeTimestampStr = Precise.stringDiv (lastTradeTimestampStr, '1000');
                }
            }
        }
        let marketType = 'contract';
        if ((this.safeString (order, 'currency_pair') !== undefined) || (this.safeString (order, 'market') !== undefined)) {
            marketType = 'spot';
        }
        const exchangeSymbol = this.safeString2 (order, 'currency_pair', 'market', contract);
        const symbol = this.safeSymbol (exchangeSymbol, market, '_', marketType);
        const fees: Dict[] = [];
        const gtFee = this.safeString (order, 'gt_fee');
        if (gtFee !== undefined) {
            fees.push ({
                'currency': 'GT',
                'cost': gtFee,
            });
        }
        const fee = this.safeString (order, 'fee');
        if (fee !== undefined) {
            fees.push ({
                'currency': this.safeCurrencyCode (this.safeString (order, 'fee_currency')),
                'cost': fee,
            });
        }
        const rebate = this.safeString (order, 'rebated_fee');
        if (rebate !== undefined) {
            fees.push ({
                'currency': this.safeCurrencyCode (this.safeString (order, 'rebated_fee_currency')),
                'cost': Precise.stringNeg (rebate),
            });
        }
        const numFeeCurrencies = fees.length;
        const multipleFeeCurrencies = numFeeCurrencies > 1;
        const status = this.parseOrderStatus (rawStatus);
        let remaining = Precise.stringAbs (remainingString);
        // handle spot market buy
        const account = this.safeString (order, 'account'); // using this instead of market type because of the conflicting ids
        if ((account === 'spot') || (account === 'unified')) {
            const averageString = this.safeString (order, 'avg_deal_price');
            average = this.parseNumber (averageString);
            if ((type === 'market') && (side === 'buy')) {
                remaining = Precise.stringDiv (remainingString, averageString);
                price = undefined; // arrives as 0
                cost = amount;
                amount = Precise.stringDiv (amount, averageString);
            }
        }
        let timestamp: Int = undefined;
        let lastTradeTimestamp: Int = undefined;
        if (timestampStr !== undefined) {
            timestamp = this.parseToInt (timestampStr);
        }
        if (lastTradeTimestampStr !== undefined) {
            lastTradeTimestamp = this.parseToInt (lastTradeTimestampStr);
        }
        const initial = this.safeDict (order, 'initial', {});
        const reduceOnlyInitial = this.safeBool (initial, 'is_reduce_only');
        const reduceOnly = this.safeBool (order, 'is_reduce_only', reduceOnlyInitial);
        let clientOrderId = this.safeString (order, 'text');
        if (clientOrderId === undefined) {
            if ('initial' in order) {
                clientOrderId = this.safeString (initial, 'text');
            } else if ('trigger' in order) {
                const triggerOrder: Dict = this.safeDict (order, 'trigger', {});
                clientOrderId = this.safeString (triggerOrder, 'text');
            }
        }
        const orderId = this.safeString (order, 'id');
        const datetime = this.iso8601 (timestamp);
        const absoluteAmount = Precise.stringAbs (amount);
        const absoluteCost = Precise.stringAbs (cost);
        const feeValue = multipleFeeCurrencies ? undefined : this.safeDict (fees, 0);
        const feesValue = multipleFeeCurrencies ? fees : [];
        return this.safeOrder ({
            'id': orderId,
            'clientOrderId': clientOrderId,
            'timestamp': timestamp,
            'datetime': datetime,
            'lastTradeTimestamp': lastTradeTimestamp,
            'status': status,
            'symbol': symbol,
            'type': type,
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'reduceOnly': reduceOnly,
            'side': side,
            'price': price,
            'triggerPrice': triggerPrice,
            'average': average,
            'amount': absoluteAmount,
            'cost': absoluteCost,
            'filled': undefined,
            'remaining': remaining,
            'fee': feeValue,
            'fees': feesValue,
            'trades': undefined,
            'info': order,
        }, market);
    }

    /**
     * @ignore
     * @description normalize the Gate text field for order creation and lookup
     */
    gateClientOrderId (clientOrderId: string): string {
        const text: string = clientOrderId.startsWith ('t-') ? clientOrderId : ('t-' + clientOrderId);
        const textLength = text.length;
        if (textLength > 30) {
            throw new BadRequest (this.id + ' clientOrderId must be at most 28 bytes excluding the t- prefix');
        }
        const allowed = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-.';
        for (let i = 2; i < textLength; i++) {
            if (allowed.indexOf (text.slice (i, i + 1)) < 0) {
                throw new BadRequest (this.id + ' clientOrderId can only contain ASCII letters, digits, underscores, hyphens and dots');
            }
        }
        return text;
    }

    fetchOrderRequest (id: string, symbol: Str = undefined, params: Dict = {}): [Dict, Dict] {
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const trigger = this.safeBoolN (params, [ 'trigger', 'is_stop_order', 'stop' ], false);
        const paramsOmitted = this.omit (params, [ 'is_stop_order', 'stop', 'trigger' ]);
        const clientOrderIdRaw = this.safeString2 (paramsOmitted, 'text', 'clientOrderId');
        let orderId = id;
        if (clientOrderIdRaw !== undefined) {
            orderId = this.gateClientOrderId (clientOrderIdRaw);
        }
        const paramsOrder = (clientOrderIdRaw !== undefined) ? this.omit (paramsOmitted, [ 'text', 'clientOrderId' ]) : paramsOmitted;
        const [ type, query ] = this.handleMarketTypeAndParams ('fetchOrder', market, paramsOrder);
        const contract = (type === 'swap') || (type === 'future') || (type === 'option');
        if (contract) {
            const [ contractRequest, contractParams ] = this.prepareRequest (market, type, query);
            const contractOrder: Dict = this.extend (contractRequest, { 'order_id': orderId });
            return [ contractOrder, contractParams ];
        }
        const [ request, requestParams ] = this.spotOrderPrepareRequest (market, trigger, query);
        const spotOrder: Dict = this.extend (request, { 'order_id': orderId });
        return [ spotOrder, requestParams ];
    }

    /**
     * @method
     * @name gate#fetchOrder
     * @description Retrieves information on an order
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-auto-order-details
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-auto-order-details-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-auto-order-details-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-single-order-details-4
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} id Order id
     * @param {string} symbol Unified market symbol, *required for spot and margin*
     * @param {object} [params] Parameters specified by the exchange api
     * @param {bool} [params.trigger] True if the order being fetched is a trigger order
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {string} [params.type] 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used
     * @param {string} [params.settle] 'btc' or 'usdt' - settle currency for perpetual swap and future - market settle currency is used if symbol !== undefined, default="usdt" for swap and "btc" for future
     * @param {bool} [params.unifiedAccount] set to true for fetching a unified account order
     * @param {boolean} [params.stock] select the stock account when no symbol is supplied
     * @returns An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (this.isGateStock (market) || ((symbol === undefined) && this.safeBool (params, 'stock', false))) {
            const history = await this.fetchStockOrders (market, false, undefined, undefined, this.extend (params, { 'order_ids': id }));
            const found = this.indexBy (history, 'id');
            if (id in found) {
                return found[id] as Order;
            }
            const pending = await this.fetchStockOrders (market, true, undefined, undefined, params);
            const openOrders = this.indexBy (pending, 'id');
            if (id in openOrders) {
                return openOrders[id] as Order;
            }
            throw new OrderNotFound (this.id + ' fetchOrder() stock order not found ' + id);
        }
        const type = this.handleMarketTypeAndParams ('fetchOrder', market, params)[0];
        const trigger = this.safeBoolN (params, [ 'trigger', 'is_stop_order', 'stop' ], false);
        const [ request, requestParams ] = this.fetchOrderRequest (id, symbol, params);
        const orderRequest: Dict = this.extend (request, requestParams);
        if (type === 'spot' || type === 'margin') {
            if (trigger) {
                const spotTrigger: Dict = await this.privateSpotGetPriceOrdersOrderId (orderRequest);
                return this.parseOrder (spotTrigger, market);
            }
            const spotOrder: Dict = await this.privateSpotGetOrdersOrderId (orderRequest);
            return this.parseOrder (spotOrder, market);
        } else if (type === 'swap') {
            if (trigger) {
                const swapTrigger: Dict = await this.privateFuturesGetSettlePriceOrdersOrderId (orderRequest);
                return this.parseOrder (swapTrigger, market);
            }
            const swapOrder: Dict = await this.privateFuturesGetSettleOrdersOrderId (orderRequest);
            return this.parseOrder (swapOrder, market);
        } else if (type === 'future') {
            if (trigger) {
                const futureTrigger: Dict = await this.privateDeliveryGetSettlePriceOrdersOrderId (orderRequest);
                return this.parseOrder (futureTrigger, market);
            }
            const futureOrder: Dict = await this.privateDeliveryGetSettleOrdersOrderId (orderRequest);
            return this.parseOrder (futureOrder, market);
        } else if (type === 'option') {
            const optionOrder: Dict = await this.privateOptionsGetOrdersOrderId (orderRequest);
            return this.parseOrder (optionOrder, market);
        }
        throw new NotSupported (this.id + ' fetchOrder() not support this market type');
    }

    /**
     * @method
     * @name gate#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-all-open-orders
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of  open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] true for fetching trigger orders
     * @param {string} [params.type] spot, margin, swap or future, if not provided this.options['defaultType'] is used
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for type='margin', if not provided this.options['defaultMarginMode'] is used
     * @param {bool} [params.unifiedAccount] set to true for fetching unified account orders
     * @param {boolean} [params.stock] query the stock account when no symbol is supplied
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByStatus ('open', symbol, since, limit, params) as Order[];
    }

    /**
     * @method
     * @name gate#fetchClosedOrders
     * @description fetch Gate's finished history, including canceled and partially filled orders
     * @see https://www.gate.com/en-eu/docs/developers/apiv4/#list-orders
     * @see https://www.gate.com/en-eu/docs/developers/apiv4/#retrieve-running-auto-order-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-order-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-auto-order-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-order-list-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-auto-order-list-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-options-orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-order-list-by-time-range
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] true for fetching trigger orders
     * @param {string} [params.type] spot, swap or future, if not provided this.options['defaultType'] is used
     * @param {string} [params.marginMode] 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
     * @param {boolean} [params.historical] *swap only* true for using historical endpoint
     * @param {bool} [params.unifiedAccount] set to true for fetching unified account orders
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @param {boolean} [params.stock] query the stock account when no symbol is supplied
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchFinishedOrders ('fetchClosedOrders', symbol, since, limit, params);
    }

    /**
     * @method
     * @name gate#fetchCanceledAndClosedOrders
     * @description fetch filled and canceled orders together
     * @see https://www.gate.com/docs/developers/apiv4/en/spot/
     * @see https://www.gate.com/docs/developers/apiv4/en/futures/
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest order timestamp in milliseconds
     * @param {int} [limit] maximum number of finished orders to search
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] fetch trigger orders
     * @param {int} [params.until] latest order timestamp in milliseconds
     * @param {bool} [params.historical] use perpetual order history by time range
     * @param {bool} [params.paginate] paginate results
     * @param {boolean} [params.stock] query the stock account when no symbol is supplied
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/?id=order-structure)
     */
    override async fetchCanceledAndClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchFinishedOrders ('fetchCanceledAndClosedOrders', symbol, since, limit, params);
    }

    /**
     * @method
     * @name gate#fetchCanceledOrders
     * @description fetch canceled orders from Gate's finished order history
     * @see https://www.gate.com/docs/developers/apiv4/en/spot/
     * @see https://www.gate.com/docs/developers/apiv4/en/futures/
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] earliest order timestamp in milliseconds
     * @param {int} [limit] maximum number of finished orders to search
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.trigger] fetch trigger orders
     * @param {int} [params.until] latest order timestamp in milliseconds
     * @param {bool} [params.historical] use perpetual order history by time range
     * @param {bool} [params.paginate] paginate results
     * @param {boolean} [params.stock] query the stock account when no symbol is supplied
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/?id=order-structure)
     */
    override async fetchCanceledOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        const orders = await this.fetchFinishedOrders ('fetchCanceledOrders', symbol, since, limit, params);
        const canceled = this.filterBy (orders, 'status', 'canceled') as Order[];
        return this.filterByLimit (canceled, limit, 'timestamp', since !== undefined) as Order[];
    }

    /**
     * @ignore
     * @description Gate lists filled and canceled orders together
     */
    async fetchFinishedOrders (method: string, symbol: Str, since: Int, limit: Int, orderParams: Dict): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (orderParams, method, 'paginate', false);
        if (paginate) {
            // Advance on every finished order, even when a page contains no cancellations.
            const pageParams = this.extend (paramsPaginate, { 'paginate': false });
            const historyLimit = (method === 'fetchCanceledOrders') ? undefined : limit;
            return await this.fetchPaginatedCallDynamic ('fetchCanceledAndClosedOrders', symbol, since, historyLimit, pageParams) as Order[];
        }
        const until = this.safeInteger (paramsPaginate, 'until');
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const symbolResolved: Str = (market !== undefined) ? market['symbol'] : symbol;
        const type = this.handleMarketTypeAndParams (method, market, paramsPaginate)[0];
        const [ useHistorical, paramsHistorical ] = this.handleOptionBoolAndParams (paramsPaginate, method, 'historical', false);
        const trigger = this.safeBool2 (paramsHistorical, 'trigger', 'stop', false);
        if (trigger || (type !== 'swap') || (!useHistorical && (since === undefined) && (until === undefined))) {
            return await this.fetchOrdersByStatus ('finished', symbolResolved, since, limit, paramsHistorical) as Order[];
        }
        const [ request, paramsRequest ] = this.prepareRequest (market, type, this.omit (paramsHistorical, 'type'));
        if (since !== undefined) {
            request['from'] = this.parseToInt (since / 1000);
        }
        if (until !== undefined) {
            request['to'] = this.parseToInt (until / 1000);
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.privateFuturesGetSettleOrdersTimerange (this.extend (request, this.omit (paramsRequest, 'until')));
        return this.parseOrders (response, market, since, limit);
    }

    prepareOrdersByStatusRequest (status: Str, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): [Dict, Dict] {
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ trigger, paramsTrigger ] = this.handleParamBool2 (params, 'trigger', 'stop');
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchOrdersByStatus', market, paramsTrigger);
        const spot = (type === 'spot') || (type === 'margin');
        let request: Dict = {};
        let query: Dict = {};
        [ request, query ] = spot ? this.multiOrderSpotPrepareRequest (market, trigger, paramsMarketType) : this.prepareRequest (market, type, paramsMarketType);
        if (spot && (trigger === true)) {
            request = this.omit (request, 'account');
        }
        let requestStatus: Str = status;
        if (status === 'closed') {
            requestStatus = 'finished';
        }
        request['status'] = requestStatus;
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (spot) {
            if (since !== undefined) {
                request['from'] = this.parseToInt (since / 1000);
            }
            const until = this.safeInteger (query, 'until');
            if (until !== undefined) {
                query = this.omit (query, 'until');
                request['to'] = this.parseToInt (until / 1000);
            }
        }
        const [ lastId, finalParams ] = this.handleParamString2 (query, 'lastId', 'last_id');
        if (lastId !== undefined) {
            request['last_id'] = lastId;
        }
        return [ request, finalParams ];
    }

    async fetchOrdersByStatus (status: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (this.isGateStock (market) || ((symbol === undefined) && this.safeBool (params, 'stock', false))) {
            return await this.fetchStockOrders (market, status === 'open', since, limit, params);
        }
        const symbolResolved: Str = (market !== undefined) ? market['symbol'] : undefined;
        const triggerValue = this.safeBool2 (params, 'trigger', 'stop');
        const trigger = triggerValue === true;
        const type = this.handleMarketTypeAndParams ('fetchOrdersByStatus', market, params)[0];
        // don't omit here, omits done in prepareOrdersByStatusRequest
        const [ request, requestParams ] = this.prepareOrdersByStatusRequest (status, symbolResolved, since, limit, params);
        const result: List = await this.requestOrdersByStatus (type, status, trigger, this.extend (request, requestParams));
        const orders = this.parseOrders (result, market, since, limit);
        return this.filterBySymbolSinceLimit (orders, symbolResolved, since, limit);
    }

    async requestOrdersByStatus (type: string, status: string, trigger: boolean, request: Dict): Promise<List> {
        //
        // spot open orders
        //
        //    [
        //        {
        //            "currency_pair": "ADA_USDT",
        //            "total": 2,
        //            "orders": [
        //                {
        //                    "id": "155498539874",
        //                    "text": "apiv4",
        //                    "create_time": "1652406843",
        //                    "update_time": "1652406843",
        //                    "create_time_ms": 1652406843295,
        //                    "update_time_ms": 1652406843295,
        //                    "status": "open",
        //                    "currency_pair": "ADA_USDT",
        //                    "type": "limit",
        //                    "account": "spot",
        //                    "side": "buy",
        //                    "amount": "3",
        //                    "price": "0.35",
        //                    "time_in_force": "gtc",
        //                    "iceberg": "0",
        //                    "left": "3",
        //                    "fill_price": "0",
        //                    "filled_total": "0",
        //                    "fee": "0",
        //                    "fee_currency": "ADA",
        //                    "point_fee": "0",
        //                    "gt_fee": "0",
        //                    "gt_discount": false,
        //                    "rebated_fee": "0",
        //                    "rebated_fee_currency": "USDT"
        //                },
        //                ...
        //            ]
        //        },
        //        ...
        //    ]
        //
        // spot
        //
        //    [
        //        {
        //           "id": "8834234273",
        //           "text": "3",
        //           "create_time": "1635406193",
        //           "update_time": "1635406193",
        //           "create_time_ms": 1635406193361,
        //           "update_time_ms": 1635406193361,
        //           "status": "closed",
        //           "currency_pair": "BTC_USDT",
        //           "type": "limit",
        //           "account": "spot", // margin for margin orders
        //           "side": "sell",
        //           "amount": "0.0002",
        //           "price": "58904.01",
        //           "time_in_force": "gtc",
        //           "iceberg": "0",
        //           "left": "0.0000",
        //           "fill_price": "11.790516",
        //           "filled_total": "11.790516",
        //           "fee": "0.023581032",
        //           "fee_currency": "USDT",
        //           "point_fee": "0",
        //           "gt_fee": "0",
        //           "gt_discount": false,
        //           "rebated_fee_currency": "BTC"
        //        }
        //    ]
        //
        // spot trigger
        //
        //    [
        //        {
        //            "market": "ADA_USDT",
        //            "user": 10406147,
        //            "trigger": {
        //                "price": "0.65",
        //                "rule": "\u003c=",
        //                "expiration": 86400
        //            },
        //            "put": {
        //                "type": "limit",
        //                "side": "sell",
        //                "price": "0.65",
        //                "amount": "2.00000000000000000000",
        //                "account": "normal",  // margin for margin orders
        //                "time_in_force": "gtc"
        //            },
        //            "id": 8449909,
        //            "ctime": 1652188982,
        //            "status": "open"
        //        }
        //    ]
        //
        // swap
        //
        //    [
        //        {
        //           "status": "finished",
        //           "size": -1,
        //           "left": 0,
        //           "id": 82750739203,
        //           "is_liq": false,
        //           "is_close": false,
        //           "contract": "BTC_USDT",
        //           "text": "web",
        //           "fill_price": "60721.3",
        //           "finish_as": "filled",
        //           "iceberg": 0,
        //           "tif": "ioc",
        //           "is_reduce_only": true,
        //           "create_time": 1635403475.412,
        //           "finish_time": 1635403475.4127,
        //           "price": "0"
        //        }
        //    ]
        //
        // option
        //
        //     [
        //         {
        //             "id": 2593450699,
        //             "contract": "BTC_USDT-20230601-27500-C",
        //             "mkfr": "0.0003",
        //             "tkfr": "0.0003",
        //             "tif": "gtc",
        //             "is_reduce_only": false,
        //             "create_time": 1685503873,
        //             "price": "200",
        //             "size": 1,
        //             "refr": "0",
        //             "left": 1,
        //             "text": "api",
        //             "fill_price": "0",
        //             "user": 5691076,
        //             "status": "open",
        //             "is_liq": false,
        //             "refu": 0,
        //             "is_close": false,
        //             "iceberg": 0
        //         }
        //     ]
        //
        if (type === 'spot' || type === 'margin') {
            if (trigger) {
                return await this.privateSpotGetPriceOrders (request);
            }
            if (status !== 'open') {
                return await this.privateSpotGetOrders (request);
            }
            const response: List = await this.privateSpotGetOpenOrders (request);
            let spotResult: List = [];
            for (let i = 0; i < response.length; i++) {
                const responseEntry = this.safeDict (response, i, {});
                const ordersInner = this.safeList (responseEntry, 'orders', []);
                spotResult = this.arrayConcat (spotResult, ordersInner);
            }
            return spotResult;
        } else if (type === 'swap') {
            if (trigger) {
                return await this.privateFuturesGetSettlePriceOrders (request);
            }
            return await this.privateFuturesGetSettleOrders (request);
        } else if (type === 'future') {
            if (trigger) {
                return await this.privateDeliveryGetSettlePriceOrders (request);
            }
            return await this.privateDeliveryGetSettleOrders (request);
        } else if (type === 'option') {
            return await this.privateOptionsGetOrders (request);
        }
        throw new NotSupported (this.id + ' fetchOrders() not support this market type');
    }

    /**
     * @method
     * @name gate#cancelOrder
     * @description Cancels an open order
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-auto-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-auto-order-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-auto-order-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-single-order-4
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} id Order id
     * @param {string} symbol Unified market symbol
     * @param {object} [params] Parameters specified by the exchange api
     * @param {bool} [params.trigger] True if the order to be cancelled is a trigger order
     * @param {bool} [params.unifiedAccount] set to true for canceling unified account orders
     * @param {boolean} [params.stock] select the stock account when no symbol is supplied
     * @returns An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (this.isGateStock (market) || ((symbol === undefined) && this.safeBool (params, 'stock', false))) {
            if (this.safeBool2 (params, 'trigger', 'stop', false)) {
                throw new NotSupported (this.id + ' cancelOrder() does not support stock trigger orders');
            }
            const response = await this.privateStockDeleteOrdersOrderId ({ 'order_id': id });
            return this.safeOrder ({ 'id': id, 'symbol': symbol, 'info': response }, market);
        }
        const trigger = this.safeBoolN (params, [ 'is_stop_order', 'stop', 'trigger' ], false);
        const paramsOmitted: Dict = this.omit (params, [ 'is_stop_order', 'stop', 'trigger' ]);
        const [ type, query ] = this.handleMarketTypeAndParams ('cancelOrder', market, paramsOmitted);
        const [ baseRequest, requestParams ] = (type === 'spot' || type === 'margin') ? this.spotOrderPrepareRequest (market, trigger, query) : this.prepareRequest (market, type, query);
        const request: Dict = baseRequest;
        request['order_id'] = id;
        //
        // spot
        //
        //     {
        //         "id": "95282841887",
        //         "text": "apiv4",
        //         "create_time": "1637383156",
        //         "update_time": "1637383235",
        //         "create_time_ms": 1637383156017,
        //         "update_time_ms": 1637383235085,
        //         "status": "cancelled",
        //         "currency_pair": "ETH_USDT",
        //         "type": "limit",
        //         "account": "spot",
        //         "side": "buy",
        //         "amount": "0.01",
        //         "price": "3500",
        //         "time_in_force": "gtc",
        //         "iceberg": "0",
        //         "left": "0.01",
        //         "fill_price": "0",
        //         "filled_total": "0",
        //         "fee": "0",
        //         "fee_currency": "ETH",
        //         "point_fee": "0",
        //         "gt_fee": "0",
        //         "gt_discount": false,
        //         "rebated_fee": "0",
        //         "rebated_fee_currency": "USDT"
        //     }
        //
        // spot conditional
        //
        //     {
        //         "market": "ETH_USDT",
        //         "user": 2436035,
        //         "trigger": {
        //             "price": "3500",
        //             "rule": "\u003c=",
        //             "expiration": 86400
        //         },
        //         "put": {
        //             "type": "limit",
        //             "side": "buy",
        //             "price": "3500",
        //             "amount": "0.01000000000000000000",
        //             "account": "normal",
        //             "time_in_force": "gtc"
        //         },
        //         "id": 5891843,
        //         "ctime": 1637382379,
        //         "ftime": 1637382673,
        //         "status": "canceled"
        //     }
        //
        // swap, future and option
        //
        //     {
        //         "id": "82241928192",
        //         "contract": "BTC_USDT",
        //         "mkfr": "0",
        //         "tkfr": "0.0005",
        //         "tif": "gtc",
        //         "is_reduce_only": false,
        //         "create_time": "1635196145.06",
        //         "finish_time": "1635196233.396",
        //         "price": "61000",
        //         "size": "4",
        //         "refr": "0",
        //         "left": "4",
        //         "text": "web",
        //         "fill_price": "0",
        //         "user": "6693577",
        //         "finish_as": "cancelled",
        //         "status": "finished",
        //         "is_liq": false,
        //         "refu": "0",
        //         "is_close": false,
        //         "iceberg": "0",
        //     }
        //
        const orderRequest: Dict = this.extend (request, requestParams);
        if (type === 'spot' || type === 'margin') {
            if (trigger) {
                const spotTrigger: Dict = await this.privateSpotDeletePriceOrdersOrderId (orderRequest);
                return this.parseOrder (spotTrigger, market);
            }
            const spotOrder: Dict = await this.privateSpotDeleteOrdersOrderId (orderRequest);
            return this.parseOrder (spotOrder, market);
        } else if (type === 'swap') {
            if (trigger) {
                const swapTrigger: Dict = await this.privateFuturesDeleteSettlePriceOrdersOrderId (orderRequest);
                return this.parseOrder (swapTrigger, market);
            }
            const swapOrder: Dict = await this.privateFuturesDeleteSettleOrdersOrderId (orderRequest);
            return this.parseOrder (swapOrder, market);
        } else if (type === 'future') {
            if (trigger) {
                const futureTrigger: Dict = await this.privateDeliveryDeleteSettlePriceOrdersOrderId (orderRequest);
                return this.parseOrder (futureTrigger, market);
            }
            const futureOrder: Dict = await this.privateDeliveryDeleteSettleOrdersOrderId (orderRequest);
            return this.parseOrder (futureOrder, market);
        } else if (type === 'option') {
            const optionOrder: Dict = await this.privateOptionsDeleteOrdersOrderId (orderRequest);
            return this.parseOrder (optionOrder, market);
        }
        throw new NotSupported (this.id + ' cancelOrder() not support this market type');
    }

    /**
     * @method
     * @name gate#cancelOrders
     * @description cancel multiple orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-batch-orders-by-specified-id-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-batch-orders-by-specified-id-list-2
     * @param {string[]} ids order ids
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.unifiedAccount] set to true for canceling unified account orders
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrders (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (this.isGateStock (market) || ((symbol === undefined) && this.safeBool (params, 'stock', false))) {
            throw new NotSupported (this.id + ' cancelOrders() does not support stocks, use cancelOrder() for each order');
        }
        let defaultSettle: Str = undefined;
        if (market === undefined) {
            defaultSettle = 'usdt';
        } else {
            defaultSettle = this.safeString (market, 'settleId');
        }
        const settle = this.safeStringLower (params, 'settle', defaultSettle);
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('cancelOrders', market, params);
        if ((type !== 'spot') && (type !== 'swap')) {
            throw new NotSupported (this.id + ' cancelOrders() only supports spot and swap markets');
        }
        const isSpot = (type === 'spot');
        if (isSpot && (symbol === undefined)) {
            throw new ArgumentsRequired (this.id + ' cancelOrders requires a symbol argument for spot markets');
        }
        if (isSpot) {
            const ordersRequests: CancellationRequest[] = [];
            const marketSymbol = this.safeString (market, 'symbol', '');
            for (let i = 0; i < ids.length; i++) {
                const id = this.safeString (ids, i, '');
                const orderItem: CancellationRequest = {
                    'id': id,
                    'symbol': marketSymbol,
                };
                ordersRequests.push (orderItem);
            }
            return await this.cancelOrdersForSymbols (ordersRequests, paramsMarketType);
        }
        const request: Dict = {
            'settle': settle,
        };
        const finalList: List = [ request ]; // hacky but needs to be done here
        for (let i = 0; i < ids.length; i++) {
            finalList.push (this.safeString (ids, i, ''));
        }
        const response = await this.privateFuturesPostSettleBatchCancelOrders (finalList);
        return this.parseGateBatchOrders (response, true);
    }

    /**
     * @method
     * @name gate#cancelOrdersForSymbols
     * @description cancel multiple orders for multiple symbols
     * @see https://www.gate.com/en-eu/docs/developers/apiv4/#cancel-a-batch-of-orders-with-an-id-list
     * @param {CancellationRequest[]} orders list of order ids with symbol, example [{"id": "a", "symbol": "BTC/USDT"}, {"id": "b", "symbol": "ETH/USDT"}]
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.clientOrderIds] client order ids
     * @param {bool} [params.unifiedAccount] set to true for canceling unified account orders
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrdersForSymbols (orders: CancellationRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const ordersRequests: Dict[] = [];
        for (let i = 0; i < orders.length; i++) {
            const order = this.safeDict (orders, i);
            const symbol = this.safeString (order, 'symbol');
            const market = this.market (symbol);
            if (this.isGateStock (market)) {
                throw new NotSupported (this.id + ' cancelOrdersForSymbols() does not support stocks');
            }
            if (!market['spot']) {
                throw new NotSupported (this.id + ' cancelOrdersForSymbols() supports only spot markets');
            }
            const id = this.safeString (order, 'id');
            const orderItem: Dict = {
                'id': id,
                'currency_pair': market['id'],
            };
            ordersRequests.push (orderItem);
        }
        const response = await this.privateSpotPostCancelBatchOrders (ordersRequests);
        //
        // [
        //     {
        //       "currency_pair": "BTC_USDT",
        //       "id": "123456"
        //     }
        // ]
        //
        return this.parseGateBatchOrders (response, true);
    }

    /**
     * @ignore
     * @description preserve batch result order and normalize successful cancellation acknowledgements
     */
    parseGateBatchOrders (response: List, canceled: boolean): Order[] {
        const orders: Order[] = [];
        for (let i = 0; i < response.length; i++) {
            const item = this.safeDict (response, i, {});
            const order: Dict = this.parseOrder (item);
            if (canceled && this.safeBool (item, 'succeeded', false)) {
                order['status'] = 'canceled';
            }
            orders.push (order as Order);
        }
        return orders;
    }

    /**
     * @method
     * @name gate#cancelAllOrders
     * @description cancel all open orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-open-orders-in-specified-currency-pair
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-auto-orders
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-orders-with-open-status
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-auto-orders-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-orders-with-open-status-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-auto-orders-3
     * @see https://www.gate.com/docs/developers/apiv4/en/#cancel-all-orders-with-open-status-3
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} [symbol] unified market symbol, only orders in the market of this symbol are cancelled when symbol is not undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.unifiedAccount] set to true for canceling unified account orders
     * @param {boolean} [params.stock] cancel all orders in the stock account when no symbol is supplied
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (this.isGateStock (market)) {
            // Gate's stock bulk cancel endpoint cannot be scoped to one symbol.
            throw new NotSupported (this.id + ' cancelAllOrders() cannot cancel stocks by symbol');
        }
        if ((symbol === undefined) && this.safeBool (params, 'stock', false)) {
            const filters = this.omit (params, 'stock');
            if (Object.keys (filters).length > 0) {
                throw new NotSupported (this.id + ' stock order cancellation cannot be filtered');
            }
            await this.privateStockDeleteOrders ();
            return [];
        }
        const trigger = this.safeBool2 (params, 'stop', 'trigger');
        const paramsOmitted: Dict = this.omit (params, [ 'stop', 'trigger' ]);
        const [ type, query ] = this.handleMarketTypeAndParams ('cancelAllOrders', market, paramsOmitted);
        const [ request, requestParams ] = (type === 'spot') ? this.multiOrderSpotPrepareRequest (market, trigger, query) : this.prepareRequest (market, type, query);
        //
        //    [
        //        {
        //            "id": 139797004085,
        //            "contract": "ADA_USDT",
        //            "mkfr": "0",
        //            "tkfr": "0.0005",
        //            "tif": "gtc",
        //            "is_reduce_only": false,
        //            "create_time": 1647911169.343,
        //            "finish_time": 1647911226.849,
        //            "price": "0.8",
        //            "size": 1,
        //            "refr": "0.3",
        //            "left": 1,
        //            "text": "api",
        //            "fill_price": "0",
        //            "user": 6693577,
        //            "finish_as": "cancelled",
        //            "status": "finished",
        //            "is_liq": false,
        //            "refu": 2436035,
        //            "is_close": false,
        //            "iceberg": 0
        //        }
        //        ...
        //    ]
        //
        const orderRequest: Dict = this.extend (request, requestParams);
        if (type === 'spot' || type === 'margin') {
            if (trigger === true) {
                return this.parseOrders (await this.privateSpotDeletePriceOrders (orderRequest), market);
            }
            return this.parseOrders (await this.privateSpotDeleteOrders (orderRequest), market);
        } else if (type === 'swap') {
            if (trigger === true) {
                return this.parseOrders (await this.privateFuturesDeleteSettlePriceOrders (orderRequest), market);
            }
            return this.parseOrders (await this.privateFuturesDeleteSettleOrders (orderRequest), market);
        } else if (type === 'future') {
            if (trigger === true) {
                return this.parseOrders (await this.privateDeliveryDeleteSettlePriceOrders (orderRequest), market);
            }
            return this.parseOrders (await this.privateDeliveryDeleteSettleOrders (orderRequest), market);
        } else if (type === 'option') {
            return this.parseOrders (await this.privateOptionsDeleteOrders (orderRequest), market);
        }
        throw new NotSupported (this.id + ' cancelAllOrders() not support this market type');
    }

    /**
     * @method
     * @name gate#transfer
     * @description transfer currency internally between wallets on the same account
     * @see https://www.gate.com/docs/developers/apiv4/en/#transfer-between-trading-accounts
     * @param {string} code unified currency code for currency being transferred
     * @param {float} amount the amount of currency to transfer
     * @param {string} fromAccount the account to transfer currency from
     * @param {string} toAccount the account to transfer currency to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.symbol] Unified market symbol *required for type == margin*
     * @returns A [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    override async transfer (code: string, amount: number, fromAccount: string, toAccount:string, params: Dict = {}): Promise<TransferEntry> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const fromId = this.convertTypeToAccount (fromAccount);
        const toId = this.convertTypeToAccount (toAccount);
        const truncated = this.currencyToPrecision (code, amount);
        const request: Dict = {
            'currency': currency['id'], // todo: currencies have network-junctions
            'amount': truncated,
        };
        const accountsByType: Dict = this.options['accountsByType'];
        if (!(fromId in accountsByType)) {
            request['from'] = 'margin';
            request['currency_pair'] = fromId;
        } else {
            request['from'] = fromId;
        }
        if (!(toId in accountsByType)) {
            request['to'] = 'margin';
            request['currency_pair'] = toId;
        } else {
            request['to'] = toId;
        }
        if (fromId === 'margin' || toId === 'margin') {
            const symbol = this.safeString2 (params, 'symbol', 'currency_pair');
            if (symbol === undefined) {
                throw new ArgumentsRequired (this.id + ' transfer requires params["symbol"] for isolated margin transfers');
            }
            const market = this.market (symbol);
            request['currency_pair'] = market['id'];
        }
        if ((toId === 'futures') || (toId === 'delivery') || (fromId === 'futures') || (fromId === 'delivery')) {
            request['settle'] = currency['id']; // todo: currencies have network-junctions
        }
        const isMarginTransfer = (fromId === 'margin') || (toId === 'margin');
        let query = params;
        if (isMarginTransfer) {
            query = this.omit (query, 'symbol');
        }
        const response = await this.privateWalletPostTransfers (this.extend (request, query));
        //
        // according to the docs (however actual response seems to be an empty string '')
        //
        //    {
        //        "currency": "BTC",
        //        "from": "spot",
        //        "to": "margin",
        //        "amount": "1",
        //        "currency_pair": "BTC_USDT"
        //    }
        //
        return this.parseTransfer (response, currency);
    }

    override parseTransfer (transfer: Dict, currency: Currency = undefined): TransferEntry {
        //
        //    {
        //        "currency": "BTC",
        //        "from": "spot",
        //        "to": "margin",
        //        "amount": "1",
        //        "currency_pair": "BTC_USDT"
        //    }
        //
        return {
            'id': this.safeString (transfer, 'tx_id'),
            'timestamp': undefined,
            'datetime': undefined,
            'currency': this.safeCurrencyCode (undefined, currency),
            'amount': undefined,
            'fromAccount': undefined,
            'toAccount': undefined,
            'status': undefined,
            'info': transfer,
        };
    }

    /**
     * @method
     * @name gate#setLeverage
     * @description set the level of leverage for a market
     * @see https://www.gate.com/docs/developers/apiv4/en/#update-position-leverage
     * @see https://www.gate.com/docs/developers/apiv4/en/#update-position-leverage-2
     * @param {float} leverage the rate of leverage
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    override async setLeverage (leverage: int, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' setLeverage() requires a symbol argument');
        }
        // WARNING: THIS WILL INCREASE LIQUIDATION PRICE FOR OPEN ISOLATED LONG POSITIONS
        // AND DECREASE LIQUIDATION PRICE FOR OPEN ISOLATED SHORT POSITIONS
        if ((leverage < 0) || (leverage > 100)) {
            throw new BadRequest (this.id + ' setLeverage() leverage should be between 1 and 100');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ request, query ] = this.prepareRequest (market, undefined, params);
        const defaultMarginMode = this.safeString2 (this.options, 'marginMode', 'defaultMarginMode');
        const crossLeverageLimit = this.safeString (query, 'cross_leverage_limit');
        let marginMode = this.safeString (query, 'marginMode', defaultMarginMode);
        let stringifiedMargin = this.numberToString (leverage);
        if (crossLeverageLimit !== undefined) {
            marginMode = 'cross';
            stringifiedMargin = crossLeverageLimit;
        }
        if (marginMode === 'cross' || marginMode === 'cross_margin') {
            request['cross_leverage_limit'] = stringifiedMargin;
            request['leverage'] = '0';
        } else {
            request['leverage'] = stringifiedMargin;
        }
        //
        //     {
        //         "value": "0",
        //         "leverage": "5",
        //         "mode": "single",
        //         "realised_point": "0",
        //         "contract": "BTC_USDT",
        //         "entry_price": "0",
        //         "mark_price": "62035.86",
        //         "history_point": "0",
        //         "realised_pnl": "0",
        //         "close_order": null,
        //         "size": 0,
        //         "cross_leverage_limit": "0",
        //         "pending_orders": 0,
        //         "adl_ranking": 6,
        //         "maintenance_rate": "0.005",
        //         "unrealised_pnl": "0",
        //         "user": 2436035,
        //         "leverage_max": "100",
        //         "history_pnl": "0",
        //         "risk_limit": "1000000",
        //         "margin": "0",
        //         "last_close_pnl": "0",
        //         "liq_price": "0"
        //     }
        //
        if (market['swap']) {
            return await this.privateFuturesPostSettlePositionsContractLeverage (this.extend (request, query));
        } else if (market['future']) {
            return await this.privateDeliveryPostSettlePositionsContractLeverage (this.extend (request, query));
        }
        throw new NotSupported (this.id + ' setLeverage() not support this market type');
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        // swap and future
        //
        //     {
        //         "value": "4.60516",
        //         "leverage": "0",
        //         "mode": "single",
        //         "realised_point": "0",
        //         "contract": "BTC_USDT",
        //         "entry_price": "46030.3",
        //         "mark_price": "46051.6",
        //         "history_point": "0",
        //         "realised_pnl": "-0.002301515",
        //         "close_order": null,
        //         "size": 1,
        //         "cross_leverage_limit": "0",
        //         "pending_orders": 0,
        //         "adl_ranking": 5,
        //         "maintenance_rate": "0.004",
        //         "unrealised_pnl": "0.00213",
        //         "user": 5691076,
        //         "leverage_max": "125",
        //         "history_pnl": "0",
        //         "risk_limit": "1000000",
        //         "margin": "8.997698485",
        //         "last_close_pnl": "0",
        //         "liq_price": "0",
        //         "update_time": 1705034246,
        //         "update_id": 1,
        //         "initial_margin": "0",
        //         "maintenance_margin": "0",
        //         "open_time": 1705034246,
        //         "trade_max_size": "0"
        //     }
        //
        // option
        //
        //     {
        //         "close_order": null,
        //         "size": 1,
        //         "vega": "5.29756",
        //         "theta": "-98.98917",
        //         "gamma": "0.00056",
        //         "delta": "0.68691",
        //         "contract": "BTC_USDT-20230602-26500-C",
        //         "entry_price": "529",
        //         "unrealised_pnl": "-1.0131",
        //         "user": 5691076,
        //         "mark_price": "427.69",
        //         "underlying_price": "26810.2",
        //         "underlying": "BTC_USDT",
        //         "realised_pnl": "-0.08042877",
        //         "mark_iv": "0.4224",
        //         "pending_orders": 0
        //     }
        //
        // fetchPositionsHistory (swap and future)
        //
        //    {
        //        "contract": "SLERF_USDT",         // Futures contract
        //        "text": "web",                    // Text of close order
        //        "long_price": "0.766306",         // When 'side' is 'long,' it indicates the opening average price; when 'side' is 'short,' it indicates the closing average price.
        //        "pnl": "-23.41702352",            // PNL
        //        "pnl_pnl": "-22.7187",            // Position P/L
        //        "pnl_fee": "-0.06527125",         // Transaction Fees
        //        "pnl_fund": "-0.63305227",        // Funding Fees
        //        "accum_size": "100",
        //        "time": 1711279263,               // Position close time
        //        "short_price": "0.539119",        // When 'side' is 'long,' it indicates the opening average price; when 'side' is 'short,' it indicates the closing average price
        //        "side": "long",                   // Position side, long or short
        //        "max_size": "100",                // Max Trade Size
        //        "first_open_time": 1711037985     // First Open Time
        //    }
        //
        const contract = this.safeString (position, 'contract');
        const marketResolved: Market = this.safeMarket (contract, market, '_', 'contract');
        const size = this.safeString2 (position, 'size', 'accum_size');
        let side = this.safeString (position, 'side');
        if (side === undefined) {
            if (Precise.stringGt (size, '0')) {
                side = 'long';
            } else if (Precise.stringLt (size, '0')) {
                side = 'short';
            }
        }
        const notional = this.safeString (position, 'value');
        const leverage = this.safeString (position, 'leverage');
        let marginMode: Str = undefined;
        if (leverage !== undefined) {
            if (leverage === '0') {
                marginMode = 'cross';
            } else {
                marginMode = 'isolated';
            }
        }
        // gate returns the initial margin requirement in the initial_margin field (= value / leverage + taker fee), see https://github.com/ccxt/ccxt/issues/27152
        const marginBalance = this.safeString (position, 'margin');
        let initialMarginString = this.omitZero (this.safeString (position, 'initial_margin'));
        // gate returns the actual maintenance margin requirement in the maintenance_margin field (= value * (average_maintenance_rate + taker fee))
        // it is the exact liquidation threshold: the position is liquidated when margin + unrealised_pnl drops to maintenance_margin
        let maintenanceMarginString = this.omitZero (this.safeString (position, 'maintenance_margin'));
        const marketInfo = this.safeDict (marketResolved, 'info', {});
        const takerFeeRate = this.safeString (marketInfo, 'taker_fee_rate', '0.00075');
        const hasPositiveMarginBalance = (marginBalance === undefined) || Precise.stringGt (marginBalance, '0');
        if ((initialMarginString === undefined) && hasPositiveMarginBalance && (notional !== undefined) && (leverage !== undefined) && Precise.stringGt (leverage, '0')) {
            const closeFee = Precise.stringMul (notional, takerFeeRate);
            initialMarginString = Precise.stringAdd (Precise.stringDiv (notional, leverage), closeFee);
        }
        const liqPriceString = this.omitZero (this.safeString (position, 'liq_price'));
        const maintenanceRate = this.omitZero (this.safeString (position, 'maintenance_rate'));
        if ((maintenanceMarginString === undefined) && (liqPriceString === undefined) && hasPositiveMarginBalance && (notional !== undefined) && (maintenanceRate !== undefined)) {
            maintenanceMarginString = Precise.stringMul (notional, Precise.stringAdd (maintenanceRate, takerFeeRate));
        }
        // the margin field is the position margin balance, which excludes the unrealized pnl,
        // the position is liquidated when margin + unrealised_pnl drops to the maintenance margin,
        // so the unified collateral (the amount that can be lost, affected by pnl) includes it
        const unrealisedPnl = this.safeString (position, 'unrealised_pnl');
        let collateral = marginBalance;
        if ((marginBalance !== undefined) && (unrealisedPnl !== undefined)) {
            collateral = Precise.stringAdd (marginBalance, unrealisedPnl);
        }
        let timestamp = this.safeTimestamp2 (position, 'open_time', 'first_open_time');
        if (timestamp === 0) {
            timestamp = undefined;
        }
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': this.safeString (marketResolved, 'symbol'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': this.safeTimestamp2 (position, 'update_time', 'time'),
            'initialMargin': this.parseNumber (initialMarginString),
            'initialMarginPercentage': this.parseNumber (Precise.stringDiv (initialMarginString, notional)),
            'maintenanceMargin': this.parseNumber (maintenanceMarginString),
            'maintenanceMarginPercentage': this.parseNumber (Precise.stringDiv (maintenanceMarginString, notional)),
            'entryPrice': this.safeNumber (position, 'entry_price'),
            'notional': this.parseNumber (notional),
            'leverage': this.safeNumber (position, 'leverage'),
            'unrealizedPnl': this.parseNumber (unrealisedPnl),
            'realizedPnl': this.safeNumber2 (position, 'realised_pnl', 'pnl'),
            'contracts': this.parseNumber (Precise.stringAbs (size)),
            'contractSize': this.safeNumber (marketResolved, 'contractSize'),
            'marginRatio': undefined,
            'liquidationPrice': this.parseNumber (liqPriceString),
            'markPrice': this.safeNumber (position, 'mark_price'),
            'lastPrice': undefined,
            'positionMargin': this.parseNumber (marginBalance),
            'collateral': this.parseNumber (collateral),
            'marginMode': marginMode,
            'side': side,
            'percentage': undefined,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
        });
    }

    /**
     * @method
     * @name gate#fetchPosition
     * @description fetch data on an open contract position
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-single-position-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-single-position-information-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-specified-contract-position
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (this.isGateStock (market)) {
            const holdings = await this.fetchPositions ([ symbol ], params);
            const count = holdings.length;
            if (count === 0) {
                throw new NullResponse (this.id + ' fetchPosition() no stock holding for ' + symbol);
            }
            return holdings[0];
        }
        if (!market['contract']) {
            throw new BadRequest (this.id + ' fetchPosition() supports contract markets only');
        }
        const [ request, paramsValue ] = this.prepareRequest (market, market['type'], params);
        const extendedRequest = this.extend (request, paramsValue);
        //
        // swap and future
        //
        //     {
        //         "value": "4.60516",
        //         "leverage": "0",
        //         "mode": "single",
        //         "realised_point": "0",
        //         "contract": "BTC_USDT",
        //         "entry_price": "46030.3",
        //         "mark_price": "46051.6",
        //         "history_point": "0",
        //         "realised_pnl": "-0.002301515",
        //         "close_order": null,
        //         "size": 1,
        //         "cross_leverage_limit": "0",
        //         "pending_orders": 0,
        //         "adl_ranking": 5,
        //         "maintenance_rate": "0.004",
        //         "unrealised_pnl": "0.00213",
        //         "user": 5691076,
        //         "leverage_max": "125",
        //         "history_pnl": "0",
        //         "risk_limit": "1000000",
        //         "margin": "8.997698485",
        //         "last_close_pnl": "0",
        //         "liq_price": "0",
        //         "update_time": 1705034246,
        //         "update_id": 1,
        //         "initial_margin": "0",
        //         "maintenance_margin": "0",
        //         "open_time": 1705034246,
        //         "trade_max_size": "0"
        //     }
        //
        // option
        //
        //     {
        //         "close_order": null,
        //         "size": 1,
        //         "vega": "5.29756",
        //         "theta": "-98.98917",
        //         "gamma": "0.00056",
        //         "delta": "0.68691",
        //         "contract": "BTC_USDT-20230602-26500-C",
        //         "entry_price": "529",
        //         "unrealised_pnl": "-1.0131",
        //         "user": 5691076,
        //         "mark_price": "427.69",
        //         "underlying_price": "26810.2",
        //         "underlying": "BTC_USDT",
        //         "realised_pnl": "-0.08042877",
        //         "mark_iv": "0.4224",
        //         "pending_orders": 0
        //     }
        //
        if (market['swap']) {
            const swapPosition: NullableDict = await this.privateFuturesGetSettlePositionsContract (extendedRequest);
            if (swapPosition !== undefined) {
                return this.parsePosition (swapPosition, market);
            }
        } else if (market['future']) {
            const futurePosition: NullableDict = await this.privateDeliveryGetSettlePositionsContract (extendedRequest);
            if (futurePosition !== undefined) {
                return this.parsePosition (futurePosition, market);
            }
        } else if (market['type'] === 'option') {
            const optionPosition: NullableDict = await this.privateOptionsGetPositionsContract (extendedRequest);
            if (optionPosition !== undefined) {
                return this.parsePosition (optionPosition, market);
            }
        }
        throw new NullResponse (this.id + ' fetchPosition() returned empty response');
    }

    /**
     * @method
     * @name gate#fetchPositions
     * @description fetch all open positions
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-user-position-list
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-user-position-list-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-user-s-positions-of-specified-underlying
     * @see https://www.gate.com/docs/developers/apiv4/en/stock/
     * @param {string[]|undefined} symbols Not used by gate, but parsed internally by CCXT
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.settle] 'btc' or 'usdt' - settle currency for perpetual swap and future - default="usdt" for swap and "btc" for future
     * @param {string} [params.type] swap, future or option, if not provided this.options['defaultType'] is used
     * @param {boolean} [params.stock] query the stock account
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        const symbolsNormalized: Strings = this.marketSymbols (symbols, undefined, true, true, true);
        if (symbolsNormalized !== undefined) {
            const symbolsLength = symbolsNormalized.length;
            if (symbolsLength > 0) {
                market = this.market (symbolsNormalized[0]);
            }
        }
        if (this.isGateStock (market) || ((market === undefined) && this.safeBool (params, 'stock', false))) {
            const stockRequest: Dict = this.omit (params, 'stock');
            if (symbolsNormalized !== undefined) {
                const count = symbolsNormalized.length;
                if ((count === 1) && (market !== undefined)) {
                    stockRequest['symbol'] = market['id'];
                }
            }
            const holdings = await this.privateStockGetPositions (stockRequest);
            const stockData = this.safeDict (holdings, 'data', {});
            const rows = this.safeList (stockData, 'list', []);
            const positions: Position[] = [];
            for (let i = 0; i < rows.length; i++) {
                const row = this.safeDict (rows, i, {});
                const base = this.gateStockBase (row);
                const quote = this.safeString (row, 'quote_currency');
                if ((base === undefined) || (quote === undefined)) {
                    continue;
                }
                const stockSymbol = base + '/' + quote;
                if ((symbolsNormalized !== undefined) && !this.inArray (stockSymbol, symbolsNormalized)) {
                    continue;
                }
                const volume = this.safeString (row, 'volume');
                const side = Precise.stringLt (volume, '0') ? 'short' : 'long';
                positions.push (this.safePosition ({
                    'symbol': stockSymbol,
                    'timestamp': this.safeInteger (holdings, 'timestamp'),
                    'side': side,
                    'contracts': this.parseNumber (Precise.stringAbs (volume)),
                    'contractSize': 1,
                    'entryPrice': this.safeNumber (row, 'avg_cost_price'),
                    'markPrice': this.safeNumber (row, 'last_price'),
                    'unrealizedPnl': this.safeNumber (row, 'position_pnl'),
                    'info': row,
                }));
            }
            return positions;
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchPositions', market, params);
        let type = marketType;
        if ((marketType === undefined) || (marketType === 'spot')) {
            type = 'swap'; // default to swap
        }
        // prepareRequest leaves request empty and params untouched for options
        const [ request, query ] = this.prepareRequest (undefined, type, paramsMarketType);
        if (type === 'option') {
            if (symbolsNormalized !== undefined) {
                const marketId = this.safeString (market, 'id');
                const optionParts = (marketId as string).split ('-');
                request['underlying'] = this.safeString (optionParts, 0);
            }
        }
        //
        // swap and future
        //
        //     [
        //         {
        //             "value": "4.602828",
        //             "leverage": "0",
        //             "mode": "single",
        //             "realised_point": "0",
        //             "contract": "BTC_USDT",
        //             "entry_price": "46030.3",
        //             "mark_price": "46028.28",
        //             "history_point": "0",
        //             "realised_pnl": "-0.002301515",
        //             "close_order": null,
        //             "size": 1,
        //             "cross_leverage_limit": "0",
        //             "pending_orders": 0,
        //             "adl_ranking": 5,
        //             "maintenance_rate": "0.004",
        //             "unrealised_pnl": "-0.000202",
        //             "user": 5691076,
        //             "leverage_max": "125",
        //             "history_pnl": "0",
        //             "risk_limit": "1000000",
        //             "margin": "8.997698485",
        //             "last_close_pnl": "0",
        //             "liq_price": "0",
        //             "update_time": 1705034246,
        //             "update_id": 1,
        //             "initial_margin": "0",
        //             "maintenance_margin": "0",
        //             "open_time": 1705034246,
        //             "trade_max_size": "0"
        //         }
        //     ]
        //
        // option
        //
        //     [
        //         {
        //             "close_order": null,
        //             "size": 0,
        //             "vega": "0.01907",
        //             "theta": "-3.04888",
        //             "gamma": "0.00001",
        //             "delta": "0.0011",
        //             "contract": "BTC_USDT-20230601-27500-C",
        //             "entry_price": "0",
        //             "unrealised_pnl": "0",
        //             "user": 5691076,
        //             "mark_price": "0.07",
        //             "underlying_price": "26817.27",
        //             "underlying": "BTC_USDT",
        //             "realised_pnl": "0",
        //             "mark_iv": "0.4339",
        //             "pending_orders": 0
        //         }
        //     ]
        //
        if (type === 'swap') {
            const swapPositions: NullableList = await this.privateFuturesGetSettlePositions (this.extend (request, query));
            const rows: List = (swapPositions === undefined) ? [] : this.toArray (swapPositions);
            return this.parsePositions (rows, symbolsNormalized);
        } else if (type === 'future') {
            const futurePositions: NullableList = await this.privateDeliveryGetSettlePositions (this.extend (request, query));
            const rows: List = (futurePositions === undefined) ? [] : this.toArray (futurePositions);
            return this.parsePositions (rows, symbolsNormalized);
        } else if (type === 'option') {
            const optionPositions: NullableList = await this.privateOptionsGetPositions (this.extend (request, query));
            const rows: List = (optionPositions === undefined) ? [] : this.toArray (optionPositions);
            return this.parsePositions (rows, symbolsNormalized);
        }
        return this.parsePositions ([], symbolsNormalized);
    }

    /**
     * @method
     * @name gate#fetchLeverageTiers
     * @description retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes, automatically paginating through all contracts
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers-2
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'swap' or 'future'
     * @param {string} [params.settle] settlement currency, default 'usdt' for swaps and 'btc' for futures
     * @param {int} [params.limit] number of contracts per request, between 1 and 100, default 100
     * @param {int} [params.offset] starting contract offset, default 0
     * @param {string} [params.contract] exchange-specific contract id to fetch tiers for a single contract
     * @returns {object} a dictionary of [leverage tiers structures]{@link https://docs.ccxt.com/?id=leverage-tiers-structure}, indexed by market symbols
     */
    override async fetchLeverageTiers (symbols: Strings = undefined, params: Dict = {}): Promise<LeverageTiers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ type, query ] = this.handleMarketTypeAndParams ('fetchLeverageTiers', undefined, params);
        const [ request, requestParams ] = this.prepareRequest (undefined, type, query);
        if (type !== 'future' && type !== 'swap') {
            throw new BadRequest (this.id + ' fetchLeverageTiers only supports swap and future');
        }
        const requestedLimit = this.safeInteger (requestParams, 'limit', 100);
        let limit = 100;
        if (requestedLimit !== undefined) {
            limit = this.parseToInt (Math.max (1, Math.min (requestedLimit, 100)));
        }
        let offset: number = this.safeInteger (requestParams, 'offset', 0);
        const contract = this.safeString (requestParams, 'contract', '');
        const paramsOmitted = this.omit (requestParams, [ 'limit', 'offset' ]);
        request['limit'] = limit;
        let tiers: Dict = {};
        while (true) {
            request['offset'] = offset;
            const response: List = await this.requestRiskLimitTiers (type, this.extend (request, paramsOmitted));
            // Each page contains all tiers for up to limit contracts, not limit rows.
            let grouped: Dict = {};
            if (contract !== '') {
                grouped[contract] = response;
            } else {
                grouped = this.groupBy (response, 'contract');
            }
            tiers = this.extend (tiers, grouped);
            const contracts = Object.keys (grouped);
            const numContracts = contracts.length;
            if ((contract !== '') || (numContracts < limit)) {
                break;
            }
            offset = this.sum (offset, limit);
        }
        return this.parseLeverageTiers (tiers, symbols);
    }

    /**
     * @method
     * @name gate#fetchMarketLeverageTiers
     * @description retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes for a single market
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-risk-limit-tiers-2
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [leverage tiers structure]{@link https://docs.ccxt.com/?id=leverage-tiers-structure}
     */
    override async fetchMarketLeverageTiers (symbol: string, params: Dict = {}): Promise<LeverageTier[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ type, query ] = this.handleMarketTypeAndParams ('fetchMarketLeverageTiers', market, params);
        const [ request, requestParams ] = this.prepareRequest (market, type, query);
        if (type !== 'future' && type !== 'swap') {
            throw new BadRequest (this.id + ' fetchMarketLeverageTiers only supports swap and future');
        }
        if (type === 'swap') {
            const swapTiers: List = await this.publicFuturesGetSettleRiskLimitTiers (this.extend (request, requestParams));
            return this.parseMarketLeverageTiers (swapTiers, market);
        }
        const futureTiers: List = await this.publicDeliveryGetSettleRiskLimitTiers (this.extend (request, requestParams));
        return this.parseMarketLeverageTiers (futureTiers, market);
    }

    async requestRiskLimitTiers (type: string, request: Dict): Promise<List> {
        if (type === 'swap') {
            //
            //     [
            //         {
            //             "maintenance_rate": "0.004",
            //             "tier": 1,
            //             "initial_rate": "0.008",
            //             "leverage_max": "125",
            //             "risk_limit": "1000000"
            //         }
            //     ]
            //
            return await this.publicFuturesGetSettleRiskLimitTiers (request);
        }
        return await this.publicDeliveryGetSettleRiskLimitTiers (request);
    }

    parseEmulatedLeverageTiers (info: Dict, market: Market = undefined): LeverageTier[] {
        const marketId = this.safeString (info, 'name');
        const maintenanceMarginUnit = this.safeString (info, 'maintenance_rate'); // '0.005',
        const leverageMax = this.safeString (info, 'leverage_max'); // '100',
        const riskLimitStep = this.safeString (info, 'risk_limit_step'); // '1000000',
        const riskLimitMax = this.safeString (info, 'risk_limit_max'); // '16000000',
        const initialMarginUnit = Precise.stringDiv ('1', leverageMax);
        let maintenanceMarginRate = maintenanceMarginUnit;
        let initialMarginRatio = initialMarginUnit;
        let floor = '0';
        const tiers: object[] = [];
        while (Precise.stringLt (floor, riskLimitMax)) {
            const cap = Precise.stringAdd (floor, riskLimitStep);
            tiers.push ({
                'tier': this.parseNumber (Precise.stringDiv (cap, riskLimitStep)),
                'symbol': this.safeSymbol (marketId, market, undefined, 'contract'),
                'currency': this.safeString (market, 'settle'),
                'minNotional': this.parseNumber (floor),
                'maxNotional': this.parseNumber (cap),
                'maintenanceMarginRate': this.parseNumber (maintenanceMarginRate),
                'maxLeverage': this.parseNumber (Precise.stringDiv ('1', initialMarginRatio)),
                'info': info,
            });
            maintenanceMarginRate = Precise.stringAdd (maintenanceMarginRate, maintenanceMarginUnit);
            initialMarginRatio = Precise.stringAdd (initialMarginRatio, initialMarginUnit);
            floor = cap as string;
        }
        return tiers as LeverageTier[];
    }

    override parseMarketLeverageTiers (info: List | Dict, market: Market = undefined): LeverageTier[] {
        //
        //     [
        //         {
        //             "maintenance_rate": "0.004",
        //             "tier": 1,
        //             "initial_rate": "0.008",
        //             "leverage_max": "125",
        //             "risk_limit": "1000000"
        //         }
        //     ]
        //
        if (!Array.isArray (info)) {
            return this.parseEmulatedLeverageTiers (info, market);
        }
        let minNotional: number = 0;
        const tiers: object[] = [];
        for (let i = 0; i < info.length; i++) {
            const item = this.safeDict (info, i);
            const maxNotional = this.safeNumber (item, 'risk_limit');
            tiers.push ({
                'tier': this.sum (i, 1),
                'symbol': this.safeString (market, 'symbol'),
                'currency': this.safeString (market, 'settle'),
                'minNotional': minNotional,
                'maxNotional': maxNotional,
                'maintenanceMarginRate': this.safeNumber (item, 'maintenance_rate'),
                'maxLeverage': this.safeNumber (item, 'leverage_max'),
                'info': item,
            });
            minNotional = maxNotional as number;
        }
        return tiers as LeverageTier[];
    }

    /**
     * @method
     * @name gate#repayIsolatedMargin
     * @description repay borrowed margin and interest
     * @see https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay-2
     * @param {string} symbol unified market symbol
     * @param {string} code unified currency code of the currency to repay
     * @param {float} amount the amount to repay
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.mode] 'all' or 'partial' payment mode, extra parameter required for isolated margin
     * @param {string} [params.id] '34267567' loan id, extra parameter required for isolated margin
     * @returns {object} a [margin loan structure]{@link https://docs.ccxt.com/?id=margin-loan-structure}
     */
    override async repayIsolatedMargin (symbol: string, code: string, amount: number, params: Dict = {}): Promise<MarginLoan> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const currencyId: string = this.safeString (currency, 'id', '');
        const request: Dict = {
            'currency': currencyId.toUpperCase (), // todo: currencies have network-junctions
            'amount': this.currencyToPrecision (code, amount),
        };
        const market = this.market (symbol);
        request['currency_pair'] = market['id'];
        request['type'] = 'repay';
        const response = await this.privateMarginPostUniLoans (this.extend (request, params));
        //
        // empty response
        //
        return this.parseMarginLoan (response, currency);
    }

    /**
     * @method
     * @name gate#repayCrossMargin
     * @description repay cross margin borrowed margin and interest
     * @see https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay
     * @param {string} code unified currency code of the currency to repay
     * @param {float} amount the amount to repay
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.mode] 'all' or 'partial' payment mode, extra parameter required for isolated margin
     * @param {string} [params.id] '34267567' loan id, extra parameter required for isolated margin
     * @param {boolean} [params.unifiedAccount] set to true for repaying in the unified account
     * @returns {object} a [margin loan structure]{@link https://docs.ccxt.com/?id=margin-loan-structure}
     */
    override async repayCrossMargin (code: string, amount: number, params: Dict = {}): Promise<MarginLoan> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const currency = this.currency (code);
        const currencyId: string = this.safeString (currency, 'id', '');
        const request: Dict = {
            'currency': currencyId.toUpperCase (), // todo: currencies have network-junctions
            'amount': this.currencyToPrecision (code, amount),
        };
        const [ isUnifiedAccount, paramsUnifiedAccount ] = this.handleOptionBoolAndParams (params, 'repayCrossMargin', 'unifiedAccount', false);
        if (isUnifiedAccount) {
            request['type'] = 'repay';
            return this.parseMarginLoan (await this.privateUnifiedPostLoans (this.extend (request, paramsUnifiedAccount)), currency);
        } else {
            // deprecated and not present in the exchange's docs but still works
            const repayments: List = await this.privateMarginPostCrossRepayments (this.extend (request, paramsUnifiedAccount));
            //
            //     [
            //         {
            //             "id": "17",
            //             "create_time": 1620381696159,
            //             "update_time": 1620381696159,
            //             "currency": "EOS",
            //             "amount": "110.553635",
            //             "text": "web",
            //             "status": 2,
            //             "repaid": "110.506649705159",
            //             "repaid_interest": "0.046985294841",
            //             "unpaid_interest": "0.0000074393366667"
            //         }
            //     ]
            //
            return this.parseMarginLoan (this.safeDict (repayments, 0), currency);
        }
    }

    /**
     * @method
     * @name gate#borrowIsolatedMargin
     * @description create a loan to borrow margin
     * @see https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay-2
     * @param {string} symbol unified market symbol, required for isolated margin
     * @param {string} code unified currency code of the currency to borrow
     * @param {float} amount the amount to borrow
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.rate] '0.0002' or '0.002' extra parameter required for isolated margin
     * @returns {object} a [margin loan structure]{@link https://docs.ccxt.com/?id=margin-loan-structure}
     */
    override async borrowIsolatedMargin (symbol: string, code: string, amount: number, params: Dict = {}): Promise<MarginLoan> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const currencyId: string = this.safeString (currency, 'id', '');
        const request: Dict = {
            'currency': currencyId.toUpperCase (), // todo: currencies have network-junctions
            'amount': this.currencyToPrecision (code, amount),
        };
        const market = this.market (symbol);
        request['currency_pair'] = market['id'];
        request['type'] = 'borrow';
        const response: Dict = await this.privateMarginPostUniLoans (this.extend (request, params));
        //
        //     {
        //         "id": "34267567",
        //         "create_time": "1656394778",
        //         "expire_time": "1657258778",
        //         "status": "loaned",
        //         "side": "borrow",
        //         "currency": "USDT",
        //         "rate": "0.0002",
        //         "amount": "100",
        //         "days": 10,
        //         "auto_renew": false,
        //         "currency_pair": "LTC_USDT",
        //         "left": "0",
        //         "repaid": "0",
        //         "paid_interest": "0",
        //         "unpaid_interest": "0.003333333333"
        //     }
        //
        return this.parseMarginLoan (response, currency);
    }

    /**
     * @method
     * @name gate#borrowCrossMargin
     * @description create a loan to borrow margin
     * @see https://www.gate.com/docs/developers/apiv4/en/#borrow-or-repay
     * @param {string} code unified currency code of the currency to borrow
     * @param {float} amount the amount to borrow
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.rate] '0.0002' or '0.002' extra parameter required for isolated margin
     * @param {boolean} [params.unifiedAccount] default true (set to false to use deprecated privateMarginPostCrossLoans method)
     * @returns {object} a [margin loan structure]{@link https://docs.ccxt.com/?id=margin-loan-structure}
     */
    override async borrowCrossMargin (code: string, amount: number, params: Dict = {}): Promise<MarginLoan> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const currency = this.currency (code);
        const currencyId: string = this.safeString (currency, 'id', '');
        const request: Dict = {
            'currency': currencyId.toUpperCase (), // todo: currencies have network-junctions
            'amount': this.currencyToPrecision (code, amount),
        };
        const [ isUnifiedAccount, paramsUnifiedAccount ] = this.handleOptionBoolAndParams (params, 'borrowCrossMargin', 'unifiedAccount', false);
        if (isUnifiedAccount) {
            request['type'] = 'borrow';
            return this.parseMarginLoan (await this.privateUnifiedPostLoans (this.extend (request, paramsUnifiedAccount)), currency);
        } else {
            // deprecated and not present in the exchange's docs
            // returns {"label":"REQUEST_FORBIDDEN","message":"Request is forbidden"}
            const loan: Dict = await this.privateMarginPostCrossLoans (this.extend (request, paramsUnifiedAccount));
            //
            //     {
            //         "id": "17",
            //         "create_time": 1620381696159,
            //         "update_time": 1620381696159,
            //         "currency": "EOS",
            //         "amount": "110.553635",
            //         "text": "web",
            //         "status": 2,
            //         "repaid": "110.506649705159",
            //         "repaid_interest": "0.046985294841",
            //         "unpaid_interest": "0.0000074393366667"
            //     }
            //
            return this.parseMarginLoan (loan, currency);
        }
    }

    parseMarginLoan (info: NullableDict, currency: Currency = undefined): MarginLoan {
        //
        // Cross
        //
        //     {
        //         "id": "17",
        //         "create_time": 1620381696159,
        //         "update_time": 1620381696159,
        //         "currency": "EOS",
        //         "amount": "110.553635",
        //         "text": "web",
        //         "status": 2,
        //         "repaid": "110.506649705159",
        //         "repaid_interest": "0.046985294841",
        //         "unpaid_interest": "0.0000074393366667"
        //     }
        //
        // Isolated
        //
        //     {
        //         "id": "34267567",
        //         "create_time": "1656394778",
        //         "expire_time": "1657258778",
        //         "status": "loaned",
        //         "side": "borrow",
        //         "currency": "USDT",
        //         "rate": "0.0002",
        //         "amount": "100",
        //         "days": 10,
        //         "auto_renew": false,
        //         "currency_pair": "LTC_USDT",
        //         "left": "0",
        //         "repaid": "0",
        //         "paid_interest": "0",
        //         "unpaid_interest": "0.003333333333"
        //     }
        //
        const marginMode = this.safeString2 (this.options, 'defaultMarginMode', 'marginMode', 'cross');
        let timestamp = this.safeInteger (info, 'create_time');
        if (marginMode === 'isolated') {
            timestamp = this.safeTimestamp (info, 'create_time');
        }
        const currencyId = this.safeString (info, 'currency');
        const marketId = this.safeString (info, 'currency_pair');
        return {
            'id': this.safeString (info, 'id'),
            'currency': this.safeCurrencyCode (currencyId, currency),
            'amount': this.safeNumber (info, 'amount'),
            'symbol': this.safeSymbol (marketId, undefined, '_', 'margin'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': info,
        };
    }

    /**
     * @method
     * @name gate#fetchBorrowInterest
     * @description fetch the interest owed by the user for borrowing currency for margin trading
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-interest-deduction-records
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-interest-deduction-records-2
     * @param {string} [code] unified currency code
     * @param {string} [symbol] unified market symbol when fetching interest in isolated markets
     * @param {int} [since] the earliest time in ms to fetch borrow interest for
     * @param {int} [limit] the maximum number of structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.unifiedAccount] set to true for fetching borrow interest in the unified account
     * @returns {object[]} a list of [borrow interest structures]{@link https://docs.ccxt.com/?id=borrow-interest-structure}
     */
    override async fetchBorrowInterest (code: Str = undefined, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<BorrowInterest[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.loadUnifiedStatus ();
        const [ isUnifiedAccount, paramsUnifiedAccount ] = this.handleOptionBoolAndParams (params, 'fetchBorrowInterest', 'unifiedAccount', false);
        const request: Dict = {};
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('to', request, paramsUnifiedAccount);
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
            requestUntil['currency'] = currency['id'];
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (since !== undefined) {
            requestUntil['from'] = since;
        }
        if (limit !== undefined) {
            requestUntil['limit'] = limit;
        }
        const [ marginMode, paramsMarginMode ] = this.handleMarginModeAndParams ('fetchBorrowInterest', paramsUntil, 'cross');
        const isolated = !isUnifiedAccount && (marginMode === 'isolated');
        if (isolated && (market !== undefined)) {
            requestUntil['currency_pair'] = market['id'];
        }
        const response: List = await this.requestBorrowInterest (isUnifiedAccount, isolated, this.extend (requestUntil, paramsMarginMode));
        const interest = this.parseBorrowInterests (response, market);
        return this.filterByCurrencySinceLimit (interest, code, since, limit);
    }

    async requestBorrowInterest (isUnifiedAccount: boolean, isolated: boolean, request: Dict): Promise<List> {
        if (isUnifiedAccount === true) {
            return await this.privateUnifiedGetInterestRecords (request);
        } else if (isolated) {
            return await this.privateMarginGetUniInterestRecords (request);
        }
        // cross: deprecated and not present in the exchange's docs but still works
        return await this.privateMarginGetCrossInterestRecords (request);
    }

    override parseBorrowInterest (info: Dict, market: Market = undefined): BorrowInterest {
        const marketId = this.safeString (info, 'currency_pair');
        const marketResolved: Market = this.safeMarket (marketId, market);
        let marginMode: Str = 'cross';
        if (marketId !== undefined) {
            marginMode = 'isolated';
        }
        const timestamp = this.safeInteger (info, 'create_time');
        return {
            'info': info,
            'symbol': this.safeString (marketResolved, 'symbol'),
            'currency': this.safeCurrencyCode (this.safeString (info, 'currency')),
            'interest': this.safeNumber (info, 'interest'),
            'interestRate': this.safeNumber (info, 'actual_rate'),
            'amountBorrowed': undefined,
            'marginMode': marginMode,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        } as BorrowInterest;
    }

    override nonce (): int {
        const timeDifference = this.safeInteger (this.options, 'timeDifference');
        if (timeDifference === undefined) {
            throw new ExchangeError (this.id + ' nonce() requires a numeric options["timeDifference"]');
        }
        return this.milliseconds () - timeDifference;
    }

    /**
     * @ignore
     * @description Gate requires unquoted int64 ids that can exceed JavaScript's safe integer range
     */
    gateAmendmentJson (request: Dict): string {
        const orderId = this.safeString (request, 'order_id', '');
        const digits = '0123456789';
        if ((orderId === '') || orderId.startsWith ('0')) {
            throw new InvalidOrder (this.id + ' requires a positive numeric order id');
        }
        for (let i = 0; i < orderId.length; i++) {
            if (digits.indexOf (orderId.slice (i, i + 1)) < 0) {
                throw new InvalidOrder (this.id + ' requires a numeric order id');
            }
        }
        const fields = this.json (this.omit (request, 'order_id'));
        const suffix = (fields === '{}') ? '}' : (',' + fields.slice (1));
        return '{"order_id":' + orderId + suffix;
    }

    override sign (path: string, api: string[] = [], method: string = 'GET', params: Dict = {}): Dict {
        const authentication = api[0]; // public, private
        const type = api[1]; // spot, margin, future, delivery
        let query: Dict = this.omit (params, this.extractParams (path));
        if (!Array.isArray (params) && ('stock' in params)) {
            query = this.omit (query, 'stock');
        }
        let pathImploded: string = '';
        let bodyJson: Str = undefined;
        let signedHeaders: NullableDict = undefined;
        const containsSettle = path.indexOf ('settle') > -1;
        if (containsSettle && (path.endsWith ('batch_cancel_orders') || path.endsWith ('batch_amend_orders'))) { // weird check to prevent $settle in php and converting {settle} to array(settle)
            // special case where we need to extract the settle from the path
            // keep the settlement currency out of the batch body
            const settle = this.safeDict (params, 0);
            pathImploded = this.implodeParams (path, settle as Dict);
            // remove the first element from params
            query = this.arraySlice (params, 1);
        } else if (Array.isArray (params)) {
            // endpoints like createOrders use an array instead of an object
            // so we infer the settle from one of the elements
            // they have to be all the same so relying on the first one is fine
            const first = this.safeDict (params, 0, {});
            pathImploded = this.implodeParams (path, first);
        } else {
            pathImploded = this.implodeParams (path, params);
        }
        let endPart: string = '';
        if (pathImploded !== '') {
            endPart = '/' + pathImploded;
        }
        let entirePath: string = '/' + type + endPart;
        if ((type === 'subAccounts') || (type === 'withdrawals')) {
            entirePath = endPart;
        }
        const baseUrl = this.safeString (this.urls['api'][authentication], type);
        if (baseUrl === undefined) {
            throw new NotSupported (this.id + ' does not have a testnet for the ' + type + ' market type.');
        }
        let timeUnit: Str = undefined;
        if ((type === 'futures') && ((path === '{settle}/trades') || (path === '{settle}/my_trades') || (path === '{settle}/my_trades_timerange'))) {
            timeUnit = this.safeString (query, 'timeUnit');
            if (timeUnit !== undefined) {
                query = this.omit (query, 'timeUnit');
            }
        }
        let url: string = baseUrl + entirePath;
        if (authentication === 'public') {
            if (Object.keys (query).length > 0) {
                url += '?' + this.urlencode (query);
            }
        } else {
            this.checkRequiredCredentials ();
            let queryString = '';
            let rawQueryString = '';
            let requiresURLEncoding = false;
            if (((type === 'futures') || (type === 'delivery')) && method === 'POST') {
                const pathParts = pathImploded.split ('/');
                const secondPart = this.safeString (pathParts, 1, '') as string;
                const isDual = secondPart.indexOf ('dual') >= 0;
                requiresURLEncoding = isDual || (secondPart.indexOf ('positions') >= 0);
            }
            if ((method === 'GET') || (method === 'DELETE') || requiresURLEncoding || (method === 'PATCH')) {
                if (Object.keys (query).length > 0) {
                    // https://github.com/ccxt/ccxt/issues/27663
                    // sort explicitly (true) so the signed order matches the url order in Go,
                    // where map iteration is not ordered (keysort's order is otherwise lost)
                    rawQueryString = this.rawencode (query, true);
                    queryString = this.urlencode (query, true);
                    // https://github.com/ccxt/ccxt/issues/25570
                    if (queryString.indexOf ('currencies=') >= 0 && queryString.indexOf ('%2C') >= 0) {
                        queryString = queryString.replaceAll ('%2C', ',');
                    }
                    url += '?' + queryString;
                }
                if (method === 'PATCH') {
                    bodyJson = this.json (query);
                }
            } else {
                const urlQueryParams = this.safeDict (query, 'query', {});
                if (Object.keys (urlQueryParams).length > 0) {
                    queryString = this.urlencode (urlQueryParams);
                    url += '?' + queryString;
                }
                query = this.omit (query, 'query');
                if (path.endsWith ('batch_amend_orders')) {
                    const amendments: List = this.arraySlice (query, 0);
                    const items: string[] = [];
                    for (let i = 0; i < amendments.length; i++) {
                        items.push (this.gateAmendmentJson (this.safeDict (amendments, i, {})));
                    }
                    bodyJson = '[' + items.join (',') + ']';
                } else if (path.endsWith ('price_orders/amend/{order_id}')) {
                    query['order_id'] = this.safeString (params, 'order_id');
                    bodyJson = this.gateAmendmentJson (query);
                } else {
                    bodyJson = this.json (query);
                }
            }
            const bodyPayload = (bodyJson === undefined) ? '' : bodyJson;
            const bodySignature = this.hash (this.encode (bodyPayload), sha512);
            const nonce = this.nonce ();
            const timestamp = this.parseToInt (nonce / 1000);
            const timestampString = timestamp.toString ();
            const signaturePath = '/api/' + this.version + entirePath;
            const payloadArray = [ method.toUpperCase (), signaturePath, rawQueryString, bodySignature, timestampString ];
            // eslint-disable-next-line quotes
            const payload = payloadArray.join ("\n");
            const signature = this.hmac (this.encode (payload), this.encode (this.secret), sha512);
            signedHeaders = {
                'KEY': this.apiKey,
                'Timestamp': timestampString,
                'SIGN': signature,
                'Content-Type': 'application/json',
            };
        }
        let headersResolved: NullableDict = signedHeaders;
        if (type === 'futures') {
            if (headersResolved === undefined) {
                headersResolved = {};
            }
            headersResolved['X-Gate-Size-Decimal'] = '1';
            if (timeUnit !== undefined) {
                headersResolved['timeUnit'] = timeUnit;
            }
        }
        const bodyResolved: Str = bodyJson;
        return { 'url': url, 'method': method, 'body': bodyResolved, 'headers': headersResolved };
    }

    async modifyMarginHelper (symbol: string, amount: Num, params: Dict = {}): Promise<MarginModification> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ request, query ] = this.prepareRequest (market, undefined, params);
        request['change'] = this.numberToString (amount);
        if (market['swap']) {
            const swapMargin: Dict = await this.privateFuturesPostSettlePositionsContractMargin (this.extend (request, query));
            return this.parseMarginModification (swapMargin, market);
        } else if (market['future']) {
            const futureMargin: Dict = await this.privateDeliveryPostSettlePositionsContractMargin (this.extend (request, query));
            return this.parseMarginModification (futureMargin, market);
        }
        throw new NotSupported (this.id + ' modifyMarginHelper() not support this market type');
    }

    override parseMarginModification (data: Dict, market: Market = undefined): MarginModification {
        //
        //     {
        //         "value": "11.9257",
        //         "leverage": "5",
        //         "mode": "single",
        //         "realised_point": "0",
        //         "contract": "ETH_USDT",
        //         "entry_price": "1203.45",
        //         "mark_price": "1192.57",
        //         "history_point": "0",
        //         "realised_pnl": "-0.00577656",
        //         "close_order": null,
        //         "size": "1",
        //         "cross_leverage_limit": "0",
        //         "pending_orders": "0",
        //         "adl_ranking": "5",
        //         "maintenance_rate": "0.005",
        //         "unrealised_pnl": "-0.1088",
        //         "user": "1486602",
        //         "leverage_max": "100",
        //         "history_pnl": "0",
        //         "risk_limit": "1000000",
        //         "margin": "5.415925875",
        //         "last_close_pnl": "0",
        //         "liq_price": "665.69"
        //     }
        //
        const contract = this.safeString (data, 'contract');
        const marketResolved: Market = this.safeMarket (contract, market, '_', 'contract');
        const total = this.safeNumber (data, 'margin');
        return {
            'info': data,
            'symbol': marketResolved['symbol'],
            'type': undefined,
            'marginMode': 'isolated',
            'amount': undefined,
            'total': total,
            'code': this.safeString (marketResolved, 'quote'),
            'status': 'ok',
            'timestamp': undefined,
            'datetime': undefined,
        };
    }

    /**
     * @method
     * @name gate#reduceMargin
     * @description remove margin from a position
     * @see https://www.gate.com/docs/developers/apiv4/en/#update-position-margin
     * @see https://www.gate.com/docs/developers/apiv4/en/#update-position-margin-2
     * @param {string} symbol unified market symbol
     * @param {float} amount the amount of margin to remove
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=margin-structure}
     */
    override async reduceMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, -amount, params);
    }

    /**
     * @method
     * @name gate#addMargin
     * @description add margin
     * @see https://www.gate.com/docs/developers/apiv4/en/#update-position-margin
     * @see https://www.gate.com/docs/developers/apiv4/en/#update-position-margin-2
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of margin to add
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=margin-structure}
     */
    override async addMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, params);
    }

    /**
     * @method
     * @name gate#fetchOpenInterestHistory
     * @description Retrieves the open interest history of a currency
     * @see https://www.gate.com/docs/developers/apiv4/en/#futures-statistics
     * @param {string} symbol Unified CCXT market symbol
     * @param {string} timeframe "5m", "15m", "30m", "1h", "4h", "1d"
     * @param {int} [since] the time(ms) of the earliest record to retrieve as a unix timestamp
     * @param {int} [limit] default 30
     * @param {object} [params] exchange specific parameters
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object} an open interest structure{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterestHistory (symbol: string, timeframe = '5m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OpenInterest[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchOpenInterestHistory', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic ('fetchOpenInterestHistory', symbol, since, limit, timeframe, paramsPaginate, 100) as OpenInterest[];
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new BadRequest (this.id + ' fetchOpenInterestHistory() supports swap markets only');
        }
        const request: Dict = {
            'contract': market['id'],
            'settle': market['settleId'],
            'interval': this.safeString (this.timeframes, timeframe, timeframe),
        };
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (since !== undefined) {
            request['from'] = this.parseToInt (since / 1000);
        }
        const response = await this.publicFuturesGetSettleContractStats (this.extend (request, paramsPaginate));
        //
        //    [
        //        {
        //            "long_liq_size": "0",
        //            "short_liq_size": "0",
        //            "short_liq_usd": "0",
        //            "lsr_account": "3.2808988764045",
        //            "mark_price": "0.34619",
        //            "top_lsr_size": "0",
        //            "time": "1674057000",
        //            "short_liq_amount": "0",
        //            "long_liq_amount": "0",
        //            "open_interest_usd": "9872386.7775",
        //            "top_lsr_account": "0",
        //            "open_interest": "2851725",
        //            "long_liq_usd": "0",
        //            "lsr_taker": "9.3765153315902"
        //        },
        //        ...
        //    ]
        //
        return this.parseOpenInterestsHistory (response, market, since, limit);
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        //
        //    {
        //        "long_liq_size": "0",
        //        "short_liq_size": "0",
        //        "short_liq_usd": "0",
        //        "lsr_account": "3.2808988764045",
        //        "mark_price": "0.34619",
        //        "top_lsr_size": "0",
        //        "time": "1674057000",
        //        "short_liq_amount": "0",
        //        "long_liq_amount": "0",
        //        "open_interest_usd": "9872386.7775",
        //        "top_lsr_account": "0",
        //        "open_interest": "2851725",
        //        "long_liq_usd": "0",
        //        "lsr_taker": "9.3765153315902"
        //    }
        //
        const timestamp = this.safeTimestamp (interest, 'time');
        return {
            'symbol': this.safeString (market, 'symbol') as string,
            'openInterestAmount': this.safeNumber (interest, 'open_interest'),
            'openInterestValue': this.safeNumber (interest, 'open_interest_usd'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': interest,
        };
    }

    /**
     * @method
     * @name gate#fetchSettlementHistory
     * @description fetches historical settlement records
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-settlement-history
     * @param {string} symbol unified market symbol of the settlement history, required on gate
     * @param {int} [since] timestamp in ms
     * @param {int} [limit] number of records
     * @param {object} [params] exchange specific params
     * @returns {object[]} a list of [settlement history objects]{@link https://docs.ccxt.com/?id=settlement-history-structure}
     */
    async fetchSettlementHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Dict[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchSettlementHistory() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchSettlementHistory', market, params);
        if (type !== 'option') {
            throw new NotSupported (this.id + ' fetchSettlementHistory() supports option markets only');
        }
        const marketId: string = this.safeString (market, 'id', '');
        const optionParts = marketId.split ('-');
        const request: Dict = {
            'underlying': this.safeString (optionParts, 0),
        };
        if (since !== undefined) {
            request['from'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.publicOptionsGetSettlements (this.extend (request, paramsMarketType));
        //
        //     [
        //         {
        //             "time": 1685952000,
        //             "profit": "18.266806892718",
        //             "settle_price": "26826.68068927182",
        //             "fee": "0.040240021034",
        //             "contract": "BTC_USDT-20230605-25000-C",
        //             "strike_price": "25000"
        //         }
        //     ]
        //
        const settlements = this.parseSettlements (response, market);
        const sorted = this.sortBy (settlements, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, symbol, since, limit);
    }

    /**
     * @method
     * @name gate#fetchMySettlementHistory
     * @description fetches historical settlement records of the user
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-personal-settlement-records
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-settlement-records
     * @param {string} symbol unified market symbol of the settlement history
     * @param {int} [since] timestamp in ms
     * @param {int} [limit] number of records
     * @param {object} [params] exchange specific params
     * @returns {object[]} a list of [settlement history objects]
     */
    async fetchMySettlementHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Dict[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const symbolResolved: Str = (market !== undefined) ? market['symbol'] : undefined;
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchMySettlementHistory', market, params);
        const isOption = type === 'option';
        const isFuture = type === 'future';
        if (!isOption && !isFuture) {
            throw new NotSupported (this.id + ' fetchMySettlementHistory() supports option and future markets only');
        }
        const [ request, query ] = this.prepareRequest (market, type, paramsMarketType);
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (isOption) {
            if (since !== undefined) {
                request['from'] = since;
            }
            if (market === undefined) {
                const underlying = this.safeString (paramsMarketType, 'underlying');
                if (underlying === undefined) {
                    throw new ArgumentsRequired (this.id + ' fetchMySettlementHistory() requires a symbol argument or an underlying parameter in params');
                }
            } else {
                const marketId: string = this.safeString (market, 'id', '');
                const optionParts = marketId.split ('-');
                request['underlying'] = this.safeString (optionParts, 0);
            }
        }
        const requestParams: Dict = isFuture ? query : paramsMarketType;
        const queryParams = this.extend (request, requestParams);
        if (isFuture) {
            //
            //     [
            //         {
            //             "time": 1548654951,
            //             "contract": "BTC_USDT",
            //             "size": 600,
            //             "leverage": "25",
            //             "margin": "0.006705256878",
            //             "entry_price": "3536.123",
            //             "settle_price": "3421.54",
            //             "profit": "-6.87498",
            //             "fee": "0.03079386"
            //         }
            //     ]
            //
            const delivery: Dict = await this.privateDeliveryGetSettleSettlements (queryParams);
            const deliveryResult = this.safeDict (delivery, 'result', {});
            const deliveryRows: Dict[] = this.safeList (deliveryResult, 'list', []);
            const deliverySettlements = this.parseSettlements (deliveryRows, market);
            const sortedDelivery = this.sortBy (deliverySettlements, 'timestamp');
            return this.filterBySymbolSinceLimit (sortedDelivery, symbolResolved, since, limit);
        } else {
            //
            //     [
            //         {
            //             "size": -1,
            //             "settle_profit": "0",
            //             "contract": "BTC_USDT-20220624-26000-C",
            //             "strike_price": "26000",
            //             "time": 1656057600,
            //             "settle_price": "20917.461281337048",
            //             "underlying": "BTC_USDT",
            //             "realised_pnl": "-0.00116042",
            //             "fee": "0"
            //         }
            //     ]
            //
            const options: Dict = await this.privateOptionsGetMySettlements (queryParams);
            const optionsResult = this.safeDict (options, 'result', {});
            const optionRows: Dict[] = this.safeList (optionsResult, 'list', []);
            const optionSettlements = this.parseSettlements (optionRows, market);
            const sortedOptions = this.sortBy (optionSettlements, 'timestamp');
            return this.filterBySymbolSinceLimit (sortedOptions, symbolResolved, since, limit);
        }
    }

    parseSettlement (settlement: Dict, market: Market = undefined): Dict {
        //
        // fetchSettlementHistory
        //
        //     {
        //         "time": 1685952000,
        //         "profit": "18.266806892718",
        //         "settle_price": "26826.68068927182",
        //         "fee": "0.040240021034",
        //         "contract": "BTC_USDT-20230605-25000-C",
        //         "strike_price": "25000"
        //     }
        //
        // fetchMySettlementHistory option
        //
        //     {
        //         "size": -1,
        //         "settle_profit": "0",
        //         "contract": "BTC_USDT-20220624-26000-C",
        //         "strike_price": "26000",
        //         "time": 1656057600,
        //         "settle_price": "20917.461281337048",
        //         "underlying": "BTC_USDT",
        //         "realised_pnl": "-0.00116042",
        //         "fee": "0"
        //     }
        //
        // fetchMySettlementHistory future
        //     {
        //         "time": 1548654951,
        //         "contract": "BTC_USDT",
        //         "size": 600,
        //         "leverage": "25",
        //         "margin": "0.006705256878",
        //         "entry_price": "3536.123",
        //         "settle_price": "3421.54",
        //         "profit": "-6.87498",
        //         "fee": "0.03079386"
        //     }
        //
        const timestamp = this.safeTimestamp (settlement, 'time');
        const marketId = this.safeString (settlement, 'contract');
        return {
            'info': settlement,
            'symbol': this.safeSymbol (marketId, market),
            'price': this.safeNumber (settlement, 'settle_price'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        };
    }

    parseSettlements (settlements: Dict[], market: Market = undefined): Dict[] {
        //
        // fetchSettlementHistory
        //
        //     [
        //         {
        //             "time": 1685952000,
        //             "profit": "18.266806892718",
        //             "settle_price": "26826.68068927182",
        //             "fee": "0.040240021034",
        //             "contract": "BTC_USDT-20230605-25000-C",
        //             "strike_price": "25000"
        //         }
        //     ]
        //
        // fetchMySettlementHistory
        //
        //     [
        //         {
        //             "size": -1,
        //             "settle_profit": "0",
        //             "contract": "BTC_USDT-20220624-26000-C",
        //             "strike_price": "26000",
        //             "time": 1656057600,
        //             "settle_price": "20917.461281337048",
        //             "underlying": "BTC_USDT",
        //             "realised_pnl": "-0.00116042",
        //             "fee": "0"
        //         }
        //     ]
        //
        const result: Dict[] = [];
        for (let i = 0; i < settlements.length; i++) {
            const settlementRow: Dict = this.extend ({}, settlements[i]);
            result.push (this.parseSettlement (settlementRow, market));
        }
        return result;
    }

    /**
     * @method
     * @name gate#fetchLedger
     * @description fetch the history of changes, actions done by the user or operations that altered the balance of the user
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-spot-account-transaction-history
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-margin-account-balance-change-history
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-futures-account-change-history-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-account-change-history
     * @param {string} [code] unified currency code
     * @param {int} [since] timestamp in ms of the earliest ledger entry
     * @param {int} [limit] max number of ledger entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] end time in ms
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
     * @returns {object} a [ledger structure]{@link https://docs.ccxt.com/?id=ledger-entry-structure}
     */
    override async fetchLedger (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<LedgerEntry[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ paginate, paramsPaginate ] = this.handleOptionBoolAndParams (params, 'fetchLedger', 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDynamic ('fetchLedger', code, since, limit, paramsPaginate) as LedgerEntry[];
        }
        let currency: Currency = undefined;
        const request: Dict = {};
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchLedger', undefined, paramsPaginate);
        if ((type === 'spot') || (type === 'margin')) {
            if (code !== undefined) {
                currency = this.currency (code);
                request['currency'] = currency['id']; // todo: currencies have network-junctions
            }
        }
        if ((type === 'swap') || (type === 'future')) {
            let defaultSettle: Str = 'btc';
            if (type === 'swap') {
                defaultSettle = 'usdt';
            }
            const settle = this.safeStringLower (paramsMarketType, 'settle', defaultSettle);
            request['settle'] = settle;
        }
        const isContract = (type === 'swap') || (type === 'future');
        let paramsSettle = paramsMarketType;
        if (isContract) {
            paramsSettle = this.omit (paramsMarketType, 'settle');
        }
        if (since !== undefined) {
            request['from'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('to', request, paramsSettle);
        //
        // spot
        //
        //     [
        //         {
        //             "id": "123456",
        //             "time": 1547633726123,
        //             "currency": "BTC",
        //             "change": "1.03",
        //             "balance": "4.59316525194",
        //             "type": "margin_in"
        //         }
        //     ]
        //
        // margin
        //
        //     [
        //         {
        //             "id": "123456",
        //             "time": "1547633726",
        //             "time_ms": 1547633726123,
        //             "currency": "BTC",
        //             "currency_pair": "BTC_USDT",
        //             "change": "1.03",
        //             "balance": "4.59316525194"
        //         }
        //     ]
        //
        // swap and future
        //
        //     [
        //         {
        //             "time": 1682294400.123456,
        //             "change": "0.000010152188",
        //             "balance": "4.59316525194",
        //             "text": "ETH_USD:6086261",
        //             "type": "fee"
        //         }
        //     ]
        //
        // option
        //
        //     [
        //         {
        //             "time": 1685594770,
        //             "change": "3.33",
        //             "balance": "29.87911771",
        //             "text": "BTC_USDT-20230602-26500-C:2611026125",
        //             "type": "prem"
        //         }
        //     ]
        //
        if (type === 'spot') {
            return this.parseLedger (await this.privateSpotGetAccountBook (this.extend (requestUntil, paramsUntil)), currency, since, limit);
        } else if (type === 'margin') {
            return this.parseLedger (await this.privateMarginGetAccountBook (this.extend (requestUntil, paramsUntil)), currency, since, limit);
        } else if (type === 'swap') {
            return this.parseLedger (await this.privateFuturesGetSettleAccountBook (this.extend (requestUntil, paramsUntil)), currency, since, limit);
        } else if (type === 'future') {
            return this.parseLedger (await this.privateDeliveryGetSettleAccountBook (this.extend (requestUntil, paramsUntil)), currency, since, limit);
        } else if (type === 'option') {
            return this.parseLedger (await this.privateOptionsGetAccountBook (this.extend (requestUntil, paramsUntil)), currency, since, limit);
        }
        return this.parseLedger (undefined, currency, since, limit);
    }

    override parseLedgerEntry (item: Dict, currency: Currency = undefined): LedgerEntry {
        //
        // spot
        //
        //     {
        //         "id": "123456",
        //         "time": 1547633726123,
        //         "currency": "BTC",
        //         "change": "1.03",
        //         "balance": "4.59316525194",
        //         "type": "margin_in"
        //     }
        //
        // margin
        //
        //     {
        //         "id": "123456",
        //         "time": "1547633726",
        //         "time_ms": 1547633726123,
        //         "currency": "BTC",
        //         "currency_pair": "BTC_USDT",
        //         "change": "1.03",
        //         "balance": "4.59316525194"
        //     }
        //
        // swap and future
        //
        //     {
        //         "time": 1682294400.123456,
        //         "change": "0.000010152188",
        //         "balance": "4.59316525194",
        //         "text": "ETH_USD:6086261",
        //         "type": "fee"
        //     }
        //
        // option
        //
        //     {
        //         "time": 1685594770,
        //         "change": "3.33",
        //         "balance": "29.87911771",
        //         "text": "BTC_USDT-20230602-26500-C:2611026125",
        //         "type": "prem"
        //     }
        //
        let direction: Str = undefined;
        let amount = this.safeString (item, 'change');
        if (Precise.stringLt (amount, '0')) {
            direction = 'out';
            amount = Precise.stringAbs (amount);
        } else {
            direction = 'in';
        }
        const currencyId = this.safeString (item, 'currency');
        const currencyResolved: Currency = this.safeCurrency (currencyId, currency);
        const type = this.safeString (item, 'type');
        const rawTimestamp: string = this.safeString (item, 'time', '');
        const rawTimestampLength = rawTimestamp.length;
        let timestamp: Int = undefined;
        if (rawTimestampLength > 10) {
            timestamp = this.safeInteger (item, 'time');
        } else {
            timestamp = this.safeTimestamp (item, 'time');
        }
        const balanceString = this.safeString (item, 'balance');
        const changeString = this.safeString (item, 'change');
        const before = this.parseNumber (Precise.stringSub (balanceString, changeString));
        return this.safeLedgerEntry ({
            'info': item,
            'id': this.safeString (item, 'id'),
            'direction': direction,
            'account': undefined,
            'referenceAccount': undefined,
            'referenceId': undefined,
            'type': this.parseLedgerEntryType (type),
            'currency': this.safeCurrencyCode (currencyId, currencyResolved),
            'amount': this.parseNumber (amount),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'before': before,
            'after': this.safeNumber (item, 'balance'),
            'status': undefined,
            'fee': undefined,
        }, currencyResolved) as LedgerEntry;
    }

    parseLedgerEntryType (type: Str): Str {
        const ledgerType: Dict = {
            'deposit': 'deposit',
            'withdraw': 'withdrawal',
            'sub_account_transfer': 'transfer',
            'margin_in': 'transfer',
            'margin_out': 'transfer',
            'margin_funding_in': 'transfer',
            'margin_funding_out': 'transfer',
            'cross_margin_in': 'transfer',
            'cross_margin_out': 'transfer',
            'copy_trading_in': 'transfer',
            'copy_trading_out': 'transfer',
            'quant_in': 'transfer',
            'quant_out': 'transfer',
            'futures_in': 'transfer',
            'futures_out': 'transfer',
            'delivery_in': 'transfer',
            'delivery_out': 'transfer',
            'new_order': 'trade',
            'order_fill': 'trade',
            'referral_fee': 'rebate',
            'order_fee': 'fee',
            'interest': 'interest',
            'lend': 'loan',
            'redeem': 'loan',
            'profit': 'interest',
            'flash_swap_buy': 'trade',
            'flash_swap_sell': 'trade',
            'unknown': 'unknown',
            'set': 'settlement',
            'prem': 'trade',
            'point_refr': 'rebate',
            'point_fee': 'fee',
            'point_dnw': 'deposit/withdraw',
            'fund': 'fee',
            'refr': 'rebate',
            'fee': 'fee',
            'pnl': 'trade',
            'dnw': 'deposit/withdraw',
        };
        return this.safeString (ledgerType, (type as string), type);
    }

    /**
     * @method
     * @name gate#setPositionMode
     * @description set dual/hedged mode to true or false for a swap market, make sure all positions are closed and no orders are open before setting dual mode
     * @see https://www.gate.com/docs/developers/apiv4/en/#set-position-mode
     * @param {bool} hedged set to true to enable dual mode
     * @param {string|undefined} symbol if passed, dual mode is set for all markets with the same settle currency
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} params.settle settle currency
     * @returns {object} response from the exchange
     */
    override async setPositionMode (hedged: boolean, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ request, query ] = this.prepareRequest (market, 'swap', params);
        request['dual_mode'] = hedged;
        return await this.privateFuturesPostSettleDualMode (this.extend (request, query));
    }

    /**
     * @method
     * @name gate#fetchUnderlyingAssets
     * @description fetches the market ids of underlying assets for a specific contract market type
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-all-underlying-assets
     * @param {object} [params] exchange specific params
     * @param {string} [params.type] the contract market type, 'option', 'swap' or 'future', the default is 'option'
     * @returns {object[]} a list of [underlying assets]{@link https://docs.ccxt.com/?id=underlying-assets-structure}
     */
    async fetchUnderlyingAssets (params: Dict = {}): Promise<string[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ marketTypeRaw, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchUnderlyingAssets', undefined, params);
        let marketType = marketTypeRaw;
        if ((marketTypeRaw === undefined) || (marketTypeRaw === 'spot')) {
            marketType = 'option';
        }
        if (marketType !== 'option') {
            throw new NotSupported (this.id + ' fetchUnderlyingAssets() supports option markets only');
        }
        const response: List = await this.publicOptionsGetUnderlyings (paramsMarketType);
        //
        //    [
        //        {
        //            "index_time": "1646915796",
        //            "name": "BTC_USDT",
        //            "index_price": "39142.73"
        //        }
        //    ]
        //
        const underlyings: string[] = [];
        for (let i = 0; i < response.length; i++) {
            const name = this.safeString (this.safeDict (response, i, {}), 'name');
            if (name !== undefined) {
                underlyings.push (name);
            }
        }
        return underlyings;
    }

    /**
     * @method
     * @name gate#fetchLiquidations
     * @description retrieves the public liquidations of a trading pair
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-liquidation-order-history
     * @param {string} symbol unified CCXT market symbol
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] exchange specific parameters for the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest liquidation
     * @returns {object} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
     */
    override async fetchLiquidations (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new NotSupported (this.id + ' fetchLiquidations() supports swap markets only');
        }
        const request: Dict = {
            'settle': market['settleId'],
            'contract': market['id'],
        };
        if (since !== undefined) {
            request['from'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const [ requestUntil, paramsUntil ] = this.handleUntilOption ('to', request, params);
        const response = await this.publicFuturesGetSettleLiqOrders (this.extend (requestUntil, paramsUntil));
        //
        //     [
        //         {
        //             "contract": "BTC_USDT",
        //             "left": 0,
        //             "size": -165,
        //             "fill_price": "28070",
        //             "order_price": "28225",
        //             "time": 1696736132
        //         },
        //     ]
        //
        return this.parseLiquidations (this.toArray (response), market, since, limit);
    }

    /**
     * @method
     * @name gate#fetchMyLiquidations
     * @description retrieves the users liquidated positions
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-liquidation-history
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-liquidation-history-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-user-s-liquidation-history-of-specified-underlying
     * @param {string} symbol unified CCXT market symbol
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] exchange specific parameters for the exchange API endpoint
     * @returns {object} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
     */
    override async fetchMyLiquidations (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchMyLiquidations() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'contract': market['id'],
        };
        if ((market['swap']) || (market['future'])) {
            if (limit !== undefined) {
                request['limit'] = limit;
            }
            request['settle'] = market['settleId'];
        } else if (market['option']) {
            const marketId: string = this.safeString (market, 'id', '');
            const optionParts = marketId.split ('-');
            request['underlying'] = this.safeString (optionParts, 0);
        }
        //
        // swap and future
        //
        //     [
        //         {
        //             "time": 1548654951,
        //             "contract": "BTC_USDT",
        //             "size": 600,
        //             "leverage": "25",
        //             "margin": "0.006705256878",
        //             "entry_price": "3536.123",
        //             "liq_price": "3421.54",
        //             "mark_price": "3420.27",
        //             "order_id": 317393847,
        //             "order_price": "3405",
        //             "fill_price": "3424",
        //             "left": 0
        //         }
        //     ]
        //
        // option
        //
        //     [
        //         {
        //             "time": 1631764800,
        //             "pnl": "-42914.291",
        //             "settle_size": "-10001",
        //             "side": "short",
        //             "contract": "BTC_USDT-20210916-5000-C",
        //             "text": "settled"
        //         }
        //     ]
        //
        if (market['swap']) {
            const swapLiquidations: List = await this.privateFuturesGetSettleLiquidates (this.extend (request, params));
            return this.parseLiquidations (this.toArray (swapLiquidations), market, since, limit);
        } else if (market['future']) {
            const futureLiquidations: List = await this.privateDeliveryGetSettleLiquidates (this.extend (request, params));
            return this.parseLiquidations (this.toArray (futureLiquidations), market, since, limit);
        } else if (market['option']) {
            const optionLiquidations: List = await this.privateOptionsGetPositionClose (this.extend (request, params));
            return this.parseLiquidations (this.toArray (optionLiquidations), market, since, limit);
        }
        throw new NotSupported (this.id + ' fetchMyLiquidations() does not support ' + market['type'] + ' orders');
    }

    override parseLiquidation (liquidation: Dict | List, market: Market = undefined): Liquidation {
        //
        // fetchLiquidations
        //
        //     {
        //         "contract": "BTC_USDT",
        //         "left": 0,
        //         "size": -165,
        //         "fill_price": "28070",
        //         "order_price": "28225",
        //         "time": 1696736132
        //     }
        //
        // swap and future: fetchMyLiquidations
        //
        //     {
        //         "time": 1548654951,
        //         "contract": "BTC_USDT",
        //         "size": 600,
        //         "leverage": "25",
        //         "margin": "0.006705256878",
        //         "entry_price": "3536.123",
        //         "liq_price": "3421.54",
        //         "mark_price": "3420.27",
        //         "order_id": 317393847,
        //         "order_price": "3405",
        //         "fill_price": "3424",
        //         "left": 0
        //     }
        //
        // option: fetchMyLiquidations
        //
        //     {
        //         "time": 1631764800,
        //         "pnl": "-42914.291",
        //         "settle_size": "-10001",
        //         "side": "short",
        //         "contract": "BTC_USDT-20210916-5000-C",
        //         "text": "settled"
        //     }
        //
        const marketId = this.safeString (liquidation, 'contract');
        const timestamp = this.safeTimestamp (liquidation, 'time');
        const size = this.safeString2 (liquidation, 'size', 'settle_size');
        const left = this.safeString (liquidation, 'left', '0');
        const contractsString = Precise.stringAbs (Precise.stringSub (size, left));
        const contractSizeString = this.safeString (market, 'contractSize');
        const priceString = this.safeString2 (liquidation, 'liq_price', 'fill_price');
        const baseValueString = Precise.stringMul (contractsString, contractSizeString);
        let quoteValueString = this.safeString (liquidation, 'pnl');
        if (quoteValueString === undefined) {
            quoteValueString = Precise.stringMul (baseValueString, priceString);
        }
        // --- derive side ---
        // gate reports the liquidated position (size > 0 or 'long' is a long position), the unified side
        // is the side of the liquidation order: a long is closed by a sell, a short by a buy
        // 1) options payload has explicit 'side': 'long' | 'short'
        const optPos = this.safeStringLower (liquidation, 'side');
        let side: Str = undefined;
        if (optPos === 'long') {
            side = 'sell';
        } else if (optPos === 'short') {
            side = 'buy';
        } else {
            if (size !== undefined) { // 2) futures/perpetual (and fallback for options): infer from size
                if (Precise.stringGt (size, '0')) {
                    side = 'sell';
                } else if (Precise.stringLt (size, '0')) {
                    side = 'buy';
                }
            }
        }
        return this.safeLiquidation ({
            'info': liquidation,
            'symbol': this.safeSymbol (marketId, market),
            'contracts': this.parseNumber (contractsString),
            'contractSize': this.parseNumber (contractSizeString),
            'price': this.parseNumber (priceString),
            'side': side,
            'baseValue': this.parseNumber (baseValueString),
            'quoteValue': this.parseNumber (Precise.stringAbs (quoteValueString)),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        });
    }

    /**
     * @method
     * @name gate#fetchGreeks
     * @description fetches an option contracts greeks, financial metrics used to measure the factors that affect the price of an options contract
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-options-market-ticker-information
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
            'underlying': this.safeString (market['info'], 'underlying'),
        };
        const response: List = await this.publicOptionsGetTickers (this.extend (request, params));
        //
        //     [
        //         {
        //             "vega": "1.78992",
        //             "leverage": "6.2096777055417",
        //             "ask_iv": "0.6245",
        //             "delta": "-0.69397",
        //             "last_price": "0",
        //             "theta": "-2.5723",
        //             "bid1_price": "222.9",
        //             "mark_iv": "0.5909",
        //             "name": "ETH_USDT-20231201-2300-P",
        //             "bid_iv": "0.5065",
        //             "ask1_price": "243.6",
        //             "mark_price": "236.57",
        //             "position_size": 0,
        //             "bid1_size": 368,
        //             "ask1_size": -335,
        //             "gamma": "0.00116"
        //         },
        //     ]
        //
        const marketId = market['id'];
        for (let i = 0; i < response.length; i++) {
            const entry = this.safeDict (response, i, {});
            const entryMarketId = this.safeString (entry, 'name');
            if (entryMarketId === marketId) {
                return this.parseGreeks (entry, market);
            }
        }
        throw new NullResponse (this.id + ' fetchGreeks() could not find greeks for ' + symbol);
    }

    override parseGreeks (greeks: Dict, market: Market = undefined): Greeks {
        //
        //     {
        //         "vega": "1.78992",
        //         "leverage": "6.2096777055417",
        //         "ask_iv": "0.6245",
        //         "delta": "-0.69397",
        //         "last_price": "0",
        //         "theta": "-2.5723",
        //         "bid1_price": "222.9",
        //         "mark_iv": "0.5909",
        //         "name": "ETH_USDT-20231201-2300-P",
        //         "bid_iv": "0.5065",
        //         "ask1_price": "243.6",
        //         "mark_price": "236.57",
        //         "position_size": 0,
        //         "bid1_size": 368,
        //         "ask1_size": -335,
        //         "gamma": "0.00116"
        //     }
        //
        const marketId = this.safeString (greeks, 'name');
        const symbol = this.safeSymbol (marketId, market);
        if (market === undefined) {
            throw new ExchangeError (this.id + ' parseGreeks() could not resolve market');
        }
        return {
            'symbol': symbol,
            'timestamp': undefined,
            'datetime': undefined,
            'delta': this.parseNumber (this.safeNumber (greeks, 'delta')),
            'gamma': this.parseNumber (this.safeNumber (greeks, 'gamma')),
            'theta': this.parseNumber (this.safeNumber (greeks, 'theta')),
            'vega': this.parseNumber (this.safeNumber (greeks, 'vega')),
            'rho': undefined,
            'bidSize': this.parseNumber (this.safeNumber (greeks, 'bid1_size')),
            'askSize': this.parseNumber (this.safeNumber (greeks, 'ask1_size')),
            'bidImpliedVolatility': this.parseNumber (this.safeNumber (greeks, 'bid_iv')),
            'askImpliedVolatility': this.parseNumber (this.safeNumber (greeks, 'ask_iv')),
            'markImpliedVolatility': this.parseNumber (this.safeNumber (greeks, 'mark_iv')),
            'bidPrice': this.parseNumber (this.safeNumber (greeks, 'bid1_price')),
            'askPrice': this.parseNumber (this.safeNumber (greeks, 'ask1_price')),
            'markPrice': this.parseNumber (this.safeNumber (greeks, 'mark_price')),
            'lastPrice': this.parseNumber (this.safeNumber (greeks, 'last_price')),
            'underlyingPrice': this.parseNumber (this.safeString (market['info'], 'underlying_price')),
            'info': greeks,
        };
    }

    /**
     * @method
     * @name gate#closePosition
     * @description closes open positions for a market
     * @see https://www.gate.com/docs/developers/apiv4/en/#place-futures-order
     * @see https://www.gate.com/docs/developers/apiv4/en/#place-futures-order-2
     * @see https://www.gate.com/docs/developers/apiv4/en/#create-an-options-order
     * @param {string} symbol Unified CCXT market symbol
     * @param {string} side 'buy' or 'sell'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} [A list of position structures]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async closePosition (symbol: string, side: Str = undefined, params: Dict = {}): Promise<Order> {
        const request: Dict = {
            'close': true,
        };
        const paramsExtended: Dict = this.extend (request, params);
        // side is not used but needs to be present, otherwise crashes in php
        const sideResolved: OrderSide = (side === undefined) ? '' : side;
        return await this.createOrder (symbol, 'market', sideResolved, 0, undefined, paramsExtended);
    }

    /**
     * @method
     * @name gate#fetchLeverage
     * @description fetch the set leverage for a market
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-unified-account-information
     * @see https://www.gate.com/docs/developers/apiv4/en/#get-lending-market-details
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.unified] default false, set to true for fetching the unified accounts leverage
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    override async fetchLeverage (symbol: string, params: Dict = {}): Promise<Leverage> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            // unified account does not require a symbol
            market = this.market (symbol);
        }
        const request: Dict = {};
        const isUnified = this.safeBool (params, 'unified', false);
        const paramsOmitted: Dict = this.omit (params, 'unified');
        if (this.safeBool (market, 'spot', false)) {
            request['currency_pair'] = this.safeString (market, 'id');
            if (isUnified) {
                const unifiedPair: Dict = await this.publicMarginGetUniCurrencyPairsCurrencyPair (this.extend (request, paramsOmitted));
                //
                //     {
                //         "currency_pair": "BTC_USDT",
                //         "base_min_borrow_amount": "0.0001",
                //         "quote_min_borrow_amount": "1",
                //         "leverage": "10"
                //     }
                //
                return this.parseLeverage (unifiedPair, market);
            } else {
                const marginPair: Dict = await this.publicMarginGetCurrencyPairsCurrencyPair (this.extend (request, paramsOmitted)); // deprecated
                //
                //     {
                //         "id": "BTC_USDT",
                //         "base": "BTC",
                //         "quote": "USDT",
                //         "leverage": 10,
                //         "min_base_amount": "0.0001",
                //         "min_quote_amount": "1",
                //         "max_quote_amount": "40000000",
                //         "status": 1
                //     }
                //
                return this.parseLeverage (marginPair, market);
            }
        } else if (isUnified) {
            const unifiedAccount: Dict = await this.privateUnifiedGetAccounts (this.extend (request, paramsOmitted));
            //
            //     {
            //         "user_id": 10001,
            //         "locked": false,
            //         "balances": {
            //             "ETH": {
            //                 "available": "0",
            //                 "freeze": "0",
            //                 "borrowed": "0.075393666654",
            //                 "negative_liab": "0",
            //                 "futures_pos_liab": "0",
            //                 "equity": "1016.1",
            //                 "total_freeze": "0",
            //                 "total_liab": "0"
            //             },
            //             "POINT": {
            //                 "available": "9999999999.017023138734",
            //                 "freeze": "0",
            //                 "borrowed": "0",
            //                 "negative_liab": "0",
            //                 "futures_pos_liab": "0",
            //                 "equity": "12016.1",
            //                 "total_freeze": "0",
            //                 "total_liab": "0"
            //             },
            //             "USDT": {
            //                 "available": "0.00000062023",
            //                 "freeze": "0",
            //                 "borrowed": "0",
            //                 "negative_liab": "0",
            //                 "futures_pos_liab": "0",
            //                 "equity": "16.1",
            //                 "total_freeze": "0",
            //                 "total_liab": "0"
            //             }
            //         },
            //         "total": "230.94621713",
            //         "borrowed": "161.66395521",
            //         "total_initial_margin": "1025.0524665088",
            //         "total_margin_balance": "3382495.944473949183",
            //         "total_maintenance_margin": "205.01049330176",
            //         "total_initial_margin_rate": "3299.827135672679",
            //         "total_maintenance_margin_rate": "16499.135678363399",
            //         "total_available_margin": "3381470.892007440383",
            //         "unified_account_total": "3381470.892007440383",
            //         "unified_account_total_liab": "0",
            //         "unified_account_total_equity": "100016.1",
            //         "leverage": "2"
            //     }
            //
            return this.parseLeverage (unifiedAccount, market);
        }
        throw new NotSupported (this.id + ' fetchLeverage() does not support ' + this.safeString (market, 'type', '') + ' markets');
    }

    /**
     * @method
     * @name gate#fetchLeverages
     * @description fetch the set leverage for all leverage markets, only spot margin is supported on gate
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-lending-markets
     * @param {string[]} symbols a list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.unified] default false, set to true for fetching unified account leverages
     * @returns {object} a list of [leverage structures]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    override async fetchLeverages (symbols: Strings = undefined, params: Dict = {}): Promise<Leverages> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const isUnified = this.safeBool (params, 'unified', false);
        const paramsOmitted: Dict = this.omit (params, 'unified');
        if (isUnified) {
            const unifiedPairs: List = await this.publicMarginGetUniCurrencyPairs (paramsOmitted);
            //
            //     [
            //         {
            //             "currency_pair": "1INCH_USDT",
            //             "base_min_borrow_amount": "8",
            //             "quote_min_borrow_amount": "1",
            //             "leverage": "3"
            //         },
            //     ]
            //
            return this.parseLeverages (this.toArray (unifiedPairs), symbolsNormalized, 'currency_pair', 'spot');
        } else {
            const marginPairs: List = await this.publicMarginGetCurrencyPairs (paramsOmitted); // deprecated
            //
            //     [
            //         {
            //             "id": "1CAT_USDT",
            //             "base": "1CAT",
            //             "quote": "USDT",
            //             "leverage": 3,
            //             "min_base_amount": "71",
            //             "min_quote_amount": "1",
            //             "max_quote_amount": "10000",
            //             "status": 1
            //         },
            //     ]
            //
            return this.parseLeverages (this.toArray (marginPairs), symbolsNormalized, 'id', 'spot');
        }
    }

    override parseLeverage (leverage: Dict, market: Market = undefined): Leverage {
        const marketId = this.safeString2 (leverage, 'currency_pair', 'id');
        const leverageValue = this.safeInteger (leverage, 'leverage');
        return {
            'info': leverage,
            'symbol': this.safeSymbol (marketId, market, '_', 'spot'),
            'marginMode': undefined,
            'longLeverage': leverageValue,
            'shortLeverage': leverageValue,
        } as Leverage;
    }

    /**
     * @method
     * @name gate#fetchOption
     * @description fetches option data that is commonly found in an option chain
     * @see https://www.gate.com/docs/developers/apiv4/en/#query-specified-contract-details
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [option chain structure]{@link https://docs.ccxt.com/?id=option-chain-structure}
     */
    override async fetchOption (symbol: string, params: Dict = {}): Promise<Option> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request: Dict = {
            'contract': market['id'],
        };
        const response = await this.publicOptionsGetContractsContract (this.extend (request, params));
        //
        //     {
        //         "is_active": true,
        //         "mark_price_round": "0.01",
        //         "settle_fee_rate": "0.00015",
        //         "bid1_size": 30,
        //         "taker_fee_rate": "0.0003",
        //         "price_limit_fee_rate": "0.1",
        //         "order_price_round": "0.1",
        //         "tag": "month",
        //         "ref_rebate_rate": "0",
        //         "name": "ETH_USDT-20240628-4500-C",
        //         "strike_price": "4500",
        //         "ask1_price": "280.5",
        //         "ref_discount_rate": "0",
        //         "order_price_deviate": "0.2",
        //         "ask1_size": -19,
        //         "mark_price_down": "155.45",
        //         "orderbook_id": 11724695,
        //         "is_call": true,
        //         "last_price": "188.7",
        //         "mark_price": "274.26",
        //         "underlying": "ETH_USDT",
        //         "create_time": 1688024882,
        //         "settle_limit_fee_rate": "0.1",
        //         "orders_limit": 10,
        //         "mark_price_up": "403.83",
        //         "position_size": 80,
        //         "order_size_max": 10000,
        //         "position_limit": 100000,
        //         "multiplier": "0.01",
        //         "order_size_min": 1,
        //         "trade_size": 229,
        //         "underlying_price": "3326.6",
        //         "maker_fee_rate": "0.0003",
        //         "expiration_time": 1719561600,
        //         "trade_id": 15,
        //         "bid1_price": "269.3"
        //     }
        //
        return this.parseOption (response, undefined, market);
    }

    /**
     * @method
     * @name gate#fetchOptionChain
     * @description fetches data for an underlying asset that is commonly found in an option chain
     * @see https://www.gate.com/docs/developers/apiv4/en/#list-all-contracts-for-specified-underlying-and-expiration-date
     * @param {string} code base currency to fetch an option chain for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.underlying] the underlying asset, can be obtained from fetchUnderlyingAssets ()
     * @param {int} [params.expiration] unix timestamp of the expiration time
     * @returns {object} a list of [option chain structures]{@link https://docs.ccxt.com/?id=option-chain-structure}
     */
    override async fetchOptionChain (code: string, params: Dict = {}): Promise<OptionChain> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'underlying': currency['code'] + '_USDT', // todo: currency['id'].toUpperCase () &  network junctions
        };
        const response = await this.publicOptionsGetContracts (this.extend (request, params));
        //
        //     [
        //         {
        //             "is_active": true,
        //             "mark_price_round": "0.1",
        //             "settle_fee_rate": "0.00015",
        //             "bid1_size": 434,
        //             "taker_fee_rate": "0.0003",
        //             "price_limit_fee_rate": "0.1",
        //             "order_price_round": "1",
        //             "tag": "day",
        //             "ref_rebate_rate": "0",
        //             "name": "BTC_USDT-20240324-63500-P",
        //             "strike_price": "63500",
        //             "ask1_price": "387",
        //             "ref_discount_rate": "0",
        //             "order_price_deviate": "0.15",
        //             "ask1_size": -454,
        //             "mark_price_down": "124.3",
        //             "orderbook_id": 29600,
        //             "is_call": false,
        //             "last_price": "0",
        //             "mark_price": "366.6",
        //             "underlying": "BTC_USDT",
        //             "create_time": 1711118829,
        //             "settle_limit_fee_rate": "0.1",
        //             "orders_limit": 10,
        //             "mark_price_up": "630",
        //             "position_size": 0,
        //             "order_size_max": 10000,
        //             "position_limit": 10000,
        //             "multiplier": "0.01",
        //             "order_size_min": 1,
        //             "trade_size": 0,
        //             "underlying_price": "64084.65",
        //             "maker_fee_rate": "0.0003",
        //             "expiration_time": 1711267200,
        //             "trade_id": 0,
        //             "bid1_price": "307"
        //         },
        //     ]
        //
        return this.parseOptionChain (this.toArray (response), undefined, 'name');
    }

    override parseOption (chain: Dict, currency: Currency = undefined, market: Market = undefined): Option {
        //
        //     {
        //         "is_active": true,
        //         "mark_price_round": "0.1",
        //         "settle_fee_rate": "0.00015",
        //         "bid1_size": 434,
        //         "taker_fee_rate": "0.0003",
        //         "price_limit_fee_rate": "0.1",
        //         "order_price_round": "1",
        //         "tag": "day",
        //         "ref_rebate_rate": "0",
        //         "name": "BTC_USDT-20240324-63500-P",
        //         "strike_price": "63500",
        //         "ask1_price": "387",
        //         "ref_discount_rate": "0",
        //         "order_price_deviate": "0.15",
        //         "ask1_size": -454,
        //         "mark_price_down": "124.3",
        //         "orderbook_id": 29600,
        //         "is_call": false,
        //         "last_price": "0",
        //         "mark_price": "366.6",
        //         "underlying": "BTC_USDT",
        //         "create_time": 1711118829,
        //         "settle_limit_fee_rate": "0.1",
        //         "orders_limit": 10,
        //         "mark_price_up": "630",
        //         "position_size": 0,
        //         "order_size_max": 10000,
        //         "position_limit": 10000,
        //         "multiplier": "0.01",
        //         "order_size_min": 1,
        //         "trade_size": 0,
        //         "underlying_price": "64084.65",
        //         "maker_fee_rate": "0.0003",
        //         "expiration_time": 1711267200,
        //         "trade_id": 0,
        //         "bid1_price": "307"
        //     }
        //
        const marketId = this.safeString (chain, 'name');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const timestamp = this.safeTimestamp (chain, 'create_time');
        return {
            'info': chain,
            'currency': undefined,
            'symbol': marketResolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'impliedVolatility': undefined,
            'openInterest': undefined,
            'bidPrice': this.parseNumber (this.safeNumber (chain, 'bid1_price')),
            'askPrice': this.parseNumber (this.safeNumber (chain, 'ask1_price')),
            'midPrice': undefined,
            'markPrice': this.parseNumber (this.safeNumber (chain, 'mark_price')),
            'lastPrice': this.parseNumber (this.safeNumber (chain, 'last_price')),
            'underlyingPrice': this.parseNumber (this.safeNumber (chain, 'underlying_price')),
            'change': undefined,
            'percentage': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
        };
    }

    /**
     * @method
     * @name gate#fetchPositionsHistory
     * @description fetches historical positions
     * @see https://www.gate.com/docs/developers/apiv4/#query-position-close-history
     * @see https://www.gate.com/docs/developers/apiv4/#query-position-close-history-2
     * @param {string[]} symbols unified conract symbols, must all have the same settle currency and the same market type
     * @param {int} [since] the earliest time in ms to fetch positions for
     * @param {int} [limit] the maximum amount of records to fetch, default=1000
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch positions for
     *
     * EXCHANGE SPECIFIC PARAMETERS
     * @param {int} [params.offset] list offset, starting from 0
     * @param {string} [params.side] long or short
     * @param {string} [params.pnl] query profit or loss
     * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositionsHistory (symbols: Strings = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbols !== undefined) {
            const symbolsLength = symbols.length;
            if (symbolsLength === 1) {
                market = this.market (symbols[0]);
            }
        }
        const [ marketType, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchPositionsHistory', market, params, 'swap');
        const until = this.safeInteger (paramsMarketType, 'until');
        const paramsOmitted: Dict = this.omit (paramsMarketType, 'until');
        const [ request, paramsValue ] = this.prepareRequest (market, marketType, paramsOmitted);
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        if (since !== undefined) {
            request['from'] = this.parseToInt (since / 1000);
        }
        if (until !== undefined) {
            request['to'] = this.parseToInt (until / 1000);
        }
        //
        //    [
        //        {
        //            "contract": "SLERF_USDT",
        //            "text": "web",
        //            "long_price": "0.766306",
        //            "pnl": "-23.41702352",
        //            "pnl_pnl": "-22.7187",
        //            "pnl_fee": "-0.06527125",
        //            "pnl_fund": "-0.63305227",
        //            "accum_size": "100",
        //            "time": 1711279263,
        //            "short_price": "0.539119",
        //            "side": "long",
        //            "max_size": "100",
        //            "first_open_time": 1711037985
        //        },
        //        ...
        //    ]
        //
        if (marketType === 'swap') {
            const swapHistory: NullableList = await this.privateFuturesGetSettlePositionClose (this.extend (request, paramsValue));
            const rows: List = (swapHistory === undefined) ? [] : this.toArray (swapHistory);
            return this.parsePositions (rows, symbols, paramsValue);
        } else if (marketType === 'future') {
            const futureHistory: NullableList = await this.privateDeliveryGetSettlePositionClose (this.extend (request, paramsValue));
            const rows: List = (futureHistory === undefined) ? [] : this.toArray (futureHistory);
            return this.parsePositions (rows, symbols, paramsValue);
        }
        throw new NotSupported (this.id + ' fetchPositionsHistory() does not support markets of type ' + marketType);
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined;
        }
        //
        //    {"label": "ORDER_NOT_FOUND", "message": "Order not found"}
        //    {"label": "INVALID_PARAM_VALUE", "message": "invalid argument: status"}
        //    {"label": "INVALID_PARAM_VALUE", "message": "invalid argument: Trigger.rule"}
        //    {"label": "INVALID_PARAM_VALUE", "message": "invalid argument: trigger.expiration invalid range"}
        //    {"label": "INVALID_ARGUMENT", "detail": "invalid size"}
        //    {"user_id":10406147,"id":"id","succeeded":false,"message":"INVALID_PROTOCOL","label":"INVALID_PROTOCOL"}
        //
        const label = this.safeString (response, 'label');
        if ((label !== undefined) && (label !== '')) {
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], label, feedback);
            throw new ExchangeError (feedback);
        }
        return undefined;
    }
}
