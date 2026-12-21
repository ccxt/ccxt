// ---------------------------------------------------------------------------

import { ed25519 } from '@noble/curves/ed25519.js';
import Exchange from './abstract/backpack.js';
import { ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, ExchangeError, ExchangeNotAvailable, InvalidOrder, InsufficientFunds, NetworkError, NotSupported, OrderNotFound, OperationFailed, OperationRejected, RateLimitExceeded, RequestTimeout } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import { Precise } from './base/Precise.js';
import type { BalanceAccount, Balances, Bool, Currencies, Currency, CurrencyInterface, DepositAddress, Dict, Fee, FeeString, FundingRate, FundingRateHistory, int, Int, List, Market, MarketInterface, MarketType, Num, OHLCV, Order, OrderBook, OrderRequest, OrderType, OrderSide, Position, Str, Strings, Ticker, Tickers, Trade, Transaction, NullableDict, Status, Endpoint, FundingHistory, OpenInterest, Conversion } from './base/types.js';
import { eddsa } from './base/functions/crypto.js';

// ---------------------------------------------------------------------------

/**
 * @class backpack
 * @augments Exchange
 */
export default class backpack extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'backpack',
            'name': 'Backpack',
            'countries': [ 'JP' ], // Japan
            'rateLimit': 50, // 20 times per second
            'version': 'v1',
            'certified': false,
            'pro': true,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': true,
                'swap': true,
                'future': false,
                'option': false,
                'addMargin': false,
                'cancelAllOrders': true,
                'cancelAllOrdersAfter': false,
                'cancelOrder': true,
                'cancelOrders': false,
                'cancelWithdraw': false,
                'closePosition': false,
                'createConvertTrade': true,
                'createDepositAddress': false,
                'createLimitBuyOrder': true,
                'createLimitOrder': true,
                'createLimitSellOrder': true,
                'createMarketBuyOrder': true,
                'createMarketBuyOrderWithCost': true,
                'createMarketOrder': true,
                'createMarketOrderWithCost': true,
                'createMarketSellOrder': true,
                'createMarketSellOrderWithCost': true,
                'createOrder': true,
                'createOrders': true,
                'createOrderWithTakeProfitAndStopLoss': true,
                'createPostOnlyOrder': true,
                'createReduceOnlyOrder': true,
                'createStopLossOrder': false,
                'createTakeProfitOrder': false,
                'createTrailingAmountOrder': false,
                'createTrailingPercentOrder': false,
                'createTriggerOrder': true,
                'fetchAccounts': false,
                'fetchAllGreeks': false,
                'fetchBalance': true,
                'fetchCanceledAndClosedOrders': false,
                'fetchCanceledOrders': false,
                'fetchClosedOrder': false,
                'fetchClosedOrders': false,
                'fetchConvertCurrencies': false,
                'fetchConvertQuote': true,
                'fetchConvertTrade': false,
                'fetchConvertTradeHistory': false,
                'fetchCurrencies': true,
                'fetchDepositAddress': true,
                'fetchDeposits': true,
                'fetchDepositsWithdrawals': false,
                'fetchDepositWithdrawFees': false,
                'fetchFundingHistory': true,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': false,
                'fetchGreeks': false,
                'fetchIndexOHLCV': true,
                'fetchLedger': false,
                'fetchLeverage': false,
                'fetchLeverageTiers': false,
                'fetchMarginAdjustmentHistory': false,
                'fetchMarginMode': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenInterestHistory': true,
                'fetchOpenOrder': true,
                'fetchOpenOrders': true,
                'fetchOption': false,
                'fetchOptionChain': false,
                'fetchOrder': 'emulated',
                'fetchOrderBook': true,
                'fetchOrders': true,
                'fetchOrderTrades': false,
                'fetchPosition': false,
                'fetchPositionHistory': false,
                'fetchPositionMode': false,
                'fetchPositions': true,
                'fetchPositionsForSymbol': false,
                'fetchPositionsHistory': false,
                'fetchPremiumIndexOHLCV': false,
                'fetchStatus': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': false,
                'fetchTradingFees': false,
                'fetchTransactions': false,
                'fetchTransfers': false,
                'fetchVolatilityHistory': false,
                'fetchWithdrawals': true,
                'reduceMargin': false,
                'sandbox': false,
                'setLeverage': false,
                'setMargin': false,
                'setMarginMode': false,
                'setPositionMode': false,
                'transfer': false,
                'withdraw': true,
            },
            'timeframes': {
                '1m': '1m',
                '3m': '3m',
                '5m': '5m',
                '15': '15m',
                '30': '30m',
                '1h': '1h',
                '2h': '2h',
                '4h': '4h',
                '6h': '6h',
                '8h': '8h',
                '12h': '12h',
                '1d': '1d',
                '3d': '3d',
                '1w': '1w',
                '1M': '1month',
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/7f682234-3eb1-48ab-a5ec-250a3227c985',
                'api': {
                    'public': 'https://api.backpack.exchange',
                    'private': 'https://api.backpack.exchange',
                },
                'www': 'https://backpack.exchange/',
                'doc': 'https://docs.backpack.exchange/',
                'referral': 'https://backpack.exchange/join/ccxt',
            },
            'api': {
                'public': {
                    'get': {
                        'api/v1/assets': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/collateral': { 'cost': 1 } as Endpoint<List>, // not used
                        'api/v1/borrowLend/markets': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/borrowLend/markets/history': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/borrowLend/apy': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/markets': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/market': { 'cost': 1 } as Endpoint<Dict>, // not used
                        'api/v1/ticker': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/tickers': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/depth': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/prediction': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/prediction/tags': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/market-sessions': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/market-holidays': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/stockSessions': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/stockHolidays': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/stockIndicativeQuote': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/securities': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/klines': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/markPrices': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/openInterest': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/fundingRates': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/status': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/ping': { 'cost': 1 } as Endpoint<string>, // todo check if it is needed for ws
                        'api/v1/time': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/wallets': { 'cost': 1 } as Endpoint<List>, // not used
                        'api/v1/trades': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/trades/history': { 'cost': 1 } as Endpoint<List>, // done
                    },
                },
                'private': {
                    'get': {
                        'api/v1/account': { 'cost': 1 } as Endpoint<Dict>, // todo fetchTradingFee
                        'api/v1/account/limits/borrow': { 'cost': 1 } as Endpoint<Dict>, // not used
                        'api/v1/account/limits/order': { 'cost': 1 } as Endpoint<Dict>, // not used
                        'api/v1/account/limits/withdrawal': { 'cost': 1 } as Endpoint<Dict>, // not used
                        'api/v1/borrowLend/positions': { 'cost': 1 } as Endpoint<List>, // todo fetchBorrowInterest
                        'api/v1/borrowLend/position/liquidationPrice': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/capital': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/capital/collateral': { 'cost': 1 } as Endpoint<Dict>, // not used
                        'wapi/v1/capital/deposits': { 'cost': 1 } as Endpoint<List>, // done
                        'wapi/v1/capital/deposit/address': { 'cost': 1 } as Endpoint<Dict>, // done
                        'wapi/v1/capital/withdrawals': { 'cost': 1 } as Endpoint<List>, // todo complete after withdrawal
                        'api/v1/position': { 'cost': 1 } as Endpoint<List>, // done but todo check if all is right
                        'wapi/v1/history/borrowLend': { 'cost': 1 } as Endpoint<List>, // not used
                        'wapi/v1/history/interest': { 'cost': 1 } as Endpoint<List>, // not used
                        'wapi/v1/history/borrowLend/positions': { 'cost': 1 } as Endpoint<List>, // not used
                        'wapi/v1/history/dust': { 'cost': 1 } as Endpoint<List>, // not used
                        'wapi/v1/history/fills': { 'cost': 1 } as Endpoint<List>, // done
                        'wapi/v1/history/funding': { 'cost': 1 } as Endpoint<List>, // done
                        'wapi/v1/history/position': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/orders': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/rfqs': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/rfq': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/quote': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/rfq/fill': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/quote/fill': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/settlement': { 'cost': 1 } as Endpoint<List>,
                        'wapi/v1/history/strategies': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/strategy': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/strategies': { 'cost': 1 } as Endpoint<List>,
                        'api/v1/order': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/orders': { 'cost': 1 } as Endpoint<List>, // done
                    },
                    'post': {
                        'api/v1/account/convertDust': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/borrowLend': { 'cost': 1 } as Endpoint<Dict>, // todo borrowCrossMargin
                        'wapi/v1/capital/withdrawals': { 'cost': 1 } as Endpoint<Dict>, // todo complete after withdrawal
                        'api/v1/order': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/orders': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/rfq': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/rfq/accept': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/rfq/cancel': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/rfq/quote': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/strategy': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'api/v1/order': { 'cost': 1 } as Endpoint<Dict>, // done
                        'api/v1/orders': { 'cost': 1 } as Endpoint<List>, // done
                        'api/v1/strategy': { 'cost': 1 } as Endpoint<Dict>,
                        'api/v1/strategies': { 'cost': 1 } as Endpoint<List>,
                    },
                    'patch': {
                        'api/v1/account': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'features': {
                'default': {
                    'sandbox': false,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': true,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'GTC': true,
                            'IOC': true,
                            'FOK': true,
                            'PO': true,
                            'GTD': false,
                        },
                        'hedged': false,
                        'trailing': false,
                        'leverage': false,
                        'marketBuyByCost': true,
                        'marketBuyRequiresPrice': true,
                        'selfTradePrevention': {
                            'EXPIRE_MAKER': true,
                            'EXPIRE_TAKER': true,
                            'EXPIRE_BOTH': true,
                            'NONE': false,
                        },
                        'iceberg': false,
                    },
                    'createOrders': {
                        'max': 20,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'symbolRequired': false,
                    },
                    'fetchOrder': undefined,
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': 1000,
                        'trigger': true,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': {
                        'marginMode': false,
                        'limit': 1000,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'trigger': true,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchClosedOrders': undefined,
                    'fetchOHLCV': {
                        'paginate': false,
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
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
            },
            'precisionMode': TICK_SIZE,
            'options': {
                'instructions': {
                    'api/v1/account': {
                        'GET': 'accountQuery',
                        'PATCH': 'accountUpdate',
                    },
                    'api/v1/capital': {
                        'GET': 'balanceQuery',
                    },
                    'api/v1/account/limits/borrow': {
                        'GET': 'maxBorrowQuantity',
                    },
                    'api/v1/account/limits/order': {
                        'GET': 'maxOrderQuantity',
                    },
                    'api/v1/account/limits/withdrawal': {
                        'GET': 'maxWithdrawalQuantity',
                    },
                    'api/v1/borrowLend/positions': {
                        'GET': 'borrowLendPositionQuery',
                    },
                    'api/v1/borrowLend': {
                        'POST': 'borrowLendExecute',
                    },
                    'wapi/v1/history/borrowLend/positions': {
                        'GET': 'borrowPositionHistoryQueryAll',
                    },
                    'wapi/v1/history/borrowLend': {
                        'GET': 'borrowHistoryQueryAll',
                    },
                    'wapi/v1/history/dust': {
                        'GET': 'dustHistoryQueryAll',
                    },
                    'api/v1/capital/collateral': {
                        'GET': 'collateralQuery',
                    },
                    'wapi/v1/capital/deposit/address': {
                        'GET': 'depositAddressQuery',
                    },
                    'wapi/v1/capital/deposits': {
                        'GET': 'depositQueryAll',
                    },
                    'wapi/v1/history/fills': {
                        'GET': 'fillHistoryQueryAll',
                    },
                    'wapi/v1/history/funding': {
                        'GET': 'fundingHistoryQueryAll',
                    },
                    'wapi/v1/history/interest': {
                        'GET': 'interestHistoryQueryAll',
                    },
                    'api/v1/order': {
                        'GET': 'orderQuery',
                        'POST': 'orderExecute',
                        'DELETE': 'orderCancel',
                    },
                    'api/v1/orders': {
                        'GET': 'orderQueryAll',
                        'POST': 'orderExecute',
                        'DELETE': 'orderCancelAll',
                    },
                    'wapi/v1/history/orders': {
                        'GET': 'orderHistoryQueryAll',
                    },
                    'wapi/v1/history/pnl': {
                        'GET': 'pnlHistoryQueryAll',
                    },
                    'wapi/v1/history/rfq': {
                        'GET': 'rfqHistoryQueryAll',
                    },
                    'api/v1/rfq': {
                        'POST': 'rfqSubmit',
                    },
                    'api/v1/rfqs': {
                        'GET': 'rfqQuery',
                    },
                    'api/v1/rfq/accept': {
                        'POST': 'quoteAccept',
                    },
                    'api/v1/rfq/cancel': {
                        'POST': 'rfqCancel',
                    },
                    'wapi/v1/history/rfq/fill': {
                        'GET': 'rfqFillHistoryQueryAll',
                    },
                    'wapi/v1/history/quote/fill': {
                        'GET': 'quoteFillHistoryQueryAll',
                    },
                    'wapi/v1/history/quote': {
                        'GET': 'quoteHistoryQueryAll',
                    },
                    'wapi/v1/history/settlement': {
                        'GET': 'settlementHistoryQueryAll',
                    },
                    'api/v1/position': {
                        'GET': 'positionQuery',
                    },
                    'api/v1/rfq/quote': {
                        'POST': 'quoteSubmit',
                    },
                    'wapi/v1/history/strategies': {
                        'GET': 'strategyHistoryQueryAll',
                    },
                    'wapi/v1/capital/withdrawals': {
                        'GET': 'withdrawalQueryAll',
                        'POST': 'withdraw',
                    },
                },
                'recvWindow': 5000, // default is 5000, max is 60000
                'brokerId': '',
                'currencyIdsListForParseMarket': undefined,
                'broker': '',
                'timeDifference': 0, // the difference between system clock and the exchange server clock in milliseconds
                'adjustForTimeDifference': false, // controls the adjustment logic upon instantiation
                'networks': {
                    'APT': 'Aptos',
                    'ARBITRUM': 'Arbitrum',
                    'AVAX': 'Avalanche',
                    'BASE': 'Base',
                    'BERA': 'Berachain',
                    'BTC': 'Bitcoin',
                    'BCH': 'BitcoinCash',
                    'BEP20': 'Bsc',
                    'ADA': 'Cardano',
                    'DOGE': 'Dogecoin',
                    'ECLIPSE': 'Eclipse',
                    'EQUALSMONEY': 'EqualsMoney',
                    'ERC20': 'Ethereum',
                    'HYP': 'Hyperliquid',
                    'LTC': 'Litecoin',
                    'OPTIMISM': 'Optimism',
                    'MATIC': 'Polygon',
                    'SEI': 'Sei',
                    'SUI': 'Sui',
                    'SOL': 'Solana',
                    'STORY': 'Story',
                    'TRC20': 'Tron',
                    'XRP': 'XRP',
                },
                'networksById': {
                    'aptos': 'APT',
                    'arbitrum': 'ARBITRUM',
                    'avalanche': 'AVAX',
                    'base': 'BASE',
                    'berachain': 'BERA',
                    'bitcoin': 'BTC',
                    'bitcoincash': 'BCH',
                    'bsc': 'BEP20',
                    'cardano': 'ADA',
                    'dogecoin': 'DOGE',
                    'eclipse': 'ECLIPSE',
                    'equalsmoney': 'EQUALSMONEY',
                    'ethereum': 'ERC20',
                    'hyperliquid': 'HYP',
                    'litecoin': 'LTC',
                    'optimism': 'OPTIMISM',
                    'polygon': 'MATIC',
                    'sei': 'SEI',
                    'sui': 'SUI',
                    'solana': 'SOL',
                    'story': 'STORY',
                    'tron': 'TRC20',
                    'xrp': 'XRP',
                },
            },
            'commonCurrencies': {},
            'exceptions': {
                'exact': {
                    'INVALID_CLIENT_REQUEST': BadRequest,
                    'INVALID_ORDER': InvalidOrder,
                    'ACCOUNT_LIQUIDATING': BadRequest,
                    'BORROW_LIMIT': BadRequest,
                    'BORROW_REQUIRES_LEND_REDEEM': BadRequest,
                    'FORBIDDEN': OperationRejected,
                    'INSUFFICIENT_FUNDS': InsufficientFunds,
                    'INSUFFICIENT_MARGIN': InsufficientFunds,
                    'INSUFFICIENT_SUPPLY': InsufficientFunds,
                    'INVALID_ASSET': BadRequest,
                    'INVALID_MARKET': BadSymbol,
                    'INVALID_PRICE': InvalidOrder, // {"code":"INVALID_PRICE","message":"Price is too far from the last active price"}
                    'INVALID_POSITION_ID': BadRequest,
                    'INVALID_QUANTITY': BadRequest,
                    'INVALID_RANGE': BadRequest,
                    'INVALID_SIGNATURE': AuthenticationError,
                    'INVALID_SOURCE': BadRequest,
                    'INVALID_SYMBOL': BadSymbol,
                    'INVALID_TWO_FACTOR_CODE': BadRequest,
                    'LEND_LIMIT': BadRequest,
                    'LEND_REQUIRES_BORROW_REPAY': BadRequest,
                    'MAINTENANCE': ExchangeError,
                    'MAX_LEVERAGE_REACHED': InsufficientFunds,
                    'NOT_IMPLEMENTED': OperationFailed,
                    'ORDER_LIMIT': OperationRejected,
                    'POSITION_LIMIT': OperationRejected,
                    'PRECONDITION_FAILED': OperationFailed,
                    'RESOURCE_NOT_FOUND': ExchangeNotAvailable,
                    'SERVER_ERROR': NetworkError,
                    'TIMEOUT': RequestTimeout,
                    'TOO_MANY_REQUESTS': RateLimitExceeded,
                    'TRADING_PAUSED': ExchangeNotAvailable,
                    'UNAUTHORIZED': AuthenticationError,
                },
                // Bad Request parse request payload error: failed to parse "MarketSymbol": Invalid market symbol (occurred while parsing "OrderExecutePayload")
                // failed to parse parameter `interval`: failed to parse "KlineInterval": Expect a valid enumeration value.
                'broad': {},
            },
        });
    }

    /**
     * @method
     * @name backpack#fetchCurrencies
     * @description fetches available crypto and tokenized stock currencies from the assets endpoint
     * @see https://docs.backpack.exchange/#tag/Assets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] return tokenized stock assets only
     * @returns {object} an associative dictionary of currencies
     */
    override async fetchCurrencies (params: Dict = {}): Promise<Currencies> {
        const [ stock, query ] = this.handleOptionBoolAndParams (params, 'fetchCurrencies', 'stock', false);
        const response: List = await this.publicGetApiV1Assets (query);
        //
        //     [
        //         {
        //             "coingeckoId": "jito-governance-token",
        //             "displayName": "Jito",
        //             "symbol": "JTO",
        //             "tokens": [
        //                 {
        //                     "blockchain": "Solana",
        //                     "contractAddress": "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
        //                     "depositEnabled": true,
        //                     "displayName": "Jito",
        //                     "maximumWithdrawal": null,
        //                     "minimumDeposit": "0.28",
        //                     "minimumWithdrawal": "0.58",
        //                     "withdrawEnabled": true,
        //                     "withdrawalFee": "0.29"
        //                 }
        //             ]
        //         }
        //         ...
        //     ]
        //
        const currencies: Currencies = {};
        for (let i = 0; i < response.length; i++) {
            const currency = this.parseCurrency (this.safeDict (response, i, {}));
            if (!stock || (this.safeString (currency, 'type') === 'other')) {
                const currencyCode: string = this.safeString (currency, 'code', '');
                currencies[currencyCode] = currency;
            }
        }
        return currencies;
    }

    override parseCurrency (rawCurrency: Dict): CurrencyInterface {
        const currencyId = this.safeString (rawCurrency, 'symbol');
        const symbol = this.safeString (rawCurrency, 'symbol', '');
        const stock = symbol.endsWith ('.US') || symbol.endsWith ('.HK');
        const code = this.safeCurrencyCode (currencyId);
        const networks: Dict[] = this.safeList (rawCurrency, 'tokens', []);
        const parsedNetworks: Dict = {};
        for (let j = 0; j < networks.length; j++) {
            const network = networks[j];
            const networkId = this.safeString (network, 'blockchain');
            const networkIdLowerCase = this.safeStringLower (network, 'blockchain');
            const networkCode = this.networkIdToCode (networkIdLowerCase, code);
            if (networkCode !== undefined) {
                parsedNetworks[networkCode] = {
                    'id': networkId,
                    'network': networkCode,
                    'limits': {
                        'withdraw': {
                            'min': this.safeNumber (network, 'minimumWithdrawal'),
                            'max': this.parseNumber (this.omitZero (this.safeString (network, 'maximumWithdrawal'))),
                        },
                        'deposit': {
                            'min': this.safeNumber (network, 'minimumDeposit'),
                            'max': undefined,
                        },
                    },
                    'active': undefined,
                    'deposit': this.safeBool (network, 'depositEnabled'),
                    'withdraw': this.safeBool (network, 'withdrawEnabled'),
                    'fee': this.safeNumber (network, 'withdrawalFee'),
                    'precision': undefined,
                    'info': network,
                };
            }
        }
        let active: Bool = undefined;
        let deposit: Bool = undefined;
        let withdraw: Bool = undefined;
        if (this.isEmpty (parsedNetworks)) { // if networks are not provided
            if (!stock) {
                active = false;
            }
            deposit = false;
            withdraw = false;
        }
        const assetType = (stock) ? 'other' : 'crypto';
        return this.safeCurrencyStructure ({
            'id': currencyId,
            'code': code,
            'precision': undefined,
            'type': assetType,
            'name': this.safeString (rawCurrency, 'displayName'),
            'active': active,
            'deposit': deposit,
            'withdraw': withdraw,
            'fee': undefined,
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
            'networks': parsedNetworks,
            'info': rawCurrency,
        });
    }

    /**
     * @method
     * @name backpack#fetchMarkets
     * @description retrieves venue markets and tokenized stock RFQ markets discovered from securities
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_markets
     * @see https://docs.backpack.exchange/#tag/Stocks/operation/get_securities
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] return tokenized stock markets only
     * @param {string|string[]} [params.marketType] market types to discover: spot, swap or stock
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        if (this.safeBool (this.options, 'adjustForTimeDifference', false)) {
            await this.loadTimeDifference ();
        }
        const [ stock, query ] = this.handleOptionBoolAndParams (params, 'fetchMarkets', 'stock', false);
        const marketType = this.safeString (query, 'marketType');
        const defaultTypes: string[] = [];
        if (marketType !== undefined) {
            defaultTypes.push (marketType);
        } else {
            defaultTypes.push ('SPOT');
            defaultTypes.push ('PERP');
            defaultTypes.push ('RFQ');
        }
        const requestedTypes = this.safeList (query, 'marketType', defaultTypes);
        const aliases: Dict = { 'spot': 'SPOT', 'swap': 'PERP', 'stock': 'RFQ' };
        const supportedTypes = [ 'SPOT', 'PERP', 'RFQ' ];
        const marketTypes: Strings = [];
        for (let i = 0; i < requestedTypes.length; i++) {
            const requestedType = this.safeString (requestedTypes, i, '');
            const normalizedType = this.safeString (aliases, requestedType, requestedType);
            if (!this.inArray (normalizedType, supportedTypes)) {
                throw new BadRequest (this.id + ' fetchMarkets() unsupported marketType ' + requestedType);
            }
            if (!this.inArray (normalizedType, marketTypes)) {
                marketTypes.push (normalizedType);
            }
        }
        const includeRfq = this.inArray ('RFQ', marketTypes);
        const marketQuery = this.omit (query, 'marketType');
        if ('marketType' in query) {
            marketQuery['marketType'] = marketTypes;
        }
        const response: List = await this.publicGetApiV1Markets (marketQuery);
        const securities: Dict[] = this.toArray (await this.requestMarketSecurities (includeRfq));
        const securityById = this.indexBy (securities, 'asset');
        const markets: Market[] = [];
        const marketIds: Dict = {};
        for (let i = 0; i < response.length; i++) {
            const rawMarket = this.safeDict (response, i, {});
            const rawType = this.safeString (rawMarket, 'marketType', '');
            if (!this.inArray (rawType, marketTypes)) {
                continue;
            }
            const security = this.safeDict (securityById, this.safeString (rawMarket, 'baseSymbol'));
            const marketData = (security === undefined) ? rawMarket : this.extend (rawMarket, { 'security': security });
            const market = this.parseMarket (marketData);
            if (market !== undefined) {
                const marketId = this.safeString (market, 'id');
                if ((marketId === undefined) || (marketId in marketIds)) {
                    continue;
                }
                marketIds[marketId] = true;
                if (!stock || this.safeBool (market, 'stock', false)) {
                    markets.push (market);
                }
            }
        }
        if (includeRfq) {
            for (let i = 0; i < securities.length; i++) {
                const security = securities[i];
                const assetId = this.safeString (security, 'asset');
                if (assetId === undefined) {
                    continue;
                }
                const marketId = assetId + '_USDC_RFQ';
                if (!(marketId in marketIds)) {
                    const market = this.parseMarket ({ 'symbol': marketId, 'baseSymbol': assetId, 'quoteSymbol': 'USDC', 'marketType': 'RFQ', 'rwaMarketType': 'STOCK', 'security': security });
                    if (market !== undefined) {
                        marketIds[marketId] = true;
                        markets.push (market);
                    }
                }
            }
        }
        return markets;
    }

    override parseMarket (market: Dict): Market {
        //
        //     [
        //         {
        //             "baseSymbol": "SOL",
        //             "createdAt": "2025-01-21T06:34:54.691858",
        //             "filters": {
        //                 "price": {
        //                     "borrowmarketFeeMaxMultiplier": null,
        //                     "borrowmarketFeeMinMultiplier": null,
        //                     "maxImpactMultiplier": "1.03",
        //                     "maxMultiplier": "1.25",
        //                     "maxPrice": null,
        //                     "meanMarkPriceBand": {
        //                         "maxMultiplier": "1.15",
        //                         "minMultiplier": "0.9"
        //                     },
        //                     "meanPremiumBand": null,
        //                     "minImpactMultiplier": "0.97",
        //                     "minMultiplier": "0.75",
        //                     "minPrice": "0.01",
        //                     "tickSize": "0.01"
        //                 },
        //                 "quantity": {
        //                     "maxQuantity": null,
        //                     "minQuantity": "0.01",
        //                     "stepSize": "0.01"
        //                 }
        //             },
        //             "fundingInterval": 28800000,
        //             "fundingRateLowerBound": null,
        //             "fundingRateUpperBound": null,
        //             "imfFunction": null,
        //             "marketType": "SPOT",
        //             "mmfFunction": null,
        //             "openInterestLimit": "0",
        //             "orderBookState": "Open",
        //             "quoteSymbol": "USDC",
        //             "symbol": "SOL_USDC"
        //         },
        //         {
        //             "baseSymbol": "SOL",
        //             "createdAt": "2025-01-21T06:34:54.691858",
        //             "filters": {
        //                 "price": {
        //                     "borrowEntryFeeMaxMultiplier": null,
        //                     "borrowEntryFeeMinMultiplier": null,
        //                     "maxImpactMultiplier": "1.03",
        //                     "maxMultiplier": "1.25",
        //                     "maxPrice": "1000",
        //                     "meanMarkPriceBand": {
        //                         "maxMultiplier": "1.1",
        //                         "minMultiplier": "0.9"
        //                     },
        //                     "meanPremiumBand": {
        //                         "tolerancePct": "0.05"
        //                     },
        //                     "minImpactMultiplier": "0.97",
        //                     "minMultiplier": "0.75",
        //                     "minPrice": "0.01",
        //                     "tickSize": "0.01"
        //                 },
        //                 "quantity": {
        //                     "maxQuantity": null,
        //                     "minQuantity": "0.01",
        //                     "stepSize": "0.01"
        //                 }
        //             },
        //             "fundingInterval": "28800000",
        //             "fundingRateLowerBound": "-100",
        //             "fundingRateUpperBound": "100",
        //             "imfFunction": {
        //                 "base": "0.02",
        //                 "factor": "0.0001275",
        //                 "type": "sqrt"
        //             },
        //             "marketType": "PERP",
        //             "mmfFunction": {
        //                 "base": "0.0125",
        //                 "factor": "0.0000765",
        //                 "type": "sqrt"
        //             },
        //             "openInterestLimit": "4000000",
        //             "orderBookState": "Open",
        //             "quoteSymbol": "USDC",
        //             "symbol": "SOL_USDC_PERP"
        //         }
        //     ]
        //
        // fetchMarkets stock
        //
        //     [
        //         {
        //             {
        //                 "asset": "QNDX.US",
        //                 "cusip": null,
        //                 "name": "State Street SPDR Portfolio Nasdaq 100 ETF",
        //                 "sessions": [
        //                     {
        //                         "maxQuantity": "1000",
        //                         "minQuantity": "1",
        //                         "name": "US_EQUITIES_PRE_MARKET",
        //                         "stepSize": "1"
        //                     },
        //                     {
        //                         "maxQuantity": "10000",
        //                         "minQuantity": "0.01",
        //                         "name": "US_EQUITIES_REGULAR",
        //                         "stepSize": "0.01"
        //                     },
        //                     {
        //                         "maxQuantity": "1000",
        //                         "minQuantity": "1",
        //                         "name": "US_EQUITIES_POST_MARKET",
        //                         "stepSize": "1"
        //                     }
        //                 ]
        //             },
        //         }
        //     ]
        //
        const id = this.safeString (market, 'symbol');
        const baseId = this.safeString (market, 'baseSymbol');
        const quoteId = this.safeString (market, 'quoteSymbol');
        const base = this.safeCurrencyCode (baseId);
        const quote = this.safeCurrencyCode (quoteId);
        if ((base === undefined) || (quote === undefined)) {
            return undefined;
        }
        let symbol: string = base + '/' + quote;
        const filters = this.safeDict (market, 'filters', {});
        const priceFilter = this.safeDict (filters, 'price', {});
        const maxPrice = this.safeNumber (priceFilter, 'maxPrice');
        const minPrice = this.safeNumber (priceFilter, 'minPrice');
        const pricePrecision = this.safeNumber (priceFilter, 'tickSize');
        const quantityFilter = this.safeDict (filters, 'quantity', {});
        let maxQuantity: Num = this.safeNumber (quantityFilter, 'maxQuantity');
        let minQuantity = this.safeNumber (quantityFilter, 'minQuantity');
        let amountPrecision = this.safeNumber (quantityFilter, 'stepSize');
        let type: MarketType | undefined = undefined;
        const rawType = this.safeString (market, 'marketType');
        const rfq = rawType === 'RFQ';
        const security = this.safeDict (market, 'security');
        const baseSymbol = this.safeString (market, 'baseSymbol', '');
        const stock = (this.safeString (market, 'rwaMarketType') === 'STOCK') || (security !== undefined) || baseSymbol.endsWith ('.US') || baseSymbol.endsWith ('.HK');
        const typeOfMarket = this.parseMarketType (rawType);
        let linear: Bool = undefined;
        let inverse: Bool = undefined;
        let settle: Str = undefined;
        let settleId: Str = undefined;
        let contractSize: Num = undefined;
        if ((typeOfMarket === 'spot') || rfq) {
            type = 'spot';
            if (rfq) {
                symbol = base + '.RFQ/' + quote;
                const sessions = this.safeList (security, 'sessions', []);
                let stepSize: Str = undefined;
                let minimum: Str = undefined;
                let maximum: Str = undefined;
                let unbounded = false;
                for (let i = 0; i < sessions.length; i++) {
                    const sessionStep = this.safeString (sessions[i], 'stepSize');
                    if ((sessionStep !== undefined) && ((stepSize === undefined) || Precise.stringLt (sessionStep, stepSize))) {
                        stepSize = sessionStep;
                    }
                    const sessionMin = this.safeString (sessions[i], 'minQuantity');
                    const sessionMax = this.safeString (sessions[i], 'maxQuantity');
                    if ((sessionMin !== undefined) && ((minimum === undefined) || Precise.stringLt (sessionMin, minimum))) {
                        minimum = sessionMin;
                    }
                    if (sessionMax === undefined) {
                        unbounded = true;
                    } else if ((maximum === undefined) || Precise.stringGt (sessionMax, maximum)) {
                        maximum = sessionMax;
                    }
                }
                const sessionsLength = sessions.length;
                if (sessionsLength > 0) {
                    amountPrecision = this.parseNumber (stepSize);
                    minQuantity = this.parseNumber (minimum);
                    if (unbounded) {
                        maxQuantity = undefined;
                    } else {
                        maxQuantity = this.parseNumber (maximum);
                    }
                }
            }
        } else if (typeOfMarket === 'swap') {
            type = 'swap';
            linear = true;
            inverse = false;
            settleId = this.safeString (market, 'quoteSymbol');
            settle = this.safeCurrencyCode (settleId);
            symbol = base + '/' + quote + ':' + quote; // settle is the quote currency
            contractSize = this.parseNumber ('1');
        } else {
            return undefined;
        }
        const orderBookState = this.safeString (market, 'orderBookState');
        // RFQ active means listed, not currently in session; an explicit order book state takes precedence.
        const active = (rfq && (orderBookState === undefined)) ? ((id !== undefined) || (this.safeString (security, 'asset') !== undefined)) : (orderBookState === 'Open');
        const executionModel = (rfq) ? 'rfq' : undefined;
        return this.safeMarketStructure ({
            'id': id,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': baseId,
            'quoteId': quoteId,
            'settleId': settleId,
            'type': type,
            'spot': type === 'spot',
            'margin': (type === 'spot') && !stock && !rfq,
            'stock': stock,
            'executionModel': executionModel,
            'swap': type === 'swap',
            'future': false,
            'option': false,
            'active': active,
            'contract': type !== 'spot',
            'linear': linear,
            'inverse': inverse,
            'taker': undefined, // todo check commission
            'maker': undefined, // todo check commission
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
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': minQuantity,
                    'max': maxQuantity,
                },
                'price': {
                    'min': minPrice,
                    'max': maxPrice,
                },
                'cost': {
                    'min': undefined,
                    'max': undefined,
                },
            },
            'created': this.parse8601 (this.safeString (market, 'createdAt')),
            'info': market,
        });
    }

    /**
     * @ignore
     * @method
     * @name backpack#handleStockParams
     * @description resolves the stock market filter
     * @param {string} methodName calling method
     * @param {object} params exchange-specific parameters
     * @param {object} [market] resolved market
     * @returns {Array} stock flag and remaining parameters
     */
    handleStockParams (methodName: string, params: Dict, market: Market = undefined): [ Bool, Dict ] {
        const defaultStock = this.safeBool (market, 'stock', false);
        const [ stock, query ] = this.handleOptionBoolAndParams (params, methodName, 'stock', defaultStock);
        if ((market !== undefined) && stock && !this.safeBool (market, 'stock', false)) {
            throw new BadSymbol (this.id + ' ' + methodName + '() requires a stock market');
        }
        if (stock === true) {
            return [ true, query ];
        }
        return [ false, query ];
    }

    async requestMarketSecurities (includeRfq: boolean): Promise<Dict[]> {
        if (includeRfq === true) {
            return await this.fetchSecurities ();
        }
        return [];
    }

    /**
     * @ignore
     * @method
     * @name backpack#fetchSecurities
     * @description fetches stock security metadata and session-specific share quantity constraints
     * @see https://docs.backpack.exchange/#tag/Stocks/operation/get_securities
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} security metadata, not account holdings or proof of equity ownership
     */
    async fetchSecurities (params: Dict = {}): Promise<Dict[]> {
        const response = await this.publicGetApiV1Securities (params);
        this.options['securities'] = response;
        return response;
    }

    /**
     * @ignore
     * @method
     * @name backpack#fetchStockIndicativeQuote
     * @description fetches a size-specific indicative stock quote without submitting or accepting an RFQ
     * @see https://docs.backpack.exchange/#tag/Stocks/operation/get_stock_indicative_quote
     * @param {string} symbol unified stock market symbol
     * @param {string} side buy or sell
     * @param {float} amount number of base shares
     * @param {object} [params] extra exchange-specific parameters
     * @param {boolean} [params.stock] selects tokenized stock data; inferred from symbol when omitted
     * @returns {object} indicative quote with availability, session constraints and non-guaranteed prices
     */
    async fetchStockIndicativeQuote (symbol: Str, side: OrderSide, amount: number, params: Dict = {}): Promise<Dict> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('fetchStockIndicativeQuote', params, market);
        if (market['stock'] !== true) {
            throw new BadSymbol (this.id + ' fetchStockIndicativeQuote() requires a stock market');
        }
        if ((side !== 'buy') && (side !== 'sell')) {
            throw new BadRequest (this.id + ' fetchStockIndicativeQuote() requires buy or sell');
        }
        const amountString = this.numberToString (amount);
        if ((amountString === undefined) || !Precise.stringGt (amountString, '0')) {
            throw new InvalidOrder (this.id + ' fetchStockIndicativeQuote() requires a positive base share quantity');
        }
        const request: Dict = { 'symbol': market['baseId'], 'side': this.encodeOrderSide (side), 'quantity': this.numberToString (amount) };
        return await this.publicGetApiV1StockIndicativeQuote (this.extend (query, request));
    }

    /**
     * @ignore
     * @method
     * @name backpack#rfqConversionMarket
     * @description resolves a stock RFQ market for a currency conversion pair
     * @param {string} fromCode source currency code
     * @param {string} toCode destination currency code
     * @returns {object} resolved stock RFQ market
     */
    rfqConversionMarket (fromCode: string, toCode: string): MarketInterface {
        const fromIsStock = fromCode.endsWith ('.US') || fromCode.endsWith ('.HK');
        const toIsStock = toCode.endsWith ('.US') || toCode.endsWith ('.HK');
        if (fromIsStock === toIsStock) {
            throw new NotSupported (this.id + ' conversion requires exactly one stock currency');
        }
        let stockCode = fromCode;
        let quoteCode = toCode;
        if (!fromIsStock) {
            stockCode = toCode;
            quoteCode = fromCode;
        }
        const symbol = stockCode + '.RFQ/' + quoteCode;
        const market = this.safeDict (this.markets, symbol);
        if ((market === undefined) || (this.safeString (market, 'executionModel') !== 'rfq') || !this.safeBool (market, 'stock', false)) {
            throw new BadSymbol (this.id + ' conversion requires a listed stock RFQ market: ' + symbol);
        }
        return market as MarketInterface;
    }

    /**
     * @ignore
     * @method
     * @name backpack#parseConversion
     * @description converts a submitted or accepted RFQ order into a conversion structure
     * @param {object} order parsed RFQ order
     * @param {object} [fromCurrency] source currency
     * @param {object} [toCurrency] destination currency
     * @returns {object} unified conversion structure
     */
    override parseConversion (order: Dict, fromCurrency: Currency = undefined, toCurrency: Currency = undefined): Conversion {
        const fromCode = this.safeString (fromCurrency, 'code');
        const toCode = this.safeString (toCurrency, 'code');
        if ((fromCode === undefined) || (toCode === undefined)) {
            throw new ArgumentsRequired (this.id + ' parseConversion() requires source and destination currencies');
        }
        const market = this.rfqConversionMarket (fromCode, toCode);
        const fromIsBase = fromCode === this.safeString (market, 'base');
        const filled = this.safeNumber (order, 'filled');
        const cost = this.safeNumber (order, 'cost');
        const fee = this.safeDict (order, 'fee');
        const timestamp = this.safeInteger (order, 'timestamp');
        const fromAmount = (fromIsBase) ? filled : cost;
        const toAmount = (fromIsBase) ? cost : filled;
        return {
            'info': this.safeDict (order, 'info'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'id': this.safeString (order, 'id'),
            'fromCurrency': this.safeCurrencyCode (fromCode),
            'fromAmount': fromAmount,
            'toCurrency': this.safeCurrencyCode (toCode),
            'toAmount': toAmount,
            'price': this.safeNumber2 (order, 'average', 'price'),
            'fee': this.safeNumber (fee, 'cost'),
        } as Conversion;
    }

    /**
     * @method
     * @name backpack#fetchConvertQuote
     * @description fetches an indicative quote for converting between a tokenized stock and its quote currency
     * @see https://docs.backpack.exchange/#tag/Stocks/operation/get_stock_indicative_quote
     * @param {string} fromCode the currency to convert from
     * @param {string} toCode the currency to convert to
     * @param {float} amount amount in units of the from currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.price] optional limit price when converting quote currency to stock
     * @returns {object} indicative conversion estimate; the price is a bound and is not guaranteed
     */
    override async fetchConvertQuote (fromCode: string, toCode: string, amount: Num = undefined, params: Dict = {}): Promise<Conversion> {
        let amountString = this.numberToString (amount);
        if ((amountString === undefined) || !Precise.stringGt (amountString, '0')) {
            throw new ArgumentsRequired (this.id + ' fetchConvertQuote() requires a positive amount');
        }
        await this.loadMarkets ();
        const market = this.rfqConversionMarket (fromCode, toCode);
        const marketSymbol = this.safeString (market, 'symbol');
        const fromIsBase = fromCode === this.safeString (market, 'base');
        const side: OrderSide = (fromIsBase) ? 'sell' : 'buy';
        if (!fromIsBase) {
            const initialQuote = await this.fetchStockIndicativeQuote (marketSymbol, side, 1, { 'stock': true });
            const initialPrice = this.safeString (initialQuote, 'price');
            if (!this.safeBool (initialQuote, 'available', false) || (initialPrice === undefined)) {
                throw new InvalidOrder (this.id + ' fetchConvertQuote() stock indicative quote unavailable: ' + this.safeString (initialQuote, 'reason', 'priceUnavailable'));
            }
            let priceParam = this.safeString (params, 'price');
            if (priceParam === undefined) {
                priceParam = initialPrice;
            }
            if (!Precise.stringGt (priceParam, '0')) {
                throw new InvalidOrder (this.id + ' fetchConvertQuote() price must be positive');
            }
            const rawQuantity = Precise.stringDiv (amountString, priceParam, 18);
            const preciseQuantity = this.amountToPrecision (marketSymbol, this.parseNumber (rawQuantity));
            if (preciseQuantity === undefined) {
                throw new InvalidOrder (this.id + ' fetchConvertQuote() could not determine a stock quantity');
            }
            amountString = preciseQuantity;
            if (!Precise.stringGt (amountString, '0')) {
                throw new InvalidOrder (this.id + ' fetchConvertQuote() amount is too small for one stock increment');
            }
        }
        let quote = await this.fetchStockIndicativeQuote (marketSymbol, side, this.parseNumber (amountString), { 'stock': true });
        if (!this.safeBool (quote, 'available', false) || (this.safeString (quote, 'price') === undefined)) {
            throw new InvalidOrder (this.id + ' fetchConvertQuote() stock indicative quote unavailable: ' + this.safeString (quote, 'reason', 'priceUnavailable'));
        }
        if (!fromIsBase) {
            const quoteQuantity = this.safeString (quote, 'quoteQuantity');
            const quantityFilter = this.safeDict (quote, 'quantityFilter', {});
            const stepSize = this.safeString (quantityFilter, 'stepSize');
            if ((quoteQuantity !== undefined) && (stepSize !== undefined) && Precise.stringGt (quoteQuantity, this.numberToString (amount))) {
                const reducedQuantity = Precise.stringSub (amountString, stepSize);
                if ((reducedQuantity === undefined) || !Precise.stringGt (reducedQuantity, '0')) {
                    throw new InvalidOrder (this.id + ' fetchConvertQuote() amount is too small for one stock increment');
                }
                amountString = reducedQuantity;
                quote = await this.fetchStockIndicativeQuote (marketSymbol, side, this.parseNumber (amountString), { 'stock': true });
                if (!this.safeBool (quote, 'available', false) || (this.safeString (quote, 'price') === undefined)) {
                    throw new InvalidOrder (this.id + ' fetchConvertQuote() stock indicative quote unavailable: ' + this.safeString (quote, 'reason', 'priceUnavailable'));
                }
            }
            const finalQuoteQuantity = this.safeString (quote, 'quoteQuantity');
            if ((finalQuoteQuantity !== undefined) && Precise.stringGt (finalQuoteQuantity, this.numberToString (amount))) {
                throw new InvalidOrder (this.id + ' fetchConvertQuote() rounded stock quantity exceeds the requested quote-currency amount');
            }
        }
        const quoteAmount = this.safeNumber (quote, 'quoteQuantity');
        const baseAmount = this.parseNumber (amountString);
        const fromCurrency = this.safeCurrencyCode (fromCode);
        const toCurrency = this.safeCurrencyCode (toCode);
        const fromAmount = (fromIsBase) ? baseAmount : quoteAmount;
        const toAmount = (fromIsBase) ? quoteAmount : baseAmount;
        return {
            'info': quote,
            'timestamp': this.safeInteger (quote, 'publishedAt'),
            'datetime': this.iso8601 (this.safeInteger (quote, 'publishedAt')),
            'id': undefined,
            'fromCurrency': fromCurrency,
            'fromAmount': fromAmount,
            'toCurrency': toCurrency,
            'toAmount': toAmount,
            'price': this.safeNumber (quote, 'price'),
            'fee': undefined,
        } as Conversion;
    }

    /**
     * @method
     * @name backpack#createConvertTrade
     * @description converts between a tokenized stock and its quote currency through a bounded RFQ
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/submit_rfq
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/accept_quote
     * @param {string} id RFQ identifier when accepting a quote, or a numeric client identifier for a new RFQ
     * @param {string} fromCode the currency to convert from
     * @param {string} toCode the currency to convert to
     * @param {float} [amount] amount in units of the from currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.quoteId] accept this quote for RFQ id supplied as id
     * @param {float} [params.price] price bound from fetchConvertQuote; required when buying stock
     * @param {float} [params.baseAmount] stock quantity when converting quote currency to stock
     * @param {int} [params.clientOrderId] requester client identifier for a newly submitted RFQ
     * @returns {object} conversion result; RFQ submission may remain open and is not necessarily a fill
     */
    override async createConvertTrade (id: string, fromCode: string, toCode: string, amount: Num = undefined, params: Dict = {}): Promise<Conversion> {
        await this.loadMarkets ();
        const market = this.rfqConversionMarket (fromCode, toCode);
        const [ , query ] = this.handleStockParams ('createConvertTrade', params, market);
        const quoteId = this.safeString (query, 'quoteId');
        if (quoteId !== undefined) {
            const acceptParams = this.omit (query, [ 'quoteId', 'price', 'baseAmount', 'clientOrderId' ]);
            const accepted: Order = await this.acceptRfqQuote (id, quoteId, this.safeSymbol (undefined, market), acceptParams);
            return this.parseConversion (accepted, this.currency (fromCode), this.currency (toCode));
        }
        const amountString = this.numberToString (amount);
        if ((amountString === undefined) || !Precise.stringGt (amountString, '0')) {
            throw new ArgumentsRequired (this.id + ' createConvertTrade() requires a positive amount');
        }
        const fromIsBase = fromCode === this.safeString (market, 'base');
        const side: OrderSide = (fromIsBase) ? 'sell' : 'buy';
        let quantity = this.numberToString (amount);
        let price = this.safeNumber (query, 'price');
        if (!fromIsBase) {
            const baseAmount = this.safeNumber (query, 'baseAmount');
            if (baseAmount !== undefined) {
                quantity = this.numberToString (baseAmount);
            } else {
                if ((price === undefined) || !Precise.stringGt (this.numberToString (price), '0')) {
                    const indicative = await this.fetchStockIndicativeQuote (this.safeSymbol (undefined, market), side, 1, { 'stock': true });
                    if (!this.safeBool (indicative, 'available', false)) {
                        throw new InvalidOrder (this.id + ' createConvertTrade() stock indicative quote unavailable: ' + this.safeString (indicative, 'reason', 'priceUnavailable'));
                    }
                    price = this.safeNumber (indicative, 'price');
                }
                if ((price === undefined) || !Precise.stringGt (this.numberToString (price), '0')) {
                    throw new InvalidOrder (this.id + ' createConvertTrade() buying stock requires a positive price bound');
                }
                const rawQuantity = Precise.stringDiv (this.numberToString (amount), this.numberToString (price), 18);
                const preciseQuantity = this.amountToPrecision (this.safeSymbol (undefined, market), this.parseNumber (rawQuantity));
                if (preciseQuantity === undefined) {
                    throw new InvalidOrder (this.id + ' createConvertTrade() could not determine a stock quantity');
                }
                quantity = preciseQuantity;
            }
            if ((price === undefined) || !Precise.stringGt (this.numberToString (price), '0')) {
                const indicative = await this.fetchStockIndicativeQuote (this.safeSymbol (undefined, market), side, this.parseNumber (quantity), { 'stock': true });
                if (!this.safeBool (indicative, 'available', false)) {
                    throw new InvalidOrder (this.id + ' createConvertTrade() stock indicative quote unavailable: ' + this.safeString (indicative, 'reason', 'priceUnavailable'));
                }
                price = this.safeNumber (indicative, 'price');
            }
            if ((price === undefined) || !Precise.stringGt (this.numberToString (price), '0')) {
                throw new InvalidOrder (this.id + ' createConvertTrade() buying stock requires a positive price bound');
            }
            let quoteCost = Precise.stringMul (quantity, this.numberToString (price));
            if (Precise.stringGt (quoteCost, this.numberToString (amount))) {
                const precision = this.safeDict (market, 'precision', {});
                const stepSize = this.numberToString (this.safeNumber (precision, 'amount'));
                if (!Precise.stringGt (stepSize, '0')) {
                    throw new InvalidOrder (this.id + ' createConvertTrade() cannot safely round stock quantity to the quote-currency budget');
                }
                const reducedQuantity = Precise.stringSub (quantity, stepSize);
                if ((reducedQuantity === undefined) || !Precise.stringGt (reducedQuantity, '0')) {
                    throw new InvalidOrder (this.id + ' createConvertTrade() stock quantity is too small for one increment');
                }
                quantity = reducedQuantity;
                quoteCost = Precise.stringMul (quantity, this.numberToString (price));
                if (!Precise.stringGt (quantity, '0') || Precise.stringGt (quoteCost, this.numberToString (amount))) {
                    throw new InvalidOrder (this.id + ' createConvertTrade() stock quantity exceeds the quote-currency amount');
                }
            }
        }
        let clientOrderId = this.safeInteger (query, 'clientOrderId');
        if (clientOrderId === undefined) {
            clientOrderId = this.safeInteger ({ 'id': id }, 'id');
        }
        const orderParams = this.omit (query, [ 'price', 'baseAmount', 'quoteId', 'clientOrderId' ]);
        if (clientOrderId !== undefined) {
            orderParams['clientOrderId'] = clientOrderId;
        }
        const order: Order = await this.createRfqOrder (this.safeSymbol (undefined, market), 'market', side, this.parseNumber (quantity), price, this.extend (orderParams, { 'stock': true }));
        return this.parseConversion (order, this.currency (fromCode), this.currency (toCode));
    }

    /**
     * @ignore
     * @method
     * @name backpack#stockDataRequest
     * @description resolves venue or external stock statistics without treating RFQs as an order book
     * @param {string} methodName calling method
     * @param {object} params exchange-specific parameters
     * @param {object} [market] resolved market
     * @returns {object} market data parameters
     */
    stockDataRequest (methodName: string, params: Dict, market: Market = undefined): Dict {
        const [ stockValue, query ] = this.handleStockParams (methodName, params, market);
        const stock: boolean = (stockValue === true);
        const request: Dict = this.extend ({}, query);
        let source = this.safeString (query, 'source');
        const marketInfo = this.safeDict (market, 'info', {});
        const isRfq = (market !== undefined) && (this.safeString (marketInfo, 'marketType') === 'RFQ');
        if (source === undefined) {
            source = (isRfq) ? 'External' : 'Venue';
        }
        if ((source !== 'Venue') && (source !== 'External')) {
            throw new BadRequest (this.id + ' ' + methodName + '() source must be Venue or External');
        }
        if (source === 'External') {
            if (!stock) {
                throw new BadRequest (this.id + ' ' + methodName + '() External provider data requires a stock market symbol or params.stock=true when no symbol is provided');
            }
            if ((market !== undefined) && !this.safeBool (market, 'stock', false)) {
                throw new BadSymbol (this.id + ' ' + methodName + '() External data requires a stock market');
            }
            request['source'] = source;
            if (methodName === 'fetchOHLCV') {
                const priceType = this.safeString (query, 'priceType', 'Last');
                const price = this.safeString (query, 'price');
                if ((priceType !== 'Last') || ((price !== undefined) && (price !== 'last'))) {
                    throw new BadRequest (this.id + ' fetchOHLCV() External data requires Last prices');
                }
                request['priceType'] = 'Last';
            } else {
                const interval = this.safeString (query, 'interval', '1d');
                if (interval !== '1d') {
                    throw new BadRequest (this.id + ' ' + methodName + '() External tickers require interval=1d');
                }
                request['interval'] = interval;
            }
        }
        if (market !== undefined) {
            if (isRfq) {
                request['symbol'] = this.safeString (market, 'baseId', '') + '_' + this.safeString (market, 'quoteId', '');
            } else {
                request['symbol'] = market['id'];
            }
        }
        return request;
    }

    /**
     * @ignore
     * @method
     * @name backpack#filterStockStructures
     * @description filters parsed account structures by securities metadata, never by RFQ execution alone
     * @param {Array} entries parsed trades or orders
     * @returns {Array} tokenized stock structures
     */
    filterStockStructures (entries: Dict[]): List {
        const result: List = [];
        for (let i = 0; i < entries.length; i++) {
            const symbol = this.safeString (entries[i], 'symbol');
            const market = this.safeDict (this.markets, symbol);
            if (this.safeBool (market, 'stock', false)) {
                result.push (entries[i]);
            }
        }
        return result;
    }

    parseMarketType (type: Str): Str {
        const types = {
            'SPOT': 'spot',
            'PERP': 'swap',
            // current types are described in the docs, but the exchange returns only 'SPOT' and 'PERP'
            // 'IPERP': 'swap',
            // 'DATED': 'swap',
            // 'PREDICTION': 'swap',
            // 'RFQ': 'swap',
        };
        return this.safeString (types, (type as string), type);
    }

    /**
     * @method
     * @name backpack#fetchTickers
     * @description fetches venue or external provider statistics, not executable RFQ prices
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_tickers
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] return tokenized stock tickers only; inferred from requested symbols when omitted
     * @param {string} [params.source] Venue or External; RFQ symbols default to External, other symbols default to Venue
     * @param {string} [params.interval] ticker interval, External requires 1d
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ stockOnly, query ] = this.handleOptionBoolAndParams (params, 'fetchTickers', 'stock', false);
        const source = this.safeString (query, 'source', 'Venue');
        let symbolsLength = 0;
        if (symbols !== undefined) {
            symbolsLength = symbols.length;
        }
        if (this.markets === undefined) {
            throw new ExchangeError (this.id + ' markets not loaded');
        }
        let symbolsResolved: string[] = Object.keys (this.markets);
        if (symbolsLength !== 0) {
            symbolsResolved = this.marketSymbols (symbols, undefined, false);
        }
        let hasRfqSymbol = false;
        let hasStockSymbol = false;
        if (symbols !== undefined) {
            for (let i = 0; i < symbolsResolved.length; i++) {
                const market = this.market (this.safeString (symbolsResolved, i));
                if (market['stock'] === true) {
                    hasStockSymbol = true;
                }
                if (this.safeString (market['info'], 'marketType') === 'RFQ') {
                    hasRfqSymbol = true;
                }
            }
        }
        const stockExplicitlyDisabled = !this.safeBool2 (params, 'stock', 'defaultStock', true);
        const needsExternalRfqTickers = (source === 'Venue') && (this.safeString (query, 'source') === undefined) && hasRfqSymbol && !stockExplicitlyDisabled;
        let requestParams: Dict = query;
        if ((source === 'External') && (stockOnly || hasStockSymbol) && !stockExplicitlyDisabled) {
            requestParams = this.extend (query, { 'stock': true });
        }
        const request = this.stockDataRequest ('fetchTickers', requestParams);
        const response = await this.publicGetApiV1Tickers (request);
        const tickers = this.parseTickers (response);
        const responseById = this.indexBy (response as List, 'symbol');
        let externalResponseById: Dict = {};
        if (needsExternalRfqTickers || (source === 'External')) {
            const externalParams = this.extend (query, { 'stock': true, 'source': 'External' });
            const externalResponse: List = await this.publicGetApiV1Tickers (this.stockDataRequest ('fetchTickers', externalParams));
            externalResponseById = this.indexBy (externalResponse, 'symbol');
        }
        const result: Tickers = {};
        for (let i = 0; i < symbolsResolved.length; i++) {
            const marketSymbol = symbolsResolved[i];
            const market = this.market (marketSymbol);
            if (stockOnly && (market['stock'] !== true)) {
                continue;
            }
            const marketIsRfq = this.safeString (market['info'], 'marketType') === 'RFQ';
            const ticker = this.safeDict (tickers, marketSymbol);
            if ((ticker !== undefined) && ((source !== 'External') || (market['stock'] === true))) {
                result[marketSymbol] = ticker as Ticker;
            } else if (marketIsRfq) {
                const underlyingId = this.safeString (market, 'baseId', '') + '_' + this.safeString (market, 'quoteId', '');
                const useExternal = (source === 'External') || needsExternalRfqTickers;
                const tickerSource = (useExternal) ? externalResponseById : responseById;
                const underlyingTicker = this.safeDict (tickerSource, underlyingId);
                if (underlyingTicker !== undefined) {
                    result[marketSymbol] = this.parseTicker (underlyingTicker, market);
                }
            }
        }
        return this.filterByArrayTickers (result, 'symbol', symbols);
    }

    /**
     * @method
     * @name backpack#fetchTicker
     * @description fetches underlying venue or external stock statistics, not an executable RFQ quote
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_ticker
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock data; inferred from symbol when omitted
     * @param {string} [params.source] Venue or External; RFQ symbols default to External
     * @param {string} [params.interval] ticker interval, External requires 1d
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const request = this.stockDataRequest ('fetchTicker', params, market);
        const response = await this.publicGetApiV1Ticker (request);
        return this.parseTicker (response, market);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        // fetchTicker/fetchTickers
        //
        //     {
        //         "firstPrice": "327.38",
        //         "high": "337.99",
        //         "lastPrice": "317.14",
        //         "low": "300.01",
        //         "priceChange": "-10.24",
        //         "priceChangePercent": "-0.031279",
        //         "quoteVolume": "21584.32278",
        //         "symbol": "AAVE_USDC",
        //         "trades": "245",
        //         "volume": "65.823"
        //     }, ...
        //
        const marketId = this.safeString (ticker, 'symbol');
        const marketResolved: Market = (market === undefined) ? this.safeMarket (marketId) : market;
        const open = this.safeString (ticker, 'firstPrice');
        const last = this.safeString (ticker, 'lastPrice');
        const high = this.safeString (ticker, 'high');
        const low = this.safeString (ticker, 'low');
        const baseVolume = this.safeString (ticker, 'volume');
        const quoteVolume = this.safeString (ticker, 'quoteVolume');
        let percentage: Str = undefined;
        const percentageNumber = this.safeFloat (ticker, 'priceChangePercent');
        // in some cases priceChangePercent is a non-numeric string like "N/A"
        if (percentageNumber !== undefined) {
            percentage = Precise.stringMul (this.safeString (ticker, 'priceChangePercent'), '100');
        }
        const change = this.safeString (ticker, 'priceChange');
        const parsedTicker = this.safeTicker ({
            'symbol': this.safeString (marketResolved, 'symbol'),
            'timestamp': undefined,
            'datetime': undefined,
            'high': high,
            'low': low,
            'bid': undefined,
            'bidVolume': undefined,
            'ask': undefined,
            'askVolume': undefined,
            'vwap': undefined,
            'open': open,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': change,
            'percentage': percentage,
            'average': undefined,
            'baseVolume': baseVolume,
            'quoteVolume': quoteVolume,
            'markPrice': undefined,
            'indexPrice': undefined,
            'info': ticker,
        }, marketResolved);
        return parsedTicker;
    }

    /**
     * @method
     * @name backpack#fetchOrderBook
     * @description fetches venue order-book depth, RFQ and external provider depth are not supported
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_depth
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return (default 100, max 500)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects a tokenized stock spot order book; inferred from symbol when omitted
     * @param {string} [params.source] Venue, External provider depth is not supported
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('fetchOrderBook', params, market);
        const source = this.safeString (query, 'source', 'Venue');
        if ((source !== 'Venue') || (this.safeString (market['info'], 'marketType') === 'RFQ')) {
            throw new NotSupported (this.id + ' fetchOrderBook() requires a venue order-book market; use fetchStockIndicativeQuote() for size-specific RFQ prices');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        let requestLimit: Int = undefined;
        if (limit !== undefined) {
            const supportedLimits = [ 5, 10, 20, 50, 100, 500 ];
            requestLimit = 500;
            for (let i = 0; i < supportedLimits.length; i++) {
                const supportedLimit = this.safeInteger (supportedLimits, i, 0);
                if (limit <= supportedLimit) {
                    requestLimit = supportedLimit;
                    break;
                }
            }
            request['limit'] = requestLimit;
        }
        const response = await this.publicGetApiV1Depth (this.extend (request, this.omit (query, 'source')));
        const microseconds = this.safeInteger (response, 'timestamp');
        if (microseconds === undefined) {
            throw new ExchangeError (this.id + ' fetchOrderBook() missing microseconds');
        }
        const timestamp = this.parseToInt (microseconds / 1000);
        const orderbook = this.parseOrderBook (response, symbol, timestamp);
        orderbook['nonce'] = this.safeInteger (response, 'lastUpdateId');
        if (limit !== undefined) {
            orderbook['bids'] = this.arraySlice (orderbook['bids'], 0, limit);
            orderbook['asks'] = this.arraySlice (orderbook['asks'], 0, limit);
        }
        return orderbook;
    }

    /**
     * @method
     * @name backpack#fetchOHLCV
     * @description fetches venue or external stock candlestick data for the underlying market
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_klines
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in milliseconds of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch (default 100)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock data; inferred from symbol when omitted
     * @param {string} [params.source] Venue or External; RFQ symbols default to External
     * @param {string} [params.price] last, mark or index, External requires last
     * @param {string} [params.priceType] Last, Mark or Index, External requires Last
     * @param {int} [params.until] latest candle timestamp in milliseconds
     * @returns {int[][]} a list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const interval = this.safeString (this.timeframes, timeframe, timeframe);
        const duration = this.parseTimeframe (timeframe) * 1000;
        const dataRequest = this.stockDataRequest ('fetchOHLCV', params, market);
        const request: Dict = { 'symbol': this.safeString (dataRequest, 'symbol'), 'interval': interval };
        const [ until, paramsUntil ] = this.handleOptionIntegerAndParams (this.omit (dataRequest, 'symbol'), 'fetchOHLCV', 'until');
        let windowLimit: number = 100;
        if (limit !== undefined) {
            windowLimit = this.parseToInt (Math.min (limit, 2000));
        }
        let limitResolved: Int = undefined;
        if (limit !== undefined) {
            limitResolved = windowLimit;
        }
        const now = this.milliseconds ();
        const windowLength = windowLimit * duration;
        const untilResolved = (until !== undefined) ? until : now;
        const defaultStart = untilResolved - windowLength;
        let startSeconds: Int = this.parseToInt (defaultStart / 1000); // convert milliseconds to seconds
        let endSeconds: Int = this.parseToInt (untilResolved / 1000);
        if (since !== undefined) {
            let windowStart: Int = since;
            // Align intraday and daily windows to the first requested candle.
            const fixedWindow = duration <= 86400000;
            if (fixedWindow) {
                windowStart = this.parseToInt (Math.ceil (since / duration)) * duration;
            }
            startSeconds = this.parseToInt (windowStart / 1000);
            if ((until === undefined) || (fixedWindow && (limit !== undefined))) {
                // Cap the exclusive end to the requested number of intervals.
                const windowEnd = this.parseToInt (this.sum (windowStart, windowLength));
                const windowEndSeconds = this.parseToInt (windowEnd / 1000);
                if (windowEndSeconds < endSeconds) {
                    endSeconds = windowEndSeconds;
                }
            }
        }
        let ohlcvs: Dict[] = [];
        if (startSeconds < endSeconds) {
            request['startTime'] = startSeconds;
            request['endTime'] = endSeconds;
            const price = this.safeString (paramsUntil, 'price');
            const paramsOmitted: Dict = (price !== undefined) ? this.omit (paramsUntil, 'price') : paramsUntil;
            if (price !== undefined) {
                request['priceType'] = this.capitalize (price);
            }
            const response = await this.publicGetApiV1Klines (this.extend (request, paramsOmitted));
            ohlcvs = this.toArray (response);
        }
        return this.parseOHLCVs (ohlcvs, market, timeframe, since, limitResolved);
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //     [
        //         {
        //             "close": "118294.6",
        //             "end": "2025-07-19 13:12:00",
        //             "high": "118297.6",
        //             "low": "118237.5",
        //             "open": "118238",
        //             "quoteVolume": "4106.558156",
        //             "start": "2025-07-19 13:09:00",
        //             "trades": "12",
        //             "volume": "0.03473"
        //         },
        //         ...
        //     ]
        //
        return [
            this.parse8601 (this.safeString (ohlcv, 'start')),
            this.safeNumber (ohlcv, 'open'),
            this.safeNumber (ohlcv, 'high'),
            this.safeNumber (ohlcv, 'low'),
            this.safeNumber (ohlcv, 'close'),
            this.safeNumber (ohlcv, 'volume'),
        ];
    }

    /**
     * @method
     * @name backpack#fetchFundingRate
     * @description fetch the current funding rate
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_mark_prices
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (market['spot']) {
            throw new BadRequest (this.id + ' fetchFundingRate() symbol does not support market ' + symbol);
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetApiV1MarkPrices (this.extend (request, params));
        const data = this.safeDict (response, 0, {});
        return this.parseFundingRate (data, market);
    }

    override parseFundingRate (contract: NullableDict, market: Market = undefined): FundingRate {
        //
        //     {
        //         "fundingRate": "0.0001",
        //         "indexPrice": "118333.18643195",
        //         "markPrice": "118343.51853741",
        //         "nextFundingTimestamp": 1753113600000,
        //         "symbol": "BTC_USDC_PERP"
        //     }
        //
        const marketId = this.safeString (contract, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeSymbol (marketId, marketResolved);
        const nextFundingTimestamp = this.safeInteger (contract, 'nextFundingTimestamp');
        return {
            'info': contract,
            'symbol': symbol,
            'markPrice': this.safeNumber (contract, 'markPrice'),
            'indexPrice': this.safeNumber (contract, 'indexPrice'),
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'fundingRate': this.safeNumber (contract, 'fundingRate'),
            'fundingTimestamp': undefined,
            'fundingDatetime': undefined,
            'nextFundingRate': undefined,
            'nextFundingTimestamp': nextFundingTimestamp,
            'nextFundingDatetime': this.iso8601 (nextFundingTimestamp),
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': '1h',
        } as FundingRate;
    }

    /**
     * @method
     * @name backpack#fetchOpenInterest
     * @description Retrieves the open interest of a derivative trading pair
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_open_interest
     * @param {string} symbol Unified CCXT market symbol
     * @param {object} [params] exchange specific parameters
     * @returns {object} an open interest structure{@link https://docs.ccxt.com/?id=interest-history-structure}
     */
    override async fetchOpenInterest (symbol: string, params: Dict = {}): Promise<OpenInterest> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (market['spot']) {
            throw new BadRequest (this.id + ' fetchOpenInterest() symbol does not support market ' + symbol);
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.publicGetApiV1OpenInterest (this.extend (request, params));
        const interest = this.safeDict (response, 0, {});
        return this.parseOpenInterest (interest, market);
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        //
        //     [
        //         {
        //             "openInterest": "1273.85214",
        //             "symbol": "BTC_USDC_PERP",
        //             "timestamp":1753105735301
        //         }
        //     ]
        //
        const timestamp = this.safeInteger (interest, 'timestamp');
        const openInterest = this.safeNumber (interest, 'openInterest');
        return this.safeOpenInterest ({
            'symbol': this.safeString (market, 'symbol'),
            'openInterestAmount': openInterest,
            'openInterestValue': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': interest,
        }, market);
    }

    /**
     * @method
     * @name backpack#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://docs.backpack.exchange/#tag/Markets/operation/get_funding_interval_rates
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of funding rate structures
     * @param {object} [params] extra parameters specific to the exchange API endpoint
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
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000); // api maximum 1000
        }
        const response = await this.publicGetApiV1FundingRates (this.extend (request, params));
        //
        //     [
        //         {
        //             "fundingRate": "0.0001",
        //             "intervalEndTimestamp": "2025-07-22T00:00:00",
        //             "symbol": "BTC_USDC_PERP"
        //         }
        //     ]
        //
        const rates: List = [];
        const rawRates: Dict[] = this.toArray (response);
        for (let i = 0; i < rawRates.length; i++) {
            const rate = rawRates[i];
            const datetime = this.safeString (rate, 'intervalEndTimestamp');
            const timestamp = this.parse8601 (datetime);
            rates.push ({
                'info': rate,
                'symbol': market['symbol'],
                'fundingRate': this.safeNumber (rate, 'fundingRate'),
                'timestamp': timestamp,
                'datetime': datetime,
            });
        }
        const sorted = this.sortBy (rates, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, market['symbol'], since, limit) as FundingRateHistory[];
    }

    /**
     * @method
     * @name backpack#fetchTrades
     * @description gets recent venue order-book trades, not public RFQ or external provider fills
     * @see https://docs.backpack.exchange/#tag/Trades/operation/get_recent_trades
     * @see https://docs.backpack.exchange/#tag/Trades/operation/get_historical_trades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.offset] the number of trades to skip, default is 0
     * @param {boolean} [params.stock] selects tokenized stock spot trades; inferred from symbol when omitted
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('fetchTrades', params, market);
        if ((this.safeString (query, 'source', 'Venue') !== 'Venue') || (this.safeString (market['info'], 'marketType') === 'RFQ')) {
            throw new NotSupported (this.id + ' fetchTrades() only supports venue order-book trades; use fetchMyTrades() for RFQ fills');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000); // api maximum 1000
        }
        const offset = this.safeInteger (query, 'offset');
        if (offset !== undefined) {
            const history: List = await this.publicGetApiV1TradesHistory (this.extend (request, query));
            return this.parseTrades (history, market, since, limit);
        }
        const trades: List = await this.publicGetApiV1Trades (this.extend (request, query));
        return this.parseTrades (trades, market, since, limit);
    }

    /**
     * @method
     * @name backpack#fetchMyTrades
     * @description fetches venue fills or requester RFQ fills, combining stock records when no symbol is supplied
     * @see https://docs.backpack.exchange/#tag/History/operation/get_fills
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/get_rfq_fill_history
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for, locally filtered for RFQ history pages
     * @param {int} [limit] the maximum number of trades structures to retrieve (default 100, max 1000)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch trades for, locally filtered for RFQ history pages
     * @param {boolean} [params.stock] selects tokenized stock fills; inferred from symbol when omitted
     * @param {boolean} [params.rfq] selects requester RFQ fills only, inferred from RFQ symbols
     * @param {int} [params.offset] exchange history pagination offset
     * @param {string} [params.sortDirection] Asc or Desc
     * @param {boolean} [params.deferredSettlement] selects deferred or immediate RFQ settlement records
     * @param {string} [params.fillType] User or CollateralConversion for RFQs, additional exchange-specific types for venue fills
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        const [ stockValue, query ] = this.handleStockParams ('fetchMyTrades', params, market);
        const stock: boolean = (stockValue === true);
        const rfq = this.safeBool (query, 'rfq', false) || (this.safeString (this.safeDict (market, 'info'), 'marketType') === 'RFQ');
        const aggregate = stock && (market === undefined) && !rfq;
        if (rfq && (market !== undefined) && (this.safeString (market['info'], 'marketType') !== 'RFQ')) {
            throw new BadSymbol (this.id + ' fetchMyTrades() rfq requires an RFQ market symbol');
        }
        const accountParams = this.omit (query, [ 'rfq', 'until' ]);
        const until = this.safeInteger (query, 'until');
        if (rfq || aggregate) {
            const rfqRequest: Dict = {};
            if (market !== undefined) {
                rfqRequest['symbol'] = market['id'];
            }
            if (limit !== undefined) {
                rfqRequest['limit'] = Math.min (limit, 1000);
            }
            const rfqParams = this.omit (accountParams, [ 'assetClass', 'marketType', 'from', 'to' ]);
            const rfqResponse = await this.privateGetWapiV1HistoryRfqFill (this.extend (rfqRequest, rfqParams));
            let rfqTrades: Trade[] = this.parseTrades (rfqResponse, market, since);
            if (aggregate) {
                const venueParams = this.extend (this.omit (accountParams, [ 'rfqId', 'quoteId', 'deferredSettlement' ]), { 'assetClass': 'STOCK', 'stock': false });
                const venueTrades = await this.fetchMyTrades (undefined, since, limit, venueParams);
                rfqTrades = this.arrayConcat (rfqTrades, venueTrades);
            }
            if (stock) {
                rfqTrades = this.filterStockStructures (rfqTrades) as Trade[];
            }
            const filtered: Trade[] = [];
            for (let i = 0; i < rfqTrades.length; i++) {
                const timestamp = this.safeInteger (rfqTrades[i], 'timestamp');
                if ((until === undefined) || ((timestamp !== undefined) && (timestamp <= until))) {
                    filtered.push (rfqTrades[i]);
                }
            }
            const sorted = this.sortBy (filtered, 'timestamp');
            return this.filterBySinceLimit (sorted, since, limit) as Trade[];
        }
        if (since !== undefined) {
            request['from'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const paramsOmitted: Dict = accountParams;
        if (stock) {
            request['assetClass'] = 'STOCK';
        }
        if (until !== undefined) {
            request['to'] = until;
        }
        const fillType = this.safeString (paramsOmitted, 'fillType');
        if (fillType === undefined) {
            request['fillType'] = 'User'; // default
        }
        const response = await this.privateGetWapiV1HistoryFills (this.extend (paramsOmitted, request));
        const responseList = this.toArray (response);
        return this.parseTrades (responseList, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // fetchTrades
        //     {
        //         "id": 8721563,
        //         "isBuyerMaker": false,
        //         "price": "117427.6",
        //         "quantity": "0.00016",
        //         "quoteQuantity": "18.788416",
        //         "timestamp": 1753123916819
        //     }
        //
        // fetchMyTrades
        //     {
        //         "clientId": null,
        //         "fee": "0.004974",
        //         "feeSymbol": "USDC",
        //         "isMaker": false,
        //         "orderId": "4238907375",
        //         "price": "3826.15",
        //         "quantity": "0.0026",
        //         "side": "Bid",
        //         "symbol": "ETH_USDC_PERP",
        //         "systemOrderType": null,
        //         "timestamp": "2025-07-27T17:39:00.092",
        //         "tradeId": 9748827
        //     }
        //
        const id = this.safeString2 (trade, 'id', 'tradeId');
        const marketId = this.safeString (trade, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const price = this.safeString2 (trade, 'fillPrice', 'price');
        const amount = this.safeString2 (trade, 'fillQuantity', 'quantity');
        const isBuyerMaker = this.safeBool (trade, 'isBuyerMaker');
        let side = this.parseOrderSide (this.safeString (trade, 'side'));
        const isMaker = this.safeBool (trade, 'isMaker');
        let takerOrMaker: Str = undefined;
        if (isMaker !== undefined) {
            takerOrMaker = isMaker ? 'maker' : 'taker';
        } else if (isBuyerMaker !== undefined) {
            takerOrMaker = 'taker';
            side = isBuyerMaker ? 'sell' : 'buy';
        }
        const orderId = this.safeString2 (trade, 'orderId', 'rfqId');
        let fee: FeeString = undefined;
        const feeAmount = this.safeString (trade, 'fee');
        let timestamp = this.safeInteger (trade, 'timestamp');
        if (feeAmount !== undefined) {
            // if fetchMyTrades
            const datetime = this.safeString (trade, 'timestamp');
            timestamp = this.parse8601 (datetime);
        }
        const filledAt = this.safeString (trade, 'filledAt');
        if (filledAt !== undefined) {
            timestamp = this.parse8601 (filledAt);
        }
        const feeSymbol = this.safeCurrencyCode (this.safeString (trade, 'feeSymbol'));
        if (feeAmount !== undefined) {
            fee = {
                'cost': feeAmount,
                'currency': feeSymbol,
                'rate': undefined,
            };
        }
        return this.safeTrade ({
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': marketResolved['symbol'],
            'id': id,
            'order': orderId,
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': price,
            'amount': amount,
            'cost': this.safeString2 (trade, 'fillQuoteQuantity', 'quoteQuantity'),
            'fee': fee,
        }, marketResolved);
    }

    /**
     * @method
     * @name backpack#fetchStatus
     * @description the latest known information on the availability of the exchange API
     * @see https://docs.backpack.exchange/#tag/System/operation/get_status
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure]{@link https://docs.ccxt.com/?id=exchange-status-structure}
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const response = await this.publicGetApiV1Status (params);
        //
        //     {
        //         "message":null,
        //         "status":"Ok"
        //     }
        //
        const status = this.safeString (response, 'status');
        if (status === undefined) {
            throw new ExchangeError (this.id + ' fetchStatus() missing status');
        }
        return {
            'status': status.toLowerCase (),
            'updated': undefined,
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name backpack#fetchTime
     * @description fetches the current integer timestamp in milliseconds from the exchange server
     * @see https://developer-pro.bitmart.com/en/spot/#get-system-time
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current integer timestamp in milliseconds from the exchange server
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.publicGetApiV1Time (params);
        //
        //     1753131712992
        //
        return this.safeInteger (response, 0, this.milliseconds ());
    }

    /**
     * @method
     * @name backpack#fetchBalance
     * @description queries the capital account, optionally filtering tokenized stock assets locally
     * @see https://docs.backpack.exchange/#tag/Capital/operation/get_balances
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] return tokenized stock holdings only, without quote-currency cash
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ stock, query ] = this.handleOptionBoolAndParams (params, 'fetchBalance', 'stock', false);
        const response: Dict = await this.privateGetApiV1Capital (query);
        if (stock) {
            let securities = this.safeList (this.options, 'securities');
            if (securities === undefined) {
                securities = await this.fetchSecurities ();
            }
            const securityIds = this.indexBy (securities, 'asset');
            const balances: Dict = {};
            const assetIds = Object.keys (response);
            for (let i = 0; i < assetIds.length; i++) {
                const assetId = assetIds[i];
                if (assetId in securityIds) {
                    balances[assetId] = response[assetId];
                }
            }
            return this.parseBalance (balances);
        }
        return this.parseBalance (response);
    }

    override parseBalance (response: Dict): Balances {
        //
        //     {
        //         "USDC": {
        //             "available": "120",
        //             "locked": "0",
        //             "staked": "0"
        //         }
        //     }
        //
        const balanceKeys = Object.keys (response);
        const result: Dict = {};
        for (let i = 0; i < balanceKeys.length; i++) {
            const id = balanceKeys[i];
            const code = this.safeCurrencyCode (id);
            const balance = this.safeDict (response, id);
            const account: BalanceAccount = this.account ();
            const locked = this.safeString (balance, 'locked');
            const staked = this.safeString (balance, 'staked');
            const used = Precise.stringAdd (locked, staked);
            account['free'] = this.safeString (balance, 'available');
            account['used'] = used;
            if (code !== undefined) {
                result[code] = account;
            }
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name backpack#fetchDeposits
     * @description fetch all deposits made to an account
     * @see https://docs.backpack.exchange/#tag/Capital/operation/get_deposits
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch entries for
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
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
        }
        if (since !== undefined) {
            request['from'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit; // default 100, max 1000
        }
        const [ until, paramsUntil ] = this.handleOptionIntegerAndParams (params, 'fetchDeposits', 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        }
        const response = await this.privateGetWapiV1CapitalDeposits (this.extend (request, paramsUntil));
        return this.parseTransactions (response, currency, since, limit);
    }

    /**
     * @method
     * @name backpack#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://docs.backpack.exchange/#tag/Capital/operation/get_withdrawals
     * @param {string} code unified currency code of the currency transferred
     * @param {int} [since] the earliest time in ms to fetch transfers for (default 24 hours ago)
     * @param {int} [limit] the maximum number of transfer structures to retrieve (default 50, max 200)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch transfers for (default time now)
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let currency: Currency = undefined;
        if (code !== undefined) {
            currency = this.currency (code);
        }
        if (since !== undefined) {
            request['from'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const [ until, paramsUntil ] = this.handleOptionIntegerAndParams (params, 'fetchWithdrawals', 'until');
        if (until !== undefined) {
            request['to'] = until;
        }
        const response = await this.privateGetWapiV1CapitalWithdrawals (this.extend (request, paramsUntil));
        return this.parseTransactions (response, currency, since, limit);
    }

    /**
     * @method
     * @name backpack#withdraw
     * @description make a withdrawal
     * @see https://docs.backpack.exchange/#tag/Capital/operation/request_withdrawal
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address the address to withdraw to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
     * @param {string} params.network the network to withdraw on (mandatory)
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async withdraw (code: string, amount: number, address: string, params: Dict = {}): Promise<Transaction> {
        const [ tag, paramsWithdrawTag ] = this.handleParamString (params, 'tag');
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'symbol': currency['id'],
            'quantity': this.numberToString (amount),
            'address': address,
        };
        if (tag !== undefined) {
            request['clientId'] = tag; // memo or tag
        }
        const [ networkCode, query ] = this.handleNetworkCodeAndParams (paramsWithdrawTag);
        const networkId = this.networkCodeToId (networkCode, currency['code']);
        if (networkId === undefined) {
            throw new BadRequest (this.id + ' withdraw() requires a network parameter');
        }
        request['blockchain'] = networkId;
        const response = await this.privatePostWapiV1CapitalWithdrawals (this.extend (request, query));
        return this.parseTransaction (response, currency);
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        //
        // fetchDeposits
        //     [
        //         {
        //             "createdAt": "2025-07-23T13:55:54.267",
        //             "fiatAmount": null,
        //             "fiatCurrency": null,
        //             "fromAddress": "0x2e3ab3e88a7dbdc763aadf5b28c18fb085af420a",
        //             "id": 6695353,
        //             "institutionBic": null,
        //             "platformMemo": null,
        //             "quantity": "120",
        //             "source": "ethereum",
        //             "status": "confirmed",
        //             "symbol": "USDC",
        //             "toAddress": "0xfBe7CbfCde93c8a4204a4be6B56732Eb32690170",
        //             "transactionHash": "0x58edaac415398d617b34c6673fffcaf0024990d5700565030119db5cbf3765d1"
        //         }
        //     ]
        //
        // withdraw
        //     {
        //         "accountIdentifier": null,
        //         "bankIdentifier": null,
        //         "bankName": null,
        //         "blockchain": "Ethereum",
        //         "clientId": null,
        //         "createdAt": "2025-08-13T19:27:13.817",
        //         "fee": "3",
        //         "fiatFee": null,
        //         "fiatState": null,
        //         "fiatSymbol": null,
        //         "id": 5479929,
        //         "identifier": null,
        //         "isInternal": false,
        //         "providerId": null,
        //         "quantity": "10",
        //         "status": "pending",
        //         "subaccountId": null,
        //         "symbol": "USDC",
        //         "toAddress": "0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749",
        //         "transactionHash": null,
        //         "triggerAt": null
        //     }
        //
        // fetchWithdrawals
        //     [
        //         {
        //             "accountIdentifier": null,
        //             "bankIdentifier": null,
        //             "bankName": null,
        //             "blockchain": "Ethereum",
        //             "clientId": null,
        //             "createdAt": "2025-08-13T19:27:13.817",
        //             "fee": "3",
        //             "fiatFee": null,
        //             "fiatState": null,
        //             "fiatSymbol": null,
        //             "id": 5479929,
        //             "identifier": null,
        //             "isInternal": false,
        //             "providerId": null,
        //             "quantity": "10",
        //             "status": "confirmed",
        //             "subaccountId": null,
        //             "symbol": "USDC",
        //             "toAddress": "0x0ad42b8e602c2d3d475ae52d678cf63d84ab2749",
        //             "transactionHash": "0x658b6d082af4afa0d3cf85caf344ff7c19d980117726bf193b00d8850f8746a1",
        //             "triggerAt": null
        //         }
        //     ]
        //
        const status = this.parseTransactionStatus (this.safeString (transaction, 'status'));
        const id = this.safeString (transaction, 'id');
        const txid = this.safeString (transaction, 'transactionHash');
        const coin = this.safeString (transaction, 'symbol');
        const code = this.safeCurrencyCode (coin, currency);
        const timestamp = this.parse8601 (this.safeString (transaction, 'createdAt'));
        const amount = this.safeNumber (transaction, 'quantity');
        const networkId = this.safeStringLower2 (transaction, 'source', 'blockchain');
        const network = this.networkIdToCode (networkId, code);
        const addressTo = this.safeString (transaction, 'toAddress');
        const addressFrom = this.safeString (transaction, 'fromAddress');
        const tag = this.safeString (transaction, 'platformMemo');
        const feeCost = this.safeNumber (transaction, 'fee');
        const internal = this.safeBool (transaction, 'isInternal', false);
        let fee: Fee = undefined;
        if (feeCost !== undefined) {
            fee = {
                'cost': feeCost,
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
            'address': undefined,
            'addressTo': addressTo,
            'addressFrom': addressFrom,
            'tag': tag,
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': undefined,
            'amount': amount,
            'currency': code,
            'status': status,
            'updated': undefined,
            'internal': internal,
            'comment': undefined,
            'fee': fee,
        } as Transaction;
    }

    parseTransactionStatus (status: Str): Str {
        const statuses: Dict = {
            'cancelled': 'cancelled',
            'confirmed': 'ok',
            'declined': 'declined',
            'expired': 'expired',
            'initiated': 'initiated',
            'pending': 'pending',
            'refunded': 'refunded',
            'information required': 'pending',
        };
        return this.safeString (statuses, status, status);
    }

    /**
     * @method
     * @name backpack#fetchDepositAddress
     * @description fetch the deposit address for a currency associated with this account
     * @see https://docs.backpack.exchange/#tag/Capital/operation/get_deposit_address
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.networkCode] the network to fetch the deposit address (mandatory)
     * @returns {object} an [address structure]{@link https://docs.ccxt.com/?id=address-structure}
     */
    override async fetchDepositAddress (code: string, params: Dict = {}): Promise<DepositAddress> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ networkCode, paramsNetworkCode ] = this.handleNetworkCodeAndParams (params);
        if (networkCode === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchDepositAddress() requires a network parameter, see https://docs.ccxt.com/?id=network-codes');
        }
        const currency = this.currency (code);
        const request: Dict = {
            'blockchain': this.networkCodeToId (networkCode, currency['code']),
        };
        const response = await this.privateGetWapiV1CapitalDepositAddress (this.extend (request, paramsNetworkCode));
        return this.parseDepositAddress (response, currency);
    }

    override parseDepositAddress (depositAddress: Dict, currency: Currency = undefined): DepositAddress {
        //
        //     {
        //         "address": "0xfBe7CbfCde93c8a4204a4be6B56732Eb32690170"
        //     }
        //
        const address = this.safeString (depositAddress, 'address');
        const currencyId = this.safeString (depositAddress, 'currency');
        const currencyResolved: Currency = this.safeCurrency (currencyId, currency);
        return {
            'info': depositAddress,
            'currency': currencyResolved['code'],
            'network': undefined, // network is not returned by the API
            'address': address,
            'tag': undefined,
        } as DepositAddress;
    }

    /**
     * @method
     * @name backpack#createOrder
     * @description creates a venue order or bounded requester RFQ for a tokenized stock
     * @see https://docs.backpack.exchange/#tag/Order/operation/execute_order
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/submit_rfq
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount quantity in base currency, RFQs require base quantity
     * @param {float} [price] limit price, ignored for venue market orders but an optional execution bound for market RFQs
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.cost] venue market orders only, quote-currency cost instead of amount
     * @param {boolean} [params.stock] selects tokenized stock spot or RFQ execution; inferred from symbol when omitted
     * @param {string} [params.executionMode] RFQ only, Immediate (default) or AwaitAccept for manually accepted limit RFQs
     * @param {int} [params.orderExpiryTime] RFQ only, resting Immediate RFQ expiry in milliseconds
     * @param {int} [params.clientOrderId] a unique id for the order
     * @param {boolean} [params.postOnly] venue orders only, true to place a post only order
     * @param {string} [params.timeInForce] venue orders only, GTC, IOC, FOK or PO
     * @param {bool} [params.reduceOnly] contracts only, reduces a position
     * @param {string} [params.selfTradePrevention] venue orders only, EXPIRE_MAKER, EXPIRE_TAKER or EXPIRE_BOTH
     * @param {bool} [params.autoLend] lend if required
     * @param {bool} [params.autoLendRedeem] redeem a lend if required
     * @param {bool} [params.autoBorrow] borrow if required
     * @param {bool} [params.autoBorrowRepay] repay a borrow if required
     * @param {float} [params.triggerPrice] venue orders only, trigger price
     * @param {object} [params.takeProfit] swap markets only, attached take profit order
     * @param {float} [params.takeProfit.triggerPrice] take profit trigger price
     * @param {float} [params.takeProfit.price] take profit limit price, omitted for a market order
     * @param {object} [params.stopLoss] swap markets only, attached stop loss order
     * @param {float} [params.stopLoss.triggerPrice] stop loss trigger price
     * @param {float} [params.stopLoss.price] stop loss limit price, omitted for a market order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const [ stock, query ] = this.handleStockParams ('createOrder', params, market);
        const orderParams = this.extend (query, { 'stock': stock });
        if (this.safeString (market['info'], 'marketType') === 'RFQ') {
            const rfqResponse = await this.createRfqOrder (symbol, type, side, amount, price, orderParams);
            return rfqResponse;
        }
        const orderRequest = this.createOrderRequest (symbol, type, side, amount, price, orderParams);
        const response = await this.privatePostApiV1Order (orderRequest);
        return this.parseOrder (response, market);
    }

    /**
     * @ignore
     * @method
     * @name backpack#createRfqOrder
     * @description submits a base-quantity RFQ, with explicit market orders using an indicative execution bound
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/submit_rfq
     * @param {string} symbol unified RFQ market symbol
     * @param {string} type market or limit
     * @param {string} side buy or sell
     * @param {float} amount base quantity
     * @param {float} [price] required limit price, or optional market execution bound
     * @param {object} [params] extra exchange-specific parameters
     * @param {string} [params.executionMode] Immediate (default and required) to enforce the execution price bound
     * @param {int} [params.orderExpiryTime] exchange-specific resting RFQ expiry in milliseconds
     * @param {int} [params.clientOrderId] requester client identifier
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    async createRfqOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const [ , rfqParams ] = this.handleStockParams ('createRfqOrder', params, market);
        const paramsResolved: Dict = rfqParams;
        if (this.safeString (market['info'], 'marketType') !== 'RFQ') {
            throw new BadSymbol (this.id + ' createRfqOrder() requires an RFQ market');
        }
        if ((type !== 'market') && (type !== 'limit')) {
            throw new InvalidOrder (this.id + ' createOrder() RFQs support market or limit orders only');
        }
        if ((side !== 'buy') && (side !== 'sell')) {
            throw new InvalidOrder (this.id + ' createOrder() requires buy or sell');
        }
        const amountString = this.numberToString (amount);
        if ((amountString === undefined) || !Precise.stringGt (amountString, '0')) {
            throw new InvalidOrder (this.id + ' createOrder() RFQs require a positive base quantity');
        }
        const unsupported = [ 'cost', 'quoteQuantity', 'postOnly', 'triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'stopLoss', 'takeProfit', 'reduceOnly', 'timeInForce', 'selfTradePrevention' ];
        for (let i = 0; i < unsupported.length; i++) {
            const key = unsupported[i];
            if (key in paramsResolved) {
                throw new NotSupported (this.id + ' createOrder() RFQs do not support ' + key);
            }
        }
        const executionMode = this.safeString (paramsResolved, 'executionMode', 'Immediate');
        if (executionMode !== 'Immediate') {
            throw new NotSupported (this.id + ' createOrder() requires Immediate RFQs to enforce the price bound; AwaitAccept has no engine-enforced limit price');
        }
        const quantity = this.numberToString (amount);
        const precision = this.safeDict (market, 'precision', {});
        if (this.safeNumber (precision, 'amount') !== undefined) {
            const preciseQuantity = this.amountToPrecision (symbol, amount);
            if (!Precise.stringEq (quantity, preciseQuantity)) {
                throw new InvalidOrder (this.id + ' createOrder() RFQ quantity must match the share increment without rounding');
            }
        }
        let limitPrice: Str = this.numberToString (price);
        if (type === 'limit') {
            if ((limitPrice === undefined) || !Precise.stringGt (limitPrice, '0')) {
                throw new InvalidOrder (this.id + ' createOrder() limit RFQs require a positive price');
            }
        }
        if (market['stock'] === true) {
            const indicative = await this.fetchStockIndicativeQuote (symbol, side, amount, { 'stock': false });
            const indicativePrice = this.safeString (indicative, 'price');
            if (!this.safeBool (indicative, 'available', false) || (indicativePrice === undefined)) {
                throw new InvalidOrder (this.id + ' createOrder() stock indicative quote unavailable: ' + this.safeString (indicative, 'reason', 'priceUnavailable'));
            }
            if ((type === 'market') && (limitPrice === undefined)) {
                limitPrice = indicativePrice;
            }
            const quantityFilter = this.safeDict (indicative, 'quantityFilter', {});
            const stepSize = this.safeString (quantityFilter, 'stepSize');
            const minimum = this.safeString (quantityFilter, 'minQuantity');
            const maximum = this.safeString (quantityFilter, 'maxQuantity');
            if ((minimum === undefined) || (stepSize === undefined) || !Precise.stringGt (stepSize, '0')) {
                throw new InvalidOrder (this.id + ' createOrder() stock indicative quote is missing valid session quantity constraints');
            }
            if (((minimum !== undefined) && Precise.stringLt (quantity, minimum)) || ((maximum !== undefined) && Precise.stringGt (quantity, maximum)) || ((stepSize !== undefined) && !Precise.stringEq (Precise.stringMod (quantity, stepSize), '0'))) {
                throw new InvalidOrder (this.id + ' createOrder() quantity does not match the current stock session constraints');
            }
        } else if (limitPrice === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder() crypto market RFQs require an explicit price bound');
        }
        if ((limitPrice !== undefined) && !Precise.stringGt (limitPrice, '0')) {
            throw new InvalidOrder (this.id + ' createOrder() RFQ price must be positive');
        }
        if ((this.safeInteger (params, 'orderExpiryTime') !== undefined) && (executionMode !== 'Immediate')) {
            throw new InvalidOrder (this.id + ' createOrder() resting RFQs require Immediate execution');
        }
        const request: Dict = { 'symbol': market['id'], 'side': this.encodeOrderSide (side), 'quantity': quantity, 'price': limitPrice, 'executionMode': executionMode };
        const clientOrderId = this.safeInteger (params, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['clientId'] = clientOrderId;
        }
        const query = this.omit (paramsResolved, 'clientOrderId');
        const response = await this.privatePostApiV1Rfq (this.extend (query, request));
        const order = this.parseOrder (response, market);
        order['type'] = type;
        return order;
    }

    /**
     * @ignore
     * @method
     * @name backpack#acceptRfqQuote
     * @description explicitly accepts a selected current best quote, which may bind funds before settlement
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/accept_quote
     * @param {string} id requester RFQ identifier
     * @param {string} quoteId selected quote identifier
     * @param {string} symbol unified RFQ market symbol
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    async acceptRfqQuote (id: string, quoteId: string, symbol: string, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('acceptRfqQuote', params, market);
        if (this.safeString (market['info'], 'marketType') !== 'RFQ') {
            throw new BadSymbol (this.id + ' acceptRfqQuote() requires an RFQ market');
        }
        const request: Dict = { 'rfqId': id, 'quoteId': quoteId };
        const response = await this.privatePostApiV1RfqAccept (this.extend (query, request));
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name backpack#createOrders
     * @description creates venue order-book orders, RFQ batches are not supported
     * @see https://docs.backpack.exchange/#tag/Order/operation/execute_order_batch
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock spot execution for all orders, otherwise inferred per symbol
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        const [ stock, query ] = this.handleOptionBoolAndParams (params, 'createOrders', 'stock', false);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const ordersRequests: List = [];
        for (let i = 0; i < orders.length; i++) {
            const rawOrder = this.safeDict (orders, i);
            const marketId = this.safeString (rawOrder, 'symbol');
            const type = this.safeString (rawOrder, 'type');
            const side = this.safeString (rawOrder, 'side');
            const amount = this.safeNumber (rawOrder, 'amount');
            const price = this.safeNumber (rawOrder, 'price');
            const orderParams = this.safeDict (rawOrder, 'params', {});
            const baseParams: Dict = {};
            if (stock || !this.safeBool2 (params, 'stock', 'defaultStock', true)) {
                baseParams['stock'] = stock;
            }
            const baseQuery = this.extend (baseParams, query);
            const extendedParams = this.extend (baseQuery, orderParams);
            const orderRequest = this.createOrderRequest (marketId, type, side, amount, price, extendedParams);
            ordersRequests.push (orderRequest);
        }
        const response = await this.privatePostApiV1Orders (ordersRequests);
        return this.parseOrders (response);
    }

    /**
     * @ignore
     * @method
     * @name backpack#createOrderRequest
     * @description builds a venue order-book request and rejects RFQ batch execution
     * @param {string} symbol unified market symbol
     * @param {string} type order type
     * @param {string} side order side
     * @param {float} amount base quantity
     * @param {float} [price] limit price
     * @param {object} [params] exchange-specific order parameters
     * @returns {object} venue order payload
     */
    createOrderRequest (symbol: Str, type: Str, side: Str, amount: Num, price: Num = undefined, params: Dict = {}): Dict {
        if (type === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a type argument');
        }
        if (side === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a side argument');
        }
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('createOrder', params, market);
        if (this.safeString (market['info'], 'marketType') === 'RFQ') {
            throw new NotSupported (this.id + ' createOrders() does not support RFQ batches; use createOrder()');
        }
        const request: Dict = {
            'symbol': market['id'],
            'side': this.encodeOrderSide (side),
            'orderType': this.capitalize (type),
        };
        const triggerPrice = this.safeString (query, 'triggerPrice');
        const isTriggerOrder = triggerPrice !== undefined;
        let quantityKey: Str = 'quantity';
        if (isTriggerOrder) {
            quantityKey = 'triggerQuantity';
        }
        const omitKeys: string[] = [];
        if (type === 'limit') {
            request['price'] = this.priceToPrecision (symbol, price);
            request[quantityKey] = this.amountToPrecision (symbol, amount);
        } else if (type === 'market') {
            const cost = this.safeString2 (query, 'cost', 'quoteQuantity');
            if (cost !== undefined) {
                request['quoteQuantity'] = this.costToPrecision (symbol, cost);
                omitKeys.push ('cost');
                omitKeys.push ('quoteQuantity');
            } else {
                request[quantityKey] = this.amountToPrecision (symbol, amount);
            }
        }
        if (isTriggerOrder) {
            request['triggerPrice'] = this.priceToPrecision (symbol, triggerPrice);
            omitKeys.push ('triggerPrice');
        }
        const clientOrderId = this.safeInteger (query, 'clientOrderId');
        if (clientOrderId !== undefined) {
            request['clientId'] = clientOrderId;
            omitKeys.push ('clientOrderId');
        }
        const [ postOnly, paramsPostOnly ] = this.handlePostOnly (type === 'market', false, this.omit (query, omitKeys));
        if (postOnly) {
            paramsPostOnly['postOnly'] = true;
        }
        const bracketKeys: string[] = [];
        const takeProfit = this.safeDict (paramsPostOnly, 'takeProfit');
        if (takeProfit !== undefined) {
            const takeProfitTriggerPrice = this.safeString (takeProfit, 'triggerPrice');
            if (takeProfitTriggerPrice !== undefined) {
                request['takeProfitTriggerPrice'] = this.priceToPrecision (symbol, takeProfitTriggerPrice);
            }
            const takeProfitPrice = this.safeString (takeProfit, 'price');
            if (takeProfitPrice !== undefined) {
                request['takeProfitLimitPrice'] = this.priceToPrecision (symbol, takeProfitPrice);
            }
            bracketKeys.push ('takeProfit');
        }
        const stopLoss = this.safeDict (paramsPostOnly, 'stopLoss');
        if (stopLoss !== undefined) {
            const stopLossTriggerPrice = this.safeString (stopLoss, 'triggerPrice');
            if (stopLossTriggerPrice !== undefined) {
                request['stopLossTriggerPrice'] = this.priceToPrecision (symbol, stopLossTriggerPrice);
            }
            const stopLossPrice = this.safeString (stopLoss, 'price');
            if (stopLossPrice !== undefined) {
                request['stopLossLimitPrice'] = this.priceToPrecision (symbol, stopLossPrice);
            }
            bracketKeys.push ('stopLoss');
        }
        const [ selfTradePrevention, paramsSelfTradePrevention ] = this.handleOptionStringAndParams (this.omit (paramsPostOnly, bracketKeys), 'createOrder', 'selfTradePrevention');
        if (selfTradePrevention !== undefined) {
            if (selfTradePrevention === 'EXPIRE_MAKER') {
                request['selfTradePrevention'] = 'RejectMaker';
            } else if (selfTradePrevention === 'EXPIRE_TAKER') {
                request['selfTradePrevention'] = 'RejectTaker';
            } else if (selfTradePrevention === 'EXPIRE_BOTH') {
                request['selfTradePrevention'] = 'RejectBoth';
            }
        }
        return this.extend (request, paramsSelfTradePrevention);
    }

    encodeOrderSide (side: Str): Str {
        const sides: Dict = {
            'buy': 'Bid',
            'sell': 'Ask',
        };
        return this.safeString (sides, side, side);
    }

    /**
     * @method
     * @name backpack#fetchOpenOrders
     * @description fetches open venue orders or RFQs with their candidate quotes
     * @see https://docs.backpack.exchange/#tag/Order/operation/get_open_orders
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/get_open_rfqs
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock orders; inferred from symbol when provided, otherwise selects both venue/RFQ records
     * @param {boolean} [params.rfq] selects requester RFQs only, inferred from RFQ symbols
     * @param {boolean} [params.deferredSettlement] selects deferred or immediate RFQ records
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        const [ stockValue, query ] = this.handleStockParams ('fetchOpenOrders', params, market);
        const stock: boolean = (stockValue === true);
        const rfq = this.safeBool (query, 'rfq', false) || (this.safeString (this.safeDict (market, 'info'), 'marketType') === 'RFQ');
        if (rfq && (market !== undefined) && (this.safeString (market['info'], 'marketType') !== 'RFQ')) {
            throw new BadSymbol (this.id + ' fetchOpenOrders() rfq requires an RFQ market symbol');
        }
        const accountParams = this.omit (query, 'rfq');
        const response: List = [];
        if (!rfq) {
            const venueParams = this.omit (accountParams, [ 'rfqId', 'deferredSettlement' ]);
            const venueOrders: List = await this.privateGetApiV1Orders (this.extend (request, venueParams));
            for (let i = 0; i < venueOrders.length; i++) {
                response.push (venueOrders[i]);
            }
        }
        if (rfq || (stock && (market === undefined))) {
            const rfqOrders: List = await this.privateGetApiV1Rfqs (this.extend (request, this.omit (accountParams, 'marketType')));
            for (let j = 0; j < rfqOrders.length; j++) {
                response.push (rfqOrders[j]);
            }
        }
        let orders = this.parseOrders (response, market, since);
        if (stock) {
            orders = this.filterStockStructures (orders) as Order[];
        }
        return this.filterBySinceLimit (this.sortBy (orders, 'timestamp'), since, limit) as Order[];
    }

    /**
     * @method
     * @name backpack#fetchOpenOrder
     * @description fetches an open venue order or requester RFQ by identifier
     * @see https://docs.backpack.exchange/#tag/Order/operation/get_order
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/get_open_rfqs
     * @param {string} id order or requester RFQ identifier
     * @param {string} symbol unified market symbol, required
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock orders; inferred from symbol when omitted
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOpenOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOpenOrder() requires a symbol argument');
        }
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('fetchOpenOrder', params, market);
        if (this.safeString (market['info'], 'marketType') === 'RFQ') {
            const rfqResponse: List = await this.privateGetApiV1Rfqs (this.extend (query, { 'symbol': market['id'], 'rfqId': id }));
            for (let i = 0; i < rfqResponse.length; i++) {
                const order = this.parseOrder (this.safeDict (rfqResponse, i, {}), market);
                if (order['id'] === id) {
                    return order;
                }
            }
            throw new OrderNotFound (this.id + ' fetchOpenOrder() RFQ ' + id + ' not found');
        }
        const request: Dict = {
            'symbol': market['id'],
            'orderId': id,
        };
        const response = await this.privateGetApiV1Order (this.extend (request, query));
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name backpack#fetchOrder
     * @description fetches an order from filtered history with an open-order fallback
     * @see https://docs.backpack.exchange/#tag/History
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/get_rfq_history
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/get_open_rfqs
     * @param {string} id order or requester RFQ identifier
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra exchange-specific parameters
     * @param {boolean} [params.stock] selects tokenized stock orders; inferred from symbol when omitted
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOrder() requires a symbol argument');
        }
        await this.loadMarkets ();
        const market = this.market (symbol);
        const [ stockSelected, query ] = this.handleStockParams ('fetchOrder', params, market);
        const rfq = this.safeString (market['info'], 'marketType') === 'RFQ';
        const request: Dict = { 'symbol': market['id'] };
        if (rfq) {
            request['rfqId'] = id;
        } else {
            request['orderId'] = id;
        }
        const response: List = await this.requestOrderHistory (rfq, this.extend (query, request));
        for (let i = 0; i < response.length; i++) {
            const order = this.parseOrder (this.safeDict (response, i, {}), market);
            if (order['id'] === id) {
                return order;
            }
        }
        const openOrderParams: Dict = this.extend (query, { 'stock': stockSelected });
        return await this.fetchOpenOrder (id as string, symbol, openOrderParams);
    }

    async requestOrderHistory (rfq: boolean, request: Dict): Promise<List> {
        if (rfq) {
            const rfqOrders: List = await this.privateGetWapiV1HistoryRfq (request);
            return rfqOrders;
        }
        const venueOrders: List = await this.privateGetWapiV1HistoryOrders (request);
        return venueOrders;
    }

    /**
     * @method
     * @name backpack#cancelOrder
     * @description cancels a venue order or requests RFQ cancellation without assuming immediate cancellation
     * @see https://docs.backpack.exchange/#tag/Order/operation/cancel_order
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/cancel_rfq
     * @param {string} id order or requester RFQ identifier
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock orders; inferred from symbol when omitted
     * @param {int} [params.clientOrderId] RFQ client identifier instead of id
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelOrder() requires a symbol argument');
        }
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('cancelOrder', params, market);
        if (this.safeString (market['info'], 'marketType') === 'RFQ') {
            const clientOrderId = this.safeInteger (query, 'clientOrderId');
            const rfqRequest: Dict = {};
            if (clientOrderId === undefined) {
                rfqRequest['rfqId'] = id;
            } else {
                rfqRequest['clientId'] = clientOrderId;
            }
            const rfqResponse = await this.privatePostApiV1RfqCancel (this.extend (this.omit (query, 'clientOrderId'), rfqRequest));
            return this.parseOrder (rfqResponse, market);
        }
        const request: Dict = {
            'orderId': id,
            'symbol': market['id'],
        };
        const response = await this.privateDeleteApiV1Order (this.extend (request, query));
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name backpack#cancelAllOrders
     * @description cancels venue orders, bulk RFQ cancellation is not supported
     * @see https://docs.backpack.exchange/#tag/Order/operation/cancel_open_orders
     * @see https://docs.backpack.exchange/#tag/RFQ
     * @param {string} symbol unified market symbol, required
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock orders; inferred from symbol when omitted
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelAllOrders() requires a symbol argument');
        }
        const market = this.market (symbol);
        const [ , query ] = this.handleStockParams ('cancelAllOrders', params, market);
        if (this.safeString (market['info'], 'marketType') === 'RFQ') {
            throw new NotSupported (this.id + ' cancelAllOrders() does not support RFQs; cancel each RFQ explicitly with cancelOrder()');
        }
        const request: Dict = {
            'symbol': market['id'],
        };
        const response = await this.privateDeleteApiV1Orders (this.extend (request, query));
        return this.parseOrders (response, market);
    }

    /**
     * @method
     * @name backpack#fetchOrders
     * @description fetches venue or requester RFQ order history
     * @see https://docs.backpack.exchange/#tag/History/operation/get_order_history
     * @see https://docs.backpack.exchange/#tag/RFQ/operation/get_rfq_history
     * @param {string} [symbol] unified market symbol of the market orders were made in
     * @param {int} [since] the earliest time in ms to fetch orders for, locally filtered on retrieved pages
     * @param {int} [limit] the maximum number of order structures to retrieve (default 100, max 1000)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.stock] selects tokenized stock orders; inferred from symbol when provided, otherwise selects both venue/RFQ records
     * @param {boolean} [params.rfq] selects requester RFQ history only, inferred from RFQ symbols
     * @param {int} [params.offset] exchange history pagination offset
     * @param {string} [params.sortDirection] Asc or Desc
     * @param {boolean} [params.deferredSettlement] selects deferred or immediate RFQ history
     * @returns {Order[]} a list of [order structures]{@link https://github.com/ccxt/ccxt/wiki/Manual#order-structure}
     */
    override async fetchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const [ stockValue, query ] = this.handleStockParams ('fetchOrders', params, market);
        const stock: boolean = (stockValue === true);
        const rfq = this.safeBool (query, 'rfq', false) || (this.safeString (this.safeDict (market, 'info'), 'marketType') === 'RFQ');
        if (rfq && (market !== undefined) && (this.safeString (market['info'], 'marketType') !== 'RFQ')) {
            throw new BadSymbol (this.id + ' fetchOrders() rfq requires an RFQ market symbol');
        }
        const accountParams = this.omit (query, 'rfq');
        const response: List = [];
        if (!rfq) {
            const venueParams = this.omit (accountParams, [ 'rfqId', 'status', 'side', 'deferredSettlement' ]);
            const venueOrders: List = await this.privateGetWapiV1HistoryOrders (this.extend (request, venueParams));
            for (let i = 0; i < venueOrders.length; i++) {
                response.push (venueOrders[i]);
            }
        }
        if (rfq || (stock && (market === undefined))) {
            const rfqOrders: List = await this.privateGetWapiV1HistoryRfq (this.extend (request, this.omit (accountParams, 'marketType')));
            for (let j = 0; j < rfqOrders.length; j++) {
                response.push (rfqOrders[j]);
            }
        }
        let orders = this.parseOrders (response, market, since);
        if (stock) {
            orders = this.filterStockStructures (orders) as Order[];
        }
        return this.filterBySinceLimit (this.sortBy (orders, 'timestamp'), since, limit) as Order[];
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        const rfq = this.safeDict (order, 'rfq');
        if (rfq !== undefined) {
            const parsed = this.parseOrder (rfq, market);
            parsed['info'] = order;
            return parsed;
        }
        //
        //     {
        //         "clientId": null,
        //         "createdAt": 1753624283415,
        //         "executedQuantity": "0.001",
        //         "executedQuoteQuantity": "3.81428",
        //         "id": "4227701917",
        //         "orderType": "Market",
        //         "quantity": "0.001",
        //         "quoteQuantity": "3.82",
        //         "reduceOnly": null,
        //         "relatedOrderId": null,
        //         "selfTradePrevention": "RejectTaker",
        //         "side": "Bid",
        //         "status": "Filled",
        //         "stopLossLimitPrice": null,
        //         "stopLossTriggerBy": null,
        //         "stopLossTriggerPrice": null,
        //         "strategyId": null,
        //         "symbol": "ETH_USDC",
        //         "takeProfitLimitPrice": null,
        //         "takeProfitTriggerBy": null,
        //         "takeProfitTriggerPrice": null,
        //         "timeInForce": "GTC",
        //         "triggerBy": null,
        //         "triggerPrice": null,
        //         "triggerQuantity": null,
        //         "triggeredAt": null
        //     }
        //
        // fetchOpenOrders
        //     {
        //         "clientId": 123456789,
        //         "createdAt": 1753626206762,
        //         "executedQuantity": "0",
        //         "executedQuoteQuantity": "0",
        //         "id": "4228978331",
        //         "orderType": "Limit",
        //         "postOnly": true,
        //         "price": "3000",
        //         "quantity": "0.001",
        //         "reduceOnly": null,
        //         "relatedOrderId": null,
        //         "selfTradePrevention": "RejectTaker",
        //         "side": "Bid",
        //         "status": "New",
        //         "stopLossLimitPrice": null,
        //         "stopLossTriggerBy": null,
        //         "stopLossTriggerPrice": null,
        //         "strategyId": null,
        //         "symbol": "ETH_USDC",
        //         "systemOrderType": null,
        //         "takeProfitLimitPrice": null,
        //         "takeProfitTriggerBy": null,
        //         "takeProfitTriggerPrice": null,
        //         "timeInForce": "GTC",
        //         "triggerBy": null,
        //         "triggerPrice": null,
        //         "triggerQuantity": null,
        //         "triggeredAt": null
        //     }
        //
        // fetchOrders
        //     {
        //         "clientId": null,
        //         "createdAt": "2025-07-27T18:05:40.897",
        //         "executedQuantity": "0",
        //         "executedQuoteQuantity": "0",
        //         "expiryReason": null,
        //         "id": "4239996998",
        //         "orderType": "Limit",
        //         "postOnly": false,
        //         "price": "4500",
        //         "quantity": null,
        //         "quoteQuantity": null,
        //         "selfTradePrevention": "RejectTaker",
        //         "side": "Ask",
        //         "status": "Cancelled",
        //         "stopLossLimitPrice": null,
        //         "stopLossTriggerBy": null,
        //         "stopLossTriggerPrice": null,
        //         "strategyId": null,
        //         "symbol": "ETH_USDC",
        //         "systemOrderType": null,
        //         "takeProfitLimitPrice": null,
        //         "takeProfitTriggerBy": null,
        //         "takeProfitTriggerPrice": null,
        //         "timeInForce": "GTC",
        //         "triggerBy": null,
        //         "triggerPrice": "4300",
        //         "triggerQuantity": "0.001"
        //     }
        //
        let timestamp = this.safeInteger (order, 'createdAt');
        const timestamp2 = this.parse8601 (this.safeString (order, 'createdAt'));
        if (timestamp2 !== undefined) {
            timestamp = timestamp2;
        }
        const id = this.safeString2 (order, 'id', 'rfqId');
        const clientOrderId = this.safeString (order, 'clientId');
        const marketId = this.safeString (order, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = this.safeSymbol (marketId, marketResolved);
        let type = this.safeStringLower (order, 'orderType');
        if ((type === undefined) && (this.safeString (order, 'rfqId') !== undefined) && (this.safeString (order, 'price') !== undefined)) {
            type = 'limit';
        }
        const timeInForce = this.safeString (order, 'timeInForce');
        const side = this.parseOrderSide (this.safeString (order, 'side'));
        const amount = this.safeString2 (order, 'quantity', 'triggerQuantity');
        const price = this.safeString (order, 'price');
        const cost = this.safeString (order, 'executedQuoteQuantity');
        const status = this.parseOrderStatus (this.safeString (order, 'status'));
        const triggerPrice = this.safeString (order, 'triggerPrice');
        const filled = this.safeString (order, 'executedQuantity');
        const reduceOnly = this.safeBool (order, 'reduceOnly');
        const postOnly = this.safeBool (order, 'postOnly');
        const stopLossPrice = this.safeString2 (order, 'stopLossLimitPrice', 'stopLossTriggerPrice');
        const takeProfitPrice = this.safeString2 (order, 'takeProfitLimitPrice', 'takeProfitTriggerPrice');
        return this.safeOrder ({
            'info': order,
            'id': id,
            'clientOrderId': clientOrderId,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'symbol': symbol,
            'type': type,
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'reduceOnly': reduceOnly,
            'side': side,
            'price': price,
            'triggerPrice': triggerPrice,
            'stopLossPrice': stopLossPrice,
            'takeProfitPrice': takeProfitPrice,
            'amount': amount,
            'cost': cost,
            'average': undefined,
            'filled': filled,
            'remaining': undefined,
            'status': status,
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'New': 'open',
            'Filled': 'closed',
            'Cancelled': 'canceled',
            'Expired': 'canceled',
            'PartiallyFilled': 'open',
            'TriggerPending': 'open',
            'TriggerFailed': 'rejected',
        };
        return this.safeString (statuses, status, status);
    }

    parseOrderSide (side: Str): Str {
        const sides: Dict = {
            'Bid': 'buy',
            'Ask': 'sell',
        };
        return this.safeString (sides, side, side);
    }

    /**
     * @method
     * @name backpack#fetchPositions
     * @description fetches derivative positions
     * @see https://docs.backpack.exchange/#tag/Futures/operation/get_positions
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const response = await this.privateGetApiV1Position (params);
        if (this.isEmpty (symbols)) {
            return this.parsePositions (response);
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        return this.parsePositions (response, symbolsNormalized);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        // fetchPositions
        //     {
        //         "breakEvenPrice": "3831.3630555555555555555555556",
        //         "cumulativeFundingPayment": "-0.009218",
        //         "cumulativeInterest": "0",
        //         "entryPrice": "3826.8888888888888888888888889",
        //         "estLiquidationPrice": "0",
        //         "imf": "0.02",
        //         "imfFunction": {
        //             "base": "0.02",
        //             "factor": "0.0000935",
        //             "type": "sqrt"
        //         },
        //         "markPrice": "3787.46813304",
        //         "mmf": "0.0125",
        //         "mmfFunction": {
        //             "base": "0.0125",
        //             "factor": "0.0000561",
        //             "type": "sqrt"
        //         },
        //         "netCost": "13.7768",
        //         "netExposureNotional": "13.634885278944",
        //         "netExposureQuantity": "0.0036",
        //         "netQuantity": "0.0036",
        //         "pnlRealized": "0",
        //         "pnlUnrealized": "-0.141914",
        //         "positionId": "4238420454",
        //         "subaccountId": null,
        //         "symbol": "ETH_USDC_PERP",
        //         "userId":1813870
        //     }
        //
        const id = this.safeString (position, 'positionId');
        const marketId = this.safeString (position, 'symbol');
        const marketResolved: Market = this.safeMarket (marketId, market);
        const symbol = marketResolved['symbol'];
        const entryPrice = this.safeNumber (position, 'entryPrice');
        const markPrice = this.safeNumber (position, 'markPrice');
        const netCost = this.safeString (position, 'netCost');
        let hedged: Bool = undefined;
        let side: Str = undefined;
        if (netCost !== undefined) {
            hedged = false;
            side = 'long';
            if (Precise.stringLt (netCost, '0')) {
                side = 'short';
            }
        }
        const unrealizedPnl = this.safeNumber (position, 'pnlUnrealized');
        const realizedPnl = this.safeNumber (position, 'pnlRealized');
        const liquidationPrice = this.safeNumber (position, 'estLiquidationPrice');
        return this.safePosition ({
            'info': position,
            'id': id,
            'symbol': symbol,
            'timestamp': this.parse8601 (this.safeString (position, 'timestamp')),
            'datetime': this.iso8601 (this.parse8601 (this.safeString (position, 'timestamp'))),
            'lastUpdateTimestamp': undefined,
            'hedged': hedged,
            'side': side,
            'contracts': this.safeNumber (position, 'netExposureQuantity'),
            'contractSize': undefined,
            'entryPrice': entryPrice,
            'markPrice': markPrice,
            'lastPrice': undefined,
            'notional': this.parseNumber (Precise.stringAbs (netCost)),
            'leverage': undefined,
            'collateral': undefined,
            'initialMargin': undefined,
            'initialMarginPercentage': this.safeNumber (position, 'imf'),
            'maintenanceMargin': undefined,
            'maintenanceMarginPercentage': this.safeNumber (position, 'mmf'),
            'realizedPnl': realizedPnl,
            'unrealizedPnl': unrealizedPnl,
            'liquidationPrice': liquidationPrice,
            'marginMode': undefined,
            'marginRatio': undefined,
            'percentage': undefined,
            'stopLossPrice': undefined,
            'takeProfitPrice': undefined,
        });
    }

    /**
     * @method
     * @name backpack#fetchFundingHistory
     * @description fetches the history of funding payments
     * @see https://docs.backpack.exchange/#tag/History/operation/get_funding_payments
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch (default 24 hours ago)
     * @param {int} [limit] the maximum amount of trades to fetch (default 200, max 500)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest trade to fetch (default now)
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchFundingHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingHistory[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {};
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            request['symbol'] = market['id'];
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const response = await this.privateGetWapiV1HistoryFunding (this.extend (request, params));
        return this.parseIncomes (response, market, since, limit);
    }

    override parseIncome (income: Dict, market: Market = undefined): object {
        //
        //     {
        //         "fundingRate": "0.0001",
        //         "intervalEndTimestamp": "2025-08-01T16:00:00",
        //         "quantity": "-0.001301",
        //         "subaccountId": 0,
        //         "symbol": "ETH_USDC_PERP",
        //         "userId": 1813870
        //     }
        //
        const marketId = this.safeString (income, 'symbol');
        const symbol = this.safeSymbol (marketId, market);
        const amount = this.safeNumber (income, 'quantity');
        const id = this.safeString (income, 'userId');
        const timestamp = this.parse8601 (this.safeString (income, 'intervalEndTimestamp'));
        const rate = this.safeNumber (income, 'fundingRate');
        return {
            'info': income,
            'symbol': symbol,
            'code': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'id': id,
            'amount': amount,
            'rate': rate,
        };
    }

    override nonce (): int {
        const timeDifference = this.safeInteger (this.options, 'timeDifference');
        if (timeDifference === undefined) {
            throw new ExchangeError (this.id + ' nonce() requires a numeric options["timeDifference"]');
        }
        return this.milliseconds () - timeDifference;
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        let endpoint = '/' + path;
        const apiUrl = this.safeString (this.urls['api'], apiName);
        if (apiUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
        }
        const sortedParams: Dict | List = Array.isArray (params) ? params : this.keysort (this.omit (params, [ 'stock', 'defaultStock', 'rfq', 'callerMethodName' ]));
        let headersSigned: Dict = {};
        let bodySigned: Str = undefined;
        if (apiName === 'private') {
            this.checkRequiredCredentials ();
            const ts = this.numberToString (this.nonce ());
            const recvWindow = this.safeString2 (this.options, 'recvWindow', 'X-Window', '5000');
            const optionInstructions: Dict = this.options['instructions'];
            const instruction = this.safeString (this.safeDict (optionInstructions, path, {}), method, '');
            let payload = '';
            if ((path === 'api/v1/orders') && (method === 'POST')) { // for createOrders
                const batchParams: List = Array.isArray (sortedParams) ? sortedParams : [];
                payload = this.generateBatchPayload (batchParams, ts, recvWindow, instruction);
            } else {
                let queryString: string = this.urlencode (sortedParams);
                if (queryString.length > 0) {
                    queryString += '&';
                }
                payload = 'instruction=' + instruction + '&' + queryString + 'timestamp=' + ts + '&window=' + recvWindow;
            }
            const secretBytes = this.base64ToBinary (this.secret);
            const seed = this.arraySlice (secretBytes, 0, 32);
            const signature = eddsa (this.encode (payload), seed, ed25519);
            headersSigned = {
                'X-Timestamp': ts,
                'X-Window': recvWindow,
                'X-API-Key': this.apiKey,
                'X-Signature': signature,
                'X-Broker-Id': '1400',
            };
            if (method !== 'GET') {
                bodySigned = this.json (sortedParams);
                headersSigned['Content-Type'] = 'application/json';
            }
        }
        if (method === 'GET') {
            const query: string = this.urlencodeWithArrayRepeat (sortedParams);
            if (query.length !== 0) {
                endpoint += '?' + query;
            }
        }
        const url = apiUrl + endpoint;
        const headersResolved = (apiName === 'private') ? headersSigned : undefined;
        let bodyResolved: Str = undefined;
        if ((apiName === 'private') && (method !== 'GET')) {
            bodyResolved = bodySigned;
        }
        return { 'url': url, 'method': method, 'body': bodyResolved, 'headers': headersResolved };
    }

    generateBatchPayload (params: List, ts: string, recvWindow: string, instruction: string): string {
        let payload = '';
        const paramsLength = params.length;
        for (let i = 0; i < paramsLength; i++) {
            const order = this.safeDict (params, i, {});
            const sortedOrder = this.keysort (order);
            const orderQuery = this.urlencode (sortedOrder);
            payload += 'instruction=' + instruction + '&' + orderQuery + '&';
            if (i === (paramsLength - 1)) {
                payload += 'timestamp=' + ts + '&window=' + recvWindow;
            }
        }
        return payload;
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined; // fallback to default error handler
        }
        //
        // {"code":"INVALID_ORDER","message":"Invalid order"}
        // {"code":"INVALID_CLIENT_REQUEST","message":"Must specify both `triggerPrice` and `triggerQuantity` or neither"}
        //
        const errorCode = this.safeString (response, 'code');
        const message = this.safeString (response, 'message');
        if (errorCode !== undefined) {
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
            this.throwExactlyMatchedException (this.exceptions['exact'], message, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
            throw new ExchangeError (feedback); // unknown message
        }
        return undefined;
    }
}
