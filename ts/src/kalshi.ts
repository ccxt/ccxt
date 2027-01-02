import { sha256 } from '@noble/hashes/sha2.js';
import Exchange from './abstract/kalshi.js';
import { rsa } from './base/functions/rsa.js';
import { Precise } from './base/Precise.js';
import { ROUND, DECIMAL_PLACES, PAD_WITH_ZERO } from './base/functions/number.js';
import { AccountSuspended, ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, DuplicateOrderId, InsufficientFunds, InvalidOrder, MarketClosed, NotSupported, OnMaintenance, OperationRejected, OrderNotFound, OrderNotFillable, PermissionDenied } from './base/errors.js';
import type { Balances, Bool, Dict, Endpoint, FundingRate, FundingRateHistory, Int, int, List, Market, NullableDict, Num, Order, OrderBook, OrderSide, OrderType, Position, Str, Strings, Ticker, Tickers, Trade } from './base/types.js';

// ---------------------------------------------------------------------------

/**
 * @class kalshi
 * @augments Exchange
 */
export default class kalshi extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'kalshi',
            'name': 'Kalshi',
            'countries': [ 'US' ],
            'rateLimit': 200,
            'certified': false,
            'pro': false,
            'has': {
                'CORS': undefined,
                'spot': false,
                'margin': false,
                'swap': true,
                'future': false,
                'option': false,
                'cancelOrder': true,
                'createMarketOrder': false,
                'createOrder': true,
                'fetchBalance': true,
                'fetchCurrencies': false,
                'fetchFundingRate': true,
                'fetchFundingRateHistory': true,
                'fetchMarkets': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchPositions': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTrades': true,
            },
            'features': {
                'swap': {
                    'linear': {
                        'sandbox': true,
                        'createOrder': {
                            'marginMode': false,
                            'triggerPrice': false,
                            'triggerPriceType': undefined,
                            'triggerDirection': false,
                            'stopLossPrice': false,
                            'takeProfitPrice': false,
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
                            'marketBuyByCost': false,
                            'marketBuyRequiresPrice': false,
                            'selfTradePrevention': true,
                            'iceberg': false,
                        },
                        'createOrders': undefined,
                        'fetchMyTrades': undefined,
                        'fetchOrder': {
                            'marginMode': false,
                            'trigger': false,
                            'trailing': false,
                            'symbolRequired': false,
                        },
                        'fetchOpenOrders': undefined,
                        'fetchOrders': undefined,
                        'fetchClosedOrders': undefined,
                        'fetchOHLCV': undefined,
                    },
                },
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/74fc2acb-58d0-4db0-b316-3124e7dc24db',
                'www': 'https://kalshi.com',
                'fees': 'https://kalshi.com/fee-schedule?product=perps',
                'doc': [ 'https://docs.kalshi.com/margin' ],
                // GET requests go to the read host, the trading host stops serving them on 2027-01-14
                'api': {
                    'rest': 'https://external-api.kalshi.com',
                    'restRead': 'https://external-api-read.kalshi.com',
                },
                'test': {
                    'rest': 'https://external-api.demo.kalshi.co',
                    'restRead': 'https://external-api-read.demo.kalshi.co',
                },
            },
            'api': {
                'public': {
                    'get': {
                        'markets': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/{ticker}': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/{ticker}/orderbook': { 'cost': 1 } as Endpoint<Dict>,
                        'trades': { 'cost': 1 } as Endpoint<Dict>,
                        'funding_rates/estimate': { 'cost': 1 } as Endpoint<Dict>,
                        'funding_rates/historical': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'get': {
                        'balance': { 'cost': 5 } as Endpoint<Dict>, // 50 tokens with compute_available_balance, 10 tokens per unit of cost
                        'positions': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'post': {
                        'orders': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'orders/{order_id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': false,
                'privateKey': true,
            },
            // Kalshi Prime base tier. Individual rates depend on trailing volume.
            'fees': {
                'trading': {
                    'tierBased': true,
                    'percentage': true,
                    'taker': 0.0012,
                    'maker': 0.0002,
                },
            },
            'options': {
                'defaultType': 'swap',
                'etfs': [ 'QQQ', 'SPY' ],
                'timeInForce': {
                    'GTC': 'good_till_canceled',
                    'IOC': 'immediate_or_cancel',
                    'FOK': 'fill_or_kill',
                },
            },
            'exceptions': {
                'exact': {
                    'authentication_error': AuthenticationError,
                    'permission_denied': PermissionDenied,
                    'bad_request': BadRequest,
                    'invalid_parameters': BadRequest,
                    'missing_parameters': BadRequest,
                    'invalid_UUID': BadRequest,
                    'subaccount_out_of_range': BadRequest,
                    'invalid_price': InvalidOrder,
                    'invalid_order_size': InvalidOrder,
                    'invalid_order': InvalidOrder,
                    'invalid_amend_quantity_for_order': InvalidOrder,
                    'exceeded_order_group_contracts_limit': InvalidOrder,
                    'NOTIONAL_RISK_LIMIT_EXCEEDED': InvalidOrder,
                    'pre_open_order_type_not_allowed': InvalidOrder,
                    'pre_open_cross': InvalidOrder,
                    'stop_loss_past_liquidation': InvalidOrder,
                    'stop_loss_already_breached': InvalidOrder,
                    'take_profit_already_breached': InvalidOrder,
                    'market_version_mismatch': InvalidOrder,
                    'order_already_exists': DuplicateOrderId,
                    'insufficient_balance': InsufficientFunds,
                    'insufficient_shard_balance': InsufficientFunds,
                    'fill_or_kill_insufficient_resting_volume': OrderNotFillable,
                    'market_inactive': MarketClosed,
                    'trading_is_paused': MarketClosed,
                    'exchange_is_paused': OnMaintenance,
                    'TRADING_BLOCKED': AccountSuspended,
                    'DECREASE_POSITION_ONLY': OperationRejected,
                    'stock_perps_insider_blocked': PermissionDenied,
                    'stock_perps_application_required': PermissionDenied,
                    'stock_perps_confirmation_required': PermissionDenied,
                    'market_not_found': BadSymbol,
                    'order_not_found': OrderNotFound,
                },
                'broad': {
                    'user is not enabled for margin trading': PermissionDenied,
                },
            },
        });
    }

    /**
     * @method
     * @name kalshi#fetchMarkets
     * @description retrieves USD-settled perpetuals across crypto, stocks, ETFs, indices, FX and metals. Amounts are contracts.
     * @see https://docs.kalshi.com/margin-rest/market/get-markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of market structures
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const response = await this.publicGetMarkets (params);
        const markets = this.safeList (response, 'markets', []);
        const result: Market[] = [];
        for (let i = 0; i < markets.length; i++) {
            const market = this.safeDict (markets, i, {});
            if (this.isListedPerpetual (market)) {
                result.push (this.parseMarket (market));
            }
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name kalshi#parsePerpetualTicker
     * @description strips the version digits the demo environment appends to a ticker
     * @param {object} market a row of the markets endpoint
     * @returns {string} the ticker without its version, KXBTCPERP for KXBTCPERP2
     */
    parsePerpetualTicker (market: Dict): string {
        // Strip the demo version first. Splitting on PERP would truncate KXCOPPERPERP.
        //
        let ticker = this.safeString (market, 'ticker', '');
        const digits = '0123456789';
        let last = ticker.slice (-1);
        while ((last !== '') && (digits.indexOf (last) >= 0)) {
            ticker = ticker.slice (0, -1);
            last = ticker.slice (-1);
        }
        return ticker;
    }

    /**
     * @ignore
     * @method
     * @name kalshi#parseBaseId
     * @description reads the base of a perpetual from its index for crypto and equities, and from its ticker for FX, metals and indices
     * @param {object} market a row of the markets endpoint
     * @returns {string|undefined} the base id, undefined for an asset class or a crypto index that is not supported
     */
    parseBaseId (market: Dict): Str {
        const assetClass = this.safeString (market, 'asset_class', '');
        const index = this.safeString (market, 'underlying_ticker', '');
        if (assetClass === 'Crypto') {
            // KXKSHIBPERP tracks bundles of SHIB.
            if (index === 'BRTI') {
                return 'BTC';
            }
            if (index.endsWith ('USD_RTI')) {
                return index.slice (0, -7);
            }
            return undefined;
        }
        if (assetClass === 'Equities') {
            return index;
        }
        if ((assetClass === 'FX') || (assetClass === 'Metals') || (assetClass === 'Indices')) {
            // FX contracts settle in USD on the quoted pair level, including pairs like USDJPY.
            // Two slices: slice (2, -4) loses two more characters in PHP.
            const unprefixed = this.parsePerpetualTicker (market).slice (2);
            return unprefixed.slice (0, -4);
        }
        return undefined;
    }

    /**
     * @ignore
     * @method
     * @name kalshi#isListedPerpetual
     * @description tells if a row of the markets endpoint is a perpetual this class supports, the endpoint also returns event contracts and dated or finalized rows
     * @param {object} market a row of the markets endpoint
     * @returns {boolean} true if parseMarket can parse the row
     */
    isListedPerpetual (market: Dict): boolean {
        const id = this.safeString (market, 'ticker', '');
        if (!id.startsWith ('KX') || (this.safeString (market, 'status') === 'finalized') || (this.safeString (market, 'expiration_ts') !== undefined)) {
            return false;
        }
        // Energy futures can lack expiration_ts, so require an explicit perpetual ticker.
        //
        const ticker = this.parsePerpetualTicker (market);
        if (!ticker.endsWith ('PERP') || (ticker === 'KXPERP')) {
            return false;
        }
        const baseId = this.parseBaseId (market);
        if ((baseId === undefined) || (baseId === '')) {
            return false;
        }
        const size = Precise.stringMul (this.safeString (market, 'contract_size', '0'), this.safeString (market, 'underlying_multiplier', '0'));
        const tick = this.safeString (market, 'tick_size', '0');
        return Precise.stringGt (size, '0') && Precise.stringGt (tick, '0');
    }

    override parseMarket (market: Dict): Market {
        //
        //     {
        //         "ticker": "KXBTCPERP",
        //         "asset_class": "Crypto",
        //         "underlying_ticker": "BRTI",
        //         "contract_size": "0.000100",
        //         "underlying_multiplier": "1.000000",
        //         "tick_size": "0.0001",
        //         "minimum_quantity": "1.00",
        //         "fractional_trading_enabled": false,
        //         "status": "active",
        //         "market_version": 1
        //     }
        //
        const id = this.safeString (market, 'ticker', '');
        const assetClass = this.safeString (market, 'asset_class', '');
        const parsedBaseId = this.parseBaseId (market);
        let baseId = '';
        if (parsedBaseId !== undefined) {
            baseId = parsedBaseId;
        }
        let product = 'other';
        let base = baseId;
        if (assetClass === 'Crypto') {
            product = 'crypto';
            const code = this.safeCurrencyCode (baseId);
            if (code !== undefined) {
                base = code;
            }
        } else if (assetClass === 'Equities') {
            const isEtf = this.inArray (baseId, this.options['etfs']);
            product = (isEtf) ? 'etf' : 'stock';
        } else if (assetClass === 'FX') {
            product = 'forex';
        } else if (assetClass === 'Metals') {
            product = 'commodity';
        }
        const size = Precise.stringMul (this.safeString (market, 'contract_size'), this.safeString (market, 'underlying_multiplier'));
        const tick = this.safeString (market, 'tick_size');
        const fractional = this.safeBool (market, 'fractional_trading_enabled', false);
        const amountStep = (fractional) ? 0.01 : 1;
        return this.safeMarketStructure ({
            'id': id,
            'symbol': base + '/USD:USD',
            'base': base,
            'quote': 'USD',
            'settle': 'USD',
            'baseId': baseId,
            'quoteId': 'USD',
            'settleId': 'USD',
            'type': 'swap',
            'product': product,
            'spot': false,
            'margin': false,
            'swap': true,
            'future': false,
            'option': false,
            'contract': true,
            'linear': true,
            'inverse': false,
            'active': this.safeString (market, 'status') === 'active',
            'subType': 'linear',
            'taker': this.fees['trading']['taker'],
            'maker': this.fees['trading']['maker'],
            'contractSize': this.parseNumber (size),
            'precision': {
                'amount': amountStep,
                'price': this.parseNumber (Precise.stringDiv (tick, size)),
            },
            'limits': {
                'amount': { 'min': this.safeNumber (market, 'minimum_quantity'), 'max': undefined },
                'price': { 'min': undefined, 'max': undefined },
                'cost': { 'min': undefined, 'max': undefined },
            },
            'info': market,
        });
    }

    /**
     * @method
     * @name kalshi#fetchTicker
     * @description fetches the ticker for a perpetual
     * @see https://docs.kalshi.com/margin-rest/market/get-market
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a ticker structure
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const response = await this.publicGetMarketsTicker (this.extend (params, { 'ticker': market['id'] }));
        return this.parseTicker (this.safeDict (response, 'market', {}), market);
    }

    /**
     * @method
     * @name kalshi#fetchTickers
     * @description fetches tickers for perpetuals
     * @see https://docs.kalshi.com/margin-rest/market/get-markets
     * @param {string[]} [symbols] unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} tickers indexed by symbol
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        await this.loadMarkets ();
        const response = await this.publicGetMarkets (params);
        const markets = this.safeList (response, 'markets', []);
        const result: Dict = {};
        const requested = this.marketSymbols (symbols);
        for (let i = 0; i < markets.length; i++) {
            const raw = markets[i];
            const id = this.safeString (raw, 'ticker', '');
            if ((this.markets_by_id !== undefined) && (id in this.markets_by_id)) {
                const market = this.market (id);
                const symbol = market['symbol'];
                if ((requested === undefined) || this.inArray (symbol, requested)) {
                    result[symbol] = this.parseTicker (raw, market);
                }
            }
        }
        return result as Tickers;
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        //
        // prices are in dollars per contract
        //
        //     {
        //         "ticker": "KXBTCPERP",
        //         "price": "4.5050",
        //         "bid": "4.5006",
        //         "ask": "4.5007",
        //         "bid_size_fp": "1.00",
        //         "ask_size_fp": "10.53",
        //         "volume_24h": "300.00",
        //         "volume_24h_notional_value_dollars": "1350.000000"
        //     }
        //
        const resolved = this.safeMarket (this.safeString (ticker, 'ticker'), market);
        const size = this.safeString (resolved, 'contractSize');
        return this.safeTicker ({
            'symbol': resolved['symbol'],
            'timestamp': undefined,
            'datetime': undefined,
            'bid': this.parseNumber (Precise.stringDiv (this.omitZero (this.safeString (ticker, 'bid')), size)),
            'ask': this.parseNumber (Precise.stringDiv (this.omitZero (this.safeString (ticker, 'ask')), size)),
            'bidVolume': this.safeNumber (ticker, 'bid_size_fp'),
            'askVolume': this.safeNumber (ticker, 'ask_size_fp'),
            'last': Precise.stringDiv (this.omitZero (this.safeString (ticker, 'price')), size),
            'baseVolume': Precise.stringMul (this.safeString (ticker, 'volume_24h'), size),
            'quoteVolume': this.safeString (ticker, 'volume_24h_notional_value_dollars'),
            'info': ticker,
        }, resolved);
    }

    parseContractLevels (levels: List, size: Str): List {
        const result: List = [];
        for (let i = 0; i < levels.length; i++) {
            const level = levels[i];
            result.push ([ Precise.stringDiv (this.safeString (level, 0), size), this.safeString (level, 1) ]);
        }
        return result;
    }

    /**
     * @method
     * @name kalshi#fetchOrderBook
     * @description fetches a two-sided perpetual order book
     * @see https://docs.kalshi.com/margin-rest/market/get-market-orderbook
     * @param {string} symbol unified market symbol
     * @param {int} [limit] maximum levels per side
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an order book structure
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = { 'ticker': market['id'] };
        if (limit !== undefined) {
            request['depth'] = limit;
        }
        const response = await this.publicGetMarketsTickerOrderbook (this.extend (params, request));
        //
        //     {
        //         "orderbook": {
        //             "asks": [ [ "4.5008", "111.10" ], [ "4.5007", "7.53" ] ],
        //             "bids": [ [ "4.4903", "111.36" ], [ "4.4904", "78.35" ] ]
        //         }
        //     }
        //
        const book = this.safeDict (response, 'orderbook', {});
        const size = this.safeString (market, 'contractSize');
        return this.parseOrderBook ({
            'bids': this.parseContractLevels (this.safeList (book, 'bids', []), size),
            'asks': this.parseContractLevels (this.safeList (book, 'asks', []), size),
        }, market['symbol']);
    }

    /**
     * @method
     * @name kalshi#fetchTrades
     * @description fetches recent public trades
     * @see https://docs.kalshi.com/margin-rest/market/get-trades
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of trade structures
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = { 'ticker': market['id'] };
        if (since !== undefined) {
            request['min_ts'] = this.parseToInt (since / 1000);
        }
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000);
        }
        const response = await this.publicGetTrades (this.extend (params, request));
        //
        //     {
        //         "trades": [
        //             {
        //                 "ticker": "KXBTCPERP",
        //                 "trade_id": "trade-1",
        //                 "price": "4.4904",
        //                 "count": "2.00",
        //                 "created_time": "2026-12-17T01:07:23.374833Z",
        //                 "taker_side": "ask"
        //             }
        //         ]
        //     }
        //
        return this.parseTrades (this.safeList (response, 'trades', []), market, since, limit);
    }

    parseBookSide (side: Str): Str {
        const sides: Dict = { 'bid': 'buy', 'ask': 'sell' };
        return this.safeString (sides, side);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        //     {
        //         "ticker": "KXBTCPERP",
        //         "trade_id": "trade-1",
        //         "price": "4.4904",
        //         "count": "2.00",
        //         "created_time": "2026-12-17T01:07:23.374833Z",
        //         "taker_side": "ask"
        //     }
        //
        const resolved = this.safeMarket (this.safeString (trade, 'ticker'), market);
        const timestamp = this.parse8601 (this.safeString (trade, 'created_time'));
        const side = this.parseBookSide (this.safeString (trade, 'taker_side'));
        return this.safeTrade ({
            'id': this.safeString (trade, 'trade_id'),
            'order': undefined,
            'type': undefined,
            'takerOrMaker': undefined,
            'symbol': resolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'side': side,
            'price': Precise.stringDiv (this.safeString (trade, 'price'), this.safeString (resolved, 'contractSize')),
            'amount': this.safeString (trade, 'count'),
            'info': trade,
        }, resolved);
    }

    /**
     * @method
     * @name kalshi#fetchFundingRate
     * @description fetches the provisional rate for the current funding window
     * @see https://docs.kalshi.com/margin-rest/funding/get-funding-rate-estimate
     * @param {string} symbol unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a funding rate structure
     */
    override async fetchFundingRate (symbol: string, params: Dict = {}): Promise<FundingRate> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const response = await this.publicGetFundingRatesEstimate (this.extend (params, { 'ticker': market['id'] }));
        return this.parseFundingRate (response, market);
    }

    override parseFundingRate (contract: NullableDict, market: Market = undefined): FundingRate {
        //
        //     {
        //         "market_ticker": "KXBTCPERP",
        //         "computed_time": "2026-12-17T01:07:20.773404Z",
        //         "funding_rate": 0.0058866740643153,
        //         "mark_price": "4.5016",
        //         "next_funding_time": "2026-12-17T05:00:00Z"
        //     }
        //
        const resolved = this.safeMarket (this.safeString (contract, 'market_ticker'), market);
        const timestamp = this.parse8601 (this.safeString (contract, 'computed_time'));
        const next = this.safeString (contract, 'next_funding_time');
        const interval = (this.safeString (resolved['info'], 'asset_class') === 'Crypto') ? '8h' : '24h';
        const fundingTimestamp = (next === '0001-01-01T00:00:00Z') ? undefined : this.parse8601 (next);
        return {
            'info': contract,
            'symbol': resolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'markPrice': this.parseNumber (Precise.stringDiv (this.safeString (contract, 'mark_price'), this.safeString (resolved, 'contractSize'))),
            'fundingRate': this.safeNumber (contract, 'funding_rate'),
            'fundingTimestamp': fundingTimestamp,
            'fundingDatetime': this.iso8601 (fundingTimestamp),
            'indexPrice': undefined,
            'interestRate': undefined,
            'estimatedSettlePrice': undefined,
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
     * @name kalshi#fetchFundingRateHistory
     * @description fetches settled funding rates in chronological order
     * @see https://docs.kalshi.com/margin-rest/funding/get-historical-funding-rates
     * @param {string} symbol unified market symbol
     * @param {int} [since] earliest timestamp in milliseconds
     * @param {int} [limit] maximum number of rates
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of historical funding rates
     */
    override async fetchFundingRateHistory (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<FundingRateHistory[]> {
        await this.loadMarkets ();
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchFundingRateHistory() requires a symbol argument');
        }
        const market = this.market (symbol);
        const request: Dict = { 'ticker': market['id'] };
        if (since !== undefined) {
            request['start_ts'] = this.parseToInt (since / 1000);
        }
        const response = await this.publicGetFundingRatesHistorical (this.extend (params, request));
        //
        //     {
        //         "funding_rates": [
        //             {
        //                 "market_ticker": "KXBTCPERP",
        //                 "funding_time": "2026-12-16T21:00:00Z",
        //                 "funding_rate": 0.0055738849929878
        //             }
        //         ]
        //     }
        //
        const rates = this.safeList (response, 'funding_rates', []);
        const result: List = [];
        for (let i = 0; i < rates.length; i++) {
            const rate = rates[i];
            const timestamp = this.parse8601 (this.safeString (rate, 'funding_time'));
            result.push ({
                'info': rate,
                'symbol': market['symbol'],
                'fundingRate': this.safeNumber (rate, 'funding_rate'),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
            });
        }
        return this.filterBySymbolSinceLimit (this.sortBy (result, 'timestamp'), market['symbol'], since, limit) as FundingRateHistory[];
    }

    /**
     * @method
     * @name kalshi#fetchBalance
     * @description fetches USD equity and available margin across accessible subaccounts
     * @see https://docs.kalshi.com/margin-rest/portfolio/get-balance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a balance structure
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        const response = await this.privateGetBalance (this.extend (params, { 'compute_available_balance': true }));
        //
        //     {
        //         "settled_funds": "980.000000",
        //         "subaccount_balances": [
        //             {
        //                 "account_equity": "880.000000",
        //                 "available_balance": "880.000000",
        //                 "initial_margin": "0.0000",
        //                 "maintenance_margin": "0.0000",
        //                 "position_value": "0.000000",
        //                 "resting_orders_margin": "0.0000",
        //                 "subaccount": 0,
        //                 "subaccount_type": "cross"
        //             }
        //         ]
        //     }
        //
        const balances = this.safeList (response, 'subaccount_balances', []);
        let free: Str = '0';
        let total: Str = '0';
        for (let i = 0; i < balances.length; i++) {
            const balance = balances[i];
            total = Precise.stringAdd (total, this.safeString (balance, 'account_equity', '0'));
            free = Precise.stringAdd (free, this.safeString (balance, 'available_balance', '0'));
        }
        return this.safeBalance ({
            'info': response,
            'USD': { 'free': free, 'total': total },
        });
    }

    /**
     * @method
     * @name kalshi#fetchPositions
     * @description fetches perpetual positions, preserving separate subaccounts
     * @see https://docs.kalshi.com/margin-rest/portfolio/get-positions
     * @param {string[]} [symbols] unified market symbols
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.subaccount] restrict results to one subaccount
     * @returns {object[]} an array of position structures
     */
    override async fetchPositions (symbols: Strings = undefined, params: Dict = {}): Promise<Position[]> {
        await this.loadMarkets ();
        const response = await this.privateGetPositions (params);
        //
        //     {
        //         "positions": [
        //             {
        //                 "market_ticker": "KXBTCPERP",
        //                 "position": "1.00",
        //                 "entry_price": "4.6028",
        //                 ...
        //             }
        //         ]
        //     }
        //
        const positions = this.safeList (response, 'positions', []);
        const result: List = [];
        for (let i = 0; i < positions.length; i++) {
            const position = positions[i];
            const id = this.safeString (position, 'market_ticker', '');
            // a closed position stays in the response with a zero size
            const isOpen = !Precise.stringEq (this.safeString (position, 'position', '0'), '0');
            if (isOpen && (this.markets_by_id !== undefined) && (id in this.markets_by_id)) {
                result.push (position);
            }
        }
        return this.parsePositions (result, symbols);
    }

    override parsePosition (position: Dict, market: Market = undefined): Position {
        //
        //     {
        //         "entry_price": "4.6028",
        //         "fees": "0.0056",
        //         "is_portfolio": false,
        //         "margin_used": "0.6912",
        //         "market_ticker": "KXBTCPERP",
        //         "position": "1.00",
        //         "roe": -0.08680555555556,
        //         "subaccount": 0,
        //         "subaccount_type": "cross",
        //         "unrealized_pnl": "-0.0006"
        //     }
        //
        const resolved = this.safeMarket (this.safeString (position, 'market_ticker'), market);
        const count = this.safeString (position, 'position');
        const isShort = Precise.stringLt (count, '0');
        const side = (isShort) ? 'short' : 'long';
        const subaccountType = this.safeString (position, 'subaccount_type');
        const isIsolated = (subaccountType === 'isolated') || (subaccountType === 'managed_isolated') || (subaccountType === 'auto_rebalance');
        const marginMode = (isIsolated) ? 'isolated' : 'cross';
        return this.safePosition ({
            'symbol': resolved['symbol'],
            'side': side,
            'marginMode': marginMode,
            'contracts': this.parseNumber (Precise.stringAbs (count)),
            'contractSize': resolved['contractSize'],
            'entryPrice': this.parseNumber (Precise.stringDiv (this.safeString (position, 'entry_price'), this.safeString (resolved, 'contractSize'))),
            'unrealizedPnl': this.safeNumber (position, 'unrealized_pnl'),
            'percentage': this.safeNumber (position, 'roe'),
            'info': position,
        });
    }

    /**
     * @method
     * @name kalshi#createOrder
     * @description submits a limit order, with the price in USD per underlying asset
     * @see https://docs.kalshi.com/margin-rest/orders/create-order
     * @param {string} symbol unified market symbol
     * @param {string} type only limit orders are supported
     * @param {string} side buy or sell
     * @param {float} amount number of contracts
     * @param {float} price limit price
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.clientOrderId] unique client order identifier
     * @param {string} [params.timeInForce] GTC, IOC, FOK or PO
     * @param {boolean} [params.postOnly] only rest on the book
     * @param {boolean} [params.reduceOnly] only reduce a position, requires IOC or FOK
     * @returns {object} an order structure
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        const conditional = [ 'triggerPrice', 'stopPrice', 'stopLossPrice', 'takeProfitPrice', 'stopLoss', 'takeProfit', 'trailingPercent', 'trailingAmount' ];
        for (let i = 0; i < conditional.length; i++) {
            if (conditional[i] in params) {
                throw new NotSupported (this.id + ' createOrder() does not support ' + conditional[i]);
            }
        }
        if (type !== 'limit') {
            throw new NotSupported (this.id + ' createOrder() supports limit orders only');
        }
        if ((price === undefined) || (price <= 0) || (amount <= 0) || ((side !== 'buy') && (side !== 'sell'))) {
            throw new InvalidOrder (this.id + ' createOrder() requires a valid side, positive price and amount');
        }
        await this.loadMarkets ();
        const market = this.market (symbol);
        const exchangeSpecificPostOnly = this.safeBool (params, 'post_only', false);
        const [ postOnly, rest ] = this.handlePostOnly (false, exchangeSpecificPostOnly === true, params);
        const tif = this.safeStringUpper (rest, 'timeInForce', 'GTC');
        const timeInForce = this.safeString (rest, 'time_in_force', this.safeString (this.options['timeInForce'], tif));
        const immediate = (timeInForce === 'immediate_or_cancel') || (timeInForce === 'fill_or_kill');
        const reduceOnly = this.safeBool2 (rest, 'reduceOnly', 'reduce_only', false);
        if ((!immediate && (timeInForce !== 'good_till_canceled')) || (reduceOnly && !immediate) || (postOnly && immediate)) {
            throw new InvalidOrder (this.id + ' createOrder() requires GTC, IOC or FOK, and reduceOnly requires IOC or FOK');
        }
        const count = this.amountToPrecision (symbol, amount);
        const minimum = this.safeString (market['info'], 'minimum_quantity');
        if (!Precise.stringEq (count, this.numberToString (amount)) || Precise.stringLt (count, minimum)) {
            throw new InvalidOrder (this.id + ' createOrder() invalid contract quantity for ' + symbol);
        }
        const unitPrice = this.priceToPrecision (symbol, price);
        // the price of one contract is padded to the decimals of the tick, the API rejects "4.6" and accepts "4.6000"
        const contractPrice = Precise.stringMul (unitPrice, this.safeString (market, 'contractSize'));
        const priceDecimals = this.precisionFromString (this.safeString (market['info'], 'tick_size', '0.0001'));
        const bookSide = (side === 'buy') ? 'bid' : 'ask';
        const request: Dict = {
            'ticker': market['id'],
            'side': bookSide,
            'client_order_id': this.safeString2 (rest, 'clientOrderId', 'client_order_id', this.uuid ()),
            'count': count,
            'price': this.decimalToPrecision (contractPrice, ROUND, priceDecimals, DECIMAL_PLACES, PAD_WITH_ZERO),
            'time_in_force': timeInForce,
            'self_trade_prevention_type': this.safeString (rest, 'self_trade_prevention_type', 'taker_at_cross'),
            'post_only': postOnly,
            'reduce_only': reduceOnly,
        };
        const version = this.safeInteger (market['info'], 'market_version');
        if (version !== undefined) {
            request['market_version'] = version;
        }
        const extra = this.omit (rest, [ 'clientOrderId', 'timeInForce', 'postOnly', 'reduceOnly', 'market_id' ]);
        const response = await this.privatePostOrders (this.extend (extra, request));
        //
        // average_fill_price and average_fee_paid are only present when the order filled on placement
        //
        //     {
        //         "average_fee_paid": "0.0056",
        //         "average_fill_price": "4.6028",
        //         "client_order_id": "56f5e055-d190-4af8-9799-7834548d6bba",
        //         "fill_count": "1.00",
        //         "order_id": "01a283e2-8430-7e74-8d1e-d2f91d90de78",
        //         "remaining_count": "0.00"
        //     }
        //
        const order = this.parseOrder (this.extend (request, response), market);
        order['info'] = response;
        const timeInForces: Dict = {
            'good_till_canceled': 'GTC',
            'immediate_or_cancel': 'IOC',
            'fill_or_kill': 'FOK',
        };
        order['timeInForce'] = this.safeString (timeInForces, timeInForce);
        return order;
    }

    /**
     * @method
     * @name kalshi#fetchOrder
     * @description fetches a perpetual order by exchange order ID, the endpoint does not return the original amount, so an order with fills and no cancel reason is reported as closed, including a partly filled order canceled by a market halt or an order group
     * @see https://docs.kalshi.com/margin-rest/orders/get-order
     * @param {string} id exchange order ID
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an order structure
     */
    override async fetchOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const response = await this.privateGetOrdersOrderId (this.extend (params, { 'order_id': id }));
        //
        //     {
        //         "order": {
        //             "order_id": "01a283e2-2670-72fc-98c6-efc29b37684c",
        //             "ticker": "KXBTCPERP",
        //             "side": "bid",
        //             "price": "3.2214",
        //             "fill_count": "0.00",
        //             "remaining_count": "1.00",
        //             ...
        //         }
        //     }
        //
        const order = this.safeDict (response, 'order', {});
        const market = this.market (this.safeString (order, 'ticker', symbol));
        return this.parseOrder (order, market);
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // fetchOrder
        //
        //     {
        //         "client_order_id": "0d307272-ae3a-469f-8e5a-d0958fcd3ee3",
        //         "created_time": "2026-12-17T12:02:46.140981Z",
        //         "fill_count": "0.00",
        //         "last_update_reason": "",
        //         "last_update_time": "2026-12-17T12:02:46.140981Z",
        //         "order_id": "01a283e2-2670-72fc-98c6-efc29b37684c",
        //         "order_source": "user",
        //         "price": "3.2214",
        //         "remaining_count": "1.00",
        //         "self_trade_prevention_type": "taker_at_cross",
        //         "side": "bid",
        //         "subaccount": 0,
        //         "ticker": "KXBTCPERP",
        //         "user_id": "00000000-0000-4000-8000-000000000001"
        //     }
        //
        // createOrder, the request merged with the response
        //
        //     {
        //         "ticker": "KXBTCPERP",
        //         "side": "bid",
        //         "client_order_id": "56f5e055-d190-4af8-9799-7834548d6bba",
        //         "count": "1",
        //         "price": "4.6259",
        //         "time_in_force": "immediate_or_cancel",
        //         "self_trade_prevention_type": "taker_at_cross",
        //         "post_only": false,
        //         "reduce_only": false,
        //         "market_version": 1,
        //         "average_fee_paid": "0.0056",
        //         "average_fill_price": "4.6028",
        //         "fill_count": "1.00",
        //         "order_id": "01a283e2-8430-7e74-8d1e-d2f91d90de78",
        //         "remaining_count": "0.00"
        //     }
        //
        const resolved = this.safeMarket (this.safeString (order, 'ticker'), market);
        const size = this.safeString (resolved, 'contractSize');
        const timestamp = this.parse8601 (this.safeString (order, 'created_time'));
        const remaining = this.safeString (order, 'remaining_count');
        const filled = this.safeString (order, 'fill_count');
        const amount = this.safeString (order, 'count');
        const reason = this.safeString (order, 'last_update_reason');
        let status: Str = undefined;
        if (Precise.stringGt (remaining, '0')) {
            status = 'open';
        } else if (Precise.stringEq (remaining, '0')) {
            // GetOrder does not include the original count, and an order filled on placement has an empty reason,
            // so without the count an order with fills counts as closed unless its last update canceled the rest.
            const cancelReasons = [ 'Decrease', 'MarginCancel', 'SelfTradeCancel', 'ExpiryCancel', 'PostOnlyCrossCancel', 'ReduceOnlyCancel' ];
            let complete = false;
            if (amount !== undefined) {
                complete = Precise.stringEq (filled, amount);
            } else if (filled !== undefined) {
                complete = Precise.stringGt (filled, '0') && !this.inArray (reason, cancelReasons);
            }
            if (complete) {
                status = 'closed';
            } else {
                status = (reason === 'ExpiryCancel') ? 'expired' : 'canceled';
            }
        }
        const side = this.parseBookSide (this.safeString (order, 'side'));
        const feePerContract = this.safeString (order, 'average_fee_paid');
        let fee: NullableDict = undefined;
        if (feePerContract !== undefined) {
            fee = {
                'currency': 'USD',
                'cost': this.parseNumber (Precise.stringMul (feePerContract, filled)),
            };
        }
        return this.safeOrder ({
            'info': order,
            'id': this.safeString (order, 'order_id'),
            'clientOrderId': this.safeString (order, 'client_order_id'),
            'symbol': resolved['symbol'],
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastUpdateTimestamp': this.parse8601 (this.safeString (order, 'last_update_time')),
            'lastTradeTimestamp': undefined,
            'timeInForce': undefined,
            'stopPrice': undefined,
            'type': 'limit',
            'side': side,
            'price': Precise.stringDiv (this.safeString (order, 'price'), size),
            'average': Precise.stringDiv (this.safeString (order, 'average_fill_price'), size),
            'amount': amount,
            'filled': filled,
            'remaining': remaining,
            'status': status,
            'fee': fee,
            'postOnly': this.safeBool (order, 'post_only'),
            'reduceOnly': this.safeBool (order, 'reduce_only'),
        }, resolved);
    }

    /**
     * @method
     * @name kalshi#cancelOrder
     * @description cancels a resting perpetual order
     * @see https://docs.kalshi.com/margin-rest/orders/cancel-order
     * @param {string} id exchange order ID
     * @param {string} [symbol] unified market symbol
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an order structure
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = (symbol === undefined) ? undefined : this.market (symbol);
        const response = await this.privateDeleteOrdersOrderId (this.extend (params, { 'order_id': id }));
        //
        //     {
        //         "order_id": "01a283e2-2670-72fc-98c6-efc29b37684c",
        //         "reduced_by": "1.00"
        //     }
        //
        return this.safeOrder ({
            'info': response,
            'id': this.safeString (response, 'order_id', id),
            'clientOrderId': this.safeString (response, 'client_order_id'),
            'symbol': this.safeString (market, 'symbol'),
            'status': 'canceled',
        }, market);
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const endpoint = '/trade-api/v2/margin/' + this.implodeParams (path, params);
        const hostKey = (method === 'GET') ? 'restRead' : 'rest';
        const restUrl = this.safeString (this.urls['api'], 'rest', '');
        let url = this.safeString (this.urls['api'], hostKey, restUrl) + endpoint;
        const query = this.omit (params, this.extractParams (path));
        let body: Str = undefined;
        let headers: Dict = {};
        if (api[0] === 'private') {
            this.checkRequiredCredentials ();
            const timestamp = this.milliseconds ().toString ();
            // RSA-PSS covers the full path before appending any query parameters.
            const key = this.privateKey.split ('\\n').join ('\n');
            headers = {
                'KALSHI-ACCESS-KEY': this.apiKey,
                'KALSHI-ACCESS-TIMESTAMP': timestamp,
                'KALSHI-ACCESS-SIGNATURE': rsa (timestamp + method + endpoint, key, sha256, 'pss'),
            };
        }
        if (method === 'POST') {
            headers['Content-Type'] = 'application/json';
            body = this.json (query);
        } else if (!this.isEmpty (query)) {
            url += '?' + this.urlencode (query);
        }
        return { 'url': url, 'method': method, 'headers': headers, 'body': body };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if ((response === undefined) || (response === null)) {
            return undefined;
        }
        if (code >= 400) {
            const error = this.safeDict (response, 'error', {});
            const errorCode = this.safeString (error, 'code', this.safeString (response, 'code'));
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], body, feedback);
            // an unknown order id or market ticker answers with the generic not_found code
            if (errorCode === 'not_found') {
                if (url.indexOf ('/orders/') >= 0) {
                    throw new OrderNotFound (feedback);
                }
                if (url.indexOf ('/markets/') >= 0) {
                    throw new BadSymbol (feedback);
                }
            }
            if ((code === 400) || (code === 409)) {
                throw new BadRequest (feedback);
            }
        }
        return undefined;
    }
}
