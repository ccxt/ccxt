
//  ---------------------------------------------------------------------------

import { ed25519 } from '@noble/curves/ed25519.js';
import Exchange from './abstract/parcl.js';
import { ExchangeError, ArgumentsRequired, InvalidOrder, OrderNotFound, BadRequest, BadSymbol, InsufficientFunds, PermissionDenied, AccountNotEnabled, RateLimitExceeded, ExchangeNotAvailable, RequestTimeout, NotSupported, AuthenticationError, InvalidNonce } from './base/errors.js';
import { Precise } from './base/Precise.js';
import { TICK_SIZE } from './base/functions/number.js';
import { eddsa } from './base/functions/crypto.js';
import type { Market, Balances, BalanceAccount, Int, OrderBook, OHLCV, Str, Order, OrderType, OrderSide, Trade, Strings, Position, Dict, NullableDict, Num, Bool, int, TradingFees, FundingRates, FundingRate, FundingRateHistory, OpenInterests, OpenInterest, Ticker, Tickers, Endpoint, List, MarginModification, Status } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class parcl
 * @augments Exchange
 */
export default class parcl extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'parcl',
            'name': 'Parcl',
            'countries': [ ],
            'version': 'v1',
            'rateLimit': 100,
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
                'addMargin': true,
                'borrowCrossMargin': false,
                'borrowIsolatedMargin': false,
                'cancelAllOrders': true,
                'cancelAllOrdersAfter': false,
                'cancelOrder': true,
                'cancelOrders': false,
                'closeAllPositions': false,
                'closePosition': false,
                'createMarketBuyOrderWithCost': false,
                'createMarketOrder': true,
                'createMarketOrderWithCost': false,
                'createMarketSellOrderWithCost': false,
                'createOrder': true,
                'createOrders': false,
                'createOrderWithTakeProfitAndStopLoss': true,
                'createReduceOnlyOrder': true,
                'createStopOrder': true,
                'deposit': false,
                'editOrder': true,
                'editOrders': false,
                'fetchAccounts': false,
                'fetchBalance': true,
                'fetchBorrowInterest': false,
                'fetchBorrowRateHistories': false,
                'fetchBorrowRateHistory': false,
                'fetchCanceledAndClosedOrders': false,
                'fetchCanceledOrders': false,
                'fetchClosedOrders': false,
                'fetchCrossBorrowRate': false,
                'fetchCrossBorrowRates': false,
                'fetchCurrencies': false,
                'fetchDepositAddress': false,
                'fetchDepositAddresses': false,
                'fetchDeposits': false,
                'fetchDepositWithdrawFee': false,
                'fetchDepositWithdrawFees': false,
                'fetchFundingHistory': false,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchFundingRates': true,
                'fetchIndexOHLCV': true,
                'fetchIsolatedBorrowRate': false,
                'fetchIsolatedBorrowRates': false,
                'fetchLedger': false,
                'fetchLeverage': false,
                'fetchLeverageTiers': false,
                'fetchLiquidations': false,
                'fetchMarginMode': false,
                'fetchMarketLeverageTiers': false,
                'fetchMarkets': true,
                'fetchMarkOHLCV': false,
                'fetchMyLiquidations': false,
                'fetchMyTrades': false,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenInterestHistory': false,
                'fetchOpenInterests': true,
                'fetchOpenOrders': true,
                'fetchOrder': false,
                'fetchOrderBook': true,
                'fetchOrders': false,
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
                'fetchTradingFee': false,
                'fetchTradingFees': true,
                'fetchTransfer': false,
                'fetchTransfers': false,
                'fetchWithdrawal': false,
                'fetchWithdrawals': false,
                'reduceMargin': true,
                'repayCrossMargin': false,
                'repayIsolatedMargin': false,
                'sandbox': true,
                'setLeverage': false,
                'setMarginMode': false,
                'setPositionMode': false,
                'transfer': false,
                'withdraw': false,
            },
            'timeframes': {
                '1d': '1d',
            },
            'urls': {
                'logo': 'https://docs.v4.parcl.co/apple-touch-icon.png',
                'api': {
                    'public': 'https://validator.v4.parcl.co',
                    'private': 'https://validator.v4.parcl.co',
                    'rest': 'https://api.v4.parcl.co',
                },
                'test': {
                    'public': 'https://v4-api.dev.parcllabs.com',
                    'private': 'https://v4-api.dev.parcllabs.com',
                    'rest': 'https://v4-rest-api.dev.parcllabs.com',
                },
                'www': 'https://v4.parcl.co',
                'doc': [
                    'https://docs.v4.parcl.co',
                    'https://docs.v4.parcl.co/api/rest',
                ],
                'fees': 'https://docs.v4.parcl.co/trading/fees',
            },
            'api': {
                'public': {
                    'get': {
                        'v1/node/info': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets': { 'cost': 1 } as Endpoint<List>,
                        'v1/markets/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/orderbook': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/trades': { 'cost': 1 } as Endpoint<List>,
                        'v1/markets/{id}/funding': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oracle/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oracle/{id}/history': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/fee-tiers': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/accounts/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/accounts/{id}/positions': { 'cost': 1 } as Endpoint<List>,
                        'v1/accounts/{id}/orders': { 'cost': 1 } as Endpoint<List>,
                        'v1/accounts/by-owner/{pubkey}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'post': {
                        'v1/tx': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'rest': {
                    'get': {
                        'v1/markets/{id}/funding-history': { 'cost': 1 } as Endpoint<List>,
                    },
                },
            },
            'fees': {
                'swap': {
                    'taker': this.parseNumber ('0.001'),
                    'maker': this.parseNumber ('0.0001'),
                },
            },
            'requiredCredentials': {
                'apiKey': false,
                'secret': false,
                'uid': false, // numeric Parcl account_id (can also be passed via options['accountId'] or params['accountId'])
                'walletAddress': false, // 32-byte hex Ed25519 signer public key (optional when privateKey is a 128-hex keypair)
                'privateKey': true, // 32-byte hex Ed25519 agent or owner private key seed (64 hex chars, optional 0x prefix)
            },
            'exceptions': {
                'exact': {
                    'request_budget_exhausted': RateLimitExceeded,
                    'congestion_quota_exhausted': RateLimitExceeded,
                    'known_signer_not_ready': RateLimitExceeded,
                    'mempool_admission_throttled': RateLimitExceeded,
                    'account_pending_activation': AccountNotEnabled,
                    'KnownSignerNotReady': RateLimitExceeded,
                    '400': BadRequest,
                    '401': AuthenticationError,
                    '403': PermissionDenied,
                    '404': BadRequest,
                    '429': RateLimitExceeded,
                    '500': ExchangeNotAvailable,
                    '503': ExchangeNotAvailable,
                    '504': RequestTimeout,
                },
                'broad': {
                    'invalid signature': AuthenticationError,
                    'not authorized': PermissionDenied,
                    'unauthorized': PermissionDenied,
                    'insufficient margin': InsufficientFunds,
                    'insufficient': InsufficientFunds,
                    'order not found': OrderNotFound,
                    'market not found': BadSymbol,
                    'not found': BadRequest,
                    'stale nonce': InvalidNonce,
                    'duplicate nonce': InvalidNonce,
                    'nonce': InvalidNonce,
                    'price band': InvalidOrder,
                    'post-only': InvalidOrder,
                    'reduce-only': InvalidOrder,
                    'tick': InvalidOrder,
                    'isolated': InvalidOrder,
                    'open interest': InvalidOrder,
                    'exchange paused': ExchangeNotAvailable,
                    'oracle': ExchangeNotAvailable,
                    'rate limit': RateLimitExceeded,
                    'timeout': RequestTimeout,
                },
            },
            'precisionMode': TICK_SIZE,
            'commonCurrencies': { },
            'options': {
                'accountId': undefined,
                'signerPublicKey': undefined,
                'sandboxMode': false,
                'mainnetChainId': 'parcl-v4:mainnet:chain-1',
                'testnetChainId': 'parcl-v4:devnet:chain-2',
                'defaultType': 'swap',
                'defaultMarginMode': 'cross',
                'lastNonce': undefined,
            },
            'features': {
                'default': {
                    'sandbox': true,
                    'createOrder': {
                        'marginMode': true,
                        'triggerPrice': true,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': true,
                        'takeProfitPrice': true,
                        'attachedStopLossTakeProfit': {
                            'triggerPriceType': {
                                'last': false,
                                'mark': false,
                                'index': false,
                            },
                            'triggerPrice': true,
                            'type': false,
                            'price': false,
                        },
                        'timeInForce': {
                            'IOC': true,
                            'FOK': true,
                            'PO': true,
                            'GTD': false,
                        },
                        'hedged': false,
                        'trailing': false,
                        'leverage': true,
                        'marketBuyByCost': false,
                        'marketBuyRequiresPrice': false,
                        'selfTradePrevention': false,
                        'iceberg': false,
                    },
                    'createOrders': undefined,
                    'editOrder': {
                        'side': false,
                        'type': false,
                    },
                    'fetchMyTrades': undefined,
                    'fetchOrder': undefined,
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': undefined,
                        'trigger': true,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': undefined,
                    'fetchClosedOrders': undefined,
                    'fetchOHLCV': {
                        'limit': 366,
                    },
                },
                'spot': undefined,
                'swap': {
                    'linear': {
                        'extends': 'default',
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

    override setSandboxMode (enabled: boolean): void {
        super.setSandboxMode (enabled);
        this.options['sandboxMode'] = enabled;
    }

    isSandbox (): boolean {
        if (this.isSandboxModeEnabled) {
            return true;
        }
        return this.safeBool (this.options, 'sandboxMode', false);
    }

    getChainId (): string {
        if (this.isSandbox ()) {
            return this.safeString (this.options, 'testnetChainId', 'parcl-v4:devnet:chain-2');
        }
        return this.safeString (this.options, 'mainnetChainId', 'parcl-v4:mainnet:chain-1');
    }

    scaleDown (value: Str, divisor: string): Str {
        if (value === undefined) {
            return undefined;
        }
        return Precise.stringDiv (value, divisor);
    }

    scalePrice (value: Str): Str {
        return this.scaleDown (value, '100000000');
    }

    scaleSize (value: Str): Str {
        return this.scaleDown (value, '1000000');
    }

    scaleUsdc (value: Str): Str {
        return this.scaleDown (value, '1000000');
    }

    scaleFundingRate (value: Str): Str {
        return this.scaleDown (value, '1000000000');
    }

    scaleUpToInt (value: Str, multiplier: string): int {
        const scaled = Precise.stringMul (value, multiplier);
        if (scaled === undefined) {
            throw new InvalidOrder (this.id + ' scaleUpToInt() invalid numeric value');
        }
        const parts = scaled.split ('.');
        return this.parseToInt (parts[0]);
    }

    stripHexPrefix (hex: string): string {
        if (hex.startsWith ('0x') || hex.startsWith ('0X')) {
            return hex.slice (2);
        }
        return hex;
    }

    hexToByteArray (hex: string): int[] {
        const stripped = this.stripHexPrefix (hex);
        const clean = stripped.toLowerCase ();
        const hexMap: Dict = {
            '0': 0,
            '1': 1,
            '2': 2,
            '3': 3,
            '4': 4,
            '5': 5,
            '6': 6,
            '7': 7,
            '8': 8,
            '9': 9,
            'a': 10,
            'b': 11,
            'c': 12,
            'd': 13,
            'e': 14,
            'f': 15,
        };
        const result: int[] = [];
        const cleanLength = clean.length;
        for (let i = 0; i < cleanLength; i += 2) {
            const nextIdx = i + 1;
            const endIdx = i + 2;
            const hiChar = clean.slice (i, nextIdx);
            const loChar = clean.slice (nextIdx, endIdx);
            const hi = this.safeInteger (hexMap, hiChar);
            const lo = this.safeInteger (hexMap, loChar);
            if ((hi === undefined) || (lo === undefined)) {
                throw new AuthenticationError (this.id + ' invalid hex string');
            }
            result.push ((hi * 16) + lo);
        }
        return result;
    }

    getAccountId (methodName: string, params: Dict): [int, Dict] {
        const [ accountIdStr, paramsOmitted ] = this.handleParamString2 (params, 'accountId', 'account_id', undefined);
        if (accountIdStr !== undefined) {
            return [ this.parseToInt (accountIdStr), paramsOmitted ];
        }
        const optionAccountId = this.safeString (this.options, 'accountId');
        if (optionAccountId !== undefined) {
            return [ this.parseToInt (optionAccountId), paramsOmitted ];
        }
        if ((this.uid !== undefined) && (this.uid !== '')) {
            return [ this.parseToInt (this.uid), paramsOmitted ];
        }
        throw new ArgumentsRequired (this.id + ' ' + methodName + '() requires an account id via exchange.uid, exchange.options["accountId"], or params["accountId"]');
    }

    getSignerPublicKeyHex (cleanPrivateKey: string, params: Dict): string {
        const paramKey = this.safeString (params, 'signerPublicKey');
        if (paramKey !== undefined) {
            return this.stripHexPrefix (paramKey);
        }
        if ((this.walletAddress !== undefined) && (this.walletAddress !== '')) {
            return this.stripHexPrefix (this.walletAddress);
        }
        const optionKey = this.safeString (this.options, 'signerPublicKey');
        if (optionKey !== undefined) {
            return this.stripHexPrefix (optionKey);
        }
        const keyLength = cleanPrivateKey.length;
        if (keyLength === 128) {
            return cleanPrivateKey.slice (64, 128);
        }
        throw new ArgumentsRequired (this.id + ' requires a 32-byte Ed25519 public key in exchange.walletAddress (or exchange.options["signerPublicKey"]), or a 128-hex keypair in exchange.privateKey');
    }

    allocateNonce (params: Dict): int {
        const explicitNonce = this.safeInteger (params, 'nonce');
        if (explicitNonce !== undefined) {
            return explicitNonce;
        }
        let nonce = this.milliseconds ();
        const lastNonce = this.safeInteger (this.options, 'lastNonce');
        if ((lastNonce !== undefined) && (nonce <= lastNonce)) {
            nonce = lastNonce + 1;
        }
        this.options['lastNonce'] = nonce;
        return nonce;
    }

    buildSignedTransaction (transaction: Dict, params: Dict = {}): Dict {
        this.checkRequiredCredentials ();
        const chainId = this.getChainId ();
        const nonce = this.allocateNonce (params);
        const defaultTimestamp = this.parseToInt (nonce / 1000);
        const timestamp = this.safeInteger (params, 'timestamp', defaultTimestamp);
        const message = this.json ([ chainId, transaction, nonce, timestamp ]);
        const messageBytes = this.encode (message);
        const cleanPrivateKey = this.stripHexPrefix (this.privateKey);
        const seedHex = cleanPrivateKey.slice (0, 64);
        const seedBytes = this.base16ToBinary (seedHex);
        const signatureBase64 = eddsa (messageBytes, seedBytes, ed25519);
        const signatureBinary = this.base64ToBinary (signatureBase64);
        const signatureHex = this.binaryToBase16 (signatureBinary);
        const signatureBytes = this.hexToByteArray (signatureHex);
        const signerHex = this.getSignerPublicKeyHex (cleanPrivateKey, params);
        const signerBytes = this.hexToByteArray (signerHex);
        return {
            'chain_id': chainId,
            'nonce': nonce,
            'signature': signatureBytes,
            'signer': signerBytes,
            'timestamp': timestamp,
            'transaction': transaction,
        };
    }

    /**
     * @method
     * @name parcl#fetchStatus
     * @description the latest known information on the availability of the exchange API
     * @see https://docs.v4.parcl.co/api/rest#get-v1nodeinfo
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure]{@link https://docs.ccxt.com/?id=exchange-status-structure}
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const response = await this.publicGetV1NodeInfo (params);
        //
        //     {
        //         "protocol_version": 86,
        //         "binary_version": 86,
        //         "block_height": 48216071,
        //         "block_timestamp": 1798652360591,
        //         "chain_id": "parcl-v4:mainnet:chain-1",
        //         "exchange_paused": false,
        //         "liquidations_enabled": true,
        //         "capabilities": {
        //             "accountScopedCancelAll": true,
        //             "setOwnReferrer": true
        //         }
        //     }
        //
        const paused = this.safeBool (response, 'exchange_paused', false);
        const status = paused ? 'maintenance' : 'ok';
        const updated = this.safeInteger (response, 'block_timestamp');
        return {
            'status': status,
            'updated': updated,
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name parcl#fetchTime
     * @description fetches the current integer timestamp in milliseconds from the exchange server
     * @see https://docs.v4.parcl.co/api/rest#get-v1nodeinfo
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current integer timestamp in milliseconds from the exchange server
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.publicGetV1NodeInfo (params);
        return this.safeInteger (response, 'block_timestamp');
    }

    /**
     * @method
     * @name parcl#fetchMarkets
     * @description retrieves data on all markets for parcl
     * @see https://docs.v4.parcl.co/api/rest#get-v1markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const response = await this.publicGetV1Markets (params);
        //
        //     [
        //         {
        //             "marketId": 65537,
        //             "name": "NYC",
        //             "status": "Active",
        //             "markPrice": "44498026008",
        //             "bestBid": "44318000000",
        //             "bestAsk": "44679000000",
        //             "oraclePrice": "44648000000",
        //             "oracleStatus": "Active",
        //             "fundingRate": "-38244",
        //             "openInterestLong": "101121",
        //             "openInterestShort": "101121",
        //             "maxOpenInterest": "209582093",
        //             "initialMarginRatioBps": 1000,
        //             "maintenanceMarginRatioBps": 500,
        //             "tickSize": "1000000",
        //             "lastFundingTimestamp": 1798650925083,
        //             "fundingIntervalSecs": 3600,
        //             "assetClass": "RealEstate",
        //             "priceBandBps": 1000,
        //             "marginTiers": [
        //                 {
        //                     "notionalFloor": "0",
        //                     "maxLeverage": 10,
        //                     "maintenanceMarginRatioBps": 500,
        //                     "maintenanceDeduction": "0"
        //                 }
        //             ],
        //             "isolatedOnly": false
        //         }
        //     ]
        //
        return this.parseMarkets (response);
    }

    override parseMarket (market: Dict): Market {
        const id = this.safeString (market, 'marketId');
        const name = this.safeString (market, 'name');
        let baseId = name;
        if (baseId !== undefined) {
            baseId = baseId.replace ('-PERP', '');
        }
        const baseUpper = (baseId !== undefined) ? baseId.toUpperCase () : undefined;
        const base = this.safeCurrencyCode (baseUpper);
        const quoteId = 'USDC';
        const settleId = 'USDC';
        const quote = this.safeCurrencyCode (quoteId);
        const settle = this.safeCurrencyCode (settleId);
        if ((base === undefined) || (quote === undefined) || (settle === undefined)) {
            return undefined;
        }
        const symbol = base + '/' + quote + ':' + settle;
        const status = this.safeString (market, 'status');
        const active = (status === 'Active');
        const tickSizeRaw = this.safeString (market, 'tickSize');
        const pricePrecision = this.parseNumber (this.scalePrice (tickSizeRaw));
        const amountPrecision = this.parseNumber ('0.000001');
        const isolatedOnly = this.safeBool (market, 'isolatedOnly', false);
        const assetClass = this.safeString (market, 'assetClass');
        let taker = this.parseNumber ('0.001');
        const maker = this.parseNumber ('0.0001');
        if (assetClass === 'Crypto') {
            taker = this.parseNumber ('0.0005');
        }
        const marginTiers = this.safeList (market, 'marginTiers', []);
        const firstTier = this.safeDict (marginTiers, 0, {});
        let maxLeverage = this.safeInteger (firstTier, 'maxLeverage');
        if (maxLeverage === undefined) {
            const imrBps = this.safeString (market, 'initialMarginRatioBps');
            if ((imrBps !== undefined) && Precise.stringGt (imrBps, '0')) {
                maxLeverage = this.parseToInt (Precise.stringDiv ('10000', imrBps, 0));
            }
        }
        const maxOpenInterest = this.parseNumber (this.scaleSize (this.safeString (market, 'maxOpenInterest')));
        return this.safeMarketStructure ({
            'id': id,
            'symbol': symbol,
            'base': base,
            'quote': quote,
            'settle': settle,
            'baseId': name,
            'quoteId': quoteId,
            'settleId': settleId,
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
            'taker': taker,
            'maker': maker,
            'contractSize': this.parseNumber ('1'),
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
                    'min': 1,
                    'max': maxLeverage,
                },
                'amount': {
                    'min': amountPrecision,
                    'max': maxOpenInterest,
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
            'marginModes': {
                'cross': !isolatedOnly,
                'isolated': true,
            },
            'info': market,
        });
    }

    /**
     * @method
     * @name parcl#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://docs.v4.parcl.co/api/rest#get-v1marketsid
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        const response = await this.publicGetV1MarketsId (this.extend (request, params));
        return this.parseTicker (response, market);
    }

    /**
     * @method
     * @name parcl#fetchTickers
     * @description fetches price tickers for multiple markets
     * @see https://docs.v4.parcl.co/api/rest#get-v1markets
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        await this.loadMarkets ();
        const symbolsNormalized = this.marketSymbols (symbols);
        const response = await this.publicGetV1Markets (params);
        return this.parseTickers (response, symbolsNormalized);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'marketId');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const timestamp = this.safeInteger (ticker, 'lastOracleTimestamp');
        const markPrice = this.scalePrice (this.safeString (ticker, 'markPrice'));
        const indexPrice = this.scalePrice (this.safeString (ticker, 'oraclePrice'));
        const bid = this.scalePrice (this.safeString (ticker, 'bestBid'));
        const ask = this.scalePrice (this.safeString (ticker, 'bestAsk'));
        return this.safeTicker ({
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': bid,
            'bidVolume': undefined,
            'ask': ask,
            'askVolume': undefined,
            'vwap': undefined,
            'open': undefined,
            'close': markPrice,
            'last': markPrice,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'markPrice': markPrice,
            'indexPrice': indexPrice,
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name parcl#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://docs.v4.parcl.co/api/rest#get-v1marketsidorderbook
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} A dictionary of [order book structures]{@link https://docs.ccxt.com/?id=order-book-structure} indexed by market symbols
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        const response = await this.publicGetV1MarketsIdOrderbook (this.extend (request, params));
        //
        //     {
        //         "marketId": 65537,
        //         "bids": [ { "price": "44318000000", "size": "176478", "orderCount": 1 } ],
        //         "asks": [ { "price": "44679000000", "size": "117241", "orderCount": 1 } ]
        //     }
        //
        const rawBids = this.safeList (response, 'bids', []);
        const rawAsks = this.safeList (response, 'asks', []);
        const bids = [];
        const asks = [];
        for (let i = 0; i < rawBids.length; i++) {
            const entry = this.safeDict (rawBids, i, {});
            const price = this.scalePrice (this.safeString (entry, 'price'));
            const size = this.scaleSize (this.safeString (entry, 'size'));
            bids.push ([ price, size ]);
        }
        for (let i = 0; i < rawAsks.length; i++) {
            const entry = this.safeDict (rawAsks, i, {});
            const price = this.scalePrice (this.safeString (entry, 'price'));
            const size = this.scaleSize (this.safeString (entry, 'size'));
            asks.push ([ price, size ]);
        }
        const scaledBook: Dict = {
            'bids': bids,
            'asks': asks,
        };
        const orderbook = this.parseOrderBook (scaledBook, market['symbol'], undefined, 'bids', 'asks', 0, 1);
        if (limit !== undefined) {
            orderbook['bids'] = this.arraySlice (orderbook['bids'], 0, limit);
            orderbook['asks'] = this.arraySlice (orderbook['asks'], 0, limit);
        }
        return orderbook;
    }

    /**
     * @method
     * @name parcl#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://docs.v4.parcl.co/api/rest#get-v1marketsidtrades
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {Trade[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=public-trades}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        const response = await this.publicGetV1MarketsIdTrades (this.extend (request, params));
        //
        //     [
        //         {
        //             "price": "44778000000",
        //             "size": "5128",
        //             "side": "Short",
        //             "timestamp": 1798356193871,
        //             "taker_order_id": 11211046,
        //             "maker_order_id": 11210912,
        //             "taker_fee": "1837",
        //             "maker_fee": "0",
        //             "tx_hash": "a453a924d0bb2f71beac84e09a885c7e22a5625e19cc0172148d505a1f74bd62"
        //         }
        //     ]
        //
        return this.parseTrades (response, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        const timestamp = this.safeInteger (trade, 'timestamp');
        const price = this.scalePrice (this.safeString (trade, 'price'));
        const amount = this.scaleSize (this.safeString (trade, 'size'));
        const rawSide = this.safeString (trade, 'side');
        let side: Str = undefined;
        if (rawSide === 'Long') {
            side = 'buy';
        } else if (rawSide === 'Short') {
            side = 'sell';
        }
        const marketId = this.safeString2 (trade, 'marketId', 'market_id');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const id = this.safeString (trade, 'tx_hash');
        const orderId = this.safeString (trade, 'taker_order_id');
        const takerFee = this.scaleUsdc (this.safeString (trade, 'taker_fee'));
        let fee: NullableDict = undefined;
        if (takerFee !== undefined) {
            fee = {
                'cost': takerFee,
                'currency': 'USDC',
                'rate': undefined,
            };
        }
        return this.safeTrade ({
            'info': trade,
            'id': id,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': symbol,
            'order': orderId,
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': fee,
        }, marketResolved);
    }

    /**
     * @method
     * @name parcl#fetchFundingRate
     * @description fetch the current funding rate for a market
     * @see https://docs.v4.parcl.co/api/rest#get-v1marketsidfunding
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [funding rate structure]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        const response = await this.publicGetV1MarketsIdFunding (this.extend (request, params));
        //
        //     {
        //         "marketId": 65537,
        //         "fundingRate": "-38289",
        //         "cumulativeFunding": "515848566600000000",
        //         "lastFundingTimestamp": 1798650925083,
        //         "fundingIntervalSecs": 3600,
        //         "maxFundingRateBps": 50,
        //         "premiumMultiplierBps": 2500
        //     }
        //
        return this.parseFundingRate (response, market);
    }

    /**
     * @method
     * @name parcl#fetchFundingRates
     * @description fetch the current funding rates for multiple markets
     * @see https://docs.v4.parcl.co/api/rest#get-v1markets
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-structure}
     */
    override async fetchFundingRates (symbols: Strings = undefined, params: Dict = {}): Promise<FundingRates> {
        await this.loadMarkets ();
        const symbolsNormalized = this.marketSymbols (symbols);
        const response = await this.publicGetV1Markets (params);
        return this.parseFundingRates (response, symbolsNormalized);
    }

    override parseFundingRate (info: NullableDict, market: Market = undefined): FundingRate {
        const marketId = this.safeString (info, 'marketId');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const fundingRate = this.parseNumber (this.scaleFundingRate (this.safeString (info, 'fundingRate')));
        const markPrice = this.parseNumber (this.scalePrice (this.safeString (info, 'markPrice')));
        const indexPrice = this.parseNumber (this.scalePrice (this.safeString (info, 'oraclePrice')));
        const previousFundingTimestamp = this.safeInteger (info, 'lastFundingTimestamp');
        const intervalSecs = this.safeInteger (info, 'fundingIntervalSecs', 3600);
        let fundingTimestamp: Int = undefined;
        if ((previousFundingTimestamp !== undefined) && (intervalSecs !== undefined)) {
            fundingTimestamp = previousFundingTimestamp + (intervalSecs * 1000);
        }
        const timestamp = this.safeInteger (info, 'lastOracleTimestamp', previousFundingTimestamp);
        let interval = '1h';
        if ((intervalSecs !== undefined) && (intervalSecs !== 3600)) {
            const hours = this.parseToInt (intervalSecs / 3600);
            interval = this.numberToString (hours) + 'h';
        }
        return {
            'info': info,
            'symbol': symbol,
            'markPrice': markPrice,
            'indexPrice': indexPrice,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'fundingRate': fundingRate,
            'fundingTimestamp': fundingTimestamp,
            'fundingDatetime': this.iso8601 (fundingTimestamp),
            'nextFundingRate': undefined,
            'nextFundingTimestamp': undefined,
            'nextFundingDatetime': undefined,
            'previousFundingRate': undefined,
            'previousFundingTimestamp': previousFundingTimestamp,
            'previousFundingDatetime': this.iso8601 (previousFundingTimestamp),
            'interval': interval,
        } as FundingRate;
    }

    /**
     * @method
     * @name parcl#fetchFundingRateHistory
     * @description fetches historical hourly funding rates for a market
     * @see https://docs.v4.parcl.co/api/rest#get-v1marketsidfunding-history
     * @param {string} symbol unified symbol of the market to fetch the funding rate history for
     * @param {int} [since] timestamp in ms of the earliest funding rate to fetch
     * @param {int} [limit] the maximum amount of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure} to fetch (default 500, max 2500)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest funding rate
     * @returns {object[]} a list of [funding rate structures]{@link https://docs.ccxt.com/?id=funding-rate-history-structure}
     */
    override async fetchFundingRateHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingRateHistory[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        if (since !== undefined) {
            request['startTime'] = since;
        }
        if (limit !== undefined) {
            request['limit'] = limit;
        }
        const [ requestWithUntil, paramsOmitted ] = this.handleUntilOption ('endTime', request, params);
        const response = await this.restGetV1MarketsIdFundingHistory (this.extend (requestWithUntil, paramsOmitted));
        //
        //     [
        //         {
        //             "marketId": 65537,
        //             "timestamp": 1798647325083,
        //             "fundingRate": "-38244",
        //             "fundingRateDecimal": "-0.000038244"
        //         },
        //         {
        //             "marketId": 65537,
        //             "timestamp": 1798650925083,
        //             "fundingRate": "-38289",
        //             "fundingRateDecimal": "-0.000038289"
        //         }
        //     ]
        //
        return this.parseFundingRateHistories (response, market, since, limit);
    }

    override parseFundingRateHistory (info: Dict, market: Market = undefined): FundingRateHistory {
        const marketId = this.safeString (info, 'marketId');
        const marketResolved = this.safeMarket (marketId, market);
        const timestamp = this.safeInteger (info, 'timestamp');
        let fundingRate = this.safeNumber (info, 'fundingRateDecimal');
        if (fundingRate === undefined) {
            fundingRate = this.parseNumber (this.scaleFundingRate (this.safeString (info, 'fundingRate')));
        }
        return {
            'info': info,
            'symbol': this.safeString (marketResolved, 'symbol'),
            'fundingRate': fundingRate,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        };
    }

    /**
     * @method
     * @name parcl#fetchOpenInterest
     * @description retrieves the open interest of a contract trading pair
     * @see https://docs.v4.parcl.co/api/rest#get-v1marketsid
     * @param {string} symbol unified CCXT market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [open interest structure]{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterest (symbol: string, params: Dict = {}): Promise<OpenInterest> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        const response = await this.publicGetV1MarketsId (this.extend (request, params));
        return this.parseOpenInterest (response, market);
    }

    /**
     * @method
     * @name parcl#fetchOpenInterests
     * @description retrieves the open interest for a list of symbols
     * @see https://docs.v4.parcl.co/api/rest#get-v1markets
     * @param {string[]|undefined} symbols unified CCXT market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [open interest structures]{@link https://docs.ccxt.com/?id=open-interest-structure}
     */
    override async fetchOpenInterests (symbols: Strings = undefined, params: Dict = {}): Promise<OpenInterests> {
        await this.loadMarkets ();
        const symbolsNormalized = this.marketSymbols (symbols);
        const response = await this.publicGetV1Markets (params);
        return this.parseOpenInterests (response, symbolsNormalized) as OpenInterests;
    }

    override parseOpenInterest (interest: NullableDict, market: Market = undefined): OpenInterest {
        const marketId = this.safeString (interest, 'marketId');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const openInterestAmount = this.scaleSize (this.safeString (interest, 'openInterestLong'));
        const markPrice = this.scalePrice (this.safeString (interest, 'markPrice'));
        let openInterestValue: Str = undefined;
        if ((openInterestAmount !== undefined) && (markPrice !== undefined)) {
            openInterestValue = Precise.stringMul (openInterestAmount, markPrice);
        }
        const timestamp = this.safeInteger (interest, 'lastOracleTimestamp');
        return this.safeOpenInterest ({
            'symbol': symbol,
            'openInterestAmount': this.parseNumber (openInterestAmount),
            'openInterestValue': this.parseNumber (openInterestValue),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'info': interest,
        }, marketResolved);
    }

    /**
     * @method
     * @name parcl#fetchOHLCV
     * @description fetches historical daily oracle price data formatted as OHLCV candles
     * @see https://docs.v4.parcl.co/api/rest#get-v1oraclemarket_idhistory
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents, only '1d' is supported
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1d', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        return await this.fetchIndexOHLCV (symbol, timeframe, since, limit, params);
    }

    /**
     * @method
     * @name parcl#fetchIndexOHLCV
     * @description fetches historical daily index oracle prices formatted as OHLCV candles
     * @see https://docs.v4.parcl.co/api/rest#get-v1oraclemarket_idhistory
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents, only '1d' is supported
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchIndexOHLCV (symbol: string, timeframe: string = '1d', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (timeframe !== '1d') {
            throw new NotSupported (this.id + ' fetchOHLCV() only supports the 1d timeframe');
        }
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': market['id'],
        };
        const response = await this.publicGetV1OracleIdHistory (this.extend (request, params));
        //
        //     {
        //         "chainId": "parcl-v4:mainnet:chain-1",
        //         "marketId": 65537,
        //         "source": "parcl_labs_v2_raw",
        //         "priceFeedTypeId": 3,
        //         "prices": [
        //             { "time": 1767052800, "price": "43891000000" },
        //             { "time": 1767139200, "price": "43903000000" }
        //         ]
        //     }
        //
        const prices = this.safeList (response, 'prices', []);
        return this.parseOHLCVs (prices, market, timeframe, since, limit);
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        const timestamp = this.safeTimestamp (ohlcv, 'time');
        const price = this.parseNumber (this.scalePrice (this.safeString (ohlcv, 'price')));
        return [
            timestamp,
            price,
            price,
            price,
            price,
            undefined,
        ];
    }

    /**
     * @method
     * @name parcl#fetchTradingFees
     * @description fetch the trading fees for multiple markets from the protocol fee tier schedule
     * @see https://docs.v4.parcl.co/api/rest#get-v1fee-tiers
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure} indexed by market symbols
     */
    override async fetchTradingFees (params: Dict = {}): Promise<TradingFees> {
        await this.loadMarkets ();
        const response = await this.publicGetV1FeeTiers (params);
        //
        //     {
        //         "tier_count": 8,
        //         "tiers": [
        //             { "asset_class": "RealEstate", "maker_fee_bps": 1, "min_volume_30d": 0, "min_volume_30d_usd": "$0", "taker_fee_bps": 10 },
        //             { "asset_class": "Crypto", "maker_fee_bps": 1, "min_volume_30d": 0, "min_volume_30d_usd": "$0", "taker_fee_bps": 5 }
        //         ]
        //     }
        //
        const tiers = this.safeList (response, 'tiers', []);
        const baseTiersByClass: Dict = {};
        for (let i = 0; i < tiers.length; i++) {
            const tier = this.safeDict (tiers, i, {});
            const assetClass = this.safeString (tier, 'asset_class');
            const minVolume = this.safeInteger (tier, 'min_volume_30d');
            if ((assetClass !== undefined) && (minVolume === 0)) {
                baseTiersByClass[assetClass] = tier;
            }
        }
        const result: Dict = {};
        const symbols = this.symbols;
        for (let i = 0; i < symbols.length; i++) {
            const symbol = symbols[i];
            const market = this.market (symbol);
            const info = this.safeDict (market, 'info', {});
            const assetClass = this.safeString (info, 'assetClass', 'RealEstate');
            const tier = this.safeDict (baseTiersByClass, assetClass, {});
            const makerBps = this.safeString (tier, 'maker_fee_bps');
            const takerBps = this.safeString (tier, 'taker_fee_bps');
            result[symbol] = {
                'info': tier,
                'symbol': symbol,
                'maker': this.parseNumber (this.scaleDown (makerBps, '10000')),
                'taker': this.parseNumber (this.scaleDown (takerBps, '10000')),
                'percentage': true,
                'tierBased': true,
            };
        }
        return result;
    }

    /**
     * @method
     * @name parcl#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://docs.v4.parcl.co/api/rest#get-v1accountsid
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id (defaults to exchange.uid or options['accountId'])
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        await this.loadMarkets ();
        const [ accountId, paramsOmitted ] = this.getAccountId ('fetchBalance', params);
        const request: Dict = {
            'id': this.numberToString (accountId),
        };
        const response = await this.publicGetV1AccountsId (this.extend (request, paramsOmitted));
        //
        //     {
        //         "accountId": 12,
        //         "owner": "0x35504e68...",
        //         "mode": "Cross",
        //         "collateral": "250000000",
        //         "prclBalance": "0",
        //         "availableCollateral": "152480000",
        //         "positions": [],
        //         "openOrders": [],
        //         "createdAt": 1789516192646
        //     }
        //
        const result: Dict = {
            'info': response,
        };
        const usdcAccount: BalanceAccount = this.account ();
        usdcAccount['total'] = this.scaleUsdc (this.safeString (response, 'collateral'));
        usdcAccount['free'] = this.scaleUsdc (this.safeString (response, 'availableCollateral'));
        result['USDC'] = usdcAccount;
        const prclBalance = this.safeString (response, 'prclBalance');
        if (prclBalance !== undefined) {
            const prclAccount: BalanceAccount = this.account ();
            const scaledPrcl = this.scaleUsdc (prclBalance);
            prclAccount['total'] = scaledPrcl;
            prclAccount['free'] = scaledPrcl;
            result['PRCL'] = prclAccount;
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name parcl#fetchPosition
     * @description fetch data on an open position
     * @see https://docs.v4.parcl.co/api/rest#get-v1accountsidpositions
     * @param {string} symbol unified market symbol of the market the position is held in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @returns {object} a [position structure]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPosition (symbol: string, params: Dict = {}): Promise<Position> {
        const positions = await this.fetchPositions ([ symbol ], params);
        const position = this.safeDict (positions, 0);
        return position as Position;
    }

    /**
     * @method
     * @name parcl#fetchPositions
     * @description fetch all open positions
     * @see https://docs.v4.parcl.co/api/rest#get-v1accountsidpositions
     * @param {string[]|undefined} symbols list of unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        await this.loadMarkets ();
        const symbolsNormalized = this.marketSymbols (symbols);
        const [ accountId, paramsOmitted ] = this.getAccountId ('fetchPositions', params);
        const request: Dict = {
            'id': this.numberToString (accountId),
        };
        const response = await this.publicGetV1AccountsIdPositions (this.extend (request, paramsOmitted));
        //
        //     [
        //         {
        //             "marketId": 65537,
        //             "side": "Long",
        //             "size": "2000000",
        //             "entryPrice": "47410000000",
        //             "unrealizedPnl": "-3000000",
        //             "cumulativeFunding": "0",
        //             "lastOraclePrice": "47260000000",
        //             "openedAt": 1791288436985,
        //             "margin_mode": "Cross",
        //             "leverage": 10,
        //             "isolated_margin": "0",
        //             "max_removable_margin": "0",
        //             "tierGrandfathered": false
        //         }
        //     ]
        //
        const positions: Dict[] = response;
        const result: Position[] = [];
        for (let i = 0; i < positions.length; i++) {
            const parsed = this.parsePosition (this.safeDict (positions, i, {}), undefined);
            result.push (parsed);
        }
        return this.filterByArrayPositions (result, 'symbol', symbolsNormalized);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        const marketId = this.safeString (position, 'marketId');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const rawSide = this.safeString (position, 'side');
        let side: Str = undefined;
        if (rawSide === 'Long') {
            side = 'long';
        } else if (rawSide === 'Short') {
            side = 'short';
        }
        const rawMarginMode = this.safeString2 (position, 'margin_mode', 'marginMode', 'Cross');
        const isIsolated = (rawMarginMode === 'Isolated');
        const marginMode = isIsolated ? 'isolated' : 'cross';
        const contracts = this.scaleSize (this.safeString (position, 'size'));
        const entryPrice = this.scalePrice (this.safeString (position, 'entryPrice'));
        const markPrice = this.scalePrice (this.safeString (position, 'lastOraclePrice'));
        const unrealizedPnl = this.scaleUsdc (this.safeString (position, 'unrealizedPnl'));
        const isolatedMargin = this.scaleUsdc (this.safeString2 (position, 'isolated_margin', 'isolatedMargin'));
        let collateral: Num = undefined;
        if (isIsolated && (isolatedMargin !== undefined)) {
            collateral = this.parseNumber (isolatedMargin);
        }
        let leverage = this.safeInteger (position, 'leverage');
        if (leverage === 0) {
            leverage = undefined;
        }
        const timestamp = this.safeInteger (position, 'openedAt');
        let notional: Str = undefined;
        if ((contracts !== undefined) && (markPrice !== undefined)) {
            notional = Precise.stringMul (contracts, markPrice);
        }
        return this.safePosition ({
            'info': position,
            'id': undefined,
            'symbol': symbol,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'isolated': isIsolated,
            'hedged': false,
            'side': side,
            'contracts': this.parseNumber (contracts),
            'contractSize': this.parseNumber ('1'),
            'entryPrice': this.parseNumber (entryPrice),
            'markPrice': this.parseNumber (markPrice),
            'notional': this.parseNumber (notional),
            'leverage': leverage,
            'collateral': collateral,
            'initialMargin': undefined,
            'maintenanceMargin': undefined,
            'initialMarginPercentage': undefined,
            'maintenanceMarginPercentage': undefined,
            'unrealizedPnl': this.parseNumber (unrealizedPnl),
            'liquidationPrice': undefined,
            'marginMode': marginMode,
            'percentage': undefined,
        });
    }

    /**
     * @method
     * @name parcl#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://docs.v4.parcl.co/api/rest#get-v1accountsidorders
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @returns {Order[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const [ accountId, paramsOmitted ] = this.getAccountId ('fetchOpenOrders', params);
        const request: Dict = {
            'id': this.numberToString (accountId),
        };
        const response = await this.publicGetV1AccountsIdOrders (this.extend (request, paramsOmitted));
        //
        //     [
        //         {
        //             "orderId": 12345,
        //             "marketId": 65537,
        //             "side": "Long",
        //             "price": "44500000000",
        //             "remainingSize": "100000",
        //             "originalSize": "100000",
        //             "timestamp": 1791288436985,
        //             "reduceOnly": false,
        //             "marginMode": "Cross",
        //             "leverage": 0
        //         }
        //     ]
        //
        return this.parseOrders (response, market, since, limit);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        const id = this.safeString2 (order, 'orderId', 'order_id');
        const marketId = this.safeString2 (order, 'marketId', 'market_id');
        const marketResolved = this.safeMarket (marketId, market);
        const symbol = this.safeString (marketResolved, 'symbol');
        const rawSide = this.safeString (order, 'side');
        let side: Str = undefined;
        if (rawSide === 'Long') {
            side = 'buy';
        } else if (rawSide === 'Short') {
            side = 'sell';
        }
        const rawOrderType = this.safeString2 (order, 'orderType', 'order_type');
        let type: Str = 'limit';
        if ((rawOrderType === 'Market') || (rawOrderType === 'StopMarket')) {
            type = 'market';
        }
        const price = this.scalePrice (this.safeString (order, 'price'));
        const triggerPrice = this.scalePrice (this.safeString2 (order, 'triggerPrice', 'trigger_price'));
        const originalSize = this.scaleSize (this.safeString2 (order, 'originalSize', 'size'));
        const remainingSize = this.scaleSize (this.safeString (order, 'remainingSize'));
        let filled: Str = undefined;
        if ((originalSize !== undefined) && (remainingSize !== undefined)) {
            filled = Precise.stringSub (originalSize, remainingSize);
        }
        const timestamp = this.safeInteger (order, 'timestamp');
        const reduceOnly = this.safeBool2 (order, 'reduceOnly', 'reduce_only');
        const status = this.safeString (order, 'status', 'open');
        const takeProfitPrice = this.scalePrice (this.safeString (order, 'attachedTp'));
        const stopLossPrice = this.scalePrice (this.safeString (order, 'attachedSl'));
        return this.safeOrder ({
            'info': order,
            'id': id,
            'clientOrderId': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': undefined,
            'symbol': symbol,
            'type': type,
            'timeInForce': undefined,
            'postOnly': undefined,
            'reduceOnly': reduceOnly,
            'side': side,
            'price': price,
            'triggerPrice': triggerPrice,
            'takeProfitPrice': takeProfitPrice,
            'stopLossPrice': stopLossPrice,
            'amount': originalSize,
            'cost': undefined,
            'average': undefined,
            'filled': filled,
            'remaining': remainingSize,
            'status': status,
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }

    mapOrderSide (side: string): string {
        const lower = side.toLowerCase ();
        if (lower === 'buy') {
            return 'Long';
        }
        if (lower === 'sell') {
            return 'Short';
        }
        throw new InvalidOrder (this.id + ' invalid order side: ' + side);
    }

    /**
     * @method
     * @name parcl#createOrder
     * @description create a trade order via an Ed25519 signed PlaceOrder transaction
     * @see https://docs.v4.parcl.co/api/transactions#placeorder
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of the contract to trade
     * @param {float} [price] the limit price (ignored for market orders)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @param {boolean} [params.postOnly] true to place a post-only order
     * @param {boolean} [params.reduceOnly] true to place a reduce-only order
     * @param {string} [params.timeInForce] 'GTC', 'IOC', 'FOK', or 'PO'
     * @param {float} [params.triggerPrice] trigger price for StopLimit or StopMarket orders
     * @param {float} [params.takeProfitPrice] attached StopMarket take-profit trigger price
     * @param {float} [params.stopLossPrice] attached StopMarket stop-loss trigger price
     * @param {string} [params.marginMode] 'cross' or 'isolated' (defaults to 'isolated' on isolated-only markets)
     * @param {int} [params.leverage] user-selected leverage integer
     * @param {int} [params.maxSlippageBps] max slippage cap in basis points for market orders
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const [ accountId, paramsAccount ] = this.getAccountId ('createOrder', params);
        const orderTypeLower = type.toLowerCase ();
        const isMarket = (orderTypeLower === 'market');
        const triggerPrice = this.safeString (paramsAccount, 'triggerPrice');
        const isTrigger = (triggerPrice !== undefined);
        let parclOrderType = 'Limit';
        if (isTrigger) {
            parclOrderType = isMarket ? 'StopMarket' : 'StopLimit';
        } else if (isMarket) {
            parclOrderType = 'Market';
        }
        let priceInt: int = 0;
        if (!isMarket) {
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price argument for limit orders');
            }
            priceInt = this.scaleUpToInt (this.priceToPrecision (symbol, price), '100000000');
        }
        const sizeInt = this.scaleUpToInt (this.amountToPrecision (symbol, amount), '1000000');
        const reduceOnly = this.safeBool2 (paramsAccount, 'reduceOnly', 'reduce_only', false);
        const postOnly = this.isPostOnly (isMarket, false, paramsAccount);
        let tif = this.safeStringUpper2 (paramsAccount, 'timeInForce', 'time_in_force');
        if (tif === 'PO') {
            tif = 'GTC';
        }
        if (tif === undefined) {
            tif = isMarket ? 'IOC' : 'GTC';
        }
        const leverage = this.safeInteger (paramsAccount, 'leverage');
        const maxSlippageBps = this.safeInteger2 (paramsAccount, 'maxSlippageBps', 'max_slippage_bps');
        const takeProfitPrice = this.safeString (paramsAccount, 'takeProfitPrice');
        const stopLossPrice = this.safeString (paramsAccount, 'stopLossPrice');
        const marginModes = this.safeDict (market, 'marginModes', {});
        const crossSupported = this.safeBool (marginModes, 'cross', true);
        let marginMode = this.safeStringLower2 (paramsAccount, 'marginMode', 'margin_mode');
        if (!crossSupported) {
            marginMode = 'isolated';
        }
        // Keep transaction fields in alphabetical key order for cross-language deterministic JSON serialization
        const placeOrder: Dict = {
            'account_id': accountId,
        };
        if ((leverage !== undefined) && (leverage > 0)) {
            placeOrder['leverage'] = leverage;
        }
        if (marginMode === 'isolated') {
            placeOrder['margin_mode'] = 'Isolated';
        }
        placeOrder['market_id'] = this.parseToInt (market['id']);
        if (maxSlippageBps !== undefined) {
            placeOrder['max_slippage_bps'] = maxSlippageBps;
        }
        placeOrder['order_type'] = parclOrderType;
        placeOrder['post_only'] = postOnly;
        placeOrder['price'] = priceInt;
        placeOrder['reduce_only'] = reduceOnly;
        placeOrder['side'] = this.mapOrderSide (side);
        placeOrder['size'] = sizeInt;
        if (stopLossPrice !== undefined) {
            placeOrder['stop_loss'] = {
                'limit_price': null,
                'order_type': 'StopMarket',
                'trigger_price': this.scaleUpToInt (this.priceToPrecision (symbol, stopLossPrice), '100000000'),
            };
        }
        if (takeProfitPrice !== undefined) {
            placeOrder['take_profit'] = {
                'limit_price': null,
                'order_type': 'StopMarket',
                'trigger_price': this.scaleUpToInt (this.priceToPrecision (symbol, takeProfitPrice), '100000000'),
            };
        }
        placeOrder['time_in_force'] = tif;
        if (triggerPrice !== undefined) {
            placeOrder['trigger_price'] = this.scaleUpToInt (this.priceToPrecision (symbol, triggerPrice), '100000000');
        }
        const transaction: Dict = {
            'PlaceOrder': placeOrder,
        };
        const signed = this.buildSignedTransaction (transaction, paramsAccount);
        const response = await this.privatePostV1Tx (signed);
        return this.parseTxOrderResponse (response, market, side, type, amount, price, reduceOnly, postOnly, tif);
    }

    parseTxOrderResponse (response: Dict, market: Market, side: Str, type: Str, amount: Num, price: Num, reduceOnly: Bool = undefined, postOnly: Bool = undefined, timeInForce: Str = undefined): Order {
        const events = this.safeList (response, 'events', []);
        let orderId: Str = undefined;
        let placedPrice: Str = undefined;
        let placedSize: Str = undefined;
        let filledSize: Str = '0';
        let filledNotional: Str = '0';
        let totalFee: Str = '0';
        let hasFill = false;
        let isOrderCanceled = false;
        for (let i = 0; i < events.length; i++) {
            const event = this.safeDict (events, i, {});
            const orderPlaced = this.safeDict (event, 'OrderPlaced');
            if (orderPlaced !== undefined) {
                orderId = this.safeString (orderPlaced, 'order_id');
                const rawPlacedPrice = this.scalePrice (this.safeString (orderPlaced, 'price'));
                if ((rawPlacedPrice !== undefined) && Precise.stringGt (rawPlacedPrice, '0')) {
                    placedPrice = rawPlacedPrice;
                }
                placedSize = this.scaleSize (this.safeString (orderPlaced, 'size'));
            }
            const fill = this.safeDict (event, 'Fill');
            if (fill !== undefined) {
                hasFill = true;
                if (orderId === undefined) {
                    orderId = this.safeString (fill, 'taker_order_id');
                }
                const fillSize = this.scaleSize (this.safeString (fill, 'size'));
                const fillPrice = this.scalePrice (this.safeString (fill, 'price'));
                const fillFee = this.scaleUsdc (this.safeString (fill, 'taker_fee'));
                if ((fillSize !== undefined) && (fillPrice !== undefined)) {
                    filledSize = Precise.stringAdd (filledSize, fillSize);
                    filledNotional = Precise.stringAdd (filledNotional, Precise.stringMul (fillSize, fillPrice));
                }
                if (fillFee !== undefined) {
                    totalFee = Precise.stringAdd (totalFee, fillFee);
                }
            }
        }
        if (orderId !== undefined) {
            for (let i = 0; i < events.length; i++) {
                const event = this.safeDict (events, i, {});
                const canceled = this.safeDict (event, 'OrderCanceled');
                if (canceled !== undefined) {
                    const canceledId = this.safeString (canceled, 'order_id');
                    if (canceledId === orderId) {
                        isOrderCanceled = true;
                    }
                }
            }
        }
        let amountStr: Str = placedSize;
        if ((amountStr === undefined) && (amount !== undefined)) {
            amountStr = this.numberToString (amount);
        }
        let priceStr: Str = placedPrice;
        if ((priceStr === undefined) && (price !== undefined)) {
            priceStr = this.numberToString (price);
        }
        let costStr: Str = undefined;
        let filledStr: Str = '0';
        if (hasFill) {
            costStr = filledNotional;
            filledStr = filledSize;
        }
        let remainingStr: Str = undefined;
        if (amountStr !== undefined) {
            const diff = Precise.stringSub (amountStr, filledStr);
            remainingStr = Precise.stringLt (diff, '0') ? '0' : diff;
        }
        const txStatus = this.safeString (response, 'status');
        const isImmediate = (type === 'market') || (timeInForce === 'IOC') || (timeInForce === 'FOK');
        let status = 'open';
        if (txStatus === 'failed') {
            status = 'rejected';
        } else if (isOrderCanceled) {
            status = 'canceled';
        } else if (hasFill && (remainingStr !== undefined) && Precise.stringLe (remainingStr, '0')) {
            status = 'closed';
        } else if (isImmediate) {
            status = 'canceled';
        }
        let average: Str = undefined;
        if (hasFill && Precise.stringGt (filledSize, '0')) {
            average = Precise.stringDiv (filledNotional, filledSize);
        }
        let fee: NullableDict = undefined;
        if (hasFill) {
            fee = {
                'cost': this.parseNumber (totalFee),
                'currency': 'USDC',
                'rate': undefined,
            };
        }
        return this.safeOrder ({
            'info': response,
            'id': orderId,
            'clientOrderId': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'lastTradeTimestamp': undefined,
            'symbol': this.safeString (market, 'symbol'),
            'type': type,
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'reduceOnly': reduceOnly,
            'side': side,
            'price': priceStr,
            'amount': amountStr,
            'cost': costStr,
            'average': average,
            'filled': filledStr,
            'remaining': remainingStr,
            'status': status,
            'fee': fee,
            'trades': undefined,
        }, market);
    }

    /**
     * @method
     * @name parcl#editOrder
     * @description edit a resting order via an Ed25519 signed ModifyOrder transaction
     * @see https://docs.v4.parcl.co/api/transactions#modifyorder
     * @param {string} id order id to modify
     * @param {string} symbol unified symbol of the market to edit an order in
     * @param {string} type 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} [amount] new order size
     * @param {float} [price] new order limit price
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.postOnly] updated post-only flag
     * @param {boolean} [params.reduceOnly] updated reduce-only flag
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async editOrder (id: string, symbol: string, type: OrderType, side: OrderSide, amount: Num = undefined, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const modifyOrder: Dict = {};
        const postOnly = this.safeBool2 (params, 'postOnly', 'post_only');
        const reduceOnly = this.safeBool2 (params, 'reduceOnly', 'reduce_only');
        // Alphabetical key order for cross-language deterministic JSON serialization
        if (postOnly !== undefined) {
            modifyOrder['new_post_only'] = postOnly;
        }
        if (price !== undefined) {
            modifyOrder['new_price'] = this.scaleUpToInt (this.priceToPrecision (symbol, price), '100000000');
        }
        if (reduceOnly !== undefined) {
            modifyOrder['new_reduce_only'] = reduceOnly;
        }
        if (amount !== undefined) {
            modifyOrder['new_size'] = this.scaleUpToInt (this.amountToPrecision (symbol, amount), '1000000');
        }
        modifyOrder['order_id'] = this.parseToInt (id);
        const transaction: Dict = {
            'ModifyOrder': modifyOrder,
        };
        const signed = this.buildSignedTransaction (transaction, params);
        const response = await this.privatePostV1Tx (signed);
        const parsed = this.parseTxOrderResponse (response, market, side, type, amount, price, reduceOnly, postOnly, undefined);
        if (parsed['id'] === undefined) {
            parsed['id'] = id;
        }
        return parsed;
    }

    /**
     * @method
     * @name parcl#cancelOrder
     * @description cancels an open order via an Ed25519 signed CancelOrder transaction
     * @see https://docs.v4.parcl.co/api/transactions#cancelorder
     * @param {string} id order id
     * @param {string} [symbol] unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
        }
        const transaction: Dict = {
            'CancelOrder': {
                'order_id': this.parseToInt (id),
            },
        };
        const signed = this.buildSignedTransaction (transaction, params);
        const response = await this.privatePostV1Tx (signed);
        const events = this.safeList (response, 'events', []);
        let canceledId = id;
        let canceledMarketId: Str = undefined;
        for (let i = 0; i < events.length; i++) {
            const event = this.safeDict (events, i, {});
            const canceled = this.safeDict (event, 'OrderCanceled');
            if (canceled !== undefined) {
                canceledId = this.safeString (canceled, 'order_id', id);
                canceledMarketId = this.safeString (canceled, 'market_id');
            }
        }
        const resolvedSymbol = this.safeSymbol (canceledMarketId, market);
        return this.safeOrder ({
            'info': response,
            'id': canceledId,
            'symbol': resolvedSymbol,
            'status': 'canceled',
        }, market);
    }

    /**
     * @method
     * @name parcl#cancelAllOrders
     * @description cancel all open orders on an account, optionally filtered by market
     * @see https://docs.v4.parcl.co/api/transactions#cancelallorders
     * @param {string} [symbol] unified market symbol to cancel orders in (optional)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelAllOrders (symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const [ accountId, paramsAccount ] = this.getAccountId ('cancelAllOrders', params);
        const cancelAll: Dict = {
            'account_id': accountId,
        };
        let market: Market = undefined;
        if (symbol !== undefined) {
            market = this.market (symbol);
            cancelAll['market_id'] = this.parseToInt (market['id']);
        }
        const transaction: Dict = {
            'CancelAllOrders': cancelAll,
        };
        const signed = this.buildSignedTransaction (transaction, paramsAccount);
        const response = await this.privatePostV1Tx (signed);
        const events = this.safeList (response, 'events', []);
        const orders: Order[] = [];
        for (let i = 0; i < events.length; i++) {
            const event = this.safeDict (events, i, {});
            const canceled = this.safeDict (event, 'OrderCanceled');
            if (canceled !== undefined) {
                const canceledId = this.safeString (canceled, 'order_id');
                const canceledMarketId = this.safeString (canceled, 'market_id');
                orders.push (this.safeOrder ({
                    'info': canceled,
                    'id': canceledId,
                    'symbol': this.safeSymbol (canceledMarketId, market),
                    'status': 'canceled',
                }, market));
            }
        }
        const ordersLength = orders.length;
        if (ordersLength === 0) {
            return [
                this.safeOrder ({
                    'info': response,
                    'symbol': symbol,
                    'status': 'canceled',
                }, market),
            ] as Order[];
        }
        return orders;
    }

    /**
     * @method
     * @name parcl#addMargin
     * @description add collateral to an open isolated position via AdjustIsolatedMargin
     * @see https://docs.v4.parcl.co/api/transactions#adjustisolatedmargin
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of USDC collateral to add
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=add-margin-structure}
     */
    override async addMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'add', params);
    }

    /**
     * @method
     * @name parcl#reduceMargin
     * @description remove collateral from an open isolated position via AdjustIsolatedMargin
     * @see https://docs.v4.parcl.co/api/transactions#adjustisolatedmargin
     * @param {string} symbol unified market symbol
     * @param {float} amount amount of USDC collateral to remove
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int|string} [params.accountId] numeric Parcl account id
     * @returns {object} a [margin structure]{@link https://docs.ccxt.com/?id=reduce-margin-structure}
     */
    override async reduceMargin (symbol: string, amount: number, params: Dict = {}): Promise<MarginModification> {
        return await this.modifyMarginHelper (symbol, amount, 'reduce', params);
    }

    async modifyMarginHelper (symbol: string, amount: number, type: 'add' | 'reduce', params: Dict = {}): Promise<MarginModification> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const [ accountId, paramsAccount ] = this.getAccountId ('modifyMarginHelper', params);
        const amountStr = this.numberToString (amount);
        let deltaInt = this.scaleUpToInt (amountStr, '1000000');
        if (type === 'reduce') {
            deltaInt = 0 - deltaInt;
        }
        const transaction: Dict = {
            'AdjustIsolatedMargin': {
                'account_id': accountId,
                'delta': deltaInt,
                'market_id': this.parseToInt (market['id']),
            },
        };
        const signed = this.buildSignedTransaction (transaction, paramsAccount);
        const response = await this.privatePostV1Tx (signed);
        return {
            'info': response,
            'symbol': market['symbol'],
            'type': type,
            'marginMode': 'isolated',
            'amount': amount,
            'total': undefined,
            'code': 'USDC',
            'status': this.safeString (response, 'status'),
            'timestamp': undefined,
            'datetime': undefined,
        };
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        let baseUrl = this.safeString (this.urls['api'], apiName);
        if (this.isSandbox ()) {
            const testUrl = this.safeString (this.urls['test'], apiName);
            if (testUrl !== undefined) {
                baseUrl = testUrl;
            }
        }
        if (baseUrl === undefined) {
            throw new ExchangeError (this.id + ' sign() has no API URL for ' + apiName);
        }
        let url = baseUrl + '/' + this.implodeParams (path, params);
        const query = this.omit (params, this.extractParams (path));
        const headers: NullableDict = {};
        let body: Str = undefined;
        if (method === 'GET') {
            if (Object.keys (query).length > 0) {
                url += '?' + this.urlencode (query);
            }
        } else {
            headers['Content-Type'] = 'application/json';
            body = this.json (query);
        }
        return { 'url': url, 'method': method, 'body': body, 'headers': headers };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined;
        }
        if (Array.isArray (response)) {
            return undefined;
        }
        const status = this.safeString (response, 'status');
        const errorCode = this.safeString2 (response, 'errorCode', 'error_code');
        const errorMessage = this.safeString (response, 'error', '');
        const isFailedTx = (status === 'failed') || (status === 'timeout');
        const hasError = (errorMessage !== '');
        if (isFailedTx || hasError) {
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
            if (status === 'timeout') {
                throw new RequestTimeout (feedback);
            }
            if (hasError) {
                const lowerMessage = errorMessage.toLowerCase ();
                this.throwBroadlyMatchedException (this.exceptions['broad'], lowerMessage, feedback);
            }
            const codeAsString = this.numberToString (code);
            this.throwExactlyMatchedException (this.exceptions['exact'], codeAsString, feedback);
            throw new ExchangeError (feedback);
        }
        return undefined;
    }
}
