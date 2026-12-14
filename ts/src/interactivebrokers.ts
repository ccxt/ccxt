//  ---------------------------------------------------------------------------

import Exchange from './abstract/interactivebrokers.js';
import { ArgumentsRequired, AuthenticationError, BadRequest, ExchangeClosedByUser, ExchangeError, InsufficientFunds, InvalidOrder, InvalidProxySettings, OperationFailed, OrderNotFound, NullResponse } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import { Precise } from './base/Precise.js';
import type { Account, BalanceAccount, Balances, Dict, Dictionary, Endpoint, FeeString, Int, LastPrice, LastPrices, List, Market, Num, NullableDict, OHLCV, OpenInterest, OpenInterests, Order, OrderSide, OrderType, Position, Status, Str, Strings, Ticker, Tickers, Trade, int, Bool } from './base/types.js';
import { rsa } from './base/functions/rsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { sha1 } from '@noble/hashes/legacy.js';

//  ---------------------------------------------------------------------------

/**
 * @class interactivebrokers
 * @augments Exchange
 */
export default class interactivebrokers extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'interactivebrokers',
            'name': 'Interactive Brokers',
            'countries': [ 'US' ],
            'version': 'v1',
            'rateLimit': 120, // the client portal gateway allows ~10 requests per second
            'pro': true,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': true,
                'swap': true,
                'future': true,
                'option': false,
                'addMargin': false,
                'cancelAllOrders': false,
                'cancelOrder': true,
                'cancelOrders': false,
                'createDepositAddress': false,
                'createOrder': true,
                'deposit': false,
                'editOrder': true,
                'fetchAccounts': true,
                'fetchBalance': true,
                'fetchBidsAsks': true,
                'fetchBorrowRateHistory': false,
                'fetchBorrowRates': false,
                'fetchBorrowRatesPerSymbol': false,
                'fetchCanceledAndClosedOrders': true,
                'fetchCanceledOrders': true,
                'fetchClosedOrder': false,
                'fetchClosedOrders': true,
                'fetchCurrencies': false,
                'fetchDeposit': false,
                'fetchDepositAddress': false,
                'fetchDepositAddresses': false,
                'fetchDepositAddressesByNetwork': false,
                'fetchDeposits': false,
                'fetchFundingHistory': false,
                'fetchFundingRate': false,
                'fetchFundingRateHistory': false,
                'fetchFundingRates': false,
                'fetchIndexOHLCV': false,
                'fetchL2OrderBook': false,
                'fetchLastPrices': true,
                'fetchLedger': false,
                'fetchLedgerEntry': false,
                'fetchLeverageTiers': false,
                'fetchMarketLeverageTiers': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': false,
                'fetchMarkPrice': true,
                'fetchMarkPrices': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenInterests': true,
                'fetchOpenOrder': false,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': false,
                'fetchOrderBooks': false,
                'fetchOrders': true,
                'fetchPosition': false,
                'fetchPositions': true,
                'fetchPositionsForSymbol': true,
                'fetchPositionsRisk': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchStatus': true,
                'fetchTickers': true,
                'fetchTime': false,
                'fetchTrades': false,
                'fetchTradingFee': false,
                'fetchTradingFees': false,
                'fetchTradingLimits': false,
                'fetchTransactions': false,
                'fetchTransfers': false,
                'fetchWithdrawal': false,
                'fetchWithdrawals': false,
                'reduceMargin': false,
                'setLeverage': false,
                'setMarginMode': false,
                'setPositionMode': false,
                'signIn': true,
                'transfer': false,
                'withdraw': false,
            },
            'timeframes': {
                '1m': '1min',
                '2m': '2min',
                '3m': '3min',
                '5m': '5min',
                '10m': '10min',
                '15m': '15min',
                '30m': '30min',
                '1h': '1h',
                '2h': '2h',
                '3h': '3h',
                '4h': '4h',
                '8h': '8h',
                '1d': '1d',
                '1w': '1w',
                '1M': '1m',
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/47a035dd-6321-4321-adf5-19a6072e5540',
                'api': {
                    'webapi': 'https://api.ibkr.com/',
                    'private': 'https://api.ibkr.com/v1/api/',
                },
                'www': 'https://www.interactivebrokers.com/',
                'referral': '',
                'doc': [
                    'https://www.interactivebrokers.com/docs/web-api/introduction',
                    'https://ndcdyn.interactivebrokers.com/oauth/?loginType=1&action=OAUTH&clt=0&RL=1&ip2loc=US#/configuration',
                    'https://github.com/Voyz/ibind/blob/master/docs/oauth/oauth_1a.md#enabling_oauth1a',
                ],
                'fees': 'https://www.interactivebrokers.com/en/index.php?f=1590&p=crypto',
            },
            'api': {
                'webapi': {
                    'get': {
                        // 'iserver' endpoints do not work on free-trial accounts
                        'v1/api/iserver/account/pnl/partitioned': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/acesws/:accountId/signatures-and-owners': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/accounts': { 'cost': 1 } as Endpoint<Dict>, // must be called before modifying an order or querying open orders
                        'v1/api/iserver/account/search/:searchPattern': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/summary/balances': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/summary/margins': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/summary/market_value': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/summary': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/summary/available_funds': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/mta': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/alert/:alertId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/alerts': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/currency/pairs': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/exchangerate': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/contract/:conid/info': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/secdef/info': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/trsrv/secdef': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/contract/:conid/info-and-rules': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/trsrv/all-conids': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/iserver/contract/:conid/algos': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/secdef/bond-filters': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/trsrv/futures': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/secdef/search': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/trsrv/stocks': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/secdef/strikes': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/trsrv/secdef/schedule': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/forecast/category/tree': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/forecast/contract/details': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/forecast/contract/rules': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/forecast/contract/schedules': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/forecast/contract/market': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/group': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/accounts': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/presets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/models': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/deliveryoptions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/disclaimer/:typecode': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/settings': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/unreadnumber': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/notifications': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/marketdata/unsubscribeall': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/marketdata/history': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/marketdata/snapshot': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/iserver/account/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/order/status/:orderId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/trades': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/portfolio/:accountId/allocation': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/:accountId/meta': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/:accountId/ledger': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/:accountId/summary': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/:accountId/position/:conid': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/portfolio/:accountId/positions/:pageId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio2/:accountId/positions': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/portfolio/positions/:conid': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/:accountId/combo/positions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/accounts': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/portfolio/subaccounts': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/portfolio/subaccounts2': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/sso/validate': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/scanner/params': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/watchlist': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/watchlists': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/details': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/status': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/login-messages': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/login-messages': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/tasks': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/status': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/kyc': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/client-instructions/:clientInstructionId': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/instructions/:instructionId': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/instruction-sets/:instructionSetId': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/statements/available': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-documents/available': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/trade-confirmations/available': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/enumerations/complex-asset-transfer': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/enumerations/:enumerationType': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/forms': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/participating-banks': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/requests': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/forms/required-forms': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/requests/:requestId/status': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/validations/usernames/:username': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/list': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/lists/ids': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/restriction': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/ids': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/user': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/account': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/restriction-scope': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-vouchers/:requestId/download': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-vouchers/dividends': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-vouchers/active-countries': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-vouchers/years': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-vouchers/:requestId/state': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/echo/https': { 'cost': 1 } as Endpoint<Dict>,
                        // from 1.0
                        'v1/api/md/regsnapshot': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/contract/trading-schedule': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'post': {
                        'v1/api/oauth/request_token': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/oauth/access_token': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/oauth/live_session_token': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/sso-browser-sessions': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/sso-sessions': { 'cost': 1 } as Endpoint<Dict>,
                        'oauth2/api/v1/token': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/dynaccount': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/alert/activate': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/alert': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/contract/rules': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/secdef/search': { 'cost': 1 } as Endpoint<List>,
                        'v1/api/iserver/account/allocation/group': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/group/delete': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/group/single': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/allocation/presets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/fa-preset/get': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/accounts-details': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/invest-divest': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/is-full-master': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/cash-analyzer': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/rebalance/to-existing-targets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/rebalance/to-new-targets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/rebalance/to-specific-targets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/list': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/positions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/summary': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/save': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/fa-preset/save': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:modelCode/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/submit-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/invest-divest-positions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fa/model/tws-invest-divest': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/settings/:typecode': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/deliveryoptions/device': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/marketdata/unsubscribe': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/reply/:replyId': { 'cost': 1 } as Endpoint<Dict | List>, // a list of order entries or reply prompts, a dict on reject
                        'v1/api/iserver/notification': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/order/:orderId': { 'cost': 1 } as Endpoint<Dict | List>, // a list of order entries or reply prompts, a dict on reject
                        'v1/api/iserver/account/:accountId/orders/whatif': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/questions/suppress/reset': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/orders': { 'cost': 1 } as Endpoint<Dict | List>, // a list of order entries or reply prompts, a dict on reject
                        'v1/api/iserver/questions/suppress': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/portfolio/:accountId/positions/invalidate': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/pa/performance': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/pa/allperiods': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/pa/allocation': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/pa/transactions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/scanner/run': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/tickle': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/auth/status': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/auth/ssodh/init': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/watchlist': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/tasks': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/documents': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/instructions/cancel': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/bank-instructions:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/instructions/cancel:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/external-asset-transfers:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v2/external-asset-transfers:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/external-cash-transfers:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/internal-asset-transfers:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/internal-cash-transfers:bulk': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/instructions/query': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/bank-instructions': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/external-cash-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/internal-cash-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/external-asset-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v2/external-asset-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/internal-asset-transfers': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/bank-instructions/query': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/external-cash-transfers/query': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-documents': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/trade-confirmations': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/statements': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/restrictions/verify': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/balances/query': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/tax-vouchers': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/echo/signed-jwt': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/logout': { 'cost': 1 } as Endpoint<Dict>, // todo: if logout needed
                    },
                    'put': {
                        'v1/api/iserver/account/allocation/group': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/disclaimer/:typecode': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/notifications/:notificationId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/deliveryoptions/email': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'v1/api/iserver/account/:accountId/alert/:alertId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/fyi/deliveryoptions/:deviceId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/account/:accountId/order/:orderId': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/api/iserver/watchlist': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'patch': {
                        'gw/api/v1/accounts': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/status': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/accounts/:accountId/tasks': { 'cost': 1 } as Endpoint<Dict>,
                        'gw/api/v1/requests/:requestId/status': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'fees': {
                'trading': {
                    'feeSide': 'get',
                    'tierBased': false,
                    'percentage': true,
                    'taker': this.parseNumber ('0.002'),
                    'maker': this.parseNumber ('0.002'),
                },
            },
            'precisionMode': TICK_SIZE,
            'requiredCredentials': {
                // oauth 1.0a credentials
                'apiKey': false, // access token
                'secret': false, // encrypted access token secret
            },
            'options': {
                'accountId': undefined, // default account used by private methods, filled by fetchAccounts
                'accounts': [],
                // client portal gateway, a self-hosted (e.g. docker) gateway that is already logged in, replaces oauth
                // https://www.interactivebrokers.com/campus/ibkr-api-page/cpapi-v1/#gw-step-one
                // the gateway serves a self-signed certificate, disable its validation with validateServerSsl = false (python async: verify = False)
                'useGateway': false,
                'gatewayUrl': 'https://localhost:5000/',
                'gatewayKeepAlive': true, // POST /tickle in the background every gatewayKeepAliveInterval ms, the session ends after a few idle minutes, set to false to stop the loop (it keeps the js/php event loop running)
                'gatewayKeepAliveInterval': 60000,
                'gatewayAuthCheckInterval': 120000, // ms, re-check iserver/auth/status before private calls at most this often (the keep-alive tickles refresh it too)
                'autoRegainSession': 0, // seconds, when the brokerage session is lost (e.g. taken over by a login with the same username on another device) take it back with POST iserver/auth/ssodh/init (which disconnects the other device) this many seconds later, retried every autoRegainSession seconds until it succeeds, 0 to never take it back, private calls throw AuthenticationError while the session is lost
                'gatewayReauthenticate': true, // on the first sign in of the instance, POST iserver/auth/ssodh/init when the brokerage session is not authenticated, a session lost later is handled by autoRegainSession
                'gatewayReauthenticateRetries': 5, // iserver/auth/status polls after ssodh/init
                'gatewayReauthenticateDelay': 1000,
                'gatewayAuthenticatedTimestamp': undefined, // filled by signIn () and the keep-alive tickles
                'gatewaySessionLostTimestamp': undefined, // filled when the brokerage session is found not authenticated, see autoRegainSession
                'gatewayRegainScheduled': false,
                'gatewaySessionEstablished': false, // set after the first successful sign in, the brokerage session found not authenticated afterwards is handled by autoRegainSession
                'gatewayKeepAliveStarted': false,
                'fetchPortfolioAccounts': {
                    'method': 'privateGetPortfolioAccounts', // or 'privateGetPortfolioSubaccounts'
                },
                // oauth 1.0a
                'realm': 'limited_poa',
                'signaturePemPath': undefined, // private signature key, signs the live session token request
                'encryptionPemPath': undefined, // private encryption key, decrypts the access token secret
                'dhParamPemPath': undefined, // diffie-hellman parameters
                'dhGen': this.convertToBigInt ('2'), // diffie-hellman generator
                'liveSessionToken': undefined, // filled by signIn ()
                'liveSessionTokenExpiration': undefined, // filled by signIn ()
                'accessTokenSecretHex': undefined, // decrypted access token secret, filled by signIn ()
                'liveSessionTokenRefreshMargin': 60000, // re-sign in when the token expires within this many ms
                'signInInitRequest': {
                    'publish': true,
                    'compete': true,
                },
                'serviceAccountsLoaded': false, // iserver/accounts must be called once per session before trading endpoints
                'queryAccountsFirst': {
                    'retries': 3, // re-query iserver/accounts and retry on {"error":"Please query /accounts first"}
                    'retryDelay': 1000,
                },
                'fetchMarkets': {
                    'exchanges': {
                        // STK  = Stocks (ETFs, ADRs, and Mutual Funds)
                        // BOND = Bonds (T-Bills, Municipal/Corporate Bonds)
                        // OPT  = Options FUT= Futures (includes Single Stock Futures, Futures Options)
                        // CASH = Forex (includes currency conversion and leveraged forex)
                        // MRGN = Margin (Only applicable for IB-UK/IB-EU/IB-IE/IB-CE accounts requesting Margin).
                        'STK': [ 'NYSE' ], // "AMEX,NYSE,CBOE,PHLX,CHX,ARCA,ISLAND,ISE,IDEAL,NASDAQQ,REALNYSE,DRCTEDGE,BEX,BATS,NITEECN,EDGEA,CSFBALGO,PSX,BYX,ITG,PDQ,IBKRATS,NYSEFLOOR,CITADEL,NYSEDARK,MIAX,IBDARK,CITADELDP,NASDDARK,IEX,WEDBUSH,SUMMER,WINSLOW,FINRA,LIQITG,UBSDARK,BTIG,VIRTU,JEFF,OPCO,COWEN,DBK,JPMC,EDGX,JANE,NEEDHAM,FRACSHARE,RBCALGO,VIRTUDP,BAYCREST,FOXRIVER,MND,NITEEXST,PEARL,GSDARK,NITERTL,NYSENAT,IEXMID,HRT,FLOWTRADE,HRTDP,JANELP,PEAK6,CTDLZERO,HRTMID,JANEZERO,HRTEXST,IMCLP,LTSE,SOCGENDP,MEMX,INTELCROS,VIRTUBYIN,JUMPTRADE,NITEZERO,TPLUS1,XTXEXST,XTXDP,XTXMID,COWENLP,BARCDP,JUMPLP,OLDMCLP,RBCCMALP,WALLBETH,IBEOS,JONES,GSLP,BLUEOCEAN,USIBSILP,OVERNIGHT,JANEMID,IBATSEOS,HRTZERO,VIRTUALGO,G1XLP,VIRTUMID,GLOBALXLP,CTDLMID,TPLUS0, SMART;AMEX;BATS;BOX;CBOE;CBOE2;EDGX;EMERALD;…2;NASDAQBX;NASDAQOM; OTC,IDEAL,IBFX,UBSFX,JPMCFX,DBKFX,CITIFX,BARCFX,RBSFX,RBCFX,BOAFX,HSBCFX,GSFX,IDEALFX,NOMFX,MSFX,BARC2FX,ETFFX,NATIXISFX,NOM2FX,CSFX,DBK2FX,RBS2FX,UBS2FX,BOA2FX,GS2FX,JPMC2FX,RBC2FX,SCBFX,CITADELFX,KNIGHTFX,HSBC2FX,CBKFX,SCB2FX,CBK2FX,NOM3FX,BNPFX,BNP2FX,VIRTUFX,ANZFX,ANZ2FX,XTXFX,FXSETTLE,TDFX,WFFX,CITI2FX,IBCMSCFX,WF2FX,BNYFX,BNY2FX,PEARL;PHLX;PSE;SAPPHIRE
                        // 'CRYPTO': [ 'PAXOS', 'ZEROHASH', 'ZEROHASHE' ],
                    },
                    'types': [ 'crypto', 'forex', 'swap', 'future', 'cfd', 'stock' ], // 'crypto', 'forex', 'swap', 'future', 'cfd', 'stock', 'bond' (bonds are opt-in)
                    'stockAmountIncrement': '1',
                    'forexAmountIncrement': '1',
                    'cryptoAmountIncrement': '0.00000001',
                    'contractAmountIncrement': '1',
                    'bondAmountIncrement': '1',
                    // bonds are only loaded with 'bond' in types, the issuers are resolved via iserver/secdef/search, US-T = US treasuries (bills, notes, bonds, tips, strips)
                    'bondSymbols': [ 'US-T' ],
                    // narrows the bonds of each issuer, a dict of iserver/secdef/bond-filters columnId -> value, e.g. { '29': 'Notes', '27': '202701' }
                    // 29 = type (Bills, Notes, Bonds, ...), 27 = maturity month (YYYYMM), 28 = issue date (YYYYMMDD), 25 = coupon (4.125, No Coupon)
                    'bondFilters': {},
                    // the coinbase derivatives (COINDERIV) futures symbols are discovered with the market scanner (iserver/scanner/run, location FUT.COINDERIV),
                    // https://investors.interactivebrokers.com/en/index.php?f=26662&hm=us&ex=us&rgt=0&rsk=1&pm=0&rst=101004100808080101
                    // https://www.interactivebrokers.com/en/pricing/commissions-futures.php?region=americas
                    'cryptoSpotSymbols': [ 'BTC', 'ETH', 'LTC', 'BCH', 'SOL', 'XRP', 'ADA', 'DOGE', 'AVAX', 'LINK' ], // resolved via iserver/secdef/search
                    'cryptoCoinbasePerpSymbols': {
                        // the -NANO / -MICRO suffix follows the IBKR contract name ("nano Bitcoin ...", "Micro ..."), the multiplier is the contract size
                        // perp style futures (nominal 2030-12-20 expiry)
                        'BIP': 'BTC', // nano Bitcoin BTC Perpetual Futures, 0.01 BTC
                        'ETP': 'ETH', // nano Ether ETH Perpetual Futures, 0.1 ETH
                        'SLP': 'SOL', // Nano Solana Perp Style Futures, 5 SOL
                        'XPP': 'XRP', // Nano XRP Perp Style Futures, 500 XRP
                        'ADP': 'ADA', // Cardano Perp Style Futures, 1000 ADA
                        'AVP': 'AVAX', // Avalanche Perp Style Futures, 10 AVAX
                        'BCP': 'BCH', // Bitcoin Cash Perp Style Futures, 1 BCH
                        'DOP': 'DOGE', // Dogecoin Perp Style Futures, 5000 DOGE
                        'ENA': 'ENA', // Ethena Perp Style Futures, 5000 ENA
                        'HEP': 'HBAR', // Hedera Perp Style Futures, 5000 HBAR
                        'HYP': 'HYPE', // Hype Perp Style Futures, 10 HYPE
                        'LCP': 'LTC', // Litecoin Perp Style Futures, 5 LTC
                        'LNP': 'LINK', // Chainlink Perp Style Futures, 50 LINK
                        'NER': 'NEAR', // Near Protocol Index, 500 NEAR
                        'OND': 'ONDO', // OND Perp Style Futures, 1000 ONDO
                        'PEP': '1000PEPE', // 1k Pepe Perp Style Futures, 100000 x 1000 PEPE
                        'POP': 'DOT', // Polkadot Perp Style Futures, 100 DOT
                        'SHP': '1000SHIB', // 1K Shib Perp Style Futures, 10000 x 1000 SHIB
                        'SUP': 'SUI', // SUI Perp Style Futures, 500 SUI
                        'XLP': 'XLM', // Stellar Perp Style Futures, 5000 XLM
                        'ZEC': 'ZEC', // Zcash Perp Style Futures, 1 ZEC
                        // coinbase derivatives dated (monthly) futures
                        'BIT': 'BTC',
                        'ET': 'ETH',
                        'AVA': 'AVAX',
                        'BTI': 'BTC',
                        'DOG': 'DOGE',
                        'SHB': '1000SHIB',
                        'HYF': 'HYPE',
                        'LC': 'LTC',
                        'SUI': 'SUI',
                        'XRL': 'XRP',
                        'BCH': 'BCH',
                    },
                    // dated crypto futures (CME and coinbase derivatives), IBKR symbol -> unified base, resolved via trsrv/futures
                    // https://www.interactivebrokers.com/en/pricing/commissions-futures.php?region=americas
                    'cryptoCmeFutureSymbols': {
                        // CME standard futures
                        'BRR': 'BTC', // CME CF Bitcoin Reference Rate, 5 BTC
                        'ETHUSDRR': 'ETH', // CME CF Ether-Dollar Reference Rate, 50 ETH
                        'SOL': 'SOL', // CME CF Solana Dollar Reference Rate, 500 SOL
                        'XRP': 'XRP', // CME CF XRP-Dollar Reference Rate, 50000 XRP
                        'LNK': 'LINK', // CME CF Chainlink Dollar Reference Rate, 5000 LINK
                        'XLM': 'XLM', // CME CF Stellar Lumens Dollar Reference Rate, 250000 XLM
                        'ADA': 'ADA', // CME CF Cardano Dollar Reference Rate, 100000 ADA
                        // CME micro futures
                        'MBT': 'BTC', // Micro Bitcoin, 0.1 BTC
                        'MET': 'ETH', // Micro Ether, 0.1 ETH
                        'EEM': 'ETH', // Micro Ether Euro, 0.1 ETH, quoted in EUR
                        'MSL': 'SOL', // Micro Solana, 25 SOL
                        'MXP': 'XRP', // Micro XRP, 2500 XRP
                        'MLN': 'LINK', // Micro Chainlink, 250 LINK
                        'MXL': 'XLM', // Micro Lumens, 12500 XLM
                        // CME other bitcoin and ether futures, kept under their IBKR ticker, BTC and ETH on CME are BRR and ETHUSDRR
                        // 'BFF' - CME CF Bitcoin Reference Rate New York (Bitcoin Friday Futures), 0.02 BTC
                        // 'QTF' -  Spot-Quoted Bitcoin (Cleared Future), 0.01 BTC
                        // 'QTM' - Bitcoin Marker Spot Quoted Futures, 0.01 BTC
                        // 'QEF' - Spot-Quoted Ether (Cleared Future), 0.2 ETH
                        // 'QEM' - Ether Marker Spot Quoted Futures, 0.2 ETH
                    },
                    'cryptoCboeFutureSymbols': {
                        // CFE (cboe) futures, a single contract with a far (2035) expiry
                        'PBT': 'BTC', // Cboe Kaiko Bitcoin Index, 0.01 BTC
                        'PET': 'ETH', // Cboe Kaiko Ether Index, 0.1 ETH
                    },
                    'cfdExchanges': [ 'IBUSCFD', 'IBCFD' ], // us and non-us cfds, on duplicate symbols the last exchange wins
                    'forexCurrencies': [ 'USD' ], // fx pairs involving these currencies, via iserver/currency/pairs
                    'defaultMinCost': 1,
                    'endpointRetries': 3,
                    'retryDelay': 1000,
                },
                'fetchTickers': {
                    // 31 last, 55 symbol, 70 high, 71 low, 82 change, 83 change %, 84 bid, 85 ask size, 86 ask, 88 bid size,
                    // 7295 open, 7296 close, 7635 mark, 7741 prior close, 7762 volume (full precision), 6509 market data availability
                    'fields': [ '31', '55', '70', '71', '82', '83', '84', '85', '86', '88', '6457', '6509', '7058', '7295', '7296', '7635', '7741', '7762' ],
                    'retries': 5, // the first snapshot request only subscribes, data arrives on subsequent requests
                    'retryDelay': 500,
                },
                'fetchOHLCV': {
                    'limit': 1000,
                },
                'fetchOrders': {
                    'force': true, // refresh the order list before reading it, the cached list misses the orders created after it was built
                    'retryDelay': 500, // the list is rebuilt asynchronously after a refresh, also the first request of a session may return an incomplete snapshot
                },
                'fetchBalance': {
                    'positions': true, // add the holdings of portfolio2/{accountId}/positions with an asset class of positionAssetClasses as balances
                    'positionAssetClasses': [ 'CRYPTO' ], // add 'STK' to also list the shares, e.g. AAPL
                    'openOrders': true, // compute 'used' from the open spot orders of the current brokerage session (iserver/account/orders)
                },
                'fetchMyTrades': {
                    'days': 7, // max 7, iserver/account/trades
                    'transactionsDays': 90, // pa/transactions, used for crypto markets
                    'transactionsCurrency': 'USD',
                },
                'createOrder': {
                    'autoConfirmOrderReplies': true, // automatically confirm order warnings via iserver/reply/{replyid}
                    'maxReplies': 10,
                },
            },
            'features': {
                'default': {
                    'sandbox': true, // but needs switch from gateway
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': true,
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
                        'trailing': true,
                        'leverage': false,
                        'marketBuyRequiresPrice': false,
                        'marketBuyByCost': false,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': undefined,
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': undefined,
                        'daysBack': 7,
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
                        'limit': undefined,
                        'daysBack': 1, // current brokerage session only
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': undefined,
                        'daysBack': 1, // current brokerage session only
                        'daysBackCanceled': 1,
                        'untilDays': undefined,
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
                'swap': {
                    'linear': undefined,
                    'inverse': undefined,
                },
                'future': {
                    'linear': undefined,
                    'inverse': undefined,
                },
            },
            'exceptions': {
                'exact': {
                    '503': OperationFailed, // {"error":"Service Unavailable","statusCode":503}
                },
                'broad': {
                    'insufficient funds in your': InsufficientFunds, // {"error":"Order rejected due to insufficient funds in your Crypto Account. As a Crypto Plus customer, you must first have funds in your Crypto account before purchasing cryptocurrency products.  Please transfer funds to your Crypto account to trade this product."}'
                    ' doesn\'t exist': OrderNotFound, // {"error":"OrderID 468370477 doesn't exist"}
                    'Please query /accounts first': AuthenticationError, // {"error":"Please query /accounts first"}
                    'Cash Quantity cannot be used for this order': InvalidOrder, // {"error":"Cash Quantity cannot be used for this order"}
                    'No Contracts retrieved': NullResponse, // {"error":"No Contracts retrieved "}
                    'Finished: EMPTY response is received': NullResponse, // {"error":"Finished: EMPTY response is received."} from Iserver/Scanner/Run
                },
            },
            'commonCurrencies': {},
        });
    }

    /**
     * @method
     * @name interactivebrokers#signIn
     * @description obtains a live session token via the oauth 1.0a diffie-hellman exchange and opens the brokerage session, must be called prior to using other authenticated methods (called automatically by authenticate)
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/authentication/oauth-1-0-a/req-live-session-token
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-session/initialize-session
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} response from the exchange
     */
    override async signIn (params: Dict = {}): Promise<Dict> {
        if (this.safeBool (this.options, 'useGateway', false)) {
            return await this.ibkrGatewaySignIn (params);
        }
        const encryptionPemPath: string = this.safeString (this.options, 'encryptionPemPath', '');
        const dhParamPemPath: string = this.safeString (this.options, 'dhParamPemPath', '');
        if ((encryptionPemPath === '') || (dhParamPemPath === '')) {
            throw new ArgumentsRequired (this.id + ' supports two different authentication methods. You can either use the gateway or oauth 1.0 (if your account allows it) by providing encryptionPemPath and dhParamPemPath in options. Please check the FAQ for more details');
        }
        this.ibkrCheckOauthCredentials ();
        await this.initFileSystem ();
        const encryptionKey = this.readFile (encryptionPemPath) as string;
        const dhPrime = this.convertToBigInt ('0x' + this.readDhParam (dhParamPemPath));
        // the access token secret is encrypted with the consumer's public encryption key
        const decrypted = this.decryptPrivateKey (encryptionKey, this.secret);
        const accessTokenSecretHex = this.binaryToBase16 (decrypted);
        this.options['accessTokenSecretHex'] = accessTokenSecretHex; // prepended to the signature base string in sign ()
        this.options['serviceAccountsLoaded'] = false; // a new brokerage session needs iserver/accounts again
        const dhRandom = this.convertToBigInt ('0x' + this.randomBytes (32));
        const dhChallenge = this.modPow (this.options['dhGen'], dhRandom, dhPrime);
        const request: Dict = {
            'diffie_hellman_challenge': this.intToBase16 (dhChallenge),
        };
        const response = await this.webapiPostV1ApiOauthLiveSessionToken (this.extend (request, params));
        //
        //     {
        //         "diffie_hellman_response": "1d9c...",
        //         "live_session_token_signature": "9a7e...",
        //         "live_session_token_expiration": 1714661586311
        //     }
        //
        const dhResponse: string = this.safeString (response, 'diffie_hellman_response', '');
        const sharedSecret = this.modPow (this.convertToBigInt ('0x' + dhResponse), dhRandom, dhPrime);
        const liveSessionToken = this.hmac (this.base16ToBinary (accessTokenSecretHex), this.bigToBytes (sharedSecret), sha1, 'base64');
        const consumerKey: string = this.safeString (this.options, 'consumer_key', '');
        const check = this.hmac (this.encode (consumerKey), this.base64ToBinary (liveSessionToken), sha1, 'hex');
        if (check !== this.safeString (response, 'live_session_token_signature')) {
            throw new AuthenticationError (this.id + ' signIn() live session token validation failed');
        }
        this.options['liveSessionToken'] = liveSessionToken;
        this.options['liveSessionTokenExpiration'] = this.safeInteger (response, 'live_session_token_expiration');
        // open the brokerage session
        const initRequest = this.safeDict (this.options, 'signInInitRequest', {});
        await this.webapiPostV1ApiIserverAuthSsodhInit (initRequest);
        await this.fetchServiceAccounts ();
        return response;
    }

    /**
     * @method
     * @name interactivebrokers#authenticate
     * @description signs in when there is no live session token yet or the current one is about to expire
     * @ignore
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {string} the live session token
     */
    async authenticate (params: Dict = {}): Promise<Str> {
        if (this.ibkrIsAuthenticated ()) {
            return this.safeString (this.options, 'liveSessionToken');
        }
        // single-flight, see https://github.com/ccxt/ccxt/issues/29393
        // concurrent private calls on a cold (or expiring) instance would each pass the staleness
        // gate above and each run their own signIn (), so the first caller signs in and the rest
        // wait for it to finish, then reuse its token (or sign in themselves if the leader failed)
        if (this.safeBool (this.options, 'signInInProgress', false)) {
            const pollInterval = this.safeInteger (this.options, 'signInPollInterval', 100);
            const maxWait = this.safeInteger (this.options, 'signInMaxWait', 60000);
            let waited = 0;
            while (this.safeBool (this.options, 'signInInProgress', false) && (waited < maxWait)) {
                await this.sleep (pollInterval);
                waited = this.sum (waited, pollInterval);
            }
            if (this.ibkrIsAuthenticated ()) {
                return this.safeString (this.options, 'liveSessionToken');
            }
        }
        this.options['signInInProgress'] = true;
        try {
            await this.signIn (params);
        } catch (e) {
            this.options['signInInProgress'] = false;
            throw e;
        }
        this.options['signInInProgress'] = false;
        return this.safeString (this.options, 'liveSessionToken');
    }

    /**
     * @method
     * @name interactivebrokers#ibkrIsAuthenticated
     * @description true when the current session can be used without signing in again, with options.useGateway the gateway session was confirmed authenticated within options.gatewayAuthCheckInterval ms, otherwise the oauth live session token is fresh
     * @ignore
     * @returns {boolean} whether the current session can be used
     */
    ibkrIsAuthenticated (): boolean {
        if (!this.safeBool (this.options, 'useGateway', false)) {
            return this.ibkrHasFreshSessionToken ();
        }
        const authenticatedTimestamp = this.safeInteger (this.options, 'gatewayAuthenticatedTimestamp');
        if (authenticatedTimestamp === undefined) {
            return false;
        }
        const checkInterval = this.safeInteger (this.options, 'gatewayAuthCheckInterval', 120000);
        const validUntil = this.parseToInt (this.sum (authenticatedTimestamp, checkInterval));
        return this.milliseconds () < validUntil;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewaySignIn
     * @description checks that the client portal gateway session is authenticated (taking the brokerage session back via ssodh/init options.autoRegainSession seconds after it was lost), loads the trading accounts and starts the keep-alive loop
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-session/get-brokerage-status
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-session/initialize-session
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the iserver/auth/status response
     */
    async ibkrGatewaySignIn (params: Dict = {}): Promise<Dict> {
        let response = await this.webapiPostV1ApiIserverAuthStatus (params);
        //
        //     {
        //         "authenticated": true,
        //         "established": true,
        //         "competing": false,
        //         "connected": true,
        //         "message": "",
        //         "MAC": "06:A5:C8:3D:7F:EC",
        //         "serverInfo": { "serverName": "JifZ18024", "serverVersion": "Build 10.50.1e, Oct 26, 2026 5:04:19 PM" },
        //         "hardware_info": "6b0d051e|06:A5:C8:3D:7F:EC",
        //         "fail": ""
        //     }
        //
        let authenticated = this.safeBool (response, 'authenticated', false);
        const established = this.safeBool (this.options, 'gatewaySessionEstablished', false);
        const openOnStart = this.safeBool (this.options, 'gatewayReauthenticate', true);
        if (!authenticated && !established && openOnStart) {
            // the first sign in of this instance opens the brokerage session right away
            response = await this.ibkrGatewayRegainSession (params);
            authenticated = this.safeBool (response, 'authenticated', false);
            if (!authenticated) {
                const gatewayUrl = this.safeString (this.options, 'gatewayUrl') as string;
                throw new AuthenticationError (this.id + ' the client portal gateway session is not authenticated, log in at ' + gatewayUrl + ' in a browser, ' + this.json (response));
            }
        }
        if (!authenticated) {
            // the sso login is alive but the brokerage session is not (e.g. taken over by a login with the same username elsewhere, or after the daily reset)
            const lostTimestamp = this.ibkrGatewayOnSessionLost ();
            const regainDelay = this.ibkrGatewayRegainDelay ();
            if (regainDelay <= 0) {
                const gatewayUrl = this.safeString (this.options, 'gatewayUrl') as string;
                throw new AuthenticationError (this.id + ' the brokerage session of the client portal gateway is not authenticated (e.g. it was taken over by a login with the same username elsewhere), log in again at ' + gatewayUrl + ' in a browser or set options.autoRegainSession to take it back automatically, ' + this.json (response));
            }
            const regainTimestamp = this.parseToInt (this.sum (lostTimestamp, regainDelay));
            if (this.milliseconds () < regainTimestamp) {
                const regainTime = this.iso8601 (regainTimestamp);
                const regainDatetime = (regainTime !== undefined) ? regainTime : '';
                throw new AuthenticationError (this.id + ' the brokerage session of the client portal gateway is not authenticated (e.g. it was taken over by a login with the same username elsewhere), it will be taken back at ' + regainDatetime + ' (options.autoRegainSession), ' + this.json (response));
            }
            response = await this.ibkrGatewayRegainSession (params);
            authenticated = this.safeBool (response, 'authenticated', false);
            if (!authenticated) {
                // try again options.autoRegainSession seconds later
                this.options['gatewaySessionLostTimestamp'] = this.milliseconds ();
                this.ibkrGatewayScheduleRegain ();
                const retryTime = this.iso8601 (this.milliseconds () + regainDelay);
                const retryDatetime = (retryTime !== undefined) ? retryTime : '';
                throw new AuthenticationError (this.id + ' failed to take back the brokerage session of the client portal gateway, retrying at ' + retryDatetime + ' (options.autoRegainSession), ' + this.json (response));
            }
        }
        this.options['gatewaySessionLostTimestamp'] = undefined;
        this.options['serviceAccountsLoaded'] = false;
        await this.fetchServiceAccounts ();
        this.options['gatewaySessionEstablished'] = true;
        this.options['gatewayAuthenticatedTimestamp'] = this.milliseconds ();
        this.ibkrGatewayStartKeepAlive ();
        return response;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayRegainSession
     * @description opens the brokerage session of the client portal gateway with POST iserver/auth/ssodh/init (taking it over from any other login with the same username) and polls iserver/auth/status until it is authenticated
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-session/initialize-session
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the last iserver/auth/status response
     */
    async ibkrGatewayRegainSession (params: Dict = {}): Promise<Dict> {
        const initRequest = this.safeDict (this.options, 'signInInitRequest', {});
        await this.webapiPostV1ApiIserverAuthSsodhInit (initRequest);
        const retries = this.safeInteger (this.options, 'gatewayReauthenticateRetries', 5);
        const retryDelay = this.safeInteger (this.options, 'gatewayReauthenticateDelay', 1000);
        for (let i = 0; i < retries; i++) {
            await this.sleep (retryDelay);
            const response = await this.webapiPostV1ApiIserverAuthStatus (params);
            if (this.safeBool (response, 'authenticated', false) || (i >= retries - 1)) {
                return response;
            }
        }
        return {};
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayRegainDelay
     * @description options.autoRegainSession in milliseconds, 0 when the lost brokerage session must not be taken back
     * @ignore
     * @returns {int} the delay in milliseconds
     */
    ibkrGatewayRegainDelay (): int {
        const seconds = this.safeNumber (this.options, 'autoRegainSession', 0);
        if ((seconds === undefined) || (seconds <= 0)) {
            return 0;
        }
        return this.parseToInt (seconds * 1000);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayOnSessionLost
     * @description marks the brokerage session as lost and schedules taking it back, see options.autoRegainSession
     * @ignore
     * @returns {int} the timestamp when the session was found lost
     */
    ibkrGatewayOnSessionLost (): int {
        this.options['gatewayAuthenticatedTimestamp'] = undefined;
        let lostTimestamp = this.milliseconds ();
        const storedTimestamp = this.safeInteger (this.options, 'gatewaySessionLostTimestamp');
        if (storedTimestamp === undefined) {
            this.options['gatewaySessionLostTimestamp'] = lostTimestamp;
            this.ibkrGatewayScheduleRegain ();
        } else {
            lostTimestamp = storedTimestamp;
        }
        return lostTimestamp;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayScheduleRegain
     * @description schedules taking the lost brokerage session back options.autoRegainSession seconds after it was lost, so it is regained even when no private calls are made, the synchronous python and php versions take it back on the next private call instead
     * @ignore
     * @returns {boolean} true if it was scheduled
     */
    ibkrGatewayScheduleRegain (): boolean {
        const regainDelay = this.ibkrGatewayRegainDelay ();
        if ((regainDelay <= 0) || this.safeBool (this.options, 'gatewayRegainScheduled', false)) {
            return false;
        }
        const now = this.milliseconds ();
        const lostTimestamp = this.safeInteger (this.options, 'gatewaySessionLostTimestamp', now);
        const regainTimestamp = this.parseToInt (this.sum (lostTimestamp, regainDelay));
        let wait = regainDelay;
        if (regainTimestamp > now) {
            wait = regainTimestamp - now;
        }
        try {
            this.delay (wait, this.ibkrGatewayRegainLoop);
            this.options['gatewayRegainScheduled'] = true;
        } catch (e) {
            this.options['gatewayRegainScheduled'] = false;
            return false;
        }
        return true;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayRegainLoop
     * @description takes the lost brokerage session back, rescheduled every options.autoRegainSession seconds until it succeeds, stops when it is set to 0 or the instance is closed
     * @ignore
     * @returns {undefined}
     */
    async ibkrGatewayRegainLoop (): Promise<undefined> {
        this.options['gatewayRegainScheduled'] = false;
        const useGateway = this.safeBool (this.options, 'useGateway', false);
        const lostTimestamp = this.safeInteger (this.options, 'gatewaySessionLostTimestamp');
        const regainDelay = this.ibkrGatewayRegainDelay ();
        if (!useGateway || (lostTimestamp === undefined) || (regainDelay <= 0)) {
            return undefined; // already regained, or disabled
        }
        try {
            await this.authenticate ();
        } catch (e) {
            if (e instanceof ExchangeClosedByUser) {
                return undefined;
            }
            if (this.verbose) {
                this.log ('ibkrGatewayRegainLoop failed ' + this.exceptionMessage (e));
            }
            // e.g. the sso login is lost too (http 401), retry until it is logged in again at options.gatewayUrl
            if (this.safeInteger (this.options, 'gatewaySessionLostTimestamp') !== undefined) {
                this.ibkrGatewayScheduleRegain ();
            }
        }
        return undefined;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayStartKeepAlive
     * @description schedules the keep-alive loop once, see options.gatewayKeepAlive
     * @ignore
     * @returns {boolean} true if the loop is running
     */
    ibkrGatewayStartKeepAlive (): boolean {
        const keepAlive = this.safeBool (this.options, 'gatewayKeepAlive', true);
        if (!keepAlive || this.safeBool (this.options, 'gatewayKeepAliveStarted', false)) {
            return keepAlive;
        }
        const interval = this.safeInteger (this.options, 'gatewayKeepAliveInterval', 60000);
        try {
            this.delay (interval, this.ibkrGatewayKeepAlive);
            this.options['gatewayKeepAliveStarted'] = true;
        } catch (e) {
            // the synchronous python and php versions have no event loop to schedule on, the session is
            // then kept alive by the private calls, which re-check iserver/auth/status every gatewayAuthCheckInterval ms
            this.options['gatewayKeepAliveStarted'] = false;
            return false;
        }
        return true;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayKeepAlive
     * @description keeps the client portal gateway session alive with POST /tickle every options.gatewayKeepAliveInterval ms and tracks its authentication status, stops when options.gatewayKeepAlive is set to false or the instance is closed
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-session/get-session-token
     * @returns {undefined}
     */
    async ibkrGatewayKeepAlive (): Promise<undefined> {
        const useGateway = this.safeBool (this.options, 'useGateway', false);
        const keepAlive = this.safeBool (this.options, 'gatewayKeepAlive', true);
        if (!useGateway || !keepAlive) {
            this.options['gatewayKeepAliveStarted'] = false;
            return undefined;
        }
        try {
            const response = await this.webapiPostV1ApiTickle ();
            //
            //     {
            //         "session": "dcbd01d969bfd9434139f372edc338b2",
            //         "ssoExpires": 237821,
            //         "collission": false,
            //         "userId": 46130428,
            //         "hmds": { "error": "no bridge" },
            //         "iserver": { "authStatus": { "authenticated": true, "established": true, "competing": false, "connected": true, ... } }
            //     }
            //
            const iserver = this.safeDict (response, 'iserver', {});
            const authStatus = this.safeDict (iserver, 'authStatus', {});
            if (this.safeBool (authStatus, 'authenticated', false)) {
                if (this.safeInteger (this.options, 'gatewaySessionLostTimestamp') === undefined) {
                    this.options['gatewayAuthenticatedTimestamp'] = this.milliseconds ();
                }
                // otherwise it was regained outside of this instance (e.g. a new login at options.gatewayUrl), the next private call re-loads the accounts
            } else {
                // e.g. taken over by a login with the same username elsewhere, see options.autoRegainSession
                this.ibkrGatewayOnSessionLost ();
            }
        } catch (e) {
            if (e instanceof ExchangeClosedByUser) {
                this.options['gatewayKeepAliveStarted'] = false;
                return undefined;
            }
            // a failing tickle (e.g. the gateway container restarts) is retried on the next interval
            this.options['gatewayAuthenticatedTimestamp'] = undefined;
            if (this.verbose) {
                this.log ('ibkrGatewayKeepAlive tickle failed ' + this.exceptionMessage (e));
            }
        }
        const interval = this.safeInteger (this.options, 'gatewayKeepAliveInterval', 60000);
        this.delay (interval, this.ibkrGatewayKeepAlive);
        return undefined;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrHasFreshSessionToken
     * @description true when a live session token is set and is not about to expire
     * @ignore
     * @returns {boolean} whether the current live session token can be used
     */
    ibkrHasFreshSessionToken (): boolean {
        const liveSessionToken = this.safeString (this.options, 'liveSessionToken');
        if (liveSessionToken === undefined) {
            return false;
        }
        const expiration = this.safeInteger (this.options, 'liveSessionTokenExpiration');
        if (expiration === undefined) {
            return true;
        }
        const refreshMargin = this.safeInteger (this.options, 'liveSessionTokenRefreshMargin', 60000);
        return (this.milliseconds () + refreshMargin) < expiration;
    }

    /**
     * @method
     * @name interactivebrokers#loadAccountId
     * @description returns the account id from params, options, or the first account returned by fetchAccounts
     * @ignore
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id to use
     * @returns {Array} the account id and the params without accountId
     */
    async loadAccountId (params: Dict = {}): Promise<[string, Dict]> {
        const [ accountIdFromParams, query ] = this.handleOptionStringAndParams (params, 'loadAccountId', 'accountId');
        let accountId: Str = accountIdFromParams;
        if (accountId === undefined) {
            await this.fetchAccounts ();
            accountId = this.safeString (this.options, 'accountId');
        }
        if (accountId === undefined) {
            throw new ArgumentsRequired (this.id + ' requires an accountId in params["accountId"] or options["accountId"], fetchAccounts() returned no accounts');
        }
        return [ accountId, query ];
    }

    /**
     * @method
     * @name interactivebrokers#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders, the cash comes from the ledger, the crypto holdings from the positions and the locked ('used') amounts from the open orders of the current brokerage session
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-portfolio-ledger
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-uncached-positions
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"] or the selected account
     * @param {boolean} [params.positions] add the holdings of options.fetchBalance.positionAssetClasses (crypto by default) as balances, default true
     * @param {boolean} [params.openOrders] compute the locked ('used') amounts from the open orders, default true
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        await this.authenticate ();
        const [ accountId, accountQuery ] = await this.loadAccountId (params);
        const accountParams: Dict = this.extend ({}, accountQuery);
        const [ withPositions, positionsQuery ] = this.handleOptionBoolAndParams (accountParams, 'fetchBalance', 'positions', true);
        const [ withOpenOrders, query ] = this.handleOptionBoolAndParams (positionsQuery, 'fetchBalance', 'openOrders', true);
        const request: Dict = {
            'accountId': accountId,
        };
        if (withPositions || withOpenOrders) {
            // the conids of the positions and orders are resolved to currencies via the markets
            if (this.markets === undefined) {
                await this.loadMarkets ();
            }
        }
        const promises = [];
        promises.push (this.webapiGetV1ApiPortfolioAccountIdLedger (this.extend (request, query)));
        if (withPositions) {
            promises.push (this.webapiGetV1ApiPortfolio2AccountIdPositions (request));
            //
            //     [
            //         {
            //             "position": 0.04,
            //             "conid": "495759171",
            //             "avgCost": 2428.04,
            //             "currency": "USD",
            //             "description": "ETH CRYPTO",
            //             "secType": "CRYPTO",
            //             ...
            //         }
            //     ]
            //
        }
        if (withOpenOrders) {
            promises.push (this.fetchLiveOrdersRaw ());
        }
        const results = await Promise.all (promises);
        const response = this.safeDict (results, 0, {});
        //
        //     {
        //         "USD": {
        //             "commoditymarketvalue": 0.0,
        //             "futuremarketvalue": 0.0,
        //             "settledcash": 214716688.0,
        //             "exchangerate": 1,
        //             "sessionid": 1,
        //             "cashbalance": 214716688.0,
        //             "corporatebondsmarketvalue": 0.0,
        //             "netliquidationvalue": 215335840.0,
        //             "interest": 305569.94,
        //             "unrealizedpnl": 39695.82,
        //             "stockmarketvalue": 314123.88,
        //             "currency": "USD",
        //             "realizedpnl": 0.0,
        //             "acctcode": "U1234567",
        //             "key": "LedgerList",
        //             "timestamp": 1702582321,
        //             "secondkey": "USD",
        //             ...
        //         },
        //         "BASE": { ... }
        //     }
        //
        const balanceResponse: Dict = {
            'ledger': response,
        };
        let index = 1;
        if (withPositions) {
            balanceResponse['positions'] = this.safeList (results, index);
            index = index + 1;
        }
        if (withOpenOrders) {
            // the 'orders' key is present only when the open orders were fetched, then the currencies without open orders get used = 0
            balanceResponse['orders'] = this.safeList (results, index);
        }
        return this.parseBalance (balanceResponse);
    }

    override parseBalance (response: Dict): Balances {
        //
        //     {
        //         "ledger": { "USD": { "cashbalance": 1000.0, ... }, "BASE": { "timestamp": 1702582321, ... } },
        //         "positions": [ { "position": 0.04, "conid": "495759171", "description": "ETH CRYPTO", "secType": "CRYPTO", ... } ],
        //         "orders": [ { "conid": 479624278, "side": "BUY", "status": "Submitted", "price": "80000", "remainingQuantity": 0.001, "cashCcy": "USD", ... } ]
        //     }
        //
        const ledger = this.safeDict (response, 'ledger', response);
        const positions = this.safeList (response, 'positions', []);
        const orders = this.safeList (response, 'orders', []);
        const result: Dict = {
            'info': response,
        };
        // cash, from the ledger
        const currencyIds = Object.keys (ledger);
        for (let i = 0; i < currencyIds.length; i++) {
            const currencyId = currencyIds[i];
            if (currencyId === 'BASE') {
                continue; // aggregated entry in the account base currency
            }
            const balance = this.safeDict (ledger, currencyId);
            if (balance === undefined) {
                continue;
            }
            const code = this.safeCurrencyCode (currencyId) as string;
            const account: BalanceAccount = this.account ();
            account['total'] = this.safeString (balance, 'cashbalance');
            result[code] = account;
        }
        // holdings, from the positions
        const balanceOptions = this.safeDict (this.options, 'fetchBalance', {});
        const positionAssetClasses = this.safeList (balanceOptions, 'positionAssetClasses', [ 'CRYPTO' ]);
        for (let i = 0; i < positions.length; i++) {
            const position = positions[i];
            // portfolio2 positions have "secType", the cached portfolio positions have "assetClass"
            const assetClass = this.safeString2 (position, 'secType', 'assetClass');
            if (!this.inArray (assetClass, positionAssetClasses)) {
                continue;
            }
            const code = this.ibkrBalanceCode (position);
            if ((code === undefined) || (code in result)) {
                continue; // the ledger takes precedence
            }
            const account: BalanceAccount = this.account ();
            account['total'] = this.safeString (position, 'position');
            result[code] = account;
        }
        // locked amounts, from the open orders: buy orders lock remaining * price of the quote currency, sell orders lock the remaining base amount
        const used: Dict = {};
        for (let i = 0; i < orders.length; i++) {
            const order = orders[i];
            const status = this.parseOrderStatus (this.safeString2 (order, 'status', 'order_status'));
            if (status !== 'open') {
                continue;
            }
            const marketId = this.safeString (order, 'conid');
            const market = this.safeMarket (marketId);
            if (this.safeBool (market, 'contract', false)) {
                continue; // contracts lock margin, not the currencies, see fetchPositions
            }
            const remaining = this.safeString2 (order, 'remainingQuantity', 'size');
            if ((remaining === undefined) || !Precise.stringGt (remaining, '0')) {
                continue;
            }
            const side = this.safeStringUpper (order, 'side');
            let code: Str = undefined;
            let amount: Str = undefined;
            if ((side === 'BUY') || (side === 'B')) {
                const price = this.omitZero (this.safeString2 (order, 'price', 'limit_price'));
                if (price === undefined) {
                    continue; // market orders have no price to estimate the locked cost
                }
                const cashCurrencyId = this.safeString (order, 'cashCcy');
                if (cashCurrencyId !== undefined) {
                    code = this.safeCurrencyCode (cashCurrencyId);
                } else {
                    code = this.safeString (market, 'quote');
                }
                amount = Precise.stringMul (remaining, price);
            } else if ((side === 'SELL') || (side === 'S')) {
                code = this.safeString (market, 'base');
                amount = remaining;
            }
            if ((code === undefined) || !(code in result)) {
                continue; // no known total to lock the amount from
            }
            const previous = this.safeString (used, code, '0');
            used[code] = Precise.stringAdd (previous, amount);
        }
        const usedCodes = Object.keys (used);
        for (let i = 0; i < usedCodes.length; i++) {
            const code = usedCodes[i];
            const usedAccount: Dict = this.extend ({}, this.safeDict (result, code, {}));
            usedAccount['used'] = used[code];
            result[code] = usedAccount;
        }
        // every currency of the ledger and the positions gets a 'used' when the open orders were fetched, so that 'free' is computed
        if ('orders' in response) {
            const codes = Object.keys (result);
            for (let i = 0; i < codes.length; i++) {
                const code = codes[i];
                if ((code !== 'info') && (this.safeString (result[code], 'used') === undefined)) {
                    const zeroAccount: Dict = this.extend ({}, this.safeDict (result, code, {}));
                    zeroAccount['used'] = '0';
                    result[code] = zeroAccount;
                }
            }
        }
        const timestamp = this.safeTimestamp (this.safeDict (ledger, 'BASE', {}), 'timestamp');
        result['timestamp'] = timestamp;
        result['datetime'] = this.iso8601 (timestamp);
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrBalanceCode
     * @description resolves the currency code of a position held as a balance, BTC for the BTC crypto, AAPL for the AAPL shares
     * @ignore
     * @param {object} position a raw position from portfolio2/{accountId}/positions
     * @returns {string|undefined} the currency code
     */
    ibkrBalanceCode (position: Dict): Str {
        const marketId = this.safeString (position, 'conid');
        const market = this.safeMarket (marketId);
        const base = this.safeString (market, 'base');
        if (base !== undefined) {
            return base;
        }
        const description = this.safeString2 (position, 'ticker', 'description');
        if (description === undefined) {
            return undefined;
        }
        const assetClass = this.safeString2 (position, 'secType', 'assetClass');
        const parts = description.split (' ');
        if (assetClass === 'CRYPTO') {
            // "ETH CRYPTO" -> ETH
            return this.safeCurrencyCode (parts[0]);
        }
        return parts.join ('.'); // 'BRK B' -> 'BRK.B', as in parseMarket
    }

    /**
     * @method
     * @name interactivebrokers#beforeClose
     * @description stops the client portal gateway keep-alive and session-regain loops when close () is called, otherwise the scheduled tickles keep the event loop alive after close ()
     * @ignore
     * @returns {undefined}
     */
    override beforeClose (): unknown {
        this.options['gatewayKeepAlive'] = false;
        this.options['autoRegainSession'] = 0;
        return undefined;
    }

    override async loadMarkets (reload: unknown = false, params: Dict = {}): Promise<Dictionary<Market>> {
        await this.authenticate ();
        return await super.loadMarkets (reload as boolean, params);
    }

    /**
     * @method
     * @name interactivebrokers#fetchMarkets
     * @description retrieves data on the market types of options.fetchMarkets.types: stocks of options.fetchMarkets.exchanges.STK, crypto of options.fetchMarkets.cryptoSpotSymbols, fx pairs of options.fetchMarkets.forexCurrencies, coinbase derivatives perp-style futures discovered with the market scanner (as swap, e.g. BTC/USD:USD), dated coinbase derivatives futures (scanned) and CME and CFE crypto futures of options.fetchMarkets.cryptoCmeFutureSymbols (as future, e.g. BTC/USD:USD-261127) and cfds of options.fetchMarkets.cfdExchanges (as swap, e.g. AAPL/USD:USD), bonds of options.fetchMarkets.bondSymbols are loaded only with 'bond' in options.fetchMarkets.types (as spot, e.g. US-T-4.125-270131.SMART/USD), the market id is the IBKR conid
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-conids-by-exchange
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-bond-filters
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-info-and-rules
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-future-by-symbol
     * @see https://www.interactivebrokers.com/campus/ibkr-api-page/cpapi-v1/#scanner-run
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-contract-symbols-from-body
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-currency-pairs
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-instrument-definition
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const types = this.safeList (options, 'types', []);
        const promises = [];
        // the order matters, on symbol collisions the earlier contract keeps the plain symbol
        if (this.inArray ('stock', types)) {
            promises.push (this.fetchStockMarkets (params));
        }
        if (this.inArray ('crypto', types)) {
            promises.push (this.fetchCryptoMarkets (params));
        }
        if (this.inArray ('forex', types)) {
            promises.push (this.fetchForexMarkets (params));
        }
        if (this.inArray ('swap', types) || this.inArray ('future', types)) {
            // the swaps and the futures come from the same scans and requests
            promises.push (this.fetchFuturesAndSwapMarkets (params));
        }
        if (this.inArray ('cfd', types)) {
            promises.push (this.fetchCfdMarkets (params));
        }
        if (this.inArray ('bond', types)) {
            promises.push (this.fetchBondMarkets (params));
        }
        const results = await Promise.all (promises);
        const markets = this.arraysConcat (results);
        return this.ibkrDisambiguateContractSymbols (markets);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrDisambiguateContractSymbols
     * @description gives a unique symbol to the contract markets that share a symbol with an earlier market, e.g. the GRAYSCALE BITCOIN MINI ETF CFD (ticker BTC) and the BTC perp-style future both map to BTC/USD:USD, the cfd becomes BTC.IBUSCFD/USD:USD
     * @ignore
     * @param {object[]} markets parsed markets
     * @returns {object[]} the markets with unique symbols
     */
    ibkrDisambiguateContractSymbols (markets: Market[]): Market[] {
        const seen: Dict = {};
        const result: Market[] = [];
        for (let i = 0; i < markets.length; i++) {
            let market: Dict = this.extend ({}, markets[i]);
            const symbol = this.safeString (market, 'symbol') as string;
            const isContract = this.safeBool (market, 'contract', false);
            if ((symbol in seen) && isContract) {
                const info = this.safeDict (market, 'info', {});
                const listingExchange = this.safeString2 (info, 'listingExchange', 'exchange', 'default');
                const marketBase: string = this.safeString (market, 'base', '');
                const marketBaseId: string = this.safeString (market, 'baseId', '');
                const isFuture = this.safeBool (market, 'future', false);
                // keeps the quote, settle and the expiry suffix of futures, e.g. /USD:USD-261127
                const symbolParts = symbol.split ('/');
                const quotePart: string = this.safeString (symbolParts, 1, '');
                const quoteAndSettle: string = '/' + quotePart;
                let base: string = marketBase + '.' + listingExchange;
                if (isFuture && (marketBaseId !== marketBase)) {
                    // the futures of the same base and expiry (BRR, MBT, BFF) are told apart by the IBKR ticker, e.g. BTC.MBT/USD:USD-261127
                    base = marketBase + '.' + marketBaseId;
                }
                let newSymbol: string = base + quoteAndSettle;
                if (newSymbol in seen) {
                    const marketId: string = this.safeString (market, 'id', '');
                    base = marketBase + '.' + marketId;
                    newSymbol = base + quoteAndSettle;
                }
                market = this.extend (market, {
                    'symbol': newSymbol,
                    'base': base,
                });
            }
            const finalSymbol = this.safeString (market, 'symbol') as string;
            seen[finalSymbol] = true;
            result.push (market as Market);
        }
        return result;
    }

    async fetchSecWithDetails (plainEntries: Dict): Promise<List> {
        const detailIds = Object.keys (plainEntries);
        const entries: List = [];
        const numDetails = detailIds.length;
        if (numDetails === 0) {
            return entries;
        }
        const chunkSize = 330; // above this number, response becomes unreliable
        const promises = [];
        let chunk: string[] = [];
        for (let k = 0; k < numDetails; k++) {
            const detailId: string = this.safeString (detailIds, k, '');
            chunk.push (detailId);
            const chunkLength = chunk.length;
            if ((chunkLength === chunkSize) || (k === numDetails - 1)) {
                const secdefRequest: Dict = {
                    'conids': chunk.join (','),
                };
                promises.push (this.marketsEndpointCall (secdefRequest, 'webapiGetV1ApiTrsrvSecdef', {}));
                chunk = [];
            }
        }
        const responses: List = await Promise.all (promises);
        //
        //     {
        //         "secdef": [
        //             {
        //                 "conid": 479624278,
        //                 "currency": "USD",
        //                 "incrementRules": [ { "lowerEdge": 0, "increment": 0.25 } ],
        //                 "listingExchange": "PAXOS",
        //                 "assetClass": "CRYPTO",
        //                 "ticker": "BTC",
        //                 ...
        //             }
        //         ]
        //     }
        //
        for (let i = 0; i < responses.length; i++) {
            const secdefs = this.safeList (responses[i], 'secdef', []);
            for (let j = 0; j < secdefs.length; j++) {
                const secdef = secdefs[j];
                const entry = this.safeDict (plainEntries, this.safeString (secdef, 'conid', ''));
                entries.push (this.extend (entry, secdef));
            }
        }
        return entries;
    }

    async fetchForexMarkets (params: Dict = {}): Promise<Market[]> {
        const entries: Dict = {};
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const forexCurrencies = this.safeList (options, 'forexCurrencies', []);
        const promises = [];
        for (let i = 0; i < forexCurrencies.length; i++) {
            const fxCurrency: string = this.safeString (forexCurrencies, i, '');
            const pairsRequest: Dict = {
                'currency': fxCurrency,
            };
            promises.push (this.marketsEndpointCall (this.extend (pairsRequest, params), 'webapiGetV1ApiIserverCurrencyPairs', {}));
            //
            //    { "USD": [ { "symbol": "EUR.USD", "conid": 12087792, "ccyPair": "EUR" } ] }
            //
        }
        const fxResults: List = await Promise.all (promises);
        for (let i = 0; i < fxResults.length; i++) {
            const pairsResponse = fxResults[i];
            const fxCurrency = this.safeString (forexCurrencies, i);
            const pairs = this.safeList (pairsResponse, fxCurrency, []);
            for (let j = 0; j < pairs.length; j++) {
                const pair = this.safeDict (pairs, j, {});
                const conid = this.safeString (pair, 'conid');
                if (conid !== undefined) {
                    entries[conid] = pair;
                }
            }
        }
        const detailMarkets: List = await this.fetchSecWithDetails (entries);
        return this.parseMarkets (detailMarkets);
    }

    async fetchCryptoMarkets (params: Dict = {}): Promise<Market[]> {
        const entries: Dict = {};
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const cryptoSpotSymbols = this.safeList (options, 'cryptoSpotSymbols', []);
        const promises = [];
        for (let i = 0; i < cryptoSpotSymbols.length; i++) {
            const cryptoSymbol: string = this.safeString (cryptoSpotSymbols, i, '');
            const searchRequest: Dict = {
                'symbol': cryptoSymbol,
                'secType': 'CRYPTO',
            };
            promises.push (this.marketsEndpointCall (this.extend (searchRequest, params), 'webapiPostV1ApiIserverSecdefSearch', []));
            //
            //     [
            //         {
            //             "conid": "479624278",
            //             "companyName": "Bitcoin cryptocurrency",
            //             "symbol": "BTC",
            //             "sections": [ { "secType": "CRYPTO", "exchange": "PAXOS;" } ]
            //         },
            //         ...
            //     ]
            //
        }
        const results: List = await Promise.all (promises);
        const neededSecTypes = [ 'CRYPTO' ]; // CFD, OPT - they should already be fetched in other calls
        for (let i = 0; i < results.length; i++) {
            const result = this.safeList (results, i, []);
            for (let j = 0; j < result.length; j++) {
                const entry = result[j];
                const sections = this.safeList (entry, 'sections', []);
                for (let k = 0; k < sections.length; k++) {
                    const secType = this.safeString (sections[k], 'secType');
                    if (this.inArray (secType, neededSecTypes)) {
                        const conid = this.safeString (entry, 'conid');
                        if (conid !== undefined) {
                            entries[conid] = entry;
                        }
                    }
                }
            }
        }
        const detailMarkets: List = await this.fetchSecWithDetails (entries);
        return this.parseMarkets (detailMarkets);
    }

    /**
     * @method
     * @name interactivebrokers#fetchCoinbaseDerivativesSymbols
     * @description discovers the coinbase derivatives (COINDERIV) futures symbols with the market scanner, the MOST_ACTIVE scan misses the contracts that have not traded yet, so it is merged with the NOT_YET_TRADED_TODAY scan
     * @ignore
     * @see https://www.interactivebrokers.com/campus/ibkr-api-page/cpapi-v1/#scanner-run
     * @returns {string[]} the unique IBKR symbols, e.g. [ 'BIP', 'ETP', 'BIT', ... ]
     */
    async fetchCoinbaseDerivativesSymbols (): Promise<string[]> {
        const scanTypes = [ 'MOST_ACTIVE', 'NOT_YET_TRADED_TODAY' ]; // these two ones cover all coinbase symbols
        const result: string[] = [];
        // the scans are run one by one, the scanner rejects concurrent requests
        for (let i = 0; i < scanTypes.length; i++) {
            if (i !== 0) {
                await this.sleep (1000); // wait for 1 second before running the next scan
            }
            const request: Dict = {
                'instrument': 'FUT.US',
                'location': 'FUT.COINDERIV',
                'type': scanTypes[i],
                'filter': [],
            };
            const response = await this.marketsEndpointCall (request, 'webapiPostV1ApiIserverScannerRun', {});
            //
            //     {
            //         "contracts": [
            //             {
            //                 "server_id": "0",
            //                 "column_name": "Volume",
            //                 "symbol": "BIP",
            //                 "conidex": "805366677@COINDERIV",
            //                 "con_id": 805366677,
            //                 "company_name": "nano Bitcoin BTC Perpetual Futures",
            //                 "contract_description_1": "Dec'30",
            //                 "listing_exchange": "COINDERIV",
            //                 "sec_type": "FUT"
            //             }
            //         ],
            //         "scan_data_column_name": "Volume"
            //     }
            //
            const contracts = this.safeList (response, 'contracts', []);
            for (let j = 0; j < contracts.length; j++) {
                const contract = contracts[j];
                const listingExchange = this.safeString (contract, 'listing_exchange');
                const symbol = this.safeString (contract, 'symbol');
                if ((symbol !== undefined) && (listingExchange === 'COINDERIV') && !this.inArray (symbol, result)) {
                    result.push (symbol);
                }
            }
        }
        return result;
    }

    /**
     * @method
     * @name interactivebrokers#fetchFuturesAndSwapMarkets
     * @description retrieves the coinbase derivatives (COINDERIV) perp-style futures (as swaps) and dated futures, whose symbols are discovered with the market scanner, together with the CME and CFE dated crypto futures of options.fetchMarkets.cryptoCmeFutureSymbols, the swaps are kept with 'swap' in options.fetchMarkets.types and the futures with 'future'
     * @ignore
     * @see https://www.interactivebrokers.com/campus/ibkr-api-page/cpapi-v1/#scanner-run
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-future-by-symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchFuturesAndSwapMarkets (params: Dict = {}): Promise<Market[]> {
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const types = this.safeList (options, 'types', []);
        const cryptoCmeFutureSymbols = this.safeDict (options, 'cryptoCmeFutureSymbols', {});
        const cryptoCboeFutureSymbols = this.safeDict (options, 'cryptoCboeFutureSymbols', {});
        const coinbaseDerivSymbols = await this.fetchCoinbaseDerivativesSymbols ();
        const cmeSymbols = Object.keys (cryptoCmeFutureSymbols);
        const cfeSymbols = Object.keys (cryptoCboeFutureSymbols);
        const targetSymbols: string[] = this.arraysConcat ([ coinbaseDerivSymbols, cmeSymbols, cfeSymbols ]);
        const symbols: string[] = [];
        const targetSymbolsLength = targetSymbols.length;
        for (let i = 0; i < targetSymbolsLength; i++) {
            const targetSymbol: string = this.safeString (targetSymbols, i, '');
            if (!this.inArray (targetSymbol, symbols)) {
                symbols.push (targetSymbol);
            }
        }
        const joined = symbols.join (',');
        const request: Dict = {
            'symbols': joined,
        };
        const response = await this.marketsEndpointCall (this.extend (request, params), 'webapiGetV1ApiTrsrvFutures', {});
        //
        //     {
        //         "MBT": [
        //             {
        //                 "symbol": "MBT",
        //                 "conid": 750093370,
        //                 "underlyingConid": 479624278,
        //                 "expirationDate": 20261127,
        //                 "ltd": 20261127,
        //                 "shortFuturesCutOff": 20261127,
        //                 "longFuturesCutOff": 20261127
        //             }
        //         ]
        //     }
        //
        // (for swaps, the date is "20301220")
        //
        const entries: Dict = {};
        for (let i = 0; i < symbols.length; i++) {
            const contracts = this.safeList (response, symbols[i], []);
            for (let j = 0; j < contracts.length; j++) {
                const contract = contracts[j];
                const conid = this.safeString (contract, 'conid');
                if (conid !== undefined) {
                    entries[conid] = contract;
                }
            }
        }
        const details: List = await this.fetchSecWithDetails (entries);
        // generic tickers (e.g. SOL, XRP, ADA, XLM) are queried by bare symbol, so trsrv/futures can return
        // unrelated contracts listed on other venues (e.g. EUREX), only the crypto futures venues are kept
        const allowedVenues = [ 'CME', 'CFE', 'COINDERIV' ];
        const detailMarkets = [];
        for (let i = 0; i < details.length; i++) {
            const venue = this.safeString (details[i], 'listingExchange');
            if (this.inArray (venue, allowedVenues)) {
                detailMarkets.push (this.safeDict (details, i));
            }
        }
        const markets: Market[] = this.parseMarkets (detailMarkets);
        const withSwaps = this.inArray ('swap', types);
        const withFutures = this.inArray ('future', types);
        const result: Market[] = [];
        for (let i = 0; i < markets.length; i++) {
            const market = markets[i];
            const parsedType = this.safeString (market, 'type');
            if (withSwaps && (parsedType === 'swap')) {
                result.push (market);
            } else if (withFutures && (parsedType === 'future')) {
                result.push (market);
            }
        }
        return result;
    }

    /**
     * @method
     * @name interactivebrokers#fetchCfdMarkets
     * @description retrieves the cfd contracts listed on options.fetchMarkets.cfdExchanges
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-conids-by-exchange
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchCfdMarkets (params: Dict = {}): Promise<Market[]> {
        const entries: Dict = {};
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const cfdExchanges = this.safeList (options, 'cfdExchanges', []);
        const promises = [];
        for (let i = 0; i < cfdExchanges.length; i++) {
            const request: Dict = {
                'exchange': this.safeString (cfdExchanges, i, ''),
                'assetClass': 'CFD',
            };
            promises.push (this.marketsEndpointCall (request, 'webapiGetV1ApiTrsrvAllConids', []));
            //
            //     [ { "ticker": "AAPL", "conid": 120549942, "exchange": null } ]
            //
        }
        const responses: List = await Promise.all (promises);
        for (let i = 0; i < responses.length; i++) {
            const cfds = this.safeList (responses, i, []);
            for (let j = 0; j < cfds.length; j++) {
                const cfd = cfds[j];
                const conid = this.safeString (cfd, 'conid') as string;
                entries[conid] = cfd;
            }
        }
        const detailMarkets: List = await this.fetchSecWithDetails (entries);
        // keep the order of options.fetchMarkets.cfdExchanges, the first exchange wins the plain symbol on collisions
        const result = [];
        const detailMarketsLength = detailMarkets.length;
        for (let i = 0; i < cfdExchanges.length; i++) {
            const cfdExchange: string = this.safeString (cfdExchanges, i, '');
            for (let j = 0; j < detailMarketsLength; j++) {
                const listingExchange: string = this.safeString (detailMarkets[j], 'listingExchange', '');
                if (listingExchange === cfdExchange) {
                    result.push (this.safeDict (detailMarkets, j));
                }
            }
        }
        return this.parseMarkets (result);
    }

    /**
     * @method
     * @name interactivebrokers#fetchBondMarkets
     * @description retrieves the bonds of the issuers of options.fetchMarkets.bondSymbols, narrowed by options.fetchMarkets.bondFilters
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-contract-symbols-from-body
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-bond-filters
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-contracts/get-info-and-rules
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchBondMarkets (params: Dict = {}): Promise<Market[]> {
        const entries: Dict = {};
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const bondSymbols = this.safeList (options, 'bondSymbols', []);
        const bondFilters = this.safeDict (options, 'bondFilters', {});
        const searchPromises = [];
        for (let i = 0; i < bondSymbols.length; i++) {
            const searchRequest: Dict = {
                'symbol': this.safeString (bondSymbols, i, ''),
                'secType': 'BOND',
            };
            searchPromises.push (this.marketsEndpointCall (this.extend (searchRequest, params), 'webapiPostV1ApiIserverSecdefSearch', []));
            //
            //     [
            //         {
            //             "issuers": [
            //                 { "id": "e1359061", "name": "United States Treasury" },
            //                 { "id": "e3773654", "name": "United States Treasury Floating Rate Note" }
            //             ],
            //             "bondid": 0,
            //             "conid": "2147483647",
            //             "companyHeader": "Government Fixed Income",
            //             "sections": [ { "secType": "BOND" } ]
            //         }
            //     ]
            //
        }
        const searchResults: List = await Promise.all (searchPromises);
        // the filters are sent as columnId:value pairs joined by a comma, e.g. 29:Notes,27:202701
        const filterIds = Object.keys (bondFilters);
        const filterParts = [];
        for (let i = 0; i < filterIds.length; i++) {
            const filterId = filterIds[i];
            const filterValue: string = this.safeString (bondFilters, filterId, '');
            filterParts.push (filterId + ':' + filterValue);
        }
        const filterPartsLength = filterParts.length;
        const contractPromises = [];
        for (let i = 0; i < searchResults.length; i++) {
            const searchResult = this.safeList (searchResults, i, []);
            for (let j = 0; j < searchResult.length; j++) {
                const issuers = this.safeList (searchResult[j], 'issuers', []);
                for (let k = 0; k < issuers.length; k++) {
                    const contractsRequest: Dict = {
                        'sectype': 'BOND',
                        'issuerId': this.safeString (issuers[k], 'id'),
                    };
                    if (filterPartsLength > 0) {
                        contractsRequest['filters'] = filterParts.join (',');
                    }
                    contractPromises.push (this.marketsEndpointCall (contractsRequest, 'webapiGetV1ApiIserverSecdefInfo', []));
                }
            }
        }
        const contractResults: List = await Promise.all (contractPromises);
        //
        //  [
        //    {
        //        "conid": 15960430,
        //        "symbol": "US-T",
        //        "secType": "BOND",
        //        "exchange": "SMART",
        //        "listingExchange": "BONDDESKG",
        //        "right": "?",
        //        "strike": "0",
        //        "currency": "USD",
        //        "cusip": "912810EY0",
        //        "coupon": "6.5",
        //        "desc1": "US-T",
        //        "desc2": "GOVT 6.5 Nov15'26 912810EY0 WR",
        //        "maturityDate": "20261115",
        //        "multiplier": 0,
        //        "tradingClass": "US-T",
        //        "validExchanges": "SMART",
        //        "incrementRules": [
        //            {
        //                "lowerEdge": 0,
        //                "increment": 0.001
        //            }
        //        ],
        //        "displayRule": {
        //            "magnification": 0,
        //            "displayRuleStep": [
        //                {
        //                    "decimalDigits": 3,
        //                    "lowerEdge": 0,
        //                    "wholeDigits": 4
        //                }
        //            ]
        //        },
        //        "time": 11,
        //        "chineseName": "&#x7F8E;&#x56FD;&#x4E2D;&#x957F;&#x671F;&#x56FD;&#x503A;",
        //        "allExchanges": "BONDDESKG,VALUBONDG,CITADEL,VIRTBONDG,TRADEWEBG,TRACE,BONDSCOM,JPMCUSG",
        //        "countryCode": "US",
        //        "name": "US-T",
        //        "assetClass": "BOND",
        //        "expiry": null,
        //        "lastTradingDay": null,
        //        "group": null,
        //        "putOrCall": null,
        //        "sector": null,
        //        "sectorGroup": null,
        //        "ticker": "US-T",
        //        "undConid": 0,
        //        "type": "Govt",
        //        "hasOptions": false,
        //        "bondName": "US-T Govt Bond 6.5 IBCID15960430",
        //        "fullName": "US-T Govt Bond 6.5 Nov15'26",
        //        "bond": {
        //            "t": "Govt",
        //            "t2": "Bond",
        //            "taxSt": null,
        //            "descr": "T 6 1/2 11/15/26",
        //            "prt": null,
        //            "descLabel": "T 6 1/2 11/15/26",
        //            "countryOfIssue": "US",
        //            "principalValue": 1000,
        //            "principalValueCurr": "USD",
        //            "announceDate": "47121231",
        //            "issueDate": "19961115",
        //            "maturityDate": "20261115",
        //            "payPrincipalOnMaturity": "T",
        //            "notes": "TENDERS ACCEPTED: $10000MM.                                                     LISTED: NYSE/AMEX. AMT REPURCH THRU DEBT BUYBACKS:$0MM-8/21/00, $10MM-11/13/00, $30MM-1/22/01, $155MM-3/26/01, $130MM-5/21/01, $175MM-7/23/01, $103MM-10/22/01, $20MM-12/17/01, $10MM-04/29/02.",
        //            "issueAmount": 11493000000,
        //            "openAmount": 10860000000,
        //            "initialPrice": 98.457001,
        //            "bondType": "Govt",
        //            "isPuttable": "F",
        //            "isCallable": "N",
        //            "bf": "F",
        //            "isSoftCall": "F",
        //            "couponType": "FIXED",
        //            "adjP": null,
        //            "redempVal": null,
        //            "calcType": "STREET CONVENTION",
        //            "flag144A": "N",
        //            "discl144A": "N",
        //            "regS": "N",
        //            "accredInv": "N",
        //            "secRestrict": "0",
        //            "dtcEligible": "Y",
        //            "dtcRegistred": "Y",
        //            "custEligible": {
        //                "value": "Y",
        //                "ilr": null
        //            },
        //            "nc": null,
        //            "assetBackedFootNote": "N",
        //            "unratedFootNote": "Y",
        //            "redemptionFootNote": "N",
        //            "ics": null,
        //            "xlst": "Y",
        //            "trace": "Y",
        //            "tflt": null,
        //            "isCalled": "N",
        //            "bcdt": null,
        //            "bcpx": null,
        //            "isDefaulted": " ",
        //            "inds": null,
        //            "indg": null,
        //            "indsg": null,
        //            "mdDs": null,
        //            "mdON": null,
        //            "mdBT": null,
        //            "mdDtC": null,
        //            "mdSC": null,
        //            "mdSn": null,
        //            "mdOT": null,
        //            "mrDs": null,
        //            "bcd": null,
        //            "bcc": null,
        //            "bpc": null,
        //            "bs": "F",
        //            "brp": 100,
        //            "brf": null,
        //            "bmwc": null,
        //            "mard": null,
        //            "marp": null,
        //            "mdd": null,
        //            "memd": null,
        //            "mf": null,
        //            "mlc": null,
        //            "mrrd": null,
        //            "mrrp": null,
        //            "mr": null,
        //            "mtc": null,
        //            "mwi": null,
        //            "mguar": null,
        //            "mbab": null,
        //            "bbMktIss": "US GOVT",
        //            "brc": "USD",
        //            "bscp": null,
        //            "bsdt": null,
        //            "bt": null,
        //            "sink": null,
        //            "conversionOpt": [],
        //            "embeddedOpt": [],
        //            "collateralType": null,
        //            "issueRating": [
        //                {
        //                    "agency": "MIKUNI",
        //                    "ratingValue": " ",
        //                    "outlook": null,
        //                    "ratingWatch": null
        //                },
        //                ...
        //            ],
        //            "coupon": [
        //                {
        //                    "df": 19961115,
        //                    "dt": "20261115",
        //                    "dateCalcParams": {
        //                        "dayCountRule": "ACT/ACT",
        //                        "frequency": 2,
        //                        "payDateRule": "1"
        //                    },
        //                    "cfTable": {
        //                        "cf": [
        //                            {
        //                                "cd": 20060515,
        //                                "ip": 0,
        //                                "pp": 0
        //                            },
        //                            ...,
        //                            {
        //                                "cd": 20261115,
        //                                "ip": 32500,
        //                                "pp": 1000000
        //                            }
        //                        ]
        //                    },
        //                    "floater": null,
        //                    "rate": 6.5,
        //                    "intAtMatMethod": null,
        //                    "pik": "F",
        //                    "firstDate": 19970515,
        //                    "firstAccrDate": 19961115,
        //                    "prevDate": null,
        //                    "secondDate": 19971115,
        //                    "ncpdt": 20261115,
        //                    "cpc": "USD"
        //                }
        //            ],
        //            "payInKind": [],
        //            "si": [
        //                {
        //                    "is": "ISIN",
        //                    "id": "US912810EY02"
        //                }
        //            ],
        //            "bondContract": [
        //                {
        //                    "o": 15960430,
        //                    "u": null,
        //                    "p": 62614,
        //                    "i": "US-T",
        //                    "rr": 0,
        //                    "ctl": null,
        //                    "t": null,
        //                    "d": null,
        //                    "cb": null,
        //                    "pset": null,
        //                    "hb": [
        //                        {
        //                            "n": "TSRYS4493816",
        //                            "c": null,
        //                            "b": null,
        //                            "r": null,
        //                            "l": null,
        //                            "mc": null,
        //                            "mt": 1000,
        //                            "p": null,
        //                            "e": null,
        //                            "mx": 1000,
        //                            "quotingConvention": 1,
        //                            "cleanOrDirty": "C"
        //                        },
        //                        {
        //                            "n": "T 6 1/2 11/15/26",
        //                            "c": null,
        //                            "b": null,
        //                            "r": null,
        //                            "l": null,
        //                            "mc": null,
        //                            "mt": 1000,
        //                            "p": null,
        //                            "e": null,
        //                            "mx": 1000,
        //                            "quotingConvention": 1,
        //                            "cleanOrDirty": "C"
        //                        }
        //                    ],
        //                    "rcg": null,
        //                    "er": null,
        //                    "rc": null
        //                }
        //            ],
        //            "c": null,
        //            "pa": null,
        //            "ui": null,
        //            "guarantorId": null,
        //            "id": "a23607448",
        //            "is": null
        //        },
        //        "isEventContract": false
        //    }
        //  ]
        //
        for (let i = 0; i < contractResults.length; i++) {
            const contracts = this.safeList (contractResults, i, []);
            for (let j = 0; j < contracts.length; j++) {
                const contract = contracts[j];
                const conid = this.safeString (contract, 'conid');
                if (conid !== undefined) {
                    entries[conid] = contract;
                }
            }
        }
        const detailMarkets: List = await this.fetchSecWithDetails (entries);
        const markets: Market[] = this.parseMarkets (detailMarkets);
        // bonds sharing the issuer, coupon and maturity (e.g. a bill and a strip) are told apart by the conid, e.g. US-T-270215-265342934.SMART/USD
        const seen: Dict = {};
        const result: Market[] = [];
        for (let i = 0; i < markets.length; i++) {
            let market: Dict = this.extend ({}, markets[i]);
            let symbol: string = this.safeString (market, 'symbol', '');
            if (symbol in seen) {
                const marketBase: string = this.safeString (market, 'base', '');
                const marketId: string = this.safeString (market, 'id', '');
                const marketQuote: string = this.safeString (market, 'quote', '');
                const listingExchange: string = this.safeString (this.safeDict (market, 'info', {}), 'exchange', 'SMART');
                const base = marketBase + '-' + marketId;
                symbol = base + '.' + listingExchange + '/' + marketQuote;
                market = this.extend (market, {
                    'symbol': symbol,
                    'base': base,
                });
            }
            seen[symbol] = true;
            result.push (market as Market);
        }
        return result;
    }

    async fetchStockMarkets (params: Dict = {}): Promise<Market[]> {
        const entries: Dict = {};
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const exchangesDict = this.safeDict (options, 'exchanges', {});
        const stockExchanges = this.safeList (exchangesDict, 'STK', []);
        for (let j = 0; j < stockExchanges.length; j++) {
            const exchange: string = this.safeString (stockExchanges, j, '');
            const stockRequest: Dict = {
                'exchange': exchange,
                'assetClass': 'STK',
            };
            const stocks: Dict[] = await this.marketsEndpointCall (this.extend (stockRequest, params), 'webapiGetV1ApiTrsrvAllConids', []) as Dict[];
            //
            //     [ { "ticker": "AAPL", "conid": 265598, "exchange": "NMS" } ]
            //
            for (let k = 0; k < stocks.length; k++) {
                const stock = stocks[k];
                const stockConid = this.safeString (stock, 'conid');
                if (stockConid !== undefined) {
                    entries[stockConid] = stock;
                }
            }
        }
        const markets: List = await this.fetchSecWithDetails (entries);
        return this.parseMarkets (markets);
    }

    async marketsEndpointCall (request: Dict, ep: string, defaultValue: Dict | List | undefined = undefined): Promise<Dict | List | undefined> {
        const opts = this.safeDict (this.options, 'fetchMarkets', {});
        const retries = this.safeInteger (opts, 'endpointRetries', 3);
        let retryDelay = this.safeInteger (opts, 'retryDelay', 1000);
        for (let i = 0; i < retries; i++) {
            const isLastRetry = (i >= retries - 1);
            try {
                if (ep === 'webapiPostV1ApiIserverScannerRun') {
                    retryDelay = Math.max (retryDelay, 1000);
                }
                const data = await this.ibkrRequestMarkets (request, ep);
                if (data !== undefined) {
                    return data;
                }
            } catch (e) {
                if ((e instanceof NullResponse) && (defaultValue !== undefined)) {
                    return defaultValue;
                }
                if (isLastRetry) {
                    throw e;
                }
                await this.sleep (retryDelay);
            }
        }
        return undefined;
    }

    async ibkrRequestMarkets (request: Dict, ep: string): Promise<Dict | List | undefined> {
        if (ep === 'webapiGetV1ApiTrsrvSecdef') {
            return await this.webapiGetV1ApiTrsrvSecdef (request);
        } else if (ep === 'webapiPostV1ApiIserverScannerRun') {
            return await this.webapiPostV1ApiIserverScannerRun (request);
        } else if (ep === 'webapiGetV1ApiTrsrvFutures') {
            return await this.webapiGetV1ApiTrsrvFutures (request);
        } else if (ep === 'webapiPostV1ApiIserverSecdefSearch') {
            return await this.webapiPostV1ApiIserverSecdefSearch (request);
        } else if (ep === 'webapiGetV1ApiTrsrvAllConids') {
            return await this.webapiGetV1ApiTrsrvAllConids (request);
        } else if (ep === 'webapiGetV1ApiIserverCurrencyPairs') {
            return await this.webapiGetV1ApiIserverCurrencyPairs (request);
        } else if (ep === 'webapiGetV1ApiIserverSecdefInfo') {
            return await this.webapiGetV1ApiIserverSecdefInfo (request);
        }
        return undefined;
    }

    override parseMarket (market: Dict): Market {
        //
        //    {
        //        "conid": 479624278,
        //        "symbol": "BTC", // "BTC", "EUR.USD",
        //        "incrementRules": [
        //            {
        //                "lowerEdge": 0,
        //                "increment": 0.25
        //            }
        //        ],
        //        "displayRule": {
        //            "magnification": 0,
        //            "displayRuleStep": [
        //                {
        //                    "decimalDigits": 2,
        //                    "lowerEdge": 0,
        //                    "wholeDigits": 4
        //                }
        //            ]
        //        },
        //        "currency": "USD",
        //        "time": 11,
        //        "chineseName": "&#x7F8E;&#x5143;",
        //        "allExchanges": "PAXOS",        // OTC, PAXOS, ...
        //        "listingExchange": "PAXOS",
        //        "countryCode": "US",
        //        "name": "Bitcoin cryptocurrency",
        //        "assetClass": "CRYPTO",     // CRYPTO, CASH ..
        //        "expiry": null,
        //        "lastTradingDay": null,
        //        "group": null,
        //        "putOrCall": null,
        //        "sector": null,
        //        "sectorGroup": null,
        //        "strike": "0",
        //        "ticker": "BTC",            // BTC, EUR
        //        "undConid": 0,
        //        "multiplier": 0,
        //        "type": "",
        //        "hasOptions": false,
        //        "fullName": "BTC",          // BTC, EUR.USD
        //        "isEventContract": false,
        //        "companyHeader": "Bitcoin cryptocurrency",  // in CRYPTO
        //        "companyName": "Bitcoin cryptocurrency",    // in CRYPTO
        //        "description": null,                        // in CRYPTO
        //        "restricted": null,                         // in CRYPTO
        //        "sections": [                               // in CRYPTO
        //            {
        //                "secType": "CRYPTO",
        //                "exchange": "PAXOS;"
        //            }
        //        ],
        //        "isUS": true,                               // in Stock
        //        "exchange": "NYSE",                         // in Stock
        //        "ccyPair": "EUR",                           // in Forex
        //    }
        //
        // perp-style future (FUT): "ticker": "BIP", "assetClass": "FUT", "listingExchange": "COINDERIV", "multiplier": 0.01, "expiry": "20301220", "undConid": 805366629
        // dated future (FUT): "ticker": "MBT", "assetClass": "FUT", "listingExchange": "CME", "multiplier": 0.1, "expiry": "20261127", "expirationDate": 20261127
        // cfd (CFD): "ticker": "AAPL", "assetClass": "CFD", "listingExchange": "IBUSCFD", "multiplier": 0, "undConid": 265598, "fullName": "APPLE INC CFD"
        // bond (BOND):
        //
        //    {
        //        "conid": 15960430,
        //        "symbol": "US-T",
        //        "secType": "BOND",
        //        "exchange": "SMART",
        //        "listingExchange": "BONDDESKG",
        //        "right": "?",
        //        "strike": "0",
        //        "currency": "USD",
        //        "cusip": "912810EY0",
        //        "coupon": "6.5",
        //        "desc1": "US-T",
        //        "desc2": "GOVT 6.5 Nov15'26 912810EY0 WR",
        //        "maturityDate": "20261115",
        //        "multiplier": 0,
        //        "tradingClass": "US-T",
        //        "validExchanges": "SMART",
        //        "incrementRules": [
        //            {
        //                "lowerEdge": 0,
        //                "increment": 0.001
        //            }
        //        ],
        //        "displayRule": {
        //            "magnification": 0,
        //            "displayRuleStep": [
        //                {
        //                    "decimalDigits": 3,
        //                    "lowerEdge": 0,
        //                    "wholeDigits": 4
        //                }
        //            ]
        //        },
        //        "time": 11,
        //        "chineseName": "&#x7F8E;&#x56FD;&#x4E2D;&#x957F;&#x671F;&#x56FD;&#x503A;",
        //        "allExchanges": "BONDDESKG,VALUBONDG,CITADEL,VIRTBONDG,TRADEWEBG,TRACE,BONDSCOM,JPMCUSG",
        //        "countryCode": "US",
        //        "name": "US-T",
        //        "assetClass": "BOND",
        //        "expiry": null,
        //        "lastTradingDay": null,
        //        "group": null,
        //        "putOrCall": null,
        //        "sector": null,
        //        "sectorGroup": null,
        //        "ticker": "US-T",
        //        "undConid": 0,
        //        "type": "Govt",
        //        "hasOptions": false,
        //        "bondName": "US-T Govt Bond 6.5 IBCID15960430",
        //        "fullName": "US-T Govt Bond 6.5 Nov15'26",
        //        "bond": {
        //            "t": "Govt",
        //            "t2": "Bond",
        //            "taxSt": null,
        //            "descr": "T 6 1/2 11/15/26",
        //            "prt": null,
        //            "descLabel": "T 6 1/2 11/15/26",
        //            "countryOfIssue": "US",
        //            "principalValue": 1000,
        //            "principalValueCurr": "USD",
        //            "announceDate": "47121231",
        //            "issueDate": "19961115",
        //            "maturityDate": "20261115",
        //            "payPrincipalOnMaturity": "T",
        //            "notes": "TENDERS ACCEPTED: $10000MM.                                                     LISTED: NYSE/AMEX. AMT REPURCH THRU DEBT BUYBACKS:$0MM-8/21/00, $10MM-11/13/00, $30MM-1/22/01, $155MM-3/26/01, $130MM-5/21/01, $175MM-7/23/01, $103MM-10/22/01, $20MM-12/17/01, $10MM-04/29/02.",
        //            "issueAmount": 11493000000,
        //            "openAmount": 10860000000,
        //            "initialPrice": 98.457001,
        //            "bondType": "Govt",
        //            "isPuttable": "F",
        //            "isCallable": "N",
        //            "bf": "F",
        //            "isSoftCall": "F",
        //            "couponType": "FIXED",
        //            "adjP": null,
        //            "redempVal": null,
        //            "calcType": "STREET CONVENTION",
        //            "flag144A": "N",
        //            "discl144A": "N",
        //            "regS": "N",
        //            "accredInv": "N",
        //            "secRestrict": "0",
        //            "dtcEligible": "Y",
        //            "dtcRegistred": "Y",
        //            "custEligible": {
        //                "value": "Y",
        //                "ilr": null
        //            },
        //            "nc": null,
        //            "assetBackedFootNote": "N",
        //            "unratedFootNote": "Y",
        //            "redemptionFootNote": "N",
        //            "ics": null,
        //            "xlst": "Y",
        //            "trace": "Y",
        //            "tflt": null,
        //            "isCalled": "N",
        //            "bcdt": null,
        //            "bcpx": null,
        //            "isDefaulted": " ",
        //            "inds": null,
        //            "indg": null,
        //            "indsg": null,
        //            "mdDs": null,
        //            "mdON": null,
        //            "mdBT": null,
        //            "mdDtC": null,
        //            "mdSC": null,
        //            "mdSn": null,
        //            "mdOT": null,
        //            "mrDs": null,
        //            "bcd": null,
        //            "bcc": null,
        //            "bpc": null,
        //            "bs": "F",
        //            "brp": 100,
        //            "brf": null,
        //            "bmwc": null,
        //            "mard": null,
        //            "marp": null,
        //            "mdd": null,
        //            "memd": null,
        //            "mf": null,
        //            "mlc": null,
        //            "mrrd": null,
        //            "mrrp": null,
        //            "mr": null,
        //            "mtc": null,
        //            "mwi": null,
        //            "mguar": null,
        //            "mbab": null,
        //            "bbMktIss": "US GOVT",
        //            "brc": "USD",
        //            "bscp": null,
        //            "bsdt": null,
        //            "bt": null,
        //            "sink": null,
        //            "conversionOpt": [],
        //            "embeddedOpt": [],
        //            "collateralType": null,
        //            "issueRating": [
        //                {
        //                    "agency": "MIKUNI",
        //                    "ratingValue": " ",
        //                    "outlook": null,
        //                    "ratingWatch": null
        //                },
        //                ...
        //            ],
        //            "coupon": [
        //                {
        //                    "df": 19961115,
        //                    "dt": "20261115",
        //                    "dateCalcParams": {
        //                        "dayCountRule": "ACT/ACT",
        //                        "frequency": 2,
        //                        "payDateRule": "1"
        //                    },
        //                    "cfTable": {
        //                        "cf": [
        //                            {
        //                                "cd": 20060515,
        //                                "ip": 0,
        //                                "pp": 0
        //                            },
        //                            ...,
        //                            {
        //                                "cd": 20261115,
        //                                "ip": 32500,
        //                                "pp": 1000000
        //                            }
        //                        ]
        //                    },
        //                    "floater": null,
        //                    "rate": 6.5,
        //                    "intAtMatMethod": null,
        //                    "pik": "F",
        //                    "firstDate": 19970515,
        //                    "firstAccrDate": 19961115,
        //                    "prevDate": null,
        //                    "secondDate": 19971115,
        //                    "ncpdt": 20261115,
        //                    "cpc": "USD"
        //                }
        //            ],
        //            "payInKind": [],
        //            "si": [
        //                {
        //                    "is": "ISIN",
        //                    "id": "US912810EY02"
        //                }
        //            ],
        //            "bondContract": [
        //                {
        //                    "o": 15960430,
        //                    "u": null,
        //                    "p": 62614,
        //                    "i": "US-T",
        //                    "rr": 0,
        //                    "ctl": null,
        //                    "t": null,
        //                    "d": null,
        //                    "cb": null,
        //                    "pset": null,
        //                    "hb": [
        //                        {
        //                            "n": "TSRYS4493816",
        //                            "c": null,
        //                            "b": null,
        //                            "r": null,
        //                            "l": null,
        //                            "mc": null,
        //                            "mt": 1000,
        //                            "p": null,
        //                            "e": null,
        //                            "mx": 1000,
        //                            "quotingConvention": 1,
        //                            "cleanOrDirty": "C"
        //                        },
        //                        {
        //                            "n": "T 6 1/2 11/15/26",
        //                            "c": null,
        //                            "b": null,
        //                            "r": null,
        //                            "l": null,
        //                            "mc": null,
        //                            "mt": 1000,
        //                            "p": null,
        //                            "e": null,
        //                            "mx": 1000,
        //                            "quotingConvention": 1,
        //                            "cleanOrDirty": "C"
        //                        }
        //                    ],
        //                    "rcg": null,
        //                    "er": null,
        //                    "rc": null
        //                }
        //            ],
        //            "c": null,
        //            "pa": null,
        //            "ui": null,
        //            "guarantorId": null,
        //            "id": "a23607448",
        //            "is": null
        //        },
        //        "isEventContract": false
        //    }
        //
        const assetClass = this.safeString (market, 'assetClass');
        const isCrypto = (assetClass === 'CRYPTO');
        const isForex = (assetClass === 'CASH');
        const isStock = (assetClass === 'STK');
        const isBond = (assetClass === 'BOND');
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const baseTickerId = this.safeString2 (market, 'ticker', 'symbol') as string;
        let listingExchange = this.safeString2 (market, 'listingExchange', 'exchange', 'default');
        if (isBond) {
            // bonds trade across many venues (BONDDESKG, TRADEWEBG, ...) and are routed by SMART, the listing exchange is an arbitrary one of them
            listingExchange = this.safeString (market, 'exchange', 'SMART');
        }
        const name = this.safeString (market, 'name', '');
        const nameLower = name.toLowerCase ();
        // coinbase derivatives perp-style futures are listed as FUT with a far (2030) nominal expiry, they are rolled with a funding adjustment, so they are unified as swaps
        // cfds are undated, cash-settled linear contracts on a stock, etf or index, also unified as swaps
        // the other FUT contracts (CME and coinbase derivatives dated crypto futures) are unified as futures
        const isCfd = (assetClass === 'CFD');
        const isFut = (assetClass === 'FUT');
        const expirationDate = this.safeString2 (market, 'expirationDate', 'expiry'); // 20261127
        const isCoinbaseDerivatives = (listingExchange === 'COINDERIV');
        const isCme = (listingExchange === 'CME');
        const isCfe = (listingExchange === 'CFE');
        // checking for 'Perpetual' or 'Perp Style' in the name is weaker
        const isCoinbasePerp = isCoinbaseDerivatives && (expirationDate === '20301220'); // five year PERP cycle end
        const isPerpetual = isCoinbasePerp; // no other perp providers
        const isPerp = (isFut && isPerpetual) || isCfd;
        const isFuture = isFut && !isPerpetual;
        const isContract = isFuture || isPerp;
        const isSpot = !isContract;
        const id = this.safeString (market, 'conid');
        const quoteId = this.safeString (market, 'currency');
        const quote = this.safeCurrencyCode (quoteId);
        const incrementRules = this.safeList (market, 'incrementRules', []);
        const firstRule = this.safeDict (incrementRules, 0, {});
        const incrementTickSize = this.safeString (firstRule, 'increment');
        let amountPrecision: Str = undefined;
        if (isCrypto) {
            amountPrecision = this.safeString (options, 'cryptoAmountIncrement', '0.00000001');
        } else if (isForex) {
            amountPrecision = this.safeString (options, 'forexAmountIncrement', '1');
        } else if (isBond) {
            amountPrecision = this.safeString (options, 'bondAmountIncrement', '1');
        } else if (isContract) {
            amountPrecision = this.safeString (options, 'contractAmountIncrement', '1');
        } else {
            amountPrecision = this.safeString (options, 'stockAmountIncrement', '1');
        }
        const cryptoCoinbasePerpSymbols = this.safeDict (options, 'cryptoCoinbasePerpSymbols', {});
        const cryptoCmeFutureSymbols = this.safeDict (options, 'cryptoCmeFutureSymbols', {});
        const cryptoCboeFutureSymbols = this.safeDict (options, 'cryptoCboeFutureSymbols', {});
        let microNanoPrefix: string = '';
        let base: Str = this.safeCurrencyCode (baseTickerId);
        let contractSize: Str = undefined;
        let expiry: Int = undefined;
        if (isFut) {
            if (isCoinbaseDerivatives) {
                base = this.safeString (cryptoCoinbasePerpSymbols, baseTickerId, baseTickerId);
            } else if (isCme) {
                base = this.safeString (cryptoCmeFutureSymbols, baseTickerId, baseTickerId);
            } else if (isCfe) {
                base = this.safeString (cryptoCboeFutureSymbols, baseTickerId, baseTickerId);
            }
        }
        if (isPerp && !isCfd) {
            if (nameLower.startsWith ('nano ')) {
                microNanoPrefix = 'NANO.';
            }
            contractSize = this.safeString (market, 'multiplier'); // 0.01 BTC for BIP
        } else if (isFuture) {
            if (nameLower.startsWith ('nano ')) {
                microNanoPrefix = 'NANO.';
            } else if (nameLower.startsWith ('micro ')) {
                microNanoPrefix = 'MICRO.';
            } else if (name.indexOf ('New York Variant') !== -1) {
                microNanoPrefix = 'NEWYORK.';
            }
            contractSize = this.safeString (market, 'multiplier'); // 0.1 BTC for MBT, 5 BTC for BRR
            if (expirationDate !== undefined) {
                const expiryDatetime = expirationDate.slice (0, 4) + '-' + expirationDate.slice (4, 6) + '-' + expirationDate.slice (6, 8) + 'T00:00:00Z';
                expiry = this.parse8601 (expiryDatetime);
            }
        } else if (isBond) {
            // every bond of an issuer has the same ticker, the coupon and the maturity tell them apart, US-T-4.125-270131 (US-T-270114 without a coupon)
            base = baseTickerId;
            const coupon = this.safeString (market, 'coupon', ''); // "No Coupon" for bills and strips
            if ((coupon !== '') && (coupon.indexOf (' ') === -1)) {
                base = base + '-' + coupon;
            }
            const maturityDate = this.safeString (market, 'maturityDate'); // 20270131
            if (maturityDate !== undefined) {
                base = base + '-' + maturityDate.slice (2, 8);
            }
        } else if (isStock || isCfd) {
            // stock and cfd tickers are not currencies, skip commonCurrencies remapping, 'BRK B' -> 'BRK.B'
            const tickerParts = baseTickerId.split (' ');
            base = tickerParts.join ('.');
            if (isCfd) {
                contractSize = '1'; // one cfd is one share or index point, the multiplier is reported as 0 or 1
            }
        } else {
            if (!isSpot) {
                contractSize = this.safeString (this.options, 'defaultContractSize', '1');
            }
        }
        if ((base === undefined) || (quote === undefined)) {
            return undefined;
        }
        let symbol = base + '.' + microNanoPrefix + listingExchange + '/' + quote; // specific to IBKR
        let settleId: Str = undefined;
        let settle: Str = undefined;
        if (isContract) {
            settleId = quoteId;
            settle = quote;
            symbol = symbol + ':' + settle;
            if (isFuture) {
                symbol = symbol + '-' + this.yymmdd (expiry);
            }
        }
        let marketType = 'spot';
        if (isPerp) {
            marketType = 'swap';
        } else if (isFuture) {
            marketType = 'future';
        }
        const linear = isContract ? true : undefined;
        const inverse = isContract ? false : undefined;
        return this.safeMarketStructure ({
            'id': id,
            'symbol': symbol,
            'quote': quote,
            'quoteId': quoteId,
            'base': base,
            'baseId': baseTickerId,
            'settle': settle,
            'settleId': settleId,
            'type': marketType,
            'spot': isSpot,
            'margin': false,
            'swap': isPerp,
            'future': isFuture,
            'option': false,
            'active': true,
            'contract': isContract,
            'linear': linear,
            'inverse': inverse,
            'contractSize': this.parseNumber (contractSize),
            'expiry': expiry,
            'expiryDatetime': this.iso8601 (expiry),
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': this.parseNumber (amountPrecision),
                'price': this.parseNumber (incrementTickSize),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': undefined,
                    'max': undefined,
                },
                'price': {
                    'min': undefined,
                    'max': undefined,
                },
                'cost': {
                    'min': this.safeNumber (options, 'defaultMinCost', 1),
                    'max': undefined,
                },
            },
            'created': undefined,
            'info': market,
        });
    }

    /**
     * @method
     * @name interactivebrokers#fetchTickers
     * @description fetches price tickers for multiple markets, the first snapshot request only subscribes to the market data, so the request is retried until data arrives
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot
     * @param {string[]} symbols unified symbols of the markets to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.fields] comma-separated snapshot field ids, max 50
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTickers() requires a symbols argument');
        }
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized = this.marketSymbols (symbols);
        const [ fields, query ] = this.handleOptionAndParams (params, 'fetchTickers', 'fields');
        const fieldsList: Strings = this.safeStringList ([ fields ], [ 0 ]);
        let fieldsString = '';
        if (fieldsList !== undefined) {
            fieldsString = fieldsList.join (',');
        }
        const readyFields: string[] = [ '31', '84', '86' ];
        const response = await this.ibkrFetchSnapshot (symbolsNormalized, fieldsString, readyFields, query);
        //
        //     [
        //         {
        //             "31": "82838.50",
        //             "70": "85639.25",
        //             "71": "82209.75",
        //             "84": "82836.00",
        //             "85": "0.00018171",
        //             "86": "82843.75",
        //             "88": "0.27167244",
        //             "6509": "R",
        //             "7762": "78",
        //             "conidEx": "479624278",
        //             "_updated": 1791449398940,
        //             "conid": 479624278
        //         }
        //     ]
        //
        return this.parseTickers (response, symbolsNormalized);
    }

    /**
     * @method
     * @name interactivebrokers#ibkrFetchSnapshot
     * @description fetches a market data snapshot, the first snapshot request only subscribes to the market data, so the request is retried until data arrives
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot
     * @param {string[]} symbols unified market symbols
     * @param {string} fields comma-separated snapshot field ids
     * @param {string[]} readyFields the snapshot is ready once every item has at least one of these fields
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} the raw snapshot items
     */
    async ibkrFetchSnapshot (symbols: string[], fields: string, readyFields: string[], params: Dict = {}): Promise<List> {
        const conids: string[] = [];
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market (symbols[i]);
            conids.push (this.safeString (market, 'id', ''));
        }
        const options = this.safeDict (this.options, 'fetchTickers', {});
        const retries = this.safeInteger (options, 'retries', 5);
        const retryDelay = this.safeInteger (options, 'retryDelay', 500);
        const request: Dict = {
            'conids': conids.join (','),
            'fields': fields,
        };
        for (let i = 0; i <= retries; i++) {
            const response = await this.webapiGetV1ApiIserverMarketdataSnapshot (this.extend (request, params));
            if (this.ibkrSnapshotReady (response, readyFields) || (i >= retries)) {
                return response;
            }
            await this.sleep (retryDelay);
        }
        return [];
    }

    ibkrSnapshotReady (response: List, fieldIds: string[]): boolean {
        const numFields = fieldIds.length;
        if (Array.isArray (response)) {
            const numItems = response.length;
            if (numItems === 0) {
                return false;
            }
            for (let i = 0; i < numItems; i++) {
                let found = false;
                for (let j = 0; j < numFields; j++) {
                    if (this.safeString (response[i], fieldIds[j]) !== undefined) {
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    return false;
                }
            }
            return true;
        }
        return false;
    }

    /**
     * @method
     * @name interactivebrokers#fetchBidsAsks
     * @description fetches the bid and ask price and volume for multiple markets
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot
     * @param {string[]} symbols unified symbols of the markets to fetch the bids and asks for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.fields] comma-separated snapshot field ids, default '84,85,86,88'
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchBidsAsks (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchBidsAsks() requires a symbols argument');
        }
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized = this.marketSymbols (symbols);
        const fields = this.safeString (params, 'fields', '84,85,86,88');
        const query = this.omit (params, 'fields');
        const response = await this.ibkrFetchSnapshot (symbolsNormalized, fields, [ '84', '86' ], query);
        //
        //     [ { "84": "82836.00", "85": "0.00018171", "86": "82843.75", "88": "0.27167244", "conidEx": "479624278", "_updated": 1791449398940, "conid": 479624278 } ]
        //
        return this.parseTickers (response, symbolsNormalized);
    }

    /**
     * @method
     * @name interactivebrokers#fetchLastPrices
     * @description fetches the last price for multiple markets
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot
     * @param {string[]} symbols unified symbols of the markets to fetch the last prices for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [last price structures]{@link https://docs.ccxt.com/?id=last-price-structure}
     */
    override async fetchLastPrices (symbols: Strings = undefined, params: Dict = {}): Promise<LastPrices> {
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchLastPrices() requires a symbols argument');
        }
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized = this.marketSymbols (symbols);
        const response = await this.ibkrFetchSnapshot (symbolsNormalized, '31', [ '31' ], params);
        //
        //     [ { "31": "82838.50", "conidEx": "479624278", "_updated": 1791449398940, "conid": 479624278 } ]
        //
        return this.parseLastPrices (response, symbolsNormalized);
    }

    override parseLastPrice (entry: Dict, market: Market = undefined): LastPrice {
        const marketId = this.safeString (entry, 'conid');
        const resolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (entry, '_updated');
        return {
            'symbol': resolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'price': this.parseNumber (this.ibkrParseValue (this.safeString (entry, '31'))),
            'side': undefined,
            'info': entry,
        };
    }

    /**
     * @method
     * @name interactivebrokers#fetchMarkPrices
     * @description fetches the mark price for multiple markets
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot
     * @param {string[]} symbols unified symbols of the markets to fetch the mark prices for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchMarkPrices (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchMarkPrices() requires a symbols argument');
        }
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized = this.marketSymbols (symbols);
        const response = await this.ibkrFetchSnapshot (symbolsNormalized, '7635', [ '7635' ], params);
        //
        //     [ { "7635": "82840.25", "conidEx": "479624278", "_updated": 1791449398940, "conid": 479624278 } ]
        //
        return this.parseTickers (response, symbolsNormalized);
    }

    /**
     * @method
     * @name interactivebrokers#fetchOpenInterests
     * @description retrieves the open interest of multiple futures or swap markets
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot
     * @param {string[]} symbols unified symbols of the markets to fetch the open interest for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [open interest structures]{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterests (symbols: Strings = undefined, params: Dict = {}): Promise<OpenInterests> {
        if (symbols === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOpenInterests() requires a symbols argument');
        }
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized = this.marketSymbols (symbols);
        for (let i = 0; i < symbolsNormalized.length; i++) {
            const market = this.market (symbolsNormalized[i]);
            if (!market['contract']) {
                throw new BadRequest (this.id + ' fetchOpenInterests() supports contract markets only, ' + market['symbol'] + ' is not a contract market');
            }
        }
        // 7697 futures open interest, 7638 option open interest, 31 last price for the open interest value
        const response = await this.ibkrFetchSnapshot (symbolsNormalized, '31,7697,7638', [ '7697', '7638' ], params);
        //
        //     [ { "31": "82838.50", "7697": "12345", "conidEx": "770561201", "_updated": 1791449398940, "conid": 770561201 } ]
        //
        return this.parseOpenInterests (this.toArray (response), symbolsNormalized);
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        const marketId = this.safeString (interest, 'conid');
        const resolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (interest, '_updated');
        const openInterest = this.ibkrParseValue (this.safeString2 (interest, '7697', '7638'));
        const last = this.ibkrParseValue (this.safeString (interest, '31'));
        const contractSize = this.safeString (resolved, 'contractSize');
        let openInterestValue: Str = undefined;
        if ((openInterest !== undefined) && (last !== undefined) && (contractSize !== undefined)) {
            openInterestValue = Precise.stringMul (Precise.stringMul (openInterest, contractSize), last);
        }
        return this.safeOpenInterest ({
            'symbol': resolved['symbol'],
            'openInterestAmount': this.parseNumber (openInterest),
            'openInterestValue': this.parseNumber (openInterestValue),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': interest,
        }, resolved);
    }

    /**
     * @method
     * @name interactivebrokers#fetchStatus
     * @description the status of the brokerage session, 'ok' when authenticated and connected
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-session/get-brokerage-status
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure]{@link https://docs.ccxt.com/?id=exchange-status-structure}
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        await this.authenticate ();
        const response = await this.webapiPostV1ApiIserverAuthStatus (params);
        //
        //     {
        //         "authenticated": true,
        //         "competing": false,
        //         "connected": true,
        //         "message": "",
        //         "MAC": "12:B:B3:23:BF:A0",
        //         "serverInfo": { "serverName": "JifN19053", "serverVersion": "Build 10.25.0p, Dec 5, 2023 5:48:12 PM" },
        //         "fail": ""
        //     }
        //
        const authenticated = this.safeBool (response, 'authenticated', false);
        const connected = this.safeBool (response, 'connected', false);
        const status = (authenticated && connected) ? 'ok' : 'error';
        return {
            'status': status,
            'updated': undefined,
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    ibkrParseValue (value: Str): Str {
        // snapshot values are formatted strings: "C82838.50" (prior close), "H1.2" (halted), "+1.04", "1.5%", "1M", "1,234", "$11,000K" (bond sizes, the principal amount)
        if ((value === undefined) || (value === '') || (value === 'N/A')) {
            return undefined;
        }
        const valueParts = value.split (',');
        let result: string = valueParts.join ('');
        if (result.startsWith ('C') || result.startsWith ('H') || result.startsWith ('+') || result.startsWith ('$')) {
            result = result.slice (1);
        }
        if (result.endsWith ('%')) {
            result = result.slice (0, result.length - 1);
        }
        let multiplier: Str = undefined;
        if (result.endsWith ('K')) {
            multiplier = '1000';
        } else if (result.endsWith ('M')) {
            multiplier = '1000000';
        } else if (result.endsWith ('B')) {
            multiplier = '1000000000';
        }
        if (multiplier !== undefined) {
            return Precise.stringMul (result.slice (0, result.length - 1), multiplier);
        }
        if (result === '') {
            return undefined;
        }
        return result;
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'conid');
        const resolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (ticker, '_updated');
        let last = this.ibkrParseValue (this.safeString (ticker, '7296')); // 31 might contain symbol
        if (last === undefined) {
            // if precise fields are not provided, use generic "last price" field
            last = this.ibkrParseValue (this.safeString (ticker, '31'));
        }
        return this.safeTicker ({
            'symbol': resolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': this.ibkrParseValue (this.safeString (ticker, '70')),
            'low': this.ibkrParseValue (this.safeString (ticker, '71')),
            'bid': this.ibkrParseValue (this.safeString (ticker, '84')),
            'bidVolume': this.ibkrParseValue (this.safeString (ticker, '88')),
            'ask': this.ibkrParseValue (this.safeString (ticker, '86')),
            'askVolume': this.ibkrParseValue (this.safeString (ticker, '85')),
            'vwap': undefined,
            'open': this.ibkrParseValue (this.safeString (ticker, '7295')),
            'close': last,
            'last': last,
            'previousClose': this.ibkrParseValue (this.safeString (ticker, '7741')),
            'change': this.ibkrParseValue (this.safeString (ticker, '82')),
            'percentage': this.ibkrParseValue (this.safeString (ticker, '83')),
            'average': undefined,
            'baseVolume': this.ibkrParseValue (this.safeString (ticker, '7762')),
            'quoteVolume': undefined,
            'markPrice': this.ibkrParseValue (this.safeString (ticker, '7635')),
            'indexPrice': undefined,
            'info': ticker,
        }, resolved);
    }

    /**
     * @method
     * @name interactivebrokers#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-market-data/get-md-history
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch, max 1000
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.outsideRth] include data outside regular trading hours
     * @param {string} [params.source] 'Last', 'Bid_Ask' or 'Midpoint'
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        let maxLimit: int = 1000;
        const configuredLimit = this.safeInteger (this.safeDict (this.options, 'fetchOHLCV', {}), 'limit');
        if (configuredLimit !== undefined) {
            maxLimit = configuredLimit;
        }
        let requestLimit: int = maxLimit;
        if (limit !== undefined) {
            requestLimit = Math.min (limit, maxLimit);
        }
        const duration: int = this.parseTimeframe (timeframe);
        const request: Dict = {
            'conid': market['id'],
            'bar': this.safeString (this.timeframes, timeframe, timeframe),
        };
        if (since !== undefined) {
            // startTime is exclusive, the first returned bar opens strictly after it, so the request starts one bar earlier
            // and the extra leading bar is removed by filterBySinceLimit in parseOHLCVs
            request['startTime'] = this.ibkrFormatTime (since - duration * 1000);
            request['direction'] = '1'; // forward from startTime, by default startTime is the end of the range
            if (limit !== undefined) {
                if (limit < maxLimit) {
                    requestLimit = limit + 1;
                }
            }
        }
        request['period'] = this.ibkrPeriod (duration, requestLimit);
        const response = await this.webapiGetV1ApiIserverMarketdataHistory (this.extend (request, params));
        //
        //     {
        //         "points": 99,
        //         "startTime": "20261007-18:20:00",
        //         "data": [
        //             { "o": 336.94, "c": 336.89, "h": 336.97, "l": 336.85, "v": 1164.625, "t": 1791397200000 }
        //         ],
        //         ...
        //     }
        //
        const data = this.safeList (response, 'data', []);
        return this.parseOHLCVs (data, market, timeframe, since, limit);
    }

    ibkrPeriod (duration: int, limit: int): string {
        // duration of one bar in seconds, the period is expressed in the largest fitting unit
        const total = duration * limit;
        if (duration < 3600) {
            return this.numberToString (this.parseToInt (total / 60)) + 'min';
        } else if (duration < 86400) {
            return this.numberToString (this.parseToInt (total / 3600)) + 'h';
        } else if (duration < 604800) {
            return this.numberToString (this.parseToInt (total / 86400)) + 'd';
        } else if (duration < 2592000) {
            return this.numberToString (this.parseToInt (total / 604800)) + 'w';
        }
        // monthly bars, long month periods (e.g. "1000m") are rejected with "Chart data unavailable", so they are expressed in years
        const months = this.parseToInt (total / 2592000);
        if (months <= 12) {
            return this.numberToString (months) + 'm';
        }
        const years = Math.min (this.parseToInt ((months + 11) / 12), 15); // 15y is the documented maximum period
        return this.numberToString (years) + 'y';
    }

    ibkrFormatTime (timestamp: int): string {
        // YYYYMMDD-hh:mm:ss in UTC
        const iso = this.iso8601 (timestamp) as string;
        return this.yyyymmdd (timestamp, '') + '-' + iso.slice (11, 19);
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        return [
            this.safeInteger (ohlcv, 't'),
            this.safeNumber (ohlcv, 'o'),
            this.safeNumber (ohlcv, 'h'),
            this.safeNumber (ohlcv, 'l'),
            this.safeNumber (ohlcv, 'c'),
            this.safeNumber (ohlcv, 'v'),
        ];
    }

    /**
     * @method
     * @name interactivebrokers#fetchAccounts
     * @description fetch all the accounts associated with a profile
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-all-accounts
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'privateGetPortfolioAccounts' (default) or 'privateGetPortfolioSubaccounts'
     * @returns {object[]} a list of [account structures]{@link https://docs.ccxt.com/?id=account-structure}
     */
    override async fetchAccounts (params: Dict = {}): Promise<Account[]> {
        // as required by IBKR, iserver/accounts must be called at least once before any other trading endpoint
        const portfolioAccounts: List = await this.fetchPortfolioAccounts (params);
        const accountsById = this.indexBy (portfolioAccounts, 'accountId');
        const accountIds = Object.keys (accountsById);
        const length = accountIds.length;
        if (length === 0) {
            throw new ExchangeError ('No tradingaccount IDs found for the user');
        }
        if (this.safeString (this.options, 'accountId') === undefined) {
            if (length === 1) {
                this.options['accountId'] = accountIds[0];
            } else {
                throw new ExchangeError ('Multiple account IDs found, please set .options["accountId"] to desired one from: ' + accountIds.join (', '));
            }
        }
        const accounts: Account[] = [];
        for (let i = 0; i < portfolioAccounts.length; i++) {
            accounts.push (this.parseAccount (this.extend ({}, portfolioAccounts[i])));
        }
        return accounts;
    }

    override parseAccount (account: Dict): Account {
        //
        //     {
        //         "id": "U3449298",
        //         "accountId": "U3449298",
        //         "accountVan": "U3449298",
        //         "accountTitle": "John Doe",
        //         "displayName": "John Doe",
        //         "accountAlias": null,
        //         "accountStatus": "1646607600000",
        //         "currency": "USD",
        //         "type": "INDIVIDUAL",
        //         "tradingType": "STKNOPT",
        //         ...
        //     }
        //
        const currencyId = this.safeString (account, 'currency');
        return {
            'id': this.safeString2 (account, 'accountId', 'id'),
            'type': this.safeStringLower (account, 'type'),
            'code': this.safeCurrencyCode (currencyId),
            'info': account,
            'name': this.safeString (account, 'accountTitle'),
        };
    }

    /**
     * @method
     * @name interactivebrokers#fetchServiceAccounts
     * @description fetch the accounts the user has trading access to, must be called before modifying an order or querying open orders
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-accounts/get-brokerage-accounts
     * @ignore
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the raw response from the exchange
     */
    async fetchServiceAccounts (params: Dict = {}): Promise<Dict> {
        const response = await this.webapiGetV1ApiIserverAccounts (params);
        //
        //    {
        //        "accounts": [
        //            "U3448646"
        //        ],
        //        "acctProps": {
        //            "U3448646": {
        //                "hasChildAccounts": false,
        //                "supportsCashQty": true,
        //                "liteUnderPro": false,
        //                "noFXConv": false,
        //                "isProp": false,
        //                "supportsFractions": true,
        //                "allowCustomerTime": false,
        //                "autoFx": false
        //            }
        //        },
        //        "aliases": {
        //            "U3448646": "U3448646"
        //        },
        //        "allowFeatures": {
        //            "showGFIS": true,
        //            "showEUCostReport": false,
        //            "allowEventContract": true,
        //            "allowFXConv": true,
        //            "allowFinancialLens": false,
        //            "allowMTA": true,
        //            "allowTypeAhead": true,
        //            "allowEventTrading": true,
        //            "snapshotRefreshTimeout": 30,
        //            "liteUser": false,
        //            "showWebNews": true,
        //            "research": true,
        //            "debugPnl": true,
        //            "showTaxOpt": true,
        //            "showImpactDashboard": true,
        //            "allowDynAccount": false,
        //            "allowCrypto": false,
        //            "allowFA": false,
        //            "allowLiteUnderPro": false,
        //            "allowedAssetTypes": "STK,CFD,OPT,FOP,WAR,FUT,BAG,PDC,CASH,IND,BOND,BILL,FUND,SLB,News,CMDTY,IOPT,ICU,ICS,PHYSS,CRYPTO",
        //            "restrictTradeSubscription": false,
        //            "showUkUserLabels": true,
        //            "sideBySide": true
        //        },
        //        "chartPeriods": {
        //            "STK": [ "*" ],
        //            "CFD": [ "*" ],
        //            "OPT": [ "2h", "1d", "2d", "1w", "1m" ],
        //            "FOP": [ "2h", "1d", "2d", "1w", "1m" ],
        //            "WAR": [ "*" ],
        //            "IOPT": [ "*" ],
        //            "FUT": [ "*" ],
        //            "CASH": [ "*" ],
        //            "IND": [ "*" ],
        //            "BOND": [ "*" ],
        //            "FUND": [ "*" ],
        //            "CMDTY": [ "*" ],
        //            "PHYSS": [ "*" ],
        //            "CRYPTO": [ "*" ]
        //        },
        //        "groups": [],
        //        "profiles": [],
        //        "selectedAccount": "U3448646",
        //        "serverInfo": {
        //            "serverName": "JifZ26071",
        //            "serverVersion": "Build 10.50.1a, Sep 23, 2026 1:23:38 PM"
        //        },
        //        "sessionId": "6ac5c713.0000037a",
        //        "isFT": false,
        //        "isPaper": false
        //    }
        //
        return response;
    }

    /**
     * @method
     * @name interactivebrokers#fetchPortfolioAccounts
     * @description fetch the accounts for which the user can view position and account information
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-all-accounts
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-all-subaccounts
     * @ignore
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.method] 'privateGetPortfolioAccounts' (default) or 'privateGetPortfolioSubaccounts'
     * @returns {object[]} the raw response from the exchange
     */
    async fetchPortfolioAccounts (params: Dict = {}): Promise<List> {
        await this.authenticate ();
        const [ method, query ] = this.handleOptionAndParams (params, 'fetchPortfolioAccounts', 'method', 'privateGetPortfolioAccounts');
        if (method === 'privateGetPortfolioSubaccounts') {
            const subaccounts: List = await this.webapiGetV1ApiPortfolioSubaccounts (query);
            return subaccounts;
        }
        const response: List = await this.webapiGetV1ApiPortfolioAccounts (query);
        //
        //    [
        //        {
        //            "id": "U3448646",
        //            "PrepaidCrypto-Z": false,
        //            "PrepaidCrypto-P": true,
        //            "brokerageAccess": true,
        //            "accountId": "U3448646",
        //            "accountVan": "U3448646",
        //            "accountTitle": "Toma Todua",
        //            "displayName": "Toma Todua",
        //            "accountAlias": null,
        //            "accountStatus": 1646607600000,
        //            "currency": "USD",
        //            "type": "INDIVIDUAL",
        //            "tradingType": "STKNOPT",
        //            "businessType": "INDEPENDENT",
        //            "category": "",
        //            "ibEntity": "IBLLC-US",
        //            "faclient": false,
        //            "clearingStatus": "O",
        //            "covestor": false,
        //            "noClientTrading": false,
        //            "trackVirtualFXPortfolio": true,
        //            "acctCustType": "INDIVIDUAL",
        //            "parent": {
        //                "mmc": [],
        //                "accountId": "",
        //                "isMParent": false,
        //                "isMChild": false,
        //                "isMultiplex": false
        //            },
        //            "desc": "U3448646"
        //        }
        //    ]
        //
        return response;
    }

    /**
     * @method
     * @name interactivebrokers#switchToAccount
     * @description switch the active account (for users with multiple accounts)
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-accounts/set-active-account
     * @ignore
     * @param {string} accountId the account id to switch to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the raw response from the exchange
     */
    async switchToAccount (accountId: string, params: Dict = {}): Promise<Dict> {
        if (accountId === undefined) {
            throw new ArgumentsRequired (this.id + ' switchToAccount() requires an accountId argument');
        }
        const request: Dict = {
            'acctId': accountId,
        };
        await this.authenticate ();
        const response = await this.webapiPostV1ApiIserverAccount (this.extend (request, params));
        //
        //     {
        //         "set": true,
        //         "acctId": "U3449298"
        //     }
        //
        // if the account is already selected, the gateway responds with http 501 instead
        //
        this.options['accountId'] = accountId;
        return response;
    }

    /**
     * @method
     * @name interactivebrokers#createOrder
     * @description create a trade order, order reply prompts are confirmed automatically when options.createOrder.autoConfirmOrderReplies is true
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/submit-new-order
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/confirm-order-reply
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.triggerPrice] the stop price, creates a STP (market) or STP LMT (limit) order
     * @param {float} [params.trailingAmount] the trailing offset in quote currency, creates a TRAIL or TRAILLMT order
     * @param {float} [params.trailingPercent] the trailing offset in percent, creates a TRAIL or TRAILLMT order
     * @param {string} [params.timeInForce] 'DAY', 'IOC', 'GTC', 'OPG' or 'PAX'
     * @param {string} [params.clientOrderId] a unique id for the order, sent as cOID
     * @param {boolean} [params.outsideRTH] allow the order to execute outside regular trading hours
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ accountId, paramsWithoutAccoundId ] = await this.loadAccountId (params);
        const orderRequest = this.createOrderRequest (symbol, type, side, amount, price, paramsWithoutAccoundId);
        orderRequest['acctId'] = accountId;
        const request: Dict = {
            'accountId': accountId,
            'orders': [ orderRequest ],
        };
        const response = await this.webapiPostV1ApiIserverAccountAccountIdOrders (request);
        const result = await this.ibkrHandleOrderReplies (response, 'createOrder');
        //
        //     [ { "order_id": "1370093239", "order_status": "PreSubmitted", "encrypt_message": "1" } ]
        //
        return this.parseOrder (result, market);
    }

    async createTestOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Dict> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ accountId, paramsWithoutAccoundId ] = await this.loadAccountId (params);
        const orderRequest = this.createOrderRequest (symbol, type, side, amount, price, paramsWithoutAccoundId);
        orderRequest['acctId'] = accountId;
        const request: Dict = {
            'accountId': accountId,
            'orders': [ orderRequest ],
        };
        const previewResponse = await this.webapiPostV1ApiIserverAccountAccountIdOrdersWhatif (request);
        //
        //     {
        //         "amount": { "amount": "23,000 USD (100 Shares)", "commission": "1 USD", "total": "23,001 USD" },
        //         "equity": { "current": "50,000", "change": "-1", "after": "49,999" },
        //         "initial": { "current": "0", "change": "11,500", "after": "11,500" },
        //         "maintenance": { "current": "0", "change": "10,350", "after": "10,350" },
        //         "position": { "current": "0", "change": "100", "after": "100" },
        //         "warn": "21/You are trying to submit an order without having market data for this instrument.",
        //         "error": null
        //     }
        //
        return previewResponse;
    }

    /**
     * @method
     * @name interactivebrokers#createOrderRequest
     * @description builds a single order ticket for createOrder and editOrder
     * @ignore
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the order ticket
     */
    createOrderRequest (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Dict {
        const market = this.market (symbol);
        const isMarket = (type === 'market');
        const triggerPrice = this.safeString2 (params, 'triggerPrice', 'stopPrice');
        const trailingAmount = this.safeString (params, 'trailingAmount');
        const trailingPercent = this.safeString (params, 'trailingPercent');
        let clientOrderId = this.safeString2 (params, 'clientOrderId', 'cOID');
        const assetClass = this.safeString (market['info'], 'assetClass');
        const request: Dict = {
            'conid': this.parseToInt (market['id']),
            'side': side.toUpperCase (),
        };
        // a market order with params['cost'] is sent by cost (cashQty) without a quantity
        const cost = this.safeString2 (params, 'cost', 'cashQty');
        const isMarketByCost = isMarket && (cost !== undefined);
        if (!isMarketByCost) {
            request['quantity'] = this.parseNumber (this.amountToPrecision (symbol, amount));
        }
        let orderType: Str = undefined;
        if ((trailingAmount !== undefined) || (trailingPercent !== undefined)) {
            orderType = isMarket ? 'TRAIL' : 'TRAILLMT';
            if (trailingPercent !== undefined) {
                request['trailingType'] = '%';
                request['trailingAmt'] = this.parseNumber (trailingPercent);
            } else {
                request['trailingType'] = 'amt';
                request['trailingAmt'] = this.parseNumber (this.priceToPrecision (symbol, trailingAmount));
            }
            if (triggerPrice !== undefined) {
                request['auxPrice'] = this.parseNumber (this.priceToPrecision (symbol, triggerPrice));
            }
            if (!isMarket) {
                request['price'] = this.parseNumber (this.priceToPrecision (symbol, price));
            }
        } else if (triggerPrice !== undefined) {
            if (isMarket) {
                orderType = 'STP';
                request['price'] = this.parseNumber (this.priceToPrecision (symbol, triggerPrice));
            } else {
                orderType = 'STP LMT';
                request['price'] = this.parseNumber (this.priceToPrecision (symbol, price));
                request['auxPrice'] = this.parseNumber (this.priceToPrecision (symbol, triggerPrice));
            }
        } else if (isMarket) {
            orderType = 'MKT';
            if (isMarketByCost) {
                request['cashQty'] = this.parseNumber (this.priceToPrecision (symbol, cost));
            } else if (side === 'buy') {
                throw new InvalidOrder (this.id + ' createOrder() requires params["cost"] for market buy orders');
            }
        } else {
            orderType = 'LMT';
            request['price'] = this.parseNumber (this.priceToPrecision (symbol, price));
        }
        request['orderType'] = orderType;
        let defaultTimeInForce = 'DAY';
        if (assetClass === 'CRYPTO') {
            defaultTimeInForce = isMarket ? 'IOC' : 'GTC';
        }
        const timeInForce = this.safeStringUpper2 (params, 'timeInForce', 'tif', defaultTimeInForce);
        request['tif'] = timeInForce;
        if (clientOrderId === undefined) {
            clientOrderId = 'ccxt' + this.uuid22 ();
        }
        request['cOID'] = clientOrderId;
        const query = this.omit (params, [ 'triggerPrice', 'stopPrice', 'trailingAmount', 'trailingPercent', 'clientOrderId', 'cOID', 'timeInForce', 'tif', 'cost', 'cashQty' ]);
        const queryKeys = Object.keys (query);
        for (let i = 0; i < queryKeys.length; i++) {
            const key = queryKeys[i];
            request[key] = query[key];
        }
        return request;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrHandleOrderReplies
     * @description confirms order reply prompts until the order is accepted, or throws InvalidOrder when options.createOrder.autoConfirmOrderReplies is false
     * @ignore
     * @param {object} response the order submission response
     * @param {string} methodName the calling method name
     * @returns {object} the accepted order entry
     */
    async ibkrHandleOrderReplies (response: Dict | List, methodName: string): Promise<Dict> {
        const options = this.safeDict (this.options, 'createOrder', {});
        const autoConfirm = this.safeBool (options, 'autoConfirmOrderReplies', true);
        const maxReplies = this.safeInteger (options, 'maxReplies', 10);
        const errorPrefix: string = this.id + ' ' + methodName + '() ';
        let current = response;
        for (let i = 0; i <= maxReplies; i++) {
            const first = this.ibkrParseOrderReply (current, errorPrefix);
            const orderId = this.safeString2 (first, 'order_id', 'orderId');
            if (orderId !== undefined) {
                return first;
            }
            //
            // reply prompt
            //
            //     [ { "id": "99097238-...", "isSuppressed": false, "message": [ "You are submitting an order without market data..." ], "messageIds": [ "o354" ] } ]
            //
            const replyId = this.safeString (first, 'id');
            const messages: Strings = this.safeStringList (first, [ 'message' ]);
            let message = '';
            if (messages !== undefined) {
                message = messages.join (' ');
            }
            if (replyId === undefined) {
                throw new InvalidOrder (errorPrefix + 'unexpected response: ' + this.json (current));
            }
            if (!autoConfirm) {
                throw new InvalidOrder (errorPrefix + 'requires confirmation (reply id ' + replyId + '): ' + message);
            }
            const replyRequest: Dict = {
                'replyId': replyId,
                'confirmed': true,
            };
            current = await this.webapiPostV1ApiIserverReplyReplyId (replyRequest);
        }
        throw new InvalidOrder (errorPrefix + 'exceeded options.createOrder.maxReplies order reply confirmations');
    }

    ibkrParseOrderReply (response: Dict | List, errorPrefix: string): Dict {
        if (!Array.isArray (response)) {
            //
            // advanced order reject
            //
            //     { "orderId": 123456789, "reqId": "22170", "text": "...", "options": [ ... ], "messageId": "p12", "prompt": true }
            //
            const text = this.safeString (response, 'text', '');
            throw new InvalidOrder (errorPrefix + 'rejected: ' + text);
        }
        return this.safeDict (response, 0, {});
    }

    /**
     * @method
     * @name interactivebrokers#editOrder
     * @description edit a trade order
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/modify-open-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} [amount] how much of the currency you want to trade in units of the base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint, see createOrder
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (amount === undefined) {
            throw new ArgumentsRequired (this.id + ' editOrder() requires an amount argument');
        }
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ accountId, query ] = await this.loadAccountId (params);
        const orderRequest = this.createOrderRequest (symbol, type, side, amount, price, query);
        orderRequest['acctId'] = accountId;
        orderRequest['accountId'] = accountId;
        orderRequest['orderId'] = id;
        const response = await this.webapiPostV1ApiIserverAccountAccountIdOrderOrderId (orderRequest);
        const result = await this.ibkrHandleOrderReplies (response, 'editOrder');
        const order = this.parseOrder (result, market);
        order['type'] = type;
        order['side'] = side;
        order['amount'] = amount;
        order['price'] = price;
        return order;
    }

    /**
     * @method
     * @name interactivebrokers#cancelOrder
     * @description cancels an open order
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/cancel-open-order
     * @param {string} id order id
     * @param {string} [symbol] unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ accountId, query ] = await this.loadAccountId (params);
        const request: Dict = {
            'accountId': accountId,
            'orderId': id,
        };
        const response = await this.webapiDeleteV1ApiIserverAccountAccountIdOrderOrderId (this.extend (request, query));
        //
        //     { "msg": "Request was submitted", "order_id": 123456789, "conid": 265598, "account": "U1234567" }
        //
        return this.parseOrder (this.extend ({}, response), market);
    }

    /**
     * @method
     * @name interactivebrokers#fetchOrder
     * @description fetches information on an order made by the user, only orders of the current brokerage session are available
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-order-status
     * @param {string} id the order id
     * @param {string} [symbol] unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const response = await this.ibkrFetchOrderStatus (id, params);
        if (response === undefined) {
            throw new NullResponse (this.id + ' fetchOrder() returned empty response');
        }
        return this.parseOrder (this.extend ({}, response), market);
    }

    async ibkrFetchOrderStatus (id: string, params: Dict = {}): Promise<NullableDict> {
        const request: Dict = {
            'orderId': id,
        };
        try {
            return await this.webapiGetV1ApiIserverAccountOrderStatusOrderId (this.extend (request, params));
            //
            //     {
            //         "order_id": 1799796559,
            //         "conid": 265598,
            //         "side": "BUY",
            //         "order_status": "Filled",
            //         "order_type": "MARKET",
            //         "size": "0.0",
            //         "total_size": "5.0",
            //         "cum_fill": "5.0",
            //         "average_price": "192.26",
            //         "tif": "DAY",
            //         "order_time": "231211180049",
            //         ...
            //     }
            //
        } catch (ex) {
            if (ex instanceof InvalidProxySettings) {
                throw ex; // rethrow this error since it means the user has a problem with their proxy settings that needs to be fixed
            }
            if (ex instanceof OperationFailed) {
                throw ex; // network-level failures are not the exchange saying the order is invalid
            }
            const message = this.exceptionMessage (ex);
            // eg:  {"error":"Order 54348392 is not found","statusCode":503}
            if (message.indexOf ('is not found') >= 0) {
                const newMessage = 'Order with id ' + id + ' is not found, however it might be just because the time threshold has been passed for that order retrieval. Original message: ' + message;
                throw new OrderNotFound (newMessage);
            } else {
                throw new InvalidOrder (message);
            }
        }
    }

    /**
     * @method
     * @name interactivebrokers#fetchOrders
     * @description fetches information on multiple orders of the current brokerage session
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.filters] a single exchange-side status filter, e.g. 'filled'
     * @param {boolean} [params.force] refresh the cached order list first, default true
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const orders = await this.fetchLiveOrdersRaw (params);
        const parsed = this.parseOrders (orders, market, undefined, undefined);
        return this.filterBySymbolSinceLimit (parsed, symbol, since, limit) as Order[];
    }

    /**
     * @method
     * @name interactivebrokers#fetchOpenOrders
     * @description fetch all unfilled currently open orders of the current brokerage session
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.filters] an exchange-side status filter, by default all orders are fetched and filtered by their unified status
     * @param {boolean} [params.force] refresh the cached order list first, default true
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByStatusFilter ('open', symbol, since, limit, params);
    }

    /**
     * @method
     * @name interactivebrokers#fetchClosedOrders
     * @description fetches information on multiple filled orders of the current brokerage session
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.filters] an exchange-side status filter, by default all orders are fetched and filtered by their unified status
     * @param {boolean} [params.force] refresh the cached order list first, default true
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByStatusFilter ('closed', symbol, since, limit, params);
    }

    /**
     * @method
     * @name interactivebrokers#fetchCanceledOrders
     * @description fetches information on multiple canceled orders of the current brokerage session
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.filters] an exchange-side status filter, by default all orders are fetched and filtered by their unified status
     * @param {boolean} [params.force] refresh the cached order list first, default true
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchCanceledOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        return await this.fetchOrdersByStatusFilter ('canceled', symbol, since, limit, params);
    }

    /**
     * @method
     * @name interactivebrokers#fetchCanceledAndClosedOrders
     * @description fetches information on multiple filled and canceled orders of the current brokerage session
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.filters] an exchange-side status filter, by default all orders are fetched and filtered by their unified status
     * @param {boolean} [params.force] refresh the cached order list first, default true
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchCanceledAndClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const orders = await this.fetchLiveOrdersRaw (params);
        const parsed = this.parseOrders (orders, market, undefined, undefined);
        const result: Order[] = [];
        for (let i = 0; i < parsed.length; i++) {
            const status = this.safeString (parsed[i], 'status');
            if ((status === 'closed') || (status === 'canceled')) {
                result.push (parsed[i]);
            }
        }
        return this.filterBySymbolSinceLimit (result, symbol, since, limit) as Order[];
    }

    /**
     * @method
     * @name interactivebrokers#fetchOrdersByStatusFilter
     * @description fetches the live orders, then keeps only the orders with the given unified status, the exchange-side filters are not used by default: a comma-separated list of them returns no orders and each filter has its own cached list
     * @ignore
     * @param {string} status unified order status to keep, 'open', 'closed' or 'canceled'
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch orders for
     * @param {int} [limit] the maximum number of order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOrdersByStatusFilter (status: string, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const orders = await this.fetchLiveOrdersRaw (params);
        const parsed = this.parseOrders (orders, market, undefined, undefined);
        const filtered = this.filterBy (parsed, 'status', status);
        return this.filterBySymbolSinceLimit (filtered, symbol, since, limit) as Order[];
    }

    /**
     * @method
     * @name interactivebrokers#fetchLiveOrdersRaw
     * @description fetches the raw live orders of the current brokerage session, refreshes the cached order list first (options.fetchOrders.force) and retries once when the request only starts the order subscription
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-open-orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} the raw orders
     */
    async fetchLiveOrdersRaw (params: Dict = {}): Promise<Dict[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const options = this.safeDict (this.options, 'fetchOrders', {});
        const retryDelay = this.safeInteger (options, 'retryDelay', 500);
        const force = this.safeBool (params, 'force', this.safeBool (options, 'force', true));
        const query = this.omit (params, 'force');
        if (force) {
            // the order list is cached and misses the orders created after it was built,
            // force = true clears the cache and returns an empty list, the next request returns the fresh list
            const forceRequest: Dict = {
                'force': true,
            };
            await this.webapiGetV1ApiIserverAccountOrders (forceRequest);
            await this.sleep (retryDelay);
        }
        let response = await this.webapiGetV1ApiIserverAccountOrders (query);
        if (!this.safeBool (response, 'snapshot', true)) {
            // the first request of a session only starts the order subscription
            await this.sleep (retryDelay);
            response = await this.webapiGetV1ApiIserverAccountOrders (query);
        }
        //
        //    {
        //        "orders": [
        //            {
        //                "acct": "U3448646",
        //                "exchange": "PAXOS",
        //                "conidex": "495759171@PAXOS",
        //                "conid": 495759171,
        //                "account": "U3448646",
        //                "orderId": 2086144502,
        //                "cashCcy": "USD",
        //                "sizeAndFills": "0/0.01",
        //                "orderDesc": "Buy 0.01 ETH Crypto Limit 2000.00, Minutes",
        //                "description1": "ETH",
        //                "ticker": "ETH",
        //                "secType": "CRYPTO",
        //                "remainingQuantity": 0.01,
        //                "filledQuantity": 0,
        //                "totalSize": 0.01,
        //                "companyName": "Ethereum cryptocurrency",
        //                "status": "Cancelled",
        //                "order_ccp_status": null,
        //                "origOrderType": "LIMIT",
        //                "supportsTaxOpt": "1",
        //                "lastExecutionTime": "261021082714",
        //                "orderType": "Limit",
        //                "bgColor": "#FFFFFF",
        //                "fgColor": "#AA0000",
        //                "order_ref": "4649850",
        //                "isEventTrading": "0",
        //                "price": "2000.00",
        //                "timeInForce": "PAX",
        //                "lastExecutionTime_r": 1792571234000,
        //                "side": "BUY"
        //            }
        //        ],
        //        "snapshot": true
        //    }
        //
        return this.safeList (response, 'orders', []) as Dict[];
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'Inactive': 'rejected',
            'PendingSubmit': 'open',
            'PreSubmitted': 'open',
            'Presubmitted': 'open', // websocket sor topic
            'Submitted': 'open',
            'Filled': 'closed',
            'PendingCancel': 'open',
            'PreCancelled': 'canceled',
            'Cancelled': 'canceled',
            'WarnState': 'open',
        };
        return this.safeString (statuses, status, status);
    }

    parseOrderType (orderType: Str): Str {
        if (orderType === undefined) {
            return undefined;
        }
        const types: Dict = {
            'LMT': 'limit',
            'LIMIT': 'limit',
            'MKT': 'market',
            'MARKET': 'market',
            'STP': 'market',
            'STOP': 'market',
            'STP LMT': 'limit',
            'STOP_LIMIT': 'limit',
            'STOPLIMIT': 'limit',
            'TRAIL': 'market',
            'TRAILLMT': 'limit',
            'TRAILING_STOP': 'market',
            'TRAILING_STOP_LIMIT': 'limit',
            'MIDPRICE': 'limit',
        };
        return this.safeString (types, orderType.toUpperCase (), orderType);
    }

    parseOrderTimeInForce (timeInForce: Str): Str {
        const timeInForces: Dict = {
            'DAY': 'Day',
            'GTC': 'GTC',
            'IOC': 'IOC',
            'OPG': 'OPG',
            'PAX': 'PAX',
            'CLOSE': 'Day',
        };
        return this.safeString (timeInForces, timeInForce, timeInForce);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // createOrder / editOrder
        //
        //     { "order_id": "1370093239", "order_status": "PreSubmitted", "encrypt_message": "1" }
        //
        // cancelOrder
        //
        //     { "msg": "Request was submitted", "order_id": 123456789, "conid": 265598, "account": "U1234567" }
        //  or
        //     { msg: 'Request was submitted', order_id: 1427813085, conid: -1, account: null }
        //
        // fetchOrder
        //
        //     { "order_id": 1799796559, "conid": 265598, "side": "BUY", "order_status": "Filled", "order_type": "MARKET", "size": "0.0", "total_size": "5.0", "cum_fill": "5.0", "average_price": "192.26", "tif": "DAY", "order_time": "231211180049" }
        //
        // fetchOrders
        //
        //     { "orderId": 1234568790, "conid": 265598, "side": "BUY", "status": "Submitted", "orderType": "Limit", "price": "185.50", "avgPrice": "185.40", "filledQuantity": 0.0, "remainingQuantity": 5.0, "totalSize": 5.0, "timeInForce": "CLOSE", "lastExecutionTime_r": 1702317649000, "order_ref": "my-id" }
        //
        let marketId = this.safeString (order, 'conid');
        // empty ids
        if (marketId !== undefined && marketId === '-1') {
            marketId = undefined;
        }
        const resolved = this.safeMarket (marketId, market);
        const orderTime = this.safeString (order, 'order_time');
        let timestamp = this.safeInteger (order, 'lastExecutionTime_r');
        if ((timestamp === undefined) && (orderTime !== undefined)) {
            // YYMMDDhhmmss in UTC
            const datetime = '20' + orderTime.slice (0, 2) + '-' + orderTime.slice (2, 4) + '-' + orderTime.slice (4, 6) + 'T' + orderTime.slice (6, 8) + ':' + orderTime.slice (8, 10) + ':' + orderTime.slice (10, 12) + 'Z';
            timestamp = this.parse8601 (datetime);
        }
        const rawType = this.safeString2 (order, 'origOrderType', 'order_type');
        const orderType = this.safeString (order, 'orderType', rawType);
        const sideId = this.safeStringUpper (order, 'side');
        let side: Str = undefined;
        if ((sideId === 'B') || (sideId === 'BUY')) {
            side = 'buy';
        } else if ((sideId === 'S') || (sideId === 'SELL')) {
            side = 'sell';
        }
        return this.safeOrder ({
            'id': this.safeString2 (order, 'order_id', 'orderId'),
            'clientOrderId': this.safeString2 (order, 'order_ref', 'cOID'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': undefined,
            'symbol': resolved['symbol'],
            'type': this.parseOrderType (orderType),
            'timeInForce': this.parseOrderTimeInForce (this.safeString2 (order, 'timeInForce', 'tif')),
            'postOnly': undefined,
            'reduceOnly': undefined,
            'side': side,
            'price': this.omitZero (this.safeString2 (order, 'price', 'limit_price')),
            'triggerPrice': this.safeString (order, 'auxPrice'),
            'amount': this.safeString2 (order, 'totalSize', 'total_size'),
            'cost': undefined,
            'average': this.omitZero (this.safeString2 (order, 'avgPrice', 'average_price')),
            'filled': this.safeString2 (order, 'filledQuantity', 'cum_fill'),
            'remaining': this.safeString2 (order, 'remainingQuantity', 'size'),
            'status': this.parseOrderStatus (this.safeString2 (order, 'status', 'order_status')),
            'fee': undefined,
            'trades': undefined,
            'info': order,
        }, resolved);
    }

    /**
     * @method
     * @name interactivebrokers#fetchMyTrades
     * @description fetch all trades made by the user, over the last days (max 7) via iserver/account/trades, or for crypto markets (which iserver/account/trades does not return) via pa/transactions
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-orders/get-trade-history
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio-analyst/get-transactions
     * @param {string} [symbol] unified market symbol, required for crypto markets
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.days] number of days to fetch, max 7 for iserver/account/trades, default 90 for pa/transactions
     * @param {string} [params.method] 'privateGetIserverAccountTrades' or 'privatePostPaTransactions', default is 'privatePostPaTransactions' for crypto markets and 'privateGetIserverAccountTrades' otherwise
     * @param {string} [params.currency] pa/transactions only, the currency to display the amounts in, default 'USD'
     * @param {string} [params.accountId] pa/transactions only, the account id, defaults to options["accountId"]
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const options = this.safeDict (this.options, 'fetchMyTrades', {});
        let defaultMethod = 'privateGetIserverAccountTrades';
        if (symbol !== undefined) {
            const symbolMarket = this.market (symbol);
            const symbolInfo = this.safeDict (symbolMarket, 'info');
            const assetClass = this.safeString (symbolInfo, 'assetClass');
            if (assetClass === 'CRYPTO') {
                defaultMethod = 'privatePostPaTransactions';
            }
        }
        const method = this.safeString (params, 'method', defaultMethod);
        const query = this.omit (params, 'method');
        if (method === 'privatePostPaTransactions') {
            if (symbol === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires a symbol argument when fetching trades from pa/transactions');
            }
            const txMarket = this.market (symbol);
            return await this.fetchMyTradesFromTransactions (txMarket, since, limit, query);
        }
        let days = this.safeInteger (options, 'days', 7);
        if (since !== undefined) {
            const daysPassed = (this.milliseconds () - since) / 86400000;
            days = Math.min (7, Math.max (1, this.parseToInt (Math.ceil (daysPassed))));
        }
        const request: Dict = {
            'days': days,
        };
        const response = await this.webapiGetV1ApiIserverAccountTrades (this.extend (request, query));
        //
        //     [
        //         {
        //             "execution_id": "0000e0d5.6576fd38.01.01",
        //             "symbol": "BTC",
        //             "side": "B",
        //             "order_description": "Bot 0.0001 @ 82000",
        //             "trade_time_r": 1702319818000,
        //             "size": 0.0001,
        //             "price": "82000",
        //             "order_ref": "my-id",
        //             "exchange": "PAXOS",
        //             "commission": "0.02",
        //             "net_amount": 8.2,
        //             "account": "U1234567",
        //             "sec_type": "CRYPTO",
        //             "conidex": "479624278",
        //             "conid": 479624278,
        //             "order_id": 1234567890
        //         }
        //     ]
        //
        return this.parseTrades (response, market, since, limit);
    }

    /**
     * @method
     * @name interactivebrokers#fetchMyTradesFromTransactions
     * @description fetches the trades of a single market via pa/transactions, used for crypto markets as iserver/account/trades does not return them
     * @ignore
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio-analyst/get-transactions
     * @param {object} market the market to fetch the trades for
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    async fetchMyTradesFromTransactions (market: Market, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (market === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires a symbol argument when fetching trades from pa/transactions');
        }
        const options = this.safeDict (this.options, 'fetchMyTrades', {});
        const [ accountId, accountQuery ] = await this.loadAccountId (params);
        const [ currency, query ] = this.handleOptionAndParams (accountQuery, 'fetchMyTrades', 'currency', this.safeString (options, 'transactionsCurrency', 'USD'));
        let days = this.safeInteger (options, 'transactionsDays', 90);
        if (since !== undefined) {
            const daysPassed = (this.milliseconds () - since) / 86400000;
            days = Math.max (1, this.parseToInt (Math.ceil (daysPassed)));
        }
        const request: Dict = {
            'acctIds': [ accountId ],
            'conids': [ this.parseToInt (this.safeString (market, 'id')) ], // only one conid at a time is supported
            'currency': currency,
            'days': days,
        };
        const response = await this.webapiPostV1ApiPaTransactions (this.extend (request, query));
        //
        //     {
        //         "rc": 0,
        //         "nd": 4,
        //         "rpnl": { "data": [ ... ], "amt": "12.2516" },
        //         "currency": "USD",
        //         "from": 1702270800000,
        //         "id": "getTransactions",
        //         "to": 1702530000000,
        //         "includesRealTime": true,
        //         "transactions": [
        //             {
        //                 "date": "Mon Dec 11 00:00:00 EST 2023",
        //                 "cur": "USD",
        //                 "fxRate": 1,
        //                 "pr": 2428.04,
        //                 "qty": -0.01,
        //                 "acctid": "U1234567",
        //                 "amt": 24.28,
        //                 "conid": 495759171,
        //                 "type": "Sell",
        //                 "desc": "Ethereum"
        //             }
        //         ]
        //     }
        //
        const transactions = this.safeList (response, 'transactions', []);
        return this.parseTrades (transactions, market, since, limit);
    }

    parseTransactionDate (date: Str): Int {
        // "Mon Dec 11 00:00:00 EST 2023" -> 2023-12-11T00:00:00-05:00
        if (date === undefined) {
            return undefined;
        }
        const parts = date.split (' ');
        const partsLength = parts.length;
        if (partsLength < 6) {
            return undefined;
        }
        const months: Dict = {
            'Jan': '01',
            'Feb': '02',
            'Mar': '03',
            'Apr': '04',
            'May': '05',
            'Jun': '06',
            'Jul': '07',
            'Aug': '08',
            'Sep': '09',
            'Oct': '10',
            'Nov': '11',
            'Dec': '12',
        };
        const offsets: Dict = {
            'EST': '-05:00',
            'EDT': '-04:00',
            'UTC': '+00:00',
            'GMT': '+00:00',
        };
        const month = this.safeString (months, parts[1]);
        if (month === undefined) {
            return undefined;
        }
        const dayPart = this.safeString (parts, 2, '');
        const day = dayPart.padStart (2, '0');
        const offset = this.safeString (offsets, parts[4], '+00:00');
        return this.parse8601 (parts[5] + '-' + month + '-' + day + 'T' + parts[3] + offset);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        const transactionQty = this.safeString (trade, 'qty');
        if (transactionQty !== undefined) {
            //
            // pa/transactions
            //
            //    {
            //        "cur": "USD",
            //        "date": "Thu Oct 08 00:00:00 EDT 2026",
            //        "rawDate": "20261008",
            //        "fxRate": 1,
            //        "pr": 2417.9,
            //        "qty": 0.08484221,
            //        "acctid": "U3448646",
            //        "amt": -205.139979559,
            //        "conid": 495759171,
            //        "type": "Buy",
            //        "desc": "Ethereum cryptocurrency",
            //        "isRealTime": false
            //    }
            //
            const transactionMarketId = this.safeString (trade, 'conid');
            const transactionMarket = this.safeMarket (transactionMarketId, market);
            const transactionTimestamp = this.parseTransactionDate (this.safeString (trade, 'date'));
            const qty = this.safeString (trade, 'qty');
            const typeId = this.safeStringLower (trade, 'type');
            let transactionSide: Str = undefined;
            if (typeId === 'buy') {
                transactionSide = 'buy';
            } else if (typeId === 'sell') {
                transactionSide = 'sell';
            } else if (qty !== undefined) {
                transactionSide = Precise.stringLt (qty, '0') ? 'sell' : 'buy';
            }
            return this.safeTrade ({
                'id': undefined,
                'info': trade,
                'timestamp': transactionTimestamp,
                'datetime': this.iso8601 (transactionTimestamp),
                'symbol': transactionMarket['symbol'],
                'order': undefined,
                'type': undefined,
                'side': transactionSide,
                'takerOrMaker': undefined,
                'price': this.safeString (trade, 'pr'),
                'amount': Precise.stringAbs (qty),
                'cost': Precise.stringAbs (this.safeString (trade, 'amt')),
                'fee': undefined,
            }, transactionMarket);
        }
        const marketId = this.safeString (trade, 'conid');
        const resolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (trade, 'trade_time_r');
        const sideId = this.safeString (trade, 'side');
        let side: Str = undefined;
        if ((sideId === 'B') || (sideId === 'BUY')) {
            side = 'buy';
        } else if ((sideId === 'S') || (sideId === 'SELL')) {
            side = 'sell';
        }
        const commission = this.safeString (trade, 'commission');
        let fee: FeeString = undefined;
        if (commission !== undefined) {
            fee = {
                'cost': commission,
                'currency': resolved['quote'],
            };
        }
        return this.safeTrade ({
            'id': this.safeString (trade, 'execution_id'),
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': resolved['symbol'],
            'order': this.safeString (trade, 'order_id'),
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString (trade, 'size'),
            'cost': undefined,
            'fee': fee,
        }, resolved);
    }

    /**
     * @method
     * @name interactivebrokers#fetchPositions
     * @description fetch all open positions
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-uncached-positions
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ accountId, query ] = await this.loadAccountId (params);
        const request: Dict = {
            'accountId': accountId,
        };
        const response = await this.webapiGetV1ApiPortfolio2AccountIdPositions (this.extend (request, query)) as List;
        //
        //     [
        //         {
        //             "position": 12.0,
        //             "conid": "265598",
        //             "avgCost": 192.5,
        //             "avgPrice": 192.5,
        //             "currency": "USD",
        //             "description": "AAPL",
        //             "isLastToLoq": false,
        //             "marketPrice": 193.12,
        //             "marketValue": 2317.44,
        //             "realizedPnl": 0.0,
        //             "secType": "STK",
        //             "timestamp": 1717444668,
        //             "unrealizedPnl": 7.44,
        //             "assetClass": "STK",
        //             "sector": "Technology",
        //             "group": "Computers",
        //             "model": ""
        //         }
        //     ]
        //
        return this.parsePositions (response, symbols);
    }

    /**
     * @method
     * @name interactivebrokers#fetchPositionsForSymbol
     * @description fetch the open positions of a single market
     * @see https://www.interactivebrokers.com/docs/web-api/api-reference/trading/trading-portfolio/get-position-by-conid
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.accountId] the account id, defaults to options["accountId"]
     * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositionsForSymbol (symbol: string, params: Dict = {}): Promise<Position[]> {
        await this.authenticate ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ accountId, query ] = await this.loadAccountId (params);
        const request: Dict = {
            'accountId': accountId,
            'conid': market['id'],
        };
        const response = await this.webapiGetV1ApiPortfolioAccountIdPositionConid (this.extend (request, query));
        //
        //     [
        //         {
        //             "acctId": "U1234567",
        //             "conid": 265598,
        //             "contractDesc": "AAPL",
        //             "position": 614.2639,
        //             "mktPrice": 197.7639923,
        //             "mktValue": 121479.28,
        //             "currency": "USD",
        //             "avgCost": 192.7477563,
        //             "avgPrice": 192.7477563,
        //             "realizedPnl": 0.0,
        //             "unrealizedPnl": 3081.29,
        //             "assetClass": "STK",
        //             "model": ""
        //         }
        //     ]
        //
        return this.parsePositionsForSymbol (response, market);
    }

    parsePositionsForSymbol (response: List | Dict, market: Market): Position[] {
        const result: Position[] = [];
        if (!Array.isArray (response)) {
            return result;
        }
        for (let i = 0; i < response.length; i++) {
            const position = this.parsePosition (this.safeDict (response, i, {}), market);
            if (Precise.stringGt (this.safeString (position, 'contracts', '0'), '0')) {
                result.push (position);
            }
        }
        return result;
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        const marketId = this.safeString (position, 'conid');
        const resolved = this.safeMarket (marketId, market);
        const timestamp = this.safeTimestamp (position, 'timestamp');
        const contracts = this.safeString (position, 'position');
        let side: Str = undefined;
        if (Precise.stringGt (contracts, '0')) {
            side = 'long';
        } else if (Precise.stringLt (contracts, '0')) {
            side = 'short';
        }
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': resolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'isolated': undefined,
            'hedged': undefined,
            'side': side,
            'contracts': this.parseNumber (Precise.stringAbs (contracts)),
            'contractSize': this.safeNumber (resolved, 'contractSize'),
            'entryPrice': this.safeNumber2 (position, 'avgPrice', 'avgCost'),
            'markPrice': this.safeNumber2 (position, 'marketPrice', 'mktPrice'),
            'notional': this.safeNumber2 (position, 'marketValue', 'mktValue'),
            'leverage': undefined,
            'collateral': undefined,
            'initialMargin': undefined,
            'maintenanceMargin': undefined,
            'initialMarginPercentage': undefined,
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': this.safeNumber (position, 'unrealizedPnl'),
            'realizedPnl': this.safeNumber (position, 'realizedPnl'),
            'liquidationPrice': undefined,
            'marginMode': undefined,
            'marginRatio': undefined,
            'percentage': undefined,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
            'lastUpdateTimestamp': undefined,
        });
    }

    ibkrEncrypt (value: string): string {
        // RFC 3986 percent-encoding (also escapes !'()*), as required by the oauth 1.0a signature base string
        const encoded = this.urlencode ({ 'v': value });
        return encoded.slice (2); // strip the 'v=' prefix
    }

    ibkrBaseString (method: string, url: string, params: Dict, prepend: string = ''): string {
        const query = this.rawencode (this.keysort (params));
        return prepend + method + '&' + this.ibkrEncrypt (url) + '&' + this.ibkrEncrypt (query);
    }

    ibkrAuthHeader (params: Dict): string {
        const sorted = this.keysort (params);
        const keys = Object.keys (sorted);
        const parts: string[] = [];
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const value: string = this.safeString (sorted, key, '');
            parts.push (key + '="' + value + '"');
        }
        const realm: string = this.safeString (this.options, 'realm', '');
        return 'OAuth realm="' + realm + '", ' + parts.join (', ');
    }

    ibkrOauthBase (consumerKey: string, consumerAccessToken: string): Dict {
        return {
            'oauth_consumer_key': consumerKey,
            'oauth_nonce': this.randomBytes (16),
            'oauth_timestamp': this.seconds ().toString (),
            'oauth_token': consumerAccessToken,
        };
    }

    /**
     * @method
     * @name interactivebrokers#ibkrImplodePath
     * @description replaces the ':name' path parameters of the webapi endpoints with the matching values of params
     * @ignore
     * @param {string} path the endpoint path, e.g. 'v1/api/iserver/account/:accountId/orders'
     * @param {object} params the request params, the path params are read from here
     * @returns {string} the imploded path, e.g. 'v1/api/iserver/account/U1234567/orders'
     */
    ibkrImplodePath (path: string, params: Dict): string {
        const segments = path.split ('/');
        const imploded: string[] = [];
        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            if (segment.startsWith (':')) {
                const name = segment.slice (1);
                const value: string = this.safeString (params, name, segment);
                imploded.push (value);
            } else {
                imploded.push (segment);
            }
        }
        return imploded.join ('/');
    }

    /**
     * @method
     * @name interactivebrokers#ibkrPathParams
     * @description the names of the ':name' path parameters of a webapi endpoint
     * @ignore
     * @param {string} path the endpoint path, e.g. 'v1/api/iserver/account/:accountId/orders'
     * @returns {string[]} the names of the path params, e.g. [ 'accountId' ]
     */
    ibkrPathParams (path: string): string[] {
        const segments = path.split ('/');
        const pathParams: string[] = [];
        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            if (segment.startsWith (':')) {
                pathParams.push (segment.slice (1));
            }
        }
        return pathParams;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrGatewayBaseUrl
     * @description maps an api.ibkr.com base url to the client portal gateway url, e.g. 'https://api.ibkr.com/v1/api/' -> 'https://localhost:5000/v1/api/'
     * @ignore
     * @param {string} baseUrl the configured api url
     * @param {string} gatewayUrl options.gatewayUrl
     * @returns {string} the gateway base url
     */
    ibkrGatewayBaseUrl (baseUrl: string, gatewayUrl: string): string {
        let gateway = gatewayUrl;
        if (!gateway.endsWith ('/')) {
            gateway = gateway + '/';
        }
        const prefix = 'https://api.ibkr.com/';
        if (baseUrl.startsWith (prefix)) {
            const path = baseUrl.replace (prefix, '');
            return gateway + path;
        }
        return baseUrl;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrCheckOauthCredentials
     * @description throws an AuthenticationError when the oauth 1.0a credentials (apiKey, secret and options.consumer_key) are missing, requiredCredentials can not be used for this, because the client portal gateway mode needs no credentials
     * @ignore
     * @returns {boolean} true if the oauth credentials are set
     */
    ibkrCheckOauthCredentials (): boolean {
        if ((this.apiKey === undefined) || (this.apiKey === '')) {
            throw new AuthenticationError (this.id + ' requires "apiKey" credential (the oauth access token), or set options["useGateway"] to use the client portal gateway');
        }
        if ((this.secret === undefined) || (this.secret === '')) {
            throw new AuthenticationError (this.id + ' requires "secret" credential (the encrypted oauth access token secret), or set options["useGateway"] to use the client portal gateway');
        }
        const consumerKey = this.safeString (this.options, 'consumer_key');
        if ((consumerKey === undefined) || (consumerKey === '')) {
            throw new AuthenticationError (this.id + ' requires options["consumer_key"] (the oauth consumer key), or set options["useGateway"] to use the client portal gateway');
        }
        return true;
    }

    /**
     * @method
     * @name interactivebrokers#ibkrIsGatewayRequest
     * @description tells whether a request is routed to the client portal gateway instead of the oauth api
     * @ignore
     * @param {string} path the endpoint path
     * @returns {boolean} true if the request is sent to the client portal gateway
     */
    ibkrIsGatewayRequest (path: string): boolean {
        // with the client portal gateway signIn () never sets a live session token, so besides options.useGateway
        // the requests are routed to the gateway when there is no live session token and oauth is not configured
        // (e.g. public calls like fetchOpenInterests made before any private call)
        const useGatewayOption = this.safeBool (this.options, 'useGateway', false);
        const hasLiveSessionToken = this.safeString (this.options, 'liveSessionToken') !== undefined;
        const oauthConfigured = (this.safeString (this.options, 'encryptionPemPath') !== undefined) && (this.safeString (this.options, 'dhParamPemPath') !== undefined);
        const isLiveSessionTokenRequest = path.endsWith ('v1/api/oauth/live_session_token');
        return useGatewayOption || (!hasLiveSessionToken && !oauthConfigured && !isLiveSessionTokenRequest);
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const implodedPath = this.ibkrImplodePath (path, params);
        const apiBase = api[0];
        const apiUrl: string = this.safeString (this.urls['api'], apiBase, '');
        const baseUrl = apiUrl + implodedPath;
        let url = baseUrl;
        const query = this.omit (params, this.ibkrPathParams (path));
        const hasQuery = Object.keys (query).length > 0;
        const isGetOrDelete = (method === 'GET') || (method === 'DELETE');
        let requestBody: Str = undefined;
        let requestHeaders: NullableDict = undefined;
        const isLiveSessionTokenRequest = path.endsWith ('v1/api/oauth/live_session_token');
        if (this.ibkrIsGatewayRequest (path)) {
            // the client portal gateway holds the authenticated session, requests are sent unsigned
            const gatewayUrl = this.safeString (this.options, 'gatewayUrl') as string;
            url = this.ibkrGatewayBaseUrl (apiUrl, gatewayUrl) + implodedPath;
            if (isGetOrDelete) {
                if (hasQuery) {
                    url += '?' + this.urlencode (query);
                }
            } else {
                // the gateway rejects bodiless POST/PUT requests with http 411 (Length Required)
                requestBody = hasQuery ? this.json (query) : '{}';
            }
            requestHeaders = {
                'Content-Type': 'application/json',
                'User-Agent': 'ccxt',
            };
            return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
        }
        this.ibkrCheckOauthCredentials ();
        const oauthParams = this.ibkrOauthBase (this.options['consumer_key'], this.apiKey);
        if (isLiveSessionTokenRequest) {
            // the live session token request is signed with RSA-SHA256,
            // its parameters (diffie_hellman_challenge) are sent as oauth parameters in the Authorization header
            const accessTokenSecretHex = this.safeString (this.options, 'accessTokenSecretHex', '');
            const signatureKey = this.readFile (this.options['signaturePemPath']) as string;
            oauthParams['oauth_signature_method'] = 'RSA-SHA256';
            const authParams = this.extend (oauthParams, query);
            const auth = this.ibkrBaseString (method, baseUrl, authParams, accessTokenSecretHex);
            const signature = rsa (auth, signatureKey, sha256);
            authParams['oauth_signature'] = this.ibkrEncrypt (signature);
            requestHeaders = {
                'Authorization': this.ibkrAuthHeader (authParams),
                'User-Agent': 'ccxt',
            };
        } else {
            // private requests are signed with HMAC-SHA256 using the live session token obtained by signIn ()
            const liveSessionToken = this.safeString (this.options, 'liveSessionToken');
            if (liveSessionToken === undefined) {
                throw new AuthenticationError (this.id + ' requires a live session token, call signIn() first (or set options.useGateway = true to use the client portal gateway)');
            }
            oauthParams['oauth_signature_method'] = 'HMAC-SHA256';
            let signingParams = oauthParams;
            if (isGetOrDelete) {
                if (hasQuery) {
                    url += '?' + this.urlencode (query);
                    // the query-string params are part of the signature base string too
                    signingParams = this.extend (oauthParams, query);
                }
            } else if (hasQuery) {
                requestBody = this.json (query);
            }
            const auth = this.ibkrBaseString (method, baseUrl, signingParams);
            const signature = this.hmac (this.encode (auth), this.base64ToBinary (liveSessionToken), sha256, 'base64');
            oauthParams['oauth_signature'] = this.ibkrEncrypt (signature);
            requestHeaders = {
                'Authorization': this.ibkrAuthHeader (oauthParams),
                'Content-Type': 'application/json',
                'User-Agent': 'ccxt',
            };
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }

    /**
     * @method
     * @name interactivebrokers#ibkrIsAuthRequest
     * @description tells whether the endpoint is used by signIn () itself, so it must not trigger authenticate ()
     * @ignore
     * @param {string} path the endpoint path
     * @returns {boolean} true for the session/authentication endpoints
     */
    ibkrIsAuthRequest (path: string): boolean {
        const authPaths = [
            'v1/api/oauth/live_session_token',
            'v1/api/oauth/request_token',
            'v1/api/oauth/access_token',
            'v1/api/iserver/auth/status',
            'v1/api/iserver/auth/ssodh/init',
            'v1/api/iserver/accounts',
            'v1/api/tickle',
            'v1/api/logout',
        ];
        return this.inArray (path, authPaths);
    }

    override async request (path: string, api: string[] = [ 'public' ], method: unknown = 'GET', params: Dict = {}, config: Dict = {}): Promise<unknown> {
        // every non-auth call renews an expired live session token (or re-checks the gateway session) first,
        // so methods that do not call authenticate () themselves never send a stale token
        if (!this.ibkrIsAuthRequest (path) && !this.safeBool (this.options, 'signInInProgress', false)) {
            await this.authenticate ();
        }
        // right after a new brokerage session is opened, IBKR may still reject trading endpoints with
        // {"error":"Please query /accounts first"} even though iserver/accounts was already called,
        // so iserver/accounts is queried again and the request is retried
        if (this.ibkrIsGatewayRequest (path) && (this.validateServerSsl !== false)) {
            // the gateway serves a self-signed certificate, so its validation is disabled, only in gateway mode (oauth requests to api.ibkr.com are always verified)
            // done here instead of sign (), which cannot change the instance in the statically typed ports
            this.setValidateServerSsl (false);
        }
        const isAccountsPath = (path === 'iserver/accounts') || (path === 'v1/api/iserver/accounts');
        const options = this.safeDict (this.options, 'queryAccountsFirst', {});
        const retries = this.safeInteger (options, 'retries', 3);
        const retryDelay = this.safeInteger (options, 'retryDelay', 1000);
        for (let i = 0; i <= retries; i++) {
            try {
                return await this.fetch2 (path, api, method as string, params, config);
            } catch (e) {
                const message = this.exceptionMessage (e, false);
                const mustQueryAccounts = message.indexOf ('query /accounts first') >= 0;
                if (isAccountsPath || !mustQueryAccounts || (i >= retries)) {
                    throw e;
                }
                this.options['serviceAccountsLoaded'] = false;
                await this.webapiGetV1ApiIserverAccounts ();
                this.options['serviceAccountsLoaded'] = true;
                await this.sleep (retryDelay);
            }
        }
        return undefined;
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if ((code === 401) && this.safeBool (this.options, 'useGateway', false)) {
            // the gateway answers every request with 401 once its sso login is lost (daily reset, container restart, competing login)
            this.options['gatewayAuthenticatedTimestamp'] = undefined;
            const gatewayUrl = this.safeString (this.options, 'gatewayUrl') as string;
            throw new AuthenticationError (this.id + ' the client portal gateway is not logged in, log in again at ' + gatewayUrl + ' in a browser. Current action: ' + method + ' ' + url + ' ' + body);
        }
        if (response === undefined) {
            return undefined; // fallback to default error handler
        }
        //
        //     {
        //         "error": "Bad Request: Conid(s) missing",
        //         "statusCode": 400
        //     }
        //
        const errorMessage = this.safeString (response, 'error');
        if (errorMessage !== undefined) {
            const feedback = this.id + ' ' + body;
            const statusCode = this.safeString (response, 'statusCode');
            this.throwExactlyMatchedException (this.exceptions['exact'], statusCode, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], errorMessage, feedback);
            throw new ExchangeError (feedback); // unknown message
        }
        return undefined;
    }
}
