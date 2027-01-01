//  ---------------------------------------------------------------------------

import { keccak_256 as keccak } from '@noble/hashes/sha3.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import Exchange from './abstract/hyperliquid.js';
import { ExchangeError, ArgumentsRequired, NotSupported, InvalidOrder, OrderNotFound, BadRequest, BadSymbol, AuthenticationError, InsufficientFunds, RateLimitExceeded, InvalidProxySettings } from './base/errors.js';
import { Precise } from './base/Precise.js';
import { ROUND, SIGNIFICANT_DIGITS, DECIMAL_PLACES, TICK_SIZE } from './base/functions/number.js';
import { ecdsa } from './base/functions/crypto.js';
import type { Account, BalanceAccount, BorrowInterest, CrossBorrowRate, CrossBorrowRates, Leverage, LeverageTier, LeverageTiers, Market, TransferEntry, Balances, Int, OrderBook, OHLCV, Str, Fee, FundingRateHistory, Order, OrderType, OrderSide, Trade, Strings, Position, OrderRequest, Dict, NullableDict, List, Num, Bool, MarginModification, Currencies, CancellationRequest, int, Transaction, Currency, CurrencyInterface, TradingFeeInterface, Ticker, Tickers, LedgerEntry, Liquidation, FundingRates, FundingRate, OpenInterests, OpenInterest, MarketInterface, Status, Endpoint, FundingHistory } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class hyperliquid
 * @augments Exchange
 */
export default class hyperliquid extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'hyperliquid',
            'name': 'Hyperliquid',
            'countries': [ ],
            'version': 'v1',
            'rateLimit': 50, // 1200 requests per minute, 20 request per second
            'certified': true,
            'pro': true,
            'dex': true,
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
                'cancelAllOrders': false,
                'cancelAllOrdersAfter': true,
                'cancelOrder': true,
                'cancelOrders': true,
                'cancelOrdersForSymbols': true,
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
                'createTriggerOrder': true,
                'editOrder': true,
                'editOrders': true,
                'fetchAccounts': true,
                'fetchBalance': true,
                'fetchBorrowInterest': true,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchCanceledAndClosedOrders': true,
                'fetchCanceledOrders': true,
                'fetchClosedOrders': true,
                'fetchCrossBorrowRate': true,
                'fetchCrossBorrowRates': true,
                'fetchCurrencies': true,
                'fetchDepositAddress': false,
                'fetchDepositAddresses': false,
                'fetchDeposits': true,
                'fetchDepositWithdrawFee': 'emulated',
                'fetchDepositWithdrawFees': false,
                'fetchFundingHistory': true,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': true,
                'fetchIndexOHLCV': false,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchLedger': true,
                'fetchLeverage': true,
                'fetchLeverageTiers': true,
                'fetchLiquidations': false,
                'fetchMarginMode': undefined,
                'fetchMarketLeverageTiers': 'emulated',
                'fetchMarkets': true,
                'fetchMarkOHLCV': false,
                'fetchMyLiquidations': true,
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
                'fetchStatus': true,
                'fetchTicker': 'emulated',
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchTradingFees': false,
                'fetchTransfer': false,
                'fetchTransfers': false,
                'fetchWithdrawal': false,
                'fetchWithdrawals': true,
                'reduceMargin': true,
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
                '3d': '3d',
                '1w': '1w',
                '1M': '1M',
            },
            'hostname': 'hyperliquid.xyz',
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/550769b3-d270-461e-9e02-8e8b8c0210b8',
                'api': {
                    'public': 'https://api.{hostname}',
                    'private': 'https://api.{hostname}',
                },
                'test': {
                    'public': 'https://api.hyperliquid-testnet.xyz',
                    'private': 'https://api.hyperliquid-testnet.xyz',
                },
                'www': 'https://hyperliquid.xyz',
                'doc': 'https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api',
                'fees': 'https://hyperliquid.gitbook.io/hyperliquid-docs/trading/fees',
                'referral': 'https://app.hyperliquid.xyz/',
            },
            'api': {
                'public': {
                    'post': {
                        'info': {
                            'cost': 10,
                            'byType': {
                                'l2Book': 2,
                                'allMids': 2,
                                'clearinghouseState': 2,
                                'orderStatus': 2,
                                'spotClearinghouseState': 2,
                                'exchangeStatus': 2,
                                'candleSnapshot': 4,
                            },
                        } as Endpoint<Dict | List | string>,
                    },
                },
                'private': {
                    'post': {
                        'exchange': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'fees': {
                'swap': {
                    'taker': this.parseNumber ('0.00045'),
                    'maker': this.parseNumber ('0.00015'),
                },
                'spot': {
                    'taker': this.parseNumber ('0.0007'),
                    'maker': this.parseNumber ('0.0004'),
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
                },
                'broad': {
                    'Price must be divisible by tick size.': InvalidOrder,
                    'Order must have minimum value of $10': InvalidOrder,
                    'Insufficient margin to place order.': InsufficientFunds,
                    'Reduce only order would increase position.': InvalidOrder,
                    'Post only order would have immediately matched,': InvalidOrder,
                    'Order could not immediately match against any resting orders.': InvalidOrder,
                    'Invalid TP/SL price.': InvalidOrder,
                    'No liquidity available for market order.': InvalidOrder,
                    'Order was never placed, already canceled, or filled.': OrderNotFound,
                    'User or API Wallet ': InvalidOrder,
                    'Order has invalid size': InvalidOrder,
                    'Order price cannot be more than 80% away from the reference price': InvalidOrder,
                    'Order has zero size.': InvalidOrder,
                    'Insufficient spot balance asset': InsufficientFunds,
                    'Insufficient balance for withdrawal': InsufficientFunds,
                    'Insufficient balance for token transfer': InsufficientFunds,
                    'Insufficient delegatable balance for priority order': InsufficientFunds, // priorityFee is paid in HYPE from the undelegated staking balance
                    'TWAP order value too small. Min is $1200, which is $10 per minute.': InvalidOrder,
                    'TWAP was never placed, already canceled, or filled.': OrderNotFound,
                    'Too many cumulative requests sent': RateLimitExceeded, // {"status":"err","response":"Too many cumulative requests sent (37986 > 10436) for cumulative volume traded $437.92. Place taker orders to free up 1 request per USDC traded."}
                },
            },
            'precisionMode': TICK_SIZE,
            'commonCurrencies': {
            },
            'options': {
                'defaultType': 'swap',
                'sandboxMode': false,
                'builderFee': true,
                'defaultSlippage': 0.05,
                'marketHelperProps': [ 'hip3TokensByName', 'cachedCurrenciesById' ],
                'zeroAddress': '0x0000000000000000000000000000000000000000',
                'signatureChainId': 421614, // a browser wallet only signs when this equals the chain it is connected to
                // below will be filled automatically
                'spotCurrencyMapping': {
                    'UDZ': '2Z',
                    'UBONK': 'BONK',
                    'UBTC': 'BTC',
                    'UETH': 'ETH',
                    'UFART': 'FARTCOIN',
                    'HPENGU': 'PENGU',
                    'UPUMP': 'PUMP',
                    'USOL': 'SOL',
                    'UUUSPX': 'SPX',
                    'USDT0': 'USDT',
                    'XAUT0': 'XAUT',
                    'UXPL': 'XPL',
                },
                'fetchMarkets': {
                    'types': [ 'spot', 'swap', 'hip3' ], // 'spot', 'swap', 'hip3'
                    'hip3': {
                        'limit': 10,
                        'dexes': [ ], // list of dexes eg flx, xyz, etc
                    },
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
                        'marketBuyRequiresPrice': true,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': {
                        'max': 1000,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 2000,
                        'daysBack': undefined,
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
                        'limit': 2000,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOrders': {
                        'marginMode': false,
                        'limit': 2000,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchClosedOrders': {
                        'marginMode': false,
                        'limit': 2000,
                        'daysBack': undefined,
                        'daysBackCanceled': undefined,
                        'untilDays': undefined,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': true,
                    },
                    'fetchOHLCV': {
                        'limit': 5000,
                    },
                },
                'spot': {
                    'extends': 'default',
                },
                'forPerps': {
                    'extends': 'default',
                    'createOrder': {
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': undefined, // todo, in two orders
                        'trailing': true,
                    },
                },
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
            'rollingWindowSize': 0.0,
        });
    }

    override setSandboxMode (enabled: boolean): void {
        super.setSandboxMode (enabled);
        this.options['sandboxMode'] = enabled;
    }

    override nonce (): int {
        // the venue nonce is a millisecond timestamp and must be strictly increasing per signer
        // incrementingNonce () reads this and bumps past the previous value when two signed actions share a millisecond
        return this.milliseconds ();
    }

    override market (symbol: Str): MarketInterface {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' market() requires a symbol argument');
        }
        if (this.markets === undefined) {
            throw new ExchangeError (this.id + ' markets not loaded');
        }
        if (!(symbol in this.markets)) {
            const symbolParts = symbol.split ('/');
            const baseName = this.safeString (symbolParts, 0);
            const spotCurrencyMapping = this.safeDict (this.options, 'spotCurrencyMapping', {});
            if ((baseName as string) in spotCurrencyMapping) {
                const unifiedBaseName = this.safeString (spotCurrencyMapping, baseName);
                const quote = this.safeString (symbolParts, 1);
                const unifiedBase = this.safeCurrencyCode (unifiedBaseName);
                if ((unifiedBase !== undefined) && (quote !== undefined)) {
                    const newSymbol = unifiedBase + '/' + quote;
                    const markets: Dict = this.markets;
                    if (newSymbol in markets) {
                        return markets[newSymbol];
                    }
                }
            }
        }
        return super.market (symbol);
    }

    /**
     * @method
     * @name hyperliquid#fetchStatus
     * @description the latest known information on the availability of the exchange API
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure]{@link https://docs.ccxt.com/?id=exchange-status-structure}
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const request: Dict = {
            'type': 'exchangeStatus',
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     {
        //         "status": "ok"
        //     }
        //
        const status = this.safeString (response, 'specialStatuses');
        const statusValue = (status === undefined) ? 'ok' : 'maintenance';
        return {
            'status': statusValue,
            'updated': this.safeInteger (response, 'time'),
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name hyperliquid#fetchTime
     * @description fetches the current integer timestamp in milliseconds from the exchange server
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current integer timestamp in milliseconds from the exchange server
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const request: Dict = {
            'type': 'exchangeStatus',
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        // { specialStatuses: null, time: '1764617438643' }
        //
        return this.safeInteger (response, 'time');
    }

    /**
     * @method
     * @name hyperliquid#fetchCurrencies
     * @description fetches all available currencies on an exchange
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-metadata
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an associative dictionary of currencies
     */
    override async fetchCurrencies (params: Dict = {}): Promise<Currencies> {
        if (this.checkRequiredCredentials (false)) {
            await this.initializeClient ();
        }
        const request: Dict = {
            // 'type': 'meta',
            'type': 'spotMeta',
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     [
        //         {
        //             "universe": [
        //                 {
        //                     "maxLeverage": 50,
        //                     "name": "SOL",
        //                     "onlyIsolated": false,
        //                     "szDecimals": 2
        //                 }
        //             ]
        //         }
        //     ]
        //
        // const spotMeta = await this.publicPostInfo ({ 'type': 'spotMeta' });
        const tokens = this.safeList (response, 'tokens', []);
        // const meta = this.safeList (response, 'universe', []);
        this.options['cachedCurrenciesById'] = {}; // used to map hip3 markets
        return this.parseCurrencies (tokens);
    }

    override parseCurrency (rawCurrency: Dict): CurrencyInterface {
        // const id = i;
        const id = this.safeString (rawCurrency, 'index');
        const name = this.safeString (rawCurrency, 'name');
        const code = this.safeCurrencyCode (name);
        const cachedCurrenciesByIdDict1 = this.safeDict (this.options, 'cachedCurrenciesById', {});
        cachedCurrenciesByIdDict1[(id as string)] = name;
        this.options['cachedCurrenciesById'] = cachedCurrenciesByIdDict1;
        const result = this.safeCurrencyStructure ({
            'id': id,
            'name': name,
            'code': code,
            'precision': this.parsePrecision (this.safeString (rawCurrency, 'weiDecimals')),
            'info': rawCurrency,
            'active': undefined,
            'deposit': undefined,
            'withdraw': undefined,
            'networks': undefined,
            'fee': undefined,
            'type': 'crypto',
            'limits': {
                'amount': {
                    'min': undefined,
                    'max': undefined,
                },
                'withdraw': {
                    'min': undefined,
                    'max': undefined,
                },
            },
        });
        // add in wrapped map
        const fullName = this.safeString (rawCurrency, 'fullName');
        if (fullName !== undefined && name !== undefined) {
            const isWrapped = fullName.startsWith ('Unit ') && name.startsWith ('U');
            if (isWrapped) {
                const parts = name.split ('U');
                let nameWithoutU: string = '';
                for (let j = 0; j < parts.length; j++) {
                    nameWithoutU = nameWithoutU + parts[j];
                }
                const baseCode = this.safeCurrencyCode (nameWithoutU);
                if (code !== undefined) {
                    const spotCurrencyMappingDict2 = this.safeDict (this.options, 'spotCurrencyMapping', {});
                    spotCurrencyMappingDict2[code] = baseCode;
                    this.options['spotCurrencyMapping'] = spotCurrencyMappingDict2;
                }
            }
        }
        return result;
    }

    /**
     * @method
     * @name hyperliquid#fetchMarkets
     * @description retrieves data on all markets for hyperliquid
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-asset-contexts-includes-mark-price-current-funding-open-interest-etc
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/spot#retrieve-spot-asset-contexts
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const types: string[] = this.safeList (options, 'types', []);
        const rawPromises: Promise<Market[]>[] = [];
        for (let i = 0; i < types.length; i++) {
            const marketType = this.safeString (types, i);
            if (marketType === 'swap') {
                rawPromises.push (this.fetchSwapMarkets (params));
            } else if (marketType === 'spot') {
                rawPromises.push (this.fetchSpotMarkets (params));
            } else if (marketType === 'hip3') {
                rawPromises.push (this.fetchHip3Markets (params));
            }
        }
        const promises: List = await Promise.all (rawPromises);
        let result: List = [];
        for (let i = 0; i < promises.length; i++) {
            result = this.arrayConcat (result, this.safeList (promises, i, []));
        }
        return result;
    }

    /**
     * @method
     * @name hyperliquid#fetchHip3Markets
     * @description retrieves data on all hip3 markets for hyperliquid
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-all-perpetual-dexs
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-asset-contexts-includes-mark-price-current-funding-open-interest-etc
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchHip3Markets (params: Dict = {}): Promise<Market[]> {
        const fetchDexesResponse = await this.publicPostInfo ({
            'type': 'perpDexs',
        });
        const fetchDexes: List = this.infoList (fetchDexesResponse);
        //
        //     [
        //         null,
        //         {
        //             "name": "xyz",
        //             "fullName": "XYZ",
        //             "deployer": "0x88806a71d74ad0a510b350545c9ae490912f0888",
        //             "oracleUpdater": "0x1234567890545d1df9ee64b35fdd16966e08acec",
        //             "feeRecipient": "0x79c0650064b10f73649b7b64c5ebf0b319606140",
        //             "assetToStreamingOiCap": [
        //                 [
        //                     "xyz:XYZ100",
        //                     "100000000.0"
        //                 ]
        //             ]
        //         }
        //     ]
        //
        const perpDexesOffset: Dict = {};
        const dexesCount: int = fetchDexes.length;
        for (let i = 1; i < dexesCount; i++) {
            // builder-deployed perp dexs start at 110000
            const secondPart = i * 10000 - 10000;
            const offset = this.sum (110000, secondPart);
            const dexKey: string = this.safeString (this.safeDict (fetchDexes, i), 'name', '');
            perpDexesOffset[dexKey] = offset;
        }
        const fetchDexesList: List = [];
        const options = this.safeDict (this.options, 'fetchMarkets', {});
        const hip3 = this.safeDict (options, 'hip3', {});
        const dexesProvided: Strings = this.safeStringList (hip3, [ 'dexes' ]); // let users provide their own list of dexes to load
        const maxLimit = this.safeInteger (hip3, 'limit', 10);
        let userProvidedDexesLength = 0;
        if (dexesProvided !== undefined) {
            userProvidedDexesLength = dexesProvided.length;
            for (let i = 0; i < dexesProvided.length; i++) {
                fetchDexesList.push (this.safeString (dexesProvided, i));
            }
        }
        if (userProvidedDexesLength === 0) {
            const fetchDexesLength = fetchDexes.length;
            // index 0 is the null main dex, so the loop runs 1..maxLimit to load
            // exactly maxLimit dexes. do NOT rewrite this as `i <= maxLimit`: the
            // python transpiler collapses every for-loop bound to an exclusive
            // range(), so `<=` silently emits range(1, maxLimit) and loads one dex
            // too few (build/transpile.ts treats <, <=, > and >= identically)
            const maxIteration = maxLimit + 1;
            for (let i = 1; i < maxIteration; i++) {
                if (i >= fetchDexesLength) {
                    break;
                }
                const dexName = this.safeString (this.safeDict (fetchDexes, i), 'name');
                fetchDexesList.push (dexName);
            }
        }
        const rawPromises: Promise<Dict | List | string>[] = [];
        for (let i = 0; i < fetchDexesList.length; i++) {
            const request: Dict = {
                'type': 'metaAndAssetCtxs',
                'dex': this.safeString (fetchDexesList, i),
            };
            rawPromises.push (this.publicPostInfo (this.extend (request, params)));
        }
        const promises: List = await Promise.all (rawPromises);
        this.options['hip3TokensByName'] = {};
        let markets: List = [];
        for (let i = 0; i < promises.length; i++) {
            const dexName = this.safeString (fetchDexesList, i);
            const offset = this.safeInteger (perpDexesOffset, dexName);
            const response = this.safeList (promises, i);
            const meta = this.safeDict (response, 0, {});
            const collateralToken = this.safeString (meta, 'collateralToken');
            const universe = this.safeList (meta, 'universe', []);
            const assetCtxs = this.safeList (response, 1, []);
            const result: List = [];
            // helper because some endpoints return just the coin name like: flx:crcl
            // and we don't have the base/settle information and we can't assume it's USDC for hip3 markets
            for (let j = 0; j < universe.length; j++) {
                const data = this.extend (
                    this.safeDict (universe, j, {}),
                    this.safeDict (assetCtxs, j, {})
                );
                data['baseId'] = this.sum (j, offset);
                data['collateralToken'] = collateralToken;
                data['hip3'] = true;
                data['dex'] = dexName;
                const cachedCurrencies = this.safeDict (this.options, 'cachedCurrenciesById', {});
                // injecting collateral token name for further usage in parseMarket, already converted from like '0' to 'USDC', etc
                if ((collateralToken as string) in cachedCurrencies) {
                    const name = this.safeString (data, 'name');
                    const collateralTokenCode = this.safeString (cachedCurrencies, collateralToken);
                    data['collateralTokenName'] = collateralTokenCode;
                    // eg: 'flx:crcl' => {'quote': 'USDC', 'code': 'FLX-CRCL'}
                    const safeCode = this.safeCurrencyCode (name);
                    const hip3Code = (safeCode === undefined) ? name : safeCode.replace (':', '-');
                    const hip3TokensByName = this.safeDict (this.options, 'hip3TokensByName', {});
                    hip3TokensByName[(name as string)] = {
                        'quote': collateralTokenCode,
                        'code': hip3Code,
                    };
                    this.options['hip3TokensByName'] = hip3TokensByName;
                }
                result.push (data);
            }
            markets = this.arrayConcat (markets, this.parseMarkets (result));
        }
        //
        //     [
        //         {
        //             "universe": [
        //                 {
        //                     "maxLeverage": 50,
        //                     "name": "SOL",
        //                     "onlyIsolated": false,
        //                     "szDecimals": 2
        //                 }
        //             ]
        //         },
        //         [
        //             {
        //                 "dayNtlVlm": "9450588.2273",
        //                 "funding": "0.0000198",
        //                 "impactPxs": [
        //                     "108.04",
        //                     "108.06"
        //                 ],
        //                 "markPx": "108.04",
        //                 "midPx": "108.05",
        //                 "openInterest": "10764.48",
        //                 "oraclePx": "107.99",
        //                 "premium": "0.00055561",
        //                 "prevDayPx": "111.81"
        //             }
        //         ]
        //     ]
        //
        //
        return markets;
    }

    /**
     * @method
     * @name hyperliquid#fetchSwapMarkets
     * @description retrieves data on all swap markets for hyperliquid
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-asset-contexts-includes-mark-price-current-funding-open-interest-etc
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchSwapMarkets (params: Dict = {}): Promise<Market[]> {
        const request: Dict = {
            'type': 'metaAndAssetCtxs',
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     [
        //         {
        //             "universe": [
        //                 {
        //                     "maxLeverage": 50,
        //                     "name": "SOL",
        //                     "onlyIsolated": false,
        //                     "szDecimals": 2
        //                 }
        //             ]
        //         },
        //         [
        //             {
        //                 "dayNtlVlm": "9450588.2273",
        //                 "funding": "0.0000198",
        //                 "impactPxs": [
        //                     "108.04",
        //                     "108.06"
        //                 ],
        //                 "markPx": "108.04",
        //                 "midPx": "108.05",
        //                 "openInterest": "10764.48",
        //                 "oraclePx": "107.99",
        //                 "premium": "0.00055561",
        //                 "prevDayPx": "111.81"
        //             }
        //         ]
        //     ]
        //
        //
        const meta = this.safeDict (response, 0, {});
        const universe = this.safeList (meta, 'universe', []);
        const assetCtxs = this.safeList (response, 1, []);
        const result: List = [];
        for (let i = 0; i < universe.length; i++) {
            const data = this.extend (
                this.safeDict (universe, i, {}),
                this.safeDict (assetCtxs, i, {})
            );
            data['baseId'] = i;
            result.push (data);
        }
        return this.parseMarkets (result);
    }

    /**
     * @method
     * @name hyperliquid#calculatePricePrecision
     * @description Helper function to calculate the Hyperliquid DECIMAL_PLACES price precision
     * @param {float} price the price to use in the calculation
     * @param {int} amountPrecision the amountPrecision to use in the calculation
     * @param {int} maxDecimals the maxDecimals to use in the calculation
     * @returns {int} The calculated price precision
     */
    calculatePricePrecision (price: number, amountPrecision: int, maxDecimals: int): int {
        let pricePrecision = this.parseToInt (0);
        const priceStr = this.numberToString (price);
        if (priceStr === undefined) {
            return 0;
        }
        const priceSplitted = priceStr.split ('.');
        const maxDecimalsInt = this.parseToInt (maxDecimals);
        const amountPrecisionInt = this.parseToInt (amountPrecision);
        const decimalsLeft = maxDecimalsInt - amountPrecisionInt;
        if (Precise.stringEq (priceStr, '0')) {
            // Significant digits is always 5 in this case
            // and integer digits is always 0 (0 doesn't count), so the precision is capped at 5 - 0
            pricePrecision = this.parseToInt (5);
        } else if (Precise.stringGt (priceStr, '0') && Precise.stringLt (priceStr, '1')) {
            // Significant digits, always 5 in this case
            const significantDigits = 5;
            // Get the part after the decimal separator
            const decimalPart = this.safeString (priceSplitted, 1, '');
            // Count the number of leading zeros in the decimal part
            let remaining: string = decimalPart;
            while (remaining.startsWith ('0')) {
                remaining = remaining.slice (1);
            }
            const leadingZeros = decimalPart.length - remaining.length;
            // Calculate price precision based on leading zeros and significant digits
            pricePrecision = leadingZeros + significantDigits;
        } else {
            // Count the numbers before the decimal separator
            const integerPart = this.safeString (priceSplitted, 0, '');
            // Get significant digits, take the max() of 5 and the integer digits count
            // significantDigits - integerPart.length, with significantDigits = max (5, integerPart.length)
            let digitsLeft: int = 0;
            if (integerPart.length <= 5) {
                digitsLeft = 5 - (integerPart.length);
            }
            pricePrecision = this.parseToInt (digitsLeft);
        }
        // cap by maxDecimals - szDecimals
        return this.parseToInt (Math.min (decimalsLeft, pricePrecision));
    }

    /**
     * @method
     * @name hyperliquid#fetchSpotMarkets
     * @description retrieves data on all spot markets for hyperliquid
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/spot#retrieve-spot-asset-contexts
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    async fetchSpotMarkets (params: Dict = {}): Promise<Market[]> {
        const request: Dict = {
            'type': 'spotMetaAndAssetCtxs',
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        // [
        //     {
        //         "tokens": [
        //             {
        //                 "name": "USDC",
        //                 "szDecimals": 8,
        //                 "weiDecimals" 8,
        //                 "index": 0,
        //                 "tokenId": "0x6d1e7cde53ba9467b783cb7c530ce054",
        //                 "isCanonical": true,
        //                 "evmContract":null,
        //                 "fullName":null
        //             },
        //             {
        //                 "name": "PURR",
        //                 "szDecimals": 0,
        //                 "weiDecimals": 5,
        //                 "index": 1,
        //                 "tokenId": "0xc1fb593aeffbeb02f85e0308e9956a90",
        //                 "isCanonical": true,
        //                 "evmContract":null,
        //                 "fullName":null
        //             }
        //         ],
        //         "universe": [
        //             {
        //                 "name": "PURR/USDC",
        //                 "tokens": [1, 0],
        //                 "index": 0,
        //                 "isCanonical": true
        //             }
        //         ]
        //     },
        //     [
        //         {
        //             "dayNtlVlm":"8906.0",
        //             "markPx":"0.14",
        //             "midPx":"0.209265",
        //             "prevDayPx":"0.20432"
        //         }
        //     ]
        // ]
        //
        const first = this.safeDict (response, 0, {});
        const second = this.safeList (response, 1, []);
        const meta = this.safeList (first, 'universe', []);
        const tokens = this.safeList (first, 'tokens', []);
        // a pair names its tokens by their "index", which isn't their place in the list (the list has gaps)
        const tokensByIndex: Dict = {};
        for (let i = 0; i < tokens.length; i++) {
            const token = this.safeDict (tokens, i, {});
            const tokenIndex = this.safeString (token, 'index');
            if (tokenIndex !== undefined) {
                tokensByIndex[tokenIndex] = token;
            }
        }
        const markets: Market[] = [];
        for (let i = 0; i < meta.length; i++) {
            const market = this.safeDict (meta, i, {});
            const index = this.safeInteger (market, 'index');
            const extraData = this.safeDict (second, index, {});
            const marketName = this.safeString (market, 'name');
            // if (marketName.indexOf ('/') < 0) {
            //     // there are some weird spot markets in testnet, eg @2
            //     continue;
            // }
            // const marketParts = marketName.split ('/');
            // const baseName = this.safeString (marketParts, 0);
            // const quoteId = this.safeString (marketParts, 1);
            const fees: Dict = this.fees['spot'];
            const taker = this.safeNumber (fees, 'taker');
            const maker = this.safeNumber (fees, 'maker');
            const tokensPos = this.safeList (market, 'tokens', []);
            const baseTokenIndex = this.safeString (tokensPos, 0);
            const quoteTokenIndex = this.safeString (tokensPos, 1);
            const baseTokenInfo = this.safeDict (tokensByIndex, baseTokenIndex, {});
            const quoteTokenInfo = this.safeDict (tokensByIndex, quoteTokenIndex, {});
            const baseName = this.safeString (baseTokenInfo, 'name');
            const quoteId = this.safeString (quoteTokenInfo, 'name');
            if (baseName === undefined || quoteId === undefined) {
                continue;
                // why sandbox sending this? check it later
            }
            // do spot currency mapping
            const spotCurrencyMapping = this.safeDict (this.options, 'spotCurrencyMapping', {});
            const mappedBaseName = this.safeString (spotCurrencyMapping, baseName, baseName);
            const mappedQuoteId = this.safeString (spotCurrencyMapping, quoteId, quoteId);
            const mappedBase = this.safeCurrencyCode (mappedBaseName);
            const mappedQuote = this.safeCurrencyCode (mappedQuoteId);
            if ((mappedBase === undefined) || (mappedQuote === undefined)) {
                continue;
            }
            const mappedSymbol: string = mappedBase + '/' + mappedQuote;
            const innerBaseTokenInfo = this.safeDict (baseTokenInfo, 'spec', baseTokenInfo);
            // const innerQuoteTokenInfo = this.safeDict (quoteTokenInfo, 'spec', quoteTokenInfo);
            const amountPrecisionStr = this.safeString (innerBaseTokenInfo, 'szDecimals');
            const amountPrecision = this.parseToInt (amountPrecisionStr);
            const price = this.safeNumber (extraData, 'midPx');
            let pricePrecision: int = 0;
            if (price !== undefined) {
                pricePrecision = this.calculatePricePrecision (price, amountPrecision, 8);
            }
            const pricePrecisionStr = this.numberToString (pricePrecision);
            // const quotePrecision = this.parseNumber (this.parsePrecision (this.safeString (innerQuoteTokenInfo, 'szDecimals')));
            const indexInt: Int = this.safeInteger (market, 'index', 0);
            const baseId = this.numberToString (indexInt + 10000);
            const entry = {
                'id': marketName,
                'symbol': mappedSymbol,
                'base': mappedBase,
                'quote': mappedQuote,
                'settle': undefined,
                'baseId': baseId,
                'baseName': baseName,
                'quoteId': quoteId,
                'settleId': undefined,
                'type': 'spot',
                'spot': true,
                'subType': undefined,
                'margin': undefined,
                'swap': false,
                'future': false,
                'option': false,
                'active': true,
                'contract': false,
                'linear': undefined,
                'inverse': undefined,
                'taker': taker,
                'maker': maker,
                'contractSize': undefined,
                'expiry': undefined,
                'expiryDatetime': undefined,
                'strike': undefined,
                'optionType': undefined,
                'precision': {
                    'amount': this.parseNumber (this.parsePrecision (amountPrecisionStr)),
                    'price': this.parseNumber (this.parsePrecision (pricePrecisionStr)),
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
                        'min': this.parseNumber ('10'),
                        'max': undefined,
                    },
                },
                'created': undefined,
                'info': this.extend (extraData, market),
            };
            markets.push (this.safeMarketStructure (entry));
            // // backward support
            // const base = this.safeCurrencyCode (baseName);
            // const quote = this.safeCurrencyCode (quoteId);
            // const newEntry = this.extend ({}, entry);
            // const symbol = base + '/' + quote;
            // if (symbol !== mappedSymbol) {
            //     newEntry['symbol'] = symbol;
            //     newEntry['base'] = base;
            //     newEntry['quote'] = quote;
            //     newEntry['baseName'] = baseName;
            //     markets.push (this.safeMarketStructure (newEntry));
            // }
        }
        return markets;
    }

    override parseMarket (market: Dict): Market {
        //
        //     {
        //         "maxLeverage": "50",
        //         "name": "ETH",
        //         "onlyIsolated": false,
        //         "szDecimals": "4",
        //         "dayNtlVlm": "1709813.11535",
        //         "funding": "0.00004807",
        //         "impactPxs": [
        //             "2369.3",
        //             "2369.6"
        //         ],
        //         "markPx": "2369.6",
        //         "midPx": "2369.45",
        //         "openInterest": "1815.4712",
        //         "oraclePx": "2367.3",
        //         "premium": "0.00090821",
        //         "prevDayPx": "2381.5"
        //         "collateralToken": "0" hip3 tokens only
        //     }
        //
        const collateralTokenCode = this.safeString (market, 'collateralTokenName');
        let quoteId: Str = collateralTokenCode;
        if (collateralTokenCode === undefined) {
            quoteId = 'USDC';
        }
        let settleId: Str = collateralTokenCode;
        if (collateralTokenCode === undefined) {
            settleId = 'USDC';
        }
        const baseName = this.safeString (market, 'name');
        let base = this.safeCurrencyCode (baseName);
        if (base === undefined) {
            throw new ExchangeError (this.id + ' parseMarket() missing base currency');
        }
        base = base.replace (':', '-'); // handle hip3 tokens and converts from like flx:crcl to FLX-CRCL
        const quote = this.safeCurrencyCode (quoteId);
        if (quote === undefined) {
            return undefined;
        }
        const baseId = this.safeString (market, 'baseId');
        const settle = this.safeCurrencyCode (settleId);
        const symbolBase: string = base + '/' + quote;
        let symbol: string = symbolBase;
        const contract = true;
        const swap = true;
        if (contract) {
            if (swap && (settle !== undefined)) {
                symbol = symbolBase + ':' + settle;
            }
        }
        const fees: Dict = this.fees['swap'];
        const taker = this.safeNumber (fees, 'taker');
        const maker = this.safeNumber (fees, 'maker');
        const amountPrecisionStr = this.safeString (market, 'szDecimals');
        const amountPrecision = this.parseToInt (amountPrecisionStr);
        const price = this.safeNumber (market, 'markPx', 0);
        let pricePrecision: int = 0;
        if (price !== undefined) {
            pricePrecision = this.calculatePricePrecision (price, amountPrecision, 6);
        }
        const pricePrecisionStr = this.numberToString (pricePrecision);
        const isDelisted = this.safeBool (market, 'isDelisted');
        let active = true;
        if (isDelisted !== undefined) {
            active = !isDelisted;
        }
        return this.safeMarketStructure ({
            'id': baseId,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': baseId,
            'baseName': baseName,
            'quoteId': quoteId,
            'settleId': settleId,
            'type': 'swap',
            'spot': false,
            'margin': undefined,
            'swap': swap,
            'future': false,
            'option': false,
            'active': active,
            'contract': contract,
            'linear': true,
            'inverse': false,
            'taker': taker,
            'maker': maker,
            'contractSize': this.parseNumber ('1'),
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': this.parseNumber (this.parsePrecision (amountPrecisionStr)),
                'price': this.parseNumber (this.parsePrecision (pricePrecisionStr)),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': this.safeInteger (market, 'maxLeverage'),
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
                    'min': this.parseNumber ('10'),
                    'max': undefined,
                },
            },
            'created': undefined,
            'info': market,
        });
    }

    updateSpotCurrencyCode (code: Str): Str {
        if (code === undefined) {
            return code;
        }
        const spotCurrencyMapping = this.safeDict (this.options, 'spotCurrencyMapping', {});
        return this.safeString (spotCurrencyMapping, code, code);
    }

    /**
     * @method
     * @name hyperliquid#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/spot#retrieve-a-users-token-balances
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-users-perpetuals-account-summary
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @param {string} [params.type] wallet type, ['spot', 'swap'], defaults to swap
     * @param {string} [params.marginMode] 'cross' or 'isolated', for margin trading, uses this.options.defaultMarginMode if not passed, defaults to undefined/None/null
     * @param {string} [params.dex] for hip3 markets, the dex name, eg: 'xyz'
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {boolean} [params.enableUnifiedMargin] enable unified margin, CCXT tries to auto-detects this value but you can override it
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        // if user provides a different address in params and does not provide the enableUnifiedMargin we assume we need to request the info again
        const shouldRefresh = (this.safeString2 (params, 'user', 'address') !== undefined) && this.safeBool (params, 'enableUnifiedMargin') === undefined;
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchBalance', params);
        const [ type, paramsMarketType ] = this.handleMarketTypeAndParams ('fetchBalance', undefined, paramsPublicAddress);
        const [ marginMode, paramsMarginMode ] = this.handleMarginModeAndParams ('fetchBalance', paramsMarketType);
        const [ isUnifiedEnabled, paramsValue ] = await this.isUnifiedEnabled ('fetchBalance', userAddress, shouldRefresh, paramsMarginMode);
        const dex = this.safeString (paramsValue, 'dex');
        const isSpot = ((type === 'spot') || (isUnifiedEnabled === true)) && (dex === undefined);
        const requestType = (isSpot) ? 'spotClearinghouseState' : 'clearinghouseState';
        const request: Dict = {
            'type': requestType,
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsValue));
        //
        //     {
        //         "assetPositions": [],
        //         "crossMaintenanceMarginUsed": "0.0",
        //         "crossMarginSummary": {
        //             "accountValue": "100.0",
        //             "totalMarginUsed": "0.0",
        //             "totalNtlPos": "0.0",
        //             "totalRawUsd": "100.0"
        //         },
        //         "marginSummary": {
        //             "accountValue": "100.0",
        //             "totalMarginUsed": "0.0",
        //             "totalNtlPos": "0.0",
        //             "totalRawUsd": "100.0"
        //         },
        //         "time": "1704261007014",
        //         "withdrawable": "100.0"
        //     }
        // spot
        //
        //     {
        //         "balances":[
        //            {
        //               "coin":"USDC",
        //               "hold":"0.0",
        //               "total":"1481.844"
        //            },
        //            {
        //               "coin":"PURR",
        //               "hold":"0.0",
        //               "total":"999.65004"
        //            }
        //     }
        //
        const balances = this.safeList (response, 'balances');
        if (balances !== undefined) {
            const spotBalances: Dict = { 'info': response };
            for (let i = 0; i < balances.length; i++) {
                const balance = this.safeDict (balances, i);
                const unifiedCode = this.safeCurrencyCode (this.safeString (balance, 'coin'));
                const code = (isSpot) ? this.updateSpotCurrencyCode (unifiedCode) : unifiedCode;
                const account: BalanceAccount = this.account ();
                const total = this.safeString (balance, 'total');
                const used = this.safeString (balance, 'hold');
                account['total'] = total;
                account['used'] = used;
                if (code !== undefined) {
                    spotBalances[code] = account;
                }
            }
            return this.safeBalance (spotBalances);
        }
        const data = this.safeDict (response, 'marginSummary', {});
        const usdcBalance: Dict = {
            'total': this.safeNumber (data, 'accountValue'),
        };
        if ((marginMode !== undefined) && (marginMode === 'isolated')) {
            usdcBalance['free'] = this.safeNumber (response, 'withdrawable');
        } else {
            usdcBalance['used'] = this.safeNumber (data, 'totalMarginUsed');
        }
        const result: Dict = {
            'info': response,
            'USDC': usdcBalance,
        };
        const timestamp = this.safeInteger (response, 'time');
        result['timestamp'] = timestamp;
        result['datetime'] = this.iso8601 (timestamp);
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name hyperliquid#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#l2-book-snapshot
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
        const coin = (market['swap']) ? this.safeString (market, 'baseName') : market['id'];
        const request: Dict = {
            'type': 'l2Book',
            'coin': coin,
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     {
        //         "coin": "ETH",
        //         "levels": [
        //             [
        //                 {
        //                     "n": "2",
        //                     "px": "2216.2",
        //                     "sz": "74.0637"
        //                 }
        //             ],
        //             [
        //                 {
        //                     "n": "2",
        //                     "px": "2216.5",
        //                     "sz": "70.5893"
        //                 }
        //             ]
        //         ],
        //         "time": "1704290104840"
        //     }
        //
        const data = this.safeList (response, 'levels', []);
        const result: Dict = {
            'bids': this.safeList (data, 0, []),
            'asks': this.safeList (data, 1, []),
        };
        const timestamp = this.safeInteger (response, 'time');
        return this.parseOrderBook (result, market['symbol'], timestamp, 'bids', 'asks', 'px', 'sz');
    }

    /**
     * @method
     * @name hyperliquid#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-asset-contexts-includes-mark-price-current-funding-open-interest-etc
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/spot#retrieve-spot-asset-contexts
     * @param {string[]} [symbols] unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'spot' or 'swap', by default fetches both
     * @param {boolean} [params.hip3] set to true to fetch hip3 markets only
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        // at this stage, to get tickers data, we use fetchMarkets endpoints
        const type = this.safeString (params, 'type');
        const paramsOmitted: Dict = this.omit (params, 'type');
        const [ hip3Option, paramsHip3 ] = this.handleOptionBoolAndParams (paramsOmitted, 'fetchTickers', 'hip3', false);
        let hip3 = hip3Option;
        if (symbolsNormalized !== undefined) {
            // the hip3 endpoint only returns hip3 markets, so use it only when every symbol is hip3
            // otherwise a mixed list would silently lose its non-hip3 symbols
            const symbolsLength = symbolsNormalized.length;
            let allHip3 = symbolsLength > 0;
            for (let i = 0; i < symbolsLength; i++) {
                const market = this.market (symbolsNormalized[i]);
                if (!this.safeBool (this.safeDict (market, 'info'), 'hip3', false)) {
                    allHip3 = false;
                    break;
                }
            }
            if (allHip3) {
                hip3 = true;
            }
        }
        const response: List = this.toArray (await this.requestTickerMarkets (hip3, type, paramsHip3));
        // same response as under "fetchMarkets"
        const result: Dict = {};
        for (let i = 0; i < response.length; i++) {
            const tickerMarket = this.safeDict (response, i, {});
            const info = this.safeDict (tickerMarket, 'info', {});
            const ticker = this.parseTicker (info, tickerMarket as Market);
            const symbol = ticker['symbol'];
            result[(symbol as string)] = ticker;
        }
        return this.filterByArrayTickers (result, 'symbol', symbolsNormalized);
    }

    async requestTickerMarkets (hip3: boolean, type: Str, params: Dict = {}): Promise<Market[]> {
        if (hip3 === true) {
            return await this.fetchHip3Markets (this.omit (params, 'hip3'));
        }
        if (type === 'spot') {
            return await this.fetchSpotMarkets (params);
        }
        if (type === 'swap') {
            return await this.fetchSwapMarkets (params);
        }
        return await this.fetchMarkets (params);
    }

    /**
     * @method
     * @name hyperliquid#fetchFundingRate
     * @description fetch the current funding rate for a symbol - hyperliquid only offers a bulk endpoint, so this filters the result of fetchFundingRates
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-asset-contexts-includes-mark-price-current-funding-open-interest-etc
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/#/?id=funding-rate-structure}
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const marketSymbol: string = market['symbol'];
        const rates = await this.fetchFundingRates ([ marketSymbol ], params);
        const rate = this.safeDict (rates, market['symbol']);
        if (rate === undefined) {
            throw new BadSymbol (this.id + ' fetchFundingRate() could not find a funding rate for ' + symbol);
        }
        return rate as FundingRate;
    }

    /**
     * @method
     * @name hyperliquid#fetchFundingRates
     * @description retrieves data on all swap markets for hyperliquid
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-asset-contexts-includes-mark-price-current-funding-open-interest-etc
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-predicted-funding-rates-for-different-venues
     * @param {string} [params.dex] perp dex name for hip3 markets, eg: 'xyz', inferred from the symbols if not provided
     * @param {string} [params.method] 'metaAndAssetCtxs' (default) for the current funding rates, or 'predictedFundings' for the predicted rate and time of the next funding, only available for the main dex, the predictions for other venues are in info
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchFundingRates (symbols: Strings = undefined, params: Dict = {}): Promise<FundingRates> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const method = this.safeString (this.handleOptionAndParams (params, 'fetchFundingRates', 'method', 'metaAndAssetCtxs'), 0);
        const paramsMethod: Dict = this.safeDict (this.handleOptionAndParams (params, 'fetchFundingRates', 'method', 'metaAndAssetCtxs'), 1, {});
        if (method === 'predictedFundings') {
            const predictedResponse = await this.publicPostInfo (this.extend ({ 'type': 'predictedFundings' }, paramsMethod));
            //
            //     [
            //         [
            //             "BTC",
            //             [
            //                 [ "BinPerp", { "fundingRate": "0.00007851", "nextFundingTime": 1795708800000, "fundingIntervalHours": 8 } ],
            //                 [ "HlPerp", { "fundingRate": "-0.0000054226", "nextFundingTime": 1795690800000, "fundingIntervalHours": 1 } ],
            //                 [ "BybitPerp", null ]
            //             ]
            //         ]
            //     ]
            //
            const predictedRows: List = this.infoList (predictedResponse);
            const predicted: List = [];
            for (let i = 0; i < predictedRows.length; i++) {
                const coinEntry = this.safeList (predictedRows, i, []);
                const venues = this.safeList (coinEntry, 1, []);
                const venuesByName: Dict = {};
                for (let j = 0; j < venues.length; j++) {
                    const venue = this.safeList (venues, j, []);
                    const venueName = this.safeString (venue, 0, '');
                    venuesByName[venueName] = this.safeDict (venue, 1);
                }
                predicted.push ({ 'name': this.safeString (coinEntry, 0), 'predictedFundings': venuesByName });
            }
            return this.parseFundingRates (predicted, symbolsNormalized);
        }
        const request: Dict = {
            'type': 'metaAndAssetCtxs',
        };
        const dexName = this.getDexFromSymbols ('fetchFundingRates', symbolsNormalized);
        if (dexName !== undefined) {
            request['dex'] = dexName;
        }
        const response = await this.publicPostInfo (this.extend (request, paramsMethod));
        //
        //     [
        //         {
        //             "universe": [
        //                 {
        //                     "maxLeverage": 50,
        //                     "name": "SOL",
        //                     "onlyIsolated": false,
        //                     "szDecimals": 2
        //                 }
        //             ]
        //         },
        //         [
        //             {
        //                 "dayNtlVlm": "9450588.2273",
        //                 "funding": "0.0000198",
        //                 "impactPxs": [
        //                     "108.04",
        //                     "108.06"
        //                 ],
        //                 "markPx": "108.04",
        //                 "midPx": "108.05",
        //                 "openInterest": "10764.48",
        //                 "oraclePx": "107.99",
        //                 "premium": "0.00055561",
        //                 "prevDayPx": "111.81"
        //             }
        //         ]
        //     ]
        //
        //
        const meta = this.safeDict (response, 0, {});
        const universe = this.safeList (meta, 'universe', []);
        const assetCtxs = this.safeList (response, 1, []);
        const result: List = [];
        for (let i = 0; i < universe.length; i++) {
            const data = this.extend (
                this.safeDict (universe, i, {}),
                this.safeDict (assetCtxs, i, {})
            );
            result.push (data);
        }
        return this.parseFundingRates (result, symbolsNormalized);
    }

    override parseFundingRate (info: NullableDict, market: Market = undefined): FundingRate {
        //
        //     {
        //         "maxLeverage": "50",
        //         "name": "ETH",
        //         "onlyIsolated": false,
        //         "szDecimals": "4",
        //         "dayNtlVlm": "1709813.11535",
        //         "funding": "0.00004807",
        //         "impactPxs": [
        //             "2369.3",
        //             "2369.6"
        //         ],
        //         "markPx": "2369.6",
        //         "midPx": "2369.45",
        //         "openInterest": "1815.4712",
        //         "oraclePx": "2367.3",
        //         "premium": "0.00090821",
        //         "prevDayPx": "2381.5"
        //     }
        //
        const base = this.safeString (info, 'name');
        const marketId = this.coinToMarketId (base);
        const symbol = this.safeSymbol (marketId, market);
        const predictedFundings = this.safeDict (info, 'predictedFundings');
        if (predictedFundings !== undefined) {
            //
            //     {
            //         "name": "BTC",
            //         "predictedFundings": {
            //             "BinPerp": { "fundingRate": "0.00007851", "nextFundingTime": 1795708800000, "fundingIntervalHours": 8 },
            //             "HlPerp": { "fundingRate": "-0.0000054226", "nextFundingTime": 1795690800000, "fundingIntervalHours": 1 },
            //             "BybitPerp": null
            //         }
            //     }
            //
            const predictedFunding = this.safeDict (predictedFundings, 'HlPerp', {});
            const nextFundingTimestamp = this.safeInteger (predictedFunding, 'nextFundingTime');
            const intervalHours = this.safeString (predictedFunding, 'fundingIntervalHours', '1');
            return {
                'info': info,
                'symbol': symbol,
                'markPrice': undefined,
                'indexPrice': undefined,
                'interestRate': undefined,
                'estimatedSettlePrice': undefined,
                'timestamp': undefined,
                'datetime': undefined,
                'fundingRate': undefined,
                'fundingTimestamp': undefined,
                'fundingDatetime': undefined,
                'nextFundingRate': this.safeNumber (predictedFunding, 'fundingRate'),
                'nextFundingTimestamp': nextFundingTimestamp,
                'nextFundingDatetime': this.iso8601 (nextFundingTimestamp),
                'previousFundingRate': undefined,
                'previousFundingTimestamp': undefined,
                'previousFundingDatetime': undefined,
                'interval': intervalHours + 'h',
            } as FundingRate;
        }
        const funding = this.safeNumber (info, 'funding');
        const markPx = this.safeNumber (info, 'markPx');
        const oraclePx = this.safeNumber (info, 'oraclePx');
        const currentHour: int = this.parseToInt (this.milliseconds () / 60 / 60 / 1000);
        const fundingTimestamp = (currentHour + 1) * 60 * 60 * 1000;
        return {
            'info': info,
            'symbol': symbol,
            'markPrice': markPx,
            'indexPrice': oraclePx,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'fundingRate': funding,
            'fundingTimestamp': fundingTimestamp,
            'fundingDatetime': this.iso8601 (fundingTimestamp),
            'nextFundingRate': undefined,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': undefined,
            'previousFundingDatetime': undefined,
            'interval': '1h',
        } as FundingRate;
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        //     {
        //         "prevDayPx": "3400.5",
        //         "dayNtlVlm": "511297257.47936022",
        //         "dayBaseVlm": "147553.4718",
        //         "markPx": "3464.7",
        //         "midPx": "3465.05",
        //         "oraclePx": "3460.1", // only in swap
        //         "openInterest": "64638.1108", // only in swap
        //         "premium": "0.00141614", // only in swap
        //         "funding": "0.00008727", // only in swap
        //         "impactPxs": [ "3465.0", "3465.1" ], // only in swap
        //         "coin": "PURR", // only in spot
        //         "circulatingSupply": "998949190.03400207", // only in spot
        //     },
        //
        const name = this.safeString (ticker, 'name');
        const marketId = this.coinToMarketId (name);
        const marketResolved: Market = this.safeMarket (marketId, market);
        const bidAsk = this.safeList (ticker, 'impactPxs');
        return this.safeTicker ({
            'symbol': marketResolved['symbol'],
            'timestamp': undefined,
            'datetime': undefined,
            'previousClose': this.safeNumber (ticker, 'prevDayPx'),
            'close': this.safeNumber (ticker, 'midPx'),
            'last': this.safeNumber (ticker, 'price'),
            'bid': this.safeNumber (bidAsk, 0),
            'ask': this.safeNumber (bidAsk, 1),
            'baseVolume': this.safeNumber (ticker, 'dayBaseVlm'),
            'quoteVolume': this.safeNumber (ticker, 'dayNtlVlm'),
            'markPrice': this.safeNumber (ticker, 'markPx'),
            'indexPrice': this.safeNumber (ticker, 'oraclePx'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name hyperliquid#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#candle-snapshot
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents, support '1m', '15m', '1h', '1d'
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const until = this.safeInteger (params, 'until', this.milliseconds ());
        let useTail = since === undefined;
        const originalSince = since;
        let startTime: Int = since;
        if (since === undefined) {
            if (limit !== undefined) {
                // optimization if limit is provided
                const timeframeInMilliseconds = this.parseTimeframe (timeframe) * 1000;
                const calculatedStartTime = until - (timeframeInMilliseconds * limit);
                startTime = (calculatedStartTime < 0) ? 0 : calculatedStartTime;
                useTail = false;
            } else {
                startTime = 0;
            }
        }
        const paramsOmitted: Dict = this.omit (params, [ 'until' ]);
        const req: Dict = {
            'coin': market['id'],
            'interval': this.safeString (this.timeframes, timeframe, timeframe),
            'startTime': startTime,
            'endTime': until,
        };
        if (market['swap']) {
            req['coin'] = this.safeString (market, 'baseName');
        }
        const request: Dict = {
            'type': 'candleSnapshot',
            'req': req,
        };
        const candlesResponse = await this.publicPostInfo (this.extend (request, paramsOmitted));
        const candles: List = this.infoList (candlesResponse);
        //
        //     [
        //         {
        //             "T": 1704287699999,
        //             "c": "2226.4",
        //             "h": "2247.9",
        //             "i": "15m",
        //             "l": "2224.6",
        //             "n": 46,
        //             "o": "2247.9",
        //             "s": "ETH",
        //             "t": 1704286800000,
        //             "v": "591.6427"
        //         }
        //     ]
        //
        return this.parseOHLCVs (candles, market, timeframe, originalSince, limit, useTail);
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        //
        //     {
        //         "T": 1704287699999,
        //         "c": "2226.4",
        //         "h": "2247.9",
        //         "i": "15m",
        //         "l": "2224.6",
        //         "n": 46,
        //         "o": "2247.9",
        //         "s": "ETH",
        //         "t": 1704286800000,
        //         "v": "591.6427"
        //     }
        //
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
     * @name hyperliquid#fetchTrades
     * @description get the list of most recent trades for a particular symbol, the trades of a user address if one is given or set as the wallet address, otherwise the market's public trades
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-fills
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-fills-by-time
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest trade, user trades only
     * @param {string} [params.address] wallet address that made trades
     * @param {string} [params.user] wallet address that made trades
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.method] 'userFills' (the default with a user address) or 'recentTrades' (the default without one), recentTrades returns the market's last trades of all users, since and limit are applied to them on the client side
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const [ userAddress, paramsPublicAddress ] = this.handleOptionalPublicAddress ('fetchTrades', params);
        const defaultMethod = (userAddress === undefined) ? 'recentTrades' : 'userFills';
        const method = this.safeString (this.handleOptionAndParams (paramsPublicAddress, 'fetchTrades', 'method', defaultMethod), 0);
        const paramsMethod: Dict = this.safeDict (this.handleOptionAndParams (paramsPublicAddress, 'fetchTrades', 'method', defaultMethod), 1, {});
        if ((method !== 'recentTrades') && (userAddress === undefined)) {
            throw new ArgumentsRequired (this.id + ' fetchTrades() requires a user parameter inside \'params\' or the wallet address set');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        if (method === 'recentTrades') {
            if (market === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchTrades() requires a symbol argument for the market\'s public trades');
            }
            const coin = (market['swap']) ? this.safeString (market, 'baseName') : market['id'];
            const recentRequest: Dict = {
                'type': 'recentTrades',
                'coin': coin,
            };
            const recentResponse = await this.publicPostInfo (this.extend (recentRequest, paramsMethod));
            const recentTrades: Dict[] = this.infoList (recentResponse);
            //
            //     [
            //         {
            //             "coin": "ETH",
            //             "side": "B",
            //             "px": "1589.3",
            //             "sz": "0.0157",
            //             "time": 1798358636076,
            //             "hash": "0xf571ec38731fbadff6eb044bdeb8fa01cf00041e0e12d9b2993a978b321394ca",
            //             "tid": 14781995055106,
            //             "users": [ "0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222" ]
            //         }
            //     ]
            //
            // newest first, trades of one timestamp in reverse execution order and trade ids are not sequential,
            // so the order is kept by parsing in reverse instead of sorting by timestamp and id
            const recentLength = recentTrades.length;
            const result: Trade[] = [];
            for (let i = 0; i < recentLength; i++) {
                const recentTrade: Dict = this.safeDict (recentTrades, recentLength - 1 - i, {});
                result.push (this.parseTrade (recentTrade, market));
            }
            return this.filterBySymbolSinceLimit (result, market['symbol'], since, limit) as Trade[];
        }
        const request: Dict = {
            'user': userAddress,
        };
        if (since !== undefined) {
            request['type'] = 'userFillsByTime';
            request['startTime'] = since;
        } else {
            request['type'] = 'userFills';
        }
        const until = this.safeInteger (paramsMethod, 'until');
        const paramsOmitted: Dict = this.omit (paramsMethod, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        }
        const fillsResponse = await this.publicPostInfo (this.extend (request, paramsOmitted));
        const fills: Dict[] = this.infoList (fillsResponse);
        //
        //     [
        //         {
        //             "closedPnl": "0.19343",
        //             "coin": "ETH",
        //             "crossed": true,
        //             "dir": "Close Long",
        //             "fee": "0.050062",
        //             "hash": "0x09d77c96791e98b5775a04092584ab010d009445119c71e4005c0d634ea322bc",
        //             "liquidationMarkPx": null,
        //             "oid": 3929354691,
        //             "px": "2381.1",
        //             "side": "A",
        //             "startPosition": "0.0841",
        //             "sz": "0.0841",
        //             "tid": 128423918764978,
        //             "time": 1704262888911
        //         }
        //     ]
        //
        return this.parseTrades (fills, market, since, limit);
    }

    override amountToPrecision (symbol: Str, amount: Str | Num): string {
        const market = this.market (symbol);
        const result = this.decimalToPrecision (amount, ROUND, this.safeNumber (market['precision'], 'amount'), this.precisionMode, this.paddingMode);
        // a size of zero is meaningful to hyperliquid, a whole position tp/sl order is sent
        // with grouping positionTpsl and size 0, so only reject a positive amount that
        // became zero after rounding, never an explicitly requested zero
        if (Precise.stringEq (result, '0') && Precise.stringGt (this.numberToString (amount), '0')) {
            const minPrecision: string = this.safeString (market['precision'], 'amount', '');
            throw new InvalidOrder (this.id + ' amount of ' + market['symbol'] + ' must be greater than minimum amount precision of ' + minPrecision);
        }
        return result;
    }

    override priceToPrecision (symbol: Str, price: Str | Num): Str {
        const market = this.market (symbol);
        const priceStr = this.numberToString (price);
        const priceStrParts = (priceStr as string).split ('.');
        const integerPart: string = priceStrParts[0];
        const significantDigits = Math.max (5, integerPart.length);
        const result = this.decimalToPrecision (price, ROUND, significantDigits, SIGNIFICANT_DIGITS, this.paddingMode);
        let maxDecimals: int = 6;
        if (market['spot']) {
            maxDecimals = 8;
        }
        const subtractedValue = maxDecimals - this.precisionFromString (this.safeString (market['precision'], 'amount'));
        return this.decimalToPrecision (result, ROUND, subtractedValue, DECIMAL_PLACES, this.paddingMode);
    }

    hashMessage (message: string | Uint8Array): string {
        return '0x' + this.hash (message, keccak, 'hex');
    }

    signHash (hash: string, privateKey: string): Dict {
        const signature: Dict = ecdsa (hash.slice (-64), privateKey.slice (-64), secp256k1, undefined);
        return {
            'r': '0x' + this.safeString (signature, 'r', ''),
            's': '0x' + this.safeString (signature, 's', ''),
            'v': this.sum (27, signature['v']),
        };
    }

    signMessage (message: string | Uint8Array, privateKey: string): Dict {
        return this.signHash (this.hashMessage (message), privateKey.slice (-64));
    }

    constructPhantomAgent (hash: Uint8Array, isTestnet: boolean = true): Dict {
        const source = (isTestnet) ? 'b' : 'a';
        return {
            'source': source,
            'connectionId': hash,
        };
    }

    actionHash (action: Dict, vaultAddress: Str, nonce: int, expiresAfter: Int = undefined): Uint8Array {
        const dataBinary = this.packb (action);
        const dataHex = this.binaryToBase16 (dataBinary);
        let data: string = dataHex + '00000' + this.intToBase16 (nonce);
        if (vaultAddress === undefined) {
            data += '00';
        } else {
            data += '01';
            data += vaultAddress;
        }
        if (expiresAfter !== undefined) {
            data += '0000000' + this.intToBase16 (expiresAfter);
        }
        return this.hash (this.base16ToBinary (data), keccak, 'binary');
    }

    eip712DomainType (): List {
        return [
            { 'name': 'name', 'type': 'string' },
            { 'name': 'version', 'type': 'string' },
            { 'name': 'chainId', 'type': 'uint256' },
            { 'name': 'verifyingContract', 'type': 'address' },
        ];
    }

    signatureChainIdHex (): string {
        const chainIdOption = this.safeInteger (this.options, 'signatureChainId', 421614);
        const chainId = this.parseToInt (chainIdOption);
        const chainIdHex = this.intToBase16 (chainId);
        const chainIdHexLower = chainIdHex.toLowerCase ();
        return '0x' + chainIdHexLower;
    }

    /**
     * @method
     * @name hyperliquid#l1ActionTypedData
     * @description builds the EIP-712 typed data (eth_signTypedData_v4 format) that has to be signed for an L1 action
     * @param {object} action the action to sign
     * @param {int} nonce the nonce of the request
     * @param {string} [vaultAddress] the vault or subaccount address, without the 0x prefix
     * @param {int} [expiresAfter] the expiration timestamp of the action
     * @returns {object} a JSON-serialisable dictionary with domain, types, primaryType and message
     */
    l1ActionTypedData (action: Dict, nonce: int, vaultAddress: Str = undefined, expiresAfter: Int = undefined): Dict {
        const hash = this.actionHash (action, vaultAddress, nonce, expiresAfter);
        const isTestnet = this.safeBool (this.options, 'sandboxMode', false);
        const phantomAgent = this.constructPhantomAgent (hash, isTestnet);
        phantomAgent['connectionId'] = '0x' + this.binaryToBase16 (hash);
        const zeroAddress = this.safeString (this.options, 'zeroAddress');
        return {
            'domain': {
                'chainId': 1337,
                'name': 'Exchange',
                'verifyingContract': zeroAddress,
                'version': '1',
            },
            'types': {
                'Agent': [
                    { 'name': 'source', 'type': 'string' },
                    { 'name': 'connectionId', 'type': 'bytes32' },
                ],
                'EIP712Domain': this.eip712DomainType (),
            },
            'primaryType': 'Agent',
            'message': phantomAgent,
        };
    }

    /**
     * @method
     * @name hyperliquid#userSignedActionTypedData
     * @description builds the EIP-712 typed data (eth_signTypedData_v4 format) that has to be signed for a user-signed action
     * @param {object} messageTypes a dictionary with the single primary type and its fields
     * @param {object} message the action fields to sign
     * @returns {object} a JSON-serialisable dictionary with domain, types, primaryType and message
     */
    userSignedActionTypedData (messageTypes: Dict, message: Dict): Dict {
        const zeroAddress = this.safeString (this.options, 'zeroAddress');
        const chainId = this.safeInteger (this.options, 'signatureChainId', 421614);
        const typeNames = Object.keys (messageTypes);
        const primaryType = typeNames[0];
        return {
            'domain': {
                'chainId': chainId,
                'name': 'HyperliquidSignTransaction',
                'verifyingContract': zeroAddress,
                'version': '1',
            },
            'types': this.extend (messageTypes, { 'EIP712Domain': this.eip712DomainType () }),
            'primaryType': primaryType,
            'message': message,
        };
    }

    /**
     * @method
     * @name hyperliquid#signTypedDataWithPrivateKey
     * @description signs EIP-712 typed data locally with the privateKey credential
     * @param {object} typedData the typed data as returned by l1ActionTypedData or userSignedActionTypedData
     * @returns {object} the signature as { r, s, v }
     */
    signTypedDataWithPrivateKey (typedData: Dict): Dict {
        if ((this.privateKey === undefined) || (this.privateKey === '')) {
            throw new AuthenticationError (this.id + ' signing requires the "privateKey" credential, or override signTypedData() to sign externally');
        }
        const domain = this.safeDict (typedData, 'domain');
        const allTypes = this.safeDict (typedData, 'types');
        const primaryType = this.safeString (typedData, 'primaryType');
        const originalMessage = this.safeDict (typedData, 'message');
        if ((domain === undefined) || (allTypes === undefined) || (primaryType === undefined) || (originalMessage === undefined)) {
            throw new BadRequest (this.id + ' signTypedDataWithPrivateKey() requires domain, types, primaryType and message');
        }
        const messageTypes = this.omit (allTypes, 'EIP712Domain');
        const message = this.extend ({}, originalMessage);
        const fields = this.safeList (messageTypes, primaryType, []);
        const fieldsLength = fields.length;
        for (let i = 0; i < fieldsLength; i++) {
            const field: Dict = fields[i];
            if (this.safeString (field, 'type') === 'bytes32') {
                const fieldName = this.safeString (field, 'name', '');
                const fieldValue = this.safeString (message, fieldName);
                message[fieldName] = this.base16ToBinary (this.remove0xPrefix (fieldValue));
            }
        }
        const msg = this.ethEncodeStructuredData (domain, messageTypes, message);
        return this.signMessage (msg, this.privateKey);
    }

    /**
     * @method
     * @name hyperliquid#signTypedData
     * @description produces every signature ccxt sends to hyperliquid; override this method to sign outside of ccxt (browser wallet, hardware wallet, remote signer)
     * @param {object} typedData { domain, types, primaryType, message } as accepted by eth_signTypedData_v4
     * @returns {object} the signature as { 'r': '0x..', 's': '0x..', 'v': 27|28 }, see parseEthSignature for wallet hex output; without a local key set exchange.requiredCredentials['privateKey'] = false
     */
    async signTypedData (typedData: Dict): Promise<Dict> {
        await this.sleep (0); // keeps the default an awaitable coroutine in every port
        const signature = this.signTypedDataWithPrivateKey (typedData);
        return signature;
    }

    /**
     * @method
     * @name hyperliquid#parseEthSignature
     * @description converts a 65-byte hex signature returned by eth_signTypedData_v4 into { r, s, v }
     * @param {string} signature 0x-prefixed hex string of r (32 bytes), s (32 bytes) and v (1 byte)
     * @returns {object} the signature as { r, s, v } with v normalised to 27 or 28
     */
    parseEthSignature (signature: string): Dict {
        const sigHex: string = this.remove0xPrefix (signature);
        if (sigHex.length !== 130) {
            throw new BadRequest (this.id + ' parseEthSignature() expects a 65-byte hex signature');
        }
        const rHex = sigHex.slice (0, 64);
        const sHex = sigHex.slice (64, 128);
        const vHex = sigHex.slice (128, 130);
        const vLower = vHex.toLowerCase ();
        const vValues: Dict = {
            '00': 27,
            '01': 28,
            '1b': 27,
            '1c': 28,
        };
        const v = this.safeInteger (vValues, vLower);
        if (v === undefined) {
            throw new BadRequest (this.id + ' parseEthSignature() got an invalid recovery id ' + vHex);
        }
        return {
            'r': '0x' + rHex,
            's': '0x' + sHex,
            'v': v,
        };
    }

    async l1ActionSignature (action: Dict, nonce: int, vaultAddress: Str = undefined, expiresAfter: Int = undefined): Promise<Dict> {
        const typedData = this.l1ActionTypedData (action, nonce, vaultAddress, expiresAfter);
        const signature = await this.signTypedData (typedData);
        return signature;
    }

    async userSignedActionSignature (messageTypes: Dict, message: Dict): Promise<Dict> {
        const typedData = this.userSignedActionTypedData (messageTypes, message);
        const signature = await this.signTypedData (typedData);
        return signature;
    }

    async signL1Request (request: Dict): Promise<Dict> {
        const vaultAddress = this.safeString (request, 'vaultAddress');
        const expiresAfter = this.safeInteger (request, 'expiresAfter');
        const signature = await this.l1ActionSignature (request['action'], request['nonce'], vaultAddress, expiresAfter);
        const signedRequest = this.attachL1Signature (request, signature);
        return signedRequest;
    }

    signL1RequestWithPrivateKey (request: Dict): Dict {
        const vaultAddress = this.safeString (request, 'vaultAddress');
        const expiresAfter = this.safeInteger (request, 'expiresAfter');
        const signature = this.signL1Action (request['action'], request['nonce'], vaultAddress, expiresAfter);
        return this.attachL1Signature (request, signature);
    }

    attachL1Signature (request: Dict, signature: Dict): Dict {
        const vaultAddress = this.safeString (request, 'vaultAddress');
        const expiresAfter = this.safeInteger (request, 'expiresAfter');
        const signedRequest = this.extend (this.omit (request, [ 'expiresAfter', 'vaultAddress' ]), { 'signature': signature });
        if (expiresAfter !== undefined) {
            signedRequest['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            signedRequest['vaultAddress'] = vaultAddress;
        }
        return signedRequest;
    }

    signL1Action (action: Dict, nonce: int, vaultAdress: Str = undefined, expiresAfter: Int = undefined): Dict {
        const typedData = this.l1ActionTypedData (action, nonce, vaultAdress, expiresAfter);
        return this.signTypedDataWithPrivateKey (typedData);
    }

    signUserSignedAction (messageTypes: Dict, message: Dict): Dict {
        const typedData = this.userSignedActionTypedData (messageTypes, message);
        return this.signTypedDataWithPrivateKey (typedData);
    }

    async buildUsdSendSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:UsdSend': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'destination', 'type': 'string' },
                { 'name': 'amount', 'type': 'string' },
                { 'name': 'time', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async buildUsdClassSendSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:UsdClassTransfer': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'amount', 'type': 'string' },
                { 'name': 'toPerp', 'type': 'bool' },
                { 'name': 'nonce', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async buildSendAssetSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:SendAsset': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'destination', 'type': 'string' },
                { 'name': 'sourceDex', 'type': 'string' },
                { 'name': 'destinationDex', 'type': 'string' },
                { 'name': 'token', 'type': 'string' },
                { 'name': 'amount', 'type': 'string' },
                { 'name': 'fromSubAccount', 'type': 'string' },
                { 'name': 'nonce', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async buildWithdrawSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:Withdraw': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'destination', 'type': 'string' },
                { 'name': 'amount', 'type': 'string' },
                { 'name': 'time', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async buildUserDexAbstractionSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:UserDexAbstraction': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'user', 'type': 'address' },
                { 'name': 'enabled', 'type': 'bool' },
                { 'name': 'nonce', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async buildUserAbstractionSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:UserSetAbstraction': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'user', 'type': 'address' },
                { 'name': 'abstraction', 'type': 'string' },
                { 'name': 'nonce', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async buildApproveBuilderFeeSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:ApproveBuilderFee': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'maxFeeRate', 'type': 'string' },
                { 'name': 'builder', 'type': 'address' },
                { 'name': 'nonce', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    async setRef (alreadySet: boolean = false): Promise<boolean> {
        if (alreadySet) {
            return true;
        }
        const action = {
            'type': 'setReferrer',
            'code': this.safeString (this.options, 'ref', 'CCXT1'),
        };
        const nonce = this.incrementingNonce ();
        const signature = await this.l1ActionSignature (action, nonce);
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': signature,
        };
        let success = false;
        try {
            await this.privatePostExchange (request);
            success = true;
        } catch (e) {
            success = false; // ignore this
        }
        return success;
    }

    async approveBuilderFee (builder: string, maxFeeRate: string): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const isSandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        const hyperliquidChain = (isSandboxMode) ? 'Testnet' : 'Mainnet';
        const payload: Dict = {
            'hyperliquidChain': hyperliquidChain,
            'maxFeeRate': maxFeeRate,
            'builder': builder,
            'nonce': nonce,
        };
        const sig = await this.buildApproveBuilderFeeSig (payload);
        const action = {
            'hyperliquidChain': payload['hyperliquidChain'],
            'signatureChainId': this.signatureChainIdHex (),
            'maxFeeRate': payload['maxFeeRate'],
            'builder': payload['builder'],
            'nonce': nonce,
            'type': 'approveBuilderFee',
        };
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': sig,
            'vaultAddress': undefined,
        };
        //
        // {
        //     "status": "ok",
        //     "response": {
        //         "type": "default"
        //     }
        // }
        //
        return await this.privatePostExchange (request);
    }

    async initializeClient (): Promise<boolean> {
        try {
            // each call settles before the next: they write this.options, which a parallel Promise.all would race on in Go
            const refSet = this.safeBool (this.options, 'refSet', false);
            this.options['refSet'] = true;
            const feeApproved = await this.handleBuilderFeeApproval ();
            if (feeApproved) {
                this.options['approvedBuilderFee'] = true;
            } else {
                this.options['builderFee'] = false; // disable builder fee if an error occurs
            }
            await this.setRef (refSet);
            await Promise.all ([ this.isUnifiedEnabled ('fetchBalance', undefined, false, {}) ]); // for now only fetchBalance requires the unified knowledge, but we can extend this to other methods as needed
        } catch (e) {
            return false;
        }
        return true;
    }

    async handleBuilderFeeApproval (): Promise<boolean> {
        const buildFee = this.safeBool (this.options, 'builderFee', true);
        const approvedBuilderFee = this.safeBool (this.options, 'approvedBuilderFee', false);
        if (approvedBuilderFee) {
            return true; // skip if builder fee is already approved
        }
        try {
            const builder = this.safeString (this.options, 'builder', '0x6530512A6c89C7cfCEbC3BA7fcD9aDa5f30827a6');
            // when the user disables the builder fee (builderFee = false) we still approve and attach the builder,
            // but with a 0% fee rate, so orders remain attributed to the builder for statistics purposes only and the user is not charged
            let maxFeeRate = this.safeString (this.options, 'feeRate', '0.01%');
            if (!buildFee) {
                maxFeeRate = '0%';
            }
            await this.approveBuilderFee (builder, maxFeeRate);
        } catch (e) {
            return false;
        }
        return true;
    }

    /**
     * @method
     * @name hyperliquid#isUnifiedEnabled
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-a-users-abstraction-state
     * @description returns enableUnifiedMargin so the user can check if unified account is enabled
     * @param {string} method the method for which we want to check if unified margin is enabled, this is used to check options for specific methods (e.g. fetchBalance can have a specific option to enable unified margin)
     * @param {string} [address] the wallet address to query; defaults to the configured walletAddress
     * @param {boolean} [shouldRefresh] force a fresh request instead of returning the cached value
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {bool} enableUnifiedMargin
     */
    async isUnifiedEnabled (method: string, address: Str = undefined, shouldRefresh: boolean = false, params: Dict = {}): Promise<[Bool, Dict]> {
        let publicAddress: Str = undefined;
        let paramsPublicAddress: Dict = {};
        if (address === undefined) {
            [ publicAddress, paramsPublicAddress ] = this.handlePublicAddress ('isUnifiedEnabled', params);
        }
        const userAddress: Str = (address !== undefined) ? address : publicAddress;
        const paramsAddress: Dict = (address !== undefined) ? params : paramsPublicAddress;
        const [ enableUnifiedMarginOption, paramsEnableUnifiedMargin ] = this.handleOptionBoolAndParams (paramsAddress, method, 'enableUnifiedMargin');
        let enableUnifiedMargin: Bool = enableUnifiedMarginOption;
        if (enableUnifiedMarginOption === undefined || shouldRefresh) {
            const request: Dict = {
                'type': 'userAbstraction',
                'user': userAddress,
            };
            try {
                // the request keys win: a caller's own 'type' or 'user' params (e.g. transfer's
                // type 'swap') must not overwrite the info query, which would silently fail here
                enableUnifiedMargin = this.parseUserAbstraction (await this.publicPostInfo (this.extend (paramsEnableUnifiedMargin, request)), enableUnifiedMarginOption);
            } catch (e) {
                if (e instanceof InvalidProxySettings) {
                    throw e; // rethrow this error since it means the user has a problem with their proxy settings that needs to be fixed
                }
            }
            // don't cache this result if this is a different addresss
            this.options['enableUnifiedMargin'] = enableUnifiedMargin; // cache this for future calls
        }
        return [ enableUnifiedMargin, paramsEnableUnifiedMargin ];
    }

    parseUserAbstraction (response: Dict | List | Str, fallback: Bool): Bool {
        if (typeof response === 'string') {
            return response.replaceAll ('"', '') === 'unifiedAccount';
        }
        return fallback;
    }

    /**
     * @method
     * @name hyperliquid#setUserAbstraction
     * @description set user abstraction mode
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#set-user-abstraction
     * @param {string} abstraction one of the strings ["disabled", "unifiedAccount", "portfolioMargin"],
     * @param {object} [params]
     * @param {string} [params.type] 'userSetAbstraction' or 'agentSetAbstraction' default is 'userSetAbstraction'
     * @returns dictionary response from the exchange
     */
    async setUserAbstraction (abstraction: string, params: Dict = {}): Promise<Dict> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('setUserAbstraction', params);
        const nonce = this.incrementingNonce ();
        const isSandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        const type = this.safeString (paramsPublicAddress, 'type', 'userSetAbstraction');
        const hyperliquidChain = (isSandboxMode) ? 'Testnet' : 'Mainnet';
        const payload: Dict = {
            'hyperliquidChain': hyperliquidChain,
            'user': userAddress,
            'abstraction': abstraction,
            'nonce': nonce,
        };
        const sig = await this.buildUserAbstractionSig (payload);
        const action = {
            'hyperliquidChain': payload['hyperliquidChain'],
            'signatureChainId': this.signatureChainIdHex (),
            'abstraction': payload['abstraction'],
            'user': payload['user'],
            'nonce': nonce,
            'type': type,
        };
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': sig,
            'vaultAddress': undefined,
        };
        //
        // {
        //     "status": "ok",
        //     "response": {
        //         "type": "default"
        //     }
        // }
        //
        return await this.privatePostExchange (request);
    }

    /**
     * @method
     * @name hyperliquid#enableUserDexAbstraction
     * @description If set, actions on HIP-3 perps will automatically transfer collateral from validator-operated USDC perps balance for HIP-3 DEXs where USDC is the collateral token, and spot otherwise
     * @param {boolean} enabled whether to enable user dex abstraction
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.type] 'userDexAbstraction' or 'agentEnableDexAbstraction' default is 'userDexAbstraction'
     * @returns dictionary response from the exchange
     */
    async enableUserDexAbstraction (enabled: boolean, params: Dict = {}): Promise<Dict> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('enableUserDexAbstraction', params);
        const nonce = this.incrementingNonce ();
        const isSandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        const type = this.safeString (paramsPublicAddress, 'type', 'userDexAbstraction');
        const hyperliquidChain = (isSandboxMode) ? 'Testnet' : 'Mainnet';
        const payload: Dict = {
            'hyperliquidChain': hyperliquidChain,
            'user': userAddress,
            'enabled': enabled,
            'nonce': nonce,
        };
        const sig = await this.buildUserDexAbstractionSig (payload);
        const action = {
            'hyperliquidChain': payload['hyperliquidChain'],
            'signatureChainId': this.signatureChainIdHex (),
            'enabled': payload['enabled'],
            'user': payload['user'],
            'nonce': nonce,
            'type': type,
        };
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': sig,
            'vaultAddress': undefined,
        };
        //
        // {
        //     "status": "ok",
        //     "response": {
        //         "type": "default"
        //     }
        // }
        //
        return await this.privatePostExchange (request);
    }

    /**
     * @method
     * @name hyperliquid#setAgentAbstraction
     * @description set agent abstraction mode
     * @param {string} abstraction one of the strings ["i", "u", "p"] where "i" is "disabled", "u" is "unifiedAccount", and "p" is "portfolioMargin"
     * @param {object} [params]
     * @returns dictionary response from the exchange
     */
    async setAgentAbstraction (abstraction: string, params: Dict = {}): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
        };
        const action: Dict = {
            'type': 'agentSetAbstraction',
            'abstraction': abstraction,
        };
        const signature = await this.l1ActionSignature (action, nonce);
        request['action'] = action;
        request['signature'] = signature;
        const response = await this.privatePostExchange (this.extend (request, params));
        return response;
    }

    /**
     * @method
     * @name hyperliquid#createOrder
     * @description create a trade order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#place-an-order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/priority-fees
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, also required for market orders, which are sent with a limit price derived from it
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'Gtc', 'Ioc', 'Alo'
     * @param {bool} [params.postOnly] true or false whether the order is post-only
     * @param {bool} [params.reduceOnly] true or false whether the order is reduce-only
     * @param {float} [params.triggerPrice] The price at which a trigger order is triggered at
     * @param {string} [params.clientOrderId] client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.slippage] the slippage for market order
     * @param {string} [params.vaultAddress] the vault address for order
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {int} [params.priorityFee] the order priority fee rate in units of 1e-8 (10000 = 1 bp), only for IOC orders (market orders included) or post-only orders that are not reduce-only, paid in HYPE from the undelegated staking balance
     * @param {float} [params.trailingPercent] *swap only* the percent to trail away from the best mark price, the order is sent as a native trailing stop that executes as a market order
     * @param {float} [params.trailingAmount] *swap only* the quote amount to trail away from the best mark price, the order is sent as a native trailing stop that executes as a market order
     * @param {float} [params.trailingTriggerPrice] *swap only* the mark price at which a trailing order starts tracking, tracking starts immediately if omitted
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const isTrailing = this.safeString2 (params, 'trailingPercent', 'trailingAmount') !== undefined;
        if (isTrailing) {
            await this.initializeClient ();
            const trailingMarket = this.market (symbol);
            const unsignedRequest = this.trailingStopActionRequest (symbol, side, amount, params);
            const trailingRequest = await this.signL1Request (unsignedRequest);
            const trailingResponse = await this.privatePostExchange (trailingRequest);
            //
            //     {
            //         "status": "ok",
            //         "response": {
            //             "type": "trailingStop",
            //             "data": {
            //                 "oid": 77738308
            //             }
            //         }
            //     }
            //
            const trailingResponseObj = this.safeDict (trailingResponse, 'response', {});
            const trailingData = this.safeDict (trailingResponseObj, 'data', {});
            return this.parseOrder (this.extend (trailingData, { 'status': 'open' }), trailingMarket);
        }
        const [ order, globalParams ] = this.parseCreateEditOrderArgs (undefined, symbol, type, side, amount, price, params);
        const orders = await this.createOrders ([ order as OrderRequest ], globalParams);
        const created = this.safeDict (orders, 0);
        return created as Order;
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#createTrailingStopRequest
     * @description builds the signed request of a native trailing stop order, which executes as a market order once the mark price retraces from its best level, used by createOrder when trailingPercent or trailingAmount is set
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#place-a-trailing-stop-order
     * @param {string} symbol unified symbol of the swap market to create an order in
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.trailingPercent] the percent to trail away from the best mark price
     * @param {float} [params.trailingAmount] the quote amount to trail away from the best mark price
     * @param {float} [params.trailingTriggerPrice] the mark price at which the order starts tracking, tracking starts immediately if omitted
     * @param {bool} [params.reduceOnly] true or false whether the order is reduce-only
     * @param {string} [params.vaultAddress] the vault address for order
     * @returns {object} the request to be sent to the exchange endpoint
     */
    createTrailingStopRequest (symbol: string, side: OrderSide, amount: number, params: Dict = {}): Dict {
        const request = this.trailingStopActionRequest (symbol, side, amount, params);
        return this.signL1RequestWithPrivateKey (request);
    }

    trailingStopActionRequest (symbol: string, side: OrderSide, amount: number, params: Dict = {}): Dict {
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new NotSupported (this.id + ' createOrder() supports trailing orders for swap markets only');
        }
        const trailingPercent = this.safeString (params, 'trailingPercent');
        const trailingAmount = this.safeString (params, 'trailingAmount');
        const trailingTriggerPrice = this.safeString (params, 'trailingTriggerPrice');
        const retracement: Dict = {};
        if (trailingPercent !== undefined) {
            retracement['pct'] = trailingPercent + '%';
        } else {
            retracement['px'] = this.priceToPrecision (symbol, trailingAmount);
        }
        const [ vaultAddressOption, paramsVault ] = this.handleOptionStringAndParams (params, 'createOrder', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const nonce = this.incrementingNonce ();
        // the action is hashed and signed, so the order of the keys must match the exchange's
        const action: Dict = {
            'type': 'trailingStop',
            'asset': this.parseToInt (market['baseId']),
            'isBuy': (side.toUpperCase () === 'BUY'),
            'sz': this.amountToPrecision (symbol, amount),
            'reduceOnly': this.safeBool (paramsVault, 'reduceOnly', false),
            'retracement': retracement,
            'activationPx': null,
        };
        if (trailingTriggerPrice !== undefined) {
            action['activationPx'] = this.priceToPrecision (symbol, trailingTriggerPrice);
        }
        const expiresAfter = this.safeInteger (paramsVault, 'expiresAfter');
        const request: Dict = {
            'action': action,
            'nonce': nonce,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        return request;
    }

    /**
     * @method
     * @name hyperliquid#createTwapOrder
     * @description create a trade order that is executed as a TWAP order over a specified duration.
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {int} duration the duration of the TWAP order in milliseconds
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {bool} [params.randomize] whether to randomize the time intervals of the TWAP order slices (default is false, meaning equal intervals)
     * @param {bool} [params.reduceOnly] true or false whether the order is reduce-only
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @param {string} [params.vaultAddress] the vault address for order
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createTwapOrder (symbol: string, side: OrderSide, amount: number, duration: number, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.initializeClient ();
        const market = this.market (symbol);
        const nonce = this.incrementingNonce ();
        const isBuy = (side.toUpperCase () === 'BUY');
        const randomize = this.safeBool (params, 'randomize', false);
        const paramsOmitted: Dict = this.omit (params, 'randomize');
        const [ vaultAddressOption, paramsVault ] = this.handleOptionStringAndParams (paramsOmitted, 'createOrder', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const durationMins = Math.floor (this.parseToInt (duration) / 1000 / 60); // convert from ms to minutes
        const orderObj: Dict = {
            'a': this.parseToInt (market['baseId']),
            'b': isBuy,
            's': this.amountToPrecision (symbol, amount),
            'r': this.safeBool (paramsVault, 'reduceOnly', false),
            'm': durationMins,
            't': randomize,
        };
        const orderAction: Dict = {
            'type': 'twapOrder',
            'twap': orderObj,
        };
        const expiresAfter = this.safeInteger (paramsVault, 'expiresAfter');
        const signature = await this.l1ActionSignature (orderAction, nonce, vaultAddress, expiresAfter);
        const request: Dict = {
            'action': orderAction,
            'nonce': nonce,
            'signature': signature,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        // {
        //     "status":"ok",
        //     "response":{
        //         "type":"twapOrder",
        //         "data":{
        //             "status": {
        //                 "running":{
        //                 "twapId":77738308
        //                 }
        //             }
        //         }
        //     }
        // }
        const responseObj = this.safeDict (response, 'response', {});
        const data = this.safeDict (responseObj, 'data', {});
        const status = this.safeDict (data, 'status', {});
        const running = this.safeDict (status, 'running', {});
        const orderId = this.safeString (running, 'twapId');
        return this.parseOrder ({ 'status': 'running', 'oid': orderId }, market);
    }

    /**
     * @method
     * @name hyperliquid#createOrders
     * @description create a list of trade orders
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#place-an-order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/priority-fees
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.priorityFee] the order priority fee rate in units of 1e-8 (10000 = 1 bp) applied to the whole request, only when every order is IOC (market orders included) or every order is post-only and not reduce-only, paid in HYPE from the undelegated staking balance
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.initializeClient ();
        const unsignedRequest = this.ordersActionRequest (orders, params);
        const request = await this.signL1Request (unsignedRequest);
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         "status": "ok",
        //         "response": {
        //             "type": "order",
        //             "data": {
        //                 "statuses": [
        //                     {
        //                         "resting": {
        //                             "oid": 5063830287
        //                         }
        //                     }
        //                 ]
        //             }
        //         }
        //     }
        //
        const responseObj = this.safeDict (response, 'response', {});
        const data = this.safeDict (responseObj, 'data', {});
        const statuses = this.safeList (data, 'statuses', []);
        const ordersToBeParsed: List = [];
        for (let i = 0; i < statuses.length; i++) {
            const order = statuses[i];
            if (this.safeString (statuses, i) === 'waitingForTrigger') {
                ordersToBeParsed.push ({ 'status': order }); // tp/sl orders can return a string like "waitingForTrigger",
            } else {
                ordersToBeParsed.push (order);
            }
        }
        return this.parseOrders (ordersToBeParsed);
    }

    createOrderRequest (symbol: Str, type: Str, side: Str, amount: Str, price: Str = undefined, params: Dict = {}): Dict {
        if (type === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a type argument');
        }
        if (side === undefined) {
            throw new ArgumentsRequired (this.id + ' requires a side argument');
        }
        const market = this.market (symbol);
        const typeValue: Str = type.toUpperCase ();
        const sideValue: Str = side.toUpperCase ();
        const isMarket = (typeValue === 'MARKET');
        const isBuy = (sideValue === 'BUY');
        const clientOrderId = this.safeString2 (params, 'clientOrderId', 'client_id');
        const slippage = this.safeString (params, 'slippage');
        let defaultTimeInForce: Str = 'gtc';
        if (isMarket) {
            defaultTimeInForce = 'ioc';
        }
        const postOnly = this.safeBool (params, 'postOnly', false);
        if (postOnly) {
            defaultTimeInForce = 'alo';
        }
        let timeInForceLower = this.safeStringLower (params, 'timeInForce', defaultTimeInForce);
        if (timeInForceLower === 'po') {
            timeInForceLower = 'alo'; // the unified post-only time in force is called Alo on hyperliquid
        }
        const timeInForce: string = this.capitalize (timeInForceLower);
        let triggerPrice = this.safeString2 (params, 'triggerPrice', 'stopPrice');
        const stopLossPrice = this.safeString (params, 'stopLossPrice', triggerPrice);
        const takeProfitPrice = this.safeString (params, 'takeProfitPrice');
        const isTrigger = ((stopLossPrice !== undefined) || (takeProfitPrice !== undefined));
        let px: Str = undefined;
        if (isMarket) {
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + '  market orders require price to calculate the max slippage price. Default slippage can be set in options (default is 5%).');
            }
            px = (isBuy) ? Precise.stringMul (price, Precise.stringAdd ('1', slippage)) : Precise.stringMul (price, Precise.stringSub ('1', slippage));
            px = this.priceToPrecision (symbol, px); // round after adding slippage
        } else {
            px = this.priceToPrecision (symbol, price);
        }
        const sz: Str = this.amountToPrecision (symbol, amount);
        const reduceOnly = this.safeBool (params, 'reduceOnly', false);
        const orderType: Dict = {};
        if (isTrigger) {
            let isTp = false;
            if (takeProfitPrice !== undefined) {
                triggerPrice = this.priceToPrecision (symbol, takeProfitPrice);
                isTp = true;
            } else {
                triggerPrice = this.priceToPrecision (symbol, stopLossPrice);
            }
            let tpSlType: Str = 'sl';
            if (isTp) {
                tpSlType = 'tp';
            }
            orderType['trigger'] = {
                'isMarket': isMarket,
                'triggerPx': triggerPrice,
                'tpsl': tpSlType,
            };
        } else {
            orderType['limit'] = {
                'tif': timeInForce,
            };
        }
        const orderObj: Dict = {
            'a': this.parseToInt (market['baseId']),
            'b': isBuy,
            'p': px,
            's': sz,
            'r': reduceOnly,
            't': orderType,
            // 'c': clientOrderId,
        };
        if (clientOrderId !== undefined) {
            orderObj['c'] = clientOrderId;
        }
        return orderObj;
    }

    ordersActionRequest (orders: List, params: Dict = {}): Dict {
        /**
         * @method
         * @name hyperliquid#ordersActionRequest
         * @description build the unsigned request payload for creating a list of trade orders
         * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#place-an-order
         * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        this.checkRequiredCredentials ();
        let defaultSlippage = this.safeString (this.options, 'defaultSlippage');
        defaultSlippage = this.safeString (params, 'slippage', defaultSlippage);
        let hasClientOrderId = false;
        const ordersLength = orders.length;
        for (let i = 0; i < ordersLength; i++) {
            const rawOrder = this.safeDict (orders, i);
            const orderParams = this.safeDict (rawOrder, 'params', {});
            const clientOrderId = this.safeString2 (orderParams, 'clientOrderId', 'client_id');
            if (clientOrderId !== undefined) {
                hasClientOrderId = true;
            }
        }
        if (hasClientOrderId) {
            for (let i = 0; i < ordersLength; i++) {
                const rawOrder = this.safeDict (orders, i);
                const orderParams = this.safeDict (rawOrder, 'params', {});
                const clientOrderId = this.safeString2 (orderParams, 'clientOrderId', 'client_id');
                if (clientOrderId === undefined) {
                    throw new ArgumentsRequired (this.id + ' createOrders() all orders must have clientOrderId if at least one has a clientOrderId');
                }
            }
        }
        let params2: Dict = this.omit (params, [ 'slippage', 'clientOrderId', 'client_id', 'slippage', 'triggerPrice', 'stopPrice', 'stopLossPrice', 'takeProfitPrice', 'timeInForce', 'priorityFee' ]);
        const nonce = this.incrementingNonce ();
        const orderReq: List = [];
        let grouping = 'na';
        let priorityFee = this.safeInteger (params, 'priorityFee');
        for (let i = 0; i < ordersLength; i++) {
            const rawOrder = this.safeDict (orders, i);
            const marketId = this.safeString (rawOrder, 'symbol');
            const market = this.market (marketId);
            const symbol: string = market['symbol'];
            const type = this.safeStringUpper (rawOrder, 'type');
            const side = this.safeStringUpper (rawOrder, 'side');
            let amount = this.safeString (rawOrder, 'amount');
            const price = this.safeString (rawOrder, 'price');
            let orderParams: Dict = this.safeDict (rawOrder, 'params', {});
            const orderPriorityFee = this.safeInteger (orderParams, 'priorityFee');
            if (orderPriorityFee !== undefined) {
                if ((priorityFee !== undefined) && (priorityFee !== orderPriorityFee)) {
                    throw new BadRequest (this.id + ' createOrders() all orders must use the same priorityFee, it is applied to the whole request');
                }
                priorityFee = orderPriorityFee;
            }
            const slippage = this.safeString (orderParams, 'slippage', defaultSlippage);
            orderParams = this.extend (orderParams, { 'slippage': slippage });
            const stopLoss = this.safeDict (orderParams, 'stopLoss');
            const takeProfit = this.safeDict (orderParams, 'takeProfit');
            const hasStopLoss = (stopLoss !== undefined);
            const hasTakeProfit = (takeProfit !== undefined);
            orderParams = this.omit (orderParams, [ 'stopLoss', 'takeProfit' ]);
            const mainOrderObj: Dict = this.createOrderRequest (symbol, type, side, amount, price, orderParams);
            if (hasStopLoss || hasTakeProfit) {
                // grouping opposed orders for sl/tp
                const stopLossOrderTriggerPrice = this.safeString2 (stopLoss, 'triggerPrice', 'stopPrice');
                let stopLossOrderType = this.safeString (stopLoss, 'type', 'limit');
                const stopLossOrderLimitPrice = this.safeString2 (stopLoss, 'price', 'stopLossPrice', stopLossOrderTriggerPrice);
                const takeProfitOrderTriggerPrice = this.safeString2 (takeProfit, 'triggerPrice', 'stopPrice');
                let takeProfitOrderType = this.safeString (takeProfit, 'type', 'limit');
                const takeProfitOrderLimitPrice = this.safeString2 (takeProfit, 'price', 'takeProfitPrice', takeProfitOrderTriggerPrice);
                grouping = this.safeString (orderParams, 'grouping', 'normalTpsl');
                if (grouping === 'positionTpsl') {
                    amount = '0';
                    stopLossOrderType = 'market';
                    takeProfitOrderType = 'market';
                } else if (grouping === 'normalTpsl') {
                    orderReq.push (mainOrderObj);
                } else {
                    throw new NotSupported (this.id + ' only support grouping normalTpsl and positionTpsl.');
                }
                orderParams = this.omit (orderParams, [ 'stopLoss', 'takeProfit', 'grouping' ]);
                let triggerOrderSide = '';
                if (side === 'BUY') {
                    triggerOrderSide = 'sell';
                } else {
                    triggerOrderSide = 'buy';
                }
                if (hasTakeProfit) {
                    const orderObj: Dict = this.createOrderRequest (symbol, takeProfitOrderType, triggerOrderSide, amount, takeProfitOrderLimitPrice, this.extend (orderParams, {
                        'takeProfitPrice': takeProfitOrderTriggerPrice,
                        'reduceOnly': true,
                    }));
                    orderReq.push (orderObj);
                }
                if (hasStopLoss) {
                    const orderObj: Dict = this.createOrderRequest (symbol, stopLossOrderType, triggerOrderSide, amount, stopLossOrderLimitPrice, this.extend (orderParams, {
                        'stopLossPrice': stopLossOrderTriggerPrice,
                        'reduceOnly': true,
                    }));
                    orderReq.push (orderObj);
                }
            } else {
                orderReq.push (mainOrderObj);
            }
        }
        const [ vaultAddressOption ] = this.handleOptionStringAndParams (params2, 'createOrder', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const orderAction: Dict = {
            'type': 'order',
            'orders': orderReq,
        };
        if (priorityFee !== undefined) {
            // the priority fee replaces the grouping, so it can't be combined with attached stopLoss/takeProfit orders
            if (grouping !== 'na') {
                throw new NotSupported (this.id + ' createOrders() priorityFee can not be combined with attached stopLoss / takeProfit orders');
            }
            let allIoc = true;
            let allPostOnly = true;
            for (let i = 0; i < orderReq.length; i++) {
                const builtOrder = this.safeDict (orderReq, i, {});
                const builtOrderType = this.safeDict (builtOrder, 't', {});
                const builtOrderLimit = this.safeDict (builtOrderType, 'limit', {});
                const builtOrderTif = this.safeString (builtOrderLimit, 'tif');
                if (builtOrderTif !== 'Ioc') {
                    allIoc = false;
                }
                if ((builtOrderTif !== 'Alo') || this.safeBool (builtOrder, 'r', false)) {
                    allPostOnly = false;
                }
            }
            if (!allIoc && !allPostOnly) {
                throw new InvalidOrder (this.id + ' createOrders() priorityFee requires every order to be IOC (market orders included) or every order to be post-only and not reduce-only');
            }
            orderAction['grouping'] = { 'p': priorityFee };
        } else {
            orderAction['grouping'] = grouping;
        }
        if (this.safeBool (this.options, 'approvedBuilderFee', false)) {
            const builder = '0x6530512A6c89C7cfCEbC3BA7fcD9aDa5f30827a6';
            const wallet = this.safeStringLower (this.options, 'builder', builder.toLowerCase ());
            // when builderFee is disabled the builder is still attached but with a 0% fee (f = 0), for statistics purposes only
            let feeInt = this.safeInteger (this.options, 'feeInt', 10);
            if (!this.safeBool (this.options, 'builderFee', true)) {
                feeInt = 0;
            }
            orderAction['builder'] = { 'b': wallet, 'f': feeInt };
        }
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        const request: Dict = {
            'action': orderAction,
            'nonce': nonce,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            params2 = this.omit (params2, 'vaultAddress');
            request['vaultAddress'] = vaultAddress;
        }
        return request;
    }

    createOrdersRequest (orders: List, params: Dict = {}): Dict {
        /**
         * @method
         * @name hyperliquid#createOrdersRequest
         * @description build the request payload signed locally with the privateKey, see ordersActionRequest for the unsigned payload
         * @returns {object} the raw request object to be sent to the exchange
         */
        const request = this.ordersActionRequest (orders, params);
        return this.signL1RequestWithPrivateKey (request);
    }

    /**
     * @method
     * @name hyperliquid#cancelOrder
     * @description cancels an open order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s-by-cloid
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.vaultAddress] the vault address for order
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {boolean} [params.twap] whether the order to cancel is a twap order, (default is false)
     * @param {boolean} [params.fast] whether to send the cancel with the fast flag, rejected for trigger orders, prioritized in the mempool in a future network upgrade, (default is false)
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.safeBool (params, 'twap', false)) {
            return await this.cancelTwapOrder (id, symbol, this.omit (params, 'twap'));
        }
        const orders = await this.cancelOrders ([ id ], symbol, params);
        const canceled = this.safeDict (orders, 0);
        return canceled as Order;
    }

    /**
     * @method
     * @name hyperliquid#cancelOrders
     * @description cancel multiple orders
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s-by-cloid
     * @param {string[]} ids order ids
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string|string[]} [params.clientOrderId] client order ids, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.vaultAddress] the vault address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {boolean} [params.fast] whether to send the cancel with the fast flag, rejected for trigger orders, prioritized in the mempool in a future network upgrade, (default is false)
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrders (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        this.checkRequiredCredentials ();
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelOrders() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.initializeClient ();
        const unsignedRequest = this.cancelOrdersRequest (ids, symbol, params, false);
        const request = await this.signL1Request (unsignedRequest);
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         "status":"ok",
        //         "response":{
        //             "type":"cancel",
        //             "data":{
        //                 "statuses":[
        //                     "success"
        //                 ]
        //             }
        //         }
        //     }
        //
        const innerResponse = this.safeDict (response, 'response');
        const data = this.safeDict (innerResponse, 'data');
        const statuses = this.safeList (data, 'statuses', []);
        const orders: List = [];
        for (let i = 0; i < statuses.length; i++) {
            const status = statuses[i];
            orders.push (this.safeOrder ({
                'info': status,
                'status': status,
            }));
        }
        return orders as Order[];
    }

    /**
     * @method
     * @name hyperliquid#cancelTwapOrder
     * @description cancels a running twap order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-a-twap-order
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @param {string} [params.vaultAddress] the vault address for order
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelTwapOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelTwapOrder() requires a symbol argument');
        }
        const market = this.market (symbol);
        const [ vaultAddressOption, paramsUnwrapped ] = this.handleOptionStringAndParams (params, 'cancelTwapOrder', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        let params2 = paramsUnwrapped;
        const action: Dict = {
            'type': 'twapCancel',
            'a': this.parseToInt (market['baseId']),
            't': this.parseToNumeric (id),
        };
        const nonce = this.incrementingNonce ();
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        const signature = await this.l1ActionSignature (action, nonce, vaultAddress, expiresAfter);
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': signature,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            params2 = this.omit (params2, 'vaultAddress');
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        //
        //  {
        //     "status":"ok",
        //     "response":{
        //        "type":"twapCancel",
        //        "data":{
        //           "status": "success"
        //        }
        //     }
        //  }
        //
        const responseObj = this.safeDict (response, 'response', {});
        const data = this.safeDict (responseObj, 'data', {});
        const status = this.safeString (data, 'status');
        return this.parseOrder ({ 'status': status, 'oid': id }, market);
    }

    cancelOrdersRequest (ids: string[], symbol: Str = undefined, params: Dict = {}, signLocally: boolean = true): Dict {
        /**
         * @method
         * @name hyperliquid#cancelOrdersRequest
         * @description build the request payload for cancelling multiple orders
         * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s
         * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s-by-cloid
         * @param {string[]} ids order ids
         * @param {string} symbol unified market symbol
         * @param {object} [params]
         * @param {boolean} [params.fast] whether to send the cancel with the fast flag, rejected for trigger orders, (default is false)
         * @param {boolean} [signLocally] set to false for an unsigned request
         * @returns {object} the raw request object to be sent to the exchange
         */
        const market = this.market (symbol);
        const clientOrderIds: Strings = this.safeStringList (params, [ 'clientOrderId', 'client_id' ]);
        const fast = this.safeBool (params, 'fast', false);
        const params2: Dict = this.omit (params, [ 'clientOrderId', 'client_id', 'fast' ]);
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
            // 'vaultAddress': vaultAddress,
        };
        const cancelReq: List = [];
        const cancelAction: Dict = {
            'type': '',
            'cancels': [],
        };
        const baseId = this.parseToNumeric (market['baseId']);
        if (clientOrderIds !== undefined) {
            cancelAction['type'] = 'cancelByCloid';
            for (let i = 0; i < clientOrderIds.length; i++) {
                cancelReq.push ({
                    'asset': baseId,
                    'cloid': this.safeString (clientOrderIds, i),
                });
            }
        } else {
            cancelAction['type'] = 'cancel';
            for (let i = 0; i < ids.length; i++) {
                const o = this.parseToNumeric (this.safeString (ids, i));
                cancelReq.push ({
                    'a': baseId,
                    'o': o,
                });
            }
        }
        cancelAction['cancels'] = cancelReq;
        if (fast) {
            // "f" must be omitted when false, actions hashed with "f": false are rejected
            cancelAction['f'] = true;
        }
        const [ vaultAddressOption ] = this.handleOptionStringAndParams2 (params2, 'cancelOrders', 'vaultAddress', 'subAccountAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        request['action'] = cancelAction;
        if (signLocally) {
            request['signature'] = this.signL1Action (cancelAction, nonce, vaultAddress, expiresAfter);
        }
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        return request;
    }

    /**
     * @method
     * @name hyperliquid#cancelOrdersForSymbols
     * @description cancel multiple orders for multiple symbols
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#cancel-order-s-by-cloid
     * @param {CancellationRequest[]} orders each order should contain the parameters required by cancelOrder namely id and symbol, example [{"id": "a", "symbol": "BTC/USDT"}, {"id": "b", "symbol": "ETH/USDT"}]
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] the vault address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {boolean} [params.fast] whether to send the cancel with the fast flag, rejected for trigger orders, prioritized in the mempool in a future network upgrade, (default is false)
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} an list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrdersForSymbols (orders: CancellationRequest[], params: Dict = {}): Promise<Order[]> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.initializeClient ();
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
            // 'vaultAddress': vaultAddress,
        };
        const cancelReq: List = [];
        const cancelAction: Dict = {
            'type': '',
            'cancels': [],
        };
        let cancelByCloid = false;
        for (let i = 0; i < orders.length; i++) {
            const order = this.safeDict (orders, i);
            const clientOrderId = this.safeString (order, 'clientOrderId');
            if (clientOrderId !== undefined) {
                cancelByCloid = true;
            }
            const id = this.safeString (order, 'id');
            const symbol = this.safeString (order, 'symbol');
            if (symbol === undefined) {
                throw new ArgumentsRequired (this.id + ' cancelOrdersForSymbols() requires a symbol argument in each order');
            }
            if (id !== undefined && cancelByCloid) {
                throw new BadRequest (this.id + ' cancelOrdersForSymbols() all orders must have either id or clientOrderId');
            }
            const assetKey = cancelByCloid ? 'asset' : 'a';
            const idKey = cancelByCloid ? 'cloid' : 'o';
            const market = this.market (symbol);
            const cancelObj: Dict = {};
            cancelObj[assetKey] = this.parseToNumeric (market['baseId']);
            cancelObj[idKey] = cancelByCloid ? clientOrderId : this.parseToNumeric (id);
            cancelReq.push (cancelObj);
        }
        cancelAction['type'] = cancelByCloid ? 'cancelByCloid' : 'cancel';
        cancelAction['cancels'] = cancelReq;
        const fast = this.safeBool (params, 'fast', false);
        if (fast) {
            // "f" must be omitted when false, actions hashed with "f": false are rejected
            cancelAction['f'] = true;
        }
        const vaultAddressOption = this.handleOptionStringAndParams2 (params, 'cancelOrdersForSymbols', 'vaultAddress', 'subAccountAddress')[0];
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params, 'expiresAfter');
        const signature = await this.l1ActionSignature (cancelAction, nonce, vaultAddress, expiresAfter);
        request['action'] = cancelAction;
        request['signature'] = signature;
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         "status":"ok",
        //         "response":{
        //             "type":"cancel",
        //             "data":{
        //                 "statuses":[
        //                     "success"
        //                 ]
        //             }
        //         }
        //     }
        //
        return [ this.safeOrder ({ 'info': response }) ];
    }

    /**
     * @method
     * @name hyperliquid#cancelAllOrdersAfter
     * @description dead man's switch, cancel all orders after the given timeout
     * @param {number} timeout time in milliseconds, 0 represents cancel the timer
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] the vault address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} the api result
     */
    override async cancelAllOrdersAfter (timeout: Int, params: Dict = {}): Promise<Dict> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.initializeClient ();
        let params2: Dict = this.omit (params, [ 'clientOrderId', 'client_id' ]);
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
            // 'vaultAddress': vaultAddress,
        };
        const cancelAction: Dict = {
            'type': 'scheduleCancel',
            'time': nonce + this.parseToInt (timeout),
        };
        const [ vaultAddressOption ] = this.handleOptionStringAndParams2 (params2, 'cancelAllOrdersAfter', 'vaultAddress', 'subAccountAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        const signature = await this.l1ActionSignature (cancelAction, nonce, vaultAddress, expiresAfter);
        request['action'] = cancelAction;
        request['signature'] = signature;
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            params2 = this.omit (params2, 'vaultAddress');
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         "status":"err",
        //         "response":"Cannot set scheduled cancel time until enough volume traded. Required: $1000000. Traded: $373.47205."
        //     }
        //
        return response;
    }

    modifyActionRequest (orders: List, params: Dict = {}): Dict {
        this.checkRequiredCredentials ();
        let hasClientOrderId = false;
        const ordersLength = orders.length;
        for (let i = 0; i < ordersLength; i++) {
            const rawOrder = this.safeDict (orders, i);
            const orderParams = this.safeDict (rawOrder, 'params', {});
            const clientOrderId = this.safeString2 (orderParams, 'clientOrderId', 'client_id');
            if (clientOrderId !== undefined) {
                hasClientOrderId = true;
            }
        }
        if (hasClientOrderId) {
            for (let i = 0; i < ordersLength; i++) {
                const rawOrder = this.safeDict (orders, i);
                const orderParams = this.safeDict (rawOrder, 'params', {});
                const clientOrderId = this.safeString2 (orderParams, 'clientOrderId', 'client_id');
                if (clientOrderId === undefined) {
                    throw new ArgumentsRequired (this.id + ' editOrders() all orders must have clientOrderId if at least one has a clientOrderId');
                }
            }
        }
        const params2: Dict = this.omit (params, [ 'slippage', 'clientOrderId', 'client_id', 'slippage', 'triggerPrice', 'stopPrice', 'stopLossPrice', 'takeProfitPrice', 'timeInForce' ]);
        const modifies: List = [];
        for (let i = 0; i < ordersLength; i++) {
            const rawOrder = this.safeDict (orders, i);
            const id = this.safeString (rawOrder, 'id');
            const marketId = this.safeString (rawOrder, 'symbol');
            const market = this.market (marketId);
            const symbol: string = market['symbol'];
            const type = this.safeStringUpper (rawOrder, 'type');
            const isMarket = (type === 'MARKET');
            const side = this.safeStringUpper (rawOrder, 'side');
            const isBuy = (side === 'BUY');
            const amount = this.safeString (rawOrder, 'amount');
            const price = this.safeString (rawOrder, 'price');
            let orderParams: Dict = this.safeDict (rawOrder, 'params', {});
            const defaultSlippage = this.safeString (this.options, 'defaultSlippage');
            const slippage = this.safeString (orderParams, 'slippage', defaultSlippage);
            let defaultTimeInForce: Str = 'gtc';
            if (isMarket) {
                defaultTimeInForce = 'ioc';
            }
            const postOnly = this.safeBool (orderParams, 'postOnly', false);
            if (postOnly) {
                defaultTimeInForce = 'alo';
            }
            let timeInForceLower = this.safeStringLower (orderParams, 'timeInForce', defaultTimeInForce);
            if (timeInForceLower === 'po') {
                timeInForceLower = 'alo'; // the unified post-only time in force is called Alo on hyperliquid
            }
            const timeInForce: string = this.capitalize (timeInForceLower);
            const clientOrderId = this.safeString2 (orderParams, 'clientOrderId', 'client_id');
            let triggerPrice = this.safeString2 (orderParams, 'triggerPrice', 'stopPrice');
            const stopLossPrice = this.safeString (orderParams, 'stopLossPrice', triggerPrice);
            const takeProfitPrice = this.safeString (orderParams, 'takeProfitPrice');
            const isTrigger = ((stopLossPrice !== undefined) || (takeProfitPrice !== undefined));
            const reduceOnly = this.safeBool (orderParams, 'reduceOnly', false);
            orderParams = this.omit (orderParams, [ 'slippage', 'timeInForce', 'triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'clientOrderId', 'client_id', 'postOnly', 'reduceOnly' ]);
            let px = this.numberToString (price);
            if (isMarket) {
                px = (isBuy) ? Precise.stringMul (px, Precise.stringAdd ('1', slippage)) : Precise.stringMul (px, Precise.stringSub ('1', slippage));
                px = this.priceToPrecision (symbol, px);
            } else {
                px = this.priceToPrecision (symbol, px);
            }
            const sz: Str = this.amountToPrecision (symbol, amount);
            const orderType: Dict = {};
            if (isTrigger) {
                let isTp = false;
                if (takeProfitPrice !== undefined) {
                    triggerPrice = this.priceToPrecision (symbol, takeProfitPrice);
                    isTp = true;
                } else {
                    triggerPrice = this.priceToPrecision (symbol, stopLossPrice);
                }
                let tpSlType: Str = 'sl';
                if (isTp) {
                    tpSlType = 'tp';
                }
                orderType['trigger'] = {
                    'isMarket': isMarket,
                    'triggerPx': triggerPrice,
                    'tpsl': tpSlType,
                };
            } else {
                orderType['limit'] = {
                    'tif': timeInForce,
                };
            }
            if (triggerPrice === undefined) {
                triggerPrice = '0';
            }
            const orderReq: Dict = {
                'a': this.parseToInt (market['baseId']),
                'b': isBuy,
                'p': px,
                's': sz,
                'r': reduceOnly,
                't': orderType,
                // 'c': clientOrderId,
            };
            if (clientOrderId !== undefined) {
                orderReq['c'] = clientOrderId;
            }
            const modifyReq: Dict = {
                'oid': this.parseToInt (id),
                'order': orderReq,
            };
            modifies.push (modifyReq);
        }
        const nonce = this.incrementingNonce ();
        const modifyAction: Dict = {
            'type': 'batchModify',
            'modifies': modifies,
        };
        const [ vaultAddressOption ] = this.handleOptionStringAndParams (params2, 'editOrder', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        const request: Dict = {
            'action': modifyAction,
            'nonce': nonce,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        return request;
    }

    editOrdersRequest (orders: List, params: Dict = {}): Dict {
        /**
         * @method
         * @name hyperliquid#editOrdersRequest
         * @description build the request payload signed locally with the privateKey, see modifyActionRequest for the unsigned payload
         * @returns {object} the raw request object to be sent to the exchange
         */
        const request = this.modifyActionRequest (orders, params);
        return this.signL1RequestWithPrivateKey (request);
    }

    /**
     * @method
     * @name hyperliquid#editOrder
     * @description edit a trade order
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#modify-multiple-orders
     * @param {string} id cancel order id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] 'Gtc', 'Ioc', 'Alo'
     * @param {bool} [params.postOnly] true or false whether the order is post-only
     * @param {bool} [params.reduceOnly] true or false whether the order is reduce-only
     * @param {float} [params.triggerPrice] The price at which a trigger order is triggered at
     * @param {string} [params.clientOrderId] client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.vaultAddress] the vault address for order
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (id === undefined) {
            throw new ArgumentsRequired (this.id + ' editOrder() requires an id argument');
        }
        const [ order, globalParams ] = this.parseCreateEditOrderArgs (id, symbol, type, side, (amount as number), price, params);
        const orders = await this.editOrders ([ order as OrderRequest ], globalParams);
        const edited = this.safeDict (orders, 0);
        return edited as Order;
    }

    /**
     * @method
     * @name hyperliquid#editOrders
     * @description edit a list of trade orders
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#modify-multiple-orders
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        await this.initializeClient ();
        const unsignedRequest = this.modifyActionRequest (orders, params);
        const request = await this.signL1Request (unsignedRequest);
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         "status": "ok",
        //         "response": {
        //             "type": "order",
        //             "data": {
        //                 "statuses": [
        //                     {
        //                         "resting": {
        //                             "oid": 5063830287
        //                         }
        //                     }
        //                 ]
        //             }
        //         }
        //     }
        // when the order is filled immediately
        //     {
        //         "status":"ok",
        //         "response":{
        //            "type":"order",
        //            "data":{
        //               "statuses":[
        //                  {
        //                     "filled":{
        //                        "totalSz":"0.1",
        //                        "avgPx":"100.84",
        //                        "oid":6195281425
        //                     }
        //                  }
        //               ]
        //            }
        //         }
        //     }
        //
        const responseObject = this.safeDict (response, 'response', {});
        const dataObject = this.safeDict (responseObject, 'data', {});
        const statuses = this.safeList (dataObject, 'statuses', []);
        return this.parseOrders (statuses);
    }

    /**
     * @method
     * @name hyperliquid#createVault
     * @description creates a value
     * @param {string} name The name of the vault
     * @param {string} description The description of the vault
     * @param {number} initialUsd The initialUsd of the vault
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api result
     */
    async createVault (name: string, description: string, initialUsd: int, params: Dict = {}): Promise<Dict> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
        };
        const usd = this.parseToInt (Precise.stringMul (this.numberToString (initialUsd), '1000000'));
        const action: Dict = {
            'type': 'createVault',
            'name': name,
            'description': description,
            'initialUsd': usd,
            'nonce': nonce,
        };
        const signature = await this.l1ActionSignature (action, nonce);
        request['action'] = action;
        request['signature'] = signature;
        const response = await this.privatePostExchange (this.extend (request, params));
        //
        // {
        //     "status": "ok",
        //     "response": {
        //         "type": "createVault",
        //         "data": "0x04fddcbc9ce80219301bd16f18491bedf2a8c2b8"
        //     }
        // }
        //
        return response;
    }

    /**
     * @method
     * @name hyperliquid#fetchFundingRateHistory
     * @description fetches historical funding rate prices
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-historical-funding-rates
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure} to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest funding rate
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    override async fetchFundingRateHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingRateHistory[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        const market = this.market (symbol);
        const request: Dict = {
            'type': 'fundingHistory',
            'coin': this.safeString (market, 'baseName'),
        };
        if (since !== undefined) {
            request['startTime'] = since;
        } else {
            const maxLimit = (limit === undefined) ? 500 : limit;
            request['startTime'] = this.milliseconds () - maxLimit * 60 * 60 * 1000;
        }
        const until = this.safeInteger (params, 'until');
        const paramsOmitted: Dict = this.omit (params, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        }
        const fundingsResponse = await this.publicPostInfo (this.extend (request, paramsOmitted));
        const fundings: Dict[] = this.infoList (fundingsResponse);
        //
        //     [
        //         {
        //             "coin": "ETH",
        //             "fundingRate": "0.0000125",
        //             "premium": "0.00057962",
        //             "time": 1704290400031
        //         }
        //     ]
        //
        const result: List = [];
        for (let i = 0; i < fundings.length; i++) {
            const entry = this.safeDict (fundings, i);
            const timestamp = this.safeInteger (entry, 'time');
            result.push ({
                'info': entry,
                'symbol': this.safeSymbol (undefined, market),
                'fundingRate': this.safeNumber (entry, 'fundingRate'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
            });
        }
        const sorted = this.sortBy (result, 'timestamp');
        return this.filterBySymbolSinceLimit (sorted, symbol, since, limit) as FundingRateHistory[];
    }

    getDexFromHip3Symbol (market: Market): Str {
        const baseName = this.safeString (market, 'baseName', '');
        const part = baseName.split (':');
        const partsLength = part.length;
        if (partsLength > 1) {
            return this.safeString (part, 0);
        }
        return undefined;
    }

    /**
     * @method
     * @name hyperliquid#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-open-orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @param {string} [params.method] 'openOrders' or 'frontendOpenOrders' default is 'frontendOpenOrders'
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.dex] perp dex name. default is null
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchOpenOrders', params);
        const [ method, paramsMethod ] = this.handleOptionStringAndParams (paramsPublicAddress, 'fetchOpenOrders', 'method', 'frontendOpenOrders');
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {
            'type': method,
            'user': userAddress,
        };
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            // check if is hip3 symbol
            const dexName = this.getDexFromHip3Symbol (market);
            if (dexName !== undefined) {
                request['dex'] = dexName;
            }
        }
        const rawOrdersResponse = await this.publicPostInfo (this.extend (request, paramsMethod));
        const rawOrders: Dict[] = this.infoList (rawOrdersResponse);
        //
        //     [
        //         {
        //             "coin": "ETH",
        //             "limitPx": "2000.0",
        //             "oid": 3991946565,
        //             "origSz": "0.1",
        //             "side": "B",
        //             "sz": "0.1",
        //             "timestamp": 1704346468838
        //         }
        //     ]
        //
        const orderWithStatus: List = [];
        for (let i = 0; i < rawOrders.length; i++) {
            const order = this.safeDict (rawOrders, i);
            const extendOrder: Dict = {};
            if (this.safeString (order, 'status') === undefined) {
                extendOrder['ccxtStatus'] = 'open';
            }
            orderWithStatus.push (this.extend (order, extendOrder));
        }
        return this.parseOrders (orderWithStatus, market, since, limit);
    }

    /**
     * @method
     * @name hyperliquid#fetchClosedOrders
     * @description fetch all unfilled currently closed orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const orders = await this.fetchOrders (symbol, undefined, undefined, params); // don't filter here because we don't want to catch open orders
        const closedOrders = this.filterByArray (orders, 'status', [ 'closed' ], false);
        return this.filterBySymbolSinceLimit (closedOrders, symbol, since, limit) as Order[];
    }

    /**
     * @method
     * @name hyperliquid#fetchCanceledOrders
     * @description fetch all canceled orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchCanceledOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const orders = await this.fetchOrders (symbol, undefined, undefined, params); // don't filter here because we don't want to catch open orders
        const closedOrders = this.filterByArray (orders, 'status', [ 'canceled' ], false);
        return this.filterBySymbolSinceLimit (closedOrders, symbol, since, limit) as Order[];
    }

    /**
     * @method
     * @name hyperliquid#fetchCanceledAndClosedOrders
     * @description fetch all closed and canceled orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchCanceledAndClosedOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const orders = await this.fetchOrders (symbol, undefined, undefined, params); // don't filter here because we don't want to catch open orders
        const closedOrders = this.filterByArray (orders, 'status', [ 'canceled', 'closed', 'rejected' ], false);
        return this.filterBySymbolSinceLimit (closedOrders, symbol, since, limit) as Order[];
    }

    /**
     * @method
     * @name hyperliquid#fetchOrders
     * @description fetch all orders
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open orders structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.dex] perp dex name. default is null
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchOrders', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        const request: Dict = {
            'type': 'historicalOrders',
            'user': userAddress,
        };
        if (symbol !== undefined) {
            market = this.market (symbol);
            // check if is hip3 symbol
            const dexName = this.getDexFromHip3Symbol (market);
            if (dexName !== undefined) {
                request['dex'] = dexName;
            }
        }
        const historicalOrdersResponse = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        const historicalOrders: Dict[] = this.infoList (historicalOrdersResponse);
        //
        //     [
        //         {
        //             "order": {
        //                 "coin": "ETH",
        //                 "limitPx": "2000.0",
        //                 "oid": 3991946565,
        //                 "origSz": "0.1",
        //                 "side": "B",
        //                 "sz": "0.1",
        //                 "timestamp": 1704346468838
        //             },
        //             "status": "open",
        //             "statusTimestamp": 1704346468838
        //         }
        //     ]
        //
        // Hyperliquid returns the full status history for each order,
        // so a canceled order appears twice: once as 'open' and once as 'canceled'.
        // Deduplicate by oid, keeping the entry with the most recent statusTimestamp.
        const deduplicatedByOid: Dict = {};
        for (let i = 0; i < historicalOrders.length; i++) {
            const rawOrder = historicalOrders[i];
            const entry = this.safeDict (rawOrder, 'order', rawOrder);
            const oid = this.safeString (entry, 'oid');
            if (oid !== undefined) {
                if (!(oid in deduplicatedByOid)) {
                    deduplicatedByOid[oid] = rawOrder;
                } else {
                    const existingTimestamp = this.safeInteger (deduplicatedByOid[oid], 'statusTimestamp');
                    const currentTimestamp = this.safeInteger (rawOrder, 'statusTimestamp');
                    if (currentTimestamp !== undefined && (existingTimestamp === undefined || currentTimestamp > existingTimestamp)) {
                        deduplicatedByOid[oid] = rawOrder;
                    }
                }
            }
        }
        const deduplicated = Object.values (deduplicatedByOid);
        return this.parseOrders (deduplicated, market, since, limit);
    }

    /**
     * @method
     * @name hyperliquid#fetchOrder
     * @description fetches information on an order made by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-order-status-by-oid-or-cloid
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] client order id, (optional 128 bit hex string e.g. 0x1234567890abcdef1234567890abcdef)
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @param {string} [params.subAccountAddress] sub account user address
     * @returns {object} An [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        let userAddress: Str = undefined;
        let params2: NullableDict = undefined;
        [ userAddress, params2 ] = this.handlePublicAddress ('fetchOrder', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const clientOrderId = this.safeString (params2, 'clientOrderId');
        const request: Dict = {
            'type': 'orderStatus',
            // 'oid': isClientOrderId ? id : this.parseToNumeric (id),
            'user': userAddress,
        };
        if (clientOrderId !== undefined) {
            params2 = this.omit (params2, 'clientOrderId');
            request['oid'] = clientOrderId;
        } else {
            const isClientOrderId = id.length >= 34;
            request['oid'] = isClientOrderId ? id : this.parseToNumeric (id);
        }
        const response = await this.publicPostInfo (this.extend (request, params2));
        //
        //     {
        //         "order": {
        //             "order": {
        //                 "children": [],
        //                 "cloid": null,
        //                 "coin": "ETH",
        //                 "isPositionTpsl": false,
        //                 "isTrigger": false,
        //                 "limitPx": "2000.0",
        //                 "oid": "3991946565",
        //                 "orderType": "Limit",
        //                 "origSz": "0.1",
        //                 "reduceOnly": false,
        //                 "side": "B",
        //                 "sz": "0.1",
        //                 "tif": "Gtc",
        //                 "timestamp": "1704346468838",
        //                 "triggerCondition": "N/A",
        //                 "triggerPx": "0.0"
        //             },
        //             "status": "open",
        //             "statusTimestamp": "1704346468838"
        //         },
        //         "status": "order"
        //     }
        //
        return this.parseOrder (this.safeDict (response, 'order', {}), market);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // createOrdersWs error
        //
        //  {error: 'Insufficient margin to place order. asset=159'}
        //
        //  fetchOpenOrders
        //
        //     {
        //         "coin": "ETH",
        //         "limitPx": "2000.0",
        //         "oid": 3991946565,
        //         "origSz": "0.1",
        //         "side": "B",
        //         "sz": "0.1",
        //         "timestamp": 1704346468838
        //     }
        // fetchClosedorders
        //    {
        //        "cloid": null,
        //        "closedPnl": "0.0",
        //        "coin": "SOL",
        //        "crossed": true,
        //        "dir": "Open Long",
        //        "fee": "0.003879",
        //        "hash": "0x4a2647998682b7f07bc5040ab531e1011400f9a51bfa0346a0b41ebe510e8875",
        //        "liquidationMarkPx": null,
        //        "oid": "6463280784",
        //        "px": "110.83",
        //        "side": "B",
        //        "startPosition": "1.64",
        //        "sz": "0.1",
        //        "tid": "232174667018988",
        //        "time": "1709142268394"
        //    }
        //
        //  fetchOrder
        //
        //     {
        //         "order": {
        //             "children": [],
        //             "cloid": null,
        //             "coin": "ETH",
        //             "isPositionTpsl": false,
        //             "isTrigger": false,
        //             "limitPx": "2000.0",
        //             "oid": "3991946565",
        //             "orderType": "Limit",
        //             "origSz": "0.1",
        //             "reduceOnly": false,
        //             "side": "B",
        //             "sz": "0.1",
        //             "tif": "Gtc",
        //             "timestamp": "1704346468838",
        //             "triggerCondition": "N/A",
        //             "triggerPx": "0.0"
        //         },
        //         "status": "open",
        //         "statusTimestamp": "1704346468838"
        //     }
        //
        // createOrder
        //
        //     {
        //         "resting": {
        //             "oid": 5063830287
        //         }
        //     }
        //
        //     {
        //        "filled":{
        //           "totalSz":"0.1",
        //           "avgPx":"100.84",
        //           "oid":6195281425
        //        }
        //     }
        // frontendOrder
        // {
        //     "children": [],
        //     "cloid": null,
        //     "coin": "BLUR",
        //     "isPositionTpsl": false,
        //     "isTrigger": true,
        //     "limitPx": "0.5",
        //     "oid": 8670487141,
        //     "orderType": "Stop Limit",
        //     "origSz": "20.0",
        //     "reduceOnly": false,
        //     "side": "B",
        //     "sz": "20.0",
        //     "tif": null,
        //     "timestamp": 1715523663687,
        //     "triggerCondition": "Price above 0.6",
        //     "triggerPx": "0.6"
        // }
        //
        const error = this.safeString (order, 'error');
        if (error !== undefined) {
            const finalOrder = order; // java req
            return this.safeOrder ({
                'info': finalOrder,
                'status': 'rejected',
            });
        }
        const entry = this.safeDictN (order, [ 'order', 'resting', 'filled' ], order);
        const filled = this.safeDict (order, 'filled', {});
        const coin = this.safeString (entry, 'coin');
        let marketId: Str = undefined;
        if (coin !== undefined) {
            marketId = this.coinToMarketId (coin);
        }
        let marketResolved: Market = undefined;
        if (this.safeString (entry, 'id') === undefined) {
            marketResolved = this.safeMarket (marketId);
        } else {
            marketResolved = this.safeMarket (marketId, market);
        }
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger (entry, 'timestamp');
        const status = this.safeString2 (order, 'status', 'ccxtStatus');
        const orderOmitted: Dict = this.omit (order, [ 'ccxtStatus' ]);
        let side = this.safeString (entry, 'side');
        if (side !== undefined) {
            side = (side === 'A') ? 'sell' : 'buy';
        }
        const totalAmount = this.safeString2 (entry, 'origSz', 'totalSz');
        const remaining = this.safeString (entry, 'sz');
        const tif = this.safeStringUpper (entry, 'tif');
        let postOnly: Bool = undefined;
        if (tif !== undefined) {
            postOnly = (tif === 'ALO');
        }
        const isTrigger = this.safeBool (entry, 'isTrigger', false);
        let triggerPx: Num = undefined;
        if (isTrigger) {
            triggerPx = this.safeNumber (entry, 'triggerPx');
        }
        const orderTypeRaw = this.safeStringLower (entry, 'orderType', '') as string;
        // a trailing stop reports triggerPx "0.0" until it reaches its activation price and starts tracking
        const isTrailing = (orderTypeRaw.indexOf ('trailing') >= 0);
        if (isTrailing && Precise.stringEq (this.safeString (entry, 'triggerPx', '0'), '0')) {
            triggerPx = undefined;
        }
        // standalone stop / take-profit orders carry their trigger in triggerPx - surface it
        // through the unified stopLossPrice / takeProfitPrice fields as well, see #24318
        let stopLossPrice: Num = undefined;
        let takeProfitPrice: Num = undefined;
        if ((triggerPx !== undefined) && !isTrailing) {
            if (orderTypeRaw.indexOf ('stop') >= 0) {
                stopLossPrice = triggerPx;
            } else if (orderTypeRaw.indexOf ('take profit') >= 0) {
                takeProfitPrice = triggerPx;
            }
        }
        return this.safeOrder ({
            'info': orderOmitted,
            'id': this.safeString (entry, 'oid'),
            'clientOrderId': this.safeString (entry, 'cloid'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.safeInteger (orderOmitted, 'statusTimestamp'),
            'symbol': symbol,
            'type': this.parseOrderType (this.safeStringLower (entry, 'orderType')),
            'timeInForce': tif,
            'postOnly': postOnly,
            'reduceOnly': this.safeBool (entry, 'reduceOnly'),
            'side': side,
            'price': this.safeString (entry, 'limitPx'),
            'triggerPrice': triggerPx,
            'stopLossPrice': stopLossPrice,
            'takeProfitPrice': takeProfitPrice,
            'amount': totalAmount,
            'cost': undefined,
            'average': this.safeString (entry, 'avgPx'),
            'filled': this.safeString (filled, 'totalSz', Precise.stringSub (totalAmount, remaining)),
            'remaining': remaining,
            'status': this.parseOrderStatus (status),
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }

    parseOrderStatus (status: Str): Str {
        if (status === undefined) {
            return undefined;
        }
        const statuses: Dict = {
            'triggered': 'open',
            'filled': 'closed',
            'open': 'open',
            'canceled': 'canceled',
            'rejected': 'rejected',
            'marginCanceled': 'canceled',
            'scheduledCancel': 'canceled', // canceled by the scheduled cancel deadline (dead man's switch), see cancelAllOrdersAfter
        };
        if (status.endsWith ('Rejected')) {
            return 'rejected';
        }
        if (status.endsWith ('Canceled')) {
            return 'canceled';
        }
        return this.safeString (statuses, status, status);
    }

    parseOrderType (status: Str): Str {
        const statuses: Dict = {
            'stop limit': 'limit',
            'stop market': 'market',
            'take profit limit': 'limit',
            'take profit market': 'market',
            'trailing stop market': 'market',
        };
        return this.safeString (statuses, status, status);
    }

    /**
     * @method
     * @name hyperliquid#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-fills
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-fills-by-time
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-twap-slice-fills
     * @param {string} symbol unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest trade
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {boolean} [params.twap] set to true to fetch the fills of twap orders instead, the exchange returns the 2000 most recent ones and ignores since and until
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchMyTrades', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const request: Dict = {
            'user': userAddress,
        };
        const twap = this.safeBool (paramsPublicAddress, 'twap', false);
        const until = this.safeInteger (paramsPublicAddress, 'until');
        const paramsOmitted: Dict = this.omit (paramsPublicAddress, [ 'until', 'twap' ]);
        if (twap) {
            request['type'] = 'userTwapSliceFills';
        } else if (since !== undefined) {
            request['type'] = 'userFillsByTime';
            request['startTime'] = since;
        } else {
            request['type'] = 'userFills';
        }
        if ((until !== undefined) && !twap) {
            request['endTime'] = until;
        }
        const myFillsResponse = await this.publicPostInfo (this.extend (request, paramsOmitted));
        const myFills: Dict[] = this.infoList (myFillsResponse);
        //
        //     [
        //         {
        //             "closedPnl": "0.19343",
        //             "coin": "ETH",
        //             "crossed": true,
        //             "dir": "Close Long",
        //             "fee": "0.050062",
        //             "feeToken": "USDC",
        //             "hash": "0x09d77c96791e98b5775a04092584ab010d009445119c71e4005c0d634ea322bc",
        //             "liquidationMarkPx": null,
        //             "oid": 3929354691,
        //             "px": "2381.1",
        //             "side": "A",
        //             "startPosition": "0.0841",
        //             "sz": "0.0841",
        //             "tid": 128423918764978,
        //             "time": 1704262888911
        //         }
        //     ]
        //
        if (twap) {
            //
            //     [
            //         {
            //             "fill": {
            //                 "closedPnl": "0.0",
            //                 "coin": "AVAX",
            //                 "crossed": true,
            //                 "dir": "Open Long",
            //                 "hash": "0x0000000000000000000000000000000000000000000000000000000000000000",
            //                 "oid": 90542681,
            //                 "px": "18.435",
            //                 "side": "B",
            //                 "startPosition": "26.86",
            //                 "sz": "93.53",
            //                 "time": 1681222254710,
            //                 "fee": "0.01",
            //                 "feeToken": "USDC",
            //                 "tid": 118906512037719
            //             },
            //             "twapId": 3156
            //         }
            //     ]
            //
            const twapFills: Dict[] = [];
            for (let i = 0; i < myFills.length; i++) {
                const twapFill = this.safeDict (myFills, i, {});
                const fill = this.safeDict (twapFill, 'fill', {});
                twapFills.push (this.extend (fill, { 'twapId': this.safeString (twapFill, 'twapId') }));
            }
            return this.parseTrades (twapFills, market, since, limit);
        }
        return this.parseTrades (myFills, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //     {
        //         "closedPnl": "0.19343",
        //         "coin": "ETH",
        //         "crossed": true,
        //         "dir": "Close Long",
        //         "fee": "0.050062",
        //         "hash": "0x09d77c96791e98b5775a04092584ab010d009445119c71e4005c0d634ea322bc",
        //         "liquidationMarkPx": null,
        //         "oid": 3929354691,
        //         "px": "2381.1",
        //         "side": "A",
        //         "startPosition": "0.0841",
        //         "sz": "0.0841",
        //         "tid": 128423918764978,
        //         "time": 1704262888911
        //     }
        //
        const timestamp = this.safeInteger (trade, 'time');
        const price = this.safeString (trade, 'px');
        const amount = this.safeString (trade, 'sz');
        const coin = this.safeString (trade, 'coin');
        const marketId = this.coinToMarketId (coin);
        const marketResolved: Market = this.safeMarket (marketId);
        const symbol = this.safeString (marketResolved, 'symbol');
        const id = this.safeString (trade, 'tid');
        let side = this.safeString (trade, 'side');
        if (side !== undefined) {
            side = (side === 'A') ? 'sell' : 'buy';
        }
        let fee = this.safeString (trade, 'fee');
        let takerOrMaker: Str = undefined;
        const crossed = this.safeBool (trade, 'crossed');
        if (crossed !== undefined) {
            takerOrMaker = crossed ? 'taker' : 'maker';
        }
        const builderFee = this.safeString (trade, 'builderFee');
        if (builderFee !== undefined) {
            fee = Precise.stringAdd (fee, builderFee);
        }
        return this.safeTrade ({
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': symbol,
            'id': id,
            'order': this.safeString (trade, 'oid'),
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': {
                'cost': fee,
                'currency': this.safeString (trade, 'feeToken'),
                'rate': undefined,
            },
        }, marketResolved);
    }

    /**
     * @method
     * @name hyperliquid#fetchMyLiquidations
     * @description retrieves the users liquidated positions
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-fills
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-fills-by-time
     * @param {string} [symbol] unified CCXT market symbol
     * @param {int} [since] the earliest time in ms to fetch liquidations for
     * @param {int} [limit] the maximum number of liquidation structures to retrieve
     * @param {object} [params] exchange specific parameters
     * @param {int} [params.until] timestamp in ms of the latest liquidation
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
     */
    override async fetchMyLiquidations (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Liquidation[]> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchMyLiquidations', params);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const request: Dict = {
            'user': userAddress,
        };
        if (since !== undefined) {
            request['type'] = 'userFillsByTime';
            request['startTime'] = since;
        } else {
            request['type'] = 'userFills';
        }
        const until = this.safeInteger (paramsPublicAddress, 'until');
        const paramsOmitted: Dict = this.omit (paramsPublicAddress, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        }
        const infoResponse = await this.publicPostInfo (this.extend (request, paramsOmitted));
        const response: List = this.infoList (infoResponse);
        //
        //     [
        //         {
        //             "coin": "NEAR",
        //             "px": "4.6879",
        //             "sz": "64.8",
        //             "side": "A",
        //             "time": 1790964546856,
        //             "startPosition": "64.8",
        //             "dir": "Close Long",
        //             "closedPnl": "-16.98408",
        //             "hash": "0x2cdf7628db20daf2ea775b69cd99d5b63347faa4776a803907fc052901d0506f",
        //             "oid": 719874965978,
        //             "crossed": true,
        //             "fee": "0.131231",
        //             "tid": 5787071443114480,
        //             "liquidation": {
        //                 "liquidatedUser": "0x5c902b2eb0e1d9eb9a232014824ae6247df0a480",
        //                 "markPx": "4.69112",
        //                 "method": "market"
        //             },
        //             "feeToken": "USDC",
        //             "twapId": null
        //         }
        //     ]
        //
        const fills: Dict[] = [];
        const user = this.safeStringLower (request, 'user');
        for (let i = 0; i < response.length; i++) {
            const fill = this.safeDict (response, i, {});
            const liquidation = this.safeDict (fill, 'liquidation', {});
            // liquidator fills carry the liquidated counterparty here
            if (this.safeStringLower (liquidation, 'liquidatedUser') === user) {
                fills.push (fill);
            }
        }
        return this.parseLiquidations (fills, market, since, limit);
    }

    override parseLiquidation (liquidation: Dict | List, market: Market = undefined): Liquidation {
        //
        // see fetchMyLiquidations
        //
        const timestamp = this.safeInteger (liquidation, 'time');
        const marketId = this.coinToMarketId (this.safeString (liquidation, 'coin'));
        let marketResolved: Market = this.safeMarket (marketId);
        const symbol = this.safeString (marketResolved, 'symbol');
        // swap ids are asset indexes, so the market is looked up by symbol
        if ((symbol !== undefined) && (this.markets !== undefined) && (symbol in this.markets)) {
            marketResolved = this.market (symbol);
        }
        let side = this.safeString (liquidation, 'side');
        if (side !== undefined) {
            side = (side === 'A') ? 'sell' : 'buy';
        }
        const amount = this.safeString (liquidation, 'sz');
        const price = this.safeString (liquidation, 'px');
        return this.safeLiquidation ({
            'info': liquidation,
            'symbol': symbol,
            'contracts': amount,
            'price': price,
            'baseValue': amount,
            'quoteValue': Precise.stringMul (amount, price),
            'side': side,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        }, marketResolved);
    }

    /**
     * @method
     * @name hyperliquid#fetchPosition
     * @description fetch data on an open position
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-users-perpetuals-account-summary
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        const positions = await this.fetchPositions ([ symbol ], params);
        return this.safeDict (positions, 0, {}) as Position;
    }

    getDexFromSymbols (methodName: string, symbols: Strings = undefined): Str {
        if (symbols === undefined) {
            return undefined;
        }
        const symbolsLength = symbols.length;
        if (symbolsLength === 0) {
            return undefined;
        }
        // the first symbol sets the dex (undefined for the main dex); every other symbol must match it,
        // so a mix of main-dex and HIP-3 symbols throws instead of silently dropping one side
        const firstMarket = this.market (symbols[0]);
        const dexName = this.getDexFromHip3Symbol (firstMarket);
        for (let i = 1; i < symbolsLength; i++) {
            const market = this.market (symbols[i]);
            const currentDexName = this.getDexFromHip3Symbol (market);
            if (currentDexName !== dexName) {
                throw new NotSupported (this.id + ' ' + methodName + ' only supports symbols from one DEX at a time for HIP3 markets');
            }
        }
        return dexName;
    }

    /**
     * @method
     * @name hyperliquid#fetchPositions
     * @description fetch all open positions
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-users-perpetuals-account-summary
     * @param {string[]} [symbols] list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.dex] perp dex name, eg: XYZ
     * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchPositions', params);
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const request: Dict = {
            'type': 'clearinghouseState',
            'user': userAddress,
        };
        const dexName = this.getDexFromSymbols ('fetchPositions', symbolsNormalized);
        if (dexName !== undefined) {
            request['dex'] = dexName;
        }
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     {
        //         "assetPositions": [
        //             {
        //                 "position": {
        //                     "coin": "ETH",
        //                     "cumFunding": {
        //                         "allTime": "0.0",
        //                         "sinceChange": "0.0",
        //                         "sinceOpen": "0.0"
        //                     },
        //                     "entryPx": "2213.9",
        //                     "leverage": {
        //                         "rawUsd": "-475.23904",
        //                         "type": "isolated",
        //                         "value": "20"
        //                     },
        //                     "liquidationPx": "2125.00856238",
        //                     "marginUsed": "24.88097",
        //                     "maxLeverage": "50",
        //                     "positionValue": "500.12001",
        //                     "returnOnEquity": "0.0",
        //                     "szi": "0.2259",
        //                     "unrealizedPnl": "0.0"
        //                 },
        //                 "type": "oneWay"
        //             }
        //         ],
        //         "crossMaintenanceMarginUsed": "0.0",
        //         "crossMarginSummary": {
        //             "accountValue": "100.0",
        //             "totalMarginUsed": "0.0",
        //             "totalNtlPos": "0.0",
        //             "totalRawUsd": "100.0"
        //         },
        //         "marginSummary": {
        //             "accountValue": "100.0",
        //             "totalMarginUsed": "0.0",
        //             "totalNtlPos": "0.0",
        //             "totalRawUsd": "100.0"
        //         },
        //         "time": "1704261007014",
        //         "withdrawable": "100.0"
        //     }
        //
        const data: Dict[] = this.safeList (response, 'assetPositions', []);
        const result: List = [];
        for (let i = 0; i < data.length; i++) {
            const parsedPosition = this.parsePosition (this.safeDict (data, i, {}));
            result.push (parsedPosition);
        }
        return this.filterByArrayPositions (result, 'symbol', symbolsNormalized);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         "position": {
        //             "coin": "ETH",
        //             "cumFunding": {
        //                 "allTime": "0.0",
        //                 "sinceChange": "0.0",
        //                 "sinceOpen": "0.0"
        //             },
        //             "entryPx": "2213.9",
        //             "leverage": {
        //                 "rawUsd": "-475.23904",
        //                 "type": "isolated",
        //                 "value": "20"
        //             },
        //             "liquidationPx": "2125.00856238",
        //             "marginUsed": "24.88097",
        //             "maxLeverage": "50",
        //             "positionValue": "500.12001",
        //             "returnOnEquity": "0.0",
        //             "szi": "0.2259",
        //             "unrealizedPnl": "0.0"
        //         },
        //         "type": "oneWay"
        //     }
        //
        const entry = this.safeDict (position, 'position', {});
        const coin = this.safeString (entry, 'coin');
        const marketId = this.coinToMarketId (coin);
        const marketResolved: Market = this.safeMarket (marketId);
        const symbol = this.safeString (marketResolved, 'symbol');
        const leverage = this.safeDict (entry, 'leverage', {});
        const marginMode = this.safeString (leverage, 'type');
        const isIsolated = (marginMode === 'isolated');
        const rawSize = this.safeString (entry, 'szi');
        let size = rawSize;
        let side: Str = undefined;
        if (size !== undefined) {
            side = Precise.stringGt (rawSize, '0') ? 'long' : 'short';
            size = Precise.stringAbs (size);
        }
        const rawUnrealizedPnl = this.safeString (entry, 'unrealizedPnl');
        const marginUsed = this.safeString (entry, 'marginUsed');
        let initialMargin: Str = undefined;
        if (isIsolated) {
            initialMargin = Precise.stringSub (marginUsed, rawUnrealizedPnl);
        } else {
            initialMargin = marginUsed;
        }
        const percentage = Precise.stringMul (Precise.stringDiv (rawUnrealizedPnl, marginUsed), '100');
        const positionValueString = this.safeString (entry, 'positionValue');
        const markPriceString = Precise.stringDiv (positionValueString, size);
        let marginString: Str = undefined;
        if (isIsolated) {
            marginString = initialMargin;
        }
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': symbol,
            'timestamp': undefined,
            'datetime': undefined,
            'isolated': isIsolated,
            'hedged': undefined,
            'side': side,
            'contracts': this.parseNumber (size),
            'contractSize': undefined,
            'entryPrice': this.safeNumber (entry, 'entryPx'),
            'markPrice': this.parseNumber (markPriceString),
            'notional': this.parseNumber (positionValueString),
            'leverage': this.safeNumber (leverage, 'value'),
            'positionMargin': this.parseNumber (marginString),
            'collateral': this.parseNumber (marginUsed),
            'initialMargin': this.parseNumber (initialMargin),
            'maintenanceMargin': undefined,
            'initialMarginPercentage': undefined,
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': this.parseNumber (rawUnrealizedPnl),
            'liquidationPrice': this.safeNumber (entry, 'liquidationPx'),
            'marginMode': marginMode,
            'marginRatio': undefined,
            'percentage': this.parseNumber (percentage),
        });
    }

    /**
     * @method
     * @name hyperliquid#setMarginMode
     * @description set margin mode (symbol)
     * @param {string} marginMode margin mode must be either [isolated, cross]
     * @param {string} symbol unified market symbol of the market the position is held in, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.leverage] the rate of leverage, is required if setting trade mode (symbol)
     * @param {string} [params.vaultAddress] the vault address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} response from the exchange
     */
    override async setMarginMode (marginMode: string, symbol: Str = undefined, params: Dict = {}): Promise<Dict> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' setMarginMode() requires a symbol argument');
        }
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const leverage = this.safeInteger (params, 'leverage');
        if (leverage === undefined) {
            throw new ArgumentsRequired (this.id + ' setMarginMode() requires a leverage parameter');
        }
        const asset = this.parseToInt (market['baseId']);
        const isCross = (marginMode === 'cross');
        const nonce = this.incrementingNonce ();
        const params2: Dict = this.omit (params, [ 'leverage' ]);
        const updateAction: Dict = {
            'type': 'updateLeverage',
            'asset': asset,
            'isCross': isCross,
            'leverage': leverage,
        };
        const [ vaultAddressOption ] = this.handleOptionStringAndParams2 (params2, 'setMarginMode', 'vaultAddress', 'subAccountAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        const signature = await this.l1ActionSignature (updateAction, nonce, vaultAddress, expiresAfter);
        const request: Dict = {
            'action': updateAction,
            'nonce': nonce,
            'signature': signature,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         'response': {
        //             'type': 'default'
        //         },
        //         'status': 'ok'
        //     }
        //
        return response;
    }

    /**
     * @method
     * @name hyperliquid#fetchLeverageTiers
     * @description retrieve information on the maximum leverage, and maintenance margin for trades of varying trade sizes
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-perpetuals-metadata-universe-and-margin-tables
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/trading/margin-tiers
     * @param {string[]} [symbols] list of unified market symbols, all symbols must belong to the same dex for hip3 markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.dex] the hip3 dex to fetch the tiers from, inferred from the symbols when omitted
     * @returns {object} a dictionary of [leverage tiers structures]{@link https://docs.ccxt.com/?id=leverage-tiers-structure}, indexed by market symbols
     */
    override async fetchLeverageTiers (symbols: Strings = undefined, params: Dict = {}): Promise<LeverageTiers> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const request: Dict = {
            'type': 'meta',
        };
        const dexName = this.getDexFromSymbols ('fetchLeverageTiers', symbolsNormalized);
        if (dexName !== undefined) {
            request['dex'] = dexName;
        }
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     {
        //         "universe": [
        //             { "szDecimals": 2, "name": "SOL", "maxLeverage": 20, "marginTableId": 54 },
        //             { "szDecimals": 1, "name": "LTC", "maxLeverage": 10, "marginTableId": 10 }
        //         ],
        //         "marginTables": [
        //             [
        //                 54,
        //                 {
        //                     "description": "tiered 20x (2)",
        //                     "marginTiers": [
        //                         { "lowerBound": "0.0", "maxLeverage": 20 },
        //                         { "lowerBound": "70000000.0", "maxLeverage": 10 }
        //                     ]
        //                 }
        //             ]
        //         ],
        //         "collateralToken": 0
        //     }
        //
        const universe = this.safeList (response, 'universe', []);
        const marginTables = this.safeList (response, 'marginTables', []);
        const tablesById: Dict = {};
        for (let i = 0; i < marginTables.length; i++) {
            const marginTable = this.safeList (marginTables, i, []);
            const tableId = this.safeString (marginTable, 0, '');
            tablesById[tableId] = this.safeDict (marginTable, 1, {});
        }
        let symbolsLength = 0;
        if (symbolsNormalized !== undefined) {
            symbolsLength = symbolsNormalized.length;
        }
        const tiers: Dict = {};
        for (let i = 0; i < universe.length; i++) {
            const asset = this.safeDict (universe, i, {});
            // the coin name resolves to the unified symbol, delisted assets have no market
            const marketId = this.coinToMarketId (this.safeString (asset, 'name'));
            const market = this.safeDict (this.markets, marketId);
            if (market === undefined) {
                continue;
            }
            const symbol = this.safeString (market, 'symbol', '');
            if ((symbolsLength > 0) && !this.inArray (symbol, symbolsNormalized as string[])) {
                continue;
            }
            const assetTable = this.safeDict (tablesById, this.safeString (asset, 'marginTableId'), {});
            let marginTiers = this.safeList (assetTable, 'marginTiers');
            if (marginTiers === undefined) {
                // margin table ids below 50 are not listed, they stand for a single tier at the max leverage of the asset
                marginTiers = [ { 'lowerBound': '0.0', 'maxLeverage': this.safeInteger (asset, 'maxLeverage') } ];
            }
            tiers[symbol] = this.parseMarketLeverageTiers (this.extend (asset, { 'marginTiers': marginTiers }), market as Market);
        }
        return tiers as LeverageTiers;
    }

    override parseMarketLeverageTiers (info: Dict, market: Market = undefined): LeverageTier[] {
        //
        //     {
        //         "szDecimals": 2,
        //         "name": "SOL",
        //         "maxLeverage": 20,
        //         "marginTableId": 54,
        //         "marginTiers": [
        //             { "lowerBound": "0.0", "maxLeverage": 20 },
        //             { "lowerBound": "70000000.0", "maxLeverage": 10 }
        //         ]
        //     }
        //
        const marginTiers = this.safeList (info, 'marginTiers', []);
        const tiers: List = [];
        for (let i = 0; i < marginTiers.length; i++) {
            const tier = this.safeDict (marginTiers, i, {});
            const nextTier = this.safeDict (marginTiers, i + 1, {});
            const maxLeverage = this.safeString (tier, 'maxLeverage');
            // the maintenance margin rate is half of the initial margin rate at the max leverage of the tier
            const maintenanceMarginRate = Precise.stringDiv ('1', Precise.stringMul ('2', maxLeverage));
            tiers.push ({
                'tier': i + 1,
                'symbol': this.safeString (market, 'symbol'),
                'currency': this.safeString (market, 'settle'),
                'minNotional': this.safeNumber (tier, 'lowerBound'),
                'maxNotional': this.safeNumber (nextTier, 'lowerBound'),
                'maintenanceMarginRate': this.parseNumber (maintenanceMarginRate),
                'maxLeverage': this.parseNumber (maxLeverage),
                'info': tier,
            });
        }
        return tiers as LeverageTier[];
    }

    /**
     * @method
     * @name hyperliquid#fetchLeverage
     * @description fetch the set leverage and margin mode for a swap market
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals#retrieve-users-active-asset-data
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object} a [leverage structure]{@link https://docs.ccxt.com/?id=leverage-structure}
     */
    override async fetchLeverage (symbol: string, params: Dict = {}): Promise<Leverage> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        if (!market['swap']) {
            throw new NotSupported (this.id + ' fetchLeverage() supports swap markets only');
        }
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchLeverage', params);
        const request: Dict = {
            'type': 'activeAssetData',
            'user': userAddress,
            'coin': this.safeString (market, 'baseName'),
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     {
        //         "user": "0xa15099a30bbf2e68942d6f4c43d70d04faeab0a0",
        //         "coin": "SOL",
        //         "leverage": {
        //             "type": "cross", // or "isolated", which also carries "rawUsd"
        //             "value": 20
        //         },
        //         "maxTradeSzs": [ "13.63", "13.63" ],
        //         "availableToTrade": [ "48.103059", "48.103059" ],
        //         "markPx": "70.58"
        //     }
        //
        return this.parseLeverage (this.extend ({}, response), market);
    }

    override parseLeverage (leverage: Dict, market: Market = undefined): Leverage {
        const leverageInfo = this.safeDict (leverage, 'leverage', {});
        const leverageValue = this.safeInteger (leverageInfo, 'value');
        const coin = this.safeString (leverage, 'coin');
        let marketId: Str = undefined;
        if (coin !== undefined) {
            marketId = this.coinToMarketId (coin);
        }
        return {
            'info': leverage,
            'symbol': this.safeSymbol (marketId, market),
            'marginMode': this.safeStringLower (leverageInfo, 'type'),
            'longLeverage': leverageValue,
            'shortLeverage': leverageValue,
        } as Leverage;
    }

    /**
     * @method
     * @name hyperliquid#setLeverage
     * @description set the level of leverage for a market
     * @param {float} leverage the rate of leverage
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.marginMode] margin mode must be either [isolated, cross], default is cross
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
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
        const marginMode = this.safeString (params, 'marginMode', 'cross');
        const isCross = (marginMode === 'cross');
        const asset = this.parseToInt (market['baseId']);
        const nonce = this.incrementingNonce ();
        let params2: Dict = this.omit (params, 'marginMode');
        const updateAction: Dict = {
            'type': 'updateLeverage',
            'asset': asset,
            'isCross': isCross,
            'leverage': leverage,
        };
        const [ vaultAddressOption ] = this.handleOptionStringAndParams2 (params2, 'setLeverage', 'vaultAddress', 'subAccountAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        const signature = await this.l1ActionSignature (updateAction, nonce, vaultAddress, expiresAfter);
        const request: Dict = {
            'action': updateAction,
            'nonce': nonce,
            'signature': signature,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            params2 = this.omit (params2, 'vaultAddress');
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         'response': {
        //             'type': 'default'
        //         },
        //         'status': 'ok'
        //     }
        //
        return response;
    }

    /**
     * @method
     * @name hyperliquid#addMargin
     * @description add margin
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#update-isolated-margin
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of margin to add
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] the vault address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=margin-structure}
     */
    override async addMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'add', params);
    }

    /**
     * @method
     * @name hyperliquid#reduceMargin
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#update-isolated-margin
     * @description remove margin from a position
     * @param {string} symbol unified market symbol
     * @param {float} amount the amount of margin to remove
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] the vault address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {int} [params.expiresAfter] timestamp in ms after which the request is rejected by the exchange
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=margin-structure}
     */
    override async reduceMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'reduce', params);
    }

    async modifyMarginHelper (symbol: string, amount: Num, type: string, params: Dict = {}): Promise<MarginModification> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const market = this.market (symbol);
        const asset = this.parseToInt (market['baseId']);
        // amount is USDC margin (6 decimals), not a position size, so the market's size precision does not apply
        const szAbs: int = this.parseToInt (Precise.stringMul (this.numberToString (amount), '1000000'));
        const sz: int = (type === 'reduce') ? -szAbs : szAbs;
        const nonce = this.incrementingNonce ();
        const updateAction: Dict = {
            'type': 'updateIsolatedMargin',
            'asset': asset,
            'isBuy': true,
            'ntli': sz,
        };
        const vaultAddressOption = this.handleOptionStringAndParams2 (params, 'modifyMargin', 'vaultAddress', 'subAccountAddress')[0];
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const expiresAfter = this.safeInteger (params, 'expiresAfter');
        const signature = await this.l1ActionSignature (updateAction, nonce, vaultAddress, expiresAfter);
        const request: Dict = {
            'action': updateAction,
            'nonce': nonce,
            'signature': signature,
            // 'vaultAddress': vaultAddress,
        };
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        const response = await this.privatePostExchange (request);
        //
        //     {
        //         'response': {
        //             'type': 'default'
        //         },
        //         'status': 'ok'
        //     }
        //
        return this.extend (this.parseMarginModification (response, market), {
            'code': this.safeString (response, 'status'),
        });
    }

    override parseMarginModification (data: Dict, market: Market = undefined): MarginModification {
        //
        //    {
        //        'type': 'default'
        //    }
        //
        return {
            'info': data,
            'symbol': this.safeSymbol (undefined, market),
            'type': undefined,
            'marginMode': 'isolated',
            'amount': undefined,
            'total': undefined,
            'code': this.safeString (market, 'settle'),
            'status': undefined,
            'timestamp': undefined,
            'datetime': undefined,
        };
    }

    /**
     * @method
     * @name hyperliquid#transfer
     * @description transfer currency internally between wallets on the same account
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#transfer-from-spot-account-to-perp-account-and-vice-versa
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#transfer-between-sub-accounts
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#send-asset
     * @param {string} code unified currency code
     * @param {float} amount amount to transfer
     * @param {string} fromAccount account to transfer from *spot, swap, main or a sub-account address*
     * @param {string} toAccount account to transfer to *swap, spot, main or a sub-account address*
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] spot <> swap only, moves the balance inside this vault or sub-account instead of the main account
     * @param {string} [params.type] main <> sub-account only, 'spot' moves the spot ledger instead of the perp ledger
     * @param {string} [params.method] main <> sub-account only, 'sendAsset' forces the unified-account route, 'subAccountTransfer' forces the legacy sub-account actions; defaults to sendAsset when the account abstraction is unifiedAccount
     * @param {boolean} [params.enableUnifiedMargin] main <> sub-account only, skips the abstraction lookup and states whether the account is unified
     * @param {string} [params.sourceDex] sendAsset only, perp dex to move from, '' for the default USDC perp dex or 'spot', defaults to 'spot'
     * @param {string} [params.destinationDex] sendAsset only, perp dex to move to, '' for the default USDC perp dex or 'spot', defaults to 'spot'
     * @param {string} [params.user] sendAsset only, the master wallet address, defaults to walletAddress
     * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
     */
    override async transfer (code: string, amount: number, fromAccount: string, toAccount: string, params: Dict = {}): Promise<TransferEntry> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const isSandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        const nonce = this.incrementingNonce ();
        if (this.inArray (fromAccount, [ 'spot', 'swap', 'perp' ])) {
            // handle swap <> spot account transfer
            if (!this.inArray (toAccount, [ 'spot', 'swap', 'perp' ])) {
                throw new NotSupported (this.id + ' transfer() only support spot <> swap transfer');
            }
            let strAmount = this.numberToString (amount);
            const vaultAddressRaw = this.safeString2 (params, 'vaultAddress', 'subAccountAddress');
            const vaultAddressFormatted: Str = this.formatVaultAddress (vaultAddressRaw);
            if (vaultAddressFormatted !== undefined) {
                strAmount = strAmount + ' subaccount:' + vaultAddressFormatted;
            }
            const strAmountFinal = strAmount; // java req
            const toPerp = (toAccount === 'perp') || (toAccount === 'swap');
            const hyperliquidChain = isSandboxMode ? 'Testnet' : 'Mainnet';
            const transferPayload: Dict = {
                'hyperliquidChain': hyperliquidChain,
                'amount': strAmountFinal,
                'toPerp': toPerp,
                'nonce': nonce,
            };
            const transferSig = await this.buildUsdClassSendSig (transferPayload);
            const transferRequest: Dict = {
                'action': {
                    'hyperliquidChain': transferPayload['hyperliquidChain'],
                    'signatureChainId': this.signatureChainIdHex (),
                    'type': 'usdClassTransfer',
                    'amount': strAmountFinal,
                    'toPerp': toPerp,
                    'nonce': nonce,
                },
                'nonce': nonce,
                'signature': transferSig,
            };
            const transferResponse: Dict = await this.privatePostExchange (transferRequest);
            //
            // {'response': {'type': 'default'}, 'status': 'ok'}
            //
            // the sub-account branches below already hand back the unified structure; the
            // spot <> swap branch returned the raw acknowledgement, breaking the shape
            const currency = this.safeCurrency (code);
            return this.parseTransfer (transferResponse, currency);
        }
        // transfer between main account and subaccount
        let isDeposit = false;
        let subAccountAddress: Str = undefined;
        if (fromAccount === 'main') {
            subAccountAddress = toAccount;
            isDeposit = true;
        } else if (toAccount === 'main') {
            subAccountAddress = fromAccount;
        } else {
            throw new NotSupported (this.id + ' transfer() only support main <> subaccount transfer');
        }
        this.checkAddress (subAccountAddress);
        const transferType = this.safeString (params, 'type');
        // subAccountTransfer and subAccountSpotTransfer are rejected with "Action disabled when
        // unified account is active", a unified account has to move balances with sendAsset instead
        const [ transferMethod, paramsMethod ] = this.handleOptionStringAndParams (params, 'transfer', 'method');
        const [ masterAddress, paramsAddress ] = this.handlePublicAddress ('transfer', paramsMethod);
        let query: Dict = paramsAddress;
        let useSendAsset = (transferMethod === 'sendAsset');
        if (transferMethod === undefined) {
            let isUnified: Bool = undefined;
            [ isUnified, query ] = await this.isUnifiedEnabled ('transfer', masterAddress, false, query);
            useSendAsset = (isUnified === true);
        }
        if (useSendAsset) {
            const paramsSendAsset = query;
            const sendAssetCurrency = this.currency (code);
            const sendAssetCurrencyInfo = this.safeDict (sendAssetCurrency, 'info', {});
            const sendAssetToken = this.safeString (sendAssetCurrencyInfo, 'name', '') + ':' + this.safeString (sendAssetCurrencyInfo, 'tokenId', '');
            // '' addresses the default USDC perp dex and 'spot' the spot balance, a unified account
            // keeps every balance in the spot clearinghouse so spot is the default on both sides
            const defaultDex = ((transferType === 'swap') || (transferType === 'perp')) ? '' : 'spot';
            const sourceDex = this.safeString (paramsSendAsset, 'sourceDex', defaultDex);
            const destinationDex = this.safeString (paramsSendAsset, 'destinationDex', defaultDex);
            const hyperliquidChainValue = isSandboxMode ? 'Testnet' : 'Mainnet';
            const sendAssetPayload: Dict = {
                'hyperliquidChain': hyperliquidChainValue,
                'destination': masterAddress,
                'sourceDex': sourceDex,
                'destinationDex': destinationDex,
                'token': sendAssetToken,
                'amount': this.numberToString (amount),
                'fromSubAccount': subAccountAddress,
                'nonce': nonce,
            };
            if (isDeposit) {
                sendAssetPayload['destination'] = subAccountAddress;
                sendAssetPayload['fromSubAccount'] = '';
            }
            const sendAssetSig = await this.buildSendAssetSig (sendAssetPayload);
            const sendAssetRequest: Dict = {
                'action': {
                    'hyperliquidChain': sendAssetPayload['hyperliquidChain'],
                    'signatureChainId': this.signatureChainIdHex (),
                    'type': 'sendAsset',
                    'destination': sendAssetPayload['destination'],
                    'sourceDex': sourceDex,
                    'destinationDex': destinationDex,
                    'token': sendAssetToken,
                    'amount': sendAssetPayload['amount'],
                    'fromSubAccount': sendAssetPayload['fromSubAccount'],
                    'nonce': nonce,
                },
                'nonce': nonce,
                'signature': sendAssetSig,
            };
            const sendAssetResponse = await this.privatePostExchange (sendAssetRequest);
            //
            // {'response': {'type': 'default'}, 'status': 'ok'}
            //
            return this.parseTransfer (sendAssetResponse, sendAssetCurrency);
        }
        // a standard account keeps separate perp and spot ledgers for sub-account transfers: subAccountTransfer
        // moves perp USD, while subAccountSpotTransfer moves spot tokens (USDC included) - pass
        // params['type'] = 'spot' to move spot USDC, see https://github.com/ccxt/ccxt/issues/27029
        const isUsdc = (code.toUpperCase () === 'USDC');
        if (isUsdc && (transferType !== 'spot')) {
            // Transfer USDC with subAccountTransfer
            const usd = this.parseToInt (Precise.stringMul (this.numberToString (amount), '1000000'));
            const action = {
                'type': 'subAccountTransfer',
                'subAccountUser': subAccountAddress,
                'isDeposit': isDeposit,
                'usd': usd,
            };
            const sig = await this.l1ActionSignature (action, nonce);
            const request: Dict = {
                'action': action,
                'nonce': nonce,
                'signature': sig,
            };
            const response = await this.privatePostExchange (request);
            //
            // {'response': {'type': 'default'}, 'status': 'ok'}
            //
            return this.parseTransfer (response, this.safeCurrency (code));
        } else {
            // Transfer spot tokens (including spot USDC) with subAccountSpotTransfer - the api
            // expects the token as "NAME:tokenId", e.g. "USDC:0x6d1e7cde53ba9467b783cb7c530ce054"
            if (code === undefined) {
                throw new ArgumentsRequired (this.id + ' transfer() requires a currency code for spot sub-account transfers');
            }
            const currency = this.currency (code);
            const currencyInfo = this.safeDict (currency, 'info', {});
            const action = {
                'type': 'subAccountSpotTransfer',
                'subAccountUser': subAccountAddress,
                'isDeposit': isDeposit,
                'token': this.safeString (currencyInfo, 'name', '') + ':' + this.safeString (currencyInfo, 'tokenId', ''),
                'amount': this.numberToString (amount),
            };
            const sig = await this.l1ActionSignature (action, nonce);
            const request: Dict = {
                'action': action,
                'nonce': nonce,
                'signature': sig,
            };
            const response = await this.privatePostExchange (request);
            return this.parseTransfer (response, currency);
        }
    }

    override parseTransfer (transfer: Dict, currency: Currency = undefined): TransferEntry {
        //
        // {'response': {'type': 'default'}, 'status': 'ok'}
        //
        return {
            'info': transfer,
            'id': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'currency': this.safeCurrencyCode (undefined, currency),
            'amount': undefined,
            'fromAccount': undefined,
            'toAccount': undefined,
            'status': this.safeString (transfer, 'status', 'ok'),
        };
    }

    /**
     * @method
     * @name hyperliquid#withdraw
     * @description make a withdrawal (only support USDC)
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#initiate-a-withdrawal-request
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#deposit-or-withdraw-from-a-vault
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address the address to withdraw to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
     * @param {string} [params.vaultAddress] vault address withdraw from
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async withdraw (code: string, amount: number, address: string, params: Dict = {}): Promise<Transaction> {
        this.checkRequiredCredentials ();
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        this.checkAddress (address);
        if (code.toUpperCase () !== 'USDC') {
            throw new NotSupported (this.id + ' withdraw() only support USDC');
        }
        const vaultAddressOption = this.handleOptionStringAndParams (params, 'withdraw', 'vaultAddress')[0];
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const nonce = this.incrementingNonce ();
        if (vaultAddress !== undefined) {
            const vaultAction: Dict = {
                'type': 'vaultTransfer',
                'vaultAddress': '0x' + vaultAddress,
                'isDeposit': false,
                // like subAccountTransfer, vaultTransfer takes an integer amount of micro-USD (usd * 1e6)
                'usd': this.parseToInt (Precise.stringMul (this.numberToString (amount), '1000000')),
            };
            const vaultSignature = await this.l1ActionSignature (vaultAction, nonce);
            const vaultRequest: Dict = {
                'action': vaultAction,
                'nonce': nonce,
                'signature': vaultSignature,
            };
            const vaultResponse = await this.privatePostExchange (vaultRequest);
            return this.parseTransaction (vaultResponse);
        }
        const payload: Dict = {
            'hyperliquidChain': this.hyperliquidChainName (),
            'destination': address,
            'amount': this.numberToString (amount),
            'time': nonce,
        };
        const sig = await this.buildWithdrawSig (payload);
        const action: Dict = {
            'hyperliquidChain': payload['hyperliquidChain'],
            'signatureChainId': this.signatureChainIdHex (),
            'destination': address,
            'amount': this.numberToString (amount),
            'time': nonce,
            'type': 'withdraw3',
        };
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': sig,
        };
        const response = await this.privatePostExchange (request);
        return this.parseTransaction (response);
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        //
        // { status: 'ok', response: { type: 'default' } }
        //
        // fetchDeposits / fetchWithdrawals
        // {
        //     "time":1724762307531,
        //     "hash":"0x620a234a7e0eb7930575040f59482a01050058b0802163b4767bfd9033e77781",
        //     "delta":{
        //         "type":"accountClassTransfer",
        //         "usdc":"50.0",
        //         "toPerp":false
        //     }
        // }
        //
        const timestamp = this.safeInteger (transaction, 'time');
        const delta = this.safeDict (transaction, 'delta', {});
        let fee: Fee = undefined;
        const feeCost = this.safeInteger (delta, 'fee');
        if (feeCost !== undefined) {
            fee = {
                'currency': 'USDC',
                'cost': feeCost,
            };
        }
        let internal: Bool = undefined;
        const type = this.safeString (delta, 'type');
        if (type !== undefined) {
            internal = (type === 'internalTransfer');
        }
        return {
            'info': transaction,
            'id': undefined,
            'txid': this.safeString (transaction, 'hash'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'network': undefined,
            'address': undefined,
            'addressTo': this.safeString (delta, 'destination'),
            'addressFrom': this.safeString (delta, 'user'),
            'tag': undefined,
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': undefined,
            'amount': this.safeNumber (delta, 'usdc'),
            'currency': undefined,
            'status': this.safeString (transaction, 'status'),
            'updated': undefined,
            'comment': undefined,
            'internal': internal,
            'fee': fee,
        } as Transaction;
    }

    /**
     * @method
     * @name hyperliquid#fetchTradingFee
     * @description fetch the trading fees for a market
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @param {string} [params.subAccountAddress] sub account user address
     * @returns {object} a [fee structure]{@link https://docs.ccxt.com/?id=fee-structure}
     */
    override async fetchTradingFee (symbol: string, params: Dict = {}): Promise<TradingFeeInterface> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchTradingFee', params);
        const market = this.market (symbol);
        const request: Dict = {
            'type': 'userFees',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     {
        //         "dailyUserVlm": [
        //             {
        //                 "date": "2024-07-08",
        //                 "userCross": "0.0",
        //                 "userAdd": "0.0",
        //                 "exchange": "90597185.23639999"
        //             }
        //         ],
        //         "feeSchedule": {
        //             "cross": "0.00035",
        //             "add": "0.0001",
        //             "tiers": {
        //                 "vip": [
        //                     {
        //                         "ntlCutoff": "5000000.0",
        //                         "cross": "0.0003",
        //                         "add": "0.00005"
        //                     }
        //                 ],
        //                 "mm": [
        //                     {
        //                         "makerFractionCutoff": "0.005",
        //                         "add": "-0.00001"
        //                     }
        //                 ]
        //             },
        //             "referralDiscount": "0.04"
        //         },
        //         "userCrossRate": "0.00035",
        //         "userAddRate": "0.0001",
        //         "activeReferralDiscount": "0.0"
        //     }
        //
        const data: Dict = {
            'userCrossRate': this.safeString (response, 'userCrossRate'),
            'userAddRate': this.safeString (response, 'userAddRate'),
        };
        return this.parseTradingFee (data, market);
    }

    parseTradingFee (fee: Dict, market: Market = undefined): TradingFeeInterface {
        //
        //     {
        //         "dailyUserVlm": [
        //             {
        //                 "date": "2024-07-08",
        //                 "userCross": "0.0",
        //                 "userAdd": "0.0",
        //                 "exchange": "90597185.23639999"
        //             }
        //         ],
        //         "feeSchedule": {
        //             "cross": "0.00035",
        //             "add": "0.0001",
        //             "tiers": {
        //                 "vip": [
        //                     {
        //                         "ntlCutoff": "5000000.0",
        //                         "cross": "0.0003",
        //                         "add": "0.00005"
        //                     }
        //                 ],
        //                 "mm": [
        //                     {
        //                         "makerFractionCutoff": "0.005",
        //                         "add": "-0.00001"
        //                     }
        //                 ]
        //             },
        //             "referralDiscount": "0.04"
        //         },
        //         "userCrossRate": "0.00035",
        //         "userAddRate": "0.0001",
        //         "activeReferralDiscount": "0.0"
        //     }
        //
        const symbol = this.safeSymbol (undefined, market);
        return {
            'info': fee,
            'symbol': symbol,
            'maker': this.safeNumber (fee, 'userAddRate'),
            'taker': this.safeNumber (fee, 'userCrossRate'),
            'percentage': undefined,
            'tierBased': undefined,
        };
    }

    /**
     * @method
     * @name hyperliquid#fetchLedger
     * @description fetch the history of changes, actions done by the user or operations that altered the balance of the user
     * @param {string} [code] unified currency code
     * @param {int} [since] timestamp in ms of the earliest ledger entry
     * @param {int} [limit] max number of ledger entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest ledger entry
     * @param {string} [params.subAccountAddress] sub account user address
     * @returns {object} a [ledger structure]{@link https://docs.ccxt.com/?id=ledger-entry-structure}
     */
    override async fetchLedger (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<LedgerEntry[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let userAddress: Str = undefined;
        let params2: NullableDict = undefined;
        [ userAddress, params2 ] = this.handlePublicAddress ('fetchLedger', params);
        const request: Dict = {
            'type': 'userNonFundingLedgerUpdates',
            'user': userAddress,
        };
        if (since !== undefined) {
            request['startTime'] = since;
        }
        const until = this.safeInteger (params2, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
            params2 = this.omit (params2, [ 'until' ]);
        }
        const response = await this.publicPostInfo (this.extend (request, params2));
        //
        // [
        //     {
        //         "time":1724762307531,
        //         "hash":"0x620a234a7e0eb7930575040f59482a01050058b0802163b4767bfd9033e77781",
        //         "delta":{
        //             "type":"accountClassTransfer",
        //             "usdc":"50.0",
        //             "toPerp":false
        //         }
        //     }
        // ]
        //
        const rows: Dict[] = this.infoList (response);
        return this.parseLedger (rows, undefined, since, limit);
    }

    override parseLedgerEntry (item: Dict, currency: Currency = undefined): LedgerEntry {
        //
        // {
        //     "time":1724762307531,
        //     "hash":"0x620a234a7e0eb7930575040f59482a01050058b0802163b4767bfd9033e77781",
        //     "delta":{
        //         "type":"accountClassTransfer",
        //         "usdc":"50.0",
        //         "toPerp":false
        //     }
        // }
        //
        const timestamp = this.safeInteger (item, 'time');
        const delta = this.safeDict (item, 'delta', {});
        let fee: Fee = undefined;
        const feeCost = this.safeInteger (delta, 'fee');
        if (feeCost !== undefined) {
            fee = {
                'currency': 'USDC',
                'cost': feeCost,
            };
        }
        const type = this.safeString (delta, 'type');
        const amount = this.safeString (delta, 'usdc');
        return this.safeLedgerEntry ({
            'info': item,
            'id': this.safeString (item, 'hash'),
            'direction': undefined,
            'account': undefined,
            'referenceAccount': this.safeString (delta, 'user'),
            'referenceId': this.safeString (item, 'hash'),
            'type': this.parseLedgerEntryType (type),
            'currency': undefined,
            'amount': this.parseNumber (amount),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'before': undefined,
            'after': undefined,
            'status': undefined,
            'fee': fee,
        }, currency) as LedgerEntry;
    }

    parseLedgerEntryType (type: Str): Str {
        const ledgerType: Dict = {
            'internalTransfer': 'transfer',
            'accountClassTransfer': 'transfer',
        };
        return this.safeString (ledgerType, (type as string), type);
    }

    /**
     * @method
     * @name hyperliquid#fetchDeposits
     * @description fetch all deposits made to an account
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch withdrawals for
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.vaultAddress] vault address
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchDeposits (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let userAddress: Str = undefined;
        let params2: NullableDict = undefined;
        [ userAddress, params2 ] = this.handlePublicAddress ('fetchDepositsWithdrawals', params);
        const request: Dict = {
            'type': 'userNonFundingLedgerUpdates',
            'user': userAddress,
        };
        if (since !== undefined) {
            request['startTime'] = since;
        }
        const until = this.safeInteger (params2, 'until');
        if (until !== undefined) {
            if (since === undefined) {
                throw new ArgumentsRequired (this.id + ' fetchDeposits requires since while until is set');
            }
            request['endTime'] = until;
            params2 = this.omit (params2, [ 'until' ]);
        }
        const depositLedgerResponse = await this.publicPostInfo (this.extend (request, params2));
        const depositLedger: Dict[] = this.infoList (depositLedgerResponse);
        //
        // [
        //     {
        //         "time":1724762307531,
        //         "hash":"0x620a234a7e0eb7930575040f59482a01050058b0802163b4767bfd9033e77781",
        //         "delta":{
        //             "type":"accountClassTransfer",
        //             "usdc":"50.0",
        //             "toPerp":false
        //         }
        //     }
        // ]
        //
        const records: Dict[] = this.extractTypeFromDelta (depositLedger);
        const [ vaultAddressOption ] = this.handleOptionStringAndParams (params2, 'fetchDepositsWithdrawals', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        if (vaultAddress === undefined) {
            const filtered = this.filterByArray (records, 'type', [ 'deposit' ], false);
            return this.parseTransactions (filtered, undefined, since, limit);
        }
        const deposits: Dict[] = [];
        for (let i = 0; i < records.length; i++) {
            const record = records[i];
            if (this.safeString (record, 'type') === 'vaultDeposit') {
                const deltaVault: string = this.safeStringLower (this.safeDict (record, 'delta', {}), 'vault', '');
                if (deltaVault === '0x' + vaultAddress.toLowerCase ()) {
                    deposits.push (record);
                }
            }
        }
        return this.parseTransactions (deposits, undefined, since, limit);
    }

    /**
     * @method
     * @name hyperliquid#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @param {string} code unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] the latest time in ms to fetch withdrawals for
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.vaultAddress] vault address
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let userAddress: Str = undefined;
        let params2: NullableDict = undefined;
        [ userAddress, params2 ] = this.handlePublicAddress ('fetchDepositsWithdrawals', params);
        const request: Dict = {
            'type': 'userNonFundingLedgerUpdates',
            'user': userAddress,
        };
        if (since !== undefined) {
            request['startTime'] = since;
        }
        const until = this.safeInteger (params2, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
            params2 = this.omit (params2, [ 'until' ]);
        }
        const withdrawalLedgerResponse = await this.publicPostInfo (this.extend (request, params2));
        const withdrawalLedger: Dict[] = this.infoList (withdrawalLedgerResponse);
        //
        // [
        //     {
        //         "time":1724762307531,
        //         "hash":"0x620a234a7e0eb7930575040f59482a01050058b0802163b4767bfd9033e77781",
        //         "delta":{
        //             "type":"accountClassTransfer",
        //             "usdc":"50.0",
        //             "toPerp":false
        //         }
        //     }
        // ]
        //
        const records: Dict[] = this.extractTypeFromDelta (withdrawalLedger);
        const [ vaultAddressOption ] = this.handleOptionStringAndParams (params2, 'fetchDepositsWithdrawals', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        if (vaultAddress === undefined) {
            const filtered = this.filterByArray (records, 'type', [ 'withdraw' ], false);
            return this.parseTransactions (filtered, undefined, since, limit);
        }
        const withdrawals: Dict[] = [];
        for (let i = 0; i < records.length; i++) {
            const record = records[i];
            if (this.safeString (record, 'type') === 'vaultWithdraw') {
                const deltaVault: string = this.safeStringLower (this.safeDict (record, 'delta', {}), 'vault', '');
                if (deltaVault === '0x' + vaultAddress.toLowerCase ()) {
                    withdrawals.push (record);
                }
            }
        }
        return this.parseTransactions (withdrawals, undefined, since, limit);
    }

    /**
     * @method
     * @name hyperliquid#fetchOpenInterests
     * @description Retrieves the open interest for a list of symbols
     * @param {string[]} [symbols] Unified CCXT market symbol
     * @param {object} [params] exchange specific parameters
     * @param {string} [params.dex] perp dex name for hip3 markets, eg: 'xyz', inferred from the symbols if not provided
     * @returns {object} an open interest structure{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterests (symbols: Strings = undefined, params: Dict = {}): Promise<OpenInterests> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const symbolsNormalized: Strings = this.marketSymbols (symbols);
        const request: Dict = {};
        const dexName = this.getDexFromSymbols ('fetchOpenInterests', symbolsNormalized);
        if (dexName !== undefined) {
            request['dex'] = dexName;
        }
        const swapMarkets = await this.fetchSwapMarkets (this.extend (request, params));
        return this.parseOpenInterests (swapMarkets, symbolsNormalized) as OpenInterests;
    }

    /**
     * @method
     * @name hyperliquid#fetchOpenInterest
     * @description retrieves the open interest of a contract trading pair
     * @param {string} symbol unified CCXT market symbol
     * @param {object} [params] exchange specific parameters
     * @returns {object} an [open interest structure]{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterest (symbol: string, params: Dict = {}): Promise<OpenInterest> {
        const symbolValue: string = this.symbol (symbol);
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const ois = await this.fetchOpenInterests ([ symbolValue ], params);
        const openInterest = this.safeDict (ois, symbolValue);
        return openInterest as OpenInterest;
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        //
        //  {
        //      szDecimals: '2',
        //      name: 'HYPE',
        //      maxLeverage: '3',
        //      funding: '0.00014735',
        //      openInterest: '14677900.74',
        //      prevDayPx: '26.145',
        //      dayNtlVlm: '299643445.12560016',
        //      premium: '0.00081613',
        //      oraclePx: '27.569',
        //      markPx: '27.63',
        //      midPx: '27.599',
        //      impactPxs: [ '27.5915', '27.6319' ],
        //      dayBaseVlm: '10790652.83',
        //      baseId: 159
        //  }
        //
        const interestValue: Dict = this.safeDict (interest, 'info', {});
        const coin = this.safeString (interestValue, 'name');
        let marketId: Str = undefined;
        if (coin !== undefined) {
            marketId = this.coinToMarketId (coin);
        }
        const openInterestAmount = this.safeString (interestValue, 'openInterest');
        const markPrice = this.safeString (interestValue, 'markPx');
        return this.safeOpenInterest ({
            'symbol': this.safeSymbol (marketId),
            'openInterestAmount': this.parseNumber (openInterestAmount),
            'openInterestValue': this.parseNumber (Precise.stringMul (openInterestAmount, markPrice)),
            'timestamp': undefined,
            'datetime': undefined,
            'info': interestValue,
        }, market);
    }

    /**
     * @method
     * @name hyperliquid#fetchFundingHistory
     * @description fetch the history of funding payments paid and received on this account
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch funding history for
     * @param {int} [limit] the maximum number of funding history structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.subAccountAddress] sub account user address
     * @returns {object} a [funding history structure]{@link https://docs.ccxt.com/?id=funding-history-structure}
     */
    override async fetchFundingHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingHistory[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchFundingHistory', params);
        const request: Dict = {
            'user': userAddress,
            'type': 'userFunding',
        };
        if (since !== undefined) {
            request['startTime'] = since;
        }
        const until = this.safeInteger (paramsPublicAddress, 'until');
        const paramsOmitted: Dict = this.omit (paramsPublicAddress, 'until');
        if (until !== undefined) {
            request['endTime'] = until;
        }
        const fundingResponse = await this.publicPostInfo (this.extend (request, paramsOmitted));
        const response: List = this.infoList (fundingResponse);
        //
        // [
        //     {
        //         "time": 1734026400057,
        //         "hash": "0x0000000000000000000000000000000000000000000000000000000000000000",
        //         "delta": {
        //             "type": "funding",
        //             "coin": "SOL",
        //             "usdc": "75.635093",
        //             "szi": "-7375.9",
        //             "fundingRate": "0.00004381",
        //             "nSamples": null
        //         }
        //     }
        // ]
        //
        return this.parseIncomes (response, market, since, limit);
    }

    override parseIncome (income: Dict, market: Market = undefined): Dict {
        //
        // {
        //     "time": 1734026400057,
        //     "hash": "0x0000000000000000000000000000000000000000000000000000000000000000",
        //     "delta": {
        //         "type": "funding",
        //         "coin": "SOL",
        //         "usdc": "75.635093",
        //         "szi": "-7375.9",
        //         "fundingRate": "0.00004381",
        //         "nSamples": null
        //     }
        // }
        //
        const id = this.safeString (income, 'hash');
        const timestamp = this.safeInteger (income, 'time');
        const delta = this.safeDict (income, 'delta');
        const coin = this.safeString (delta, 'coin');
        let marketId: Str = undefined;
        if (coin !== undefined) {
            marketId = this.coinToMarketId (coin);
        }
        let marketResolved = this.safeMarket (marketId);
        if (marketId === undefined) {
            marketResolved = this.safeMarket (undefined, market);
        } else if ((this.markets !== undefined) && (marketId in this.markets)) {
            marketResolved = this.market (marketId);
        }
        const amount = this.safeString (delta, 'usdc');
        const code = this.safeString (marketResolved, 'settle', 'USDC');
        const rate = this.safeNumber (delta, 'fundingRate');
        return {
            'info': income,
            'symbol': marketResolved['symbol'],
            'code': code,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'id': id,
            'amount': this.parseNumber (amount),
            'rate': rate,
        };
    }

    /**
     * @method
     * @name hyperliquid#reserveRequestWeight
     * @description Instead of trading to increase the address based rate limits, this action allows reserving additional actions for 0.0005 USDC per request. The cost is paid from the Perps balance.
     * @param {number} weight the weight to reserve, 1 weight = 1 action, 0.0005 USDC per action
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async reserveRequestWeight (weight: Num, params: Dict = {}): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
        };
        const action: Dict = {
            'type': 'reserveRequestWeight',
            'weight': weight,
        };
        const signature = await this.l1ActionSignature (action, nonce);
        request['action'] = action;
        request['signature'] = signature;
        const response = await this.privatePostExchange (this.extend (request, params));
        return response;
    }

    /**
     * @method
     * @name hyperliquid#setFundingPremiumFormulas
     * @description sets the funding premium formula of one or more assets of a HIP-3 perp dex, the request must be signed by the deployer of the dex or by one of its sub-deployers
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/hip-3-deployer-actions
     * @param {object} formulas a dictionary with the unified symbol or the exchange-specific asset name (eg: 'xyz:AAPL') as key and the formula as value, either 'impactMid' (or 'm', the default of the exchange) or 'impactSpread' (or 's')
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async setFundingPremiumFormulas (formulas: Dict, params: Dict = {}): Promise<Dict> {
        await this.loadMarkets ();
        const formulaIds: Dict = {
            'impactMid': 'm',
            'impactSpread': 's',
            'm': 'm',
            's': 's',
        };
        const keys = Object.keys (formulas);
        const formulasByAsset: Dict = {};
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const formula = this.safeString (formulas, key, '');
            const formulaId = this.safeString (formulaIds, formula);
            if (formulaId === undefined) {
                throw new BadRequest (this.id + ' setFundingPremiumFormulas() supports the impactMid and impactSpread formulas only, got ' + formula + ' for ' + key);
            }
            const market = this.safeDict (this.markets, key);
            const asset = this.safeString (market, 'baseName', key);
            formulasByAsset[asset] = formulaId;
        }
        // the exchange requires the list to be sorted by asset before signing
        const assets: string[] = this.sort (Object.keys (formulasByAsset));
        const assetsLength = assets.length;
        if (assetsLength === 0) {
            throw new ArgumentsRequired (this.id + ' setFundingPremiumFormulas() requires at least one asset in the formulas argument');
        }
        const sortedFormulas: List = [];
        for (let i = 0; i < assetsLength; i++) {
            const asset = assets[i];
            sortedFormulas.push ([ asset, this.safeString (formulasByAsset, asset) ]);
        }
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
        };
        const action: Dict = {
            'type': 'perpDeploy',
            'setFundingPremiumFormulas': sortedFormulas,
        };
        const signature = await this.l1ActionSignature (action, nonce);
        request['action'] = action;
        request['signature'] = signature;
        //
        //     {
        //         "status": "ok",
        //         "response": {
        //             "type": "default"
        //         }
        //     }
        //
        const response = await this.privatePostExchange (this.extend (request, params));
        return response;
    }

    async buildApproveAgentSig (message: Dict): Promise<Dict> {
        const messageTypes: Dict = {
            'HyperliquidTransaction:ApproveAgent': [
                { 'name': 'hyperliquidChain', 'type': 'string' },
                { 'name': 'agentAddress', 'type': 'address' },
                { 'name': 'agentName', 'type': 'string' },
                { 'name': 'nonce', 'type': 'uint64' },
            ],
        };
        const signature = await this.userSignedActionSignature (messageTypes, message);
        return signature;
    }

    /**
     * @method
     * @name hyperliquid#approveAgent
     * @description approves an API wallet (agent) that can trade on behalf of the account but can not withdraw, the request must be signed with the private key of the main wallet, not with the one of an API wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#approve-an-api-wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/nonces-and-api-wallets#api-wallets
     * @param {string} agentAddress the address of the API wallet to approve
     * @param {string} [agentName] the name of the API wallet, an account has a single unnamed API wallet, which is replaced when another unnamed one is approved, and up to 3 named ones, append ' valid_until <timestamp in ms>' to the name to set an expiration of at most 180 days
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async approveAgent (agentAddress: string, agentName: Str = undefined, params: Dict = {}): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const isSandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        const hyperliquidChain = (isSandboxMode) ? 'Testnet' : 'Mainnet';
        // the name is always part of the signed message, it is empty for the unnamed API wallet
        const agentNameValue = (agentName === undefined) ? '' : agentName;
        const payload: Dict = {
            'hyperliquidChain': hyperliquidChain,
            'agentAddress': agentAddress,
            'agentName': agentNameValue,
            'nonce': nonce,
        };
        const sig = await this.buildApproveAgentSig (payload);
        const action: Dict = {
            'hyperliquidChain': hyperliquidChain,
            'signatureChainId': this.signatureChainIdHex (),
            'agentAddress': agentAddress,
            'nonce': nonce,
            'type': 'approveAgent',
        };
        if (agentName !== undefined) {
            action['agentName'] = agentName;
        }
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': sig,
        };
        //
        //     {
        //         "status": "ok",
        //         "response": {
        //             "type": "default"
        //         }
        //     }
        //
        const response = await this.privatePostExchange (this.extend (request, params));
        return response as Dict;
    }

    /**
     * @method
     * @name hyperliquid#noop
     * @description sends an action that does nothing but marks the nonce as used, which invalidates a pending request sent with the same nonce, it can be a more effective way to cancel in-flight orders than a cancel
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#invalidate-pending-nonce-noop
     * @param {int} [nonce] the nonce to mark as used, a new one is generated when omitted
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] the vault or sub-account address to send the action for
     * @returns {object} a response object
     */
    async noop (nonce: Int = undefined, params: Dict = {}): Promise<Dict> {
        const action: Dict = {
            'type': 'noop',
        };
        return await this.postL1Action (action, nonce, params);
    }

    /**
     * @method
     * @name hyperliquid#claimRewards
     * @description claims the rewards earned by the account
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#claim-rewards
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async claimRewards (params: Dict = {}): Promise<Dict> {
        const action: Dict = {
            'type': 'claimRewards',
        };
        return await this.postL1Action (action, undefined, params);
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#postL1Action
     * @description signs an L1 action that has no market or order data and posts it to the exchange endpoint
     * @param {object} action the action to sign and send
     * @param {int} [nonce] the nonce to sign with, a new one is generated when omitted
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.vaultAddress] the vault or sub-account address to send the action for
     * @returns {object} a response object
     */
    async postL1Action (action: Dict, nonce: Int = undefined, params: Dict = {}): Promise<Dict> {
        const requestNonce = (nonce === undefined) ? this.incrementingNonce () : nonce;
        const [ vaultAddressOption, paramsVault ] = this.handleOptionStringAndParams (params, 'createOrder', 'vaultAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const signature = await this.l1ActionSignature (action, requestNonce, vaultAddress);
        const request: Dict = {
            'action': action,
            'nonce': requestNonce,
            'signature': signature,
        };
        if (vaultAddress !== undefined) {
            request['vaultAddress'] = vaultAddress;
        }
        //
        //     {
        //         "status": "ok",
        //         "response": {
        //             "type": "default"
        //         }
        //     }
        //
        const response = await this.privatePostExchange (this.extend (request, paramsVault));
        return response as Dict;
    }

    /**
     * @method
     * @name hyperliquid#usdSend
     * @description sends USDC from the perp balance to another address on hyperliquid, it does not go through the EVM bridge, the request must be signed with the private key of the main wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#core-usdc-transfer
     * @param {float} amount the amount of USDC to send
     * @param {string} address the address to send to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async usdSend (amount: number, address: string, params: Dict = {}): Promise<Dict> {
        this.checkAddress (address);
        const nonce = this.incrementingNonce ();
        const messageTypes: List = [
            { 'name': 'hyperliquidChain', 'type': 'string' },
            { 'name': 'destination', 'type': 'string' },
            { 'name': 'amount', 'type': 'string' },
            { 'name': 'time', 'type': 'uint64' },
        ];
        const message: Dict = {
            'hyperliquidChain': this.hyperliquidChainName (),
            'destination': address,
            'amount': this.numberToString (amount),
            'time': nonce,
        };
        return await this.postUserSignedAction ('usdSend', 'HyperliquidTransaction:UsdSend', messageTypes, message, nonce, params);
    }

    /**
     * @method
     * @name hyperliquid#spotSend
     * @description sends a spot asset to another address on hyperliquid, it does not go through the EVM bridge, the request must be signed with the private key of the main wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#core-spot-transfer
     * @param {string} code unified currency code of the asset to send
     * @param {float} amount the amount to send
     * @param {string} address the address to send to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async spotSend (code: string, amount: number, address: string, params: Dict = {}): Promise<Dict> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        this.checkAddress (address);
        const currency = this.currency (code);
        const currencyInfo = this.safeDict (currency, 'info', {});
        const nonce = this.incrementingNonce ();
        const messageTypes: List = [
            { 'name': 'hyperliquidChain', 'type': 'string' },
            { 'name': 'destination', 'type': 'string' },
            { 'name': 'token', 'type': 'string' },
            { 'name': 'amount', 'type': 'string' },
            { 'name': 'time', 'type': 'uint64' },
        ];
        const message: Dict = {
            'hyperliquidChain': this.hyperliquidChainName (),
            'destination': address,
            'token': this.safeString (currencyInfo, 'name', '') + ':' + this.safeString (currencyInfo, 'tokenId', ''),
            'amount': this.numberToString (amount),
            'time': nonce,
        };
        return await this.postUserSignedAction ('spotSend', 'HyperliquidTransaction:SpotSend', messageTypes, message, nonce, params);
    }

    /**
     * @method
     * @name hyperliquid#stakingDeposit
     * @description moves HYPE from the spot balance into the staking balance, where it can be delegated to validators or used to pay priority fees, the request must be signed with the private key of the main wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#deposit-into-staking
     * @param {float} amount the amount of HYPE to move into staking
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async stakingDeposit (amount: number, params: Dict = {}): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const messageTypes: List = [
            { 'name': 'hyperliquidChain', 'type': 'string' },
            { 'name': 'wei', 'type': 'uint64' },
            { 'name': 'nonce', 'type': 'uint64' },
        ];
        const message: Dict = {
            'hyperliquidChain': this.hyperliquidChainName (),
            'wei': this.hypeToWei (amount),
            'nonce': nonce,
        };
        return await this.postUserSignedAction ('cDeposit', 'HyperliquidTransaction:CDeposit', messageTypes, message, nonce, params);
    }

    /**
     * @method
     * @name hyperliquid#stakingWithdraw
     * @description moves HYPE from the staking balance back to the spot balance, the amount goes through a 7 day unstaking queue, the request must be signed with the private key of the main wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#withdraw-from-staking
     * @param {float} amount the amount of HYPE to move out of staking
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async stakingWithdraw (amount: number, params: Dict = {}): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const messageTypes: List = [
            { 'name': 'hyperliquidChain', 'type': 'string' },
            { 'name': 'wei', 'type': 'uint64' },
            { 'name': 'nonce', 'type': 'uint64' },
        ];
        const message: Dict = {
            'hyperliquidChain': this.hyperliquidChainName (),
            'wei': this.hypeToWei (amount),
            'nonce': nonce,
        };
        return await this.postUserSignedAction ('cWithdraw', 'HyperliquidTransaction:CWithdraw', messageTypes, message, nonce, params);
    }

    /**
     * @method
     * @name hyperliquid#tokenDelegate
     * @description delegates HYPE of the staking balance to a validator, or undelegates it, a delegation is locked for 1 day, the request must be signed with the private key of the main wallet
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint#delegate-or-undelegate-stake-from-validator
     * @param {string} validator the address of the validator
     * @param {float} amount the amount of HYPE to delegate or undelegate
     * @param {boolean} [isUndelegate] true to undelegate, false (default) to delegate
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async tokenDelegate (validator: string, amount: number, isUndelegate: boolean = false, params: Dict = {}): Promise<Dict> {
        this.checkAddress (validator);
        const nonce = this.incrementingNonce ();
        const messageTypes: List = [
            { 'name': 'hyperliquidChain', 'type': 'string' },
            { 'name': 'validator', 'type': 'address' },
            { 'name': 'wei', 'type': 'uint64' },
            { 'name': 'isUndelegate', 'type': 'bool' },
            { 'name': 'nonce', 'type': 'uint64' },
        ];
        const message: Dict = {
            'hyperliquidChain': this.hyperliquidChainName (),
            'validator': validator,
            'wei': this.hypeToWei (amount),
            'isUndelegate': isUndelegate,
            'nonce': nonce,
        };
        return await this.postUserSignedAction ('tokenDelegate', 'HyperliquidTransaction:TokenDelegate', messageTypes, message, nonce, params);
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#hyperliquidChainName
     * @description the chain name that user-signed actions are signed for
     * @returns {string} 'Testnet' in sandbox mode, 'Mainnet' otherwise
     */
    hyperliquidChainName (): string {
        const isSandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        return (isSandboxMode) ? 'Testnet' : 'Mainnet';
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#hypeToWei
     * @description converts an amount of HYPE to wei, the unit used by the staking actions, HYPE has 8 decimals
     * @param {float} amount the amount of HYPE
     * @returns {int} the amount in wei
     */
    hypeToWei (amount: number): int {
        return this.parseToInt (Precise.stringMul (this.numberToString (amount), '100000000'));
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#postUserSignedAction
     * @description signs a user-signed action with the EIP-712 types given and posts it to the exchange endpoint
     * @param {string} actionType the type of the action
     * @param {string} primaryType the EIP-712 primary type of the message
     * @param {object[]} messageTypes the EIP-712 fields of the message
     * @param {object} message the message to sign, its fields are sent as the action
     * @param {int} nonce the nonce of the request
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a response object
     */
    async postUserSignedAction (actionType: string, primaryType: string, messageTypes: List, message: Dict, nonce: int, params: Dict = {}): Promise<Dict> {
        const types: Dict = {};
        types[primaryType] = messageTypes;
        const signature = await this.userSignedActionSignature (types, message);
        const action = this.extend (message, {
            'signatureChainId': this.signatureChainIdHex (),
            'type': actionType,
        });
        const request: Dict = {
            'action': action,
            'nonce': nonce,
            'signature': signature,
        };
        //
        //     {
        //         "status": "ok",
        //         "response": {
        //             "type": "default"
        //         }
        //     }
        //
        const response = await this.privatePostExchange (this.extend (request, params));
        return response as Dict;
    }

    /**
     * @method
     * @name hyperliquid#fetchApprovedBuilders
     * @description fetch the addresses of the builders the user approved a builder fee for
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-approved-builders-for-user
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {string[]} a list of builder addresses
     */
    async fetchApprovedBuilders (params: Dict = {}): Promise<string[]> {
        const userAddress = this.safeString (this.handlePublicAddress ('fetchApprovedBuilders', params), 0);
        const paramsPublicAddress: Dict = this.safeDict (this.handlePublicAddress ('fetchApprovedBuilders', params), 1, {});
        const request: Dict = {
            'type': 'approvedBuilders',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     [ "0x476fa87b4d3818f437f38f1263bee508d7672d82" ]
        //
        const rows: List = this.infoList (response);
        const result: string[] = [];
        for (let i = 0; i < rows.length; i++) {
            const item = this.safeString (rows, i);
            if (item !== undefined) {
                result.push (item);
            }
        }
        return result;
    }

    /**
     * @method
     * @name hyperliquid#fetchVaultDetails
     * @description fetch the details of a vault, its leader, description, portfolio history, apr and followers
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-details-for-a-vault
     * @param {string} vaultAddress the address of the vault
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] a user address, when provided the response includes the state of that user as a follower of the vault
     * @returns {object} the vault details as returned by the exchange
     */
    async fetchVaultDetails (vaultAddress: string, params: Dict = {}): Promise<Dict> {
        const request: Dict = {
            'type': 'vaultDetails',
            'vaultAddress': vaultAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     {
        //         "name": "Test",
        //         "vaultAddress": "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303",
        //         "leader": "0x677d831aef5328190852e24f13c46cac05f984e7",
        //         "description": "This community-owned vault provides liquidity to Hyperliquid",
        //         "portfolio": [
        //             [ "day", { "accountValueHistory": [ [ 1734397526634, "329265410.90790099" ] ], "pnlHistory": [ [ 1734397526634, "0.0" ] ], "vlm": "0.0" } ]
        //         ],
        //         "apr": 0.36387129259090006,
        //         "followerState": null,
        //         "leaderFraction": 0.0007904828725729887,
        //         "leaderCommission": 0,
        //         "followers": [ { "user": "0x005844b2ffb2e122cf4244be7dbcb4f84924907c", "vaultEquity": "714491.71026243", "pnl": "3203.43553709", "allTimePnl": "79843.74476046", "daysFollowing": 388, "vaultEntryTime": 1700926145201, "lockupUntil": 1734824439201 } ],
        //         "maxDistributable": 94856870.164485,
        //         "maxWithdrawable": 742557.680863,
        //         "isClosed": false,
        //         "relationship": { "type": "parent", "data": { "childAddresses": [ "0x010461c14e146ac35fe42271bdc1134ee31c703a" ] } },
        //         "allowDeposits": true,
        //         "alwaysCloseOnWithdraw": false
        //     }
        //
        return response as Dict;
    }

    /**
     * @method
     * @name hyperliquid#fetchStakingDelegations
     * @description fetch the amounts of HYPE the user delegated to each validator
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-a-users-staking-delegations
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of delegations as returned by the exchange
     */
    async fetchStakingDelegations (params: Dict = {}): Promise<Dict[]> {
        const userAddress = this.safeString (this.handlePublicAddress ('fetchStakingDelegations', params), 0);
        const paramsPublicAddress: Dict = this.safeDict (this.handlePublicAddress ('fetchStakingDelegations', params), 1, {});
        const request: Dict = {
            'type': 'delegations',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     [
        //         {
        //             "validator": "0x5ac99df645f3414876c816caa18b2d234024b487",
        //             "amount": "12060.16529862",
        //             "lockedUntilTimestamp": 1735466781353
        //         }
        //     ]
        //
        return this.infoList (response);
    }

    /**
     * @method
     * @name hyperliquid#fetchStakingSummary
     * @description fetch the staking balances of the user, the undelegated amount is the one priority fees are paid from
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-a-users-staking-summary
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object} the staking summary as returned by the exchange
     */
    async fetchStakingSummary (params: Dict = {}): Promise<Dict> {
        const userAddress = this.safeString (this.handlePublicAddress ('fetchStakingSummary', params), 0);
        const paramsPublicAddress: Dict = this.safeDict (this.handlePublicAddress ('fetchStakingSummary', params), 1, {});
        const request: Dict = {
            'type': 'delegatorSummary',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     {
        //         "delegated": "12060.16529862",
        //         "undelegated": "0.0",
        //         "totalPendingWithdrawal": "0.0",
        //         "nPendingWithdrawals": 0
        //     }
        //
        return response as Dict;
    }

    /**
     * @method
     * @name hyperliquid#fetchStakingHistory
     * @description fetch the history of the staking deposits, withdrawals, delegations and undelegations of the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-a-users-staking-history
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of staking events as returned by the exchange
     */
    async fetchStakingHistory (params: Dict = {}): Promise<Dict[]> {
        const userAddress = this.safeString (this.handlePublicAddress ('fetchStakingHistory', params), 0);
        const paramsPublicAddress: Dict = this.safeDict (this.handlePublicAddress ('fetchStakingHistory', params), 1, {});
        const request: Dict = {
            'type': 'delegatorHistory',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     [
        //         {
        //             "time": 1735380381353,
        //             "hash": "0x55492465cb523f90815a041a226ba90147008d4b221a24ae8dc35a0dbede4ea4",
        //             "delta": {
        //                 "delegate": {
        //                     "validator": "0x5ac99df645f3414876c816caa18b2d234024b487",
        //                     "amount": "10000.0",
        //                     "isUndelegate": false
        //                 }
        //             }
        //         }
        //     ]
        //
        return this.infoList (response);
    }

    /**
     * @method
     * @name hyperliquid#fetchStakingRewards
     * @description fetch the staking rewards earned by the user
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-a-users-staking-rewards
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of staking rewards as returned by the exchange
     */
    async fetchStakingRewards (params: Dict = {}): Promise<Dict[]> {
        const userAddress = this.safeString (this.handlePublicAddress ('fetchStakingRewards', params), 0);
        const paramsPublicAddress: Dict = this.safeDict (this.handlePublicAddress ('fetchStakingRewards', params), 1, {});
        const request: Dict = {
            'type': 'delegatorRewards',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     [
        //         {
        //             "time": 1736726400073,
        //             "source": "delegation",
        //             "totalAmount": "0.73117184"
        //         }
        //     ]
        //
        return this.infoList (response);
    }

    /**
     * @method
     * @name hyperliquid#fetchAccounts
     * @description fetch the sub-accounts of a master account
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#retrieve-a-users-subaccounts
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] the master account address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of [account structures]{@link https://docs.ccxt.com/?id=account-structure}
     */
    override async fetchAccounts (params: Dict = {}): Promise<Account[]> {
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchAccounts', params);
        const request: Dict = {
            'type': 'subAccounts',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     [
        //         {
        //             "name": "Test",
        //             "subAccountUser": "0x035605fc2f24d65300227189025e90a0d947f16c",
        //             "master": "0x8c967e73e6b15087c42a10d344cff4c96d877f1d",
        //             "clearinghouseState": {
        //                 "marginSummary": { "accountValue": "29.78001", "totalNtlPos": "0.0", "totalRawUsd": "29.78001", "totalMarginUsed": "0.0" },
        //                 "crossMarginSummary": { "accountValue": "29.78001", "totalNtlPos": "0.0", "totalRawUsd": "29.78001", "totalMarginUsed": "0.0" },
        //                 "crossMaintenanceMarginUsed": "0.0",
        //                 "withdrawable": "29.78001",
        //                 "assetPositions": [],
        //                 "time": 1733968369395
        //             },
        //             "spotState": {
        //                 "balances": [ { "coin": "USDC", "token": 0, "total": "0.22", "hold": "0.0", "entryNtl": "0.0" } ]
        //             }
        //         }
        //     ]
        //
        // the response is null when the account has no sub-accounts
        const rows: Dict[] = this.infoList (response);
        const result: Account[] = [];
        for (let i = 0; i < rows.length; i++) {
            result.push (this.parseAccount (this.safeDict (rows, i, {})));
        }
        return result;
    }

    override parseAccount (account: Dict): Account {
        return {
            'id': this.safeString (account, 'subAccountUser'),
            'type': 'subaccount',
            'name': this.safeString (account, 'name'),
            'code': undefined,
            'info': account,
        };
    }

    /**
     * @method
     * @name hyperliquid#fetchCrossBorrowRates
     * @description fetch the borrow interest rates of all currencies of the borrow/lend protocol
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-all-borrow-lend-reserve-states
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [borrow rate structures]{@link https://docs.ccxt.com/?id=borrow-rate-structure}
     */
    override async fetchCrossBorrowRates (params: Dict = {}): Promise<CrossBorrowRates> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const request: Dict = {
            'type': 'allBorrowLendReserveStates',
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     [
        //         [
        //             0,
        //             {
        //                 "borrowYearlyRate": "0.05",
        //                 "supplyYearlyRate": "0.0249808267",
        //                 "balance": "284714721.5832400322",
        //                 "utilization": "0.5551294814",
        //                 "oraclePx": "1.0",
        //                 "ltv": "0.0",
        //                 "totalSupplied": "639994288.7804760933",
        //                 "totalBorrowed": "355279697.6056296229"
        //             }
        //         ]
        //     ]
        //
        const rows: List = this.infoList (response);
        const rates: Dict = {};
        for (let i = 0; i < rows.length; i++) {
            const reserve = this.safeList (rows, i, []);
            const reserveState = this.safeDict (reserve, 1, {});
            const rate = this.parseBorrowRate (this.extend (reserveState, { 'token': this.safeString (reserve, 0) }));
            const code = this.safeString (rate, 'currency', '');
            rates[code] = rate;
        }
        return rates as CrossBorrowRates;
    }

    /**
     * @method
     * @name hyperliquid#fetchCrossBorrowRate
     * @description fetch the borrow interest rate of a currency of the borrow/lend protocol
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-borrow-lend-reserve-state
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [borrow rate structure]{@link https://docs.ccxt.com/?id=borrow-rate-structure}
     */
    override async fetchCrossBorrowRate (code: string, params: Dict = {}): Promise<CrossBorrowRate> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const currency = this.currency (code);
        const request: Dict = {
            'type': 'borrowLendReserveState',
            'token': this.parseToInt (currency['id']),
        };
        const response = await this.publicPostInfo (this.extend (request, params));
        //
        //     {
        //         "borrowYearlyRate": "0.05",
        //         "supplyYearlyRate": "0.0008245002",
        //         "balance": "3245939.4732256099",
        //         "utilization": "0.018322226",
        //         "oraclePx": "1.0",
        //         "ltv": "0.0",
        //         "totalSupplied": "3306509.7335290499",
        //         "totalBorrowed": "60582.61869494"
        //     }
        //
        return this.parseBorrowRate (this.extend (response as Dict, { 'token': currency['id'] }), currency) as CrossBorrowRate;
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#tokenIndexToCurrencyCode
     * @description resolves the index of a spot token, as used by the borrow/lend endpoints, to its unified currency code
     * @param {string} tokenIndex the index of the token
     * @returns {string} the unified currency code
     */
    tokenIndexToCurrencyCode (tokenIndex: Str): Str {
        const cachedCurrencies = this.safeDict (this.options, 'cachedCurrenciesById', {});
        const tokenName = this.safeString (cachedCurrencies, tokenIndex);
        if (tokenName !== undefined) {
            return this.safeCurrencyCode (tokenName);
        }
        // the cache is filled by fetchCurrencies, look the index of the spot token up in the currencies when they were set from elsewhere
        const currencies: Dict = this.currencies;
        const codes = Object.keys (currencies);
        for (let i = 0; i < codes.length; i++) {
            const code = codes[i];
            const currency = this.safeDict (currencies, code, {});
            const currencyInfo = this.safeDict (currency, 'info', {});
            if (this.safeString (currencyInfo, 'index') === tokenIndex) {
                return code;
            }
        }
        return this.safeCurrencyCode (tokenIndex);
    }

    override parseBorrowRate (info: Dict | List, currency: Currency = undefined): Dict {
        //
        //     {
        //         "token": "0",
        //         "borrowYearlyRate": "0.05",
        //         "supplyYearlyRate": "0.0249808267",
        //         "balance": "284714721.5832400322",
        //         "utilization": "0.5551294814",
        //         "oraclePx": "1.0",
        //         "ltv": "0.0",
        //         "totalSupplied": "639994288.7804760933",
        //         "totalBorrowed": "355279697.6056296229"
        //     }
        //
        return {
            'currency': this.tokenIndexToCurrencyCode (this.safeString (info, 'token')),
            'rate': this.safeNumber (info, 'borrowYearlyRate'),
            'period': 31536000000, // the rate is yearly
            'timestamp': undefined,
            'datetime': undefined,
            'info': info,
        };
    }

    /**
     * @method
     * @name hyperliquid#fetchBorrowInterest
     * @description fetch the interest owed by the user for the currencies borrowed from the borrow/lend protocol
     * @see https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint#query-borrow-lend-user-state
     * @param {string} [code] unified currency code
     * @param {string} [symbol] not used by hyperliquid fetchBorrowInterest
     * @param {int} [since] not used by hyperliquid fetchBorrowInterest, the exchange returns the current state only
     * @param {int} [limit] the maximum number of structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address, will default to this.walletAddress if not provided
     * @returns {object[]} a list of [borrow interest structures]{@link https://docs.ccxt.com/?id=borrow-interest-structure}
     */
    override async fetchBorrowInterest (code: Str = undefined, symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<BorrowInterest[]> {
        if (this.markets === undefined) {
            await this.loadMarkets ();
        }
        const [ userAddress, paramsPublicAddress ] = this.handlePublicAddress ('fetchBorrowInterest', params);
        const request: Dict = {
            'type': 'borrowLendUserState',
            'user': userAddress,
        };
        const response = await this.publicPostInfo (this.extend (request, paramsPublicAddress));
        //
        //     {
        //         "tokenToState": [
        //             [
        //                 0,
        //                 {
        //                     "borrow": { "basis": "100.0", "value": "100.25" },
        //                     "supply": { "basis": "0.0", "value": "0.0" }
        //                 }
        //             ]
        //         ],
        //         "health": "healthy",
        //         "healthFactor": null
        //     }
        //
        const tokenToState = this.safeList (response, 'tokenToState', []);
        const interests: List = [];
        for (let i = 0; i < tokenToState.length; i++) {
            const tokenState = this.safeList (tokenToState, i, []);
            const state = this.safeDict (tokenState, 1, {});
            const borrow = this.safeDict (state, 'borrow', {});
            // tokens that are only supplied have nothing borrowed
            if (Precise.stringGt (this.safeString (borrow, 'value', '0'), '0')) {
                interests.push (this.extend (state, { 'token': this.safeString (tokenState, 0) }));
            }
        }
        const parsed = this.parseBorrowInterests (interests);
        return this.filterByCurrencySinceLimit (parsed, code, undefined, limit) as BorrowInterest[];
    }

    override parseBorrowInterest (info: Dict, market: Market = undefined): BorrowInterest {
        //
        //     {
        //         "token": "0",
        //         "borrow": { "basis": "100.0", "value": "100.25" },
        //         "supply": { "basis": "0.0", "value": "0.0" }
        //     }
        //
        const borrow = this.safeDict (info, 'borrow', {});
        const borrowed = this.safeString (borrow, 'value');
        // the basis is the amount borrowed, the value includes the interest accrued since
        const interest = Precise.stringSub (borrowed, this.safeString (borrow, 'basis'));
        return {
            'info': info,
            'symbol': undefined,
            'currency': this.tokenIndexToCurrencyCode (this.safeString (info, 'token')),
            'interest': this.parseNumber (interest),
            'interestRate': undefined,
            'amountBorrowed': this.parseNumber (borrowed),
            'marginMode': 'cross',
            'timestamp': undefined,
            'datetime': undefined,
        } as BorrowInterest;
    }

    /**
     * @method
     * @name hyperliquid#createSubAccount
     * @description creates a sub-account under the main account
     * @param {string} name the name of the sub-account
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiresAfter] time in ms after which the sub-account will expire
     * @returns {object} a response object
     */
    override async createSubAccount (name: string, params: Dict = {}): Promise<Dict> {
        const nonce = this.incrementingNonce ();
        const request: Dict = {
            'nonce': nonce,
        };
        const action: Dict = {
            'type': 'createSubAccount',
            'name': name,
        };
        const expiresAfter = this.safeInteger (params, 'expiresAfter');
        if (expiresAfter !== undefined) {
            request['expiresAfter'] = expiresAfter;
        }
        const signature = await this.l1ActionSignature (action, nonce, undefined, expiresAfter);
        request['action'] = action;
        request['signature'] = signature;
        const response = await this.privatePostExchange (this.extend (request, this.omit (params, 'expiresAfter')));
        return response;
    }

    extractTypeFromDelta (data: Dict[]): Dict[] {
        const records: Dict[] = [];
        for (let i = 0; i < data.length; i++) {
            const record = this.safeDict (data, i, {});
            const delta = this.safeDict (record, 'delta', {});
            record['type'] = delta['type'];
            records.push (record);
        }
        return records;
    }

    formatVaultAddress (address: Str = undefined): Str {
        if (address === undefined) {
            return undefined;
        }
        if (address.startsWith ('0x')) {
            return address.replace ('0x', '');
        }
        return address;
    }

    handlePublicAddress (methodName: string, params: Dict): [Str, Dict] {
        const [ user, paramsAddress ] = this.handleOptionalPublicAddress (methodName, params);
        if (user === undefined) {
            throw new ArgumentsRequired (this.id + ' ' + methodName + '() requires a user parameter inside \'params\' or the wallet address set');
        }
        return [ user, paramsAddress ];
    }

    /**
     * @method
     * @ignore
     * @name hyperliquid#handleOptionalPublicAddress
     * @description resolves the user address from params, the method's options or the wallet address, like handlePublicAddress, but returns undefined instead of throwing when none is set
     * @param {string} methodName the unified method whose options are read
     * @param {object} params extra parameters specific to the exchange API endpoint
     * @param {string} [params.user] user address
     * @param {string} [params.subAccountAddress] sub account user address
     * @param {string} [params.address] user address
     * @returns {Array} the user address or undefined, and the params without the address keys that were read
     */
    handleOptionalPublicAddress (methodName: string, params: Dict): [Str, Dict] {
        const [ userAux, paramsUser ] = this.handleOptionStringAndParams2 (params, methodName, 'user', 'subAccountAddress');
        const [ user, paramsAddress ] = this.handleOptionStringAndParams (paramsUser, methodName, 'address', userAux);
        if ((user !== undefined) && (user !== '')) {
            return [ user, paramsAddress ];
        }
        if ((this.walletAddress !== undefined) && (this.walletAddress !== '')) {
            return [ this.walletAddress, paramsAddress ];
        }
        return [ undefined, paramsAddress ];
    }

    coinToMarketId (coin: Str): Str {
        // handle also hip3 tokens like flx:CRCL
        if (coin === undefined) {
            return undefined;
        }
        const hi3TokensByname = this.safeDict (this.options, 'hip3TokensByName', {});
        const hip3Dict = this.safeDict (hi3TokensByname, coin);
        if (hip3Dict !== undefined) {
            const quote = this.safeString (hip3Dict, 'quote', 'USDC');
            const code = this.safeString (hip3Dict, 'code', coin);
            if (code !== undefined) {
                return code + '/' + quote + ':' + quote;
            }
            return undefined;
        }
        if (coin.indexOf ('/') > -1 || coin.indexOf ('@') > -1) {
            return coin; // spot
        }
        // hip3
        let coinId = coin;
        if (coin.indexOf (':') > -1) {
            coinId = coin.replace (':', '-');
        }
        const currencyCode = this.safeCurrencyCode (coinId);
        if (currencyCode !== undefined) {
            return currencyCode + '/USDC:USDC';
        }
        return undefined;
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | string | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if ((response === undefined) || (response === null)) {
            return undefined; // fallback to default error handler
        }
        // {"status":"err","response":"User or API Wallet 0xb8a6f8b26223de27c31938d56e470a5b832703a5 does not exist."}
        //
        //     {
        //         status: 'ok',
        //         response: { type: 'order', data: { statuses: [ { error: 'Insufficient margin to place order. asset=4' } ] } }
        //     }
        // {"status":"ok","response":{"type":"order","data":{"statuses":[{"error":"Insufficient margin to place order. asset=84"}]}}}
        //
        // {"status":"unknownOid"}
        //
        const status = this.safeString (response, 'status', '');
        const error = this.safeString (response, 'error');
        let message: Str = undefined;
        if (status === 'err') {
            message = this.safeString (response, 'response');
        } else if (status === 'unknownOid') {
            throw new OrderNotFound (this.id + ' ' + body); // {"status":"unknownOid"}
        } else if (error !== undefined) {
            message = error;
        } else {
            const responsePayload = this.safeDict (response, 'response', {});
            const data = this.safeDict (responsePayload, 'data', {});
            const statuses: Dict[] = this.safeList (data, 'statuses', []);
            for (let i = 0; i < statuses.length; i++) {
                const statusError = this.safeString (statuses[i], 'error');
                if (statusError !== undefined) {
                    message = statusError;
                    break;
                }
            }
            if ('status' in data) {
                const errorStatus = this.safeDict (data, 'status', {});
                const errorMsg = this.safeString (errorStatus, 'error');
                if (errorStatus !== undefined) {
                    message = errorMsg;
                }
            }
        }
        const feedback = this.id + ' ' + body;
        const nonEmptyMessage = ((message !== undefined) && (message !== ''));
        if (nonEmptyMessage) {
            this.throwExactlyMatchedException (this.exceptions['exact'], message, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
        }
        if (nonEmptyMessage) {
            throw new ExchangeError (feedback); // unknown message
        }
        return undefined;
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        const apiUrl = this.safeString (this.urls['api'], apiName);
        if (apiUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for this endpoint');
        }
        const url = this.implodeHostname (apiUrl) + '/' + path;
        const isPost = (method === 'POST');
        let requestHeaders: NullableDict = undefined;
        if (isPost) {
            requestHeaders = {
                'Content-Type': 'application/json',
            };
        }
        let requestBody: Str = undefined;
        if (isPost) {
            requestBody = this.json (params);
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }

    override calculateRateLimiterCost (api: string[], method: string, path: string, params: Dict, config: Dict = {}): Num {
        const type = this.safeString (params, 'type');
        if (('byType' in config) && (type !== undefined)) {
            const byType = this.safeDict (config, 'byType', {});
            if (type in byType) {
                return byType[type];
            }
        }
        return this.safeNumber (config, 'cost', 1);
    }

    parseCreateEditOrderArgs (id: Str, symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): [Dict, Dict] {
        const market = this.market (symbol);
        const [ vaultAddressOption, params2 ] = this.handleOptionStringAndParams2 (params, 'createOrder', 'vaultAddress', 'subAccountAddress');
        const vaultAddress: Str = this.formatVaultAddress (vaultAddressOption);
        const symbolValue: string = market['symbol'];
        const order: Dict = {
            'symbol': symbolValue,
            'type': type,
            'side': side,
            'amount': amount,
            'price': price,
            'params': this.omit (params2, 'expiresAfter'),
        };
        const globalParams: Dict = {};
        const expiresAfter = this.safeInteger (params2, 'expiresAfter');
        if (expiresAfter !== undefined) {
            globalParams['expiresAfter'] = expiresAfter;
        }
        if (vaultAddress !== undefined) {
            globalParams['vaultAddress'] = vaultAddress;
        }
        if (id !== undefined) {
            order['id'] = id;
        }
        return [ order, globalParams ];
    }

    /**
     * @ignore
     * @method
     * @description narrows an info endpoint response for a request type that answers with a JSON array
     * @param {object|object[]|string} response the info endpoint response
     * @returns {object[]} the response array, or an empty array for any other response
     */
    infoList (response: Dict | List | string): Dict[] {
        let result: Dict[] = [];
        if (Array.isArray (response)) {
            result = response;
        }
        return result;
    }
}
